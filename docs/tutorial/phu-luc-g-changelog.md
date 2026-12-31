# Phụ lục G — Changelog tutorial và tương thích phiên bản

## Mục lục

- [Bản tutorial này khớp với phần mềm nào](#bản-tutorial-này-khớp-với-phần-mềm-nào)
- [Lịch sử phiên bản tutorial](#lịch-sử-phiên-bản-tutorial)
- [Luật cập nhật tutorial sau mỗi cổng Gx](#luật-cập-nhật-tutorial-sau-mỗi-cổng-gx)
- [Khi số liệu máy bạn khác tutorial](#khi-số-liệu-máy-bạn-khác-tutorial)

Phụ lục này lập khung ở P6.9.3 và **đã chốt ở P6.9.4** cùng PDF
chính thức, Help mục Tutorial/deep-link anchor trong kit và bộ kit
training offline đầy đủ. **Cổng G6.9 đã được chủ sản phẩm ký
2026-12-25 13:06 +07** (ghi `docs/STATE.md` §92) với gap còn mở
nêu tại chỗ: Windows thật kit CHƯA CHẠY (`windowsVerified: false`,
chờ chạy checklist README kit trên máy Windows thật trước phát
học viên diện rộng), GPU/tablet/rig/dữ liệu thật X chưa, waiver
lúc ký G6.9 waiver OQ-690/G6.7 chưa đóng, G6.6 + OQ-673…688 đã xác nhận 2026-12-25 13:07 +07 (gap giữ nguyên mở),
hotfix OQ-691/693/694/695/696 + biến thể checkpoint kit chương 2
đã làm sau ký (hàng lịch sử dưới; STATE §93) — kit đóng 25/12 cũ
hơn docs/code ở các điểm đó, chờ đóng lại kit đợt sau. **Cập
nhật 2026-12-26 01:23 +07: anh Tiến đã ký đóng M6 với waiver
Electron + gap ghi rõ** (docs/STATE.md §8/§96) — G6.7 đóng theo
waiver phần còn lại OQ-690, Electron `.exe`/ký số CHƯA làm,
GP7/OQ-698 và các gap trên giữ nguyên; PR `develop` → `main`
theo D-001 sau commit ghi ký vào `develop`, CI xanh mới merge;
kit đóng lại bản M6 đã ký chờ chạy Windows thật. **Cập nhật
2026-12-26 sáng: kit bản M6 đã ký
`vcs-training-kit-2026-12-26-m6-signed.zip` SHA256
`4051e8da…7259f` đã chạy Windows thật đạt trên máy NDT-PC**
(server 4170, Problems 0 error/30 warning, ma trận C&E
0 UNBOUND · 70 NOT_RUN, PDF 248 trang, `vcs token generate
engineer` đạt; docs/STATE.md/§96 cập nhật). MANIFEST trong
zip đã phát hành vẫn ghi `windowsVerified: false` lịch sử
lúc đóng; kit đóng sau mới ghi `true`.

## Bản tutorial này khớp với phần mềm nào

| Hạng mục | Giá trị |
|---|---|
| Phiên bản app | `0.1.0` (`vcs version` in `vcs 0.1.0`) |
| Commit đóng băng số liệu/giao diện | `14d227ddb1fb26ffdccab29b4554e168539e6f58` (P6.7.1, menu 6 nhóm) |
| Ngôn ngữ | Tiếng Việt là bản chuẩn; thư mục `en/` mới là khung, dịch sau cổng G6.9 khi bản Việt ổn định |
| Đường chạy học | Mã nguồn + Node 22/pnpm 10 (chương 1) và bộ training offline đầy đủ đã đóng P6.9.4 (`vcs-training-kit-<ngày>.zip`: webapp + tutorial Markdown/PDF + 4 project mẫu + `training-data/` + `MANIFEST.yaml`; Windows thật CHƯA CHẠY khi đóng, `windowsVerified: false`); kit webapp đóng 2026-12-24 từ develop `535e471` chỉ là tiền thân chỉ-webapp, không học bằng kit cũ (chương 1 phân biệt) |
| Ma trận bao phủ | 281 dòng (route 85, help 76 gồm topic `tutorial` P6.9.4, cli 92 gồm `vcs token generate` hotfix OQ-696, shell 28), waiver 22 có lý do; kiểm bằng `check:tutorial` |
| Screenshot | Theme Sáng, tiếng Việt, 1440×900, Chromium headless swiftshader từ server thật; không phải GPU/tablet/rig thật |

Chạy commit khác commit đóng băng thì nhãn menu, số Problems, số
cell/rule và cả danh sách lệnh CLI/mã diagnostic có thể đã đổi hợp
lệ. Đối chiếu changelog này + ma trận bao phủ trước khi kết luận
tutorial sai.

## Lịch sử phiên bản tutorial

| Mốc | Nội dung | Trạng thái |
|---|---|---|
| P6.9.1 (2026-12-24/25) | Khung tutorial + ma trận bao phủ 279 dòng + chương mẫu 0, 1, 12 duyệt giọng/độ chi tiết; checker `check:tutorial`; phát hiện OQ-691 (phím `?` chèn dấu vào ô tìm Help) | Đã merge; chương mẫu là chuẩn giọng cho 2–21 |
| P6.9.2 (2026-12-25) | Chương 2–11 theo cùng khuôn, số kiểm chạy thật; fixture training-data chương 3, 6, 10, 11 + manifest; nhánh kit zip trong chương 1, mở rộng thành bộ training offline trọn gói (đóng ở P6.9.4); OQ-692 (đóng gói kit), OQ-693 (chữ wizard cũ), OQ-694 (`REF-E001` profile sổ nguồn) | Đã merge PR #207; kit đầy đủ đóng ở P6.9.4 |
| P6.9.3 (2026-12-25) | Chương 13–21 + phụ lục B–G: kiểm chứng/capstone/FAT/gói (13–18), twin/đào tạo/vận hành (19–21), diagnostic/thuật ngữ/checklist/CLI/đáp án/changelog (B–G); fixture training-data chương 13, 14, 15, 16, 20 + manifest 18 mục; phụ lục F đủ số kỳ vọng 0–21; PDF build thử cùng nguồn; OQ-695 (REF-E001 enum openLoop), OQ-696 (chưa UI/CLI cấp token) | Đã merge PR #208, develop `1ad9a879`; gate FULL bắt 3 lỗi docs đã sửa + delta PASS |
| P6.9.4 (2026-12-25) | PDF chính thức cùng nguồn Markdown (`scripts/build-tutorial-pdf.mjs`) + Help topic `tutorial` vi/en (bản đồ 0–21/phụ lục, deep-link anchor PDF/Markdown trong kit, route `/help` thật) + script đóng bộ kit training đầy đủ `scripts/package-training-kit.mjs` (webapp + node.exe/.bat + tutorial MD/PDF + 4 project mẫu + `training-data/` + README checklist + `MANIFEST.yaml` SHA256 từng phần; `--verify` giải nén sạch kiểm cấu trúc/checksum/tham chiếu; Windows thật CHƯA CHẠY, `windowsVerified: false`) + chương 1/README/phụ lục G hết trạng thái chờ + luật cập nhật tutorial sau mỗi cổng Gx ghi quy ước phase ở README tutorial + walkthrough mù toàn tuyến 0–21 ở gate | Đã merge PR #209, develop `984fde3d`; **G6.9 chủ sản phẩm ĐÃ KÝ 2026-12-25 13:06 +07** (STATE §92) với gap Windows thật kit/GPU/tablet/rig/dữ liệu thật X chưa chạy; waiver OQ-690 còn mở (G6.7 chưa đóng), G6.6 chờ xác nhận riêng, chưa đẩy main |
| Hotfix OQ-691/693/694/695/696 (2026-12-25, sau ký G6.9) | Phím `?` mở Help ô tìm rỗng + Esc trả tiêu điểm đúng (chương 1, phụ lục C); chữ wizard/shell placeholder/coverage hết hẹn phase đã qua (chương 2); profile sổ nguồn + enum equivalence hết `REF-E001` giả (chương 3/14/15, phụ lục B/F); CLI `vcs token generate <role>` cấp token chính thức, OQ-696 đóng một phần — UI cấp/thu hồi/audit/hạn + HTTPS D-016 còn chờ phase quản trị (chương 6/21, phụ lục E, ma trận CLI 91→92); checkpoint chương 2 thêm biến thể đường kit | Docs/code đã sửa kèm regression test; **kit `vcs-training-kit-2026-12-25.zip` đóng trước hotfix nên cũ hơn** ở chương 1/2/3/14/15/21 + phụ lục B/C/E/F/G, chữ wizard/Help và CLI token chưa có trong `vcs.bat` của kit — đóng lại kit đợt sau trước phát học viên diện rộng, cùng checklist Windows thật còn chờ |
| P6.7.4 đợt 1 (2026-12-27) | UX màn legacy Dữ liệu/Import: tab segmented 9 màn, wizard Import thanh bước vòng số + thẻ/bảng/badge confidence/chip + thanh hành động dính đáy một nút chính ghi bước đích, Tags/C&E bảng header dính + mật độ Gọn/Vừa + chip tổng hợp C&E; nhãn lọc Nhất quán `CON-W006 (23 phát hiện · 22 dòng)` + mục Phát hiện ngoài ma trận (BIN01); chương 3/5/12 cập nhật nhãn + chụp lại ảnh ch03 data-io/data-import, ch12 ce-matrix 1440×900; fixer gate đợt 1: bảng mapping bước 3 hiện đủ 14 field cố định (6 gợi ý high + 8 chưa gán), đổi mapping chưa Áp dụng thì Tiếp tục khóa kèm lý do, nút Ghi thử Tags vừa hàng Gọn/Vừa, vùng cuộn Tags focus được bằng bàn phím — chương 3 bước 6 + bảng điểm kiểm cập nhật kỳ vọng 14 hàng | Đang triển khai/gate độc lập; kit m6-signed cũ hơn giao diện này — đóng lại kit đợt sau; số liệu kỳ vọng chương 5/12 không đổi, chương 3 bước 3 đổi như cột nội dung |
| Hotfix AF01 scale (2026-12-27) | Twin crusher từng hiện nhãn AF01 hàng nghìn % (raw S7 0–27648 đọc như %) và rotate AF01 cô lập vượt trần 3600°/s: `AF01_SPEED_FB`/`AF01_SPEED_REF` khai scaling eng 0–100 % trong tags.yaml, twin chuyển raw→eng theo scaling trước behavior/label như Watch (label CT01 A cũng đúng thang); chương 19 bước 1 + chương 8 bảng sự cố ghi rõ raw/eng và decel VFD 10 s (RUN_FB còn TRUE ~10 s sau STOP_AF01 là đúng ngữ nghĩa, seal đã nhả) | Đang triển khai/gate độc lập; kit m6-signed cũ hơn bản sửa — đóng lại kit đợt sau; baseline hash/Problems kỳ vọng không đổi (kiểm ở gate) |
| Hotfix P6.7.5 tutorial (2026-12-27) | 5 lỗi thật khi đi tutorial kit m6-signed (OQ-711): actor tên có dấu "Tiến" chết fetch header (mã hóa UTF-8 hai phía, chương 17); waive punch gửi payload lồng bị FAT-E019 (gửi phẳng reason/expires, chương 17); pass-rate dashboard nhân thừa 100 thành 10000,0% (chương 13 hiện đúng 100,0%); hộp xuất zip không hiện tên file/hash (hiện filename + SHA-256 gói/manifest, chương 21); tiến độ FAT 5/5 cạnh 6 pass (hiện 6/6 bước · bắt buộc 5/5, chương 17/phụ lục F). Screenshot chương 13/17 chụp trước hotfix còn số cũ, ghi tại chỗ, chờ chụp lại khi đóng kit | Implementer xong local, chờ gate độc lập + PR/merge + đóng kit; kit m6-signed cũ hơn bản sửa ở 5 điểm trên |
| P6.7.4 đợt 2 (2026-12-28) | UX legacy PLC/Plant/Comms/Test/HMI về hệ Field/card/bảng/toolbar (chương 4/6/11 chụp lại ảnh Plant/PLC/Comms/HMI screens/designer 1440×900); Ctrl+K tìm "C&E" ra Ma trận C&E (legacy) phân biệt Design review (OQ-704, chương 12); snapshot/HMI delete dùng ConfirmDialog, hủy có notice (OQ-708, chương 8/11); End nav legacy focus tiêu đề route HMI không rơi BODY (OQ-709). Screenshot cũ chương 13/17 đã chụp lại: verify-library nhãn phase sau M6, verify-dashboard Pass-rate 100.0%, fat-session-signed tiến độ 6/6 bước · bắt buộc 5/5 — bỏ ghi chú ảnh cũ tại chỗ | Implementer xong local, chờ gate độc lập FULL + PR/merge + đóng kit bản mới windowsVerified:false; số liệu kỳ vọng không đổi |
| P6.7.6 (2026-12-30) | Dirty guard OQ-712: sửa chưa lưu ở PLC/Plant/Comms và mọi editor có trạng thái chưa lưu (Topology, Process Studio, Builder, Alarm, Sequences, FAT Procedures, Twin, Trends, Symbols, Run layout, wizard import/tạo dự án/recording→test, bindings C&E) rồi chuyển tab/màn/Ctrl+K/đóng trang đều bị hỏi hộp thoại **Thay đổi chưa lưu** — **Ở lại** mặc định an toàn, **Bỏ thay đổi** tường minh mới rời; chương 6 ghi luật tại bước đọc OB1. Không đổi số liệu kỳ vọng, không chụp lại screenshot (hộp thoại không nằm trong ảnh tĩnh) | Implementer xong local, chờ gate độc lập FULL + PR/merge; chưa đóng kit mới theo Q3 — kit ux-legacy-2 cũ hơn bản sửa ở điểm này |
| P6.7.7 (2026-12-31) | Popstate dirty guard OQ-713: nút Back/Forward trình duyệt khi đang sửa chưa lưu cũng hỏi hộp thoại **Thay đổi chưa lưu** (**Ở lại** mặc định/Esc, **Bỏ thay đổi** tường minh) như chuyển tab P6.7.6, nhờ history sentinel ở router; chương 6 ghi luật tại bước đọc OB1. Không đổi số liệu kỳ vọng, không chụp lại screenshot | Implementer xong local, chờ gate delta thí điểm gate lai + CI/PR/merge; chưa đóng kit mới theo Q3 — kit ux-legacy-2 cũ hơn bản sửa ở điểm này |

Waiver còn hiệu lực liên quan tutorial/vận hành: **OQ-690 phần
còn lại** hoãn spike Electron `.exe`/ký số (CHƯA làm) — phần e2e
GP1–GP10 + kiểm toán perf/a11y/i18n của waiver đã mở lại và làm ở
P6.7.2 (GP 9/10 PASS, GP7 FAIL một phần OQ-698; OQ-689 đóng,
OQ-699/700/701 mở); cổng G6.7 đóng theo waiver Electron khi anh
ký đóng M6 2026-12-26 01:23 +07, Electron làm ở phase đóng gói
sau M6. Các giới hạn dữ liệu thật còn mở được
nêu tại chỗ trong chương: X-010 historian, X-011 mô hình 3D, X-012
mẫu SCADA, OQ-684 (khai cố ý không gán/namespace scenarios), OQ-685
(lịch sử rotate server), OQ-688 (witness đọc nội dung pack). OQ-691/693/694/695 đã đóng ở đợt
hotfix sau ký G6.9; OQ-696 đóng một phần bằng CLI `vcs token
generate` — UI cấp/thu hồi/audit/hạn token + HTTPS LAN D-016 còn
mở chờ phase quản trị (chương 21). OQ-692 (đóng gói kit training)
đã đóng ở P6.9.4; kit bản M6 đã ký đã chạy Windows thật đạt
2026-12-26 sáng trên NDT-PC (ghi ở đầu phụ lục), phát học
viên diện rộng còn chờ kiểm SmartScreen/antivirus máy khách
và kit đóng sau ghi `windowsVerified: true`. Ctrl+K không
index ma trận C&E legacy ghi OQ-704.

## Luật cập nhật tutorial sau mỗi cổng Gx

Tóm tắt luật đã chốt; bản quy ước đầy đủ ở
[README tutorial — Luật cập nhật tutorial sau mỗi cổng Gx](README.md#luật-cập-nhật-tutorial-sau-mỗi-cổng-gx-quy-ước-phase),
ghi ở P6.9.4. Áp dụng cho mọi cổng milestone sau này (Gx của
M7/M8/M9/M10… và các phase đổi giao diện/số liệu):

1. **Mỗi phase mới ghi ảnh hưởng tutorial/Help trong plan của
   phase**: chương nào đổi nhãn/số liệu/luồng, Help topic nào đổi,
   fixture `training-data/` nào thêm/sửa, screenshot nào chụp lại.
   Không ghi được ảnh hưởng thì ghi rõ "không ảnh hưởng" kèm lý do.
2. **Điều kiện trình ký cổng Gx** gồm: ma trận bao phủ xanh
   (`check:tutorial` khớp route/help/cli/shell của bản mới, waiver
   mới có lý do), changelog tutorial (phụ lục này) có dòng cho cổng
   đó, và walkthrough mù chương bị ảnh hưởng bởi người/agent không
   viết chương. Thiếu một trong ba thì phải có **waiver tường minh**
   ghi phạm vi + điều kiện mở lại — không lặng lẽ bỏ qua.
3. **Số liệu kỳ vọng kiểm chạy thật** trên commit đóng băng mới
   trước khi viết/sửa chương; số chưa kiểm không khẳng định. Đổi
   commit đóng băng thì cập nhật bảng tương thích ở đầu phụ lục này
   + đầu mỗi chương bị ảnh hưởng trong cùng thay đổi.
4. **Fixture đi cùng chương**: bước nào bảo mở/import/đối chiếu file
   thì file có trong `training-data/` + khai manifest
   (file/chương-bước/nguồn/synthetic-hay-thật); chỉ synthetic/mẫu,
   không dữ liệu khách thật, không manual hãng bản quyền. Tutorial
   tham chiếu file mà manifest không có thì checker đỏ.
5. **Screenshot chụp lại khi nhãn/màn đổi**: theme Sáng, tiếng Việt,
   1440×900, server thật, caption đánh số khớp bước, alt text,
   không lộ token/đường dẫn cá nhân. Ảnh Help cũ chỉ tái dùng khi
   đúng màn/nhãn tại commit đóng băng và ghi rõ nguồn.
6. **Giới hạn bằng chứng nêu tại chỗ**: thay đổi nào chạm FAT/
   training/twin/rung/PID phải giữ cảnh báo giới hạn trong chương
   liên quan (witness tự xác nhận, ký lite không PKI, rung chỉ tư
   vấn, twin read-only, training không chứng chỉ…). Bỏ cảnh báo
   phải có quyết định + bằng chứng mới, không sửa lặng.
7. **Bản tiếng Anh dịch sau** khi bản Việt của cổng đó ổn định;
   không để bản dịch đi trước nội dung chưa chốt.

## Khi số liệu máy bạn khác tutorial

1. Kiểm `vcs version` + commit bản đang chạy và đối chiếu bảng
   tương thích ở đầu phụ lục. Khác commit đóng băng thì đọc dòng
   changelog của mốc gần nhất trước khi kết luận lỗi.
2. Kiểm dự án đang mở có đúng mẫu sạch không: bản sao đã tạo
   phiên/bookmark/baseline, đã import/commit, đã bật pack thì
   Problems/điểm/danh sách đổi là hành vi đúng.
3. Cùng commit, cùng dự án sạch mà số vẫn lệch: ghi ảnh màn hình,
   dòng diagnostic nguyên văn, bước vừa làm và commit — đó là báo
   cáo lỗi đủ tái hiện (xem cuối [phụ lục B](phu-luc-b-diagnostic.md)).
   Đừng tự sửa số kỳ vọng trong tutorial cho khớp.
