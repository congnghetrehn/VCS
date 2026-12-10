# Facts: PLCSIM Advanced API V8.0 (plcsim-api-v8)

Sổ sự thật API PLCSIM Advanced **V8.0** — đo/xác minh live ngày 2026-12-10
(nhánh V21 của spike S2, docs/OWNER-INBOX.md/T-002) trên máy Windows mới
của anh Tiến: TIA V21.0 (bản gốc, 21.0.0.0), PLCSIM Advanced V8.0 Update 1,
giấy phép mua riêng (không phải trial — docs/open-questions.md/OQ-421 ĐÃ
ĐÓNG), instance `VCS_2`. Chi tiết chạy: docs/spikes/S2-plcsim.md (mục
V21); console: docs/test/T-002/v5/ (v5, từ v3, API 8.0); log nguyên văn:
`user-chat/t-002.md` (nhánh `chat-logs`).

**Lưu ý:** rig V21 là máy mới hoàn toàn, khác máy với rig V19 (TIA V19
Update 3 / PLCSIM V6.0 Update 1) — mọi so sánh số đo V21 vs V19 đều gộp
cả phiên bản runtime + phần cứng, KHÔNG được quy cho riêng API version
(xem F-017).

DLL Siemens và dự án TIA **không** vào repo. Console T-002 là bản nháp
ngoài repo; M5 Bridge Agent viết lại theo bảng này.

