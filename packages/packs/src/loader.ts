// Loader + ghi đĩa atomic cho pack — @vcs/packs (P6.5.1 Q1/Q2=A).
// Thư mục pack đọc bằng lstat từng entry: symlink/hardlink/file đặc
// biệt bị từ chối, không đi theo liên kết thoát gốc. Cài/nâng cấp ghi
// thư mục tạm cùng đĩa rồi rename hoán đổi — lỗi giữa chừng không
// partial-write, thư mục tạm luôn dọn. Lock ghi tmp+rename, guard
// symlink tại packs.lock.yaml.

import { randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  packDiag,
  parsePacksLockYaml,
  type Diagnostic,
  type PacksLock,
} from '@vcs/schemas';
import {
  packPathProblem,
  resolvePackLimits,
  validatePackFiles,
  type PackFileInput,
  type ValidatePackOptions,
  type ValidatePackResult,
} from './validate.js';
import { readPackZip } from './zip.js';

export class PackError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(code: string, message: string, status = 422) {
    super(`${code}: ${message}`);
    this.name = 'PackError';
    this.status = status;
    this.diagnostic = packDiag(code, message);
  }
}

function toPosix(path: string): string {
  return path.split(sep).join('/');
}

/**
 * Đọc mọi file trong thư mục pack (không validate nội dung).
 * Symlink/hardlink/file đặc biệt → diagnostic PCK-E010 nêu đường;
 * trần số file/tổng byte áp trong lúc đi cây (không đọc vô hạn).
 */
export async function readPackDirFiles(
  dir: string,
  opts?: ValidatePackOptions,
): Promise<{ files: PackFileInput[]; diagnostics: Diagnostic[] }> {
  const limits = resolvePackLimits(opts?.limits);
  const diagnostics: Diagnostic[] = [];
  const files: PackFileInput[] = [];
  let total = 0;
  const rootStat = await lstat(dir).catch(() => null);
  if (rootStat === null || rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return {
      files: [],
      diagnostics: [
        packDiag('PCK-E010', `thư mục pack '${dir}' không tồn tại hoặc là symlink/không phải thư mục`),
      ],
    };
  }
  const walk = async (absDir: string): Promise<void> => {
    const entries = await readdir(absDir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      const abs = join(absDir, entry.name);
      const rel = toPosix(relative(dir, abs));
      const st = await lstat(abs);
      if (st.isSymbolicLink()) {
        diagnostics.push(
          packDiag('PCK-E010', `pack chứa symlink '${rel}' bị từ chối (không đi theo liên kết)`, rel),
        );
        continue;
      }
      if (st.isDirectory()) {
        await walk(abs);
        continue;
      }
      if (!st.isFile()) {
        diagnostics.push(
          packDiag('PCK-E010', `pack chứa file đặc biệt '${rel}' bị từ chối`, rel),
        );
        continue;
      }
      if (st.nlink > 1) {
        diagnostics.push(
          packDiag('PCK-E010', `pack chứa hardlink '${rel}' (nlink=${String(st.nlink)}) bị từ chối`, rel),
        );
        continue;
      }
      if (files.length >= limits.maxEntries) {
        diagnostics.push(
          packDiag('PCK-E010', `pack vượt trần ${String(limits.maxEntries)} file`),
        );
        return;
      }
      total += st.size;
      if (total > limits.maxTotalBytes) {
        diagnostics.push(
          packDiag(
            'PCK-E010',
            `pack tổng dung lượng vượt trần ${String(limits.maxTotalBytes)} byte`,
          ),
        );
        return;
      }
      files.push({ path: rel, data: await readFile(abs) });
    }
  };
  await walk(dir);
  return { files, diagnostics };
}

/** Nạp + validate pack từ thư mục. */
export async function loadPackDir(
  dir: string,
  opts?: ValidatePackOptions,
): Promise<ValidatePackResult> {
  const { files, diagnostics } = await readPackDirFiles(dir, opts);
  if (diagnostics.some((d) => d.severity === 'error')) {
    return { ok: false, diagnostics };
  }
  return validatePackFiles(files, opts);
}

/** Nạp + validate pack từ buffer zip (upload). */
export function loadPackZipBuffer(
  buf: Buffer,
  opts?: ValidatePackOptions,
): ValidatePackResult {
  const read = readPackZip(buf, opts?.limits);
  if (!read.ok) return { ok: false, diagnostics: read.diagnostics };
  // Zip đóng gói một thư mục gốc duy nhất (vd acme-valves/pack.yaml)
  // được gỡ một cấp — dạng xuất phổ biến khi nén thư mục bằng tay.
  let files = read.files;
  if (!files.some((f) => f.path === 'pack.yaml')) {
    const roots = new Set(files.map((f) => f.path.split('/')[0] ?? ''));
    if (roots.size === 1) {
      const root = [...roots][0] ?? '';
      if (files.some((f) => f.path === `${root}/pack.yaml`)) {
        files = files.map((f) => ({ path: f.path.slice(root.length + 1), data: f.data }));
      }
    }
  }
  return validatePackFiles(files, opts);
}

