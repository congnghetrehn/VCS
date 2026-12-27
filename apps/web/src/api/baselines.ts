// Client REST /api/v1/baselines + /api/v1/audit — @vcs/web
// (M6 §9.9, P6.3.6 Q1–Q3). Lỗi server là Diagnostic VF-* hiện
// nguyên mã+message; server ép quyền vai trò.
import type {
  AuditEntryDto,
  BaselineCompareDto,
  BaselineDetailDto,
  BaselineDirtyDto,
  BaselineDto,
  BaselinePreviewDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  AuditEntryDto,
  BaselineCompareDto,
  BaselineDetailDto,
  BaselineDirtyDto,
  BaselineDto,
  BaselinePreviewDto,
};

export class BaselinesApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'BaselinesApiError';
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
    throw new BaselinesApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'VF-E020',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchBaselines(): Promise<{ items: BaselineDto[]; dirty: BaselineDirtyDto }> {
  return requestJson('/api/v1/baselines');
}

export function fetchBaselineDirty(): Promise<BaselineDirtyDto> {
  return requestJson('/api/v1/baselines/dirty');
}

export function fetchBaselineDetail(id: string): Promise<BaselineDetailDto> {
  return requestJson(`/api/v1/baselines/${encodeURIComponent(id)}`);
}

export function previewBaseline(body: {
  programCode?: string;
}): Promise<BaselinePreviewDto> {
  return requestJson('/api/v1/baselines/preview', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function createBaseline(body: {
  label: string;
  notes?: string;
  programCode?: string;
}): Promise<BaselineDetailDto> {
  return requestJson('/api/v1/baselines', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function compareBaselines(a: string, b: string): Promise<BaselineCompareDto> {
  const q = new URLSearchParams({ a, b });
  return requestJson(`/api/v1/baselines/compare?${q.toString()}`);
}

export interface AuditPage {
  items: AuditEntryDto[];
  total: number;
  limit: number;
  offset: number;
}

export function fetchAudit(opts: {
  action?: string;
  entity?: string;
  actor?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}): Promise<AuditPage> {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(opts) as Array<[string, string | number | undefined]>) {
    if (value !== undefined && value !== '') q.set(key, String(value));
  }
  return requestJson(`/api/v1/audit?${q.toString()}`);
}

/** Tải file xuất audit (CSV/JSON) — server ghi audit.exported. */
export async function downloadAuditExport(
  format: 'csv' | 'json',
  filters: { action?: string; entity?: string; actor?: string; from?: string; to?: string },
): Promise<void> {
  const q = new URLSearchParams({ format });
  for (const [key, value] of Object.entries(filters) as Array<[string, string | undefined]>) {
    if (value !== undefined && value !== '') q.set(key, value);
  }
  const res = await fetch(`/api/v1/audit/export?${q.toString()}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new BaselinesApiError(res.status, 'VF-E020', res.statusText);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `audit.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
