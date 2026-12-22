// Lệnh `vcs mutation list|run|show` — @vcs/cli (M6 §9.12 V11,
// P6.3.12 Q1/Q2=A docs/plans/P6.3.12.md). Parity API
// /api/v1/verify/mutation/*: cùng MutationService trên store .vcs/
// của dự án, run ghi thật kind='mutation', worker CLI process riêng.
// Exit 0 đạt (list/show ok; run done + score đã phân loại ≥
// mutation.minScore nếu cấu hình), 2 không đạt (dưới ngưỡng,
// baseline fail MUT-E003, validate MUT-E001/E002/E005/E006),
// 3 tham số/lỗi vận hành (MUT-E004/E007, store, thiếu dir).

import { writeFileSync } from 'node:fs';
import { formatDiagnostic, type MutantOperator } from '@vcs/schemas';
import {
  MutationService,
  MutationServiceError,
  RunStoreService,
  VerifyService,
} from '@vcs/server';
import { ArtifactStore, StoreRepo, openStore } from '@vcs/store';
import { isDirectory } from './fat.js';
import { openReportService } from './package.js';

const CLI_CTX = { actor: 'cli', role: 'engineer' as const, via: 'localhost' as const };

async function withMutation<T>(
  dir: string,
  command: string,
  fn: (mut: MutationService) => Promise<T> | T,
): Promise<T | number> {
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs mutation ${command}: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    const repo = new StoreRepo(store.driver);
    const artifacts = new ArtifactStore(store, repo);
    const verify = new VerifyService(dir);
    const audit = (entry: {
      actor: string;
      role: string;
      action: string;
      entity: string;
      detail?: unknown;
    }): void => {
      repo.appendAudit({
        actor: entry.actor,
        role: entry.role as 'engineer',
        action: entry.action,
        entity: entry.entity,
        ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
      });
    };
    const runStore = new RunStoreService(dir, repo, artifacts, verify, { audit });
    const mut = new MutationService(dir, {
      repo,
      artifacts,
      verify,
      runStore,
      audit,
    });
    return await fn(mut);
  } catch (err) {
    if (err instanceof MutationServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      const code = err.diagnostic.code;
      return code === 'MUT-E004' || code === 'MUT-E007' ? 3 : 2;
    }
    console.error(
      `vcs mutation ${command}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    store.close();
  }
}

const OPERATORS: readonly string[] = [
  'M-NEG',
  'M-ANDOR',
  'M-DEL',
  'M-CONST',
  'M-EDGE',
  'M-NC',
  'M-ORD',
];

/** Toán tử lạ/rỗng → undefined + cờ lỗi (tham số exit 3, không lọc im lặng). */
function parseOperators(
  raw: string | undefined,
): { operators?: MutantOperator[]; invalid?: string } {
  if (raw === undefined) return {};
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  const bad = parts.find((p) => !OPERATORS.includes(p));
  if (parts.length === 0 || bad !== undefined) {
    return { invalid: bad ?? raw };
  }
  return { operators: parts as MutantOperator[] };
}

/**
 * Số nguyên nghiêm: 'abc'/'6abc'/'1.5' là lỗi tham số (exit 3) —
 * không rơi về mặc định sample 100 chạy thật (gate đối kháng).
 */
function parseIntOpt(
  raw: string | undefined,
): { value?: number; invalid?: string } {
  if (raw === undefined) return {};
  if (!/^-?\d+$/.test(raw.trim())) return { invalid: raw };
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) ? { value: n } : { invalid: raw };
}

export async function mutationListCommand(
  dir: string | undefined,
  opts: { operators?: string; json?: boolean } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs mutation list: dùng: vcs mutation list <dir> [--operators M-DEL,M-NEG] [--json]');
    return 3;
  }
  const parsedOps = parseOperators(opts.operators);
  if (parsedOps.invalid !== undefined) {
    console.error(
      `vcs mutation list: --operators '${parsedOps.invalid}' không hợp lệ (7 toán tử ${OPERATORS.join(',')})`,
    );
    return 3;
  }
  const operators = parsedOps.operators;
  const result = await withMutation(dir, 'list', async (mut) => {
    const list = await mut.listMutants();
    const mutants =
      operators === undefined
        ? list.mutants
        : list.mutants.filter((m) => operators.includes(m.operator));
    if (opts.json === true) {
      console.log(JSON.stringify({ ...list, mutants, total: mutants.length }, null, 2));
    } else {
      for (const m of mutants) {
        console.log(`${m.id}\t${m.operator}\t${m.file}:${String(m.line)}\t${m.description}`);
      }
      console.log(
        `Tổng: ${String(mutants.length)} mutant` +
          (operators !== undefined ? ` (lọc ${operators.join(',')}; toàn bộ ${String(list.total)})` : ''),
      );
      for (const [op, count] of Object.entries<number>(list.byOperator).sort()) {
        console.log(`  ${op}: ${String(count)}`);
      }
      for (const c of list.controllers) {
        console.log(
          `controller ${c.id} (${c.mode}${c.vendor !== undefined ? ` ${c.vendor}` : ''}): ${c.mutatable ? 'mutate được' : `KHÔNG mutate — ${c.reason ?? ''}`}`,
        );
      }
      if (list.minScore !== undefined) {
        console.log(`mutation.minScore: ${String(list.minScore)}%`);
      }
      for (const d of list.diagnostics) console.error(formatDiagnostic(d));
    }
    return list.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
  });
  return typeof result === 'number' ? result : 3;
}

export async function mutationRunCommand(
  dir: string | undefined,
  opts: {
    sample?: string;
    seed?: string;
    operators?: string;
    set?: string;
    workers?: string;
    timeoutMs?: string;
    json?: boolean;
    report?: string;
  } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error(
      'vcs mutation run: dùng: vcs mutation run <dir> [--sample N] [--seed N] [--operators M-DEL,M-NEG] [--set <id>] [--workers N] [--timeout-ms N] [--json] [--report <file.html|xlsx|json>]',
    );
    return 3;
  }
  const intOpts = {
    sample: parseIntOpt(opts.sample),
    seed: parseIntOpt(opts.seed),
    workers: parseIntOpt(opts.workers),
    timeoutMs: parseIntOpt(opts.timeoutMs),
  };
  const ops = parseOperators(opts.operators);
  for (const [name, parsed] of Object.entries(intOpts)) {
    if (parsed.invalid !== undefined) {
      console.error(
        `vcs mutation run: --${name} '${parsed.invalid}' không phải số nguyên`,
      );
      return 3;
    }
  }
  if (ops.invalid !== undefined) {
    console.error(
      `vcs mutation run: --operators '${ops.invalid}' không hợp lệ (7 toán tử ${OPERATORS.join(',')})`,
    );
    return 3;
  }
  const result = await withMutation(dir, 'run', async (mut) => {
    const list = await mut.listMutants();
    const detail = await mut.runMutation(
      CLI_CTX,
      {
        ...(intOpts.sample.value !== undefined
          ? { sample: intOpts.sample.value }
          : {}),
        ...(intOpts.seed.value !== undefined ? { seed: intOpts.seed.value } : {}),
        ...(ops.operators !== undefined ? { operators: ops.operators } : {}),
        ...(opts.set !== undefined ? { setId: opts.set } : {}),
        ...(intOpts.workers.value !== undefined
          ? { workers: intOpts.workers.value }
          : {}),
        ...(intOpts.timeoutMs.value !== undefined
          ? { timeoutMs: intOpts.timeoutMs.value }
          : {}),
      },
      {
        source: 'cli',
        onProgress: (done, total, label) => {
          if (opts.json !== true) {
            console.log(`[${String(done)}/${String(total)}] ${label}`);
          }
        },
      },
    );
    const score = detail.score;
    if (opts.json === true) {
      console.log(JSON.stringify(detail, null, 2));
    } else if (score !== undefined) {
      console.log(
        `run ${detail.id}: killed ${String(score.killed)}, alive ${String(score.alive)}, invalid ${String(score.invalid)}, error ${String(score.error)}, equivalent ${String(score.equivalent)}`,
      );
      console.log(
        `score thô ${score.rawScorePercent === null ? '—' : `${score.rawScorePercent.toFixed(1)}%`} (${String(score.killed)}/${String(score.rawDenominator)}), đã phân loại ${score.classifiedScorePercent === null ? '—' : `${score.classifiedScorePercent.toFixed(1)}%`} (${String(score.killed)}/${String(score.classifiedDenominator)})`,
      );
      for (const r of detail.results.filter((x) => x.status === 'alive')) {
        console.log(`  alive ${r.id} ${r.file}:${String(r.line)} ${r.description}`);
      }
    }
    let exit = 0;
    if (list.minScore !== undefined) {
      const classified = score?.classifiedScorePercent ?? null;
      if (classified === null || classified < list.minScore) {
        console.error(
          `MUT-W004: score đã phân loại ${classified === null ? '—' : `${classified.toFixed(1)}%`} < mutation.minScore ${String(list.minScore)}%`,
        );
        exit = 2;
      }
    }
    return { exit, runId: detail.id };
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
        { kind: 'mutation', format, sourceId: result.runId },
        { actor: 'cli', role: 'engineer' },
      );
      writeFileSync(opts.report, built.bytes);
      console.log(`Báo cáo mutation: ${opts.report} (${built.filename}, draft=${String(built.draft)})`);
    } catch (err) {
      console.error(
        `vcs mutation run --report: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 3;
    } finally {
      opened?.close();
    }
  }
  return result.exit;
}

