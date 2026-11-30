// Test TestPacer — @vcs/testing (M3 §6.4, P3.3).
import { describe, expect, it } from 'vitest';

import { TestPacer } from './pace.js';

describe('TestPacer', () => {
  it("max: chưa start → 0 bước; sau start → Infinity", () => {
    const pacer = new TestPacer({ mode: { kind: 'max' }, now: () => 0 });
    expect(pacer.plan(0, 10).steps).toBe(0);
    pacer.start(0);
    expect(pacer.plan(0, 10).steps).toBe(Number.POSITIVE_INFINITY);
    expect(pacer.timeScale).toBe('max');
  });

  it('realtime 1×: wall 100 ms → 10 bước stepMs 10', () => {
    let wall = 0;
    const pacer = new TestPacer({ mode: { kind: 'realtime', timeScale: 1 }, now: () => wall });
    pacer.start(0);
    wall = 100;
    const plan = pacer.plan(0, 10);
    expect(plan.steps).toBe(10);
    expect(plan.lagging).toBe(false);
  });

  it('realtime 2×: wall 100 ms → 20 bước stepMs 10', () => {
    let wall = 0;
    const pacer = new TestPacer({ mode: { kind: 'realtime', timeScale: 2 }, now: () => wall });
    pacer.start(0);
    wall = 100;
    expect(pacer.plan(0, 10).steps).toBe(20);
  });

  it('realtime: sim đã chạy kịp wall → 0 bước', () => {
    let wall = 0;
    const pacer = new TestPacer({ mode: { kind: 'realtime', timeScale: 1 }, now: () => wall });
    pacer.start(0);
    wall = 100;
    expect(pacer.plan(100, 10).steps).toBe(0);
  });

  it('realtime: tụt quá maxLagMs → lagging + đặt lại mốc', () => {
    let wall = 0;
    const pacer = new TestPacer({
      mode: { kind: 'realtime', timeScale: 1 },
      now: () => wall,
      maxLagMs: 1000,
    });
    pacer.start(0);
    wall = 5000;
    const plan = pacer.plan(0, 10);
    expect(plan.steps).toBe(0);
    expect(plan.lagging).toBe(true);
    // Sau khi đặt lại mốc, plan tiếp theo bám mốc mới (không đuổi vô hạn).
    wall = 5100;
    expect(pacer.plan(0, 10).steps).toBe(10);
  });

  it('pause → 0 bước cho tới khi start lại', () => {
    const pacer = new TestPacer({ mode: { kind: 'max' }, now: () => 0 });
    pacer.start(0);
    pacer.pause();
    expect(pacer.plan(0, 10).steps).toBe(0);
  });

  it('timeScale không hợp lệ → RangeError', () => {
    expect(
      () => new TestPacer({ mode: { kind: 'realtime', timeScale: 0 }, now: () => 0 }),
    ).toThrow(RangeError);
    expect(
      () => new TestPacer({ mode: { kind: 'realtime', timeScale: -1 }, now: () => 0 }),
    ).toThrow(RangeError);
  });

  it('setTimeScale đổi chế độ chạy', () => {
    let wall = 0;
    const pacer = new TestPacer({ mode: { kind: 'realtime', timeScale: 1 }, now: () => wall });
    pacer.start(0);
    wall = 100;
    expect(pacer.plan(0, 10).steps).toBe(10);
    pacer.setTimeScale('max');
    expect(pacer.plan(0, 10).steps).toBe(Number.POSITIVE_INFINITY);
  });
});
