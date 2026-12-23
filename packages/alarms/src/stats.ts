// Thống kê alarm chattering/standing/flood — @vcs/alarms (M6 §10.2
// HM-06, P6.4.2 Q2=A). Thuần, sim time, tính từ alarms_history
// append-only + view hiện hành; ngữ nghĩa tính tay ở
// docs/plans/P6.4.2.md mục 4 (cửa sổ trượt đóng [t, t+window],
// chattering/flood là ">" ngưỡng, standing là ">" ngưỡng).

import type { AlarmStatisticsConfig } from '@vcs/schemas';
import type { AlarmEventKind, AlarmState, AlarmView } from './engine.js';

export interface AlarmHistoryPoint {
  alarmId: string;
  kind: AlarmEventKind;
  simMs: number;
}

export interface AlarmStatRow {
  id: string;
  class: string;
  state: AlarmState;
  activations: number;
  /** activated + cleared trong lịch sử đã đọc. */
  transitions: number;
  /** Đỉnh số chuyển trạng thái trong một cửa sổ chattering. */
  maxTransitionsInWindow: number;
  chattering: boolean;
  standing: boolean;
  /** simMs − activeSinceMs khi đang active/cleared-unack, không thì null. */
  standingMs: number | null;
  lastActivatedMs: number | null;
}

export interface AlarmStats {
  config: AlarmStatisticsConfig;
  simMs: number;
  /** Lịch sử đọc chạm trần: kết luận chattering/flood là giới hạn dưới. */
  historyTruncated: boolean;
  historyPoints: number;
  rows: AlarmStatRow[];
  chatteringIds: string[];
  standingIds: string[];
  flood: {
    isFlood: boolean;
    /** Đỉnh số activated mọi alarm trong một cửa sổ flood. */
    peakActivations: number;
    peakWindowStartMs: number | null;
  };
  byClass: Record<string, { total: number; active: number; unack: number }>;
  totals: { activations: number; transitions: number; acknowledged: number; shelved: number };
}

/** Đỉnh số mốc trong bất kỳ cửa sổ đóng [t, t+windowMs] (hai con trỏ). */
function peakInWindow(sortedMs: readonly number[], windowMs: number): { peak: number; startMs: number | null } {
  let peak = 0;
  let startMs: number | null = null;
  let left = 0;
  for (let right = 0; right < sortedMs.length; right += 1) {
    const t = sortedMs[right] as number;
    while (t - (sortedMs[left] as number) > windowMs) left += 1;
    const count = right - left + 1;
    if (count > peak) {
      peak = count;
      startMs = sortedMs[left] as number;
    }
  }
  return { peak, startMs };
}

export function computeAlarmStats(input: {
  history: readonly AlarmHistoryPoint[];
  views: readonly AlarmView[];
  config: AlarmStatisticsConfig;
  simMs: number;
  historyTruncated?: boolean;
}): AlarmStats {
  const { config, simMs } = input;
  const transitionsById = new Map<string, number[]>();
  const activationsById = new Map<string, number[]>();
  const allActivations: number[] = [];
  let acknowledged = 0;
  let shelved = 0;
  // Lịch sử có thể đến không theo thứ tự sim (đọc phân trang): sắp xếp
  // tất định theo (simMs, alarmId, kind) trước khi tính cửa sổ.
  const points = [...input.history].sort(
    (a, b) => a.simMs - b.simMs || a.alarmId.localeCompare(b.alarmId) || a.kind.localeCompare(b.kind),
  );
  for (const p of points) {
    if (p.kind === 'activated' || p.kind === 'cleared') {
      const arr = transitionsById.get(p.alarmId) ?? [];
      arr.push(p.simMs);
      transitionsById.set(p.alarmId, arr);
    }
    if (p.kind === 'activated') {
      const arr = activationsById.get(p.alarmId) ?? [];
      arr.push(p.simMs);
      activationsById.set(p.alarmId, arr);
      allActivations.push(p.simMs);
    } else if (p.kind === 'acknowledged' || p.kind === 'returned') {
      acknowledged += 1;
    } else if (p.kind === 'shelved') {
      shelved += 1;
    }
  }

  const byClass: AlarmStats['byClass'] = {};
  const rows: AlarmStatRow[] = input.views.map((v) => {
    const transitions = transitionsById.get(v.id) ?? [];
    const activations = activationsById.get(v.id) ?? [];
    const peak = peakInWindow(transitions, config.chatteringWindowMs).peak;
    const standingMs =
      v.state !== 'normal' && v.activeSinceMs !== null ? Math.max(0, simMs - v.activeSinceMs) : null;
    const bucket = byClass[v.class] ?? { total: 0, active: 0, unack: 0 };
    bucket.total += 1;
    if (v.state === 'active-unack' || v.state === 'active-ack') bucket.active += 1;
    if (v.state === 'active-unack' || v.state === 'cleared-unack') bucket.unack += 1;
    byClass[v.class] = bucket;
    return {
      id: v.id,
      class: v.class,
      state: v.state,
      activations: activations.length,
      transitions: transitions.length,
      maxTransitionsInWindow: peak,
      chattering: peak > config.chatteringTransitions,
      standing: standingMs !== null && standingMs > config.standingAfterMs,
      standingMs,
      lastActivatedMs: activations.length > 0 ? (activations[activations.length - 1] as number) : null,
    };
  });

  const floodPeak = peakInWindow(allActivations, config.floodWindowMs);
  return {
    config,
    simMs,
    historyTruncated: input.historyTruncated ?? false,
    historyPoints: points.length,
    rows,
    chatteringIds: rows.filter((r) => r.chattering).map((r) => r.id),
    standingIds: rows.filter((r) => r.standing).map((r) => r.id),
    flood: {
      isFlood: floodPeak.peak > config.floodActivations,
      peakActivations: floodPeak.peak,
      peakWindowStartMs: floodPeak.startMs,
    },
    byClass,
    totals: {
      activations: allActivations.length,
      transitions: [...transitionsById.values()].reduce((n, a) => n + a.length, 0),
      acknowledged,
      shelved,
    },
  };
}
