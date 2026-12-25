// Test lõi compare/trend/flaky/gate tính tay (P6.3.5).
import { describe, expect, it } from 'vitest';
import { verifyConfigSchema } from '@vcs/schemas';

import {
  compareRuns,
  evaluateGate,
  evidenceFromRunRows,
  flakyTests,
  gateExitCode,
  resolveSetTestIds,
  trendRuns,
  type RunSnapshot,
  type RunTestSnapshot,
} from './runs-core.js';

function run(id: string, patch: Partial<RunSnapshot> = {}): RunSnapshot {
  return {
    id, kind: 'test', status: 'done',
    started: '2026-12-21T00:00:00.000Z', ended: '2026-12-21T00:01:00.000Z',
    seed: 1, controllerMode: 'softplc', projectHash: 'ph1',
    summary: {
      total: 2, pass: 2, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0,
      simMs: 1000, wallMs: 100, coverage: { ce: 50 },
    },
    ...patch,
  };
}

function test(runId: string, testId: string, status: RunTestSnapshot['status'], patch: Partial<RunTestSnapshot> = {}): RunTestSnapshot {
  return { runId, testId, status, simMs: 100, wallMs: 10, hash: `h-${testId}`, ...patch };
}

describe('compareRuns', () => {
  it('phân loại newFail/newPass/stillFail/stillPass/added/removed/statusChanged + chênh thời gian', () => {
    const a = run('a');
    const b = run('b', {
      seed: 2,
      summary: {
        total: 6, pass: 2, fail: 2, error: 0, skip: 1, unbound: 1, notRun: 0,
        simMs: 1300, wallMs: 130, coverage: { ce: 75 },
      },
    });
    const testsA = [
      test('a', 't-pass-fail', 'PASS'), test('a', 't-fail-pass', 'FAIL'),
      test('a', 't-still-fail', 'ERROR'), test('a', 't-still-pass', 'PASS', { simMs: 100 }),
      test('a', 't-removed', 'PASS'), test('a', 't-changed', 'PASS'),
    ];
    const testsB = [
      test('b', 't-pass-fail', 'FAIL'), test('b', 't-fail-pass', 'PASS'),
      test('b', 't-still-fail', 'FAIL'), test('b', 't-still-pass', 'PASS', { simMs: 160, wallMs: 25 }),
      test('b', 't-added', 'PASS'), test('b', 't-changed', 'SKIP'),
    ];
    const r = compareRuns(a, b, testsA, testsB,
      [{ runId: 'a', testId: 't-still-pass', idx: 0, status: 'pass', timeToMs: 40 }],
      [{ runId: 'b', testId: 't-still-pass', idx: 0, status: 'pass', timeToMs: 55 }]);
    expect(r.counts).toEqual({
      newFail: 1, newPass: 1, stillFail: 1, stillPass: 1, added: 1, removed: 1, statusChanged: 1,
    });
    const row = r.rows.find((x) => x.testId === 't-still-pass');
    expect(row?.simMsDelta).toBe(60);
    expect(row?.wallMsDelta).toBe(15);
    expect(row?.expectationDeltas[0]?.timeToMsDelta).toBe(15);
    expect(r.summaryDelta?.['simMs']).toBe(300);
    expect(r.coverageDelta).toEqual([{ kind: 'ce', a: 50, b: 75, delta: 25 }]);
    expect(r.metaDiff).toContainEqual({ field: 'seed', a: '1', b: '2' });
  });
});

