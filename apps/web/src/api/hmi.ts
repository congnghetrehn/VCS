// Client fetch typed cho API HMI (P4.8, M4 §11.9).
// Thuần (fetch tiêm vào được) — kiểu response khai báo lại theo đúng JSON
// server trả. Lỗi HTTP → HmiApiError (status + message từ
// {error:{code,message}} của server, kèm diagnostics khi có).
import type { Diagnostic } from '@vcs/schemas';
import type { HmiConfig, HmiScreen, HmiSymbol } from '@vcs/hmi';
import type { FetchFn } from './test.js';

export interface HmiScreenEntryWire {
  id: string;
  title: string;
  etag: string;
}

export interface HmiListWire {
  screens: HmiScreenEntryWire[];
  errors: Diagnostic[];
}

export interface HmiConfigWire {
  config: HmiConfig | null;
  errors: Diagnostic[];
}

export interface HmiGetWire {
  screen: HmiScreen;
  etag: string;
}

export interface HmiPutWire {
  id: string;
  etag: string;
  created: boolean;
}

export interface HmiSymbolsWire {
  symbols: HmiSymbol[];
  errors: Diagnostic[];
}

export interface HmiValidateWire {
  ok: boolean;
  diagnostics: Diagnostic[];
}

export class HmiApiError extends Error {
  readonly status: number;
  readonly code?: string | undefined;
  readonly diagnostics: Diagnostic[];

  constructor(status: number, message: string, code?: string, diagnostics: Diagnostic[] = []) {
    super(message);
    this.name = 'HmiApiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

async function fetchJson<T>(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<T> {
  const res = await fetchFn(url, init);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    let message = `HTTP ${String(res.status)}`;
    let code: string | undefined;
    let diagnostics: Diagnostic[] = [];
    if (isRecord(body) && isRecord(body['error'])) {
      const err = body['error'];
      if (typeof err['message'] === 'string') message = err['message'];
      if (typeof err['code'] === 'string') code = err['code'];
    }
    if (isRecord(body) && Array.isArray(body['diagnostics'])) {
      diagnostics = body['diagnostics'] as Diagnostic[];
    }
    throw new HmiApiError(res.status, message, code, diagnostics);
  }
  return body as T;
}

function jsonInit(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export interface HmiClient {
  listScreens(): Promise<HmiListWire>;
  getConfig(): Promise<HmiConfigWire>;
  getScreen(id: string): Promise<HmiGetWire>;
  putScreen(screen: HmiScreen, ifMatch?: string): Promise<HmiPutWire>;
  deleteScreen(id: string): Promise<{ ok: boolean; id: string }>;
  listSymbols(): Promise<HmiSymbolsWire>;
  validate(screen: unknown): Promise<HmiValidateWire>;
}

export function createHmiClient(fetchFn: FetchFn = fetch): HmiClient {
  return {
    listScreens: () => fetchJson(fetchFn, '/api/v1/hmi'),
    getConfig: () => fetchJson(fetchFn, '/api/v1/hmi/config'),
    getScreen: (id) => fetchJson(fetchFn, `/api/v1/hmi/screens/${encodeURIComponent(id)}`),
    putScreen: (screen, ifMatch) =>
      fetchJson(fetchFn, `/api/v1/hmi/screens/${encodeURIComponent(screen.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ifMatch === undefined ? { screen } : { screen, ifMatch }),
      }),
    deleteScreen: (id) =>
      fetchJson(fetchFn, `/api/v1/hmi/screens/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    listSymbols: () => fetchJson(fetchFn, '/api/v1/hmi/symbols'),
    validate: (screen) => fetchJson(fetchFn, '/api/v1/hmi/validate', jsonInit({ screen })),
  };
}
