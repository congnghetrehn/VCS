// Store Run console — @vcs/web (P6.2.3): defs/values/quality/forced
// từ topic `tags` WS v2 (snapshot + delta chỉ số toàn cục), buffer
// series sống cho scope (điểm thay đổi, trần/tag lộ dropped), dấu
// nháy khi đổi. Overview/Watch/Scope dùng chung một nguồn sự thật.

import { create } from 'zustand';
import type { DataType, Scaling, TagValue } from '@vcs/schemas';
import { onShellTopic } from '../shell/shell-connection.js';
import { mergeLivePoints, type SeriesPoint } from './run-core.js';

export interface RunTagDef {
  name: string;
  type: DataType;
  area: 'I' | 'Q' | 'M' | 'DB';
  address: string;
  controller: string;
  description?: string;
  owner: 'plant' | 'controller' | 'free';
  writable: boolean;
  scaling?: Scaling;
  equipment?: string;
  role?: string;
  kind?: 'DI' | 'DO' | 'AI' | 'AO' | null;
}

export type RunQuality = 'good' | 'bad' | 'uncertain';

/** Trần điểm sống giữ mỗi tag trong phiên trình duyệt. */
export const LIVE_SERIES_CAP = 20_000;

export interface RunState {
  defs: RunTagDef[];
  values: TagValue[];
  qualities: RunQuality[];
  forced: Array<{ ref: string; value: TagValue }>;
  simTimeMs: number;
  /** Chỉ số def đổi ở delta gần nhất + mốc wall (nháy watch). */
  changed: ReadonlySet<number>;
  changedAtMs: number;
  /** Buffer điểm sống theo tên tag (bool 0/1, analog số). */
  series: ReadonlyMap<string, SeriesPoint[]>;
  droppedLive: number;
  snapshotReady: boolean;
  applySnapshot: (data: unknown) => void;
  applyDelta: (data: unknown) => void;
  markForced: (ref: string, value: TagValue | undefined) => void;
}

function asRecord(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null
    ? (data as Record<string, unknown>)
    : null;
}

function numericPoint(t: number, value: TagValue): SeriesPoint | undefined {
  if (typeof value === 'boolean') return { t, v: value ? 1 : 0 };
  if (typeof value === 'number' && Number.isFinite(value)) return { t, v: value };
  return undefined;
}

export const useRunStore = create<RunState>()((set, get) => ({
  defs: [],
  values: [],
  qualities: [],
  forced: [],
  simTimeMs: 0,
  changed: new Set(),
  changedAtMs: 0,
  series: new Map(),
  droppedLive: 0,
  snapshotReady: false,

  applySnapshot(data) {
    const rec = asRecord(data);
    if (rec === null || !Array.isArray(rec['defs']) || !Array.isArray(rec['values'])) return;
    const defs = rec['defs'] as RunTagDef[];
    const values = rec['values'] as TagValue[];
    const qualities = Array.isArray(rec['qualities'])
      ? (rec['qualities'] as RunQuality[])
      : defs.map((): RunQuality => 'uncertain');
    const forced = Array.isArray(rec['forced'])
      ? (rec['forced'] as Array<{ ref: string; value: TagValue }>)
      : [];
    const simTimeMs = typeof rec['simTimeMs'] === 'number' ? rec['simTimeMs'] : 0;
    const prev = get();
    // Reset/lùi thời gian: trục mới, buffer cũ trộn vào sẽ sai im lặng.
    const series = new Map<string, SeriesPoint[]>(
      simTimeMs < prev.simTimeMs ? [] : prev.series,
    );
    let dropped = simTimeMs < prev.simTimeMs ? 0 : prev.droppedLive;
    defs.forEach((def, i) => {
      const value = values[i];
      if (value === undefined) return;
      const point = numericPoint(simTimeMs, value);
      if (point === undefined) return;
      const merged = mergeLivePoints(series.get(def.name) ?? [], [point], LIVE_SERIES_CAP);
      series.set(def.name, merged.points);
      dropped += merged.dropped;
    });
    set({
      defs,
      values: [...values],
      qualities: [...qualities],
      forced: [...forced],
      simTimeMs,
      changed: new Set(),
      series,
      droppedLive: dropped,
      snapshotReady: true,
    });
  },

  applyDelta(data) {
    const rec = asRecord(data);
    if (rec === null || !Array.isArray(rec['changes'])) return;
    const prev = get();
    if (!prev.snapshotReady) return;
    const simTimeMs =
      typeof rec['simTimeMs'] === 'number' ? rec['simTimeMs'] : prev.simTimeMs;
    const values = [...prev.values];
    const changed = new Set<number>();
    const series = new Map(prev.series);
    let dropped = prev.droppedLive;
    for (const entry of rec['changes'] as unknown[]) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const index = entry[0] as number;
      const value = entry[1] as TagValue;
      const def = prev.defs[index];
      if (def === undefined) continue;
      values[index] = value;
      changed.add(index);
      const point = numericPoint(simTimeMs, value);
      if (point !== undefined) {
        const merged = mergeLivePoints(series.get(def.name) ?? [], [point], LIVE_SERIES_CAP);
        series.set(def.name, merged.points);
        dropped += merged.dropped;
      }
    }
    if (changed.size === 0) {
      // Delta rỗng vẫn mang simTime mới (behavior quay theo simTime
      // không được đứng yên chỉ vì không tag nào đổi).
      if (simTimeMs !== prev.simTimeMs) set({ simTimeMs });
      return;
    }
    set({
      values,
      simTimeMs,
      changed,
      changedAtMs: Date.now(),
      series,
      droppedLive: dropped,
    });
  },

  markForced(ref, value) {
    const prev = get().forced.filter((f) => f.ref !== ref);
    set({ forced: value === undefined ? prev : [...prev, { ref, value }] });
  },
}));

/**
 * Đăng ký topic tags khi view run mount (refcount ở shell-connection).
 * Snapshot đến ngay khi subscribe; delta 10 Hz sau đó.
 */
export function subscribeRunTags(): () => void {
  return onShellTopic('tags', (event) => {
    const store = useRunStore.getState();
    if (event.type === 'snapshot' || event.type === 'tags.snapshot') {
      store.applySnapshot(event.data);
    } else if (event.type === 'tags.delta') {
      store.applyDelta(event.data);
    }
  });
}

/** Tag theo tên → chỉ số def (undefined khi chưa snapshot/không có). */
export function runTagIndex(defs: readonly RunTagDef[], name: string): number | undefined {
  const i = defs.findIndex((d) => d.name === name);
  return i < 0 ? undefined : i;
}
