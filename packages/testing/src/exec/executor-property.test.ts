// Property test cho monitor within/never — @vcs/testing (M3 §12.1, P3.3).
// Đối chiếu monitor với mô hình tham chiếu thuần (quét timeline) trên
// timeline bool ngẫu nhiên. Các mốc tính theo bước 10 ms.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { TagValue } from '@vcs/schemas';
import { compileExpr, type CompiledExpr } from '../expr/compile.js';
import { makeTestResolver } from '../expr/fixtures.js';
import type { TestHost } from './host.js';
import { createMonitor, type MonitorOutcome } from './monitors.js';

/** Host giả theo timeline (bước 10 ms), như monitors.test.ts. */
class ScriptedHost {
  readonly #steps: readonly Readonly<Record<string, TagValue>>[];
  #nowT = 0;

  constructor(steps: readonly Readonly<Record<string, TagValue>>[]) {
    this.#steps = steps;
  }

  readRef(ref: { name: string }): TagValue {
    const step = this.#steps[Math.floor(this.#nowT / 10)] ?? this.#steps[this.#steps.length - 1];
    const v = step?.[ref.name];
    if (v === undefined) throw new Error(`tag '${ref.name}' không có trong timeline`);
    return v;
  }

  evaluate(compiled: CompiledExpr, nowMs: number): TagValue {
    this.#nowT = nowMs;
    const values = compiled.refs.map((ref) => this.readRef(ref));
    return compiled.evaluate({ nowMs, values });
  }

  asTestHost(): TestHost {
    return this as unknown as TestHost;
  }
}

function mustCompile(expr: string): CompiledExpr {
  const r = compileExpr(expr, makeTestResolver());
  if (!r.ok) throw new Error(`không biên dịch được '${expr}'`);
  return r.compiled;
}

const RUN_CMD = mustCompile('RUN_CMD == true');
const FAULT = mustCompile('FAULT == true');

/** Mô hình tham chiếu cho `within`: quét timeline từ armedAt tới deadline. */
function withinReference(
  timeline: readonly boolean[],
  durationMs: number,
  notBeforeMs: number | undefined,
): MonitorOutcome {
  const deadline = durationMs;
  for (let i = 0; i <= deadline / 10; i += 1) {
    const v = timeline[i] ?? false;
    if (!v) continue;
    const T = i * 10;
    if (notBeforeMs !== undefined && T < notBeforeMs) return { status: 'fail', resolvedAtMs: T };
    return { status: 'pass', resolvedAtMs: T, timeToMs: T };
  }
  return { status: 'fail', resolvedAtMs: deadline };
}

/** Mô hình tham chiếu cho `never`: quét timeline tới hết cửa sổ. */
function neverReference(
  timeline: readonly boolean[],
  untilTimeline: readonly boolean[] | undefined,
  forMs: number | undefined,
  driveToMs: number,
): MonitorOutcome | undefined {
  for (let i = 0; i <= driveToMs / 10; i += 1) {
    const T = i * 10;
    if (valueAt(untilTimeline, i)) return { status: 'pass', resolvedAtMs: T };
    if (valueAt(timeline, i)) return { status: 'fail', resolvedAtMs: T };
    if (forMs !== undefined && T >= forMs) return { status: 'pass', resolvedAtMs: forMs };
  }
  // Không for/until và không vi phạm → monitor nền chưa tự quyết định
  // (executor gọi finishAtEndOfTest khi test kết thúc).
  return undefined;
}

/** Giá trị tại bước i (sau cuối timeline: giữ giá trị cuối). */
function valueAt(arr: readonly boolean[] | null | undefined, i: number): boolean {
  if (arr === null || arr === undefined) return false;
  return arr[Math.min(i, arr.length - 1)] ?? false;
}

describe('property: within vs mô hình tham chiếu', () => {
  it('mọi timeline/duration/notBefore đều khớp', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 25 }),
        fc.integer({ min: 0, max: 20 }).map((n) => n * 10),
        fc.option(fc.integer({ min: 0, max: 20 }).map((n) => n * 10)),
        (timeline, durationMs, notBeforeMs) => {
          const steps = timeline.map((v) => ({ RUN_CMD: v }));
          const host = new ScriptedHost(steps);
          const m = createMonitor(
            {
              id: 'P#within',
              kind: 'within',
              expr: 'RUN_CMD == true',
              compiled: RUN_CMD,
              withinMs: durationMs,
              notBeforeMs: notBeforeMs ?? undefined,
            },
            0,
          );
          let got: MonitorOutcome | undefined;
          for (let T = 0; T <= durationMs; T += 10) {
            got = m.evaluateEndOfStep(T, host.asTestHost());
            if (got !== undefined) break;
          }
          const want = withinReference(timeline, durationMs, notBeforeMs ?? undefined);
          expect(got).toEqual(want);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('property: never vs mô hình tham chiếu', () => {
  it('mọi timeline/for/until đều khớp', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 25 }),
        fc.option(fc.array(fc.boolean(), { minLength: 1, maxLength: 25 })),
        fc.option(fc.integer({ min: 0, max: 20 }).map((n) => n * 10)),
        (timeline, untilTimeline, forMs) => {
          const driveTo = Math.max(
            forMs ?? 0,
            (timeline.length - 1) * 10,
            ((untilTimeline?.length ?? 1) - 1) * 10,
          );
          const steps = Array.from({ length: driveTo / 10 + 1 }, (_, i) => ({
            FAULT: valueAt(timeline, i),
            RUN_CMD: valueAt(untilTimeline, i),
          }));
          const host = new ScriptedHost(steps);
          const m = createMonitor(
            {
              id: 'P#never',
              kind: 'never',
              expr: 'FAULT == true',
              compiled: FAULT,
              neverForMs: forMs ?? undefined,
              neverUntil: untilTimeline === null ? undefined : mustCompile('RUN_CMD == true'),
            },
            0,
          );
          let got: MonitorOutcome | undefined;
          for (let T = 0; T <= driveTo; T += 10) {
            got = m.evaluateEndOfStep(T, host.asTestHost());
            if (got !== undefined) break;
          }
          const want = neverReference(timeline, untilTimeline ?? undefined, forMs ?? undefined, driveTo);
          expect(got).toEqual(want);
          if (want === undefined) {
            expect(m.finishAtEndOfTest(driveTo, host.asTestHost())).toEqual({
              status: 'pass',
              resolvedAtMs: driveTo,
            });
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});