describe('trendRuns + flakyTests', () => {
  it('trend chỉ run test done, pass-rate tính tay, mutation rỗng khi chưa có run', () => {
    const runs = [
      run('r2', { started: '2026-12-21T02:00:00.000Z', summary: { total: 4, pass: 3, fail: 1, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 400, wallMs: 40 } }),
      run('r1', { started: '2026-12-21T01:00:00.000Z' }),
      run('r-cancel', { status: 'cancelled', started: '2026-12-21T03:00:00.000Z' }),
      run('r-record', { kind: 'record', started: '2026-12-21T04:00:00.000Z' }),
    ];
    const t = trendRuns(runs);
    expect(t.points.map((p) => p.runId)).toEqual(['r1', 'r2']);
    expect(t.points[0]?.passRate).toBe(100);
    expect(t.points[1]?.passRate).toBe(75);
    expect(t.mutation).toEqual({ points: [] });
  });

  it('flaky cùng project_hash+seed+controller+hash; khác project_hash không flaky', () => {
    const runs = [
      run('r1', { ended: '2026-12-21T01:00:00.000Z' }),
      run('r2', { ended: '2026-12-21T02:00:00.000Z' }),
      run('r3', { ended: '2026-12-21T03:00:00.000Z', projectHash: 'ph2' }),
    ];
    const tests = [
      test('r1', 't1', 'PASS'), test('r2', 't1', 'FAIL'), test('r3', 't1', 'PASS'),
      test('r1', 't2', 'PASS'), test('r2', 't2', 'PASS'),
      // t3 đổi hash định nghĩa giữa r1/r2 → không flaky.
      test('r1', 't3', 'PASS', { hash: 'old' }), test('r2', 't3', 'FAIL', { hash: 'new' }),
    ];
    const f = flakyTests(runs, tests);
    expect(f.map((x) => x.testId)).toEqual(['t1']);
    expect(f[0]?.passCount).toBe(1);
    expect(f[0]?.failCount).toBe(1);
  });
});

describe('resolveSetTestIds', () => {
  it('tag set-id + tagsAny/tagsAll + generated.template', () => {
    const set = {
      id: 'smoke', tagsAny: ['quick'], tagsAll: [], categories: [], templates: ['core.motor.start_stop'],
    };
    const ids = resolveSetTestIds(set, [
      { id: 'a', tags: ['smoke'] },
      { id: 'b', tags: ['quick', 'x'] },
      { id: 'c', tags: [], generated: { template: 'core.motor.start_stop' } },
      { id: 'd', tags: ['slow'] },
    ]);
    expect(ids).toEqual(['a', 'b', 'c']);
  });
});

function config(patch: Record<string, unknown> = {}) {
  return verifyConfigSchema.parse({
    schemaVersion: 1,
    coverage: {
      thresholds: { ce: 80 },
      gate: { mode: 'block', requiredSets: ['smoke'], ...patch },
    },
  });
}

