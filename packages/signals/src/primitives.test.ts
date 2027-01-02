import { describe, expect, it } from 'vitest';
import golden from '../golden/primitives.json' with { type: 'json' };
import {
  createPrimitive, gaussianCosOnly, restoreSnapshot, takeSnapshot,
  validatePrimitive, type PrimitiveSpec,
} from './index.js';

const dt = { dtMs: 100, seed: 42 };
const run = (spec: PrimitiveSpec, n: number, input?: number) => {
  const p = createPrimitive(spec, dt);
  return Array.from({ length: n }, () => p.step(input).value);
};

describe('golden tier-C A', () => {
  it('golden file carries schema/tierC/hash', () => {
    expect(golden.schema).toBe('vcs.signalGolden/1');
    expect(golden.tierC).toBe('A-PREP-05-22');
    expect(golden.hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('step inclusive boundary', () => {
    expect(run({ type: 'step', id: 's', from: 2, to: 5, atMs: 300 }, 5)).toEqual([2, 2, 2, 5, 5]);
  });
  it('ramp holds at ends', () => {
    expect(run({ type: 'ramp', id: 'r', from: 0, to: 10, startMs: 0, endMs: 1000 }, 11))
      .toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it('sine phase radians', () => {
    const v = run({ type: 'sine', id: 'sin', offset: 1, amplitude: 2, periodMs: 400, phaseRad: 0 }, 5);
    [1, 3, 1, -1, 1].forEach((e, i) => { expect(v[i]).toBeCloseTo(e, 9); });
  });
  it('lag k0=y0 before update', () => {
    const v = run({ type: 'firstOrderLag', id: 'lag', tauMs: 100, y0: 0 }, 5, 10);
    [0, 6.3212055883, 8.6466471676, 9.5021293163, 9.8168436111]
      .forEach((e, i) => { expect(v[i]).toBeCloseTo(e, 9); });
  });
  it('delay explicit buffer', () => {
    const p = createPrimitive({ type: 'delay', id: 'd', delayMs: 200, buffer: [0, 0] }, dt);
    expect([1, 2, 3, 4, 5].map((x) => p.step(x).value)).toEqual([0, 0, 1, 2, 3]);
  });
  it('quantize half away from zero', () => {
    const p = createPrimitive({ type: 'quantize', id: 'q', step: 0.5 }, dt);
    expect([0.24, 0.25, 0.26, -0.25].map((x) => p.step(x).value)).toEqual([0, 0.5, 0.5, -0.5]);
  });
  it('noise sigma=0 consumes no rand; sigma>0 exactly 2/sample', () => {
    let calls = 0;
    const rand = () => { calls++; return 0.5; };
    expect(gaussianCosOnly(rand, 0)).toBe(0);
    expect(calls).toBe(0);
    gaussianCosOnly(rand, 1);
    expect(calls).toBe(2);
    const p = createPrimitive({ type: 'noise', id: 'n0', sigma: 0 }, dt);
    p.step(); p.step();
    expect((p.state() as { randCalls: number }).randCalls).toBe(0);
  });
  it('drift/spike/rateLimit/stuckAt/dropout', () => {
    expect(run({ type: 'drift', id: 'dr', base: 10, ratePerSec: 0.5 }, 3)).toEqual([10, 10.05, 10.1]);
    expect(run({ type: 'spike', id: 'sp', base: 1, amplitude: 7, atMs: 200, widthSamples: 1 }, 4)).toEqual([1, 1, 8, 1]);
    expect(run({ type: 'rateLimit', id: 'rl', limitPerSec: 10, y0: 0 }, 3, 5)).toEqual([1, 2, 3]);
    const stuck = createPrimitive({ type: 'stuckAt', id: 'st', value: 4.2, startMs: 200, endMs: 400 }, dt);
    expect([0, 0, 0, 0, 0, 0].map((x) => stuck.step(x).quality))
      .toEqual(['good', 'good', 'uncertain', 'uncertain', 'uncertain', 'good']);
    const drop = createPrimitive({ type: 'dropout', id: 'do', startMs: 200, endMs: 300, lastGood: 9 }, dt);
    expect([1, 2, 3, 4, 5].map((x) => drop.step(x))).toEqual([
      { value: 1, quality: 'good' }, { value: 2, quality: 'good' },
      { value: 2, quality: 'bad' }, { value: 2, quality: 'bad' },
      { value: 5, quality: 'good' },
    ]);
  });
  it('compose sum/chain/follow + quality worst wins', () => {
    const sum = createPrimitive({ type: 'sum', id: 'sum', children: [
      { type: 'step', id: 'a', from: 1, to: 1, atMs: 0 },
      { type: 'drift', id: 'b', base: 10, ratePerSec: 0 },
    ] }, dt);
    expect(sum.step().value).toBe(11);
    const chain = createPrimitive({ type: 'chain', id: 'ch', stages: [
      { type: 'firstOrderLag', id: 'lag', tauMs: 100, y0: 0 },
      { type: 'quantize', id: 'q', step: 0.5 },
    ] }, dt);
    expect(chain.step(10).value).toBe(0);
    expect(chain.step(10).value).toBe(6.5);
    const follow = createPrimitive(
      { type: 'follow', id: 'f', delayMs: 100, buffer: [0], rateLimitPerSec: 100, y0: 0 }, dt);
    expect([10, 10, 10].map((x) => follow.step(x).value)).toEqual([0, 10, 10]);
  });
});

describe('validator SGN', () => {
  it('unknown/missing/domain fields are errors', () => {
    expect(validatePrimitive({ type: 'delay', id: 'd', delayMs: 200 }, 100)[0]?.code).toBe('SGN-E002');
    expect(validatePrimitive({ type: 'noise', id: 'n', sigma: 1, bogus: 1 }, 100)[0]?.code).toBe('SGN-E001');
    expect(validatePrimitive({ type: 'noise', id: 'n', sigma: -1 }, 100)[0]?.code).toBe('SGN-E003');
    expect(validatePrimitive({ type: 'wat', id: 'x' }, 100)[0]?.code).toBe('SGN-E009');
  });
});

describe('seed/state/snapshot', () => {
  it('adding another source does not change existing stream', () => {
    const a1 = createPrimitive({ type: 'noise', id: 'A', sigma: 1 }, dt);
    const seq1 = Array.from({ length: 20 }, () => a1.step().value);
    const a2 = createPrimitive({ type: 'noise', id: 'A', sigma: 1 }, dt);
    const b = createPrimitive({ type: 'noise', id: 'B', sigma: 1 }, dt);
    const seq2 = Array.from({ length: 20 }, () => { b.step(); return a2.step().value; });
    expect(seq2).toEqual(seq1);
  });
  it('snapshot rewind reproduces samples; tampered hash refused', () => {
    const p = createPrimitive({ type: 'noise', id: 'n', sigma: 2 }, dt);
    for (let i = 0; i < 5; i++) p.step();
    const snap = takeSnapshot([p], 5, 100);
    const first = Array.from({ length: 5 }, () => p.step().value);
    restoreSnapshot([p], snap);
    expect(Array.from({ length: 5 }, () => p.step().value)).toEqual(first);
    expect(() => { restoreSnapshot([p], { ...snap, hash: '0'.repeat(64) }); }).toThrow(/SGN-E/);
  });
  it('PD8-9 NaN input isolated, state not infected', () => {
    const p = createPrimitive({ type: 'firstOrderLag', id: 'lag', tauMs: 100, y0: 0 }, dt);
    p.step(10);
    expect(p.step(Number.NaN).quality).toBe('bad');
    expect(p.step(10).value).toBeCloseTo(6.321205588285577, 9);
  });
});
