// @vcs/analysis — reference graph + rename preview thuần (M6 §7.4, P6.1.1).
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
