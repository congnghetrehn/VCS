// @vcs/training — training engine lõi M6 §10.5 (P6.4.6) +
// instructor/trainee/debrief lõi thuần (P6.4.7).
export {
  normalizeTrainingEvents,
  scoreTraining,
  resolveTrainingAction,
  trainingTimelineDue,
  trainingTimelineDueMs,
} from './engine.js';
export {
  escapeTrainingHtml,
  redactScenarioForTrainee,
  redactScoreForTrainee,
  renderTrainingDebriefHtml,
  trainingCanonicalJson,
  trainingCheckpointCanonical,
  trainingDebriefCanonical,
  trainingEventsCanonical,
  trainingFrozen,
  trainingTimelineStates,
} from './instructor.js';
export type {
  TrainingCheckpointCanonicalInput,
  TrainingCommandLike,
  TrainingDebriefComment,
  TrainingDebriefData,
  TrainingTimelineState,
  TrainingTimelineStateKind,
} from './instructor.js';
export type {
  TrainingRuleStatus,
  TrainingRuleResult,
  TrainingScoreResult,
  TrainingRawInput,
  TrainingTimelineDue,
} from './engine.js';
