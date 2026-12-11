// @vcs/vendor-siemens — P1.1 (M1 §3.3: địa chỉ tuyệt đối), P1.2 (M1 §4: lexer + parser SCL), P1.3 (typecheck + lower + compile).
export { parseAddress, formatAddress } from './address.js';
export type { AbsAddress } from './address.js';
export { parseScl, SclParser, MAX_SCL_DIAGNOSTICS } from './scl/parser.js';
export type { ParseResult } from './scl/parser.js';
export { tokenizeScl, parseLiteralValue } from './scl/lexer.js';
export type { SclToken, TokenizeResult } from './scl/lexer.js';
export {
  typecheckFile,
  emptyCrossFileTables,
  // Đại số kiểu thuần (lower dùng chung, không nhân đôi — P1.3 §18 mục 2).
  widen,
  commonType,
  binaryResultType,
  binaryResultDetail,
  unaryResultType,
  evalConst,
  classifyIntrinsic,
  convertModeFor,
  sclTypeToIrType,
  intrinsicArgTarget,
  interfaceFromSymbols,
  irTypeToFieldType,
  layoutIrFields,
  fbInterfaceStruct,
  isPrimitive,
  irTypeEquals,
  isStrictInteger,
} from './scl/typecheck.js';
export type {
  Section,
  SymbolInfo,
  BlockSymbols,
  TypecheckResult,
  CrossFileTables,
  IntrinsicInfo,
  LayoutFieldDecl,
} from './scl/typecheck.js';
export { lowerFile, obNumber } from './scl/lower.js';
export { compileScl, compileSclProgram, createCompileContext, irToJson, programFromCtx } from './scl/compile.js';
export type { CompileContext } from './scl/compile.js';
export { compileProject } from './scl/compile-project.js';
export type { ProjectSourceFile, CompileProjectOptions, CompileProjectResult } from './scl/compile-project.js';
export type {
  IrProgram,
  IrBlock,
  IrStmt,
  IrExpr,
  IrLValue,
  IrType,
  PrimitiveType,
  BinFn,
  IrInterface,
  IrVar,
  IrField,
  IrDb,
  IrUdt,
  IrObBinding,
  SrcRef,
} from '@vcs/runtime-iec';
export type {
  SrcLoc,
  SclFile,
  SclBlock,
  ObBlock,
  FcBlock,
  FbBlock,
  UdtBlock,
  DbBlock,
  VarSection,
  VarDecl,
  SclType,
  SclStmt,
  AssignStmt,
  SclAssign,
  IfStmt,
  CaseStmt,
  SclCaseLabel,
  ForStmt,
  WhileStmt,
  RepeatStmt,
  ExitStmt,
  ContinueStmt,
  ReturnStmt,
  CallStmt,
  EmptyStmt,
  SclExpr,
  LiteralExpr,
  RefExpr,
  UnaryExpr,
  BinaryExpr,
  CallExpr,
  SclLValue,
  SclRef,
  SclPathElem,
  SclCallArg,
  SclLiteral,
} from './scl/ast.js';
export { locFrom } from './scl/ast.js';
// LAD (M1 §5, P1.6): schema JSON + validate + lower → IR chung với SCL.
export { parseLadBlock, ladBlockSchema, BOX_FNS } from './lad/schema.js';
// Versions (M5, P5.1b): registry + VersionSelector (VF-§3/§4).
export {
  parseRegistryYaml,
  parseTiaVersion,
  tiaVersionsMatch,
  plcsimApiMajor,
} from './versions/registry.js';
export type {
  RegistryEntry,
  SupportLevel,
  VersionRegistry,
  ParsedTiaVersion,
} from './versions/registry.js';
export { selectVersion, legacyProjectWarning } from './versions/selector.js';
export type {
  VersionRequest,
  DetectedEnvironment,
  VersionSelection,
} from './versions/selector.js';
export type { LadBlock, LadNetwork, LadElement, LadOperand, LadConst, LadInterface, LadInterfaceDecl, BoxFn } from './lad/schema.js';
export { validateLad } from './lad/validate.js';
export type { ValidatedLad, ValidatedNetwork, ValidatedElement, ValidatedBox, ResolvedOperand, BoxInput, BoxOutput, ValidateLadOptions } from './lad/validate.js';
export { lowerLad, compileLad, compileLadBlock } from './lad/lower.js';
export type { CompileLadOptions, CompileLadResult } from './lad/lower.js';
// SimaticML import, mode symbols (M5 §9, P5.7).
export { importSimaticML } from './simaticml/import.js';
export type { SimaticFile, SimaticManifest, ImportMode, ImportSimaticMLOptions, ImportSimaticMLResult } from './simaticml/import.js';
export { parseSimaticXml } from './simaticml/xml.js';
export type { ParsedXml, XmlNode } from './simaticml/xml.js';
export { parseSimaticBlock, parseDatatype, datatypeToFieldType, datatypeToIrType, memberToFieldType, udtFieldsMap, parseStartValue, engineeringVersionOf } from './simaticml/interface.js';
export type { SimaticBlock, SimaticMember, SimaticSection, SimaticNetwork, SimaticDatatype, SimaticBlockKind, MemoryLayoutKind } from './simaticml/interface.js';
export { tagTableToTags, dbToTags, signalKindFor, absDbAddress, tagNameForLeaf, detectTableOverlaps, MAX_IMPORT_TAGS } from './simaticml/tags.js';
export type { TagGenOptions, TagGenContext, DbModel, DbTagsResult, OnUnsupported } from './simaticml/tags.js';
export { mergeImportedTags, mergeWithIoList, canonicalAddressKey } from './simaticml/merge.js';
export type { TagConflict, MergeResult } from './simaticml/merge.js';
export { reportToJson, reportToHtml, escapeHtml, REPORT_NOTES } from './simaticml/report.js';
export type { CompatibilityReport, ReportBlock, ReportBlockStatus, ReportMetrics, ReportConflict } from './simaticml/report.js';
export { simaticBlocksToIr, simaticBlocksToLogic, memberToIrType } from './simaticml/convert.js';
export type { ConvertedSimatic, SimaticLogicConvertOptions } from './simaticml/convert.js';
export { simaticInterfaceToIr, createLogicContext, logicBlockToIr, wrapSclBlock, renderIrAsScl } from './simaticml/logic.js';
export type { LogicBlockResult, LogicBlockStatus, LogicMetrics, LogicResult, LogicOptions, LogicContext } from './simaticml/logic.js';
export { reconstructSclText } from './simaticml/structured-text.js';
export type { ReconstructSclResult } from './simaticml/structured-text.js';
export { parseFlgNet, classifyWire, pinDirection, boxSpecFor, FIXED_PARTS } from './simaticml/flgnet.js';
export type { FlgNode, FlgNodeKind, FlgAccess, FlgWire, FlgEnd, PinGraph, ParseFlgNetResult, FlgBoxKind, FlgBoxSpec, ClassifiedWire } from './simaticml/flgnet.js';
export { lowerPinGraph, isKnownIntrinsic, SML_UNSUPPORTED_SENTINEL } from './simaticml/flgnet-lower.js';
export type { FlgLowerContext, LoweredNetwork, LowerFlgNetResult } from './simaticml/flgnet-lower.js';
