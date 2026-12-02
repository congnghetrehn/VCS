// Codec Modbus TCP — @vcs/comms (M4 §6.1).
// Thuần, không mạng: MBAP + PDU, FC 1,2,3,4,5,6,15,16 + exception 1–4.
// Mọi hàm làm việc trên Uint8Array (node:net đưa Buffer — là Uint8Array).
// Lỗi giải mã trả về kết quả có mã exception thay vì ném (server map thẳng
// thành phản hồi exception); chỉ lỗi khung MBAP nghiêm trọng mới ném
// ModbusFrameError (không có FC để trả exception → đóng kết nối).

import { ModbusFrameError, type ModbusExceptionCode } from './errors.js';

/** Độ dài PDU tối đa (§6.1). */
export const MODBUS_MAX_PDU = 253;
/** Độ dài MBAP header (§6.1): txId(2) protoId(2) length(2) unitId(1). */
export const MODBUS_MBAP_SIZE = 7;
/** Độ dài khung MBAP tối đa = 6 + length tối đa (1 + 253). */
export const MODBUS_MAX_FRAME = 260;

const SUPPORTED_FC = new Set([1, 2, 3, 4, 5, 6, 15, 16]);

export const READ_BIT_LIMIT = 2000; // FC1/2 (§6.1)
export const READ_REG_LIMIT = 125; // FC3/4 (§6.1)
export const WRITE_BIT_LIMIT = 1968; // FC15 (§6.1)
export const WRITE_REG_LIMIT = 123; // FC16 (§6.1)

/** Yêu cầu Modbus đã giải mã (PDU). */
export type ModbusRequest =
  | { kind: 'read'; fc: 1 | 2 | 3 | 4; address: number; quantity: number }
  | { kind: 'writeSingle'; fc: 5 | 6; address: number; value: number }
  | { kind: 'writeMultiple'; fc: 15; address: number; values: readonly boolean[] }
  | { kind: 'writeMultiple'; fc: 16; address: number; values: readonly number[] };

export type DecodeRequestResult =
  | { ok: true; request: ModbusRequest }
  | { ok: false; fc: number; code: ModbusExceptionCode; reason: string };

/** Phản hồi Modbus đã giải mã (PDU, phía client). */
export type ModbusResponse =
  | { kind: 'readCoils'; fc: 1 | 2; bits: boolean[] }
  | { kind: 'readRegisters'; fc: 3 | 4; registers: number[] }
  | { kind: 'writeSingle'; fc: 5 | 6; address: number; value: number }
  | { kind: 'writeMultiple'; fc: 15 | 16; address: number; quantity: number };

export type DecodeResponseResult =
  | { ok: true; response: ModbusResponse }
  | { ok: false; fc: number; code: ModbusExceptionCode; reason: string };

function u16be(b: Uint8Array, off: number): number {
  return ((b[off] as number) << 8) | (b[off + 1] as number);
}

function err(fc: number, code: ModbusExceptionCode, reason: string): DecodeRequestResult {
  return { ok: false, fc, code, reason };
}

/**
 * Giải mã PDU yêu cầu. PDU rỗng → exception 3 với fc = 0.
 * Hai lớp tách biệt (P4.3, sửa comment lệch ở gate P4.2 — code giữ nguyên):
 * gọi trực tiếp `RequestHandler.handle()` với PDU rỗng trả khung exception
 * [0x80, 3] (có fc 0 để trả exception); qua TCP đường này không tới được —
 * `FrameParser` fatal khi MBAP length < 2 và server đóng kết nối.
 */
