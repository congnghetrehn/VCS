// Lõi sequence nhóm thuần — @vcs/analysis (M6 §9.4, P6.3.2):
// loader/validate/serialize tất định/hash cho `sequences/*.yaml`,
// kiểm tham chiếu equipment/tag/biểu thức @vcs/expr + bindings nhóm,
// cạnh material chỉ từ materialPath (không suy từ start order).
// Không I/O/đồng hồ; biên server/CLI cấp equipment/tags/bindings/topology.

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { compileExpr, type ExprResolver, type ExprType } from '@vcs/expr';
import {
  GS_CASES,
  SEQ_CATALOG,
  diag,
  formatDuration,
  sequenceSchema,
  type Bindings,
  type BindingsAction,
  type Diagnostic,
  type EquipmentInstance,
  type SequenceDef,
  type TagDef,
  type TopologyFile,
} from '@vcs/schemas';

export const SEQUENCES_DIR = 'sequences';

function hint(code: string): string | undefined {
  return SEQ_CATALOG.get(code)?.hint;
}

function seqDiag(
  code: string,
  severity: Diagnostic['severity'],
  message: string,
  file?: string,
): Diagnostic {
  return diag(code, severity, message, file !== undefined ? { file } : undefined, hint(code));
}

export interface ParseSequenceResult {
  sequence?: SequenceDef;
  diagnostics: Diagnostic[];
}

/** Parse một file sequence; YAML/schema lỗi → SEQ-E001 kèm vị trí trường. */
export function parseSequenceYaml(text: string, file: string): ParseSequenceResult {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        seqDiag(
          'SEQ-E001',
          'error',
          `${file} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          file,
        ),
      ],
    };
  }
  const parsed = sequenceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((issue) =>
        seqDiag(
          'SEQ-E001',
          'error',
          `${file} sai schema tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          file,
        ),
      ),
    };
  }
  return { sequence: parsed.data, diagnostics: [] };
}

function stepOut(step: SequenceDef['start'][number]): Record<string, unknown> {
  const out: Record<string, unknown> = { eq: step.eq, command: step.command };
  if (step.waitFor !== undefined) out['waitFor'] = step.waitFor;
  out['timeout'] = formatDuration(step.timeout);
  if (step.delay > 0) out['delay'] = formatDuration(step.delay);
  if (step.onTimeout !== 'abort') out['onTimeout'] = step.onTimeout;
  return out;
}

/**
 * Serialize tất định, GIỮ thứ tự khai báo group/start/stop/materialPath/
 * permissives (thứ tự là ngữ nghĩa sequence — không sắp xếp lại).
 * Trường mặc định bị bỏ; parse(serialize(seq)) == seq.
 */
export function serializeSequence(seq: SequenceDef): string {
  const out: Record<string, unknown> = {
    schemaVersion: 1,
    id: seq.id,
  };
  if (seq.title !== undefined) out['title'] = seq.title;
  if (seq.description !== undefined) out['description'] = seq.description;
  out['group'] = [...seq.group];
  out['start'] = seq.start.map(stepOut);
  out['stop'] = seq.stop.map(stepOut);
  if (seq.materialPath !== undefined) out['materialPath'] = [...seq.materialPath];
  const trip: Record<string, unknown> = { propagation: seq.trip.propagation };
  if (seq.trip.delay > 0) trip['delay'] = formatDuration(seq.trip.delay);
  if (seq.trip.downstream !== 'runOut') trip['downstream'] = seq.trip.downstream;
  if (seq.trip.explicit !== undefined) trip['explicit'] = [...seq.trip.explicit];
  out['trip'] = trip;
  if (seq.permissives.length > 0) {
    out['permissives'] = seq.permissives.map((p) => ({ id: p.id, expr: p.expr }));
  }
  if (seq.abortPolicy !== 'stopStarted') out['abortPolicy'] = seq.abortPolicy;
  out['restart'] = {
    requiresReset: seq.restart.requiresReset,
    resetScope: seq.restart.resetScope,
  };
  const naEntries = GS_CASES.filter((c) => seq.na[c] !== undefined);
  if (naEntries.length > 0) {
    const na: Record<string, string> = {};
    for (const c of naEntries) na[c] = seq.na[c] as string;
    out['na'] = na;
  }
  return stringifyYaml(out, { lineWidth: 0 });
}

