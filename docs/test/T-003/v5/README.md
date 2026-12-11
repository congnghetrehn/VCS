# VcsTiaExport v5 — T-003 Spike S3 exporter (nhánh V21)

## Mục lục

- [Đây là gì](#đây-là-gì)
- [Sự thật đã xác nhận (D1)](#sự-thật-đã-xác-nhận-d1)
- [Build (trên máy Windows)](#build-trên-máy-windows)
- [Chạy](#chạy)
- [Lần đầu chạy: hộp thoại cấp quyền Openness](#lần-đầu-chạy-hộp-thoại-cấp-quyền-openness)
- [TIA phải Offline, đúng tài khoản](#tia-phải-offline-đúng-tài-khoản)
- [Chương trình làm gì, theo thứ tự nào](#chương-trình-làm-gì-theo-thứ-tự-nào)
- [Mã thoát và dòng kết quả](#mã-thoát-và-dòng-kết-quả)
- [manifest.json](#manifestjson)
- [Câu hỏi mở VERIFY (chưa kiểm chứng)](#câu-hỏi-mở-verify-chưa-kiểm-chứng)
- [Giới hạn đã biết của v4](#giới-hạn-đã-biết-của-v4)
- [Xử lý lỗi thường gặp](#xử-lý-lỗi-thường-gặp)
- [Ghi chú về commit (build.bat và CRLF)](#ghi-chú-về-commit-buildbat-và-crlf)
- [Trạng thái](#trạng-thái)

## Đây là gì

Console .NET Framework 4.8, x64, C# 5, xuất **10 đối tượng mẫu** của
project `VCS_S3_Openness_V21` (.ap21) ra SimaticML XML + `manifest.json`,
chỉ-đọc, qua TIA Openness V21. Đây là exporter của
docs/test/T-003-test-guide.md/§11.4 (nhánh V21, song song bản V19 —
bản V19 chưa viết).

**v5 lấy đủ 2 file còn thiếu của lần chạy v4** (xem [Trạng thái](#trạng-thái)
và VERIFY-T3X-04/T3X-05 dưới đây): (1) OB1 — TIA đặt tên OB1 là
`Main` (Number=1, kiểu OB), v5 tìm bằng OB + Number==1, fallback tên
`Main`; lưu ý Number==1 một mình KHÔNG đủ (manifest v4 cho thấy
FB_Motor, FC_Calc, DB_Config đều Number 1) nên bắt buộc phải kiểm tra
kiểu OB. (2) `Tags_Default` — v4 thử sai tên property, v5 lấy qua
`TagTableGroup` trên `PlcSoftware`. Thư mục `docs/test/T-003/v1/`,
`v2/`, `v3/` và `v4/` được giữ nguyên làm bằng chứng, không sửa.

Xuất ra (docs/test/T-003-test-guide.md/§5/D2):

```text
<out>\
  manifest.json
  plc\PLC_1\blocks\OB1.xml
  plc\PLC_1\blocks\FB_Motor.xml
  plc\PLC_1\blocks\FB_Valve.xml
  plc\PLC_1\blocks\FC_Calc.xml
  plc\PLC_1\blocks\DB_Config.xml
  plc\PLC_1\blocks\DB_Alarm.xml
  plc\PLC_1\blocks\DB_Motor_Inst.xml
  plc\PLC_1\blocks\DB_Valve_Inst.xml
  plc\PLC_1\types\UDT_Motor.xml
  plc\PLC_1\tags\Tags_Default.xml
```

## Sự thật đã xác nhận (D1)

Đo trên máy anh Tiến ngày 2026-12-10, đã ghi vào
docs/test/T-003-test-guide.md/§11.6:

| Mục | Kết quả |
|---|---|
| TIA Portal | V21.0 (bản gốc), 21.0.0.0, FileVersion 2100.0.121.1 |
| DLL Openness | `C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\` — `Siemens.Engineering.Base.dll` 1.469 KB + `Siemens.Engineering.Step7.dll` 495 KB, File version cả hai **2100.0.121.1** |
| SimaticML .xsd | **Không thấy** (tìm `*SimaticML*.xsd` đệ quy dưới `Portal V21\`) — kết quả hợp lệ, parser sau này dựa vào file XML thật |
| Nhóm Windows | Tài khoản đã trong nhóm `Siemens TIA Openness` (xác nhận ở X-006) |
| .NET SDK | **Không có** (`dotnet --list-sdks` trống) — build bằng `csc.exe` của .NET Framework 4.8 như console T-002 |

## Build (trên máy Windows)

Không cần .NET SDK. Chạy trong thư mục chứa `VcsTiaExport.cs`:

```bat
build.bat
```

`build.bat` dùng `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`
với `/langversion:5 /platform:x64 /target:exe`, và tham chiếu 2 DLL
Siemens bằng `/reference:` (đường dẫn mặc định là thư mục ở bảng trên;
đặt biến môi trường `TIA_PUBLICAPI_DIR` nếu TIA cài ở chỗ khác).

**Về Copy Local: False** — `csc.exe` không bao giờ copy assembly được
tham chiếu vào thư mục đầu ra, nên `/reference:` ở đây đã là Copy Local:
False theo bản chất. Build **không** copy DLL Siemens vào repo hay vào
thư mục exe. File `.exe` và DLL Siemens **không được commit vào repo**.

## Chạy

Điều kiện trước khi chạy: Phần B' xong (project `VCS_S3_Openness_V21`
đã tạo, đủ 10 đối tượng, compile 0 lỗi, đã lưu), TIA đang **Offline**
(xem dưới).

```powershell
cd Z:\PLC\VCS-tests\VCS_S3_Export_Console
.\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21 > ket-qua-s3-v21.txt 2>&1
```

Kiểm tra môi trường trước mà không mở project (khuyên chạy trước một
lần, theo docs/test/T-003-test-guide.md/§5/D2 bước 1):

```powershell
.\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21 --dry-run > ket-qua-s3-v21-dryrun.txt 2>&1
```

Sau khi chạy xong, mở `ket-qua-s3-v21.txt`, xem dòng cuối: **PASS**
hay **FAIL**, và đếm file `.xml` trong `Z:\PLC\VCS-tests\VCS_S3_Export_V21`
— phải đủ **10**. Gửi em toàn bộ file `ket-qua-s3-v21.txt` +
`manifest.json` + 10 file `.xml` (xem docs/test/T-003-test-guide.md/§7/Phần F).

> Lưu ý: file `.txt` do PowerShell `>` tạo ra là **UTF-16LE** — em đọc
> được, anh cứ gửi nguyên file.

## Lần đầu chạy: hộp thoại cấp quyền Openness

Lần đầu chạy, TIA V21 có thể hiện hộp thoại hỏi cấp quyền truy cập
Openness — bấm **Allow / Yes** (chỉ hỏi 1 lần; từ V21 firewall key đổi
thành `AllowList`, app chỉ cần phê duyệt một lần cho mọi version ≥ V21
— xem docs/test/T-003-test-guide.md/§11.4). Nếu bấm nhầm Deny thì vào
TIA → Options → Settings → (mục Openness/quyền) cho phép lại, hoặc báo
em.

## TIA phải Offline, đúng tài khoản

- **TIA phải đang Offline.** Exporter không xuất được khi TIA online;
  nếu phát hiện TIA online thì dừng ngay với lỗi `TIA-E010` ("chuyển
  TIA sang Offline rồi chạy lại") — xem docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2.
- **Chạy bằng đúng tài khoản Windows đã vào nhóm `Siemens TIA Openness`.**
  Nếu báo lỗi quyền truy cập (access denied / unauthorized), 99% là do
  nhóm — làm lại docs/test/T-003-test-guide.md/§2/A2, đăng xuất / đăng
  nhập lại Windows rồi chạy lại.

## Chương trình làm gì, theo thứ tự nào

1. **Kiểm tra môi trường:** tiến trình x64, DLL có đúng chỗ không,
   FileVersion (kỳ vọng 2100.0.121.1 — khác thì chỉ cảnh báo, vẫn chạy
   tiếp và ghi đúng số bản vào log).
2. **Gắn vào TIA đang chạy nếu có, không thì mở không giao diện**
   (`WithoutUserInterface`) — docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2.
   Nếu TIA đang chạy nhưng không mở project của mình, hoặc có nhiều hơn
   một tiến trình TIA, chương trình **dừng và báo rõ** thay vì đoán
   (xem [Giới hạn đã biết của v4](#giới-hạn-đã-biết-của-v4)).
3. **Tìm PLC `PLC_1` và đối tượng phần mềm PLC**: duyệt **đệ quy**
   toàn bộ cây thiết bị của từng station (`Device.Items`, rồi
   `DeviceItem.Items` của từng item, tối đa 10 tầng) để tìm CPU
   DeviceItem tên `PLC_1` ở bất kỳ độ sâu nào (v3 — v2 chỉ quét một
   tầng và chỉ thấy rack `Rail_0`; v1 so nhầm `Device.Name`, vốn là
   tên station; xem VERIFY-T3X-02). Log in toàn bộ cây với thụt đầu
   dòng theo độ sâu. Nhiều node trùng tên `PLC_1` → dừng và nêu rõ
   từng station + đường dẫn đầy đủ tới item trùng, không đoán.
   Sau đó lấy đối tượng phần mềm PLC từ CPU item đã khớp bằng
   `GetService<SoftwareContainer>()` + `.Software` (v5 kế thừa v4 — v3 tìm bằng
   cách quét `BlockGroup` trên cây thiết bị và đã chứng minh là sai;
   xem VERIFY-T3X-03), rồi duyệt đệ quy nhóm block
   (`BlockGroup.Groups`) để tìm 8 block.
4. **Kiểm tra online** (nếu đọc được — xem VERIFY-T3X-07 dưới đây);
   online thì dừng với `TIA-E010`.
5. **Xuất từng đối tượng** bằng `PlcBlock.Export(FileInfo, ExportOptions)`
   ra SimaticML XML (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2).
6. **Chỉ-đọc tuyệt đối:** không gọi Save / Import / Download / Compile.
   Project mở không giao diện được đóng **không lưu** khi xong; TIA
   đang chạy sẵn thì **không đóng**.
7. **Block know-how protected hoặc không xuất được → bỏ qua + ghi vào
   manifest** (`TIA-W010`), không bao giờ cố vượt bảo vệ
   (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2). v5 không đoán trước
   block nào bị bảo vệ bằng một cờ chưa xác minh — nó dựa vào việc
   `Export` ném lỗi, và ghi đúng thông báo lỗi đó vào manifest. Đây
   chính là hành vi mà phép thử E9 tùy chọn (tạo `FB_Protected`) sẽ
   kiểm chứng.
8. **Ghi `manifest.json`** (xem dưới) và **in toàn bộ log ra màn hình**.

## Mã thoát và dòng kết quả

| Mã thoát | Ý nghĩa |
|---|---|
| 0 | Đủ 10/10 file (hoặc `--dry-run` kiểm tra xong, không lỗi) |
| 1 | Chạy xong nhưng thiếu file (< 10), hoặc một bước fail (vd TIA không mở project của mình, CPU item `PLC_1` không có trong station nào, `TIA-E010`) |
| 2 | Sai tham số dòng lệnh, hoặc **bootstrap** fail: không load được DLL, không bind được một member Siemens bắt buộc — log sẽ ghi đúng tên member thiếu |

Dòng cuối của log luôn là `overall: PASS` hoặc `overall: FAIL`
(kèm số file, số lỗi, số cảnh báo). Nếu thấy `[FAIL] BOOT ... not
found: ...`, đó là tín hiệu binding sai — gửi nguyên file log về, kèm
TIA Openness Function Manual nếu có, đừng sửa bừa.

## manifest.json

Theo docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.3:

```json
{
  "exporterVersion": "1.4.0",
  "tiaVersion": "V21",
  "exportedAtUtc": "2026-12-10T10:00:00Z",
  "project": { "name": "VCS_S3_Openness_V21", "path": "Z:\\PLC\\VCS-projects\\..." },
  "plc": { "name": "PLC_1", "type": "...", "orderNumber": "...", "firmware": "..." },
  "options": { "plc": "PLC_1", "project": "Z:\\PLC\\VCS-projects\\...", "dryRun": false },
  "files": [
    { "path": "plc/PLC_1/blocks/OB1.xml", "sha256": "...", "kind": "block",
      "blockType": "...", "language": "LAD", "name": "OB1", "number": 1 }
  ],
  "skipped": [ { "name": "...", "reason": "TIA-W010: ..." } ],
  "warnings": [ "..." ]
}
```

- `path` trong `files[]` là đường dẫn **tương đối** so với thư mục `--out`,
  dùng `/` (tất định, không lộ đường dẫn máy).
- `sha256` tính trên nội dung đã **chuẩn hóa: bỏ BOM, LF** (CRLF → LF)
  rồi hash UTF-8 không BOM (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.3).
  File XML nguồn UTF-16 (nếu TIA xuất UTF-16) được giải mã rồi mới chuẩn hóa.
- `blockType` là **tên CLR verbatim** của đối tượng (dữ liệu thật, không
  phải khẳng định); `language` / `number` đọc best-effort từ đối tượng,
  `null` nếu không đọc được (xem VERIFY-T3X-08).
- `plc.ip` **không có** trong manifest v5 — spec đánh dấu tùy chọn
  (`ip?`), v5 không đoán API đọc IP.

## Câu hỏi mở VERIFY (chưa kiểm chứng)

Tên API trong spec/guide chỉ có: `TiaPortal`, `GetProcesses()`,
`Attach`, `WithoutUserInterface`, `PlcBlock.Export(FileInfo,
ExportOptions)`, `BlockGroup.Groups`, `PlcType`, `PlcTagTable`,
`ExportOptions`, `TypeIdentifier`. Mọi tên khác dưới đây là **chưa kiểm
chứng** — v5 bind thử từng tên, log `[BIND]` từng lần thử, và fail
LOUDLY kèm tên member nếu thiếu. **Đã xác nhận bằng các lần chạy ngày
2026-12-11** (xem [Trạng thái](#trạng-thái)): T3X-01 ĐÃ XÁC NHẬN;
T3X-02 ĐÃ XÁC NHẬN (lần chạy v3 11:46: cây đệ quy 9 node, CPU `PLC_1`
ở `station/Rail_0/PLC_1`); T3X-03 ĐÃ XÁC NHẬN (lần chạy v4 11:55:
`GetService<SoftwareContainer>` → `.Software` = `PlcSoftware`);
T3X-05 SỬA LẠI (container bảng tag là `TagTableGroup`, không phải
`TagTables`/`PlcTagTables` — xem hàng đó); OB1 trong TIA tên là
`Main` (Number=1, kiểu OB) — xem hàng T3X-04. Các mục còn lại vẫn
chờ lần chạy của v5. **Không có tên nào trong danh sách này được tuyên
bố là đúng trước khi chạy.**

| # | Nội dung | Cách v5 xử lý nếu sai |
|---|---|---|
| VERIFY-T3X-01 | Enum `TiaPortalMode` + constructor `TiaPortal(TiaPortalMode)` + `Projects.Open(FileInfo)` để mở project không giao diện — **ĐÃ XÁC NHẬN** (chạy lần 3, 2026-12-11 11:20: dry-run PASS, mở project headless OK) | Đã bind được; nếu bản TIA khác thiếu → bootstrap fail, exit 2, ghi đúng tên thiếu |
| VERIFY-T3X-02 | `TiaPortal.Projects`, `Project.Devices`, `Device.Items`, `DeviceItem.Items`, thuộc tính `Name` — **ĐÃ XÁC NHẬN 2026-12-11** (lần chạy v3 11:46: cây đệ quy 9 node, CPU `PLC_1` tìm thấy ở `station/Rail_0/PLC_1`). Lịch sử tinh chỉnh: `Project.Devices` là các **station**; `Device.Name` là tên **station** (chạy lần 3 liệt kê `S7-1500/ET200MP station_1` trong khi cây project hiện `PLC_1 [CPU 1511-1 PN]` — tên PLC_1 đặt đúng từ lúc tạo project). Tên PLC (`PLC_1`) là `Name` của CPU DeviceItem bên trong station; TIA đặt tên PLC software theo tên CPU item, không theo station (Openness `CreateWithItem(typeId, cpuItemName, stationName)`). **v2 chỉ quét một tầng `Device.Items`** — lần chạy v2 2026-12-11 11:35 chỉ thấy rack `Rail_0` ở tầng đó (`[PLC] item: "Rail_0" (Siemens.Engineering.HW.DeviceItemImpl)`) rồi FAIL. CPU là module cắm vào rack, nằm sâu hơn qua `DeviceItem.Items` (rack → module → CPU → interface...). v3 duyệt toàn bộ cây **đệ quy** (tối đa 10 tầng, chống lặp bằng so sánh tham chiếu) và tìm item tên `--plc` ở bất kỳ độ sâu nào; nhiều node trùng tên → FAIL nêu rõ từng station + đường dẫn đầy đủ; không station nào chứa → FAIL kèm toàn bộ cây đã liệt kê (thụt đầu dòng theo độ sâu) | Thiếu `Devices`/`Items`/`Name` → bootstrap fail hoặc abort kèm cây đã liệt kê; `Items` của một node không đọc được → cảnh báo + coi node đó là lá, tiếp tục node khác, cuối cùng FAIL nếu không tìm thấy PLC |
| VERIFY-T3X-03 | Lấy đối tượng phần mềm PLC từ CPU DeviceItem bằng **service** (tài liệu chính thức Siemens, "Access software target", docs.tia.siemens.cloud): `((IEngineeringServiceProvider)deviceItem).GetService<SoftwareContainer>()` rồi `.Software as PlcSoftware` — v4 resolve kiểu service bằng tên đầy đủ từ assembly đã load (`Siemens.Engineering.HW.Features.SoftwareContainer`, fallback `Siemens.Engineering.SW.PlcSoftware` qua `GetService<PlcSoftware>` trực tiếp), log `[BIND]` từng bước (kiểu service resolve được hay không, method `GetService` tìm thấy, kết quả null hay không). **ĐÃ XÁC NHẬN 2026-12-11** (lần chạy v4 11:55: `GetService<SoftwareContainer>` ở assembly `Siemens.Engineering.Base` → `.Software` = `Siemens.Engineering.SW.PlcSoftware`, xuất được 8/10). Lịch sử: cách cũ của v1–v3 (quét cấu trúc đệ quy tìm DeviceItem hoặc thuộc tính của nó có thuộc tính `BlockGroup`) đã **chứng minh là SAI** — lần chạy v3 11:46 tìm thấy CPU rồi vẫn FAIL vì không DeviceItem nào expose `BlockGroup`. Nếu `BlockGroup` trên software đã lấy được mà không bind thì đó là mục mới (T3X-03b) — bước xuất fail rõ kèm tên | Cả hai đường đều fail → bootstrap fail, exit 2, kèm danh sách: kiểu service resolve được hay không, các method tên `GetService` tìm thấy trên kiểu của item, exception đầy đủ |
| VERIFY-T3X-04 | `BlockGroup.Blocks` (chỉ `Groups` là có trong spec). **OB1 trong TIA tên là `Main`** (Number=1, kiểu `.NET` `OB`) — lần chạy v4 11:55 skip OB1 vì chỉ tìm tên `"OB1"`. v5 tìm OB1 theo thứ tự: tên `"OB1"` → block kiểu OB có Number==1 (ưu tiên tên `Main` trong số đó) → Number==1 + tên `Main` → tên `Main`; log `[BIND]` rõ block nào đã khớp (Name + Number + kiểu đầy đủ). **Number==1 một mình KHÔNG đủ**: manifest v4 cho thấy `FB_Motor` (FB), `FC_Calc` (FC) và `DB_Config` (GlobalDB) đều có Number 1, nên bước OB bắt buộc phải kiểm tra kiểu OB. Không tìm thấy cả 4 cách → skip với lý do liệt kê các block thực sự tìm thấy | Không có → cảnh báo + chỉ quét `Groups` (thường sẽ ra 0 block → fail ở bước xuất) |
| VERIFY-T3X-05 | Nơi chứa UDT: `PlcTypes` / `PlcTypeGroup` / `TypeGroup`; nơi chứa bảng tag: **`TagTableGroup`** (kiểu `PlcTagTableSystemGroup`) trên `PlcSoftware`, các bảng nằm trong composition `TagTables` của group đó. **SỬA LẠI 2026-12-11**: v4 thử `TagTables` / `PlcTagTables` trực tiếp trên software object — lần chạy v4 11:55 chứng minh cả hai đều **SAI** (`BOOT no tag table container found`). v5 liệt kê mọi bảng tag trong group ra log rồi tìm bảng tên `Tags_Default` | Không có thuộc tính `TagTableGroup` → v5 log mọi thuộc tính của `PlcSoftware` chứa `"Tag"` rồi bootstrap fail, exit 2, ghi đúng tên đã thử; group có nhưng không có bảng `Tags_Default` → skip với lý do liệt kê các bảng thực sự tìm thấy |
| VERIFY-T3X-06 | `Export(FileInfo, ExportOptions)` có trên đối tượng `PlcType` / `PlcTagTable` không (spec chỉ nêu cho block) | Không có → bootstrap fail, exit 2, ghi đúng tên kiểu + phương thức thiếu |
| VERIFY-T3X-07 | Phát hiện online bằng thuộc tính boolean `IsOnline` (trên software object, rồi trên device) | Không có → cảnh báo + chạy tiếp; TIA online thì các lệnh xuất sẽ fail và log sẽ thấy |
| VERIFY-T3X-08 | Thuộc tính metadata `Name` / `Number` / `ProgrammingLanguage` (tên lấy từ thuộc tính XML ở guide §6/E2, chưa xác nhận là member .NET); `Type` / `TypeIdentifier` / `FirmwareVersion` cho thông tin phần cứng; `[STAThread]` trên `Main` | Không đọc được → ghi `"unknown"` / `null` + cảnh báo, không fail cả lần chạy |
| VERIFY-T3X-09 | Tên value `"Path"` trong registry key Openness ở guide §11.1 (guide chỉ nêu key, không nêu tên value) | Registry chỉ là fallback; đường dẫn chính là thư mục đã xác nhận bằng ảnh chụp |
| VERIFY-T3X-10 | `ExportOptions` tạo được bằng constructor không tham số (v5 suy ra kiểu options từ chính chữ ký của `Export`) | Không tạo được → bootstrap fail, exit 2 |

Thiết kế này cố tình theo mẫu console T-002 v5: **fail LOUDLY, không
fail im lặng**. Mọi chỗ v5 "đoán" đều có tên VERIFY-T3X-nn, đều log
đường đã thử, và đều có fallback an toàn (cảnh báo + chạy tiếp, hoặc
dừng kèm hướng sửa).

## Giới hạn đã biết của v5

- **v4 thử sai tên property của container bảng tag (`TagTables` /
  PlcTagTables) — SAI** (lần chạy v4 2026-12-11 11:55 chứng minh cả
  hai đều không có trên `PlcSoftware`); đã sửa ở v5 bằng
  `TagTableGroup` (xem VERIFY-T3X-05). Thư mục v4 được giữ nguyên làm
  bằng chứng, không sửa.

- **v4 tìm OB1 bằng tên `"OB1"` — SAI** (TIA đặt tên OB1 là `Main`,
  Number=1, kiểu OB; lần chạy v4 11:55 skip OB1); đã sửa ở v5 bằng
  OB + Number==1, fallback tên `Main` (xem VERIFY-T3X-04).

- **v3 tìm phần mềm PLC bằng quét `BlockGroup` trên cây thiết bị —
  SAI** (lần chạy v3 2026-12-11 11:46 chứng minh không DeviceItem nào
  expose `BlockGroup`); đã sửa ở v4 bằng `GetService<SoftwareContainer>()`
  + `.Software` (xem VERIFY-T3X-03). Thư mục v3 được giữ nguyên làm
  bằng chứng, không sửa.

- **v1 tìm PLC bằng `Device.Name` — SAI** (tên station, không phải tên
  PLC); đã sửa ở v2 bằng cách quét `Device.Items`, rồi ở v3 bằng cách
  duyệt cây **đệ quy** (xem VERIFY-T3X-02). Thư mục v1/v2 được giữ
  nguyên làm bằng chứng, không sửa.

- **v2 chỉ quét một tầng `Device.Items` — SAI** (tầng đó chỉ có rack
  `Rail_0`; CPU nằm sâu hơn qua `DeviceItem.Items`); đã sửa ở v3 bằng
  duyệt cây đệ quy tối đa 10 tầng (xem VERIFY-T3X-02).

- **Nhiều tiến trình TIA cùng chạy → fail.** v5 không chọn bừa tiến
  trình nào để attach; chỉ để một TIA chạy, hoặc đóng hết TIA để
  exporter tự mở project không giao diện.
- **TIA đang chạy nhưng mở project khác → fail** (kèm danh sách project
  đang mở nếu đọc được). Hãy mở đúng project trong TIA rồi chạy lại,
  hoặc đóng TIA.
- **Không có cờ `--attach` / `--project` riêng** như spec §8.2 — v5 tự
  chọn attach-nếu-có / mở-không-giao-diện-nếu-không, theo đúng
  docs/test/T-003-test-guide.md/§5/D2.
- **Không có `--compile`, `--include`, `--blocks`, `--json`** (spec
  §8.2). v5 luôn xuất đúng 10 đối tượng mẫu, luôn chỉ-đọc (compile
  mặc định tắt theo spec; v5 không cài đặt cờ bật compile).
- **Không đọc IP của PLC** vào manifest (spec để tùy chọn).
- **Không tự động hóa gì thêm** (không tạo project, không tải xuống,
  không sửa block — docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.5).

## Xử lý lỗi thường gặp

| Triệu chứng | Làm gì |
|---|---|
| `[FAIL] BOOT ... not found: ...` | Gửi nguyên file log về + TIA Openness Function Manual (nếu có). Đây là tín hiệu binding sai (VERIFY-...), đừng sửa bừa. |
| `PLC device "PLC_1" not found` / `No station contains a CPU DeviceItem named "PLC_1"` | Bản **v1** so nhầm `Device.Name` (tên station); bản **v2** chỉ quét một tầng `Device.Items` (chỉ thấy rack `Rail_0`) — đã sửa ở **v3** (duyệt cây đệ quy); chạy lại bằng bản v5 trong thư mục `docs/test/T-003/v5/`. Nếu v5 vẫn báo lỗi này thì gửi nguyên file log về — log v5 in toàn bộ cây device/item (thụt đầu dòng theo độ sâu) đã liệt kê. |
| `PLC software object not found ... (VERIFY-T3X-03)` | Bản **v3** tìm phần mềm bằng cách quét `BlockGroup` trên cây thiết bị — đã chứng minh là SAI (lần chạy v3 11:46); đã sửa ở **v4** (`GetService<SoftwareContainer>()` + `.Software`, fallback `GetService<PlcSoftware>()`) và **ĐÃ XÁC NHẬN** ở lần chạy v4 11:55. Chạy lại bằng bản v5; nếu vẫn báo lỗi này thì gửi nguyên file log về — log v5 in rõ kiểu service resolve được hay không và các method `GetService` tìm thấy. |
| `SKIP OB1: not found in the project` | Bản **v4** chỉ tìm block tên `"OB1"` — TIA đặt tên OB1 là `Main` (Number=1, kiểu OB). Đã sửa ở **v5** (OB + Number==1, fallback tên `Main`); chạy lại bằng bản v5 trong thư mục `docs/test/T-003/v5/`. Nếu v5 vẫn skip OB1 thì gửi nguyên file log về — log v5 in rõ block nào đã khớp hoặc danh sách block thực sự tìm thấy. |
| `BOOT no tag table container found ... (VERIFY-T3X-05)` | Bản **v4** thử sai tên property (`TagTables` / `PlcTagTables`) — tên đúng là `TagTableGroup` trên `PlcSoftware`. Đã sửa ở **v5**; chạy lại bằng bản v5. Nếu v5 vẫn báo lỗi này thì gửi nguyên file log về — log v5 in mọi thuộc tính của `PlcSoftware` chứa `"Tag"`. |
| `SKIP Tags_Default: not found in the project` | `TagTableGroup` có nhưng không có bảng tên `Tags_Default` — đọc lý do skip trong log/manifest, trong đó liệt kê các bảng tag thực sự tìm thấy. Nếu project mẫu chưa tạo bảng này thì làm lại guide §3/Phần B (tạo bảng tag `Tags_Default`), compile lại, lưu project, chạy lại exporter. |
| `TIA-E010` (TIA đang online) | Chuyển TIA sang **Offline** rồi chạy lại. |
| Access denied / unauthorized | Tài khoản chưa vào nhóm `Siemens TIA Openness`, hoặc chưa đăng nhập lại Windows sau khi thêm nhóm — làm lại guide §2/A2. |
| `Attach` fail / project đang bị khóa | Đóng hết TIA, kiểm tra Task Manager còn tiến trình TIA không, rồi chạy lại (xem guide §8). |
| Một object bị SKIP với `TIA-W010` | Đọc đúng thông báo lỗi trong log/manifest. Nếu là block know-how protected thì bỏ qua là **đúng** — các file khác vẫn xuất đủ. Nếu không phải, gửi log về. |
| Một object bị SKIP vì "not found in project" | Project mẫu thiếu đối tượng đó — đối chiếu lại guide §3/Phần B (B1–B10), compile lại, lưu project, chạy lại exporter. |
| `csc.exe not found` khi build | Máy cần .NET Framework 4.x 64-bit. Máy T-003 có .NET Framework 4.8.1 — kiểm tra đúng đường dẫn trong `build.bat`. |
| DLL `FileVersion` khác 2100.0.121.1 | Chỉ là cảnh báo — ghi đúng số bản anh thấy vào log gửi em; đừng tự sửa `build.bat` để "cho khớp". |

## Ghi chú về commit (build.bat và CRLF)

`build.bat` **phải giữ CRLF** — `cmd.exe` không chạy được file `.bat`
LF (bài học 2026-12-01: lỗi `"installed. was unexpected at this time"`).
`.gitattributes` hiện chỉ có dòng giữ CRLF cho
`docs/test/T-002/*/build.bat`; **trước khi commit file này, thêm dòng
tương tự cho `docs/test/T-003/*/build.bat`** (giữ nguyên mẫu T-002),
nếu không git sẽ chuẩn hóa file về LF lúc commit. (v5 này chưa commit —
chỉ ghi file vào `docs/test/T-003/v5/`; v1 đã commit ở c334ba8, v2 đã
commit ở 9e0dae2, v3 và v4 chưa commit.)

## Trạng thái

**v5 — CHƯA CHẠY, CHƯA BIÊN DỊCH ở đâu cả.** Code được viết trên VM
Linux không có `csc.exe` / .NET Framework / DLL Siemens, nên không thể
biên dịch hay chạy thử tại đây. Lần chạy đầu tiên của v5 trên máy
Windows của anh Tiến — build bằng `build.bat` rồi chạy lệnh ở mục
[Chạy](#chạy) — chính là một phần của T-003 §11.4.

**Bằng chứng từ các lần chạy ngày 2026-12-11** (log
`ket-qua-s3-v21*.txt`, đã ghi vào docs/test/T-003-test-guide.md/§11.6):

| Lần chạy | Kết quả |
|---|---|
| 1, 11:05 | FAIL 0/10 — build OK, DLL 2100.0.121.1, core binding OK; token user `NDT-VMWARE\ducti` không có nhóm `Siemens TIA Openness` (dry-run FAIL + Attach `EngineeringSecurityException`); sửa bằng đăng xuất/đăng nhập lại Windows |
| 2, 11:15 | FAIL 0/10 — quyền nhóm ĐÃ THÔNG, Attach thành công; dừng ở `BOOT cannot read the Path of the open projects (VERIFY-T3X-02)` — đóng hẳn TIA rồi chạy lại để mở headless |
| 3, 11:20 | FAIL 0/10 — dry-run PASS, mở project headless OK (**T3X-01 ĐÃ XÁC NHẬN**); dừng ở `PLC device "PLC_1" not found` — v1 liệt kê Devices found: `S7-1500/ET200MP station_1` trong khi cây project hiện `PLC_1 [CPU 1511-1 PN]` → v1 hiểu sai `Device.Name` (tên station), v2 sửa lại |
| v2, 11:35 | FAIL 0/10 — dry-run PASS; dừng ở `No station contains a CPU DeviceItem named "PLC_1"` — v2 chỉ quét một tầng `Device.Items` và chỉ thấy rack `Rail_0` (`Siemens.Engineering.HW.DeviceItemImpl`); CPU `PLC_1` nằm sâu hơn qua `DeviceItem.Items` → v3 duyệt cây đệ quy |
| v3, 11:46 | FAIL 0/10 — dry-run PASS; **T3X-02 ĐÃ XÁC NHẬN** (cây đệ quy 9 node, CPU `PLC_1` tìm thấy ở `station/Rail_0/PLC_1`, các item con: `Card reader/writer_1`, `CPU display_1`, `OPC UA_1`, `PROFINET interface_1` → `Port_1`, `Port_2`); dừng ở `PLC software object not found ... (VERIFY-T3X-03)` — không DeviceItem nào expose `BlockGroup` → v4 lấy phần mềm qua `GetService<SoftwareContainer>()` |
| v4, 11:55 | **8/10 FILE** — dry-run PASS; **T3X-03 ĐÃ XÁC NHẬN** (`GetService<SoftwareContainer>` ở assembly `Siemens.Engineering.Base` → `.Software` = `Siemens.Engineering.SW.PlcSoftware`); xuất được FB_Motor, FB_Valve, FC_Calc, DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst, UDT_Motor; manifest.json đã ghi; cả 8 file đều là XML well-formed, root `<Document>`, `<Engineering version="V21"/>`, sha256 (bỏ BOM, CRLF→LF) khớp manifest 8/8. Thiếu 2: (1) OB1 — project có block tên `Main` (chính là OB1, Number=1), exporter v4 chỉ tìm tên `"OB1"` nên skip; (2) `Tags_Default` — v4 thử sai tên property (`TagTables`/`PlcTagTables`), tên đúng là `TagTableGroup` trên `PlcSoftware`. v5 sửa cả hai |

Chạy v5 xong, gửi em toàn bộ file `ket-qua-s3-v21.txt` +
`manifest.json` + 10 file `.xml` (xem docs/test/T-003-test-guide.md/§7/Phần F).
