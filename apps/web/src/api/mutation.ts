// Client REST /api/v1/verify/mutation/* — @vcs/web (M6 §9.12 V11,
// P6.3.12). Lỗi server là Diagnostic MUT-* hiện nguyên mã+message;
// server ép quyền vai trò.
import type {
  JobSummary,
  MutationListDto,
  MutationRunDetailDto,
  MutationRunDto,
  MutationTrendDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  MutationListDto,
  MutationRunDetailDto,
  MutationRunDto,
  MutationTrendDto,
};

export class MutationApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'MutationApiError';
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
    throw new MutationApiError(
      res.status,
      typeof error['code'] === 'string' ? error['code'] : 'MUT-E004',
      typeof error['message'] === 'string' ? error['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchMutationMutants(): Promise<MutationListDto> {
  return requestJson('/api/v1/verify/mutation/mutants');
}

export interface MutationRunInput {
  sample?: number;
  seed?: number;
  operators?: string[];
  setId?: string;
  workers?: number;
  timeoutMs?: number;
}

export function runMutation(
  input: MutationRunInput,
): Promise<JobSummary & { runId?: string }> {
  return requestJson('/api/v1/verify/mutation/run', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchMutationJob(jobId: string): Promise<JobSummary> {
  return requestJson(`/api/v1/jobs/${encodeURIComponent(jobId)}`);
}

export function cancelMutationRun(
  runId: string,
): Promise<{ runId: string; cancelling: boolean }> {
  return requestJson(
    `/api/v1/verify/mutation/runs/${encodeURIComponent(runId)}/cancel`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function fetchMutationRuns(): Promise<{
  items: MutationRunDto[];
  total: number;
}> {
  return requestJson('/api/v1/verify/mutation/runs');
}

export function fetchMutationRun(runId: string): Promise<MutationRunDetailDto> {
  return requestJson(`/api/v1/verify/mutation/runs/${encodeURIComponent(runId)}`);
}

export function classifyMutation(
  runId: string,
  input: { mutantId: string; kind: string; reason: string },
): Promise<MutationRunDetailDto> {
  return requestJson(
    `/api/v1/verify/mutation/runs/${encodeURIComponent(runId)}/classify`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function fetchMutationTrend(): Promise<MutationTrendDto> {
  return requestJson('/api/v1/verify/mutation/trend');
}

export interface MutationPackageDto {
  artifactId: string;
  filename: string;
  draft: boolean;
  sha256: string;
  sizeBytes: number;
}

export function buildMutationPackage(
  runId: string,
  input: { draft?: boolean; includePdf?: boolean; language?: string },
): Promise<MutationPackageDto> {
  return requestJson(
    `/api/v1/verify/mutation/runs/${encodeURIComponent(runId)}/package`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}
