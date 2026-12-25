# Chương 11 — HMI, faceplate và kiosk: mặt vận hành của mô phỏng

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 45–60 phút · Tiên quyết: chương 10,
> crusher mở sạch (bản sao được phép tạo màn hình sân tập) · Phiên
> bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng chạy thật. Ảnh chụp: theme Sáng, tiếng Việt,
> khung 1440×900, Chromium headless (swiftshader) từ server thật
> phục vụ bản sao crusher-sequence, chụp 2026-12-25; chú thích đánh
> số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn tạo một màn hình HMI từ mẫu trong **HMI workspace**, mở
**designer** đọc palette widget/symbol và panel thuộc tính, chạy
**runtime** + **kiosk**, quản lý **symbol** (11 symbol chuẩn, import
SVG qua sanitizer), và đọc **faceplate** thiết bị với luật MEM:
thiếu tag MEM thì faceplate chỉ đọc kèm lý do — đúng trạng thái mọi
thiết bị crusher mẫu. Vận hành qua HMI ghi operator log (chương 10).

## Khái niệm trong 5 phút

HMI của VCS tách ba mặt: **workspace** quản lý danh sách màn hình,
mẫu, symbol dùng-ở-đâu, điều hướng giữa các màn; **designer** là nơi
bố trí widget/symbol lên màn, gắn tag, kiểm vấn đề, publish bản
nháp; **runtime** là mặt vận hành người trực ca nhìn và thao tác,
kiosk ẩn khung phụ cho tablet/màn hình treo tường. Màn hình là dữ
liệu dự án: tạo/sửa/publish đều là thay đổi phải truy vết như code.

**Faceplate** là panel điều khiển chuẩn theo loại thiết bị —
motor/VFD/valve/analog/PID/group. Luật an toàn cốt lõi ghi ngay đầu
màn Faceplate: lệnh chỉ ghi tag **MEM**
(`hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint`); **thiếu
MEM thì chỉ đọc kèm lý do**; engineer/trainee ra lệnh,
witness/instructor xem. Crusher mẫu không khai tag MEM cho thiết bị
nào nên mọi faceplate đều **Chỉ đọc (thiếu MEM hoặc vai chỉ xem)** —
đó là thiết kế an toàn đúng, không phải HMI hỏng: muốn ra lệnh qua
faceplate, dự án phải khai tag MEM và logic PLC phải xử lý chúng,
không ghi tắt vào RUN_CMD. PID faceplate cũng vậy: PID_Compact/
PID-W001 không phải bằng chứng hãng (chương 0/6).

**Symbol** là hình thiết bị dùng lại: 11 symbol chuẩn (conveyor,
fan, instrument, motor, motor_vfd…) theo danh mục
discrete/drives/instruments/valves/vessels, cộng symbol dự án import
từ SVG qua **sanitizer strict** — SVG chứa script/handler bị từ
chối ồn ào, không lặng lẽ cắt rồi dùng. Symbol chuẩn không sửa/xóa
trực tiếp; ghi đè bằng import cùng id rồi bấm nút ghi đè hiện ra
sau lần từ chối trùng id (bước 5). Mỗi symbol ghi
**Dùng ở** màn hình nào, chưa dùng thì ghi "Chưa dùng ở màn hình
nào".

Giới hạn tablet/kiosk đã biết (OQ-689): drawer menu tablet đóng bằng
scrim/nút đóng/chọn mục, chưa có Escape/focus-trap đầy đủ; kiosk ẩn
khung phụ của trang nhưng **chưa khóa trainee khỏi shell** — khóa
phiên huấn luyện là việc của chương 20. Đừng dùng kiosk hiện tại như
khóa an toàn vận hành.

## Làm theo từng bước

Crusher bản sao đang mở. Tạo màn hình là ghi dữ liệu vào bản sao —
không làm trên mẫu gốc dùng chung.