describe('evaluateGate', () => {
  const now = '2026-12-21T12:00:00.000Z';
  it('block: set FAIL + coverage dưới ngưỡng → fail, exit 2, lý do từng mục', () => {
    const g = evaluateGate({
      config: config(),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1', 't2', 't3'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'PASS'), test('r1', 't2', 'FAIL'), test('r1', 't3', 'UNBOUND')] },
      }],
      coverage: [{ kind: 'ce', provenPct: 50, noData: false }],
      waivers: [], nowIso: now,
    });
    expect(g.verdict).toBe('fail');
    expect(gateExitCode(g.verdict)).toBe(2);
    expect(g.items[0]?.failed).toEqual(['t2']);
    expect(g.items[0]?.unbound).toEqual(['t3']);
    expect(g.items[1]?.reasons[0]).toContain('50.0% < ngưỡng 80%');
  });

  it('warn: cùng dữ liệu → verdict warn exit 0; allowUnbound=false chặn UNBOUND', () => {
    const warn = evaluateGate({
      config: verifyConfigSchema.parse({
        schemaVersion: 1,
        coverage: { thresholds: {}, gate: { mode: 'warn', requiredSets: ['smoke'] } },
      }),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'FAIL')] },
      }],
      coverage: [], waivers: [], nowIso: now,
    });
    expect(warn.verdict).toBe('warn');
    expect(gateExitCode(warn.verdict)).toBe(0);

    const unbound = evaluateGate({
      config: config({ allowUnbound: false }),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'UNBOUND')] },
      }],
      coverage: [{ kind: 'ce', provenPct: 90, noData: false }],
      waivers: [], nowIso: now,
    });
    expect(unbound.verdict).toBe('fail');
    expect(unbound.items[0]?.reasons[0]).toContain('allowUnbound=false');
  });

  it('gate mutation: vắng minScore không item; có ngưỡng chấm score đã phân loại, hiện score thô', () => {
    const base = {
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'PASS')] },
      }],
      coverage: [{ kind: 'ce' as const, provenPct: 90, noData: false }],
      waivers: [], nowIso: now,
    };
    const noThreshold = evaluateGate({ ...base, config: config() });
    expect(noThreshold.items.some((i) => i.kind === 'mutation')).toBe(false);
    expect(noThreshold.verdict).toBe('pass');

    const mutConfig = verifyConfigSchema.parse({
      schemaVersion: 1,
      coverage: { thresholds: { ce: 80 }, gate: { mode: 'block', requiredSets: ['smoke'] } },
      mutation: { minScore: 90 },
    });
    const below = evaluateGate({
      ...base, config: mutConfig,
      mutation: { runId: 'rm1', killed: 80, rawScorePercent: 84.2, rawDenominator: 95, classifiedScorePercent: 86.0, classifiedDenominator: 93 },
    });
    expect(below.verdict).toBe('fail');
    const item = below.items.find((i) => i.kind === 'mutation');
    expect(item?.status).toBe('fail');
    expect(item?.reasons[0]).toContain('86.0%');
    expect(item?.reasons[0]).toContain('84.2%');

    const noEvidence = evaluateGate({ ...base, config: mutConfig });
    expect(noEvidence.verdict).toBe('fail');
    expect(noEvidence.items.find((i) => i.kind === 'mutation')?.reasons[0])
      .toContain('chưa có run mutation done');

    const ok = evaluateGate({
      ...base, config: mutConfig,
      mutation: { runId: 'rm2', killed: 90, rawScorePercent: 90, rawDenominator: 100, classifiedScorePercent: 91.8, classifiedDenominator: 98 },
    });
    expect(ok.verdict).toBe('pass');
  });

  it('waiver set + coverage còn hạn → waived; hết hạn/thu hồi đỏ lại', () => {
    const base = {
      config: config(),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'FAIL')] },
      }],
      coverage: [{ kind: 'ce' as const, provenPct: 50, noData: false }],
      nowIso: now,
    };
    const waivers = [
      { id: 'w1', scopeKind: 'set' as const, scopeKey: 'smoke', reason: 'r', actor: 'eng', created: '2026-12-21T00:00:00.000Z', expires: '2026-12-28T00:00:00.000Z' },
      { id: 'w2', scopeKind: 'coverage' as const, scopeKey: 'ce', reason: 'r', actor: 'eng', created: '2026-12-21T00:00:00.000Z', expires: '2026-12-28T00:00:00.000Z' },
    ];
    const g = evaluateGate({ ...base, waivers });
    expect(g.verdict).toBe('waived');
    expect(g.appliedWaiverIds).toEqual(['w1', 'w2']);
    expect(gateExitCode(g.verdict)).toBe(0);

    const expired = evaluateGate({
      ...base,
      waivers: waivers.map((w) => ({ ...w, expires: '2026-12-21T11:00:00.000Z' })),
    });
    expect(expired.verdict).toBe('fail');
    const revoked = evaluateGate({
      ...base,
      waivers: waivers.map((w) => ({ ...w, revokedAt: '2026-12-21T11:30:00.000Z' })),
    });
    expect(revoked.verdict).toBe('fail');
  });

  it('waiver từng test gỡ FAIL; thiếu run/thiếu test là fail; generated stale khi requireGeneratedFresh', () => {
    const g = evaluateGate({
      config: config({ requireGeneratedFresh: true }),
      sets: [
        {
          setId: 'smoke', expectedTestIds: ['t1'],
          latestRun: { run: run('r1'), tests: [test('r1', 't1', 'FAIL')] },
        },
        { setId: 'regression', expectedTestIds: ['t9'] },
      ],
      coverage: [{ kind: 'ce', provenPct: 90, noData: false }],
      generatedDrift: ['tests/generated/x.test.yaml'],
      waivers: [{
        id: 'w1', scopeKind: 'test', scopeKey: 't1', reason: 'r', actor: 'eng',
        created: '2026-12-21T00:00:00.000Z', expires: '2026-12-28T00:00:00.000Z',
      }],
      nowIso: now,
    });
    expect(g.items[0]?.status).toBe('waived');
    expect(g.items[1]?.status).toBe('fail');
    expect(g.items[1]?.missing).toEqual(['t9']);
    expect(g.items.at(-1)?.kind).toBe('generated');
    expect(g.verdict).toBe('fail');
  });
});

