# Chương 12 — Đọc ma trận C&E của crusher như một bản hợp đồng liên động

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 40 phút · Tiên quyết:
> chương 1 đạt checkpoint (Controller IDLE, Problems 0 error ·
> 30 warning), server còn chạy hoặc chạy lại theo chương 1 bước 5 ·
> Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-24 bằng giao diện thật + `vcs ce status` +
> `vcs ce import --report`. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader), chụp 2026-12-24; chú
> thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn đọc được bất kỳ hàng nào của ma trận C&E (Cause & Effect —
nguyên nhân và hậu quả) crusher: hàng là cause, cột là effect, ký
hiệu trong ô là hành động yêu cầu. Bạn giải thích được `T`, `●`,
`●5`/`●10`, `I` và ô trống `—`; vì sao tag `*_OK` rớt về 0 mới là
sự cố; và đọc trọn bốn hàng mẫu BC03 overload, mức silo LSH/LSHH,
áp dầu PS01 và E-stop. Bạn cũng biết ma trận Excel được import theo
`ce-profile.yaml` thành bản normalized **20 cause · 9 effect ·
70 cell** ra sao, và bindings nối mỗi ô với cách kích thích/quan sát
để chương 13 sinh test. Chương này chỉ đọc và xem trước import,
không sửa ma trận mẫu, không bấm **Sinh test từ ma trận**.

## Khái niệm trong 5 phút

Ma trận C&E là bản hợp đồng liên động viết dạng bảng: "khi nguyên
nhân này xảy ra, những thiết bị kia phải làm gì". Đọc một ô theo
câu: **cause ở hàng + ký hiệu trong ô + effect ở cột**. Ví dụ ô giao
hàng `CE-005` cột `E-03` chứa `T` đọc là: "BC03 overload thì BC01
trip". Ô trống hiển thị `—` nghĩa là hàng đó **không ràng buộc**
effect đó — không phải "chưa biết", không phải "tùy ý chạy tiếp an
toàn"; nó chỉ nói ma trận không yêu cầu gì ở giao điểm này.

Năm ký hiệu xuất hiện trong ma trận crusher:

| Ký hiệu | Action normalized | Nghĩa khi đọc hàng |
|---|---|---|
| `T` | `trip` | Thiết bị bị cắt và chốt lỗi (trip). Muốn chạy lại phải hết nguyên nhân và reset theo logic; đó là lý do design review hỏi đường reset của thiết bị trip |
| `●` | `stop` | Dừng thiết bị khi cause tác động. Không tự nó ghi nhận là trip chốt; khởi động lại vẫn phải qua permissive và trình tự khởi động, không tự chạy lại chỉ vì cause vừa hết |
| `●5`, `●10` | `stop` + `delayMs` 5000/10000 | Như `●` nhưng chờ delay 5 giây/10 giây sau khi cause tác động mới dừng. Số sau `●` là **giây** trong ô Excel; bản normalized đổi thành mili giây |
| `I` | `inhibit` | Khóa khởi động thiết bị ở cột effect khi cause còn tác động. Thiết bị đang chạy không bị ô này cắt trực tiếp; test của ô `I` kiểm "bấm start cũng không chạy" |
| `—` | không có cell | Không ràng buộc cause→effect này |

**Cực tính `*_OK` là bẫy đọc ngược phổ biến nhất.** Tag
`BC03_OVL_OK`, `CR01_OVL_OK`, `ESTOP_OK` là tín hiệu "khỏe": giá trị
`1/true` nghĩa là bình thường, rớt về `0/false` mới là sự cố —
overload relay đã tác động, E-stop đã bị nhấn hoặc mạch an toàn đã
mở. Hàng `CE-019` ghi condition `false` cho `ESTOP_OK` chính vì vậy.
Luôn đọc cặp **tên tag + condition** của hàng, đừng đoán `1` là chạy
và `0` là dừng cho mọi tag: tag lệnh `STOP_<EQ>` trong bindings mẫu
cũng đóng permissive ở giá trị `true`.

