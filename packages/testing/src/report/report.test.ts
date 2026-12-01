// Test báo cáo FAT — @vcs/testing (M3 §10, P3.4).
// Chạy runner thật trên sim testkit để có RunResult, rồi kiểm HTML/JUnit/
// JSON Schema/semantics/requirements/i18n trên kết quả đó.

import { describe, expect, it } from 'vitest';

import { makeMotorInterlockSim } from '../exec/testkit.js';
import { loadTestFile, type TestProgram } from '../dsl/load.js';
import { TestRunner } from '../runner/runner.js';
import type { RunResult, SimulationFactory } from '../runner/types.js';
import { buildReportHtml } from './html.js';
import { getReportStrings } from './i18n.js';
import { toJUnitXml } from './junit.js';
import { parseRequirementsYaml } from './requirements.js';
import { runResultJsonSchema, validateRunResult } from './results-schema.js';
import { parseUnverifiedList, readUnverifiedList } from './semantics.js';

function loadProgram(yaml: string, file: string): TestProgram {
  const loaded = loadTestFile(yaml, file);
  if (loaded.program === undefined) {
    throw new Error(`YAML không nạp được: ${loaded.diagnostics.map((d) => d.message).join('; ')}`);
  }
  return loaded.program;
}

async function makeRun(): Promise<RunResult> {
  const factory: SimulationFactory = {
    name: 'testkit-motor',
    createHost: async () => (await makeMotorInterlockSim()).host,
  };
  const yaml = `suite: s
tests:
  - id: T_start_ok
    title: Khởi động bình thường
    requirement: [FAT-1.1]
    setup:
      - set: { STOP_OK: true, PERM: true }
    steps:
      - pulse: { tag: START_PB, ms: 100 }
      - wait: { until: "RUN_FB == true", timeout: 2s }
      - expect:
          - assert: "RUN_CMD == true"
  - id: T_no_start
    title: Không khởi động
    requirement: [FAT-1.2]
    steps:
      - expect:
          - assert: "RUN_CMD == true"
  - id: T_skipped
    title: Bỏ qua
    skip: "chưa có dữ liệu thật"
    steps: []
`;
  const program = loadProgram(yaml, 's.test.yaml');
  const runner = new TestRunner({
    factory,
    meta: {
      project: 'motor-interlock',
      vcsVersion: '0.1.0',
      seed: 1,
      sim: { stepMs: 10, plcScanMs: 10, timeScale: 'max' },
      lang: 'vi',
      operator: 'Tester',
    },
    wallNow: () => 1_700_000_000_000,
    requirements: [
      { id: 'FAT-1.1', title: 'Khởi động', source: 'FAT-01' },
      { id: 'FAT-1.2', title: 'Không khởi động', source: 'FAT-02' },
    ],
  });
  return runner.runSuiteAsync([program]);
}

