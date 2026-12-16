# S2 — PLCSIM Advanced "hello" · 2026-12-01 · anh Tiến + AI · TIA V19 Update 3 / PLCSIM Advanced V6.0 Update 1

## Mục lục

- [Câu hỏi](#câu-hỏi)
- [Môi trường](#môi-trường)
- [Cách làm](#cách-làm)
- [Kết quả](#kết-quả)
  - [E1–E7](#e1e7)
  - [Chẩn đoán lỗi -14](#chẩn-đoán-lỗi--14)
  - [Bài học về guide](#bài-học-về-guide)
- [Kết luận](#kết-luận)
- [Quyết định đề xuất](#quyết-định-đề-xuất)
- [Việc tiếp theo](#việc-tiếp-theo)
- [Nhánh V21 — chạy lại trên PLCSIM Advanced V8.0 (2026-12-10, E1–E7 + OQ-422)](#nhánh-v21--chạy-lại-trên-plcsim-advanced-v80-2026-12-10-e1e7--oq-422)

## Câu hỏi

PLCSIM Advanced có làm được **lockstep** không (tạo instance, đọc/ghi bit
& byte vùng, `RunToNextSyncPoint`), đo **RTT / chu kỳ/giây / thời gian
reset / hành vi khi ghi input**, kiểm **giấy phép**? Chặn M5
(docs/STATE.md/P5.4, docs/STATE.md/P5.6) — xem docs/OWNER-INBOX.md/T-002,
docs/SPIKES.md/S2.

## Môi trường

- Máy Windows của anh Tiến; **TIA Portal V19 Update 3**; **PLCSIM Advanced
  V6.0 Update 1** (không phải V8.0 như spec tham chiếu — console build theo
  API V6.0).
- Giấy phép: **trial 21 ngày, hết ~22/12/2026**; đủ chức năng trong hạn.
- **.NET Framework 4.8.1** (registry Release 533325); **không có .NET SDK**;
  csc.exe là **C# 5** (không hiểu pattern matching C# 7 — lỗi CS1026 ở
  console v1 dòng 242, đã sửa về kiểu C# 5).
- Project mẫu `VCS_S2_Hello` ở `F:\Coding`; CPU **1511-1 PN**; instance
  `VCS_S2`; OB1 sao chép `%I0.0 → %Q0.0`; `DB_Count` (standard access,
  `Count` Int) đếm bằng CTU (CU=`%I0.1`, R=`%I0.2`, PV=100, Q=`%Q0.1`).
- Console C# ở `C:\Coding\VCS_S2_Hello_Console` (nháp, ngoài repo).

## Cách làm

- Hướng dẫn: docs/test/T-002-test-guide.md (Phần A–F).
- Console C# net48 x64, nạp DLL API bằng reflection
  (`Assembly.LoadFile`), build bằng csc.exe, log `ket-qua-s2*.txt`
  (PowerShell `>` tạo file **UTF-16LE**). 4 bản: v1 (S01–S13), v2
  (chờ Freeze trước mỗi lần ghi), v3 (E1 2-cycle, S12 thoát SingleStep
  trước MemoryReset), v4 (chẩn đoán -14: D1–D4).
- E7 làm tay ở Runtime Manager (tạo instance thứ 2).
- Log đầy đủ từng lượt: `user-chat/t-002.md` (side chat, nhánh
  `chat-logs`).

## Kết quả

### E1–E7

| # | Phép đo | Kết quả |
|---|---|---|
| E1 | RTT một lần trao đổi (write + 2 cycle + read, 100 lần) | **PASS — 15.771,6 µs/exchange** (0 mismatch, 1577,2 ms; console v3 16:01) |
| E2 | Số chu kỳ/giây ở lockstep (`RunToNextSyncPoint()` 1000 lần) | **PASS — ~1200 chu kỳ/giây** (1207,7 / 1194,7 / 1197,6 qua 3 lần chạy v1/v2/v3) |
| E3 | Thời gian reset instance (`MemoryReset` + settle về Stop) | **43–47 s** (đo 2 lần: 42.893 ms v1, 46.588 ms v4 chạy lại) |
| E4 | Hành vi khi ghi input (10 xung I0.1 → Count) | **PASS — 10/10** (v2/v3); input latch **trễ đúng 1 cycle** (xem dưới) |
| E5 | Đọc/ghi byte theo vùng | **PASS** (v1–v3) |
| E6 | Đọc tag symbolic | **PASS** — `DB_Count.Count`, Count cuối = 10 |
| E7 | Số instance theo giấy phép (tay, Runtime Manager) | **PASS** — instance thứ 2 `VCS_S2_B` khởi động được, **2 instance chạy đồng thời**, KHÔNG báo `LimitReached (-33)`; giới hạn trần chưa đo (chỉ biết ≥ 2) |

**Quy tắc one-cycle input-latch lag** (v2/v3): giá trị input ghi lúc CPU
đang Freeze được **latch ở sync point kế**, rồi cycle **sau nữa** mới tiêu
thụ — trễ đúng 1 cycle so với cách đo 1-cycle ngây thơ (v2: đọc luôn bằng
giá trị ghi ở lần lặp trước, 99/100 mismatch). Vì vậy E1 đúng =
**write + 2 cycle + read** (v3: 0 mismatch). **Phải chờ Freeze thật**
trước mỗi lần ghi ở SingleStep — ghi ngay sau `RunToNextSyncPoint()` khi
CPU còn đang Run sẽ bị mất (v1: 10 xung chỉ đếm được 2).

**Tốc độ:** ~14 ms trong avg E1 là overhead chờ freeze của console
(poll Sleep(100) ở v2, Sleep(10) ở v3); 2 cycle thô ≈ 1,67 ms — engine M5
đợi bằng event sync-point có thể đạt **~600 bước/s** (console chờ kiểu
poll chỉ ~63 bước/s).

**Tên tag thật:** STagInfo.Name trả về `DB_Count.Count` (**không** ngoặc
kép) — khác dạng manual `"DB_Count".Count`.

### Chẩn đoán lỗi -14

- Console v2/v3: `MemoryReset()` ném **`-14 InstanceNotRunning`** dù v3
  đã thoát SingleStep và settle về Run trước khi gọi.
- Console v4 lần 1 (16:21): instance đang **Off**, `PowerOn` ném
  **`-10 ConnectionError`** — nguyên nhân: quên bấm OK ở hộp thoại cảnh
  báo trial license.
- Console v4 chạy lại (16:44): `LicenseStatus = OK (0)` → `MemoryReset`
  từ Run **PASS 46.588 ms**.
- **Nguyên nhân -14:** trial license chưa được xác nhận —
  `LicenseStatus = WarningTrialModeActive (44)` → -14 (v2/v3);
  `LicenseStatus = OK` → PASS (v4 chạy lại), cùng instance, cùng state
  Run. Cơ chế (SUY ĐOÁN, bằng chứng mạnh): `MemoryReset` = tắt process +
  khởi động lại; restart bị chặn khi trial chưa xác nhận → API báo -14.
- H2 (MemoryReset đòi Stop) **bị bác** — reset từ Run chạy được. H6
  ("5 s settle sửa được") **bị bác** — v3 settle rồi vẫn fail. H5 (kênh
  quản lý process hỏng) không còn cần.
- `MemoryReset()` **XÓA chương trình** khỏi instance (v1 và v4 chạy lại
  đều mất chương trình sau reset) → phải tải lại từ TIA sau mỗi lần reset
  thành công.
- Manh mối bổ sung: sau v1 runtime kẹt tới mức anh phải **xóa instance
  tạo mới** mới chạy được v2.

### Bài học về guide

- Bật **"Support simulation during block compilation"** (Project
  Properties → Protection) **TRƯỚC** khi compile — quên thì TIA báo OB1
  không simulate được, download lỗi "Error downloading to module
  CPUcommon".
- V6.0/V19 Extended download **không có dropdown chọn instance** — scan
  tìm ra `CPUcommon` (CPU-1500 Simulation, IP 192.168.0.1) chính là
  `VCS_S2`.
- Trial: **bấm OK kịp thời** mỗi khi instance start (xem -10/-14 ở trên).
- Các bài học đã ghi vào docs/test/T-002-test-guide.md (§0, A2, A3, B5,
  C1, C2, D1, D2, §6, §8, §10).

## Nhánh V21 — chạy lại trên PLCSIM Advanced V8.0 (2026-12-10, E1–E7 + OQ-422)

Chạy lại T-002 trên rig V21 theo docs/test/T-002-test-guide.md/§11
(quyết định docs/OWNER-INBOX.md/D-012). Rig V21 là **máy mới hoàn toàn**,
khác máy với rig V19: TIA V21.0 (bản gốc, 21.0.0.0), PLCSIM Advanced V8.0
Update 1, giấy phép mua riêng (docs/open-questions.md/OQ-421 ĐÃ ĐÓNG),
instance `VCS_2` (ID=0, CPUType CPU1511), API 8.0.0.1. Anh đã xong
C1'–C3' (tạo instance, tải chương trình, watch table kiểm tay OK) rồi chạy
console v5 (docs/test/T-002/v5/, từ v3, API 8.0, default instance `VCS_2`)
lúc 15:20 ngày 2026-12-10, thư mục chạy
`Z:\PLC_Projects\VCS_tests\Test_T-002\`.

### Kết quả V21

Console v5: **S01–S12: 13 PASS, 0 FAIL, overall PASS** (1 warning lành
tính ở S04: spelling tag `DB_Count.Count`, giống V19).

| # | Phép đo | Kết quả V21 | So với V19 |
|---|---|---|---|
| E1 | RTT một lần trao đổi (write + 2 cycle + read, 100 lần) | **PASS — 15.635,6 µs/exchange** (0 mismatch, 1563,6 ms) | ~15,8 ms — gần như giống hệt |
| E2 | Số chu kỳ/giây ở lockstep (`RunToNextSyncPoint()` 1000 lần) | **PASS — 5618,0 cycles/s** (178 ms, avg 178,0 µs/cycle) | ~1200 — nhanh ~4,7x |
| E3 | Thời gian reset instance (`MemoryReset` + settle về Stop) | **3.530 ms** | 43–47 s — nhanh ~12x |
| E4 | Hành vi khi ghi input (10 xung I0.1 → Count) | **PASS — 10/10**; input latch trễ đúng 1 cycle như V19 | giống V19 |
| E5 | Đọc/ghi byte theo vùng | **PASS** | giống V19 |
| E6 | Đọc tag symbolic | **PASS** — `DB_Count.Count`, Count cuối = 10 | giống V19 |
| E7 | Số instance theo giấy phép | **PASS** — instance thứ 2 `VCS_2_B` (S7-1500) lên STOP song song với `VCS_2`, KHÔNG báo `LimitReached (-33)`; giới hạn trần chưa đo (chỉ biết ≥ 2) | V19: ≥ 2 |
| E8 | Remote/encrypted Runtime Manager | **CHỐT 2026-12-11** — chỉ dùng local ("local — chưa thử remote"), không cần đo remote | — |
| E9 | Project V19 (FW V3.1) trên V8.0 | **KHÔNG ÁP DỤNG** (rig mới, cách (a) ở §11.1) — ĐÃ ĐÓNG 2026-12-11 | — |

**Giả định "API 8.0 giữ nguyên mặt .NET như 6.0" ĐÃ ĐƯỢC XÁC NHẬN:**
console v5 (late-bound qua reflection) bind đủ mọi member đã dùng ở V19
(`SimulationRuntimeManager`, `IInstance`, `IIOArea`,
`PowerOn`/`Run`/`MemoryReset`/`UpdateTagList`/`ReadInt16`/`RunToNextSyncPoint`/`RegisterOnSyncPointReachedEvent`/`WaitForOnSyncPointReachedEvent`,
`InputArea`/`OutputArea` mỗi vùng 32768 byte); assembly
`Siemens.Simatic.Simulation.Runtime.Api.x64` Version=8.0.0.1, Manager
Version=524288 (8.0.0.0), Port=0. Tag list V21 vẫn 16 tag, cùng danh sách
như V19 (`Tag_1`..`Tag_5`, `DB_Count`, `DB_Count.Count`,
`IEC_Counter_0_DB` + 8 trường). Chi tiết: docs/facts/plcsim-api-v8.md.

**`MemoryReset()` vẫn XÓA chương trình** trên V8.0 (S12 PASS rồi báo
program lost) → phải tải lại từ TIA trước lần chạy sau. Lần này reset
chỉ mất 3,5 s (V19: 43–47 s).

**CAVEAT (SUY ĐOÁN / chưa tách được):** rig V21 là máy mới hoàn toàn,
khác máy với rig V19 — delta E2 (~4,7x) và E3 (~12x) gộp cả phiên bản
runtime + phần cứng, **KHÔNG được quy cho riêng API version**. Biến
"bản API client" đã được tách riêng bằng phép đo có kiểm soát dưới đây
(v3b vs v5 trên cùng rig) và **KHÔNG phải nguyên nhân** — còn lại
phiên bản runtime và/hoặc phần cứng (SUY ĐOÁN, chưa tách được 2 biến
này vì cần đo cùng một máy với 2 runtime).

### OQ-422: client API 6.0 trên runtime V8.0 — ĐÁP ÁN: CÓ (2026-12-10)

Sau khi console API 8.0 (v5) đã chạy được, anh chạy thêm console v3b
(docs/test/T-002/v3b/, bản sao trung thực của v3, client API 6.0,
default instance `VCS_2`) lúc 15:58 ngày 2026-12-10 trên cùng rig,
cùng instance `VCS_2` (đã tải lại chương trình sau S12 của v5).
Kết quả: nạp assembly `Siemens.Simatic.Simulation.Runtime.Api.x64`
Version **6.0.0.1** từ `API\6.0`, Manager `Version` = 524288
(= 8.0.0.0) — tức client 6.0 nhìn thấy runtime 8.0; S01–S12:
**13 PASS, 0 FAIL, overall PASS** (1 warning lành tính ở S04, như
v5). E1 **15.680,8 µs** (100 lần, 0 mismatch, 1568,1 ms),
E2 **5319,1 cycles/s** (1000x trong 188 ms),
E3 **3.554 ms** (`MemoryReset` + settle về Stop, chương trình bị xóa
như thường). Chi tiết: docs/facts/plcsim-api-v8.md/F-022.

**So sánh có kiểm soát v3b (client 6.0) vs v5 (client 8.0), cùng
rig/instance, chỉ khác bản API client:** E1 +0,3%, E2 −5,3%,
E3 +0,7% — gần y hệt, cỡ nhiễu giữa các lần chạy. **SUY ĐOÁN:**
bản API client KHÔNG phải nguyên nhân khiến E2/E3 nhanh hơn V19;
còn lại phiên bản runtime V8.0 và/hoặc phần cứng máy mới (chưa tách
được, vì muốn tách 2 biến này phải đo cùng một máy với 2 runtime).

**Kết luận nhánh V21 (đo đủ — E1–E7 + OQ-422):** E1–E7 đã đo đủ
2026-12-10, lockstep + API 8.0 làm được như V19 (thậm chí nhanh hơn
nhiều ở E2/E3, với caveat trên). docs/open-questions.md/OQ-422
**ĐÃ ĐÓNG 2026-12-10 — ĐÁP ÁN: CÓ**: client build API 6.0 chạy đủ
trên runtime V8.0 (console v3b, S01–S12 13 PASS, 0 FAIL). T-002 ĐÃ ĐÓNG 2026-12-11: E8 chốt local, E9 N/A cách (a).

### Việc còn lại nhánh V21

- E8: ✅ ĐÃ CHỐT 2026-12-11 — chỉ dùng local ("local — chưa thử remote"), không cần đo remote.
- E9: ✅ KHÔNG ÁP DỤNG — rig mới (cách (a)); T-002 ĐÃ ĐÓNG 2026-12-11.
- OQ-422: **ĐÃ ĐÓNG 2026-12-10 — CÓ** (console v3b, xem mục trên).

## Kết luận

**ĐẠT.** Lockstep làm được (`RunToNextSyncPoint()` 1000 lần,
~1200 cycles/s); đọc/ghi bit & byte vùng được; đọc tag symbolic được;
đo đủ RTT, chu kỳ/giây, thời gian reset, hành vi input, giới hạn instance
(≥ 2). Không có ngưỡng tốc độ cứng ở spike này — số đo dùng để thiết kế
M5.

## Quyết định đề xuất

- M5 đi tiếp với **PLCSIM Advanced V6.0 API** (lockstep khả thi).
- Bridge Agent M5: đợi **event sync-point** thay vì poll (~600 bước/s
  thay vì ~63); E1 = write + 2 cycle + read; `MemoryReset` chỉ dùng khi
  trial đã xác nhận (`LicenseStatus == OK`) + tải lại chương trình sau
  reset.
- **Trial hết ~22/12/2026** — việc M5 cần PLCSIM thật phải xong trong cửa
  sổ này hoặc có giấy phép mới.
- Không có SCR từ spike này (khác biệt V8.0 → V6.0 đã được ghi vào
  docs/facts/plcsim-api-v6.md làm sự thật đã xác minh).

## Việc tiếp theo

- T-003 (SimaticML export, chặn P5.7) — spike tiếp theo.
- M5 P5.4/P5.6 được mở chặn.
- Console v1–v4 là bản nháp ngoài repo; Bridge Agent M5 viết lại theo
  docs/facts/plcsim-api-v6.md.
