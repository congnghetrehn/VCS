# Chương 1 — Cài, chạy, mở crusher và tour giao diện

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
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

Bạn chạy được VCS theo đúng hình thức bàn giao hiện tại — server cục
bộ từ mã nguồn + trình duyệt, chưa có installer/Electron — mở dự án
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

## Làm theo từng bước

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

6. Mở trình duyệt tới `http://127.0.0.1:4170/`. Bạn vào màn **Dự
   án**: thẻ **Crusher Sequence** có nhãn **Đang mở** và id
   `crusher-sequence`. Dòng thông báo "Đang serve trực tiếp một dự
   án: tạo/nhân bản/lưu trữ/xóa/nhập cần serve thư mục workspace" là
   đúng khi serve một dự án; quản lý nhiều dự án là chương 2. Bấm
   **Mở** trên thẻ, hoặc bấm **Tổng quan** ở menu trái.

   ![Màn Dự án: thẻ Crusher Sequence đang mở, menu 6 nhóm bên trái, sim bar phía trên, dock Problems/Event log/Jobs và thanh trạng thái phía dưới](assets/ch01/projects.png)

   *Hình 1.1 — (5) Server đang phục vụ một dự án nên thẻ ghi Đang mở;
   (6) nút Mở trên thẻ Crusher Sequence; menu trái đã hiện đủ 6 nhóm
   workflow; thanh trạng thái cuối màn hình đã ghi Controller: IDLE
   và Problems: 0 error · 30 warning.*

7. Ở màn **Dashboard dự án — Crusher Sequence**, đi một vòng giao
   diện theo thứ tự trên xuống, trái sang phải, chưa bấm **Chạy**:

   - Thanh trên: logo **VCS**, ô chọn dự án
     `Crusher Sequence (đang mở)`, nhãn **Đã kết nối**, ô
     **Tìm kiếm / lệnh Ctrl+K**, **Vai trò: engineer (localhost)**,
     chọn ngôn ngữ **Tiếng Việt**, chọn giao diện **Sáng**, nút
     **Trợ giúp**.
   - Sim bar **Điều khiển mô phỏng**: **Chạy**, **Tạm dừng**, **Bước**,
     **Đặt lại**, **Tốc độ 1×**, **Thời gian mô phỏng: 00:00.000**,
     **Số bước: 0**, **PLC scan: 0 · Lỗi PLC: 0**,
     **Trạng thái: IDLE**, **Đang trễ (lagging): FALSE**.
   - Menu trái 6 nhóm: **Tổng quan** (Dự án, Tổng quan) ·
     **Thiết kế & dữ liệu** (Dữ liệu, Mô hình, Thư viện) ·
     **Điều khiển & mô phỏng** (Controller, Chạy, HMI, 3D Twin) ·
     **Kiểm chứng & nghiệm thu** (Kiểm chứng, Audit, FAT, Báo cáo) ·
     **Huấn luyện** (Huấn luyện) · **Hệ thống** (Môi trường, Cài đặt,
     Giao diện cũ, Trợ giúp). Lưu ý trung thực: **Môi trường** và
     **Cài đặt** hiện là màn placeholder chưa tới phase triển khai,
     bấm vào sẽ thấy thông báo đó thay vì chức năng thật.
   - Vùng giữa: banner **Chưa có baseline hiện hành** kèm
     **Tạo baseline mới** (chưa bấm ở chương này), thẻ **Đi theo
     workflow** đúng 6 nhóm, và **Pipeline sẵn sàng (số đếm thật)**
     bắt đầu bằng Dữ liệu: tags 63.
   - Panel **Chi tiết** bên phải: route hiện tại, module, dự án,
     `Problems: 0 error · 30 warning`, `Jobs: 0`.
   - Dock dưới cùng: ba tab **Problems (30)**, **Event log (0)**,
     **Jobs (0)**.
   - Thanh trạng thái cuối màn hình: `Controller: IDLE`,
     `Comms: 0` (vì bạn chạy `--no-comms`),
     `Problems: 0 error · 30 warning`, `Dự án: Crusher Sequence`,
     `Baseline: Chưa có baseline hiện hành`, `Phiên bản: 0.1.0`,
     `engineer (localhost)`.

   ![Dashboard Crusher Sequence: thanh trên, sim bar IDLE, menu 6 nhóm workflow, thẻ Đi theo workflow, panel Chi tiết ghi Problems 0 error 30 warning, dock và thanh trạng thái](assets/ch01/shell-dashboard.png)

   *Hình 1.2 — (7) Tour một màn hình: thanh trên và sim bar ở trên
   cùng; menu 6 nhóm bên trái (Thư viện thuộc Thiết kế & dữ liệu);
   thẻ Đi theo workflow ở giữa; panel Chi tiết bên phải; dock
   Problems (30)/Event log (0)/Jobs (0) và thanh trạng thái
   Controller: IDLE ở dưới cùng.*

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
    mở danh sách lệnh/màn hình kèm tên nhóm workflow, ví dụ
    `Run console: Tổng quan`, `HMI workspace`, `Sinh test tự động`,
    `Quy trình FAT`. Nhấn **Esc** để đóng mà không đi đâu cả. Phím
    tắt còn lại của khung: **?** mở Help ở bước 11, **Esc** đóng
    panel/palette đang mở.

    ![Command palette mở bằng Ctrl+K trên Dashboard, liệt kê lệnh Run console, HMI, kiểm chứng và FAT](assets/ch01/command-palette.png)

    *Hình 1.4 — (10) Command palette Ctrl+K: gõ để lọc lệnh/màn hình
    thay vì nhớ đường menu; Esc đóng và ở nguyên màn hiện tại.*