/** Nạp + validate pack từ file zip trên đĩa (CLI/thư mục phía server). */
export async function loadPackZipFile(
  path: string,
  opts?: ValidatePackOptions,
): Promise<ValidatePackResult> {
  const limits = resolvePackLimits(opts?.limits);
  const st = await lstat(path).catch(() => null);
  if (st === null || st.isSymbolicLink() || !st.isFile()) {
    return {
      ok: false,
      diagnostics: [
        packDiag('PCK-E010', `file zip pack '${path}' không tồn tại hoặc là symlink/không phải file`),
      ],
    };
  }
  if (st.size > limits.maxZipBytes) {
    return {
      ok: false,
      diagnostics: [
        packDiag(
          'PCK-E010',
          `file zip pack ${String(st.size)} byte vượt trần ${String(limits.maxZipBytes)} byte`,
        ),
      ],
    };
  }
  return loadPackZipBuffer(await readFile(path), opts);
}

async function assertNoSymlinkComponents(base: string, dest: string): Promise<void> {
  const rel = relative(resolve(base), resolve(dest));
  if (rel.startsWith('..') || rel === '') {
    throw new PackError('PCK-E010', `đích cài pack '${dest}' nằm ngoài gốc cho phép '${base}'`);
  }
  let current = resolve(base);
  for (const segment of rel.split(sep)) {
    current = join(current, segment);
    const st = await lstat(current).catch(() => null);
    if (st !== null && st.isSymbolicLink()) {
      throw new PackError(
        'PCK-E010',
        `đường cài pack chứa symlink tại '${current}' bị từ chối`,
      );
    }
  }
}

async function writeFilesToDir(files: readonly PackFileInput[], dir: string): Promise<void> {
  // Kiểm mọi đường trước khi ghi byte đầu tiên: file traversal không
  // được thoát thư mục tạm kể cả khi caller quên validate (phòng thủ
  // nhiều lớp — validatePackFiles là lớp chính).
  for (const file of files) {
    const problem = packPathProblem(file.path);
    if (problem !== null) throw new PackError('PCK-E010', problem);
    const abs = resolve(join(dir, ...file.path.split('/')));
    if (!abs.startsWith(resolve(dir) + sep)) {
      throw new PackError('PCK-E010', `đường file pack '${file.path}' thoát thư mục đích`);
    }
  }
  for (const file of files) {
    const abs = join(dir, ...file.path.split('/'));
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, file.data);
  }
}

function tempSibling(destDir: string, label: string): string {
  return join(
    dirname(destDir),
    `.vcs-pack-${label}-${randomBytes(6).toString('hex')}`,
  );
}

/**
 * Cài pack đã validate vào destDir (chưa tồn tại) atomic: ghi thư mục
 * tạm cùng đĩa → rename. Dest đã tồn tại → PCK-E008 (không ghi đè
 * lặng; nâng cấp dùng swapPackDir hoặc cài version mới cạnh bản cũ).
 */
