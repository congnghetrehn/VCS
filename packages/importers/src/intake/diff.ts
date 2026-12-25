// Diff tư vấn snapshot-vs-snapshot — @vcs/importers (M6.8, P6.8.3
// docs/plans/P6.8.3.md Q1/Q3=A). Hàm thuần trên snapshot viewer P6.8.2
// (cùng đường đọc rung): program/routine/rung/tag/interface/protected/
// xref, chuẩn hóa tên quoted, added/removed/changed/unknown-protected,
// nhãn evidence-grade tư vấn. Protected/opaque không kết luận bằng nhau;
// nhãn không phải bằng chứng/kết luận FAT (exporter Openness chuẩn FAT).
// Diff thật `_mod.zap21` CHƯA CHẠY (X-013/OQ-621) — fixture tổng hợp chỉ
// mô phỏng ngữ nghĩa phía VCS.

import type { Diagnostic } from '@vcs/schemas';
import {
  intakeDiag,
  type IntakeCounts,
  type IntakeRoutine,
  type IntakeTag,
  type IntakeViewerSnapshot,
} from './model.js';

export type IntakeDiffState = 'added' | 'removed' | 'changed' | 'unknown-protected';
export type IntakeDiffKind = 'logic' | 'documentation' | 'unknown';
export type IntakeDiffCategory =
  | 'controller'
  | 'program'
  | 'routine'
  | 'rung'
  | 'tag'
  | 'interface'
  | 'data-type'
  | 'add-on'
  | 'task'
  | 'module'
  | 'protected'
  | 'xref'
  | 'diagnostics';

export interface IntakeDiffField {
  field: string;
  kind: IntakeDiffKind;
  left?: string;
  right?: string;
}

export interface IntakeDiffItem {
  category: IntakeDiffCategory;
  state: IntakeDiffState;
  kind: IntakeDiffKind;
  /** Khóa chuẩn hóa (tên quoted đã bỏ ngoặc, không phân biệt hoa-thường). */
  key: string;
  leftName?: string;
  rightName?: string;
  detail: string;
  fields: IntakeDiffField[];
}

export interface IntakeDiffSide {
  fileName: string;
  fileSha256: string;
  fingerprint: string;
  rungVersion?: string;
  modelVersion: number;
  counts: IntakeCounts;
  diagnostics: Diagnostic[];
  protectedBlocks: Array<{ program: string; routine: string; kind: string; number?: string }>;
  opaqueByReason: Record<string, number>;
  sourceFormat: string;
  exportKind: string;
}

export interface IntakeDiff {
  schemaVersion: 1;
  left: IntakeDiffSide;
  right: IntakeDiffSide;
  fingerprintEqual: boolean;
  conclusion: 'no-change-in-readable-model' | 'changes-found' | 'unknown-protected-present';
  label: {
    grade: 'evidence-grade-advisory' | 'advisory-insufficient-coverage';
    /** Lý do chặn nhãn từng mục; rỗng khi đạt evidence-grade tư vấn. */
    reasons: string[];
  };
  summary: {
    added: number;
    removed: number;
    changed: number;
    unknownProtected: number;
    logic: number;
    documentation: number;
    byCategory: Partial<Record<IntakeDiffCategory, number>>;
  };
  items: IntakeDiffItem[];
  diagnostics: Diagnostic[];
  limitations: string[];
}

export type IntakeDiffResult =
  | { ok: true; diff: IntakeDiff }
  | { ok: false; diagnostics: Diagnostic[] };

/**
 * Chuẩn hóa tên quoted: `"Motor 1"` ≡ `Motor 1`, `"Motor_Run"` ≡
 * `Motor_Run` (false diff ngoặc kép SCL đã biết, OQ-620). Giữ nguyên
 * khoảng trắng/ký tự trong tên; khóa so sánh thêm NFC + thường hóa.
 */
