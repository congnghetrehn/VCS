// Lõi builder thuần — @vcs/testing (M6 §9.3, P6.3.4 Q1=A).
// BuilderDocument = envelope YAML gốc (suite/config/macros/test khác giữ
// opaque) + một test đang sửa. Serialize tất định từ document (mất
// comment — VF-W005 + diff trước lưu, không im lặng). Bước `run` macro là
// thẻ mờ opaque: giữ nguyên, sửa qua tab YAML. Validate = loader DSL M3
// (TS-*) + resolve tham chiếu tag/role/equipment/fault (chỉ cảnh báo
// resolve, loader mới chặn lưu/chạy draft).

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  TS_CATALOG,
  VF_CATALOG,
  diag,
  hasErrors,
  type Diagnostic,
} from '@vcs/schemas';
import { parseExpr, type ExprNode } from '@vcs/expr';
import { loadTestFile } from '../dsl/load.js';

export type RawRecord = Record<string, unknown>;
export type BuilderSection = 'setup' | 'steps' | 'expect' | 'teardown';
export type BuilderLane = 'action' | 'fault' | 'wait' | 'expect';

export const BUILDER_SECTIONS: readonly BuilderSection[] = [
  'setup',
  'steps',
  'expect',
  'teardown',
];

export interface BuilderDocument {
  /** Đường dẫn tương đối gốc dự án, vd tests/manual/a.test.yaml. */
  file: string;
  form: 'suite' | 'single';
  /** Envelope gốc đã parse (toàn bộ file). */
  raw: RawRecord;
  /** Chỉ số test trong raw.tests (form suite); -1 ở form single. */
  testIndex: number;
}

export interface ParseBuilderResult {
  document?: BuilderDocument;
  /** Id mọi test trong file (để chọn/mở). */
  testIds: string[];
  diagnostics: Diagnostic[];
}

function isRecord(v: unknown): v is RawRecord {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

function omit(record: RawRecord, keys: readonly string[]): RawRecord {
  const out: RawRecord = {};
  for (const [k, v] of Object.entries(record)) {
    if (!keys.includes(k)) out[k] = v;
  }
  return out;
}

function vfDiag(
  code: string,
  severity: 'error' | 'warning',
  message: string,
  file?: string,
): Diagnostic {
  return diag(
    code,
    severity,
    message,
    file !== undefined ? { file } : undefined,
    VF_CATALOG.get(code)?.hint,
  );
}

/**
 * Parse file test thành BuilderDocument cho một test (mặc định test đầu).
 * YAML lỗi / không phải file test → diagnostic vị trí, không document
 * (UI giữ timeline cuối — Q: YAML lỗi không phá trạng thái đang soạn).
 */
export function parseBuilderDocument(
  text: string,
  file: string,
  testId?: string,
): ParseBuilderResult {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    const e = err as { message?: string; linePos?: { line: number; col: number }[] };
    const pos = e.linePos?.[0];
    return {
      testIds: [],
      diagnostics: [
        diag(
          'TS-E006',
          'error',
          `YAML không parse được: ${e.message ?? String(err)}`,
          { file, line: pos?.line ?? 1, col: pos?.col ?? 1 },
          TS_CATALOG.get('TS-E006')?.hint,
        ),
      ],
    };
  }
  if (!isRecord(raw)) {
    return {
      testIds: [],
      diagnostics: [
        diag('TS-E006', 'error', 'file test phải là một mapping YAML ở gốc', { file, line: 1, col: 1 }, TS_CATALOG.get('TS-E006')?.hint),
      ],
    };
  }
  const tests = raw['tests'];
  if (Array.isArray(tests)) {
    const testIds = tests
      .filter(isRecord)
      .map((t) => (typeof t['id'] === 'string' ? t['id'] : ''))
      .filter((id) => id !== '');
    const idx =
      testId === undefined
        ? 0
        : tests.findIndex((t) => isRecord(t) && t['id'] === testId);
    if (idx < 0 || !isRecord(tests[idx])) {
      return {
        testIds,
        diagnostics: [
          vfDiag(
            'VF-E012',
            'error',
            testId === undefined
              ? `file '${file}' không có test nào để mở trong builder`
              : `không tìm thấy test '${testId}' trong '${file}'`,
            file,
          ),
        ],
      };
    }
    return {
      document: { file, form: 'suite', raw: clone(raw), testIndex: idx },
      testIds,
      diagnostics: [],
    };
  }
  if (typeof raw['id'] === 'string') {
    if (testId !== undefined && raw['id'] !== testId) {
      return {
        testIds: [raw['id']],
        diagnostics: [
          vfDiag('VF-E012', 'error', `không tìm thấy test '${testId}' trong '${file}'`, file),
        ],
      };
    }
    return {
      document: { file, form: 'single', raw: clone(raw), testIndex: -1 },
      testIds: [raw['id']],
      diagnostics: [],
    };
  }
  return {
    testIds: [],
    diagnostics: [
      diag(
        'TS-E006',
        'error',
        "file test phải có 'tests' (dạng suite) hoặc 'id' (dạng một test ở gốc)",
        { file, line: 1, col: 1 },
        TS_CATALOG.get('TS-E006')?.hint,
      ),
    ],
  };
}