1. Menu **Điều khiển & mô phỏng → HMI** (route
   `/p/crusher-sequence/hmi/screens`). Màn **HMI workspace** ghi
   "Màn hình, symbol dùng-ở-đâu, mẫu màn hình và kiosk. Vận hành ghi
   operator log", hàng link **Quản lý symbol**, **Operator log**,
   **Danh sách alarm**, **Trend**, **Faceplate**, ô **Tìm màn
   hình**, và **Chưa có màn hình nào khớp** — crusher mẫu không kèm
   màn HMI nào. Khối **Tạo màn hình từ mẫu**: **Mẫu** (Màn trống/
   Tổng quan/Động cơ), **Id màn hình**, **Tiêu đề**, nút **Tạo màn
   hình**, mô tả mẫu đổi theo lựa chọn (Màn trống: "Màn hình trống
   để tự bố trí widget").

   ![HMI workspace crusher chưa màn hình: link quản lý symbol operator log alarm trend faceplate, khối tạo màn hình từ mẫu với mẫu id tiêu đề](assets/ch11/hmi-screens.png)

   *Hình 11.1 — (1) HMI workspace trống của crusher mẫu và khối
   tạo màn hình từ mẫu. Mẫu không kèm màn hình là trạng thái đúng.*

2. Tạo màn sân tập: **Mẫu** = **Tổng quan**, **Id màn hình** =
   `tutorial-main`, **Tiêu đề** = `Tutorial Main`, bấm **Tạo màn
   hình**. Màn ghi **Thành công — Đã tạo màn hình: tutorial-main**;
   thẻ màn hình hiện `Tutorial Main`, id `tutorial-main`, ghi chú
   **Chưa có đường tới** (chưa màn nào điều hướng tới nó), **2
   widget**, và ba nút **Chạy** (runtime), **Thiết kế** (designer),
   **Kiosk**. Mô tả mẫu Tổng quan ghi "Tiêu đề + khung vùng, chưa
   gắn tag giả" — mẫu không bịa tag, gắn tag là việc của bạn ở
   designer. Điều hướng là dữ liệu phải thiết kế: màn không đường
   tới là màn mồ côi người vận hành không tìm thấy lúc sự cố.

3. Bấm **Thiết kế**. Designer mở route
   `/p/crusher-sequence/hmi/designer/tutorial-main`: thanh trên có
   **Về workspace**, **Operator log**, **Danh sách alarm**, **← Về
   runtime**, tên màn, **Bản nháp chưa lưu**, **Hoàn tác/Làm lại**,
   **Chế độ thử**, **Import/Export/Publish**, **Bắt lưới (10 px)**,
   zoom **Thu nhỏ/100%/Phóng to/Vừa khung**, **Trợ giúp phím tắt
   (?)**. **Palette** trái liệt kê widget: Hình chữ nhật, Chữ, Đèn,
   Nút, Số, Thanh mức, Trend, rồi symbol thiết bị Băng tải, Quạt,
   Thiết bị đo, Động cơ, Động cơ biến tần, Bơm, Silo, Công tắc, Bồn
   chứa, Van điều tiết, Van đóng/mở. Panel phải **Thuộc tính** ghi
   "Chưa chọn widget nào", **Vấn đề** ghi "Không có vấn đề." Đọc
   hai panel này trước khi kéo thả bất cứ thứ gì: thuộc tính là nơi
   gắn tag/đơn vị/giới hạn, Vấn đề là cổng kiểm của designer —
   publish khi còn vấn đề là đẩy lỗi ra runtime. Chương này không
   publish; đóng designer bằng **Về workspace** và bỏ bản nháp nếu
   được hỏi, hoặc giữ bản nháp trong bản sao sân tập.

   ![Designer màn Tutorial Main: palette widget và symbol thiết bị bên trái, canvas giữa, thuộc tính và vấn đề bên phải, bản nháp chưa lưu và nút Publish trên thanh công cụ](assets/ch11/hmi-designer.png)

   *Hình 11.2 — (3) Designer: palette trái, thuộc tính/vấn đề
   phải, bản nháp chưa lưu. Publish là cổng đưa bản nháp thành màn
   vận hành.*

4. Về workspace, bấm **Chạy** trên thẻ `tutorial-main`: runtime mở
   route `/p/crusher-sequence/hmi/runtime/tutorial-main`, hiện màn
   **Tutorial Main** với link **Về workspace**, **Operator log**,
   **Danh sách alarm**. Đây là mặt người vận hành thấy; widget gắn
   tag sẽ sống theo sim time, nút lệnh ghi tag qua cùng đường journal
   + operator log như Watch. Bấm **Kiosk** trên thẻ (hoặc nút
   **Toàn màn hình** trong runtime) để vào chế độ kiosk ẩn khung
   phụ; **Thoát kiosk** để ra. Nhớ giới hạn: kiosk chưa khóa
   trainee khỏi shell, thiết bị không hỗ trợ Wake Lock thì màn hình
   tắt theo hệ thống — treo tablet vận hành thật phải tính cả hai.

   ![Runtime màn Tutorial Main: tiêu đề màn hình, link về workspace operator log danh sách alarm, khung vận hành trống chờ widget gắn tag](assets/ch11/hmi-runtime.png)

   *Hình 11.3 — (4) Runtime của màn mẫu Tổng quan: khung tiêu đề
   chưa gắn tag giả. Gắn widget/tag ở designer rồi publish mới có
   số sống ở đây.*

5. **Quản lý symbol** (route `/p/crusher-sequence/hmi/symbols`):
   **Symbol manager** ghi "Symbol chuẩn + symbol dự án; import SVG
   qua sanitizer strict, từ chối ồn ào nếu không qua." Ô **Tìm
   symbol**, lọc **Danh mục** Tất cả/discrete/drives/instruments/
   valves/vessels; danh sách 11 symbol **Chuẩn** (Băng tải conveyor,
   Quạt fan, Thiết bị đo instrument, Động cơ motor, Động cơ biến
   tần motor_vfd…) đều ghi **Chưa dùng ở màn hình nào** trên mẫu
   chưa màn hình. Khối **Import symbol SVG** có bốn trường bắt
   buộc điền đủ: **Id symbol**, **Tiêu đề**, **Danh mục** (ô chữ tự
   do, không phải danh sách chọn), **File .svg** (chọn file thì nội
   dung tự đổ vào ô **Nội dung SVG**), và nút **Import** — **không
   có ô tick ghi đè**; ghi chú symbol chuẩn không sửa/xóa trực
   tiếp, import cùng id để ghi đè bằng bản dự án. Thực hành trên
   bản sao, điền đúng từng trường: **Id symbol** =
   `tutorial-conveyor`, **Tiêu đề** = `Băng tải tutorial`,
   **Danh mục** = `drives` (băng tải thuộc nhóm truyền động như
   symbol conveyor chuẩn), **File .svg** =
   `training-data/ch11/symbol-mau.svg` (kit; mã nguồn
   `docs/tutorial/training-data/ch11/symbol-mau.svg`), rồi bấm
   **Import** — kỳ vọng thông báo **Đã import symbol:
   tutorial-conveyor** và symbol xuất hiện trong danh sách với
   nhãn **Dự án**, danh mục `drives`. Bỏ trống **Danh mục** (hoặc
   Tiêu đề) thì server từ chối `HMI-E007 … category: Too small:
   expected string to have >=1 characters` và không tạo symbol —
   trường bắt buộc thật, không phải trang trí. Ghi đè đi theo trình
   tự hai nhịp: import lại **cùng id** `tutorial-conveyor` (đủ
   trường như trên) → hệ thống từ chối `HMI-E007` "symbol dự án
   'tutorial-conveyor' đã tồn tại — gửi overwrite kèm expectedEtag
   để ghi đè tường minh", **lúc đó** nút **Ghi đè bản dự án hiện
   có** mới xuất hiện cạnh nút Import; bấm nút đó mới thay bản cũ
   (UI tự gửi etag bản hiện tại kèm theo, bạn không gõ etag). Chưa
   thấy nút ghi đè nghĩa là chưa có lần import trùng id nào bị từ
   chối — đừng tìm ô tick. Rồi thử
   `training-data/ch11/symbol-doc.svg` (SVG chứa `<script>` và
   `onclick`) với id `tutorial-doc`, Tiêu đề `Symbol độc`, Danh
   mục `drives`: kỳ vọng sanitizer từ chối `HMI-E005` (phần tử
   `<script>` bị cấm, thuộc tính `onclick` bị cấm) và không tạo
   symbol. Kết quả khác kỳ vọng (đặc biệt symbol-doc được nhận) là
   lỗi an toàn phải dừng và báo nguyên văn, không dùng symbol đó.

   ![Symbol manager: danh sách symbol chuẩn conveyor fan instrument motor motor_vfd theo danh mục, mỗi symbol ghi chưa dùng ở màn hình nào](assets/ch11/hmi-symbols.png)

   *Hình 11.4 — (5) Symbol manager: 11 symbol chuẩn theo danh mục,
   chưa dùng ở màn nào trên mẫu trống. Import SVG đi qua sanitizer
   strict.*

6. **Faceplate** (route `/p/crusher-sequence/hmi/faceplates`): đọc
   dòng luật đầu màn về tag MEM và vai ra lệnh. Danh sách có **14
   faceplate** — 13 thiết bị của crusher cộng một faceplate nhóm:
   AF01 motor_vfd Động cơ VFD, BC01/BC02/BC03 conveyor_simple Động
   cơ, BIN01 silo_bin Analog, CR01/FN01/OP01 motor_dol Động cơ,
   CT01/TT01 analog_sensor Analog, LSH01/LSHH01/**PS01** switch_di
   Analog, và **crusher — Nhóm/Sequence** (faceplate nhóm của cả
   dây chuyền, không phải thiết bị thứ 14 trong topology). **Cả 14
   đều "Chỉ đọc (thiếu MEM hoặc vai chỉ xem)"** kèm nút **Mở
   faceplate** — mọi nút lệnh bị vô hiệu vì thiếu role MEM, kể cả
   lệnh của faceplate nhóm. Mở faceplate
   BC01 để xem trạng thái/feedback ở chế độ chỉ đọc; nút lệnh không
   ghi được vì dự án không khai `hmiStart/hmiStop/…` cho BC01. Muốn
   vận hành qua faceplate ở dự án thật: khai tag MEM, logic PLC xử
   lý MEM như lệnh vận hành có liên động, kiểm vai ra lệnh, rồi mới
   mở quyền — không bao giờ nối nút HMI thẳng vào RUN_CMD cho nhanh.

   ![Danh sách faceplate crusher: AF01 VFD BC01 BC02 BC03 động cơ BIN01 analog đều ghi chỉ đọc thiếu MEM hoặc vai chỉ xem kèm nút Mở faceplate](assets/ch11/hmi-faceplates.png)

   *Hình 11.5 — (6) Faceplate mọi thiết bị crusher đều chỉ đọc vì
   thiếu tag MEM. Đây là hàng rào an toàn đúng thiết kế, không phải
   HMI hỏng.*

7. Điều hướng và vai trò — đọc để thiết kế đúng: workspace ghi mỗi
   màn **Đi tới từ** màn nào / **Chưa có đường tới**; màn bắt đầu
   là màn vận hành mở đầu tiên. Vai engineer tạo/sửa/publish màn,
   import symbol, sửa pen trend; trainee vận hành trong phạm vi
   được cấp và ghi operator log nhưng không đọc log; witness/
   instructor xem faceplate/alarm, không ra lệnh. Kiểm vai hiện tại
   trên thanh trên trước khi kết luận "nút bị hỏng": nút mờ kèm lý
   do vai trò là server ép quyền, không phải lỗi giao diện.

8. Dọn sân tập: màn `tutorial-main` và symbol `tutorial-conveyor`
   nằm trong bản sao crusher của bạn. Giữ chúng cho chương 13–15
   nếu học tiếp trên cùng bản sao, hoặc khôi phục bản sao sạch.
   Kiểm Problems vẫn 0/30 và alarm đếm 0 trước khi sang phần kiểm
   chứng chương 12 (đã viết mẫu) và 13.

> **Cảnh báo an toàn/bằng chứng:** nút HMI là lệnh vận hành. Gắn
> nút thẳng vào tag lệnh không qua MEM/liên động, publish màn còn
> Vấn đề, import SVG không qua sanitizer, dùng kiosk như khóa an
> toàn — bốn đường tắt đều biến HMI thành nguồn sự cố. Mọi thao tác
> vận hành phải ghi operator log; màn hình không truy vết được ai
> bấm gì thì không đủ điều kiện nghiệm thu vận hành.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Workspace mẫu | **Chưa có màn hình nào khớp**, khối Tạo màn hình từ mẫu đủ 3 mẫu |
| Tạo tutorial-main | **Đã tạo màn hình: tutorial-main**, 2 widget, Chưa có đường tới, nút Chạy/Thiết kế/Kiosk |
| Designer | Palette widget + symbol, Bản nháp chưa lưu, Thuộc tính/Vấn đề, **Không có vấn đề** |
| Runtime/kiosk | Route runtime đúng id, Về workspace/Operator log/Danh sách alarm, kiosk ẩn khung phụ |
| Symbol | **11 symbol Chuẩn** chưa dùng ở màn nào; import đủ Id/Tiêu đề/Danh mục `drives`/file → **Đã import symbol: tutorial-conveyor** nhãn Dự án; trùng id → `HMI-E007` rồi nút **Ghi đè bản dự án hiện có** mới hiện; symbol-doc → `HMI-E005` |
| Faceplate | **14 faceplate** (13 thiết bị gồm PS01 switch_di + crusher Nhóm/Sequence), cả 14 **Chỉ đọc (thiếu MEM hoặc vai chỉ xem)**, luật MEM ghi đầu màn |

## Checkpoint

- [ ] Bạn tạo được màn từ mẫu, mở designer/runtime/kiosk và nêu
  được khác biệt bản nháp với bản publish.
- [ ] Bạn giải thích luật MEM: vì sao faceplate crusher chỉ đọc và
  muốn ra lệnh phải khai gì ở dự án thật.
- [ ] Bạn phân biệt symbol chuẩn/dự án, điền đủ Id/Tiêu đề/Danh
  mục khi import, ghi đè đúng trình tự trùng id → `HMI-E007` → nút
  **Ghi đè bản dự án hiện có**, và nêu kỳ vọng sanitizer `HMI-E005`
  với SVG chứa script.
- [ ] Bạn nêu giới hạn kiosk/drawer tablet (OQ-689, chưa khóa
  trainee) và vai nào làm được việc gì trên HMI.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Tạo màn hình bị chặn/mờ | Vai trò chỉ xem, hoặc id màn đã tồn tại trong bản sao | Học bằng engineer; đổi id khác hoặc xóa màn sân tập cũ theo quy trình dự án |
| Designer báo Vấn đề khi gắn widget | Tag không tồn tại, đơn vị/giới hạn sai, symbol thiếu | Đọc từng dòng Vấn đề và sửa ở Thuộc tính; không publish khi còn vấn đề |
| Runtime trắng/không số sống | Màn chưa publish bản nháp, widget chưa gắn tag, hoặc sim chưa chạy | Publish sau khi Vấn đề sạch, gắn tag thật ở designer, kiểm sim time đang tiến ở sim bar |
| Faceplate không ra lệnh được | Thiếu tag MEM hoặc vai chỉ xem — trạng thái đúng của mẫu | Đọc dòng lý do trên faceplate; dự án thật khai MEM + logic PLC xử lý MEM, không nối tắt RUN_CMD |
| Import SVG bị từ chối `HMI-E005` | Sanitizer strict bắt script/handler/tham chiếu ngoài | Đúng kỳ vọng với symbol-doc; với SVG thật, làm sạch file ở công cụ vẽ rồi import lại, không tìm cách tắt sanitizer |
| Import bị từ chối `HMI-E007` category/title Too small | Bỏ trống **Danh mục** hoặc **Tiêu đề** — hai trường bắt buộc, nút Import không tự kiểm trước | Điền đủ bốn trường (bước 5: Danh mục `drives`) rồi bấm Import lại |
| Không thấy nút/ô ghi đè symbol | UI không có ô tick ghi đè; nút chỉ hiện sau lần import trùng id bị từ chối | Import lại cùng id đủ trường → đọc `HMI-E007` đã tồn tại → bấm nút **Ghi đè bản dự án hiện có** vừa xuất hiện |
| Kiosk vẫn thoát ra shell được | Kiosk hiện tại chỉ ẩn khung phụ, chưa khóa trainee | Đúng giới hạn đã ghi; khóa phiên huấn luyện học ở chương 20, vận hành thật cần quản trị thiết bị riêng |

## Vì sao bước này tồn tại

HMI là nơi con người chạm vào quá trình: màn hình mồ côi không ai
tìm thấy lúc sự cố, nút lệnh nối tắt liên động, symbol SVG chứa
script, faceplate ra lệnh không qua MEM — mỗi thứ đều là tai nạn
đang chờ ca trực. Workspace/designer/runtime tách bạch, luật MEM,
sanitizer và operator log biến mặt vận hành thành một phần của hệ
thống kiểm chứng được, không phải lớp sơn trên mô phỏng.

## Bài tập

1. Tạo thêm màn từ mẫu **Động cơ** với id `tutorial-motor`, mở
   designer và ghi số widget + Vấn đề; so với màn Tổng quan 2
   widget.
2. Import `training-data/ch11/symbol-mau.svg` với Id
   `tutorial-conveyor`, Tiêu đề `Băng tải tutorial`, Danh mục
   `drives` (nếu chưa làm ở bước 5), rồi import lại cùng id đủ
   trường và ghi thông báo hệ thống trả về cùng nút mới xuất hiện.

**Đáp án/kết quả kỳ vọng:** (1) Màn Động cơ tạo thành công với
**2 widget** — một widget Chữ (tiêu đề màn) và một **Symbol
`motor`** — Vấn đề sạch nếu chưa sửa gì, thẻ màn hình ghi 2 widget
như mẫu Tổng quan; khác biệt là widget thứ hai: Tổng quan là khung
vùng trống chưa gắn tag, Động cơ là symbol motor chưa gắn
equipment/tag (chưa điền tag START/STOP ở khối tạo màn thì không
có nút lệnh nào — mẫu không bịa tag). (2) Import đầu: **Đã import
symbol: tutorial-conveyor**, nhãn Dự án, danh mục `drives`.
Import lại cùng id: bị từ chối `HMI-E007` "đã tồn tại — gửi
overwrite kèm expectedEtag…" và nút **Ghi đè bản dự án hiện có**
xuất hiện; bấm nút đó mới thay bản cũ, hệ thống không lặng lẽ đè.
Bỏ trống Danh mục bị từ chối `HMI-E007` category Too small.
Symbol-doc chứa script bị từ chối `HMI-E005` ở mọi trường hợp.
