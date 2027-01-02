// Canonical snapshot vcs.signalState/1 (PREP-05-33).
// Hash is sha256 of canonical JSON without the hash field; restore is strict.

import { createHash } from 'node:crypto';
import type { Primitive, PrimitiveState } from './primitives.js';

export interface SignalSnapshot {
  schema: 'vcs.signalState/1';
  k: number;
  tMs: number;
  primitives: Record<string, PrimitiveState>;
  hash: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, v]) => `${JSON.stringify(key)}:${canonicalJson(v)}`);
  return `{${entries.join(',')}}`;
}

export function snapshotHash(body: Omit<SignalSnapshot, 'hash'>): string {
  return createHash('sha256').update(canonicalJson(body)).digest('hex');
}

export function takeSnapshot(primitives: Primitive[], k: number, dtMs: number): SignalSnapshot {
  const body = {
    schema: 'vcs.signalState/1' as const,
    k,
    tMs: k * dtMs,
    primitives: Object.fromEntries(primitives.map((p) => [p.id, p.state()])),
  };
  return { ...body, hash: snapshotHash(body) };
}

/** Strict restore: unknown/missing id or hash mismatch throws SGN-E, no defaults. */
export function restoreSnapshot(primitives: Primitive[], snap: SignalSnapshot): void {
  if ((snap.schema as string) !== 'vcs.signalState/1') throw new Error(`SGN-E009 snapshot schema ${snap.schema}`);
  const { hash, ...body } = snap;
  if (snapshotHash(body) !== hash) throw new Error('SGN-E002 snapshot hash mismatch; refusing restore');
  const ids = new Set(primitives.map((p) => p.id));
  for (const id of Object.keys(snap.primitives)) {
    if (!ids.has(id)) throw new Error(`SGN-E007 snapshot unknown primitive id ${id}`);
  }
  for (const p of primitives) {
    const state = snap.primitives[p.id];
    if (!state) throw new Error(`SGN-E002 snapshot missing primitive ${p.id}`);
    p.restore(state);
  }
}
