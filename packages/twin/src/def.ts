// twin.yaml def: parse strict + scene nhiều model/behavior semantic
// + model ref + mặc định scene + lọc vai — @vcs/twin (P6.6.1 Q1/Q2 +
// P6.6.2 Q1–Q3). Lọc internal (node/instance/behavior) ở đây là hàm
// thuần dùng bởi server DTO (trainee/witness không nhận mục
// internal); web không tự lọc thay server.

import {
  twinDefSchema,
  twinDiag,
  type Diagnostic,
  type Role,
  type TwinBehaviorDef,
  type TwinDef,
  type TwinModelInstanceDef,
  type TwinNodeDef,
  type TwinResolvedNodeDto,
  type TwinResolvedColors,
  type TwinResolvedSceneDto,
} from '@vcs/schemas';
import { twinBehaviorProperty } from './behavior.js';
import { parseTwinYamlWithSchema } from './yaml-safe.js';

export const TWIN_REL_PATH = 'twin/twin.yaml';

export const DEFAULT_TWIN_COLORS: TwinResolvedColors = {
  run: '#2e9e5b',
  stop: '#8a919c',
  fault: '#d64541',
  warn: '#e0a100',
  unknown: '#5b7fa6',
  unbound: '#b0b6bf',
};

export interface ParseTwinDefResult {
  def?: TwinDef;
  diagnostics: Diagnostic[];
}

/**
 * Danh sách instance đã chuẩn hóa: dạng một model P6.6.1
 * `scene.model` = instance `main`; dạng mới `scene.models[]` giữ
 * nguyên thứ tự khai. Def chưa qua parseTwinDef (khai cả hai/vắng cả
 * hai) trả models[] nếu có, else instance main từ model nếu có.
 */
export function twinModelInstances(def: TwinDef): TwinModelInstanceDef[] {
  if (def.scene.models !== undefined) return def.scene.models;
  if (def.scene.model !== undefined) {
    return [
      {
        id: 'main',
        model: def.scene.model,
        ...(def.scene.modelSha256 !== undefined
          ? { sha256: def.scene.modelSha256 }
          : {}),
      },
    ];
  }
  return [];
}

/** Instance id hiệu lực của node (mặc định instance đầu khi một model). */
export function twinNodeInstanceId(def: TwinDef, node: TwinNodeDef): string | undefined {
  if (node.modelInstance !== undefined) return node.modelInstance;
  const instances = twinModelInstances(def);
  return instances.length === 1 ? instances[0]?.id : undefined;
}

/**
 * Parse twin.yaml strict + semantic schema không bắt được: scene
 * model/models XOR + instance id trùng (TWN-E007), node id trùng
 * toàn cục (TWN-E001), node trỏ instance không tồn tại/mơ hồ nhiều
 * instance (TWN-E007), behavior id trùng/node đích/XOR/khoảng
 * input/xung đột cùng node+property (TWN-E008). Lỗi bất kỳ là def
 * không dùng được — không render/ghi một phần.
 */
