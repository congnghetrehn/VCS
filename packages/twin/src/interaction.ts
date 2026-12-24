// Tương tác xem twin thuần — @vcs/twin (P6.6.3 Q1): đo khoảng cách,
// bookmark camera validate/lọc vai, lọc trạng thái xem theo vai.
// Selection/isolate/đo là trạng thái xem phía client suy từ DTO đã
// lọc server; bookmark là trạng thái xem duy nhất lưu server
// (twin/bookmarks.yaml) nên validate + lọc internal ở đây là hàng rào
// server dùng. Không hàm ghi tag/journal/lệnh — chỉ số/text hiển thị.

import {
  MAX_TWIN_BOOKMARKS,
  twinBookmarksFileSchema,
  twinDiag,
  type Diagnostic,
  type Role,
  type TwinBookmarkDef,
  type TwinDef,
  type TwinVec3,
} from '@vcs/schemas';
import { canSeeTwinInternal, twinInternalIds, twinModelInstances } from './def.js';
import { parseTwinYamlWithSchema } from './yaml-safe.js';

export const TWIN_BOOKMARKS_REL_PATH = 'twin/bookmarks.yaml';
/** Trần tọa độ điểm đo (cùng trần transform scene). */
export const MAX_TWIN_MEASURE_COORD = 100_000;
export const MAX_TWIN_MEASURE_METERS_PER_UNIT = 1_000_000;

export interface TwinMeasureResult {
  distanceUnits: number;
  distanceMeters: number;
}

/**
 * Đo khoảng cách 2 điểm read-only. Tính tay: A(0,0,0) B(3,4,0) tỉ lệ
 * 1 -> 5 đơn vị = 5 m; tỉ lệ 0,001 (model mm) -> 0,005 m. Điểm
 * NaN/Infinity/|tọa độ| > trần hoặc tỉ lệ 0/âm/vượt trần -> TWN-E009,
 * không trả số đo giả.
 */
export function measureTwinDistance(
  a: readonly number[],
  b: readonly number[],
  metersPerUnit: number,
): { result?: TwinMeasureResult; diagnostics: Diagnostic[] } {
  const reject = (why: string): { diagnostics: Diagnostic[] } => ({
    diagnostics: [twinDiag('TWN-E009', `đo khoảng cách twin không hợp lệ: ${why}`)],
  });
  for (const [label, point] of [
    ['điểm A', a],
    ['điểm B', b],
  ] as const) {
    if (point.length !== 3) return reject(`${label} phải có đúng 3 tọa độ [x, y, z]`);
    for (const coord of point) {
      if (!Number.isFinite(coord) || Math.abs(coord) > MAX_TWIN_MEASURE_COORD) {
        return reject(
          `${label} tọa độ ${String(coord)} không hữu hạn/vượt trần ±${String(MAX_TWIN_MEASURE_COORD)}`,
        );
      }
    }
  }
  if (
    !Number.isFinite(metersPerUnit) ||
    metersPerUnit <= 0 ||
    metersPerUnit > MAX_TWIN_MEASURE_METERS_PER_UNIT
  ) {
    return reject(
      `tỉ lệ metersPerUnit ${String(metersPerUnit)} phải trong (0, ${String(MAX_TWIN_MEASURE_METERS_PER_UNIT)}] — khai scene.measure trong twin.yaml`,
    );
  }
  const dx = (b[0] as number) - (a[0] as number);
  const dy = (b[1] as number) - (a[1] as number);
  const dz = (b[2] as number) - (a[2] as number);
  const distanceUnits = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const distanceMeters = distanceUnits * metersPerUnit;
  if (!Number.isFinite(distanceUnits) || !Number.isFinite(distanceMeters)) {
    return reject('khoảng cách tính ra không hữu hạn');
  }
  return { result: { distanceUnits, distanceMeters }, diagnostics: [] };
}

export interface ParseTwinBookmarksResult {
  bookmarks?: TwinBookmarkDef[];
  diagnostics: Diagnostic[];
}

/**
 * Parse twin/bookmarks.yaml strict (alias/trùng khóa/__proto__/NaN
 * chặn ở parser như twin.yaml, mã quy về TWN-E009 cho file bookmark)
 * + id trùng. Ref node/instance kiểm riêng theo def hiện hành
 * (validateTwinBookmarks) vì def có thể vắng/hỏng khi đọc.
 */
