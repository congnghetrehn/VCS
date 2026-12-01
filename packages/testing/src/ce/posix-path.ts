// Chuẩn hóa đường dẫn về dạng POSIX (dấu `/`) — winfix PR #70.
// `path.join`/`path.relative` trả dấu phân cách theo OS (`\` trên Windows).
// Đường dẫn đó rò vào output tất định thì kết quả lệch theo OS:
// - `src.file` trong YAML C&E chuẩn hóa (golden kỳ vọng `/` — M3 §7,
//   repo AGENTS.md §12: đường dẫn dự án dùng `/`);
// - `sclFiles[].path` trong mutation (so `===` với literal `/` —
//   `plc/FB_Delay.scl` — nên `find` trượt trên Windows).
// Dạng chuẩn cho mọi thứ nhúng vào output hoặc so sánh literal là `/`.
// Node fs chấp nhận `/` trên Windows nên an toàn cả khi dùng để đọc file.

/** Đổi mọi `\` thành `/`. Chuỗi đã POSIX, chuỗi rỗng, hay không có `\` thì giữ nguyên. */
export function toPosixPath(p: string): string {
  return p.replaceAll('\\', '/');
}
