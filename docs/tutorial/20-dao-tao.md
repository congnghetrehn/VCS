# Chương 20 — Đào tạo instructor/trainee: kịch bản, chấm điểm và debrief

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 50 phút · Tiên quyết: chương 2 (serve
> workspace bản sao), chương 10 (alarm/ack), chương 11 (HMI/
> faceplate), chương 19 nếu muốn định hướng thiết bị bằng twin ·
> Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng CLI + giao diện thật trên bản sao motor-interlock
> với fixture đào tạo chương 20. Ảnh chụp: theme Sáng, tiếng
> Việt, khung 1440×900, Chromium headless, chụp 2026-12-25; chú
> thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn chép fixture đào tạo synthetic vào **bản sao** motor-interlock,
kiểm bằng `vcs training validate`, chấm một bộ sự kiện mẫu bằng
`vcs training score` ra **PASS 100/100**, rồi tạo phiên **practice**
trên giao diện, mở trạm giảng viên (instructor station), kết thúc +
chấm một phiên không có thao tác nào ra **fail 20/100**, sinh debrief
HTML và kiểm chứng hash khớp. Bạn phân biệt được bốn loại rule chấm
điểm, vì sao vi phạm critical là fail bất kể điểm, và vì sao phiên
practice trong chương này **không** phải bằng chứng FAT, không phải
chứng chỉ, không phải huấn luyện chính thức (official).

## Khái niệm trong 5 phút

Đào tạo nằm sau chặng kiểm chứng trong workflow: cùng một mô phỏng
đã kiểm chứng được dùng để luyện người vận hành, nhưng kết quả đào
tạo không quay ngược thành bằng chứng nghiệm thu thiết bị. Ba vai
liên quan: **instructor** (giảng viên) điều khiển timeline/tiêm lỗi/
freeze/checkpoint và nhận xét; **trainee** (học viên) chỉ thao tác
HMI/Alarm thô trong shell khóa kiosk và không bao giờ thấy đáp án
`expect`/`forbid`/`critical`; **engineer** duyệt mô hình, quản trị
kịch bản, xóa phiên khi cần. Witness xem phiên/điểm, không ghi.

Ba file định nghĩa trong thư mục `training/` của dự án:

| File | Vai trò |
|---|---|
| `training/actions.yaml` | Action map: mỗi action tên `verb(arg)` ánh xạ thao tác thật — ghi tag (`tag` + `equals`), ack alarm (`ackAlarm`), hoặc lệnh faceplate (`equipment` + `command`). Chấm theo tên action, không theo tên tag |
| `training/scenarios/*.yaml` | Kịch bản strict: tiêu đề vi/en, `passScore`, mục tiêu, timeline (mốc `at` hoặc `when`+`after`; hành động inject/source/message/end), scoring với weight từng rule. Khóa lạ/sai chính tả là lỗi `TRN-E001`, action chưa khai là `TRN-E002` |
| `training/model.yaml` | Cổng phê duyệt mô hình: `modelApproved: true` kèm `approvedBy`/`approvedAt` do engineer duyệt mới tạo được phiên official; thiếu là `TRN-E005` |

Bốn loại rule chấm theo **sim time** tất định (thời gian mô phỏng,
không phải giờ tường):

- **response** — làm đúng action trong hạn `within` sau trigger
  (mốc giờ, alarm active, hoặc action khác). Trễ là `response-late`,
  không làm là `no-response`.
- **sequence** — làm đủ các action đúng thứ tự, tối thiểu 2 bước;
  sai thứ tự/thiếu bước là fail rule đó.
- **avoid** — tránh một action/alarm, có thể kèm điều kiện
  `whileTag`. Rule avoid đạt khi *không* vi phạm — kể cả khi học
  viên không làm gì cả, như bạn sẽ thấy ở bước 8.
- **critical** — cờ gắn trên rule (thường là avoid): vi phạm là
  verdict **fail bất kể tổng điểm**, ví dụ 80/100 vẫn fail.

**Giới hạn bằng chứng, nói ngay từ đầu:**

