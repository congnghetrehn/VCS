# Chương 9 — Scope, trend và sự kiện: đọc quá trình theo thời gian

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 40–50 phút · Tiên quyết: chương 8
> (khởi động chuỗi bằng Bước, snapshot mốc sạch), crusher mở sạch ·
> Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung 1440×900,
> Chromium headless (swiftshader) từ server thật phục vụ bản sao
> crusher-sequence, chụp 2026-12-25; chú thích đánh số trong caption
> khớp số bước.

## Bạn sẽ làm được gì

Bạn dùng **Scope** vẽ tín hiệu theo sim time (tối đa 16 tín hiệu,
trigger, cursor Δt/Δy, xuất CSV/PNG), đọc **Sự kiện** theo hai trục
sim/wall để dựng lại một sự cố, và phân biệt Scope với **HMI Trend**
(lịch sử tag dài hạn, pen, downsample). Số đo chính của chương:
thêm `BC01_RUN_FB` vào Scope cho **1/16** tín hiệu, min/max/cuối
đều 0 ở trạng thái sạch.

## Khái niệm trong 5 phút

Ba công cụ nhìn thời gian, ba câu hỏi khác nhau:

- **Scope** (run console): máy hiện sóng của buổi chạy — tín hiệu
  bool bậc thang, analog nhiều trục Y, trigger cạnh/mức/biểu thức,
  cursor A/B đo Δt/Δy, zoom/pan, ghim xem lại history, xuất
  CSV/PNG. Dùng để trả lời "tín hiệu này đổi tại sim ms nào, trước
  hay sau tín hiệu kia".
- **Sự kiện** (run console): projection hợp nhất plant ring +
  audit + journal (khi đang ghi) + diagnostics + alarm, hai trục
  **sim** và **wall** tách bạch — mục thiếu trục hiện `—` và xuống
  cuối khi sắp theo trục đó. Dùng để trả lời "chuyện gì xảy ra theo
  thứ tự nào, ai/nguồn nào gây ra". Panel alarm thu gọn ở đầu màn
  này; AlarmList đầy đủ ở chương 10.
- **HMI Trend**: lịch sử tag theo sim time dạng epoch, downsample
  LTTB/min-max, pen lưu theo trend, cửa sổ 30s–24h. Mọi vai xem
  live; sửa pen cần engineer; xuất CSV/PNG cần
  engineer/witness/instructor. Dùng cho vận hành dài hạn, không
  thay Scope khi đo cạnh tín hiệu từng 100 ms.

Kỷ luật đọc số: mọi mốc trong chương này là **sim ms**. Wall time
(giờ máy) chỉ để đối chiếu audit người thao tác; suy sim từ wall
hoặc ngược lại là lỗi đọc bằng chứng mà màn Sự kiện cố tình ngăn
bằng hai trục riêng.

## Làm theo từng bước

Crusher mở sạch, sim 0 ms (khôi phục snapshot chương 8 nếu cần).

