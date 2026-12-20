// Client fetch typed cho API comms (P4.6, M4 §10.1).
// Thuần (fetch tiêm vào được) — kiểu response khai báo lại theo đúng JSON
// server trả (chỉ các field UI dùng). Lỗi HTTP → CommsApiError (status +
// message từ {error:{code,message}} của server).
import type { FetchFn } from './test.js';

export type CommsGatewayKind = 'opcua-server' | 'modbus-server' | 's7-server';
export type CommsGatewayState = 'stopped' | 'starting' | 'running' | 'error';

export interface CommsGatewayStatsWire {
  state: CommsGatewayState;
  clients: number;
  reads: number;
  writes: number;
  errors: number;
  startedAtWallMs?: number | undefined;
  lastError?: string | undefined;
  subscriptions?: number | undefined;
}

export interface CommsGatewayWire {
  id: string;
  kind: CommsGatewayKind;
  state: CommsGatewayState;
  stats: CommsGatewayStatsWire;
  endpoints: string[];
  warnings: Array<{ code: string; severity: string; message: string; hint?: string }>;
  configSummary:
    | {
        kind: 'opcua-server';
        policies: string[];
        modes: string[];
        allowAnonymous: boolean;
        applicationUri: string;
        controller: string;
      }
    | { kind: 'modbus-server'; unitIds: number[]; byteOrder: string; controller: string }
    | { kind: 's7-server'; host: string; port: number };
}

export interface CommsAdapterWire {
  id: string;
  kind: 'modbus-adapter' | 'opcua-adapter' | 'plcsim-adapter' | 's7-adapter';
  state: string;
  diagnostics: {
    state: string;
    scanCount: number;
    lastScanSimMs: number;
    faults: Array<{ code: string; count: number; message: string }>;
    info?: Record<string, unknown>;
  };
}

export interface CommsGatewaysWire {
  gateways: CommsGatewayWire[];
  adapters: CommsAdapterWire[];
}

export type CommsMappingRowWire =
  | {
      kind: 'modbus';
      table: string;
      address: number;
      addressDisplay: number;
      fc: number;
      tag: string;
      type: string;
      regs: number;
      access: string;
      controller: string;
    }
  | {
      kind: 'opcua';
      nodeId: string;
      browsePath: string;
      tag: string;
      dataType: string;
      access: string;
      area: string;
      controller: string;
    };

export interface CommsMappingWire {
  id: string;
  kind: CommsGatewayKind;
  rows: CommsMappingRowWire[];
}

export interface CommsLogEntryWire {
  tWallMs: number;
  gateway: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  kind: 'session' | 'request' | 'write' | 'error' | 'info';
  summary: string;
  detail?: string | undefined;
}

export interface CommsLogWire {
  entries: CommsLogEntryWire[];
  dropped: number;
}

export interface CommsCertWire {
  file: string;
  thumbprint: string;
  subject: string;
  applicationUri?: string;
  notAfter?: string;
  receivedAtMs: number;
}

export interface CommsPkiWire {
  id: string;
  applicationUri: string;
  trusted: CommsCertWire[];
  rejected: CommsCertWire[];
}

export type CommsMappingEdit =
  | { tag: string; table: 'coil' | 'discrete' | 'holding' | 'input'; address: number }
  | { tag: string; nodeId: string }
  | { tag: string; remove: true };

export class CommsApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CommsApiError';
    this.status = status;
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
    if (isRecord(body) && isRecord(body['error']) && typeof body['error']['message'] === 'string') {
      message = body['error']['message'];
    }
    throw new CommsApiError(res.status, message);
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

/** URL tải CSV export của một gateway. */
export function exportUrl(id: string): string {
  return `/api/v1/comms/export/${encodeURIComponent(id)}.csv`;
}

