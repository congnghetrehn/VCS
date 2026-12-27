# Chương 3 — Nguồn dữ liệu và import IO list: dữ liệu vào có kiểm soát

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 45–60 phút · Tiên
> quyết: chương 2 (workspace đang serve, dự án sân tập
> `tutorial-import` đã tạo, crusher mở lại được) · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader) từ server thật phục vụ
> bản sao crusher-sequence, chụp 2026-12-25; chú thích đánh số trong
> caption khớp số bước.

## Bạn sẽ làm được gì

Bạn đọc được sổ **nguồn dữ liệu** của crusher, lọc 63 tag ở màn IO
(gồm đúng 22 tag chưa gán thiết bị), và import trọn một IO list mẫu
3 dòng vào dự án sân tập bằng wizard 5 bước: xem trước → mapping cột
→ kiểm tra diagnostic → diff → commit, hiểu rõ mapping là **tên cột**
còn defaults là **giá trị thật**. Bạn không import vào crusher mẫu;
mọi ghi dữ liệu của chương này nằm trong `tutorial-import`.

## Khái niệm trong 5 phút

Chặng đầu của workflow là **dữ liệu**: IO list, C&E matrix, export
TIA, danh sách motor/instrument, tag SCADA. VCS giữ hai lớp:

- **Sổ nguồn dữ liệu** (màn **Dữ liệu → Nguồn dữ liệu**): đăng ký
  file gốc đã chép vào dự án (`sources/files/`), loại nguồn, dấu vết
  lần import/reimport. File nguồn có thể chứa dữ liệu khách hàng nên
  màn hình bắt xác nhận chép vào dự án và giới hạn 50MB — chỉ thêm
  file được phép lưu trong dự án.
- **Dữ liệu đã chuẩn hóa trong dự án**: `tags/tags.yaml` là sự thật
  mô phỏng dùng; import là đường đưa file ngoài thành sự thật đó qua
  xem trước/mapping/kiểm tra/diff, không ghi thẳng mù.

Hai câu phải thuộc khi import (bài học từ lỗi thật của sản phẩm):
**mapping trỏ tên cột header trong file** (vd field `tag` ← cột
`Tag`), còn **defaults là giá trị thật** sẽ điền cho bản ghi thiếu
(vd controller mặc định `PLC1`) — điền tên cột vào ô defaults hoặc
giá trị vào ô mapping đều cho kết quả sai mà trông có vẻ chạy.
Diagnostic import có mã (`IO-E001`, `IO-W001`…): **error là dừng**,
warning phải đọc hiểu trước khi commit; diff trước commit cho biết
thêm/xóa/đổi bao nhiêu tag — xóa ngoài dự kiến là tín hiệu dừng thứ
hai.

Giới hạn bằng chứng: IO list trong chương là file tổng hợp 3 dòng
của bộ training (`training-data/ch03/io-list-mau.csv`; học bằng mã
nguồn thì file ở `docs/tutorial/training-data/ch03/io-list-mau.csv`).
IO list/C&E thật của dự án bạn chờ dữ liệu thật (X-002/X-004) — quy
trình giữ nguyên, số dòng/diagnostic sẽ khác.

## Làm theo từng bước

Mở crusher trước (kiểm thanh trạng thái `Dự án: Crusher Sequence`,
`Problems: 0 error · 30 warning`).

1. Menu trái nhóm **Thiết kế & dữ liệu** → **Dữ liệu** (route
   `/p/crusher-sequence/data/sources`). Màn **Nguồn
   dữ liệu — crusher-sequence** hiện: khối **Gợi ý đăng ký từ dự án
   cũ** ghi `C&E matrix (legacy) — io/ce-profile.yaml (SRC-W003)`
   kèm nút **Đăng ký một bấm**; form **Thêm nguồn** với **Loại
   nguồn** (`io-list`, `ce-matrix`, `tia-export`, `motor-list`,
   `instrument-list`, `scada-tags`), **Tên nguồn**, **File nguồn
   (≤50MB)**, ô xác nhận **Tôi xác nhận chép file vào dự án**, nút
   **Tải lên vào dự án**; và dòng **Chưa có nguồn nào trong sổ**.
   Crusher mẫu chưa đăng ký nguồn nào — gợi ý SRC-W003 là vì dự án
   có sẵn `io/ce-profile.yaml` kiểu cũ. **Không bấm Đăng ký một
   bấm** ở chương này (đó là ghi vào dự án mẫu); chỉ đọc để biết sổ
   nguồn sống ở đâu. Link **Intake archive PLC** trên màn này dẫn
   sang chương 7.

   ![Màn Nguồn dữ liệu crusher: gợi ý đăng ký C&E matrix legacy SRC-W003, form Thêm nguồn với loại nguồn và xác nhận chép file, dòng Chưa có nguồn nào trong sổ](assets/ch03/data-sources.png)

   *Hình 3.1 — (1) Sổ nguồn dữ liệu của crusher: gợi ý đăng ký một
   bấm từ io/ce-profile.yaml, form Thêm nguồn bắt xác nhận chép
   file vào dự án, sổ đang trống.*

