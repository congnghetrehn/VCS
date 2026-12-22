// Unit @vcs/report P6.3.9 commit 3: XLSX/JSON/JUnit/traceability.
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildTraceabilityDocument, renderReportJUnit, renderReportJson } from './formats.js';
import { lt, type ReportDocument } from './model.js';
import { DEFAULT_REPORT_TEMPLATE } from './template.js';
import { renderReportXlsx, sanitizeXlsxText } from './xlsx.js';

function doc(): ReportDocument {
  return {
    kind: 'fat',
    title: lt('Báo cáo FAT', 'FAT report'),
    projectName: 'crusher-sequence',
    sourceId: 'fat_1',
    draft: false,
    summary: [{ label: lt('Pass', 'Pass'), value: 2 }],
    sections: [
      {
        id: 'steps',
        title: lt('Bước', 'Steps'),
        tables: [
          {
            id: 'steps',
            title: lt('Kết quả bước', 'Step results'),
            columns: [
              { key: 'stepId', label: lt('Bước', 'Step') },
              { key: 'status', label: lt('Trạng thái', 'Status') },
              { key: 'value', label: lt('Giá trị', 'Value'), numeric: true },
              { key: 'note', label: lt('Ghi chú', 'Note') },
            ],
            rows: [
              { stepId: '1.1', status: 'pass', value: 24.1, note: '=SUM(A1:A9)' },
              { stepId: '1.2', status: 'fail', value: 0, note: '  @cmd' },
              { stepId: '1.3', status: 'deferred', value: null, note: '+1+1' },
              { stepId: '1.4', status: 'na', value: -3, note: '-2+3' },
            ],
          },
        ],
      },
    ],
    evidence: [],
    signatures: [],
    limitations: [],
    testCases: [
      { id: '1.1', name: 'Nguồn <24V>', status: 'pass' },
      { id: '1.2', name: 'Interlock', status: 'fail', detail: 'expected trip' },
      { id: '1.3', name: 'Sau', status: 'skipped', detail: 'deferred' },
    ],
  };
}

describe('XLSX số thật + chống formula injection (Q1/Q2)', () => {
  it('sanitize tiền tố ô công thức, giữ text thường', () => {
    expect(sanitizeXlsxText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeXlsxText('\t@cmd')).toBe("'\t@cmd");
    expect(sanitizeXlsxText('+1')).toBe("'+1");
    expect(sanitizeXlsxText('-2')).toBe("'-2");
    expect(sanitizeXlsxText('24V DC')).toBe('24V DC');
  });

  it('đọc lại XLSX: số là số, công thức thành text, thiếu tường minh', async () => {
    const buf = await renderReportXlsx(doc(), DEFAULT_REPORT_TEMPLATE);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const sheet = wb.worksheets.find((s) => s.name.includes('Kết quả'));
    expect(sheet).toBeDefined();
    const values: unknown[][] = [];
    sheet?.eachRow((row) => values.push(row.values as unknown[]));
    // Hàng 2: value 24.1 là số thật, note bị tiền tố '
    expect(values[1]?.[3]).toBe(24.1);
    expect(values[1]?.[4]).toBe("'=SUM(A1:A9)");
    expect(values[2]?.[3]).toBe(0);
    expect(values[3]?.[3]).toContain('thiếu');
    expect(values[4]?.[3]).toBe(-3);
  });
});

describe('JSON/JUnit cùng mô hình (Q1)', () => {
  it('JSON tất định + contentHash', () => {
    const a = renderReportJson(doc(), DEFAULT_REPORT_TEMPLATE);
    const b = renderReportJson(doc(), DEFAULT_REPORT_TEMPLATE);
    expect(a).toBe(b);
    const parsed = JSON.parse(a) as { format: string; contentHash: string };
    expect(parsed.format).toBe('vcs-report');
    expect(parsed.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('JUnit đếm đúng + escape XML', () => {
    const xml = renderReportJUnit(doc());
    expect(xml).toContain('tests="3" failures="1" errors="0" skipped="1"');
    expect(xml).toContain('Nguồn &lt;24V&gt;');
    expect(xml).toContain('<failure');
    expect(xml).toContain('<skipped');
  });

  it('JUnit không testcase: tests=0, không giả pass', () => {
    const empty: ReportDocument = { ...doc(), sections: [] };
    delete empty.testCases;
    const xml = renderReportJUnit(empty);
    expect(xml).toContain('tests="0"');
    expect(xml).toContain('không suy pass giả');
  });
});

describe('traceability (Q1)', () => {
  it('requirement phủ/chưa phủ/treo hiện tường minh', () => {
    const d = buildTraceabilityDocument({
      projectName: 'crusher',
      requirements: [{ id: 'CE-01', title: 'Trip' }, { id: 'CE-02' }, { id: 'REQ-9' }],
      tests: [
        { id: 'T1', requirement: ['CE-*'], status: 'PASS' },
        { id: 'T2', requirement: ['REQ-404'] },
      ],
      fatSteps: [
        { sessionId: 'fat_1', stepId: '4.1', requirement: ['CE-01'], status: 'pass' },
      ],
    });
    const table = d.sections[0]?.tables?.[0];
    const ce01 = table?.rows.find((r) => r['requirement'] === 'CE-01');
    const req9 = table?.rows.find((r) => r['requirement'] === 'REQ-9');
    expect(ce01?.['covered']).toBe(true);
    expect(ce01?.['tests']).toContain('T1');
    expect(req9?.['covered']).toBe(false);
    expect(req9?.['tests']).toBeNull();
    expect(d.summary.find((s) => s.label.en.includes('Uncovered'))?.value).toBe(1);
    expect(d.sections[0]?.missing?.[0]?.vi).toContain('REQ-404');
  });
});

// Hồi quy gate P6.3.9: formula injection qua whitespace lạ + XLSX tất định.
describe('XLSX sanitize/tất định (gate P6.3.9)', () => {
  it('sanitize qua VT/FF/NBSP/BOM/zero-width đầu ô', () => {
    for (const s of ['\u000b=cmd', '\u000c=cmd', '\u00a0=cmd', '\ufeff=cmd', '\u200b=cmd']) {
      expect(sanitizeXlsxText(s).startsWith("'"), JSON.stringify(s)).toBe(true);
    }
  });

  it('cùng document → cùng byte XLSX (mtime entry cố định)', async () => {
    const a = await renderReportXlsx(doc(), DEFAULT_REPORT_TEMPLATE);
    const b = await renderReportXlsx(doc(), DEFAULT_REPORT_TEMPLATE);
    expect(a.equals(b)).toBe(true);
    // XLSX vẫn đọc lại được sau đóng gói lại.
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(a as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.length).toBeGreaterThan(0);
  });
});
