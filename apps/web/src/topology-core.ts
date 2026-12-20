// Lõi thuần topology phía web — @vcs/web (P6.1.4): validate bản nháp
// tại chỗ (mồ côi/trùng/tự nối/chu trình material), ancestors/
// descendants cho inspector, thêm/xóa node/cạnh tất định. Server vẫn
// là nguồn sự thật khi lưu (validateTopology @vcs/analysis); web không
// import analysis (depcheck web-deps) nên logic nhỏ này lặp có chủ ý
// và được test riêng.

import type {
  TopologyEdgeKind,
  TopologyEdgeView,
  TopologyFileView,
  TopologyNodeView,
} from './api/data.js';

export interface TopologyDraftIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export function topologyEdgeId(
  from: string,
  to: string,
  kind: TopologyEdgeKind,
  viaTag?: string,
): string {
  const clean = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, '_');
  return [from, to, kind, ...(viaTag !== undefined && viaTag !== '' ? [viaTag] : [])]
    .map(clean)
    .join('__');
}

export function makeEdge(
  from: string,
  to: string,
  kind: TopologyEdgeKind,
  viaTag?: string,
  note?: string,
): TopologyEdgeView {
  return {
    id: topologyEdgeId(from, to, kind, viaTag),
    from,
    to,
    kind,
    ...(viaTag !== undefined && viaTag !== '' ? { viaTag } : {}),
    ...(note !== undefined && note !== '' ? { note } : {}),
  };
}

/** Kiểm tra một cạnh sắp thêm: tự nối/trùng/node chưa có → mã TOP-*. */
export function edgeAddIssue(
  draft: TopologyFileView,
  edge: TopologyEdgeView,
): TopologyDraftIssue | null {
  if (edge.from === edge.to) {
    return { code: 'TOP-E003', severity: 'error', message: `Cạnh tự nối ${edge.from}` };
  }
  const nodeIds = new Set(draft.nodes.map((n) => n.equipment));
  for (const end of [edge.from, edge.to]) {
    if (!nodeIds.has(end)) {
      return {
        code: 'TOP-E001',
        severity: 'error',
        message: `Thiết bị ${end} chưa có node trong topology`,
      };
    }
  }
  const dup = draft.edges.some(
    (e) =>
      e.from === edge.from &&
      e.to === edge.to &&
      e.kind === edge.kind &&
      (e.viaTag ?? '') === (edge.viaTag ?? ''),
  );
  if (dup) {
    return {
      code: 'TOP-E002',
      severity: 'error',
      message: `Cạnh trùng ${edge.from} → ${edge.to} (${edge.kind})`,
    };
  }
  return null;
}

/** Validate bản nháp cho panel diagnostics (mồ côi không nuốt). */
export function validateDraft(
  draft: TopologyFileView,
  equipmentIds: ReadonlySet<string>,
): TopologyDraftIssue[] {
  const issues: TopologyDraftIssue[] = [];
  const nodeIds = new Set<string>();
  for (const node of draft.nodes) {
    if (nodeIds.has(node.equipment)) {
      issues.push({
        code: 'TOP-E004',
        severity: 'error',
        message: `Node trùng thiết bị ${node.equipment}`,
      });
    }
    nodeIds.add(node.equipment);
    if (!equipmentIds.has(node.equipment)) {
      issues.push({
        code: 'TOP-E001',
        severity: 'error',
        message: `Node ${node.equipment} không có trong equipment.yaml (mồ côi)`,
      });
    }
  }
  // Một lượt O(n): edgeAddIssue từng cạnh là O(n²) ở 3.000 cạnh.
  const seenEdges = new Set<string>();
  for (const edge of draft.edges) {
    if (edge.from === edge.to) {
      issues.push({ code: 'TOP-E003', severity: 'error', message: `Cạnh tự nối ${edge.from}` });
      continue;
    }
    for (const end of [edge.from, edge.to]) {
      if (!nodeIds.has(end)) {
        issues.push({
          code: 'TOP-E001',
          severity: 'error',
          message: `Thiết bị ${end} chưa có node trong topology`,
        });
      }
    }
    const key = `${edge.from}->${edge.to}:${edge.kind}:${edge.viaTag ?? ''}`;
    if (seenEdges.has(key)) {
      issues.push({
        code: 'TOP-E002',
        severity: 'error',
        message: `Cạnh trùng ${edge.from} → ${edge.to} (${edge.kind})`,
      });
    }
    seenEdges.add(key);
  }
  const cycle = materialCycleNodes(draft);
  if (cycle.length > 0) {
    issues.push({
      code: 'TOP-W001',
      severity: 'warning',
      message: `Chu trình material: ${cycle.join(', ')}`,
    });
  }
  for (const id of [...equipmentIds].sort()) {
    if (!nodeIds.has(id)) {
      issues.push({
        code: 'TOP-W002',
        severity: 'warning',
        message: `Thiết bị ${id} chưa vào topology`,
      });
    }
  }
  return issues;
}

