// Regression OQ-711: tiến độ FAT hiện 5/5 trong khi 6 bước pass
// (bước note 1.3 bị loại khỏi total nhưng pass đếm mọi kết quả).
import { describe, expect, it } from 'vitest';
import { formatFatProgress, type FatProgress } from './fat-progress-core.js';

const LABELS = { steps: 'bước', required: 'bắt buộc' };

describe('formatFatProgress (P6.7.5)', () => {
  it('6 bước đều pass, 5 bắt buộc: hiện 6/6 bước · bắt buộc 5/5', () => {
    const progress: FatProgress = {
      total: 5, done: 5, pass: 6, fail: 0, na: 0, deferred: 0, notrun: 0,
      stepsTotal: 6, stepsDone: 6,
    };
    expect(formatFatProgress(progress, LABELS)).toBe('6/6 bước · bắt buộc 5/5');
  });

  it('không có bước note/optional: chỉ một con số', () => {
    const progress: FatProgress = {
      total: 4, done: 3, pass: 3, fail: 0, na: 0, deferred: 0, notrun: 1,
      stepsTotal: 4, stepsDone: 3,
    };
    expect(formatFatProgress(progress, LABELS)).toBe('3/4 bước');
  });

  it('payload server cũ thiếu stepsTotal: fallback total/done', () => {
    const progress: FatProgress = {
      total: 5, done: 5, pass: 6, fail: 0, na: 0, deferred: 0, notrun: 0,
    };
    expect(formatFatProgress(progress, LABELS)).toBe('5/5 bước');
  });
});