- Fixture chương này khai `modelApproved: false` có chủ đích: phiên
  tạo ra là **practice**, banner cảnh báo hiện rõ, ô official bị
  khóa. Duyệt model sau không nâng cấp phiên cũ — nhãn
  practice/official đóng dấu lúc tạo phiên.
- Kể cả official cũng chỉ là cờ `modelApproved` + audit: **không
  phải chứng chỉ/chữ ký pháp lý, không phải bằng chứng FAT**. Mô
  hình chưa hiệu chỉnh trên dữ liệu hiện trường thật thì điểm cao
  chỉ chứng minh học viên xử lý đúng *kịch bản mô phỏng này*.
- Timeline **chưa tự tiêm đúng mốc due** khi không ai bấm: mốc due
  được tính và hiện trạng thái pending/due, giảng viên bấm **Kích
  hoạt**/**Hoãn 60s**/**Bỏ qua** thủ công. Đừng thiết kế buổi học
  giả định lỗi tự xuất hiện đúng giây.
- Gương HMI học viên là trạng thái API + màn/thao tác gần nhất,
  không phải stream hình ảnh màn hình. Nhiều học viên chung một sim
  thì alarm nối vào mọi phiên đang chạy — lớp đông cần tổ chức
  phiên/sim riêng, chương này không hứa đa lớp.
- PLCSIM realtime, kịch bản khách thật, tablet/rig thật trong đào
  tạo **CHƯA CHẠY** ở nền này; chấm điểm tất định dựa SoftPlc/
  lockstep sim time.

Route chính của chương là `/p/:p/training` (thay `:p` bằng id dự án
đang mở). Hai route `/train/instructor/:session` và
`/train/trainee/:session` là placeholder cũ — panel thật của cả
giảng viên lẫn học viên nằm trong `/p/:p/training`, đừng dạy học
viên bookmark hai route placeholder đó. Pack built-in
`core-training@1.0.0` có 3 kịch bản mẫu tổng quát (motor trip, quạt
trip, alarm analog cao) + action map để sao chép và đổi mã thiết
bị/alarm theo dự án; chương này dùng fixture riêng khớp sẵn
motor-interlock để số liệu kiểm được ngay.

## Làm theo từng bước

Chuẩn bị: workspace bản sao của chương 2 đang serve, vai engineer
localhost. Fixture nằm trong thư mục training-data của bộ kit, mục ch20
(học bằng mã nguồn: cùng thư mục đó dưới `docs/tutorial/`). Mọi file chép
vào **bản sao** motor-interlock trong workspace của bạn, không chép
vào `examples/motor-interlock` gốc.

1. Chép ba phần fixture vào bản sao: `training-data/ch20/actions.yaml`
   thành `training/actions.yaml`, `training-data/ch20/model.yaml`
   thành `training/model.yaml`, và
   `training-data/ch20/scenarios/tutorial-motor-overload.yaml` vào
   `training/scenarios/`. Mở từng file đọc trước khi chạy: action
   map có đúng **3 action** — `start(M01)` nối ghi `START_PB = true`,
   `stop(M01)` nối ghi `STOP_OK = false`, `reset(M01)` nối ghi
   `RESET_PB = true`. Kịch bản `tutorial-motor-overload` có
   `passScore: 70`, timeline mốc 10s tiêm overload M01 + tin nhắn,
   mốc 120s kết thúc, và 3 rule: `reset-in-time` response 40 điểm
   (reset trong 60s sau mốc 10s), `reset-then-start` sequence 40
   điểm (reset rồi mới start, trong 90s), `no-start-while-overload`
   avoid **critical** 20 điểm (không start khi `OVL_OK = false`).
   `model.yaml` ghi `modelApproved: false` — giữ nguyên, đó là
   trạng thái đúng của bài học.

2. Kiểm định nghĩa bằng CLI ở thư mục gốc mã nguồn (đường kit: bỏ
   tiền tố `pnpm`, chạy `vcs` của kit; đường dẫn dự án trỏ bản sao
   của bạn):

   ```sh
   pnpm vcs training validate vcs-workspace/motor-interlock
   ```

   Dòng kết quả phải ghi: `training đạt: 1 kịch bản
   (tutorial-motor-overload), 3 action, modelApproved=false (chưa
   duyệt — chỉ practice, không chấm official)`, exit code 0. Đây là
   `vcs training validate`: kiểm scenarios + actions + model strict
   cùng lúc. Nếu bạn sửa thử một khóa thành sai chính tả, lệnh phải
   báo `TRN-E001` và exit 2 — sửa lại đúng rồi mới đi tiếp, đừng
   nới validator.

