// Element schema v1 + validator thuần — @vcs/schemas (P7.1, M7 §6).
// Một nguồn duy nhất cho element; role/converter/state dùng P7.0
// (signal-contract.ts), không taxonomy/converter thứ hai. Twin read-only:
// behavior chỉ đọc role, không ghi tag/lệnh/journal. API thuần input/output
// để kernel thay thế được (nguyên tắc pure-kernel anh Tiến chốt).
import { z } from 'zod';
import type { Diagnostic } from './common.js';
import { getSignalRole } from './signal-contract.js';

export const ELEMENT_SCHEMA_VERSION = 1;
export const ELEMENT_MAX_DISPLAY_SPEED_DEG_S = 3600;
export const ELEMENT_BUDGET = {
  maxTriangles: 20_000,
  maxTrianglesHeavy: 40_000,
  maxGlbBytes: 2 * 1024 * 1024,
  sceneMaxTriangles: 150_000,
  sceneMaxDrawCalls: 150,
} as const;
export const ELEMENT_SUPPORTED_GLTF_EXTENSIONS = [
  'KHR_materials_emissive_strength',
  'KHR_materials_unlit',
] as const;

export const elementArchetypeSchema = z.enum([
  'R1', 'R2', 'R3', 'T1', 'T2', 'L', 'P', 'V', 'A', 'S',
]);
export type ElementArchetype = z.infer<typeof elementArchetypeSchema>;

const finite = z.number();
const vec3Schema = z.tuple([finite, finite, finite]);
export type Vec3 = z.infer<typeof vec3Schema>;
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const idPart = '[a-z][a-zA-Z0-9]*';
export const ELEMENT_ID_RE = new RegExp(`^${idPart}\\.${idPart}\\.${idPart}$`);

export const elementNodeSchema = z.strictObject({
  name: z.string().regex(/^(?:\{EQ\}_)?[A-Za-z][A-Za-z0-9_]*$/),
  dynamic: z.boolean(),
  pivot: vec3Schema.optional(),
  axis: vec3Schema.optional(),
  baseRotationDeg: finite.optional(),
  coupling: z.strictObject({
    to: z.string().min(1),
    ratio: finite,
  }).optional(),
});
export type ElementNode = z.infer<typeof elementNodeSchema>;

export const elementSignalSchema = z.strictObject({
  role: z.string().min(1),
  required: z.boolean(),
});
export type ElementSignal = z.infer<typeof elementSignalSchema>;

const behaviorBase = { id: z.string().min(1), node: z.string().min(1) };
export const elementBehaviorSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('rotate'),
    role: z.string().min(1),
    displaySpeedDegS: finite.positive().optional(),
    displayScale: finite.positive().optional(),
    label: z.string().min(1).optional(),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('reciprocate'),
    role: z.string().min(1),
    axis: vec3Schema,
    strokeM: finite.positive(),
    periodS: finite.positive(),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('translate'),
    role: z.string().min(1),
    axis: vec3Schema,
    inputMin: finite,
    inputMax: finite,
    minM: finite,
    maxM: finite,
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('fill'),
    role: z.string().min(1),
    inputMin: finite,
    inputMax: finite,
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('stateColor'),
    roles: z.array(z.string().min(1)).min(1),
  }),
]);
export type ElementBehavior = z.infer<typeof elementBehaviorSchema>;

export const elementAssemblySchema = z.strictObject({
  path: z.strictObject({ kind: z.literal('polyline'), plane: z.literal('any') }),
  modules: z.array(z.strictObject({
    id: z.string().min(1),
    role: z.enum(['start', 'repeat', 'fit', 'end']),
    lengthM: finite.positive(),
  })).min(3),
});
export type ElementAssembly = z.infer<typeof elementAssemblySchema>;

export const elementAnchorSchema = z.strictObject({
  id: z.string().min(1),
  position: vec3Schema,
  direction: vec3Schema,
});
export const elementPortSchema = z.strictObject({
  id: z.string().min(1),
  position: vec3Schema,
  direction: vec3Schema,
  sizeMm: finite.positive(),
  medium: z.enum(['gas', 'material', 'air']),
});
export const elementClearanceSchema = z.strictObject({
  from: z.string().min(1),
  to: z.string().min(1),
  minDistanceM: finite.nonnegative(),
});