1. Tab **Scope** của run console (route
   `/p/crusher-sequence/run/scope`). Đọc dòng mô tả: "Tối đa 16 tín
   hiệu: bool bậc thang, analog nhiều trục Y, trigger
   cạnh/mức/biểu thức, cursor Δt/Δy, zoom/pan, ghim xem lại
   history, xuất CSV/PNG." Trạng thái sạch: **Tín hiệu 0/16**,
   **Chưa có tín hiệu — thêm tag để vẽ**, bố cục **Default** chưa
   lưu, nút **Cửa sổ (ms)**, **Ghim/xem lại**, **Zoom vào/ra**,
   **Pan trái/phải**, **Về sống**, **Nạp lại history**, **Xuất
   CSV**, **Xuất PNG**. Khối **Trigger** có **Kiểu trigger**
   (Tắt/Cạnh/Mức/Biểu thức bool), **Tag trigger**, **Biểu thức
   trigger**, **Mức (raw)**, **Pre (ms)**, **Post (ms)**; cursor có
   ô **Cursor A (ms)**/**Cursor B (ms)** và hướng dẫn "Click biểu
   đồ đặt A, Shift+click đặt B, kéo để pan, lăn chuột zoom."

   ![Scope trạng thái sạch: 0 trên 16 tín hiệu, chưa có tín hiệu thêm tag để vẽ, nút cửa sổ ghim zoom pan xuất CSV PNG và khối trigger phía dưới](assets/ch09/run-scope.png)

   *Hình 9.1 — (1) Scope sạch 0/16. Trigger/cursor nằm dưới biểu
   đồ; bố cục chưa lưu thì tải lại trang mất tín hiệu đã thêm.*

2. Gõ `BC01_RUN_FB` vào ô **Tín hiệu** (ô có danh sách gợi ý tag),
   bấm **Thêm tín hiệu**. Số đếm thành **1/16**, dòng tín hiệu ghi
   `BC01_RUN_FB` với **min 0 · max 0 · cuối 0**, chọn **Trục Y**,
   **Màu**, nút **Bỏ tín hiệu**; bố cục chuyển **Chưa lưu**. Thêm
   tiếp `BC01_RUN_CMD` và `FAULT_BC01` thành 3/16. Ba tín hiệu này
   là bộ ba đọc mọi sự cố băng tải ở chương 10: lệnh, feedback,
   fault.

   ![Scope sau khi thêm BC01_RUN_FB: 1 trên 16 tín hiệu min max cuối đều 0, bố cục chưa lưu, hướng dẫn click đặt cursor A Shift click đặt B](assets/ch09/run-scope-signal.png)

   *Hình 9.2 — (2) Một tín hiệu đã thêm ở trạng thái sạch:
   min/max/cuối 0. Số này đổi khi sim chạy qua cạnh lên của
   RUN_FB.*

3. Đo cạnh khởi động bằng Scope + Bước: sang Watch làm lại chuỗi
   chương 8 tới khi BC01 sắp khởi động (permissive + FN01, OP01,
   BC03, BC02 đã chạy, bước 28/sim 2800 ms), ghi `START_BC01` =
   TRUE, về Scope bấm **Bước** trên sim bar từng bước và nhìn bậc
   thang: `BC01_RUN_CMD` lên TRUE ngay bước kế (bước 29/sim
   2900 ms — logic PLC chốt lệnh ở scan đầu tiên sau khi ghi START),
   `BC01_RUN_FB` lên TRUE ở bước 35/sim 3500 ms, `FAULT_BC01` giữ
   0. Đặt cursor A tại cạnh RUN_CMD, Shift+click đặt cursor B tại
   cạnh RUN_FB: **Δt RUN_CMD→RUN_FB = 600 ms sim** (3500 − 2900,
   sáu bước ramp/feedback của plant). Phân biệt hai khoảng hay bị
   trộn: **700 ms là ghi START (mốc bước 28/2800 ms) → RUN_FB**
   (bảy bước chương 8 đếm), còn Δt giữa hai cạnh tín hiệu trên
   Scope là 600 ms vì RUN_CMD đã lên ở bước đầu tiên của bảy bước
   đó. Cursor đo cạnh-tới-cạnh; đếm bước chương 8 đo lệnh-ghi-tới-
   feedback — cùng một quá trình, hai mốc đầu khác nhau.
   Xuất **CSV** nếu muốn giữ số liệu thô của cửa sổ đang xem; xuất
   **PNG** là ảnh biểu đồ cho báo cáo, không thay CSV khi cần số.

4. Trigger: đặt **Kiểu trigger** = **Cạnh**, **Tag trigger** =
   `FAULT_BC01`, Pre/Post theo nhu cầu quan sát (vd Pre 1000 ms,
   Post 2000 ms). Trigger cạnh chụp cửa sổ quanh thời điểm fault
   lên — chương 10 bạn tiêm overload và sẽ thấy trigger bắt đúng
   cạnh đó. Tắt trigger về **Tắt** khi học xong để không tự ghim
   cửa sổ cũ gây hiểu nhầm "sóng đứng yên".

5. Tab **Sự kiện** (route `/p/crusher-sequence/run/events`). Đầu màn là panel **Alarm (engine lõi)** thu gọn:
   đếm theo trạng thái và dòng alarm hiện có (crusher sạch chưa
   khai alarm thì ghi chưa có alarm nào; bản sao đã làm chương 10
   sẽ hiện ALM_FAULT_BC01 normal). Dưới là bộ lọc **Nguồn**
   (Tất cả/plant/audit/journal/diagnostic/alarm), **Loại**
   (state/fault/alarm/write/source/control/snapshot/runtime/assert/
   audit/diagnostic/info), **Thiết bị**, **Tìm chữ**, **Mức**,
   **Sim từ/đến (ms)**, **Wall từ/đến (ISO)**, **Sắp theo trục**
   Sim/Wall, **Chiều** Mới → cũ/Cũ → mới, nút **Lọc**, **Xuất
   CSV**, **Xuất JSON**, và dòng tổng khớp lọc tách theo nguồn.
   Ghi chú cuối màn nói thẳng: hai trục tách bạch, không suy trục
   này từ trục kia; journal đang ghi hiện sự kiện đầu vào ngoài
   theo sim time; assert chưa có nguồn thật nên lọc assert cho kết
   quả rỗng.

   ![Màn Sự kiện: panel alarm thu gọn phía trên, bộ lọc nguồn loại thiết bị mức và hai trục sim wall, tổng khớp lọc tách theo nguồn, xuất CSV JSON](assets/ch09/run-events.png)

   *Hình 9.3 — (5) Sự kiện hợp nhất plant/audit/journal/
   diagnostic/alarm với hai trục sim/wall riêng. Số tổng trên máy
   bạn phụ thuộc lịch sử thao tác của bản sao.*

6. Đọc một sự cố bằng Sự kiện: lọc **Nguồn** = plant, **Loại** =
   fault, sắp theo trục **Sim**, chiều **Cũ → mới**. Sau buổi tiêm
   lỗi chương 10, dòng `plant.fault` ghi lỗi bật tại sim ms nào;
   lọc thêm **Loại** = state cùng thiết bị BC01 để thấy
   speedPct/running đổi sau đó; lọc **Nguồn** = journal (khi bản
   ghi đang chạy) để thấy đầu vào ngoài nào — ghi tag, tiêm lỗi —
   đứng trước chuỗi hệ quả. Thứ tự sim ms là xương sống của báo cáo
   sự cố; wall time chỉ trả lời ai bấm lúc mấy giờ máy.

7. HMI Trend: menu **Điều khiển & mô phỏng → HMI → Trend** (route
   `/p/crusher-sequence/hmi/trends`). Đọc mô tả: lịch sử tag theo
   sim time (epoch, downsample LTTB/min-max), mọi vai xem live, sửa
   pen cần engineer, xuất cần engineer/witness/instructor. Trạng
   thái mẫu: **Trend đã lưu (pen tạm)**, **Live/Lịch sử/Ghim**,
   **Cửa sổ** 30s/1m/5m/15m/1h/24h, **Epoch latest**,
   **Downsample LTTB/min-max**, dòng **Mẫu đã lưu** kèm chu kỳ mẫu
   1000 ms, **Chưa có pen nào — engineer thêm pen tag để vẽ trend**,
   khối **Sửa pen + retention (engineer)** với Id trend, Tiêu đề,
   Chu kỳ mẫu, retention, nút **Thêm pen**, **Lưu trend**, và khối
   xóa lịch sử tường minh có audit. Thêm pen `CT01` (dòng CR01) để
   thấy pen analog; trend mẫu theo chu kỳ 1000 ms nên không đọc
   cạnh 100 ms ở đây — việc đó của Scope.

   ![HMI Trend crusher: cửa sổ thời gian epoch downsample LTTB min-max, chưa có pen nào, khối sửa pen retention và xuất CSV PNG](assets/ch09/hmi-trends.png)

   *Hình 9.4 — (7) HMI Trend chưa pen: lịch sử dài hạn theo epoch,
   downsample và retention. Khác Scope ở mục đích và độ phân giải.*

8. Khôi phục snapshot mốc sạch (chương 8 bước 10) để chương 10 bắt
   đầu từ cùng trạng thái; bố cục Scope chưa lưu sẽ mất khi tải lại
   trang — muốn giữ thì **Lưu bố cục** ở Scope/Watch trên bản sao.

> **Cảnh báo bằng chứng:** ảnh PNG của Scope/Trend là hình minh họa
> cửa sổ đã chọn, không phải dữ liệu gốc. Khi kết luận đo lường,
> xuất CSV kèm sim ms và ghi rõ cửa sổ/trigger/cursor đã dùng;
> downsample LTTB/min-max của Trend có thể làm mượt đỉnh ngắn —
> đỉnh quyết định kết luận phải kiểm bằng Scope/history gốc.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Scope sạch | **0/16**, "Chưa có tín hiệu — thêm tag để vẽ" |
| Thêm BC01_RUN_FB | **1/16**, min 0 · max 0 · cuối 0, bố cục Chưa lưu |
| Cạnh khởi động BC01 | Ghi START sau bước 28/2800 ms; RUN_CMD TRUE bước 29/2900 ms, RUN_FB TRUE bước 35/3500 ms, **Δt cursor RUN_CMD→RUN_FB = 600 ms** (700 ms là ghi START→RUN_FB), FAULT giữ 0 |
| Trigger | Kiểu Tắt/Cạnh/Mức/Biểu thức bool, Pre/Post ms, tag/biểu thức trigger |
| Sự kiện | Lọc nguồn/loại/thiết bị/mức, hai trục sim/wall, tổng khớp lọc tách nguồn, xuất CSV/JSON |
| HMI Trend | Chưa pen, cửa sổ 30s–24h, epoch latest, downsample LTTB/min-max, chu kỳ mẫu 1000 ms |

## Checkpoint

- [ ] Bạn thêm được tín hiệu Scope, đọc min/max/cuối và đặt cursor
  A/B đo Δt cạnh RUN_CMD→RUN_FB = 600 ms và giải thích vì sao
  ghi START→RUN_FB lại là 700 ms (RUN_CMD lên ở bước đầu tiên).
- [ ] Bạn lọc Sự kiện theo nguồn/loại/trục sim để dựng thứ tự một
  sự cố, không trộn wall time vào kết luận sim.
- [ ] Bạn phân biệt Scope, Sự kiện, HMI Trend bằng câu hỏi mỗi công
  cụ trả lời và độ phân giải của nó.
- [ ] Bạn nêu được vì sao PNG/downsample không thay CSV số gốc khi
  kết luận đo lường.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Thêm tín hiệu không bật nút | Ô Tín hiệu chưa có tên tag hợp lệ | Gõ đúng `BC01_RUN_FB` và chọn từ gợi ý; tag không tồn tại thì nút Thêm tín hiệu giữ mờ |
| Sóng đứng yên dù sim đang chạy | Cửa sổ đang ghim/xem lại history, trigger đã chụp cửa sổ cũ, hoặc tín hiệu thật sự không đổi | Bấm **Về sống**, tắt trigger, kiểm sim time trên sim bar có tăng không và tag có đổi ở Watch không |
| Cursor Δt ra 700 ms thay vì 600 ms | Cursor A đặt tại mốc ghi START (bước 28/2800 ms) chứ không phải cạnh RUN_CMD (bước 29/2900 ms), hoặc đặt lệch cạnh | Đặt A đúng cạnh lên của RUN_CMD, B đúng cạnh lên của RUN_FB: 3500 − 2900 = 600 ms. 700 ms chỉ đúng cho khoảng ghi START→RUN_FB; đối chiếu đếm bước chương 8 — số bước là chuẩn, cursor là cách đọc |
| Sự kiện lọc assert rỗng | Assert chưa có nguồn thật ở bản này | Đúng giới hạn ghi trên màn; dùng plant/journal/alarm để dựng sự cố, không kết luận "không có assert nào fail" từ danh sách rỗng |
| Trend không thấy đỉnh ngắn | Chu kỳ mẫu 1000 ms + downsample làm mượt | Kiểm bằng Scope/history gốc ở độ phân giải bước sim; trend dài hạn không dùng để phủ nhận đỉnh ngắn |

## Vì sao bước này tồn tại

Chạy được mới là nửa đầu; đọc được quá trình theo thời gian mới
biến lần chạy thành bằng chứng. Scope cho cạnh tín hiệu từng
100 ms, Sự kiện cho chuỗi nhân quả có nguồn và trục thời gian rõ
ràng, Trend cho xu hướng vận hành dài. Trộn ba công cụ — lấy ảnh
trend downsample kết luận đỉnh, lấy wall time kết luận thứ tự sim —
là cách báo cáo sự cố sai mà trông rất chuyên nghiệp.

## Bài tập

1. Thêm `CT01` và `TT01` vào Scope cùng ba tín hiệu BC01 (5/16),
   khởi động chuỗi tới CR01 (chương 8 bài tập) và ghi min/max/cuối
   của CT01 sau khi CR01 chạy ổn định 20 bước.
2. Lọc Sự kiện Nguồn = audit, sắp trục Wall, ghi ba dòng mới nhất
   và giải thích vì sao chúng không có sim ms đáng tin để xếp thứ
   tự sự cố mô phỏng.

**Đáp án/kết quả kỳ vọng:** (1) Scope hiện 5/16; CT01 là analog raw
0–27648 tương ứng eng 0–200 A, giá trị cụ thể phụ thuộc trạng thái
tải mô hình tại thời điểm đo — điểm chấm là bạn đọc đúng min/max/
cuối kèm sim time, không phải một con số thuộc lòng. (2) Audit là
trục wall (ai thao tác lúc nào trên máy); sự cố mô phỏng xếp theo
sim ms từ plant/journal/alarm. Trộn hai trục để kết luận nhân quả
là sai phương pháp dù thứ tự trông hợp lý.
