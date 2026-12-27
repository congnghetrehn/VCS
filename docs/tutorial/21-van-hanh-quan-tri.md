# Chương 21 — Vận hành và quản trị: vai trò, token, backup, packs và PWA

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 45 phút · Tiên quyết: chương 1 (chạy
> server localhost), chương 2 (workspace/dự án), chương 4 (packs/
> Thư viện), chương 20 (vai instructor/trainee) · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25 bằng giao diện + CLI thật trên bản sao
> workspace. Ảnh chụp: theme Sáng, tiếng Việt, khung 1440×900,
> Chromium headless, chụp 2026-12-25; chú thích đánh số trong
> caption khớp số bước. Chương này không nhập token thật nào vào
> ảnh hay ví dụ.

## Bạn sẽ làm được gì

Bạn đọc được thanh trạng thái để biết server đang chạy vai gì, mở hộp
**Token vai trò** mà không dán token của ai, phân biệt bốn vai
engineer/witness/instructor/trainee theo việc được làm, và nêu đúng
điều kiện mở server ra LAN: bind ngoài loopback bắt buộc có token vai
trò, HTTPS cần đặt cả cặp chứng chỉ/khóa. Bạn kiểm phiên bản bằng
CLI, liệt kê pack bằng CLI, xuất một dự án thành zip backup từ màn
**Dự án**, và giải thích PWA offline làm được gì/không làm được gì.
Chương này **không** cấp token, không mở LAN thật, không đổi cấu
hình bảo mật của máy bạn — các bước đó cần quản trị viên của hiện
trường quyết và thực hiện ngoài bài học.

## Khái niệm trong 5 phút

Vận hành/quản trị là lớp bao quanh workflow: ai được xem/sửa/chạy/ký,
dữ liệu dự án sao lưu và khôi phục ra sao, pack dùng chung ghim phiên
bản nào, và ứng dụng web cư xử thế nào khi mất mạng. Ba nguyên tắc
xuyên chương: **mặc định chỉ localhost**, **quyền ép ở server** (menu
ẩn mục không phải bảo mật — server vẫn trả 403 cho vai không đủ
quyền), và **token là bí mật cá nhân theo vai, không chia sẻ**.

Bốn vai roles-lite và việc chính của từng vai (ma trận đầy đủ ép ở
server; bảng này là bản đọc nhanh):

| Vai | Được làm chính | Không được |
|---|---|---|
| `engineer` | Mọi việc: sửa định nghĩa, điều khiển sim, tiêm lỗi, chạy test, quản workspace/packs/training, duyệt `modelApproved`, ký FAT phía engineer, xóa tường minh kèm lý do + audit | Ký thay witness; xác nhận chứng kiến thay người khác |
| `witness` | Xem dữ liệu/kết quả/audit, chạy bước FAT được giao, ký + bình luận + tạo punch, ack alarm, xem training/packs/process/twin (phần không internal) | Sửa định nghĩa, điều khiển sim, thao tác HMI, quản workspace/packs |
| `instructor` | Điều khiển sim + tiêm lỗi cho buổi học, quản trị kịch bản/tạo/chấm phiên training, trạm giảng viên, xem dữ liệu/packs/process/twin | Sửa định nghĩa dự án, duyệt `modelApproved`, ký FAT, quản workspace/packs |
| `trainee` | Thao tác HMI/faceplate + ghi tag qua đường vận hành, xem alarm, chạy phiên training của mình, xem twin phần không internal | Xem dữ liệu kỹ thuật/audit/operator log, sửa định nghĩa, điều khiển sim tự do, đụng phiên người khác |

Token vai trò có dạng `vcs_<role>_…` với phần bí mật ngẫu nhiên dài;
server chỉ lưu **băm scrypt** của token trong `workspace.yaml`
(`auth.tokens.<role>`), không lưu token thô. Token thô chỉ hiện một
lần lúc tạo và phải giao cho đúng người qua kênh riêng. **Không**
dán token vào chat, ảnh chụp màn hình, file dự án, gói zip, hay tài
liệu lớp học; ai cầm token engineer là cầm quyền engineer. Tên hiển
thị (actor) nhập kèm token là nhãn tự khai cho audit/hiển thị, không
phải danh tính đã xác thực — roles-lite là rào chắn hiện trường cho
witness/trainee qua LAN, **không phải xác thực doanh nghiệp** (không
SSO, không MFA, không thu hồi theo người dùng ngoài việc đổi token
vai).

