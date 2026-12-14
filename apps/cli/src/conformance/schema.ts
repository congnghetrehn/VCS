// Schema thí nghiệm conformance E01–E14 — @vcs/cli (M5 §10, P5.9a).
// Validate ở biên (zod strict): YAML sai → lỗi nêu file + trường + hướng sửa.
// Kỳ vọng tính tay từ spec ghi trong `expected.trace`; harness không bao giờ
// lấy output implementation làm kỳ vọng (docs/plans/P5.9-plan.md/§4).

import { z } from 'zod';

export const EXPERIMENT_IDS = [
  'E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07',
  'E08', 'E09', 'E10', 'E11', 'E12', 'E13', 'E14',
] as const;
export type ExperimentId = (typeof EXPERIMENT_IDS)[number];

export const tagValueSchema = z.union([z.boolean(), z.number(), z.string()]);
export type ConformanceValue = z.output<typeof tagValueSchema>;

export const tagRefSchema = z.strictObject({
  /** Tên logic trong Exp_IO, vd `a`, `q`, `et`. */
  name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'tên tag chỉ gồm chữ/số/_ và không bắt đầu bằng số'),
  type: z.enum(['Bool', 'Int', 'DInt', 'Real', 'LReal', 'Time', 'Word', 'Byte']),
});
export type TagRef = z.output<typeof tagRefSchema>;

export const scenarioStepSchema = z.strictObject({
  /** Scan tuyệt đối (1-based) áp `set` trước scan đó (B1/OQ-461). */
  scan: z.number().int().positive(),
  set: z.record(z.string(), tagValueSchema).default({}),
});
export type ScenarioStep = z.output<typeof scenarioStepSchema>;

export const expectedScanSchema = z.strictObject({
  scan: z.number().int().positive(),
  values: z.record(z.string(), tagValueSchema),
  /** Mã fault kỳ vọng xuất hiện trong scan này (vd DIV_ZERO). */
  faults: z.array(z.string().min(1)).default([]),
});
export type ExpectedScan = z.output<typeof expectedScanSchema>;

export const experimentDefSchema = z.strictObject({
  id: z.enum(EXPERIMENT_IDS),
  title: z.string().min(1),
  /** Trích dẫn spec, vd docs/specs/M1-soft-plc-spec.md/§14 mục 1. */
  specRef: z.string().min(1),
  /** Mục kit VERIFY §14 tương ứng (OQ-459 A), vd `#1`. */
  kitRef: z.string().min(1),
  /** Mục docs/semantics.md liên quan — dùng cho gợi ý sửa khi DIFF. */
  semanticsRef: z.string().min(1),
  sclFiles: z.array(z.string().min(1)).min(1),
  interface: z.strictObject({
    set: z.array(tagRefSchema),
    observe: z.array(tagRefSchema).min(1),
  }),
  scenario: z.strictObject({
    scanMs: z.number().int().positive().default(10),
    /** Tổng số scan chạy (trace đủ từng scan 1..scans). */
    scans: z.number().int().positive(),
    steps: z.array(scenarioStepSchema).default([]),
  }),
  expected: z.strictObject({
    source: z.literal('spec'),
    trace: z.array(expectedScanSchema).min(1),
  }),
  /** Điều kiện dự án TIA cần có, vd [OB35] (B4/OQ-461) — thiếu → NOT_RUN. */
  requires: z.array(z.string().min(1)).default([]),
  /** Nhóm có thể STOP CPU thật: chạy riêng, cuối, từng cái (B3/OQ-461). */
  stopGroup: z.boolean().default(false),
  /** Tag Real so xấp xỉ thay vì Object.is — chỉ khi khai rõ (A4). */
  approx: z.record(z.string(), z.number().positive()).default({}),
  notes: z.string().default(''),
});
export type ExperimentDef = z.output<typeof experimentDefSchema>;

/** Thí nghiệm đã nạp: định nghĩa + nguồn SCL + thư mục gốc. */
export interface LoadedExperiment {
  def: ExperimentDef;
  dir: string;
  sources: Array<{ path: string; text: string }>;
}

export type CellStatus = 'PASS' | 'DIFF' | 'ERROR' | 'NOT_RUN';

export interface TraceScan {
  scan: number;
  values: Record<string, ConformanceValue>;
  faults: string[];
}
export type Trace = TraceScan[];