3. Chấm bộ sự kiện mẫu bằng CLI để thấy một bài đạt trọn vẹn trước
   khi vào giao diện:

   ```sh
   pnpm vcs training score vcs-workspace/motor-interlock/training/scenarios/tutorial-motor-overload.yaml training-data/ch20/events-mau.json --actions vcs-workspace/motor-interlock/training/actions.yaml
   ```

   (Học bằng mã nguồn: file sự kiện ở
   `docs/tutorial/training-data/ch20/events-mau.json`.) Sự kiện mẫu:
   reset ở simMs 20000, `OVL_OK = true` ở 25000 (đã gỡ quá tải),
   start ở 30000. Kết quả phải là `tutorial-motor-overload: PASS
   100/100 (100%, pass ≥70%)` với ba dòng rule đều `passed` —
   response 40/40, sequence 40/40, avoid critical 20/20 — exit
   code 0. Đây là `vcs training score`: chấm tất định kịch bản với
   sự kiện JSON theo sim time, không cần server chạy. Cùng bộ sự
   kiện chạy lại cho cùng điểm; sự kiện trùng `eventId` bị khử
   trùng nên replay không nhân đôi.

4. Mở lại dự án motor-interlock trên giao diện (màn **Dự án** →
   **Mở** thẻ Motor Interlock nếu server đang mở dự án khác), rồi
   bấm **Huấn luyện** ở menu trái nhóm **Huấn luyện** (route
   `/p/motor-interlock/training`). Đọc tiêu đề **Huấn luyện —
   training engine**, dòng mô tả chấm điểm sim time, và banner cảnh
   báo: "Chưa được phê duyệt cho huấn luyện: modelApproved=false —
   phiên practice không phải bằng chứng chính thức, không tạo được
   phiên official." Mục **Kịch bản** hiện đúng một thẻ **Motor M01
   quá tải — reset đúng trình tự**, dòng
   `tutorial-motor-overload · basic · điểm đạt ≥ 70%` và ba rule kèm
   weight/critical. Thẻ này hiện cả rule chấm cho vai engineer/
   instructor xem; học viên trong phiên không thấy đáp án này.

   ![Màn Huấn luyện của motor-interlock: banner cảnh báo modelApproved=false phiên practice không chính thức, thẻ kịch bản Motor M01 quá tải với ba rule reset-in-time 40, reset-then-start 40, no-start-while-overload 20 critical](assets/ch20/training.png)

   *Hình 20.1 — (4) Banner modelApproved=false và thẻ kịch bản
   tutorial-motor-overload, điểm đạt ≥70%, ba rule 40/40/20 kèm
   critical ở rule avoid.*

5. Ở mục **Tạo phiên**: **Kịch bản** chọn sẵn kịch bản trên, ô
   **Học viên (trainee)** điền `hoc-vien-01`, ô **Chính thức
   (official)** đang bị khóa kèm dòng giải thích engineer phải duyệt
   `training/model.yaml` mới mở — đừng tìm cách lách khóa này.
   Bấm **Tạo phiên**. Banner thông tin báo đã tạo phiên kèm nhãn
   **Luyện tập (practice, không chính thức)**; bảng **Phiên huấn
   luyện** có một hàng `hoc-vien-01 · tutorial-motor-overload ·
   running · Luyện tập (practice, không chính thức)` với nút
   **Mở**. Chi tiết phiên hiện **Điểm: 0/100 (0%) · fail · 0 sự
   kiện** và ba rule đều `pending` — điểm trực tiếp này cập nhật từ
   sự kiện hệ thống tự nối (operator log/journal/alarm history),
   học viên không ghi sự kiện chuẩn hóa trực tiếp được (`TRN-E007`)
   và không thấy đáp án.

