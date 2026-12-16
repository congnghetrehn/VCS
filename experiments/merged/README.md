# Chương trình conformance gộp E01–E14 (X-008/P5.9b)

SINH TỰ ĐỘNG bởi `scripts/gen-conformance-merged.ts` — không sửa tay
nguồn trong thư mục này; sửa `experiments/E*/main.scl` rồi chạy
`pnpm gen:conformance-merged`.

Một chương trình TIA duy nhất thay cho 14 chương trình riêng:
`Exp_IO` chung (tag tiền tố phẳng `e01_a`…), field `sel` chọn thí
nghiệm (1–14, 0 = không chạy), `Main [OB1]` CASE sel gọi `FC_E01`…
`FC_E14`. Harness `--target plcsim` tự reset, ghi sel, chạy scenario.

## Import vào TIA V21 (rig)

1. Project `VCS_Conformance` (CPU S7-1511-1 PN, FW V4.1), instance
   `VCS_2` IP 192.168.0.1 như docs/plcsim-setup.md.
2. *External source files → Add new external file*: thêm
   `Exp_IO.scl` trước, rồi `FC_E01.scl`…`FC_E14.scl`, cuối
   `Main.scl`; *Generate blocks from source* theo thứ tự đó.
   Instance DB của FB timer/counter/edge nằm sẵn trong file FC
   tương ứng. E11: field layout nằm trong Exp_IO chung (optimized);
   offset standard đo riêng theo kit VERIFY #11, không qua harness.
3. OB35 cho E14: `Cyclic35` sinh trong FC_E14.scl **đã là**
   Organization Block — **không** tạo OB35 thứ hai và không gọi
   `Cyclic35` như FC (OB không gọi được, sẽ lỗi compile). Trong
   *Program blocks* chuột phải khối `Cyclic35` → *Properties*:
   đặt Number = 35 nếu TIA cho sửa, chu kỳ cyclic 100 ms, phase
   offset 0; chụp màn hình Properties **trước khi compile**. TIA
   không cho đổi số hoặc không hiện mục chu kỳ cyclic thì dừng,
   chụp nguyên trạng — đừng tạo OB35 thứ hai, đừng sửa nguồn sinh.
   Thiếu cấu hình OB35 thì E14 harness báo NOT_RUN.
4. Compile toàn bộ: cảnh báo tràn hằng là kỳ vọng; lỗi khác ghi
   nguyên văn, dừng, không sửa nguồn sinh cho qua compile.
5. Download xuống `VCS_2`, CPU RUN. Chạy Bridge Agent
   `--backend plcsim`, rồi harness kit:
   đợt an toàn E01,E03,E04,E05,E06,E07,E08,E10,E11 → E09,E14 →
   nhóm STOP E02,E12,E13 riêng từng cái cuối buổi
   (docs/verify-experiments.md/§5). Gửi conformance.json.
