// Client REST /api/v1/fat/* — @vcs/web (M6 §9.8/§9.10, P6.3.7).
// Lỗi server là Diagnostic FAT-*/PUN-* hiện nguyên mã+message;
// server ép quyền vai trò.
import type {
  FatDashboardDto,
  FatDeviationDto,
  FatEvidenceRef,
  FatImportPreviewDto,
  FatProcedureDetailDto,
  FatProcedureDto,
  FatPunchDto,
  FatResultDto,
  FatSessionDetailDto,
  FatSessionDto,
} from '@vcs/schemas';
import { loadToken } from '../shell/ws-v2-client.js';

export type {
  FatDashboardDto,
  FatDeviationDto,
  FatEvidenceRef,
  FatImportPreviewDto,
  FatProcedureDetailDto,
  FatProcedureDto,
  FatPunchDto,
  FatResultDto,
  FatSessionDetailDto,
  FatSessionDto,
};

export class FatApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'FatApiError';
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
    throw new FatApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'FAT-E019',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

export function fetchFatProcedures(): Promise<{ items: FatProcedureDto[] }> {
  return requestJson('/api/v1/fat/procedures');
}

export function fetchFatProcedure(id: string): Promise<FatProcedureDetailDto> {
  return requestJson(`/api/v1/fat/procedures/${encodeURIComponent(id)}`);
}

export function validateFatProcedure(
  procedure: unknown,
): Promise<{ valid: boolean; diagnostics: Array<{ code: string; severity: string; message: string }> }> {
  return post('/api/v1/fat/procedures/validate', { procedure });
}

export function saveFatProcedure(
  procedure: unknown,
  etag: string | null,
): Promise<FatProcedureDetailDto> {
  return post('/api/v1/fat/procedures', { procedure, etag });
}

export function deleteFatProcedure(id: string, etag: string): Promise<{ deleted: string }> {
  return requestJson(
    `/api/v1/fat/procedures/${encodeURIComponent(id)}?etag=${encodeURIComponent(etag)}`,
    { method: 'DELETE' },
  );
}

export function importFatPreview(body: Record<string, unknown>): Promise<FatImportPreviewDto> {
  return post('/api/v1/fat/import/preview', body);
}

export function importFatCommit(
  token: string,
  etag: string | null,
): Promise<FatProcedureDetailDto> {
  return post('/api/v1/fat/import/commit', { token, etag });
}

export function fetchFatDashboard(): Promise<FatDashboardDto> {
  return requestJson('/api/v1/fat/dashboard');
}

export function fetchFatSessions(): Promise<{ items: FatSessionDto[] }> {
  return requestJson('/api/v1/fat/sessions');
}

export function fetchFatSession(id: string): Promise<FatSessionDetailDto> {
  return requestJson(`/api/v1/fat/sessions/${encodeURIComponent(id)}`);
}

export function createFatSession(body: Record<string, unknown>): Promise<FatSessionDetailDto> {
  return post('/api/v1/fat/sessions', body);
}

export function transitionFatSession(
  id: string,
  to: string,
  body: Record<string, unknown> = {},
): Promise<FatSessionDetailDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(id)}/${to}`, body);
}

export function writeFatResult(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatResultDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/results`, body);
}

export function createFatDeviation(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatDeviationDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/deviations`, body);
}

export function decideFatDeviation(
  id: string,
  body: Record<string, unknown>,
): Promise<FatDeviationDto> {
  return post(`/api/v1/fat/deviations/${encodeURIComponent(id)}/decide`, body);
}

export function fetchFatPunch(filter: {
  status?: string;
  severity?: string;
}): Promise<{ items: FatPunchDto[] }> {
  const q = new URLSearchParams();
  if (filter.status !== undefined && filter.status !== '') q.set('status', filter.status);
  if (filter.severity !== undefined && filter.severity !== '') q.set('severity', filter.severity);
  const qs = q.toString();
  return requestJson(`/api/v1/fat/punch${qs === '' ? '' : `?${qs}`}`);
}

export function fetchFatPunchItem(id: string): Promise<FatPunchDto> {
  return requestJson(`/api/v1/fat/punch/${encodeURIComponent(id)}`);
}

export function createFatPunch(body: Record<string, unknown>): Promise<FatPunchDto> {
  return post('/api/v1/fat/punch', body);
}

export function transitionFatPunch(
  id: string,
  body: Record<string, unknown>,
): Promise<FatPunchDto> {
  return post(`/api/v1/fat/punch/${encodeURIComponent(id)}/transition`, body);
}

export function commentFatPunch(id: string, comment: string): Promise<FatPunchDto> {
  return post(`/api/v1/fat/punch/${encodeURIComponent(id)}/comment`, { comment });
}

/** Đọc file thành base64 (evidence/import) không qua FileReader async lồng. */
export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(binary);
}
