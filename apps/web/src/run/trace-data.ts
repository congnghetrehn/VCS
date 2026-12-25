// Dữ liệu biểu đồ scope thuần — @vcs/web (P6.2.3): biến NamedSeries +
// trục thành mảng căn trục cho uPlot (bool xếp làn), tách khỏi
// TraceChart để test không nạp uPlot/DOM.

import {
  alignSeries,
  axisOf,
  boolLaneRange,
  boolLaneValue,
  decimateMinMax,
  type NamedSeries,
  type TimeRange,
} from './run-core.js';
import { CHART_COLORS, chartColor } from '../ui/tokens.js';

export interface TraceSignal extends NamedSeries {
  label: string;
  color: string;
  axis?: string;
}

export interface TraceAxis {
  id: string;
  /** Khoảng cố định (trục bool); vắng mặt = tự co theo dữ liệu. */
  range?: { min: number; max: number };
}

export interface TraceData {
  /** [xs, ...ys] đúng định dạng uPlot AlignedData. */
  data: Array<Array<number | null>>;
  axes: TraceAxis[];
  /** Trục của từng tín hiệu, song song series đầu vào. */
  signalAxes: string[];
}

/** Trần điểm vẽ mỗi tín hiệu (min-max giữ cực trị, không nuốt xung). */
export const TRACE_MAX_POINTS = 4000;

export function buildTraceData(
  signals: readonly TraceSignal[],
  range: TimeRange,
  maxPoints: number = TRACE_MAX_POINTS,
): TraceData {
  const decimated = signals.map((s) => ({
    ...s,
    points: decimateMinMax(s.points, maxPoints),
  }));
  const { xs, ys } = alignSeries(decimated, range.from, range.to);
  const signalAxes = signals.map((s) => axisOf(s));
  let boolLane = 0;
  const data: Array<Array<number | null>> = [xs];
  signals.forEach((signal, i) => {
    const col = ys[i] ?? [];
    if (signalAxes[i] === 'bool') {
      const lane = boolLane;
      boolLane += 1;
      data.push(col.map((v) => (v === null ? null : boolLaneValue(v, lane))));
    } else {
      data.push(col);
    }
  });
  const axes: TraceAxis[] = [];
  for (const axisId of signalAxes) {
    if (axes.some((a) => a.id === axisId)) continue;
    axes.push(
      axisId === 'bool'
        ? { id: axisId, range: boolLaneRange(boolLane) }
        : { id: axisId },
    );
  }
  if (axes.length === 0) axes.push({ id: 'analog' });
  return { data, axes, signalAxes };
}

/** Màu tín hiệu mặc định theo theme (token P6.7.0, kèm nhãn). */
export const TRACE_COLORS = CHART_COLORS.light;

export function traceColor(index: number, override?: string): string {
  return override ?? chartColor(index);
}