6. Đọc **Trạm giảng viên (instructor station)** trong chi tiết
   phiên. Mục **Timeline kịch bản** liệt kê `[0] inject M01/overload
   · pending · mốc sim ms 10000` và `[1] end · pending · mốc sim ms
   120000`, mỗi mốc có nút **Kích hoạt**, **Hoãn 60s**, **Bỏ qua**.
   Nhắc lại giới hạn: tới mốc due mà không ai bấm thì lỗi **không**
   tự tiêm. Các điều khiển còn lại: **Tiêm lỗi vào sim** theo
   **Thiết bị**/**Lỗi (fault)** và **Xóa lỗi** theo **Mã lỗi đang
   tiêm (faultId)**; **Đặt nguồn (source.set)** theo **Tag nguồn**/
   **Giá trị (JSON)**; **Đóng băng sim (freeze)**/**Chạy tiếp
   (unfreeze)** — sim đóng băng hiện chữ rõ, unfreeze khi chưa
   freeze bị từ chối; **Tin nhắn cho học viên** + **Gửi tin nhắn**;
   **Nhãn checkpoint** + **Tạo checkpoint** (snapshot sim + kịch
   bản + sự kiện có hash, append-only; khôi phục tạo phiên nhánh
   mới, không sửa lịch sử); **Gương HMI học viên (chỉ xem)** + **Tải
   gương**. Mọi lệnh giảng viên qua journal + audit và khử trùng
   theo commandId; lệnh không chạy được trên sim báo `TRN-E008`,
   không ghi lệnh ma.

   ![Chi tiết phiên huấn luyện cuộn tới trạm giảng viên: timeline hai mốc inject overload 10000 ms và end 120000 ms với nút Kích hoạt Hoãn 60s Bỏ qua, tiêm lỗi, đặt nguồn, freeze, tin nhắn, checkpoint, gương HMI học viên](assets/ch20/training-instructor.png)

   *Hình 20.2 — (6) Trạm giảng viên: timeline pending chờ giảng
   viên kích hoạt thủ công, tiêm lỗi/xóa lỗi, source.set, freeze,
   tin nhắn, checkpoint, gương HMI chỉ xem.*

7. Hình dung phía học viên trước khi kết thúc phiên: trainee đăng
   nhập bằng token vai trainee (chương 21) sẽ bị shell khóa ở
   Huấn luyện/HMI/Alarm/Help của dự án này, thao tác trên HMI/Alarm
   như vận hành thật (ack được trong phiên của mình), hệ thống tự
   ghi sự kiện và chấm; phiên kết thúc hoặc bị hủy là mở khóa.
   Chương này không tạo token trainee — bạn đang ở vai engineer
   localhost nên thấy cả đáp án và trạm giảng viên; đừng dùng màn
   engineer này để kết luận học viên thấy gì. Debrief của học viên
   cũng là bản rút gọn không critical/đáp án nhưng vẫn có nhận xét;
   bản đầy đủ chỉ engineer/instructor/witness.

8. Bấm **Kết thúc + chấm** mà không thao tác HMI nào. Banner báo
   **Đã chấm: fail 20%**; chi tiết phiên ghi **Điểm: 20/100 (20%) ·
   fail · 0 sự kiện** với `reset-in-time [response] failed 0/40
   (no-response)`, `reset-then-start [sequence] failed 0/40
   (sequence-incomplete)`, `no-start-while-overload [avoid,
   critical] passed 20/20 (ok)`. Đọc kỹ bài học: 20 điểm này chỉ vì
   học viên *không vi phạm* điều cấm — avoid đạt không có nghĩa đã
   xử lý sự cố. Kết quả đã đóng dấu append-only; bấm **Replay kiểm
   hash** để chấm lại từ sự kiện đã lưu và so hash mà không ghi kết
   quả mới. **Hủy phiên** là đường bỏ phiên đang chạy, khác kết
   thúc + chấm.

9. Ở mục **Debrief (báo cáo sau bài)**: trước khi sinh, dòng chữ ghi
   "Chưa có debrief — kết thúc phiên rồi sinh debrief từ kết quả
   đóng dấu." Thêm **Nhận xét giảng viên (append-only)** bằng ô
   nhận xét + nút **Thêm nhận xét** (nhận xét không sửa/xóa được),
   rồi bấm **Sinh debrief HTML**. Sau khi sinh, mục debrief hiện id
   + hash rút gọn và thêm nút **Xóa debrief** (chỉ engineer, kèm lý
   do bắt buộc + audit; xóa thiếu lý do hoặc lệch hash là
   `TRN-E009`). Bấm **Kiểm chứng debrief**: kết quả phải ghi
   **Khớp hash — bằng chứng nguyên vẹn.** **Xem debrief**/**Tải
   HTML** cho bản HTML tự chứa để lưu hồ sơ buổi học. Nếu có nhận
   xét mới sau khi sinh, hệ thống cảnh báo debrief cũ — sinh lại để
   cập nhật bản lưu. Hash khớp chứng minh debrief không bị sửa
   ngoài hệ thống; nó không biến phiên practice thành chứng chỉ hay
   bằng chứng FAT.

