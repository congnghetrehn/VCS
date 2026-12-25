# Chương 2 — Project, workspace và baseline: tổ chức nhiều dự án

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 30–40 phút · Tiên quyết: chương 1,
> server đang chạy được (mã nguồn hoặc kit) · Phiên bản app `0.1.0`,
> commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm
> số liệu 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader) từ server thật phục vụ
> workspace bản sao gồm crusher-sequence + hello-tags +
> motor-interlock, chụp 2026-12-25; chú thích đánh số trong caption
> khớp số bước.

## Bạn sẽ làm được gì

Bạn phân biệt được **project** (một dự án VCS), **workspace** (thư mục
chứa nhiều project) và **baseline** (mốc đóng băng để so sánh/nghiệm
thu). Bạn serve một workspace, mở/đổi dự án, tạo dự án mới bằng
wizard 5 bước (dự án `tutorial-import` dùng tiếp ở chương 3), và đọc
đúng trạng thái baseline hiện tại của crusher: **Chưa có baseline
hiện hành**. Chương này chưa tạo baseline thật cho crusher — đóng
baseline là việc của chương 14/16 sau khi có gate xanh; ở đây bạn chỉ
học chỗ nó sống và vì sao chưa bấm.

## Khái niệm trong 5 phút

Chương 1 bạn serve trực tiếp một thư mục dự án
(`examples/crusher-sequence`) nên màn Dự án báo "Đang serve trực tiếp
một dự án: tạo/nhân bản/lưu trữ/xóa/nhập cần serve thư mục
workspace". Serve một **workspace** — thư mục cha chứa nhiều thư mục
project, mỗi project có `vcs.project.yaml` ở gốc — thì các thao tác
quản lý đó mở khóa. Tại một thời điểm server chỉ **mở một dự án**;
mọi màn hình theo dự án (route `/p/<id>/…`) thao tác trên dự án đang
mở đó. Đổi dự án ở ô chọn trên thanh trên hoặc nút **Mở** trên thẻ
dự án.

**Baseline** là ảnh chụp có khóa của định nghĩa dự án tại một mốc
(nhãn duy nhất + ghi chú + hash nội dung), dùng để trả lời "bản đang
chạy khác bản đã nghiệm thu ở đâu". Banner **Chưa có baseline hiện
hành** kèm nút **Tạo baseline mới** xuất hiện trên mọi màn hình khi
dự án chưa có baseline; bấm nút đó đi tới màn baseline của nhóm Kiểm
chứng & nghiệm thu, nơi ghi rõ "Chưa có baseline nào — chạy Run gate
xanh rồi tạo baseline đầu tiên". Tạo baseline trước khi có bằng chứng
kiểm chứng là đóng băng một trạng thái chưa biết đúng sai — tutorial
để việc này tới chương 16.

Giới hạn bằng chứng của chương: tạo/nhân bản/lưu trữ dự án là thao
tác quản lý file trong workspace của bạn, không phải bằng chứng FAT.
Wizard tạo dự án chỉ chọn controller **demo-loopback** hoặc
**không controller** và chưa bật pack ngay khi tạo — đúng như chữ
trên wizard ghi: controller thật (SoftPlc/PLCSIM/S7/OPC UA/Modbus)
cấu hình sau khi tạo dự án ở các mục **Controller** trong menu trái
(chương 6), pack dữ liệu cài/bật sau ở mục **Thư viện** (Library
Manager, chương 4).

## Làm theo từng bước

Đường mã nguồn: dừng server chương 1 (Ctrl+C), chuẩn bị một thư mục
workspace bản sao để không sửa `examples/` gốc — chép ba thư mục
`examples/crusher-sequence`, `examples/hello-tags`,
`examples/motor-interlock` vào một thư mục mới, ví dụ
`vcs-workspace/` cạnh mã nguồn. Đường kit: dừng server cũ rồi
double-click `chay-workspace.bat` (workspace trống trong kit; các
thẻ dự án mẫu sẽ không có sẵn, bạn tạo dự án ở bước 4 rồi mở crusher
bằng `chay-crusher.bat` khi cần tuyến chính). Đường kit bỏ qua
bước 1–3 và 7 (không thẻ mẫu/crusher trong workspace trống để mở
hay quay lại): làm bước 4–6 tạo `tutorial-import`, rồi bước 8 đọc
baseline trên chính `tutorial-import` (banner/màn baseline của dự
án đó, bỏ phần CLI song song của bước 8).

1. Chạy server phục vụ workspace (mã nguồn):

   ```sh
   pnpm vcs serve vcs-workspace --no-comms
   ```

   Chờ dòng sẵn sàng nguyên văn dạng
   `vcs 0.1.0 server đang chạy tại http://127.0.0.1:4170/ (workspace: vcs-workspace, 3 dự án, chưa mở dự án)`
   rồi mở `http://127.0.0.1:4170/`. Khác chương 1 ở hai điểm: dòng
   sẵn sàng ghi **workspace + số dự án + chưa mở dự án**, và màn Dự
   án không còn thông báo khóa quản lý.

