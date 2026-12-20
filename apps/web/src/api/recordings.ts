// Client REST /api/v1/run/recordings + history — @vcs/web (M6 §8.3/§8.4,
// P6.2.1). Lỗi server là Diagnostic hiện nguyên mã+message.
import type { RecordingSummary, ReplayResult } from '@vcs/schemas';
import { loadToken } from '../shell/ws-v2-client.js';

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
    ...(actor !== undefined ? { 'x-vcs-actor': actor } : {}),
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
