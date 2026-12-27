// Client REST /api/v1/data/* — @vcs/web (M6 §7.4, P6.1.1): reference
// graph/impact/rename. Lỗi server là Diagnostic hiện nguyên mã+message.

import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export type RefEntityKind =
  | 'tag'
  | 'equipment'
  | 'controller'
  | 'test'
  | 'hmiScreen'
  | 'hmiWidget'
  | 'ceCell'
  | 'gateway'
  | 'plcSymbol'
  | 'sequence'
  | 'file';
export type RenameKind = 'tag' | 'equipment' | 'hmiScreen' | 'test';

export interface RefEntity {
  kind: RefEntityKind;
  id: string;
  file: string;
  line: number;
  col: number;
  meta: Record<string, string | boolean>;
}

export interface RefEdge {
  from: { kind: RefEntityKind; id: string };
  to: { kind: RefEntityKind; id: string };
  via: string;
  file: string;
  line: number;
  col: number;
  certainty: 'certain' | 'uncertain';
  renameable: boolean;
}

export interface RefDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  file?: string;
  line?: number;
  col?: number;
  hint?: string;
}

export interface RefsResponse {
  entities: RefEntity[];
  edges: RefEdge[];
  diagnostics: RefDiagnostic[];
}

export interface ImpactResponse {
  entity: RefEntity;
  usedBy: RefEdge[];
  uses: RefEdge[];
  affectedFiles: string[];
  diagnostics: RefDiagnostic[];
}

export interface RenamePreviewResponse {
  kind: RenameKind;
  oldId: string;
  newId: string;
  blocked: boolean;
  diagnostics: RefDiagnostic[];
  files: Array<{ file: string; diff: string; edits: unknown[] }>;
  fileRenames: Array<{ from: string; to: string }>;
  referenceCount: number;
}

export interface RenameApplyResponse {
  ok: true;
  undoId: string;
  kind: RenameKind;
  oldId: string;
  newId: string;
  files: string[];
  referenceCount: number;
  diagnostics: RefDiagnostic[];
}

