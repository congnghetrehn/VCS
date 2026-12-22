// TraceChart — wrapper uPlot 1.6.32 (MIT, leeoniya/uPlot) nạp lười
// theo route scope (P6.2.3 Q1 anh Tiến chốt A: exact-pin, chunk riêng
// ngoài bundle shell). Bool bậc thang xếp làn, analog nhiều trục Y,
// cursor A/B + trigger vẽ overlay, wheel zoom, kéo pan, xuất PNG.
// Chỉ file này import uplot + CSS của nó.

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { panRange, zoomRange, type TimeRange } from './run-core.js';
import { buildTraceData, type TraceSignal } from './trace-data.js';
import { CHART_MARKERS, currentUiTheme } from '../ui/tokens.js';

export interface TraceChartHandle {
  /** PNG data URL của canvas hiện tại (null khi chưa vẽ). */
  toPng(): string | null;
}

export interface TraceChartProps {
  signals: readonly TraceSignal[];
  range: TimeRange;
  height?: number;
  /** Mốc cursor A/B (ms sim) vẽ đường dọc; undefined = không vẽ. */
  cursorA?: number | undefined;
  cursorB?: number | undefined;
  triggerT?: number | undefined;
  ariaLabel: string;
  onCursor?: (t: number, which: 'A' | 'B') => void;
  onRangeChange?: (range: TimeRange) => void;
}

// boundary: uPlot.Axis.Side là ambient const enum (Left=3, Right=1)
// không truy cập được với verbatimModuleSyntax — gán số qua cast tại
// biên thư viện, giá trị lấy từ uPlot.d.ts của bản ghim 1.6.32.
const SIDE_LEFT = 3 as unknown as uPlot.Axis.Side;
const SIDE_RIGHT = 1 as unknown as uPlot.Axis.Side;

function formatAxisTime(ms: number): string {
  const s = ms / 1000;
  return Number.isInteger(s) ? `${String(s)}s` : `${s.toFixed(1)}s`;
}

