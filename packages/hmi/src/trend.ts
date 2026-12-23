// Trend thuần — @vcs/hmi (M6 §10.3/§8.4, P6.4.4 Q1–Q3=A).
// Định nghĩa trend + retention (file hmi/trends.json, định nghĩa =
// git), kiểm pen theo catalog tag, CSV step-fill chống formula
// injection, khoảng trục Y. Không I/O, không thời gian thật.

import { diag, type Diagnostic } from '@vcs/schemas';
import { z } from 'zod';
import {
  SCREEN_ID_RE,
  trendPenSchema,
  trendWindowMsSchema,
  type HmiTrendPen,
} from './schemas.js';

export interface TrendPoint {
  /** Sim time ms. */
  t: number;
  v: number;
}

/** Retention lịch sử: null = giữ vô hạn, chỉ xóa tường minh (Q2=A). */
export interface HistoryRetention {
  /** Chu kỳ lấy mẫu sim ms (100…60.000). */
  sampleMs: number;
  /** Tuổi tối đa sim ms so mốc mới nhất khi xóa applyRetention. */
  maxAgeMs: number | null;
  /** Số điểm tối đa mỗi tag khi xóa applyRetention. */
  maxPointsPerTag: number | null;
}

export interface TrendDefinition {
  id: string;
  title: string;
  windowMs: number;
  pens: HmiTrendPen[];
}

export interface TrendsFile {
  schemaVersion: 1;
  retention: HistoryRetention;
  trends: TrendDefinition[];
}

export const DEFAULT_RETENTION: HistoryRetention = {
  sampleMs: 1000,
  maxAgeMs: null,
  maxPointsPerTag: null,
};

export const DEFAULT_TRENDS_FILE: TrendsFile = {
  schemaVersion: 1,
  retention: { ...DEFAULT_RETENTION },
  trends: [],
};

const retentionSchema = z
  .object({
    sampleMs: z.number().int().min(100).max(60_000).default(1000),
    maxAgeMs: z.number().int().positive().nullable().default(null),
    maxPointsPerTag: z.number().int().min(100).max(10_000_000).nullable().default(null),
  })
  .strict();

const trendDefinitionSchema = z
  .object({
    id: z.string().regex(SCREEN_ID_RE, 'id trend phải bắt đầu bằng chữ/số thường, chỉ gồm chữ thường/số/_/- (≤ 64 ký tự)'),
    title: z.string().min(1).max(120),
    windowMs: trendWindowMsSchema.default(300_000),
    pens: z.array(trendPenSchema).min(1).max(8),
  })
  .strict();

export const trendsFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    retention: retentionSchema.default({ ...DEFAULT_RETENTION }),
    trends: z.array(trendDefinitionSchema).max(64).default([]),
  })
  .strict()
  .superRefine((file, ctx) => {
    const trendIds = new Set<string>();
    for (const [i, trend] of file.trends.entries()) {
      if (trendIds.has(trend.id)) {
        ctx.addIssue({ code: 'custom', path: ['trends', i, 'id'], message: `trùng id trend '${trend.id}'` });
      }
      trendIds.add(trend.id);
      const penIds = new Set<string>();
      for (const [j, pen] of trend.pens.entries()) {
        if (penIds.has(pen.id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['trends', i, 'pens', j, 'id'],
            message: `trùng id pen '${pen.id}' trong trend '${trend.id}'`,
          });
        }
        penIds.add(pen.id);
      }
    }
  });

export type ParseTrendsFileResult =
  | { ok: true; file: TrendsFile }
  | { ok: false; diagnostics: Diagnostic[] };

function trendDiag(message: string): Diagnostic {
  return diag(
    'HMI-E008',
    'error',
    message,
    undefined,
    'Sửa hmi/trends.json: pen đúng một tag/expr, ≤8 pen/trend, windowMs 30.000–86.400.000, sampleMs 100–60.000, id không trùng.',
  );
}

/** Parse + validate cấu trúc hmi/trends.json (khóa lạ bị từ chối). */
export function parseTrendsFile(value: unknown): ParseTrendsFileResult {
  const parsed = trendsFileSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      diagnostics: parsed.error.issues.map((issue) =>
        trendDiag(`${issue.path.join('.') || '(gốc)'}: ${issue.message}`),
      ),
    };
  }
  return { ok: true, file: parsed.data };
}

/**
 * Kiểm pen theo catalog tag: tag phải tồn tại (HMI-E002) và là
 * bool/số (tag chuỗi → HMI-E008, lịch sử số không chứa chuỗi);
 * trùng id pen → HMI-E008. Pen expr không kiểm ở đây (compile
 * biểu thức HMI-E004 ở compile.ts / server khi lưu).
 */
