# Chương 5 — Nhất quán, truy vết và design review: tìm lỗi thiết kế trước khi chạy

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 40–50 phút · Tiên quyết: chương 4,
> crusher đang mở sạch, Problems 0 error/30 warning · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader) từ server thật phục vụ
> bản sao crusher-sequence, chụp 2026-12-25; chú thích đánh số trong
> caption khớp số bước.

## Bạn sẽ làm được gì

Bạn đọc được ba lớp kiểm tra tĩnh của crusher mà không cần chạy mô
phỏng: **nhất quán A/B/C** (63 thực thể, khớp 41, 0 lỗi, 23 cảnh
báo), **design review** DR-001…012 (7 finding DR-008), và **tham
chiếu chéo/where-used** (232 entity trên bản sạch). Bạn dùng nút
**Tới nguồn** từ Problems để nhảy đúng chỗ gây cảnh báo, và hiểu
rename an toàn phải đi qua impact trước khi đổi tên bất kỳ tag nào.

## Khái niệm trong 5 phút

Ba màn hình của chương trả lời ba câu khác nhau:

- **Nhất quán A/B/C** (Dữ liệu → nhất quán): cùng một tín hiệu nhìn
  từ ba nguồn — A là IO list (`tags/tags.yaml`), B là phía PLC, C là
  phía SCADA, F là equipment (`plant/equipment.yaml`). Crusher mẫu
  chỉ có nguồn A và F nên đầu màn ghi `A=63 B=0 C=0`: 63 thực thể từ
  IO, chưa có danh sách PLC/SCADA để đối chiếu. "Khớp 41" là 41 tag
  đã gán thiết bị khớp equipment; 23 cảnh báo `CON-W006` là nhóm
  chưa gán đã học ở chương 1/3. Dự án thật nạp thêm B/C thì sai khác
  địa chỉ/kiểu/tên giữa IO–PLC–SCADA lộ ra ở đây trước khi nối dây
  thật. Dữ liệu SCADA thật chờ X-005 nên chương này đọc cấu trúc,
  không bịa node SCADA.
- **Design review** (DR-001…012): phân tích tĩnh C&E + topology +
  equipment + tags để tìm lỗi thiết kế kiểu "thiết bị bị trip chốt
  mà ma trận không có đường reset" (DR-008). Màn hình ghi thẳng:
  chỉ phân tích tĩnh, không thay thế review kỹ thuật. Finding có
  trạng thái **Đang mở** hoặc **Đã chấp nhận rủi ro** — chấp nhận
  phải kèm lý do, không phải tắt cảnh báo cho đẹp số.
- **Tham chiếu chéo** (refs): đồ thị mọi entity (tag, equipment,
  ceCell, test, sequence, plcSymbol, controller…) và nơi chúng được
  dùng — where-used. Đây là công cụ trả lời "đổi tên/xóa cái này thì
  vỡ ở đâu" và là nền của rename an toàn: xem impact trước, đổi tên
  qua cơ chế có kiểm tra, không sửa tay từng file rồi hy vọng.

Mã diagnostic của chương: `CON-…` nhất quán, `DR-…` design review,
`REF-…` tham chiếu treo (vd `REF-E001` trỏ tới tag/equipment không
tồn tại). Gặp `REF-E001` trên dự án thật là dừng: có file đang trỏ
tới thứ không còn tồn tại.

## Làm theo từng bước

Crusher đang mở sạch. Mọi bước chỉ đọc; không chấp nhận rủi ro,
không đổi tên trên mẫu.

1. Mở dock **Problems (30)** như chương 1, tìm một dòng `DR-008`
   (vd của AF01) và bấm **Tới nguồn**. Bạn nhảy tới đúng ô ma trận
   C&E gây cảnh báo thay vì một danh sách chung chung. Quay lại
   Dashboard. Bài học thao tác: Problems không phải danh sách để
   ngắm — mỗi dòng có đối tượng, mã, hướng sửa và đường tới nguồn;
   triage đúng là đi theo đường đó.