export function decodeRequest(pdu: Uint8Array): DecodeRequestResult {
  if (pdu.length === 0) {
    return err(0, 3, 'PDU rỗng (không có function code)');
  }
  const fc = pdu[0] as number;
  if (!SUPPORTED_FC.has(fc)) {
    return err(fc, 1, `function code ${String(fc)} không hỗ trợ`);
  }
  switch (fc) {
    case 1:
    case 2: {
      if (pdu.length !== 5) return err(fc, 3, `FC${String(fc)}: PDU phải dài 5 byte, nhận ${String(pdu.length)}`);
      const address = u16be(pdu, 1);
      const quantity = u16be(pdu, 3);
      if (quantity === 0 || quantity > READ_BIT_LIMIT) {
        return err(fc, 3, `FC${String(fc)}: quantity ${String(quantity)} ngoài 1..${String(READ_BIT_LIMIT)}`);
      }
      return { ok: true, request: { kind: 'read', fc, address, quantity } };
    }
    case 3:
    case 4: {
      if (pdu.length !== 5) return err(fc, 3, `FC${String(fc)}: PDU phải dài 5 byte, nhận ${String(pdu.length)}`);
      const address = u16be(pdu, 1);
      const quantity = u16be(pdu, 3);
      if (quantity === 0 || quantity > READ_REG_LIMIT) {
        return err(fc, 3, `FC${String(fc)}: quantity ${String(quantity)} ngoài 1..${String(READ_REG_LIMIT)}`);
      }
      return { ok: true, request: { kind: 'read', fc, address, quantity } };
    }
    case 5: {
      if (pdu.length !== 5) return err(fc, 3, `FC5: PDU phải dài 5 byte, nhận ${String(pdu.length)}`);
      const address = u16be(pdu, 1);
      const value = u16be(pdu, 3);
      if (value !== 0xff00 && value !== 0x0000) {
        return err(fc, 3, `FC5: giá trị phải là 0xFF00 hoặc 0x0000, nhận 0x${value.toString(16)}`);
      }
      return { ok: true, request: { kind: 'writeSingle', fc, address, value } };
    }
    case 6: {
      if (pdu.length !== 5) return err(fc, 3, `FC6: PDU phải dài 5 byte, nhận ${String(pdu.length)}`);
      return { ok: true, request: { kind: 'writeSingle', fc, address: u16be(pdu, 1), value: u16be(pdu, 3) } };
    }
    case 15: {
      if (pdu.length < 6) return err(fc, 3, `FC15: PDU quá ngắn (${String(pdu.length)} byte)`);
      const address = u16be(pdu, 1);
      const quantity = u16be(pdu, 3);
      const byteCount = pdu[5] as number;
      if (quantity === 0 || quantity > WRITE_BIT_LIMIT) {
        return err(fc, 3, `FC15: quantity ${String(quantity)} ngoài 1..${String(WRITE_BIT_LIMIT)}`);
      }
      if (byteCount !== Math.ceil(quantity / 8)) {
        return err(fc, 3, `FC15: byteCount ${String(byteCount)} phải là ${String(Math.ceil(quantity / 8))} cho quantity ${String(quantity)}`);
      }
      if (pdu.length !== 6 + byteCount) {
        return err(fc, 3, `FC15: PDU phải dài ${String(6 + byteCount)} byte, nhận ${String(pdu.length)}`);
      }
      return { ok: true, request: { kind: 'writeMultiple', fc, address, values: unpackBits(pdu.slice(6), quantity) } };
    }
    case 16: {
      if (pdu.length < 6) return err(fc, 3, `FC16: PDU quá ngắn (${String(pdu.length)} byte)`);
      const address = u16be(pdu, 1);
      const quantity = u16be(pdu, 3);
      const byteCount = pdu[5] as number;
      if (quantity === 0 || quantity > WRITE_REG_LIMIT) {
        return err(fc, 3, `FC16: quantity ${String(quantity)} ngoài 1..${String(WRITE_REG_LIMIT)}`);
      }
      if (byteCount !== quantity * 2) {
        return err(fc, 3, `FC16: byteCount ${String(byteCount)} phải là ${String(quantity * 2)} cho quantity ${String(quantity)}`);
      }
      if (pdu.length !== 6 + byteCount) {
        return err(fc, 3, `FC16: PDU phải dài ${String(6 + byteCount)} byte, nhận ${String(pdu.length)}`);
      }
      const values: number[] = [];
      for (let i = 0; i < quantity; i += 1) values.push(u16be(pdu, 6 + i * 2));
      return { ok: true, request: { kind: 'writeMultiple', fc, address, values } };
    }
  }
  // Không tới được (fc đã kiểm thuộc SUPPORTED_FC) — phòng thủ cho typecheck.
  return err(fc, 1, `function code ${String(fc)} không hỗ trợ`);
}

