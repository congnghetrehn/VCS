# Chương 17 — Chạy phiên FAT: kết quả, punch, witness và ký lite

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 60 phút · Tiên quyết:
> chương 16 đạt checkpoint trên cùng bản sao (baseline
> `FAT-TRAINING-01` đã khóa, cây sạch), server còn chạy trên bản
> sao đó · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng giao diện/API/CLI thật trên bản sao. Ảnh chụp:
> theme Sáng, tiếng Việt, khung 1440×900, Chromium headless
> (swiftshader), chụp 2026-12-25; chú thích đánh số trong caption
> khớp số bước.

## Bạn sẽ làm được gì

Bạn chạy trọn một phiên FAT 6 bước trên baseline đã khóa: ghi kết
quả manual/measure/note, chạy bước auto từ run thật, cố ý tạo một
fail có punch rồi sửa và ghi lại pass, tạo deviation được duyệt
bởi người khác, để witness tự xác nhận, hoàn tất phiên, ký lite
đủ engineer + witness, và tạo phiên delta/retest cho bước cần
kiểm lại. Cuối chương phiên ở trạng thái `signed`, sẵn sàng đóng
gói ở chương 18.

## Khái niệm trong 5 phút

**Phiên (session)** là một lần thực hiện procedure. Lúc tạo
phiên, hệ thống chụp **snapshot bất biến** của procedure đã mở
rộng (bước `auto` chọn theo set/tags thành bước con từng test)
kèm hash: sửa procedure sau đó không đổi phiên đã tạo, muốn theo
bản mới thì tạo phiên mới. Vòng đời phiên đi một chiều
`draft → ready → running → completed → signed → closed`; chuyển
sai thứ tự là lỗi có mã, không nhảy trạng thái im lặng. `ready`
bắt buộc baseline **khóa** và cây định nghĩa sạch so baseline;
đang chạy mà cây lệch, phiên hiện **VÔ HIỆU — cây lệch baseline**
và chặn ghi kết quả tới khi sạch lại.

**Kết quả chỉ-thêm.** Ghi lại một bước là tạo bản ghi mới
`supersedes` bản hiện hành; lịch sử bước giữ đủ mọi bản, bản hiện
hành là bản không bị supersede. Không có đường sửa/xóa kết quả,
chữ ký, baseline đã khóa hay audit — kể cả qua công cụ ngoài, DB
có trigger chặn. Ba luật ghi kết quả bạn sẽ chạm trong chương:

- `measure`: bạn nhập giá trị + đơn vị, hệ thống kết luận
  pass/fail theo min/max. Giá trị ngoài biên mà không kèm punch
  bị chặn `FAT-E015` — fail không được mồ côi.
- `auto`: kết quả do hệ thống ghi từ run thuộc **đúng baseline
  của phiên**; run sai baseline/chưa đóng/thiếu test bị chặn nêu
  lý do. Người không sửa tay trạng thái auto; muốn khác kết quả
  auto thì tạo deviation.
- `fail` bắt buộc tạo/liên kết **punch** trong cùng một giao
  dịch. Punch có mức A (chặn nghiệm thu), B (sửa trước bàn giao),
  C (ghi nhận/cải tiến) và vòng đời `open → in-progress → fixed →
  verified → closed`, nhánh `waived` bắt buộc lý do + vai
  engineer + hạn. **Deviation** là sai lệch được chấp nhận trên
  một kết quả: tạo kèm lý do, duyệt/từ chối **một lần** bởi
  engineer **khác người tạo** (tự duyệt bị chặn `FAT-E017`),
  không đổi trạng thái gốc — báo cáo hiện cả gốc lẫn deviation.

