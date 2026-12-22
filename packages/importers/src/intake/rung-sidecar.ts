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

export type SidecarFailureKind =
  | 'exit'
  | 'timeout'
  | 'cancelled'
  | 'output-limit'
  | 'spawn-error';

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
export function runSidecar(
  binaryPath: string,
  opts: SidecarRunOptions,
): Promise<SidecarRunResult> {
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
      graceTimer = setTimeout(() => { killTree(child, true); }, killGraceMs);
      graceTimer.unref();
    };

    const timeoutTimer = setTimeout(() => { terminate('timeout'); }, opts.timeoutMs);
    timeoutTimer.unref();

    const onAbort = (): void => { terminate('cancelled'); };
    if (opts.signal !== undefined) {
      if (opts.signal.aborted) terminate('cancelled');
      else opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes <= opts.maxStdoutBytes) stdoutChunks.push(chunk);
      else {
        const keep = chunk.subarray(0, Math.max(0, opts.maxStdoutBytes - (stdoutBytes - chunk.length)));
        if (keep.length > 0) stdoutChunks.push(keep);
        terminate('output-limit');
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= opts.maxStderrBytes) stderrChunks.push(chunk);
      else {
        const keep = chunk.subarray(0, Math.max(0, opts.maxStderrBytes - (stderrBytes - chunk.length)));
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

const routineBodySchema = z.union([
  z.strictObject({ text: z.array(z.unknown()) }),
  z.strictObject({ rungs: z.array(z.unknown()) }),
  z.strictObject({
    opaque: z.strictObject({
      kind: z.string(),
      reason: z.string(),
      text: z.string(),
    }),
  }),
]);

const rungRoutineSchema = z.strictObject({
  body: routineBodySchema,
  config: z.record(z.string(), z.unknown()),
  declaration: z.unknown().nullable(),
  description: nullableString,
  folder: nullableString,
  kind: z.string().min(1),
  language: z.string(),
  name: z.string().min(1),
  pending_edits: z.boolean(),
  safety: z.boolean(),
  signature: z.unknown().nullable(),
  source_language: z.string(),
});

const rungProgramSchema = z.strictObject({
  children: z.array(z.unknown()),
  config: z.record(z.string(), z.unknown()),
  declaration: z.unknown().nullable(),
  description: nullableString,
  disabled: z.boolean(),
  fault_routine: nullableString,
  folder: nullableString,
  kind: z.string().min(1),
  main_routine: nullableString,
  name: z.string().min(1),
  routines: z.array(rungRoutineSchema),
  safety: z.boolean(),
  signature: z.unknown().nullable(),
  tags: z.array(z.unknown()),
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
      add_ons: z.array(z.unknown()),
      config: z.record(z.string(), z.unknown()),
      data_types: z.array(z.unknown()),
      description: nullableString,
      modules: z.array(z.unknown()),
      name: z.string(),
      processor: nullableString,
      programs: z.array(rungProgramSchema),
      revision: nullableString,
      safety_signature: z.unknown().nullable(),
      tags: z.array(z.unknown()),
      tasks: z.array(z.unknown()),
    }),
    diagnostics: z.array(rungDiagnosticSchema),
    model_version: z.number().int().min(1),
    source: z.strictObject({
      convention: z.string(),
      dates: z.array(z.unknown()),
      export: z.string(),
      file_name: z.string(),
      format: z.union([z.string(), z.strictObject({ other: z.string() })]),
      omitted: z.strictObject({
        tag_values: nonNegInt,
        timestamps: nonNegInt,
      }),
      properties: z.record(z.string(), z.string()),
      reader: z.string(),
      schema_version: z.unknown().nullable(),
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
 * Không đưa logic routine/protected vào kết quả. */
export function mapRungOpen(
  open: RungOpen,
): { ok: true; value: MappedRungOpen } | { ok: false; diagnostic: Diagnostic } {
  const controller = open.project.controller;
  const programs = controller.programs;
  const routineCount = programs.reduce((n, p) => n + p.routines.length, 0);
  const tagCount =
    controller.tags.length + programs.reduce((n, p) => n + p.tags.length, 0);
  const rungCount = programs.reduce(
    (n, p) =>
      n + p.routines.reduce((m, r) => m + ('rungs' in r.body ? r.body.rungs.length : 0), 0),
    0,
  );
  const diagCounts = { error: 0, warning: 0, info: 0 };
  for (const d of open.project.diagnostics) diagCounts[d.severity] += 1;
  const mismatches: string[] = [];
  if (open.counts.programs !== programs.length) {
    mismatches.push(`counts.programs=${String(open.counts.programs)} != programs=${String(programs.length)}`);
  }
  if (open.counts.data_types !== open.project.controller.data_types.length) {
    mismatches.push(
      `counts.data_types=${String(open.counts.data_types)} != data_types=${String(open.project.controller.data_types.length)}`,
    );
  }
  if (open.counts.routines !== routineCount) {
    mismatches.push(`counts.routines=${String(open.counts.routines)} != routines=${String(routineCount)}`);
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
  // Đếm routine opaque, không đếm program chứa chúng (gate P6.8.1:
  // 2 routine protected trong cùng program phải ra 2).
  const protectedBlocks = programs.reduce(
    (n, p) => n + p.routines.filter((r) => 'opaque' in r.body).length,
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
