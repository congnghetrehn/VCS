// Test report/golden/matrix conformance (P5.9a §7: ≥20).
import { join } from 'node:path';
import { parseGoldenYaml } from '@vcs/runtime-iec';
import { describe, expect, it } from 'vitest';
import { assertGoldenWritable, goldenFromCell } from './golden.js';
import { loadExperiments } from './load.js';
import {
  MATRIX_END,
  MATRIX_START,
  applyMatrixRegion,
  conformanceMatrixMarkdown,
  emptyMatrixMarkdown,
  matrixRegionMatches,
} from './matrix.js';
import { escapeHtml, matrixCells, reportToHtml, reportToJson } from './report.js';
import type { CellResult, ConformanceReport } from './schema.js';

function cell(over: Partial<CellResult> = {}): CellResult {
  return {
    experiment: 'E01',
    version: 'V21',
    status: 'PASS',
    diffs: [],
    diffCount: 0,
    trace: [{ scan: 1, values: { q: -32768 }, faults: [] }],
    expectedTrace: [{ scan: 1, values: { q: -32768 }, faults: [] }],
    reason: '',
    semanticsHint: '',
    ...over,
  };
}
function report(over: Partial<ConformanceReport> = {}): ConformanceReport {
  return {
    schemaVersion: 1,
    target: 'plcsim V21 instance VCS_2',
    targetKind: 'plcsim',
    instance: 'VCS_2',
    compare: 'expected',
    cells: [cell()],
    summary: { PASS: 1, DIFF: 0, ERROR: 0, NOT_RUN: 0 },
    ...over,
  };
}

describe('report json/html', () => {
  it('JSON parse lại được + schemaVersion', () => {
    const parsed = JSON.parse(reportToJson(report())) as ConformanceReport;
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.cells[0]?.status).toBe('PASS');
  });
  it('HTML có bảng 28 ô + V19 planned', () => {
    const html = reportToHtml(report());
    expect(html).toContain('E14');
    expect(html).toContain('planned — chưa đo (trial hết 22/12/2026)');
    expect(html).toContain('chưa đo');
  });
  it('HTML escape target/reason độc', () => {
    const html = reportToHtml(report({
      target: '<script>alert(1)</script>',
      cells: [cell({ status: 'ERROR', reason: '<b>x</b>', trace: [] })],
    }));
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
  it('HTML DIFF có bảng scan/tag + hint', () => {
    const html = reportToHtml(report({
      cells: [cell({
        status: 'DIFF',
        diffs: [{ scan: 3, tag: 'i', builtin: 2, target: 3 }],
        diffCount: 1,
        semanticsHint: 'đối chiếu docs/semantics.md/§15',
      })],
    }));
    expect(html).toContain('<td>3</td><td>i</td>');
    expect(html).toContain('docs/semantics.md/§15');
  });
  it('HTML diff bị cắt hiển thị ghi rõ x/y', () => {
    const diffs = Array.from({ length: 50 }, (_, i) => ({ scan: i + 1, tag: 'i', builtin: 1, target: 2 }));
    const html = reportToHtml(report({ cells: [cell({ status: 'DIFF', diffs, diffCount: 60 })] }));
    expect(html).toContain('Hiển thị 50/60 diff');
  });
  it('escapeHtml đủ 5 ký tự', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });
  it('matrixCells ô chưa đo + kết quả thật thắng planned', () => {
    const table = matrixCells(report({ cells: [cell({ version: 'V19', status: 'DIFF' })] }));
    expect(table.get('E01')?.get('V19')).toBe('DIFF');
    expect(table.get('E02')?.get('V21')).toBe('chưa đo');
    expect(table.get('E02')?.get('V19')).toContain('planned');
  });
});

