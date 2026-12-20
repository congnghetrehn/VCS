// Lệnh `vcs data impact|rename` — @vcs/cli (M6 §7.4/Phụ lục B, P6.1.1).
// Parity với API /api/v1/data/*: cùng DataService/reference graph.
// Exit 0 ok, 2 lỗi dữ liệu (REF-*), 3 sai tham số/thiếu xác nhận.
// Rename ghi giao dịch + audit data.renamed vào store dự án (actor cli).

import { statSync } from 'node:fs';
import type { EntityKind, RenameKind } from '@vcs/analysis';
import { formatDiagnostic } from '@vcs/schemas';
import { DataService, DataServiceError } from '@vcs/server';
import { StoreRepo, openStore } from '@vcs/store';

const IMPACT_KINDS: EntityKind[] = [
  'tag',
  'equipment',
  'controller',
  'test',
  'hmiScreen',
  'hmiWidget',
  'ceCell',
  'gateway',
  'plcSymbol',
];
const RENAME_KINDS: RenameKind[] = ['tag', 'equipment', 'hmiScreen', 'test'];

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export interface DataImpactOptions {
  json?: boolean;
}

export function dataImpactCommand(
  dir: string | undefined,
  kind: string | undefined,
  id: string | undefined,
  opts: DataImpactOptions = {},
): number {
  if (dir === undefined || kind === undefined || id === undefined || !isDirectory(dir)) {
    console.error('vcs data impact: dùng: vcs data impact <dir> <kind> <id> [--json]');
    return 3;
  }
  if (!(IMPACT_KINDS as string[]).includes(kind)) {
    console.error(`vcs data impact: kind '${kind}' không hợp lệ (${IMPACT_KINDS.join('|')})`);
    return 3;
  }
  const svc = new DataService(dir);
  const impact = svc.impact(kind as EntityKind, id);
  if (opts.json === true) {
    console.log(JSON.stringify(impact, null, 2));
  } else if (impact.entity === undefined) {
    for (const d of impact.diagnostics) console.error(formatDiagnostic(d));
  } else {
    console.log(
      `${kind} '${id}' — định nghĩa ${impact.entity.file}:${String(impact.entity.line)}`,
    );
    console.log(`Dùng ở (${String(impact.usedBy.length)}):`);
    for (const e of impact.usedBy) {
      console.log(`  ${e.file}:${String(e.line)} ${e.from.kind} '${e.from.id}' (${e.via})`);
    }
    console.log(`Dùng (${String(impact.uses.length)}):`);
    for (const e of impact.uses) {
      console.log(`  ${e.to.kind} '${e.to.id}' (${e.via})`);
    }
    for (const d of impact.diagnostics) console.log(formatDiagnostic(d));
  }
  return impact.entity === undefined ? 2 : 0;
}

export interface DataRenameOptions {
  dryRun?: boolean;
  yes?: boolean;
  confirmIoSource?: boolean;
  json?: boolean;
}

export function dataRenameCommand(
  dir: string | undefined,
  kind: string | undefined,
  oldId: string | undefined,
  newId: string | undefined,
  opts: DataRenameOptions = {},
): number {
  if (
    dir === undefined ||
    kind === undefined ||
    oldId === undefined ||
    newId === undefined ||
    !isDirectory(dir)
  ) {
    console.error(
      'vcs data rename: dùng: vcs data rename <dir> <kind> <old> <new> [--dry-run] [--yes] [--confirm-io-source] [--json]',
    );
    return 3;
  }
  if (!(RENAME_KINDS as string[]).includes(kind)) {
    console.error(`vcs data rename: kind '${kind}' không hợp lệ (${RENAME_KINDS.join('|')})`);
    return 3;
  }
  const renameKind = kind as RenameKind;
  const svc = new DataService(dir);
  const renameOpts = {
    ...(opts.confirmIoSource === true ? { confirmIoSource: true } : {}),
  };
  const preview = svc.preview(renameKind, oldId, newId, renameOpts);
  const printPreview = (): void => {
    if (opts.json === true) {
      console.log(
        JSON.stringify(
          {
            ...preview,
            files: preview.files.map((f) => ({ file: f.file, edits: f.edits, diff: f.diff })),
            dryRun: opts.dryRun === true,
          },
          null,
          2,
        ),
      );
      return;
    }
    for (const d of preview.diagnostics) console.log(formatDiagnostic(d));
    for (const f of preview.files) console.log(f.diff);
    for (const r of preview.fileRenames) console.log(`rename file: ${r.from} -> ${r.to}`);
    console.log(
      `Rename ${kind} '${oldId}' -> '${newId}': ${String(preview.files.length)} file, ${String(preview.referenceCount)} tham chiếu${preview.blocked ? ' — BỊ CHẶN' : ''}`,
    );
  };
  if (preview.blocked) {
    printPreview();
    return 2;
  }
  if (opts.dryRun === true) {
    printPreview();
    return 0;
  }
  if (opts.yes !== true) {
    printPreview();
    console.error('vcs data rename: chưa ghi — thêm --yes để apply, hoặc --dry-run để chỉ xem');
    return 3;
  }
  // Mở store trước khi ghi để audit không hỏng sau khi file đã đổi.
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs data rename: không mở được store dự án để ghi audit: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 2;
  }
  try {
    const result = svc.apply(renameKind, oldId, newId, renameOpts);
    new StoreRepo(store.driver).appendAudit({
      actor: 'cli',
      role: 'engineer',
      action: 'data.renamed',
      entity: `${kind}:${oldId}`,
      detail: {
        kind,
        oldId,
        newId,
        files: result.preview.files.map((f) => f.file),
        fileRenames: result.preview.fileRenames,
        referenceCount: result.preview.referenceCount,
        via: 'cli',
      },
    });
    if (opts.json === true) {
      console.log(
        JSON.stringify(
          { ok: true, kind, oldId, newId, files: result.preview.files.map((f) => f.file) },
          null,
          2,
        ),
      );
    } else {
      printPreview();
      console.log('Đã rename + ghi audit data.renamed.');
    }
    return 0;
  } catch (err) {
    if (err instanceof DataServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  } finally {
    store.close();
  }
}