/** Mã hóa PDU phản hồi đọc coils/discrete (FC1/2): [fc, byteCount, bits...]. */
export function encodeReadCoilsResponse(fc: 1 | 2, bits: readonly boolean[]): Uint8Array {
  const data = packBits(bits);
  const out = new Uint8Array(2 + data.length);
  out[0] = fc;
  out[1] = data.length;
  out.set(data, 2);
  return out;
}

/** Mã hóa PDU phản hồi đọc thanh ghi (FC3/4): [fc, byteCount, regs BE...]. */
export function encodeReadRegistersResponse(fc: 3 | 4, registers: readonly number[]): Uint8Array {
  const out = new Uint8Array(2 + registers.length * 2);
  out[0] = fc;
  out[1] = registers.length * 2;
  registers.forEach((r, i) => {
    out[2 + i * 2] = (r >> 8) & 0xff;
    out[2 + i * 2 + 1] = r & 0xff;
  });
  return out;
}

/** Mã hóa PDU phản hồi ghi đơn (FC5/6): echo address + value. */
export function encodeWriteSingleResponse(fc: 5 | 6, address: number, value: number): Uint8Array {
  const out = new Uint8Array(5);
  out[0] = fc;
  out[1] = (address >> 8) & 0xff;
  out[2] = address & 0xff;
  out[3] = (value >> 8) & 0xff;
  out[4] = value & 0xff;
  return out;
}

/** Mã hóa PDU phản hồi ghi nhiều (FC15/16): echo address + quantity. */
export function encodeWriteMultipleResponse(fc: 15 | 16, address: number, quantity: number): Uint8Array {
  const out = new Uint8Array(5);
  out[0] = fc;
  out[1] = (address >> 8) & 0xff;
  out[2] = address & 0xff;
  out[3] = (quantity >> 8) & 0xff;
  out[4] = quantity & 0xff;
  return out;
}

/** Mã hóa PDU exception: [fc | 0x80, code] (§6.1). */
export function encodeException(fc: number, code: ModbusExceptionCode): Uint8Array {
  return new Uint8Array([(fc & 0x7f) | 0x80, code]);
}

/** Gói PDU thành khung MBAP đầy đủ (§6.1: length = 1 + độ dài PDU). */
export function encodeFrame(txId: number, unitId: number, pdu: Uint8Array): Uint8Array {
  if (!Number.isInteger(txId) || txId < 0 || txId > 0xffff) {
    throw new RangeError(`txId phải là số nguyên 0..65535, nhận ${String(txId)}`);
  }
  if (!Number.isInteger(unitId) || unitId < 0 || unitId > 0xff) {
    throw new RangeError(`unitId phải là số nguyên 0..255, nhận ${String(unitId)}`);
  }
  if (pdu.length > MODBUS_MAX_PDU) {
    throw new RangeError(`PDU dài ${String(pdu.length)} vượt tối đa ${String(MODBUS_MAX_PDU)}`);
  }
  const out = new Uint8Array(MODBUS_MBAP_SIZE + pdu.length);
  out[0] = (txId >> 8) & 0xff;
  out[1] = txId & 0xff;
  out[2] = 0;
  out[3] = 0;
  const length = 1 + pdu.length;
  out[4] = (length >> 8) & 0xff;
  out[5] = length & 0xff;
  out[6] = unitId;
  out.set(pdu, MODBUS_MBAP_SIZE);
  return out;
}

/** Mã hóa PDU yêu cầu (phía client) từ ModbusRequest. */
export function encodeRequestPdu(request: ModbusRequest): Uint8Array {
  switch (request.kind) {
    case 'read': {
      const out = new Uint8Array(5);
      out[0] = request.fc;
      out[1] = (request.address >> 8) & 0xff;
      out[2] = request.address & 0xff;
      out[3] = (request.quantity >> 8) & 0xff;
      out[4] = request.quantity & 0xff;
      return out;
    }
    case 'writeSingle': {
      const out = new Uint8Array(5);
      out[0] = request.fc;
      out[1] = (request.address >> 8) & 0xff;
      out[2] = request.address & 0xff;
      out[3] = (request.value >> 8) & 0xff;
      out[4] = request.value & 0xff;
      return out;
    }
    case 'writeMultiple': {
      if (request.fc === 15) {
        const data = packBits(request.values);
        const out = new Uint8Array(6 + data.length);
        out[0] = 15;
        out[1] = (request.address >> 8) & 0xff;
        out[2] = request.address & 0xff;
        out[3] = (request.values.length >> 8) & 0xff;
        out[4] = request.values.length & 0xff;
        out[5] = data.length;
        out.set(data, 6);
        return out;
      }
      const out = new Uint8Array(6 + request.values.length * 2);
      out[0] = 16;
      out[1] = (request.address >> 8) & 0xff;
      out[2] = request.address & 0xff;
      out[3] = (request.values.length >> 8) & 0xff;
      out[4] = request.values.length & 0xff;
      out[5] = request.values.length * 2;
      request.values.forEach((v, i) => {
        out[6 + i * 2] = (v >> 8) & 0xff;
        out[6 + i * 2 + 1] = v & 0xff;
      });
      return out;
    }
  }
}

