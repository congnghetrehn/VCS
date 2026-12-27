// Client REST /api/v1/verify/builder/* — @vcs/web (M6 §9.3, P6.3.4).
// Lỗi server là Diagnostic VF-* hiện nguyên mã+message; detail kèm diff
// khi mất comment (VF-W005) để UI xác nhận trước khi lưu.
import type {
  BuilderDraftResult,
  BuilderParameterizeApplyResponse,
  BuilderParameterizeBody,
  BuilderParameterizePreview,
  BuilderSaveBody,
  BuilderSaveResponse,
  BuilderTestResponse,
  BuilderTestsResponse,
  BuilderValidateBody,
  BuilderValidateResponse,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  BuilderDraftResult,
  BuilderParameterizeApplyResponse,
  BuilderParameterizeBody,
  BuilderParameterizePreview,
  BuilderSaveResponse,
  BuilderTestResponse,
  BuilderTestsResponse,
  BuilderValidateResponse,
};

export class VerifyBuilderApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: unknown;
  constructor(status: number, code: string, message: string, detail?: unknown) {
    super(`${code}: ${message}`);
    this.name = 'VerifyBuilderApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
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
    const rec =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new VerifyBuilderApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'VF-E012',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
      rec['detail'],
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

export function fetchBuilderTests(): Promise<BuilderTestsResponse> {
  return requestJson<BuilderTestsResponse>('/api/v1/verify/builder/tests');
}

export function fetchBuilderTest(path: string, id: string): Promise<BuilderTestResponse> {
  return requestJson<BuilderTestResponse>(
    `/api/v1/verify/builder/test?path=${encodeURIComponent(path)}&id=${encodeURIComponent(id)}`,
  );
}

export function saveBuilderTest(body: BuilderSaveBody): Promise<BuilderSaveResponse> {
  return requestJson<BuilderSaveResponse>('/api/v1/verify/builder/test', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function deleteBuilderTest(
  path: string,
  id: string,
  etag: string,
): Promise<{ path: string; id: string; fileDeleted: boolean }> {
  return requestJson(
    `/api/v1/verify/builder/test?path=${encodeURIComponent(path)}&id=${encodeURIComponent(id)}&etag=${encodeURIComponent(etag)}`,
    { method: 'DELETE' },
  );
}

export function validateBuilder(body: BuilderValidateBody): Promise<BuilderValidateResponse> {
  return postJson<BuilderValidateResponse>('/api/v1/verify/builder/validate', body);
}

export function runBuilderDraft(body: {
  document: BuilderSaveBody['document'];
  timeoutMs: number;
}): Promise<{ jobId: string; draft: true; evidence: false }> {
  return postJson('/api/v1/verify/builder/run-draft', body);
}

export function cancelBuilderDraft(jobId: string): Promise<unknown> {
  return postJson(`/api/v1/verify/builder/run-draft/${encodeURIComponent(jobId)}/cancel`, {});
}

export function fetchBuilderDraftResult(
  jobId: string,
): Promise<{ job: { state: string }; result: BuilderDraftResult | null }> {
  return requestJson(`/api/v1/jobs/${encodeURIComponent(jobId)}/result`);
}

export function previewParameterize(
  body: BuilderParameterizeBody,
): Promise<BuilderParameterizePreview> {
  return postJson<BuilderParameterizePreview>(
    '/api/v1/verify/builder/parameterize/preview',
    body,
  );
}

export function applyParameterize(
  body: BuilderParameterizeBody,
): Promise<BuilderParameterizeApplyResponse> {
  return postJson<BuilderParameterizeApplyResponse>(
    '/api/v1/verify/builder/parameterize/apply',
    body,
  );
}
