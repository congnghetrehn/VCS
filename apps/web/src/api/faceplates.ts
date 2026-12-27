// Client REST faceplate — @vcs/web (P6.4.5 HM-04). UI chỉ qua API/WS
// (guardrail Electron); lỗi server là Diagnostic HMI-E009.
import type { ResolvedFaceplate } from '@vcs/hmi';
import type { Diagnostic } from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export interface FaceplateListWire {
  faceplates: ResolvedFaceplate[];
  errors: Diagnostic[];
}

export class FaceplateApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'FaceplateApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string): Promise<T> {
  const { token, actor } = typeof window === 'undefined'
    ? { token: undefined, actor: undefined }
    : loadToken(window.sessionStorage);
  const res = await fetch(path, {
    headers: {
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
      ...(actor !== undefined ? { 'x-vcs-actor': encodeActorHeader(actor) } : {}),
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
    const rec = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err = typeof rec['error'] === 'object' && rec['error'] !== null
      ? (rec['error'] as Record<string, unknown>) : {};
    throw new FaceplateApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'HMI-E009',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchFaceplates(): Promise<FaceplateListWire> {
  return requestJson<FaceplateListWire>('/api/v1/hmi/faceplates');
}

export function fetchFaceplate(equipmentId: string): Promise<{ faceplate: ResolvedFaceplate }> {
  return requestJson<{ faceplate: ResolvedFaceplate }>(
    `/api/v1/hmi/faceplates/${encodeURIComponent(equipmentId)}`,
  );
}
