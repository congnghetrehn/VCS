// Client REST /api/v1/alarms/* — @vcs/web (M6 §10.2, P6.4.1).
// UI chỉ qua API (guardrail Electron); lỗi server là Diagnostic.
import type { AlarmsFile, AlarmStatisticsConfig, Diagnostic } from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export interface AlarmViewItem {
  id: string;
  state: 'normal' | 'active-unack' | 'active-ack' | 'cleared-unack';
  condition: boolean;
  suppressed: boolean;
  shelvedUntilMs: number | null;
  activeSinceMs: number | null;
  lastValue: number | boolean | null;
  type: string;
  class: string;
  priority: number;
  message: { vi: string; en: string };
  ackRequired: boolean;
  shelvable: boolean;
  equipment?: string;
  unit?: string;
  limit?: number;
}

export interface AlarmSnapshot {
  alarms: AlarmViewItem[];
  counts: {
    activeUnack: number;
    activeAck: number;
    clearedUnack: number;
    shelved: number;
    suppressed: number;
  };
  simMs: number;
  etag: string | null;
  diagnostics: Diagnostic[];
}

export class AlarmApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'AlarmApiError';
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
    throw new AlarmApiError(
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

export function fetchAlarms(): Promise<AlarmSnapshot> {
  return requestJson<AlarmSnapshot>('/api/v1/alarms');
}

export function ackAlarm(id: string): Promise<{ ok: boolean; snapshot: AlarmSnapshot }> {
  return postJson(`/api/v1/alarms/${encodeURIComponent(id)}/ack`, {});
}

export function shelveAlarm(
  id: string,
  durationMs: number,
): Promise<{ ok: boolean; snapshot: AlarmSnapshot }> {
  return postJson(`/api/v1/alarms/${encodeURIComponent(id)}/shelve`, { durationMs });
}

export function unshelveAlarm(id: string): Promise<{ ok: boolean; snapshot: AlarmSnapshot }> {
  return postJson(`/api/v1/alarms/${encodeURIComponent(id)}/unshelve`, {});
}

/** Giá trị `@ALM:<id>.<field>` theo tên ref cho biểu thức HMI/run (P6.4.2). */
export function alarmExprValues(snap: AlarmSnapshot): Map<string, string | boolean> {
  const out = new Map<string, string | boolean>();
  for (const a of snap.alarms) {
    out.set(`@ALM:${a.id}.state`, a.state);
    out.set(`@ALM:${a.id}.active`, a.state === 'active-unack' || a.state === 'active-ack');
    out.set(`@ALM:${a.id}.unack`, a.state === 'active-unack' || a.state === 'cleared-unack');
    out.set(`@ALM:${a.id}.condition`, a.condition);
    out.set(`@ALM:${a.id}.suppressed`, a.suppressed);
    out.set(`@ALM:${a.id}.shelved`, a.shelvedUntilMs !== null);
  }
  return out;
}

// --- P6.4.2: bulk/config/stats/history/suggest/export ---

export interface AlarmBulkResult {
  results: Array<{ id: string; ok: boolean; error?: Diagnostic }>;
  snapshot: AlarmSnapshot;
}

export interface AlarmHistoryItem {
  id: number;
  alarmId: string;
  kind: string;
  fromState: string;
  toState: string;
  simMs: number;
  wallAt: string;
  actor?: string | null;
  role?: string | null;
  value?: number | boolean;
  detail?: string | null;
}

export interface AlarmConfigView {
  file: AlarmsFile;
  etag: string | null;
  statistics: AlarmStatisticsConfig;
}

export interface AlarmStatsView {
  config: AlarmStatisticsConfig;
  simMs: number;
  historyTruncated: boolean;
  historyPoints: number;
  rows: Array<{
    id: string;
    class: string;
    state: string;
    activations: number;
    transitions: number;
    maxTransitionsInWindow: number;
    chattering: boolean;
    standing: boolean;
    standingMs: number | null;
    lastActivatedMs: number | null;
  }>;
  chatteringIds: string[];
  standingIds: string[];
  flood: { isFlood: boolean; peakActivations: number; peakWindowStartMs: number | null };
  byClass: Record<string, { total: number; active: number; unack: number }>;
  totals: { activations: number; transitions: number; acknowledged: number; shelved: number };
}

export interface AlarmSuggestionView {
  def: AlarmsFile['alarms'][number];
  evidence: string;
  sourceKind: 'tag' | 'ce';
  conflict?: string;
}

export interface AlarmSuggestView {
  suggestions: AlarmSuggestionView[];
  classesToAdd: AlarmsFile['classes'];
  etag: string | null;
  ceLoaded: boolean;
}

export function bulkAckAlarms(ids: string[]): Promise<AlarmBulkResult> {
  return postJson('/api/v1/alarms/bulk/ack', { ids });
}

export function bulkShelveAlarms(ids: string[], durationMs: number): Promise<AlarmBulkResult> {
  return postJson('/api/v1/alarms/bulk/shelve', { ids, durationMs });
}

export function bulkUnshelveAlarms(ids: string[]): Promise<AlarmBulkResult> {
  return postJson('/api/v1/alarms/bulk/unshelve', { ids });
}

export function fetchAlarmHistory(query: string): Promise<{
  items: AlarmHistoryItem[];
  total: number;
  truncated: boolean;
}> {
  return requestJson(`/api/v1/alarms/history?${query}`);
}

export function fetchAlarmStats(): Promise<AlarmStatsView> {
  return requestJson('/api/v1/alarms/stats');
}

export function fetchAlarmConfig(): Promise<AlarmConfigView> {
  return requestJson('/api/v1/alarms/config');
}

export function putAlarmConfig(
  config: unknown,
  expectedEtag: string | null,
): Promise<{ ok: boolean; etag: string; snapshot: AlarmSnapshot }> {
  return requestJson('/api/v1/alarms/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config, expectedEtag }),
  });
}

export function fetchAlarmSuggest(): Promise<AlarmSuggestView> {
  return requestJson('/api/v1/alarms/suggest');
}

export function commitAlarmSuggest(
  selected: string[],
  expectedEtag: string | null,
): Promise<{ ok: boolean; committed: string[]; etag: string }> {
  return postJson('/api/v1/alarms/suggest/commit', { selected, expectedEtag });
}

/** Tải xuất lịch sử CSV/JSON (kèm auth) thành file tải xuống. */
export async function downloadAlarmHistory(
  format: 'csv' | 'json',
  query: string,
): Promise<{ total: number; truncated: boolean }> {
  const res = await fetch(`/api/v1/alarms/history/export?format=${format}&${query}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new AlarmApiError(res.status, 'WA-E001', res.statusText);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `alarms-history.${format}`;
  a.click();
  URL.revokeObjectURL(url);
  // Trần xuất phải lộ ra UI (gate P6.4.2): CSV không mang cờ
  // truncated trong thân file, chỉ header x-vcs-* của server.
  return {
    total: Number(res.headers.get('x-vcs-total') ?? '0'),
    truncated: res.headers.get('x-vcs-truncated') === 'true',
  };
}
