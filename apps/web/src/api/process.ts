// Client REST process/equipment DSL — @vcs/web (P6.5.2 Q3=A;
// P6.5.3 Q1–Q3 canvas lưu etag + shadow/historian). UI chỉ qua API
// (guardrail Electron: token qua loadToken như packs); server ép
// quyền thật — viewProcess xem, runProcess step-test/golden/
// historian compare, ghi process.yaml + duyệt historian chỉ
// engineer. Chưa modelApproved; shadow chỉ đọc không ghi ngược.
import type {
  EquipmentGoldenResultDto,
  EquipmentModelSummaryDto,
  ProcessGraphDto,
  ProcessRunResultDto,
} from '@vcs/schemas';
import { loadToken } from '../shell/ws-v2-client.js';

export class ProcessApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ProcessApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  init?: { method: string; body?: unknown },
): Promise<T> {
  const { token, actor } =
    typeof window === 'undefined'
      ? { token: undefined, actor: undefined }
      : loadToken(window.sessionStorage);
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: {
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
      ...(actor !== undefined ? { 'x-vcs-actor': actor } : {}),
      ...(init?.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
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
    throw new ProcessApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'PRC-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchProcessGraph(): Promise<ProcessGraphDto> {
  return requestJson<ProcessGraphDto>('/api/v1/process');
}

/** Validate YAML canvas gửi lên, không ghi đĩa (diagnostic đầy đủ). */
export function validateProcessYaml(yaml: string): Promise<ProcessGraphDto> {
  return requestJson<ProcessGraphDto>('/api/v1/process/validate', {
    method: 'POST',
    body: { yaml },
  });
}

/**
 * Lưu process.yaml từ canvas: server validate-trước-ghi atomic +
 * etag (409 lệch, 422 lỗi PRC-*). Chỉ engineer (editDefinitions).
 */
export function saveProcessGraph(
  yaml: string,
  etag: string | undefined,
): Promise<ProcessGraphDto> {
  return requestJson<ProcessGraphDto>('/api/v1/process', {
    method: 'PUT',
    body: { yaml, ...(etag !== undefined ? { etag } : {}) },
  });
}

export interface ProcessRunRequest {
  durationMs: number;
  stepMs?: number;
  seed?: number;
  inputs?: Record<string, number>;
  series?: Record<string, Array<{ atMs: number; value: number }>>;
  probe?: string[];
}

export function runProcess(input: ProcessRunRequest): Promise<ProcessRunResultDto> {
  return requestJson<ProcessRunResultDto>('/api/v1/process/run', {
    method: 'POST',
    body: input,
  });
}

export function fetchEquipmentModels(): Promise<{ models: EquipmentModelSummaryDto[] }> {
  return requestJson<{ models: EquipmentModelSummaryDto[] }>(
    '/api/v1/process/equipment-models',
  );
}

export function runEquipmentGolden(id: string): Promise<EquipmentGoldenResultDto> {
  return requestJson<EquipmentGoldenResultDto>(
    `/api/v1/process/equipment-models/${encodeURIComponent(id)}/golden`,
    { method: 'POST', body: {} },
  );
}
