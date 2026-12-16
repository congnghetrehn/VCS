// S7comm cổ điển (ISO-on-TCP, RFC1006) — codec THUẦN, không mạng (@vcs/comms,
// M5 §7.2 + Phụ lục B, P5.5). TPKT + COTP + S7 PDU: Setup communication (F0),
// Read Var (04), Write Var (05), Userdata/SZL (07).
//
// Đối chiếu hai implementation độc lập (không đoán định dạng):
// - nodes7 0.3.18 (`nodeS7.js`): connectReq, negotiatePDU, read/writeReqHeader,
//   S7AddrToBuffer, processS7Packet, getWriteBuffer, onPDUReply/onResponse.
// - python-snap7 3.7.0 (`s7protocol.py`, `datatypes.py`, `szl.py`):
//   build_read/write_request, build_setup_communication_request,
//   build_read_szl_request, parse_read_szl_response, _parse_data_section,
//   parse_cpu_info_szl / parse_cpu_state_szl / _parse_order_code_structured.
// Chỗ nào hai bên khác nhau (vd transport size của data section khi ghi) thì
// codec chấp nhận cả hai dạng ở phía parse, và phía build theo dạng của
// python-snap7 (bản tham chiếu C++ Snap7).
//
// Quy ước độ dài (theo Phụ lục B + cả hai implementation):
// - Item yêu cầu: `length` đếm theo đơn vị của transportSize (BIT → bit,
//   BYTE → byte, WORD/INT → word, DWORD/DINT/REAL → phần tử).
// - Item trả lời đọc: transport 0x04/0x05 → `length` tính bằng BIT
//   (byte = length/8); transport 0x03 (bit) → bit; 0x07/0x09 → byte.
// - Data section khi ghi: transport 0x03/0x07/0x09 → `length` bằng byte;
//   0x04/0x05 → bằng bit. Transport data section theo Snap7: BIT→0x03,
//   BYTE/WORD/DWORD→0x04, INT/DINT→0x05, REAL→0x07, CHAR/TIMER/COUNTER→0x09.
// - Item đệm 1 byte khi (4 + độ dài data) lẻ — trừ item cuối (cả đọc lẫn ghi).

import type { DataType, TagValue } from '@vcs/schemas';
import { S7CodecError, S7HeaderError } from './errors.js';

/** Vùng nhớ S7 (mã area trong item: I 0x81, Q 0x82, M 0x83, DB 0x84). */
export type S7Area = 'I' | 'Q' | 'M' | 'DB';

export const S7_AREA_CODES: Readonly<Record<S7Area, number>> = {
  I: 0x81,
  Q: 0x82,
  M: 0x83,
  DB: 0x84,
};

export const S7_AREA_BY_CODE: Readonly<Record<number, S7Area>> = {
  0x81: 'I',
  0x82: 'Q',
  0x83: 'M',
  0x84: 'DB',
};

/** Transport size trong item yêu cầu (S7-ANY). */
export const S7_TRANSPORT = {
  BIT: 0x01,
  BYTE: 0x02,
  CHAR: 0x03,
  WORD: 0x04,
  INT: 0x05,
  DWORD: 0x06,
  DINT: 0x07,
  REAL: 0x08,
} as const;

/** Mã hàm S7 (param byte đầu). */
export const S7_FUNCTION = {
  SETUP_COMMUNICATION: 0xf0,
  READ_VAR: 0x04,
  WRITE_VAR: 0x05,
  USERDATA: 0x07,
} as const;

/** ROSCTR (byte 1 của S7 header). */
export const S7_ROSCTR = {
  JOB: 0x01,
  ACK: 0x02,
  ACK_DATA: 0x03,
  USERDATA: 0x07,
} as const;

/** Mã trả về của từng item dữ liệu (M5 §7.2). */
export const S7_RETURN = {
  OK: 0xff,
  ACCESS_DENIED: 0x03,
  INVALID_ADDRESS: 0x05,
  UNSUPPORTED_TYPE: 0x06,
  OBJECT_NOT_FOUND: 0x0a,
} as const;

/** Lỗi header S7 (errClass/errCode) — 0x81 0x04 = CPU từ chối hàm (S7-E011). */
export const S7_HEADER_ERROR = {
  FUNCTION_REFUSED: 0x8104,
} as const;

/** PDU mặc định 240 (M5 §7.2, B5 — OQ-432); tối đa 960 nếu CPU cho. */
export const S7_DEFAULT_PDU = 240;
export const S7_MAX_PDU = 960;
/** Số item tối đa/PDU — giá trị an toàn 20 (M5 §7.2, VERIFY theo CPU — B5). */
export const S7_MAX_ITEMS_PER_PDU = 20;
/** maxAmq server trả: 1 job nối tiếp/kết nối (đơn giản + tất định). */
export const S7_SERVER_MAX_AMQ = 1;

/** Một mục biến S7 ở dạng wire (địa chỉ tuyệt đối + transport + length). */
export interface S7VarItem {
  area: S7Area;
  /** Số DB (chỉ có nghĩa khi area là DB, còn lại 0). */
  db: number;
  /** Byte offset trong vùng/DB. */
  byte: number;
  /** Bit offset trong byte (0..7) — chỉ dùng khi transportSize là BIT. */
  bit: number;
  /** Transport size yêu cầu (0x01 BIT, 0x02 BYTE, 0x04 WORD, ...). */
  transportSize: number;
  /** Số lượng theo đơn vị của transportSize (BIT → bit, còn lại → phần tử). */
  length: number;
}

/** Một mục ghi: item wire + dữ liệu thô (BE, chưa có header data section). */
export interface S7WriteItem extends S7VarItem {
  /** Dữ liệu ghi (độ dài byte phải khớp item). */
  data: Uint8Array;
}

/** Kết quả một item đọc: mã trả về + dữ liệu thô (BE). */
export interface S7ReadItemResult {
  returnCode: number;
  /** Dữ liệu thô khi returnCode là OK, rỗng khi lỗi. */
  data: Uint8Array;
}

// ---------------------------------------------------------------------------
// Địa chỉ tuyệt đối → S7 item (không import @vcs/vendor-siemens: comms không
// phụ thuộc vendor-siemens theo AGENTS.md §3; đây là parse địa chỉ S7 riêng,
// chỉ dùng cho codec/server/adapter S7).
// ---------------------------------------------------------------------------

const S7_ADDRESS_RE = /^%?(?:([IQM])([BWD]?)(\d+)(?:\.(\d+))?|DB(\d+)\.DB([XBWD])(\d+)(?:\.(\d+))?)$/;

/**
 * Parse địa chỉ tuyệt đối M1 (`%I0.0`, `%IB10`, `%IW64`, `DB5.DBW6`,
 * `DB5.DBX6.0`, ...) thành vị trí S7. Trả `undefined` cho `sym:` và địa chỉ
 * không hợp lệ. Số sau chữ cái LUÔN là byte offset (Siemens: `%IW64` = word
 * tại byte 64, `DB5.DBW6` = word tại byte 6); hậu tố `.n` là bit offset.
 */
export function parseS7Address(address: string): {
  area: S7Area;
  db: number;
  byte: number;
  bit: number;
} | undefined {
  const m = S7_ADDRESS_RE.exec(address);
  if (m === null) return undefined;
  if (m[1] !== undefined) {
    const area = m[1] as S7Area;
    const byte = Number(m[3]);
    const bit = m[4] !== undefined ? Number(m[4]) : 0;
    if (bit > 7) return undefined;
    return { area, db: 0, byte, bit };
  }
  const db = Number(m[5]);
  const byte = Number(m[7]);
  const bit = m[8] !== undefined ? Number(m[8]) : 0;
  if (bit > 7) return undefined;
  // DB0 không tồn tại trên Siemens (DB đánh số từ 1).
  if (db === 0) return undefined;
  return { area: 'DB', db, byte, bit };
}

/**
 * 3 byte địa chỉ bit (BE24) cho item wire: byte*8+bit. Area code nằm ở byte
 * riêng [8] của item, KHÔNG OR vào địa chỉ (python-snap7 `encode_address`:
 * `...HHB3s` — area 1 byte + address 3 byte).
 */
export function s7ItemAddressBytes(byte: number, bit: number): Uint8Array {
  const bitAddr = byte * 8 + bit;
  const out = new Uint8Array(3);
  out[0] = (bitAddr >> 16) & 0xff;
  out[1] = (bitAddr >> 8) & 0xff;
  out[2] = bitAddr & 0xff;
  return out;
}

// ---------------------------------------------------------------------------
// Mã hóa giá trị tag ↔ byte BE (theo kiểu M1; Real luôn fround; DWord dùng
// >>> 0; Time = ms nguyên như DInt — AGENTS.md §4).
// ---------------------------------------------------------------------------

