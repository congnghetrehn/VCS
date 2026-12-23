// Lõi hình học trend thuần — @vcs/web (P6.4.4): đường SVG line/step,
// ánh xạ tọa độ, giá trị con trỏ step-fill. Test tính tay riêng.
import { stepValueAt, type HmiTrendPen, type TrendPoint } from '@vcs/hmi';

export interface TrendPlot {
  width: number;
  height: number;
  fromMs: number;
  toMs: number;
}

export function trendX(plot: TrendPlot, t: number): number {
  if (plot.toMs <= plot.fromMs) return 0;
  return ((t - plot.fromMs) / (plot.toMs - plot.fromMs)) * plot.width;
}

export function trendY(plot: TrendPlot, range: [number, number], v: number): number {
  const [min, max] = range;
  if (max <= min) return plot.height / 2;
  const frac = Math.min(1, Math.max(0, (v - min) / (max - min)));
  return plot.height - frac * plot.height;
}

/**
 * Path SVG cho một pen: line nối thẳng; step giữ giá trị tới mốc kế
 * (bool/bậc thang). Điểm ngoài cửa sổ bị kẹp mép; điểm neo trước
 * fromMs vẽ từ mép trái. Rỗng → ''.
 */
export function trendPath(
  plot: TrendPlot,
  range: [number, number],
  points: readonly TrendPoint[],
  style: 'line' | 'step',
): string {
  if (points.length === 0) return '';
  const parts: string[] = [];
  let prev: TrendPoint | undefined;
  for (const p of points) {
    const x = Math.min(plot.width, Math.max(0, trendX(plot, p.t)));
    const y = trendY(plot, range, p.v);
    if (prev === undefined) {
      parts.push(`M ${x.toFixed(1)} ${y.toFixed(1)}`);
    } else if (style === 'step') {
      const prevY = trendY(plot, range, prev.v);
      parts.push(`L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`);
    } else {
      parts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    prev = p;
  }
  if (style === 'step' && prev !== undefined && prev.t < plot.toMs) {
    parts.push(`L ${plot.width.toFixed(1)} ${trendY(plot, range, prev.v).toFixed(1)}`);
  }
  return parts.join(' ');
}

/** Giá trị từng pen tại con trỏ (step-fill; expr pen không có series). */
export function cursorValues(
  pens: readonly HmiTrendPen[],
  pointsByPenId: Readonly<Record<string, readonly TrendPoint[]>>,
  cursorMs: number,
): Array<{ penId: string; value: number | undefined }> {
  return pens.map((pen) => ({
    penId: pen.id,
    value: stepValueAt(pointsByPenId[pen.id] ?? [], cursorMs),
  }));
}

/** Cửa sổ live: kết thúc ở maxSimMs, lùi windowMs, không âm. */
export function liveWindow(
  maxSimMs: number | null,
  windowMs: number,
): { fromMs: number; toMs: number } {
  const toMs = Math.max(0, maxSimMs ?? 0);
  return { fromMs: Math.max(0, toMs - windowMs), toMs };
}
