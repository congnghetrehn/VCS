// @vcs/importers — đọc I/O list CSV/XLSX + mapping + transform (M2 §8).
// P2.5 commit 6: read-csv + sniff + read-xlsx + header-detect/mapping/
// profile + transform + CLI; docs (commit 7).
export type { CanonicalField, ImportProfile, RuleSeverity, TransformStep } from '@vcs/schemas';

export { decodeText, DELIMITER_CANDIDATES, sniffDelimiter, sniffEncoding } from './io-list/sniff.js';
export type { DelimiterSniff, EncodingSniff, SniffEncoding } from './io-list/sniff.js';
export { ImportReadError, readCsvFile, readCsvText } from './io-list/read-csv.js';
export type { CellValue, RawGrid, ReadCsvOptions, SheetInfo } from './io-list/read-csv.js';
export { applyFillDown, columnLetterToIndex, listSheets, parseMergeRange, readXlsxBuffer, readXlsxFile } from './io-list/read-xlsx.js';
export type { MergeRange, ReadXlsxOptions } from './io-list/read-xlsx.js';
export { detectHeader } from './io-list/header-detect.js';
export type { HeaderGuess } from './io-list/header-detect.js';
export {
  columnIndexToLetter,
  detectFillDownColumns,
  FIELD_SYNONYMS,
  findStationAreaColumns,
  headerRowIndex,
  normalizeColumnName,
  suggestMapping,
} from './io-list/mapping.js';
export type { MappingConflict, MappingConfidence, MappingSuggestion, SuggestMappingResult } from './io-list/mapping.js';
export { buildProfile, loadProfile, matchesProfile, saveProfile } from './io-list/profile.js';
export { applyTransforms, gridToRecords } from './io-list/transform.js';
export type { IoRecord, TransformChange, TransformResult } from './io-list/transform.js';
export {
  addressBitRange,
  deriveFromModule,
  deriveKindFromAddress,
  deriveType,
  normalizeAddress,
  parseModuleStart,
  rangesOverlap,
} from './io-list/address.js';
export type { AddressArea, AddressBitRange, AddressSize, NormalizeAddressResult, ParsedAddress } from './io-list/address.js';
export {
  extractDeriveColumns,
  normalizeImport,
  normalizeTagName,
  parsePolarity,
  parseSignalType,
} from './io-list/normalize.js';
export type { DeriveColumns, NormalizeOptions, NormalizedSignal, TagCleanKind } from './io-list/normalize.js';
export { isEmptyRow, recordRowNumbers, resolveSeverity, validateImport } from './io-list/validate.js';
export type { AssignedTag, ValidateOptions, ValidateResult, ValidateStats } from './io-list/validate.js';
export { diffTags, tagFields } from './io-list/diff.js';
export { loadNamingConvention, NamingConventionError, parseNamingConvention } from './io-list/naming.js';
export type { LoadNamingConventionResult } from './io-list/naming.js';
export {
  assignRoles,
  clamp01,
  descKeywordMatches,
  eqcodeLetters,
  equipmentConfidence,
  firstToken,
  groupSignals,
  normalizeDescText,
  normalizedSignalsToInputs,
  parseTag,
  scoreModel,
  scoreRole,
  scoreRoleDetails,
  stripEquipmentPrefix,
  SUGGEST_EPS,
  suggest,
  tagDefsToInputs,
  truncateToSeparator,
} from './io-list/suggest.js';
export type {
  AmbiguousSignal,
  AssignedSignal,
  AssignRolesResult,
  GroupedSignal,
  ModelScore,
  ParsedTag,
  RoleScoreDetails,
  SignalGroup,
  SuggestedSignal,
  Suggestion,
  SuggestInput,
  SuggestResult,
} from './io-list/suggest.js';
export type { DiffOptions, DiffResult, RenameCandidate, SkippedManual, TagChange } from './io-list/diff.js';
export { applyCommit, compareTagDefs, safetyNetCheck, serializeTags } from './io-list/commit.js';
export { buildApplySuggestions, serializeEquipment } from './io-list/apply.js';
export type {
  ApplySuggestionOptions,
  ApplySuggestionsResult,
  SkippedSuggestion,
} from './io-list/apply.js';
export { buildReport, escapeHtml, reportToHtml, reportToJson } from './io-list/report.js';
export type { ImportReport, ImportReportStats } from './io-list/report.js';

