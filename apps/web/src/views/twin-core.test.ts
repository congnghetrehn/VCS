// Test twin-core web (P6.6.1): cùng bảng tính tay trạng thái với
// packages/twin/src/state.ts — hai phía không được trôi ngữ nghĩa.
import { describe, expect, it } from 'vitest';
import type { TwinResolvedNodeDto } from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';
import {
  evaluateTwinBehaviors,
  formatTwinValue,
  nextTwinQuality,
  normalizeTwinAngleDeg,
  resolveTwinLabel,
  twinCatalogMatches,
  twinNodeLive,
} from './twin-core.js';

const COLORS = {
  run: '#2e9e5b',
  stop: '#8a919c',
  fault: '#d64541',
  warn: '#e0a100',
  unknown: '#5b7fa6',
  unbound: '#b0b6bf',
};

function node(partial: Partial<TwinResolvedNodeDto>): TwinResolvedNodeDto {
  return {
    id: 'M01',
    equipment: 'M01',
    tag: 'RUN_FB',
    colors: COLORS,
    decorative: false,
    bound: true,
    ...partial,
  };
}

function alarm(partial: Partial<AlarmViewItem>): AlarmViewItem {
  return {
    id: 'ALM_M01',
    state: 'normal',
    condition: false,
    suppressed: false,
    shelvedUntilMs: null,
    activeSinceMs: null,
    lastValue: null,
    type: 'limit',
    class: 'process',
    priority: 1,
    message: { vi: 'lỗi', en: 'fault' },
    ackRequired: true,
    shelvable: true,
    equipment: 'M01',
    ...partial,
  };
}

describe('twinNodeLive', () => {
  it('alarm active fault > cleared warn > bool run/stop > unknown/unbound', () => {
    const tags = new Map([['RUN_FB', true]]);
    expect(twinNodeLive(node({}), tags, [alarm({ state: 'active-unack' })]).state).toBe('fault');
    expect(twinNodeLive(node({}), tags, [alarm({ state: 'cleared-unack' })]).state).toBe('warn');
    expect(twinNodeLive(node({}), tags, []).state).toBe('run');
    expect(twinNodeLive(node({}), new Map([['RUN_FB', false]]), []).state).toBe('stop');
    expect(twinNodeLive(node({}), new Map(), []).state).toBe('unknown');
    expect(
      twinNodeLive(node({ bound: false, decorative: true }), new Map(), []).state,
    ).toBe('unbound');
    expect(twinNodeLive(node({}), tags, []).color).toBe(COLORS.run);
  });
  it('tag số + stateRule; alarmId tường minh thắng equipment', () => {
    const ruled = node({ tag: 'PRESS', stateRule: { op: 'gt', value: 10 } });
    expect(twinNodeLive(ruled, new Map([['PRESS', 11]]), []).state).toBe('run');
    expect(twinNodeLive(ruled, new Map([['PRESS', 10]]), []).state).toBe('stop');
    const byId = node({ alarmId: 'ALM_X' });
    const live = twinNodeLive(byId, new Map([['RUN_FB', true]]), [
      alarm({ id: 'ALM_M01', state: 'active-unack' }),
      alarm({ id: 'ALM_X', state: 'normal', equipment: 'OTHER' }),
    ]);
    expect(live.state).toBe('run');
  });
});

describe('format/label/quality', () => {
  it('format giá trị + đơn vị, label vi/en, quality hysteresis', () => {
    expect(formatTwinValue(true)).toBe('TRUE');
    expect(formatTwinValue(3.14159, 'bar')).toBe('3.14 bar');
    expect(formatTwinValue(undefined)).toBe('—');
    expect(resolveTwinLabel(node({ label: { vi: 'Động cơ', en: 'Motor' } }), 'en')).toBe('Motor');
    expect(resolveTwinLabel(node({}), 'vi')).toBe('M01');
    expect(nextTwinQuality('high', [12])).toBe('medium');
    expect(nextTwinQuality('low', [80])).toBe('medium');
    expect(nextTwinQuality('medium', [30])).toBe('medium');
  });
});

describe('evaluateTwinBehaviors mirror lõi (cùng bảng tính tay P6.6.2)', () => {
  const behaviors = [
    { id: 'spin', kind: 'rotate' as const, node: 'M01', axis: 'y' as const, speedDegPerSec: 90 },
    { id: 'valve', kind: 'valve' as const, node: 'V01', axis: 'z' as const, tag: 'OPEN_PCT', inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 },
    { id: 'tank', kind: 'tankLevel' as const, node: 'V01', tag: 'LEVEL', inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1 },
    { id: 'blink', kind: 'alarmBlink' as const, node: 'M01', alarmId: 'ALM_M01', periodMs: 1000, dutyPercent: 50 },
  ];
  it('rotate/valve/tank/blink đúng số tính tay + tất định', () => {
    const input = {
      simTimeMs: 5000,
      tagValues: new Map<string, number>([['OPEN_PCT', 25], ['LEVEL', 5]]),
      alarmActive: new Set(['ALM_M01']),
    };
    const first = evaluateTwinBehaviors(behaviors, input);
    expect(first.transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(first.transforms.get('V01')?.rotationDeg?.z).toBe(22.5);
    expect(first.transforms.get('V01')?.scaleY).toBeCloseTo(0.55, 12);
    // simTime 5000 mod 1000 = 0 -> pha bật.
    expect(first.transforms.get('M01')?.blinkOn).toBe(true);
    expect(evaluateTwinBehaviors(behaviors, input).results).toEqual(first.results);
    expect(normalizeTwinAngleDeg(180)).toBe(-180);
  });
  it('tag NaN/thiếu cô lập TWN-W004, behavior khác vẫn chạy; catalog search bỏ dấu', () => {
    const mixed = evaluateTwinBehaviors(behaviors, {
      simTimeMs: 1000,
      tagValues: new Map<string, number>([['OPEN_PCT', Number.NaN], ['LEVEL', 5]]),
      alarmActive: new Set(),
    });
    expect(mixed.results.find((r) => r.behaviorId === 'valve')?.problem).toContain('TWN-W004');
    expect(mixed.transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(twinCatalogMatches('dong co', 'Động cơ M01')).toBe(true);
    expect(twinCatalogMatches('run', 'RUN_FB')).toBe(true);
    expect(twinCatalogMatches('xyz', 'RUN_FB')).toBe(false);
  });
});
