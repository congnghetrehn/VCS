// Test toPosixPath — @vcs/comms (fix Windows PR #75).
import { win32 } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toPosixPath } from './posix-path.js';

describe('toPosixPath', () => {
  it('đổi \\ thành /', () => {
    expect(toPosixPath('C:\\Users\\x\\comms\\modbus.yaml')).toBe('C:/Users/x/comms/modbus.yaml');
    expect(toPosixPath('\\proj\\comms\\modbus.yaml')).toBe('/proj/comms/modbus.yaml');
  });

  it('chuỗi đã POSIX giữ nguyên', () => {
    expect(toPosixPath('/proj/comms/modbus.yaml')).toBe('/proj/comms/modbus.yaml');
    expect(toPosixPath('comms/modbus.yaml')).toBe('comms/modbus.yaml');
  });

  it('chuỗi rỗng giữ nguyên', () => {
    expect(toPosixPath('')).toBe('');
  });

  it('hợp với resolve của Windows: đường dẫn Windows → POSIX (PR #75)', () => {
    // `win32.resolve` là đúng hàm `node:path` resolve chạy trên Windows —
    // test này chạy tất định cả trên Linux, ghim đúng chế độ lỗi ở CI #474.
    expect(toPosixPath(win32.resolve('/proj', 'comms/modbus.yaml'))).toBe('/proj/comms/modbus.yaml');
    expect(toPosixPath(win32.resolve('C:\\proj', 'comms/modbus.yaml'))).toBe('C:/proj/comms/modbus.yaml');
  });
});
