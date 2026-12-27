// Client REST /api/v1/intake/* — @vcs/web (M6.8, P6.8.2).
// UI chỉ qua API (guardrail Electron): token/actor từ loadToken như
// api/data.ts, lỗi server là Diagnostic hiện nguyên mã+message.

import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';
import type { RefDiagnostic } from './data.js';

export interface IntakeCounts {
  programs: number;
  dataTypes: number;
  tags: number;
  routines: number;
  rungs: number;
  textLines: number;
  modules: number;
  tasks: number;
  addOns: number;
  diagnostics: { error: number; warning: number; info: number };
}

export interface IntakeEntry {
  id: string;
  kind: 'plc-archive';
  name: string;
  path: string;
  hash?: string;
  lastImportAt?: string;
  lastImportBy?: string;
  status: string;
  targets: string[];
  intake?: {
    fingerprint: string;
    rungVersion?: string;
    modelVersion: number;
    fileSizeBytes: number;
    archiveEntries?: number;
    counts: IntakeCounts;
    protectedBlocks: number;
  };
}

export interface IntakeTagView {
  name: string;
  dataType: string;
  address?: string;
  usage: string;
  kind: string;
  description?: string;
  scope: string;
  owner?: string;
  members: IntakeTagView[];
}

export interface IntakeRoutineView {
  name: string;
  kind: string;
  language: string;
  body:
    | { kind: 'empty' }
    | { kind: 'text'; lines: string[] }
    | { kind: 'opaque'; opaqueKind: string; reason: string; protected: boolean; text?: string }
    | {
        kind: 'rungs';
        rungs: Array<{
          number: number;
          title?: string;
          comment?: string;
          content:
            | { kind: 'ladder'; node: unknown }
            | { kind: 'text'; language: string; lines: string[] }
            | {
                kind: 'opaque';
                opaqueKind: string;
                reason: string;
                protected: boolean;
                text?: string;
              };
        }>;
      };
}

export interface IntakeProgramView {
  name: string;
  kind: string;
  folder?: string;
  number?: string;
  tags: IntakeTagView[];
  routines: IntakeRoutineView[];
}

export interface IntakeSnapshot {
  schemaVersion: 1;
  fileName: string;
  fileSizeBytes: number;
  fileSha256: string;
  fingerprint: string;
  rungVersion?: string;
  modelVersion: number;
  counts: IntakeCounts;
  facts: Array<{ label: string; value: string }>;
  diagnostics: RefDiagnostic[];
  source: {
    format: string;
    convention: string;
    reader: string;
    software?: string;
    softwareVersion?: string;
  };
  controller: { name: string; processor?: string; revision?: string };
  controllerTags: IntakeTagView[];
  programs: IntakeProgramView[];
  dataTypes: Array<{ name: string; kind: string; members: IntakeTagView[] }>;
  addOns: Array<{
    name: string;
    protected: boolean;
    parameters: IntakeTagView[];
    localTags: IntakeTagView[];
    routines: IntakeRoutineView[];
  }>;
  tasks: Array<{ name: string; kind: string; programs: string[] }>;
  modules: Array<{ name: string; catalogNumber?: string }>;
  coverage: {
    counts: IntakeCounts;
    protectedBlocks: Array<{ program: string; routine: string; kind: string; number?: string }>;
    routinesByBody: { rungs: number; text: number; opaque: number; empty: number };
    opaqueByReason: Record<string, number>;
    tagsWithAddress: number;
    tagsWithoutAddress: number;
    controllerTags: number;
    programTags: number;
    diagnosticsByCode: Record<string, number>;
  };
  xref: Array<{
    tag: string;
    scope: string;
    owner?: string;
    address?: string;
    dataType: string;
    uses: Array<{
      program: string;
      routine: string;
      location: string;
      instruction?: string;
      operand: string;
      access: string;
      source: string;
    }>;
    conditionFor: string[];
  }>;
}

export interface StagingItem {
  name: string;
  state: 'add' | 'unchanged' | 'conflict' | 'skipped';
  reason: string;
  scope: string;
  owner?: string;
  dataType: string;
  address?: string;
}

export interface StagingPreview {
  items: StagingItem[];
  summary: {
    add: number;
    unchanged: number;
    conflict: number;
    skipped: number;
    absentKept: number;
  };
  diagnostics: RefDiagnostic[];
  diff: string;
  tagsFile: string;
  tagsHash: string;
  controller: string;
}

