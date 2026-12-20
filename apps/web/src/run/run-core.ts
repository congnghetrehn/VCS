// Lõi thuần Run console — @vcs/web (docs/specs/M6-webapp-spec.md/§8.2,
// P6.2.3): series/trigger/cursor/zoom-pan/CSV/eng/parse giá trị ghi.
// Không React/DOM/đồng hồ: mọi hàm tất định theo đầu vào, test tính tay
// ở run-core.test.ts. TraceStore chỉ ghi điểm thay đổi nên giá trị giữa
// hai điểm là giữ nguyên (hold) — cursor analog nội suy tuyến tính tùy
// chọn tường minh, không giả vờ mẫu thật.

import type { DataType, Scaling, TagValue } from '@vcs/schemas';

export interface SeriesPoint {
  /** Sim time ms. */
  t: number;
  v: number;
}

export interface NamedSeries {
  id: string;
  points: readonly SeriesPoint[];
  /** Bool bậc thang (0/1) hay analog đường. */
  stepped: boolean;
}

/** Giá trị giữ nguyên tại t (điểm cuối ≤ t); undefined trước điểm đầu. */
export function valueAt(points: readonly SeriesPoint[], t: number): number | undefined {
  let lo = 0;
  let hi = points.length - 1;
  let found: number | undefined;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const p = points[mid] as SeriesPoint;
    if (p.t <= t) {
      found = p.v;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Nội suy tuyến tính tại t (cursor analog); ngoài khoảng kẹp đầu/cuối. */
export function interpolateAt(points: readonly SeriesPoint[], t: number): number | undefined {
  if (points.length === 0) return undefined;
  const first = points[0] as SeriesPoint;
  const last = points[points.length - 1] as SeriesPoint;
  if (t <= first.t) return first.v;
  if (t >= last.t) return last.v;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((points[mid] as SeriesPoint).t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo] as SeriesPoint;
  const b = points[hi] as SeriesPoint;
  if (b.t === a.t) return b.v;
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

/**
 * Căn series về trục x chung cho uPlot/CSV: xs là hợp mọi mốc trong
 * [from,to] (kèm hai đầu khoảng), y là giá trị hold tại mốc (null trước
 * điểm đầu tiên — khoảng trống lộ rõ, không bịa 0).
 */
export function alignSeries(
  series: readonly NamedSeries[],
  from: number,
  to: number,
): { xs: number[]; ys: Array<Array<number | null>> } {
  const xSet = new Set<number>([from, to]);
  for (const s of series) {
    for (const p of s.points) {
      if (p.t >= from && p.t <= to) xSet.add(p.t);
    }
  }
  const xs = [...xSet].sort((a, b) => a - b);
  const ys = series.map((s) =>
    xs.map((x) => {
      const v = valueAt(s.points, x);
      return v === undefined ? null : v;
    }),
  );
  return { xs, ys };
}

/**
 * Gộp điểm sống vào buffer: trùng mốc thì điểm mới thắng, giữ thứ tự
 * thời gian, cắt cũ nhất khi vượt trần (trả số đã cắt để UI lộ ra).
 */
export function mergeLivePoints(
  existing: readonly SeriesPoint[],
  incoming: readonly SeriesPoint[],
  cap: number,
): { points: SeriesPoint[]; dropped: number } {
  const byT = new Map<number, number>();
  for (const p of existing) byT.set(p.t, p.v);
  for (const p of incoming) byT.set(p.t, p.v);
  const all = [...byT.entries()]
    .map(([t, v]) => ({ t, v }))
    .sort((a, b) => a.t - b.t);
  if (all.length <= cap) return { points: all, dropped: 0 };
  const dropped = all.length - cap;
  return { points: all.slice(dropped), dropped };
}

/** Điểm trong [from,to] kèm điểm giữ ngay trước from (đường không đứt). */
export function windowPoints(
  points: readonly SeriesPoint[],
  from: number,
  to: number,
): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const before = valueAt(points, from);
  let hasAtFrom = false;
  for (const p of points) {
    if (p.t === from) hasAtFrom = true;
    if (p.t >= from && p.t <= to) out.push(p);
  }
  if (before !== undefined && !hasAtFrom) out.unshift({ t: from, v: before });
  return out;
}

/** Min-max theo bucket: giữ cực trị khi vẽ ít pixel hơn số điểm. */
export function decimateMinMax(
  points: readonly SeriesPoint[],
  maxPoints: number,
): SeriesPoint[] {
  if (points.length <= maxPoints) return [...points];
  if (maxPoints < 2) return points.length === 0 ? [] : [points[points.length - 1] as SeriesPoint];
  const buckets = Math.max(1, Math.floor(maxPoints / 2));
  const size = points.length / buckets;
  const out: SeriesPoint[] = [];
  for (let i = 0; i < buckets; i += 1) {
    const start = Math.floor(i * size);
    const end = Math.min(points.length, Math.floor((i + 1) * size));
    let min = points[start] as SeriesPoint;
    let max = min;
    for (let j = start; j < end; j += 1) {
      const p = points[j] as SeriesPoint;
      if (p.v < min.v) min = p;
      if (p.v > max.v) max = p;
    }
    if (min === max) out.push(min);
    else if (min.t < max.t) out.push(min, max);
    else out.push(max, min);
  }
  return out;
}

export interface SeriesStats {
  count: number;
  min: number;
  max: number;
  mean: number;
  last: number;
}

export function seriesStats(points: readonly SeriesPoint[]): SeriesStats | undefined {
  if (points.length === 0) return undefined;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (const p of points) {
    if (p.v < min) min = p.v;
    if (p.v > max) max = p.v;
    sum += p.v;
  }
  return {
    count: points.length,
    min,
    max,
    mean: sum / points.length,
    last: (points[points.length - 1] as SeriesPoint).v,
  };
}

// --- Trigger -----------------------------------------------------------------

export type TriggerEdge = 'rising' | 'falling' | 'both';

/**
 * Tìm mốc trigger đầu tiên ≥ afterT: cạnh qua ngưỡng (mặc định 0,5 cho
 * bool 0/1; analog khai level). Rising: prev < level ≤ cur; falling:
 * prev > level ≥ cur. Điểm đầu tiên không tự kích (chưa có prev).
 */
export function findTrigger(
  points: readonly SeriesPoint[],
  opts: { edge: TriggerEdge; level?: number; afterT?: number },
): number | undefined {
  const level = opts.level ?? 0.5;
  const afterT = opts.afterT ?? Number.NEGATIVE_INFINITY;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1] as SeriesPoint;
    const cur = points[i] as SeriesPoint;
    if (cur.t < afterT) continue;
    const rising = prev.v < level && cur.v >= level;
    const falling = prev.v > level && cur.v <= level;
    if (
      (opts.edge === 'rising' && rising) ||
      (opts.edge === 'falling' && falling) ||
      (opts.edge === 'both' && (rising || falling))
    ) {
      return cur.t;
    }
  }
  return undefined;
}

