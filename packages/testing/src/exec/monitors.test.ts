// Test monitor kỳ vọng — @vcs/testing (M3 §4, P3.3).
// Mọi timeline tính tay từ spec trước khi code (AGENTS.md §6).
import { describe, expect, it } from 'vitest';

import type { TagValue } from '@vcs/schemas';
import { compileExpr, type CompiledExpr } from '../expr/compile.js';
import { makeTestResolver } from '../expr/fixtures.js';
import type { TestHost } from './host.js';
import { TestHostError } from './host.js';
import { createMonitor, type ExpectationMonitor, type MonitorDef, type MonitorOutcome } from './monitors.js';

/** Host giả theo timeline: giá trị tag tại bước T (T = chỉ số × 10). */
class ScriptedHost {
  readonly #steps: readonly Readonly<Record<string, TagValue>>[];
  #nowT = 0;

  constructor(steps: readonly Readonly<Record<string, TagValue>>[]) {
    this.#steps = steps;
  }

  readRef(ref: { name: string }): TagValue {
    const step = this.#steps[Math.floor(this.#nowT / 10)] ?? this.#steps[this.#steps.length - 1];
    const v = step?.[ref.name];
    if (v === undefined) {
      throw new TestHostError({
        code: 'TS-E001',
        severity: 'error',
        message: `tag '${ref.name}' không có trong timeline`,
      });
    }
    return v;
  }

  evaluate(compiled: CompiledExpr, nowMs: number): TagValue {
    this.#nowT = nowMs;
    const values = compiled.refs.map((ref) => this.readRef(ref));
    return compiled.evaluate({ nowMs, values });
  }

  commit(compiled: CompiledExpr, nowMs: number): void {
    compiled.commit(nowMs);
  }

  asTestHost(): TestHost {
    return this as unknown as TestHost;
  }
}

function mustCompile(expr: string): CompiledExpr {
  const r = compileExpr(expr, makeTestResolver());
  if (!r.ok) throw new Error(`không biên dịch được '${expr}': ${r.diagnostics[0]?.message ?? ''}`);
  return r.compiled;
}

function monitorFor(def: Omit<MonitorDef, 'id'>, armedAtMs = 0): ExpectationMonitor {
  return createMonitor({ id: 'T#1', ...def }, armedAtMs);
}

/** Chạy monitor tới khi quyết định hoặc hết uptoMs (bước 10 ms). */
function runTo(
  m: ExpectationMonitor,
  host: ScriptedHost,
  uptoMs: number,
): MonitorOutcome | undefined {
  for (let T = 0; T <= uptoMs; T += 10) {
    const out = m.evaluateEndOfStep(T, host.asTestHost());
    if (out !== undefined) return out;
  }
  return undefined;
}