export function normalizeQuotedName(name: string): string {
  let out = name.trim();
  while (out.length >= 2 && out.startsWith('"') && out.endsWith('"')) {
    out = out.slice(1, -1).replace(/""/g, '"').trim();
  }
  return out.normalize('NFC');
}

function nameKey(name: string): string {
  return normalizeQuotedName(name).toLowerCase();
}

/** Operand/dòng text: bỏ ngoặc kép quanh tên, giữ hằng số nguyên văn. */
export function normalizeOperandText(text: string): string {
  return text
    .replace(/"([^"]+)"/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return value === undefined ? 'null' : JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

function short(value: unknown): string {
  const text = typeof value === 'string' ? value : canonical(value);
  return text.length > 240 ? `${text.slice(0, 237)}…` : text;
}

/** Excerpt quanh điểm khác đầu tiên — hằng số đổi nằm sâu trong rung
 * ladder vẫn hiện trong báo cáo thay vì bị cắt ở đầu chuỗi canonical. */
function excerptPair(left: unknown, right: unknown): { left?: string; right?: string } {
  const l = left === undefined ? undefined : typeof left === 'string' ? left : canonical(left);
  const r = right === undefined ? undefined : typeof right === 'string' ? right : canonical(right);
  if (l === undefined || r === undefined || (l.length <= 240 && r.length <= 240)) {
    return {
      ...(l !== undefined ? { left: short(l) } : {}),
      ...(r !== undefined ? { right: short(r) } : {}),
    };
  }
  let i = 0;
  while (i < Math.min(l.length, r.length) && l[i] === r[i]) i += 1;
  const from = Math.max(0, i - 80);
  const slice = (text: string): string =>
    `${from > 0 ? '…' : ''}${text.slice(from, from + 240)}${from + 240 < text.length ? '…' : ''}`;
  return { left: slice(l), right: slice(r) };
}

interface Entity {
  category: IntakeDiffCategory;
  key: string;
  name: string;
  payload: Record<string, unknown>;
  docFields: ReadonlySet<string>;
}

const DOC = new Set(['description', 'comment', 'title', 'folder']);
const NO_DOC: ReadonlySet<string> = new Set();

function tagPayload(tag: IntakeTag): Record<string, unknown> {
  return {
    name: nameKey(tag.name),
    dataType: tag.dataType,
    dimensions: tag.dimensions,
    description: tag.description,
    usage: tag.usage,
    kind: tag.kind,
    aliasFor: tag.aliasFor === undefined ? undefined : nameKey(tag.aliasFor),
    address: tag.address,
    constant: tag.constant,
    initialValue: tag.initialValue,
    safety: tag.safety,
    externalAccess: tag.externalAccess,
    members: tag.members.map(tagPayload),
    config: tag.config,
  };
}

const INTERFACE_USAGES = new Set(['input', 'output', 'in_out', 'static', 'temp']);

function routineProtected(routine: IntakeRoutine): boolean {
  if (routine.body.kind === 'opaque') return routine.body.protected;
  if (routine.body.kind === 'rungs') {
    return routine.body.rungs.some(
      (r) => r.content.kind === 'opaque' && r.content.protected,
    );
  }
  return false;
}

function isCommentLine(line: string): boolean {
  const t = line.trim();
  // '*' đầu dòng là tiếp nối phép nhân SCL, không phải comment — phân loại
  // bảo thủ là logic (thà thừa logic còn hơn giấu thay đổi logic thành tài liệu).
  return t.startsWith('//') || t.startsWith('(*') || t === '';
}

/** Dòng text chuẩn hóa; phân loại logic/tài liệu theo dòng khác nhau. */
function textPayload(lines: string[]): { lines: string[] } {
  return { lines: lines.map(normalizeOperandText) };
}

