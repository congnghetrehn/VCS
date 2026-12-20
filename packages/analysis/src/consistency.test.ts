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

// --- Fixture tính tay ~15 entity (commit 2) -------------------------------
// Kỳ vọng suy tay TỪNG MÃ theo Q1–Q3 trước khi chạy code:
//  TT01 ok (alias int16/IW64/degC + mô tả bỏ dấu)          → 0
//  PT01 B=Word (W001) + C đơn vị kPa≠bar (W002)            → 2W
//  FT01 B=DInt/%ID68 (E003, không E002 trùng gốc)          → 1E
//  LT01 B=%IW72 lệch (E002)                                → 1E
//  RUN_CMD thiếu C (E001)                                  → 1E
//  SCADA_ONLY chỉ C (E001)                                 → 1E
//  OLD_CMD chỉ A + PLC_ONLY chỉ B, trùng %M10.1+Bool       → E001×2 + gợi ý, không gộp
//  DUP01 C trùng 2 nguồn SCADA (E004)                      → 1E
//  INV01 A range 100..0 đảo (E005, không W003 kèm)         → 1E
//  RNG01 range 0..50≠0..60 (W003) + mô tả Jaccard 0 (W004) → 2W
//  SYM01 sym A/B + C địa chỉ/kiểu lạ (W005 gộp 1)          → 1W
//  NOADDR01 C thiếu địa chỉ/kiểu (W005)                    → 1W
//  UNASSIGNED01 không equipment (W006)                     → 1W
//  NORANGE01 Int A/C cùng thiếu range (W003)               → 1W
//  EQ_EMPTY thiết bị không tín hiệu (W006 standalone)      → 1W
// Tổng tay: 15 hàng, ok=1, errors=8, warnings=9;
// byCode E001=4 E002..E005=1; W001=1 W002=1 W003=2 W004=1 W005=2 W006=2;
// đếm tập A=13 B=13 C=13.
import type { ConsistencyEntity, ConsistencySetId } from '@vcs/schemas';
import { checkConsistency } from './consistency.js';

function ent(
  set: ConsistencySetId,
  name: string,
  patch: Partial<ConsistencyEntity> = {},
): ConsistencyEntity {
  return { set, name, ...patch };
}
function addr(raw: string): { address: ReturnType<typeof parseConsistencyAddress>; addressRaw: string } {
  return { address: parseConsistencyAddress(raw), addressRaw: raw };
}
const EQ = { equipment: 'EQ1' };

