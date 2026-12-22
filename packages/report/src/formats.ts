// JSON/JUnit/traceability từ ReportDocument — @vcs/report (M6
// §9.11, P6.3.9 Q1=A): cùng mô hình với HTML gốc, tất định theo đầu
// vào; traceability requirement → test → bước FAT, requirement
// không phủ hiện thiếu tường minh.

import {
  canonicalJson,
  lt,
  reportContentHash,
  type ReportDocument,
  type ReportTable,
} from './model.js';
import type { ReportTemplate } from './template.js';

/** JSON báo cáo: document + contentHash + mẫu; khóa sắp xếp tất định. */
export function renderReportJson(doc: ReportDocument, template: ReportTemplate): string {
  const payload = {
    format: 'vcs-report',
    version: 1,
    contentHash: reportContentHash(doc),
    template: {
      id: template.id,
      documentNumber: template.documentNumber,
      revision: template.revision,
      language: template.language,
      paper: template.paper,
    },
    document: doc,
  };
  // Pretty in từ canonical để cùng đầu vào cùng byte kể cả thứ tự khóa.
  return `${JSON.stringify(JSON.parse(canonicalJson(payload)) as unknown, null, 2)}\n`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface JUnitCase {
  id: string;
  name: string;
  status: 'pass' | 'fail' | 'skipped' | 'error';
  detail?: string;
}

/** Suy testcase từ bảng có cột status/result khi document chưa khai. */
export function deriveJUnitCases(doc: ReportDocument): JUnitCase[] {
  if (doc.testCases !== undefined) return doc.testCases;
  const cases: JUnitCase[] = [];
  for (const section of doc.sections) {
    for (const table of section.tables ?? []) {
      const statusKey = table.columns.find((c) => c.key === 'status' || c.key === 'result')?.key;
      const idKey = table.columns.find((c) => ['stepId', 'testId', 'id', 'step'].includes(c.key))?.key;
      if (statusKey === undefined || idKey === undefined) continue;
      for (const row of table.rows) {
        const raw = String(row[statusKey] ?? '').toLowerCase();
        const status: JUnitCase['status'] =
          raw === 'pass' || raw === 'passed'
            ? 'pass'
            : raw === 'fail' || raw === 'failed'
              ? 'fail'
              : raw === 'error'
                ? 'error'
                : 'skipped';
        cases.push({
          id: String(row[idKey] ?? ''),
          name: String(row['title'] ?? row[idKey] ?? ''),
          status,
          ...(raw !== '' ? { detail: `status=${raw}` } : {}),
        });
      }
    }
  }
  return cases;
}

/** JUnit XML tất định; không testcase → tests=0 + note, không giả pass. */
export function renderReportJUnit(doc: ReportDocument): string {
  const cases = deriveJUnitCases(doc);
  const failures = cases.filter((c) => c.status === 'fail').length;
  const errors = cases.filter((c) => c.status === 'error').length;
  const skipped = cases.filter((c) => c.status === 'skipped').length;
  const suiteName = `vcs.${doc.kind}${doc.sourceId !== undefined ? `.${doc.sourceId}` : ''}`;
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  lines.push(
    `<testsuites tests="${String(cases.length)}" failures="${String(failures)}" errors="${String(errors)}" skipped="${String(skipped)}">`,
  );
  lines.push(
    `  <testsuite name="${escapeXml(suiteName)}" tests="${String(cases.length)}" failures="${String(failures)}" errors="${String(errors)}" skipped="${String(skipped)}">`,
  );
  if (cases.length === 0) {
    lines.push(
      `    <system-out>${escapeXml('không có testcase trong báo cáo này — không suy pass giả')}</system-out>`,
    );
  }
  for (const c of cases) {
    const open = `    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(`${c.id} ${c.name}`.trim())}">`;
    if (c.status === 'pass') {
      lines.push(`    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(`${c.id} ${c.name}`.trim())}"/>`);
    } else if (c.status === 'fail') {
      lines.push(open);
      lines.push(`      <failure message="${escapeXml(c.detail ?? 'fail')}">${escapeXml(c.detail ?? 'fail')}</failure>`);
      lines.push('    </testcase>');
    } else if (c.status === 'error') {
      lines.push(open);
      lines.push(`      <error message="${escapeXml(c.detail ?? 'error')}">${escapeXml(c.detail ?? 'error')}</error>`);
      lines.push('    </testcase>');
    } else {
      lines.push(open);
      lines.push(`      <skipped message="${escapeXml(c.detail ?? 'skipped')}"/>`);
      lines.push('    </testcase>');
    }
  }
  lines.push('  </testsuite>');
  lines.push('</testsuites>');
  return `${lines.join('\n')}\n`;
}

// --- Traceability ---------------------------------------------------------------

export interface TraceabilityInput {
  projectName: string;
  generatedAt?: string;
  requirements: Array<{ id: string; title?: string }>;
  tests: Array<{ id: string; title?: string; requirement: readonly string[]; status?: string }>;
  fatSteps: Array<{
    sessionId: string;
    stepId: string;
    title?: string;
    requirement: readonly string[];
    status?: string;
  }>;
}

/** Requirement khớp pattern CE-* của bước/test (như validate FAT). */
function requirementMatches(pattern: string, requirementId: string): boolean {
  if (pattern.endsWith('*')) return requirementId.startsWith(pattern.slice(0, -1));
  return pattern === requirementId;
}

/**
 * Ma trận traceability: mỗi requirement một dòng (test phủ, bước
 * FAT phủ, trạng thái gần nhất); requirement không test/bước nào
 * phủ hiện thiếu tường minh + đếm summary. Test/bước trỏ requirement
 * lạ cũng liệt kê (treo), không bỏ qua im lặng.
 */
export function buildTraceabilityDocument(input: TraceabilityInput): ReportDocument {
  const rows: ReportTable['rows'] = [];
  let uncovered = 0;
  for (const req of [...input.requirements].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const tests = input.tests.filter((t) =>
      t.requirement.some((p) => requirementMatches(p, req.id)),
    );
    const steps = input.fatSteps.filter((s) =>
      s.requirement.some((p) => requirementMatches(p, req.id)),
    );
    if (tests.length === 0 && steps.length === 0) uncovered += 1;
    rows.push({
      requirement: req.id,
      title: req.title ?? null,
      tests: tests.length > 0 ? tests.map((t) => t.id).join(', ') : null,
      testStatus:
        tests.length > 0
          ? tests.map((t) => `${t.id}=${t.status ?? 'chưa chạy'}`).join(', ')
          : null,
      fatSteps:
        steps.length > 0
          ? steps.map((s) => `${s.sessionId}/${s.stepId}`).join(', ')
          : null,
      fatStatus:
        steps.length > 0
          ? steps.map((s) => `${s.stepId}=${s.status ?? 'notrun'}`).join(', ')
          : null,
      covered: tests.length > 0 || steps.length > 0,
    });
  }
  const known = new Set(input.requirements.map((r) => r.id));
  const dangling: string[] = [];
  for (const t of input.tests) {
    for (const p of t.requirement) {
      if (!p.endsWith('*') && !known.has(p)) dangling.push(`test ${t.id} → ${p}`);
    }
  }
  for (const s of input.fatSteps) {
    for (const p of s.requirement) {
      if (!p.endsWith('*') && !known.has(p)) dangling.push(`bước FAT ${s.sessionId}/${s.stepId} → ${p}`);
    }
  }
  return {
    kind: 'traceability',
    title: lt('Ma trận truy vết (traceability)', 'Traceability matrix'),
    projectName: input.projectName,
    draft: false,
    ...(input.generatedAt !== undefined ? { generatedAt: input.generatedAt } : {}),
    summary: [
      { label: lt('Requirement', 'Requirements'), value: input.requirements.length },
      { label: lt('Requirement chưa phủ', 'Uncovered requirements'), value: uncovered },
      { label: lt('Test', 'Tests'), value: input.tests.length },
      { label: lt('Bước FAT', 'FAT steps'), value: input.fatSteps.length },
      { label: lt('Tham chiếu treo', 'Dangling references'), value: dangling.length },
    ],
    sections: [
      {
        id: 'traceability',
        title: lt('Requirement → test → bước FAT', 'Requirement → test → FAT step'),
        tables: [
          {
            id: 'traceability',
            title: lt('Ma trận', 'Matrix'),
            columns: [
              { key: 'requirement', label: lt('Requirement', 'Requirement') },
              { key: 'title', label: lt('Tiêu đề', 'Title') },
              { key: 'tests', label: lt('Test phủ', 'Covering tests') },
              { key: 'testStatus', label: lt('Trạng thái test', 'Test status') },
              { key: 'fatSteps', label: lt('Bước FAT phủ', 'Covering FAT steps') },
              { key: 'fatStatus', label: lt('Trạng thái FAT', 'FAT status') },
              { key: 'covered', label: lt('Đã phủ', 'Covered') },
            ],
            rows,
            ...(uncovered > 0
              ? {
                  notes: [
                    lt(
                      `${String(uncovered)} requirement chưa có test/bước FAT phủ — ô trống là thiếu thật, không phải pass.`,
                      `${String(uncovered)} requirements have no covering test/FAT step — empty cells are real gaps, not passes.`,
                    ),
                  ],
                }
              : {}),
          },
        ],
        ...(dangling.length > 0
          ? {
              missing: dangling.map((d) =>
                lt(`tham chiếu requirement treo: ${d}`, `dangling requirement reference: ${d}`),
              ),
            }
          : {}),
        ...(input.requirements.length === 0
          ? {
              missing: [
                lt(
                  'dự án chưa khai requirement nào (tests/requirements.yaml)',
                  'project declares no requirements (tests/requirements.yaml)',
                ),
              ],
            }
          : {}),
      },
    ],
    evidence: [],
    signatures: [],
    limitations: [
      lt(
        'Traceability suy từ khai báo requirement của test/bước FAT hiện có; không khai báo thì không phủ.',
        'Traceability derives from declared requirements on tests/FAT steps; undeclared means uncovered.',
      ),
    ],
  };
}
