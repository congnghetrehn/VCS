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