| ID | Phát biểu (cụ thể, kiểm chứng được) | Nguồn (tài liệu/§/URL/file mẫu) | Phiên bản | Ngày | Trạng thái | Cách xác minh | Dùng ở (file:hàm) |
|---|---|---|---|---|---|---|---|
| F-001 | `API\8.0` chỉ có 3 file, cùng tên như `API\6.0`: `Siemens.Simatic.Simulation.Runtime.Api.x64.dll` (2.853 KB), `Siemens.Simatic.Simulation.Runtime.Api.x86.dll` (2.580 KB), `SimulationRuntimeApi.h` (183 KB), đều ngày 5/4/2026 1:08 PM | Liệt kê thư mục `API\8.0` (ảnh chụp) | V8.0 U1 | 2026-12-10 | VERIFIED | Ảnh thư mục `C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\8.0` | M5 Bridge Agent |
| F-002 | Đường dẫn API thật: `C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\8.0`; registry `HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`, giá trị `Path`, + `API\<ver>` | Registry máy thật + console v5 BOOT | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[INFO] BOOT registry install path` + `API DLL path` | M5 Bridge Agent |
| F-003 | DLL x64 **là assembly .NET thật** (`Siemens.Simatic.Simulation.Runtime.Api.x64`, Version **8.0.0.1**), nạp được bằng `Assembly.LoadFile(string)` | Console v5 bootstrap | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND] assembly: ... Version=8.0.0.1` | M5 Bridge Agent |
| F-004 | Entry point: static class `SimulationRuntimeManager`, namespace `Siemens.Simatic.Simulation.Runtime`; `Version` = 524288 (8.0.0.0), `Port` = 0, `IsInitialized` = True, `IsRuntimeManagerAvailable` = True | Console v5 bootstrap | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` | M5 Bridge Agent |
| F-005 | **API 8.0 giữ nguyên mặt .NET như API 6.0:** mọi member v3 dùng ở V19 đều bind được ở V8.0 qua reflection — `SimulationRuntimeManager`, `IInstance`, `IIOArea`, `ERuntimeErrorCode`, `EOperatingState`, `EOperatingMode`, `ETagListDetails` (optional) | Console v5 bootstrap (late-bound) | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND] --- bootstrap of manager/instance members ok ---` (0 lỗi bind) | M5 Bridge Agent |
| F-006 | `IInstance`: `PowerOn(UInt32)` → `ERuntimeErrorCode`, `Run(UInt32)`, `MemoryReset(UInt32)`, `UpdateTagList()` + `UpdateTagList(ETagListDetails, Boolean)`, `ReadInt16(String)`; `Dispose()` qua `CInstanceNet` | Console v5 bootstrap | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` (instance members) | M5 Bridge Agent |
| F-007 | `EOperatingState`: Off = 1, Stop = 3, Run = 5, Freeze = 6 (giống V6.0) | Enum reflection | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` enum | M5 Bridge Agent |
| F-008 | `EOperatingMode`: Default = 0, SingleStep_C = 1 (giống V6.0) | Enum reflection | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` enum | M5 Bridge Agent |
| F-009 | `ERuntimeErrorCode`: OK = 0, WarningAlreadyExists = 18, WarningTrialModeActive = 44, DoesNotExist = -4 (giống V6.0) | Enum reflection | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` enum | M5 Bridge Agent |
| F-010 | `InputArea`/`OutputArea`: `ReadBit`/`WriteBit`/`ReadByte`/`WriteByte`/`ReadBytes`/`WriteBytes` (2 overload `WriteBytes`); mỗi vùng 32768 byte (giống V6.0) | Console v5 bootstrap + S05 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` (Input/Output area) + `S05 AreaSize=32768` | M5 Bridge Agent |
| F-011 | `RunToNextSyncPoint()`, `RegisterOnSyncPointReachedEvent()`, `WaitForOnSyncPointReachedEvent(UInt32)` → `SOnSyncPointReachedResult` (giống V6.0) | Console v5 bootstrap + S07/S11 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[BIND]` + S11 (1000 lần, 178 ms) | M5 Bridge Agent |
| F-012 | `UpdateTagList` + `TagInfos`; project mẫu V21 có 16 tag: `Tag_1`..`Tag_5`, `DB_Count`, `DB_Count.Count`, `IEC_Counter_0_DB` + 8 trường (`CU`, `CD`, `R`, `LD`, `QU`, `QD`, `PV`, `CV`) — cùng danh sách như V19 | Console v5 S04 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[INFO] S04 TagInfos count: 16` | M5 Bridge Agent |
| F-013 | STagInfo.Name thật là `DB_Count.Count` (**không** ngoặc kép) — giống V19; console cảnh báo spelling rồi dùng đúng tên này cho `ReadInt16` (cảnh báo lành tính) | Console v5 S04 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[WARN] S04 count tag found under a different spelling` + S09 Count=10 | M5 Bridge Agent |
| F-014 | **One-cycle input-latch lag đúng trên V8.0:** E1 = write + 2 cycle + read cho 0 mismatch (100 lần); 10 xung I0.1 → Count=10; WaitFrozen timeouts = 0 | Console v5 S09/S10 (thực nghiệm) | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[PASS] S09 10 pulses -> Count=10`, `[PASS] S10 E1 ... 0 mismatches` | M5 thiết kế tốc độ |
| F-015 | `MemoryReset()` = tắt controller, đóng process, khởi động lại; **XÓA chương trình** khỏi instance; trên V8.0 chỉ mất **3.530 ms** (settle về Stop) | Console v5 S12 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[PASS] S12 E3: MemoryReset + settle to Stop in 3530 ms` + `program lost after MemoryReset` | M5 Bridge Agent |
| F-016 | E1 **15.635,6 µs/exchange** (write + 2 cycle + read, 100 lần, 0 mismatch, 1563,6 ms); E2 **5618,0 cycles/s** (1000x `RunToNextSyncPoint` trong 178 ms, avg 178,0 µs/cycle) | Console v5 S10/S11 | V8.0 U1 | 2026-12-10 | VERIFIED | Log `ket-qua-s2-v5.txt` (S10/S11 + SUMMARY) | M5 thiết kế tốc độ |
| F-017 | **So với V19, delta gộp cả runtime + phần cứng (SUY ĐOÁN / chưa tách được):** E1 gần như giống hệt (~15,6 ms vs ~15,8 ms); E2 nhanh ~4,7x (5618 vs ~1200); E3 nhanh ~12x (3,5 s vs ~45 s). Rig V21 là máy mới hoàn toàn, khác máy với rig V19 — KHÔNG quy delta cho riêng API version | So sánh log v5 vs docs/facts/plcsim-api-v6.md/F-019 | V8.0 U1 vs V6.0 U1 | 2026-12-10 | VERIFIED (số đo) / SUY ĐOÁN (nguyên nhân delta) | Log v5 + F-019 V6.0 | M5 thiết kế tốc độ |
| F-018 | Instance mẫu V21: `VCS_2`, ID = 0, CPUType = CPU1511; state Run lúc bắt đầu chạy console; CLR 4.0.30319.42000 | Console v5 S01/S02 | V8.0 U1 | 2026-12-10 | VERIFIED | Console v5 `[PASS] S01`, `[PASS] S02 interface created ... OperatingState=Run CPUType=CPU1511` | M5 Bridge Agent |
| F-019 | E7 **PASS** trên V21 (2026-12-10 15:24): instance thứ 2 `VCS_2_B` (S7-1500) PowerOn lên STOP song song với `VCS_2`, KHÔNG báo `LimitReached (-33)`; trần chưa đo (chỉ biết ≥ 2), giấy phép mua riêng. E8/E9 **CHƯA ĐO**: E8 console chạy local — "local — chưa thử remote"; E9 là test tải project V19 bằng TIA, không phải test console | Runtime Manager (tay) + console v5 SUMMARY | V8.0 U1 | 2026-12-10 | VERIFIED | E7: báo cáo tay của anh Tiến 15:24; E8/E9: console v5 SUMMARY (NOT measured) | M5 giấy phép / kế hoạch |
| F-020 | docs/open-questions.md/OQ-422 (client build API 6.0 có chạy trên runtime V8.0 không) **VẪN MỞ** — lần chạy này dùng console v5 là client API 8.0, không trả lời OQ-422 | Console v5 (client API 8.0) | V8.0 U1 | 2026-12-10 | VERIFIED (vẫn mở) | Log v5: assembly Version=8.0.0.1 | M5 version-framework |
| F-021 | Console v5 là C# 5 only (csc.exe .NET Framework 4.8.1); kiểm biên dịch `LangVersion 5` + net48 + x64: 0 lỗi | Build v5 | .NET 4.8.1 | 2026-12-10 | VERIFIED | Build check VM (dotnet SDK 8.0.428, net48 + LangVersion 5, 0 error) + `build.bat` trên máy anh | M5 console/tooling |
