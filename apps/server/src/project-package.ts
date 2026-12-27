// Gói dự án zip — @vcs/server (M6 §6.1, P6.0.5 Q2=A).
// Xuất: manifest vcs-package.json (schemaVersion 1, kind project,
// files path/size/sha256 sắp xếp tất định) + file định nghĩa; tùy chọn
// kèm `.vcs/` (DB snapshot VACUUM INTO + artifacts). Không bao giờ gồm
// bí mật/.git/node_modules/fixtures-real/workspace.yaml (PJ-W002 đếm số
// file loại trừ). Nhập: kiểm toàn bộ metadata + manifest + hash TRƯỚC
// khi ghi vào thư mục đích — giải nén vào thư mục tạm cùng ổ, validate
// vcs.project.yaml, rồi rename atomic; id trùng 409 PJ-E010.
// Chống zip-slip/bomb/symlink/hardlink/mã hóa/method lạ (PJ-E012..E016).
// Streaming cả hai chiều (yazl/yauzl exact-pin), không nạp zip vào RAM.

import { createHash, randomUUID } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as yazl from 'yazl';
import * as yauzl from 'yauzl';
import { parse as parseYaml } from 'yaml';
import {
  PJ_CATALOG,
  diag,
  packageManifestSchema,
  projectIdSchema,
  projectSchema,
  type Diagnostic,
  type PackageManifest,
} from '@vcs/schemas';
import { openSqlDriver } from '@vcs/store';
import { WorkspaceError, isExcludedPackagePath } from './workspace.js';

export const PACKAGE_MANIFEST_NAME = 'vcs-package.json';
export const PACKAGE_LIMITS = {
  /** Zip nén tối đa 512 MB. */
  maxCompressedBytes: 512 * 1024 * 1024,
  /** Tổng giải nén tối đa 2 GB. */
  maxUncompressedBytes: 2 * 1024 * 1024 * 1024,
  maxEntries: 20_000,
  /** Tỉ lệ nén trần chống zip-bomb (entry > 1 MB). */
  maxRatio: 100,
  maxManifestBytes: 16 * 1024 * 1024,
} as const;

export type PackageLimits = { [K in keyof typeof PACKAGE_LIMITS]: number };

function pkgError(code: string, status: number, message: string): WorkspaceError {
  return new WorkspaceError(code, status, message);
}

export function packageDiagnostic(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, PJ_CATALOG.get(code)?.hint);
}

async function hashFile(path: string): Promise<{ size: number; sha256: string }> {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    const buf = chunk as Buffer;
    size += buf.length;
    hash.update(buf);
  }
  return { size, sha256: hash.digest('hex') };
}

interface CollectedFile {
  rel: string;
  abs: string;
  size: number;
  sha256: string;
}

export interface ExportPackageOptions {
  projectDir: string;
  projectId: string;
  projectName: string;
  includeResults: boolean;
  outPath: string;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
  limits?: Partial<PackageLimits>;
}

export interface ExportPackageResult {
  manifest: PackageManifest;
  /** SHA-256 của đúng bytes manifest trong zip (P6.7.5 OQ-711). */
  manifestSha256: string;
  /** SHA-256 của file zip đã ghi. */
  sha256: string;
  size: number;
  fileCount: number;
  excludedCount: number;
  /** Mẫu đường dẫn bị loại trừ (tối đa 20) để hiện PJ-W002. */
  excludedSample: string[];
}

const FIXED_MTIME = new Date('2000-01-01T00:00:00.000Z');

/**
 * Thu thập file đóng gói: định nghĩa (trừ loại trừ Q2) + tùy chọn
 * `.vcs/vcs.db` (snapshot) và `.vcs/artifacts/**`. Symlink/hardlink
 * (nlink>1) bị bỏ qua + đếm loại trừ, không theo ra ngoài dự án.
 */