11. Bấm **Trợ giúp** ở thanh trên (hoặc nhấn **?** khi không đang gõ
    trong ô nhập). Panel Help mở đúng chủ đề của màn hiện tại — Help
    theo ngữ cảnh — và có ô tìm kiếm theo từ khóa/mã diagnostic.
    Nhấn **Esc** để đóng; tiêu điểm trả về nút **Trợ giúp**. Mục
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
- [ ] Bạn chỉ được Thư viện ở nhóm Thiết kế & dữ liệu, 3D Twin ở
  nhóm Điều khiển & mô phỏng, và mở/đóng được dock Problems,
  Event log, Jobs, command palette Ctrl+K, Help bằng nút
  **Trợ giúp** hoặc phím **?**.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `pnpm: command not found` hoặc Node không phải v22 | Chưa cài đúng Node 22/pnpm 10, hoặc pnpm chưa trên PATH | Cài Node 22 + pnpm 10, hoặc thay `pnpm` bằng `npx -y pnpm@10.15.0` ở mọi lệnh; kiểm lại bước 1 |
| Mở `127.0.0.1:4170` báo không kết nối được | Server chưa chạy, đã Ctrl+C, hoặc terminal serve báo lỗi nạp dự án | Chạy lại bước 5 và đọc lỗi nguyên văn trong terminal; lỗi nạp dự án thì chạy bước 3 `validate` để xem diagnostic |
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

1. Không nhìn bảng ở bước 7, dùng Ctrl+K tìm và ghi lại: **Thư viện**
   thuộc nhóm nào, **3D Twin** thuộc nhóm nào, **Audit** thuộc nhóm
   nào? Đóng palette bằng Esc, không điều hướng.
2. Mở dock Problems, dùng ô **Tìm** và bộ lọc mức để tự đếm lại hai
   nhóm `CON-W006` và `DR-008`. Ghi số đếm của bạn trước khi xem đáp
   án.

**Đáp án/kết quả kỳ vọng:** (1) Thư viện — Thiết kế & dữ liệu;
3D Twin — Điều khiển & mô phỏng; Audit — Kiểm chứng & nghiệm thu.
(2) `CON-W006` = 23 dòng, `DR-008` = 7 dòng, tổng 30 warning, 0 error.
Đếm lệch thì kiểm bạn có đang lọc theo mức/nguồn khác **Tất cả** không
trước khi kết luận số liệu sai.
