// Seed derivation (PREP-05-33): childSeed = FNV-1a hash32(parent + ":" + sourceId).
// Adding/removing/reordering other sources never changes an existing stream.

export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function childSeed(parentSeed: number, sourceId: string): number {
  return hash32(String(parentSeed) + ':' + sourceId);
}

export interface RngState { a: number }

/** mulberry32 PRNG with explicit JSON state (no spare). */
export function createRng(seed: number): { rand: () => number; state: () => RngState; restore: (s: RngState) => void } {
  let a = seed >>> 0;
  return {
    rand: () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state: () => ({ a }),
    restore: (s) => { a = s.a >>> 0; },
  };
}