Mặc định server bind `127.0.0.1` (loopback): kết nối từ chính máy đó
không token được coi là engineer — tiện cho học tập một máy, và là
lý do không được coi "máy đang mở VCS" là máy an toàn để người khác
dùng chung. Bind ngoài loopback (LAN) mà chưa cấu hình token vai nào
thì server **từ chối khởi động** `AUTH-E003`. HTTPS LAN cần đặt **cả
hai** biến môi trường `VCS_TLS_CERT` + `VCS_TLS_KEY` (chứng chỉ/khóa
mkcert cho máy đích); đặt một trong hai, hoặc file không đọc được,
server dừng nêu lỗi — không tự rơi về HTTP lặng. Token sai/chưa xác
thực là `AUTH-E001`, vai không đủ quyền là `AUTH-E002`,
`workspace.yaml` sai schema/băm là `AUTH-E004`. Biến cũ
`VCS_ADMIN_TOKEN` đã deprecated, ánh xạ sang engineer kèm cảnh báo
`AUTH-W001` — chuyển sang token vai trong `workspace.yaml`.

**Giới hạn hiện hành cần biết trước khi hứa với hiện trường:**

- Màn **Môi trường** (`/env`) và **Cài đặt** (`/settings`) ở nhóm
  Hệ thống hiện là **placeholder chưa có màn thật**: chưa có giao
  diện tạo/thu hồi token trong webapp. Đường chính thức hôm nay là
  CLI `vcs token generate <role>` (bước 3): lệnh sinh token + băm
  scrypt và in đoạn `workspace.yaml` mẫu, quản trị viên tự dán
  **hash** vào file rồi khởi động lại server; người dùng nhập token
  qua nút **Vai trò** trên thanh trên. CLI cố ý không tự ghi
  `workspace.yaml` — mỗi vai chỉ một hash nên dán đè là xoay token,
  quyết định thu hồi token cũ thuộc quản trị viên. UI cấp/thu hồi/
  audit/hạn token vẫn chờ phase quản trị. Đừng tự chế băm scrypt
  bằng tay theo trí nhớ — sai định dạng là `AUTH-E004` và khóa cả
  lớp ngoài cửa.
- Chưa có bản đóng gói Electron/installer (waiver OQ-690), kiểm toán
  cuối perf/a11y/i18n và e2e hành trình GP1–GP10 trọn gói cũng đang
  hoãn theo waiver đó — đừng tuyên bố các cổng này đã đóng khi bàn
  giao vận hành.
- PWA offline chỉ precache tài sản giao diện; `/api` không qua cache
  nên **mất server local là không chạy được mô phỏng**, trang offline
  chỉ giải thích mất kết nối. Offline không phải chế độ vận hành độc
  lập.
- Pack chưa có chữ ký PKI: SHA256SUMS + ghim hash trong
  `packs.lock.yaml` là mỏ neo toàn vẹn duy nhất (`PCK-W001`). Chỉ
  cài pack từ nguồn tin cậy; sửa đồng bộ cả nội dung lẫn hash thì
  kiểm tra hash không phát hiện được.

## Làm theo từng bước

Chuẩn bị: server workspace bản sao của chương 2 đang chạy localhost,
vai engineer. Không bước nào trong chương cần token thật hay mở LAN.

1. Nhìn thanh trên cùng và thanh trạng thái cuối màn hình. Nút vai
   trò ghi **Vai trò: engineer (localhost)**; thanh trạng thái ghi
   `Controller: IDLE`, `Comms: 0`, `Problems: …`, tên dự án đang mở,
   `Baseline: …`, `Phiên bản: 0.1.0` và ở góc phải `engineer
   (localhost)`. Đây là cách kiểm nhanh ba điều trước mọi thao tác
   quản trị: đang ở dự án nào, vai gì, phiên bản nào. Nếu vai ghi
   khác engineer, nhiều nút sửa/quản trị sẽ ẩn hoặc bị server chặn
   403 — đó là quyền đang hoạt động, không phải lỗi giao diện.

