// Client REST process/equipment DSL — @vcs/web (P6.5.2 Q3=A;
// P6.5.3 Q1–Q3 canvas lưu etag + shadow/historian). UI chỉ qua API
// (guardrail Electron: token qua loadToken như packs); server ép
// quyền thật — viewProcess xem, runProcess step-test/golden/
// historian compare, ghi process.yaml + duyệt historian chỉ
// engineer. Chưa modelApproved; shadow chỉ đọc không ghi ngược.
import type {
  EquipmentGoldenResultDto,
  EquipmentModelSummaryDto,
  HistorianCompareResultDto,
  HistorianMappingDto,
  HistorianReviewDto,
  ProcessGraphDto,
  ProcessRunResultDto,
  ProcessShadowDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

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
      ...(actor !== undefined ? { 'x-vcs-actor': encodeActorHeader(actor) } : {}),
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


/**
 * Shadow read-only cạnh sim (P6.5.3 Q2): probe/output/link gợi ý/
 * trend/alarm gợi ý. Server không có đường ghi ngược thiết bị/tag/
 * journal; trainee 403.
 */
export function fetchProcessShadow(): Promise<ProcessShadowDto> {
  return requestJson<ProcessShadowDto>('/api/v1/process/shadow');
}

/**
 * Historian CSV đối chiếu (P6.5.3 Q3): replay đồ thị đã lưu, trả
 * RMSE/max lệch + báo cáo HTML/CSV đã escape/chống injection.
 * Không tự modelApproved, không sửa params.
 */
export function compareHistorian(
  csv: string,
  mapping: HistorianMappingDto,
): Promise<HistorianCompareResultDto> {
  return requestJson<HistorianCompareResultDto>(
    '/api/v1/process/historian/compare',
    { method: 'POST', body: { csv, mapping } },
  );
}

/**
 * Duyệt tay historian (chỉ engineer): ghi audit hash CSV + ghi chú +
 * tóm tắt chỉ số. Không phê duyệt mô hình, không sửa params.
 */
export function reviewHistorian(input: {
  csvSha256: string;
  note: string;
  summary: HistorianReviewDto['summary'];
}): Promise<HistorianReviewDto> {
  return requestJson<HistorianReviewDto>('/api/v1/process/historian/review', {
    method: 'POST',
    body: input,
  });
}