export function parseTwinBookmarks(
  yaml: string,
  file: string = TWIN_BOOKMARKS_REL_PATH,
): ParseTwinBookmarksResult {
  const parsed = parseTwinYamlWithSchema(yaml, file, twinBookmarksFileSchema);
  if (parsed.value === undefined) {
    return {
      diagnostics: parsed.diagnostics.map((d) => twinDiag('TWN-E009', d.message, file)),
    };
  }
  const diagnostics: Diagnostic[] = [];
  const seen = new Map<string, number>();
  parsed.value.bookmarks.forEach((bookmark, i) => {
    const prev = seen.get(bookmark.id);
    if (prev !== undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E009',
          `'${file}' bookmark id '${bookmark.id}' trùng ở bookmarks[${String(prev)}] và bookmarks[${String(i)}]`,
          file,
        ),
      );
    } else {
      seen.set(bookmark.id, i);
    }
  });
  if (diagnostics.length > 0) return { diagnostics };
  return { bookmarks: parsed.value.bookmarks, diagnostics: [] };
}

/** Bookmark có chạm phần internal (cờ internal hoặc ref internal) không. */
export function twinBookmarkReferencesInternal(
  bookmark: TwinBookmarkDef,
  def: TwinDef,
): boolean {
  if (bookmark.internal === true) return true;
  const internal = twinInternalIds(def);
  const nodeRefs = [
    ...(bookmark.selectedNodeId !== undefined ? [bookmark.selectedNodeId] : []),
    ...(bookmark.isolatedNodeIds ?? []),
    ...(bookmark.hiddenNodeIds ?? []),
  ];
  if (nodeRefs.some((id) => internal.nodeIds.has(id))) return true;
  return (
    bookmark.isolatedInstanceId !== undefined &&
    internal.instanceIds.has(bookmark.isolatedInstanceId)
  );
}

/**
 * Validate bookmark theo def hiện hành trước ghi: trần số lượng, ref
 * node/instance tồn tại, ref internal bắt buộc khai internal: true
 * (không để bookmark thường vô tình lộ phần ẩn cho vai thấp), node
 * vừa isolate vừa ẩn là mâu thuẫn. Lỗi bất kỳ TWN-E009 — server không
 * ghi một phần.
 */
export function validateTwinBookmarks(
  bookmarks: readonly TwinBookmarkDef[],
  def: TwinDef,
  file: string = TWIN_BOOKMARKS_REL_PATH,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (bookmarks.length > MAX_TWIN_BOOKMARKS) {
    diagnostics.push(
      twinDiag(
        'TWN-E009',
        `'${file}' có ${String(bookmarks.length)} bookmark vượt trần ${String(MAX_TWIN_BOOKMARKS)}`,
        file,
      ),
    );
  }
  const nodeIds = new Set(def.nodes.map((n) => n.id));
  const instanceIds = new Set(twinModelInstances(def).map((i) => i.id));
  const internal = twinInternalIds(def);
  const seen = new Set<string>();
  for (const bookmark of bookmarks) {
    if (seen.has(bookmark.id)) {
      diagnostics.push(
        twinDiag('TWN-E009', `'${file}' bookmark id '${bookmark.id}' trùng`, file),
      );
    }
    seen.add(bookmark.id);
    const nodeRefs: Array<[string, string]> = [
      ...(bookmark.selectedNodeId !== undefined
        ? [['selectedNodeId', bookmark.selectedNodeId] as [string, string]]
        : []),
      ...(bookmark.isolatedNodeIds ?? []).map(
        (id) => ['isolatedNodeIds', id] as [string, string],
      ),
      ...(bookmark.hiddenNodeIds ?? []).map(
        (id) => ['hiddenNodeIds', id] as [string, string],
      ),
    ];
    for (const [field, id] of nodeRefs) {
      if (!nodeIds.has(id)) {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `bookmark '${bookmark.id}' ${field} trỏ node '${id}' không tồn tại trong twin.yaml — sửa bookmark hoặc twin.yaml, twin không đoán node thay thế`,
            file,
          ),
        );
      } else if (internal.nodeIds.has(id) && bookmark.internal !== true) {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `bookmark '${bookmark.id}' chứa node internal '${id}' nhưng không khai internal: true — khai internal để vai witness/trainee bị lọc hẳn, hoặc bỏ ref internal`,
            file,
          ),
        );
      }
    }
    if (bookmark.isolatedInstanceId !== undefined) {
      if (!instanceIds.has(bookmark.isolatedInstanceId)) {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `bookmark '${bookmark.id}' isolatedInstanceId '${bookmark.isolatedInstanceId}' không tồn tại trong scene twin.yaml`,
            file,
          ),
        );
      } else if (
        internal.instanceIds.has(bookmark.isolatedInstanceId) &&
        bookmark.internal !== true
      ) {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `bookmark '${bookmark.id}' isolate instance internal '${bookmark.isolatedInstanceId}' nhưng không khai internal: true`,
            file,
          ),
        );
      }
    }
    const isolated = new Set(bookmark.isolatedNodeIds ?? []);
    for (const id of bookmark.hiddenNodeIds ?? []) {
      if (isolated.has(id)) {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `bookmark '${bookmark.id}' node '${id}' vừa isolated vừa hidden — chọn một trạng thái xem`,
            file,
          ),
        );
      }
    }
  }
  return diagnostics;
}