2. Bấm nút **Vai trò: engineer (localhost)** để mở hộp **Token vai
   trò**. Đọc nguyên văn dòng giải thích: "Dán token vai trò được
   cấp (vcs_<role>_…). Token chỉ lưu trong sessionStorage của tab
   này, không lưu localStorage. Roles-lite là rào chắn hiện trường,
   không phải xác thực doanh nghiệp." Hộp có ô **Token**, ô **Tên
   hiển thị (actor, tùy chọn)**, nút **Kết nối với token này**,
   **Xóa token (về localhost nếu được)** và **Hủy**. Trong chương
   này bấm **Hủy** — không dán token mẫu, không chụp màn hình khi ô
   token có nội dung. Khi vận hành thật: mỗi người dán token vai của
   mình trên máy/tab của mình, đóng tab là hết sessionStorage; máy
   dùng chung phải **Xóa token** và đóng tab sau buổi làm việc, vì
   localhost không token vẫn là engineer cho người ngồi vào máy đó.

   ![Hộp Token vai trò mở trên màn Dự án workspace: dòng giải thích token chỉ lưu sessionStorage của tab và roles-lite không phải xác thực doanh nghiệp, ô Token trống, ô tên hiển thị, nút Kết nối với token này, Xóa token, Hủy](assets/ch21/role-token.png)

   *Hình 21.1 — (2) Hộp Token vai trò với ô Token trống: token chỉ
   ở sessionStorage của tab, actor là nhãn tự khai; chương này bấm
   Hủy, không nhập token.*

3. Kiểm phiên bản và cú pháp serve bằng CLI ở thư mục gốc mã nguồn:

   ```sh
   pnpm vcs version
   pnpm vcs serve --help
   ```

   Lệnh đầu in `vcs 0.1.0`. Trong help của `serve`, đọc hai option:
   `--port <n>` (mặc định 4170, env `VCS_PORT`) và `--host <h>` (mặc
   định `127.0.0.1`, env `VCS_HOST`), cùng `--no-comms` (không khởi
   động gateway Modbus/OPC UA — dùng khi học/quản trị không cần
   comms) và `--project <id>` (mở đích danh dự án trong workspace).
   Giữ mặc định host khi học một máy. Muốn phục vụ LAN cho
   witness/trainee, quản trị viên phải chuẩn bị trước: token vai
   trong `workspace.yaml` (thiếu là `AUTH-E003` từ chối khởi động),
   cặp `VCS_TLS_CERT` + `VCS_TLS_KEY` cho HTTPS, tường lửa chỉ mở
   cổng cần thiết trong mạng hiện trường — và vẫn nhớ token
   engineer không bao giờ phát cho lớp học. Cấp token từng vai
   bằng CLI chính thức (chạy trên máy quản trị, không chạy trong
   buổi học và không chụp màn hình output):

   ```sh
   pnpm vcs token generate witness
   ```

   Lệnh in token dạng `vcs_witness_<64 ký tự hex>` **đúng một
   lần** kèm đoạn mẫu `auth.tokens.witness: "scrypt$…"` và cảnh
   báo không chia sẻ. Quy trình quản trị viên: (1) sao chép token
   giao cho đúng người qua kênh riêng; (2) dán đoạn `auth:` mẫu
   vào `workspace.yaml` ở gốc workspace — chỉ dán **hash**
   `scrypt$…`, tuyệt đối không dán token thô; nếu file đã có
   `auth.tokens` thì chỉ thêm/đè dòng của vai đó; (3) khởi động
   lại server để nạp hash mới; (4) người dùng dán token ở nút
   **Vai trò** và kiểm vai hiển thị đúng. Vai hợp lệ là
   `engineer`/`witness`/`instructor`/`trainee`; vai sai lệnh báo
   lỗi rõ và exit 3, không sinh token. Mất/lộ token: chạy lại
   lệnh cho vai đó, dán đè hash và khởi động lại — token cũ hết
   hiệu lực ngay, đó là cách thu hồi duy nhất hiện nay (một hash
   cho mỗi vai, nên mọi người cùng vai dùng chung một token; cần
   thu hồi theo từng người thì chờ phase quản trị).