Chín cột effect của crusher cố định như sau; thuộc bảng này thì đọc
hàng nào cũng nhanh:

| Cột | Effect | Cột | Effect |
|---|---|---|---|
| `E-01` | Stop AF01 (cấp liệu biến tần) | `E-06` | Stop OP01 (bơm dầu) |
| `E-02` | Stop CR01 (máy nghiền) | `E-07` | Stop FN01 (quạt) |
| `E-03` | Stop BC01 (băng tải 1) | `E-08` | Inhibit CR01 (khóa khởi động máy nghiền) |
| `E-04` | Stop BC02 (băng tải 2) | `E-09` | Inhibit AF01 (khóa khởi động cấp liệu) |
| `E-05` | Stop BC03 (băng tải 3) | | |

Dòng vật liệu đi AF01 → CR01 → BC01 → BC02 → BC03. Thiết bị cuối
dây chuyền dừng mà phía trước chạy tiếp sẽ dồn vật liệu, nên nhiều
hàng dừng cả chuỗi phía trước (upstream) chứ không chỉ thiết bị có
sự cố. OP01/FN01 là phụ trợ: chỉ hàng nào ghi rõ mới cắt chúng.

## Làm theo từng bước

1. Từ Dashboard chương 1, bấm **Dữ liệu** ở menu trái (nhóm
   **Thiết kế & dữ liệu**), rồi bấm tab **C&E** trong hàng tab
   **Tags · PLC · Import · TIA Import · Plant · Test · C&E · Comms ·
   HMI**. Đường tắt tương đương: mở
   `http://127.0.0.1:4170/p/crusher-sequence/data/ce`. Đây là màn
   legacy trong khung mới; ma trận bạn đọc là dữ liệu thật của dự án,
   không phải ảnh minh họa.

2. Đọc dòng tổng hợp dưới tiêu đề **Ma trận C&E** trước khi đọc ô:
   `Tổng hợp ô: 0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN`. Nghĩa là
   ma trận có 70 ô có ký hiệu, chưa ô nào được chạy test trong phiên
   này (`NOT_RUN` không phải `FAIL`), và không ô nào thiếu bindings
   (`0 UNBOUND` — bước 11 giải thích). Chưa bấm
   **Sinh test từ ma trận**; sinh và chạy test là chương 13.

3. Đối chiếu hàng tiêu đề cột: **Nguyên nhân \ Hậu quả** rồi
   `E-01`…`E-09` đúng bảng chín effect ở mục khái niệm. Cột trái là
   mã cause `CE-001`…`CE-020`; tên tag và mô tả từng cause nằm trong
   bản normalized/bảng ở mục Kết quả phải thấy, màn lưới chỉ hiện mã
   hàng và ký hiệu để đọc nhanh theo cột.

4. Quét mắt ba hàng đầu để quen ký hiệu: `CE-001` chỉ có `T` ở
   `E-01`; `CE-002` có `T` ở `E-01`, `E-02`; `CE-005` có `T` ở
   `E-01`…`E-05`. Các ô còn lại là `—`. Nếu màn hình của bạn hiện
   khác, dừng và xem mục Nếu không giống hình trước khi đọc tiếp.

   ![Màn Ma trận C&E crusher: tab segmented C&E đang chọn, chip tổng hợp 0 PASS 0 FAIL 0 UNBOUND 70 NOT_RUN, nút Mật độ Gọn Vừa, nút Sinh test từ ma trận, lưới hàng CE-001 đến CE-004 cột E-01 đến E-09 với ký hiệu T và gạch ngang](assets/ch12/ce-matrix.png)

   *Hình 12.1 — (1) Tab segmented C&E đang chọn trong nhóm Dữ liệu;
   (2) chip Tổng hợp ô 0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN
   ngay dưới tiêu đề Ma trận C&E, nút Mật độ Gọn/Vừa (mặc định
   Vừa) ở phải, nút Sinh test từ ma trận chưa bấm ở chương này;
   (3) cột E-01…E-09, cột cause dính trái khi cuộn ngang;
   (4) hàng CE-005 toàn T ở năm cột đầu, hàng CE-008 có ●5/●5/I,
   hàng CE-015 chỉ một ● ở E-01. Hàng dưới CE-004 nằm dưới vùng
   cuộn của khung hình này — cuộn trong thẻ ma trận để đọc tiếp.*

