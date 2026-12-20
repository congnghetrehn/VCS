// Trace artifact của recording — @vcs/schemas (M6 §8.3, P6.2.5 Q2).
// Recording mới: trace ghi kèm lúc ghi (provenance 'recorded').
// Recording cũ: derive bằng replay một lần (provenance 'derived-replay',
// status matched|best-effort|mismatch + hash kỳ vọng/thực tế — không
// khẳng định trùng khi controller ngoài). Định dạng JSON-lines gzip ở
// ArtifactStore, run_traces kind 'trace' | 'derived-trace' trỏ tới.
// Chỉ tag I/Q số/bool được capture thật; chuỗi/M-DB/observable KHÔNG
// bịa — độ phủ ghi ở coverage để UI/scrub nói rõ phần thiếu.

import { z } from 'zod';
import { RecordingFormatError } from './recording.js';

export const traceProvenanceSchema = z.enum(['recorded', 'derived-replay']);
export type TraceProvenance = z.infer<typeof traceProvenanceSchema>;

export const traceStatusSchema = z.enum(['matched', 'best-effort', 'mismatch']);
export type TraceStatus = z.infer<typeof traceStatusSchema>;

export const recordingTraceTagSchema = z.strictObject({
  name: z.string().min(1),
  kind: z.enum(['bool', 'number']),
});
export type RecordingTraceTag = z.infer<typeof recordingTraceTagSchema>;

export const recordingTraceCoverageSchema = z.strictObject({
  capturedTags: z.number().int().min(0),
  skippedStringTags: z.array(z.string()),
  skippedMdbTags: z.array(z.string()),
  droppedTotal: z.number().int().min(0),
});
export type RecordingTraceCoverage = z.infer<typeof recordingTraceCoverageSchema>;

export const recordingTraceHeaderSchema = z.strictObject({
  schema: z.literal('vcs-recording-trace'),
  version: z.literal(1),
  recordingId: z.string().min(1),
  provenance: traceProvenanceSchema,
  deterministic: z.boolean(),
  /** Chỉ derived-replay: hash footer kỳ vọng + hash replay thực tế. */
  expectedHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  actualHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  status: traceStatusSchema.optional(),
  stepMs: z.number().int().min(1),
  startSimTimeMs: z.number().int().min(0),
  totalSteps: z.number().int().min(0),
  tags: z.array(recordingTraceTagSchema),
  coverage: recordingTraceCoverageSchema,
  createdAt: z.string().optional(),
});
export type RecordingTraceHeader = z.infer<typeof recordingTraceHeaderSchema>;

export const recordingTracePointSchema = z.strictObject({
  tag: z.string().min(1),
  /** Bước đã chạy kể từ bắt đầu ghi (trục offset của journal). */
  offset: z.number().int().min(0),
  simTimeMs: z.number().int().min(0),
  value: z.union([z.boolean(), z.number()]),
});
export type RecordingTracePoint = z.infer<typeof recordingTracePointSchema>;

export const recordingTraceFooterSchema = z.strictObject({
  schema: z.literal('vcs-recording-trace-footer'),
  version: z.literal(1),
  pointCount: z.number().int().min(0),
  droppedTotal: z.number().int().min(0),
});
export type RecordingTraceFooter = z.infer<typeof recordingTraceFooterSchema>;

export interface RecordingTraceFile {
  header: RecordingTraceHeader;
  points: RecordingTracePoint[];
  footer: RecordingTraceFooter;
}

/** Metadata trace trả API (không kèm điểm). */
export const recordingTraceMetaSchema = z.strictObject({
  artifactId: z.string().optional(),
  provenance: traceProvenanceSchema,
  deterministic: z.boolean(),
  expectedHash: z.string().optional(),
  actualHash: z.string().optional(),
  status: traceStatusSchema.optional(),
  stepMs: z.number().int(),
  startSimTimeMs: z.number().int(),
  totalSteps: z.number().int(),
  pointCount: z.number().int(),
  tags: z.array(recordingTraceTagSchema),
  coverage: recordingTraceCoverageSchema,
  createdAt: z.string().optional(),
});
export type RecordingTraceMeta = z.infer<typeof recordingTraceMetaSchema>;

