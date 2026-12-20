// @vcs/schemas — P0.2 (M0 §4).
// Package độc lập (không import package nào khác, M0 §3.5).
export {
  dataTypeSchema,
  tagValueSchema,
  srcRefSchema,
  diagnosticSchema,
  diag,
  formatDiagnostic,
  hasErrors,
  sortDiagnostics,
} from './common.js';
export type {
  DataType,
  TagValue,
  SignalKind,
  IoArea,
  MemArea,
  TagOwner,
  Unsub,
  SrcRef,
  Diagnostic,
} from './common.js';
export {
  DurationError,
  tryParseDuration,
  parseDuration,
  formatDuration,
  durationSchema,
} from './duration.js';
export { defineDiagnostics, PRJ_CATALOG, COM_CATALOG, SCL_CATALOG, LAD_CATALOG, PL_CATALOG, IO_CATALOG, TS_CATALOG, CE_CATALOG, HMI_CATALOG, BRG_CATALOG, PSA_CATALOG, S7_CATALOG, VER_CATALOG, SML_CATALOG, TIA_CATALOG, STO_CATALOG, JOB_CATALOG, AUTH_CATALOG, WA_CATALOG, PJ_CATALOG, REF_CATALOG, SRC_CATALOG, CON_CATALOG, TOP_CATALOG, DR_CATALOG, REC_CATALOG, PID_CATALOG, RUN_CATALOG, IO_CODES, CE_CODES, DIAGNOSTIC_CODE_RE } from './diagnostics-catalog.js';
export type { DiagnosticInfo, DiagnosticCatalog, IoCode, CeCode } from './diagnostics-catalog.js';
export { equipmentFileSchema, equipmentInstanceSchema, sourceSpecSchema } from './equipment.js';
export type { EquipmentInstance, SourceSpec } from './equipment.js';
export {
  SIGNAL_FAULT_KINDS,
  SIGNAL_FAULT_PARAMS,
  signalFaultTypeSchema,
  faultTimingSchema,
  faultRequestSchema,
  faultInfoSchema,
} from './fault.js';
export type { SignalFaultType, FaultTarget, FaultTiming, FaultRequest, FaultInfo } from './fault.js';
export { canonicalFieldSchema, importProfileSchema, ioCodeSchema, ruleSeveritySchema, transformStepSchema } from './import-profile.js';
export type { CanonicalField, ImportProfile, RuleSeverity, TransformStep } from './import-profile.js';
export {
  DEFAULT_CE_SYMBOLS,
  ceActionSchema,
  ceColumnRefSchema,
  ceOrientationSchema,
  ceProfileSchema,
} from './ce-profile.js';
export type { CeAction, CeColumnRef, CeOrientation, CeProfile } from './ce-profile.js';
export { bindingsActionSchema, bindingsJsonSchema, bindingsSchema } from './bindings.js';
export type { Bindings, BindingsAction, BindingsEquipment, BindingsPermissive, BindingsStep } from './bindings.js';
export {
  DEFAULT_EQUIPMENT_CODE_TO_MODEL,
  DEFAULT_NAMING_CONVENTION,
  DEFAULT_TAG_PATTERN,
  namingConfigSchema,
  namingConventionSchema,
} from './naming.js';
export type { NamingConfig, NamingConvention } from './naming.js';
export { parseYamlWithSchema, levenshtein, zodIssueParams } from './yaml.js';
export type { YamlShape, ParseYamlResult } from './yaml.js';
export { controllerIdSchema, controllerSchema, projectSchema, PROJECT_SHAPE } from './project.js';
export type { ControllerDef, ProjectConfig, ProjectConfigInput } from './project.js';
export {
  TAG_NAME_RE,
  isValidAddressLight,
  tagSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  createTagCatalog,
} from './tags.js';
export type { Scaling, TagSignal, TagDef, TagsFile, TagCatalog } from './tags.js';
export { migrations, migrateProject } from './migrate.js';
export type { Migration } from './migrate.js';
export {
  simStateSchema,
  topicPayloadSchema,
  gatewayStatsSchema,
  commsStatusSchema,
  commsLogSchema,
  commsLogEntrySchema,
} from './protocol.js';
export type {
  SimState,
  TopicPayload,
  TestProgressMessage,
  GatewayStats,
  CommsStatus,
  CommsLogEntry,
} from './protocol.js';

