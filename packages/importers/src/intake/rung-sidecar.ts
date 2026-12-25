// Sidecar runner + schema JSON rung — @vcs/importers (M6.8, P6.8.1).
// Spawn không shell, argument mảng, env lọc, stdin đóng, trần output,
// timeout/hủy giết cây process (POSIX process group, Windows taskkill /T).
// JSON stdout là dữ liệu ngoài: zod strictObject ở mọi tầng VCS tiêu thụ;
// trường lạ/thiếu/sai kiểu là INTAKE-E010, không vào model.

import { spawn, type ChildProcess } from 'node:child_process';
import { z } from 'zod';
import type { Diagnostic } from '@vcs/schemas';
import { intakeDiag, type IntakeCounts, type IntakeFact } from './model.js';

export interface SidecarRunOptions {
  args: string[];
  cwd: string;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  /** Env bổ sung tường minh (test fake sidecar); production không truyền. */
  extraEnv?: Record<string, string>;
  signal?: AbortSignal;
  /** Thời gian chờ sau SIGTERM trước SIGKILL (mặc định 2000 ms). */
  killGraceMs?: number;
}

export type SidecarFailureKind = 'exit' | 'timeout' | 'cancelled' | 'output-limit' | 'spawn-error';

export interface SidecarRunResult {
  kind: SidecarFailureKind;
  exitCode: number | null;
  signal: string | null;
  stdout: Buffer;
  stderr: Buffer;
  /** Thông điệp lỗi spawn khi kind='spawn-error'. */
  errorMessage?: string;
}

/** Env lọc cho sidecar: chỉ biến hệ thống tối thiểu + tắt desktop app/màu.
 * Bí mật VCS_* của tiến trình cha không bao giờ truyền xuống sidecar. */
export function filteredSidecarEnv(
  parent: NodeJS.ProcessEnv,
  extra?: Record<string, string>,
): Record<string, string> {
  const allow = ['SystemRoot', 'windir', 'TEMP', 'TMP', 'LANG', 'LC_ALL', 'TZ'];
  const env: Record<string, string> = {};
  for (const key of allow) {
    const value = parent[key];
    if (value !== undefined) env[key] = value;
  }
  env['NO_COLOR'] = '1';
  env['RUNG_APP'] = 'off';
  if (extra !== undefined) {
    for (const [key, value] of Object.entries(extra)) env[key] = value;
  }
  return env;
}

function killTree(child: ChildProcess, force: boolean): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    // taskkill /T giết cả cây; không shell, argument mảng.
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      shell: false,
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.on('error', () => {
      child.kill('SIGKILL');
    });
    return;
  }
  try {
    process.kill(-pid, force ? 'SIGKILL' : 'SIGTERM');
  } catch {
    try {
      child.kill(force ? 'SIGKILL' : 'SIGTERM');
    } catch {
      // Tiến trình đã thoát giữa chừng — close event sẽ kết thúc lượt chạy.
    }
  }
}

/** Chạy sidecar một lệnh, không shell. Không ném lỗi: mọi đường thất bại
 * trả SidecarRunResult để caller map diagnostic có mã. */