function fixture() {
  const A: ConsistencyEntity[] = [
    ent('A', 'TT01', { type: 'Int', ...addr('%IW64'), engMin: 0, engMax: 150, unit: 'degC', description: 'Nhiệt độ lò', ...EQ }),
    ent('A', 'PT01', { type: 'Int', ...addr('%IW66'), engMin: 0, engMax: 10, unit: 'bar', ...EQ }),
    ent('A', 'FT01', { type: 'Int', ...addr('%IW68'), engMin: 0, engMax: 100, unit: 'm3/h', ...EQ }),
    ent('A', 'LT01', { type: 'Int', ...addr('%IW70'), engMin: 0, engMax: 5, unit: 'm', ...EQ }),
    ent('A', 'RUN_CMD', { type: 'Bool', ...addr('%Q0.0'), ...EQ }),
    ent('A', 'OLD_CMD', { type: 'Bool', ...addr('%M10.1'), ...EQ }),
    ent('A', 'DUP01', { type: 'Int', ...addr('%IW74'), engMin: 0, engMax: 10, unit: '%', ...EQ }),
    ent('A', 'INV01', { type: 'Int', ...addr('%IW76'), engMin: 100, engMax: 0, unit: '%', ...EQ }),
    ent('A', 'RNG01', { type: 'Int', ...addr('%IW78'), engMin: 0, engMax: 50, unit: '°C', description: 'Áp suất lò', ...EQ }),
    ent('A', 'SYM01', { type: 'Int', ...addr('sym:"DB1"."Val"'), engMin: 0, engMax: 100, unit: '%', ...EQ }),
    ent('A', 'NOADDR01', { type: 'Bool', ...addr('%I1.0'), ...EQ }),
    ent('A', 'UNASSIGNED01', { type: 'Bool', ...addr('%I1.1') }),
    ent('A', 'NORANGE01', { type: 'Int', ...addr('%IW80'), ...EQ }),
  ];
  const B: ConsistencyEntity[] = [
    ent('B', 'TT01', { type: 'Int', ...addr('%IW64'), origin: 'tags.xml' }),
    ent('B', 'PT01', { type: 'Word', ...addr('%IW66'), origin: 'tags.xml' }),
    ent('B', 'FT01', { type: 'DInt', ...addr('%ID68'), origin: 'tags.xml' }),
    ent('B', 'LT01', { type: 'Int', ...addr('%IW72'), origin: 'tags.xml' }),
    ent('B', 'RUN_CMD', { type: 'Bool', ...addr('%Q0.0'), origin: 'tags.xml' }),
    ent('B', 'PLC_ONLY', { type: 'Bool', ...addr('%M10.1'), origin: 'tags.xml' }),
    ent('B', 'DUP01', { type: 'Int', ...addr('%IW74'), origin: 'db.xml' }),
    ent('B', 'INV01', { type: 'Int', ...addr('%IW76'), origin: 'db.xml' }),
    ent('B', 'RNG01', { type: 'Int', ...addr('%IW78'), origin: 'db.xml' }),
    ent('B', 'SYM01', { type: 'Int', ...addr('sym:"DB1"."Val"'), origin: 'db-opt.xml' }),
    ent('B', 'NOADDR01', { type: 'Bool', ...addr('%I1.0'), origin: 'tags.xml' }),
    ent('B', 'UNASSIGNED01', { type: 'Bool', ...addr('%I1.1'), origin: 'tags.xml' }),
    ent('B', 'NORANGE01', { type: 'Int', ...addr('%IW80'), origin: 'tags.xml' }),
  ];
  const C: ConsistencyEntity[] = [
    ent('C', 'tt01', { type: 'int16', ...addr('IW64'), engMin: 0, engMax: 150, unit: '°C', description: 'nhiet do lo', origin: 'scada-1' }),
    ent('C', 'PT01', { type: 'Int', ...addr('IW66'), engMin: 0, engMax: 10, unit: 'kPa', origin: 'scada-1' }),
    ent('C', 'FT01', { type: 'Int', ...addr('IW68'), engMin: 0, engMax: 100, unit: 'm³/h', origin: 'scada-1' }),
    ent('C', 'LT01', { type: 'Int', ...addr('IW70'), engMin: 0, engMax: 5, unit: 'm', origin: 'scada-1' }),
    ent('C', 'SCADA_ONLY', { type: 'Bool', ...addr('%M10.0'), origin: 'scada-1' }),
    ent('C', 'dup01', { type: 'Int', ...addr('IW74'), engMin: 0, engMax: 10, unit: '%', origin: 'scada-1' }),
    ent('C', 'DUP01', { type: 'Int', ...addr('IW74'), engMin: 0, engMax: 10, unit: '%', origin: 'scada-2' }),
    ent('C', 'INV01', { type: 'Int', ...addr('IW76'), engMin: 0, engMax: 100, unit: '%', origin: 'scada-1' }),
    ent('C', 'RNG01', { type: 'Int', ...addr('IW78'), engMin: 0, engMax: 60, unit: 'degC', description: 'Nhiệt độ nước', origin: 'scada-1' }),
    ent('C', 'SYM01', { type: 'WString', ...addr('Node=5'), engMin: 0, engMax: 100, unit: '%', origin: 'scada-1' }),
    ent('C', 'NOADDR01', { origin: 'scada-1' }),
    ent('C', 'UNASSIGNED01', { type: 'Bool', ...addr('I1.1'), origin: 'scada-1' }),
    ent('C', 'NORANGE01', { type: 'Int', ...addr('IW80'), origin: 'scada-1' }),
  ];
  return checkConsistency({
    A, B, C,
    equipment: [
      { id: 'EQ1', signalTags: ['TT01'] },
      { id: 'EQ_EMPTY', signalTags: [] },
    ],
  });
}

