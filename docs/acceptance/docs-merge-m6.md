# Hợp nhất docs M6 từ `_incoming` — bằng chứng pha A (2026-12-19)

## Mục lục

- [Bảng 30 file incoming](#bảng-30-file-incoming)
- [File mới tạo ngoài incoming](#file-mới-tạo-ngoài-incoming)
- [Ánh xạ ID quyết định (kit → sống)](#ánh-xạ-id-quyết-định-kit--sống)
- [Việc còn chờ chủ sản phẩm sau pha này](#việc-còn-chờ-chủ-sản-phẩm-sau-pha-này)

> Nguồn: `_incoming/` 30 file chỉ có trên `main` commit upload `36dbb05` (2026-12-19), không có trên `develop` `de30391`. Nhánh hợp nhất `chore/docs-m6-merge`: commit provenance đưa nguyên `_incoming` vào để đối chiếu, hợp nhất theo bảng dưới, rồi xóa `_incoming/` bằng commit riêng. **`main` vẫn còn `_incoming/` ở `36dbb05`** — pha này không chạm `main`; dọn `main` chờ chủ sản phẩm quyết riêng.
> Sai khác tiền đề: prompt kit giả định M0–M5 chưa ký — thực tế **M0–M5 đã ký 6/6** (M5 ký 2026-12-16, gap ghi rõ ở docs/acceptance/M5.md và docs/STATE.md/§8). Không ký lại milestone nào; M6 khởi động theo phê duyệt 2026-12-19 (docs/OWNER-INBOX.md/D-020).
> Nguyên tắc hợp nhất: file sống không ghi đè; file tĩnh hợp nhất theo mục giữ chỉnh sửa sống (Mục lục, trích dẫn đầy đủ dạng `<file>/<mục>`, quyết định đã ghi); incoming không có thay đổi M6 có chủ đích thì giữ bản sống.

## Bảng 30 file incoming

| # | File `_incoming` | Hành động | Ghi chú |
|---|---|---|---|
| 1 | `AGENTS.md` | Hợp nhất | Incoming là bản bootstrap cũ hơn bản sống (thiếu cấm symlink tay, cấm import sâu). Giữ bản sống + thêm vào §4 ba bất biến M6 đã duyệt (FAT chỉ-thêm; định nghĩa ở git, kết quả ở DB/artifact `.vcs/`; sim time cho alarm/scoring/process) + lint F12 áp khi tạo package mới |
| 2 | `docs/AMENDMENTS.md` | Hợp nhất | Thêm mục **F** (F1–F12, F-D1/F-D2 từ spec M6 §2) + cập nhật **D7** roadmap mới; giữ nguyên A16–A23, C10, C11, D9 và trích dẫn sống |
| 3 | `docs/AUTONOMY.md` | Hợp nhất | Thêm Tầng C **mục 10** (schema DB/migration, bất biến FAT, quyền vai trò, định dạng gói FAT/pack); giữ Mục lục sống |
| 4 | `docs/BOOTSTRAP-PROMPT.md` | Bỏ qua — giữ bản sống | Incoming = bootstrap gốc; bản sống đã có Mục lục + sửa trích dẫn; không có thay đổi M6 |
| 5 | `docs/KIT.md` | Bỏ qua — giữ bản sống | Như trên; không có thay đổi M6 |
| 6 | `docs/OWNER-INBOX.md` | Hợp nhất theo mục | Không ghi đè. Mục "§8 Dự kiến cho M6" incoming chuyển thành mục thật ID sống: D-016…D-021, X-009…X-012, T-005/T-006, R-020…R-024; cập nhật §0, hàng K M6, §7 Lịch sử (4 phê duyệt + bảng ánh xạ ID) |
| 7 | `docs/PACKAGE-RULES.md` | Bỏ qua — giữ bản sống | Incoming = bootstrap; package M6 chưa tạo nên chưa thêm quy tắc package (thêm khi tạo từng package, kèm F12) |
| 8 | `docs/PRD.md` | Hợp nhất tối thiểu | Chỉ thêm ghi chú ở §13: đánh số cũ (M6 cooler lite, M7+ Rockwell/ABB) thay bởi docs/ROADMAP.md; không xóa nội dung cũ, không thay bằng bản incoming (bản sống đã sửa F1–F8, ≥80 golden, 4–6 ngày công theo S-001…S-003) |
| 9 | `docs/PROMPTS.md` | Hợp nhất | Thêm hàng M6 ở §4, hàng 56–64 (P6.0…P6.7 + G6) ở §5, khối "M6 — Webapp hoàn thiện" ở §6, tiêu đề §7 thành G0…G7; giữ trích dẫn đầy đủ sống |
| 10 | `docs/REVIEW-CHECKLISTS.md` | Hợp nhất | Thêm mục M6 (golden path GP1–GP10, bất biến FAT, gói FAT, vai trò, tất định, red flags) sau mục M5 |
| 11 | `docs/SPIKES.md` | Hợp nhất | Thêm S7 (3D→GLB), S8 (PDF Playwright), S9 (biểu mẫu FAT→mapping) + hàng bảng tóm tắt theo định dạng ID sống |
| 12 | `docs/STATE.md` | Không ghi đè — sửa tối thiểu | Incoming là STATE bootstrap trống. Chỉ sửa §1 stale (ghi M1/P2.2 từ 2026-11-26) thành vị trí thật M5 đã ký/M6 khởi động, ghi rõ lý do; không viết lại lịch sử |
| 13 | `docs/adr/0000-template.md` | Bỏ qua — giữ bản sống | Bản sống = incoming + Mục lục |
| 14 | `docs/agent/SOUL.md` | Bỏ qua — giữ bản sống | Bản sống = incoming + Mục lục |
| 15 | `docs/open-questions.md` | Bỏ qua — giữ bản sống | Incoming là bản bootstrap trống; bản sống là sổ OQ thật (không ghi đè) |
| 16 | `docs/skills/README.md` | Bỏ qua | Giống hệt bản sống |
| 17 | `docs/skills/SKILL-plc-simulation.md` | Bỏ qua — giữ bản sống | Incoming = bootstrap; bản sống đã tiến hóa (trích dẫn/ngữ nghĩa đã đo). Skill M6 mới viết khi bắt đầu từng phần (spec M6 §22) |
| 18 | `docs/skills/SKILL-siemens-integration.md` | Bỏ qua — giữ bản sống | Bản sống = incoming + Mục lục |
| 19 | `docs/skills/SKILL-testing-and-verification.md` | Bỏ qua — giữ bản sống | Incoming = bootstrap; bản sống đã tiến hóa |
| 20 | `docs/skills/SKILL-tools-and-protocols.md` | Bỏ qua — giữ bản sống | Bản sống = incoming + Mục lục |
| 21 | `docs/skills/SKILL-ui-pwa-hmi.md` | Bỏ qua — giữ bản sống | Bản sống = incoming + Mục lục |
| 22 | `docs/specs/M0-skeleton-spec.md` | Bỏ qua — giữ bản sống | Incoming không có thay đổi M6; bản sống đã sửa (Mục lục, trích dẫn, quyết định đã ghi) |
| 23 | `docs/specs/M1-soft-plc-spec.md` | Bỏ qua — giữ bản sống | Như trên (gồm sửa §16.5 mã lỗi theo D-006 sống) |
| 24 | `docs/specs/M2-plant-and-io-import-spec.md` | Bỏ qua — giữ bản sống | Như trên |
| 25 | `docs/specs/M3-test-automation-spec.md` | Bỏ qua — giữ bản sống | Như trên |
| 26 | `docs/specs/M4-comms-and-hmi-spec.md` | Bỏ qua — giữ bản sống | Như trên |
| 27 | `docs/specs/M5-plcsim-s7-simaticml-spec.md` | Bỏ qua — giữ bản sống | Như trên (gồm gác `--compile`/`--include sources` theo D-015 sống) |
| 28 | `docs/specs/M6-webapp-spec.md` | **File mới — copy nguyên** | Copy nguyên văn từ incoming + thêm Mục lục theo quy ước docs; nội dung spec không sửa |
| 29 | `scripts/check-cheats.allow.json` | Bỏ qua — giữ bản sống | Bản sống đã tiến hóa (allow-list thật có lý do OQ); incoming là bản bootstrap rỗng |
| 30 | `scripts/check-cheats.mjs` | Bỏ qua — giữ bản sống | Bản sống đã tiến hóa (198 dòng, thêm rule `deep-cross-package-import`); incoming 155 dòng bootstrap, không có rule M6 mới |

Tổng: 1 file mới, 9 file hợp nhất/sửa, 20 file bỏ qua giữ bản sống, 0 file cần hỏi thêm ở pha này (quyết định chưa duyệt đã ghi thành D-016…D-019, D-021 với mặc định tầng B).

## File mới tạo ngoài incoming

| File | Nội dung |
|---|---|
| `docs/ROADMAP.md` | Bảng M0…M10+ (trạng thái/nội dung/spec/phụ thuộc/ghi chú) |
| `docs/adr/0014-roadmap-m6-m10.md` | ADR roadmap + FAT-first + ánh xạ ID + `main` còn `_incoming` |
| `docs/adr/0015-m6-server-architecture.md` | ADR kiến trúc server M6 (tách riêng khỏi ADR roadmap vì là quyết định kiến trúc lõi) |
| `docs/acceptance/docs-merge-m6.md` | File này |

## Ánh xạ ID quyết định (kit → sống)

| ID kit `_incoming` | ID sống | Nội dung | Trạng thái |
|---|---|---|---|
| D-006 | docs/OWNER-INBOX.md/D-016 | Token vai trò + LAN witness/trainee | Mở, mặc định tầng B (R-020); HTTPS đã quyết ở docs/OWNER-INBOX.md/D-007 |
| D-007 | docs/OWNER-INBOX.md/D-017 | Môi trường PDF Chromium/Playwright | Mở, mặc định tầng B (R-021) |
| D-008 | docs/OWNER-INBOX.md/D-018 | Punch/deviation/waiver | Mở, mặc định tầng B (R-022) |
| D-009 | docs/OWNER-INBOX.md/D-019 | Logo/bảng màu/chuẩn HMI | Mở, mặc định tầng B (R-023) |
| D-010 | docs/OWNER-INBOX.md/D-020 | Kiến trúc server M6 (+ FAT-first, roadmap, ngoại lệ M6.0) | **Đã duyệt 2026-12-19** |
| D-011 | docs/OWNER-INBOX.md/D-021 | Chấm điểm huấn luyện + `modelApproved` | Mở, mặc định tầng B (R-024) |
| X-009…X-012 | giữ nguyên | FAT mẫu, historian CSV, mô hình 3D, mẫu tag SCADA | Mở, dữ liệu song song |
| T-005/T-006 | giữ nguyên | Spike S7 (3D), S8 (PDF) | Mở, hướng dẫn từng bước đã ghi |

## Việc còn chờ chủ sản phẩm sau pha này

- Quyết dọn `_incoming/` khỏi `main` (`36dbb05`) — không tự chạm `main`.
- D-016…D-019, D-021: duyệt/veto mặc định tầng B khi tới prompt liên quan (R-020…R-024).
- X-009…X-012 + T-005/T-006 theo hạn từng mục; chuẩn bị sớm S7/S9.
- Việc cũ không đổi: X-004, X-005, K4 bench + K5 tablet/mkcert (hoãn theo anh Tiến).