## Kết quả phải thấy

- CLI: `vcs training validate` in `1 kịch bản
  (tutorial-motor-overload), 3 action, modelApproved=false`, exit 0;
  `vcs training score` với sự kiện mẫu in **PASS 100/100**, ba rule
  passed 40/40 + 40/40 + 20/20, exit 0.
- Giao diện: banner modelApproved=false, một thẻ kịch bản điểm đạt
  ≥70%, ô official bị khóa kèm lý do; phiên tạo ra nhãn **Luyện tập
  (practice, không chính thức)**, trạng thái `running`, điểm trực
  tiếp 0/100 với 0 sự kiện.
- Timeline hai mốc pending 10000/120000 ms chờ giảng viên kích hoạt
  thủ công — không tự tiêm khi tới due.
- Kết thúc không thao tác: **fail 20/100**, response
  `no-response`, sequence `sequence-incomplete`, avoid critical
  passed 20/20. Debrief sinh được và **Kiểm chứng debrief** báo
  khớp hash.

## Checkpoint

- [ ] `training validate` đạt với đúng 1 kịch bản/3 action/
  modelApproved=false và bạn giải thích được vì sao official bị
  khóa mà không lách.
- [ ] `training score` sự kiện mẫu PASS 100/100; bạn tính tay được
  vì sao reset 20s + start 30s đạt cả response lẫn sequence.
- [ ] Phiên practice kết thúc không thao tác cho fail 20/100 và bạn
  giải thích được 20 điểm avoid không phải "làm đúng một phần việc
  xử lý sự cố".
- [ ] Bạn nêu được giới hạn: timeline không tự tiêm, gương không
  phải stream màn hình, debrief khớp hash không phải chứng chỉ/
  bằng chứng FAT, official cần modelApproved do engineer duyệt.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Mục Kịch bản trống, dòng "Chưa có kịch bản dùng được trong training/scenarios/*.yaml" | Chưa chép fixture vào bản sao, chép sai thư mục, hoặc server đang mở dự án khác | Kiểm `training/scenarios/`, `training/actions.yaml`, `training/model.yaml` trong bản sao motor-interlock; mở đúng dự án ở màn **Dự án**; chạy `vcs training validate` đọc diagnostic |
