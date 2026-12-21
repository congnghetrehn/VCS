// Lõi topology thiết bị thuần — @vcs/analysis (docs/specs/
// M6-webapp-spec.md/§7.2, P6.1.4; Q2/Q3 chốt A 2026-12-20): validate
// TOP-*, ancestors/descendants, gợi ý cạnh từ C&E/source link/tiền tố
// tên kèm bằng chứng, layout phân lớp theo material, parse/serialize
// plant/topology.yaml tất định byte-identical. Không I/O/đồng hồ/vendor;
// biên server/CLI cấp equipment/tags/C&E đã parse.
//
// Sequence (P6.3.2): `suggestTopologyEdges` nhận `sequences` và CHỈ gợi
// cạnh material từ materialPath khai báo — không suy dòng vật liệu từ
// start order (start ngược dòng, suy từ đó là đảo chiều vật liệu).

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  diag,
  topologyFileSchema,
  TOP_CATALOG,
  type Diagnostic,
  type EquipmentInstance,
  type TopologyEdge,
  type TopologyEdgeKind,
  type TopologyEvidence,
  type TopologyFile,
  type TopologyNode,
  type TopologySuggestion,
} from '@vcs/schemas';

export const TOPOLOGY_FILE = 'plant/topology.yaml';
export const TOPOLOGY_LAYOUT_DX = 280;
export const TOPOLOGY_LAYOUT_DY = 140;

function hint(code: string): string | undefined {
  return TOP_CATALOG.get(code)?.hint;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Id cạnh tất định từ đầu mút/loại (kí tự lạ → '_'). */
export function topologyEdgeId(
  from: string,
  to: string,
  kind: TopologyEdgeKind,
  viaTag?: string,
): string {
  const clean = (s: string): string => s.replace(/[^A-Za-z0-9_-]+/g, '_');
  const base = `${clean(from)}__${clean(to)}__${kind}`;
  return viaTag === undefined ? base : `${base}__${clean(viaTag)}`;
}

export interface ParseTopologyResult {
  file: TopologyFile;
  diagnostics: Diagnostic[];
}

/** Parse topology.yaml; thiếu/rỗng → file trống v1 không lỗi. */
export function parseTopologyFile(
  text: string | undefined,
  file: string = TOPOLOGY_FILE,
): ParseTopologyResult {
  if (text === undefined || text.trim() === '') {
    return { file: { schemaVersion: 1, nodes: [], edges: [] }, diagnostics: [] };
  }
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      file: { schemaVersion: 1, nodes: [], edges: [] },
      diagnostics: [
        diag(
          'TOP-E005',
          'error',
          `${file} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file },
          hint('TOP-E005'),
        ),
      ],
    };
  }
  const parsed = topologyFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      file: { schemaVersion: 1, nodes: [], edges: [] },
      diagnostics: parsed.error.issues.map((issue) =>
        diag(
          'TOP-E005',
          'error',
          `${file} sai schema tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          { file },
          hint('TOP-E005'),
        ),
      ),
    };
  }
  return { file: parsed.data, diagnostics: [] };
}

function roundCoord(v: number): number {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Serialize tất định: node sắp theo equipment, cạnh theo
 * from/to/kind/viaTag/id, khóa theo thứ tự schema, tọa độ làm tròn
 * 0,1 — cùng nội dung logic luôn ra cùng byte (git diff sạch).
 */
export function serializeTopologyFile(file: TopologyFile): string {
  const nodes = [...file.nodes]
    .sort((a, b) => cmp(a.equipment, b.equipment))
    .map((n) => {
      const out: Record<string, unknown> = { equipment: n.equipment };
      if (n.x !== undefined) out['x'] = roundCoord(n.x);
      if (n.y !== undefined) out['y'] = roundCoord(n.y);
      if (n.group !== undefined) out['group'] = n.group;
      return out;
    });
  const edges = [...file.edges]
    .sort(
      (a, b) =>
        cmp(a.from, b.from) ||
        cmp(a.to, b.to) ||
        cmp(a.kind, b.kind) ||
        cmp(a.viaTag ?? '', b.viaTag ?? '') ||
        cmp(a.id, b.id),
    )
    .map((e) => {
      const out: Record<string, unknown> = {
        id: e.id,
        from: e.from,
        to: e.to,
        kind: e.kind,
      };
      if (e.viaTag !== undefined) out['viaTag'] = e.viaTag;
      if (e.note !== undefined) out['note'] = e.note;
      return out;
    });
  return stringifyYaml({ schemaVersion: 1, nodes, edges }, { lineWidth: 0 });
}

/** Thành phần liên thông mạnh (Tarjan) trên cạnh một loại — tìm chu trình. */
function cyclicComponents(file: TopologyFile, kind: TopologyEdgeKind): string[][] {
  const adj = new Map<string, string[]>();
  for (const n of file.nodes) adj.set(n.equipment, []);
  for (const e of file.edges) {
    if (e.kind !== kind || e.from === e.to) continue;
    if (!adj.has(e.from) || !adj.has(e.to)) continue;
    adj.get(e.from)?.push(e.to);
  }
  for (const list of adj.values()) list.sort();
  let index = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  const visit = (v: string): void => {
    indices.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) ?? 0, indices.get(w) ?? 0));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const comp: string[] = [];
      for (;;) {
        const w = stack.pop() as string;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1) out.push(comp.sort());
    }
  };
  for (const v of [...adj.keys()].sort()) {
    if (!indices.has(v)) visit(v);
  }
  return out.sort((a, b) => cmp(a.join(','), b.join(',')));
}

