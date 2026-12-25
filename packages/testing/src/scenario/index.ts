// Thư viện kịch bản — @vcs/testing (M6 §9.1, P6.3.1).
export {
  defaultCopyId,
  loadScenarioTemplateYaml,
  scenarioFileName,
  scenarioTemplateHash,
  serializeScenarioTemplate,
} from './template.js';
export type { LoadedScenarioTemplate } from './template.js';
export {
  applicableEquipment,
  checkApplicability,
  expandScenarioTemplate,
} from './expand.js';
export type {
  ApplicabilityResult,
  ScenarioExpandContext,
  ScenarioExpandResult,
  ScenarioUnbound,
} from './expand.js';
export {
  buildScenarioLibrary,
  entryFromYaml,
  isLegacyPlantScenario,
  loadScenarioSetsYaml,
  matchScenarioSet,
  summarizeEntry,
  summarizeSets,
} from './library.js';
export type {
  LoadedScenarioSets,
  ScenarioLibrary,
  ScenarioTemplateEntry,
} from './library.js';
export { coreScenarioEntries } from './core.js';
export { ScenarioLibraryError, ScenarioProjectLibrary } from './project-library.js';