async function collectFiles(
  opts: ExportPackageOptions,
  limits: PackageLimits,
): Promise<{ files: CollectedFile[]; excluded: string[]; cleanup: () => Promise<void> }> {
  const root = resolve(opts.projectDir);
  const files: CollectedFile[] = [];
  const excluded: string[] = [];
  let snapshotDir: string | undefined;

  const walk = (dir: string, relBase: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const rel = relBase === '' ? entry.name : `${relBase}/${entry.name}`;
      const abs = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        excluded.push(rel);
        continue;
      }
      if (entry.isDirectory()) {
        if (rel === '.vcs') {
          if (opts.includeResults) walk(abs, rel);
          else excluded.push(rel);
          continue;
        }
        if (rel.startsWith('.vcs/')) {
          // Trong .vcs chỉ artifacts/ được đóng gói; thư mục con artifacts
          // vẫn qua lọc bí mật/.git như định nghĩa (gate P6.0.5).
          if (
            (rel === '.vcs/artifacts' || rel.startsWith('.vcs/artifacts/')) &&
            !isExcludedPackagePath(rel)
          )
            walk(abs, rel);
          else excluded.push(rel);
          continue;
        }
        if (isExcludedPackagePath(rel)) {
          excluded.push(rel);
          continue;
        }
        walk(abs, rel);
        continue;
      }
      if (!entry.isFile()) {
        excluded.push(rel);
        continue;
      }
      if (rel.startsWith('.vcs/')) {
        if (rel === '.vcs/vcs.db') {
          // vcs.db xử lý bằng snapshot bên dưới, không chép file sống.
        } else if (
          rel.startsWith('.vcs/artifacts/') &&
          !isExcludedPackagePath(rel) &&
          lstatSync(abs).nlink <= 1
        ) {
          // Artifact qua cùng lọc bí mật/hardlink như file định nghĩa:
          // .env/token/.pem hay hardlink trỏ ra ngoài không vào gói.
          files.push({ rel, abs, size: 0, sha256: '' });
        } else {
          excluded.push(rel);
        }
        continue;
      }
      if (rel === PACKAGE_MANIFEST_NAME || isExcludedPackagePath(rel)) {
        excluded.push(rel);
        continue;
      }
      const st = lstatSync(abs);
      if (st.nlink > 1) {
        excluded.push(rel);
        continue;
      }
      files.push({ rel, abs, size: 0, sha256: '' });
    }
  };
  walk(root, '');

  if (opts.includeResults) {
    const dbPath = join(root, '.vcs', 'vcs.db');
    if (existsSync(dbPath)) {
      snapshotDir = await mkdtemp(join(tmpdir(), 'vcs-pkg-db-'));
      const snapshotPath = join(snapshotDir, 'vcs.db');
      const driver = openSqlDriver(dbPath);
      try {
        // VACUUM INTO: snapshot nhất quán kể cả WAL chưa checkpoint,
        // không khóa lâu DB đang mở của session.
        driver.exec(`VACUUM INTO '${snapshotPath.replace(/'/g, "''")}'`);
      } finally {
        driver.close();
      }
      files.push({ rel: '.vcs/vcs.db', abs: snapshotPath, size: 0, sha256: '' });
    }
  }

  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  if (files.length + 1 > limits.maxEntries) {
    throw pkgError(
      'PJ-E015',
      413,
      `dự án '${opts.projectId}' có ${String(files.length)} file, vượt trần ${String(limits.maxEntries)} entry của gói`,
    );
  }
  let total = 0;
  for (const file of files) {
    const hashed = await hashFile(file.abs);
    file.size = hashed.size;
    file.sha256 = hashed.sha256;
    total += hashed.size;
    if (total > limits.maxUncompressedBytes) {
      throw pkgError(
        'PJ-E015',
        413,
        `dự án '${opts.projectId}' vượt trần giải nén ${String(limits.maxUncompressedBytes)} byte của gói`,
      );
    }
  }
  if (!files.some((f) => f.rel === 'vcs.project.yaml')) {
    throw pkgError(
      'PJ-E012',
      422,
      `dự án '${opts.projectId}' thiếu vcs.project.yaml — không xuất gói được`,
    );
  }
  return {
    files,
    excluded,
    cleanup: async () => {
      if (snapshotDir !== undefined) await rm(snapshotDir, { recursive: true, force: true });
    },
  };
}