4. Về màn **Dự án** (nhóm Tổng quan). Mỗi thẻ dự án có nút **Mở**,
   **Ghim**, **Đổi tên**, **Nhân bản**, **Xuất zip**, **Lưu trữ**;
   phía trên có **Nhập zip**, **Tạo dự án**, ô tìm kiếm và bộ lọc
   **Tất cả/Đã ghim/Đã lưu trữ/Không hợp lệ**. Chỉ engineer quản trị
   workspace (tạo/mở/đóng/nhân bản/lưu trữ/xóa/nhập); witness/
   instructor xem danh sách, trainee không thấy. Serve trực tiếp một
   thư mục dự án (chương 1) thì các thao tác quản lý này khóa — muốn
   quản trị nhiều dự án phải serve thư mục workspace (chương 2).
   Thẻ ghi **Đang mở** là dự án server đang phục vụ; tại một thời
   điểm chỉ mở một dự án.

   ![Màn Dự án của workspace hai dự án mẫu crusher-sequence và motor-interlock đang mở, mỗi thẻ có nút Mở Ghim Đổi tên Nhân bản Xuất zip Lưu trữ, phía trên có Nhập zip và Tạo dự án](assets/ch21/projects-workspace.png)

   *Hình 21.2 — (4) Màn Dự án khi serve workspace: thẻ Đang mở là
   dự án server đang phục vụ; Xuất zip/Nhập zip là đường backup
   từng dự án ở bước 5.*

5. Backup một dự án: bấm **Xuất zip** trên thẻ **Motor Interlock**,
   bấm **Bắt đầu xuất**, chờ job `done`: hộp thoại hiện rõ **Tên
   file** (`motor-interlock.zip`), kích thước, số file, **SHA-256
   gói zip** và **SHA-256 manifest (vcs-package.json)** để đối
   chiếu sau khi **Tải gói zip** (hotfix P6.7.5/OQ-711; kit trước
   hotfix không hiện tên/hash trong hộp). Lưu file zip ra ngoài
   thư mục workspace (ví dụ ổ sao lưu của lớp học) kèm hai hash
   trên. Gói xuất có manifest/hash; khi **Nhập zip**, hệ thống
   verify manifest/hash và từ chối id trùng — gói bị sửa sau xuất
   báo lệch manifest (`PJ-E013`), entry nguy hiểm kiểu zip-slip bị
   `PJ-E014`. Gói xuất **loại trừ file bí mật** như `workspace.yaml`
   (chứa băm token), `.env*`, file token, `.git`, `node_modules`
   và đếm số file loại trừ bằng cảnh báo `PJ-W002` — đọc cảnh báo
   đó thay vì tưởng gói chứa mọi thứ. CLI song song cùng việc:
   `vcs workspace export`/`vcs workspace import` (chương 2, phụ lục
   E). Backup cả workspace cho vận hành dài hạn: dừng server, chép
   toàn bộ thư mục workspace (gồm `workspace.yaml` — cất riêng như
   bí mật vì chứa băm token, không gửi kèm gói dự án), rồi **thử
   khôi phục** trên thư mục/thư mục máy khác và mở thử dự án +
   kiểm Problems trước khi coi bản sao là backup. Chưa có lịch
   backup tự động trong VCS — lịch sao lưu là quy trình của hiện
   trường, ghi rõ ai chạy, giữ mấy bản, khôi phục thử bao lâu một
   lần. Dữ liệu chạy (`.vcs/` store, artifact, kết quả FAT/training
   đã đóng dấu) là append-only: sửa tay DB/artifact làm lệch hash
   (`STO-E002`/`STO-E003`), khôi phục từ backup chứ không vá tay.

