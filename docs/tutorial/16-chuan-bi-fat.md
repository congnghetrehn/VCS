# Chương 16 — Chuẩn bị FAT: khóa baseline, soạn procedure, sinh loop-check

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 50 phút · Tiên quyết:
> chương 1 đạt checkpoint (Problems 0 error · 30 warning), chương 12
> đọc được ma trận C&E; làm trên **bản sao** crusher-sequence, không
> sửa mẫu gốc · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng CLI + giao diện thật trên bản sao. Ảnh chụp: theme
> Sáng, tiếng Việt, khung 1440×900, Chromium headless (swiftshader),
> chụp 2026-12-25; chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn chuẩn bị xong mọi thứ **trước** buổi FAT: chép procedure mẫu
tổng hợp vào bản sao dự án và validate sạch, sinh checklist
loop-check từ tag, chạy gate kiểm chứng, rồi tạo + khóa baseline
`FAT-TRAINING-01` để phiên FAT ở chương 17 gắn vào. Bạn cũng đọc
được waiver là gì và vì sao waiver phải có lý do + người duyệt +
hạn. Chương này chưa ghi kết quả FAT nào; nó chỉ khóa "cái sẽ được
nghiệm thu" thành một mốc không đổi lặng được.

## Khái niệm trong 5 phút

FAT (Factory Acceptance Test — nghiệm thu tại nhà máy/xưởng) trong
VCS tách làm hai nửa, và lẫn hai nửa này là lỗi phổ biến nhất:

| Nửa | Nằm ở đâu | Ví dụ chương này |
|---|---|---|
| **Định nghĩa** — sẽ kiểm cái gì, tiêu chí nào | File trong dự án, đưa vào git | `fat/procedures/FAT-CRUSHER-TRAINING.yaml`, baseline khóa hash của cây định nghĩa |
| **Kết quả/bằng chứng** — đã kiểm, ai ký | DB dự án + artifact, xuất qua gói FAT | Phiên, kết quả, punch, chữ ký ở chương 17–18 |

Bốn thuật ngữ của chương:

- **Procedure** là quy trình nghiệm thu viết dạng YAML theo schema
  strict: khóa lạ bị từ chối (`FAT-E001`), không bỏ qua im lặng.
  Năm loại bước: `manual` (người kết luận pass/fail/na/deferred),
  `measure` (người nhập giá trị + đơn vị, **hệ thống** kết luận
  theo min/max, biên inclusive), `auto` (kết quả do hệ thống ghi
  từ một run test, người không sửa tay), `note` (chỉ ghi nhận,
  không tính cổng), `gate` (luật đóng đếm được như
  `punch.openA == 0`, không chạy biểu thức tùy ý từ YAML).
  Tham chiếu treo — test/set/requirement không tồn tại — chặn lưu
  với mã riêng (`FAT-E002`/`FAT-E003`/`FAT-E004`).
- **Baseline** là ảnh chụp hash của toàn bộ cây định nghĩa tại một
  mốc, tạo xong là **khóa ngay**. Chỉ tạo được khi gate kiểm chứng
  vừa chạy trên đúng cây hiện tại cho verdict pass/waived (mode
  warn thì warn được ghi rõ trên baseline). Sau đó cây lệch một
  file là **dirty**: phiên FAT gắn baseline đó hiện cờ vô hiệu và
  chặn ghi kết quả tới khi cây sạch lại. Baseline trả lời câu
  "nghiệm thu trên đúng bản nào?" bằng hash, không bằng trí nhớ.
- **Waiver** là miễn trừ có kiểm soát: một punch hoặc một finding
  được phép còn mở qua mốc nghiệm thu, nhưng bắt buộc có **lý do +
  vai engineer duyệt + hạn hết**. Waiver hết hạn hiện cảnh báo,
  không tự đổi trạng thái, và punch A đang waived còn hạn mới qua
  được cổng ký — waiver không hạn là miễn trừ vĩnh viễn im lặng,
  VCS không cho đường đó.