export function runSidecar(binaryPath: string, opts: SidecarRunOptions): Promise<SidecarRunResult> {
  return new Promise((resolvePromise) => {
    let child: ChildProcess;
    try {
      child = spawn(binaryPath, opts.args, {
        shell: false,
        cwd: opts.cwd,
        env: filteredSidecarEnv(process.env, opts.extraEnv),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
    } catch (err) {
      resolvePromise({
        kind: 'spawn-error',
        exitCode: null,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: Buffer.alloc(0),
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let failure: SidecarFailureKind = 'exit';
    let spawnError: string | undefined;
    let settled = false;

    const killGraceMs = opts.killGraceMs ?? 2000;
    let graceTimer: NodeJS.Timeout | undefined;
    const terminate = (kind: SidecarFailureKind): void => {
      if (failure !== 'exit') return;
      failure = kind;
      killTree(child, false);
      graceTimer = setTimeout(() => {
        killTree(child, true);
      }, killGraceMs);
      graceTimer.unref();
    };

    const timeoutTimer = setTimeout(() => {
      terminate('timeout');
    }, opts.timeoutMs);
    timeoutTimer.unref();

    const onAbort = (): void => {
      terminate('cancelled');
    };
    if (opts.signal !== undefined) {
      if (opts.signal.aborted) terminate('cancelled');
      else opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= opts.maxStdoutBytes) stdoutChunks.push(chunk);
      else {
        const keep = chunk.subarray(
          0,
          Math.max(0, opts.maxStdoutBytes - (stdoutBytes - chunk.length)),
        );
        if (keep.length > 0) stdoutChunks.push(keep);
        terminate('output-limit');
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= opts.maxStderrBytes) stderrChunks.push(chunk);
      else {
        const keep = chunk.subarray(
          0,
          Math.max(0, opts.maxStderrBytes - (stderrBytes - chunk.length)),
        );
        if (keep.length > 0) stderrChunks.push(keep);
        terminate('output-limit');
      }
    });
    child.on('error', (err: Error) => {
      spawnError = err.message;
      if (failure === 'exit') failure = 'spawn-error';
    });
    child.on('close', (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      if (graceTimer !== undefined) clearTimeout(graceTimer);
      if (opts.signal !== undefined) opts.signal.removeEventListener('abort', onAbort);
      resolvePromise({
        kind: failure,
        exitCode,
        signal,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks),
        ...(spawnError !== undefined ? { errorMessage: spawnError } : {}),
      });
    });
  });
}

// ---------------------------------------------------------------- schema

const nonNegInt = z.number().int().min(0);
const nullableString = z.string().nullable();

export const rungDoctorSchema = z.strictObject({
  app: z.unknown().nullable(),
  canonical_version: z.number().int().min(1),
  command: z.literal('doctor'),
  formats: z.array(
    z.strictObject({
      built: z.boolean(),
      extensions: z.array(z.string()),
      id: z.string().min(1),
      name: z.string().min(1),
    }),
  ),
  model_version: z.number().int().min(1),
  network: z.boolean(),
  parts: z.strictObject({
    comparison: z.boolean(),
    'cross-reference': z.boolean(),
    drawing: z.boolean(),
  }),
  roles: z.unknown().nullable(),
  rung: z.string().min(1),
  terminal: z.strictObject({
    color: z.boolean(),
    is_terminal: z.boolean(),
    unicode: z.boolean(),
  }),
  version: z.literal(1),
});
export type RungDoctor = z.infer<typeof rungDoctorSchema>;

export const rungErrorSchema = z.strictObject({
  error: z.strictObject({
    kind: z.string().min(1),
    message: z.string().min(1),
    next: nullableString,
  }),
  version: z.literal(1),
});
export type RungError = z.infer<typeof rungErrorSchema>;

const rungDiagnosticSchema = z.strictObject({
  code: z.string().min(1),
  location: z.strictObject({
    detail: nullableString,
    file: nullableString,
    line: z.number().int().nullable(),
    program: nullableString,
    routine: nullableString,
    rung: z.number().int().nullable(),
  }),
  message: z.string().min(1),
  severity: z.enum(['error', 'warning', 'info']),
});
export type RungDiagnostic = z.infer<typeof rungDiagnosticSchema>;

// Schema chi tiết model rung 0.1.0 (P6.8.2): tag/data type/add-on/task/
// module/program/routine/rung/instruction/operand đúng shape serde của
// model v1 (enum snake_case hoặc {other}, body empty/rungs/text/opaque).
// Trường lạ/thiếu/sai kiểu = INTAKE-E010, không vào snapshot viewer.

const configSchema = z.record(z.string(), z.string());

/** Enum serde có biến thể Other(String): "ladder" hoặc {other: "CFC"}. */
function enumOrOther<const T extends readonly [string, ...string[]]>(values: T) {
  return z.union([z.enum(values), z.strictObject({ other: z.string() })]);
}

const opaqueBlockSchema = z.strictObject({
  kind: z.string(),
  reason: z.enum(['unsupported', 'protected', 'not_series_parallel', 'unrecognised']),
  text: z.string(),
});

export interface RungTag {
  address: string | null;
  alias_for: string | null;
  comments: Array<[string, string]>;
  config: Record<string, string>;
  constant: boolean;
  data_type: string;
  description: string | null;
  dimensions: string | null;
  external_access: string | null;
  initial_value: string | null;
  kind: 'base' | 'alias' | 'produced' | 'consumed' | { other: string };
  members: RungTag[];
  name: string;
  safety: boolean;
  usage:
    | 'unspecified'
    | 'global'
    | 'local'
    | 'input'
    | 'output'
    | 'in_out'
    | 'static'
    | 'temp'
    | 'constant'
    | 'return'
    | 'external'
    | 'member'
    | { other: string };
}

const rungTagSchema: z.ZodType<RungTag> = z.lazy(() =>
  z.strictObject({
    address: nullableString,
    alias_for: nullableString,
    comments: z.array(z.tuple([z.string(), z.string()])),
    config: configSchema,
    constant: z.boolean(),
    data_type: z.string(),
    description: nullableString,
    dimensions: nullableString,
    external_access: nullableString,
    initial_value: nullableString,
    kind: enumOrOther(['base', 'alias', 'produced', 'consumed']),
    members: z.array(rungTagSchema),
    name: z.string().min(1),
    safety: z.boolean(),
    usage: enumOrOther([
      'unspecified',
      'global',
      'local',
      'input',
      'output',
      'in_out',
      'static',
      'temp',
      'constant',
      'return',
      'external',
      'member',
    ]),
  }),
);

export type RungNode =
  { series: RungNode[] } | { parallel: RungNode[] } | { instruction: RungInstruction };

export interface RungOperand {
  access: 'unknown' | 'read' | 'write' | 'read_write';
  direction: 'unknown' | 'input' | 'output' | 'in_out';
  kind: 'unknown' | 'tag' | 'literal' | 'expression' | 'placeholder' | 'name';
  label: string | null;
  negated: boolean;
  pin: string | null;
  shown: string | null;
  value: 'empty' | { text: string } | { power: RungNode };
}

export interface RungInstruction {
  attrs: Record<string, string>;
  canonical: string | null;
  instance: string | null;
  mnemonic: string;
  operands: RungOperand[];
  role: 'condition' | 'action' | 'block';
  symbol:
    | 'box'
    | 'inline'
    | 'jump'
    | 'label'
    | 'return'
    | { contact: { edge: 'none' | 'rising' | 'falling'; negated: boolean } }
    | {
        coil: {
          edge: 'none' | 'rising' | 'falling';
          latch: 'none' | 'set' | 'reset';
          negated: boolean;
        };
      };
}

const rungNodeSchema: z.ZodType<RungNode> = z.lazy(() =>
  z.union([
    z.strictObject({ series: z.array(rungNodeSchema) }),
    z.strictObject({ parallel: z.array(rungNodeSchema) }),
    z.strictObject({ instruction: rungInstructionSchema }),
  ]),
);

const rungOperandSchema: z.ZodType<RungOperand> = z.lazy(() =>
  z.strictObject({
    access: z.enum(['unknown', 'read', 'write', 'read_write']),
    direction: z.enum(['unknown', 'input', 'output', 'in_out']),
    kind: z.enum(['unknown', 'tag', 'literal', 'expression', 'placeholder', 'name']),
    label: nullableString,
    negated: z.boolean(),
    pin: nullableString,
    shown: nullableString,
    value: z.union([
      z.literal('empty'),
      z.strictObject({ text: z.string() }),
      z.strictObject({ power: rungNodeSchema }),
    ]),
  }),
);

const rungInstructionSchema: z.ZodType<RungInstruction> = z.lazy(() =>
  z.strictObject({
    attrs: configSchema,
    canonical: nullableString,
    instance: nullableString,
    mnemonic: z.string().min(1),
    operands: z.array(rungOperandSchema),
    role: z.enum(['condition', 'action', 'block']),
    symbol: z.union([
      z.enum(['box', 'inline', 'jump', 'label', 'return']),
      z.strictObject({
        contact: z.strictObject({
          edge: z.enum(['none', 'rising', 'falling']),
          negated: z.boolean(),
        }),
      }),
      z.strictObject({
        coil: z.strictObject({
          edge: z.enum(['none', 'rising', 'falling']),
          latch: z.enum(['none', 'set', 'reset']),
          negated: z.boolean(),
        }),
      }),
    ]),
  }),
);

const rungNetworkSchema = z.strictObject({
  comment: nullableString,
  content: z.union([
    z.strictObject({ ladder: rungNodeSchema }),
    z.strictObject({
      text: z.strictObject({
        language: enumOrOther([
          'ladder',
          'structured_text',
          'function_block',
          'sequential_chart',
          'instruction_list',
        ]),
        lines: z.array(z.string()),
      }),
    }),
    z.strictObject({ opaque: opaqueBlockSchema }),
  ]),
  edit_state: nullableString,
  label: nullableString,
  number: nonNegInt,
  source_id: nullableString,
  title: nullableString,
});
export type RungNetwork = z.infer<typeof rungNetworkSchema>;

const routineBodySchema = z.union([
  z.literal('empty'),
  z.strictObject({ text: z.array(z.string()) }),
  z.strictObject({ rungs: z.array(rungNetworkSchema) }),
  z.strictObject({ opaque: opaqueBlockSchema }),
]);

const rungRoutineSchema = z.strictObject({
  body: routineBodySchema,
  config: configSchema,
  declaration: nullableString,
  description: nullableString,
  folder: nullableString,
  kind: enumOrOther(['routine', 'action', 'method', 'property_get', 'property_set', 'transition']),
  language: enumOrOther([
    'ladder',
    'structured_text',
    'function_block',
    'sequential_chart',
    'instruction_list',
  ]),
  name: z.string().min(1),
  pending_edits: z.boolean(),
  safety: z.boolean(),
  signature: nullableString,
  source_language: nullableString,
});
export type RungRoutine = z.infer<typeof rungRoutineSchema>;

const rungProgramSchema = z.strictObject({
  children: z.array(z.string()),
  config: configSchema,
  declaration: nullableString,
  description: nullableString,
  disabled: z.boolean(),
  fault_routine: nullableString,
  folder: nullableString,
  kind: enumOrOther([
    'program',
    'function_block',
    'function',
    'organization_block',
    'data_block',
    'equipment_phase',
    'sequence',
    'interface',
  ]),
  main_routine: nullableString,
  name: z.string().min(1),
  // skip_serializing_if false trong model rung: chỉ xuất hiện khi true.
  qualified_only: z.boolean().optional(),
  routines: z.array(rungRoutineSchema),
  safety: z.boolean(),
  signature: nullableString,
  tags: z.array(rungTagSchema),
});
export type RungProgram = z.infer<typeof rungProgramSchema>;

const rungDataTypeSchema = z.strictObject({
  base_type: nullableString,
  config: configSchema,
  declaration: nullableString,
  description: nullableString,
  kind: enumOrOther(['struct', 'enum', 'alias', 'union', 'string']),
  members: z.array(rungTagSchema),
  name: z.string().min(1),
  safety: z.boolean(),
});

const rungAddOnSchema = z.strictObject({
  config: configSchema,
  description: nullableString,
  local_tags: z.array(rungTagSchema),
  name: z.string().min(1),
  parameters: z.array(rungTagSchema),
  protected: z.boolean(),
  revision: nullableString,
  routines: z.array(rungRoutineSchema),
  safety: z.boolean(),
  signature: nullableString,
  vendor: nullableString,
});

const rungTaskSchema = z.strictObject({
  config: configSchema,
  description: nullableString,
  inhibited: z.boolean(),
  kind: enumOrOther(['continuous', 'periodic', 'event']),
  name: z.string().min(1),
  priority: nullableString,
  programs: z.array(z.string()),
  rate: nullableString,
  safety: z.boolean(),
  watchdog: nullableString,
});

const rungModuleSchema = z.strictObject({
  catalog_number: nullableString,
  config: configSchema,
  description: nullableString,
  inhibited: z.boolean(),
  name: z.string().min(1),
  parent: nullableString,
  revision: nullableString,
});

export const rungOpenSchema = z.strictObject({
  command: z.literal('open'),
  counts: z.strictObject({
    add_ons: nonNegInt,
    data_types: nonNegInt,
    diagnostics: z.strictObject({
      error: nonNegInt,
      info: nonNegInt,
      warning: nonNegInt,
    }),
    modules: nonNegInt,
    programs: nonNegInt,
    routines: nonNegInt,
    rungs: nonNegInt,
    tags: nonNegInt,
    tasks: nonNegInt,
    text_lines: nonNegInt,
  }),
  facts: z.array(
    z.strictObject({
      label: z.string().min(1),
      origin: nullableString,
      source: nullableString,
      value: z.string(),
    }),
  ),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  project: z.strictObject({
    controller: z.strictObject({
      add_ons: z.array(rungAddOnSchema),
      config: configSchema,
      data_types: z.array(rungDataTypeSchema),
      description: nullableString,
      modules: z.array(rungModuleSchema),
      name: z.string(),
      processor: nullableString,
      programs: z.array(rungProgramSchema),
      revision: nullableString,
      safety_signature: nullableString,
      tags: z.array(rungTagSchema),
      tasks: z.array(rungTaskSchema),
    }),
    diagnostics: z.array(rungDiagnosticSchema),
    model_version: z.number().int().min(1),
    source: z.strictObject({
      convention: z.enum(['rockwell', 'iec', 'siemens']),
      dates: z.array(z.unknown()),
      export: z.union([z.literal('full'), z.strictObject({ partial: z.string() })]),
      file_name: nullableString,
      format: enumOrOther([
        'unknown',
        'rockwell_l5x',
        'rockwell_acd',
        'plcopen_xml',
        'twincat',
        'siemens_simatic_ml',
        'siemens_source',
        'rung_json',
      ]),
      omitted: z.strictObject({
        tag_values: nonNegInt,
        timestamps: nonNegInt,
      }),
      properties: z.record(z.string(), z.string()),
      reader: z.string(),
      schema_version: nullableString,
      software: nullableString,
      software_version: nullableString,
    }),
  }),
  version: z.literal(1),
});
export type RungOpen = z.infer<typeof rungOpenSchema>;

/** Parse JSON stdout sidecar theo schema; lỗi → Diagnostic INTAKE-E010
 * nêu vị trí trường lệch (không nuốt, không mặc định che lấp). */
export function parseSidecarJson<T>(
  stdout: Buffer,
  schema: z.ZodType<T>,
  what: string,
): { ok: true; value: T } | { ok: false; diagnostic: Diagnostic } {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout.toString('utf8')) as unknown;
  } catch (err) {
    return {
      ok: false,
      diagnostic: intakeDiag(
        'INTAKE-E010',
        `${what}: stdout sidecar không phải JSON (${err instanceof Error ? err.message : String(err)})`,
      ),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      diagnostic: intakeDiag('INTAKE-E010', `${what}: JSON sidecar sai schema — ${issues}`),
    };
  }
  return { ok: true, value: parsed.data };
}