function collectEntities(snapshot: IntakeViewerSnapshot): Entity[] {
  const out: Entity[] = [];
  const push = (
    category: IntakeDiffCategory,
    key: string,
    name: string,
    payload: Record<string, unknown>,
    docFields: ReadonlySet<string> = DOC,
  ): void => {
    out.push({ category, key, name, payload, docFields });
  };

  push('controller', 'controller', snapshot.controller.name, {
    name: nameKey(snapshot.controller.name),
    description: snapshot.controller.description,
    processor: snapshot.controller.processor,
    revision: snapshot.controller.revision,
  });

  const pushTag = (tag: IntakeTag, ownerKey: string): void => {
    const isInterface =
      (tag.scope === 'program' && INTERFACE_USAGES.has(tag.usage)) ||
      (tag.scope === 'add-on' && INTERFACE_USAGES.has(tag.usage));
    push(
      isInterface ? 'interface' : 'tag',
      `${tag.scope}:${ownerKey}:${nameKey(tag.name)}`,
      tag.owner === undefined ? tag.name : `${tag.owner}.${tag.name}`,
      tagPayload(tag),
    );
  };
  for (const tag of snapshot.controllerTags) pushTag(tag, '');

  const pushRoutine = (owner: string, routine: IntakeRoutine): void => {
    const ownerKey = nameKey(owner);
    const routineKey = `${ownerKey}/${nameKey(routine.name)}`;
    const body = routine.body;
    push('routine', routineKey, `${owner}.${routine.name}`, {
      name: nameKey(routine.name),
      kind: routine.kind,
      language: routine.language,
      sourceLanguage: routine.sourceLanguage,
      safety: routine.safety,
      description: routine.description,
      pendingEdits: routine.pendingEdits,
      folder: routine.folder,
      bodyKind: body.kind,
      ...(body.kind === 'text' ? { text: textPayload(body.lines) } : {}),
      ...(body.kind === 'opaque' && !body.protected
        ? { opaqueKind: body.opaqueKind, reason: body.reason, text: body.text }
        : {}),
    });
    if (body.kind === 'rungs') {
      for (const rung of body.rungs) {
        if (rung.content.kind === 'opaque' && rung.content.protected) continue;
        push(
          'rung',
          `${routineKey}#${String(rung.number)}`,
          `${owner}.${routine.name} rung ${String(rung.number)}`,
          {
            number: rung.number,
            label: rung.label === undefined ? undefined : nameKey(rung.label),
            title: rung.title,
            comment: rung.comment,
            content:
              rung.content.kind === 'ladder'
                ? { kind: 'ladder', node: normalizeNode(rung.content.node) }
                : rung.content.kind === 'text'
                  ? {
                      kind: 'text',
                      language: rung.content.language,
                      lines: rung.content.lines.map(normalizeOperandText),
                    }
                  : {
                      kind: 'opaque',
                      opaqueKind: rung.content.opaqueKind,
                      reason: rung.content.reason,
                      text: rung.content.text,
                    },
          },
        );
      }
    }
  };

  for (const program of snapshot.programs) {
    push('program', nameKey(program.name), program.name, {
      name: nameKey(program.name),
      kind: program.kind,
      description: program.description,
      folder: program.folder,
      safety: program.safety,
      disabled: program.disabled,
      mainRoutine:
        program.mainRoutine === undefined ? undefined : nameKey(program.mainRoutine),
      faultRoutine:
        program.faultRoutine === undefined
          ? undefined
          : nameKey(program.faultRoutine),
      children: program.children.map(nameKey),
      number: program.number,
      declaration: program.declaration,
      config: program.config,
    });
    for (const tag of program.tags) pushTag(tag, nameKey(program.name));
    for (const routine of program.routines) pushRoutine(program.name, routine);
  }
  for (const dt of snapshot.dataTypes) {
    push('data-type', nameKey(dt.name), dt.name, {
      name: nameKey(dt.name),
      kind: dt.kind,
      description: dt.description,
      baseType: dt.baseType,
      safety: dt.safety,
      declaration: dt.declaration,
      members: dt.members.map(tagPayload),
    });
  }
  for (const addOn of snapshot.addOns) {
    push('add-on', nameKey(addOn.name), addOn.name, {
      name: nameKey(addOn.name),
      description: addOn.description,
      revision: addOn.revision,
      vendor: addOn.vendor,
      safety: addOn.safety,
      protected: addOn.protected,
    });
    for (const tag of [...addOn.parameters, ...addOn.localTags]) {
      pushTag(tag, nameKey(addOn.name));
    }
    for (const routine of addOn.routines) pushRoutine(addOn.name, routine);
  }
  for (const task of snapshot.tasks) {
    push('task', nameKey(task.name), task.name, {
      name: nameKey(task.name),
      description: task.description,
      kind: task.kind,
      rate: task.rate,
      priority: task.priority,
      safety: task.safety,
      inhibited: task.inhibited,
      programs: task.programs.map(nameKey),
    }, DOC);
  }
  for (const mod of snapshot.modules) {
    push('module', `${mod.parent === undefined ? '' : nameKey(mod.parent)}/${nameKey(mod.name)}`, mod.name, {
      name: nameKey(mod.name),
      catalogNumber: mod.catalogNumber,
      revision: mod.revision,
      parent: mod.parent === undefined ? undefined : nameKey(mod.parent),
      inhibited: mod.inhibited,
      description: mod.description,
    });
  }
  for (const entry of snapshot.xref) {
    push(
      'xref',
      `${entry.scope}:${entry.owner === undefined ? '' : nameKey(entry.owner)}:${nameKey(entry.tag)}`,
      entry.owner === undefined ? entry.tag : `${entry.owner}.${entry.tag}`,
      {
        tag: nameKey(entry.tag),
        address: entry.address,
        dataType: entry.dataType,
        uses: entry.uses
          .map((u) => ({
            program: nameKey(u.program),
            routine: nameKey(u.routine),
            location: u.location,
            instruction: u.instruction,
            operand: normalizeOperandText(u.operand),
            access: u.access,
            source: u.source,
          }))
          .sort((a, b) => (canonical(a) < canonical(b) ? -1 : 1)),
        conditionFor: entry.conditionFor.map(normalizeOperandText).sort(),
      },
      NO_DOC,
    );
  }
  return out;
}

