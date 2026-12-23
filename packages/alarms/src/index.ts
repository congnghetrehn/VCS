// @vcs/alarms — alarm engine lõi M6 §10.2 (P6.4.1).
export { AlarmEngine, AlarmError, alarmExprValue } from './engine.js';
export type {
  AlarmState,
  AlarmEventKind,
  AlarmEvent,
  AlarmView,
  AlarmHost,
  AlarmEngineOptions,
} from './engine.js';
export { suggestAlarms, SUGGEST_CLASSES } from './suggest.js';
export type { CeSuggestInput, AlarmSuggestion, AlarmSuggestPreview } from './suggest.js';
export { serializeAlarmsYaml } from './serialize.js';
export { computeAlarmStats } from './stats.js';
export type { AlarmHistoryPoint, AlarmStatRow, AlarmStats } from './stats.js';
