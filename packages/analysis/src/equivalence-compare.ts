// So sánh hai trace equivalence thuần — @vcs/analysis (M6 §9.7,
// P6.3.11 Q2=A): bool ghép cạnh cửa sổ ±timeToleranceMs, analog
// |Δ|≤abs+rel·|ref|, warmup, zero-order hold khi stepMs lệch,
// phân loại identical/time-shift/value-diff/missing, điểm % tag
// đạt + % thời gian khớp. Quét đoạn hằng (segment sweep) theo điểm
// đổi hai phía — không lặp từng điểm lưới × tag (trace 1h×200 tag).

import type {
  Diagnostic,
  EquivalenceAccepted,
  EquivalenceClassification,
  EquivalenceDefinition,
  EquivalenceResult,
  EquivalenceSideInfo,
  EquivalenceTagResult,
  EquivalenceVerdictView,
  RecordingTracePoint,
  RecordingTraceTag,
} from '@vcs/schemas';
import { eqDiag, equivalenceHash, matchesAnyGlob } from './equivalence.js';

export interface EquivalenceTraceSide {
  info: EquivalenceSideInfo;
  tags: readonly RecordingTraceTag[];
  points: readonly RecordingTracePoint[];
}

export interface CompareEquivalenceOptions {
  /** Tag resolve từ dự án (gồm tag thiếu cả hai trace → missing). */
  resolvedTags?: readonly string[];
  ignoredTags?: readonly string[];
}

interface TimedPoint {
  tMs: number;
  value: boolean | number;
}

function pointsByTag(side: EquivalenceTraceSide): Map<string, TimedPoint[]> {
  const map = new Map<string, TimedPoint[]>();
  for (const t of side.tags) map.set(t.name, []);
  for (const p of side.points) {
    const list = map.get(p.tag);
    if (list !== undefined) list.push({ tMs: p.offset * side.info.stepMs, value: p.value });
  }
  for (const list of map.values()) list.sort((a, b) => a.tMs - b.tMs);
  return map;
}

/** Giá trị ZOH tại t (điểm cuối ≤ t); undefined khi chưa có điểm. */
function valueAt(points: readonly TimedPoint[], tMs: number): boolean | number | undefined {
  let lo = 0;
  let hi = points.length - 1;
  let found: TimedPoint | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = points[mid] as TimedPoint;
    if (p.tMs <= tMs) {
      found = p;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found?.value;
}

interface Edge {
  tMs: number;
  to: boolean;
}

function boolEdges(points: readonly TimedPoint[], warmupMs: number): Edge[] {
  const edges: Edge[] = [];
  let prev: boolean | undefined;
  for (const p of points) {
    const v = p.value === true;
    if (prev !== undefined && v !== prev && p.tMs > warmupMs) {
      edges.push({ tMs: p.tMs, to: v });
    }
    prev = v;
  }
  return edges;
}

interface Segment {
  start: number;
  end: number; // exclusive; segment cuối end = durationMs + gridStep
  ref: boolean | number | undefined;
  cand: boolean | number | undefined;
  gridPoints: number;
  firstGridMs: number;
  lastGridMs: number;
}

function segments(
  refPoints: readonly TimedPoint[],
  candPoints: readonly TimedPoint[],
  warmupMs: number,
  durationMs: number,
  gridStepMs: number,
): Segment[] {
  const bounds = new Set<number>([warmupMs]);
  for (const p of [...refPoints, ...candPoints]) {
    if (p.tMs > warmupMs && p.tMs <= durationMs) bounds.add(p.tMs);
  }
  const sorted = [...bounds].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i] as number;
    const end = i + 1 < sorted.length ? (sorted[i + 1] as number) : durationMs + gridStepMs;
    // Điểm lưới t = warmup + k·gridStep, t ≤ durationMs, trong [start,end).
    const kFirst = Math.max(0, Math.ceil((start - warmupMs) / gridStepMs));
    const kLast = Math.min(
      Math.floor((durationMs - warmupMs) / gridStepMs),
      Math.ceil((end - warmupMs) / gridStepMs) - 1,
    );
    const gridPoints = Math.max(0, kLast - kFirst + 1);
    out.push({
      start,
      end,
      ref: valueAt(refPoints, start),
      cand: valueAt(candPoints, start),
      gridPoints,
      firstGridMs: warmupMs + kFirst * gridStepMs,
      lastGridMs: warmupMs + Math.max(kFirst, kLast) * gridStepMs,
    });
  }
  return out;
}