/** Document mới cho test thủ công chưa có file (suite theo tên file). */
export function createBuilderDocument(file: string, test: RawRecord): BuilderDocument {
  const base = file.split('/').pop() ?? file;
  const suite = base.replace(/\.test\.ya?ml$/i, '').replace(/\.ya?ml$/i, '') || 'manual';
  return {
    file,
    form: 'suite',
    raw: { suite, tests: [clone(test)] },
    testIndex: 0,
  };
}

/** Test đang sửa (bản sao — sửa qua withBuilderTest/thao tác thuần). */
export function builderTest(doc: BuilderDocument): RawRecord {
  if (doc.form === 'single') {
    return clone(omit(doc.raw, ['suite', 'description', 'tags', 'config', 'macros']));
  }
  const tests = doc.raw['tests'] as unknown[];
  return clone(tests[doc.testIndex] as RawRecord);
}

/** Document mới với test đã thay; envelope/test khác giữ nguyên. */
export function withBuilderTest(doc: BuilderDocument, test: RawRecord): BuilderDocument {
  const raw = clone(doc.raw);
  if (doc.form === 'single') {
    const envelope: RawRecord = {};
    for (const k of ['suite', 'description', 'tags', 'config', 'macros']) {
      if (raw[k] !== undefined) envelope[k] = raw[k];
    }
    return { ...doc, raw: { ...envelope, ...clone(test) } };
  }
  const tests = [...(raw['tests'] as unknown[])];
  tests[doc.testIndex] = clone(test);
  raw['tests'] = tests;
  return { ...doc, raw };
}

export function builderTestId(doc: BuilderDocument): string {
  const id = builderTest(doc)['id'];
  return typeof id === 'string' ? id : '';
}

/** Serialize tất định: thứ tự khóa theo nạp, lineWidth 0, LF cuối file. */
export function serializeBuilderDocument(doc: BuilderDocument): string {
  return stringifyYaml(doc.raw, { lineWidth: 0 });
}

/** File gốc có comment YAML không (serialize sẽ mất — VF-W005). */
export function hasYamlComments(text: string): boolean {
  return text.split('\n').some((line) => /(^|\s)#/.test(line) && !line.includes('"#'));
}

export interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
}