/**
 * Kích thước byte của kiểu (String không có kích thước cố định ở M1 — OQ-087).
 * Bảng này trùng giá trị với `TYPE_INFO` ở runtime-iec (M1 §3.1) một cách
 * có chủ ý: comms `src` KHÔNG được import runtime-iec (luật comms-deps),
 * nên S7 tự mang bảng của mình; đổi kích thước kiểu ở M1 thì đổi cả hai.
 */
export function s7TypeSizeBytes(type: DataType): number | undefined {
  switch (type) {
    case 'Bool':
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
    case 'Real':
    case 'Time':
      return 4;
    case 'LReal':
      return 8;
    case 'String':
      return undefined;
  }
}

/** Mã hóa một giá trị tag thành byte BE (Bool → 1 byte 0/1; bit ghi riêng). */
export function encodeS7Value(type: DataType, value: TagValue): Uint8Array {
  const size = s7TypeSizeBytes(type);
  if (size === undefined) {
    throw new S7CodecError('PROTOCOL', `kiểu '${type}' không có kích thước byte cố định (String chưa hỗ trợ ở M1 — OQ-087)`);
  }
  const buf = new Uint8Array(size);
  const view = new DataView(buf.buffer);
  switch (type) {
    case 'Bool':
      buf[0] = value === true ? 1 : 0;
      break;
    case 'Byte':
    case 'SInt':
    case 'USInt':
      view.setUint8(0, (value as number) & 0xff);
      break;
    case 'Word':
    case 'UInt':
      view.setUint16(0, (value as number) & 0xffff, false);
      break;
    case 'Int':
      view.setInt16(0, value as number, false);
      break;
    case 'DWord':
    case 'UDInt':
      view.setUint32(0, (value as number) >>> 0, false);
      break;
    case 'DInt':
    case 'Time':
      view.setInt32(0, value as number, false);
      break;
    case 'Real':
      view.setFloat32(0, Math.fround(value as number), false);
      break;
    case 'LReal':
      view.setFloat64(0, value as number, false);
      break;
    case 'String':
      throw new S7CodecError('PROTOCOL', `kiểu 'String' không mã hóa được qua S7 classic (OQ-087)`);
  }
  return buf;
}