5. Đọc trọn hàng **CE-005 — BC03 overload** (tag `BC03_OVL_OK`,
   condition `fault`, tức tín hiệu khỏe rớt về 0). Đi ngang hàng:
   `T` ở `E-01` AF01, `E-02` CR01, `E-03` BC01, `E-04` BC02,
   `E-05` BC03; `—` ở OP01, FN01 và hai cột inhibit. Đọc thành câu:
   "BC03 quá tải thì trip cả chuỗi cấp liệu phía trước gồm AF01,
   CR01, BC01, BC02 và chính BC03; ma trận không yêu cầu cắt bơm dầu
   OP01 hay quạt FN01 ở hàng này." Năm ô `T` này cũng là một phần lý
   do Problems có `DR-008`: thiết bị trip chốt mà ma trận không có
   đường reset ghi trong bảng.

6. So sánh hai hàng mức silo để thấy leo thang theo mức độ:
   **CE-015 — LSH01, BIN01 mức cao** chỉ có `●` ở `E-01`: dừng cấp
   liệu AF01, phần còn lại của dây chuyền không bị hàng này ràng
   buộc. **CE-016 — LSHH01, BIN01 mức cao-cao** có `●` ở
   `E-01`…`E-05`: dừng cả chuỗi AF01, CR01, BC01, BC02, BC03. Cùng
   một silo, mức cao xử lý nhẹ, mức cao-cao xử lý toàn chuỗi — đọc
   C&E là đọc cả ý đồ leo thang đó, không chỉ đếm ô.

7. Đọc hàng **CE-008 — PS01 áp dầu thấp** (tag `PS01`, condition
   `low`): `●5` ở `E-01` AF01, `●5` ở `E-02` CR01, `I` ở `E-08`
   inhibit CR01, còn lại `—`. Đọc thành câu: "Áp dầu thấp thì sau
   5 giây dừng AF01 và CR01, đồng thời khóa khởi động lại CR01 chừng
   nào áp dầu còn thấp." Delay 5 giây là thời gian chờ có chủ đích
   trước khi dừng, không phải độ trễ của phần mềm; khi sinh test ở
   chương 13, kỳ vọng dừng của hàng này nằm quanh mốc 5000 ms cộng
   trừ dung sai khai trong bindings.

8. Cuộn lưới xuống hai hàng cuối. **CE-019 — E-stop** (tag
   `ESTOP_OK`, condition `false`) là hàng rộng nhất ma trận: `●` ở
   cả bảy cột stop `E-01`…`E-07`, cộng `I` ở `E-08` inhibit CR01 và
   `I` ở `E-09` inhibit AF01 — tổng 9 ô. **CE-020 — OP01 mất
   feedback** (tag `OP01_RUN_FB`, condition `lostFeedback`) có `●` ở
   AF01, CR01 và `T` ở chính OP01 (`E-06`). Đối chiếu: E-stop cắt
   mọi thứ và khóa khởi động lại hai thiết bị đầu chuỗi; mất feedback
   bơm dầu trip bơm và dừng chuỗi nghiền phụ thuộc dầu bôi trơn.

