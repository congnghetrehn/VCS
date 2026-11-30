// Loader file test — @vcs/testing (M3 §3.1–§3.3, P3.2).
// Pipeline: (A) parse YAML + envelope thô (lỗi cú pháp YAML → TS-E006);
// (B) chuẩn hóa dạng 2 (một test ở gốc) về dạng suite + expand macro;
// (C) validate strict (trùng id → TS-E003, only trong CI → TS-E004,
// khóa lạ/kiểu sai → TS-E006) + kiểm cú pháp biểu thức (TS-E006) +
// cảnh báo thời lượng không chia hết stepMs (TS-W010).
// Trả `program` chỉ khi không có lỗi (cảnh báo vẫn trả program).
//
// Giới hạn có chủ ý (tier B, xem docs/STATE.md/§36):
// - Loader chỉ kiểm cú pháp biểu thức (parseExpr), KHÔNG resolve tag/role
//   (mã lỗi resolve — P3.3); KHÔNG kiểm quyền ghi `set` (mã quyền sở hữu
//   tag — P3.3) và binding của macro chuẩn (mã binding thiếu — P3.6).
//   Các mã đó đăng ký ở phase phát ra chúng (M3 §14).
// - Trùng id chỉ kiểm trong một file; trùng xuyên file do runner kiểm (P3.4).
// - `${...}` ở bước gốc (ngoài macro) là chuỗi thường, không thay thế.
// - stepMs mặc định 10 (mặc định project, M0 §5).

import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  TS_CATALOG,
  diag,
  formatDiagnostic,
  hasErrors,
  parseYamlWithSchema,
  sortDiagnostics,
  tryParseDuration,
  zodIssueParams,
  type Diagnostic,
  type SrcRef,
} from '@vcs/schemas';
import { parseExpr } from '../expr/parser.js';
import { expandSteps, type MacroExpandContext } from './macros.js';
import {
  macroDefSchema,
  rawEnvelopeSchema,
  testFileSchema,
  testFileSchemaCi,
  type MacroDef,
  type TestDef,
  type TestExpect,
  type TestFile,
} from './schema.js';

/** Kỳ vọng đã nạp: thêm id tự sinh `<testId>#<n>` (M3 §4). */
export type LoadedExpect = TestExpect & { id: string };
export interface LoadedTest extends Omit<TestDef, 'expect'> {
  expect: LoadedExpect[];
}
export interface TestProgram extends Omit<TestFile, 'tests'> {
  tests: LoadedTest[];
}

export interface LoadTestFileOptions {
  /** Chế độ CI: `only: true` trong file → TS-E004 (mặc định false). */
  ci?: boolean | undefined;
  /** stepMs của project (ms) để kiểm TS-W010; mặc định 10. */
  stepMs?: number | undefined;
  /** Nội dung std/macros.yaml (dùng cho test; mặc định đọc từ đĩa). */
  stdMacrosText?: string | undefined;
}

export interface LoadTestFileResult {
  program?: TestProgram;
  diagnostics: Diagnostic[];
}

/** Tên suite của dạng 2 = tên file không phần mở rộng. */
function suiteNameFromFile(file: string): string {
  const base = file.split(/[/\\]/).pop() ?? file;
  const name = base.replace(/\.test\.ya?ml$/i, '').replace(/\.ya?ml$/i, '');
  return name === '' ? 'suite' : name;
}

