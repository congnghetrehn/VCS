// Client REST /api/v1/fat/* — @vcs/web (M6 §9.8/§9.10, P6.3.7).
// Lỗi server là Diagnostic FAT-*/PUN-* hiện nguyên mã+message;
// server ép quyền vai trò.
import type {
  FatCaptureDto,
  FatDashboardDto,
  FatDeltaDto,
  FatExecuteDto,
  FatGateDto,
  FatRetestDto,
  FatSignDto,
  FatSignatureDto,
  FatWitnessConfirmationDto,
  FatDeviationDto,
  FatEvidenceRef,
  FatImportPreviewDto,
  FatProcedureDetailDto,
  FatProcedureDto,
  FatPunchDto,
  FatPunchTransitionBody,
  FatResultDto,
  FatSessionDetailDto,
  FatSessionDto,
  LoopBulkWriteDto,
  LoopGeneratePreviewDto,
  LoopImportPreviewDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  FatCaptureDto,
  FatDashboardDto,
  FatDeltaDto,
  FatExecuteDto,
  FatGateDto,
  FatRetestDto,
  FatSignDto,
  FatSignatureDto,
  FatWitnessConfirmationDto,
  FatDeviationDto,
  FatEvidenceRef,
  FatImportPreviewDto,
  FatProcedureDetailDto,
  FatProcedureDto,
  FatPunchDto,
  FatPunchTransitionBody,
  FatResultDto,
  FatSessionDetailDto,
  FatSessionDto,
  LoopBulkWriteDto,
  LoopGeneratePreviewDto,
  LoopImportPreviewDto,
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
  body: FatPunchTransitionBody,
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

// --- P6.3.8 F2/F3: execute/capture/witness/gate/sign/delta/retest ---

export function executeFatStep(
  sessionId: string,
  stepId: string,
  body: Record<string, unknown>,
): Promise<FatExecuteDto> {
  return post(
    `/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/steps/${encodeURIComponent(stepId)}/execute`,
    body,
  );
}

export function captureFatEvidence(
  sessionId: string,
  stepId: string,
  body: Record<string, unknown>,
): Promise<FatCaptureDto> {
  return post(
    `/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/steps/${encodeURIComponent(stepId)}/capture`,
    body,
  );
}

export function confirmFatWitness(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatWitnessConfirmationDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/witness`, body);
}

export function withdrawFatWitness(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatWitnessConfirmationDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/witness/withdraw`, body);
}

export function fetchFatGate(
  sessionId: string,
  target: 'complete' | 'sign',
): Promise<FatGateDto> {
  return requestJson(
    `/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/gate?target=${target}`,
  );
}

export function completeFatSession(sessionId: string): Promise<FatSessionDetailDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/complete`, {});
}

export function signFatSession(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatSignDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/sign`, body);
}

export function fetchFatSignatures(
  sessionId: string,
): Promise<{ items: FatSignatureDto[] }> {
  return requestJson(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/signatures`);
}

export function createFatDelta(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<FatDeltaDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/delta`, body);
}

export function retestFatPunch(
  punchId: string,
  body: Record<string, unknown>,
): Promise<FatRetestDto> {
  return post(`/api/v1/fat/punch/${encodeURIComponent(punchId)}/retest`, body);
}

export interface FatJobResult {
  job: { id: string; state: string; progress?: number; error?: { code?: string; message?: string } };
  result: Record<string, unknown> | null;
}

/** Poll job execute tới trạng thái cuối (WS fat:<session> là đường chính). */
export async function pollFatJob(
  jobId: string,
  onProgress?: (job: FatJobResult['job']) => void,
  timeoutMs = 180_000,
): Promise<FatJobResult> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const body = await requestJson<FatJobResult>(
      `/api/v1/jobs/${encodeURIComponent(jobId)}/result`,
    );
    onProgress?.(body.job);
    if (['done', 'error', 'cancelled'].includes(body.job.state)) return body;
    if (Date.now() > deadline) {
      throw new FatApiError(408, 'FAT-E021', `job ${jobId} chưa xong sau ${String(timeoutMs)}ms — xem Jobs`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

// --- P6.3.10 F5 loop-check/SAT ---

export function loopGeneratePreview(body: Record<string, unknown>): Promise<LoopGeneratePreviewDto> {
  return post('/api/v1/fat/loopcheck/generate/preview', body);
}
export function loopGenerateCommit(token: string, etag: string | null): Promise<FatProcedureDetailDto> {
  return post('/api/v1/fat/loopcheck/generate/commit', { token, etag });
}
export function loopImportPreview(body: Record<string, unknown>): Promise<LoopImportPreviewDto> {
  return post('/api/v1/fat/loopcheck/import/preview', body);
}
export function loopImportCommit(token: string, etag: string | null): Promise<FatProcedureDetailDto> {
  return post('/api/v1/fat/loopcheck/import/commit', { token, etag });
}
export function writeLoopResult(
  sessionId: string,
  stepId: string,
  body: Record<string, unknown>,
): Promise<FatResultDto> {
  return post(
    `/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/steps/${encodeURIComponent(stepId)}/loop-results`,
    body,
  );
}
export function writeLoopResultsBulk(
  sessionId: string,
  body: Record<string, unknown>,
): Promise<LoopBulkWriteDto> {
  return post(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/loop-results/bulk`, body);
}
