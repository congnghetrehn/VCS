// Báo cáo HTML tự chứa (M3 §10.3 + §10.5, P3.4).
// Một file duy nhất: CSS/JS/SVG inline, không phụ thuộc mạng; in được A4
// (`@media print`); đa ngôn ngữ vi/en; `results.json` nhúng trong
// `<script type="application/json" id="vcs-results">`.
// **Tất định:** cùng `RunResult` (+ cùng danh sách UNVERIFIED) → cùng HTML
// từng byte — ngày dựng báo cáo lấy từ `run.meta.runAtUtc` (nằm ngoài
// resultsHash, §10.5), không dùng đồng hồ wall ở đây.
//
// Giới hạn biết trước (P3.4): vùng `notBefore` chưa tô trên biểu đồ —
// `ExpectationResult` chưa mang `notBeforeMs` (executor P3.3 không ghi);
// marker armed/deadline/resolved + vùng `never` vi phạm đã có.

import type { ExpectationResult, TestResult } from '../exec/types.js';
import type { RunResult } from '../runner/types.js';
import { evidenceChart, valueAt, type ChartMarker, type ChartRegion } from './charts.js';
import { getReportStrings, type ReportStrings } from './i18n.js';

/** Cảnh báo khi HTML vượt 15 MB (M3 §13: giới hạn 25 MB). */
export const HTML_SIZE_WARN_BYTES = 15 * 1024 * 1024;

