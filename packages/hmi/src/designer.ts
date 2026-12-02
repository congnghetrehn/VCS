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

export type DesignerEdit =
  | { kind: 'add'; widget: HmiWidget }
  | { kind: 'move'; ids: string[]; dx: number; dy: number }
  | { kind: 'resize'; id: string; w: number; h: number }
  | { kind: 'setProp'; id: string; patch: Record<string, unknown> }
  | { kind: 'delete'; ids: string[] }
  | { kind: 'duplicate'; ids: string[] }
  | { kind: 'group'; ids: string[] }
  | { kind: 'ungroup'; id: string }
  | { kind: 'toFront'; ids: string[] }
  | { kind: 'toBack'; ids: string[] }
  | { kind: 'lock'; ids: string[]; locked: boolean }
  | { kind: 'paste'; widgets: HmiWidget[] }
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

function filterWidgets(widgets: HmiWidget[], keep: (w: HmiWidget) => boolean): HmiWidget[] {
  const out: HmiWidget[] = [];
  for (const w of widgets) {
    if (!keep(w)) continue;
    out.push(w.type === 'group' ? { ...w, children: filterWidgets(w.children, keep) } : w);
  }
  return out;
}

function findTopLevelIndex(widgets: readonly HmiWidget[], id: string): number {
  return widgets.findIndex((w) => w.id === id);
}

function applyEditToScreen(screen: HmiScreen, edit: DesignerEdit): HmiScreen {
  const next = cloneScreen(screen);
  switch (edit.kind) {
    case 'add':
      next.widgets.push(structuredClone(edit.widget));
      return next;
    case 'move': {
      const ids = new Set(edit.ids);
      next.widgets = mapWidgets(next.widgets, (w) =>
        ids.has(w.id) && w.locked !== true ? { ...w, x: w.x + edit.dx, y: w.y + edit.dy } : w,
      );
      return next;
    }
    case 'resize': {
      next.widgets = mapWidgets(next.widgets, (w) => (w.id === edit.id ? { ...w, w: edit.w, h: edit.h } : w));
      return next;
    }
    case 'setProp': {
      next.widgets = mapWidgets(next.widgets, (w) => (w.id === edit.id ? { ...w, ...edit.patch } : w));
      return next;
    }
    case 'delete': {
      const ids = new Set(edit.ids);
      next.widgets = filterWidgets(next.widgets, (w) => !ids.has(w.id));
      return next;
    }
    case 'duplicate': {
      const ids = new Set(edit.ids);
      const clones: HmiWidget[] = [];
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
      for (const w of allWidgets(next)) {
        if (!ids.has(w.id)) continue;
        const copy = reid(w);
        clones.push({ ...copy, x: copy.x + DUPLICATE_OFFSET, y: copy.y + DUPLICATE_OFFSET });
      }
      next.widgets.push(...clones);
      return next;
    }
    case 'group': {
      const ids = new Set(edit.ids);
      const picked = next.widgets.filter((w) => ids.has(w.id));
      if (picked.length < 2) return screen;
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
      return next;
    }
    case 'ungroup': {
      const index = findTopLevelIndex(next.widgets, edit.id);
      if (index < 0) return screen;
      const group = next.widgets[index];
      if (group === undefined || group.type !== 'group') return screen;
      const children = group.children.map((c) => ({ ...c, x: c.x + group.x, y: c.y + group.y }));
      next.widgets = [...next.widgets.slice(0, index), ...children, ...next.widgets.slice(index + 1)];
      return next;
    }
    case 'toFront': {
      const ids = new Set(edit.ids);
      const picked = next.widgets.filter((w) => ids.has(w.id));
      next.widgets = [...next.widgets.filter((w) => !ids.has(w.id)), ...picked];
      return next;
    }
    case 'toBack': {
      const ids = new Set(edit.ids);
      const picked = next.widgets.filter((w) => ids.has(w.id));
      next.widgets = [...picked, ...next.widgets.filter((w) => !ids.has(w.id))];
      return next;
    }
    case 'lock': {
      const ids = new Set(edit.ids);
      next.widgets = mapWidgets(next.widgets, (w) => (ids.has(w.id) ? { ...w, locked: edit.locked } : w));
      return next;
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
      next.widgets.push(...edit.widgets.map((w) => ({ ...reid(w), x: w.x + DUPLICATE_OFFSET, y: w.y + DUPLICATE_OFFSET })));
      return next;
    }
    case 'setTitle':
      next.title = edit.title;
      return next;
    case 'setSize':
      next.size = { w: edit.w, h: edit.h };
      return next;
    case 'replace':
      return cloneScreen(edit.screen);
  }
}

/**
 * Áp một edit: màn hình mới phải hợp schema (không hợp → giữ nguyên state);
 * không đổi gì → giữ nguyên state (không đẩy history); đổi → đẩy màn hình
 * cũ vào past (tối đa 200, bỏ cũ nhất), xóa future.
 */
export function applyEdit(state: DesignerState, edit: DesignerEdit): DesignerState {
  const candidate = applyEditToScreen(state.screen, edit);
  if (sameScreen(candidate, state.screen)) return state;
  if (!parseHmiScreen(candidate).ok) return state;
  const past = [...state.past, cloneScreen(state.screen)];
  if (past.length > DESIGNER_UNDO_LIMIT) past.splice(0, past.length - DESIGNER_UNDO_LIMIT);
  return { screen: candidate, selection: state.selection, past, future: [] };
}

export function undo(state: DesignerState): DesignerState {
  const prev = state.past[state.past.length - 1];
  if (prev === undefined) return state;
  return {
    screen: cloneScreen(prev),
    selection: state.selection,
    past: state.past.slice(0, -1),
    future: [cloneScreen(state.screen), ...state.future],
  };
}

export function redo(state: DesignerState): DesignerState {
  const next = state.future[0];
  if (next === undefined) return state;
  return {
    screen: cloneScreen(next),
    selection: state.selection,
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
