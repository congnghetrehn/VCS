// Regression OQ-711: dashboard kiểm chứng hiện 10000.0% thay 100.0%.
import { describe, expect, it } from 'vitest';
import { formatPassRate, passRateTrendPoints } from './verify-dashboard-core.js';

describe('pass-rate dashboard (P6.7.5)', () => {
  it('passRate đã là % 0–100: 100 → 100.0%, 75 → 75.0%, null → -', () => {
    expect(formatPassRate(100)).toBe('100.0%');
    expect(formatPassRate(75)).toBe('75.0%');
    expect(formatPassRate(0)).toBe('0.0%');
    expect(formatPassRate(null)).toBe('-');
  });

  it('series trend giữ nguyên thang %, bỏ điểm null', () => {
    expect(
      passRateTrendPoints([{ passRate: 100 }, { passRate: null }, { passRate: 75 }]),
    ).toEqual([
      { t: 0, v: 100 },
      { t: 2000, v: 75 },
    ]);
  });
});