2. Sang màn tag/IO: menu **Dữ liệu** mở hub dữ liệu, hoặc nhấn
   Ctrl+K gõ `ESTOP_OK` rồi chọn dòng tag để nhảy tới màn IO (cơ chế
   tìm nội dung dự án của chương 1). Màn IO là màn legacy trong khung
   mới, hàng tab dạng segmented trên cùng: **Tags, PLC, Import, TIA
   Import, Plant, Test, C&E, Comms, HMI** — tab đang chọn nền trắng
   chữ xanh, quét mắt là biết đang ở màn nào. Ở tab **Tags** đọc
   hàng lọc: **Tất cả
   controller** (PLC1), **Tất cả vùng** (I/Q), **Tất cả loại**
   (Bool/Int), **Tất cả thiết bị**, ô **Nhóm theo thiết bị**, nút
   **Xuất CSV**, **Làm mới**, nút **Mật độ Gọn/Vừa** (mặc định Vừa;
   Gọn khi muốn thấy nhiều hàng), và chip số đếm **Tags: 63 / 63
   tag**. Cột bảng:
   Tên, Kiểu, Vùng, Địa chỉ, Controller, Mô tả, Thiết bị, Vai trò,
   **Dùng ở** (số nơi tham chiếu tag), Giá trị. Dòng đầu là `PS01`
   Bool I `%I0.0` giá trị FALSE; dòng ghi chú dưới thanh lọc nhắc
   equipment/role đọc từ file trên đĩa — sim đang chạy có thể dùng
   bản cũ sau commit chưa khởi động lại (nhớ câu này ở bước 9).

   ![Màn IO tab Tags của crusher: tab segmented Tags đang chọn, hàng lọc controller vùng loại thiết bị, nút Mật độ Gọn Vừa, chip 63 trên 63 tag, bảng tag header dính với cột Dùng ở và Giá trị, dòng PS01 đầu tiên](assets/ch03/data-io.png)

   *Hình 3.2 — (2) Màn IO legacy trong khung mới: 63/63 tag, lọc
   theo controller/vùng/loại/thiết bị, cột Dùng ở cho biết tag được
   tham chiếu bao nhiêu nơi.*

3. Ở ô lọc thiết bị chọn **Chưa gán**: số đếm rút còn **22 / 63
   tag**. Đó là 21 tag lệnh `START_/STOP_/RESET_<EQ>` của 7 thiết bị
   cộng `ESTOP_OK` — đúng nhóm đứng sau 23 cảnh báo `CON-W006` của
   chương 1 (cảnh báo thứ 23 là thiết bị `BIN01` không có tín hiệu,
   không phải tag nên không nằm trong lọc này). Tag chưa gán không
   tự nó là lỗi: tag lệnh cố ý không thuộc một thiết bị. Chọn lại
   **Tất cả thiết bị** để trả 63/63. Lọc thêm theo vùng **Q** hoặc
   loại **Int** để thấy số đếm đổi, rồi trả lọc về Tất cả.

