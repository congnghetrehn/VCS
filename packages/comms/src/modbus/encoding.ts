// Mã hóa kiểu dữ liệu ↔ thanh ghi Modbus — @vcs/comms (M4 §6.2).
// `byteOrder` mô tả hoán vị áp dụng lên dãy byte big-endian của giá trị,
// định nghĩa qua các word 16-bit (một word = 2 byte):
//   ABCD = giữ nguyên; CDAB = đổi chỗ từng cặp word kề;
//   BADC = đổi byte trong mỗi word; DCBA = đảo toàn bộ byte.
// Với 64 bit áp dụng tương tự cho 4 word (tier B, docs/open-questions.md/OQ-412:
// spec chỉ ví dụ "ABCDEFGH / đảo word GHEFCDAB..." — dạng đảo word giữ
// nguyên byte trong word không thuộc 4 thứ tự này nên chưa hỗ trợ).
// Cả 4 hoán vị đều là phép đối hợp (áp dụng 2 lần = identity) nên mã hóa và
// giải mã dùng chung một hàm hoán vị.
// Thanh ghi đơn (16 bit) không chịu byteOrder — thanh ghi luôn truyền
// big-endian trên dây (§6.2: byteOrder chỉ có nghĩa với số 32/64 bit).
// String không ánh xạ được → COM-E012. Bool mã hóa thành bit, không thành
// thanh ghi (dùng packBits/unpackBits ở codec).

import type { DataType, TagValue } from '@vcs/schemas';
import { ModbusEncodingError } from './errors.js';

export type ByteOrder = 'ABCD' | 'CDAB' | 'BADC' | 'DCBA';

export const BYTE_ORDERS: readonly ByteOrder[] = ['ABCD', 'CDAB', 'BADC', 'DCBA'];

/** Số thanh ghi cho một giá trị kiểu `type` (Bool = 0 — dùng bit). */
export function registersForType(type: DataType): number {
  switch (type) {
    case 'Bool':
      return 0;
    case 'Byte':
    case 'USInt':
    case 'SInt':
    case 'Word':
    case 'UInt':
    case 'Int':
      return 1;
    case 'DWord':
    case 'UDInt':
    case 'DInt':
    case 'Time':
    case 'Real':
      return 2;
    case 'LReal':
      return 4;
    case 'String':
      throw new ModbusEncodingError('COM-E012', `kiểu 'String' không ánh xạ được sang thanh ghi Modbus (M4 §6.2)`);
  }
}

/** Hoán vị byteOrder (đối hợp — dùng chung cho mã hóa và giải mã). */
function permuteBytes(be: Uint8Array, byteOrder: ByteOrder): Uint8Array {
  const n = be.length;
  const out = new Uint8Array(n);
  const wordCount = n / 2;
  let wordOrder: number[];
  let swapInWord: boolean;
  switch (byteOrder) {
    case 'ABCD':
      wordOrder = Array.from({ length: wordCount }, (_, i) => i);
      swapInWord = false;
      break;
    case 'CDAB':
      // Đổi từng cặp word kề; word lẻ cuối (nếu có) giữ nguyên.
      wordOrder = Array.from({ length: wordCount }, (_, i) =>
        i % 2 === 0 ? (i + 1 < wordCount ? i + 1 : i) : i - 1,
      );
      swapInWord = false;
      break;
    case 'BADC':
      wordOrder = Array.from({ length: wordCount }, (_, i) => i);
      swapInWord = true;
      break;
    case 'DCBA':
      wordOrder = Array.from({ length: wordCount }, (_, i) => wordCount - 1 - i);
      swapInWord = true;
      break;
  }
  wordOrder.forEach((srcWord, dstWord) => {
    const srcOff = srcWord * 2;
    const dstOff = dstWord * 2;
    if (swapInWord) {
      out[dstOff] = be[srcOff + 1] as number;
      out[dstOff + 1] = be[srcOff] as number;
    } else {
      out[dstOff] = be[srcOff] as number;
      out[dstOff + 1] = be[srcOff + 1] as number;
    }
  });
  return out;
}

function u16FromBytes(hi: number, lo: number): number {
  return ((hi & 0xff) << 8) | (lo & 0xff);
}

function rangeError(type: DataType, value: TagValue, detail: string): ModbusEncodingError {
  return new ModbusEncodingError('RANGE', `giá trị ${String(value)} không mã hóa được cho kiểu '${type}': ${detail}`);
}

function asNumber(type: DataType, value: TagValue): number {
  if (typeof value !== 'number') throw rangeError(type, value, 'phải là số');
  return value;
}

function checkInt(type: DataType, v: number, min: number, max: number): void {
  if (!Number.isInteger(v) || v < min || v > max) {
    throw rangeError(type, v, `phải là số nguyên ${String(min)}..${String(max)}`);
  }
}