2. Ở màn **Dự án — vcs-workspace**, đọc ba thẻ **Crusher Sequence**
   (`crusher-sequence`), **Hello Tags** (`hello-tags`), **Motor
   Interlock** (`motor-interlock`). Mỗi thẻ có hàng nút **Mở**,
   **Ghim**, **Đổi tên**, **Nhân bản**, **Xuất zip**, **Lưu trữ**.
   Thanh công cụ trên cùng có ô **Tìm dự án theo tên/id…**, bộ lọc
   **Tất cả / Đã ghim / Đã lưu trữ / Không hợp lệ**, nút **Nhập zip**
   và **Tạo dự án**. Thẻ nào đang mở sẽ ghi **Đang mở**; mới serve
   workspace thì chưa thẻ nào có nhãn đó.

   ![Màn Dự án của workspace ba dự án mẫu: thẻ Crusher Sequence ghi Đang mở, Hello Tags và Motor Interlock, mỗi thẻ có nút Mở Ghim Đổi tên Nhân bản Xuất zip Lưu trữ, thanh tìm kiếm và bộ lọc phía trên](assets/ch02/projects-workspace.png)

   *Hình 2.1 — (2) Màn Dự án khi serve workspace: ba thẻ dự án mẫu,
   thẻ đang mở ghi Đang mở (ảnh chụp sau khi đã mở crusher ở bước
   3), hàng nút quản lý trên từng thẻ và bộ lọc Tất cả/Đã ghim/Đã
   lưu trữ/Không hợp lệ.*

3. Bấm **Mở** trên thẻ **Crusher Sequence**. Bạn vào Dashboard dự án,
   thanh trạng thái trở lại đúng checkpoint chương 1:
   `Controller: IDLE`, `Problems: 0 error · 30 warning`,
   `Baseline: Chưa có baseline hiện hành`. Đây là cách đổi dự án
   chuẩn: mở dự án đích trước, rồi mới vào các màn theo dự án —
   gõ thẳng route `/p/<id>/…` của dự án chưa mở không tự đổi dự án
   đang mở trên server.

4. Bấm **Dự án** ở menu trái (nhóm Tổng quan), rồi **Tạo dự án**
   (route `/projects/new`).
   Wizard **Tạo dự án mới** có 5 bước ghi trên đầu: **Bước 1: Thông
   tin**, **Bước 2: Mẫu**, **Bước 3: Controller**, **Bước 4: Pack**,
   **Bước 5: Xem lại**. Ở bước 1 điền **Id dự án (tên thư mục)** =
   `tutorial-import`, **Tên hiển thị** = `Tutorial Import`, giữ
   **Ngôn ngữ** = Tiếng Việt, **Seed** = `1`, **stepMs** = `10`,
   **plcScanMs** = `10` (giá trị mặc định wizard điền sẵn), bấm
   **Tiếp**.

   ![Wizard Tạo dự án mới bước 1 Thông tin: ô Id dự án, Tên hiển thị, Ngôn ngữ, Seed, stepMs, plcScanMs và nút Hủy Quay lại Tiếp](assets/ch02/projects-new.png)

   *Hình 2.2 — (4) Bước 1 Thông tin của wizard; năm bước ghi trên
   đầu, nút Tiếp ở cuối form. Id dự án thành tên thư mục trong
   workspace nên dùng chữ thường, số và dấu gạch ngang.*

5. Bước 2 **Mẫu**: chọn **Trống** (các lựa chọn còn lại: **Từ I/O
   list (tạo trống rồi sang Import)** và **Mẫu có sẵn** gồm
   `hello-tags`, `motor-interlock`, `crusher-sequence`). Bấm
   **Tiếp**. Bước 3 **Controller**: chọn **Demo loopback
   (BTN_START → LAMP_RUN, chạy ngay)** — dự án trống này có sẵn hai
   tag demo đó, chương 3 sẽ thấy chúng trong diff import. Bấm
   **Tiếp**. Bước 4 **Pack**: wizard ghi chưa bật pack ngay khi tạo
   dự án, tạo xong vào mục **Thư viện** để cài/bật pack như
   `core-scenarios` (ô chọn `core-scenarios — bật sau ở Thư viện`
   đang khóa đúng như vậy) — không chọn gì, bấm **Tiếp**.