export function parseTwinDef(yaml: string, file: string = TWIN_REL_PATH): ParseTwinDefResult {
  const parsed = parseTwinYamlWithSchema(yaml, file, twinDefSchema);
  if (parsed.value === undefined) return { diagnostics: parsed.diagnostics };
  const def = parsed.value;
  const diagnostics: Diagnostic[] = [];
  const hasModel = def.scene.model !== undefined;
  const hasModels = def.scene.models !== undefined;
  if (hasModel === hasModels) {
    diagnostics.push(
      twinDiag(
        'TWN-E007',
        hasModel
          ? `'${file}' scene khai cả model lẫn models[] — chọn một dạng: scene.model (một model) hoặc scene.models[] (nhiều instance)`
          : `'${file}' scene thiếu model/models[] — khai scene.model hoặc scene.models[] instance`,
        file,
      ),
    );
  }
  if (def.scene.modelSha256 !== undefined && !hasModel) {
    diagnostics.push(
      twinDiag(
        'TWN-E007',
        `'${file}' scene.modelSha256 chỉ dùng với scene.model; scene.models[] pin sha256 từng instance`,
        file,
      ),
    );
  }
  const instances = twinModelInstances(def);
  const instanceIds = new Map<string, number>();
  instances.forEach((inst, i) => {
    const prev = instanceIds.get(inst.id);
    if (prev !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E007',
          `'${file}' instance id '${inst.id}' trùng ở scene.models[${String(prev)}] và scene.models[${String(i)}] — instance id phải duy nhất toàn scene`,
          file,
        ),
      );
    } else {
      instanceIds.set(inst.id, i);
    }
  });
  const seen = new Map<string, number>();
  def.nodes.forEach((node, i) => {
    const prev = seen.get(node.id);
    if (prev !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E001',
          `'${file}' node id '${node.id}' trùng ở nodes[${String(prev)}] và nodes[${String(i)}] — id phải duy nhất toàn cục (kể cả giữa các model) để binding/Problems trỏ đúng`,
          file,
        ),
      );
    } else {
      seen.set(node.id, i);
    }
    if (node.modelInstance !== undefined && !instanceIds.has(node.modelInstance)) {
      diagnostics.push(
        twinDiag(
          'TWN-E007',
          `'${file}' node '${node.id}' modelInstance '${node.modelInstance}' không tồn tại trong scene (instance: ${instances.map((x) => x.id).join(', ') || 'không có'})`,
          file,
        ),
      );
    } else if (
      node.modelInstance === undefined &&
      node.modelNode !== undefined &&
      instances.length > 1
    ) {
      diagnostics.push(
        twinDiag(
          'TWN-E007',
          `'${file}' node '${node.id}' có modelNode '${node.modelNode}' nhưng scene có ${String(instances.length)} instance mà node không khai modelInstance — khai tường minh instance chứa node, twin không đoán instance đầu`,
          file,
        ),
      );
    }
  });
  const nodeIds = new Set(def.nodes.map((n) => n.id));
  const behaviorIds = new Map<string, number>();
  const propertyOwner = new Map<string, string>();
  (def.behaviors ?? []).forEach((behavior, i) => {
    const prev = behaviorIds.get(behavior.id);
    if (prev !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E008',
          `'${file}' behavior id '${behavior.id}' trùng ở behaviors[${String(prev)}] và behaviors[${String(i)}]`,
          file,
        ),
      );
    } else {
      behaviorIds.set(behavior.id, i);
    }
    if (!nodeIds.has(behavior.node)) {
      diagnostics.push(
        twinDiag(
          'TWN-E008',
          `'${file}' behavior '${behavior.id}' trỏ node '${behavior.node}' không tồn tại trong twin.yaml`,
          file,
        ),
      );
    }
    if (behavior.kind === 'rotate') {
      const sources =
        (behavior.speedDegPerSec !== undefined ? 1 : 0) +
        (behavior.tag !== undefined ? 1 : 0);
      if (sources !== 1) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `'${file}' behavior '${behavior.id}' rotate phải khai đúng một trong speedDegPerSec/tag tốc độ`,
            file,
          ),
        );
      }
      if (behavior.scaleDegPerSecPerUnit !== undefined) {
        if (behavior.tag === undefined) {
          diagnostics.push(
            twinDiag(
              'TWN-E008',
              `'${file}' behavior '${behavior.id}' khai scaleDegPerSecPerUnit nhưng không có tag tốc độ — scale chỉ nhân giá trị tag`,
              file,
            ),
          );
        } else if (
          !Number.isFinite(behavior.scaleDegPerSecPerUnit) ||
          behavior.scaleDegPerSecPerUnit === 0 ||
          Math.abs(behavior.scaleDegPerSecPerUnit) > 3600
        ) {
          diagnostics.push(
            twinDiag(
              'TWN-E008',
              `'${file}' behavior '${behavior.id}' scaleDegPerSecPerUnit ${String(behavior.scaleDegPerSecPerUnit)} phải khác 0 và |scale| ≤ 3600 (âm đảo chiều)`,
              file,
            ),
          );
        }
      }
      if (behavior.unit !== undefined && behavior.tag === undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `'${file}' behavior '${behavior.id}' khai unit nhưng không có tag tốc độ`,
            file,
          ),
        );
      }
    }
    if (
      behavior.kind === 'valve' ||
      behavior.kind === 'tankLevel' ||
      behavior.kind === 'translate'
    ) {
      if (!(behavior.inputMax > behavior.inputMin)) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `'${file}' behavior '${behavior.id}' inputMin ${String(behavior.inputMin)} phải < inputMax ${String(behavior.inputMax)}`,
            file,
          ),
        );
      }
    }
    if (
      behavior.kind === 'alarmBlink' ||
      behavior.kind === 'visibility' ||
      behavior.kind === 'hotspot'
    ) {
      const sources =
        (behavior.alarmId !== undefined ? 1 : 0) + (behavior.tag !== undefined ? 1 : 0);
      if (sources !== 1) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `'${file}' behavior '${behavior.id}' ${behavior.kind} phải khai đúng một trong alarmId/tag Bool`,
            file,
          ),
        );
      }
    }
    if (behavior.kind === 'label') {
      const placeholders = behavior.template.split('{value}').length - 1;
      if (placeholders !== 1) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `'${file}' behavior '${behavior.id}' label template phải chứa đúng một {value} (thấy ${String(placeholders)}) — template là text thuần, không biểu thức/HTML`,
            file,
          ),
        );
      }
    }
    const propertyKey = `${behavior.node}\u0000${twinBehaviorProperty(behavior)}`;
    const owner = propertyOwner.get(propertyKey);
    if (owner !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E008',
          `'${file}' behavior '${behavior.id}' xung đột với behavior '${owner}' cùng node '${behavior.node}' property ${twinBehaviorProperty(behavior)} — từ chối khai báo xung đột, gộp hoặc bỏ một behavior (twin không chọn thắng lặng)`,
          file,
        ),
      );
    } else {
      propertyOwner.set(propertyKey, behavior.id);
    }
  });
  if (diagnostics.length > 0) return { diagnostics };
  return { def, diagnostics: [] };
}

