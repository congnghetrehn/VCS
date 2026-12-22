// XLSX từ ReportDocument — @vcs/report (M6 §9.11, P6.3.9 Q1–Q2=A):
// exceljs, số thật giữ nguyên kiểu số, ô chữ chống formula
// injection (tiền tố ' khi bắt đầu = + - @ | % sau khoảng trắng/tab),
// thiếu hiện "— thiếu —" tường minh, ngày workbook cố định tất định.

import ExcelJS from 'exceljs';
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';
import {
  lt,
  reportContentHash,
  type LocalizedText,
  type ReportCell,
  type ReportDocument,
  type ReportTable,
} from './model.js';
import type { ReportTemplate } from './template.js';

/** Chống formula injection: Excel/Sheets coi =,+,-,@ đầu ô là công thức. */
export function sanitizeXlsxText(value: string): string {
  // Bỏ qua khoảng trắng/điều khiển/zero-width đầu ô mà Excel/Sheets
  // có thể trim trước khi nhận diện công thức.
  return /^[\s\uFEFF\u200B-\u200D\u2060]*[=+\-@|%]/.test(value) ? `'${value}` : value;
}

function pick(text: LocalizedText, lang: ReportTemplate['language']): string {
  if (lang === 'vi') return text.vi;
  if (lang === 'en') return text.en;
  return text.vi === text.en ? text.vi : `${text.vi} / ${text.en}`;
}

function cellValue(value: ReportCell, lang: ReportTemplate['language']): string | number | boolean {
  if (value === null) return pick(lt('— thiếu —', '— missing —'), lang);
  if (typeof value === 'string') return sanitizeXlsxText(value);
  return value;
}

function sheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let name = base;
  let n = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` ${String(n)}`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    n += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function addTableSheet(
  wb: ExcelJS.Workbook,
  used: Set<string>,
  table: ReportTable,
  lang: ReportTemplate['language'],
): void {
  const sheet = wb.addWorksheet(sheetName(pick(table.title, lang), used));
  sheet.addRow(table.columns.map((c) => sanitizeXlsxText(pick(c.label, lang))));
  sheet.getRow(1).font = { bold: true };
  for (const row of table.rows) {
    sheet.addRow(table.columns.map((c) => cellValue(row[c.key] ?? null, lang)));
  }
  if (table.rows.length === 0) {
    sheet.addRow([pick(lt('không có dòng dữ liệu', 'no data rows'), lang)]);
  }
  for (const note of table.notes ?? []) sheet.addRow([sanitizeXlsxText(pick(note, lang))]);
  sheet.columns.forEach((col, i) => {
    col.width = Math.min(60, Math.max(14, pick(table.columns[i]?.label ?? lt('', ''), lang).length + 6));
  });
  sheet.autoFilter = {
    from: 'A1',
    to: `${String.fromCharCode(64 + Math.min(26, table.columns.length))}1`,
  };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}


/**
 * ExcelJS đóng dấu thời gian hiện tại vào entry zip của XLSX nên
 * cùng đầu vào khác byte theo thời gian. Đóng gói lại entry theo
 * đúng thứ tự gốc với mtime cố định + nén cố định → tất định.
 */
