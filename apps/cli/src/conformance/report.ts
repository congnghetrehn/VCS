// Report conformance.json + conformance.html — @vcs/cli (M5 §10.3, P5.9a).
// JSON là nguồn sự thật máy đọc; HTML tĩnh, không phụ thuộc ngoài, escape đầy đủ.

import { formatValue } from './compare.js';
import { EXPERIMENT_IDS, type ConformanceReport } from './schema.js';

export function reportToJson(report: ConformanceReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Bảng 28 ô: hàng E01–E14, cột version xuất hiện trong report + V21/V19. */
export function matrixCells(report: ConformanceReport): Map<string, Map<string, string>> {
  const versions = new Set<string>(['V21', 'V19']);
  for (const c of report.cells) versions.add(c.version);
  const table = new Map<string, Map<string, string>>();
  for (const id of EXPERIMENT_IDS) {
    const row = new Map<string, string>();
    for (const v of versions) row.set(v, 'chưa đo');
    table.set(id, row);
  }
  for (const c of report.cells) {
    table.get(c.experiment)?.set(c.version, c.status);
  }
  // V19 chưa đo ghi planned theo OQ-460 A, trừ khi đã có kết quả thật.
  for (const id of EXPERIMENT_IDS) {
    const row = table.get(id) as Map<string, string>;
    if (row.get('V19') === 'chưa đo') {
      row.set('V19', 'planned — chưa đo (trial hết 22/12/2026)');
    }
  }
  return table;
}

export function reportToHtml(report: ConformanceReport): string {
  const table = matrixCells(report);
  const versions = [...(table.get('E01')?.keys() ?? [])];
  const head = versions.map((v) => `<th>${escapeHtml(v)}</th>`).join('');
  const rows = EXPERIMENT_IDS.map((id) => {
    const row = table.get(id) as Map<string, string>;
    const cells = versions
      .map((v) => {
        const s = row.get(v) as string;
        const cls = s === 'PASS' ? 'pass' : s === 'DIFF' ? 'diff' : s === 'ERROR' ? 'error' : 'notrun';
        return `<td class="${cls}">${escapeHtml(s)}</td>`;
      })
      .join('');
    return `<tr><th>${id}</th>${cells}</tr>`;
  }).join('\n');
  const details = report.cells
    .map((c) => {
      const diffRows = c.diffs
        .map(
          (d) =>
            `<tr><td>${String(d.scan)}</td><td>${escapeHtml(d.tag)}</td>` +
            `<td>${escapeHtml(formatValue(d.builtin))}</td><td>${escapeHtml(formatValue(d.target))}</td></tr>`,
        )
        .join('\n');
      const diffTable =
        c.diffs.length > 0
          ? `<table><thead><tr><th>scan</th><th>tag</th><th>builtin/kỳ vọng</th><th>target</th></tr></thead><tbody>${diffRows}</tbody></table>` +
            (c.diffCount > c.diffs.length
              ? `<p>Hiển thị ${String(c.diffs.length)}/${String(c.diffCount)} diff.</p>`
              : '')
          : '';
      const reason = c.reason !== '' ? `<p>${escapeHtml(c.reason)}</p>` : '';
      const hint = c.semanticsHint !== '' ? `<p>${escapeHtml(c.semanticsHint)}</p>` : '';
      return `<section><h3>${escapeHtml(c.experiment)} × ${escapeHtml(c.version)} — ${escapeHtml(c.status)}</h3>${reason}${diffTable}${hint}</section>`;
    })
    .join('\n');
  const s = report.summary;
  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><title>Conformance E01–E14</title>
<style>body{font-family:system-ui,sans-serif;margin:2rem}table{border-collapse:collapse;margin:1rem 0}th,td{border:1px solid #999;padding:.3rem .6rem;text-align:left}.pass{background:#d7f0d7}.diff{background:#f6d7d7}.error{background:#f3e2b3}.notrun{color:#666}</style>
</head>
<body>
<h1>Conformance E01–E14</h1>
<p>Target: ${escapeHtml(report.target)} · instance: ${escapeHtml(report.instance)} · compare: ${escapeHtml(report.compare)}</p>
<p>PASS ${String(s.PASS)} · DIFF ${String(s.DIFF)} · ERROR ${String(s.ERROR)} · NOT_RUN ${String(s.NOT_RUN)}</p>
<table><thead><tr><th>Thí nghiệm</th>${head}</tr></thead><tbody>
${rows}
</tbody></table>
${details}
</body>
</html>
`;
}