export interface BuildReportHtmlOptions {
  lang?: string;
  unverified?: string[];
  sourceFiles?: { path: string; hash: string }[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Slug an toàn cho neo `#test-<id>` (id test có thể chứa `/`, `:`...). */
export function testAnchorId(id: string): string {
  return `test-${id.replace(/[^A-Za-z0-9_.-]/g, '-')}`;
}

function statusLabel(t: ReportStrings, status: string): string {
  const key = status.toLowerCase();
  return t[key] ?? status;
}

const CSS = `
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#24292f;margin:0 auto;max-width:1020px;padding:24px;line-height:1.5}
h1{font-size:26px;margin:0 0 8px}h2{font-size:20px;border-bottom:1px solid #d0d7de;padding-bottom:4px;margin-top:36px}
h3{font-size:16px;margin:20px 0 8px}
table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #d0d7de;padding:6px 8px;text-align:left;font-size:13px}
th{background:#f6f8fa}thead{display:table-header-group}
details{border:1px solid #d0d7de;border-radius:6px;padding:10px 12px;margin:10px 0}
summary{cursor:pointer;font-weight:600}
.badge{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;color:#fff}
.badge-PASS{background:#1a7f37}.badge-FAIL{background:#cf222e}.badge-ERROR{background:#8250df}
.badge-SKIP{background:#57606a}.badge-UNBOUND{background:#9a6700}.badge-NOT_RUN{background:#57606a}
.bar{display:flex;height:18px;border-radius:4px;overflow:hidden;margin:8px 0}
.bar div{height:100%}
.meta td:first-child{font-weight:600;width:180px}
.chart{break-inside:avoid;margin:12px 0}
.filters{margin:8px 0;display:flex;gap:8px}
.filters input,.filters select{padding:6px;font-size:13px}
.sig{display:flex;gap:24px;margin-top:16px}
.sig div{flex:1;border-top:1px solid #24292f;padding-top:6px;min-height:90px}
@media print{
@page{size:A4;margin:14mm}
body{max-width:none;padding:0}
section{page-break-before:always}
section:first-of-type{page-break-before:avoid}
.chart,details,table{break-inside:avoid}
.filters{display:none}
}
`;

export function buildReportHtml(run: RunResult, opts: BuildReportHtmlOptions = {}): string {
  const t = getReportStrings(opts.lang ?? run.meta.lang);
  const unverified = opts.unverified ?? [];
  const s = run.summary;
  const total = Math.max(1, s.total);
  const pct = (n: number): string => `${((n / total) * 100).toFixed(1)}%`;
  const esc = escapeHtml;

  const parts: string[] = [];
  parts.push('<!DOCTYPE html>');
  parts.push(`<html lang="${esc(run.meta.lang)}">`);
  parts.push('<head><meta charset="utf-8">');
  parts.push(`<title>${esc(t.reportTitle ?? 'FAT Report')} — ${esc(run.meta.project)}</title>`);
  parts.push(`<style>${CSS}</style></head><body>`);

  // --- 1. Trang bìa & tóm tắt (§10.3 mục 1) ---
  parts.push('<section>');
  parts.push(`<h1>${esc(t.reportTitle ?? 'FAT Report')} — ${esc(run.meta.project)}</h1>`);
  parts.push('<table class="meta"><tbody>');
  const metaRows: [string, string][] = [
    [t.controller ?? 'Controller', run.meta.controller !== undefined
      ? `${run.meta.controller.id}${run.meta.controller.vendor !== undefined ? ` (${run.meta.controller.vendor})` : ''}${run.meta.controller.mode !== undefined ? ` — ${run.meta.controller.mode}` : ''}`
      : '—'],
    [t.vcsVersion ?? 'VCS version', run.meta.vcsVersion],
    [t.projectHash ?? 'projectHash', run.meta.projectHash ?? '—'],
    [t.gitCommit ?? 'Git commit', run.meta.gitCommit ?? '—'],
    [t.runAt ?? 'Run at', `${run.meta.runAtUtc} (${run.meta.timezone})`],
    [t.operator ?? 'Operator', run.meta.operator ?? '—'],
    [t.machine ?? 'Machine', `${run.meta.machine.os} / Node ${run.meta.machine.node} / ${run.meta.machine.cpu}`],
    [t.seed ?? 'Seed', String(run.meta.seed)],
    [t.simConfig ?? 'Simulation config', `stepMs=${String(run.meta.sim.stepMs)} plcScanMs=${String(run.meta.sim.plcScanMs)} timeScale=${run.meta.sim.timeScale}`],
    [t.resultsHash ?? 'resultsHash', run.resultsHash],
  ];
  for (const [k, v] of metaRows) {
    parts.push(`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`);
  }
  parts.push('</tbody></table>');
  parts.push(
    `<p>${esc(t.summary ?? 'Summary')}: ` +
    `${statusLabel(t, 'PASS')} ${String(s.pass)} · ${statusLabel(t, 'FAIL')} ${String(s.fail)} · ` +
    `${statusLabel(t, 'ERROR')} ${String(s.error)} · ${statusLabel(t, 'SKIP')} ${String(s.skip)} · ` +
    `${statusLabel(t, 'UNBOUND')} ${String(s.unbound)} · ${statusLabel(t, 'NOT_RUN')} ${String(s.notRun)} ` +
    `(${String(s.total)} ${esc(t.tests ?? 'tests')}) — ` +
    `${esc(t.simTime ?? 'Sim time')} ${String(s.simMs)} ms · ${esc(t.wallTime ?? 'Wall time')} ${String(s.wallMs)} ms</p>`,
  );
  parts.push('<div class="bar" role="img" aria-label="summary">');
  const segs: [number, string][] = [
    [s.pass, '#1a7f37'],
    [s.fail, '#cf222e'],
    [s.error, '#8250df'],
    [s.skip + s.unbound + s.notRun, '#57606a'],
  ];
  for (const [n, color] of segs) {
    if (n > 0) parts.push(`<div style="width:${pct(n)};background:${color}"></div>`);
  }
  parts.push('</div>');
  parts.push(`<p>${esc(t.generatedFrom ?? '')}</p>`);
  parts.push('</section>');

  // --- 2. Mức tuân thủ & giới hạn (§10.3 mục 2) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.compliance ?? 'Compliance')}</h2>`);
  parts.push(`<p>${esc(t.simDisclaimer ?? '')}</p>`);
  parts.push(`<h3>${esc(t.unverifiedTitle ?? 'UNVERIFIED')}</h3>`);
  if (unverified.length === 0) {
    parts.push(`<p>${esc(t.unverifiedEmpty ?? '')}</p>`);
  } else {
    parts.push('<ul>');
    for (const item of unverified) parts.push(`<li>${esc(item)}</li>`);
    parts.push('</ul>');
  }
  parts.push('</section>');

  // --- 3. Bảng test (§10.3 mục 3) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.testTable ?? 'Tests')}</h2>`);
  parts.push('<div class="filters">');
  parts.push(
    `<select id="vcs-filter-status" aria-label="filter"><option value="">${esc(t.filterAll ?? 'All')}</option>` +
    ['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN'].map(
      (st) => `<option value="${st}">${esc(statusLabel(t, st))}</option>`,
    ).join('') +
    '</select>',
  );
  parts.push(`<input id="vcs-filter-text" type="search" placeholder="${esc(t.searchPlaceholder ?? '')}" aria-label="search">`);
  parts.push('</div>');
  parts.push('<table id="vcs-test-table"><thead><tr>');
  for (const col of [t.colId ?? 'ID', t.colTitle ?? 'Title', t.colReq ?? 'Requirement', t.colResult ?? 'Result', t.colSim ?? 'Sim (ms)']) {
    parts.push(`<th>${esc(col)}</th>`);
  }
  parts.push('</tr></thead><tbody>');
  for (const test of run.tests) {
    parts.push(
      `<tr data-status="${test.status}" data-search="${esc(`${test.id} ${test.title}`.toLowerCase())}">` +
      `<td><a href="#${testAnchorId(test.id)}">${esc(test.id)}</a></td>` +
      `<td>${esc(test.title)}</td>` +
      `<td>${esc(test.requirement.join(', '))}</td>` +
      `<td><span class="badge badge-${test.status}">${esc(statusLabel(t, test.status))}</span></td>` +
      `<td>${String(test.simDurationMs)}</td></tr>`,
    );
  }
  if (run.tests.length === 0) {
    parts.push(`<tr><td colspan="5">${esc(t.noTests ?? '')}</td></tr>`);
  }
  parts.push('</tbody></table>');
  parts.push('</section>');

  // --- 4. Chi tiết từng test (§10.3 mục 4) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.details ?? 'Details')}</h2>`);
  for (const test of run.tests) {
    parts.push(`<details id="${testAnchorId(test.id)}">`);
    parts.push(
      `<summary>${esc(test.id)} — ${esc(test.title)} ` +
      `<span class="badge badge-${test.status}">${esc(statusLabel(t, test.status))}</span></summary>`,
    );
    if (test.requirement.length > 0) {
      parts.push(`<p>${esc(t.colReq ?? 'Requirement')}: ${esc(test.requirement.join(', '))}</p>`);
    }
    if (test.error !== undefined) {
      parts.push(`<p><strong>${esc(t.cause ?? 'Cause')}:</strong> [${esc(test.error.code)}] ${esc(test.error.message)}</p>`);
    }
    if (test.skipReason !== undefined) {
      parts.push(`<p>${esc(test.skipReason)}</p>`);
    }
    parts.push(`<h3>${esc(t.steps ?? 'Steps')}</h3>`);
    if (test.steps.length === 0) {
      parts.push(`<p>${esc(t.noData ?? '')}</p>`);
    } else {
      parts.push('<table><thead><tr>');
      for (const col of [t.colT ?? 't (ms)', t.colKind ?? 'Kind', t.colSummary ?? 'Summary', t.colOk ?? 'OK']) {
        parts.push(`<th>${esc(col)}</th>`);
      }
      parts.push('</tr></thead><tbody>');
      for (const step of test.steps) {
        parts.push(
          `<tr><td>${String(step.t)}</td><td>${esc(step.kind)}</td><td>${esc(step.summary)}</td><td>${step.ok ? '✓' : '✗'}</td></tr>`,
        );
      }
      parts.push('</tbody></table>');
    }
    parts.push(`<h3>${esc(t.expectations ?? 'Expectations')}</h3>`);
    if (test.expectations.length === 0) {
      parts.push(`<p>${esc(t.noData ?? '')}</p>`);
    } else {
      parts.push('<table><thead><tr>');
      for (const col of [t.colKind ?? 'Kind', t.expr ?? 'Expression', t.colResult ?? 'Result', t.timeToMs ?? 'timeToMs', t.observed ?? 'Observed']) {
        parts.push(`<th>${esc(col)}</th>`);
      }
      parts.push('</tr></thead><tbody>');
      for (const exp of test.expectations) {
        const observed = exp.observed.map((o) => `${o.ref}=${String(o.value)}@${String(o.atMs)}ms`).join(', ');
        parts.push(
          `<tr><td>${esc(exp.kind)}</td><td>${esc(exp.expr)}</td><td>${esc(exp.status)}</td>` +
          `<td>${exp.timeToMs !== undefined ? String(exp.timeToMs) : '—'}</td><td>${esc(observed)}</td></tr>`,
        );
      }
      parts.push('</tbody></table>');
      for (const exp of test.expectations) {
        parts.push(reportExpectationChart(t, test, exp));
      }
    }
    parts.push('</details>');
  }
  parts.push('</section>');

  // --- 5. Ma trận C&E (§10.3 mục 5) — P3.5: model đầy đủ (ce/model.ts);
  // cause/effect suy từ cells (sắp xếp ổn định); P3.4 bỏ qua khi vắng. ---
  if (run.ce !== undefined) {
    const ce = run.ce;
    const causes = [...new Set(ce.cells.map((c) => c.cause))].sort();
    const effects = [...new Set(ce.cells.map((c) => c.effect))].sort();
    parts.push('<section>');
    parts.push(`<h2>C&amp;E matrix</h2>`);
    parts.push('<table><thead><tr><th></th>');
    for (const effect of effects) parts.push(`<th>${esc(effect)}</th>`);
    parts.push('</tr></thead><tbody>');
    for (const cause of causes) {
      parts.push(`<tr><td>${esc(cause)}</td>`);
      for (const effect of effects) {
        const cell = ce.cells.find((c) => c.cause === cause && c.effect === effect);
        if (cell === undefined) {
          parts.push('<td></td>');
        } else {
          const firstTest = cell.tests[0];
          const link = firstTest !== undefined ? `<a href="#${testAnchorId(firstTest)}">${esc(cell.status)}</a>` : esc(cell.status);
          parts.push(`<td><span class="badge badge-${cell.status}">${link}</span></td>`);
        }
      }
      parts.push('</tr>');
    }
    parts.push('</tbody></table>');
    parts.push('</section>');
  }

  // --- 6. Truy vết requirement (§10.3 mục 6) ---
  if (run.requirements !== undefined) {
    parts.push('<section>');
    parts.push(`<h2>${esc(t.requirements ?? 'Requirements')}</h2>`);
    if (run.requirements.length === 0) {
      parts.push(`<p>${esc(t.noRequirements ?? '')}</p>`);
    } else {
      parts.push('<table><thead><tr>');
      for (const col of [t.colId ?? 'ID', t.colTitle ?? 'Title', t.colResult ?? 'Result', t.covered ?? 'Covered']) {
        parts.push(`<th>${esc(col)}</th>`);
      }
      parts.push('</tr></thead><tbody>');
      for (const req of run.requirements) {
        const tests = req.tests.map((x) => `${x.id} (${x.status})`).join(', ');
        parts.push(
          `<tr><td>${esc(req.id)}</td><td>${esc(req.title ?? '')}</td>` +
          `<td>${esc(tests === '' ? (t.notCovered ?? 'NOT COVERED') : tests)}</td>` +
          `<td>${req.covered ? '✓' : '✗'}</td></tr>`,
        );
      }
      parts.push('</tbody></table>');
    }
    parts.push('</section>');
  }

  // --- 7. Danh sách UNBOUND/SKIP (§10.3 mục 7) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.unboundList ?? 'UNBOUND / SKIP')}</h2>`);
  const unboundTests = run.tests.filter((x) => x.status === 'UNBOUND' || x.status === 'SKIP');
  if (unboundTests.length === 0 && run.unbound.length === 0) {
    parts.push(`<p>${esc(t.noUnbound ?? '')}</p>`);
  } else {
    parts.push('<ul>');
    for (const item of run.unbound) {
      parts.push(`<li><a href="#${testAnchorId(item.id)}">${esc(item.id)}</a> — ${esc(item.reason)}</li>`);
    }
    for (const test of unboundTests) {
      if (test.status === 'SKIP') {
        parts.push(`<li><a href="#${testAnchorId(test.id)}">${esc(test.id)}</a> — ${esc(test.skipReason ?? 'skipped')}</li>`);
      }
    }
    parts.push('</ul>');
  }
  parts.push('</section>');

  // --- 8. Phụ lục (§10.3 mục 8) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.appendix ?? 'Appendix')}</h2>`);
  parts.push(`<h3>${esc(t.forcedTags ?? 'Forced tags')}</h3>`);
  const forced: string[] = [];
  for (const test of run.tests) {
    for (const step of test.steps) {
      if (step.kind === 'inject' || step.kind === 'force' || step.kind === 'source') {
        forced.push(`${test.id} @${String(step.t)}ms: ${step.kind} — ${step.summary}`);
      }
    }
  }
  if (forced.length === 0) {
    parts.push(`<p>${esc(t.noForced ?? '')}</p>`);
  } else {
    parts.push('<ul>');
    for (const f of forced) parts.push(`<li>${esc(f)}</li>`);
    parts.push('</ul>');
  }
  parts.push(
    `<p>${esc(t.simConfig ?? 'Simulation config')}: stepMs=${String(run.meta.sim.stepMs)} ` +
    `plcScanMs=${String(run.meta.sim.plcScanMs)} timeScale=${run.meta.sim.timeScale} seed=${String(run.meta.seed)}</p>`,
  );
  if (opts.sourceFiles !== undefined && opts.sourceFiles.length > 0) {
    parts.push(`<h3>${esc(t.sourceFiles ?? 'Source files')}</h3>`);
    parts.push('<table><thead><tr><th>File</th><th>sha256</th></tr></thead><tbody>');
    for (const f of opts.sourceFiles) {
      parts.push(`<tr><td>${esc(f.path)}</td><td>${esc(f.hash)}</td></tr>`);
    }
    parts.push('</tbody></table>');
  }
  parts.push('</section>');

  // --- 9. Khung ký (§10.3 mục 9) ---
  parts.push('<section>');
  parts.push(`<h2>${esc(t.signature ?? 'Sign-off')}</h2>`);
  parts.push('<div class="sig">');
  for (const role of [t.vendor ?? 'Vendor', t.epc ?? 'EPC', t.client ?? 'Client']) {
    parts.push(
      `<div><strong>${esc(role)}</strong><br>${esc(t.name ?? 'Name')}: <br>${esc(t.role ?? 'Title')}: ` +
      `<br>${esc(t.date ?? 'Date')}: <br>${esc(t.signatureLabel ?? 'Signature')}: </div>`,
    );
  }
  parts.push('</div>');
  parts.push('</section>');

  // JSON nhúng + JS lọc (không phụ thuộc mạng).
  const embedded = JSON.stringify(run).replace(/</g, '\\u003c');
  parts.push(`<script type="application/json" id="vcs-results">${embedded}</script>`);
  parts.push(`<script>
(function(){
var sel=document.getElementById('vcs-filter-status');
var txt=document.getElementById('vcs-filter-text');
var rows=document.querySelectorAll('#vcs-test-table tbody tr[data-status]');
function apply(){
var st=sel?sel.value:'';
var q=txt?txt.value.toLowerCase():'';
rows.forEach(function(r){
var ok=(st===''||r.getAttribute('data-status')===st)&&(q===''||(r.getAttribute('data-search')||'').indexOf(q)>=0);
r.style.display=ok?'':'none';
});
}
if(sel)sel.addEventListener('change',apply);
if(txt)txt.addEventListener('input',apply);
})();
</script>`);
  parts.push('</body></html>');
  return parts.join('\n');
}

function reportExpectationChart(
  t: ReportStrings,
  test: TestResult,
  exp: ExpectationResult,
): string {
  const refs = [...new Set(exp.observed.map((o) => o.ref))].slice(0, 8);
  if (refs.length === 0) return '';
  const [wFrom, wTo] = exp.window;
  const fromMs = Math.max(0, wFrom - 1000);
  const decisionMs = exp.resolvedAtMs ?? exp.deadlineMs ?? exp.armedAtMs;
  const toMs = wTo + 1000;
  const markers: ChartMarker[] = [
    { atMs: exp.armedAtMs, label: 'armed', kind: 'armed' },
  ];
  if (exp.deadlineMs !== undefined) {
    markers.push({ atMs: exp.deadlineMs, label: 'deadline', kind: 'deadline' });
  }
  if (exp.resolvedAtMs !== undefined) {
    markers.push({
      atMs: exp.resolvedAtMs,
      label: exp.status === 'pass' ? 'resolved' : 'failed',
      kind: exp.status === 'pass' ? 'resolved' : 'failed',
    });
  }
  const regions: ChartRegion[] = [];
  if (exp.kind === 'never' && exp.status === 'fail') {
    regions.push({
      fromMs: exp.armedAtMs,
      toMs: decisionMs,
      label: 'never violated',
      kind: 'never',
    });
  }
  const svg = evidenceChart({
    refs,
    events: test.trace.events,
    window: [fromMs, toMs],
    markers,
    regions,
  });
  const rows = refs
    .map((ref) => {
      const atArmed = valueAt(test.trace.events, ref, exp.armedAtMs);
      const atDecision = valueAt(test.trace.events, ref, decisionMs);
      const fmt = (v: unknown): string => {
        if (v === undefined) return '—';
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
        return JSON.stringify(v);
      };
      return `<tr><td>${escapeHtml(ref)}</td><td>${escapeHtml(fmt(atArmed))}</td><td>${escapeHtml(fmt(atDecision))}</td></tr>`;
    })
    .join('');
  return (
    `<div class="chart"><h3>${escapeHtml(t.evidence ?? 'Evidence')} — ${escapeHtml(exp.id)} (${escapeHtml(exp.kind)})</h3>` +
    svg +
    `<table><thead><tr><th>${escapeHtml(t.ref ?? 'Tag')}</th><th>${escapeHtml(t.valueAtArmed ?? 'At armed')}</th><th>${escapeHtml(t.valueAtDecision ?? 'At decision')}</th></tr></thead><tbody>${rows}</tbody></table></div>`
  );
}
