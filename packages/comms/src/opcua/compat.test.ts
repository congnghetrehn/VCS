// Test tương thích kiểu + ép Variant phía client — @vcs/comms (M4 §8.2.2).
import { describe, expect, it } from 'vitest';
import { DataType } from 'node-opcua';
import { isLosslessOpcuaConversion, opcuaDataTypeFromAttributeValue, opcuaDataTypeFromName, opcuaDataTypeName, tagValueToVariant } from './compat.js';

describe('isLosslessOpcuaConversion', () => {
  it('cùng kiểu → true', () => {
    for (const dt of [DataType.Boolean, DataType.Byte, DataType.Int16, DataType.Int32, DataType.Float, DataType.String]) {
      expect(isLosslessOpcuaConversion(dt, dt)).toBe(true);
    }
  });

  it('nới rộng số nguyên → true (vd Int16→Int32, Byte→Int16, UInt16→Int32, UInt32→Int64)', () => {
    expect(isLosslessOpcuaConversion(DataType.Int16, DataType.Int32)).toBe(true);
    expect(isLosslessOpcuaConversion(DataType.Byte, DataType.Int16)).toBe(true);
    expect(isLosslessOpcuaConversion(DataType.UInt16, DataType.Int32)).toBe(true);
    expect(isLosslessOpcuaConversion(DataType.UInt32, DataType.Int64)).toBe(true);
    expect(isLosslessOpcuaConversion(DataType.SByte, DataType.Int64)).toBe(true);
  });

  it('thu hẹp số nguyên → false (vd Int32→Int16, Int16→SByte, UInt32→Int32)', () => {
    expect(isLosslessOpcuaConversion(DataType.Int32, DataType.Int16)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.Int16, DataType.SByte)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.UInt32, DataType.Int32)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.Int64, DataType.UInt64)).toBe(false);
  });

  it('Float↔Double → true cả hai chiều (theo spec §8.2.2)', () => {
    expect(isLosslessOpcuaConversion(DataType.Float, DataType.Double)).toBe(true);
    expect(isLosslessOpcuaConversion(DataType.Double, DataType.Float)).toBe(true);
  });

  it('số nguyên ↔ số thực → false; Bool/String chỉ cùng kiểu', () => {
    expect(isLosslessOpcuaConversion(DataType.Int32, DataType.Float)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.Float, DataType.Int32)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.Boolean, DataType.Byte)).toBe(false);
    expect(isLosslessOpcuaConversion(DataType.String, DataType.Byte)).toBe(false);
  });
});

describe('opcuaDataTypeFromName / opcuaDataTypeName', () => {
  it('tên hợp lệ → enum; tên lạ → undefined', () => {
    expect(opcuaDataTypeFromName('Boolean')).toBe(DataType.Boolean);
    expect(opcuaDataTypeFromName('Int32')).toBe(DataType.Int32);
    expect(opcuaDataTypeFromName('Double')).toBe(DataType.Double);
    expect(opcuaDataTypeFromName('int32')).toBeUndefined();
    expect(opcuaDataTypeFromName('Word')).toBeUndefined();
  });

  it('enum → tên', () => {
    expect(opcuaDataTypeName(DataType.Boolean)).toBe('Boolean');
    expect(opcuaDataTypeName(DataType.UInt32)).toBe('UInt32');
  });
});

describe('tagValueToVariant', () => {
  it('Bool/String/Double đúng kiểu → Variant đúng DataType', () => {
    const b = tagValueToVariant(true, DataType.Boolean);
    expect(b.ok).toBe(true);
    if (b.ok) expect(b.variant.dataType).toBe(DataType.Boolean);
    const s = tagValueToVariant('abc', DataType.String);
    expect(s.ok).toBe(true);
    const d = tagValueToVariant(1.5, DataType.Double);
    expect(d.ok).toBe(true);
    if (d.ok) expect(d.variant.value).toBe(1.5);
  });

  it('Real → Float dùng Math.fround', () => {
    const r = tagValueToVariant(0.1, DataType.Float);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.variant.dataType).toBe(DataType.Float);
      expect(r.variant.value).toBe(Math.fround(0.1));
    }
  });

  it('sai kiểu → lỗi (số cho Boolean, boolean cho Int16, NaN cho Float)', () => {
    expect(tagValueToVariant(1, DataType.Boolean).ok).toBe(false);
    expect(tagValueToVariant(true, DataType.Int16).ok).toBe(false);
    expect(tagValueToVariant(Number.NaN, DataType.Float).ok).toBe(false);
    expect(tagValueToVariant(1.5, DataType.Int16).ok).toBe(false);
  });

  it('ngoài khoảng → lỗi (Int16 nhận 40000; Byte nhận -1)', () => {
    expect(tagValueToVariant(40000, DataType.Int16).ok).toBe(false);
    expect(tagValueToVariant(-1, DataType.Byte).ok).toBe(false);
    expect(tagValueToVariant(255, DataType.Byte).ok).toBe(true);
    expect(tagValueToVariant(-32768, DataType.Int16).ok).toBe(true);
  });

  it('Int64/UInt64 ngoài safe integer → lỗi', () => {
    expect(tagValueToVariant(Number.MAX_SAFE_INTEGER + 1, DataType.Int64).ok).toBe(false);
    expect(tagValueToVariant(2 ** 53 - 1, DataType.Int64).ok).toBe(true);
  });
});

describe('opcuaDataTypeFromAttributeValue — dịch attribute DataType (NodeId) sang enum', () => {
  it('chuỗi "ns=0;i=1" → Boolean, "ns=0;i=6" → Int32', () => {
    expect(opcuaDataTypeFromAttributeValue('ns=0;i=1')).toBe(DataType.Boolean);
    expect(opcuaDataTypeFromAttributeValue('ns=0;i=6')).toBe(DataType.Int32);
    expect(opcuaDataTypeFromAttributeValue('ns=0;i=11')).toBe(DataType.Double);
  });

  it('số nguyên hợp lệ dùng trực tiếp; chuỗi lạ/số lạ/null → undefined', () => {
    expect(opcuaDataTypeFromAttributeValue(1)).toBe(DataType.Boolean);
    expect(opcuaDataTypeFromAttributeValue('ns=3;s="X"')).toBeUndefined();
    expect(opcuaDataTypeFromAttributeValue(99)).toBeUndefined();
    expect(opcuaDataTypeFromAttributeValue({ value: 6 })).toBe(DataType.Int32);
    expect(opcuaDataTypeFromAttributeValue(null)).toBeUndefined();
  });
});
