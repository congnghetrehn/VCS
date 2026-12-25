// @vcs/packs — data pack + Library Manager lõi (M6 §11.4, P6.5.1).
export {
  DEFAULT_PACK_LIMITS,
  PACK_ALLOWED_EXTENSIONS,
  PACK_COMPAT_VERSION,
  buildSha256Sums,
  comparePackVersions,
  packExtension,
  packGlobMatches,
  packPathProblem,
  packVersionSatisfies,
  resolvePackLimits,
  sha256Hex,
  svgPrecheckProblem,
  validatePackFiles,
} from './validate.js';
export type {
  PackFileInput,
  PackContentValidator,
  PackLimits,
  SvgSanitizer,
  ValidatePackOptions,
  ValidatePackResult,
  ValidatedPack,
} from './validate.js';
export { crc32, readPackZip, writePackZip } from './zip.js';
export type { ReadPackZipResult } from './zip.js';
export {
  PackError,
  installPackFiles,
  loadPackDir,
  loadPackZipBuffer,
  loadPackZipFile,
  readPackDirFiles,
  readPacksLock,
  serializePacksLock,
  swapPackDir,
  writePacksLock,
} from './loader.js';
export {
  createPackPathProblem,
  createPackZip,
  diffPacks,
  entryToSummary,
  listProjectPackFiles,
  packImpact,
  providedContentIds,
  readProjectFileForCreate,
  scanPackRegistry,
  scanProjectTextFiles,
  secretPatternLabel,
} from './registry.js';
export type {
  CreatePackInput,
  PackRegistry,
  ProjectTextFile,
  RegistryEntry,
  ScanRegistryOptions,
} from './registry.js';
export { BUILTIN_PACK_IDS, builtinPacks } from './builtin.js';
export {
  MOTOR_DOL_DSL_YAML,
  VALVE_ONOFF_DSL_YAML,
} from './builtin-equipment-dsl.js';
export type { BuiltinPack } from './builtin.js';