export { ROLES, ACTIONS, ROLE_ACTIONS, can, roleSchema, actionSchema, ROLE_TOKEN_RE, roleOfToken } from './roles.js';
export type { Role, Action } from './roles.js';
export {
  apiErrorSchema,
  paginationQuerySchema,
  pageSchema,
  fileEntrySchema,
  fileReadSchema,
  fileWriteBodySchema,
  fileRenameBodySchema,
  jobLaneSchema,
  jobStateSchema,
  jobSummarySchema,
  auditEntrySchema,
  envHealthSchema,
  tokenHashSchema,
  workspaceConfigSchema,
  workspaceProjectIndexSchema,
  projectIdSchema,
  workspaceKindSchema,
  projectSummarySchema,
  currentProjectSchema,
  workspaceInfoSchema,
  createProjectBodySchema,
  duplicateProjectBodySchema,
  openProjectResultSchema,
  deletedProjectTombstoneSchema,
  renameProjectBodySchema,
  exportProjectBodySchema,
  deleteProjectBodySchema,
  packageFileEntrySchema,
  packageManifestSchema,
  packageJobSchema,
  dashboardStageSchema,
  dashboardSummarySchema,
} from './api.js';
export type {
  ApiError,
  PaginationQuery,
  FileEntry,
  FileRead,
  FileWriteBody,
  FileRenameBody,
  JobLane,
  JobState,
  JobSummary,
  AuditEntry,
  EnvHealth,
  WorkspaceConfig,
  WorkspaceProjectIndex,
  ProjectId,
  WorkspaceKind,
  ProjectSummary,
  CurrentProject,
  WorkspaceInfo,
  CreateProjectBody,
  DuplicateProjectBody,
  OpenProjectResult,
  DeletedProjectTombstone,
  RenameProjectBody,
  ExportProjectBody,
  DeleteProjectBody,
  PackageFileEntry,
  PackageManifest,
  PackageJob,
  DashboardStage,
  DashboardSummary,
} from './api.js';
export {
  PROTOCOL_V2,
  topicSchema,
  helloV2Schema,
  welcomeV2Schema,
  subscribeV2Schema,
  unsubscribeV2Schema,
  resyncV2Schema,
  commandV2Schema,
  clientMessageV2Schema,
  eventV2Schema,
  resultV2Schema,
  errorV2Schema,
  serverMessageV2Schema,
} from './protocol-v2.js';
export type {
  Topic,
  HelloV2,
  WelcomeV2,
  ResyncV2,
  CommandV2,
  ClientMessageV2,
  EventV2,
  ResultV2,
  ErrorV2,
  ServerMessageV2,
} from './protocol-v2.js';
export {
  SOURCE_KINDS,
  SOURCE_ID_RE,
  SHA256_RE,
  SOURCE_FILE_LIMIT_BYTES,
  isProjectRelativePath,
  projectRelativePathSchema,
  sourceKindSchema,
  sourceStatusSchema,
  sourceIdSchema,
  sourceEntrySchema,
  sourcesFileSchema,
  tableProfileSchema,
  scadaEntitySchema,
  scadaEntitiesFileSchema,
} from './sources.js';
export type { SourceKind, SourceStatus, SourceEntry, SourcesFile, TableProfile, ScadaEntity, ScadaEntitiesFile } from './sources.js';
export {
  CONSISTENCY_SETS,
  consistencyAddressSchema,
  consistencyCellSchema,
  consistencyEntitySchema,
  consistencyEquipmentSchema,
  consistencyFindingSchema,
  consistencyResultSchema,
  consistencyRowSchema,
  consistencySetIdSchema,
  consistencySummarySchema,
} from './consistency.js';
export type {
  ConsistencyAddress,
  ConsistencyCell,
  ConsistencyEntity,
  ConsistencyEquipment,
  ConsistencyFinding,
  ConsistencyResult,
  ConsistencyRow,
  ConsistencySetId,
  ConsistencySummary,
} from './consistency.js';
export {
  TOPOLOGY_EDGE_KINDS,
  EMPTY_TOPOLOGY,
  topologyEdgeKindSchema,
  topologyNodeSchema,
  topologyEdgeSchema,
  topologyFileSchema,
  topologyEvidenceSchema,
  topologySuggestionSchema,
  topologyEquipmentSummarySchema,
  topologyResponseSchema,
  topologySaveBodySchema,
  topologySuggestBodySchema,
} from './topology.js';
export type {
  TopologyEdgeKind,
  TopologyNode,
  TopologyEdge,
  TopologyFile,
  TopologyEvidence,
  TopologySuggestion,
  TopologyEquipmentSummary,
  TopologyResponse,
  TopologySaveBody,
  TopologySuggestBody,
} from './topology.js';
export {
  equipmentParamEditSchema,
  equipmentParamsBodySchema,
  paramValuesEqual,
  effectiveParamValue,
  applyEquipmentParamEdits,
  diffEquipmentParams,
} from './equipment-params.js';
export type {
  EquipmentParamEdit,
  EquipmentParamsBody,
  EquipmentParamChange,
  ApplyParamEditsResult,
} from './equipment-params.js';
export {
  DESIGN_REVIEW_RULES,
  designReviewRuleSchema,
  designReviewSubjectSchema,
  designReviewKey,
  designReviewAcceptanceSchema,
  acceptanceSubject,
  acceptanceKey,
  designReviewFileSchema,
  designReviewEvidenceSchema,
  designReviewFindingSchema,
  designReviewRuleStatusSchema,
  designReviewSummarySchema,
  designReviewResultSchema,
  designReviewAcceptBodySchema,
  designReviewRevokeBodySchema,
} from './design-review.js';
export type {
  DesignReviewRule,
  DesignReviewSubject,
  DesignReviewAcceptance,
  DesignReviewFile,
  DesignReviewEvidence,
  DesignReviewFinding,
  DesignReviewRuleStatus,
  DesignReviewSummary,
  DesignReviewResult,
  DesignReviewAcceptBody,
  DesignReviewRevokeBody,
} from './design-review.js';

