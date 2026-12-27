// Test thuần Stepper + mật độ bảng (P6.7.4 Q3=A).
import { describe, expect, it } from 'vitest';
import { densityCellClass, densityRowHeight } from './DensityToggle.js';
import { stepState } from './Stepper.js';

describe('stepState (P6.7.4)', () => {
  it('bước trước = done, hiện tại = current, sau = todo', () => {
    expect(stepState(0, 2)).toBe('done');
    expect(stepState(1, 2)).toBe('done');
    expect(stepState(2, 2)).toBe('current');
    expect(stepState(3, 2)).toBe('todo');
    expect(stepState(4, 2)).toBe('todo');
  });

  it('bước đầu: không bước done; bước cuối: không bước todo', () => {
    expect(stepState(0, 0)).toBe('current');
    expect(stepState(4, 4)).toBe('current');
    expect(stepState(0, 4)).toBe('done');
  });
});

describe('mật độ bảng (P6.7.4 Q3=A)', () => {
  it('vừa cao hơn gọn, gọn vẫn ≥36px vùng bấm', () => {
    expect(densityRowHeight('comfortable')).toBeGreaterThan(densityRowHeight('compact'));
    expect(densityRowHeight('compact')).toBeGreaterThanOrEqual(36);
  });

  it('lớp đệm ô khác nhau theo mật độ', () => {
    expect(densityCellClass('compact')).not.toBe(densityCellClass('comfortable'));
  });
});