export function validateTrendPens(
  pens: readonly HmiTrendPen[],
  tags: Readonly<Record<string, { type: string }>>,
  label: string,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  for (const pen of pens) {
    if (seen.has(pen.id)) {
      diagnostics.push(trendDiag(`${label}: trùng id pen '${pen.id}'`));
    }
    seen.add(pen.id);
    if (pen.tag !== undefined) {
      const info = tags[pen.tag];
      if (info === undefined) {
        diagnostics.push(
          diag(
            'HMI-E002',
            'error',
            `${label}: pen '${pen.id}' tag '${pen.tag}' không tồn tại`,
            undefined,
            'Kiểm tra tên tag trong tags.yaml (phân biệt hoa/thường).',
          ),
        );
      } else if (info.type === 'string') {
        diagnostics.push(
          trendDiag(`${label}: pen '${pen.id}' tag '${pen.tag}' là chuỗi — lịch sử trend chỉ chứa bool/số`),
        );
      }
    }
  }
  return diagnostics;
}

/** Giá trị step-fill tại t: điểm gần nhất ≤ t, undefined nếu chưa có. */
export function stepValueAt(points: readonly TrendPoint[], t: number): number | undefined {
  let lo = 0;
  let hi = points.length - 1;
  let found: number | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = points[mid] as TrendPoint;
    if (p.t <= t) {
      found = p.v;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

function csvCell(value: string): string {
  // Chống CSV formula injection như alarm/operator export; khoảng
  // trắng/tab đầu cũng bị Excel/Sheets bỏ qua trước khi nhận công
  // thức nên phải chặn cả dạng " =…" (gate P6.4.4).
  const guarded = /^[ \t\r]*[=+\-@|%]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

export interface TrendCsvSeries {
  label: string;
  points: readonly TrendPoint[];
  /** Điểm neo trước khoảng xuất: chỉ step-fill, không sinh hàng
   * ngoài khoảng (gate P6.4.4). */
  anchor?: TrendPoint | undefined;
}

export interface TrendCsvResult {
  csv: string;
  rows: number;
  truncated: boolean;
}

/**
 * CSV trend: cột sim_ms + mỗi series một cột, step-fill theo hợp
 * mốc thời gian của mọi series. Trần hàng tường minh + cờ truncated
 * (không cắt im lặng). BOM UTF-8 cho Excel.
 */
export function trendCsv(
  series: readonly TrendCsvSeries[],
  opts: { maxRows?: number } = {},
): TrendCsvResult {
  const maxRows = opts.maxRows ?? 50_000;
  const times = new Set<number>();
  for (const s of series) for (const p of s.points) times.add(p.t);
  const sorted = [...times].sort((a, b) => a - b);
  const truncated = sorted.length > maxRows;
  const rows = truncated ? sorted.slice(0, maxRows) : sorted;
  const lines = [['sim_ms', ...series.map((s) => csvCell(s.label))].join(',')];
  for (const t of rows) {
    const cells = [String(t)];
    for (const s of series) {
      const v =
        stepValueAt(s.points, t) ??
        (s.anchor !== undefined && s.anchor.t <= t ? s.anchor.v : undefined);
      cells.push(v === undefined ? '' : String(v));
    }
    lines.push(cells.join(','));
  }
  return { csv: `\uFEFF${lines.join('\n')}\n`, rows: rows.length, truncated };
}

/**
 * Khoảng trục Y từng pen: fixed giữ nguyên; auto theo điểm của pen
 * (+ limit lines), đệm 5%, rỗng → [0,1], hằng → ±0,5; shared dùng
 * hợp mọi pen shared. Trả map penId → [min, max], min < max luôn.
 */
export function computeTrendRanges(
  pens: readonly HmiTrendPen[],
  pointsByPenId: Readonly<Record<string, readonly TrendPoint[]>>,
): Record<string, [number, number]> {
  const extent = (pen: HmiTrendPen): [number, number] | undefined => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const p of pointsByPenId[pen.id] ?? []) {
      if (p.v < min) min = p.v;
      if (p.v > max) max = p.v;
    }
    for (const line of pen.limitLines ?? []) {
      if (line.at < min) min = line.at;
      if (line.at > max) max = line.at;
    }
    return min === Number.POSITIVE_INFINITY ? undefined : [min, max];
  };
  const pad = (range: [number, number]): [number, number] => {
    const [min, max] = range;
    if (min === max) return [min - 0.5, max + 0.5];
    const margin = (max - min) * 0.05;
    return [min - margin, max + margin];
  };
  let shared: [number, number] | undefined;
  for (const pen of pens) {
    if (pen.axis.kind !== 'shared') continue;
    const e = extent(pen);
    if (e === undefined) continue;
    shared =
      shared === undefined
        ? e
        : [Math.min(shared[0], e[0]), Math.max(shared[1], e[1])];
  }
  const out: Record<string, [number, number]> = {};
  for (const pen of pens) {
    if (pen.axis.kind === 'fixed') {
      out[pen.id] = [pen.axis.min, pen.axis.max];
    } else if (pen.axis.kind === 'shared') {
      out[pen.id] = shared === undefined ? [0, 1] : pad(shared);
    } else {
      const e = extent(pen);
      out[pen.id] = e === undefined ? [0, 1] : pad(e);
    }
  }
  return out;
}