6. Quản trị packs: mở **Thư viện** ở nhóm **Thiết kế & dữ liệu**.
   Tab **Có sẵn (built-in)** liệt kê **8 pack lõi**:
   `core-equipment`, `core-hmi`, `core-reports`, `core-scenarios`,
   `core-sequences`, `core-training`, `core-twin` (synthetic,
   chương 19) và `process-kit`, kèm version/nguồn/trạng thái/nút
   **Chi tiết**/**Bật**. Tab **Đã cài** hiện pack workspace/dự án và
   built-in đã ghim. Luật ưu tiên khi trùng id: **dự án > workspace
   > built-in**; bản nguồn thấp bị che (shadowed) hiện `PCK-W002`,
   không dùng lặng. Bật pack cho dự án ghi ghim source + version +
   hash vào `packs.lock.yaml` để tái lập đúng bản; bản đã ghim mất
   hoặc hash lệch là trạng thái riêng (`PCK-W003`/`PCK-E007`), hệ
   thống không tự rơi xuống nguồn khác. Chỉ engineer cài/bật/tắt/gỡ
   lock/nâng cấp/tạo pack; witness/instructor xem đầy đủ, trainee
   chỉ thấy pack đã bật của dự án mình dạng rút gọn. Kiểm bằng CLI:

   ```sh
   pnpm vcs packs list vcs-workspace/motor-interlock
   ```

   Kết quả liệt kê 8 pack built-in dạng `* core-twin@1.0.0 [builtin]
   available — Twin 3D mẫu (synthetic)` và dòng chốt `8 pack …; * =
   bản hiệu lực theo ưu tiên dự án > workspace > built-in`. Cài pack
   mới từ zip/thư mục chỉ từ nguồn tin cậy: chưa PKI (`PCK-W001`),
   hash là mỏ neo duy nhất.

7. PWA và offline: webapp có manifest cài app (tên **Virtual
   Commissioning Studio**, tên ngắn **VCS**, hiển thị standalone,
   icon 192/512) và service worker precache tài sản giao diện; khi
   navigation rớt mạng, trang offline song ngữ hiện nút **Thử lại**
   để tải lại. Kiểm chứng đúng kỳ vọng: dừng server hoặc ngắt mạng
   rồi tải lại trang — bạn có thể thấy vỏ giao diện/trang offline,
   nhưng dữ liệu dự án, mô phỏng, Problems, FAT/training đều cần
   `/api` của server local nên **không vận hành được khi server
   tắt**. Đừng hứa với hiện trường "cài PWA là chạy offline độc
   lập"; muốn dùng trên tablet trong LAN vẫn cần server chạy trên
   máy chủ lớp học + token vai + HTTPS như bước 3, và tablet/rig
   thật cho kịch bản đó chưa được kiểm chứng trong tutorial này.

8. Đọc hai mục cuối nhóm **Hệ thống** để không hứa quá: **Môi
   trường** và **Cài đặt** hiện là placeholder chưa có màn riêng,
   chữ trên màn trỏ đường hiện hành (thanh trạng thái, nút vai trò,
   CLI `vcs token generate`), không phải màn quản trị thật;
   **Giao diện cũ** đi
   qua redirect sang route mới của dự án đang mở (bảng redirect 9
   view ở [phụ lục C](phu-luc-c-thuat-ngu.md)), không phải app riêng.
   Quản trị hôm nay gồm đúng những gì chương đã đi qua: nút vai trò/
   token, CLI `vcs token generate` + `workspace.yaml` do quản trị
   viên dán hash, màn Dự án, Thư viện packs, CLI và quy trình
   backup của hiện trường.

## Kết quả phải thấy

- Thanh trên ghi **Vai trò: engineer (localhost)**, thanh trạng
  thái ghi `Phiên bản: 0.1.0` và dự án đang mở; hộp **Token vai trò**
  giải thích sessionStorage + roles-lite không phải xác thực doanh
  nghiệp, ô token trống khi bạn bấm **Hủy**.
- `pnpm vcs version` in `vcs 0.1.0`; `serve --help` cho thấy mặc
  định `--host 127.0.0.1`, `--port 4170`; `pnpm vcs token generate
  --help` cho thấy cú pháp cấp token theo vai (không chạy sinh
  token thật trong buổi học).
- Màn **Dự án** có đủ **Mở/Ghim/Đổi tên/Nhân bản/Xuất zip/Lưu trữ**
  từng thẻ và **Nhập zip/Tạo dự án** phía trên; xuất zip motor-
  interlock ra file có manifest/hash, cảnh báo loại trừ bí mật nếu
  có (`PJ-W002`).
- `pnpm vcs packs list …` liệt kê **8 pack** built-in, dòng chốt
  nêu ưu tiên dự án > workspace > built-in.
- Bạn nêu được: bind LAN thiếu token bị `AUTH-E003` từ chối khởi
  động; HTTPS cần cả `VCS_TLS_CERT` + `VCS_TLS_KEY`, thiếu một là
  dừng nêu lỗi không rơi HTTP; PWA offline không chạy mô phỏng khi
  server tắt.

## Checkpoint

- [ ] Bạn chỉ được vai/dự án/phiên bản trên shell và giải thích vì
  sao localhost không token = engineer là tiện ích học tập, không
  phải mô hình an toàn máy dùng chung.
- [ ] Bạn phân biệt bốn vai theo việc được làm, đặc biệt witness ký
  FAT nhưng không sửa định nghĩa, instructor điều khiển buổi học
  nhưng không duyệt `modelApproved`, trainee chỉ HMI + phiên mình.
- [ ] Bạn nêu đúng điều kiện LAN: token vai trong `workspace.yaml`
  trước khi bind ngoài loopback (`AUTH-E003`), HTTPS cả cặp cert/
  key, token không chia sẻ và không nằm trong gói zip/ảnh chụp;
  bạn mô tả được quy trình `vcs token generate <role>` → giao
  token kênh riêng → dán hash vào `workspace.yaml` → khởi động
  lại server, và xoay token bằng cách dán đè hash.
- [ ] Bạn xuất được zip một dự án, đọc cảnh báo loại trừ bí mật, và
  nêu quy trình backup workspace + thử khôi phục; `packs list` cho
  đúng 8 pack và bạn giải thích ghim `packs.lock.yaml` + chưa PKI.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Nút sửa/quản trị ẩn hoặc bấm bị 403 `AUTH-E002` | Vai hiện tại không đủ quyền; menu ẩn chỉ là hiển thị, server ép quyền thật | Kiểm nút **Vai trò**; đăng nhập token vai đúng việc được cấp. Không mượn token engineer để "cho nhanh" |
| Token bị từ chối `AUTH-E001` | Token sai vai/sai chuỗi, token đã bị xoay (hash đã dán đè), hoặc dán thừa khoảng trắng | Dán lại đúng token được cấp qua kênh riêng; nếu vẫn lỗi, quản trị viên kiểm `auth.tokens` trong `workspace.yaml`, cấp lại bằng `vcs token generate <role>` + dán đè hash + khởi động lại server — không gửi token qua chat/ảnh để nhờ kiểm |
| Server không khởi động khi bind LAN, `AUTH-E003` | Bind ngoài loopback nhưng chưa cấu hình token vai nào | Cấu hình token vai trong `workspace.yaml` trước, hoặc bind lại `127.0.0.1`. Đây là chặn an toàn đúng thiết kế |
| Server dừng nêu lỗi TLS | Đặt một trong `VCS_TLS_CERT`/`VCS_TLS_KEY`, hoặc file cert/key không đọc được/không khớp máy | Đặt cả hai file mkcert đúng máy đích, kiểm quyền đọc; hệ thống cố ý không rơi về HTTP lặng |
| `AUTH-E004` khi khởi động | `workspace.yaml` sai schema hoặc `auth.tokens.<role>` không phải băm scrypt đúng định dạng (ví dụ dán token thô vào file) | Quản trị viên sinh lại bằng `vcs token generate <role>` và dán đúng đoạn `auth.tokens.<role>: "scrypt$…"` lệnh in ra; chỉ lưu băm, không dán token thô, không tự chế băm bằng tay |
| Cảnh báo `AUTH-W001` | Còn dùng `VCS_ADMIN_TOKEN` cũ ánh xạ engineer | Chuyển sang token vai trong `workspace.yaml`; biến cũ sẽ bị bỏ ở bản sau |
| Không tạo/nhân bản/lưu trữ được dự án | Đang serve trực tiếp một thư mục dự án, hoặc vai không phải engineer | Serve thư mục workspace (chương 2) bằng vai engineer; serve một dự án chỉ để học/chạy dự án đó |
| Nhập zip bị từ chối `PJ-E012`/`PJ-E013`/`PJ-E014` | Gói không phải gói VCS xuất, nội dung lệch manifest/hash, hoặc entry zip nguy hiểm | Chỉ nhập gói do **Xuất zip**/`vcs workspace export` sinh; gói lệch hash coi như hỏng/bị sửa — lấy lại từ backup, không sửa manifest cho khớp |
| Pack đã bật bỗng báo thiếu bản đã ghim/hash lệch | Pack trong workspace/dự án bị xóa/đổi nội dung sau khi ghim `packs.lock.yaml` | Khôi phục đúng bản đã ghim, hoặc engineer bật lại/gỡ lock tường minh; hệ thống không tự dùng bản nguồn khác |
| Cài PWA xong tắt server vẫn không mở được dự án | PWA chỉ precache giao diện; `/api` không qua cache, dữ liệu/mô phỏng cần server local | Chạy lại server rồi bấm **Thử lại**; coi PWA là vỏ tiện lợi, không phải bản offline độc lập |