6. Bước 5 **Xem lại** phải ghi đúng: Id `tutorial-import`, Tên
   `Tutorial Import`, Mẫu `empty`, Controller `demo-loopback`,
   `stepMs/plcScanMs/seed` = `10/10/1`. Bấm **Hoàn tất**. Wizard tạo
   thư mục `tutorial-import/` trong workspace, mở luôn dự án đó và
   đưa bạn tới Dashboard của nó: thẻ **Pipeline sẵn sàng** ghi
   Dữ liệu tags **2** (BTN_START, LAMP_RUN), Problems
   `0 error · 0 warning`, banner baseline vẫn **Chưa có baseline
   hiện hành**. Dự án này là sân tập import của chương 3 — cố ý
   không import vào crusher mẫu.

7. Quay lại dự án chính: ô chọn dự án trên thanh trên chọn
   **Crusher Sequence**, hoặc màn Dự án bấm **Mở** trên thẻ crusher.
   Kiểm thanh trạng thái về `Problems: 0 error · 30 warning` trước
   khi đi tiếp. Quy tắc xuyên tutorial: **trước mỗi chương, kiểm tên
   dự án trên thanh trạng thái** — thao tác nhầm dự án là lỗi thầm
   lặng phổ biến nhất khi học bằng workspace.

8. Đọc baseline mà không tạo: bấm **Tạo baseline mới** trên banner.
   Bạn tới màn baseline (route `/p/crusher-sequence/verify/baselines`)
   với các ô **Nhãn (duy nhất)**, **Ghi chú**, **Mã chương trình
   khai báo (controller ngoài)**, nút **Xem trước** và **Tạo + khóa
   baseline**, kèm dòng "Chưa có baseline nào — chạy Run gate xanh
   rồi tạo baseline đầu tiên". **Không điền, không bấm Tạo + khóa** ở
   chương này; bấm **Tổng quan** để về Dashboard. Bài phụ CLI song
   song (chạy ở terminal thứ hai, từ thư mục mã nguồn):

   ```sh
   pnpm vcs baseline list vcs-workspace/crusher-sequence
   ```

   Phải in đúng một dòng `dirty: noBaseline` — CLI và giao diện nói
   cùng một sự thật: chưa có baseline nên không có gì để bẩn (dirty)
   so với baseline.

9. Bài phụ đóng gói dự án bằng CLI (không bắt buộc để đi tiếp):
   `pnpm vcs workspace export --help` xem cú pháp xuất dự án thành
   gói zip có manifest/hash; `pnpm vcs workspace import --help` xem
   chiều nhập. Nút **Xuất zip** trên thẻ dự án và **Nhập zip** trên
   thanh công cụ là cùng cơ chế qua giao diện. Gói mặc định chỉ chứa
   định nghĩa dự án; kèm kết quả chạy (`.vcs`) phải chọn tường minh
   — đừng gửi gói kèm kết quả khi người nhận chỉ cần định nghĩa.

## Kết quả phải thấy

- Dòng sẵn sàng serve workspace ghi số dự án và "chưa mở dự án";
  sau khi mở crusher, thanh trạng thái ghi
  `Dự án: Crusher Sequence`, `Problems: 0 error · 30 warning`,
  `Baseline: Chưa có baseline hiện hành`.
- Wizard tạo xong `tutorial-import`: Dashboard của nó ghi tags **2**,
  Problems `0 error · 0 warning`; thư mục `tutorial-import/` xuất
  hiện trong workspace với `vcs.project.yaml` ở gốc.
- `pnpm vcs baseline list …/crusher-sequence` in `dirty: noBaseline`
  (exit 0).
- Số tag kiểm chứng chéo bằng CLI (đã chạy thật tại commit đóng
  băng): `pnpm vcs validate examples/hello-tags` in
  `OK: Hello Tags — 12 tags, 1 controllers`;
  `examples/motor-interlock` in `OK: Motor Interlock — 8 tags, 1 controllers`;
  crusher in `OK: Crusher Sequence — 63 tags, 1 controllers`.

## Checkpoint

Tick đúng biến thể theo đường bạn học — hai đường cho cùng khái
niệm project/workspace/baseline nhưng trạng thái ban đầu khác nhau
(mã nguồn có sẵn 3 thẻ mẫu, kit là workspace trống).

**Đường mã nguồn** (workspace bản sao 3 dự án mẫu):

- [ ] Bạn serve được workspace và nêu được khác biệt với serve một
  dự án ở chương 1 (dòng sẵn sàng, nút quản lý mở khóa).
- [ ] Thẻ Crusher Sequence ghi **Đang mở** sau bước 3 và thanh trạng
  thái đúng IDLE/0 error/30 warning.
- [ ] Dự án `tutorial-import` tồn tại, Dashboard ghi tags 2,
  Problems 0/0; bạn quay lại được crusher và kiểm tên dự án trước
  khi thao tác.
- [ ] Bạn chỉ được chỗ tạo baseline và giải thích vì sao chưa tạo ở
  chương này; CLI `baseline list` in `dirty: noBaseline`.

