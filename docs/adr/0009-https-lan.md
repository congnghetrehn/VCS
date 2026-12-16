# ADR-0009: HTTPS cho truy cập LAN — mkcert (đã quyết D-007, P0.9)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — A (mkcert), docs/OWNER-INBOX.md/D-007, 2026-11-27
- **Ngày:** 2026-11-26
- **Người quyết định:** chủ sản phẩm (đã quyết 2026-11-27) · **Người đề xuất:** AI (P0.9)
- **Liên quan:** P0.9 (PWA); docs/specs/M0-skeleton-spec.md/§8.2–8.3; docs/OWNER-INBOX.md/D-005; docs/STATE.md/§23 docs/open-questions.md/OQ-224

## Bối cảnh
Service worker chỉ chạy trên HTTPS hoặc localhost (secure context). PWA của
P0.9 chạy đầy đủ trên localhost (`127.0.0.1:4170`), nhưng khi mở app từ máy
khác trên LAN (vd tablet kiosk ở hiện trường, `http://192.168.x.y:4170`) thì
trình duyệt từ chối đăng ký service worker: không offline, không cài đặt,
không banner cập nhật. P0.9 **không** đổi bind mặc định (`127.0.0.1`) và
**không** thêm TLS vào server — ADR này chỉ đề xuất phương án để chủ sản
phẩm quyết ở docs/OWNER-INBOX.md/D-007.

## Các lựa chọn đã xem xét
| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **mkcert** (đề xuất) | Chứng chỉ local tin cậy được, trình duyệt không cảnh báo; server giữ nguyên Fastify, chỉ thêm cert/key qua env; dùng được cho cả tablet kiosk | Mỗi máy client phải cài root CA của mkcert một lần; cert phải gia hạn/phát hành lại khi đổi host | Thấp — công cụ chuẩn cho dev LAN; không ảnh hưởng localhost hiện tại |
| B. Reverse proxy (Caddy/nginx + TLS) | Không sửa server VCS; proxy lo TLS + có thể thêm auth | Thêm một thành phần vận hành (proxy + cert); cấu hình riêng cho mỗi site | Trung bình — phụ thuộc hạ tầng mạng hiện trường |
| C. Chỉ localhost | Không làm gì thêm | Không dùng PWA được từ tablet/máy khác trên LAN; kiosk phải chạy trình duyệt trên chính máy server | Không rủi ro kỹ thuật, nhưng mất mục đích PWA ở hiện trường |

## Quyết định
**Đã quyết 2026-11-27: A (mkcert).** Chủ sản phẩm chọn **A (mkcert)** ở docs/OWNER-INBOX.md/D-007: ít thay đổi nhất (server chỉ đọc
cert/key từ biến môi trường khi được cấu hình, mặc định vẫn HTTP localhost),
không cần hạ tầng thêm, và phù hợp mô hình on-prem/local-first của VCS
(AGENTS.md §1). Việc tiếp theo (riêng sau P0.9): `mkcert -install` trên máy chủ,
tạo cert cho tên-máy/IP-LAN, server đọc `VCS_TLS_CERT`/`VCS_TLS_KEY` khi cấu hình,
cài CA root mkcert lên từng tablet.

## Hệ quả
- Tốt: P0.9 hoàn thành mà không chặn docs/OWNER-INBOX.md/D-007; PWA đầy đủ trên localhost ngay.
- Phải trả giá: truy cập LAN qua HTTP vẫn không có service worker cho tới
  khi docs/OWNER-INBOX.md/D-007 được quyết và triển khai (mục kiểm tay trong
  `docs/verify-owner-guide.md`).
- Việc phải làm theo (khi docs/OWNER-INBOX.md/D-007 quyết A): server đọc `VCS_TLS_CERT` /
  `VCS_TLS_KEY` (hoặc tương đương) khi có, vẫn mặc định HTTP + bind
  `127.0.0.1` khi không cấu hình; ghi lại cách cài root CA lên tablet kiosk.
  **Đã triển khai phần server (2026-12-16):** đặt cả hai env → HTTPS, thiếu
  một trong hai hoặc file không đọc được → dừng khởi động nêu rõ lỗi, không
  âm thầm rơi về HTTP; không đặt → HTTP như cũ. Phần còn lại trên máy thật:
  `mkcert -install`, tạo cert cho IP LAN, cài root CA lên tablet
  (docs/verify-owner-guide.md/P0.9).
- Cách phát hiện nếu quyết định sai: PWA không đăng ký được trên tablet
  LAN dù đã làm theo hướng dẫn → xem lại lựa chọn B.
