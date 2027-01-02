# Chương 19 — 3D twin read-only: quan sát theo vị trí, không điều khiển từ 3D

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 45 phút · Tiên quyết: chương 2 (serve
> workspace bản sao có crusher-sequence + motor-interlock), chương 8
> (chạy/dừng mô phỏng), chương 11 (faceplate) · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25 bằng giao diện thật trên bản sao
> motor-interlock. Ảnh chụp: theme Sáng, tiếng Việt, khung 1440×900,
> Chromium headless (swiftshader — không phải GPU thật), chụp
> 2026-12-25; chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn mở được 3D twin (bản sao số 3D của thiết bị) ở cả hai dự án mẫu:
crusher-sequence có twin dây chuyền nghiền dựng Blender synthetic
(P6.6.4: con lăn/rotor/cánh quạt quay theo tag thật của mô phỏng),
motor-interlock có fixture twin synthetic scene 2 instance, 9 node,
5 behavior. Dự án chưa có `twin/twin.yaml` thì màn báo vắng tường
minh và chunk 3D không được tải — trạng thái hợp lệ, không phải lỗi.
Bạn chọn node, đọc trạng thái/giá trị tag, isolate/ẩn node, lưu
bookmark camera, đo khoảng cách 2 điểm ra đúng **5.000 m**, và đọc
panel Mapping editor + Behaviors mà không lưu thay đổi nào lên dự án
mẫu. Chương này **không** dạy điều khiển thiết bị từ 3D — twin tuyệt
đối read-only (chỉ đọc): không gửi lệnh, không ghi tag, không ghi
journal/operator log từ màn/API twin. Muốn ra lệnh vẫn đi qua
faceplate/HMI như chương 11, với confirm + audit riêng của faceplate.

## Khái niệm trong 5 phút

Twin nằm ở chặng **chạy/quan sát** của workflow: dữ liệu → mô hình →
controller → **chạy/quan sát (HMI, scope, twin)** → kiểm chứng →
FAT/gói. Nó là một cách *nhìn* trạng thái mô phỏng theo vị trí không
gian, cạnh HMI 2D — không phải một controller thứ hai và không phải
bằng chứng FAT. Banner trên màn ghi thẳng điều này kèm mã `TWN-W001`.

Bốn khái niệm cần phân biệt trước khi bấm:

| Khái niệm | Nghĩa | Ví dụ ở motor-interlock |
|---|---|---|
| Model GLB | File hình học 3D tự chứa (glTF 2.0 binary), đặt trong `twin/models/` của dự án hoặc tham chiếu từ pack đã bật dạng `pack:<id>/<path>.glb` | `twin/models/motor.glb`, hộp synthetic 96 tam giác |
| Instance | Một lần đặt model vào scene, có transform (vị trí/xoay/tỉ lệ) riêng; cùng một GLB đặt nhiều lần thì tam giác vẽ cộng đủ từng lần | `lineA` ở gốc, `lineB` lệch 3,4 đơn vị và xoay 180° |
| Node + binding/mapping | Node là một bộ phận có tên trong GLB; binding gán node ↔ thiết bị/tag/alarm để tô màu theo trạng thái. Node trang trí khai `decorative: true`, không binding | Node `M01` gán thiết bị M01 + tag `RUN_FB`; node đế máy là decorative |
| Behavior | Quy tắc hiển thị read-only tính từ sim time + tag/alarm: đủ 8 loại `rotate`, `valve`, `tankLevel`, `alarmBlink`, `translate`, `visibility`, `label`, `hotspot` | Fixture motor có 5: quay trục, nhấp nháy đèn lỗi, ẩn/hiện cột đèn, nhãn, hotspot |

Màu node suy thuần từ tag/alarm mô phỏng: alarm active thắng thành
**Lỗi/alarm**, alarm cleared-unack thành **Cảnh báo**, tag Bool
TRUE là **Đang chạy**, FALSE là **Đang dừng**, tag số không có
`stateRule` là **Chưa rõ** (không đoán), node decorative là
**Không binding**. Danh sách node luôn hiện chữ trạng thái cạnh chấm
màu — đừng đọc màu một mình.