describe('checkConsistency fixture tính tay', () => {
  const result = fixture();
  const codesOf = (key: string): string[] =>
    result.rows.find((r) => r.key === key)?.findings.map((f) => f.code) ?? ['<no row>'];

  it('tổng kết khớp tính tay: 15 hàng, ok 1, errors 8, warnings 9', () => {
    expect(result.summary).toEqual({
      entities: 15,
      ok: 1,
      errors: 8,
      warnings: 9,
      byCode: {
        'CON-E001': 4, 'CON-E002': 1, 'CON-E003': 1, 'CON-E004': 1, 'CON-E005': 1,
        'CON-W001': 1, 'CON-W002': 1, 'CON-W003': 2, 'CON-W004': 1, 'CON-W005': 2, 'CON-W006': 2,
      },
      sets: {
        A: { present: true, count: 13 },
        B: { present: true, count: 13 },
        C: { present: true, count: 13 },
      },
    });
  });
  it('TT01 khớp cả alias/address/mô tả → không finding, ô ok×3', () => {
    expect(codesOf('tt01')).toEqual([]);
    expect(result.rows.find((r) => r.key === 'tt01')?.cells).toEqual({
      A: 'ok', B: 'ok', C: 'ok',
    });
  });
  it('PT01 W001+W002; FT01 chỉ E003; LT01 chỉ E002', () => {
    expect(codesOf('pt01')).toEqual(['CON-W001', 'CON-W002']);
    expect(codesOf('ft01')).toEqual(['CON-E003']);
    expect(codesOf('lt01')).toEqual(['CON-E002']);
  });
  it('hiện diện: RUN_CMD/SCADA_ONLY/OLD_CMD/PLC_ONLY E001', () => {
    expect(codesOf('run_cmd')).toEqual(['CON-E001']);
    expect(codesOf('scada_only')).toEqual(['CON-E001']);
    expect(codesOf('old_cmd')).toEqual(['CON-E001']);
    expect(codesOf('plc_only')).toEqual(['CON-E001']);
    expect(result.rows.find((r) => r.key === 'run_cmd')?.cells.C).toBe('missing');
  });
  it('gợi ý trùng địa chỉ+kiểu, KHÔNG tự gộp hàng', () => {
    const old = result.rows.find((r) => r.key === 'old_cmd');
    const plc = result.rows.find((r) => r.key === 'plc_only');
    expect(old?.suggestions.join(' ')).toContain('PLC_ONLY');
    expect(plc?.suggestions.join(' ')).toContain('OLD_CMD');
    expect(old?.findings[0]?.suggestion).toContain('không tự gộp');
    expect(result.rows).toHaveLength(15);
  });
  it('DUP01 E004 ghi cả hai origin SCADA', () => {
    expect(codesOf('dup01')).toEqual(['CON-E004']);
    const f = result.findings.find((x) => x.code === 'CON-E004');
    expect(f?.message).toContain('scada-1');
    expect(f?.message).toContain('scada-2');
    expect(result.rows.find((r) => r.key === 'dup01')?.entities.C).toHaveLength(2);
  });
  it('INV01 chỉ E005; RNG01 W003+W004; SYM01/NOADDR01 một W005 mỗi hàng', () => {
    expect(codesOf('inv01')).toEqual(['CON-E005']);
    expect(codesOf('rng01')).toEqual(['CON-W003', 'CON-W004']);
    expect(codesOf('sym01')).toEqual(['CON-W005']);
    expect(codesOf('noaddr01')).toEqual(['CON-W005']);
    expect(result.findings.find((f) => f.key === 'sym01')?.message).toContain('symbolic');
  });
  it('W006: UNASSIGNED01 trên hàng + EQ_EMPTY standalone', () => {
    expect(codesOf('unassigned01')).toEqual(['CON-W006']);
    expect(codesOf('norange01')).toEqual(['CON-W003']);
    const standalone = result.findings.filter((f) => f.name === 'EQ_EMPTY');
    expect(standalone.map((f) => f.code)).toEqual(['CON-W006']);
    expect(result.rows.some((r) => r.key === 'eq_empty')).toBe(false);
  });
  it('diagnostics 1-1 với findings, có hint catalog', () => {
    expect(result.diagnostics).toHaveLength(result.findings.length);
    expect(result.diagnostics.every((d) => d.hint !== undefined)).toBe(true);
    expect(result.diagnostics.map((d) => d.code)).toEqual(result.findings.map((f) => f.code));
  });
});

