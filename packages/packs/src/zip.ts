// Zip reader/writer cho data pack — @vcs/packs (P6.5.1 Q1=A).
// Reader tự viết trên Buffer (upload đã có trần byte): kiểm central
// directory ↔ local header khớp tên/flags/method/crc/kích thước
// (chống parser confusion như archive-guard intake P6.8.1), duplicate
// exact + chuẩn hóa, symlink/device mode bits, mã hóa, method lạ,
// zip-bomb (tổng/entry/tỉ lệ nén). Chỉ stored + deflate. Writer tất
// định: thứ tự path sắp xếp, timestamp DOS cố định 1980-01-01,
// deflate mức cố định — cùng đầu vào cho cùng byte zip.

import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { packDiag, type Diagnostic } from '@vcs/schemas';
import {
  packPathProblem,
  resolvePackLimits,
  type PackFileInput,
  type PackLimits,
} from './validate.js';

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const DATA_DESCRIPTOR_SIGNATURE = 0x08074b50;

// CRC32 (IEEE) bảng tính sẵn.
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export type ReadPackZipResult =
  | { ok: true; files: PackFileInput[] }
  | { ok: false; diagnostics: Diagnostic[] };

function decodeEntryName(nameBytes: Buffer, flags: number): string | null {
  if (nameBytes.includes(0)) return null;
  if ((flags & 0x0800) !== 0) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
    } catch {
      return null;
    }
  }
  // Không cờ UTF-8: chỉ chấp nhận ASCII thuần (tên pack là a-z0-9/._-);
  // byte cao kiểu cp437/latin1 là parser confusion giữa các extractor.
  for (const byte of nameBytes) {
    if (byte > 0x7f) return null;
  }
  return nameBytes.toString('latin1');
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

interface EndRecord {
  entries: number;
  centralSize: number;
  centralOffset: number;
  eocdOffset: number;
}

