# Ma trận bao phủ tutorial VCS (phụ lục A)

## Mục lục

- [Cách đọc và cách kiểm](#cách-đọc-và-cách-kiểm)
- [Tổng số](#tổng-số)
- [Bảng bao phủ](#bảng-bao-phủ)

## Cách đọc và cách kiểm

Ma trận này là phụ lục A của tutorial. Mỗi dòng là một chức năng tại commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58` (phiên bản app `0.1.0`, kiểm kê P6.9.1 ngày 2026-12-24, cập nhật trạng thái chương 2–11 (P6.9.2), 13–21 + phụ lục B–G (P6.9.3) và Help topic `tutorial` (P6.9.4) ngày 2026-12-25): route trong `apps/web/src/modules/index.ts`, Help topic trong `apps/web/src/help/help-core.ts`, lệnh CLI lá trong `apps/cli/src/commands/index.ts` (đối chiếu `vcs --help` chạy thật), và tính năng shell/menu/dock/phím tắt/theme/ngôn ngữ/kiosk kiểm kê tay từ shell + i18n vi.

Cột "Chương/bước dự kiến" trỏ chương 0–21 hoặc phụ lục A–G theo cấu trúc plan P6.9. Loại bao phủ: `làm theo` (tuyến chính crusher), `bài phụ` (hello-tags/motor-interlock/pack/archive mẫu hoặc CLI song song), `tra cứu` (phụ lục/legacy/overview), `giới hạn đã biết` (chờ dữ liệu/rig thật hoặc lỗi đã ghi OQ), `waiver` (không bao phủ, cột cuối bắt buộc ghi lý do). Trạng thái gắn với phase-chương và script kiểm nhất quán này: `đã viết (P6.9.1)` chỉ chương 0, 1, 12; `đã viết (P6.9.2)` chương chính 2–11 (tham chiếu phụ tới chương đã viết 0–12 được phép, vd help `data-legacy` phần IO chương 3 + phần C&E chương 12); `đã viết (P6.9.3)` chương chính 13–21 hoặc phụ lục A–G (2 dòng legacy một phần P6.9.1 đã hoàn tất ở phụ lục C P6.9.3); `đã viết (P6.9.4)` chương chính 0–21 hoặc phụ lục A–G (PDF/Help Tutorial/kit/walkthrough chạm toàn tuyến); `waiver` miễn quy tắc chương nhưng bắt buộc lý do. Gán sai phase-chương (vd đã viết P6.9.2 mà chương chính 13, dự kiến P6.9.3 mà chương chính 2) là lệch script bắt. Phụ lục C là thuật ngữ + phím tắt + taxonomy menu (gồm bảng redirect legacy trong taxonomy), không phải nơi chứa nội dung legacy chính — nội dung legacy nằm ở chương của màn đó (IO chương 3, C&E chương 12) và tour chương 1.

Kiểm tự động: `node scripts/check-tutorial-coverage.mjs` (đăng ký `check:tutorial` trong `package.json`; test `scripts/check-tutorial-coverage.test.ts` chạy trong `pnpm test` nên CI bắt được mà không sửa `ci.yml`). Script parse route/Help topic/CLI lá từ code (nháy đơn lẫn nháy kép), đối chiếu ma trận hai chiều, kiểm chương đích hợp lệ, trạng thái khớp phase-chương (đã viết P6.9.2 chương chính 2–11, đã viết P6.9.3 chương chính 13–21/phụ lục, đã viết P6.9.4 chương chính 0–21/phụ lục, đã viết một phần bắt buộc ghi phần chưa viết), hàng shell trùng id/sai số cột, waiver có lý do thật và loại/trạng thái waiver nhất quán, tham chiếu `training-data/…` (kể cả kiểu backslash Windows) phải khai manifest và mọi mục manifest khai — file hay thư mục — phải tồn tại, và kiểm link/ảnh/anchor `#...` trong `docs/tutorial/` (anchor theo slug GitHub của tiêu đề đích). Thêm route/topic/lệnh mới mà không thêm dòng ma trận thì script đỏ và nêu tên định danh. **Giới hạn của script:** nó kiểm định danh tồn tại + chương đích thuộc cấu trúc 0–21/A–G + trạng thái khớp phase-chương, nhưng không kiểm gán chương có đúng nội dung không (vd twin→chương 19, operator-log→chương 10, compare runs→chương 13) — ngữ nghĩa gán chương là **review tay theo plan P6.9** ở mỗi cổng phase, gate độc lập đối chiếu chương đã viết với từng dòng trạng thái "đã viết". Audit grep của gate: dòng CLI đã viết phải thấy tên lệnh nguyên văn ngoài ma trận, dòng route phải thấy route nguyên văn (thay `:p` bằng id dự án mẫu); help topic id và shell id là định danh nội bộ không hiện trên giao diện nên ngoại lệ grep nguyên văn — đối chiếu theo màn/nhãn chương dạy (nút Trợ giúp theo ngữ cảnh mở đúng chủ đề của màn, shell đối chiếu nhãn menu/dock/phím tắt), không bịa id vào chương cho học viên.

## Tổng số

- Tổng dòng: **281** — route 85, help 76, cli 92, shell 28.
- Theo loại bao phủ: bài phụ 91, giới hạn đã biết 9, làm theo 136, tra cứu 23, waiver 22.
- Theo trạng thái (parse thật): đã viết (P6.9.4) **2**, đã viết (P6.9.3) **113**, đã viết (P6.9.2) **115**, đã viết (P6.9.1) **29**, waiver **22** — tổng 281. Không còn dòng dự kiến/một phần. Dòng CLI thứ 92 (`vcs token generate`) thêm ở hotfix OQ-696 sau ký G6.9, trạng thái ghi theo phase-chương P6.9.4 (chương 21) kèm ghi chú hotfix ở cột cuối.
- Waiver: 22 dòng, mọi dòng đều có lý do ở cột cuối (placeholder/catch-all chưa có màn thật; Electron theo waiver OQ-690 phần còn lại, GP/kiểm toán đã chạy P6.7.2 nhưng tutorial không bao phủ việc chạy chúng — GP7 FAIL một phần OQ-698).
- Đã viết đủ chương 0–21 + phụ lục A–G: 0/1/12 ở P6.9.1, 2–11 ở P6.9.2, 13–21 + phụ lục B–G ở P6.9.3. P6.9.4: PDF chính thức cùng nguồn, Help topic `tutorial` (bản đồ chương/phụ lục + đường kit/PDF, deep-link anchor trong kit), script đóng bộ kit training + verify giải nén, walkthrough mù toàn tuyến. **G6.9 đã ký 2026-12-25 13:06 +07** (STATE §92; gap Windows thật kit/GPU/tablet/rig/dữ liệu thật X chưa chạy). **M6 ĐÃ KÝ 2026-12-26 01:23 +07 với waiver Electron + gap ghi rõ** (STATE §8/§96; G6.7 đóng theo waiver phần còn lại OQ-690, Electron `.exe`/ký số CHƯA làm, GP7/OQ-698 giữ nguyên; kit bản M6 đã ký `4051e8da…7259f` đã chạy Windows thật đạt 2026-12-26 sáng trên NDT-PC, docs/STATE.md/§96 cập nhật).

## Bảng bao phủ

| Loại | Định danh | Chương/bước dự kiến | Loại bao phủ | Trạng thái | Waiver/lý do/ghi chú |
|---|---|---|---|---|---|
| route | `/` | Chương 1 — mở danh sách dự án, mở crusher | làm theo | đã viết (P6.9.1) | — |
| route | `/projects/new` | Chương 2 — wizard tạo dự án (bài phụ hello-tags) | bài phụ | đã viết (P6.9.2) | — |
| route | `/p/:p/dashboard` | Chương 1 — tour shell + thẻ 6 nhóm workflow | làm theo | đã viết (P6.9.1) | — |
| route | `/p/:p/data/sources` | Chương 3 — nguồn dữ liệu + import IO list | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/data/intake` | Chương 7 — nạp archive .zap21, viewer | bài phụ | đã viết (P6.9.2) | archive mẫu; dữ liệu thật chờ X-009…X-012 |
| route | `/p/:p/data/io` | Chương 3 — tag/IO list (màn legacy trong khung) | làm theo | đã viết (P6.9.2) | màn legacy đóng băng, thao tác qua khung mới |
| route | `/p/:p/data/import` | Chương 3 — import Excel/CSV theo profile | làm theo | đã viết (P6.9.2) | màn legacy trong khung |
| route | `/p/:p/data/equipment` | Chương 4 — — | waiver | waiver | placeholder P6.1.2, chưa có màn thật; equipment học ở chương 4 qua topology/model |
| route | `/p/:p/data/topology` | Chương 4 — topology material/signal/interlock | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/data/ce` | Chương 12 — đọc ma trận C&E crusher | làm theo | đã viết (P6.9.1) | — |
| route | `/p/:p/data/requirements` | Chương 5 — — | waiver | waiver | placeholder P6.1.2, chưa có màn thật; truy vết requirements qua CLI vcs req + chương 5 |
| route | `/p/:p/data/consistency` | Chương 5 — nhất quán IO/PLC/SCADA/equipment | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/data/design-review` | Chương 5 — finding DR-001…012, xử lý/waiver | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/data/refs` | Chương 5 — tham chiếu chéo, where-used, rename | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/data/*` | Chương 3 — — | waiver | waiver | catch-all placeholder M6.1, không phải màn chức năng |
| route | `/p/:p/model/equipment` | Chương 4 — equipment model motor/conveyor/valve/analog/silo | làm theo | đã viết (P6.9.2) | màn legacy trong khung |
| route | `/p/:p/model/process` | Chương 4 — process model + Model Studio + shadow + historian | làm theo | đã viết (P6.9.2) | chưa modelApproved — ghi giới hạn trong chương |
| route | `/p/:p/model/studio` | Chương 4 — — | waiver | waiver | placeholder P6.5.3; Model Studio thật nằm trong /model/process |
| route | `/p/:p/model/calibration` | Chương 4 — — | waiver | waiver | placeholder P6.5.4, chưa có màn thật |
| route | `/p/:p/model/tuning` | Chương 4 — — | waiver | waiver | placeholder P6.5.5, chưa có màn thật |
| route | `/p/:p/model/*` | Chương 4 — — | waiver | waiver | catch-all placeholder M6.5, không phải màn chức năng |
| route | `/p/:p/controller/code` | Chương 6 — code SCL/SoftPlc nội bộ | làm theo | đã viết (P6.9.2) | màn legacy trong khung |
| route | `/p/:p/controller/viewer` | Chương 7 — — | waiver | waiver | placeholder P6.5.7; viewer rung thật ở /data/intake chương 7 |
| route | `/p/:p/controller/import` | Chương 6 — import SCL/Openness | bài phụ | đã viết (P6.9.2) | màn legacy trong khung; mẫu thật chờ dữ liệu TIA |
| route | `/p/:p/controller/adapters` | Chương 6 — adapter PLCSIM/PLC thật, comms gateway | bài phụ | đã viết (P6.9.2) | cần PLCSIM/rig thật cho phần ngoài mô phỏng nội bộ |
| route | `/p/:p/controller/capabilities` | Chương 6 — — | waiver | waiver | placeholder P6.5.7, chưa có màn thật |
| route | `/p/:p/controller/*` | Chương 6 — — | waiver | waiver | catch-all placeholder M6.5, không phải màn chức năng |
| route | `/p/:p/run/overview` | Chương 8 — Run/Pause/Step/tốc độ/sim time | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/watch` | Chương 8 — watch tag, force/ghi có kiểm soát | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/scope` | Chương 9 — scope trigger/cursor | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/faults` | Chương 10 — tiêm lỗi theo equipment | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/events` | Chương 9 — sự kiện/journal, đọc sự cố theo timeline | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/recordings` | Chương 8 — recording/replay scrub | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/snapshots` | Chương 8 — snapshot/restore | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/run/controller` | Chương 8 — controller mode trong run console | làm theo | đã viết (P6.9.2) | adapter thật xem chương 6 |
| route | `/p/:p/run/*` | Chương 8 — — | waiver | waiver | catch-all placeholder M6.2, không phải màn chức năng |
| route | `/p/:p/hmi/screens` | Chương 11 — HMI workspace, danh sách màn hình | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/designer/:id` | Chương 11 — designer widget/symbol | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/runtime/:id` | Chương 11 — runtime, kiosk/tablet | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/symbols` | Chương 11 — symbol manager, import SVG an toàn | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/operator-log` | Chương 10 — operator log (cùng tiêm lỗi/alarm theo plan P6.9) | làm theo | đã viết (P6.9.2) | phía trainee nhắc lại chương 20 |
| route | `/p/:p/hmi/alarms` | Chương 10 — alarm list ack/shelve/flood/standing | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/faceplates` | Chương 11 — faceplate motor/VFD/valve/analog/PID/group, role MEM | làm theo | đã viết (P6.9.2) | PID_Compact không phải bằng chứng hãng |
| route | `/p/:p/hmi/trends` | Chương 9 — HMI trend, pen, xuất dữ liệu | làm theo | đã viết (P6.9.2) | — |
| route | `/p/:p/hmi/*` | Chương 11 — — | waiver | waiver | catch-all placeholder M6.4, không phải màn chức năng |
| route | `/p/:p/verify/dashboard` | Chương 13 — verify dashboard, gate verdict | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/library` | Chương 13 — thư viện kịch bản | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/generate` | Chương 13 — generate wizard sinh test | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/builder` | Chương 13 — scenario builder | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/builder/:id` | Chương 13 — builder chi tiết một kịch bản | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/test-center` | Chương 13 — test center (màn legacy trong khung) | bài phụ | đã viết (P6.9.3) | màn legacy đóng băng |
| route | `/p/:p/verify/tests` | Chương 13 — chạy test, đọc fail, flaky | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/runs` | Chương 13 — runs, compare, trend | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/runs/:id` | Chương 13 — chi tiết một lượt chạy | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/compare` | Chương 13 — compare runs (baseline compare đào sâu Chương 14) | làm theo | đã viết (P6.9.3) | theo plan P6.9: compare runs ở chương sinh/chạy test |
| route | `/p/:p/verify/coverage` | Chương 13 — coverage chưa phủ | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/sequences` | Chương 13 — sequences/permissive GS | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/equivalence` | Chương 14 — equivalence logic cũ/mới | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/mutation` | Chương 14 — mutation killed/survived | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/baselines` | Chương 14 — baseline compare; đóng baseline ở chương 16 | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/verify/*` | Chương 13 — — | waiver | waiver | catch-all placeholder M6.3, không phải màn chức năng |
| route | `/p/:p/audit` | Chương 18 — audit trail đọc/xuất | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/procedures` | Chương 16 — soạn/sửa procedure FAT | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/procedures/:id` | Chương 16 — procedure chi tiết | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/sessions` | Chương 17 — danh sách phiên FAT | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/sessions/:id` | Chương 17 — chạy phiên FAT từng bước | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/witness/:id` | Chương 17 — witness confirm | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/sessions/:id/witness` | Chương 17 — witness trong phiên | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/punch` | Chương 17 — punch/deviation/waiver | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/loopcheck` | Chương 16 — loopcheck/SAT checklist | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/packages` | Chương 18 — gói FAT trong màn báo cáo | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/fat/*` | Chương 17 — — | waiver | waiver | catch-all placeholder M6.3, không phải màn chức năng |
| route | `/p/:p/reports` | Chương 18 — reports PDF/XLSX/JSON, đóng + verify gói FAT | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/libraries` | Chương 4 — packs + Library Manager | làm theo | đã viết (P6.9.2) | ở nhóm Thiết kế & dữ liệu |
| route | `/p/:p/twin/viewer` | Chương 19 — 3D twin viewer read-only | làm theo | đã viết (P6.9.3) | ở nhóm Điều khiển & mô phỏng; crusher có twin Blender synthetic P6.6.4, model thật chờ X-011 |
| route | `/p/:p/twin/mapping` | Chương 19 — mapping editor node/thiết bị/tag | làm theo | đã viết (P6.9.3) | — |
| route | `/p/:p/twin/behaviors` | Chương 19 — behaviors rotate enableTag/scale + gợi ý draft theo vai/translate/visibility/label/hotspot | làm theo | đã viết (P6.9.3) | cập nhật P6.6.4: twin crusher Blender + enable/scale + panel gợi ý draft |
| route | `/p/:p/twin/*` | Chương 19 — — | waiver | waiver | catch-all placeholder M6.6, không phải màn chức năng |
| route | `/p/:p/training` | Chương 20 — instructor/trainee/debrief | làm theo | đã viết (P6.9.3) | — |
| route | `/train/instructor/:session` | Chương 20 — — | waiver | waiver | placeholder P6.4.7; panel thật ở /p/:p/training chương 20 |
| route | `/train/trainee/:session` | Chương 20 — — | waiver | waiver | placeholder P6.4.7; panel thật ở /p/:p/training chương 20 |
| route | `/env` | Chương 21 — — | waiver | waiver | placeholder P6.5.6, chưa có màn thật; vận hành/quản trị chương 21 qua CLI + thanh trạng thái |
| route | `/settings` | Chương 21 — — | waiver | waiver | placeholder P6.5.6, chưa có màn thật; token/vai trò chương 21 + nút vai trò trên shell |
| route | `/legacy/:view` | Phụ lục C — bảng redirect 9 view (taxonomy menu); tour Chương 1: Giao diện cũ đi qua redirect `/legacy/tags` → `/p/:p/data/io` | tra cứu | đã viết (P6.9.3) | `/legacy/:view` là redirect sang route mới của dự án đang mở, không phải app riêng; tour chương 1 đã viết P6.9.1, bảng Phụ lục C viết P6.9.3 |
| route | `/help` | Chương 1 — Help theo ngữ cảnh, tìm kiếm, phím ? | làm theo | đã viết (P6.9.1) | — |
| help | `shell` | Chương 1 — tour shell/dock/theme/kiosk | làm theo | đã viết (P6.9.1) | — |
| help | `shortcuts` | Chương 1 — Ctrl+K, phím ? | làm theo | đã viết (P6.9.1) | — |
| help | `help` | Chương 1 — dùng Help theo ngữ cảnh | làm theo | đã viết (P6.9.1) | — |
| help | `tutorial` | Chương 0 — bản đồ tutorial 0–21/phụ lục A–G, tuyến Đi nhanh, PDF/Markdown + training-data trong bộ kit training offline | tra cứu | đã viết (P6.9.4) | Help topic mới P6.9.4; deep-link chương là anchor PDF/Markdown trong kit, webapp không phục vụ Markdown trực tiếp |
| help | `projects` | Chương 2 — project/workspace/wizard | làm theo | đã viết (P6.9.2) | — |
| help | `dashboard` | Chương 1 — dashboard + thẻ 6 nhóm | làm theo | đã viết (P6.9.1) | — |
| help | `data-sources` | Chương 3 — nguồn + import | làm theo | đã viết (P6.9.2) | — |
| help | `data-consistency` | Chương 5 — nhất quán | làm theo | đã viết (P6.9.2) | — |
| help | `data-topology` | Chương 4 — topology | làm theo | đã viết (P6.9.2) | — |
| help | `data-design-review` | Chương 5 — design review | làm theo | đã viết (P6.9.2) | — |
| help | `data-refs` | Chương 5 — refs/where-used | làm theo | đã viết (P6.9.2) | — |
| help | `data-legacy` | Chương 3 — phần IO của màn legacy (tab Tags/lọc/import); phần C&E Chương 12 | làm theo | đã viết (P6.9.2) | phần C&E đã viết chương 12 ở P6.9.1, phần IO hoàn tất chương 3 ở P6.9.2 — đủ cả hai phần |
| help | `model-equipment` | Chương 4 — equipment model | làm theo | đã viết (P6.9.2) | — |
| help | `controller-setup` | Chương 6 — adapter/code/import | bài phụ | đã viết (P6.9.2) | — |
| help | `run-overview` | Chương 8 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-watch` | Chương 8 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-scope` | Chương 9 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-faults` | Chương 10 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-events` | Chương 9 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-recordings` | Chương 9 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-snapshots` | Chương 8 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `run-controller` | Chương 8 — run console | làm theo | đã viết (P6.9.2) | — |
| help | `verify-library` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-sequences` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-generate` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-builder` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-tests` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-runs` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-compare` | Chương 14 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-coverage` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-dashboard` | Chương 13 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-baselines` | Chương 14 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-equivalence` | Chương 14 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `verify-mutation` | Chương 14 — kiểm chứng | làm theo | đã viết (P6.9.3) | — |
| help | `fat-procedures` | Chương 16 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `fat-sessions` | Chương 17 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `fat-punch` | Chương 17 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `fat-witness` | Chương 17 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `fat-signing` | Chương 17 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `fat-loopcheck` | Chương 16 — FAT | làm theo | đã viết (P6.9.3) | — |
| help | `reports` | Chương 18 — báo cáo + gói FAT | làm theo | đã viết (P6.9.3) | — |
| help | `audit` | Chương 18 — audit trail | làm theo | đã viết (P6.9.3) | — |
| help | `overview` | Chương 0 — bản đồ tính năng + workflow 6 chặng | làm theo | đã viết (P6.9.1) | — |
| help | `overview-data` | Chương 3 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `overview-run` | Chương 8 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `overview-verify` | Chương 13 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-fat` | Chương 16 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-intake` | Chương 7 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `intake-viewer` | Chương 7 — rung intake, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| help | `intake-diff` | Chương 7 — rung intake, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| help | `intake-cli` | Chương 7 — rung intake, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| help | `intake-diagnostics` | Phụ lục B — tra mã chẩn đoán theo nhóm | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-hmi` | Chương 11 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `hmi-screens` | Chương 11 — HMI | làm theo | đã viết (P6.9.2) | — |
| help | `hmi-symbols` | Chương 11 — HMI | làm theo | đã viết (P6.9.2) | — |
| help | `operator-log` | Chương 10 — operator log (cùng tiêm lỗi/alarm theo plan P6.9) | làm theo | đã viết (P6.9.2) | phía trainee nhắc lại chương 20 |
| help | `hmi-trends` | Chương 9 — HMI | làm theo | đã viết (P6.9.2) | — |
| help | `hmi-faceplates` | Chương 11 — HMI | làm theo | đã viết (P6.9.2) | — |
| help | `hmi-diagnostics` | Phụ lục B — tra mã chẩn đoán theo nhóm | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-alarm` | Chương 10 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `alarm-list` | Chương 10 — alarm | làm theo | đã viết (P6.9.2) | — |
| help | `alarm-engine` | Chương 10 — alarm | làm theo | đã viết (P6.9.2) | — |
| help | `alarm-diagnostics` | Phụ lục B — tra mã chẩn đoán theo nhóm | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-training` | Chương 20 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.3) | — |
| help | `training-engine` | Chương 20 — đào tạo | làm theo | đã viết (P6.9.3) | — |
| help | `training-instructor` | Chương 20 — đào tạo | làm theo | đã viết (P6.9.3) | — |
| help | `training-diagnostics` | Phụ lục B — tra mã chẩn đoán theo nhóm | tra cứu | đã viết (P6.9.3) | — |
| help | `overview-libraries` | Chương 4 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `libraries` | Chương 4 — packs/Library Manager | làm theo | đã viết (P6.9.2) | — |
| help | `libraries-workflow` | Chương 4 — packs/Library Manager | làm theo | đã viết (P6.9.2) | — |
| help | `overview-process` | Chương 4 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.2) | — |
| help | `process` | Chương 4 — process model | làm theo | đã viết (P6.9.2) | — |
| help | `process-workflow` | Chương 4 — process model | làm theo | đã viết (P6.9.2) | — |
| help | `overview-twin` | Chương 19 — bản đồ tổng quan miền chức năng | tra cứu | đã viết (P6.9.3) | — |
| help | `twin` | Chương 19 — 3D twin read-only | làm theo | đã viết (P6.9.3) | — |
| help | `twin-workflow` | Chương 19 — 3D twin read-only | làm theo | đã viết (P6.9.3) | — |
| cli | `vcs version` | Phụ lục E — tra cứu phiên bản | tra cứu | đã viết (P6.9.3) | — |
| cli | `vcs validate` | Chương 1 — kiểm tra crusher trước khi mở web | làm theo | đã viết (P6.9.1) | — |
| cli | `vcs run` | Chương 8 — chạy/record/replay headless | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs run record` | Chương 8 — chạy/record/replay headless | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs run to-test` | Chương 8 — chạy/record/replay headless | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs run replay` | Chương 8 — chạy/record/replay headless | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs serve` | Chương 1 — chạy server + mở trình duyệt | làm theo | đã viết (P6.9.1) | — |
| cli | `vcs ir dump` | Phụ lục E — IR nội bộ, tra cứu | tra cứu | đã viết (P6.9.3) | — |
| cli | `vcs golden run` | Phụ lục E — golden YAML, tra cứu | tra cứu | đã viết (P6.9.3) | — |
| cli | `vcs import-io` | Chương 3 — import IO list bằng CLI | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs suggest` | Chương 4 — gợi ý equipment từ tags | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs plant validate` | Chương 4 — plant vòng kín | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs plant run` | Chương 4 — plant vòng kín | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs test` | Chương 13 — chạy suite test | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs test gen` | Chương 13 — sinh test | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs report build` | Chương 18 — sinh báo cáo | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs package build` | Chương 18 — gói FAT build/verify độc lập | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs package verify` | Chương 18 — gói FAT build/verify độc lập | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs req import` | Chương 5 — import requirements, truy vết | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs ce import` | Chương 12 — import C&E theo ce-profile | làm theo | đã viết (P6.9.1) | — |
| cli | `vcs ce status` | Chương 12 — đọc tóm tắt 20/9/70 | làm theo | đã viết (P6.9.1) | — |
| cli | `vcs ce suggest-bindings` | Chương 12 bước 11 — gợi ý bindings chế độ xem (không `--accept-confident`) + nút Gợi ý trong Bindings editor | bài phụ | đã viết (P6.9.1) | mặc định chỉ in, không ghi file; áp dụng/lưu để chương 13 |
| cli | `vcs ce generate` | Chương 13 — sinh test từ C&E + bindings | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs comms export` | Chương 6 — Modbus export/lock | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs comms lock` | Chương 6 — Modbus export/lock | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs s7 probe` | Chương 6 — probe S7 classic | giới hạn đã biết | đã viết (P6.9.2) | cần PLCSIM/PLC/rig thật, không chạy trong tuyến crusher nội bộ |
| cli | `vcs tia import` | Chương 6 — TIA/SimaticML import/report | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs tia report` | Chương 6 — TIA/SimaticML import/report | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs bridge` | Chương 6 — bridge PLCSIM Advanced | giới hạn đã biết | đã viết (P6.9.2) | cần PLCSIM/PLC/rig thật, không chạy trong tuyến crusher nội bộ |
| cli | `vcs conformance run` | Chương 6 — conformance SoftPlc/PLCSIM | giới hạn đã biết | đã viết (P6.9.2) | cần PLCSIM/PLC/rig thật, không chạy trong tuyến crusher nội bộ |
| cli | `vcs workspace export` | Chương 2 — gói dự án zip | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs workspace import` | Chương 2 — gói dự án zip | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data impact` | Chương 5 — impact/rename/consistency/design-review | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data rename` | Chương 5 — impact/rename/consistency/design-review | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data consistency` | Chương 5 — impact/rename/consistency/design-review | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data topology validate` | Chương 4 — topology CLI | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data topology suggest` | Chương 4 — topology CLI | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data design-review` | Chương 5 — impact/rename/consistency/design-review | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data sources list` | Chương 3 — sổ nguồn dữ liệu | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data sources add` | Chương 3 — sổ nguồn dữ liệu | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data sources import` | Chương 3 — sổ nguồn dữ liệu | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs data sources reimport` | Chương 3 — sổ nguồn dữ liệu | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs verify library` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify preview` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify copy` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify sequences list` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify sequences validate` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify sequences preview` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify generate` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify builder validate` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify gate` | Chương 14 — gate verdict/waiver | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify compare` | Chương 14 — compare runs | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify runs list` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify runs show` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs verify coverage` | Chương 13 — verify library/builder/runs/coverage | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs baseline create` | Chương 16 — baseline create/list/show/dirty | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs baseline list` | Chương 16 — baseline create/list/show/dirty | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs baseline show` | Chương 16 — baseline create/list/show/dirty | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs baseline compare` | Chương 14 — so sánh baseline | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs baseline dirty` | Chương 16 — baseline create/list/show/dirty | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat procedure validate` | Chương 16 — procedure validate/import | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat procedure import` | Chương 16 — procedure validate/import | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session list` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session show` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session export` | Chương 18 — xuất phiên/gói | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session gate` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session sign` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat session delta` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs fat punch` | Chương 17 — session/punch/sign/delta | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs loopcheck generate` | Chương 16 — loopcheck generate/validate | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs loopcheck validate` | Chương 16 — loopcheck generate/validate | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs equivalence validate` | Chương 14 — equivalence | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs equivalence run` | Chương 14 — equivalence | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs mutation list` | Chương 14 — mutation | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs mutation run` | Chương 14 — mutation | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs mutation show` | Chương 14 — mutation | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs intake doctor` | Chương 7 — rung doctor/inspect/diff, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs intake inspect` | Chương 7 — rung doctor/inspect/diff, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs intake diff` | Chương 7 — rung doctor/inspect/diff, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs intake diff-verify` | Chương 7 — rung doctor/inspect/diff, chỉ tư vấn | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs alarms validate` | Chương 10 — alarm validate/suggest | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs alarms suggest` | Chương 10 — alarm validate/suggest | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs training validate` | Chương 20 — training validate/score | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs training score` | Chương 20 — training validate/score | bài phụ | đã viết (P6.9.3) | — |
| cli | `vcs process validate` | Chương 4 — process validate/run/golden | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs process run` | Chương 4 — process validate/run/golden | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs process golden` | Chương 4 — process validate/run/golden | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs packs list` | Chương 4 — packs list/validate/install/create | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs packs validate` | Chương 4 — packs list/validate/install/create | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs packs install` | Chương 4 — packs list/validate/install/create | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs packs create` | Chương 4 — packs list/validate/install/create | bài phụ | đã viết (P6.9.2) | — |
| cli | `vcs token generate` | Chương 21 — cấp token vai trò bằng CLI, dán hash vào workspace.yaml | bài phụ | đã viết (P6.9.4) | hotfix OQ-696 sau ký G6.9; UI cấp/thu hồi/audit/hạn token còn chờ phase quản trị |
| shell | `menu-6-nhom` | Chương 1 — tour Tổng quan/Thiết kế & dữ liệu/Điều khiển & mô phỏng/Kiểm chứng & nghiệm thu/Huấn luyện/Hệ thống | làm theo | đã viết (P6.9.1) | libraries ở Thiết kế, twin ở Điều khiển |
| shell | `sim-bar` | Chương 1 — Chạy/Tạm dừng/Bước/Đặt lại/Tốc độ, trạng thái IDLE; dùng sâu ở chương 8 | làm theo | đã viết (P6.9.1) | — |
| shell | `dock-problems` | Chương 1 — Problems 0 error/30 warning, lọc, Tới nguồn | làm theo | đã viết (P6.9.1) | — |
| shell | `dock-event-log` | Chương 1 — Event log chỉ sự kiện thật, gộp trùng ×N | làm theo | đã viết (P6.9.1) | không còn nhịp tim comms.status sau sửa 38dab53 |
| shell | `dock-jobs` | Chương 1 — tab Jobs, badge; vận hành sâu chương 21 | làm theo | đã viết (P6.9.1) | — |
| shell | `status-bar` | Chương 1 — Controller/Comms/Problems/Baseline/Phiên bản/vai trò | làm theo | đã viết (P6.9.1) | — |
| shell | `command-palette-ctrl-k` | Chương 1 bước 10 — Ctrl+K mở chỉ thấy ~30 mục đầu không tên nhóm; phải gõ lọc, dòng Đi tới … mới hiện nhóm + route ở chi tiết phải | làm theo | đã viết (P6.9.1) | ví dụ đã kiểm thật: gõ Thư viện/HMI workspace/Sinh test/Quy trình FAT |
| shell | `phim-tat` | Chương 1 — Ctrl+K, phím ? mở Help, Esc đóng panel | làm theo | đã viết (P6.9.1) | hotfix OQ-691: phím ? mở Help ô tìm rỗng, Esc trả tiêu điểm về phần tử trước/nút Trợ giúp; bảng đầy đủ Phụ lục C |
| shell | `help-theo-ngu-canh` | Chương 1 — nút Trợ giúp đúng chủ đề màn hiện tại | làm theo | đã viết (P6.9.1) | deep-link tutorial toàn bộ ở P6.9.4 |
| shell | `theme-sang-toi-hmi-calm` | Chương 1 — Sáng/Tối/HMI-calm (ISA-101) | làm theo | đã viết (P6.9.1) | screenshot tutorial dùng Sáng |
| shell | `ngon-ngu-vi-en` | Chương 1 — Tiếng Việt/English trên thanh trên | làm theo | đã viết (P6.9.1) | tutorial tiếng Việt trước, en sau G6.9 |
| shell | `inspector-chi-tiet` | Chương 1 — panel Chi tiết bên phải, Problems/Jobs của dự án, khối Vendor đã đăng ký, nút toggle panel chi tiết/dock | làm theo | đã viết (P6.9.1) | — |
| shell | `chuong-thong-bao` | Chương 1 — chuông Thông báo trên thanh trên, badge = job đang chạy + error (crusher sạch không badge), bấm mở dock | làm theo | đã viết (P6.9.1) | — |
| shell | `palette-search-providers` | Chương 1 bước 10 — gõ trong Ctrl+K tìm nội dung dự án: tag (vd ESTOP_OK), dự án, nguồn dữ liệu, equipment, finding design-review | làm theo | đã viết (P6.9.1) | dùng sâu theo chương của từng loại nội dung (tag/IO chương 3, finding chương 5) |
| shell | `pwa-manifest-offline` | Chương 21 — PWA manifest/cài app, service worker precache asset, navigation rớt mạng → trang offline | tra cứu | đã viết (P6.9.3) | manifest + sw thật có trong code; /api không qua cache, dữ liệu vẫn cần server local — offline không chạy được mô phỏng |
| shell | `kiosk-tablet` | Chương 11 — kiosk/toàn màn hình, drawer tablet | làm theo | đã viết (P6.9.2) | drawer thiếu Escape/focus-trap: OQ-689 |
| shell | `vai-tro-token` | Chương 21 — engineer/instructor/trainee/witness, token, localhost | làm theo | đã viết (P6.9.3) | chương 0 giới thiệu vai, chương 1 vai engineer (localhost) |
| shell | `menu-disabled-a11y` | Chương 1 — nhãn menu disabled mờ, lý do ở title | giới hạn đã biết | đã viết (P6.9.1) | OQ-689 đã đóng P6.7.2: tương phản hiệu dụng nhãn menu disabled đo 7,81:1 (trước 2,91–2,92:1) |
| shell | `drawer-tablet-a11y` | Chương 11 — drawer tablet đóng bằng scrim/nút đóng/chọn mục | giới hạn đã biết | đã viết (P6.9.2) | OQ-689 đã đóng P6.7.2: drawer tablet focus-trap/Escape/trả focus PASS |
| shell | `electron-installer` | Chương 1 — — | waiver | waiver | OQ-690 phần còn lại: spike đóng gói Electron .exe/installer/ký số CHƯA LÀM, vẫn hoãn theo waiver — M6 ký 2026-12-26 01:23 +07 với waiver này, G6.7 đóng theo waiver; kit training zip là đường khác đã chốt 2026-12-25 (chương 1 nhánh kit, spec/manifest P6.9.2, đóng bộ đầy đủ P6.9.4) — waiver này chỉ cho Electron installer, không phủ kit training |
| shell | `gp1-gp10-e2e` | Chương 21 — — | waiver | waiver | OQ-690 phần GP đã làm P6.7.2: e2e hành trình GP1–GP10 đạt 9/10 PASS, GP7 FAIL một phần OQ-698; tutorial không dạy chạy bộ e2e GP nên hàng giữ waiver bao phủ; G6.7 đóng theo waiver Electron khi ký M6 2026-12-26 |
| shell | `kiem-toan-perf-a11y-i18n` | Chương 21 — — | waiver | waiver | OQ-690 phần kiểm toán đã làm P6.7.2: perf median gate 193/181 ms, axe 17/17 màn 0 serious/critical, i18n 2861 khóa (OQ-689 đóng; OQ-699/700/701 mở); tutorial không dạy chạy kiểm toán nên hàng giữ waiver bao phủ |
| shell | `du-lieu-that-io-ce` | Chương 3 — IO list/C&E thật của dự án người học | giới hạn đã biết | đã viết (P6.9.2) | X-002/X-004 chưa có dữ liệu thật; tutorial dùng crusher tổng hợp |
| shell | `scada-that` | Chương 6 — SCADA OPC UA/S7 thật | giới hạn đã biết | đã viết (P6.9.2) | X-005 chưa có node/tag thật; fixture tổng hợp, ghi từ SCADA hiệu lực bước kế |
| shell | `archive-rung-that` | Chương 7 — archive .zap21 thật của dự án | giới hạn đã biết | đã viết (P6.9.2) | X-009…X-012 chờ dữ liệu/mẫu thật; rung chỉ tư vấn, không đọc comment network |
| shell | `mo-hinh-3d-that` | Chương 19 — model GLB hiện trường | giới hạn đã biết | đã viết (P6.9.3) | X-011 chưa có model thật; pack core-twin synthetic |
| shell | `diagnostic-catalog` | Phụ lục B — tra mã diagnostic theo nhóm, màn mở, sửa ở đâu | tra cứu | đã viết (P6.9.3) | sinh từ catalog, không một bước cho từng mã |
| shell | `legacy-views` | Phụ lục C — bảng tra cứu redirect Giao diện cũ; màn legacy trong khung mới Chương 1, từng view ở chương của màn đó (IO Chương 3, C&E Chương 12) | tra cứu | đã viết (P6.9.3) | LegacyApp đóng băng; IO chương 3 P6.9.2, C&E chương 12 P6.9.1, bảng redirect Phụ lục C P6.9.3 |