/** Diff dòng LCS (trần 4000 dòng mỗi phía; vượt thì cắt + ghi chú). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const CAP = 4000;
  if (a.length > CAP || b.length > CAP) {
    return [
      { kind: 'del', text: `… diff quá dài (${String(a.length)} → ${String(b.length)} dòng), xem YAML trực tiếp` },
    ];
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      (dp[i] as number[])[j] =
        a[i] === b[j]
          ? (dp[i + 1]?.[j + 1] ?? 0) + 1
          : Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] as string });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      out.push({ kind: 'del', text: a[i] as string });
      i += 1;
    } else {
      out.push({ kind: 'add', text: b[j] as string });
      j += 1;
    }
  }
  while (i < a.length) out.push({ kind: 'del', text: a[i++] as string });
  while (j < b.length) out.push({ kind: 'add', text: b[j++] as string });
  return out;
}

// --- Bước/kỳ vọng: loại, lane, tóm tắt -------------------------------------

export const STEP_KINDS = [
  'set',
  'pulse',
  'inject',
  'clearFault',
  'source',
  'force',
  'plcWrite',
  'unforce',
  'controller',
  'wait',
  'expect',
  'checkpoint',
  'restore',
  'log',
  'run',
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export function stepKind(step: unknown): string {
  if (!isRecord(step)) return 'unknown';
  const keys = Object.keys(step);
  return keys[0] ?? 'unknown';
}

export function stepLane(step: unknown): BuilderLane {
  switch (stepKind(step)) {
    case 'inject':
    case 'clearFault':
    case 'source':
      return 'fault';
    case 'wait':
      return 'wait';
    case 'expect':
      return 'expect';
    default:
      return 'action';
  }
}

export function expectKind(item: unknown): string {
  if (!isRecord(item)) return 'unknown';
  if ('within' in item) return 'within';
  if ('stableFor' in item) return 'stableFor';
  if ('never' in item) return 'never';
  if ('ordered' in item) return 'ordered';
  if ('assert' in item) return 'assert';
  return 'unknown';
}

function scalarText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v === undefined || v === null) return '';
  return JSON.stringify(v);
}

/** Tóm tắt một dòng cho thẻ timeline (không dịch — dữ liệu test). */
export function stepSummary(step: unknown): string {
  if (!isRecord(step)) return scalarText(step);
  const kind = stepKind(step);
  const v = step[kind];
  switch (kind) {
    case 'set':
    case 'force':
    case 'plcWrite':
      return isRecord(v)
        ? Object.entries(v).map(([k, val]) => `${k}=${scalarText(val)}`).join(', ')
        : scalarText(v);
    case 'pulse':
      return isRecord(v) ? `${scalarText(v['tag'])} ${scalarText(v['ms'])}ms` : scalarText(v);
    case 'inject':
      return isRecord(v)
        ? `${scalarText(v['equipment'])} ${scalarText(v['fault'] ?? v['preset'] ?? v['signal'] ?? '')}`.trim()
        : scalarText(v);
    case 'clearFault':
      return v === 'all' ? 'all' : isRecord(v) ? scalarText(v['equipment'] ?? v['id'] ?? '') : scalarText(v);
    case 'source':
      return isRecord(v) ? `${scalarText(v['equipment'])} = ${scalarText(v['value'] ?? v['spec'])}` : scalarText(v);
    case 'unforce':
      return Array.isArray(v) ? v.map(scalarText).join(', ') : scalarText(v);
    case 'controller':
      return isRecord(v) ? `${scalarText(v['id'] ?? '')} ${scalarText(v['action'])}`.trim() : scalarText(v);
    case 'wait':
      return isRecord(v) ? `until ${scalarText(v['until'])} (timeout ${scalarText(v['timeout'])})` : scalarText(v);
    case 'expect':
      return Array.isArray(v) ? `${String(v.length)} kỳ vọng` : scalarText(v);
    case 'run':
      return isRecord(v) ? `macro ${scalarText(v['macro'])}` : scalarText(v);
    default:
      return scalarText(v);
  }
}

export function expectSummary(item: unknown): string {
  if (!isRecord(item)) return scalarText(item);
  const kind = expectKind(item);
  switch (kind) {
    case 'within':
      return `within ${scalarText(item['within'])}: ${scalarText(item['assert'])}`;
    case 'never':
      return `never ${scalarText(item['never'])}`;
    case 'stableFor': {
      const s = item['stableFor'];
      return isRecord(s) ? `stableFor ${scalarText(s['duration'])}: ${scalarText(s['assert'])}` : kind;
    }
    case 'ordered': {
      const o = item['ordered'];
      return isRecord(o) && Array.isArray(o['events'])
        ? `ordered: ${o['events'].map(scalarText).join(' → ')}`
        : kind;
    }
    case 'assert':
      return scalarText(item['assert']);
    default:
      return kind;
  }
}

// --- Thao tác thuần trên document -------------------------------------------

function sectionItems(test: RawRecord, section: BuilderSection): unknown[] {
  const v = test[section];
  return Array.isArray(v) ? (v as unknown[]).slice() : [];
}

function withSection(
  doc: BuilderDocument,
  section: BuilderSection,
  items: unknown[],
): BuilderDocument {
  const test = builderTest(doc);
  if (items.length === 0 && section !== 'steps') {
    return withBuilderTest(doc, omit(test, [section]));
  }
  test[section] = items;
  return withBuilderTest(doc, test);
}

