// Client REST /api/v1/run/{faults,events,snapshots,controllers} —
// @vcs/web (M6 §8.2, P6.2.4). Lỗi server là Diagnostic hiện nguyên mã.
import type {
  Diagnostic,
  FaultInfo,
  FaultRequest,
  FaultScheduleView,
  FaultTiming,
  RunEvent,
  SnapshotEntry,
  SourceSpec,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type { Diagnostic, FaultInfo, FaultRequest, FaultTiming, RunEvent, SnapshotEntry, SourceSpec };

export class RunConsoleApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'RunConsoleApiError';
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
    const rec = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new RunConsoleApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// --- Faults (RC-04) ----------------------------------------------------------

export interface FaultRoleView {
  role: string;
  kind: string;
  dataType: string;
  description: string;
  optional: boolean;
  tag?: string;
  unit?: string;
  signalFaultTypes: Array<{ type: string; params: readonly string[] }>;
}

export interface FaultEquipmentView {
  id: string;
  model: string;
  controller?: string;
  faultDefs: Array<{ id: string; description: string }>;
  presets: Array<{ name: string; description: string }>;
  roles: FaultRoleView[];
  observables: Record<string, number | boolean | string>;
  source: {
    equipment: string;
    main: { spec: SourceSpec; setAtMs: number; manualValue: unknown; value: unknown } | null;
    named: Record<string, { spec: SourceSpec; setAtMs: number; manualValue: unknown; value: unknown }>;
  } | null;
  quickActions: Array<{
    id: string; labelKey: string; kind: 'manual'; equipment: string;
    name?: string; value: number | boolean;
  }>;
}

export interface FaultRow extends FaultInfo {
  schedule: FaultScheduleView;
}

export interface FaultsView {
  simTimeMs: number;
  state: string;
  hasPlant: boolean;
  equipment: FaultEquipmentView[];
  faults: FaultRow[];
  counts: { pending: number; active: number; total: number };
  sourceKinds: Array<{ kind: string; supported: boolean }>;
  diagnostics: Diagnostic[];
}

export function fetchFaults(): Promise<FaultsView> {
  return requestJson<FaultsView>('/api/v1/run/faults');
}

export function injectFault(request: FaultRequest): Promise<{ ok: true; id: string }> {
  return postJson('/api/v1/run/faults/inject', { request });
}

export function clearFault(id: string): Promise<{ ok: true; id: string }> {
  return postJson('/api/v1/run/faults/clear', { id });
}

export function clearAllFaults(): Promise<{ ok: true; cleared: number }> {
  return postJson('/api/v1/run/faults/clear-all', {});
}

export function applyFaultPreset(
  equipment: string,
  preset: string,
  when?: FaultTiming,
): Promise<{ ok: true; id: string }> {
  return postJson('/api/v1/run/faults/preset', {
    equipment, preset, ...(when !== undefined ? { when } : {}),
  });
}

export function setFaultSource(
  equipment: string,
  spec: SourceSpec,
  name?: string,
): Promise<{ ok: true }> {
  return postJson('/api/v1/run/faults/source', {
    equipment, spec, ...(name !== undefined && name !== '' ? { name } : {}),
  });
}

export function setFaultManual(
  equipment: string,
  value: number | boolean,
  name?: string,
): Promise<{ ok: true }> {
  return postJson('/api/v1/run/faults/manual', {
    equipment, value, ...(name !== undefined && name !== '' ? { name } : {}),
  });
}

// --- Events (RC-05) ----------------------------------------------------------

export interface EventsView {
  items: RunEvent[];
  total: number;
  offset: number;
  limit: number;
  truncated: boolean;
  counts: {
    total: number;
    bySource: Record<string, number>;
    byCategory: Record<string, number>;
  };
  axis: 'sim' | 'wall';
  dir: 'asc' | 'desc';
  notes: string[];
  sources: {
    plant: { length: number; totalPushed: number; dropped: number };
    audit: { total: number; fetched: number };
    journal: { enabled: boolean; length: number };
    diagnostics: { length: number; dropped: number };
  };
}

export function fetchEvents(query: string): Promise<EventsView> {
  return requestJson<EventsView>(`/api/v1/run/events?${query}`);
}

export async function downloadEvents(query: string, format: 'csv' | 'json-export'): Promise<void> {
  const res = await fetch(`/api/v1/run/events?${query}&format=${format}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    const text = await res.text();
    let code = 'WA-E001';
    let message = res.statusText;
    try {
      const body = JSON.parse(text) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      // giữ mặc định
    }
    throw new RunConsoleApiError(res.status, code, message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = format === 'csv' ? 'vcs-run-events.csv' : 'vcs-run-events.json';
  a.click();
  URL.revokeObjectURL(url);
}

// --- Snapshots (RC-06) -------------------------------------------------------

export interface SnapshotsView {
  items: SnapshotEntry[];
  capability: {
    allowed: boolean;
    blockers: string[];
    deterministic: boolean;
    controllers: Array<{ id: string; kind: string; snapshot: boolean; deterministic: boolean }>;
  };
  state: string;
  simTimeMs: number;
  stepCount: number;
  indexPath: string;
}

export function fetchSnapshots(): Promise<SnapshotsView> {
  return requestJson<SnapshotsView>('/api/v1/run/snapshots');
}

export function createSnapshot(name: string, note?: string): Promise<SnapshotsView & { entry: SnapshotEntry }> {
  return postJson('/api/v1/run/snapshots', {
    name, ...(note !== undefined && note !== '' ? { note } : {}),
  });
}

export function restoreSnapshot(id: string): Promise<SnapshotsView & {
  entry: SnapshotEntry;
  diagnostics: Diagnostic[];
}> {
  return postJson(`/api/v1/run/snapshots/${encodeURIComponent(id)}/restore`, {});
}

export function deleteSnapshot(id: string): Promise<SnapshotsView & { artifactRetained: boolean }> {
  return requestJson(`/api/v1/run/snapshots/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// --- Controllers (RC-09) -----------------------------------------------------

export interface ControllerView {
  id: string;
  kind: 'builtin' | 'external';
  mode: 'builtin' | 'external';
  vendor?: string;
  model?: string;
  adapter?: string;
  state: string;
  scanCount: number;
  lastScanSimMs: number;
  faults: Array<{ code: string; message: string; count: number }>;
  capabilities: { snapshot: boolean; deterministic: boolean };
  timeScale: { min: number; max: number; locked: boolean } | null;
  metrics: {
    rttMsAvg: number | null;
    rttMsMax: number | null;
    driftMs: number | null;
    missingTags: string[] | null;
    missingReason?: string;
  };
  info: Record<string, unknown>;
  actions: Array<{ action: 'run' | 'stop' | 'reset'; available: boolean; reason?: string }>;
}

export interface ControllersView {
  simTimeMs: number;
  state: string;
  items: ControllerView[];
}

export function fetchControllers(): Promise<ControllersView> {
  return requestJson<ControllersView>('/api/v1/run/controllers');
}

export function controllerCommand(
  id: string,
  action: 'run' | 'stop' | 'reset',
): Promise<ControllersView & { ok: true }> {
  return postJson(`/api/v1/run/controllers/${encodeURIComponent(id)}/command`, { action });
}
