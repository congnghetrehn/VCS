// Client REST /api/v1/verify/equivalence/* — @vcs/web (M6 §9.7,
// P6.3.11). Lỗi server là Diagnostic EQ-* hiện nguyên mã+message;
// server ép quyền vai trò.
import type {
  EquivalenceDefinitionsDto,
  EquivalenceRunDetailDto,
  EquivalenceRunDto,
  EquivalenceSeriesDto,
  EquivalenceValidateDto,
  JobSummary,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  EquivalenceDefinitionsDto,
  EquivalenceRunDetailDto,
  EquivalenceRunDto,
  EquivalenceSeriesDto,
  EquivalenceValidateDto,
};

export class EquivalenceApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'EquivalenceApiError';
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
    const error =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new EquivalenceApiError(
      res.status,
      typeof error['code'] === 'string' ? error['code'] : 'EQ-E006',
      typeof error['message'] === 'string' ? error['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchEquivalenceDefinitions(): Promise<EquivalenceDefinitionsDto> {
  return requestJson('/api/v1/verify/equivalence/definitions');
}

export function validateEquivalence(input: {
  yaml?: string;
  definitionId?: string;
  save?: boolean;
}): Promise<EquivalenceValidateDto> {
  return requestJson('/api/v1/verify/equivalence/definitions/validate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function runEquivalence(definitionId: string): Promise<JobSummary> {
  return requestJson('/api/v1/verify/equivalence/run', {
    method: 'POST',
    body: JSON.stringify({ definitionId }),
  });
}

export function fetchEquivalenceJob(jobId: string): Promise<JobSummary> {
  return requestJson(`/api/v1/jobs/${encodeURIComponent(jobId)}`);
}

export function fetchEquivalenceRuns(): Promise<{ items: EquivalenceRunDto[]; total: number }> {
  return requestJson('/api/v1/verify/equivalence/runs');
}

export function fetchEquivalenceRun(runId: string): Promise<EquivalenceRunDetailDto> {
  return requestJson(`/api/v1/verify/equivalence/runs/${encodeURIComponent(runId)}`);
}

export function fetchEquivalenceSeries(
  runId: string,
  tag: string,
): Promise<EquivalenceSeriesDto> {
  return requestJson(
    `/api/v1/verify/equivalence/runs/${encodeURIComponent(runId)}/tags/${encodeURIComponent(tag)}/series`,
  );
}

export function acceptEquivalenceDifference(
  runId: string,
  input: { tag: string; fromMs?: number; toMs?: number; reason: string },
): Promise<EquivalenceRunDetailDto> {
  return requestJson(`/api/v1/verify/equivalence/runs/${encodeURIComponent(runId)}/accept`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export interface EquivalencePackageDto {
  artifactId: string;
  filename: string;
  draft: boolean;
  sha256: string;
  sizeBytes: number;
}

export function buildEquivalencePackage(
  runId: string,
  input: { draft?: boolean; includePdf?: boolean; language?: string },
): Promise<EquivalencePackageDto> {
  return requestJson(
    `/api/v1/verify/equivalence/runs/${encodeURIComponent(runId)}/package`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}