4. Chuyển sang sân tập: ô chọn dự án trên thanh trên chọn
   **Tutorial Import** (kiểm thanh trạng thái đổi tên dự án,
   Problems `0 error · 0 warning`). Vào tab **Import** của hub dữ
   liệu (route `/p/tutorial-import/data/import`). Wizard **Import
   I/O list** có thanh bước 5 vòng số: **Tải file & chọn sheet**,
   **Header & xem trước**, **Mapping cột**, **Kiểm tra**, **Diff &
   Commit** — bước xong vòng xanh dấu ✓, bước hiện tại vòng xanh
   đậm, bước sắp tới vòng rỗng mờ. Thanh hành động dính đáy màn:
   nút chính duy nhất ghi luôn bước đích (vd **Tiếp tục: Kiểm tra**),
   **Quay lại** ở trái, **Hủy phiên import** viền đỏ tách hẳn sang
   phải. Màn bước 1 có ô chọn file (.xlsx hoặc .csv, tối đa
   20 MB), ghi chú "File chỉ tải lên server, không parse ở trình
   duyệt", và link **Tải template IO list (.xlsx)** — template thật
   của repo là `templates/io-list-template.xlsx`, trong bộ kit nằm
   ở `app/templates/`.

   ![Wizard Import I/O list bước 1 trên crusher: tab segmented Import đang chọn, thanh bước năm vòng số, thẻ Tải file chọn sheet với ô chọn file xlsx csv tối đa 20 MB, link tải template, thanh dính đáy nút Tiếp tục Header xem trước và Hủy phiên import viền đỏ](assets/ch03/data-import.png)

   *Hình 3.3 — (4) Wizard import 5 bước (ảnh chụp trên crusher;
   bạn thao tác trên tutorial-import nên tên dự án trên thanh trạng
   thái khác, bố cục và nhãn giữ nguyên).*

5. Chọn file `training-data/ch03/io-list-mau.csv` (kit) hoặc
   `docs/tutorial/training-data/ch03/io-list-mau.csv` (mã nguồn).
   Tên file hiện thành chip cạnh ô chọn; bấm **Tiếp tục: Header &
   xem trước**. Bước 2 phải ghi:
   **Dòng header: 1 · Dòng dữ liệu đầu: 2 · Tổng số dòng dữ liệu:
   3**, cột `Tag, Description, Signal Type, Address, Equipment,
   Controller`, và bảng xem trước 3 dòng: `TT02` AI `%IW14`,
   `LSH02` DI `%I0.6`, `START_TT02` DI `%I5.4`, cột Equipment
   trống cả ba dòng, Controller `PLC1`. Xem trước sai dòng/cột thì
   dừng ở đây — mapping ở bước sau không cứu được file đọc sai
   header.

6. Bấm **Tiếp tục: Mapping cột** sang bước 3. Thẻ **Mapping cột**
   có bảng cột **Field**, **Cột**, **Gợi ý**, **Độ tin cậy** với đủ
   **14 field** cố định của VCS: sáu field `tag`, `description`,
   `signalType`, `address`, `equipment`, `controller` được gợi ý
   đúng cột cùng tên header với độ tin cậy **high**, tám field còn
   lại (`engMin`, `engMax`, `unit`, `polarity`, `rack`, `slot`,
   `channel`, `module`) hiện **(không gán)** vì file mẫu không có
   cột đó — hàng không biến mất, bạn gán tay được khi file có cột
   tương ứng, và bỏ gán một field rồi **Áp dụng mapping** thì hàng
   vẫn còn với ô chọn rỗng để gán lại. Đọc kỹ một dòng: field
   `tag` ← cột `Tag` — đây là **tên cột trong file**, không phải
   giá trị. Nếu file của bạn dùng header khác (vd `Tag Name`), bạn
   đổi ô Cột sang đúng tên header đó rồi bấm **Áp dụng mapping**
   trong thẻ: chừng nào mapping đã đổi mà chưa áp dụng, nút
   **Tiếp tục: Kiểm tra** bị khóa kèm dòng nhắc **Mapping đã đổi
   nhưng chưa áp dụng** ngay cạnh nút, để bước Kiểm tra không chạy
   trên mapping cũ. Defaults (giá trị điền khi bản ghi thiếu, vd
   controller `PLC1`) là chuyện khác và phải là giá trị thật. Độ
   tin cậy hiện thành badge xanh **✓ high** (medium vàng, low đỏ).
   Giữ nguyên gợi ý, bấm **Tiếp tục: Kiểm tra** ở thanh dính đáy.