export type TwinModelRef =
  | { kind: 'project'; path: string }
  | { kind: 'pack'; packId: string; path: string }
  | { kind: 'packRelative'; path: string };

const PACK_ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;

function safeRelativeGlbPath(path: string): boolean {
  if (path === '' || path.length > 512) return false;
  if (path.includes('\\') || path.includes(':') || path.startsWith('/')) return false;
  if (!path.toLowerCase().endsWith('.glb')) return false;
  return path
    .split('/')
    .every((seg) => seg !== '' && seg !== '.' && seg !== '..' && !/[. ]$/.test(seg));
}

/**
 * Giải model ref theo ngữ cảnh. Dự án: `twin/models/*.glb` (dưới
 * twin/) hoặc `pack:<id>/<path>.glb`. Trong pack: đường tương đối
 * trong chính pack. Mọi dạng khác TWN-E006 — không đoán đường dẫn.
 */
export function parseTwinModelRef(
  ref: string,
  context: 'project' | 'pack',
  file: string = TWIN_REL_PATH,
): { modelRef?: TwinModelRef; diagnostics: Diagnostic[] } {
  const reject = (why: string): { diagnostics: Diagnostic[] } => ({
    diagnostics: [twinDiag('TWN-E006', `'${file}' model ref '${ref}': ${why}`, file)],
  });
  if (context === 'pack') {
    if (ref.startsWith('pack:')) {
      return reject('twin.yaml trong pack chỉ tham chiếu model tương đối trong chính pack');
    }
    if (!safeRelativeGlbPath(ref)) {
      return reject('phải là đường tương đối .glb trong pack (không tuyệt đối/traversal/backslash)');
    }
    return { modelRef: { kind: 'packRelative', path: ref }, diagnostics: [] };
  }
  if (ref.startsWith('pack:')) {
    const rest = ref.slice('pack:'.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) return reject('dạng pack:<pack-id>/<path>.glb');
    const packId = rest.slice(0, slash);
    const path = rest.slice(slash + 1);
    if (!PACK_ID_RE.test(packId)) return reject(`pack id '${packId}' không hợp lệ`);
    if (!safeRelativeGlbPath(path)) {
      return reject('đường trong pack phải là .glb tương đối an toàn (không traversal/backslash)');
    }
    return { modelRef: { kind: 'pack', packId, path }, diagnostics: [] };
  }
  if (!ref.startsWith('twin/') || !safeRelativeGlbPath(ref)) {
    return reject('model dự án phải nằm dưới twin/ (vd twin/models/motor.glb) hoặc pack:<id>/<path>.glb');
  }
  return { modelRef: { kind: 'project', path: ref }, diagnostics: [] };
}

/** Vai được thấy mục internal: chỉ engineer + instructor. */
export function canSeeTwinInternal(role: Role): boolean {
  return role === 'engineer' || role === 'instructor';
}