**Witness và ký lite — giới hạn nói thẳng.** Bước
`witnessRequired` phải được tài khoản vai **witness tự xác nhận**
trên kết quả hiện hành; engineer bấm xác nhận thay bị chặn 403
`FAT-E022`, và ghi lại kết quả sau xác nhận thì xác nhận cũ không
phủ bản mới, phải xác nhận lại. Ký lite là engineer + witness ký
trên cùng **content hash** của phiên đã `completed`, cổng ký
sạch punch A (hoặc waived còn hạn) và đủ xác nhận witness. Đây
là **ký lite roles-lite: không phải chữ ký PKI pháp lý, witness
chưa OTP** (D-018 chưa chốt), actor là nhãn tự khai ghi vào
audit. Nó chứng minh "hai vai đã bấm ký trên đúng nội dung hash
này trong hệ thống này", không thay biên bản giấy/PKI nếu hợp
đồng yêu cầu. Cùng tinh thần đó: kết quả auto `CE-001` PASS là
bằng chứng trên mô phỏng nội bộ crusher; nhóm sequence GS còn
UNBOUND, alias `PID_Compact` kèm `PID-W001` là mô phỏng đơn giản
hóa — không phần nào trong chương này là bằng chứng FAT của hãng
PLC, và archive rung chỉ tư vấn, export Openness mới là nguồn
chuẩn đối chiếu chương trình thật.

Vai trò trong phiên: engineer quản procedure/session/punch, duyệt
deviation/waiver; witness tạo punch, bình luận, xác nhận chứng
kiến — không sửa kết quả/procedure; instructor xem chỉ-đọc;
trainee không vào FAT (403). Server ép quyền ở API, ẩn nút trên
giao diện không thay kiểm quyền. Trên máy học một mình, trình
duyệt localhost mặc định vai engineer; witness cần token vai
witness được cấp (quản trị token ở chương 21) — nếu chưa có
token, bạn làm tới bước witness rồi đọc phần còn lại như bài
quan sát, đừng tìm cách xác nhận thay.

## Làm theo từng bước

