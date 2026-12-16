# Thí nghiệm VERIFY / conformance E01–E14 — hướng dẫn tạo dự án và chạy harness

## Mục lục

- [1. Phạm vi và quyết định đã chốt](#1-phạm-vi-và-quyết-định-đã-chốt)
- [2. Bảng đối chiếu E01–E14 ↔ mục kit ↔ golden](#2-bảng-đối-chiếu-e01e14--mục-kit--golden)
- [3. Tạo / compile dự án TIA](#3-tạo--compile-dự-án-tia)
- [4. Chạy harness](#4-chạy-harness)
- [5. Thứ tự chạy và nhóm có thể STOP CPU](#5-thứ-tự-chạy-và-nhóm-có-thể-stop-cpu)
- [6. Đọc kết quả PASS / DIFF / NOT_RUN / ERROR](#6-đọc-kết-quả-pass--diff--not_run--error)
- [7. Xử lý DIFF](#7-xử-lý-diff)
- [8. 13 mục ngoài §14 — chạy tay, không tính vào 28 ô](#8-13-mục-ngoài-14--chạy-tay-không-tính-vào-28-ô)
- [9. Bằng chứng đã có và giới hạn](#9-bằng-chứng-đã-có-và-giới-hạn)

> Spec: docs/specs/M5-plcsim-s7-simaticml-spec.md/§10,
> docs/specs/M5-plcsim-s7-simaticml-spec.md/§13.3,
> docs/specs/M5-plcsim-s7-simaticml-spec.md/§17 (tiêu chí 8, 10);
> 14 mục gốc: docs/specs/M1-soft-plc-spec.md/§14.
> Plan: docs/plans/P5.9-plan.md/§3 (mục 9), docs/plans/P5.9-plan.md/§4,
> docs/plans/P5.9-plan.md/§5, docs/plans/P5.9-plan.md/§6,
> docs/plans/P5.9-plan.md/Phụ lục B.
> Kit chạy tay: docs/test/verify-14/v1/README.md.
> Bản nháp tiền thân: docs/verify-experiments-draft.md — file này thay vai
> trò hướng dẫn chạy; bản nháp giữ làm nguồn cột "Hành vi hiện tại
> (mặc định)" và golden ghim, không xóa.

## 1. Phạm vi và quyết định đã chốt

Quyết định của chủ sản phẩm 2026-12-14 (docs/plans/P5.9-plan.md/Phụ lục B,
chọn A cả 3 câu):

- **C1 — tách P5.9a / P5.9b:** P5.9a là harness + thí nghiệm dạng dữ liệu +
  tài liệu, chạy được với `--target fake` (fake agent + SoftPlc) trên
  T1/CI. P5.9b là chạy live trên PLCSIM thật, chờ
  docs/OWNER-INBOX.md/X-008 và docs/STATE.md/P5.4 (backend PlcSim thật +
  docs/OWNER-INBOX.md/X-006 mục 4).
- **C2 — một project, hai cách đọc:** tái dùng nguồn SCL của kit
  `docs/test/verify-14/v1/` (project `VCS_VERIFY_V21`) làm nền cho
  E01–E14, bổ sung giao diện `Exp_IO` / manifest tag + kịch bản YAML để
  harness lái được. **Không** tạo project `VCS_Conformance` riêng như
  hình dung ban đầu ở docs/specs/M5-plcsim-s7-simaticml-spec.md/§10.2.
  13 mục ngoài docs/specs/M1-soft-plc-spec.md/§14 giữ chạy tay/watch
  table (mục 8), không tính vào 28 ô.
- **C3 — V21-only cho nghiệm thu G5:** đo đủ 14 ô V21, ngưỡng
  ≥ 10/14 (docs/specs/M5-plcsim-s7-simaticml-spec.md/§17 tiêu chí 8).
  Cột V19 trong docs/compat-matrix.md ghi
  `planned — chưa đo (trial hết 22/12/2026)`; harness/kịch bản sẵn sàng
  đo V19 khi rig/license có lại mà không sửa code. Gap này ghi tường
  minh ở G5, không tuyên bố đã đo V19.

Mỗi thí nghiệm E01–E14 là dữ liệu trong `experiments/E01…E14/`: nguồn
`.scl` + `experiment.yaml` (giao diện tag đặt/đọc, kịch bản theo scan,
kỳ vọng SoftPlc tính tay từ spec, `requires` nếu có). Kỳ vọng **không**
sinh tự động từ output của SoftPlc (docs/plans/P5.9-plan.md/§4).

> **Cảnh báo bằng chứng:** `--target fake` chạy SoftPlc qua fake agent.
> PASS trên fake chỉ chứng minh harness/kịch bản tự nhất quán — **không
> phải bằng chứng PLCSIM**, không cập nhật ô version thật trong
> docs/compat-matrix.md, và không sinh golden `expectedFrom: plcsim`.
> Chỉ `--target plcsim` trên rig thật mới là bằng chứng conformance.

## 2. Bảng đối chiếu E01–E14 ↔ mục kit ↔ golden

E01–E14 khớp đúng thứ tự 14 mục docs/specs/M1-soft-plc-spec.md/§14 và
mục #1–#14 của kit docs/test/verify-14/v1/README.md/§4. Cột golden là
golden đang ghim hành vi hiện tại (docs/verify-experiments-draft.md).

| Thí nghiệm | Nội dung | Mục kit | Golden ghim |
|---|---|---|---|
| E01 | INT tràn `32767 + 1` | #1 | `arith-overflow-int` |
| E02 | DINT/INT chia 0 | #2 | `arith-div-zero`, `arith-mod-zero` |
| E03 | Làm tròn `REAL_TO_INT(2.5/3.5/−2.5)` + gán ngầm Real→Int | #3 (+ #3b biên dịch) | `arith-convert-real-int`, `arith-power` |
| E04 | `NORM_X`/`SCALE_X` ngoài khoảng | #4 | `arith-norm-scale` |
| E05 | TON `PT=0`, IN dao động, không gọi vài scan rồi gọi lại | #5a/#5b/#5c | `timer-ton-pt0`, `timer-ton-oscillate`, `timer-ton-not-called` |
| E06 | TP: IN giữ true sau khi hết xung | #6 | `timer-tp-hold-in`, `timer-tp-retrigger` |
| E07 | TOF: IN true→false→true trong lúc đếm | #7 | `timer-tof-retrigger` |
| E08 | CTU/CTD/CTUD: biên max/min, ưu tiên R/LD, CU+CD cùng cạnh | #8 | `counter-ctu-max`, `counter-ctd-min`, `counter-ctud-both`, `counter-ctud-priority` |
| E09 | `R_TRIG` scan đầu sau STOP→RUN khi CLK đã true | #9 | `edge-rtrig-first-scan`, `edge-rtrig-restart` |
| E10 | Đọc lại `%Q` trong cùng scan sau khi ghi | #10 | `bitlogic-read-q-same-scan` |
| E11 | Layout DB standard (Bool xen Byte/Word/LReal, Array of Bool) | #11 | Bảng B/C P1.1 (`layout.test.ts`) |
| E12 | Độ sâu gọi tối đa, TEMP chưa khởi tạo | #12 | `flow-call-depth`, golden TEMP |
| E13 | Array index ngoài khoảng (đọc/ghi) | #13 | `memory-array-oob-read`, `memory-array-oob-write` |
| E14 | Cyclic OB (OB35) chu kỳ không chia hết scan OB1 | #14 | `scan-cyclic-ob35`, `scan-cyclic-phase` |

Ghi chú theo thí nghiệm:

- **E03** chọn đúng 3 điểm 2.5 / 3.5 / −2.5 để một lần chạy phân biệt
  round-half-even (2, 4, −2) với round-half-away (3, 4, −3) và truncate
  (2, 3, −2) — docs/plans/P5.9-plan.md/§5. Phần gán ngầm Real→Int là
  kiểm tra biên dịch (#3b trong kit), không phải trace runtime.
- **E05** gồm cả ca không gọi FB vài scan rồi gọi lại (#5c). Kết quả tay
  2026-12-14 đã lệch kỳ vọng VCS ở đúng ca này — xem mục 9,
  docs/open-questions.md/OQ-457.
- **E11** so offset DB **standard**; DB optimized chỉ truy cập symbolic
  (`sym:`), không assert offset (docs/plans/P5.9-plan.md/§6 tier B2).
  Trong TIA, thuộc tính *Optimized block access* của DB layout phải
  OFF — docs/test/verify-14/v1/README.md/§6.
- **E14** khai `requires: [OB35]`: dự án TIA thiếu OB35 thì kết quả là
  `NOT_RUN` kèm lý do, không tính FAIL
  (docs/plans/P5.9-plan.md/§6 tier B4).

## 3. Tạo / compile dự án TIA

Rig và pin version: docs/plcsim-setup.md (TIA Portal V21.0 bản gốc
21.0.0.0 + PLCSIM Advanced V8.0 Update 1, instance `VCS_2`,
192.168.0.1, firmware CPU V4.1). Đường dẫn trên máy rig: repo
`Z:\PLC\VCS`, project `Z:\PLC\VCS-projects`, test/kết quả
`Z:\PLC\VCS-tests`.

1. **Project `VCS_Conformance`** (CPU S7-1511-1 PN, FW V4.1) — một
   chương trình gộp duy nhất cho cả 14 thí nghiệm (plan duyệt A/A/A
   2026-12-15): nguồn sinh sẵn ở `experiments/merged/` bởi
   `scripts/gen-conformance-merged.ts`, hướng dẫn import trong
   `experiments/merged/README.md`. Không chạm project `VCS_S2_Hello`.
2. **Import nguồn gộp:** *External source files → Add new external
   file* theo thứ tự `Exp_IO.scl`, `FC_E01.scl`…`FC_E14.scl`,
   `Main.scl`, rồi *Generate blocks from source*. `Exp_IO` chung mang
   tag tiền tố phẳng `e01_a`… và field `sel` chọn thí nghiệm;
   harness tự ghi sel sau reset. Không sửa tay nguồn sinh. Chương
   trình gộp đã chạy trace từng sel=1..14 trên SoftPlc (T1,
   `apps/cli/src/conformance/merged.test.ts`): 14/14 khớp
   `expected.trace` gồm mã fault nhóm STOP; E11 chỉ khớp giá trị
   (offset layout đo riêng kit #11), E14 `cyclic=0` là kỳ vọng T1
   (SoftPlc không lập lịch cyclic OB) — chu kỳ OB35 thật đo live.
3. **OB35 cho E14:** `Cyclic35` sinh trong `FC_E14.scl` **đã là**
   Organization Block — **không** tạo OB35 thứ hai, không gọi
   `Cyclic35` như FC (OB không gọi được, lỗi compile). Chuột phải
   khối `Cyclic35` trong *Program blocks* → *Properties*: đặt
   Number = 35 nếu TIA cho sửa, chu kỳ cyclic 100 ms, phase offset
   0; chụp màn hình Properties trước khi compile. TIA không cho đổi
   số/không hiện mục chu kỳ thì dừng, chụp nguyên trạng. Thiếu cấu
   hình OB35 → E14 `NOT_RUN`, các thí nghiệm khác vẫn chạy.
4. **Compile toàn bộ project, phải sạch** trước khi download. Cảnh báo
   đã biết khi compile kit (tràn hằng #1, mất chính xác `**`) là kỳ
   vọng, không sửa — docs/test/verify-14/v1/README.md/§2. Lỗi compile
   khác: ghi nguyên văn mã lỗi + block, dừng và báo lại; không tự sửa
   nguồn SCL của kit/thí nghiệm cho qua compile (đó là thay đổi ngữ
   nghĩa thí nghiệm).
5. **Download xuống instance `VCS_2`**, chuyển CPU sang RUN. Trước đợt
   chạy nhóm STOP (mục 5), kiểm tag đầu vào của kit
   `in_zeroI`/`in_zeroD`/`in_idxHi`/`in_idxLo` trong watch table
   `W_VRF` (giá trị khởi tạo 0/0/5/−1) như
   docs/test/verify-14/v1/README.md/§2.
6. **Bridge Agent** phải đang chạy `--backend plcsim` trước khi chạy
   `--target plcsim` (P5.4 live PASS 2026-12-15, docs/plcsim-setup.md/§6).

## 4. Chạy harness

```text
vcs conformance run <dir> --experiments E01,E05,... --target fake|plcsim --instance <instance> [--compare builtin] [--out <dir>]
```

- `<dir>`: thư mục chứa `experiments/E01…E14/`.
- `--experiments`: danh sách thí nghiệm, vd `E01,E03,E05`. Chạy theo
  thứ tự an toàn ở mục 5 khi chạy live.
- `--target fake`: fake agent + SoftPlc (T1/CI). Report ghi rõ
  `target: fake (SoftPlc) — KHÔNG phải bằng chứng PLCSIM`.
- `--target plcsim --instance VCS_2`: PLCSIM thật qua Bridge Agent
  (P5.9b, live T3). Cùng một code path so sánh như fake — khác nhau chỉ
  ở target (docs/plans/P5.9-plan.md/§4).
- `--compare builtin`: chạy cùng kịch bản trên SoftPlc và so từng
  scan/tag với trace target.
- `--out <dir>`: thư mục nhận `conformance.json` (nguồn sự thật máy
  đọc) + `conformance.html` (bảng PASS/DIFF, diff từng scan/tag, gợi ý
  sửa docs/semantics.md). Golden YAML sinh từ trace chỉ ghi khi được
  yêu cầu tường minh và không bao giờ ghi đè golden
  `expectedFrom: plcsim` bằng kết quả fake
  (docs/plans/P5.9-plan.md/§3 mục 4, §4).

Quy trình mỗi thí nghiệm: reset instance → lockstep từng scan theo kịch
bản (áp input đúng scan đã khai) → ghi trace tag quan sát theo scan →
so sánh từng scan/tag. Số Real so bằng `Object.is` sau fround như
golden M1; `approx` chỉ khi kịch bản khai rõ
(docs/plans/P5.9-plan.md/§6 tier A4).

Mã thoát CLI: `0` PASS đủ, `1` có DIFF/ERROR, `2` lỗi tham số/môi
trường (docs/plans/P5.9-plan.md/§6 tier A5).

## 5. Thứ tự chạy và nhóm có thể STOP CPU

Chạy live theo đợt, an toàn trước, nhóm STOP cuối và **từng cái một**
(docs/plans/P5.9-plan.md/§6 tier B3; cùng nguyên tắc batch A/B/C của
docs/test/verify-14/v1/README.md/§3):

1. **Đợt an toàn:** E01, E03, E04, E05, E06, E07, E08, E10, E11.
2. **Đợt đổi chế độ / cần OB phụ:** E09 (STOP→RUN), E14 (cần OB35).
3. **Đợt có thể STOP CPU — cuối buổi, riêng từng cái:** E02, E12, E13.
   Mỗi thí nghiệm một lần chạy harness riêng; harness reset giữa các
   thí nghiệm. Nếu CPU STOP thì **đó chính là kết quả** — ghi lại trạng
   thái CPU kèm trace, chuyển CPU về RUN rồi mới chạy thí nghiệm tiếp
   theo. Không gộp ba thí nghiệm này vào một lần chạy live.

## 6. Đọc kết quả PASS / DIFF / NOT_RUN / ERROR

| Trạng thái | Nghĩa | Việc tiếp theo |
|---|---|---|
| `PASS` | Trace target khớp trace builtin/kỳ vọng từng scan/tag | Ghi ô matrix (chỉ khi `--target plcsim`); semantics/golden tương ứng đổi VERIFIED / `expectedFrom: plcsim` ở P5.9b |
| `DIFF` | Chạy được nhưng trace lệch; report liệt kê diff từng scan/tag (scan, tag, giá trị builtin, giá trị target) | Mục 7 — không tự sửa runtime |
| `NOT_RUN` | Không chạy, có lý do tường minh (vd E14 thiếu OB35, chưa có backend P5.4) | Bổ sung điều kiện rồi chạy lại; không tính FAIL, không suy diễn kết quả |
| `ERROR` | Lỗi môi trường/giao thức (mất kết nối agent, tag giao diện không khớp manifest, thí nghiệm không compile được trên SoftPlc) | Đọc lỗi có vị trí + hướng sửa trong report; sửa môi trường/manifest rồi chạy lại |

Ô chưa đo trong docs/compat-matrix.md giữ `chưa đo` (V21) hoặc
`planned — chưa đo (trial hết 22/12/2026)` (V19). Kết quả fake không
điền vào ô version thật.

## 7. Xử lý DIFF

- Harness **không tự sửa runtime/semantics** và không tự sửa kỳ vọng
  cho xanh (docs/specs/M5-plcsim-s7-simaticml-spec.md/§10.3,
  docs/plans/M5-plan.md/B7).
- Mỗi DIFF: ghi cả hai kết quả (builtin và target) trong
  `conformance.json/html`, kèm gợi ý sửa docs/semantics.md; golden
  sinh **riêng theo version** (`expectedFrom: plcsim` + nhãn version),
  không ghi đè golden chung (docs/plans/P5.9-plan.md/§5 ca DIFF mẫu).
- Đổi ngữ nghĩa SoftPlc theo DIFF là **SCR**: ghi
  docs/open-questions.md (loại SCR: điều khoản, vấn đề, bằng chứng,
  đề xuất, tác động), chủ sản phẩm quyết, cập nhật `AMENDMENTS.md`
  **trước** khi sửa code/golden. Tiền lệ đã có:
  docs/open-questions.md/OQ-455, docs/open-questions.md/OQ-456,
  docs/open-questions.md/OQ-457 (mục 8, mục 9).
- DIFF được chấp nhận không sửa thì ghi chú chấp nhận tường minh trong
  matrix/report — không để DIFF im lặng.

## 8. 13 mục ngoài §14 — chạy tay, không tính vào 28 ô

Các mục #15–#27 của kit (docs/verify-experiments-draft.md) giữ chạy
tay/watch table theo docs/test/verify-14/v1/README.md/§4–§6, **không**
nằm trong E01–E14 và không tính vào 28 ô conformance:

| # | Nội dung | Cách đo |
|---|---|---|
| 15 | `**` kết hợp phải/trái; unary `-`/`NOT` | Watch table + compile |
| 16 | Tập `X_TO_Y` / `BOOL_TO_*` đầy đủ | Kiểm tra biên dịch |
| 17 | Gán `#fb.IN` từ ngoài instance FB | Kiểm tra biên dịch |
| 18 | FC trả giá trị bằng gán tên FC | Watch table |
| 19 | Lưới scan đều vs thời gian thực | `ob1Count` sau 10 s |
| 20 | Đánh số DB 1..n theo tên sắp xếp | Xem cây project TIA |
| 21 | OV/ENO sau tràn số học / lỗi chuyển đổi | LAD / quan sát CPU |
| 22 | TONR ET có clamp ở PT không | Watch table |
| 23 | LAD `pos`/`neg`, RLO sau box std, EN-gating | Làm tay trong LAD |
| 24 | LAD instance DB cho LAD FB | Làm tay trong LAD |
| 25 | Comment `(* *)` lồng; time literal đơn vị lạ | Kiểm tra biên dịch |
| 26 | Thứ tự ưu tiên toán tử còn lại | Watch table |
| 27 | `seed` Orchestrator, trễ controller→plant, `tags.delta`, extension trùng, `restoreAll()` | Trong VCS, không cần PLCSIM |

Kết quả tay đã đo 2026-12-14 trong nhóm này: #15 lệch (`64.0`, TIA kết
hợp trái — docs/open-questions.md/OQ-455), #18 khớp (`42`), #21 đo một
phần (CPU vẫn RUN sau tràn #1, OV chưa quan sát), #22 lệch (ET TONR kẹp
ở PT — docs/open-questions.md/OQ-456), #26 khớp (`14`, `3`, `4`,
`TRUE`). Chi tiết nguyên văn: docs/test/verify-14/v1/README.md/§4.

## 9. Bằng chứng đã có và giới hạn

- **Đã đo tay trên PLCSIM V8 ngày 2026-12-14** (kit, watch table):
  #1 `-32768` khớp, #3 `2/4/−2` khớp, #4 `1.5/150` khớp, #5a/#5b khớp,
  **#5c lệch** (ET/Q timer cập nhật sống dù không gọi —
  docs/open-questions.md/OQ-457), #6 khớp, #7 khớp, #10 `TRUE` khớp,
  cùng các mục ngoài §14 ở mục 8. Nguồn:
  docs/test/verify-14/v1/README.md/§4.
- Bằng chứng tay trên **không** tự điền ô conformance: ô E01–E14 × V21
  chỉ đổi khi harness `--target plcsim` chạy live ở P5.9b và sinh
  `conformance.json`. Tới lúc đó mọi ô V21 là `chưa đo`, cột V19 là
  `planned — chưa đo (trial hết 22/12/2026)`
  (docs/compat-matrix.md).
- **Chưa đo:** toàn bộ 14 ô V21 bằng harness; lockstep thật
  (bước/giây — docs/plcsim-setup.md); mọi ô V19.
- PLCSIM là mô phỏng: kết quả conformance không thay thế SAT
  (docs/specs/M5-plcsim-s7-simaticml-spec.md/§12).

## 10. Kết quả live P5.9b 2026-12-16 (V21, VCS_2)

Harness `--target plcsim`, chương trình gộp `experiments/merged`,
project `VCS_Conformance`: **PASS 6, DIFF 7, ERROR 1** (chưa đạt
ngưỡng G5 ≥10/14).

- PASS: E01, E03, E04, E05, E08, E10.
- DIFF E06/E07: ET/Q timer theo thời gian thật, lệch bước mô phỏng.
- DIFF E09: R_TRIG q không lên trong trace.
- DIFF E14: OB35 cyclic đếm đúng nhịp 100 ms; scans theo vòng quét
  tự do nên lệch số tuyệt đối.
- DIFF E02/E12/E13: giá trị khớp toàn bộ; harness không nhận mã fault
  từ PLCSIM. CPU thật: E02 vẫn RUN, E12 STOP+error, E13 STOP+error.
- ERROR E11: ghi tag Word bị TypeMismatch -29 (bridge chưa hỗ trợ
  kiểu Word khi ghi).

Runbook buổi rig: docs/test/conformance-live-runbook.md.

### Đo lại 2026-12-16 chiều (kit v4): PASS 12/14

PASS: E01, E02, E03, E04, E05, E08, E09, E10, E11, E12, E13, E14.
DIFF: E06, E07 (ET timer theo thời gian thật, lệch ~10 ms so với
mô hình scan 10 ms; hai lần chạy lệch khác nhau 1 ms).
Đạt ngưỡng G5 ≥10/14 ô V21. CPU sau E12/E13 STOP đúng kỳ vọng.
