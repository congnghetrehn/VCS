// @vcs/runtime-iec — P1.1 (M1 §3: kiểu, bộ nhớ, layout).
export { TYPE_INFO, sizeOf, isIntegerType, isFloatType, isBitStringType } from './types.js';
export type { TypeInfo } from './types.js';
export { MemoryArea, DbStore } from './memory.js';
export type { MemoryScalarType } from './memory.js';
export { layoutStruct, layoutDb, layoutFbDb } from './layout.js';
export type { FieldType, FieldDecl, FieldInfo, StructLayout } from './layout.js';
export type {
  PrimitiveType,
  IrType,
  IrField,
  IrVar,
  IrInterface,
  SrcRef,
  IrBlock,
  IrDb,
  IrUdt,
  IrObBinding,
  IrProgram,
  BinFn,
  IrExpr,
  IrLValue,
  IrStmt,
} from './ir.js';
// P1.4 — interpreter + SoftPlc (M1 §7–§8, §10).
export { FaultCollector, ProgrammingError } from './faults.js';
export type { RuntimeFault, RuntimeFaultCode } from './faults.js';
export {
  wrapInt16,
  wrapInt32,
  wrapUnsigned,
  roundHalfEven,
  convertChecked,
  intBinary,
  shiftOp,
} from './arithmetic.js';
export { createIntrinsicRegistry } from './intrinsics.js';
export type { IntrinsicFn, IntrinsicRegistry } from './intrinsics.js';
export { buildTagAddressMap, parsePlcRef, canonicalRef, symbolicAddress, parseSymbolicAddress, leavesFromFieldInfos, leavesFromIrFields, symbolicDbsFromProgram } from './tagmap.js';
export type { TagAddr, TagAddressMap, ParsedRef, SymbolicLeaf, SymbolicDbDef, BuildTagAddressMapOptions } from './tagmap.js';
export { Interpreter, createFrame, initDbStore } from './interpreter.js';
export type {
  Frame,
  Ref,
  DbView,
  LocalValue,
  CompiledBlock,
  SysCallHandler,
  PlcMemory,
} from './interpreter.js';
export { SoftPlc, dbNumbersForProgram } from './softplc.js';
export type { SoftPlcConfig, ScanInfo, SoftPlcSnapshot } from './softplc.js';
export { softPlcExtension } from './extension.js';
// P1.5 — system block (M1 §9).
export { getStdBlockDef, stdBlockInterface, STD_BLOCKS, createStdSysCalls, initialPidState, stepPid, isPidCompactAlias, PID_COMPACT_ALIAS_WARNING } from './std/index.js';
export type { StdBlockDef, StdBlockKind, StdBlockName, StdFieldDecl, PidInputs, PidMode, PidOutputs, PidState, PidStepResult } from './std/index.js';
// P1.7 — golden runner (M1 §12.1).
export { GoldenError, parseGoldenYaml, runGolden } from './golden/runner.js';
export type { GoldenResult } from './golden/runner.js';
export type { GoldenCase, GoldenStep, GoldenValue, GoldenExpect } from './golden/schema.js';