/** JSON canonical: key sắp xếp đệ quy, mảng giữ thứ tự khai báo. */
export function canonicalSequenceJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalSequenceJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalSequenceJson(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Hash định nghĩa sequence (provenance test GS sinh ra). */
export function sequenceHash(seq: SequenceDef): string {
  return createHash('sha256').update(canonicalSequenceJson(seq), 'utf8').digest('hex');
}

// --- Validate tham chiếu ---

export interface SequenceValidateContext {
  equipment: readonly EquipmentInstance[];
  tags: readonly TagDef[];
  bindings?: Bindings;
  topology?: TopologyFile;
  /** File sequence (cho diagnostic); mặc định sequences/<id>.yaml. */
  file?: string;
}

const BOOL_OBS = new Set(['active', 'di', 'energized', 'moving', 'running']);

function exprTypeOfTag(tag: TagDef): ExprType {
  if (tag.type === 'Bool') return 'bool';
  if (tag.type === 'String') return 'string';
  return 'number';
}

/**
 * Resolver expr từ tags/equipment của dự án: tag theo tên, $EQ.role qua
 * signals, @EQ.obs theo tên observable (analysis không biết catalog
 * model plant — kiểu obs suy theo quy ước tên như CLI; giới hạn OQ).
 */
export function sequenceExprResolver(
  equipment: readonly EquipmentInstance[],
  tags: readonly TagDef[],
): ExprResolver {
  const tagByName = new Map(tags.map((t) => [t.name, t]));
  const eqById = new Map(equipment.map((e) => [e.id, e]));
  const roleTag = (equip: string, role: string): string | undefined =>
    eqById.get(equip)?.signals?.[role];
  return {
    resolveTag: (name) => {
      const tag = tagByName.get(name);
      if (tag === undefined) return undefined;
      return {
        type: exprTypeOfTag(tag),
        area: tag.area,
        ...(tag.signal?.scaling !== undefined ? { scaling: tag.signal.scaling } : {}),
      };
    },
    resolveRole: (equip, role) => {
      const name = roleTag(equip, role);
      if (name === undefined) return undefined;
      const tag = tagByName.get(name);
      if (tag === undefined) return undefined;
      return {
        type: exprTypeOfTag(tag),
        area: tag.area,
        ...(tag.signal?.scaling !== undefined ? { scaling: tag.signal.scaling } : {}),
      };
    },
    resolveRoleTag: roleTag,
    resolveObs: (equip, obs) => {
      if (!eqById.has(equip)) return undefined;
      if (obs === 'state') return { type: 'string' };
      return { type: BOOL_OBS.has(obs) ? 'bool' : 'number' };
    },
    hasEquipment: (equip) => eqById.has(equip),
    tagNames: () => [...tagByName.keys()].sort(),
    equipmentNames: () => [...eqById.keys()].sort(),
    roleNames: (equip) => Object.keys(eqById.get(equip)?.signals ?? {}).sort(),
    obsNames: () => [],
  };
}

function checkExpr(
  expr: string,
  label: string,
  resolver: ExprResolver,
  file: string,
  out: Diagnostic[],
): void {
  const r = compileExpr(expr, resolver, file);
  if (!r.ok) {
    for (const d of r.diagnostics) {
      out.push(
        seqDiag('SEQ-E004', 'error', `${label} '${expr}': ${d.code}: ${d.message}`, file),
      );
    }
  }
}

function actionTags(action: BindingsAction | { set: Record<string, unknown> }): string[] {
  if ('pulse' in action) return [action.pulse.tag];
  return Object.keys(action.set);
}

/**
 * Kiểm một sequence với dự án: thiết bị tồn tại (SEQ-E003), biểu thức
 * compile + tham chiếu tồn tại (SEQ-E004), bindings nhóm của sequence
 * này (SEQ-E005), lệch topology material (SEQ-W002). Thiếu bindings
 * nhóm KHÔNG phải lỗi validate — ca GS tương ứng UNBOUND ở preview.
 */
export function validateSequence(
  seq: SequenceDef,
  ctx: SequenceValidateContext,
): Diagnostic[] {
  const file = ctx.file ?? `${SEQUENCES_DIR}/${seq.id}.yaml`;
  const out: Diagnostic[] = [];
  const equipmentIds = new Set(ctx.equipment.map((e) => e.id));
  const tagNames = new Set(ctx.tags.map((t) => t.name));
  for (const eq of seq.group) {
    if (!equipmentIds.has(eq)) {
      out.push(
        seqDiag('SEQ-E003', 'error', `sequence ${seq.id} group thiết bị '${eq}' không có trong plant/equipment.yaml`, file),
      );
    }
  }
  for (const eq of seq.materialPath ?? []) {
    if (!equipmentIds.has(eq)) {
      out.push(
        seqDiag('SEQ-E003', 'error', `sequence ${seq.id} materialPath thiết bị '${eq}' không có trong plant/equipment.yaml`, file),
      );
    }
  }
  const resolver = sequenceExprResolver(ctx.equipment, ctx.tags);
  for (const section of ['start', 'stop'] as const) {
    for (const step of seq[section]) {
      if (step.waitFor !== undefined) {
        checkExpr(step.waitFor, `sequence ${seq.id} ${section}.${step.eq}.waitFor`, resolver, file, out);
      }
    }
  }
  for (const p of seq.permissives) {
    checkExpr(p.expr, `sequence ${seq.id} permissive ${p.id}.expr`, resolver, file, out);
  }
  // Bindings nhóm của sequence này.
  const group = ctx.bindings?.groups[seq.id];
  if (group !== undefined) {
    const bfile = 'tests/bindings.yaml';
    for (const field of ['start', 'stop', 'reset', 'estop', 'estopRestore'] as const) {
      const action = group[field];
      if (action === undefined) continue;
      for (const tag of actionTags(action)) {
        if (!tagNames.has(tag)) {
          out.push(
            seqDiag('SEQ-E005', 'error', `bindings groups.${seq.id}.${field} tham chiếu tag '${tag}' không tồn tại`, bfile),
          );
        }
      }
    }
    for (const field of ['runningExpr', 'stoppedExpr', 'faultExpr'] as const) {
      const expr = group[field];
      if (expr !== undefined) {
        checkExpr(expr, `bindings groups.${seq.id}.${field}`, resolver, bfile, out);
      }
    }
    const declared = new Set(seq.permissives.map((p) => p.id));
    const seen = new Set<string>();
    for (const p of group.permissives ?? []) {
      if (seen.has(p.id)) {
        out.push(
          seqDiag('SEQ-E005', 'error', `bindings groups.${seq.id}.permissives trùng id '${p.id}'`, bfile),
        );
      }
      seen.add(p.id);
      if (!declared.has(p.id)) {
        out.push(
          seqDiag(
            'SEQ-E005',
            'error',
            `bindings groups.${seq.id}.permissives id '${p.id}' không khai trong sequence ${seq.id} (khai: ${[...declared].join(', ') || 'không có'})`,
            bfile,
          ),
        );
      }
      for (const field of ['block', 'restore'] as const) {
        for (const tag of Object.keys(p[field].set)) {
          if (!tagNames.has(tag)) {
            out.push(
              seqDiag('SEQ-E005', 'error', `bindings groups.${seq.id}.permissives.${p.id}.${field} tham chiếu tag '${tag}' không tồn tại`, bfile),
            );
          }
        }
      }
    }
  }
  // Lệch topology material hiện tại (chỉ khi topology đã có cạnh material).
  if (seq.materialPath !== undefined && ctx.topology !== undefined) {
    const material = new Set(
      ctx.topology.edges.filter((e) => e.kind === 'material').map((e) => `${e.from}\0${e.to}`),
    );
    if (material.size > 0) {
      for (let i = 0; i + 1 < seq.materialPath.length; i += 1) {
        const from = seq.materialPath[i] as string;
        const to = seq.materialPath[i + 1] as string;
        if (!material.has(`${from}\0${to}`)) {
          out.push(
            seqDiag(
              'SEQ-W002',
              'warning',
              `sequence ${seq.id} materialPath ${from} → ${to} không có cạnh material tương ứng trong plant/topology.yaml`,
              file,
            ),
          );
        }
      }
    }
  }
  return out;
}

/** Bindings groups trỏ sequence không tồn tại → SEQ-E005 từng mục. */
export function validateGroupBindingKeys(
  bindings: Bindings,
  sequenceIds: ReadonlySet<string>,
): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const id of Object.keys(bindings.groups).sort()) {
    if (!sequenceIds.has(id)) {
      out.push(
        seqDiag(
          'SEQ-E005',
          'error',
          `bindings groups.${id} không có sequence '${id}' trong sequences/*.yaml`,
          'tests/bindings.yaml',
        ),
      );
    }
  }
  return out;
}

