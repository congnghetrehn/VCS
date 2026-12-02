// Tương thích kiểu OPC UA phía client — @vcs/comms (M4 §8.2.2, P4.5).
// Thuần (không I/O): quy tắc "chuyển được không mất" + ép TagValue thành
// Variant theo DataType của node đích.

import { DataType, Variant } from 'node-opcua';
import type { TagValue } from '@vcs/schemas';

/** Khoảng giá trị số nguyên (BigInt — chính xác cả Int64/UInt64). */
const INT_RANGES: Partial<Record<DataType, { min: bigint; max: bigint }>> = {
  [DataType.SByte]: { min: -128n, max: 127n },
  [DataType.Byte]: { min: 0n, max: 255n },
  [DataType.Int16]: { min: -32768n, max: 32767n },
  [DataType.UInt16]: { min: 0n, max: 65535n },
  [DataType.Int32]: { min: -2147483648n, max: 2147483647n },
  [DataType.UInt32]: { min: 0n, max: 4294967295n },
  [DataType.Int64]: { min: -9223372036854775808n, max: 9223372036854775807n },
  [DataType.UInt64]: { min: 0n, max: 18446744073709551615n },
};

/** Tên DataType OPC UA → enum (cho `dataType?` trong file mapping). */
const DATA_TYPE_NAMES: Record<string, DataType> = {
  Boolean: DataType.Boolean,
  Byte: DataType.Byte,
  SByte: DataType.SByte,
  UInt16: DataType.UInt16,
  Int16: DataType.Int16,
  UInt32: DataType.UInt32,
  Int32: DataType.Int32,
  UInt64: DataType.UInt64,
  Int64: DataType.Int64,
  Float: DataType.Float,
  Double: DataType.Double,
  String: DataType.String,
};

export function opcuaDataTypeFromName(name: string): DataType | undefined {
  return DATA_TYPE_NAMES[name];
}

/** Tên hiển thị của DataType (cho thông báo lỗi). */
export function opcuaDataTypeName(dataType: DataType): string {
  for (const [name, dt] of Object.entries(DATA_TYPE_NAMES)) {
    if (dt === dataType) return name;
  }
  return `DataType(${String(dataType)})`;
}

/** Các giá trị số của enum DataType (để kiểm tra tính hợp lệ). */
const KNOWN_DATA_TYPES = new Set(Object.values(DataType).filter((v): v is number => typeof v === 'number'));

/**
 * Attribute `DataType` của một node trả về NodeId của kiểu (vd chuỗi
 * "ns=0;i=1" = Boolean, số i chính là giá trị enum DataType) — dịch sang
 * enum DataType. Trả undefined khi không dịch được (kiểu lạ/không phải NodeId).
 */
export function opcuaDataTypeFromAttributeValue(value: unknown): DataType | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && KNOWN_DATA_TYPES.has(value)) {
    return value as DataType;
  }
  if (typeof value === 'string') {
    const m = /^ns=\d+;i=(\d+)$/.exec(value);
    if (m === null) return undefined;
    const n = Number(m[1]);
    return KNOWN_DATA_TYPES.has(n) ? (n as DataType) : undefined;
  }
  if (typeof value === 'object' && value !== null) {
    const v = (value as { value?: unknown }).value;
    if (typeof v === 'number' && Number.isInteger(v) && KNOWN_DATA_TYPES.has(v)) {
      return v as DataType;
    }
  }
  return undefined;
}

/**
 * Chuyển đổi không mất dữ liệu từ kiểu `from` sang kiểu `to` (M4 §8.2.2).
 * Số nguyên: khoảng `from` phải nằm trong khoảng `to`. Float↔Double: spec
 * nói rõ "ok" cả hai chiều (Double→Float làm tròn, chấp nhận theo spec).
 * Bool/String: chỉ cùng kiểu. Số nguyên ↔ số thực: không (mất chính xác).
 */
export function isLosslessOpcuaConversion(from: DataType, to: DataType): boolean {
  if (from === to) return true;
  if (
    (from === DataType.Float && to === DataType.Double) ||
    (from === DataType.Double && to === DataType.Float)
  ) {
    return true;
  }
  const a = INT_RANGES[from];
  const b = INT_RANGES[to];
  if (a === undefined || b === undefined) return false;
  return a.min >= b.min && a.max <= b.max;
}

export type VariantResult = { ok: true; variant: Variant } | { ok: false; reason: string };

/**
 * Ép TagValue thành Variant theo DataType của node đích (M4 §8.2.2: "ghi
 * chọn kiểu Variant theo DataType của node", không theo kiểu tag). Real →
 * Float dùng Math.fround (như server, §7.2). Int64/UInt64 chỉ nhận số
 * nguyên an toàn của JS (ngoài safe integer → lỗi, không đoán).
 */
export function tagValueToVariant(value: TagValue, dataType: DataType): VariantResult {
  const name = opcuaDataTypeName(dataType);
  if (dataType === DataType.Boolean) {
    return typeof value === 'boolean'
      ? { ok: true, variant: new Variant({ dataType, value }) }
      : { ok: false, reason: `cần boolean cho node ${name}, nhận ${typeof value}` };
  }
  if (dataType === DataType.String) {
    return typeof value === 'string'
      ? { ok: true, variant: new Variant({ dataType, value }) }
      : { ok: false, reason: `cần string cho node ${name}, nhận ${typeof value}` };
  }
  if (dataType === DataType.Float) {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return { ok: false, reason: `cần số cho node ${name}, nhận ${typeof value}` };
    }
    return { ok: true, variant: new Variant({ dataType, value: Math.fround(value) }) };
  }
  if (dataType === DataType.Double) {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return { ok: false, reason: `cần số cho node ${name}, nhận ${typeof value}` };
    }
    return { ok: true, variant: new Variant({ dataType, value }) };
  }
  const range = INT_RANGES[dataType];
  if (range === undefined) {
    return { ok: false, reason: `DataType ${name} không hỗ trợ ghi` };
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return { ok: false, reason: `cần số nguyên cho node ${name}, nhận ${String(value)}` };
  }
  if (!Number.isSafeInteger(value)) {
    return { ok: false, reason: `giá trị ${String(value)} ngoài safe integer của JS — không ghi node ${name}` };
  }
  const v = BigInt(value);
  if (v < range.min || v > range.max) {
    return { ok: false, reason: `giá trị ${String(value)} ngoài khoảng của node ${name}` };
  }
  return { ok: true, variant: new Variant({ dataType, value }) };
}