function sameNonFinite(a: number, b: number): boolean {
  return (Number.isNaN(a) && Number.isNaN(b)) || a === b;
}

export function compareEquivalence(
  def: EquivalenceDefinition,
  ref: EquivalenceTraceSide,
  cand: EquivalenceTraceSide,
  opts: CompareEquivalenceOptions = {},
): EquivalenceResult {
  const warnings: Diagnostic[] = [];
  const refByTag = pointsByTag(ref);
  const candByTag = pointsByTag(cand);
  const refKind = new Map(ref.tags.map((t) => [t.name, t.kind] as const));
  const candKind = new Map(cand.tags.map((t) => [t.name, t.kind] as const));

  const union = [...new Set([...refKind.keys(), ...candKind.keys()])];
  const matched = union.filter((t) => matchesAnyGlob(def.compare.tags, t));
  const ignoredTags = [
    ...new Set(opts.ignoredTags ?? matched.filter((t) => matchesAnyGlob(def.compare.ignore, t))),
  ].sort();
  const resolvedTags = [
    ...new Set(
      opts.resolvedTags ??
        matched.filter((t) => !matchesAnyGlob(def.compare.ignore, t)),
    ),
  ].sort();

  // Trace hỏng/sửa tay (stepMs/totalSteps không hợp lệ) không được
  // cho verdict pass giả với NaN: kẹp lưới về giá trị an toàn và
  // ghi lỗi EQ-E006, verdict cuối ép fail (gate P6.3.11).
  const traceShapeValid =
    Number.isInteger(ref.info.stepMs) &&
    ref.info.stepMs > 0 &&
    Number.isInteger(cand.info.stepMs) &&
    cand.info.stepMs > 0 &&
    Number.isInteger(ref.info.totalSteps) &&
    ref.info.totalSteps >= 0 &&
    Number.isInteger(cand.info.totalSteps) &&
    cand.info.totalSteps >= 0;
  if (!traceShapeValid) {
    warnings.push(
      eqDiag(
        'EQ-E006',
        'error',
        `trace stepMs/totalSteps không hợp lệ (reference ${String(ref.info.stepMs)}ms/${String(ref.info.totalSteps)} bước, candidate ${String(cand.info.stepMs)}ms/${String(cand.info.totalSteps)} bước) — verdict fail, không so trên lưới hỏng`,
      ),
    );
  }
  const gridStepMs = traceShapeValid ? Math.min(ref.info.stepMs, cand.info.stepMs) : 1;
  const durationMs = traceShapeValid
    ? Math.max(
        ref.info.totalSteps * ref.info.stepMs,
        cand.info.totalSteps * cand.info.stepMs,
      )
    : 0;
  const warmupMs = def.compare.warmupMs;
  const resampled = ref.info.stepMs !== cand.info.stepMs ? 'zero-order-hold' : null;
  if (resampled !== null) {
    warnings.push(
      eqDiag(
        'EQ-W005',
        'warning',
        `stepMs reference ${String(ref.info.stepMs)}ms ≠ candidate ${String(cand.info.stepMs)}ms — phía thưa zero-order hold lên lưới ${String(gridStepMs)}ms`,
      ),
    );
  }
  if (warmupMs > 0) {
    warnings.push(
      eqDiag('EQ-W005', 'warning', `warmup bỏ ${String(warmupMs)}ms đầu trace trước khi so`),
    );
  }
  const bestEffort =
    !ref.info.deterministic ||
    !cand.info.deterministic ||
    ref.info.status === 'best-effort' ||
    ref.info.status === 'mismatch' ||
    cand.info.status === 'best-effort' ||
    cand.info.status === 'mismatch';
  if (bestEffort) {
    warnings.push(
      eqDiag(
        'EQ-W001',
        'warning',
        `kết quả best-effort: reference ${ref.info.label} (${ref.info.provenance}${ref.info.status !== undefined ? `/${ref.info.status}` : ''}, deterministic=${String(ref.info.deterministic)}), candidate ${cand.info.label} (${cand.info.provenance}${cand.info.status !== undefined ? `/${cand.info.status}` : ''}, deterministic=${String(cand.info.deterministic)}) — so cửa sổ sự kiện, không khẳng định tất định`,
      ),
    );
  }
  if (resolvedTags.length === 0) {
    warnings.push(
      eqDiag('EQ-E004', 'error', 'không có tag nào để so (glob/ignore) — điểm 0, verdict fail'),
    );
  }

  const tol = def.compare.analogTolerance;
  const timeTol = def.compare.timeToleranceMs;
  const tagResults: EquivalenceTagResult[] = [];
  let nanSeen = false;

  for (const tag of resolvedTags) {
    const refTag = def.compare.tagMap[tag] ?? tag;
    const rk = refKind.get(refTag);
    const ck = candKind.get(tag);
    const kind = rk ?? ck ?? 'unknown';
    const refPoints = refByTag.get(refTag) ?? [];
    const candPoints = candByTag.get(tag) ?? [];
    const base: EquivalenceTagResult = {
      tag,
      kind,
      classification: 'missing',
      comparedPoints: 0,
      matchedPoints: 0,
      diffSteps: 0,
      firstDiffMs: null,
      lastDiffMs: null,
      maxAbsError: null,
      maxTimeShiftMs: null,
      refPoints: refPoints.length,
      candPoints: candPoints.length,
    };
    if (rk === undefined || ck === undefined) {
      base.note =
        rk === undefined && ck === undefined
          ? 'thiếu ở cả hai trace (tag chuỗi/M-DB hoặc ngoài coverage)'
          : rk === undefined
            ? `thiếu ở trace reference${refTag !== tag ? ` (tagMap → '${refTag}')` : ''}`
            : 'thiếu ở trace candidate';
      // Điểm lưới vẫn tính vào mẫu số thời gian khớp (không đạt).
      base.comparedPoints =
        durationMs >= warmupMs ? Math.floor((durationMs - warmupMs) / gridStepMs) + 1 : 0;
      base.diffSteps = base.comparedPoints;
      tagResults.push(base);
      continue;
    }
    if (!traceShapeValid || refPoints.length === 0 || candPoints.length === 0) {
      // Tag khai trong trace nhưng không điểm nào (capture bị cắt/
      // trace sửa tay) là thiếu bằng chứng — missing, không identical
      // giả trên hai phía trống (gate P6.3.11).
      base.note = !traceShapeValid
        ? 'trace stepMs/totalSteps không hợp lệ — không so'
        : refPoints.length === 0 && candPoints.length === 0
          ? 'tag không có điểm ở cả hai trace (capture thiếu/bị cắt)'
          : refPoints.length === 0
            ? 'tag không có điểm ở trace reference (capture thiếu/bị cắt)'
            : 'tag không có điểm ở trace candidate (capture thiếu/bị cắt)';
      base.comparedPoints =
        durationMs >= warmupMs ? Math.floor((durationMs - warmupMs) / gridStepMs) + 1 : 0;
      base.diffSteps = base.comparedPoints;
      tagResults.push(base);
      continue;
    }
    if (warmupMs > durationMs) {
      base.note = `warmup ${String(warmupMs)}ms vượt duration ${String(durationMs)}ms — không còn điểm so`;
      tagResults.push(base);
      continue;
    }
    if (rk !== ck) {
      base.classification = 'value-diff';
      base.note = `kind lệch: reference ${rk} ≠ candidate ${ck}`;
      base.firstDiffMs = warmupMs;
      base.lastDiffMs = durationMs;
      base.comparedPoints = Math.floor((durationMs - warmupMs) / gridStepMs) + 1;
      base.diffSteps = base.comparedPoints;
      tagResults.push(base);
      continue;
    }

    const segs = segments(refPoints, candPoints, warmupMs, durationMs, gridStepMs);
    base.comparedPoints = segs.reduce((n, s) => n + s.gridPoints, 0);

    if (kind === 'bool') {
      const refEdges = boolEdges(refPoints, warmupMs);
      const candEdges = boolEdges(candPoints, warmupMs);
      const shiftIntervals: Array<{ from: number; to: number }> = [];
      let maxShift: number | null = null;
      let unmatched = 0;
      let firstUnmatchedMs: number | null = null;
      let i = 0;
      let j = 0;
      while (i < refEdges.length || j < candEdges.length) {
        const r = refEdges[i];
        const c = candEdges[j];
        if (
          r !== undefined &&
          c !== undefined &&
          r.to === c.to &&
          Math.abs(r.tMs - c.tMs) <= timeTol
        ) {
          const shift = Math.abs(r.tMs - c.tMs);
          maxShift = Math.max(maxShift ?? 0, shift);
          if (shift > 0) {
            shiftIntervals.push({ from: Math.min(r.tMs, c.tMs), to: Math.max(r.tMs, c.tMs) });
          }
          i += 1;
          j += 1;
        } else if (c === undefined || (r !== undefined && r.tMs < c.tMs - timeTol)) {
          unmatched += 1;
          firstUnmatchedMs ??= (r as Edge).tMs;
          i += 1;
        } else if (r === undefined || c.tMs < r.tMs - timeTol) {
          unmatched += 1;
          firstUnmatchedMs ??= c.tMs;
          j += 1;
        } else {
          // Cùng cửa sổ nhưng ngược chiều: cả hai cạnh không ghép được.
          unmatched += 2;
          firstUnmatchedMs ??= Math.min(r.tMs, c.tMs);
          i += 1;
          j += 1;
        }
      }
      const initialDiff =
        (valueAt(refPoints, warmupMs) === true) !== (valueAt(candPoints, warmupMs) === true);
      let matchedPoints = 0;
      let firstDiffMs: number | null = initialDiff ? warmupMs : null;
      let lastDiffMs: number | null = null;
      for (const seg of segs) {
        const equal = (seg.ref === true) === (seg.cand === true);
        const inShift = shiftIntervals.some((iv) => seg.start >= iv.from && seg.start < iv.to);
        if (equal || inShift) {
          matchedPoints += seg.gridPoints;
        } else if (seg.gridPoints > 0) {
          firstDiffMs ??= seg.firstGridMs;
          lastDiffMs = seg.lastGridMs;
        }
      }
      base.matchedPoints = matchedPoints;
      base.diffSteps = base.comparedPoints - matchedPoints;
      base.maxTimeShiftMs = maxShift;
      if (initialDiff || unmatched > 0) {
        base.classification = 'value-diff';
        base.firstDiffMs = firstDiffMs ?? firstUnmatchedMs;
        base.lastDiffMs = lastDiffMs ?? base.firstDiffMs;
        base.note = initialDiff
          ? 'trạng thái đầu (sau warmup) lệch nhau'
          : `${String(unmatched)} cạnh ngoài cửa sổ ±${String(timeTol)}ms/thiếu/thừa`;
      } else if ((maxShift ?? 0) > 0) {
        base.classification = 'time-shift';
      } else {
        base.classification = 'identical';
      }
      tagResults.push(base);
      continue;
    }

    // Analog (number).
    let matchedPoints = 0;
    let maxAbsError: number | null = null;
    let firstDiffMs: number | null = null;
    let lastDiffMs: number | null = null;
    let nonFiniteDiff = false;
    for (const seg of segs) {
      const rv = typeof seg.ref === 'number' ? seg.ref : undefined;
      const cv = typeof seg.cand === 'number' ? seg.cand : undefined;
      let ok: boolean;
      if (rv === undefined || cv === undefined) {
        ok = rv === cv;
      } else if (!Number.isFinite(rv) || !Number.isFinite(cv)) {
        nanSeen = true;
        ok = sameNonFinite(rv, cv);
        if (!ok) nonFiniteDiff = true;
      } else {
        const delta = Math.abs(cv - rv);
        maxAbsError = Math.max(maxAbsError ?? 0, delta);
        ok = delta <= tol.abs + tol.rel * Math.abs(rv);
      }
      if (ok) {
        matchedPoints += seg.gridPoints;
      } else if (seg.gridPoints > 0) {
        firstDiffMs ??= seg.firstGridMs;
        lastDiffMs = seg.lastGridMs;
      } else {
        firstDiffMs ??= seg.start;
        lastDiffMs = seg.start;
      }
    }
    base.matchedPoints = matchedPoints;
    base.diffSteps = base.comparedPoints - matchedPoints;
    base.maxAbsError = maxAbsError;
    if (firstDiffMs !== null) {
      base.classification = 'value-diff';
      base.firstDiffMs = firstDiffMs;
      base.lastDiffMs = lastDiffMs;
      if (nonFiniteDiff) base.note = 'NaN/infinite khác giá trị giữa hai phía';
    } else {
      base.classification = 'identical';
    }
    tagResults.push(base);
  }

  if (nanSeen) {
    warnings.push(
      eqDiag('EQ-W003', 'warning', 'trace chứa giá trị NaN/infinite — xem tag value-diff/note'),
    );
  }
  const counts: Record<EquivalenceClassification, number> = {
    identical: 0,
    'time-shift': 0,
    'value-diff': 0,
    missing: 0,
  };
  for (const t of tagResults) counts[t.classification] += 1;
  if (counts.missing > 0) {
    warnings.push(
      eqDiag(
        'EQ-W002',
        'warning',
        `${String(counts.missing)} tag missing (thiếu một phía/coverage) — không tính đạt`,
      ),
    );
  }
  const totalCompared = tagResults.reduce((n, t) => n + t.comparedPoints, 0);
  const totalMatched = tagResults.reduce((n, t) => n + t.matchedPoints, 0);
  const scorePercent =
    tagResults.length === 0
      ? 0
      : ((counts.identical + counts['time-shift']) / tagResults.length) * 100;
  const timeMatchPercent = totalCompared === 0 ? 0 : (totalMatched / totalCompared) * 100;
  const verdict: 'pass' | 'fail' =
    traceShapeValid &&
    counts.identical + counts['time-shift'] > 0 &&
    scorePercent >= def.acceptance.minScorePercent &&
    counts['value-diff'] === 0
      ? 'pass'
      : 'fail';
  const firstDiffMs = tagResults.reduce<number | null>(
    (min, t) =>
      t.firstDiffMs === null ? min : min === null ? t.firstDiffMs : Math.min(min, t.firstDiffMs),
    null,
  );
  const warmupDroppedPoints =
    warmupMs === 0 ? 0 : Math.ceil(warmupMs / gridStepMs) * resolvedTags.length;

  return {
    schema: 'vcs-equivalence-result',
    version: 1,
    definitionId: def.id,
    definitionHash: equivalenceHash(def),
    mode: def.inputs.mode,
    reference: ref.info,
    candidate: cand.info,
    compare: {
      tags: [...def.compare.tags],
      ignoredTags,
      analogTolerance: { ...tol },
      timeToleranceMs: timeTol,
      warmupMs,
      warmupDroppedPoints,
      resampled,
      durationMs,
    },
    tags: tagResults,
    counts,
    scorePercent,
    timeMatchPercent,
    minScorePercent: def.acceptance.minScorePercent,
    verdict,
    firstDiffMs,
    bestEffort,
    warnings,
  };
}