1. Mở danh sách phiên: nhóm **Kiểm chứng & nghiệm thu** → **FAT**
   → **Phiên FAT**, route `/p/:p/fat/sessions`. Khối tạo phiên
   chọn **Quy trình** `FAT-CRUSHER-TRAINING`, bấm **Tạo phiên**.
   Phiên mới ở trạng thái `draft`, snapshot procedure đã chụp;
   bảng phiên có cột **Quy trình**, **Trạng thái**, **Tiến độ**.
   Bấm vào phiên để mở màn thực hiện **F2 — Thực hiện phiên
   FAT** ở route `/p/:p/fat/sessions/:id`: bên trái **Cây quy
   trình**, giữa là bước đang chọn với **Hướng dẫn**/**Tiêu
   chí**, bên phải **Ngữ cảnh** gồm **Punch liên quan**, **Lịch
   sử bước**, **Witness**.

2. Gắn baseline và bắt đầu. Trong màn F2 bấm **Ready (gắn
   baseline)**: hệ thống gắn baseline hiện hành đã khóa
   (`FAT-TRAINING-01` của chương 16) khi cây sạch; chưa có
   baseline khóa hoặc cây dirty thì bị chặn kèm mã lỗi nêu tệp
   lệch, không gắn baseline khác giữa phiên. Rồi bấm **Bắt đầu**
   để phiên sang `running`. Từ đây, sửa bất kỳ file định nghĩa
   nào trong bản sao sẽ làm phiên hiện banner **Cây lệch
   baseline phiên — phiên vô hiệu, chặn chạy/ghi kết quả tới khi
   cây sạch lại (FAT-E011)** — thấy banner này thì dừng ghi, hoàn
   tác sửa đổi, đừng ghi kết quả "tạm".

3. Bước 1.1 `manual` + witness. Chọn bước **1.1 Đối chiếu nhãn
   thiết bị AF01/CR01/BC01 với IO list** trong cây; màn hình ghi
   **Cần chứng kiến**. Chọn **Trạng thái kết quả** `pass`, ghi
   bình luận đối chiếu, bấm **Ghi kết quả**. Sau đó witness mở
   **Màn witness F3** (link trong màn F2, route
   `/p/:p/fat/sessions/:id/witness`; đường tắt cùng màn là
   `/p/:p/fat/witness/:id`), đăng nhập token vai witness, lọc
   **Cần chứng kiến**, đọc kết quả hiện hành của 1.1 rồi bấm
   **Xác nhận chứng kiến**. Màn F3 ghi rõ luật: **Chỉ tài khoản
   vai witness tự xác nhận được — engineer không xác nhận thay**;
   engineer bấm thử sẽ nhận 403 `FAT-E022`. Xác nhận xong, mục
   **Witness** trong Ngữ cảnh của F2 hiện `1.1: confirmed ·
   <actor witness> · current`. Nút **Rút xác nhận** kèm **Lý do
   rút** tồn tại cho trường hợp chứng kiến nhầm — rút cũng để
   vết audit, không xóa lặng.

4. Bước 1.2 `measure` — để hệ thống kết luận. Chọn bước **1.2
   Điện áp nguồn điều khiển 24 VDC**, nhập **Giá trị đo** `26.0`
   (đơn vị V đã khai trong procedure) và bấm **Ghi kết quả** mà
   không điền punch: hệ thống chặn `FAT-E015` vì 26,0 V ngoài
   biên 22,8–25,2 V thành fail mà fail bắt buộc punch. Đó là
   hành vi đúng, không phải lỗi nhập liệu. Nhập lại `24.1`, ghi
   kết quả: hệ thống tự kết luận `pass`, bạn không hề chọn
   pass/fail. Bước 1.3 `note` ghi nhận điều kiện bài học bằng
   bình luận "phiên mô phỏng nội bộ, không nối PLC thật" rồi ghi
   kết quả — note chỉ ghi nhận, không tính cổng: tiến độ hiện
   **6/6 bước · bắt buộc 5/5** khi xong (tổng mọi bước kèm số bắt
   buộc tính cổng; bản cũ chỉ hiện 5/5 cạnh 6 pass gây khó hiểu,
   đã sửa hotfix P6.7.5/OQ-711). Tên hiển thị witness có dấu
   tiếng Việt (vd "Tiến") dùng được bình thường — bản cũ chết
   fetch vì header actor không mã hóa UTF-8, cũng sửa ở hotfix
   này.

5. Bước 2.1 `auto` — chạy test thật. Chọn bước **2.1 C&E CE-001
   — AF01 VFD trip**; màn hình nhắc **Kết quả auto do hệ thống
   ghi từ run thuộc baseline phiên — không sửa tay; muốn khác
   thì tạo deviation**. Bấm **▶ Chạy**: một job chạy test
   `CE-001` trên mô phỏng, xong hệ thống tự ghi kết quả `pass`
   kèm run id và chụp evidence trace + bảng tag của run. Kiểm
   trong **Lịch sử bước**: kết quả 2.1 là `pass` do hệ thống
   ghi, không phải bạn chọn. Nếu run thuộc baseline khác (vd
   bạn sửa file rồi chạy test ngoài phiên), ghi kết quả auto bị
   chặn nêu lý do — đó là hàng rào chống lấy run cũ/bản khác
   dán vào phiên. Nhắc lại giới hạn: `CE-001` PASS chứng minh
   liên động AF01 VFD trip đúng trên mô hình crusher nội bộ tại
   baseline đã khóa; nó không chứng minh PLC thật, GS sequence
   còn UNBOUND và `PID-W001` vẫn là mô phỏng đơn giản hóa.

6. Bước 2.2 — fail có punch, deviation, rồi sửa. Chọn bước
   **2.2 Kiểm tra đèn báo lỗi tủ điều khiển**, chọn trạng thái
   `fail`, điền **Punch khi Fail (tiêu đề)** `Đèn báo lỗi tủ
   không sáng khi có fault`, **Mức punch** `B`, bấm **Ghi kết
   quả**: kết quả fail và punch B `open` được tạo cùng một giao
   dịch. Ngay trong bước, khối **Deviation** tạo deviation với
   lý do dạng "đèn báo là hạng mục quan sát phụ; liên động
   CE-001 đã PASS tự động, punch B theo dõi sửa trước bàn
   giao". Người tạo không tự duyệt được (`FAT-E017`); một
   engineer khác duyệt kèm lý do "punch B vẫn mở theo dõi, không
   che kết quả fail gốc". Deviation được duyệt **không** biến
   fail thành pass: lịch sử vẫn hiện fail gốc + deviation. Sau
   đó xử lý punch ở màn **Punch list** route `/p/:p/fat/punch`:
   bấm vào thẻ punch để mở chi tiết, dùng nút **Chuyển: <trạng
   thái>** đi `open → in-progress → fixed`
   khi đã "thay đèn" (bài học mô phỏng), quay lại F2 ghi lại
   bước 2.2 `pass` kèm bình luận tiêm fault lại đèn sáng đúng —
   bản pass mới `supersedes` bản fail, lịch sử bước hiện cả hai.
   Cuối cùng chuyển punch `fixed → verified → closed`. Muốn xem
   waiver thay vì sửa: tạo punch C phụ (vd "Sơn tủ xước nhẹ"),
   bấm **Waive** mà thiếu **Lý do waiver**/**Hạn waiver** sẽ bị
   chặn; điền đủ lý do + hạn `2027-06-30` thì punch sang
   `waived` và lịch sử giữ nguyên ai waive, vì sao, tới khi nào.

   ![Màn Punch list: lọc Trạng thái và Mức, form Tạo punch, thẻ punch B Đèn báo lỗi tủ không sáng khi có fault — closed và thẻ punch C Sơn tủ xước nhẹ — waived](assets/ch17/fat-punch.png)

   *Hình 17.1 — (6) Màn **Punch list** sau bước 6: lọc **Trạng
   thái**/**Mức** và form **Tạo punch** ở trên; thẻ punch B "Đèn
   báo lỗi tủ không sáng khi có fault" đã đi hết
   open→in-progress→fixed→verified→closed; thẻ punch C "Sơn tủ
   xước nhẹ (bài học waiver)" ở trạng thái `waived`. Bấm vào thẻ
   để mở chi tiết: nút **Chuyển: <trạng thái>**, **Waive** kèm
   **Lý do waiver**/**Hạn waiver**, **Bình luận**, **Lịch sử**;
   phụ đề màn nhắc FSM và "waived cần lý do + hạn".*

