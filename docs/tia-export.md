# tia-export — Hướng dẫn `vcs-tia-export` (xuất SimaticML chỉ-đọc từ TIA Portal)

## Mục lục

- [1. Công cụ làm gì](#1-công-cụ-làm-gì)
- [2. Yêu cầu trên máy Windows](#2-yêu-cầu-trên-máy-windows)
- [3. Build](#3-build)
- [4. Chạy](#4-chạy)
- [5. Đầu ra và manifest](#5-đầu-ra-và-manifest)
- [6. Mã thoát và mã chẩn đoán](#6-mã-thoát-và-mã-chẩn-đoán)
- [7. Checklist live T3 (nghiệm thu trên rig thật)](#7-checklist-live-t3-nghiệm-thu-trên-rig-thật)
- [8. Giới hạn đã biết (chưa chứng minh)](#8-giới-hạn-đã-biết-chưa-chứng-minh)

> Spec: docs/specs/M5-plcsim-s7-simaticml-spec.md/§8;
> docs/specs/version-framework-spec.md/§5;
> plan: docs/plans/P5.6-plan.md (duyệt 2026-12-13, tier C A/A/A).
> Mã nguồn: `tools/tia-export/` (Core thuần C# 5 + adapter Openness
> reflection). Prototype tiền thân T-003 v5 đã PASS 10/10 trên rig V21
> thật 2026-12-11 (docs/facts/simaticml-v21.md).

## 1. Công cụ làm gì

`vcs-tia-export-v21.exe` xuất **chỉ-đọc** toàn bộ block / UDT / bảng tag
liệt kê được trong một PLC của dự án TIA Portal thành SimaticML XML +
`manifest.json`, để importer P5.7/P5.8 (`vcs tia import`) đọc lại.
Không Save, không Import, không Download, không Compile — mở headless
thì đóng không lưu, attach vào TIA đang chạy thì không đóng TIA.

Một binary một version (VF-5.1): bản V21 là bản ship + nghiệm thu live;
`vcs-tia-export-v19.exe` build được nhưng **UNVERIFIED** (OQ-449) —
chưa tuyên bố hỗ trợ V19 cho tới khi chạy thử trên rig V19 thật.
`--tia-version` lệch bản build → lỗi exit 2 nêu đúng exe cần dùng,
không nạp DLL version khác im lặng.

## 2. Yêu cầu trên máy Windows

- TIA Portal đúng version của exe (pin hiện tại: **TIA V21.0 base
  21.0.0.0**; PLCSIM Advanced V8.0 Update 1 không cần cho exporter).
- Tài khoản Windows thuộc nhóm **`Siemens TIA Openness`** (thêm trong
  `lusrmgr.msc`, rồi **đăng xuất/đăng nhập lại** để token nhận nhóm).
- TIA ở chế độ **Offline** khi xuất (exporter không tự ngắt online;
  phát hiện online thì dừng `TIA-E010`).
- Lần chạy đầu TIA có thể hiện hộp thoại xin cấp quyền Openness —
  chọn Allow/Yes (hỏi một lần).
- DLL Openness nằm ở thư mục cài TIA
  (`C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\`
  với V21); đặt biến môi trường `TIA_PUBLICAPI_DIR` nếu cài chỗ khác.
  DLL Siemens **không** nằm trong repo và không cần lúc build.
- Đường dẫn máy hiện tại: repo `Z:\PLC\VCS`, project
  `Z:\PLC\VCS-projects`, test/kết quả `Z:\PLC\VCS-tests`.

## 3. Build

Không cần .NET SDK, không cần DLL Siemens lúc build (adapter bind
Openness bằng reflection lúc chạy):

```bat
cd Z:\PLC\VCS\tools\tia-export
build.bat
```

→ `vcs-tia-export-v21.exe` (x64, .NET Framework 4.8, C# 5, một file).
`build.bat v19` build bản V19 UNVERIFIED. Máy có dotnet SDK:
`dotnet build tools/tia-export/VCS.TiaExport -c Release`
(thêm `-p:TiaExportVersion=19` cho bản V19).

## 4. Chạy

Kiểm tra môi trường trước (nhóm quyền, DLL, tiến trình TIA, file
project — không mở project):

```bat
.\vcs-tia-export-v21.exe --tia-version 21 --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_TiaExport_P56 --dry-run > ket-qua-p56-dryrun.txt 2>&1
```

Xuất thật (TIA Offline):

```bat
.\vcs-tia-export-v21.exe --tia-version 21 --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_TiaExport_P56 > ket-qua-p56.txt 2>&1
```

CLI đầy đủ (`--help` in cùng nội dung):

```text
vcs-tia-export-v21 --tia-version 21 (--attach [--pid N] | --project <file.ap21>)
                   --plc "PLC_1" --out <dir>
                   [--include blocks,types,tags,sources,hw]   (mặc định blocks,types,tags)
                   [--blocks "FB_*,OB1"] [--skip-protected] [--json] [--dry-run]
```

- Không `--attach`/`--project` tường minh: giữ hành vi đã chứng minh
  của prototype — attach nếu TIA đang chạy đúng project đó, không thì
  mở headless; nhiều tiến trình TIA → dừng báo rõ (dùng
  `--attach --pid N` để chọn, pid in trong log).
- `--attach` không kèm `--project`: dùng project đang mở duy nhất;
  nhiều project đang mở → dừng, nêu tên từng project.
- `--blocks` lọc block theo glob tên (không phân biệt hoa/thường);
  mẫu `OB1` khớp block OB Number 1 (thường tên `Main`). Mẫu không khớp
  block nào → exit 1 + liệt kê tên đã thấy.
- `--include sources`: nguồn `.scl` chưa xuất được (API
  `GenerateSource` chưa chứng minh — chưa hỗ trợ theo docs/OWNER-INBOX.md/D-015 quyết A 2026-12-17, docs/open-questions.md/OQ-453 đã đóng): từng block vào
  `skipped[]` kèm lý do + warning, exit 1, không ghi file giả.
  `--include hw`: chỉ metadata CPU vào manifest `plc{}`, không file
  hardware riêng ở P5.6.
- `--skip-protected`: chấp nhận để tương thích spec; hành vi **luôn**
  là bỏ qua + `TIA-W010` kể cả khi không có cờ.
- `--compile`: **chưa hỗ trợ — bị từ chối exit 2** (API chưa chứng minh, đổi trạng thái
  project; docs/OWNER-INBOX.md/D-015 quyết A 2026-12-17). Compile trong TIA rồi xuất lại.
- `--json`: tóm tắt máy đọc được ra stdout, log người đọc sang stderr;
  không có cờ này log ra stdout, dòng cuối `overall: PASS/FAIL`.

## 5. Đầu ra và manifest

```text
<out>/
  manifest.json
  plc/<PLC>/blocks/<group...>/<Block>.xml
  plc/<PLC>/types/<UDT>.xml
  plc/<PLC>/tags/<Table>.xml
```

Tên file là tên thật của đối tượng (`Main.xml`, không phải `OB1.xml`);
ký tự không hợp lệ cho tên file Windows thay bằng `_` kèm warning ghi
tên gốc; hai đối tượng trùng tên file sau chuẩn hóa → exit 1 nêu cả
hai, không ghi đè. Thứ tự xuất tất định theo đường dẫn.

`manifest.json` schema v2 (OQ-450): `schemaVersion: 2`,
`exporterVersion`, `tiaVersion`, `exportedAtUtc`, `project.name`
(không ghi đường dẫn tuyệt đối), `plc{name,type,orderNumber,firmware}`
(`"unknown"` + warning khi chưa đọc được — O-002), `options` echo đầy
đủ CLI (đường dẫn tuyệt đối rút thành tên file/thư mục),
`files[]{path,sha256,kind,blockType,language,name,number}` với
`sha256` trên nội dung chuẩn hóa (bỏ BOM, LF), `skipped[]{name,kind,
reason}`, `warnings[]`. Importer chỉ đọc `tiaVersion` /
`exporterVersion` / `exportedAtUtc` / `files[].path+sha256` nên vòng
kín export → import không đổi.

## 6. Mã thoát và mã chẩn đoán

| Mã thoát | Nghĩa |
|---|---|
| 0 | Xuất xong mọi đối tượng đã chọn (skipped do `TIA-W010` vẫn 0), hoặc `--dry-run` đạt |
| 1 | Chạy dở/thiếu: không thấy PLC, `--blocks` không khớp, trùng tên file, `--include sources`, `TIA-E010` |
| 2 | Sai tham số/bootstrap: `--tia-version` lệch build, `--compile`, không load được DLL, thiếu member Openness bắt buộc (log `[BIND]` ghi đúng tên member) |

Mã chẩn đoán (đăng ký ở DiagnosticCatalog, docs/diagnostics.md):
`TIA-E010` TIA đang online; `TIA-W010` đối tượng bị bỏ qua
(know-how protected / Export lỗi) — không bao giờ cố vượt bảo vệ.

## 7. Checklist live T3 (nghiệm thu trên rig thật)

Rig V21, project mẫu `VCS_S3_Openness_V21` (đã có sẵn):

1. Cập nhật repo ở `Z:\PLC\VCS`; vào `tools\tia-export\`, chạy
   `build.bat` → có `vcs-tia-export-v21.exe`.
2. Ghi lại thời gian sửa file `.ap21` của project mẫu (để đối chiếu
   bước 5). TIA Offline, đúng tài khoản nhóm `Siemens TIA Openness`.
3. Chạy `--dry-run` (lệnh mục 4), kỳ vọng `overall: PASS (dry-run)`;
   gửi log nếu FAIL.
4. Chạy xuất thật (lệnh mục 4). Kỳ vọng: `overall: PASS`, **10 file**
   (8 block + 1 UDT `UDT_Motor` + 1 bảng `Tags_Default`), file OB tên
   `Main.xml`, manifest `files[].name` của OB là `"Main"`,
   `schemaVersion: 2`.
5. Kiểm thời gian sửa `.ap21` không đổi (chứng minh không Save).
6. Gửi `ket-qua-p56.txt` + thư mục export; vòng kín trên VM:
   `vcs tia import --mode all` đối chiếu 26 tag symbols + golden trace
   1 scan (`Motor_Run=1, Tag_6=13, Opened=1`). Lệch bất kỳ số nào là
   dừng tìm gốc, không sửa kỳ vọng.
7. Tùy chọn, không chặn: tạo `FB_Protected` know-how protected rồi
   xuất lại — kỳ vọng 9 file + 1 skipped `TIA-W010`, exit 0. Chỉ làm
   khi tiện; không tự ý sửa project mẫu nếu không muốn.

**Kết quả live T3 2026-12-15 (rig V21, chủ sản phẩm chạy):** build
ok; `--dry-run` 09:02 +07 `overall: PASS (dry-run)` exit 0 (nhóm
`Siemens TIA Openness` PASS, DLL 2100.0.121.1); xuất thật 09:03 +07
`overall: PASS`, exported 10, skipped 0, exit 0 — 8 block + 1 UDT
`UDT_Motor` + 1 bảng `Tags_Default`, `Main.xml`, manifest
`schemaVersion: 2`, OB `files[].name` = `"Main"`; thời gian sửa
`.ap21` không đổi (không Save). Cảnh báo 4 đều là O-001/O-002 đã
biết. Vòng kín trên VM: import `--mode all` đúng **26 tag symbols**,
golden trace 1 scan khớp `Motor_Run=1, Tag_6=13, Opened=1`, faults
rỗng. Một lệch tích hợp lộ ra: CLI import chỉ đọc `*.xml` tầng trên
cùng của `--from`, chưa đọc bố cục lồng `plc/PLC_1/{blocks,types,tags}/`
của exporter — vòng kín phải làm phẳng thư mục trước khi import;
ghi docs/open-questions.md/OQ-468. Mục 7 (protected) chưa chạy,
không chặn.

## 8. Giới hạn đã biết (chưa chứng minh)

Ghi thẳng, không che (chi tiết docs/plans/P5.6-plan.md/§5,
docs/open-questions.md/OQ-452…OQ-454):

- Liệt kê toàn bộ UDT/bảng tag và nhóm lồng nhau (block/type/tag) chưa
  có mẫu thật: code đệ quy theo composition đã chứng minh + `[BIND]`
  fail loudly nếu tên composition khác; chưa đo trên project thật lớn.
- Block know-how protected chưa từng được thử thật (đường skip có sẵn,
  checklist mục 7 bước 7 là lần chứng minh đầu tiên).
- `IsOnline` chưa đọc được (O-001): exporter cảnh báo và đi tiếp,
  **không** tuyên bố đã chặn được online — Offline thủ công là bắt buộc.
- `plc.type/orderNumber/firmware` còn `"unknown"` (O-002), `plc.ip`
  vắng; log `[BIND]` dump tên property của CPU item để follow-up sửa
  bằng bằng chứng. `language` đọc từ API (dạng enum) hoặc từ XML vừa
  xuất; vẫn không có thì `null` + warning.
- Nguồn `.scl` (`GenerateSource`), trạng thái nhất quán biên dịch từng
  block, `--pid` (property pid chưa chứng minh): chưa implement/chưa
  đo — lộ ra bằng skipped/warning/lỗi rõ, không stub giả.
- Mọi hằng số V19 chưa đo trên rig thật (OQ-449): bản V19 UNVERIFIED.
