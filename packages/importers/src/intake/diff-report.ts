// Change report diff tư vấn — @vcs/importers (M6.8, P6.8.3 Q3=A):
// HTML tự chứa/XLSX/JSON tất định + gói ZIP manifest/SHA256SUMS verify
// thuần trên bytes không DB. Mọi text từ archive đều escape/sanitize;
// báo cáo ghi rõ tư vấn, không kết luận FAT, CHƯA CHẠY `_mod` thật.

import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { IntakeDiff } from './diff.js';

export interface IntakeDiffReportMeta {
  leftId: string;
  rightId: string;
  baselineId?: string;
  generatedAt?: string;
}

export type IntakeDiffExportFormat = 'html' | 'xlsx' | 'json' | 'zip';

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return value === undefined ? 'null' : JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Hash nội dung diff + tham chiếu hai phía (loại generatedAt). */
export function intakeDiffContentHash(diff: IntakeDiff, meta: IntakeDiffReportMeta): string {
  return sha256(
    canonical({
      v: 1,
      leftId: meta.leftId,
      rightId: meta.rightId,
      baselineId: meta.baselineId,
      diff,
    }),
  );
}

export function renderIntakeDiffJson(diff: IntakeDiff, meta: IntakeDiffReportMeta): string {
  const payload = {
    format: 'vcs-intake-diff',
    version: 1,
    contentHash: intakeDiffContentHash(diff, meta),
    meta: {
      leftId: meta.leftId,
      rightId: meta.rightId,
      ...(meta.baselineId !== undefined ? { baselineId: meta.baselineId } : {}),
      ...(meta.generatedAt !== undefined ? { generatedAt: meta.generatedAt } : {}),
    },
    diff,
  };
  return `${JSON.stringify(JSON.parse(canonical(payload)) as unknown, null, 2)}\n`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderIntakeDiffHtml(diff: IntakeDiff, meta: IntakeDiffReportMeta): string {
  const side = (label: string, id: string, s: IntakeDiff['left']): string =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(id)}</td>` +
    `<td>${escapeHtml(s.fileName)}</td><td><code>${escapeHtml(s.fingerprint)}</code></td>` +
    `<td><code>${escapeHtml(s.fileSha256)}</code></td>` +
    `<td>rung ${escapeHtml(s.rungVersion ?? '?')} / model v${String(s.modelVersion)}</td>` +
    `<td>${escapeHtml(s.sourceFormat)} (${escapeHtml(s.exportKind)})</td></tr>`;
  const rows = diff.items
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.state)}</td>` +
        `<td>${escapeHtml(item.kind)}</td><td>${escapeHtml(item.leftName ?? item.rightName ?? item.key)}</td>` +
        `<td>${escapeHtml(item.detail)}` +
        (item.fields.length > 0
          ? `<br>${item.fields
              .map(
                (f) =>
                  `${escapeHtml(f.field)}: ${escapeHtml(f.left ?? '(không có)')} → ${escapeHtml(f.right ?? '(không có)')}`,
              )
              .join('<br>')}`
          : '') +
        `</td></tr>`,
    )
    .join('\n');
  const diagRows = (label: string, s: IntakeDiff['left']): string =>
    s.diagnostics.length === 0
      ? `<p>${escapeHtml(label)}: không diagnostic.</p>`
      : `<p>${escapeHtml(label)}:</p><ul>${s.diagnostics
          .map((d) => `<li><code>${escapeHtml(d.code)}</code> ${escapeHtml(d.message)}</li>`)
          .join('')}</ul>`;
  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8">
