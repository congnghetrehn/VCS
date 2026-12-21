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