**Giới hạn bằng chứng, nói ngay từ đầu:**

- Fixture motor-interlock, pack `core-twin` và model dây chuyền
  crusher (dựng Blender từ `scripts/blender-crusher/`) đều là GLB
  **synthetic**. Mô hình hiện trường
  thật **X-011 chưa có**: không tuyên bố độ trung thực hình học/vị
  trí, màu đúng không chứng minh binding/vị trí ngoài hiện trường
  đúng.
- Ảnh trong chương chụp bằng headless swiftshader. Mục tiêu hiệu
  năng trên GPU/tablet/rig thật **CHƯA CHẠY** — số FPS trong ảnh là
  của máy chụp, không phải cam kết cho máy đích.
- GLB phải tự chứa: cấm URI ngoài, và **chưa có decoder
  Draco/meshopt/KTX2** — file nén bằng các codec đó bị từ chối
  tường minh `TWN-E002`/`TWN-E003` thay vì render gần đúng. Xuất lại
  GLB không nén các extension đó, trong ngân sách tổng scene (byte
  ≤50 MiB, tam giác vẽ ≤1.000.000, instance ≤256, node ≤2000,
  behavior ≤500).
- `rotate` có thể cổng bằng `enableTag` (tag Bool, vd `CR01_RUN_FB`:
  máy dừng thì không quay) và nhân `scaleDegPerSecPerUnit` vào giá
  trị tag (vd tốc độ % của AF01 × 3,6 để 100% = 360°/s hiển thị).
  Tốc độ quay trong twin mẫu là **tốc độ hiển thị**, không phải tốc
  độ trục thật. Tích phân theo lịch sử tốc độ hiệu dụng *quan sát
  được từ lúc mở màn*: đoạn trước mẫu đầu tính tốc độ 0 và cảnh báo
  `TWN-W005`.
  Journal/recording server tự cấp lịch sử đầy đủ khi mở màn muộn
  còn mở (**OQ-685**) — góc trục mở muộn có thể khác góc nếu quan
  sát từ đầu run, đừng so góc tuyệt đối giữa hai cách mở màn.
- Node/ghi chú/bookmark `internal` chỉ engineer/instructor nhận qua
  DTO server; witness/trainee bị lọc ở server. Nhưng hình học GLB
  là asset chung mọi vai xem được twin đều tải: internal ẩn
  binding/ghi chú, **không giấu hình/tên node trong file**. Thêm
  nữa, witness đọc được nội dung pack nguyên văn qua đường nội dung
  pack (quyền `viewPacks`) trong khi twin DTO lọc internal — điểm
  này còn mở **OQ-688**, chưa quyết. Đừng nhúng bí mật vào GLB/pack
  rồi tưởng internal là ẩn toàn hệ thống.

Ba route của chương là cùng một màn, khác panel được đưa tới:
`/p/:p/twin/viewer` (canvas + danh sách node + tương tác xem),
`/p/:p/twin/mapping` (Mapping editor), `/p/:p/twin/behaviors`
(panel Behaviors). Thay `:p` bằng id dự án đang mở, ví dụ
`motor-interlock`. Lưu ý: dự án *đang mở trên server* quyết định dữ
liệu hiển thị — gõ route của dự án khác khi server đang mở dự án này
không tự chuyển dự án; hãy mở đúng dự án ở màn **Dự án** trước
(chương 2).

## Làm theo từng bước

Chuẩn bị: serve workspace bản sao của chương 2 (có crusher-sequence
và motor-interlock), đăng nhập localhost vai engineer như chương 1.
Mọi bước dưới đây chỉ quan sát; bước duy nhất ghi đĩa là lưu bookmark
ở bước 7 — làm trên bản sao, không làm trên `examples/` gốc.