export function traceMetaOf(
  file: RecordingTraceFile,
  artifactId?: string,
): RecordingTraceMeta {
  const h = file.header;
  return {
    ...(artifactId !== undefined ? { artifactId } : {}),
    provenance: h.provenance,
    deterministic: h.deterministic,
    ...(h.expectedHash !== undefined ? { expectedHash: h.expectedHash } : {}),
    ...(h.actualHash !== undefined ? { actualHash: h.actualHash } : {}),
    ...(h.status !== undefined ? { status: h.status } : {}),
    stepMs: h.stepMs,
    startSimTimeMs: h.startSimTimeMs,
    totalSteps: h.totalSteps,
    pointCount: file.footer.pointCount,
    tags: h.tags,
    coverage: h.coverage,
    ...(h.createdAt !== undefined ? { createdAt: h.createdAt } : {}),
  };
}

export function serializeRecordingTrace(file: RecordingTraceFile): string {
  const lines = [
    JSON.stringify({ type: 'trace-header', header: file.header }),
    ...file.points.map((point) => JSON.stringify({ type: 'point', point })),
    JSON.stringify({ type: 'trace-footer', footer: file.footer }),
  ];
  return `${lines.join('\n')}\n`;
}

function parseLine(text: string, lineNo: number): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new RecordingFormatError(`trace dòng ${String(lineNo)} không phải JSON hợp lệ`);
  }
}

