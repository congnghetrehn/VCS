// Client REST /api/v1/run/recordings + history — @vcs/web (M6 §8.3/§8.4,
// P6.2.1). Lỗi server là Diagnostic hiện nguyên mã+message.
import type { RecordingSummary, ReplayResult } from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type { RecordingSummary, ReplayResult };

export interface RecordingsPage {
  items: RecordingSummary[];
  total: number;
  activeId?: string;
}

export interface HistoryResponse {
  tag: string;
  method: 'lttb' | 'minmax';
  points: Array<{ t: number; v: number }>;
  totalInRange: number;
  downsampled: boolean;
  droppedTotal: number;
}

export class RecordingsApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'RecordingsApiError';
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
    headers: { ...authHeaders(), ...((init?.headers ?? {}) as Record<string, string>) },
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text === '' ? {} : (JSON.parse(text) as unknown);
  } catch {
    body = {};
  }
  if (!res.ok) {
    const rec = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new RecordingsApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function fetchRecordings(): Promise<RecordingsPage> {
  return requestJson<RecordingsPage>('/api/v1/run/recordings?limit=100');
}

export function startRecording(label?: string): Promise<RecordingSummary> {
  return postJson<RecordingSummary>(
    '/api/v1/run/recordings/start',
    label !== undefined && label !== '' ? { label } : {},
  );
}

export function stopRecording(): Promise<RecordingSummary> {
  return postJson<RecordingSummary>('/api/v1/run/recordings/stop', {});
}

export function replayRecording(id: string): Promise<{ job: { id: string; state: string } }> {
  return postJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/replay`, {});
}

export function fetchReplayResult(id: string): Promise<{ result: ReplayResult | null }> {
  return requestJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/replay-result`);
}

export function deleteRecording(id: string): Promise<{ ok: true; id: string }> {
  return requestJson(`/api/v1/run/recordings/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchJobState(id: string): Promise<{ id: string; state: string; progress: number }> {
  return requestJson(`/api/v1/jobs/${encodeURIComponent(id)}`);
}

export function fetchHistory(
  tag: string,
  maxPoints = 500,
  method: 'lttb' | 'minmax' = 'lttb',
): Promise<HistoryResponse> {
  return requestJson(
    `/api/v1/run/history?tag=${encodeURIComponent(tag)}&maxPoints=${String(maxPoints)}&method=${method}`,
  );
}

// --- P6.2.5 chi tiết/scrub/derive/seek/export/to-test ---------------------------

export interface RecordingTraceMeta {
  artifactId?: string;
  provenance: 'recorded' | 'derived-replay';
  deterministic: boolean;
  expectedHash?: string;
  actualHash?: string;
  status?: 'matched' | 'best-effort' | 'mismatch';
  stepMs: number;
  startSimTimeMs: number;
  totalSteps: number;
  pointCount: number;
  tags: Array<{ name: string; kind: 'bool' | 'number' }>;
  coverage: {
    capturedTags: number;
    skippedStringTags: string[];
    skippedMdbTags: string[];
    droppedTotal: number;
  };
}

export interface RecordingDetail extends RecordingSummary {
  projectName?: string;
  startSimTimeMs?: number;
  endSimTimeMs?: number;
  controllers?: Array<{ id: string; kind: string; deterministic: boolean }>;
  trace: RecordingTraceMeta | null;
  lastReplay: ReplayResult | null;
}

export interface JournalEventView {
  seq: number;
  offset: number;
  simTimeMs: number;
  source: string;
  applied: string;
  kind: string;
  [key: string]: unknown;
}

export interface TraceSeriesResponse {
  meta: RecordingTraceMeta;
  series: Array<{
    tag: string;
    kind: 'bool' | 'number';
    points: Array<{ tag: string; offset: number; simTimeMs: number; value: boolean | number }>;
    totalPoints: number;
    downsampled: boolean;
  }>;
}

export interface RecordingStateResponse {
  offset: number;
  simTimeMs: number;
  provenance: string;
  status?: string;
  values: Array<{
    tag: string;
    kind: 'bool' | 'number';
    value: boolean | number | null;
    pointOffset: number | null;
    simTimeMs: number | null;
  }>;
  unknownTags: string[];
}

export interface ExpectationCandidateView {
  id: string;
  tag: string;
  kind: 'within' | 'never' | 'assert';
  expr: string;
  withinMs: number;
  forMs?: number;
  offset: number;
  simTimeMs: number;
  before: boolean | number | null;
  after: boolean | number;
  relatedSeqs: number[];
  evidence: string;
  provenance: string;
  defaultSelected: boolean;
  score: number;
}

export interface ToTestBody {
  slug: string;
  title?: string;
  expectations: Array<{
    id?: string;
    kind: 'within' | 'never' | 'assert';
    expr: string;
    withinMs?: number;
    forMs?: number;
    message?: string;
    offset?: number;
  }>;
  pulseSeqs: number[];
  faultClearEquipment: Record<string, string>;
  isolation: 'baseline' | 'reset' | 'none';
}

export interface ToTestPreview {
  recordingId: string;
  testId: string;
  yaml: string;
  warnings: Array<{ code: string; seq?: number; message: string }>;
  blocked: Array<{ code: string; seq?: number; message: string }>;
  candidates: ExpectationCandidateView[];
  setupSuggestions: string[];
  provenance: string;
  hasTrace: boolean;
  passed: boolean;
  preview: {
    summary: Record<string, number>;
    resultsHash: string;
    tests: Array<{
      id: string;
      status: string;
      expectations: Array<{ id: string; kind: string; expr: string; status: string }>;
    }>;
  } | null;
}

export function fetchRecordingDetail(id: string): Promise<RecordingDetail> {
  return requestJson(`/api/v1/run/recordings/${encodeURIComponent(id)}`);
}

export function fetchRecordingEvents(
  id: string,
  query: { kind?: string; search?: string; limit?: number } = {},
): Promise<{ items: JournalEventView[]; total: number }> {
  const params = new URLSearchParams();
  if (query.kind !== undefined && query.kind !== '') params.set('kind', query.kind);
  if (query.search !== undefined && query.search !== '') params.set('search', query.search);
  params.set('limit', String(query.limit ?? 200));
  return requestJson(
    `/api/v1/run/recordings/${encodeURIComponent(id)}/events?${params.toString()}`,
  );
}

export function fetchRecordingTrace(
  id: string,
  tags: readonly string[],
  maxPoints = 2000,
): Promise<TraceSeriesResponse> {
  const params = new URLSearchParams({ maxPoints: String(maxPoints) });
  if (tags.length > 0) params.set('tags', tags.join(','));
  return requestJson(
    `/api/v1/run/recordings/${encodeURIComponent(id)}/trace?${params.toString()}`,
  );
}

export function fetchRecordingState(
  id: string,
  offset: number,
  tags: readonly string[],
): Promise<RecordingStateResponse> {
  const params = new URLSearchParams({ offset: String(offset) });
  if (tags.length > 0) params.set('tags', tags.join(','));
  return requestJson(
    `/api/v1/run/recordings/${encodeURIComponent(id)}/state?${params.toString()}`,
  );
}

export function deriveRecordingTrace(
  id: string,
  confirmExternal: boolean,
): Promise<{ job: { id: string; state: string } }> {
  return postJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/derive-trace`, {
    confirmExternal,
  });
}

