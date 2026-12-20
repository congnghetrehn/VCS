// System block — @vcs/runtime-iec (M1 §9, P1.5).

export { getStdBlockDef, stdBlockInterface, STD_BLOCKS, isPidCompactAlias, PID_COMPACT_ALIAS_WARNING } from './defs.js';
export type { StdBlockDef, StdBlockKind, StdBlockName, StdFieldDecl } from './defs.js';
export { createStdSysCalls, stdDef } from './handlers.js';
export { initialPidState, stepPid } from './pid.js';
export type { PidInputs, PidMode, PidOutputs, PidState, PidStepResult } from './pid.js';
