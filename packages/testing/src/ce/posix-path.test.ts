// Test toPosixPath (winfix PR #70 — CI #452 fail chỉ Windows).
import { describe, expect, it } from 'vitest';
import { toPosixPath } from './posix-path.js';

describe('toPosixPath', () => {
  it('đổi dấu \\ Windows thành / (đúng chuỗi trong log CI #452)', () => {
    expect(toPosixPath('examples\\crusher-sequence\\io\\CE_matrix.xlsx')).toBe(
      'examples/crusher-sequence/io/CE_matrix.xlsx',
    );
    expect(toPosixPath('fixtures\\ce-matrix-synth\\io\\CE_matrix.csv')).toBe(
      'fixtures/ce-matrix-synth/io/CE_matrix.csv',
    );
    expect(toPosixPath('plc\\FB_Delay.scl')).toBe('plc/FB_Delay.scl');
  });

  it('đường dẫn tuyệt đối Windows → dạng POSIX, ổ đĩa giữ nguyên', () => {
    expect(toPosixPath('C:\\Users\\a\\CE_matrix.xlsx')).toBe('C:/Users/a/CE_matrix.xlsx');
  });

  it('đã POSIX / rỗng / không có \\ thì giữ nguyên', () => {
    expect(toPosixPath('examples/crusher-sequence/io/CE_matrix.xlsx')).toBe(
      'examples/crusher-sequence/io/CE_matrix.xlsx',
    );
    expect(toPosixPath('')).toBe('');
    expect(toPosixPath('plc/FB_Delay.scl')).toBe('plc/FB_Delay.scl');
  });
});