describe('golden từ trace', () => {
  it('fake → expectedFrom spec + ghi rõ không phải PLCSIM', async () => {
    const [exp] = await loadExperiments(join(process.cwd(), 'experiments'), ['E01']);
    const plan = goldenFromCell(exp as NonNullable<typeof exp>, cell({ version: 'fake' }), 'fake');
    expect(plan.filename).toBe('e01-fake.golden.yaml');
    expect(plan.text).toContain('expectedFrom: spec');
    expect(plan.text).toContain('KHÔNG phải bằng chứng PLCSIM');
    const golden = parseGoldenYaml(plan.text, plan.filename);
    expect(golden.expectedFrom).toBe('spec');
  });
  it('plcsim → expectedFrom plcsim + version', async () => {
    const [exp] = await loadExperiments(join(process.cwd(), 'experiments'), ['E01']);
    const plan = goldenFromCell(exp as NonNullable<typeof exp>, cell(), 'plcsim', {
      tiaVersion: 'V21', plcsimVersion: '8.0', firmware: 'V4.1',
    });
    const golden = parseGoldenYaml(plan.text, plan.filename);
    expect(golden.expectedFrom).toBe('plcsim');
    expect(golden.version).toEqual({ tiaVersion: 'V21', plcsimVersion: '8.0', firmware: 'V4.1' });
  });
  it('cell không trace → lỗi sinh golden', async () => {
    const [exp] = await loadExperiments(join(process.cwd(), 'experiments'), ['E01']);
    expect(() => goldenFromCell(exp as NonNullable<typeof exp>, cell({ trace: [], status: 'ERROR' }), 'fake'))
      .toThrow(/không sinh golden/);
  });
  it('không ghi đè plcsim bằng fake', () => {
    expect(() => { assertGoldenWritable('expectedFrom: plcsim\n', 'fake', 'x.golden.yaml'); })
      .toThrow(/từ chối ghi đè/);
  });
  it('ghi đè spec bằng fake được; plcsim ghi đè plcsim được; file mới được', () => {
    expect(() => { assertGoldenWritable('expectedFrom: spec\n', 'fake', 'x'); }).not.toThrow();
    expect(() => { assertGoldenWritable('expectedFrom: plcsim\n', 'plcsim', 'x'); }).not.toThrow();
    expect(() => { assertGoldenWritable(undefined, 'fake', 'x'); }).not.toThrow();
  });
  it('golden steps có set/expect Exp_IO + t theo scanMs', async () => {
    const [exp] = await loadExperiments(join(process.cwd(), 'experiments'), ['E01']);
    const plan = goldenFromCell(exp as NonNullable<typeof exp>, cell({
      trace: [
        { scan: 1, values: { q: -32768 }, faults: [] },
        { scan: 2, values: { q: 32767 }, faults: [] },
      ],
    }), 'fake');
    const golden = parseGoldenYaml(plan.text, plan.filename);
    expect(golden.steps[0]?.t).toBe(10);
    expect(golden.steps[0]?.set).toEqual({ 'Exp_IO.a': 32767 });
    expect(golden.steps[1]?.expect).toEqual({ 'Exp_IO.q': 32767 });
  });
});

describe('matrix', () => {
  it('emptyMatrix 14 hàng chưa đo/planned', () => {
    const md = emptyMatrixMarkdown();
    expect(md.split('\n')).toHaveLength(16);
    expect(md).toContain('| E01 | chưa đo | planned');
    expect(md).toContain('| E14 | chưa đo | planned');
  });
  it('conformanceMatrixMarkdown từ report plcsim', () => {
    const md = conformanceMatrixMarkdown(report());
    expect(md).toContain('| E01 | PASS | planned');
    expect(md).toContain('| E02 | chưa đo | planned');
  });
  it('fake không cập nhật matrix (A3)', () => {
    expect(() => conformanceMatrixMarkdown(report({ targetKind: 'fake' }))).toThrow(/chỉ nhận kết quả --target plcsim/);
  });
  it('applyMatrixRegion thay đúng vùng', () => {
    const doc = `trước\n${MATRIX_START}\ncũ\n${MATRIX_END}\nsau\n`;
    const out = applyMatrixRegion(doc, 'MỚI');
    expect(out).toBe(`trước\n${MATRIX_START}\nMỚI\n${MATRIX_END}\nsau\n`);
  });
  it('thiếu marker → lỗi rõ', () => {
    expect(() => applyMatrixRegion('không marker', 'x')).toThrow(/thiếu vùng/);
  });
  it('matrixRegionMatches khớp/lệch', () => {
    const doc = `${MATRIX_START}\nMỚI\n${MATRIX_END}\n`;
    expect(matrixRegionMatches(doc, 'MỚI')).toBe(true);
    expect(matrixRegionMatches(doc, 'KHÁC')).toBe(false);
    expect(matrixRegionMatches('không marker', 'MỚI')).toBe(false);
  });
  it('V19 đo thật thay planned trong matrix', () => {
    const md = conformanceMatrixMarkdown(report({
      cells: [cell(), cell({ version: 'V19', status: 'PASS' })],
    }));
    expect(md).toContain('| E01 | PASS | PASS |');
  });
});
