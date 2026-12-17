// Hình học thuần cho designer HMI tương tác (T-OQ-018 Phase 1, plan §3.1/§3.4).
// Không DOM: mọi hàm nhận số/plain object để unit test tính tay được.
// Phase 4 (pan/zoom) mở rộng toLogical bằng viewport; Phase 1 chưa viewport.

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RectWidget extends Rect {
  id: string;
}

/** Khung chữ nhật bao hai điểm (kéo rubber-band theo mọi hướng). */
export function rectFromPoints(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/** Hai khung giao nhau (chạm biên cũng tính là giao). */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

/** Khung bao chung của các khung; rỗng → null. */
export function boundingBox(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Bật/tắt một id trong tập chọn (Shift+click), giữ thứ tự chọn. */
export function toggleSelection(selection: readonly string[], id: string): string[] {
  return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
}

/** Cộng thêm id vào tập chọn, bỏ trùng, giữ thứ tự cũ trước. */
export function mergeSelection(selection: readonly string[], added: readonly string[]): string[] {
  const out = [...selection];
  for (const id of added) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Id widget giao với khung rubber-band (intersect, không đòi chứa trọn —
 * plan §3.1). Caller truyền widget cấp cao nhất.
 */
export function widgetsInRect(widgets: readonly RectWidget[], rect: Rect): string[] {
  return widgets.filter((w) => rectsIntersect(w, rect)).map((w) => w.id);
}

export interface WidgetNode {
  id: string;
  type: string;
  children?: readonly WidgetNode[];
}

/**
 * Tổ tiên cấp cao nhất của widget id (chính nó nếu đã cấp cao nhất).
 * Click trúng con trong group khi ở cấp ngoài → chọn cả group (plan §3.1).
 * Không tìm thấy → trả nguyên id.
 */
export function topLevelAncestorId(widgets: readonly WidgetNode[], id: string): string {
  const contains = (node: WidgetNode): boolean =>
    node.id === id || (node.children?.some(contains) ?? false);
  const top = widgets.find(contains);
  return top?.id ?? id;
}

/**
 * Tọa độ client → tọa độ logic màn hình (canvas scale-to-fit, chưa
 * viewport). rect là bounding rect của canvas trên màn hình.
 */
export function toLogical(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  screenSize: { w: number; h: number },
): Point {
  return {
    x: ((clientX - rect.left) / rect.width) * screenSize.w,
    y: ((clientY - rect.top) / rect.height) * screenSize.h,
  };
}

/** Độ dịch nudge phím mũi tên: 1 px, Shift = 10 px (spec §11.7, không snap). */
export function nudgeDelta(key: string, shiftKey: boolean): Point | null {
  const step = shiftKey ? 10 : 1;
  switch (key) {
    case 'ArrowLeft':
      return { x: -step, y: 0 };
    case 'ArrowRight':
      return { x: step, y: 0 };
    case 'ArrowUp':
      return { x: 0, y: -step };
    case 'ArrowDown':
      return { x: 0, y: step };
    default:
      return null;
  }
}

/**
 * Phần tử đang focus có phải ô nhập liệu không — phím tắt designer không
 * được cướp phím khi đang gõ thuộc tính (plan §3.5).
 */
export function isEditableTarget(
  target: { tagName?: string; isContentEditable?: boolean } | null | undefined,
): boolean {
  if (target === null || target === undefined) return false;
  if (target.isContentEditable === true) return true;
  const tag = target.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
