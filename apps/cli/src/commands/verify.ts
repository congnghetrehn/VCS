// Lệnh `vcs verify library|preview|copy|sequences|generate|coverage` —
// @vcs/cli (M6 §9.1 P6.3.1 + §9.4 P6.3.2 + §9.2/§9.5 P6.3.3). Parity
// API /api/v1/verify/*: cùng ScenarioProjectLibrary/SequenceService/
// VerifyService.
// Exit 0 ok, 2 lỗi nghiệp vụ VF-*/SEQ-*/unbound, 3 sai tham số.
// Copy ghi audit verify.scenario.copied vào store dự án (actor cli).

import { statSync, writeFileSync } from 'node:fs';
import { GS_CASES, formatDiagnostic, generateOptionsSchema, type GsCase } from '@vcs/schemas';
import { BuilderService, BuilderServiceError, RunStoreService, SequenceService, SequenceServiceError, VerifyService, VerifyServiceError, coverageToXlsx } from '@vcs/server';
import { ScenarioLibraryError, ScenarioProjectLibrary, coverageToCsv, gateExitCode } from '@vcs/testing';
import { ArtifactStore, StoreRepo, openStore } from '@vcs/store';

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function auditCli(dir: string, action: string, entity: string, detail: unknown): boolean {
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs verify: không mở được store dự án để ghi audit: ${err instanceof Error ? err.message : String(err)}`,
    );
    return false;
  }
  try {
    new StoreRepo(store.driver).appendAudit({
      actor: 'cli',
      role: 'engineer',
      action,
      entity,
      detail,
    });
    return true;
  } finally {
    store.close();
  }
}

export interface VerifyLibraryOptions {
  json?: boolean;
}

export function verifyLibraryCommand(
  dir: string | undefined,
  opts: VerifyLibraryOptions = {},
): number {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs verify library: dùng: vcs verify library <dir> [--json]');
    return 3;
  }
  const result = new ScenarioProjectLibrary(dir).library();
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const t of result.templates) {
      const state =
        t.unavailable !== undefined
          ? `chưa khả dụng (${t.unavailable.phase})`
          : `áp dụng ${String(t.applicableEquipment.length)} thiết bị`;
      console.log(
        `${t.id} v${String(t.version)} [${t.category}/${t.severity}/${t.source}] ${t.title.vi} — ${state}`,
      );
    }
    for (const s of result.sets) {
      console.log(`set ${s.id}: ${String(s.matchedTemplateIds.length)} template khớp`);
    }
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
  }
  return result.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
}

export interface VerifyPreviewOptions {
  equipment?: string;
  /** Template perSequence (GS): sequence cần preview (P6.3.2). */
  sequence?: string;
  param?: string[];
  json?: boolean;
}

/** Parse --param k=v theo kiểu khai báo của template (không đoán mơ hồ). */
function parseParams(
  lib: ScenarioProjectLibrary,
  templateId: string,
  raw: string[] | undefined,
): Record<string, boolean | number | string> | undefined {
  if (raw === undefined || raw.length === 0) return undefined;
  const template = lib.library().templates.find((t) => t.id === templateId);
  const declared = new Map((template?.parameters ?? []).map((p) => [p.name, p]));
  const out: Record<string, boolean | number | string> = {};
  for (const pair of raw) {
    const eq = pair.indexOf('=');
    if (eq <= 0) throw new Error(`--param '${pair}' phải dạng k=v`);
    const key = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    const decl = declared.get(key);
    if (decl === undefined) {
      // Tham số lạ để engine báo VF-E003 (exit 2), giữ nguyên chuỗi.
      out[key] = value;
      continue;
    }
    if (decl.type === 'number' || decl.type === 'integer') {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error(`--param ${key}=${value} phải là số`);
      out[key] = n;
    } else if (decl.type === 'boolean') {
      if (value !== 'true' && value !== 'false') {
        throw new Error(`--param ${key}=${value} phải là true|false`);
      }
      out[key] = value === 'true';
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function verifyPreviewCommand(
  dir: string | undefined,
  templateId: string | undefined,
  opts: VerifyPreviewOptions = {},
): number {
  if (dir === undefined || templateId === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify preview: dùng: vcs verify preview <dir> <templateId> --equipment <id> [--param k=v] [--json]',
    );
    return 3;
  }
  const lib = new ScenarioProjectLibrary(dir);
  let params: Record<string, boolean | number | string> | undefined;
  try {
    params = parseParams(lib, templateId, opts.param);
  } catch (err) {
    console.error(`vcs verify preview: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  try {
    const result = lib.preview({
      templateId,
      ...(opts.equipment !== undefined ? { equipmentId: opts.equipment } : {}),
      ...(opts.sequence !== undefined ? { sequenceId: opts.sequence } : {}),
      ...(params !== undefined ? { params } : {}),
    });
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.tests.length > 0) {
      console.log(result.yaml);
      for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    } else {
      for (const u of result.unbound) console.error(`UNBOUND ${u.code}: ${u.reason}`);
      for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    }
    // Diagnostic lỗi (vd VF-E008 expand không qua loader) là exit 2 kể cả
    // khi còn test khác — không báo thành công một phần im lặng.
    if (result.diagnostics.some((d) => d.severity === 'error')) return 2;
    return result.tests.length > 0 ? 0 : 2;
  } catch (err) {
    if (err instanceof ScenarioLibraryError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

export interface VerifyCopyOptions {
  id?: string;
  etag?: string;
  json?: boolean;
}

export function verifyCopyCommand(
  dir: string | undefined,
  templateId: string | undefined,
  opts: VerifyCopyOptions = {},
): number {
  if (dir === undefined || templateId === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify copy: dùng: vcs verify copy <dir> <templateId> [--id <newId>] [--etag <etag>] [--json]',
    );
    return 3;
  }
  try {
    const result = new ScenarioProjectLibrary(dir).copy({
      templateId,
      ...(opts.id !== undefined ? { newId: opts.id } : {}),
      ...(opts.etag !== undefined ? { etag: opts.etag } : {}),
    });
    if (
      !auditCli(dir, 'verify.scenario.copied', `scenario:${result.id}`, {
        path: result.path,
        etag: result.etag,
        derivedFrom: result.derivedFrom,
      })
    ) {
      return 2;
    }
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `Đã sao chép ${templateId} → ${result.path} (id ${result.id}, etag ${result.etag.slice(0, 12)}…)`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof ScenarioLibraryError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

export interface VerifySequencesOptions {
  json?: boolean;
  case?: string;
}

/** `vcs verify sequences list <dir>` — parity GET /verify/sequences. */
export function verifySequencesListCommand(
  dir: string | undefined,
  opts: VerifySequencesOptions = {},
): number {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs verify sequences list: dùng: vcs verify sequences list <dir> [--json]');
    return 3;
  }
  const result = new SequenceService(dir).list();
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const seq of result.sequences) {
      console.log(
        `${seq.id} [${seq.path}] group ${seq.group.join(',')} start ${seq.startOrder.join(' → ')} stop ${seq.stopOrder.join(' → ')}${seq.materialPath !== undefined ? ` material ${seq.materialPath.join(' → ')}` : ''} bindings ${seq.bound ? 'có' : 'chưa (GS UNBOUND)'}`,
      );
    }
    if (result.sequences.length === 0) console.log('Chưa có sequence nào trong sequences/*.yaml');
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
  }
  return result.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
}