export const TraceChart = forwardRef<TraceChartHandle, TraceChartProps>(
  function TraceChart(props, ref) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const plotRef = useRef<uPlot | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    const trace = useMemo(
      () => buildTraceData(props.signals, props.range),
      [props.signals, props.range],
    );
    // Cấu trúc (tín hiệu/trục) đổi mới dựng lại plot; dữ liệu/khoảng
    // đổi chỉ setData/setScale để sống mượt với ≥8 tín hiệu.
    const structureKey = useMemo(
      () =>
        props.signals
          .map((s, i) => `${s.id}:${trace.signalAxes[i] ?? ''}:${s.stepped ? 's' : 'a'}:${s.color}`)
          .join('|'),
      [props.signals, trace.signalAxes],
    );

    useImperativeHandle(ref, () => ({
      toPng: () => {
        const plot = plotRef.current;
        if (plot === null) return null;
        return plot.ctx.canvas.toDataURL('image/png');
      },
    }));

    useEffect(() => {
      const host = hostRef.current;
      if (host === null) return undefined;
      const current = propsRef.current;
      const currentTrace = buildTraceData(current.signals, current.range);
      const scales: uPlot.Scales = {
        x: { time: false, range: [current.range.from, current.range.to] },
      };
      for (const axis of currentTrace.axes) {
        scales[axis.id] =
          axis.range !== undefined
            ? { range: [axis.range.min, axis.range.max] }
            : { auto: true };
      }
      const axes: uPlot.Axis[] = [
        {
          scale: 'x',
          values: (_self, ticks) => ticks.map((t) => formatAxisTime(t)),
        },
        ...currentTrace.axes.map((axis, i): uPlot.Axis => ({
          scale: axis.id,
          label: axis.id === 'bool' ? '' : axis.id,
          side: i % 2 === 0 ? SIDE_LEFT : SIDE_RIGHT,
          grid: { show: i === 0 },
          ...(axis.id === 'bool'
            ? { values: (_self: uPlot, ticks: number[]) => ticks.map(() => '') }
            : {}),
        })),
      ];
      const stepped = uPlot.paths.stepped?.({ align: 1 });
      const series: uPlot.Series[] = [
        {},
        ...current.signals.map((signal, i): uPlot.Series => ({
          label: signal.label,
          scale: currentTrace.signalAxes[i] ?? 'analog',
          stroke: signal.color,
          width: 1.5,
          ...(signal.stepped && stepped !== undefined ? { paths: stepped } : {}),
          points: { show: false },
        })),
      ];
      const plot = new uPlot(
        {
          width: Math.max(320, host.clientWidth || 800),
          height: current.height ?? 360,
          scales,
          axes,
          series,
          legend: { show: false },
          cursor: { drag: { x: false, y: false }, points: { show: false } },
          hooks: {
            draw: [
              (self) => {
                const p = propsRef.current;
                const ctx = self.ctx;
                const drawLine = (t: number | undefined, color: string): void => {
                  if (t === undefined) return;
                  const x = self.valToPos(t, 'x', true);
                  if (x < self.bbox.left || x > self.bbox.left + self.bbox.width) return;
                  ctx.save();
                  ctx.strokeStyle = color;
                  ctx.lineWidth = 1;
                  ctx.setLineDash([4, 3]);
                  ctx.beginPath();
                  ctx.moveTo(x, self.bbox.top);
                  ctx.lineTo(x, self.bbox.top + self.bbox.height);
                  ctx.stroke();
                  ctx.restore();
                };
                drawLine(p.triggerT, CHART_MARKERS[currentUiTheme()].trigger);
                drawLine(p.cursorA, CHART_MARKERS[currentUiTheme()].cursorA);
                drawLine(p.cursorB, CHART_MARKERS[currentUiTheme()].cursorB);
              },
            ],
          },
        },
        currentTrace.data as uPlot.AlignedData,
        host,
      );
      plotRef.current = plot;
      const resize = (): void => {
        const width = host.clientWidth;
        if (width > 0) plot.setSize({ width, height: propsRef.current.height ?? 360 });
      };
      const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
      observer?.observe(host);
      return () => {
        observer?.disconnect();
        plot.destroy();
        plotRef.current = null;
      };
      // structureKey là khóa dựng lại duy nhất (dữ liệu qua effect dưới).
    }, [structureKey]);

    useEffect(() => {
      const plot = plotRef.current;
      if (plot === null) return;
      plot.setData(trace.data as uPlot.AlignedData, false);
      plot.setScale('x', { min: props.range.from, max: props.range.to });
      plot.redraw();
    }, [trace, props.range, props.cursorA, props.cursorB, props.triggerT]);

    const timeAtEvent = (e: React.PointerEvent | React.MouseEvent): number | undefined => {
      const plot = plotRef.current;
      const host = hostRef.current;
      if (plot === null || host === null) return undefined;
      const rect = host.getBoundingClientRect();
      return plot.posToVal(e.clientX - rect.left, 'x');
    };

    const dragRef = useRef<{ startX: number; startRange: TimeRange; moved: boolean } | null>(null);

    return (
      <div
        ref={hostRef}
        role="img"
        aria-label={props.ariaLabel}
        data-testid="trace-chart"
        className="w-full overflow-hidden rounded border border-line bg-surface"
        onClick={(e) => {
          if (dragRef.current?.moved === true) return;
          const t = timeAtEvent(e);
          if (t !== undefined) props.onCursor?.(Math.round(t), e.shiftKey ? 'B' : 'A');
        }}
        onWheel={(e) => {
          if (props.onRangeChange === undefined) return;
          const host = hostRef.current;
          if (host === null) return;
          const rect = host.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          props.onRangeChange(zoomRange(props.range, e.deltaY > 0 ? 1.25 : 0.8, ratio));
        }}
        onPointerDown={(e) => {
          dragRef.current = { startX: e.clientX, startRange: props.range, moved: false };
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          const host = hostRef.current;
          if (drag === null || host === null || props.onRangeChange === undefined) return;
          const dx = e.clientX - drag.startX;
          if (Math.abs(dx) < 4) return;
          drag.moved = true;
          const span = drag.startRange.to - drag.startRange.from;
          const deltaMs = -(dx / Math.max(1, host.clientWidth)) * span;
          props.onRangeChange(panRange(drag.startRange, deltaMs));
        }}
        onPointerUp={() => {
          // Giữ moved tới click kế tiếp để không đặt cursor sau pan.
          setTimeout(() => { dragRef.current = null; }, 0);
        }}
      />
    );
  },
);
