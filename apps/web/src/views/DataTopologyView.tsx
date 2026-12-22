// Màn `/p/:p/data/topology` — @vcs/web (M6 §7.2, P6.1.4): editor đồ
// thị React Flow nạp lười theo route (@xyflow/react exact-pin, CSS đi
// cùng chunk lazy, giữ attribution MIT mặc định). Kéo node, nối cạnh
// chọn loại, chọn nhiều (shift), minimap/zoom/pan, lọc loại cạnh,
// inspector node/cạnh, undo/redo trong phiên, dirty + lưu tường minh
// etag, bảng cạnh dự phòng bàn phím/screen reader, dialog gợi ý kèm
// bằng chứng. Xóa node KHÔNG xóa thiết bị; node mồ côi màu lỗi.
// Engineer sửa; witness/instructor xem (server ép 403); trainee bị
// chặn ở registry viewData.
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type NodeChangeset,
  type ReactFlowInstance,
} from '@xyflow/react';
import { can } from '@vcs/schemas';
import {
  fetchTopology,
  saveTopology,
  suggestTopology,
  type TopologyEdgeKind,
  type TopologyEdgeView,
  type TopologyFileView,
  type TopologyNodeView,
  type TopologyResponse,
  type TopologySuggestResponse,
} from '../api/data.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import {
  applySuggestions,
  draftAncestors,
  draftDescendants,
  draftEqual,
  edgeAddIssue,
  makeEdge,
  removeNodes,
  validateDraft,
} from '../topology-core.js';
import { DataTable } from '../ui/DataTable.js';
import type { DataColumn } from '../ui/data-table-core.js';
import { ScreenState } from '../ui/EmptyState.js';
import { EDGE_COLORS, currentUiTheme } from '../ui/tokens.js';

const KINDS: TopologyEdgeKind[] = ['material', 'signal', 'interlock'];
function kindColor(kind: TopologyEdgeKind): string {
  return EDGE_COLORS[currentUiTheme()][kind];
}
const EMPTY: TopologyFileView = { schemaVersion: 1, nodes: [], edges: [] };

interface EquipmentNodeData extends Record<string, unknown> {
  label: string;
  model: string;
  orphan: boolean;
  orphanLabel: string;
  group?: string;
}
type EquipmentNode = Node<EquipmentNodeData, 'equipment'>;

