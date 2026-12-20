// Client fetch typed cho API TIA Import (P5.9a, M5 §11.2) — @vcs/web.
// Kiểu response khai lại theo JSON server trả (web không import
// vendor-siemens theo đồ thị phụ thuộc). Lỗi HTTP → TiaApiError giữ
// message + report/diagnostics nếu server kèm (commit bị từ chối).
import type { Diagnostic } from '@vcs/schemas';
import type { FetchFn } from './test.js';

export type TiaImportMode = 'symbols' | 'logic' | 'all';

export interface TiaReportBlockWire {
  name: string;
  number?: number | undefined;
  kind: string;
  language?: string | undefined;
  memoryLayout?: string | undefined;
  status: 'OK' | 'PARTIAL' | 'UNSUPPORTED' | 'SKIPPED';
  source: string;
  tags: number;
  notes: string[];
}

export interface TiaReportWire {
  generatedAt: string;
  tiaVersion?: string | undefined;
  exporterVersion?: string | undefined;
  blocks: TiaReportBlockWire[];
  metrics: {
    files: number;
    blocks: number;
    tags: number;
    skipped: number;
    partial: number;
    warnings: number;
    errors: number;
    logicBlocks?: number | undefined;
    logicConverted?: number | undefined;
    logicNetworks?: number | undefined;
    logicNetworksEmpty?: number | undefined;
    logicSclLines?: number | undefined;
    logicRate?: number | undefined;
    logicUnsupported?: string[] | undefined;
  };
  conflicts: Array<{ imported: string; kept: string; reason: string }>;
  warnings: Diagnostic[];
  notes: string[];
  organization: Array<{ ob: number; block: string }>;
  files: Array<{ path: string; sha256: string }>;
}

export interface TiaTagDiffWire {
  added: string[];
  removed: string[];
  changed: string[];
  unchanged: number;
}

export interface TiaImportResultWire {
  dir: string;
  mode: TiaImportMode;
  controller: string;
  report: TiaReportWire;
  diagnostics: Diagnostic[];
  organization: Array<{ ob: number; block: string }>;
  tagDiff: TiaTagDiffWire;
  tagCount: number;
  commit: { applied: boolean; refused: boolean };
  filesWritten?: string[] | undefined;
  restartRequired?: boolean | undefined;
}

export class TiaApiError extends Error {
  readonly status: number;
  readonly result: TiaImportResultWire | undefined;

  constructor(status: number, message: string, result?: TiaImportResultWire) {
    super(message);
    this.name = 'TiaApiError';
    this.status = status;
    this.result = result;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

async function fetchJson(
  fetchFn: FetchFn,
  url: string,
  payload: unknown,
): Promise<TiaImportResultWire> {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    let message = `HTTP ${String(res.status)}`;
    if (isRecord(body) && isRecord(body['error']) && typeof body['error']['message'] === 'string') {
      message = body['error']['message'];
    }
    const result =
      isRecord(body) && isRecord(body['report'])
        ? (body as unknown as TiaImportResultWire)
        : undefined;
    throw new TiaApiError(res.status, message, result);
  }
  return body as TiaImportResultWire;
}

export interface TiaClient {
  importDryRun(dir: string, mode: TiaImportMode): Promise<TiaImportResultWire>;
  importCommit(dir: string, mode: TiaImportMode): Promise<TiaImportResultWire>;
}

export function createTiaClient(fetchFn: FetchFn = fetch): TiaClient {
  return {
    importDryRun: (dir, mode) => fetchJson(fetchFn, '/api/v1/tia/import', { dir, mode }),
    importCommit: (dir, mode) => fetchJson(fetchFn, '/api/v1/tia/import/commit', { dir, mode }),
  };
}

/** Tóm tắt Compatibility Report 1 dòng (thuần, cho UI + test). */
export function tiaReportSummary(report: TiaReportWire): string {
  const m = report.metrics;
  const base = `${String(m.files)} file · ${String(m.blocks)} block · ${String(m.tags)} tag · ${String(m.skipped)} skipped · ${String(m.partial)} partial · ${String(m.warnings)} warning · ${String(m.errors)} error`;
  if (m.logicBlocks === undefined) return base;
  return `${base} · logic ${String(m.logicConverted ?? 0)}/${String(m.logicBlocks)} converted`;
}

/** Đếm block theo trạng thái (thuần). */
export function tiaBlockStatusCounts(
  report: TiaReportWire,
): Record<'OK' | 'PARTIAL' | 'UNSUPPORTED' | 'SKIPPED', number> {
  const counts = { OK: 0, PARTIAL: 0, UNSUPPORTED: 0, SKIPPED: 0 };
  for (const b of report.blocks) counts[b.status] += 1;
  return counts;
}

/** Dòng diff tag (thuần): added/removed/changed/unchanged. */
export function tiaDiffSummary(diff: TiaTagDiffWire): string {
  return `+${String(diff.added.length)} / -${String(diff.removed.length)} / ~${String(diff.changed.length)} / =${String(diff.unchanged)}`;
}
