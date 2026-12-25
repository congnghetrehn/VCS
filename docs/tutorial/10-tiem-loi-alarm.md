# Chương 10 — Tiêm lỗi và alarm: pull-cord, overload, ack và reset đúng trình tự

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 60–75 phút · Tiên quyết: chương 8
> (chuỗi khởi động bằng Bước, Watch đã thêm tag lệnh/feedback),
> chương 9 (Scope/Sự kiện), crusher mở sạch · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25 bằng chạy thật từng bước. Ảnh chụp: theme
> Sáng, tiếng Việt, khung 1440×900, Chromium headless (swiftshader)
> từ server thật phục vụ bản sao crusher-sequence, chụp 2026-12-25;
> chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn tiêm lỗi thiết bị/tín hiệu có lịch ở màn **Lỗi**, thực hành trọn
hai sự cố BC01 bằng bước tất định — **pull-cord** (RUN_CMD rớt ngay
bước kế, RUN_FB rớt sau 9 bước, FAULT không chốt) và **overload**
(FAULT_BC01 chốt, alarm `ALM_FAULT_BC01` active-unack → ack →
active-ack → gỡ lỗi → reset → khởi động lại) — và đọc alarm list
với ack/shelve/flood/standing, cấu hình/gợi ý alarm, operator log.
Mọi lỗi tiêm vào mô hình nội bộ; không thiết bị thật nào bị tác
động.

## Khái niệm trong 5 phút

**Tiêm lỗi** là đưa hỏng hóc có kiểm soát vào plant model để kiểm
logic bảo vệ: lỗi thiết bị theo model (vd switch_di:
stuckActive/stuckInactive/chatter), lỗi tín hiệu theo role
(stuck/freeze/invert/delay/wireBreak/chatter), preset, đặt nguồn
tín hiệu (manual/const/ramp/sine/link; series-csv chưa hỗ trợ, cảnh
báo `RUN-W001`), trạng thái nhanh. Lịch lỗi là trạng thái phiên:
tiêm ngay, sau X ms sim, tại mốc sim, tự gỡ sau thời lượng hoặc gỡ
tay; reset mô phỏng xóa lịch và nêu số lịch mất.

**Alarm** là lớp thông báo vận hành trên điều kiện bất thường, định
nghĩa ở `alarms/alarms.yaml`, máy trạng thái theo sim time:
`active-unack` (đang active, chưa ack) → ack → `active-ack`; điều
kiện hết trước khi ack → `cleared-unack` vẫn phải ack; **shelve**
tạm ẩn có thời hạn (nút Shelve 15 phút), **suppressed** bị ức chế
theo cấu hình, **standing** là alarm active lâu, **flood** là quá
nhiều alarm trong cửa sổ ngắn, **chattering** là alarm lật nhanh —
màn alarm có thống kê riêng cho ba hiện tượng cuối. Ack không sửa
nguyên nhân; ack chỉ ghi nhận người vận hành đã thấy. Trình tự đúng
luôn là: thấy alarm → ack → xử lý nguyên nhân → reset/khởi động lại
theo logic → alarm về normal.

