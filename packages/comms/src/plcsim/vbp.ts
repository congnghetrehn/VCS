// Codec VBP/1 — giao thức nhị phân giữa VCS và Bridge Agent (@vcs/comms,
// M5 §6.2 + Phụ lục A, ADR 0011).
// Khung: `u32 length BE (không tính 4 byte length) | u8 type |
// u32 requestId | u8 flags | payload`.
// - length = 6 + payload.length; khung tối đa 4 MB (kể cả 4 byte length).
// - type: 0x01 request JSON, 0x02 response JSON, 0x03 event JSON,
//   0x10 IO exchange (nhị phân), 0x11 step (nhị phân), 0x7F ping/pong.
// - flags bit0 = response error (chỉ response/event).
// - Mọi số nguyên big-endian (quy ước Siemens, AGENTS.md §4).
// - Lỗi giao thức → `VbpProtocolError` (BRG-E001/BRG-E002): phía nhận
//   đóng kết nối + log (M5 §6.2).
// - Hello auth: HMAC-SHA256(secret, "vbp/1:hello:" + clientId), hex.
// - Mã hóa sym nhị phân (cho frame step): `u16 nameLen | name UTF-8 |
//   u8 typeTag | value` — 0=Bool 1B, 1=Int 4B BE DInt, 2=Real 4B BE float,
//   3=String u16 len + bytes (ADR 0011).
// Codec thuần (không I/O): dùng ở cả hai phía (VCS client + Bridge Agent).

import { createHmac, timingSafeEqual } from 'node:crypto';
import { diag, type Diagnostic, type TagValue } from '@vcs/schemas';

/** Khung tối đa 4 MB (kể cả 4 byte length, M5 §6.2). */
export const VBP_MAX_FRAME_BYTES = 4 * 1024 * 1024;
/** Header: 4 length + 1 type + 4 requestId + 1 flags. */
export const VBP_HEADER_BYTES = 10;
/** Payload tối đa = khung tối đa − header. */
export const VBP_MAX_PAYLOAD_BYTES = VBP_MAX_FRAME_BYTES - VBP_HEADER_BYTES;

export const VBP_FRAME_TYPE = {
  REQUEST_JSON: 0x01,
  RESPONSE_JSON: 0x02,
  EVENT_JSON: 0x03,
  IO_EXCHANGE: 0x10,
  STEP: 0x11,
  PING: 0x7f,
} as const;

const KNOWN_FRAME_TYPES = new Set<number>(Object.values(VBP_FRAME_TYPE));

/** flags bit0 = response error (M5 §6.2). */
export const VBP_FLAG_ERROR = 0x01;

/** typeTag cho mã hóa sym nhị phân (ADR 0011). */
export const VBP_SYM_TYPE = {
  BOOL: 0,
  INT: 1,
  REAL: 2,
  STRING: 3,
} as const;

export type VbpSymTypeTag = (typeof VBP_SYM_TYPE)[keyof typeof VBP_SYM_TYPE];

export interface VbpFrame {
  type: number;
  requestId: number;
  flags: number;
  payload: Buffer;
}

export interface VbpSymValue {
  name: string;
  typeTag: VbpSymTypeTag;
  value: TagValue;
}

/** Lỗi giao thức VBP/1 — phía nhận đóng kết nối + log diagnostic kèm theo.
 * `message` có tiền tố mã (vd `BRG-E001: ...`) để log/báo lỗi thấy mã ngay;
 * `diagnostic.message` giữ câu gốc (không tiền tố). */
export class VbpProtocolError extends Error {
  readonly code: 'BRG-E001' | 'BRG-E002';
  readonly diagnostic: Diagnostic;
  constructor(code: 'BRG-E001' | 'BRG-E002', message: string) {
    super(`${code}: ${message}`);
    this.name = 'VbpProtocolError';
    this.code = code;
    this.diagnostic = diag(code, 'error', message);
  }
}

function badFrame(message: string): VbpProtocolError {
  return new VbpProtocolError('BRG-E001', message);
}

function checkU32(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new RangeError(`${field} phải là số nguyên 0..4294967295, nhận ${String(value)}`);
  }
}

