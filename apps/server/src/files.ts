// FileService — @vcs/server (M6 §3.2, P6.0.2): đọc/ghi file định nghĩa
// trong whitelist, etag sha256 + If-Match, chặn traversal/symlink thoát
// gốc, cấm .vcs/, watcher chokidar debounce 200ms suppress tự ghi.

import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { watch, type FSWatcher } from 'chokidar';
import {
  PJ_CATALOG,
  diag,
  type Diagnostic,
  type FileEntry,
  type FileRead,
} from '@vcs/schemas';

/** Thư mục whitelist §3.2 + sources/, scenarios/ (P6.0.2), verify/ (P6.3.1 sets.yaml). */
export const FILE_WHITELIST_DIRS = [
  'tags',
  'plant',
  'plc',
  'tests',
  'fat',
  'hmi',
  'twin',
  'sequences',
  'alarms',
  'training',
  'io',
  'comms',
  'sources',
  'scenarios',
  'verify',
  'run',
] as const;
export const FILE_WHITELIST_FILES = ['vcs.project.yaml'] as const;

export const TEXT_LIMIT_BYTES = 5 * 1024 * 1024;
export const IO_BINARY_LIMIT_BYTES = 50 * 1024 * 1024;
export const WATCH_DEBOUNCE_MS = 200;

export interface FileChange {
  path: string;
  /** sha256 hiện tại; null khi file đã bị xóa. */
  etag: string | null;
}

export class FileServiceError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(`${code}: ${message}`);
    this.diagnostic = diag(code, 'error', message, undefined, PJ_CATALOG.get(code)?.hint);
    this.status = status;
  }
}