describe('báo cáo HTML (§10.3)', () => {
  it('đủ 9 mục: bìa, tuân thủ, bảng test, chi tiết, truy vết, UNBOUND/SKIP, phụ lục, ký', async () => {
    const run = await makeRun();
    const html = buildReportHtml(run, { unverified: ['UNVERIFIED. Ví dụ chưa kiểm.'] });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('motor-interlock');
    expect(html).toContain('Tester');
    expect(html).toContain(run.resultsHash);
    expect(html).toContain('không thay thế SAT');
    expect(html).toContain('UNVERIFIED. Ví dụ chưa kiểm.');
    expect(html).toContain('id="vcs-test-table"');
    expect(html).toContain('#test-T_start_ok');
    expect(html).toContain('#test-T_no_start');
    expect(html).toContain('FAT-1.1');
    expect(html).not.toContain('NOT COVERED'); // cả 2 requirement đều covered
    expect(html).toContain('chưa có dữ liệu thật'); // lý do SKIP
    expect(html).toContain('Vendor');
    expect(html).toContain('id="vcs-results"');
    // Bảng test có đủ 3 test với badge đúng.
    expect(html).toContain('badge-PASS');
    expect(html).toContain('badge-FAIL');
    expect(html).toContain('badge-SKIP');
    // Nhúng results.json (escape <).
    expect(html).not.toContain('</script><script');
    expect(html).toContain('"schema":"vcs-test-results/1"');
  });

  it('in A4 (§10.5): @media print + @page size A4 + không cắt biểu đồ/bảng giữa trang', async () => {
    const run = await makeRun();
    const html = buildReportHtml(run);
    expect(html).toContain('@media print');
    expect(html).toContain('@page{size:A4;margin:14mm}');
    expect(html).toContain('section{page-break-before:always}');
    // Biểu đồ, bảng, chi tiết không bị cắt giữa hai trang in.
    expect(html).toContain('.chart,details,table{break-inside:avoid}');
    // Bộ lọc tương tác ẩn khi in (chỉ có ý nghĩa trên màn hình).
    expect(html).toContain('.filters{display:none}');
  });

  it('bất biến byte: cùng RunResult → cùng HTML (kể cả build 2 lần)', async () => {
    const run = await makeRun();
    const a = buildReportHtml(run, { lang: 'vi', unverified: ['UNVERIFIED. X.'] });
    const b = buildReportHtml(run, { lang: 'vi', unverified: ['UNVERIFIED. X.'] });
    expect(a).toBe(b);
    const en = buildReportHtml(run, { lang: 'en', unverified: [] });
    expect(en).toContain('FAT Report');
    expect(en).not.toBe(a);
    expect(en).toContain('no list available');
  });

  it('HTML escape: tiêu đề chứa ký tự đặc biệt không phá cấu trúc', async () => {
    const run = await makeRun();
    const evil = structuredClone(run);
    if (evil.tests[0] !== undefined) {
      evil.tests[0].title = '<script>alert("x")</script> & "quotes"';
    }
    const html = buildReportHtml(evil);
    expect(html).not.toContain('<script>alert("x")</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp; &quot;quotes&quot;');
  });

  it('ma trận C&E chỉ xuất khi run.ce có (P3.5); P3.4 không có mục này', async () => {
    const run = await makeRun();
    expect(run.ce).toBeUndefined();
    expect(buildReportHtml(run)).not.toContain('C&amp;E matrix');
  });
});

describe('junit.xml (§10.6)', () => {
  it('cấu trúc testsuite/testcase + failure/error/skipped đúng', async () => {
    const run = await makeRun();
    const xml = toJUnitXml(run);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<testsuites tests="3" failures="1" errors="0" skipped="1"');
    expect(xml).toContain('<testsuite name="s" tests="3" failures="1" errors="0" skipped="1"');
    expect(xml).toContain('<testcase classname="s" name="T_start_ok"');
    expect(xml).toContain('<failure message="assert: RUN_CMD == true → fail');
    expect(xml).toContain('<skipped message="chưa có dữ liệu thật"/>');
    // time = giây sim, 3 chữ số.
    expect(xml).toMatch(/time="\d+\.\d{3}"/);
  });

  it('escape XML trong message', async () => {
    const run = await makeRun();
    const evil = structuredClone(run);
    const t = evil.tests.find((x) => x.id === 'T_no_start');
    if (t !== undefined && t.error === undefined) {
      // FAIL test có kỳ vọng fail — đổi expr thành chuỗi chứa ký tự đặc biệt.
      const exp = t.expectations[0];
      if (exp !== undefined) exp.expr = 'A < B & "C"';
    }
    const xml = toJUnitXml(evil);
    expect(xml).toContain('A &lt; B &amp; &quot;C&quot;');
    expect(xml).not.toContain('A < B & "C"');
  });
});

