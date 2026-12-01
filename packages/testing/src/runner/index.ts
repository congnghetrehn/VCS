// @vcs/testing — runner M3 §3.4 + §11.1 (P3.4).
export { computeProjectHash, computeResultsHash, computeTestHash, normalizeTextForHash } from './hash.js';
export { TestRunner, syntheticTestResult } from './runner.js';
export type {
  CeResultMatrix,
  CreateHostOptions,
  RequirementDef,
  RequirementTrace,
  RunMeta,
  RunResult,
  RunSelection,
  RunSummary,
  RunWarning,
  SimulationFactory,
  TestProgress,
  TestRunnerMetaInput,
  TestRunnerOptions,
  UnboundItem,
} from './types.js';
export { RESULTS_SCHEMA_VERSION } from './types.js';
