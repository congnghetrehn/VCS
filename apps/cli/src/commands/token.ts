// Lệnh `vcs token generate <role>` — @vcs/cli (OQ-696, đóng một phần).
// Đường chính thức cấp token vai trò cho LAN: dùng generateRoleToken
// sẵn có của @vcs/server (token vcs_<role>_<64hex>, hash scrypt), in
// token MỘT LẦN + đoạn workspace.yaml mẫu để quản trị viên tự dán.
// Cố ý KHÔNG tự ghi workspace.yaml: mỗi vai chỉ một hash, dán đè hash
// cũ = xoay token (token cũ hết hiệu lực) — quyết định đó thuộc quản
// trị viên, CLI không tự ý thu hồi token đang dùng. Không log token ở
// đâu khác, không schema/quyền/mô hình mới. UI cấp/thu hồi/audit/hạn
// token + HTTPS LAN (D-016) vẫn chờ phase quản trị.
import { generateRoleToken } from '@vcs/server';
import { ROLES, type Role } from '@vcs/schemas';

export function tokenGenerateCommand(
  roleArg: string | undefined,
  out: (line: string) => void = (line) => {
    console.log(line);
  },
  err: (line: string) => void = (line) => {
    console.error(line);
  },
): number {
  if (roleArg === undefined || !(ROLES as readonly string[]).includes(roleArg)) {
    err(
      `Vai không hợp lệ${roleArg === undefined || roleArg === '' ? '' : `: '${roleArg}'`}. ` +
        `Vai hợp lệ: ${ROLES.join(', ')}. Cú pháp: vcs token generate <role>`,
    );
    return 3;
  }
  const role = roleArg as Role;
  const { token, hash } = generateRoleToken(role);
  out(`Token vai ${role} — chỉ hiện MỘT LẦN, sao chép ngay vào kênh cấp riêng cho người dùng:`);
  out(token);
  out('');
  out('Dán đoạn sau vào workspace.yaml ở gốc workspace (chỉ lưu hash scrypt, KHÔNG dán token thô;');
  out('dán đè hash cũ của vai này = xoay token, token cũ hết hiệu lực ngay khi server nạp lại):');
  out('auth:');
  out('  tokens:');
  out(`    ${role}: "${hash}"`);
  out(
    `Nếu workspace.yaml đã có khối auth.tokens (cấp vai thứ hai/xoay token): chỉ thêm/đè dòng ${role}: trong khối đó, không dán trùng khối auth: (trùng khóa YAML sẽ bị từ chối AUTH-E004).`,
  );
  out('');
  out('Cảnh báo: không chia sẻ token qua chat/ảnh/email chung, không lưu token vào file/repo/log;');
  out('workspace.yaml chỉ lưu hash nên mất token thì sinh token mới bằng lệnh này và dán đè hash.');
  return 0;
}