/** Cửa sổ ghim quanh trigger: [t-pre, t+post], không âm. */
export function triggerWindow(
  triggerT: number,
  preMs: number,
  postMs: number,
): { from: number; to: number } {
  return { from: Math.max(0, triggerT - preMs), to: triggerT + postMs };
}

// --- Cursor / zoom / pan -------------------------------------------------------

export interface CursorReading {
  t: number;
  /** Giá trị từng tín hiệu tại cursor (hold; undefined = chưa có mẫu). */
  values: Array<number | undefined>;
}

export function readCursor(series: readonly NamedSeries[], t: number): CursorReading {
  return {
    t,
    values: series.map((s) => (s.stepped ? valueAt(s.points, t) : interpolateAt(s.points, t))),
  };
}

export interface CursorDelta {
  dtMs: number;
  /** Δy từng tín hiệu; undefined khi một đầu thiếu mẫu. */
  dy: Array<number | undefined>;
}

export function cursorDelta(a: CursorReading, b: CursorReading): CursorDelta {
  return {
    dtMs: b.t - a.t,
    dy: a.values.map((va, i) => {
      const vb = b.values[i];
      return va === undefined || vb === undefined ? undefined : vb - va;
    }),
  };
}

export interface TimeRange {
  from: number;
  to: number;
}

/** Zoom quanh điểm neo (tỉ lệ 0..1 trong khoảng); factor<1 phóng to. */
export function zoomRange(range: TimeRange, factor: number, anchorRatio = 0.5): TimeRange {
  const span = range.to - range.from;
  const nextSpan = Math.max(1, span * factor);
  const anchor = range.from + span * anchorRatio;
  const from = anchor - nextSpan * anchorRatio;
  return { from: Math.max(0, from), to: Math.max(0, from) + nextSpan };
}