/** Map diagnostic rung → INTAKE-* giữ nguyên mã + message gốc. */
export function mapRungDiagnostic(d: RungDiagnostic): Diagnostic {
  const code =
    d.code === 'protected-routine' || d.code === 'protected-blocks'
      ? 'INTAKE-W001'
      : d.code === 'saved-state-only'
        ? 'INTAKE-W002'
        : d.severity === 'error'
          ? 'INTAKE-E014'
          : d.severity === 'warning'
            ? 'INTAKE-W004'
            : 'INTAKE-I001';
  const where = [d.location.program, d.location.routine, d.location.file]
    .filter((v): v is string => v !== null && v !== '')
    .join(' / ');
  return intakeDiag(
    code,
    `[rung:${d.code}] ${d.message}${where !== '' ? ` (${where})` : ''}`,
    d.location.file ?? undefined,
  );
}

export interface MappedRungOpen {
  counts: IntakeCounts;
  facts: IntakeFact[];
  fingerprint: string;
  modelVersion: number;
  protectedBlocks: number;
  diagnostics: Diagnostic[];
}

/** Map JSON open đã qua schema → model trung lập; đối chiếu chéo counts với
 * model thật — lệch là E010. Định nghĩa đếm đo trên rung thật S3/probe
 * (gate P6.8.1): tags = controller.tags + Σ program.tags, rungs =
 * Σ body.rungs, modules/tasks/add_ons/data_types = độ dài mảng tương ứng.
 * text_lines KHÔNG đối chiếu: probe thật counts 57 trong khi Σ body.text
 * = 51 (gồm dòng khai báo), chưa có định nghĩa suy ra được từ model.
 * Kết quả counts không chứa logic; snapshot viewer dựng riêng ở viewer.ts. */