/** Parse + validate trace JSON-lines; sai bất kỳ đâu → REC-E003, không trả một phần. */
export function parseRecordingTrace(text: string): RecordingTraceFile {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    throw new RecordingFormatError('trace phải có ít nhất header và footer (file rỗng/bị cắt)');
  }
  const first = parseLine(lines[0] as string, 1) as { type?: unknown; header?: unknown };
  if (first.type !== 'trace-header') {
    throw new RecordingFormatError('dòng 1 phải là trace-header');
  }
  const header = recordingTraceHeaderSchema.safeParse(first.header);
  if (!header.success) {
    throw new RecordingFormatError(
      `trace header sai schema: ${header.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const last = parseLine(lines[lines.length - 1] as string, lines.length) as {
    type?: unknown;
    footer?: unknown;
  };
  if (last.type !== 'trace-footer') {
    throw new RecordingFormatError(`dòng cuối (${String(lines.length)}) phải là trace-footer`);
  }
  const footer = recordingTraceFooterSchema.safeParse(last.footer);
  if (!footer.success) {
    throw new RecordingFormatError(
      `trace footer sai schema: ${footer.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const known = new Set(header.data.tags.map((t) => t.name));
  const points: RecordingTracePoint[] = [];
  let prevOffset = 0;
  for (let i = 1; i < lines.length - 1; i++) {
    const row = parseLine(lines[i] as string, i + 1) as { type?: unknown; point?: unknown };
    if (row.type !== 'point') {
      throw new RecordingFormatError(`trace dòng ${String(i + 1)} phải là điểm trace`);
    }
    const point = recordingTracePointSchema.safeParse(row.point);
    if (!point.success) {
      throw new RecordingFormatError(
        `điểm trace dòng ${String(i + 1)} sai schema: ${point.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
      );
    }
    if (!known.has(point.data.tag)) {
      throw new RecordingFormatError(
        `điểm trace dòng ${String(i + 1)} tag '${point.data.tag}' không khai trong header`,
      );
    }
    if (point.data.offset < prevOffset) {
      throw new RecordingFormatError(
        `điểm trace dòng ${String(i + 1)} offset lùi (${String(point.data.offset)} < ${String(prevOffset)})`,
      );
    }
    if (point.data.offset > header.data.totalSteps) {
      throw new RecordingFormatError(
        `điểm trace dòng ${String(i + 1)} offset ${String(point.data.offset)} vượt totalSteps ${String(header.data.totalSteps)}`,
      );
    }
    prevOffset = point.data.offset;
    points.push(point.data);
  }
  if (footer.data.pointCount !== points.length) {
    throw new RecordingFormatError(
      `trace footer khai pointCount ${String(footer.data.pointCount)} nhưng file có ${String(points.length)} điểm`,
    );
  }
  return { header: header.data, points, footer: footer.data };
}

// --- Truy vấn trạng thái / series (thuần, dùng chung server + test perf) -------

export interface TraceIndex {
  header: RecordingTraceHeader;
  byTag: Map<string, RecordingTracePoint[]>;
  pointCount: number;
}

export function buildTraceIndex(file: RecordingTraceFile): TraceIndex {
  const byTag = new Map<string, RecordingTracePoint[]>();
  for (const t of file.header.tags) byTag.set(t.name, []);
  for (const p of file.points) byTag.get(p.tag)?.push(p);
  return { header: file.header, byTag, pointCount: file.points.length };
}

/** Điểm cuối cùng của tag tại offset ≤ query (binary search). */
export function tracePointAt(
  points: readonly RecordingTracePoint[],
  offset: number,
): RecordingTracePoint | undefined {
  let lo = 0;
  let hi = points.length - 1;
  let found: RecordingTracePoint | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = points[mid] as RecordingTracePoint;
    if (p.offset <= offset) {
      found = p;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export interface TraceStateEntry {
  tag: string;
  kind: 'bool' | 'number';
  value: boolean | number | null;
  /** Offset của điểm nguồn; null khi chưa có điểm nào ≤ offset hỏi. */
  pointOffset: number | null;
  simTimeMs: number | null;
}

/** Bảng giá trị tại offset (scrub). Tag lạ bị bỏ + liệt kê ở unknownTags. */
export function traceStateAt(
  index: TraceIndex,
  offset: number,
  tags?: readonly string[],
): { offset: number; values: TraceStateEntry[]; unknownTags: string[] } {
  const wanted = tags ?? index.header.tags.map((t) => t.name);
  const kindOf = new Map(index.header.tags.map((t) => [t.name, t.kind] as const));
  const values: TraceStateEntry[] = [];
  const unknownTags: string[] = [];
  for (const tag of wanted) {
    const kind = kindOf.get(tag);
    if (kind === undefined) {
      unknownTags.push(tag);
      continue;
    }
    const p = tracePointAt(index.byTag.get(tag) ?? [], offset);
    values.push({
      tag,
      kind,
      value: p?.value ?? null,
      pointOffset: p?.offset ?? null,
      simTimeMs: p?.simTimeMs ?? null,
    });
  }
  return { offset, values, unknownTags };
}

/**
 * Downsample series một tag cho chart: giữ điểm đầu/cuối + min/max từng
 * bucket (analog không mất đỉnh; bool giữ chuyển trạng thái trong bucket
 * qua min/max 0/1). Trả cờ downsampled tường minh.
 */
export function downsampleTracePoints(
  points: readonly RecordingTracePoint[],
  maxPoints: number,
): { points: RecordingTracePoint[]; downsampled: boolean } {
  if (points.length <= maxPoints) return { points: [...points], downsampled: false };
  const buckets = Math.max(1, Math.floor((maxPoints - 2) / 2));
  const out: RecordingTracePoint[] = [points[0] as RecordingTracePoint];
  const per = points.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * per);
    const to = Math.min(points.length, Math.floor((b + 1) * per));
    let minP: RecordingTracePoint | undefined;
    let maxP: RecordingTracePoint | undefined;
    for (let i = from; i < to; i++) {
      const p = points[i] as RecordingTracePoint;
      const v = typeof p.value === 'boolean' ? (p.value ? 1 : 0) : p.value;
      const minV = minP === undefined ? Infinity
        : typeof minP.value === 'boolean' ? (minP.value ? 1 : 0) : minP.value;
      const maxV = maxP === undefined ? -Infinity
        : typeof maxP.value === 'boolean' ? (maxP.value ? 1 : 0) : maxP.value;
      if (v < minV) minP = p;
      if (v > maxV) maxP = p;
    }
    const pair = [minP, maxP].filter((p): p is RecordingTracePoint => p !== undefined);
    pair.sort((a, b2) => a.offset - b2.offset);
    for (const p of pair) {
      if (out[out.length - 1] !== p) out.push(p);
    }
  }
  const last = points[points.length - 1] as RecordingTracePoint;
  if (out[out.length - 1] !== last) out.push(last);
  return { points: out, downsampled: true };
}

/** CSV trace (offset,simTimeMs,tag,value) — xuất scrub, tất định thứ tự điểm. */
export function traceToCsv(file: RecordingTraceFile, tags?: readonly string[]): string {
  const wanted = tags === undefined ? undefined : new Set(tags);
  const rows = ['offset,simTimeMs,tag,value'];
  for (const p of file.points) {
    if (wanted !== undefined && !wanted.has(p.tag)) continue;
    rows.push(`${String(p.offset)},${String(p.simTimeMs)},${p.tag},${String(p.value)}`);
  }
  return `${rows.join('\n')}\n`;
}