describe('results.json + JSON Schema (§10.6)', () => {
  it('RunResult thật validate OK theo schema; JSON Schema xuất được', async () => {
    const run = await makeRun();
    const json = JSON.parse(JSON.stringify(run)) as unknown;
    expect(validateRunResult(json).ok).toBe(true);
    const schemaText = JSON.stringify(runResultJsonSchema);
    expect(schemaText).toContain('"$schema"');
    expect(schemaText).toContain('vcs-test-results/1');
    expect(schemaText).toContain('resultsHash');
  });

  it('JSON không hợp lệ → liệt kê lỗi (sai status, thiếu resultsHash)', async () => {
    const run = await makeRun();
    const bad = JSON.parse(JSON.stringify(run)) as Record<string, unknown>;
    const tests = bad['tests'] as Record<string, unknown>[];
    if (tests[0] !== undefined) tests[0]['status'] = 'MAYBE';
    delete bad['resultsHash'];
    const r = validateRunResult(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.length).toBeGreaterThanOrEqual(2);
      expect(r.errors.join(' ')).toContain('tests.0.status');
      expect(r.errors.join(' ')).toContain('resultsHash');
    }
  });
});

describe('semantics UNVERIFIED (B6)', () => {
  it('parseUnverifiedList trích dòng UNVERIFIED, bỏ marker', () => {
    const text = `# Semantics\n- **UNVERIFIED.** Trễ 1 bước chưa có test.\n- VERIFIED. Đã có test.\n**UNVERIFIED.** Seed chưa có tác dụng.\n`;
    expect(parseUnverifiedList(text)).toEqual([
      'UNVERIFIED. Trễ 1 bước chưa có test.',
      'UNVERIFIED. Seed chưa có tác dụng.',
    ]);
  });

  it('readUnverifiedList: file vắng → [] (không lỗi)', () => {
    expect(readUnverifiedList('/tmp/khong-co-file-nay-semantics.md')).toEqual([]);
  });

  it('readUnverifiedList đọc được docs/semantics.md thật', () => {
    const list = readUnverifiedList('docs/semantics.md');
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((x) => x.includes('UNVERIFIED'))).toBe(true);
  });
});

describe('requirements.yaml', () => {
  it('parse đúng + bắt trùng id', () => {
    const ok = parseRequirementsYaml(
      'requirements:\n  - id: FAT-1.1\n    title: Khởi động\n    source: FAT-01\n',
      'tests/requirements.yaml',
    );
    expect(ok.errors).toEqual([]);
    expect(ok.requirements).toEqual([{ id: 'FAT-1.1', title: 'Khởi động', source: 'FAT-01' }]);
    const dup = parseRequirementsYaml(
      'requirements:\n  - id: FAT-1.1\n  - id: FAT-1.1\n',
      'tests/requirements.yaml',
    );
    expect(dup.errors).toEqual(["trùng requirement id 'FAT-1.1'"]);
    expect(dup.requirements).toHaveLength(1);
  });

  it('YAML sai → errors (không throw)', () => {
    const bad = parseRequirementsYaml('requirements: không phải list\n', 'tests/requirements.yaml');
    expect(bad.requirements).toBeUndefined();
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});

describe('i18n', () => {
  it('vi/en đủ khóa dùng trong HTML (không thiếu khóa)', () => {
    const vi = getReportStrings('vi');
    const en = getReportStrings('en');
    const keys = [
      'reportTitle', 'cover', 'summary', 'compliance', 'testTable', 'details',
      'requirements', 'unboundList', 'appendix', 'signature', 'simDisclaimer',
      'searchPlaceholder',
    ];
    for (const k of keys) {
      expect(vi[k]).toBeDefined();
      expect(en[k]).toBeDefined();
      expect(vi[k]).not.toBe(en[k]);
    }
    // Nhãn trạng thái (PASS/FAIL/...) giống nhau ở cả hai ngôn ngữ.
    for (const k of ['pass', 'fail', 'error', 'skip', 'unbound', 'notRun']) {
      expect(vi[k]).toBe(en[k]);
    }
    expect(getReportStrings('de')).toEqual(en); // lạ → dự phòng en
  });
});
