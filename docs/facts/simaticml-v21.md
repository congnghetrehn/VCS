# Facts: TIA Openness V21 + SimaticML V21 (simaticml-v21)

## Mục lục

- [Bảng sự thật](#bảng-sự-thật)
- [Chưa xác minh](#chưa-xác-minh)

Sổ sự thật Openness API + định dạng SimaticML **TIA V21.0 base** — đo/xác minh
live ngày 2026-12-11 (nhánh V21 của spike S3, docs/OWNER-INBOX.md/T-003)
trên máy Windows mới của anh Tiến: TIA V21.0 base (21.0.0.0, FileVersion
2100.0.121.1), PLCSIM Advanced V8.0 Update 1, project mẫu
`VCS_S3_Openness_V21` (CPU 1511-1 PN, firmware V4.1, PLC_1). Chi tiết chạy:
docs/test/T-003-test-guide.md/§11.6; exporter: docs/test/T-003/v1–v5/;
log nguyên văn: `user-chat/t-003.md` (nhánh `chat-logs`).

DLL Siemens, file dự án TIA và file SimaticML mẫu **không** vào repo. 10 file
SimaticML V21 mẫu nằm ở kho fixture riêng (`fixtures-real/T-003-V21/`, đã
`.gitignore`); importer P5.7 viết lại theo bảng này.

## Bảng sự thật

| ID | Phát biểu (cụ thể, kiểm chứng được) | Nguồn (tài liệu/§/URL/file mẫu) | Phiên bản | Ngày | Trạng thái | Cách xác minh | Dùng ở (file:hàm) |
|---|---|---|---|---|---|---|---|
| F-001 | `Project.Devices[].Name` là tên **station** (vd `S7-1500/ET200MP station_1`, tên mặc định TIA đặt khi thêm CPU), **không phải** tên PLC. Tên PLC (`PLC_1`) là tên CPU **DeviceItem** bên trong station; TIA đặt tên PLC software theo tên CPU item, không theo tên station | Console v1–v3 `[PLC]`; https://plcware.io/en/docs/create-devices-hardware-network (`CreateWithItem(typeId, cpuItemName, stationName)`) | V21.0 base | 2026-12-11 | VERIFIED | Chạy 11:20 (Devices liệt kê station_1) + 11:35/11:46 | P5.7 importer: tìm PLC qua DeviceItem |
| F-002 | `Device.Items` chỉ là **một tầng** (trực tiếp = rack `Rail_0`); CPU nằm sâu hơn qua `DeviceItem.Items` (đệ quy). Cây thật của project mẫu: station → `Rail_0` → `PLC_1` → `Card reader/writer_1`, `CPU display_1`, `OPC UA_1`, `PROFINET interface_1` → `Port_1`, `Port_2` (9 node) | Console v2/v3 `[PLC]` | V21.0 base | 2026-12-11 | VERIFIED | Chạy 11:35 (chỉ thấy Rail_0) + 11:46 (đủ 9 node) | P5.7 importer: duyệt cây đệ quy |
| F-003 | Lấy PLC software qua service: `((IEngineeringServiceProvider)deviceItem).GetService<SoftwareContainer>()` rồi `.Software as PlcSoftware`. `SoftwareContainer` nằm ở assembly `Siemens.Engineering.Base`. **Không** DeviceItem nào expose property `BlockGroup` trực tiếp | docs.tia.siemens.cloud, mục "Access software target"; console v4 `[BIND]` | V21.0 base | 2026-12-11 | VERIFIED | Chạy 11:55: `GetService<SoftwareContainer> -> ...SoftwareContainer`, `.Software -> Siemens.Engineering.SW.PlcSoftware` | P5.7 importer: lấy PlcSoftware |
| F-004 | Trên `PlcSoftware` có 3 system group: `BlockGroup` (`PlcBlockSystemGroup`), `TypeGroup` (`PlcTypeSystemGroup`), `TagTableGroup` (`PlcTagTableSystemGroup`); bảng tag nằm trong composition `TagTables` của `TagTableGroup` | Console v4/v5 `[BIND]` | V21.0 base | 2026-12-11 | VERIFIED | Chạy 11:55 (BlockGroup + TypeGroup) + 13:04 (TagTableGroup, 1 bảng `Tags_Default`) | P5.7 importer: blocks/types/tags |
| F-005 | OB1 trong TIA tên là `Main`: Name=`Main`, Number=1, kiểu `Siemens.Engineering.SW.Blocks.OB`, `ProgrammingLanguage`=LAD, `SecondaryType`=ProgramCycle, `MemoryLayout`=Optimized. `Number==1` **không duy nhất** giữa các loại block (FB_Motor, FC_Calc, DB_Config đều Number 1) — phải kiểm tra kiểu OB trước khi khớp theo Number | Console v5 `[BIND]` + manifest.json v5 | V21.0 base | 2026-12-11 | VERIFIED | Chạy 13:04: `OB1 matched by OB type + Number==1: "Main"` | P5.7 importer: nhận diện OB1 |
| F-006 | Export SimaticML V21: root `<Document>`, `<Engineering version="V21"/>`, `<DocumentInfo>` (Created, ExportSetting=None, InstalledProducts: TIA V21 + STEP 7 Professional V21 + STEP 7 Safety); phần tử SW.* (`SW.Blocks.OB/FB/FC/GlobalDB/InstanceDB`, `SW.Types.PlcStruct`, `SW.Tags.PlcTagTable`); Interface sections dùng namespace `http://www.siemens.com/automation/Openness/SW/Interface/v5` | 10 file mẫu `fixtures-real/T-003-V21/` | V21.0 base | 2026-12-11 | VERIFIED | Chạy 13:04, kiểm XML 10/10 + sha256 khớp manifest 10/10 | P5.7 importer: parser SimaticML |
| F-007 | **Không có** file `*SimaticML*.xsd` dưới `Portal V21\` (tìm đệ quy); có các `.xsd` khác (TCI-Primitives, SymbolPrinterSettings, CatalogBinder, Common-Primitives, GSDML-DeviceProfile v1.0–v2.35). Parser phải dựa vào XML mẫu thật | Tìm file trên máy thật (Phần A′) | V21.0 base | 2026-12-10 | VERIFIED | `dir /s *SimaticML*.xsd` dưới `Portal V21\` → không thấy | P5.7 importer: không có XSD |
| F-008 | Openness DLL V21: `Siemens.Engineering.Base.dll` (1.469 KB) + `Siemens.Engineering.Step7.dll` (495 KB), đều ngày 29/10/2025, FileVersion **2100.0.121.1**, ở `C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\`; assembly Version **21.0.0.0**, PublicKeyToken **29bfe5fdf4ba5d3b**; `TiaPortalMode.WithoutUserInterface = 0` | Liệt kê thư mục + console `[BIND]` | V21.0 base | 2026-12-10 | VERIFIED | Phần A′ + chạy 11:05–13:04 | P5.7 importer/tooling |
| F-009 | Export 3 loại object đều dùng `Export(FileInfo, ExportOptions)`: `PlcBlock.Export`, `PlcType.Export`, `PlcTagTable.Export`; `ExportOptions` ctor không tham số dùng được | Console v4/v5 `[BIND]` | V21.0 base | 2026-12-11 | VERIFIED | Chạy 11:55 (8 file) + 13:04 (10 file) | P5.7 importer: chiều ngược (import) |
| F-010 | Project mẫu V21 (đã xác nhận nội dung): 8 block (`Main`/OB1 LAD, FB_Motor SCL, **FB_Valve LAD** (không phải SCL như ghi trước đây — file thật ghi `ProgrammingLanguage>LAD` ×4, đã kiểm 2026-12-11), FC_Calc, DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst), 1 UDT (`UDT_Motor`), 1 bảng tag (`Tags_Default`, 8 tag: Start_PB Bool %I0.0, Stop_PB Bool %I0.1, Perm_OK Bool %M0.0, Motor_Run Bool %Q0.0, Tag_5 Int %MW10, Tag_6 Int %MW12, Reset_PB Bool %I0.2, Speed_SP Real %MD10) | manifest.json v5 + 10 file mẫu | V21.0 base | 2026-12-11 | VERIFIED | Chạy 13:04 + kiểm XML; đính chính 2026-12-11 (P5.8): FB_Valve là LAD | P5.7 importer: fixture test |

## Chưa xác minh

| ID | Nội dung | Trạng thái | Ghi chú |
|---|---|---|---|
| O-001 | `IsOnline` trên PlcSoftware/Device (T3X-07): không đọc được bằng property — exporter warn và tiếp tục, TIA phải offline | UNVERIFIED | Chạy 11:55 + 13:04 đều warn; cần tìm đúng API kiểm tra online (có thể qua service) trước khi P5.7 cần |
| O-002 | Metadata PLC trên device object (T3X-08): `plc.type` / orderNumber (TypeIdentifier/MLFB) / firmware không đọc được bằng các property đã thử — manifest ghi "unknown"; `language` trong manifest là null trong khi XML có `ProgrammingLanguage` đầy đủ (exporter đọc sai chỗ, không phải dữ liệu thiếu) | UNVERIFIED | Chạy 11:55 + 13:04; chỉ warning, không chặn xuất |
| O-003 | Diff SimaticML V19 vs V21 (Engineering version, DocumentInfo, `BlockTypeSupervisions` v3→v4, `ProgrammingLanguage` ST mới, NVT) | UNVERIFIED | Cần chạy nhánh V19 của T-003 — chưa có baseline V19 |
| O-004 | Import chéo: file V19 import vào TIA V21 được không, file V21 import vào TIA V19 thì sao (không strip header version để "lừa" TIA) | UNVERIFIED | Chỉ làm khi có hướng dẫn (docs/specs/version-framework-spec.md/§6.4) |
