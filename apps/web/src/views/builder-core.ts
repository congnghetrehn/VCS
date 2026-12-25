// Lõi builder phía web — @vcs/web (M6 §9.3, P6.3.4). Web chỉ import
// schemas/expr/hmi (depcheck) nên thao tác document thuần ở đây mirror
// @vcs/testing/src/builder/document.ts; server vẫn là nguồn sự thật
// validate/lưu (loader M3 + resolve). Document = envelope gốc + một
// test; test khác/macros/config opaque giữ nguyên.

import type { BuilderDocumentDto } from '@vcs/schemas';

export type RawRecord = Record<string, unknown>;
export type BuilderSection = 'setup' | 'steps' | 'expect' | 'teardown';
export type BuilderLane = 'action' | 'fault' | 'wait' | 'expect';

export const BUILDER_SECTIONS: readonly BuilderSection[] = [
  'setup',
  'steps',
  'expect',
  'teardown',
];

export const PALETTE_KINDS = [
  'set',
  'pulse',
  'inject',
  'clearFault',
  'source',
  'force',
  'controller',
  'wait',
  'waitUntil',
  'expect',
  'checkpoint',
  'restore',
  'log',
  'run',
] as const;

export const EXPECT_KINDS = ['assert', 'within', 'never', 'stableFor', 'ordered'] as const;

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

export function builderTestOf(doc: BuilderDocumentDto): RawRecord {
  if (doc.form === 'single') {
    return clone(omit(doc.raw, ['suite', 'description', 'tags', 'config', 'macros']));
  }
  const tests = doc.raw['tests'] as unknown[];
  return clone(tests[doc.testIndex] as RawRecord);
}

