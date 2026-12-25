// Test CLI `vcs token generate <role>` — @vcs/cli (OQ-696, đóng một
// phần): sinh token vai bằng generateRoleToken sẵn có, in token một
// lần + hash scrypt + đoạn workspace.yaml mẫu; KHÔNG tự ghi
// workspace.yaml, không schema/quyền mới. Hash phải verify được qua
// đường AuthLite hiện hành; token sai vai/sai chuỗi bị từ chối.
import { describe, expect, it } from 'vitest';
import { AuthLite, verifyTokenHash } from '@vcs/server';
import { ROLES } from '@vcs/schemas';
import { tokenGenerateCommand } from './token.js';

function run(role: string | undefined): { code: number; out: string; err: string } {
  const outLines: string[] = [];
  const errLines: string[] = [];
  const code = tokenGenerateCommand(
    role,
    (line) => outLines.push(line),
    (line) => errLines.push(line),
  );
  return { code, out: outLines.join('\n'), err: errLines.join('\n') };
}

function extract(out: string, role: string): { token: string; hash: string } {
  const token = new RegExp(`vcs_${role}_[0-9a-f]{64}`).exec(out)?.[0];
  const hash = /scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+/.exec(out)?.[0];
  expect(token, 'output phải chứa token đúng format vcs_<role>_<64hex>').toBeDefined();
  expect(hash, 'output phải chứa hash scrypt$').toBeDefined();
  return { token: token as string, hash: hash as string };
}

describe('vcs token generate (OQ-696)', () => {
  it('mỗi vai hợp lệ: exit 0, token đúng format vai, hash verify được, token hiện đúng một lần + cảnh báo', () => {
    for (const role of ROLES) {
      const { code, out, err } = run(role);
      expect(code).toBe(0);
      expect(err).toBe('');
      const { token, hash } = extract(out, role);
      expect(out.split(token)).toHaveLength(2); // đúng một lần
      expect(verifyTokenHash(token, hash)).toBe(true);
      // Đoạn YAML mẫu dán vào workspace.yaml: chỉ hash, đúng vai.
      expect(out).toContain('auth:');
      expect(out).toContain('tokens:');
      expect(out).toContain(`${role}: "${hash}"`);
      // Đã có auth.tokens (cấp vai 2/xoay token): chỉ thêm/đè dòng vai,
      // không dán trùng khối auth: gây trùng khóa YAML/AUTH-E004.
      expect(out).toContain('chỉ thêm/đè dòng');
      expect(out).toMatch(/không dán trùng khối auth:/i);
      // Cảnh báo một lần/không chia sẻ/chỉ lưu hash.
      expect(out).toMatch(/MỘT LẦN/);
      expect(out).toMatch(/không chia sẻ/i);
      expect(out).toMatch(/chỉ lưu hash/i);
      expect(out).toMatch(/workspace\.yaml/);
    }
  });

  it('hash dán vào workspace.yaml xác thực được qua AuthLite; sai vai/sai chuỗi bị từ chối', () => {
    const { out } = run('engineer');
    const { token, hash } = extract(out, 'engineer');
    const auth = new AuthLite({ tokenHashes: { engineer: hash }, bindHost: '0.0.0.0' });
    const ctx = auth.authenticate({ token, actor: 'admin-test', remoteAddress: '192.168.1.10' });
    expect(ctx.role).toBe('engineer');
    expect(ctx.via).toBe('token');

    // Token vai khác (hash không có trong workspace) → từ chối.
    const other = extract(run('trainee').out, 'trainee');
    expect(() =>
      auth.authenticate({ token: other.token, remoteAddress: '192.168.1.10' }),
    ).toThrow(/AUTH-E001/);
    // Token đúng vai nhưng sai chuỗi (đổi ký tự cuối) → từ chối.
    const tampered = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
    expect(verifyTokenHash(tampered, hash)).toBe(false);
    expect(() => auth.authenticate({ token: tampered, remoteAddress: '192.168.1.10' })).toThrow(
      /AUTH-E001/,
    );
  });

  it('role sai/thiếu → lỗi rõ nêu vai hợp lệ, exit 3, không in token', () => {
    for (const bad of ['admin', 'Engineer', '', undefined]) {
      const { code, out, err } = run(bad);
      expect(code).toBe(3);
      expect(out).not.toMatch(/vcs_[a-z]+_[0-9a-f]{64}/);
      expect(err).toContain('engineer');
      expect(err).toContain('trainee');
    }
  });

  it('hai lần sinh cho token/hash khác nhau (ngẫu nhiên thật, không hằng số)', () => {
    const a = extract(run('witness').out, 'witness');
    const b = extract(run('witness').out, 'witness');
    expect(a.token).not.toBe(b.token);
    expect(a.hash).not.toBe(b.hash);
  });
});
