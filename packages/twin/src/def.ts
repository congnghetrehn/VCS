// twin.yaml def: parse strict + model ref + mặc định scene + lọc
// vai — @vcs/twin (P6.6.1 Q1/Q2). Lọc internal ở đây là hàm thuần
// dùng bởi server DTO (trainee/witness không nhận node/ghi chú
// internal); web không tự lọc thay server.

import {
  twinDefSchema,
  twinDiag,
  type Diagnostic,
  type Role,
  type TwinDef,
  type TwinNodeDef,
  type TwinResolvedNodeDto,
  type TwinResolvedColors,
  type TwinResolvedSceneDto,
} from '@vcs/schemas';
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

/** Parse twin.yaml strict + node id trùng (schema không bắt trùng). */
export function parseTwinDef(yaml: string, file: string = TWIN_REL_PATH): ParseTwinDefResult {
  const parsed = parseTwinYamlWithSchema(yaml, file, twinDefSchema);
  if (parsed.value === undefined) return { diagnostics: parsed.diagnostics };
  const diagnostics: Diagnostic[] = [];
  const seen = new Map<string, number>();
  parsed.value.nodes.forEach((node, i) => {
    const prev = seen.get(node.id);
    if (prev !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E001',
          `'${file}' node id '${node.id}' trùng ở nodes[${String(prev)}] và nodes[${String(i)}] — id phải duy nhất để binding/Problems trỏ đúng`,
          file,
        ),
      );
    } else {
      seen.set(node.id, i);
    }
  });
  if (diagnostics.length > 0) return { diagnostics };
  return { def: parsed.value, diagnostics: [] };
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

/** Scene DTO đã điền mặc định camera/ánh sáng/màu (một nguồn cho web). */
export function resolveTwinScene(def: TwinDef): TwinResolvedSceneDto {
  return {
    model: def.scene.model,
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
  };
}

export function nodeIsBound(node: TwinNodeDef): boolean {
  return node.equipment !== undefined || node.tag !== undefined || node.alarmId !== undefined;
}

/** Vai được thấy node/ghi chú internal: chỉ engineer + instructor. */
export function canSeeTwinInternal(role: Role): boolean {
  return role === 'engineer' || role === 'instructor';
}

/**
 * Node DTO đã lọc theo vai: internal node bị loại hẳn cho
 * trainee/witness; internalNote chỉ engineer/instructor. Đây là
 * hàng rào DTO phía server — web nhận gì hiện nấy.
 */
export function twinNodesForRole(
  def: TwinDef,
  role: Role,
): TwinResolvedNodeDto[] {
  const sceneColors = resolveTwinScene(def).colors;
  const seeInternal = canSeeTwinInternal(role);
  const out: TwinResolvedNodeDto[] = [];
  for (const node of def.nodes) {
    if (node.internal === true && !seeInternal) continue;
    out.push({
      id: node.id,
      ...(node.label !== undefined ? { label: node.label } : {}),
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
 * Lọc diagnostics nhắc id node internal khỏi DTO vai không đủ quyền
 * (thông báo binding của node ẩn không được lộ tên/id qua Problems
 * của màn twin; Problems toàn cục phía server cũng dùng hàm này
 * khi phục vụ trainee/witness — xem TwinService).
 */
export function filterTwinDiagnosticsForRole(
  diagnostics: readonly Diagnostic[],
  def: TwinDef | undefined,
  role: Role,
): Diagnostic[] {
  if (canSeeTwinInternal(role)) return [...diagnostics];
  if (def === undefined) {
    // Def hỏng: message parse có thể chứa id node internal/snippet
    // YAML (internalNote) mà không biết id nào để lọc — vai thấp chỉ
    // nhận mã + thông báo chung, chi tiết dành engineer/instructor.
    return diagnostics.map((d) =>
      twinDiag(
        d.code,
        'twin.yaml/model không hợp lệ — chi tiết chẩn đoán chỉ engineer/instructor xem (lọc nội dung internal)',
        d.file,
      ),
    );
  }
  const internalIds = def.nodes.filter((n) => n.internal === true).map((n) => n.id);
  if (internalIds.length === 0) return [...diagnostics];
  return diagnostics.filter(
    (d) => !internalIds.some((id) => d.message.includes(`'${id}'`) || d.message.includes(` ${id} `)),
  );
}
