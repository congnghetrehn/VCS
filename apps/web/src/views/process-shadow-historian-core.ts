// Logic thuần panel shadow/historian — @vcs/web (P6.5.3 Q2/Q3=A,
// docs/plans/P6.5.3.md mục 3.2–3.3): gợi ý mapping từ header CSV,
// kiểm draft mapping trước khi gửi (server vẫn là trọng tài
// PRC-E011/E013), điểm polyline SVG trend shadow + biểu đồ chồng
// CSV/mô hình, tóm tắt duyệt tay. Không React/DOM/Node để test đơn
// vị; không có đường ghi thiết bị/tag/journal ở đây.
import type {
  HistorianCompareResultDto,
  HistorianMappingDto,
  ProcessGraphDto,
  ProcessShadowDto,
} from '@vcs/schemas';

export type HistorianGraph = Pick<
  ProcessGraphDto,
  'declaredInputs' | 'externalInputs' | 'outputs' | 'blocks' | 'catalog'
>;

export interface HistorianInputDraft {
  name: string;
  column: string;
  unit: string;
  /** Đầu vào khai không default / đầu vào ngoài: bắt buộc map. */
  required: boolean;
}

export interface HistorianProbeDraft {
  column: string;
  target: string;
  unit: string;
}

export interface HistorianTargetOption {
  target: string;
  unit?: string;
}

/**
 * Header của bản ghi CSV đầu tiên (BOM, quote RFC4180, CRLF) để UI
 * gợi ý mapping. Chỉ là gợi ý phía client — parser strict + trần
 * byte/hàng/cột/ô do server kiểm PRC-E013 khi compare.
 */
export function parseCsvHeaders(text: string): string[] {
  const src = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const headers: string[] = [];
  let cell = '';
  let inQuotes = false;
  let cellQuoted = false;
  let sawAny = false;
  const pushCell = (): void => {
    headers.push(cell.trim());
    cell = '';
    cellQuoted = false;
  };
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i] as string;
    sawAny = true;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === '' && !cellQuoted) {
      inQuotes = true;
      cellQuoted = true;
    } else if (ch === ',') {
      pushCell();
    } else if (ch === '\n' || ch === '\r') {
      pushCell();
      return headers;
    } else {
      cell += ch;
    }
    // Header hợp lệ tối đa 64 cột × 4096 ký tự; quá xa thì thôi gợi ý
    // (server sẽ báo PRC-E013), tránh quét CSV 8 MiB mỗi phím gõ.
    if (headers.length > 64 || cell.length > 4096) return [];
  }
  if (!sawAny || inQuotes) return [];
  pushCell();
  return headers;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** Gợi ý cột thời gian: tên quen thuộc trước, không có thì cột đầu. */
export function suggestTimeColumn(headers: readonly string[]): string {
  const exact = headers.find((h) =>
    ['time', 'timestamp', 'datetime', 'date', 't', 'ts'].includes(normalizeName(h)),
  );
  if (exact !== undefined) return exact;
  const partial = headers.find((h) => {
    const n = normalizeName(h);
    return n.includes('timestamp') || n.includes('datetime') || n.endsWith('time');
  });
  return partial ?? headers[0] ?? '';
}

/** Gợi ý cột cho một đích: khớp tên sau chuẩn hóa (bed.pct ↔ bed_pct). */
export function suggestColumn(
  headers: readonly string[],
  target: string,
): string {
  const wanted = normalizeName(target);
  if (wanted === '') return '';
  return headers.find((h) => normalizeName(h) === wanted) ?? '';
}

/** Đích probe historian: output, blockId (đầu ra chính), block.output phụ. */
export function historianTargetOptions(
  graph: HistorianGraph,
): HistorianTargetOption[] {
  const options: HistorianTargetOption[] = [];
  const seen = new Set<string>();
  const add = (target: string, unit: string | undefined): void => {
    if (seen.has(target)) return;
    seen.add(target);
    options.push(unit === undefined ? { target } : { target, unit });
  };
  for (const output of graph.outputs) add(output.name, output.unit);
  for (const block of graph.blocks) {
    add(block.id, block.outputUnits['out'] ?? block.unit);
    const spec = graph.catalog.find((c) => c.type === block.type);
    const outputs = spec?.outputs ?? Object.keys(block.outputUnits);
    for (const output of outputs) {
      if (output === 'out') continue;
      add(`${block.id}.${output}`, block.outputUnits[output]);
    }
  }
  return options;
}

/** Draft đầu vào từ đồ thị: khai (unit biết, required khi không default) + ngoài. */
export function historianInputDrafts(
  graph: HistorianGraph,
  headers: readonly string[] = [],
): HistorianInputDraft[] {
  return [
    ...graph.declaredInputs.map((input) => ({
      name: input.name,
      column: suggestColumn(headers, input.name),
      unit: input.unit,
      required: input.default === undefined,
    })),
    ...graph.externalInputs.map((name) => ({
      name,
      column: suggestColumn(headers, name),
      unit: '',
      required: true,
    })),
  ];
}

export interface HistorianMappingDraft {
  csv: string;
  headers: readonly string[];
  timeColumn: string;
  timeUnit: HistorianMappingDto['timeUnit'];
  inputs: readonly HistorianInputDraft[];
  probes: readonly HistorianProbeDraft[];
}

export interface HistorianMappingBuild {
  mapping?: HistorianMappingDto;
  /** Mã lỗi ngắn cho UI: csv|time|probe|column|duplicate|required|unit|target. */
  errors: string[];
}

/**
 * Dựng mapping gửi server + kiểm draft: cột tồn tại trong header,
 * không dùng trùng cột (kể cả cột thời gian), đầu vào bắt buộc phải
 * map, đơn vị/đích không trống, ít nhất một probe. Đầu vào khai có
 * default được phép bỏ trống cột (server dùng default khai).
 */
