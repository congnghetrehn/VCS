# Chương 7 — Rung intake (.zap21): xem archive PLC ở mức tư vấn

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ (bài phụ archive mẫu) · Thời gian: 25–35 phút ·
> Tiên quyết: chương 6, crusher đang mở sạch · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25. Chương này **không có screenshot**: màn
> intake trên máy kiểm chứng hiện đường dẫn tuyệt đối của sidecar
> trong cảnh báo, ảnh chụp sẽ lộ đường dẫn máy — theo chuẩn
> screenshot của tutorial, không dùng ảnh đó; mọi bước kiểm bằng
> chữ/số nguyên văn trên màn hình của bạn.

## Bạn sẽ làm được gì

Bạn hiểu rung intake là gì và không là gì: cửa **xem** archive dự án
PLC (`.zap21`/`.zip`) — inventory, tag staging, routine, xref, diff
tư vấn giữa hai snapshot — chạy bằng sidecar `rung` riêng, và trên
máy tutorial hiện tại sidecar đó **vắng mặt** nên intake tắt với
cảnh báo rõ ràng `INTAKE-E001`. Bạn đọc đúng trạng thái tắt đó, biết
quy trình upload/guard/protected khi có sidecar + archive thật, và
không dùng diff rung làm bằng chứng FAT.

## Khái niệm trong 5 phút

Archive `.zap21` là gói dự án TIA Portal đóng gói. Rung là công cụ
đọc archive đó ở mức **intake/viewer**: liệt kê block/tag/routine,
xem tham chiếu chéo, đưa tag vào staging để rà trước khi quyết định
nạp bằng đường chuẩn, và so hai snapshot archive để thấy logic đổi
gì giữa hai lần xuất. Ba giới hạn phải thuộc trước khi dùng:

- **Chỉ tư vấn.** Màn diff ghi nguyên văn cảnh báo: "Diff tư vấn
  trên model rung đọc được — không phải bằng chứng/kết luận FAT;
  exporter Openness vẫn là nguồn chuẩn FAT." Baseline trong màn này
  là **baseline tư vấn** (tham chiếu sổ nguồn, không khóa FAT),
  khác hẳn baseline nghiệm thu chương 14/16.
- **Không đọc mọi thứ.** Comment của network LAD không được đọc —
  diff không thấy thay đổi chỉ nằm trong comment. Block
  **protected** chỉ hiện tên/kind/số, logic bên trong là
  unknown-protected: diff không kết luận hai block protected bằng
  nhau, và giao diện không lộ logic của chúng.
- **Archive là dữ liệu khách hàng.** File gốc + snapshot viewer lưu
  ở `.vcs/artifacts/` ngoài git; upload bắt xác nhận lưu vào `.vcs/`
  của dự án và archive qua kiểm guard trước khi sidecar đọc. Chỉ
  upload archive được phép lưu trong dự án.

Trạng thái tại commit đóng băng trên máy tutorial: sidecar rung
0.1.0 không đóng kèm bản chạy mã nguồn/kit hiện hành, nên intake tắt
và phần còn lại của server vẫn chạy. Repo cũng không có fixture
archive mẫu — bộ training ghi waiver cho mục này trong
[training-data.md](training-data.md); archive thật chờ dữ liệu
X-009…X-012. Vì vậy chương này dạy đọc trạng thái, quy trình và
giới hạn bằng màn hình thật; thao tác upload/diff trên archive thật
là **CHƯA CHẠY** trong tutorial và ghi rõ như vậy, không dựng ảnh
giả.

## Làm theo từng bước

Crusher đang mở sạch, Problems 0/30.

1. Mở màn intake: **Thiết kế & dữ liệu → Dữ liệu → Nguồn dữ liệu**,
   bấm link **Intake archive PLC** (route
   `/p/crusher-sequence/data/intake`). Đầu màn **Intake archive
   PLC** hiện khối **Cảnh báo**: "Sidecar rung chưa khả dụng —
   intake tắt, phần còn lại của server vẫn chạy" kèm mã
   `INTAKE-E001: thiếu binary rung 0.1.0 cho <nền-tảng>` và đường
   dẫn nơi server tìm binary. Đọc đúng ý: đây là trạng thái tắt có
   chủ đích khi thiếu sidecar, không phải lỗi dự án crusher — dock
   Problems vẫn 0 error/30 warning, mô phỏng và mọi màn khác chạy
   bình thường. Đường dẫn tuyệt đối trong cảnh báo là của máy bạn;
   đừng chụp/gửi ảnh màn này ra ngoài khi chưa che đường dẫn.

