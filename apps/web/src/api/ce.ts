// Client fetch typed cho API C&E (P3.8, M3 §11.2, B71–B75).
// Thuần (fetch tiêm vào được) — web không import `@vcs/testing` nên các
// kiểu response khai báo lại theo đúng JSON server trả (chỉ các field UI
// dùng). Lỗi HTTP → CeApiError (status + error + diagnostics); 410 =
// session hết hạn (OQ-382); 409 = đang có job chạy (không dùng ở C&E).

import type { Diagnostic } from '@vcs/schemas';
import type { FetchFn } from './test.js';

export interface CeCauseWire {
  id: string;
  description: string;
  confidence: number;
}

export interface CeEffectWire {
  id: string;
  verb: string;
  description: string;
}

export interface CeCellWire {
  cause: string;
  effect: string;
  action: string;
  delayMs?: number;
  symbol: string;
}

export interface CeMatrixWire {
  name?: string;
  causes: CeCauseWire[];
  effects: CeEffectWire[];
  cells: CeCellWire[];
}

export interface CeUnboundWire {
  cause: string;
  effect?: string;
  reason: string;
}

export interface CeSuggestionWire {
  kind: string;
  confidence?: number;
  expr?: string;
  reason?: string;
}

export interface CeSuggestionsWire {
  causes: Record<string, CeSuggestionWire>;
  effects: Record<string, CeSuggestionWire>;
  equipment: Record<string, Record<string, CeSuggestionWire | undefined>>;
}

export class CeApiError extends Error {
  readonly status: number;
  readonly diagnostics?: Diagnostic[];

  constructor(status: number, message: string, diagnostics?: Diagnostic[]) {
    super(message);
    this.name = 'CeApiError';
    this.status = status;
    if (diagnostics !== undefined) this.diagnostics = diagnostics;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

async function fetchJson<T>(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<T> {
  const res = await fetchFn(url, init);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = isRecord(body) ? body : {};
    const message =
      typeof err['error'] === 'string' ? err['error'] : `HTTP ${String(res.status)}`;
    const diagnostics = Array.isArray(err['diagnostics'])
      ? (err['diagnostics'] as Diagnostic[])
      : undefined;
    throw new CeApiError(res.status, message, diagnostics);
  }
  return body as T;
}

function jsonInit(payload: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  };
}

export interface CeClient {
  importCe(filename: string, contentBase64: string): Promise<{
    sessionId: string;
    filename: string;
    causes: number;
    effects: number;
    cells: number;
    diagnostics: Diagnostic[];
  }>;
  commitCeImport(sessionId: string): Promise<{ file: string; causes: number; effects: number; cells: number }>;
  getMatrix(): Promise<{ matrix: CeMatrixWire; causes: number; effects: number; cells: number }>;
  getUnbound(): Promise<{ unbound: CeUnboundWire[] }>;
  getBindings(): Promise<{ yaml: string; bindings: unknown }>;
  saveBindings(yaml: string): Promise<{ ok: boolean }>;
  getSuggest(): Promise<{ suggestions: CeSuggestionsWire }>;
  applyBindings(): Promise<{ accepted: string[]; yaml: string }>;
  generateCe(): Promise<{ tests: number; unbound: number; hash: string }>;
  tryEquipment(equipment: string): Promise<{ ok: boolean; status: string; wallMs: number; detail?: string }>;
  validateCe(kind: 'test' | 'bindings', yaml: string): Promise<{ ok: boolean; diagnostics: Diagnostic[] }>;
}

export function createCeClient(fetchFn: FetchFn = fetch): CeClient {
  return {
    importCe: (filename, contentBase64) =>
      fetchJson(fetchFn, '/api/v1/ce/import', jsonInit({ filename, contentBase64 })),
    commitCeImport: (sessionId) =>
      fetchJson(fetchFn, `/api/v1/ce/import/${encodeURIComponent(sessionId)}/commit`, jsonInit({})),
    getMatrix: () => fetchJson(fetchFn, '/api/v1/ce/matrix'),
    getUnbound: () => fetchJson(fetchFn, '/api/v1/ce/unbound'),
    getBindings: () => fetchJson(fetchFn, '/api/v1/ce/bindings'),
    saveBindings: (yaml) => fetchJson(fetchFn, '/api/v1/ce/bindings', jsonInit({ yaml })),
    getSuggest: () => fetchJson(fetchFn, '/api/v1/ce/suggest'),
    applyBindings: () => fetchJson(fetchFn, '/api/v1/ce/bindings/apply', jsonInit({})),
    generateCe: () => fetchJson(fetchFn, '/api/v1/ce/generate', jsonInit({})),
    tryEquipment: (equipment) => fetchJson(fetchFn, '/api/v1/ce/try', jsonInit({ equipment })),
    validateCe: (kind, yaml) => fetchJson(fetchFn, '/api/v1/ce/validate', jsonInit({ kind, yaml })),
  };
}