/**
 * Verdict hiệu lực sau chấp nhận: pass khi điểm ≥ ngưỡng và mọi
 * value-diff được chấp nhận phủ hết [firstDiffMs,lastDiffMs]
 * (chấp nhận không khoảng = phủ toàn tag). Số gốc không đổi.
 */
export function equivalenceVerdictView(
  result: EquivalenceResult,
  accepted: readonly EquivalenceAccepted[],
): EquivalenceVerdictView {
  const unaccepted: string[] = [];
  const acceptedTags: string[] = [];
  for (const tag of result.tags) {
    if (tag.classification !== 'value-diff') continue;
    const covered = accepted.some(
      (a) =>
        a.tag === tag.tag &&
        a.role === 'engineer' &&
        a.reason.trim() !== '' &&
        (a.fromMs === undefined || (tag.firstDiffMs !== null && a.fromMs <= tag.firstDiffMs)) &&
        (a.toMs === undefined || (tag.lastDiffMs !== null && a.toMs >= tag.lastDiffMs)),
    );
    if (covered) acceptedTags.push(tag.tag);
    else unaccepted.push(tag.tag);
  }
  return {
    verdict:
      result.tags.some(
        (t) => t.classification === 'identical' || t.classification === 'time-shift',
      ) &&
      result.scorePercent >= result.minScorePercent &&
      unaccepted.length === 0
        ? 'pass'
        : 'fail',
    scorePercent: result.scorePercent,
    minScorePercent: result.minScorePercent,
    unacceptedValueDiffTags: unaccepted,
    acceptedTags,
  };
}