9. Mở terminal thứ hai tại thư mục gốc mã nguồn, kiểm cùng con số
   bằng CLI (server ở terminal đầu vẫn chạy):

   ```sh
   pnpm vcs ce status examples/crusher-sequence
   ```

   Dòng đầu phải ghi:
   `C&E: 20 cause · 9 effect · 70 cell · 0 cause mồ côi · 0 effect mồ côi (tests/ce-matrix.normalized.yaml)`.
   Sau danh sách 20 cause + 9 effect, **giữa output** (không phải
   cuối) là dòng `  Cells: 70 BOUND · 0 UNBOUND`, rồi mới tới 70
   dòng chi tiết từng ô dạng `CE-001 → E-01 (trip): BOUND` kéo dài
   tới hết output — thấy dòng Cells rồi cuộn tiếp vẫn còn 70 dòng
   BOUND là đúng, đừng tưởng lệnh in thừa. Danh sách cause/effect
   in kèm phải khớp bảng ở mục Kết quả phải thấy. `BOUND` nghĩa là
   mọi ô đã nối được cách kích cause và quan sát effect qua bindings;
   ô `UNBOUND` nếu có sẽ ghi lý do tường minh, không bị bỏ qua lặng.

10. Mở file `examples/crusher-sequence/io/ce-profile.yaml` bằng
    trình soạn thảo và đọc từng dòng — đây là profile dạy VCS cách
    đọc file Excel `io/CE_matrix.xlsx`, sheet `C&E`:

    ```yaml
    name: crusher-sequence
    file: CE_matrix.xlsx
    sheet: C&E
    orientation: causesInRows
    causeColumns:
      id: "No."
      tag: "Tag"
      description: "Cause"
      condition: "Condition"
      delay: null
    effectHeaderRows:
      equipment: 5
      action: 6
    firstCauseRow: 7
    firstEffectColumn: "F"
    ```

    Đọc profile theo ba quy tắc rút từ lỗi import thật: **mapping là
    tên cột** — `id: "No."` nghĩa là cột tiêu đề trong Excel ghi
    đúng chữ `No.`, không phải tên trường nội bộ `id`; **defaults là
    giá trị thật** — số hàng/cột ở đây (`5`, `6`, `7`, `"F"`) là vị
    trí thật trong file mẫu, điền placeholder sẽ parse sai lặng;
    `delay: null` nghĩa là không có cột delay riêng, delay nằm trong
    ký hiệu `●5`/`●10` của từng ô. `orientation: causesInRows` chốt
    hàng là cause, cột là effect; file transposed phải khai ngược
    lại thay vì để parser đoán.

    Xem trước import mà không ghi đè bản normalized:

    ```sh
    pnpm vcs ce import examples/crusher-sequence/io/CE_matrix.xlsx --profile examples/crusher-sequence/io/ce-profile.yaml --report
    ```

    Phải thấy `Ma trận C&E: 20 cause · 9 effect · 70 cell · 0 lỗi ·
    0 cảnh báo · 0 info` và
    `Diff: +0 thêm · -0 xóa · 0 đổi · 99 không đổi · 0 bỏ qua (manual)`
    — file Excel và bản normalized hiện tại khớp nhau hoàn toàn
    (99 = 20 cause + 9 effect + 70 cell). Lệnh `--report` ghi hai
    file báo cáo `reports/ce-import-<thời gian>.json/.html` trong dự
    án nhưng **không** ghi `tests/ce-matrix.normalized.yaml`; học
    trên bản sao thì cứ để báo cáo, chạy trên mẫu gốc thì xóa hai
    file báo cáo đó sau khi đọc để mẫu sạch. Trên giao diện, cùng
    việc này nằm dưới lưới ma trận: mục **Import C&E**, nút
    **Tải lên để xem trước**, xem preview/diff rồi mới **Commit** khi
    thật sự muốn ghi normalized — chương này không commit.

