// Client REST /api/v1/verify/{dashboard,runs,compare,trend,flaky,gate}
// — @vcs/web (M6 §9.6, P6.3.5). Lỗi server là Diagnostic VF-* hiện
// nguyên mã+message.
import type {
  FlakyItemDto,
  GateEvaluationDto,
  GateWaiverDto,
  MutationTrendDto,
  TrendPointDto,
  VerifyDashboardDto,
  VerifyRunDetailDto,
  VerifyRunDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  FlakyItemDto,
  GateEvaluationDto,
  GateWaiverDto,
  MutationTrendDto,
  TrendPointDto,
  VerifyDashboardDto,
  VerifyRunDetailDto,
  VerifyRunDto,
};

export interface CompareResultDto {
  a: string;
  b: string;
  counts: Record<string, number>;
  rows: {
    testId: string;
    category: string;
    statusA?: string;
    statusB?: string;
    simMsDelta?: number;
    wallMsDelta?: number;
    expectationDeltas: { idx: number; statusA?: string; statusB?: string; timeToMsDelta?: number }[];
  }[];
  summaryDelta?: Record<string, number>;
  coverageDelta: { kind: string; a: number | null; b: number | null; delta: number | null }[];
  metaDiff: { field: string; a: string; b: string }[];
}

export class VerifyRunsApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'VerifyRunsApiError';
    this.status = status;
    this.code = code;
  }
}

function authHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const { token, actor } = loadToken(window.sessionStorage);
  return {
    ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
    ...(actor !== undefined ? { 'x-vcs-actor': encodeActorHeader(actor) } : {}),
  };
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...((init?.headers ?? {}) as Record<string, string>),
    },
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text === '' ? {} : (JSON.parse(text) as unknown);
  } catch {
    body = {};
  }
  if (!res.ok) {
    const rec =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new VerifyRunsApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'VF-E014',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchDashboard(): Promise<VerifyDashboardDto> {
  return requestJson<VerifyDashboardDto>('/api/v1/verify/dashboard');
}

export interface RunsPage {
  items: VerifyRunDto[];
  total: number;
  nextCursor: string | null;
}

export function fetchRuns(opts: {
  setId?: string;
  status?: string;
  cursor?: string;
  limit?: number;
}): Promise<RunsPage> {
  const q = new URLSearchParams();
  if (opts.setId !== undefined && opts.setId !== '') q.set('setId', opts.setId);
  if (opts.status !== undefined && opts.status !== '') q.set('status', opts.status);
  if (opts.cursor !== undefined) q.set('cursor', opts.cursor);
  q.set('limit', String(opts.limit ?? 50));
  return requestJson<RunsPage>(`/api/v1/verify/runs?${q.toString()}`);
}

export function fetchRunDetail(id: string): Promise<VerifyRunDetailDto> {
  return requestJson<VerifyRunDetailDto>(`/api/v1/verify/runs/${encodeURIComponent(id)}`);
}

export interface StartedJob {
  jobId: string;
  runId: string;
  status: string;
}

export function startRun(body: {
  setIds?: string[];
  files?: string[];
  testIds?: string[];
}): Promise<StartedJob> {
  return requestJson<StartedJob>('/api/v1/verify/runs', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function rerunFailed(id: string): Promise<StartedJob> {
  return requestJson<StartedJob>(`/api/v1/verify/runs/${encodeURIComponent(id)}/rerun-failed`, {
    method: 'POST',
    body: '{}',
  });
}

export function deleteRun(id: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/v1/verify/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function compareRuns(a: string, b: string): Promise<CompareResultDto> {
  return requestJson<CompareResultDto>('/api/v1/verify/compare', {
    method: 'POST',
    body: JSON.stringify({ a, b }),
  });
}

export function fetchTrend(): Promise<{ points: TrendPointDto[]; mutation: MutationTrendDto }> {
  return requestJson('/api/v1/verify/trend?limit=100');
}

export interface TestSummaryItem {
  testId: string;
  status: string;
  runId: string;
  started: string;
  flaky: boolean;
}

export function fetchTestsSummary(): Promise<{ items: TestSummaryItem[] }> {
  return requestJson('/api/v1/verify/tests-summary');
}

export function fetchFlaky(): Promise<{ items: FlakyItemDto[] }> {
  return requestJson('/api/v1/verify/flaky');
}

export function runGate(): Promise<StartedJob> {
  return requestJson<StartedJob>('/api/v1/verify/gate/run', { method: 'POST', body: '{}' });
}

export function evaluateGate(runId?: string): Promise<GateEvaluationDto> {
  return requestJson<GateEvaluationDto>('/api/v1/verify/gate/evaluate', {
    method: 'POST',
    body: JSON.stringify(runId !== undefined ? { runId } : {}),
  });
}

export function fetchWaivers(): Promise<{ items: GateWaiverDto[] }> {
  return requestJson('/api/v1/verify/gate/waivers');
}

export function createWaiver(body: {
  scopeKind: 'coverage' | 'set' | 'test';
  scopeKey: string;
  reason: string;
  expires?: string;
}): Promise<GateWaiverDto> {
  return requestJson<GateWaiverDto>('/api/v1/verify/gate/waivers', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function revokeWaiver(id: string, reason: string): Promise<GateWaiverDto> {
  return requestJson<GateWaiverDto>(`/api/v1/verify/gate/waivers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

/** Poll job tới done/error/cancelled (trần 120 s). */
export async function pollJob(jobId: string): Promise<{ state: string; result?: Record<string, unknown> }> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const body = await requestJson<{ job: { state: string }; result?: Record<string, unknown> }>(
      `/api/v1/jobs/${encodeURIComponent(jobId)}/result`,
    );
    if (['done', 'error', 'cancelled'].includes(body.job.state)) {
      return {
        state: body.job.state,
        ...(body.result !== undefined ? { result: body.result } : {}),
      };
    }
    if (Date.now() > deadline) throw new Error(`job ${jobId} chưa xong (${body.job.state})`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

export async function downloadRunArtifact(id: string, kind: 'results' | 'report' | 'junit'): Promise<void> {
  const res = await fetch(`/api/v1/verify/runs/${encodeURIComponent(id)}/artifacts/${kind}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new VerifyRunsApiError(res.status, 'VF-E017', res.statusText);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = kind === 'results' ? `${id}-results.json` : kind === 'report' ? `${id}-report.html` : `${id}-junit.xml`;
  a.click();
  URL.revokeObjectURL(url);
}