export interface ValidateTopologyOptions {
  /** Tên tag đã biết để kiểm viaTag (TOP-E006); vắng = không kiểm. */
  tagNames?: ReadonlySet<string> | readonly string[];
  file?: string;
}

/**
 * Validate topology so với equipment.yaml: node mồ côi/cạnh tới node
 * không có TOP-E001, cạnh trùng TOP-E002, tự nối TOP-E003, trùng
 * node/id cạnh TOP-E004, viaTag lạ TOP-E006; chu trình material
 * TOP-W001 + interlock TOP-W003 (cảnh báo, không chặn lưu), thiết bị
 * chưa vào topology TOP-W002. Tất định theo thứ tự sắp xếp.
 */
export function validateTopology(
  file: TopologyFile,
  equipmentIds: readonly string[],
  opts: ValidateTopologyOptions = {},
): Diagnostic[] {
  const path = opts.file ?? TOPOLOGY_FILE;
  const diags: Diagnostic[] = [];
  const equipment = new Set(equipmentIds);
  const nodeIds = new Set<string>();
  const seenNodes = new Set<string>();
  for (const node of [...file.nodes].sort((a, b) => cmp(a.equipment, b.equipment))) {
    if (seenNodes.has(node.equipment)) {
      diags.push(
        diag('TOP-E004', 'error', `Node thiết bị '${node.equipment}' bị trùng trong ${path}`,
          { file: path }, hint('TOP-E004')),
      );
      continue;
    }
    seenNodes.add(node.equipment);
    nodeIds.add(node.equipment);
    if (!equipment.has(node.equipment)) {
      diags.push(
        diag('TOP-E001', 'error',
          `Node '${node.equipment}' trong ${path} trỏ tới thiết bị không tồn tại trong equipment.yaml`,
          { file: path }, hint('TOP-E001')),
      );
    }
  }

  const seenEdges = new Set<string>();
  const seenEdgeIds = new Set<string>();
  const edges = [...file.edges].sort(
    (a, b) => cmp(a.from, b.from) || cmp(a.to, b.to) || cmp(a.kind, b.kind) || cmp(a.id, b.id),
  );
  const tags = opts.tagNames === undefined ? undefined : new Set(opts.tagNames);
  for (const edge of edges) {
    if (seenEdgeIds.has(edge.id)) {
      diags.push(
        diag('TOP-E004', 'error', `Id cạnh '${edge.id}' bị trùng trong ${path}`,
          { file: path }, hint('TOP-E004')),
      );
    }
    seenEdgeIds.add(edge.id);
    if (edge.from === edge.to) {
      diags.push(
        diag('TOP-E003', 'error',
          `Cạnh '${edge.id}' tự nối thiết bị '${edge.from}' với chính nó (${edge.kind})`,
          { file: path }, hint('TOP-E003')),
      );
    }
    for (const end of [edge.from, edge.to]) {
      if (!nodeIds.has(end)) {
        diags.push(
          diag('TOP-E001', 'error',
            `Cạnh '${edge.id}' (${edge.from} → ${edge.to}, ${edge.kind}) trỏ tới node '${end}' không có trong ${path}`,
            { file: path }, hint('TOP-E001')),
        );
      }
    }
    const key = `${edge.from}\0${edge.to}\0${edge.kind}\0${edge.viaTag ?? ''}`;
    if (seenEdges.has(key)) {
      diags.push(
        diag('TOP-E002', 'error',
          `Cạnh trùng ${edge.from} → ${edge.to} (${edge.kind}${edge.viaTag !== undefined ? ` qua ${edge.viaTag}` : ''}) trong ${path}`,
          { file: path }, hint('TOP-E002')),
      );
    }
    seenEdges.add(key);
    if (edge.viaTag !== undefined && tags !== undefined && !tags.has(edge.viaTag)) {
      diags.push(
        diag('TOP-E006', 'error',
          `Cạnh '${edge.id}' khai viaTag '${edge.viaTag}' không tồn tại trong tags.yaml`,
          { file: path }, hint('TOP-E006')),
      );
    }
  }

  for (const comp of cyclicComponents(file, 'material')) {
    diags.push(
      diag('TOP-W001', 'warning',
        `Chu trình dòng vật liệu: ${comp.join(' → ')} → ${comp[0] ?? ''}`,
        { file: path }, hint('TOP-W001')),
    );
  }
  for (const comp of cyclicComponents(file, 'interlock')) {
    diags.push(
      diag('TOP-W003', 'warning',
        `Chu trình khóa liên động: ${comp.join(' → ')} → ${comp[0] ?? ''}`,
        { file: path }, hint('TOP-W003')),
    );
  }
  for (const id of [...equipment].sort()) {
    if (!nodeIds.has(id)) {
      diags.push(
        diag('TOP-W002', 'warning',
          `Thiết bị '${id}' chưa có node trong ${path}`,
          { file: path }, hint('TOP-W002')),
      );
    }
  }
  const rank = { error: 0, warning: 1, info: 2 } as const;
  return diags.sort(
    (a, b) => rank[a.severity] - rank[b.severity] || cmp(a.code, b.code) || cmp(a.message, b.message),
  );
}

