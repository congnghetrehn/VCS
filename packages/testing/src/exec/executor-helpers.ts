// Helper dùng chung cho test executor — @vcs/testing (P3.3).
// KHÔNG phải file test (tránh import file *.test.ts khiến vitest đăng ký
// test trùng — như expr/fixtures.ts).

import { loadTestFile, type LoadedTest, type TestProgram } from '../dsl/load.js';
import type { TestConfig } from '../dsl/schema.js';
import { TestExecutor } from './executor.js';
import { makeMotorInterlockSim, type MotorInterlockSim } from './testkit.js';
import type { TestResult } from './types.js';

export interface RunYamlOptions {
  stepMs?: number;
  /** Tag ghi trace (ghi đè config.trace.tags của file). */
  traceTags?: string[];
  /** Ghi đè config.defaults.maxSimTimeMs. */
  maxSimTimeMs?: number;
  /** Đồng hồ wall tiêm vào executor (mặc định: không giới hạn wall). */
  wallNow?: () => number;
  /** Dùng lại executor đã có (cho test isolation: nhiều test, một executor). */
  executor?: TestExecutor;
  /** Dùng lại sim đã có (đi kèm executor). */
  sim?: MotorInterlockSim;
}

export interface RunYamlOut {
  result: TestResult;
  executor: TestExecutor;
  sim: MotorInterlockSim;
  test: LoadedTest;
  program: TestProgram;
}

/** Nạp YAML test (dạng 2: một test ở gốc) rồi chạy qua executor. */
export async function runYaml(yaml: string, opts: RunYamlOptions = {}): Promise<RunYamlOut> {
  const loaded = loadTestFile(yaml, 'test.test.yaml', { stepMs: opts.stepMs ?? 10 });
  if (loaded.program === undefined) {
    throw new Error(
      `YAML test không nạp được: ${loaded.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
    );
  }
  const program = loaded.program;
  const test = program.tests[0];
  if (test === undefined) throw new Error('YAML test không có test nào');
  const sim = opts.sim ?? (await makeMotorInterlockSim({ stepMs: opts.stepMs ?? 10 }));
  let executor = opts.executor;
  if (executor === undefined) {
    const config: TestConfig = {
      ...program.config,
      trace: {
        tags: opts.traceTags ?? program.config.trace.tags,
        sampleObservablesMs: program.config.trace.sampleObservablesMs,
      },
      defaults: {
        ...program.config.defaults,
        ...(opts.maxSimTimeMs !== undefined ? { maxSimTimeMs: opts.maxSimTimeMs } : {}),
      },
    };
    executor = new TestExecutor({ host: sim.host, config, wallNow: opts.wallNow });
  }
  const result = executor.runTest(test, program.suite);
  return { result, executor, sim, test, program };
}

/** Các sự kiện trace của một ref (để assert bảng thời gian). */
export function traceEventsOf(
  result: TestResult,
  ref: string,
): { t: number; value: unknown }[] {
  return result.trace.events
    .filter((e) => e.ref === ref)
    .map((e) => ({ t: e.t, value: e.value }));
}
