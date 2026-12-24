// Màn 3D twin read-only — @vcs/web (P6.6.1 + P6.6.2 mapping editor/
// scene nhiều model/behaviors Q1–Q3=A).
// Chunk Three.js (twin-scene) chỉ dynamic import khi scene tồn tại
// + WebGL khả dụng + không ép list: vắng twin.yaml/màn khác không
// tải chunk 3D. Tag live qua WS topic tags hiện có, coalesce áp
// màu/behavior 100 ms theo simTime; alarm snapshot REST poll 2 s.
// Click node chọn + thông tin/mapping, nút mở FaceplatePopup hiện
// có — twin không ghi tag/journal/operator-log; mapping chỉ ghi
// định nghĩa twin.yaml khi engineer xác nhận tường minh (gợi ý theo
// tên chỉ điền nháp). Fallback list luôn dùng được khi không
// WebGL/context lost/model lỗi (TWN-W003), mapping/behavior dạng
// text vẫn hiện ở fallback.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  TagValue,
  TwinMappingAssignment,
  TwinMappingCatalogDto,
  TwinResolvedNodeDto,
  TwinSceneDto,
} from '@vcs/schemas';
import { fetchAlarms, type AlarmViewItem } from '../api/alarms.js';
import {
  TwinApiError,
  fetchTwinMappingCatalog,
  fetchTwinModel,
  fetchTwinScene,
  putTwinMapping,
  putTwinYaml,
  validateTwinMapping,
  validateTwinYaml,
} from '../api/twin.js';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { useShellStore } from '../shell/shell-store.js';
import { useSimStore } from '../store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import {
  evaluateTwinBehaviors,
  formatTwinValue,
  resolveTwinLabel,
  twinCatalogMatches,
  twinNodeLive,
  webglAvailable,
  type TwinQuality,
} from './twin-core.js';
import type { TwinSceneHandle } from './twin-scene.js';

const TEMPLATE_YAML = [
  'kind: twinScene',
  'version: 1',
  'synthetic: true',
  'scene:',
  '  model: twin/models/motor.glb',
  'nodes:',
  '  - id: M01',
  '    modelNode: M01_Body',
  '    equipment: M01',
  '    tag: RUN_FB',
  '',
].join('\n');

type FallbackReason = 'no-webgl' | 'context-lost' | 'model-error' | 'forced';

