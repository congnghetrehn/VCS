// Render HTML tự chứa tất định — @vcs/report (M6 §9.11, P6.3.9
// Q1=A): bản gốc của mọi báo cáo. CSS nhúng, không script, không tài
// nguyên ngoài; cùng document + mẫu → cùng byte (generatedAt là
// metadata hiện riêng, loại khỏi content hash). Evidence ảnh nhúng
// data-URI tới trần mẫu; vượt trần/thiếu bytes hiện tên tệp +
// artifact id + ghi chú, không cắt im lặng (RPT-W002).

import type { Diagnostic } from '@vcs/schemas';
import {
  lt,
  reportContentHash,
  rptDiag,
  type LocalizedText,
  type ReportCell,
  type ReportDocument,
  type ReportEvidence,
  type ReportSection,
  type ReportTable,
} from './model.js';
import { REPORT_SECTION_KEYS, type ReportTemplate } from './template.js';

export interface EvidenceInline {
  mime: string;
  base64: string;
}

export interface RenderHtmlOptions {
  /** Bytes evidence theo artifactId để nhúng data-URI (biên cấp). */
  evidenceData?: ReadonlyMap<string, EvidenceInline>;
  /** Liên kết evidence trong gói (evidence/<file>) khi không nhúng. */
  evidenceHref?: (evidence: ReportEvidence) => string | undefined;
  /** Logo data-URI do biên đọc từ logoPath (đã kiểm bí mật/traversal). */
  logoDataUri?: string;
}

