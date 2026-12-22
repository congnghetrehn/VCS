# NOTICE — sidecar rung

VCS đóng gói binary `rung` 0.1.0 của dự án tractian/rung
(https://github.com/tractian/rung) làm sidecar chỉ-đọc cho intake archive PLC
(P6.8.1, docs/plans/P6.8.1.md). Rung được phát hành theo giấy phép Apache-2.0.

- Manifest đóng gói: `manifest.json` cùng thư mục (version, platform/arch,
  đường dẫn tương đối, kích thước, SHA-256, model/canonical version kỳ vọng,
  nguồn release, license/notice).
- Kit/bản phát hành offline phải kèm nguyên file `LICENSE` và thư mục
  `licenses/` (giấy phép thành phần thứ ba) lấy từ archive release chính thức
  của đúng nền tảng, đặt cạnh binary theo cấu trúc archive gốc.
- Binary không commit vào repo VCS, không tự tải khi chạy, không dùng PATH mặc
  định. Entry nền tảng chưa verify SHA-256 trong manifest thì health từ chối
  thực thi.
- Rung chỉ là công cụ intake/tư vấn trong VCS; exporter Openness vẫn là nguồn
  chuẩn FAT. VCS không vượt bảo vệ know-how: block protected chỉ hiện opaque
  kèm diagnostic.
