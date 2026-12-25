// Test kiosk trainee (P6.4.7 Q2): khóa shell trong phiên running,
// mở khóa khi phiên xong/abort (locked=false), vùng HMI/help ở lại.
import { describe, expect, it } from 'vitest';
import { trainingKioskAllowed, trainingKioskRedirect } from './training-kiosk.js';

const locked = { locked: true, projectId: 'demo', sessionId: 'tr-1' };

describe('training kiosk guard', () => {
  it('khóa module khác + dự án khác, chuyển về training của dự án phiên', () => {
    expect(trainingKioskRedirect('/p/demo/dashboard', locked)).toBe('/p/demo/training');
    expect(trainingKioskRedirect('/p/other/training', locked)).toBe('/p/demo/training');
    expect(trainingKioskRedirect('/', locked)).toBe('/p/demo/training');
    expect(trainingKioskRedirect('/p/demo/hmi/designer/x', locked)).toBe('/p/demo/training');
    expect(trainingKioskRedirect('/p/demo/run/faults', locked)).toBe('/p/demo/training');
  });

  it('ở lại được training/HMI runtime/screens/alarms/help', () => {
    for (const path of [
      '/p/demo/training',
      '/p/demo/hmi/screens',
      '/p/demo/hmi/runtime/main',
      '/p/demo/hmi/alarms',
      '/help',
    ]) {
      expect(trainingKioskAllowed(path, 'demo'), path).toBe(true);
      expect(trainingKioskRedirect(path, locked), path).toBeNull();
    }
  });

  it('phiên kết thúc/abort (locked=false) hoặc chưa biết trạng thái: không khóa', () => {
    expect(
      trainingKioskRedirect('/p/demo/dashboard', { ...locked, locked: false }),
    ).toBeNull();
    expect(trainingKioskRedirect('/p/demo/dashboard', null)).toBeNull();
  });
});
