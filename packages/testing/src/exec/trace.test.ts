// Test TraceStore — @vcs/testing (M3 §13, P3.3).
import { describe, expect, it } from 'vitest';

import { TRACE_MAX_EVENTS, TraceStore } from './trace.js';

describe('TraceStore', () => {
  it('ghi giá trị đầu ở bước đầu, chỉ ghi khi đổi (delta)', () => {
    const store = new TraceStore({ tags: ['RUN_CMD', 'RUN_FB'] });
    const values = new Map<string, boolean | number>([
      ['RUN_CMD', false],
      ['RUN_FB', false],
    ]);
    const read = (name: string) => values.get(name) as boolean;
    store.recordStep(0, read, () => undefined);
    store.recordStep(10, read, () => undefined);
    values.set('RUN_CMD', true);
    store.recordStep(20, read, () => undefined);
    store.recordStep(30, read, () => undefined);
    const data = store.data();
    expect(data.events).toEqual([
      { t: 0, ref: 'RUN_CMD', value: false },
      { t: 0, ref: 'RUN_FB', value: false },
      { t: 20, ref: 'RUN_CMD', value: true },
    ]);
    expect(data.truncated).toBe(false);
    expect(data.dropped).toBe(0);
    expect(data.limit).toBe(TRACE_MAX_EVENTS);
  });

  it('lấy mẫu observable theo kỳ sampleMs, bỏ bước giữa kỳ', () => {
    const store = new TraceStore({ observables: ['@M01.speedPct'], sampleMs: 100 });
    store.recordStep(0, () => false, () => 0);
    store.recordStep(10, () => false, () => 10);
    store.recordStep(99, () => false, () => 99);
    store.recordStep(100, () => false, () => 50);
    store.recordStep(150, () => false, () => 60);
    store.recordStep(200, () => false, () => 100);
    const data = store.data();
    expect(data.events).toEqual([
      { t: 0, ref: '@M01.speedPct', value: 0 },
      { t: 100, ref: '@M01.speedPct', value: 50 },
      { t: 200, ref: '@M01.speedPct', value: 100 },
    ]);
  });

  it('vượt giới hạn → cắt phần giữa, giữ đầu + cuối, cảnh báo TS-W030 một lần', () => {
    const store = new TraceStore({ tags: ['X'], maxEvents: 8 });
    let v = 0;
    const read = () => {
      v += 1;
      return v;
    };
    for (let t = 0; t < 12; t += 1) {
      store.recordStep(t * 10, read, () => undefined);
    }
    const data = store.data();
    expect(data.truncated).toBe(true);
    expect(data.dropped).toBeGreaterThan(0);
    // Giữ đầu (t=0, t=10) + cuối (t=100, t=110) sau lần cắt đầu tiên.
    expect(data.events[0]).toEqual({ t: 0, ref: 'X', value: 1 });
    expect(data.events[1]).toEqual({ t: 10, ref: 'X', value: 2 });
    expect(data.events[data.events.length - 1]).toEqual({ t: 110, ref: 'X', value: 12 });
    expect(data.events.length).toBeLessThanOrEqual(8);
    const warnings = store.warnings();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe('TS-W030');
  });

  it('không có tag/observable → trace rỗng', () => {
    const store = new TraceStore();
    store.recordStep(0, () => false, () => undefined);
    expect(store.data().events).toEqual([]);
  });

  it('sampleMs/maxEvents không hợp lệ → RangeError', () => {
    expect(() => new TraceStore({ sampleMs: 0 })).toThrow(RangeError);
    expect(() => new TraceStore({ sampleMs: -5 })).toThrow(RangeError);
    expect(() => new TraceStore({ maxEvents: 0 })).toThrow(RangeError);
  });
});
