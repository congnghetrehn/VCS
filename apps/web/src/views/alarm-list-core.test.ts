// Test lõi AlarmList (P6.4.2): lọc/sắp xếp, banner, config PUT form.
import { describe, expect, it } from 'vitest';
import type { AlarmViewItem } from '../api/alarms.js';
import {
  bannerAlarm,
  bannerSignature,
  canAckSingleAlarm,
  configToPutForm,
  filterAlarms,
} from './alarm-list-core.js';

function item(partial: Partial<AlarmViewItem> & Pick<AlarmViewItem, 'id'>): AlarmViewItem {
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
    message: { vi: 'lỗi', en: 'fault' },
    ackRequired: true,
    shelvable: false,
    ...partial,
  };
}

describe('filterAlarms', () => {
  const alarms = [
    item({ id: 'B', state: 'normal', priority: 1 }),
    item({ id: 'A', state: 'active-unack', priority: 5, equipment: 'CR01' }),
    item({ id: 'C', state: 'active-unack', priority: 2, class: 'critical' }),
    item({ id: 'D', state: 'cleared-unack', priority: 1 }),
  ];
  it('sắp unack trước, rồi priority, rồi id', () => {
    expect(filterAlarms(alarms, { state: '', alarmClass: '', text: '' }).map((a) => a.id))
      .toEqual(['C', 'A', 'D', 'B']);
  });
  it('lọc trạng thái/lớp/chữ equipment', () => {
    expect(filterAlarms(alarms, { state: 'active-unack', alarmClass: '', text: '' }).map((a) => a.id))
      .toEqual(['C', 'A']);
    expect(filterAlarms(alarms, { state: '', alarmClass: 'critical', text: '' }).map((a) => a.id))
      .toEqual(['C']);
    expect(filterAlarms(alarms, { state: '', alarmClass: '', text: 'cr01' }).map((a) => a.id))
      .toEqual(['A']);
  });
});

describe('banner', () => {
  it('alarm ưu tiên cao nhất + chữ ký đổi khi tập unack đổi', () => {
    const alarms = [
      item({ id: 'A', state: 'active-unack', priority: 5, activeSinceMs: 100 }),
      item({ id: 'C', state: 'active-unack', priority: 2, activeSinceMs: 50 }),
      item({ id: 'D', state: 'active-ack', priority: 1 }),
    ];
    expect(bannerAlarm(alarms)?.id).toBe('C');
    expect(bannerSignature(alarms)).toBe('A@100|C@50');
    expect(bannerAlarm([item({ id: 'X' })])).toBeNull();
    expect(bannerSignature([item({ id: 'X' })])).toBe('');
  });
});

describe('configToPutForm', () => {
  it('onDelayMs→onDelay, statistics *Ms→cửa sổ, vắng giữ vắng', () => {
    const put = configToPutForm({
      classes: { warning: { priority: 3, color: 'token:warn' } },
      alarms: [{
        id: 'ALM_A', source: 'FAULT', type: 'discrete', deadband: 0,
        onDelayMs: 5000, offDelayMs: 0, class: 'warning',
        message: { vi: 'x', en: 'x' }, ack: 'required', shelvable: true,
      }],
      statistics: { chatteringTransitions: 5, standingAfterMs: 3_600_000 },
    });
    const alarms = put['alarms'] as Array<Record<string, unknown>>;
    expect(alarms[0]?.['onDelay']).toBe(5000);
    expect(alarms[0]?.['onDelayMs']).toBeUndefined();
    expect(put['statistics']).toEqual({ chatteringTransitions: 5, standingAfter: 3_600_000 });
    const bare = configToPutForm({ classes: {}, alarms: [] });
    expect(bare['statistics']).toBeUndefined();
  });
});

describe('canAckSingleAlarm', () => {
  it('vai có ackAlarm trong ma trận: ack đơn được, không cần phiên training', () => {
    expect(canAckSingleAlarm('engineer', false)).toBe(true);
    expect(canAckSingleAlarm('witness', false)).toBe(true);
    expect(canAckSingleAlarm('instructor', false)).toBe(true);
  });
  it('trainee chỉ ack đơn khi đang có phiên training running (ngoại lệ hẹp P6.4.7)', () => {
    expect(canAckSingleAlarm('trainee', true)).toBe(true);
    expect(canAckSingleAlarm('trainee', false)).toBe(false);
  });
  it('chưa rõ vai: không ack', () => {
    expect(canAckSingleAlarm(null, true)).toBe(false);
    expect(canAckSingleAlarm(null, false)).toBe(false);
  });
});
