// Lõi thuần runs/compare/trend/flaky/gate — @vcs/testing (M6 §9.6,
// P6.3.5, Q1–Q3=A docs/plans/P6.3.5.md). Không I/O: server/CLI nạp
// RunStore + verify.yaml + sets rồi gọi; cùng lõi cho API/CLI parity.
// `hash` của test là hash định nghĩa (generated.hash hoặc chữ ký nội
// dung), KHÔNG phải TestResult.hash (hash kết quả gồm status).

import type { CoverageKind, ScenarioSet, VerifyConfig } from '@vcs/schemas';

import type { EvidenceTest } from './coverage.js';
import { runIdentityKey } from './baseline-core.js';

export type RunTestStatus = 'PASS' | 'FAIL' | 'ERROR' | 'SKIP' | 'UNBOUND' | 'NOT_RUN';
export type GateVerdict = 'pass' | 'warn' | 'fail' | 'waived';

export interface RunSummaryLike {
  total: number;
  pass: number;
  fail: number;
  error: number;
  skip: number;
  unbound: number;
  notRun: number;
  simMs: number;
  wallMs: number;
  /** Snapshot coverage chứng minh % theo loại lúc đóng run (trend). */
  coverage?: Partial<Record<CoverageKind, number | null>>;
}

export interface RunSnapshot {
  id: string;
  kind: string;
  status: string;
  started?: string;
  ended?: string;
  seed?: number;
  controllerMode?: string;
  projectHash?: string;
  gitCommit?: string;
  gitDirty?: boolean;
  setIds?: string[];
  actor?: string;
  source?: string;
  baselineId?: string;
  gateVerdict?: GateVerdict;
  summary?: RunSummaryLike;
}

export interface RunTestSnapshot {
  runId: string;
  testId: string;
  status: RunTestStatus;
  suite?: string;
  file?: string;
  simMs?: number;
  wallMs?: number;
  hash?: string;
}

export interface RunExpectationSnapshot {
  runId: string;
  testId: string;
  idx: number;
  status: string;
  timeToMs?: number;
}

// --- Compare ---

export type CompareCategory =
  | 'newFail'
  | 'newPass'
  | 'stillFail'
  | 'stillPass'
  | 'added'
  | 'removed'
  | 'statusChanged';

export interface CompareTestRow {
  testId: string;
  category: CompareCategory;
  statusA?: RunTestStatus;
  statusB?: RunTestStatus;
  simMsDelta?: number;
  wallMsDelta?: number;
  expectationDeltas: { idx: number; statusA?: string; statusB?: string; timeToMsDelta?: number }[];
}

export interface CompareResult {
  a: string;
  b: string;
  counts: Record<CompareCategory, number>;
  rows: CompareTestRow[];
  summaryDelta?: Record<string, number>;
  coverageDelta: { kind: string; a: number | null; b: number | null; delta: number | null }[];
  metaDiff: { field: string; a: string; b: string }[];
}

const FAILISH = new Set<RunTestStatus>(['FAIL', 'ERROR']);

function categoryOf(a: RunTestStatus | undefined, b: RunTestStatus | undefined): CompareCategory {
  if (a === undefined) return 'added';
  if (b === undefined) return 'removed';
  if (a === 'PASS' && FAILISH.has(b)) return 'newFail';
  if (FAILISH.has(a) && b === 'PASS') return 'newPass';
  if (FAILISH.has(a) && FAILISH.has(b)) return 'stillFail';
  if (a === 'PASS' && b === 'PASS') return 'stillPass';
  return 'statusChanged';
}

