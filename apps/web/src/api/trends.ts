// Client REST trend/history — @vcs/web (P6.4.4). UI chỉ qua API
// (guardrail Electron); lỗi server là Diagnostic có mã HMI-E008.
import type { Diagnostic } from '@vcs/schemas';
import type { TrendsFile } from '@vcs/hmi';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export interface HistorySeriesWire {
  tag: string;
  points: Array<{ t: number; v: number }>;
  totalInRange: number;
  downsampled: boolean;
}

export interface HistoryQueryWire {
  epoch: number | null;
  sampleMs: number;
  method: 'lttb' | 'minmax';
  series: HistorySeriesWire[];
}

export interface TrendsConfigWire {
  file: TrendsFile;
  etag: string | null;
  stats: {
    totalSamples: number;
    latestEpoch: number | null;
    minSimMs: number | null;
    maxSimMs: number | null;
  };
  epochs: Array<{ epoch: number; reason: string; startedWallAt: string }>;
  diagnostics: Diagnostic[];
}

export class TrendsApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, code: string, message: string, diagnostics: Diagnostic[] = []) {
    super(`${code}: ${message}`);
    this.name = 'TrendsApiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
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
    throw new TrendsApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'HMI-E008',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
      Array.isArray(rec['diagnostics']) ? (rec['diagnostics'] as Diagnostic[]) : [],
    );
  }
  return body as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export function fetchTrendsConfig(): Promise<TrendsConfigWire> {
  return requestJson<TrendsConfigWire>('/api/v1/hmi/trends');
}

export function saveTrendsConfig(
  file: TrendsFile,
  expectedEtag: string | null,
): Promise<{ ok: boolean; etag: string; config: TrendsConfigWire }> {
  return requestJson('/api/v1/hmi/trends', jsonInit('PUT', { expectedEtag, file }));
}

export interface HistoryQueryInput {
  tags: readonly string[];
  fromMs: number;
  toMs: number;
  maxPoints?: number;
  method?: 'lttb' | 'minmax';
  epoch?: number | undefined;
}

function historyQueryString(input: HistoryQueryInput, withDownsample: boolean): string {
  const q = new URLSearchParams({
    // Nhiều pen cùng một tag (khác trục/style) là hợp lệ; API từ
    // chối tags trùng nên client khử trùng (gate P6.4.4).
    tags: [...new Set(input.tags)].join(','),
    fromMs: String(input.fromMs),
    toMs: String(input.toMs),
  });
  if (withDownsample) {
    q.set('maxPoints', String(input.maxPoints ?? 1000));
    q.set('method', input.method ?? 'lttb');
  }
  if (input.epoch !== undefined) q.set('epoch', String(input.epoch));
  return q.toString();
}

export function fetchHistory(input: HistoryQueryInput): Promise<HistoryQueryWire> {
  return requestJson<HistoryQueryWire>(`/api/v1/history?${historyQueryString(input, true)}`);
}

export async function exportHistoryCsv(
  input: HistoryQueryInput,
): Promise<{ blob: Blob; truncated: boolean; rows: number }> {
  const res = await fetch(`/api/v1/history/export?${historyQueryString(input, false)}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new TrendsApiError(res.status, 'HMI-E008', res.statusText);
  return {
    blob: await res.blob(),
    truncated: res.headers.get('x-vcs-truncated') === 'true',
    rows: Number(res.headers.get('x-vcs-total') ?? '0'),
  };
}

export function deleteHistory(input: {
  confirm: true;
  reason: string;
  beforeEpoch?: number;
  beforeSimMs?: number;
  epoch?: number;
  applyRetention?: boolean;
}): Promise<{ ok: boolean; deleted: number }> {
  return requestJson('/api/v1/history/delete', jsonInit('POST', input));
}

/** Tên tag bool/số cho pen picker (tag chuỗi không có lịch sử số). */
export async function fetchTagNames(): Promise<string[]> {
  const body = await requestJson<{ tags: Array<{ name: string; type?: string }> }>(
    '/api/v1/tags',
  );
  return body.tags.filter((t) => t.type !== 'String').map((t) => t.name);
}
