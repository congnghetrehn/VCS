// Archive guard cho .zap*/.zip không tin cậy — @vcs/importers (M6.8,
// P6.8.1 docs/plans/P6.8.1.md mục 5). VCS không tự giải nén: preflight
// metadata central directory + local header, bản sao chỉ-đọc tên ngẫu
// nhiên trong thư mục tạm riêng, hash gốc trước/sau. Mọi entry độc bị
// từ chối TRƯỚC khi spawn sidecar. Nhận diện theo nội dung, không theo đuôi.

import { randomBytes } from 'node:crypto';
import { chmod, copyFile, lstat, mkdtemp, open, rm, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Diagnostic } from '@vcs/schemas';
import { intakeDiag, resolveIntakeLimits, type IntakeLimits } from './model.js';
import { sha256File } from './rung-manifest.js';

export interface ArchiveEntryInfo {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
  method: number;
  isDirectory: boolean;
}

export interface ArchivePreflight {
  ok: boolean;
  fileName: string;
  fileSizeBytes: number;
  /** SHA-256 file gốc; vắng khi file không đọc được. */
  fileSha256?: string;
  entries: ArchiveEntryInfo[];
  totalUncompressedBytes: number;
  diagnostics: Diagnostic[];
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
/** Trần đọc central directory vào RAM (100.000 entry thực tế ≪ trần này). */
const MAX_CENTRAL_DIRECTORY_BYTES = 64 * 1024 * 1024;

function fail(
  fileName: string,
  fileSizeBytes: number,
  diagnostic: Diagnostic,
  fileSha256?: string,
): ArchivePreflight {
  return {
    ok: false,
    fileName,
    fileSizeBytes,
    ...(fileSha256 !== undefined ? { fileSha256 } : {}),
    entries: [],
    totalUncompressedBytes: 0,
    diagnostics: [diagnostic],
  };
}

async function readRange(handle: FileHandle, start: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const { bytesRead } = await handle.read(buffer, read, length - read, start + read);
    if (bytesRead === 0) break;
    read += bytesRead;
  }
  return buffer.subarray(0, read);
}

interface EndRecord {
  entries: number;
  centralSize: number;
  centralOffset: number;
  eocdOffset: number;
}

async function readEndRecord(
  handle: FileHandle,
  fileSize: number,
): Promise<EndRecord | { error: string }> {
  const tailLength = Math.min(fileSize, 22 + 65_535);
  const tail = await readRange(handle, fileSize - tailLength, tailLength);
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) !== EOCD_SIGNATURE) continue;
    const commentLength = tail.readUInt16LE(i + 20);
    if (i + 22 + commentLength !== tail.length) continue;
    const disk = tail.readUInt16LE(i + 4);
    const centralDisk = tail.readUInt16LE(i + 6);
    if (disk !== 0 || centralDisk !== 0) return { error: 'archive nhiều đĩa (multi-disk) không được hỗ trợ' };
    let entries = tail.readUInt16LE(i + 10);
    let centralSize = tail.readUInt32LE(i + 12);
    let centralOffset = tail.readUInt32LE(i + 16);
    const eocdOffset = fileSize - tailLength + i;
    const saturated =
      entries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff;
    if (saturated) {
      // ZIP64: locator 20 byte ngay trước EOCD, record trước locator.
      if (eocdOffset < 20) return { error: 'thiếu ZIP64 locator' };
      const locator = await readRange(handle, eocdOffset - 20, 20);
      if (locator.length < 20 || locator.readUInt32LE(0) !== ZIP64_LOCATOR_SIGNATURE) {
        return { error: 'ZIP64 locator hỏng' };
      }
      const zip64OffsetBig = locator.readBigUInt64LE(8);
      if (zip64OffsetBig > BigInt(Number.MAX_SAFE_INTEGER)) {
        return { error: 'ZIP64 end record vượt giới hạn địa chỉ' };
      }
      const zip64Offset = Number(zip64OffsetBig);
      const record = await readRange(handle, zip64Offset, 56);
      if (record.length < 56 || record.readUInt32LE(0) !== ZIP64_EOCD_SIGNATURE) {
        return { error: 'ZIP64 end record hỏng' };
      }
      const entriesBig = record.readBigUInt64LE(32);
      const sizeBig = record.readBigUInt64LE(40);
      const offsetBig = record.readBigUInt64LE(48);
      if (
        entriesBig > BigInt(Number.MAX_SAFE_INTEGER) ||
        sizeBig > BigInt(Number.MAX_SAFE_INTEGER) ||
        offsetBig > BigInt(Number.MAX_SAFE_INTEGER)
      ) {
        return { error: 'ZIP64 khai báo kích thước vượt giới hạn an toàn' };
      }
      entries = Number(entriesBig);
      centralSize = Number(sizeBig);
      centralOffset = Number(offsetBig);
    }
    return { entries, centralSize, centralOffset, eocdOffset };
  }
  return { error: 'không tìm thấy end record của zip (file cắt ngắn hoặc không phải zip)' };
}