export function builderSectionItems(doc: BuilderDocument, section: BuilderSection): unknown[] {
  return sectionItems(builderTest(doc), section);
}

export function addBuilderItem(
  doc: BuilderDocument,
  section: BuilderSection,
  index: number,
  item: unknown,
): BuilderDocument {
  const items = sectionItems(builderTest(doc), section);
  const at = Math.max(0, Math.min(index, items.length));
  items.splice(at, 0, clone(item));
  return withSection(doc, section, items);
}

export function removeBuilderItem(
  doc: BuilderDocument,
  section: BuilderSection,
  index: number,
): BuilderDocument {
  const items = sectionItems(builderTest(doc), section);
  if (index < 0 || index >= items.length) return doc;
  items.splice(index, 1);
  return withSection(doc, section, items);
}

export function duplicateBuilderItem(
  doc: BuilderDocument,
  section: BuilderSection,
  index: number,
): BuilderDocument {
  const items = sectionItems(builderTest(doc), section);
  if (index < 0 || index >= items.length) return doc;
  items.splice(index + 1, 0, clone(items[index]));
  return withSection(doc, section, items);
}

export function updateBuilderItem(
  doc: BuilderDocument,
  section: BuilderSection,
  index: number,
  item: unknown,
): BuilderDocument {
  const items = sectionItems(builderTest(doc), section);
  if (index < 0 || index >= items.length) return doc;
  items[index] = clone(item);
  return withSection(doc, section, items);
}

/** Di chuyển trong/giữa section (expect gốc không nhận bước và ngược lại
 * do caller/UI chặn; lõi chỉ di chuyển dữ liệu). */
export function moveBuilderItem(
  doc: BuilderDocument,
  from: BuilderSection,
  fromIndex: number,
  to: BuilderSection,
  toIndex: number,
): BuilderDocument {
  const test = builderTest(doc);
  const fromItems = sectionItems(test, from);
  if (fromIndex < 0 || fromIndex >= fromItems.length) return doc;
  const [item] = fromItems.splice(fromIndex, 1);
  if (from === to) {
    const at = Math.max(0, Math.min(toIndex, fromItems.length));
    fromItems.splice(at, 0, item);
    return withSection(doc, from, fromItems);
  }
  const toItems = sectionItems(test, to);
  const at = Math.max(0, Math.min(toIndex, toItems.length));
  toItems.splice(at, 0, item);
  const mid = withSection(doc, from, fromItems);
  return withSection(mid, to, toItems);
}

export function setBuilderTestField(
  doc: BuilderDocument,
  field: string,
  value: unknown,
): BuilderDocument {
  const test = builderTest(doc);
  if (value === undefined) {
    return withBuilderTest(doc, omit(test, [field]));
  }
  test[field] = clone(value);
  return withBuilderTest(doc, test);
}

/** Mẫu bước/kỳ vọng mặc định cho palette. */
export function defaultBuilderItem(kind: string): RawRecord {
  switch (kind) {
    case 'set':
      return { set: {} };
    case 'pulse':
      return { pulse: { tag: '', ms: 200 } };
    case 'inject':
      return { inject: { equipment: '', fault: '' } };
    case 'clearFault':
      return { clearFault: 'all' };
    case 'source':
      return { source: { equipment: '', value: true } };
    case 'force':
      return { force: {} };
    case 'plcWrite':
      return { plcWrite: {} };
    case 'unforce':
      return { unforce: [] };
    case 'controller':
      return { controller: { action: 'start' } };
    case 'wait':
      return { wait: 1000 };
    case 'waitUntil':
      return { wait: { until: '', timeout: 5000 } };
    case 'expect':
      return { expect: [{ assert: '' }] };
    case 'checkpoint':
      return { checkpoint: 'cp1' };
    case 'restore':
      return { restore: 'cp1' };
    case 'log':
      return { log: '' };
    case 'run':
      return { run: { macro: 'std.pressStart', args: { eq: '' } } };
    case 'assert':
      return { assert: '' };
    case 'within':
      return { within: 2000, assert: '' };
    case 'never':
      return { never: '', for: 2000 };
    case 'stableFor':
      return { stableFor: { assert: '', duration: 1000 } };
    case 'ordered':
      return { ordered: { events: [], within: 5000 } };
    default:
      return { log: '' };
  }
}

