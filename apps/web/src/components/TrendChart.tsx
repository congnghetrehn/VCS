// Biểu đồ trend SVG tự vẽ — @vcs/web (P6.4.4, không thêm dependency
// chart): pen line/step, limit lines kèm nhãn chữ, con trỏ dọc.
// Màu pen từ token HMI; trạng thái không chỉ dựa màu (nhãn + legend).
import {
  computeTrendRanges,
  tokenColorVar,
  type HmiTrendPen,
  type TrendPoint,
} from '@vcs/hmi';
import { trendPath, trendX, trendY, type TrendPlot } from '../views/trend-core.js';

export interface TrendChartProps {
  pens: readonly HmiTrendPen[];
  pointsByPenId: Readonly<Record<string, readonly TrendPoint[]>>;
  fromMs: number;
  toMs: number;
  cursorMs: number | null;
  onCursor?: (ms: number | null) => void;
  height?: number;
  testId?: string;
}

const WIDTH = 960;
const MARGIN = { left: 56, right: 16, top: 14, bottom: 30 };

export function TrendChart(props: TrendChartProps) {
  const height = props.height ?? 380;
  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const plot: TrendPlot = { width: plotW, height: plotH, fromMs: props.fromMs, toMs: props.toMs };
  const ranges = computeTrendRanges(props.pens, props.pointsByPenId);
  const gridFracs = [0, 0.25, 0.5, 0.75, 1];

  const handlePointer = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (props.onCursor === undefined) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * WIDTH - MARGIN.left;
    const frac = Math.min(1, Math.max(0, x / plotW));
    props.onCursor(Math.round(props.fromMs + frac * (props.toMs - props.fromMs)));
  };

  return (
    <svg
      viewBox={`0 0 ${String(WIDTH)} ${String(height)}`}
      className="w-full rounded border border-line bg-surface"
      role="img"
      aria-label={props.pens.map((pen) => pen.label).join(', ')}
      data-testid={props.testId ?? 'trend-chart'}
      onPointerMove={handlePointer}
      onPointerLeave={() => props.onCursor?.(null)}
    >
      <g transform={`translate(${String(MARGIN.left)} ${String(MARGIN.top)})`}>
        {gridFracs.map((frac) => (
          <g key={frac}>
            <line
              x1={0} x2={plotW}
              y1={plotH * (1 - frac)} y2={plotH * (1 - frac)}
              stroke="var(--vcs-border)" strokeWidth={1}
            />
            <line
              x1={plotW * frac} x2={plotW * frac}
              y1={0} y2={plotH}
              stroke="var(--vcs-border)" strokeWidth={1} opacity={0.5}
            />
            <text
              x={plotW * frac} y={plotH + 18} fontSize={11} textAnchor="middle"
              fill="var(--color-muted)"
            >
              {`${String(Math.round((props.fromMs + frac * (props.toMs - props.fromMs)) / 1000))}s`}
            </text>
          </g>
        ))}
        {props.pens.map((pen) => {
          const range = ranges[pen.id] ?? [0, 1];
          return (
            <g key={pen.id}>
              {(pen.limitLines ?? []).map((line, i) => (
                <g key={`${pen.id}-limit-${String(i)}`}>
                  <line
                    x1={0} x2={plotW}
                    y1={trendY(plot, range, line.at)} y2={trendY(plot, range, line.at)}
                    stroke={tokenColorVar(line.color)} strokeWidth={1.5} strokeDasharray="6 4"
                  />
                  <text
                    x={plotW - 4} y={trendY(plot, range, line.at) - 4}
                    fontSize={11} textAnchor="end" fill={tokenColorVar(line.color)}
                  >
                    {line.label ?? String(line.at)}
                  </text>
                </g>
              ))}
              <path
                d={trendPath(plot, range, props.pointsByPenId[pen.id] ?? [], pen.style)}
                fill="none"
                stroke={tokenColorVar(pen.color)}
                strokeWidth={2}
                data-testid={`trend-pen-${pen.id}`}
              />
              <text x={-8} y={12} fontSize={11} textAnchor="end" fill="var(--color-muted)">
                {range[1].toFixed(1)}
              </text>
              <text x={-8} y={plotH} fontSize={11} textAnchor="end" fill="var(--color-muted)">
                {range[0].toFixed(1)}
              </text>
            </g>
          );
        })}
        {props.cursorMs !== null && props.cursorMs >= props.fromMs && props.cursorMs <= props.toMs && (
          <line
            x1={trendX(plot, props.cursorMs)} x2={trendX(plot, props.cursorMs)}
            y1={0} y2={plotH}
            stroke="var(--color-accent)" strokeWidth={1.5}
            data-testid="trend-cursor"
          />
        )}
      </g>
    </svg>
  );
}