/** Mã hóa giá trị thành các thanh ghi 16-bit (big-endian từng thanh ghi). */
export function encodeValueToRegisters(type: DataType, value: TagValue, byteOrder: ByteOrder): number[] {
  if (type === 'Bool') {
    throw new Error(`kiểu 'Bool' mã hóa thành bit (coil/discrete), không thành thanh ghi`);
  }
  if (type === 'String') {
    throw new ModbusEncodingError('COM-E012', `kiểu 'String' không ánh xạ được sang thanh ghi Modbus (M4 §6.2)`);
  }
  const v = asNumber(type, value);
  let be: Uint8Array;
  switch (type) {
    case 'Byte':
    case 'USInt': {
      checkInt(type, v, 0, 255);
      be = new Uint8Array([0, v]);
      break;
    }
    case 'SInt': {
      checkInt(type, v, -128, 127);
      be = new Uint8Array([0, v & 0xff]);
      break;
    }
    case 'Word':
    case 'UInt': {
      checkInt(type, v, 0, 65535);
      be = new Uint8Array([(v >> 8) & 0xff, v & 0xff]);
      break;
    }
    case 'Int': {
      checkInt(type, v, -32768, 32767);
      be = new Uint8Array([(v >> 8) & 0xff, v & 0xff]);
      break;
    }
    case 'DWord':
    case 'UDInt': {
      checkInt(type, v, 0, 4294967295);
      const u = v >>> 0;
      be = new Uint8Array([(u >>> 24) & 0xff, (u >>> 16) & 0xff, (u >>> 8) & 0xff, u & 0xff]);
      break;
    }
    case 'DInt': {
      checkInt(type, v, -2147483648, 2147483647);
      const u = v | 0;
      be = new Uint8Array([(u >>> 24) & 0xff, (u >>> 16) & 0xff, (u >>> 8) & 0xff, u & 0xff]);
      break;
    }
    case 'Time': {
      // Time = DInt ms (§6.2); validateTagValue đã chặn Time < 0.
      checkInt(type, v, 0, 2147483647);
      be = new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
      break;
    }
    case 'Real': {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setFloat32(0, v, false);
      be = new Uint8Array(buf);
      break;
    }
    case 'LReal': {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, v, false);
      be = new Uint8Array(buf);
      break;
    }
  }
  // Thanh ghi đơn không chịu byteOrder (§6.2: luôn big-endian trên dây) —
  // chỉ hoán vị khi giá trị chiếm ≥ 2 thanh ghi.
  const wire = be.length === 2 ? be : permuteBytes(be, byteOrder);
  const regs: number[] = [];
  for (let i = 0; i < wire.length; i += 2) regs.push(u16FromBytes(wire[i] as number, wire[i + 1] as number));
  return regs;
}

/** Giải mã các thanh ghi thành giá trị (ngược của encodeValueToRegisters). */
export function decodeValueFromRegisters(type: DataType, registers: readonly number[], byteOrder: ByteOrder): TagValue {
  if (type === 'Bool') {
    throw new Error(`kiểu 'Bool' giải mã từ bit (coil/discrete), không từ thanh ghi`);
  }
  if (type === 'String') {
    throw new ModbusEncodingError('COM-E012', `kiểu 'String' không ánh xạ được sang thanh ghi Modbus (M4 §6.2)`);
  }
  const want = registersForType(type);
  if (registers.length !== want) {
    throw new ModbusEncodingError(
      'RANGE',
      `kiểu '${type}' cần ${String(want)} thanh ghi, nhận ${String(registers.length)}`,
    );
  }
  for (const r of registers) {
    if (!Number.isInteger(r) || r < 0 || r > 65535) {
      throw new ModbusEncodingError('RANGE', `thanh ghi phải là số nguyên 0..65535, nhận ${String(r)}`);
    }
  }
  const wire = new Uint8Array(registers.length * 2);
  registers.forEach((r, i) => {
    wire[i * 2] = (r >> 8) & 0xff;
    wire[i * 2 + 1] = r & 0xff;
  });
  // Thanh ghi đơn không chịu byteOrder (§6.2) — xem encodeValueToRegisters.
  const be = registers.length === 1 ? wire : permuteBytes(wire, byteOrder);
  const u16 = (i: number): number => u16FromBytes(be[i * 2] as number, be[i * 2 + 1] as number);
  const u32 = (): number => {
    const hi = u16(0);
    const lo = u16(1);
    return (hi * 65536 + lo) >>> 0;
  };
  switch (type) {
    case 'Byte':
    case 'USInt':
      return be[1] as number;
    case 'SInt': {
      const b = be[1] as number;
      return b >= 128 ? b - 256 : b;
    }
    case 'Word':
    case 'UInt':
      return u16(0);
    case 'Int': {
      const r = u16(0);
      return r >= 32768 ? r - 65536 : r;
    }
    case 'DWord':
    case 'UDInt':
      return u32();
    case 'DInt':
    case 'Time': {
      const u = u32();
      return u >= 2147483648 ? u - 4294967296 : u;
    }
    case 'Real':
      return new DataView(be.buffer).getFloat32(0, false);
    case 'LReal':
      return new DataView(be.buffer).getFloat64(0, false);
  }
}
