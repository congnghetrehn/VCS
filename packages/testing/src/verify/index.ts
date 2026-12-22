// Sinh test + coverage — @vcs/testing (M6 §9.2/§9.5, P6.3.3).
export {
  generatedToBody,
  parseExistingTests,
  sha256Hex,
  testSignature,
} from './signature.js';
export type { TestBody } from './signature.js';
export {
  buildCandidates,
  buildLegacyMotorCandidate,
  regenerateRecipe,
  reserializeCandidate,
} from './generate-core.js';
export type {
  BuildCandidatesResult,
  CandidateFile,
  GenerateContext,
} from './generate-core.js';
export { classifyManifestDrift, planGeneration } from './plan.js';
export type { ExistingFile, GenerationPlan, PlannedFile } from './plan.js';
export {
  analyzeTestStatic,
  computeCoverage,
  coverageToCsv,
  parseEvidenceResults,
} from './coverage.js';
export type {
  CoverageResult,
  CoverageUniverse,
  EvidenceTest,
} from './coverage.js';
export {
  compareRuns,
  evaluateGate,
  evidenceFromRunRows,
  flakyTests,
  gateExitCode,
  isWaiverActive,
  resolveSetTestIds,
  trendRuns,
} from './runs-core.js';
export type {
  CompareCategory,
  CompareResult,
  CompareTestRow,
  EvidenceRow,
  FlakyItem,
  GateCoverageInput,
  GateEvaluation,
  GateItem,
  GateMutationInput,
  MutationTrendPoint,
  GateSetInput,
  GateVerdict,
  GateWaiverLike,
  RunExpectationSnapshot,
  RunSnapshot,
  RunSummaryLike,
  RunTestSnapshot,
  RunTestStatus,
  SetTestCandidate,
  TrendPoint,
  TrendResult,
} from './runs-core.js';
export {
  DEFINITION_DIRS,
  DEFINITION_ROOT_FILES,
  affectedTests,
  baselineAttachment,
  compareBaselines,
  computeDirty,
  definitionHash,
  diffDefinitionFiles,
  diffEntities,
  isDefinitionPath,
  runIdentityKey,
  sortDefinitionFiles,
} from './baseline-core.js';
export type {
  BaselineCompareResult,
  BaselineSnapshotLike,
  DefinitionDiff,
  DefinitionFile,
  DirtyResult,
  DirtyState,
} from './baseline-core.js';
export {
  MUTANT_OPERATORS,
  MUTATION_CLASSIFICATION_KINDS,
  MUTATION_THRESHOLD,
  MUTATION_TIMEOUT_MS,
  applyMutant,
  applySplice,
  buildMutationReport,
  computeMutationScore,
  listMutantsInFile,
  mulberry32,
  mutateIntLiteral,
  mutateTimeLiteral,
  parseEquivalentNotes,
  renderMutationHtml,
  sampleMutants,
  seededShuffle,
} from './mutation-core.js';
export type {
  EquivalentEntry,
  Mutant,
  MutantOperator,
  MutantRunResult,
  MutantStatus,
  MutationClassificationKind,
  MutationReport,
  MutationRunFile,
  MutationScore,
} from './mutation-core.js';
