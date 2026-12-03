// Ảnh I/O theo vùng byte cho PlcsimAdapter (M5 §6.3, P5.2).
// Mã hóa big-endian cùng bảng M1 (docs/specs/M1-soft-plc-spec.md/§3.2):
// Bool gói bit, LSB = bit 0; số nguyên/thực BE (Word 2 byte, DWord/Real 4 byte,
// LReal 8 byte). File này KHÔNG import `@vcs/runtime-iec` — rule `comms-deps`
// chỉ cho comms `src` import schemas/kernel/comms; parser địa chỉ + mã hóa ở
// đây là bản sao nhỏ có chủ ý của `parseAreaRef`/`MemoryArea`, đối chiếu bằng
// cross-test trong `io-image.test.ts` (tiền lệ docs/open-questions.md/OQ-137).
import type { DataType, TagValue } from '@vcs/schemas';

/** Địa chỉ tuyệt đối I/Q trong ảnh (đã parse). */
export interface ImageAddress {
  area: 'I' | 'Q';
  /** Byte bắt đầu trong ảnh. */
  byte: number;
  /** Bit 0..7 — chỉ có khi địa chỉ dạng bit (`%I0.0`); undefined = cả byte/word. */
  bit: number | undefined;
  /** Độ rộng do chữ cái B/W/D/L chỉ ra (8/16/32/64); địa chỉ bit → 8. */
  width: 8 | 16 | 32 | 64;
}

const LETTER_WIDTH: Record<string, 8 | 16 | 32 | 64> = { B: 8, W: 16, D: 32, L: 64 };

/**
 * Parse địa chỉ tuyệt đối I/Q (`%I0.0`, `%IB0`, `%IW0`, `%ID0`, `%IL0`,
 * `%Q0.0`...; tiền tố `%` tùy chọn). Cùng ngữ pháp với `parseAreaRef`
 * (packages/runtime-iec/src/tagmap.ts) nhưng chỉ nhận I/Q — tag M/DB đi
 * đường symbolic, không vào ảnh. Sai dạng → RangeError.
 */
export function parseImageAddress(address: string): ImageAddress {
  const trimmed = address.trim();
  const upper = trimmed.toUpperCase();
  const m = /^%?(I|Q)([BWDL])?(\d+)(?:\.(\d+))?$/.exec(upper);
  if (m === null) {
    throw new RangeError(
      `parseImageAddress: địa chỉ '${address}' sai dạng — phải là %I/%Q<b>.<bit> / %IB/%IW/%ID/%IL<b>`,
    );
  }
  const area = m[1] as 'I' | 'Q';
  const letter = m[2];
  const byte = Number(m[3]);
  const bitText = m[4];
  if (letter === undefined) {
    if (bitText === undefined) {
      throw new RangeError(`parseImageAddress: địa chỉ '${address}' thiếu số bit (dạng %I<b>.<bit>)`);
    }
    const bit = Number(bitText);
    if (bit < 0 || bit > 7) {
      throw new RangeError(`parseImageAddress: bit của '${address}' phải 0..7`);
    }
    return { area, byte, bit, width: 8 };
  }
  if (bitText !== undefined) {
    throw new RangeError(
      `parseImageAddress: dạng %${letter} của '${address}' không có phần bit (chỉ dạng bit mới có .<bit>)`,
    );
  }
  return { area, byte, bit: undefined, width: LETTER_WIDTH[letter] as 8 | 16 | 32 | 64 };
}

/** Số byte một giá trị chiếm trong ảnh; `undefined` = không vào được ảnh. */
export function imageTypeSizeBytes(type: DataType): number | undefined {
  switch (type) {
    case 'Bool':
      return 1;
    case 'Byte':
    case 'SInt':
    case 'USInt':
      return 1;
    case 'Word':
    case 'UInt':
    case 'Int':
      return 2;
    case 'DWord':
    case 'UDInt':
    case 'DInt':
    case 'Time':
    case 'Real':
      return 4;
    case 'LReal':
      return 8;
    case 'String':
      return undefined;
  }
}

/** Kiểm tra địa chỉ + kiểu vừa trong ảnh (byte cuối < image.length). */
export function imageAddressFits(
  image: Uint8Array,
  addr: ImageAddress,
  type: DataType,
): boolean {
  const size = imageTypeSizeBytes(type);
  if (size === undefined) return false;
  return addr.byte >= 0 && addr.byte + size <= image.length;
}

function failRange(address: string, type: DataType, len: number): never {
  throw new RangeError(
    `io-image: địa chỉ '${address}' kiểu ${type} vượt khỏi ảnh ${String(len)} byte`,
  );
}