/**
 * Mã hóa một khung hoàn chỉnh. type lạ → RangeError (lỗi lập trình);
 * payload vượt tối đa → VbpProtocolError BRG-E001.
 */
export function encodeVbpFrame(
  type: number,
  requestId: number,
  flags: number,
  payload: Uint8Array,
): Buffer {
  if (!KNOWN_FRAME_TYPES.has(type)) {
    throw new RangeError(`VBP type khung không hợp lệ: ${String(type)}`);
  }
  checkU32(requestId, 'requestId');
  if (!Number.isInteger(flags) || flags < 0 || flags > 0xff) {
    throw new RangeError(`flags phải là số nguyên 0..255, nhận ${String(flags)}`);
  }
  if (payload.length > VBP_MAX_PAYLOAD_BYTES) {
    throw badFrame(`payload VBP dài ${String(payload.length)} vượt tối đa ${String(VBP_MAX_PAYLOAD_BYTES)}`);
  }
  const out = Buffer.allocUnsafe(VBP_HEADER_BYTES + payload.length); // ghi đủ mọi byte dưới
  out.writeUInt32BE(6 + payload.length, 0);
  out.writeUInt8(type, 4);
  out.writeUInt32BE(requestId, 5);
  out.writeUInt8(flags, 9);
  out.set(payload, VBP_HEADER_BYTES);
  return out;
}

/**
 * Giải mã một buffer chứa ĐÚNG một khung hoàn chỉnh (không thừa/thiếu).
 * Sai → VbpProtocolError BRG-E001.
 */
export function decodeVbpFrame(buf: Buffer): VbpFrame {
  if (buf.length < VBP_HEADER_BYTES) {
    throw badFrame(`khung VBP quá ngắn: ${String(buf.length)} byte (tối thiểu ${String(VBP_HEADER_BYTES)})`);
  }
  const length = buf.readUInt32BE(0);
  if (length < 6) {
    throw badFrame(`length khung VBP không hợp lệ: ${String(length)} (< 6)`);
  }
  if (length > VBP_MAX_FRAME_BYTES - 4) {
    throw badFrame(`length khung VBP ${String(length)} vượt tối đa ${String(VBP_MAX_FRAME_BYTES - 4)}`);
  }
  if (buf.length !== 4 + length) {
    throw badFrame(
      `khung VBP dài ${String(buf.length)} byte, length khai ${String(length)} (kỳ vọng ${String(4 + length)})`,
    );
  }
  const type = buf.readUInt8(4);
  if (!KNOWN_FRAME_TYPES.has(type)) {
    throw badFrame(`type khung VBP không hợp lệ: ${String(type)}`);
  }
  return {
    type,
    requestId: buf.readUInt32BE(5),
    flags: buf.readUInt8(9),
    payload: buf.subarray(VBP_HEADER_BYTES),
  };
}

/**
 * Tách stream TCP thành khung (như Modbus FrameParser): `feed()` nhận
 * chunk bất kỳ, trả các khung hoàn chỉnh theo thứ tự. Khung hỏng →
 * VbpProtocolError BRG-E001 (bộ đệm bị xóa — phía nhận đóng kết nối).
 */
export class VbpFrameParser {
  #buf: Buffer = Buffer.alloc(0);

