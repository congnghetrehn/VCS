// Biểu đồ bằng chứng (M3 §10.4, P3.4).
// SVG vẽ bằng code (không thư viện ngoài): bool → bậc thang, analog →
// đường, string → bậc thang + nhãn. Tối đa 8 tín hiệu/biểu đồ, xếp chồng
// theo hàng; trục thời gian tương đối. Quá nhiều điểm → giảm mẫu (giữ mọi
// thay đổi bool; analog chỉ giảm mẫu theo 100 ms).

import type { TraceEvent } from '../exec/trace.js';
import type { ExpectationResult, TestResult } from '../exec/types.js';
import type { TagValue } from '@vcs/schemas';

export interface ChartMarker {
  atMs: number;
  label: string;
  kind: 'armed' | 'deadline' | 'resolved' | 'failed';
}

export interface ChartRegion {
  fromMs: number;
  toMs: number;
  label: string;
  kind: 'never';
}

export interface EvidenceChartOptions {
  refs: string[];
  events: readonly TraceEvent[];
  window: [number, number];
  markers?: ChartMarker[];
  regions?: ChartRegion[];
}

/** Giá trị của ref tại thời điểm t (sự kiện cuối cùng ≤ t; không có → undefined). */
export function valueAt(
  events: readonly TraceEvent[],
  ref: string,
  t: number,
): TagValue | undefined {
  let value: TagValue | undefined;
  for (const e of events) {
    if (e.ref !== ref || e.t > t) continue;
    value = e.value;
  }
  return value;
}

const ROW_H = 54;
const LABEL_W = 120;
const PLOT_W = 580;
const TOP_PAD = 20;
const BOTTOM_PAD = 22;
const MARKER_COLORS: Record<ChartMarker['kind'], string> = {
  armed: '#1a7f37',
  deadline: '#9a6700',
  resolved: '#1a7f37',
  failed: '#cf222e',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/** Giảm mẫu analog: giữ điểm cách nhau ≥ 100 ms (luôn giữ đầu + cuối). */
function downsample(points: { t: number; value: number }[]): { t: number; value: number }[] {
  if (points.length <= 2) return points;
  const out: { t: number; value: number }[] = [points[0] as { t: number; value: number }];
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i] as { t: number; value: number };
    const last = out[out.length - 1] as { t: number; value: number };
    if (p.t - last.t >= 100) out.push(p);
  }
  out.push(points[points.length - 1] as { t: number; value: number });
  return out;
}