function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export class FileService {
  readonly #root: string;
  readonly #rootReal: string;
  #watcher: FSWatcher | undefined;
  #onChange: ((change: FileChange) => void) | undefined;
  #closed = false;
  readonly #debounce = new Map<string, ReturnType<typeof setTimeout>>();
  /** Tự ghi gần đây path → etag (null = xóa) để watcher không tự kích. */
  readonly #selfWrites = new Map<string, string | null>();

  constructor(projectDir: string) {
    this.#root = resolve(projectDir);
    this.#rootReal = existsSync(this.#root) ? realpathSync(this.#root) : this.#root;
  }

  get root(): string {
    return this.#root;
  }

  /** Đã close watcher: callback async muộn không được phát/chạm session. */
  get closed(): boolean {
    return this.#closed;
  }

  // --- Đường dẫn -------------------------------------------------------------

  /**
   * Kiểm đường tương đối posix thuộc whitelist. Chặn: tuyệt đối, ổ đĩa
   * Windows, backslash, `..`/`.`/đoạn rỗng, `.vcs/`, ngoài whitelist.
   */
  validatePath(rel: string): string[] {
    const bad = (why: string): never => {
      throw new FileServiceError('PJ-E001', 400, `đường dẫn '${rel}' bị chặn: ${why}`);
    };
    if (rel === '' || rel.length > 512) bad('rỗng hoặc quá dài');
    if (rel.includes('\\')) bad('dùng dấu / thay vì \\');
    if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) bad('đường tuyệt đối/ổ đĩa');
    for (let i = 0; i < rel.length; i++) {
      if (rel.charCodeAt(i) < 32) bad('ký tự điều khiển');
    }
    const segments = rel.split('/');
    for (const s of segments) {
      if (s === '' || s === '.' || s === '..') bad(`đoạn '${s}' không hợp lệ`);
      if (s === '.vcs') bad('.vcs/ là vùng nội bộ, không qua FileService');
    }
    const first = segments[0] as string;
    const whitelisted =
      (FILE_WHITELIST_DIRS as readonly string[]).includes(first) ||
      (segments.length === 1 && (FILE_WHITELIST_FILES as readonly string[]).includes(first));
    if (!whitelisted) {
      bad(`ngoài whitelist §3.2 (${FILE_WHITELIST_FILES.join(', ')}, ${FILE_WHITELIST_DIRS.join('/, ')}/)`);
    }
    return segments;
  }

  /** Đường tuyệt đối + kiểm realpath (symlink) không thoát gốc dự án. */
  #resolveSafe(rel: string): string {
    const segments = this.validatePath(rel);
    const abs = join(this.#root, ...segments);
    // Kiểm tổ tiên tồn tại gần nhất: realpath phải nằm trong gốc thật.
    let probe = abs;
    while (!existsSync(probe) && probe !== this.#root) probe = dirname(probe);
    const real = realpathSync(probe);
    const relReal = relative(this.#rootReal, real);
    if (relReal.startsWith('..' + sep) || relReal === '..' || resolve(real) === resolve(sep)) {
      throw new FileServiceError(
        'PJ-E001',
        400,
        `đường dẫn '${rel}' thoát gốc dự án qua symlink`,
      );
    }
    return abs;
  }

  #limitFor(rel: string): number {
    return rel === 'io' || rel.startsWith('io/') ? IO_BINARY_LIMIT_BYTES : TEXT_LIMIT_BYTES;
  }

  // --- Đọc -------------------------------------------------------------------

  /** Liệt kê đệ quy whitelist (dir rỗng = toàn bộ), sắp xếp theo path. */
  list(dir = ''): FileEntry[] {
    const entries: FileEntry[] = [];
    const walk = (absDir: string, relDir: string): void => {
      let names: string[];
      try {
        names = readdirSync(absDir).sort();
      } catch {
        return;
      }
      for (const name of names) {
        if (name === '.vcs') continue;
        const rel = relDir === '' ? name : `${relDir}/${name}`;
        const abs = join(absDir, name);
        let st;
        try {
          st = statSync(abs);
        } catch {
          continue;
        }
        if (st.isDirectory()) {
          entries.push({ path: rel, kind: 'dir', size: 0 });
          walk(abs, rel);
        } else if (st.isFile()) {
          entries.push({
            path: rel,
            kind: 'file',
            size: st.size,
            etag: sha256(readFileSync(abs)),
          });
        }
      }
    };
    if (dir === '') {
      for (const f of FILE_WHITELIST_FILES) {
        const abs = join(this.#root, f);
        if (existsSync(abs)) {
          const data = readFileSync(abs);
          entries.push({ path: f, kind: 'file', size: data.length, etag: sha256(data) });
        }
      }
      for (const d of FILE_WHITELIST_DIRS) {
        const abs = join(this.#root, d);
        if (existsSync(abs) && statSync(abs).isDirectory()) {
          entries.push({ path: d, kind: 'dir', size: 0 });
          walk(abs, d);
        }
      }
    } else {
      const abs = this.#resolveSafe(dir);
      if (!existsSync(abs)) {
        throw new FileServiceError('PJ-E004', 404, `thư mục '${dir}' không tồn tại`);
      }
      if (!statSync(abs).isDirectory()) {
        throw new FileServiceError('PJ-E004', 404, `'${dir}' không phải thư mục`);
      }
      entries.push({ path: dir, kind: 'dir', size: 0 });
      walk(abs, dir);
    }
    return entries.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Snapshot topic files (không etag — tránh băm toàn bộ mỗi snapshot). */
  snapshot(): { items: FileEntry[] } {
    const items = this.list().map(({ path, kind, size }) => ({ path, kind, size }));
    return { items };
  }

  read(rel: string): FileRead {
    const abs = this.#resolveSafe(rel);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      throw new FileServiceError('PJ-E004', 404, `file '${rel}' không tồn tại`);
    }
    const data = readFileSync(abs);
    const etag = sha256(data);
    const isBinary = data.includes(0);
    return isBinary
      ? { path: rel, etag, size: data.length, contentBase64: data.toString('base64') }
      : { path: rel, etag, size: data.length, content: data.toString('utf8') };
  }

  // --- Ghi -------------------------------------------------------------------

  #checkIfMatch(rel: string, abs: string, ifMatch: string | undefined): void {
    const normalized = ifMatch?.replace(/^W\//, '').replace(/^"|"$/g, '');
    if (!existsSync(abs)) {
      if (normalized !== undefined) {
        throw new FileServiceError(
          'PJ-E002',
          412,
          `file '${rel}' chưa tồn tại nhưng If-Match được gửi — tạo mới không gửi If-Match`,
        );
      }
      return;
    }
    const current = sha256(readFileSync(abs));
    if (normalized === undefined || normalized !== current) {
      throw new FileServiceError(
        'PJ-E002',
        412,
        `etag '${rel}' đã đổi (hiện tại ${current}) — đọc lại rồi ghi với If-Match mới`,
      );
    }
  }

  write(rel: string, data: Buffer, ifMatch: string | undefined): FileEntry {
    const abs = this.#resolveSafe(rel);
    const limit = this.#limitFor(rel);
    if (data.length > limit) {
      throw new FileServiceError(
        'PJ-E003',
        413,
        `file '${rel}' ${String(data.length)} byte vượt giới hạn ${String(limit)} byte`,
      );
    }
    this.#checkIfMatch(rel, abs, ifMatch);
    mkdirSync(dirname(abs), { recursive: true });
    const etag = sha256(data);
    this.#selfWrites.set(rel, etag);
    const tmp = `${abs}.tmp-${randomUUID()}`;
    writeFileSync(tmp, data);
    renameSync(tmp, abs);
    this.#emit({ path: rel, etag });
    return { path: rel, kind: 'file', size: data.length, etag };
  }

  delete(rel: string, ifMatch: string | undefined): void {
    const abs = this.#resolveSafe(rel);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      throw new FileServiceError('PJ-E004', 404, `file '${rel}' không tồn tại`);
    }
    this.#checkIfMatch(rel, abs, ifMatch);
    this.#selfWrites.set(rel, null);
    unlinkSync(abs);
    this.#emit({ path: rel, etag: null });
  }

  rename(from: string, to: string, ifMatch: string | undefined): FileEntry {
    const absFrom = this.#resolveSafe(from);
    const absTo = this.#resolveSafe(to);
    if (!existsSync(absFrom) || !statSync(absFrom).isFile()) {
      throw new FileServiceError('PJ-E004', 404, `file '${from}' không tồn tại`);
    }
    if (existsSync(absTo)) {
      throw new FileServiceError('PJ-E002', 412, `đích '${to}' đã tồn tại — không ghi đè khi rename`);
    }
    this.#checkIfMatch(from, absFrom, ifMatch);
    const data = readFileSync(absFrom);
    const etag = sha256(data);
    mkdirSync(dirname(absTo), { recursive: true });
    this.#selfWrites.set(from, null);
    this.#selfWrites.set(to, etag);
    renameSync(absFrom, absTo);
    this.#emit({ path: from, etag: null });
    this.#emit({ path: to, etag });
    return { path: to, kind: 'file', size: data.length, etag };
  }

  // --- Watcher -----------------------------------------------------------------

  #emit(change: FileChange): void {
    if (this.#closed) return;
    this.#onChange?.(change);
  }

  /**
   * Theo dõi thay đổi ngoài (editor/git) trong whitelist, debounce
   * 200ms/path, bỏ .vcs/, suppress tự ghi theo etag. Phát qua onChange
   * (server nối vào EventBus topic files: files.changed {path,etag}).
   */
  startWatching(onChange: (change: FileChange) => void): void {
    this.#closed = false;
    this.#onChange = onChange;
    if (this.#watcher !== undefined) return;
    const root = this.#root;
    this.#watcher = watch(root, {
      ignoreInitial: true,
      persistent: true,
      followSymlinks: false,
      ignored: (path: string) => {
        const rel = relative(root, path).split(sep).join('/');
        if (rel === '' || rel === '.') return false;
        const first = rel.split('/')[0] as string;
        if (first === '.vcs') return true;
        const whitelisted =
          (FILE_WHITELIST_DIRS as readonly string[]).includes(first) ||
          (FILE_WHITELIST_FILES as readonly string[]).includes(rel);
        return !whitelisted;
      },
    });
    const onEvent = (absPath: string): void => {
      const rel = relative(root, absPath).split(sep).join('/');
      if (rel === '' || rel.startsWith('..')) return;
      try {
        this.validatePath(rel);
      } catch {
        return;
      }
      const old = this.#debounce.get(rel);
      if (old !== undefined) clearTimeout(old);
      this.#debounce.set(
        rel,
        setTimeout(() => {
          this.#debounce.delete(rel);
          const abs = join(root, ...rel.split('/'));
          const etag = existsSync(abs) && statSync(abs).isFile()
            ? sha256(readFileSync(abs))
            : null;
          if (this.#selfWrites.get(rel) === etag && this.#selfWrites.has(rel)) {
            this.#selfWrites.delete(rel);
            return;
          }
          this.#emit({ path: rel, etag });
        }, WATCH_DEBOUNCE_MS),
      );
    };
    this.#watcher.on('add', onEvent);
    this.#watcher.on('change', onEvent);
    this.#watcher.on('unlink', onEvent);
  }

  async close(): Promise<void> {
    this.#closed = true;
    for (const t of this.#debounce.values()) clearTimeout(t);
    this.#debounce.clear();
    await this.#watcher?.close();
    this.#watcher = undefined;
  }
}
