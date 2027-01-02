/**
 * @vcs/overlay — P7.2a. Pure overlay engine: apply/diff/threeWay/forkMetric.
 * Không hiểu nghĩa template/scene; chỉ thao tác cây dữ liệu JSON-like đã
 * validate bởi schema của kind tương ứng. Path khóa id, cấm chỉ số mảng.
 * Quyết định anh Tiến (chốt A P7.2): package thuần riêng, DTO khóa cuối 2a,
 * fork > 30% cảnh báo khuyến nghị (không tự fork).
 */
import { z } from 'zod';
import type { Diagnostic } from '@vcs/schemas';

export const OVERLAY_SCHEMA_VERSION = 1;
export const FORK_THRESHOLD = 0.3;

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };

export const baseRefSchema = z.strictObject({
  kind: z.string().min(1),
  id: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type BaseRef = z.infer<typeof baseRefSchema>;

export const overrideOpSchema = z.strictObject({
  op: z.enum(['set', 'unset', 'add', 'remove']),
  path: z.string().min(1),
  value: z.unknown().optional(),
  reason: z.string().min(1).optional(),
});
export type OverrideOp = z.infer<typeof overrideOpSchema>;

export const overlayDocSchema = z.strictObject({
  schemaVersion: z.literal(1),
  base: baseRefSchema,
  overrides: z.array(overrideOpSchema),
});
export type OverlayDoc = z.infer<typeof overlayDocSchema>;

export interface ApplyResult {
  doc: JsonValue;
  diagnostics: Diagnostic[];
}

type Segment = { key: string; id?: string };

function diag(code: string, message: string, hint: string): Diagnostic {
  return { code, severity: 'error', message, hint };
}

/** Parse path `slots[id=conveyor].items[id=BC02].state`. Chỉ số mảng → lỗi. */
export function parsePath(path: string): { segments: Segment[]; diagnostic?: Diagnostic } {
  if (/\[\d+\]/.test(path) || /\.\d+(\.|$)/.test(path)) {
    return { segments: [], diagnostic: diag('OVL-E001', `Path dùng chỉ số mảng: ${path}`, 'Dùng khóa id, vd slots[id=conveyor].items[id=BC02].state.') };
  }
  const segments: Segment[] = [];
  for (const part of path.split('.')) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[id=([^\]]+)\])?$/.exec(part);
    if (!m) {
      return { segments: [], diagnostic: diag('OVL-E001', `Path không hợp lệ: ${path}`, 'Segment dạng key hoặc key[id=...].') };
    }
    segments.push(m[2] !== undefined ? { key: m[1] as string, id: m[2] } : { key: m[1] as string });
  }
  return { segments };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function findItem(arr: unknown[], id: string): number {
  return arr.findIndex((el) => isObj(el) && el['id'] === id);
}

/** Đi tới node cha của segment cuối. Trả undefined + diagnostic nếu không tồn tại. */
function walk(root: unknown, segments: Segment[], path: string, diags: Diagnostic[]): unknown {
  let cur: unknown = root;
  for (const seg of segments) {
    if (!isObj(cur) || !(seg.key in cur)) {
      diags.push(diag('OVL-E002', `Path không tồn tại: ${path}`, 'Override phải trỏ node có thật trong base; không bỏ qua im lặng.'));
      return undefined;
    }
    cur = cur[seg.key];
    if (seg.id !== undefined) {
      if (!Array.isArray(cur)) {
        diags.push(diag('OVL-E002', `Path khóa id trên node không phải mảng: ${path}`, 'key[id=...] chỉ dùng cho mảng phần tử có id.'));
        return undefined;
      }
      const idx = findItem(cur, seg.id);
      if (idx < 0) {
        diags.push(diag('OVL-E002', `Không có phần tử id=${seg.id} tại ${path}`, 'Kiểm tra id trong base; thêm mới dùng op add.'));
        return undefined;
      }
      cur = cur[idx];
    }
  }
  return cur;
}

/**
 * apply(base, overrides) thuần, tất định. Lỗi từng op → diagnostic, op đó
 * không áp, các op còn lại vẫn áp (không nuốt lỗi, không dừng im lặng).
 * `expectedSha256` lệch → từ chối toàn bộ (OVL-E005).
 */
