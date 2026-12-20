// Test buildTraceData (P6.2.3): bool xếp làn, nhiều trục Y, màu.
import { describe, expect, it } from 'vitest';
import { buildTraceData, traceColor, type TraceSignal } from './trace-data.js';

const SIGNALS: TraceSignal[] = [
  {
    id: 'ESTOP_OK', label: 'ESTOP_OK', color: '#111111', stepped: true,
    points: [{ t: 0, v: 0 }, { t: 1000, v: 1 }],
  },
  {
    id: 'CR01_RUN', label: 'CR01_RUN', color: '#222222', stepped: true,
    points: [{ t: 0, v: 1 }, { t: 2000, v: 0 }],
  },
  {
    id: 'CT01', label: 'CT01', color: '#333333', stepped: false, axis: 'A',
    points: [{ t: 0, v: 0 }, { t: 2000, v: 100 }],
  },
  {
    id: 'TT01', label: 'TT01', color: '#444444', stepped: false, axis: 'degC',
    points: [{ t: 0, v: 20 }, { t: 2000, v: 80 }],
  },
];

describe('buildTraceData', () => {
  it('bool hai làn 0/1.5, analog hai trục riêng A/degC', () => {
    const { data, axes, signalAxes } = buildTraceData(SIGNALS, { from: 0, to: 2000 });
    expect(signalAxes).toEqual(['bool', 'bool', 'A', 'degC']);
    expect(axes.map((a) => a.id)).toEqual(['bool', 'A', 'degC']);
    expect(axes[0]?.range).toEqual({ min: -0.2, max: 2.7 });
    expect(data[0]).toEqual([0, 1000, 2000]);
    // Làn 0: 0→1; làn 1: 1+1.5=2.5 → 0+1.5=1.5.
    expect(data[1]).toEqual([0, 1, 1]);
    expect(data[2]).toEqual([2.5, 2.5, 1.5]);
    expect(data[3]).toEqual([0, 0, 100]);
    expect(data[4]).toEqual([20, 20, 80]);
  });

  it('không tín hiệu → trục analog mặc định, data chỉ xs', () => {
    const { data, axes } = buildTraceData([], { from: 0, to: 1000 });
    expect(axes).toEqual([{ id: 'analog' }]);
    expect(data).toEqual([[0, 1000]]);
  });

  it('traceColor vòng 16 màu + override thắng', () => {
    expect(traceColor(0)).toBe('#2563eb');
    expect(traceColor(16)).toBe(traceColor(0));
    expect(traceColor(0, '#abcdef')).toBe('#abcdef');
  });
});