export class DataApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostics: RefDiagnostic[];
  constructor(status: number, code: string, message: string, diagnostics: RefDiagnostic[] = []) {
    super(`${code}: ${message}`);
    this.name = 'DataApiError';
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
    throw new DataApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
      typeof err['message'] === 'string' ? err['message'] : `HTTP ${String(res.status)}`,
      Array.isArray(rec['diagnostics']) ? (rec['diagnostics'] as RefDiagnostic[]) : [],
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

export function fetchRefs(): Promise<RefsResponse> {
  return requestJson<RefsResponse>('/api/v1/data/refs');
}

export function fetchImpact(kind: RefEntityKind, id: string): Promise<ImpactResponse> {
  return requestJson<ImpactResponse>(
    `/api/v1/data/impact?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`,
  );
}

export interface RenameRequest {
  kind: RenameKind;
  oldId: string;
  newId: string;
  confirmIoSource?: boolean;
}

export function previewRename(req: RenameRequest): Promise<RenamePreviewResponse> {
  return postJson<RenamePreviewResponse>('/api/v1/data/rename/preview', req);
}

export function applyRename(req: RenameRequest): Promise<RenameApplyResponse> {
  return postJson<RenameApplyResponse>('/api/v1/data/rename/apply', req);
}

export function undoRename(undoId: string): Promise<{ ok: true }> {
  return postJson<{ ok: true }>('/api/v1/data/rename/undo', { undoId });
}

/** Đếm where-used theo tag từ edges (cột "dùng ở" TagManager). */
export function usedInByTag(edges: readonly RefEdge[]): Map<string, { count: number; files: string[] }> {
  const out = new Map<string, { count: number; files: string[] }>();
  for (const e of edges) {
    if (e.to.kind !== 'tag') continue;
    const entry = out.get(e.to.id) ?? { count: 0, files: [] };
    entry.count += 1;
    if (!entry.files.includes(e.file)) entry.files.push(e.file);
    out.set(e.to.id, entry);
  }
  return out;
}

// --- Sổ nguồn (P6.1.2, §7.1) ----------------------------------------------

export type SourceKind =
  | 'io-list'
  | 'ce-matrix'
  | 'tia-export'
  | 'motor-list'
  | 'instrument-list'
  | 'scada-tags'
  | 'fat-procedure'
  | 'plc-archive';
export type SourceStatus = 'new' | 'imported' | 'stale' | 'error';

export interface SourceView {
  id: string;
  kind: SourceKind;
  name: string;
  path: string;
  hash?: string;
  profile?: string;
  lastImportAt?: string;
  lastImportBy?: string;
  status: SourceStatus;
  computedStatus: SourceStatus;
  currentHash?: string;
  targets: string[];
  note?: string;
  diagnostics: RefDiagnostic[];
}

export interface SourceListResponse {
  sources: SourceView[];
  suggestions: Array<{ kind: SourceKind; name: string; profilePath: string; diagnostic: RefDiagnostic }>;
  diagnostics: RefDiagnostic[];
}

export interface SourcePreviewResponse {
  source: SourceView;
  hash: string;
  headers: string[];
  mapping: Record<string, string>;
  suggestedMapping: Record<string, string>;
  unmatchedHeaders: string[];
  profileStatus: 'matched' | 'mismatch' | 'none' | 'provided' | 'not-applicable';
  blocked: boolean;
  diagnostics: RefDiagnostic[];
  files: Array<{ file: string; diff: string; addedLines: number; removedLines: number }>;
  summary: Record<string, number>;
  changes: Array<Record<string, unknown>>;
  impact: {
    entities: Array<{ kind: string; id: string; usedBy: number; files: string[] }>;
    affectedFiles: string[];
  };
  jobId?: string;
}

export interface SourceCommitResponse {
  ok: true;
  source: SourceView;
  files: string[];
  summary: Record<string, number>;
  diagnostics: RefDiagnostic[];
  reimport: boolean;
  profileSaved: boolean;
  jobId?: string;
}

/** Trường đích wizard mapping theo kind (mirror @vcs/importers TABLE_FIELDS). */
export const SOURCE_TABLE_FIELDS: Record<string, readonly string[]> = {
  'motor-list': ['id', 'model', 'description', 'ratedPowerKw', 'ratedCurrentA', 'ratedVoltageV', 'ratedSpeedRpm'],
  'instrument-list': ['id', 'model', 'description', 'engMin', 'engMax', 'unit', 'rangeMin', 'rangeMax'],
  'scada-tags': ['name', 'address', 'type', 'engMin', 'engMax', 'unit', 'description'],
  'io-list': ['tag', 'description', 'signalType', 'address', 'controller', 'engMin', 'engMax', 'unit', 'equipment'],
};

export function fetchSources(): Promise<SourceListResponse> {
  return requestJson<SourceListResponse>('/api/v1/data/sources');
}

export async function addSource(kind: SourceKind, name: string, file: File): Promise<SourceView> {
  const res = await fetch('/api/v1/data/sources', {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'content-type': 'application/octet-stream',
      'x-vcs-kind': kind,
      'x-vcs-name': encodeURIComponent(name),
      'x-vcs-filename': encodeURIComponent(file.name),
    },
    body: file,
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (body['error'] ?? {}) as Record<string, unknown>;
    throw new DataApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'SRC-E006',
      typeof err['message'] === 'string' ? err['message'] : `HTTP ${String(res.status)}`,
      Array.isArray(body['diagnostics']) ? (body['diagnostics'] as RefDiagnostic[]) : [],
    );
  }
  return body as unknown as SourceView;
}

export function registerLegacySource(kind: SourceKind): Promise<SourceView> {
  return postJson<SourceView>('/api/v1/data/sources/legacy', { kind });
}

export interface SourcePreviewRequest {
  mapping?: Record<string, string>;
  overwriteManual?: string[];
  expectedHash?: string;
}

export function previewSource(id: string, req: SourcePreviewRequest = {}): Promise<SourcePreviewResponse> {
  return postJson<SourcePreviewResponse>(`/api/v1/data/sources/${encodeURIComponent(id)}/preview`, req);
}

export function commitSource(id: string, req: SourcePreviewRequest = {}): Promise<SourceCommitResponse> {
  return postJson<SourceCommitResponse>(`/api/v1/data/sources/${encodeURIComponent(id)}/commit`, req);
}