- **Loop-check/SAT** là checklist kiểm từng vòng tín hiệu
  (DI/DO/AI/AO) sinh từ tag + equipment: AI/AO kiểm điểm
  0/50/100% với kỳ vọng raw/eng tính từ scaling, DI/DO kiểm
  OFF/ON theo polarity (NC đảo kỳ vọng). Thiếu tủ/module/kênh/
  terminal hay polarity là cảnh báo tường minh; thiếu scaling thì
  dòng **UNBOUND** — không kết luận pass được, không bịa giá trị.
  Hệ thống không tự force DO/AO; kích thích vòng tín hiệu là việc
  hiện trường theo quy trình an toàn nhà máy.

**Giới hạn bằng chứng, nói ngay từ đầu:** mẫu FAT công ty thật
chưa có (X-009) nên procedure chương này là **fixture tổng hợp**
dạy cơ chế, không khẳng định khớp biểu mẫu nghiệm thu của bất kỳ
công ty nào. Baseline khóa chứng minh cây định nghĩa không đổi từ
mốc khóa, không chứng minh định nghĩa đó đúng với PLC thật.
Crusher mẫu còn nhóm sequence GS chưa bind đủ (GS UNBOUND ở
chương kiểm chứng) và alias `PID_Compact` chạy bằng mô phỏng đơn
giản hóa kèm cảnh báo `PID-W001` — cả hai không phải bằng chứng
FAT hãng. Archive rung `.zap21` chỉ là tư vấn/intake; nguồn chuẩn
cho FAT vẫn là export Openness. Chương 17–18 nhắc lại các giới
hạn này tại đúng chỗ ký và đóng gói.

Vị trí trong workflow 6 chặng: chương này mở chặng cuối
**FAT/gói** — dữ liệu → mô hình → controller → chạy/quan sát →
kiểm chứng → **FAT/gói (chương 16–18)**.

## Làm theo từng bước

1. Chuẩn bị bản sao và procedure mẫu. Chép thư mục
   `examples/crusher-sequence` thành bản sao học tập (vd
   `crusher-sequence` ở thư mục làm việc riêng của bạn), rồi chép
   file fixture `training-data/ch16/FAT-CRUSHER-TRAINING.yaml`
   (trong repo: `docs/tutorial/training-data/ch16/FAT-CRUSHER-TRAINING.yaml`)
   vào bản sao thành
   `fat/procedures/FAT-CRUSHER-TRAINING.yaml`. Tên file phải khớp
   `id` trong file — lệch là `FAT-E001`. Mở file đọc trước khi
   chạy: 2 mục, 6 bước gồm đủ năm loại `manual` (1.1, có
   `witnessRequired: true`), `measure` (1.2, điện áp 22.8–25.2 V),
   `note` (1.3), `auto` (2.1, test `CE-001` của ma trận chương
   12), `manual` (2.2) và `gate` (2.3, rule `punch.openA == 0`).
   Chép kèm `training-data/ch16/checklist-fat-trong.md` ra giấy
   hoặc file riêng — checklist trống này bạn tick dần qua cả ba
   chương 16–18.