export interface DiffEntry {
  scan: number;
  tag: string;
  /** Giá trị kỳ vọng/builtin; undefined = thiếu trong trace. */
  builtin: ConformanceValue | undefined;
  target: ConformanceValue | undefined;
}

export interface CellResult {
  experiment: string;
  /** Nhãn version của target, vd `fake`, `V21`, `V19`. */
  version: string;
  status: CellStatus;
  diffs: DiffEntry[];
  /** Tổng diff thật (diffs có thể bị giới hạn hiển thị — B1). */
  diffCount: number;
  trace: Trace;
  expectedTrace: Trace;
  /** Lý do ERROR/NOT_RUN; rỗng khi PASS/DIFF. */
  reason: string;
  /** Gợi ý sửa docs/semantics.md khi DIFF. */
  semanticsHint: string;
}

export interface ConformanceReport {
  schemaVersion: 1;
  /** `fake (SoftPlc) — KHÔNG phải bằng chứng PLCSIM` khi target fake (A3). */
  target: string;
  targetKind: 'fake' | 'plcsim';
  instance: string;
  compare: 'builtin' | 'expected';
  cells: CellResult[];
  summary: Record<CellStatus, number>;
}

export class ConformanceError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ConformanceError';
    this.code = code;
  }
}

/** Parse + validate một experiment.yaml; lỗi nêu file + trường + hướng sửa. */
export function parseExperimentYaml(text: string, file: string, parseYaml: (t: string) => unknown): ExperimentDef {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    throw new ConformanceError(
      'CONF-001',
      `${file}: YAML không parse được (${err instanceof Error ? err.message : String(err)}) — sửa cú pháp YAML rồi chạy lại`,
    );
  }
  const parsed = experimentDefSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`)
      .join('; ');
    throw new ConformanceError('CONF-001', `${file}: experiment.yaml sai schema — ${issues}`);
  }
  return validateExperiment(parsed.data, file);
}

/** Kiểm chéo ngữ nghĩa mà zod không diễn đạt được. */
export function validateExperiment(def: ExperimentDef, file: string): ExperimentDef {
  const fail = (msg: string): never => {
    throw new ConformanceError('CONF-001', `${file}: ${msg}`);
  };
  const setNames = new Set(def.interface.set.map((t) => t.name));
  const observeNames = new Set(def.interface.observe.map((t) => t.name));
  if (setNames.size !== def.interface.set.length) fail('interface.set trùng tên tag');
  if (observeNames.size !== def.interface.observe.length) fail('interface.observe trùng tên tag');
  for (const step of def.scenario.steps) {
    if (step.scan > def.scenario.scans) {
      fail(`scenario.steps scan ${String(step.scan)} vượt scenario.scans ${String(def.scenario.scans)}`);
    }
    for (const name of Object.keys(step.set)) {
      if (!setNames.has(name)) fail(`scenario.steps đặt tag '${name}' không có trong interface.set`);
    }
  }
  const seenScans = new Set<number>();
  for (const exp of def.expected.trace) {
    if (exp.scan > def.scenario.scans) fail(`expected.trace scan ${String(exp.scan)} vượt scenario.scans`);
    if (seenScans.has(exp.scan)) fail(`expected.trace trùng scan ${String(exp.scan)}`);
    seenScans.add(exp.scan);
    for (const name of Object.keys(exp.values)) {
      if (!observeNames.has(name)) fail(`expected.trace quan sát tag '${name}' không có trong interface.observe`);
    }
  }
  for (let scan = 1; scan <= def.scenario.scans; scan++) {
    if (!seenScans.has(scan)) fail(`expected.trace thiếu scan ${String(scan)} — kỳ vọng phải đủ từng scan`);
  }
  for (const name of Object.keys(def.approx)) {
    if (!observeNames.has(name)) fail(`approx khai tag '${name}' không có trong interface.observe`);
  }
  return def;
}

/** Trace kỳ vọng (tính tay) dạng Trace chuẩn để so sánh. */
export function expectedTrace(def: ExperimentDef): Trace {
  return [...def.expected.trace]
    .sort((a, b) => a.scan - b.scan)
    .map((e) => ({ scan: e.scan, values: { ...e.values }, faults: [...e.faults] }));
}
