// Test helper thuần C&E view (P3.8, M3 §11.2, B71).

import { describe, expect, it } from 'vitest';
import {
  buildCellStatus,
  cellKey,
  cellStatus,
  countCellsByStatus,
  findCell,
} from './ce-view.js';
import type { CeMatrixWire, CeUnboundWire } from './api/ce.js';
import type { TestResultWire } from './api/test.js';

function matrix(): CeMatrixWire {
  return {
    causes: [
      { id: 'CE-001', description: 'c1', confidence: 1 },
      { id: 'CE-008', description: 'c8', confidence: 1 },
    ],
    effects: [
      { id: 'E-FN01', verb: 'stop', description: 'e1' },
      { id: 'E-CR01', verb: 'stop', description: 'e2' },
    ],
    cells: [
      { cause: 'CE-001', effect: 'E-FN01', action: 'stop', symbol: '●' },
      { cause: 'CE-008', effect: 'E-CR01', action: 'stop', delayMs: 5000, symbol: '●5' },
    ],
  };
}

function test(id: string, ceCell: { cause: string; effect: string }, status: 'pass' | 'fail'): TestResultWire {
  return {
    id,
    title: id,
    suite: 'ce',
    status: status === 'pass' ? 'PASS' : 'FAIL',
    requirement: [],
    tags: [],
    seed: 1,
    simDurationMs: 0,
    wallMs: 0,
    expectations: [
      {
        id: `${id}#1`,
        kind: 'expect',
        expr: 'x',
        status,
        armedAtMs: 0,
        observed: [],
        window: [0, 1000],
        ceCell,
      },
    ],
  };
}

describe('ce-view', () => {
  it('cellKey phân biệt cause/effect', () => {
    expect(cellKey('CE-001', 'E-FN01')).not.toBe(cellKey('CE-001', 'E-CR01'));
  });

  it('findCell tìm đúng ô có delay (Bảng 2: CE-008 → E-CR01 ●5)', () => {
    const cell = findCell(matrix(), 'CE-008', 'E-CR01');
    expect(cell?.delayMs).toBe(5000);
    expect(cell?.symbol).toBe('●5');
  });

  it('chưa chạy lần nào → mọi ô NOT_RUN (B71: không giả PASS)', () => {
    const m = matrix();
    const counts = countCellsByStatus(m, new Map(), []);
    expect(counts).toEqual({ PASS: 0, SKIP: 0, UNBOUND: 0, NOT_RUN: 2, FAIL: 0, ERROR: 0 });
  });

  it('buildCellStatus lấy trạng thái xấu nhất của ô', () => {
    const map = buildCellStatus([
      test('CE-008', { cause: 'CE-008', effect: 'E-CR01' }, 'pass'),
      test('CE-008b', { cause: 'CE-008', effect: 'E-CR01' }, 'fail'),
    ]);
    const entry = map.get(cellKey('CE-008', 'E-CR01'));
    expect(entry?.status).toBe('FAIL');
    expect(entry?.testIds).toEqual(['CE-008', 'CE-008b']);
  });

  it('ô UNBOUND thắng NOT_RUN và có lý do', () => {
    const ub: CeUnboundWire[] = [{ cause: 'CE-005', reason: 'no tag for PS01' }];
    const st = cellStatus(new Map(), ub, 'CE-005', 'E-FN01');
    expect(st.status).toBe('UNBOUND');
    expect(st.unboundReason).toBe('no tag for PS01');
  });
});