Crusher mẫu **chưa khai alarm nào** (`alarms validate` in "chưa có
alarms/alarms.yaml (0 alarm) — đạt"). Gợi ý alarm từ tag/C&E cho 11
mục: 4 alarm analog CT01/TT01 (high/low ở 90%/10% dải eng) và 7
alarm discrete `ALM_FAULT_<EQ>` lớp critical. Chương này commit
đúng một gợi ý `ALM_FAULT_BC01` vào **bản sao** crusher — hoặc chép
file mẫu `training-data/ch10/alarms-mau.yaml` (kit; mã nguồn:
`docs/tutorial/training-data/ch10/alarms-mau.yaml`) thành
`alarms/alarms.yaml` trong bản sao rồi mở lại dự án. Hai đường cho
cùng một alarm; đừng làm cả hai.

Điểm tinh tế của bài thực hành: pull-cord là **permissive trip** —
mặt nạ interlock rớt, seal nhả, máy dừng, nhưng `FAULT_BC01`
**không chốt** vì FB_Motor chỉ chốt fault khi mất overload-ok lúc
đang chạy hoặc mất feedback quá 3 s. Vì vậy pull-cord không bật
alarm FAULT; overload mới là sự cố chốt fault + alarm. Phân biệt
trip thường với fault chốt là kỹ năng vận hành thật, không phải chi
tiết tutorial.

## Làm theo từng bước

Chuẩn bị: khôi phục snapshot mốc sạch chương 8, Watch còn các tag
đã thêm (hoặc thêm lại), khởi động chuỗi FN01 → OP01 → BC03 → BC02
→ BC01 bằng Bước tới bước 35, rồi Bước thêm 20 lần cho BC01 ổn định
(bước 55, sim 00:05.500). Kiểm `BC01_RUN_CMD` TRUE, `BC01_RUN_FB`
TRUE, `BC01_PC` TRUE, `BC01_OVL_OK` TRUE, `FAULT_BC01` FALSE. Thêm
`BC01_PC`, `BC01_OVL_OK`, `RESET_BC01` vào Watch nếu chưa có.

1. Khai alarm cho BC01: menu **Điều khiển & mô phỏng → HMI → Danh
   sách alarm** (route `/p/crusher-sequence/hmi/alarms`). Đọc đầu
   màn: đếm theo trạng thái đều 0, **Chưa có alarm nào — khai
   alarms/alarms.yaml hoặc xem gợi ý preview qua API/CLI**. Kéo
   xuống khối **Gợi ý alarm từ tag/C&E (tick mới commit)**, bấm
   **Xem gợi ý**, tick đúng `ALM_FAULT_BC01` (discrete,
   source FAULT_BC01, class critical) rồi commit theo nút trên màn.
   Gợi ý chỉ là preview — tick mới ghi file; 10 gợi ý còn lại không
   tick thì không vào dự án. Kiểm lại đầu màn: alarm
   `ALM_FAULT_BC01` xuất hiện ở trạng thái normal, đếm vẫn 0
   active. Bài phụ CLI: `pnpm vcs alarms suggest
   vcs-workspace/crusher-sequence` in 11 gợi ý không ghi file;
   `pnpm vcs alarms validate …` sau khi commit in
   `alarms/alarms.yaml đạt: 1 alarm, 2 lớp`.

2. Mở tab **Lỗi** của run console (route
   `/p/crusher-sequence/run/faults`), màn **Lỗi & nguồn tín hiệu**.
   Đọc: dòng trạng thái sim/IDLE/lịch đang sống, cảnh báo
   `RUN-W001: source series CSV chưa được engine hỗ trợ (chỉ
   manual/const/ramp/sine/link)`, danh sách **Thiết bị** 13
   equipment, **Thời điểm** (Ngay bây giờ / Sau (ms mô phỏng) / Tại
   mốc sim (ms)), **Thời lượng tự gỡ**, khối **Lỗi thiết bị** +
   nút **Tiêm lỗi**, **Preset** + **Áp preset**, **Role** + **Loại
   lỗi tín hiệu** + **Tham số** + nút tiêm lỗi tín hiệu, khối
   **Nguồn tín hiệu** và **Trạng thái nhanh**, cuối là **Lỗi đã
   lịch / đang hoạt động** + **Gỡ tất cả**.

   ![Màn Lỗi và nguồn tín hiệu: danh sách thiết bị, thời điểm tiêm, lỗi thiết bị preset role loại lỗi tín hiệu nguồn tín hiệu và lỗi đang hoạt động](assets/ch10/run-faults.png)

   *Hình 10.1 — (2) Màn tiêm lỗi: chọn thiết bị, thời điểm, lỗi
   thiết bị hoặc lỗi tín hiệu theo role. Lịch lỗi là trạng thái
   phiên, reset sẽ xóa.*

> **Cảnh báo an toàn/bằng chứng:** tiêm lỗi trong mô phỏng nội bộ
> chỉ chạm plant model. Cùng thao tác khi adapter PLC thật đang nối
> có thể ép tín hiệu vào chương trình thật — chỉ làm trên rig được
> phép, có giám sát, và gỡ hết lỗi sau buổi test (kiểm **Lỗi đã
> lịch / đang hoạt động** trống). Alarm ack/shelve không bao giờ
> thay cho xử lý nguyên nhân.

3. **Sự cố 1 — pull-cord BC01:** ở màn Lỗi chọn thiết bị **BC01
   (conveyor_simple)**, **Thời điểm** = Ngay bây giờ, **Role** =
   `pullCord (DI → BC01_PC)`, **Loại lỗi tín hiệu** = `stuck`,
   **Tham số: value** = `false`, bấm nút tiêm lỗi tín hiệu. Lỗi
   vào lịch đang hoạt động. Sang Watch bấm **Bước** 1 lần: bước 56,
   sim 00:05.600 — `BC01_PC` FALSE, `BC01_RUN_CMD` **FALSE ngay**,
   `BC01_RUN_FB` còn TRUE (băng đang ramp xuống), `FAULT_BC01`
   FALSE. Bước tiếp từng bước: `BC01_RUN_FB` rớt FALSE tại **bước
   65** (sim 00:06.500), tức 9 bước sau khi RUN_CMD rớt. Alarm vẫn
   normal, đếm active 0 — đúng bản chất permissive trip không chốt
   fault.

4. Phục hồi pull-cord đúng trình tự: màn Lỗi bấm **Gỡ tất cả** (hoặc
   gỡ đúng lỗi đang hoạt động), Watch ghi `START_BC01` = FALSE,
   Bước 2 lần: `BC01_PC` trở lại TRUE, `BC01_RUN_CMD` vẫn FALSE —
   gỡ lỗi không tự khởi động lại máy. Ghi `START_BC01` = TRUE tạo
   cạnh lên mới, Bước tới khi `BC01_RUN_FB` TRUE: 7 bước như mọi
   lần khởi động. Bước thêm 20 lần cho ổn định. Bài học: nguyên
   nhân hết + lệnh start mới + permissive đủ mới chạy lại; thiếu
   một trong ba là máy đứng yên đúng thiết kế.

5. **Sự cố 2 — overload BC01:** màn Lỗi, thiết bị BC01, Role =
   `overloadOk (DI → BC01_OVL_OK)`, loại `stuck`, value `false`,
   tiêm ngay. Watch Bước 1 lần: `BC01_OVL_OK` FALSE,
   `BC01_RUN_CMD` FALSE, `BC01_RUN_FB` còn TRUE, và
   **`FAULT_BC01` TRUE** — fault chốt ngay bước đầu vì seal đang
   hút mà overload-ok mất. Alarm `ALM_FAULT_BC01` chuyển
   **active-unack** cùng bước đó. Bước thêm 3 lần: RUN_FB vẫn TRUE
   trong lúc ramp xuống, FAULT giữ TRUE, alarm giữ active-unack.

6. Ack đúng chỗ: mở **Danh sách alarm**. Đầu màn phải ghi **Đếm
   theo trạng thái: active-unack 1 · active-ack 0 · cleared-unack 0
   · shelved 0 · suppressed 0** kèm sim ms hiện tại; dòng alarm ghi
   `▲ active-unack`, `ALM_FAULT_BC01 [critical/P1] FAULT_BC01 lỗi ·
   BC01`, giá trị `true`, cột **Active từ (sim ms)** là mốc fault
   chốt, nút **Ack** cuối dòng. Tick ô chọn đầu dòng (màn ghi **Đã
   chọn: 1**) rồi bấm **Ack đã chọn** — hoặc bấm **Ack** ngay trên
   dòng. Đếm chuyển **active-unack 0 · active-ack 1**: alarm vẫn
   active vì nguyên nhân chưa hết, chỉ trạng thái ghi nhận đổi.
   Các nút **Shelve 15 phút đã chọn**/**Unshelve đã chọn** để tạm
   ẩn alarm đã biết trong lúc sửa chữa — chương này không shelve
   alarm đang thực hành; shelve alarm chưa hiểu nguyên nhân là giấu
   sự cố.

   ![Danh sách alarm với ALM_FAULT_BC01 active-unack critical P1, đếm active-unack 1, nút Ack trên dòng và Ack đã chọn Shelve Unshelve phía trên](assets/ch10/hmi-alarms-active.png)

   *Hình 10.2 — (6) Alarm overload đang active-unack trước khi
   ack: đếm active-unack 1, Active từ ghi sim ms fault chốt. Ack
   đổi ghi nhận, không đổi nguyên nhân.*

7. Xử lý nguyên nhân + reset đúng trình tự: màn Lỗi **Gỡ tất cả**,
   Watch ghi `START_BC01` = FALSE, ghi `RESET_BC01` = TRUE, Bước 3
   lần, ghi `RESET_BC01` = FALSE, Bước 2 lần. Kiểm `BC01_OVL_OK`
   TRUE, `FAULT_BC01` **FALSE** (reset chỉ xóa fault khi overload-ok
   đã trở lại — chương 6), `BC01_RUN_CMD` FALSE, alarm về normal,
   đếm mọi trạng thái 0. Ghi `START_BC01` = TRUE, Bước tới
   `BC01_RUN_FB` TRUE. Nếu RUN_FB chưa từng rớt FALSE trong lúc
   ramp xuống thì nó vẫn TRUE — chờ băng dừng hẳn trước khi reset
   nếu bạn muốn đo lại 7 bước khởi động sạch.

8. Đọc lịch sử và thống kê: ở Danh sách alarm, khối **Lịch sử
   alarm** lọc theo **Loại sự kiện**
   (activated/cleared/acknowledged/returned/shelved/unshelved/
   suppressed/unsuppressed), **Tải lịch sử**, **Xuất CSV/JSON**;
   khối **Thống kê chattering/standing/flood** bấm **Tải thống kê**
   để xem alarm nào lật nhanh, đứng lâu, hoặc dồn dập — một alarm
   thực hành sẽ cho số nhỏ, giá trị nằm ở biết chỗ đọc khi nhà máy
   thật flood. Khối **Cấu hình alarm (sửa trực tiếp, etag atomic)**
   + **Tải cấu hình** là nơi sửa `alarms.yaml` qua giao diện có
   kiểm etag chống ghi đè; sửa cấu hình alarm là thay đổi dữ liệu
   dự án, phải qua review như mọi thay đổi logic bảo vệ. Banner
   alarm trên shell/HMI runtime hiện khi có alarm active-unack —
   chương 11 gặp lại ở HMI; ký hiệu `@ALM` trong biểu thức/watch
   tham chiếu trạng thái alarm theo id khi cần liên động hiển thị.

9. **Operator log:** HMI → **Operator log** (route
   `/p/crusher-sequence/hmi/operator-log`). Màn ghi: hành động vận
   hành append-only, ai ghi tag nào lúc nào (sim + wall), trainee
   chỉ ghi không đọc. Lọc theo **Actor**, **Vai**
   (engineer/witness/instructor/trainee), **Loại**
   (tag.write/tag.momentary.press/release/tag.pulse/…), **Tag**;
   **Tổng số hàng** và xuất CSV/JSON. Các lần ghi START/STOP/RESET
   của bạn qua Watch/HMI là đầu vào vận hành phải truy vết được ở
   đây hoặc journal chương 8/9 — buổi FAT hỏi "ai ra lệnh lúc nào"
   thì trả lời bằng log này, không bằng trí nhớ. Khối xóa tường
   minh (engineer, có audit) chỉ dùng theo quy trình quản trị dữ
   liệu, không xóa log để làm sạch buổi test.

10. Kết thúc sạch: màn Lỗi kiểm **Lỗi đã lịch / đang hoạt động**
    trống, alarm đếm 0, khôi phục snapshot mốc sạch chương 8.
    Alarm đã commit ở bước 1 nằm trong bản sao crusher của bạn
    (`alarms/alarms.yaml`) — từ nay refs đếm 233 entity thay vì 232
    (chương 5 hình 5.3); muốn về mẫu nguyên bản thì khôi phục bản
    sao sạch hoặc xóa file alarm trong bản sao và mở lại dự án.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Alarm ban đầu | Chưa có alarm; gợi ý 11 mục; commit 1 → validate `1 alarm, 2 lớp` |
| Pull-cord +1 bước | BC01_PC FALSE, RUN_CMD FALSE ngay, RUN_FB còn TRUE, FAULT FALSE |
| Pull-cord +9 bước | RUN_FB FALSE tại bước 65 (từ mốc ổn định bước 55), alarm vẫn normal |
| Phục hồi pull-cord | Gỡ lỗi + START FALSE→TRUE mới chạy lại, RUN_FB sau 7 bước |
| Overload +1 bước | OVL FALSE, RUN_CMD FALSE, **FAULT TRUE**, alarm **active-unack 1** |
| Ack | Đếm chuyển active-unack 0 · **active-ack 1**, alarm vẫn active |
| Gỡ + reset | FAULT FALSE, alarm normal đếm 0, khởi động lại được bằng cạnh START mới |
| Operator log | Lọc actor/vai/loại/tag, tổng số hàng, xuất CSV/JSON, append-only |

## Checkpoint

- [ ] Bạn tiêm được pull-cord và overload bằng role/stuck/value,
  đọc đúng RUN_CMD/RUN_FB/FAULT từng bước.
- [ ] Bạn giải thích vì sao pull-cord không bật alarm FAULT còn
  overload thì có, bằng luật FB_Motor.
- [ ] Ack chuyển active-unack → active-ack mà alarm vẫn active;
  bạn nêu đúng trình tự gỡ nguyên nhân → reset → start mới.
- [ ] Cuối buổi: không lỗi đang hoạt động, alarm đếm 0, snapshot
  mốc sạch khôi phục được.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Tiêm lỗi xong Bước mà tín hiệu không đổi | Chọn sai thiết bị/role, thời điểm đặt ở mốc sim tương lai, hoặc lỗi đã tự gỡ hết thời lượng | Kiểm danh sách Lỗi đang hoạt động: đúng BC01, role pullCord/overloadOk, trạng thái active; đặt Thời điểm Ngay bây giờ, thời lượng trống |
| Pull-cord mà FAULT_BC01 TRUE | Bạn tiêm nhầm role overloadOk, hoặc máy mất feedback quá 3 s vì nguyên nhân khác | Đọc role của lỗi đang hoạt động; FAULT chốt phải có nguyên nhân theo FB_Motor, tìm bằng Sự kiện chương 9 |
| Alarm không active khi FAULT TRUE | Chưa commit gợi ý alarm, commit nhầm alarm khác, hoặc dự án chưa mở lại sau khi chép alarms-mau.yaml | Kiểm Danh sách alarm có ALM_FAULT_BC01 normal trước khi tiêm; `alarms validate` phải in 1 alarm |
| Ack xong alarm biến mất khỏi danh sách | Lọc Trạng thái đang để active-unack nên dòng active-ack bị lọc ra | Đặt lọc Trạng thái Tất cả; ack không xóa alarm, chỉ đổi trạng thái ghi nhận |
| Reset không xóa FAULT | Overload-ok chưa trở lại (lỗi chưa gỡ) hoặc RESET chưa có bước sim áp dụng | Gỡ hết lỗi trước, kiểm BC01_OVL_OK TRUE, ghi RESET TRUE rồi Bước vài lần mới ghi FALSE |
| Shelve rồi không thấy alarm nữa | Alarm đang shelve 15 phút sim | Lọc trạng thái shelved, Unshelve khi đã xử lý; shelve không phải ack và không sửa nguyên nhân |

## Vì sao bước này tồn tại

Logic bảo vệ chỉ có giá trị khi đã thấy nó tác động đúng: pull-cord
dừng băng ngay, overload chốt fault và gọi người vận hành, ack ghi
nhận mà không che nguyên nhân, reset chỉ hiệu lực khi nguyên nhân
đã hết. Tiêm lỗi có lịch + bước tất định biến các khẳng định đó
thành số đo lặp lại được, và operator log/journal giữ chuỗi ai làm
gì lúc nào cho buổi điều tra sự cố. Đây là phần virtual
commissioning trả lời câu hỏi FAT khó nhất: "khi hỏng thì hệ thống
làm gì, và bạn chứng minh bằng gì?"

## Bài tập

1. Tiêm `BC01` role `zeroSpeed` stuck `true` khi BC01 đang chạy ổn
   định, Bước từng bước và ghi khi nào BC01 dừng, FAULT có chốt
   không. Gỡ lỗi, phục hồi đúng trình tự.
2. Commit thêm gợi ý `ALM_CT01_H` vào bản sao, dùng màn Lỗi đặt
   nguồn manual cho CT01 vượt ngưỡng 180 eng (raw tương ứng
   180/200×27648 ≈ 24883) và quan sát alarm; trả nguồn về mặc định
   sau bài tập.

**Đáp án/kết quả kỳ vọng:** (1) Zero-speed TRUE bền vững làm TON
10 s trong FB_Delay hết hạn, mặt nạ BC01 rớt và băng dừng sau
khoảng 100 bước sim kể từ khi ZS bị ép TRUE; FAULT_BC01 không chốt
chỉ vì zero-speed (permissive trip như pull-cord) trừ khi mất
feedback kéo dài theo luật FB_Motor — số bước chính xác bạn đo được
là đáp án, kèm sim ms bắt đầu/kết thúc. (2) ALM_CT01_H active khi
eng(CT01) vượt 180 với deadband 4 của gợi ý; ack, trả nguồn manual
về giá trị thường, alarm cleared sau khi qua deadband. Nguồn manual
còn sót là lỗi phiên phải gỡ như lỗi tiêm — kiểm màn Lỗi trống
trước khi kết thúc.