function reachable(
  file: TopologyFile,
  id: string,
  kinds: readonly TopologyEdgeKind[],
  direction: 'up' | 'down',
): string[] {
  const adj = new Map<string, string[]>();
  for (const e of file.edges) {
    if (!kinds.includes(e.kind)) continue;
    const [from, to] = direction === 'down' ? [e.from, e.to] : [e.to, e.from];
    const list = adj.get(from) ?? [];
    list.push(to);
    adj.set(from, list);
  }
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const next of adj.get(cur) ?? []) {
      if (next === id || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return [...seen].sort();
}

/** Thượng nguồn (ancestors) theo cạnh material mặc định, sắp xếp id. */
export function topologyAncestors(
  file: TopologyFile,
  id: string,
  kinds: readonly TopologyEdgeKind[] = ['material'],
): string[] {
  return reachable(file, id, kinds, 'up');
}

/** Hạ nguồn (descendants) theo cạnh material mặc định, sắp xếp id. */
export function topologyDescendants(
  file: TopologyFile,
  id: string,
  kinds: readonly TopologyEdgeKind[] = ['material'],
): string[] {
  return reachable(file, id, kinds, 'down');
}

/**
 * Layout tự động phân lớp theo hướng material: lớp = đường material
 * dài nhất từ nguồn (Kahn; node trong chu trình nhận lớp sau cùng),
 * x = lớp × 280, y = vị trí trong lớp (sắp theo id) × 140. Node đã có
 * tọa độ giữ nguyên; chỉ node thiếu x hoặc y mới được đặt.
 */
export function layoutTopology(file: TopologyFile): TopologyFile {
  const ids = [...new Set(file.nodes.map((n) => n.equipment))].sort();
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of file.edges) {
    if (e.kind !== 'material' || e.from === e.to) continue;
    if (!adj.has(e.from) || !adj.has(e.to)) continue;
    adj.get(e.from)?.push(e.to);
    indegree.set(e.to, (indegree.get(e.to) ?? 0) + 1);
  }
  const layer = new Map<string, number>();
  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  for (const id of queue) layer.set(id, 0);
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const next of adj.get(cur) ?? []) {
      layer.set(next, Math.max(layer.get(next) ?? 0, (layer.get(cur) ?? 0) + 1));
      indegree.set(next, (indegree.get(next) ?? 0) - 1);
      if ((indegree.get(next) ?? 0) === 0) queue.push(next);
    }
  }
  const maxLayer = Math.max(0, ...layer.values());
  for (const id of ids) {
    if (!layer.has(id)) layer.set(id, maxLayer + 1);
  }
  const byLayer = new Map<number, string[]>();
  for (const id of ids) {
    const l = layer.get(id) ?? 0;
    const list = byLayer.get(l) ?? [];
    list.push(id);
    byLayer.set(l, list);
  }
  const placed = new Map<string, { x: number; y: number }>();
  for (const [l, list] of byLayer) {
    list.sort().forEach((id, i) => {
      placed.set(id, { x: l * TOPOLOGY_LAYOUT_DX, y: i * TOPOLOGY_LAYOUT_DY });
    });
  }
  return {
    schemaVersion: 1,
    nodes: file.nodes.map((n) => {
      if (n.x !== undefined && n.y !== undefined) return n;
      const p = placed.get(n.equipment) ?? { x: 0, y: 0 };
      return { ...n, x: n.x ?? p.x, y: n.y ?? p.y };
    }),
    edges: file.edges,
  };
}