7. Bước 4 **Kiểm tra** phải ghi **Lỗi: 0 · Cảnh báo: 1 · Thông tin:
   0**, một dòng `warning IO-W001` ở dòng 2: "tín hiệu analog
   'TT02' thiếu engMin/engMax". Đọc hiểu: TT02 là AI nhưng file
   không có cột dải đo Range Lo/Range Hi nên tag analog thiếu thang
   eng — cảnh báo đúng, không chặn commit, nhưng dự án thật phải bổ
   sung dải đo trước khi dùng giá trị eng để kết luận. Bấm **Tiếp
   tục: Diff & Commit**.

8. Bước 5 **Diff & Commit** phải ghi **Thêm: 3 · Xóa: 2 · Đổi: 0 ·
   Không đổi: 0**: thêm `LSH02`, `START_TT02`, `TT02`; xóa
   `BTN_START`, `LAMP_RUN`. Hai tag bị xóa là tag demo loopback của
   wizard chương 2 — import thay toàn bộ danh sách tag theo file,
   nên diff xóa là **đúng kỳ vọng ở sân tập này** và là tín hiệu
   dừng ở dự án thật nếu bạn không chủ ý thay toàn bộ. Đối chiếu
   diff khớp ý định rồi mới bấm **Commit**.

9. Sau commit màn hình ghi **Đã commit** và liệt kê file đã ghi:
   `tags/tags.yaml`, `io/io-list.normalized.csv`,
   `io/import-profile.yaml`, `reports/import-<thời-gian>.json` và
   `.html`, kèm câu **Đã ghi file — khởi động lại server để sim
   nhận tags/thiết bị mới**. Đọc đúng câu đó: file trên đĩa đã đổi,
   sim đang chạy vẫn giữ bản cũ trong bộ nhớ tới khi khởi động lại
   server/mở lại dự án. Đây là lý do ghi chú ở màn IO bước 2 tồn
   tại. Kiểm dock Problems của tutorial-import sau commit: kỳ vọng
   **0 error · 0 warning**. Profile nguồn vừa ghi
   (`sources/profiles/io-list-mau.yaml`) có khối `mapping:` trỏ
   **tên cột** header (`tag: Tag`, `equipment: Equipment`,
   `controller: Controller`) — bộ quét tham chiếu phân loại đúng
   file này là hồ sơ import nên không đọc tên cột thành tham chiếu
   tag/equipment/controller treo; chỉ `defaults:` (giá trị thật áp
   khi import) mới bị quét, treo là `REF-E001` thật. Vì vậy đừng
   bao giờ tạo tag/equipment/controller mang tên `Tag`/
   `Equipment`/`Controller` để "dập" một `REF-E001` nào — thấy
   `REF-E001` trỏ vào `mapping:` của profile là dấu hiệu đang chạy
   bản cũ hoặc dữ liệu đã lệch, còn `REF-E001` trỏ chương trình/
   layout/comms là tham chiếu treo thật: dừng và sửa dữ liệu.
   Thêm một mốc nữa phải biết trước: khi bạn khởi
   động lại server/mở lại tutorial-import theo câu nhắc sau
   commit, dock thành **1 error** —
   `SIM-E001` "controller 'PLC1' lỗi khi khởi tạo —
   LoopbackController.init: loopback.in: tag 'BTN_START' không tồn
   tại". Cái thứ tư này là hệ quả đúng của diff bước 5: import đã
   xóa `BTN_START`/`LAMP_RUN` mà controller demo-loopback của
   wizard chương 2 còn trỏ tới hai tag đó. Ở sân tập, dọn bằng
   cách sửa `vcs.project.yaml` của tutorial-import: giữ controller
   `PLC1` (ba tag mới đều thuộc PLC1 — xóa cả controller sẽ sinh
   `PRJ-E005` controller không tồn tại cho từng tag) nhưng trong
   khối `config:` của PLC1, đổi block YAML
   `loopback:` / `- in: BTN_START` / `out: LAMP_RUN` (wizard ghi
   dạng block nhiều dòng, không phải flow một dòng) thành
   `loopback: []`, rồi mở lại dự án: `SIM-E001` hết, dock về
   **0 error · 0 warning**. Ở dự án thật, bài học là import
   xóa tag thì phải rà mọi cấu hình còn trỏ tag đó (controller,
   layout, comms) trong cùng một thay đổi — diff xóa ở bước 5 là
   nơi nhìn thấy trước việc này.