/** Mã hóa yêu cầu thành khung MBAP đầy đủ (phía client). */
export function encodeRequest(txId: number, unitId: number, request: ModbusRequest): Uint8Array {
  return encodeFrame(txId, unitId, encodeRequestPdu(request));
}

/**
 * Giải mã PDU phản hồi (phía client). `expectedFc` (nếu cho) phải khớp FC
 * trả về (trừ bit exception). Bits/thanh ghi trả đủ số byte nhận được —
 * caller cắt theo quantity đã hỏi.
 */
export function decodeResponse(pdu: Uint8Array, expectedFc?: number): DecodeResponseResult {
  const fail = (fc: number, code: ModbusExceptionCode, reason: string): DecodeResponseResult => ({
    ok: false,
    fc,
    code,
    reason,
  });
  if (pdu.length === 0) return fail(0, 3, 'PDU phản hồi rỗng');
  const fcRaw = pdu[0] as number;
  if ((fcRaw & 0x80) !== 0) {
    const fc = fcRaw & 0x7f;
    if (pdu.length !== 2) return fail(fc, 3, `PDU exception phải dài 2 byte, nhận ${String(pdu.length)}`);
    const code = pdu[1] as number;
    if (code < 1 || code > 4) return fail(fc, 3, `mã exception ${String(code)} không hợp lệ`);
    return fail(fc, code as ModbusExceptionCode, `server trả exception ${String(code)} cho FC${String(fc)}`);
  }
  const fc = fcRaw;
  if (expectedFc !== undefined && fc !== expectedFc) {
    return fail(fc, 3, `FC phản hồi ${String(fc)} khác FC yêu cầu ${String(expectedFc)}`);
  }
  if (!SUPPORTED_FC.has(fc)) return fail(fc, 1, `function code ${String(fc)} không hỗ trợ`);
  switch (fc) {
    case 1:
    case 2: {
      if (pdu.length < 2) return fail(fc, 3, `FC${String(fc)}: PDU phản hồi quá ngắn`);
      const byteCount = pdu[1] as number;
      if (pdu.length !== 2 + byteCount) {
        return fail(fc, 3, `FC${String(fc)}: byteCount ${String(byteCount)} không khớp độ dài PDU ${String(pdu.length)}`);
      }
      return { ok: true, response: { kind: 'readCoils', fc, bits: unpackBits(pdu.slice(2), byteCount * 8) } };
    }
    case 3:
    case 4: {
      if (pdu.length < 2) return fail(fc, 3, `FC${String(fc)}: PDU phản hồi quá ngắn`);
      const byteCount = pdu[1] as number;
      if (byteCount % 2 !== 0 || pdu.length !== 2 + byteCount) {
        return fail(fc, 3, `FC${String(fc)}: byteCount ${String(byteCount)} không khớp độ dài PDU ${String(pdu.length)}`);
      }
      const registers: number[] = [];
      for (let i = 0; i < byteCount / 2; i += 1) registers.push(u16be(pdu, 2 + i * 2));
      return { ok: true, response: { kind: 'readRegisters', fc, registers } };
    }
    case 5:
    case 6: {
      if (pdu.length !== 5) return fail(fc, 3, `FC${String(fc)}: PDU phản hồi phải dài 5 byte, nhận ${String(pdu.length)}`);
      return { ok: true, response: { kind: 'writeSingle', fc, address: u16be(pdu, 1), value: u16be(pdu, 3) } };
    }
    case 15:
    case 16: {
      if (pdu.length !== 5) return fail(fc, 3, `FC${String(fc)}: PDU phản hồi phải dài 5 byte, nhận ${String(pdu.length)}`);
      return { ok: true, response: { kind: 'writeMultiple', fc, address: u16be(pdu, 1), quantity: u16be(pdu, 3) } };
    }
  }
  // Không tới được (fc đã kiểm thuộc SUPPORTED_FC) — phòng thủ cho typecheck.
  return fail(fc, 1, `function code ${String(fc)} không hỗ trợ`);
}