2. Validate procedure bằng CLI thật (thay `<bản-sao>` bằng đường
   dẫn bản sao của bạn; trong kit offline dùng `vcs` của kit thay
   `pnpm vcs`):

   ```sh
   pnpm vcs fat procedure validate <bản-sao> FAT-CRUSHER-TRAINING
   ```

   Phải thấy đúng một dòng và exit code 0:

   ```text
   FAT-CRUSHER-TRAINING v1 fat — FAT crusher — bài học tổng hợp chương 16–18 (6 bước, hash ff647a972341…)
   ```

   Hash là sha256 của bytes file: bạn chép nguyên fixture thì
   hash khớp từng ký tự; sửa một dấu cách là hash khác — đó là
   tính năng, không phải lỗi. Thử đọc diagnostic treo một lần cho
   quen: nếu bạn thêm dòng `requirement: [CE-001]` vào bước 2.1,
   validate đỏ exit 2 với `FAT-E004: bước 2.1: requirement
   'CE-001' không khớp requirement nào trong
   tests/requirements.yaml` — vì crusher mẫu chưa có file
   requirements, gắn requirement khi chưa khai là treo và bị chặn
   lưu. Xóa dòng đó, validate lại exit 0 rồi mới đi tiếp. Cùng
   lệnh bỏ id cuối (`pnpm vcs fat procedure validate <bản-sao>`)
   validate mọi procedure trong `fat/procedures/`.

   Đường nhập từ Excel của công ty là lệnh song song
   `pnpm vcs fat procedure import <bản-sao> <file.xlsx> --id <FAT-ID> --title <tiêu đề> --mapping stepId=<cột>,title=<cột>[,instruction=,acceptance=,requirement=,section=]`:
   file gốc vào sổ nguồn, mapping cột khai tường minh theo tên
   header hoặc chữ cột, preview + diagnostic trước, commit mới
   ghi YAML; import chỉ tạo bước `manual`/`note`, bước
   `measure`/`auto`/`gate` phải bổ sung trong builder sau import.
   Chạy thiếu tham số, lệnh in dòng hướng dẫn dùng và exit 3 —
   chương này không import thật vì chưa có mẫu Excel công ty
   (X-009); đừng tự chế file Excel rồi coi là mẫu thật.

3. Mở giao diện trên bản sao (chương 1 bước 5, đổi thư mục thành
   bản sao của bạn), cuộn menu trái xuống nhóm **Kiểm chứng &
   nghiệm thu**, bấm **FAT**. Màn **Quy trình FAT** ở route
   `/p/:p/fat/procedures` (bản sao của bạn:
   `http://127.0.0.1:4170/p/crusher-sequence/fat/procedures`)
   liệt kê procedure đọc từ `fat/procedures/*.yaml`; dòng phụ đề
   nói thẳng giới hạn X-009. Bấm vào id **FAT-CRUSHER-TRAINING**
   để mở chi tiết ở route `/p/:p/fat/procedures/:id`: đây là nơi
   builder sửa mục/bước (**Thêm mục**, **Thêm bước**, **Loại
   bước**, **Hướng dẫn**, **Tiêu chí**, **Bắt buộc evidence**,
   **Bắt buộc chứng kiến**…), nút **Kiểm tra** validate tại chỗ,
   **Lưu quy trình** chỉ lưu khi hợp lệ, và khối **Import Excel
   (wizard mapping)** với **Xem trước** → **Commit import** là
   đường giao diện của lệnh import ở bước 2. Trong bài này chỉ
   đọc: không bấm **Xóa**, không sửa rồi lưu — sửa procedure sau
   khi đã khóa baseline ở bước 6 sẽ làm cây dirty.

   ![Màn Quy trình FAT: bảng hai procedure FAT-CRUSHER-TRAINING 6 bước hash ff647a972341 và LOOP-CRUSHER-TRAINING 63 bước, khối Quy trình mới ở dưới, thanh trạng thái ghi Baseline FAT-TRAINING-01 clean](assets/ch16/fat-procedures.png)

   *Hình 16.1 — (3) Màn Quy trình FAT sau khi đã làm cả bước 4–6:
   FAT-CRUSHER-TRAINING v1 · 6 bước · hash `ff647a972341…` khớp
   dòng validate bước 2; LOOP-CRUSHER-TRAINING 63 bước là kết quả
   bước 4; thanh trạng thái dưới cùng ghi `Baseline:
   FAT-TRAINING-01 (clean)` của bước 6. Ảnh chụp ở trạng thái
   cuối chương để bạn đối chiếu một lần.*