export {
  journalSourceSchema,
  journalAppliedSchema,
  journalEventSchema,
  recordingControllerModeSchema,
  recordingHeaderSchema,
  recordingFooterSchema,
  RecordingFormatError,
  serializeRecording,
  parseRecording,
  recordingStartBodySchema,
  recordingSummarySchema,
  replayResultSchema,
  historyQuerySchema,
} from './recording.js';
export type {
  JournalSource,
  JournalApplied,
  JournalEvent,
  JournalEventKind,
  JournalEventInput,
  RecordingControllerMode,
  RecordingHeader,
  RecordingFooter,
  RecordingFile,
  RecordingStartBody,
  RecordingSummary,
  ReplayResult,
  HistoryQuery,
} from './recording.js';
export {
  RUN_LAYOUT_ID_RE,
  SCOPE_MAX_SIGNALS,
  EMPTY_RUN_LAYOUTS,
  watchItemSchema,
  watchGroupSchema,
  scopeSignalSchema,
  scopeTriggerSchema,
  runLayoutSchema,
  runLayoutsFileSchema,
  runLayoutsResponseSchema,
  runLayoutsSaveBodySchema,
} from './run-layouts.js';
export type {
  WatchItem,
  WatchGroup,
  ScopeSignal,
  ScopeTrigger,
  RunLayout,
  RunLayoutsFile,
  RunLayoutsResponse,
  RunLayoutsSaveBody,
} from './run-layouts.js';

export {
  runEventSourceSchema,
  runEventCategorySchema,
  runEventSchema,
  projectPlantEvents,
  projectAuditEvents,
  projectJournalEvents,
  projectDiagnosticEvents,
  projectRunEvents,
  sortRunEvents,
  filterRunEvents,
  countRunEvents,
  runEventsToCsv,
  runEventsToJson,
  faultScheduleView,
  countLiveFaultSchedules,
  RUN_SOURCE_KINDS,
  snapshotControllerSchema,
  snapshotEntrySchema,
  snapshotIndexSchema,
  EMPTY_SNAPSHOT_INDEX,
  SnapshotIndexError,
  parseSnapshotIndex,
  serializeSnapshotIndex,
  upsertSnapshotEntry,
  removeSnapshotEntry,
  snapshotCapability,
  snapshotCreateBodySchema,
  runEventsQuerySchema,
} from './run-console.js';
export type {
  RunEventSource,
  RunEventCategory,
  RunEvent,
  PlantEventInput,
  AuditEventInput,
  DiagnosticEventInput,
  RunEventProjectionInput,
  RunEventAxis,
  RunEventFilter,
  FaultScheduleView,
  RunSourceKind,
  SnapshotController,
  SnapshotEntry,
  SnapshotIndex,
  SnapshotCreateBody,
  RunEventsQuery,
} from './run-console.js';