/** Id/ref internal của def (node + instance + behavior + model ref). */
export function twinInternalIds(def: TwinDef): {
  nodeIds: Set<string>;
  instanceIds: Set<string>;
  behaviorIds: Set<string>;
  modelRefs: Set<string>;
  tags: Set<string>;
} {
  const instances = twinModelInstances(def);
  const internalInstances = instances.filter((i) => i.internal === true);
  const instanceIds = new Set(internalInstances.map((i) => i.id));
  const nodeIds = new Set<string>();
  const tags = new Set<string>();
  for (const node of def.nodes) {
    const instanceId = twinNodeInstanceId(def, node);
    if (node.internal === true || (instanceId !== undefined && instanceIds.has(instanceId))) {
      nodeIds.add(node.id);
      if (node.tag !== undefined) tags.add(node.tag);
    }
  }
  const behaviorIds = new Set<string>();
  for (const behavior of def.behaviors ?? []) {
    if (behavior.internal === true || nodeIds.has(behavior.node)) {
      behaviorIds.add(behavior.id);
      if ('tag' in behavior && behavior.tag !== undefined) tags.add(behavior.tag);
      if (behavior.kind === 'rotate' && behavior.enableTag !== undefined) {
        tags.add(behavior.enableTag);
      }
    }
  }
  return {
    nodeIds,
    instanceIds,
    behaviorIds,
    modelRefs: new Set(internalInstances.map((i) => i.model)),
    tags,
  };
}

function resolveTransform(
  transform: TwinModelInstanceDef['transform'],
): { position: [number, number, number]; rotationDeg: [number, number, number]; scale: [number, number, number] } {
  return {
    position: transform?.position ?? [0, 0, 0],
    rotationDeg: transform?.rotationDeg ?? [0, 0, 0],
    scale: transform?.scale ?? [1, 1, 1],
  };
}

/**
 * Scene DTO đã điền mặc định camera/ánh sáng/màu + instance vai
 * được thấy (internal lọc cho trainee/witness, kể cả trường tương
 * thích `model` là instance đầu vai được thấy — không lộ ref
 * internal). Server bổ sung sha256/source hiện hành từng instance.
 */
export function resolveTwinScene(
  def: TwinDef,
  role: Role = 'engineer',
): TwinResolvedSceneDto {
  const seeInternal = canSeeTwinInternal(role);
  const models = twinModelInstances(def)
    .filter((inst) => seeInternal || inst.internal !== true)
    .map((inst) => ({
      id: inst.id,
      model: inst.model,
      ...(inst.sha256 !== undefined ? { pinnedSha256: inst.sha256 } : {}),
      transform: resolveTransform(inst.transform),
      ...(inst.internal === true ? { internal: true } : {}),
    }));
  return {
    model: models[0]?.model ?? '',
    models,
    background: def.scene.background ?? '#eef1f5',
    camera: {
      position: def.scene.camera?.position ?? [6, 4.5, 8],
      target: def.scene.camera?.target ?? [0, 0.8, 0],
      fov: def.scene.camera?.fov ?? 45,
    },
    lights: {
      ambient: def.scene.lights?.ambient ?? 0.9,
      directional: def.scene.lights?.directional ?? 1.6,
      directionalPosition: def.scene.lights?.directionalPosition ?? [5, 8, 4],
    },
    colors: {
      run: def.scene.colors?.run ?? DEFAULT_TWIN_COLORS.run,
      stop: def.scene.colors?.stop ?? DEFAULT_TWIN_COLORS.stop,
      fault: def.scene.colors?.fault ?? DEFAULT_TWIN_COLORS.fault,
      warn: def.scene.colors?.warn ?? DEFAULT_TWIN_COLORS.warn,
      unknown: def.scene.colors?.unknown ?? DEFAULT_TWIN_COLORS.unknown,
      unbound: def.scene.colors?.unbound ?? DEFAULT_TWIN_COLORS.unbound,
    },
    measure: {
      metersPerUnit: def.scene.measure?.metersPerUnit ?? 1,
      unit: def.scene.measure?.unit ?? 'm',
    },
  };
}

export function nodeIsBound(node: TwinNodeDef): boolean {
  return node.equipment !== undefined || node.tag !== undefined || node.alarmId !== undefined;
}

/**
 * Node DTO đã lọc theo vai: node internal hoặc thuộc instance
 * internal bị loại hẳn cho trainee/witness; internalNote chỉ
 * engineer/instructor. Hàng rào DTO phía server — web nhận gì hiện nấy.
 */