4. Sinh checklist loop-check. Trên giao diện: màn **Loop-check /
   SAT (F5)** ở route `/p/:p/fat/loopcheck`, khối **Sinh
   checklist** điền **Id** `LOOP-CRUSHER-TRAINING`, **Tiêu đề**
   `Loop-check crusher — bài học tổng hợp`, **Loại procedure**
   `loopcheck`, bấm **Xem trước sinh** đọc số dòng/cảnh báo rồi
   mới **Ghi procedure**. Đường CLI tương đương, chạy xem trước
   rồi ghi thật:

   ```sh
   pnpm vcs loopcheck generate <bản-sao> --id LOOP-CRUSHER-TRAINING --title "Loop-check crusher — bài học tổng hợp" --preview
   pnpm vcs loopcheck generate <bản-sao> --id LOOP-CRUSHER-TRAINING --title "Loop-check crusher — bài học tổng hợp"
   pnpm vcs loopcheck validate <bản-sao> LOOP-CRUSHER-TRAINING
   ```

   Số phải thấy trên crusher mẫu: dòng chốt preview
   `Preview LOOP-CRUSHER-TRAINING: 63 dòng loop, 0 UNBOUND, 0 tag không sinh (chưa ghi file)`,
   lệnh ghi thật in `Đã sinh LOOP-CRUSHER-TRAINING v1 loopcheck (63 bước loop, 0 UNBOUND) → fat/procedures/LOOP-CRUSHER-TRAINING.yaml`,
   validate exit 0 với `(63 bước, hash 1311b7816c36…)`. Trước các
   dòng chốt là loạt cảnh báo đúng thiết kế: `LOOP-W001` thiếu
   tủ/module/kênh/terminal (để trống tường minh, bổ sung qua
   import Excel ở khối **Import Excel bổ sung
   tủ/module/kênh/terminal**), `LOOP-W003` thiếu polarity (kỳ
   vọng tính theo NO, giả định lộ rõ — phải xác nhận NO/NC trước
   nghiệm thu thật). Không còn dòng `LOOP-W002` nào: hai tag
   analog AF01_SPEED_FB/REF đã khai scaling raw 0–27648 → eng
   0–100 % trong `tags/tags.yaml` (trước hotfix 2026-12-27 hai
   dòng này UNBOUND thiếu scaling). 63 dòng là 63 tag của
   crusher, 0 UNBOUND — ghi vào checklist giấy của bạn:
   "loop-check 63 dòng, 0 UNBOUND". Đừng ghi kết quả loop-check trong chương này; phiên
   loop-check chạy như phiên FAT ở chương 17 khi đã có baseline.

   ![Màn Loop-check / SAT (F5): khối Sinh checklist với Id, Tiêu đề, Loại procedure, nút Xem trước sinh và Ghi procedure; khối Import Excel bổ sung tủ/module/kênh/terminal; khối chọn procedure loopcheck/sat và baseline](assets/ch16/fat-loopcheck.png)

   *Hình 16.2 — (4) Màn Loop-check / SAT (F5): **Sinh checklist**
   ở trên cùng (Id/Tiêu đề/Loại procedure, **Xem trước sinh**
   trước **Ghi procedure**), **Import Excel bổ sung
   tủ/module/kênh/terminal** ở giữa, chọn **Procedure
   loopcheck/sat** + **Baseline id/label (khóa)** + **Tạo phiên**
   ở dưới — phần tạo phiên để chương 17. Dòng phụ đề nhắc: không
   tự force DO/AO, mẫu công ty thật chưa có (X-009).*

5. Chạy gate kiểm chứng trên cây hiện tại, rồi mới khóa baseline.
   Thứ tự này bắt buộc: thử tạo baseline trước gate sẽ bị chặn
   exit 2 với `VF-E018: chưa tạo được baseline … chưa có gate run
   nào`. Lệnh gate (chi tiết gate ở chương kiểm chứng; ở đây chỉ
   cần verdict):

   ```sh
   pnpm vcs verify gate <bản-sao>
   ```

   Trên bản sao sạch phải thấy exit 0 và dòng chốt dạng
   `gate: pass (mode warn) · run run-<uuid>`. `mode warn` nghĩa
   là cảnh báo không chặn nhưng verdict được ghi lên baseline;
   gate fail dạng block thì dừng, sửa nguyên nhân gốc rồi chạy
   lại gate — không có đường "khóa baseline bất chấp gate đỏ".
   Ngay sau gate, **không sửa file nào** trong bản sao: sửa một
   file là definition hash lệch gate run và baseline lại bị chặn.