/** C&E normalized rút gọn cho gợi ý (biên I/O parse file thật). */
export interface TopologyCeInput {
  causes: Array<{ id: string; tag?: string; equipmentId?: string; description?: string }>;
  effects: Array<{ id: string; verb: string; equipmentId?: string; description?: string }>;
  cells: Array<{ cause: string; effect: string; action?: string; symbol?: string }>;
}

export interface SuggestTopologyInput {
  equipment: readonly EquipmentInstance[];
  existing: TopologyFile;
  ce?: TopologyCeInput;
  /** Sequence đã parse: chỉ materialPath sinh gợi ý material (P6.3.2). */
  sequences?: Array<{ id: string; materialPath?: readonly string[] }>;
}

const CONFIDENCE_RANK = { low: 0, medium: 1, high: 2 } as const;

/**
 * Gợi ý cạnh kèm bằng chứng, KHÔNG ghi file: C&E cause→effect khác
 * thiết bị = interlock, source link = signal, tiền tố tên + số liên
 * tiếp (BC01→BC02) = material, sequence bước liên tiếp = material.
 * Sequence chỉ đóng góp qua materialPath. Cạnh đã có và tự nối bị loại; gợi ý trùng đầu
 * mút gộp bằng chứng. Tất định theo kind/from/to.
 */