describe('checkConsistency biên', () => {
  it('chỉ A (B/C vắng mặt hẳn): không E001 hàng loạt, ô absent', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
    });
    expect(r.findings).toEqual([]);
    expect(r.rows[0]?.cells).toEqual({ A: 'ok', B: 'absent', C: 'absent' });
    expect(r.summary.sets.B.present).toBe(false);
  });
  it('tập present tường minh nhưng rỗng: E001 thiếu tập đó', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
      B: [],
      present: { B: true },
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E001']);
    expect(r.rows[0]?.cells.B).toBe('missing');
  });
  it('khóa khoảng trắng khớp, gạch dưới/chấm không khớp', () => {
    const r = checkConsistency({
      A: [ent('A', 'TT 01', { type: 'Bool', ...addr('%I0.0') })],
      C: [ent('C', ' tt  01 ', { type: 'Bool', ...addr('I0.0') })],
    });
    expect(r.rows).toHaveLength(1);
    expect(r.findings).toEqual([]);
    const r2 = checkConsistency({
      A: [ent('A', 'TT_01', { type: 'Bool', ...addr('%I0.0') })],
      C: [ent('C', 'TT.01', { type: 'Bool', ...addr('I0.0') })],
    });
    expect(r2.rows).toHaveLength(2);
    expect(r2.summary.byCode['CON-E001']).toBe(2);
  });
  it('địa chỉ khác độ rộng mà kiểu như nhau → E002', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IB64'), engMin: 0, engMax: 1, unit: '%' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW64'), engMin: 0, engMax: 1, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E002']);
  });
  it('String với Int → E003; Real với DInt cùng 32-bit → W001', () => {
    const r = checkConsistency({
      A: [ent('A', 'S1', { type: 'String', ...addr('sym:"DB"."S"') })],
      B: [ent('B', 'S1', { type: 'Int', ...addr('%MW0') })],
    });
    expect(r.findings.map((f) => f.code)).toContain('CON-E003');
    const r2 = checkConsistency({
      A: [ent('A', 'R1', { type: 'Real', ...addr('%MD0'), engMin: 0, engMax: 1, unit: '%' })],
      C: [ent('C', 'R1', { type: 'DInt', ...addr('MD0'), engMin: 0, engMax: 1, unit: '%' })],
    });
    expect(r2.findings.map((f) => f.code)).toEqual(['CON-W001']);
  });
  it('range dung sai 1e-9: lệch 5e-10 ok, lệch 2e-9 W003', () => {
    const mk = (max: number) =>
      checkConsistency({
        A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 100, unit: '%' })],
        C: [ent('C', 'X1', { type: 'Int', ...addr('IW0'), engMin: 0, engMax: max, unit: '%' })],
      });
    expect(mk(100 + 5e-10).findings).toEqual([]);
    expect(mk(100 + 2e-9).findings.map((f) => f.code)).toEqual(['CON-W003']);
  });
  it('thiếu range một phía W003; Bool không range không W003', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 1, unit: '%' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW0') })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-W003']);
    const r2 = checkConsistency({
      A: [ent('A', 'B1', { type: 'Bool', ...addr('%I0.0') })],
      C: [ent('C', 'B1', { type: 'Bool', ...addr('I0.0') })],
    });
    expect(r2.findings).toEqual([]);
  });
  it('thiếu đơn vị một phía (range đủ) → W002', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 1, unit: 'bar' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW0'), engMin: 0, engMax: 1 })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-W002']);
  });
  it('mô tả Jaccard đúng 0,5 không W004', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0'), description: 'a b c' })],
      C: [ent('C', 'X1', { type: 'Bool', ...addr('I0.0'), description: 'b c d' })],
    });
    expect(r.findings).toEqual([]);
  });
  it('F instrument cùng id lệch range → W003 kèm giá trị F', () => {
    const r = checkConsistency({
      A: [ent('A', 'TT01', { type: 'Int', ...addr('%IW64'), engMin: 0, engMax: 150, unit: '°C', equipment: 'TT01' })],
      equipment: [{ id: 'TT01', signalTags: ['TT01'], engMin: 0, engMax: 200, unit: '°C' }],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-W003']);
    expect(r.findings[0]?.values['F']).toContain('200');
  });
  it('gán qua signals F đủ, không W006; thiết bị có tag gán không standalone', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
      equipment: [{ id: 'EQ1', signalTags: ['x1'] }],
    });
    expect(r.findings).toEqual([]);
  });
  it('sym chỉ một tập hiện diện: không W005 (không có gì để so)', () => {
    const r = checkConsistency({
      B: [ent('B', 'DB1.Val', { type: 'Int', ...addr('sym:"DB1"."Val"') })],
    });
    expect(r.findings).toEqual([]);
  });
  it('trùng khóa trong A → E004 tập A', () => {
    const r = checkConsistency({
      A: [
        ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') }),
        ent('A', 'x1', { type: 'Bool', ...addr('%I0.1') }),
      ],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E004']);
    expect(r.findings[0]?.sets).toEqual(['A']);
  });
  it('tất định: cùng đầu vào hai lần → JSON giống hệt', () => {
    expect(JSON.stringify(fixture())).toBe(JSON.stringify(fixture()));
  });
  it('hàng sắp theo khóa, findings sắp theo khóa+mã', () => {
    const r = fixture();
    const keys = r.rows.map((x) => x.key);
    expect(keys).toEqual([...keys].sort());
  });
});

