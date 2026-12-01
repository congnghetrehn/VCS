// Test toPosixPath — @vcs/comms (fix Windows PR #75).
import { join as posixJoin } from 'node:path/posix';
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

  it('ghim đúng thành phần extension dùng: posix.join + toPosixPath (PR #75 vòng 2)', () => {
    // `resolve` của `node:path` trên Windows thật gắn ổ đĩa của CWD
    // (`/proj` → `D:\proj\...`, CI #476) nên KHÔNG được dùng để ghim ở đây:
    // `win32.resolve` trên Linux mô phỏng không có ổ đĩa nên test vòng 1
    // xanh trên Linux nhưng đỏ trên Windows thật. `posix.join` nối chuỗi
    // tất định trên mọi OS — đây là hành vi extension.ts dùng.
    expect(toPosixPath(posixJoin('/proj', 'comms/modbus.yaml'))).toBe('/proj/comms/modbus.yaml');
    expect(toPosixPath(posixJoin('C:/proj', 'comms/modbus.yaml'))).toBe('C:/proj/comms/modbus.yaml');
    expect(toPosixPath(posixJoin('C:\\proj', 'comms/modbus.yaml'))).toBe('C:/proj/comms/modbus.yaml');
    // toPosixPath giữ nguyên ổ đĩa khi đã là chuỗi literal có ổ đĩa.
    expect(toPosixPath('D:\\proj\\comms\\modbus.yaml')).toBe('D:/proj/comms/modbus.yaml');
  });
});
