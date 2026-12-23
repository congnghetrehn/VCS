// Test lõi hình học trend (P6.4.4) tính tay.
import { describe, expect, it } from 'vitest';
import { cursorValues, liveWindow, trendPath, trendX, trendY } from './trend-core.js';

const plot = { width: 100, height: 50, fromMs: 0, toMs: 1000 };

describe('trend-core', () => {
  it('ánh xạ x/y + kẹp ngoài khoảng', () => {
    expect(trendX(plot, 500)).toBe(50);
    expect(trendY(plot, [0, 10], 5)).toBe(25);
    expect(trendY(plot, [0, 10], 99)).toBe(0);
    expect(trendY(plot, [0, 10], -1)).toBe(50);
  });

  it('path line/step tính tay, rỗng → chuỗi rỗng', () => {
    const points = [{ t: 0, v: 0 }, { t: 500, v: 10 }, { t: 1000, v: 0 }];
    expect(trendPath(plot, [0, 10], points, 'line')).toBe('M 0.0 50.0 L 50.0 0.0 L 100.0 50.0');
    expect(trendPath(plot, [0, 10], points, 'step')).toBe(
      'M 0.0 50.0 L 50.0 50.0 L 50.0 0.0 L 100.0 0.0 L 100.0 50.0',
    );
    expect(trendPath(plot, [0, 10], [], 'line')).toBe('');
    // Step kéo tới mép phải khi điểm cuối trước toMs.
    expect(trendPath(plot, [0, 1], [{ t: 0, v: 1 }], 'step')).toBe('M 0.0 0.0 L 100.0 0.0');
  });

  it('cursor step-fill + live window không âm', () => {
    const pens = [
      { id: 'a', tag: 'A', label: 'A', color: 'token:accent' as const, axis: { kind: 'auto' as const }, style: 'line' as const },
      { id: 'b', expr: '1', label: 'B', color: 'token:run' as const, axis: { kind: 'auto' as const }, style: 'line' as const },
    ];
    expect(cursorValues(pens, { a: [{ t: 0, v: 1 }, { t: 500, v: 2 }] }, 700)).toEqual([
      { penId: 'a', value: 2 },
      { penId: 'b', value: undefined },
    ]);
    expect(liveWindow(10_000, 300_000)).toEqual({ fromMs: 0, toMs: 10_000 });
    expect(liveWindow(null, 60_000)).toEqual({ fromMs: 0, toMs: 0 });
    expect(liveWindow(400_000, 300_000)).toEqual({ fromMs: 100_000, toMs: 400_000 });
  });
});
