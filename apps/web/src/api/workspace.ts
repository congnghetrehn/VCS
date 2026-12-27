// Client REST /api/v1/workspace — @vcs/web (P6.0.5 §6/§14).
// Validate response bằng schema dùng chung @vcs/schemas; lỗi server là
// Diagnostic (mã + message) hiện nguyên cho người dùng. Token/actor từ
// sessionStorage (roles-lite, OQ-489).

import {
  dashboardSummarySchema,
  packageJobSchema,
  projectSummarySchema,
  workspaceInfoSchema,
  type AuditEntry,
  type CreateProjectBody,
  type DashboardSummary,
  type PackageJob,
  type ProjectSummary,
  type WorkspaceInfo,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export class WorkspaceApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'WorkspaceApiError';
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

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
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
    throw new WorkspaceApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
      typeof err['message'] === 'string' ? err['message'] : `HTTP ${String(res.status)}`,
    );
  }
  return body;
}

function postJson(path: string, body?: unknown): Promise<unknown> {
  return requestJson(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
}

export async function fetchWorkspaceInfo(): Promise<WorkspaceInfo> {
  return workspaceInfoSchema.parse(await requestJson('/api/v1/workspace'));
}

export async function fetchProjects(includeArchived = true): Promise<ProjectSummary[]> {
  const body = (await requestJson(
    `/api/v1/workspace/projects${includeArchived ? '?includeArchived=1' : ''}`,
  )) as { items: unknown[] };
  return body.items.map((item) => projectSummarySchema.parse(item));
}

export async function createProject(input: CreateProjectBody): Promise<ProjectSummary> {
  return projectSummarySchema.parse(await postJson('/api/v1/workspace/projects', input));
}

export async function openProject(id: string): Promise<void> {
  await postJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/open`);
}

export async function projectAction(
  id: string,
  action: 'pin' | 'unpin' | 'archive' | 'unarchive' | 'close' | 'reload',
): Promise<ProjectSummary | null> {
  const body = await postJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/${action}`);
  const parsed = projectSummarySchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

export async function renameProject(id: string, name: string): Promise<ProjectSummary> {
  return projectSummarySchema.parse(
    await postJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/rename`, { name }),
  );
}

export async function duplicateProject(id: string, newId: string): Promise<ProjectSummary> {
  return projectSummarySchema.parse(
    await postJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/duplicate`, { newId }),
  );
}

export async function deleteProject(id: string, confirmId: string): Promise<void> {
  await requestJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ confirmId }),
  });
}

export async function fetchDashboard(id: string): Promise<DashboardSummary> {
  return dashboardSummarySchema.parse(
    await requestJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/dashboard`),
  );
}

export async function startExport(id: string, includeResults: boolean): Promise<PackageJob> {
  return packageJobSchema.parse(
    await postJson(`/api/v1/workspace/projects/${encodeURIComponent(id)}/export`, {
      includeResults,
    }),
  );
}

export async function fetchPackageJob(jobId: string): Promise<PackageJob> {
  return packageJobSchema.parse(
    await requestJson(`/api/v1/workspace/jobs/${encodeURIComponent(jobId)}`),
  );
}

/** Tải artifact zip qua fetch (kèm token) rồi kích hoạt download trình duyệt. */
export async function downloadPackage(jobId: string, filename: string): Promise<void> {
  const res = await fetch(`/api/v1/workspace/jobs/${encodeURIComponent(jobId)}/artifact`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new WorkspaceApiError(res.status, 'JOB-E001', `tải gói thất bại HTTP ${String(res.status)}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importPackage(id: string, file: File): Promise<ProjectSummary> {
  const body = await requestJson(`/api/v1/workspace/import?id=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: file,
  });
  return projectSummarySchema.parse(body);
}

export interface AuditPage {
  items: AuditEntry[];
  total: number;
  limit: number;
  offset: number;
}

export async function fetchAudit(opts: {
  limit: number;
  offset: number;
  action?: string;
}): Promise<AuditPage> {
  const params = new URLSearchParams({
    limit: String(opts.limit),
    offset: String(opts.offset),
  });
  if (opts.action !== undefined && opts.action !== '') params.set('action', opts.action);
  return (await requestJson(`/api/v1/audit?${params.toString()}`)) as AuditPage;
}

export interface JobsPage {
  items: Array<Record<string, unknown>>;
  total: number;
  limit: number;
  offset: number;
}

export async function fetchJobs(opts: { limit: number; offset: number }): Promise<JobsPage> {
  const params = new URLSearchParams({
    limit: String(opts.limit),
    offset: String(opts.offset),
  });
  return (await requestJson(`/api/v1/jobs?${params.toString()}`)) as JobsPage;
}

// --- Logic thuần danh sách dự án (test riêng) ----------------------------------

export type ProjectFilter = 'all' | 'pinned' | 'archived' | 'invalid';

export function filterProjects(
  projects: readonly ProjectSummary[],
  query: string,
  filter: ProjectFilter,
): ProjectSummary[] {
  const q = query.trim().toLowerCase();
  return projects.filter((p) => {
    if (filter === 'pinned' && (!p.pinned || p.archived)) return false;
    if (filter === 'archived' && !p.archived) return false;
    if (filter === 'invalid' && p.status !== 'invalid') return false;
    if (filter === 'all' && p.archived) return false;
    if (q !== '' && !`${p.id} ${p.name}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