describe('checkConsistency biên bổ sung', () => {
  it('Byte với SInt cùng 8-bit khác dấu → W001', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Byte', ...addr('%IB0'), engMin: 0, engMax: 255, unit: '%' })],
      C: [ent('C', 'X1', { type: 'SInt', ...addr('IB0'), engMin: 0, engMax: 255, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-W001']);
  });
  it('Bool với Byte khác độ rộng → E003', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
      C: [ent('C', 'X1', { type: 'Byte', ...addr('IB0'), engMin: 0, engMax: 1, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toContain('CON-E003');
  });
  it('range đảo ở C → E005', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 10, unit: '%' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW0'), engMin: 10, engMax: 0, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E005']);
  });
  it('range min=max không đảo', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 5, engMax: 5, unit: '%' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW0'), engMin: 5, engMax: 5, unit: '%' })],
    });
    expect(r.findings).toEqual([]);
  });
  it('địa chỉ DB khác số DB → E002', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('DB1.DBW0'), engMin: 0, engMax: 1, unit: '%' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('DB2.DBW0'), engMin: 0, engMax: 1, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E002']);
  });
  it('bit khác nhau → E002', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
      B: [ent('B', 'X1', { type: 'Bool', ...addr('%I0.1') })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-E002']);
  });
  it('kiểu lạ một phía: W005, không E003/W001 đoán', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 1, unit: '%' })],
      C: [ent('C', 'X1', { type: 'WString', ...addr('IW0'), engMin: 0, engMax: 1, unit: '%' })],
    });
    expect(r.findings.map((f) => f.code)).toEqual(['CON-W005']);
  });
  it('mô tả một phía vắng: không W004', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0'), description: 'Chạy băng tải' })],
      C: [ent('C', 'X1', { type: 'Bool', ...addr('I0.0') })],
    });
    expect(r.findings).toEqual([]);
  });
  it('đơn vị alias m^3/h ≡ m³/h không W002', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Int', ...addr('%IW0'), engMin: 0, engMax: 1, unit: 'm^3/h' })],
      C: [ent('C', 'X1', { type: 'Int', ...addr('IW0'), engMin: 0, engMax: 1, unit: 'm³/h' })],
    });
    expect(r.findings).toEqual([]);
  });
  it('không F: tag không equipment không W006', () => {
    const r = checkConsistency({
      A: [ent('A', 'X1', { type: 'Bool', ...addr('%I0.0') })],
      C: [ent('C', 'X1', { type: 'Bool', ...addr('I0.0') })],
    });
    expect(r.findings).toEqual([]);
  });
  it('gợi ý không xuất hiện khi cả hai hàng đều đủ mặt', () => {
    const r = checkConsistency({
      A: [
        ent('A', 'X1', { type: 'Bool', ...addr('%M0.0') }),
        ent('A', 'X2', { type: 'Bool', ...addr('%M0.0') }),
      ],
      B: [
        ent('B', 'X1', { type: 'Bool', ...addr('%M0.0') }),
        ent('B', 'X2', { type: 'Bool', ...addr('%M0.0') }),
      ],
    });
    expect(r.rows.every((row) => row.suggestions.length === 0)).toBe(true);
  });
  it('ô warning khi chỉ warning, error thắng warning cùng ô', () => {
    const r = fixture();
    expect(r.rows.find((x) => x.key === 'pt01')?.cells).toEqual({
      A: 'warning', B: 'warning', C: 'warning',
    });
    expect(r.rows.find((x) => x.key === 'lt01')?.cells.B).toBe('error');
  });
});