  feed(chunk: Buffer): VbpFrame[] {
    this.#buf = this.#buf.length === 0 ? chunk : Buffer.concat([this.#buf, chunk]);
    const frames: VbpFrame[] = [];
    for (;;) {
      if (this.#buf.length < 4) return frames;
      const length = this.#buf.readUInt32BE(0);
      if (length < 6 || length > VBP_MAX_FRAME_BYTES - 4) {
        this.#buf = Buffer.alloc(0);
        throw badFrame(`length khung VBP không hợp lệ: ${String(length)}`);
      }
      if (this.#buf.length < 4 + length) return frames;
      const raw = this.#buf.subarray(0, 4 + length);
      this.#buf = this.#buf.subarray(4 + length);
      frames.push(decodeVbpFrame(raw));
    }
  }

  /** Số byte đang chờ đủ khung (cho test/diagnostic). */
  get pendingBytes(): number {
    return this.#buf.length;
  }
}

/** Mã hóa payload JSON thành khung (type 0x01/0x02/0x03). */
export function encodeJsonFrame(
  type: 0x01 | 0x02 | 0x03,
  requestId: number,
  value: unknown,
  flags = 0,
): Buffer {
  return encodeVbpFrame(type, requestId, flags, Buffer.from(JSON.stringify(value), 'utf8'));
}

/**
 * Giải mã payload JSON của một khung (phải là object JSON — lệnh/phản hồi
 * VBP luôn là object; JSON hỏng/không phải object → BRG-E001).
 */
export function decodeJsonFrame(frame: VbpFrame): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(frame.payload.toString('utf8')) as unknown;
  } catch (err) {
    throw badFrame(`payload JSON VBP không parse được: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw badFrame('payload JSON VBP phải là object');
  }
  return parsed as Record<string, unknown>;
}

/** Ping/pong (0x7F): payload rỗng, requestId để ghép cặp. */
export function encodePing(requestId: number): Buffer {
  return encodeVbpFrame(VBP_FRAME_TYPE.PING, requestId, 0, Buffer.alloc(0));
}

// ---------------------------------------------------------------------------
// Hello auth (M5 §6.2): HMAC-SHA256(secret, "vbp/1:hello:" + clientId), hex.
// ---------------------------------------------------------------------------

const HELLO_PREFIX = 'vbp/1:hello:';

/** Tính auth cho lệnh hello. secret rỗng → RangeError (fail-loud). */
export function computeHelloAuth(secret: string, clientId: string): string {
  if (secret.length === 0) {
    throw new RangeError('computeHelloAuth: secret không được rỗng');
  }
  return createHmac('sha256', secret).update(HELLO_PREFIX + clientId).digest('hex');
}

/** Kiểm tra auth hello (so sánh hằng thời gian; sai độ dài → false). */
export function verifyHelloAuth(secret: string, clientId: string, auth: string): boolean {
  let expected: string;
  try {
    expected = computeHelloAuth(secret, clientId);
  } catch {
    return false;
  }
  const a = Buffer.from(auth, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Mã hóa sym nhị phân (ADR 0011): u16 nameLen | name UTF-8 | u8 typeTag |
// value (Bool 1B, Int 4B BE DInt, Real 4B BE float, String u16 len + bytes).
// ---------------------------------------------------------------------------

function symTypeTagFor(value: TagValue): VbpSymTypeTag {
  if (typeof value === 'boolean') return VBP_SYM_TYPE.BOOL;
  if (typeof value === 'string') return VBP_SYM_TYPE.STRING;
  if (typeof value === 'number') return Number.isInteger(value) ? VBP_SYM_TYPE.INT : VBP_SYM_TYPE.REAL;
  throw new RangeError(`giá trị sym không hỗ trợ: ${typeof value}`);
}

/** Mã hóa một giá trị sym (không kèm tên). */
export function encodeSymValue(typeTag: VbpSymTypeTag, value: TagValue): Buffer {
  switch (typeTag) {
    case VBP_SYM_TYPE.BOOL: {
      if (typeof value !== 'boolean') throw new RangeError('sym Bool cần giá trị boolean');
      const b = Buffer.alloc(1);
      b.writeUInt8(value ? 1 : 0, 0);
      return b;
    }
    case VBP_SYM_TYPE.INT: {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new RangeError('sym Int cần số nguyên');
      }
      if (value < -0x80000000 || value > 0x7fffffff) {
        throw new RangeError(`sym Int ngoài miền DInt: ${String(value)}`);
      }
      const b = Buffer.alloc(4);
      b.writeInt32BE(value, 0);
      return b;
    }
    case VBP_SYM_TYPE.REAL: {
      if (typeof value !== 'number') throw new RangeError('sym Real cần số');
      const b = Buffer.alloc(4);
      b.writeFloatBE(Math.fround(value), 0);
      return b;
    }
    case VBP_SYM_TYPE.STRING: {
      if (typeof value !== 'string') throw new RangeError('sym String cần chuỗi');
      const bytes = Buffer.from(value, 'utf8');
      if (bytes.length > 0xffff) throw new RangeError('sym String dài quá 65535 byte');
      const b = Buffer.alloc(2 + bytes.length);
      b.writeUInt16BE(bytes.length, 0);
      bytes.copy(b, 2);
      return b;
    }
    default:
      throw new RangeError(`typeTag sym không hợp lệ: ${String(typeTag)}`);
  }
}

/** Giải mã một giá trị sym từ offset; trả giá trị + offset kế tiếp. */
export function decodeSymValue(
  typeTag: number,
  buf: Buffer,
  offset: number,
): { value: TagValue; nextOffset: number } {
  const need = (n: number): void => {
    if (offset + n > buf.length) {
      throw badFrame(`giá trị sym bị cắt: cần ${String(n)} byte tại offset ${String(offset)}`);
    }
  };
  switch (typeTag) {
    case VBP_SYM_TYPE.BOOL: {
      need(1);
      const v = buf.readUInt8(offset);
      if (v > 1) throw badFrame(`sym Bool có byte ${String(v)} (chỉ 0/1)`);
      return { value: v === 1, nextOffset: offset + 1 };
    }
    case VBP_SYM_TYPE.INT: {
      need(4);
      return { value: buf.readInt32BE(offset), nextOffset: offset + 4 };
    }
    case VBP_SYM_TYPE.REAL: {
      need(4);
      return { value: buf.readFloatBE(offset), nextOffset: offset + 4 };
    }
    case VBP_SYM_TYPE.STRING: {
      need(2);
      const len = buf.readUInt16BE(offset);
      need(2 + len);
      return { value: buf.subarray(offset + 2, offset + 2 + len).toString('utf8'), nextOffset: offset + 2 + len };
    }
    default:
      throw badFrame(`typeTag sym không hợp lệ: ${String(typeTag)}`);
  }
}

/** Mã hóa một sym đầy đủ (tên + typeTag + giá trị). */
export function encodeSymWrite(sym: VbpSymValue): Buffer {
  const nameBytes = Buffer.from(sym.name, 'utf8');
  if (nameBytes.length > 0xffff) throw new RangeError('tên sym dài quá 65535 byte');
  const valueBytes = encodeSymValue(sym.typeTag, sym.value);
  const out = Buffer.alloc(2 + nameBytes.length + 1 + valueBytes.length);
  out.writeUInt16BE(nameBytes.length, 0);
  nameBytes.copy(out, 2);
  out.writeUInt8(sym.typeTag, 2 + nameBytes.length);
  valueBytes.copy(out, 2 + nameBytes.length + 1);
  return out;
}

/** Giải mã một sym đầy đủ từ offset; trả sym + offset kế tiếp. */
export function decodeSymWrite(
  buf: Buffer,
  offset: number,
): { sym: VbpSymValue; nextOffset: number } {
  if (offset + 2 > buf.length) throw badFrame('sym bị cắt: thiếu nameLen');
  const nameLen = buf.readUInt16BE(offset);
  if (offset + 2 + nameLen + 1 > buf.length) {
    throw badFrame('sym bị cắt: thiếu tên/typeTag');
  }
  const name = buf.subarray(offset + 2, offset + 2 + nameLen).toString('utf8');
  const typeTag = buf.readUInt8(offset + 2 + nameLen);
  const { value, nextOffset } = decodeSymValue(typeTag, buf, offset + 2 + nameLen + 1);
  return { sym: { name, typeTag: typeTag as VbpSymTypeTag, value }, nextOffset };
}

/** Mã hóa danh sách sym: `u16 count | sym...`. */
export function encodeSymList(syms: readonly VbpSymValue[]): Buffer {
  if (syms.length > 0xffff) throw new RangeError('danh sách sym dài quá 65535 mục');
  const parts: Buffer[] = [Buffer.alloc(2)];
  parts[0]?.writeUInt16BE(syms.length, 0);
  for (const s of syms) parts.push(encodeSymWrite(s));
  return Buffer.concat(parts);
}

/** Giải mã danh sách sym; thừa byte cuối → BRG-E001. */
export function decodeSymList(buf: Buffer): VbpSymValue[] {
  if (buf.length < 2) throw badFrame('danh sách sym bị cắt: thiếu count');
  const count = buf.readUInt16BE(0);
  const out: VbpSymValue[] = [];
  let offset = 2;
  for (let i = 0; i < count; i++) {
    const { sym, nextOffset } = decodeSymWrite(buf, offset);
    out.push(sym);
    offset = nextOffset;
  }
  if (offset !== buf.length) {
    throw badFrame(`danh sách sym thừa ${String(buf.length - offset)} byte`);
  }
  return out;
}

/** Suy typeTag từ giá trị JS (Bool/Int/Real/String) rồi mã hóa một sym. */
export function encodeSymWriteAuto(name: string, value: TagValue): Buffer {
  return encodeSymWrite({ name, typeTag: symTypeTagFor(value), value });
}

// ---------------------------------------------------------------------------
// IO exchange (0x10): u32 inputLen | input bytes | u32 outputLen | output.
// ---------------------------------------------------------------------------

export function encodeIoExchange(input: Uint8Array, output: Uint8Array): Buffer {
  const out = Buffer.allocUnsafe(8 + input.length + output.length); // ghi đủ mọi byte dưới
  out.writeUInt32BE(input.length, 0);
  out.set(input, 4);
  out.writeUInt32BE(output.length, 4 + input.length);
  out.set(output, 8 + input.length);
  return out;
}

export function decodeIoExchange(payload: Buffer): { input: Buffer; output: Buffer } {
  if (payload.length < 8) throw badFrame('payload io.exchange bị cắt: thiếu độ dài');
  const inputLen = payload.readUInt32BE(0);
  if (payload.length < 4 + inputLen + 4) throw badFrame('payload io.exchange bị cắt: thiếu input');
  const outputLen = payload.readUInt32BE(4 + inputLen);
  if (payload.length !== 4 + inputLen + 4 + outputLen) {
    throw badFrame('payload io.exchange thừa/thiếu byte output');
  }
  return {
    input: payload.subarray(4, 4 + inputLen),
    output: payload.subarray(8 + inputLen, 8 + inputLen + outputLen),
  };
}

// ---------------------------------------------------------------------------
// Step (0x11): request `u32 cycles | symList(writes)`;
// response `i64 virtualTimeNs BE | symList(reads)`.
// ---------------------------------------------------------------------------

export function encodeStepRequest(cycles: number, writes: readonly VbpSymValue[]): Buffer {
  if (!Number.isInteger(cycles) || cycles < 1 || cycles > 0xffffffff) {
    throw new RangeError(`step cycles phải là số nguyên 1..4294967295, nhận ${String(cycles)}`);
  }
  const list = encodeSymList(writes);
  const out = Buffer.alloc(4 + list.length);
  out.writeUInt32BE(cycles, 0);
  list.copy(out, 4);
  return out;
}

export function decodeStepRequest(payload: Buffer): { cycles: number; writes: VbpSymValue[] } {
  if (payload.length < 4) throw badFrame('payload step bị cắt: thiếu cycles');
  const cycles = payload.readUInt32BE(0);
  if (cycles < 1) throw badFrame('step cycles phải ≥ 1');
  return { cycles, writes: decodeSymList(payload.subarray(4)) };
}

export function encodeStepResponse(virtualTimeNs: bigint, reads: readonly VbpSymValue[]): Buffer {
  if (virtualTimeNs < 0n) throw new RangeError('virtualTimeNs phải ≥ 0');
  const list = encodeSymList(reads);
  const out = Buffer.alloc(8 + list.length);
  out.writeBigInt64BE(virtualTimeNs, 0);
  list.copy(out, 8);
  return out;
}

export function decodeStepResponse(payload: Buffer): { virtualTimeNs: bigint; reads: VbpSymValue[] } {
  if (payload.length < 8) throw badFrame('payload step response bị cắt: thiếu virtualTimeNs');
  return {
    virtualTimeNs: payload.readBigInt64BE(0),
    reads: decodeSymList(payload.subarray(8)),
  };
}