2. Đọc khối **Upload archive PLC (.zap*/.zip)** dù đang tắt: ô
   **File archive**, ô xác nhận **Tôi xác nhận lưu file archive vào
   .vcs/ của dự án**, nút **Upload + inspect**, và dòng giải thích
   file gốc + snapshot viewer lưu ở `.vcs/artifacts/` ngoài git, có
   thể chứa dữ liệu khách hàng, archive được kiểm guard trước khi
   sidecar đọc, block protected chỉ hiện tên/kind/số. Khối
   **Archive đã intake** ghi **Chưa có archive nào. Upload
   .zap21/.zip để xem inventory/tag/routine/xref.** và ghi chú xóa
   mục sổ chỉ xóa sổ, artifact giữ nguyên cho gc dry-run. Không
   upload file lạ để "thử cho biết" — không có sidecar thì inspect
   không chạy, và archive thật là dữ liệu phải được phép lưu.

3. Đọc khối **Diff tư vấn snapshot-vs-snapshot**: cảnh báo nguyên
   văn về diff không phải bằng chứng FAT, Openness là nguồn chuẩn,
   protected là unknown-protected, và câu trung thực "Diff thật
   trên _mod.zap21 từ rig CHƯA CHẠY" trên bản kiểm chứng này. Các
   điều khiển gồm **Baseline tư vấn** (chưa có baseline tư vấn
   nào), ô **Tên baseline tư vấn**, nút **Đặt baseline tư vấn từ
   archive đang chọn**, chọn **Phía trái (archive hoặc baseline)**,
   **Phía phải (archive so sánh)**, nút **Chạy diff tư vấn**, và
   vùng viewer ghi "Chọn một archive để xem viewer." Khi có sidecar
   + hai archive thật, quy trình là: upload + inspect từng archive
   → xem inventory/tag staging/routine/xref trong viewer → đặt
   baseline tư vấn từ archive mốc → chạy diff với archive mới →
   đọc diff như danh sách câu hỏi cho buổi review, đối chiếu lại
   bằng export Openness trước mọi kết luận FAT.

4. Bài phụ CLI kiểm sidecar (terminal thứ hai):

   ```sh
   pnpm vcs intake doctor
   ```

   Trên máy tutorial phải kết thúc **exit 3** với dòng
   `rung 0.1.0 không khả dụng trên <nền-tảng>:` kèm `INTAKE-E001`
   và hint: đặt binary rung đúng version vào `sidecars/rung` cạnh
   bản phát hành/kit, cấu hình nội bộ server, hoặc env
   `VCS_RUNG_BIN` tường minh; VCS không dùng PATH mặc định và không
   tự tải. Exit 3 ở đây là **kết quả đúng kỳ vọng**, không phải lỗi
   cài đặt cần sửa gấp. Ba lệnh còn lại xem cú pháp bằng
   `pnpm vcs intake inspect --help`, `pnpm vcs intake diff --help`,
   `pnpm vcs intake diff-verify --help` — cả ba đều cần sidecar +
   archive thật mới cho kết quả, tutorial không chạy chúng trên dữ
   liệu bịa.

5. Phân biệt ba cửa nạp dữ liệu PLC đã học để không dùng nhầm:
   **TIA Import SimaticML** (chương 6) là đường nạp symbol/logic có
   dry-run report rồi commit; **rung intake** (chương này) là xem
   archive + diff tư vấn, không nạp chương trình chuẩn; **exporter
   Openness** là nguồn chuẩn FAT khi cần bằng chứng chương trình
   thật. Tag staging trong viewer rung là vùng đệm để rà — quyết
   định nạp tag nào vào dự án vẫn đi qua import có kiểm soát của
   chương 3/6.

6. Về Dashboard, kiểm Problems vẫn 0/30 và Event log không có dòng
   lỗi intake lặp lại. Intake tắt không được phép làm bẩn trạng
   thái dự án — nếu Problems sinh error mới sau khi mở màn intake,
   đó là lỗi thật phải ghi lại nguyên văn.

> **Cảnh báo bằng chứng:** diff rung sạch không chứng minh hai
> chương trình PLC bằng nhau — comment LAD không được đọc, block
> protected là unknown, và model rung là bản đọc lại có giới hạn.
> Kết luận FAT về chương trình phải dựa trên export Openness và
> kiểm chứng chạy thật, không dựa trên viewer tư vấn. Archive chứa
> dữ liệu khách hàng: chỉ upload khi được phép lưu trong dự án, và
> nhớ artifact nằm ngoài git nên sao lưu/xóa phải quản riêng.

## Kết quả phải thấy

