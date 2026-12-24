// Mapping editor lõi thuần — @vcs/twin (P6.6.2 Q1). Gợi ý theo tên
// chỉ đề xuất xếp hạng tất định, KHÔNG tự gán: áp dụng chỉ khi host
// nhận xác nhận tường minh của engineer rồi gọi applyTwinMappingYaml
// + validate toàn bộ trước ghi etag. Không LLM/mạng trong gợi ý.

import { isMap, isSeq, parseDocument } from 'yaml';
import {
  TWIN_UNIT_RE,
  twinDiag,
  type Diagnostic,
  type TwinDef,
  type TwinMappingAssignment,
  type TwinMappingSuggestionDto,
  type TwinNodeDef,
} from '@vcs/schemas';
import { resolveTwinBindings, type TwinCatalog, type TwinStatsByInstance } from './binding.js';
import { TWIN_REL_PATH, twinModelInstances } from './def.js';
import type { GlbStats } from './glb.js';

/** Chuẩn hóa tên để khớp: lowercase, bỏ dấu, token [a-z0-9]+. */
export function twinNameTokens(name: string): string[] {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
  return normalized.split(/[^a-z0-9]+/).filter((t) => t !== '');
}

function suggestionScore(
  nodeKeys: string[][],
  target: string,
): { score: number; reason: TwinMappingSuggestionDto['reason'] } | undefined {
  const targetTokens = twinNameTokens(target);
  if (targetTokens.length === 0) return undefined;
  const targetJoined = targetTokens.join('');
  let best: { score: number; reason: TwinMappingSuggestionDto['reason'] } | undefined;
  const consider = (score: number, reason: TwinMappingSuggestionDto['reason']): void => {
    if (best === undefined || score > best.score) best = { score, reason };
  };
  for (const keyTokens of nodeKeys) {
    if (keyTokens.length === 0) continue;
    const keyJoined = keyTokens.join('');
    if (keyJoined === targetJoined) consider(100, 'exact');
    else if (
      targetJoined.startsWith(keyJoined) ||
      keyJoined.startsWith(targetJoined)
    ) {
      consider(80, 'prefix');
    } else if (keyTokens.every((t) => targetTokens.includes(t))) {
      consider(60, 'token');
    } else if (keyTokens.some((t) => targetTokens.includes(t))) {
      consider(40, 'partial');
    }
  }
  return best;
}

/**
 * Gợi ý thiết bị/tag cho một node theo id/label/modelNode, xếp điểm
 * giảm dần rồi kind/tên tăng dần (tất định), trần 10 mỗi loại.
 * Chỉ đề xuất — hàm này không đổi def/YAML/trạng thái nào.
 */
export function suggestTwinMappings(
  node: Pick<TwinNodeDef, 'id' | 'label' | 'modelNode'>,
  catalog: TwinCatalog,
): TwinMappingSuggestionDto[] {
  const labelText =
    node.label === undefined
      ? undefined
      : typeof node.label === 'string'
        ? node.label
        : node.label.vi;
  const keys = [node.id, labelText, node.modelNode]
    .filter((v): v is string => v !== undefined)
    .map(twinNameTokens);
  const out: TwinMappingSuggestionDto[] = [];
  const collect = (kind: 'equipment' | 'tag', targets: string[]): void => {
    const scored: TwinMappingSuggestionDto[] = [];
    for (const target of targets) {
      const scoredTarget = suggestionScore(keys, target);
      if (scoredTarget !== undefined) {
        scored.push({ kind, target, score: scoredTarget.score, reason: scoredTarget.reason });
      }
    }
    scored.sort(
      (a, b) => b.score - a.score || (a.target < b.target ? -1 : a.target > b.target ? 1 : 0),
    );
    out.push(...scored.slice(0, 10));
  };
  collect('equipment', catalog.equipment.map((e) => e.id));
  collect('tag', catalog.tags.map((t) => t.name));
  out.sort(
    (a, b) =>
      b.score - a.score ||
      (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) ||
      (a.target < b.target ? -1 : a.target > b.target ? 1 : 0),
  );
  return out;
}

/** Node nháp sau gán: vắng = giữ, null = xóa, giá trị = đặt. */
export function applyTwinMappingToNode(
  node: TwinNodeDef,
  assignment: TwinMappingAssignment,
): TwinNodeDef {
  const draft: TwinNodeDef = { ...node };
  if (assignment.equipment !== undefined) {
    if (assignment.equipment === null) delete draft.equipment;
    else draft.equipment = assignment.equipment;
  }
  if (assignment.tag !== undefined) {
    if (assignment.tag === null) delete draft.tag;
    else draft.tag = assignment.tag;
  }
  if (assignment.alarmId !== undefined) {
    if (assignment.alarmId === null) delete draft.alarmId;
    else draft.alarmId = assignment.alarmId;
  }
  if (assignment.unit !== undefined) {
    if (assignment.unit === null) delete draft.unit;
    else draft.unit = assignment.unit;
  }
  if (assignment.stateRule !== undefined) {
    if (assignment.stateRule === null) delete draft.stateRule;
    else draft.stateRule = assignment.stateRule;
  }
  if (assignment.modelInstance !== undefined) {
    if (assignment.modelInstance === null) delete draft.modelInstance;
    else draft.modelInstance = assignment.modelInstance;
  }
  if (assignment.modelNode !== undefined) {
    if (assignment.modelNode === null) delete draft.modelNode;
    else draft.modelNode = assignment.modelNode;
  }
  return draft;
}

