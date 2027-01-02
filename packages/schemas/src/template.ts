/**
 * P7.2a — template/slot/instance schema nháp v1 (đóng băng sau P7.2c) +
 * validator + resolve thuần headless + fixture FX-1…FX-4 synthetic.
 * Quyết định anh Tiến chốt A P7.2: cắt 2a/2b/2c, overlay package thuần,
 * fork >30% / distortion ±15% synthetic / size nearest+label+warn /
 * overlap warn không tự dời. DTO khóa cuối 2a (file này là DTO đó).
 */
import { z } from 'zod';
import type { Diagnostic } from './common.js';
import { ARCHETYPE_ELEMENTS } from './element-fixtures.js';

export const TEMPLATE_SCHEMA_VERSION = 1;
export const DISTORTION_WARN_PCT = 15;
export const MAX_OPTION_COMBINATIONS_WARN = 64;

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]*$/);
const semver = z.string().regex(/^\d+\.\d+\.\d+$/);

export const templateParameterSchema = z.strictObject({
  id, type: z.enum(['number', 'enum', 'bool']),
  unit: z.string().optional(),
  range: z.strictObject({ min: z.number(), max: z.number() }).optional(),
  required: z.boolean().default(false),
  default: z.union([z.number(), z.string(), z.boolean()]).optional(),
  options: z.array(z.string()).optional(),
});

export const slotItemSchema = z.strictObject({
  id, eq: z.string().min(1),
  state: z.enum(['on', 'off']),
  level: z.string().optional(),
  transform: z.strictObject({ position: z.tuple([z.number(), z.number(), z.number()]) }).optional(),
});
export type SlotItem = z.infer<typeof slotItemSchema>;

export const templateSlotSchema = z.strictObject({
  id, role: z.string().min(1),
  cardinality: z.strictObject({ min: z.number().int().min(0), max: z.number().int().min(1) }),
  allowedElements: z.array(z.string().regex(/^[A-Za-z0-9_.-]+@.+$/)).min(1),
  level: z.string().optional(),
  sizeRule: z.strictObject({ by: z.string(), table: z.string() }).optional(),
  signals: z.array(z.strictObject({ role: z.string(), required: z.boolean() })).default([]),
  tagPattern: z.array(z.string()).default([]),
  stateProfile: z.string().default('default'),
  scope: z.enum(['supplied', 'existing', 'interface']).default('supplied'),
  state: z.enum(['on', 'off']).default('on'),
  eq: z.string().optional(),
  indexPattern: z.string().optional(),
  defaultItems: z.array(slotItemSchema).default([]),
  items: z.array(slotItemSchema).optional(),
  transform: z.strictObject({ position: z.tuple([z.number(), z.number(), z.number()]) }).optional(),
});
export type TemplateSlot = z.infer<typeof templateSlotSchema>;

export const templateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id, version: semver,
  title: z.strictObject({ vi: z.string().min(1), en: z.string().min(1) }),
  synthetic: z.literal(true),
  parameters: z.array(templateParameterSchema).default([]),
  slots: z.array(templateSlotSchema).min(1),
  sizeTables: z.array(z.strictObject({
    id, by: z.string(),
    classes: z.array(z.strictObject({ id, upTo: z.number(), elementSizeClass: z.string() })).min(1),
  })).default([]),
  optionGroups: z.array(z.strictObject({ id, slots: z.array(z.string()), default: z.string() })).default([]),
  rules: z.array(z.strictObject({ id, when: z.string(), require: z.string(), code: z.string() })).default([]),
  topology: z.array(z.strictObject({
    id, from: z.string(), to: z.string(), cycle: z.boolean().default(false),
  })).default([]),
  layout: z.strictObject({
    origin: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
    spacingRule: z.string().default('bbox+1.0m'),
    levels: z.array(z.strictObject({ id, elevationM: z.number() })).default([]),
  }).default({ origin: [0, 0, 0], spacingRule: 'bbox+1.0m', levels: [] }),
  interfaces: z.array(z.strictObject({
    id, direction: z.enum(['in', 'out']),
    role: z.string().regex(/^interface\./),
    attachTo: z.string(), peer: z.string().optional(), required: z.boolean().default(false),
  })).default([]),
  checklist: z.strictObject({ id, version: semver }).optional(),
});
export type Template = z.infer<typeof templateSchema>;