7. Bước 2.3 `gate` và hoàn tất. Chọn bước **2.3 Không còn punch
   A mở**, bấm **Ghi kết quả** mà không chọn trạng thái: hệ
   thống tự đánh giá luật `punch.openA == 0` theo số punch hiện
   tại và ghi `pass` (punch B đã closed, punch C đã waived,
   không punch A nào mở). Khối **Cổng hoàn tất / ký** hiện
   **Cổng hoàn tất: ĐẠT** với từng mục kiểm (trạng thái phiên,
   cây sạch, đủ kết quả bắt buộc, fail đều có punch). Bấm **Hoàn
   tất**: phiên sang `completed`. Chưa đủ điều kiện mà bấm hoàn
   tất thì bị chặn nêu mục chưa đạt — đọc mục đó, đừng tìm nút
   ép qua.

8. Ký lite hai vai. Khối **Ký lite (engineer + witness)** hiện
   **Content hash** của phiên và dòng giới hạn nguyên văn: **Ký
   lite không phải chữ ký PKI pháp lý; witness roles-lite chưa
   OTP (D-018 chưa chốt)**. Engineer điền **Tên người ký** +
   **Công ty**, bấm **Ký**: màn hình báo **Đã ký một vai — chờ
   vai còn lại ký cùng content hash**, phiên vẫn `completed`.
   Witness đăng nhập token vai witness, ký cùng content hash:
   báo **Đủ hai chữ ký — phiên SIGNED**. Từ `signed`, ghi kết
   quả/witness/deviation/ký thêm đều bị chặn `FAT-E026`; muốn
   thay đổi nội dung đã ký thì tạo phiên delta trên baseline mới
   (bước 9), không sửa phiên đã ký. Đường CLI song song để đối
   chiếu sau khi ký:

   ```sh
   pnpm vcs fat session list <bản-sao>
   pnpm vcs fat session show <bản-sao> <session-id>
   pnpm vcs fat session gate <bản-sao> <session-id> --target sign
   pnpm vcs fat punch list <bản-sao>
   ```

   `vcs fat session list` in phiên `signed — 6/6 bước (bắt buộc
   5/5), pass 6 fail 0` (6 kết quả hiện hành đều pass; note không
   tính cổng nên bắt buộc là 5); `vcs fat session show` in
   `gate complete=true sign=true`; `vcs fat punch list` in punch
   B `closed` và punch C `waived`. Riêng `vcs fat session gate
   --target sign` chạy **sau** khi đã ký sẽ in `CHƯA ĐẠT` exit 2
   với `FAT-E026: phiên đang signed — cổng sign cần phiên
   completed`, các mục còn lại vẫn ✔ — cổng sign chỉ có nghĩa
   trước khi ký, đọc đúng ngữ cảnh thay vì hoảng. Lệnh ký bằng
   CLI là `pnpm vcs fat session sign <bản-sao> <session-id>
   --name <tên> --role engineer|witness [--company <công ty>]`:
   mỗi vai tự ký vai mình, ký thừa sau `signed` cũng bị
   `FAT-E026` chặn như trên giao diện.

   ![Màn F2 Thực hiện phiên FAT ở trạng thái signed: FAT-CRUSHER-TRAINING v1 signed, tiến độ 6/6 bước · bắt buộc 5/5, 6 pass 0 fail 0 notrun (ảnh chụp trước hotfix P6.7.5 còn hiện 5/5), cây quy trình các bước pass, bước 1.1 Cần chứng kiến, Ngữ cảnh hiện Witness 1.1 confirmed current](assets/ch17/fat-session-signed.png)

   *Hình 17.2 — (8) Màn **F2 — Thực hiện phiên FAT** sau khi ký
   đủ hai vai: tiêu đề phiên `FAT-CRUSHER-TRAINING v1 · signed`,
   **Tiến độ: 6/6 bước · bắt buộc 5/5 · 6 pass / 0 fail / 0 notrun** (ảnh trước hotfix còn hiện 5/5, chờ chụp lại khi đóng kit), link **Màn
   witness F3**, cây quy trình bước 1.1–1.3 `pass`, bước 1.1 ghi
   **Cần chứng kiến**, Ngữ cảnh **Witness** hiện `1.1: confirmed
   · current`. Dòng phụ đề nhắc snapshot bất biến, dirty chặn
   ghi, ký lite không phải PKI pháp lý.*

   ![Màn F3 Witness chứng kiến: bộ lọc Tất cả bước, Cần chứng kiến, Chưa xác nhận; bước 1.1 đã chứng kiến kết quả hiện hành](assets/ch17/fat-witness.png)

   *Hình 17.3 — (3) Màn **F3 — Witness chứng kiến** của cùng
   phiên (ảnh chụp bằng vai engineer xem lại sau khi ký; xác
   nhận lúc chạy phiên do tài khoản witness tự bấm): bộ lọc
   **Tất cả bước**/**Cần chứng kiến**/**Chưa xác nhận**, bước
   1.1 hiện **Đã chứng kiến kết quả hiện hành**, dòng luật **Chỉ
   tài khoản vai witness tự xác nhận được — engineer không xác
   nhận thay** ngay dưới tiêu đề phiên. Witness chỉ xem bằng
   chứng, xác nhận, bình luận, tạo punch — không điều khiển/chạy
   bước.*