// --- Validate: loader M3 + resolve tham chiếu --------------------------------

export interface BuilderEquipmentRef {
  model: string;
  roles: ReadonlySet<string>;
  faults: ReadonlySet<string>;
  presets: ReadonlySet<string>;
}

export interface BuilderRefContext {
  tags: ReadonlySet<string>;
  equipment: ReadonlyMap<string, BuilderEquipmentRef>;
  /** Thiết bị có bindings (tests/bindings.yaml) — macro chuẩn cần. */
  bindingsEquipment?: ReadonlySet<string>;
  stepMs?: number;
}

export interface BuilderRefs {
  tags: Set<string>;
  equipment: Set<string>;
  roles: { equipment: string; role: string }[];
  faults: { equipment: string; fault: string }[];
  macros: { macro: string; equipment?: string }[];
}

function exprRefs(expr: string, refs: BuilderRefs): void {
  const parsed = parseExpr(expr, '<builder>');
  if (!parsed.ok) return;
  const walk = (node: ExprNode): void => {
    switch (node.kind) {
      case 'tag':
        refs.tags.add(node.name);
        break;
      case 'quoted':
        // Chuỗi nháy kép không trùng tag đã biết là string literal (P3.1)
        // — resolve ở validate khi biết danh sách tag.
        refs.tags.add(node.value);
        break;
      case 'role':
        refs.equipment.add(node.equip);
        refs.roles.push({ equipment: node.equip, role: node.role });
        break;
      case 'obs':
        refs.equipment.add(node.equip);
        break;
      case 'call':
        node.args.forEach(walk);
        break;
      case 'unary':
        walk(node.arg);
        break;
      case 'binary':
        walk(node.left);
        walk(node.right);
        break;
      default:
        break;
    }
  };
  walk(parsed.ast);
}

function expectRefs(item: unknown, refs: BuilderRefs): void {
  if (!isRecord(item)) return;
  for (const key of ['assert', 'never', 'until']) {
    if (typeof item[key] === 'string') exprRefs(item[key], refs);
  }
  const stable = item['stableFor'];
  if (isRecord(stable) && typeof stable['assert'] === 'string') {
    exprRefs(stable['assert'], refs);
  }
  const ordered = item['ordered'];
  if (isRecord(ordered) && Array.isArray(ordered['events'])) {
    for (const e of ordered['events']) {
      if (typeof e === 'string') exprRefs(e, refs);
    }
  }
}

function stepRefs(step: unknown, refs: BuilderRefs): void {
  if (!isRecord(step)) return;
  const kind = stepKind(step);
  const v = step[kind];
  switch (kind) {
    case 'set':
    case 'force':
    case 'plcWrite':
      if (isRecord(v)) for (const tag of Object.keys(v)) refs.tags.add(tag);
      break;
    case 'pulse':
      if (isRecord(v) && typeof v['tag'] === 'string' && v['tag'] !== '') refs.tags.add(v['tag']);
      break;
    case 'unforce':
      if (Array.isArray(v)) {
        for (const tag of v) if (typeof tag === 'string') refs.tags.add(tag);
      }
      break;
    case 'inject':
      if (isRecord(v)) {
        if (typeof v['equipment'] === 'string' && v['equipment'] !== '') {
          refs.equipment.add(v['equipment']);
          if (typeof v['fault'] === 'string' && v['fault'] !== '') {
            refs.faults.push({ equipment: v['equipment'], fault: v['fault'] });
          }
        }
      }
      break;
    case 'clearFault':
      if (isRecord(v) && typeof v['equipment'] === 'string' && v['equipment'] !== '') {
        refs.equipment.add(v['equipment']);
      }
      break;
    case 'source':
      if (isRecord(v) && typeof v['equipment'] === 'string' && v['equipment'] !== '') {
        refs.equipment.add(v['equipment']);
      }
      break;
    case 'wait':
      if (isRecord(v) && typeof v['until'] === 'string') exprRefs(v['until'], refs);
      break;
    case 'expect':
      if (Array.isArray(v)) for (const item of v) expectRefs(item, refs);
      break;
    case 'run':
      if (isRecord(v) && typeof v['macro'] === 'string') {
        const args = isRecord(v['args']) ? v['args'] : {};
        const eq = typeof args['eq'] === 'string' ? args['eq'] : undefined;
        refs.macros.push({ macro: v['macro'], ...(eq !== undefined ? { equipment: eq } : {}) });
        if (eq !== undefined && eq !== '') refs.equipment.add(eq);
      }
      break;
    default:
      break;
  }
}

