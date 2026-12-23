// Test thống kê alarm tính tay (P6.4.2 Q2, plan mục 4): biên ngưỡng
// chattering/standing/flood, cửa sổ trượt, schema statistics strict,
// serialize round-trip giữ ngưỡng.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALARM_STATISTICS,
  alarmStatistics,
  parseAlarmsYaml,
  type AlarmStatisticsConfig,
} from '@vcs/schemas';
import type { AlarmView } from './engine.js';
import { serializeAlarmsYaml } from './serialize.js';
import { computeAlarmStats, type AlarmHistoryPoint } from './stats.js';

const CFG: AlarmStatisticsConfig = {
  chatteringWindowMs: 600_000,
  chatteringTransitions: 3,
  standingAfterMs: 3_600_000,
  floodWindowMs: 600_000,
  floodActivations: 10,
};

function view(partial: Partial<AlarmView> & Pick<AlarmView, 'id'>): AlarmView {
  return {
    state: 'normal',
    condition: false,
    suppressed: false,
    shelvedUntilMs: null,
    activeSinceMs: null,
    lastValue: null,
    type: 'discrete',
    class: 'warning',
    priority: 3,
    message: { vi: 'x', en: 'x' },
    ackRequired: true,
    shelvable: false,
    ...partial,
  };
}

function pts(id: string, kinds: Array<[AlarmHistoryPoint['kind'], number]>): AlarmHistoryPoint[] {
  return kinds.map(([kind, simMs]) => ({ alarmId: id, kind, simMs }));
}

describe('computeAlarmStats tính tay', () => {
  it('chattering: 4 chuyển/10m > 3 là chattering, đúng 3 thì không', () => {
    const history = [
      ...pts('A', [['activated', 0], ['cleared', 60_000], ['activated', 120_000], ['cleared', 180_000]]),
      ...pts('B', [['activated', 0], ['cleared', 60_000], ['activated', 120_000]]),
    ];
    const stats = computeAlarmStats({ history, views: [view({ id: 'A' }), view({ id: 'B' })], config: CFG, simMs: 200_000 });
    expect(stats.chatteringIds).toEqual(['A']);
    expect(stats.rows[0]?.maxTransitionsInWindow).toBe(4);
    expect(stats.rows[1]?.maxTransitionsInWindow).toBe(3);
    expect(stats.rows[1]?.chattering).toBe(false);
  });

  it('cửa sổ trượt đóng: mốc đúng biên t+window tính, ngoài biên không', () => {
    // 0, 200s, 400s, 600s: cửa sổ [0,600s] chứa cả 4 (đóng) → chattering.
    const inside = pts('A', [['activated', 0], ['cleared', 200_000], ['activated', 400_000], ['cleared', 600_000]]);
    const s1 = computeAlarmStats({ history: inside, views: [view({ id: 'A' })], config: CFG, simMs: 600_000 });
    expect(s1.rows[0]?.maxTransitionsInWindow).toBe(4);
    // 0, 200s, 400s, 601s: mọi cửa sổ 600s chứa tối đa 3 → không.
    const outside = pts('A', [['activated', 0], ['cleared', 200_000], ['activated', 400_000], ['cleared', 601_000]]);
    const s2 = computeAlarmStats({ history: outside, views: [view({ id: 'A' })], config: CFG, simMs: 601_000 });
    expect(s2.rows[0]?.maxTransitionsInWindow).toBe(3);
    expect(s2.rows[0]?.chattering).toBe(false);
  });

  it('ack/shelve không tính chattering; lịch sử xáo thứ tự vẫn đúng', () => {
    const history = pts('A', [
      ['acknowledged', 30_000], ['activated', 0], ['shelved', 40_000],
      ['cleared', 60_000], ['activated', 120_000],
    ]);
    const stats = computeAlarmStats({ history, views: [view({ id: 'A' })], config: CFG, simMs: 200_000 });
    expect(stats.rows[0]?.transitions).toBe(3);
    expect(stats.rows[0]?.chattering).toBe(false);
    expect(stats.totals).toMatchObject({ activations: 2, acknowledged: 1, shelved: 1 });
  });

  it('standing: đúng bằng ngưỡng chưa standing, qua ngưỡng mới standing', () => {
    const v = view({ id: 'A', state: 'active-ack', activeSinceMs: 0 });
    const at = computeAlarmStats({ history: [], views: [v], config: CFG, simMs: 3_600_000 });
    expect(at.rows[0]?.standingMs).toBe(3_600_000);
    expect(at.rows[0]?.standing).toBe(false);
    const over = computeAlarmStats({ history: [], views: [v], config: CFG, simMs: 3_600_001 });
    expect(over.standingIds).toEqual(['A']);
    const normal = computeAlarmStats({ history: [], views: [view({ id: 'A' })], config: CFG, simMs: 99_000_000 });
    expect(normal.rows[0]?.standingMs).toBeNull();
    expect(normal.rows[0]?.standing).toBe(false);
  });

  it('flood: >10 activated/10m mọi alarm, báo đỉnh + mốc cửa sổ', () => {
    const history: AlarmHistoryPoint[] = [];
    for (let i = 0; i < 11; i += 1) history.push({ alarmId: `A${String(i)}`, kind: 'activated', simMs: i * 1000 });
    const stats = computeAlarmStats({ history, views: [], config: CFG, simMs: 20_000 });
    expect(stats.flood).toEqual({ isFlood: true, peakActivations: 11, peakWindowStartMs: 0 });
    const ten = computeAlarmStats({ history: history.slice(0, 10), views: [], config: CFG, simMs: 20_000 });
    expect(ten.flood.isFlood).toBe(false);
    expect(ten.flood.peakActivations).toBe(10);
  });

  it('historyTruncated lộ ra, byClass đếm active/unack', () => {
    const stats = computeAlarmStats({
      history: [],
      views: [
        view({ id: 'A', state: 'active-unack', activeSinceMs: 0 }),
        view({ id: 'B', state: 'cleared-unack', activeSinceMs: 0, class: 'critical' }),
        view({ id: 'C' }),
      ],
      config: CFG,
      simMs: 1000,
      historyTruncated: true,
    });
    expect(stats.historyTruncated).toBe(true);
    expect(stats.byClass['warning']).toEqual({ total: 2, active: 1, unack: 1 });
    expect(stats.byClass['critical']).toEqual({ total: 1, active: 0, unack: 1 });
  });
});

