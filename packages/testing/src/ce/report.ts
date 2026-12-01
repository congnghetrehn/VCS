// Báo cáo import C&E (M3 §7.5, P3.5) — mirror io-list/report.ts.
// JSON `{generatedAt, file, sheet, profile?, stats, diagnostics, diff,
// filesWritten?}` + HTML cùng dữ liệu (template chuỗi, escape HTML,
// không dep). `generatedAt` inject từ ngoài (CLI dùng wall time;
// test truyền cố định để tất định).

import type { Diagnostic } from '@vcs/schemas';
import type { CeDiffResult } from './diff.js';
import type { CeMatrix } from './model.js';

export interface CeImportReportStats {
  causes: number;
  effects: number;
  cells: number;
  errors: number;
  warnings: number;
  infos: number;
  added: number;
  removed: number;
  changed: number;
  unchanged: number;
  skippedManual: number;
  diagnosticsByCode: Record<string, number>;
}

export interface CeImportReport {
  generatedAt: string;
  file: string;
  sheet?: string;
  profile?: string;
  stats: CeImportReportStats;
  diagnostics: Diagnostic[];
  diff: CeDiffResult;
  filesWritten?: string[];
}

export function buildCeReport(input: {
  generatedAt: string;
  file: string;
  sheet?: string;
  profile?: string;
  matrix: CeMatrix;
  diagnostics: Diagnostic[];
  diff: CeDiffResult;
  filesWritten?: string[];
}): CeImportReport {
  const { matrix, diagnostics, diff } = input;
  const diagnosticsByCode: Record<string, number> = {};
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const d of diagnostics) {
    diagnosticsByCode[d.code] = (diagnosticsByCode[d.code] ?? 0) + 1;
    if (d.severity === 'error') errors += 1;
    else if (d.severity === 'warning') warnings += 1;
    else infos += 1;
  }
  const changedIds = new Set(diff.changed.map((c) => `${c.kind}:${c.id.toLowerCase()}`));
  const report: CeImportReport = {
    generatedAt: input.generatedAt,
    file: input.file,
    stats: {
      causes: matrix.causes.length,
      effects: matrix.effects.length,
      cells: matrix.cells.length,
      errors,
      warnings,
      infos,
      added: diff.addedCauses.length + diff.addedEffects.length + diff.addedCells.length,
      removed: diff.removedCauses.length + diff.removedEffects.length + diff.removedCells.length,
      changed: changedIds.size,
      unchanged: diff.unchangedCauses.length + diff.unchangedEffects.length + diff.unchangedCells.length,
      skippedManual: diff.skippedManual.length,
      diagnosticsByCode,
    },
    diagnostics,
    diff,
  };
  if (input.sheet !== undefined) report.sheet = input.sheet;
  if (input.profile !== undefined) report.profile = input.profile;
  if (input.filesWritten !== undefined) report.filesWritten = input.filesWritten;
  return report;
}

export function ceReportToJson(report: CeImportReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return escapeHtml(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return escapeHtml(JSON.stringify(value));
}

function section(title: string, rows: string): string {
  if (rows === '') return `<h2>${escapeHtml(title)}</h2><p>Không có.</p>`;
  return `<h2>${escapeHtml(title)}</h2>${rows}`;
}

function listSection(title: string, items: string[]): string {
  if (items.length === 0) return section(title, '');
  return section(
    title,
    `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`,
  );
}

/** HTML tất định từ cùng dữ liệu JSON (không dep, không script). */
export function ceReportToHtml(report: CeImportReport): string {
  const s = report.stats;
  const statRows: [string, number][] = [
    ['Cause', s.causes],
    ['Effect', s.effects],
    ['Cell', s.cells],
    ['Lỗi', s.errors],
    ['Cảnh báo', s.warnings],
    ['Info', s.infos],
    ['Thêm', s.added],
    ['Xóa', s.removed],
    ['Đổi', s.changed],
    ['Không đổi', s.unchanged],
    ['Bỏ qua (manual)', s.skippedManual],
  ];
  const diagRows = report.diagnostics
    .map(
      (d) =>
        `<tr><td>${escapeHtml(d.code)}</td><td>${escapeHtml(d.severity)}</td>` +
        `<td>${d.line === undefined ? '—' : String(d.line)}</td><td>${escapeHtml(d.message)}</td></tr>`,
    )
    .join('');
  const changedRows = report.diff.changed
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.kind)}</td><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.field)}</td>` +
        `<td>${fmt(c.old)}</td><td>${fmt(c.next)}</td></tr>`,
    )
    .join('');
  const skippedRows = report.diff.skippedManual
    .map(
      (m) =>
        `<tr><td>${escapeHtml(m.kind)}</td><td>${escapeHtml(m.id)}</td><td>${escapeHtml(m.reason)}</td>` +
        `<td>${escapeHtml(m.fields.join(', ') || '—')}</td></tr>`,
    )
    .join('');
  return [
    '<!DOCTYPE html>',
    '<html lang="vi"><head><meta charset="utf-8">',
    `<title>Báo cáo import C&E — ${escapeHtml(report.file)}</title>`,
    '<style>body{font-family:system-ui,sans-serif;margin:2em}table{border-collapse:collapse}td,th{border:1px solid #999;padding:.3em .6em;text-align:left}</style>',
    '</head><body>',
    `<h1>Báo cáo import C&E — ${escapeHtml(report.file)}</h1>`,
    `<p>Tạo lúc: ${escapeHtml(report.generatedAt)}${report.sheet !== undefined ? ` · Sheet: ${escapeHtml(report.sheet)}` : ''}${report.profile !== undefined ? ` · Profile: ${escapeHtml(report.profile)}` : ''}</p>`,
    '<h2>Thống kê</h2>',
    `<table>${statRows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${String(v)}</td></tr>`).join('')}</table>`,
    section(
      'Diagnostics',
      diagRows === ''
        ? ''
        : `<table><tr><th>Mã</th><th>Mức</th><th>Dòng</th><th>Thông báo</th></tr>${diagRows}</table>`,
    ),
    listSection('Thêm cause', report.diff.addedCauses),
    listSection('Xóa cause', report.diff.removedCauses),
    listSection('Thêm effect', report.diff.addedEffects),
    listSection('Xóa effect', report.diff.removedEffects),
    listSection('Thêm cell', report.diff.addedCells),
    listSection('Xóa cell', report.diff.removedCells),
    section(
      'Đổi',
      changedRows === ''
        ? ''
        : `<table><tr><th>Loại</th><th>Id</th><th>Trường</th><th>Cũ</th><th>Mới</th></tr>${changedRows}</table>`,
    ),
    section(
      'Bỏ qua (manual)',
      skippedRows === ''
        ? ''
        : `<table><tr><th>Loại</th><th>Id</th><th>Lý do</th><th>Trường</th></tr>${skippedRows}</table>`,
    ),
    report.filesWritten === undefined
      ? ''
      : listSection('File đã ghi', report.filesWritten),
    '</body></html>',
    '',
  ].join('\n');
}