describe('evaluateGate — hồi quy gate độc lập P6.3.5', () => {
  const now = '2026-12-21T12:00:00.000Z';
  const config = () => verifyConfigSchema.parse({
    schemaVersion: 1,
    coverage: { thresholds: {}, gate: { mode: 'block', requiredSets: ['smoke'] } },
  });

  it('required set resolve rỗng / run cancelled đều fail, không pass im lặng', () => {
    const empty = evaluateGate({
      config: config(),
      sets: [{ setId: 'ghost', expectedTestIds: [], latestRun: { run: run('r1'), tests: [] } }],
      coverage: [], waivers: [], nowIso: now,
    });
    expect(empty.verdict).toBe('fail');
    expect(empty.items[0]?.reasons.join(' ')).toContain('không resolve ra test');

    const cancelled = evaluateGate({
      config: config(),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r2', { status: 'cancelled' }), tests: [test('r2', 't1', 'PASS')] },
      }],
      coverage: [], waivers: [], nowIso: now,
    });
    expect(cancelled.verdict).toBe('fail');
    expect(cancelled.items[0]?.reasons.join(' ')).toContain("không phải done");
  });

  it('waiver wildcard * không áp; hết hạn theo instant kể cả offset +07:00', () => {
    const base = {
      config: config(),
      sets: [{
        setId: 'smoke', expectedTestIds: ['t1'],
        latestRun: { run: run('r1'), tests: [test('r1', 't1', 'FAIL')] },
      }],
      coverage: [], nowIso: now,
    };
    const wildcard = evaluateGate({
      ...base,
      waivers: [{
        id: 'w1', scopeKind: 'set' as const, scopeKey: '*', reason: 'r', actor: 'eng',
        created: '2026-12-21T00:00:00.000Z', expires: '2026-12-28T00:00:00.000Z',
      }],
    });
    expect(wildcard.verdict).toBe('fail');

    // 18:00+07:00 = 11:00Z < now 12:00Z: đã hết hạn dù chuỗi lớn hơn.
    const offsetExpired = evaluateGate({
      ...base,
      waivers: [{
        id: 'w2', scopeKind: 'set' as const, scopeKey: 'smoke', reason: 'r', actor: 'eng',
        created: '2026-12-21T00:00:00.000Z', expires: '2026-12-21T18:00:00+07:00',
      }],
    });
    expect(offsetExpired.verdict).toBe('fail');
  });
});

describe('evidenceFromRunRows', () => {
  it('dựng EvidenceTest khớp hình dạng results.json', () => {
    const ev = evidenceFromRunRows([{
      testId: 't1', status: 'PASS',
      generated: { source: 'ce', hash: 'gh1' },
      requirement: ['REQ-1'],
      detail: { traceEvents: [{ ref: 'TAG_A', value: true }] },
      expectations: [{
        status: 'pass', ceCell: { cause: 'C1', effect: 'E1' },
        requirement: ['REQ-1'], observed: [{ ref: 'TAG_B', value: 1, atMs: 5 }],
      }],
    }]);
    expect(ev[0]?.generatedHash).toBe('gh1');
    expect(ev[0]?.expectations[0]?.ceCell).toEqual({ cause: 'C1', effect: 'E1' });
    expect(ev[0]?.traceEvents).toEqual([{ ref: 'TAG_A', value: true }]);
  });
});
