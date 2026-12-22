// Lệnh `vcs equivalence validate|run` — @vcs/cli (M6 §9.7,
// P6.3.11 Q1=A docs/plans/P6.3.11.md). Parity API
// /api/v1/verify/equivalence/*: cùng EquivalenceService trên
// store .vcs/ của dự án, run ghi thật kind='equivalence'.
// Exit 0 đạt, 2 không đạt/validate fail (EQ-E001…E005/E008/E009),
// 3 tham số/lỗi vận hành (EQ-E006/E007/E010, store).

import { writeFileSync } from 'node:fs';
import { formatDiagnostic } from '@vcs/schemas';
import {
  EquivalenceService,
  EquivalenceServiceError,
  RunStoreService,
  VerifyService,
} from '@vcs/server';
import { ArtifactStore, StoreRepo, openStore } from '@vcs/store';
import { isDirectory } from './fat.js';
import { openReportService } from './package.js';

const CLI_CTX = { actor: 'cli', role: 'engineer' as const, via: 'localhost' as const };

async function withEquivalence<T>(
  dir: string,
  command: string,
  fn: (eq: EquivalenceService) => Promise<T> | T,
): Promise<T | number> {
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs equivalence ${command}: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    const repo = new StoreRepo(store.driver);
    const artifacts = new ArtifactStore(store, repo);
    const verify = new VerifyService(dir);
    const runStore = new RunStoreService(dir, repo, artifacts, verify, {
      audit: (entry) => {
        repo.appendAudit({
          actor: entry.actor,
          role: entry.role,
          action: entry.action,
          entity: entry.entity,
          ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
        });
      },
    });
    const eq = new EquivalenceService(dir, {
      repo,
      artifacts,
      verify,
      runStore,
      audit: (entry) => {
        repo.appendAudit({
          actor: entry.actor,
          role: entry.role,
          action: entry.action,
          entity: entry.entity,
          ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
        });
      },
    });
    return await fn(eq);
  } catch (err) {
    if (err instanceof EquivalenceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      const code = err.diagnostic.code;
      return code === 'EQ-E006' || code === 'EQ-E007' || code === 'EQ-E010' ? 3 : 2;
    }
    console.error(
      `vcs equivalence ${command}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    store.close();
  }
}

export async function equivalenceValidateCommand(
  dir: string | undefined,
  opts: { id?: string; json?: boolean } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs equivalence validate: dùng: vcs equivalence validate <dir> [--id <EQ-ID>] [--json]');
    return 3;
  }
  const result = await withEquivalence(dir, 'validate', async (eq) => {
    if (opts.id !== undefined) {
      const validated = await eq.validate(CLI_CTX, { definitionId: opts.id });
      if (opts.json === true) console.log(JSON.stringify(validated, null, 2));
      else {
        for (const d of validated.diagnostics) console.error(formatDiagnostic(d));
        console.log(
          `${opts.id}: ${validated.ok ? 'hợp lệ' : 'KHÔNG hợp lệ'} — ${String(validated.resolvedTags?.length ?? 0)} tag so, hash ${(validated.hash ?? '').slice(0, 12)}…`,
        );
      }
      return validated.ok ? 0 : 2;
    }
    const list = await eq.listDefinitions();
    if (opts.json === true) console.log(JSON.stringify(list, null, 2));
    else if (list.items.length === 0) {
      console.log('Chưa có định nghĩa equivalence nào trong verify/equivalence/.');
    } else {
      for (const item of list.items) {
        const errors = item.diagnostics.filter((d) => d.severity === 'error').length;
        console.log(
          `${item.id} — ${item.title ?? item.path} (${errors === 0 ? 'hợp lệ' : `${String(errors)} lỗi`}, hash ${item.hash.slice(0, 12)}…)`,
        );
      }
      for (const d of list.diagnostics) console.error(formatDiagnostic(d));
    }
    return list.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function equivalenceRunCommand(
  dir: string | undefined,
  opts: { id?: string; json?: boolean; report?: string } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || opts.id === undefined || opts.id.trim() === '') {
    console.error('vcs equivalence run: dùng: vcs equivalence run <dir> --id <EQ-ID> [--json] [--report <file.html|xlsx|json>]');
    return 3;
  }
  const id = opts.id;
  const result = await withEquivalence(dir, 'run', async (eq) => {
    const detail = await eq.runDefinition(CLI_CTX, id, { source: 'cli' });
    if (opts.json === true) {
      console.log(JSON.stringify(detail, null, 2));
    } else {
      console.log(
        `${id}: điểm ${String(detail.scorePercent ?? 0)}% (thời gian khớp ${String(detail.timeMatchPercent ?? 0)}%), verdict ${detail.effectiveVerdict ?? detail.verdict ?? '?'}${detail.bestEffort === true ? ' [best-effort]' : ''}, lệch đầu ${detail.firstDiffMs === null || detail.firstDiffMs === undefined ? '—' : `${String(detail.firstDiffMs)}ms`}, run ${detail.id}`,
      );
      for (const tag of detail.result?.tags ?? []) {
        if (tag.classification !== 'identical') {
          console.log(
            `  ${tag.tag}: ${tag.classification}${tag.firstDiffMs !== null ? ` lệch đầu ${String(tag.firstDiffMs)}ms` : ''}${tag.note !== undefined ? ` — ${tag.note}` : ''}`,
          );
        }
      }
      for (const w of detail.result?.warnings ?? []) console.error(formatDiagnostic(w));
    }
    return {
      exit: (detail.effectiveVerdict ?? detail.verdict) === 'pass' ? 0 : 2,
      runId: detail.id,
    };
  });
  if (typeof result === 'number') return result;
  if (opts.report !== undefined) {
    const format = opts.report.endsWith('.xlsx')
      ? 'xlsx'
      : opts.report.endsWith('.json')
        ? 'json'
        : 'html';
    let opened: ReturnType<typeof openReportService> | undefined;
    try {
      opened = openReportService(dir);
      const built = await opened.reports.build(
        { kind: 'equivalence', format, sourceId: result.runId },
        { actor: 'cli', role: 'engineer' },
      );
      writeFileSync(opts.report, built.bytes);
      console.log(`Báo cáo equivalence: ${opts.report} (${built.filename}, draft=${String(built.draft)})`);
    } catch (err) {
      console.error(
        `vcs equivalence run --report: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 3;
    } finally {
      opened?.close();
    }
  }
  return result.exit;
}