6. Tạo + khóa baseline, kiểm lại ba đường:

   ```sh
   pnpm vcs baseline create <bản-sao> --label FAT-TRAINING-01 --notes "Baseline bài học FAT chương 16-18"
   pnpm vcs baseline list <bản-sao>
   pnpm vcs baseline show <bản-sao> FAT-TRAINING-01
   pnpm vcs baseline dirty <bản-sao>
   ```

   Số phải thấy khi bạn làm đúng bước 1–5 trên crusher mẫu:
   create exit 0 in `baseline FAT-TRAINING-01 đã tạo+khóa · gate pass · 32 tệp · definition 1f88e81c47ccf990…`;
   list in một dòng nhãn `FAT-TRAINING-01 … gate=pass
   hash=1f88e81c47cc … khóa [hiện hành]` và `dirty: clean
   (baseline FAT-TRAINING-01)`; show liệt kê đủ 32 tệp định nghĩa
   kèm hash từng file — hai dòng đầu phải là
   `fat/procedures/FAT-CRUSHER-TRAINING.yaml ff647a972341` và
   `fat/procedures/LOOP-CRUSHER-TRAINING.yaml 1311b7816c36`, khớp
   hash validate bước 2 và bước 4; dirty exit 0 in `sạch: khớp
   baseline FAT-TRAINING-01 (1f88e81c47ccf990…)`. Trước khi có
   baseline, chính lệnh dirty này exit 2 với `VF-W008: chưa có
   baseline hiện hành` — exit 2 ở đây là "chưa sẵn sàng", không
   phải chương trình hỏng. Trên giao diện, cùng việc này nằm ở
   màn **Baseline phát hành** (nhóm **Kiểm chứng & nghiệm thu** →
   **Kiểm chứng** → **Baseline phát hành**): nút **Tạo baseline
   mới**, điền **Nhãn (duy nhất)**, **Xem trước** kiểm **Gate đủ
   điều kiện tạo**, rồi **Tạo + khóa baseline**; trạng thái cây
   hiện **Sạch — khớp baseline** hoặc **Dirty so baseline** kèm
   số tệp lệch và **Xem diff**. Tùy chọn khai báo khi tạo
   (`--program-code`, `--cpu`, `--firmware`, `--manifest-hash`,
   ô **Mã chương trình khai báo (controller ngoài)**) là thông
   tin kỹ sư **khai**, hệ thống không tự kiểm chứng được với
   controller thật — khai sai thì baseline vẫn khóa, và đó là lý
   do chương trình controller ngoài phải đối chiếu bằng export
   Openness, không bằng nhãn tự khai.

7. Rà waiver và việc còn mở trước khi mở phiên. Mở checklist
   giấy: tick procedure validate exit 0, loop-check 63 dòng/0
   UNBOUND, gate pass, baseline `FAT-TRAINING-01` khóa + dirty
   sạch. Phần waiver: crusher mẫu mang sẵn 30 warning Problems
   (0 error) mà chủ sản phẩm đã quyết giữ allowlist — đó là dạng
   waiver ở tầng design review, đọc ở chương 5, không phải lý do
   bỏ qua warning mới phát sinh trên dự án thật. Waiver ở tầng
   punch (chương 17) chặt hơn: chỉ engineer waive được, bắt buộc
   **Lý do waiver** + **Hạn waiver**, hết hạn hiện **Waiver hết
   hạn** và cổng ký chặn lại. Quy tắc mang theo cả ba chương:
   việc gì chưa đạt mà vẫn muốn qua mốc thì hoặc sửa, hoặc
   punch/deviation/waiver có tên người + lý do + hạn — không có
   lựa chọn thứ tư là im lặng bỏ qua.