/** Pan theo delta ms, kẹp trong bounds nếu khai (giữ nguyên độ rộng). */
export function panRange(range: TimeRange, deltaMs: number, bounds?: TimeRange): TimeRange {
  const span = range.to - range.from;
  let from = range.from + deltaMs;
  if (bounds !== undefined) {
    from = Math.min(Math.max(from, bounds.from), Math.max(bounds.from, bounds.to - span));
  } else {
    from = Math.max(0, from);
  }
  return { from, to: from + span };
}

/** Khoảng cuộn sống: [now-window, now]. */
export function liveRange(nowMs: number, windowMs: number): TimeRange {
  return { from: Math.max(0, nowMs - windowMs), to: Math.max(nowMs, windowMs) };
}

// --- Bool lane / trục ----------------------------------------------------------

/** Bool xếp làn: làn i chiếm [i*1.5, i*1.5+1] trên trục bool chung. */
export const BOOL_LANE_STEP = 1.5;
export function boolLaneValue(v: number, lane: number): number {
  return lane * BOOL_LANE_STEP + (v >= 0.5 ? 1 : 0);
}
export function boolLaneRange(laneCount: number): { min: number; max: number } {
  if (laneCount <= 0) return { min: -0.2, max: 1.2 };
  return { min: -0.2, max: (laneCount - 1) * BOOL_LANE_STEP + 1.2 };
}

/** Nhóm tín hiệu theo trục Y (axis khai tường minh thắng mặc định). */
export function axisOf(signal: { axis?: string; stepped: boolean }): string {
  return signal.axis ?? (signal.stepped ? 'bool' : 'analog');
}

// --- CSV -----------------------------------------------------------------------

function csvCell(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatNumber(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
}

/**
 * CSV scope: UTF-8 BOM + CRLF (Excel VN mở đúng), cột t_ms + từng tín
 * hiệu theo trục x hợp nhất, giá trị hold; thiếu mẫu = ô trống.
 */
export function seriesToCsv(series: readonly NamedSeries[], range: TimeRange): string {
  const { xs, ys } = alignSeries(series, range.from, range.to);
  const header = ['t_ms', ...series.map((s) => s.id)].map(csvCell).join(',');
  const lines = [header];
  xs.forEach((x, i) => {
    const cells = [String(x)];
    for (const col of ys) {
      const v = col[i];
      cells.push(v === null || v === undefined ? '' : formatNumber(v));
    }
    lines.push(cells.join(','));
  });
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// --- Eng / parse giá trị ghi ----------------------------------------------------

/** raw → eng theo scaling (không clamp; cùng công thức plant adapter). */
export function rawToEngValue(raw: number, scaling: Scaling): number {
  const span = scaling.rawMax - scaling.rawMin;
  if (span === 0) return scaling.engMin;
  return scaling.engMin + ((raw - scaling.rawMin) / span) * (scaling.engMax - scaling.engMin);
}

export type ParseWatchResult =
  | { ok: true; value: TagValue }
  | { ok: false; error: string };

const INT_TYPES: ReadonlySet<DataType> = new Set([
  'Byte', 'Word', 'DWord', 'SInt', 'USInt', 'UInt', 'UDInt', 'Int', 'DInt', 'Time',
]);

/**
 * Parse ô ghi inline theo kiểu tag: Bool nhận true/false/1/0 (không
 * phân biệt hoa thường), số nguyên phải nguyên, Real/LReal số thập
 * phân (chấm), String nguyên văn. Sai → lỗi nêu rõ, không ghi lặng.
 */
export function parseWatchInput(text: string, type: DataType): ParseWatchResult {
  const trimmed = text.trim();
  if (type === 'String') return { ok: true, value: text };
  if (trimmed === '') return { ok: false, error: 'giá trị trống' };
  if (type === 'Bool') {
    const lower = trimmed.toLowerCase();
    if (lower === 'true' || lower === '1') return { ok: true, value: true };
    if (lower === 'false' || lower === '0') return { ok: true, value: false };
    return { ok: false, error: `Bool chỉ nhận true/false/1/0, nhận '${text}'` };
  }
  const n = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(n)) return { ok: false, error: `'${text}' không phải số` };
  if (INT_TYPES.has(type) && !Number.isInteger(n)) {
    return { ok: false, error: `kiểu ${type} cần số nguyên, nhận '${text}'` };
  }
  return { ok: true, value: n };
}

/** Hiển thị giá trị watch: Bool TRUE/FALSE, số gọn, chuỗi nguyên văn. */
export function formatTagValue(value: TagValue | undefined): string {
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return formatNumber(value);
  return value;
}