export function seekRecording(
  id: string,
  offset: number,
  confirmExternal: boolean,
): Promise<{ job: { id: string; state: string } }> {
  return postJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/seek`, {
    offset,
    confirm: true,
    confirmExternal,
  });
}

export function previewToTest(
  id: string,
  body: ToTestBody,
): Promise<{ job: { id: string; state: string } }> {
  return postJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/to-test/preview`, body);
}

export function saveToTest(
  id: string,
  body: ToTestBody & { etag?: string; requirePreviewPass: boolean },
): Promise<{ path: string; etag: string; testId: string; passed: boolean }> {
  return postJson(`/api/v1/run/recordings/${encodeURIComponent(id)}/to-test`, body);
}

/** Chờ job xong rồi lấy result artifact JSON (derive/seek/preview). */
export async function waitJobResult<T>(jobId: string): Promise<T> {
  for (let i = 0; i < 1200; i += 1) {
    const state = await fetchJobState(jobId);
    if (state.state === 'done') {
      const out = await requestJson<{ result: T }>(
        `/api/v1/jobs/${encodeURIComponent(jobId)}/result`,
      );
      return out.result;
    }
    if (state.state === 'error' || state.state === 'cancelled') {
      const out = await requestJson<{ job: { error?: { code: string; message: string } } }>(
        `/api/v1/jobs/${encodeURIComponent(jobId)}/result`,
      ).catch(() => undefined);
      const err = out?.job.error;
      throw new RecordingsApiError(
        422,
        err?.code ?? 'JOB-E003',
        err?.message ?? `job ${state.state}`,
      );
    }
    await new Promise((r) => { setTimeout(r, 500); });
  }
  throw new RecordingsApiError(408, 'JOB-E003', 'job quá thời gian chờ');
}

/** Tải export (CSV/recording/YAML) kèm auth, trả blob + tên file. */
export async function downloadRecordingExport(
  id: string,
  format: 'csv' | 'recording' | 'yaml',
): Promise<void> {
  const res = await fetch(
    `/api/v1/run/recordings/${encodeURIComponent(id)}/export?format=${format}`,
    { headers: authHeaders() },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new RecordingsApiError(res.status, 'REC-E001', text.slice(0, 300));
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = match?.[1] ?? `${id}-export`;
  a.click();
  URL.revokeObjectURL(url);
}
