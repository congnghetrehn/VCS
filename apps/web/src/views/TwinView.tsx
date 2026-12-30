// Màn 3D twin read-only — @vcs/web (P6.6.1 + P6.6.2 mapping editor/
// scene nhiều model/behaviors + P6.6.3 tương tác đồng bộ chọn/
// isolate/bookmark/đo + behaviors mở rộng/rotate tích phân Q1–Q3=A).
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
  TwinBookmarkDef,
  TwinBookmarksDto,
  TwinMappingAssignment,
  TwinMappingCatalogDto,
  TwinResolvedNodeDto,
  TwinSceneDto,
  TwinVec3,
} from '@vcs/schemas';
import { fetchAlarms, type AlarmViewItem } from '../api/alarms.js';
import {
  TwinApiError,
  fetchTwinBookmarks,
  fetchTwinMappingCatalog,
  fetchTwinModel,
  fetchTwinScene,
  putTwinBookmarks,
  putTwinBehavior,
  putTwinMapping,
  putTwinYaml,
  validateTwinMapping,
  validateTwinYaml,
} from '../api/twin.js';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { useSharedSelectionStore } from '../selection/selection-store.js';
import { useShellStore } from '../shell/shell-store.js';
import { useSimStore } from '../store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import {
  evaluateTwinBehaviors,
  formatTwinValue,
  measureTwinDistance,
  observeTwinRotateSpeed,
  parseTwinMeasurePoint,
  resolveTwinLabel,
  twinCatalogMatches,
  twinEngTagValues,
  twinNodeLive,
  twinRotateEffectiveSpeed,
  webglAvailable,
  type TwinQuality,
  type TwinRotateSpeedSample,
} from './twin-core.js';
import type { TwinSceneHandle } from './twin-scene.js';
import { useDirtyGuard } from '../router/router-react.js';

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
  // Nháp gợi ý behavior theo vai (P6.6.4): sửa tốc độ/scale + xác
  // nhận mới ghi; key theo node+behavior để không mang nháp sang node khác.
  const [behaviorDraft, setBehaviorDraft] = useState<{
    key: string;
    speed: string;
    scale: string;
    confirmed: boolean;
  }>({ key: '', speed: '', scale: '', confirmed: false });
  const [behaviorBusy, setBehaviorBusy] = useState(false);
  const [behaviorNotice, setBehaviorNotice] = useState<string | null>(null);
  const [yamlDraft, setYamlDraft] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [validationDto, setValidationDto] = useState<TwinSceneDto | null>(null);
  // Trạng thái xem P6.6.3: isolate/ẩn/bookmark/đo/lịch sử rotate.
  // Chỉ hiển thị phía client + bookmark lưu server; không ghi
  // tag/journal/lệnh, ref internal không có trong DTO vai thấp.
  const [isolatedNodeIds, setIsolatedNodeIds] = useState<string[] | null>(null);
  const [hiddenNodeIds, setHiddenNodeIds] = useState<string[]>([]);
  const [isolatedInstanceId, setIsolatedInstanceId] = useState<string | null>(null);
  const [bookmarksDto, setBookmarksDto] = useState<TwinBookmarksDto | null>(null);
  const [bookmarkName, setBookmarkName] = useState('');
  const [bookmarkInternal, setBookmarkInternal] = useState(false);
  const [bookmarkNotice, setBookmarkNotice] = useState<string | null>(null);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [measureAText, setMeasureAText] = useState('0, 0, 0');
  const [measureBText, setMeasureBText] = useState('3, 4, 0');
  const [measureClickMode, setMeasureClickMode] = useState(false);
  const [measureNotice, setMeasureNotice] = useState<string | null>(null);
  const measureNextRef = useRef<'A' | 'B'>('A');
  const [rotateHistory, setRotateHistory] = useState<
    ReadonlyMap<string, readonly TwinRotateSpeedSample[]>
  >(new Map());
  const sharedEquipmentId = useSharedSelectionStore((st) => st.equipmentId);
  const sharedTagName = useSharedSelectionStore((st) => st.tagName);
  const sharedTwinNodeId = useSharedSelectionStore((st) => st.twinNodeId);
  const sharedSource = useSharedSelectionStore((st) => st.source);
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
      ...(dto?.behaviors ?? []).flatMap((b) => [
        ...('tag' in b && b.tag !== undefined ? [b.tag] : []),
        ...(b.kind === 'rotate' && b.enableTag !== undefined ? [b.enableTag] : []),
      ]),
    ]);
    const read = (): void => {
      const { defs, values, simTimeMs: runSimTimeMs } = useRunStore.getState();
      // simTime chuẩn từ sim.state (tick cả khi không tag nào đổi —
      // tags.delta rỗng không phát, rotate hằng phải vẫn quay theo
      // simTime); run store chỉ fallback khi chưa có sim snapshot.
      const nextSimTimeMs = useSimStore.getState().sim?.simTimeMs ?? runSimTimeMs;
      setSimTimeMs((prev) => (prev === nextSimTimeMs ? prev : nextSimTimeMs));
      // Twin đọc giá trị eng theo unit khai (behavior/node): chuyển
      // raw TagDB → eng theo scaling tag tại biên này, như Watch.
      const next = twinEngTagValues(defs, values, boundTags);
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
        rotateHistory,
        lang,
      }),
    [dto, simTimeMs, tagValues, alarms, rotateHistory, lang],
  );
  const behaviorRef = useRef(behaviorEval);
  behaviorRef.current = behaviorEval;

  // Lịch sử quan sát tốc độ rotate theo tag (P6.6.3 Q2): mẫu tại
  // simTime khi giá trị đổi (nén đoạn cùng tốc độ), đoạn tag hỏng
  // sau khi đã có mẫu ghi null (tốc độ đoạn 0 + W004 ở evaluate),
  // simTime lùi rồi chạy lại cắt nhánh tương lai (observeTwinRotateSpeed).
  useEffect(() => {
    const rotateBehaviors = (dto?.behaviors ?? []).filter(
      (b) => b.kind === 'rotate' && (b.tag !== undefined || b.enableTag !== undefined),
    );
    if (rotateBehaviors.length === 0) return;
    setRotateHistory((prev) => {
      let next: Map<string, readonly TwinRotateSpeedSample[]> | null = null;
      for (const behavior of rotateBehaviors) {
        if (behavior.kind !== 'rotate') continue;
        const existing = prev.get(behavior.id) ?? [];
        // Mẫu lịch sử là tốc độ HIỆU DỤNG (tag × scale, cổng enableTag):
        // enable đổi trạng thái cũng cắt mẫu đúng thời điểm (P6.6.4).
        const effective = twinRotateEffectiveSpeed(behavior, tagValues);
        if (effective.problem !== undefined && existing.length === 0) continue;
        const speed = effective.speedDegPerSec ?? null;
        const observed = observeTwinRotateSpeed(existing, simTimeMs, speed);
        const unchanged =
          observed.length === existing.length &&
          observed.every(
            (sample, i) =>
              sample.simTimeMs === (existing[i] as TwinRotateSpeedSample).simTimeMs &&
              sample.speedDegPerSec === (existing[i] as TwinRotateSpeedSample).speedDegPerSec,
          );
        if (!unchanged) {
          next ??= new Map(prev);
          next.set(behavior.id, observed);
        }
      }
      return next ?? prev;
    });
  }, [dto, tagValues, simTimeMs]);

  // Chọn node twin -> selection dùng chung (Watch/faceplate đọc).
  const selectNode = useCallback(
    (nodeId: string) => {
      setSelectedId(nodeId);
      const node = dto?.nodes.find((n) => n.id === nodeId);
      useSharedSelectionStore.getState().setSelection(
        {
          twinNodeId: nodeId,
          equipmentId: node?.equipment ?? null,
          tagName: node?.tag ?? null,
        },
        'twin',
      );
    },
    [dto],
  );
  const selectNodeRef = useRef(selectNode);
  selectNodeRef.current = selectNode;

  // Selection từ Watch/faceplate-HMI -> twin chọn node khớp (ưu tiên
  // tag chính xác, sau thiết bị). Chỉ setSelectedId, không ghi ngược
  // store (nguồn chọn giữ nguyên, tránh vòng effect).
  useEffect(() => {
    if (sharedSource === null || sharedSource === 'twin' || dto === null) return;
    const match =
      (sharedTagName !== null
        ? dto.nodes.find((n) => n.tag === sharedTagName)
        : undefined) ??
      (sharedEquipmentId !== null
        ? dto.nodes.find((n) => n.equipment === sharedEquipmentId)
        : undefined);
    if (match !== undefined) {
      setSelectedId((prev) => (prev === match.id ? prev : match.id));
    }
  }, [sharedSource, sharedTagName, sharedEquipmentId, dto]);

  // Bookmark đã lọc vai từ server; nạp khi scene tồn tại/đổi etag.
  useEffect(() => {
    if (dto?.exists !== true) return;
    let alive = true;
    fetchTwinBookmarks()
      .then((next) => {
        if (alive) setBookmarksDto(next);
      })
      .catch((err: unknown) => {
        if (alive) {
          setBookmarkNotice(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      alive = false;
    };
  }, [dto?.exists, dto?.etag]);

  // Đo 2 điểm: parse + tính thuần twin-core (mirror lõi), lỗi
  // TWN-E009 hiện tường minh, không số giả.
  const measureA = useMemo(() => parseTwinMeasurePoint(measureAText), [measureAText]);
  const measureB = useMemo(() => parseTwinMeasurePoint(measureBText), [measureBText]);
  const measureScale = dto?.scene?.measure ?? { metersPerUnit: 1, unit: 'm' };
  const measureResult = useMemo(() => {
    if (measureA.point === undefined || measureB.point === undefined) return null;
    return measureTwinDistance(measureA.point, measureB.point, measureScale.metersPerUnit);
  }, [measureA, measureB, measureScale.metersPerUnit]);
  const measureProblem =
    measureA.problem ?? measureB.problem ?? measureResult?.problem ?? null;
  const viewFilterRef = useRef({ isolatedNodeIds, hiddenNodeIds, isolatedInstanceId });
  viewFilterRef.current = { isolatedNodeIds, hiddenNodeIds, isolatedInstanceId };
  const measurePointsRef = useRef<{ a: TwinVec3 | null; b: TwinVec3 | null }>({
    a: null,
    b: null,
  });
  measurePointsRef.current = {
    a: measureA.point ?? null,
    b: measureB.point ?? null,
  };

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

  // Dirty guard (OQ-712): nháp mapping/behavior/yaml chưa ghi →
  // rời màn phải hỏi, không mất im lặng.
  useDirtyGuard(
    'twin',
    behaviorDraft.key !== '' ||
      yamlDraft !== (dto?.yaml ?? '') ||
      mappingDraft.equipment !== (selectedNodeForDraft?.equipment ?? '') ||
      mappingDraft.tag !== (selectedNodeForDraft?.tag ?? '') ||
      mappingDraft.alarmId !== (selectedNodeForDraft?.alarmId ?? '') ||
      mappingDraft.unit !== (selectedNodeForDraft?.unit ?? ''),
  );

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
          onPick: (nodeId) => { selectNodeRef.current(nodeId); },
          onMeasurePoint: (point) => {
            const text = point.map((c) => String(Math.round(c * 1000) / 1000)).join(', ');
            if (measureNextRef.current === 'A') {
              setMeasureAText(text);
              measureNextRef.current = 'B';
            } else {
              setMeasureBText(text);
              measureNextRef.current = 'A';
            }
            setMeasureNotice(null);
          },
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
        mountState.handle.setViewFilter({
          isolatedNodeIds:
            viewFilterRef.current.isolatedNodeIds !== null
              ? new Set(viewFilterRef.current.isolatedNodeIds)
              : null,
          hiddenNodeIds: new Set(viewFilterRef.current.hiddenNodeIds),
          isolatedInstanceId: viewFilterRef.current.isolatedInstanceId,
        });
        mountState.handle.setMeasurePoints(
          measurePointsRef.current.a,
          measurePointsRef.current.b,
        );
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

  useEffect(() => {
    sceneRef.current?.setViewFilter({
      isolatedNodeIds: isolatedNodeIds !== null ? new Set(isolatedNodeIds) : null,
      hiddenNodeIds: new Set(hiddenNodeIds),
      isolatedInstanceId,
    });
  }, [isolatedNodeIds, hiddenNodeIds, isolatedInstanceId, sceneReady]);

  useEffect(() => {
    sceneRef.current?.setMeasureMode(measureClickMode);
  }, [measureClickMode, sceneReady]);
  useEffect(() => {
    sceneRef.current?.setMeasurePoints(measureA.point ?? null, measureB.point ?? null);
  }, [measureA, measureB, sceneReady]);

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

  // ---- Bookmark + đo (P6.6.3 Q1) ----
  const formatPoint = (point: TwinVec3): string =>
    point.map((c) => String(Math.round(c * 1000) / 1000)).join(', ');
  const useSelectedForMeasure = (which: 'A' | 'B'): void => {
    if (selected === undefined) return;
    const world = sceneRef.current?.getNodeWorldPosition(selected.id);
    const instance = dto?.scene?.models.find(
      (m) => m.id === (selected.modelInstance ?? dto.scene?.models[0]?.id),
    );
    const fallback: TwinVec3 | null =
      selected.transform?.position !== undefined && instance !== undefined
        ? [
            instance.transform.position[0] + selected.transform.position[0],
            instance.transform.position[1] + selected.transform.position[1],
            instance.transform.position[2] + selected.transform.position[2],
          ]
        : null;
    const point = world ?? fallback;
    if (point === null) {
      setMeasureNotice(
        `TWN-E009 node '${selected.id}' ${t(lang, 'twin.measure.noScene')}`,
      );
      return;
    }
    if (which === 'A') setMeasureAText(formatPoint(point));
    else setMeasureBText(formatPoint(point));
    setMeasureNotice(null);
  };
  const applyBookmark = (bookmark: TwinBookmarkDef): void => {
    // Phòng thủ sâu: ref không có trong DTO vai hiện hành bị bỏ qua
    // (server đã lọc bookmark internal cho vai thấp).
    const visibleNodeIds = new Set((dto?.nodes ?? []).map((n) => n.id));
    const visibleInstanceIds = new Set((dto?.scene?.models ?? []).map((m) => m.id));
    sceneRef.current?.setCamera({
      position: bookmark.camera.position,
      target: bookmark.camera.target,
      fov: bookmark.camera.fov ?? dto?.scene?.camera.fov ?? 45,
    });
    if (
      bookmark.selectedNodeId !== undefined &&
      visibleNodeIds.has(bookmark.selectedNodeId)
    ) {
      selectNode(bookmark.selectedNodeId);
    }
    const isolated = (bookmark.isolatedNodeIds ?? []).filter((id) =>
      visibleNodeIds.has(id),
    );
    setIsolatedNodeIds(isolated.length > 0 ? isolated : null);
    setHiddenNodeIds(
      (bookmark.hiddenNodeIds ?? []).filter((id) => visibleNodeIds.has(id)),
    );
    setIsolatedInstanceId(
      bookmark.isolatedInstanceId !== undefined &&
        visibleInstanceIds.has(bookmark.isolatedInstanceId)
        ? bookmark.isolatedInstanceId
        : null,
    );
    setBookmarkNotice(t(lang, 'twin.bookmark.applied'));
  };
  const runBookmarks = async (
    next: TwinBookmarkDef[],
    successNotice: string,
  ): Promise<void> => {
    setBookmarkBusy(true);
    try {
      const saved = await putTwinBookmarks(next, bookmarksDto?.etag);
      setBookmarksDto(saved);
      setBookmarkNotice(successNotice);
    } catch (err) {
      setBookmarkNotice(err instanceof Error ? err.message : String(err));
      // Etag lệch/lỗi ghi: nạp lại danh sách server để không ghi đè lặng.
      fetchTwinBookmarks()
        .then((fresh) => { setBookmarksDto(fresh); })
        .catch(() => undefined);
    } finally {
      setBookmarkBusy(false);
    }
  };
  const saveCurrentBookmark = (): void => {
    const existing = bookmarksDto?.bookmarks ?? [];
    const name =
      bookmarkName.trim() !== ''
        ? bookmarkName.trim()
        : `Bookmark ${String(existing.length + 1)}`;
    const slug =
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'bookmark';
    let id = /^[a-z]/.test(slug) ? slug : `bm-${slug}`;
    let suffix = 2;
    while (existing.some((b) => b.id === id)) {
      id = `${slug}-${String(suffix)}`;
      suffix += 1;
    }
    const camera = sceneRef.current?.getCamera() ??
      (dto?.scene !== undefined
        ? {
            position: dto.scene.camera.position,
            target: dto.scene.camera.target,
            fov: dto.scene.camera.fov,
          }
        : { position: [6, 4.5, 8] as TwinVec3, target: [0, 0.8, 0] as TwinVec3, fov: 45 });
    const bookmark: TwinBookmarkDef = {
      id,
      name,
      camera,
      ...(selectedId !== null ? { selectedNodeId: selectedId } : {}),
      ...(isolatedNodeIds !== null && isolatedNodeIds.length > 0
        ? { isolatedNodeIds }
        : {}),
      ...(hiddenNodeIds.length > 0 ? { hiddenNodeIds } : {}),
      ...(isolatedInstanceId !== null ? { isolatedInstanceId } : {}),
      ...(bookmarkInternal || selected?.internal === true
        ? { internal: true }
        : {}),
    };
    setBookmarkName('');
    void runBookmarks([...existing, bookmark], t(lang, 'twin.bookmark.saved'));
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="twin-view">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-group-control uppercase">
            {t(lang, 'menu.group.control')}
          </p>
          <h1 data-route-focus className="text-xl font-bold">
            {t(lang, 'twin.title')}
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">{t(lang, 'twin.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          {fallback === null ? (
            <Button
              data-testid="twin-show-list"
              onClick={() => { setFallback('forced'); }}
            >
              {t(lang, 'twin.showList')}
            </Button>
          ) : (
            <Button
              data-testid="twin-show-canvas"
              onClick={() => {
                setFallback(null);
                setError(null);
              }}
            >
              {t(lang, 'twin.showCanvas')}
            </Button>
          )}
          <Button variant="ghost"
            data-testid="twin-refresh"
            onClick={() => {
              setValidationDto(null);
              void reload().catch((err: unknown) => {
                setError(err instanceof Error ? err.message : String(err));
              });
            }}
          >
            {t(lang, 'twin.refresh')}
          </Button>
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
                              onClick={() => { selectNode(node.id); }}
                            >
                              {resolveTwinLabel(node, lang)}
                            </button>
                            {node.internal === true ? (
                              <span className="ml-2 text-xs text-muted">
                                {t(lang, 'twin.detail.internal')}
                              </span>
                            ) : null}
                            {hiddenNodeIds.includes(node.id) && (
                              <span className="ml-2 text-xs text-muted" data-testid={`twin-node-hidden-${node.id}`}>
                                {t(lang, 'twin.view.hiddenBadge')}
                              </span>
                            )}
                            {isolatedNodeIds !== null &&
                              isolatedNodeIds.includes(node.id) && (
                                <span className="ml-2 text-xs text-muted" data-testid={`twin-node-isolated-${node.id}`}>
                                  {t(lang, 'twin.view.isolatedBadge')}
                                </span>
                              )}
                            {behaviorEval.transforms.get(node.id)?.visible === false && (
                              <span className="ml-2 text-xs text-muted" data-testid={`twin-node-behavior-hidden-${node.id}`}>
                                {t(lang, 'twin.view.behaviorHiddenBadge')}
                              </span>
                            )}
                            {behaviorEval.transforms.get(node.id)?.labelText !== undefined && (
                              <span className="ml-2 text-xs" data-testid={`twin-node-label-${node.id}`}>
                                {behaviorEval.transforms.get(node.id)?.labelText}
                              </span>
                            )}
                            {behaviorEval.transforms.get(node.id)?.hotspotText !== undefined && (
                              <span className="ml-2 text-xs font-semibold" data-testid={`twin-node-hotspot-${node.id}`}>
                                {behaviorEval.transforms.get(node.id)?.hotspotText}
                              </span>
                            )}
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
                    <Button variant="primary"
                      data-testid="twin-open-faceplate"
                      onClick={() => { setFaceplateEquipment(selected.equipment ?? null); }}
                     className="mt-3">
                      {t(lang, 'twin.openFaceplate')}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}

      {dto?.exists === true && dto.scene !== undefined && (
        <div className="mt-6 rounded border border-line p-3" data-testid="twin-view-tools">
          <h2 className="font-semibold">{t(lang, 'twin.view.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t(lang, 'twin.view.hint')}</p>
          <p className="mt-2 text-sm" data-testid="twin-selection-sync">
            {t(lang, 'twin.view.selectionSync')}:{' '}
            {sharedSource === null
              ? t(lang, 'twin.view.selectionNone')
              : `${sharedSource} · ${[
                  sharedTwinNodeId !== null ? `node ${sharedTwinNodeId}` : null,
                  sharedEquipmentId !== null
                    ? `${t(lang, 'twin.detail.equipment')} ${sharedEquipmentId}`
                    : null,
                  sharedTagName !== null ? `tag ${sharedTagName}` : null,
                ]
                  .filter((v) => v !== null)
                  .join(' · ')}`}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Button
              data-testid="twin-isolate-selected"
              disabled={selectedId === null}
              onClick={() => {
                if (selectedId !== null) {
                  setIsolatedNodeIds([selectedId]);
                  setHiddenNodeIds((prev) => prev.filter((id) => id !== selectedId));
                }
              }}
            >
              {t(lang, 'twin.view.isolateSelected')}
            </Button>
            <Button
              data-testid="twin-hide-selected"
              disabled={selectedId === null}
              onClick={() => {
                if (selectedId !== null) {
                  setHiddenNodeIds((prev) =>
                    prev.includes(selectedId) ? prev : [...prev, selectedId],
                  );
                  setIsolatedNodeIds((prev) =>
                    prev === null ? null : prev.filter((id) => id !== selectedId),
                  );
                }
              }}
            >
              {t(lang, 'twin.view.hideSelected')}
            </Button>
            <Button variant="ghost"
              data-testid="twin-show-all"
              onClick={() => {
                setIsolatedNodeIds(null);
                setHiddenNodeIds([]);
                setIsolatedInstanceId(null);
              }}
            >
              {t(lang, 'twin.view.showAll')}
            </Button>
            <label className="block text-sm">
              {t(lang, 'twin.view.isolateInstance')}
              <select
                className="mt-1 block rounded border border-line bg-surface p-2"
                data-testid="twin-isolate-instance"
                value={isolatedInstanceId ?? ''}
                onChange={(event) => {
                  setIsolatedInstanceId(
                    event.target.value === '' ? null : event.target.value,
                  );
                }}
              >
                <option value="">{t(lang, 'twin.view.allInstances')}</option>
                {dto.scene.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div data-testid="twin-bookmarks">
              <h3 className="font-semibold">{t(lang, 'twin.bookmark.title')}</h3>
              {(bookmarksDto?.diagnostics ?? []).length > 0 && (
                <ul className="mt-1 space-y-1 text-sm" data-testid="twin-bookmark-diagnostics">
                  {(bookmarksDto?.diagnostics ?? []).map((d, i) => (
                    <li key={`${d.code}-${String(i)}`}>
                      <strong>{d.code}</strong> {d.message}
                    </li>
                  ))}
                </ul>
              )}
              {(bookmarksDto?.bookmarks ?? []).length === 0 ? (
                <p className="mt-1 text-sm text-muted">{t(lang, 'twin.bookmark.none')}</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {(bookmarksDto?.bookmarks ?? []).map((bookmark) => (
                    <li
                      key={bookmark.id}
                      className="flex flex-wrap items-center gap-2 rounded border border-line px-3 py-2"
                      data-testid={`twin-bookmark-${bookmark.id}`}
                    >
                      <span className="font-medium">{bookmark.name}</span>
                      {bookmark.internal === true && (
                        <span className="text-xs text-muted">
                          {t(lang, 'twin.detail.internal')}
                        </span>
                      )}
                      <Button variant="ghost"
                        data-testid={`twin-bookmark-apply-${bookmark.id}`}
                        onClick={() => { applyBookmark(bookmark); }}
                      >
                        {t(lang, 'twin.bookmark.apply')}
                      </Button>
                      {isEngineer && (
                        <Button variant="danger-outline"
                          data-testid={`twin-bookmark-delete-${bookmark.id}`}
                          disabled={bookmarkBusy}
                          onClick={() => {
                            void runBookmarks(
                              (bookmarksDto?.bookmarks ?? []).filter(
                                (b) => b.id !== bookmark.id,
                              ),
                              t(lang, 'twin.bookmark.saved'),
                            );
                          }}
                        >
                          {t(lang, 'twin.bookmark.delete')}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!isEngineer ? (
                <p className="mt-2 text-sm text-muted" data-testid="twin-bookmark-readonly">
                  {t(lang, 'twin.bookmark.readOnly')}
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="block text-sm">
                    {t(lang, 'twin.bookmark.name')}
                    <input
                      className="mt-1 block rounded border border-line bg-surface p-2"
                      data-testid="twin-bookmark-name"
                      value={bookmarkName}
                      placeholder={t(lang, 'twin.bookmark.namePlaceholder')}
                      onChange={(event) => { setBookmarkName(event.target.value); }}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      data-testid="twin-bookmark-internal"
                      checked={bookmarkInternal}
                      onChange={(event) => { setBookmarkInternal(event.target.checked); }}
                    />
                    {t(lang, 'twin.bookmark.internal')}
                  </label>
                  <Button variant="primary"
                    data-testid="twin-bookmark-save"
                    disabled={bookmarkBusy}
                    onClick={saveCurrentBookmark}
                  >
                    {t(lang, 'twin.bookmark.save')}
                  </Button>
                </div>
              )}
              {bookmarkNotice !== null && (
                <p className="mt-2 text-sm" data-testid="twin-bookmark-notice">
                  {bookmarkNotice}
                </p>
              )}
            </div>

            <div data-testid="twin-measure">
              <h3 className="font-semibold">{t(lang, 'twin.measure.title')}</h3>
              <p className="mt-1 text-sm text-muted">
                {t(lang, 'twin.measure.hint')} {t(lang, 'twin.measure.scale')}: 1 ={' '}
                {String(measureScale.metersPerUnit)} {measureScale.unit}
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="block text-sm">
                  {t(lang, 'twin.measure.pointA')}
                  <input
                    className="mt-1 w-full rounded border border-line bg-surface p-2"
                    data-testid="twin-measure-a"
                    value={measureAText}
                    onChange={(event) => { setMeasureAText(event.target.value); }}
                  />
                </label>
                <label className="block text-sm">
                  {t(lang, 'twin.measure.pointB')}
                  <input
                    className="mt-1 w-full rounded border border-line bg-surface p-2"
                    data-testid="twin-measure-b"
                    value={measureBText}
                    onChange={(event) => { setMeasureBText(event.target.value); }}
                  />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  data-testid="twin-measure-use-a"
                  disabled={selectedId === null}
                  onClick={() => { useSelectedForMeasure('A'); }}
                >
                  {t(lang, 'twin.measure.useSelectedA')}
                </Button>
                <Button
                  data-testid="twin-measure-use-b"
                  disabled={selectedId === null}
                  onClick={() => { useSelectedForMeasure('B'); }}
                >
                  {t(lang, 'twin.measure.useSelectedB')}
                </Button>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    data-testid="twin-measure-click-mode"
                    checked={measureClickMode}
                    onChange={(event) => {
                      setMeasureClickMode(event.target.checked);
                      measureNextRef.current = 'A';
                    }}
                  />
                  {t(lang, 'twin.measure.clickMode')}
                </label>
              </div>
              {measureProblem !== null ? (
                <p className="mt-2 text-sm" data-testid="twin-measure-error">
                  {measureProblem}
                </p>
              ) : measureResult?.distanceMeters !== undefined ? (
                <p className="mt-2 text-sm" data-testid="twin-measure-result">
                  {t(lang, 'twin.measure.result')}:{' '}
                  <strong>
                    {measureResult.distanceMeters.toFixed(3)} {measureScale.unit}
                  </strong>{' '}
                  ({(measureResult.distanceUnits ?? 0).toFixed(3)} scene)
                </p>
              ) : null}
              {measureNotice !== null && (
                <p className="mt-1 text-sm" data-testid="twin-measure-notice">
                  {measureNotice}
                </p>
              )}
            </div>
          </div>
        </div>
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
                          <Button variant="ghost"
                            key={`${suggestion.kind}:${suggestion.target}`}
                            data-testid={`twin-suggestion-${suggestion.kind}-${suggestion.target}`}
                            disabled={!isEngineer}
                            onClick={() => {
                              applySuggestion(suggestion.kind, suggestion.target);
                            }}
                          >
                            {suggestion.kind}: {suggestion.target} ({String(suggestion.score)}{' '}
                            {suggestion.reason})
                          </Button>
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
                        <Button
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
                        </Button>
                        <Button variant="primary"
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
                        </Button>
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
                      ? ` · ${
                          result.kind === 'tankLevel'
                            ? `scaleY ${result.value.toFixed(3)}`
                            : result.kind === 'translate'
                              ? `${result.value.toFixed(3)} m`
                              : `${result.value.toFixed(1)}°`
                        }`
                      : ''}
                    {result.accumulatedDeg !== undefined
                      ? ` · ${t(lang, 'twin.behaviors.accumulated')} ${result.accumulatedDeg.toFixed(1)}°`
                      : ''}
                    {result.blinkOn !== undefined
                      ? ` · ${result.blinkOn ? t(lang, 'twin.behaviors.blinkOn') : t(lang, 'twin.behaviors.blinkOff')}`
                      : ''}
                    {result.visible !== undefined
                      ? ` · ${result.visible ? t(lang, 'twin.behaviors.visible') : t(lang, 'twin.behaviors.hidden')}`
                      : ''}
                    {result.text !== undefined ? ` · ${result.text}` : ''}
                    {result.note !== undefined ? (
                      <span className="text-muted"> · {result.note}</span>
                    ) : null}
                    {result.problem !== undefined ? (
                      <span className="text-muted"> · {result.problem}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canViewMapping && selected !== undefined && (() => {
              const suggestion =
                mappingCatalog?.behaviorSuggestions[selected.id]?.[0];
              const draftKey =
                suggestion !== undefined
                  ? `${selected.id}:${suggestion.behavior.id}`
                  : '';
              const draft =
                behaviorDraft.key === draftKey
                  ? behaviorDraft
                  : {
                      key: draftKey,
                      speed: String(suggestion?.behavior.speedDegPerSec ?? ''),
                      scale: String(
                        suggestion?.behavior.scaleDegPerSecPerUnit ?? '',
                      ),
                      confirmed: false,
                    };
              return (
                <div
                  className="mt-4 rounded border border-line p-3"
                  data-testid="twin-behavior-draft"
                >
                  <h3 className="font-semibold">
                    {t(lang, 'twin.behaviorDraft.title')}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {t(lang, 'twin.behaviorDraft.hint')}
                  </p>
                  {suggestion === undefined ? (
                    <p className="mt-2 text-sm text-muted">
                      {t(lang, 'twin.behaviorDraft.none')}
                    </p>
                  ) : (
                    <>
                      <p className="mt-2 text-sm">
                        <strong>{suggestion.behavior.id}</strong> rotate →{' '}
                        {selected.id} · {suggestion.equipment} (
                        {suggestion.model})
                        {suggestion.behavior.tag !== undefined
                          ? ` · tag ${suggestion.behavior.tag}${suggestion.behavior.unit !== undefined ? ` (${suggestion.behavior.unit})` : ''}`
                          : ''}
                        {suggestion.behavior.enableTag !== undefined
                          ? ` · enableTag ${suggestion.behavior.enableTag}`
                          : ''}
                      </p>
                      {suggestion.note !== undefined && (
                        <p className="mt-1 text-sm text-muted">
                          {suggestion.note === 'percentScale'
                            ? t(lang, 'twin.behaviorDraft.note.percentScale')
                            : suggestion.note === 'unknownUnitScale'
                              ? t(lang, 'twin.behaviorDraft.note.unknownUnitScale')
                              : t(lang, 'twin.behaviorDraft.note.displaySpeed')}
                        </p>
                      )}
                      {suggestion.behavior.speedDegPerSec !== undefined && (
                        <label className="mt-2 block text-sm">
                          {t(lang, 'twin.behaviorDraft.speed')}
                          <input
                            type="number"
                            className="ml-2 w-28 rounded border border-line px-2 py-1"
                            data-testid="twin-behavior-draft-speed"
                            value={draft.speed}
                            disabled={!isEngineer || behaviorBusy}
                            onChange={(event) => {
                              setBehaviorDraft({
                                ...draft,
                                speed: event.target.value,
                                confirmed: false,
                              });
                            }}
                          />
                        </label>
                      )}
                      {suggestion.behavior.tag !== undefined && (
                        <label className="mt-2 block text-sm">
                          {t(lang, 'twin.behaviorDraft.scale')}
                          <input
                            type="number"
                            step="any"
                            className="ml-2 w-28 rounded border border-line px-2 py-1"
                            data-testid="twin-behavior-draft-scale"
                            value={draft.scale}
                            disabled={!isEngineer || behaviorBusy}
                            onChange={(event) => {
                              setBehaviorDraft({
                                ...draft,
                                scale: event.target.value,
                                confirmed: false,
                              });
                            }}
                          />
                        </label>
                      )}
                      {!isEngineer ? (
                        <p
                          className="mt-2 text-sm text-muted"
                          data-testid="twin-behavior-draft-readonly"
                        >
                          {t(lang, 'twin.behaviorDraft.readOnly')}
                        </p>
                      ) : (
                        <>
                          <label className="mt-3 flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              data-testid="twin-behavior-draft-confirm"
                              checked={draft.confirmed}
                              onChange={(event) => {
                                setBehaviorDraft({
                                  ...draft,
                                  confirmed: event.target.checked,
                                });
                              }}
                            />
                            {t(lang, 'twin.behaviorDraft.confirm')}
                          </label>
                          <div className="mt-2">
                            <Button
                              variant="primary"
                              data-testid="twin-behavior-draft-apply"
                              disabled={
                                behaviorBusy ||
                                !draft.confirmed ||
                                dto.etag === undefined
                              }
                              onClick={() => {
                                if (dto.etag === undefined) return;
                                const behavior = { ...suggestion.behavior };
                                if (behavior.speedDegPerSec !== undefined) {
                                  const speed = Number(draft.speed);
                                  if (!Number.isFinite(speed)) {
                                    setBehaviorNotice(
                                      t(lang, 'twin.behaviorDraft.invalidNumber'),
                                    );
                                    return;
                                  }
                                  behavior.speedDegPerSec = speed;
                                }
                                if (behavior.tag !== undefined) {
                                  const scale = Number(draft.scale);
                                  if (
                                    !Number.isFinite(scale) ||
                                    scale === 0 ||
                                    Math.abs(scale) > 3600
                                  ) {
                                    setBehaviorNotice(
                                      t(lang, 'twin.behaviorDraft.invalidNumber'),
                                    );
                                    return;
                                  }
                                  behavior.scaleDegPerSecPerUnit = scale;
                                }
                                setBehaviorBusy(true);
                                setBehaviorNotice(null);
                                putTwinBehavior(dto.etag, behavior, draft.confirmed)
                                  .then((saved) => {
                                    setDto(saved);
                                    setYamlDraft(saved.yaml ?? '');
                                    setValidationDto(null);
                                    setBehaviorDraft({
                                      key: '',
                                      speed: '',
                                      scale: '',
                                      confirmed: false,
                                    });
                                    setBehaviorNotice(
                                      t(lang, 'twin.behaviorDraft.saved'),
                                    );
                                  })
                                  .catch((err: unknown) => {
                                    setBehaviorNotice(
                                      err instanceof Error
                                        ? err.message
                                        : String(err),
                                    );
                                  })
                                  .finally(() => {
                                    setBehaviorBusy(false);
                                  });
                              }}
                            >
                              {t(lang, 'twin.behaviorDraft.apply')}
                            </Button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {behaviorNotice !== null && (
                    <p
                      className="mt-2 text-sm"
                      data-testid="twin-behavior-draft-notice"
                    >
                      {behaviorNotice}
                    </p>
                  )}
                </div>
              );
            })()}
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
                <Button variant="ghost"
                  data-testid="twin-editor-template"
                  onClick={() => { setYamlDraft(TEMPLATE_YAML); }}
                >
                  {t(lang, 'twin.editor.template')}
                </Button>
              )}
              <Button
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
              </Button>
              <Button variant="primary"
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
              </Button>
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