/**
 * Validate gán mapping một node (preview, không ghi): đích/đơn vị/
 * loại/modelNode trong đúng instance theo catalog + stats thật.
 * Chỉ diagnostic của node đó (lỗi node khác không chặn preview;
 * khi lưu host validate toàn bộ def trước ghi).
 */
export function validateTwinMappingAssignment(
  def: TwinDef,
  nodeId: string,
  assignment: TwinMappingAssignment,
  catalog: TwinCatalog,
  stats: GlbStats | TwinStatsByInstance | undefined,
  file: string = TWIN_REL_PATH,
): { diagnostics: Diagnostic[]; draftNode?: TwinNodeDef } {
  const node = def.nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    return {
      diagnostics: [
        twinDiag('TWN-E005', `mapping node '${nodeId}' không tồn tại trong twin.yaml`, file),
      ],
    };
  }
  const draftNode = applyTwinMappingToNode(node, assignment);
  // Kiểm tường minh phần resolveTwinBindings không thấy: instance
  // ghost/mơ hồ làm stats instance undefined nên binding modelNode
  // bị bỏ qua lặng, unit sai định dạng schema chỉ bắt khi parse YAML
  // lúc ghi — preview xanh giả cả hai (gate P6.6.2). Cùng mã/thông
  // điệp parseTwinDef (TWN-E007 instance, TWN-E005 đơn vị).
  const explicit: Diagnostic[] = [];
  const instances = twinModelInstances(def);
  if (
    draftNode.modelInstance !== undefined &&
    !instances.some((inst) => inst.id === draftNode.modelInstance)
  ) {
    explicit.push(
      twinDiag(
        'TWN-E007',
        `'${file}' node '${nodeId}' modelInstance '${draftNode.modelInstance}' không tồn tại trong scene (instance: ${instances.map((x) => x.id).join(', ') || 'không có'})`,
        file,
      ),
    );
  } else if (
    draftNode.modelInstance === undefined &&
    draftNode.modelNode !== undefined &&
    instances.length > 1
  ) {
    explicit.push(
      twinDiag(
        'TWN-E007',
        `'${file}' node '${nodeId}' có modelNode '${draftNode.modelNode}' nhưng scene có ${String(instances.length)} instance mà node không khai modelInstance — khai tường minh instance chứa node, twin không đoán instance đầu`,
        file,
      ),
    );
  }
  if (draftNode.modelNode === '') {
    explicit.push(
      twinDiag(
        'TWN-E005',
        `node twin '${nodeId}' modelNode rỗng — khai tên node trong GLB hoặc xóa modelNode (node procedural)`,
        file,
      ),
    );
  }
  if (draftNode.unit !== undefined && !TWIN_UNIT_RE.test(draftNode.unit)) {
    explicit.push(
      twinDiag(
        'TWN-E005',
        `node twin '${nodeId}' khai unit '${draftNode.unit}' sai định dạng đơn vị — dùng đơn vị kỹ thuật như rpm, bar, %, m (tối đa 32 ký tự, bắt đầu bằng chữ/%/°) hoặc xóa unit`,
        file,
      ),
    );
  }
  const draftDef: TwinDef = {
    ...def,
    nodes: def.nodes.map((n) => (n.id === nodeId ? draftNode : n)),
    // Behavior đích không đổi theo mapping node; bỏ khỏi preview để
    // lỗi behavior cũ không che lỗi gán đang xem.
    behaviors: [],
  };
  const diagnostics = [
    ...explicit,
    ...resolveTwinBindings(draftDef, catalog, stats, file).filter((d) =>
      d.message.includes(`'${nodeId}'`),
    ),
  ];
  return { diagnostics, draftNode };
}

/**
 * Áp gán vào twin.yaml giữ comment/format phần còn lại (yaml
 * Document edit đúng node đích). Đầu vào phải đã qua parseTwinDef
 * phía host; kết quả host parse + validate toàn bộ lại trước ghi.
 */
export function applyTwinMappingYaml(
  yaml: string,
  nodeId: string,
  assignment: TwinMappingAssignment,
  file: string = TWIN_REL_PATH,
): { yaml?: string; diagnostics: Diagnostic[] } {
  const doc = parseDocument(yaml, { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0 || !isMap(doc.contents)) {
    return {
      diagnostics: [
        twinDiag('TWN-E001', `'${file}' YAML không sửa mapping được — sửa YAML trước`, file),
      ],
    };
  }
  const nodes = doc.contents.get('nodes', true);
  if (!isSeq(nodes)) {
    return {
      diagnostics: [twinDiag('TWN-E001', `'${file}' thiếu nodes[] để gán mapping`, file)],
    };
  }
  for (const item of nodes.items) {
    if (!isMap(item)) continue;
    if (item.get('id') !== nodeId) continue;
    const fields: Array<[keyof TwinMappingAssignment, string]> = [
      ['equipment', 'equipment'],
      ['tag', 'tag'],
      ['alarmId', 'alarmId'],
      ['unit', 'unit'],
      ['stateRule', 'stateRule'],
      ['modelInstance', 'modelInstance'],
      ['modelNode', 'modelNode'],
    ];
    for (const [key, field] of fields) {
      const value = assignment[key];
      if (value === undefined) continue;
      if (value === null) item.delete(field);
      else item.set(field, doc.createNode(value));
    }
    return { yaml: doc.toString(), diagnostics: [] };
  }
  return {
    diagnostics: [
      twinDiag('TWN-E005', `mapping node '${nodeId}' không tồn tại trong '${file}'`, file),
    ],
  };
}
