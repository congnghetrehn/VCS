// Test logic thuần components nền (P6.0.4): lọc diagnostic, kind job.
import { describe, expect, it } from 'vitest';
import { filterDiagnostics } from './DiagnosticList.js';
import { jobStatusKind } from './JobPanel.js';
import { fieldDescribedBy } from './Field.js';
import { KIND_TO_STATUS, STATUS_META, mapStatusString } from './status-core.js';
import { nextTabIndex } from './Tabs.js';
import { TOAST_CAP, pushToast, toastAutoDismissMs, useToastStore } from './Toast.js';

describe('filterDiagnostics', () => {
  const items = [
    { code: 'A-E001', severity: 'error' as const, message: 'x' },
    { code: 'A-W001', severity: 'warning' as const, message: 'y' },
    { code: 'A-E002', severity: 'error' as const, message: 'z' },
  ];
  it('all giữ nguyên, lọc theo severity', () => {
    expect(filterDiagnostics(items, 'all')).toHaveLength(3);
    expect(filterDiagnostics(items, 'error').map((d) => d.code)).toEqual(['A-E001', 'A-E002']);
    expect(filterDiagnostics(items, 'info')).toEqual([]);
  });
});

describe('jobStatusKind', () => {
  it('ánh xạ trạng thái job → badge kind (màu+icon+chữ)', () => {
    expect(jobStatusKind('done')).toBe('ok');
    expect(jobStatusKind('error')).toBe('error');
    expect(jobStatusKind('cancelled')).toBe('warn');
    expect(jobStatusKind('running')).toBe('running');
    expect(jobStatusKind('queued')).toBe('idle');
  });
});

describe('mapStatusString (P6.7.0 một nguồn badge)', () => {
  it('ánh xạ trạng thái nghiệp vụ thô → token/icon/nhãn', () => {
    expect(mapStatusString('PASS')).toBe('passed');
    expect(mapStatusString('FAIL')).toBe('failed');
    expect(mapStatusString('UNBOUND')).toBe('unbound');
    expect(mapStatusString('waived')).toBe('waived');
    expect(mapStatusString('dirty')).toBe('dirty');
    expect(mapStatusString('signed')).toBe('locked');
    expect(mapStatusString('draft')).toBe('draft');
    expect(mapStatusString('running')).toBe('running');
    expect(mapStatusString('blocked')).toBe('blocked');
    expect(mapStatusString('stale')).toBe('stale');
    expect(mapStatusString('paused')).toBe('paused');
    // Chuỗi lạ → trung tính, không đoán đạt/lỗi.
    expect(mapStatusString('trang-thai-la')).toBe('idle');
    for (const meta of Object.values(STATUS_META)) {
      expect(meta.className).toContain('bg-status-');
      expect(meta.labelKey).toMatch(/^ui\.status\./);
    }
    expect(KIND_TO_STATUS.ok).toBe('passed');
    expect(KIND_TO_STATUS.warn).toBe('warning');
  });
});

describe('toast policy (P6.7.0)', () => {
  it('error không tự biến mất, warning chậm hơn info/success', () => {
    expect(toastAutoDismissMs('error')).toBeNull();
    expect(toastAutoDismissMs('warning')).toBe(12_000);
    expect(toastAutoDismissMs('success')).toBe(6_000);
    expect(toastAutoDismissMs('info')).toBe(6_000);
  });

  it('quá cap bỏ toast tự đóng cũ nhất, giữ error chưa đọc', () => {
    useToastStore.setState({ toasts: [] });
    pushToast({ level: 'error', title: 'loi-can-doc' });
    for (let i = 0; i < TOAST_CAP + 2; i += 1) {
      pushToast({ level: 'success', title: `ok-${String(i)}` });
    }
    const titles = useToastStore.getState().toasts.map((x) => x.title);
    expect(titles).toHaveLength(TOAST_CAP);
    expect(titles).toContain('loi-can-doc');
    useToastStore.setState({ toasts: [] });
  });
});

describe('nextTabIndex + fieldDescribedBy (P6.7.0)', () => {
  it('mũi tên vòng, Home/End, bỏ tab disabled', () => {
    const items = [{}, { disabled: true }, {}, {}];
    expect(nextTabIndex(items, 0, 'ArrowRight')).toBe(2);
    expect(nextTabIndex(items, 3, 'ArrowRight')).toBe(0);
    expect(nextTabIndex(items, 0, 'ArrowLeft')).toBe(3);
    expect(nextTabIndex(items, 2, 'Home')).toBe(0);
    expect(nextTabIndex(items, 2, 'End')).toBe(3);
    expect(nextTabIndex(items, 2, 'Enter')).toBeNull();
  });

  it('aria-describedby chỉ gồm help/error hiện có', () => {
    expect(fieldDescribedBy('f', 'goi y', undefined)).toBe('f-help');
    expect(fieldDescribedBy('f', undefined, 'loi')).toBe('f-error');
    expect(fieldDescribedBy('f', 'goi y', 'loi')).toBe('f-help f-error');
    expect(fieldDescribedBy('f', undefined, undefined)).toBeUndefined();
  });
});
