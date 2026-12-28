// Designer HMI ở client (M4 §12, P4.8).
// Sửa/undo, autosave BẢN NHÁP (localStorage, debounce 1,5 s), Publish tường
// minh (PUT với ifMatch; 412 → dialog xung đột: tải lại / ghi đè).
// Màn hình publish và bản nháp tách riêng: designer chỉ sửa bản nháp; runtime
// (xem/chạy) luôn dùng màn hình publish. Canvas là HmiRuntime inert
// (client=null, không ghi) + lớp phủ chọn widget (hit-test theo tọa độ).
// Test mode render HmiRuntime thật với bản nháp (ghi thật qua WS).
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyEdit,
  canRedo,
  canUndo,
  computeProblems,
  createDesigner,
  newWidgetId,
  redo,
  selectWidgets,
  snapValue,
  undo,
  type HmiScreen,
  type HmiSymbol,
  type HmiWidget,
  type HmiEquipmentMap,
  type HmiTagInfo,
} from '@vcs/hmi';
import type { TagValue } from '@vcs/schemas';
import { HmiRuntime } from './HmiRuntime.js';
import { createHmiClient, HmiApiError } from '../api/hmi.js';
import {
  absoluteWidgets,
  clearDraft,
  copySelectionToClipboard,
  designerClipboardPaste,
  exportHmiScreen,
  hasDesignerClipboard,
  hitTestWidget,
  loadDraft,
  parseHmiImport,
  saveDraft,
} from '../api/hmi-designer.js';
import {
  FIT_VIEWPORT,
  RESIZE_HANDLES,
  ancestorIds,
  boundingBox,
  childOnPath,
  isEditableTarget,
  mergeSelection,
  nudgeDelta,
  panViewport,
  rectFromPoints,
  resizeHandlePoint,
  resizeRect,
  scaleRectWithin,
  snapMoveDelta,
  toggleSelection,
  toLogical,
  widgetsInRect,
  zoomViewportAt,
  type Point,
  type Rect,
  type ResizeHandle,
  type Viewport,
} from '../api/hmi-designer-geometry.js';
import { Button } from '../ui/Button.js';
import {
  inputClassName,
  labelClassName,
  rowButtonClassName,
  sectionTitleClassName,
  selectClassName,
  toolbarClassName,
} from '../ui/Field.js';
import type { HmiWriteClient } from './HmiRuntime.js';
import { t, type Lang } from '../i18n/index.js';

export interface HmiDesignerProps {
  screen: HmiScreen;
  etag: string;
  symbols: Readonly<Record<string, HmiSymbol>>;
  tags: Readonly<Record<string, HmiTagInfo>>;
  equipment: HmiEquipmentMap;
  defs: readonly { name: string }[];
  values: ReadonlyMap<number, TagValue>;
  connected: boolean;
  getClient: () => HmiWriteClient | null;
  lang: Lang;
  onPublished: (screen: HmiScreen, etag: string) => void;
  onExit: () => void;
}

const AUTOSAVE_MS = 1500;

/**
 * Kéo chuột Phase 2 (plan §3.2): preview cục bộ trong lúc kéo, chỉ commit
 * một edit lúc pointerup (= một bước undo, không ngập autosave).
 * active=false khi chưa vượt ngưỡng 3 px logic (vẫn coi là click chọn).
 */
type DragState =
  | { kind: 'move'; pointerId: number; start: Point; ids: string[]; box: Rect; delta: Point; active: boolean }
  | { kind: 'resize'; pointerId: number; start: Point; ids: string[]; box: Rect; handle: ResizeHandle; rect: Rect; active: boolean };

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

