// Client REST /api/v1/twin — @vcs/web (P6.6.1 Q2=A). UI chỉ qua
// API/WS (guardrail Electron: token qua loadToken như packs/
// process); server ép quyền thật — viewTwin xem mọi vai (DTO lọc
// internal), ghi twin.yaml/validate chỉ engineer. Twin read-only:
// client này không có hàm ghi tag/lệnh thiết bị.
import type { TwinSceneDto } from '@vcs/schemas';
import { loadToken } from '../shell/ws-v2-client.js';

export class TwinApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'TwinApiError';
    this.status = status;
    this.code = code;
  }
}

function authHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const { token, actor } = loadToken(window.sessionStorage);
  return {
    ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
    ...(actor !== undefined ? { 'x-vcs-actor': actor } : {}),
  };
}

async function requestJson<T>(
  path: string,
  init?: { method: string; body?: unknown },
): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: {
      ...authHeaders(),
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
    throw new TwinApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'TWN-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchTwinScene(): Promise<TwinSceneDto> {
  return requestJson<TwinSceneDto>('/api/v1/twin');
}

export function validateTwinYaml(yaml: string): Promise<TwinSceneDto> {
  return requestJson<TwinSceneDto>('/api/v1/twin/validate', {
    method: 'POST',
    body: { yaml },
  });
}

export function putTwinYaml(yaml: string, etag?: string): Promise<TwinSceneDto> {
  return requestJson<TwinSceneDto>('/api/v1/twin', {
    method: 'PUT',
    body: { yaml, ...(etag !== undefined ? { etag } : {}) },
  });
}

/** Byte GLB đã validate phía server (renderer không tải URI ngoài). */
export async function fetchTwinModel(): Promise<ArrayBuffer> {
  const res = await fetch('/api/v1/twin/model', { headers: authHeaders() });
  if (!res.ok) {
    const text = await res.text();
    let code = 'TWN-E006';
    let message = res.statusText;
    try {
      const body = JSON.parse(text) as { error?: { code?: string; message?: string } };
      if (body.error?.code !== undefined) code = body.error.code;
      if (body.error?.message !== undefined) message = body.error.message;
    } catch {
      // Giữ statusText — lỗi vẫn tường minh qua TwinApiError.
    }
    throw new TwinApiError(res.status, code, message);
  }
  return res.arrayBuffer();
}