export async function exportProjectPackage(
  opts: ExportPackageOptions,
): Promise<ExportPackageResult> {
  const limits: PackageLimits = { ...PACKAGE_LIMITS, ...opts.limits };
  const { files, excluded, cleanup } = await collectFiles(opts, limits);
  try {
    const manifest: PackageManifest = {
      schemaVersion: 1,
      kind: 'project',
      projectId: opts.projectId,
      projectName: opts.projectName,
      includeResults: opts.includeResults,
      files: files.map((f) => ({ path: f.rel, size: f.size, sha256: f.sha256 })),
    };
    const manifestBuf = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    const zip = new yazl.ZipFile();
    zip.addBuffer(manifestBuf, PACKAGE_MANIFEST_NAME, { mtime: FIXED_MTIME, mode: 0o100644 });
    for (const file of files) {
      zip.addFile(file.abs, file.rel, { mtime: FIXED_MTIME, mode: 0o100644 });
    }
    zip.end();
    let written = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        written += chunk.length;
        if (written > limits.maxCompressedBytes) {
          cb(
            pkgError(
              'PJ-E015',
              413,
              `gói dự án '${opts.projectId}' vượt trần nén ${String(limits.maxCompressedBytes)} byte`,
            ),
          );
          return;
        }
        opts.onProgress?.(Math.min(99, Math.floor((written / Math.max(1, limits.maxCompressedBytes)) * 100)));
        cb(null, chunk);
      },
    });
    mkdirSync(dirname(resolve(opts.outPath)), { recursive: true });
    try {
      await pipeline(
        zip.outputStream as Readable,
        counter,
        createWriteStream(opts.outPath),
        ...(opts.signal !== undefined ? [{ signal: opts.signal }] : []),
      );
    } catch (err) {
      rmSync(opts.outPath, { force: true });
      throw err;
    }
    opts.onProgress?.(100);
    const zipHash = await hashFile(opts.outPath);
    return {
      manifest,
      manifestSha256: createHash('sha256').update(manifestBuf).digest('hex'),
      sha256: zipHash.sha256,
      size: written,
      fileCount: files.length,
      excludedCount: excluded.length,
      excludedSample: excluded.slice(0, 20),
    };
  } finally {
    await cleanup();
  }
}

// --- Nhập gói ------------------------------------------------------------------

interface ZipEntryMeta {
  entry: yauzl.Entry;
  name: string;
  isDir: boolean;
}

function validateEntryPath(name: string): void {
  if (
    name === '' ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.startsWith('/') ||
    /^[A-Za-z]:/.test(name)
  ) {
    throw pkgError('PJ-E014', 422, `entry zip '${name}' có đường dẫn nguy hiểm (tuyệt đối/ổ đĩa/backslash)`);
  }
  const segments = name.split('/');
  for (const [i, segment] of segments.entries()) {
    if (segment === '..' || segment === '.') {
      throw pkgError('PJ-E014', 422, `entry zip '${name}' chứa đoạn '${segment}' (zip-slip)`);
    }
    if (segment === '' && i !== segments.length - 1) {
      throw pkgError('PJ-E014', 422, `entry zip '${name}' có đoạn rỗng trong đường dẫn`);
    }
    if (segment !== '' && (segment.endsWith('.') || segment.endsWith(' '))) {
      // Windows cắt đuôi chấm/khoảng trắng: 'a.txt.' ghi đè 'a.txt' im lặng.
      throw pkgError('PJ-E014', 422, `entry zip '${name}' có đoạn kết thúc bằng chấm/khoảng trắng`);
    }
  }
}

function openZip(zipPath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolvePromise, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, validateEntrySizes: false, autoClose: false }, (err, zip) => {
      if (err) {
        reject(pkgError('PJ-E012', 422, `không mở được zip: ${err.message}`));
      } else {
        resolvePromise(zip);
      }
    });
  });
}

