// @vcs/analysis — reference graph/rename (M6 §7.4) + sổ nguồn (§7.1) +
// nhất quán A/B/C (§7.3, P6.1.3), lõi thuần không I/O.
export {
  buildReferenceGraph,
  entityKey,
  impactOf,
  type DuplicateDefinition,
  type EntityKind,
  type EntityRef,
  type ImpactResult,
  type ProjectFile,
  type RefEdge,
  type RefEntity,
  type ReferenceGraph,
  type Span,
} from './graph.js';
export {
  previewRename,
  type RenameEdit,
  type RenameFileChange,
  type RenameFileRename,
  type RenameKind,
  type RenameOptions,
  type RenamePreview,
} from './rename.js';
export {
  SOURCES_FILE,
  parseSourcesFile,
  serializeSourcesFile,
  computeSourceStatus,
  toSourceView,
  slugifySourceId,
  uniqueSourceId,
  sourceFilePath,
  sourceProfilePath,
  upsertSource,
  removeSource,
  headersMatch,
  lineDiffText,
  type SourceView,
  type ParseSourcesResult,
} from './sources.js';
export {
  normalizeConsistencyKey,
  parseConsistencyAddress,
  formatConsistencyAddress,
  normalizeConsistencyType,
  normalizeConsistencyUnit,
  descriptionTokens,
  descriptionSimilarity,
  type NormalizedConsistencyType,
  type ConsistencyTypeKind,
} from './consistency.js';
