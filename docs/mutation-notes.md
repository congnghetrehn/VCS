# Mutation notes — demo crusher-sequence (M3 §12.3, P3.7)

## Mục lục

- [Bảng phân loại](#bảng-phân-loại)
- [Ghi chú](#ghi-chú)

Nguồn sự thật duy nhất cho việc phân loại mutant sống (B56). Mỗi mutant
sống trong mẫu 100 phải có một dòng trong bảng dưới đây, với phân loại:

- `equivalent` — mutant tương đương về ngữ nghĩa (không test nào có thể
  bắt được); LOẠI khỏi mẫu số của score.
- `thiếu test` — mutant có thể bị bắt bằng một test biên nhưng test đó
  chưa tồn tại; VẪN TÍNH là alive (vào mẫu số), chỉ ghi nhận là khoảng
  trống đã biết và được chấp nhận (hoặc chờ quyết định ở G3).

Score = killed / (sample − invalid − equivalent), ngưỡng 90% (TC-M1).
Mutant sống chưa có dòng trong bảng này được tính là `chưa phân loại`
(vẫn tính là alive).

## Bảng phân loại

| id | phân loại | lý do |
| --- | --- | --- |
| M-CONST-OB1-24-1 | thiếu test | Ngưỡng CT01 110% (raw 15206) → 15207 (≈110.004%); stimulus 114% vẫn vượt. Test biên (stimulus 110.002%) về nguyên tắc bắt được nhưng không tồn tại. Chờ quyết ở G3 (spec §17 mục 6). |
| M-CONST-OB1-45-1 | equivalent | AF01_SPEED_REF 27648 → 27649 (≈100.004%); VFD kẹp target về maxSpeedPct 100% nên hành vi giống hệt — không test nào phân biệt được. |
| M-EDGE-FB_Motor-39-1 | thiếu test | Bỏ phát hiện cạnh: seal hút khi iStart ở mức cao (thay vì chỉ sườn lên). Test hiện tại chỉ pulse START nên hai bản giống nhau; test "giữ START rồi mới mở permissive" sẽ bắt được nhưng chưa có. |
| M-ORD-FB_Delay-28-1 | equivalent | Hoán đổi 2 lời gọi TON độc lập (#sZsBc01/#sZsBc02) — khác timer, khác input. |
| M-ORD-FB_Delay-29-1 | equivalent | Hoán đổi 2 lời gọi TON độc lập (#sZsBc02/#sZsBc03). |
| M-ORD-FB_Delay-30-1 | equivalent | Hoán đổi 2 lời gọi TON độc lập (#sZsBc03/#sCt). |
| M-ORD-FB_Delay-31-1 | equivalent | Hoán đổi 2 lời gọi TON độc lập (#sCt/#sTt). |
| M-ORD-FB_Delay-32-1 | equivalent | Hoán đổi lời gọi TON #sTt với gán #qOilOk (đọc #sOil.Q — timer khác, đã tính ở dòng 27). |
| M-ORD-FB_Delay-34-1 | equivalent | Hoán đổi 2 gán output độc lập (#qZsBc01Ok/#qZsBc02Ok). |
| M-ORD-FB_Motor-22-1 | equivalent | Hoán đổi IF1 (reset xóa fault) với IF2 (overload đặt fault): hai điều kiện loại trừ nhau trên #iOverloadOk nên không bao giờ cùng đúng — thứ tự không ảnh hưởng. |
| M-ORD-FB_Motor-30-1 | equivalent | Hoán đổi lời gọi TON #sFbTimer với IF đọc #sFbTimer.Q: phát hiện mất feedback trễ đúng 1 scan (100 ms), dưới độ phân giải của test (scan 100 ms, dung sai 500 ms). |
| M-ORD-FB_Motor-31-1 | equivalent | Hoán đổi IF đặt #qFault với IF nhả seal khi #qFault: seal nhả trễ đúng 1 scan (100 ms), dưới độ phân giải của test. |
| M-ORD-OB1-23-1 | equivalent | Hoán đổi lời gọi FB_Delay với gán #mFn01 (chỉ đọc "ESTOP_OK", không đọc output delay); các mask đọc delay vẫn nằm sau lời gọi. |
| M-ORD-OB1-32-1 | equivalent | Hoán đổi 2 gán mask độc lập (#mOp01/#mBc03) — khác biến, chỉ đọc tag. |
| M-ORD-OB1-33-1 | equivalent | Hoán đổi 2 gán mask độc lập (#mBc03/#mBc02). |
| M-ORD-OB1-34-1 | equivalent | Hoán đổi 2 gán mask độc lập (#mBc02/#mBc01). |
| M-ORD-OB1-37-1 | equivalent | Hoán đổi gán #mAf01 với gán "AF01_SPEED_REF" (hằng 27648) — độc lập. |
| M-ORD-OB1-51-1 | equivalent | Hoán đổi 2 gán output độc lập ("FN01_RUN_CMD"/"FAULT_FN01"). |
| M-ORD-OB1-52-1 | equivalent | Hoán đổi gán "FAULT_FN01" với lời gọi "DB_OP01" (DB khác). |
| M-ORD-OB1-57-1 | equivalent | Hoán đổi 2 gán output độc lập ("OP01_RUN_CMD"/"FAULT_OP01"). |
| M-ORD-OB1-58-1 | equivalent | Hoán đổi gán "FAULT_OP01" với lời gọi "DB_BC03" (DB khác). |
| M-ORD-OB1-64-1 | equivalent | Hoán đổi gán "FAULT_BC03" với lời gọi "DB_BC02" (DB khác). |
| M-ORD-OB1-69-1 | equivalent | Hoán đổi 2 gán output độc lập ("BC02_RUN_CMD"/"FAULT_BC02"). |
| M-ORD-OB1-70-1 | equivalent | Hoán đổi gán "FAULT_BC02" với lời gọi "DB_BC01" (DB khác). |
| M-ORD-OB1-75-1 | equivalent | Hoán đổi 2 gán output độc lập ("BC01_RUN_CMD"/"FAULT_BC01"). |
| M-ORD-OB1-82-1 | equivalent | Hoán đổi gán "FAULT_CR01" với lời gọi "DB_AF01" (DB khác). |
| M-ORD-OB1-84-1 | equivalent | Hoán đổi lời gọi "DB_AF01" với gán "AF01_RUN_CMD" (đọc qRun): RUN_CMD trễ đúng 1 scan (100 ms), dưới độ phân giải của test. |
| M-ORD-OB1-87-1 | equivalent | Hoán đổi 2 gán output độc lập ("AF01_RUN_CMD"/"FAULT_AF01"). |

## Ghi chú

- M-CONST ngưỡng analog (CT01 110% / TT01 95 °C): đổi hằng raw +1 (≈
  +0.004%) không bị bắt vì stimulus (114% / 98 °C) vẫn vượt ngưỡng mới.
  Một test biên (stimulus giữa ngưỡng cũ và mới) về nguyên tắc sẽ bắt
  được → phân loại `thiếu test`, không phải `equivalent`. Không thêm
  test biên (quyết định ở G3, spec §17 mục 6).
- M-ORD hoán đổi 2 gán output độc lập (RUN_CMD/FAULT của 2 motor khác
  nhau, hoặc 2 mask không phụ thuộc nhau): thứ tự không ảnh hưởng kết
  quả → `equivalent`.