1. Ở màn **Dự án**, bấm **Mở** trên thẻ **Crusher Sequence**, rồi
   bấm **3D Twin** ở menu trái nhóm **Điều khiển & mô phỏng**
   (route `/p/crusher-sequence/twin/viewer`). Đọc banner
   `TWN-W001`: đây là twin dây chuyền nghiền AF01 → CR01 → BC01 →
   BC02 → BC03 → BIN01 dựng bằng Blender, model synthetic pin
   sha256 trong `twin/twin.yaml`. Cuộn tới panel **Behaviors
   read-only** và đọc các behavior chuyển động: con lăn AF01 quay
   theo `AF01_SPEED_FB` (%) × scale 3,6 — tag giữ raw S7
   0–27648 trong TagDB/PLC (27648 = 100%), scaling trong
   `tags/tags.yaml` khai eng 0–100 % và twin chuyển raw→eng
   trước khi tính behavior/label như Watch, nên nhãn AF01 luôn
   trong thang 0–100 % (thấy số hàng nghìn % là lỗi scale, ghi
   lại nguyên văn); rotor CR01 quay 540°/s
   hiển thị nhưng chỉ khi `CR01_RUN_FB` bật (`enableTag`); con lăn
   BC01/BC02/BC03 360°/s cổng `RUN_FB` từng băng; cánh quạt FN01
   720°/s cổng `FN01_RUN_FB`; nhãn tốc độ AF01/dòng điện CT01 và
   hotspot mức cao cao LSHH01. Mức liệu BIN01 là hình tĩnh minh họa
   80% — `levelPct` chưa nối tag nên không đổi theo mô phỏng, đừng
   đọc nó như mức thật. Chạy mô phỏng (chương 8) cho dây chuyền
   khởi động rồi quan sát: máy nào chưa chạy thì bộ phận đó đứng
   yên đúng `RUN_FB`, AF01 quay nhanh dần theo % tốc độ. Khi dừng
   AF01 bằng `STOP_AF01 = FALSE`, lệnh chạy tắt ngay nhưng
   `AF01_RUN_FB` còn TRUE trong lúc biến tần giảm tốc 10 s
   (tốc độ còn trên ngưỡng 2%) — đó là decel của plant model,
   không phải seal-in kẹt; bước thêm quá 10 s sim thì RUN_FB tắt
   và nhãn AF01 về 0 %. Dừng mô
   phỏng trước khi sang bước 2. (Ảnh màn này ở Help chủ đề 3D Twin,
   chụp headless swiftshader — không phải GPU thật.)

2. Quay lại màn **Dự án**, bấm **Mở** trên thẻ **Motor Interlock**,
   rồi bấm **3D Twin** (route `/p/motor-interlock/twin/viewer`).
   Lần này banner `TWN-W001` có thêm câu fixture synthetic và
   X-011 chưa có. Đọc dòng thống kê dưới banner: `Model: lineA:
   twin/models/motor.glb · lineB: twin/models/motor.glb · 2 instance
   · 192 tam giác · 16 primitive · 0 texture · 21 draw call ước
   lượng · FPS đo … · Chất lượng tự động …`. Số tam giác/draw call
   là của fixture; FPS và chất lượng tự động (high/medium/low) tùy
   máy bạn — FPS thấp thì hệ thống tự hạ độ phân giải/tắt shadow,
   ngữ nghĩa trạng thái không đổi.