describe('assert', () => {
  it('đúng ở bước arm → pass, timeToMs 0', () => {
    const host = new ScriptedHost([{ RUN_CMD: true }]);
    const m = monitorFor({ kind: 'assert', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true') });
    expect(runTo(m, host, 0)).toEqual({ status: 'pass', resolvedAtMs: 0, timeToMs: 0 });
  });

  it('sai ở bước arm → fail', () => {
    const host = new ScriptedHost([{ RUN_CMD: false }]);
    const m = monitorFor({ kind: 'assert', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true') });
    expect(runTo(m, host, 0)).toEqual({ status: 'fail', resolvedAtMs: 0, timeToMs: 0 });
  });
});

describe('within', () => {
  it('đúng ngay ở armedAt → pass timeToMs 0', () => {
    const host = new ScriptedHost([{ RUN_CMD: true }]);
    const m = monitorFor({ kind: 'within', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true'), withinMs: 100 });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 0, timeToMs: 0 });
  });

  it('đúng ở bước 30 trong cửa sổ 100 → pass timeToMs 30', () => {
    const host = new ScriptedHost([
      { RUN_CMD: false },
      { RUN_CMD: false },
      { RUN_CMD: false },
      { RUN_CMD: true },
    ]);
    const m = monitorFor({ kind: 'within', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true'), withinMs: 100 });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 30, timeToMs: 30 });
  });

  it('đúng đúng tại deadline (biên bao hàm) → pass', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 11 }, () => ({ RUN_CMD: false }));
    steps[10] = { RUN_CMD: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({ kind: 'within', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true'), withinMs: 100 });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 100, timeToMs: 100 });
  });

  it('không bao giờ đúng → fail tại deadline', () => {
    const host = new ScriptedHost(Array.from({ length: 11 }, () => ({ RUN_CMD: false })));
    const m = monitorFor({ kind: 'within', expr: 'RUN_CMD == true', compiled: mustCompile('RUN_CMD == true'), withinMs: 100 });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 100 });
  });

  it('notBefore: đúng sớm (20 < 50) → fail tại 20', () => {
    const host = new ScriptedHost([{ RUN_CMD: false }, { RUN_CMD: false }, { RUN_CMD: true }]);
    const m = monitorFor({
      kind: 'within',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      withinMs: 100,
      notBeforeMs: 50,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 20 });
  });

  it('notBefore: đúng đúng tại 50 → pass', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 6 }, () => ({ RUN_CMD: false }));
    steps[5] = { RUN_CMD: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'within',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      withinMs: 100,
      notBeforeMs: 50,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 50, timeToMs: 50 });
  });
});

describe('stableFor', () => {
  it('đúng ngay, giữ 200 ms → pass tại 200', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 21 }, () => ({ RUN_CMD: true }));
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 200,
    });
    expect(runTo(m, host, 300)).toEqual({ status: 'pass', resolvedAtMs: 200, timeToMs: 200 });
  });

  it('đúng rồi sai giữa chừng (t=100) → fail tại 100', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 21 }, () => ({ RUN_CMD: true }));
    steps[10] = { RUN_CMD: false };
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 200,
    });
    expect(runTo(m, host, 300)).toEqual({ status: 'fail', resolvedAtMs: 100 });
  });

  it('không within, sai ngay bước đầu → fail tại 0', () => {
    const host = new ScriptedHost([{ RUN_CMD: false }]);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 200,
    });
    expect(runTo(m, host, 0)).toEqual({ status: 'fail', resolvedAtMs: 0 });
  });

  it('within 100: sai tới 50 rồi đúng, giữ 200 → pass tại 250', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 26 }, (_, i) => ({
      RUN_CMD: i >= 5,
    }));
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 200,
      stableForWithinMs: 100,
    });
    expect(runTo(m, host, 300)).toEqual({ status: 'pass', resolvedAtMs: 250, timeToMs: 250 });
  });

  it('within 100: không bao giờ đúng → fail tại 100', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 11 }, () => ({ RUN_CMD: false }));
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 200,
      stableForWithinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 100 });
  });

  it('duration 0: đúng ngay → pass tại bước đó', () => {
    const host = new ScriptedHost([{ RUN_CMD: true }]);
    const m = monitorFor({
      kind: 'stableFor',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      stableForDurationMs: 0,
    });
    expect(runTo(m, host, 0)).toEqual({ status: 'pass', resolvedAtMs: 0, timeToMs: 0 });
  });
});

describe('never', () => {
  it('không bao giờ đúng → chưa quyết định; finish → pass', () => {
    const host = new ScriptedHost(Array.from({ length: 5 }, () => ({ FAULT: false })));
    const m = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true') });
    expect(runTo(m, host, 40)).toBeUndefined();
    expect(m.finishAtEndOfTest(40, host.asTestHost())).toEqual({ status: 'pass', resolvedAtMs: 40 });
    expect(m.extendsTest(40)).toBe(false);
  });

  it('đúng ở bước 30 → fail tại 30', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 5 }, () => ({ FAULT: false }));
    steps[3] = { FAULT: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true') });
    expect(runTo(m, host, 40)).toEqual({ status: 'fail', resolvedAtMs: 30 });
  });

  it('for 100: đúng ở 150 (ngoài cửa sổ) → pass tại 100', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 16 }, () => ({ FAULT: false }));
    steps[15] = { FAULT: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true'), neverForMs: 100 });
    expect(runTo(m, host, 150)).toEqual({ status: 'pass', resolvedAtMs: 100 });
  });

  it('for 100: đúng đúng tại 100 (biên bao hàm) → fail tại 100', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 11 }, () => ({ FAULT: false }));
    steps[10] = { FAULT: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true'), neverForMs: 100 });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 100 });
  });

  it('until: until đúng tại 50, never-expr cũng đúng tại 50 → until thắng, pass', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 6 }, () => ({ FAULT: false, RUN_CMD: false }));
    steps[5] = { FAULT: true, RUN_CMD: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'never',
      expr: 'FAULT == true',
      compiled: mustCompile('FAULT == true'),
      neverUntil: mustCompile('RUN_CMD == true'),
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 50 });
  });

  it('until: never-expr đúng trước until → fail', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 6 }, () => ({ FAULT: false, RUN_CMD: false }));
    steps[3] = { FAULT: true, RUN_CMD: false };
    steps[5] = { FAULT: true, RUN_CMD: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'never',
      expr: 'FAULT == true',
      compiled: mustCompile('FAULT == true'),
      neverUntil: mustCompile('RUN_CMD == true'),
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 30 });
  });

  it('extendsTest: for còn cửa sổ → true; hết cửa sổ → false; until → true; thường → false', () => {
    const mFor = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true'), neverForMs: 100 });
    expect(mFor.extendsTest(100)).toBe(true);
    expect(mFor.extendsTest(110)).toBe(false);
    const mUntil = monitorFor({
      kind: 'never',
      expr: 'FAULT == true',
      compiled: mustCompile('FAULT == true'),
      neverUntil: mustCompile('RUN_CMD == true'),
    });
    expect(mUntil.extendsTest(1000)).toBe(true);
    const mPlain = monitorFor({ kind: 'never', expr: 'FAULT == true', compiled: mustCompile('FAULT == true') });
    expect(mPlain.extendsTest(0)).toBe(false);
  });
});

