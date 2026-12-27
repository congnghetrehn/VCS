// Regression probe tutorial P6.7.4: CON-W006 ghi 23 phát hiện nhưng
// bảng lọc 22/22 dòng — 22 finding trên dòng tag chưa gán + 1 finding
// standalone thiết bị BIN01 không tín hiệu (không có dòng ma trận).
// Nhãn lọc phải nêu cả hai số và finding standalone phải hiện ra.
import { describe, expect, it } from 'vitest';
import type { ConsistencyFindingView, ConsistencyRowView } from '../api/data.js';
import { codeRowCount, standaloneFindings } from './DataConsistencyView.js';

function finding(key: string, name: string): ConsistencyFindingView {
  return {
    code: 'CON-W006',
    severity: 'warning',
    key,
    name,
    sets: ['A'],
    message: `'${name}' chưa gán thiết bị`,
    values: {},
  };
}

function row(key: string, findings: ConsistencyFindingView[]): ConsistencyRowView {
  return {
    key,
    name: key.toUpperCase(),
    present: { A: true, B: false, C: false },
    cells: { A: 'warning', B: 'absent', C: 'absent' },
    entities: { A: [], B: [], C: [] },
    findings,
    suggestions: [],
  };
}

describe('nhãn đếm Nhất quán (probe P6.7.4)', () => {
  it('23 phát hiện CON-W006 = 22 dòng + 1 standalone BIN01', () => {
    const rowFindings = Array.from({ length: 22 }, (_, i) =>
      finding(`tag${String(i)}`, `TAG${String(i)}`),
    );
    const rows = rowFindings.map((f) => row(f.key, [f]));
    const standalone: ConsistencyFindingView = {
      code: 'CON-W006',
      severity: 'warning',
      key: 'bin01',
      name: 'BIN01',
      sets: [],
      message: "Thiết bị 'BIN01' không có tín hiệu nào",
      values: { F: 'BIN01' },
    };
    const all = [...rowFindings, standalone];
    expect(all).toHaveLength(23);
    expect(codeRowCount(rows, 'CON-W006')).toBe(22);
    expect(standaloneFindings(rows, all)).toEqual([standalone]);
  });

  it('không standalone khi mọi finding đều trên dòng', () => {
    const f = finding('a', 'A');
    expect(standaloneFindings([row('a', [f])], [f])).toEqual([]);
    expect(codeRowCount([row('a', [f])], 'CON-E001')).toBe(0);
  });
});