export async function mutationShowCommand(
  dir: string | undefined,
  opts: { run?: string; json?: boolean } = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs mutation show: dùng: vcs mutation show <dir> [--run <id>] [--json]');
    return 3;
  }
  const result = await withMutation(dir, 'show', (mut) => {
    if (opts.run !== undefined) {
      const detail = mut.getRun(opts.run);
      if (opts.json === true) console.log(JSON.stringify(detail, null, 2));
      else {
        const score = detail.score;
        console.log(
          `run ${detail.id} status=${detail.status} sample=${String(detail.sample ?? '?')} seed=${String(detail.seed ?? '?')}` +
            (score !== undefined
              ? ` killed ${String(score.killed)}/${String(score.classifiedDenominator)} đã phân loại ${score.classifiedScorePercent === null ? '—' : `${score.classifiedScorePercent.toFixed(1)}%`}, thô ${score.rawScorePercent === null ? '—' : `${score.rawScorePercent.toFixed(1)}%`} (${String(score.killed)}/${String(score.rawDenominator)})`
              : ''),
        );
        for (const r of detail.results) {
          console.log(
            `  ${r.status}\t${r.id}\t${r.file}:${String(r.line)}${r.classification !== undefined ? `\t[${r.classification.kind}] ${r.classification.reason}` : ''}`,
          );
        }
      }
      return 0;
    }
    const runs = mut.listRuns(50);
    const trend = mut.trend();
    if (opts.json === true) {
      console.log(JSON.stringify({ runs, trend }, null, 2));
    } else if (runs.items.length === 0) {
      console.log('Chưa có run mutation nào.');
    } else {
      for (const r of runs.items) {
        console.log(
          `${r.id}\t${r.status}\t${r.started ?? ''}\tsample=${String(r.sample ?? '?')} seed=${String(r.seed ?? '?')}` +
            (r.score !== undefined
              ? `\tđã phân loại ${r.score.classifiedScorePercent === null ? '—' : `${r.score.classifiedScorePercent.toFixed(1)}%`} (${String(r.score.killed)}/${String(r.score.classifiedDenominator)}), thô ${r.score.rawScorePercent === null ? '—' : `${r.score.rawScorePercent.toFixed(1)}%`} (${String(r.score.killed)}/${String(r.score.rawDenominator)})`
              : ''),
        );
      }
    }
    return 0;
  });
  return typeof result === 'number' ? result : 3;
}
