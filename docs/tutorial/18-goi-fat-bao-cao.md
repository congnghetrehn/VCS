# Chương 18 — Đóng gói FAT, xuất báo cáo và verify không cần DB

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 45 phút · Tiên quyết:
> chương 17 đạt checkpoint trên cùng bản sao (phiên
> `FAT-CRUSHER-TRAINING` ở trạng thái `signed`) · Phiên bản app
> `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng CLI + giao diện thật trên bản sao. Ảnh chụp:
> theme Sáng, tiếng Việt, khung 1440×900, Chromium headless
> (swiftshader), chụp 2026-12-25; chú thích đánh số trong caption
> khớp số bước.

## Bạn sẽ làm được gì

Bạn đóng phiên FAT đã ký thành một gói ZIP tự chứa, xuất báo cáo
FAT dạng HTML, verify gói **không cần DB** để thấy gói đúng xanh,
rồi tự sửa đúng 1 byte trong gói để thấy verify đỏ và chỉ đúng
file lệch. Bạn cũng đọc được audit trail của cả quá trình và nói
được giới hạn thật của verify: nó chống sửa lén từng file, nhưng
không phân biệt được bản sửa đồng bộ cả report + manifest +
SHA256SUMS nếu không có mỏ neo hash ngoài gói (OQ-594).

## Khái niệm trong 5 phút

**Gói FAT** là ZIP đóng từ một phiên, gồm báo cáo và bằng chứng
nguyên byte kèm hai lớp hash: `manifest.json` khai từng file với
sha256 + kích thước, `SHA256SUMS` là bản kê hash dạng text quen
thuộc. Gói của bài học này có 10 mục trong ZIP:

| Mục trong gói | Là gì |
|---|---|
| `report.html` | Báo cáo FAT HTML tự chứa, bản gốc để đọc/in |
| `results.json` | Kết quả máy đọc: snapshot, kết quả hiện hành + lịch sử, deviation, chữ ký, content hash |
| `procedure-snapshot.yaml` | Snapshot procedure bất biến của phiên |
| `baseline.json` | Baseline đã khóa mà phiên gắn vào |
| `punch.xlsx` | Punch list dạng bảng tính |
| `evidence/…-trace-….json`, `evidence/…-tags-….csv` | Evidence nguyên byte của bước auto 2.1 (trace + bảng tag của run `CE-001`) |
| `manifest.json`, `SHA256SUMS`, `README.md` | Kê khai hash từng file + hướng dẫn verify |

Chỉ phiên `completed`/`signed`/`closed` mới đóng được **bản
chính**; phiên chưa complete chỉ đóng **DRAFT** đóng dấu rõ —
không có đường đóng bản chính cho phiên dở dang. Báo cáo sinh từ
cùng một mô hình dữ liệu: HTML tự chứa là bản gốc, XLSX/JSON/
JUnit cùng nội dung, PDF chỉ khi máy có Chromium — không có
Chromium thì màn hình nói thẳng **không có Chromium — tải HTML
rồi Ctrl+P để in/lưu PDF (không PDF giả)**. Số liệu trong báo
cáo truy được về bản ghi gốc (run id, artifact id, baseline
hash); thiếu dữ liệu hiện "thiếu" tường minh, không điền 0 giả.

**Verify không DB** nghĩa là người nhận gói, trên máy không có
dự án/DB của bạn, vẫn kiểm được: hash từng file khớp
manifest/SHA256SUMS, content hash khớp results/chữ ký, baseline
đã khóa và khớp snapshot, evidence đủ và đúng hash, phiên bản
chính không bị dán nhãn lại từ DRAFT, signed thì phải đủ chữ ký
engineer + witness. Exit code của CLI: 0 đạt, 2 lệch, 3 hỏng/sai
tham số.

**Giới hạn OQ-594, đọc kỹ trước khi tin gói.** Verify đối chiếu
ngữ nghĩa trong gói nên nhiều kiểu sửa đồng bộ vẫn bị bắt
(relabel DRAFT thành bản chính, xóa evidence/file lõi, signed
thiếu chữ ký, baseline lệch — kể cả khi manifest + SHA256SUMS đã
sửa khớp). Nhưng nếu kẻ sửa viết lại `report.html`/`punch.xlsx`
**kèm** manifest + SHA256SUMS khớp nhau, verify trong gói không
phân biệt được bản đó với bản gốc, vì **chưa có mỏ neo hash
ngoài gói**: content hash chỉ neo results/signatures, ký lite
không phải PKI (D-018 chưa chốt). Muốn chống kiểu sửa đó phải
lưu hash của file ZIP ở nơi ngoài gói (email bàn giao, hệ quản
lý tài liệu, biên bản giấy ghi hash) và đối chiếu khi nhận.
Chương này dạy bạn làm đúng việc đó ở bước 5, và không khẳng
định gói chống sửa tuyệt đối.

**Audit trail** là sổ chỉ-thêm ghi ai làm gì lúc nào trên đối
tượng nào: tạo/khóa baseline, tạo phiên, ghi kết quả, punch,
deviation, witness, ký, đóng gói, verify, cả xuất CSV/JSON cũng
ghi audit. Không ai sửa/xóa audit qua giao diện; witness xem
chỉ-đọc. Audit nằm trong DB dự án nên sao lưu DB theo quy trình
dự án — gói FAT là bản bàn giao, audit là sổ gốc tại nơi làm.

## Làm theo từng bước

1. Mở màn **Báo cáo & gói FAT**: nhóm **Kiểm chứng & nghiệm
   thu** → **Báo cáo**, route `/p/:p/reports` (route
   `/p/:p/fat/packages` mở cùng màn này). Đọc dòng phụ đề: HTML
   tự chứa là bản gốc, PDF khi có Chromium, ký lite không phải
   PKI pháp lý; dòng **Mẫu** và trạng thái Chromium của máy bạn
   hiện ngay dưới. Chọn **Loại báo cáo** `FAT chính`, **Phiên
   FAT** là phiên đã ký ở chương 17, **Định dạng** `HTML`,
   **Ngôn ngữ** tùy chọn, bấm **Xem trước** đọc thử rồi **Sinh &
   tải**. Chỉ engineer sinh/đóng gói được; vai khác thấy dòng
   nhắc quyền thay vì nút bấm lặng. Đường CLI tương đương:

   ```sh
   pnpm vcs report build <bản-sao> --kind fat --source <session-id> --format html --out report-fat.html
   ```

   Phải thấy exit 0 và dòng dạng `báo cáo fat (html):
   report-fat.html (20437 byte, sha256 2f2e407d8aab…)` — kích
   thước/hash của bạn khác nếu tên người ký, thời gian, id phiên
   khác bài học; đó là dữ liệu phiên của bạn, không phải số cố
   định phải khớp. Mở file HTML: kiểm tiêu đề procedure, baseline
   `FAT-TRAINING-01`, 6 bước kết quả hiện hành, punch B closed +
   punch C waived, deviation đã duyệt, hai chữ ký lite kèm tuyên
   bố giới hạn. Thấy chỗ nào ghi "thiếu" thì đó là dữ liệu thật
   sự thiếu, quay lại phiên bổ sung thay vì sửa HTML tay.

   ![Màn Báo cáo & gói FAT: Loại báo cáo FAT chính, Phiên FAT chưa chọn, Định dạng HTML, Ngôn ngữ Song ngữ, nút Xem trước và Sinh & tải; khối Gói FAT (ZIP) với ô DRAFT, PDF và nút Đóng gói & tải; khối Verify gói FAT với File ZIP gói FAT](assets/ch18/reports-package.png)

   *Hình 18.1 — (1) Màn **Báo cáo & gói FAT** trước khi chọn
   phiên: **Loại báo cáo** `FAT chính`, **Phiên FAT** đang
   `— chọn —`, **Định dạng** `HTML`, **Xem trước**/**Sinh &
   tải**; (2) khối **Gói FAT (ZIP)** ghi rõ chỉ phiên
   completed/signed/closed là bản chính, chưa complete chỉ
   DRAFT, kèm ô **DRAFT**/**PDF** và nút **Đóng gói & tải** đang
   mờ vì chưa chọn phiên; (3) khối **Verify gói FAT** ở dưới với
   **File ZIP gói FAT**. Dòng PDF báo máy chụp không có Chromium
   nên không PDF giả.*

2. Đóng gói bản chính. Vẫn ở màn trên, khối **Gói FAT (ZIP)**:
   phiên đã chọn là phiên `signed` nên **không** tick **DRAFT**,
   tick **PDF** chỉ khi máy có Chromium và bạn muốn kèm
   `report.pdf`, bấm **Đóng gói & tải**. CLI tương đương, ghi rõ
   file ra để bước sau verify:

   ```sh
   pnpm vcs package build <bản-sao> <session-id> --out fat-training.zip
   ```

   Phải thấy exit 0 và dòng dạng `gói FAT: fat-training.zip
   (23291 byte, 8 tệp, sha256 7d2e7ef18d95…, artifact
   7d2e7ef18d95…)` — "8 tệp" là số tệp nội dung, ZIP còn thêm
   `README.md` + `SHA256SUMS` thành 10 mục như bảng khái niệm.
   Kích thước và sha256 gói của bạn sẽ khác bài học (id phiên,
   thời gian, tên người ký nằm trong gói); cái phải giống là cấu
   trúc 10 mục và verify xanh ở bước 3. Thử đóng gói một phiên
   `ready`/`running` mà không có `--draft` sẽ bị chặn cổng;
   thêm `--draft` thì gói ra đóng dấu DRAFT rõ ràng — dùng cho
   xem trước nội bộ, không bàn giao như bản chính. Xuất riêng
   JSON phiên để đối chiếu máy đọc bằng
   `pnpm vcs fat session export <bản-sao> <session-id> --out session-export.json`:
   file bắt đầu bằng `"format": "vcs-fat-session-export"`, chứa
   snapshot/kết quả/punch/baseline của đúng phiên đó.

3. Verify gói đúng — không cần DB. Trên giao diện: khối
   **Verify gói FAT**, chọn **File ZIP gói FAT** là
   `fat-training.zip` vừa đóng; chỉ engineer/witness verify
   được, kết quả hiện **ĐẠT**/**LỆCH**/**HỎNG** kèm từng mục
   lệch. CLI tương đương, chạy được ở bất kỳ thư mục nào, không
   cần mở dự án:

   ```sh
   pnpm vcs package verify fat-training.zip
   ```

   Phải thấy exit 0 và `verify fat-training.zip: ĐẠT phiên
   <session-id>`. Đây là kiểm tra người nhận gói làm trước khi
   đọc nội dung: ĐẠT nghĩa là mọi file khớp manifest/SHA256SUMS,
   content hash khớp results/chữ ký, baseline/snapshot/evidence
   nhất quán trong gói. Nó **không** nghĩa là nội dung FAT đúng
   với PLC thật, và không nghĩa là gói chưa từng bị viết lại
   đồng bộ — giới hạn OQ-594 ở bước 5.

4. Sửa đúng 1 byte và verify lại. Chép gói thành bản thử, giải
   nén, sửa một ký tự trong `report.html` (vd đổi một chữ trong
   tiêu đề), nén lại thành `fat-training-sua-1-byte.zip` giữ
   nguyên tên các mục, rồi:

   ```sh
   pnpm vcs package verify fat-training-sua-1-byte.zip
   ```

   Phải thấy exit **2** và kết quả chỉ đúng file lệch, dạng:

   ```text
   verify fat-training-sua-1-byte.zip: LỆCH phiên <session-id>
     mismatch: report.html — sha256 lệch manifest (manifest 922f52f2e7d8…, thực 6ab738bcf535…, size 20723/20723)
   report.html:1:1 error PKG-E005: report.html: sha256 lệch manifest …
   ```

   Kích thước không đổi mà hash lệch: đó là sửa nội dung, không
   phải nén lại khác cách. Hint của `PKG-E005` nói đường xử lý
   đúng: gói đã bị sửa sau đóng gói thì **đóng gói lại từ phiên
   gốc**, không sửa manifest cho khớp file đã sửa. Xóa bản thử
   sau khi xem xong; gói gốc `fat-training.zip` không đụng vào
   trong bước này. File ZIP hỏng hẳn (cắt cụt, không phải ZIP)
   cho exit 3 **HỎNG**, phân biệt với exit 2 **LỆCH**: hỏng là
   không đọc được gói, lệch là đọc được nhưng nội dung không
   khớp kê khai.

5. Neo hash ngoài gói và bàn giao. Tính sha256 của file ZIP gốc
   bằng công cụ hệ điều hành (`sha256sum fat-training.zip` trên
   Linux, `Get-FileHash` trên PowerShell) và ghi hash đó vào nơi
   **ngoài gói**: email bàn giao, biên bản, hệ quản lý tài liệu.
   Người nhận đối chiếu hai lớp: hash ZIP khớp bản neo ngoài
   gói, rồi `vcs package verify` ĐẠT trong gói. Thiếu lớp neo
   ngoài, một bản `report.html` viết lại kèm manifest +
   SHA256SUMS sửa khớp sẽ verify ĐẠT trong gói — giới hạn
   OQ-594 đã nêu ở khái niệm, không phải lỗi bạn vừa gây. Ghi
   vào checklist giấy chương 16: tên file gói, sha256 ZIP, nơi
   lưu hash neo, ngày bàn giao. Đồng thời nhớ các giới hạn đi
   kèm hồ sơ: ký lite không PKI, witness roles-lite chưa OTP,
   procedure là fixture tổng hợp chờ mẫu công ty X-009, kết quả
   auto trên mô phỏng nội bộ (GS UNBOUND, `PID-W001` mô phỏng
   đơn giản hóa), rung chỉ tư vấn/Openness là nguồn chuẩn chương
   trình thật. Bàn giao trung thực là bàn giao kèm các giới hạn
   này, không giấu chúng sau chữ ĐẠT.

6. Đọc audit trail. Mở màn **Sổ audit**: nhóm **Kiểm chứng &
   nghiệm thu** → **Audit**, route `/p/:p/audit`. Lọc theo
   **Action**/**Entity**/**Actor**/**Từ (ISO)**/**Đến (ISO)** rồi
   bấm **Lọc**; bảng có cột **Thời gian**, **Actor**, **Action**,
   **Entity**, **Chi tiết**, nút **Nạp thêm** cho trang cũ hơn,
   **Xuất CSV**/**Xuất JSON** để lưu kèm hồ sơ (chính thao tác
   xuất cũng ghi một dòng audit). Tìm lại chuỗi việc của ba
   chương: tạo/khóa baseline, tạo phiên, ghi kết quả từng bước,
   tạo/chuyển punch, deviation tạo + duyệt, witness xác nhận,
   ký hai vai, đóng gói, verify. Actor trong audit là nhãn tự
   khai theo vai đăng nhập — audit chứng minh hệ thống ghi nhận
   thao tác nào dưới nhãn nào, không tự nó chứng minh danh tính
   pháp lý của con người sau bàn phím; đó là cùng giới hạn
   roles-lite như ký lite. Không thấy dòng mong đợi thì kiểm bộ
   lọc/khoảng thời gian trước khi kết luận audit thiếu.

   ![Màn Sổ audit: bộ lọc Action, Entity, Actor, Từ (ISO), Đến (ISO), nút Lọc, Xuất CSV, Xuất JSON; bảng Thời gian, Actor, Action, Entity hiện hai dòng mới nhất fat.punch.waived và fat.punch.created](assets/ch18/audit-trail.png)

   *Hình 18.2 — (6) Màn **Sổ audit**: hàng lọc
   **Action**/**Entity**/**Actor**/**Từ (ISO)**/**Đến (ISO)** +
   **Lọc**, nút **Xuất CSV**/**Xuất JSON**; bảng **Thời
   gian**/**Actor**/**Action**/**Entity** đang hiện hai dòng mới
   nhất của bài học (`fat.punch.waived`, `fat.punch.created` của
   punch C chương 17) — cuộn/**Nạp thêm** để xem chuỗi cũ hơn:
   baseline → phiên → kết quả/punch/deviation → witness → ký →
   gói. Phụ đề nhắc: chỉ-thêm, không ai sửa/xóa, xuất CSV/JSON
   cũng ghi audit.*

## Kết quả phải thấy

| Kiểm tra | Kết quả đúng |
|---|---|
| `vcs report build --kind fat --format html` | exit 0, dòng `báo cáo fat (html): … (… byte, sha256 …)` |
| `vcs package build` phiên `signed` | exit 0, `gói FAT: … (… byte, 8 tệp, sha256 …)`; ZIP có 10 mục gồm manifest + SHA256SUMS + evidence |
| Đóng gói phiên chưa complete không `--draft` | Bị chặn cổng; `--draft` ra gói đóng dấu DRAFT |
| `vcs package verify` gói gốc | exit 0, `verify …: ĐẠT phiên <session-id>` |
| Sửa 1 byte `report.html`, verify lại | exit 2, `LỆCH`, `mismatch: report.html — sha256 lệch manifest`, mã `PKG-E005` |
| ZIP hỏng/cắt cụt | exit 3, HỎNG — khác LỆCH exit 2 |
| `vcs fat session export` | exit 0, JSON bắt đầu `"format": "vcs-fat-session-export"` |
| Màn Sổ audit | Chuỗi baseline → phiên → kết quả/punch/deviation → witness → ký → gói, lọc theo Actor/Action được |
| Checklist giấy | Đã ghi sha256 ZIP + nơi neo hash ngoài gói (OQ-594) |

## Checkpoint

- [ ] Gói `fat-training.zip` đóng từ phiên `signed` không tick
  DRAFT, verify exit 0 ĐẠT trên máy/thư mục không mở dự án.
- [ ] Bản sửa 1 byte verify exit 2 LỆCH, chỉ đúng `report.html`
  và mã `PKG-E005`; bạn phân biệt được LỆCH (2) với HỎNG (3).
- [ ] Bạn liệt kê được 10 mục trong gói và chỉ được evidence của
  bước auto 2.1 nằm ở đâu.
- [ ] Sha256 của ZIP đã ghi ngoài gói; bạn giải thích được vì
  sao thiếu mỏ neo đó thì sửa đồng bộ report + manifest +
  SHA256SUMS qua được verify trong gói (OQ-594).
- [ ] Trong Sổ audit bạn tìm lại được dòng ký của cả engineer và
  witness, và nói được actor tự khai giới hạn điều gì.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Nút **Đóng gói & tải** mờ, không bấm được | Chưa chọn **Phiên FAT**, hoặc vai hiện tại không phải engineer | Chọn phiên đã ký ở ô **Phiên FAT**; đóng gói chỉ engineer, witness chỉ verify |
| Đóng gói bị chặn cổng | Phiên chưa `completed`/`signed`/`closed` mà đóng bản chính | Hoàn tất/ký phiên ở chương 17, hoặc tick **DRAFT**/`--draft` cho bản xem trước đóng dấu DRAFT |
| Không thấy lựa chọn PDF dùng được | Máy không có Chromium | Màn hình ghi rõ không PDF giả: tải HTML rồi Ctrl+P in/lưu PDF, hoặc chạy trên máy có Chromium |
| Verify gói gốc ra LỆCH | File ZIP đã bị sửa/nén lại đổi nội dung, hoặc chọn nhầm bản thử sửa 1 byte | Verify lại đúng file vừa đóng gói; còn lệch thì đóng gói lại từ phiên gốc, không sửa manifest cho khớp |
| Verify ra HỎNG exit 3 | File không phải ZIP nguyên vẹn: tải dở, cắt cụt, sai file | Tải/đóng gói lại file nguyên vẹn rồi verify; HỎNG là không đọc được gói, chưa kết luận được nội dung |
| Báo cáo hiện mục "thiếu" | Dữ liệu gốc thiếu thật: chưa evidence, chưa ký đủ, run không gắn | Quay lại phiên bổ sung đúng chỗ thiếu rồi sinh báo cáo/gói mới; không sửa HTML tay cho hết chữ thiếu |
| Audit không thấy thao tác vừa làm | Bộ lọc Actor/Action/thời gian đang hẹp, hoặc đang xem dự án khác | Xóa bộ lọc, **Nạp thêm**, kiểm tên dự án trên thanh trên; xuất CSV/JSON cũng tự ghi audit nên dòng mới nhất có thể là chính lần xuất |
| Hash ZIP của bạn khác số trong chương | Id phiên/thời gian/tên người ký khác bài học nên bytes gói khác | Đối chiếu cấu trúc 10 mục + verify ĐẠT + hash neo ngoài gói của chính bạn; số trong chương là của phiên mẫu đã kiểm, không phải hằng số |

## Vì sao bước này tồn tại

Hồ sơ FAT rời khỏi máy làm việc là lúc nó dễ bị sửa lặng nhất:
gửi qua email, chép USB, lưu kho tài liệu nhiều năm. Gói tự chứa
manifest + SHA256SUMS + evidence nguyên byte cho người nhận kiểm
tính nhất quán mà không cần DB hay niềm tin vào người gửi; verify
chỉ đúng file lệch biến tranh cãi "ai sửa" thành bằng chứng hash
cụ thể. Nhưng hash trong gói chỉ neo các file với nhau — mỏ neo
hash ZIP ngoài gói mới neo gói với thời điểm bàn giao, và giới
hạn OQ-594 được viết thẳng trong chương để không ai khẳng định
quá mức bảo vệ thật. Audit trail giữ sổ gốc tại nơi làm, gói giữ
bản bàn giao; hai thứ đối chiếu nhau khi có tranh chấp.

## Bài tập

1. Đóng gói DRAFT từ phiên delta `ready` ở chương 17
   (`--draft`), verify gói DRAFT. Kết quả verify nói gì về trạng
   thái DRAFT, và vì sao gói này không bàn giao như bản chính
   được dù verify có thể ĐẠT?
2. Giải nén gói gốc, xóa một file evidence, nén lại giữ nguyên
   các mục còn lại, verify. Exit code và mục lệch nêu tên gì?
   So với sửa 1 byte ở bước 4, hai lỗi khác nhau ở đâu?
3. Một đồng nghiệp gửi bạn gói FAT verify ĐẠT nhưng không kèm
   hash neo ngoài gói, và nói "verify xanh là chắc chắn không ai
   sửa". Viết lại câu khẳng định đúng mức bằng chứng theo
   OQ-594, và nêu bạn yêu cầu thêm gì trước khi nghiệm thu hồ
   sơ.

**Đáp án/kết quả kỳ vọng:** (1) Verify kiểm nhất quán trong gói
nên gói DRAFT đóng đúng cách vẫn ĐẠT về hash/nội dung, nhưng gói
mang dấu DRAFT và phiên chưa complete nên không phải bản chính
nghiệm thu; bàn giao bản chính phải từ phiên
completed/signed/closed. Relabel DRAFT thành bản chính bằng cách
sửa manifest cũng bị verify đối chiếu ngữ nghĩa bắt. (2) Exit 2
LỆCH, mục lệch nêu file evidence thiếu/hash không khớp manifest;
khác sửa 1 byte ở chỗ file vắng mặt thay vì nội dung đổi, nhưng
cùng nguyên tắc: đóng gói lại từ phiên gốc, không sửa manifest
cho khớp gói đã bị can thiệp. (3) Khẳng định đúng: "Gói nhất
quán nội bộ — mọi file khớp manifest/SHA256SUMS, content hash
khớp results/chữ ký, baseline/snapshot/evidence khớp nhau; verify
trong gói không phân biệt được bản viết lại đồng bộ report +
manifest + SHA256SUMS vì chưa có mỏ neo hash ngoài gói
(OQ-594), ký lite không phải PKI". Yêu cầu thêm: sha256 của file
ZIP qua kênh độc lập (email/biên bản/hệ tài liệu) để đối chiếu
trước khi nhận, kèm tuyên bố giới hạn ký lite/fixture/mô phỏng
đi theo hồ sơ.