3. Cuộn xuống bảng **Node twin**. Đếm đủ **9 node**: Động cơ M01,
   Trục M01, Đèn lỗi, Đế máy (trang trí), Cánh tản nhiệt M01, Hộp
   đấu dây (trang trí), Cột đèn lỗi (trang trí) kèm badge
   "behavior ẩn", Cảm biến nội bộ (demo lọc vai) kèm nhãn "Node nội
   bộ (chỉ engineer/instructor thấy)", Động cơ dự phòng M02
   (instance lineB). Khi sim chưa chạy, các node có binding đều
   **Đang dừng** với `RUN_FB = FALSE` / `RUN_CMD = FALSE` /
   `FAULT_LAMP = FALSE` / `OVL_OK = FALSE`; ba node trang trí là
   **Không binding**. Bấm hàng **Động cơ M01**: panel **Thông tin
   node** hiện Thiết bị M01, Tag `RUN_FB = FALSE`, Node GLB
   `M01_Body`, Instance model `lineA` và nút **Mở faceplate**. Bấm
   thử **Mở faceplate** để thấy đường ra lệnh duy nhất là faceplate
   hiện có — rồi đóng lại, không ra lệnh trong chương này. Trên
   canvas: kéo để xoay, lăn chuột để zoom, chuột phải kéo để pan,
   rê chuột xem tooltip giá trị, bấm node để chọn. Nếu máy không có
   WebGL hoặc context bị mất, màn tự chuyển **fallback danh sách**
   (`TWN-W003`) vẫn đủ trạng thái/giá trị/bấm chọn; nút **Xem danh
   sách**/**Xem 3D** chuyển tay bất cứ lúc nào.

   ![Màn 3D Twin motor-interlock cuộn tới canvas hai instance motor synthetic và bảng Node twin: các node đầu Đang dừng với RUN_FB RUN_CMD FAULT_LAMP bằng FALSE, đế máy Không binding, panel Thông tin node M01 kèm nút Mở faceplate](assets/ch19/twin-viewer.png)

   *Hình 19.2 — (2) Canvas scene 2 instance của fixture synthetic;
   (3) bảng Node twin (đầu bảng) và panel Thông tin node Động cơ
   M01 với nút Mở faceplate — đường ra lệnh duy nhất, twin không tự
   gửi lệnh.*

4. Trong panel **Tương tác xem: đồng bộ chọn / isolate / bookmark /
   đo**, đọc dòng **Đồng bộ chọn**. Chọn node M01 ở bước 3 thì
   selection dùng chung với Watch/faceplate-HMI: chọn tag ở Watch
   thì twin chọn node khớp tag trước, thiết bị sau. Bấm **Isolate
   node đang chọn** — canvas chỉ còn node đó nổi bật, các node khác
   mờ/ẩn và danh sách gắn badge "isolate"; bấm **Ẩn node đang
   chọn** rồi **Hiện tất cả (bỏ isolate/ẩn)** để khôi phục. Chọn
   **Isolate instance** = `lineB` để chỉ xem động cơ dự phòng.
   Tất cả chỉ đổi hiển thị: không ghi tag/journal/lệnh, và node
   đang bị behavior ẩn (cột đèn khi `OVL_OK = FALSE`) không hiện
   lại nhờ isolate — behavior ẩn thắng isolate.

5. Ở mục **Đo khoảng cách 2 điểm (read-only)**, đọc dòng tỉ lệ
   `Tỉ lệ: 1 = 1 m` (khai ở `scene.measure` trong twin.yaml của
   fixture). Điểm A/B mặc định cho kết quả **Khoảng cách: 5.000 m
   (5.000 scene)** — đây là bộ ba 3-4-5: đổi Điểm A thành
   `0, 0, 0`, Điểm B thành `3, 4, 0` thì vẫn 5.000 m. Thử Điểm B =
   `6, 8, 0` để thấy 10.000 m, rồi trả lại. Cũng đo được bằng nút
   **Node đang chọn → A**/**Node đang chọn → B** hoặc tick **Chế độ
   click đo trên canvas** rồi bấm hai điểm. Điểm/tỉ lệ hỏng (NaN,
   vượt trần, `metersPerUnit` ≤ 0) hiện `TWN-E009` tại chỗ, không
   hiện số đo giả. Nhớ: tỉ lệ do người khai trong twin.yaml quyết
   định — khai sai tỉ lệ là số đo sai có hệ thống, twin không tự
   biết kích thước thật.

