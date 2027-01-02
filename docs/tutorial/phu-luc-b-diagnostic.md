# Phụ lục B — Tra diagnostic theo mã: tiền tố, màn mở, sửa ở đâu

## Mục lục

- [Cách tra một mã trong 30 giây](#cách-tra-một-mã-trong-30-giây)
- [Bảng nhóm theo tiền tố](#bảng-nhóm-theo-tiền-tố)
- [Mã người học hay gặp trong tutorial](#mã-người-học-hay-gặp-trong-tutorial)
- [Khi nào dừng và báo lỗi thay vì tự sửa](#khi-nào-dừng-và-báo-lỗi-thay-vì-tự-sửa)

Phụ lục tra cứu, không phải chương học theo bước. Diagnostic là
thông báo chẩn đoán có mã của VCS: mỗi mã gồm tiền tố miền + mức +
số, ví dụ `TWN-W001`, `TRN-E005`, `DR-008`. Catalog đầy đủ từng mã
(tiêu đề + gợi ý sửa) nằm ở `docs/diagnostics.md` trong repo — file
sinh tự động từ catalog trong code, không sửa tay. Phụ lục này không
chép lại toàn bộ catalog; nó dạy cách đi từ một mã bất kỳ tới đúng
màn hình và đúng nơi sửa.

Số liệu catalog đếm thật 2026-12-25 từ `docs/diagnostics.md` sau
hotfix OQ-697: **502 mã** thuộc **46 tiền tố**, gồm
**357 error, 140 warning, 5 info** (bản đóng băng
`14d227ddb1fb26ffdccab29b4554e168539e6f58` là 500 mã/138 warning;
+2 là `EQ-W006`/`EQ-W007` pattern compare treo). Hầu hết mã theo dạng
`<TIỀN TỐ>-E###` (error, chặn thao tác), `<TIỀN TỐ>-W###` (warning,
cần rà trước FAT), `<TIỀN TỐ>-I###` (info). Ngoại lệ cần biết:
`DR-001`…`DR-012` không có chữ mức trong mã; SCL/LAD có mã dạng
`SCL-T###`/`LAD-U###` (lỗi biên dịch/phân tích); test có `TS-F001`
(hết thời gian chờ) và `TS-R001`/`TS-R002` (vượt trần thời gian);
HMI import có `HMI-EXPORT-001`…`004`. Mức thật luôn đọc ở cột mức
của diagnostic/dock Problems, đừng suy mức chỉ từ chữ trong mã.

## Cách tra một mã trong 30 giây

1. **Đọc trọn dòng diagnostic**, không chỉ mã: thông điệp nêu đối
   tượng, vị trí (file/trường/dòng) và gợi ý sửa. Trong webapp, dock
   **Problems** ở cuối màn hình gom diagnostic của dự án đang mở;
   nhiều màn có mục chẩn đoán riêng (ví dụ **Chẩn đoán twin
   (Problems)** ở chương 19). Bấm vào dòng Problems thường đưa tới
   nguồn liên quan.
2. **Tách tiền tố** trước dấu `-` đầu tiên và tra bảng nhóm dưới đây
   để biết miền, màn mở và nơi sửa. Ví dụ `PCK-W001` → tiền tố
   `PCK` → Thư viện/pack; `AUTH-E003` → vai trò/token, chương 21.
3. **Mở đúng màn của miền đó** và sửa đúng đối tượng được nêu —
   sửa ở nguồn gốc (file định nghĩa, file Excel/profile, cấu hình
   gateway) rồi import/validate lại, thay vì sửa bản sao đã sinh.
   Chương ghi ở cột cuối bảng nhóm là chương dạy miền đó.
4. **Validate lại bằng đường của miền**: nút Validate trên màn, hoặc
   CLI tương ứng ở [phụ lục E](phu-luc-e-cli.md) (ví dụ
   `vcs training validate`, `vcs alarms validate`,
   `vcs packs validate`). Mã biến mất sau validate mới là sửa xong;
   tắt/ẩn warning không phải sửa.
5. **Phân biệt lỗi của bạn với giới hạn đã biết**: một số mã là
   trạng thái đúng của bài học (bảng mã hay gặp dưới đây), một số là
   waiver/giới hạn chờ dữ liệu thật. Đừng "sửa" bằng cách tạo dữ
   liệu giả để dập mã — ví dụ tạo tag tên `Tag` để hết `REF-E001`
   của profile import (chương 3) là sai.

## Bảng nhóm theo tiền tố

Cột số mã ghi dạng tổng (error/warning/info) đếm từ catalog tại
commit đóng băng. Catalog đổi theo phiên bản: máy bạn chạy commit
khác thì số mã có thể khác — tra `docs/diagnostics.md` của đúng bản
đang chạy.

| Tiền tố | Miền | Số mã (error/warning/info) | Mở màn nào | Sửa ở đâu |
|---|---|---|---|---|
| `ALM-*` | Alarm | 11 (9/2/0) | HMI → Alarm list / cấu hình alarm | `alarms/alarms.yaml` (chương 10) |
| `AUTH-*` | Vai trò/token | 5 (4/1/0) | Hộp Token vai trò; log server khi bind | `workspace.yaml` auth.tokens, bind host (chương 21) |
| `BRG-*` | Bridge PLCSIM | 12 (12/0/0) | Controller → Adapters; log Bridge Agent | Bridge Agent/PLCSIM trên rig (chương 6) |
| `CE-*` | Ma trận C&E | 11 (4/6/1) | Dữ liệu → C&E | File Excel + `io/ce-profile.yaml` (chương 12) |
| `COM-*` | Comms Modbus/OPC UA/S7 | 15 (7/7/1) | Controller → Adapters/Comms | `comms/comms.yaml`, gateway (chương 6) |
| `CON-*` | Nhất quán A/B/C | 11 (5/6/0) | Dữ liệu → Nhất quán | Nguồn IO/PLC/SCADA gốc rồi import lại (chương 5) |
| `DR-*` | Design review | 12 (3/9/0) | Dữ liệu → Design review | Ma trận C&E/topology/sequence (chương 5) |
| `EQ-*` | Equivalence | 17 (10/7/0) | Kiểm chứng → Equivalence | `verify/equivalence/*.yaml` (chương 14) |
| `FAT-*` | FAT procedure/session/punch | 32 (30/2/0) | FAT → Procedures/Sessions/Punch | `fat/procedures/*.yaml`, phiên FAT (chương 16–17) |
| `HMI-*` | HMI/symbol/faceplate/trend | 15 (13/2/0) | HMI → Workspace/Symbols/Faceplate | Màn HMI, symbol SVG, signals MEM (chương 11) |
| `INTAKE-*` | Rung intake .zap21 | 25 (18/6/1) | Dữ liệu → Intake | Archive/sidecar rung (chương 7) |
| `IO-*` | Import IO list | 15 (7/7/1) | Dữ liệu → Nguồn dữ liệu/Import | File IO list + profile mapping (chương 3) |
| `JOB-*` | Job nền | 3 (3/0/0) | Dock Jobs | Chờ/hủy job; xem log job |
| `LAD-*` | LAD intake/viewer | 9 (9/0/0) | Dữ liệu → Intake | Archive .zap21/block LAD; chỉ tư vấn (chương 7) |
| `LOOP-*` | Loop-check/SAT | 14 (7/7/0) | FAT → Loop-check | Procedure loopcheck sinh từ tag/equipment (chương 16) |
| `MUT-*` | Mutation testing | 11 (7/4/0) | Kiểm chứng → Mutation | Code SCL + cấu hình mutation (chương 14) |
| `PCK-*` | Data pack/Library | 13 (10/3/0) | Thiết kế & dữ liệu → Thư viện | Pack zip/thư mục, `packs.lock.yaml` (chương 4, 21) |
| `PID-*` | PID_Compact mô phỏng | 2 (1/1/0) | Controller → Code; Problems | Khối PID trong code; không là bằng chứng FAT hãng |
| `PJ-*` | Workspace/gói dự án zip | 20 (18/2/0) | Dự án → Xuất/Nhập zip | Gói zip dự án, manifest/hash (chương 2, 21) |
| `PKG-*` | Gói FAT | 7 (6/1/0) | FAT/Báo cáo → Gói FAT | Gói ZIP FAT + verify (chương 18) |
| `PL-*` | Plant vòng kín | 8 (5/3/0) | Mô hình → Equipment/Process | `plant/equipment.yaml`, scenario plant (chương 4) |
| `PRC-*` | Process model/DSL/shadow/historian | 17 (13/4/0) | Mô hình → Process | `plant/process.yaml`, historian CSV (chương 4) |
| `PRJ-*` | Cấu hình dự án/tag | 14 (12/2/0) | Dữ liệu → Tags; Problems | `vcs.project.yaml`, `tags/tags.yaml` (chương 2–3) |
| `PSA-*` | Adapter PLCSIM Advanced | 5 (1/3/1) | Controller → Adapters | Instance/tag list PLCSIM trên rig (chương 6) |
| `PUN-*` | Punch FAT | 7 (6/1/0) | FAT → Punch | Punch trong phiên FAT (chương 17) |
| `REC-*` | Recording/replay | 14 (7/7/0) | Chạy → Recordings | File recording + đúng dự án/baseline (chương 8) |
| `REF-*` | Tham chiếu chéo/where-used | 10 (6/4/0) | Dữ liệu → Tham chiếu; Problems | Định nghĩa đích bị treo: tag/equipment/test… (chương 5) |
| `RPT-*` | Báo cáo | 7 (5/2/0) | Kiểm chứng & nghiệm thu → Báo cáo | Template/dữ liệu báo cáo (chương 18) |
| `RUN-*` | Chạy mô phỏng | 7 (5/2/0) | Chạy → Tổng quan/Watch | Trạng thái sim, controller, tag ghi (chương 8) |
| `S7-*` | S7 classic | 3 (2/1/0) | Controller → Adapters | CPU/PUT-GET/địa chỉ tuyệt đối (chương 6) |
| `SCL-*` | Biên dịch SCL (lex/parse/type) | 18 (17/1/0) | Controller → Code | File `.scl` tại vị trí diagnostic nêu (chương 6) |
| `SEQ-*` | Sequence nhóm/GS | 10 (8/2/0) | Kiểm chứng → Sequences | `sequences/*.yaml` (chương 13) |
| `SIM-*` | Lõi mô phỏng/SoftPlc | 4 (3/1/0) | Chạy; Problems | Cấu hình controller/sim trong dự án (chương 8) |
| `SML-*` | SimaticML/TIA import | 8 (2/6/0) | Controller → TIA Import | Thư mục export TIA (chương 6) |
| `SRC-*` | Sổ nguồn dữ liệu | 11 (7/4/0) | Dữ liệu → Nguồn dữ liệu | Nguồn/profile trong `sources/` (chương 3) |
| `STO-*` | Lưu trữ artifact/store | 5 (4/1/0) | Dock Jobs; màn của artifact | Store dự án `.vcs/`; không sửa tay artifact đã đóng dấu |
| `TAG-*` | Ghi tag/quyền sở hữu | 3 (3/0/0) | Chạy → Watch; HMI faceplate | Kiểu/khoảng/owner của tag đích (chương 8, 11) |
| `TIA-*` | TIA Portal/Openness | 2 (1/1/0) | Controller → TIA Import | Export Openness/TIA trên rig (chương 6) |
| `TOP-*` | Topology | 9 (6/3/0) | Mô hình/Dữ liệu → Topology | `plant/topology.yaml` (chương 4) |
| `TRN-*` | Training | 9 (9/0/0) | Huấn luyện | `training/` scenarios/actions/model (chương 20) |
| `TS-*` | Test suite/DSL test | 19 (15/4/0) | Kiểm chứng → Test Center/Builder | File `tests/**/*.test.yaml` (chương 13) |
| `TWN-*` | 3D twin | 14 (9/5/0) | Điều khiển & mô phỏng → 3D Twin | `twin/twin.yaml`, GLB, bookmark (chương 19) |
| `VER-*` | Version TIA/adapter | 3 (2/1/0) | Controller → TIA Import | tiaVersion/adapter cùng version (chương 6) |
| `VF-*` | Verify library/builder/coverage | 29 (21/8/0) | Kiểm chứng → Thư viện/Builder/Coverage | Template/set/sequence verify (chương 13) |
| `WA-*` | API/WebSocket v2 | 3 (2/1/0) | Thanh trạng thái; Event log | Client/server cùng protocol v2; tải lại trang (chương 21) |
| `WS-*` | WebSocket/kết nối shell | 3 (3/0/0) | Thanh trạng thái; Event log | Server local còn chạy không; tải lại trang (chương 21) |

## Mã người học hay gặp trong tutorial

| Mã | Gặp ở đâu | Nghĩa và cách xử lý đúng |
|---|---|---|
| `CON-W006` + `DR-008` | Problems crusher 0 error · 30 warning (chương 1, 5, 12) | 23 CON-W006 (tín hiệu chưa gán thiết bị/thiết bị không tín hiệu — phần lớn là tag lệnh/hệ thống cố ý không gán) + 7 DR-008 (trip chốt thiếu đường reset trong C&E). Đây là allowlist kỳ vọng của dự án mẫu, tutorial giải thích từng nhóm; đừng gán equipment bừa cho tag lệnh để làm đẹp Problems — có thể mất test inhibit. Cơ chế khai "cố ý không gán" còn mở OQ-684 |
| `REF-E001` trỏ profile/equivalence | Chương 3 sau import IO; chương 14 equivalence | Mapping tên cột trong `sources/profiles/*.yaml` và enum `inputs.mode: openLoop` trong `verify/equivalence/*.yaml` không sinh `REF-E001` ở bản hiện hành. Thấy mã này trỏ hai chỗ đó là đang chạy bản cũ hoặc `defaults:`/expr thật đang treo — đọc file/dòng nguyên văn; cấm tạo tag/equipment/controller tên `Tag`/`Equipment`/`Controller`/`openLoop` để dập lỗi |
| `EQ-W006` / `EQ-W007` (+ `EQ-E004`) | Chương 14 equivalence, Problems | Pattern `compare.tags`/`compare.ignore` không khớp tag I/Q số/bool nào của dự án hiện tại: warning từng pattern treo một phần, không chặn lưu/chạy, verdict chỉ tính pattern còn khớp và warning đi kèm kết quả run. Sửa chính tả glob hoặc bỏ pattern ở bản sao dự án này nếu định nghĩa dùng chung nhiều dự án. Khớp 0 toàn bộ/ignore nuốt hết là `EQ-E004` error, hiện cả trong dock Problems |
| `INTAKE-E001` | Chương 7, màn Intake/CLI doctor | Sidecar rung vắng/tắt có chủ đích trên máy học, không phải lỗi dự án. Cấp sidecar hợp lệ mới đọc được archive; diff rung chỉ tư vấn, Openness là nguồn chuẩn FAT |
| `HMI-E005` / `HMI-E007` | Chương 11, import symbol | SVG chứa script/onclick bị sanitizer từ chối là hành vi đúng; trùng id thì đi đúng trình tự ghi đè tường minh, không sửa file cho lách sanitizer |
| `PID-W001` | Problems khi dùng PID_Compact mô phỏng | Kết quả PID trong VCS không phải bằng chứng FAT/hãng. Ghi giới hạn trong hồ sơ, kiểm chứng trên rig/hãng khi nghiệm thu |
| `PRC-W001` | Chương 4, process/shadow | Mô hình chưa `modelApproved`/chưa hiệu chỉnh: không dùng làm bằng chứng FAT hay training official dù golden/shadow chạy đẹp |
| `PCK-W001` / `PCK-W002` | Chương 4, 21, Thư viện | Pack chưa PKI, hash là mỏ neo duy nhất — chỉ cài nguồn tin cậy; trùng id giữa nguồn thì bản ưu tiên cao thắng và bản thấp bị che, kiểm bản hiệu lực trong Chi tiết |
| `TWN-W001` / `TWN-W003` / `TWN-W005` | Chương 19, 3D Twin | Read-only + fixture synthetic/X-011 chưa có; fallback danh sách khi không WebGL/context lost; rotate theo tag thiếu lịch sử trước mẫu đầu (OQ-685). Cả ba là cảnh báo giới hạn, không phải scene hỏng |
| `TWN-E005` / `TWN-E006` / `TWN-E009` | Chương 19, mapping/model/bookmark/đo | Binding sai đích/đơn vị; model ref ngoài phạm vi hoặc pack chưa bật; bookmark/đo không hợp lệ. Sửa twin.yaml/mapping rồi Validate, không nới validator |
| `TRN-E001` / `TRN-E002` / `TRN-E005` / `TRN-E007` | Chương 20, training | YAML strict sai khóa; action chưa khai/trùng id; đòi official khi chưa `modelApproved`; học viên ghi sự kiện trực tiếp qua API bị từ chối — chỉ thao tác HMI/ack thật, hệ thống tự nối |
| `AUTH-E001`…`E004`, `AUTH-W001` | Chương 21, token/bind | Token sai; vai không đủ quyền; bind LAN thiếu token bị từ chối khởi động; `workspace.yaml` sai schema/băm; biến admin cũ deprecated. Không gửi token qua chat/ảnh để nhờ kiểm |
| `PJ-W002` | Chương 2, 21, xuất zip dự án | Gói xuất đã loại trừ file bí mật/không được đóng gói (workspace.yaml, .env, token…) và đếm số file. Đọc cảnh báo để biết gói thiếu gì có chủ đích |
| `STO-E002` / `STO-E003` | Store/artifact dự án | Vi phạm append-only hoặc artifact thiếu/lệch hash: dữ liệu đã đóng dấu bị sửa tay/hỏng. Khôi phục từ backup/gói gốc, không vá DB/artifact bằng tay |
| `VF-E001` ở `scenarios/` | Chương 13, verify library | Thư mục `scenarios/` chứa hai định dạng (plant scenario cũ và verify template); consumer phân biệt theo hình dạng file. File đúng định dạng plant mà báo VF-E001 là lỗi phân loại cần báo, không đổi tên thư mục dự án người dùng tùy tiện (OQ-684) |

## Mã SIG/LIB — signal contract, role registry, element (M7)

Đối chiếu `docs/diagnostics.md` trên `develop` sau P7.0 (PR #236) và
P7.1 element v1 (PR #242). Element/template đang build, chưa cổng
G7 ký; twin/preview read-only, không ghi tag/lệnh từ các mặt này.

| Mã | Nghĩa và cách xử lý đúng |
|---|---|
| `SIG-E001` | Role/namespace chưa đăng ký hoặc deprecated — đăng ký role trong registry core (tăng registryVersion minor) hoặc dùng role thay thế |
| `SIG-E002` | Role/binding/modelRoleMap khai trùng — mỗi role ID, (equipment, role), (model, localRole) chỉ khai một lần |
| `SIG-E003` | Contract/registry vi phạm schema strict v1 — sửa theo schema; thêm trường phải tăng schemaVersion + migration |
| `SIG-E004` | Pack không phải core khai role mới — role mới chỉ vào registry core bằng PR |
| `SIG-E005` | valueKind/direction/primaryOwner lệch registry — khai đúng của role |
| `SIG-E006` | Analog thiếu engineering/unit/provenance hoặc unit lệch — khai engineering + conversion tường minh; v1 không tự convert unit |
| `SIG-E007` | Range/limits không finite, min ≥ max hoặc ngoài range — range finite min < max, limits trong range |
| `SIG-E008` | Conversion không hỗ trợ/identity lệch range — khai linear đúng raw/engineering range, không đọc raw như engineering |
| `SIG-E009` | Giá trị sai kiểu/không finite/ngoài dải khi decode/encode — không clamp im lặng; kiểm scaling/sensor |
| `SIG-E010` | Binding thiếu/ambiguous/cặp fault-healthy chưa khai quan hệ — binding trỏ đối tượng tồn tại, khai relatedRoleIds |
| `SIG-E011` | Nguồn ghi xung đột — một primary writer theo chiều; scene chỉ seed; generator/injector cần capability tường minh |
| `SIG-E012` | State profile không hợp lệ/mâu thuẫn — required/fault role tồn tại, priority duy nhất, không fallback stopped |
| `SIG-E013` | schemaVersion/extension mustUnderstand không hỗ trợ — chỉ v1; tăng version + migration |
| `SIG-E014` | Element assembly không hợp lệ — chỉ identity/machineClass/behavior/mapping/assembly |
| `SIG-E015` | Đổi nghĩa role ID đã phát hành — tạo ID mới, ID cũ deprecated + replacedBy |
| `SIG-W002` | State suy luận unknown — kiểm binding/quality/forced; unknown không phải stopped |
| `LIB-E001` | Element vi phạm schema v1 strict/id lệch family — sửa theo element schema v1 |
| `LIB-E002` | Role element không có trong registry r1/deprecated/trùng — dùng role registry r1 |
| `LIB-E003` | Node động thiếu pivot/axis/baseRotation, axis không đơn vị, pivot lệch > 1 mm — pivot tại tâm khớp, build lại GLB nếu lệch |
| `LIB-E004` | Coupling ratio sai/trỏ node lạ/chuỗi vòng — ratio khác 0, |ratio| ≤ 100, coupling là cây |
| `LIB-E005` | Assembly T2 sai cấu trúc modules — đúng một start, một end, ≥1 repeat, ≤1 fit |
| `LIB-E006` | Anchor/port trùng id, direction không đơn vị, clearance sai — id duy nhất, direction đơn vị |
| `LIB-E007` | GLB vượt ngân sách K4/extension lạ/số đo lệch — trần 20k tam giác (crusher/mill 40k), ≤2 MB/GLB |
| `LIB-E008` | Behavior/processLayer không hợp lệ hoặc đầu vào ngoài dải bị cô lập — behavior chỉ đọc role đã khai; ngoài dải không clamp |
| `LIB-E009` | Provenance thiếu build-meta/standard chưa duyệt golden owner — khai build-meta pipeline |
| `LIB-E010` | Chuỗi giống tag dự án trong element — element chỉ chứa role; tag thuộc binding instance |

## Khi nào dừng và báo lỗi thay vì tự sửa

Dừng và ghi báo cáo tái hiện khi: cùng commit đóng băng + dự án mẫu
sạch mà mã/số liệu lệch checkpoint của chương; diagnostic không nêu
đối tượng/vị trí sửa được; sửa đúng gợi ý mà mã vẫn còn sau
validate; hoặc mã thuộc nhóm toàn vẹn (`STO-*`, lệch hash gói/debrief/
baseline) — đó là dấu hiệu dữ liệu bị sửa ngoài hệ thống. Báo cáo đủ
để tái hiện gồm: commit/phiên bản app, dự án + trạng thái (mẫu sạch
hay bản sao đã sửa), bước vừa làm, dòng diagnostic nguyên văn, ảnh
màn hình không lộ token/đường dẫn cá nhân. Đừng tự sửa số kỳ vọng
trong tutorial cho khớp máy mình.