function decodeEntryName(nameBytes: Buffer, flags: number): string | null {
  if (nameBytes.includes(0)) return null;
  if ((flags & 0x0800) !== 0) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
    } catch {
      return null;
    }
  }
  return nameBytes.toString('latin1');
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function entryNameProblem(name: string): string | null {
  if (name === '') return 'entry không có tên';
  if (name.includes('\\')) return `entry '${name}' chứa backslash (thoát thư mục kiểu Windows)`;
  if (name.startsWith('/') || name.startsWith('//')) return `entry '${name}' là đường tuyệt đối`;
  if (/^[A-Za-z]:/.test(name)) return `entry '${name}' chứa ổ đĩa Windows`;
  // Dấu ':' ở bất kỳ đâu là alternate data stream kiểu Windows
  // (dir/file.txt:stream) — chặn trước spawn (gate đối kháng P6.8.1).
  if (name.includes(':')) return `entry '${name}' chứa ':' (alternate data stream Windows)`;
  const isDirectory = name.endsWith('/');
  const segments = name.split('/');
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i] ?? '';
    if (segment === '..' || segment === '.') {
      return `entry '${name}' chứa đoạn '${segment}' (path traversal)`;
    }
    if (segment === '' && !(isDirectory && i === segments.length - 1)) {
      return `entry '${name}' chứa đoạn rỗng trong đường dẫn`;
    }
    if (/[. ]$/.test(segment) && segment !== '') {
      return `entry '${name}' có đoạn kết thúc bằng chấm/khoảng trắng (Windows)`;
    }
    if (segment !== '' && WINDOWS_RESERVED.test(segment)) {
      return `entry '${name}' chứa tên thiết bị dành riêng Windows '${segment}'`;
    }
    // Ký tự điều khiển trong tên entry.
    for (const ch of segment) {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) return `entry chứa ký tự điều khiển trong tên`;
    }
  }
  return null;
}

function parseZip64Extra(
  extra: Buffer,
  fields: { uncompressed: number; compressed: number; localOffset: number },
): { uncompressed: number; compressed: number; localOffset: number } | null {
  let offset = 0;
  const out = { ...fields };
  while (offset + 4 <= extra.length) {
    const id = extra.readUInt16LE(offset);
    const size = extra.readUInt16LE(offset + 2);
    const dataStart = offset + 4;
    if (dataStart + size > extra.length) return null;
    if (id === 0x0001) {
      let p = dataStart;
      const take = (): number | null => {
        if (p + 8 > dataStart + size) return null;
        const value = extra.readBigUInt64LE(p);
        p += 8;
        return value > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(value);
      };
      if (out.uncompressed === 0xffffffff) {
        const v = take();
        if (v === null) return null;
        out.uncompressed = v;
      }
      if (out.compressed === 0xffffffff) {
        const v = take();
        if (v === null) return null;
        out.compressed = v;
      }
      if (out.localOffset === 0xffffffff) {
        const v = take();
        if (v === null) return null;
        out.localOffset = v;
      }
    }
    offset = dataStart + size;
  }
  return offset === extra.length ? out : null;
}

