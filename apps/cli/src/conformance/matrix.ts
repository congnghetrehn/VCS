// Cập nhật vùng conformance trong docs/compat-matrix.md — @vcs/cli
// (M5 §10.3 + version-framework §7, P5.9a). Chỉ kết quả --target plcsim mới
// cập nhật ô version thật; fake không chạm matrix (A3). Ô chưa đo giữ
// `chưa đo`, V19 planned theo OQ-460 A. Generator có --check cho gate.

import { matrixCells } from './report.js';
import { ConformanceError, EXPERIMENT_IDS, type ConformanceReport } from './schema.js';

export const MATRIX_START = '<!-- conformance:start -->';
export const MATRIX_END = '<!-- conformance:end -->';

/** Bảng markdown 28 ô (E01–E14 × V21/V19) từ report plcsim. */
export function conformanceMatrixMarkdown(report: ConformanceReport): string {
  if (report.targetKind !== 'plcsim') {
    throw new ConformanceError(
      'CONF-005',
      'compat-matrix chỉ nhận kết quả --target plcsim — kết quả fake không phải bằng chứng conformance (A3)',
    );
  }
  const table = matrixCells(report);
  const lines = [
    '| Thí nghiệm | V21 | V19 |',
    '|---|---|---|',
    ...EXPERIMENT_IDS.map((id) => {
      const row = table.get(id) as Map<string, string>;
      return `| ${id} | ${row.get('V21') as string} | ${row.get('V19') as string} |`;
    }),
  ];
  return lines.join('\n');
}

/** Bảng mặc định khi chưa đo live nào (P5.9a). */
export function emptyMatrixMarkdown(): string {
  const lines = [
    '| Thí nghiệm | V21 | V19 |',
    '|---|---|---|',
    ...EXPERIMENT_IDS.map(
      (id) => `| ${id} | chưa đo | planned — chưa đo (trial hết 22/12/2026) |`,
    ),
  ];
  return lines.join('\n');
}

/** Thay vùng đánh dấu trong markdown; thiếu marker → lỗi rõ. */
export function applyMatrixRegion(markdown: string, regionBody: string): string {
  const start = markdown.indexOf(MATRIX_START);
  const end = markdown.indexOf(MATRIX_END);
  if (start < 0 || end < 0 || end < start) {
    throw new ConformanceError(
      'CONF-005',
      `docs/compat-matrix.md thiếu vùng ${MATRIX_START} … ${MATRIX_END} — thêm marker quanh bảng conformance rồi chạy lại`,
    );
  }
  return (
    markdown.slice(0, start + MATRIX_START.length) +
    '\n' +
    regionBody +
    '\n' +
    markdown.slice(end)
  );
}

/** --check: vùng hiện tại có khớp regionBody không. */
export function matrixRegionMatches(markdown: string, regionBody: string): boolean {
  try {
    return applyMatrixRegion(markdown, regionBody) === markdown;
  } catch {
    return false;
  }
}
