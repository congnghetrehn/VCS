// Logic thuần màn Process — @vcs/web (P6.5.2 Q3=A): parse đầu vào
// step-test dạng name=value từng dòng, dựng series bước nhảy, điểm
// polyline SVG cho probe/output. Không React/DOM để test đơn vị.

import type { ProcessRunSampleDto } from '@vcs/schemas';

export interface ParsedInputs {
  values: Record<string, number>;
  /** Dòng lỗi đầu tiên (1-based) nếu có. */
  errorLine?: number;
}

/** Parse "name=value" từng dòng; dòng trống/# bỏ qua; số phải hữu hạn. */
export function parseInputValues(text: string): ParsedInputs {
  const values: Record<string, number> = {};
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    const name = eq > 0 ? line.slice(0, eq).trim() : '';
    const raw = eq > 0 ? line.slice(eq + 1).trim() : '';
    const value = raw === '' ? Number.NaN : Number(raw);
    if (name === '' || !Number.isFinite(value)) {
      return { values, errorLine: i + 1 };
    }
    values[name] = value;
  }
  return { values };
}

export interface StepSeriesResult {
  series: Record<string, Array<{ atMs: number; value: number }>>;
  /** Tên đầu vào bước nhảy thiếu giá trị ban đầu. */
  missingInitial?: string;
}

/**
 * Series bước nhảy: mỗi đầu vào trong stepValues cần giá trị ban đầu
 * trong initial; series = [{0, initial}, {stepAtMs, stepValue}].
 */
export function buildStepSeries(
  initial: Record<string, number>,
  stepValues: Record<string, number>,
  stepAtMs: number,
): StepSeriesResult {
  const series: Record<string, Array<{ atMs: number; value: number }>> = {};
  for (const [name, value] of Object.entries(stepValues)) {
    const start = initial[name];
    if (start === undefined) return { series, missingInitial: name };
    series[name] = [
      { atMs: 0, value: start },
      { atMs: stepAtMs, value },
    ];
  }
  return { series };
}

export interface ChartSeries {
  key: string;
  points: string;
  min: number;
  max: number;
  last: number;
}

/**
 * Điểm polyline SVG (viewBox 0 0 width height) cho một khóa trong
 * outputs hoặc probe; min/max đệm 5% (bằng nhau thì đệm 1).
 */
export function chartSeries(
  samples: readonly ProcessRunSampleDto[],
  source: 'outputs' | 'probe',
  key: string,
  width = 640,
  height = 160,
): ChartSeries | undefined {
  const values: Array<{ tMs: number; value: number }> = [];
  for (const sample of samples) {
    const value = sample[source][key];
    if (value !== undefined && Number.isFinite(value)) {
      values.push({ tMs: sample.tMs, value });
    }
  }
  if (values.length === 0) return undefined;
  let min = Math.min(...values.map((v) => v.value));
  let max = Math.max(...values.map((v) => v.value));
  const pad = max > min ? (max - min) * 0.05 : 1;
  min -= pad;
  max += pad;
  const tMax = Math.max(...values.map((v) => v.tMs), 1);
  const points = values
    .map((v) => {
      const x = (v.tMs / tMax) * width;
      const y = height - ((v.value - min) / (max - min)) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return {
    key,
    points,
    min,
    max,
    last: values[values.length - 1]?.value ?? 0,
  };
}

/** Định dạng số gọn cho bảng mẫu (tối đa 6 chữ số thập phân). */
export function formatProcessNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

/** Param khối -> chuỗi hiển thị ngắn (bảng/states rút gọn). */
export function formatParamValue(value: unknown): string {
  if (typeof value === 'number') return formatProcessNumber(value);
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${String(value.length)} mục]`;
  if (typeof value === 'object' && value !== null) return '{…}';
  return String(value);
}