| `TRN-E001` khi validate | YAML sai schema strict: khóa lạ, sai chính tả, response thiếu `within`, sequence dưới 2 bước | Sửa đúng file/trường diagnostic nêu; không nới validator |
| `TRN-E002` nêu tên action | Kịch bản tham chiếu action chưa khai trong `actions.yaml`, hoặc trùng id kịch bản/rule/tên action | Khai action trong action map hoặc sửa tên cho khớp; đổi id trùng |
| Không tạo được phiên official, `TRN-E005` | `modelApproved=false`, hoặc duyệt model thiếu `approvedBy`/`approvedAt` | Tạo practice như chương này; official chỉ sau khi engineer duyệt mô hình thật trong `training/model.yaml` |
| Tới mốc 10s mà motor không quá tải | Timeline không tự tiêm khi due; giảng viên chưa bấm **Kích hoạt** | Bấm **Kích hoạt** ở mốc inject trong trạm giảng viên, hoặc **Hoãn 60s**/**Bỏ qua** có chủ đích; ghi vào nhận xét nếu lệch kế hoạch buổi học |
| Học viên thao tác mà điểm không đổi | Thao tác không khớp action map (sai tag/giá trị/faceplate command), hoặc học viên đang ở phiên/dự án khác | Đối chiếu `actions.yaml` với thao tác thật; kiểm phiên đang `running` và đúng học viên; sự kiện sai dạng bị `TRN-E004` và cả lô không ghi mục nào |
| Điểm cao nhưng vẫn fail | Rule critical bị vi phạm — fail bất kể tổng điểm | Đọc dòng rule `violated` + mốc sim vi phạm trong chi tiết/debrief; đây là hành vi đúng thiết kế, không sửa điểm tay |
| Sinh debrief bị chặn hoặc kiểm chứng lệch hash, `TRN-E009` | Phiên chưa kết thúc, checkpoint/debrief lệch hash, xóa thiếu lý do | Kết thúc + chấm trước; kiểm chứng lại từ kết quả đóng dấu; xóa chỉ engineer kèm lý do. Lệch hash nghĩa là dữ liệu đã bị sửa ngoài hệ thống — dừng và điều tra, đừng sinh lại để che |

## Vì sao bước này tồn tại

Virtual commissioning kiểm chứng logic trước hiện trường; đào tạo
kiểm chứng *người* trên cùng mô hình đó trước khi họ chạm thiết bị
thật. Giá trị nằm ở tính tất định và truy vết: cùng kịch bản + cùng
sự kiện theo sim time cho cùng điểm, critical vi phạm không bị điểm
cao che lấp, debrief đóng dấu hash để buổi học xem lại được. Nhưng
chuỗi bằng chứng này chỉ mạnh bằng mô hình bên dưới: kịch bản
synthetic trên mô hình chưa duyệt (`modelApproved=false`) luyện được
trình tự thao tác, không chứng minh học viên xử lý được nhà máy thật
và tuyệt đối không thay FAT. Giữ nhãn practice/official và banner
cảnh báo tường minh là để không ai — kể cả người tổ chức lớp — nhầm
một buổi luyện tập thành chứng nhận.

## Bài tập

1. Tạo file sự kiện biến thể: `OVL_OK = false` ở simMs 10000, reset
   ở 20000, start ở 30000 (không có sự kiện gỡ quá tải). Chạy
   `vcs training score` với cùng kịch bản/actions và ghi điểm,
   verdict, exit code. Giải thích vì sao điểm số học và verdict
   khác nhau.
2. Tạo thêm một phiên practice thứ hai cho `hoc-vien-02`, ở trạm
   giảng viên bấm **Hoãn 60s** cho mốc inject rồi **Hủy phiên**.
   Nêu trạng thái timeline sau hoãn và khác biệt hủy phiên với kết
   thúc + chấm ở bước 8.
3. Một đồng nghiệp đề xuất đổi `modelApproved: true` trong fixture
   để "cấp chứng chỉ" cho lớp. Viết ba câu từ chối dựa trên giới
   hạn trong chương.

**Đáp án/kết quả kỳ vọng:** (1) `FAIL 80/100 (80%, pass ≥70%) —
critical vi phạm: no-start-while-overload`, response 40/40 và
sequence 40/40 passed, avoid critical `violated 0/20
(avoid-violated)`, exit code 2 — 80 điểm vượt ngưỡng 70 nhưng
critical vi phạm nên verdict fail bất kể điểm. (2) Mốc inject chuyển
trạng thái hoãn với mốc sim hiệu lực cộng 60s (10000 → 70000 ms);
hủy phiên đóng phiên không đóng dấu điểm như kết thúc + chấm, dùng
khi buổi học bỏ dở — không sinh debrief từ kết quả chấm như phiên
finished. (3) `modelApproved` là phê duyệt mô hình do engineer chịu
trách nhiệm kèm `approvedBy`/`approvedAt`, không phải công tắc cấp
chứng chỉ; fixture synthetic chưa hiệu chỉnh hiện trường nên official
cũng không chứng minh năng lực trên nhà máy thật; kết quả training
không phải bằng chứng FAT/chữ ký pháp lý. Đáp án gọn cũng có ở
[phụ lục F](phu-luc-f-dap-an.md).