| Điểm kiểm | Chữ/số phải thấy |
|---|---|
| Cảnh báo đầu màn | **Sidecar rung chưa khả dụng — intake tắt**, mã `INTAKE-E001` thiếu binary rung 0.1.0 |
| Upload | Ô File archive + xác nhận lưu vào `.vcs/` + **Upload + inspect**; guard trước khi đọc, protected chỉ tên/kind/số |
| Sổ archive | **Chưa có archive nào**; xóa sổ không xóa artifact |
| Diff tư vấn | Cảnh báo không phải bằng chứng FAT, Openness nguồn chuẩn, protected unknown-protected |
| CLI doctor | Exit **3**, `rung 0.1.0 không khả dụng`, hint sidecars/`VCS_RUNG_BIN`, không tự tải |
| Trạng thái dự án | Problems vẫn **0 error · 30 warning** sau khi mở màn intake |

## Checkpoint

- [ ] Bạn đọc đúng INTAKE-E001 là intake tắt có chủ đích, không
  phải lỗi dự án, và nêu được hai cách cấp sidecar hợp lệ.
- [ ] Bạn phân biệt được rung intake, TIA Import SimaticML và
  exporter Openness theo mục đích và mức bằng chứng.
- [ ] Bạn nêu được ba giới hạn diff: chỉ tư vấn, không đọc comment
  LAD, protected unknown-protected.
- [ ] Bạn biết archive lưu ở đâu, vì sao phải xác nhận trước upload,
  và vì sao chương này không có screenshot.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Không thấy cảnh báo INTAKE-E001, upload được | Máy bạn đã có sidecar rung đúng version (kit/bản phát hành khác) | Đó là trạng thái tốt hơn tutorial: chỉ upload archive được phép lưu, đọc guard/protected như bước 2–3, và ghi version sidecar vào hồ sơ buổi học |
| `intake doctor` exit 0 | Sidecar đã khả dụng trên máy này | Đối chiếu version rung 0.1.0 trong output; vẫn giữ giới hạn tư vấn/không bằng chứng FAT |
| Upload bị guard từ chối | Archive hỏng, quá giới hạn, hoặc cấu trúc không qua kiểm tra an toàn | Đọc diagnostic nguyên văn, kiểm file là `.zap21`/`.zip` đúng nguồn; không tìm cách tắt guard |
| Diff báo không khác nhưng chương trình rõ ràng đã sửa | Thay đổi nằm trong comment LAD hoặc block protected | Đúng giới hạn đã ghi: đối chiếu bằng export Openness; diff rung không kết luận bằng nhau |
| Problems sinh error sau khi mở intake | Lỗi thật ngoài trạng thái tắt kỳ vọng | Ghi mã + dòng nguyên văn + bước vừa làm; khôi phục bản sao sạch và báo lỗi, không học tiếp trên trạng thái bẩn |

## Vì sao bước này tồn tại

Archive PLC là nơi chương trình thật sống, nhưng cũng là hộp đen
lớn nhất của dự án: không xem được bên trong thì mọi thay đổi giữa
hai lần xuất đều phải tin lời người gửi. Rung intake mở hộp đó ở
mức đọc — inventory, xref, diff — để buổi review hỏi đúng câu,
trong khi vẫn giữ ranh giới bằng chứng: xem được không đồng nghĩa
nghiệm thu được. Trạng thái tắt ồn ào `INTAKE-E001` cũng là một
phần của thiết kế: thiếu công cụ thì nói thẳng thiếu, không giả vờ
đã kiểm archive.

## Bài tập

1. Chạy `pnpm vcs intake doctor` và ghi exit code + mã diagnostic;
   chạy `pnpm vcs intake diff --help` và ghi hai đầu vào bắt buộc
   của lệnh diff theo help.
2. Viết ba câu phân biệt baseline tư vấn của chương này với baseline
   nghiệm thu chương 2/16.

**Đáp án/kết quả kỳ vọng:** (1) Doctor exit **3**,
`INTAKE-E001` thiếu binary rung 0.1.0 trên máy tutorial; diff cần
hai phía snapshot/archive để so (phía trái archive hoặc baseline tư
vấn, phía phải archive so sánh) và sidecar khả dụng mới chạy được.
(2) Baseline tư vấn chỉ là mốc tham chiếu trong sổ intake để diff,
không khóa nội dung dự án, không gắn gate/FAT; baseline nghiệm thu
khóa định nghĩa dự án theo nhãn + hash sau gate xanh và là mốc so
sánh/bàn giao. Dùng baseline tư vấn thay baseline nghiệm thu là sai
mức bằng chứng.