export function applyOverlay(
  base: JsonValue,
  overrides: OverrideOp[],
  opts?: { expectedSha256?: string; actualSha256?: string },
): ApplyResult {
  const diagnostics: Diagnostic[] = [];
  if (opts?.expectedSha256 !== undefined && opts.actualSha256 !== undefined && opts.expectedSha256 !== opts.actualSha256) {
    diagnostics.push(diag('OVL-E005', 'Base sha256 lệch bản ghim trong instance', 'Nạp đúng base version đã ghim hoặc nâng version qua 3-way có duyệt.'));
    return { doc: clone(base), diagnostics };
  }
  const doc = clone(base) as unknown;
  for (const op of overrides) {
    const parsed = parsePath(op.path);
    if (parsed.diagnostic) { diagnostics.push(parsed.diagnostic); continue; }
    const segs = parsed.segments;
    const last = segs[segs.length - 1] as Segment;
    const parentSegs = segs.slice(0, -1);
    if (op.op === 'remove' && (op.reason === undefined || op.reason.trim() === '')) {
      diagnostics.push(diag('OVL-E004', `remove thiếu reason: ${op.path}`, 'reason bắt buộc với remove và đổi binding.'));
      continue;
    }
    if (op.op === 'add') {
      const target = walk(doc, segs, op.path, diagnostics);
      if (target === undefined) continue;
      if (!Array.isArray(target)) {
        diagnostics.push(diag('OVL-E002', `add vào node không phải mảng: ${op.path}`, 'add chỉ thêm phần tử có id vào mảng.'));
        continue;
      }
      if (!isObj(op.value) || typeof op.value['id'] !== 'string') {
        diagnostics.push(diag('OVL-E003', `add thiếu id: ${op.path}`, 'Phần tử thêm phải có id duy nhất trong mảng.'));
        continue;
      }
      if (findItem(target, op.value['id']) >= 0) {
        diagnostics.push(diag('OVL-E003', `add trùng id=${op.value['id']} tại ${op.path}`, 'Id đã tồn tại; sửa dùng set theo khóa id.'));
        continue;
      }
      target.push(clone(op.value));
      continue;
    }
    if (op.op === 'remove') {
      if (last.id === undefined) {
        diagnostics.push(diag('OVL-E002', `remove phải khóa id: ${op.path}`, 'remove theo id, vd slots[id=conveyor].items[id=BC02].'));
        continue;
      }
      const parent = walk(doc, parentSegs, op.path, diagnostics);
      if (parent === undefined || !isObj(parent) || !Array.isArray(parent[last.key])) {
        if (parent !== undefined) diagnostics.push(diag('OVL-E002', `remove trên node không phải mảng: ${op.path}`, 'Kiểm tra path.'));
        continue;
      }
      const arr = parent[last.key] as unknown[];
      const idx = findItem(arr, last.id);
      if (idx < 0) {
        diagnostics.push(diag('OVL-E002', `remove id không tồn tại: ${op.path}`, 'Kiểm tra id trong base.'));
        continue;
      }
      arr.splice(idx, 1);
      continue;
    }
    // set / unset
    if (last.id !== undefined) {
      const parent = walk(doc, parentSegs, op.path, diagnostics);
      if (parent === undefined || !isObj(parent) || !Array.isArray(parent[last.key])) {
        if (parent !== undefined) diagnostics.push(diag('OVL-E002', `Path khóa id trên node không phải mảng: ${op.path}`, 'Kiểm tra path.'));
        continue;
      }
      const arr = parent[last.key] as unknown[];
      const idx = findItem(arr, last.id);
      if (op.op === 'set') {
        if (idx < 0) {
          if (isObj(op.value) && op.value['id'] === last.id) arr.push(clone(op.value));
          else diagnostics.push(diag('OVL-E002', `set phần tử không tồn tại: ${op.path}`, 'Thêm mới dùng add hoặc set cả phần tử có id khớp.'));
        } else {
          arr[idx] = clone(op.value);
        }
      } else if (idx >= 0) {
        arr.splice(idx, 1);
      }
      continue;
    }
    const parent = parentSegs.length === 0 ? doc : walk(doc, parentSegs, op.path, diagnostics);
    if (parent === undefined) continue;
    if (!isObj(parent)) {
      diagnostics.push(diag('OVL-E002', `Path trỏ vào node không phải object: ${op.path}`, 'Kiểm tra path.'));
      continue;
    }
    if (op.op === 'set') {
      if (!(last.key in parent) && parentSegs.length > 0) {
        // set khóa mới trong object con: cho phép (tham số/transform), validate schema sau apply bắt lỗi.
      }
      parent[last.key] = clone(op.value);
    } else {
      Reflect.deleteProperty(parent, last.key);
    }
  }
  return { doc: doc as JsonValue, diagnostics };
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isIdArray(v: unknown): v is Array<Record<string, unknown>> {
  return Array.isArray(v) && v.every((el) => isObj(el) && typeof el['id'] === 'string');
}

/** diff(base, target) tối thiểu, thứ tự ổn định theo path. */
export function diffOverlay(base: JsonValue, target: JsonValue): OverrideOp[] {
  const ops: OverrideOp[] = [];
  diffInto(base, target, '', ops);
  ops.sort((a, b) => a.path.localeCompare(b.path) || a.op.localeCompare(b.op));
  return ops;
}

function diffInto(base: unknown, target: unknown, path: string, ops: OverrideOp[]): void {
  if (deepEqual(base, target)) return;
  if (isObj(base) && isObj(target)) {
    const keys = [...new Set([...Object.keys(base), ...Object.keys(target)])].sort();
    for (const k of keys) {
      const p = path === '' ? k : `${path}.${k}`;
      if (!(k in target)) ops.push({ op: 'unset', path: p });
      else if (!(k in base)) ops.push({ op: 'set', path: p, value: clone(target[k]) });
      else diffInto(base[k], target[k], p, ops);
    }
    return;
  }
  if (isIdArray(base) && isIdArray(target)) {
    const baseIds = new Map(base.map((el) => [el['id'] as string, el]));
    const targetIds = new Map(target.map((el) => [el['id'] as string, el]));
    for (const [id, el] of targetIds) {
      if (!baseIds.has(id)) ops.push({ op: 'add', path, value: clone(el), reason: 'diff' });
      else diffInto(baseIds.get(id), el, `${path}[id=${id}]`, ops);
    }
    for (const id of baseIds.keys()) {
      if (!targetIds.has(id)) ops.push({ op: 'remove', path: `${path}[id=${id}]`, reason: 'diff' });
    }
    return;
  }
  ops.push({ op: 'set', path, value: clone(target) });
}

export interface ThreeWayResult {
  autoApply: OverrideOp[];
  conflicts: Array<{ path: string; oldBase: unknown; newBase: unknown; instance: unknown }>;
  redundant: OverrideOp[];
}

/**
 * threeWay(oldBase, newBase, instanceOverrides): không áp gì khi chưa duyệt.
 * autoApply = thay đổi base không đụng override instance; conflicts = cả hai
 * sửa cùng path khác nhau; redundant = override instance đã trùng newBase.
 */
export function threeWay(oldBase: JsonValue, newBase: JsonValue, instanceOverrides: OverrideOp[]): ThreeWayResult {
  const baseOps = diffOverlay(oldBase, newBase);
  const instPaths = new Map(instanceOverrides.map((o) => [o.path, o]));
  const autoApply: OverrideOp[] = [];
  const conflicts: ThreeWayResult['conflicts'] = [];
  const redundant: OverrideOp[] = [];
  const resolvedNew = applyOverlay(newBase, instanceOverrides).doc;
  for (const op of baseOps) {
    const inst = instPaths.get(op.path);
    if (inst === undefined) { autoApply.push(op); continue; }
    if (deepEqual(inst.value, op.value) && inst.op === op.op) { redundant.push(inst); continue; }
    conflicts.push({ path: op.path, oldBase: undefined, newBase: op.value, instance: inst.value });
  }
  for (const inst of instanceOverrides) {
    if (redundant.includes(inst)) continue;
    const without = applyOverlay(newBase, instanceOverrides.filter((o) => o !== inst)).doc;
    if (deepEqual(without, resolvedNew) && !conflicts.some((c) => c.path === inst.path)) {
      // override không còn tác dụng trên newBase → thừa
      if (!redundant.includes(inst)) redundant.push(inst);
    }
  }
  return { autoApply, conflicts, redundant };
}

const STRUCTURAL_KEYS = new Set(['slots', 'items', 'topology', 'interfaces', 'plant', 'events']);

/** forkMetric = structuralOverrides / structuralNodes(base); >0.30 khuyến nghị fork. */
export function forkMetric(base: JsonValue, overrides: OverrideOp[]): { ratio: number; structuralOverrides: number; structuralNodes: number; recommendFork: boolean } {
  let nodes = 0;
  const count = (v: unknown): void => {
    if (Array.isArray(v)) { nodes += v.length; v.forEach(count); }
    else if (isObj(v)) Object.values(v).forEach(count);
  };
  count(base);
  const structural = overrides.filter((o) => {
    const first = o.path.split('.')[0] ?? '';
    const key = first.replace(/\[.*\]$/, '');
    return STRUCTURAL_KEYS.has(key) || o.op === 'add' || o.op === 'remove';
  }).length;
  const ratio = nodes === 0 ? 0 : structural / nodes;
  return { ratio, structuralOverrides: structural, structuralNodes: nodes, recommendFork: ratio > FORK_THRESHOLD };
}

/** Hash tất định không phụ thuộc thứ tự khóa (canonical JSON + FNV-1a 64 hex). */
export function canonicalHash(doc: unknown): string {
  const canon = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
    return v === undefined ? 'null' : JSON.stringify(v);
  };
  const s = canon(doc);
  let h1 = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) {
    h1 ^= BigInt(s.charCodeAt(i));
    h1 = (h1 * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h1.toString(16).padStart(16, '0');
}
