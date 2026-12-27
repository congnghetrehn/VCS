// Client REST /api/v1/verify/generate*|coverage|config — @vcs/web
// (M6 §9.2/§9.5, P6.3.3). Lỗi server là Diagnostic VF-* hiện nguyên
// mã+message (409 token/etag, 422 VF-E011…).
import type {
  CoverageResponse,
  GenerateApplyResponse,
  GenerateOptions,
  GenerateOptionsResponse,
  GeneratePreviewResponse,
  VerifyConfig,
  VerifyConfigResponse,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  CoverageResponse,
  GenerateApplyResponse,
  GenerateOptions,
  GenerateOptionsResponse,
  GeneratePreviewResponse,
  VerifyConfig,
  VerifyConfigResponse,
};

export class VerifyGenerateApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'VerifyGenerateApiError';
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
    const rec =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new VerifyGenerateApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'VF-E010',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchGenerateOptions(): Promise<GenerateOptionsResponse> {
  return requestJson<GenerateOptionsResponse>('/api/v1/verify/generate/options');
}

export function previewGenerate(
  options: GenerateOptions,
): Promise<GeneratePreviewResponse> {
  return requestJson<GeneratePreviewResponse>('/api/v1/verify/generate/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(options),
  });
}

export function applyGenerate(body: {
  options: GenerateOptions;
  token: string;
  overwrite: string[];
  delete: string[];
}): Promise<GenerateApplyResponse> {
  return requestJson<GenerateApplyResponse>('/api/v1/verify/generate/apply', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function fetchCoverage(): Promise<CoverageResponse> {
  return requestJson<CoverageResponse>('/api/v1/verify/coverage');
}

export function fetchVerifyConfig(): Promise<VerifyConfigResponse> {
  return requestJson<VerifyConfigResponse>('/api/v1/verify/config');
}

export function saveVerifyConfig(
  config: VerifyConfig,
  etag: string | null,
): Promise<VerifyConfigResponse> {
  return requestJson<VerifyConfigResponse>('/api/v1/verify/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config, etag }),
  });
}

/** Tải file export coverage qua blob (giữ header xác thực vai). */
export async function downloadCoverage(format: 'csv' | 'xlsx'): Promise<void> {
  const res = await fetch(`/api/v1/verify/coverage/export?format=${format}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new VerifyGenerateApiError(res.status, 'VF-E010', res.statusText);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `coverage.${format}`;
  anchor.click();
  URL.revokeObjectURL(url);
}