/** Series một tag cho biểu đồ đồng bộ (stride downsample giữ đầu/cuối). */
export function equivalenceTagSeries(
  def: EquivalenceDefinition,
  ref: EquivalenceTraceSide,
  cand: EquivalenceTraceSide,
  tag: string,
  maxPoints = 2000,
): {
  kind: 'bool' | 'number' | 'unknown';
  reference: Array<{ tMs: number; value: boolean | number }>;
  candidate: Array<{ tMs: number; value: boolean | number }>;
  toleranceBand: Array<{ tMs: number; low: number; high: number }>;
  downsampled: boolean;
} {
  const refTag = def.compare.tagMap[tag] ?? tag;
  const kind =
    ref.tags.find((t) => t.name === refTag)?.kind ??
    cand.tags.find((t) => t.name === tag)?.kind ??
    'unknown';
  const pick = (
    side: EquivalenceTraceSide,
    name: string,
  ): Array<{ tMs: number; value: boolean | number }> =>
    side.points
      .filter((p) => p.tag === name)
      .map((p) => ({ tMs: p.offset * side.info.stepMs, value: p.value }))
      .sort((a, b) => a.tMs - b.tMs);
  const down = (
    points: Array<{ tMs: number; value: boolean | number }>,
  ): { points: Array<{ tMs: number; value: boolean | number }>; downsampled: boolean } => {
    if (points.length <= maxPoints) return { points, downsampled: false };
    const stride = Math.ceil(points.length / maxPoints);
    const out = points.filter((_, i) => i % stride === 0);
    const last = points[points.length - 1] as { tMs: number; value: boolean | number };
    if (out[out.length - 1] !== last) out.push(last);
    return { points: out, downsampled: true };
  };
  const r = down(pick(ref, refTag));
  const c = down(pick(cand, tag));
  const tol = def.compare.analogTolerance;
  const toleranceBand =
    kind === 'number'
      ? r.points
          .filter((p): p is { tMs: number; value: number } => typeof p.value === 'number')
          .map((p) => {
            const band = tol.abs + tol.rel * Math.abs(p.value);
            return { tMs: p.tMs, low: p.value - band, high: p.value + band };
          })
      : [];
  return {
    kind,
    reference: r.points,
    candidate: c.points,
    toleranceBand,
    downsampled: r.downsampled || c.downsampled,
  };
}