9. Phiên delta / retest. Giả sử sau ký phát hiện cần kiểm lại
   bước 2.2 trên baseline mới: trong màn F2 khối **Phiên delta /
   retest** điền **Bước impact (thêm ngoài fail/punch)** `2.2`,
   để trống **Baseline đích** nếu dùng baseline hiện hành, bấm
   **Tạo phiên delta**. Phiên delta mới ở trạng thái `ready`,
   chỉ chứa bước được chọn (fail/punch chưa đóng tự được đưa vào
   thêm bước impact khai tay), gắn `parent_session_id` trỏ về
   phiên gốc — phiên gốc đã ký không đổi một byte. CLI tương
   đương: `pnpm vcs fat session delta <bản-sao> <session-id>
   --steps 2.2` in `Đã tạo phiên delta … (ready, baseline=…):
   bước 2.2` và `2.2: impact`. Chạy retest trong phiên delta như
   phiên thường; punch liên quan chỉ sang `verified` khi retest
   pass thật, nút **Retest** trên punch cho biết punch đã
   verified bằng retest hay chưa. Delta là cách sửa sai sau ký
   mà không phá bằng chứng đã ký: bản cũ giữ nguyên, bản kiểm
   lại là phiên mới có truy vết cha.

## Kết quả phải thấy