/**
 * Ghi một giá trị tag vào ảnh tại địa chỉ đã parse. Bool ghi/xóa đúng bit
 * (không chạm các bit khác trong byte). Vượt ảnh → RangeError.
 */
export function encodeTagToImage(
  image: Uint8Array,
  addr: ImageAddress,
  type: DataType,
  value: TagValue,
): void {
  const label = `%${addr.area}${addr.bit !== undefined ? `${addr.byte.toString()}.${addr.bit.toString()}` : addr.byte.toString()}`;
  if (type === 'String') {
    throw new TypeError(`io-image: tag String tại ${label} không vào được ảnh I/O`);
  }
  if (!imageAddressFits(image, addr, type)) failRange(label, type, image.length);
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (type === 'Bool') {
    if (typeof value !== 'boolean') {
      throw new TypeError(`io-image: tag Bool tại ${label} nhận giá trị không phải boolean`);
    }
    const bit = addr.bit ?? 0;
    const cur = image[addr.byte] as number;
    image[addr.byte] = value ? cur | (1 << bit) : cur & ~(1 << bit);
    return;
  }
  if (typeof value !== 'number') {
    throw new TypeError(`io-image: tag ${type} tại ${label} nhận giá trị không phải number`);
  }
  switch (type) {
    case 'Byte':
    case 'USInt':
      view.setUint8(addr.byte, value);
      break;
    case 'SInt':
      view.setInt8(addr.byte, value);
      break;
    case 'Word':
    case 'UInt':
      view.setUint16(addr.byte, value, false);
      break;
    case 'Int':
      view.setInt16(addr.byte, value, false);
      break;
    case 'DWord':
    case 'UDInt':
      view.setUint32(addr.byte, value >>> 0, false);
      break;
    case 'DInt':
    case 'Time':
      view.setInt32(addr.byte, value, false);
      break;
    case 'Real':
      view.setFloat32(addr.byte, value, false);
      break;
    case 'LReal':
      view.setFloat64(addr.byte, value, false);
      break;
  }
}

/** Đọc một giá trị tag từ ảnh tại địa chỉ đã parse. Vượt ảnh → RangeError. */
export function decodeTagFromImage(
  image: Uint8Array,
  addr: ImageAddress,
  type: DataType,
): TagValue {
  const label = `%${addr.area}${addr.bit !== undefined ? `${addr.byte.toString()}.${addr.bit.toString()}` : addr.byte.toString()}`;
  if (type === 'String') {
    throw new TypeError(`io-image: tag String tại ${label} không vào được ảnh I/O`);
  }
  if (!imageAddressFits(image, addr, type)) failRange(label, type, image.length);
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  switch (type) {
    case 'Bool': {
      const bit = addr.bit ?? 0;
      return ((image[addr.byte] as number) & (1 << bit)) !== 0;
    }
    case 'Byte':
    case 'USInt':
      return view.getUint8(addr.byte);
    case 'SInt':
      return view.getInt8(addr.byte);
    case 'Word':
    case 'UInt':
      return view.getUint16(addr.byte, false);
    case 'Int':
      return view.getInt16(addr.byte, false);
    case 'DWord':
    case 'UDInt':
      return view.getUint32(addr.byte, false) >>> 0;
    case 'DInt':
    case 'Time':
      return view.getInt32(addr.byte, false);
    case 'Real':
      return view.getFloat32(addr.byte, false);
    case 'LReal':
      return view.getFloat64(addr.byte, false);
  }
}

/** Một đoạn byte liên tục thay đổi giữa hai ảnh. */
export interface ImageDiffSegment {
  offset: number;
  length: number;
  /** Byte mới (bản sao từ ảnh đích). */
  bytes: Uint8Array;
}

/**
 * Diff hai ảnh cùng độ dài → các đoạn byte liên tục thay đổi (gộp byte kề).
 * Dùng để quyết định gửi/không gửi input ở realtime poll và thống kê byte đổi
 * (M5 §6.3: "chỉ ghi đoạn byte thay đổi"). Độ dài khác nhau → RangeError.
 */
export function computeImageDiff(prev: Uint8Array, next: Uint8Array): ImageDiffSegment[] {
  if (prev.length !== next.length) {
    throw new RangeError(
      `computeImageDiff: hai ảnh khác độ dài (${String(prev.length)} vs ${String(next.length)})`,
    );
  }
  const out: ImageDiffSegment[] = [];
  let i = 0;
  while (i < prev.length) {
    if (prev[i] === next[i]) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < prev.length && prev[i] !== next[i]) i += 1;
    out.push({ offset: start, length: i - start, bytes: next.slice(start, i) });
  }
  return out;
}
