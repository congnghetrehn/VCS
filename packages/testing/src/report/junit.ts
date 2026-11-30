// `junit.xml` (M3 §10.6, P3.4).
// Một `<testsuite>` cho mỗi suite; FAIL → `<failure>` (kỳ vọng đầu tiên
// fail + giá trị quan sát), ERROR → `<error>`, SKIP/UNBOUND/NOT_RUN → `<skipped>`.
// `time` = giây sim, 3 chữ số thập phân. Tất định: test đã sắp (suite, id).

import type { RunResult } from '../runner/types.js';
import type { TestResult } from '../exec/types.js';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(3);
}

function firstFailureText(test: TestResult): string {
  const exp = test.expectations.find((e) => e.status === 'fail');
  if (exp === undefined) return test.error?.message ?? 'fail';
  const observed = exp.observed.map((o) => `${o.ref}=${String(o.value)}@${String(o.atMs)}ms`).join(', ');
  const parts = [`${exp.kind}: ${exp.expr} → fail`];
  if (exp.message !== undefined) parts.push(exp.message);
  if (observed !== '') parts.push(`quan sát: ${observed}`);
  if (exp.timeToMs !== undefined) parts.push(`timeToMs=${String(exp.timeToMs)}ms`);
  return parts.join(' | ');
}

export function toJUnitXml(run: RunResult): string {
  const suites = new Map<string, TestResult[]>();
  for (const test of run.tests) {
    const list = suites.get(test.suite) ?? [];
    list.push(test);
    suites.set(test.suite, list);
  }
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<testsuites tests="${String(run.summary.total)}" failures="${String(run.summary.fail)}" errors="${String(run.summary.error)}" skipped="${String(run.summary.skip + run.summary.unbound + run.summary.notRun)}" time="${formatSeconds(run.summary.simMs)}">`,
  );
  for (const suite of [...suites.keys()].sort()) {
    const tests = suites.get(suite) ?? [];
    const failures = tests.filter((t) => t.status === 'FAIL').length;
    const errors = tests.filter((t) => t.status === 'ERROR').length;
    const skipped = tests.filter(
      (t) => t.status === 'SKIP' || t.status === 'UNBOUND' || t.status === 'NOT_RUN',
    ).length;
    const time = tests.reduce((acc, t) => acc + t.simDurationMs, 0);
    lines.push(
      `  <testsuite name="${escapeXml(suite)}" tests="${String(tests.length)}" failures="${String(failures)}" errors="${String(errors)}" skipped="${String(skipped)}" time="${formatSeconds(time)}">`,
    );
    for (const test of tests) {
      const timeAttr = formatSeconds(test.simDurationMs);
      const open = `    <testcase classname="${escapeXml(test.suite)}" name="${escapeXml(test.id)}" time="${timeAttr}">`;
      if (test.status === 'FAIL') {
        lines.push(open);
        lines.push(`      <failure message="${escapeXml(firstFailureText(test))}">${escapeXml(firstFailureText(test))}</failure>`);
        lines.push('    </testcase>');
      } else if (test.status === 'ERROR') {
        const message = test.error?.message ?? 'error';
        lines.push(open);
        lines.push(`      <error message="${escapeXml(message)}">${escapeXml(message)}</error>`);
        lines.push('    </testcase>');
      } else if (test.status === 'SKIP') {
        lines.push(
          `    <testcase classname="${escapeXml(test.suite)}" name="${escapeXml(test.id)}" time="${timeAttr}"><skipped message="${escapeXml(test.skipReason ?? 'skipped')}"/></testcase>`,
        );
      } else if (test.status === 'UNBOUND') {
        lines.push(
          `    <testcase classname="${escapeXml(test.suite)}" name="${escapeXml(test.id)}" time="${timeAttr}"><skipped message="${escapeXml(test.error?.message ?? 'unbound')}"/></testcase>`,
        );
      } else if (test.status === 'NOT_RUN') {
        lines.push(
          `    <testcase classname="${escapeXml(test.suite)}" name="${escapeXml(test.id)}" time="${timeAttr}"><skipped message="not run (fail-fast)"/></testcase>`,
        );
      } else {
        lines.push(`    <testcase classname="${escapeXml(test.suite)}" name="${escapeXml(test.id)}" time="${timeAttr}"/>`);
      }
    }
    lines.push('  </testsuite>');
  }
  lines.push('</testsuites>');
  return `${lines.join('\n')}\n`;
}
