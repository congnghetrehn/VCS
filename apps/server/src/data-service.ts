// DataService — @vcs/server (M6 §7.4/§7.6, P6.1.1): biên I/O cho
// reference graph/Problems/rename. Đọc snapshot file định nghĩa trong
// whitelist (không .vcs/, không bí mật, không binary), dựng graph bằng
// @vcs/analysis thuần, gộp Problems mọi nguồn. Ghi rename giao dịch +
// undo trong phiên ở đây; audit do route/CLI ghi sau khi apply thành công.

import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  closeSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  buildReferenceGraph,
  impactOf,
  previewRename,
  type ImpactResult,
  type ProjectFile,
  type ReferenceGraph,
  type RenameKind,
  type RenameOptions,
  type RenamePreview,
} from '@vcs/analysis';
import { diag, type Diagnostic } from '@vcs/schemas';
import { FILE_WHITELIST_DIRS, FILE_WHITELIST_FILES, TEXT_LIMIT_BYTES } from './files.js';

const TEXT_EXTS = ['.yaml', '.yml', '.json', '.scl'];
const SECRET_NAME_RE = /(^\.env|\.env\.|token|secret|\.pem$|\.key$)/i;

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Đọc snapshot file định nghĩa của dự án (whitelist, text, ≤ giới hạn). */
export function readProjectSnapshot(dir: string): ProjectFile[] {
  const out: ProjectFile[] = [];
  const addFile = (rel: string): void => {
    if (SECRET_NAME_RE.test(rel.split('/').pop() ?? '')) return;
    if (!TEXT_EXTS.some((ext) => rel.toLowerCase().endsWith(ext))) return;
    const abs = join(dir, ...rel.split('/'));
    let data: Buffer;
    try {
      const st = statSync(abs);
      if (!st.isFile() || st.size > TEXT_LIMIT_BYTES) return;
      data = readFileSync(abs);
    } catch {
      return;
    }
    if (data.includes(0)) return;
    out.push({ path: rel, text: data.toString('utf8') });
  };
  for (const f of FILE_WHITELIST_FILES) {
    if (existsSync(join(dir, f))) addFile(f);
  }
  const walk = (relDir: string): void => {
    let names: string[];
    try {
      names = readdirSync(join(dir, ...relDir.split('/'))).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (name === '.vcs' || name === 'node_modules' || name === 'fixtures-real') continue;
      const rel = `${relDir}/${name}`;
      let isDir = false;
      try {
        isDir = statSync(join(dir, ...rel.split('/'))).isDirectory();
      } catch {
        continue;
      }
      if (isDir) walk(rel);
      else addFile(rel);
    }
  };
  for (const d of FILE_WHITELIST_DIRS) {
    if (existsSync(join(dir, d))) walk(d);
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Gộp Diagnostic mọi nguồn, khử trùng theo code/message/file/line/col. */
export function aggregateProblems(sources: readonly (readonly Diagnostic[])[]): Diagnostic[] {
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const source of sources) {
    for (const d of source) {
      const key = [d.code, d.message, d.file ?? '', String(d.line ?? ''), String(d.col ?? '')].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
  }
  const rank = { error: 0, warning: 1, info: 2 } as const;
  return out.sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      (a.file ?? '').localeCompare(b.file ?? '') ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.code.localeCompare(b.code),
  );
}

export class DataServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('REF-E004', 'error', 'lỗi data service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

interface UndoFileState {
  path: string;
  before: Buffer;
  /** Byte sau rename — khôi phục khi undo lỗi giữa chừng. */
  after: Buffer;
  afterHash: string;
}

export interface UndoEntry {
  id: string;
  kind: RenameKind;
  oldId: string;
  newId: string;
  files: UndoFileState[];
  renames: Array<{ from: string; to: string; before: Buffer; after: Buffer; afterHash: string }>;
}

export interface ApplyRenameResult {
  preview: RenamePreview;
  undoId: string;
}

/** Hook tiêm lỗi cho test giao dịch (bước ghi thứ n). */
export type TransactionHook = (step: number, op: string) => void;

/** Ghi temp + fsync + rename atomic (dùng chung topology/params P6.1.4). */
export function writeAtomicFile(abs: string, data: Buffer): void {
  mkdirSync(dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${randomUUID()}`;
  try {
    // Ghi + fsync trên cùng fd ghi: fsync fd mở 'r' → EPERM trên
    // Windows (CI dispatch P6.1.1), Linux cho qua nên gate local không thấy.
    const fd = openSync(tmp, 'w');
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, abs);
  } catch (err) {
    // Không để file tmp mồ côi trong cây dự án khi ghi lỗi.
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // Lỗi dọn tmp không che lỗi ghi gốc.
    }
    throw err;
  }
}

export class DataService {
  readonly dir: string;
  #graphCache: { snapshotHash: string; graph: ReferenceGraph } | undefined;
  readonly #undoStack: UndoEntry[] = [];
  readonly #hook: TransactionHook | undefined;

  constructor(dir: string, opts: { transactionHook?: TransactionHook } = {}) {
    this.dir = dir;
    this.#hook = opts.transactionHook;
  }

  snapshot(): ProjectFile[] {
    return readProjectSnapshot(this.dir);
  }

  graph(): ReferenceGraph {
    const files = this.snapshot();
    const hash = sha256Hex(files.map((f) => `${f.path}\0${f.text}`).join('\0'));
    if (this.#graphCache?.snapshotHash === hash) return this.#graphCache.graph;
    const graph = buildReferenceGraph(files);
    this.#graphCache = { snapshotHash: hash, graph };
    return graph;
  }

  invalidate(): void {
    this.#graphCache = undefined;
  }

  impact(kind: Parameters<typeof impactOf>[1], id: string): ImpactResult {
    return impactOf(this.graph(), kind, id);
  }

  preview(kind: RenameKind, oldId: string, newId: string, opts: RenameOptions = {}): RenamePreview {
    return previewRename(this.snapshot(), kind, oldId, newId, opts);
  }

  get undoDepth(): number {
    return this.#undoStack.length;
  }

  /**
   * Apply rename giao dịch: kiểm etag hiện tại khớp snapshot preview,
   * ghi temp+rename atomic từng file; lỗi giữa chừng khôi phục toàn bộ
   * byte gốc. Thành công mới đẩy undo entry (audit do caller ghi).
   */
  apply(kind: RenameKind, oldId: string, newId: string, opts: RenameOptions = {}): ApplyRenameResult {
    const files = this.snapshot();
    const preview = previewRename(files, kind, oldId, newId, opts);
    if (preview.blocked) {
      throw new DataServiceError(
        422,
        preview.diagnostics.filter((d) => d.severity === 'error'),
      );
    }
    const textByPath = new Map(files.map((f) => [f.path, f.text]));
    // Etag guard: file trên đĩa phải còn đúng snapshot đã preview.
    for (const change of preview.files) {
      const abs = join(this.dir, ...change.file.split('/'));
      const current = existsSync(abs) ? readFileSync(abs) : null;
      const expected = textByPath.get(change.file);
      if (current === null || expected === undefined || current.toString('utf8') !== expected) {
        throw new DataServiceError(412, [
          diag('PJ-E002', 'error', `file '${change.file}' đã đổi từ lúc preview — preview lại rồi apply`,
            { file: change.file }, 'Đọc lại reference graph/preview để lấy trạng thái mới nhất.'),
        ]);
      }
    }
    for (const rename of preview.fileRenames) {
      if (existsSync(join(this.dir, ...rename.to.split('/')))) {
        throw new DataServiceError(412, [
          diag('PJ-E002', 'error', `đích rename file '${rename.to}' đã tồn tại`, { file: rename.to },
            'Chọn tên khác hoặc xóa file đích trước.'),
        ]);
      }
    }

    const renamedFrom = new Set(preview.fileRenames.map((r) => r.from));
    const undoFiles: UndoFileState[] = [];
    const undoRenames: UndoEntry['renames'] = [];
    const done: Array<() => void> = [];
    let step = 0;
    try {
      for (const change of preview.files) {
        if (renamedFrom.has(change.file)) continue; // ghi thẳng vào đích ở bước rename
        const abs = join(this.dir, ...change.file.split('/'));
        const before = readFileSync(abs);
        step += 1;
        this.#hook?.(step, `write:${change.file}`);
        writeAtomicFile(abs, Buffer.from(change.newText, 'utf8'));
        undoFiles.push({
          path: change.file,
          before,
          after: Buffer.from(change.newText, 'utf8'),
          afterHash: sha256Hex(change.newText),
        });
        done.push(() => {
          writeAtomicFile(abs, before);
        });
      }
      for (const rename of preview.fileRenames) {
        const absFrom = join(this.dir, ...rename.from.split('/'));
        const absTo = join(this.dir, ...rename.to.split('/'));
        const before = readFileSync(absFrom);
        const change = preview.files.find((f) => f.file === rename.from);
        const afterText = change?.newText ?? before.toString('utf8');
        step += 1;
        this.#hook?.(step, `rename:${rename.from}->${rename.to}`);
        writeAtomicFile(absTo, Buffer.from(afterText, 'utf8'));
        // Đăng ký rollback TRƯỚC unlink: unlink lỗi thì đích mới vẫn
        // được dọn + nguồn khôi phục, không để cả hai file cùng tồn tại.
        done.push(() => {
          writeAtomicFile(absFrom, before);
          if (existsSync(absTo)) unlinkSync(absTo);
        });
        unlinkSync(absFrom);
        undoRenames.push({
          from: rename.from,
          to: rename.to,
          before,
          after: Buffer.from(afterText, 'utf8'),
          afterHash: sha256Hex(afterText),
        });
      }
    } catch (err) {
      // Khôi phục toàn bộ theo thứ tự ngược; lỗi khôi phục không che lỗi gốc.
      for (const rollback of [...done].reverse()) {
        try {
          rollback();
        } catch {
          // Tiếp tục khôi phục các file còn lại.
        }
      }
      this.invalidate();
      if (err instanceof DataServiceError) throw err;
      throw new DataServiceError(500, [
        diag('REF-E005', 'error',
          `Apply rename ${kind} '${oldId}' → '${newId}' lỗi giữa chừng, đã khôi phục toàn bộ file: ${err instanceof Error ? err.message : String(err)}`,
          undefined, 'Kiểm tra quyền ghi/đĩa rồi preview + apply lại.'),
      ]);
    }
    const entry: UndoEntry = {
      id: randomUUID(),
      kind,
      oldId,
      newId,
      files: undoFiles,
      renames: undoRenames,
    };
    this.#undoStack.push(entry);
    this.invalidate();
    return { preview, undoId: entry.id };
  }

  /**
   * Undo rename trong phiên: chỉ khi file còn nguyên trạng thái sau
   * rename (hash khớp); xung đột → REF-E005, không ghi đè.
   */
  undo(undoId?: string): UndoEntry {
    const index =
      undoId === undefined
        ? this.#undoStack.length - 1
        : this.#undoStack.findIndex((e) => e.id === undoId);
    const entry = index >= 0 ? this.#undoStack[index] : undefined;
    if (entry === undefined) {
      throw new DataServiceError(409, [
        diag('REF-E005', 'error', 'Không có rename nào trong phiên để undo',
          undefined, 'Undo chỉ khả dụng trong cùng phiên server sau khi apply rename.'),
      ]);
    }
    const conflicts: string[] = [];
    for (const f of entry.files) {
      const abs = join(this.dir, ...f.path.split('/'));
      if (!existsSync(abs) || sha256Hex(readFileSync(abs)) !== f.afterHash) conflicts.push(f.path);
    }
    for (const r of entry.renames) {
      const absTo = join(this.dir, ...r.to.split('/'));
      const absFrom = join(this.dir, ...r.from.split('/'));
      if (!existsSync(absTo) || sha256Hex(readFileSync(absTo)) !== r.afterHash || existsSync(absFrom)) {
        conflicts.push(r.to);
      }
    }
    if (conflicts.length > 0) {
      throw new DataServiceError(409, [
        diag('REF-E005', 'error',
          `Undo rename ${entry.kind} '${entry.oldId}' → '${entry.newId}' xung đột: ${conflicts.join(', ')} đã đổi sau rename`,
          undefined, 'Hợp nhất thay đổi rồi sửa tay, hoặc rename ngược bằng preview/apply mới.'),
      ]);
    }
    // Giao dịch như apply: lỗi giữa chừng khôi phục trạng thái sau
    // rename (byte `after`) và giữ entry để undo lại được, không kẹt
    // trạng thái nửa vời khiến lần undo sau xung đột hash.
    const done: Array<() => void> = [];
    let step = 0;
    try {
      for (const f of entry.files) {
        const abs = join(this.dir, ...f.path.split('/'));
        step += 1;
        this.#hook?.(step, `undo-write:${f.path}`);
        writeAtomicFile(abs, f.before);
        done.push(() => {
          writeAtomicFile(abs, f.after);
        });
      }
      for (const r of entry.renames) {
        const absFrom = join(this.dir, ...r.from.split('/'));
        const absTo = join(this.dir, ...r.to.split('/'));
        step += 1;
        this.#hook?.(step, `undo-rename:${r.to}->${r.from}`);
        writeAtomicFile(absFrom, r.before);
        done.push(() => {
          writeAtomicFile(absTo, r.after);
          if (existsSync(absFrom)) unlinkSync(absFrom);
        });
        unlinkSync(absTo);
      }
    } catch (err) {
      for (const rollback of [...done].reverse()) {
        try {
          rollback();
        } catch {
          // Tiếp tục khôi phục các file còn lại.
        }
      }
      this.invalidate();
      throw new DataServiceError(500, [
        diag('REF-E005', 'error',
          `Undo rename ${entry.kind} '${entry.oldId}' → '${entry.newId}' lỗi giữa chừng, đã khôi phục trạng thái sau rename: ${err instanceof Error ? err.message : String(err)}`,
          undefined, 'Kiểm tra quyền ghi/đĩa rồi undo lại.'),
      ]);
    }
    this.#undoStack.splice(index, 1);
    this.invalidate();
    return entry;
  }
}
