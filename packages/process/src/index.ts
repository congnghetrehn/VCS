// @vcs/process — Process Model Kit + Equipment Model DSL lõi
// (M6 §11.1, P6.5.2 Q1–Q3=A, docs/plans/P6.5.2.md).
export { BLOCK_SPECS, blockSpec, clamp, hashString32, rngNext } from './blocks.js';
export type { BlockSpec, ParamKind, ParamSpec } from './blocks.js';
export {
  MAX_PROCESS_EXPR_CHARS,
  MAX_PROCESS_SERIES_POINTS,
  MAX_PROCESS_BLOCKS,
  MAX_PROCESS_BLOCK_STEPS,
  MAX_PROCESS_SAMPLES,
  MAX_PROCESS_STEPS,
  ProcessEngine,
  compileProcessGraph,
  parseDurationS,
  parseProcessGraphYaml,
  runProcessGraph,
} from './graph.js';
export type {
  BlockState,
  CompiledBlock,
  CompiledProcessGraph,
  CompileGraphResult,
  InputSource,
  ProcessRunOptions,
  ProcessRunResult,
  ProcessSeriesPoint,
  ProcessSnapshot,
  ProcessStepResult,
} from './graph.js';
export {
  EquipmentInstance,
  MAX_EQUIPMENT_GOLDEN_STEPS,
  MAX_EQUIPMENT_GOLDEN_WORK,
  canonicalJson,
  compileEquipmentModel,
  equipmentGoldenHash,
  parseEquipmentModelYaml,
  runEquipmentGolden,
  validateEquipmentModelYaml,
} from './equipment.js';
export type {
  CompiledEquipmentModel,
  EquipmentGoldenMismatch,
  EquipmentGoldenResult,
  EquipmentStepResult,
} from './equipment.js';
export { validatePackProcessContent } from './pack-content.js';
export type { PackContentFile } from './pack-content.js';
export {
  MAX_PROCESS_YAML_BYTES,
  MAX_PROCESS_YAML_DEPTH,
  parseSafeYaml,
  parseSafeYamlWithSchema,
} from './yaml-safe.js';
export type { SafeYamlResult, SafeYamlSchemaResult } from './yaml-safe.js';