async function normalizeXlsxZip(buffer: Buffer): Promise<Buffer> {
  const entries = await new Promise<Array<{ path: string; data: Buffer }>>(
    (resolvePromise, reject) => {
      yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zip) => {
        if (err) {
          reject(err);
          return;
        }
        const out: Array<{ path: string; data: Buffer }> = [];
        zip.on('error', reject);
        zip.on('entry', (entry: yauzl.Entry) => {
          if (entry.fileName.endsWith('/')) {
            zip.readEntry();
            return;
          }
          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr) {
              reject(streamErr);
              return;
            }
            const chunks: Buffer[] = [];
            stream.on('data', (c: Buffer) => { chunks.push(c); });
            stream.on('error', reject);
            stream.on('end', () => {
              out.push({ path: entry.fileName, data: Buffer.concat(chunks) });
              zip.readEntry();
            });
          });
        });
        zip.on('end', () => { resolvePromise(out); });
        zip.readEntry();
      });
    },
  );
  const zip = new yazl.ZipFile();
  for (const entry of entries) {
    zip.addBuffer(entry.data, entry.path, {
      mtime: new Date(Date.UTC(2000, 0, 1)),
      mode: 0o100644,
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** Một bảng → XLSX (punch.xlsx trong gói FAT dùng chung đường này). */
export async function renderTableXlsx(
  table: ReportTable,
  lang: ReportTemplate['language'] = 'bilingual',
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VCS';
  wb.created = new Date(Date.UTC(2000, 0, 1));
  wb.modified = new Date(Date.UTC(2000, 0, 1));
  addTableSheet(wb, new Set(), table, lang);
  return normalizeXlsxZip(Buffer.from(await wb.xlsx.writeBuffer()));
}

export async function renderReportXlsx(
  doc: ReportDocument,
  template: ReportTemplate,
): Promise<Buffer> {
  const lang = template.language;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VCS';
  wb.created = new Date(Date.UTC(2000, 0, 1));
  wb.modified = new Date(Date.UTC(2000, 0, 1));
  wb.title = sanitizeXlsxText(pick(doc.title, lang));
  const used = new Set<string>();
  const cover = wb.addWorksheet(sheetName(pick(lt('Bìa', 'Cover'), lang), used));
  cover.addRow([sanitizeXlsxText(pick(doc.title, lang))]);
  cover.getRow(1).font = { bold: true, size: 14 };
  const meta: Array<[LocalizedText, ReportCell]> = [
    [lt('Dự án', 'Project'), doc.projectName],
    [lt('Số tài liệu', 'Document number'), template.documentNumber],
    [lt('Revision', 'Revision'), template.revision],
    [lt('Loại báo cáo', 'Report kind'), doc.kind],
    [lt('Nguồn', 'Source'), doc.sourceId ?? null],
    [lt('Trạng thái nguồn', 'Source state'), doc.sourceState ?? null],
    [lt('DRAFT', 'DRAFT'), doc.draft],
    [lt('Content hash', 'Content hash'), reportContentHash(doc)],
    ...doc.summary.map((s): [LocalizedText, ReportCell] => [s.label, s.value]),
  ];
  for (const [label, value] of meta) {
    cover.addRow([sanitizeXlsxText(pick(label, lang)), cellValue(value, lang)]);
  }
  for (const limit of doc.limitations) cover.addRow([sanitizeXlsxText(pick(limit, lang))]);
  cover.getColumn(1).width = 42;
  cover.getColumn(2).width = 60;
  for (const section of doc.sections) {
    for (const table of section.tables ?? []) addTableSheet(wb, used, table, lang);
    if ((section.missing ?? []).length > 0) {
      addTableSheet(
        wb,
        used,
        {
          id: `${section.id}-missing`,
          title: lt(`${section.title.vi} — thiếu`, `${section.title.en} — missing`),
          columns: [{ key: 'missing', label: lt('Thiếu', 'Missing') }],
          rows: (section.missing ?? []).map((m) => ({ missing: pick(m, lang) })),
        },
        lang,
      );
    }
  }
  if (doc.evidence.length > 0) {
    addTableSheet(
      wb,
      used,
      {
        id: 'evidence',
        title: lt('Bằng chứng', 'Evidence'),
        columns: [
          { key: 'stepId', label: lt('Bước', 'Step') },
          { key: 'name', label: lt('Tệp', 'File') },
          { key: 'mime', label: lt('MIME', 'MIME') },
          { key: 'size', label: lt('Byte', 'Bytes'), numeric: true },
          { key: 'sha256', label: lt('SHA-256', 'SHA-256') },
          { key: 'artifactId', label: lt('Artifact', 'Artifact') },
        ],
        rows: doc.evidence.map((ev) => ({
          stepId: ev.stepId ?? null,
          name: ev.name,
          mime: ev.mime,
          size: ev.size,
          sha256: ev.sha256,
          artifactId: ev.artifactId,
        })),
      },
      lang,
    );
  }
  if (doc.signatures.length > 0) {
    addTableSheet(
      wb,
      used,
      {
        id: 'signatures',
        title: lt('Chữ ký lite', 'Lite signatures'),
        columns: [
          { key: 'name', label: lt('Tên', 'Name') },
          { key: 'role', label: lt('Vai', 'Role') },
          { key: 'company', label: lt('Công ty', 'Company') },
          { key: 'at', label: lt('Thời điểm', 'At') },
          { key: 'contentHash', label: lt('Content hash', 'Content hash') },
          { key: 'current', label: lt('Hiện hành', 'Current') },
        ],
        rows: doc.signatures.map((s) => ({
          name: s.name,
          role: s.role,
          company: s.company ?? null,
          at: s.at,
          contentHash: s.contentHash ?? null,
          current: s.current,
        })),
      },
      lang,
    );
  }
  return normalizeXlsxZip(Buffer.from(await wb.xlsx.writeBuffer()));
}
