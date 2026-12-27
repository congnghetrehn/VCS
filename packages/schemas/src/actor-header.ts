// Hợp đồng header actor `x-vcs-actor` (hotfix P6.7.5, OQ-711).
// Actor là nhãn tự khai, người dùng gõ tên tiếng Việt có dấu (vd
// "Tiến"); Fetch Headers chỉ nhận ByteString ISO-8859-1 nên đặt thẳng
// tên có dấu vào header ném lỗi trước khi gửi. Quy ước trên dây:
// - actor ASCII in được và không bắt đầu bằng `utf8:` → gửi nguyên
//   văn (tương thích client/audit cũ);
// - còn lại → `utf8:` + encodeURIComponent(actor) (UTF-8 percent-
//   encoding, thuần ASCII), server decode lại đúng nguyên văn.
// Header cũ không tiền tố giữ nguyên; chuỗi mã hóa hỏng giữ nguyên
// văn thay vì ném lỗi (actor chỉ là nhãn hiển thị/audit).

const UTF8_PREFIX = 'utf8:';
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

export function encodeActorHeader(actor: string): string {
  if (PRINTABLE_ASCII.test(actor) && !actor.startsWith(UTF8_PREFIX)) return actor;
  try {
    return `${UTF8_PREFIX}${encodeURIComponent(actor)}`;
  } catch {
    // Lone surrogate (gõ/dán hỏng): thay bằng U+FFFD thay vì ném lỗi
    // làm chết mọi fetch; nhãn audit vẫn đọc được phần còn lại.
    const sanitized = actor.replace(/[\ud800-\udfff]/g, '�');
    return `${UTF8_PREFIX}${encodeURIComponent(sanitized)}`;
  }
}

export function decodeActorHeader(header: string): string {
  if (!header.startsWith(UTF8_PREFIX)) return header;
  try {
    return decodeURIComponent(header.slice(UTF8_PREFIX.length));
  } catch {
    return header;
  }
}
