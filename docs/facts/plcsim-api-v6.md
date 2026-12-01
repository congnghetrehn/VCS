# Facts: PLCSIM Advanced API V6.0 (plcsim-api-v6)

Sổ sự thật API PLCSIM Advanced **V6.0** — đo/xác minh live ngày 2026-12-01
(spike S2, docs/OWNER-INBOX.md/T-002) trên máy Windows của anh Tiến: TIA
V19 Update 3, PLCSIM Advanced V6.0 Update 1, trial 21 ngày, .NET Framework
4.8.1. Chi tiết chạy: docs/spikes/S2-plcsim.md; log nguyên văn:
`user-chat/t-002.md` (nhánh `chat-logs`).

DLL Siemens và dự án TIA **không** vào repo. Console T-002 là bản nháp
ngoài repo; M5 Bridge Agent viết lại theo bảng này.

| ID | Phát biểu (cụ thể, kiểm chứng được) | Nguồn (tài liệu/§/URL/file mẫu) | Phiên bản | Ngày | Trạng thái | Cách xác minh | Dùng ở (file:hàm) |
|---|---|---|---|---|---|---|---|
| F-001 | API V6.0 **không tương thích** với các bản API cũ; Runtime Manager V6.0 thì tương thích API cũ; các bản API cũ cũng được cài kèm (`API\1.0`–`API\6.0`) | Help API đi kèm bản cài | V6.0 U1 | 2026-12-01 | VERIFIED | Đọc help + liệt kê thư mục `API\` | M5 Bridge Agent |
| F-002 | Đường dẫn API thật: `C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\6.0`; registry `HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`, giá trị `Path`, + `API\<ver>` | Help API; registry máy thật | V6.0 U1 | 2026-12-01 | VERIFIED | `Get-ChildItem` + `Get-ItemProperty` | M5 Bridge Agent |
| F-003 | `API\6.0` chỉ có 3 file: `Siemens.Simatic.Simulation.Runtime.Api.x64.dll` (2.248.864 byte), `Siemens.Simatic.Simulation.Runtime.Api.x86.dll` (1.986.424 byte), `SimulationRuntimeApi.h` (170.117 byte); không có assembly .NET riêng, không có `.lib` | Liệt kê thư mục `API\6.0` | V6.0 U1 | 2026-12-01 | VERIFIED | `Get-ChildItem` 13:21 | M5 Bridge Agent |
| F-004 | DLL x64 **là assembly .NET thật** (`Siemens.Simatic.Simulation.Runtime.Api.x64`, Version **6.0.0.1**), nạp được bằng `Assembly.LoadFile(string)` | `AssemblyName.GetAssemblyName` trên máy thật | V6.0 U1 | 2026-12-01 | VERIFIED | PowerShell 13:46 + console bootstrap v1–v4 | M5 Bridge Agent |
| F-005 | Entry point: static class `SimulationRuntimeManager`, namespace `Siemens.Simatic.Simulation.Runtime`; `Version` = 393216 (6.0.0.0), `Port` = 0, `IsInitialized` = True, `IsRuntimeManagerAvailable` = True | Manual V6.0 UPD1 A5E53246567-AB 03/2024 + console bootstrap | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v4 `[BIND]` | M5 Bridge Agent |
| F-006 | `IInstance`: `PowerOn(UInt32)` → `ERuntimeErrorCode`, `Run`/`Stop`, `MemoryReset(UInt32)`; **không có** `Reset()` — chỉ có `MemoryReset()` | Manual V6.0 UPD1 A5E53246567-AB 03/2024 + console | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v4 (S01–S13, D1–D4) | M5 Bridge Agent |
| F-007 | `EOperatingState`: Off = 1, Stop = 3, Run = 5, Freeze = 6 | Manual V6.0 + enum reflection | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v4 `[BIND]` enum | M5 Bridge Agent |
| F-008 | `EOperatingMode`: Default = 0, SingleStep_C = 1 | Manual V6.0 + enum reflection | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v4 `[BIND]` enum | M5 Bridge Agent |
| F-009 | `InputArea`/`OutputArea`: `ReadBit`/`WriteBit`/`ReadByte`/`WriteByte`/`ReadBytes`/`WriteBytes`; mỗi vùng 32768 byte | Manual V6.0 + console | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1 S04–S06 (bit + byte test PASS) | M5 Bridge Agent |
| F-010 | Tag methods: `ReadBool`/`WriteBool`/`ReadInt16`/`WriteInt16` theo tên; **STagInfo.Name thật là `DB_Count.Count` (không ngoặc kép)** — khác dạng manual `"DB_Count".Count` | Console `UpdateTagList` + `TagInfos` (16 tag) | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v3 (S06/S08, TagInfos) | M5 Bridge Agent |
| F-011 | `RunToNextSyncPoint()`, `RegisterOnSyncPointReachedEvent()`, `WaitForOnSyncPointReachedEvent(UInt32)` → `SOnSyncPointReachedResult` | Manual V6.0 + API reference Siemens (developer.siemens.com) + console | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v3 (S07/S11, 1000 lần) | M5 Bridge Agent |
| F-012 | `UpdateTagList` + `TagInfos`; cần `UpdateTagList` sau mỗi lần tải chương trình; project mẫu có 16 tag | Manual V6.0 + console | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1 S03 (16 tag) | M5 Bridge Agent |
| F-013 | **One-cycle input-latch lag:** input ghi lúc Freeze được latch ở sync point kế, cycle sau nữa mới tiêu thụ; E1 đúng = **write + 2 cycle + read** | Console v2/v3 (thực nghiệm) | V6.0 U1 | 2026-12-01 | VERIFIED | v2: 99/100 mismatch có quy luật; v3: 0 mismatch | M5 Bridge Agent |
| F-014 | Phải **chờ Freeze thật** trước mỗi lần ghi ở SingleStep (đợi event sync-point / poll `OperatingState == Freeze`); ghi ngay sau `RunToNextSyncPoint()` khi CPU còn Run sẽ bị mất (v1: 10 xung → Count = 2) | Console v1/v2 (thực nghiệm) | V6.0 U1 | 2026-12-01 | VERIFIED | v2: WaitFrozen timeouts 0, S09 10/10 | M5 Bridge Agent |
| F-015 | `MemoryReset()` = tắt controller, đóng process, khởi động lại; state kỳ vọng {STOP, RUN}; **XÓA chương trình** khỏi instance | API reference Siemens + console | V6.0 U1 | 2026-12-01 | VERIFIED | v1: 42.893 ms + v4 rerun: 46.588 ms, chương trình mất cả 2 lần | M5 Bridge Agent |
| F-016 | `MemoryReset()` đòi **trial license đã được xác nhận** (`LicenseStatus == OK`); chưa xác nhận (`WarningTrialModeActive` = 44) → **`-14 InstanceNotRunning`** | Console v2/v3/v4 (thực nghiệm) | V6.0 U1 | 2026-12-01 | VERIFIED | v2/v3 fail (-14); v4 rerun pass (OK), cùng instance/state Run | M5 Bridge Agent |
| F-017 | `WarningTrialModeActive` = 44; hộp thoại trial hiện mỗi khi instance start, phải xác nhận trong thời gian cho phép nếu không instance không start; `PowerOn` khi đó lỗi **`-10 ConnectionError`** | docs.tia.siemens.cloud (Trial License) + console v4 + Control Panel | V6.0 U1 | 2026-12-01 | VERIFIED | v4 16:21 (Off + -10) → bấm OK → Run | M5 Bridge Agent |
| F-018 | **`-39 InvalidOperatingState`** khi gọi `Stop`/`PowerOff` trên instance đang Off — lỗi đúng, không phải bằng chứng kênh process hỏng | Console v4 D3/D4 | V6.0 U1 | 2026-12-01 | VERIFIED | v4 16:21 (state = Off) | M5 Bridge Agent |
| F-019 | E2 ≈ **1200 lockstep cycles/s** (1207,7 / 1194,7 / 1197,6); E1 **15.771,6 µs/exchange** (write + 2 cycle + read, 100 lần, 0 mismatch) | Console v1–v3 | V6.0 U1 | 2026-12-01 | VERIFIED | Log v1/v2/v3 (S10/S11) | M5 thiết kế tốc độ |
| F-020 | **2 instance chạy đồng thời được** (`VCS_S2` + `VCS_S2_B`), không báo `LimitReached (-33)`; giới hạn trần chưa đo (chỉ biết ≥ 2) | Runtime Manager (tay, ảnh Control Panel) | V6.0 U1 | 2026-12-01 | VERIFIED | E7 16:54 (2 instance, icon vàng) | M5 giấy phép |
| F-021 | Giấy phép **trial 21 ngày, hết ~22/12/2026**; đủ chức năng trong hạn | Automation License Manager + `LicenseStatus` | V6.0 U1 | 2026-12-01 | VERIFIED | License Manager 11:52 + console v4 | M5 kế hoạch |
| F-022 | csc.exe (.NET Framework 4.8.1) là **C# 5** — không hiểu pattern matching C# 7 (`CS1026`); kiểm build với `LangVersion 5` + net48 + x64 | Console v1 (build lỗi + sửa) | .NET 4.8.1 | 2026-12-01 | VERIFIED | Build v1–v4 (LangVersion 5, 0 lỗi) | M5 console/tooling |
| F-023 | Instance mẫu: ID = 0, CPUType = CPU1511; manual API là HTML (`...\documents\HTML5_API\en-US\index.html`), không phải PDF | Console bootstrap + thư mục cài đặt | V6.0 U1 | 2026-12-01 | VERIFIED | Console v1–v4 `[BIND]` + D1 | M5 Bridge Agent |