export {
  TABLE_FIELDS,
  TABLE_REQUIRED_FIELDS,
  suggestTableMapping,
  gridHeaders,
  coerceCellValue,
  parseTableGrid,
  parseEquipmentList,
  diffEquipmentParams,
  parseScadaTags,
  serializeScadaEntities,
  buildTableProfile,
  serializeTableProfile,
  parseTableProfile,
  isTableKind,
} from './table/table-import.js';
export type {
  TableKind,
  TableMappingSuggestion,
  TableRecord,
  ParseTableResult,
  EquipmentListRow,
  ParseEquipmentListResult,
  ParamChange,
  ParamChangeAction,
  EquipmentDiffResult,
  ParseScadaResult,
} from './table/table-import.js';

export {
  DEFAULT_INTAKE_LIMITS,
  intakeDiag,
  intakeSnapshotSchema,
  parseIntakeSnapshot,
  resolveIntakeLimits,
} from './intake/model.js';
export type {
  IntakeAddOn,
  IntakeCounts,
  IntakeCoverage,
  IntakeDataType,
  IntakeFact,
  IntakeInspectResult,
  IntakeInspectWithViewerResult,
  IntakeInstruction,
  IntakeLimits,
  IntakeModule,
  IntakeNode,
  IntakeOperand,
  IntakeProgram,
  IntakeProtectedBlock,
  IntakeRoutine,
  IntakeRoutineBody,
  IntakeRung,
  IntakeTag,
  IntakeTask,
  IntakeViewerSnapshot,
  IntakeXrefEntry,
  IntakeXrefUse,
  RungBinarySource,
  RungHealth,
} from './intake/model.js';
export { buildIntakeXref, buildViewerSnapshot } from './intake/viewer.js';
export type { ViewerSnapshotInput } from './intake/viewer.js';
export {
  buildIntakeDiffPackage,
  intakeDiffContentHash,
  renderIntakeDiffHtml,
  renderIntakeDiffJson,
  renderIntakeDiffXlsx,
  verifyIntakeDiffPackage,
} from './intake/diff-report.js';
export type {
  IntakeDiffExportFormat,
  IntakeDiffPackageManifest,
  IntakeDiffReportMeta,
  IntakeDiffVerifyResult,
} from './intake/diff-report.js';
export { diffIntakeSnapshots, normalizeOperandText, normalizeQuotedName } from './intake/diff.js';
export type {
  IntakeDiff,
  IntakeDiffCategory,
  IntakeDiffField,
  IntakeDiffItem,
  IntakeDiffKind,
  IntakeDiffResult,
  IntakeDiffSide,
  IntakeDiffState,
} from './intake/diff.js';
export {
  clearRungHealthCache,
  findPackagedSidecarDir,
  getRungHealth,
  loadRungManifest,
  packagedSidecarDirCandidates,
  parseRungManifest,
  rungManifestSchema,
  sha256File,
} from './intake/rung-manifest.js';
export type {
  RungHealthOptions,
  RungManifest,
  RungManifestEntry,
} from './intake/rung-manifest.js';
export {
  filteredSidecarEnv,
  mapRungDiagnostic,
  mapRungOpen,
  parseSidecarJson,
  runSidecar,
  rungDoctorSchema,
  rungErrorSchema,
  rungOpenSchema,
} from './intake/rung-sidecar.js';
export type {
  MappedRungOpen,
  RungDiagnostic,
  RungDoctor,
  RungError,
  RungOpen,
  SidecarFailureKind,
  SidecarRunOptions,
  SidecarRunResult,
} from './intake/rung-sidecar.js';
export { preflightArchive, prepareArchiveCopy } from './intake/archive-guard.js';
export type {
  ArchiveEntryInfo,
  ArchivePreflight,
  PreparedArchive,
} from './intake/archive-guard.js';
export { inspectArchive, inspectArchiveWithViewer } from './intake/inspect.js';
export type { InspectArchiveOptions } from './intake/inspect.js';
