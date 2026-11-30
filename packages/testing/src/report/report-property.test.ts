// Property test báo cáo — @vcs/testing (M3 §10.5/§12.1, P3.4).
// Nhóm property của P3.4: báo cáo bất biến byte + resultsHash ổn định
// theo thứ tự test đầu vào.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { computeResultsHash } from '../runner/hash.js';
import type { RunResult } from '../runner/types.js';
import type { ExpectationResult, StepLog, TestResult } from '../exec/types.js';
import { buildReportHtml } from './html.js';
import { toJUnitXml } from './junit.js';
import { validateRunResult } from './results-schema.js';

const statusArb = fc.constantFrom<'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN'>(
  'PASS',
  'FAIL',
  'ERROR',
  'SKIP',
  'UNBOUND',
  'NOT_RUN',
);

const testResultArb = fc.record({
  id: fc.stringMatching(/^[A-Za-z][A-Za-z0-9_]{0,9}$/),
  title: fc.string({ maxLength: 20 }),
  suite: fc.constantFrom('s1', 's2'),
  status: statusArb,
  requirement: fc.array(fc.stringMatching(/^R-[0-9]$/), { maxLength: 2 }),
  tags: fc.array(fc.stringMatching(/^[a-z]{1,5}$/), { maxLength: 2 }),
  seed: fc.integer({ min: 0, max: 10 }),
  startSimMs: fc.integer({ min: 0, max: 1000 }),
  endSimMs: fc.integer({ min: 0, max: 1000 }),
  simDurationMs: fc.integer({ min: 0, max: 1000 }),
  wallMs: fc.integer({ min: 0, max: 100 }),
  steps: fc.constant<StepLog[]>([]),
  expectations: fc.constant<ExpectationResult[]>([]),
  trace: fc.constant<TestResult['trace']>({ events: [], truncated: false, dropped: 0, limit: 2000000 }),
  hash: fc.stringMatching(/^[0-9a-f]{64}$/),
});

function runArb(): fc.Arbitrary<RunResult> {
  return fc
    .record({
      tests: fc.array(testResultArb, { minLength: 0, maxLength: 5 }),
      seed: fc.integer({ min: 0, max: 10 }),
      lang: fc.constantFrom('vi', 'en'),
    })
    .map(({ tests, seed, lang }) => {
      const sorted = [...tests].sort((a, b) =>
        a.suite === b.suite ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.suite < b.suite ? -1 : 1,
      );
      const summary = {
        total: sorted.length,
        pass: sorted.filter((t) => t.status === 'PASS').length,
        fail: sorted.filter((t) => t.status === 'FAIL').length,
        error: sorted.filter((t) => t.status === 'ERROR').length,
        skip: sorted.filter((t) => t.status === 'SKIP').length,
        unbound: sorted.filter((t) => t.status === 'UNBOUND').length,
        notRun: sorted.filter((t) => t.status === 'NOT_RUN').length,
        simMs: sorted.reduce((acc, t) => acc + t.simDurationMs, 0),
        wallMs: sorted.reduce((acc, t) => acc + t.wallMs, 0),
      };
      return {
        schema: 'vcs-test-results/1',
        meta: {
          project: 'prop',
          vcsVersion: '0.1.0',
          schemaVersion: 'vcs-test-results/1',
          runAtUtc: '2026-01-01T00:00:00.000Z',
          timezone: 'UTC',
          machine: { os: 'linux', node: 'v22.0.0', cpu: 'x64' },
          seed,
          sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
          negativeChecks: 'scoped',
          lang,
        },
        summary,
        tests: sorted,
        unbound: [],
        warnings: [],
        resultsHash: computeResultsHash(sorted),
      };
    });
}

describe('property — báo cáo bất biến byte (§10.5)', () => {
  it('cùng RunResult → cùng HTML, cùng JUnit (mọi đầu vào ngẫu nhiên)', () => {
    fc.assert(
      fc.property(runArb(), (run) => {
        expect(buildReportHtml(run)).toBe(buildReportHtml(run));
        expect(toJUnitXml(run)).toBe(toJUnitXml(run));
        expect(validateRunResult(JSON.parse(JSON.stringify(run)) as unknown).ok).toBe(true);
      }),
      { numRuns: 50, seed: 3401 },
    );
  });

  it('resultsHash không phụ thuộc thứ tự test đầu vào', () => {
    fc.assert(
      fc.property(fc.array(testResultArb, { minLength: 0, maxLength: 6 }), (tests) => {
        const shuffled = [...tests].reverse();
        expect(computeResultsHash(tests)).toBe(computeResultsHash(shuffled));
      }),
      { numRuns: 100, seed: 3402 },
    );
  });
});