export function mapRungOpen(
  open: RungOpen,
): { ok: true; value: MappedRungOpen } | { ok: false; diagnostic: Diagnostic } {
  const controller = open.project.controller;
  const programs = controller.programs;
  const routineCount = programs.reduce((n, p) => n + p.routines.length, 0);
  const tagCount = controller.tags.length + programs.reduce((n, p) => n + p.tags.length, 0);
  const rungCount = programs.reduce(
    (n, p) =>
      n +
      p.routines.reduce(
        (m, r) => m + (typeof r.body === 'object' && 'rungs' in r.body ? r.body.rungs.length : 0),
        0,
      ),
    0,
  );
  const diagCounts = { error: 0, warning: 0, info: 0 };
  for (const d of open.project.diagnostics) diagCounts[d.severity] += 1;
  const mismatches: string[] = [];
  if (open.counts.programs !== programs.length) {
    mismatches.push(
      `counts.programs=${String(open.counts.programs)} != programs=${String(programs.length)}`,
    );
  }
  if (open.counts.data_types !== open.project.controller.data_types.length) {
    mismatches.push(
      `counts.data_types=${String(open.counts.data_types)} != data_types=${String(open.project.controller.data_types.length)}`,
    );
  }
  if (open.counts.routines !== routineCount) {
    mismatches.push(
      `counts.routines=${String(open.counts.routines)} != routines=${String(routineCount)}`,
    );
  }
  if (open.counts.tags !== tagCount) {
    mismatches.push(`counts.tags=${String(open.counts.tags)} != tags=${String(tagCount)}`);
  }
  if (open.counts.rungs !== rungCount) {
    mismatches.push(`counts.rungs=${String(open.counts.rungs)} != rungs=${String(rungCount)}`);
  }
  if (open.counts.modules !== controller.modules.length) {
    mismatches.push(
      `counts.modules=${String(open.counts.modules)} != modules=${String(controller.modules.length)}`,
    );
  }
  if (open.counts.tasks !== controller.tasks.length) {
    mismatches.push(
      `counts.tasks=${String(open.counts.tasks)} != tasks=${String(controller.tasks.length)}`,
    );
  }
  if (open.counts.add_ons !== controller.add_ons.length) {
    mismatches.push(
      `counts.add_ons=${String(open.counts.add_ons)} != add_ons=${String(controller.add_ons.length)}`,
    );
  }
  for (const sev of ['error', 'warning', 'info'] as const) {
    if (open.counts.diagnostics[sev] !== diagCounts[sev]) {
      mismatches.push(
        `counts.diagnostics.${sev}=${String(open.counts.diagnostics[sev])} != diagnostics=${String(diagCounts[sev])}`,
      );
    }
  }
  if (mismatches.length > 0) {
    return {
      ok: false,
      diagnostic: intakeDiag(
        'INTAKE-E010',
        `rung open: counts không khớp model — ${mismatches.join('; ')}`,
      ),
    };
  }
  // Đếm routine chứa protected (body opaque hoặc rung opaque, program +
  // add-on; gate P6.8.1: 2 routine protected cùng program phải ra 2;
  // gate P6.8.2: rung-level/add-on không được đếm thiếu). Khớp
  // coverage.protectedBlocks của viewer.
  const routineProtected = (r: RungRoutine): boolean => {
    if (typeof r.body !== 'object') return false;
    if ('opaque' in r.body) return r.body.opaque.reason === 'protected';
    if ('rungs' in r.body) {
      return r.body.rungs.some(
        (rung) => 'opaque' in rung.content && rung.content.opaque.reason === 'protected',
      );
    }
    return false;
  };
  const protectedBlocks =
    programs.reduce((n, p) => n + p.routines.filter(routineProtected).length, 0) +
    controller.add_ons.reduce(
      (n, a) =>
        n +
        (a.protected
          ? Math.max(a.routines.filter(routineProtected).length, a.routines.length > 0 ? a.routines.length : 0)
          : a.routines.filter(routineProtected).length),
      0,
    );
  return {
    ok: true,
    value: {
      counts: {
        programs: open.counts.programs,
        dataTypes: open.counts.data_types,
        tags: open.counts.tags,
        routines: open.counts.routines,
        rungs: open.counts.rungs,
        textLines: open.counts.text_lines,
        modules: open.counts.modules,
        tasks: open.counts.tasks,
        addOns: open.counts.add_ons,
        diagnostics: { ...open.counts.diagnostics },
      },
      facts: open.facts.map((f) => ({ label: f.label, value: f.value })),
      fingerprint: open.fingerprint,
      modelVersion: open.project.model_version,
      protectedBlocks,
      diagnostics: open.project.diagnostics.map(mapRungDiagnostic),
    },
  };
}
