// Test twin-core web (P6.6.1): cùng bảng tính tay trạng thái với
// packages/twin/src/state.ts — hai phía không được trôi ngữ nghĩa.
import { describe, expect, it } from 'vitest';
import type { TwinResolvedNodeDto } from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';
import {
  formatTwinValue,
  nextTwinQuality,
  resolveTwinLabel,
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