/**
 * Bookmark vai được đọc: engineer/instructor đủ (kể cả bookmark hỏng
 * để sửa); witness/trainee chỉ nhận bookmark validate sạch theo def
 * VÀ không internal/chứa ref internal — lọc HẲN, không cắt một phần
 * (tên/camera/ref ghost của bookmark hỏng cũng có thể lộ nội dung
 * engineer đặt, gate test API P6.6.3 bắt được). Def vắng/hỏng: vai
 * thấp nhận rỗng (không chứng minh được không-internal), vai cao
 * nhận đủ kèm chẩn đoán def ở tầng server.
 */
export function twinBookmarksForRole(
  bookmarks: readonly TwinBookmarkDef[],
  def: TwinDef | undefined,
  role: Role,
): TwinBookmarkDef[] {
  if (canSeeTwinInternal(role)) return [...bookmarks];
  if (def === undefined) return [];
  return bookmarks.filter(
    (b) =>
      !twinBookmarkReferencesInternal(b, def) &&
      validateTwinBookmarks([b], def).length === 0,
  );
}

export interface TwinViewState {
  selectedNodeId: string | null;
  isolatedNodeIds: readonly string[];
  hiddenNodeIds: readonly string[];
  isolatedInstanceId: string | null;
}

/**
 * Lọc trạng thái xem (selection/isolate/ẩn) theo vai: vai thấp mất
 * mọi ref internal/không tồn tại. Client suy trạng thái từ DTO đã
 * lọc nên đây là phòng thủ sâu + khóa test; server dùng cùng luật cho
 * bookmark.
 */
export function filterTwinViewStateForRole(
  state: TwinViewState,
  def: TwinDef,
  role: Role,
): TwinViewState {
  const nodeIds = new Set(def.nodes.map((n) => n.id));
  const instanceIds = new Set(twinModelInstances(def).map((i) => i.id));
  const internal = twinInternalIds(def);
  const seeInternal = canSeeTwinInternal(role);
  const nodeVisible = (id: string): boolean =>
    nodeIds.has(id) && (seeInternal || !internal.nodeIds.has(id));
  return {
    selectedNodeId:
      state.selectedNodeId !== null && nodeVisible(state.selectedNodeId)
        ? state.selectedNodeId
        : null,
    isolatedNodeIds: state.isolatedNodeIds.filter(nodeVisible),
    hiddenNodeIds: state.hiddenNodeIds.filter(nodeVisible),
    isolatedInstanceId:
      state.isolatedInstanceId !== null &&
      instanceIds.has(state.isolatedInstanceId) &&
      (seeInternal || !internal.instanceIds.has(state.isolatedInstanceId))
        ? state.isolatedInstanceId
        : null,
  };
}

/** Điểm đo hợp lệ cho UI nhập tay: parse 3 số hữu hạn trong trần. */
export function parseTwinMeasurePoint(
  text: string,
): { point?: TwinVec3; diagnostics: Diagnostic[] } {
  const parts = text.split(/[,\s]+/).filter((p) => p !== '');
  const nums = parts.map((p) => Number(p));
  if (parts.length !== 3 || nums.some((n) => !Number.isFinite(n))) {
    return {
      diagnostics: [
        twinDiag(
          'TWN-E009',
          `điểm đo '${text}' phải là 3 số hữu hạn dạng "x, y, z" — không đo bằng tọa độ đoán`,
        ),
      ],
    };
  }
  const point: TwinVec3 = [nums[0] as number, nums[1] as number, nums[2] as number];
  const check = measureTwinDistance(point, point, 1);
  if (check.result === undefined) return { diagnostics: check.diagnostics };
  return { point, diagnostics: [] };
}