export function twinNodesForRole(
  def: TwinDef,
  role: Role,
): TwinResolvedNodeDto[] {
  const sceneColors = resolveTwinScene(def, role).colors;
  const seeInternal = canSeeTwinInternal(role);
  const internal = twinInternalIds(def);
  const out: TwinResolvedNodeDto[] = [];
  for (const node of def.nodes) {
    if (!seeInternal && internal.nodeIds.has(node.id)) continue;
    const instanceId = twinNodeInstanceId(def, node);
    out.push({
      id: node.id,
      ...(node.label !== undefined ? { label: node.label } : {}),
      ...(instanceId !== undefined && node.modelNode !== undefined
        ? { modelInstance: instanceId }
        : node.modelInstance !== undefined
          ? { modelInstance: node.modelInstance }
          : {}),
      ...(node.modelNode !== undefined ? { modelNode: node.modelNode } : {}),
      ...(node.equipment !== undefined ? { equipment: node.equipment } : {}),
      ...(node.tag !== undefined ? { tag: node.tag } : {}),
      ...(node.alarmId !== undefined ? { alarmId: node.alarmId } : {}),
      ...(node.unit !== undefined ? { unit: node.unit } : {}),
      ...(node.stateRule !== undefined ? { stateRule: node.stateRule } : {}),
      ...(node.transform !== undefined
        ? {
            transform: {
              ...(node.transform.position !== undefined
                ? { position: node.transform.position }
                : {}),
              ...(node.transform.rotationDeg !== undefined
                ? { rotationDeg: node.transform.rotationDeg }
                : {}),
              ...(node.transform.scale !== undefined
                ? { scale: node.transform.scale }
                : {}),
            },
          }
        : {}),
      colors: {
        run: node.colors?.run ?? sceneColors.run,
        stop: node.colors?.stop ?? sceneColors.stop,
        fault: node.colors?.fault ?? sceneColors.fault,
        warn: node.colors?.warn ?? sceneColors.warn,
        unknown: node.colors?.unknown ?? sceneColors.unknown,
        unbound: node.colors?.unbound ?? sceneColors.unbound,
      },
      decorative: node.decorative === true,
      ...(node.internal === true ? { internal: true } : {}),
      ...(node.note !== undefined ? { note: node.note } : {}),
      ...(seeInternal && node.internalNote !== undefined
        ? { internalNote: node.internalNote }
        : {}),
      bound: nodeIsBound(node),
    });
  }
  return out;
}

/**
 * Behavior DTO đã lọc theo vai: behavior internal/trên node
 * internal/thuộc instance internal bị loại cho trainee/witness.
 */
export function twinBehaviorsForRole(def: TwinDef, role: Role): TwinBehaviorDef[] {
  if (canSeeTwinInternal(role)) return [...(def.behaviors ?? [])];
  const internal = twinInternalIds(def);
  return (def.behaviors ?? []).filter((b) => !internal.behaviorIds.has(b.id));
}

/**
 * Lọc diagnostics nhắc mục internal khỏi DTO vai không đủ quyền
 * (node/instance/behavior id, model ref internal, tag internal).
 * Ngân sách tổng TWN-E004 khi def có internal được thay thông báo
 * chung (số tổng gồm phần internal không lộ độ lớn phần ẩn).
 * Problems toàn cục phía server cũng dùng hàm này (lọc như trainee).
 */
export function filterTwinDiagnosticsForRole(
  diagnostics: readonly Diagnostic[],
  def: TwinDef | undefined,
  role: Role,
): Diagnostic[] {
  if (canSeeTwinInternal(role)) return [...diagnostics];
  if (def === undefined) {
    // Def hỏng: message parse có thể chứa id internal/snippet YAML
    // (internalNote) mà không biết id nào để lọc — vai thấp chỉ nhận
    // mã + thông báo chung, chi tiết dành engineer/instructor.
    return diagnostics.map((d) =>
      twinDiag(
        d.code,
        'twin.yaml/model không hợp lệ — chi tiết chẩn đoán chỉ engineer/instructor xem (lọc nội dung internal)',
        d.file,
      ),
    );
  }
  const internal = twinInternalIds(def);
  const hasInternal =
    internal.nodeIds.size > 0 || internal.instanceIds.size > 0 || internal.behaviorIds.size > 0;
  if (!hasInternal) return [...diagnostics];
  const needles = [
    ...[...internal.nodeIds].map((id) => `'${id}'`),
    ...[...internal.instanceIds].map((id) => `'${id}'`),
    ...[...internal.behaviorIds].map((id) => `'${id}'`),
    ...internal.modelRefs,
  ];
  const out: Diagnostic[] = [];
  for (const d of diagnostics) {
    if (d.code === 'TWN-E004') {
      out.push(
        twinDiag(
          d.code,
          'scene twin vượt ngân sách cứng tổng — chi tiết số đo chỉ engineer/instructor xem (lọc nội dung internal)',
          d.file,
        ),
      );
      continue;
    }
    if (needles.some((needle) => needle !== '' && d.message.includes(needle))) continue;
    out.push(d);
  }
  return out;
}
