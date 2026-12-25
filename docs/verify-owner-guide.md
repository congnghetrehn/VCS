# Hướng dẫn kiểm chứng cho chủ sản phẩm

## Mục lục

- [Trạng thái](#trạng-thái)
- [M1 — Soft-PLC](#m1--soft-plc)
  - [1. Bench trên máy anh](#1-bench-trên-máy-anh)
  - [2. Rà `docs/semantics.md` §15–§16](#2-rà-docssemanticsmd-1516)
  - [3. VERIFY §14 với PLCSIM + mã thật](#3-verify-14-với-plcsim--mã-thật)
  - [4. Gate trên máy Windows thật](#4-gate-trên-máy-windows-thật)
  - [5. Quyết OQ-161 — layout IN_OUT của multi-instance lồng](#5-quyết-oq-161--layout-in_out-của-multi-instance-lồng)
  - [6. Phán §16.5 — giữ mã lỗi tách riêng hay gom về U001? — ✅ ĐÃ QUYẾT A 2026-11-27](#6-phán-165--giữ-mã-lỗi-tách-riêng-hay-gom-về-u001---đã-quyết-a-2026-11-27)
  - [7. Ký M1](#7-ký-m1)
  - [Quan sát (không phải lỗi)](#quan-sát-không-phải-lỗi)
- [P0.9 — Kiosk trên tablet thật + HTTPS cho LAN (D-007)](#p09--kiosk-trên-tablet-thật--https-cho-lan-d-007)
  - [1. Kiosk trên tablet thật](#1-kiosk-trên-tablet-thật)
  - [2. Quyết D-007 — HTTPS cho truy cập LAN — ✅ ĐÃ QUYẾT A 2026-11-27 (mkcert)](#2-quyết-d-007--https-cho-truy-cập-lan---đã-quyết-a-2026-11-27-mkcert)
- [Các mục verify sau này](#các-mục-verify-sau-này)
- [G4 — Nghiệm thu M4: kiểm tay UaExpert / Modbus master / SCADA thật + bench trên máy anh](#g4--nghiệm-thu-m4-kiểm-tay-uaexpert--modbus-master--scada-thật--bench-trên-máy-anh)
  - [1. UaExpert thật nối OPC UA server (tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 #2, #4)](#1-uaexpert-thật-nối-opc-ua-server-tiêu-chí-docsspecsm4-comms-and-hmi-specmd17-2-4)
  - [2. Modbus master thật (ModbusPoll / QModMaster) (tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 #5, §19.4)](#2-modbus-master-thật-modbuspoll--qmodmaster-tiêu-chí-docsspecsm4-comms-and-hmi-specmd17-5-194)
  - [3. SCADA thật trong mạng FAT/lab tách biệt (docs/OWNER-INBOX.md/X-005, C2)](#3-scada-thật-trong-mạng-fatlab-tách-biệt-docsowner-inboxmdx-005-c2)
  - [4. Đo bench trên máy anh (bench closedloop + OPC UA 2000 item)](#4-đo-bench-trên-máy-anh-bench-closedloop--opc-ua-2000-item)
  - [Probe layout — FB đa kiểu (D-010 A, OQ-400)](#probe-layout--fb-đa-kiểu-d-010-a-oq-400)
- [Perf-scroll 20k máy thật — ĐÃ ĐO 2026-12-17](#perf-scroll-20k-máy-thật--đã-đo-2026-12-17)

> File sống: AI ghi vào đây hướng dẫn chi tiết cho mọi việc chỉ chủ sản phẩm làm
> được (kiến thức điều khiển, máy thật, PLCSIM/TIA, quyết định). Mỗi mục tự đủ
> ngữ cảnh: làm gì, lệnh nào, kỳ vọng số nào, báo lại bằng cách nào.
> Cách báo lại: nhắn trong chat kèm ID mục (ví dụ "§16.5: chọn A") hoặc dán kết
> quả theo hướng dẫn trong mục. Mục nào khác với mặc định → SCR, sửa sau, không
> sửa lặng trong milestone đang ký.

## Trạng thái

| Milestone | Gói nghiệm thu | Ngày ký | Ghi chú |
| --------- | -------------- | ------- | ------- |
| M0 | `docs/acceptance/M0.md` | 2026-11-24 | 12/12 §15 ĐẠT; probe 3/3 PASS; Windows 439/439 |
| M1 | `docs/acceptance/M1.md` | 2026-11-25 | 9/9 §16 ĐẠT; probe 4/4 PASS; §16.5 đã quyết A 2026-11-27 (mục 6); docs/open-questions.md/OQ-161 đã đóng 2026-11-27 bằng bằng chứng TIA (mục 5); docs/OWNER-INBOX.md/D-009/D-010 đã quyết A 2026-11-27 (docs/OWNER-INBOX.md/D-009 đã merge PR #41 2026-11-27, docs/OWNER-INBOX.md/D-010 probe FB_Probe ĐÃ VỀ 2026-11-30 — quy tắc đã chốt, xem mục Probe layout) |

---

## M1 — Soft-PLC

### 1. Bench trên máy anh

**Mục đích:** số scan/s trên máy anh mới là bằng chứng docs/specs/M1-soft-plc-spec.md/§16.6 (docs/specs/M1-soft-plc-spec.md/§12.4 ≥ 1000
scan/s với 200 FB_Motor). Số trên VM (1664 ở G1, 1738 ở P1.7) chỉ là tham chiếu —
VM chia sẻ CPU nên số dao động vài % giữa các lần chạy.

**Làm:**

Máy đã có repo (nhánh `develop`):

```text
cd <thư mục repo VCS trên máy anh>
git checkout develop
git pull
pnpm install --frozen-lockfile
pnpm bench
```

Máy mới (thư mục trống, chưa clone — `git checkout` sẽ báo `fatal: not a git
repository`): kiểm tra công cụ trước (`node --version`, `pnpm --version`,
`git --version`; Node cần ≥ 20). Chưa có Node thì cài Node 22 LTS
(nodejs.org, bản Windows Installer, để mặc định + tick "Add to PATH") rồi đóng
mở lại PowerShell. Có Node mà thiếu pnpm thì `npm install -g pnpm@10.15.0`
(trên Windows dùng npm, không dùng `corepack enable` — corepack hay không có
trên PATH). Rồi clone vào chính thư mục trống đang đứng:

```text
git clone https://github.com/congnghetrehn/VCS.git .
git checkout develop
pnpm install --frozen-lockfile
pnpm bench
```

Lưu ý: đặt repo ở đường dẫn ngắn, KHÔNG có dấu cách, ngoài thư mục OneDrive
đồng bộ (vd `C:\Coding\VCS`) — OneDrive có thể khóa file lúc `pnpm install`/
chạy bench, và đường dẫn có dấu cách từng làm rớt test (docs/open-questions.md/OQ-074). Nếu gặp lỗi
lạ về file bị khóa thì tạm dừng đồng bộ OneDrive trong lúc chạy, hoặc chuyển
repo ra ngoài OneDrive.

Chạy lúc máy rảnh (không chạy thêm gì nặng). Lệnh `pnpm bench` trên `develop`
chạy cả 5 bench qua `bench/run-all-benches.mjs` (TagDB, orchestrator, softplc
qua tsx + plant, closedloop qua bundle esbuild); con số quyết định là
**softplc scan/s**. (Chuỗi 3 bench cũ chỉ còn ở các nhánh/commit trước P2.4 —
nếu `pnpm bench` in ra chuỗi `tsx bench/tagdb… && …` thì anh đang ở commit cũ,
kiểm tra nhánh bằng `git branch --show-current` + `git rev-parse --short HEAD`.)

**Kỳ vọng:**

| Bench | Ngưỡng | VM đo được |
| ----- | ------- | ---------- |
| softplc (200 FB_Motor) | ≥ 1000 scan/s | 1664 (G1), 1738 (P1.7) |
| softplc heap | < 1 MB / 2000 scan | +0.22 MB |
| TagDB set/get | ≥ 10M ops/s | ~50M ops/s |
| orchestrator | ≥ 100 000 steps/s | ~455 000 steps/s |
| plant (docs/specs/M2-plant-and-io-import-spec.md/§12) | ≥ 1500 steps/s | 2572 (gate P2.4) |
| closed-loop (docs/specs/M2-plant-and-io-import-spec.md/§12) | ≥ 1000 steps/s | 1351 (gate P2.4) |

**Kết quả trên máy anh — 2026-11-27, `F:\Coding\vcs`: nhánh `main` — 3 bench M1 PASS — softplc 4 181 scan/s,
heap ±0.25 MB/2000 scan; TagDB set/get 97 417 036 ops/s, flush 0.1 µs / 0.027 ms,
heap −0.07 MB; orchestrator 1 121 699 steps/s. Máy anh nhanh hơn hẳn VM
(softplc gấp ~2.4× số VM). Nhánh `develop`: `pnpm bench` FAIL ở bước build
bundle (`bundle plant FAIL (exit null)`) — đang chẩn đoán. Đã loại trừ:
OneDrive (repo mới ở `F:\Coding\vcs` vẫn lỗi); `node_modules\@esbuild` vắng
mặt là BÌNH THƯỜNG với pnpm (gói platform nằm ở
`node_modules\.pnpm\@esbuild+win32-x64@0.28.2`) — không phải nguyên nhân.
Chẩn đoán 2026-11-27 14:21: gói platform `@esbuild+win32-x64@0.28.2` CÓ;
`esbuild.cmd --version` → 0.28.2; `node …\bin\esbuild --version` → 0.28.2;
`cmd /c echo hi` → hi — esbuild chạy tốt khi gọi trực tiếp, chỉ FAIL im lặng
khi script Node spawn nó với tham số bundle.
NGUYÊN NHÂN ĐÃ RÕ (2026-11-27 14:23): Node `spawnSync` file `.cmd` lỗi
`EINVAL` (repro tối thiểu ra `status=null signal=null error=Error: spawnSync
…esbuild.cmd EINVAL`); esbuild chạy tay OK (bundle plant 923.9kb/416ms),
`esbuild.exe` nguyên vẹn 11 694 592 byte. Cách sửa: script gọi thẳng `node` +
entry JS (`node_modules/esbuild/bin/esbuild`,
`node_modules/tsx/dist/cli.mjs`) thay vì spawn file `.cmd` — đã sửa trên
nhánh `m2/bench-windows-spawn`, PR #42 MERGED vào develop 2026-11-27 14:55 +07
(merge commit 5a9cc99, CI #347 xanh 2m24s, test 2915/2915) — anh
`git checkout develop`, `git pull`, rồi chạy lại `pnpm bench`.
Node trên máy anh: v26.13.0.
**Kết quả chạy lại — 2026-11-27 15:08 +07, `develop` sau PR #42: 5/5 PASS** —
build bundle xong (plant + closedloop); TagDB 100 303 468 ops/s; orchestrator
1 034 340 bước/s; softplc 3 833 scan/s (±0.23 MB); plant 5 957 bước/s
(≥ 1 500); closedloop 3 340 bước/s (≥ 1 000; tách plant 0.048 ms / PLC
0.234 ms / còn lại 0.017 ms, tổng 0.299 ms/bước). Máy anh nhanh hơn VM
~2–2.5× ở mọi bench. **Mục docs/verify-owner-guide.md/§1 ĐÃ XONG.**

**Báo lại:** con số softplc scan/s anh đo được. Nếu dưới 1000 → tier C: dừng
lại bàn, không hạ ngưỡng, không sửa kỳ vọng để cho qua.

### 2. Rà `docs/semantics.md` §15–§16

**Mục đích:** AI không tự biết hành vi PLC thật; chỉ anh mới phán được các mặc
định UNVERIFIED có đúng với TIA/PLCSIM và kinh nghiệm hiện trường không.

**Đọc:** `docs/semantics.md`, docs/semantics.md/§15 từ dòng 603 (interpreter + SoftPlc) và docs/semantics.md/§16 từ
dòng 707 (11 std block). Phần VERIFIED đã có test ghim — anh chỉ cần rà phần
**UNVERIFIED**:

**docs/semantics.md/§15 — Interpreter + SoftPlc:**

- Lưới scan đều (docs/open-questions.md/OQ-130): scan thứ k chạy tại `lastScanTime + k*period`; với
  stepMs = period = 10 thì scan tại 10, 20, 30… — **không có scan tại 0**.
  PLC thật có scan tại t=0 không?
- Số DB gán 1..n theo `id` đã sort ở `load()` (docs/open-questions.md/OQ-136).
- OV/ENO không quan sát được từ SCL (docs/open-questions.md/OQ-135): tràn `Int` chỉ đặt cờ `ov` nội
  bộ, không fault, không lộ ra IR. Nếu PLCSIM cho thấy ENO ảnh hưởng luồng thì
  cần SCR thêm ENO vào IR.
- Intrinsics ở biên: `NORM_X`/`SCALE_X` với x ngoài [0..1] **không kẹp**;
  tập `X_TO_Y`/`BOOL_TO_*` chỉ nhận Int/DInt/Byte/Word/DWord.

**docs/semantics.md/§16 — System block IEC:**

- TONR ET **không kẹp PT**: công thức §9.3 `ET = _accum + (now − _start)` —
  test P-docs/SPIKES.md/S6 ghim ET=1200 khi IN rớt sau khi đã vượt PT=1000. TIA có kẹp ET ở PT
  không?
- TP giữ IN=true sau khi hết xung: không kích lại, ET giữ = PT tới khi IN xuống
  (docs/open-questions.md/OQ-165). TIA có reset ET về 0 ngay khi hết xung không?
- Timer nằm trong nhánh IF, không được gọi vài scan rồi gọi lại: ET "nhảy" theo
  thời gian đã trôi (timestamp), Q có thể lật ngay (docs/open-questions.md/OQ-169, bảng D). TIA có đóng
  băng cả đồng hồ không?
- TOF: IN lên giữa chừng hủy đếm (retrigger), ET về 0, Q=true.
- Counter: kẹp CV ở 32767/−32768 (không wrap, không fault); thứ tự ưu tiên
  R > LD > đếm; CU+CD cùng cạnh lên → tăng rồi giảm = giữ nguyên.
- R_TRIG scan đầu: `_m` khởi tạo false sau load (CLK=true → Q=true ở scan đầu);
  sau STOP→RUN giữ `_m` cũ (CLK=true → Q=false) (docs/open-questions.md/OQ-164).
- Counter chỉ có biến thể Int — spec §9.4 nói "biến thể DInt theo tham số kiểu"
  nhưng EBNF không có cú pháp chọn (docs/open-questions.md/OQ-168); mã thật dùng counter DInt sẽ bị
  từ chối ồn ào (T004).

**Thêm theo REVIEW-CHECKLISTS §3.1:**

- Tự chọn 3 kịch bản timer/counter, tính tay đầu ra từng scan, so với golden.
- Xem logic demo có "giống thực tế" không (seal-in, timeout feedback, latch
  fault + reset). Chỉnh nếu khác tập quán dự án.

**Báo lại:** mục nào anh **biết chắc** khác (kèm hành vi thật), mục nào anh đồng
ý. Mục nào khác → SCR, sửa sau khi ký, không sửa lặng trong M1.

### 3. VERIFY §14 với PLCSIM + mã thật

**Mục đích:** đối chiếu 27 hành vi mặc định với PLC thật. Đây là việc lớn nhất
còn lại của M1 — **không chặn ký**: M1.md đã ghi các mục này là UNVERIFIED chứ
không phải CHƯA ĐẠT, nên anh có thể làm sau khi ký, trước M2.

**Danh sách:** `docs/verify-experiments-draft.md` — 14 mục docs/specs/M1-soft-plc-spec.md/§14 + 13 mục ngoài
docs/specs/M1-soft-plc-spec.md/§14 (mục 15–27 trong file draft) (tổng 27). Mỗi mục có sẵn cột "Hành vi hiện tại (mặc định)" và golden
nào ghim nó, để biết file nào sẽ đổi nếu kết quả thật khác.

**Cách làm cho mỗi mục:**

1. Dựng project TIA nhỏ (S7-1500, PLCSIM Advanced), một OB/FB ngắn cho mục đó.
2. Quan sát bằng Watch table của TIA (không cần SCADA).
3. So với cột "Hành vi hiện tại (mặc định)" trong file.
4. Mục nào khác → SCR vào `docs/open-questions.md` → AMENDMENTS → sửa
   code/golden → gate lại → đổi `expectedFrom` của golden tương ứng thành
   `plcsim`. Mục nào khớp → đổi nhãn trong `docs/semantics.md` thành VERIFIED.

**14 mục docs/specs/M1-soft-plc-spec.md/§14 (theo thứ tự spec):**

| # | Thí nghiệm | Hành vi hiện tại |
| - | ---------- | ---------------- |
| 1 | INT: `32767 + 1` → kết quả? ENO? | Wrap về −32768, chỉ đặt `frame.ov` (không fault) |
| 2 | DINT/INT chia 0 → kết quả, CPU có STOP không | Kết quả 0 + `DIV_ZERO`, tiếp tục chạy |
| 3 | `REAL_TO_INT(2.5)`, `(3.5)`, `(−2.5)`; gán ngầm `Int := Real` có lỗi biên dịch không | Round-half-even (2, 4, −2); gán ngầm → T010 (strict) |
| 4 | `NORM_X`/`SCALE_X` với VALUE ngoài khoảng (có kẹp không) | Không kẹp (khác `LIMIT`); `SCALE_X` ra nguyên làm tròn như `ROUND` |
| 5 | TON: PT=T#0s; IN dao động; timer **không được gọi** vài scan rồi gọi lại (Q có "nhảy" không) | PT=0 → Q=IN ngay, ET=0; không gọi → đóng băng theo timestamp, gọi lại ET nhảy |
| 6 | TP: IN giữ true sau khi hết xung (có kích lại không) | Không kích lại; ET giữ PT tới khi IN xuống |
| 7 | TOF: IN true→false→true trong lúc đếm | Rising giữa chừng hủy đếm (ET về 0, Q=true) |
| 8 | CTU/CTD/CTUD: biên max/min, thứ tự ưu tiên R/LD, CU và CD cùng cạnh | Kẹp CV 32767/−32768; R thắng LD và thắng đếm cùng scan; CU+CD cùng cạnh → không đổi |
| 9 | `R_TRIG` ở scan đầu sau STOP→RUN khi CLK đã true (Q?) | `_m` khởi tạo false → Q=true ở scan đầu; sau STOP→RUN giữ `_m` (CLK=true → Q=false) |
| 10 | Đọc lại `%Q` trong cùng scan sau khi ghi (PIQ) | Trả giá trị vừa ghi (ghi PIQ, đọc lại thấy ngay) |
| 11 | Layout DB standard: struct có Bool xen kẽ Byte/Word/LReal (so offset thực tế) | LReal căn chẵn (không căn 8, docs/open-questions.md/OQ-084); Array of Bool gói bit, bắt đầu/kết thúc chẵn (docs/open-questions.md/OQ-083) |
| 12 | Độ sâu gọi tối đa, nhiều biến TEMP không khởi tạo (giá trị rác hay 0) | `maxCallDepth` mặc định 24 → `CALL_DEPTH`; TEMP về mặc định kiểu (0/false) + cảnh báo W001 khi đọc trước ghi |
| 13 | Array index ngoài khoảng (đọc/ghi): hành vi CPU | Đọc → giá trị mặc định kiểu + `ARRAY_RANGE`; ghi → bỏ qua + `ARRAY_RANGE` |
| 14 | Cyclic OB (OB35) khi chu kỳ không chia hết scan OB1 | Chạy khi `floor((t−phase)/period)` tăng, tối đa 1 lần/scan; trễ → `CYCLE_OVERRUN` (đếm số kỳ trễ) |

**13 mục ngoài docs/specs/M1-soft-plc-spec.md/§14** (mục 15–27 trong file draft): `**` kết hợp phải (`2 ** 3 ** 2`
= 512); tập `X_TO_Y`/`BOOL_TO_*` đầy đủ; `#fb.IN := ...` (gán vào input của
instance FB từ ngoài — hiện cho phép, docs/open-questions.md/OQ-129); FC trả giá trị bằng cách gán tên
FC (docs/open-questions.md/OQ-112); lưới scan đều vs thời gian thực (docs/open-questions.md/OQ-130); đánh số DB 1..n (docs/open-questions.md/OQ-136);
OV/ENO; TONR ET có clamp ở PT không (mục 22 — hiện KHÔNG clamp); LAD `pos`/`neg`,
RLO sau box std, EN-gating; LAD instance DB; comment `(* *)` lồng; thứ tự ưu
tiên toán tử còn lại; các mục M0 (seed, trễ 1 bước, thứ tự delta…).

**Mã thật (docs/OWNER-INBOX.md/X-002/S1):** export ≥ 10 block SCL/LAD từ TIA, ẩn danh tên tag/block
rồi đưa file cho AI; AI chạy đối chiếu và báo lệch dưới dạng SCR. P1.2–P1.7 đều
đã làm theo spec strict khi chưa có mã thật; docs/SPIKES.md/S1/PLCSIM sau này chỉ nới lỏng qua
SCR, không âm thầm đổi kỳ vọng.

**Báo lại:** kết quả từng mục (khớp / khác + hành vi thật), hoặc gửi file mã thật
để AI đối chiếu.

### 4. Gate trên máy Windows thật

**Mục đích:** CI windows-latest xanh không thay thế máy thật (M0 đã chứng minh:
máy anh bắt được lỗi path có dấu cách mà CI không bắt — docs/open-questions.md/OQ-074).

**Làm** (repo, nhánh `develop`, sau `pnpm install --frozen-lockfile`):

```text
pnpm lint        # kỳ vọng: 0 lỗi
pnpm typecheck   # kỳ vọng: sạch
pnpm test        # kỳ vọng: toàn bộ xanh (develop 2026-11-27: 2910/2910; sau PR D-009: 2915/2915)
pnpm test:e2e    # kỳ vọng: 14/14
pnpm bench       # như mục 1
```

Tiền lệ M0: máy anh chạy 439/439 sau fix docs/open-questions.md/OQ-074 (docs/OWNER-INBOX.md/T-001 ✅ ĐÃ XONG 2026-11-24). Nếu test Windows đỏ, chụp log gửi AI — đừng sửa test để cho xanh.

**✅ ĐÃ ĐÓNG 2026-12-17 — gate trọn trên máy Windows thật của anh PASS.** Máy dự án không internet, máy có internet không cài được pnpm (IT policy) nên chạy bằng kit offline (node.exe portable + bản copy repo, Edge có sẵn, giải nén ở `C:\vcs-windows-gate-kit-v4`): lint PASS, typecheck PASS, typecheck-web PASS, build-web PASS; unit 5036 PASS ở vòng chính + 143 PASS khi chạy lại đúng phần fail (75 tags/heap + 68 spawn CLI — fail vòng đầu do kit thiếu shim `pnpm`/`.bin/tsx` và `--expose-gc` không tới worker, không phải lỗi sản phẩm); e2e Edge 35 PASS + `plant-closedloop` A–D 4/4 PASS khi chạy lại (1 skipped). Ghi nhận trung thực: một lần chạy lại thừa bản cũ thấy e2e p38 đỏ 1 lần (34 PASS, 2 FAIL gồm lỗi pnpm đã vá) — quan sát flake, chưa tái hiện ở vòng chốt.

### 5. Quyết OQ-161 — layout IN_OUT của multi-instance lồng

**✅ ĐÃ ĐÓNG 2026-11-27 — bằng chứng TIA của anh (CPU 1511-1 PN).** Kiểm tra 1 (layout) đã đủ để kết luận — **IN_OUT lồng = kích thước tự nhiên**, không phải slot 4 byte: `DB_Motor.sub.io: Int` @30.0 (2 byte), `s` @32.0. Code hiện tại (`fbInterfaceStruct`) đã đúng, không đổi code; test bảng P giữ 38 byte. Kiểm tra 2 (PLCSIM, hành vi) **không còn cần cho docs/open-questions.md/OQ-161** — IN_OUT truyền bằng tham chiếu đã là ngữ nghĩa của TIA và của interpreter nhà mình (semantics §15, docs/open-questions.md/OQ-148).

**Phát hiện thêm từ cùng bằng chứng — cả hai đã quyết A 2026-11-27 (xem `docs/OWNER-INBOX.md`):**
- docs/open-questions.md/OQ-125 bị bác bỏ: IN_OUT top-level cũng kích thước tự nhiên (`DB_Sub.io: Int` @4.0, 2 byte, `s` @6.0) — nhà mình đang slot DInt 4 byte, ẩn, đọc → T005 (DB_Sub 10 byte vs TIA 7 byte). → SCR docs/open-questions.md/OQ-399, **docs/OWNER-INBOX.md/D-009 = A: sửa ngay phase nhỏ** — đã xong (đã merge PR #41 2026-11-27; DB_Sub 8 byte — lệch 1 byte đuôi so với TIA 7 thuộc docs/open-questions.md/OQ-400).
- Lệch layout rộng hơn: Bool interface (nhà mình gói bit, TIA mỗi Bool 1 byte + căn chẵn — qRun @2.0 không phải @0.1); TON 18 vs 16 byte; CTU 10 vs 6 byte (TIA có CD/LD/QD, nhà mình không có); DB_Motor 33 vs 38 byte. → SCR docs/open-questions.md/OQ-400, **docs/OWNER-INBOX.md/D-010 = A: probe thêm FB_Probe trước khi viết lại layout** — probe ĐÃ VỀ 2026-11-30, quy tắc đã chốt (section-based thắng; xem mục "Probe layout — FB đa kiểu" ở cuối file). **Đính chính 2026-11-30:** chữ "TIA mỗi Bool 1 byte" ở bullet này là SAI — trong một section Bool vẫn gói bit (b1/b2 @32.0/32.1), khoảng lệch qRun @2.0 là do ranh giới section (IN hết 17 → OUT bắt đầu 18).

**Bảng đối chiếu TIA vs nhà mình (DB_Motor):** iStart @0.0 / qRun @2.0 / tOn @4.0 (TON_TIME 16 byte) / cCount @20.0 (CTU_INT 6 byte) / sub @26.0 (a @26.0, q @28.0, io @30.0, s @32.0) — tổng 33 byte. Nhà mình: iStart+qRun byte 0 / tOn @2 (18 byte) / cCount @20 (10 byte) / sub @30 (8 byte) — tổng 38 byte.

### 6. Phán §16.5 — giữ mã lỗi tách riêng hay gom về U001? — ✅ ĐÃ QUYẾT A 2026-11-27

**Hiện trạng đã kiểm chứng bằng probe** (đều lỗi ồn ào, có vị trí, exit 2 —
không cấu trúc nào chạy sai im lặng; xem `docs/acceptance/M1.md` §16.5):

| Cấu trúc | Kết quả |
| -------- | ------- |
| `String`/`WString` | SCL-U001 tại 3:7 |
| `POINTER`/`ANY` | SCL-T001 "kiểu chưa biết" tại 3:7 |
| Mảng nhiều chiều | SCL-P002 tại 3:17 + 3:31 |
| `GOTO` | SCL-P002 tại 3:8 |

Chữ spec docs/specs/M1-soft-plc-spec.md/§16.5 viết "`SCL-U001`" cho mọi lệnh/từ khóa chưa hỗ trợ, nhưng quyết
định mặc định docs/specs/M1-soft-plc-spec.md/§17 chỉ quy định String → U001; các tên kiểu không có trong
EBNF §4.2 (`POINTER`, `ANY`) đi qua nhánh named-type rồi bị T001 tại đúng token
kiểu; cấu trúc ngoài ngữ pháp (mảng nhiều chiều, `GOTO`) bị P002 tại đúng vị trí.

- **A: giữ nguyên** — đã chọn. Chỉ ghi anh chấp nhận phạm vi mã này, không sửa code.

**✅ ĐÃ QUYẾT 2026-11-27: chọn A.** Đã làm xong: M1 spec §16.5 câu 5 viết lại thành "báo lỗi ồn ào kèm vị trí — mã `SCL-U001` cho cấu trúc biết tên nhưng chưa hỗ trợ, `SCL-T001` cho kiểu chưa biết, `SCL-P002` cho cú pháp ngoài EBNF"; ghi AMENDMENTS **D9** (SCR chỉ đổi tài liệu). Không đổi parser, không đổi test/golden. Lựa chọn B (gom về U001) đã bị loại — xem phân tích ở `docs/OWNER-INBOX.md/D-006`.

### 7. Ký M1

Sau khi anh duyệt xong `docs/acceptance/M1.md` (9/9 tiêu chí §16 ĐẠT, 0 CHƯA ĐẠT)
và làm xong các mục anh chọn ở trên, anh chỉ cần nhắn "ký M1" như lần M0. AI sẽ
ghi chữ ký vào docs/STATE.md/§8 (ngày ký, người ký, ghi chú), mở PR → develop,
chờ CI xanh rồi merge, sau đó đẩy main theo docs/OWNER-INBOX.md/D-001 (PR develop → main, CI xanh,
merge). Anh không cần tự sửa file.

**Đã ký 2026-11-25.** §16.5 đã quyết A 2026-11-27 (mục 6); docs/open-questions.md/OQ-161 đã đóng 2026-11-27 bằng bằng chứng TIA (mục 5); docs/OWNER-INBOX.md/D-009/D-010 đã quyết A 2026-11-27 (sau ký — docs/OWNER-INBOX.md/D-009 là phase sửa riêng theo SCR docs/open-questions.md/OQ-399, không đổi chữ ký M1; `docs/acceptance/M1.md` không chạm).

### Quan sát (không phải lỗi)

- Bảng Watch: cột Ghi/Force hơi chật ở viewport 1280px, chữ dính nhau
  ("GhiForce"/"Bỏ forceXóa"), giá trị vẫn đọc được. Đã ghi vào báo cáo probe M1
  (`~/workspace/vcs-probe-results-m1/PROBE-REPORT.md`). Chưa sửa — sẽ sửa khi chạm
  lại bảng Watch (M2), trừ khi anh muốn sửa ngay.

---

## P0.9 — Kiosk trên tablet thật + HTTPS cho LAN (D-007)

PWA đã xong và xanh ở CI (E7.1–E7.5 + E7.6 opt-in), nhưng có 2 việc chỉ kiểm
được trên thiết bị thật của anh — AI không làm hộ được bằng desktop Chromium.

### 1. Kiosk trên tablet thật

**Mục đích:** kiểm chế độ kiosk (`?kiosk=1`) chạy đúng trên tablet ở hiện
trường: cảm ứng, Fullscreen, Wake Lock (màn hình không tắt), chặn
pull-to-refresh/zoom.

**Làm gì:**
1. Trên máy server, chạy như bình thường: `pnpm vcs serve examples/hello-tags`
   (hoặc demo motor-interlock), mở trên tablet cùng mạng LAN… **nhưng** lưu ý:
   PWA qua HTTP trên LAN **không** đăng ký được service worker (mục 2 dưới)
   — để kiểm kiosk đầy đủ (offline + cài đặt), mở trên chính máy server
   (`http://127.0.0.1:4170/?kiosk=1`) hoặc dùng HTTPS mkcert theo mục 2 (phần server đã triển khai 2026-12-16).
2. Mở `http://127.0.0.1:4170/?kiosk=1` trên tablet (hoặc trình duyệt máy anh
   giả lập): header (chọn ngôn ngữ, đổi theme, tab Tags/PLC) phải **ẩn**;
   chỉ còn thanh kiosk với nút Fullscreen/Thoát.
3. Bấm Fullscreen → app chiếm toàn màn hình; bấm Thoát → về giao diện thường
   (URL mất `?kiosk=1`, reload lại không tự vào kiosk nữa).
4. Để tablet ở trang kiosk 5 phút, không chạm: màn hình **không** tự tắt
   (Wake Lock). Tắt tab → mở lại: Wake Lock xin lại khi tab hiện.
5. Kéo từ trên xuống (pull-to-refresh) và pinch-zoom: trang **không** reload/
   zoom trong kiosk; ngoài kiosk vẫn zoom bình thường.

**Kỳ vọng:** 5 điểm trên đều đạt. Nếu Wake Lock không giữ (màn hình vẫn tắt):
báo lại model tablet + trình duyệt — có thể trình duyệt đó không hỗ trợ
Wake Lock, khi đó ghi UNVERIFIED cho thiết bị đó (không sửa code để "cho
qua"). Nếu Fullscreen không vào được: kiểm xem trình duyệt có chặn
Fullscreen khi không có tương tác người dùng không (P0.9 chỉ gọi Fullscreen
từ nút bấm nên phải vào được).

**Báo lại:** "Kiosk tablet: đạt / lỗi ở bước X (máy + trình duyệt)".

### 2. Quyết D-007 — HTTPS cho truy cập LAN — ✅ ĐÃ QUYẾT A 2026-11-27 (mkcert)

**Mục đích:** chọn cách đưa PWA lên LAN để tablet ở hiện trường dùng được
offline + cài đặt (service worker chỉ chạy trên HTTPS/localhost).

**✅ ĐÃ QUYẾT 2026-11-27: chọn A (mkcert).** ADR-0009 đã cập nhật trạng thái đã quyết. Lựa chọn B (reverse proxy) giữ làm phương án dự phòng — nếu triển khai mkcert xong mà tablet vẫn không đăng ký được SW dù đã cài CA thì xem lại B.

**Phần server đã triển khai (2026-12-16):** đặt cả `VCS_TLS_CERT` +
`VCS_TLS_KEY` → server chạy HTTPS; thiếu một trong hai hoặc file không đọc
được → dừng khởi động nêu rõ lỗi; không đặt → HTTP + bind `127.0.0.1` như cũ.

**Việc còn lại trên máy thật (khi dùng tablet qua LAN):**
1. Cài mkcert trên máy chủ, chạy `mkcert -install` 1 lần.
2. `mkcert <IP-LAN-của-máy-chủ>` tạo cert (ra 2 file `.pem`: cert + `-key.pem`).
3. Đặt env `VCS_TLS_CERT=<đường dẫn cert>` và `VCS_TLS_KEY=<đường dẫn key>`,
   chạy `vcs serve <project> --host 0.0.0.0`; log phải in URL `https://...`.
4. Cài CA root mkcert lên từng tablet 1 lần (file rootCA.pem trong thư mục
   `mkcert -CAROOT`), rồi mở `https://<IP-LAN>:4170/?kiosk=1` trên tablet:
   không cảnh báo chứng chỉ, PWA cài được, service worker đăng ký được.
5. Gia hạn cert theo chu kỳ mkcert (tạo lại ở bước 2 khi hết hạn/đổi IP).
WS đã tự chọn `wss:` khi `https:` nên không sửa code web.

---

## Các mục verify sau này

**Buổi rig gộp (2026-12-18):** K1–K3 ĐÃ CHẠY trên rig thật theo
`docs/plans/rig-session-open-items-plan.md` — #21 OV đóng (tràn Int
wrap −32768, CPU vẫn RUN, ENO của ADD Int không phản ánh tràn);
OQ-430/452/454/457 đóng; số đo chi tiết ở docs/STATE.md/§41. K4 bench
project thật + K5 tablet/mkcert P0.9 **CHƯA CHẠY — hoãn sang tuần
sau** (anh Tiến 2026-12-18 17:04); hướng dẫn hai khối đó giữ nguyên
trong plan/kit để chạy tiếp.

Mỗi khi có việc mới chỉ chủ sản phẩm làm được (M2: I/O list thật, C&E thật;
M4: SCADA/Modbus thật; M5: PLCSIM/S7/SimaticML…), AI sẽ viết hướng dẫn chi tiết
vào file này theo cùng mẫu: mục đích → làm gì (lệnh/file) → kỳ vọng số → báo
lại bằng cách nào. Mục đã xong chuyển xuống cuối file, không xóa.

## G4 — Nghiệm thu M4: kiểm tay UaExpert / Modbus master / SCADA thật + bench trên máy anh

Các mục dưới đây là phần duy nhất của nghiệm thu M4 mà AI không làm được trên VM — chúng cần phần mềm SCADA/client thật và máy Windows của anh. Gói nghiệm thu `docs/acceptance/M4.md` ghi 2 tiêu chí CHƯA ĐẠT (#2 UaExpert, #9 màn hình crusher-sequence) chính vì các mục này; anh làm xong thì báo lại để AI cập nhật verdict + ký M4 ở `docs/STATE.md/§8`.

### 1. UaExpert thật nối OPC UA server (tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 #2, #4)

**Mục đích:** chứng minh một client OPC UA công khai (không phải thư viện node-opcua của chính mình) nối được server, duyệt cây, đọc/ghi tag `free` và tag `M/DB`, subscription cập nhật khi mô phỏng chạy; ghi vào tag plant-owned bị từ chối đúng `BadNotWritable`; bảo mật `Basic256Sha256` + `SignAndEncrypt` + username chỉ nối được sau khi Trust chứng chỉ.

**Làm:**

1. Trên máy Windows, `git checkout develop`, `git pull` (repo ở `F:\Coding\vcs`).
2. Chép cấu hình ví dụ vào dự án rồi chạy server (theo `examples/scada/uaexpert/README.md` + `docs/scada-integration.md/§2` — trong đó có sẵn các bước + lỗi thường gặp):

```text
cp examples/scada/uaexpert/comms.yaml examples/motor-interlock/comms/comms.yaml
pnpm vcs serve examples/motor-interlock
```

Server web chạy ở `http://127.0.0.1:4170`; gateway OPC UA tự khởi động cùng server, ở `opc.tcp://127.0.0.1:4840`, scheme `s7-1500`, `namespaceIndex` 3, 8 tag ví dụ (`START_PB`, `STOP_OK`, `PERM`, `RESET_PB`, `OVL_OK`, `RUN_FB`, `RUN_CMD`, `FAULT_LAMP`). Lưu ý: cấu hình ví dụ để bảo mật `None` + anonymous (chỉ dùng trên mạng FAT tách biệt) — phần kiểm bảo mật ở bước 4 cần đổi cấu hình như dưới.
3. Mở UaExpert, thêm server `opc.tcp://127.0.0.1:4840` (chế độ None/anonymous theo cấu hình ví dụ). Duyệt cây `Objects/VCS/Simulation`: kiểm node id đúng dạng `ns=3;s="START_PB"`; tag M/DB (nếu dự án có) có dạng `ns=3;s="DB"."Member"`.
4. Đọc tag `free` (`START_PB`): ghi `true` → trên web VCS (tab Tags hoặc Communications) thấy giá trị đổi ở bước kế; ghi vào tag plant-owned (`RUN_FB`) → phải bị từ chối `BadNotWritable`.
5. Đăng ký subscription/monitored item cho `RUN_FB`, chạy mô phỏng 1× (nút Run trên web), Start motor → giá trị `RUN_FB` cập nhật theo mô phỏng (không cần refresh tay).
6. Kiểm bảo mật (đổi cấu hình rồi chạy lại server): sửa phần `security` trong `examples/motor-interlock/comms/comms.yaml` theo `docs/scada-integration.md/§2` — `policies: [Basic256Sha256]`, `modes: [SignAndEncrypt]`, `allowAnonymous: false`, `users: [{name: scada, passwordEnv: VCS_OPC_PWD}]`, đặt biến môi trường `VCS_OPC_PWD` rồi chạy lại server. Nối khi chưa Trust chứng chỉ → phải bị từ chối (`BadSecurityChecksFailed` hoặc tương đương); Trust chứng chỉ trong UaExpert (hoặc mở trang Communications của VCS → tab Security → Trust) rồi nối lại với `Basic256Sha256` + `SignAndEncrypt` + username `scada` → nối được; sai mật khẩu → bị từ chối.
7. Chụp ảnh màn hình các bước trên (đặc biệt cây node + cửa sổ Trust + subscription đang cập nhật) — ảnh này sẽ đưa vào repo thay cho mục "ảnh UaExpert chưa có" (docs/open-questions.md/OQ-419 điểm 2).

**Kỳ vọng:** nối được (None/anonymous với cấu hình ví dụ); với cấu hình bảo mật: nối được sau khi Trust, trước khi Trust thì bị từ chối, sai mật khẩu bị từ chối; đọc/ghi tag `free` đúng; ghi tag plant-owned → `BadNotWritable`; subscription cập nhật khi mô phỏng chạy.

**Báo lại:** nối được/không (kèm lỗi nếu có) + ảnh chụp màn hình các bước + node id của 1 tag M/DB (nếu có) + có gặp `BadNotWritable` khi ghi tag plant-owned không.

### 2. Modbus master thật (ModbusPoll / QModMaster) (tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 #5, §19.4)

**Mục đích:** chứng minh một Modbus master công khai đọc/ghi đúng theo bảng CSV mà VCS xuất ra.

**Làm:**

1. `git pull` rồi chép cấu hình ví dụ vào dự án (theo `examples/scada/modbus/README.md` + `docs/scada-integration.md/§3`):

```text
cp examples/scada/modbus/comms.yaml examples/motor-interlock/comms/comms.yaml
```

2. Xuất CSV (không cần server đang chạy):

```text
pnpm vcs comms export examples/motor-interlock
```

CSV xuất ra (`examples/motor-interlock/comms/modbus-modbus-motor.generated.csv`, 8 entries) phải giống hệt `modbus-motor-interlock.generated.csv` trong thư mục ví dụ. Bảng địa chỉ (0-based): discrete 0–5 = `START_PB`, `STOP_OK`, `OVL_OK`, `PERM`, `RUN_FB`, `RESET_PB`; coil 10 = `FAULT_LAMP`, coil 11 = `RUN_CMD`. Lưu ý: cả 8 tag đều chỉ đọc qua Modbus trong ví dụ này (ghi qua OPC UA hoặc chế độ B thay vì Modbus).
3. Chạy server cho SCADA đọc: `pnpm vcs serve examples/motor-interlock`. Server mở Modbus TCP ở `127.0.0.1:1502`, unit id 1, `byteOrder: ABCD`, `addressBase: 0`.
4. Trong ModbusPoll/QModMaster, nối `127.0.0.1:1502`, đọc coil/holding/input theo đúng CSV (chú ý địa chỉ 0-based hay 1-based theo master đang dùng — `addressBase` chỉ đổi cột hiển thị, PDU trên dây luôn 0-based; xem `docs/scada-integration.md/§3`).
5. Ghi vào địa chỉ chỉ đọc (vd coil 11 `RUN_CMD`) → phải trả exception 3, giá trị không đổi. Ghi một phần tag nhiều-word (chỉ word đầu của một tag 32-bit) → phải trả exception 3, giá trị không đổi.

**Kỳ vọng:** đọc đúng CSV; ghi vào địa chỉ chỉ đọc → exception 3; ghi một phần tag nhiều-word → exception 3.

**Báo lại:** đọc/ghi đúng/không + có gặp exception 3 ở 2 trường hợp trên không + ảnh chụp màn hình master (nếu tiện).

### 3. SCADA thật trong mạng FAT/lab tách biệt (docs/OWNER-INBOX.md/X-005, C2)

**Mục đích:** nối WinCC / Ignition / SCADA đích của công ty vào VCS trong mạng lab tách biệt (KHÔNG nối mạng sản xuất), dùng tag/node id thật nếu anh gửi được file tag SCADA.

**Làm:**

1. Chỉ làm trong mạng FAT/lab tách biệt. Kiểm firewall mở cổng 4840 (OPC UA) / 1502 (Modbus) trên máy chạy VCS.
2. Làm theo `docs/scada-integration.md` từ đầu (§1 mạng/firewall, §2 OPC UA, §3 Modbus, §6 tag chỉ-đọc, §7 chế độ B) + checklist nghiệm thu ở §8.
3. Nếu có file tag/node id SCADA thật (CSV/XML, đã ẩn danh nếu cần): gửi cho AI để đối chiếu `namespaceIndex`, kiểu quote node id, quy ước đặt tên DB/UDT — AI sẽ đo lại và cập nhật fixture (docs/OWNER-INBOX.md/X-005 vẫn mở cho việc này).

**Kỳ vọng:** SCADA nối được, đọc/ghi theo đúng bảng tag, ghi từ SCADA hiệu lực ở bước kế (đã chấp nhận cho FAT, quyết định 2026-12-01).

**Báo lại:** SCADA nào + nối được/không + có lệch gì so với `docs/scada-integration.md` không + file tag thật (nếu gửi được).

### 4. Đo bench trên máy anh (bench closedloop + OPC UA 2000 item)

**Mục đích:** số bench trên VM dao động theo tải (closedloop trên VM dao động theo tải: P4.8/P4.9 đo 920–985 dưới ngưỡng 1000, G4 đo 1286 PASS lúc máy yên; cùng code trên máy anh từng đo 3340 ngày 2026-11-27) — số trên máy anh mới là bằng chứng chốt cho tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 #7 và gap closedloop.

**Làm:** lúc máy rảnh (không chạy gì nặng):

```text
cd F:\Coding\vcs
git checkout develop
git pull
pnpm install --frozen-lockfile
pnpm bench
```

**Kỳ vọng:**

| Bench | Ngưỡng |
| ----- | ------- |
| closedloop | ≥ 1000 bước/s (máy anh từng đo 3340 ngày 2026-11-27) |
| softplc | ≥ 1000 scan/s (máy anh từng đo 3833) |
| plant | ≥ 1500 bước/s (máy anh từng đo 5957) |
| opcua (2000 monitored item) | drift \|≤ 50\| ms, CPU delta ≤ 25%, startup 5000 node ≤ 5 s, write ≤ 30 ms |

**Báo lại:** con số 4 bench trên (copy nguyên văn output `pnpm bench`). Nếu closedloop dưới 1000 trên máy anh → tier C: dừng lại bàn, không hạ ngưỡng.

### Probe layout — FB đa kiểu (D-010 A, OQ-400)

**✅ ĐÃ XONG 2026-11-30 — kết quả probe của anh (CPU 1511-1 PN, DB_Probe [DB3], standard access — Optimized block access TẮT ở cả FB_Probe và FB_SubD để hiện offset).** Tổng DB_Probe = **84 byte** (anh xác nhận; CV @82.0 + 2).

**Layout TIA (đo được):** di DInt @0.0, r Real @4.0, lr LReal @8.0, bIn Bool @16.0, qo Bool @18.0, ro Real @20.0, ioD DInt @24.0, ioR Real @28.0, b1 Bool @32.0, b2 Bool @32.1, i1 Int @34.0, arr Array[0..3] of Int @36.0, u UDT_Probe @44.0 (x Int @44.0, y Bool @46.0, z DInt @48.0), subD FB_SubD @52.0 (a Int @52.0, q Bool @54.0, ioD DInt @56.0, s Bool @60.0) = 10 byte, t1 TON_TIME @62.0 (PT @66.0, ET @70.0, IN @74.1, Q @74.2) = 16 byte, c1 CTU_INT @78.0 (CU @78.0, CD @78.1, R @78.2, LD @78.3, QU @78.4, QD @78.5, PV @80.0, CV @82.0) = 6 byte.

**Quy tắc chốt (trả lời câu hỏi mở trong docs/open-questions.md/OQ-400):** (1) mỗi section IN/OUT/IN_OUT/VAR bắt đầu ở byte CHẴN (IN hết 17 → OUT bắt đầu 18) — section-based THẮNG, giả thuyết "căn chẵn tối thiểu" thua; (2) trong một section Bool vẫn gói bit (b1/b2 @32.0/32.1; TON IN/Q @+12.1/+12.2; CTU bit @+0.0–+0.5); (3) TON_TIME 16 byte (4 nội bộ + PT @+4 + ET @+8 + Q @+12.2 + IN @+12.1), CTU_INT 6 byte (6 bit điều khiển byte +0, PV @+2, CV @+4); (4) tổng DB KHÔNG làm tròn chẵn (DB_Motor 33, DB_Sub 7); (5) subD khớp y hệt nhà mình (10 byte: a +0, q +2, ioD +4, s +8).

**Đính chính 2 điểm:** (a) ảnh probe đầu (14:45) không hiện offset của subD vì FB_SubD lúc đó chưa tắt Optimized block access — KHÔNG phải subD 0 byte; subD là MULTI-INSTANCE, 10 byte nằm trong DB_Probe; (b) đọc Q @64.0 ở ảnh đầu là SAI — phóng to thấy Q @64.2, IN @64.1; cả hai ảnh đều cho TON Q @+12.2, IN @+12.1. Hệ quả: chữ "Q @16.2" (DB_Motor tuyệt đối) trong docs/open-questions.md/OQ-400 là ĐÚNG — nhận định lúc 14:46 rằng mục này sai bị THU HỒI.

**So với nhà mình (`layoutStruct`): 88 byte vs TIA 84** — lệch ở qo (+2 do ranh giới section), TON 16 thay vì 18, CTU 6 thay vì 10; subD khớp. **Viết lại code layout (docs/specs/M1-soft-plc-spec.md/§3.4/defs + golden) là phase riêng SAU** — SCR docs/open-questions.md/OQ-400 vẫn MỞ cho phase đó (xem docs/STATE.md/§4).

**Mục đích:** chốt quy tắc căn tổng quát của layout instance DB trên TIA (optimized). Từ 2 DB đã đo (DB_Motor/DB_Sub), hai quy tắc ứng viên đều khớp: (a) layout theo section (Input → Output → InOut → Static, mỗi section căn theo phần tử đầu), (b) mọi biến interface bắt đầu ở địa chỉ chẵn (căn tối thiểu 2 byte). Probe này đo thêm các kiểu lớn/mảng/UDT để AI khớp model với toàn bộ offset và chốt quy tắc.

**Làm gì:**
1. Trong cùng project TIA (CPU 1511-1 PN), tạo UDT `UDT_Probe`: `x: Int; y: Bool; z: DInt;`
2. Tạo FB `FB_SubD`: VAR_INPUT `a: Int`; VAR_OUTPUT `q: Bool`; VAR_IN_OUT `ioD: DInt`; VAR `s: Bool`. Thân: `#q := #a >= 1; #s := #q;`
3. Tạo FB `FB_Probe` đúng thứ tự khai báo sau (thứ tự là thứ probe kiểm — đừng sắp lại):
   - VAR_INPUT: `di: DInt; r: Real; lr: LReal; bIn: Bool;`
   - VAR_OUTPUT: `qo: Bool; ro: Real;`
   - VAR_IN_OUT: `ioD: DInt; ioR: Real;`
   - VAR: `b1: Bool; b2: Bool; i1: Int; arr: Array[0..3] of Int; u: UDT_Probe; subD: FB_SubD; t1: TON; c1: CTU;`
4. Tạo instance DB `DB_Probe` (FB_Probe). Compile all.
5. Mở `DB_Probe`, chụp Details view (cột Name/Offset/Data type) như lần trước — thấy hết các field + field con của `u`, `subD`, `t1`, `c1`.
6. Kiểm thêm: mở Properties của FB_Probe → General → "Optimized block access" có tick không (ghi lại có/không).

**Kỳ vọng:** `lr: LReal` (8 byte) cho biết căn 8 hay căn 4; `arr` (4×Int) cho biết mảng căn/kích thước; `u` cho biết UDT lồng căn thế nào; `ioD`/`ioR` xác nhận IN_OUT DInt/Real cũng kích thước tự nhiên (dự kiến 4 byte mỗi cái); `subD.ioD` xác nhận IN_OUT lồng kiểu DInt cũng tự nhiên.

**Báo lại:** ảnh Details view của DB_Probe + "Optimized block access: có/không" + độ dài DB (xem ở Properties của DB nếu có).

## Perf-scroll 20k máy thật — ĐÃ ĐO 2026-12-17

Kit offline (develop `bb77606`, Edge thật, headless 1280×720): FPS không nhóm **56,7 PASS**, có nhóm **59,0 PASS** (ngưỡng 50). Giới hạn VM 30,7/24,3 đã khép bằng số máy thật.
