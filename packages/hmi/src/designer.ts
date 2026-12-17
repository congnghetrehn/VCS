// Designer HMI thuần (M4 §11.7, P4.8).
// Trạng thái màn hình đang sửa + command stack undo/redo (giới hạn 200) +
// thao tác (thêm/di chuyển/đổi kích thước/xóa/nhân bản/nhóm/z-order/khóa) +
// panel Problems. Thuần, không I/O: mọi edit trả state mới; edit không hợp
// lệ (schema) hoặc không đổi gì thì trả nguyên state (không đẩy history).
// Undo dùng snapshot màn hình (mỗi lệnh đẩy trạng thái trước đó, tối đa
// 200) — hành vi tương đương command stack, đơn giản và tất định.

import type { Diagnostic } from '@vcs/schemas';
import { parseHmiScreen, type HmiScreen, type HmiWidget } from './schemas.js';
import { validateScreen, type HmiValidateContext } from './validate.js';

/** Giới hạn command stack (§11.7). */
export const DESIGNER_UNDO_LIMIT = 200;

/** Độ lệch khi nhân bản/dán (px). */
export const DUPLICATE_OFFSET = 20;

export interface DesignerState {
  screen: HmiScreen;
  /** Id widget đang chọn (theo thứ tự chọn). */
  selection: string[];
  /** Stack undo: màn hình trước mỗi lệnh (cũ nhất đầu). */
  past: HmiScreen[];
  /** Stack redo. */
  future: HmiScreen[];
}

/** Khung chữ nhật tọa độ logic (bbox chọn / đích resize). */
export interface DesignerBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DesignerEdit =
  | { kind: 'add'; widget: HmiWidget }
  | { kind: 'move'; ids: string[]; dx: number; dy: number }
  | { kind: 'resize'; id: string; w: number; h: number }
  /**
   * Resize bbox chọn nhiều (Phase 2, Q1 A): mọi widget trong ids được ánh
   * xạ theo tỉ lệ từ bbox `from` sang `to`; group co giãn children theo
   * tỉ lệ (fontSize giữ nguyên). Một edit = một bước undo.
   */
  | { kind: 'resizeMany'; ids: string[]; from: DesignerBox; to: DesignerBox }
  | { kind: 'setProp'; id: string; patch: Record<string, unknown> }
  | { kind: 'delete'; ids: string[] }
  | { kind: 'duplicate'; ids: string[] }
  | { kind: 'group'; ids: string[] }
  | { kind: 'ungroup'; id: string }
  | { kind: 'toFront'; ids: string[] }
  | { kind: 'toBack'; ids: string[] }
  | { kind: 'lock'; ids: string[]; locked: boolean }
  /**
   * Dán widget (tọa độ tuyệt đối, cấp cao nhất) lệch `offset` px; mặc định
   * DUPLICATE_OFFSET. Clipboard phiên truyền offset tăng dần khi dán liên
   * tiếp để bản dán không chồng khít (Phase 3, Q2 A).
   */
  | { kind: 'paste'; widgets: HmiWidget[]; offset?: number }
  | { kind: 'setTitle'; title: string }
  | { kind: 'setSize'; w: number; h: number }
  | { kind: 'replace'; screen: HmiScreen };

export function createDesigner(screen: HmiScreen): DesignerState {
  return { screen, selection: [], past: [], future: [] };
}

function cloneScreen(screen: HmiScreen): HmiScreen {
  return structuredClone(screen);
}

function sameScreen(a: HmiScreen, b: HmiScreen): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Thu thập mọi widget (kể cả trong group) theo thứ tự duyệt. */
export function allWidgets(screen: HmiScreen): HmiWidget[] {
  const out: HmiWidget[] = [];
  const walk = (widgets: readonly HmiWidget[]): void => {
    for (const w of widgets) {
      out.push(w);
      if (w.type === 'group') walk(w.children);
    }
  };
  walk(screen.widgets);
  return out;
}

