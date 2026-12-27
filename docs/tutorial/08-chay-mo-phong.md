# Chương 8 — Chạy mô phỏng: khởi động chuỗi crusher bằng bước tất định

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 50–70 phút · Tiên
> quyết: chương 6 (đọc OB1/FB_Motor), crusher mở sạch IDLE 0/30,
> server `--no-comms` · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng chạy thật từng bước. Ảnh chụp: theme Sáng, tiếng
> Việt, khung 1440×900, Chromium headless (swiftshader) từ server
> thật phục vụ bản sao crusher-sequence, chụp 2026-12-25; chú thích
> đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn điều khiển mô phỏng bằng sim bar và run console (Chạy/Tạm
dừng/Bước/Reset, tốc độ, sim time, lagging), ghi tag có kiểm soát
trong Watch, và **khởi động đúng thứ tự FN01 → OP01 → BC03 → BC02 →
BC01** bằng bước tất định: mỗi máy RUN_FB lên TRUE sau đúng 7 bước
(700 ms sim) kể từ lệnh START của nó, cả chuỗi xong ở bước 35
(sim 00:03.500). Bạn cũng tạo snapshot trước khi khởi động, ghi/phát
lại một bản ghi journal, và đọc màn Controller. Mọi thao tác chạm
mô hình nội bộ — không thiết bị thật nào chuyển động.

## Khái niệm trong 5 phút

**Sim time** là đồng hồ của mô phỏng, không phải đồng hồ tường.
Crusher chạy bước 100 ms: một lần bấm **Bước** trên sim bar tiến
đúng 1 bước = 100 ms sim; màn Tổng quan có ô **Số bước mỗi lần** và
nút **Bước 10** tiến 10 bước = 1.000 ms. **Chạy** cho sim tiến theo
thời gian thật nhân **Tốc độ đặt** (0.1×/1×/2×/10×/100×/max);
**Tốc độ đạt được** là tốc độ máy bạn thật sự đạt, **Đang trễ
(lagging)/Tụt nhịp** báo sim không theo kịp tốc độ đặt. Học kiểm
chứng thì dùng **Bước**: cùng đầu vào, cùng số bước, cùng kết quả —
tất định. Chạy tự do ở tốc độ cao là để quan sát, không phải để
đoán số.

**Ghi tag trong Watch** là đầu vào ngoài có journal: mỗi lần ghi ghi
lại ai/nguồn nào (`source=watch`), giá trị, bước sim. **Force** khác
ghi: force ép ref giữ giá trị bất chấp logic/plant cho tới khi
unforce — công cụ chẩn đoán mạnh và nguy hiểm cho kết luận, màn
Tổng quan liệt kê **Đang force** để không ai quên mình đang ép tín
hiệu. Chương này chỉ **Ghi**, không Force.

Khởi động crusher cần permissive đóng trước: `ESTOP_OK` và bảy
`STOP_<EQ>` đều phải TRUE (STOP là iStopOk của FB_Motor — FALSE
nghĩa là đang ra lệnh dừng). Tag lệnh chưa gán thiết bị (chương 3)
không nằm trong nhóm Watch mặc định theo thiết bị, nên bạn thêm
chúng vào một nhóm bằng ô **Thêm tag** rồi bấm nút **Thêm tag**
(Enter không thêm). Bố cục Watch/Scope chưa **Lưu bố cục** thì tải
lại trang là mất tag đã thêm — màn hình ghi **Chưa lưu** và
`run/layouts.yaml` chỉ sinh khi bạn lưu.

Một bẫy thời gian phải biết: băng tải đứng yên thì `BC0x_ZS`
(zero-speed) lên TRUE, TON 10 s trong FB_Delay hết hạn sẽ khóa
khởi động băng đó (`qZsOk` rớt). Chạy tự do rồi chậm tay ghi lệnh
hơn 10 s sim là chuỗi khóa — không phải lỗi phần mềm. Đi bằng Bước
như chương này thì toàn bộ chuỗi xong trong 3,5 s sim, xa ngưỡng
khóa.

## Làm theo từng bước

Crusher mở sạch. Nếu sim không ở 00:00.000/bước 0, reset trước:
màn **Chạy → Tổng quan** (route `/p/crusher-sequence/run/overview`)
bấm **Reset**, hộp xác nhận hỏi nguyên văn "Reset mô phỏng về trạng
thái ban đầu? Trace sống sẽ bị xóa trục thời gian." — bấm đồng ý.