export const instanceSchema = z.strictObject({
  schemaVersion: z.literal(1),
  base: z.strictObject({
    kind: z.literal('template'), id, version: semver,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  parameters: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
  overrides: z.array(z.strictObject({
    op: z.enum(['set', 'unset', 'add', 'remove']),
    path: z.string().min(1),
    value: z.unknown().optional(),
    reason: z.string().min(1).optional(),
  })).default([]),
});
export type TemplateInstance = z.infer<typeof instanceSchema>;

export const equipmentListSchema = z.strictObject({
  schemaVersion: z.literal(1),
  source: z.literal('synthetic'),
  equipment: z.array(z.strictObject({
    eq: z.string().min(1), type: z.string().min(1),
    family: z.string().optional(), powerKw: z.number().optional(),
    starter: z.string().optional(), description: z.string().optional(),
    source: z.literal('synthetic'),
  })),
});
export type EquipmentList = z.infer<typeof equipmentListSchema>;

function diag(code: string, severity: 'error' | 'warning', message: string, hint: string): Diagnostic {
  return { code, severity, message, hint };
}

function dupIds(items: Array<{ id: string }>): string[] {
  const seen = new Set<string>(); const dup: string[] = [];
  for (const it of items) { if (seen.has(it.id)) dup.push(it.id); seen.add(it.id); }
  return dup;
}

const ELEMENT_IDS = new Set(ARCHETYPE_ELEMENTS.map((e) => e.id));

/** Validator template §6.3 (phần headless 2a). */
export function validateTemplate(input: unknown): Diagnostic[] {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) {
    return [diag('LIB-E011', 'error', `Template vi phạm schema strict: ${parsed.error.issues[0]?.message ?? 'invalid'}`, 'Sửa theo template schema v1; trường lạ bị từ chối.')];
  }
  const t = parsed.data;
  const out: Diagnostic[] = [];
  for (const d of dupIds(t.slots)) out.push(diag('LIB-E012', 'error', `Slot trùng id: ${d}`, 'Mỗi slot id duy nhất (PD-2).'));
  for (const d of dupIds(t.parameters)) out.push(diag('LIB-E012', 'error', `Parameter trùng id: ${d}`, 'Id duy nhất trong mảng.'));
  for (const slot of t.slots) {
    if (slot.cardinality.max > 1 && slot.indexPattern === undefined) {
      out.push(diag('LIB-E013', 'error', `Slot ${slot.id} max>1 thiếu indexPattern`, 'Khai indexPattern vd BC{index:02d}.'));
    }
    if (slot.cardinality.min > slot.cardinality.max) {
      out.push(diag('LIB-E014', 'error', `Slot ${slot.id} cardinality min>max`, 'min ≤ max.'));
    }
    for (const ref of slot.allowedElements) {
      const elId = ref.split('@')[0] as string;
      if (!ELEMENT_IDS.has(elId)) {
        out.push(diag('LIB-E015', 'error', `Slot ${slot.id} allowedElements không có trong pack: ${ref}`, 'Dùng element archetype P7.1 hoặc đăng ký element mới.'));
      }
    }
    for (const d of dupIds(slot.defaultItems)) {
      out.push(diag('LIB-E012', 'error', `Slot ${slot.id} item trùng id: ${d}`, 'Item id duy nhất trong slot.'));
    }
    const on = (slot.items ?? slot.defaultItems).filter((i) => i.state === 'on').length;
    if (slot.state === 'on' && slot.cardinality.max > 1 && (on < slot.cardinality.min || on > slot.cardinality.max)) {
      out.push(diag('LIB-E014', 'error', `Slot ${slot.id} item on=${String(on)} ngoài cardinality [${String(slot.cardinality.min)},${String(slot.cardinality.max)}]`, 'Bật/tắt item trong dải; vi phạm chặn lưu.'));
    }
  }
  const slotIds = new Set(t.slots.map((s) => s.id));
  for (const edge of t.topology) {
    for (const end of [edge.from, edge.to]) {
      const slotId = end.split('.')[0] as string;
      if (!slotIds.has(slotId)) out.push(diag('LIB-E016', 'error', `Topology ${edge.id} trỏ slot lạ: ${end}`, 'from/to dạng <slot>.<port>, slot phải tồn tại.'));
    }
  }
  // Chu trình không khai cycle
  const adj = new Map<string, string[]>();
  for (const e of t.topology) {
    if (e.cycle) continue;
    const f = e.from.split('.')[0] as string; const to = e.to.split('.')[0] as string;
    adj.set(f, [...(adj.get(f) ?? []), to]);
  }
  const visiting = new Set<string>(); const done = new Set<string>(); const cycle = { found: false };
  const dfs = (n: string): void => {
    if (done.has(n)) return;
    if (visiting.has(n)) { cycle.found = true; return; }
    visiting.add(n);
    for (const m of adj.get(n) ?? []) dfs(m);
    visiting.delete(n); done.add(n);
  };
  for (const n of adj.keys()) dfs(n);
  if (cycle.found) out.push(diag('LIB-E017', 'error', 'Topology có chu trình không khai cycle', 'Khai cycle:true cho cạnh vòng hoặc sửa topology.'));
  for (const iface of t.interfaces) {
    const slot = t.slots.find((s) => s.id === iface.attachTo);
    if (slot === undefined || slot.scope !== 'supplied') {
      out.push(diag('LIB-E018', 'error', `Interface ${iface.id} attachTo không phải slot supplied`, 'Interface gắn slot supplied trên ranh giới (CP-1).'));
    }
  }
  const combos = t.optionGroups.reduce((acc, g) => acc * Math.max(1, g.slots.length), 1);
  if (combos > MAX_OPTION_COMBINATIONS_WARN) {
    out.push(diag('LIB-W011', 'warning', `Tổ hợp option ${String(combos)} > 64`, 'Cảnh báo 2a; chặn cứng thuộc P7.9.'));
  }
  return out;
}

export interface ResolvedSlot {
  slotId: string; eq: string; state: 'on' | 'off'; scope: string;
  elementId: string; sizeClass: string; sizeOutOfRange: boolean;
  position: [number, number, number];
}
export interface ResolveResult {
  slots: ResolvedSlot[];
  diagnostics: Diagnostic[];
  counts: Record<string, number>;
}

/**
 * Resolve thuần headless: bật/tắt, item, size nearest+label+warn, layout
 * tất định dọc X theo thứ tự slot, item song song Z. Overlap warn không dời.
 * Instance đã apply overlay ở tầng trên (@vcs/overlay) rồi truyền template
 * đã resolve vào đây — hàm này không đọc IO.
 */
export function resolveTemplate(t: Template, parameters: Record<string, number | string | boolean> = {}): ResolveResult {
  const diagnostics = validateTemplate(t);
  const slots: ResolvedSlot[] = [];
  const counts: Record<string, number> = {};
  let x = t.layout.origin[0];
  for (const slot of t.slots) {
    const items = slot.items ?? slot.defaultItems;
    const active = slot.cardinality.max > 1
      ? items.filter((i) => i.state === 'on')
      : (slot.state === 'on' ? [{ id: slot.id, eq: slot.eq ?? slot.id.toUpperCase(), state: 'on' as const }] : []);
    counts[slot.id] = active.length;
    // size class
    let sizeClass = 'M'; let outOfRange = false;
    if (slot.sizeRule !== undefined) {
      const table = t.sizeTables.find((s) => s.id === (slot.sizeRule as { table: string }).table);
      const value = parameters[slot.sizeRule.by] ?? t.parameters.find((p) => p.id === (slot.sizeRule as { by: string }).by)?.default;
      if (table !== undefined && typeof value === 'number') {
        const sorted = [...table.classes].sort((a, b) => a.upTo - b.upTo);
        const hit = sorted.find((c) => value <= c.upTo);
        if (hit !== undefined) sizeClass = hit.elementSizeClass;
        else {
          sizeClass = (sorted[sorted.length - 1] as { elementSizeClass: string }).elementSizeClass;
          outOfRange = true;
          diagnostics.push(diag('LIB-W012', 'warning', `Slot ${slot.id} size ngoài dải: ${String(value)} → class biên ${sizeClass} (ngoài dải)`, 'Nearest class + nhãn ngoài dải; không scale méo.'));
        }
      }
    }
    const elementId = (slot.allowedElements[0] as string).split('@')[0] as string;
    active.forEach((item, idx) => {
      const level = t.layout.levels.find((l) => l.id === (slot.level ?? ''));
      const pos: [number, number, number] = item.transform?.position
        ?? slot.transform?.position
        ?? [x, level?.elevationM ?? t.layout.origin[1], t.layout.origin[2] + idx * 1.5];
      slots.push({
        slotId: slot.id, eq: item.eq, state: 'on', scope: slot.scope,
        elementId, sizeClass, sizeOutOfRange: outOfRange, position: pos,
      });
    });
    if (active.length > 0) x += 3;
  }
  // Overlap warn: hai slot cùng vị trí
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i] as ResolvedSlot; const b = slots[j] as ResolvedSlot;
      if (a.position[0] === b.position[0] && a.position[1] === b.position[1] && a.position[2] === b.position[2]) {
        diagnostics.push(diag('LIB-W013', 'warning', `Chồng lấn vị trí ${a.eq} ↔ ${b.eq}`, 'Cảnh báo, không tự đẩy; kỹ sư override transform.'));
      }
    }
  }
  return { slots, diagnostics, counts };
}

/** Ghép slot ↔ thiết bị: gợi ý có bằng chứng, hòa theo eq. Không tự quyết. */
export function suggestMatches(t: Template, list: EquipmentList): { slots: Array<{ slotId: string; candidates: Array<{ eq: string; evidence: string[] }> }>; surplus: string[] } {
  const matched = new Set<string>();
  const result = t.slots.map((slot) => {
    const allowed = new Set(slot.allowedElements.map((r) => r.split('@')[0]));
    const candidates = list.equipment
      .map((e) => {
        const evidence: string[] = [];
        if (allowed.has(e.type)) evidence.push(`type=${e.type}`);
        if (e.family !== undefined && allowed.has(e.family)) evidence.push(`family=${e.family}`);
        return { eq: e.eq, evidence };
      })
      .filter((c) => c.evidence.length > 0)
      .sort((a, b) => a.eq.localeCompare(b.eq));
    candidates.forEach((c) => matched.add(c.eq));
    return { slotId: slot.id, candidates };
  });
  const surplus = list.equipment.map((e) => e.eq).filter((eq) => !matched.has(eq)).sort();
  return { slots: result, surplus };
}