/** Id widget chưa dùng: base, rồi base_2, base_3… */
export function newWidgetId(screen: HmiScreen, base: string): string {
  const used = new Set(allWidgets(screen).map((w) => w.id));
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}_${String(n)}`;
    if (!used.has(candidate)) return candidate;
  }
}

function mapWidgets(widgets: HmiWidget[], fn: (w: HmiWidget) => HmiWidget): HmiWidget[] {
  return widgets.map((w) => {
    const next = fn(w);
    if (next.type === 'group') return { ...next, children: mapWidgets(next.children, fn) };
    return next;
  });
}

/** Widget hoặc bất kỳ con cháu nào đang locked. */
function hasLockedSelfOrDescendant(w: HmiWidget): boolean {
  if (w.locked === true) return true;
  return w.type === 'group' && w.children.some(hasLockedSelfOrDescendant);
}

/**
 * Move khử trùng tổ tiên/con (Phase 0): tổ tiên đã dịch thì con giữ tọa độ
 * tương đối (không cộng dx/dy lần hai). Tổ tiên locked đứng yên thì con
 * được chọn vẫn dịch tương đối trong group.
 */
function moveWidgets(widgets: HmiWidget[], ids: ReadonlySet<string>, dx: number, dy: number, ancestorMoving: boolean): HmiWidget[] {
  return widgets.map((w) => {
    const moving = !ancestorMoving && ids.has(w.id) && w.locked !== true;
    const next = moving ? { ...w, x: w.x + dx, y: w.y + dy } : w;
    if (next.type === 'group') {
      return { ...next, children: moveWidgets(next.children, ids, dx, dy, ancestorMoving || moving) };
    }
    return next;
  });
}

/**
 * Delete tôn trọng locked (Phase 0): widget locked không bị xóa; group
 * chứa con cháu locked cũng được giữ nguyên (xóa group sẽ xóa cả con
 * locked). Con unlocked được chọn riêng trong group vẫn xóa được.
 */
function deleteWidgets(widgets: HmiWidget[], ids: ReadonlySet<string>): HmiWidget[] {
  const out: HmiWidget[] = [];
  for (const w of widgets) {
    if (ids.has(w.id) && !hasLockedSelfOrDescendant(w)) continue;
    out.push(w.type === 'group' ? { ...w, children: deleteWidgets(w.children, ids) } : w);
  }
  return out;
}

/**
 * Co giãn một widget theo hệ số từng trục (tọa độ tương đối trong group):
 * x/y/w/h nhân hệ số, group đệ quy children. Thuộc tính khác (fontSize…)
 * giữ nguyên — Q1 A: font không phóng theo cụm.
 */
function scaleWidget(w: HmiWidget, sx: number, sy: number): HmiWidget {
  const scaled: HmiWidget = { ...w, x: w.x * sx, y: w.y * sy, w: w.w * sx, h: w.h * sy };
  if (scaled.type === 'group') {
    return { ...scaled, children: scaled.children.map((c) => scaleWidget(c, sx, sy)) };
  }
  return scaled;
}

/**
 * Đặt widget vào khung mới; group co giãn children theo tỉ lệ khung
 * mới/cũ (Phase 2, Q1 A) thay vì chỉ đổi khung như trước.
 */
function resizeWidgetTo(w: HmiWidget, box: DesignerBox): HmiWidget {
  if (w.type !== 'group' || w.w <= 0 || w.h <= 0) return { ...w, ...box };
  const sx = box.w / w.w;
  const sy = box.h / w.h;
  return { ...w, ...box, children: w.children.map((c) => scaleWidget(c, sx, sy)) };
}

/**
 * Resize một widget theo id (kể cả con trong group — khung group giữ
 * nguyên). Locked (chính nó hoặc con cháu, với group) chặn resize như
 * move/delete Phase 0.
 */
function resizeOne(widgets: HmiWidget[], id: string, w: number, h: number): HmiWidget[] {
  return widgets.map((widget) => {
    if (widget.id === id) {
      if (hasLockedSelfOrDescendant(widget)) return widget;
      return resizeWidgetTo(widget, { x: widget.x, y: widget.y, w, h });
    }
    if (widget.type === 'group') return { ...widget, children: resizeOne(widget.children, id, w, h) };
    return widget;
  });
}

/**
 * Resize bbox chọn nhiều: widget được chọn ánh xạ theo tỉ lệ from→to
 * (tọa độ tuyệt đối, đổi lại tương đối theo cha). Chọn cả tổ tiên lẫn con
 * thì chỉ tổ tiên co giãn (con đã co theo group). Widget locked hoặc
 * group chứa con cháu locked đứng yên, phần còn lại vẫn co giãn.
 */
function resizeManyWidgets(
  widgets: HmiWidget[],
  ids: ReadonlySet<string>,
  from: DesignerBox,
  to: DesignerBox,
  offsetX: number,
  offsetY: number,
  ancestorResizing: boolean,
): HmiWidget[] {
  const sx = to.w / from.w;
  const sy = to.h / from.h;
  return widgets.map((w) => {
    const resizing = !ancestorResizing && ids.has(w.id) && !hasLockedSelfOrDescendant(w);
    if (resizing) {
      const absX = offsetX + w.x;
      const absY = offsetY + w.y;
      return resizeWidgetTo(w, {
        x: to.x + (absX - from.x) * sx - offsetX,
        y: to.y + (absY - from.y) * sy - offsetY,
        w: w.w * sx,
        h: w.h * sy,
      });
    }
    if (w.type === 'group') {
      return {
        ...w,
        children: resizeManyWidgets(w.children, ids, from, to, offsetX + w.x, offsetY + w.y, ancestorResizing),
      };
    }
    return w;
  });
}

function findTopLevelIndex(widgets: readonly HmiWidget[], id: string): number {
  return widgets.findIndex((w) => w.id === id);
}

interface EditResult {
  screen: HmiScreen;
  /** Tập chọn mới sau edit (group/ungroup/duplicate/paste); vắng = giữ nguyên. */
  selection?: string[];
}

function applyEditToScreen(screen: HmiScreen, edit: DesignerEdit): EditResult {
  const next = cloneScreen(screen);
  switch (edit.kind) {
    case 'add':
      next.widgets.push(structuredClone(edit.widget));
      return { screen: next };
    case 'move': {
      next.widgets = moveWidgets(next.widgets, new Set(edit.ids), edit.dx, edit.dy, false);
      return { screen: next };
    }
    case 'resize': {
      // Locked chặn resize như move/delete (Phase 0); group co giãn
      // children theo tỉ lệ (Phase 2, Q1 A).
      next.widgets = resizeOne(next.widgets, edit.id, edit.w, edit.h);
      return { screen: next };
    }
    case 'resizeMany': {
      if (edit.from.w <= 0 || edit.from.h <= 0 || edit.to.w <= 0 || edit.to.h <= 0) return { screen };
      next.widgets = resizeManyWidgets(next.widgets, new Set(edit.ids), edit.from, edit.to, 0, 0, false);
      return { screen: next };
    }
    case 'setProp': {
      next.widgets = mapWidgets(next.widgets, (w) => (w.id === edit.id ? { ...w, ...edit.patch } : w));
      return { screen: next };
    }
    case 'delete': {
      next.widgets = deleteWidgets(next.widgets, new Set(edit.ids));
      return { screen: next };
    }
    case 'duplicate': {
      const ids = new Set(edit.ids);
      const used = new Set(allWidgets(next).map((w) => w.id));
      const freshId = (base: string): string => {
        if (!used.has(base)) {
          used.add(base);
          return base;
        }
        for (let n = 2; ; n += 1) {
          const candidate = `${base}_${String(n)}`;
          if (!used.has(candidate)) {
            used.add(candidate);
            return candidate;
          }
        }
      };
      const reid = (w: HmiWidget): HmiWidget => {
        const copy: HmiWidget = { ...structuredClone(w), id: freshId(`${w.id}_copy`) };
        if (copy.type === 'group') {
          return { ...copy, children: copy.children.map(reid) };
        }
        return copy;
      };
      // Bản sao ở cùng cấp cha, ngay sau bản gốc (Phase 0): con trong group
      // không nhảy lên cấp cao nhất. Chọn cả tổ tiên lẫn con thì chỉ nhân
      // bản tổ tiên — con đã có bản sao bên trong bản sao group.
      const copyIds: string[] = [];
      const duplicateIn = (widgets: HmiWidget[], ancestorDuplicated: boolean): HmiWidget[] => {
        const out: HmiWidget[] = [];
        for (const w of widgets) {
          const duplicated = !ancestorDuplicated && ids.has(w.id);
          const kept =
            w.type === 'group'
              ? { ...w, children: duplicateIn(w.children, ancestorDuplicated || duplicated) }
              : w;
          out.push(kept);
          if (duplicated) {
            const copy = reid(w);
            copyIds.push(copy.id);
            out.push({ ...copy, x: copy.x + DUPLICATE_OFFSET, y: copy.y + DUPLICATE_OFFSET });
          }
        }
        return out;
      };
      next.widgets = duplicateIn(next.widgets, false);
      return { screen: next, selection: copyIds };
    }
    case 'group': {
      const ids = new Set(edit.ids);
      const picked = next.widgets.filter((w) => ids.has(w.id));
      // Q1 A: group chỉ tạo ở cấp cao nhất và không lồng group mới — tập
      // chọn chứa group có sẵn (hoặc con trong group) thì không làm gì.
      if (picked.length < 2 || picked.length !== ids.size || picked.some((w) => w.type === 'group')) {
        return { screen };
      }
      const gx = Math.min(...picked.map((w) => w.x));
      const gy = Math.min(...picked.map((w) => w.y));
      const groupId = newWidgetId(next, 'group');
      const group: HmiWidget = {
        id: groupId,
        type: 'group',
        x: gx,
        y: gy,
        w: Math.max(...picked.map((w) => w.x + w.w)) - gx,
        h: Math.max(...picked.map((w) => w.y + w.h)) - gy,
        children: picked.map((w) => ({ ...w, x: w.x - gx, y: w.y - gy })),
      };
      next.widgets = [...next.widgets.filter((w) => !ids.has(w.id)), group];
      return { screen: next, selection: [groupId] };
    }
    case 'ungroup': {
      const index = findTopLevelIndex(next.widgets, edit.id);
      if (index < 0) return { screen };
      const group = next.widgets[index];
      if (group === undefined || group.type !== 'group') return { screen };
      const children = group.children.map((c) => ({ ...c, x: c.x + group.x, y: c.y + group.y }));
      next.widgets = [...next.widgets.slice(0, index), ...children, ...next.widgets.slice(index + 1)];
      return { screen: next, selection: children.map((c) => c.id) };
    }
    case 'toFront':
    case 'toBack': {
      // Đổi z trong cùng cấp cha: con trong group đang sửa cũng đổi thứ tự
      // với anh em của nó, không nhảy cấp. Chọn cả tổ tiên lẫn con thì chỉ
      // tổ tiên đổi z (con giữ thứ tự trong group).
      const ids = new Set(edit.ids);
      const front = edit.kind === 'toFront';
      const reorder = (widgets: HmiWidget[], ancestorPicked: boolean): HmiWidget[] => {
        const mapped = widgets.map((w) => {
          const picked = !ancestorPicked && ids.has(w.id);
          return w.type === 'group'
            ? { ...w, children: reorder(w.children, ancestorPicked || picked) }
            : w;
        });
        if (ancestorPicked) return mapped;
        const picked = mapped.filter((w) => ids.has(w.id));
        const rest = mapped.filter((w) => !ids.has(w.id));
        return front ? [...rest, ...picked] : [...picked, ...rest];
      };
      next.widgets = reorder(next.widgets, false);
      return { screen: next };
    }
    case 'lock': {
      const ids = new Set(edit.ids);
      next.widgets = mapWidgets(next.widgets, (w) => (ids.has(w.id) ? { ...w, locked: edit.locked } : w));
      return { screen: next };
    }
    case 'paste': {
      const used = new Set(allWidgets(next).map((w) => w.id));
      const freshId = (base: string): string => {
        if (!used.has(base)) {
          used.add(base);
          return base;
        }
        for (let n = 2; ; n += 1) {
          const candidate = `${base}_${String(n)}`;
          if (!used.has(candidate)) {
            used.add(candidate);
            return candidate;
          }
        }
      };
      const reid = (w: HmiWidget): HmiWidget => {
        const copy: HmiWidget = { ...structuredClone(w), id: freshId(w.id) };
        if (copy.type === 'group') return { ...copy, children: copy.children.map(reid) };
        return copy;
      };
      const offset = edit.offset ?? DUPLICATE_OFFSET;
      const pasted = edit.widgets.map((w) => ({ ...reid(w), x: w.x + offset, y: w.y + offset }));
      next.widgets.push(...pasted);
      return { screen: next, selection: pasted.map((w) => w.id) };
    }
    case 'setTitle':
      next.title = edit.title;
      return { screen: next };
    case 'setSize':
      next.size = { w: edit.w, h: edit.h };
      return { screen: next };
    case 'replace':
      return { screen: cloneScreen(edit.screen) };
  }
}

/**
 * Áp một edit: màn hình mới phải hợp schema (không hợp → giữ nguyên state);
 * không đổi gì → giữ nguyên state (không đẩy history); đổi → đẩy màn hình
 * cũ vào past (tối đa 200, bỏ cũ nhất), xóa future.
 */
export function applyEdit(state: DesignerState, edit: DesignerEdit): DesignerState {
  const result = applyEditToScreen(state.screen, edit);
  const candidate = result.screen;
  if (sameScreen(candidate, state.screen)) return state;
  if (!parseHmiScreen(candidate).ok) return state;
  const past = [...state.past, cloneScreen(state.screen)];
  if (past.length > DESIGNER_UNDO_LIMIT) past.splice(0, past.length - DESIGNER_UNDO_LIMIT);
  // Tập chọn không bao giờ trỏ tới widget đã bị xóa/thay màn hình.
  const known = new Set(allWidgets(candidate).map((w) => w.id));
  const selection = (result.selection ?? state.selection).filter((id) => known.has(id));
  return { screen: candidate, selection, past, future: [] };
}

export function undo(state: DesignerState): DesignerState {
  const prev = state.past[state.past.length - 1];
  if (prev === undefined) return state;
  const knownPrev = new Set(allWidgets(prev).map((w) => w.id));
  return {
    screen: cloneScreen(prev),
    selection: state.selection.filter((id) => knownPrev.has(id)),
    past: state.past.slice(0, -1),
    future: [cloneScreen(state.screen), ...state.future],
  };
}

export function redo(state: DesignerState): DesignerState {
  const next = state.future[0];
  if (next === undefined) return state;
  const knownNext = new Set(allWidgets(next).map((w) => w.id));
  return {
    screen: cloneScreen(next),
    selection: state.selection.filter((id) => knownNext.has(id)),
    past: [...state.past, cloneScreen(state.screen)],
    future: state.future.slice(1),
  };
}

export function canUndo(state: DesignerState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: DesignerState): boolean {
  return state.future.length > 0;
}

export function selectWidgets(state: DesignerState, ids: string[]): DesignerState {
  const known = new Set(allWidgets(state.screen).map((w) => w.id));
  return { ...state, selection: ids.filter((id) => known.has(id)) };
}

/** Snap một tọa độ/kích thước theo lưới (snap tắt → giữ nguyên). */
export function snapValue(value: number, gridSize: number, snap: boolean): number {
  if (!snap || gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

/** Một vấn đề trong panel Problems: diagnostic + widget liên quan (để nhảy tới). */
export interface HmiProblem {
  diagnostic: Diagnostic;
  /** Id widget liên quan (nếu trích được từ message). */
  widgetId?: string | undefined;
}

const WIDGET_ID_IN_MESSAGE = /widget '([^']+)'/;
const WIDGET_ID_DUP_MESSAGE = /trùng widget id '([^']+)'/;

/**
 * Panel Problems (§11.7): mọi diagnostic HMI-* của màn hình, kèm widget
 * liên quan khi trích được từ message (vd `widget 'w1'.visible: ...`).
 */
export function computeProblems(screen: HmiScreen, ctx: HmiValidateContext): HmiProblem[] {
  const result = validateScreen(screen, ctx);
  return result.diagnostics.map((diagnostic) => {
    const m = WIDGET_ID_IN_MESSAGE.exec(diagnostic.message) ?? WIDGET_ID_DUP_MESSAGE.exec(diagnostic.message);
    return m?.[1] !== undefined
      ? { diagnostic, widgetId: m[1] }
      : { diagnostic };
  });
}