6. Mở route `/p/motor-interlock/twin/mapping` (hoặc cuộn tới panel
   **Mapping editor — gán node ↔ thiết bị/tag/alarm**). Đọc dòng
   **Node đang gán**: Động cơ M01 (M01) · lineA/M01_Body. Mục **Gợi
   ý theo tên (chỉ đề xuất)** hiện `equipment: M01 (100 exact)` —
   gợi ý chỉ điền nháp, **không tự gán**. Ô **Tìm thiết bị/tag/alarm**
   và ba danh sách Thiết bị/Tag/Alarm cho chọn đích; Tag liệt kê đủ
   8 tag motor-interlock kèm kiểu `(bool)`. Dòng **Xem trước** hiện
   màu/tooltip dự kiến: "Động cơ M01 Đang dừng · RUN_FB = FALSE ·
   M01". Quy trình lưu đúng là: chọn đích → **Validate** (kiểm đích
   tồn tại, đơn vị/loại khớp, lỗi là `TWN-E005`, chưa ghi đĩa) →
   tick **Tôi xác nhận gán mapping này cho node (gợi ý không tự
   gán)** → **Lưu mapping (etag)**. Chưa tick xác nhận thì nút lưu
   khóa; etag lệch (file đã đổi nơi khác) bị chặn 409, không ghi đè
   lặng; mapping sai bị chặn 422 và file cũ giữ nguyên. Trong
   chương này **không bấm Lưu mapping** — bạn chỉ đọc và bấm
   **Validate** với mapping hiện hành để thấy nó hợp lệ. Chỉ
   engineer sửa mapping; instructor/witness xem, trainee không thấy
   catalog/mapping internal.

   ![Panel Mapping editor của twin motor-interlock: node đang gán Động cơ M01 lineA/M01_Body, gợi ý equipment M01 100 exact, danh sách thiết bị/tag/alarm, xem trước trạng thái, ô xác nhận và nút Validate, Lưu mapping etag](assets/ch19/twin-mapping.png)

   *Hình 19.3 — (6) Mapping editor: gợi ý theo tên chỉ là đề xuất,
   xem trước trước khi Validate, tick xác nhận mới lưu được bằng
   etag; chương này không lưu.*

7. Quay lại `/p/motor-interlock/twin/viewer`, panel **Bookmark
   camera**: nhập **Tên bookmark mới** là `Tổng quan dây chuyền`,
   không tick **Bookmark nội bộ**, bấm **Lưu bookmark hiện tại**
   (chỉ engineer lưu/xóa được; ghi `twin/bookmarks.yaml` bằng etag
   atomic + audit). Bookmark lưu góc camera kèm chọn/isolate/ẩn hiện
   tại. Xoay canvas đi chỗ khác rồi bấm **Áp dụng** để camera quay
   về; ref không có trong DTO vai hiện hành bị bỏ qua. Bookmark
   chứa ref internal mà không khai internal bị `TWN-E009`; bookmark
   internal bị lọc hẳn phía server cho witness/trainee (tên/camera
   không lộ) — nhưng nhớ giới hạn OQ-688 ở mục khái niệm về đường
   nội dung pack. Xóa bookmark bạn vừa tạo bằng nút **Xóa** để trả
   bản sao về trạng thái đầu, hoặc giữ lại trên bản sao của bạn.

