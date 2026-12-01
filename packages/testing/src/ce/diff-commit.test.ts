// Test diff/commit C&E (M3 §7.5, P3.5): bucket, manual, idempotency, safety net.

import { describe, expect, it } from 'vitest';
import { applyCeCommit, safetyNetCheck, serializeCeMatrix } from './commit.js';
import { diffCeMatrices } from './diff.js';
import { buildCeReport, ceReportToHtml, ceReportToJson } from './report.js';
import type { CeMatrix } from './model.js';

function cause(id: string, overrides: Partial<CeMatrix['causes'][number]> = {}): CeMatrix['causes'][number] {
  return {
    id,
    tag: 'PS01',
    description: 'PS low',
    condition: { kind: 'state', state: 'low' },
    confidence: 1,
    reasons: [],
    src: { file: 'CE_matrix.xlsx', line: 7, col: 2 },
    ...overrides,
  };
}

function effect(id: string, overrides: Partial<CeMatrix['effects'][number]> = {}): CeMatrix['effects'][number] {
  return {
    id,
    verb: 'stop',
    equipmentId: 'AF01',
    description: 'Stop AF01',
    confidence: 1,
    reasons: [],
    src: { file: 'CE_matrix.xlsx', line: 5, col: 6 },
    ...overrides,
  };
}

function cell(causeId: string, effectId: string, overrides: Partial<CeMatrix['cells'][number]> = {}): CeMatrix['cells'][number] {
  return {
    cause: causeId,
    effect: effectId,
    action: 'stop',
    symbol: '●',
    src: { file: 'CE_matrix.xlsx', line: 7, col: 6 },
    ...overrides,
  };
}

const BASE: CeMatrix = {
  causes: [cause('CE-001'), cause('CE-002')],
  effects: [effect('E-01'), effect('E-02')],
  cells: [cell('CE-001', 'E-01'), cell('CE-002', 'E-02')],
};

describe('diffCeMatrices + applyCeCommit', () => {
  it('re-import giống hệt → diff rỗng, YAML byte-identical (idempotent)', () => {
    const diff = diffCeMatrices(BASE, structuredClone(BASE));
    expect(diff.addedCauses).toEqual([]);
    expect(diff.removedCauses).toEqual([]);
    expect(diff.changed).toEqual([]);
    expect(diff.skippedManual).toEqual([]);
    expect(diff.unchangedCauses).toEqual(['CE-001', 'CE-002']);
    const committed = applyCeCommit(BASE, diff, structuredClone(BASE));
    expect(serializeCeMatrix(committed)).toBe(serializeCeMatrix(BASE));
  });

  it('thêm/xóa/đổi: cause mới, effect mất, cell đổi delayMs', () => {
    const fresh: CeMatrix = {
      causes: [cause('CE-001'), cause('CE-003')],
      effects: [effect('E-01')],
      cells: [cell('CE-001', 'E-01', { delayMs: 5000 }), cell('CE-003', 'E-01')],
    };
    const diff = diffCeMatrices(BASE, fresh);
    expect(diff.addedCauses).toEqual(['CE-003']);
    expect(diff.removedCauses).toEqual(['CE-002']);
    expect(diff.removedEffects).toEqual(['E-02']);
    expect(diff.removedCells).toEqual(['CE-002/E-02']);
    expect(diff.changed).toEqual([
      { kind: 'cell', id: 'CE-001/E-01', field: 'delayMs', old: null, next: 5000 },
    ]);
    const committed = applyCeCommit(BASE, diff, fresh);
    expect(committed.causes.map((c) => c.id)).toEqual(['CE-001', 'CE-003']);
    expect(committed.effects.map((e) => e.id)).toEqual(['E-01']);
    expect(committed.cells).toHaveLength(2);
  });

  it('record manual: đổi → skippedManual (giữ cũ); xóa → skippedManual (giữ cũ)', () => {
    const old: CeMatrix = {
      causes: [cause('CE-001', { provenance: 'manual', description: 'Sửa tay' }), cause('CE-002', { provenance: 'manual' })],
      effects: [effect('E-01')],
      cells: [cell('CE-001', 'E-01')],
    };
    const fresh: CeMatrix = {
      causes: [cause('CE-001', { description: 'PS low' })],
      effects: [effect('E-01')],
      cells: [cell('CE-001', 'E-01')],
    };
    const diff = diffCeMatrices(old, fresh);
    expect(diff.skippedManual).toEqual([
      { kind: 'cause', id: 'CE-001', fields: ['description'], reason: 'changed' },
      { kind: 'cause', id: 'CE-002', fields: [], reason: 'removed' },
    ]);
    const committed = applyCeCommit(old, diff, fresh);
    expect(committed.causes.map((c) => c.description)).toEqual(['Sửa tay', 'PS low']);
  });

  it('safety net: ma trận trùng id → PRJ-E003, không commit được', () => {
    const bad: CeMatrix = { causes: [cause('CE-001'), cause('CE-001')], effects: [], cells: [] };
    const diags = safetyNetCheck(bad);
    expect(diags).toHaveLength(1);
    expect(diags[0]?.code).toBe('PRJ-E003');
    expect(safetyNetCheck(BASE)).toEqual([]);
  });

  it('serialize: thứ tự key cố định (B26) + report JSON/HTML tất định', () => {
    const yaml = serializeCeMatrix(BASE);
    expect(yaml.startsWith('causes:\n  - id: CE-001\n    tag: PS01\n')).toBe(true);
    expect(yaml).toContain('    condition:\n      kind: state\n      state: low\n');
    const diff = diffCeMatrices(null, BASE);
    const report = buildCeReport({
      generatedAt: '2026-11-30T00:00:00.000Z',
      file: 'CE_matrix.xlsx',
      matrix: BASE,
      diagnostics: [],
      diff,
    });
    expect(report.stats).toEqual(
      expect.objectContaining({ causes: 2, effects: 2, cells: 2, added: 6, removed: 0, changed: 0, unchanged: 0 }),
    );
    expect(ceReportToJson(report)).toBe(ceReportToJson(report));
    expect(ceReportToHtml(report)).toContain('<h1>Báo cáo import C&E — CE_matrix.xlsx</h1>');
    expect(ceReportToHtml(report)).toContain('CE-001');
  });
});
