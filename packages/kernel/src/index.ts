// @vcs/kernel — P0.3 (M0 §6.1–6.5, 6.9) + P0.4 (M0 §6.6–6.8, 6.10).
// Demo controller ở subpath riêng `@vcs/kernel/demo`, không export ở đây.
export { ManualClock } from './clock.js';
export type { SimClock } from './clock.js';
export { TagError, SimComponentError, ProjectInvalidError } from './errors.js';
export type { TagErrorCode } from './errors.js';
export { TagDB, validateTagValue } from './tags.js';
export { TagBroker } from './broker.js';
export type {
  BrokerChange,
  BrokerHooks,
  BrokerTag,
  BrokerValue,
  TagBrokerOptions,
  WriteFail,
  WriteResult,
} from './broker.js';
export type {
  TagHandle,
  TagSource,
  Quality,
  TagMeta,
  Tag,
  TagChange,
  TagDBOptions,
  TagDBSnapshot,
  TagValueError,
} from './tags.js';
export { TagDbIoBus } from './iobus.js';
export type { IoPort, IoBus } from './iobus.js';
export { TraceHasher } from './hasher.js';
export type { Phase, StepResult, SimComponent } from './component.js';
export type {
  AdapterCapabilities,
  AdapterTimeScale,
  ControllerAdapter,
  ControllerConfig,
  ControllerDiagnostics,
  ControllerIntrospection,
} from './component.js';
export { isIntrospectable, isWatchable } from './component.js';
export { SimulationOrchestrator } from './orchestrator.js';
export type {
  StepHooks,
  ExternalCommand,
  OrchestratorOptions,
  SimSnapshot,
  SimEvents,
} from './orchestrator.js';
export { createSimulation } from './builder.js';
export type {
  ControllerKey,
  ControllerFactory,
  SimulationProject,
  BuildCtx,
  SimulationExtension,
  SimulationBundle,
} from './builder.js';
export { Pacer } from './pacer.js';
export type { PacerOptions } from './pacer.js';
export { InputJournal, JournalError } from './journal.js';
export type { JournalClock } from './journal.js';
export {
  RecordingCapture,
  recordingProjectHash,
  recordingControllerModes,
  recordingDeterministic,
} from './recording.js';
export type { RecordingCaptureOptions } from './recording.js';
export { ReplayError, replayRecording, replayRecordingWithTrace, NOOP_REPLAY_APPLIER } from './replay.js';
export { RecordingTraceCapture, TRACE_CAPTURE_DEFAULT_CAP } from './recording-trace.js';
export type { TraceCaptureOptions } from './recording-trace.js';
export type { JournalReplayApplier, ReplayOptions } from './replay.js';
export {
  TraceStore,
  HistoryStore,
  downsampleLttb,
  downsampleMinMax,
  TRACE_DEFAULT_CAP_BYTES,
  TRACE_POINT_BYTES,
} from './trace.js';
export type { TracePoint, TraceStoreOptions, HistoryMethod, HistoryResult } from './trace.js';
