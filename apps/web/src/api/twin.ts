// Client REST /api/v1/twin — @vcs/web (P6.6.1 + P6.6.2 mapping/
// scene nhiều model/behaviors + P6.6.3 bookmark trạng thái xem).
// UI chỉ qua API/WS (guardrail
// Electron: token qua loadToken như packs/process); server ép quyền
// thật — viewTwin xem mọi vai (DTO lọc internal), mapping catalog
// engineer/instructor/witness, ghi twin.yaml/mapping chỉ engineer
// xác nhận tường minh. Twin read-only: client này không có hàm ghi
// tag/lệnh thiết bị.
import type {
  TwinBehaviorDef,
  TwinBookmarkDef,
  TwinBookmarksDto,
  TwinMappingAssignment,
  TwinMappingCatalogDto,
  TwinMappingValidateDto,
  TwinSceneDto,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export class TwinApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostics: Array<{ code: string; message: string }>;
  constructor(
    status: number,
    code: string,
    message: string,
    diagnostics: Array<{ code: string; message: string }> = [],
  ) {
    super(`${code}: ${message}`);
    this.name = 'TwinApiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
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
    const diagnostics = Array.isArray(rec['diagnostics'])
      ? rec['diagnostics'].flatMap((d) =>
          typeof d === 'object' && d !== null
            ? [
                {
                  code:
                    typeof (d as Record<string, unknown>)['code'] === 'string'
                      ? ((d as Record<string, unknown>)['code'] as string)
                      : 'TWN-E001',
                  message:
                    typeof (d as Record<string, unknown>)['message'] === 'string'
                      ? ((d as Record<string, unknown>)['message'] as string)
                      : '',
                },
              ]
            : [],
        )
      : [];
    throw new TwinApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'TWN-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
      diagnostics,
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
export function fetchTwinMappingCatalog(): Promise<TwinMappingCatalogDto> {
  return requestJson<TwinMappingCatalogDto>('/api/v1/twin/mapping-catalog');
}

export function validateTwinMapping(
  nodeId: string,
  assignment: TwinMappingAssignment,
): Promise<TwinMappingValidateDto> {
  return requestJson<TwinMappingValidateDto>('/api/v1/twin/mapping/validate', {
    method: 'POST',
    body: { nodeId, assignment },
  });
}

/** Ghi mapping: confirmed phải true (gợi ý không tự gán), etag hiện hành. */
export function putTwinMapping(
  etag: string,
  nodeId: string,
  assignment: TwinMappingAssignment,
  confirmed: boolean,
): Promise<TwinSceneDto> {
  return requestJson<TwinSceneDto>('/api/v1/twin/mapping', {
    method: 'PUT',
    body: { etag, nodeId, assignment, confirmed },
  });
}

/** Byte GLB một instance đã validate phía server (không tải URI ngoài). */
export async function fetchTwinModel(instanceId?: string): Promise<ArrayBuffer> {
  const query =
    instanceId !== undefined ? `?instance=${encodeURIComponent(instanceId)}` : '';
  const res = await fetch(`/api/v1/twin/model${query}`, { headers: authHeaders() });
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

/** Bookmark camera đã lọc vai phía server (internal không lộ vai thấp). */
export function fetchTwinBookmarks(): Promise<TwinBookmarksDto> {
  return requestJson<TwinBookmarksDto>('/api/v1/twin/bookmarks');
}

/** Ghi toàn bộ bookmark (engineer, etag atomic validate-trước-ghi). */
export function putTwinBookmarks(
  bookmarks: TwinBookmarkDef[],
  etag?: string,
): Promise<TwinBookmarksDto> {
  return requestJson<TwinBookmarksDto>('/api/v1/twin/bookmarks', {
    method: 'PUT',
    body: { bookmarks, ...(etag !== undefined ? { etag } : {}) },
  });
}

/** Ghi behavior draft: confirmed phải true (gợi ý không tự ghi), etag hiện hành. */
export function putTwinBehavior(
  etag: string,
  behavior: TwinBehaviorDef,
  confirmed: boolean,
): Promise<TwinSceneDto> {
  return requestJson<TwinSceneDto>('/api/v1/twin/behavior', {
    method: 'PUT',
    body: { etag, behavior, confirmed },
  });
}
