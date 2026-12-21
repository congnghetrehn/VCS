// Lệnh `vcs verify library|preview|copy|sequences` — @vcs/cli
// (M6 §9.1 P6.3.1 + §9.4 P6.3.2). Parity API /api/v1/verify/*: cùng
// ScenarioProjectLibrary/SequenceService.
// Exit 0 ok, 2 lỗi nghiệp vụ VF-*/SEQ-*/unbound, 3 sai tham số.
// Copy ghi audit verify.scenario.copied vào store dự án (actor cli).

import { statSync } from 'node:fs';
import { GS_CASES, formatDiagnostic, type GsCase } from '@vcs/schemas';
import { SequenceService, SequenceServiceError } from '@vcs/server';
import { ScenarioLibraryError, ScenarioProjectLibrary } from '@vcs/testing';
import { StoreRepo, openStore } from '@vcs/store';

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
