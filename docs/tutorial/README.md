# Tutorial VCS — học virtual commissioning bằng dự án crusher-sequence

## Mục lục

- [Bản này khớp với phần mềm nào](#bản-này-khớp-với-phần-mềm-nào)
- [Đọc theo tuyến nào](#đọc-theo-tuyến-nào)
- [Trạng thái các chương](#trạng-thái-các-chương)
- [Cách dùng mỗi chương](#cách-dùng-mỗi-chương)
- [Chuẩn screenshot](#chuẩn-screenshot)
- [Khi số liệu trên máy bạn khác tutorial](#khi-số-liệu-trên-máy-bạn-khác-tutorial)
- [Luật cập nhật tutorial sau mỗi cổng Gx](#luật-cập-nhật-tutorial-sau-mỗi-cổng-gx-quy-ước-phase)

Tutorial này dạy bạn làm virtual commissioning (chạy thử nghiệm ảo
trước khi nghiệm thu tại hiện trường) bằng VCS, đi trọn một câu chuyện:
mở dự án mẫu crusher-sequence, hiểu dữ liệu và mô hình, nối controller,
chạy mô phỏng, tiêm lỗi, kiểm chứng bằng ma trận C&E và test, rồi đóng
gói FAT (Factory Acceptance Test — nghiệm thu tại xưởng) có bằng chứng
kiểm lại được. Chức năng không thuộc câu chuyện chính nằm ở bài phụ
dùng hello-tags, motor-interlock, pack mẫu hoặc archive mẫu; ma trận
bao phủ ở [coverage-matrix.md](coverage-matrix.md) chứng minh không
chức năng nào bị bỏ sót mà không có lý do ghi rõ.

## Bản này khớp với phần mềm nào

- Phiên bản app: `0.1.0`.
- Commit đóng băng: `14d227ddb1fb26ffdccab29b4554e168539e6f58`
  (P6.7.1, giao diện menu 6 nhóm đã chốt).
- Ngày viết/kiểm số liệu: chương mẫu 0/1/12 kiểm 2026-12-24,
  chương 2–21 kiểm chạy thật 2026-12-25, cùng commit đóng băng ở
  trên.
- Ngôn ngữ: tiếng Việt. Thư mục [en/](en/README.md) mới là khung;
  bản tiếng Anh dịch sau cổng G6.9 khi nội dung tiếng Việt ổn định.
- Hình thức chạy: hai đường đã chốt 2026-12-25 (duyệt giọng +
  thêm nhánh kit zip, mở rộng thành bộ training offline). Đường
  chính: **mã nguồn + Node 22/pnpm 10** (server cục bộ + trình
  duyệt), chương 1 dạy trọn đường này. Đường kit: **bộ training
  offline đầy đủ** đã đóng ở P6.9.4 (`vcs-training-kit-<ngày>.zip`:
  webapp + `node.exe`/`.bat` + tutorial Markdown/PDF + 4 project mẫu
  + `training-data/` theo chương + README checklist +
  `MANIFEST.yaml` checksum; đóng tái tạo bằng
  `scripts/package-training-kit.mjs`, kiểm bằng `--verify`).
  Chương 1 phân biệt bộ này với kit webapp tiền thân đóng 2026-12-24
  từ develop `535e471` (chỉ webapp, lệch commit đóng băng — không
  học bằng kit cũ). Windows thật của bộ training **CHƯA CHẠY** khi
  đóng P6.9.4 (README kit + `windowsVerified: false` trong manifest
  ghi rõ). Chưa có bản đóng gói Electron/installer (waiver OQ-690,
  khác đường kit zip training). Trong webapp, Help topic
  **Tutorial** (mở **Trợ giúp**, tìm "tutorial") là bản đồ chương/
  phụ lục + đường tới PDF/kit, dùng ngoại tuyến.

Mọi số liệu kỳ vọng trong chương (số tag, Problems, số cause/effect/
cell…) đã kiểm trên commit đóng băng ở trên. Máy bạn chạy commit khác
thì nhãn và số liệu có thể lệch; xem mục cuối trang này.

## Đọc theo tuyến nào

**Đi nhanh 1 buổi** — đủ để chạy trọn vòng crusher và hiểu bằng chứng
FAT: chương 0, 1, 3, 8, 12, 13, 16, 17, 18.

**Đầy đủ** — chương 0–21 theo thứ tự, rồi phụ lục A–G khi cần tra cứu.
Mỗi chương ghi rõ thuộc tuyến nào ở đầu chương.

Cấu trúc đầy đủ: Phần 0 Bắt đầu đúng cách (0–1) · Phần I Dựng dự án
và dữ liệu (2–5) · Phần II Controller và nạp chương trình (6–7) ·
Phần III Chạy và quan sát (8–11) · Phần IV Kiểm chứng (12–15) ·
Phần V FAT và bàn giao (16–18) · Phần VI Twin, đào tạo, vận hành
(19–21) · Phụ lục A Ma trận bao phủ, B Tra diagnostic theo mã,
C Thuật ngữ + phím tắt + taxonomy menu, D Checklist dự án thật,
E CLI tra cứu nhanh, F Đáp án bài tập + số liệu kỳ vọng,
G Changelog tutorial + tương thích phiên bản.

## Trạng thái các chương

| Chương | Nội dung | Trạng thái |
|---|---|---|
| 0 | [VCS là gì, workflow toàn cảnh](00-vcs-la-gi.md) | Đã viết (P6.9.1, mẫu duyệt giọng) |
| 1 | [Cài, chạy, mở crusher, tour giao diện](01-cai-chay-mo-crusher.md) | Đã viết (P6.9.1, mẫu duyệt giọng) |
| 2 | [Project, workspace, baseline](02-project-workspace-baseline.md) | Đã viết (P6.9.2) |
| 3 | [Nguồn dữ liệu và import IO list](03-nguon-du-lieu-import-io.md) | Đã viết (P6.9.2) |
| 4 | [Equipment, topology, process model, packs](04-equipment-topology-process-packs.md) | Đã viết (P6.9.2) |
| 5 | [Nhất quán và truy vết, design review](05-nhat-quan-truy-vet-design-review.md) | Đã viết (P6.9.2) |
| 6 | [Controller adapters, code, comms](06-controller-adapters-code-comms.md) | Đã viết (P6.9.2) |
| 7 | [Rung intake (.zap21)](07-rung-intake-zap21.md) | Đã viết (P6.9.2) |
| 8 | [Chạy mô phỏng](08-chay-mo-phong.md) | Đã viết (P6.9.2) |
| 9 | [Scope, trend, sự kiện](09-scope-trend-su-kien.md) | Đã viết (P6.9.2) |
| 10 | [Tiêm lỗi và alarm](10-tiem-loi-alarm.md) | Đã viết (P6.9.2) |
| 11 | [HMI, faceplate, kiosk](11-hmi-faceplate-kiosk.md) | Đã viết (P6.9.2) |
| 12 | [Đọc ma trận C&E](12-doc-ma-tran-ce.md) | Đã viết (P6.9.1, mẫu duyệt giọng) |
| 13 | [Sinh và soạn test từ C&E](13-sinh-soan-test-ce.md) | Đã viết (P6.9.3) |
| 14 | [Kiểm chứng nâng cao](14-kiem-chung-nang-cao.md) | Đã viết (P6.9.3) |
| 15 | [Capstone crusher](15-capstone-crusher.md) | Đã viết (P6.9.3) |
| 16 | [Chuẩn bị FAT](16-chuan-bi-fat.md) | Đã viết (P6.9.3) |
| 17 | [Chạy phiên FAT](17-phien-fat.md) | Đã viết (P6.9.3) |
| 18 | [Gói FAT, báo cáo, verify](18-goi-fat-bao-cao.md) | Đã viết (P6.9.3) |
| 19 | [3D twin read-only](19-twin-3d.md) | Đã viết (P6.9.3) |
| 20 | [Đào tạo instructor/trainee](20-dao-tao.md) | Đã viết (P6.9.3) |
| 21 | [Vận hành và quản trị](21-van-hanh-quan-tri.md) | Đã viết (P6.9.3) |
| A | [Ma trận bao phủ](coverage-matrix.md) | Đã có (P6.9.1), 281 dòng (hotfix OQ-696 thêm CLI token), kiểm bằng script `check:tutorial` |
| B | [Tra diagnostic theo nhóm](phu-luc-b-diagnostic.md) | Đã viết (P6.9.3) |
| C | [Thuật ngữ, phím tắt, taxonomy menu](phu-luc-c-thuat-ngu.md) | Đã viết (P6.9.3) |
| D | [Checklist dự án thật](phu-luc-d-checklist-du-an-that.md) | Đã viết (P6.9.3) |
| E | [CLI tra cứu](phu-luc-e-cli.md) | Đã viết (P6.9.3) |
| F | [Đáp án + số kỳ vọng](phu-luc-f-dap-an.md) | Đã viết (P6.9.3) |
| G | [Changelog + tương thích](phu-luc-g-changelog.md) | Đã chốt P6.9.4 (PDF/Help/kit/walkthrough) |

Ba chương mẫu 0, 1, 12 viết trước để chốt giọng và độ chi tiết,
đã được duyệt giọng 2026-12-25; chương 2–11 viết ở P6.9.2,
chương 13–21 + phụ lục B–G viết ở P6.9.3 theo cùng khuôn — đủ
tuyến 0–21. Ma trận bao phủ 281 dòng: đã viết P6.9.4 **2** (Help
topic `tutorial` + CLI `vcs token generate` hotfix OQ-696), đã
viết P6.9.3 **113**, đã viết P6.9.2 **115**,
đã viết P6.9.1 **29**, waiver **22** (parse thật từ ma trận, kiểm
bằng `check:tutorial`); không còn dòng dự kiến/một phần. PDF chính
thức sinh từ cùng nguồn Markdown bằng
`scripts/build-tutorial-pdf.mjs` và đóng trong bộ kit training
P6.9.4 cùng Help mục Tutorial/deep-link anchor trong kit.

## Cách dùng mỗi chương

Mỗi chương theo cùng một khuôn (xem
[_template-chapter.md](_template-chapter.md)): bạn sẽ làm được gì →
khái niệm trong 5 phút → làm theo từng bước đúng nhãn giao diện →
kết quả phải thấy (ảnh + số liệu kỳ vọng) → checkpoint tự kiểm →
nếu không giống hình → vì sao bước này tồn tại → bài tập + đáp án.

Quy tắc khi học:

1. Làm đúng thứ tự bước trong chương. Bước nào ghi giá trị cụ thể thì
   điền đúng giá trị đó trước, hiểu rồi mới đổi.
2. Đối chiếu checkpoint sau mỗi phần. Checkpoint không đạt thì dừng,
   đọc mục "Nếu không giống hình", đừng đi tiếp với trạng thái sai.
3. Phân biệt mô phỏng nội bộ với PLC thật. Hộp cảnh báo trong chương
   ghi rõ thao tác nào chỉ chạm mô hình trong máy tính, thao tác nào
   chạm thiết bị/gateway thật.
4. Không sửa dự án mẫu gốc khi thử nghiệm phá vỡ. Sao chép dự án ra
   thư mục riêng rồi sửa trên bản sao; chương 15 và các bài tập ghi rõ
   khi nào bắt buộc dùng bản sao.

## Chuẩn screenshot

Ảnh trong tutorial chụp trên commit đóng băng ghi ở trên, theo chuẩn:

- Theme **Sáng** (mặc định của tutorial), ngôn ngữ **Tiếng Việt**.
- Khung hình cố định **1440×900**, chụp bằng Chromium headless
  (swiftshader) từ server thật phục vụ bản sao crusher-sequence —
  không phải ảnh dựng, không phải GPU thật.
- Che/không để lộ đường dẫn cá nhân, token, tên máy. Ảnh mẫu chỉ hiện
  tên dự án crusher-sequence và nhãn giao diện.
- Mỗi ảnh có alt text mô tả nội dung chính; chú thích đánh số nằm
  trong caption ngay dưới ảnh, khớp số bước trong chương (số không vẽ
  trực tiếp lên ảnh).
- Ảnh lưu theo chương: `assets/ch01/`, `assets/ch12/`… Metadata
  commit/ngày chụp ghi ở đầu chương chứa ảnh.

## Khi số liệu trên máy bạn khác tutorial

1. Kiểm phiên bản ở thanh trạng thái cuối màn hình và commit của bản
   bạn đang chạy. Khác commit đóng băng thì số liệu có thể đã đổi
   hợp lệ; đối chiếu ma trận bao phủ và changelog tutorial (phụ lục G
   khi có) trước khi kết luận lỗi.
2. Kiểm bạn đang mở đúng dự án crusher-sequence chưa sửa. Dự án đã sửa
   thì Problems/số cell đổi là đúng hành vi, không phải lỗi tutorial.
3. Nếu cùng commit, cùng dự án sạch mà số liệu vẫn lệch: ghi lại ảnh
   màn hình, dòng Problems nguyên văn, bước bạn vừa làm và commit;
   đó là báo cáo lỗi đủ để tái hiện. Đừng tự sửa số kỳ vọng cho khớp.

## Luật cập nhật tutorial sau mỗi cổng Gx (quy ước phase)

Quy ước bắt buộc từ P6.9.4 cho mọi phase/cổng milestone sau này
(Gx của M7/M8/M9/M10… và mọi phase đổi giao diện/số liệu/chức năng);
phụ lục G tóm tắt cùng luật này trong changelog:

1. **Plan mỗi phase ghi ảnh hưởng tutorial/Help**: chương nào đổi
   nhãn/số liệu/luồng, Help topic nào thêm/đổi, fixture
   `training-data/` nào thêm/sửa, screenshot nào chụp lại, dòng ma
   trận bao phủ nào thêm/đổi trạng thái. Không ảnh hưởng thì ghi rõ
   "không ảnh hưởng tutorial/Help" kèm lý do — không bỏ trống.
2. **Điều kiện trình ký cổng Gx** gồm đủ ba: ma trận bao phủ xanh
   (`check:tutorial` khớp route/help/cli/shell của bản mới, waiver
   mới có lý do), changelog tutorial (phụ lục G) có dòng cho cổng
   đó, và walkthrough mù chương bị ảnh hưởng bởi người/agent không
   viết chương. Thiếu một trong ba thì **waiver tường minh** ghi
   phạm vi + điều kiện mở lại trong STATE/OQ — không lặng lẽ bỏ qua,
   không tự ký cổng thay chủ sản phẩm.
3. **Đổi UI/nhãn/menu** cập nhật chương + screenshot + đường menu
   cùng PR của phase đổi UI; **đổi project mẫu/golden/số liệu** cập
   nhật số kỳ vọng + phụ lục F cùng PR. Số kỳ vọng phải kiểm chạy
   thật trên commit đóng băng mới trước khi viết; đổi commit đóng
   băng thì cập nhật bảng tương thích README/phụ lục G + đầu chương
   bị ảnh hưởng cùng thay đổi.
4. **Fixture đi cùng chương**: bước nào bảo mở/import/đối chiếu file
   thì file có trong `training-data/` + khai manifest
   `training-data.md` (file/chương-bước/nguồn/synthetic-hay-thật) và
   đóng vào bộ kit training khi phát hành kit mới; chỉ synthetic/mẫu,
   không dữ liệu khách thật, không manual hãng bản quyền. Tutorial
   tham chiếu file mà manifest/kit không có thì checker/gate đỏ.
5. **Chức năng gỡ/đổi nghĩa** đánh dấu deprecated trong chương +
   ma trận (không xóa lặng dòng bao phủ); route/Help topic/CLI mới
   phải có dòng ma trận + chương đích trước khi cổng Gx trình ký.
6. **Mỗi milestone** rà tuyến chính Đi nhanh (0,1,3,8,12,13,16,17,18)
   trọn điểm chạm, sinh PDF mới cùng nguồn, đóng kit training mới
   (manifest commit/checksum mới) nếu phát hành cho học viên; giới
   hạn bằng chứng (FAT/training/twin/rung/PID…) giữ cảnh báo tại chỗ,
   bỏ cảnh báo phải có quyết định + bằng chứng mới.
7. **Bản tiếng Anh** dịch sau khi bản Việt của cổng đó ổn định;
   không để bản dịch đi trước nội dung chưa chốt.
