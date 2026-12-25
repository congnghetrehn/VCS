// Historian CSV đối chiếu — lõi thuần @vcs/process (M6 §11.1,
// P6.5.3 Q3=A, docs/plans/P6.5.3.md mục 3.3). Parse CSV không tin cậy
// strict (trần byte/hàng/cột/ô, quote RFC4180, thời gian tăng nghiêm
// ngặt), mapping cột→đầu vào/probe kiểm đơn vị, replay engine process
// bằng series đầu vào từ CSV, chỉ số RMSE/MAE/max/bias tại mốc CSV
// (mô hình nội suy tuyến tính giữa mẫu), xuất CSV chống injection +
// báo cáo HTML escape đầy đủ. Không tự modelApproved, không sửa
// params (PRC-W001). Fixture tổng hợp chỉ kiểm cơ chế — historian
// hiện trường thật chờ docs/OWNER-INBOX.md/X-010.

import { createHash } from 'node:crypto';
import {
  processDiag,
  type Diagnostic,
  type HistorianCompareResultDto,
  type HistorianMappingDto,
  type HistorianProbeResultDto,
} from '@vcs/schemas';
import {
  MAX_PROCESS_BLOCK_STEPS,
  MAX_PROCESS_STEPS,
  ProcessEngine,
  type CompiledProcessGraph,
} from './graph.js';
import { resolveShadowTarget, shadowTargetUnit } from './shadow.js';

export const MAX_HISTORIAN_BYTES = 8 * 1024 * 1024;
export const MAX_HISTORIAN_ROWS = 200_000;
export const MAX_HISTORIAN_COLS = 64;
export const MAX_HISTORIAN_CELL_CHARS = 4096;
/** Mẫu chồng trả trong DTO/báo cáo mỗi probe (stride khai rõ). */
export const MAX_HISTORIAN_SAMPLES = 2000;

const NUMBER_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
/** ISO 8601 bắt buộc offset/Z: không phụ thuộc múi giờ máy chạy. */
const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Date.parse chuẩn hoá lặng ngày không tồn tại (2026-02-30 -> 02/03)
 * nên kiểm lịch tường minh trước: tháng/ngày nhuận/giờ/phút/giây/
 * offset hợp lệ. Ngày ma trong CSV historian là lỗi dữ liệu
 * PRC-E013, không tự dời mốc thời gian đối chiếu.
 */
function isValidIsoCalendar(text: string): boolean {
  const m = ISO_RE.exec(text);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] as number;
  if (day < 1 || day > daysInMonth) return false;
  const offset = m[8] as string;
  if (offset !== 'Z') {
    const offHour = Number(offset.slice(1, 3));
    const offMinute = Number(offset.slice(4, 6));
    if (offHour > 14 || offMinute > 59 || (offHour === 14 && offMinute !== 0)) return false;
  }
  return true;
}

export interface HistorianCsv {
  headers: string[];
  rows: string[][];
}

export interface HistorianParseResult {
  csv?: HistorianCsv;
  diagnostics: Diagnostic[];
}

/**
 * Parser CSV RFC4180 strict: quote kép + `""` escape + xuống dòng
 * trong quote, BOM bỏ, CRLF/LF/CR. Hàng trống cuối bỏ; hàng trống
 * giữa file, lệch số cột, quote không đóng, trần vượt đều PRC-E013
 * nêu hàng — không cắt cụt/bỏ qua lặng.
 */
