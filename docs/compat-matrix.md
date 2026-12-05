# Compatibility matrix — TIA Portal / PLCSIM Advanced (Siemens)

## Mục lục

- [Ma trận tương thích](#ma-trận-tương-thích)
- [Ngày đo và bằng chứng](#ngày-đo-và-bằng-chứng)
- [Ghi chú](#ghi-chú)

> Nguồn: docs/specs/version-framework-spec.md/§3.2 (ma trận bắt buộc — Siemens).
> File máy đọc được: docs/compat-matrix.yaml — hai file phải khớp nhau
> (test đối chiếu ở packages/vendor-siemens/src/versions/matrix.test.ts, VF-§10).
> Pin: TIA Portal V21.0 (bản gốc, 21.0.0.0) + PLCSIM Advanced V8.0 Update 1
> (quyết định owner 2026-12-02, dời pin 2026-12-05).

## Ma trận tương thích

| # | TIA Portal | PLCSIM Advanced | Firmware S7-1500 | TIA Openness | SimaticML | Mức hỗ trợ |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | V21.0 (bản gốc, 21.0.0.0) | V8.0 Update 1 | V4.1 | V21 (16 assembly, token mới) | Engineering V21 | primary |
| 2 | V19 Update 3 | V6.0 Update 1 | V3.1 | V19 (Siemens.Engineering.dll monolithic) | Engineering V19 | supported |
| 3 | V21.0 (bản gốc, 21.0.0.0) | V6.0 | V4.1 | V21 (16 assembly, token mới) | Engineering V21 | unsupported |
| 4 | V19 Update 3 | V8.0 | V3.1 | V19 (Siemens.Engineering.dll monolithic) | Engineering V19 | planned |
| 5 | V21.0 (bản gốc, 21.0.0.0) | V8.0 | V4.1 | V19 (Siemens.Engineering.dll monolithic) | Engineering V21 | unsupported |

## Ngày đo và bằng chứng

- Hàng 1 (primary): cài đặt đo 2026-12-04 (TIA V21.0 base + PLCSIM V8.0 Update 1
  trên máy thật); conformance E01–E14 chưa chạy (P5.9).
- Hàng 2 (supported): T-002 V19 đo E1–E7 2026-12-01 (PLCSIM V6.0 Update 1 +
  TIA V19 Update 3); T-003 spike chưa chạy; conformance E01–E14 chưa chạy (P5.9).
- Hàng 3 (unsupported): Siemens — PLCSIM V6.0 không mô phỏng V21/FW V4.1
  (nghiên cứu 2026-12-02).
- Hàng 4 (planned): chưa đo — cần T-002 V21 E9 (project V19 trên V8.0).
- Hàng 5 (unsupported): Siemens — Openness V19 monolithic không chạy trên V21
  (nghiên cứu 2026-12-02).

## Ghi chú

- Mức hỗ trợ: `primary` (bản chính, test đầy đủ), `supported` (hỗ trợ, test
  hồi quy), `planned` (đã ghi trong registry, chưa có adapter/test),
  `unsupported` (đã biết là không hỗ trợ).
- Hàng 3 và 5 là **lỗi cấu hình**, không phải fallback im lặng:
  `VersionSelector` phải từ chối kèm diagnostic (docs/specs/version-framework-spec.md/§8)
  và hướng sửa (đổi PLCSIM lên V8.0 / build exporter V21) — VF-§3.4.
- Hàng 4 là lý do không được xóa V6.0 khỏi máy bằng cách "cài đè V8.0 rồi quên":
  V8.0 thay thế V6.0 trên cùng một PC, nên môi trường V19+V6.0 nguyên vẹn chỉ
  giữ được trên máy/VM thứ hai, hoặc chấp nhận chạy V19 trên V8.0 sau khi đo
  lại (VF-§3.5).
- Ma trận mở rộng theo cột: thêm version TIA mới là thêm hàng; thêm vendor mới
  là thêm **bảng matrix riêng** của vendor đó (VF-§3.6).
- TIA V21.1 không có hàng trong ma trận này: V21.1 không phải bản chính
  (docs/open-questions.md/OQ-423 ĐÃ ĐÓNG); ghi `planned` khi nào spec VF cập
  nhật matrix (xem docs/specs/version-framework-spec.md/§1.3).
