// Test compare/diff conformance (P5.9a §7: ≥16).
import { describe, expect, it } from 'vitest';
import { compareTraces, formatValue, semanticsHint, valuesEqual } from './compare.js';
import type { Trace } from './schema.js';

const trace = (rows: Array<Record<string, number | boolean | string>>, faults: string[][] = []): Trace =>
  rows.map((values, i) => ({ scan: i + 1, values, faults: faults[i] ?? [] }));

describe('valuesEqual', () => {
  it.each([
    [1, 1, true],
    [1, 2, false],
    [true, true, true],
    [true, false, false],
    ['a', 'a', true],
    [undefined, undefined, true],
    [1, undefined, false],
    [undefined, 1, false],
  ])('%s vs %s → %s', (a, b, eq) => {
    expect(valuesEqual(a, b, undefined)).toBe(eq);
  });
  it('Real fround: 0.1+0.2 bằng 0.3 sau fround', () => {
    expect(valuesEqual(0.1 + 0.2, 0.3, undefined)).toBe(true);
  });
  it('Real khác bit f32 → không bằng', () => {
    expect(valuesEqual(0.1, 0.1000001, undefined)).toBe(false);
  });
  it('approx chỉ khi khai eps', () => {
    expect(valuesEqual(1.0, 1.05, 0.1)).toBe(true);
    expect(valuesEqual(1.0, 1.05, undefined)).toBe(false);
    expect(valuesEqual(1.0, 1.2, 0.1)).toBe(false);
  });
});

describe('compareTraces', () => {
  it('khớp hết → PASS 0 diff', () => {
    const r = compareTraces(trace([{ i: 2 }]), trace([{ i: 2 }]));
    expect(r).toEqual({ status: 'PASS', diffs: [], diffCount: 0 });
  });
  it('ca DIFF mẫu plan §5: scan3 i 2 vs 3', () => {
    const builtin = trace([{ i: 0 }, { i: 1 }, { i: 2 }]);
    const target = trace([{ i: 0 }, { i: 1 }, { i: 3 }]);
    const r = compareTraces(builtin, target);
    expect(r.status).toBe('DIFF');
    expect(r.diffs).toEqual([{ scan: 3, tag: 'i', builtin: 2, target: 3 }]);
    expect(r.diffCount).toBe(1);
  });
  it('nhiều tag/scan đếm đủ', () => {
    const r = compareTraces(trace([{ a: 1, b: 2 }, { a: 1 }]), trace([{ a: 9, b: 8 }, { a: 7 }]));
    expect(r.diffCount).toBe(3);
    expect(r.diffs.map((d) => `${String(d.scan)}:${d.tag}`)).toEqual(['1:a', '1:b', '2:a']);
  });
  it('giới hạn hiển thị nhưng đếm đủ (B1)', () => {
    const rows = Array.from({ length: 60 }, () => ({ i: 1 }));
    const rows2 = Array.from({ length: 60 }, () => ({ i: 2 }));
    const r = compareTraces(trace(rows), trace(rows2));
    expect(r.diffCount).toBe(60);
    expect(r.diffs).toHaveLength(50);
  });
  it('displayLimit tùy chọn', () => {
    const r = compareTraces(trace([{ i: 1 }, { i: 1 }]), trace([{ i: 2 }, { i: 2 }]), { displayLimit: 1 });
    expect(r.diffs).toHaveLength(1);
    expect(r.diffCount).toBe(2);
  });
  it('tag thiếu một phía → diff undefined', () => {
    const r = compareTraces(trace([{ i: 1 }]), trace([{}]));
    expect(r.diffs).toEqual([{ scan: 1, tag: 'i', builtin: 1, target: undefined }]);
  });
  it('scan thiếu một phía → diff', () => {
    const r = compareTraces(trace([{ i: 1 }, { i: 2 }]), trace([{ i: 1 }]));
    expect(r.diffCount).toBe(1);
    expect(r.diffs[0]?.scan).toBe(2);
  });
  it('fault khác → diff __faults', () => {
    const r = compareTraces(trace([{ q: 0 }], [['DIV_ZERO']]), trace([{ q: 0 }]));
    expect(r.diffs).toEqual([{ scan: 1, tag: '__faults', builtin: 'DIV_ZERO', target: '' }]);
  });
  it('fault thứ tự khác nhưng cùng tập → PASS', () => {
    const r = compareTraces(trace([{ q: 0 }], [['A', 'B']]), trace([{ q: 0 }], [['B', 'A']]));
    expect(r.status).toBe('PASS');
  });
  it('E03 ba ứng viên làm tròn phân biệt được', () => {
    const halfEven = trace([{ i1: 2, i2: 4, i3: -2 }]);
    expect(compareTraces(halfEven, trace([{ i1: 3, i2: 4, i3: -3 }])).diffCount).toBe(2);
    expect(compareTraces(halfEven, trace([{ i1: 2, i2: 3, i3: -2 }])).diffCount).toBe(1);
    expect(compareTraces(halfEven, halfEven).status).toBe('PASS');
  });
  it('approx theo tag qua opts', () => {
    const r = compareTraces(trace([{ r: 1.0 }]), trace([{ r: 1.05 }]), { approx: { r: 0.1 } });
    expect(r.status).toBe('PASS');
  });
});

describe('semanticsHint + formatValue', () => {
  it('hint trỏ semanticsRef + scan/tag đầu tiên', () => {
    const hint = semanticsHint('docs/semantics.md/§15', [{ scan: 3, tag: 'i', builtin: 2, target: 3 }]);
    expect(hint).toContain('docs/semantics.md/§15');
    expect(hint).toContain('scan 3');
    expect(hint).toContain('SCR');
  });
  it('không diff → hint rỗng', () => {
    expect(semanticsHint('x', [])).toBe('');
  });
  it('formatValue Real kèm bit pattern f32', () => {
    expect(formatValue(0.1)).toContain('f32 0x3dcccccd');
  });
  it('formatValue nguyên/bool/thiếu', () => {
    expect(formatValue(2)).toBe('2');
    expect(formatValue(true)).toBe('true');
    expect(formatValue(undefined)).toBe('(thiếu)');
  });
});

import { compareE14Relative } from './compare.js';
describe('compareE14Relative', () => {
  it('scans tang, cyclic tang >=1 -> PASS', () => {
    const t = [16, 42, 70].map((scans, i) => ({
      scan: i + 1,
      values: { scans, cyclic: i === 0 ? 0 : 1 },
      faults: [],
    }));
    expect(compareE14Relative(t).status).toBe('PASS');
  });
  it('cyclic khong tang -> DIFF', () => {
    const t = [1, 2].map((scans, i) => ({
      scan: i + 1,
      values: { scans, cyclic: 0 },
      faults: [],
    }));
    expect(compareE14Relative(t).status).toBe('DIFF');
  });
});
