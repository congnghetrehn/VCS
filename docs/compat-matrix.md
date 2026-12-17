# Compatibility matrix — TIA Portal / PLCSIM Advanced (Siemens)

## Mục lục

- [Ma trận tương thích](#ma-trận-tương-thích)
- [Conformance E01–E14 (28 ô)](#conformance-e01e14-28-ô)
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

## Conformance E01–E14 (28 ô)

Kết quả harness conformance (docs/specs/M5-plcsim-s7-simaticml-spec.md/§10,
hướng dẫn docs/verify-experiments.md). Vùng giữa hai dấu
`conformance:start/end` do generator của harness cập nhật tự động từ
`conformance.json` (docs/plans/P5.9-plan.md/§4 `matrix.ts`) — **không
sửa tay** vùng này; ghi chú ngoài vùng mới sửa tay được. Bảng này cố ý
khác hình dạng bảng 7 cột ở trên để test đối chiếu
docs/compat-matrix.yaml không đọc nhầm hàng conformance thành hàng tổ
hợp version.

Quyết định C3 (docs/plans/P5.9-plan.md/Phụ lục B, 2026-12-14):
nghiệm thu G5 theo **V21-only**, ngưỡng ≥ 10/14 ô V21
(docs/specs/M5-plcsim-s7-simaticml-spec.md/§17 tiêu chí 8); cột V19 ghi
`planned — chưa đo (trial hết 22/12/2026)` cho tới khi rig/license V19
có lại. Ô V21 đã đo live ngày 2026-12-16 (P5.9b, instance `VCS_2`):
**PASS 12/14** (E01–E05, E08–E14), **DIFF E06/E07** (ET timer thời
gian thật lệch ~10 ms — chủ sản phẩm chấp nhận khi ký M5, không sửa
kỳ vọng); chi tiết docs/verify-experiments.md/§10. Kết quả
`--target fake` (SoftPlc) và đo tay watch table không điền vào ô này.

<!-- conformance:start -->
| Thí nghiệm | Nội dung | V21 (TIA V21.0 + PLCSIM V8.0 Update 1) | V19 (TIA V19 + PLCSIM V6.0) |
|---|---|---|---|
| E01 | INT tràn | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E02 | DINT/INT chia 0 | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E03 | Làm tròn REAL→INT + gán ngầm | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E04 | `NORM_X`/`SCALE_X` ngoài khoảng | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E05 | TON `PT=0` + gọi lại sau nhiều scan | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E06 | TP khi IN giữ true | DIFF (2026-12-16, chấp nhận) | planned — chưa đo (trial hết 22/12/2026) |
| E07 | TOF IN dao động | DIFF (2026-12-16, chấp nhận) | planned — chưa đo (trial hết 22/12/2026) |
| E08 | Bộ đếm biên/ưu tiên | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E09 | `R_TRIG` scan đầu sau STOP→RUN | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E10 | Đọc lại `%Q` trong cùng scan | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E11 | Layout DB standard | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E12 | Độ sâu gọi / TEMP chưa khởi tạo | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E13 | Chỉ số mảng ngoài khoảng | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
| E14 | Cyclic OB không chia hết chu kỳ OB1 | PASS (2026-12-16) | planned — chưa đo (trial hết 22/12/2026) |
<!-- conformance:end -->

Trạng thái ô khi đã đo: `PASS` / `DIFF` / `NOT_RUN` (kèm lý do) /
`ERROR` — định nghĩa và cách xử lý DIFF ở
docs/verify-experiments.md/§6–§7. DIFF không tự sửa runtime; đổi ngữ
nghĩa qua SCR (docs/open-questions.md).

## Ngày đo và bằng chứng

- Hàng 1 (primary): cài đặt đo 2026-12-04 (TIA V21.0 base + PLCSIM V8.0 Update 1
  trên máy thật); conformance E01–E14 live 2026-12-16 PASS 12/14,
  DIFF E06/E07 (docs/verify-experiments.md/§10).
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
