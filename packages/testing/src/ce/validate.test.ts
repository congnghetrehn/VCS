// Test validate C&E (M3 §7.5, P3.5).

import { describe, expect, it } from 'vitest';
import { validateCeMatrix } from './validate.js';
import type { CeMatrix } from './model.js';

function cause(id: string, line = 7): CeMatrix['causes'][number] {
  return {
    id,
    tag: 'PS01',
    description: 'PS low',
    condition: { kind: 'state', state: 'low' },
    confidence: 1,
    reasons: [],
    src: { file: 'CE_matrix.xlsx', line, col: 2 },
  };
}

function effect(id: string): CeMatrix['effects'][number] {
  return {
    id,
    verb: 'stop',
    equipmentId: 'AF01',
    description: `Stop AF01`,
    confidence: 1,
    reasons: [],
    src: { file: 'CE_matrix.xlsx', line: 5, col: 6 },
  };
}

function cell(causeId: string, effectId: string): CeMatrix['cells'][number] {
  return {
    cause: causeId,
    effect: effectId,
    action: 'stop',
    symbol: '●',
    src: { file: 'CE_matrix.xlsx', line: 7, col: 6 },
  };
}

describe('validateCeMatrix', () => {
  it('trùng id cause (không phân biệt hoa/thường) → CE-E001 ở lần xuất hiện sau', () => {
    const m: CeMatrix = {
      causes: [cause('CE-001', 7), cause('ce-001', 8)],
      effects: [effect('E-01')],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = validateCeMatrix(m);
    expect(r.diagnostics.filter((d) => d.code === 'CE-E001')).toHaveLength(1);
    expect(r.diagnostics.find((d) => d.code === 'CE-E001')?.line).toBe(8);
  });

  it('cause không có cell nào → CE-W001; effect không có cell nào → CE-W003', () => {
    const m: CeMatrix = {
      causes: [cause('CE-001'), cause('CE-002')],
      effects: [effect('E-01'), effect('E-02')],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = validateCeMatrix(m);
    // sortDiagnostics: theo file → dòng → cột (effect E-02 ở dòng 5 trước cause CE-002 ở dòng 7).
    expect(r.diagnostics.map((d) => d.code)).toEqual(['CE-W003', 'CE-W001']);
  });

  it('ma trận sạch → không diagnostic', () => {
    const m: CeMatrix = {
      causes: [cause('CE-001')],
      effects: [effect('E-01')],
      cells: [cell('CE-001', 'E-01')],
    };
    expect(validateCeMatrix(m).diagnostics).toEqual([]);
  });
});
