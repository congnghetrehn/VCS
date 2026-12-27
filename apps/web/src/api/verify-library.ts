// Client REST /api/v1/verify/library* — @vcs/web (M6 §9.1, P6.3.1).
// Lỗi server là Diagnostic VF-* hiện nguyên mã+message (409 etag…).
import type {
  ScenarioCopyBody,
  ScenarioCopyResponse,
  ScenarioLibraryResponse,
  ScenarioPreviewBody,
  ScenarioPreviewResponse,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  ScenarioCopyResponse,
  ScenarioLibraryResponse,
  ScenarioPreviewResponse,
};

export class VerifyLibraryApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'VerifyLibraryApiError';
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
    throw new VerifyLibraryApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'VF-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchScenarioLibrary(): Promise<ScenarioLibraryResponse> {
  return requestJson<ScenarioLibraryResponse>('/api/v1/verify/library');
}

export function previewScenario(body: ScenarioPreviewBody): Promise<ScenarioPreviewResponse> {
  return requestJson<ScenarioPreviewResponse>('/api/v1/verify/library/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function copyScenario(body: ScenarioCopyBody): Promise<ScenarioCopyResponse> {
  return requestJson<ScenarioCopyResponse>('/api/v1/verify/library/copy', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
