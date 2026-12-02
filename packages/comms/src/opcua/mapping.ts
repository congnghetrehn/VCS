// Ánh xạ kiểu/quyền/trạng thái OPC UA — @vcs/comms (M4 §7.2, §7.4).
// Thuần (không I/O): bảng tra được server dùng lúc dựng node và lúc ghi.

import { DataType, StatusCodes, type StatusCode } from 'node-opcua';
import type { DataType as TagDataType } from '@vcs/schemas';
import type { Quality, WriteFail } from '@vcs/kernel';

/** Ánh xạ kiểu tag → OPC UA DataType (M4 §7.2). Time = Int32 ms (VERIFY với S7-1500). */
export const OPCUA_DATA_TYPES: Record<TagDataType, DataType> = {
  Bool: DataType.Boolean,
  Byte: DataType.Byte,
  SInt: DataType.SByte,
  USInt: DataType.Byte,
  Word: DataType.UInt16,
  UInt: DataType.UInt16,
  Int: DataType.Int16,
  DWord: DataType.UInt32,
  UDInt: DataType.UInt32,
  DInt: DataType.Int32,
  Time: DataType.Int32,
  Real: DataType.Float,
  LReal: DataType.Double,
  String: DataType.String,
};

export function opcuaDataType(type: TagDataType): DataType {
  return OPCUA_DATA_TYPES[type];
}

/** Một hàng CSV xuất node OPC UA (M4 §10.1: `nodeId, browsePath, tag, dataType, access, controller`). */
export interface OpcuaCsvRow {
  nodeId: string;
  browsePath: string;
  tag: string;
  dataType: string;
  access: 'read' | 'readwrite';
  controller: string;
}

export const OPCUA_CSV_HEADER = 'nodeId,browsePath,tag,dataType,access,controller';

function csvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Serialize hàng mapping OPC UA thành CSV (kết thúc bằng newline, LF). */
export function opcuaMappingToCsv(rows: readonly OpcuaCsvRow[]): string {
  const lines = [OPCUA_CSV_HEADER];
  for (const r of rows) {
    lines.push(
      [r.nodeId, r.browsePath, r.tag, r.dataType, r.access, r.controller].map(csvCell).join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Chất lượng broker → StatusCode đọc (M4 §7.2). */
export function qualityToStatusCode(quality: Quality): StatusCode {
  switch (quality) {
    case 'good':
      return StatusCodes.Good;
    case 'uncertain':
      return StatusCodes.Uncertain;
    case 'bad':
      return StatusCodes.BadNoCommunication;
  }
}

/** Kết quả broker.write → StatusCode ghi (M4 §7.4). */
export function writeFailureToStatusCode(code: WriteFail): StatusCode {
  switch (code) {
    case 'DENIED':
    case 'UNSUPPORTED':
      return StatusCodes.BadNotWritable;
    case 'TYPE':
      return StatusCodes.BadTypeMismatch;
    case 'RANGE':
      return StatusCodes.BadOutOfRange;
    case 'NOT_FOUND':
      return StatusCodes.BadNodeIdUnknown;
  }
}

/**
 * Ép giá trị client gửi về đúng kiểu tag trước khi broker.write (M4 §7.4:
 * "coerce theo DataType"). Trả về { ok: true, value } hoặc { ok: false,
 * code: 'TYPE' | 'RANGE' } để server dịch sang StatusCode. Bool chỉ nhận
 * boolean; số nhận number (NaN → TYPE; ngoài khoảng → RANGE); String nhận
 * string; Time nhận số nguyên ms ≥ 0.
 */
export type CoerceResult =
  | { ok: true; value: boolean | number | string }
  | { ok: false; code: 'TYPE' | 'RANGE' };

const INT_RANGES: Record<string, { min: number; max: number }> = {
  Byte: { min: 0, max: 255 },
  USInt: { min: 0, max: 255 },
  SInt: { min: -128, max: 127 },
  Word: { min: 0, max: 65535 },
  UInt: { min: 0, max: 65535 },
  Int: { min: -32768, max: 32767 },
  DWord: { min: 0, max: 4294967295 },
  UDInt: { min: 0, max: 4294967295 },
  DInt: { min: -2147483648, max: 2147483647 },
};

export function coerceWriteValue(type: TagDataType, value: unknown): CoerceResult {
  if (type === 'Bool') {
    return typeof value === 'boolean' ? { ok: true, value } : { ok: false, code: 'TYPE' };
  }
  if (type === 'String') {
    return typeof value === 'string' ? { ok: true, value } : { ok: false, code: 'TYPE' };
  }
  if (type === 'Real') {
    if (typeof value !== 'number' || Number.isNaN(value)) return { ok: false, code: 'TYPE' };
    return { ok: true, value: Math.fround(value) };
  }
  if (type === 'LReal') {
    if (typeof value !== 'number' || Number.isNaN(value)) return { ok: false, code: 'TYPE' };
    return { ok: true, value };
  }
  if (type === 'Time') {
    if (typeof value !== 'number' || !Number.isInteger(value)) return { ok: false, code: 'TYPE' };
    return value < 0 ? { ok: false, code: 'RANGE' } : { ok: true, value };
  }
  const range = INT_RANGES[type];
  if (range === undefined) return { ok: false, code: 'TYPE' };
  if (typeof value !== 'number' || !Number.isInteger(value)) return { ok: false, code: 'TYPE' };
  if (value < range.min || value > range.max) return { ok: false, code: 'RANGE' };
  // DWord/UDInt > 2^31: giữ nguyên số (broker/TagDB dùng >>> 0 ở biên ghi).
  return { ok: true, value };
}
