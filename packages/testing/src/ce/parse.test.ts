// Test parser C&E (M3 §7.2–§7.4, P3.5): header / cause-condition / cell-symbol-delay.
// Lưới test dựng tay từ dữ liệu nhỏ, kỳ vọng tính theo spec + plan §36
// (không sao chép số từ implementation).

import { describe, expect, it } from 'vitest';
import { ceProfileSchema, type CeProfile, type TagDef, type EquipmentInstance } from '@vcs/schemas';
import type { CellValue, RawGrid } from '@vcs/importers';
import { findVerb, parseCellText, parseCeMatrix, parseCondition } from './parse.js';

const TAGS: TagDef[] = [
  { name: 'PS01', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', equipment: 'PS01', role: 'di' },
  { name: 'CT01', type: 'Int', area: 'I', address: '%IW2', controller: 'PLC1', equipment: 'CT01', role: 'raw' },
  { name: 'TT01', type: 'Int', area: 'I', address: '%IW4', controller: 'PLC1', equipment: 'TT01', role: 'raw' },
];
const EQUIPMENT: EquipmentInstance[] = [
  { id: 'PS01', model: 'switch_di', signals: {} },
  { id: 'AF01', model: 'motor_vfd', signals: {} },
  { id: 'CR01', model: 'motor_dol', signals: {} },
  { id: 'BC01', model: 'conveyor_simple', signals: {} },
];
const CTX = { tags: TAGS, equipment: EQUIPMENT };

function makeGrid(rows: CellValue[][], merges: string[] = []): RawGrid {
  return {
    headers: [],
    rows,
    rowNumbers: rows.map((_, i) => i + 1),
    origin: { file: 'CE_matrix.xlsx', sheet: 'C&E' },
    meta: { merges },
  };
}

function baseProfile(overrides: Partial<CeProfile> = {}): CeProfile {
  return ceProfileSchema.parse({
    name: 'test',
    causeColumns: { id: 'No.', tag: 'Tag', description: 'Cause', condition: 'Condition', delay: null },
    effectHeaderRows: { equipment: 5, action: 6 },
    firstCauseRow: 7,
    firstEffectColumn: 'F',
    ...overrides,
  });
}

const EMPTY: CellValue[] = [null, null, null, null, null];
/** Lưới chuẩn: hàng 5 equipment, hàng 6 action + tên cột cause, hàng 7–8 cause. */
function standardGrid(): RawGrid {
  return makeGrid([
    ['C&E Matrix', null, null, null, null, null, null],
    [null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null],
    [...EMPTY, 'AF01', 'CR01'],
    ['No.', 'Tag', 'Cause', 'Condition', null, 'Stop', 'Stop'],
    [1, 'PS01', 'PS low', 'low', null, '●5', '●'],
    [2, 'CT01', 'CT high', '> 110%', null, '●10', null],
  ]);
}

function codesOf(result: ReturnType<typeof parseCeMatrix>): string[] {
  return result.diagnostics.map((d) => d.code);
}

describe('header effect', () => {
  it('header 2 hàng: verb stop, equipment AF01/CR01, confidence 1.0, mô tả "Stop AF01"', () => {
    const r = parseCeMatrix(standardGrid(), baseProfile(), CTX);
    expect(r.matrix?.effects).toEqual([
      expect.objectContaining({ id: 'E-01', verb: 'stop', equipmentId: 'AF01', description: 'Stop AF01', confidence: 1, reasons: ['header 2 hàng'] }),
      expect.objectContaining({ id: 'E-02', verb: 'stop', equipmentId: 'CR01', description: 'Stop CR01', confidence: 1 }),
    ]);
    expect(r.matrix?.cells).toHaveLength(3);
  });

  it('header 1 hàng "Stop BC01": verb stop + equipment BC01, confidence 0.8', () => {
    const grid = makeGrid([
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      ['No.', 'Tag', 'Cause', 'Condition', null, 'Stop BC01'],
      [1, 'PS01', 'PS low', 'low', null, '●'],
    ]);
    const p = baseProfile({ effectHeaderRows: { single: 6 } });
    const r = parseCeMatrix(grid, p, CTX);
    expect(r.matrix?.effects).toEqual([
      expect.objectContaining({ id: 'E-01', verb: 'stop', equipmentId: 'BC01', confidence: 0.8, reasons: ['single header row'] }),
    ]);
    expect(r.diagnostics).toEqual([]);
  });

  it('header 1 hàng equipment lạ → CE-W002, effect giữ lại confidence 0', () => {
    const grid = makeGrid([
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      ['No.', 'Tag', 'Cause', 'Condition', null, 'Stop XX99'],
      [1, 'PS01', 'PS low', 'low', null, '●'],
    ]);
    const r = parseCeMatrix(grid, baseProfile({ effectHeaderRows: { single: 6 } }), CTX);
    expect(codesOf(r)).toContain('CE-W002');
    expect(r.matrix?.effects[0]).toEqual(expect.objectContaining({ id: 'E-01', confidence: 0 }));
    expect(r.matrix?.effects[0]?.equipmentId).toBeUndefined();
  });

  it('ô gộp F5:G5 "AF01" áp cho cả F và G (B22)', () => {
    const grid = makeGrid(
      [
        ['C&E Matrix', null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [null, null, null, null, null, null, null],
        [...EMPTY, 'AF01', null],
        ['No.', 'Tag', 'Cause', 'Condition', null, 'Stop', 'Stop'],
        [1, 'PS01', 'PS low', 'low', null, '●', '●'],
      ],
      ['F5:G5'],
    );
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.matrix?.effects.map((e) => e.equipmentId)).toEqual(['AF01', 'AF01']);
  });

  it('header action không khớp từ điển → CE-E002, cột đó bỏ qua', () => {
    const grid = makeGrid([
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
      [...EMPTY, 'AF01'],
      ['No.', 'Tag', 'Cause', 'Condition', null, 'Zzz'],
      [1, 'PS01', 'PS low', 'low', null, '●'],
    ]);
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-E002');
    expect(r.matrix?.effects).toEqual([]);
    expect(r.matrix?.cells).toEqual([]);
  });

  it('không tìm thấy hàng header cột cause → matrix null + CE-E002', () => {
    const p = baseProfile({ causeColumns: { id: 'Nope', tag: 'Tag', description: 'Cause', condition: 'Condition', delay: null } });
    const r = parseCeMatrix(standardGrid(), p, CTX);
    expect(r.matrix).toBeNull();
    expect(codesOf(r)).toEqual(['CE-E002']);
  });

  it('firstCauseRow ngoài phạm vi → matrix null + CE-E002', () => {
    const r = parseCeMatrix(standardGrid(), baseProfile({ firstCauseRow: 99 }), CTX);
    expect(r.matrix).toBeNull();
    expect(codesOf(r)).toEqual(['CE-E002']);
  });

  it('cột effect trống giữa hai cột có header → bỏ qua + CE-I001, id theo vị trí cột', () => {
    const grid = makeGrid([
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null],
      [...EMPTY, 'AF01', null, 'BC01'],
      ['No.', 'Tag', 'Cause', 'Condition', null, 'Stop', null, 'Stop'],
      [1, 'PS01', 'PS low', 'low', null, '●', null, '●'],
    ]);
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.matrix?.effects.map((e) => e.id)).toEqual(['E-01', 'E-03']);
    expect(codesOf(r)).toContain('CE-I001');
    expect(r.matrix?.cells).toHaveLength(2);
  });
});

