// Client REST /api/v1/reports/* + gói FAT — @vcs/web (M6 §9.11,
// P6.3.9 Q1–Q3). Lỗi server là Diagnostic RPT-*/PKG-* hiện nguyên
// mã+message; server ép quyền vai trò.
import type {
  FatPackageDto,
  PackageVerifyDto,
  ReportBuildDto,
  ReportHistoryItemDto,
  ReportTemplatesDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type {
  FatPackageDto,
  PackageVerifyDto,
  ReportBuildDto,
  ReportHistoryItemDto,
  ReportTemplatesDto,
};

export class ReportsApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ReportsApiError';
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
    throw new ReportsApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'RPT-E003',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchReportTemplates(): Promise<ReportTemplatesDto> {
  return requestJson('/api/v1/reports/templates');
}

export interface ReportBuildInput {
  kind: string;
  format: string;
  sourceId?: string;
  language?: string;
  preview?: boolean;
}

export function buildReport(input: ReportBuildInput): Promise<ReportBuildDto> {
  return requestJson('/api/v1/reports/build', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchReportHistory(): Promise<{ items: ReportHistoryItemDto[] }> {
  return requestJson('/api/v1/reports/history');
}

export interface PackageBuildInput {
  draft?: boolean;
  includePdf?: boolean;
  language?: string;
}

export function buildFatPackage(
  sessionId: string,
  input: PackageBuildInput,
): Promise<FatPackageDto> {
  return requestJson(`/api/v1/fat/sessions/${encodeURIComponent(sessionId)}/package`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyFatPackageFile(file: File): Promise<PackageVerifyDto> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return requestJson('/api/v1/packages/verify', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, contentBase64: btoa(binary) }),
  });
}

/** Tải artifact báo cáo/gói qua blob (kèm token vai). */
export async function downloadReportArtifact(
  artifactId: string,
  filename: string,
  isPackage = false,
): Promise<void> {
  const path = isPackage
    ? `/api/v1/fat/packages/${encodeURIComponent(artifactId)}/download`
    : `/api/v1/reports/download/${encodeURIComponent(artifactId)}`;
  const res = await fetch(path, { headers: authHeaders() });
  if (!res.ok) {
    throw new ReportsApiError(res.status, 'RPT-E003', res.statusText);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