export function compareRuns(
  a: RunSnapshot,
  b: RunSnapshot,
  testsA: RunTestSnapshot[],
  testsB: RunTestSnapshot[],
  expectationsA: RunExpectationSnapshot[] = [],
  expectationsB: RunExpectationSnapshot[] = [],
): CompareResult {
  const mapA = new Map(testsA.map((t) => [t.testId, t]));
  const mapB = new Map(testsB.map((t) => [t.testId, t]));
  const expKey = (e: RunExpectationSnapshot): string => `${e.testId}#${String(e.idx)}`;
  const expA = new Map(expectationsA.map((e) => [expKey(e), e]));
  const expB = new Map(expectationsB.map((e) => [expKey(e), e]));
  const ids = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
  const counts: Record<CompareCategory, number> = {
    newFail: 0, newPass: 0, stillFail: 0, stillPass: 0, added: 0, removed: 0, statusChanged: 0,
  };
  const rows: CompareTestRow[] = ids.map((testId) => {
    const ta = mapA.get(testId);
    const tb = mapB.get(testId);
    const category = categoryOf(ta?.status, tb?.status);
    counts[category] += 1;
    const idxs = [
      ...new Set(
        [...expectationsA, ...expectationsB]
          .filter((e) => e.testId === testId)
          .map((e) => e.idx),
      ),
    ].sort((x, y) => x - y);
    return {
      testId,
      category,
      ...(ta !== undefined ? { statusA: ta.status } : {}),
      ...(tb !== undefined ? { statusB: tb.status } : {}),
      ...(ta?.simMs !== undefined && tb?.simMs !== undefined
        ? { simMsDelta: tb.simMs - ta.simMs }
        : {}),
      ...(ta?.wallMs !== undefined && tb?.wallMs !== undefined
        ? { wallMsDelta: tb.wallMs - ta.wallMs }
        : {}),
      expectationDeltas: idxs.map((idx) => {
        const ea = expA.get(`${testId}#${String(idx)}`);
        const eb = expB.get(`${testId}#${String(idx)}`);
        return {
          idx,
          ...(ea !== undefined ? { statusA: ea.status } : {}),
          ...(eb !== undefined ? { statusB: eb.status } : {}),
          ...(ea?.timeToMs !== undefined && eb?.timeToMs !== undefined
            ? { timeToMsDelta: eb.timeToMs - ea.timeToMs }
            : {}),
        };
      }),
    };
  });
  let summaryDelta: Record<string, number> | undefined;
  if (a.summary !== undefined && b.summary !== undefined) {
    summaryDelta = {};
    for (const k of ['total', 'pass', 'fail', 'error', 'skip', 'unbound', 'notRun', 'simMs', 'wallMs'] as const) {
      summaryDelta[k] = b.summary[k] - a.summary[k];
    }
  }
  const coverageKinds = [
    ...new Set([
      ...Object.keys(a.summary?.coverage ?? {}),
      ...Object.keys(b.summary?.coverage ?? {}),
    ]),
  ].sort();
  const coverageDelta = coverageKinds.map((kind) => {
    const va = a.summary?.coverage?.[kind as CoverageKind] ?? null;
    const vb = b.summary?.coverage?.[kind as CoverageKind] ?? null;
    return { kind, a: va, b: vb, delta: va !== null && vb !== null ? vb - va : null };
  });
  const metaFields: [string, string | undefined, string | undefined][] = [
    ['seed', a.seed === undefined ? undefined : String(a.seed), b.seed === undefined ? undefined : String(b.seed)],
    ['controllerMode', a.controllerMode, b.controllerMode],
    ['projectHash', a.projectHash, b.projectHash],
    ['gitCommit', a.gitCommit, b.gitCommit],
    ['gitDirty', a.gitDirty === undefined ? undefined : String(a.gitDirty), b.gitDirty === undefined ? undefined : String(b.gitDirty)],
    ['setIds', a.setIds?.join(','), b.setIds?.join(',')],
    ['actor', a.actor, b.actor],
    ['source', a.source, b.source],
    ['baselineId', a.baselineId, b.baselineId],
  ];
  const metaDiff = metaFields
    .filter(([, va, vb]) => va !== vb)
    .map(([field, va, vb]) => ({ field, a: va ?? '', b: vb ?? '' }));
  return {
    a: a.id,
    b: b.id,
    counts,
    rows,
    ...(summaryDelta !== undefined ? { summaryDelta } : {}),
    coverageDelta,
    metaDiff,
  };
}

