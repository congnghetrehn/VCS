// Hình học thuần cho designer HMI tương tác (T-OQ-018 Phase 1+2, plan
// §3.1/§3.2/§3.4). Không DOM: mọi hàm nhận số/plain object để unit test
// tính tay được. Phase 4 (pan/zoom) mở rộng toLogical bằng viewport.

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

/**
 * Snap độ dịch kéo theo bbox chung (plan §3.2): snap vị trí bbox sau khi
 * dịch, không snap từng widget — khoảng cách tương đối trong cụm giữ
 * nguyên. Alt tắt snap ở UI bằng cách truyền enabled=false.
 */
export function snapMoveDelta(box: Rect, dx: number, dy: number, gridSize: number, enabled: boolean): Point {
  if (!enabled || gridSize <= 0) return { x: dx, y: dy };
  return {
    x: Math.round((box.x + dx) / gridSize) * gridSize - box.x,
    y: Math.round((box.y + dy) / gridSize) * gridSize - box.y,
  };
}

/** Tám tay nắm resize trên bbox chọn (plan §3.2). */
export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const RESIZE_HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export interface ResizeOptions {
  /** Kích thước tối thiểu px logic (mặc định 4×4, plan §3.2). */
  minW?: number;
  minH?: number;
  /** Lưới snap cạnh đang kéo; 0/không truyền = không snap. */
  snapSize?: number;
  /** Shift: giữ tỉ lệ w/h gốc, neo cạnh/góc đối diện. */
  keepAspect?: boolean;
}

/**
 * Resize một khung theo tay nắm + độ dịch chuột (dx, dy px logic).
 * Cạnh đối diện tay nắm đứng yên; snap áp lên cạnh đang kéo; không nhỏ
 * hơn min (cạnh đang kéo bị chặn lại, không lật khung).
 */
export function resizeRect(rect: Rect, handle: ResizeHandle, dx: number, dy: number, opts: ResizeOptions = {}): Rect {
  const minW = opts.minW ?? 4;
  const minH = opts.minH ?? 4;
  const snapSize = opts.snapSize ?? 0;
  const snapEdge = (v: number): number => (snapSize > 0 ? Math.round(v / snapSize) * snapSize : v);
  const movesW = handle.includes('w');
  const movesE = handle.includes('e');
  const movesN = handle.includes('n');
  const movesS = handle.includes('s');
  let left = rect.x;
  let right = rect.x + rect.w;
  let top = rect.y;
  let bottom = rect.y + rect.h;
  if (movesW) left = snapEdge(left + dx);
  if (movesE) right = snapEdge(right + dx);
  if (movesN) top = snapEdge(top + dy);
  if (movesS) bottom = snapEdge(bottom + dy);
  if (right - left < minW) {
    if (movesW) left = right - minW;
    else right = left + minW;
  }
  if (bottom - top < minH) {
    if (movesN) top = bottom - minH;
    else bottom = top + minH;
  }
  const w = right - left;
  const h = bottom - top;
  if (opts.keepAspect !== true || rect.w <= 0 || rect.h <= 0) {
    return { x: left, y: top, w, h };
  }
  // Giữ tỉ lệ: hệ số lấy từ trục kéo chính (độ dịch tương đối lớn hơn khi
  // kéo góc; tay nắm cạnh chỉ có một trục). Neo cạnh đối diện; trục không
  // kéo (tay nắm cạnh) giãn đối xứng quanh tâm.
  const movesX = movesW || movesE;
  const movesY = movesN || movesS;
  let scale: number;
  if (movesX && movesY) {
    scale = Math.abs(dx) / rect.w >= Math.abs(dy) / rect.h ? w / rect.w : h / rect.h;
  } else if (movesX) {
    scale = w / rect.w;
  } else {
    scale = h / rect.h;
  }
  scale = Math.max(scale, minW / rect.w, minH / rect.h);
  const nextW = rect.w * scale;
  const nextH = rect.h * scale;
  return {
    x: movesW ? rect.x + rect.w - nextW : movesE ? rect.x : rect.x + (rect.w - nextW) / 2,
    y: movesN ? rect.y + rect.h - nextH : movesS ? rect.y : rect.y + (rect.h - nextH) / 2,
    w: nextW,
    h: nextH,
  };
}

/**
 * Ánh xạ một khung con từ bbox cũ sang bbox mới theo tỉ lệ (resize bbox
 * chọn nhiều, plan §3.2/Q1): vị trí + kích thước nhân hệ số từng trục.
 */
export function scaleRectWithin(rect: Rect, from: Rect, to: Rect): Rect {
  if (from.w <= 0 || from.h <= 0) return { ...rect };
  const sx = to.w / from.w;
  const sy = to.h / from.h;
  return {
    x: to.x + (rect.x - from.x) * sx,
    y: to.y + (rect.y - from.y) * sy,
    w: rect.w * sx,
    h: rect.h * sy,
  };
}

/** Điểm neo của tay nắm trên khung (để vẽ tay nắm ở UI). */
export function resizeHandlePoint(rect: Rect, handle: ResizeHandle): Point {
  return {
    x: handle.includes('w') ? rect.x : handle.includes('e') ? rect.x + rect.w : rect.x + rect.w / 2,
    y: handle.includes('n') ? rect.y : handle.includes('s') ? rect.y + rect.h : rect.y + rect.h / 2,
  };
}

/**
 * Con trực tiếp của `parentId` nằm trên đường tới widget `id` (Phase 3,
 * vào-trong-group): parentId null = cấp cao nhất. Click trúng cháu sâu
 * trong group đang sửa → chọn con trực tiếp của group đó; id không thuộc
 * cây của parentId → null (click ra ngoài group đang sửa).
 */
export function childOnPath(
  widgets: readonly WidgetNode[],
  parentId: string | null,
  id: string,
): string | null {
  const contains = (node: WidgetNode): boolean =>
    node.id === id || (node.children?.some(contains) ?? false);
  let siblings: readonly WidgetNode[] = widgets;
  if (parentId !== null) {
    const findParent = (nodes: readonly WidgetNode[]): WidgetNode | undefined => {
      for (const node of nodes) {
        if (node.id === parentId) return node;
        const hit = node.children !== undefined ? findParent(node.children) : undefined;
        if (hit !== undefined) return hit;
      }
      return undefined;
    };
    const parent = findParent(widgets);
    if (parent === undefined || parent.id === id) return null;
    siblings = parent.children ?? [];
  }
  return siblings.find(contains)?.id ?? null;
}

/** Chuỗi tổ tiên của widget id (cấp cao nhất trước, không gồm chính nó). */
export function ancestorIds(widgets: readonly WidgetNode[], id: string): string[] {
  const walk = (nodes: readonly WidgetNode[], trail: string[]): string[] | null => {
    for (const node of nodes) {
      if (node.id === id) return trail;
      if (node.children !== undefined) {
        const hit = walk(node.children, [...trail, node.id]);
        if (hit !== null) return hit;
      }
    }
    return null;
  };
  return walk(widgets, []) ?? [];
}
