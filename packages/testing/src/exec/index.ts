// @vcs/testing — executor M3 §4 + §6 (public API của exec).
// P3.3: host (định tuyến E1) + trace + pace + monitors + executor.
export { createHostResolver, OrchestratorTestHost, TestHostError } from './host.js';
export type { OrchestratorHostOptions, TestHost } from './host.js';
export { createMonitor } from './monitors.js';
export type { ExpectationMonitor, MonitorDef, MonitorOutcome } from './monitors.js';
export { TestExecutor } from './executor.js';
export type { CompileTestResult, TestExecutorOptions } from './executor.js';
export type {
  ExpectationResult,
  ExpStatus,
  StepLog,
  TestResult,
  TestStatus,
} from './types.js';
export { TestPacer } from './pace.js';
export type { PaceMode, TestPacerOptions } from './pace.js';
export { TRACE_MAX_EVENTS, TraceStore } from './trace.js';
export type { TraceData, TraceEvent, TraceStoreOptions } from './trace.js';