8. Mở route `/p/motor-interlock/twin/behaviors` (hoặc cuộn tới
   panel **Behaviors read-only**). Đọc đủ **5 behavior** của fixture
   tại `simTime 0 ms`: `spin_shaft rotate → M01_SHAFT · 0.0° · tổng
   tích lũy 0.0°`; `blink_fault alarmBlink → FAULT_LAMP_NODE · pha
   tắt/không alarm`; `pole_visibility visibility → FAULT_POLE_NODE
   · đang ẩn` (vì `OVL_OK = FALSE`); `m01_label label → M01 · M01
   FALSE`; `fault_hotspot hotspot → FAULT_LAMP_NODE · đang ẩn`.
   Chạy mô phỏng bằng sim bar (chương 8) vài giây rồi **Tạm dừng**:
   trục quay theo tốc độ hằng 90°/s của fixture, nhãn đổi theo
   `RUN_FB`. Đầu vào behavior hỏng bị cô lập `TWN-W004`, scene còn
   lại vẫn chạy; hai behavior xung đột cùng node+property bị từ
   chối `TWN-E008` khi lưu. Ngay dưới panel là **Gợi ý behavior
   rotate theo vai thiết bị (nháp)**: chọn một node đã gắn thiết bị
   motor/conveyor/VFD, máy gợi ý rotate từ role `runFb`/`speedFb`
   của thiết bị (tốc độ hiển thị đề xuất, sửa được tốc độ/scale);
   chỉ khi engineer tick xác nhận và bấm **Áp dụng behavior
   (etag)** mới ghi vào `twin.yaml` kèm audit — gợi ý không bao giờ
   tự ghi, node đã có rotate trục z thì không gợi ý trùng. Trong
   chương này chỉ đọc panel, không áp dụng. Label/hotspot là text thuần: markup
   trong text hiện nguyên văn dạng chữ, không chạy HTML.

   ![Panel Behaviors read-only của twin motor-interlock: năm behavior spin_shaft rotate, blink_fault alarmBlink, pole_visibility đang ẩn, m01_label M01 FALSE, fault_hotspot đang ẩn, kèm chẩn đoán TWN-W001 và editor twin.yaml](assets/ch19/twin-behaviors.png)

   *Hình 19.4 — (8) Năm behavior của fixture tại simTime 0 ms;
   cột đèn và hotspot đang ẩn vì OVL_OK/FAULT_LAMP đang FALSE;
   (2) chẩn đoán TWN-W001 nhắc lại fixture synthetic, X-011 chưa có.*