export default function TwinView(props: RouteViewProps) {
  const lang = props.lang;
  const role = useShellStore((s) => s.role);
  const [dto, setDto] = useState<TwinSceneDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [faceplateEquipment, setFaceplateEquipment] = useState<string | null>(null);
  const [hover, setHover] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const [fallback, setFallback] = useState<FallbackReason | null>(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('twinFallback') === '1'
      ? 'forced'
      : null,
  );
  const [fps, setFps] = useState<number | null>(null);
  const [quality, setQuality] = useState<TwinQuality>('high');
  const [drawCalls, setDrawCalls] = useState<number | null>(null);
  const [alarms, setAlarms] = useState<AlarmViewItem[]>([]);
  const [alarmStale, setAlarmStale] = useState(false);
  const [tagValues, setTagValues] = useState<ReadonlyMap<string, TagValue>>(new Map());
  const [simTimeMs, setSimTimeMs] = useState(0);
  const [mappingCatalog, setMappingCatalog] =
    useState<TwinMappingCatalogDto | null>(null);
  const [mappingSearch, setMappingSearch] = useState('');
  const [mappingDraft, setMappingDraft] = useState<{
    equipment: string;
    tag: string;
    alarmId: string;
    unit: string;
  }>({ equipment: '', tag: '', alarmId: '', unit: '' });
  const [mappingConfirmed, setMappingConfirmed] = useState(false);
  const [mappingBusy, setMappingBusy] = useState(false);
  const [mappingNotice, setMappingNotice] = useState<string | null>(null);
  const [mappingDiagnostics, setMappingDiagnostics] = useState<
    Array<{ code: string; message: string }>
  >([]);
  const [yamlDraft, setYamlDraft] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [validationDto, setValidationDto] = useState<TwinSceneDto | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TwinSceneHandle | null>(null);

  const reload = useCallback(async () => {
    const next = await fetchTwinScene();
    setDto(next);
    setYamlDraft((prev) => (prev === '' ? (next.yaml ?? '') : prev));
    setSelectedId((prev) =>
      prev !== null && next.nodes.some((n) => n.id === prev)
        ? prev
        : (next.nodes[0]?.id ?? null),
    );
  }, []);

  useEffect(() => {
    let alive = true;
    reload().catch((err: unknown) => {
      if (alive) setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      alive = false;
    };
  }, [reload]);

  // Tag live: subscribe WS tags + coalesce đọc store mỗi 100 ms
  // (delta 10 Hz không re-render từng delta, giá trị cuối thắng).
  useEffect(() => subscribeRunTags(), []);
  useEffect(() => {
    const boundTags = new Set([
      ...(dto?.nodes ?? []).flatMap((n) => (n.tag !== undefined ? [n.tag] : [])),
      ...(dto?.behaviors ?? []).flatMap((b) =>
        'tag' in b && b.tag !== undefined ? [b.tag] : [],
      ),
    ]);
    const read = (): void => {
      const { defs, values, simTimeMs: runSimTimeMs } = useRunStore.getState();
      // simTime chuẩn từ sim.state (tick cả khi không tag nào đổi —
      // tags.delta rỗng không phát, rotate hằng phải vẫn quay theo
      // simTime); run store chỉ fallback khi chưa có sim snapshot.
      const nextSimTimeMs = useSimStore.getState().sim?.simTimeMs ?? runSimTimeMs;
      setSimTimeMs((prev) => (prev === nextSimTimeMs ? prev : nextSimTimeMs));
      const next = new Map<string, TagValue>();
      defs.forEach((def, i) => {
        const value = values[i];
        if (boundTags.has(def.name) && value !== undefined) next.set(def.name, value);
      });
      setTagValues((prev) => {
        if (prev.size === next.size && [...next].every(([k, v]) => prev.get(k) === v)) {
          return prev;
        }
        return next;
      });
    };
    read();
    const timer = setInterval(read, 100);
    return () => { clearInterval(timer); };
  }, [dto]);

  // Alarm snapshot poll thưa 2 s (REST hiện có, không topic WS mới).
  useEffect(() => {
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const snapshot = await fetchAlarms();
        if (!alive) return;
        setAlarms(snapshot.alarms);
        setAlarmStale(false);
      } catch {
        if (alive) setAlarmStale(true);
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const liveByNode = useMemo(() => {
    const map = new Map<string, ReturnType<typeof twinNodeLive>>();
    for (const node of dto?.nodes ?? []) {
      map.set(node.id, twinNodeLive(node, tagValues, alarms));
    }
    return map;
  }, [dto, tagValues, alarms]);
  // Ref mới nhất để áp màu/chọn ngay khi mount xong (effect màu chạy
  // trước khi scene async sẵn sàng thì không mất lần áp đầu).
  const liveRef = useRef(liveByNode);
  liveRef.current = liveByNode;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  // Behavior tất định từ simTime + tag/alarm (mirror lõi, OQ-679):
  // cùng input + simTime -> cùng transform; đầu vào hỏng cô lập
  // TWN-W004 hiện ở panel, scene vẫn chạy.
  const behaviorEval = useMemo(
    () =>
      evaluateTwinBehaviors(dto?.behaviors ?? [], {
        simTimeMs,
        tagValues,
        alarmActive: new Set(
          alarms
            .filter((a) => a.state === 'active-unack' || a.state === 'active-ack')
            .map((a) => a.id),
        ),
      }),
    [dto, simTimeMs, tagValues, alarms],
  );
  const behaviorRef = useRef(behaviorEval);
  behaviorRef.current = behaviorEval;

  // Catalog mapping: engineer/instructor/witness (server viewData),
  // trainee không fetch/không thấy panel mapping. Gợi ý chỉ đề xuất.
  const canViewMapping = role !== 'trainee';
  useEffect(() => {
    if (!canViewMapping || dto?.exists !== true) return;
    let alive = true;
    fetchTwinMappingCatalog()
      .then((catalog) => {
        if (alive) setMappingCatalog(catalog);
      })
      .catch(() => {
        if (alive) setMappingCatalog(null);
      });
    return () => {
      alive = false;
    };
  }, [canViewMapping, dto?.exists, dto?.etag]);

  // Nháp mapping đồng bộ theo node đang chọn (object identity đổi
  // mỗi DTO mới — vd ngay sau lưu mapping). Chỉ đồng bộ nháp ở đây:
  // gộp reset notice vào effect này xóa "Đã lưu mapping" ngay sau
  // setDto+setMappingNotice cùng lượt lưu (gate P6.6.2).
  const selectedNodeForDraft = dto?.nodes.find((n) => n.id === selectedId);
  useEffect(() => {
    setMappingDraft({
      equipment: selectedNodeForDraft?.equipment ?? '',
      tag: selectedNodeForDraft?.tag ?? '',
      alarmId: selectedNodeForDraft?.alarmId ?? '',
      unit: selectedNodeForDraft?.unit ?? '',
    });
  }, [selectedNodeForDraft]);
  // Đổi node THẬT (selectedId đổi) mới bỏ xác nhận/chẩn đoán/notice
  // cũ — không mang xác nhận sang node khác, notice lưu/validate
  // của cùng node sống qua DTO reload sau lưu.
  useEffect(() => {
    setMappingConfirmed(false);
    setMappingDiagnostics([]);
    setMappingNotice(null);
  }, [selectedId]);

  // Mount renderer: chỉ khi có scene + WebGL + không fallback.
  const sceneDto =
    dto !== null &&
    dto.exists &&
    dto.scene !== undefined &&
    dto.scene.models.length > 0 &&
    fallback === null
      ? dto
      : null;
  const sceneReady = sceneDto !== null;
  useEffect(() => {
    if (sceneDto === null) return;
    if (!webglAvailable()) {
      setFallback('no-webgl');
      return;
    }
    const mountState: { disposed: boolean; handle: TwinSceneHandle | undefined } = {
      disposed: false,
      handle: undefined,
    };
    const wasDisposed = (): boolean => mountState.disposed;
    void (async () => {
      try {
        // Byte từng instance (dedupe theo sha256 khi cùng model lặp
        // instance — ngân sách khai báo vẫn đếm từng instance).
        const bytesBySha = new Map<string, Promise<ArrayBuffer>>();
        const modelBytes = new Map<string, ArrayBuffer>();
        for (const inst of sceneDto.scene?.models ?? []) {
          const cacheKey = inst.sha256 ?? inst.id;
          let pending = bytesBySha.get(cacheKey);
          if (pending === undefined) {
            pending = fetchTwinModel(inst.id);
            bytesBySha.set(cacheKey, pending);
          }
          modelBytes.set(inst.id, await pending);
        }
        const { mountTwinScene } = await import(
          /* viteChunkName: "twin-3d" */ './twin-scene.js'
        );
        if (wasDisposed() || containerRef.current === null) return;
        mountState.handle = await mountTwinScene(containerRef.current, sceneDto, modelBytes, {
          onPick: (nodeId) => { setSelectedId(nodeId); },
          onHover: (nodeId, x, y) => {
            setHover(nodeId === null ? null : { nodeId, x, y });
          },
          onStats: (nextFps, nextQuality, calls) => {
            setFps(nextFps);
            setQuality(nextQuality);
            setDrawCalls(calls);
          },
          onContextLost: () => { setFallback('context-lost'); },
        });
        if (wasDisposed()) {
          mountState.handle.dispose();
          return;
        }
        sceneRef.current = mountState.handle;
        const colors = new Map<string, string>();
        for (const [nodeId, live] of liveRef.current) colors.set(nodeId, live.color);
        mountState.handle.setNodeColors(colors);
        mountState.handle.setBehaviorTransforms(behaviorRef.current.transforms);
        mountState.handle.setSelected(selectedRef.current);
      } catch (err) {
        if (!wasDisposed()) {
          setFallback('model-error');
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      mountState.disposed = true;
      mountState.handle?.dispose();
      if (sceneRef.current === mountState.handle) sceneRef.current = null;
    };
    // sceneDto đổi (reload/lưu/fallback) -> dựng lại + dispose bản cũ.
  }, [sceneDto]);

  useEffect(() => {
    const colors = new Map<string, string>();
    for (const [nodeId, live] of liveByNode) colors.set(nodeId, live.color);
    sceneRef.current?.setNodeColors(colors);
    sceneRef.current?.setBehaviorTransforms(behaviorEval.transforms);
  }, [liveByNode, behaviorEval, sceneReady]);

  useEffect(() => {
    sceneRef.current?.setSelected(selectedId);
  }, [selectedId, sceneReady]);

  const selected = dto?.nodes.find((n) => n.id === selectedId);
  const selectedLive = selected !== undefined ? liveByNode.get(selected.id) : undefined;
  const hoverNode = hover !== null ? dto?.nodes.find((n) => n.id === hover.nodeId) : undefined;
  const hoverLive = hover !== null ? liveByNode.get(hover.nodeId) : undefined;
  const diagnostics = validationDto?.diagnostics ?? dto?.diagnostics ?? [];
  const isEngineer = role === 'engineer';

  const runEditor = async (fn: () => Promise<void>): Promise<void> => {
    setEditorBusy(true);
    setError(null);
    setEditorNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEditorBusy(false);
    }
  };

  // ---- Mapping editor (P6.6.2 Q1) ----
  const mappingAssignment = (): TwinMappingAssignment => ({
    equipment: mappingDraft.equipment === '' ? null : mappingDraft.equipment,
    tag: mappingDraft.tag === '' ? null : mappingDraft.tag,
    alarmId: mappingDraft.alarmId === '' ? null : mappingDraft.alarmId,
    unit: mappingDraft.unit === '' ? null : mappingDraft.unit,
  });
  const previewNode: TwinResolvedNodeDto | undefined =
    selected === undefined ? undefined : { ...selected };
  if (previewNode !== undefined) {
    if (mappingDraft.equipment === '') delete previewNode.equipment;
    else previewNode.equipment = mappingDraft.equipment;
    if (mappingDraft.tag === '') delete previewNode.tag;
    else previewNode.tag = mappingDraft.tag;
    if (mappingDraft.alarmId === '') delete previewNode.alarmId;
    else previewNode.alarmId = mappingDraft.alarmId;
    if (mappingDraft.unit === '') delete previewNode.unit;
    else previewNode.unit = mappingDraft.unit;
    previewNode.bound =
      mappingDraft.equipment !== '' ||
      mappingDraft.tag !== '' ||
      mappingDraft.alarmId !== '';
  }
  const previewLive =
    previewNode !== undefined
      ? twinNodeLive(previewNode, tagValues, alarms)
      : undefined;
  const runMapping = async (fn: () => Promise<void>): Promise<void> => {
    setMappingBusy(true);
    setMappingNotice(null);
    try {
      await fn();
    } catch (err) {
      if (err instanceof TwinApiError && err.diagnostics.length > 0) {
        setMappingDiagnostics(err.diagnostics);
      }
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMappingBusy(false);
    }
  };
  const applySuggestion = (kind: 'equipment' | 'tag', target: string): void => {
    // Gợi ý chỉ điền nháp — chưa lưu, chưa xác nhận.
    setMappingConfirmed(false);
    setMappingDiagnostics([]);
    if (kind === 'equipment') {
      setMappingDraft((prev) => ({ ...prev, equipment: target }));
    } else {
      const catalogTag = mappingCatalog?.tags.find((tag) => tag.name === target);
      setMappingDraft((prev) => ({
        ...prev,
        tag: target,
        unit: catalogTag?.unit ?? prev.unit,
      }));
    }
    setMappingNotice(t(lang, 'twin.mapping.suggestionDraft'));
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="twin-view">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 data-route-focus className="text-xl font-bold">
            {t(lang, 'twin.title')}
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">{t(lang, 'twin.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          {fallback === null ? (
            <button
              type="button"
              className={buttonClassName('secondary')}
              data-testid="twin-show-list"
              onClick={() => { setFallback('forced'); }}
            >
              {t(lang, 'twin.showList')}
            </button>
          ) : (
            <button
              type="button"
              className={buttonClassName('secondary')}
              data-testid="twin-show-canvas"
              onClick={() => {
                setFallback(null);
                setError(null);
              }}
            >
              {t(lang, 'twin.showCanvas')}
            </button>
          )}
          <button
            type="button"
            className={buttonClassName('secondary')}
            data-testid="twin-refresh"
            onClick={() => {
              setValidationDto(null);
              void reload().catch((err: unknown) => {
                setError(err instanceof Error ? err.message : String(err));
              });
            }}
          >
            {t(lang, 'twin.refresh')}
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Alert level="warning" lang={lang} code="TWN-W001" testId="twin-readonly-banner">
          {t(lang, 'twin.readOnlyBanner')}
          {dto?.synthetic === true ? ` ${t(lang, 'twin.synthetic')}` : ''}
        </Alert>
        {error !== null && (
          <Alert level="error" lang={lang} testId="twin-error">
            {error}
          </Alert>
        )}
        {alarmStale && dto?.exists === true && (
          <Alert level="warning" lang={lang} testId="twin-alarm-stale">
            {t(lang, 'twin.alarmStale')}
          </Alert>
        )}
        {dto === null && error === null && <p data-testid="twin-loading">{t(lang, 'twin.loading')}</p>}
        {dto !== null && !dto.exists && (
          <Alert level="info" lang={lang} testId="twin-empty">
            {t(lang, 'twin.empty')}
          </Alert>
        )}
        {fallback !== null && dto?.exists === true && (
          <Alert level="warning" lang={lang} code="TWN-W003" testId="twin-fallback">
            {t(lang, 'twin.fallback')} {t(lang, `twin.fallback.${fallback === 'no-webgl' ? 'noWebgl' : fallback === 'context-lost' ? 'contextLost' : fallback === 'model-error' ? 'modelError' : 'forced'}`)}
          </Alert>
        )}
      </div>

      {dto?.exists === true && dto.scene !== undefined && (
        <>
          <p className="mt-4 text-sm text-muted" data-testid="twin-stats">
            {t(lang, 'twin.stats')}:{' '}
            {dto.scene.models.map((m) => `${m.id}: ${m.model}`).join(' · ')}
            {dto.model !== undefined
              ? ` · ${String(dto.model.instances ?? dto.scene.models.length)} ${t(lang, 'twin.stats.instances')} · ${String(dto.model.triangles)} ${t(lang, 'twin.stats.triangles')}${dto.model.drawnTriangles !== undefined && dto.model.drawnTriangles !== dto.model.triangles ? ` · ${String(dto.model.drawnTriangles)} ${t(lang, 'twin.stats.drawnTriangles')}` : ''} · ${String(dto.model.primitives ?? 0)} ${t(lang, 'twin.stats.primitives')} · ${String(dto.model.textures)} ${t(lang, 'twin.stats.textures')} · ${String(drawCalls ?? dto.model.drawCallsEstimate)} ${t(lang, 'twin.stats.drawCalls')}`
              : ''}
            {fps !== null
              ? ` · ${t(lang, 'twin.stats.fps')} ${String(fps)} · ${t(lang, 'twin.stats.quality')} ${quality}`
              : ''}
          </p>
          {fallback === null && (
            <>
              <div
                ref={containerRef}
                className="relative mt-2 h-[480px] w-full overflow-hidden rounded border border-line bg-surface"
                data-testid="twin-canvas-wrap"
              />
              <p className="mt-1 text-xs text-muted">{t(lang, 'twin.canvasHint')}</p>
            </>
          )}
          {hover !== null && hoverNode !== undefined && hoverLive !== undefined && (
            <div
              className="pointer-events-none fixed z-50 rounded border border-line bg-surface px-2 py-1 text-xs shadow"
              style={{ left: hover.x + 12, top: hover.y + 12 }}
              data-testid="twin-tooltip"
            >
              <strong>{resolveTwinLabel(hoverNode, lang)}</strong>{' '}
              {t(lang, `twin.state.${hoverLive.state}`)}
              {hoverNode.tag !== undefined
                ? ` · ${hoverNode.tag} = ${formatTwinValue(hoverLive.tagValue, hoverNode.unit)}`
                : ''}
              {hoverNode.note !== undefined ? <div>{hoverNode.note}</div> : null}
            </div>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <h2 className="font-semibold">{t(lang, 'twin.nodes')}</h2>
              <div className="mt-2 overflow-x-auto rounded border border-line">
                <table className="w-full text-sm" data-testid="twin-node-list">
                  <thead>
                    <tr className="border-b border-line text-left">
                      <th className="px-3 py-2">{t(lang, 'twin.col.node')}</th>
                      <th className="px-3 py-2">{t(lang, 'twin.col.state')}</th>
                      <th className="px-3 py-2">{t(lang, 'twin.col.value')}</th>
                      <th className="px-3 py-2">{t(lang, 'twin.col.binding')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dto.nodes.map((node) => {
                      const live = liveByNode.get(node.id);
                      return (
                        <tr
                          key={node.id}
                          className={`border-b border-line ${node.id === selectedId ? 'bg-surface' : ''}`}
                        >
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              className="font-medium underline-offset-2 hover:underline"
                              data-testid={`twin-node-${node.id}`}
                              onClick={() => { setSelectedId(node.id); }}
                            >
                              {resolveTwinLabel(node, lang)}
                            </button>
                            {node.internal === true ? (
                              <span className="ml-2 text-xs text-muted">
                                {t(lang, 'twin.detail.internal')}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              aria-hidden
                              className="mr-2 inline-block h-3 w-3 rounded-full border border-line align-middle"
                              style={{ backgroundColor: live?.color ?? node.colors.unknown }}
                            />
                            {live !== undefined ? t(lang, `twin.state.${live.state}`) : '—'}
                          </td>
                          <td className="px-3 py-2">
                            {node.tag !== undefined
                              ? `${node.tag} = ${formatTwinValue(live?.tagValue, node.unit)}`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-muted">
                            {[node.equipment, node.alarmId, node.modelNode]
                              .filter((v) => v !== undefined)
                              .join(' · ') || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded border border-line bg-surface p-3" data-testid="twin-detail">
              <h2 className="font-semibold">{t(lang, 'twin.detail')}</h2>
              {selected === undefined ? (
                <p className="mt-2 text-sm text-muted">{t(lang, 'twin.detail.none')}</p>
              ) : (
                <>
                <dl className="mt-2 space-y-1 text-sm">
                  <div>
                    <dt className="inline font-medium">{t(lang, 'twin.col.node')}: </dt>
                    <dd className="inline">{resolveTwinLabel(selected, lang)} ({selected.id})</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">{t(lang, 'twin.col.state')}: </dt>
                    <dd className="inline">
                      {selectedLive !== undefined
                        ? t(lang, `twin.state.${selectedLive.state}`)
                        : '—'}
                    </dd>
                  </div>
                  {selected.equipment !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.equipment')}: </dt>
                      <dd className="inline">{selected.equipment}</dd>
                    </div>
                  )}
                  {selected.tag !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.tag')}: </dt>
                      <dd className="inline">
                        {selected.tag} = {formatTwinValue(selectedLive?.tagValue, selected.unit)}
                      </dd>
                    </div>
                  )}
                  {selectedLive?.alarm !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.alarm')}: </dt>
                      <dd className="inline">
                        {selectedLive.alarm.id} · {selectedLive.alarm.message[lang]} (
                        {selectedLive.alarm.state})
                      </dd>
                    </div>
                  )}
                  {selected.modelNode !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.modelNode')}: </dt>
                      <dd className="inline">{selected.modelNode}</dd>
                    </div>
                  )}
                  {selected.modelInstance !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.instance')}: </dt>
                      <dd className="inline">{selected.modelInstance}</dd>
                    </div>
                  )}
                  {selected.note !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.note')}: </dt>
                      <dd className="inline">{selected.note}</dd>
                    </div>
                  )}
                  {selected.internalNote !== undefined && (
                    <div>
                      <dt className="inline font-medium">{t(lang, 'twin.detail.internal')}: </dt>
                      <dd className="inline">{selected.internalNote}</dd>
                    </div>
                  )}
                </dl>
                  {selected.equipment !== undefined && (
                    <button
                      type="button"
                      className={`${buttonClassName('primary')} mt-3`}
                      data-testid="twin-open-faceplate"
                      onClick={() => { setFaceplateEquipment(selected.equipment ?? null); }}
                    >
                      {t(lang, 'twin.openFaceplate')}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}

      {dto?.exists === true && dto.scene !== undefined && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {canViewMapping && (
            <div className="rounded border border-line p-3" data-testid="twin-mapping">
              <h2 className="font-semibold">{t(lang, 'twin.mapping.title')}</h2>
              <p className="mt-1 text-sm text-muted">{t(lang, 'twin.mapping.hint')}</p>
              {selected === undefined ? (
                <p className="mt-2 text-sm text-muted">{t(lang, 'twin.detail.none')}</p>
              ) : (
                <>
                  <p className="mt-2 text-sm">
                    {t(lang, 'twin.mapping.node')}:{' '}
                    <strong>{resolveTwinLabel(selected, lang)}</strong> ({selected.id})
                    {selected.modelInstance !== undefined
                      ? ` · ${selected.modelInstance}/${selected.modelNode ?? ''}`
                      : ''}
                  </p>
                  {(mappingCatalog?.suggestions[selected.id] ?? []).length > 0 && (
                    <div className="mt-2" data-testid="twin-mapping-suggestions">
                      <p className="text-sm font-medium">{t(lang, 'twin.mapping.suggestions')}</p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {(mappingCatalog?.suggestions[selected.id] ?? []).map((suggestion) => (
                          <button
                            key={`${suggestion.kind}:${suggestion.target}`}
                            type="button"
                            className={buttonClassName('secondary')}
                            data-testid={`twin-suggestion-${suggestion.kind}-${suggestion.target}`}
                            disabled={!isEngineer}
                            onClick={() => {
                              applySuggestion(suggestion.kind, suggestion.target);
                            }}
                          >
                            {suggestion.kind}: {suggestion.target} ({String(suggestion.score)}{' '}
                            {suggestion.reason})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <label className="mt-3 block text-sm font-medium" htmlFor="twin-mapping-search">
                    {t(lang, 'twin.mapping.search')}
                  </label>
                  <input
                    id="twin-mapping-search"
                    className="mt-1 w-full rounded border border-line bg-surface p-2 text-sm"
                    data-testid="twin-mapping-search"
                    value={mappingSearch}
                    disabled={!isEngineer}
                    onChange={(event) => { setMappingSearch(event.target.value); }}
                  />
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <label className="block text-sm">
                      {t(lang, 'twin.detail.equipment')}
                      <select
                        className="mt-1 w-full rounded border border-line bg-surface p-2"
                        data-testid="twin-mapping-equipment"
                        value={mappingDraft.equipment}
                        disabled={!isEngineer}
                        onChange={(event) => {
                          setMappingConfirmed(false);
                          setMappingDraft((prev) => ({ ...prev, equipment: event.target.value }));
                        }}
                      >
                        <option value="">{t(lang, 'twin.mapping.none')}</option>
                        {(mappingCatalog?.equipment ?? [])
                          .filter(
                            (e) =>
                              e.id === mappingDraft.equipment ||
                              twinCatalogMatches(mappingSearch, e.id),
                          )
                          .map((e) => (
                            <option key={e.id} value={e.id}>{e.id}</option>
                          ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      {t(lang, 'twin.detail.tag')}
                      <select
                        className="mt-1 w-full rounded border border-line bg-surface p-2"
                        data-testid="twin-mapping-tag"
                        value={mappingDraft.tag}
                        disabled={!isEngineer}
                        onChange={(event) => {
                          const tagName = event.target.value;
                          const catalogTag = mappingCatalog?.tags.find(
                            (tag) => tag.name === tagName,
                          );
                          setMappingConfirmed(false);
                          setMappingDraft((prev) => ({
                            ...prev,
                            tag: tagName,
                            unit: catalogTag?.unit ?? prev.unit,
                          }));
                        }}
                      >
                        <option value="">{t(lang, 'twin.mapping.none')}</option>
                        {(mappingCatalog?.tags ?? [])
                          .filter(
                            (tag) =>
                              tag.name === mappingDraft.tag ||
                              twinCatalogMatches(mappingSearch, tag.name),
                          )
                          .map((tag) => (
                            <option key={tag.name} value={tag.name}>
                              {tag.name} ({tag.kind}{tag.unit !== undefined ? `, ${tag.unit}` : ''})
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      {t(lang, 'twin.detail.alarm')}
                      <select
                        className="mt-1 w-full rounded border border-line bg-surface p-2"
                        data-testid="twin-mapping-alarm"
                        value={mappingDraft.alarmId}
                        disabled={!isEngineer}
                        onChange={(event) => {
                          setMappingConfirmed(false);
                          setMappingDraft((prev) => ({ ...prev, alarmId: event.target.value }));
                        }}
                      >
                        <option value="">{t(lang, 'twin.mapping.none')}</option>
                        {(mappingCatalog?.alarms ?? [])
                          .filter(
                            (a) =>
                              a.id === mappingDraft.alarmId ||
                              twinCatalogMatches(mappingSearch, a.id),
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.id}{a.equipment !== undefined ? ` (${a.equipment})` : ''}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      {t(lang, 'twin.mapping.unit')}
                      <input
                        className="mt-1 w-full rounded border border-line bg-surface p-2"
                        data-testid="twin-mapping-unit"
                        value={mappingDraft.unit}
                        disabled={!isEngineer}
                        onChange={(event) => {
                          setMappingConfirmed(false);
                          setMappingDraft((prev) => ({ ...prev, unit: event.target.value }));
                        }}
                      />
                    </label>
                  </div>
                  {previewNode !== undefined && previewLive !== undefined && (
                    <p className="mt-3 text-sm" data-testid="twin-mapping-preview">
                      <span
                        aria-hidden
                        className="mr-2 inline-block h-3 w-3 rounded-full border border-line align-middle"
                        style={{ backgroundColor: previewLive.color }}
                      />
                      {t(lang, 'twin.mapping.preview')}: {resolveTwinLabel(previewNode, lang)}{' '}
                      {t(lang, `twin.state.${previewLive.state}`)}
                      {previewNode.tag !== undefined
                        ? ` · ${previewNode.tag} = ${formatTwinValue(previewLive.tagValue, previewNode.unit)}`
                        : ''}
                      {previewNode.equipment !== undefined
                        ? ` · ${previewNode.equipment}`
                        : ''}
                    </p>
                  )}
                  {mappingDiagnostics.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm" data-testid="twin-mapping-diagnostics">
                      {mappingDiagnostics.map((d, i) => (
                        <li key={`${d.code}-${String(i)}`} className="rounded border border-line px-3 py-2">
                          <strong>{d.code}</strong> {d.message}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!isEngineer ? (
                    <p className="mt-2 text-sm text-muted" data-testid="twin-mapping-readonly">
                      {t(lang, 'twin.mapping.readOnly')}
                    </p>
                  ) : (
                    <>
                      <label className="mt-3 flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          data-testid="twin-mapping-confirm"
                          checked={mappingConfirmed}
                          onChange={(event) => { setMappingConfirmed(event.target.checked); }}
                        />
                        {t(lang, 'twin.mapping.confirm')}
                      </label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={buttonClassName('secondary')}
                          data-testid="twin-mapping-validate"
                          disabled={mappingBusy}
                          onClick={() =>
                            void runMapping(async () => {
                              const result = await validateTwinMapping(
                                selected.id,
                                mappingAssignment(),
                              );
                              setMappingDiagnostics(result.diagnostics);
                              setMappingNotice(
                                result.diagnostics.length === 0
                                  ? t(lang, 'twin.mapping.valid')
                                  : t(lang, 'twin.mapping.invalid'),
                              );
                            })
                          }
                        >
                          {t(lang, 'twin.editor.validate')}
                        </button>
                        <button
                          type="button"
                          className={buttonClassName('primary')}
                          data-testid="twin-mapping-save"
                          disabled={mappingBusy || !mappingConfirmed || dto.etag === undefined}
                          onClick={() =>
                            void runMapping(async () => {
                              if (dto.etag === undefined) return;
                              const saved = await putTwinMapping(
                                dto.etag,
                                selected.id,
                                mappingAssignment(),
                                mappingConfirmed,
                              );
                              setDto(saved);
                              setYamlDraft(saved.yaml ?? '');
                              setValidationDto(null);
                              setMappingConfirmed(false);
                              setMappingDiagnostics([]);
                              setMappingNotice(t(lang, 'twin.mapping.saved'));
                            })
                          }
                        >
                          {t(lang, 'twin.mapping.save')}
                        </button>
                      </div>
                    </>
                  )}
                  {mappingNotice !== null && (
                    <p className="mt-2 text-sm" data-testid="twin-mapping-notice">
                      {mappingNotice}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          <div className="rounded border border-line p-3" data-testid="twin-behaviors">
            <h2 className="font-semibold">{t(lang, 'twin.behaviors.title')}</h2>
            <p className="mt-1 text-sm text-muted">
              {t(lang, 'twin.behaviors.hint')} · simTime {String(simTimeMs)} ms
            </p>
            {behaviorEval.results.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t(lang, 'twin.behaviors.none')}</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {behaviorEval.results.map((result) => (
                  <li
                    key={result.behaviorId}
                    className="rounded border border-line px-3 py-2"
                    data-testid={`twin-behavior-${result.behaviorId}`}
                  >
                    <strong>{result.behaviorId}</strong> {result.kind} → {result.node}
                    {result.value !== undefined
                      ? ` · ${result.kind === 'tankLevel' ? `scaleY ${result.value.toFixed(3)}` : `${result.value.toFixed(1)}°`}`
                      : ''}
                    {result.blinkOn !== undefined
                      ? ` · ${result.blinkOn ? t(lang, 'twin.behaviors.blinkOn') : t(lang, 'twin.behaviors.blinkOff')}`
                      : ''}
                    {result.problem !== undefined ? (
                      <span className="text-muted"> · {result.problem}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="mt-6">
        <h2 className="font-semibold">{t(lang, 'twin.diagnostics')}</h2>
        {diagnostics.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{t(lang, 'twin.diagnostics.none')}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm" data-testid="twin-diagnostics">
            {diagnostics.map((d, i) => (
              <li key={`${d.code}-${String(i)}`} className="rounded border border-line px-3 py-2">
                <strong>{d.code}</strong> [{d.severity}] {d.message}
                {d.hint !== undefined ? <span className="text-muted"> — {d.hint}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 rounded border border-line p-3">
        <h2 className="font-semibold">{t(lang, 'twin.editor.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t(lang, 'twin.editor.hint')}</p>
        {!isEngineer ? (
          <p className="mt-2 text-sm text-muted" data-testid="twin-editor-readonly">
            {t(lang, 'twin.editor.readOnly')}
          </p>
        ) : (
          <>
            <label className="mt-3 block text-sm font-medium" htmlFor="twin-yaml-editor">
              twin/twin.yaml{dto?.etag !== undefined ? ` · etag ${dto.etag.slice(0, 12)}…` : ''}
            </label>
            <textarea
              id="twin-yaml-editor"
              className="mt-1 h-56 w-full rounded border border-line bg-surface p-2 font-mono text-xs"
              data-testid="twin-yaml-editor"
              value={yamlDraft}
              onChange={(event) => { setYamlDraft(event.target.value); }}
              spellCheck={false}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {yamlDraft === '' && (
                <button
                  type="button"
                  className={buttonClassName('secondary')}
                  data-testid="twin-editor-template"
                  onClick={() => { setYamlDraft(TEMPLATE_YAML); }}
                >
                  {t(lang, 'twin.editor.template')}
                </button>
              )}
              <button
                type="button"
                className={buttonClassName('secondary')}
                data-testid="twin-editor-validate"
                disabled={editorBusy || yamlDraft.trim() === ''}
                onClick={() =>
                  void runEditor(async () => {
                    setValidationDto(await validateTwinYaml(yamlDraft));
                    setEditorNotice(t(lang, 'twin.editor.validated'));
                  })
                }
              >
                {t(lang, 'twin.editor.validate')}
              </button>
              <button
                type="button"
                className={buttonClassName('primary')}
                data-testid="twin-editor-save"
                disabled={editorBusy || yamlDraft.trim() === ''}
                onClick={() =>
                  void runEditor(async () => {
                    const saved = await putTwinYaml(yamlDraft, dto?.etag);
                    setDto(saved);
                    setYamlDraft(saved.yaml ?? yamlDraft);
                    setValidationDto(null);
                    setEditorNotice(t(lang, 'twin.editor.saved'));
                  })
                }
              >
                {editorBusy ? t(lang, 'twin.editor.saving') : t(lang, 'twin.editor.save')}
              </button>
            </div>
            {editorNotice !== null && (
              <p className="mt-2 text-sm" data-testid="twin-editor-notice">
                {editorNotice}
              </p>
            )}
          </>
        )}
      </div>

      {faceplateEquipment !== null && props.projectId !== null && (
        <FaceplatePopup
          equipmentId={faceplateEquipment}
          lang={lang}
          projectId={props.projectId}
          onClose={() => { setFaceplateEquipment(null); }}
          navigate={props.navigate}
        />
      )}
    </section>
  );
}