## Vì sao bước này tồn tại

Mọi bằng chứng ở các chương trước — test, FAT, debrief — chỉ đáng
tin nếu biết ai đã làm gì với quyền nào, dữ liệu khôi phục được khi
máy hỏng, và pack/model dùng chung không lặng lẽ đổi phiên bản.
Roles-lite + token băm scrypt + bind localhost mặc định là hàng rào
vừa đủ cho hiện trường một máy chủ lớp học, với điều kiện người vận
hành hiểu giới hạn của nó: actor tự khai, không xác thực doanh
nghiệp, localhost là engineer. Quản trị tốt trong VCS vì thế gồm cả
việc không hứa quá: chưa màn Cài đặt/Môi trường thật, cấp token
bằng CLI chứ chưa có giao diện cấp/thu hồi/audit, chưa PKI cho
pack, chưa Electron/PWA offline độc
lập. Nói rõ các giới hạn đó trước buổi FAT/lớp học rẻ hơn nhiều so
với phát hiện giữa buổi rằng token engineer đã phát cho cả lớp.

## Bài tập

1. Không nhập token thật: mở hộp **Token vai trò**, đọc dòng giải
   thích, bấm **Hủy**. Viết lại bằng lời của bạn ba điều: token lưu
   ở đâu trong trình duyệt, actor là gì, vì sao máy dùng chung phải
   xóa token + đóng tab.