describe('cause + condition', () => {
  it('id số → CE-001 zero-pad; tag khớp → equipment/role/confidence 1.0', () => {
    const r = parseCeMatrix(standardGrid(), baseProfile(), CTX);
    expect(r.matrix?.causes[0]).toEqual(
      expect.objectContaining({
        id: 'CE-001',
        tag: 'PS01',
        equipmentId: 'PS01',
        role: 'di',
        confidence: 1,
        reasons: ['tag khớp tags.yaml', "condition keyword 'low'"],
        condition: { kind: 'state', state: 'low' },
      }),
    );
  });

  it('id chuỗi toàn số "3" (CSV) → CE-003 như id số (B14)', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[0] = '3';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.matrix?.causes[0]?.id).toBe('CE-003');
  });

  it('tag lạ → CE-W005, confidence 0.5', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[1] = 'NOPE_TAG';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-W005');
    expect(r.matrix?.causes[0]).toEqual(expect.objectContaining({ confidence: 0.5 }));
    expect(r.matrix?.causes[0]?.reasons).toContain('tag không có trong tags.yaml');
  });

  it('không có tag → confidence 0.7, lý do "không có tag"', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[1] = null;
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.matrix?.causes[0]).toEqual(expect.objectContaining({ confidence: 0.7 }));
    expect(r.matrix?.causes[0]?.tag).toBeUndefined();
    expect(r.matrix?.causes[0]?.reasons).toContain('không có tag');
    expect(codesOf(r)).not.toContain('CE-W005');
  });

  it('condition so sánh "> 110%" → analog op > value 110 unit %', () => {
    expect(parseCondition('> 110%')).toEqual({
      condition: { kind: 'analog', op: '>', value: 110, unit: '%' },
      recognized: true,
      reason: "condition so sánh '> 110%'",
    });
  });

  it('condition có token tag đầu "TT01 > 95 °C" → bỏ qua token (B24)', () => {
    expect(parseCondition('TT01 > 95 °C').condition).toEqual({ kind: 'analog', op: '>', value: 95, unit: '°C' });
  });

  it('"0" → state false; "mất feedback" → lostFeedback', () => {
    expect(parseCondition('0').condition).toEqual({ kind: 'state', state: 'false' });
    expect(parseCondition('mất feedback').condition).toEqual({ kind: 'state', state: 'lostFeedback' });
  });

  it('condition không khớp bảng → confidence chặn 0.5 + lý do rõ', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[3] = 'xyzzy';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.matrix?.causes[0]).toEqual(expect.objectContaining({ confidence: 0.5 }));
    expect(r.matrix?.causes[0]?.reasons).toContain('condition không khớp bảng từ khóa');
  });
});

