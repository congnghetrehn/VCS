# Onboarding audit M7/M8 — 2027-01-01

## Mục lục

- [1. Phạm vi và phương pháp](#1-phạm-vi-và-phương-pháp)
- [2. Tồn kho tài liệu](#2-tồn-kho-tài-liệu)
- [3. Script audit](#3-script-audit)
- [4. Tham chiếu hỏng](#4-tham-chiếu-hỏng)
- [5. Mâu thuẫn và lỗi thời](#5-mâu-thuẫn-và-lỗi-thời)
- [6. Gate baseline develop](#6-gate-baseline-develop)
- [7. Hash baseline](#7-hash-baseline)
- [8. Môi trường](#8-môi-trường)

## 1. Phạm vi và phương pháp

Nhánh `chore/onboarding-m7-m8` tip `12ded0db79c913964be2d6976ce90ccd7a950e52`; `develop` `5caa35d3e960fb049b4ff68473f7cb36fd160b5a`. Đọc theo thứ tự: `AGENTS.md`, `docs/AUTONOMY.md`, `docs/agent/SOUL.md`, `docs/STATE.md`, `docs/OWNER-INBOX.md`, `docs/ROADMAP.md`, `docs/PROMPTS.md`; spec M7 v1.5 §0–§5 + §15; spec M8 v1.3 §0–§4 + §15; `docs/gates/GATES-G7.0-G7.2_G8.0a-G8.2.md` §0–§1; `docs/plans/P7.0.md` rev3; `docs/plans/P8.0.md`. Ưu tiên: spec hiện hành thắng plan, plan thắng checklist; code + test là bằng chứng, spec/plan là ý định.

## 2. Tồn kho tài liệu

Kiểm bằng `git ls-files` ở tip trên (2.379 file tracked), trùng basename toàn repo: không có.

| Hạng mục | Kỳ vọng | Thực tế |
|---|---|---|
| Spec M7 | docs/specs/M7-3d-library-templates-spec.md v1.5 | Đúng đường dẫn, header v1.5 (2026-12-31) |
| Spec M8 | docs/specs/M8-rehearsal-spec.md v1.3 | Lệch: file thật `docs/specs/M8-rehearsal-spec.md.md`, header v1.3 (2026-12-31) |
| Plans | P7.0–P7.9 + P8.0–P8.8 = 19 | Đủ 19, không thiếu/thừa; P7.0 rev3, P8.0 rev1 |
| Checklist | docs/acceptance/P*-checklist-nghiem-thu.xlsx = 19 | Đủ 19, không thiếu/thừa |
| Gates | docs/gates/GATES-*.md = 6 | Đủ 6: G-C0_G-C1, G7.0-G7.2_G8.0a-G8.2, G7.3_G8.3, G7.4, G7, G8 |
| Content | docs/content/Content-reference-project-selection.xlsx | Lệch: file thật `docs/contents/Content-reference-project-selection.xlsx`; `docs/content/` không tồn tại |

Hai lệch đường dẫn ghi docs/open-questions.md/OQ-715 + REQ-ONBOARDING-07 (docs/OWNER-INBOX.md/§8); phiên onboarding không tự đổi tên spec.

## 3. Script audit

ĐÃ CHẠY: `python3 scripts/audit_project.py .` — exit 1, `FileNotFoundError: .../references/catalog.json`. Script (320 dòng) cần `references/catalog.json` của kit gốc, repo không có `references/` hay `.kit-audit.json`; `scripts/scaffold_kit.py` cùng tình trạng. Không file báo cáo nào được script ghi; báo cáo này viết tay từ kiểm kê lệnh. Ghi docs/open-questions.md/OQ-716 + REQ-ONBOARDING-08.

## 4. Tham chiếu hỏng

Quét 30 file (HANDOFF + 2 spec + 19 plan + 6 gates + ROADMAP + PROMPTS ở HEAD): 67 link markdown (66 anchor nội bộ, 1 dương tính giả là code), 1 anchor hỏng thật (mục lục Phụ lục B của spec M7, heading đã thêm hậu tố ĐÃ ÁP). Đường dẫn `docs/...`: 155 lượt OK, 109 lượt dạng trích dẫn file/mục hợp lệ, 16 placeholder, 28 lượt hỏng/20 đường dẫn phân biệt:

- Hỏng thật: `docs/specs/M8-rehearsal-spec.md` 5 lượt + 1 nhắc tên trần (HANDOFF, spec M7, P7.0, P7.1, P7.2) và `docs/content/` 2 lượt (HANDOFF) — hệ quả hai lệch đường dẫn mục 2.
- Viết tắt/mơ hồ, không phải đường dẫn literal: 4 lượt (`docs/package`, `docs/Help/tutorial`…).
- Tương lai có chủ ý (phase chưa build, 17 lượt): `docs/reports/*-result.md`, `docs/coverage/M7-matrix.md`, `docs/coverage/M8-matrix.md`, `docs/runbooks/wincc-station.md`, `docs/spikes/P8.5a-openness-verify.md`, plan Content viết khi tới lượt, ví dụ `docs/vendor/...`. Thư mục `docs/reports|coverage|runbooks|vendor` chưa tồn tại trước phiên này là đúng kỳ vọng sinh khi tới phase.

## 5. Mâu thuẫn và lỗi thời

- ROADMAP/PROMPTS/AGENTS ở HEAD chưa có M7/M8 (ROADMAP ghi M7/M8 để trống, chưa có spec) — đã đồng bộ trong phiên này.
- Spec M7/§15.1 nói cổng còn lại chưa viết, nhưng đã có 6 file gates gồm G7.3/G7.4/G-C/G7/G8.
- Phiên bản chéo lỗi thời: spec M7 gọi M8 v1.2; spec M8 gọi M7 v0.4; gates rev2 gọi M8 v1.2; header plan P7.0/P8.0 trỏ spec cũ — theo quy tắc là lịch sử, spec hiện hành thắng (docs/HANDOFF-VCS-M7-M8.md/§2.6/K-6 đã ghi nhận).
- Plan P7.0/P8.0 ghi sẵn sàng triển khai trong khi spec ghi chưa duyệt triển khai phase nào (M7 trừ P7.0) — sẵn sàng không phải đã duyệt; onboarding không bắt đầu phase.
- Mục 15.2 của spec M8 đứng trước 15.1.
- Delta G7 `M7-spec-v1.5-delta-G7-rules.md` (docs/HANDOFF-VCS-M7-M8.md/§2.1) không có trong repo — docs/open-questions.md/OQ-716.
- Khớp: P7.0 bước 1 không cổng riêng, P8.0 sau P7.0 song song P7.1 cổng G8.0a — khớp spec M7/§15.1 và spec M8/§15. Ruột checklist xlsx chưa mở kiểm trong audit này.

## 6. Gate baseline develop

Bản sao sạch export từ `develop` `5caa35d3`, install frozen, pnpm qua `npx -y pnpm@10.15.0`, mỗi lệnh log riêng + exit status thật.

| Lệnh | Exit | Thời gian | Kết quả |
|---|---|---|---|
| `npx -y pnpm@10.15.0 install --frozen-lockfile` | 0 | 49s | cài frozen xong |
| `npx -y pnpm@10.15.0 build` | 0 | 28s | build xong |
| `npx -y pnpm@10.15.0 lint` | 0 | 326s | 0 error, 103 warning có sẵn (2+5+37+2+57 theo chunk) |
| `npx -y pnpm@10.15.0 typecheck` | 0 | 67s | xanh |
| `npx -y pnpm@10.15.0 depcheck` | 0 | 25s | 814 modules, 3017 dependencies, 0 vi phạm |
| `npx -y pnpm@10.15.0 test` (unit) | 1 | 1615s | 7584 passed, 1 failed, 2 skipped (7587); file đỏ duy nhất `apps/server/src/baselines-api.test.ts` timeout 30000ms dưới tải VM. Rerun riêng file đó: 1 passed/1, exit 0 — flake tải, không sửa kỳ vọng |
| `npx -y pnpm@10.15.0 test:integration` | 0 | 70s | 55 passed, 2 skipped (57) |
| `npx -y pnpm@10.15.0 test:e2e` | 1 | 2803s | 117 passed, 3 failed, 1 skipped; 3 đỏ đều `apps/web/e2e/e7.spec.ts` E7.2/E7.3/E7.4 service worker/offline timeout dưới tải. Rerun riêng e7: 5 passed, 1 skipped, exit 0 — flake tải, không sửa kỳ vọng |

Kết luận baseline: develop `5caa35d3` xanh về nội dung; hai exit 1 đều là timeout dưới tải VM và rerun riêng xanh. Không ngưỡng/kỳ vọng nào bị sửa.

## 7. Hash baseline

| Project | Lệnh | Exit | Hash đo được | Khớp baseline |
|---|---|---|---|---|
| hello-tags | `npx -y pnpm@10.15.0 vcs run examples/hello-tags --until 5s --hash` | 0 | `21096ab25e36d6e3a31850ceccea482a3f58fffedcd67da625eb2cff7e8b1d53` | khớp docs/acceptance/m6-baseline-hashes.md |
| motor-interlock | `npx -y pnpm@10.15.0 vcs run examples/motor-interlock --until 5s --hash` | 0 | `1159733578d5d9e0ce12397b7a8a6354fea36a9999a77ef4b86f08124b825537` | khớp |
| crusher-sequence | `npx -y pnpm@10.15.0 vcs run examples/crusher-sequence --until 5s --hash` | 0 | `99d5b5d53241eb4162450366f4b58ffcb706708e8d97c6b980b9bb1b0414e375` | khớp |

## 8. Môi trường

| Hạng mục | Giá trị đo được |
|---|---|
| OS | Ubuntu 24.04.5 LTS, kernel 7.0.0-58-generic x86_64 (VM) |
| Node | v24.22.1 |
| pnpm | 10.15.0 qua npx (pnpm trần không có trên PATH VM) |
| Blender | Có 4.5.14 LTS headless trên VM (`~/.cache/blender-4.5`, `--version` exit 0); không trên PATH |
| GPU | VM không GPU (không nvidia-smi/lspci//dev/nvidia*); GPU laptop anh Tiến: NOT RUN, chờ REQ-ONBOARDING-03 |
| Rig TIA/PLCSIM | VM không có TIA/PLCSIM/Siemens; rig thật chờ REQ-ONBOARDING-01 |