## Kết quả phải thấy

| Kiểm tra | Kết quả đúng trên bản sao crusher |
|---|---|
| `vcs fat procedure validate` | exit 0, `FAT-CRUSHER-TRAINING v1 fat … (6 bước, hash ff647a972341…)` |
| Thêm `requirement: [CE-001]` khi chưa có requirements | exit 2, `FAT-E004` requirement treo |
| `vcs loopcheck generate --preview` | `63 dòng loop, 0 UNBOUND, 0 tag không sinh`, cảnh báo `LOOP-W001/W003` |
| `vcs loopcheck validate` | exit 0, `(63 bước, hash 1311b7816c36…)` |
| Tạo baseline trước gate | exit 2, `VF-E018` chưa có gate run |
| `vcs verify gate` | exit 0, `gate: pass (mode warn)` |
| `vcs baseline create` | exit 0, `đã tạo+khóa · gate pass · 32 tệp · definition 1f88e81c47ccf990…` |
| `vcs baseline dirty` sau khóa | exit 0, `sạch: khớp baseline FAT-TRAINING-01` |
| Màn Quy trình FAT | 2 procedure: 6 bước + 63 bước, hash khớp CLI |
| Thanh trạng thái | `Baseline: FAT-TRAINING-01 (clean)`, Problems 0 error · 30 warning |

Hash definition `1f88e81c…` chỉ khớp khi cây định nghĩa của bạn
giống hệt bài học: procedure fixture nguyên bản + loop-check sinh
với đúng id/tiêu đề bước 4 + không sửa file nào khác. Lệch hash mà
mọi lệnh vẫn exit 0 thường nghĩa là bạn đã sửa/thêm file — dùng
`vcs baseline show` so từng dòng file để tìm chỗ lệch, đừng kết
luận hash "sai".

## Checkpoint

- [ ] `pnpm vcs fat procedure validate <bản-sao> FAT-CRUSHER-TRAINING`
  exit 0, 6 bước, hash `ff647a972341…`; bạn giải thích được vì
  sao gắn `requirement: [CE-001]` lúc này bị `FAT-E004`.
- [ ] Loop-check sinh được 63 dòng, 0 UNBOUND; bạn giải thích
  được vì sao AI/AO thiếu scaling sẽ UNBOUND (`LOOP-W002`) khác cảnh báo thiếu
  tủ/polarity (`LOOP-W001`/`LOOP-W003`) ở chỗ nào.
- [ ] Gate pass chạy **trước** baseline, baseline
  `FAT-TRAINING-01` đã khóa 32 tệp, `vcs baseline dirty` exit 0
  sạch; bạn nói được sửa một file sau khóa thì chuyện gì xảy ra
  với phiên FAT.
- [ ] Checklist giấy đã tick tới mục baseline; bạn phân biệt được
  waiver (lý do + engineer + hạn) với bỏ qua im lặng.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Validate đỏ `FAT-E001` id không khớp tên file | Đổi tên file khi chép, hoặc sửa `id` trong YAML | Tên file phải là `fat/procedures/FAT-CRUSHER-TRAINING.yaml` khớp `id: FAT-CRUSHER-TRAINING`; sửa một trong hai cho khớp |