export const elementProcessLayerSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.literal('temperatureColor'),
  source: z.union([
    z.strictObject({ role: z.string().min(1) }),
    z.strictObject({ processVar: z.string().min(1) }),
  ]),
  legend: z.strictObject({
    unit: z.string().min(1),
    range: z.tuple([finite, finite]),
  }),
});
export type ElementProcessLayer = z.infer<typeof elementProcessLayerSchema>;

export const elementSchema = z.strictObject({
  schemaVersion: z.literal(ELEMENT_SCHEMA_VERSION),
  id: z.string().regex(ELEMENT_ID_RE),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  family: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  archetypes: z.array(elementArchetypeSchema).min(1),
  sizeClass: z.strictObject({
    id: z.string().min(1),
    params: z.record(z.string(), finite),
  }),
  glb: z.strictObject({
    path: z.string().regex(/^[A-Za-z0-9._/-]+\.glb$/),
    sha256: sha256Schema,
    triangles: z.number().int().nonnegative(),
    bytes: z.number().int().nonnegative(),
    units: z.literal('m'),
    upAxis: z.literal('Y'),
    extensions: z.array(z.string().min(1)),
  }),
  nodes: z.array(elementNodeSchema).min(1),
  signals: z.array(elementSignalSchema),
  behaviors: z.array(elementBehaviorSchema),
  assembly: elementAssemblySchema.optional(),
  anchors: z.array(elementAnchorSchema),
  ports: z.array(elementPortSchema),
  clearances: z.array(elementClearanceSchema),
  processLayers: z.array(elementProcessLayerSchema),
  budgets: z.strictObject({
    maxTriangles: z.number().int().positive(),
    maxBytes: z.number().int().positive(),
  }),
  lifecycle: z.enum(['draft', 'review', 'standard']),
  provenance: z.strictObject({
    source: z.enum(['blender-pipeline', 'synthetic-fixture']),
    synthetic: z.literal(true),
    classification: z.literal('core'),
    build: z.strictObject({
      blender: z.string().min(1),
      scriptSha256: sha256Schema,
      partsSha256: sha256Schema,
      host: z.string().min(1),
    }).optional(),
  }),
  illustrative: z.literal(true),
});
export type ElementDef = z.infer<typeof elementSchema>;

export interface ElementGateOptions {
  /** Biên bản duyệt golden của owner (K1) đã có hay chưa. */
  reviewApproved?: boolean;
  /** Số đo artifact thật từ pipeline; validator đối chiếu khai báo. */
  actualGlb?: { sha256: string; triangles: number; bytes: number };
  /** Pivot đo từ GLB theo tên node (m); lệch > 1 mm so khai báo → lỗi. */
  actualPivots?: Record<string, Vec3>;
}

const HEAVY_FAMILIES = new Set(['crusher', 'mill']);
const TAG_LIKE_RE = /\b[A-Z]{2,}\d{2,}(?:_[A-Z0-9]+)+\b/;

