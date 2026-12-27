// Lệnh `vcs fat procedure validate|import`, `session list|show|export`,
// `punch list` — @vcs/cli (M6 §9.8/§9.10, P6.3.7 Q1–Q3=A). Parity API
// /api/v1/fat/*: cùng FatService. Exit 0 đạt, 2 validate/gate không
// đạt (FAT-*/PUN-*), 3 tham số/lỗi vận hành.

import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { formatDiagnostic, type FatImportMapping } from '@vcs/schemas';
import {
  BaselineService,
  FatService,
  FatServiceError,
  FileService,
  SourceService,
  VerifyService,
} from '@vcs/server';
import { ArtifactStore, StoreRepo, openStore } from '@vcs/store';

export const CLI_ACTOR = { actor: 'cli', role: 'engineer' as const };

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export async function withFat<T>(
  dir: string,
  command: string,
  fn: (fat: FatService) => Promise<T> | T,
): Promise<T | number> {
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs fat ${command}: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    const repo = new StoreRepo(store.driver);
    const artifacts = new ArtifactStore(store, repo);
    const fat = new FatService(dir, {
      repo,
      artifacts,
      files: new FileService(dir),
      baseline: new BaselineService(dir, repo, { artifacts }),
      verify: new VerifyService(dir),
      sources: new SourceService(dir),
    });
    return await fn(fat);
  } catch (err) {
    if (err instanceof FatServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    console.error(
      `vcs fat ${command}: lỗi chạy: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    store.close();
  }
}

export interface FatProcedureValidateOptions {
  json?: boolean;
}

export async function fatProcedureValidateCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: FatProcedureValidateOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs fat procedure validate: dùng: vcs fat procedure validate <dir> [procedureId] [--json]');
    return 3;
  }
  const result = await withFat(dir, 'procedure validate', (fat) => {
    const items = id !== undefined ? [fat.getProcedure(id)] : fat.listProcedures();
    const diagnostics = items.flatMap((i) => i.diagnostics);
    if (opts.json === true) {
      console.log(JSON.stringify({ items, diagnostics }, null, 2));
    } else if (items.length === 0) {
      console.log('Chưa có procedure nào trong fat/procedures/.');
    } else {
      for (const item of items) {
        console.log(
          `${item.id} v${String(item.version)} ${item.kind} — ${item.title} (${String(item.stepCount)} bước, hash ${item.hash.slice(0, 12)}…)`,
        );
      }
      for (const d of diagnostics) console.error(formatDiagnostic(d));
    }
    return diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
  });
  return typeof result === 'number' ? result : 3;
}

export interface FatProcedureImportOptions {
  id?: string;
  title?: string;
  kind?: string;
  mapping?: string;
  json?: boolean;
}

/** Mapping CLI dạng stepId=Mục,title=Hạng mục,instruction=Hướng dẫn… */
export function parseMappingArg(raw: string | undefined): FatImportMapping | undefined {
  if (raw === undefined) return undefined;
  const columns: Record<string, string> = {};
  for (const part of raw.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) return undefined;
    columns[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  if (columns['stepId'] === undefined || columns['title'] === undefined) return undefined;
  return {
    columns: {
      stepId: columns['stepId'],
      title: columns['title'],
      ...(columns['section'] !== undefined ? { section: columns['section'] } : {}),
      ...(columns['instruction'] !== undefined ? { instruction: columns['instruction'] } : {}),
      ...(columns['acceptance'] !== undefined ? { acceptance: columns['acceptance'] } : {}),
      ...(columns['requirement'] !== undefined ? { requirement: columns['requirement'] } : {}),
      ...(columns['kind'] !== undefined ? { kind: columns['kind'] } : {}),
    },
  };
}

export async function fatProcedureImportCommand(
  dir: string | undefined,
  file: string | undefined,
  opts: FatProcedureImportOptions = {},
): Promise<number> {
  const mapping = parseMappingArg(opts.mapping);
  if (
    dir === undefined || !isDirectory(dir) || file === undefined ||
    opts.id === undefined || opts.title === undefined || mapping === undefined ||
    (opts.kind !== undefined && opts.kind !== 'fat' && opts.kind !== 'sat' && opts.kind !== 'loopcheck')
  ) {
    console.error(
      'vcs fat procedure import: dùng: vcs fat procedure import <dir> <file.xlsx> --id <FAT-ID> --title <tiêu đề> --mapping stepId=<cột>,title=<cột>[,instruction=<cột>,acceptance=<cột>,requirement=<cột>,section=<cột>] [--kind fat|sat|loopcheck] [--json]',
    );
    return 3;
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(file);
  } catch (err) {
    console.error(`vcs fat procedure import: không đọc được ${file}: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  const result = await withFat(dir, 'procedure import', async (fat) => {
    const preview = await fat.importPreview(
      {
        filename: basename(file),
        contentBase64: bytes.toString('base64'),
        mapping,
        procedureId: opts.id as string,
        title: opts.title as string,
        ...(opts.kind === 'sat' || opts.kind === 'loopcheck' || opts.kind === 'fat'
          ? { kind: opts.kind }
          : {}),
      },
      CLI_ACTOR,
    );
    if (preview.diagnostics.some((d) => d.severity === 'error')) {
      for (const d of preview.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    const existing = fat.listProcedures().find((p) => p.id === opts.id);
    const saved = fat.importCommit(preview.token, existing?.etag ?? null, CLI_ACTOR);
    if (opts.json === true) console.log(JSON.stringify(saved, null, 2));
    else console.log(`Đã import ${saved.id} v${String(saved.version)} (${String(saved.stepCount)} bước) từ ${basename(file)}; nguồn ${preview.sourceId}.`);
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

/** Tiến độ FAT nhất quán (P6.7.5 OQ-711): mọi bước + bắt buộc khi lệch. */
function formatFatProgressCli(progress: {
  total: number;
  done: number;
  stepsTotal?: number;
  stepsDone?: number;
}): string {
  const stepsTotal = progress.stepsTotal ?? progress.total;
  const stepsDone = progress.stepsDone ?? progress.done;
  const all = `${String(stepsDone)}/${String(stepsTotal)} bước`;
  return stepsTotal === progress.total && stepsDone === progress.done
    ? all
    : `${all} (bắt buộc ${String(progress.done)}/${String(progress.total)})`;
}

export async function fatSessionListCommand(
  dir: string | undefined,
  opts: { json?: boolean; state?: string } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs fat session list: dùng: vcs fat session list <dir> [--state running] [--json]');
    return 3;
  }
  const result = await withFat(dir, 'session list', async (fat) => {
    const items = await fat.listSessions(opts.state);
    if (opts.json === true) console.log(JSON.stringify({ items }, null, 2));
    else if (items.length === 0) console.log('Chưa có phiên FAT nào.');
    else {
      for (const s of items) {
        console.log(
          `${s.id} ${s.procedureId} v${s.procedureVersion ?? '?'} ${s.state}${s.invalidated ? ' VÔ HIỆU(dirty)' : ''} — ${formatFatProgressCli(s.progress)}, pass ${String(s.progress.pass)} fail ${String(s.progress.fail)}`,
        );
      }
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function fatSessionShowCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || id === undefined) {
    console.error('vcs fat session show: dùng: vcs fat session show <dir> <sessionId> [--json]');
    return 3;
  }
  const result = await withFat(dir, 'session show', async (fat) => {
    const detail = await fat.sessionDetail(id);
    if (opts.json === true) console.log(JSON.stringify(detail, null, 2));
    else {
      console.log(
        `${detail.id} ${detail.procedureId} ${detail.state} baseline=${detail.baselineId ?? '(chưa)'} tiến độ ${formatFatProgressCli(detail.progress)} gate complete=${String(detail.gate.canComplete)} sign=${String(detail.gate.canSign)}`,
      );
      for (const d of detail.gate.diagnostics) console.log(`  ${formatDiagnostic(d)}`);
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function fatSessionExportCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { out?: string } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || id === undefined) {
    console.error('vcs fat session export: dùng: vcs fat session export <dir> <sessionId> [--out <file.json>]');
    return 3;
  }
  const result = await withFat(dir, 'session export', async (fat) => {
    const exported = await fat.exportSession(id);
    const text = `${JSON.stringify(exported, null, 2)}\n`;
    if (opts.out !== undefined) {
      writeFileSync(opts.out, text, 'utf8');
      console.log(`Đã xuất phiên ${id} → ${opts.out}`);
    } else {
      console.log(text);
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function fatPunchListCommand(
  dir: string | undefined,
  opts: { json?: boolean; status?: string; severity?: string } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs fat punch list: dùng: vcs fat punch list <dir> [--status open] [--severity A] [--json]');
    return 3;
  }
  const result = await withFat(dir, 'punch list', (fat) => {
    const items = fat.listPunch({
      ...(opts.status !== undefined ? { status: opts.status } : {}),
      ...(opts.severity !== undefined ? { severity: opts.severity } : {}),
    });
    if (opts.json === true) console.log(JSON.stringify({ items }, null, 2));
    else if (items.length === 0) console.log('Không có punch nào khớp lọc.');
    else {
      for (const p of items) {
        console.log(`${p.id} [${p.severity}] ${p.status}${p.waiverExpired ? ' WAIVER-HẾT-HẠN' : ''} — ${p.title}`);
      }
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

// --- P6.3.8: session gate|sign|delta (Q2–Q3=A) -------------------------------

export async function fatSessionGateCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { json?: boolean; target?: string } = {},
): Promise<number> {
  if (
    dir === undefined || !isDirectory(dir) || id === undefined ||
    (opts.target !== undefined && opts.target !== 'complete' && opts.target !== 'sign')
  ) {
    console.error('vcs fat session gate: dùng: vcs fat session gate <dir> <sessionId> [--target complete|sign] [--json]');
    return 3;
  }
  const target = opts.target ?? 'sign';
  const result = await withFat(dir, 'session gate', async (fat) => {
    const gate = await fat.gate(id, target);
    if (opts.json === true) console.log(JSON.stringify(gate, null, 2));
    else {
      console.log(
        `Cổng ${target} phiên ${id} (${gate.state}): ${gate.ok ? 'ĐẠT' : 'CHƯA ĐẠT'}` +
          (gate.contentHash !== undefined ? ` contentHash=${gate.contentHash}` : ''),
      );
      for (const item of gate.items) {
        console.log(`  ${item.ok ? '✔' : '✘'} ${item.id}`);
        for (const d of item.diagnostics) console.log(`    ${formatDiagnostic(d)}`);
      }
    }
    return gate.ok ? 0 : 2;
  });
  return typeof result === 'number' ? result : 3;
}

export async function fatSessionSignCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { json?: boolean; name?: string; role?: string; company?: string } = {},
): Promise<number> {
  if (
    dir === undefined || !isDirectory(dir) || id === undefined ||
    opts.name === undefined || opts.name.trim() === '' ||
    (opts.role !== 'engineer' && opts.role !== 'witness')
  ) {
    console.error('vcs fat session sign: dùng: vcs fat session sign <dir> <sessionId> --name <tên> --role engineer|witness [--company <công ty>] [--json]');
    return 3;
  }
  const role = opts.role;
  const result = await withFat(dir, 'session sign', async (fat) => {
    const signed = await fat.signSession(
      id,
      {
        name: opts.name as string,
        ...(opts.company !== undefined ? { company: opts.company } : {}),
      },
      { actor: opts.name as string, role },
    );
    if (opts.json === true) console.log(JSON.stringify(signed, null, 2));
    else {
      console.log(
        `Đã ký lite vai ${role} (${opts.name as string}) phiên ${id}: contentHash=${signed.contentHash} ` +
          `statement_version=${String(signed.statementVersion)} — ${signed.signed ? 'ĐỦ HAI CHỮ KÝ, phiên SIGNED' : 'chờ chữ ký vai còn lại'}. ` +
          'Ký lite không phải PKI pháp lý (D-018 chưa chốt).',
      );
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function fatSessionDeltaCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { json?: boolean; baseline?: string; steps?: string } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || id === undefined) {
    console.error('vcs fat session delta: dùng: vcs fat session delta <dir> <sessionId> [--baseline <id|label>] [--steps 1.2,4.1] [--json]');
    return 3;
  }
  const impactStepIds = (opts.steps ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  const result = await withFat(dir, 'session delta', async (fat) => {
    const delta = await fat.createDelta(
      id,
      {
        ...(opts.baseline !== undefined ? { baselineId: opts.baseline } : {}),
        ...(impactStepIds.length > 0 ? { impactStepIds } : {}),
      },
      CLI_ACTOR,
    );
    if (opts.json === true) console.log(JSON.stringify(delta, null, 2));
    else {
      console.log(
        `Đã tạo phiên delta ${delta.session.id} từ ${id} (${delta.session.state}, baseline=${delta.session.baselineId ?? '?'}): ` +
          `bước ${delta.selectedStepIds.join(', ')}`,
      );
      for (const stepId of delta.selectedStepIds) {
        console.log(`  ${stepId}: ${(delta.reasons[stepId] ?? []).join('+')}`);
      }
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}
