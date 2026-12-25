# Phụ lục C — Thuật ngữ, phím tắt và taxonomy menu

## Mục lục

- [Thuật ngữ](#thuật-ngữ)
- [Phím tắt](#phím-tắt)
- [Taxonomy menu 6 nhóm](#taxonomy-menu-6-nhóm)
- [Redirect giao diện cũ (legacy)](#redirect-giao-diện-cũ-legacy)

Phụ lục tra cứu tại commit đóng băng
`14d227ddb1fb26ffdccab29b4554e168539e6f58`, app `0.1.0`. Thuật ngữ
tiếng Anh giữ nguyên như trong giao diện/tài liệu; cột giải thích nói
nghĩa dùng trong VCS, không phải định nghĩa chung ngoài ngành. Nhãn
menu/phím tắt đối chiếu shell + i18n tiếng Việt tại commit đóng băng.

## Thuật ngữ

| Thuật ngữ | Nghĩa trong VCS | Chương |
|---|---|---|
| Action map | Bảng ánh xạ tên action đào tạo `verb(arg)` tới thao tác thật (ghi tag/ack alarm/lệnh faceplate) trong `training/actions.yaml`; chấm điểm theo tên action | 20 |
| Alarm ack / shelve | Ack là xác nhận đã thấy alarm (active-unack → active-ack, alarm vẫn active tới khi hết nguyên nhân); shelve là tạm ẩn alarm có thời hạn theo cấu hình, không sửa nguyên nhân | 10 |
| Baseline | Mốc khóa của cây định nghĩa dự án kèm gate verdict; phiên FAT/test bằng chứng gắn baseline để biết chính xác bản nào đã kiểm. Cây lệch baseline gọi là dirty | 2, 14, 16 |
| Behavior (twin) | Quy tắc hiển thị read-only của node 3D tính từ sim time/tag/alarm: rotate, valve, tankLevel, alarmBlink, translate, visibility, label, hotspot | 19 |
| Binding | Mối nối khai báo giữa hai phía: ô C&E ↔ cách kích thích/quan sát, node twin ↔ thiết bị/tag/alarm, role thiết bị ↔ tag. Thiếu binding thì ô/node là UNBOUND/không binding, hiện tường minh | 4, 12, 19 |
| C&E (Cause & Effect) | Ma trận nguyên nhân–hậu quả: hàng là cause, cột là effect, ký hiệu trong ô là hành động yêu cầu (trip/stop/delay/inhibit) | 12 |
| Checkpoint (training) | Snapshot sim + kịch bản + sự kiện có hash tại một mốc buổi học; khôi phục tạo phiên nhánh mới, không sửa lịch sử | 20 |
| Comms gateway | Cửa trao đổi tag với SCADA/thiết bị ngoài qua Modbus/OPC UA/S7 theo `comms/comms.yaml`; khác adapter controller nối PLC/PLCSIM | 6 |
| Controller adapter | Lớp nối VCS với controller ngoài (PLCSIM Advanced qua Bridge Agent, PLC thật qua S7) thay cho SoftPlc nội bộ | 6 |
| Coverage | Mức bao phủ kiểm chứng: loại dự kiến/chứng minh, ô C&E đã chạy, template áp dụng được. Coverage cao không tự nó là đạt — phải kèm verdict PASS thật | 13 |
| Critical (training) | Cờ rule đào tạo: vi phạm là fail bất kể tổng điểm | 20 |
| Debrief | Báo cáo HTML sau buổi đào tạo sinh từ kết quả đóng dấu + nhận xét giảng viên, kiểm chứng được bằng hash; bản của học viên rút gọn, ẩn đáp án | 20 |
| Design review (DR) | Rà soát tĩnh tìm lỗi thiết kế theo luật DR-001…012 trên C&E/topology/sequence; finding xử lý bằng sửa thiết kế hoặc chấp nhận rủi ro có lý do | 5 |
| Deviation | Sai lệch được ghi nhận trong phiên FAT: tạo kèm lý do trên kết quả hiện hành, người khác duyệt/từ chối một lần, trạng thái gốc không đổi | 17 |
| Diagnostic | Thông báo chẩn đoán có mã (tiền tố miền + mức + số) nêu đối tượng, vị trí, gợi ý sửa. Tra ở [phụ lục B](phu-luc-b-diagnostic.md) | B |
| Dock | Panel dưới của shell gồm Problems, Event log, Jobs; thu/mở bằng nút ở thanh dưới | 1 |
| Etag | Dấu phiên bản của file khi đọc; lưu kèm etag cũ mà file đã đổi nơi khác thì bị chặn 409 thay vì ghi đè lặng | 11, 19 |
| Equivalence | So sánh hai phía logic (recording/controller cũ–mới) trên cùng đầu vào để tìm khác biệt hành vi; tự so với chính mình bị chặn | 14 |
| Faceplate | Popup vận hành một thiết bị: trạng thái, giá trị role, lệnh MEM, mini trend. Lệnh nguy hiểm confirm hai bước | 11 |
| FAT / SAT | Factory/Site Acceptance Test — nghiệm thu tại xưởng/hiện trường theo procedure, phiên chạy, punch, deviation, ký và gói bằng chứng | 16–18 |
| Force | Ép giá trị tag trong mô phỏng/test có kiểm soát và ghi journal; khác ghi tag thường và khác thao tác PLC thật | 8, 10 |
| Gate | Cổng điều kiện phải đạt mới đi tiếp: gate kiểm chứng (required sets + verdict), cổng hoàn tất/ký phiên FAT (punch A mở, bước bắt buộc…). Waiver gate phải tường minh, có lý do | 14, 16–17 |
| GLB | Định dạng mô hình 3D glTF 2.0 binary tự chứa dùng cho twin; chưa hỗ trợ decoder Draco/meshopt/KTX2 | 19 |
| Golden | Bộ kỳ vọng đóng băng (timeline/kết quả/hash) để so hồi quy; golden PASS chứng minh khớp kỳ vọng đã đóng, không chứng minh mô hình đúng hiện trường | 4, 14 |
| Historian | Dữ liệu lịch sử quá trình (CSV) để đối chiếu mô hình/shadow; dữ liệu thật chờ X-010, fixture synthetic không thay hiện trường | 4 |
| Input journal | Sổ ghi mọi đầu vào mô phỏng theo sim time — cổng duy nhất để replay tái lập cùng kết quả/hash | 8 |
| Instance (twin) | Một lần đặt model GLB vào scene với transform riêng; ngân sách tam giác cộng đủ từng instance | 19 |
| Instructor / trainee / witness / engineer | Bốn vai roles-lite: giảng viên, học viên, người chứng kiến FAT, kỹ sư. Ma trận quyền ở chương 21 | 20, 21 |
| Intake (rung) | Nạp archive PLC `.zap21` bằng sidecar rung để xem/diff tư vấn không cần TIA; không phải nguồn chuẩn FAT — exporter Openness mới là chuẩn | 7 |
| Kiosk | Chế độ khóa shell cho vận hành/đào tạo: chỉ màn được phép của dự án/phiên, thoát khi phiên kết thúc. Drawer tablet còn giới hạn a11y OQ-689 | 11, 20 |
| Loop-check | Checklist kiểm tra vòng tín hiệu sinh từ tag/equipment thành procedure FAT/SAT | 16 |
| MEM role | Role lệnh HMI của thiết bị (hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint) gán tới tag M/DB free; thiếu MEM thì faceplate chỉ đọc, VCS không tự sinh SCL nối MEM | 11 |
| ModelApproved | Cờ phê duyệt mô hình trong `training/model.yaml` (kèm người/ngày duyệt) — điều kiện tạo phiên đào tạo official; không phải chứng chỉ | 20 |
| Mutation testing | Cấy lỗi nhỏ vào logic SCL rồi kiểm bộ test có bắt được không; mutant sống sót chỉ ra test yếu, không hạ ngưỡng cho qua | 14 |
| Node (twin) | Bộ phận có tên trong GLB được binding tới thiết bị/tag/alarm hoặc khai decorative; node internal lọc theo vai ở server | 19 |
| Pack (data pack) | Gói dữ liệu dùng lại giữa dự án (equipment/HMI/scenario/training/twin…), bật theo dự án bằng ghim version + hash trong `packs.lock.yaml`; chưa PKI | 4, 21 |
| Permissive / interlock | Điều kiện cho phép khởi động / liên động bảo vệ: thiếu permissive thì start không chạy, interlock tác động thì dừng/trip/khóa theo C&E | 8, 12 |
| Plant model | Mô hình thiết bị/quá trình vòng kín phản hồi lại tag (motor, van, silo…); process model/shadow là lớp mô hình quá trình chưa hiệu chỉnh thì không là bằng chứng FAT | 4 |
| Problems | Dock gom diagnostic của dự án đang mở theo error/warning; số Problems kỳ vọng của dự án mẫu là checkpoint, không phải trang trí | 1, 5 |
| Procedure (FAT) | Quy trình nghiệm thu khai báo bước auto/manual/measure, requirement, gate rule; phiên FAT chạy trên snapshot của procedure + baseline khóa | 16 |
| Punch | Mục lỗi/việc còn tồn trong FAT với severity A/B/C và vòng đời open → fixed → verified/closed hoặc waived có hạn | 17 |
| PWA | Progressive Web App: manifest cài app + service worker precache giao diện; `/api` không qua cache nên offline không chạy mô phỏng | 21 |
| Recording / replay | Bản ghi journal + snapshot của một lần chạy; replay phát lại và so hash để chứng minh tái lập | 8 |
| Requirement | Yêu cầu kiểm chứng truy vết tới test/C&E/FAT bước; requirement treo (không test nào phủ) hiện tường minh | 5, 13 |
| Roles-lite | Cơ chế vai trò bằng token băm scrypt trong `workspace.yaml`, ép quyền ở server; rào chắn hiện trường, không phải xác thực doanh nghiệp | 21 |
| Scope / trend | Scope là dao động ký theo sim time với trigger/cursor đo Δt; trend là lịch sử giá trị dài hạn xuất CSV/PNG. PNG/downsample không thay số gốc khi kết luận đo | 9 |
| Sequence (GS) | Trình tự nhóm thiết bị và bộ test GS-01…07 sinh từ sequence/template/C&E | 13 |
| Shadow | Mô hình process chạy song song chỉ đọc tag/equipment để gợi ý link/alarm/trend; không ghi ngược thiết bị/tag/journal | 4 |
| Sim time | Thời gian mô phỏng tất định của VCS; mọi chấm điểm/test/trend kết luận theo sim time, không trộn giờ tường | 8, 20 |
| Snapshot | Ảnh trạng thái sim tại một mốc để khôi phục; khác baseline (khóa định nghĩa) và khác recording (journal phát lại) | 8 |
| SoftPlc | Runtime PLC nội bộ chạy logic SCL trong VCS theo lockstep sim time; khác PLCSIM/PLC thật ở độ trung thực hãng | 6, 8 |
| Synthetic fixture | Dữ liệu/mô hình tổng hợp tạo cho học/kiểm cơ chế, ghi rõ synthetic; không phải dữ liệu khách/hiện trường và không tuyên bố độ trung thực | 1, 19, 20 |
| Topology | Đồ thị nối thiết bị: cạnh material (dòng vật liệu), signal, interlock; dùng cho design review và thứ tự start/stop | 4, 5 |
| Twin (3D) | Scene GLB read-only tô màu theo tag/alarm mô phỏng để quan sát theo vị trí; không điều khiển, không bằng chứng FAT | 19 |
| UNBOUND | Ô C&E/template/action chưa nối được cách kích thích/quan sát qua bindings; hiện lý do tường minh, không tính đạt lặng | 12, 13 |
| Virtual commissioning | Chạy thử nghiệm ảo hệ điều khiển + mô hình thiết bị trước commissioning thật để bắt lỗi logic/liên động sớm, kèm bằng chứng kiểm lại được | 0 |
| Waiver | Miễn trừ tường minh có lý do + phạm vi + điều kiện mở lại (gate, finding, chức năng chưa bao phủ). Waiver không biến phần chưa làm thành đã làm | 5, 14, 21 |
| Witness tự xác nhận | Witness tự xác nhận/rút xác nhận của mình trên bước yêu cầu chứng kiến; engineer không xác nhận thay. Ký lite không phải PKI pháp lý | 17 |
| Workspace | Thư mục cha chứa nhiều thư mục dự án + `workspace.yaml` (chỉ mục, băm token); server mở một dự án tại một thời điểm | 2, 21 |

## Phím tắt

Phím tắt shell thật tại commit đóng băng — chỉ có ba phím toàn cục
cộng điều hướng Tab; đừng học thuộc bảng phím tắt của ứng dụng khác
rồi áp vào VCS.

| Phím | Tác dụng | Lưu ý |
|---|---|---|
| `Ctrl+K` (macOS: `Cmd+K`) | Mở bảng lệnh **Tìm kiếm / lệnh**: gõ tên màn/lệnh để đi tới, đổi giao diện/ngôn ngữ, nhập token, mở trợ giúp | Hoạt động cả khi đang gõ trong ô nhập; `Esc` đóng bảng lệnh |
| `?` | Mở panel **Trợ giúp** theo ngữ cảnh màn hiện tại | Chỉ khi không đang gõ trong input/textarea/select và không ở trong HMI designer (nơi có trợ giúp `?` riêng). **Lỗi đã biết OQ-691:** phím `?` đồng thời chèn ký tự `?` vào ô tìm kiếm của panel, làm kết quả lọc theo "?" và che chủ đề màn hiện tại — xóa dấu `?` trong ô tìm, hoặc mở bằng nút **Trợ giúp** trên thanh trên để ô tìm rỗng. `Esc` sau khi mở bằng `?` trả tiêu điểm về body thay vì nút Trợ giúp |
| `Esc` | Đóng hộp thoại/panel đang mở (bảng lệnh, Trợ giúp, hộp token) | Drawer menu tablet chưa đóng bằng `Esc` và chưa focus-trap (OQ-689) — đóng bằng nút đóng/scrim/chọn mục |
| `Tab` / `Shift+Tab` | Di chuyển tiêu điểm qua menu và điều khiển theo thứ tự trang | Mục menu disabled hiện mờ kèm lý do ở `title`, chưa focus được để đọc lý do bằng bàn phím (OQ-689) |

Ngoài shell: canvas twin dùng chuột (kéo xoay, lăn zoom, chuột phải
pan — chương 19); sim bar, dock Problems/Event log/Jobs và nút vai
trò/ngôn ngữ/giao diện (Sáng/Tối/HMI-calm) đều là nút bấm trên thanh
trên/dưới, không có phím tắt riêng tại bản này.

## Taxonomy menu 6 nhóm

Menu trái xếp theo workflow, không theo tên module kỹ thuật. Nhóm
chứa module; module mở route đầu của nó và các màn con đi qua tab/
liên kết trong màn. Mục bị khóa theo vai/dự án hiện mờ kèm lý do —
server vẫn ép quyền thật khi gọi API.

| Nhóm menu | Module trong nhóm | Học ở chương |
|---|---|---|
| **Tổng quan** | Dự án · Tổng quan (dashboard) | 1, 2, 21 |
| **Thiết kế & dữ liệu** | Dữ liệu (nguồn/IO/import/C&E/nhất quán/design review/tham chiếu/intake) · Mô hình (equipment/process) · Thư viện (packs) | 3, 4, 5, 7, 12 |
| **Điều khiển & mô phỏng** | Controller (code/import/adapters) · Chạy (overview/watch/scope/faults/events/snapshot/recordings) · HMI (screens/symbols/faceplate/alarm/trend/operator log) · 3D Twin (viewer/mapping/behaviors) | 6, 8, 9, 10, 11, 19 |
| **Kiểm chứng & nghiệm thu** | Kiểm chứng (library/builder/runs/coverage/baseline/equivalence/mutation/sequences/test-center) · Audit · FAT (procedures/sessions/punch/loop-check) · Báo cáo (kèm gói FAT) | 13, 14, 15, 16, 17, 18 |
| **Huấn luyện** | Huấn luyện (training engine: kịch bản/phiên/trạm giảng viên/debrief) | 20 |
| **Hệ thống** | Môi trường (placeholder) · Cài đặt (placeholder) · Giao diện cũ (redirect legacy) · Trợ giúp | 1, 21, phụ lục này |

Hai điểm dễ nhầm: **Thư viện** nằm ở Thiết kế & dữ liệu (pack là dữ
liệu thiết kế dùng lại), **3D Twin** nằm ở Điều khiển & mô phỏng
(quan sát khi chạy) — chương 1 đã dặn cuộn menu hoặc lọc bằng
`Ctrl+K` nếu chưa thấy. Dashboard thẻ 6 nhóm đi cùng taxonomy này.

## Redirect giao diện cũ (legacy)

**Giao diện cũ** không phải một app riêng: đường `/legacy/<view>`
redirect sang route mới của **dự án đang mở**, và màn legacy đó chạy
trong khung shell mới (LegacyApp đóng băng, chỉ hưởng token màu).
Chín view legacy và đích redirect:

| Đường cũ | Route mới của dự án đang mở | Nội dung học ở |
|---|---|---|
| `/legacy/tags` | `/p/:p/data/io` | Tag/IO list — chương 3 |
| `/legacy/import` | `/p/:p/data/import` | Import Excel/CSV theo profile — chương 3 |
| `/legacy/ce` | `/p/:p/data/ce` | Ma trận C&E — chương 12 |
| `/legacy/plant` | `/p/:p/model/equipment` | Equipment model — chương 4 |
| `/legacy/plc` | `/p/:p/controller/code` | Code SCL/SoftPlc — chương 6 |
| `/legacy/tia` | `/p/:p/controller/import` | Import SCL/Openness — chương 6 |
| `/legacy/comms` | `/p/:p/controller/adapters` | Adapter/comms gateway — chương 6 |
| `/legacy/test` | `/p/:p/verify/test-center` | Test Center legacy — chương 13 |
| `/legacy/hmi` | `/p/:p/hmi/screens` | Màn HMI — chương 11 |

Thay `:p` bằng id dự án đang mở. Chưa mở dự án thì redirect không có
đích — mở dự án ở màn **Dự án** trước. Ngoại lệ kiosk: đường legacy
kèm `?kiosk=1` giữ hành vi kiosk cũ (Test Center + C&E legacy) thay
vì redirect. Khi viết tài liệu/báo cáo lỗi, trích route mới thay vì
đường legacy để người đọc tới thẳng màn hiện hành.