11. Cuộn xuống dưới lưới, bấm **Mở Bindings editor** và chỉ đọc.
    Editor này là vùng soạn thảo **Monaco YAML** sửa trực tiếp
    `bindings.yaml`, kèm hàng nút **Validate**, **Lưu**, **Gợi ý**,
    **Áp dụng gợi ý đã chấp nhận** và **Thử khởi động** (chọn thiết
    bị rồi thử start thật trên host dùng một lần). Trong bài đọc
    này: **không gõ vào vùng soạn thảo, không bấm Lưu, không bấm
    Áp dụng gợi ý đã chấp nhận, không bấm Thử khởi động** — gõ nhầm
    một ký tự rồi Lưu là ghi đè bindings của dự án đang mở. Chỉ
    được bấm **Gợi ý** để xem danh sách gợi ý bindings máy đề xuất
    (kèm số gợi ý) rồi để nguyên đó, không áp dụng. Đối chiếu nội
    dung editor với file
    `examples/crusher-sequence/tests/bindings.yaml`: phần `global`
    khai setup đóng permissive `ESTOP_OK` + bảy `STOP_<EQ>` ở giá trị
    `true`, `startOrder: [FN01, OP01, BC03, BC02, BC01, CR01, AF01]`,
    và defaults `responseWindowMs: 2000`, `toleranceMs: 500`,
    `startTimeout: 15s`. Mỗi thiết bị khai cách bấm start/stop/reset
    bằng xung 200 ms trên tag `START_/STOP_/RESET_<EQ>`, cách nhận
    biết đang chạy (`runFb == true`), đã dừng (`runCmd == false`),
    tag lỗi và danh sách permissive chặn khởi động. Đó là cầu nối
    biến ô C&E trừu tượng thành test chạy được: cause có cách kích,
    effect có cách quan sát thì ô `BOUND`.

    Cùng cơ chế gợi ý đó có ở CLI, chạy xem mà không ghi gì (mặc
    định chỉ in gợi ý ra terminal; chỉ cờ `--accept-confident` mới
    ghi `tests/bindings.yaml` — **không dùng cờ đó trong bài này**):

    ```sh
    pnpm vcs ce suggest-bindings --help
    pnpm vcs ce suggest-bindings examples/crusher-sequence
    ```

    Lệnh in YAML gợi ý từng cause/effect kèm `confidence` và lý do
    (vd `CE-001` gợi ý inject fault `vfdTrip` vào AF01, lý do
    "motor_vfd + fault → inject vfdTrip"), và dòng chốt nguyên văn:

    ```text
    suggest-bindings: 29/29 cause/effect confident · 0 chưa bind được · 7 equipment có tag lệnh
    ```

    29 = 20 cause + 9 effect đều có gợi ý tin cậy, khớp trạng thái
    70/70 ô BOUND ở bước 9. Đây là gợi ý để người kỹ sư duyệt, không
    phải bindings đã được chấp nhận: nút **Gợi ý** trong editor và
    lệnh CLI trên đều chỉ *xem*, việc áp dụng/lưu là quyết định
    riêng ở chương 13 khi sinh test. Đọc xong chuyển màn bằng menu
    trái, không lưu thay đổi nào.

## Kết quả phải thấy

Ba con số khóa của chương, ở cả giao diện lẫn CLI:
**20 cause · 9 effect · 70 cell**, tổng hợp ô
`0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN` trước khi chạy test,
`Cells: 70 BOUND · 0 UNBOUND` trong `vcs ce status`.

Bảng cause đầy đủ để đối chiếu khi đọc lưới (condition là điều kiện
kích hoạt ghi trong bản normalized):