function widgetDefaults(type: string, id: string, x: number, y: number): HmiWidget | null {
  switch (type) {
    case 'rect':
      return { id, type: 'rect', x, y, w: 100, h: 50, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 };
    case 'text':
      return { id, type: 'text', x, y, w: 120, h: 24, text: 'Nhãn', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' };
    case 'lamp':
      return { id, type: 'lamp', x, y, w: 40, h: 40, on: 'true', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' };
    case 'button':
      return { id, type: 'button', x, y, w: 100, h: 40, mode: 'momentary', label: 'Nút' };
    case 'numeric':
      return { id, type: 'numeric', x, y, w: 100, h: 30, value: '0', decimals: 0, mode: 'display', fontSize: 14, align: 'left' };
    case 'bar':
      return { id, type: 'bar', x, y, w: 24, h: 100, value: '0', min: 0, max: 100, orientation: 'vertical', showValue: false };
    case 'trend':
      // Pen mặc định expr 0 (chưa gắn tag giả); engineer sửa pen/tag
      // trong JSON/designer props, runtime hiện rõ chưa gắn tag.
      return {
        id, type: 'trend', x, y, w: 480, h: 240, windowMs: 300_000,
        pens: [{ id: 'pen1', expr: '0', label: 'pen 1', color: 'token:accent', axis: { kind: 'auto' }, style: 'line' }],
      };
    default:
      return null;
  }
}

export function HmiDesigner(props: HmiDesignerProps) {
  const { screen, etag, symbols, tags, equipment, lang } = props;
  const api = useMemo(() => createHmiClient(), []);
  const [designer, setDesigner] = useState(() => {
    // Khôi phục bản nháp khi etag gốc chưa đổi (Publish chưa xảy ra).
    const draft = loadDraft(window.localStorage, screen.id);
    if (draft !== null && draft.etag === etag) return createDesigner(draft.screen);
    return createDesigner(screen);
  });
  const [testMode, setTestMode] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [snap, setSnap] = useState(() => screen.grid?.snap ?? true);
  // Rubber-band chọn nhiều (Phase 1): điểm bắt đầu/hiện tại tọa độ logic.
  const [band, setBand] = useState<{ start: Point; current: Point; additive: boolean } | null>(null);
  // Kéo di chuyển/resize (Phase 2): preview cục bộ, commit lúc pointerup.
  const [drag, setDrag] = useState<DragState | null>(null);
  // Vào-trong-group (Phase 3, Q1 A): chuỗi group đang sửa con (cấp cao nhất
  // trước); rỗng = cấp ngoài. Group lồng có sẵn từ JSON vào sâu được, Esc
  // thoát từng cấp.
  const [enteredPath, setEnteredPath] = useState<string[]>([]);
  // Viewport pan/zoom (Phase 4, Q3 A): view state thuần, không lưu vào
  // JSON màn hình; mở designer luôn vừa khung. Pan đang kéo + Space giữ.
  const [viewport, setViewport] = useState<Viewport>(FIT_VIEWPORT);
  const [pan, setPan] = useState<{ pointerId: number; startClient: Point; startViewport: Viewport } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Clipboard phiên nằm ngoài React (module) — tick để nút Dán cập nhật.
  const [, setClipboardTick] = useState(0);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const draftScreen = designer.screen;
  const selection = designer.selection;
  const selectedId = selection.length === 1 ? selection[0] : undefined;
  // Lưới snap lấy từ screen.grid (Phase 2), mặc định 10 px như trước.
  const gridSize = draftScreen.grid?.size ?? 10;
  const absWidgets = useMemo(() => absoluteWidgets(draftScreen), [draftScreen]);
  const selectedAbs = useMemo(
    () => absWidgets.filter((w) => selection.includes(w.id)),
    [absWidgets, selection],
  );
  const selectionBox = useMemo(() => boundingBox(selectedAbs), [selectedAbs]);
  const selected = useMemo(
    () => absWidgets.find((w) => w.id === selectedId),
    [absWidgets, selectedId],
  );
  // Widget không co giãn được khi resize: locked hoặc group chứa con cháu
  // locked (khớp ngữ nghĩa resizeMany ở packages/hmi).
  const resizeLockedIds = useMemo(() => {
    const out = new Set<string>();
    const hasLocked = (w: HmiWidget): boolean =>
      w.locked === true || (w.type === 'group' && w.children.some(hasLocked));
    for (const w of draftScreen.widgets) {
      if (hasLocked(w)) out.add(w.id);
    }
    return out;
  }, [draftScreen]);
  const selectedWidget = useMemo(() => {
    const find = (widgets: readonly HmiWidget[]): HmiWidget | undefined => {
      for (const w of widgets) {
        if (w.id === selectedId) return w;
        if (w.type === 'group') {
          const hit = find(w.children);
          if (hit !== undefined) return hit;
        }
      }
      return undefined;
    };
    return selectedId === undefined ? undefined : find(draftScreen.widgets);
  }, [draftScreen, selectedId]);

  const widgetById = useMemo(() => {
    const map = new Map<string, HmiWidget>();
    const walk = (widgets: readonly HmiWidget[]): void => {
      for (const w of widgets) {
        map.set(w.id, w);
        if (w.type === 'group') walk(w.children);
      }
    };
    walk(draftScreen.widgets);
    return map;
  }, [draftScreen]);
  // Chuỗi group đang sửa chỉ còn hiệu lực khi từng cấp vẫn là group lồng
  // đúng cha (group bị xóa/bỏ nhóm/undo thì tự rút về cấp còn đúng).
  const effectiveEnteredPath = useMemo(() => {
    const out: string[] = [];
    let siblings: readonly HmiWidget[] = draftScreen.widgets;
    for (const id of enteredPath) {
      const hit = siblings.find((w) => w.id === id);
      if (hit === undefined || hit.type !== 'group') break;
      out.push(id);
      siblings = hit.children;
    }
    return out;
  }, [draftScreen, enteredPath]);
  const enteredId = effectiveEnteredPath[effectiveEnteredPath.length - 1];
  const contextWidgets = useMemo<readonly HmiWidget[]>(() => {
    if (enteredId === undefined) return draftScreen.widgets;
    const group = widgetById.get(enteredId);
    return group?.type === 'group' ? group.children : draftScreen.widgets;
  }, [draftScreen, enteredId, widgetById]);
  const contextAbs = useMemo(
    () => absWidgets.filter((w) => w.parentId === enteredId),
    [absWidgets, enteredId],
  );
  const selectedWidgets = selection
    .map((id) => widgetById.get(id))
    .filter((w): w is HmiWidget => w !== undefined);
  // Q1 A: chỉ nhóm ≥2 widget cấp cao nhất, không lồng group mới.
  const canGroup =
    enteredId === undefined &&
    selection.length >= 2 &&
    selectedWidgets.length === selection.length &&
    selectedWidgets.every((w) => w.type !== 'group') &&
    selection.every((id) => draftScreen.widgets.some((w) => w.id === id));
  const canUngroup =
    enteredId === undefined &&
    selection.length === 1 &&
    selectedWidgets[0]?.type === 'group' &&
    draftScreen.widgets.some((w) => w.id === selection[0]);
  const allLocked = selectedWidgets.length > 0 && selectedWidgets.every((w) => w.locked === true);

  const problems = useMemo(
    () => computeProblems(draftScreen, { tags, equipment, symbols }),
    [draftScreen, tags, equipment, symbols],
  );

  // Autosave bản nháp (debounce 1,5 s).
  useEffect(() => {
    const timer = setTimeout(() => {
      const ok = saveDraft(window.localStorage, draftScreen.id, {
        etag,
        screen: draftScreen,
        savedAtWallMs: Date.now(),
      });
      if (ok) setDraftSavedAt(Date.now());
    }, AUTOSAVE_MS);
    return () => { clearTimeout(timer); };
  }, [draftScreen, etag]);

  const apply = (edit: Parameters<typeof applyEdit>[1]): void => {
    setDesigner((d) => applyEdit(d, edit));
  };

  // Thao tác Phase 3: group/ungroup/clipboard/lock (nút + phím tắt dùng
  // chung). Selection sau edit do lõi thuần đặt (group mới/con/bản dán).
  const doGroup = (): void => {
    if (canGroup) apply({ kind: 'group', ids: [...selection] });
  };
  const doUngroup = (): void => {
    const id = selection[0];
    if (canUngroup && id !== undefined) apply({ kind: 'ungroup', id });
  };
  const doCopy = (): void => {
    if (copySelectionToClipboard(draftScreen, selection) > 0) {
      setClipboardTick((v) => v + 1);
    }
  };
  const doPaste = (): void => {
    const paste = designerClipboardPaste();
    if (paste === null) return;
    // Dán ở cấp cao nhất (tọa độ tuyệt đối trong clipboard) — thoát group
    // đang sửa để thấy bản dán.
    setEnteredPath([]);
    apply({ kind: 'paste', widgets: paste.widgets, offset: paste.offset });
  };
  const doDuplicate = (): void => {
    if (selection.length > 0) apply({ kind: 'duplicate', ids: [...selection] });
  };
  const toggleLock = (): void => {
    if (selection.length > 0) apply({ kind: 'lock', ids: [...selection], locked: !allLocked });
  };
  const exitGroupLevel = (): void => {
    const exited = effectiveEnteredPath[effectiveEnteredPath.length - 1];
    if (exited === undefined) return;
    setEnteredPath(effectiveEnteredPath.slice(0, -1));
    setDesigner((d) => selectWidgets(d, [exited]));
  };

  // Phím tắt designer (Phase 1+3, plan §3.5): không cướp phím khi đang gõ
  // trong input/textarea/select/contentEditable, không ăn ở Test mode.
  useEffect(() => {
    if (testMode) return;
    const onKey = (e: KeyboardEvent): void => {
      if (isEditableTarget(e.target as { tagName?: string; isContentEditable?: boolean } | null)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      // Trợ giúp '?' (Phase 4): mở/đóng; đang mở thì chỉ Esc/'?' ăn phím.
      if (!mod && e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      if (helpOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setHelpOpen(false);
        }
        return;
      }
      // Space giữ để pan (Phase 4): chỉ khi focus ở canvas/body, không
      // cướp Space kích hoạt nút toolbar đang focus.
      if (e.code === 'Space' && !mod) {
        const target = e.target as HTMLElement | null;
        if (target === canvasRef.current || target?.tagName === 'BODY') {
          e.preventDefault();
          if (!e.repeat) setSpaceDown(true);
          return;
        }
      }
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        setDesigner((d) => undo(d));
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        setDesigner((d) => redo(d));
      } else if (mod && key === 'a') {
        e.preventDefault();
        setDesigner((d) => selectWidgets(d, contextWidgets.map((w) => w.id)));
      } else if (mod && key === 'c') {
        e.preventDefault();
        doCopy();
      } else if (mod && key === 'v') {
        e.preventDefault();
        doPaste();
      } else if (mod && key === 'd') {
        e.preventDefault();
        doDuplicate();
      } else if (mod && key === 'g' && e.shiftKey) {
        e.preventDefault();
        doUngroup();
      } else if (mod && key === 'g') {
        e.preventDefault();
        doGroup();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection.length > 0) {
          e.preventDefault();
          setDesigner((d) => applyEdit(d, { kind: 'delete', ids: [...d.selection] }));
        }
      } else if (e.key === 'Escape') {
        // Esc giữa chừng hủy preview kéo/rubber-band, không đổi màn hình
        // và không bỏ chọn (plan §3.2); không kéo thì bỏ chọn như Phase 1.
        if (drag !== null || band !== null) {
          setDrag(null);
          setBand(null);
        } else if (effectiveEnteredPath.length > 0) {
          exitGroupLevel();
        } else {
          setDesigner((d) => selectWidgets(d, []));
        }
      } else {
        const delta = nudgeDelta(e.key, e.shiftKey);
        if (delta !== null && selection.length > 0) {
          e.preventDefault();
          setDesigner((d) => applyEdit(d, { kind: 'move', ids: [...d.selection], dx: delta.x, dy: delta.y }));
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const onBlur = (): void => { setSpaceDown(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [testMode, selection, drag, band, contextWidgets, effectiveEnteredPath, canGroup, canUngroup, draftScreen, allLocked, helpOpen]);

  // Ctrl+cuộn zoom quanh con trỏ (Phase 4, plan §3.4): listener native
  // non-passive để preventDefault chặn zoom trang; cuộn thường không zoom.
  useEffect(() => {
    if (testMode) return;
    const el = canvasRef.current;
    if (el === null) return;
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      // deltaY -100 (cuộn lên 1 nấc) → phóng ×1,1; +100 → thu ÷1,1.
      const factor = Math.pow(1.1, -e.deltaY / 100);
      setViewport((vp) => zoomViewportAt(vp, anchor, factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); };
  }, [testMode]);

  const zoomBy = (factor: number): void => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const anchor = rect === undefined
      ? { x: 0, y: 0 }
      : { x: rect.width / 2, y: rect.height / 2 };
    setViewport((vp) => zoomViewportAt(vp, anchor, factor));
  };

  const addWidget = (kind: string): void => {
    const base = kind.startsWith('symbol:') ? kind.slice('symbol:'.length) : kind;
    const id = newWidgetId(draftScreen, base);
    const addAndSelect = (widget: HmiWidget): void => {
      setEnteredPath([]);
      setDesigner((d) => selectWidgets(applyEdit(d, { kind: 'add', widget }), [id]));
    };
    if (kind.startsWith('symbol:')) {
      const symbol = symbols[base];
      if (symbol === undefined) return;
      addAndSelect({ id, type: 'symbol', x: 10, y: 10, w: symbol.size.w, h: symbol.size.h, symbol: base, inputs: {} });
      return;
    }
    const widget = widgetDefaults(kind, id, 10, 10);
    if (widget !== null) addAndSelect(widget);
  };

  const publish = async (force: boolean): Promise<void> => {
    setBusy('publish');
    setError(null);
    try {
      const res = await api.putScreen(draftScreen, force ? undefined : etag);
      clearDraft(window.localStorage, draftScreen.id);
      setConflict(null);
      props.onPublished(draftScreen, res.etag);
    } catch (err) {
      if (err instanceof HmiApiError && err.status === 412) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const reloadPublished = async (): Promise<void> => {
    setBusy('reload');
    try {
      const res = await api.getScreen(draftScreen.id);
      clearDraft(window.localStorage, draftScreen.id);
      setConflict(null);
      setDesigner(createDesigner(res.screen));
      props.onPublished(res.screen, res.etag);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const onImportFile = (file: File): void => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseHmiImport(text, draftScreen.id);
      if (!parsed.ok) {
        setError(`${parsed.code}: ${parsed.message}`);
        return;
      }
      setError(null);
      apply({ kind: 'replace', screen: parsed.screen });
    };
    reader.onerror = () => { setError('HMI-EXPORT-003: không đọc được file import'); };
    reader.readAsText(file);
  };

  const onExport = (): void => {
    try {
      const { filename, text } = exportHmiScreen(draftScreen);
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(`HMI-EXPORT-003: export lỗi (${err instanceof Error ? err.message : String(err)})`);
    }
  };

  const logicalPoint = (e: React.PointerEvent): Point | null => {
    const el = canvasRef.current;
    if (el === null) return null;
    return toLogical(e.clientX, e.clientY, el.getBoundingClientRect(), draftScreen.size, viewport);
  };

  // Chọn + kéo bằng chuột (Phase 1+2+3): click chọn đơn theo cấp đang sửa
  // (ngoài group: quy về group cấp cao nhất; trong group: con trực tiếp),
  // Shift+click bật/tắt, kéo widget/tập chọn di chuyển, kéo từ nền trống =
  // rubber-band chọn widget cùng cấp giao khung (Shift+kéo cộng thêm).
  // Click trúng widget ngoài group đang sửa → thoát group, chọn widget đó.
  const onCanvasPointerDown = (e: React.PointerEvent): void => {
    // Pan (Phase 4): Space+kéo trái hoặc nút giữa chuột — không chọn/kéo
    // widget, chỉ dịch viewport.
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      canvasRef.current?.focus();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPan({
        pointerId: e.pointerId,
        startClient: { x: e.clientX, y: e.clientY },
        startViewport: viewport,
      });
      return;
    }
    if (e.button !== 0) return;
    // Chặn native drag/chọn văn bản của trình duyệt cướp cử chỉ kéo
    // (pointercancel giữa chừng khi kéo tập chọn).
    e.preventDefault();
    canvasRef.current?.focus();
    const point = logicalPoint(e);
    if (point === null) return;
    const hit = hitTestWidget(draftScreen, point.x, point.y);
    if (hit !== null) {
      let topId = childOnPath(draftScreen.widgets, enteredId ?? null, hit);
      if (topId === null) {
        // Ngoài group đang sửa: thoát ra cấp ngoài rồi chọn như thường.
        setEnteredPath([]);
        topId = childOnPath(draftScreen.widgets, null, hit) ?? hit;
      }
      if (e.shiftKey) {
        setDesigner((d) => selectWidgets(d, toggleSelection(d.selection, topId)));
        return;
      }
      // Kéo trúng widget đã chọn → kéo cả tập chọn; chưa chọn → chọn đơn
      // rồi kéo chính nó. Preview/commit ở pointermove/pointerup.
      const ids = selection.includes(topId) ? [...selection] : [topId];
      if (!selection.includes(topId)) setDesigner((d) => selectWidgets(d, ids));
      const box = boundingBox(absWidgets.filter((w) => ids.includes(w.id)));
      if (box === null) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'move', pointerId: e.pointerId, start: point, ids, box, delta: { x: 0, y: 0 }, active: false });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setBand({ start: point, current: point, additive: e.shiftKey });
  };

  // Tay nắm resize trên bbox chọn: kéo preview, commit resizeMany lúc thả.
  const onHandlePointerDown = (handle: ResizeHandle) => (e: React.PointerEvent): void => {
    // Space/nút giữa: để sự kiện nổi lên canvas pan, không resize.
    if (spaceDown || e.button === 1) return;
    if (e.button !== 0 || selectionBox === null) return;
    e.preventDefault();
    e.stopPropagation();
    canvasRef.current?.focus();
    const point = logicalPoint(e);
    if (point === null) return;
    canvasRef.current?.setPointerCapture(e.pointerId);
    setDrag({
      kind: 'resize', pointerId: e.pointerId, start: point, ids: [...selection],
      box: selectionBox, handle, rect: selectionBox, active: false,
    });
  };

  const onCanvasPointerMove = (e: React.PointerEvent): void => {
    if (pan !== null && e.pointerId === pan.pointerId) {
      setViewport(panViewport(
        pan.startViewport,
        e.clientX - pan.startClient.x,
        e.clientY - pan.startClient.y,
      ));
      return;
    }
    const point = logicalPoint(e);
    if (point === null) return;
    if (band !== null) {
      setBand({ ...band, current: point });
      return;
    }
    if (drag === null || e.pointerId !== drag.pointerId) return;
    const rawX = point.x - drag.start.x;
    const rawY = point.y - drag.start.y;
    // Dưới ngưỡng 3 px logic vẫn là click chọn, chưa preview.
    if (!drag.active && Math.hypot(rawX, rawY) < 3) return;
    if (drag.kind === 'move') {
      // Snap bbox chung; Alt giữ để tạm tắt snap (plan §3.2).
      const delta = snapMoveDelta(drag.box, rawX, rawY, gridSize, snap && !e.altKey);
      setDrag({ ...drag, delta, active: true });
    } else {
      const rect = resizeRect(drag.box, drag.handle, rawX, rawY, {
        snapSize: snap && !e.altKey ? gridSize : 0,
        keepAspect: e.shiftKey,
      });
      setDrag({ ...drag, rect, active: true });
    }
  };

  const onCanvasPointerUp = (e: React.PointerEvent): void => {
    if (pan !== null && e.pointerId === pan.pointerId) {
      setPan(null);
      return;
    }
    if (drag !== null && e.pointerId === drag.pointerId) {
      const finished = drag;
      setDrag(null);
      if (!finished.active) return;
      // Một edit duy nhất lúc thả = một bước undo (plan §3.2).
      if (finished.kind === 'move') {
        if (finished.delta.x !== 0 || finished.delta.y !== 0) {
          apply({ kind: 'move', ids: finished.ids, dx: finished.delta.x, dy: finished.delta.y });
        }
      } else if (
        finished.rect.x !== finished.box.x || finished.rect.y !== finished.box.y
        || finished.rect.w !== finished.box.w || finished.rect.h !== finished.box.h
      ) {
        apply({ kind: 'resizeMany', ids: finished.ids, from: finished.box, to: finished.rect });
      }
      return;
    }
    if (band === null) return;
    const point = logicalPoint(e) ?? band.current;
    const rect: Rect = rectFromPoints(band.start, point);
    const additive = band.additive;
    setBand(null);
    // Kéo dưới 3 px logic coi như click nền trống: bỏ chọn (Shift giữ
    // nguyên); click ngoài khung group đang sửa thì thoát group.
    if (rect.w < 3 && rect.h < 3) {
      if (!additive) {
        const enteredAbs = enteredId === undefined
          ? undefined
          : absWidgets.find((w) => w.id === enteredId);
        if (
          enteredAbs !== undefined &&
          (point.x < enteredAbs.x || point.x > enteredAbs.x + enteredAbs.w ||
            point.y < enteredAbs.y || point.y > enteredAbs.y + enteredAbs.h)
        ) {
          exitGroupLevel();
        } else {
          setDesigner((d) => selectWidgets(d, []));
        }
      }
      return;
    }
    const ids = widgetsInRect(contextAbs, rect);
    setDesigner((d) => selectWidgets(d, additive ? mergeSelection(d.selection, ids) : ids));
  };

  // Double-click vào group → vào trong sửa con (Q1 A): chọn con trực tiếp
  // bị trúng; group lồng có sẵn vào sâu thêm một cấp. Double-click widget
  // thường không làm gì thêm (đã chọn ở pointerdown).
  const onCanvasDoubleClick = (e: React.MouseEvent): void => {
    const el = canvasRef.current;
    if (el === null) return;
    const point = toLogical(e.clientX, e.clientY, el.getBoundingClientRect(), draftScreen.size, viewport);
    const hit = hitTestWidget(draftScreen, point.x, point.y);
    if (hit === null) return;
    const targetId = childOnPath(draftScreen.widgets, enteredId ?? null, hit);
    if (targetId === null) return;
    const target = widgetById.get(targetId);
    if (target?.type !== 'group') return;
    setEnteredPath([...effectiveEnteredPath, targetId]);
    const childId = childOnPath(draftScreen.widgets, targetId, hit);
    setDesigner((d) => selectWidgets(d, childId !== null ? [childId] : []));
  };

  // Khung preview của một widget trong lúc kéo: widget được chọn (kể cả con
  // trong group được chọn) dịch/co theo preview; locked đứng yên đúng như
  // edit sẽ commit (move: locked chính nó; resize: locked cả con cháu).
  const parentById = useMemo(
    () => new Map(absWidgets.map((w) => [w.id, w.parentId])),
    [absWidgets],
  );
  const previewRectOf = (w: (typeof absWidgets)[number]): Rect => {
    if (drag === null || !drag.active) return w;
    // Widget bị kéo là chính nó hoặc tổ tiên được chọn gần nhất (kéo group
    // thì con đi theo; kéo con trong group thì chỉ con + cháu của nó).
    let topId: string | undefined;
    for (let cur: string | undefined = w.id; cur !== undefined; cur = parentById.get(cur)) {
      if (drag.ids.includes(cur)) {
        topId = cur;
        break;
      }
    }
    if (topId === undefined) return w;
    if (drag.kind === 'move') {
      const top = absWidgets.find((a) => a.id === topId);
      if (top?.locked === true) return w;
      return { ...w, x: w.x + drag.delta.x, y: w.y + drag.delta.y };
    }
    if (resizeLockedIds.has(topId)) return w;
    return scaleRectWithin(w, drag.box, drag.rect);
  };

  // Bbox hiển thị: preview khi đang kéo, ngược lại bbox tập chọn.
  const displayBox: Rect | null = drag !== null && drag.active
    ? (drag.kind === 'move'
      ? { ...drag.box, x: drag.box.x + drag.delta.x, y: drag.box.y + drag.delta.y }
      : drag.rect)
    : selectionBox;

  const setProp = (patch: Record<string, unknown>): void => {
    if (selectedId === undefined) return;
    apply({ kind: 'setProp', id: selectedId, patch });
  };

  const numField = (
    label: string,
    value: number | undefined,
    onChange: (n: number) => void,
    testId: string,
    snapIt = false,
  ): React.ReactNode => (
    <label className="flex flex-col gap-1 font-semibold">
      {label}
      <input className={`${inputClassName} w-full`}
        type="number"
        data-testid={testId}
        value={value ?? ''}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(snapIt && snap ? snapValue(n, gridSize, true) : n);
        }}
      />
    </label>
  );

  return (
    <div data-testid="hmi-designer" className="flex flex-col gap-3">
      <div className={`${toolbarClassName} rounded-xl border border-line bg-surface p-3 shadow-sm`} role="toolbar" aria-label={t(lang, 'hmi.title')}>
        <Button variant="ghost" data-testid="hmi-designer-exit" onClick={props.onExit}>
          {t(lang, 'hmi.designer.back')}
        </Button>
        <strong data-testid="hmi-designer-title" className={sectionTitleClassName}>{draftScreen.title}</strong>
        <span data-testid="hmi-draft-status" className="text-sm text-muted" role="status">
          {draftSavedAt === null
            ? t(lang, 'hmi.designer.draft.unsaved')
            : `${t(lang, 'hmi.designer.draft.saved')} ${new Date(draftSavedAt).toLocaleTimeString()}`}
        </span>
        <Button variant="ghost" data-testid="hmi-undo" disabled={!canUndo(designer)} onClick={() => { setDesigner((d) => undo(d)); }}>
          {t(lang, 'hmi.designer.undo')}
        </Button>
        <Button variant="ghost" data-testid="hmi-redo" disabled={!canRedo(designer)} onClick={() => { setDesigner((d) => redo(d)); }}>
          {t(lang, 'hmi.designer.redo')}
        </Button>
        <Button data-testid="hmi-test-mode" onClick={() => { setTestMode((v) => !v); }}>
          {testMode ? t(lang, 'hmi.designer.test.off') : t(lang, 'hmi.designer.test.on')}
        </Button>
        <Button variant="ghost" data-testid="hmi-import" onClick={() => fileRef.current?.click()}>
          {t(lang, 'hmi.designer.import')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file !== undefined) onImportFile(file);
            e.target.value = '';
          }}
        />
        <Button variant="ghost" data-testid="hmi-export" onClick={onExport}>
          {t(lang, 'hmi.designer.export')}
        </Button>
        <Button variant="primary" data-testid="hmi-publish" disabled={busy !== null} onClick={() => void publish(false)}>
          {t(lang, 'hmi.designer.publish')}
        </Button>
        <label className={labelClassName}>
          <input className="h-5 w-5 shrink-0" type="checkbox" data-testid="hmi-snap" checked={snap} onChange={(e) => { setSnap(e.target.checked); }} />
          {t(lang, 'hmi.designer.snap')}
        </label>
        <Button variant="ghost" data-testid="hmi-zoom-out" onClick={() => { zoomBy(1 / 1.25); }}>
          {t(lang, 'hmi.designer.zoomOut')}
        </Button>
        <span data-testid="hmi-zoom-level">{String(Math.round(viewport.scale * 100))}%</span>
        <Button variant="ghost" data-testid="hmi-zoom-in" onClick={() => { zoomBy(1.25); }}>
          {t(lang, 'hmi.designer.zoomIn')}
        </Button>
        <Button variant="ghost" data-testid="hmi-zoom-fit" onClick={() => { setViewport(FIT_VIEWPORT); }}>
          {t(lang, 'hmi.designer.zoomFit')}
        </Button>
        <Button variant="ghost" data-testid="hmi-help" onClick={() => { setHelpOpen(true); }}>
          {t(lang, 'hmi.designer.help')}
        </Button>
      </div>

      {helpOpen ? (
        <div data-testid="hmi-help-dialog" role="dialog" aria-label={t(lang, 'hmi.designer.help.title')} className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <h3 className={sectionTitleClassName}>{t(lang, 'hmi.designer.help.title')}</h3>
          <p className="whitespace-pre-line text-sm">{t(lang, 'hmi.designer.help.body')}</p>
          <Button variant="ghost" data-testid="hmi-help-close" onClick={() => { setHelpOpen(false); }}>
            {t(lang, 'hmi.designer.help.close')}
          </Button>
        </div>
      ) : null}

      {error !== null ? <div data-testid="hmi-designer-error" role="alert" className="rounded-lg border border-notice-error-border bg-notice-error-bg p-3 font-semibold text-notice-error-fg">{error}</div> : null}
      {conflict !== null ? (
        <div data-testid="hmi-publish-conflict" role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-notice-warning-border bg-notice-warning-bg p-4 text-notice-warning-fg">
          <p>{conflict}</p>
          <Button data-testid="hmi-conflict-reload" disabled={busy !== null} onClick={() => void reloadPublished()}>
            {t(lang, 'hmi.designer.conflict.reload')}
          </Button>
          <Button variant="danger" data-testid="hmi-conflict-overwrite" disabled={busy !== null} onClick={() => void publish(true)}>
            {t(lang, 'hmi.designer.conflict.overwrite')}
          </Button>
        </div>
      ) : null}

      <div className="flex gap-3">
        <div className="w-52 shrink-0 rounded-xl border border-line bg-surface p-3 shadow-sm">
          <h3 className={sectionTitleClassName}>{t(lang, 'hmi.designer.palette')}</h3>
          {['rect', 'text', 'lamp', 'button', 'numeric', 'bar', 'trend'].map((kind) => (
            <button key={kind} type="button" data-testid={`hmi-palette-${kind}`} className={rowButtonClassName} onClick={() => { addWidget(kind); }}>
              {t(lang, `hmi.palette.${kind}`)}
            </button>
          ))}
          {Object.values(symbols).map((symbol) => (
            <button key={symbol.id} type="button" data-testid={`hmi-palette-symbol-${symbol.id}`} className={rowButtonClassName} onClick={() => { addWidget(`symbol:${symbol.id}`); }}>
              {symbol.title}
            </button>
          ))}
          <div>
            <Button variant="ghost" data-testid="hmi-paste" disabled={!hasDesignerClipboard()} onClick={doPaste}>
              {t(lang, 'hmi.designer.paste')}
            </Button>
          </div>
          {selection.length > 0 ? (
            <div>
              <Button variant="ghost" data-testid="hmi-group" disabled={!canGroup} onClick={doGroup}>
                {t(lang, 'hmi.designer.group')}
              </Button>
              <Button variant="ghost" data-testid="hmi-ungroup" disabled={!canUngroup} onClick={doUngroup}>
                {t(lang, 'hmi.designer.ungroup')}
              </Button>
              <Button variant="ghost" data-testid="hmi-copy" onClick={doCopy}>
                {t(lang, 'hmi.designer.copy')}
              </Button>
              <Button variant="ghost" data-testid="hmi-lock" onClick={toggleLock}>
                {t(lang, allLocked ? 'hmi.designer.unlock' : 'hmi.designer.lock')}
              </Button>
              <Button variant="ghost" data-testid="hmi-duplicate" onClick={doDuplicate}>
                {t(lang, 'hmi.designer.duplicate')}
              </Button>
              <Button variant="danger-outline" data-testid="hmi-delete" onClick={() => { apply({ kind: 'delete', ids: [...selection] }); }}>
                {t(lang, 'hmi.designer.delete')}
              </Button>
              <Button variant="ghost" data-testid="hmi-to-front" onClick={() => { apply({ kind: 'toFront', ids: [...selection] }); }}>
                {t(lang, 'hmi.designer.toFront')}
              </Button>
              <Button variant="ghost" data-testid="hmi-to-back" onClick={() => { apply({ kind: 'toBack', ids: [...selection] }); }}>
                {t(lang, 'hmi.designer.toBack')}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          {testMode ? (
            <div data-testid="hmi-test-runtime">
              <HmiRuntime
                screen={draftScreen}
                symbols={symbols}
                tags={tags}
                equipment={equipment}
                defs={props.defs}
                values={props.values}
                connected={props.connected}
                getClient={props.getClient}
                lang={lang}
              />
            </div>
          ) : (
            // Q2 P6.7.4 đợt 2: inline style từ đây xuống là tọa độ/
            // transform canvas runtime ISA-101 — giữ nguyên, không về hệ chrome.
            <div
              ref={canvasRef}
              data-testid="hmi-canvas"
              tabIndex={0}
              role="region"
              aria-label={t(lang, 'hmi.designer.canvasLabel')}
              style={{
                position: 'relative',
                aspectRatio: `${String(draftScreen.size.w)} / ${String(draftScreen.size.h)}`,
                overflow: 'hidden',
                touchAction: 'none',
                userSelect: 'none',
                cursor: pan !== null ? 'grabbing' : spaceDown ? 'grab' : undefined,
              }}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={() => { setDrag(null); setBand(null); setPan(null); }}
              onDoubleClick={onCanvasDoubleClick}
            >
              {/* Stage trong hệ transform viewport (Phase 4): runtime +
                  lưới + khung chọn/tay nắm/rubber-band cùng một hệ tọa độ
                  logic; viền/tay nắm chia cho scale để không phình. */}
              <div
                data-testid="hmi-stage"
                style={{
                  position: 'absolute',
                  inset: 0,
                  transform: `translate(${String(viewport.tx)}px, ${String(viewport.ty)}px) scale(${String(viewport.scale)})`,
                  transformOrigin: '0 0',
                }}
              >
              <div style={{ pointerEvents: 'none' }}>
                <HmiRuntime
                  screen={draftScreen}
                  symbols={symbols}
                  tags={tags}
                  equipment={equipment}
                  defs={props.defs}
                  values={props.values}
                  connected
                  getClient={() => null}
                  lang={lang}
                />
              </div>
              {snap ? (
                <div
                  data-testid="hmi-grid"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    backgroundImage:
                      'linear-gradient(to right, var(--hmi-border) 1px, transparent 1px), '
                      + 'linear-gradient(to bottom, var(--hmi-border) 1px, transparent 1px)',
                    backgroundSize:
                      `${String((gridSize / draftScreen.size.w) * 100)}% `
                      + `${String((gridSize / draftScreen.size.h) * 100)}%`,
                    opacity: 0.5,
                  }}
                />
              ) : null}
              {absWidgets.map((w) => {
                const frame = previewRectOf(w);
                return (
                  <div
                    key={w.id}
                    data-testid={`hmi-widget-frame-${w.id}`}
                    style={{
                      position: 'absolute',
                      left: `${String((frame.x / draftScreen.size.w) * 100)}%`,
                      top: `${String((frame.y / draftScreen.size.h) * 100)}%`,
                      width: `${String((frame.w / draftScreen.size.w) * 100)}%`,
                      height: `${String((frame.h / draftScreen.size.h) * 100)}%`,
                      border: selection.includes(w.id)
                        ? `${String(2 / viewport.scale)}px solid var(--hmi-accent)`
                        : w.id === enteredId
                          ? `${String(1 / viewport.scale)}px dashed var(--hmi-accent)`
                          : `${String(1 / viewport.scale)}px dashed transparent`,
                      pointerEvents: 'none',
                    }}
                  />
                );
              })}
              {displayBox !== null && selection.length > 0 ? (
                <div
                  data-testid="hmi-selection-bbox"
                  style={{
                    position: 'absolute',
                    left: `${String((displayBox.x / draftScreen.size.w) * 100)}%`,
                    top: `${String((displayBox.y / draftScreen.size.h) * 100)}%`,
                    width: `${String((displayBox.w / draftScreen.size.w) * 100)}%`,
                    height: `${String((displayBox.h / draftScreen.size.h) * 100)}%`,
                    border: `${String(1 / viewport.scale)}px solid var(--hmi-accent)`,
                    pointerEvents: 'none',
                  }}
                />
              ) : null}
              {displayBox !== null && selection.length > 0
                ? RESIZE_HANDLES.map((handle) => {
                  const point = resizeHandlePoint(displayBox, handle);
                  return (
                    <div
                      key={handle}
                      data-testid={`hmi-resize-handle-${handle}`}
                      onPointerDown={onHandlePointerDown(handle)}
                      style={{
                        position: 'absolute',
                        left: `${String((point.x / draftScreen.size.w) * 100)}%`,
                        top: `${String((point.y / draftScreen.size.h) * 100)}%`,
                        width: 10 / viewport.scale,
                        height: 10 / viewport.scale,
                        transform: 'translate(-50%, -50%)',
                        background: 'var(--hmi-accent)',
                        border: `${String(1 / viewport.scale)}px solid var(--hmi-bg, #fff)`,
                        cursor: HANDLE_CURSORS[handle],
                        touchAction: 'none',
                      }}
                    />
                  );
                })
                : null}
              {band !== null ? (
                <div
                  data-testid="hmi-rubber-band"
                  style={{
                    position: 'absolute',
                    left: `${String((rectFromPoints(band.start, band.current).x / draftScreen.size.w) * 100)}%`,
                    top: `${String((rectFromPoints(band.start, band.current).y / draftScreen.size.h) * 100)}%`,
                    width: `${String((rectFromPoints(band.start, band.current).w / draftScreen.size.w) * 100)}%`,
                    height: `${String((rectFromPoints(band.start, band.current).h / draftScreen.size.h) * 100)}%`,
                    border: `${String(1 / viewport.scale)}px dashed var(--hmi-accent)`,
                    pointerEvents: 'none',
                  }}
                />
              ) : null}
              </div>
            </div>
          )}
          {/* Thông tin chọn nằm NGOÀI canvas: trong canvas nó làm chiều cao
              canvas đổi khi chọn, méo ánh xạ tọa độ logic giữa lúc kéo. */}
          {!testMode && enteredId !== undefined ? (
            <div data-testid="hmi-entered-group">
              {t(lang, 'hmi.designer.insideGroup')}: {effectiveEnteredPath.join(' / ')} ({t(lang, 'hmi.designer.insideGroup.hint')})
            </div>
          ) : null}
          {!testMode && selection.length > 1 ? (
            <div data-testid="hmi-selection-info">
              {String(selection.length)} {t(lang, 'hmi.designer.multiSelection')}: {selection.join(', ')}
              {selectionBox !== null
                ? ` (${String(Math.round(selectionBox.x))}, ${String(Math.round(selectionBox.y))})`
                : ''}
            </div>
          ) : !testMode && selected !== undefined ? (
            <div data-testid="hmi-selection-info">
              {selected.id} ({String(Math.round(selected.x))}, {String(Math.round(selected.y))})
            </div>
          ) : null}
        </div>

        <div className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border border-line bg-surface p-3 shadow-sm">
          <h3 className={sectionTitleClassName}>{t(lang, 'hmi.designer.properties')}</h3>
          {selection.length > 1 && selectionBox !== null ? (
            <div data-testid="hmi-props-multi" className="flex flex-col gap-2">
              <p>
                {String(selection.length)} {t(lang, 'hmi.designer.multiSelection')}: {selection.join(', ')}
              </p>
              {numField('x', Math.round(selectionBox.x), (n) => { apply({ kind: 'move', ids: [...selection], dx: n - selectionBox.x, dy: 0 }); }, 'hmi-prop-x', true)}
              {numField('y', Math.round(selectionBox.y), (n) => { apply({ kind: 'move', ids: [...selection], dx: 0, dy: n - selectionBox.y }); }, 'hmi-prop-y', true)}
              <p>
                w {String(Math.round(selectionBox.w))} × h {String(Math.round(selectionBox.h))}
              </p>
            </div>
          ) : selectedWidget === undefined ? (
            <p className="text-muted">{t(lang, 'hmi.designer.noSelection')}</p>
          ) : (
            <div data-testid="hmi-props" className="flex flex-col gap-2">
              <p>{selectedWidget.id} ({selectedWidget.type})</p>
              {numField('x', selected?.x ?? selectedWidget.x, (n) => { apply({ kind: 'move', ids: [selectedWidget.id], dx: n - (selected?.x ?? selectedWidget.x), dy: 0 }); }, 'hmi-prop-x', true)}
              {numField('y', selected?.y ?? selectedWidget.y, (n) => { apply({ kind: 'move', ids: [selectedWidget.id], dx: 0, dy: n - (selected?.y ?? selectedWidget.y) }); }, 'hmi-prop-y', true)}
              {numField('w', selectedWidget.w, (n) => { apply({ kind: 'resize', id: selectedWidget.id, w: n, h: selectedWidget.h }); }, 'hmi-prop-w', true)}
              {numField('h', selectedWidget.h, (n) => { apply({ kind: 'resize', id: selectedWidget.id, w: selectedWidget.w, h: n }); }, 'hmi-prop-h', true)}
              {selectedWidget.type === 'text' ? (
                <>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.text')}
                    <input className={`${inputClassName} w-full`} data-testid="hmi-prop-text" value={selectedWidget.text} onChange={(e) => { setProp({ text: e.target.value }); }} />
                  </label>
                  {numField(t(lang, 'hmi.prop.fontSize'), selectedWidget.fontSize, (n) => { setProp({ fontSize: n }); }, 'hmi-prop-fontSize')}
                </>
              ) : null}
              {selectedWidget.type === 'lamp' ? (
                <label className="flex flex-col gap-1 font-semibold">
                  {t(lang, 'hmi.prop.on')}
                  <input className={`${inputClassName} w-full`} data-testid="hmi-prop-on" value={selectedWidget.on} onChange={(e) => { setProp({ on: e.target.value }); }} list="hmi-exprs" />
                </label>
              ) : null}
              {selectedWidget.type === 'button' ? (
                <>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.label')}
                    <input className={`${inputClassName} w-full`} data-testid="hmi-prop-label" value={selectedWidget.label ?? ''} onChange={(e) => { setProp({ label: e.target.value }); }} />
                  </label>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.mode')}
                    <select className={`${selectClassName} w-full`} data-testid="hmi-prop-mode" value={selectedWidget.mode} onChange={(e) => { setProp({ mode: e.target.value }); }}>
                      {['momentary', 'toggle', 'set', 'reset', 'pulse', 'navigate'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.tag')}
                    <input className={`${inputClassName} w-full`} data-testid="hmi-prop-tag" value={selectedWidget.tag ?? ''} onChange={(e) => { setProp({ tag: e.target.value === '' ? undefined : e.target.value }); }} list="hmi-tags" />
                  </label>
                  <datalist id="hmi-tags">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <datalist id="hmi-exprs">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : null}
              {selectedWidget.type === 'numeric' ? (
                <>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.value')}
                    <input className={`${inputClassName} w-full`} data-testid="hmi-prop-value" value={selectedWidget.value} onChange={(e) => { setProp({ value: e.target.value }); }} list="hmi-exprs" />
                  </label>
                  {numField(t(lang, 'hmi.prop.decimals'), selectedWidget.decimals, (n) => { setProp({ decimals: n }); }, 'hmi-prop-decimals')}
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.tag')}
                    <input className={`${inputClassName} w-full`} data-testid="hmi-prop-tag" value={selectedWidget.tag ?? ''} onChange={(e) => { setProp({ tag: e.target.value === '' ? undefined : e.target.value }); }} list="hmi-tags" />
                  </label>
                  <datalist id="hmi-tags">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : null}
              {selectedWidget.type === 'symbol' ? (
                <>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.symbol')}
                    <select className={`${selectClassName} w-full`} data-testid="hmi-prop-symbol" value={selectedWidget.symbol} onChange={(e) => { setProp({ symbol: e.target.value }); }}>
                      {Object.values(symbols).map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 font-semibold">
                    {t(lang, 'hmi.prop.equipment')}
                    <select className={`${selectClassName} w-full`} data-testid="hmi-prop-equipment" value={selectedWidget.equipment ?? ''} onChange={(e) => { setProp({ equipment: e.target.value === '' ? undefined : e.target.value }); }}>
                      <option value="">—</option>
                      {Object.keys(equipment).map((id) => (
                        <option key={id} value={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : null}
            </div>
          )}
          <h3 className={sectionTitleClassName}>{t(lang, 'hmi.designer.problems')}</h3>
          <div data-testid="hmi-problems">
            {problems.length === 0 ? (
              <p>{t(lang, 'hmi.designer.problems.empty')}</p>
            ) : (
              problems.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  className={`${rowButtonClassName} text-left text-sm text-err`}
                  data-testid={`hmi-problem-${String(i)}`}
                  onClick={() => {
                    if (p.widgetId !== undefined) {
                      setEnteredPath(ancestorIds(draftScreen.widgets, p.widgetId));
                      setDesigner((d) => selectWidgets(d, [p.widgetId as string]));
                    }
                  }}
                >
                  {`${p.diagnostic.code}: ${p.diagnostic.message}`}
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