function readEndRecord(buf: Buffer): EndRecord | { error: string } {
  const tailLength = Math.min(buf.length, 22 + 65_535);
  const tailStart = buf.length - tailLength;
  for (let i = buf.length - 22; i >= tailStart; i -= 1) {
    if (buf.readUInt32LE(i) !== EOCD_SIGNATURE) continue;
    const commentLength = buf.readUInt16LE(i + 20);
    if (i + 22 + commentLength !== buf.length) continue;
    const disk = buf.readUInt16LE(i + 4);
    const centralDisk = buf.readUInt16LE(i + 6);
    if (disk !== 0 || centralDisk !== 0) {
      return { error: 'zip nhiều đĩa (multi-disk) không được hỗ trợ' };
    }
    let entries = buf.readUInt16LE(i + 10);
    let centralSize = buf.readUInt32LE(i + 12);
    let centralOffset = buf.readUInt32LE(i + 16);
    const saturated =
      entries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff;
    if (saturated) {
      if (i < 20) return { error: 'thiếu ZIP64 locator' };
      if (buf.readUInt32LE(i - 20) !== ZIP64_LOCATOR_SIGNATURE) {
        return { error: 'ZIP64 locator hỏng' };
      }
      const zip64OffsetBig = buf.readBigUInt64LE(i - 20 + 8);
      if (zip64OffsetBig > BigInt(Number.MAX_SAFE_INTEGER)) {
        return { error: 'ZIP64 end record vượt giới hạn địa chỉ' };
      }
      const zip64Offset = Number(zip64OffsetBig);
      if (zip64Offset + 56 > buf.length || buf.readUInt32LE(zip64Offset) !== ZIP64_EOCD_SIGNATURE) {
        return { error: 'ZIP64 end record hỏng' };
      }
      const entriesBig = buf.readBigUInt64LE(zip64Offset + 32);
      const sizeBig = buf.readBigUInt64LE(zip64Offset + 40);
      const offsetBig = buf.readBigUInt64LE(zip64Offset + 48);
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
    return { entries, centralSize, centralOffset, eocdOffset: i };
  }
  return { error: 'không tìm thấy end record của zip (file cắt ngắn hoặc không phải zip)' };
}

/**
 * Đọc + giải nén zip pack trong bộ nhớ với mọi kiểm an toàn Q1.
 * Entry thư mục (kết thúc `/`) bỏ qua sau khi kiểm tên (không sinh
 * file); entry file trả nguyên byte. Lỗi đầu tiên dừng (fail-closed).
 */
export function readPackZip(
  buf: Buffer,
  limitsInput?: Partial<PackLimits>,
): ReadPackZipResult {
  const limits = resolvePackLimits(limitsInput);
  const fail = (code: string, message: string): ReadPackZipResult => ({
    ok: false,
    diagnostics: [packDiag(code, message)],
  });

  if (buf.length === 0) return fail('PCK-E010', 'file zip pack rỗng (0 byte)');
  if (buf.length > limits.maxZipBytes) {
    return fail(
      'PCK-E010',
      `file zip pack ${String(buf.length)} byte vượt trần ${String(limits.maxZipBytes)} byte`,
    );
  }
  const isZip =
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06));
  if (!isZip) {
    return fail('PCK-E010', 'file không phải zip theo nội dung (magic bytes không khớp)');
  }
  const end = readEndRecord(buf);
  if ('error' in end) return fail('PCK-E010', `zip pack hỏng: ${end.error}`);
  if (end.entries === 0) return fail('PCK-E010', 'zip pack không chứa entry nào');
  if (end.entries > limits.maxEntries) {
    return fail(
      'PCK-E010',
      `zip pack khai ${String(end.entries)} entry vượt trần ${String(limits.maxEntries)} (zip bomb?)`,
    );
  }
  if (
    end.centralOffset > buf.length ||
    end.centralSize > buf.length ||
    end.centralOffset + end.centralSize > end.eocdOffset
  ) {
    return fail('PCK-E010', 'zip pack central directory không nhất quán với kích thước file');
  }
  const central = buf.subarray(end.centralOffset, end.centralOffset + end.centralSize);

  const files: PackFileInput[] = [];
  const seenExact = new Set<string>();
  const seenNormalized = new Map<string, string>();
  let totalUncompressed = 0;
  let totalCompressed = 0;
  let pos = 0;

  for (let index = 0; index < end.entries; index += 1) {
    if (pos + 46 > central.length || central.readUInt32LE(pos) !== CENTRAL_SIGNATURE) {
      return fail(
        'PCK-E010',
        `zip pack central directory hỏng tại entry ${String(index + 1)}/${String(end.entries)}`,
      );
    }
    const flags = central.readUInt16LE(pos + 8);
    const method = central.readUInt16LE(pos + 10);
    const centralCrc = central.readUInt32LE(pos + 16);
    const nameLength = central.readUInt16LE(pos + 28);
    const extraLength = central.readUInt16LE(pos + 30);
    const commentLength = central.readUInt16LE(pos + 32);
    const externalAttrs = central.readUInt32LE(pos + 38);
    const entryEnd = pos + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > central.length) {
      return fail('PCK-E010', `zip pack central entry ${String(index + 1)} bị cắt ngắn`);
    }
    const nameBytes = central.subarray(pos + 46, pos + 46 + nameLength);
    const extra = central.subarray(pos + 46 + nameLength, pos + 46 + nameLength + extraLength);
    const sizes = parseZip64Extra(extra, {
      uncompressed: central.readUInt32LE(pos + 24),
      compressed: central.readUInt32LE(pos + 20),
      localOffset: central.readUInt32LE(pos + 42),
    });
    if (sizes === null) {
      return fail('PCK-E010', `zip pack ZIP64 extra hỏng tại entry ${String(index + 1)}`);
    }
    const name = decodeEntryName(nameBytes, flags);
    if (name === null) {
      return fail(
        'PCK-E010',
        `zip pack entry ${String(index + 1)} tên không giải mã được an toàn (cần UTF-8/ASCII)`,
      );
    }
    const isDirectory = name.endsWith('/');
    const pathProblem = packPathProblem(isDirectory ? name.slice(0, -1) : name);
    if (pathProblem !== null) return fail('PCK-E010', pathProblem);
    if (seenExact.has(name)) return fail('PCK-E010', `zip pack trùng entry '${name}'`);
    const normalized = name.replace(/\/$/, '').normalize('NFC').toLowerCase();
    const previous = seenNormalized.get(normalized);
    if (previous !== undefined) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' trùng chuẩn hóa hoa-thường/Unicode với '${previous}'`,
      );
    }
    seenExact.add(name);
    seenNormalized.set(normalized, name);

    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
      return fail('PCK-E010', `zip pack entry '${name}' bị mã hóa — không chấp nhận`);
    }
    if (method !== 0 && method !== 8) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' dùng phương pháp nén ${String(method)} không được phép (chỉ stored/deflate)`,
      );
    }
    // Unix mode ở external attrs: symlink/device/fifo/socket lộ qua
    // file-type bits bất kể version-made-by (parser confusion).
    const mode = externalAttrs >>> 16;
    const fileType = mode & 0o170000;
    if (fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' là symlink/liên kết/đặc biệt (unix mode ${mode.toString(8)})`,
      );
    }
    if (isDirectory && (sizes.uncompressed !== 0 || sizes.compressed !== 0)) {
      return fail('PCK-E010', `zip pack entry thư mục '${name}' khai dữ liệu khác 0`);
    }
    if (sizes.compressed === 0 && sizes.uncompressed > 0) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' khai nén 0 byte nhưng giải nén > 0`,
      );
    }
    totalUncompressed += sizes.uncompressed;
    totalCompressed += sizes.compressed;
    if (totalUncompressed > limits.maxTotalBytes) {
      return fail(
        'PCK-E010',
        `zip pack tổng giải nén khai báo vượt trần ${String(limits.maxTotalBytes)} byte (zip bomb?)`,
      );
    }
    if (sizes.uncompressed > limits.maxFileBytes) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' giải nén ${String(sizes.uncompressed)} byte vượt trần ${String(limits.maxFileBytes)} byte/file`,
      );
    }
    if (
      sizes.uncompressed >= 1024 * 1024 &&
      sizes.compressed > 0 &&
      sizes.uncompressed / sizes.compressed > limits.maxCompressionRatio
    ) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' tỉ lệ nén ${String(Math.round(sizes.uncompressed / sizes.compressed))}:1 vượt trần ${String(limits.maxCompressionRatio)}:1 (zip bomb?)`,
      );
    }

    // Local header phải khớp central (tên/flags/method/crc/kích thước).
    if (sizes.localOffset + 30 > end.centralOffset) {
      return fail('PCK-E010', `zip pack entry '${name}' local header offset ngoài vùng dữ liệu`);
    }
    const local = buf.subarray(sizes.localOffset, sizes.localOffset + 30);
    if (local.readUInt32LE(0) !== LOCAL_SIGNATURE) {
      return fail('PCK-E010', `zip pack entry '${name}' local header hỏng`);
    }
    const localNameLength = local.readUInt16LE(26);
    const localExtraLength = local.readUInt16LE(28);
    const localNameStart = sizes.localOffset + 30;
    const localName = buf.subarray(localNameStart, localNameStart + localNameLength);
    if (!localName.equals(nameBytes)) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' tên local header lệch central directory`,
      );
    }
    const localFlags = local.readUInt16LE(6);
    const localMethod = local.readUInt16LE(8);
    if (localFlags !== flags || localMethod !== method) {
      return fail(
        'PCK-E010',
        `zip pack entry '${name}' local header flags/method lệch central directory`,
      );
    }
    const localExtra = buf.subarray(
      localNameStart + localNameLength,
      localNameStart + localNameLength + localExtraLength,
    );
    const localSizes = parseZip64Extra(localExtra, {
      uncompressed: local.readUInt32LE(22),
      compressed: local.readUInt32LE(18),
      localOffset: 0,
    });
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
        'PCK-E010',
        `zip pack entry '${name}' local header crc/kích thước lệch central directory`,
      );
    }
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + sizes.compressed;
    if (dataEnd > end.centralOffset) {
      return fail('PCK-E010', `zip pack entry '${name}' dữ liệu tràn vào central directory`);
    }
    if (hasDescriptor) {
      // Descriptor sau dữ liệu: [sig?] crc, compressed, uncompressed
      // (4 hoặc 8 byte mỗi trường khi ZIP64) — phải khớp central.
      let p = dataEnd;
      if (p + 4 <= end.centralOffset && buf.readUInt32LE(p) === DATA_DESCRIPTOR_SIGNATURE) {
        p += 4;
      }
      const zip64 =
        central.readUInt32LE(pos + 20) === 0xffffffff ||
        central.readUInt32LE(pos + 24) === 0xffffffff;
      const fieldBytes = zip64 ? 8 : 4;
      if (p + fieldBytes * 3 > end.centralOffset) {
        return fail('PCK-E010', `zip pack entry '${name}' data descriptor bị cắt ngắn`);
      }
      const readField = (at: number): number =>
        fieldBytes === 8 ? Number(buf.readBigUInt64LE(at)) : buf.readUInt32LE(at);
      const descCrc = buf.readUInt32LE(p);
      const descCompressed = readField(p + fieldBytes);
      const descUncompressed = readField(p + fieldBytes * 2);
      if (
        descCrc !== centralCrc ||
        descCompressed !== sizes.compressed ||
        descUncompressed !== sizes.uncompressed
      ) {
        return fail(
          'PCK-E010',
          `zip pack entry '${name}' data descriptor lệch central directory`,
        );
      }
    }

    if (!isDirectory) {
      const compressedData = buf.subarray(dataStart, dataEnd);
      let data: Buffer;
      try {
        data =
          method === 0
            ? Buffer.from(compressedData)
            : inflateRawSync(compressedData, {
                maxOutputLength: Math.max(sizes.uncompressed, 1),
              });
      } catch (err) {
        return fail(
          'PCK-E010',
          `zip pack entry '${name}' giải nén lỗi: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      if (data.length !== sizes.uncompressed) {
        return fail(
          'PCK-E010',
          `zip pack entry '${name}' giải nén ra ${String(data.length)} byte lệch khai báo ${String(sizes.uncompressed)}`,
        );
      }
      if (crc32(data) !== centralCrc) {
        return fail('PCK-E010', `zip pack entry '${name}' CRC32 lệch central directory`);
      }
      files.push({ path: name, data });
    }
    pos = entryEnd;
  }
  if (pos !== central.length) {
    return fail('PCK-E010', 'zip pack central directory thừa/thiếu byte so với khai báo');
  }
  if (totalCompressed > buf.length) {
    return fail('PCK-E010', 'zip pack tổng nén khai báo lớn hơn file');
  }
  if (
    totalUncompressed >= 1024 * 1024 &&
    totalCompressed > 0 &&
    totalUncompressed / totalCompressed > limits.maxCompressionRatio
  ) {
    return fail(
      'PCK-E010',
      `zip pack tỉ lệ nén tổng vượt trần ${String(limits.maxCompressionRatio)}:1 (zip bomb?)`,
    );
  }
  return { ok: true, files };
}

/**
 * Ghi zip tất định từ danh sách file: sắp xếp path, timestamp DOS
 * 1980-01-01 00:00, deflate (stored nếu nén không lợi), cờ UTF-8,
 * external attrs file thường 0644. Cùng đầu vào → cùng byte.
 */
export function writePackZip(files: readonly PackFileInput[]): Buffer {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;
  // DOS date/time 1980-01-01 00:00:00.
  const dosTime = 0;
  const dosDate = (0 << 9) | (1 << 5) | 1;
  for (const file of sorted) {
    const nameBytes = Buffer.from(file.path, 'utf8');
    const crc = crc32(file.data);
    const deflated = deflateRawSync(file.data, { level: 9 });
    const useDeflate = deflated.length < file.data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : file.data;
    const flags = 0x0800; // UTF-8
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, nameBytes, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by Unix, version 2.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, nameBytes);

    offset += local.length + nameBytes.length + payload.length;
  }
  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}
