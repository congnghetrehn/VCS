// @vcs/signals/math — pure deterministic math (tier-C A, PREP-05-31).
// gaussianCosOnly: sigma=0 -> 0, no rand call; sigma>0 -> exactly 2 rand
// calls, u1 = 1 - rand(), cos branch only, spare discarded.
// Legacy M2 rngGaussian (spare) stays in plant; never merge the two paths.

export type Rand = () => number;

/** Box-Muller cos-only. See header for rand-call contract. */
export function gaussianCosOnly(rand: Rand, sigma: number): number {
  if (sigma === 0) return 0;
  const u1 = 1 - rand();
  const u2 = rand();
  return sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** First-order lag step: y += (target - y) * (1 - exp(-dt/tau)). */
export function lagStep(y: number, target: number, dtMs: number, tauMs: number): number {
  return y + (target - y) * (1 - Math.exp(-dtMs / tauMs));
}

/** Quantize to step, half away from zero (tier-C A). */
export function quantizeHalfAway(value: number, step: number): number {
  return Math.sign(value) * Math.round(Math.abs(value) / step) * step;
}

/** Rate limit in engineering units per second (tier-C A). */
export function rateLimitStep(y: number, target: number, dtMs: number, limitPerSec: number): number {
  const maxDelta = (limitPerSec * dtMs) / 1000;
  const delta = target - y;
  if (delta > maxDelta) return y + maxDelta;
  if (delta < -maxDelta) return y - maxDelta;
  return target;
}