export function parseHistorianCsv(text: string, file = 'historian.csv'): HistorianParseResult {
  const diagnostics: Diagnostic[] = [];
  const err = (message: string): void => {
    diagnostics.push(processDiag('PRC-E013', message, file));
  };
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_HISTORIAN_BYTES) {
    err(`CSV ${String(bytes)} byte vượt trần ${String(MAX_HISTORIAN_BYTES)} byte`);
    return { diagnostics };
  }
  const src = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let cellQuoted = false;
  let line = 1;
  const pushCell = (): boolean => {
    if (cell.length > MAX_HISTORIAN_CELL_CHARS) {
      err(
        `hàng ${String(line)}: ô vượt trần ${String(MAX_HISTORIAN_CELL_CHARS)} ký tự`,
      );
      return false;
    }
    row.push(cell);
    cell = '';
    cellQuoted = false;
    return true;
  };
  const pushRow = (): boolean => {
    if (!pushCell()) return false;
    rows.push(row);
    row = [];
    line += 1;
    return true;
  };
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i] as string;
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
      if (!pushCell()) return { diagnostics };
      if (row.length > MAX_HISTORIAN_COLS) {
        err(`hàng ${String(line)}: vượt trần ${String(MAX_HISTORIAN_COLS)} cột`);
        return { diagnostics };
      }
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      if (!pushRow()) return { diagnostics };
      if (rows.length > MAX_HISTORIAN_ROWS + 1) {
        err(`CSV vượt trần ${String(MAX_HISTORIAN_ROWS)} hàng dữ liệu`);
        return { diagnostics };
      }
    } else {
      cell += ch;
    }
    if (cell.length > MAX_HISTORIAN_CELL_CHARS) {
      err(`hàng ${String(line)}: ô vượt trần ${String(MAX_HISTORIAN_CELL_CHARS)} ký tự`);
      return { diagnostics };
    }
  }
  if (inQuotes) {
    err(`hàng ${String(line)}: quote không đóng (CSV hỏng)`);
    return { diagnostics };
  }
  if (cell !== '' || row.length > 0) {
    if (!pushRow()) return { diagnostics };
  }
  // Hàng trống cuối file (do newline cuối) bỏ; trống giữa file là lỗi.
  while (rows.length > 0) {
    const last = rows[rows.length - 1] as string[];
    if (last.length === 1 && (last[0] as string).trim() === '') rows.pop();
    else break;
  }
  if (rows.length === 0) {
    err('CSV trống: thiếu hàng header');
    return { diagnostics };
  }
  const headers = (rows[0] as string[]).map((h) => h.trim());
  if (headers.length > MAX_HISTORIAN_COLS) {
    err(`header ${String(headers.length)} cột vượt trần ${String(MAX_HISTORIAN_COLS)} cột`);
    return { diagnostics };
  }
  const seen = new Set<string>();
  for (const header of headers) {
    if (header === '') err('header có cột tên trống');
    else if (seen.has(header)) err(`header trùng cột '${header}'`);
    seen.add(header);
  }
  const dataRows = rows.slice(1);
  if (dataRows.length === 0) err('CSV chỉ có header, không hàng dữ liệu');
  if (dataRows.length > MAX_HISTORIAN_ROWS) {
    err(`CSV ${String(dataRows.length)} hàng dữ liệu vượt trần ${String(MAX_HISTORIAN_ROWS)}`);
  }
  dataRows.forEach((dataRow, idx) => {
    if (dataRow.length === 1 && (dataRow[0] as string).trim() === '') {
      err(`hàng ${String(idx + 2)}: hàng trống giữa file`);
    } else if (dataRow.length !== headers.length) {
      err(
        `hàng ${String(idx + 2)}: ${String(dataRow.length)} cột lệch header ${String(headers.length)} cột`,
      );
    }
  });
  if (diagnostics.some((d) => d.severity === 'error')) return { diagnostics };
  return { csv: { headers, rows: dataRows }, diagnostics };
}