async function readEntries(zip: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  const entries: yauzl.Entry[] = [];
  await new Promise<void>((resolvePromise, reject) => {
    zip.on('entry', (entry: yauzl.Entry) => {
      entries.push(entry);
      zip.readEntry();
    });
    zip.on('end', () => {
      resolvePromise();
    });
    zip.on('error', (err: Error) => {
      // yauzl tự chặn zip-slip/đường tuyệt đối trước khi phát entry.
      const slip = /invalid relative path|absolute path/.test(err.message);
      reject(
        pkgError(
          slip ? 'PJ-E014' : 'PJ-E012',
          422,
          slip ? `entry zip nguy hiểm: ${err.message}` : `zip hỏng: ${err.message}`,
        ),
      );
    });
    zip.readEntry();
  });
  return entries;
}

function openEntryStream(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Readable> {
  return new Promise((resolvePromise, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err) {
        reject(pkgError('PJ-E012', 422, `không đọc được entry '${entry.fileName}': ${err.message}`));
      } else {
        resolvePromise(stream);
      }
    });
  });
}

async function readEntryBuffer(
  zip: yauzl.ZipFile,
  entry: yauzl.Entry,
  maxBytes: number,
): Promise<Buffer> {
  const stream = await openEntryStream(zip, entry);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) {
      throw pkgError('PJ-E015', 413, `entry '${entry.fileName}' vượt trần ${String(maxBytes)} byte`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export interface InspectedPackage {
  manifest: PackageManifest;
  entries: ZipEntryMeta[];
}

/** Kiểm metadata + manifest của gói, chưa giải nén file nào. */
export async function inspectProjectPackage(
  zipPath: string,
  limitsOverride?: Partial<PackageLimits>,
): Promise<{ zip: yauzl.ZipFile; inspected: InspectedPackage }> {
  const limits: PackageLimits = { ...PACKAGE_LIMITS, ...limitsOverride };
  const st = statSync(zipPath);
  if (st.size > limits.maxCompressedBytes) {
    throw pkgError(
      'PJ-E015',
      413,
      `file zip ${String(st.size)} byte vượt trần nén ${String(limits.maxCompressedBytes)} byte`,
    );
  }
  const zip = await openZip(zipPath);
  try {
    const rawEntries = await readEntries(zip);
    if (rawEntries.length > limits.maxEntries) {
      throw pkgError(
        'PJ-E015',
        413,
        `gói có ${String(rawEntries.length)} entry, vượt trần ${String(limits.maxEntries)}`,
      );
    }
    const seen = new Set<string>();
    const entries: ZipEntryMeta[] = [];
    let totalUncompressed = 0;
    let totalCompressed = 0;
    for (const entry of rawEntries) {
      const name = entry.fileName;
      validateEntryPath(name);
      // Trùng không phân biệt hoa/thường: Windows/macOS ghi đè im lặng
      // file trước dù hash từng entry đều khớp manifest.
      if (seen.has(name.toLowerCase())) {
        throw pkgError('PJ-E012', 422, `gói có entry trùng (hoa/thường) '${name}'`);
      }
      seen.add(name.toLowerCase());
      const isDir = name.endsWith('/');
      if ((entry.generalPurposeBitFlag & 0x1) !== 0 || entry.isEncrypted()) {
        throw pkgError('PJ-E016', 422, `entry '${name}' bị mã hóa — gói VCS không đặt mật khẩu`);
      }
      if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
        throw pkgError(
          'PJ-E016',
          422,
          `entry '${name}' dùng phương pháp nén ${String(entry.compressionMethod)} không hỗ trợ (chỉ store/deflate)`,
        );
      }
      const unixMode = entry.externalFileAttributes >>> 16;
      const fileType = unixMode & 0o170000;
      if (unixMode !== 0 && fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
        throw pkgError(
          'PJ-E014',
          422,
          `entry '${name}' là symlink/liên kết/đặc biệt (mode ${unixMode.toString(8)}) — bị từ chối`,
        );
      }
      if (!isDir) {
        if (name !== PACKAGE_MANIFEST_NAME && isExcludedPackagePath(name)) {
          throw pkgError(
            'PJ-E012',
            422,
            `gói chứa file không được đóng gói '${name}' (bí mật/.git/node_modules/fixtures-real/workspace.yaml)`,
          );
        }
        if (
          name.startsWith('.vcs/') &&
          name !== '.vcs/vcs.db' &&
          !name.startsWith('.vcs/artifacts/')
        ) {
          throw pkgError('PJ-E012', 422, `gói chứa file .vcs không hợp lệ '${name}'`);
        }
        totalUncompressed += entry.uncompressedSize;
        totalCompressed += entry.compressedSize;
        if (totalUncompressed > limits.maxUncompressedBytes) {
          throw pkgError(
            'PJ-E015',
            413,
            `gói giải nén vượt trần ${String(limits.maxUncompressedBytes)} byte (zip-bomb?)`,
          );
        }
        if (
          entry.uncompressedSize > 1024 * 1024 &&
          entry.compressedSize > 0 &&
          entry.uncompressedSize / entry.compressedSize > limits.maxRatio
        ) {
          throw pkgError(
            'PJ-E015',
            413,
            `entry '${name}' tỉ lệ nén ${String(Math.round(entry.uncompressedSize / entry.compressedSize))} vượt trần ${String(limits.maxRatio)} (zip-bomb?)`,
          );
        }
      }
      entries.push({ entry, name, isDir });
    }
    if (
      totalUncompressed > 1024 * 1024 &&
      totalCompressed > 0 &&
      totalUncompressed / totalCompressed > limits.maxRatio
    ) {
      throw pkgError('PJ-E015', 413, 'gói có tỉ lệ nén tổng vượt trần (zip-bomb?)');
    }

    const manifestMeta = entries.find((e) => e.name === PACKAGE_MANIFEST_NAME && !e.isDir);
    if (manifestMeta === undefined) {
      throw pkgError('PJ-E012', 422, `gói thiếu ${PACKAGE_MANIFEST_NAME} ở gốc zip`);
    }
    const manifestBuf = await readEntryBuffer(zip, manifestMeta.entry, limits.maxManifestBytes);
    let manifestRaw: unknown;
    try {
      manifestRaw = JSON.parse(manifestBuf.toString('utf8')) as unknown;
    } catch {
      throw pkgError('PJ-E012', 422, `${PACKAGE_MANIFEST_NAME} không phải JSON hợp lệ`);
    }
    const parsed = packageManifestSchema.safeParse(manifestRaw);
    if (!parsed.success) {
      throw pkgError(
        'PJ-E012',
        422,
        `${PACKAGE_MANIFEST_NAME} sai schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    const manifest = parsed.data;
    const manifestPaths = new Set<string>();
    for (const file of manifest.files) {
      validateEntryPath(file.path);
      if (manifestPaths.has(file.path)) {
        throw pkgError('PJ-E013', 422, `manifest khai trùng file '${file.path}'`);
      }
      manifestPaths.add(file.path);
    }
    const fileEntries = entries.filter((e) => !e.isDir && e.name !== PACKAGE_MANIFEST_NAME);
    if (fileEntries.length !== manifest.files.length) {
      throw pkgError(
        'PJ-E013',
        422,
        `manifest khai ${String(manifest.files.length)} file nhưng zip có ${String(fileEntries.length)} file`,
      );
    }
    for (const meta of fileEntries) {
      const declared = manifest.files.find((f) => f.path === meta.name);
      if (declared === undefined) {
        throw pkgError('PJ-E013', 422, `file '${meta.name}' trong zip không có trong manifest`);
      }
      if (declared.size !== meta.entry.uncompressedSize) {
        throw pkgError(
          'PJ-E013',
          422,
          `file '${meta.name}' size ${String(meta.entry.uncompressedSize)} lệch manifest ${String(declared.size)}`,
        );
      }
    }
    if (!manifestPaths.has('vcs.project.yaml')) {
      throw pkgError('PJ-E012', 422, 'gói thiếu vcs.project.yaml');
    }
    return { zip, inspected: { manifest, entries } };
  } catch (err) {
    zip.close();
    throw err;
  }
}

export interface ImportPackageOptions {
  zipPath: string;
  workspaceRoot: string;
  id: string;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
  limits?: Partial<PackageLimits>;
}

export interface ImportPackageResult {
  id: string;
  manifest: PackageManifest;
  fileCount: number;
}

/**
 * Nhập gói thành dự án mới: verify metadata/manifest → giải nén thư mục
 * tạm cùng ổ trong workspace + verify hash từng file → validate
 * vcs.project.yaml → rename atomic. Lỗi bất kỳ: xóa tạm, không để dở.
 */
export async function importProjectPackage(
  opts: ImportPackageOptions,
): Promise<ImportPackageResult> {
  if (!projectIdSchema.safeParse(opts.id).success) {
    throw pkgError('PJ-E006', 400, `id dự án '${opts.id}' không hợp lệ`);
  }
  const root = resolve(opts.workspaceRoot);
  const dest = join(root, opts.id);
  if (existsSync(dest)) {
    throw pkgError('PJ-E010', 409, `dự án/thư mục '${opts.id}' đã tồn tại — không ghi đè`);
  }
  const { zip, inspected } = await inspectProjectPackage(opts.zipPath, opts.limits);
  const tmpDir = join(root, `.vcs-import-${randomUUID()}`);
  try {
    mkdirSync(tmpDir);
    const declared = new Map(inspected.manifest.files.map((f) => [f.path, f]));
    const fileEntries = inspected.entries.filter(
      (e) => !e.isDir && e.name !== PACKAGE_MANIFEST_NAME,
    );
    let done = 0;
    for (const meta of fileEntries) {
      if (opts.signal?.aborted === true) {
        throw pkgError('PJ-E012', 499, 'nhập gói bị hủy');
      }
      const target = join(tmpDir, ...meta.name.split('/'));
      if (!resolve(target).startsWith(resolve(tmpDir) + sep)) {
        throw pkgError('PJ-E014', 422, `entry '${meta.name}' thoát thư mục đích (zip-slip)`);
      }
      mkdirSync(dirname(target), { recursive: true });
      const hash = createHash('sha256');
      let size = 0;
      const stream = await openEntryStream(zip, meta.entry);
      const tap = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          size += chunk.length;
          hash.update(chunk);
          cb(null, chunk);
        },
      });
      await pipeline(stream, tap, createWriteStream(target));
      const expect = declared.get(meta.name) as { size: number; sha256: string };
      if (size !== expect.size || hash.digest('hex') !== expect.sha256) {
        throw pkgError(
          'PJ-E013',
          422,
          `file '${meta.name}' hash/size lệch manifest — gói đã bị sửa/hỏng`,
        );
      }
      done += 1;
      opts.onProgress?.(Math.floor((done / Math.max(1, fileEntries.length)) * 100));
    }
    // Validate định nghĩa trước khi rename vào workspace.
    const projectPath = join(tmpDir, 'vcs.project.yaml');
    let projectRaw: unknown;
    try {
      projectRaw = parseYaml(readFileSync(projectPath, 'utf8')) as unknown;
    } catch (err) {
      throw pkgError(
        'PJ-E012',
        422,
        `vcs.project.yaml trong gói không parse được: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const checked = projectSchema.safeParse(projectRaw);
    if (!checked.success) {
      throw pkgError(
        'PJ-E012',
        422,
        `vcs.project.yaml trong gói sai schema: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    const dbPath = join(tmpDir, '.vcs', 'vcs.db');
    if (existsSync(dbPath)) {
      const header = readFileSync(dbPath).subarray(0, 16).toString('utf8');
      if (header !== 'SQLite format 3\0') {
        throw pkgError('PJ-E012', 422, '.vcs/vcs.db trong gói không phải SQLite hợp lệ');
      }
    }
    if (existsSync(dest)) {
      throw pkgError('PJ-E010', 409, `dự án/thư mục '${opts.id}' đã tồn tại — không ghi đè`);
    }
    renameSync(tmpDir, dest);
    return { id: opts.id, manifest: inspected.manifest, fileCount: fileEntries.length };
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  } finally {
    zip.close();
  }
}