/** Giải mã byte BE thành giá trị tag (Bool đọc bit `bit` trong byte đầu). */
export function decodeS7Value(type: DataType, data: Uint8Array, bit = 0): TagValue {
  const size = s7TypeSizeBytes(type);
  if (size === undefined) {
    throw new S7CodecError('PROTOCOL', `kiểu '${type}' không có kích thước byte cố định (String chưa hỗ trợ ở M1 — OQ-087)`);
  }
  if (data.length < size) {
    throw new S7CodecError('PROTOCOL', `giải mã '${type}' cần ${String(size)} byte, nhận ${String(data.length)}`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  switch (type) {
    case 'Bool':
      return ((view.getUint8(0) >> bit) & 1) === 1;
    case 'Byte':
    case 'USInt':
      return view.getUint8(0);
    case 'SInt':
      return view.getInt8(0);
    case 'Word':
    case 'UInt':
      return view.getUint16(0, false);
    case 'Int':
      return view.getInt16(0, false);
    case 'DWord':
    case 'UDInt':
      return view.getUint32(0, false) >>> 0;
    case 'DInt':
    case 'Time':
      return view.getInt32(0, false);
    case 'Real':
      return Math.fround(view.getFloat32(0, false));
    case 'LReal':
      return view.getFloat64(0, false);
    case 'String':
      throw new S7CodecError('PROTOCOL', `kiểu 'String' không giải mã được qua S7 classic (OQ-087)`);
  }
}

/** Số byte dữ liệu mà một item yêu cầu phủ (theo transportSize + length). */
export function s7ItemByteLength(item: S7VarItem): number {
  switch (item.transportSize) {
    case S7_TRANSPORT.BIT:
      return Math.ceil(item.length / 8);
    case S7_TRANSPORT.BYTE:
    case S7_TRANSPORT.CHAR:
      return item.length;
    case S7_TRANSPORT.WORD:
    case S7_TRANSPORT.INT:
      return item.length * 2;
    case S7_TRANSPORT.DWORD:
    case S7_TRANSPORT.DINT:
    case S7_TRANSPORT.REAL:
      return item.length * 4;
    default:
      throw new S7CodecError('PROTOCOL', `transportSize 0x${item.transportSize.toString(16)} không hỗ trợ`);
  }
}

/** Item đọc theo byte: transport 0x02, length = số byte. */
export function s7ReadItemBytes(area: S7Area, db: number, byte: number, lengthBytes: number): S7VarItem {
  return { area, db, byte, bit: 0, transportSize: S7_TRANSPORT.BYTE, length: lengthBytes };
}

/** Item đọc/ghi theo bit: transport 0x01, length = số bit. */
export function s7ReadItemBits(
  area: S7Area,
  db: number,
  byte: number,
  bit: number,
  bitCount: number,
): S7VarItem {
  return { area, db, byte, bit, transportSize: S7_TRANSPORT.BIT, length: bitCount };
}

// ---------------------------------------------------------------------------
// TPKT + COTP + S7 header (dùng chung cho mọi PDU).
// ---------------------------------------------------------------------------

/** Gói một S7 PDU thành khung TCP đầy đủ: TPKT + COTP Data + PDU. */
export function wrapS7Pdu(pdu: Uint8Array): Uint8Array {
  const total = 4 + 3 + pdu.length;
  const out = new Uint8Array(total);
  out[0] = 0x03;
  out[1] = 0x00;
  out[2] = (total >> 8) & 0xff;
  out[3] = total & 0xff;
  out[4] = 0x02; // COTP length
  out[5] = 0xf0; // Data TPDU
  out[6] = 0x80; // EOT
  out.set(pdu, 7);
  return out;
}

/**
 * Tách S7 PDU khỏi một khung TCP đã tách (TPKT + COTP Data). Ném S7CodecError
 * khi TPKT/COTP sai. FastAck (`02 F0 00`, không có S7 PDU) trả `null` — caller
 * bỏ qua (nodes7 `checkRFCData` xử lý tương tự).
 */
export function unwrapS7Frame(frame: Uint8Array): Uint8Array | null {
  if (frame.length < 7) {
    throw new S7CodecError('FRAME', `khung S7 quá ngắn (${String(frame.length)} byte, tối thiểu 7)`);
  }
  if (frame[0] !== 0x03 || frame[1] !== 0x00) {
    throw new S7CodecError('FRAME', `TPKT version sai (nhận 0x${(frame[0] as number).toString(16)} 0x${(frame[1] as number).toString(16)}, cần 03 00)`);
  }
  const tpktLen = ((frame[2] as number) << 8) | (frame[3] as number);
  if (tpktLen !== frame.length) {
    throw new S7CodecError('FRAME', `TPKT length ${String(tpktLen)} khác độ dài khung ${String(frame.length)}`);
  }
  if (frame[4] !== 0x02 || frame[5] !== 0xf0) {
    throw new S7CodecError('FRAME', `COTP không phải Data TPDU (nhận ${String(frame[4])} ${String(frame[5])})`);
  }
  if (frame[6] === 0x00) return null; // FastAck — không có S7 PDU.
  if (frame[6] !== 0x80) {
    throw new S7CodecError('FRAME', `COTP Data byte EOT sai (nhận 0x${(frame[6] as number).toString(16)}, cần 0x80)`);
  }
  return frame.slice(7);
}

/** S7 header Job (10 byte): `32 01 0000 pduRef paramLen dataLen`. */
export function s7JobHeader(pduRef: number, paramLen: number, dataLen: number): Uint8Array {
  const out = new Uint8Array(10);
  out[0] = 0x32;
  out[1] = S7_ROSCTR.JOB;
  out[4] = (pduRef >> 8) & 0xff;
  out[5] = pduRef & 0xff;
  out[6] = (paramLen >> 8) & 0xff;
  out[7] = paramLen & 0xff;
  out[8] = (dataLen >> 8) & 0xff;
  out[9] = dataLen & 0xff;
  return out;
}

/** S7 header Ack/AckData (12 byte): Job + errClass/errCode. */
export function s7AckHeader(
  rosctr: number,
  pduRef: number,
  paramLen: number,
  dataLen: number,
  errClass = 0,
  errCode = 0,
): Uint8Array {
  const out = new Uint8Array(12);
  out[0] = 0x32;
  out[1] = rosctr;
  out[4] = (pduRef >> 8) & 0xff;
  out[5] = pduRef & 0xff;
  out[6] = (paramLen >> 8) & 0xff;
  out[7] = paramLen & 0xff;
  out[8] = (dataLen >> 8) & 0xff;
  out[9] = dataLen & 0xff;
  out[10] = errClass;
  out[11] = errCode;
  return out;
}

/** Đọc S7 header từ PDU (Job/Userdata 10 byte; Ack/AckData 12 byte). */
export function parseS7Header(pdu: Uint8Array): {
  rosctr: number;
  pduRef: number;
  paramLen: number;
  dataLen: number;
  errClass: number;
  errCode: number;
  headerLen: number;
} {
  if (pdu.length < 10) {
    throw new S7CodecError('FRAME', `S7 PDU quá ngắn (${String(pdu.length)} byte, tối thiểu 10)`);
  }
  if (pdu[0] !== 0x32) {
    throw new S7CodecError('FRAME', `S7 protocol ID sai (nhận 0x${(pdu[0] as number).toString(16)}, cần 0x32)`);
  }
  const rosctr = pdu[1] as number;
  // Userdata (7) và Job (1): header 10 byte, không có errClass/errCode;
  // Ack (2)/AckData (3): header 12 byte (python-snap7 `parse_response`).
  const headerLen = rosctr === S7_ROSCTR.JOB || rosctr === S7_ROSCTR.USERDATA ? 10 : 12;
  if (pdu.length < headerLen) {
    throw new S7CodecError('FRAME', `S7 PDU quá ngắn cho header ${String(headerLen)} byte`);
  }
  const pduRef = (((pdu[4] as number) << 8) | (pdu[5] as number)) & 0xffff;
  const paramLen = (((pdu[6] as number) << 8) | (pdu[7] as number)) & 0xffff;
  const dataLen = (((pdu[8] as number) << 8) | (pdu[9] as number)) & 0xffff;
  const errClass = headerLen === 12 ? (pdu[10] as number) : 0;
  const errCode = headerLen === 12 ? (pdu[11] as number) : 0;
  if (headerLen + paramLen + dataLen !== pdu.length) {
    throw new S7CodecError(
      'FRAME',
      `S7 PDU dài ${String(pdu.length)} nhưng header khai ${String(headerLen + paramLen + dataLen)} (param ${String(paramLen)} + data ${String(dataLen)})`,
    );
  }
  return { rosctr, pduRef, paramLen, dataLen, errClass, errCode, headerLen };
}

// ---------------------------------------------------------------------------
// COTP Connection Request / Confirm.
// ---------------------------------------------------------------------------

/**
 * Build COTP Connection Request (kèm TPKT): TSAP nguồn 0x0100, đích
 * `0x0100 + rack*0x20 + slot` (kiểu PG, Phụ lục B). nodes7 dùng đúng mẫu này
 * (src TSAP `01 00`, dst byte cuối = rack*32+slot).
 */
export function buildConnectRequest(rack: number, slot: number): Uint8Array {
  if (!Number.isInteger(rack) || rack < 0 || rack > 7) {
    throw new S7CodecError('PROTOCOL', `rack phải là số nguyên 0..7, nhận ${String(rack)}`);
  }
  if (!Number.isInteger(slot) || slot < 0 || slot > 31) {
    throw new S7CodecError('PROTOCOL', `slot phải là số nguyên 0..31, nhận ${String(slot)}`);
  }
  const dstTsap = 0x0100 + rack * 0x20 + slot;
  return Uint8Array.from([
    0x03, 0x00, 0x00, 0x16, // TPKT, length 22
    0x11, 0xe0, 0x00, 0x00, 0x00, 0x01, 0x00, // COTP CR
    0xc0, 0x01, 0x0a, // TPDU size 1024
    0xc1, 0x02, 0x01, 0x00, // src TSAP 0x0100
    0xc2, 0x02, (dstTsap >> 8) & 0xff, dstTsap & 0xff, // dst TSAP
  ]);
}

/**
 * Quét tham số TLV của COTP CR/CC (bắt đầu byte 11: [mã, độ dài, giá trị…]).
 * Các client gửi tham số theo thứ tự khác nhau (client của ta: C0, C1, C2;
 * snap7: C1, C2, C0; nodes7: C0, C1, C2) — KHÔNG được đọc ở vị trí cố định
 * (hồi quy interop snap7 P5.5: đọc dst TSAP ở byte 20/21 sai → từ chối).
 * Tham số lạ → bỏ qua theo độ dài. Trả vị trí + giá trị của C0/C1/C2.
 */
export interface CotpParams {
  /** Vị trí byte giá trị của tham số TPDU size (C0, 1 byte) — undefined nếu không có. */
  tpduSizeAt?: number;
  /** TPDU size đề nghị (2^code) — undefined nếu không có C0. */
  tpduSize?: number;
  /** Src TSAP (C1, 2 byte) — undefined nếu không có. */
  srcTsap?: number;
  /** Dst TSAP (C2, 2 byte) — undefined nếu không có. */
  dstTsap?: number;
}

export function parseCotpParams(frame: Uint8Array): CotpParams {
  const out: CotpParams = {};
  let i = 11; // Sau TPKT (4) + COTP header (7).
  while (i + 1 < frame.length) {
    const code = frame[i] as number;
    const len = frame[i + 1] as number;
    if (len === 0 || i + 2 + len > frame.length) break; // Tham số cắt cụt → dừng.
    const valueAt = i + 2;
    if (code === 0xc0 && len === 1) {
      out.tpduSizeAt = valueAt;
      out.tpduSize = 1 << (frame[valueAt] as number);
    } else if (code === 0xc1 && len === 2) {
      out.srcTsap = (((frame[valueAt] as number) << 8) | (frame[valueAt + 1] as number)) & 0xffff;
    } else if (code === 0xc2 && len === 2) {
      out.dstTsap = (((frame[valueAt] as number) << 8) | (frame[valueAt + 1] as number)) & 0xffff;
    }
    i += 2 + len;
  }
  return out;
}

/** Parse COTP Connection Confirm: kiểm tra D0 + độ dài, trả TPDU size đã đàm phán. */
export function parseConnectConfirm(frame: Uint8Array): { tpduSize: number } {
  if (frame.length < 22) {
    throw new S7CodecError('FRAME', `COTP Confirm quá ngắn (${String(frame.length)} byte, tối thiểu 22)`);
  }
  if (frame[0] !== 0x03 || frame[1] !== 0x00) {
    throw new S7CodecError('FRAME', 'COTP Confirm không phải TPKT');
  }
  const tpktLen = (((frame[2] as number) << 8) | (frame[3] as number)) & 0xffff;
  if (tpktLen !== frame.length) {
    throw new S7CodecError('FRAME', `COTP Confirm TPKT length ${String(tpktLen)} khác độ dài khung ${String(frame.length)}`);
  }
  if ((frame[4] as number) !== tpktLen - 5) {
    throw new S7CodecError('FRAME', `COTP Confirm length byte ${String(frame[4])} khác ${String(tpktLen - 5)}`);
  }
  if (frame[5] !== 0xd0) {
    throw new S7CodecError('PROTOCOL', `COTP Confirm sai kiểu PDU (nhận 0x${(frame[5] as number).toString(16)}, cần 0xD0)`);
  }
  // TPDU size ở param C0: quét tham số (thứ tự thay đổi theo client).
  const { tpduSize } = parseCotpParams(frame);
  if (tpduSize === undefined) {
    throw new S7CodecError('PROTOCOL', 'COTP Confirm thiếu tham số TPDU size (C0)');
  }
  return { tpduSize };
}

/**
 * Build COTP Connection Confirm (phía server): đổi CR thành CC, TPDU size =
 * min(đề nghị, max của ta) — làm tròn xuống lũy thừa 2 gần nhất.
 * Vị trí C0 tìm bằng quét tham số (thứ tự thay đổi theo client — snap7 để
 * C0 cuối); CR không có C0 thì giữ nguyên (peer dùng mặc định của nó).
 */
export function buildConnectConfirm(request: Uint8Array, maxTpduSize: number): Uint8Array {
  if (request.length < 18 || request[5] !== 0xe0) {
    throw new S7CodecError('FRAME', 'Connection Request không hợp lệ (cần COTP CR ≥ 18 byte)');
  }
  const out = Uint8Array.from(request);
  out[5] = 0xd0; // CR → CC
  const params = parseCotpParams(request);
  if (params.tpduSizeAt !== undefined && params.tpduSize !== undefined) {
    const negotiated = Math.min(params.tpduSize, maxTpduSize);
    const code = Math.max(7, Math.floor(Math.log2(negotiated))); // TPDU tối thiểu 128
    out[params.tpduSizeAt] = code & 0xff;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Setup communication (F0).
// ---------------------------------------------------------------------------

/** Build Setup communication request (Job): đàm phán maxAmq + pduLength. */
export function buildSetupCommRequest(opts: S7SetupParams, pduRef: number): Uint8Array {
  const param = new Uint8Array(8);
  param[0] = S7_FUNCTION.SETUP_COMMUNICATION;
  param[2] = (opts.maxAmqCaller >> 8) & 0xff;
  param[3] = opts.maxAmqCaller & 0xff;
  param[4] = (opts.maxAmqCallee >> 8) & 0xff;
  param[5] = opts.maxAmqCallee & 0xff;
  param[6] = (opts.pduLength >> 8) & 0xff;
  param[7] = opts.pduLength & 0xff;
  const pdu = new Uint8Array(10 + 8);
  pdu.set(s7JobHeader(pduRef, 8, 0), 0);
  pdu.set(param, 10);
  return wrapS7Pdu(pdu);
}

/** Parse Setup communication request (phía server, từ S7 PDU đã unwrap). */
export function parseSetupCommRequest(pdu: Uint8Array): S7SetupParams & { pduRef: number } {
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.JOB) {
    throw new S7CodecError('PROTOCOL', `Setup request sai ROSCTR (nhận ${String(h.rosctr)}, cần 1 Job)`);
  }
  if (h.paramLen !== 8 || h.dataLen !== 0) {
    throw new S7CodecError('FRAME', `Setup request sai độ dài param/data (${String(h.paramLen)}/${String(h.dataLen)}, cần 8/0)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + 8);
  if (param[0] !== S7_FUNCTION.SETUP_COMMUNICATION) {
    throw new S7CodecError('PROTOCOL', `Setup request sai function (nhận 0x${(param[0] as number).toString(16)}, cần 0xF0)`);
  }
  return {
    pduRef: h.pduRef,
    maxAmqCaller: (((param[2] as number) << 8) | (param[3] as number)) & 0xffff,
    maxAmqCallee: (((param[4] as number) << 8) | (param[5] as number)) & 0xffff,
    pduLength: (((param[6] as number) << 8) | (param[7] as number)) & 0xffff,
  };
}

/** Parse Setup communication response (AckData): trả giá trị đã đàm phán. */
export function parseSetupCommResponse(frame: Uint8Array): {
  pduRef: number;
  maxAmqCaller: number;
  maxAmqCallee: number;
  pduLength: number;
} {
  const pdu = unwrapS7Frame(frame);
  if (pdu === null) throw new S7CodecError('FRAME', 'Setup response là FastAck (không có S7 PDU)');
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.ACK_DATA) {
    throw new S7CodecError('PROTOCOL', `Setup response sai ROSCTR (nhận ${String(h.rosctr)}, cần 3 AckData)`);
  }
  if (h.errClass !== 0 || h.errCode !== 0) {
    throw new S7HeaderError(h.errClass, h.errCode, 'Setup communication');
  }
  if (h.paramLen !== 8 || h.dataLen !== 0) {
    throw new S7CodecError('FRAME', `Setup response sai độ dài param/data (${String(h.paramLen)}/${String(h.dataLen)}, cần 8/0)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + 8);
  if (param[0] !== S7_FUNCTION.SETUP_COMMUNICATION) {
    throw new S7CodecError('PROTOCOL', `Setup response sai function (nhận 0x${(param[0] as number).toString(16)}, cần 0xF0)`);
  }
  return {
    pduRef: h.pduRef,
    maxAmqCaller: (((param[2] as number) << 8) | (param[3] as number)) & 0xffff,
    maxAmqCallee: (((param[4] as number) << 8) | (param[5] as number)) & 0xffff,
    pduLength: (((param[6] as number) << 8) | (param[7] as number)) & 0xffff,
  };
}

// ---------------------------------------------------------------------------
// Read Var (04) / Write Var (05) — item wire (12 byte).
// Bố cục item (python-snap7 `encode_address`, nodes7 `S7AddrToBuffer`):
//   [0]=0x12 [1]=0x0A [2]=0x10 [3]=transportSize [4..5]=length
//   [6..7]=dbNumber [8]=area code [9..11]=địa chỉ bit (BE24).
// ---------------------------------------------------------------------------

/** Mã hóa một item thành 12 byte: `12 0A 10 | TS | length | db | area | addr(3)`. */
export function encodeS7VarItem(item: S7VarItem): Uint8Array {
  const out = new Uint8Array(12);
  const bitAddr = item.byte * 8 + item.bit;
  out[0] = 0x12;
  out[1] = 0x0a;
  out[2] = 0x10;
  out[3] = item.transportSize & 0xff;
  out[4] = (item.length >> 8) & 0xff;
  out[5] = item.length & 0xff;
  out[6] = (item.db >> 8) & 0xff;
  out[7] = item.db & 0xff;
  out[8] = S7_AREA_CODES[item.area];
  out[9] = (bitAddr >> 16) & 0xff;
  out[10] = (bitAddr >> 8) & 0xff;
  out[11] = bitAddr & 0xff;
  return out;
}

/** Giải mã một item 12 byte từ param. */
export function decodeS7VarItem(bytes: Uint8Array): S7VarItem {
  if (bytes.length < 12) {
    throw new S7CodecError('FRAME', `item S7 quá ngắn (${String(bytes.length)} byte, cần 12)`);
  }
  if (bytes[0] !== 0x12 || bytes[1] !== 0x0a || bytes[2] !== 0x10) {
    throw new S7CodecError(
      'PROTOCOL',
      `item S7 sai đầu (nhận ${String(bytes[0])} ${String(bytes[1])} ${String(bytes[2])}, cần 12 0A 10)`,
    );
  }
  const area = S7_AREA_BY_CODE[bytes[8] as number];
  if (area === undefined) {
    throw new S7CodecError('PROTOCOL', `item S7 có area code lạ 0x${(bytes[8] as number).toString(16)}`);
  }
  const bitAddr = (((bytes[9] as number) << 16) | ((bytes[10] as number) << 8) | (bytes[11] as number)) & 0xffffff;
  return {
    area,
    db: (((bytes[6] as number) << 8) | (bytes[7] as number)) & 0xffff,
    byte: Math.floor(bitAddr / 8),
    bit: bitAddr % 8,
    transportSize: bytes[3] as number,
    length: (((bytes[4] as number) << 8) | (bytes[5] as number)) & 0xffff,
  };
}

export interface S7SetupParams {
  maxAmqCaller: number;
  maxAmqCallee: number;
  pduLength: number;
}

/** Build Setup communication response (AckData): header 12 byte + param 8 byte. */
export function buildSetupCommResponse(pduRef: number, params: S7SetupParams): Uint8Array {
  const param = new Uint8Array(8);
  param[0] = S7_FUNCTION.SETUP_COMMUNICATION;
  param[2] = (params.maxAmqCaller >> 8) & 0xff;
  param[3] = params.maxAmqCaller & 0xff;
  param[4] = (params.maxAmqCallee >> 8) & 0xff;
  param[5] = params.maxAmqCallee & 0xff;
  param[6] = (params.pduLength >> 8) & 0xff;
  param[7] = params.pduLength & 0xff;
  const pdu = new Uint8Array(12 + param.length);
  pdu[0] = 0x32;
  pdu[1] = S7_ROSCTR.ACK_DATA;
  pdu[4] = (pduRef >> 8) & 0xff;
  pdu[5] = pduRef & 0xff;
  pdu[6] = (param.length >> 8) & 0xff;
  pdu[7] = param.length & 0xff;
  pdu.set(param, 12);
  return wrapS7Pdu(pdu);
}

// ---------------------------------------------------------------------------
// Read Var (04) — build/parse (client + server).
// ---------------------------------------------------------------------------

/** Transport size của data section khi TRẢ LỜI một yêu cầu đọc (Snap7 map). */
export function s7ResponseTransport(requestTransport: number): number {
  switch (requestTransport) {
    case S7_TRANSPORT.BIT:
      return 0x03;
    case S7_TRANSPORT.BYTE:
    case S7_TRANSPORT.WORD:
    case S7_TRANSPORT.DWORD:
      return 0x04;
    case S7_TRANSPORT.INT:
    case S7_TRANSPORT.DINT:
      return 0x05;
    case S7_TRANSPORT.REAL:
      return 0x07;
    case S7_TRANSPORT.CHAR:
      return 0x09;
    default:
      return 0x04;
  }
}

/**
 * `length` của data section tính bằng BIT hay BYTE? (Phụ lục B: bit cho
 * transport 04/03, byte cho 09; Snap7 `_parse_data_section`: 0x03/0x04/0x05
 * → bit, 0x07/0x09 → byte; 0x00 → byte.)
 */
export function s7DataLengthIsBits(transportSize: number): boolean {
  return transportSize === 0x03 || transportSize === 0x04 || transportSize === 0x05;
}

/** Số byte dữ liệu theo `length` của data section (transport 03/04/05 → bit). */
export function s7DataBytes(transportSize: number, lengthField: number): number {
  return s7DataLengthIsBits(transportSize) ? Math.ceil(lengthField / 8) : lengthField;
}

/** Giá trị `length` của data section theo số byte dữ liệu. */
export function s7DataLengthField(transportSize: number, byteLength: number): number {
  return s7DataLengthIsBits(transportSize) ? byteLength * 8 : byteLength;
}

/** Transport size của data section khi GHI (byte → 0x04 như nodes7; bit → 0x03). */
export function s7WriteDataTransport(isBit: boolean): number {
  return isBit ? 0x03 : 0x04;
}

/** Build Read Var request (Job): `04 <count> <items>`, data rỗng. */
export function buildReadVarRequest(items: readonly S7VarItem[], pduRef: number): Uint8Array {
  if (items.length === 0 || items.length > S7_MAX_ITEMS_PER_PDU) {
    throw new S7CodecError('PROTOCOL', `Read Var cần 1..${String(S7_MAX_ITEMS_PER_PDU)} item, nhận ${String(items.length)}`);
  }
  const param = new Uint8Array(2 + 12 * items.length);
  param[0] = S7_FUNCTION.READ_VAR;
  param[1] = items.length;
  items.forEach((item, i) => {
    param.set(encodeS7VarItem(item), 2 + 12 * i);
  });
  const pdu = new Uint8Array(10 + param.length);
  pdu.set(s7JobHeader(pduRef, param.length, 0), 0);
  pdu.set(param, 10);
  return wrapS7Pdu(pdu);
}

/** Parse Read Var request (phía server, từ S7 PDU đã unwrap). */
export function parseReadVarRequest(pdu: Uint8Array): { pduRef: number; items: S7VarItem[] } {
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.JOB) {
    throw new S7CodecError('PROTOCOL', `Read Var request sai ROSCTR (nhận ${String(h.rosctr)}, cần 1 Job)`);
  }
  if (h.dataLen !== 0) {
    throw new S7CodecError('FRAME', `Read Var request có data (${String(h.dataLen)} byte, cần 0)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + h.paramLen);
  if (param.length < 2 || param[0] !== S7_FUNCTION.READ_VAR) {
    throw new S7CodecError('PROTOCOL', 'Read Var request sai function (cần 0x04)');
  }
  const count = param[1] as number;
  if (count === 0 || param.length !== 2 + 12 * count) {
    throw new S7CodecError('FRAME', `Read Var request sai số item (count ${String(count)}, param ${String(param.length)} byte)`);
  }
  const items: S7VarItem[] = [];
  for (let i = 0; i < count; i += 1) {
    items.push(decodeS7VarItem(param.slice(2 + 12 * i, 14 + 12 * i)));
  }
  return { pduRef: h.pduRef, items };
}

/**
 * Build Read Var response (AckData): param `04 <count>`, data là các item
 * `return | transport | length | data` (đệm 1 byte khi data lẻ, trừ item cuối).
 */
export function buildReadVarResponse(
  pduRef: number,
  results: readonly S7ReadItemResult[],
  requestItems: readonly S7VarItem[],
): Uint8Array {
  if (results.length !== requestItems.length) {
    throw new S7CodecError('PROTOCOL', `Read response cần ${String(requestItems.length)} item, nhận ${String(results.length)}`);
  }
  const param = new Uint8Array(2);
  param[0] = S7_FUNCTION.READ_VAR;
  param[1] = results.length;
  const chunks: Uint8Array[] = [];
  let dataLen = 0;
  results.forEach((r, i) => {
    const req = requestItems[i] as S7VarItem;
    const transport = s7ResponseTransport(req.transportSize);
    const data = r.returnCode === S7_RETURN.OK ? r.data : new Uint8Array(0);
    const header = new Uint8Array(4);
    header[0] = r.returnCode;
    header[1] = transport;
    const lenField = s7DataLengthField(transport, data.length);
    header[2] = (lenField >> 8) & 0xff;
    header[3] = lenField & 0xff;
    chunks.push(header, data);
    dataLen += 4 + data.length;
    // Đệm khi data lẻ — trừ item cuối (nodes7 `processS7Packet` + Phụ lục B).
    if (i < results.length - 1 && data.length % 2 === 1) {
      chunks.push(new Uint8Array(1));
      dataLen += 1;
    }
  });
  const pdu = new Uint8Array(12 + param.length + dataLen);
  pdu.set(s7AckHeader(S7_ROSCTR.ACK_DATA, pduRef, param.length, dataLen), 0);
  pdu.set(param, 12);
  let off = 14;
  for (const c of chunks) {
    pdu.set(c, off);
    off += c.length;
  }
  return wrapS7Pdu(pdu);
}

/** Parse Read Var response (phía client): trả mã + dữ liệu thô từng item. */
export function parseReadVarResponse(
  frame: Uint8Array,
  expectedCount: number,
): { pduRef: number; items: S7ReadItemResult[] } {
  const pdu = unwrapS7Frame(frame);
  if (pdu === null) throw new S7CodecError('FRAME', 'Read response là FastAck (không có S7 PDU)');
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.ACK_DATA) {
    throw new S7CodecError('PROTOCOL', `Read response sai ROSCTR (nhận ${String(h.rosctr)}, cần 3 AckData)`);
  }
  if (h.errClass !== 0 || h.errCode !== 0) {
    throw new S7HeaderError(h.errClass, h.errCode, 'Read Var');
  }
  const param = pdu.slice(h.headerLen, h.headerLen + h.paramLen);
  if (param.length < 2 || param[0] !== S7_FUNCTION.READ_VAR) {
    throw new S7CodecError('PROTOCOL', 'Read response sai function (cần 0x04)');
  }
  const count = param[1] as number;
  if (count !== expectedCount) {
    throw new S7CodecError('PROTOCOL', `Read response có ${String(count)} item, chờ ${String(expectedCount)}`);
  }
  const data = pdu.slice(h.headerLen + h.paramLen);
  const items: S7ReadItemResult[] = [];
  let off = 0;
  for (let i = 0; i < count; i += 1) {
    if (off + 4 > data.length) {
      throw new S7CodecError('FRAME', `Read response thiếu item ${String(i)} (còn ${String(data.length - off)} byte)`);
    }
    const returnCode = data[off] as number;
    const transport = data[off + 1] as number;
    const lenField = (((data[off + 2] as number) << 8) | (data[off + 3] as number)) & 0xffff;
    const byteLen = returnCode === S7_RETURN.OK ? s7DataBytes(transport, lenField) : 0;
    if (off + 4 + byteLen > data.length) {
      throw new S7CodecError('FRAME', `Read response item ${String(i)} thiếu data (cần ${String(byteLen)} byte)`);
    }
    items.push({ returnCode, data: data.slice(off + 4, off + 4 + byteLen) });
    off += 4 + byteLen;
    // Bỏ byte đệm sau item lẻ — trừ item cuối.
    if (i < count - 1 && byteLen % 2 === 1) off += 1;
  }
  if (off !== data.length) {
    throw new S7CodecError('FRAME', `Read response thừa ${String(data.length - off)} byte sau item cuối`);
  }
  return { pduRef: h.pduRef, items };
}

// ---------------------------------------------------------------------------
// Write Var (05) — build/parse (client + server).
// ---------------------------------------------------------------------------

/** Build Write Var request (Job): param như Read + data section từng item. */
export function buildWriteVarRequest(items: readonly S7WriteItem[], pduRef: number): Uint8Array {
  if (items.length === 0 || items.length > S7_MAX_ITEMS_PER_PDU) {
    throw new S7CodecError('PROTOCOL', `Write Var cần 1..${String(S7_MAX_ITEMS_PER_PDU)} item, nhận ${String(items.length)}`);
  }
  const param = new Uint8Array(2 + 12 * items.length);
  param[0] = S7_FUNCTION.WRITE_VAR;
  param[1] = items.length;
  items.forEach((item, i) => {
    param.set(encodeS7VarItem(item), 2 + 12 * i);
  });
  const chunks: Uint8Array[] = [];
  let dataLen = 0;
  items.forEach((item, i) => {
    const expected = s7ItemByteLength(item);
    if (item.data.length !== expected) {
      throw new S7CodecError(
        'PROTOCOL',
        `Write Var item ${String(i)}: data ${String(item.data.length)} byte, cần ${String(expected)} byte theo item (transport ${String(item.transportSize)} × ${String(item.length)})`,
      );
    }
    const isBit = item.transportSize === S7_TRANSPORT.BIT;
    const transport = s7WriteDataTransport(isBit);
    const header = new Uint8Array(4);
    header[1] = transport;
    const lenField = s7DataLengthField(transport, item.data.length);
    header[2] = (lenField >> 8) & 0xff;
    header[3] = lenField & 0xff;
    chunks.push(header, item.data);
    dataLen += 4 + item.data.length;
    if (i < items.length - 1 && item.data.length % 2 === 1) {
      chunks.push(new Uint8Array(1));
      dataLen += 1;
    }
  });
  const pdu = new Uint8Array(10 + param.length + dataLen);
  pdu.set(s7JobHeader(pduRef, param.length, dataLen), 0);
  pdu.set(param, 10);
  let off = 10 + param.length;
  for (const c of chunks) {
    pdu.set(c, off);
    off += c.length;
  }
  return wrapS7Pdu(pdu);
}

/** Parse Write Var request (phía server, từ S7 PDU đã unwrap). */
export function parseWriteVarRequest(pdu: Uint8Array): {
  pduRef: number;
  items: { item: S7VarItem; data: Uint8Array }[];
} {
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.JOB) {
    throw new S7CodecError('PROTOCOL', `Write Var request sai ROSCTR (nhận ${String(h.rosctr)}, cần 1 Job)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + h.paramLen);
  if (param.length < 2 || param[0] !== S7_FUNCTION.WRITE_VAR) {
    throw new S7CodecError('PROTOCOL', 'Write Var request sai function (cần 0x05)');
  }
  const count = param[1] as number;
  if (count === 0 || param.length !== 2 + 12 * count) {
    throw new S7CodecError('FRAME', `Write Var request sai số item (count ${String(count)}, param ${String(param.length)} byte)`);
  }
  const items: S7VarItem[] = [];
  for (let i = 0; i < count; i += 1) {
    items.push(decodeS7VarItem(param.slice(2 + 12 * i, 14 + 12 * i)));
  }
  const data = pdu.slice(h.headerLen + h.paramLen);
  const out: { item: S7VarItem; data: Uint8Array }[] = [];
  let off = 0;
  for (let i = 0; i < count; i += 1) {
    if (off + 4 > data.length) {
      throw new S7CodecError('FRAME', `Write Var request thiếu data item ${String(i)}`);
    }
    const transport = data[off + 1] as number;
    const lenField = (((data[off + 2] as number) << 8) | (data[off + 3] as number)) & 0xffff;
    const byteLen = s7DataBytes(transport, lenField);
    if (off + 4 + byteLen > data.length) {
      throw new S7CodecError('FRAME', `Write Var request item ${String(i)} thiếu data (cần ${String(byteLen)} byte)`);
    }
    out.push({ item: items[i] as S7VarItem, data: data.slice(off + 4, off + 4 + byteLen) });
    off += 4 + byteLen;
    if (i < count - 1 && byteLen % 2 === 1) off += 1;
  }
  if (off !== data.length) {
    throw new S7CodecError('FRAME', `Write Var request thừa ${String(data.length - off)} byte sau item cuối`);
  }
  return { pduRef: h.pduRef, items: out };
}

/** Build Write Var response (AckData): param `05 <count>`, data = mã từng item. */
export function buildWriteVarResponse(pduRef: number, returnCodes: readonly number[]): Uint8Array {
  const param = new Uint8Array(2);
  param[0] = S7_FUNCTION.WRITE_VAR;
  param[1] = returnCodes.length;
  const data = Uint8Array.from(returnCodes);
  const pdu = new Uint8Array(12 + param.length + data.length);
  pdu.set(s7AckHeader(S7_ROSCTR.ACK_DATA, pduRef, param.length, data.length), 0);
  pdu.set(param, 12);
  pdu.set(data, 14);
  return wrapS7Pdu(pdu);
}

/** Parse Write Var response (phía client): trả mã từng item. */
export function parseWriteVarResponse(
  frame: Uint8Array,
  expectedCount: number,
): { pduRef: number; returnCodes: number[] } {
  const pdu = unwrapS7Frame(frame);
  if (pdu === null) throw new S7CodecError('FRAME', 'Write response là FastAck (không có S7 PDU)');
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.ACK_DATA) {
    throw new S7CodecError('PROTOCOL', `Write response sai ROSCTR (nhận ${String(h.rosctr)}, cần 3 AckData)`);
  }
  if (h.errClass !== 0 || h.errCode !== 0) {
    throw new S7HeaderError(h.errClass, h.errCode, 'Write Var');
  }
  const param = pdu.slice(h.headerLen, h.headerLen + h.paramLen);
  if (param.length < 2 || param[0] !== S7_FUNCTION.WRITE_VAR) {
    throw new S7CodecError('PROTOCOL', 'Write response sai function (cần 0x05)');
  }
  const count = param[1] as number;
  if (count !== expectedCount) {
    throw new S7CodecError('PROTOCOL', `Write response có ${String(count)} item, chờ ${String(expectedCount)}`);
  }
  const data = pdu.slice(h.headerLen + h.paramLen);
  if (data.length !== count) {
    throw new S7CodecError('FRAME', `Write response data dài ${String(data.length)}, cần ${String(count)} mã trả về`);
  }
  return { pduRef: h.pduRef, returnCodes: [...data] };
}

// ---------------------------------------------------------------------------
// SZL — Userdata (ROSCTR 7, M5 §7.1): đọc thông tin CPU tối thiểu để probe và
// để client như Snap7 `GetCpuInfo`/`GetPlcStatus` không lỗi. Header Userdata
// 10 byte (không có errClass/errCode — python-snap7 `parse_response`).
// ---------------------------------------------------------------------------

/** Nhóm Userdata SZL (4) + subfunction Read SZL (1). */
export const S7_SZL_GROUP = 0x04;
export const S7_SZL_READ_SUBFUNCTION = 0x01;

/** SZL ID: 0x0011 module identification (order code), 0x001C component identification, 0x0424 CPU state. */
export const S7_SZL_IDS = {
  MODULE_IDENTIFICATION: 0x0011,
  COMPONENT_IDENTIFICATION: 0x001c,
  CPU_STATE: 0x0424,
} as const;

/** Build Read SZL request (Userdata Job): param 8 byte + data `FF 09 0004 <id> <index>`. */
export function buildReadSzlRequest(szlId: number, index: number, pduRef: number): Uint8Array {
  const param = Uint8Array.from([0x00, 0x01, 0x12, 0x04, 0x11, 0x44, S7_SZL_READ_SUBFUNCTION, 0x00]);
  const data = new Uint8Array(8);
  data[0] = 0xff;
  data[1] = 0x09;
  data[2] = 0x00;
  data[3] = 0x04;
  data[4] = (szlId >> 8) & 0xff;
  data[5] = szlId & 0xff;
  data[6] = (index >> 8) & 0xff;
  data[7] = index & 0xff;
  const pdu = new Uint8Array(10 + param.length + data.length);
  pdu[0] = 0x32;
  pdu[1] = S7_ROSCTR.USERDATA;
  pdu[4] = (pduRef >> 8) & 0xff;
  pdu[5] = pduRef & 0xff;
  pdu[6] = (param.length >> 8) & 0xff;
  pdu[7] = param.length & 0xff;
  pdu[8] = (data.length >> 8) & 0xff;
  pdu[9] = data.length & 0xff;
  pdu.set(param, 10);
  pdu.set(data, 18);
  return wrapS7Pdu(pdu);
}

/** Parse Read SZL request (phía server, từ S7 PDU đã unwrap). */
export function parseReadSzlRequest(pdu: Uint8Array): { pduRef: number; szlId: number; index: number } {
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.USERDATA) {
    throw new S7CodecError('PROTOCOL', `SZL request sai ROSCTR (nhận ${String(h.rosctr)}, cần 7 Userdata)`);
  }
  if (h.paramLen !== 8 || h.dataLen !== 8) {
    throw new S7CodecError('FRAME', `SZL request sai độ dài param/data (${String(h.paramLen)}/${String(h.dataLen)}, cần 8/8)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + 8);
  if (param[4] !== 0x11 || param[5] !== 0x44 || param[6] !== S7_SZL_READ_SUBFUNCTION) {
    throw new S7CodecError('PROTOCOL', 'SZL request sai method/group/subfunction (cần 11 44 01)');
  }
  const data = pdu.slice(h.headerLen + 8);
  if (data[0] !== 0xff || data[1] !== 0x09) {
    throw new S7CodecError('PROTOCOL', 'SZL request sai data header (cần FF 09)');
  }
  return {
    pduRef: h.pduRef,
    szlId: (((data[4] as number) << 8) | (data[5] as number)) & 0xffff,
    index: (((data[6] as number) << 8) | (data[7] as number)) & 0xffff,
  };
}

/**
 * Build Read SZL response (Userdata): header 10 byte + param 12 byte
 * (`00 01 12 08 12 44 01 <seqNo> 00 <lastDataUnit> <errorCode 2>`) + data
 * (`FF 09 <len> <szlId> <index> <payload>`). `lastDataUnit` 0 = hết.
 * `errorCode` ≠ 0 → client từ chối (SZL không có / index sai — tier B,
 * mã 0x0001 chung, chưa kiểm chứng với CPU thật).
 */
export function buildReadSzlResponse(
  pduRef: number,
  sequenceNumber: number,
  szlId: number,
  index: number,
  payload: Uint8Array,
  errorCode = 0,
): Uint8Array {
  const param = new Uint8Array(12);
  param[1] = 0x01;
  param[2] = 0x12;
  param[3] = 0x08;
  param[4] = 0x12;
  param[5] = 0x44;
  param[6] = S7_SZL_READ_SUBFUNCTION;
  param[7] = sequenceNumber & 0xff;
  // param[8] data unit ref = 0; param[9] last data unit = 0 (hết).
  param[10] = (errorCode >> 8) & 0xff;
  param[11] = errorCode & 0xff;
  const data = new Uint8Array(8 + payload.length);
  data[0] = 0xff;
  data[1] = 0x09;
  const len = 4 + payload.length;
  data[2] = (len >> 8) & 0xff;
  data[3] = len & 0xff;
  data[4] = (szlId >> 8) & 0xff;
  data[5] = szlId & 0xff;
  data[6] = (index >> 8) & 0xff;
  data[7] = index & 0xff;
  data.set(payload, 8);
  const pdu = new Uint8Array(10 + param.length + data.length);
  pdu[0] = 0x32;
  pdu[1] = S7_ROSCTR.USERDATA;
  pdu[4] = (pduRef >> 8) & 0xff;
  pdu[5] = pduRef & 0xff;
  pdu[6] = (param.length >> 8) & 0xff;
  pdu[7] = param.length & 0xff;
  pdu[8] = (data.length >> 8) & 0xff;
  pdu[9] = data.length & 0xff;
  pdu.set(param, 10);
  pdu.set(data, 22);
  return wrapS7Pdu(pdu);
}

/** Parse Read SZL response (phía client). `data` = payload sau header SZL (LENTHDR...). */
export function parseReadSzlResponse(frame: Uint8Array): {
  pduRef: number;
  szlId: number;
  index: number;
  data: Uint8Array;
  lastDataUnit: number;
  sequenceNumber: number;
} {
  const pdu = unwrapS7Frame(frame);
  if (pdu === null) throw new S7CodecError('FRAME', 'SZL response là FastAck (không có S7 PDU)');
  const h = parseS7Header(pdu);
  if (h.rosctr !== S7_ROSCTR.USERDATA) {
    throw new S7CodecError('PROTOCOL', `SZL response sai ROSCTR (nhận ${String(h.rosctr)}, cần 7 Userdata)`);
  }
  if (h.paramLen !== 12) {
    throw new S7CodecError('FRAME', `SZL response sai độ dài param (${String(h.paramLen)}, cần 12)`);
  }
  const param = pdu.slice(h.headerLen, h.headerLen + 12);
  if (param[4] !== 0x12 || ((param[5] as number) & 0x0f) !== S7_SZL_GROUP || param[6] !== S7_SZL_READ_SUBFUNCTION) {
    throw new S7CodecError('PROTOCOL', 'SZL response sai method/group/subfunction (cần 12 44 01)');
  }
  const errorCode = (((param[10] as number) << 8) | (param[11] as number)) & 0xffff;
  if (errorCode !== 0) {
    throw new S7CodecError('PROTOCOL', `SZL request bị từ chối (param error 0x${errorCode.toString(16).padStart(4, '0')})`);
  }
  const lastDataUnit = param[9] as number;
  const sequenceNumber = param[7] as number;
  const data = pdu.slice(h.headerLen + h.paramLen);
  if (data.length < 8 || data[0] !== 0xff || data[1] !== 0x09) {
    throw new S7CodecError('PROTOCOL', 'SZL response sai data header (cần FF 09)');
  }
  const lenField = (((data[2] as number) << 8) | (data[3] as number)) & 0xffff;
  if (4 + lenField > data.length) {
    throw new S7CodecError('FRAME', `SZL response thiếu data (khai ${String(lenField)} byte, còn ${String(data.length - 4)})`);
  }
  const payload = data.slice(4, 4 + lenField);
  if (payload.length < 4) {
    throw new S7CodecError('FRAME', 'SZL response thiếu header SZL (cần 4 byte id+index)');
  }
  return {
    pduRef: h.pduRef,
    szlId: (((payload[0] as number) << 8) | (payload[1] as number)) & 0xffff,
    index: (((payload[2] as number) << 8) | (payload[3] as number)) & 0xffff,
    data: payload.slice(4),
    lastDataUnit,
    sequenceNumber,
  };
}

/** Build Userdata follow-up request (lấy tiếp mảnh SZL khi lastDataUnit = 1). */
export function buildSzlFollowupRequest(
  group: number,
  subfunction: number,
  sequenceNumber: number,
  pduRef: number,
): Uint8Array {
  const param = new Uint8Array(12);
  param[1] = 0x01;
  param[2] = 0x12;
  param[3] = 0x08;
  param[4] = 0x12;
  param[5] = (0x40 | (group & 0x0f)) & 0xff;
  param[6] = subfunction & 0xff;
  param[7] = sequenceNumber & 0xff;
  const data = Uint8Array.from([0x0a, 0x00, 0x00, 0x00]);
  const pdu = new Uint8Array(10 + param.length + data.length);
  pdu[0] = 0x32;
  pdu[1] = S7_ROSCTR.USERDATA;
  pdu[4] = (pduRef >> 8) & 0xff;
  pdu[5] = pduRef & 0xff;
  pdu[6] = (param.length >> 8) & 0xff;
  pdu[7] = param.length & 0xff;
  pdu[8] = (data.length >> 8) & 0xff;
  pdu[9] = data.length & 0xff;
  pdu.set(param, 10);
  pdu.set(data, 22);
  return wrapS7Pdu(pdu);
}

// --- SZL payload: 0x001C (component identification) --------------------------
// Bố cục data (sau header SZL id+index) theo python-snap7 `parse_cpu_info_szl`:
//   [0:2] LENTHDR (204) [2:4] N_DR (1) [4:6] index (0)
//   ASName [6:30] (24) | ModuleName [40:64] (24) | Copyright [108:134] (26)
//   SerialNumber [142:166] (24) | ModuleTypeName [176:208] (32). Khoảng trống = 0.

export interface S7CpuInfo {
  asName: string;
  moduleName: string;
  copyright: string;
  serialNumber: string;
  moduleTypeName: string;
}

function putAscii(dst: Uint8Array, off: number, width: number, value: string): void {
  const bytes = new TextEncoder().encode(value);
  const n = Math.min(bytes.length, width);
  dst.set(bytes.slice(0, n), off);
}

function getAscii(data: Uint8Array, off: number, width: number): string {
  if (data.length < off + width) return '';
  let end = off + width;
  while (end > off && data[end - 1] === 0) end -= 1;
  return new TextDecoder().decode(data.slice(off, end));
}

/** Build payload SZL 0x001C (208 byte: LENTHDR + N_DR + 1 record 204 byte). */
export function buildCpuInfoSzlPayload(info: S7CpuInfo): Uint8Array {
  const out = new Uint8Array(208);
  out[0] = 0x00;
  out[1] = 0xcc; // LENTHDR = 204
  out[2] = 0x00;
  out[3] = 0x01; // N_DR = 1
  putAscii(out, 6, 24, info.asName);
  putAscii(out, 40, 24, info.moduleName);
  putAscii(out, 108, 26, info.copyright);
  putAscii(out, 142, 24, info.serialNumber);
  putAscii(out, 176, 32, info.moduleTypeName);
  return out;
}

/** Parse payload SZL 0x001C (lenient như python-snap7: trường nào đủ dài mới đọc). */
export function parseCpuInfoSzl(data: Uint8Array): S7CpuInfo {
  return {
    asName: data.length >= 30 ? getAscii(data, 6, 24) : '',
    moduleName: data.length >= 64 ? getAscii(data, 40, 24) : '',
    copyright: data.length >= 134 ? getAscii(data, 108, 26) : '',
    serialNumber: data.length >= 166 ? getAscii(data, 142, 24) : '',
    moduleTypeName: data.length >= 208 ? getAscii(data, 176, 32) : '',
  };
}

// --- SZL payload: 0x0011 (module identification / order code) ----------------
// Record có cấu trúc (python-snap7 `_parse_order_code_structured`):
//   record 0x0001: order code 20 byte tại rec[2:22], version tại rec[23:26];
//   record 0x0007: firmware version tại 3 byte cuối record (ưu tiên).
// Record dài 28 byte, 2 record → payload 4 + 56 = 60 byte.

export interface S7OrderCode {
  orderCode: string;
  v1: number;
  v2: number;
  v3: number;
}

/** Build payload SZL 0x0011 (60 byte: LENTHDR 28 + N_DR 2 + rec 0x0001 + rec 0x0007). */
export function buildOrderCodeSzlPayload(order: S7OrderCode): Uint8Array {
  const out = new Uint8Array(60);
  out[0] = 0x00;
  out[1] = 0x1c; // LENTHDR = 28
  out[2] = 0x00;
  out[3] = 0x02; // N_DR = 2
  // Record 0x0001 (offset 4..31).
  out[4] = 0x00;
  out[5] = 0x01;
  putAscii(out, 6, 20, order.orderCode);
  out[27] = order.v1 & 0xff;
  out[28] = order.v2 & 0xff;
  out[29] = order.v3 & 0xff;
  // Record 0x0007 (offset 32..59): firmware version ở 3 byte cuối.
  out[32] = 0x00;
  out[33] = 0x07;
  out[57] = order.v1 & 0xff;
  out[58] = order.v2 & 0xff;
  out[59] = order.v3 & 0xff;
  return out;
}

/** Parse payload SZL 0x0011 (ưu tiên record 0x0007 như python-snap7). */
export function parseOrderCodeSzl(data: Uint8Array): S7OrderCode {
  const result: S7OrderCode = { orderCode: '', v1: 0, v2: 0, v3: 0 };
  if (data.length < 4) return result;
  const recordLen = (((data[0] as number) << 8) | (data[1] as number)) & 0xffff;
  const ndr = (((data[2] as number) << 8) | (data[3] as number)) & 0xffff;
  if (recordLen < 2 || ndr === 0) return result;
  let has0007 = false;
  for (let r = 0; r < ndr; r += 1) {
    const off = 4 + r * recordLen;
    const rec = data.slice(off, off + recordLen);
    if (rec.length < 2) break;
    const id = (((rec[0] as number) << 8) | (rec[1] as number)) & 0xffff;
    if (id === 0x0001 && recordLen >= 22) {
      result.orderCode = getAscii(rec, 2, 20);
      if (recordLen >= 26 && !has0007 && ((rec[23] as number) !== 0 || (rec[24] as number) !== 0)) {
        result.v1 = rec[23] as number;
        result.v2 = rec[24] as number;
        result.v3 = rec[25] as number;
      }
    } else if (id === 0x0007 && recordLen >= 28) {
      result.v1 = rec[recordLen - 3] as number;
      result.v2 = rec[recordLen - 2] as number;
      result.v3 = rec[recordLen - 1] as number;
      has0007 = true;
    }
  }
  return result;
}

// --- SZL payload: 0x0424 (CPU state) -----------------------------------------
// Payload 24 byte: LENTHDR 20 + N_DR 1 + record 20 byte:
//   ereig(2) ae(1) bzu-id(1) res(4) anlinfo(4) time(8).
// Mode byte tại data[7]: 0x00 unknown; nibble thấp 0x08 = RUN; còn lại = STOP
// (python-snap7 `parse_cpu_state_szl`).

export type S7CpuState = 'run' | 'stop' | 'unknown';

/** Build payload SZL 0x0424 (24 byte). */
export function buildCpuStateSzlPayload(state: S7CpuState): Uint8Array {
  const out = new Uint8Array(24);
  out[0] = 0x00;
  out[1] = 0x14; // LENTHDR = 20
  out[2] = 0x00;
  out[3] = 0x01; // N_DR = 1
  out[7] = state === 'run' ? 0x08 : state === 'stop' ? 0x01 : 0x00;
  return out;
}

/** Parse payload SZL 0x0424. */
export function parseCpuStateSzl(data: Uint8Array): S7CpuState {
  if (data.length < 8) {
    throw new S7CodecError('FRAME', `SZL 0x0424 quá ngắn (${String(data.length)} byte, cần ≥ 8)`);
  }
  const mode = data[7] as number;
  if (mode === 0x00) return 'unknown';
  if ((mode & 0x0f) === 0x08) return 'run';
  return 'stop';
}

// ---------------------------------------------------------------------------
// S7FrameParser — tách/gộp khung TCP theo TPKT length.
// ---------------------------------------------------------------------------

/** Bộ tách khung TPKT: xử lý chia/gộp gói TCP; fatal khi TPKT sai. */
export class S7FrameParser {
  #buf = new Uint8Array(0);

  push(chunk: Uint8Array): { frames: Uint8Array[]; fatal?: string } {
    const merged = new Uint8Array(this.#buf.length + chunk.length);
    merged.set(this.#buf, 0);
    merged.set(chunk, this.#buf.length);
    this.#buf = merged;
    const frames: Uint8Array[] = [];
    for (;;) {
      if (this.#buf.length < 4) return { frames };
      if (this.#buf[0] !== 0x03 || this.#buf[1] !== 0x00) {
        return { frames, fatal: `TPKT version sai (nhận 0x${(this.#buf[0] as number).toString(16)} 0x${(this.#buf[1] as number).toString(16)}, cần 03 00)` };
      }
      const len = (((this.#buf[2] as number) << 8) | (this.#buf[3] as number)) & 0xffff;
      if (len < 7) {
        return { frames, fatal: `TPKT length sai (${String(len)}, tối thiểu 7)` };
      }
      if (this.#buf.length < len) {
        // Chưa đủ một khung — chờ thêm (giới hạn bộ đệm 64 KiB = TPKT tối đa).
        if (this.#buf.length > 65535) {
          return { frames, fatal: 'bộ đệm khung S7 vượt 64 KiB mà chưa đủ một khung' };
        }
        return { frames };
      }
      frames.push(this.#buf.slice(0, len));
      this.#buf = this.#buf.slice(len);
    }
  }
}

// ---------------------------------------------------------------------------
// splitItems — chia danh sách item thành nhóm vừa một PDU (M5 §7.2).
// ---------------------------------------------------------------------------

/** Kích thước data của một item (byte thô, chưa tính header 4 byte/item). */
export interface S7SplitItemSize {
  /** Byte data trong request (ghi: độ dài dữ liệu; đọc: 0). */
  requestDataBytes: number;
  /** Byte data trong response (đọc: độ dài dữ liệu; ghi: 1 mã trả về). */
  responseDataBytes: number;
}

/**
 * Chia item thành nhóm vừa PDU đã đàm phán: mỗi nhóm ≤ 20 item, request và
 * response ước tính đều ≤ pduSize. Dữ liệu mỗi item ≤ pduSize − 18 (Phụ lục B)
 * — item đơn vượt giới hạn → ném TOO_LARGE (caller phải tự chia nhỏ item).
 * Byte đệm (data lẻ, trừ item cuối nhóm) tính +1 cho an toàn.
 */
export function splitItems(
  items: readonly S7SplitItemSize[],
  pduSize: number,
  kind: 'read' | 'write',
): number[][] {
  if (pduSize < 31) {
    throw new S7CodecError('PROTOCOL', `PDU size quá nhỏ (${String(pduSize)}, tối thiểu 31)`);
  }
  const groups: number[][] = [];
  let current: number[] = [];
  // Kích thước tích lũy của nhóm hiện tại (request/response, đã gồm overhead).
  let reqSize = 19; // TPKT 4 + COTP 3 + S7 header 10 + fn/count 2
  let respSize = 21; // TPKT 4 + COTP 3 + S7 Ack header 12 + fn/count 2
  const flush = (): void => {
    if (current.length > 0) groups.push(current);
    current = [];
    reqSize = 19;
    respSize = 21;
  };
  items.forEach((item, index) => {
    if (item.requestDataBytes > pduSize - 18 || item.responseDataBytes > pduSize - 18) {
      throw new S7CodecError(
        'TOO_LARGE',
        `item ${String(index)} có data ${String(Math.max(item.requestDataBytes, item.responseDataBytes))} byte vượt giới hạn PDU − 18 (${String(pduSize - 18)})`,
      );
    }
    // Đóng góp của item này (kèm byte đệm khi data lẻ — tính cho cả item cuối
    // để ước tính an toàn, chỉ thừa tối đa 1 byte).
    const reqAdd =
      12 + (kind === 'write' ? 4 + item.requestDataBytes + (item.requestDataBytes % 2) : 0);
    const respAdd =
      kind === 'read'
        ? 4 + item.responseDataBytes + (item.responseDataBytes % 2)
        : 1;
    if (
      current.length >= S7_MAX_ITEMS_PER_PDU ||
      reqSize + reqAdd > pduSize ||
      respSize + respAdd > pduSize
    ) {
      flush();
    }
    current.push(index);
    reqSize += reqAdd;
    respSize += respAdd;
  });
  flush();
  return groups;
}