function parseStrictNumber(raw: string): number | undefined {
  const text = raw.trim();
  if (!NUMBER_RE.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

export interface HistorianCompareOptions {
  stepMs?: number;
  seed?: number;
}

export interface HistorianCompareOutcome {
  result?: HistorianCompareResultDto;
  diagnostics: Diagnostic[];
}

/**
 * Đối chiếu historian: mapping kiểm trước khi chạy (cột/đích/đơn vị/
 * trùng), thời gian tăng nghiêm ngặt, ô cột đã map số hữu hạn,
 * replay engine, chỉ số tại mốc CSV. Mọi lỗi gom diagnostic có mã,
 * không ném; lỗi thì không trả kết quả một phần lặng.
 */
export function compareHistorian(
  graph: CompiledProcessGraph,
  csvText: string,
  mapping: HistorianMappingDto,
  opts: HistorianCompareOptions = {},
): HistorianCompareOutcome {
  const file = 'historian.csv';
  const diagnostics: Diagnostic[] = [
    processDiag(
      'PRC-W001',
      'đối chiếu historian chưa modelApproved — chỉ số khớp không phải bằng chứng FAT/hiệu chỉnh hiện trường, không tự sửa params',
      graph.file,
    ),
  ];
  const err = (code: string, message: string): void => {
    diagnostics.push(processDiag(code, message, file));
  };
  const parsed = parseHistorianCsv(csvText, file);
  diagnostics.push(...parsed.diagnostics);
  if (parsed.csv === undefined) return { diagnostics };
  const { headers, rows } = parsed.csv;
  const colIndex = new Map(headers.map((h, i) => [h, i]));

  // ---- Mapping strict ----
  if (mapping.inputs.length > 200 || mapping.probes.length > 64) {
    err('PRC-E013', 'mapping vượt trần 200 đầu vào / 64 probe');
  }
  if (mapping.probes.length === 0) {
    err('PRC-E013', 'mapping thiếu probe đối chiếu (cần ít nhất một cột→probe)');
  }
  const usedColumns = new Map<string, string>();
  const claimColumn = (column: string, what: string): number | undefined => {
    const idx = colIndex.get(column);
    if (idx === undefined) {
      err(
        'PRC-E013',
        `${what}: cột '${column}' không có trong CSV (header: ${headers.join(', ')})`,
      );
      return undefined;
    }
    const prev = usedColumns.get(column);
    if (prev !== undefined) {
      err('PRC-E013', `cột '${column}' map trùng cho ${prev} và ${what}`);
      return undefined;
    }
    usedColumns.set(column, what);
    return idx;
  };
  const timeIdx = claimColumn(mapping.timeColumn, 'cột thời gian');

  const declaredByName = new Map(graph.declaredInputs.map((i) => [i.name, i]));
  const externalNames = new Set(graph.externalInputs);
  const inputCols: Array<{ idx: number; name: string; column: string }> = [];
  const seenInputNames = new Set<string>();
  for (const input of mapping.inputs) {
    const what = `mapping đầu vào '${input.name}'`;
    if (seenInputNames.has(input.name)) {
      err('PRC-E013', `${what}: trùng đích đầu vào`);
      continue;
    }
    seenInputNames.add(input.name);
    const declared = declaredByName.get(input.name);
    if (declared === undefined && !externalNames.has(input.name)) {
      err(
        'PRC-E013',
        `${what}: không phải đầu vào khai (inputs[]) hay đầu vào ngoài @EQ.obs của đồ thị`,
      );
      continue;
    }
    if (declared !== undefined && declared.unit !== input.unit) {
      err(
        'PRC-E011',
        `${what}: đơn vị mapping '${input.unit}' lệch đơn vị khai '${declared.unit}' (không đổi đơn vị lặng)`,
      );
    }
    const idx = claimColumn(input.column, what);
    if (idx !== undefined) inputCols.push({ idx, name: input.name, column: input.column });
  }
  for (const input of graph.declaredInputs) {
    if (input.default === undefined && !seenInputNames.has(input.name)) {
      err(
        'PRC-E013',
        `historian thiếu mapping cho đầu vào khai '${input.name}' (không có default; không mặc định 0 lặng)`,
      );
    }
  }
  for (const name of graph.externalInputs) {
    if (!seenInputNames.has(name)) {
      err('PRC-E013', `historian thiếu mapping cho đầu vào ngoài '@${name}'`);
    }
  }

  interface ProbeCol {
    idx: number;
    column: string;
    target: string;
    unit: string;
  }
  const probeCols: ProbeCol[] = [];
  const seenTargets = new Set<string>();
  for (const probe of mapping.probes) {
    const what = `mapping probe '${probe.target}'`;
    if (seenTargets.has(probe.target)) {
      err('PRC-E013', `${what}: trùng đích probe`);
      continue;
    }
    seenTargets.add(probe.target);
    const resolvedProbe = resolveShadowTarget(graph, probe.target);
    if (resolvedProbe === undefined) {
      err(
        'PRC-E013',
        `${what}: không phải output/blockId/blockId.output tồn tại trong đồ thị`,
      );
      continue;
    }
    // Đầu ra phụ (bed.pct/splitter.rest/…) đối chiếu trực tiếp qua
    // blockOutputs của engine — không cần khai outputs[] trung gian.
    const knownUnit = shadowTargetUnit(graph, probe.target);
    if (knownUnit !== undefined && knownUnit !== probe.unit) {
      err(
        'PRC-E011',
        `${what}: đơn vị mapping '${probe.unit}' lệch đơn vị mô hình '${knownUnit}' (không đổi đơn vị lặng)`,
      );
    }
    const idx = claimColumn(probe.column, what);
    if (idx !== undefined) {
      probeCols.push({ idx, column: probe.column, target: probe.target, unit: probe.unit });
    }
  }
  if (timeIdx === undefined || diagnostics.some((d) => d.severity === 'error')) {
    return { diagnostics };
  }

  // ---- Thời gian + giá trị cột đã map ----
  const timesMs: number[] = [];
  let epochBase: number | undefined;
  for (let r = 0; r < rows.length; r += 1) {
    const raw = (rows[r] as string[])[timeIdx] as string;
    let tMs: number | undefined;
    if (mapping.timeUnit === 'iso') {
      const text = raw.trim();
      if (!isValidIsoCalendar(text)) {
        err(
          'PRC-E013',
          `hàng ${String(r + 2)} cột thời gian '${mapping.timeColumn}': '${raw}' không phải ISO 8601 kèm offset/Z`,
        );
      } else {
        const epoch = Date.parse(text);
        if (!Number.isFinite(epoch)) {
          err(
            'PRC-E013',
            `hàng ${String(r + 2)} cột thời gian '${mapping.timeColumn}': '${raw}' không parse được`,
          );
        } else {
          epochBase ??= epoch;
          tMs = epoch - epochBase;
        }
      }
    } else {
      const value = parseStrictNumber(raw);
      if (value === undefined) {
        err(
          'PRC-E013',
          `hàng ${String(r + 2)} cột thời gian '${mapping.timeColumn}': '${raw}' không phải số hữu hạn`,
        );
      } else {
        const absMs = mapping.timeUnit === 's' ? value * 1000 : value;
        epochBase ??= absMs;
        tMs = absMs - epochBase;
      }
    }
    if (tMs !== undefined) {
      const prev = timesMs[timesMs.length - 1];
      if (prev !== undefined && tMs <= prev) {
        err(
          'PRC-E013',
          `hàng ${String(r + 2)} cột thời gian '${mapping.timeColumn}': thời gian ${String(tMs)}ms không tăng nghiêm ngặt (mốc trước ${String(prev)}ms; trùng/lùi bị từ chối)`,
        );
      }
      timesMs.push(tMs);
    }
  }
  const readColumn = (idx: number, column: string): number[] => {
    const values: number[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      const raw = (rows[r] as string[])[idx] as string;
      const value = parseStrictNumber(raw);
      if (value === undefined) {
        err(
          'PRC-E013',
          `hàng ${String(r + 2)} cột '${column}': '${raw}' không phải số hữu hạn (rỗng/NaN/Infinity/chữ bị từ chối ở cột đã map)`,
        );
        values.push(0);
      } else {
        values.push(value);
      }
    }
    return values;
  };
  const inputSeries = inputCols.map((c) => ({
    name: c.name,
    values: readColumn(c.idx, c.column),
  }));
  const probeCsv = probeCols.map((c) => ({
    ...c,
    values: readColumn(c.idx, c.column),
  }));
  if (diagnostics.some((d) => d.severity === 'error')) return { diagnostics };

  const durationMs = timesMs[timesMs.length - 1] ?? 0;
  if (durationMs > 7 * 86_400_000) {
    err(
      'PRC-E006',
      `historian dài ${String(durationMs)}ms vượt trần 7 ngày của một lượt replay`,
    );
    return { diagnostics };
  }
  const stepMs = opts.stepMs ?? graph.stepMs;
  const seed = opts.seed ?? graph.seed;
  if (!Number.isInteger(stepMs) || stepMs < 1 || stepMs > 60_000) {
    err('PRC-E006', `stepMs ${String(stepMs)} ngoài trần 1..60000`);
    return { diagnostics };
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4_294_967_295) {
    err('PRC-E006', `seed ${String(seed)} phải là số nguyên 0..4294967295`);
    return { diagnostics };
  }
  // Chạy thêm một bước quá mốc cuối để nội suy không phải kẹp biên.
  const steps = Math.ceil(durationMs / stepMs) + 1;
  if (steps > MAX_PROCESS_STEPS || steps * graph.workPerStep > MAX_PROCESS_BLOCK_STEPS) {
    err(
      'PRC-E006',
      `replay historian ${String(steps)} bước × trọng số ${String(graph.workPerStep)} vượt trần bước/công việc (tăng stepMs hoặc rút ngắn CSV)`,
    );
    return { diagnostics };
  }

  // ---- Replay engine ----
  const engine = new ProcessEngine(graph, { stepMs, seed });
  const external: Record<string, number> = {};
  for (const input of graph.declaredInputs) {
    if (input.default !== undefined) external[input.name] = input.default;
  }
  const seriesState = inputSeries.map((s) => ({ ...s, index: 0 }));
  const targetDefs = probeCols.map((c) => ({
    target: c.target,
    resolved: resolveShadowTarget(graph, c.target) as NonNullable<
      ReturnType<typeof resolveShadowTarget>
    >,
  }));
  const modelSamples: Array<{ tMs: number; values: number[] }> = [];
  for (let step = 0; step < steps; step += 1) {
    const tMs = step * stepMs;
    for (const entry of seriesState) {
      while (
        entry.index < timesMs.length &&
        (timesMs[entry.index] as number) <= tMs
      ) {
        external[entry.name] = entry.values[entry.index] as number;
        entry.index += 1;
      }
    }
    const result = engine.step(external);
    diagnostics.push(...result.diagnostics);
    if (!result.ok) return { diagnostics };
    modelSamples.push({
      tMs: result.tMs,
      values: targetDefs.map(({ resolved }) =>
        resolved.kind === 'output'
          ? (result.outputs[resolved.name] ?? 0)
          : (result.blockOutputs[resolved.blockId]?.[resolved.output] ?? 0),
      ),
    });
  }

  const modelAt = (probeIdx: number, tMs: number): number => {
    const first = modelSamples[0] as { tMs: number; values: number[] };
    const last = modelSamples[modelSamples.length - 1] as {
      tMs: number;
      values: number[];
    };
    if (tMs <= first.tMs) return first.values[probeIdx] as number;
    if (tMs >= last.tMs) return last.values[probeIdx] as number;
    // Nhị phân trên trục mẫu đều stepMs: chỉ số trực tiếp.
    const idx = Math.min(modelSamples.length - 2, Math.floor(tMs / stepMs));
    const a = modelSamples[idx] as { tMs: number; values: number[] };
    const b = modelSamples[idx + 1] as { tMs: number; values: number[] };
    const frac = b.tMs === a.tMs ? 0 : (tMs - a.tMs) / (b.tMs - a.tMs);
    const va = a.values[probeIdx] as number;
    const vb = b.values[probeIdx] as number;
    // Dạng lồi tránh tràn vb-va khi hai mẫu đối dấu khổng lồ.
    return va * (1 - frac) + vb * frac;
  };

  const probes: HistorianProbeResultDto[] = [];
  for (let probeIdx = 0; probeIdx < probeCsv.length; probeIdx += 1) {
    const probe = probeCsv[probeIdx] as (typeof probeCsv)[number];
    let maxAbs = 0;
    let maxAtMs = 0;
    const all = timesMs.map((tMs, r) => {
      const csv = probe.values[r] as number;
      const model = modelAt(probeIdx, tMs);
      const error = model - csv;
      if (Number.isFinite(error) && Math.abs(error) > maxAbs) {
        maxAbs = Math.abs(error);
        maxAtMs = tMs;
      }
      return { tMs, csv, model, error };
    });
    // Lệch tràn số (model/csv đối dấu ~1e308) hoặc mẫu nội suy không
    // hữu hạn: từ chối tường minh, không trả RMSE Infinity thành
    // null lặng trong JSON/báo cáo.
    const badSample = all.find(
      (sample) => !Number.isFinite(sample.model) || !Number.isFinite(sample.error),
    );
    if (badSample !== undefined) {
      err(
        'PRC-E013',
        `probe '${probe.target}' cột '${probe.column}' tại ${String(badSample.tMs)}ms: lệch model-csv tràn số không hữu hạn (model ${String(badSample.model)}, csv ${String(badSample.csv)}; kiểm thang đo/đơn vị cột)`,
      );
      return { diagnostics };
    }
    const n = all.length;
    // Cộng theo thang maxAbs: sumSq trực tiếp tràn Infinity với lệch
    // ~1e308 dù RMSE thật hữu hạn.
    let sumSqScaled = 0;
    let sumAbsScaled = 0;
    let sumErrScaled = 0;
    if (maxAbs > 0) {
      for (const sample of all) {
        const scaled = sample.error / maxAbs;
        sumSqScaled += scaled * scaled;
        sumAbsScaled += Math.abs(scaled);
        sumErrScaled += scaled;
      }
    }
    const stride =
      n > MAX_HISTORIAN_SAMPLES ? Math.ceil(n / MAX_HISTORIAN_SAMPLES) : 1;
    const samples =
      stride === 1
        ? all
        : all.filter((_, i) => i % stride === 0 || i === n - 1);
    probes.push({
      target: probe.target,
      column: probe.column,
      unit: probe.unit,
      n,
      rmse: maxAbs * Math.sqrt(sumSqScaled / n),
      mae: maxAbs * (sumAbsScaled / n),
      maxAbsError: maxAbs,
      maxAtMs,
      bias: maxAbs * (sumErrScaled / n),
      samples,
      stride,
    });
  }

  const csvSha256 = createHash('sha256').update(csvText, 'utf8').digest('hex');
  const result: HistorianCompareResultDto = {
    csvSha256,
    rows: rows.length,
    durationMs,
    stepMs,
    seed,
    probes,
    diagnostics,
    reportHtml: historianReportHtml({
      csvSha256,
      rows: rows.length,
      durationMs,
      stepMs,
      seed,
      mapping,
      probes,
    }),
    reportCsv: historianReportCsv(probes),
    modelApproved: false,
  };
  return { result, diagnostics };
}

/** Escape HTML đầy đủ cho mọi chuỗi người dùng trong báo cáo. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Ô CSV xuất an toàn: chống CSV/formula injection (ô bắt đầu bằng
 * `= + - @` tab CR sau khoảng trắng trái được tiền tố `'`) + quote
 * RFC4180 khi chứa dấu phẩy/quote/xuống dòng.
 */
export function historianCsvCell(value: string | number): string {
  // Số kiểu number đã format là dữ liệu an toàn (số âm không phải
  // công thức); chỉ chuỗi người dùng mới kiểm injection.
  let text = typeof value === 'number' ? formatReportNumber(value) : value;
  if (
    typeof value === 'string' &&
    (/^[\t\r ]*[=+\-@]/.test(text) || /^[\t\r]/.test(text))
  ) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    text = `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function formatReportNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

/** CSV kết quả đối chiếu (mẫu đã downsample theo stride từng probe). */
export function historianReportCsv(probes: readonly HistorianProbeResultDto[]): string {
  const header = ['time_ms'];
  for (const probe of probes) {
    header.push(
      `${probe.target}_csv(${probe.column})`,
      `${probe.target}_model`,
      `${probe.target}_error`,
    );
  }
  const lines = [header.map((h) => historianCsvCell(h)).join(',')];
  const base = probes[0];
  if (base !== undefined) {
    base.samples.forEach((sample, i) => {
      const cells: Array<string | number> = [sample.tMs];
      for (const probe of probes) {
        const s = probe.samples[i];
        cells.push(s?.csv ?? '', s?.model ?? '', s?.error ?? '');
      }
      lines.push(cells.map((c) => historianCsvCell(c)).join(','));
    });
  }
  return `${lines.join('\n')}\n`;
}

export interface HistorianReportInput {
  csvSha256: string;
  rows: number;
  durationMs: number;
  stepMs: number;
  seed: number;
  mapping: HistorianMappingDto;
  probes: readonly HistorianProbeResultDto[];
  /** Nhận xét duyệt tay (tùy chọn) — escape như mọi chuỗi người dùng. */
  note?: string;
}

/** Báo cáo HTML tự chứa, không script/nguồn ngoài, escape đầy đủ. */
export function historianReportHtml(input: HistorianReportInput): string {
  const probeRows = input.probes
    .map(
      (p) =>
        `<tr><td>${escapeHtml(p.target)}</td><td>${escapeHtml(p.column)}</td>` +
        `<td>${escapeHtml(p.unit)}</td><td>${String(p.n)}</td>` +
        `<td>${formatReportNumber(p.rmse)}</td><td>${formatReportNumber(p.mae)}</td>` +
        `<td>${formatReportNumber(p.maxAbsError)}</td><td>${String(p.maxAtMs)}</td>` +
        `<td>${formatReportNumber(p.bias)}</td><td>${String(p.stride)}</td></tr>`,
    )
    .join('\n');
  const inputRows = input.mapping.inputs
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.column)}</td><td>${escapeHtml(i.name)}</td><td>${escapeHtml(i.unit)}</td></tr>`,
    )
    .join('\n');
  return [
    '<!DOCTYPE html>',
    '<html lang="vi"><head><meta charset="utf-8">',
    '<title>Đối chiếu historian — process model (chưa modelApproved)</title>',
    '<style>body{font-family:system-ui,sans-serif;margin:2rem}table{border-collapse:collapse}td,th{border:1px solid #888;padding:4px 8px;text-align:left}.warn{background:#fff3cd;padding:8px}</style>',
    '</head><body>',
    '<h1>Đối chiếu historian CSV — mô hình quá trình</h1>',
    '<p class="warn">PRC-W001: mô hình chưa modelApproved. Chỉ số khớp không phải bằng chứng FAT/hiệu chỉnh hiện trường; đối chiếu không tự sửa params. Fixture tổng hợp (nếu dùng) chỉ kiểm cơ chế — historian hiện trường thật chờ X-010.</p>',
    `<p>CSV SHA-256: <code>${escapeHtml(input.csvSha256)}</code> · hàng: ${String(input.rows)} · thời lượng: ${String(input.durationMs)} ms · stepMs: ${String(input.stepMs)} · seed: ${String(input.seed)} · cột thời gian: ${escapeHtml(input.mapping.timeColumn)} (${escapeHtml(input.mapping.timeUnit)})</p>`,
    '<h2>Mapping đầu vào</h2>',
    `<table><thead><tr><th>Cột CSV</th><th>Đầu vào</th><th>Đơn vị</th></tr></thead><tbody>${inputRows}</tbody></table>`,
    '<h2>Chỉ số lệch theo probe (error = model − csv, nội suy tuyến tính tại mốc CSV)</h2>',
    '<table><thead><tr><th>Probe</th><th>Cột CSV</th><th>Đơn vị</th><th>n</th><th>RMSE</th><th>MAE</th><th>Max |error|</th><th>Max tại (ms)</th><th>Bias</th><th>Stride mẫu</th></tr></thead>',
    `<tbody>${probeRows}</tbody></table>`,
    ...(input.note !== undefined
      ? ['<h2>Nhận xét duyệt tay</h2>', `<p>${escapeHtml(input.note)}</p>`]
      : []),
    '</body></html>',
    '',
  ].join('\n');
}