export function evidenceChart(opts: EvidenceChartOptions): string {
  const refs = opts.refs.slice(0, 8);
  const [fromMs, toMs] = opts.window;
  const span = Math.max(1, toMs - fromMs);
  const x = (t: number): number => LABEL_W + ((t - fromMs) / span) * PLOT_W;
  const height = TOP_PAD + refs.length * ROW_H + BOTTOM_PAD;
  const width = LABEL_W + PLOT_W + 10;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="Biểu đồ bằng chứng">`,
  );
  parts.push(`<title>Biểu đồ bằng chứng (${String(fromMs)}–${String(toMs)} ms)</title>`);

  // Vùng (vd never vi phạm).
  for (const region of opts.regions ?? []) {
    const rx = x(Math.max(fromMs, region.fromMs));
    const rw = x(Math.min(toMs, region.toMs)) - rx;
    if (rw <= 0) continue;
    parts.push(
      `<rect x="${num(rx)}" y="${String(TOP_PAD)}" width="${num(rw)}" height="${String(refs.length * ROW_H)}" fill="#cf222e" fill-opacity="0.12"><title>${escapeXml(region.label)}</title></rect>`,
    );
  }

  // Lưới + nhãn trục thời gian (4 mốc).
  for (let i = 0; i <= 3; i += 1) {
    const t = fromMs + (span * i) / 3;
    const gx = x(t);
    parts.push(
      `<line x1="${num(gx)}" y1="${String(TOP_PAD)}" x2="${num(gx)}" y2="${String(TOP_PAD + refs.length * ROW_H)}" stroke="#d0d7de" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${num(gx)}" y="${String(TOP_PAD + refs.length * ROW_H + 16)}" font-size="10" text-anchor="middle" fill="#57606a">${escapeXml(`${String(Math.round(t))} ms`)}</text>`,
    );
  }

  // Từng hàng tín hiệu.
  refs.forEach((ref, row) => {
    const yTop = TOP_PAD + row * ROW_H;
    const yMid = yTop + ROW_H / 2;
    const yBottom = yTop + ROW_H - 8;
    parts.push(
      `<text x="8" y="${num(yMid + 4)}" font-size="11" fill="#24292f">${escapeXml(ref)}</text>`,
    );
    parts.push(
      `<line x1="${String(LABEL_W)}" y1="${String(yBottom + 4)}" x2="${String(LABEL_W + PLOT_W)}" y2="${String(yBottom + 4)}" stroke="#d0d7de" stroke-width="1"/>`,
    );
    const evs = opts.events.filter((e) => e.ref === ref && e.t >= fromMs && e.t <= toMs);
    const before = valueAt(opts.events, ref, fromMs);
    const firstValue = evs.length > 0 ? (evs[0]?.value as TagValue) : before;
    if (firstValue === undefined) {
      parts.push(
        `<text x="${String(LABEL_W + 8)}" y="${num(yMid + 4)}" font-size="11" fill="#57606a">không có dữ liệu trong cửa sổ</text>`,
      );
      return;
    }
    if (typeof firstValue === 'boolean') {
      // Bậc thang: bắt đầu từ giá trị trước cửa sổ (nếu có).
      let path = '';
      let cur: boolean = typeof before === 'boolean' ? before : firstValue;
      let curT = fromMs;
      const step = (t: number, v: boolean): void => {
        const y = v ? yTop + 8 : yBottom;
        if (path === '') {
          path = `M ${num(x(curT))} ${num(y)}`;
        } else {
          path += ` H ${num(x(t))} V ${num(y)}`;
        }
        cur = v;
        curT = t;
      };
      step(fromMs, cur);
      for (const e of evs) {
        if (typeof e.value === 'boolean') step(e.t, e.value);
      }
      path += ` H ${num(x(toMs))}`;
      parts.push(`<path d="${path}" fill="none" stroke="#0969da" stroke-width="2"/>`);
      const lastV = evs.length > 0 ? (evs[evs.length - 1]?.value as boolean) : cur;
      parts.push(
        `<text x="${String(LABEL_W + PLOT_W - 4)}" y="${num(yTop + 12)}" font-size="10" text-anchor="end" fill="#57606a">${lastV ? 'true' : 'false'}</text>`,
      );
    } else if (typeof firstValue === 'number') {
      const raw: { t: number; value: number }[] = [];
      if (typeof before === 'number') raw.push({ t: fromMs, value: before });
      for (const e of evs) {
        if (typeof e.value === 'number') raw.push({ t: e.t, value: e.value });
      }
      if (raw.length === 0) return;
      const points = downsample(raw);
      const values = points.map((p) => p.value);
      let min = Math.min(...values);
      let max = Math.max(...values);
      if (min === max) {
        min -= 1;
        max += 1;
      }
      const y = (v: number): number => yBottom - ((v - min) / (max - min)) * (yBottom - yTop - 8);
      const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${num(x(p.t))} ${num(y(p.value))}`).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="#0969da" stroke-width="2"/>`);
      parts.push(
        `<text x="${String(LABEL_W + PLOT_W - 4)}" y="${num(yTop + 12)}" font-size="10" text-anchor="end" fill="#57606a">${escapeXml(`${String(max)} / ${String(min)}`)}</text>`,
      );
    } else {
      // String: bậc thang + nhãn giá trị tại mỗi lần đổi.
      let cur = firstValue;
      let curT = fromMs;
      if (typeof before === 'string') {
        cur = before;
      } else if (evs.length > 0) {
        curT = evs[0]?.t ?? fromMs;
      }
      parts.push(
        `<text x="${num(x(curT) + 4)}" y="${num(yMid + 4)}" font-size="11" fill="#24292f">${escapeXml(cur)}</text>`,
      );
      for (const e of evs) {
        if (typeof e.value === 'string' && e.value !== cur) {
          cur = e.value;
          parts.push(
            `<line x1="${num(x(e.t))}" y1="${String(yTop + 4)}" x2="${num(x(e.t))}" y2="${String(yBottom)}" stroke="#0969da" stroke-width="2"/>`,
          );
          parts.push(
            `<text x="${num(x(e.t) + 4)}" y="${num(yMid + 4)}" font-size="11" fill="#24292f">${escapeXml(cur)}</text>`,
          );
        }
      }
    }
  });

  // Marker (đường đứng + nhãn).
  for (const m of opts.markers ?? []) {
    if (m.atMs < fromMs || m.atMs > toMs) continue;
    const mx = x(m.atMs);
    const color = MARKER_COLORS[m.kind];
    parts.push(
      `<line x1="${num(mx)}" y1="${String(TOP_PAD)}" x2="${num(mx)}" y2="${String(TOP_PAD + refs.length * ROW_H)}" stroke="${color}" stroke-width="1.5" stroke-dasharray="4 3"><title>${escapeXml(m.label)}</title></line>`,
    );
    parts.push(
      `<text x="${num(mx + 3)}" y="${String(TOP_PAD + 10)}" font-size="10" fill="${color}">${escapeXml(m.label)}</text>`,
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * SVG bằng chứng cho MỘT kỳ vọng (P3.8): refs = các ref đã quan sát của
 * kỳ vọng (tối đa 8), cửa sổ = exp.window ± 1000 ms, marker armed /
 * deadline / resolved-or-failed, vùng `never` vi phạm. Y hệt logic
 * `reportExpectationChart` ở html.ts (P3.4) — html.ts dùng lại hàm này để
 * HTML báo cáo không đổi từng byte. Không có ref quan sát → chuỗi rỗng.
 */
export function expectationChartSvg(test: TestResult, exp: ExpectationResult): string {
  const refs = [...new Set(exp.observed.map((o) => o.ref))].slice(0, 8);
  if (refs.length === 0) return '';
  const [wFrom, wTo] = exp.window;
  const fromMs = Math.max(0, wFrom - 1000);
  const decisionMs = exp.resolvedAtMs ?? exp.deadlineMs ?? exp.armedAtMs;
  const toMs = wTo + 1000;
  const markers: ChartMarker[] = [
    { atMs: exp.armedAtMs, label: 'armed', kind: 'armed' },
  ];
  if (exp.deadlineMs !== undefined) {
    markers.push({ atMs: exp.deadlineMs, label: 'deadline', kind: 'deadline' });
  }
  if (exp.resolvedAtMs !== undefined) {
    markers.push({
      atMs: exp.resolvedAtMs,
      label: exp.status === 'pass' ? 'resolved' : 'failed',
      kind: exp.status === 'pass' ? 'resolved' : 'failed',
    });
  }
  const regions: ChartRegion[] = [];
  if (exp.kind === 'never' && exp.status === 'fail') {
    regions.push({
      fromMs: exp.armedAtMs,
      toMs: decisionMs,
      label: 'never violated',
      kind: 'never',
    });
  }
  return evidenceChart({ refs, events: test.trace.events, window: [fromMs, toMs], markers, regions });
}