// --- Trend ---

export interface TrendPoint {
  runId: string;
  started: string;
  passRate: number | null;
  pass: number;
  fail: number;
  error: number;
  simMs: number;
  wallMs: number;
  coverage: Partial<Record<CoverageKind, number | null>>;
  gateVerdict?: GateVerdict;
  baselineId?: string;
}

export interface MutationTrendPoint {
  runId: string;
  started: string;
  sample: number;
  seed?: number;
  killed: number;
  alive: number;
  invalid: number;
  error: number;
  equivalent: number;
  rawScorePercent: number | null;
  rawDenominator: number;
  classifiedScorePercent: number | null;
  classifiedDenominator: number;
  baselineId?: string;
}

export interface TrendResult {
  points: TrendPoint[];
  /** Trend mutation thật (P6.3.12 Q2=A); rỗng khi chưa có run. */
  mutation: { points: MutationTrendPoint[]; latest?: MutationTrendPoint };
}

/** Trend chỉ run kind test đã đóng thành công (status done), cũ → mới. */
export function trendRuns(
  runs: RunSnapshot[],
  mutationPoints: MutationTrendPoint[] = [],
): TrendResult {
  const points = runs
    .filter((r) => r.kind === 'test' && r.status === 'done' && r.ended !== undefined)
    .sort((x, y) => ((x.started ?? '') < (y.started ?? '') ? -1 : 1))
    .map((r) => {
      const s = r.summary;
      const pass = s?.pass ?? 0;
      const fail = s?.fail ?? 0;
      const error = s?.error ?? 0;
      const denom = pass + fail + error;
      return {
        runId: r.id,
        started: r.started ?? '',
        passRate: denom === 0 ? null : (pass / denom) * 100,
        pass,
        fail,
        error,
        simMs: s?.simMs ?? 0,
        wallMs: s?.wallMs ?? 0,
        coverage: s?.coverage ?? {},
        ...(r.gateVerdict !== undefined ? { gateVerdict: r.gateVerdict } : {}),
        ...(r.baselineId !== undefined ? { baselineId: r.baselineId } : {}),
      };
    });
  const sortedMutation = [...mutationPoints].sort((x, y) =>
    x.started < y.started ? -1 : x.started > y.started ? 1 : 0,
  );
  const latest = sortedMutation.at(-1);
  return {
    points,
    mutation: {
      points: sortedMutation,
      ...(latest !== undefined ? { latest } : {}),
    },
  };
}

// --- Flaky ---

export interface FlakyItem {
  testId: string;
  hash?: string;
  /** Khóa nhóm: baselineId khi run gắn baseline, else projectHash (Q2). */
  baselineId?: string;
  projectHash?: string;
  seed?: number;
  controllerMode?: string;
  statuses: RunTestStatus[];
  runIds: string[];
  passCount: number;
  failCount: number;
}

/**
 * Flaky: cùng khóa định nghĩa (baseline_id khi có, else project_hash —
 * Q2 P6.3.6, không trộn hai khóa) + seed + controller_mode + test
 * (id+hash định nghĩa) mà status khác nhau (có PASS và có FAIL/ERROR)
 * trong cửa sổ `window` run đóng gần nhất của nhóm. Khác khóa không
 * flaky (logic đã đổi thì đỏ là thật). Không tự loại khỏi gate.
 */
