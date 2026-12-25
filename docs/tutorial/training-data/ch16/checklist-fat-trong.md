# Checklist chuẩn bị FAT — bản trống (tổng hợp, tutorial chương 16)

In hoặc chép file này cho mỗi phiên FAT. Đây là checklist học tập
tổng hợp, không phải biểu mẫu công ty thật (mẫu thật chờ X-009).
Ô trống nghĩa là chưa làm — không tự coi là đạt.

## Trước phiên

- [ ] Dự án/bản sao dùng cho FAT: ____________________
- [ ] Procedure id + version: ____________________
  (`pnpm vcs fat procedure validate <dir> <id>` exit 0)
- [ ] Gate kiểm chứng đã chạy trên cây hiện tại, verdict: ________
- [ ] Baseline đã tạo + khóa, nhãn: ____________________
  (`pnpm vcs baseline list <dir>` thấy nhãn + `khóa` + `[hiện hành]`)
- [ ] Cây sạch so baseline (`pnpm vcs baseline dirty <dir>` exit 0)
- [ ] Waiver/design-review còn mở đã đọc, hạn waiver: ____________
- [ ] Loop-check/SAT (nếu thuộc phạm vi): procedure ____________,
  số dòng UNBOUND: ______ (UNBOUND không pass được)
- [ ] Vai engineer: ____________ · Vai witness: ____________
  (witness tự xác nhận bằng tài khoản vai witness, engineer không
  xác nhận thay; ký lite không phải chữ ký PKI pháp lý)

## Trong phiên

- [ ] Phiên ở trạng thái `running`, baseline gắn đúng nhãn trên
- [ ] Bước `auto` chạy từ run thuộc baseline của phiên
- [ ] Bước `measure` nhập giá trị + đơn vị, hệ thống kết luận
- [ ] Mọi `fail` có punch liên kết cùng lúc ghi
- [ ] Bước `witnessRequired` đã được witness xác nhận trên kết quả
  hiện hành (ghi lại kết quả thì xác nhận cũ không phủ bản mới)
- [ ] Deviation (nếu có): người tạo ____________, người duyệt khác
  người tạo ____________

## Đóng phiên và gói

- [ ] Cổng hoàn tất ĐẠT, phiên `completed`
- [ ] Không còn punch A mở chưa waived còn hạn
- [ ] Ký lite đủ engineer + witness trên cùng content hash
- [ ] Gói FAT đã đóng + `pnpm vcs package verify <gói.zip>` exit 0
- [ ] Hash gói lưu ngoài gói (nơi lưu: ____________________) —
  verify trong gói không phân biệt được bản sửa đồng bộ cả
  report + manifest + SHA256SUMS nếu không có mỏ neo hash ngoài gói
  (giới hạn OQ-594)
