// Compatibility Report — @vcs/vendor-siemens (M5 §9.8, P5.7).
// JSON tất định + HTML (escape local — vendor-siemens không import
// importers theo dep-cruiser).
import type { Diagnostic } from '@vcs/schemas';

export type ReportBlockStatus = 'OK' | 'PARTIAL' | 'UNSUPPORTED' | 'SKIPPED';

export interface ReportBlock {
  name: string;
  number?: number;
  kind: string;
  language?: string;
  memoryLayout?: string;
  status: ReportBlockStatus;
  source: string;
  tags: number;
  notes: string[];
}

export interface ReportMetrics {
  files: number;
  blocks: number;
  tags: number;
  skipped: number;
  partial: number;
  warnings: number;
  errors: number;
  /** P5.8 (mode logic/all): số block logic / đã convert / mạng / dòng SCL. */
  logicBlocks?: number;
  logicConverted?: number;
  logicNetworks?: number;
  /** Số mạng `<NetworkSource />` rỗng đã bỏ qua (OQ-447, T-OQ-006). */
  logicNetworksEmpty?: number;
  logicSclLines?: number;
  /** Tỉ lệ convert logic (0..1, làm tròn 2 chữ số) — undefined khi không chạy logic. */
  logicRate?: number;
  /** Lệnh chưa hỗ trợ gặp trong logic (SML-U003, đã dedup + sort). */
  logicUnsupported?: string[];
}

export interface ReportConflict {
  imported: string;
  kept: string;
  reason: string;
}

export interface CompatibilityReport {
  generatedAt: string;
  tiaVersion?: string;
  exporterVersion?: string;
  blocks: ReportBlock[];
  metrics: ReportMetrics;
  conflicts: ReportConflict[];
  warnings: Diagnostic[];
  notes: string[];
  organization: { ob: number; block: string }[];
  files: { path: string; sha256: string }[];
}

/** Giới hạn đã biết của đợt import này (ghi vào mọi report). */
export const REPORT_NOTES: readonly string[] = [
  'Offset chuẩn (standard DB) theo M1 §3.4 — chưa đo kiểm trên TIA V21 (VERIFY E11).',
  'Chỉ kiểm chứng với file export TIA V21 (Engineering version V21); V19 chưa kiểm chứng (OQ-435).',
  'Logic (SCL/LAD/FBD) import từ P5.8 (mode logic/all); STL/GRAPH/... chưa hỗ trợ (SML-U001).',
  'Không có XSD SimaticML (F-007) — parser dựa vào mẫu file thật.',
];

/** JSON tất định (thứ tự key theo thứ tự khởi tạo của object). */
export function reportToJson(report: CompatibilityReport): string {
  return JSON.stringify(report, null, 2);
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function reportToHtml(report: CompatibilityReport): string {
  const rows = report.blocks
    .map(
      (b) =>
        `<tr><td>${escapeHtml(b.name)}</td><td>${b.number !== undefined ? String(b.number) : ''}</td><td>${escapeHtml(b.kind)}</td><td>${escapeHtml(b.language ?? '')}</td><td>${escapeHtml(b.memoryLayout ?? '')}</td><td>${b.status}</td><td>${String(b.tags)}</td><td>${escapeHtml(b.source)}</td><td>${b.notes.map(escapeHtml).join('<br>')}</td></tr>`,
    )
    .join('\n');
  const warnings = report.warnings
    .map((w) => `<li><b>${escapeHtml(w.code)}</b> ${escapeHtml(w.message)}</li>`)
    .join('\n');
  const notes = report.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('\n');
  const m = report.metrics;
  const logicSection =
    m.logicBlocks !== undefined
      ? `<h2>Logic</h2>
<p>Blocks: ${String(m.logicBlocks)} · Converted: ${String(m.logicConverted ?? 0)} · Networks: ${String(m.logicNetworks ?? 0)} · Empty networks: ${String(m.logicNetworksEmpty ?? 0)} · SCL lines: ${String(m.logicSclLines ?? 0)} · Rate: ${m.logicRate !== undefined ? String(m.logicRate) : '—'}</p>
${(m.logicUnsupported ?? []).length > 0 ? `<p>Unsupported (SML-U003):</p>
<ul>
${(m.logicUnsupported ?? []).map((u) => `<li>${escapeHtml(u)}</li>`).join('\n')}
</ul>` : ''}`
      : '';
  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><title>Compatibility Report — SimaticML import</title></head>
<body>
<h1>Compatibility Report — SimaticML import</h1>
<p>Generated: ${escapeHtml(report.generatedAt)}${report.tiaVersion !== undefined ? ` · TIA ${escapeHtml(report.tiaVersion)}` : ''}${report.exporterVersion !== undefined ? ` · exporter ${escapeHtml(report.exporterVersion)}` : ''}</p>
<p>Files: ${String(m.files)} · Blocks: ${String(m.blocks)} · Tags: ${String(m.tags)} · Skipped: ${String(m.skipped)} · Partial: ${String(m.partial)} · Warnings: ${String(m.warnings)} · Errors: ${String(m.errors)}</p>
<h2>Blocks</h2>
<table border="1">
<tr><th>Name</th><th>Number</th><th>Kind</th><th>Language</th><th>Layout</th><th>Status</th><th>Tags</th><th>Source</th><th>Notes</th></tr>
${rows}
</table>
${logicSection}
<h2>Warnings</h2>
<ul>
${warnings}
</ul>
<h2>Notes</h2>
<ul>
${notes}
</ul>
</body>
</html>
`;
}