<title>Change report diff tư vấn intake</title>
<style>body{font-family:system-ui,sans-serif;margin:2rem;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:.4rem;text-align:left;vertical-align:top}code{word-break:break-all}.warn{background:#fff4d6;border:1px solid #d9a400;padding:.8rem}</style>
</head><body>
<h1>Change report — diff tư vấn archive PLC</h1>
<p class="warn"><strong>Tư vấn, không phải bằng chứng/kết luận FAT.</strong>
Exporter Openness vẫn là nguồn chuẩn FAT. Diff thật trên bản _mod.zap21 từ rig
CHƯA CHẠY (X-013/OQ-621) — chưa khẳng định diff bắt đúng thay đổi PLC thật.</p>
<p>Nhãn: <strong>${escapeHtml(diff.label.grade)}</strong> · Kết luận model đọc được:
<strong>${escapeHtml(diff.conclusion)}</strong> · Fingerprint bằng nhau:
${diff.fingerprintEqual ? 'có' : 'không'} · Content hash:
<code>${escapeHtml(intakeDiffContentHash(diff, meta))}</code>${
    meta.generatedAt === undefined ? '' : ` · Sinh lúc ${escapeHtml(meta.generatedAt)}`
  }${meta.baselineId === undefined ? '' : ` · Baseline tư vấn ${escapeHtml(meta.baselineId)}`}</p>
${
  diff.label.reasons.length > 0
    ? `<h2>Lý do chặn nhãn evidence-grade</h2><ul>${diff.label.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`
    : '<p>Không có lý do chặn nhãn evidence-grade tư vấn.</p>'
}
<h2>Hai phía</h2>
<table><tr><th>Phía</th><th>Id</th><th>File</th><th>Fingerprint</th><th>SHA-256 file gốc</th><th>Version</th><th>Nguồn</th></tr>
${side('Trái (baseline/gốc)', meta.leftId, diff.left)}
${side('Phải (so sánh)', meta.rightId, diff.right)}
</table>
<h2>Tóm tắt</h2>
<p>added ${String(diff.summary.added)} · removed ${String(diff.summary.removed)} ·
changed ${String(diff.summary.changed)} · unknown-protected ${String(diff.summary.unknownProtected)} ·
logic ${String(diff.summary.logic)} · documentation ${String(diff.summary.documentation)}</p>
<h2>Thay đổi</h2>
${
  diff.items.length === 0
    ? '<p>Không thay đổi trong model rung đọc được.</p>'
    : `<table><tr><th>Nhóm</th><th>Trạng thái</th><th>Loại</th><th>Đối tượng</th><th>Chi tiết</th></tr>\n${rows}\n</table>`
}
<h2>Diagnostics hai phía</h2>
${diagRows('Trái', diff.left)}
${diagRows('Phải', diff.right)}
<h2>Giới hạn</h2>
<ul>${diff.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
</body></html>
`;
}

/** Ô XLSX từ archive không tin cậy: chống formula injection. */
function xlsxCell(value: string | number): string | number {
  if (typeof value === 'number') return value;
  return /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export async function renderIntakeDiffXlsx(
  diff: IntakeDiff,
  meta: IntakeDiffReportMeta,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VCS';
  wb.created = new Date(Date.UTC(2000, 0, 1));
  wb.modified = new Date(Date.UTC(2000, 0, 1));
  const cover = wb.addWorksheet('Cover');
  const coverRows: Array<[string, string | number]> = [
    ['Change report — diff tư vấn archive PLC (không kết luận FAT)', ''],
    ['Left id', meta.leftId],
    ['Right id', meta.rightId],
    ['Baseline id', meta.baselineId ?? ''],
    ['Left fingerprint', diff.left.fingerprint],
    ['Right fingerprint', diff.right.fingerprint],
    ['Left file SHA-256', diff.left.fileSha256],
    ['Right file SHA-256', diff.right.fileSha256],
    ['Rung version left/right', `${diff.left.rungVersion ?? '?'} / ${diff.right.rungVersion ?? '?'}`],
    ['Model version', diff.left.modelVersion],
    ['Label', diff.label.grade],
    ['Conclusion', diff.conclusion],
    ['Content hash', intakeDiffContentHash(diff, meta)],
    ['Added', diff.summary.added],
    ['Removed', diff.summary.removed],
    ['Changed', diff.summary.changed],
    ['Unknown-protected', diff.summary.unknownProtected],
    ['Logic', diff.summary.logic],
    ['Documentation', diff.summary.documentation],
  ];
  for (const [a, b] of coverRows) cover.addRow([xlsxCell(a), xlsxCell(b)]);
  for (const reason of diff.label.reasons) cover.addRow([xlsxCell('Label blocked'), xlsxCell(reason)]);
  for (const limit of diff.limitations) cover.addRow([xlsxCell('Limitation'), xlsxCell(limit)]);
  cover.getColumn(1).width = 36;
  cover.getColumn(2).width = 90;

  const changes = wb.addWorksheet('Changes');
  changes.addRow(['category', 'state', 'kind', 'key', 'leftName', 'rightName', 'detail', 'fields']);
  for (const item of diff.items) {
    changes.addRow([
      xlsxCell(item.category),
      xlsxCell(item.state),
      xlsxCell(item.kind),
      xlsxCell(item.key),
      xlsxCell(item.leftName ?? ''),
      xlsxCell(item.rightName ?? ''),
      xlsxCell(item.detail),
      xlsxCell(
        item.fields.map((f) => `${f.field}: ${f.left ?? '(không có)'} -> ${f.right ?? '(không có)'}`).join('; '),
      ),
    ]);
  }
  changes.columns.forEach((col) => { col.width = 28; });

  const diags = wb.addWorksheet('Diagnostics');
  diags.addRow(['side', 'code', 'severity', 'message']);
  for (const [label, s] of [['left', diff.left], ['right', diff.right]] as const) {
    for (const d of s.diagnostics) {
      diags.addRow([label, xlsxCell(d.code), xlsxCell(d.severity), xlsxCell(d.message)]);
    }
  }
  diags.columns.forEach((col) => { col.width = 32; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface IntakeDiffPackageManifest {
  format: 'vcs-intake-diff-package';
  version: 1;
  leftId: string;
  rightId: string;
  baselineId?: string;
  leftFingerprint: string;
  rightFingerprint: string;
  label: string;
  conclusion: string;
  summary: IntakeDiff['summary'];
  contentHash: string;
  files: Record<string, string>;
}

const PACKAGE_FILES = ['change-report.html', 'change-report.xlsx', 'change-report.json'] as const;

/** Gói ZIP change report: html/xlsx/json + manifest.json + SHA256SUMS. */
export async function buildIntakeDiffPackage(
  diff: IntakeDiff,
  meta: IntakeDiffReportMeta,
): Promise<{ zip: Buffer; manifest: IntakeDiffPackageManifest }> {
  const files = new Map<string, Buffer>([
    ['change-report.html', Buffer.from(renderIntakeDiffHtml(diff, meta), 'utf8')],
    ['change-report.xlsx', await renderIntakeDiffXlsx(diff, meta)],
    ['change-report.json', Buffer.from(renderIntakeDiffJson(diff, meta), 'utf8')],
  ]);
  const manifest: IntakeDiffPackageManifest = {
    format: 'vcs-intake-diff-package',
    version: 1,
    leftId: meta.leftId,
    rightId: meta.rightId,
    ...(meta.baselineId !== undefined ? { baselineId: meta.baselineId } : {}),
    leftFingerprint: diff.left.fingerprint,
    rightFingerprint: diff.right.fingerprint,
    label: diff.label.grade,
    conclusion: diff.conclusion,
    summary: diff.summary,
    contentHash: intakeDiffContentHash(diff, meta),
    files: Object.fromEntries([...files.entries()].map(([name, bytes]) => [name, sha256(bytes)])),
  };
  files.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  const sums = [...files.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, bytes]) => `${sha256(bytes)}  ${name}`)
    .join('\n');
  files.set('SHA256SUMS', Buffer.from(`${sums}\n`, 'utf8'));

  const zip = new JSZip();
  const epoch = new Date(Date.UTC(2000, 0, 1));
  for (const name of [...files.keys()].sort()) {
    zip.file(name, files.get(name) as Buffer, { date: epoch, compression: 'DEFLATE' });
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { zip: bytes, manifest };
}

export interface IntakeDiffVerifyResult {
  ok: boolean;
  /** 'ok' đạt, 'mismatch' lệch hash/nội dung, 'corrupt' hỏng cấu trúc. */
  outcome: 'ok' | 'mismatch' | 'corrupt';
  problems: string[];
  manifest?: IntakeDiffPackageManifest;
}

const MAX_PACKAGE_BYTES = 64 * 1024 * 1024;
const ALLOWED_ENTRIES = new Set([...PACKAGE_FILES, 'manifest.json', 'SHA256SUMS']);

/**
 * Verify gói ZIP change report thuần trên bytes: allowlist entry, trần
 * kích thước, SHA256SUMS + manifest hash, content hash tính lại từ JSON
 * trong gói, manifest khớp JSON (kể cả conclusion/summary/baselineId),
 * HTML/JSON sinh lại từ diff trong JSON phải khớp byte. Sửa đồng bộ cả
 * JSON+HTML+XLSX+manifest+SHA256SUMS khớp nhau vẫn không phân biệt được
 * (không mỏ neo hash ngoài gói).
 */
export async function verifyIntakeDiffPackage(zipBytes: Buffer): Promise<IntakeDiffVerifyResult> {
  const problems: string[] = [];
  if (zipBytes.length > MAX_PACKAGE_BYTES) {
    return { ok: false, outcome: 'corrupt', problems: [`gói vượt trần ${String(MAX_PACKAGE_BYTES)} byte`] };
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch (err) {
    return {
      ok: false,
      outcome: 'corrupt',
      problems: [`không đọc được ZIP: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
  const names = Object.keys(zip.files).filter((n) => !(zip.files[n]?.dir ?? false));
  for (const name of names) {
    if (!ALLOWED_ENTRIES.has(name)) problems.push(`entry lạ trong gói: ${name}`);
  }
  for (const name of ALLOWED_ENTRIES) {
    if (!names.includes(name)) problems.push(`thiếu entry bắt buộc: ${name}`);
  }
  if (problems.length > 0) return { ok: false, outcome: 'corrupt', problems };

  const contents = new Map<string, Buffer>();
  let total = 0;
  for (const name of names) {
    const bytes = await (zip.files[name] as JSZip.JSZipObject).async('nodebuffer');
    total += bytes.length;
    if (total > MAX_PACKAGE_BYTES) {
      return { ok: false, outcome: 'corrupt', problems: ['tổng giải nén vượt trần chống zip-bomb'] };
    }
    contents.set(name, bytes);
  }

  const sumsText = (contents.get('SHA256SUMS') as Buffer).toString('utf8');
  const sums = new Map<string, string>();
  for (const line of sumsText.split('\n')) {
    if (line.trim() === '') continue;
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (match === null) {
      problems.push(`dòng SHA256SUMS không hợp lệ: ${line}`);
      continue;
    }
    if (sums.has(match[2] as string)) {
      problems.push(`SHA256SUMS trùng entry: ${match[2] as string}`);
    }
    sums.set(match[2] as string, match[1] as string);
  }
  for (const name of sums.keys()) {
    if (name === 'SHA256SUMS' || !contents.has(name)) {
      problems.push(`SHA256SUMS có entry lạ: ${name}`);
    }
  }
  for (const [name, bytes] of contents) {
    if (name === 'SHA256SUMS') continue;
    const expected = sums.get(name);
    if (expected === undefined) problems.push(`SHA256SUMS thiếu ${name}`);
    else if (expected !== sha256(bytes)) problems.push(`SHA-256 lệch: ${name}`);
  }

  let manifest: IntakeDiffPackageManifest | undefined;
  try {
    // boundary: manifest trong gói là dữ liệu ngoài, kiểm trường dưới đây.
    manifest = JSON.parse(
      (contents.get('manifest.json') as Buffer).toString('utf8'),
    ) as IntakeDiffPackageManifest;
  } catch {
    problems.push('manifest.json không parse được');
  }
  const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (manifest !== undefined && !isRecord(manifest)) {
    problems.push('manifest.json không phải object');
    manifest = undefined;
  }
  if (manifest !== undefined) {
    const manifestView = manifest as unknown as Record<string, unknown>;
    if (manifestView['format'] !== 'vcs-intake-diff-package' || manifestView['version'] !== 1) {
      problems.push('manifest format/version không phải vcs-intake-diff-package v1');
    }
    const manifestFiles = isRecord(manifestView['files'])
      ? manifestView['files']
      : undefined;
    if (manifestFiles === undefined) problems.push('manifest thiếu khối files');
    for (const name of Object.keys(manifestFiles ?? {})) {
      if (!(PACKAGE_FILES as readonly string[]).includes(name)) {
        problems.push(`manifest files có entry lạ: ${name}`);
      }
    }
    for (const name of PACKAGE_FILES) {
      const expected = manifestFiles?.[name];
      if (typeof expected !== 'string') problems.push(`manifest thiếu hash ${name}`);
      else if (expected !== sha256(contents.get(name) as Buffer)) {
        problems.push(`manifest hash lệch: ${name}`);
      }
    }
    try {
      const payload = JSON.parse(
        (contents.get('change-report.json') as Buffer).toString('utf8'),
      ) as {
        format?: string;
        version?: number;
        contentHash?: string;
        meta?: IntakeDiffReportMeta;
        diff?: IntakeDiff;
      };
      if (
        payload.format !== 'vcs-intake-diff' ||
        payload.version !== 1 ||
        !isRecord(payload.diff) ||
        !isRecord(payload.meta) ||
        typeof payload.meta.leftId !== 'string' ||
        typeof payload.meta.rightId !== 'string' ||
        !isRecord(payload.diff.left) ||
        !isRecord(payload.diff.right) ||
        !isRecord(payload.diff.label)
      ) {
        problems.push('change-report.json không phải vcs-intake-diff v1');
      } else {
        const recomputed = intakeDiffContentHash(payload.diff, payload.meta);
        if (recomputed !== payload.contentHash) problems.push('content hash JSON lệch khi tính lại');
        if (recomputed !== manifest.contentHash) problems.push('content hash manifest lệch JSON');
        if (payload.meta.leftId !== manifest.leftId || payload.meta.rightId !== manifest.rightId) {
          problems.push('manifest left/right lệch JSON');
        }
        if (payload.meta.baselineId !== manifest.baselineId) {
          problems.push('manifest baselineId lệch JSON');
        }
        if (
          payload.diff.left.fingerprint !== manifest.leftFingerprint ||
          payload.diff.right.fingerprint !== manifest.rightFingerprint
        ) {
          problems.push('manifest fingerprint lệch JSON');
        }
        if (payload.diff.label.grade !== manifest.label) problems.push('manifest label lệch JSON');
        if (payload.diff.conclusion !== manifest.conclusion) {
          problems.push('manifest conclusion lệch JSON');
        }
        if (canonical(payload.diff.summary) !== canonical(manifest.summary)) {
          problems.push('manifest summary lệch JSON');
        }
        // HTML/JSON sinh lại tất định từ diff+meta trong JSON: sửa HTML
        // rồi ký lại manifest/SHA256SUMS vẫn bị bắt.
        if (
          renderIntakeDiffHtml(payload.diff, payload.meta) !==
          (contents.get('change-report.html') as Buffer).toString('utf8')
        ) {
          problems.push('change-report.html không khớp diff trong JSON khi sinh lại');
        }
        if (
          renderIntakeDiffJson(payload.diff, payload.meta) !==
          (contents.get('change-report.json') as Buffer).toString('utf8')
        ) {
          problems.push('change-report.json không khớp dạng chuẩn khi sinh lại');
        }
      }
    } catch {
      problems.push('change-report.json không parse được');
    }
  }
  return problems.length === 0
    ? { ok: true, outcome: 'ok', problems, ...(manifest !== undefined ? { manifest } : {}) }
    : { ok: false, outcome: 'mismatch', problems, ...(manifest !== undefined ? { manifest } : {}) };
}
