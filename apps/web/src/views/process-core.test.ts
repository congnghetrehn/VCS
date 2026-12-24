// Test logic thuần màn Process (P6.5.2): parse đầu vào step-test,
// series bước nhảy, điểm chart SVG, định dạng số/param.
import { describe, expect, it } from 'vitest';
import {
  buildStepSeries,
  chartSeries,
  formatParamValue,
  formatProcessNumber,
  parseInputValues,
} from './process-core.js';

describe('process-core', () => {
  it('parseInputValues: name=value, bỏ trống/#, lỗi nêu dòng', () => {
    expect(parseInputValues('feed=21\n# ghi chú\n\nFN01.speedPct = 80.5\n')).toEqual({
      values: { feed: 21, 'FN01.speedPct': 80.5 },
    });
    expect(parseInputValues('feed=21\nsai-dong\n')).toEqual({
      values: { feed: 21 },
      errorLine: 2,
    });
    expect(parseInputValues('feed=Infinity').errorLine).toBe(1);
    expect(parseInputValues('').values).toEqual({});
  });

  it('buildStepSeries: cần giá trị ban đầu, series 2 điểm', () => {
    expect(buildStepSeries({ feed: 10 }, { feed: 21 }, 1000)).toEqual({
      series: { feed: [{ atMs: 0, value: 10 }, { atMs: 1000, value: 21 }] },
    });
    expect(buildStepSeries({}, { feed: 21 }, 1000).missingInitial).toBe('feed');
    expect(buildStepSeries({ feed: 10 }, {}, 1000).series).toEqual({});
  });

  it('chartSeries: polyline theo t/value, min/max đệm, khóa vắng undefined', () => {
    const samples = [
      { tMs: 0, outputs: { y: 0 }, probe: { g1: 5 } },
      { tMs: 100, outputs: { y: 10 }, probe: { g1: 5 } },
      { tMs: 200, outputs: { y: 10 }, probe: { g1: 5 } },
    ];
    const chart = chartSeries(samples, 'outputs', 'y', 200, 100);
    expect(chart?.last).toBe(10);
    expect(chart?.min).toBeCloseTo(-0.5);
    expect(chart?.max).toBeCloseTo(10.5);
    expect(chart?.points.split(' ')).toHaveLength(3);
    expect(chart?.points.startsWith('0.0,')).toBe(true);
    expect(chartSeries(samples, 'outputs', 'khong-co')).toBeUndefined();
    const flat = chartSeries(samples, 'probe', 'g1', 200, 100);
    expect(flat?.min).toBe(4);
    expect(flat?.max).toBe(6);
  });

  it('format số/param gọn', () => {
    expect(formatProcessNumber(42)).toBe('42');
    expect(formatProcessNumber(3.996800)).toBe('3.9968');
    expect(formatProcessNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatParamValue(1.5)).toBe('1.5');
    expect(formatParamValue('4s')).toBe('4s');
    expect(formatParamValue([[0, 0], [1, 1]])).toBe('[2 mục]');
  });
});