/** Preflight archive không tin cậy. Không giải nén, không spawn. */
export async function preflightArchive(
  filePath: string,
  limitsInput?: Partial<IntakeLimits>,
): Promise<ArchivePreflight> {
  const limits = resolveIntakeLimits(limitsInput);
  const fileName = basename(filePath);
  let st;
  try {
    st = await lstat(filePath);
  } catch (err) {
    return fail(
      fileName,
      0,
      intakeDiag(
        'INTAKE-E012',
        `không đọc được file intake ${filePath} (${err instanceof Error ? err.message : String(err)})`,
        filePath,
      ),
    );
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    return fail(
      fileName,
      st.size,
      intakeDiag(
        'INTAKE-E012',
        `file intake ${filePath} không phải file thường (symlink/thư mục/đặc biệt bị từ chối)`,
        filePath,
      ),
    );
  }
  if (st.size === 0) {
    return fail(
      fileName,
      0,
      intakeDiag('INTAKE-E005', `archive ${fileName} rỗng (0 byte)`, filePath),
    );
  }
  if (st.size > limits.maxFileBytes) {
    return fail(
      fileName,
      st.size,
      intakeDiag(
        'INTAKE-E007',
        `archive ${fileName} ${String(st.size)} byte vượt trần ${String(limits.maxFileBytes)} byte`,
        filePath,
      ),
    );
  }
  const fileSha256 = await sha256File(filePath);
  const handle = await open(filePath, 'r');
  try {
    const magic = await readRange(handle, 0, 4);
    const isZip =
      magic.length === 4 &&
      magic[0] === 0x50 &&
      magic[1] === 0x4b &&
      ((magic[2] === 0x03 && magic[3] === 0x04) || (magic[2] === 0x05 && magic[3] === 0x06));
    if (!isZip) {
      return fail(
        fileName,
        st.size,
        intakeDiag(
          'INTAKE-E005',
          `archive ${fileName} không phải zip theo nội dung (magic bytes không khớp; nhận diện không theo đuôi file)`,
          filePath,
        ),
        fileSha256,
      );
    }
    const end = await readEndRecord(handle, st.size);
    if ('error' in end) {
      return fail(
        fileName,
        st.size,
        intakeDiag('INTAKE-E005', `archive ${fileName} hỏng: ${end.error}`, filePath),
        fileSha256,
      );
    }
    if (end.entries === 0) {
      return fail(
        fileName,
        st.size,
        intakeDiag('INTAKE-E005', `archive ${fileName} không chứa entry nào`, filePath),
        fileSha256,
      );
    }
    if (end.entries > limits.maxEntries) {
      return fail(
        fileName,
        st.size,
        intakeDiag(
          'INTAKE-E007',
          `archive ${fileName} khai ${String(end.entries)} entry vượt trần ${String(limits.maxEntries)}`,
          filePath,
        ),
        fileSha256,
      );
    }
    if (
      end.centralOffset > st.size ||
      end.centralSize > st.size ||
      end.centralOffset + end.centralSize > end.eocdOffset ||
      end.centralSize > MAX_CENTRAL_DIRECTORY_BYTES
    ) {
      return fail(
        fileName,
        st.size,
        intakeDiag(
          'INTAKE-E005',
          `archive ${fileName} central directory không nhất quán (offset ${String(end.centralOffset)}, kích thước ${String(end.centralSize)}, file ${String(st.size)} byte)`,
          filePath,
        ),
        fileSha256,
      );
    }
    const central = await readRange(handle, end.centralOffset, end.centralSize);
    if (central.length !== end.centralSize) {
      return fail(
        fileName,
        st.size,
        intakeDiag('INTAKE-E005', `archive ${fileName} central directory bị cắt ngắn`, filePath),
        fileSha256,
      );
    }

    const entries: ArchiveEntryInfo[] = [];
    const seenExact = new Set<string>();
    const seenNormalized = new Map<string, string>();
    let totalUncompressed = 0;
    let totalCompressed = 0;
    let pos = 0;
    for (let index = 0; index < end.entries; index += 1) {
      if (pos + 46 > central.length || central.readUInt32LE(pos) !== CENTRAL_SIGNATURE) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E005',
            `archive ${fileName} central directory hỏng tại entry ${String(index + 1)}/${String(end.entries)}`,
            filePath,
          ),
          fileSha256,
        );
      }
      const flags = central.readUInt16LE(pos + 8);
      const method = central.readUInt16LE(pos + 10);
      const nameLength = central.readUInt16LE(pos + 28);
      const extraLength = central.readUInt16LE(pos + 30);
      const commentLength = central.readUInt16LE(pos + 32);
      const externalAttrs = central.readUInt32LE(pos + 38);
      const entryEnd = pos + 46 + nameLength + extraLength + commentLength;
      if (entryEnd > central.length) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} central entry ${String(index + 1)} bị cắt ngắn`, filePath),
          fileSha256,
        );
      }
      const nameBytes = central.subarray(pos + 46, pos + 46 + nameLength);
      const extra = central.subarray(pos + 46 + nameLength, pos + 46 + nameLength + extraLength);
      const sizes = parseZip64Extra(extra, {
        uncompressed: central.readUInt32LE(pos + 24),
        compressed: central.readUInt32LE(pos + 20),
        localOffset: central.readUInt32LE(pos + 42),
      });
      if (sizes === null) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} ZIP64 extra hỏng tại entry ${String(index + 1)}`, filePath),
          fileSha256,
        );
      }
      const name = decodeEntryName(nameBytes, flags);
      if (name === null) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E006', `archive ${fileName} entry ${String(index + 1)} tên không giải mã được an toàn`, filePath),
          fileSha256,
        );
      }
      const problem = entryNameProblem(name);
      if (problem !== null) {
        return fail(fileName, st.size, intakeDiag('INTAKE-E006', problem, filePath), fileSha256);
      }
      const normalized = name.replace(/\/$/, '').normalize('NFC').toLowerCase();
      if (seenExact.has(name)) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E006', `archive ${fileName} trùng entry '${name}'`, filePath),
          fileSha256,
        );
      }
      const previous = seenNormalized.get(normalized);
      if (previous !== undefined) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E006',
            `archive ${fileName} entry '${name}' trùng chuẩn hóa hoa-thường/Unicode với '${previous}'`,
            filePath,
          ),
          fileSha256,
        );
      }
      seenExact.add(name);
      seenNormalized.set(normalized, name);

      if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E006', `archive ${fileName} entry '${name}' bị mã hóa`, filePath),
          fileSha256,
        );
      }
      if (method !== 0 && method !== 8) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E006',
            `archive ${fileName} entry '${name}' dùng phương pháp nén ${String(method)} không được phép (chỉ stored/deflate)`,
            filePath,
          ),
          fileSha256,
        );
      }
      // Unix mode ở external attrs. Hardlink không có trường riêng trong
      // zip; symlink/device/fifo/socket lộ qua file-type bits. Kiểm bất kể
      // version-made-by: extractor khác nhau tôn trọng mode bits khác nhau,
      // khai DOS mà nhét mode symlink là parser confusion (gate P6.8.1).
      {
        const mode = externalAttrs >>> 16;
        const fileType = mode & 0o170000;
        if (fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
          return fail(
            fileName,
            st.size,
            intakeDiag(
              'INTAKE-E006',
              `archive ${fileName} entry '${name}' là symlink/liên kết/đặc biệt (unix mode ${mode.toString(8)})`,
              filePath,
            ),
            fileSha256,
          );
        }
      }
      totalUncompressed += sizes.uncompressed;
      totalCompressed += sizes.compressed;
      if (totalUncompressed > limits.maxUncompressedBytes) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E007',
            `archive ${fileName} tổng giải nén khai báo vượt trần ${String(limits.maxUncompressedBytes)} byte (zip bomb?)`,
            filePath,
          ),
          fileSha256,
        );
      }
      if (
        sizes.uncompressed >= 1024 * 1024 &&
        sizes.compressed > 0 &&
        sizes.uncompressed / sizes.compressed > limits.maxCompressionRatio
      ) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E007',
            `archive ${fileName} entry '${name}' tỉ lệ nén ${String(Math.round(sizes.uncompressed / sizes.compressed))}:1 vượt trần ${String(limits.maxCompressionRatio)}:1 (zip bomb?)`,
            filePath,
          ),
          fileSha256,
        );
      }
      if (sizes.compressed === 0 && sizes.uncompressed > 0) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} entry '${name}' khai nén 0 byte nhưng giải nén > 0`, filePath),
          fileSha256,
        );
      }
      // Local header phải khớp central (chống parser confusion guard/rung).
      if (sizes.localOffset + 30 > end.centralOffset) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} entry '${name}' local header offset ngoài vùng dữ liệu`, filePath),
          fileSha256,
        );
      }
      const local = await readRange(handle, sizes.localOffset, 30);
      if (local.length < 30 || local.readUInt32LE(0) !== LOCAL_SIGNATURE) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} entry '${name}' local header hỏng`, filePath),
          fileSha256,
        );
      }
      const localNameLength = local.readUInt16LE(26);
      const localExtraLength = local.readUInt16LE(28);
      const localName = await readRange(handle, sizes.localOffset + 30, localNameLength);
      if (!localName.equals(nameBytes)) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E005',
            `archive ${fileName} entry '${name}' tên local header lệch central directory`,
            filePath,
          ),
          fileSha256,
        );
      }
      // Local header phải khớp central ở flags/method/crc/kích thước —
      // lệch là parser confusion giữa guard và sidecar (gate P6.8.1).
      // Bit 3 (data descriptor): local crc/sizes được phép 0, số thật ở
      // descriptor sau dữ liệu + central. ZIP64 extra ở local cũng đọc.
      const localFlags = local.readUInt16LE(6);
      const localMethod = local.readUInt16LE(8);
      if (localFlags !== flags || localMethod !== method) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E005',
            `archive ${fileName} entry '${name}' local header flags/method lệch central directory`,
            filePath,
          ),
          fileSha256,
        );
      }
      const localExtra = await readRange(
        handle,
        sizes.localOffset + 30 + localNameLength,
        localExtraLength,
      );
      const localSizes = parseZip64Extra(localExtra, {
        uncompressed: local.readUInt32LE(22),
        compressed: local.readUInt32LE(18),
        localOffset: 0,
      });
      const centralCrc = central.readUInt32LE(pos + 16);
      const localCrc = local.readUInt32LE(14);
      const hasDescriptor = (flags & 0x0008) !== 0;
      if (
        localSizes === null ||
        (!hasDescriptor &&
          (localCrc !== centralCrc ||
            localSizes.compressed !== sizes.compressed ||
            localSizes.uncompressed !== sizes.uncompressed)) ||
        (hasDescriptor &&
          ((localCrc !== 0 && localCrc !== centralCrc) ||
            (localSizes.compressed !== 0 && localSizes.compressed !== sizes.compressed) ||
            (localSizes.uncompressed !== 0 && localSizes.uncompressed !== sizes.uncompressed)))
      ) {
        return fail(
          fileName,
          st.size,
          intakeDiag(
            'INTAKE-E005',
            `archive ${fileName} entry '${name}' local header crc/kích thước lệch central directory`,
            filePath,
          ),
          fileSha256,
        );
      }
      const dataEnd = sizes.localOffset + 30 + localNameLength + localExtraLength + sizes.compressed;
      if (dataEnd > end.centralOffset) {
        return fail(
          fileName,
          st.size,
          intakeDiag('INTAKE-E005', `archive ${fileName} entry '${name}' dữ liệu tràn vào central directory`, filePath),
          fileSha256,
        );
      }
      entries.push({
        name,
        compressedBytes: sizes.compressed,
        uncompressedBytes: sizes.uncompressed,
        method,
        isDirectory: name.endsWith('/'),
      });
      pos = entryEnd;
    }
    if (pos !== central.length) {
      return fail(
        fileName,
        st.size,
        intakeDiag('INTAKE-E005', `archive ${fileName} central directory thừa/thiếu byte so với khai báo`, filePath),
        fileSha256,
      );
    }
    if (totalCompressed > st.size) {
      return fail(
        fileName,
        st.size,
        intakeDiag('INTAKE-E005', `archive ${fileName} tổng nén khai báo lớn hơn file`, filePath),
        fileSha256,
      );
    }
    if (
      totalUncompressed >= 1024 * 1024 &&
      totalCompressed > 0 &&
      totalUncompressed / totalCompressed > limits.maxCompressionRatio
    ) {
      return fail(
        fileName,
        st.size,
        intakeDiag(
          'INTAKE-E007',
          `archive ${fileName} tỉ lệ nén tổng vượt trần ${String(limits.maxCompressionRatio)}:1 (zip bomb?)`,
          filePath,
        ),
        fileSha256,
      );
    }
    return {
      ok: true,
      fileName,
      fileSizeBytes: st.size,
      fileSha256,
      entries,
      totalUncompressedBytes: totalUncompressed,
      diagnostics: [],
    };
  } finally {
    await handle.close();
  }
}

export interface PreparedArchive {
  preflight: ArchivePreflight;
  /** Thư mục tạm riêng; vắng khi preflight chặn. */
  dir?: string;
  /** Bản sao chỉ-đọc tên ngẫu nhiên; vắng khi preflight chặn. */
  copyPath?: string;
  diagnostics: Diagnostic[];
  cleanup: () => Promise<void>;
}

/** Preflight + bản sao chỉ-đọc tên ngẫu nhiên trong thư mục tạm riêng.
 * Cleanup dọn mọi đường; caller phải gọi cleanup trong finally. */
export async function prepareArchiveCopy(
  filePath: string,
  limitsInput?: Partial<IntakeLimits>,
  tempRoot?: string,
): Promise<PreparedArchive> {
  const preflight = await preflightArchive(filePath, limitsInput);
  if (!preflight.ok) {
    return { preflight, diagnostics: preflight.diagnostics, cleanup: async () => {} };
  }
  const dir = await mkdtemp(join(tempRoot ?? tmpdir(), 'vcs-intake-'));
  const copyPath = join(dir, `archive-${randomBytes(12).toString('hex')}.zip`);
  const cleanup = async (): Promise<void> => {
    try {
      await chmod(copyPath, 0o644);
    } catch {
      // File có thể đã bị sidecar xóa; rm force bên dưới vẫn dọn thư mục.
    }
    await rm(dir, { recursive: true, force: true });
  };
  try {
    await copyFile(filePath, copyPath);
    await chmod(copyPath, 0o444);
    const copyHash = await sha256File(copyPath);
    if (copyHash !== preflight.fileSha256) {
      await cleanup();
      const diagnostic = intakeDiag(
        'INTAKE-E011',
        `bản sao tạm của ${preflight.fileName} lệch hash gốc — hủy intake`,
        filePath,
      );
      return { preflight, diagnostics: [diagnostic], cleanup: async () => {} };
    }
    return { preflight, dir, copyPath, diagnostics: [], cleanup };
  } catch (err) {
    await cleanup();
    const diagnostic = intakeDiag(
      'INTAKE-E011',
      `không tạo được bản sao tạm cho ${preflight.fileName} (${err instanceof Error ? err.message : String(err)})`,
      filePath,
    );
    return { preflight, diagnostics: [diagnostic], cleanup: async () => {} };
  }
}
