// Test formatSimTime — các ca trong plan STATE §13 (OQ-069).
import { describe, expect, it } from 'vitest';
import { fmtTime, formatSimTime } from './format.js';

describe('formatSimTime', () => {
  it.each([
    [0, '00:00.000'],
    [10, '00:00.010'],
    [1500, '00:01.500'],
    [60000, '01:00.000'],
    [61500, '01:01.500'],
    [3600000, '60:00.000'],
    [3661500, '61:01.500'],
    [6000000, '100:00.000'],
  ])('%d ms → %s', (ms, expected) => {
    expect(formatSimTime(ms)).toBe(expected);
  });
});

describe('fmtTime (P6.7.0 chuyển từ verify-runs-shared)', () => {
  it('thiếu → -, hỏng giữ nguyên, ISO hợp lệ → locale', () => {
    expect(fmtTime(undefined)).toBe('-');
    expect(fmtTime('khong-phai-ngay')).toBe('khong-phai-ngay');
    expect(fmtTime('2026-12-22T10:00:00.000Z')).toBe(
      new Date('2026-12-22T10:00:00.000Z').toLocaleString(),
    );
  });
});