describe('cell / symbol / delay', () => {
  const profile = baseProfile();

  it('"●5" → stop + delayMs 5000; "T" → trip; "I" → inhibit', () => {
    expect(parseCellText('●5', profile)).toEqual({ ok: true, cell: { action: 'stop', delayMs: 5000, bareDelay: false } });
    expect(parseCellText('T', profile)).toEqual({ ok: true, cell: { action: 'trip', bareDelay: false } });
    expect(parseCellText('I', profile)).toEqual({ ok: true, cell: { action: 'inhibit', bareDelay: false } });
  });

  it('"T 2min" → 120000; "X/10s" → 10000; "X 1,5s" → 1500', () => {
    expect(parseCellText('T 2min', profile)).toEqual({ ok: true, cell: { action: 'trip', delayMs: 120000, bareDelay: false } });
    expect(parseCellText('X/10s', profile)).toEqual({ ok: true, cell: { action: 'stop', delayMs: 10000, bareDelay: false } });
    expect(parseCellText('X 1,5s', profile)).toEqual({ ok: true, cell: { action: 'stop', delayMs: 1500, bareDelay: false } });
  });

  it('ô chỉ có delay "5s" → stop + CE-W004', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[6] = '5s';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-W004');
    const cell = r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-02');
    expect(cell).toEqual(expect.objectContaining({ action: 'stop', delayMs: 5000, symbol: '5s' }));
  });

  it('"Xabc" → CE-E004, ô bỏ qua', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[5] = 'Xabc';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-E004');
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-01')).toBeUndefined();
  });

  it('"Z" → CE-E003, ô bỏ qua', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[5] = 'Z';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-E003');
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-01')).toBeUndefined();
  });

  it('"●700s" vượt maxSimTimeMs → cell giữ lại + CE-W006', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[5] = '●700s';
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(codesOf(r)).toContain('CE-W006');
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-01')).toEqual(
      expect.objectContaining({ action: 'stop', delayMs: 700000 }),
    );
  });

  it('ô "-" và ô trống → không cell, không diagnostic', () => {
    const grid = standardGrid();
    (grid.rows[6] as CellValue[])[5] = '-';
    (grid.rows[6] as CellValue[])[6] = null;
    const r = parseCeMatrix(grid, baseProfile(), CTX);
    expect(r.diagnostics).toEqual([]);
    expect(r.matrix?.cells.filter((c) => c.cause === 'CE-001')).toEqual([]);
  });

  it('cột delay của hàng: "10s" áp cho cell không có delay riêng; số trần 5 = 5000 ms (B20)', () => {
    const grid = makeGrid([
      [null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null],
      [...EMPTY, 'AF01', 'CR01'],
      ['No.', 'Tag', 'Cause', 'Condition', 'Delay', 'Stop', 'Stop'],
      [1, 'PS01', 'PS low', 'low', '10s', '●', '●2'],
      [2, 'CT01', 'CT high', '> 110%', 5, '●', null],
    ]);
    const p = baseProfile({ causeColumns: { id: 'No.', tag: 'Tag', description: 'Cause', condition: 'Condition', delay: 'Delay' } });
    const r = parseCeMatrix(grid, p, CTX);
    expect(r.diagnostics).toEqual([]);
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-01')).toEqual(expect.objectContaining({ delayMs: 10000 }));
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-001' && c.effect === 'E-02')).toEqual(expect.objectContaining({ delayMs: 2000 }));
    expect(r.matrix?.cells.find((c) => c.cause === 'CE-002' && c.effect === 'E-01')).toEqual(expect.objectContaining({ delayMs: 5000 }));
  });

  it('findVerb: cụm nhiều từ thắng ("khoa khoi dong" → inhibit, không phải start)', () => {
    expect(findVerb('Khoa khoi dong')).toBe('inhibit');
    expect(findVerb('Stop BC01')).toBe('stop');
    expect(findVerb('Trip BC01')).toBe('trip');
    expect(findVerb('Zzz')).toBeNull();
  });
});