export function deleteSource(id: string): Promise<{ ok: true }> {
  return requestJson<{ ok: true }>(`/api/v1/data/sources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// --- Nhất quán A/B/C (P6.1.3, §7.3) ---------------------------------------

export type ConsistencySetId = 'A' | 'B' | 'C';
export type ConsistencyCell = 'ok' | 'warning' | 'error' | 'missing' | 'absent';

export interface ConsistencyEntityView {
  set: ConsistencySetId;
  name: string;
  origin?: string;
  file?: string;
  address?: { kind: string; area?: string; byte?: number; bit?: number; width?: number; path?: string; raw?: string };
  addressRaw?: string;
  type?: string;
  engMin?: number;
  engMax?: number;
  unit?: string;
  description?: string;
  equipment?: string;
}

export interface ConsistencyFindingView {
  code: string;
  severity: 'error' | 'warning';
  key: string;
  name: string;
  sets: ConsistencySetId[];
  message: string;
  values: Record<string, string>;
  suggestion?: string;
}

export interface ConsistencyRowView {
  key: string;
  name: string;
  present: Record<ConsistencySetId, boolean>;
  cells: Record<ConsistencySetId, ConsistencyCell>;
  entities: Record<ConsistencySetId, ConsistencyEntityView[]>;
  findings: ConsistencyFindingView[];
  suggestions: string[];
}

export interface ConsistencyResponse {
  rows: ConsistencyRowView[];
  findings: ConsistencyFindingView[];
  summary: {
    entities: number;
    ok: number;
    errors: number;
    warnings: number;
    byCode: Record<string, number>;
    sets: Record<ConsistencySetId, { present: boolean; count: number }>;
  };
  diagnostics: RefDiagnostic[];
  sources: Array<{
    id: string;
    kind: string;
    name: string;
    path: string;
    status: string;
    hash?: string;
    currentHash?: string;
    lastImportAt?: string;
    lastImportBy?: string;
  }>;
  loadDiagnostics: RefDiagnostic[];
  generatedFrom: {
    A: { file: string; count: number };
    B: { files: string[]; count: number };
    C: { sources: string[]; count: number };
    F: { file: string; count: number };
  };
}

export function fetchConsistency(): Promise<ConsistencyResponse> {
  return requestJson<ConsistencyResponse>('/api/v1/data/consistency');
}

/** Tải danh sách thay đổi CSV/XLSX (server ghi audit consistency.exported). */
export async function downloadConsistencyExport(format: 'csv' | 'xlsx'): Promise<void> {
  const res = await fetch(`/api/v1/data/consistency/export?format=${format}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new DataApiError(res.status, 'WA-E001', `HTTP ${String(res.status)}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `consistency.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Topology thiết bị (P6.1.4, §7.2) --------------------------------------

export type TopologyEdgeKind = 'material' | 'signal' | 'interlock';

export interface TopologyNodeView {
  equipment: string;
  x?: number;
  y?: number;
  group?: string;
}

export interface TopologyEdgeView {
  id: string;
  from: string;
  to: string;
  kind: TopologyEdgeKind;
  viaTag?: string;
  note?: string;
}

export interface TopologyFileView {
  schemaVersion: 1;
  nodes: TopologyNodeView[];
  edges: TopologyEdgeView[];
}

export interface TopologyEquipmentSummary {
  id: string;
  model: string;
  controller?: string;
}

export interface TopologyResponse {
  path: string;
  exists: boolean;
  reason?: string;
  topology: TopologyFileView;
  equipment: TopologyEquipmentSummary[];
  diagnostics: RefDiagnostic[];
  etag: string | null;
  summary: { nodes: number; edges: number; errors: number; warnings: number };
}

export interface TopologySaveResponse {
  ok: true;
  topology: TopologyFileView;
  etag: string;
  diagnostics: RefDiagnostic[];
  nodesAdded: string[];
  nodesRemoved: string[];
  edgesAdded: string[];
  edgesRemoved: string[];
}

export interface TopologySuggestionView {
  from: string;
  to: string;
  kind: TopologyEdgeKind;
  viaTag?: string;
  confidence: 'high' | 'medium';
  evidence: Array<{ source: string; detail: string; ref?: string }>;
}

export interface TopologySuggestResponse {
  suggestions: TopologySuggestionView[];
  nodes: TopologyNodeView[];
  diagnostics: RefDiagnostic[];
  sequenceNote: string;
}

export function fetchTopology(): Promise<TopologyResponse> {
  return requestJson<TopologyResponse>('/api/v1/data/topology');
}

export function saveTopology(
  topology: TopologyFileView,
  etag: string | null,
): Promise<TopologySaveResponse> {
  return requestJson<TopologySaveResponse>('/api/v1/data/topology', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ topology, etag }),
  });
}