function normalizeNode(node: unknown): unknown {
  if (typeof node !== 'object' || node === null) return node;
  const rec = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k === 'text' && typeof v === 'string') out[k] = normalizeOperandText(v);
    else if (k === 'instance' && typeof v === 'string') out[k] = nameKey(v);
    else if (Array.isArray(v)) out[k] = v.map(normalizeNode);
    else if (typeof v === 'object' && v !== null) out[k] = normalizeNode(v);
    else out[k] = v;
  }
  return out;
}

function leafStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) leafStrings(v, out);
  else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value as Record<string, unknown>)) leafStrings(v, out);
  }
  return out;
}

function fieldDiffs(left: Entity, right: Entity): IntakeDiffField[] {
  const fields: IntakeDiffField[] = [];
  const keys = [...new Set([...Object.keys(left.payload), ...Object.keys(right.payload)])].sort();
  for (const field of keys) {
    const lv = left.payload[field];
    const rv = right.payload[field];
    if (canonical(lv) === canonical(rv)) continue;
    let kind: IntakeDiffKind = left.docFields.has(field) ? 'documentation' : 'logic';
    // Text routine/rung: chỉ dòng comment đổi → tài liệu.
    const leftLines = textLinesOf(lv);
    const rightLines = textLinesOf(rv);
    if (leftLines !== undefined && rightLines !== undefined) {
      const changed = [
        ...leftLines.filter((l) => !rightLines.includes(l)),
        ...rightLines.filter((l) => !leftLines.includes(l)),
      ];
      if (changed.length > 0 && changed.every(isCommentLine)) kind = 'documentation';
    }
    // Nội dung ladder/text dài: hiện leaf chuỗi khác nhau (hằng số,
    // operand) thay vì excerpt JSON canonical khó đọc trong báo cáo.
    const leftLeaves = leafStrings(lv);
    const rightLeaves = leafStrings(rv);
    const onlyLeft = [...new Set(leftLeaves.filter((x) => !rightLeaves.includes(x)))];
    const onlyRight = [...new Set(rightLeaves.filter((x) => !leftLeaves.includes(x)))];
    if (
      (onlyLeft.length > 0 || onlyRight.length > 0) &&
      canonical(lv).length + canonical(rv).length > 240
    ) {
      fields.push({
        field,
        kind,
        ...(onlyLeft.length > 0 ? { left: short(onlyLeft.join(', ')) } : {}),
        ...(onlyRight.length > 0 ? { right: short(onlyRight.join(', ')) } : {}),
      });
    } else {
      fields.push({ field, kind, ...excerptPair(lv, rv) });
    }
  }
  return fields;
}