| Cause | Tag | Condition | Mô tả | Ô có ký hiệu |
|---|---|---|---|---|
| CE-001 | `AF01` | fault | AF01 VFD trip | T: AF01 |
| CE-002 | `CR01_OVL_OK` | fault | CR01 overload | T: AF01, CR01 |
| CE-003 | `BC01_OVL_OK` | fault | BC01 overload | T: AF01, CR01, BC01 |
| CE-004 | `BC02_OVL_OK` | fault | BC02 overload | T: AF01, CR01, BC01, BC02 |
| CE-005 | `BC03_OVL_OK` | fault | BC03 overload | T: AF01, CR01, BC01, BC02, BC03 |
| CE-006 | `FN01_OVL_OK` | fault | FN01 overload | ●: AF01, CR01 · T: FN01 |
| CE-007 | `OP01_OVL_OK` | fault | OP01 overload | ●: AF01, CR01 · T: OP01 |
| CE-008 | `PS01` | low | PS01 áp dầu thấp | ●5: AF01, CR01 · I: CR01 |
| CE-009 | `BC01_PC` | active | BC01 pull-cord | ●: AF01, CR01, BC01 |
| CE-010 | `BC02_PC` | active | BC02 pull-cord | ●: AF01, CR01, BC01, BC02 |
| CE-011 | `BC03_PC` | active | BC03 pull-cord | ●: AF01, CR01, BC01, BC02, BC03 |
| CE-012 | `BC01_ZS` | low | BC01 zero-speed | ●10: AF01, CR01, BC01 |
| CE-013 | `BC02_ZS` | low | BC02 zero-speed | ●10: AF01, CR01, BC01, BC02 |
| CE-014 | `BC03_ZS` | low | BC03 zero-speed | ●10: AF01, CR01, BC01, BC02, BC03 |
| CE-015 | `LSH01` | active | BIN01 mức cao | ●: AF01 |
| CE-016 | `LSHH01` | active | BIN01 mức cao-cao | ●: AF01, CR01, BC01, BC02, BC03 |
| CE-017 | `CT01` | > 110 % | CR01 dòng > 110% | ●10: AF01, CR01 |
| CE-018 | `TT01` | > 95 °C | CR01 nhiệt vòng bi > 95 °C | ●5: AF01, CR01 |
| CE-019 | `ESTOP_OK` | false | E-stop | ●: AF01, CR01, BC01, BC02, BC03, OP01, FN01 · I: CR01, AF01 |
| CE-020 | `OP01_RUN_FB` | lostFeedback | OP01 mất feedback | ●: AF01, CR01 · T: OP01 |

Đếm ô theo hàng: 1+2+3+4+5+3+3+3+3+4+5+3+4+5+1+5+2+2+9+3 = **70**.
Mẫu hình để nhớ: overload băng tải càng ở cuối dây chuyền càng trip
nhiều thiết bị phía trước; sự cố phụ trợ FN01/OP01 trip chính nó và
dừng chuỗi nghiền bằng `●`; cảm biến analog CT01/TT01 dừng có delay
để tránh cắt oan vì nhiễu thoáng qua.

Bản normalized `tests/ce-matrix.normalized.yaml` giữ truy vết từng
phần tử về ô Excel gốc (`src: file/line/col`), ví dụ cause CE-005 ở
dòng 11 và ô CE-005→E-05 ở dòng 11 cột 10 của
`io/CE_matrix.xlsx`. Khi một ô bị tranh cãi ở FAT, bạn chỉ được
chính xác ô Excel sinh ra nó thay vì tranh luận từ trí nhớ.

## Checkpoint

- [ ] Màn **Ma trận C&E** ghi
  `Tổng hợp ô: 0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN`.
- [ ] Bạn đọc thành câu được bốn hàng CE-005, CE-015/CE-016, CE-008,
  CE-019 mà không nhìn đáp án trong bước 5–8.
- [ ] `pnpm vcs ce status examples/crusher-sequence` in
  `20 cause · 9 effect · 70 cell` và `70 BOUND · 0 UNBOUND`.
- [ ] `ce import --report` in diff `0 đổi · 99 không đổi`, và bạn
  giải thích được `causeColumns` là tên cột header thật,
  `delay: null` nghĩa là delay nằm trong ký hiệu ô.
- [ ] Bạn chỉ được trong bindings: setup permissive, `startOrder`,
  xung start/stop/reset 200 ms và biểu thức chạy/dừng của một thiết
  bị bất kỳ; bạn chạy được `vcs ce suggest-bindings` ở chế độ xem
  (dòng chốt `29/29 cause/effect confident`) và biết nút **Gợi ý**
  trong Bindings editor cũng chỉ để xem, chưa áp dụng/lưu.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Màn C&E ghi **Chưa có ma trận C&E** | Dự án chưa import/commit normalized, hoặc đang mở dự án khác crusher | Kiểm tên dự án; với bản sao học tập, import theo bước 10 rồi Commit; đừng commit đè mẫu gốc khi đang học đọc |