/** Node nằm trong chu trình material (SCC > 1) — Tarjan rút gọn. */
export function materialCycleNodes(draft: TopologyFileView): string[] {
  const adj = new Map<string, string[]>();
  for (const n of draft.nodes) adj.set(n.equipment, []);
  for (const e of draft.edges) {
    if (e.kind !== 'material' || e.from === e.to) continue;
    adj.get(e.from)?.push(e.to);
  }
  let index = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const cyclic = new Set<string>();
  const strongconnect = (v: string): void => {
    indices.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongconnect(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) ?? 0, indices.get(w) ?? 0));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const scc: string[] = [];
      let w = stack.pop();
      while (w !== undefined) {
        onStack.delete(w);
        scc.push(w);
        if (w === v) break;
        w = stack.pop();
      }
      if (scc.length > 1) for (const id of scc) cyclic.add(id);
    }
  };
  for (const v of [...adj.keys()].sort()) {
    if (!indices.has(v)) strongconnect(v);
  }
  return [...cyclic].sort();
}

function walk(
  draft: TopologyFileView,
  id: string,
  kinds: readonly TopologyEdgeKind[],
  direction: 'up' | 'down',
): string[] {
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const e of draft.edges) {
      if (!kinds.includes(e.kind)) continue;
      const next = direction === 'down' ? (e.from === cur ? e.to : null) : e.to === cur ? e.from : null;
      if (next !== null && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete(id);
  return [...seen].sort();
}

export function draftAncestors(
  draft: TopologyFileView,
  id: string,
  kinds: readonly TopologyEdgeKind[] = ['material'],
): string[] {
  return walk(draft, id, kinds, 'up');
}

export function draftDescendants(
  draft: TopologyFileView,
  id: string,
  kinds: readonly TopologyEdgeKind[] = ['material'],
): string[] {
  return walk(draft, id, kinds, 'down');
}

/** Xóa node + cạnh chạm node (KHÔNG xóa thiết bị khỏi equipment.yaml). */
export function removeNodes(draft: TopologyFileView, ids: ReadonlySet<string>): TopologyFileView {
  return {
    schemaVersion: 1,
    nodes: draft.nodes.filter((n) => !ids.has(n.equipment)),
    edges: draft.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to)),
  };
}

export function addNodes(
  draft: TopologyFileView,
  nodes: readonly TopologyNodeView[],
): TopologyFileView {
  const have = new Set(draft.nodes.map((n) => n.equipment));
  const fresh = nodes.filter((n) => !have.has(n.equipment));
  return { ...draft, nodes: [...draft.nodes, ...fresh] };
}

/** Áp cạnh gợi ý đã tick: thêm node thiếu (tọa độ server) + cạnh chưa có. */
export function applySuggestions(
  draft: TopologyFileView,
  nodes: readonly TopologyNodeView[],
  edges: readonly TopologyEdgeView[],
): TopologyFileView {
  let next = addNodes(draft, nodes);
  for (const edge of edges) {
    if (edgeAddIssue(next, edge) === null) {
      next = { ...next, edges: [...next.edges, edge] };
    }
  }
  return next;
}

export function draftEqual(a: TopologyFileView, b: TopologyFileView): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
