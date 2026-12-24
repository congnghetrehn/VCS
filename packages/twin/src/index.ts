// @vcs/twin — 3D twin read-only lõi thuần (M6 §12, P6.6.1 +
// P6.6.2 mapping/scene nhiều model/behaviors Q1–Q3=A,
// docs/plans/P6.6.2.md, docs/skills/SKILL-3d-twin.md).
// Không three.js/I/O/ghi tag ở lõi; renderer web + host server/CLI
// ở biên.
export {
  DEFAULT_GLB_LIMITS,
  MAX_DATA_URI_IMAGE_BYTES,
  MAX_GLB_ACCESSORS,
  MAX_GLB_ANIMATIONS,
  MAX_GLB_BUFFER_VIEWS,
  MAX_GLB_BYTES,
  MAX_GLB_DRAWN_VERTICES,
  MAX_GLB_IMAGES,
  MAX_GLB_JSON_BYTES,
  MAX_GLB_MATERIALS,
  MAX_GLB_MESHES,
  MAX_GLB_NODES,
  MAX_GLB_PRIMITIVES,
  MAX_GLB_SKINS,
  MAX_GLB_TEXTURES,
  MAX_GLB_TRIANGLES,
  MAX_TEXTURE_DIMENSION,
  MAX_TEXTURE_PIXELS_TOTAL,
  imageDimensions,
  validateGlb,
} from './glb.js';
export type { GlbLimits, GlbNodeStats, GlbStats, GlbValidation } from './glb.js';
export {
  MAX_TWIN_YAML_BYTES,
  MAX_TWIN_YAML_DEPTH,
  parseTwinYaml,
  parseTwinYamlWithSchema,
} from './yaml-safe.js';
export type { TwinYamlResult, TwinYamlSchemaResult } from './yaml-safe.js';
export {
  DEFAULT_TWIN_COLORS,
  TWIN_REL_PATH,
  canSeeTwinInternal,
  filterTwinDiagnosticsForRole,
  nodeIsBound,
  parseTwinDef,
  parseTwinModelRef,
  resolveTwinScene,
  twinBehaviorsForRole,
  twinInternalIds,
  twinModelInstances,
  twinNodeInstanceId,
  twinNodesForRole,
} from './def.js';
export type { ParseTwinDefResult, TwinModelRef } from './def.js';
export {
  estimateTwinDrawnTriangles,
  resolveTwinBindings,
  twinStatsMap,
} from './binding.js';
export type { TwinStatsByInstance } from './binding.js';
export {
  MAX_TWIN_ACCESSOR_BYTES,
  MAX_TWIN_BEHAVIORS,
  MAX_TWIN_MODEL_INSTANCES,
  TWIN_SCENE_BUDGET_LIMITS,
  estimateTwinSceneBudget,
  saturatingAdd,
  saturatingMul,
} from './scene.js';
export type { TwinSceneBudget } from './scene.js';
export {
  MAX_TWIN_BEHAVIOR_SPEED_DEG_PER_SEC,
  evaluateTwinBehaviors,
  normalizeTwinAngleDeg,
  twinBehaviorProperty,
} from './behavior.js';
export type {
  TwinBehaviorAxis,
  TwinBehaviorEvaluation,
  TwinBehaviorInput,
  TwinBehaviorNodeTransform,
  TwinBehaviorResult,
} from './behavior.js';
export {
  applyTwinMappingToNode,
  applyTwinMappingYaml,
  suggestTwinMappings,
  twinNameTokens,
  validateTwinMappingAssignment,
} from './mapping.js';
export type {
  TwinCatalog,
  TwinCatalogAlarm,
  TwinCatalogEquipment,
  TwinCatalogTag,
} from './binding.js';
export {
  TWIN_QUALITY_SETTINGS,
  deriveTwinNodeState,
  estimateTwinDrawCalls,
  nextTwinQuality,
  planTwinInstancing,
  twinFallbackDecision,
} from './state.js';
export type {
  InstancingGroup,
  TwinFallbackDecision,
  TwinNodeLiveInput,
  TwinQuality,
  TwinQualitySettings,
} from './state.js';
export { validatePackTwinContent } from './pack-content.js';
export type { TwinPackContentFile } from './pack-content.js';