2. Mở màn **Nhất quán** (Thiết kế & dữ liệu → Dữ liệu → nhất quán,
   route `/p/crusher-sequence/data/consistency`). Đầu màn phải ghi
   **Nhất quán A/B/C (I/O – PLC – SCADA) — crusher-sequence**,
   **63 thực thể · khớp 41 · 0 lỗi · 23 cảnh báo · A=63 B=0 C=0**,
   nguồn đối chiếu `A tags/tags.yaml · B — · C — · F plant/equipment.yaml`.
   Bảng có cột Thực thể, A · I/O, B · PLC, C · SCADA, Sai khác;
   dòng `AF01` ghi `✔ Bool %I1.0 [tags/tags.yaml]` ở cột A và `—`
   ở B/C vì chưa có nguồn PLC/SCADA. Lọc **Mã** =
   `CON-W006 (23 phát hiện · 22 dòng)`: 23 phát hiện gồm 22 dòng
   tag chưa gán thiết bị trong bảng (bảng lọc ghi **22/22 dòng**)
   cộng 1 phát hiện ngoài ma trận — thiết bị `BIN01` không có tín
   hiệu nào, hiện ở mục **Phát hiện ngoài ma trận** ngay trên bảng
   chứ không có dòng thực thể riêng. Hai số khác nhau là đúng,
   không phải lỗi đếm. Bật **Chỉ hàng có sai khác** rồi tắt lại. Nút **Xuất CSV/XLSX** xuất danh sách sai khác cho
   buổi review — chương này không cần tải.

   ![Màn Nhất quán A B C crusher: 63 thực thể khớp 41 không lỗi 23 cảnh báo A bằng 63 B bằng 0 C bằng 0, bảng thực thể với cột IO PLC SCADA và sai khác](assets/ch05/data-consistency.png)

   *Hình 5.1 — (2) Nhất quán A/B/C: chỉ nguồn A và F có dữ liệu
   trên mẫu nên B/C trống; 23 cảnh báo CON-W006 gồm 22 tag lệnh
   chưa gán thiết bị trên dòng bảng + BIN01 không tín hiệu ngoài
   ma trận.*

3. Bài phụ CLI: `pnpm vcs data consistency vcs-workspace/crusher-sequence`
   in 23 dòng `warning CON-W006 …` rồi dòng chốt
   `Nhất quán A/B/C: 63 thực thể, khớp 41, 0 lỗi, 23 cảnh báo (A=63 B=0 C=0)`
   (exit 0). Thêm `--fail-on warning` thì cùng dữ liệu đó thành exit
   2 — đó là cách gate CI biến cảnh báo thành cổng chặn khi dự án
   quyết không chấp nhận cảnh báo mới.

4. Mở màn **Design review** (route
   `/p/crusher-sequence/data/design-review`). Đầu màn ghi
   **Design review C&E (DR-001…012)**, dòng giới hạn "Chỉ phân tích
   tĩnh C&E/topology — không thay thế review kỹ thuật", và số chốt
   **7 finding · mở 7 · 0 đã chấp nhận rủi ro · 0 lỗi · 7 cảnh
   báo**. Nguồn phân tích ghi rõ: C&E `tests/ce-matrix.normalized.yaml`
   (20/9/70), topology (13/13), equipment (13), tags (63),
   design-review.yaml (0). Lọc **Quy tắc** cho thấy DR-001…DR-007,
   DR-009…DR-012 đều (0), chỉ **DR-008 (7)**; bảy dòng là AF01,
   BC01, BC02, BC03, CR01, FN01, OP01 cùng một câu: thiết bị bị
   trip chốt trong C&E nhưng không có đường reset (effect/cell
   reset) trong ma trận, trạng thái **Đang mở**. Đây là dữ liệu
   demo chủ đích của mẫu (chương 1): dự án thật xử lý bằng bổ sung
   đường reset trong ma trận hoặc chấp nhận rủi ro kèm lý do ghi
   vào hồ sơ — không xóa finding.

   ![Màn Design review crusher: 7 finding DR-008 đang mở cho bảy thiết bị, lọc theo quy tắc DR-001 tới DR-012, nguồn phân tích C&E topology equipment tags](assets/ch05/data-design-review.png)

   *Hình 5.2 — (4) Design review: chỉ DR-008 có finding, đúng 7
   thiết bị bị trip chốt thiếu đường reset; mười một quy tắc còn
   lại sạch trên mẫu.*

5. Bài phụ CLI: `pnpm vcs data design-review vcs-workspace/crusher-sequence`
   in từng finding kèm **bằng chứng** từng ô C&E (vd AF01: CE-001 →
   E-01 stop AF01 [T/trip] hàng 7 cột 6, CE-002…CE-005 tương tự),
   **gợi ý** xử lý và **key** định danh finding
   (`DR-008|equipment=AF01|…`). Key đó là thứ dùng khi chấp nhận rủi
   ro bằng CLI (`--accept <key>` cần `--note` + `--yes`) — chấp
   nhận là quyết định có tên, có lý do, truy vết được, không phải
   một cú bấm tắt.