function EquipmentNodeView({ data, selected }: NodeProps<EquipmentNode>) {
  return (
    <div
      data-testid={`topology-node-${data.label}`}
      className={`min-w-36 rounded border-2 px-3 py-2 text-sm shadow ${
        data.orphan
          ? 'border-err bg-surface text-err'
          : selected
            ? 'border-accent bg-surface'
            : 'border-line bg-surface'
      }`}
    >
      <Handle type="target" position={Position.Left} />
      <div className="font-bold">{data.label}</div>
      <div className="text-xs text-muted">{data.model}</div>
      {data.group !== undefined && <div className="text-xs text-muted">{data.group}</div>}
      {data.orphan && <div className="text-xs font-semibold">{data.orphanLabel}</div>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const NODE_TYPES = { equipment: EquipmentNodeView };

export default function DataTopologyView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  // role null = chưa nạp token (localhost engineer ngầm phía server);
  // server vẫn ép quyền từng API nên UI không phải hàng rào duy nhất.
  const canEdit = role === null || can(role, 'editDefinitions');
  const [data, setData] = useState<TopologyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TopologyFileView>(EMPTY);
  const [saved, setSaved] = useState<TopologyFileView>(EMPTY);
  const [etag, setEtag] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [past, setPast] = useState<TopologyFileView[]>([]);
  const [future, setFuture] = useState<TopologyFileView[]>([]);
  const [kindFilter, setKindFilter] = useState<Record<TopologyEdgeKind, boolean>>({
    material: true,
    signal: true,
    interlock: true,
  });
  const [newKind, setNewKind] = useState<TopologyEdgeKind>('material');
  const [selectedNodes, setSelectedNodes] = useState<string[]>([]);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [suggest, setSuggest] = useState<TopologySuggestResponse | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [addEquipment, setAddEquipment] = useState('');
  const [edgeForm, setEdgeForm] = useState({ from: '', to: '', viaTag: '' });
  const instanceRef = useRef<ReactFlowInstance<EquipmentNode, Edge> | null>(null);
  const focusDone = useRef(false);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchTopology();
      setData(fresh);
      setDraft(fresh.topology);
      setSaved(fresh.topology);
      setEtag(fresh.etag);
      setStarted(fresh.topology.nodes.length > 0);
      if (fresh.topology.nodes.length > 0) {
        window.setTimeout(() => {
          void instanceRef.current?.fitView({ padding: 0.15, duration: 200 });
        }, 120);
      }
      setPast([]);
      setFuture([]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const equipmentById = useMemo(
    () => new Map((data?.equipment ?? []).map((e) => [e.id, e])),
    [data],
  );
  const dirty = !draftEqual(draft, saved);
  const issues = useMemo(
    () => validateDraft(draft, new Set(equipmentById.keys())),
    [draft, equipmentById],
  );

  const mutate = useCallback(
    (next: TopologyFileView) => {
      setPast((p) => [...p.slice(-49), draft]);
      setFuture([]);
      setDraft(next);
    },
    [draft],
  );

  const undo = useCallback(() => {
    const prev = past[past.length - 1];
    if (prev === undefined) return;
    setPast(past.slice(0, -1));
    setFuture((f) => [draft, ...f]);
    setDraft(prev);
  }, [past, draft]);

  const redo = useCallback(() => {
    const next = future[0];
    if (next === undefined) return;
    setFuture(future.slice(1));
    setPast((p) => [...p, draft]);
    setDraft(next);
  }, [future, draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target !== null && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [undo, redo]);

  const rfNodes = useMemo<EquipmentNode[]>(
    () =>
      draft.nodes.map((node, i) => {
        const eq = equipmentById.get(node.equipment);
        return {
          id: node.equipment,
          type: 'equipment',
          position: { x: node.x ?? (i % 6) * 280, y: node.y ?? Math.floor(i / 6) * 140 },
          selected: selectedNodes.includes(node.equipment),
          draggable: canEdit,
          data: {
            label: node.equipment,
            model: eq?.model ?? '?',
            orphan: eq === undefined,
            orphanLabel: t(lang, 'topology.orphan'),
            ...(node.group !== undefined ? { group: node.group } : {}),
          },
        };
      }),
    [draft.nodes, equipmentById, selectedNodes, canEdit, lang],
  );

  const rfEdges = useMemo<Edge[]>(
    () =>
      draft.edges
        .filter((e) => kindFilter[e.kind])
        .map((e) => ({
          id: e.id,
          source: e.from,
          target: e.to,
          label: e.viaTag !== undefined ? `${e.kind} · ${e.viaTag}` : e.kind,
          selected: selectedEdge === e.id,
          animated: e.kind === 'signal',
          style: { stroke: kindColor(e.kind), strokeWidth: 2 },
          labelStyle: { fill: 'var(--vcs-text)', fontWeight: 600 },
          labelBgStyle: { fill: 'var(--vcs-surface)' },
          markerEnd: { type: MarkerType.ArrowClosed, color: kindColor(e.kind) },
        })),
    [draft.edges, kindFilter, selectedEdge],
  );

  // Ctrl+K focus: ?focus=<equipment> chọn node + căn giữa một lần.
  useEffect(() => {
    if (focusDone.current || data === null) return;
    const focus = new URLSearchParams(window.location.search).get('focus');
    if (focus === null) return;
    const node = draft.nodes.find((n) => n.equipment === focus);
    if (node === undefined) return;
    focusDone.current = true;
    setSelectedNodes([focus]);
    const timer = window.setTimeout(() => {
      void instanceRef.current?.setCenter((node.x ?? 0) + 90, (node.y ?? 0) + 30, {
        zoom: 1,
        duration: 300,
      });
    }, 150);
    return () => {
      window.clearTimeout(timer);
    };
  }, [data, draft.nodes]);

  const openSuggest = useCallback(async () => {
    try {
      const result = await suggestTopology(draft);
      setSuggest(result);
      setTicked(new Set(result.suggestions.map((s) => `${s.from}->${s.to}:${s.kind}`)));
      setStarted(true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  }, [draft]);

  const applyTicked = (): void => {
    if (suggest === null) return;
    const edges = suggest.suggestions
      .filter((s) => ticked.has(`${s.from}->${s.to}:${s.kind}`))
      .map((s) => makeEdge(s.from, s.to, s.kind, s.viaTag));
    mutate(applySuggestions(draft, suggest.nodes, edges));
    setSuggest(null);
    window.setTimeout(() => {
      void instanceRef.current?.fitView({ padding: 0.15, duration: 200 });
    }, 120);
  };

  const onConnect = (connection: Connection): void => {
    if (!canEdit) return;
    const edge = makeEdge(connection.source, connection.target, newKind);
    const issue = edgeAddIssue(draft, edge);
    if (issue !== null) {
      setNotice(`${issue.code}: ${issue.message}`);
      return;
    }
    setNotice(null);
    mutate({ ...draft, edges: [...draft.edges, edge] });
  };

  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      const result = await saveTopology(draft, etag);
      setDraft(result.topology);
      setSaved(result.topology);
      setEtag(result.etag);
      setNotice(t(lang, 'topology.saved'));
      setData((d) =>
        d === null
          ? d
          : { ...d, exists: true, topology: result.topology, diagnostics: result.diagnostics, etag: result.etag },
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const selectedNode =
    selectedNodes.length === 1
      ? draft.nodes.find((n) => n.equipment === selectedNodes[0])
      : undefined;
  const selectedEdgeObj = draft.edges.find((e) => e.id === selectedEdge);
  const missingEquipment = (data?.equipment ?? []).filter(
    (e) => !draft.nodes.some((n) => n.equipment === e.id),
  );

  const edgeColumns: DataColumn<TopologyEdgeView>[] = [
    { id: 'from', header: t(lang, 'topology.from'), accessor: (e) => e.from, sortable: true },
    { id: 'to', header: t(lang, 'topology.to'), accessor: (e) => e.to, sortable: true },
    { id: 'kind', header: t(lang, 'topology.filter'), accessor: (e) => e.kind, sortable: true },
    { id: 'viaTag', header: t(lang, 'topology.viaTag'), accessor: (e) => e.viaTag ?? '' },
    { id: 'note', header: t(lang, 'topology.note'), accessor: (e) => e.note ?? '' },
    { id: 'actions', header: t(lang, 'topology.actions'), accessor: () => '' },
  ];

  const status =
    error !== null ? 'error' : data === null ? 'loading' : !started && draft.nodes.length === 0 ? 'empty' : 'data';

  return (
    <main className="px-4 py-4" data-testid="topology-view">
      <h1 className="text-xl font-bold">{t(lang, 'topology.title')}</h1>
      <p className="text-sm text-muted">
        {t(lang, 'topology.subtitle')}
        {data !== null && (
          <>
            {' · '}
            {data.path} · {draft.nodes.length} {t(lang, 'topology.nodes')} · {draft.edges.length}{' '}
            {t(lang, 'topology.edges')}
          </>
        )}
      </p>
      {!canEdit && (
        <p className="mt-2 text-sm font-semibold" role="status" data-testid="topology-readonly">
          {t(lang, 'topology.readOnly')}
        </p>
      )}
      {notice !== null && (
        <p className="mt-2 text-sm" role="status" data-testid="topology-notice">
          {notice}
        </p>
      )}
      <ScreenState
        status={status}
        lang={lang}
        {...(error !== null ? { errorMessage: error } : {})}
        onRetry={() => {
          void reload();
        }}
        emptyTitle={t(lang, 'topology.empty.title')}
        emptyBody={data?.reason ?? t(lang, 'topology.empty.body')}
        emptyAction={
          <span className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              data-testid="topology-empty-suggest"
              className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
              onClick={() => {
                void openSuggest();
              }}
            >
              {t(lang, 'topology.empty.suggest')}
            </button>
            <button
              type="button"
              data-testid="topology-empty-blank"
              className="min-h-11 rounded border border-line px-4 font-semibold"
              onClick={() => {
                setStarted(true);
              }}
            >
              {t(lang, 'topology.empty.blank')}
            </button>
          </span>
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="topology-toolbar">
          <label className="text-sm">
            {t(lang, 'topology.newEdgeKind')}{' '}
            <select
              data-testid="topology-new-kind"
              className="min-h-11 rounded border border-line bg-surface px-2"
              value={newKind}
              disabled={!canEdit}
              onChange={(e) => {
                setNewKind(e.target.value as TopologyEdgeKind);
              }}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(lang, `topology.kind.${k}`)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex items-center gap-2 text-sm">
            <legend className="float-left mr-1">{t(lang, 'topology.filter')}</legend>
            {KINDS.map((k) => (
              <label key={k} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  data-testid={`topology-filter-${k}`}
                  checked={kindFilter[k]}
                  onChange={(e) => {
                    setKindFilter((f) => ({ ...f, [k]: e.target.checked }));
                  }}
                />
                <span style={{ color: kindColor(k) }}>{t(lang, `topology.kind.${k}`)}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            data-testid="topology-undo"
            className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
            disabled={!canEdit || past.length === 0}
            onClick={undo}
          >
            {t(lang, 'topology.undo')}
          </button>
          <button
            type="button"
            data-testid="topology-redo"
            className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
            disabled={!canEdit || future.length === 0}
            onClick={redo}
          >
            {t(lang, 'topology.redo')}
          </button>
          <button
            type="button"
            data-testid="topology-suggest-open"
            className="min-h-11 rounded border border-line px-3"
            onClick={() => {
              void openSuggest();
            }}
          >
            {t(lang, 'topology.suggest')}
          </button>
          {dirty && (
            <span className="text-sm font-semibold" data-testid="topology-dirty">
              {t(lang, 'topology.dirty')}
            </span>
          )}
          {canEdit && (
            <button
              type="button"
              data-testid="topology-save"
              className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
              disabled={!dirty || saving}
              onClick={() => {
                void save();
              }}
            >
              {saving ? t(lang, 'topology.saving') : t(lang, 'topology.save')}
            </button>
          )}
        </div>

        <div className="mt-2 grid gap-3 lg:grid-cols-[1fr_320px]">
          <div
            className="h-[560px] rounded border border-line"
            data-testid="topology-editor"
            aria-label={t(lang, 'topology.title')}
          >
            <ReactFlow<EquipmentNode, Edge>
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={NODE_TYPES}
              fitView
              onlyRenderVisibleElements={draft.nodes.length > 500}
              deleteKeyCode={null}
              nodesDraggable={canEdit}
              nodesConnectable={canEdit}
              onInit={(instance) => {
                instanceRef.current = instance;
              }}
              onNodesChange={(changes: NodeChangeset<EquipmentNode>) => {
                // Vị trí ghi vào draft khi kéo (history ở dragStop);
                // chọn node qua onSelectionChange.
                let next: TopologyFileView | null = null;
                for (const node of rfNodes) {
                  for (const change of changes.getForNode(node.id)) {
                    if (change.type === 'position' && change.position !== undefined) {
                      const pos: { x: number; y: number } = change.position;
                      const x = Math.round(pos.x);
                      const y = Math.round(pos.y);
                      const current: TopologyNodeView | undefined = (next ?? draft).nodes.find(
                        (n) => n.equipment === node.id,
                      );
                      // Guard chống vòng lặp render (React #185): chỉ
                      // ghi draft khi tọa độ thật đổi.
                      if (current !== undefined && current.x === x && current.y === y) continue;
                      const base: TopologyFileView = next ?? draft;
                      const updatedNodes: TopologyNodeView[] = base.nodes.map((n) =>
                        n.equipment === node.id ? { ...n, x, y } : n,
                      );
                      next = { ...base, nodes: updatedNodes };
                    }
                  }
                }
                if (next !== null) setDraft(next);
              }}
              onNodeDragStart={() => {
                setPast((p) => [...p.slice(-49), draft]);
                setFuture([]);
              }}
              onConnect={onConnect}
              onSelectionChange={({ nodes, edges }) => {
                const ids = nodes.map((n) => n.id);
                setSelectedNodes((prev) =>
                  prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids,
                );
                const edgeId = edges[0]?.id ?? null;
                setSelectedEdge((prev) => (prev === edgeId ? prev : edgeId));
              }}
              onEdgeClick={(_e, edge) => {
                setSelectedEdge(edge.id);
              }}
            >
              <Background />
              <Controls />
              <MiniMap pannable zoomable />
            </ReactFlow>
          </div>

          <aside className="rounded border border-line p-3" data-testid="topology-inspector">
            {selectedNode !== undefined ? (
              <div>
                <h2 className="font-bold">
                  {t(lang, 'topology.inspector.node')}: {selectedNode.equipment}
                </h2>
                <p className="text-sm text-muted">
                  {t(lang, 'topology.model')}: {equipmentById.get(selectedNode.equipment)?.model ?? '?'}
                  {equipmentById.get(selectedNode.equipment) === undefined &&
                    ` · ${t(lang, 'topology.orphan')}`}
                </p>
                <p className="text-sm">
                  {t(lang, 'topology.position')}: {selectedNode.x ?? '—'}, {selectedNode.y ?? '—'}
                </p>
                <label className="mt-2 block text-sm">
                  {t(lang, 'topology.group')}
                  <input
                    data-testid="topology-node-group"
                    className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                    value={selectedNode.group ?? ''}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const group = e.target.value;
                      setDraft({
                        ...draft,
                        nodes: draft.nodes.map((n) => {
                          if (n.equipment !== selectedNode.equipment) return n;
                          const rest = { ...n };
                          delete rest.group;
                          return group === '' ? rest : { ...rest, group };
                        }),
                      });
                    }}
                  />
                </label>
                <p className="mt-2 text-sm">
                  {t(lang, 'topology.ancestors')}:{' '}
                  {draftAncestors(draft, selectedNode.equipment).join(', ') || '—'}
                </p>
                <p className="text-sm">
                  {t(lang, 'topology.descendants')}:{' '}
                  {draftDescendants(draft, selectedNode.equipment).join(', ') || '—'}
                </p>
                {canEdit && (
                  <button
                    type="button"
                    data-testid="topology-delete-node"
                    className="mt-3 min-h-11 rounded border border-err px-3 font-semibold text-err"
                    onClick={() => {
                      if (window.confirm(t(lang, 'topology.deleteNode.confirm'))) {
                        mutate(removeNodes(draft, new Set([selectedNode.equipment])));
                        setSelectedNodes([]);
                      }
                    }}
                  >
                    {t(lang, 'topology.deleteNode')}
                  </button>
                )}
              </div>
            ) : selectedEdgeObj !== undefined ? (
              <div>
                <h2 className="font-bold">
                  {t(lang, 'topology.inspector.edge')}: {selectedEdgeObj.from} → {selectedEdgeObj.to}
                </h2>
                <label className="mt-2 block text-sm">
                  {t(lang, 'topology.filter')}
                  <select
                    data-testid="topology-edge-kind"
                    className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                    value={selectedEdgeObj.kind}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const kind = e.target.value as TopologyEdgeKind;
                      const updated = makeEdge(
                        selectedEdgeObj.from,
                        selectedEdgeObj.to,
                        kind,
                        selectedEdgeObj.viaTag,
                        selectedEdgeObj.note,
                      );
                      const issue = edgeAddIssue(
                        { ...draft, edges: draft.edges.filter((x) => x.id !== selectedEdgeObj.id) },
                        updated,
                      );
                      if (issue !== null) {
                        setNotice(`${issue.code}: ${issue.message}`);
                        return;
                      }
                      mutate({
                        ...draft,
                        edges: draft.edges.map((x) => (x.id === selectedEdgeObj.id ? updated : x)),
                      });
                      setSelectedEdge(updated.id);
                    }}
                  >
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {t(lang, `topology.kind.${k}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mt-2 block text-sm">
                  {t(lang, 'topology.viaTag')}
                  <input
                    data-testid="topology-edge-via"
                    className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                    value={selectedEdgeObj.viaTag ?? ''}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const viaTag = e.target.value;
                      setDraft({
                        ...draft,
                        edges: draft.edges.map((x) => {
                          if (x.id !== selectedEdgeObj.id) return x;
                          const rest = { ...x };
                          delete rest.viaTag;
                          return viaTag === '' ? rest : { ...rest, viaTag };
                        }),
                      });
                    }}
                  />
                </label>
                <label className="mt-2 block text-sm">
                  {t(lang, 'topology.note')}
                  <input
                    data-testid="topology-edge-note"
                    className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                    value={selectedEdgeObj.note ?? ''}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const note = e.target.value;
                      setDraft({
                        ...draft,
                        edges: draft.edges.map((x) => {
                          if (x.id !== selectedEdgeObj.id) return x;
                          const rest = { ...x };
                          delete rest.note;
                          return note === '' ? rest : { ...rest, note };
                        }),
                      });
                    }}
                  />
                </label>
                {canEdit && (
                  <button
                    type="button"
                    data-testid="topology-delete-edge"
                    className="mt-3 min-h-11 rounded border border-err px-3 font-semibold text-err"
                    onClick={() => {
                      mutate({ ...draft, edges: draft.edges.filter((x) => x.id !== selectedEdgeObj.id) });
                      setSelectedEdge(null);
                    }}
                  >
                    {t(lang, 'topology.deleteEdge')}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">{t(lang, 'topology.inspector.none')}</p>
            )}
            {selectedNodes.length > 1 && canEdit && (
              <button
                type="button"
                data-testid="topology-delete-nodes"
                className="mt-3 min-h-11 rounded border border-err px-3 font-semibold text-err"
                onClick={() => {
                  if (window.confirm(t(lang, 'topology.deleteNode.confirm'))) {
                    mutate(removeNodes(draft, new Set(selectedNodes)));
                    setSelectedNodes([]);
                  }
                }}
              >
                {t(lang, 'topology.deleteNode')} ({selectedNodes.length})
              </button>
            )}

            {canEdit && (
              <div className="mt-4 border-t border-line pt-3">
                <label className="block text-sm">
                  {t(lang, 'topology.addNode')}
                  <span className="mt-1 flex gap-2">
                    <select
                      data-testid="topology-add-node-select"
                      className="min-h-11 flex-1 rounded border border-line bg-surface px-2"
                      value={addEquipment}
                      onChange={(e) => {
                        setAddEquipment(e.target.value);
                      }}
                    >
                      <option value="">—</option>
                      {missingEquipment.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.id} · {e.model}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="topology-add-node"
                      className="min-h-11 rounded border border-line px-3 font-semibold disabled:opacity-50"
                      disabled={addEquipment === ''}
                      onClick={() => {
                        mutate({
                          ...draft,
                          nodes: [
                            ...draft.nodes,
                            { equipment: addEquipment, x: draft.nodes.length * 40, y: draft.nodes.length * 40 },
                          ],
                        });
                        setAddEquipment('');
                      }}
                    >
                      {t(lang, 'topology.addNode')}
                    </button>
                  </span>
                </label>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <label>
                    {t(lang, 'topology.from')}
                    <select
                      data-testid="topology-edge-from"
                      className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                      value={edgeForm.from}
                      onChange={(e) => {
                        setEdgeForm((f) => ({ ...f, from: e.target.value }));
                      }}
                    >
                      <option value="">—</option>
                      {draft.nodes.map((n) => (
                        <option key={n.equipment} value={n.equipment}>
                          {n.equipment}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t(lang, 'topology.to')}
                    <select
                      data-testid="topology-edge-to"
                      className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
                      value={edgeForm.to}
                      onChange={(e) => {
                        setEdgeForm((f) => ({ ...f, to: e.target.value }));
                      }}
                    >
                      <option value="">—</option>
                      {draft.nodes.map((n) => (
                        <option key={n.equipment} value={n.equipment}>
                          {n.equipment}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button
                  type="button"
                  data-testid="topology-add-edge"
                  className="mt-2 min-h-11 rounded border border-line px-3 font-semibold disabled:opacity-50"
                  disabled={edgeForm.from === '' || edgeForm.to === ''}
                  onClick={() => {
                    const edge = makeEdge(edgeForm.from, edgeForm.to, newKind);
                    const issue = edgeAddIssue(draft, edge);
                    if (issue !== null) {
                      setNotice(`${issue.code}: ${issue.message}`);
                      return;
                    }
                    setNotice(null);
                    mutate({ ...draft, edges: [...draft.edges, edge] });
                  }}
                >
                  {t(lang, 'topology.addEdge')} ({t(lang, `topology.kind.${newKind}`)})
                </button>
              </div>
            )}
          </aside>
        </div>

        <h2 className="mt-4 font-bold">{t(lang, 'topology.edgesTable')}</h2>
        <DataTable<TopologyEdgeView>
          rows={draft.edges}
          columns={edgeColumns}
          rowId={(e) => e.id}
          lang={lang}
          height={260}
          testId="topology-edges-table"
          renderCell={(row, column) =>
            column.id === 'actions' ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  data-testid={`topology-edge-select-${row.id}`}
                  className="min-h-11 rounded border border-line px-2"
                  onClick={() => {
                    setSelectedEdge(row.id);
                    setSelectedNodes([]);
                  }}
                >
                  {t(lang, 'topology.select')}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    data-testid={`topology-edge-delete-${row.id}`}
                    className="min-h-11 rounded border border-err px-2 text-err"
                    onClick={() => {
                      mutate({ ...draft, edges: draft.edges.filter((x) => x.id !== row.id) });
                    }}
                  >
                    {t(lang, 'topology.deleteEdge')}
                  </button>
                )}
              </span>
            ) : (
              String(column.accessor(row) ?? '')
            )
          }
        />

        <h2 className="mt-4 font-bold">{t(lang, 'topology.diagnostics')}</h2>
        <ul className="text-sm" data-testid="topology-diagnostics">
          {issues.map((issue, i) => (
            <li key={`${issue.code}-${String(i)}`} className={issue.severity === 'error' ? 'text-err' : ''}>
              {issue.code}: {issue.message}
            </li>
          ))}
          {issues.length === 0 && <li>—</li>}
        </ul>
      </ScreenState>

      {suggest !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'topology.suggest.title')}
          data-testid="topology-suggest-dialog"
        >
          <div className="max-h-[85vh] w-full max-w-3xl overflow-auto rounded bg-surface p-4 shadow">
            <h2 className="text-lg font-bold">{t(lang, 'topology.suggest.title')}</h2>
            <p className="text-sm text-muted">{suggest.sequenceNote}</p>
            {suggest.suggestions.length === 0 ? (
              <p className="mt-3">{t(lang, 'topology.suggest.none')}</p>
            ) : (
              <table className="mt-3 w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>{t(lang, 'topology.select')}</th>
                    <th>
                      {t(lang, 'topology.from')} → {t(lang, 'topology.to')}
                    </th>
                    <th>{t(lang, 'topology.suggest.confidence')}</th>
                    <th>{t(lang, 'topology.suggest.evidence')}</th>
                  </tr>
                </thead>
                <tbody>
                  {suggest.suggestions.map((s) => {
                    const key = `${s.from}->${s.to}:${s.kind}`;
                    return (
                      <tr key={key} className="border-t border-line align-top">
                        <td>
                          <input
                            type="checkbox"
                            data-testid={`topology-suggest-tick-${s.from}-${s.to}-${s.kind}`}
                            aria-label={`${s.from} ${s.to} ${s.kind}`}
                            checked={ticked.has(key)}
                            disabled={!canEdit}
                            onChange={(e) => {
                              setTicked((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(key);
                                else next.delete(key);
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td>
                          {s.from} → {s.to} [{t(lang, `topology.kind.${s.kind}`)}]
                          {s.viaTag !== undefined && ` · ${s.viaTag}`}
                        </td>
                        <td>{s.confidence}</td>
                        <td>
                          <ul>
                            {s.evidence.map((ev, i) => (
                              <li key={`${ev.source}-${String(i)}`}>
                                [{ev.source}] {ev.detail}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="mt-4 flex gap-2">
              {canEdit && suggest.suggestions.length > 0 && (
                <button
                  type="button"
                  data-testid="topology-suggest-apply"
                  className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
                  onClick={applyTicked}
                >
                  {t(lang, 'topology.suggest.apply')}
                </button>
              )}
              <button
                type="button"
                data-testid="topology-suggest-close"
                className="min-h-11 rounded border border-line px-4"
                onClick={() => {
                  setSuggest(null);
                }}
              >
                {t(lang, 'topology.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