10. Bài phụ CLI song song — sổ nguồn bằng lệnh (terminal thứ hai,
    từ thư mục mã nguồn; đường kit bỏ qua phần CLI, làm trên UI ở
    bước 1). Wizard bước 5–9 đã tự đăng ký nguồn `io-list-mau`
    vào sổ khi commit; bài phụ này đăng ký **cùng file** dưới tên
    thứ hai để bạn thấy đủ vòng đời nguồn mà không đổi dữ liệu tag
    (diff sẽ là không đổi). Đường dẫn dự án theo workspace chương
    2 (`vcs-workspace/tutorial-import`); bạn serve workspace ở
    thư mục khác thì thay tiền tố tương ứng:

    ```sh
    pnpm vcs import-io docs/tutorial/training-data/ch03/io-list-mau.csv
    pnpm vcs data sources list vcs-workspace/crusher-sequence
    pnpm vcs data sources list vcs-workspace/tutorial-import
    pnpm vcs data sources add vcs-workspace/tutorial-import io-list docs/tutorial/training-data/ch03/io-list-mau.csv --name "IO list mau tutorial"
    pnpm vcs data sources import vcs-workspace/tutorial-import io-list-mau-tutorial --dry-run
    pnpm vcs data sources import vcs-workspace/tutorial-import io-list-mau-tutorial
    pnpm vcs data sources import vcs-workspace/tutorial-import io-list-mau-tutorial --yes
    pnpm vcs data sources reimport vcs-workspace/tutorial-import io-list-mau-tutorial --dry-run
    pnpm vcs data sources reimport vcs-workspace/tutorial-import io-list-mau-tutorial --yes
    ```

    Đọc kết quả từng lệnh: `import-io` in lưới 4 dòng, header dòng
    1, 3 bản ghi, mapping 6 field đều `high` và preview 3 bản ghi —
    cùng sự thật wizard hiện, nhưng CLI preview **không** chạy kiểm
    tra diagnostic của bước 4 và không ghi file khi thiếu
    `--commit`. `data sources list` trên crusher in gợi ý legacy
    `ce-matrix từ io/ce-profile.yaml (SRC-W003)` và `Chưa có nguồn
    nào trong sổ.` — khớp màn hình bước 1; trên tutorial-import nó
    in một dòng `io-list-mau  io-list  imported  …` là nguồn wizard
    đã đăng ký. `data sources add` **chép file vào dự án**
    (`sources/files/io-list-mau-tutorial-<hash8>.csv`, giới hạn
    50MB) + ghi sổ trạng thái `new` + audit — đây là thao tác ghi
    file thật, chỉ thêm file được phép lưu trong dự án như cảnh
    báo ở bước 1; id nguồn sinh từ `--name`
    (`io-list-mau-tutorial`). `data sources import … --dry-run`
    chỉ xem trước: cảnh báo `IO-W001` TT02 thiếu engMin/engMax và
    diff `{"added":0,"changed":0,"removed":0,"unchanged":3,"keptManual":0}` (tag
    đã import bằng wizard nên không đổi), **không ghi gì**. Bỏ
    `--dry-run` mà cũng không có `--yes` thì lệnh in cùng diff rồi
    dừng `chưa ghi — thêm --yes để commit` với **exit 3** — cổng
    xác nhận tường minh, không commit lặng. Thêm `--yes` mới commit
    một giao dịch + audit (`Đã import nguồn
    'io-list-mau-tutorial' + ghi audit.`). `data sources reimport`
    là đường nạp lại nguồn **đã** import khi file gốc đổi bản mới:
    cùng cơ chế diff/`--dry-run`/`--yes`, audit ghi
    `source.reimported`; ở đây file không đổi nên diff vẫn
    `unchanged:3` và dòng chốt `Đã reimport nguồn … + ghi audit.`
    Sau bài phụ, `data sources list` tutorial-import có hai dòng
    `imported` (`io-list-mau` của wizard và `io-list-mau-tutorial`
    của CLI) — hai sổ ghi cùng một file là hệ quả cố ý của bài
    phụ, dự án thật chỉ đăng ký mỗi file một nguồn. Nguồn thứ hai
    có profile riêng (`sources/profiles/io-list-mau-tutorial.yaml`)
    nhưng mapping tên cột của cả hai profile đều không sinh
    `REF-E001`: mở lại dự án dock vẫn **0 error** (cộng 1
    `SIM-E001` loopback nếu bạn chưa dọn `loopback: []` ở bước
    9). Hai sổ ghi cùng một file vẫn là việc không nên làm ở dự án
    thật — mỗi file đúng một nguồn để lần reimport sau không mơ hồ
    profile nào là chuẩn.

