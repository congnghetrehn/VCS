// Mô hình báo cáo thuần — @vcs/report (M6 §9.11, P6.3.9 Q1=A
// docs/plans/P6.3.9.md): một ReportDocument sinh HTML (bản gốc)/
// XLSX/JSON/JUnit. Ô null = thiếu tường minh (không điền 0 giả);
// số giữ số thật cho XLSX. Biên server/CLI gom dữ liệu thật vào đây.

import { createHash } from 'node:crypto';
import { RPT_CATALOG, diag, type Diagnostic, type ReportKind } from '@vcs/schemas';

export type { ReportKind };

/** Loại có dữ liệu thật (P6.3.9 + loopcheck/sat P6.3.10); còn lại hiện chưa có-phase mở. */
export const REPORT_KINDS: ReadonlyArray<{
  kind: ReportKind;
  available: boolean;
  phase?: string;
  needsSource: 'fat-session' | 'run' | 'none';
}> = [
  { kind: 'fat', available: true, needsSource: 'fat-session' },
  { kind: 'run', available: true, needsSource: 'run' },
  { kind: 'coverage', available: true, needsSource: 'none' },
  { kind: 'design-review', available: true, needsSource: 'none' },
  { kind: 'consistency', available: true, needsSource: 'none' },
  { kind: 'traceability', available: true, needsSource: 'none' },
  { kind: 'sat', available: true, needsSource: 'fat-session' },
  { kind: 'loopcheck', available: true, needsSource: 'fat-session' },
  { kind: 'equivalence', available: true, needsSource: 'run' },
  { kind: 'mutation', available: true, needsSource: 'run' },
  { kind: 'calibration', available: false, phase: 'M6.4+', needsSource: 'none' },
  { kind: 'training', available: false, phase: 'P6.4.6', needsSource: 'none' },
];

export function reportKindInfo(kind: ReportKind): (typeof REPORT_KINDS)[number] {
  return REPORT_KINDS.find((k) => k.kind === kind) as (typeof REPORT_KINDS)[number];
}

export interface LocalizedText {
  vi: string;
  en: string;
}

export function lt(vi: string, en: string): LocalizedText {
  return { vi, en };
}

/** Ô bảng: null = thiếu tường minh; number = số thật (XLSX giữ số). */
export type ReportCell = string | number | boolean | null;

export interface ReportColumn {
  key: string;
  label: LocalizedText;
  numeric?: boolean;
}

export interface ReportTable {
  id: string;
  title: LocalizedText;
  columns: ReportColumn[];
  rows: Array<Record<string, ReportCell>>;
  /** Ghi chú dưới bảng (giới hạn/thiếu dữ liệu), hiện tường minh. */
  notes?: LocalizedText[];
}

export interface ReportSection {
  /** Khóa mục: khớp toggle mẫu (gate/steps/punch/...) hoặc tự do. */
  id: string;
  title: LocalizedText;
  paragraphs?: LocalizedText[];
  tables?: ReportTable[];
  /** Mục thiếu dữ liệu: liệt kê chỗ thiếu, không bỏ qua im lặng. */
  missing?: LocalizedText[];
}

export interface ReportEvidence {
  artifactId: string;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  stepId?: string;
}

export interface ReportSignature {
  name: string;
  role: string;
  company?: string;
  at: string;
  contentHash?: string;
  statementVersion?: number;
  current: boolean;
}

export interface ReportDocument {
  kind: ReportKind;
  title: LocalizedText;
  subtitle?: LocalizedText;
  projectName: string;
  /** Phiên FAT/run id nguồn (vắng với báo cáo toàn dự án). */
  sourceId?: string;
  sourceState?: string;
  draft: boolean;
  draftReason?: LocalizedText;
  /** Metadata thời điểm sinh — loại khỏi content hash. */
  generatedAt?: string;
  summary: Array<{ label: LocalizedText; value: ReportCell }>;
  sections: ReportSection[];
  evidence: ReportEvidence[];
  signatures: ReportSignature[];
  /** Tuyên bố giới hạn (ký lite/X-009/UNVERIFIED...) hiện trên bìa+ký. */
  limitations: LocalizedText[];
  /** Testcase cho JUnit (bước FAT/test run); vắng = suy từ bảng steps. */
  testCases?: Array<{
    id: string;
    name: string;
    status: 'pass' | 'fail' | 'skipped' | 'error';
    detail?: string;
  }>;
}

export function rptDiag(code: string, message: string, file?: string): Diagnostic {
  const info = RPT_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, file !== undefined ? { file } : undefined, info?.hint);
}

/** JSON tất định: khóa object sắp xếp đệ quy (như fat content hash). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Hash nội dung báo cáo: sha256 canonical JSON của document loại
 * generatedAt — cùng đầu vào cùng hash, sinh lại lúc khác không đổi.
 */
export function reportContentHash(doc: ReportDocument): string {
  const rest: Record<string, unknown> = { ...doc };
  delete rest['generatedAt'];
  return sha256Hex(canonicalJson({ v: 1, ...rest }));
}
