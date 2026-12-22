// Lệnh `vcs loopcheck generate|validate` — @vcs/cli (M6 §9.8,
// P6.3.10 Q1–Q3=A docs/plans/P6.3.10.md). Parity API
// /api/v1/fat/loopcheck/*: cùng FatService. Exit 0 đạt, 2 diagnostic
// lỗi/không đạt (LOOP-*), 3 tham số/lỗi vận hành.

import { formatDiagnostic } from '@vcs/schemas';
import { CLI_ACTOR, isDirectory, withFat } from './fat.js';

export interface LoopcheckGenerateOptions {
  id?: string;
  title?: string;
  kind?: string;
  version?: string;
  preview?: boolean;
  witnessRequired?: boolean;
  evidenceRequired?: boolean;
  json?: boolean;
}

export async function loopcheckGenerateCommand(
  dir: string | undefined,
  opts: LoopcheckGenerateOptions = {},
): Promise<number> {
  const version = opts.version !== undefined ? Number(opts.version) : undefined;
  if (
    dir === undefined || !isDirectory(dir) ||
    opts.id === undefined || opts.id.trim() === '' ||
    opts.title === undefined || opts.title.trim() === '' ||
    (opts.kind !== undefined && opts.kind !== 'loopcheck' && opts.kind !== 'sat') ||
    (version !== undefined && (!Number.isInteger(version) || version < 1))
  ) {
    console.error(
      'vcs loopcheck generate: dùng: vcs loopcheck generate <dir> --id <LOOP-ID> --title <tiêu đề> [--kind loopcheck|sat] [--version <n>] [--preview] [--witness-required] [--evidence-required] [--json]',
    );
    return 3;
  }
  const result = await withFat(dir, 'loopcheck generate', (fat) => {
    const preview = fat.loopGeneratePreview(
      {
        procedureId: opts.id as string,
        title: opts.title as string,
        ...(opts.kind === 'loopcheck' || opts.kind === 'sat' ? { kind: opts.kind } : {}),
        ...(version !== undefined ? { version } : {}),
        ...(opts.witnessRequired === true ? { witnessRequired: true } : {}),
        ...(opts.evidenceRequired === true ? { evidenceRequired: true } : {}),
      },
      CLI_ACTOR,
    );
    for (const d of preview.diagnostics) console.error(formatDiagnostic(d));
    if (preview.diagnostics.some((d) => d.severity === 'error') || preview.procedure === null) {
      if (opts.json === true) console.log(JSON.stringify(preview, null, 2));
      return 2;
    }
    if (opts.preview === true) {
      if (opts.json === true) console.log(JSON.stringify(preview, null, 2));
      else {
        console.log(
          `Preview ${opts.id as string}: ${String(preview.generated)} dòng loop, ${String(preview.unbound)} UNBOUND, ${String(preview.skipped.length)} tag không sinh (chưa ghi file).`,
        );
      }
      return 0;
    }
    const existing = fat.listProcedures().find((p) => p.id === opts.id);
    const saved = fat.loopGenerateCommit(preview.token, existing?.etag ?? null, CLI_ACTOR);
    if (opts.json === true) console.log(JSON.stringify({ preview, saved }, null, 2));
    else {
      console.log(
        `Đã sinh ${saved.id} v${String(saved.version)} ${saved.kind} (${String(saved.stepCount)} bước loop, ${String(preview.unbound)} UNBOUND) → ${saved.path}`,
      );
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function loopcheckValidateCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs loopcheck validate: dùng: vcs loopcheck validate <dir> [procedureId] [--json]');
    return 3;
  }
  const result = await withFat(dir, 'loopcheck validate', (fat) => {
    const all = fat.listProcedures();
    const items = id !== undefined
      ? all.filter((p) => p.id === id)
      : all.filter((p) => p.kind === 'loopcheck' || p.kind === 'sat');
    if (id !== undefined && items.length === 0) {
      console.error(`vcs loopcheck validate: procedure '${id}' không tìm thấy`);
      return 2;
    }
    const diagnostics = items.flatMap((i) => [
      ...(i.kind !== 'loopcheck' && i.kind !== 'sat'
        ? [{
            code: 'LOOP-E001', severity: 'error' as const,
            message: `procedure ${i.id} kind=${i.kind} không phải loopcheck|sat`,
          }]
        : []),
      ...i.diagnostics,
    ]);
    if (opts.json === true) {
      console.log(JSON.stringify({ items, diagnostics }, null, 2));
    } else if (items.length === 0) {
      console.log('Chưa có procedure loopcheck/sat nào trong fat/procedures/.');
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
