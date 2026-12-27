// Client REST packs/Library Manager — @vcs/web (P6.5.1 Q3=A).
// UI chỉ qua API (guardrail Electron: API base/token cấu hình được
// qua loadToken như training); server ép quyền thật — trainee nhận
// danh sách rút gọn chỉ pack đã bật, ghi là engineer.
import type {
  PackDetailDto,
  PackListDto,
  PackProjectFileDto,
  PackUpgradePreviewDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export class PacksApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'PacksApiError';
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
    throw new PacksApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'PCK-E010',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

/** File zip → base64 (chunked, không tràn stack với file lớn). */
export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fetchPacks(): Promise<PackListDto> {
  return requestJson<PackListDto>('/api/v1/packs');
}

export function fetchPackDetail(id: string): Promise<PackDetailDto> {
  return requestJson<PackDetailDto>(`/api/v1/packs/${encodeURIComponent(id)}`);
}

export function fetchPackContent(
  id: string,
  path: string,
): Promise<{ path: string; content: string }> {
  return requestJson(`/api/v1/packs/${encodeURIComponent(id)}/content?path=${encodeURIComponent(path)}`);
}

export function installPack(input: {
  target: 'workspace' | 'project';
  zipBase64?: string;
  dir?: string;
}): Promise<PackDetailDto> {
  return requestJson('/api/v1/packs/install', { method: 'POST', body: input });
}

export function packLockAction(
  id: string,
  action: 'enable' | 'disable' | 'remove',
): Promise<PackDetailDto> {
  return requestJson(`/api/v1/packs/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    body: {},
  });
}

export function upgradePackPreview(
  id: string,
  input: { zipBase64?: string; dir?: string },
): Promise<PackUpgradePreviewDto> {
  return requestJson(`/api/v1/packs/${encodeURIComponent(id)}/upgrade/preview`, {
    method: 'POST',
    body: input,
  });
}

export function upgradePackApply(id: string, previewHash: string): Promise<PackDetailDto> {
  return requestJson(`/api/v1/packs/${encodeURIComponent(id)}/upgrade`, {
    method: 'POST',
    body: { previewHash },
  });
}

export function fetchPackProjectFiles(): Promise<{ files: PackProjectFileDto[] }> {
  return requestJson('/api/v1/packs/project-files');
}

export function createPack(input: {
  id: string;
  version: string;
  title: { vi: string; en: string };
  files: string[];
}): Promise<{ filename: string; zipBase64: string; size: number }> {
  return requestJson('/api/v1/packs/create', { method: 'POST', body: input });
}
