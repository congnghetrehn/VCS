// @vcs/signals — deterministic signal primitives (P8.0a, tier-C A).
// Pure package: no I/O, no Date.now/Math.random, no PLC writes.

export { gaussianCosOnly, lagStep, quantizeHalfAway, rateLimitStep, type Rand } from './math.js';
export { childSeed, createRng, hash32, type RngState } from './seed.js';
export {
  validatePrimitive, worstQuality,
  type Diagnostic, type PrimitiveSpec, type Quality, type Sample,
} from './primitive.js';
export { createPrimitive, type Primitive, type PrimitiveOptions, type PrimitiveState } from './primitives.js';
export {
  canonicalJson, restoreSnapshot, snapshotHash, takeSnapshot, type SignalSnapshot,
} from './state.js';
