// Màn 3D twin read-only — @vcs/web (P6.6.1 Q2/Q3=A).
// Chunk Three.js (twin-scene) chỉ dynamic import khi scene tồn tại
// + WebGL khả dụng + không ép list: vắng twin.yaml/màn khác không
// tải chunk 3D. Tag live qua WS topic tags hiện có, coalesce áp
// màu 100 ms; alarm snapshot REST poll 2 s. Click node chọn +
// thông tin, nút mở FaceplatePopup hiện có — twin không ghi
// tag/journal/operator-log. Fallback list luôn dùng được khi
// không WebGL/context lost/model lỗi (TWN-W003).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TagValue, TwinSceneDto } from '@vcs/schemas';
import { fetchAlarms, type AlarmViewItem } from '../api/alarms.js';
import {
  fetchTwinModel,
  fetchTwinScene,
  putTwinYaml,
  validateTwinYaml,
} from '../api/twin.js';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import {
  formatTwinValue,
  resolveTwinLabel,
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
    const boundTags = new Set(
      (dto?.nodes ?? []).flatMap((n) => (n.tag !== undefined ? [n.tag] : [])),
    );
    const read = (): void => {
      const { defs, values } = useRunStore.getState();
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

  // Mount renderer: chỉ khi có scene + WebGL + không fallback.
  const sceneDto =
    dto !== null && dto.exists && dto.scene !== undefined && fallback === null ? dto : null;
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
        const modelBytes = await fetchTwinModel();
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
  }, [liveByNode, sceneReady]);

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
            {t(lang, 'twin.stats')}: {dto.scene.model}
            {dto.model !== undefined
              ? ` · ${String(dto.model.triangles)} ${t(lang, 'twin.stats.triangles')}${dto.model.drawnTriangles !== undefined && dto.model.drawnTriangles !== dto.model.triangles ? ` · ${String(dto.model.drawnTriangles)} ${t(lang, 'twin.stats.drawnTriangles')}` : ''} · ${String(dto.model.textures)} ${t(lang, 'twin.stats.textures')} · ${String(drawCalls ?? dto.model.drawCallsEstimate)} ${t(lang, 'twin.stats.drawCalls')}`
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