/** `vcs verify sequences validate <dir> [sequenceId]` — SEQ-* lỗi → exit 2. */
export function verifySequencesValidateCommand(
  dir: string | undefined,
  sequenceId: string | undefined,
  opts: VerifySequencesOptions = {},
): number {
  if (dir === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify sequences validate: dùng: vcs verify sequences validate <dir> [sequenceId] [--json]',
    );
    return 3;
  }
  const svc = new SequenceService(dir);
  try {
    const diagnostics =
      sequenceId === undefined ? svc.diagnostics() : svc.get(sequenceId).diagnostics;
    if (opts.json === true) {
      console.log(JSON.stringify({ sequenceId: sequenceId ?? null, diagnostics }, null, 2));
    } else if (diagnostics.length === 0) {
      console.log(
        sequenceId === undefined
          ? 'Sequence hợp lệ (không diagnostic SEQ-*)'
          : `Sequence ${sequenceId} hợp lệ (không diagnostic SEQ-*)`,
      );
    } else {
      for (const d of diagnostics) console.error(formatDiagnostic(d));
    }
    return diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
  } catch (err) {
    if (err instanceof SequenceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

/** `vcs verify sequences preview <dir> <id> [--case GS-01]` — ma trận GS. */
export function verifySequencesPreviewCommand(
  dir: string | undefined,
  sequenceId: string | undefined,
  opts: VerifySequencesOptions = {},
): number {
  if (dir === undefined || sequenceId === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify sequences preview: dùng: vcs verify sequences preview <dir> <sequenceId> [--case GS-01] [--json]',
    );
    return 3;
  }
  if (opts.case !== undefined && !(GS_CASES as readonly string[]).includes(opts.case)) {
    console.error(`vcs verify sequences preview: --case phải là ${GS_CASES.join('|')}`);
    return 3;
  }
  try {
    const result = new SequenceService(dir).preview(sequenceId, opts.case as GsCase | undefined);
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      for (const c of result.cases) {
        if (c.status === 'generated') {
          console.log(`# ${c.case} generated: ${c.tests.map((t) => t.id).join(', ')}`);
          console.log(c.yaml);
        } else if (c.status === 'na') {
          console.log(`${c.case} N/A: ${c.reason ?? ''}`);
        } else {
          console.error(`${c.case} UNBOUND ${c.code ?? 'SEQ-W001'}: ${c.reason ?? ''}`);
        }
      }
      for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    }
    if (result.diagnostics.some((d) => d.severity === 'error')) return 2;
    return result.cases.some((c) => c.status === 'unbound') ? 2 : 0;
  } catch (err) {
    if (err instanceof SequenceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

// --- P6.3.3: generate + coverage (parity VerifyService) ---

export interface VerifyGenerateOptions {
  templates?: string;
  equipment?: string;
  sequences?: string;
  ce?: boolean;
  sets?: string;
  dedupe?: string;
  destination?: string;
  check?: boolean;
  apply?: boolean;
  yes?: boolean;
  overwrite?: string;
  delete?: string;
  json?: boolean;
}

function csvList(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const list = value.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  return list.length > 0 ? list : undefined;
}

/**
 * `vcs verify generate <dir> [--check] [--apply --yes] ...` — preview
 * mặc định; --check drift exit 2; apply cần --yes + tick
 * --overwrite/--delete đúng danh sách (Q1), còn skipped exit 2.
 */
export function verifyGenerateCommand(
  dir: string | undefined,
  opts: VerifyGenerateOptions = {},
): number {
  if (dir === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify generate: dùng: vcs verify generate <dir> [--templates a,b] [--equipment a,b] [--sequences a,b] [--no-ce] [--sets a,b] [--dedupe skipExact|keep] [--destination generated|manual] [--check] [--apply --yes] [--overwrite p1,p2] [--delete p1,p2] [--json]',
    );
    return 3;
  }
  if (opts.dedupe !== undefined && opts.dedupe !== 'skipExact' && opts.dedupe !== 'keep') {
    console.error('vcs verify generate: --dedupe phải là skipExact|keep');
    return 3;
  }
  if (
    opts.destination !== undefined &&
    opts.destination !== 'generated' &&
    opts.destination !== 'manual'
  ) {
    console.error('vcs verify generate: --destination phải là generated|manual');
    return 3;
  }
  if (opts.apply === true && opts.yes !== true) {
    console.error('vcs verify generate: --apply cần --yes xác nhận (tick ghi đè/xóa qua --overwrite/--delete)');
    return 3;
  }
  const svc = new VerifyService(dir);
  try {
    if (opts.check === true) {
      const result = svc.check();
      if (opts.json === true) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        for (const item of result.drift) {
          console.log(`${item.status} ${item.path}${item.reason !== undefined ? ` — ${item.reason}` : ''}`);
        }
        for (const d of result.diagnostics) console.error(formatDiagnostic(d));
      }
      if (result.diagnostics.some((d) => d.severity === 'error')) return 2;
      return result.drift.some((d) => d.status !== 'unchanged') ? 2 : 0;
    }
    const deletePaths = csvList(opts.delete) ?? [];
    const options = generateOptionsSchema.parse({
      sources: {
        templates: opts.templates !== 'none',
        sequences: opts.sequences !== 'none',
        ce: opts.ce !== false,
      },
      ...(csvList(opts.templates) !== undefined && opts.templates !== 'none'
        ? { templateIds: csvList(opts.templates) }
        : {}),
      ...(csvList(opts.equipment) !== undefined
        ? { equipmentIds: csvList(opts.equipment) }
        : {}),
      ...(csvList(opts.sequences) !== undefined && opts.sequences !== 'none'
        ? { sequenceIds: csvList(opts.sequences) }
        : {}),
      ...(csvList(opts.sets) !== undefined ? { sets: csvList(opts.sets) } : {}),
      ...(opts.dedupe !== undefined ? { dedupe: opts.dedupe } : {}),
      ...(opts.destination !== undefined ? { destination: opts.destination } : {}),
      deletePaths,
    });
    const preview = svc.preview(options);
    if (opts.apply !== true) {
      if (opts.json === true) {
        console.log(JSON.stringify(preview, null, 2));
      } else {
        for (const file of preview.files) {
          console.log(
            `${file.status} ${file.path} (${String(file.testIds.length)} test${file.reason !== undefined ? ` — ${file.reason}` : ''})`,
          );
        }
        for (const u of preview.unbound) {
          console.error(`UNBOUND ${u.code} ${u.subject}: ${u.reason}`);
        }
        for (const delta of preview.coverageDelta) {
          if (delta.afterProjected !== delta.beforeProjected) {
            console.log(
              `coverage dự kiến ${delta.kind}: ${String(delta.beforeProjected)} → ${String(delta.afterProjected)}/${String(delta.total)}`,
            );
          }
        }
        for (const d of preview.diagnostics) console.error(formatDiagnostic(d));
        console.log(`token ${preview.token}`);
      }
      return preview.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
    }
    const result = svc.apply(
      options,
      preview.token,
      csvList(opts.overwrite) ?? [],
      deletePaths,
    );
    if (
      !auditCli(dir, 'verify.generate.applied', 'verify:generate', {
        written: result.written,
        deleted: result.deleted,
        skipped: result.skipped,
        manifestEtag: result.manifestEtag,
      })
    ) {
      return 2;
    }
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      for (const path of result.written) console.log(`written ${path}`);
      for (const path of result.deleted) console.log(`deleted ${path}`);
      for (const path of result.skipped) {
        console.error(`skipped (chưa tick) ${path}`);
      }
      for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    }
    if (result.diagnostics.some((d) => d.severity === 'error')) return 2;
    return result.skipped.length > 0 ? 2 : 0;
  } catch (err) {
    if (err instanceof VerifyServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

export interface VerifyCoverageOptions {
  json?: boolean;
  export?: string;
  out?: string;
}

/**
 * `vcs verify coverage <dir> [--json] [--export csv|xlsx --out file]` —
 * dưới ngưỡng chỉ cảnh báo VF-W003, exit 0 (Q3; cổng chặn P6.3.5).
 */
export async function verifyCoverageCommand(
  dir: string | undefined,
  opts: VerifyCoverageOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error(
      'vcs verify coverage: dùng: vcs verify coverage <dir> [--json] [--export csv|xlsx --out <file>]',
    );
    return 3;
  }
  if (opts.export !== undefined && opts.export !== 'csv' && opts.export !== 'xlsx') {
    console.error('vcs verify coverage: --export phải là csv|xlsx');
    return 3;
  }
  if (opts.export !== undefined && opts.out === undefined) {
    console.error('vcs verify coverage: --export cần --out <file>');
    return 3;
  }
  const svc = new VerifyService(dir);
  const report = svc.coverage();
  if (opts.export === 'csv' && opts.out !== undefined) {
    writeFileSync(opts.out, coverageToCsv(report.kinds), 'utf8');
    console.log(`Đã xuất ${opts.out}`);
  } else if (opts.export === 'xlsx' && opts.out !== undefined) {
    writeFileSync(opts.out, await coverageToXlsx(report));
    console.log(`Đã xuất ${opts.out}`);
  } else if (opts.json === true) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const kind of report.kinds) {
      if (kind.noData) {
        console.log(`${kind.kind}: noData (chưa khả dụng ${kind.unavailablePhase ?? ''})`);
      } else {
        console.log(
          `${kind.kind}: dự kiến ${String(kind.projected)}/${String(kind.total)} (${String(kind.projectedPct)}%) · chứng minh ${String(kind.proven)}/${String(kind.total)} (${String(kind.provenPct)}%)${kind.threshold !== undefined ? ` · ngưỡng ${String(kind.threshold)}%${kind.belowThreshold ? ' — DƯỚI NGƯỠNG (chỉ cảnh báo)' : ''}` : ''}`,
        );
      }
    }
    console.log(
      `bằng chứng: ${String(report.evidence.files)} file · PASS khớp ${String(report.evidence.passTests)} · stale ${String(report.evidence.staleTests)}`,
    );
  }
  for (const d of report.diagnostics) console.error(formatDiagnostic(d));
  return report.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
}

