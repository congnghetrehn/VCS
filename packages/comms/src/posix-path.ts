// Chuẩn hóa đường dẫn về dạng POSIX (dấu `/`) — fix Windows PR #75.
// `resolve`/`join` của `node:path` trả dấu phân cách theo OS (`\\` trên
// Windows). Đường dẫn project-relative (`mapping:` file của adapter Modbus,
// nối từ projectDir) phải luôn dùng `/` — repo AGENTS.md §12 — nếu không
// consumer so sánh literal `/proj/...` (vd test tiêm `readFile`, hoặc code
// khác) sẽ trượt chỉ trên Windows. Node fs chấp nhận `/` trên Windows nên
// an toàn cả khi dùng để đọc file thật.
// Ghi chú: `packages/testing/src/ce/posix-path.ts` (winfix PR #71) đã có hàm
// giống hệt, nhưng comms KHÔNG được import từ testing (chiều phụ thuộc §3
// repo AGENTS.md: testing ← comms) nên nhân bản một dòng ở đây.

/** Đổi mọi `\\` thành `/`. Chuỗi đã POSIX, chuỗi rỗng, hay không có `\\` thì giữ nguyên. */
export function toPosixPath(p: string): string {
  return p.replaceAll('\\', '/');
}
