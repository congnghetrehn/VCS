// Test chuẩn hóa nhất quán A/B/C (P6.1.3 commit 1): khóa Q1, địa chỉ
// dự phòng C, kiểu độ rộng/dấu, alias đơn vị tường minh, Jaccard bỏ dấu.
// Kỳ vọng tính tay theo Q1–Q3 chốt A 2026-12-20, không sinh từ code.
import { describe, expect, it } from 'vitest';
import {
  descriptionSimilarity,
  formatConsistencyAddress,
  normalizeConsistencyKey,
  normalizeConsistencyType,
  normalizeConsistencyUnit,
  parseConsistencyAddress,
} from './consistency.js';

describe('normalizeConsistencyKey (Q1)', () => {
  it('trim + gộp khoảng trắng + không phân biệt hoa/thường', () => {
    expect(normalizeConsistencyKey('  TT01 ')).toBe('tt01');
    expect(normalizeConsistencyKey('TT  01')).toBe('tt 01');
    expect(normalizeConsistencyKey('TT\t01')).toBe(normalizeConsistencyKey('tt 01'));
  });
  it('giữ gạch dưới/chấm phân biệt (không gộp TT_01 với TT.01/TT01)', () => {
    expect(normalizeConsistencyKey('TT_01')).not.toBe(normalizeConsistencyKey('TT.01'));
    expect(normalizeConsistencyKey('TT_01')).not.toBe(normalizeConsistencyKey('TT01'));
    expect(normalizeConsistencyKey('DB1.Val')).toBe('db1.val');
  });
});

describe('parseConsistencyAddress (dự phòng chuỗi C)', () => {
  it('IW64 ≡ %IW64 (Q: chuẩn hóa chuỗi C)', () => {
    expect(parseConsistencyAddress('IW64')).toEqual(parseConsistencyAddress('%IW64'));
    expect(parseConsistencyAddress('%IW64')).toEqual({
      kind: 'abs', area: 'I', byte: 64, width: 16,
    });
  });
  it('bit/byte/dword/lreal + DB', () => {
    expect(parseConsistencyAddress('%I0.0')).toEqual({
      kind: 'abs', area: 'I', byte: 0, bit: 0, width: 1,
    });
    expect(parseConsistencyAddress('QB2')).toEqual({
      kind: 'abs', area: 'Q', byte: 2, width: 8,
    });
    expect(parseConsistencyAddress('%MD20')).toEqual({
      kind: 'abs', area: 'M', byte: 20, width: 32,
    });
    expect(parseConsistencyAddress('%ML8')).toEqual({
      kind: 'abs', area: 'M', byte: 8, width: 64,
    });
    expect(parseConsistencyAddress('DB1.DBW0')).toEqual({
      kind: 'abs', area: 'DB1', byte: 0, width: 16,
    });
    expect(parseConsistencyAddress('db2.dbx3.5')).toEqual({
      kind: 'abs', area: 'DB2', byte: 3, bit: 5, width: 1,
    });
    expect(parseConsistencyAddress('DB1.DBL8')).toEqual({
      kind: 'abs', area: 'DB1', byte: 8, width: 64,
    });
  });
  it('sym: giữ symbolic, địa chỉ lạ → unknown (⚠, không đoán)', () => {
    expect(parseConsistencyAddress('sym:"DB_Motor"."Speed"')).toEqual({
      kind: 'sym', path: '"DB_Motor"."Speed"',
    });
    expect(parseConsistencyAddress('Node=5').kind).toBe('unknown');
    expect(parseConsistencyAddress('%I0.8').kind).toBe('unknown'); // bit > 7
    expect(parseConsistencyAddress('%IW64.1').kind).toBe('unknown'); // word có bit
    expect(parseConsistencyAddress('').kind).toBe('unknown');
    expect(parseConsistencyAddress('sym:').kind).toBe('unknown');
  });
  it('format round-trip dạng chuẩn', () => {
    for (const raw of ['%IW64', '%I0.0', '%QB2', 'DB1.DBW0', 'DB2.DBX3.5', 'sym:"DB"."V"']) {
      expect(formatConsistencyAddress(parseConsistencyAddress(raw))).toBe(raw);
    }
    expect(formatConsistencyAddress(parseConsistencyAddress('IW64'))).toBe('%IW64');
  });
});

describe('normalizeConsistencyType (độ rộng/dấu)', () => {
  it('Int 16 có dấu, Word 16 không dấu (cặp ⚠ W001)', () => {
    expect(normalizeConsistencyType('Int')).toEqual({
      canonical: 'Int', width: 16, kind: 'signed', known: true,
    });
    expect(normalizeConsistencyType('word')).toEqual({
      canonical: 'Word', width: 16, kind: 'unsigned', known: true,
    });
  });
  it('alias C tường minh: int16/float/boolean/uint32', () => {
    expect(normalizeConsistencyType('int16').canonical).toBe('Int');
    expect(normalizeConsistencyType('FLOAT').canonical).toBe('Real');
    expect(normalizeConsistencyType('boolean').canonical).toBe('Bool');
    expect(normalizeConsistencyType('uint32').canonical).toBe('UDInt');
    expect(normalizeConsistencyType('double').width).toBe(64);
  });
  it('kiểu lạ → known:false (⚠ W005)', () => {
    expect(normalizeConsistencyType('WString')).toEqual({ known: false });
    expect(normalizeConsistencyType('').known).toBe(false);
  });
});

describe('normalizeConsistencyUnit (alias tường minh, không quy đổi)', () => {
  it('degC→°C, m3/h→m³/h', () => {
    expect(normalizeConsistencyUnit('degC')).toBe('°C');
    expect(normalizeConsistencyUnit(' m3/h ')).toBe('m³/h');
    expect(normalizeConsistencyUnit('°C')).toBe('°C');
  });
  it('kPa ≠ bar (không quy đổi vật lý)', () => {
    expect(normalizeConsistencyUnit('kPa')).toBe('kPa');
    expect(normalizeConsistencyUnit('bar')).toBe('bar');
    expect(normalizeConsistencyUnit('kPa')).not.toBe(normalizeConsistencyUnit('bar'));
  });
  it('đơn vị lạ giữ nguyên', () => {
    expect(normalizeConsistencyUnit('Nm3/h')).toBe('Nm3/h');
  });
});

describe('descriptionSimilarity (Jaccard sau bỏ dấu, Q2)', () => {
  it('bỏ dấu tiếng Việt: "Nhiệt độ lò" ≡ "nhiet do lo" → 1', () => {
    expect(descriptionSimilarity('Nhiệt độ lò nung', 'nhiet do lo nung')).toBe(1);
  });
  it('tính tay: {a,b,c} với {b,c,d} → 2/4 = 0,5 (không < 0,5)', () => {
    expect(descriptionSimilarity('a b c', 'b c d')).toBe(0.5);
  });
  it('tính tay: {nhiet,do,lo} với {ap,suat,lo} → 1/5 = 0,2 (< 0,5)', () => {
    expect(descriptionSimilarity('Nhiệt độ lò', 'Áp suất lò')).toBeCloseTo(0.2);
  });
  it('rỗng: cả hai rỗng → 1, một rỗng → 0', () => {
    expect(descriptionSimilarity('', '')).toBe(1);
    expect(descriptionSimilarity('abc', '')).toBe(0);
  });
});