/** Thu thập tham chiếu của test đang sửa (tag/equipment/role/fault/macro). */
export function collectBuilderRefs(test: RawRecord): BuilderRefs {
  const refs: BuilderRefs = {
    tags: new Set(),
    equipment: new Set(),
    roles: [],
    faults: [],
    macros: [],
  };
  for (const section of ['setup', 'steps', 'teardown'] as const) {
    const items = test[section];
    if (Array.isArray(items)) for (const step of items) stepRefs(step, refs);
  }
  const expect = test['expect'];
  if (Array.isArray(expect)) for (const item of expect) expectRefs(item, refs);
  return refs;
}

/**
 * Validate document: loader DSL M3 trên YAML serialize (TS-*, chặn) +
 * resolve tham chiếu (cảnh báo — test nháp được phép tham chiếu chưa
 * gán, nhưng lộ rõ) + only:true VF-W005.
 */
export function validateBuilderDocument(
  doc: BuilderDocument,
  ctx?: BuilderRefContext,
): Diagnostic[] {
  const yaml = serializeBuilderDocument(doc);
  const loaded = loadTestFile(yaml, doc.file, {
    ...(ctx?.stepMs !== undefined ? { stepMs: ctx.stepMs } : {}),
  });
  const diagnostics: Diagnostic[] = [...loaded.diagnostics];
  const test = builderTest(doc);
  if (test['only'] === true) {
    diagnostics.push(
      vfDiag(
        'VF-W005',
        'warning',
        `test '${builderTestId(doc)}' có only: true — chỉ chạy cục bộ, CI báo TS-E004`,
        doc.file,
      ),
    );
  }
  if (ctx !== undefined) {
    const refs = collectBuilderRefs(test);
    for (const tag of [...refs.tags].sort()) {
      if (!ctx.tags.has(tag)) {
        diagnostics.push(
          diag(
            'TS-E001',
            'warning',
            `tag '${tag}' không tồn tại trong dự án (resolve builder)`,
            { file: doc.file },
            TS_CATALOG.get('TS-E001')?.hint,
          ),
        );
      }
    }
    for (const eq of [...refs.equipment].sort()) {
      if (!ctx.equipment.has(eq)) {
        diagnostics.push(
          diag(
            'TS-E001',
            'warning',
            `thiết bị '${eq}' không tồn tại trong dự án (resolve builder)`,
            { file: doc.file },
            TS_CATALOG.get('TS-E001')?.hint,
          ),
        );
      }
    }
    for (const { equipment, role } of refs.roles) {
      const info = ctx.equipment.get(equipment);
      if (info !== undefined && !info.roles.has(role)) {
        diagnostics.push(
          diag(
            'TS-E002',
            'warning',
            `role '${role}' chưa gán cho thiết bị '${equipment}' (model ${info.model})`,
            { file: doc.file },
            TS_CATALOG.get('TS-E002')?.hint,
          ),
        );
      }
    }
    for (const { equipment, fault } of refs.faults) {
      const info = ctx.equipment.get(equipment);
      if (info !== undefined && info.faults.size > 0 && !info.faults.has(fault)) {
        diagnostics.push(
          vfDiag(
            'VF-E012',
            'warning',
            `fault '${fault}' không thuộc catalog model ${info.model} của thiết bị '${equipment}'`,
            doc.file,
          ),
        );
      }
    }
    if (ctx.bindingsEquipment !== undefined) {
      for (const m of refs.macros) {
        if (
          m.macro.startsWith('std.') &&
          m.equipment !== undefined &&
          m.equipment !== '' &&
          ctx.equipment.has(m.equipment) &&
          !ctx.bindingsEquipment.has(m.equipment)
        ) {
          diagnostics.push(
            diag(
              'TS-E030',
              'warning',
              `macro '${m.macro}' cho thiết bị '${m.equipment}' chưa có bindings trong tests/bindings.yaml`,
              { file: doc.file },
              TS_CATALOG.get('TS-E030')?.hint,
            ),
          );
        }
      }
    }
  }
  return diagnostics;
}

export function builderHasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return hasErrors([...diagnostics]);
}
