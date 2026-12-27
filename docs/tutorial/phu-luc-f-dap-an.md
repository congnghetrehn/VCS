# Phụ lục F — Đáp án bài tập và số liệu kỳ vọng chính

## Mục lục

- [Cách dùng phụ lục này](#cách-dùng-phụ-lục-này)
- [Số kỳ vọng chương 0–12](#số-kỳ-vọng-chương-012)
- [Số kỳ vọng chương 13–18](#số-kỳ-vọng-chương-1318)
- [Số kỳ vọng chương 19–21](#số-kỳ-vọng-chương-1921)
- [Đáp án gọn bài tập chương 19–21](#đáp-án-gọn-bài-tập-chương-1921)

## Cách dùng phụ lục này

Phụ lục gom **số liệu checkpoint chính** của từng chương để tự chấm
nhanh mà không lật lại từng chương. Nguồn số: checkpoint/kết quả
trong chính chương đó, đã kiểm chạy thật tại commit đóng băng
`14d227ddb1fb26ffdccab29b4554e168539e6f58`, app `0.1.0` (chương mẫu
0/1/12 kiểm 2026-12-24, chương 2–21 kiểm 2026-12-25).
Đáp án đầy đủ của bài tập nằm cuối mỗi chương; phụ lục này không
thay phần giải thích ở đó. Số lệch khi bạn chạy commit khác, dự án
đã sửa, hoặc bản sao đã có phiên/bookmark tự tạo là chuyện thường —
đối chiếu điều kiện ghi kèm số trước khi kết luận lỗi. Đừng sửa số
kỳ vọng cho khớp máy mình.

## Số kỳ vọng chương 0–12

| Chương | Số/dòng kỳ vọng chính | Điều kiện |
|---|---|---|
| 0 | Workflow **6 chặng**: dữ liệu → mô hình → controller → chạy/quan sát → kiểm chứng → FAT/gói; **4 vai** engineer/instructor/trainee/witness | Tuyến chính là mô phỏng nội bộ crusher synthetic, không PLC thật |
| 1 | `vcs validate` in `OK: Crusher Sequence — 63 tags, 1 controllers`; thanh trạng thái `Controller: IDLE`, `Problems: 0 error · 30 warning`; sim `00:00.000`, bước 0 | Crusher mẫu chưa sửa; 30 warning = 23 `CON-W006` + 7 `DR-008` allowlist |
| 2 | Serve workspace dòng sẵn sàng ghi workspace + số dự án + chưa mở dự án; dự án `tutorial-import` Dashboard tags **2**, Problems **0/0**; `baseline list` in `dirty: noBaseline` khi chưa tạo baseline; hello-tags **12 tag**, motor-interlock **8 tag** | Workspace bản sao 3 dự án mẫu; crusher mở lại vẫn 0/30 |
| 3 | Lọc tag chưa gán **22/63**; import wizard mẫu diff **Thêm 3 / Xóa 2** đọc trước commit; sau commit dock **0 error · 0 warning** (mapping tên cột profile sổ nguồn không sinh `REF-E001`); mở lại hiện 1 `SIM-E001` loopback, dọn `loopback: []` về 0/0 | File `training-data/ch03/io-list-mau.csv` vào tutorial-import |
| 4 | Gợi ý gán equipment **0/12/4** khác gán thật trong `plant/equipment.yaml`; topology **13/13**; `plant validate` OK kèm `PL-W001`; `process run` bản sao cho `pressure=42`; packs create/validate/install trọn vòng kèm `PCK-W001` | Số gợi ý/topology của crusher mẫu; process chưa `modelApproved` (`PRC-W001`) |
| 5 | Nhất quán B=C=**0** trên mẫu không phải lỗi; **7** finding `DR-008`; where-used `ESTOP_OK` cho **15** kết quả | Phân tích tĩnh, không phải bằng chứng chạy |
| 6 | `Comms: 0` và adapter chưa nối là trạng thái đúng của tuyến tutorial; gateway cấu hình ở `comms/comms.yaml` | Phần PLCSIM/PLC thật chờ rig; không hứa giao thức ngoài danh sách build |
| 7 | `INTAKE-E001` khi sidecar rung vắng là tắt có chủ đích; chương không có screenshot archive thật | Archive thật chờ dữ liệu X-009…X-012; diff rung chỉ tư vấn |
| 8 | Khởi động 5 máy bằng Bước: `RUN_FB` tại đúng bước **7/14/21/28/35**, không Force; snapshot khôi phục về **0 ms** | Bẫy zero-speed 10 s khi chạy tự do chậm tay; Bước tất định tránh bẫy |
| 9 | Cursor đo Δt cạnh `RUN_CMD`→`RUN_FB` = **600 ms**; `START`→`RUN_FB` = **700 ms** vì RUN_CMD lên ở bước đầu tiên | Đọc theo sim time, không trộn wall time |
| 10 | Pull-cord không bật alarm FAULT, overload thì có (`ALM_FAULT_BC01` active-unack → ack → active-ack); cuối buổi alarm đếm **0**, không lỗi đang hoạt động | Alarm mẫu commit vào bản sao crusher; ack không sửa nguyên nhân |
| 11 | Import symbol trùng id → `HMI-E007` → nút **Ghi đè bản dự án hiện có**; SVG chứa script bị sanitizer từ chối `HMI-E005`; faceplate crusher chỉ đọc vì thiếu MEM | Kiosk/drawer tablet giới hạn OQ-689 |
| 12 | `Tổng hợp ô: 0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN`; `ce status` in **20 cause · 9 effect · 70 cell**, `70 BOUND · 0 UNBOUND`; `ce import --report` diff **0 đổi · 99 không đổi**; `ce suggest-bindings` chế độ xem chốt `29/29 cause/effect confident` | Chưa bấm Sinh test; hàng CE-005 năm ô `T`, CE-019 đủ 9 ô |

## Số kỳ vọng chương 13–18

| Chương | Số/dòng kỳ vọng chính | Điều kiện |
|---|---|---|
| 13 | Suite **PASS 114/114** crusher nguyên trạng, **115/115** kèm fixture `TUT-FN01-START-STOP`; dòng C&E **70/70**; `vcs verify sequences preview` exit **2**, **7** dòng GS UNBOUND `SEQ-W001`; coverage ce **70/70**, equipmentFault **26/54 (48,1%)**, ioDigital **13/37 (35,1%)**, ioAnalog **0/2**, sequence **0/1** | Bản sao crusher; preview wizard mặc định chưa bấm Sinh; CLI coverage lớp chứng minh 0 là giới hạn đã ghi, lấy số chứng minh ở màn Coverage |
| 14 | Gate `pass (mode block)` + `pass set:smoke`; compare hai run **newFail 0**; equivalence `EQ-TUTORIAL` **100% identical trên 2 tag** recording FN01 kèm `EQ-W004`; mutation mẫu **6**, seed **1**, killed **4**/alive **2**, score thô **66,7% (4/6)**, sau phân loại M-ORD equivalent **80,0% (4/5)**; baseline compare `tutorial-1 → tutorial-2` **+0 −0 ~1 tệp** | Fixture `training-data/ch14/sets-mau.yaml` + `training-data/ch14/verify-gate-mau.yaml` chép vào bản sao; equivalence chỉ chứng minh phạm vi 2 tag/recording đã ghi |
| 15 | Chạy lại suite **115/115 PASS** + ô C&E **70/70**, coverage stale **0**, gate block/smoke pass, baseline `tutorial-2` hiện hành/đã khóa/cây sạch, checklist **12 mục** điền số đo thật | Kết luận đúng phạm vi "sẵn sàng chuẩn bị FAT cho phạm vi đã kiểm chứng", không phải đủ bằng chứng FAT toàn hệ; GS UNBOUND + B/C vắng mặt ghi là giới hạn |
| 16 | `fat procedure validate` exit **0**, **6 bước**, hash `ff647a972341…`; loop-check **63 dòng, 0 UNBOUND** (AF01 FB/REF đã khai scaling %; thiếu scaling sẽ là `LOOP-W002`); gate pass trước baseline, baseline `FAT-TRAINING-01` đã khóa **32 tệp**, `baseline dirty` exit **0** sạch | Procedure `training-data/ch16/FAT-CRUSHER-TRAINING.yaml`; gắn `requirement: [CE-001]` bị `FAT-E004` là kỳ vọng dạy học |
| 17 | Phiên `signed`, tiến độ **6/6 bước · bắt buộc 5/5**, **6 pass / 0 fail / 0 notrun**; bước 2.2 có fail gốc + pass supersede + deviation duyệt; witness tự xác nhận 1.1; phiên delta `ready` chứa đúng bước **2.2**, phiên gốc vẫn `signed` | Ký lite engineer+witness, không PKI; witness tự xác nhận, actor tự khai |
| 18 | Gói `fat-training.zip` từ phiên `signed` không DRAFT, **10 mục**, verify exit **0 ĐẠT** không cần DB/dự án; bản sửa 1 byte verify exit **2 LỆCH** chỉ đúng `report.html` mã `PKG-E005` (LỆCH 2 khác HỎNG 3); sha256 ZIP ghi ngoài gói | Thiếu mỏ neo hash ngoài gói thì sửa đồng bộ report + manifest + `SHA256SUMS` qua được verify trong gói — giới hạn OQ-594; số byte/hash gói của bạn khác theo session-id |

## Số kỳ vọng chương 19–21

| Chương | Số/dòng kỳ vọng chính | Điều kiện |
|---|---|---|
| 19 | Crusher: chưa có `twin/twin.yaml`, chẩn đoán twin trống. Motor: **2 instance · 192 tam giác · 16 primitive · 0 texture · 21 draw call ước lượng**; bảng **9 node** (3 trang trí Không binding); **5 behavior** tại simTime 0 ms; đo `0,0,0`→`3,4,0` = **5.000 m**, `6,8,0` = **10.000 m**; chẩn đoán twin đúng **1** dòng `TWN-W001`; Problems motor **0 error · 5 warning** | Fixture synthetic motor-interlock, sim chưa chạy, tỉ lệ đo 1 = 1 m; FPS/chất lượng tự động tùy máy, không phải số kỳ vọng |
| 20 | `training validate`: **1 kịch bản, 3 action, modelApproved=false**, exit 0. `training score` sự kiện mẫu: **PASS 100/100** (40+40+20), exit 0. Biến thể critical: **FAIL 80/100**, exit 2. Phiên practice không thao tác kết thúc: **fail 20/100**, 0 sự kiện, avoid critical passed 20/20. Debrief kiểm chứng: khớp hash | Fixture đào tạo chương 20 chép vào bản sao motor-interlock; official bị khóa |
| 21 | `vcs version` in `vcs 0.1.0`; serve mặc định `--host 127.0.0.1`, `--port 4170`; `packs list` liệt kê **8 pack** built-in, ưu tiên dự án > workspace > built-in; hộp token ô trống, token chỉ sessionStorage | Vai engineer localhost; không nhập token thật; `/env` + `/settings` là placeholder |

## Đáp án gọn bài tập chương 19–21

Đáp án đầy đủ + giải thích ở cuối từng chương; đây là bản chấm
nhanh.

- **19.1** Đo `0,0,0` → `0,0,12` = **12.000 m**; isolate chỉ đổi
  hiển thị, không đổi tọa độ/tỉ lệ. **19.2** Validate không ghi
  đĩa; tick xác nhận + Lưu mapping (etag) mới ghi — mapping sai tag
  mà tag tồn tại/đúng kiểu thì Validate không bắt được, màu node
  theo tag sai lặng lẽ; gợi ý tên chỉ điền nháp. **19.3** Không ký
  nghiệm thu bằng ảnh twin: read-only `TWN-W001`, GLB synthetic/
  X-011 chưa có, render headless không thay GPU thật, rotate mở
  muộn `TWN-W005`/OQ-685.
- **20.1** **FAIL 80/100**, exit 2, critical
  `no-start-while-overload` violated 0/20 dù 80 ≥ ngưỡng 70.
  **20.2** Hoãn mốc inject 10000 → 70000 ms; hủy phiên không đóng
  dấu điểm như kết thúc + chấm. **20.3** Không đổi
  `modelApproved` để cấp chứng chỉ: duyệt mô hình là trách nhiệm
  engineer kèm tên/ngày, fixture synthetic chưa hiệu chỉnh hiện
  trường, training không phải bằng chứng FAT/chữ ký pháp lý.
- **21.1** Token ở sessionStorage của tab; actor là nhãn tự khai;
  máy dùng chung phải xóa token + đóng tab + khóa máy vì localhost
  không token là engineer. **21.2** Vẫn **8 pack** built-in; bật
  pack ghim theo từng dự án trong `packs.lock.yaml`, không lan dự
  án khác. **21.3** Checklist đạt khi có dừng server chép workspace,
  zip từng dự án + đọc `PJ-W002`, `workspace.yaml` cất riêng, khôi
  phục thử + kiểm Problems, token engineer chỉ quản trị viên giữ.