| Kiểm tra | Kết quả đúng |
|---|---|
| Tạo phiên → Ready → Bắt đầu | `draft → ready` (gắn baseline khóa, cây sạch) `→ running` |
| Engineer xác nhận witness thay | 403 `FAT-E022`; witness tự xác nhận thì `1.1: confirmed · current` |
| Measure 26,0 V không punch | Chặn `FAT-E015`; 24,1 V hệ thống tự kết luận `pass` |
| Auto 2.1 | Job chạy `CE-001`, kết quả `pass` do hệ thống ghi kèm run id + evidence trace/bảng tag |
| Fail 2.2 | Punch B `open` tạo cùng giao dịch; deviation tự duyệt chặn `FAT-E017`, engineer khác duyệt được, fail gốc không đổi |
| Ghi lại 2.2 pass | Bản mới supersedes fail; lịch sử bước đủ 2 bản; punch đi hết tới `closed` |
| Waive punch C thiếu lý do/hạn | Bị chặn; đủ lý do + hạn `2027-06-30` thì `waived` |
| Gate 2.3 `punch.openA == 0` | Hệ thống tự ghi `pass`; **Cổng hoàn tất: ĐẠT** |
| Ký engineer rồi witness | Lần 1 `signed=false` chờ vai còn lại; lần 2 **Đủ hai chữ ký — phiên SIGNED** |
| Sau ký | `vcs fat session list`: `signed — 6/6 bước (bắt buộc 5/5), pass 6 fail 0`; ghi/ký thêm bị `FAT-E026` |
| Delta `--steps 2.2` | Phiên delta `ready` chỉ chứa bước 2.2, phiên gốc nguyên trạng `signed` |

Tổng số bản ghi kết quả của phiên gốc là 7 (6 hiện hành + 1 bản
fail 2.2 đã supersede) — thấy 7 trong lịch sử/export là đúng,
thấy 6 hiện hành trên màn F2 cũng đúng; hai con số đếm hai thứ
khác nhau.

## Checkpoint

- [ ] Phiên ở `signed`, tiến độ 6/6 bước · bắt buộc 5/5, 6 pass / 0 fail / 0 notrun;
  `pnpm vcs fat session list <bản-sao>` khớp số đó.
- [ ] Bạn chỉ được trong lịch sử bước 2.2 cả bản fail gốc lẫn bản
  pass supersede, và giải thích được deviation đã duyệt không
  xóa fail gốc.
- [ ] Witness xác nhận 1.1 là do tài khoản vai witness tự bấm;
  bạn nói được engineer xác nhận thay bị chặn mã nào và vì sao
  ghi lại kết quả 1.1 sẽ cần xác nhận lại.
- [ ] Bạn đọc được dòng giới hạn ký lite trên màn hình và giải
  thích content hash ký là hash của cái gì, ký lite không chứng
  minh được điều gì.
- [ ] Phiên delta `ready` chứa đúng bước 2.2; phiên gốc vẫn
  `signed` không đổi.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Bấm **Ready (gắn baseline)** bị chặn | Chưa có baseline khóa, hoặc cây dirty so baseline | Quay lại chương 16 bước 5–6: gate → baseline khóa → `vcs baseline dirty` sạch; đọc mã lỗi nêu tệp lệch |
| Banner **VÔ HIỆU — cây lệch baseline** giữa phiên | Ai đó sửa file định nghĩa trong bản sao khi phiên đang chạy | Dừng ghi kết quả, hoàn tác sửa đổi cho cây sạch lại; sửa có chủ đích thì kết thúc phiên này, gate + baseline mới + phiên/delta mới |
| Ghi measure ngoài biên bị `FAT-E015` | Giá trị fail mà không kèm punch | Điền **Punch khi Fail (tiêu đề)** + mức rồi ghi lại, hoặc nhập giá trị đo đúng thật; không sửa biên min/max trong procedure cho vừa số đo |
| Bước auto không ghi được kết quả từ run có sẵn | Run thuộc baseline khác, chưa đóng, hoặc không chứa test của bước | Bấm **▶ Chạy** ngay trong bước để hệ thống chạy run thuộc baseline phiên; run ngoài phiên chỉ dùng khi đúng baseline |
| Xác nhận witness bị 403 `FAT-E022` | Đang đăng nhập vai engineer (localhost) | Witness đăng nhập token vai witness rồi tự xác nhận ở màn F3; engineer không xác nhận thay được, đó là thiết kế |
| Deviation duyệt bị `FAT-E017` | Người duyệt trùng người tạo | Engineer khác duyệt/từ chối kèm lý do; actor là nhãn tự khai nên hai người dùng chung một tên hiển thị cũng bị coi là một người |
| **Cổng hoàn tất** chưa ĐẠT | Còn bước bắt buộc chưa ghi, fail chưa punch, hoặc cây dirty | Đọc từng mục kiểm trong khối cổng, xử lý đúng mục đỏ; note không tính cổng nên thiếu note không phải nguyên nhân |
| Ký xong một vai phiên chưa `signed` | Mới một vai ký, chờ vai còn lại ký cùng content hash | Vai còn lại đăng nhập đúng vai và ký; content hash đổi (nội dung phiên đổi) thì chữ ký cũ không phủ hash mới |
| `vcs fat session gate --target sign` sau ký in CHƯA ĐẠT | Cổng sign chỉ dành phiên `completed`, phiên đã `signed` | Đọc kèm `FAT-E026` và các mục ✔ còn lại; muốn kiểm lại thì tạo delta, không ký lại phiên đã ký |

