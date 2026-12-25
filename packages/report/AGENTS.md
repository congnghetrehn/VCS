# `@vcs/report` (M6, P6.3.9)

- Lõi báo cáo + gói FAT (docs/specs/M6-webapp-spec.md/§9.11,
  docs/plans/P6.3.9.md): mô hình `ReportDocument`, mẫu khai báo strict
  `reports/template.yaml` (pack `core-reports`, không script/HTML tùy ý),
  render HTML tự chứa tất định là bản gốc, XLSX/JSON/JUnit cùng mô hình,
  traceability, lõi gói ZIP v1 manifest/SHA256SUMS + verify thuần trên
  bytes không DB. Biên server/CLI cấp dữ liệu/thời gian/Chromium; lõi
  không đọc đĩa/mạng/đồng hồ (timestamp đóng gói do biên cấp).
- Chỉ import `schemas`, `fat` (content hash ký lite dùng chung luật
  P6.3.8), ép dependency-cruiser rule `report-deps`. Theo
  docs/AMENDMENTS.md/F12 package `report` được wall time metadata ở
  biên; lõi vẫn tất định theo đầu vào.
- Thiếu dữ liệu hiện thiếu tường minh, không báo cáo rỗng giả cho loại
  chưa có dữ liệu-phase; ký lite không phải PKI pháp lý (D-018 chưa chốt),
  mẫu FAT công ty thật X-009 chưa có. P6.3.10: báo cáo loopcheck/sat available (bảng dòng/điểm kiểm), manifest gói kind loopcheck|sat (fat giữ fat-package), điểm đo loop vào content hash.
  P6.3.11: báo cáo equivalence available (bảng tag/chấp nhận),
  manifest gói kind equivalence + definition-snapshot/tags.xlsx,
  verify tính lại điểm/verdict/definition hash/content hash.