export function buildHistorianMapping(
  draft: HistorianMappingDraft,
): HistorianMappingBuild {
  const errors: string[] = [];
  const addError = (code: string): void => {
    if (!errors.includes(code)) errors.push(code);
  };
  if (draft.csv.trim() === '' || draft.headers.length === 0) addError('csv');
  const headerSet = new Set(draft.headers);
  const usedColumns = new Set<string>();
  const claim = (column: string): void => {
    if (column === '') return;
    if (!headerSet.has(column)) addError('column');
    if (usedColumns.has(column)) addError('duplicate');
    usedColumns.add(column);
  };
  if (draft.timeColumn === '') addError('time');
  claim(draft.timeColumn);

  const inputs: HistorianMappingDto['inputs'] = [];
  for (const input of draft.inputs) {
    if (input.column === '') {
      if (input.required) addError('required');
      continue;
    }
    claim(input.column);
    if (input.unit.trim() === '') addError('unit');
    inputs.push({
      column: input.column,
      name: input.name,
      unit: input.unit.trim(),
    });
  }

  if (draft.probes.length === 0) addError('probe');
  const probes: HistorianMappingDto['probes'] = [];
  const seenTargets = new Set<string>();
  for (const probe of draft.probes) {
    if (probe.column === '') addError('probe');
    if (probe.target === '') addError('target');
    if (probe.unit.trim() === '') addError('unit');
    if (seenTargets.has(probe.target) && probe.target !== '') {
      addError('duplicate');
    }
    seenTargets.add(probe.target);
    claim(probe.column);
    probes.push({
      column: probe.column,
      target: probe.target,
      unit: probe.unit.trim(),
    });
  }

  if (errors.length > 0) return { errors };
  return {
    errors,
    mapping: {
      timeColumn: draft.timeColumn,
      timeUnit: draft.timeUnit,
      inputs,
      probes,
    },
  };
}

export interface OverlayChart {
  csvPoints: string;
  modelPoints: string;
  min: number;
  max: number;
}

function scalePoints(
  values: ReadonlyArray<{ tMs: number; value: number }>,
  tMin: number,
  tMax: number,
  min: number,
  max: number,
  width: number,
  height: number,
): string {
  const points = values.map((v) => {
    const x = tMax > tMin ? ((v.tMs - tMin) / (tMax - tMin)) * width : width / 2;
    const y = height - ((v.value - min) / (max - min)) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  // Một mẫu duy nhất: nhân đôi điểm để polyline hiện được.
  if (points.length === 1) points.push(points[0] as string);
  return points.join(' ');
}

function paddedRange(values: readonly number[]): { min: number; max: number } {
  let min = Math.min(...values);
  let max = Math.max(...values);
  const pad = max > min ? (max - min) * 0.05 : 1;
  min -= pad;
  max += pad;
  return { min, max };
}

/** Biểu đồ chồng CSV vs mô hình cùng thang (viewBox 0 0 width height). */
export function overlayChart(
  samples: ReadonlyArray<{ tMs: number; csv: number; model: number }>,
  width = 640,
  height = 160,
): OverlayChart | undefined {
  const finite = samples.filter(
    (s) => Number.isFinite(s.tMs) && Number.isFinite(s.csv) && Number.isFinite(s.model),
  );
  if (finite.length === 0) return undefined;
  const { min, max } = paddedRange(finite.flatMap((s) => [s.csv, s.model]));
  const tMin = Math.min(...finite.map((s) => s.tMs));
  const tMax = Math.max(...finite.map((s) => s.tMs));
  return {
    csvPoints: scalePoints(
      finite.map((s) => ({ tMs: s.tMs, value: s.csv })),
      tMin,
      tMax,
      min,
      max,
      width,
      height,
    ),
    modelPoints: scalePoints(
      finite.map((s) => ({ tMs: s.tMs, value: s.model })),
      tMin,
      tMax,
      min,
      max,
      width,
      height,
    ),
    min,
    max,
  };
}

export interface TrendChart {
  key: string;
  points: string;
  min: number;
  max: number;
  last: number;
}

/** Polyline trend shadow cho một khóa probe/output. */
export function trendChart(
  trend: ProcessShadowDto['trend'],
  key: string,
  width = 640,
  height = 120,
): TrendChart | undefined {
  const values: Array<{ tMs: number; value: number }> = [];
  for (const point of trend) {
    const value = point.values[key];
    if (value !== undefined && Number.isFinite(value)) {
      values.push({ tMs: point.tMs, value });
    }
  }
  if (values.length === 0) return undefined;
  const { min, max } = paddedRange(values.map((v) => v.value));
  const tMin = Math.min(...values.map((v) => v.tMs));
  const tMax = Math.max(...values.map((v) => v.tMs));
  return {
    key,
    points: scalePoints(values, tMin, tMax, min, max, width, height),
    min,
    max,
    last: values[values.length - 1]?.value ?? 0,
  };
}

/** Khóa trend theo thứ tự xuất hiện (tất định theo DTO server). */
export function trendKeys(trend: ProcessShadowDto['trend']): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const point of trend) {
    for (const key of Object.keys(point.values)) {
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  }
  return keys;
}

/** Tóm tắt chỉ số gửi duyệt tay engineer (không modelApproved). */
export function historianReviewSummary(
  result: HistorianCompareResultDto,
): Array<{ target: string; rmse: number; maxAbsError: number; n: number }> {
  return result.probes.map((probe) => ({
    target: probe.target,
    rmse: probe.rmse,
    maxAbsError: probe.maxAbsError,
    n: probe.n,
  }));
}
