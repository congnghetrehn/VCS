// @vcs/store — RunStore (SQLite) + ArtifactStore (M6, P6.0.2).
export { openSqlDriver } from './driver.js';
export type { SqlDriver, SqlParam, SqlRunResult, SqlStatement } from './driver.js';
export { StoreError, asStoreError } from './errors.js';
export { MIGRATIONS, LATEST_SCHEMA_VERSION, migrationChecksum } from './migrations.js';
export type { Migration } from './migrations.js';
export { openStore, isNetworkPath } from './store.js';
export type { OpenStoreOptions, RunStore } from './store.js';
export { StoreRepo, newRecordId } from './repo.js';
export type {
  ArtifactRecord,
  AuditRecord,
  AlarmHistoryKind,
  AlarmHistoryState,
  AlarmHistoryRecord,
  OperatorActionKind,
  OperatorActionRecord,
  HistoryEpochReason,
  HistoryEpochRecord,
  HistoryPointRecord,
  HistorySeriesRecord,
  HistoryStatsRecord,
  BaselineRecord,
  BaselineGateVerdict,
  FatDeviationRecord,
  FatResultRecord,
  FatSessionRecord,
  FatWitnessConfirmationRecord,
  JobRecord,
  Page,
  PunchHistoryRecord,
  PunchItemRecord,
  SignatureRecord,
  RunKind,
  RunRecord,
  RunSource,
  GateVerdict,
  RunTestStatus,
  RunTestRecord,
  RunExpectationRecord,
  WaiverScopeKind,
  GateWaiverRecord,
  ListRunsOptions,
  RecordingRecord,
  RunTraceRecord,
  MutationOperator,
  MutationResultStatus,
  MutationClassificationKind,
  MutationResultRecord,
  MutationClassificationRecord,
  TrainingSessionState,
  TrainingSessionRecord,
  TrainingEventRecord,
  TrainingCommandKind,
  TrainingCommandRecord,
  TrainingCheckpointRecord,
  TrainingCommentRecord,
  TrainingDebriefRecord,
  TrainingSessionOriginRecord,
} from './repo.js';
export { ArtifactStore, ARTIFACT_ID_RE, sha256Hex } from './artifacts.js';
export type { GcDryRunResult, PutArtifactResult } from './artifacts.js';
