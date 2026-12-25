// Lõi thuần AlarmList — @vcs/web (P6.4.2): lọc/sắp xếp danh sách,
// chuyển cấu hình file (output form) sang dạng PUT (yaml form),
// chữ ký banner để đóng tạm. Test ở alarm-list-core.test.ts.

import { can, type AlarmsFile, type Role } from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';

/**
 * Ack ĐƠN một alarm: vai có ackAlarm trong ma trận, hoặc trainee
 * đang có phiên training running của mình (ngoại lệ hẹp P6.4.7
 * Q1=A phía server — chỉ ack đơn, bulk/shelve/unshelve vẫn theo
 * ma trận). Trước đây UI khóa nút ack của trainee vô điều kiện nên
 * học viên không ack được qua UI dù server cho phép (GP6 P6.7.2).
 */
export function canAckSingleAlarm(role: Role | null, traineeInTraining: boolean): boolean {
  return role !== null && (can(role, 'ackAlarm') || (role === 'trainee' && traineeInTraining));
}

export interface AlarmFilter {
  state: string;
  alarmClass: string;
  text: string;
}

const STATE_RANK: Record<string, number> = {
  'active-unack': 0,
  'cleared-unack': 1,
  'active-ack': 2,
  normal: 3,
};

/** Lọc theo trạng thái/lớp/chữ (id/message/equipment), sắp unack trước → priority → id. */
export function filterAlarms(
  alarms: readonly AlarmViewItem[],
  filter: AlarmFilter,
): AlarmViewItem[] {
  const text = filter.text.trim().toLowerCase();
  return alarms
    .filter((a) => filter.state === '' || a.state === filter.state)
    .filter((a) => filter.alarmClass === '' || a.class === filter.alarmClass)
    .filter(
      (a) =>
        text === '' ||
        a.id.toLowerCase().includes(text) ||
        a.message.vi.toLowerCase().includes(text) ||
        a.message.en.toLowerCase().includes(text) ||
        (a.equipment ?? '').toLowerCase().includes(text),
    )
    .sort(
      (a, b) =>
        (STATE_RANK[a.state] ?? 9) - (STATE_RANK[b.state] ?? 9) ||
        a.priority - b.priority ||
        a.id.localeCompare(b.id),
    );
}

/** Alarm ưu tiên cao nhất đang active-unack cho banner (null khi không có). */
export function bannerAlarm(alarms: readonly AlarmViewItem[]): AlarmViewItem | null {
  const unack = alarms
    .filter((a) => a.state === 'active-unack')
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return unack[0] ?? null;
}

/** Chữ ký tập active-unack: đổi khi có alarm mới/mất đi (banner hiện lại). */
export function bannerSignature(alarms: readonly AlarmViewItem[]): string {
  return alarms
    .filter((a) => a.state === 'active-unack')
    .map((a) => `${a.id}@${String(a.activeSinceMs ?? 0)}`)
    .sort()
    .join('|');
}

/**
 * File cấu hình (output form: onDelayMs/statistics *Ms) → dạng PUT
 * (yaml form: onDelay/statistics cửa sổ dạng ms số, schema strict
 * phía server parse lại). Trường vắng giữ vắng, không bịa mặc định.
 */
export function configToPutForm(file: AlarmsFile): Record<string, unknown> {
  const out: Record<string, unknown> = {
    classes: file.classes,
    alarms: file.alarms.map((a) => {
      const { onDelayMs, offDelayMs, ...rest } = a;
      return { ...rest, onDelay: onDelayMs, offDelay: offDelayMs };
    }),
  };
  if (file.statistics !== undefined && Object.keys(file.statistics).length > 0) {
    const st = file.statistics;
    const statistics: Record<string, unknown> = {};
    if (st.chatteringWindowMs !== undefined) statistics['chatteringWindow'] = st.chatteringWindowMs;
    if (st.chatteringTransitions !== undefined) {
      statistics['chatteringTransitions'] = st.chatteringTransitions;
    }
    if (st.standingAfterMs !== undefined) statistics['standingAfter'] = st.standingAfterMs;
    if (st.floodWindowMs !== undefined) statistics['floodWindow'] = st.floodWindowMs;
    if (st.floodActivations !== undefined) statistics['floodActivations'] = st.floodActivations;
    out['statistics'] = statistics;
  }
  return out;
}
