# VERIFY §14 — Kit chạy trên PLCSIM V8 (v1)

## Mục lục

- [1. Rig và project](#1-rig-và-project)
- [2. Chuẩn bị](#2-chuẩn-bị)
- [3. Thứ tự chạy](#3-thứ-tự-chạy)
- [4. Bảng 27 mục](#4-bảng-27-mục)
- [5. Mục kiểm tra biên dịch (không cần chạy)](#5-mục-kiểm-tra-biên-dịch-không-cần-chạy)
- [6. Mục xem trong TIA / LAD / VCS (không cần PLCSIM chạy)](#6-mục-xem-trong-tia--lad--vcs-không-cần-plcsim-chạy)
- [7. Cách báo lại](#7-cách-báo-lại)
- [8. File trong kit](#8-file-trong-kit)

Kit chạy 27 thí nghiệm VERIFY trong `docs/verify-experiments-draft.md`
(14 mục `docs/specs/M1-soft-plc-spec.md/§14` + 13 mục ngoài) trên rig V21:
**TIA Portal V21.0 base + PLCSIM Advanced V8.0 Update 1**,
instance `VCS_2` (IP 192.168.0.1, FW V4.1).

**Không cần rig V19 trial** — hạn trial ~22/12/2026 không còn liên quan,
vì toàn bộ 27 mục chạy trên V8 bản quyền. Project `VCS_S2_Hello` không bị chạm.

## 1. Rig và project

- Rig: máy mới, TIA V21.0 base (21.0.0.0) + PLCSIM Advanced V8.0 Update 1.
- Instance PLCSIM: `VCS_2` (đã có từ T-002 V21), IP 192.168.0.1.
- Project mới: `VCS_VERIFY_V21` ở `Z:\PLC\VCS-projects\`
  (không dùng chung project `VCS_S2_Hello`).
- CPU: S7-1511-1 PN, FW V4.1 (cùng loại CPU đã dùng cho probe layout).
- Nguồn sự thật: `docs/verify-experiments-draft.md`
  (cột "Hành vi hiện tại (mặc định)") + `docs/verify-owner-guide.md/§3`.

## 2. Chuẩn bị

1. TIA V21 → tạo project `VCS_VERIFY_V21` ở `Z:\PLC\VCS-projects\`,
   thêm CPU S7-1511-1 PN (FW V4.1).
2. Import 10 file `.scl` trong thư mục này: TIA → *External source files* →
   *Add new external file* (chọn cả 10 file). **Generate theo đúng thứ tự
   này** (block được tham chiếu phải tồn tại trước block tham chiếu nó —
   các FB/FC đều đọc/ghi `"DB_VRF"`): chuột phải từng file →
   *Generate blocks from source*, lần lượt: `VRF_DB.scl` trước tiên, rồi
   `DB_VRF_Layout.scl`, sau đó 8 file còn lại theo thứ tự bất kỳ.
   File `.scl` là ASCII, LF — TIA import bình thường.
   (Bản sửa 2026-12-13: kiểu timer/counter đổi sang tên kiểu TIA
   `TON_TIME`/`TP_TIME`/`TOF_TIME`/`TONR_TIME`/`CTU_INT`/`CTD_INT`/
   `CTUD_INT`; bỏ các section `VAR_*` rỗng; chuỗi `FC_D01..FC_D30`
   liệt kê ngược `FC_D30` trước; `FC_VRF_Ret` gán `#FC_VRF_Ret := 42;`.
   Bản sửa 2026-12-14 sau lần import TIA thật đầu tiên (4 FB lỗi):
   input `en` đổi tên thành `run` — `EN` là chân hệ thống của block,
   `#en` không phải tag cục bộ nên TIA báo "Tag #en not defined";
   đọc counter qua `#ctu1.QU` / `#ctd1.QD` (member của cấu trúc
   `CTU_INT`/`CTD_INT` là `QU`/`QD`, không phải `Q`); #26 dùng
   `10 / 3` thay `10 DIV 3` — SCL của TIA không có toán tử `DIV`
   (chỉ có `/` và `MOD`).
   Bản sửa 2026-12-14 lần 2, sau compile project thật: TIA kiểm tra
   hằng lúc biên dịch nên #2 (chia cho hằng 0) và #13 (chỉ số mảng
   ngoài khoảng biết trước) bị lỗi compile — hai mục này nay đọc
   số chia / chỉ số từ tag DB `in_zeroI`/`in_zeroD`/`in_idxHi`/
   `in_idxLo` (giá trị khởi tạo 0/0/5/-1, kiểm trong watch table
   trước Batch C). #15b `-2.0 ** 2.0` bị TIA từ chối lúc compile
   ("Negative base specified for power operation") — tức dấu trừ
   đơn gắn vào cơ số, `(-2.0) ** 2.0`; đó chính là kết quả #15b,
   dòng đó để comment, `r15_uminus` giữ 0. Cảnh báo còn lại khi
   compile (tràn hằng #1, mất chính xác `**`) là kỳ vọng, không sửa.
   Ngữ nghĩa 27 mục không đổi; bản sửa này CHƯA compile lại trong TIA.)
3. Tạo 4 instance DB trước (dán lệnh gọi FB vào SCL không tự tạo DB):
   *Program blocks* → *Add new block* → *Data block*, đặt tên
   `DB_VRF_Arith`, *Type* chọn *Instance DB*, *Instance of* chọn
   `FB_VRF_Arith` → OK. Lặp lại cho `DB_VRF_Timers` / `FB_VRF_Timers`,
   `DB_VRF_Counters` / `FB_VRF_Counters`, `DB_VRF_EdgeMem` /
   `FB_VRF_EdgeMem`.
4. Mở `Main [OB1]` — Main mặc định là LAD, không đổi cả block sang SCL
   được, nhưng chèn được một network SCL vào block LAD: chuột phải lên
   thanh tiêu đề *Network 1* → *Insert SCL network*, rồi dán các dòng
   gọi dưới vào network SCL đó (network LAD trống còn lại xóa đi cũng
   được):

```scl
"DB_VRF_Arith"(run := TRUE);
"DB_VRF_Timers"(run := TRUE);
"DB_VRF_Counters"(run := TRUE);
"DB_VRF_EdgeMem"(run := TRUE);
"DB_VRF".r18_ret := "FC_VRF_Ret"();
"DB_VRF".ob1Count := "DB_VRF".ob1Count + 1;
// Batch C — CHI CHAY RIENG TUNG CAI, xem muc 3 (co the STOP CPU):
// "FC_VRF_DivZero"();   // #2
// "FC_VRF_ArrayOob"(); // #13
// "FC_D01"();           // #12
```

5. Tạo watch table `W_VRF` chứa **toàn bộ 71 tag của `DB_VRF`**:
   cây project → `PLC_1` → *Watch and force tables* → *Add new watch
   table* → đổi tên thành `W_VRF`. Cách thêm nhanh nhất: mở `DB_VRF`
   trong *Program blocks*, chọn toàn bộ dòng tag trong bảng khai báo
   (click dòng đầu, Shift+click dòng cuối), kéo thả sang cửa sổ watch
   table. Kéo thả không được thì gõ từng dòng dạng `"DB_VRF".r1_int`
   (gõ tới dấu chấm TIA tự gợi ý tên tag). Danh sách đầy đủ, theo nhóm:
   - Kết quả số học: `r1_int`, `r2_int`, `r2_dint`, `r3_a`, `r3_b`,
     `r3_c`, `r4_norm`, `r4_scale`, `r15_pow`, `r15_uminus`, `r26_a`,
     `r26_b`, `r26_c`, `r26_d`, `r18_ret`
   - Đầu vào Batch C (kiểm trước khi chạy): `in_zeroI`, `in_zeroD`,
     `in_idxHi`, `in_idxLo`
   - Timer — đầu vào anh sửa ở cột *Modify value*: `tim_enCall`,
     `tim_inOsc`, `tp_in`, `tof_in`, `tonr_in`, `tonr_r`; đầu ra chỉ
     đọc: `ton0_q`, `ton0_et`, `ton_q`, `ton_et`, `tonNc_q`,
     `tonNc_et`, `tp_q`, `tp_et`, `tof_q`, `tof_et`, `tonr_q`,
     `tonr_et`
   - Counter — đầu vào anh sửa: `ctu_cu`, `ctu_r`, `ctu_pv`, `ctd_cd`,
     `ctd_ld`, `ctd_pv`, `ctud_cu`, `ctud_cd`, `ctud_r`, `ctud_ld`,
     `ctud_pv`; đầu ra chỉ đọc: `ctu_q`, `ctu_cv`, `ctd_q`, `ctd_cv`,
     `ctud_qu`, `ctud_qd`, `ctud_cv`
   - Edge/PIQ/mảng/call-depth/đếm scan: `clkHeld`, `r9_qSeen`,
     `r9_reset`, `r10_read`, `r13_arr` (mở rộng 5 phần tử
     `r13_arr[0..4]`), `r13_read5`, `r13_readNeg`, `r13_a0`,
     `r13_a1`, `r13_a2`, `r13_a3`, `r13_a4`, `r12_mid`, `r12_deep`,
     `ob1Count`, `ob35Count`
   Tag đầu vào sửa bằng cột *Modify value* rồi bấm nút modify (biểu
   tượng tia sét / *Modify all selected values*); tag kết quả chỉ đọc
   ở cột *Monitor value* sau khi bấm *Monitor all* (kính lúp).
6. Compile toàn bộ project (phải sạch) → download xuống instance `VCS_2` →
   chuyển CPU sang RUN → mở watch table, bấm monitor.
7. OB35 chỉ thêm khi làm #14 (xem bảng mục 4).

## 3. Thứ tự chạy

- **Batch A — an toàn, chạy một lượt:** #1, #3, #4, #5, #6, #7, #8, #10,
  #15, #18, #22, #26. Chỉ đọc kết quả trong watch table, không cần STOP CPU.
- **Batch B — cần đổi chế độ CPU:** #9 (STOP→RUN), #14 (thêm OB35),
  #19 (đọc `ob1Count` sau 10s).
- **Batch C — có thể STOP CPU, chạy riêng từng cái, cuối buổi:**
  #2, #12, #13. Mỗi lần chỉ bật **một** dòng gọi trong OB1 (bỏ comment 1
  dòng, compile, download, chạy, ghi kết quả), rồi comment lại dòng đó
  trước khi chạy cái tiếp theo. Nếu CPU STOP thì **đó chính là kết quả**
  (ghi lại), chuyển CPU về RUN lại là xong — không cần sửa gì thêm.

## 4. Bảng 27 mục

Điền cột "Kết quả thật" rồi gửi lại file này (hoặc chụp watch table).
Mục nào khác kỳ vọng → em viết SCR vào `docs/open-questions.md`.

| # | Làm | Kỳ vọng (mặc định VCS) | Kết quả thật |
|---|---|---|---|
| 1 | Đọc `r1_int` sau khi FB chạy | `-32768`, CPU vẫn RUN | **ĐÃ ĐO 2026-12-14: `-32768`, CPU RUN (`ob1Count=84402` lúc chụp) — khớp** |
| 2 | Bật dòng `"FC_VRF_DivZero"();` RIÊNG, chạy, đọc `r2_int`, `r2_dint` + trạng thái CPU | `0` + `DIV_ZERO`, vẫn RUN | **ĐÃ ĐO 2026-12-14: chia cho 0 runtime (`in_zeroI=in_zeroD=0`) cho `r2_int=0`, `r2_dint=0`, CPU vẫn RUN, không STOP — khớp kỳ vọng VCS** |
| 3 | Đọc `r3_a`, `r3_b`, `r3_c` | `2`, `4`, `-2` (round-half-even) | **ĐÃ ĐO 2026-12-14: `2`, `4`, `-2` — khớp** |
| 4 | Đọc `r4_norm`, `r4_scale` | `1.5`, `150` (không kẹp) | **ĐÃ ĐO 2026-12-14: `1.5`, `150` — khớp, không kẹp** |
| 5a | `tim_inOsc := TRUE` → đọc `ton0_q`, `ton0_et` (PT=0) | `Q=TRUE` ngay, `ET=0` | **ĐÃ ĐO 2026-12-14: `ton0_q=TRUE`, `ton0_et=T#0MS` — khớp** |
| 5b | Bật/tắt `tim_inOsc` mỗi ~2s → đọc `ton_q`, `ton_et` (PT=5s) | Q lên sau 5s IN liên tục; ET đếm theo IN | **ĐÃ ĐO 2026-12-14: `ton_q=TRUE`, `ton_et=T#5S` — khớp** |
| 5c | `tim_inOsc=TRUE` vài giây → `tim_enCall=FALSE` ~10s (đọc `tonNc_et` — phải đứng yên) → `tim_enCall=TRUE` lại | `tonNc_et` nhảy tới (đóng băng lúc không gọi) | **ĐÃ ĐO 2026-12-14: `tim_enCall=FALSE` (không gọi `#tonNc`) mà `tonNc_et` VẪN chạy `3xxx ms → T#9S_153MS → T#10S`, `tonNc_q=TRUE` — ET/Q trong instance DB cập nhật sống dù không gọi, KHÔNG đóng băng như VCS → SCR docs/open-questions.md/OQ-457** |
| 6 | `tp_in=TRUE` giữ >3s → đọc `tp_q`, `tp_et` (PT=3s) | Q tắt sau 3s, ET giữ 3s tới khi IN xuống; không kích lại | **ĐÃ ĐO 2026-12-14: `tp_in=TRUE` giữ, `tp_q=FALSE`, `tp_et=T#3S` — khớp, không kích lại** |
| 7 | `tof_in`: TRUE→FALSE (đang đếm 3s) → TRUE giữa chừng → đọc `tof_q`, `tof_et` | Đếm hủy, `ET=0`, `Q=TRUE` | **ĐÃ ĐO 2026-12-14: IN lên lại giữa chừng `tof_q=TRUE`, `tof_et=T#0MS`; IN xuống >3s `tof_q=FALSE`, `tof_et=T#3S` — khớp** |
| 8 | Đo kẹp biên bằng CTUD (`LD` nạp `PV` vào `CV`; `PV` của CTU chỉ là ngưỡng bật `Q`, `R` đưa `CV` về 0 nên trình tự CTU cũ chỉ cho `CV=1`, không đo được kẹp): (1) biên trên `ctud_pv=32767` → `ctud_ld=TRUE` (đọc `ctud_cv`) → `ctud_ld=FALSE` → xung `ctud_cu` → đọc `ctud_cv`; (2) biên dưới `ctud_pv=-32768` → `ctud_ld=TRUE` → `ctud_ld=FALSE` → xung `ctud_cd` → đọc `ctud_cv`; (3) ưu tiên R/LD: `ctud_pv=123` → `ctud_r=TRUE` (đọc `ctud_cv`=0) → giữ `ctud_r=TRUE`, thêm `ctud_ld=TRUE` → đọc `ctud_cv` (giữ 0 = R thắng, nhảy 123 = LD thắng), rồi trả cả hai FALSE (đặt LD trước R sau không chứng minh được ưu tiên); (4) CU+CD cùng cạnh: điền Modify value=TRUE cho cả `ctud_cu`+`ctud_cd`, chọn cả hai dòng (Ctrl+click), bấm *Modify all selected values* MỘT lần (hai lần modify riêng = hai cạnh hai scan, CV +1 rồi -1 trông như không đổi nhưng không chứng minh được gì), trả FALSE cũng một lần như vậy → đọc `ctud_cv`; ghi kèm cách bấm, tính đồng thời của modify-all là SUY ĐOÁN chưa chắc cùng scan. CTD giữ nguyên: `ctd_pv=-32768`, `ctd_ld`, xung `ctd_cd` → đọc `ctd_cv` | CV kẹp `32767`/`-32768` (không wrap); R thắng LD (`CV=0`, không phải 123); CU+CD cùng cạnh → CV không đổi | **ĐÃ ĐO 2026-12-14 bước 1–3: (1) LD nạp 32767, xung CU giữ 32767 (kẹp trên); (2) LD nạp -32768, xung CD giữ -32768 (kẹp dưới); (3) `R=TRUE` CV=0, thêm `LD=TRUE` khi R còn TRUE CV giữ 0 (R thắng LD) — nhưng trả `R=FALSE` trước trong lúc `LD` còn TRUE thì CV nhảy 123 ngay: LD là mức (level), không phải cạnh; (4) CU+CD modify-all một lần từ CV=123, CV giữ 123 cả khi lên TRUE lẫn trả FALSE — khớp kỳ vọng, tính đồng thời cùng scan là SUY ĐOÁN (modify-all)** |
| 9 | Đo hai cấu hình tách riêng. **Mặc định:** chỉ tick Retain cho `clkHeld` trong `DB_VRF` (giữ kích thích CLK=TRUE qua restart như tín hiệu vật lý); KHÔNG tick `r9_qSeen`, KHÔNG tick `rtrig1`/`Stat_Bit` (đối tượng đo phải để mặc định). Compile, download, CPU RUN, `clkHeld=TRUE` → kiểm `r9_qSeen=TRUE`; `r9_reset` TRUE→FALSE xóa `r9_qSeen`, `clkHeld` giữ TRUE; CPU STOP→RUN, đọc `clkHeld` (phải còn TRUE, nếu FALSE phép đo hỏng) và `r9_qSeen`. **Có Retain (đo sau, ghi riêng):** tick thêm `Stat_Bit` của `rtrig1` trong `DB_VRF_EdgeMem` (hoặc `VAR RETAIN` trong FB nếu ô xám), lặp lại | Mặc định: `r9_qSeen=FALSE` = `_m` giữ qua warm restart (khớp VCS, `start` không reset bộ nhớ cạnh); `TRUE` = `_m` mặc định bị reset (lệch VCS). Có Retain: kỳ vọng `FALSE` | **ĐÃ ĐO 2026-12-14 cấu hình mặc định (chỉ `clkHeld` Retain): RUN `clkHeld=TRUE` → `r9_qSeen=TRUE`; reset `r9_qSeen=FALSE`, STOP (`clkHeld` giữ TRUE) → RUN lại `r9_qSeen=TRUE` — bộ nhớ cạnh `_m` mặc định BỊ RESET ở warm restart, cạnh được thấy lại; LỆCH VCS (`_m` giữ) → SCR docs/open-questions.md/OQ-463. Cấu hình Retain `Stat_Bit` chưa đo (instance DB/FB khóa sửa Retain của system block)** |
| 10 | Đọc `r10_read` sau khi FB chạy | `TRUE` (đọc `%Q0.0` ngay sau khi ghi trong cùng scan) | **ĐÃ ĐO 2026-12-14: `TRUE` — khớp** |
| 11 | Mở `DB_VRF_Layout` trong TIA, ghi offset từng tag (không cần chạy) | LReal căn chẵn (không căn 8); Array of Bool gói bit, bắt đầu/kết thúc chẵn | **ĐÃ ĐO 2026-12-14: `b1`0.0 `b2`0.1 `w1`2.0 `i1`4.0 `lr1`(LReal)6.0 `b3`14.0 `arrB`16.0–16.7 `by1`18.0 `r1`20.0 `st1.a`24.0 `st1.b`26.0 — LReal căn chẵn không căn 8, Array of Bool gói bit + đệm chẵn, khớp kỳ vọng** |
| 12 | Bật dòng `"FC_D01"();` RIÊNG, chạy, đọc `r12_mid`, `r12_deep` + trạng thái CPU | VCS: lỗi `CALL_DEPTH` ở sâu 24. Ghi CPU dừng ở sâu bao nhiêu (mid? deep? STOP?) | **ĐÃ ĐO 2026-12-14: `r12_mid=TRUE` (tới FC_D15), `r12_deep=FALSE`, CPU STOP với "Block stack nesting depth exceeded in FC 9" — FC9 = FC_D23 (anh xác nhận trong cây block), dừng khi D23 gọi D24: giới hạn lồng 24 mức tính cả OB1, khớp ngưỡng `CALL_DEPTH` 24 của VCS; khác ở chỗ CPU thật STOP còn VCS báo fault** |
| 13 | Bật dòng `"FC_VRF_ArrayOob"();` RIÊNG, chạy, đọc `r13_read5`, `r13_readNeg`, `r13_a0..a4` + trạng thái CPU | Đọc → `0` + `ARRAY_RANGE`; ghi → bỏ qua; `a0..a4` vẫn `0` | **ĐÃ ĐO 2026-12-14: đọc `r13_arr[5]` runtime gây "Area length error in FC 1" (Event ID 16#02:2522, read access Volatile DB area) → Programming error, CPU STOP (không có OB121); `r13_*` đều 0 vì fault ngay lệnh đọc đầu — LỆCH VCS (đọc 0 + `ARRAY_RANGE`, chạy tiếp) → SCR docs/open-questions.md/OQ-466** |
| 14 | Thêm OB *Cyclic interrupt* (OB35, cycle 100ms) với 1 dòng `"DB_VRF".ob35Count := "DB_VRF".ob35Count + 1;`, chạy 60s, đọc `ob1Count`, `ob35Count` | OB35 chạy khi `floor((t-phase)/period)` tăng, tối đa 1 lần/scan | **ĐÃ ĐO 2026-12-14: OB35 cycle 100ms, sau ~60s `ob35Count=617` (≈61,7s từ lúc RUN, khớp chu kỳ 100ms), `ob1Count=50056`** |
| 15 | Đọc `r15_pow` (`r15_uminus` giữ 0, xem ghi chú mục 2) | `512` (kết hợp phải) hay `64`; #15b đã có đáp án compile: TIA gắn dấu trừ vào cơ số và từ chối cơ số âm hằng | **ĐÃ ĐO 2026-12-14: `64.0` — TIA kết hợp TRÁI `(2**3)**2`, KHÁC mặc định VCS `512` → SCR docs/open-questions.md/OQ-455** |
| 16 | Kiểm tra biên dịch — xem mục 5 | Chỉ Int/DInt/Byte/Word/DWord cho `BOOL_TO_*`; `X_TO_Y` SInt/USInt/UInt/UDInt/Time chưa nhận | **ĐÃ ĐO 2026-12-14: cả 10 dòng `BOOL_TO_SINT/USINT/UINT/UDINT`, `INT_TO_SINT/USINT/UINT/UDINT/TIME`, `TIME_TO_INT` đều compile được trong TIA (1 warning dấu/độ chính xác) — tập convert TIA rộng hơn VCS → SCR docs/open-questions.md/OQ-464. #3b: gán ngầm Real→Int lỗi "Invalid assignment"** |
| 17 | Kiểm tra biên dịch — xem mục 5 | Cho phép gán input của instance FB từ ngoài | **ĐÃ ĐO 2026-12-14: `"DB_VRF_Timers".run := FALSE;` ngoài lời gọi FB compile được, 0 error — khớp kỳ vọng** |
| 18 | Đọc `r18_ret` | `42` (FC trả giá trị bằng cách gán tên FC) | **ĐÃ ĐO 2026-12-14: `42` — khớp** |
| 19 | Chạy 10s, đọc `ob1Count` → chu kỳ scan trung bình | Lưới đều `lastScanTime + k*period`, scan đầu ở 10ms khi period 10 | **ĐÃ ĐO 2026-12-14 hai lần 10s: 4067621 → 4074296 = 6675 scan (~1,50 ms/scan); 4150424 → 4157157 = 6733 scan (~1,49 ms/scan) — PLCSIM chạy tự do theo tải, không lưới cố định** |
| 20 | Xem số DB trong cây project TIA, đối chiếu thứ tự `load()` của VCS (1..n theo id sắp xếp) | DB numbers 1..n theo id sắp xếp | **ĐÃ ĐO 2026-12-14: `DB_VRF`[DB1], `DB_VRF_Layout`[DB2], `DB_VRF_Arith`[DB3], `DB_VRF_Timers`[DB4], `DB_VRF_Counters`[DB5], `DB_VRF_EdgeMem`[DB6] — số DB theo thứ tự tạo trong project** |
| 21 | Sau #1 tràn: CPU vẫn RUN (đã thấy ở #1). OV không đọc trực tiếp được bằng SCL — thử cuộn OV trong LAD sau khối ADD, hoặc ghi "không quan sát được, CPU không STOP" | Tràn Int chỉ đặt `ov` (không fault); `CONV_RANGE` khi convert ngoài khoảng | **ĐÃ ĐO một phần 2026-12-14: CPU vẫn RUN sau tràn #1; OV chưa quan sát** |
| 22 | `tonr_in=TRUE` >1s rồi FALSE → đọc `tonr_et`; `tonr_r=TRUE` reset | `ET` KHÔNG clamp ở PT (vd ~2000ms nếu giữ 2s, PT=1000ms) | **ĐÃ ĐO 2026-12-14: `tonr_et=T#1S` (=PT, KẸP ở PT dù IN giữ 2s; IN xuống giá trị không đổi), `tonr_q=TRUE`; reset `tonr_r` đưa ET về `T#0MS` — LỆCH kỳ vọng VCS không kẹp → SCR docs/open-questions.md/OQ-456** |
| 23 | Làm tay trong LAD — xem mục 6 | `pos`/`neg` ≡ edge; RLO sau box theo bảng OQ-184; box toán chỉ chạy khi EN | **ĐÃ ĐO 2026-12-14 (a): P contact + cuộn Set — `clkHeld` FALSE→TRUE `lad_seen` lên TRUE chốt; xóa `lad_seen` khi `clkHeld` còn TRUE thì giữ FALSE; FALSE→TRUE lại lên TRUE — `--|P|--` tương đương R_TRIG, khớp. (b) hộp CTUD LAD không có chân EN/ENO, QU là RLO ra cuộn dây; PV=2, hai xung CU thì `lad_qu=TRUE` — khớp. (c) hộp TON LAD không chân EN riêng, IN là logic network; IN bị chặn bởi tiếp điểm FALSE thì Q không lên sau PT, mở chặn thì Q lên sau 3s — khớp** |
| 24 | Làm tay trong LAD — xem mục 6 | Instance DB phải khai bằng SCL trước (OQ-214) | **ĐÃ ĐO 2026-12-14: gọi FB LAD từ OB1, TIA tự đề xuất single instance DB `FB_VRF_LadFb_DB` [DB9] số tự động — instance DB phải có trước khi gọi, TIA tạo hộ lúc gọi** |
| 25 | Kiểm tra biên dịch — xem mục 5 | Comment không lồng; đơn vị lạ → SCL-L001 | **ĐÃ ĐO 2026-12-14: `(* outer (* inner *) rest *)` compile KHÔNG lỗi — TIA cho comment lồng nhau (khác kỳ vọng VCS không lồng) → SCR docs/open-questions.md/OQ-465; `T#1X` lỗi "Invalid constant T#1" + "Tag X not defined" — literal sai đơn vị bị từ chối** |
| 26 | Đọc `r26_a`, `r26_b`, `r26_c`, `r26_d` | `14`, `3`, `4`, `TRUE` | **ĐÃ ĐO 2026-12-14: `14`, `3`, `4`, `TRUE` — khớp (với `/` thay `DIV`, xem OQ-455)** |
| 27 | Kiểm trong VCS, không cần PLCSIM — xem mục 6 | Xem semantics §§1–10 (M0) | **ĐÃ KIỂM 2026-12-15 trên bản sao sạch develop `2b68487`, cả 5 tiểu mục khớp kỳ vọng (chi tiết mục 6): (a) demo seed 1 chạy 2 lần trace hash giống hệt `9abb7249…85b93`; (b) trễ 1 bước controller→plant đúng timeline T=10/T=20; (c) `tags.delta` xếp theo handle tăng dần + LWW; (d) extension trùng key: factory đăng ký sau ghi đè factory trước, không lỗi/cảnh báo; (e) faulted component giữ nguyên sau `restoreAll()` và bị bỏ qua ở bước sau** |

## 5. Mục kiểm tra biên dịch (không cần chạy)

Làm trong một FC scratch (vd `FC_VRF_Probe`, **không** gọi từ OB1),
compile rồi ghi mã lỗi thật:

- **#3b (gán ngầm):** `rInt : Int; rReal : Real;` rồi `rInt := rReal;`
  → kỳ vọng lỗi biên dịch `T010` (strict).
- **#16 (tập convert):** thử từng dòng `BOOL_TO_SInt(TRUE)`,
  `BOOL_TO_USInt(TRUE)`, `BOOL_TO_UInt(TRUE)`, `BOOL_TO_UDInt(TRUE)`,
  `INT_TO_SINT(1)`, `INT_TO_USINT(1)`, `INT_TO_UINT(1)`,
  `INT_TO_UDINT(1)`, `INT_TO_TIME(1)`, `TIME_TO_INT(T#1S)` — ghi dòng
  nào compile được, dòng nào lỗi + mã lỗi.
- **#17 (gán input FB từ ngoài):** trong OB1, thêm dòng
  `"DB_VRF_Timers".run := FALSE;` (ngoài lệnh gọi FB) → compile được
  hay lỗi? Ghi kết quả rồi **xóa dòng đó**.
- **#25 (comment + literal lạ):** `(* outer (* inner *) rest *)` rồi
  `T#1X` → ghi mã lỗi thật (kỳ vọng `SCL-L001`).

## 6. Mục xem trong TIA / LAD / VCS (không cần PLCSIM chạy)

- **#11:** mở `DB_VRF_Layout` trong TIA → cột Offset → ghi offset từng
  tag vào bảng mục 4. Kiểm tra thêm: thuộc tính *Optimized block
  access* của DB này phải là **OFF** (chuẩn) — nếu lúc import nó bật
  thì tắt tay rồi đọc lại offset. Lưu ý: probe P5.0 đã đo layout thật
  (DB_Motor 33 byte, DB_Sub 7 byte) — mục này xác nhận lại bằng struct mới.
- **#19:** `ob1Count` sau 10s cho chu kỳ scan trung bình; quan sát thêm
  cycle time trong *Online > CPU diagnostics* nếu cần.
- **#20:** đối chiếu số DB trong cây project với thứ tự `load()` của VCS.
- **#23 (LAD, làm tay):** 3 network: (a) tiếp điểm `--\|P\|--` so với
  `R_TRIG` — đo bằng tag riêng + chốt: thêm `lad_mem`, `lad_seen` (Bool)
  vào `DB_VRF`; P contact operand `clkHeld`, bit nhớ `lad_mem`, cuối
  network cuộn Set `--(S)--` vào `lad_seen`; gọi FC LAD từ OB1.
  `clkHeld` FALSE→TRUE thì `lad_seen` lên TRUE giữ nguyên; xóa
  `lad_seen` khi `clkHeld` còn TRUE thì giữ FALSE (cạnh, không theo
  mức); `clkHeld` FALSE→TRUE lại thì `lad_seen` lên TRUE (tái kích).
  Không dùng `r10_read` (bị #10 ghi TRUE mỗi scan) hay `r9_reset`
  (lệnh xóa của #9) cho phép đo này. (b) hộp CTUD → cuộn `--( QU )--`
  (RLO sau box?); (c) hộp TON với `EN=FALSE` — timer có chạy không.
- **#24 (LAD, làm tay):** tạo FB bằng LAD, gọi nó trong OB1, ghi TIA tạo
  instance DB nào + layout của nó.
- **#27 (VCS, không cần PLCSIM):** seed (chạy demo 2 lần → trace hash
  giống hệt), trễ 1 bước controller→plant, thứ tự `tags.delta`, thứ tự
  đăng ký extension trùng, faulted component sau `restoreAll()` — chạy
  trong VCS rồi báo kết quả.
  **Kết quả ĐÃ CHẠY 2026-12-15** (bản sao sạch develop `2b68487`, test
  đích danh từng mục, tất cả exit 0; không chạy full gate):
  (a) demo `createSimulation` + `demoExtension`, seed 1, cùng
  `BTN_START=true`, 20 bước, 2 lần độc lập → hash giống hệt
  `9abb72496b7ab57f8d3301761bfe8a07ff4498164604f022a17286c812885b93`;
  `packages/plant/src/determinism.test.ts` (3 test) xác nhận cùng
  seed/config → hash giống, đảo thứ tự khai báo equipment → hash
  giống, seed khác + noise → hash khác; property orchestrator hai sim
  cùng cấu hình + cùng chuỗi post → hash giống hệt.
  (b) `packages/kernel/src/orchestrator.test.ts` "PLC thấy giá trị
  plant cùng bước; plant thấy output PLC ở T+dt": T=10 plant đọc
  `LAMP_RUN=false`, T=20 đọc `true`; `packages/plant/src/extension.test.ts`
  xác nhận PlantEngine thật đăng ký pha plant. CHƯA có test
  end-to-end PlantEngine thật + controller thật trong một sim — bằng
  chứng hiện tại ghép hai test trên (SUY ĐOÁN: cùng cơ chế thứ tự pha
  cố định nên trễ 1 bước áp dụng như nhau).
  (c) `packages/kernel/src/tags.test.ts` flush phát theo handle tăng
  dần không theo thứ tự ghi; `apps/server/src/ws.test.ts` delta LWW
  `[[0,true],[3,true],[6,20]]`; script kiểm bổ sung ghi ngược chỉ số
  3→2→0 rồi ghi lại tag 3 → `drainDelta()` trả `[[0,true],[2,true],[3,2]]`
  (xếp tăng dần + giữ giá trị cuối).
  (d) hai extension cùng đăng ký `builtin:demo`: mảng `[A,B]` chỉ
  factory B được gọi, `[B,A]` chỉ factory A được gọi — factory đăng
  ký sau ghi đè factory trước (`Map.set`), không lỗi, không cảnh báo.
  CHƯA có test trong repo bao phủ trực tiếp trùng key; bằng chứng là
  script kiểm chạy trên bản sao.
  (e) `orchestrator.test.ts` "restoreAll khôi phục danh sách faulted
  từ snapshot": sim a faulted `boom` → snapshot `faulted=['boom']` →
  restore sang sim b vẫn `['boom']`, bước sau component không được
  gọi step nữa.
  Lưu ý: `docs/semantics.md` §§1/3/7/9/10 còn ghi UNVERIFIED cho các
  điểm này — chưa cập nhật trong lượt ghi kết quả #27.

## 7. Cách báo lại

Điền cột "Kết quả thật" trong bảng mục 4 (+ kết quả mục 5, 6) rồi gửi
lại file này cho em, hoặc chụp watch table + ghi chú từng mục khác
kỳ vọng. Mục nào khác kỳ vọng → em viết SCR vào
`docs/open-questions.md` → `AMENDMENTS.md` → sửa code/golden → gate lại.

## 8. File trong kit

| File | Nội dung |
|---|---|
| `README.md` | File này: setup + bảng 27 mục + cách báo lại |
| `VRF_DB.scl` | `DB_VRF`: toàn bộ tag kết quả + tag điều khiển |
| `FB_VRF_Arith.scl` | #1, #3, #4, #15, #26 |
| `FB_VRF_Timers.scl` | #5, #6, #7, #22 |
| `FB_VRF_Counters.scl` | #8 |
| `FB_VRF_EdgeMem.scl` | #9, #10 |
| `FC_VRF_DivZero.scl` | #2 (chạy riêng, cuối OB1) |
| `FC_VRF_ArrayOob.scl` | #13 (chạy riêng, cuối OB1) |
| `FC_VRF_Chain.scl` | #12 (chuỗi FC_D01..FC_D30) |
| `FC_VRF_Ret.scl` | #18 |
| `DB_VRF_Layout.scl` | #11 (DB chuẩn, optimized OFF) |