function diag(code: string, message: string, hint: string): Diagnostic {
  return { code, severity: 'error', message, hint };
}
function isUnit(v: Vec3): boolean {
  const len = Math.hypot(v[0], v[1], v[2]);
  return Math.abs(len - 1) <= 1e-6;
}
function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Validator thuần element v1 (gate máy P7.1 §7.3, phần không cần Blender). */
export function validateElement(input: unknown, opts: ElementGateOptions = {}): Diagnostic[] {
  const parsed = elementSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => diag(
      'LIB-E001',
      `Element vi phạm schema v1 strict tại ${i.path.join('.') || '(root)'}: ${i.message}`,
      'Sửa theo element schema v1; trường lạ bị từ chối, thêm trường phải tăng schemaVersion + migration.',
    ));
  }
  const el = parsed.data;
  const out: Diagnostic[] = [];
  const at = (msg: string): string => `Element ${el.id}@${el.version} (${el.sizeClass.id}): ${msg}`;

  if (!el.id.startsWith(`core.${el.family}.`)) {
    out.push(diag('LIB-E001', at(`id không khớp namespace/family core.${el.family}.`),
      'id = core.<family>.<variant>, family khớp đoạn giữa của id.'));
  }
  if (new Set(el.archetypes).size !== el.archetypes.length) {
    out.push(diag('LIB-E001', at('archetype khai trùng.'), 'Mỗi archetype khai một lần.'));
  }

  // Role: chỉ registry r1 P7.0, không deprecated, không tag dự án.
  const signalRoles = new Set<string>();
  for (const s of el.signals) {
    if (signalRoles.has(s.role)) {
      out.push(diag('LIB-E002', at(`role ${s.role} khai trùng trong signals.`),
        'Mỗi role khai một lần trong signals.'));
    }
    signalRoles.add(s.role);
    const def = getSignalRole(s.role);
    if (!def || def.status === 'deprecated') {
      out.push(diag('LIB-E002', at(`role ${s.role} không có trong registry r1 hoặc đã deprecated.`),
        'Dùng role registry r1; role mới qua PR registry minor (D2), không đặt role cục bộ.'));
    }
  }

  // Node/pivot/axis/coupling.
  const nodeNames = new Set<string>();
  for (const n of el.nodes) {
    if (nodeNames.has(n.name)) {
      out.push(diag('LIB-E003', at(`node ${n.name} khai trùng.`), 'Tên node duy nhất trong element.'));
    }
    nodeNames.add(n.name);
    if (n.dynamic) {
      if (!n.pivot || !n.axis || n.baseRotationDeg === undefined) {
        out.push(diag('LIB-E003', at(`node động ${n.name} thiếu pivot/axis/baseRotationDeg.`),
          'Node động bắt buộc pivot tại tâm khớp, axis đơn vị, baseRotationDeg khai tường minh.'));
      } else {
        if (!isUnit(n.axis)) {
          out.push(diag('LIB-E003', at(`axis node ${n.name} không phải vector đơn vị.`),
            'Chuẩn hóa axis về độ dài 1.'));
        }
        if (n.baseRotationDeg !== 0) {
          out.push(diag('LIB-E003', at(`baseRotationDeg node ${n.name} = ${String(n.baseRotationDeg)}, phải 0.`),
            'Đặt baseRotationDeg = 0; góc hiển thị suy từ behavior.'));
        }
        const actual = opts.actualPivots?.[n.name];
        if (actual && dist(actual, n.pivot) > 0.001) {
          out.push(diag('LIB-E003', at(`pivot node ${n.name} lệch ${(dist(actual, n.pivot) * 1000).toFixed(2)} mm > 1 mm.`),
            'Sửa pivot trong pipeline/parts.yaml rồi build lại GLB.'));
        }
      }
    }
    if (n.coupling) {
      const { to, ratio } = n.coupling;
      if (ratio === 0 || Math.abs(ratio) > 100) {
        out.push(diag('LIB-E004', at(`coupling node ${n.name} ratio ${String(ratio)} ngoài (0, |100|].`),
          'Ratio khác 0, |ratio| ≤ 100; âm = ngược chiều.'));
      }
      if (to === n.name) {
        out.push(diag('LIB-E004', at(`coupling node ${n.name} tự tham chiếu.`),
          'Coupling trỏ node gốc khác.'));
      }
    }
  }
  for (const n of el.nodes) {
    if (n.coupling && !nodeNames.has(n.coupling.to)) {
      out.push(diag('LIB-E004', at(`coupling node ${n.name} trỏ ${n.coupling.to} không tồn tại.`),
        'Coupling.to phải là node đã khai.'));
    }
  }
  // Chuỗi coupling vòng.
  const couplingOf = new Map(el.nodes.filter((n) => n.coupling).map((n) => [n.name, n.coupling!.to]));
  for (const start of couplingOf.keys()) {
    const seen = new Set<string>();
    let cur: string | undefined = start;
    while (cur !== undefined && couplingOf.has(cur)) {
      if (seen.has(cur)) {
        out.push(diag('LIB-E004', at(`chuỗi coupling vòng tại node ${cur}.`),
          'Coupling phải là cây hướng về node gốc, không vòng.'));
        break;
      }
      seen.add(cur);
      cur = couplingOf.get(cur);
    }
  }

  // Assembly T2.
  if (el.assembly) {
    const roles = el.assembly.modules.map((m) => m.role);
    const count = (r: string): number => roles.filter((x) => x === r).length;
    if (count('start') !== 1 || count('end') !== 1 || count('repeat') < 1 || count('fit') > 1) {
      out.push(diag('LIB-E005', at('assembly modules phải đúng một start, một end, ≥1 repeat, ≤1 fit.'),
        'Sửa modules[] theo luật T2; chiều dài là tham số instance.'));
    }
    const ids = el.assembly.modules.map((m) => m.id);
    if (new Set(ids).size !== ids.length) {
      out.push(diag('LIB-E005', at('assembly module id trùng.'), 'Module id duy nhất.'));
    }
  } else if (el.archetypes.includes('T2')) {
    out.push(diag('LIB-E005', at('archetype T2 thiếu assembly modules.'),
      'Khai assembly path polyline + modules start/repeat/end.'));
  }

  // Anchor/port/clearance.
  const anchorIds = new Set<string>();
  for (const a of el.anchors) {
    if (anchorIds.has(a.id)) out.push(diag('LIB-E006', at(`anchor ${a.id} trùng.`), 'Anchor id duy nhất.'));
    anchorIds.add(a.id);
    if (!isUnit(a.direction)) {
      out.push(diag('LIB-E006', at(`direction anchor ${a.id} không đơn vị.`), 'Chuẩn hóa direction.'));
    }
  }
  const portIds = new Set<string>();
  for (const p of el.ports) {
    if (portIds.has(p.id)) out.push(diag('LIB-E006', at(`port ${p.id} trùng.`), 'Port id duy nhất.'));
    portIds.add(p.id);
    if (!isUnit(p.direction)) {
      out.push(diag('LIB-E006', at(`direction port ${p.id} không đơn vị.`), 'Chuẩn hóa direction.'));
    }
  }
  const pointOf = (id: string): Vec3 | undefined =>
    el.anchors.find((a) => a.id === id)?.position ?? el.ports.find((p) => p.id === id)?.position;
  for (const c of el.clearances) {
    const a = pointOf(c.from);
    const b = pointOf(c.to);
    if (!a || !b) {
      out.push(diag('LIB-E006', at(`clearance ${c.from}→${c.to} tham chiếu anchor/port không tồn tại.`),
        'Clearance chỉ tham chiếu anchor/port đã khai.'));
    } else if (dist(a, b) < c.minDistanceM) {
      out.push(diag('LIB-E006', at(`clearance ${c.from}→${c.to} = ${dist(a, b).toFixed(3)} m < ${String(c.minDistanceM)} m khai báo.`),
        'Tăng khoảng cách anchor/port hoặc sửa khai báo clearance có căn cứ.'));
    }
  }

  // GLB/ngân sách K4.
  const triCap = HEAVY_FAMILIES.has(el.family)
    ? ELEMENT_BUDGET.maxTrianglesHeavy : ELEMENT_BUDGET.maxTriangles;
  if (el.budgets.maxTriangles > triCap || el.budgets.maxBytes > ELEMENT_BUDGET.maxGlbBytes) {
    out.push(diag('LIB-E007', at(`budgets vượt trần K4 (${String(triCap)} tam giác / ${String(ELEMENT_BUDGET.maxGlbBytes)} byte).`),
      'Ngân sách khai không vượt K4; muốn nới phải OQ + owner duyệt.'));
  }
  if (el.glb.triangles > el.budgets.maxTriangles || el.glb.bytes > el.budgets.maxBytes) {
    out.push(diag('LIB-E007', at(`GLB ${String(el.glb.triangles)} tam giác/${String(el.glb.bytes)} byte vượt budgets khai.`),
      'Giảm hình học hoặc sửa budgets trong trần K4.'));
  }
  for (const ext of el.glb.extensions) {
    if (!(ELEMENT_SUPPORTED_GLTF_EXTENSIONS as readonly string[]).includes(ext)) {
      out.push(diag('LIB-E007', at(`extension GLB ${ext} runtime chưa hỗ trợ.`),
        'Export không extension nén/lạ; hỗ trợ mới cần decoder + test.'));
    }
  }
  if (el.glb.path.includes('..') || el.glb.path.startsWith('/')) {
    out.push(diag('LIB-E007', at(`glb.path ${el.glb.path} không tương đối trong pack.`),
      'glb.path tương đối trong pack, không .. hay tuyệt đối.'));
  }
  if (opts.actualGlb) {
    const a = opts.actualGlb;
    if (a.sha256 !== el.glb.sha256 || a.triangles !== el.glb.triangles || a.bytes !== el.glb.bytes) {
      out.push(diag('LIB-E007', at('sha256/tam giác/byte GLB thật lệch khai báo element.'),
        'Pipeline ghi lại số đo thật vào element.yaml; không sửa tay cho khớp.'));
    }
  }

  // Behavior/processLayers.
  const behaviorIds = new Set<string>();
  for (const b of el.behaviors) {
    if (behaviorIds.has(b.id)) {
      out.push(diag('LIB-E008', at(`behavior ${b.id} trùng.`), 'Behavior id duy nhất.'));
    }
    behaviorIds.add(b.id);
    if (!nodeNames.has(b.node)) {
      out.push(diag('LIB-E008', at(`behavior ${b.id} trỏ node ${b.node} không tồn tại.`),
        'Behavior.node phải là node đã khai.'));
    }
    const roles = b.kind === 'stateColor' ? b.roles : [b.role];
    for (const role of roles) {
      if (!signalRoles.has(role)) {
        out.push(diag('LIB-E008', at(`behavior ${b.id} đọc role ${role} chưa khai trong signals.`),
          'Khai role trong signals trước; behavior chỉ đọc role đã khai.'));
      }
    }
    if (b.kind === 'rotate') {
      const speed = b.displaySpeedDegS;
      if (speed !== undefined && speed > ELEMENT_MAX_DISPLAY_SPEED_DEG_S) {
        out.push(diag('LIB-E008', at(`displaySpeedDegS ${String(speed)} vượt trần 3600 °/s.`),
          'Hạ tốc độ hiển thị hoặc dùng displayScale có nhãn.'));
      }
      if (el.archetypes.includes('R3') && (b.displayScale === undefined || !b.label)) {
        out.push(diag('LIB-E008', at('archetype R3 rotate thiếu displayScale/label hệ số.'),
          'Quay chậm bắt buộc displayScale + label vd "hiển thị ×20".'));
      }
    }
    if ((b.kind === 'translate' || b.kind === 'fill') && b.inputMin >= b.inputMax) {
      out.push(diag('LIB-E008', at(`behavior ${b.id} inputMin ≥ inputMax.`),
        'Dải input phải min < max; ngoài dải bị cô lập, không clamp.'));
    }
    if (b.kind === 'reciprocate' && !isUnit(b.axis)) {
      out.push(diag('LIB-E008', at(`behavior ${b.id} axis không đơn vị.`), 'Chuẩn hóa axis.'));
    }
    if (b.kind === 'translate' && !isUnit(b.axis)) {
      out.push(diag('LIB-E008', at(`behavior ${b.id} axis không đơn vị.`), 'Chuẩn hóa axis.'));
    }
  }
  for (const layer of el.processLayers) {
    if ('role' in layer.source && !signalRoles.has(layer.source.role)) {
      out.push(diag('LIB-E008', at(`processLayer ${layer.id} đọc role ${layer.source.role} chưa khai.`),
        'Khai role trong signals hoặc dùng processVar.'));
    }
    if (layer.legend.range[0] >= layer.legend.range[1]) {
      out.push(diag('LIB-E008', at(`processLayer ${layer.id} legend range min ≥ max.`),
        'Legend range min < max, kèm unit.'));
    }
  }

  // Provenance/lifecycle/tag dự án.
  if (el.provenance.source === 'blender-pipeline' && !el.provenance.build) {
    out.push(diag('LIB-E009', at('provenance blender-pipeline thiếu build-meta.'),
      'Khai build {blender, scriptSha256, partsSha256, host} từ pipeline.'));
  }
  if (el.lifecycle === 'standard' && opts.reviewApproved !== true) {
    out.push(diag('LIB-E009', at('lifecycle standard nhưng chưa có biên bản duyệt golden owner (K1).'),
      'Giữ review cho tới khi owner duyệt; agent không tự ghi duyệt.'));
  }
  const strings: string[] = [el.id, el.glb.path, ...el.nodes.map((n) => n.name)];
  for (const s of strings) {
    if (TAG_LIKE_RE.test(s)) {
      out.push(diag('LIB-E010', at(`chuỗi "${s}" giống tag dự án trong element.`),
        'Element chỉ chứa role; tag dự án thuộc binding instance, không vào thư viện.'));
    }
  }
  return out;
}