| Tổng hợp ô không phải 70 NOT_RUN | Đã chạy test trong phiên này, hoặc ma trận đã bị sửa/import lại | `PASS/FAIL` sau khi chạy test là đúng hành vi, chương 13 dạy đọc kết quả; muốn về trạng thái chương này thì mở bản sao sạch và chưa chạy test |
| Đọc `BC03_OVL_OK = 0` thành "không overload" | Đảo cực tính tag khỏe `*_OK` | Nhớ quy tắc chương này: `*_OK` khỏe = 1, sự cố = rớt 0; đối chiếu condition `fault`/`false` của hàng |
| Tưởng `●10` là dừng sau 10 ms | Nhầm đơn vị delay trong ký hiệu | Số sau `●` là giây: `●10` = 10 giây = `delayMs: 10000` trong normalized |
| `ce import --report` báo diff có thêm/xóa/đổi | File Excel hoặc profile đã khác bản normalized đã commit | Đọc diff từng phần tử trước khi nghĩ tới Commit; diff khác 0 trên mẫu sạch cùng commit là dấu hiệu file đã bị sửa, khôi phục mẫu rồi chạy lại |
| Ô hiện `UNBOUND` kèm lý do | Bindings thiếu cách kích cause hoặc quan sát effect cho ô đó | Đọc lý do nguyên văn, bổ sung bindings ở chương 13; UNBOUND tường minh là đúng thiết kế, ô bị bỏ qua lặng mới là lỗi |
| Không thấy mục Import C&E/Bindings editor | Chưa cuộn xuống dưới lưới ma trận | Cuộn vùng nội dung chính xuống qua hàng CE-020; hai mục này nằm dưới lưới, trước dock Problems |

## Vì sao bước này tồn tại

Ma trận C&E là nơi ý đồ an toàn của quá trình được viết thành cam kết
kiểm chứng được. Chương 13 sinh test tự động từ đúng 70 ô này: đọc
sai một ký hiệu hay đảo cực tính một tag `*_OK` là sinh test sai và
kết luận FAT sai theo. Đọc ma trận thành câu, đối chiếu số đếm bằng
CLI và hiểu profile import trước khi sinh test giúp bạn phát hiện lỗi
dữ liệu ở chặng rẻ nhất — trên giấy — thay vì khi test đỏ hàng loạt
hoặc tệ hơn, khi dây chuyền thật dừng không đúng ý đồ.

## Bài tập

1. Không nhìn bảng đáp án, đọc hàng **CE-011 — BC03 pull-cord** trên
   lưới: thiết bị nào dừng, ký hiệu gì, thiết bị nào không bị ràng
   buộc?
2. Hàng **CE-017 — CT01 dòng > 110%**: delay bao nhiêu, dừng thiết
   bị nào, vì sao hàng analog này có delay còn hàng pull-cord thì
   không?
3. Đếm số ô có ký hiệu của hàng CE-019 và của toàn ma trận bằng cách
   cộng theo hàng trong bảng cause. Hai số phải là bao nhiêu?

**Đáp án/kết quả kỳ vọng:** (1) `●` ở AF01, CR01, BC01, BC02, BC03;
OP01, FN01 và hai cột inhibit là `—`. (2) `●10` = dừng AF01 và CR01
sau 10 giây; delay lọc nhiễu dòng thoáng qua, còn pull-cord là lệnh
dừng an toàn do người kéo nên tác động ngay. (3) CE-019 có 9 ô; toàn
ma trận 70 ô. Lệch số thì đối chiếu lại bảng cause và dòng
`70 cell` của `vcs ce status` trước khi đi chương 13.
