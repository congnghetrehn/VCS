// Client REST /api/v1/run/layouts — @vcs/web (M6 §8.2, P6.2.3 Q3).
// Lỗi server là Diagnostic hiện nguyên mã+message (etag lệch 409).
import type { RunLayoutsFile, RunLayoutsResponse } from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type { RunLayoutsFile, RunLayoutsResponse };

export class RunLayoutsApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'RunLayoutsApiError';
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
    throw new RunLayoutsApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchRunLayouts(): Promise<RunLayoutsResponse> {
  return requestJson<RunLayoutsResponse>('/api/v1/run/layouts');
}

export interface SaveRunLayoutsResult {
  ok: true;
  layouts: RunLayoutsFile;
  etag: string;
  diagnostics: RunLayoutsResponse['diagnostics'];
}

export function saveRunLayouts(
  layouts: RunLayoutsFile,
  etag: string | null,
): Promise<SaveRunLayoutsResult> {
  return requestJson<SaveRunLayoutsResult>('/api/v1/run/layouts', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ layouts, etag }),
  });
}
