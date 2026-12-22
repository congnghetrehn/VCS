// Ánh xạ trạng thái nghiệp vụ → token/icon/nhãn — @vcs/web
// (P6.7.0 Q2): một nguồn duy nhất cho StatusBadge mọi màn hình.
// Màu không bao giờ là tín hiệu duy nhất: badge luôn kèm icon + chữ
// (nhãn i18n hoặc chuỗi trạng thái thô của hệ thống).

export type BusinessStatus =
  | 'running'
  | 'paused'
  | 'passed'
  | 'failed'
  | 'blocked'
  | 'dirty'
  | 'locked'
  | 'draft'
  | 'waived'
  | 'unbound'
  | 'stale'
  | 'idle'
  | 'info'
  | 'warning';

/** Kind cũ P6.0.4 giữ tương thích; ánh xạ về trạng thái nghiệp vụ. */
export type StatusKind = 'ok' | 'warn' | 'error' | 'info' | 'running' | 'idle';

export const KIND_TO_STATUS: Record<StatusKind, BusinessStatus> = {
  ok: 'passed',
  warn: 'warning',
  error: 'failed',
  info: 'info',
  running: 'running',
  idle: 'idle',
};

export interface StatusMeta {
  /** Lớp token nền/chữ/viền (index.css --vcs-status-*). */
  className: string;
  /** Khóa i18n nhãn mặc định. */
  labelKey: string;
  /** Tên icon lucide (ánh xạ component ở StatusBadge.tsx). */
  icon:
    | 'loader'
    | 'pause'
    | 'check'
    | 'x'
    | 'ban'
    | 'pencil'
    | 'lock'
    | 'file'
    | 'shield'
    | 'unlink'
    | 'clock'
    | 'info'
    | 'triangle';
}

export const STATUS_META: Record<BusinessStatus, StatusMeta> = {
  running: {
    className: 'border-status-running-border bg-status-running-bg text-status-running-fg',
    labelKey: 'ui.status.running',
    icon: 'loader',
  },
  paused: {
    className: 'border-status-paused-border bg-status-paused-bg text-status-paused-fg',
    labelKey: 'ui.status.paused',
    icon: 'pause',
  },
  passed: {
    className: 'border-status-passed-border bg-status-passed-bg text-status-passed-fg',
    labelKey: 'ui.status.passed',
    icon: 'check',
  },
  failed: {
    className: 'border-status-failed-border bg-status-failed-bg text-status-failed-fg',
    labelKey: 'ui.status.failed',
    icon: 'x',
  },
  blocked: {
    className: 'border-status-blocked-border bg-status-blocked-bg text-status-blocked-fg',
    labelKey: 'ui.status.blocked',
    icon: 'ban',
  },
  dirty: {
    className: 'border-status-dirty-border bg-status-dirty-bg text-status-dirty-fg',
    labelKey: 'ui.status.dirty',
    icon: 'pencil',
  },
  locked: {
    className: 'border-status-locked-border bg-status-locked-bg text-status-locked-fg',
    labelKey: 'ui.status.locked',
    icon: 'lock',
  },
  draft: {
    className: 'border-status-draft-border bg-status-draft-bg text-status-draft-fg',
    labelKey: 'ui.status.draft',
    icon: 'file',
  },
  waived: {
    className: 'border-status-waived-border bg-status-waived-bg text-status-waived-fg',
    labelKey: 'ui.status.waived',
    icon: 'shield',
  },
  unbound: {
    className: 'border-status-unbound-border bg-status-unbound-bg text-status-unbound-fg',
    labelKey: 'ui.status.unbound',
    icon: 'unlink',
  },
  stale: {
    className: 'border-status-stale-border bg-status-stale-bg text-status-stale-fg',
    labelKey: 'ui.status.stale',
    icon: 'clock',
  },
  idle: {
    className: 'border-status-idle-border bg-status-idle-bg text-status-idle-fg',
    labelKey: 'ui.status.idle',
    icon: 'info',
  },
  info: {
    className: 'border-status-info-border bg-status-info-bg text-status-info-fg',
    labelKey: 'ui.status.info',
    icon: 'info',
  },
  warning: {
    className: 'border-status-warning-border bg-status-warning-bg text-status-warning-fg',
    labelKey: 'ui.status.warning',
    icon: 'triangle',
  },
};

/**
 * Chuỗi trạng thái thô từ server/file → trạng thái nghiệp vụ.
 * Không nhận diện được → 'idle' (trung tính) và badge vẫn hiện
 * nguyên chuỗi thô, không đoán thành đạt/lỗi.
 */
export function mapStatusString(raw: string): BusinessStatus {
  const s = raw.trim().toLowerCase();
  switch (s) {
    case 'pass':
    case 'passed':
    case 'ok':
    case 'done':
    case 'success':
    case 'complete':
    case 'completed':
    case 'signed':
    case 'locked':
      return s === 'signed' || s === 'locked' ? 'locked' : 'passed';
    case 'fail':
    case 'failed':
    case 'error':
    case 'invalid':
    case 'killed':
      return 'failed';
    case 'blocked':
    case 'block':
      return 'blocked';
    case 'running':
    case 'cancelling':
    case 'in-progress':
    case 'in_progress':
      return 'running';
    case 'paused':
    case 'pause':
    case 'cancelled':
    case 'canceled':
      return 'paused';
    case 'dirty':
    case 'modified':
    case 'changed':
      return 'dirty';
    case 'draft':
      return 'draft';
    case 'waived':
    case 'waiver':
      return 'waived';
    case 'warn':
    case 'warning':
    case 'alive':
      return 'warning';
    case 'unbound':
    case 'skipped':
    case 'skip':
      return 'unbound';
    case 'stale':
      return 'stale';
    case 'queued':
    case 'idle':
    case 'pending':
    case 'open':
    case 'info':
      return 'info';
    default:
      return 'idle';
  }
}

export function isBusinessStatus(value: string): value is BusinessStatus {
  return value in STATUS_META;
}