**Đường kit** (workspace trống qua `chay-workspace.bat`):

- [ ] Bạn chạy `chay-workspace.bat`, trình duyệt mở
  `http://127.0.0.1:4170` ở màn **Dự án** của workspace trống:
  không có thẻ Crusher/Hello/Motor mẫu, không thông báo khóa quản
  lý, nút **Tạo dự án**/**Nhập zip** dùng được — bạn nêu được khác
  biệt với `chay-crusher.bat` chương 1 (serve trực tiếp một dự án,
  quản lý bị khóa).
- [ ] Bạn tạo `tutorial-import` bằng wizard đúng bước 4–6 (Trống,
  Demo loopback, Pack để nguyên ghi chú bật sau ở **Thư viện**):
  Dashboard của nó ghi tags **2** (BTN_START, LAMP_RUN), Problems
  `0 error · 0 warning`, banner **Chưa có baseline hiện hành**;
  thẻ `tutorial-import` xuất hiện ở màn Dự án khi quay lại.
- [ ] Bạn chỉ được chỗ tạo baseline trên banner/màn baseline của
  `tutorial-import` và giải thích vì sao chưa tạo ở chương này
  (chưa gate xanh — chương 14/16); không bấm **Tạo + khóa
  baseline**.
- [ ] Khi chương sau cần tuyến chính crusher, bạn dừng server
  workspace rồi chạy `chay-crusher.bat`, kiểm thanh trạng thái
  `Dự án: Crusher Sequence`, `Problems: 0 error · 30 warning`
  trước khi thao tác; bạn kiểm tên dự án trên thanh trạng thái
  mỗi lần đổi launcher.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Màn Dự án vẫn báo "serve trực tiếp một dự án" | Bạn serve thư mục project, không phải thư mục cha workspace | Dừng server, serve thư mục chứa các thư mục project (bước 1); kiểm dòng sẵn sàng có chữ workspace |
| Thẻ dự án ghi **Không hợp lệ** hoặc không thấy thẻ | Thư mục con thiếu `vcs.project.yaml`, hoặc bạn chép cả thư mục cha lồng nhau | Mỗi project là một thư mục con trực tiếp của workspace, gốc project có `vcs.project.yaml`; lọc **Không hợp lệ** để xem thẻ lỗi |
| Route `/p/hello-tags/…` hiện dữ liệu crusher | Dự án đang mở trên server vẫn là crusher; route không tự đổi dự án mở | Mở dự án đích bằng nút **Mở**/ô chọn dự án rồi mới vào màn theo dự án |
| Wizard báo id đã tồn tại | Workspace đã có thư mục `tutorial-import` từ lần học trước | Đổi id khác (vd `tutorial-import-2`) và nhớ id mới ở chương 3, hoặc xóa thư mục sân tập cũ ngoài giao diện rồi tạo lại |
| Problems của tutorial-import không phải 0/0 | Bạn đã import/sửa dự án sân tập ở lần học trước | Tạo dự án sân tập mới id khác; đừng sửa crusher mẫu để "làm sạch" số |

## Vì sao bước này tồn tại

Virtual commissioning thật luôn có nhiều dự án song song: bản mẫu,
bản sân tập, bản dự án thật, bản đã đóng baseline để nghiệm thu.
Không phân biệt project/workspace/baseline thì người học sửa nhầm
bản mẫu, import đè dữ liệu thật, hoặc đóng băng baseline trước khi
có bằng chứng — ba lỗi đều im lặng và đều làm mất giá trị của buổi
FAT sau này. Sân tập `tutorial-import` tách riêng từ chương này là
để mọi thao tác phá vỡ ở chương 3 trở đi không chạm tuyến chính.

## Bài tập

1. Tạo thêm một dự án từ **Mẫu có sẵn** `hello-tags` bằng wizard
   (id tự chọn, vd `hello-sandbox`), mở Dashboard của nó và ghi lại
   số tags ở thẻ Pipeline. Sau đó mở lại crusher.
2. Ở màn Dự án, lọc **Đã ghim** khi chưa ghim dự án nào: danh sách
   phải rỗng. Ghim crusher bằng nút **Ghim** trên thẻ, lọc lại và
   ghi điều bạn thấy.

**Đáp án/kết quả kỳ vọng:** (1) Dashboard dự án clone từ hello-tags
ghi tags **12**, khớp `pnpm vcs validate examples/hello-tags` in
`OK: Hello Tags — 12 tags, 1 controllers`. (2) Trước khi ghim: không
thẻ nào; sau khi ghim crusher: chỉ thẻ Crusher Sequence hiện trong
lọc Đã ghim. Xong bài tập nhớ mở lại crusher và kiểm
`Problems: 0 error · 30 warning`.