export function withBuilderTest(
  doc: BuilderDocumentDto,
  test: RawRecord,
): BuilderDocumentDto {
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

export function newBuilderDocument(path: string, id: string): BuilderDocumentDto {
  const base = path.split('/').pop() ?? path;
  const suite = base.replace(/\.test\.ya?ml$/i, '').replace(/\.ya?ml$/i, '') || 'manual';
  return {
    file: path,
    form: 'suite',
    raw: {
      suite,
      tests: [
        {
          id,
          title: id,
          steps: [{ log: '' }],
          teardown: [{ clearFault: 'all' }],
        },
      ],
    },
    testIndex: 0,
  };
}

/** Bản copy sang manual: một test, id mới, provenance generated giữ. */
export function copyToManualDocument(
  doc: BuilderDocumentDto,
  path: string,
  newId: string,
): BuilderDocumentDto {
  const test = builderTestOf(doc);
  test['id'] = newId;
  const base = path.split('/').pop() ?? path;
  const suite = base.replace(/\.test\.ya?ml$/i, '').replace(/\.ya?ml$/i, '') || 'manual';
  return { file: path, form: 'suite', raw: { suite, tests: [test] }, testIndex: 0 };
}

export function sectionItems(doc: BuilderDocumentDto, section: BuilderSection): unknown[] {
  const v = builderTestOf(doc)[section];
  return Array.isArray(v) ? (v as unknown[]).slice() : [];
}

function withSection(
  doc: BuilderDocumentDto,
  section: BuilderSection,
  items: unknown[],
): BuilderDocumentDto {
  const test = builderTestOf(doc);
  if (items.length === 0 && section !== 'steps') {
    return withBuilderTest(doc, omit(test, [section]));
  }
  test[section] = items;
  return withBuilderTest(doc, test);
}

export function addItem(
  doc: BuilderDocumentDto,
  section: BuilderSection,
  index: number,
  item: unknown,
): BuilderDocumentDto {
  const items = sectionItems(doc, section);
  items.splice(Math.max(0, Math.min(index, items.length)), 0, clone(item));
  return withSection(doc, section, items);
}

export function removeItem(
  doc: BuilderDocumentDto,
  section: BuilderSection,
  index: number,
): BuilderDocumentDto {
  const items = sectionItems(doc, section);
  if (index < 0 || index >= items.length) return doc;
  items.splice(index, 1);
  return withSection(doc, section, items);
}

export function duplicateItem(
  doc: BuilderDocumentDto,
  section: BuilderSection,
  index: number,
): BuilderDocumentDto {
  const items = sectionItems(doc, section);
  if (index < 0 || index >= items.length) return doc;
  items.splice(index + 1, 0, clone(items[index]));
  return withSection(doc, section, items);
}

export function updateItem(
  doc: BuilderDocumentDto,
  section: BuilderSection,
  index: number,
  item: unknown,
): BuilderDocumentDto {
  const items = sectionItems(doc, section);
  if (index < 0 || index >= items.length) return doc;
  items[index] = clone(item);
  return withSection(doc, section, items);
}

export function moveItem(
  doc: BuilderDocumentDto,
  from: BuilderSection,
  fromIndex: number,
  to: BuilderSection,
  toIndex: number,
): BuilderDocumentDto {
  const fromItems = sectionItems(doc, from);
  if (fromIndex < 0 || fromIndex >= fromItems.length) return doc;
  const [item] = fromItems.splice(fromIndex, 1);
  if (from === to) {
    fromItems.splice(Math.max(0, Math.min(toIndex, fromItems.length)), 0, item);
    return withSection(doc, from, fromItems);
  }
  const toItems = sectionItems(doc, to);
  toItems.splice(Math.max(0, Math.min(toIndex, toItems.length)), 0, item);
  return withSection(withSection(doc, from, fromItems), to, toItems);
}

export function setTestField(
  doc: BuilderDocumentDto,
  field: string,
  value: unknown,
): BuilderDocumentDto {
  const test = builderTestOf(doc);
  if (value === undefined) return withBuilderTest(doc, omit(test, [field]));
  test[field] = clone(value);
  return withBuilderTest(doc, test);
}

export function stepKindOf(step: unknown): string {
  if (!isRecord(step)) return 'unknown';
  return Object.keys(step)[0] ?? 'unknown';
}

export function laneOf(step: unknown): BuilderLane {
  switch (stepKindOf(step)) {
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

export function expectKindOf(item: unknown): string {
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

export function stepSummaryOf(step: unknown): string {
  if (!isRecord(step)) return scalarText(step);
  const kind = stepKindOf(step);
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
      return v === 'all'
        ? 'all'
        : isRecord(v)
          ? scalarText(v['equipment'] ?? v['id'] ?? '')
          : scalarText(v);
    case 'source':
      return isRecord(v)
        ? `${scalarText(v['equipment'])} = ${scalarText(v['value'] ?? v['spec'])}`
        : scalarText(v);
    case 'unforce':
      return Array.isArray(v) ? v.map(scalarText).join(', ') : scalarText(v);
    case 'controller':
      return isRecord(v)
        ? `${scalarText(v['id'] ?? '')} ${scalarText(v['action'])}`.trim()
        : scalarText(v);
    case 'wait':
      return isRecord(v)
        ? `until ${scalarText(v['until'])} (timeout ${scalarText(v['timeout'])})`
        : scalarText(v);
    case 'expect':
      return Array.isArray(v) ? `${String(v.length)} expect` : scalarText(v);
    case 'run':
      return isRecord(v) ? `macro ${scalarText(v['macro'])}` : scalarText(v);
    default:
      return scalarText(v);
  }
}

export function expectSummaryOf(item: unknown): string {
  if (!isRecord(item)) return scalarText(item);
  switch (expectKindOf(item)) {
    case 'within':
      return `within ${scalarText(item['within'])}: ${scalarText(item['assert'])}`;
    case 'never':
      return `never ${scalarText(item['never'])}`;
    case 'stableFor': {
      const s = item['stableFor'];
      return isRecord(s)
        ? `stableFor ${scalarText(s['duration'])}: ${scalarText(s['assert'])}`
        : 'stableFor';
    }
    case 'ordered': {
      const o = item['ordered'];
      return isRecord(o) && Array.isArray(o['events'])
        ? `ordered: ${o['events'].map(scalarText).join(' → ')}`
        : 'ordered';
    }
    case 'assert':
      return scalarText(item['assert']);
    default:
      return expectKindOf(item);
  }
}

export function defaultItem(kind: string): RawRecord {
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

// --- Literal cho wizard tham số hóa (mirror lõi testing) --------------------

export interface LiteralOccurrence {
  path: string;
  value: boolean | number | string;
  suggestedType: string;
}

const DURATION_KEYS = new Set(['within', 'for', 'duration', 'timeout', 'ms', 'at', 'notBefore']);

export function collectLiterals(
  test: RawRecord,
  equipmentIds: ReadonlySet<string>,
  tagNames: ReadonlySet<string>,
): LiteralOccurrence[] {
  const out: LiteralOccurrence[] = [];
  const suggest = (key: string, value: boolean | number | string): string => {
    if (key === 'equipment' || (typeof value === 'string' && equipmentIds.has(value))) {
      return 'equipment';
    }
    if (key === 'tag' || (typeof value === 'string' && tagNames.has(value))) return 'tag';
    if (DURATION_KEYS.has(key)) return 'duration';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
    return 'string';
  };
  const walk = (value: unknown, path: string, key: string): void => {
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      if (typeof value === 'string' && value === '') return;
      out.push({ path, value, suggestedType: suggest(key, value) });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        walk(item, `${path}[${String(i)}]`, key);
      });
      return;
    }
    if (isRecord(value)) {
      for (const [k, v] of Object.entries(value)) {
        if ((key === 'set' || key === 'force' || key === 'plcWrite') && path.endsWith(`.${key}`)) {
          out.push({ path: `${path}.${k}#key`, value: k, suggestedType: 'tag' });
        }
        walk(v, `${path}.${k}`, k);
      }
    }
  };
  for (const section of BUILDER_SECTIONS) {
    const items = test[section];
    if (Array.isArray(items)) {
      items.forEach((item, i) => {
        walk(item, `${section}[${String(i)}]`, section);
      });
    }
  }
  return out;
}

/** Thiết bị xuất hiện nhiều nhất trong test (gợi ý equipmentId gốc). */
export function dominantEquipment(test: RawRecord): string {
  const counts = new Map<string, number>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (isRecord(value)) {
      for (const [k, v] of Object.entries(value)) {
        if (k === 'equipment' && typeof v === 'string' && v !== '') {
          counts.set(v, (counts.get(v) ?? 0) + 1);
        }
        walk(v);
      }
    }
  };
  walk(test);
  let best = '';
  let bestCount = 0;
  for (const [eq, count] of counts) {
    if (count > bestCount) {
      best = eq;
      bestCount = count;
    }
  }
  return best;
}
