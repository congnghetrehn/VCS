# Manifest training-data — file học viên cần khi làm theo tutorial

## Mục lục

- [Cách đọc manifest này](#cách-đọc-manifest-này)
- [File fixture trong repo (đóng vào bộ kit)](#file-fixture-trong-repo-đóng-vào-bộ-kit)
- [File đã có sẵn trong repo/webapp (đóng vào bộ kit)](#file-đã-có-sẵn-trong-repowebapp-đóng-vào-bộ-kit)
- [Waiver và mục chờ phase sau](#waiver-và-mục-chờ-phase-sau)

## Cách đọc manifest này

Bộ training offline (quyết định 2026-12-25, spec ở
`docs/plans/P6.9.2.md` mục 7) gồm webapp + tutorial + project mẫu +
**training-data**: mọi file học viên phải mở/import/đối chiếu khi làm
theo tutorial, để người học không tự kiếm/tự chế file ngoài. Học bằng
kit: file nằm ở thư mục `training-data/` trong kit. Học bằng mã
nguồn: file fixture nằm ở `docs/tutorial/training-data/` trong repo,
file có sẵn nằm ở đường dẫn repo ghi trong bảng.

Mọi dữ liệu trong manifest là **tổng hợp/mẫu (synthetic)** — không dữ
liệu khách thật, không tài liệu hãng bản quyền; cần tham chiếu tài
liệu hãng thì tutorial chỉ tên tài liệu, không đóng file. Script
`check:tutorial` kiểm: mọi tham chiếu `training-data/…` trong chương
phải có dòng khai ở bảng fixture dưới đây và file phải tồn tại thật;
thiếu là đỏ. Đóng gói bộ đầy đủ + checksum ở P6.9.4.

## File fixture trong repo (đóng vào bộ kit)

| File | Chương/bước dùng | Nguồn | Định dạng | Loại |
|---|---|---|---|---|
| `training-data/ch03/io-list-mau.csv` | Chương 3 — import trọn wizard vào dự án tutorial-import | Tạo mới P6.9.2, số đã kiểm chạy thật | CSV 3 bản ghi | synthetic |
| `training-data/ch03/io-list-loi.csv` | Chương 3 bài tập — đọc diagnostic import, không commit | Tạo mới P6.9.2, diagnostic đã kiểm chạy thật | CSV 4 bản ghi, lỗi cố ý | synthetic |
| `training-data/ch06/comms.yaml` | Chương 6 bước 5 + bài tập — cấu hình gateway Modbus ví dụ, chép vào bản sao motor-interlock thành `comms/comms.yaml` | Chép nguyên bản từ `examples/scada/modbus/comms.yaml` (P6.9.2 fixer, gate yêu cầu đường kit chính xác) | YAML modbusServers, port 1502, FAULT_LAMP coil 10 | synthetic |
| `training-data/ch06/modbus-motor-interlock.generated.csv` | Chương 6 bài tập — CSV mapping kỳ vọng đối chiếu sau `comms export` | Chép nguyên bản từ `examples/scada/modbus/modbus-motor-interlock.generated.csv` | CSV mapping Modbus | synthetic |
| `training-data/ch10/alarms-mau.yaml` | Chương 10 — alarm mẫu ALM_FAULT_BC01 (đường thay thế cho Xem gợi ý) | Sinh từ gợi ý alarm của crusher, validate bằng CLI | YAML 1 alarm, 2 lớp | synthetic |
| `training-data/ch11/symbol-mau.svg` | Chương 11 — import symbol SVG sạch | Tạo mới P6.9.2 | SVG hình băng tải đơn giản | synthetic |
| `training-data/ch11/symbol-doc.svg` | Chương 11 — SVG chứa script/onclick, sanitizer phải từ chối | Tạo mới P6.9.2 | SVG lỗi cố ý | synthetic |

## File đã có sẵn trong repo/webapp (đóng vào bộ kit)

Các mục này không nằm dưới `training-data/` trong repo; chương trỏ
đường dẫn repo, bộ kit đóng kèm ở vị trí ghi ở cột cuối.

| Nội dung | Chương dùng | Nguồn trong repo | Vị trí trong bộ kit |
|---|---|---|---|
| Project mẫu crusher-sequence (63 tag) | 1–21 tuyến chính | `examples/crusher-sequence/` | `app/examples/crusher-sequence/` |
| Project mẫu hello-tags (12 tag), motor-interlock (8 tag), pid-loop (3 tag) | Bài phụ 2/6/11 | `examples/hello-tags/`, `examples/motor-interlock/`, `examples/pid-loop/` | `app/examples/…` |
| Template IO list Excel | Chương 3 | `templates/io-list-template.xlsx` | `app/templates/` |
| Ma trận C&E Excel + ce-profile | Chương 3/12 | `examples/crusher-sequence/io/CE_matrix.xlsx`, `io/ce-profile.yaml` | Theo project mẫu |
| Bindings/sequences/test mẫu crusher | Chương 5/8/13 | `examples/crusher-sequence/tests/`, `sequences/` | Theo project mẫu |
| Ví dụ comms Modbus + tag-table SCADA | Chương 6 bài phụ | `examples/scada/modbus/comms.yaml`, `examples/scada/tag-table/` | File chương 6 dùng trực tiếp đã chép vào fixture `training-data/ch06/` ở bảng trên; tag-table/uaexpert còn lại đóng kèm `training-data/ch06/` khi đóng bộ 9.4 nếu chương bổ sung bài dùng chúng |
| Pack built-in (core-equipment, core-hmi, core-reports, core-scenarios, core-sequences, core-training, core-twin + GLB synthetic, process-kit) | Chương 4/19 | Đóng theo webapp, xem Thư viện | Theo webapp |

## Waiver và mục chờ phase sau

| Nội dung | Chương | Trạng thái | Lý do / đường học viên đi |
|---|---|---|---|
| Archive rung `.zap21` mẫu | 7 | Waiver P6.9.2 | Repo không có fixture archive, sidecar rung vắng trên VM (INTAKE-E001); học viên đọc màn hình/CLI doctor + giới hạn, archive thật chờ X-009…X-012 |
| Historian CSV mẫu | 4 | Waiver P6.9.2 | Process/shadow chưa modelApproved, dữ liệu historian thật chờ X-010; chương dạy bằng màn hình + giới hạn |
| Procedure FAT mẫu, gói FAT mẫu verify + gói sửa 1 byte, reports mẫu, checklist trống | 16–18 | Chờ P6.9.3 tạo, P6.9.4 đóng bộ | Fixture chương 12–21 thuộc phase viết chương đó |
| Phụ lục diagnostic/thuật ngữ, đáp án bài tập + số kỳ vọng | Phụ lục B/C/F | Chờ P6.9.3–9.4 | Sinh từ catalog/tutorial khi nội dung đủ 0–21 |
| PDF tutorial | Toàn bộ | Chờ P6.9.4 | Sinh từ cùng nguồn Markdown khi tutorial đủ bộ |
