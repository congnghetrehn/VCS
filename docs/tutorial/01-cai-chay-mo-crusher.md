# Chương 1 — Cài, chạy, mở crusher và tour giao diện

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Chọn đường: mã nguồn hay bộ training offline (kit zip)](#chọn-đường-mã-nguồn-hay-bộ-training-offline-kit-zip)
- [Làm theo từng bước (đường mã nguồn)](#làm-theo-từng-bước-đường-mã-nguồn)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 35–50 phút (gồm cài
> dependencies lần đầu) · Tiên quyết: chương 0; máy có Node 22 và
> pnpm 10; mã nguồn VCS tại commit đóng băng · Phiên bản app `0.1.0`,
> commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm
> số liệu 2026-12-24. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader) từ server thật phục vụ
> bản sao crusher-sequence với `--no-comms`, chụp 2026-12-24; chú
> thích đánh số trong caption khớp số bước, số không vẽ lên ảnh.

## Bạn sẽ làm được gì

Bạn chạy được VCS theo một trong hai đường: **mã nguồn + Node/pnpm**
(máy có internet, đúng commit đóng băng của tutorial) hoặc **bộ
training offline dạng kit zip** (máy không internet, không cài
Node/pnpm — mục riêng ngay dưới đây phân biệt rõ bộ training đầy đủ
đã đóng ở P6.9.4 với kit webapp tiền thân). Chưa có installer/Electron. Hai đường hội
tụ tại cùng một checkpoint: mở crusher-sequence và đọc đúng trạng
thái ban đầu. Bạn mở dự án
mẫu crusher-sequence, đọc đúng trạng thái ban đầu
**Controller: IDLE · Problems: 0 error · 30 warning**, và chỉ được
từng vùng giao diện: thanh trên, sim bar, menu 6 nhóm workflow, dock
Problems/Event log/Jobs, command palette Ctrl+K, Help theo ngữ cảnh,
theme và ngôn ngữ. Chương này chưa bấm **Chạy**; chạy mô phỏng là
chương 8.

## Khái niệm trong 5 phút

VCS chạy hai phần trên cùng máy của bạn. **Server** (lệnh
`pnpm vcs serve …`) nạp dự án, chạy mô phỏng và phục vụ giao diện web
+ API tại `http://127.0.0.1:4170` mặc định, chỉ bind máy cục bộ.
**Trình duyệt** là nơi bạn thao tác; đóng tab không dừng server, dừng
server bằng Ctrl+C trong terminal đang chạy lệnh serve.

Ba con số trạng thái ban đầu cần thuộc:

- **Controller: IDLE** — controller chưa chạy, thời gian mô phỏng
  `00:00.000`, số bước 0. Đây là điểm xuất phát sạch của mọi chương.
- **Problems: 0 error · 30 warning** — dự án mẫu không có lỗi chặn,
  nhưng có 30 cảnh báo đã biết và đã được chủ sản phẩm quyết giữ
  nguyên (allowlist). Mục Kết quả phải thấy giải thích từng nhóm.
  Quy tắc xuyên tutorial: **error mới xuất hiện là dừng xử lý**, đừng
  chạy tiếp rồi hy vọng nó tự hết; warning ngoài 30 cảnh báo đã biết
  cũng phải triage như lỗi mới.
- **Baseline: Chưa có baseline hiện hành** — chưa ai đóng băng một mốc
  phát hành cho bản sao này. Baseline là việc của chương 14/16, ở đây
  dòng này hiện như vậy là đúng.

Menu trái chia **6 nhóm theo workflow** chương 0: Tổng quan ·
Thiết kế & dữ liệu · Điều khiển & mô phỏng · Kiểm chứng & nghiệm thu
· Huấn luyện · Hệ thống. Hai vị trí dễ tìm nhầm: **Thư viện**
(libraries/packs) nằm ở Thiết kế & dữ liệu vì pack là dữ liệu dùng
lại; **3D Twin** nằm ở Điều khiển & mô phỏng vì twin quan sát trạng
thái đang chạy, dù twin chỉ đọc và không điều khiển thiết bị.

## Chọn đường: mã nguồn hay bộ training offline (kit zip)

**Bộ training offline** là một zip phát cho học viên không internet,
gồm bốn phần: (a) webapp chạy không cần cài Node/pnpm (`node.exe`
portable + file `.bat` double-click), (b) tutorial đi kèm (Markdown +
PDF khi có), (c) project mẫu crusher-sequence + hello-tags +
motor-interlock đúng phiên bản, (d) `training-data/` — mọi
file/data/list cần khi làm theo tutorial (manifest ở
[training-data.md](training-data.md)) — kèm README checklist bắt đầu
nhanh và `MANIFEST.yaml` ghi phiên bản app/commit đóng băng, phiên
bản tutorial, ngày đóng, SHA256 từng phần chính.