2. Chạy `pnpm vcs packs list` cho bản sao crusher-sequence và so với
   motor-interlock: số pack built-in có đổi không? Giải thích vì sao
   bật `core-twin` cho một dự án không tự bật cho dự án kia.
3. Lập checklist backup tuần cho lớp học 10 máy dùng một server:
   xuất zip dự án nào, chép workspace khi nào, cất `workspace.yaml`
   ở đâu, thử khôi phục ra sao, ai giữ token engineer. Đối chiếu
   [phụ lục D](phu-luc-d-checklist-du-an-that.md).

**Đáp án/kết quả kỳ vọng:** (1) Token chỉ ở sessionStorage của tab,
không localStorage; actor là nhãn hiển thị/audit tự khai, không phải
danh tính đã xác thực; máy dùng chung còn token/tab mở thì người sau
thừa hưởng vai đó, và localhost không token vốn đã là engineer nên
phải xóa token, đóng tab, khóa máy. (2) Vẫn **8 pack** built-in —
danh sách built-in không phụ thuộc dự án; trạng thái bật/ghim nằm
trong `packs.lock.yaml` của từng dự án nên bật cho dự án này không
lan sang dự án kia. (3) Checklist đạt khi có: dừng server trước khi
chép workspace, zip từng dự án quan trọng kèm đọc cảnh báo `PJ-W002`,
`workspace.yaml` cất riêng như bí mật không gửi kèm gói, khôi phục
thử trên thư mục khác + mở dự án kiểm Problems, token engineer chỉ
quản trị viên giữ và không phát cho lớp. Đáp án gọn cũng có ở
[phụ lục F](phu-luc-f-dap-an.md).