function textLinesOf(value: unknown): string[] | undefined {
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
    return value;
  }
  if (typeof value === 'object' && value !== null) {
    const rec = value as Record<string, unknown>;
    if (Array.isArray(rec['lines'])) return textLinesOf(rec['lines']);
    if (rec['kind'] === 'text' && Array.isArray(rec['lines'])) return textLinesOf(rec['lines']);
  }
  return undefined;
}

function sideOf(snapshot: IntakeViewerSnapshot): IntakeDiffSide {
  return {
    fileName: snapshot.fileName,
    fileSha256: snapshot.fileSha256,
    fingerprint: snapshot.fingerprint,
    ...(snapshot.rungVersion !== undefined ? { rungVersion: snapshot.rungVersion } : {}),
    modelVersion: snapshot.modelVersion,
    counts: snapshot.counts,
    diagnostics: snapshot.diagnostics,
    protectedBlocks: snapshot.coverage.protectedBlocks,
    opaqueByReason: snapshot.coverage.opaqueByReason,
    sourceFormat: snapshot.source.format,
    exportKind: snapshot.source.exportKind,
  };
}

const CATEGORY_ORDER: IntakeDiffCategory[] = [
  'controller', 'program', 'routine', 'rung', 'interface', 'tag',
  'data-type', 'add-on', 'task', 'module', 'protected', 'xref', 'diagnostics',
];

/** Protected suy từ mọi nguồn: coverage + routine opaque protected +
 * add-on protected (add-on không routine vẫn là logic không đọc được). */
function protectedEntries(snapshot: IntakeViewerSnapshot): Map<string, string> {
  const out = new Map<string, string>();
  for (const block of snapshot.coverage.protectedBlocks) {
    out.set(
      `${nameKey(block.program)}/${nameKey(block.routine)}`,
      `${block.program}.${block.routine} (${block.kind}${block.number === undefined ? '' : ` ${block.number}`})`,
    );
  }
  const routines = [
    ...snapshot.programs.flatMap((p) => p.routines.map((r) => ({ owner: p.name, r }))),
    ...snapshot.addOns.flatMap((a) => a.routines.map((r) => ({ owner: a.name, r }))),
  ];
  for (const { owner, r } of routines) {
    if (!routineProtected(r)) continue;
    const key = `${nameKey(owner)}/${nameKey(r.name)}`;
    if (!out.has(key)) out.set(key, `${owner}.${r.name}`);
  }
  for (const addOn of snapshot.addOns) {
    if (!addOn.protected) continue;
    const key = `add-on/${nameKey(addOn.name)}`;
    if (!out.has(key)) out.set(key, `${addOn.name} (add-on protected)`);
  }
  return out;
}

/**
 * Diff hai snapshot cùng đường đọc. Lệch modelVersion/convention →
 * INTAKE-E018 (không diff chéo định dạng tự động, OQ-620).
 */
