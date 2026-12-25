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
| `training-data/ch13/tutorial-fn01.test.yaml` | Chương 13 — test tay mẫu chép vào bản sao thành `tests/manual/tutorial-fn01.test.yaml` | Tạo mới P6.9.3, validate/chạy thật | YAML 1 test TUT-FN01-START-STOP | synthetic |
| `training-data/ch14/sets-mau.yaml` | Chương 14 — set smoke chép thành `verify/sets.yaml` trong bản sao | Tạo mới P6.9.3, gate chạy thật | YAML set theo tag smoke | synthetic |
| `training-data/ch14/verify-gate-mau.yaml` | Chương 14 — gate block + requiredSets smoke chép thành `verify/verify.yaml` | Tạo mới P6.9.3, gate pass thật | YAML cấu hình gate | synthetic |
| `training-data/ch15/checklist-san-sang-fat.md` | Chương 15 — checklist capstone điền ngoài cây định nghĩa | Tạo mới P6.9.3, kỳ vọng số crusher đã kiểm chương 13–14 | Markdown checklist | synthetic |
| `training-data/ch16/FAT-CRUSHER-TRAINING.yaml` | Chương 16–18 — procedure FAT mẫu import vào bản sao crusher, chạy phiên + đóng gói + verify | Tạo mới P6.9.3, validate/chạy thật trọn vòng CLI | YAML procedure FAT | synthetic |
| `training-data/ch16/checklist-fat-trong.md` | Chương 16 — checklist FAT trống in/chép ra giấy | Tạo mới P6.9.3 | Markdown checklist | synthetic |
| `training-data/ch20/actions.yaml` | Chương 20 bước 1–3 — chép thành `training/actions.yaml` trong bản sao motor-interlock | Tạo mới P6.9.3, validate thật | YAML 3 action start/stop/reset | synthetic |
| `training-data/ch20/model.yaml` | Chương 20 bước 1, 4–5 — mô hình đào tạo chưa duyệt | Tạo mới P6.9.3, `modelApproved: false` chủ đích | YAML model | synthetic |
| `training-data/ch20/scenarios/tutorial-motor-overload.yaml` | Chương 20 bước 1–6 — kịch bản quá tải chấm điểm | Tạo mới P6.9.3, passScore 70, rule 40/40/20 | YAML scenario training | synthetic |
| `training-data/ch20/events-mau.json` | Chương 20 bước 3 — sự kiện mẫu chấm PASS 100/100 bằng CLI | Tạo mới P6.9.3, score thật PASS 100, biến thể critical FAIL 80 | JSON sự kiện | synthetic |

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
| Gói FAT mẫu verify + gói sửa 1 byte, reports mẫu | 18 | Sinh tại chỗ P6.9.3, không commit binary | Chương 18 dạy đóng gói bằng `vcs package build` từ phiên FAT mẫu chương 17, verify ĐẠT, chép gói sửa đúng 1 byte verify LỆCH; report sinh bằng `vcs report build` — file sinh ra phụ thuộc session-id nên không đóng sẵn vào kit, kit đóng procedure + lệnh sinh |
| Phụ lục diagnostic/thuật ngữ, đáp án bài tập + số kỳ vọng | Phụ lục B/C/F | Đã viết P6.9.3 | Phụ lục B sinh từ catalog `docs/diagnostics.md`, F gom số kỳ vọng đã kiểm từng chương |
| PDF tutorial | Toàn bộ | Thử P6.9.3, chính thức P6.9.4 | `scripts/build-tutorial-pdf.mjs` sinh từ cùng nguồn Markdown qua Chromium headless, không thêm dependency; bản chính thức đóng trong bộ kit 9.4 |