export type ElementEvalResult =
  | { ok: true; value: number }
  | { ok: false; code: 'LIB-E008'; message: string };

const badInput = (message: string): ElementEvalResult => ({ ok: false, code: 'LIB-E008', message });

/** Góc node con theo coupling: góc gốc × ratio (tính tay: 120° × −0,5 = −60°). */
export function couplingAngleDeg(rootAngleDeg: number, ratio: number): ElementEvalResult {
  if (!Number.isFinite(rootAngleDeg) || !Number.isFinite(ratio) || ratio === 0 || Math.abs(ratio) > 100) {
    return badInput('couplingAngleDeg: góc/ratio không hợp lệ, behavior cô lập.');
  }
  return { ok: true, value: rootAngleDeg * ratio };
}

/** Reciprocate tất định theo sim time: offset tam giác trong [0, strokeM]. */
export function reciprocateOffsetM(
  simTimeMs: number, strokeM: number, periodS: number, enabled: boolean,
): ElementEvalResult {
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0 || !(strokeM > 0) || !(periodS > 0)) {
    return badInput('reciprocateOffsetM: simTime/stroke/period không hợp lệ, behavior cô lập.');
  }
  if (!enabled) return { ok: true, value: 0 };
  const phase = (simTimeMs / 1000 / periodS) % 1;
  const tri = phase < 0.5 ? phase * 2 : 2 - phase * 2;
  return { ok: true, value: tri * strokeM };
}