6. Mở màn **Tham chiếu chéo** (route `/p/crusher-sequence/data/refs`).
   Trên crusher sạch đầu màn ghi **232 / 232** entity; lọc loại có
   ceCell, controller, equipment, plcSymbol, sequence, tag, test.
   Gõ `ESTOP_OK` vào ô **Tìm entity**: còn **15** kết quả gồm tag
   `ESTOP_OK` tại `tags/tags.yaml:87` và 14 test
   `*_start_inhibit_ESTOP_OK` (+ bản `_control`) của 7 thiết bị
   trong `tests/generated/motor/`. Đó là where-used trả lời bằng
   mắt: một tag an toàn toàn hệ chạm vào test cấm khởi động của mọi
   thiết bị — đổi tên nó mà không sửa test là vỡ 14 chỗ. Bấm dòng
   tag để xem chi tiết tham chiếu; panel **Chẩn đoán tham chiếu**
   trên bản sạch không có `REF-E001` nào.

   ![Màn Tham chiếu chéo lọc ESTOP_OK: 15 kết quả gồm tag ESTOP_OK và các test start inhibit của bảy thiết bị, tổng entity hiển thị trên đầu danh sách](assets/ch05/data-refs.png)

   *Hình 5.3 — (6) Where-used của ESTOP_OK: 1 tag + 14 test cấm
   khởi động. Ảnh chụp trên bản sao đã thêm một alarm ở chương 10
   nên tổng ghi 233 entity; crusher sạch chưa alarm là 232 — chênh
   một entity alarm là đúng, không phải lỗi.*

7. Rename an toàn — đọc cơ chế, không thực hành trên mẫu: ở màn IO
   (chương 3) mỗi dòng tag có nút **Đổi tên**; CLI có
   `pnpm vcs data impact <dự án> tag ESTOP_OK` để xem where-used
   trước khi đổi và `pnpm vcs data rename --help` xem cú pháp đổi
   tên có kiểm tra. Quy trình đúng ở dự án thật: (a) impact để liệt
   kê mọi nơi tham chiếu, (b) đổi tên bằng cơ chế của VCS để nó sửa
   đồng bộ các tham chiếu máy đọc được, (c) chạy lại nhất quán +
   design review + Problems để chứng minh không sinh `REF-E001`
   mới, (d) ghi lý do đổi tên vào hồ sơ dự án. Sửa tay `tags.yaml`
   rồi tìm-thay toàn repo là cách tạo tham chiếu treo im lặng.

8. Requirements truy vết (bài phụ, đọc để biết chỗ): route
   requirements hiện là placeholder chưa có màn thật; truy vết
   requirement đi qua CLI `pnpm vcs req import --help` và ma trận
   bao phủ ghi rõ giới hạn này. Chương 13/16 sẽ dùng requirement id
   trong test/FAT; ở đây chỉ cần biết đừng tìm màn requirements
   trong menu.

9. Về Dashboard, kiểm Problems vẫn 0 error/30 warning: 23 CON-W006
   + 7 DR-008. Ba màn hình của chương giải thích trọn 30 cảnh báo
   đó bằng bằng chứng từng dòng — từ đây warning thứ 31 hoặc error
   đầu tiên trên bản sạch đều là tín hiệu thật phải triage.

> **Cảnh báo bằng chứng:** design review và nhất quán là phân tích
> tĩnh trên dữ liệu đã nạp. Sạch DR-001…012 không chứng minh logic
> chạy đúng (chương 8/12/13 mới chạy), và A=63 B=0 C=0 không chứng
> minh IO khớp PLC/SCADA thật khi chưa nạp nguồn B/C. Chấp nhận rủi
> ro finding là quyết định kỹ thuật có chữ ký trách nhiệm, không
> phải thao tác dọn màn hình.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Nhất quán | **63 thực thể · khớp 41 · 0 lỗi · 23 cảnh báo · A=63 B=0 C=0** |
| CLI consistency | 23 dòng CON-W006 + dòng chốt khớp giao diện, exit 0; `--fail-on warning` exit 2 |
| Design review | **7 finding · mở 7 · 0 đã chấp nhận · 0 lỗi · 7 cảnh báo**, chỉ DR-008 (7), DR còn lại (0) |
| CLI design-review | Mỗi finding có bằng chứng ô C&E + gợi ý + key `DR-008\|equipment=…` |
| Tham chiếu chéo | **232 / 232** entity bản sạch; tìm `ESTOP_OK` còn **15** (1 tag + 14 test) |
| Problems cuối chương | Vẫn **0 error · 30 warning** = 23 CON-W006 + 7 DR-008 |