## Vì sao bước này tồn tại

Buổi FAT thật luôn có fail, sửa, kiểm lại và tranh cãi "ai đã
thấy cái này". Phiên snapshot + baseline khóa cố định cái được
kiểm; kết quả chỉ-thêm + supersedes giữ cả lần fail đầu tiên;
punch bắt buộc đi kèm fail để lỗi không trôi khỏi theo dõi;
deviation duyệt bởi người khác và witness tự xác nhận tách
người làm khỏi người chứng; ký trên content hash buộc chữ ký
vào đúng nội dung đã hoàn tất. Bỏ bất kỳ mắt xích nào, hồ sơ FAT
vẫn có thể trông xanh — nhưng không còn chứng minh được xanh
trên bản nào, ai thấy, và sửa ra sao. Giới hạn ký lite/roles-lite
được ghi ngay trên màn ký để không ai mang hồ sơ này đi khẳng
định giá trị pháp lý nó không có.

## Bài tập

1. Trong phiên delta bước 9, ghi bước 2.2 `fail` kèm punch A mới
   rồi thử hoàn tất + ký delta. Cổng nào chặn, mã/mục kiểm nào
   hiện? Sau đó waive punch A với lý do + hạn còn hiệu lực và
   thử lại cổng ký.
2. Ghi lại kết quả bước 1.1 trong một phiên **chưa ký** (dùng
   phiên delta hoặc phiên mới) sau khi witness đã xác nhận.
   Trạng thái xác nhận witness của 1.1 thành gì, và cổng ký yêu
   cầu thêm việc gì?
3. Đồng nghiệp nói: "Phiên signed rồi, sửa procedure cho đúng
   thực tế rồi đóng gói luôn, hash trong gói sẽ theo bản mới".
   Chỉ ra hai hàng rào trong chương này làm câu đó sai, và đường
   đúng phải đi.

**Đáp án/kết quả kỳ vọng:** (1) Hoàn tất được khi mọi bước bắt
buộc đã ghi và fail có punch, nhưng **Cổng ký** chưa ĐẠT vì còn
punch A mở chưa waived; waive đủ lý do + hạn còn hiệu lực (vai
engineer) thì mục punch A qua, ký được — waiver hết hạn thì cổng
chặn lại. (2) Xác nhận cũ không phủ kết quả hiện hành mới: màn F3
hiện **Chưa có xác nhận phủ kết quả hiện hành** cho 1.1, witness
phải xác nhận lại trên bản mới trước khi cổng ký ĐẠT. (3) Hàng
rào một: phiên đã `signed` chặn ghi/ký thêm `FAT-E026` và snapshot
procedure trong phiên bất biến, sửa procedure ngoài phiên không
đổi snapshot đã ký; hàng rào hai: sửa file định nghĩa làm cây
dirty so baseline của phiên, phiên vô hiệu/chặn ghi và gói đóng
từ phiên đó vẫn mang snapshot + baseline cũ. Đường đúng: sửa
procedure → gate → baseline mới → phiên delta/mới trên baseline
mới → retest các bước impact → ký và đóng gói phiên mới, phiên
đã ký giữ nguyên làm bằng chứng lịch sử.