/**
 * Đóng gói bits thành bytes — **LSB = địa chỉ nhỏ nhất** (§6.1).
 * Bit thứ i → byte floor(i/8), bit i%8.
 */
export function packBits(bits: readonly boolean[]): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => {
    if (b) out[Math.floor(i / 8)] = (out[Math.floor(i / 8)] as number) | (1 << (i % 8));
  });
  return out;
}

/** Mở bytes thành bits — LSB = địa chỉ nhỏ nhất (§6.1). */
export function unpackBits(bytes: Uint8Array, count: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(((bytes[Math.floor(i / 8)] as number) >> (i % 8)) & 1 ? true : false);
  }
  return out;
}

/** Khung MBAP hoàn chỉnh đã tách khỏi stream. */
export interface ModbusFrame {
  txId: number;
  unitId: number;
  pdu: Uint8Array;
}

/** Giải mã một khung MBAP hoàn chỉnh (đã đủ byte). Sai → ModbusFrameError. */
export function decodeFrame(frame: Uint8Array): ModbusFrame {
  if (frame.length < MODBUS_MBAP_SIZE) {
    throw new ModbusFrameError(`khung MBAP quá ngắn: ${String(frame.length)} byte`);
  }
  const protoId = u16be(frame, 2);
  if (protoId !== 0) {
    throw new ModbusFrameError(`protoId phải là 0, nhận ${String(protoId)}`);
  }
  const length = u16be(frame, 4);
  if (length < 2 || length > 1 + MODBUS_MAX_PDU) {
    throw new ModbusFrameError(`length MBAP ${String(length)} ngoài 2..${String(1 + MODBUS_MAX_PDU)}`);
  }
  if (frame.length !== 6 + length) {
    throw new ModbusFrameError(`khung dài ${String(frame.length)} byte nhưng length MBAP khai ${String(length)}`);
  }
  return {
    txId: u16be(frame, 0),
    unitId: frame[6] as number,
    pdu: frame.slice(MODBUS_MBAP_SIZE),
  };
}

export interface FramePushResult {
  frames: Uint8Array[];
  /** Lỗi khung nghiêm trọng — buffer đã xóa, caller phải đóng kết nối. */
  fatal?: string;
}

/**
 * Bộ tách khung MBAP trên stream TCP (§6.1): xử lý chia/gộp gói, bỏ khung
 * `protoId != 0` (đếm ở `droppedFrames`), PDU > 253 hoặc length sai → fatal.
 */
export class FrameParser {
  #buf = new Uint8Array(0);
  #dropped = 0;

  get droppedFrames(): number {
    return this.#dropped;
  }

  push(chunk: Uint8Array): FramePushResult {
    const frames: Uint8Array[] = [];
    const merged = new Uint8Array(this.#buf.length + chunk.length);
    merged.set(this.#buf, 0);
    merged.set(chunk, this.#buf.length);
    this.#buf = merged;
    // Buffer chỉ giữ phần khung chưa đủ byte (≤ 259 byte) + chunk hiện tại;
    // mỗi khung dài tối đa 260 byte nên buffer không phình vô hạn.
    for (;;) {
      if (this.#buf.length < MODBUS_MBAP_SIZE) return { frames };
      const protoId = u16be(this.#buf, 2);
      const length = u16be(this.#buf, 4);
      if (length < 2 || length > 1 + MODBUS_MAX_PDU) {
        this.#buf = new Uint8Array(0);
        return { frames, fatal: `length MBAP ${String(length)} ngoài 2..${String(1 + MODBUS_MAX_PDU)}` };
      }
      const total = 6 + length;
      if (this.#buf.length < total) return { frames };
      const frame = this.#buf.slice(0, total);
      this.#buf = this.#buf.slice(total);
      if (protoId !== 0) {
        this.#dropped += 1;
        continue;
      }
      frames.push(frame);
    }
  }
}