export async function installPackFiles(
  files: readonly PackFileInput[],
  baseDir: string,
  destDir: string,
): Promise<void> {
  await mkdir(baseDir, { recursive: true });
  await assertNoSymlinkComponents(baseDir, destDir);
  const existing = await lstat(destDir).catch(() => null);
  if (existing !== null) {
    throw new PackError(
      'PCK-E008',
      `đích cài pack '${destDir}' đã tồn tại — không ghi đè lặng (nâng cấp qua preview/áp hoặc đổi version)`,
      409,
    );
  }
  await mkdir(dirname(destDir), { recursive: true });
  await assertNoSymlinkComponents(baseDir, destDir);
  const tmp = tempSibling(destDir, 'tmp');
  try {
    await mkdir(tmp, { recursive: true });
    await writeFilesToDir(files, tmp);
    await rename(tmp, destDir);
  } catch (err) {
    await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    if (err instanceof PackError) throw err;
    throw new PackError(
      'PCK-E010',
      `cài pack vào '${destDir}' lỗi, không để lại partial-write: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}

/**
 * Hoán đổi thư mục pack tại chỗ (nâng cấp pack nguồn dự án) atomic:
 * ghi bản mới ở thư mục tạm → rename cũ sang .bak → rename mới vào
 * đích → xóa .bak. Lỗi ở bất kỳ bước nào sau khi đã dời bản cũ đều
 * rename ngược; bản cũ không mất.
 */
export async function swapPackDir(
  files: readonly PackFileInput[],
  baseDir: string,
  destDir: string,
): Promise<void> {
  await mkdir(baseDir, { recursive: true });
  await assertNoSymlinkComponents(baseDir, destDir);
  const tmp = tempSibling(destDir, 'tmp');
  const bak = tempSibling(destDir, 'bak');
  let movedOld = false;
  try {
    await mkdir(tmp, { recursive: true });
    await writeFilesToDir(files, tmp);
    const existing = await lstat(destDir).catch(() => null);
    if (existing !== null) {
      if (existing.isSymbolicLink() || !existing.isDirectory()) {
        throw new PackError('PCK-E010', `thư mục pack đích '${destDir}' là symlink/không phải thư mục`);
      }
      await rename(destDir, bak);
      movedOld = true;
    }
    try {
      await rename(tmp, destDir);
    } catch (err) {
      if (movedOld) await rename(bak, destDir).catch(() => undefined);
      throw err;
    }
    if (movedOld) await rm(bak, { recursive: true, force: true });
  } catch (err) {
    await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    if (err instanceof PackError) throw err;
    throw new PackError(
      'PCK-E010',
      `hoán đổi pack tại '${destDir}' lỗi, bản cũ giữ nguyên: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}

/** Đọc packs.lock.yaml của dự án; vắng file = lock rỗng, hỏng = diagnostic. */
export async function readPacksLock(
  projectDir: string,
): Promise<{ lock: PacksLock; diagnostics: Diagnostic[]; exists: boolean }> {
  const path = join(projectDir, 'packs.lock.yaml');
  const st = await lstat(path).catch(() => null);
  if (st === null) return { lock: { version: 1, packs: [] }, diagnostics: [], exists: false };
  if (st.isSymbolicLink() || !st.isFile()) {
    return {
      lock: { version: 1, packs: [] },
      diagnostics: [
        packDiag('PCK-E001', 'packs.lock.yaml là symlink/không phải file thường bị từ chối', 'packs.lock.yaml'),
      ],
      exists: true,
    };
  }
  const parsed = parsePacksLockYaml(await readFile(path, 'utf8'), 'packs.lock.yaml');
  if (parsed.value === undefined) {
    return { lock: { version: 1, packs: [] }, diagnostics: parsed.diagnostics, exists: true };
  }
  return { lock: parsed.value, diagnostics: [], exists: true };
}

/** Serialize lock tất định (sắp theo id, YAML tay để diff git sạch). */
export function serializePacksLock(lock: PacksLock): string {
  const lines = [
    '# packs.lock.yaml — ghim pack đã bật cho dự án (P6.5.1).',
    '# Sửa tay hash sẽ bị phát hiện PCK-E007; bật/tắt qua Library Manager hoặc CLI.',
    'version: 1',
    'packs:',
  ];
  const sorted = [...lock.packs].sort((a, b) => (a.id < b.id ? -1 : 1));
  if (sorted.length === 0) lines[3] = 'packs: []';
  for (const entry of sorted) {
    lines.push(
      `  - id: ${entry.id}`,
      `    version: ${entry.version}`,
      `    source: ${entry.source}`,
      `    manifestHash: ${entry.manifestHash}`,
      `    sumsHash: ${entry.sumsHash}`,
      `    enabled: ${entry.enabled ? 'true' : 'false'}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Ghi lock atomic tmp+rename; packs.lock.yaml là symlink → từ chối. */
export async function writePacksLock(projectDir: string, lock: PacksLock): Promise<void> {
  const path = join(projectDir, 'packs.lock.yaml');
  const st = await lstat(path).catch(() => null);
  if (st !== null && (st.isSymbolicLink() || !st.isFile())) {
    throw new PackError('PCK-E010', 'packs.lock.yaml là symlink/không phải file thường — không ghi qua liên kết');
  }
  const tmp = join(projectDir, `.packs.lock.yaml.tmp-${randomBytes(6).toString('hex')}`);
  try {
    await writeFile(tmp, serializePacksLock(lock), 'utf8');
    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => undefined);
    if (err instanceof PackError) throw err;
    throw new PackError(
      'PCK-E010',
      `ghi packs.lock.yaml lỗi, lock cũ giữ nguyên: ${err instanceof Error ? err.message : String(err)}`,
      500,
    );
  }
}
