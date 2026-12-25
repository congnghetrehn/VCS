// Entry @vcs/server — M0 §8.2.
// Export API cho `vcs serve` và cho test. Entry thư viện thuần, KHÔNG có
// main-guard/side-effect (xem `main.ts`): để guard ở đây thì khi @vcs/server
// bị bundle vào CLI, `import.meta.url` là file dist của CLI và guard chạy
// nhầm main() với argv của CLI.

export { VERSION } from './version.js';
export { createServer } from './server.js';
export type { CreateServerOptions, RunningServer } from './server.js';
export { SimulationService } from './sim-service.js';
export type {
  ServiceState,
  ServiceResult,
  SnapshotDef,
  TagsSnapshot,
  SimulationServiceOptions,
} from './sim-service.js';
export { WsHub } from './ws.js';
export type { WsHubOptions } from './ws.js';
export { resolveServerConfig, isOriginAllowed, DEFAULT_SERVER_CONFIG } from './config.js';
export type { ServerConfig, ServerConfigInput } from './config.js';
export { HmiStore, hmiEtag, HMI_MAX_SCREEN_BYTES } from './hmi-store.js';
export { registerHmiRoutes } from './hmi-routes.js';
export type { HmiRoutesOptions } from './hmi-routes.js';
export { registerRestRoutes } from './routes.js';
export type { ProjectInfo, PlcRoutesContext } from './routes.js';
export { compilePlcDir, discoverPlcFiles, loadPlcProgram, plcExtension, savePlcFile, startPlcControllers } from './plc.js';
export { attachAlarmEngine } from './alarm-service.js';
export type { PlcLoadResult } from './plc.js';
export { SERVER_EXTENSIONS } from './extensions.js';
export { AuthLite, AuthError, generateRoleToken, hashToken, verifyTokenHash, loadWorkspaceTokenHashes, isLoopbackHost } from './auth.js';
export type { AuthContext, AuthLiteOptions, AuditSink } from './auth.js';
export { EventBus, EVENT_RING_SIZE, baseTopic } from './event-bus.js';
export type { ResyncResult, SnapshotProvider } from './event-bus.js';
export { FileService, FileServiceError, FILE_WHITELIST_DIRS, FILE_WHITELIST_FILES } from './files.js';
export type { FileChange } from './files.js';
export { JobService, JobError, LANE_CONCURRENCY } from './jobs.js';
export type { JobContext, JobHandler, JobOutcome, SubmitJobInput } from './jobs.js';
export { WorkspaceService, WorkspaceError, implicitProjectId, SCAFFOLD_DIRS, isExcludedPackagePath, findExamplesDir } from './workspace.js';
export { buildDashboardSummary, countProjectDefinitions, countProjectResults, readRecentActivity } from './dashboard.js';
export type { WorkspaceListOptions } from './workspace.js';
export { ProjectSession, SessionRef, validateProject, stopControllers, SESSION_CLOSE_TIMEOUT_MS } from './project-session.js';
export type { ProjectSessionDeps, ValidatedProject, CloseSessionOptions } from './project-session.js';
export { exportProjectPackage, importProjectPackage, inspectProjectPackage, PACKAGE_LIMITS, PACKAGE_MANIFEST_NAME } from './project-package.js';
export type { ExportPackageOptions, ExportPackageResult, ImportPackageOptions, ImportPackageResult, PackageLimits } from './project-package.js';
export { DataService, DataServiceError, aggregateProblems, readProjectSnapshot } from './data-service.js';
export type { ApplyRenameResult, TransactionHook, UndoEntry } from './data-service.js';
export { SourceService, SourceServiceError, SOURCE_JOB_THRESHOLD_BYTES } from './source-service.js';
export type {
  LegacySuggestion,
  SourceCommitResult,
  SourceFileDiff,
  SourceImpact,
  SourceListResult,
  SourcePreviewOptions,
  SourcePreviewResult,
} from './source-service.js';
export { ConsistencyService, consistencyToCsv, consistencyToXlsx } from './consistency-service.js';
export type { ConsistencyReport, ConsistencySourceInfo } from './consistency-service.js';
export { TopologyService, TopologyServiceError } from './topology-service.js';
export { RunLayoutsService, RunLayoutsServiceError } from './run-layouts-service.js';
export type { TopologySaveResult, TopologySuggestResult } from './topology-service.js';
export { EquipmentParamsService, EquipmentParamsError } from './equipment-params-service.js';
export type { EquipmentParamsResult } from './equipment-params-service.js';
export {
  DesignReviewService,
  DesignReviewServiceError,
  designReviewToCsv,
  designReviewToJson,
  designReviewToXlsx,
} from './design-review-service.js';
export type {
  DesignReviewReport,
  DesignReviewAcceptResult,
  DesignReviewRevokeResult,
} from './design-review-service.js';
export { SequenceService, SequenceServiceError } from './sequence-service.js';
export { VerifyService, VerifyServiceError, coverageToXlsx, VERIFY_CONFIG_PATH, GENERATED_MANIFEST_PATH } from './verify-service.js';
export { BuilderService, BuilderServiceError, MANUAL_TEST_RE, builderSourceOf } from './builder-service.js';
export { RunStoreService, runToDto } from './run-store-service.js';
export { BaselineService, gitInfoOf } from './baseline-service.js';
export type { ExecuteRunInput, PersistRunOptions } from './run-store-service.js';
export { FatService, FatServiceError } from './fat-service.js';
export { EquivalenceService, EquivalenceServiceError } from './equivalence-service.js';
export { MutationService, MutationServiceError } from './mutation-service.js';
export { ReportService, ReportServiceError, MAX_VERIFY_ZIP_BYTES } from './report-service.js';
export type { ReportActor, ReportDownload } from './report-service.js';
export type { FatActor, FatPublish } from './fat-service.js';