9. Đọc mục **Chẩn đoán twin (Problems)**: đúng một dòng `TWN-W001
   [warning]` về fixture synthetic/read-only. Editor **twin.yaml
   (engineer)** ở cuối màn hiện `twin/twin.yaml · etag …` với nút
   **Validate**/**Lưu etag**: Validate kiểm schema + GLB + binding
   mà không ghi đĩa; Lưu etag để server kiểm lại rồi ghi atomic,
   409 là xung đột etag, 422 là còn lỗi `TWN-*` và file cũ giữ
   nguyên. Vai khác chỉ xem editor. Muốn thử scene mẫu đóng gói:
   vào **Thư viện** (nhóm Thiết kế & dữ liệu), tab **Có sẵn
   (built-in)**, bật pack `core-twin@1.0.0` cho dự án bản sao —
   chưa bật thì model ref `pack:core-twin/...` bị `TWN-E006` và
   trainee không thấy pack; bật rồi mới trỏ instance tới
   `pack:core-twin/twin/models/sample-motor.glb` hoặc
   `sample-pump.glb` kèm pin sha256 của pack, và phải mapping lại
   tag/thiết bị `SAMPLE_*` theo catalog dự án. Chưa có UI sao chép/
   áp `twin.yaml` từ pack tự động — copy tay + mapping lại, dễ sai
   pin/tag nên làm trên bản sao và Validate trước khi tin.

## Kết quả phải thấy

- Crusher: twin dây chuyền nghiền hiện canvas + node AF01/CR01/
  BC01–BC03/BIN01/FN01, panel behaviors có `cr01_rotor_rotate`
  (540°/s + `enableTag CR01_RUN_FB`) và `af01_head_rotate` (tag
  `AF01_SPEED_FB` × scale 3,6), chẩn đoán twin không error.
  Motor-interlock: banner `TWN-W001` kèm
  câu synthetic/X-011, dòng Model **2 instance · 192 tam giác · 16
  primitive · 0 texture · 21 draw call ước lượng** (FPS/chất lượng
  tùy máy).
- Bảng Node twin đủ **9 node**; khi sim chưa chạy: node có binding
  **Đang dừng**, 3 node trang trí **Không binding**, cột đèn badge
  "behavior ẩn", node cảm biến nội bộ có nhãn internal (vai
  engineer). Problems của motor-interlock: **0 error · 5 warning**
  ở thanh trạng thái.
- Đo mặc định và bộ `0,0,0` → `3,4,0` đều **5.000 m (5.000
  scene)** với tỉ lệ 1 = 1 m; `6,8,0` cho 10.000 m.
- Mapping editor: node đang gán M01 · lineA/M01_Body, gợi ý
  `equipment: M01 (100 exact)`, xem trước "Động cơ M01 Đang dừng ·
  RUN_FB = FALSE · M01"; Validate mapping hiện hành không báo lỗi
  `TWN-E005`.
- Behaviors đủ **5** dòng như bước 8 tại simTime 0 ms; chẩn đoán
  twin đúng **1** dòng `TWN-W001`.
- Không thao tác nào trong chương làm đổi tag/journal: sim bar vẫn
  là đường điều khiển mô phỏng, faceplate là đường ra lệnh thiết
  bị, twin chỉ quan sát.

## Checkpoint

- [ ] Bạn phân biệt được trạng thái vắng `twin/twin.yaml` (hợp lệ,
  chunk 3D không tải) với twin hỏng có chẩn đoán `TWN-E*`, và giải
  thích được `enableTag`/`scaleDegPerSecPerUnit` trên twin crusher
  (máy dừng không quay; % × 3,6; tốc độ hiển thị không phải trục
  thật).
- [ ] Bạn đếm đúng 2 instance/9 node/5 behavior của fixture motor
  và giải thích vì sao cột đèn đang ẩn còn đế máy là Không binding.
- [ ] Đo `0,0,0` → `3,4,0` ra 5.000 m và bạn nêu được tỉ lệ
  `scene.measure` sai thì số đo sai thế nào.
- [ ] Bạn nói được ba giới hạn: twin read-only không là bằng chứng
  FAT; GLB synthetic/X-011 chưa có + chưa decoder Draco; rotate
  theo tag mở muộn thiếu lịch sử (`TWN-W005`, OQ-685) và internal
  không giấu hình học/OQ-688.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Mở route twin của crusher mà thấy scene motor | Server đang mở motor-interlock; route không tự chuyển dự án | Vào **Dự án**, bấm **Mở** đúng thẻ rồi mới vào **3D Twin** |
| Chỉ thấy danh sách node, không canvas, kèm `TWN-W003` | Không WebGL, context lost, model render lỗi, hoặc đang ép **Xem danh sách** | Đọc lý do kèm theo; danh sách vẫn đủ trạng thái/giá trị/chọn node; thử **Xem 3D** sau khi đổi máy/trình duyệt. Đây là fallback đúng thiết kế, không phải mất dữ liệu |
| Node không binding, cảnh báo `TWN-W002` | Node chưa gán thiết bị/tag/alarm và không khai `decorative: true` | Gán mapping ở Mapping editor hoặc khai decorative trong twin.yaml rồi Validate |
| `TWN-E005` khi Validate mapping | Đích thiết bị/tag/alarm không tồn tại, lệch đơn vị, hoặc `modelNode` vắng/trùng tên trong GLB | Sửa đích theo catalog dự án; tên node GLB phải ổn định và duy nhất cho node sẽ binding |
| `TWN-E006` với model `pack:core-twin/...` | Pack chưa bật cho dự án, hoặc đường ref thoát phạm vi twin/pack | Vào **Thư viện** bật `core-twin` cho dự án; ref phải ở `twin/models/*.glb` hoặc tương đối trong pack đã bật |
| GLB bị từ chối `TWN-E002`/`TWN-E003`/`TWN-E004` | External ref, extension Draco/meshopt/KTX2 chưa decoder, cấu trúc/accessor hỏng, hoặc vượt ngân sách tổng scene | Xuất lại GLB tự chứa không các extension đó, giảm tam giác/texture ở pipeline xuất; không nới trần trong code |
| Lưu mapping/bookmark/twin.yaml bị 409 | Etag lệch: file đã đổi nơi khác từ lúc bạn đọc | Nạp lại bản mới, rà diff, rồi lưu lại bằng etag mới; không ghi đè mù |
| Góc trục quay khác phiên mở màn sớm hơn, kèm `TWN-W005` | Rotate theo tag chỉ tích phân lịch sử quan sát từ lúc mở màn; journal server đầy đủ còn OQ-685 | Ghi nhận giới hạn; muốn so góc phải dùng cùng lịch sử mẫu, không kết luận vị trí trục thật từ góc twin |
| Trainee/witness vẫn thấy hình node internal | Internal chỉ ẩn binding/ghi chú/bookmark ở DTO, hình học GLB là asset chung; witness còn đọc nội dung pack qua `viewPacks` (OQ-688) | Muốn giấu hẳn phải tách model/pack; không nhúng bí mật vào GLB/pack dùng chung |

## Vì sao bước này tồn tại

Khi commissioning, câu hỏi "thiết bị nào đang trip và nó nằm ở đâu
trong dây chuyền" trả lời nhanh hơn trên mô hình không gian — nhưng
chính sự trực quan đó dễ làm người xem tin màu 3D như bằng chứng.
Twin của VCS cố ý read-only tuyệt đối và gắn cảnh báo `TWN-W001` để
nó chỉ là kính quan sát: mọi lệnh vẫn qua faceplate có confirm/audit,
mọi kết luận nghiệm thu vẫn dựa HMI/faceplate/alarm/FAT procedure.
Bỏ giới hạn này — cho click node gửi lệnh, hoặc coi scene synthetic
là mô hình hiện trường — là biến một công cụ định hướng thành nguồn
bằng chứng giả. Học twin đúng cách là học cả điều nó không chứng
minh được: hình học thật (X-011), vị trí trục thật khi mở màn muộn
(OQ-685), và tính ẩn của nội dung internal (OQ-688).

## Bài tập

1. Trên bản sao motor-interlock, isolate instance `lineB`, chọn node
   Động cơ dự phòng M02, rồi đo từ Điểm A `0, 0, 0` tới Điểm B
   `0, 0, 12`. Ghi kết quả và giải thích vì sao isolate không làm
   đổi số đo.
2. Trong Mapping editor, chọn node Đèn lỗi, đọc gợi ý theo tên và
   dòng Xem trước, bấm **Validate** nhưng **không** tick xác nhận,
   không lưu. Nêu điều gì xảy ra nếu bạn tick xác nhận rồi lưu một
   mapping gán sai tag — và vì sao gợi ý không bao giờ tự lưu.
3. Giải thích cho đồng nghiệp vì sao không dùng ảnh twin màu xanh
   để ký nghiệm thu vị trí động cơ, nêu ít nhất ba giới hạn trong
   chương.

**Đáp án/kết quả kỳ vọng:** (1) Khoảng cách **12.000 m** với tỉ lệ
1 = 1 m; isolate/ẩn chỉ đổi hiển thị, không đổi tọa độ điểm đo hay
tỉ lệ scene. (2) Validate chỉ kiểm đích/đơn vị/loại và báo
`TWN-E005` nếu sai, chưa ghi đĩa; tick xác nhận + **Lưu mapping
(etag)** mới ghi `twin.yaml` kèm audit — gán sai tag mà Validate
không bắt được (tag tồn tại, đúng kiểu) thì màu node sẽ theo tag sai
một cách lặng lẽ đúng hình thức, nên mapping phải rà theo catalog/
thiết bị thật trước khi lưu; gợi ý theo tên chỉ điền nháp vì tên
giống nhau không chứng minh cùng thiết bị. (3) Twin read-only theo
tag/alarm mô phỏng (`TWN-W001`), GLB fixture synthetic và X-011 chưa
có nên hình học/vị trí không phải hiện trường, FPS/render headless
không thay GPU thật, rotate mở muộn thiếu lịch sử (`TWN-W005`/
OQ-685); nghiệm thu dựa faceplate/HMI/alarm/FAT procedure. Đáp án
gọn cũng có ở [phụ lục F](phu-luc-f-dap-an.md).

> **Ghi chú M7 element/template (đang build, chưa cổng G7 ký):** P7.0 signal contract v1/role registry r1.0 và P7.1 element v1 đã merge; mã `SIG-*`/`LIB-*` tra ở [phụ lục B](phu-luc-b-diagnostic.md). Twin/preview vẫn read-only, không ghi tag/lệnh/journal từ scene.