// --- Vật liệu thượng/hạ nguồn (trip GS-04, DR-011) ---

/** Cạnh material suy CHỈ từ materialPath khai báo (không từ start order). */
export function sequenceMaterialEdges(
  seq: SequenceDef,
): Array<{ from: string; to: string }> {
  const path = seq.materialPath ?? [];
  const out: Array<{ from: string; to: string }> = [];
  for (let i = 0; i + 1 < path.length; i += 1) {
    out.push({ from: path[i] as string, to: path[i + 1] as string });
  }
  return out;
}

/**
 * Thượng nguồn của một thiết bị trong group theo materialPath của
 * sequence, hoặc topology material khi sequence không khai materialPath.
 * Trả undefined khi không có nguồn vật liệu nào để xét (GS-04 UNBOUND).
 */
export function sequenceUpstream(
  seq: SequenceDef,
  eq: string,
  topology?: TopologyFile,
): string[] | undefined {
  if (seq.materialPath !== undefined) {
    const idx = seq.materialPath.indexOf(eq);
    if (idx < 0) return undefined;
    return seq.materialPath.slice(0, idx).filter((e) => seq.group.includes(e));
  }
  if (topology !== undefined && topology.edges.some((e) => e.kind === 'material')) {
    const parents = new Map<string, string[]>();
    for (const e of topology.edges) {
      if (e.kind !== 'material') continue;
      const list = parents.get(e.to) ?? [];
      list.push(e.from);
      parents.set(e.to, list);
    }
    const seen = new Set<string>();
    const queue = [...(parents.get(eq) ?? [])];
    while (queue.length > 0) {
      const cur = queue.shift() as string;
      if (seen.has(cur)) continue;
      seen.add(cur);
      queue.push(...(parents.get(cur) ?? []));
    }
    return seq.group.filter((e) => seen.has(e));
  }
  return undefined;
}

/** Hạ nguồn trong group theo cùng nguồn vật liệu như sequenceUpstream. */
export function sequenceDownstream(
  seq: SequenceDef,
  eq: string,
  topology?: TopologyFile,
): string[] | undefined {
  if (seq.materialPath !== undefined) {
    const idx = seq.materialPath.indexOf(eq);
    if (idx < 0) return undefined;
    return seq.materialPath.slice(idx + 1).filter((e) => seq.group.includes(e));
  }
  if (topology !== undefined && topology.edges.some((e) => e.kind === 'material')) {
    const children = new Map<string, string[]>();
    for (const e of topology.edges) {
      if (e.kind !== 'material') continue;
      const list = children.get(e.from) ?? [];
      list.push(e.to);
      children.set(e.from, list);
    }
    const seen = new Set<string>();
    const queue = [...(children.get(eq) ?? [])];
    while (queue.length > 0) {
      const cur = queue.shift() as string;
      if (seen.has(cur)) continue;
      seen.add(cur);
      queue.push(...(children.get(cur) ?? []));
    }
    return seq.group.filter((e) => seen.has(e));
  }
  return undefined;
}
