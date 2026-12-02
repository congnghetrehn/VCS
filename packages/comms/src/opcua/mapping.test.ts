// Test ánh xạ OPC UA — @vcs/comms (M4 §7.2, §7.4).
// Golden tính tay theo bảng spec: 14 kiểu tag → DataType; quality → StatusCode;
// broker.write code → StatusCode; coerce theo khoảng kiểu.
import { describe, expect, it } from 'vitest';
import { DataType, StatusCodes } from 'node-opcua';
import {
  coerceWriteValue,
  opcuaDataType,
  opcuaMappingToCsv,
  qualityToStatusCode,
  writeFailureToStatusCode,
} from './mapping.js';

describe('opcuaDataType (§7.2)', () => {
  it('đủ 14 kiểu tag', () => {
    expect(opcuaDataType('Bool')).toBe(DataType.Boolean);
    expect(opcuaDataType('Byte')).toBe(DataType.Byte);
    expect(opcuaDataType('SInt')).toBe(DataType.SByte);
    expect(opcuaDataType('USInt')).toBe(DataType.Byte);
    expect(opcuaDataType('Word')).toBe(DataType.UInt16);
    expect(opcuaDataType('UInt')).toBe(DataType.UInt16);
    expect(opcuaDataType('Int')).toBe(DataType.Int16);
    expect(opcuaDataType('DWord')).toBe(DataType.UInt32);
    expect(opcuaDataType('UDInt')).toBe(DataType.UInt32);
    expect(opcuaDataType('DInt')).toBe(DataType.Int32);
    expect(opcuaDataType('Time')).toBe(DataType.Int32);
    expect(opcuaDataType('Real')).toBe(DataType.Float);
    expect(opcuaDataType('LReal')).toBe(DataType.Double);
    expect(opcuaDataType('String')).toBe(DataType.String);
  });
});

describe('qualityToStatusCode (§7.2)', () => {
  it('good → Good; uncertain → Uncertain; bad → BadNoCommunication', () => {
    expect(qualityToStatusCode('good')).toBe(StatusCodes.Good);
    expect(qualityToStatusCode('uncertain')).toBe(StatusCodes.Uncertain);
    expect(qualityToStatusCode('bad')).toBe(StatusCodes.BadNoCommunication);
  });
});

describe('writeFailureToStatusCode (§7.4)', () => {
  it('DENIED/UNSUPPORTED → BadNotWritable; TYPE → BadTypeMismatch; RANGE → BadOutOfRange; NOT_FOUND → BadNodeIdUnknown', () => {
    expect(writeFailureToStatusCode('DENIED')).toBe(StatusCodes.BadNotWritable);
    expect(writeFailureToStatusCode('UNSUPPORTED')).toBe(StatusCodes.BadNotWritable);
    expect(writeFailureToStatusCode('TYPE')).toBe(StatusCodes.BadTypeMismatch);
    expect(writeFailureToStatusCode('RANGE')).toBe(StatusCodes.BadOutOfRange);
    expect(writeFailureToStatusCode('NOT_FOUND')).toBe(StatusCodes.BadNodeIdUnknown);
  });
});

describe('coerceWriteValue (§7.4)', () => {
  it('Bool chỉ nhận boolean', () => {
    expect(coerceWriteValue('Bool', true)).toEqual({ ok: true, value: true });
    expect(coerceWriteValue('Bool', false)).toEqual({ ok: true, value: false });
    expect(coerceWriteValue('Bool', 1)).toEqual({ ok: false, code: 'TYPE' });
    expect(coerceWriteValue('Bool', 'true')).toEqual({ ok: false, code: 'TYPE' });
  });

  it('Int: đúng khoảng ok; ngoài khoảng RANGE; không nguyên TYPE', () => {
    expect(coerceWriteValue('Int', 5)).toEqual({ ok: true, value: 5 });
    expect(coerceWriteValue('Int', -32768)).toEqual({ ok: true, value: -32768 });
    expect(coerceWriteValue('Int', 32767)).toEqual({ ok: true, value: 32767 });
    expect(coerceWriteValue('Int', 32768)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('Int', -32769)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('Int', 1.5)).toEqual({ ok: false, code: 'TYPE' });
    expect(coerceWriteValue('Int', Number.NaN)).toEqual({ ok: false, code: 'TYPE' });
  });

  it('Byte/USInt 0..255; DWord/UDInt tới 4294967295', () => {
    expect(coerceWriteValue('Byte', 255)).toEqual({ ok: true, value: 255 });
    expect(coerceWriteValue('Byte', 256)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('USInt', -1)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('DWord', 4294967295)).toEqual({ ok: true, value: 4294967295 });
    expect(coerceWriteValue('UDInt', 4294967296)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('SInt', -128)).toEqual({ ok: true, value: -128 });
    expect(coerceWriteValue('SInt', 128)).toEqual({ ok: false, code: 'RANGE' });
  });

  it('Real ép Math.fround; LReal giữ nguyên; NaN → TYPE', () => {
    expect(coerceWriteValue('Real', 0.1)).toEqual({ ok: true, value: Math.fround(0.1) });
    expect(coerceWriteValue('LReal', 0.1)).toEqual({ ok: true, value: 0.1 });
    expect(coerceWriteValue('Real', Number.NaN)).toEqual({ ok: false, code: 'TYPE' });
    expect(coerceWriteValue('Real', '1.5')).toEqual({ ok: false, code: 'TYPE' });
  });

  it('Time: số nguyên ms ≥ 0; âm → RANGE; không nguyên → TYPE', () => {
    expect(coerceWriteValue('Time', 0)).toEqual({ ok: true, value: 0 });
    expect(coerceWriteValue('Time', 1500)).toEqual({ ok: true, value: 1500 });
    expect(coerceWriteValue('Time', -1)).toEqual({ ok: false, code: 'RANGE' });
    expect(coerceWriteValue('Time', 1.5)).toEqual({ ok: false, code: 'TYPE' });
  });

  it('String chỉ nhận string', () => {
    expect(coerceWriteValue('String', 'abc')).toEqual({ ok: true, value: 'abc' });
    expect(coerceWriteValue('String', 42)).toEqual({ ok: false, code: 'TYPE' });
  });
});

describe('opcuaMappingToCsv (P4.6)', () => {
  it('header + 1 hàng, LF, quote khi có dấu phẩy', () => {
    const csv = opcuaMappingToCsv([
      { nodeId: 'ns=3;s="DB_Motor"."RUN_CMD"', browsePath: 'PLC1/Outputs/DB_Motor/RUN_CMD', tag: 'DB_Motor.RUN_CMD', dataType: 'Boolean', access: 'readwrite', controller: 'PLC1' },
      { nodeId: 'ns=3;s="A,B"', browsePath: 'PLC1/Inputs/A,B', tag: 'A,B', dataType: 'Boolean', access: 'read', controller: 'PLC1' },
    ]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('nodeId,browsePath,tag,dataType,access,controller');
    // nodeId chứa dấu " → phải quote + nhân đôi dấu ".
    expect(lines[1]).toBe('"ns=3;s=""DB_Motor"".""RUN_CMD""",PLC1/Outputs/DB_Motor/RUN_CMD,DB_Motor.RUN_CMD,Boolean,readwrite,PLC1');
    expect(lines[2]).toBe('"ns=3;s=""A,B""","PLC1/Inputs/A,B","A,B",Boolean,read,PLC1');
    expect(csv).not.toContain('\r');
  });
});
