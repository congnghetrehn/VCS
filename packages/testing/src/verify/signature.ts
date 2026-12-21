// Chữ ký nội dung test + nạp test sẵn có — @vcs/testing (M6 §9.2,
// P6.3.3): sha256 JSON canonical của {setup, steps, teardown} loại
// id/title/requirement/tags/provenance (kể cả requirement/ceCell/message
// lồng trong expectation). Hai test cùng chữ ký = trùng nội dung dù
// khác nguồn sinh (motor cũ M.* ↔ template core.motor.*).

import { createHash } from 'node:crypto';
import { parse as parseYaml } from 'yaml';
import { diag, VF_CATALOG, type Diagnostic } from '@vcs/schemas';

import { canonicalJson, type GeneratedTest } from '../ce/generate.js';

/** Phần thân test dùng cho chữ ký/coverage (test sinh hoặc sẵn có). */
export interface TestBody {
  id: string;
  title: string;
  requirement: string[];
  tags: string[];
  setup: unknown[];
  steps: unknown[];
  teardown: unknown[];
  /** Expect cấp test (DSL M3) — gộp vào thân khi tính chữ ký. */
  expect?: unknown[];
  generated?: GeneratedTest['generated'] | { source: string; [k: string]: unknown };
  /** Đường file chứa test (test sẵn có). */
  path?: string;
}

const STRIP_KEYS = new Set(['requirement', 'ceCell', 'message']);

/** Loại khóa không thuộc nội dung kiểm chứng, đệ quy. */
function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strip);
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (STRIP_KEYS.has(k) || v === undefined) continue;
      out[k] = strip(v);
    }
    return out;
  }
  return value;
}

/** Chữ ký sha256 canonical setup+steps+teardown (+expect cấp test). */
export function testSignature(body: {
  setup: unknown[];
  steps: unknown[];
  teardown: unknown[];
  expect?: unknown[];
}): string {
  const canonical = canonicalJson(
    strip({
      setup: body.setup,
      steps: body.steps,
      teardown: body.teardown,
      ...(body.expect !== undefined && body.expect.length > 0
        ? { expect: body.expect }
        : {}),
    }),
  );
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/**
 * Nạp lỏng một file test YAML sẵn có (generated/manual/recorded) thành
 * TestBody[] cho dedupe/coverage. Không dùng loader DSL chặt: file hỏng
 * → diagnostic VF-E010 + 0 test, không đoán nội dung.
 */
export function parseExistingTests(
  text: string,
  path: string,
): { tests: TestBody[]; diagnostics: Diagnostic[] } {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      tests: [],
      diagnostics: [
        diag(
          'VF-E010',
          'error',
          `file test ${path} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file: path },
          VF_CATALOG.get('VF-E010')?.hint,
        ),
      ],
    };
  }
  const rec =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(rec['tests'])
    ? rec['tests']
    : typeof rec['id'] === 'string'
      ? [rec]
      : [];
  const tests: TestBody[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue;
    const t = item as Record<string, unknown>;
    if (typeof t['id'] !== 'string') continue;
    const generated =
      typeof t['generated'] === 'object' && t['generated'] !== null
        ? (t['generated'] as TestBody['generated'])
        : undefined;
    tests.push({
      id: t['id'],
      title: typeof t['title'] === 'string' ? t['title'] : t['id'],
      requirement: asStringArray(t['requirement']),
      tags: asStringArray(t['tags']),
      setup: asArray(t['setup']),
      steps: asArray(t['steps']),
      teardown: asArray(t['teardown']),
      ...(Array.isArray(t['expect']) ? { expect: t['expect'] } : {}),
      ...(generated !== undefined ? { generated } : {}),
      path,
    });
  }
  return { tests, diagnostics: [] };
}

/** GeneratedTest → TestBody (gắn đường file đích). */
export function generatedToBody(test: GeneratedTest, path: string): TestBody {
  return {
    id: test.id,
    title: test.title,
    requirement: [...test.requirement],
    tags: [...(test.tags ?? [])],
    setup: test.setup,
    steps: test.steps,
    teardown: test.teardown,
    generated: test.generated,
    path,
  };
}