describe('ordered', () => {
  const events = ['RUN_CMD == true', 'FAULT == true', 'RUN_FB == true'];

  it('e1@0, e2@10, e3@20 trong 100 → pass tại 20', () => {
    const host = new ScriptedHost([
      { RUN_CMD: true, FAULT: false, RUN_FB: false },
      { RUN_CMD: true, FAULT: true, RUN_FB: false },
      { RUN_CMD: true, FAULT: true, RUN_FB: true },
    ]);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 20, timeToMs: 20 });
  });

  it('e2 đúng trước e1 → fail khi e1 đúng sau (t=10)', () => {
    const host = new ScriptedHost([
      { RUN_CMD: false, FAULT: true, RUN_FB: false },
      { RUN_CMD: true, FAULT: true, RUN_FB: false },
    ]);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 10 });
  });

  it('strict: e1, e2 cùng đúng ở bước 0 → fail tại 0', () => {
    const host = new ScriptedHost([{ RUN_CMD: true, FAULT: true, RUN_FB: false }]);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
      orderedStrict: true,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 0 });
  });

  it('không strict: e1, e2 cùng đúng ở bước 0 → pass khi e3 đúng', () => {
    const host = new ScriptedHost([
      { RUN_CMD: true, FAULT: true, RUN_FB: false },
      { RUN_CMD: true, FAULT: true, RUN_FB: true },
    ]);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 10, timeToMs: 10 });
  });

  it('thiếu sự kiện → fail tại deadline', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 11 }, () => ({
      RUN_CMD: true,
      FAULT: false,
      RUN_FB: false,
    }));
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'fail', resolvedAtMs: 100 });
  });

  it('mọi sự kiện đúng đúng tại deadline → pass', () => {
    const steps: Record<string, TagValue>[] = Array.from({ length: 11 }, () => ({
      RUN_CMD: false,
      FAULT: false,
      RUN_FB: false,
    }));
    steps[10] = { RUN_CMD: true, FAULT: true, RUN_FB: true };
    const host = new ScriptedHost(steps);
    const m = monitorFor({
      kind: 'ordered',
      expr: events.join(' → '),
      events: events.map((e) => mustCompile(e)),
      withinMs: 100,
    });
    expect(runTo(m, host, 100)).toEqual({ status: 'pass', resolvedAtMs: 100, timeToMs: 100 });
  });
});

describe('toResult + observed', () => {
  it('within pass: window, deadline, observed đúng giá trị tại bước quyết định', () => {
    const host = new ScriptedHost([
      { RUN_CMD: false, FAULT: false },
      { RUN_CMD: true, FAULT: false },
    ]);
    const m = monitorFor({
      kind: 'within',
      expr: 'RUN_CMD == true',
      compiled: mustCompile('RUN_CMD == true'),
      withinMs: 100,
      message: 'motor phải chạy',
      requirement: ['FAT-1.1'],
    });
    const out = runTo(m, host, 100);
    expect(out).toEqual({ status: 'pass', resolvedAtMs: 10, timeToMs: 10 });
    if (out === undefined) return;
    const result = m.toResult(out);
    expect(result.id).toBe('T#1');
    expect(result.kind).toBe('within');
    expect(result.status).toBe('pass');
    expect(result.armedAtMs).toBe(0);
    expect(result.resolvedAtMs).toBe(10);
    expect(result.deadlineMs).toBe(100);
    expect(result.timeToMs).toBe(10);
    expect(result.window).toEqual([0, 10]);
    expect(result.message).toBe('motor phải chạy');
    expect(result.requirement).toEqual(['FAT-1.1']);
    expect(result.observed).toEqual([{ ref: 'RUN_CMD', value: true, atMs: 10 }]);
  });

  it('evaluate tag không có trong timeline → ném TS-E001 (executor đổi thành ERROR)', () => {
    const host = new ScriptedHost([{ RUN_CMD: true }]);
    const m = monitorFor({ kind: 'assert', expr: 'FAULT == true', compiled: mustCompile('FAULT == true') });
    expect(() => m.evaluateEndOfStep(0, host.asTestHost())).toThrow(TestHostError);
    try {
      m.evaluateEndOfStep(0, host.asTestHost());
    } catch (err) {
      expect((err as TestHostError).diagnostic.code).toBe('TS-E001');
    }
  });
});