describe('schema statistics strict + serialize', () => {
  const base = `classes:\n  warning: { priority: 3, color: "token:warn" }\nalarms: []\n`;

  it('vắng statistics = mặc định Q2; khai một phần ghi đè từng trường', () => {
    const empty = parseAlarmsYaml(base);
    expect(empty.diagnostics).toEqual([]);
    expect(alarmStatistics(empty.file as NonNullable<typeof empty.file>)).toEqual(DEFAULT_ALARM_STATISTICS);
    const partial = parseAlarmsYaml(`${base}statistics:\n  chatteringTransitions: 5\n  standingAfter: 1h\n`);
    expect(partial.diagnostics).toEqual([]);
    const cfg = alarmStatistics(partial.file as NonNullable<typeof partial.file>);
    expect(cfg.chatteringTransitions).toBe(5);
    expect(cfg.standingAfterMs).toBe(3_600_000);
    expect(cfg.floodActivations).toBe(DEFAULT_ALARM_STATISTICS.floodActivations);
  });

  it('khóa lạ / ngưỡng 0 / âm trong statistics = ALM-E001', () => {
    for (const yaml of [
      `${base}statistics:\n  chattering: 3\n`,
      `${base}statistics:\n  chatteringTransitions: 0\n`,
      `${base}statistics:\n  standingAfter: 0s\n`,
      `${base}statistics:\n  floodActivations: -1\n`,
    ]) {
      const r = parseAlarmsYaml(yaml);
      expect(r.file).toBeUndefined();
      expect(r.diagnostics.some((d) => d.code === 'ALM-E001')).toBe(true);
    }
  });

  it('serialize round-trip giữ statistics, vắng thì không tự thêm', () => {
    const withStats = parseAlarmsYaml(
      `${base}statistics:\n  chatteringWindow: 5m\n  chatteringTransitions: 5\n  standingAfter: 1h\n  floodWindow: 10m\n  floodActivations: 20\n`,
    ).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const text = serializeAlarmsYaml(withStats);
    const again = parseAlarmsYaml(text);
    expect(again.diagnostics).toEqual([]);
    expect(again.file?.statistics).toEqual(withStats.statistics);
    const noStats = parseAlarmsYaml(base).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    expect(serializeAlarmsYaml(noStats)).not.toContain('statistics');
  });
});