export function suggestTopologyEdges(input: SuggestTopologyInput): TopologySuggestion[] {
  const equipmentIds = new Set(input.equipment.map((e) => e.id));
  const existing = new Set(input.existing.edges.map((e) => `${e.from}\0${e.to}\0${e.kind}`));
  const merged = new Map<string, TopologySuggestion>();
  const add = (s: TopologySuggestion): void => {
    if (s.from === s.to) return;
    if (!equipmentIds.has(s.from) || !equipmentIds.has(s.to)) return;
    const key = `${s.from}\0${s.to}\0${s.kind}`;
    if (existing.has(key)) return;
    const prev = merged.get(key);
    if (prev === undefined) {
      merged.set(key, { ...s, evidence: [...s.evidence] });
      return;
    }
    for (const ev of s.evidence) {
      if (!prev.evidence.some((p) => p.source === ev.source && p.detail === ev.detail)) {
        prev.evidence.push(ev);
      }
    }
    if (prev.viaTag === undefined && s.viaTag !== undefined) prev.viaTag = s.viaTag;
    if (CONFIDENCE_RANK[s.confidence] > CONFIDENCE_RANK[prev.confidence]) {
      prev.confidence = s.confidence;
    }
  };

  // C&E: cause của thiết bị A dừng/khóa effect của thiết bị B → A khóa B.
  if (input.ce !== undefined) {
    const causeById = new Map(input.ce.causes.map((c) => [c.id, c]));
    const effectById = new Map(input.ce.effects.map((e) => [e.id, e]));
    for (const cell of input.ce.cells) {
      const cause = causeById.get(cell.cause);
      const effect = effectById.get(cell.effect);
      if (cause?.equipmentId === undefined || effect?.equipmentId === undefined) continue;
      const evidence: TopologyEvidence = {
        source: 'ce',
        detail:
          `C&E ${cause.id}${cause.tag !== undefined ? ` (${cause.tag})` : ''} → ` +
          `${effect.id} ${effect.verb} ${effect.equipmentId}` +
          (cell.symbol !== undefined ? ` [${cell.symbol}]` : ''),
        ref: `${cause.id}/${effect.id}`,
      };
      add({
        from: cause.equipmentId,
        to: effect.equipmentId,
        kind: 'interlock',
        ...(cause.tag !== undefined ? { viaTag: cause.tag } : {}),
        confidence: 'high',
        evidence: [evidence],
      });
    }
  }

  // Source link: thiết bị đọc observable của thiết bị khác → signal.
  for (const inst of input.equipment) {
    const specs: Array<{ name: string; equipment?: string; observable?: string }> = [];
    if (inst.source?.kind === 'link') {
      specs.push({
        name: 'source',
        ...(inst.source.equipment !== undefined ? { equipment: inst.source.equipment } : {}),
        ...(inst.source.observable !== undefined ? { observable: inst.source.observable } : {}),
      });
    }
    for (const [name, spec] of Object.entries(inst.sources ?? {})) {
      if (spec.kind === 'link') {
        specs.push({
          name: `sources.${name}`,
          ...(spec.equipment !== undefined ? { equipment: spec.equipment } : {}),
          ...(spec.observable !== undefined ? { observable: spec.observable } : {}),
        });
      }
    }
    for (const spec of specs) {
      if (spec.equipment === undefined) continue;
      add({
        from: spec.equipment,
        to: inst.id,
        kind: 'signal',
        confidence: 'high',
        evidence: [
          {
            source: 'link',
            detail:
              `${inst.id}.${spec.name} link ← ${spec.equipment}` +
              (spec.observable !== undefined ? `.${spec.observable}` : ''),
            ref: spec.observable ?? spec.name,
          },
        ],
      });
    }
  }

  // Tiền tố tên + số liên tiếp cùng họ (BC01 → BC02 → BC03): material.
  const families = new Map<string, Array<{ id: string; num: number }>>();
  for (const inst of input.equipment) {
    const m = /^([A-Za-z]+)0*(\d+)$/.exec(inst.id);
    if (m === null) continue;
    const list = families.get(m[1] as string) ?? [];
    list.push({ id: inst.id, num: Number(m[2]) });
    families.set(m[1] as string, list);
  }
  for (const [prefix, list] of [...families.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const sorted = [...list].sort((a, b) => a.num - b.num || cmp(a.id, b.id));
    for (let i = 0; i + 1 < sorted.length; i += 1) {
      const a = sorted[i] as { id: string; num: number };
      const b = sorted[i + 1] as { id: string; num: number };
      if (b.num !== a.num + 1) continue;
      add({
        from: a.id,
        to: b.id,
        kind: 'material',
        confidence: 'medium',
        evidence: [
          {
            source: 'name',
            detail: `Cùng họ tên ${prefix} số liên tiếp ${a.id} → ${b.id}`,
            ref: prefix,
          },
        ],
      });
    }
  }

  // Sequence: cặp liên tiếp trong materialPath khai báo = material.
  // Không có materialPath → không gợi ý từ sequence (start order là thứ
  // tự khởi động ngược dòng, không phải dòng vật liệu).
  for (const seq of input.sequences ?? []) {
    const path = seq.materialPath ?? [];
    for (let i = 0; i + 1 < path.length; i += 1) {
      const from = path[i] as string;
      const to = path[i + 1] as string;
      add({
        from,
        to,
        kind: 'material',
        confidence: 'high',
        evidence: [
          {
            source: 'sequence',
            detail: `Sequence ${seq.id} materialPath: ${from} → ${to}`,
            ref: seq.id,
          },
        ],
      });
    }
  }

  return [...merged.values()].sort(
    (a, b) => cmp(a.kind, b.kind) || cmp(a.from, b.from) || cmp(a.to, b.to),
  );
}

/** Node gợi ý cho mọi thiết bị, tọa độ layout theo cạnh gợi ý material. */
export function suggestedTopologyNodes(
  equipment: readonly EquipmentInstance[],
  suggestions: readonly TopologySuggestion[],
  existing: TopologyFile,
): TopologyNode[] {
  const have = new Set(existing.nodes.map((n) => n.equipment));
  const draft: TopologyFile = {
    schemaVersion: 1,
    nodes: equipment.map((e) => ({ equipment: e.id })),
    edges: suggestions.map(
      (s): TopologyEdge => ({
        id: topologyEdgeId(s.from, s.to, s.kind, s.viaTag),
        from: s.from,
        to: s.to,
        kind: s.kind,
        ...(s.viaTag !== undefined ? { viaTag: s.viaTag } : {}),
      }),
    ),
  };
  return layoutTopology(draft).nodes.filter((n) => !have.has(n.equipment));
}
