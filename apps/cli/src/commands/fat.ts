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

const CLI_ACTOR = { actor: 'cli', role: 'engineer' as const };

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

async function withFat<T>(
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
          `${s.id} ${s.procedureId} v${s.procedureVersion ?? '?'} ${s.state}${s.invalidated ? ' VÔ HIỆU(dirty)' : ''} — ${String(s.progress.done)}/${String(s.progress.total)} bước, pass ${String(s.progress.pass)} fail ${String(s.progress.fail)}`,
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
        `${detail.id} ${detail.procedureId} ${detail.state} baseline=${detail.baselineId ?? '(chưa)'} tiến độ ${String(detail.progress.done)}/${String(detail.progress.total)} gate complete=${String(detail.gate.canComplete)} sign=${String(detail.gate.canSign)}`,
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