function formatPath(path: readonly (string | number)[]): string {
  let out = '';
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${String(seg)}]`;
    else out += out === '' ? seg : `.${seg}`;
  }
  return out;
}

/** Đọc + validate std/macros.yaml. Lỗi ở file nội bộ → throw (lỗi lập trình,
 * không phải dữ liệu người dùng). Kết quả đọc từ đĩa được cache. */
let cachedStdMacros: Map<string, MacroDef> | undefined;
export function readStdMacros(text?: string): Map<string, MacroDef> {
  if (text === undefined && cachedStdMacros !== undefined) return cachedStdMacros;
  const raw =
    text ?? readFileSync(new URL('./std/macros.yaml', import.meta.url), 'utf8');
  const parsed = parseYamlWithSchema(
    'std/macros.yaml',
    raw,
    z.record(z.string(), macroDefSchema),
  );
  if (parsed.value === undefined) {
    const diags = parsed.diagnostics.map((d) =>
      d.code === 'PRJ-E002' || d.code === 'PRJ-E003' ? { ...d, code: 'TS-E006' } : d,
    );
    throw new Error(
      `std/macros.yaml không hợp lệ: ${diags.map(formatDiagnostic).join('; ')}`,
    );
  }
  const map = new Map(Object.entries(parsed.value));
  if (text === undefined) cachedStdMacros = map;
  return map;
}

interface ZodIssueLike {
  code: string;
  path: (string | number)[];
  message: string;
  expected?: unknown;
  values?: unknown[];
  minimum?: unknown;
  maximum?: unknown;
}

function fmtUnknown(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v);
  if (v === undefined) return '?';
  return JSON.stringify(v);
}

function formatZodIssue(issue: ZodIssueLike, received: unknown): string {
  const p = formatPath(issue.path);
  const prefix = p === '' ? '' : `${p}: `;
  switch (issue.code) {
    case 'invalid_value': {
      const allowed = Array.isArray(issue.values) ? issue.values.map(String).join(', ') : '';
      const shown = typeof received === 'string' ? `'${received}'` : String(received);
      return `${prefix}giá trị ${shown} không hợp lệ (cho phép: ${allowed})`;
    }
    case 'invalid_type':
      return `${prefix}kiểu không hợp lệ (cần ${fmtUnknown(issue.expected)}${received === undefined ? '' : `, nhận ${typeof received}`})`;
    case 'unrecognized_keys':
      return `${prefix}khóa lạ (xem gợi ý ở hint)`;
    case 'too_small':
      return `${prefix}giá trị quá nhỏ (tối thiểu ${fmtUnknown(issue.minimum)})`;
    case 'too_big':
      return `${prefix}giá trị quá lớn (tối đa ${fmtUnknown(issue.maximum)})`;
    case 'invalid_string':
      return `${prefix}không khớp định dạng yêu cầu`;
    case 'custom':
      return `${prefix}${issue.message}`;
    default:
      return `${prefix}${issue.message}`;
  }
}

function valueAtPath(root: unknown, path: readonly (string | number)[]): unknown {
  let cur: unknown = root;
  for (const seg of path) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string | number, unknown>)[seg];
  }
  return cur;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Thu thập chuỗi biểu thức trong một bước (kèm đường dẫn gốc để định vị). */
function exprsInStep(
  step: unknown,
  path: readonly (string | number)[],
  out: { expr: string; path: readonly (string | number)[] }[],
): void {
  if (!isRecord(step)) return;
  const wait = step['wait'];
  if (isRecord(wait) && typeof wait['until'] === 'string') {
    out.push({ expr: wait['until'], path: [...path, 'wait', 'until'] });
  }
  const set = step['set'];
  if (isRecord(set)) {
    for (const [tag, v] of Object.entries(set)) {
      if (typeof v === 'string' && v.startsWith('=')) {
        out.push({ expr: v.slice(1).trim(), path: [...path, 'set', tag] });
      }
    }
  }
  const source = step['source'];
  if (isRecord(source) && typeof source['value'] === 'string' && source['value'].startsWith('=')) {
    out.push({ expr: source['value'].slice(1).trim(), path: [...path, 'source', 'value'] });
  }
  const expect = step['expect'];
  if (Array.isArray(expect)) {
    expect.forEach((e, k) => {
      exprsInExpect(e, [...path, 'expect', k], out);
    });
  }
}

function exprsInExpect(
  e: unknown,
  path: readonly (string | number)[],
  out: { expr: string; path: readonly (string | number)[] }[],
): void {
  if (!isRecord(e)) return;
  if (typeof e['assert'] === 'string') {
    out.push({ expr: e['assert'], path: [...path, 'assert'] });
  }
  if (typeof e['never'] === 'string') {
    out.push({ expr: e['never'], path: [...path, 'never'] });
    if (typeof e['until'] === 'string') {
      out.push({ expr: e['until'], path: [...path, 'until'] });
    }
  }
  const stableFor = e['stableFor'];
  if (isRecord(stableFor) && typeof stableFor['assert'] === 'string') {
    out.push({ expr: stableFor['assert'], path: [...path, 'stableFor', 'assert'] });
  }
  const ordered = e['ordered'];
  if (isRecord(ordered) && Array.isArray(ordered['events'])) {
    ordered['events'].forEach((ev, k) => {
      if (typeof ev === 'string') {
        out.push({ expr: ev, path: [...path, 'ordered', 'events', k] });
      }
    });
  }
}

/** Kiểm tra thời lượng (TS-W010) trên giá trị đã expand: mọi trường thời
 * lượng phải chia hết cho stepMs. */
function checkDurations(
  expanded: Record<string, unknown>,
  stepMs: number,
  locate: (path: readonly (string | number)[]) => SrcRef | undefined,
  file: string,
  diagnostics: Diagnostic[],
): void {
  const checkOne = (v: unknown, path: readonly (string | number)[]) => {
    if (typeof v !== 'number' && typeof v !== 'string') return;
    let value: number | undefined;
    if (typeof v === 'number') {
      value = v;
    } else {
      const r = tryParseDuration(v);
      value = r.ok ? r.value : undefined;
    }
    if (value === undefined) return; // sai cú pháp: schema đã báo TS-E006
    if (value % stepMs === 0) return;
    const rounded = Math.ceil(value / stepMs) * stepMs;
    const loc = locate(path);
    diagnostics.push(
      diag(
        'TS-W010',
        'warning',
        `thời lượng '${String(v)}' (= ${String(value)} ms) không chia hết cho stepMs ${String(stepMs)} ms — sẽ làm tròn lên ${String(rounded)} ms`,
        loc === undefined ? { file } : loc,
        TS_CATALOG.get('TS-W010')?.hint,
      ),
    );
  };
  const checkExpectItems = (items: unknown, basePath: readonly (string | number)[]) => {
    if (!Array.isArray(items)) return;
    items.forEach((item, k) => {
      if (!isRecord(item)) return;
      const p = [...basePath, k];
      if (item['within'] !== undefined) checkOne(item['within'], [...p, 'within']);
      if (item['notBefore'] !== undefined) checkOne(item['notBefore'], [...p, 'notBefore']);
      if (isRecord(item['stableFor'])) {
        checkOne(item['stableFor']['duration'], [...p, 'stableFor', 'duration']);
        if (item['stableFor']['within'] !== undefined) {
          checkOne(item['stableFor']['within'], [...p, 'stableFor', 'within']);
        }
      }
      if (item['for'] !== undefined) checkOne(item['for'], [...p, 'for']);
      if (isRecord(item['ordered'])) {
        checkOne(item['ordered']['within'], [...p, 'ordered', 'within']);
      }
    });
  };
  const checkSteps = (steps: unknown, basePath: readonly (string | number)[]) => {
    if (!Array.isArray(steps)) return;
    steps.forEach((step, i) => {
      if (!isRecord(step)) return;
      const p = [...basePath, i];
      if (step['wait'] !== undefined) {
        if (isRecord(step['wait'])) {
          if (step['wait']['timeout'] !== undefined) {
            checkOne(step['wait']['timeout'], [...p, 'wait', 'timeout']);
          }
        } else {
          checkOne(step['wait'], [...p, 'wait']);
        }
      }
      if (isRecord(step['pulse']) && step['pulse']['ms'] !== undefined) {
        checkOne(step['pulse']['ms'], [...p, 'pulse', 'ms']);
      }
      if (isRecord(step['inject'])) {
        if (step['inject']['at'] !== undefined) checkOne(step['inject']['at'], [...p, 'inject', 'at']);
        if (step['inject']['duration'] !== undefined) {
          checkOne(step['inject']['duration'], [...p, 'inject', 'duration']);
        }
      }
      if (Array.isArray(step['expect'])) checkExpectItems(step['expect'], [...p, 'expect']);
    });
  };
  const tests = expanded['tests'];
  if (!Array.isArray(tests)) return;
  tests.forEach((test, i) => {
    if (!isRecord(test)) return;
    const base: readonly (string | number)[] = ['tests', i];
    checkSteps(test['setup'], [...base, 'setup']);
    checkSteps(test['steps'], [...base, 'steps']);
    checkSteps(test['teardown'], [...base, 'teardown']);
    checkExpectItems(test['expect'], [...base, 'expect']);
  });
}

export function loadTestFile(
  text: string,
  file: string,
  opts?: LoadTestFileOptions,
): LoadTestFileResult {
  const stepMs = opts?.stepMs ?? 10;
  if (!Number.isInteger(stepMs) || stepMs <= 0) {
    throw new RangeError(`stepMs phải là số nguyên dương (nhận ${String(stepMs)})`);
  }
  const ci = opts?.ci ?? false;

  // (A) Parse YAML + envelope thô. Mã PRJ-E002/E003 của helper schemas là
  // lỗi cú pháp YAML/schema của file project — với file test, mã đúng theo
  // spec §14 là TS-E006 nên ánh xạ lại (giữ nguyên vị trí + thông điệp).
  const parsed = parseYamlWithSchema(file, text, rawEnvelopeSchema);
  const diagnostics: Diagnostic[] = parsed.diagnostics.map((d) => {
    if (d.code !== 'PRJ-E002' && d.code !== 'PRJ-E003') return d;
    const mapped = diag(
      'TS-E006',
      d.severity,
      d.message,
      d,
      TS_CATALOG.get('TS-E006')?.hint,
    );
    if (d.related !== undefined) mapped.related = d.related;
    return mapped;
  });
  if (parsed.value === undefined) {
    return { diagnostics: sortDiagnostics(diagnostics) };
  }
  const raw = parsed.value as Record<string, unknown>;
  const rawLocate = parsed.locate;

  // Dạng file: 1 = suite (`tests`), 2 = một test ở gốc (`id`).
  const hasTests = raw['tests'] !== undefined;
  const hasId = raw['id'] !== undefined;
  if (hasTests && hasId) {
    const loc = rawLocate(['id']);
    diagnostics.push(
      diag(
        'TS-E006',
        'error',
        "file vừa có 'tests' vừa có 'id' ở gốc — chỉ dùng một dạng (suite nhiều test, hoặc một test ở gốc)",
        loc === undefined ? { file } : loc,
        TS_CATALOG.get('TS-E006')?.hint,
      ),
    );
    return { diagnostics: sortDiagnostics(diagnostics) };
  }
  if (!hasTests && !hasId) {
    diagnostics.push(
      diag(
        'TS-E006',
        'error',
        "file test phải có 'tests' (dạng suite) hoặc 'id' (dạng một test ở gốc)",
        { file, line: 1, col: 1 },
        TS_CATALOG.get('TS-E006')?.hint,
      ),
    );
    return { diagnostics: sortDiagnostics(diagnostics) };
  }
  if (!hasTests && raw['suite'] !== undefined) {
    const loc = rawLocate(['suite']);
    diagnostics.push(
      diag(
        'TS-E006',
        'error',
        "dạng một test ở gốc không nhận khóa 'suite' — suite lấy theo tên file",
        loc === undefined ? { file } : loc,
        TS_CATALOG.get('TS-E006')?.hint,
      ),
    );
    return { diagnostics: sortDiagnostics(diagnostics) };
  }
  const isForm2 = !hasTests;

  // locate cho giá trị đã chuẩn hóa: dạng 2 dịch ['tests', 0, ...rest] về [...rest].
  const locate = (path: readonly (string | number)[]): SrcRef | undefined => {
    if (isForm2 && path[0] === 'tests' && path[1] === 0) {
      return rawLocate(path.slice(2));
    }
    return rawLocate(path);
  };
  const ctx: MacroExpandContext = { file, locate };

  // Validate định nghĩa macro của file.
  const fileMacros = new Map<string, MacroDef>();
  const rawMacros = raw['macros'];
  if (isRecord(rawMacros)) {
    for (const [name, def] of Object.entries(rawMacros)) {
      const r = macroDefSchema.safeParse(def);
      if (!r.success) {
        for (const rawIssue of r.error.issues) {
          const issue = rawIssue as unknown as ZodIssueLike;
          const params = zodIssueParams(rawIssue);
          const code = params.diagnosticCode ?? 'TS-E006';
          const pos = locate(['macros', name, ...issue.path]);
          diagnostics.push(
            diag(
              code,
              TS_CATALOG.get(code)?.severity ?? 'error',
              `macro '${name}': ${formatZodIssue(issue, valueAtPath(def, issue.path))}`,
              pos === undefined ? { file } : pos,
              TS_CATALOG.get(code)?.hint,
            ),
          );
        }
      } else {
        fileMacros.set(name, r.data);
      }
    }
  }
  if (hasErrors(diagnostics)) {
    return { diagnostics: sortDiagnostics(diagnostics) };
  }

  // Chuẩn hóa dạng 2 về dạng suite.
  let normalized: Record<string, unknown> = { ...raw };
  if (isForm2) {
    const testKeys = [
      'id',
      'title',
      'requirement',
      'isolation',
      'setup',
      'steps',
      'expect',
      'teardown',
      'skip',
      'only',
      'generated',
    ] as const;
    const test: Record<string, unknown> = {};
    for (const k of testKeys) {
      if (raw[k] !== undefined) test[k] = raw[k];
    }
    // Bỏ các khóa của test khỏi bản sao: xây lại object thay vì `delete`
    // khóa động (lint cấm no-dynamic-delete).
    const testKeySet = new Set<string>(testKeys);
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(normalized)) {
      if (!testKeySet.has(k)) rest[k] = v;
    }
    rest['suite'] = suiteNameFromFile(file);
    rest['tests'] = [test];
    normalized = rest;
  }
  delete normalized['macros'];

  let stdMacros: Map<string, MacroDef>;
  try {
    stdMacros = readStdMacros(opts?.stdMacrosText);
  } catch (err) {
    diagnostics.push(
      diag(
        'TS-E006',
        'error',
        err instanceof Error ? err.message : 'không đọc được std/macros.yaml',
        { file },
        TS_CATALOG.get('TS-E006')?.hint,
      ),
    );
    return { diagnostics: sortDiagnostics(diagnostics) };
  }

  // (B) Expand macro trong setup/steps/teardown của từng test.
  const testsRaw = normalized['tests'] as Record<string, unknown>[];
  for (let i = 0; i < testsRaw.length; i += 1) {
    const test = testsRaw[i] as Record<string, unknown>;
    for (const key of ['setup', 'steps', 'teardown'] as const) {
      const steps = test[key];
      if (steps === undefined) continue;
      if (!Array.isArray(steps)) continue; // sai kiểu: schema pha C báo
      const expanded = expandSteps(steps, fileMacros, stdMacros, ctx, [
        'tests',
        i,
        key,
      ]);
      diagnostics.push(...expanded.diagnostics);
      test[key] = expanded.steps;
    }
  }
  if (hasErrors(diagnostics)) {
    return { diagnostics: sortDiagnostics(diagnostics) };
  }

  // (C) Validate strict trên giá trị đã expand.
  const schema = ci ? testFileSchemaCi() : testFileSchema;
  const result = schema.safeParse(normalized);
  if (!result.success) {
    for (const rawIssue of result.error.issues) {
      const issue = rawIssue as unknown as ZodIssueLike;
      const params = zodIssueParams(rawIssue);
      const code = params.diagnosticCode ?? 'TS-E006';
      const pos = locate(issue.path);
      const d = diag(
        code,
        TS_CATALOG.get(code)?.severity ?? 'error',
        formatZodIssue(issue, valueAtPath(normalized, issue.path)),
        pos === undefined ? { file } : pos,
        TS_CATALOG.get(code)?.hint,
      );
      if (params.relatedPath !== undefined) {
        const related = locate(params.relatedPath);
        if (related !== undefined) d.related = [related];
      }
      diagnostics.push(d);
    }
    return { diagnostics: sortDiagnostics(diagnostics) };
  }
  const program = result.data as unknown as TestProgram;

  // Kiểm cú pháp biểu thức (chỉ cú pháp — không resolve tag, xem ghi chú đầu file).
  const exprErrors: Diagnostic[] = [];
  program.tests.forEach((test, i) => {
    const base: readonly (string | number)[] = ['tests', i];
    const found: { expr: string; path: readonly (string | number)[] }[] = [];
    test.setup.forEach((s, k) => {
      exprsInStep(s, [...base, 'setup', k], found);
    });
    test.steps.forEach((s, k) => {
      exprsInStep(s, [...base, 'steps', k], found);
    });
    test.teardown.forEach((s, k) => {
      exprsInStep(s, [...base, 'teardown', k], found);
    });
    test.expect.forEach((e, k) => {
      exprsInExpect(e, [...base, 'expect', k], found);
    });
    for (const { expr, path } of found) {
      const r = parseExpr(expr, file);
      if (!r.ok) {
        const first = r.diagnostics[0];
        const loc = locate(path);
        exprErrors.push(
          diag(
            'TS-E006',
            'error',
            `biểu thức '${expr}': ${first?.message ?? 'lỗi cú pháp'}${first?.line !== undefined ? ` (tại ${String(first.line)}:${String(first.col ?? 1)} trong biểu thức)` : ''}`,
            loc === undefined ? { file } : loc,
            first?.hint ?? TS_CATALOG.get('TS-E006')?.hint,
          ),
        );
      }
    }
  });
  diagnostics.push(...exprErrors);

  // Cảnh báo thời lượng không chia hết stepMs.
  checkDurations(normalized, stepMs, locate, file, diagnostics);

  if (hasErrors(diagnostics)) {
    return { diagnostics: sortDiagnostics(diagnostics) };
  }

  // Gán id kỳ vọng tự sinh `<testId>#<n>`.
  for (const test of program.tests) {
    test.expect.forEach((e, n) => {
      e.id = `${test.id}#${String(n + 1)}`;
    });
  }
  return { program, diagnostics: sortDiagnostics(diagnostics) };
}