Bộ đầy đủ theo cấu trúc trên đã đóng ở P6.9.4 thành
`vcs-training-kit-<ngày-đóng>.zip` (thư mục gốc trong zip là
`vcs-training-kit\`), đóng tái tạo được bằng
`scripts/package-training-kit.mjs` từ repo và kiểm độc lập bằng
`node scripts/package-training-kit.mjs --verify <zip>` (cấu trúc,
checksum `MANIFEST.yaml` từng phần, mọi file `training-data/` tutorial
tham chiếu đều có trong zip, PDF thật). Kit webapp cũ
`vcs-webapp-kit-2026-12-24.zip` (develop `535e471`) chỉ là tiền thân
chỉ-webapp: không tutorial, không training-data, không motor-interlock,
menu/Problems lệch commit đóng băng — đừng học bằng kit cũ khi đã có bộ
training; nhận diện bộ đúng bằng thư mục `tutorial/` + `training-data/`
+ `MANIFEST.yaml` ở gốc kit.

| Thành phần | Trong bộ training P6.9.4 |
|---|---|
| Webapp offline | `node.exe` portable, `app/` (server/CLI/web đã build, `templates/`, `examples/`, runtime ghim version), `chay-crusher.bat`, `chay-pid-loop.bat`, `chay-workspace.bat`, `cap-nhat-va-chay.bat`, `vcs.bat` (shim CLI), `logs/` |
| Project mẫu | crusher-sequence, hello-tags, motor-interlock, pid-loop trong `app/examples/` |
| Tutorial | `tutorial/` Markdown chương 0–21 + phụ lục A–G + ảnh + `vcs-tutorial.pdf` cùng nguồn |
| Training-data | `training-data/` theo chương (ch03/ch06/ch10/ch11/ch13/ch14/ch15/ch16/ch20) + manifest `tutorial/training-data.md` |
| Checklist/manifest | `README.md` checklist bắt đầu nhanh + checkpoint lần chạy đầu; `MANIFEST.yaml` version/commit/ngày/SHA256 từng phần |

Giới hạn của kit, nói rõ trước khi học: kit không kèm binary sidecar
rung nên intake `.zap21` (chương 7) không dùng được trong kit; server
chỉ nghe `127.0.0.1`, không nối PLCSIM/PLC/SCADA thật, không mở LAN.
Dữ liệu thực hành là synthetic/mẫu. Số kỳ vọng khớp commit đóng băng
ghi ở phụ lục G/`MANIFEST.yaml`; sửa project mẫu gốc trong kit sẽ làm
số đổi — chương nào bảo dùng bản sao thì sao chép project ra thư mục
riêng trước khi sửa.

**Đi đường bộ training offline** (máy Windows không internet):

1. Giải nén toàn bộ zip ra ổ local ngắn, không khoảng trắng, ví dụ
   `C:\vcs-training-kit` (trong zip đã có sẵn thư mục gốc đó). Đừng
   giải nén lên ổ mạng `Z:`, đừng giải nén đè kit cũ (đổi tên/xóa kit
   cũ trước), đừng double-click `.bat` khi còn ở trong cửa sổ zip.
   Kiểm nhanh đủ `README.md`, `MANIFEST.yaml`, `node.exe`, `app/`,
   `tutorial/`, `training-data/`, `logs/` ở gốc kit.
2. Mở `tutorial\vcs-tutorial.pdf` (hoặc `tutorial\README.md`) đọc
   chương 0 rồi chương 1 này; file thực hành từng chương lấy ở
   thư mục `training-data/` theo số chương đang học.
3. Double-click `chay-crusher.bat`. Cửa sổ console in banner
   `VCS Training Kit offline`, kiểm tra Node in đúng phiên bản `v22.14.0` (khớp `MANIFEST.yaml` mục nodeExe).
   Nếu SmartScreen hỏi: **More info → Run anyway**; antivirus hỏi thì
   **Allow** đúng file `node.exe` trong kit, đừng tắt antivirus.
4. Chờ vài giây: console in log có dòng server listening tại
   `http://127.0.0.1:4170` và trình duyệt **tự mở** địa chỉ đó. Sau
   khoảng 30 giây chưa tự mở thì mở tay. Giữ nguyên cửa sổ console —
   đóng là dừng server; log ghi đồng thời ra
   `logs\server-<ngày-giờ>.log`. Dừng server: Ctrl+C trong console
   (hỏi `Terminate batch job (Y/N)?` thì gõ `Y` rồi Enter) hoặc đóng
   cửa sổ. Mỗi lúc chỉ một server ở cổng 4170: muốn mở
   `chay-workspace.bat` (workspace trống ở thư mục `workspace\` trong kit, tạo lần đầu nếu chưa có, tự tạo dự án chương 2 — không có thẻ mẫu sẵn, không sửa `app\examples\` gốc) hay
   `chay-pid-loop.bat` (bài phụ PID) thì dừng server cũ trước; cổng
   4170 bận nghĩa là một server VCS khác đang chạy.
5. Trong trình duyệt, mở Crusher Sequence rồi nhảy tới bước 7 của
   đường mã nguồn dưới đây để tour giao diện. Checkpoint hội tụ của
   hai đường là mục Checkpoint cuối chương — với bộ training đầy đủ
   không còn ngoại lệ nhãn/Problems của kit cũ: Problems crusher phải
   là **0 error · 30 warning**, C&E 20 cause · 9 effect · 70 cell
   BOUND; lệch thì đối chiếu checklist trong `README.md` của kit +
   `MANIFEST.yaml` trước khi kết luận.

Lệnh CLI trong kit: mở Command Prompt tại thư mục kit và gõ
`vcs <lệnh>` — file `vcs.bat` cạnh `node.exe` chuyển tiếp sang CLI
đóng kèm, ví dụ `vcs version` in `vcs 0.1.0`,
`vcs validate app\examples\crusher-sequence`. Các chương sau ghi
lệnh dạng `pnpm vcs …` cho đường mã nguồn; đường kit bỏ tiền tố
`pnpm`, phần còn lại giống nhau (phụ lục E). Đường dẫn dự án trong
lệnh kit tính từ thư mục kit; bản sao dự án bạn tạo để học nên để
ngoài `app\examples\` gốc (ví dụ `workspace\` của
`chay-workspace.bat` hoặc thư mục riêng cạnh kit).

Mức bằng chứng, nói đúng: cấu trúc/checksum/file tham chiếu của bộ
training đã kiểm tự động khi đóng kit và server đã smoke từ bản giải
nén trên VM Linux bằng Node Linux tương đương; tổ hợp `node.exe`
Windows + thư viện native SQLite + các file `.bat` **chưa chạy trên
Windows thật** tại thời điểm đóng bộ P6.9.4 (README kit ghi rõ, trường
`windowsVerified: false` trong `MANIFEST.yaml`). Lần chạy đầu trên máy
Windows của bạn chính là phép kiểm đó, đối chiếu checklist checkpoint
trong README kit; lỗi thì chụp cửa sổ console trước khi đóng, gửi kèm
file log mới nhất trong `logs\`.

**Cập nhật bản mới trên máy có internet + repo** (không áp dụng cho
máy offline): copy `cap-nhat-va-chay.bat` từ kit vào gốc thư mục clone
repo (cạnh `.git`, ví dụ `C:\vcs-test\`), double-click một lần dùng
mãi. Nó chạy trọn chuỗi 5 bước in trên console: chuyển nhánh
`develop` → `git pull --ff-only` → in commit đang đứng →
`pnpm install --frozen-lockfile` → `pnpm build` toàn bộ → chạy server
crusher và mở `http://127.0.0.1:4170`. Bước nào lỗi nó dừng ngay tại
bước đó; nó **không bao giờ tự reset/stash/force** cây làm việc của
bạn. Chạy file này trong thư mục kit offline sẽ báo không thấy `.git`
rồi dừng — đó là đúng thiết kế. Máy internet chưa có pnpm: cài Node
22 rồi chạy `corepack enable` và
`corepack prepare pnpm@10.15.0 --activate` trước.

**Đi đường mã nguồn** thì làm tiếp các bước đánh số dưới đây.

## Làm theo từng bước (đường mã nguồn)

Mở terminal tại thư mục gốc mã nguồn VCS (thư mục chứa
`package.json` và `examples/`). Mọi lệnh dưới đây chạy từ đó. Nếu máy
chưa có `pnpm` trên PATH, thay `pnpm` bằng `npx -y pnpm@10.15.0` ở
mọi lệnh.

1. Kiểm phiên bản công cụ:

   ```sh
   node --version
   pnpm --version
   ```

   Phải thấy Node dòng `v22.x` và pnpm dòng `10.x`. Khác dòng lớn thì
   cài đúng Node 22/pnpm 10 trước, đừng cài dependencies bằng phiên
   bản khác rồi gỡ lỗi lệch môi trường.

2. Cài dependencies đúng lockfile:

   ```sh
   pnpm install --frozen-lockfile
   ```

   Lệnh kết thúc không lỗi. `--frozen-lockfile` nghĩa là cài đúng bản
   đã khóa trong repo, không tự nâng cấp gói nào.

3. Kiểm dự án mẫu nạp được, chưa cần mở web:

   ```sh
   pnpm vcs validate examples/crusher-sequence
   ```

   Phải thấy dòng `OK: Crusher Sequence — 63 tags, 1 controllers`.
   Đây là kiểm tra nạp dự án ở mức CLI; Problems 0/30 là tổng hợp
   diagnostic sâu hơn của webapp, kiểm ở bước 8.

4. Build giao diện web một lần (server phục vụ bản build này):

   ```sh
   pnpm --filter @vcs/web build
   ```

   Lệnh kết thúc không lỗi. Bỏ qua bước này khi `apps/web/dist` đã
   build từ đúng commit bạn đang chạy.

5. Chạy server phục vụ trực tiếp dự án crusher, tắt comms gateway cho
   buổi tour đầu tiên được tất định:

   ```sh
   pnpm vcs serve examples/crusher-sequence --no-comms
   ```

   Giữ terminal này chạy. `--no-comms` nghĩa là không khởi động
   gateway Modbus/OPC UA; mô phỏng nội bộ và toàn bộ tour vẫn đủ.
   Khi cần gateway thật (chương 6) bạn bỏ cờ này. Cổng mặc định là
   4170, host mặc định `127.0.0.1` — chỉ máy của bạn mở được.

   **Chờ dòng sẵn sàng rồi mới mở trình duyệt.** Server mất vài giây
   nạp dự án mới nghe cổng; terminal in vài dòng log JSON, và dòng
   chốt sẵn sàng nguyên văn là:

   ```text
   vcs 0.1.0 server đang chạy tại http://127.0.0.1:4170/ (project: Crusher Sequence)
   ```

   Chưa thấy dòng này thì đừng mở trình duyệt — trang sẽ báo không
   kết nối được dù lệnh đúng. Nếu bạn đổi cổng bằng `--port`, số
   cổng trong dòng này đổi theo; cứ đọc URL ngay trong dòng sẵn
   sàng đó mà mở.

6. Thấy dòng sẵn sàng ở bước 5 rồi mới mở trình duyệt tới
   `http://127.0.0.1:4170/`. Bạn vào màn **Dự
   án**: thẻ **Crusher Sequence** có nhãn **Đang mở** và id
   `crusher-sequence`. Dòng thông báo "Đang serve trực tiếp một dự
   án: tạo/nhân bản/lưu trữ/xóa/nhập cần serve thư mục workspace" là
   đúng khi serve một dự án; quản lý nhiều dự án là chương 2. Bấm
   **Mở** trên thẻ, hoặc bấm **Tổng quan** ở menu trái.

   ![Màn Dự án: thẻ Crusher Sequence đang mở, menu trái hiện tới nhóm Kiểm chứng & nghiệm thu mục Audit, sim bar phía trên, dock Problems/Event log/Jobs và thanh trạng thái phía dưới](assets/ch01/projects.png)

   *Hình 1.1 — (5) Server đang phục vụ một dự án nên thẻ ghi Đang mở;
   (6) nút Mở trên thẻ Crusher Sequence. Ở khung 1440×900 menu trái
   trong ảnh chỉ hiện tới **Kiểm chứng & nghiệm thu → Audit**; phần
   còn lại của nhóm đó (FAT, Báo cáo) cùng hai nhóm **Huấn luyện** và
   **Hệ thống** nằm dưới vùng cuộn của menu — bước 7 dặn cuộn menu
   trái để thấy. Thanh trạng thái cuối màn hình đã ghi
   Controller: IDLE và Problems: 0 error · 30 warning.*

7. Ở màn **Dashboard dự án — Crusher Sequence**, đi một vòng giao
   diện theo thứ tự trên xuống, trái sang phải, chưa bấm **Chạy**:

   - Thanh trên: logo **VCS**, ô chọn dự án
     `Crusher Sequence (đang mở)`, nhãn **Đã kết nối**, ô
     **Tìm kiếm / lệnh Ctrl+K**, **chuông Thông báo** ngay sau ô tìm
     kiếm (badge số trên chuông = job đang chạy + số error; crusher
     sạch 0 error/0 job nên lúc này **không có badge** — có error
     hoặc job chạy mới hiện số; bấm chuông mở dock Problems/Jobs),
     **Vai trò: engineer (localhost)**, chọn ngôn ngữ **Tiếng Việt**,
     chọn giao diện **Sáng**, nút **Trợ giúp**, và hai nút biểu tượng
     cuối thanh trên: **Bật/tắt panel chi tiết** (panel Chi tiết bên
     phải) và **Thu/mở panel dưới** (dock Problems/Event log/Jobs) —
     di chuột lên biểu tượng để thấy tên nút, chương này chưa cần
     bấm hai nút đó.
   - Sim bar — thanh điều khiển mô phỏng ngay dưới thanh trên, nhận
     diện bằng hàng nút **Chạy / Tạm dừng / Bước / Đặt lại** (chữ
     "Điều khiển mô phỏng" là nhãn cho trình đọc màn hình, không
     hiện thành chữ nhìn thấy): **Tốc độ 1×**,
     **Thời gian mô phỏng: 00:00.000**, **Số bước: 0**,
     **PLC scan: 0 · Lỗi PLC: 0**, **Trạng thái: IDLE**,
     **Đang trễ (lagging): FALSE**, và dòng thứ hai
     **Tốc độ đạt được: 0** (chưa chạy nên tốc độ mô phỏng đạt được
     bằng 0; chương 8 đọc dòng này khi chạy nhanh).
   - Menu trái 6 nhóm: **Tổng quan** (Dự án, Tổng quan) ·
     **Thiết kế & dữ liệu** (Dữ liệu, Mô hình, Thư viện) ·
     **Điều khiển & mô phỏng** (Controller, Chạy, HMI, 3D Twin) ·
     **Kiểm chứng & nghiệm thu** (Kiểm chứng, Audit, FAT, Báo cáo) ·
     **Huấn luyện** (Huấn luyện) · **Hệ thống** (Môi trường, Cài đặt,
     Giao diện cũ, Trợ giúp). Ở khung 1440×900 menu trái không hiện
     hết một lượt: **cuộn menu trái xuống** mới thấy FAT/Báo cáo và
     hai nhóm Huấn luyện/Hệ thống dưới fold — thiếu trên màn hình
     không có nghĩa thiếu trong app. Lưu ý trung thực: **Môi trường**
     và **Cài đặt** hiện là màn placeholder chưa tới phase triển
     khai, bấm vào sẽ thấy thông báo đó thay vì chức năng thật.
     **Giao diện cũ** không mở một app riêng: nó đi qua đường
     redirect `/legacy/tags` rồi nhảy thẳng tới màn IO legacy trong
     khung mới (`/p/crusher-sequence/data/io`) — các màn legacy
     (Tags/PLC/Import/TIA/Plant/Test/C&E/Comms/HMI) sống trong khung
     route mới, đường `/legacy/:view` chỉ là lối tắt cũ redirect
     sang route mới tương ứng (vd `/legacy/ce` →
     `/p/crusher-sequence/data/ce`, chương 12 dùng màn đó).
   - Vùng giữa: banner **Chưa có baseline hiện hành** kèm
     **Tạo baseline mới** (chưa bấm ở chương này), thẻ **Đi theo
     workflow** đúng 6 nhóm, và **Pipeline sẵn sàng (số đếm thật)**
     bắt đầu bằng Dữ liệu: tags 63.
   - Panel **Chi tiết** bên phải: route hiện tại, module, dự án,
     `Problems: 0 error · 30 warning`, `Jobs: 0`, và khối
     **Vendor đã đăng ký** liệt kê adapter hãng server đã nạp (trên
     ảnh: Siemens Import SimaticML/TIA export · PLCSIM Advanced · S7
     (PUT/GET) · SCL · LAD (xem)) — đây là danh sách khả năng đã đăng
     ký, không có nghĩa đang nối PLC hãng nào.
   - Dock dưới cùng: ba tab **Problems (30)**, **Event log (0)**,
     **Jobs (0)**.
   - Thanh trạng thái cuối màn hình: `Controller: IDLE`,
     `Comms: 0` (vì bạn chạy `--no-comms`),
     `Problems: 0 error · 30 warning`, `Dự án: Crusher Sequence`,
     `Baseline: Chưa có baseline hiện hành`, `Phiên bản: 0.1.0`,
     `engineer (localhost)`.

   ![Dashboard Crusher Sequence: thanh trên có chuông Thông báo và hai nút toggle panel, sim bar IDLE với dòng Tốc độ đạt được 0, menu trái hiện tới Audit, thẻ Đi theo workflow đủ 6 nhóm, panel Chi tiết ghi Problems 0 error 30 warning và Vendor đã đăng ký, dock và thanh trạng thái](assets/ch01/shell-dashboard.png)

   *Hình 1.2 — (7) Tour một màn hình: thanh trên (chuông Thông báo
   không badge, hai nút toggle panel ở cuối) và sim bar ở trên cùng,
   dòng Tốc độ đạt được: 0 ngay dưới hàng nút Chạy/Tạm dừng; menu
   trái trong ảnh hiện tới Audit (Thư viện thuộc Thiết kế & dữ
   liệu), phần dưới phải cuộn menu mới thấy; thẻ Đi theo workflow ở
   giữa hiện đủ 6 nhóm; panel Chi tiết bên phải kèm khối Vendor đã
   đăng ký; dock Problems (30)/Event log (0)/Jobs (0) và thanh trạng
   thái Controller: IDLE ở dưới cùng.*

8. Bấm tab **Problems (30)** ở dock để mở danh sách. Đối chiếu ba
   điểm: bộ lọc **Lọc theo mức** đang **Tất cả**; các dòng đầu gồm
   `CON-W006` về thiết bị `BIN01` và `DR-008` về AF01, CR01… kèm nút
   **Tới nguồn**; thanh trạng thái vẫn ghi
   `Problems: 0 error · 30 warning`. Đừng sửa gì trong danh sách này;
   phần giải thích 30 warning nằm ở mục Kết quả phải thấy.

   ![Dock Problems mở trên Dashboard: bộ lọc mức, dòng CON-W006 BIN01, dòng DR-008 AF01 và CR01 kèm nút Tới nguồn, thanh trạng thái 0 error 30 warning](assets/ch01/dock-problems.png)

   *Hình 1.3 — (8) Tab Problems (30) đang mở; mỗi dòng ghi mức
   warning, mã diagnostic, đối tượng và hướng sửa; dòng DR-008 có
   nút Tới nguồn nhảy tới đúng ô ma trận C&E gây cảnh báo.*

9. Bấm tab **Event log (0)**: phải thấy **Chưa có sự kiện nào.** Đây
   là hành vi đúng sau bản sửa Event log của P6.7.1: dock chỉ ghi sự
   kiện thật (chuyển trạng thái gateway, sự kiện vận hành…), dòng
   trùng liên tiếp gộp thành một dòng kèm `×N`; nhịp tim thống kê
   `comms.status` mỗi giây không còn đổ vào đây. Sau đó bấm tab
   **Jobs (0)**: chưa có job nền nào vì bạn chưa chạy test/import/
   sinh báo cáo. Jobs là nơi theo dõi việc chạy lâu ở các chương sau.

10. Nhấn **Ctrl+K** (hoặc bấm ô **Tìm kiếm / lệnh**). Command palette
    mở với ô gõ ở trên và danh sách dài bên dưới — nhưng lúc mới mở
    bạn chỉ thấy khoảng 30 mục đầu (lệnh đăng ký từ module, vd
    `Run console: Tổng quan`, `Run console: Watch`…), **không hiện
    tên nhóm workflow** và mục bạn cần thường chưa nằm trong phần
    thấy được. Cơ chế đúng là **gõ để lọc**: gõ `Thư viện` vào ô,
    danh sách rút còn vài dòng, trong đó dòng
    **Đi tới Thư viện** hiện kèm chi tiết bên phải
    `Thiết kế & dữ liệu · /p/crusher-sequence/libraries` — đó là
    cách palette cho biết màn thuộc nhóm nào và đường route của nó.
    Thử tiếp bằng cách xóa chữ rồi gõ lần lượt `HMI workspace`
    (ra dòng `HMI workspace` và
    `HMI workspace — /p/crusher-sequence/hmi/screens`),
    `Sinh test` (ra `Sinh test tự động` +
    `…/verify/generate`), `Quy trình FAT` (ra `Quy trình FAT` +
    `…/fat/procedures`). Palette còn tìm theo **nội dung dự án**:
    gõ `ESTOP_OK` ra dòng tag `ESTOP_OK` kèm tên dự án
    `crusher-sequence` (bấm vào sẽ nhảy tới màn IO) — cùng cơ chế
    tìm dự án/tag/nguồn dữ liệu/equipment/finding design-review.
    Trong bài này **không nhấn Enter, không bấm dòng nào** (Enter
    là điều hướng thật); nhấn **Esc** để đóng mà không đi đâu cả.
    Phím tắt còn lại của khung: **?** mở Help ở bước 11, **Esc**
    đóng panel/palette đang mở.

    ![Command palette Ctrl+K trên Dashboard sau khi gõ Thư viện: dòng Đi tới Thư viện hiện chi tiết Thiết kế & dữ liệu kèm route /p/crusher-sequence/libraries](assets/ch01/command-palette.png)

    *Hình 1.4 — (10) Command palette sau khi **gõ** `Thư viện`:
    dòng Đi tới Thư viện là dòng duy nhất hiện tên nhóm
    (Thiết kế & dữ liệu) + route ở phía phải; các dòng còn lại là
    lệnh/màn cùng tên. Chưa gõ thì palette chỉ hiện các mục đầu,
    không có tên nhóm. Esc đóng và ở nguyên màn hiện tại.*

11. Bấm **Trợ giúp** ở thanh trên. Panel Help mở đúng chủ đề của màn
    hiện tại — Help theo ngữ cảnh — và có ô tìm kiếm theo từ
    khóa/mã diagnostic. Nhấn **Esc** để đóng; tiêu điểm trả về nút
    **Trợ giúp**. Cách mở thứ hai là phím **?** khi không đang gõ
    trong ô nhập — nhưng biết trước lỗi đã ghi nhận của bản này
    (OQ-691): nhấn **?** mở panel đồng thời **chèn luôn dấu `?` vào
    ô tìm kiếm** của panel, nên danh sách kết quả lọc theo "?" và
    danh sách kết quả lọc theo dấu `?` nên chủ đề của màn hiện tại
    không còn hiện trong kết quả; **xóa dấu `?` trong ô tìm** (phím
    Backspace) là thấy lại đúng chủ đề. Mở bằng **?** rồi Esc thì
    tiêu điểm về thân trang (body), không về nút **Trợ giúp** — chỉ
    mở bằng nút mới trả tiêu điểm về nút. Học chương này cứ mở bằng
    nút cho sạch; phím **?** dùng được khi bạn nhớ thao tác xóa dấu.
    Mục
    **Trợ giúp** trong nhóm Hệ thống mở trang Help đầy đủ ba lớp:
    tổng quan bản đồ tính năng, workflow từng bước, contextual theo
    màn/trạng thái. Tutorial bạn đang đọc là tuyến học dài; Help là
    tra cứu nhanh ngay trong app.

12. Thử theme và ngôn ngữ rồi trả về mặc định tutorial: ở thanh trên,
    đổi chọn giao diện **Sáng** → **Tối** → **HMI-calm (ISA-101)** →
    về **Sáng**; đổi **Tiếng Việt** → **English** → về
    **Tiếng Việt**. Nhãn nút/menu đổi theo ngôn ngữ, số liệu trạng
    thái không đổi. Mọi screenshot và nhãn trích trong tutorial dùng
    **Sáng + Tiếng Việt**; bạn học bằng theme khác vẫn được, nhưng
    đối chiếu hình sẽ lệch màu/nhãn.

13. Dừng buổi tour tại đây, chưa bấm **Chạy**, chưa tạo baseline.
    Muốn tắt hẳn: đóng tab trình duyệt rồi nhấn Ctrl+C trong terminal
    đang chạy `serve`. Muốn học tiếp chương 12 ngay, giữ server chạy
    và đi thẳng tới chương 12 — trạng thái IDLE/0/30 này là tiên
    quyết của nó.

## Kết quả phải thấy

Thanh trạng thái cuối màn hình, nguyên văn các mục chính:

```text
Controller: IDLE
Comms: 0
Problems: 0 error · 30 warning
Dự án: Crusher Sequence
Baseline: Chưa có baseline hiện hành
Phiên bản: 0.1.0
engineer (localhost)
```

`Comms: 0` chỉ đúng vì bước 5 dùng `--no-comms`. Bỏ cờ đó, số
gateway có thể khác; các mục còn lại vẫn phải như trên với dự án
crusher chưa sửa tại commit đóng băng.

**30 warning gồm đúng hai nhóm đã biết:**

| Mã | Số lượng | Đối tượng | Vì sao giữ nguyên |
|---|---:|---|---|
| `CON-W006` | 23 | 21 tag lệnh `START_<EQ>`/`STOP_<EQ>`/`RESET_<EQ>` của 7 thiết bị AF01, BC01, BC02, BC03, CR01, FN01, OP01; cộng `ESTOP_OK`; cộng thiết bị `BIN01` | Tag lệnh là đầu vào ảo cố ý không gán equipment — gán vào sẽ làm mất test cấm khởi động khi đang STOP; `ESTOP_OK` là tag an toàn toàn hệ, không thuộc một thiết bị; `BIN01` cố ý không có tín hiệu riêng vì công tắc mức là `LSH01`/`LSHH01` độc lập. Cơ chế khai "cố ý không gán" chưa có trong sản phẩm nên cảnh báo còn hiện, đã ghi nhận mở |
| `DR-008` | 7 | AF01, BC01, BC02, BC03, CR01, FN01, OP01 | Mỗi thiết bị bị trip chốt trong ma trận C&E nhưng ma trận không có effect/cell reset; đây là dữ liệu demo design-review chủ đích để chương 5/12 dạy cách đọc finding. Dự án thật xử lý bằng bổ sung đường reset hoặc acceptance kèm lý do, không tắt cảnh báo cho đẹp số |

Cộng: 23 + 7 = 30 warning, 0 error. Con số này được khóa bằng test
golden của sản phẩm: diagnostic mới/lạ xuất hiện trên dự án mẫu sạch
là test đỏ, không phải chuyện "thêm một warning nữa cũng được".

**Quy tắc dừng:** từ chương này trở đi, bất kỳ **error** nào xuất
hiện ngoài dự kiến, hoặc warning thứ 31 không thuộc hai nhóm trên,
đều là tín hiệu dừng: ghi lại mã + đối tượng + bước vừa làm, xử lý
hoặc khôi phục trạng thái sạch rồi mới đi tiếp. Đừng học cách bỏ qua
Problems; FAT thật cũng đọc Problems theo đúng kỷ luật này.

## Checkpoint

- [ ] `pnpm vcs validate examples/crusher-sequence` in
  `OK: Crusher Sequence — 63 tags, 1 controllers`.
- [ ] Trình duyệt mở được `http://127.0.0.1:4170/`, thẻ Crusher
  Sequence ghi **Đang mở**, vào được Dashboard.
- [ ] Thanh trạng thái ghi `Controller: IDLE` và
  `Problems: 0 error · 30 warning`; sim bar ghi
  `Thời gian mô phỏng: 00:00.000`, `Số bước: 0`.
- [ ] Nếu đi đường kit: bạn giải nén bộ training ở ổ local không
  khoảng trắng, đủ `tutorial/` + `training-data/` + `MANIFEST.yaml`,
  chạy `chay-crusher.bat`, trình duyệt mở `http://127.0.0.1:4170`,
  Problems crusher đúng 0 error · 30 warning, và bạn nêu được giới
  hạn kit (không intake rung, chỉ 127.0.0.1, Windows thật chưa chạy
  khi đóng bộ P6.9.4).
- [ ] Bạn chỉ được Thư viện ở nhóm Thiết kế & dữ liệu, 3D Twin ở
  nhóm Điều khiển & mô phỏng (cuộn menu trái hoặc gõ lọc trong
  Ctrl+K), và mở/đóng được dock Problems, Event log, Jobs, command
  palette Ctrl+K, Help bằng nút **Trợ giúp**; bạn biết phím **?**
  chèn dấu `?` vào ô tìm Help và cách xóa nó (OQ-691).

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `pnpm: command not found` hoặc Node không phải v22 | Chưa cài đúng Node 22/pnpm 10, hoặc pnpm chưa trên PATH | Cài Node 22 + pnpm 10, hoặc thay `pnpm` bằng `npx -y pnpm@10.15.0` ở mọi lệnh; kiểm lại bước 1 |
| Mở `127.0.0.1:4170` báo không kết nối được | Thường nhất: mở trình duyệt trước khi server sẵn sàng (chưa thấy dòng `vcs 0.1.0 server đang chạy tại …` ở bước 5); hoặc server chưa chạy/đã Ctrl+C, hoặc terminal serve báo lỗi nạp dự án | Nếu terminal vẫn đang nạp và chưa in dòng sẵn sàng: **chờ thêm vài giây** rồi tải lại trang, đừng chạy lại bước 5 (chạy lại chỉ gây cổng bị chiếm). Chỉ khi terminal đã dừng hoặc in lỗi mới đọc lỗi nguyên văn; lỗi nạp dự án thì chạy bước 3 `validate` để xem diagnostic |
| Cổng 4170 đã bị chiếm | Một server VCS khác đang chạy | Dừng server cũ, hoặc chạy `pnpm vcs serve examples/crusher-sequence --no-comms --port 4171` rồi mở `http://127.0.0.1:4171/`; nhớ cổng mới ở mọi bước sau |
| Trang trắng hoặc giao diện cũ | Chưa build web, hoặc `apps/web/dist` là bản build của commit khác | Chạy lại bước 4 build rồi tải lại trang; vẫn lệch thì kiểm commit đang chạy có đúng commit đóng băng không |
| Problems không phải 0 error/30 warning | Đang mở dự án khác, dự án crusher đã bị sửa, hoặc chạy commit khác | Kiểm tên dự án trên thanh trạng thái là Crusher Sequence; khôi phục bản sao sạch của `examples/crusher-sequence`; đối chiếu commit. Error thật trên bản sạch cùng commit là lỗi phải báo kèm ảnh + dòng Problems nguyên văn, không tự sửa số kỳ vọng |
| Event log đầy dòng `comms/comms.status` mỗi giây | Đang chạy bản cũ trước sửa Event log P6.7.1 (`38dab53`) | Cập nhật lên commit đóng băng; hành vi đúng là chỉ sự kiện thật, trùng gộp `×N` |
| Menu thiếu nhóm/mục, mục bị mờ không bấm được | Vai trò hiện tại không có quyền, hoặc chưa mở dự án nên mục theo dự án bị khóa; lý do nằm ở tooltip khi di chuột | Kiểm `Vai trò:` trên thanh trên; tuyến tutorial dùng engineer trên localhost. Nhãn menu bị khóa hiện mờ khó đọc là giới hạn a11y đã ghi nhận, chưa sửa |
| Không thấy dock ở màn hình hẹp/tablet | Dock ẩn dưới khổ màn hình lớn; drawer menu thay thế | Mở rộng cửa sổ trình duyệt khi học chương này; thao tác tablet/kiosk học ở chương 11 |

## Vì sao bước này tồn tại

Mọi kết luận kiểm chứng sau này đều so với một trạng thái ban đầu đã
biết. Nếu bạn không đọc được IDLE/0/30 ngay từ đầu, bạn không phân
biệt được lỗi do thao tác của mình, lỗi có sẵn trong dữ liệu, hay lỗi
môi trường cài đặt — và buổi FAT sẽ tranh cãi về số liệu thay vì xử lý
kỹ thuật. Tour giao diện theo 6 nhóm workflow cũng là bản đồ của cả
tutorial: mỗi chương sau chỉ đào sâu một vùng trên bản đồ này.

## Bài tập

1. Không nhìn bảng ở bước 7, nhấn Ctrl+K rồi **gõ lọc** lần lượt
   `Thư viện`, `3D Twin`, `Audit`; ở mỗi lần đọc dòng **Đi tới …**
   và ghi lại nhóm workflow hiện ở chi tiết phía phải dòng đó (vd
   gõ `Thư viện` → dòng Đi tới Thư viện ghi
   `Thiết kế & dữ liệu · /p/crusher-sequence/libraries`). Đóng
   palette bằng Esc, không nhấn Enter điều hướng.
2. Mở dock Problems, giữ **Lọc theo mức** = **Tất cả** và **Nguồn**
   = **Tất cả**. Gõ `CON-W006` vào ô **Tìm**: danh sách lọc còn
   đúng nhóm đó nhưng **không có số đếm hiện sẵn** — cuộn danh sách
   và tự đếm từng dòng warning `CON-W006`. Xóa chữ trong ô Tìm, gõ
   `DR-008` và đếm tương tự. Ghi số đếm của bạn trước khi xem đáp
   án; đếm xong xóa ô Tìm để trả danh sách 30 dòng.

**Đáp án/kết quả kỳ vọng:** (1) Thư viện — Thiết kế & dữ liệu;
3D Twin — Điều khiển & mô phỏng; Audit — Kiểm chứng & nghiệm thu.
(2) `CON-W006` = 23 dòng, `DR-008` = 7 dòng, tổng 30 warning, 0 error.
Đếm lệch thì kiểm bạn có đang lọc theo mức/nguồn khác **Tất cả** không
trước khi kết luận số liệu sai.