export function flakyTests(
  runs: RunSnapshot[],
  tests: RunTestSnapshot[],
  window = 10,
): FlakyItem[] {
  const closed = runs.filter(
    (r) => r.kind === 'test' && r.ended !== undefined && runIdentityKey(r) !== undefined,
  );
  const groups = new Map<string, RunSnapshot[]>();
  for (const r of closed) {
    const key = `${runIdentityKey(r) as string}|${String(r.seed ?? '')}|${r.controllerMode ?? ''}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  const testsByRun = new Map<string, RunTestSnapshot[]>();
  for (const t of tests) {
    const list = testsByRun.get(t.runId) ?? [];
    list.push(t);
    testsByRun.set(t.runId, list);
  }
  const out: FlakyItem[] = [];
  for (const group of groups.values()) {
    const recent = [...group]
      .sort((x, y) => ((x.ended ?? '') > (y.ended ?? '') ? -1 : 1))
      .slice(0, window);
    const byTest = new Map<string, { test: RunTestSnapshot; run: RunSnapshot }[]>();
    for (const run of recent) {
      for (const t of testsByRun.get(run.id) ?? []) {
        const key = `${t.testId}|${t.hash ?? ''}`;
        const list = byTest.get(key) ?? [];
        list.push({ test: t, run });
        byTest.set(key, list);
      }
    }
    for (const entries of byTest.values()) {
      const statuses = entries.map((e) => e.test.status);
      const passCount = statuses.filter((s) => s === 'PASS').length;
      const failCount = statuses.filter((s) => FAILISH.has(s)).length;
      if (passCount === 0 || failCount === 0) continue;
      const first = entries[0] as { test: RunTestSnapshot; run: RunSnapshot };
      out.push({
        testId: first.test.testId,
        ...(first.test.hash !== undefined ? { hash: first.test.hash } : {}),
        ...(first.run.baselineId !== undefined
          ? { baselineId: first.run.baselineId }
          : { projectHash: first.run.projectHash as string }),
        ...(first.run.seed !== undefined ? { seed: first.run.seed } : {}),
        ...(first.run.controllerMode !== undefined
          ? { controllerMode: first.run.controllerMode }
          : {}),
        statuses,
        runIds: entries.map((e) => e.run.id),
        passCount,
        failCount,
      });
    }
  }
  return out.sort((x, y) => (x.testId < y.testId ? -1 : 1));
}

// --- Set resolution ---

export interface SetTestCandidate {
  id: string;
  tags: string[];
  generated?: { template?: string } | undefined;
}

/**
 * Test thuộc set: tag set-id gắn lúc sinh (generation.sets) HOẶC truy
 * vấn tagsAny/tagsAll của verify/sets.yaml HOẶC generated.template nằm
 * trong set.templates. Severity/category chỉ áp cho template thư viện
 * (test sẵn có không mang hai trường đó) — xem OQ P6.3.5.
 */
export function resolveSetTestIds(set: ScenarioSet, tests: SetTestCandidate[]): string[] {
  const out = new Set<string>();
  for (const t of tests) {
    if (t.tags.includes(set.id)) {
      out.add(t.id);
      continue;
    }
    if (t.generated?.template !== undefined && set.templates.includes(t.generated.template)) {
      out.add(t.id);
      continue;
    }
    if (set.tagsAny.length > 0 && !set.tagsAny.some((tag) => t.tags.includes(tag))) continue;
    if (!set.tagsAll.every((tag) => t.tags.includes(tag))) continue;
    if (set.tagsAny.length === 0 && set.tagsAll.length === 0) continue;
    out.add(t.id);
  }
  return [...out].sort();
}

// --- Gate ---

export interface GateWaiverLike {
  id: string;
  scopeKind: 'coverage' | 'set' | 'test';
  scopeKey: string;
  reason: string;
  actor: string;
  created: string;
  expires: string;
  revokedAt?: string;
}

export interface GateSetInput {
  setId: string;
  /** Test kỳ vọng của set (resolve từ định nghĩa hiện tại). */
  expectedTestIds: string[];
  /** Run đóng gần nhất chứa set; undefined = chưa có run. */
  latestRun?: { run: RunSnapshot; tests: RunTestSnapshot[] };
}

export interface GateCoverageInput {
  kind: CoverageKind;
  provenPct: number | null;
  noData: boolean;
}

export interface GateItem {
  kind: 'set' | 'coverage' | 'generated' | 'mutation';
  key: string;
  status: 'pass' | 'fail' | 'waived';
  reasons: string[];
  missing: string[];
  failed: string[];
  unbound: string[];
  skipped: string[];
  waiverId?: string;
  runId?: string;
}

export interface GateEvaluation {
  verdict: GateVerdict;
  mode: 'warn' | 'block';
  items: GateItem[];
  appliedWaiverIds: string[];
  evaluatedAt: string;
}

export function isWaiverActive(w: GateWaiverLike, nowIso: string): boolean {
  // So theo instant, không so chuỗi: expires có offset (+07:00) vẫn
  // hết hạn đúng thời điểm thật; ngày hỏng → không active (fail-safe).
  const created = Date.parse(w.created);
  const expires = Date.parse(w.expires);
  const now = Date.parse(nowIso);
  if (Number.isNaN(created) || Number.isNaN(expires) || Number.isNaN(now)) return false;
  return w.revokedAt === undefined && created <= now && now < expires;
}

export interface GateMutationInput {
  runId: string;
  rawScorePercent: number | null;
  rawDenominator: number;
  classifiedScorePercent: number | null;
  classifiedDenominator: number;
  killed: number;
}

export function evaluateGate(input: {
  config: VerifyConfig;
  sets: GateSetInput[];
  coverage: GateCoverageInput[];
  generatedDrift?: string[];
  /** Run mutation done gần nhất; vắng = chưa có bằng chứng mutation. */
  mutation?: GateMutationInput;
  waivers: GateWaiverLike[];
  nowIso: string;
}): GateEvaluation {
  const gate = input.config.coverage.gate;
  const active = input.waivers.filter((w) => isWaiverActive(w, input.nowIso));
  const applied = new Set<string>();
  // Khớp scopeKey chính xác, KHÔNG wildcard '*': waiver một scope
  // không được âm thầm waive mọi set/coverage/test (gate độc lập).
  const findWaiver = (kind: GateWaiverLike['scopeKind'], key: string): GateWaiverLike | undefined =>
    active.find((w) => w.scopeKind === kind && w.scopeKey === key);
  const items: GateItem[] = [];

  for (const set of input.sets) {
    const item: GateItem = {
      kind: 'set', key: set.setId, status: 'pass', reasons: [],
      missing: [], failed: [], unbound: [], skipped: [],
      ...(set.latestRun !== undefined ? { runId: set.latestRun.run.id } : {}),
    };
    if (set.expectedTestIds.length === 0) {
      // Required set không resolve ra test nào (set không có trong
      // sets.yaml hoặc rỗng) là lỗi cấu hình — không được pass im lặng.
      item.reasons.push(
        `set '${set.setId}' không resolve ra test kỳ vọng nào (set thiếu trong verify/sets.yaml hoặc rỗng)`,
      );
    }
    if (set.latestRun === undefined) {
      item.reasons.push(`set '${set.setId}' chưa có run đóng nào`);
      item.missing = [...set.expectedTestIds];
    } else {
      if (set.latestRun.run.status !== 'done') {
        item.reasons.push(
          `set '${set.setId}' run gần nhất ${set.latestRun.run.id} status '${set.latestRun.run.status}' không phải done — không phải bằng chứng gate`,
        );
      }
      const byId = new Map(set.latestRun.tests.map((t) => [t.testId, t]));
      for (const testId of set.expectedTestIds) {
        const t = byId.get(testId);
        if (t === undefined || t.status === 'NOT_RUN') item.missing.push(testId);
        else if (FAILISH.has(t.status)) item.failed.push(testId);
        else if (t.status === 'UNBOUND') item.unbound.push(testId);
        else if (t.status === 'SKIP') item.skipped.push(testId);
      }
      if (item.missing.length > 0) {
        item.reasons.push(`set '${set.setId}' thiếu ${String(item.missing.length)} test trong run gần nhất: ${item.missing.join(', ')}`);
      }
      if (item.failed.length > 0) {
        item.reasons.push(`set '${set.setId}' có test FAIL/ERROR: ${item.failed.join(', ')}`);
      }
      if (item.unbound.length > 0 && !gate.allowUnbound) {
        item.reasons.push(`set '${set.setId}' có test UNBOUND và allowUnbound=false: ${item.unbound.join(', ')}`);
      }
    }
    // Waiver test: gỡ từng test FAIL khỏi danh sách chặn.
    if (item.failed.length > 0) {
      const remaining: string[] = [];
      for (const testId of item.failed) {
        const w = findWaiver('test', testId);
        if (w !== undefined) applied.add(w.id);
        else remaining.push(testId);
      }
      if (remaining.length === 0 && item.missing.length === 0 &&
          (item.unbound.length === 0 || gate.allowUnbound)) {
        item.status = 'waived';
        item.reasons = [`set '${set.setId}' FAIL đã được waiver từng test: ${item.failed.join(', ')}`];
      }
      item.failed = remaining;
    }
    if (item.status !== 'waived' && item.reasons.length > 0) {
      const w = findWaiver('set', set.setId);
      if (w !== undefined) {
        item.status = 'waived';
        item.waiverId = w.id;
        applied.add(w.id);
      } else {
        item.status = 'fail';
      }
    }
    items.push(item);
  }

  for (const cov of input.coverage) {
    const threshold = input.config.coverage.thresholds[cov.kind];
    if (threshold === undefined) continue;
    const item: GateItem = {
      kind: 'coverage', key: cov.kind, status: 'pass', reasons: [],
      missing: [], failed: [], unbound: [], skipped: [],
    };
    if (cov.noData || cov.provenPct === null) {
      item.reasons.push(`coverage '${cov.kind}' chưa có dữ liệu chứng minh, ngưỡng ${String(threshold)}%`);
    } else if (cov.provenPct < threshold) {
      item.reasons.push(
        `coverage '${cov.kind}' chứng minh ${cov.provenPct.toFixed(1)}% < ngưỡng ${String(threshold)}%`,
      );
    }
    if (item.reasons.length > 0) {
      const w = findWaiver('coverage', cov.kind);
      if (w !== undefined) {
        item.status = 'waived';
        item.waiverId = w.id;
        applied.add(w.id);
      } else {
        item.status = 'fail';
      }
    }
    items.push(item);
  }

  if (gate.requireGeneratedFresh) {
    const drift = input.generatedDrift ?? [];
    const item: GateItem = {
      kind: 'generated', key: 'generated', status: 'pass', reasons: [],
      missing: [], failed: [], unbound: [], skipped: [],
    };
    if (drift.length > 0) {
      item.reasons.push(`file generated stale/hand-edit (requireGeneratedFresh): ${drift.join(', ')}`);
      const w = findWaiver('set', 'generated');
      if (w !== undefined) {
        item.status = 'waived';
        item.waiverId = w.id;
        applied.add(w.id);
      } else {
        item.status = 'fail';
      }
    }
    items.push(item);
  }

  // Gate mutation (P6.3.12 Q2=A): minScore vắng = không item,
  // không chặn; có = score đã phân loại run done gần nhất, hiện
  // cả score thô + mẫu số trong lý do.
  const minScore = input.config.mutation.minScore;
  if (minScore !== undefined) {
    const item: GateItem = {
      kind: 'mutation', key: 'mutation', status: 'pass', reasons: [],
      missing: [], failed: [], unbound: [], skipped: [],
      ...(input.mutation !== undefined ? { runId: input.mutation.runId } : {}),
    };
    if (input.mutation === undefined) {
      item.reasons.push(
        `mutation.minScore=${String(minScore)}% nhưng chưa có run mutation done nào — không bằng chứng`,
      );
    } else if (input.mutation.classifiedScorePercent === null) {
      item.reasons.push(
        `mutation run ${input.mutation.runId} mẫu số đã phân loại 0 (killed ${String(input.mutation.killed)}/${String(input.mutation.classifiedDenominator)}) — score null, không đạt ngưỡng ${String(minScore)}%`,
      );
    } else if (input.mutation.classifiedScorePercent < minScore) {
      item.reasons.push(
        `mutation score đã phân loại ${input.mutation.classifiedScorePercent.toFixed(1)}% (killed ${String(input.mutation.killed)}/${String(input.mutation.classifiedDenominator)}; thô ${input.mutation.rawScorePercent === null ? '—' : `${input.mutation.rawScorePercent.toFixed(1)}%`} ${String(input.mutation.killed)}/${String(input.mutation.rawDenominator)}) < mutation.minScore ${String(minScore)}% (run ${input.mutation.runId})`,
      );
    }
    if (item.reasons.length > 0) item.status = 'fail';
    items.push(item);
  }

  const anyFail = items.some((i) => i.status === 'fail');
  const anyWaived = items.some((i) => i.status === 'waived');
  const verdict: GateVerdict = anyFail
    ? gate.mode === 'block'
      ? 'fail'
      : 'warn'
    : anyWaived
      ? 'waived'
      : 'pass';
  return {
    verdict,
    mode: gate.mode,
    items,
    appliedWaiverIds: [...applied].sort(),
    evaluatedAt: input.nowIso,
  };
}

/** Exit CLI gate: fail (block) = 2; pass/warn/waived = 0 (lỗi chạy = 3 ở CLI). */
export function gateExitCode(verdict: GateVerdict): number {
  return verdict === 'fail' ? 2 : 0;
}

// --- Coverage evidence từ RunStore rows ---

export interface EvidenceRow {
  testId: string;
  status: string;
  generated?: unknown;
  requirement?: unknown;
  detail?: unknown;
  expectations: {
    status: string;
    ceCell?: unknown;
    requirement?: unknown;
    observed?: unknown;
  }[];
}

/**
 * Dựng EvidenceTest[] từ run_tests/run_expectations/detail_json — cùng
 * hình dạng parseEvidenceResults(results.json) để computeCoverage cho
 * cùng số ở cả hai adapter (nghiệm thu P6.3.5).
 */
export function evidenceFromRunRows(rows: EvidenceRow[]): EvidenceTest[] {
  return rows.map((row) => {
    const generated =
      typeof row.generated === 'object' && row.generated !== null
        ? (row.generated as Record<string, unknown>)
        : undefined;
    const detail =
      typeof row.detail === 'object' && row.detail !== null
        ? (row.detail as Record<string, unknown>)
        : undefined;
    const traceEvents = Array.isArray(detail?.['traceEvents'])
      ? (detail['traceEvents'] as unknown[]).flatMap((e) => {
          if (typeof e !== 'object' || e === null) return [];
          const er = e as Record<string, unknown>;
          return typeof er['ref'] === 'string' ? [{ ref: er['ref'], value: er['value'] }] : [];
        })
      : [];
    return {
      id: row.testId,
      status: row.status,
      ...(typeof generated?.['hash'] === 'string' ? { generatedHash: generated['hash'] } : {}),
      requirement: Array.isArray(row.requirement)
        ? row.requirement.filter((x): x is string => typeof x === 'string')
        : [],
      expectations: row.expectations.map((e) => {
        const ceCell =
          typeof e.ceCell === 'object' && e.ceCell !== null
            ? (e.ceCell as Record<string, unknown>)
            : undefined;
        return {
          status: e.status,
          ...(Array.isArray(e.requirement)
            ? { requirement: e.requirement.filter((x): x is string => typeof x === 'string') }
            : {}),
          ...(ceCell !== undefined &&
          typeof ceCell['cause'] === 'string' &&
          typeof ceCell['effect'] === 'string'
            ? { ceCell: { cause: ceCell['cause'], effect: ceCell['effect'] } }
            : {}),
          observed: Array.isArray(e.observed)
            ? (e.observed as unknown[]).flatMap((o) => {
                if (typeof o !== 'object' || o === null) return [];
                const or = o as Record<string, unknown>;
                return typeof or['ref'] === 'string'
                  ? [{ ref: or['ref'], value: or['value'] }]
                  : [];
              })
            : [],
        };
      }),
      traceEvents,
    };
  });
}