export interface RenderHtmlResult {
  html: string;
  diagnostics: Diagnostic[];
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type Lang = ReportTemplate['language'];

function pick(text: LocalizedText, lang: Lang): string {
  if (lang === 'vi') return text.vi;
  if (lang === 'en') return text.en;
  return text.vi === text.en ? text.vi : `${text.vi} / ${text.en}`;
}

const MISSING = lt('— thiếu —', '— missing —');

function cellHtml(value: ReportCell, lang: Lang): string {
  if (value === null) {
    return `<span class="missing">${escapeHtml(pick(MISSING, lang))}</span>`;
  }
  if (typeof value === 'boolean') return value ? '✓' : '—';
  return escapeHtml(String(value));
}

function tableHtml(table: ReportTable, lang: Lang): string {
  const head = table.columns
    .map((c) => `<th${c.numeric === true ? ' class="num"' : ''}>${escapeHtml(pick(c.label, lang))}</th>`)
    .join('');
  const body =
    table.rows.length === 0
      ? `<tr><td colspan="${String(table.columns.length)}"><span class="missing">${escapeHtml(pick(lt('không có dòng dữ liệu', 'no data rows'), lang))}</span></td></tr>`
      : table.rows
          .map(
            (row) =>
              `<tr>${table.columns
                .map(
                  (c) =>
                    `<td${c.numeric === true ? ' class="num"' : ''}>${cellHtml(row[c.key] ?? null, lang)}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('\n');
  const notes = (table.notes ?? [])
    .map((n) => `<p class="note">${escapeHtml(pick(n, lang))}</p>`)
    .join('\n');
  return `<h3>${escapeHtml(pick(table.title, lang))}</h3>\n<table><thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table>\n${notes}`;
}

function sectionHtml(section: ReportSection, lang: Lang): string {
  const parts: string[] = [`<section id="${escapeHtml(section.id)}">`];
  parts.push(`<h2>${escapeHtml(pick(section.title, lang))}</h2>`);
  for (const p of section.paragraphs ?? []) parts.push(`<p>${escapeHtml(pick(p, lang))}</p>`);
  for (const m of section.missing ?? []) {
    parts.push(`<p class="missing-box">${escapeHtml(pick(MISSING, lang))} ${escapeHtml(pick(m, lang))}</p>`);
  }
  for (const table of section.tables ?? []) parts.push(tableHtml(table, lang));
  parts.push('</section>');
  return parts.join('\n');
}

const CSS = [
  'body{font-family:system-ui,"Segoe UI",Roboto,sans-serif;margin:2rem;color:#111;line-height:1.45}',
  'h1{font-size:1.6rem;margin:.2rem 0}h2{font-size:1.2rem;border-bottom:2px solid #333;padding-bottom:.2rem;margin-top:2rem}',
  'h3{font-size:1rem;margin:1rem 0 .4rem}table{border-collapse:collapse;width:100%;margin:.4rem 0 1rem;font-size:.85rem}',
  'th,td{border:1px solid #bbb;padding:.3rem .45rem;text-align:left;vertical-align:top;word-break:break-word}',
  'th{background:#eee}.num{text-align:right;font-variant-numeric:tabular-nums}',
  '.missing{color:#b00;font-style:italic}.missing-box{border:1px dashed #b00;padding:.5rem;color:#900}',
  '.note{color:#555;font-size:.85rem}.draft{border:3px solid #b00;color:#b00;font-weight:700;',
  'padding:.6rem;text-align:center;font-size:1.2rem;letter-spacing:.2em;margin:1rem 0}',
  '.cover{border:1px solid #333;padding:1.2rem;margin-bottom:1rem}.logo{font-weight:800;font-size:1.4rem}',
  '.meta{color:#444;font-size:.9rem}.limit{border-left:4px solid #d80;background:#fff8e6;padding:.5rem .8rem}',
  '.sig{display:flex;gap:2rem;flex-wrap:wrap;margin-top:1rem}.sigbox{border:1px solid #999;padding:.8rem;min-width:220px;min-height:110px}',
  'img.evidence{max-width:100%;border:1px solid #bbb}code{font-size:.8rem;word-break:break-all}',
  '@media print{body{margin:1cm}section{break-inside:avoid-page}}',
].join('\n');

/**
 * Render HTML gốc. Mục bị mẫu tắt (toggle khớp id mục) bị bỏ khỏi
 * bản in nhưng vẫn còn trong JSON/XLSX — ghi chú tường minh cuối
 * trang liệt kê mục đã tắt, không giấu im lặng.
 */
export function renderReportHtml(
  doc: ReportDocument,
  template: ReportTemplate,
  opts: RenderHtmlOptions = {},
): RenderHtmlResult {
  const lang = template.language;
  const diagnostics: Diagnostic[] = [];
  const contentHash = reportContentHash(doc);
  const parts: string[] = [];
  parts.push('<!DOCTYPE html>');
  parts.push(`<html lang="${lang === 'en' ? 'en' : 'vi'}">`);
  parts.push('<head><meta charset="utf-8">');
  parts.push(`<title>${escapeHtml(pick(doc.title, lang))}</title>`);
  parts.push(`<style>@page{size:${template.paper};margin:1.5cm}\n${CSS}</style>`);
  parts.push('</head><body>');
  if (template.header !== undefined) {
    parts.push(`<p class="meta">${escapeHtml(template.header)}</p>`);
  }
  // --- Bìa ---
  if (template.sections.cover) {
    parts.push('<div class="cover">');
    if (
      opts.logoDataUri !== undefined &&
      /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(opts.logoDataUri)
    ) {
      parts.push(`<img class="evidence" alt="${escapeHtml(template.logoText)}" src="${escapeHtml(opts.logoDataUri)}">`);
    } else {
      parts.push(`<div class="logo">${escapeHtml(template.logoText)}</div>`);
    }
    parts.push(`<h1>${escapeHtml(pick(doc.title, lang))}</h1>`);
    if (doc.subtitle !== undefined) parts.push(`<p>${escapeHtml(pick(doc.subtitle, lang))}</p>`);
    const meta: Array<[LocalizedText, ReportCell]> = [
      [lt('Dự án', 'Project'), doc.projectName],
      [lt('Số tài liệu', 'Document number'), template.documentNumber],
      [lt('Revision', 'Revision'), template.revision],
      [lt('Loại báo cáo', 'Report kind'), doc.kind],
      [lt('Nguồn', 'Source'), doc.sourceId ?? null],
      [lt('Trạng thái nguồn', 'Source state'), doc.sourceState ?? null],
      [lt('Thời điểm sinh (metadata, ngoài hash)', 'Generated at (metadata, outside hash)'), doc.generatedAt ?? null],
      [lt('Content hash', 'Content hash'), contentHash],
    ];
    parts.push(
      `<table><tbody>${meta
        .map(([label, value]) => `<tr><th>${escapeHtml(pick(label, lang))}</th><td>${cellHtml(value, lang)}</td></tr>`)
        .join('\n')}</tbody></table>`,
    );
    if (doc.summary.length > 0) {
      parts.push(
        `<table><tbody>${doc.summary
          .map(
            (s) =>
              `<tr><th>${escapeHtml(pick(s.label, lang))}</th><td>${cellHtml(s.value, lang)}</td></tr>`,
          )
          .join('\n')}</tbody></table>`,
      );
    }
    for (const limit of doc.limitations) {
      parts.push(`<p class="limit">${escapeHtml(pick(limit, lang))}</p>`);
    }
    parts.push('</div>');
  }
  if (doc.draft) {
    const reason =
      doc.draftReason !== undefined ? ` — ${escapeHtml(pick(doc.draftReason, lang))}` : '';
    parts.push(`<div class="draft">DRAFT${reason}</div>`);
  }
  // --- Mục nội dung ---
  const disabled: string[] = [];
  for (const section of doc.sections) {
    const key = (REPORT_SECTION_KEYS as readonly string[]).includes(section.id)
      ? (section.id as keyof ReportTemplate['sections'])
      : undefined;
    if (key !== undefined && !template.sections[key]) {
      disabled.push(section.id);
      continue;
    }
    parts.push(sectionHtml(section, lang));
  }
  // --- Evidence ---
  if (doc.evidence.length > 0 && template.sections.steps) {
    parts.push('<section id="evidence">');
    parts.push(`<h2>${escapeHtml(pick(lt('Bằng chứng (evidence)', 'Evidence'), lang))}</h2>`);
    const rows = doc.evidence
      .map((ev) => {
        const data = opts.evidenceData?.get(ev.artifactId);
        // Trần theo byte thật (base64), không tin size khai trong
        // metadata: size khai nhỏ mà bytes lớn vẫn không nhúng.
        const actualBytes =
          data === undefined ? 0 : Math.floor((data.base64.length * 3) / 4);
        const inline =
          data !== undefined &&
          ev.size <= template.evidenceInlineMaxBytes &&
          actualBytes <= template.evidenceInlineMaxBytes &&
          ev.mime.startsWith('image/') &&
          /^image\/[a-z0-9.+-]+$/.test(data.mime);
        let cell: string;
        if (inline) {
          cell = `<img class="evidence" alt="${escapeHtml(ev.name)}" src="data:${escapeHtml(data.mime)};base64,${escapeHtml(data.base64)}">`;
        } else {
          const rawHref = opts.evidenceHref?.(ev);
          // Chỉ liên kết tương đối trong gói (evidence/...) hoặc neo
          // nội trang; scheme lạ (javascript:/data:) bị bỏ tường minh.
          const href =
            rawHref !== undefined && /^(evidence\/|#)/.test(rawHref) ? rawHref : undefined;
          const note =
            ev.size > template.evidenceInlineMaxBytes || actualBytes > template.evidenceInlineMaxBytes
              ? pick(
                  lt(
                    `không nhúng vào HTML vì vượt trần ${String(template.evidenceInlineMaxBytes)} byte — bản nguyên byte trong gói FAT`,
                    `not inlined into HTML (over ${String(template.evidenceInlineMaxBytes)} byte cap) — original bytes in the FAT package`,
                  ),
                  lang,
                )
              : pick(lt('không nhúng vào HTML', 'not inlined into HTML'), lang);
          if (ev.size > template.evidenceInlineMaxBytes || actualBytes > template.evidenceInlineMaxBytes) {
            diagnostics.push(
              rptDiag(
                'RPT-W002',
                `evidence '${ev.name}' (${String(ev.size)} byte) vượt trần nhúng ${String(template.evidenceInlineMaxBytes)} byte — HTML liên kết tên tệp + artifact id, không cắt im lặng`,
              ),
            );
          }
          cell =
            href !== undefined
              ? `<a href="${escapeHtml(href)}">${escapeHtml(ev.name)}</a> <span class="note">${escapeHtml(note)}</span>`
              : `${escapeHtml(ev.name)} <span class="note">${escapeHtml(note)}</span>`;
        }
        return `<tr><td>${escapeHtml(ev.stepId ?? '')}</td><td>${cell}</td><td>${escapeHtml(ev.mime)}</td><td class="num">${String(ev.size)}</td><td><code>${escapeHtml(ev.sha256)}</code></td></tr>`;
      })
      .join('\n');
    parts.push(
      `<table><thead><tr><th>${escapeHtml(pick(lt('Bước', 'Step'), lang))}</th><th>${escapeHtml(pick(lt('Tệp', 'File'), lang))}</th><th>MIME</th><th class="num">Byte</th><th>SHA-256</th></tr></thead><tbody>\n${rows}\n</tbody></table>`,
    );
    parts.push('</section>');
  }
  // --- Chữ ký lite + khung ký tay ---
  if (template.sections.signatures) {
    parts.push('<section id="signatures">');
    parts.push(`<h2>${escapeHtml(pick(lt('Chữ ký', 'Signatures'), lang))}</h2>`);
    for (const limit of doc.limitations) {
      parts.push(`<p class="limit">${escapeHtml(pick(limit, lang))}</p>`);
    }
    if (doc.signatures.length === 0) {
      parts.push(
        `<p class="missing-box">${escapeHtml(pick(MISSING, lang))} ${escapeHtml(pick(lt('chưa có chữ ký lite nào', 'no lite signatures yet'), lang))}</p>`,
      );
    } else {
      const rows = doc.signatures
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.role)}</td><td>${escapeHtml(s.company ?? '')}</td><td>${escapeHtml(s.at)}</td><td><code>${escapeHtml(s.contentHash ?? '')}</code></td><td>${s.statementVersion !== undefined ? String(s.statementVersion) : ''}</td><td>${s.current ? 'current' : 'superseded'}</td></tr>`,
        )
        .join('\n');
      parts.push(
        `<table><thead><tr><th>${escapeHtml(pick(lt('Tên', 'Name'), lang))}</th><th>${escapeHtml(pick(lt('Vai', 'Role'), lang))}</th><th>${escapeHtml(pick(lt('Công ty', 'Company'), lang))}</th><th>${escapeHtml(pick(lt('Thời điểm', 'At'), lang))}</th><th>Content hash</th><th>Statement</th><th></th></tr></thead><tbody>\n${rows}\n</tbody></table>`,
      );
    }
    // Khung ký tay trên bản in (spec §9.11) — luôn có kể cả đã ký lite.
    const boxes = ['engineer', 'witness']
      .map(
        (role) =>
          `<div class="sigbox"><strong>${escapeHtml(role)}</strong><br>${escapeHtml(pick(lt('Ký tay / Hand signature', 'Hand signature'), lang))}<br><br>${escapeHtml(pick(lt('Họ tên / Name', 'Name'), lang))}: __________________<br>${escapeHtml(pick(lt('Ngày / Date', 'Date'), lang))}: __________________</div>`,
      )
      .join('\n');
    parts.push(`<div class="sig">${boxes}</div>`);
    parts.push('</section>');
  }
  if (disabled.length > 0) {
    parts.push(
      `<p class="note">${escapeHtml(pick(lt(`Mục bị mẫu tắt (vẫn có trong JSON/XLSX): ${disabled.join(', ')}`, `Sections disabled by template (still in JSON/XLSX): ${disabled.join(', ')}`), lang))}</p>`,
    );
  }
  if (template.footer !== undefined) {
    parts.push(`<p class="meta">${escapeHtml(template.footer)}</p>`);
  }
  parts.push(
    `<p class="meta">VCS report · ${escapeHtml(template.documentNumber)} rev ${escapeHtml(template.revision)} · content hash <code>${contentHash}</code></p>`,
  );
  parts.push('</body></html>');
  return { html: `${parts.join('\n')}\n`, diagnostics };
}