export function suggestTopology(draft?: TopologyFileView): Promise<TopologySuggestResponse> {
  return postJson<TopologySuggestResponse>(
    '/api/v1/data/topology/suggest',
    draft === undefined ? {} : { topology: draft },
  );
}

// --- Params hàng loạt (P6.1.4, §7.2) ----------------------------------------

export interface EquipmentParamEditView {
  equipment: string;
  param: string;
  value?: number | boolean | string;
  reset?: boolean;
}

export interface EquipmentParamsResponse {
  ok: true;
  equipment: Array<Record<string, unknown>>;
  changes: Array<{
    equipment: string;
    param: string;
    oldValue: unknown;
    newValue: unknown;
    defaultValue: unknown;
    reset: boolean;
  }>;
  diagnostics: RefDiagnostic[];
  etag: string | null;
  written: boolean;
}

export function updateEquipmentParams(
  edits: EquipmentParamEditView[],
  etag: string | null,
): Promise<EquipmentParamsResponse> {
  return postJson<EquipmentParamsResponse>('/api/v1/plant/equipment/params', { edits, etag });
}

export async function fetchEquipmentEtag(): Promise<string | null> {
  const body = await requestJson<{ etag?: string | null }>('/api/v1/plant/equipment');
  return body.etag ?? null;
}

// --- Design review DR-001…012 (P6.1.5, §7.5) ------------------------------

export interface DesignReviewSubjectView {
  equipment?: string;
  relatedEquipment?: string;
  cause?: string;
  effect?: string;
  tag?: string;
  sequence?: string;
  members?: string[];
}

export interface DesignReviewFindingView {
  key: string;
  rule: string;
  severity: 'error' | 'warning';
  status: 'open' | 'accepted';
  subject: DesignReviewSubjectView;
  message: string;
  suggestion: string;
  evidence: Array<{
    source: string;
    detail: string;
    cause?: string;
    effect?: string;
    row?: number;
    col?: number;
    file?: string;
  }>;
  acceptance?: {
    rule: string;
    note: string;
    acceptedBy: string;
    acceptedAt: string;
  } & DesignReviewSubjectView;
}

export interface DesignReviewResponse {
  findings: DesignReviewFindingView[];
  rules: Array<{ rule: string; status: 'ran' | 'not-run'; findings: number; reason?: string }>;
  summary: {
    total: number;
    open: number;
    accepted: number;
    errors: number;
    warnings: number;
    byRule: Record<string, number>;
  };
  staleAcceptances: Array<{ rule: string; note: string; acceptedBy: string } & DesignReviewSubjectView>;
  diagnostics: RefDiagnostic[];
  loadDiagnostics: RefDiagnostic[];
  acceptancePath: string;
  acceptanceEtag: string | null;
  sequenceNote: string;
  generatedFrom: {
    ce: { file: string; exists: boolean; causes: number; effects: number; cells: number };
    topology: { file: string; exists: boolean; nodes: number; edges: number };
    equipment: { file: string; count: number };
    tags: { file: string; count: number };
    acceptance: { file: string; exists: boolean; count: number };
    sequences: { files: string[] };
  };
}

export function fetchDesignReview(): Promise<DesignReviewResponse> {
  return requestJson<DesignReviewResponse>('/api/v1/data/design-review');
}

export function acceptDesignReview(
  key: string,
  note: string,
): Promise<{ ok: true; finding: DesignReviewFindingView }> {
  return postJson('/api/v1/data/design-review/accept', { key, note });
}

export function revokeDesignReview(key: string): Promise<{ ok: true; key: string }> {
  return postJson('/api/v1/data/design-review/revoke', { key });
}

/** Tải báo cáo CSV/XLSX/JSON (server ghi audit design-review.exported). */
export async function downloadDesignReviewExport(
  format: 'csv' | 'xlsx' | 'json',
): Promise<void> {
  const res = await fetch(`/api/v1/data/design-review/export?format=${format}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new DataApiError(res.status, 'WA-E001', `HTTP ${String(res.status)}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `design-review.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