export interface CommsClient {
  getGateways(): Promise<CommsGatewaysWire>;
  startGateway(id: string): Promise<{ id: string; ok: boolean; code?: string; message?: string }>;
  stopGateway(id: string): Promise<{ id: string; ok: boolean; code?: string; message?: string }>;
  getMapping(id: string): Promise<CommsMappingWire>;
  updateMapping(id: string, edit: CommsMappingEdit): Promise<{ id: string; rows: CommsMappingRowWire[] }>;
  getLog(query?: { since?: number; gateway?: string; level?: string; kind?: string }): Promise<CommsLogWire>;
  setVerbose(gateway: string, on: boolean): Promise<{ gateway: string; verbose: boolean }>;
  clearLog(): Promise<{ ok: boolean }>;
  getPki(id: string): Promise<CommsPkiWire>;
  trustCertificate(id: string, file: string): Promise<{ id: string; ok: boolean }>;
  rejectCertificate(id: string, file: string): Promise<{ id: string; ok: boolean }>;
  deleteCertificate(id: string, folder: 'trusted' | 'rejected', file: string): Promise<{ id: string; ok: boolean }>;
  reconnectAdapter(id: string): Promise<{ id: string; ok: boolean }>;
  getAdapters(): Promise<{ adapters: CommsAdapterWire[] }>;
  cpuCommand(id: string, action: 'run' | 'stop' | 'reset'): Promise<{ id: string; ok: boolean; action: string }>;
  updateAdapterTags(id: string): Promise<{ id: string; ok: boolean; missingTags: string[] }>;
}

export function createCommsClient(fetchFn: FetchFn = fetch): CommsClient {
  return {
    getGateways: () => fetchJson(fetchFn, '/api/v1/comms/gateways'),
    startGateway: (id) =>
      fetchJson(fetchFn, `/api/v1/comms/gateways/${encodeURIComponent(id)}/start`, jsonInit({})),
    stopGateway: (id) =>
      fetchJson(fetchFn, `/api/v1/comms/gateways/${encodeURIComponent(id)}/stop`, jsonInit({})),
    getMapping: (id) => fetchJson(fetchFn, `/api/v1/comms/mapping/${encodeURIComponent(id)}`),
    updateMapping: (id, edit) =>
      fetchJson(fetchFn, `/api/v1/comms/mapping/${encodeURIComponent(id)}`, jsonInit(edit)),
    getLog: (query) => {
      const params = new URLSearchParams();
      if (query?.since !== undefined) params.set('since', String(query.since));
      if (query?.gateway !== undefined) params.set('gateway', query.gateway);
      if (query?.level !== undefined) params.set('level', query.level);
      if (query?.kind !== undefined) params.set('kind', query.kind);
      const qs = params.toString();
      return fetchJson(fetchFn, qs === '' ? '/api/v1/comms/log' : `/api/v1/comms/log?${qs}`);
    },
    setVerbose: (gateway, on) =>
      fetchJson(fetchFn, '/api/v1/comms/log/verbose', jsonInit({ gateway, on })),
    clearLog: () => fetchJson(fetchFn, '/api/v1/comms/log/clear', jsonInit({})),
    getPki: (id) => fetchJson(fetchFn, `/api/v1/comms/pki/${encodeURIComponent(id)}`),
    trustCertificate: (id, file) =>
      fetchJson(fetchFn, `/api/v1/comms/pki/${encodeURIComponent(id)}/trust`, jsonInit({ file })),
    rejectCertificate: (id, file) =>
      fetchJson(fetchFn, `/api/v1/comms/pki/${encodeURIComponent(id)}/reject`, jsonInit({ file })),
    deleteCertificate: (id, folder, file) =>
      fetchJson(fetchFn, `/api/v1/comms/pki/${encodeURIComponent(id)}/delete`, jsonInit({ folder, file })),
    reconnectAdapter: (id) =>
      fetchJson(fetchFn, `/api/v1/comms/adapters/${encodeURIComponent(id)}/reconnect`, jsonInit({})),
    getAdapters: () => fetchJson(fetchFn, '/api/v1/comms/adapters'),
    cpuCommand: (id, action) =>
      fetchJson(fetchFn, `/api/v1/comms/adapters/${encodeURIComponent(id)}/cpu`, jsonInit({ action })),
    updateAdapterTags: (id) =>
      fetchJson(fetchFn, `/api/v1/comms/adapters/${encodeURIComponent(id)}/tags/update`, jsonInit({})),
  };
}