export class IntakeApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly diagnostics: RefDiagnostic[];
  constructor(status: number, code: string, message: string, diagnostics: RefDiagnostic[] = []) {
    super(`${code}: ${message}`);
    this.name = 'IntakeApiError';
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

function toError(status: number, body: unknown): IntakeApiError {
  const rec = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const err =
    typeof rec['error'] === 'object' && rec['error'] !== null
      ? (rec['error'] as Record<string, unknown>)
      : {};
  return new IntakeApiError(
    status,
    typeof err['code'] === 'string' ? err['code'] : 'WA-E001',
    typeof err['message'] === 'string' ? err['message'] : `HTTP ${String(status)}`,
    Array.isArray(rec['diagnostics']) ? (rec['diagnostics'] as RefDiagnostic[]) : [],
  );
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
  if (!res.ok) throw toError(res.status, body);
  return body as T;
}

export interface IntakeHealth {
  available: boolean;
  expectedVersion: string;
  doctorVersion?: string;
  diagnostics: RefDiagnostic[];
}

export function fetchIntakeHealth(): Promise<IntakeHealth> {
  return requestJson<IntakeHealth>('/api/v1/intake/rung/health');
}

export function fetchIntakeArchives(): Promise<{
  archives: Array<{ entry: IntakeEntry; artifactsPresent: boolean }>;
}> {
  return requestJson('/api/v1/intake/archives');
}

export function fetchIntakeArchive(
  id: string,
): Promise<{ entry: IntakeEntry; snapshot: IntakeSnapshot }> {
  return requestJson(`/api/v1/intake/archives/${encodeURIComponent(id)}`);
}

export function deleteIntakeArchive(id: string): Promise<{ removed: IntakeEntry }> {
  return requestJson(`/api/v1/intake/archives/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function previewIntakeStaging(id: string): Promise<StagingPreview> {
  return requestJson(`/api/v1/intake/archives/${encodeURIComponent(id)}/staging/preview`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
}

export function commitIntakeStaging(
  id: string,
  selected: string[],
  expectedTagsHash: string,
): Promise<{ committed: string[]; tagsFile: string; tagsHash: string }> {
  return requestJson(`/api/v1/intake/archives/${encodeURIComponent(id)}/staging/commit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selected, expectedTagsHash }),
  });
}

/** Upload stream với tiến độ (XHR); server inspect + ghi sổ. */
export function uploadIntakeArchive(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ entry: IntakeEntry; snapshot: IntakeSnapshot; jobId?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/v1/intake/archives');
    for (const [name, value] of Object.entries(authHeaders())) xhr.setRequestHeader(name, value);
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.setRequestHeader('x-vcs-filename', encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress !== undefined) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let body: unknown;
      try {
        body = JSON.parse(xhr.responseText) as unknown;
      } catch {
        body = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as { entry: IntakeEntry; snapshot: IntakeSnapshot; jobId?: string });
      } else {
        reject(toError(xhr.status, body));
      }
    };
    xhr.onerror = () => { reject(new IntakeApiError(0, 'WA-E001', 'mất kết nối khi upload archive')); };
    xhr.send(file);
  });
}

/** Tải export tag CSV/XLSX (blob + tên file từ server). */
export async function downloadIntakeTags(id: string, format: 'csv' | 'xlsx'): Promise<void> {
  const res = await fetch(
    `/api/v1/intake/archives/${encodeURIComponent(id)}/tags/export?format=${format}`,
    { headers: authHeaders() },
  );
  if (!res.ok) {
    throw toError(res.status, await res.json().catch(() => ({})));
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `intake-tags.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

// ------------------------------------------------- baseline/diff P6.8.3

export interface IntakeBaseline {
  id: string;
  name: string;
  archiveId: string;
  fingerprint: string;
  fileSha256: string;
  rungVersion?: string;
  modelVersion: number;
  note?: string;
  createdAt: string;
  createdBy: string;
}

export interface IntakeDiffItem {
  category: string;
  state: 'added' | 'removed' | 'changed' | 'unknown-protected';
  kind: 'logic' | 'documentation' | 'unknown';
  key: string;
  leftName?: string;
  rightName?: string;
  detail: string;
  fields: Array<{ field: string; kind: string; left?: string; right?: string }>;
}

export interface IntakeDiffResult {
  diff: {
    fingerprintEqual: boolean;
    conclusion: string;
    label: { grade: string; reasons: string[] };
    summary: {
      added: number; removed: number; changed: number; unknownProtected: number;
      logic: number; documentation: number;
    };
    items: IntakeDiffItem[];
    limitations: string[];
    left: { fileName: string; fingerprint: string; rungVersion?: string };
    right: { fileName: string; fingerprint: string; rungVersion?: string };
  };
  meta: { leftId: string; rightId: string; baselineId?: string };
}

export interface IntakeDiffInput {
  leftId?: string;
  baselineId?: string;
  rightId: string;
}

export function fetchIntakeBaselines(): Promise<{
  baselines: Array<{ baseline: IntakeBaseline; archivePresent: boolean }>;
}> {
  return requestJson('/api/v1/intake/baselines');
}

export function createIntakeBaseline(input: {
  archiveId: string;
  name?: string;
  note?: string;
}): Promise<{ baseline: IntakeBaseline }> {
  return requestJson('/api/v1/intake/baselines', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function deleteIntakeBaseline(id: string): Promise<{ removed: IntakeBaseline }> {
  return requestJson(`/api/v1/intake/baselines/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchIntakeDiff(input: IntakeDiffInput): Promise<IntakeDiffResult> {
  return requestJson('/api/v1/intake/diff', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** Tải change report diff HTML/XLSX/JSON/ZIP (blob từ server). */
export async function downloadIntakeDiff(
  input: IntakeDiffInput,
  format: 'html' | 'xlsx' | 'json' | 'zip',
): Promise<void> {
  const res = await fetch('/api/v1/intake/diff/export', {
    method: 'POST',
    headers: { ...authHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify({ ...input, format }),
  });
  if (!res.ok) {
    throw toError(res.status, await res.json().catch(() => ({})));
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `intake-diff.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