export function diffIntakeSnapshots(
  left: IntakeViewerSnapshot,
  right: IntakeViewerSnapshot,
): IntakeDiffResult {
  if (left.modelVersion !== right.modelVersion) {
    return {
      ok: false,
      diagnostics: [
        intakeDiag(
          'INTAKE-E018',
          `không so được hai snapshot khác modelVersion rung (${String(left.modelVersion)} vs ${String(right.modelVersion)}) — intake lại cả hai bằng cùng version rung rồi diff`,
        ),
      ],
    };
  }
  if (left.source.convention !== right.source.convention) {
    return {
      ok: false,
      diagnostics: [
        intakeDiag(
          'INTAKE-E018',
          `không so được hai snapshot khác convention nguồn ('${left.source.convention}' vs '${right.source.convention}') — diff chéo định dạng có false diff đã biết (interface protected, ngoặc kép tên tag SCL), không kết luận tự động`,
        ),
      ],
    };
  }

  const items: IntakeDiffItem[] = [];
  const index = (entities: Entity[]): Map<string, Entity[]> => {
    const map = new Map<string, Entity[]>();
    for (const e of entities) {
      // tag/interface cùng một đối tượng: usage đổi input->local là
      // changed/interface, không phải removed+added hai nhóm.
      const key = `${e.category === 'interface' ? 'tag' : e.category}:${e.key}`;
      const list = map.get(key) ?? [];
      list.push(e);
      map.set(key, list);
    }
    return map;
  };
  const leftMap = index(collectEntities(left));
  const rightMap = index(collectEntities(right));
  for (const key of [...new Set([...leftMap.keys(), ...rightMap.keys()])].sort()) {
    const ls = leftMap.get(key) ?? [];
    const rs = rightMap.get(key) ?? [];
    const first = ls[0] ?? rs[0];
    if (first === undefined) continue;
    if (ls.length > 1 || rs.length > 1) {
      items.push({
          category:
            ls.some((e) => e.category === 'interface') ||
            rs.some((e) => e.category === 'interface')
              ? 'interface'
              : first.category,
          state: 'changed',
          kind: 'unknown',
          key: first.key,
          ...(ls[0] !== undefined ? { leftName: ls[0].name } : {}),
          ...(rs[0] !== undefined ? { rightName: rs[0].name } : {}),
          detail: `trùng khóa chuẩn hóa trong snapshot (trái ${String(ls.length)}, phải ${String(rs.length)}) — không gộp im lặng, kiểm tra tên trùng sau chuẩn hóa quoted/hoa-thường`,
        fields: [],
      });
      continue;
    }
    const l = ls[0];
    const r = rs[0];
    if (l !== undefined && r === undefined) {
      items.push({
        category: l.category, state: 'removed', kind: 'logic', key: l.key,
        leftName: l.name, detail: `chỉ có ở phía trái: ${l.name}`, fields: [],
      });
    } else if (l === undefined && r !== undefined) {
      items.push({
        category: r.category, state: 'added', kind: 'logic', key: r.key,
        rightName: r.name, detail: `chỉ có ở phía phải: ${r.name}`, fields: [],
      });
    } else if (l !== undefined && r !== undefined) {
      const fields = fieldDiffs(l, r);
      if (fields.length > 0) {
        items.push({
          category:
            l.category === 'interface' || r.category === 'interface'
              ? 'interface'
              : l.category,
          state: 'changed',
          kind: fields.every((f) => f.kind === 'documentation') ? 'documentation' : 'logic',
          key: l.key,
          leftName: l.name,
          rightName: r.name,
          detail: `${l.name}: đổi ${fields.map((f) => f.field).join(', ')}`,
          fields,
        });
      }
    }
  }

  // Protected: hiện diện ở bất kỳ phía nào đều unknown-protected — logic
  // không đọc được thì không kết luận bằng nhau kể cả tên/kind giống hệt.
  const protectedKeys = new Map<string, { left?: string; right?: string }>();
  const leftProtected = protectedEntries(left);
  const rightProtected = protectedEntries(right);
  for (const [side, entries] of [['left', leftProtected], ['right', rightProtected]] as const) {
    for (const [key, label] of entries) {
      const entry = protectedKeys.get(key) ?? {};
      entry[side] = label;
      protectedKeys.set(key, entry);
    }
  }
  for (const [key, entry] of [...protectedKeys.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    items.push({
      category: 'protected',
      state: 'unknown-protected',
      kind: 'unknown',
      key,
      ...(entry.left !== undefined ? { leftName: entry.left } : {}),
      ...(entry.right !== undefined ? { rightName: entry.right } : {}),
      detail:
        entry.left !== undefined && entry.right !== undefined
          ? 'block know-how-protected ở cả hai phía — logic không đọc được, không kết luận bằng nhau; interface/logic đầy đủ chỉ qua exporter Openness'
          : `block know-how-protected chỉ thấy ở phía ${entry.left !== undefined ? 'trái' : 'phải'} — không kết luận thêm/xóa logic protected`,
      fields: [],
    });
  }

  // Diagnostics hai phía: khác bộ mã/message → một mục changed/unknown.
  const diagCanon = (s: IntakeViewerSnapshot): string =>
    s.diagnostics.map((d) => `${d.code}|${d.severity}|${d.message}`).sort().join('\n');
  if (diagCanon(left) !== diagCanon(right)) {
    items.push({
      category: 'diagnostics',
      state: 'changed',
      kind: 'unknown',
      key: 'diagnostics',
      detail: `diagnostics khác nhau (trái ${String(left.diagnostics.length)}, phải ${String(right.diagnostics.length)}) — xem diagnostics hai phía trong báo cáo`,
      fields: [{
        field: 'diagnostics',
        kind: 'unknown',
        left: short(left.diagnostics.map((d) => d.code)),
        right: short(right.diagnostics.map((d) => d.code)),
      }],
    });
  }

  // Fingerprint/counts lệch mà model đọc được không khác: phần chưa đọc
  // hoặc snapshot không nhất quán — không kết luận "không đổi".
  const unexplained: string[] = [];
  if (left.fingerprint !== right.fingerprint) unexplained.push('fingerprint logic khác nhau');
  if (canonical(left.counts) !== canonical(right.counts)) unexplained.push('counts khác nhau');
  if (
    unexplained.length > 0 &&
    !items.some((i) => i.state !== 'unknown-protected')
  ) {
    items.push({
      category: 'diagnostics',
      state: 'changed',
      kind: 'unknown',
      key: 'fingerprint-counts',
      detail: `${unexplained.join(' + ')} nhưng model đọc được không khác — thay đổi nằm ở phần chưa đọc hoặc snapshot không nhất quán, không kết luận không đổi; intake lại cả hai archive rồi diff`,
      fields: [{
        field: 'fingerprint',
        kind: 'unknown',
        left: left.fingerprint,
        right: right.fingerprint,
      }],
    });
  }

  items.sort((a, b) => {
    const ca = CATEGORY_ORDER.indexOf(a.category);
    const cb = CATEGORY_ORDER.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  const reasons: string[] = [];
  const sideReasons = (
    snapshot: IntakeViewerSnapshot,
    label: string,
    protectedMap: Map<string, string>,
  ): void => {
    if (protectedMap.size > 0) {
      reasons.push(
        `${label}: ${String(protectedMap.size)} block protected opaque (${[...protectedMap.values()].join(', ')})`,
      );
    }
    const opaqueTotal = Object.values(snapshot.coverage.opaqueByReason).reduce((n, v) => n + v, 0);
    if (opaqueTotal > 0) {
      reasons.push(
        `${label}: ${String(opaqueTotal)} phần opaque chưa đọc (${Object.entries(snapshot.coverage.opaqueByReason).map(([k, v]) => `${k}=${String(v)}`).join(', ')})`,
      );
    }
    const errors = snapshot.diagnostics.filter((d) => d.severity === 'error').length;
    const warnings = snapshot.diagnostics.filter((d) => d.severity === 'warning').length;
    if (errors > 0) reasons.push(`${label}: ${String(errors)} diagnostic error khi đọc archive`);
    if (warnings > 0) reasons.push(`${label}: ${String(warnings)} diagnostic warning khi đọc archive`);
    const pending = [
      ...snapshot.programs.flatMap((p) => p.routines),
      ...snapshot.addOns.flatMap((a) => a.routines),
    ].filter((r) => r.pendingEdits).length;
    if (pending > 0) reasons.push(`${label}: ${String(pending)} routine pendingEdits (chưa lưu/compile)`);
    if (snapshot.source.exportKind !== 'full') {
      reasons.push(`${label}: nguồn export '${snapshot.source.exportKind}' không phải full`);
    }
  };
  sideReasons(left, 'trái', leftProtected);
  sideReasons(right, 'phải', rightProtected);
  if (left.rungVersion === undefined || right.rungVersion === undefined) {
    reasons.push('thiếu version rung ở một phía — không chứng minh cùng đường đọc');
  } else if (left.rungVersion !== right.rungVersion) {
    reasons.push(`version rung khác nhau (${left.rungVersion} vs ${right.rungVersion})`);
  }
  if (items.some((i) => i.key === 'fingerprint-counts')) {
    reasons.push('fingerprint/counts lệch không giải thích được bằng model đọc được');
  }
  if (left.source.format !== right.source.format) {
    reasons.push(`định dạng nguồn khác nhau ('${left.source.format}' vs '${right.source.format}')`);
  }

  const byCategory: Partial<Record<IntakeDiffCategory, number>> = {};
  for (const item of items) byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
  const unknownProtected = items.filter((i) => i.state === 'unknown-protected').length;
  const changedCount = items.filter((i) => i.state !== 'unknown-protected').length;
  const grade =
    reasons.length === 0 ? 'evidence-grade-advisory' : 'advisory-insufficient-coverage';

  return {
    ok: true,
    diff: {
      schemaVersion: 1,
      left: sideOf(left),
      right: sideOf(right),
      fingerprintEqual: left.fingerprint === right.fingerprint,
      conclusion:
        unknownProtected > 0
          ? 'unknown-protected-present'
          : changedCount > 0
            ? 'changes-found'
            : 'no-change-in-readable-model',
      label: { grade, reasons },
      summary: {
        added: items.filter((i) => i.state === 'added').length,
        removed: items.filter((i) => i.state === 'removed').length,
        changed: items.filter((i) => i.state === 'changed').length,
        unknownProtected,
        logic: items.filter((i) => i.kind === 'logic').length,
        documentation: items.filter((i) => i.kind === 'documentation').length,
        byCategory,
      },
      items,
      diagnostics:
        grade === 'evidence-grade-advisory'
          ? []
          : [
              intakeDiag(
                'INTAKE-W006',
                `nhãn evidence-grade tư vấn bị chặn độ phủ: ${reasons.join('; ')} — diff chỉ là tư vấn, không kết luận FAT`,
              ),
            ],
      limitations: [
        'Diff tư vấn trên model rung đọc được (snapshot-vs-snapshot cùng đường đọc); không phải bằng chứng/kết luận FAT — exporter Openness vẫn là nguồn chuẩn FAT.',
        'Block protected/opaque không đọc được logic: trạng thái unknown-protected, không kết luận bằng nhau.',
        'Diff thật trên bản _mod.zap21 từ rig CHƯA CHẠY (X-013/OQ-621) — chưa khẳng định diff bắt đúng thay đổi PLC thật.',
      ],
    },
  };
}