| Validate đỏ `FAT-E004` requirement treo | Gắn requirement khi dự án chưa có `tests/requirements.yaml` | Bỏ dòng requirement như fixture, hoặc khai requirements thật trước (chương truy vết); không sửa validator cho qua |
| Màn Quy trình FAT trống, ghi chưa có quy trình nào | Đang mở mẫu gốc thay vì bản sao, hoặc procedure chép sai thư mục | Kiểm tên dự án trên thanh trên; file phải nằm ở `fat/procedures/` trong bản sao đang serve |
| Loop-check ra khác 63 dòng/0 UNBOUND | Tag/equipment của bản sao đã bị sửa ở chương trước, hoặc sinh trên dự án khác | Đối chiếu Problems và số tag; muốn về số bài học thì làm lại trên bản sao sạch từ mẫu |
| Baseline create exit 2 `VF-E018` | Chưa chạy gate, gate fail block, hoặc đã sửa file sau gate | Chạy `pnpm vcs verify gate <bản-sao>` ngay trước create, không sửa file ở giữa; gate đỏ thì sửa nguyên nhân gốc |
| `baseline dirty` exit 2 sau khi đã khóa | Có file định nghĩa bị sửa/thêm/xóa so baseline | `pnpm vcs baseline list` xem tệp lệch, hoàn tác sửa đổi ngoài ý muốn; sửa có chủ đích thì chạy lại gate + tạo baseline nhãn mới, không sửa baseline đã khóa |
| Hash definition khác `1f88e81c…` nhưng mọi lệnh xanh | Cây định nghĩa khác bài học (tiêu đề loop-check khác, file thừa) | So `vcs baseline show` từng file với bảng Kết quả phải thấy; hash khác là dấu vết trung thực, không phải lỗi cần "sửa cho khớp" |

## Vì sao bước này tồn tại

FAT chỉ có giá trị khi mọi người nghiệm thu **cùng một bản**.
Không khóa baseline, procedure sửa giữa buổi, test sửa sau khi
chạy, tag sửa sau khi ký — kết quả vẫn xanh trên giấy nhưng không
ai chứng minh được xanh trên bản nào. Khóa hash cây định nghĩa
trước phiên, validate tham chiếu treo trước khi lưu, và lộ
UNBOUND/thiếu polarity ngay lúc sinh checklist biến ba loại lỗi
"phát hiện ở hiện trường" thành lỗi đỏ trên màn hình ở chặng rẻ
nhất. Waiver có hạn giữ cho ngoại lệ vẫn là ngoại lệ có tên
người chịu trách nhiệm, thay vì thành tiền lệ im lặng.

## Bài tập

1. Trên bản sao, sửa một ký tự trong tiêu đề bước 1.1 của
   procedure rồi chạy lại `vcs fat procedure validate` và
   `vcs baseline dirty`. Hai lệnh nói gì? Hoàn tác sửa đổi, kiểm
   dirty sạch lại.
2. Sinh loop-check thứ hai với `--kind sat --id SAT-CRUSHER-TRAINING
   --preview` (chỉ preview, không ghi file). Số dòng và số
   UNBOUND có khác bản loopcheck không? Vì sao preview không làm
   cây dirty còn ghi thật thì có?
3. Một đồng nghiệp đề xuất: "punch A này cứ waive không hạn cho
   nhanh, sửa sau". Theo chương này, hệ thống chặn ở đâu và bạn
   đề xuất đường đúng nào?

**Đáp án/kết quả kỳ vọng:** (1) Validate vẫn exit 0 nhưng hash
procedure khác `ff647a972341…`; dirty exit 2 báo cây lệch baseline
`FAT-TRAINING-01` với tệp procedure trong danh sách lệch — phiên
FAT gắn baseline này sẽ bị cờ vô hiệu và chặn ghi kết quả tới khi
hoàn tác. Hoàn tác xong dirty exit 0 sạch. (2) Preview SAT cho
cùng 63 dòng, 0 UNBOUND vì cùng nguồn tag/equipment, chỉ khác
`kind` của procedure; preview không ghi file nên cây vẫn sạch,
ghi thật thêm file vào `fat/procedures/` làm cây lệch baseline đã
khóa — muốn dùng bản SAT phải gate + baseline mới. (3) Waiver
không hạn bị chặn ở chính thao tác waive: bắt buộc lý do + hạn +
vai engineer, và cổng ký chỉ qua khi waiver còn hạn; đường đúng
là waive có hạn kèm lý do + kế hoạch sửa, hoặc sửa punch rồi
retest ở chương 17 — không có waiver vĩnh viễn im lặng.