export interface VerifyBuilderOptions {
  json?: boolean;
}

/**
 * `vcs verify builder validate <dir> <file> [--json]` (P6.3.4):
 * parity POST /api/v1/verify/builder/validate — loader DSL M3 +
 * resolve tag/role/fault/binding. Exit 0 sạch (cảnh báo vẫn 0),
 * 2 diagnostic lỗi, 3 sai tham số.
 */
export function verifyBuilderValidateCommand(
  dir: string | undefined,
  file: string | undefined,
  opts: VerifyBuilderOptions = {},
): number {
  if (dir === undefined || !isDirectory(dir) || file === undefined || file === '') {
    console.error('vcs verify builder validate: dùng: vcs verify builder validate <dir> <file> [--json]');
    return 3;
  }
  // File tuyệt đối trong dir → tương đối; ngoài dir → lỗi tham số.
  let rel = file.replaceAll('\\', '/');
  const dirAbs = dir.replaceAll('\\', '/').replace(/\/$/, '');
  if (rel.startsWith(`${dirAbs}/`)) rel = rel.slice(dirAbs.length + 1);
  if (rel.startsWith('/') || rel.split('/').includes('..')) {
    console.error(`vcs verify builder validate: file '${file}' phải nằm trong thư mục dự án '${dir}'`);
    return 3;
  }
  try {
    const result = new BuilderService(dir).validateFile(rel);
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.diagnostics.length === 0) {
      console.log(`${rel}: hợp lệ (${result.testIds.join(', ')})`);
    } else {
      for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    }
    return result.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
  } catch (err) {
    if (err instanceof BuilderServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

// --- Runs/gate (P6.3.5, FR-510) ---

/** Mở RunStore dự án cho CLI (import legacy idempotent trước). */
export async function openCliRunStore(dir: string): Promise<{
  runStore: RunStoreService;
  close: () => void;
}> {
  const store = openStore(dir);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const holder: { current?: RunStoreService } = {};
  const verify = new VerifyService(dir, {
    evidenceProvider: () => (holder.current as RunStoreService).evidence(),
  });
  const runStore = new RunStoreService(dir, repo, artifacts, verify, {
    audit: (e) => {
      repo.appendAudit(e);
    },
  });
  holder.current = runStore;
  const imp = await runStore.importLegacy();
  for (const d of imp.diagnostics) console.error(formatDiagnostic(d));
  return { runStore, close: () => { store.close(); } };
}

export interface VerifyGateOptions {
  run?: string;
  json?: boolean;
  junit?: string;
}

function gateJUnit(gate: {
  verdict: string;
  items: { kind: string; key: string; status: string; reasons: string[] }[];
}): string {
  const esc = (t: string): string =>
    t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const failures = gate.items.filter((i) => i.status === 'fail').length;
  const cases = gate.items
    .map((i) => {
      const name = esc(`${i.kind}:${i.key}`);
      if (i.status === 'fail') {
        return `  <testcase classname="vcs-gate" name="${name}"><failure message="${esc(i.reasons.join('; '))}"/></testcase>`;
      }
      if (i.status === 'waived') {
        return `  <testcase classname="vcs-gate" name="${name}"><skipped message="waived"/></testcase>`;
      }
      return `  <testcase classname="vcs-gate" name="${name}"/>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="vcs-verify-gate" tests="${String(gate.items.length)}" failures="${String(failures)}">\n${cases}\n</testsuite>\n`;
}

/**
 * `vcs verify gate <dir> [--run <id>] [--json] [--junit <file>]` —
 * không --run: chạy requiredSets rồi đánh giá + persist verdict;
 * có --run: đánh giá run cũ không chạy sim. Exit 0 pass/warn/waived,
 * 2 block fail (FR-510), 3 lỗi chạy/tham số.
 */
export async function verifyGateCommand(
  dir: string | undefined,
  opts: VerifyGateOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs verify gate: dùng: vcs verify gate <dir> [--run <id>] [--json] [--junit <file>]');
    return 3;
  }
  let opened: Awaited<ReturnType<typeof openCliRunStore>>;
  try {
    opened = await openCliRunStore(dir);
  } catch (err) {
    console.error(`vcs verify gate: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  try {
    const { runStore } = opened;
    let gate;
    let runId: string;
    if (opts.run !== undefined) {
      gate = runStore.evaluateGate({
        runId: opts.run,
        auditActor: { actor: 'cli', role: 'engineer' },
      });
      runId = opts.run;
    } else {
      const config = runStore.dashboardConfig();
      const executed = await runStore.executeRun({
        setIds: config.coverage.gate.requiredSets,
        actor: 'cli',
        role: 'engineer',
        source: 'cli',
        gate: true,
      });
      gate = executed.gate as NonNullable<typeof executed.gate>;
      runId = executed.run.id;
    }
    if (opts.junit !== undefined) {
      writeFileSync(opts.junit, gateJUnit(gate), 'utf8');
    }
    if (opts.json === true) {
      console.log(JSON.stringify({ ...gate, runId }, null, 2));
    } else {
      console.log(`gate: ${gate.verdict} (mode ${gate.mode}) · run ${runId}`);
      for (const item of gate.items) {
        console.log(
          `  ${item.status} ${item.kind}:${item.key}${item.reasons.length > 0 ? ` — ${item.reasons.join('; ')}` : ''}` +
            (item.unbound.length > 0 ? ` · UNBOUND: ${item.unbound.join(', ')}` : '') +
            (item.skipped.length > 0 ? ` · SKIP: ${item.skipped.join(', ')}` : ''),
        );
      }
      for (const d of gate.diagnostics) console.error(formatDiagnostic(d));
    }
    return gateExitCode(gate.verdict);
  } catch (err) {
    if (err instanceof VerifyServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
    } else {
      console.error(`vcs verify gate: lỗi chạy: ${err instanceof Error ? err.message : String(err)}`);
    }
    return 3;
  } finally {
    opened.close();
  }
}

export interface VerifyCompareOptions {
  json?: boolean;
}

export async function verifyCompareCommand(
  dir: string | undefined,
  a: string | undefined,
  b: string | undefined,
  opts: VerifyCompareOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || a === undefined || b === undefined) {
    console.error('vcs verify compare: dùng: vcs verify compare <dir> <runA> <runB> [--json]');
    return 3;
  }
  let opened: Awaited<ReturnType<typeof openCliRunStore>>;
  try {
    opened = await openCliRunStore(dir);
  } catch (err) {
    console.error(`vcs verify compare: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  try {
    const result = opened.runStore.compare(a, b);
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `compare ${a} → ${b}: newFail ${String(result.counts.newFail)} · newPass ${String(result.counts.newPass)} · stillFail ${String(result.counts.stillFail)} · stillPass ${String(result.counts.stillPass)} · added ${String(result.counts.added)} · removed ${String(result.counts.removed)} · statusChanged ${String(result.counts.statusChanged)}`,
      );
      for (const row of result.rows.filter((r) => r.category !== 'stillPass')) {
        console.log(`  ${row.category} ${row.testId}: ${row.statusA ?? '-'} → ${row.statusB ?? '-'}`);
      }
      for (const m of result.metaDiff) console.log(`  meta ${m.field}: ${m.a} → ${m.b}`);
    }
    return 0;
  } catch (err) {
    if (err instanceof VerifyServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
    } else {
      console.error(`vcs verify compare: ${err instanceof Error ? err.message : String(err)}`);
    }
    return 3;
  } finally {
    opened.close();
  }
}

export interface VerifyRunsOptions {
  json?: boolean;
  limit?: string;
  set?: string;
}

export async function verifyRunsListCommand(
  dir: string | undefined,
  opts: VerifyRunsOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs verify runs list: dùng: vcs verify runs list <dir> [--set <id>] [--limit <n>] [--json]');
    return 3;
  }
  let opened: Awaited<ReturnType<typeof openCliRunStore>>;
  try {
    opened = await openCliRunStore(dir);
  } catch (err) {
    console.error(`vcs verify runs list: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  try {
    const page = opened.runStore.listRuns({
      kind: 'test',
      limit: Math.min(Math.max(Number(opts.limit ?? 20) || 20, 1), 500),
      ...(opts.set !== undefined ? { setId: opts.set } : {}),
    });
    if (opts.json === true) {
      console.log(JSON.stringify(page, null, 2));
    } else {
      for (const run of page.items) {
        const s = run.summary;
        console.log(
          `${run.id} ${run.status} ${run.started ?? ''} set=${(run.setIds ?? []).join(',') || '-'} ` +
            `pass=${String(s?.pass ?? 0)}/${String(s?.total ?? 0)}${run.gateVerdict !== undefined ? ` gate=${run.gateVerdict}` : ''} source=${run.source ?? 'live'}`,
        );
      }
      console.log(`tổng ${String(page.total)} run`);
    }
    return 0;
  } catch (err) {
    console.error(`vcs verify runs list: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  } finally {
    opened.close();
  }
}

export async function verifyRunsShowCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: VerifyRunsOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || id === undefined) {
    console.error('vcs verify runs show: dùng: vcs verify runs show <dir> <runId> [--json]');
    return 3;
  }
  let opened: Awaited<ReturnType<typeof openCliRunStore>>;
  try {
    opened = await openCliRunStore(dir);
  } catch (err) {
    console.error(`vcs verify runs show: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  try {
    const detail = opened.runStore.getRunDetail(id);
    if (opts.json === true) {
      console.log(JSON.stringify(detail, null, 2));
    } else {
      console.log(
        `${detail.run.id} ${detail.run.status} ${detail.run.started ?? ''} → ${detail.run.ended ?? ''} hash=${detail.run.resultsHash ?? '-'}`,
      );
      for (const t of detail.tests) {
        console.log(`  ${t.status} ${t.testId} sim=${String(t.simMs ?? 0)}ms wall=${String(t.wallMs ?? 0)}ms`);
      }
    }
    return 0;
  } catch (err) {
    if (err instanceof VerifyServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
    } else {
      console.error(`vcs verify runs show: ${err instanceof Error ? err.message : String(err)}`);
    }
    return 3;
  } finally {
    opened.close();
  }
}
