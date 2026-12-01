// Test biểu đồ bằng chứng — @vcs/testing (M3 §10.4, P3.4).

import { describe, expect, it } from 'vitest';

import { evidenceChart, expectationChartSvg, valueAt } from './charts.js';
import type { ExpectationResult, TestResult } from '../exec/types.js';

const EVENTS = [
  { t: 0, ref: 'RUN_CMD', value: false },
  { t: 510, ref: 'RUN_CMD', value: true },
  { t: 520, ref: 'RUN_CMD', value: false },
  { t: 0, ref: 'SPEED', value: 0 },
  { t: 100, ref: 'SPEED', value: 25 },
  { t: 200, ref: 'SPEED', value: 50 },
  { t: 300, ref: 'SPEED', value: 75 },
  { t: 400, ref: 'SPEED', value: 90 },
  { t: 0, ref: 'STATE', value: 'STOP' },
  { t: 510, ref: 'STATE', value: 'RUN' },
  { t: 520, ref: 'STATE', value: 'STOP' },
];

describe('evidenceChart (§10.4)', () => {
  it('bool → bậc thang (path M/H/V), marker armed/deadline/resolved', () => {
    const svg = evidenceChart({
      refs: ['RUN_CMD'],
      events: EVENTS,
      window: [0, 1000],
      markers: [
        { atMs: 520, label: 'armed', kind: 'armed' },
        { atMs: 620, label: 'deadline', kind: 'deadline' },
        { atMs: 520, label: 'resolved', kind: 'resolved' },
      ],
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain('RUN_CMD');
    expect(svg).toContain('<path d="M');
    expect(svg).toContain('armed');
    expect(svg).toContain('deadline');
    expect(svg).toContain('resolved');
    expect(svg).toContain('0 ms');
    expect(svg).toContain('1000 ms');
  });

  it('analog → đường (polyline qua M/L), string → nhãn giá trị', () => {
    const svg = evidenceChart({
      refs: ['SPEED', 'STATE'],
      events: EVENTS,
      window: [0, 1000],
    });
    expect(svg).toContain('SPEED');
    expect(svg).toContain('STATE');
    expect(svg).toContain('RUN');
    expect(svg).toContain('STOP');
    // SPEED có 5 điểm trong cửa sổ → đường đi qua các điểm.
    expect(svg.match(/L /g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('tối đa 8 tín hiệu; ref không có dữ liệu → ghi chú', () => {
    const refs = Array.from({ length: 10 }, (_, i) => `TAG${String(i)}`);
    const svg = evidenceChart({ refs, events: EVENTS, window: [0, 1000] });
    expect(svg).toContain('TAG7');
    expect(svg).not.toContain('TAG8');
    expect(svg).not.toContain('TAG9');
    expect(svg).toContain('không có dữ liệu trong cửa sổ');
  });

  it('vùng never vi phạm được tô', () => {
    const svg = evidenceChart({
      refs: ['RUN_CMD'],
      events: EVENTS,
      window: [0, 1000],
      regions: [{ fromMs: 520, toMs: 620, label: 'never violated', kind: 'never' }],
    });
    expect(svg).toContain('never violated');
    expect(svg).toContain('fill="#cf222e"');
  });

  it('valueAt: giá trị cuối ≤ t; không có → undefined', () => {
    expect(valueAt(EVENTS, 'RUN_CMD', 0)).toBe(false);
    expect(valueAt(EVENTS, 'RUN_CMD', 515)).toBe(true);
    expect(valueAt(EVENTS, 'RUN_CMD', 520)).toBe(false);
    expect(valueAt(EVENTS, 'RUN_CMD', 9999)).toBe(false);
    expect(valueAt(EVENTS, 'NOPE', 100)).toBeUndefined();
    expect(valueAt(EVENTS, 'SPEED', 50)).toBe(0);
  });
});

describe('expectationChartSvg (P3.8)', () => {
  const TEST = {
    id: 'T1',
    trace: { events: EVENTS, truncated: false, dropped: 0, limit: 0 },
  } as unknown as TestResult;

  it('within pass: refs từ observed, marker armed/deadline/resolved', () => {
    const exp = {
      id: 'E1',
      kind: 'within',
      expr: 'RUN_CMD == false',
      status: 'pass',
      armedAtMs: 520,
      resolvedAtMs: 520,
      deadlineMs: 620,
      timeToMs: 0,
      observed: [{ ref: 'RUN_CMD', value: false, atMs: 520 }],
      window: [520, 520],
    } as unknown as ExpectationResult;
    const svg = expectationChartSvg(TEST, exp);
    expect(svg).toContain('<svg');
    expect(svg).toContain('RUN_CMD');
    expect(svg).toContain('armed');
    expect(svg).toContain('deadline');
    expect(svg).toContain('resolved');
  });

  it('never fail: vùng vi phạm + marker failed', () => {
    const exp = {
      id: 'E2',
      kind: 'never',
      expr: 'RUN_CMD == true',
      status: 'fail',
      armedAtMs: 0,
      resolvedAtMs: 520,
      observed: [{ ref: 'RUN_CMD', value: true, atMs: 520 }],
      window: [0, 520],
    } as unknown as ExpectationResult;
    const svg = expectationChartSvg(TEST, exp);
    expect(svg).toContain('never violated');
    expect(svg).toContain('failed');
    expect(svg).toContain('fill="#cf222e"');
  });

  it('không có ref quan sát → chuỗi rỗng', () => {
    const exp = {
      id: 'E3',
      kind: 'assert',
      expr: 'true',
      status: 'pass',
      armedAtMs: 0,
      observed: [],
      window: [0, 0],
    } as unknown as ExpectationResult;
    expect(expectationChartSvg(TEST, exp)).toBe('');
  });
});
