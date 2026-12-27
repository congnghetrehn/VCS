// Client REST /api/v1/verify/sequences* — @vcs/web (M6 §9.4, P6.3.2).
// Lỗi server là Diagnostic SEQ-* hiện nguyên mã+message (409 etag…).
import type {
  SequenceDef,
  SequenceDetailResponse,
  SequenceListResponse,
  SequencePreviewResponse,
  SequenceSaveResponse,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  SequenceDef,
  SequenceDetailResponse,
  SequenceListResponse,
  SequencePreviewResponse,
  SequenceSaveResponse,
};

export class VerifySequencesApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'VerifySequencesApiError';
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
    throw new VerifySequencesApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'SEQ-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchSequences(): Promise<SequenceListResponse> {
  return requestJson<SequenceListResponse>('/api/v1/verify/sequences');
}

export function fetchSequence(id: string): Promise<SequenceDetailResponse> {
  return requestJson<SequenceDetailResponse>(
    `/api/v1/verify/sequences/${encodeURIComponent(id)}`,
  );
}

export function saveSequence(
  id: string,
  sequence: SequenceDef,
  etag: string | null,
): Promise<SequenceSaveResponse> {
  return requestJson<SequenceSaveResponse>(
    `/api/v1/verify/sequences/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sequence, etag }),
    },
  );
}

export function deleteSequence(
  id: string,
  etag: string,
): Promise<{ ok: true; id: string; path: string }> {
  return requestJson(`/api/v1/verify/sequences/${encodeURIComponent(id)}?etag=${encodeURIComponent(etag)}`, {
    method: 'DELETE',
  });
}

export function previewSequence(id: string): Promise<SequencePreviewResponse> {
  return requestJson<SequencePreviewResponse>(
    `/api/v1/verify/sequences/${encodeURIComponent(id)}/preview`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    },
  );
}
