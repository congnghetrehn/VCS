// Client REST HMI workspace/symbol/operator-log — @vcs/web (P6.4.3).
// UI chỉ qua API (guardrail Electron: API base/token cấu hình, không
// đọc file trực tiếp); lỗi server là Diagnostic có mã.
import type { Diagnostic } from '@vcs/schemas';
import type { HmiConfig, HmiScreen, HmiSymbol } from '@vcs/hmi';
import { loadToken } from '../shell/ws-v2-client.js';

export interface HmiScreenUsageWire {
  id: string;
  title: string;
  etag: string;
  isStartScreen: boolean;
  widgetCount: number;
  symbolsUsed: string[];
  navigatesTo: string[];
  navigatedFrom: string[];
  unreachable: boolean;
  screen: HmiScreen;
}

export interface HmiSymbolUsageWire {
  id: string;
  title: string;
  category: string;
  source: 'standard' | 'project';
  overridesStandard: boolean;
  etag: string | null;
  usedIn: string[];
  symbol: HmiSymbol;
}

export interface HmiWorkspaceWire {
  config: HmiConfig | null;
  startScreenId: string | null;
  screens: HmiScreenUsageWire[];
  symbols: HmiSymbolUsageWire[];
  errors: Diagnostic[];
}

export interface HmiSymbolImportResult {
  symbol: HmiSymbol;
  etag: string;
  created: boolean;
  overridesStandard: boolean;
  report: { elementCount: number; internalIds: string[]; unwrappedDocument: boolean };
}

export interface OperatorLogItem {
  id: number;
  actor: string;
  role: string;
  kind: string;
  tag: string;
  value: boolean | number | string;
  screenId: string | null;
  simMs: number;
  wallAt: string;
}

export interface OperatorLogPage {
  items: OperatorLogItem[];
  total: number;
  truncated: boolean;
}

export class HmiWorkspaceApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostics: Diagnostic[];
  readonly etag: string | undefined;
  constructor(status: number, code: string, message: string, diagnostics: Diagnostic[] = [], etag?: string) {
    super(`${code}: ${message}`);
    this.name = 'HmiWorkspaceApiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
    this.etag = etag;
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
    throw new HmiWorkspaceApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'HMI-E007',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
      Array.isArray(rec['diagnostics']) ? (rec['diagnostics'] as Diagnostic[]) : [],
      typeof rec['etag'] === 'string' ? rec['etag'] : undefined,
    );
  }
  return body as T;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export function fetchHmiWorkspace(): Promise<HmiWorkspaceWire> {
  return requestJson<HmiWorkspaceWire>('/api/v1/hmi/workspace');
}

export interface ImportSymbolInput {
  id: string;
  title: string;
  category: string;
  svg: string;
  overwrite?: boolean;
  expectedEtag?: string | null;
}

export function importHmiSymbol(input: ImportSymbolInput): Promise<HmiSymbolImportResult> {
  return requestJson<HmiSymbolImportResult>('/api/v1/hmi/symbols/import', jsonInit('POST', input));
}

export function updateHmiSymbol(
  id: string,
  input: {
    title: string;
    category: string;
    inputs: HmiSymbol['inputs'];
    states: HmiSymbol['states'];
    expectedEtag: string;
  },
): Promise<{ symbol: HmiSymbol; etag: string }> {
  return requestJson(`/api/v1/hmi/symbols/${encodeURIComponent(id)}`, jsonInit('PUT', input));
}

export function deleteHmiSymbol(id: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/v1/hmi/symbols/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface OperatorLogFilter {
  actor?: string;
  role?: string;
  kind?: string;
  tag?: string;
  limit?: number;
  offset?: number;
}

function filterQuery(filter: OperatorLogFilter): string {
  const q = new URLSearchParams();
  if (filter.actor !== undefined && filter.actor !== '') q.set('actor', filter.actor);
  if (filter.role !== undefined && filter.role !== '') q.set('role', filter.role);
  if (filter.kind !== undefined && filter.kind !== '') q.set('kind', filter.kind);
  if (filter.tag !== undefined && filter.tag !== '') q.set('tag', filter.tag);
  if (filter.limit !== undefined) q.set('limit', String(filter.limit));
  if (filter.offset !== undefined) q.set('offset', String(filter.offset));
  const s = q.toString();
  return s === '' ? '' : `?${s}`;
}

export function fetchOperatorLog(filter: OperatorLogFilter): Promise<OperatorLogPage> {
  return requestJson<OperatorLogPage>(`/api/v1/hmi/operator-log${filterQuery(filter)}`);
}

export async function exportOperatorLog(
  filter: OperatorLogFilter,
  format: 'csv' | 'json',
): Promise<{ blob: Blob; truncated: boolean; total: number }> {
  const q = filterQuery(filter);
  const sep = q === '' ? '?' : '&';
  const res = await fetch(`/api/v1/hmi/operator-log/export${q}${sep}format=${format}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new HmiWorkspaceApiError(res.status, 'HMI-E007', res.statusText);
  }
  return {
    blob: await res.blob(),
    truncated: res.headers.get('x-vcs-truncated') === 'true',
    total: Number(res.headers.get('x-vcs-total') ?? '0'),
  };
}

export function deleteOperatorLog(input: {
  beforeId?: number;
  beforeWallAt?: string;
  reason: string;
  confirm: true;
}): Promise<{ ok: boolean; deleted: number }> {
  return requestJson('/api/v1/hmi/operator-log/delete', jsonInit('POST', input));
}
