# Chương 15 — Capstone crusher: ráp trọn workflow thành bằng chứng sẵn sàng chuẩn bị FAT

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 75–105 phút · Tiên quyết: chương
> 13–14 đạt checkpoint trên cùng bản sao
> `vcs-workspace/crusher-sequence` — đã có test tay TUT, gate
> block/set smoke, định nghĩa `EQ-TUTORIAL`, run mutation mẫu 6
> seed 1 và hai baseline `tutorial-1`/`tutorial-2` · Phiên bản app
> `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng giao diện thật + CLI trên bản sao. Ảnh chụp: theme
> Sáng, tiếng Việt, khung 1440×900, Chromium headless (swiftshader)
> từ server thật phục vụ bản sao crusher-sequence, chụp 2026-12-25;
> chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn đi lại trọn workflow crusher theo đúng thứ tự một dự án thật
phải đi — mở đúng bản sao, đọc Problems, kiểm dữ liệu/C&E, nhìn mô
hình/controller, chạy mô phỏng có kiểm soát, chạy lại suite đầy
đủ, đọc coverage/gate/baseline, rà bằng chứng nâng cao — rồi điền
checklist 12 mục bằng số đo thật và ra **một** kết luận đo được:
sẵn sàng chuyển chương 16 chuẩn bị FAT cho phạm vi đã kiểm chứng,
hoặc chưa sẵn sàng vì mục cụ thể nào. Chương này không đóng gói
FAT, không ký nghiệm thu và không biến giới hạn thành đạt: GS vẫn
UNBOUND, coverage còn khoảng trống, nhất quán chưa có tập B/C, và
toàn bộ bằng chứng vẫn là mô phỏng nội bộ, không phải PLC thật.

## Khái niệm trong 5 phút

Capstone không phải một tính năng mới. Nó là kỷ luật **ráp bằng
chứng theo chuỗi phụ thuộc**: bằng chứng ở chặng sau chỉ có nghĩa
khi chặng trước còn nguyên vẹn.

| Chặng | Câu hỏi phải trả lời bằng số | Bằng chứng trong chương này | Hỏng ở đây thì hệ quả |
|---|---|---|---|
| Dữ liệu | I/O + C&E có đủ và bind được không? | Problems, `ce status` 20/9/70 BOUND | Test sinh ra phủ một ma trận sai/thiếu |
| Mô hình | Thiết bị/sequence có đúng cấu trúc dây chuyền không? | Nhóm FN01…AF01, dòng vật liệu tới BIN01, GS UNBOUND ghi rõ | Logic đúng trên một nhà máy tưởng tượng sai |
| Controller | Logic chạy trên controller nào, giới hạn gì? | PLC1 SoftPlc nội bộ; PID/alarm/comms chưa khả dụng | Lấy hành vi mô phỏng làm bằng chứng hãng |
| Chạy/quan sát | Chuỗi khởi động có hành xử như kỳ vọng không? | Ghi permissive/start FN01, bước tất định, RUN_FB lên | Test xanh nhưng người vận hành không tái hiện được |
| Kiểm chứng | Suite/gate/coverage/baseline có khớp nhau không? | 115 PASS, C&E 70/70, gate block smoke, baseline sạch | Mỗi màn xanh một kiểu, không màn nào khóa được màn kia |
| Chuẩn bị FAT | Phạm vi nào đủ bằng chứng, phạm vi nào chưa? | Checklist 12 mục + kết luận có điều kiện | Ký FAT trên khoảng trống không ai ghi tên |

Ba nguyên tắc đọc số trong capstone:

1. **Số đếm thắng phần trăm.** Đọc `115/115 PASS`, `70/70 ô`,
   `26/54 lỗi thiết bị`; phần trăm chỉ là cách viết tắt của một
   phân số phải nêu được. Thẻ pass-rate dashboard tại commit đóng
   băng hiện lỗi `10000.0%` — không trích con số đó.
2. **Bằng chứng phải cùng một cây định nghĩa.** Suite chạy hôm qua
   trên định nghĩa cũ không phủ cho định nghĩa hôm nay. Baseline
   sạch là cách chứng minh cây hiện tại chính là cây đã khóa; cây
   dirty thì mọi kết luận capstone treo cho tới khi diff được giải
   thích và gate chạy lại.
3. **Giới hạn ghi tên được thì quản trị được; giới hạn giấu đi thì
   thành lỗi hiện trường.** GS UNBOUND, B/C vắng mặt, coverage
   48,1% không tự động cấm chuyển chương 16 — chúng cấm kết luận
   "toàn hệ đã đủ bằng chứng FAT". Kết luận đúng luôn kèm phạm vi.

## Làm theo từng bước

1. Mở đúng bản sao và kiểm kê trạng thái trước khi chạy bất cứ thứ
   gì. Ở màn **Dự án**, mở thẻ **Crusher Sequence** của workspace
   học tập; thanh trạng thái phải ghi dự án Crusher Sequence,
   controller IDLE sau khi **Đặt lại** nếu phiên trước còn dở.
   Mở dock **Problems** và phân loại từng dòng thay vì đọc tổng số
   mù: trạng thái kỳ vọng sau chương 13–14 là **30 warning**
   allowlist đã biết (23 `CON-W006` + 7 `DR-008`) và **0 error** —
   định nghĩa equivalence `inputs.mode: openLoop` ở chương 14
   bước 5 không sinh `REF-E001` ở bản hiện hành. Không xóa định
   nghĩa equivalence để Problems đẹp lại: xóa sẽ làm mất bằng
   chứng và làm cây lệch baseline `tutorial-2`.
   Nếu còn thấy 2 error `REF-E001` trỏ `scenarios/project.*.yaml`
   với placeholder `${eq}`, bạn chưa thu hồi file copy mẫu ở chương
   13 bước 4 — dừng capstone tại đây, quay lại xử lý theo chương
   13 rồi chạy lại gate/tạo baseline mới theo chương 14, vì xóa
   file sau khi baseline đã khóa sẽ làm cây dirty. Mọi error ngoài
   dạng placeholder `${eq}` đó là error thật: ghi nguyên văn
   mã/vị trí và kết luận chưa sẵn sàng cho tới khi xử lý xong.

2. Kiểm chặng dữ liệu bằng C&E, không bằng cảm giác "ma trận trông
   đủ". Mở **Dữ liệu** → tab **C&E** (route
   `/p/crusher-sequence/data/ce`) đọc lưới 20 hàng cause × 9 cột
   effect của chương 12. Dòng tổng hợp của màn legacy có thể vẫn
   ghi `70 NOT_RUN` kể cả sau khi suite đã PASS ở chương 13 — màn
   này theo phiên giao diện, không đọc RunStore, nên không dùng nó
   làm bằng chứng ô đã chạy. Bằng chứng bind của ma trận lấy bằng
   CLI từ gốc mã nguồn:

   ```sh
   pnpm vcs ce status vcs-workspace/crusher-sequence
   ```

   Phải thấy `C&E: 20 cause · 9 effect · 70 cell · 0 cause mồ côi ·
   0 effect mồ côi` và dòng `Cells: 70 BOUND · 0 UNBOUND`. BOUND
   nghĩa là mỗi ô có ký hiệu đều có cách kích thích/quan sát trong
   bindings; nó chưa nói ô đã PASS — đó là việc của suite bước 5.
   Nếu BOUND dưới 70, dừng: test C&E sinh ra sẽ thiếu ô tương ứng
   và coverage ô C&E 100% không còn đạt được một cách trung thực.

3. Kiểm chặng mô hình/controller ở mức chỉ đọc. Mở **Mô hình** đối
   chiếu nhóm dây chuyền `FN01, OP01, BC03, BC02, BC01, CR01, AF01`
   và dòng vật liệu `AF01 → CR01 → BC01 → BC02 → BC03 → BIN01`
   (BIN01 là điểm cuối vật liệu, không phải động cơ thứ tám). Mở
   **Sequence nhóm** (route
   `/p/crusher-sequence/verify/sequences`) xác nhận dòng crusher
   vẫn ghi **chưa bindings nhóm (GS UNBOUND)** — đây là giới hạn
   phải mang vào checklist, không phải lỗi bạn gây ra trong
   capstone. Mở **Controller** xác nhận controller đang dùng là
   PLC1 SoftPlc nội bộ của crusher mẫu. Nói rõ ba giới hạn tại chỗ:
   (a) SoftPlc nội bộ không phải PLC/PLCSIM thật, thời gian scan và
   hành vi hãng chưa được chứng minh ở đây; (b) nguồn sinh test
   alarm/PID/comms chưa khả dụng tại commit đóng băng, nên không
   có bằng chứng tự động cho ba họ đó trong capstone; (c)
   `PID_Compact`/`PID-W001` nếu xuất hiện trong dự án thật không
   phải bằng chứng FAT của hãng. Không sửa mô hình/controller
   trong bước này — sửa là đổi định nghĩa, baseline sẽ dirty và
   capstone phải bắt đầu lại từ gate.

4. Chạy mô phỏng có kiểm soát một lần, rồi đưa về sạch. Bấm **Đặt
   lại** trên sim bar. Mở **Chạy** → tab **Watch** (route
   `/p/crusher-sequence/run/watch`), ghi lần lượt `ESTOP_OK =
   TRUE`, `STOP_FN01 = TRUE`, `START_FN01 = TRUE` bằng ô **Giá
   trị** + nút **Ghi** từng dòng như chương 8. Bấm **Bước 10** ba
   lần (30 bước = 3000 ms sim). Kỳ vọng: `FN01_RUN_CMD` và
   `FN01_RUN_FB` đều TRUE — quạt FN01 đã nhận lệnh và có phản hồi
   chạy trong mô hình nội bộ. Nếu RUN_FB chưa lên, kiểm ba tag vừa
   ghi còn TRUE và không có force cũ nào đang ép ngược (khối **Đang
   force** ở **Chạy** → **Tổng quan**), không ghi thêm lệnh máy khác
   để "đẩy" chuỗi. Xong quan sát bấm **Đặt lại** đưa sim về 0/IDLE.
   Cảnh báo tại chỗ: ghi tag trong Watch là đầu vào ngoài có
   journal vào **mô phỏng nội bộ**; thao tác tương tự trên PLC thật
   là can thiệp điều khiển thật và không thuộc phạm vi bài học này.
   Bước này chứng minh người học tái hiện được hành vi; bằng chứng
   hồi quy nằm ở suite bước 5, không nằm ở lần bấm tay này.

5. Chạy lại suite đầy đủ trên cây định nghĩa hiện tại. Trong thư
   mục bản sao (lệnh `vcs test` lấy thư mục làm việc làm dự án):

   ```sh
   cd vcs-workspace/crusher-sequence
   ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test
   cd ../..
   ```

   Trên bản sao đã đi hết chương 13–14 kỳ vọng nguyên văn phần số:
   `test: 115 test — PASS 115, FAIL 0, ERROR 0, SKIP 0, UNBOUND 0,
   NOT_RUN 0 (sim 545600 ms, wall …)` và `C&E: 70 cell — PASS 70,
   FAIL 0, ERROR 0, UNBOUND 0, NOT_RUN 0`. Tổng 115 gồm 114 test
   crusher nguyên trạng cộng test tay TUT; nếu bản sao của bạn
   chưa có TUT thì số đúng là 114 test/sim 544500 ms và bạn chưa
   đạt tiên quyết chương 13 — quay lại bổ sung thay vì sửa kỳ vọng.
   Thời gian tường phụ thuộc máy, không lấy làm checkpoint. Dòng
   `run: run-… (RunStore)` cho biết run đã persist; `resultsHash`
   phải ổn định khi chạy lại cùng định nghĩa — hash đổi mà định
   nghĩa không đổi là việc phải điều tra, không phải số cập nhật
   cho khớp. Bất kỳ FAIL/ERROR/UNBOUND nào ở bước này đều kết thúc
   capstone ở kết luận chưa sẵn sàng: đọc test fail đầu tiên, sửa
   nguyên nhân gốc trên bản sao, chạy lại từ bước 5; không tạo
   waiver để đi tiếp.

6. Đối chiếu run vừa chạy trong RunStore. Mở **Runs kiểm chứng**
   (route `/p/crusher-sequence/verify/runs`): run mới nhất phải là
   run suite `115/115 PASS` vừa persist, các run trước gồm gate
   smoke `1/1` và các run chọn lọc chương 13–14; cột **Set** phân
   biệt run set smoke với run toàn bộ, cột **Gate** ghi verdict của
   run gate. Bấm **Mở** run suite để xem chi tiết từng test khi cần
   truy một test cụ thể. Không bấm **Xóa** run nào trong capstone:
   run là bằng chứng chỉ-thêm, xóa run cũ để bảng đẹp là phá chuỗi
   truy vết. Nếu run suite không xuất hiện, kiểm bạn đã chạy lệnh
   trong đúng thư mục bản sao và server đang phục vụ đúng workspace
   đó — chạy CLI trên bản sao khác sẽ persist run vào bản sao khác.

   ![Màn Runs kiểm chứng crusher với bốn run done: run gate toàn bộ 114/114 PASS gate pass ở trên cùng, run suite 114/114, hai run chọn lọc 1/1, bảng cột Bắt đầu Trạng thái Set Kết quả Gate Người chạy Nguồn](assets/ch15/verify-runs.png)

   *Hình 15.1 — (6) Runs kiểm chứng ở trạng thái tham chiếu
   crusher nguyên trạng chương 13 (gate/suite 114/114, hai run
   1/1). Bản sao của bạn sau chương 14 có thêm run gate smoke 1/1
   và run suite 115/115 — đọc cột Kết quả/Set/Gate, không so số
   run tuyệt đối với hình.*

7. Đọc coverage và chạy gate có răng trên cùng cây định nghĩa. Mở
   **Coverage kiểm chứng** (route
   `/p/crusher-sequence/verify/coverage`) ghi số **chứng minh**:
   Ô C&E 70/70 (100%), Lỗi thiết bị 26/54 (48,1%), I/O số 13/37
   (35,1%), I/O tương tự 0/2, Sequence GS 0/1, alarm/requirement
   noData. Dòng bằng chứng `N file · PASS khớp M · stale 0` có N/M
   tùy số run bạn đã chạy, nhưng **stale phải bằng 0**: stale khác
   0 nghĩa là có test đã sửa sau lần PASS gần nhất và coverage đang
   tính trên bằng chứng cũ một phần — chạy lại suite bước 5 rồi đọc
   lại. Không lấy cột chứng minh của `vcs verify coverage` CLI làm
   số capstone: tại commit đóng băng CLI đó in chứng minh toàn 0 vì
   không đọc RunStore (chương 13 bước 13); số chuẩn là màn
   Coverage/dashboard. Sau đó chạy gate:

   ```sh
   pnpm vcs verify gate vcs-workspace/crusher-sequence
   ```

   Kỳ vọng `gate: pass (mode block)`, dòng `pass set:smoke`, exit
   0 — gate chặn thật theo set smoke của chương 14, không phải
   `pass mode warn` rỗng của chương 13. Mở **Dashboard kiểm chứng**
   (route `/p/crusher-sequence/verify/dashboard`) đối chiếu thẻ
   **Cổng hồi quy** và **Coverage chứng minh** khớp hai số trên;
   bỏ qua thẻ pass-rate lỗi `10000.0%` và đọc số đếm run ở bước 6.
   Gate pass ở đây chỉ nói set bắt buộc xanh trên cây hiện tại; nó
   không nâng coverage Lỗi thiết bị 48,1% hay Sequence 0% thành đạt.

8. Khóa chuỗi bằng chứng bằng baseline sạch. Mở **Baseline phát
   hành** (route `/p/crusher-sequence/verify/baselines`): phải thấy
   `tutorial-1 … đã supersede · đã khóa`, `tutorial-2 … hiện hành ·
   đã khóa`, trạng thái sạch khớp `tutorial-2`. Đối chiếu compare
   đã học ở chương 14:

   ```sh
   pnpm vcs baseline compare vcs-workspace/crusher-sequence tutorial-1 tutorial-2
   ```

   Dòng đầu kỳ vọng `compare tutorial-1 → tutorial-2: +0 -0 ~1 tệp
   · gate pass→pass`, diff đúng một dòng title
   `sequences/crusher.yaml`. Nếu trạng thái là dirty, **dừng kết
   luận sẵn sàng**: đọc file lệch, quyết định đó là thay đổi có chủ
   đích hay tai nạn học tập. Thay đổi có chủ đích thì chạy lại
   suite/gate rồi tạo baseline mới supersede theo chương 14 bước
   10 trước khi điền checklist; thay đổi tai nạn thì hoàn nguyên
   đúng nội dung cũ và kiểm sạch trở lại. Tuyệt đối không tạo
   baseline mới chỉ để trạng thái hết dirty mà chưa chạy lại
   suite/gate — baseline khóa một cây chưa kiểm chứng còn nguy
   hiểm hơn cây dirty nhìn thấy được. Baseline tutorial trong bản
   sao học tập không phải baseline phát hành dự án thật; đóng
   baseline gắn phiên FAT là chương 16.

9. Rà bằng chứng nâng cao, không chạy lại mọi thứ cho đủ nghi
   thức. Ba kiểm tra đọc-lại: (a) Equivalence — chạy
   `pnpm vcs equivalence validate vcs-workspace/crusher-sequence`
   phải in `EQ-TUTORIAL … (hợp lệ, hash …)` exit 0; mở màn
   **Equivalence logic cũ/mới** (route
   `/p/crusher-sequence/verify/equivalence`) ghi điểm 100%
   identical trên đúng 2 tag `FN01_RUN_CMD`/`FAULT_FN01` của
   recording FN01 và cảnh báo baseline của run đó. Run chương 14
   chạy trước khi có baseline nên mang `EQ-W004` không gắn
   baseline_id — ghi đúng sự thật đó vào checklist; muốn bằng
   chứng equivalence gắn baseline hiện hành thì chạy lại
   equivalence sau bước 8 và ghi run mới, không sửa nhãn run cũ.
   (b) Mutation — `pnpm vcs mutation show
   vcs-workspace/crusher-sequence` phải cho run mẫu 6 seed 1 với
   score thô 66,7% (4/6) và, sau phân loại chương 14 bước 8, score
   đã phân loại 80,0% (4/5). Mutant `M-CONST-OB1-24-1` còn sống:
   ghi phân loại bạn đã chọn ở bài tập chương 14 hoặc ghi rõ việc
   còn mở — không để alive vô chủ trong hồ sơ. (c) Nhất quán — mở
   **Nhất quán A/B/C** (route
   `/p/crusher-sequence/data/consistency`) ghi `63 thực thể · khớp
   41 · 0 lỗi · 23 cảnh báo`, `A=63 B=0 C=0`: kết luận trung thực
   là chưa có tập PLC/SCADA để đối chiếu ba phía, không phải nhất
   quán đã đạt. Ba mục này là bằng chứng bổ trợ; thiếu một mục
   không tự động hủy suite/gate, nhưng checklist phải ghi thiếu ở
   đâu và kết luận phải thu hẹp phạm vi tương ứng.

10. Điền checklist ngoài cây định nghĩa và ra kết luận. Chép
    `training-data/ch15/checklist-san-sang-fat.md` (trong repo:
    `docs/tutorial/training-data/ch15/checklist-san-sang-fat.md`)
    ra thư mục học tập **ngoài** `vcs-workspace/crusher-sequence`
    — đặt checklist vào trong bản sao có thể làm cây lệch baseline
    ngay trước khi bạn kết luận cây sạch. Điền đủ 12 mục bằng số đo
    của các bước 1–9 kèm chỗ nhìn; mục nào không đo được thì ghi
    "chưa đo" + lý do, không chép số kỳ vọng sang cột số đo. Sau
    đó chọn đúng một kết luận theo luật sau:

    - **Sẵn sàng chuyển chương 16 chuẩn bị FAT cho phạm vi đã kiểm
      chứng** khi: Problems không có error thật, C&E 70 BOUND,
      suite 115/115 + ô C&E 70 PASS, gate block/smoke pass,
      coverage stale 0, baseline hiện hành sạch, và mọi giới hạn
      (GS UNBOUND, coverage còn trống, B/C vắng mặt, alarm/PID/
      comms chưa khả dụng, mô phỏng nội bộ không phải PLC thật)
      đã ghi tường minh ở mục 6/7/11/12.
    - **Chưa sẵn sàng** khi bất kỳ điều kiện lõi nào hỏng: error
      thật, ô UNBOUND, suite/gate fail, stale khác 0, baseline
      dirty chưa giải thích, hoặc bằng chứng của một mục bị thiếu
      mà kết luận vẫn khẳng định phạm vi đó. Ghi số mục + việc phải
      làm tiếp theo; "chưa sẵn sàng vì mục 8 dirty 1 tệp" là kết
      luận tốt, "gần xong" không phải kết luận.

    Đọc lại kết luận thành tiếng kèm phạm vi: "sẵn sàng chuẩn bị
    FAT cho logic C&E/motor đã kiểm chứng trên SoftPlc nội bộ, với
    GS/coverage/B-C/PID là giới hạn đã ghi" là câu đúng của
    capstone này. Câu "crusher đã sẵn sàng FAT" không kèm phạm vi
    là câu chương này cấm bạn viết.

## Kết quả phải thấy

| Hạng mục | Số kỳ vọng trên bản sao sau chương 13–14 | Chỗ nhìn |
|---|---|---|
| Problems | 30 warning allowlist; 0 error (equivalence `openLoop` không sinh `REF-E001`) | Dock Problems |
| C&E bind | 20 cause · 9 effect · 70 cell · 70 BOUND · 0 UNBOUND | `vcs ce status` |
| Chạy tay FN01 | Sau 30 bước: `FN01_RUN_CMD` + `FN01_RUN_FB` TRUE, rồi Đặt lại về IDLE | Watch/sim bar |
| Suite đầy đủ | 115 PASS · FAIL/ERROR/UNBOUND/NOT_RUN 0 · sim 545600 ms | Output `vcs test`, run mới nhất ở Runs |
| Ô C&E sau suite | PASS 70 · FAIL 0 · NOT_RUN 0 | Dòng `C&E:` cuối output suite |
| Coverage chứng minh | ce 100% · equipmentFault 48,1% · ioDigital 35,1% · ioAnalog 0% · sequence 0% · stale 0 | Màn Coverage |
| Gate | `pass (mode block)` + `pass set:smoke`, exit 0 | CLI gate/Dashboard |
| Baseline | `tutorial-2` hiện hành đã khóa, cây sạch; compare +0 −0 ~1 tệp | Màn Baseline/CLI compare |
| Equivalence | 100% identical, 2 tag, phạm vi recording FN01 ghi rõ | Màn Equivalence/`equivalence validate` |
| Mutation | Mẫu 6 seed 1: thô 66,7% (4/6), đã phân loại 80,0% (4/5) | `mutation show`/màn Mutation |
| Nhất quán | 63 thực thể · khớp 41 · 0 lỗi · 23 `CON-W006` · B=C=0 | Màn Nhất quán A/B/C |
| Checklist | 12/12 mục có số đo + chỗ nhìn; một kết luận kèm phạm vi | File checklist ngoài bản sao |

## Checkpoint

- [ ] Bạn chỉ được chuỗi phụ thuộc dữ liệu → mô hình/controller →
  chạy → kiểm chứng → chuẩn bị FAT và nói được bằng chứng nào
  hỏng thì kết luận nào phải rút lại.
- [ ] Suite chạy lại trên cây hiện tại cho 115/115 PASS + ô C&E
  70/70, run persist nhìn thấy ở Runs, coverage stale bằng 0.
- [ ] Gate là `pass (mode block)` theo set smoke và baseline
  `tutorial-2` hiện hành/sạch — ba số này cùng thuộc một cây định
  nghĩa, không phải ba thời điểm khác nhau.
- [ ] Checklist 12 mục điền bằng số đo thật, gồm cả giới hạn GS
  UNBOUND, coverage còn trống, B/C vắng mặt và mô phỏng nội bộ
  không phải PLC thật.
- [ ] Kết luận của bạn có phạm vi tường minh và phân biệt được
  "sẵn sàng chuẩn bị FAT cho phạm vi đã kiểm chứng" với "đủ bằng
  chứng FAT toàn hệ".

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Problems có error ngoài placeholder `${eq}` chương 13 | Định nghĩa bản sao đã lệch thật hoặc đang mở nhầm dự án | Kiểm tên dự án, đọc mã/vị trí nguyên văn, xử lý nguyên nhân gốc; capstone kết luận chưa sẵn sàng cho tới khi hết error thật |
| `ce status` BOUND dưới 70 | Bindings C&E thiếu/hỏng sau khi sửa dữ liệu | Quay lại chương 12 đối chiếu ô UNBOUND và lý do; không chạy suite để "xem có sao không" rồi vẫn kết luận đủ |
| FN01 RUN_FB không lên sau 30 bước | Permissive chưa đóng, force cũ ép ngược, hoặc sim chưa Đặt lại trước khi ghi | Kiểm `ESTOP_OK`/`STOP_FN01`/`START_FN01` TRUE, khối Đang force; Đặt lại rồi làm lại đúng bước 4 |
| Suite ra 114 thay vì 115 | Bản sao chưa có fixture TUT chương 13 | Bổ sung fixture + validate theo chương 13, chạy lại; hoặc ghi rõ bạn đang capstone trên crusher nguyên trạng và sửa checklist tương ứng |
| Suite FAIL/ERROR/UNBOUND khác 0 | Hồi quy thật, định nghĩa lệch, hoặc test UNBOUND do thiếu bindings | Đọc test đầu tiên fail kèm kỳ vọng; sửa nguyên nhân gốc trên bản sao; không waiver, không sửa kỳ vọng cho xanh |
| Coverage chứng minh toàn 0 | Đang đọc cột chứng minh của CLI coverage, hoặc chưa chạy suite trên bản sao này | Đọc màn Coverage/dashboard; chạy suite bước 5 trên đúng bản sao rồi tải lại màn |
| Coverage stale khác 0 | Test/định nghĩa đã sửa sau lần PASS gần nhất | Chạy lại suite bước 5; stale còn sau khi chạy lại thì điều tra file nào đổi hash |
| Gate vẫn `pass mode warn` | Chưa chép fixture gate chương 14 hoặc đang chạy trên bản sao khác | Đối chiếu `verify/verify.yaml` mode block + requiredSets [smoke] trong đúng bản sao; chạy lại gate |
| Baseline dirty | File định nghĩa đổi sau `tutorial-2` (kể cả checklist đặt nhầm vào bản sao) | Đọc diff file lệch; hoàn nguyên tai nạn hoặc chạy lại suite/gate + tạo baseline mới theo chương 14; chưa xong thì kết luận chưa sẵn sàng |
| Equivalence validate lỗi hoặc không có `EQ-TUTORIAL` | Chưa làm chương 14 trên bản sao này, hoặc định nghĩa đã bị xóa để làm đẹp Problems | Khôi phục/làm lại chương 14 bước 4–5; ghi mục 9 checklist là chưa đo nếu không khôi phục được, thu hẹp kết luận |
| Mutation show chưa có run | Chưa chạy mutation chương 14 trên bản sao này | Chạy mẫu 6 seed 1 theo chương 14 hoặc ghi mục 10 chưa đo; không chép score của hình/chương vào cột số đo |
| Mọi số xanh nhưng kết luận vẫn thấy "thiếu" | GS UNBOUND, coverage 48,1%, B/C vắng mặt, alarm/PID/comms chưa khả dụng là giới hạn thật của phạm vi | Giữ cảm giác đó và viết nó vào kết luận kèm phạm vi; đó là capstone làm đúng việc, không phải capstone hỏng |

## Vì sao bước này tồn tại

FAT thật không hỏng vì thiếu một màn hình xanh; nó hỏng vì các
màn xanh thuộc về các cây định nghĩa khác nhau, các phạm vi khác
nhau và các giới hạn không ai ghi tên — tới hiện trường mới phát
hiện sequence nhóm chưa từng bind, SCADA chưa từng đối chiếu, vòng
PID chưa từng có bằng chứng. Capstone ép mọi bằng chứng về cùng
một bản sao, cùng một baseline sạch, cùng một checklist có số đo,
và bắt kết luận mang theo phạm vi của nó. Chương 16 sẽ biến hồ sơ
này thành gói FAT/procedure; nếu capstone kết luận chưa sẵn sàng
vì một mục cụ thể, đó là kết quả có giá trị ngang một kết luận sẵn
sàng — nó chỉ đúng việc phải làm tiếp theo thay vì để hiện trường
tìm ra.

## Bài tập

1. Làm baseline dirty có kiểm soát rồi khôi phục. Trong
   `sequences/crusher.yaml` của bản sao, đổi title
   `Dây chuyền nghiền (tutorial)` thành
   `Dây chuyền nghiền (tutorial capstone)`. Mở màn Baseline và
   chạy gate smoke: trạng thái baseline/gate ra sao, mục checklist
   nào đổi, kết luận capstone còn giữ được không? Sau đó hoàn
   nguyên title đúng nguyên văn cũ và kiểm trạng thái sạch trở lại.
2. Trên một bản sao crusher nguyên trạng chưa chạy suite lần nào,
   chỉ chạy gate block/set smoke cho pass 1/1 rồi thử điền
   checklist. Mục nào vẫn chưa đạt dù gate pass, và vì sao gate
   pass không thay được các mục đó?
3. Phân loại hai Problems sau và viết hành động đúng cho từng cái:
   (a) `REF-E001` tag `openLoop` trong
   `verify/equivalence/EQ-TUTORIAL.yaml`; (b) `REF-E001` tag
   `START_BC0l` (chữ L thường thay số 1) trong một file test bạn
   vừa sửa. Cái nào được ghi giới hạn đã biết, cái nào chặn
   capstone?

**Đáp án/kết quả kỳ vọng:** (1) Baseline chuyển dirty lệch đúng 1
tệp `sequences/crusher.yaml`; gate smoke vẫn có thể pass vì set
smoke không phụ thuộc title sequence, nhưng mục 8 checklist hỏng
và kết luận sẵn sàng phải rút lại thành chưa sẵn sàng vì mục 8 —
gate xanh không cứu được cây định nghĩa lệch mốc đã khóa. Hoàn
nguyên title đúng nguyên văn thì hash trở lại cũ và trạng thái
sạch khớp `tutorial-2` trở lại, với điều kiện không file nào khác
đổi trong lúc làm bài. (2) Gate pass chỉ chứng minh set smoke 1/1
xanh; mục 3 suite đầy đủ, mục 4 ô C&E 70 PASS và mục 6 coverage
chứng minh vẫn chưa đạt vì chưa có run toàn bộ nào persist bằng
chứng cho 114/115 test và 70 ô — kết luận đúng là chưa sẵn sàng
dù gate pass, việc tiếp theo là chạy suite bước 5 rồi đọc lại
coverage/Runs. (3) (a) không còn là kỳ vọng ở bản hiện hành:
`inputs.mode: openLoop` là enum, bộ quét không sinh `REF-E001`
cho nó — thấy dòng này nghĩa là đang chạy bản cũ hoặc file đã
lệch; không khai tag giả, không xóa định nghĩa equivalence, kiểm
phiên bản + đọc nguyên văn vị trí và chưa kết luận capstone tới
khi rõ nguyên nhân. (b) là error thật do gõ sai tên tag: chặn
capstone, sửa tên tag về `START_BC01`, chạy lại test liên quan +
suite/gate và kiểm baseline trước khi kết luận lại.