11. Mở lại crusher (ô chọn dự án), kiểm `Problems: 0 error · 30
    warning` nguyên vẹn. Toàn bộ ghi dữ liệu của chương nằm trong
    `tutorial-import`; crusher mẫu không đổi một file nào.

> **Cảnh báo bằng chứng:** import commit ghi đè `tags/tags.yaml` của
> dự án đang mở. Trước khi bấm Commit ở bất kỳ dự án nào ngoài sân
> tập, đọc diff xóa/đổi từng dòng và chắc chắn bạn đang ở đúng dự
> án (tên trên thanh trạng thái). File nguồn chứa dữ liệu khách hàng
> chỉ đăng ký vào sổ nguồn khi được phép lưu trong dự án.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Sổ nguồn crusher | Gợi ý `C&E matrix (legacy) — io/ce-profile.yaml (SRC-W003)`, **Chưa có nguồn nào trong sổ** |
| Màn IO crusher | **63 / 63 tag**; lọc Chưa gán còn **22 / 63 tag** |
| Import bước 2 | Header dòng 1, dữ liệu từ dòng 2, **3** dòng dữ liệu |
| Import bước 3 | Bảng đủ 14 field; 6 field mapping gợi ý **high** đúng tên cột header, 8 field còn lại **(không gán)** |
| Import bước 4 | **Lỗi: 0 · Cảnh báo: 1** — `IO-W001` dòng 2, TT02 thiếu engMin/engMax |
| Import bước 5 | **Thêm: 3 · Xóa: 2 · Đổi: 0 · Không đổi: 0** (xóa BTN_START, LAMP_RUN) |
| Sau commit | **Đã commit**, 5 file đã ghi gồm `tags/tags.yaml` + normalized CSV + import-profile + report json/html, câu nhắc khởi động lại server; dock Problems ngay sau commit **0 error · 0 warning** (mapping tên cột trong `sources/profiles/io-list-mau.yaml` không sinh `REF-E001`); mở lại dự án hiện 1 `SIM-E001` loopback BTN_START, dọn `loopback: []` thì về 0/0 |
| CLI | `import-io` preview 3 bản ghi mapping high; `data sources list` crusher in SRC-W003 + sổ trống, tutorial-import in nguồn `io-list-mau` imported; `data sources add` chép file + trạng thái `new`; `data sources import --dry-run` diff unchanged 3 không ghi, thiếu `--yes` exit 3 chưa ghi, `--yes` commit + audit; `data sources reimport` diff unchanged 3 + audit reimported |

## Checkpoint

- [ ] Bạn lọc được 22/63 tag chưa gán và giải thích vì sao chúng
  chưa gán mà không phải lỗi dữ liệu.
- [ ] Import trọn wizard vào tutorial-import với đúng số ở bảng kết
  quả, đặc biệt diff Thêm 3/Xóa 2 đọc trước khi commit.
- [ ] Bạn phân biệt được mapping (tên cột) với defaults (giá trị
  thật) bằng một ví dụ từ file mẫu.
- [ ] Crusher mở lại vẫn 0 error/30 warning; bạn nêu được vì sao sim
  chưa nhận tag mới ngay sau commit.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Bước 2 xem trước 0 dòng hoặc cột lạ | File không có header ở dòng 1, hoặc chọn nhầm file/template trống | Kiểm file là `io-list-mau.csv` 4 dòng; template Excel trống cho 0 bản ghi là đúng — template để điền, không phải dữ liệu mẫu |
