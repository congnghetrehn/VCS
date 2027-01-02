// Primitive runtime (tier-C A). Pure, deterministic, sim time only.
// k=0 at t=0; boundaries inclusive (later side); lag emits y0 before update.

import { gaussianCosOnly, lagStep, quantizeHalfAway, rateLimitStep } from './math.js';
import { childSeed, createRng } from './seed.js';
import { validatePrimitive, worstQuality, type PrimitiveSpec, type Quality, type Sample } from './primitive.js';

export type PrimitiveState = Record<string, unknown>;

export interface Primitive {
  id: string;
  step: (input?: number) => Sample;
  state: () => PrimitiveState;
  restore: (s: PrimitiveState) => void;
}

export interface PrimitiveOptions { dtMs: number; seed?: number }

export function createPrimitive(spec: PrimitiveSpec, opts: PrimitiveOptions): Primitive {
  const errors = validatePrimitive(spec, opts.dtMs);
  if (errors.length > 0) {
    throw new Error(errors.map((d) => `${d.code} ${d.object} ${d.path}: ${d.message} (${d.hint})`).join('; '));
  }
  const dtMs = opts.dtMs;
  const seed = opts.seed ?? 0;
  let k = 0;
  const tMs = () => k * dtMs;
  // PD8-9: non-finite runtime input is isolated, state untouched.
  const isolated = (input: number | undefined, lastGood: number): Sample | undefined =>
    input !== undefined && !Number.isFinite(input) ? { value: lastGood, quality: 'bad' } : undefined;

  switch (spec.type) {
    case 'step': return simple(spec.id, () => (tMs() >= spec.atMs ? spec.to : spec.from), () => k, (v) => { k = v; });
    case 'ramp': return simple(spec.id, () => {
      const t = tMs();
      if (t <= spec.startMs) return spec.from;
      if (t >= spec.endMs) return spec.to;
      return spec.from + ((spec.to - spec.from) * (t - spec.startMs)) / (spec.endMs - spec.startMs);
    }, () => k, (v) => { k = v; });
    case 'sine': return simple(spec.id, () =>
      spec.offset + spec.amplitude * Math.sin((2 * Math.PI * tMs()) / spec.periodMs + spec.phaseRad),
    () => k, (v) => { k = v; });
    case 'drift': return simple(spec.id, () => spec.base + (spec.ratePerSec * tMs()) / 1000, () => k, (v) => { k = v; });
    case 'noise': {
      const rng = createRng(childSeed(seed, spec.id));
      let randCalls = 0;
      const rand = () => { randCalls++; return rng.rand(); };
      return {
        id: spec.id,
        step: () => { const v = gaussianCosOnly(rand, spec.sigma); k++; return { value: v, quality: 'good' }; },
        state: () => ({ k, rngA: rng.state().a, randCalls }),
        restore: (s) => { k = s.k as number; rng.restore({ a: s.rngA as number }); randCalls = s.randCalls as number; },
      };
    }
    case 'spike': return simple(spec.id, () => {
      const startK = Math.round(spec.atMs / dtMs);
      return k >= startK && k < startK + spec.widthSamples ? spec.base + spec.amplitude : spec.base;
    }, () => k, (v) => { k = v; });
    case 'delay': {
      let buf = [...spec.buffer]; let idx = 0;
      return {
        id: spec.id,
        step: (input = 0) => {
          const bad = isolated(input, buf[idx] ?? 0); if (bad) { k++; return bad; }
          const out = buf.length === 0 ? input : buf[idx]!;
          if (buf.length > 0) { buf[idx] = input; idx = (idx + 1) % buf.length; }
          k++; return { value: out, quality: 'good' };
        },
        state: () => ({ k, buf: [...buf], idx }),
        restore: (s) => { k = s.k as number; buf = [...(s.buf as number[])]; idx = s.idx as number; },
      };
    }
    case 'firstOrderLag': {
      let y = spec.y0; let started = false;
      return {
        id: spec.id,
        step: (input = 0) => {
          const bad = isolated(input, y); if (bad) { k++; return bad; }
          if (!started) { started = true; k++; return { value: y, quality: 'good' }; }
          y = lagStep(y, input, dtMs, spec.tauMs); k++;
          return { value: y, quality: 'good' };
        },
        state: () => ({ k, y, started }),
        restore: (s) => { k = s.k as number; y = s.y as number; started = s.started as boolean; },
      };
    }
    case 'rateLimit': {
      let y = spec.y0;
      return {
        id: spec.id,
        step: (input = 0) => {
          const bad = isolated(input, y); if (bad) { k++; return bad; }
          y = rateLimitStep(y, input, dtMs, spec.limitPerSec); k++;
          return { value: y, quality: 'good' };
        },
        state: () => ({ k, y }),
        restore: (s) => { k = s.k as number; y = s.y as number; },
      };
    }
    case 'quantize': {
      let lastGood = 0;
      return {
        id: spec.id,
        step: (input = 0) => {
          const bad = isolated(input, lastGood); if (bad) { k++; return bad; }
          lastGood = quantizeHalfAway(input, spec.step); k++;
          return { value: lastGood, quality: 'good' };
        },
        state: () => ({ k, lastGood }),
        restore: (s) => { k = s.k as number; lastGood = s.lastGood as number; },
      };
    }
    case 'stuckAt': return {
      id: spec.id,
      step: (input = 0) => {
        const t = tMs(); k++;
        return t >= spec.startMs && t <= spec.endMs
          ? { value: spec.value, quality: 'uncertain' }
          : { value: input, quality: 'good' };
      },
      state: () => ({ k }), restore: (s) => { k = s.k as number; },
    };
    case 'dropout': {
      let lastGood = spec.lastGood;
      return {
        id: spec.id,
        step: (input = 0) => {
          const t = tMs(); k++;
          if (t >= spec.startMs && t <= spec.endMs) return { value: lastGood, quality: 'bad' };
          if (Number.isFinite(input)) lastGood = input;
          return { value: input, quality: Number.isFinite(input) ? 'good' : 'bad' };
        },
        state: () => ({ k, lastGood }),
        restore: (s) => { k = s.k as number; lastGood = s.lastGood as number; },
      };
    }
    case 'sum': case 'product': {
      const children = spec.children.map((c) => createPrimitive(c, opts));
      return {
        id: spec.id,
        step: (input) => {
          let value = spec.type === 'sum' ? 0 : 1;
          let quality: Quality = 'good';
          for (const child of children) {
            const s = child.step(input);
            value = spec.type === 'sum' ? value + s.value : value * s.value;
            quality = worstQuality(quality, s.quality);
          }
          k++; return { value, quality };
        },
        state: () => ({ k, children: Object.fromEntries(children.map((c) => [c.id, c.state()])) }),
        restore: (s) => {
          k = s.k as number;
          const map = s.children as Record<string, PrimitiveState>;
          for (const c of children) c.restore(map[c.id]!);
        },
      };
    }
    case 'chain': {
      const stages = spec.stages.map((c) => createPrimitive(c, opts));
      return {
        id: spec.id,
        step: (input) => {
          let value = input ?? 0;
          let quality: Quality = 'good';
          for (const stage of stages) {
            const s = stage.step(value);
            value = s.value; quality = worstQuality(quality, s.quality);
          }
          k++; return { value, quality };
        },
        state: () => ({ k, stages: stages.map((c) => c.state()) }),
        restore: (s) => {
          k = s.k as number;
          (s.stages as PrimitiveState[]).forEach((st, i) => { stages[i]!.restore(st); });
        },
      };
    }
    case 'follow': {
      let buf = [...spec.buffer]; let idx = 0; let y = spec.y0;
      return {
        id: spec.id,
        step: (input = 0) => {
          const bad = isolated(input, y); if (bad) { k++; return bad; }
          const target = buf.length === 0 ? input : buf[idx]!;
          if (buf.length > 0) { buf[idx] = input; idx = (idx + 1) % buf.length; }
          y = rateLimitStep(y, target, dtMs, spec.rateLimitPerSec); k++;
          return { value: y, quality: 'good' };
        },
        state: () => ({ k, buf: [...buf], idx, y }),
        restore: (s) => { k = s.k as number; buf = [...(s.buf as number[])]; idx = s.idx as number; y = s.y as number; },
      };
    }
  }

  function simple(id: string, value: () => number, getK: () => number, setK: (v: number) => void): Primitive {
    return {
      id,
      step: () => { const v = value(); setK(getK() + 1); return { value: v, quality: 'good' }; },
      state: () => ({ k: getK() }),
      restore: (s) => { setK(s.k as number); },
    };
  }
}