1. Ở màn **Run console — Tổng quan** đọc **Thanh thời gian**: Thời
   gian mô phỏng `00:00.000`, `0 ms`, Trạng thái `IDLE`, Số bước
   `0`, Tốc độ đặt `1×`, **Tốc độ đạt được: 0×**, **Tụt nhịp
   FALSE**, **Khóa tốc độ (adapter): FALSE**, Drift ghi "— chưa có
   số đo drift (không adapter ngoài đang khóa nhịp)". Khối
   **Điều khiển** có Chạy/Tạm dừng, **Số bước mỗi lần** + nút
   **Bước 10**, Tốc độ đặt, **Reset**. Khối **Controller** ghi
   `Scan PLC: 0 · Lỗi PLC: 0`; **Đang force**: "Không có ref nào
   đang force."; **Tag**: `Tổng tag: 63 · Ghi được (free/M-DB): 22 ·
   Quality bad: 0`. Bấm **Bước 10** một lần: sim time thành
   `00:01.000`, Số bước `10`, trạng thái vẫn IDLE (bước tay không
   đổi trạng thái chạy), Tốc độ đạt được vẫn 0. Rồi **Reset** +
   xác nhận về 00:00.000/bước 0 để bắt đầu sạch.

   ![Run console Tổng quan sau Bước 10: sim time 00:01.000 số bước 10 trạng thái IDLE tốc độ đạt được 0, khối điều khiển và controller phía dưới](assets/ch08/run-overview-step10.png)

   *Hình 8.1 — (1) Sau một lần Bước 10: 00:01.000, 10 bước, vẫn
   IDLE. Bước tay là cách đo tất định của chương này.*

2. Tạo snapshot mốc sạch: tab **Snapshot** của run console (route
   `/p/crusher-sequence/run/snapshots`). Đọc
   dòng trạng thái `Thời gian mô phỏng: 0 ms · Số bước: 0 · IDLE ·
   Tất định: true` và `PLC1 (builtin): snapshot=true,
   deterministic=true`. Điền **Tên snapshot** = `truoc-khoi-dong`
   (nút **Tạo snapshot** chỉ bật khi có tên), bấm **Tạo snapshot**.
   Màn ghi **Đã thực hiện: truoc-khoi-dong @ 0 ms** và bảng có một
   dòng tên snapshot kèm hash rút gọn, 0 ms, 0 bước, kích thước gzip
   khoảng 959 B, nút **Khôi phục** và **Xóa mục**. Snapshot là
   artifact gzip content-addressed + index
   `.vcs/snapshots/index.json`; khôi phục ghi journal nhúng snapshot
   để replay vẫn truy vết được. Controller ngoài không hỗ trợ
   snapshot sẽ khóa cả tạo/khôi phục — SoftPlc nội bộ thì hỗ trợ.

   ![Màn Snapshot sau khi tạo truoc-khoi-dong ở 0 ms: bảng một dòng snapshot với hash rút gọn kích thước gzip nút Khôi phục và Xóa mục](assets/ch08/run-snapshots.png)

   *Hình 8.2 — (2) Snapshot mốc sạch trước khởi động. Hash/kích
   thước là của lần chụp này; của bạn có thể khác vài byte, mốc
   0 ms/0 bước mới là điểm kiểm.*

3. Sang tab **Watch** (route `/p/crusher-sequence/run/watch`). Nhóm mặc định theo thiết bị (AF01 6 dòng,
   BC01 6 dòng…), cột Tên/Raw/Eng/Quality/Owner/**Ghi / Force**.
   Thêm các tag lệnh vào nhóm đầu tiên (AF01): gõ tên tag vào ô
   **Thêm tag** của nhóm rồi bấm nút **Thêm tag** cạnh ô — lặp cho
   `ESTOP_OK`, `STOP_FN01`, `STOP_OP01`, `STOP_BC03`, `STOP_BC02`,
   `STOP_BC01`, `START_FN01`, `START_OP01`, `START_BC03`,
   `START_BC02`, `START_BC01`, và các tag quan sát `FN01_RUN_FB`,
   `OP01_RUN_FB`, `BC03_RUN_FB`, `BC02_RUN_FB`, `BC01_RUN_FB`,
   `BC01_RUN_CMD`, `FAULT_BC01`. Màn ghi **Chưa lưu** cho bố cục —
   đúng, bạn chưa lưu; đừng tải lại trang giữa chừng.

4. Ghi permissive: ở dòng `ESTOP_OK` điền `TRUE` vào ô **Giá trị**
   cột Ghi/Force rồi bấm **Ghi** cùng dòng. Lặp cho năm `STOP_*` ở
   trên. Giá trị Raw của sáu tag thành TRUE, Quality `good`, Owner
   `free` (tag tự do người vận hành ghi), sim vẫn 00:00.000/bước 0
   vì ghi là đầu vào chờ bước sim kế tiếp áp dụng. Đừng bấm
   **Force** — force sẽ ép tín hiệu qua mặt logic và làm hỏng bài
   đo khởi động.

> **Cảnh báo an toàn/bằng chứng:** ghi/force tag trong mô phỏng nội
> bộ chỉ chạm mô hình trong máy tính. Cùng thao tác đó khi adapter
> PLC thật/SCADA đang nối là ghi vào thiết bị thật — chỉ làm khi
> được phép, có người giám sát hiện trường, và ghi lại vào hồ sơ.
> Force còn sót sau buổi test là nguyên nhân kinh điển của "máy tự
> chạy lạ": kiểm khối **Đang force** ở Tổng quan trước khi kết luận
> bất cứ điều gì.

5. Khởi động FN01: ghi `START_FN01` = `TRUE` (nút Ghi cùng dòng),
   rồi bấm **Bước** trên sim bar từng bước một, đếm bước. Sau đúng
   **7 bước** `FN01_RUN_FB` lên TRUE, sim `00:00.700`, Số bước `7`,
   PLC scan 7. Bảy bước là ramp của plant model cộng ngưỡng
   feedback — không phải độ trễ mạng. Nếu RUN_FB chưa lên sau 15
   bước, dừng: kiểm ESTOP_OK/STOP_FN01 còn TRUE không, FAULT_FN01
   có TRUE không (mất feedback quá 3 s sẽ chốt fault), và bạn có
   đang ở đúng dự án crusher không.

6. Lặp đúng nhịp đó cho từng máy theo thứ tự, ghi START rồi Bước
   tới khi RUN_FB của máy đó TRUE mới sang máy kế:

   | Máy | Ghi | RUN_FB TRUE tại | Sim time |
   |---|---|---|---|
   | FN01 | START_FN01 = TRUE | bước 7 | 00:00.700 |
   | OP01 | START_OP01 = TRUE | bước 14 | 00:01.400 |
   | BC03 | START_BC03 = TRUE | bước 21 | 00:02.100 |
   | BC02 | START_BC02 = TRUE | bước 28 | 00:02.800 |
   | BC01 | START_BC01 = TRUE | bước 35 | 00:03.500 |

   Thứ tự không phải nghi thức: BC02 cần BC03_RUN_FB, BC01 cần
   BC02_RUN_FB trong mặt nạ interlock (chương 6); ghi START_BC01
   trước khi BC02 chạy thì seal không hút, và vì FB_Motor bắt cạnh
   lên của start, giữ START TRUE mãi cũng không tự khởi động khi
   permissive về sau — phải ghi FALSE rồi TRUE lại để tạo cạnh mới.
   Cuối chuỗi kiểm `BC01_RUN_CMD` TRUE, `FAULT_BC01` FALSE.

   ![Watch sau chuỗi khởi động: các dòng START_FN01 tới START_BC01 đều TRUE quality good owner free, sim bar ghi 00:03.500 số bước 35](assets/ch08/run-watch-chain.png)

   *Hình 8.3 — (6) Cuối chuỗi khởi động ở bước 35: năm START đều
   TRUE. Ảnh chụp lần đo có tốc độ đặt 10× trên sim bar — bước tay
   không phụ thuộc tốc độ đặt, số bước/sim time mới là bằng chứng.*

7. Thử chạy tự do có kiểm soát: đặt **Tốc độ** sim bar `10×`, bấm
   **Chạy**, quan sát sim time tăng nhanh, trạng thái `RUNNING`,
   **Tốc độ đạt được** quanh 10×, **Đang trễ (lagging)** FALSE trên
   máy đủ nhanh. Bấm **Tạm dừng** sau vài giây tường: trạng thái
   `PAUSED`, sim time đứng yên. Số sim time lúc dừng của bạn sẽ
   khác mọi người — đó là lý do đo kiểm chứng dùng Bước. Đặt tốc độ
   về `1×` khi xong.

8. Ghi/phát lại: tab **Ghi/Phát lại** (route
   `/p/crusher-sequence/run/recordings`). Điền **Nhãn bản ghi (tùy
   chọn)** nếu muốn, bấm **Bắt đầu ghi**: màn ghi **● Đang ghi:
   rec-…** và bảng bản ghi có dòng mới (Bước, Sự kiện, Hash trace,
   Chế độ **Tất định**, **Chưa phát lại**). Bấm **Bước** vài lần
   hoặc ghi một tag, rồi **Dừng ghi**. Nút **Phát lại** phát lại
   journal đầu vào và so hash trace; **Chi tiết / scrub** mở dòng
   thời gian để kéo xem trạng thái từng mốc; **Xóa** xóa bản ghi.
   Ghi chú trên màn: ghi mọi đầu vào ngoài theo bước mô phỏng, phát
   lại so hash; controller ngoài không tất định chỉ best-effort.
   CLI song song: `pnpm vcs run record --help`,
   `pnpm vcs run replay --help`, `pnpm vcs run to-test --help`
   (chuyển bản ghi thành test — chương 13).

9. Tab **Controller** của run console (route
   `/p/crusher-sequence/run/controller`): thẻ `PLC1 · builtin ·
   siemens`, Trạng thái `RUN`, Scan bằng số bước đã chạy, Scan cuối
   (sim ms) bằng sim time hiện tại, Capability
   `snapshot=true, deterministic=true`, dòng đo adapter ghi RTT/
   drift/tag thiếu đều `—` kèm lý do chưa có nguồn đo cho controller
   này — số đo không có nguồn thì hiện gạch ngang, không bịa 0.
   **Lỗi RuntimeFault**: "Không có lỗi." Ba nút **RUN**, **STOP**,
   **Reset controller** điều khiển riêng controller này; Reset
   controller chỉ reset thành phần controller (tag/plant giữ
   nguyên, trạng thái PLC về ban đầu) khác Reset mô phỏng ở Tổng
   quan. **Không bấm STOP/Reset controller** giữa bài đo; chỉ đọc.

10. Khôi phục mốc sạch để chương 9/10 bắt đầu cùng trạng thái: tab
    **Snapshot**, bấm **Khôi phục** ở dòng `truoc-khoi-dong`, xác
    nhận nếu hộp thoại hỏi. Sim về 0 ms/bước 0/IDLE. Bố cục Watch
    chưa lưu vẫn còn trong phiên này; muốn giữ tag đã thêm cho lần
    sau thì bấm **Lưu bố cục** ở Watch (sinh `run/layouts.yaml`
    trong bản sao dự án) — quyết định của bạn trên bản sao, không
    lưu vào mẫu gốc.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Bước 10 từ sạch | `00:01.000`, Số bước 10, IDLE, Tốc độ đạt được 0 |
| Tổng quan ban đầu | Tổng tag 63, ghi được 22, quality bad 0, không force, drift `—` |
| Snapshot | `truoc-khoi-dong @ 0 ms`, bảng 1 dòng, có Khôi phục/Xóa mục |
| Permissive | ESTOP_OK + 5 STOP_* Raw TRUE, quality good, owner free, sim vẫn 0 |
| Chuỗi khởi động | RUN_FB tại bước 7/14/21/28/35, sim cuối `00:03.500`, BC01_RUN_CMD TRUE, FAULT_BC01 FALSE |
| Chạy tự do | RUNNING, tốc độ đạt được quanh tốc độ đặt, lagging FALSE; Tạm dừng → PAUSED |
| Bản ghi | ● Đang ghi rec-…, chế độ Tất định, có Phát lại/Chi tiết scrub/Xóa |
| Controller | PLC1 builtin RUN, scan = số bước, RTT/drift `—`, không RuntimeFault |

## Checkpoint

- [ ] Bạn khởi động đủ năm máy đúng thứ tự bằng Bước, RUN_FB tại
  đúng các bước 7/14/21/28/35, không dùng Force.
- [ ] Bạn giải thích được vì sao START giữ TRUE không tự khởi động
  lại khi permissive về muộn (cạnh lên của FB_Motor).
- [ ] Snapshot tạo/khôi phục được về 0 ms; bạn phân biệt snapshot,
  bản ghi journal và baseline.
- [ ] Bạn nêu được bẫy zero-speed 10 s khi chạy tự do chậm tay và
  cách Bước tất định tránh nó.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Bỏ permissive/ESTOP rồi Bước 30 lần mà `AF01_RUN_FB` vẫn TRUE | Seal FB_Motor đã nhả (`AF01_RUN_CMD` tắt ngay) nhưng biến tần AF01 giảm tốc theo decel 10 s: sau 30 bước (3 s) tốc độ còn khoảng 70% > ngưỡng RUN_FB 2% | Kiểm `AF01_RUN_CMD` FALSE và `AF01_SPEED_FB` đang giảm (raw 0–27648, eng 0–100 % ở cột Eng); Bước thêm quá 10 s sim từ lúc dừng thì RUN_FB tắt — còn TRUE sau đó mới là lỗi thật |
| Ghi START xong Bước mãi RUN_FB không lên | Permissive chưa đóng (ESTOP/STOP FALSE), sai thứ tự chuỗi, hoặc START đã TRUE từ trước nên không có cạnh lên mới | Kiểm sáu tag permissive TRUE; ghi START về FALSE, Bước 1, ghi TRUE lại; kiểm FAULT của máy và RUN_FB hạ nguồn |
| BC03/BC02/BC01 không khởi động sau khi chạy tự do lâu | Zero-speed TON 10 s đã khóa băng đứng yên | Reset mô phỏng, đi lại bằng Bước như chương; đây là logic thật của FB_Delay, không phải lỗi giao diện |
| Tag đã thêm trong Watch biến mất | Tải lại trang khi bố cục **Chưa lưu** | Thêm lại tag, hoặc Lưu bố cục để sinh `run/layouts.yaml`; ghi nhớ trạng thái lưu trên màn hình |
| Tốc độ đạt được thấp, lagging TRUE ở 100×/max | Máy không theo kịp tốc độ đặt | Hạ tốc độ đặt; kết luận đo lường quay về Bước tất định, không dùng số chạy tự do đang trễ |
| Nút Tạo snapshot mờ | Chưa điền Tên snapshot | Điền tên duy nhất; controller ngoài không hỗ trợ snapshot thì cả tạo/khôi phục bị khóa kèm lý do trên màn |
| Phát lại báo lệch hash | Đầu vào ngoài không tất định (adapter/gateway thật) hoặc bản ghi của dự án khác | Đọc chi tiết lệch; với SoftPlc nội bộ cùng dự án, lệch hash là lỗi thật phải ghi lại bản ghi + bước lệch |

## Vì sao bước này tồn tại

Đây là trái tim của virtual commissioning: chương trình PLC thật
chạy trên mô hình nhà máy, khởi động đúng thứ tự liên động, đo được
từng 100 ms. Đi bằng bước tất định biến "máy có vẻ chạy" thành bằng
chứng lặp lại được — cùng đầu vào, cùng 35 bước, cùng kết quả, trên
máy nào cũng vậy. Snapshot và journal là hai nửa của truy vết: quay
lại mốc sạch bất cứ lúc nào, và phát lại đúng chuỗi đầu vào đã gây
ra một trạng thái để người khác kiểm chứng độc lập.

## Bài tập

1. Reset mô phỏng, ghi permissive như bước 4, rồi cố ý ghi
   `START_AF01` = TRUE trước mọi máy khác và Bước 20 lần: ghi
   AF01_RUN_FB và FAULT_AF01. Sau đó khởi động đúng thứ tự đủ bảy
   máy (thêm CR01, AF01 sau BC01; nhớ STOP_CR01/STOP_AF01) và ghi
   bước RUN_FB của CR01/AF01.
2. Chạy CLI headless bài phụ: `pnpm vcs run --help` đọc các cờ
   `--steps`, `--until`, `--watch`, `--csv`, `--hash`; chạy
   `pnpm vcs run vcs-workspace/crusher-sequence --steps 35 --hash`
   và ghi hash in ra.

**Đáp án/kết quả kỳ vọng:** (1) AF01 ghi start sớm: RUN_FB giữ
FALSE suốt 20 bước vì mặt nạ cần CR01_RUN_FB và FN01_RUN_FB —
khóa chuỗi đúng thiết kế, không phải lỗi. Khởi động đủ bảy máy theo
thứ tự FN01, OP01, BC03, BC02, BC01, CR01, AF01 với cùng nhịp 7
bước/máy thì CR01 RUN_FB tại bước 42, AF01 tại bước 49 (sim
00:04.900) nếu bạn không tốn bước thừa ở lần thử sai — reset sạch
trước khi đo chính thức. (2) CLI chạy headless 35 bước không đầu
vào ngoài nên hash là của trạng thái không khởi động; hash dùng để
so hai lần chạy cùng đầu vào, không so với chuỗi khởi động tay có
ghi tag.