| Mapping gợi ý không phải high / field không gán | Header file khác synonym hệ thống biết | Đổi ô **Cột** sang đúng tên header trong file của bạn; đừng gõ giá trị mẫu vào ô mapping |
| Bước 4 có error (vd `IO-E001` trùng tag, `IO-E010` địa chỉ không hợp lệ) | File có dòng lỗi thật | Dừng, sửa file nguồn rồi import lại từ bước 1; error không commit được một cách an toàn — bài tập cuối chương luyện đúng tình huống này |
| Diff xóa nhiều tag ngoài dự kiến | Import thay toàn bộ danh sách tag theo file; bạn đang ở dự án thật hoặc file thiếu dòng | **Không commit.** Kiểm tên dự án trên thanh trạng thái và tính đầy đủ của file; diff là cổng kiểm cuối trước khi ghi |
| Sau commit dock có `REF-E001` trỏ `sources/profiles/io-list-mau.yaml`, hoặc mở lại có error ngoài `SIM-E001` loopback | Mapping tên cột trong profile nguồn không còn sinh `REF-E001` ở bản hiện hành — `REF-E001` trỏ `mapping:` nghĩa là đang chạy bản cũ hoặc profile đã bị sửa thành giá trị thật treo (vd `defaults:` trỏ equipment không tồn tại). `SIM-E001`: controller demo-loopback còn trỏ `BTN_START` đã bị import xóa — hệ quả đúng của diff | Kiểm phiên bản/commit đang chạy và đọc nguyên văn file/dòng của từng `REF-E001`; **không** tạo tag/equipment/controller tên `Tag`/`Equipment`/`Controller` để dập lỗi. `SIM-E001` loopback dọn bằng `loopback: []` trong `vcs.project.yaml` (giữ controller PLC1) rồi mở lại, dock về 0/0. REF-E001 trỏ file khác (chương trình, layout, comms) là tham chiếu treo thật — dừng và sửa dữ liệu |
| Commit xong màn IO vẫn thấy tag cũ | Sim/server chưa nạp lại file trên đĩa | Khởi động lại server hoặc mở lại dự án theo câu nhắc sau commit; kiểm `tags/tags.yaml` trên đĩa đã đổi chưa trước khi kết luận import hỏng |
| Nút Thêm nguồn/Tải lên bị mờ | Vai trò hiện tại chỉ xem; engineer mới thêm/commit/xóa nguồn (server ép quyền) | Học bằng vai engineer trên localhost như chương 1; vai trò/token học sâu ở chương 6/21 |

## Vì sao bước này tồn tại

Mọi kết luận mô phỏng đều đứng trên danh sách tag. IO list sai một
địa chỉ, thiếu một dải đo, hoặc import đè mất tag đang dùng thì
chương trình PLC "đúng" vẫn cho kết luận sai — và sai im lặng. Sổ
nguồn + xem trước/mapping/diagnostic/diff là hàng rào biến file
Excel của dự án thành dữ liệu kiểm chứng được: biết file nào sinh ra
tag nào, lần import nào xóa gì, cảnh báo nào đã được đọc hiểu trước
khi commit. FAT thật truy vết đúng chuỗi này.

## Bài tập

1. Import `training-data/ch03/io-list-loi.csv` vào tutorial-import
   nhưng **dừng ở bước 4 Kiểm tra, không commit**. Ghi lại số
   lỗi/cảnh báo và từng mã diagnostic kèm dòng. Sau đó bấm **Hủy
   phiên import**.
2. Mở `templates/io-list-template.xlsx` bằng CLI
   `pnpm vcs import-io templates/io-list-template.xlsx` và ghi số
   bản ghi + số field mapping được gợi ý.

**Đáp án/kết quả kỳ vọng:** (1) **Lỗi: 2 · Cảnh báo: 2** —
`IO-E001` dòng 3 tag `TT02` trùng dòng 2, `IO-E010` dòng 4 địa chỉ
không hợp lệ `XYZ`, `IO-W001` ×2 ở dòng 2 và 3 (TT02 analog thiếu
engMin/engMax). Tên `BAD TAG` có dấu cách được chuẩn hóa thành
`BAD_TAG` trong diff — một lý do nữa để đọc diff trước commit.
(2) Template: lưới 1 dòng, **0 bản ghi**, mapping **14 field** gợi ý
high (Tag, Description, Signal Type, Address, Equipment,
Controller, Range Lo, Range Hi, Unit, Polarity, Rack, Slot,
Channel, Module).