/** Fill/translate/temperature: ngoài dải → cô lập, không clamp im lặng. */
export function normalizedInRange(value: number, min: number, max: number): ElementEvalResult {
  if (!Number.isFinite(value) || !(min < max) || value < min || value > max) {
    return badInput(`normalizedInRange: giá trị ${String(value)} ngoài dải [${String(min)}, ${String(max)}], behavior cô lập.`);
  }
  return { ok: true, value: (value - min) / (max - min) };
}

/** Chiều dài assembly T2: start + repeat×n + fit + end (tính tay 1+2×3+1=8 m). */
export function assemblyLengthM(
  modules: ElementAssembly['modules'], repeatCount: number,
): ElementEvalResult {
  if (!Number.isInteger(repeatCount) || repeatCount < 0) {
    return badInput('assemblyLengthM: repeatCount phải nguyên ≥ 0.');
  }
  let total = 0;
  for (const m of modules) total += m.role === 'repeat' ? m.lengthM * repeatCount : m.lengthM;
  return { ok: true, value: total };
}

/** Snapshot đóng băng element v1: khóa schema + ngân sách + archetype. */
export const ELEMENT_V1_SNAPSHOT = {
  schemaVersion: ELEMENT_SCHEMA_VERSION,
  archetypes: [...elementArchetypeSchema.options],
  budget: { ...ELEMENT_BUDGET },
  maxDisplaySpeedDegS: ELEMENT_MAX_DISPLAY_SPEED_DEG_S,
  supportedExtensions: [...ELEMENT_SUPPORTED_GLTF_EXTENSIONS],
  lifecycle: ['draft', 'review', 'standard'],
} as const;