## Checkpoint

- [ ] Bạn giải thích được A/B/C/F là nguồn nào và vì sao B=C=0 trên
  mẫu không phải lỗi.
- [ ] Bạn chỉ ra 7 finding DR-008 thuộc thiết bị nào, bằng chứng nằm
  ở đâu, và hai cách xử lý hợp lệ ở dự án thật.
- [ ] Where-used của ESTOP_OK cho 15 kết quả; bạn nêu được rủi ro
  khi đổi tên tag này bằng sửa tay.
- [ ] Bạn phân biệt được phân tích tĩnh chương này với bằng chứng
  chạy ở chương 8/12/13.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Nhất quán không phải 63/41/0/23 | Đang ở dự án khác, tags/equipment đã bị sửa, hoặc đã nạp nguồn B/C | Kiểm tên dự án + Problems 0/30; khôi phục bản sao sạch; nếu cố ý nạp B/C thì số đổi là đúng và phải ghi lại nguồn đã nạp |
| Design review có finding ngoài DR-008 | C&E/topology/tags của bản sao đã đổi so với mẫu | Đối chiếu nguồn phân tích đầu màn (20/9/70, 13/13, 13, 63); lệch nguồn là lệch dữ liệu, khôi phục mẫu trước khi học tiếp |
| Panel chẩn đoán có `REF-E001` | File trong dự án trỏ tới tag/equipment/controller không tồn tại (vd import để lại profile trỏ cột header) | Đọc nguyên văn dòng REF-E001: file nào, trỏ tới gì, dòng mấy; sửa/xóa tham chiếu treo rồi kiểm lại — không bỏ qua vì "chỉ là chẩn đoán" |
| Tìm entity ra 0 kết quả | Gõ sai id hoặc lọc loại đang giới hạn | Xóa lọc loại về Mọi loại, gõ đúng `ESTOP_OK` viết hoa; entity id phân biệt hoa/thường khi tìm |
| Tổng entity là 233 thay vì 232 | Bản sao đã thêm một alarm (chương 10) hoặc entity mới khác | Kiểm entity chênh là gì bằng lọc loại alarm; chênh có giải thích thì đúng, chênh không rõ nguồn thì khôi phục bản sạch |

## Vì sao bước này tồn tại

Lỗi thiết kế rẻ nhất khi bắt ở dạng bảng: IO không khớp PLC, thiết
bị trip không có đường reset, tag đổi tên vỡ mười bốn test. Ba màn
hình của chương biến các lỗi đó thành danh sách có mã, có bằng
chứng, có đường tới nguồn — trước khi ai đó bấm Chạy và tranh luận
bằng cảm giác. FAT thật đọc Problems theo đúng kỷ luật này: mọi
cảnh báo hoặc được sửa, hoặc được chấp nhận rủi ro kèm lý do, không
có trạng thái thứ ba "kệ nó".

## Bài tập

1. Tìm entity `BC01` ở màn Tham chiếu chéo, lọc loại **equipment**,
   ghi lại các loại entity tham chiếu tới BC01 mà bạn thấy (tag,
   ceCell, test, sequence…).
2. Chạy `pnpm vcs data consistency vcs-workspace/crusher-sequence --fail-on warning`
   và ghi exit code; chạy lại không có cờ và so sánh.

**Đáp án/kết quả kỳ vọng:** (1) BC01 xuất hiện như equipment và được
tham chiếu từ tag của nó, ô C&E liên quan BC01, test motor BC01 và
sequence crusher — số dòng cụ thể tùy lọc loại, điểm chấm là bạn
liệt kê được ít nhất ba loại entity khác nhau trỏ tới BC01. (2) Có
`--fail-on warning`: exit **2** vì 23 cảnh báo vượt ngưỡng; không cờ
(mặc định `--fail-on error`): exit **0** vì 0 lỗi. Cùng một dữ liệu,
khác cổng chặn — đó là cách dự án quyết cảnh báo nào được phép tồn
tại khi gate.
