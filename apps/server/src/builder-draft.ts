// Chạy draft builder cô lập — @vcs/server (M6 §9.3, P6.3.4 Q2=A).
// Validate loader trước, TestRunner + factory mô phỏng MỚI (không dùng
// bundle sim sống), nhãn Draft không bằng chứng: KHÔNG ghi
// .vcs/test-runs, không vào coverage/FAT. Trace tag theo tham chiếu
// của test + dấu kỳ vọng armed/deadline/resolved. Hủy qua AbortSignal
// của job, timeout wall-clock riêng. Controller ngoài: VF-W006
// best-effort không tất định.

import { loadProject, nodeFS } from '@vcs/project';
import {
  VF_CATALOG,
  diag,
  type BuilderDraftResult,
  type Diagnostic,
} from '@vcs/schemas';
import {
  TestRunner,
  builderTest,
  builderTestId,
  collectBuilderRefs,
  loadTestFile,
  serializeBuilderDocument,
  validateBuilderDocument,
  type BuilderDocument,
  type TestRunnerMetaInput,
} from '@vcs/testing';
import { BuilderServiceError } from './builder-service.js';
import { createServerSimulationFactory } from './test-factory.js';

const TRACE_EVENT_CAP = 20000;

export interface BuilderDraftInput {
  projectDir: string;
  document: BuilderDocument;
  timeoutMs: number;
  seed?: number;
  signal: AbortSignal;
  onProgress?: (pct: number, message: string) => void;
}

export async function runBuilderDraft(input: BuilderDraftInput): Promise<BuilderDraftResult> {
  const doc = input.document;
  const testId = builderTestId(doc);
  const diagnostics = validateBuilderDocument(doc);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new BuilderServiceError(422, errors);
  }
  const yaml = serializeBuilderDocument(doc);
  const loaded = loadTestFile(yaml, doc.file);
  if (loaded.program === undefined) {
    throw new BuilderServiceError(422, loaded.diagnostics);
  }
  const program = loaded.program;
  const target = program.tests.find((t) => t.id === testId);
  if (target === undefined) {
    throw new BuilderServiceError(422, [
      diag(
        'VF-E012',
        'error',
        `không tìm thấy test '${testId}' để chạy draft`,
        { file: doc.file },
        VF_CATALOG.get('VF-E012')?.hint,
      ),
    ]);
  }
  program.tests = [target];
  // Trace đúng tag test tham chiếu (delta) để vẽ dấu kỳ vọng.
  const refs = collectBuilderRefs(builderTest(doc));
  program.config.trace.tags = [...refs.tags].sort();
  // Timeout draft ép qua maxWallTimeMs của executor (kiểm mỗi bước);
  // hủy giữa một test đơn cũng bị chặn bởi trần này.
  program.config.defaults.maxWallTimeMs = Math.min(
    program.config.defaults.maxWallTimeMs,
    input.timeoutMs,
  );

  const model = await loadProject(nodeFS(input.projectDir));
  const warnings: Diagnostic[] = diagnostics.filter((d) => d.severity === 'warning');
  const external = model.config.controllers.filter((c) => c.mode !== 'builtin');
  if (external.length > 0) {
    warnings.push(
      diag(
        'VF-W006',
        'warning',
        `dự án có controller ngoài (${external.map((c) => c.id).join(', ')}) — draft best-effort không tất định, không phải bằng chứng FAT`,
        undefined,
        VF_CATALOG.get('VF-W006')?.hint,
      ),
    );
  }

  const seed = input.seed ?? model.config.seed;
  const meta: TestRunnerMetaInput = {
    project: model.config.name,
    vcsVersion: '0.1.0',
    seed,
    sim: {
      stepMs: model.config.simulation.stepMs,
      plcScanMs: model.config.simulation.plcScanMs,
      timeScale: 'max',
    },
    lang: model.config.language,
  };

  const controller = new AbortController();
  const timeoutFlag = { timedOut: false };
  const onAbort = (): void => { controller.abort(); };
  if (input.signal.aborted) controller.abort();
  else input.signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timeoutFlag.timedOut = true;
    controller.abort();
  }, input.timeoutMs);
  try {
    const runner = new TestRunner({
      factory: createServerSimulationFactory(input.projectDir),
      meta,
      signal: controller.signal,
      onProgress: (p) => {
        input.onProgress?.(
          p.total === 0 ? 100 : (p.done / p.total) * 100,
          `${p.lastId}: ${p.lastStatus}`,
        );
      },
    });
    const run = await runner.runSuiteAsync([program], { seed }, []);
    const result = run.tests.find((t) => t.id === testId) ?? run.tests[0];
    if (result === undefined) {
      throw new BuilderServiceError(500, [
        diag('VF-E012', 'error', `draft '${testId}' không trả kết quả`, { file: doc.file }, VF_CATALOG.get('VF-E012')?.hint),
      ]);
    }
    const cancelled = controller.signal.aborted;
    const events = result.trace.events;
    return {
      draft: true,
      evidence: false,
      testId,
      status: timeoutFlag.timedOut ? 'TIMEOUT' : cancelled ? 'CANCELLED' : result.status,
      simDurationMs: result.simDurationMs,
      expectations: result.expectations.map((e) => ({
        id: e.id,
        kind: e.kind,
        expr: e.expr,
        status: e.status,
        armedAtMs: e.armedAtMs,
        ...(e.deadlineMs !== undefined ? { deadlineMs: e.deadlineMs } : {}),
        ...(e.resolvedAtMs !== undefined ? { resolvedAtMs: e.resolvedAtMs } : {}),
        ...(e.timeToMs !== undefined ? { timeToMs: e.timeToMs } : {}),
      })),
      steps: result.steps.map((s) => ({ t: s.t, kind: s.kind, summary: s.summary, ok: s.ok })),
      trace: events.slice(0, TRACE_EVENT_CAP).map((e) => ({
        t: e.t,
        tag: e.ref,
        value: e.value,
      })),
      traceTruncated: result.trace.truncated || events.length > TRACE_EVENT_CAP,
      warnings,
      ...(result.error !== undefined
        ? { error: { code: result.error.code, message: result.error.message } }
        : {}),
    };
  } finally {
    clearTimeout(timer);
    input.signal.removeEventListener('abort', onAbort);
  }
}
