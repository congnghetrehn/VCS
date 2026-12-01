// @vcs/testing — DSL test + macro (M3 §3, P3.2).
export { loadTestFile, readStdMacros } from './load.js';
export type {
  LoadedExpect,
  LoadedTest,
  LoadTestFileOptions,
  LoadTestFileResult,
  TestProgram,
} from './load.js';
export { expandSteps, MAX_MACRO_DEPTH } from './macros.js';
export type { MacroExpandContext, MacroExpandResult } from './macros.js';
export {
  macroDefSchema,
  rawEnvelopeSchema,
  testFileJsonSchema,
  testFileSchema,
  testFileSchemaCi,
  PARAM_NAME_RE,
  TEST_ID_RE,
} from './schema.js';
export type {
  MacroDef,
  TestConfig,
  TestDef,
  TestExpect,
  TestFile,
  TestStep,
} from './schema.js';
