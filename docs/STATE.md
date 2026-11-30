# STATE — Trạng thái dự án và bàn giao giữa các phiên

## Mục lục

- [0. Năng lực công cụ (AI điền ở phiên đầu tiên)](#0-năng-lực-công-cụ-ai-điền-ở-phiên-đầu-tiên)
- [1. Vị trí hiện tại](#1-vị-trí-hiện-tại)
- [2. Tiến độ prompt](#2-tiến-độ-prompt)
- [3. Việc đang dở (cho phiên sau)](#3-việc-đang-dở-cho-phiên-sau)
- [4. Quyết định và giả định gần đây](#4-quyết-định-và-giả-định-gần-đây)
- [5. Đang chờ chủ sản phẩm](#5-đang-chờ-chủ-sản-phẩm)
- [6. Dữ liệu/môi trường cần có (🔑) và tình trạng](#6-dữ-liệumôi-trường-cần-có-và-tình-trạng)
- [7. Rủi ro đang theo dõi](#7-rủi-ro-đang-theo-dõi)
- [8. Ký duyệt milestone](#8-ký-duyệt-milestone)
- [9. Ghi chú (10 dòng — đọc & nội hóa, 2026-11-24)](#9-ghi-chú-10-dòng-đọc-nội-hóa-2026-11-24)
- [10. Kế hoạch P0.3 — @vcs/kernel dữ liệu + @vcs/test-utils (plan-first, 2026-11-24)](#10-kế-hoạch-p03-vcskernel-dữ-liệu-vcstest-utils-plan-first-2026-11-24)
- [11. Kế hoạch P0.4 — Orchestrator + builder + demo controller + CLI (plan-first, 2026-11-24)](#11-kế-hoạch-p04-orchestrator-builder-demo-controller-cli-plan-first-2026-11-24)
- [12. Kế hoạch P0.5 — Server: REST/WS/SimulationService + `vcs serve` (plan-first, 2026-11-24)](#12-kế-hoạch-p05-server-restwssimulationservice-vcs-serve-plan-first-2026-11-24)
- [13. Kế hoạch P0.6 — Web + Playwright e2e (plan-first, 2026-11-24)](#13-kế-hoạch-p06-web-playwright-e2e-plan-first-2026-11-24)
- [14. Kế hoạch P0.7 — Tài liệu, ADR, hardening, kiểm Windows (plan-first, 2026-11-24)](#14-kế-hoạch-p07-tài-liệu-adr-hardening-kiểm-windows-plan-first-2026-11-24)
- [Kết quả triển khai P0.7 (2026-11-24, xong local — CHƯA mở PR)](#kết-quả-triển-khai-p07-2026-11-24-xong-local-chưa-mở-pr)
- [15. Kế hoạch P0.8 — Vá trước giao diện M4/M5: applyInbox, validateTagValue, files.comms/hmi, protocol additive, asyncStep/requiresAsync, sym: (plan-first, 2026-11-24)](#15-kế-hoạch-p08-vá-trước-giao-diện-m4m5-applyinbox-validatetagvalue-filescommshmi-protocol-additive-asyncsteprequiresasync-sym-plan-first-2026-11-24)
- [16. Kế hoạch P1.1 — runtime-iec: types/memory/layout + vendor-siemens: address (plan-first, 2026-11-25)](#16-kế-hoạch-p11-runtime-iec-typesmemorylayout-vendor-siemens-address-plan-first-2026-11-25)
- [17. Kế hoạch P1.2 — Lexer + parser SCL (Chevrotain) (plan-first, 2026-11-25)](#17-kế-hoạch-p12-lexer-parser-scl-chevrotain-plan-first-2026-11-25)
- [Kết quả triển khai P1.2 (2026-11-25, xong local — CHƯA mở PR)](#kết-quả-triển-khai-p12-2026-11-25-xong-local-chưa-mở-pr)
- [18. Kế hoạch P1.3 — Typecheck + lower AST→IR + `vcs ir dump` (plan-first, 2026-11-25)](#18-kế-hoạch-p13-typecheck-lower-astir-vcs-ir-dump-plan-first-2026-11-25)
- [Kết quả triển khai P1.3 (2026-11-25, xong local — CHƯA mở PR)](#kết-quả-triển-khai-p13-2026-11-25-xong-local-chưa-mở-pr)
  - [Lệch so với plan](#lệch-so-với-plan)
  - [Sửa bug phát hiện khi viết test (nguyên nhân gốc, không sửa kỳ vọng)](#sửa-bug-phát-hiện-khi-viết-test-nguyên-nhân-gốc-không-sửa-kỳ-vọng)
  - [Chưa làm / rủi ro còn lại](#chưa-làm-rủi-ro-còn-lại)
- [19. Kế hoạch P1.4 — Interpreter + scheduler + SoftPlc (plan-first, 2026-11-25)](#19-kế-hoạch-p14-interpreter-scheduler-softplc-plan-first-2026-11-25)
- [20. Kế hoạch P1.5 — System blocks: R_TRIG/F_TRIG, SR/RS, TON/TOF/TP/TONR, CTU/CTD/CTUD (plan-first, 2026-11-25)](#20-kế-hoạch-p15-system-blocks-r_trigf_trig-srrs-tontoftptonr-ctuctdctud-plan-first-2026-11-25)
- [21. P1.6 — LAD: schema + validate + lower → IR (plan, 2026-11-25)](#21-p16-lad-schema-validate-lower-ir-plan-2026-11-25)
- [22. P1.7 — Golden runner + demo motor-interlock + UI Watch + bench (plan, 2026-11-25)](#22-p17-golden-runner-demo-motor-interlock-ui-watch-bench-plan-2026-11-25)
- [23. P0.9 — PWA shell + ADR HTTPS cho LAN (plan, 2026-11-25)](#23-p09-pwa-shell-adr-https-cho-lan-plan-2026-11-25)
- [24. P2.1 — Nền plant: schemas, rng, adapter, source, FaultManager, PlantEngine, EventLog (plan, 2026-11-26)](#24-p21-nền-plant-schemas-rng-adapter-source-faultmanager-plantengine-eventlog-plan-2026-11-26)
- [25. P2.2 — model `motor_dol` (plan)](#25-p22-model-motor_dol-plan)
  - [Đọc](#đọc)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng)
  - [Phạm vi](#phạm-vi)
  - [Thiết kế](#thiết-kế)
  - [Bảng tính tay (quy ước chung — OQ-254)](#bảng-tính-tay-quy-ước-chung-oq-254)
  - [Test target](#test-target)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại)
  - [Rủi ro top-3](#rủi-ro-top-3)
  - [Kết quả triển khai](#kết-quả-triển-khai)
- [26. P2.3 — các model còn lại (plan)](#26-p23-các-model-còn-lại-plan)
  - [Đọc](#đọc-1)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-1)
  - [Phạm vi](#phạm-vi-1)
  - [Thiết kế](#thiết-kế-1)
  - [Bảng tính tay A–K (script tham chiếu độc lập `/tmp/p23-ref.mjs` — chỉ cài luật spec, không import code repo; giá trị dưới đây là output của script, implementer dùng làm kỳ vọng golden)](#bảng-tính-tay-ak-script-tham-chiếu-độc-lập-tmpp23-refmjs-chỉ-cài-luật-spec-không-import-code-repo-giá-trị-dưới-đây-là-output-của-script-implementer-dùng-làm-kỳ-vọng-golden)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-1)
  - [Test target + gate](#test-target-gate)
  - [Rủi ro top-3](#rủi-ro-top-3-1)
  - [Kết quả triển khai](#kết-quả-triển-khai-1)
  - [Lệch so với plan](#lệch-so-với-plan-1)
  - [File (mới/sửa)](#file-mớisửa)
- [27. P2.4 — vòng kín + CLI `plant run` + làm lại vòng nóng (plan)](#27-p24-vòng-kín-cli-plant-run-làm-lại-vòng-nóng-plan)
  - [Đọc](#đọc-2)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-2)
  - [Phạm vi](#phạm-vi-2)
  - [Thiết kế](#thiết-kế-2)
  - [Bảng tính tay A–D (kịch bản vòng kín — kỳ vọng cho demo + golden CLI)](#bảng-tính-tay-ad-kịch-bản-vòng-kín-kỳ-vọng-cho-demo-golden-cli)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-2)
  - [Test target + gate](#test-target-gate-1)
  - [Rủi ro top-3](#rủi-ro-top-3-2)
  - [Kết quả triển khai](#kết-quả-triển-khai-2)
  - [Lệch so với plan](#lệch-so-với-plan-2)
  - [File (mới/sửa)](#file-mớisửa-1)
- [28. P2.4 (tiếp) — D-008: làm A+B, hạ ngưỡng theo số đạt được (plan, 2026-11-26)](#28-p24-tiếp-d-008-làm-ab-hạ-ngưỡng-theo-số-đạt-được-plan-2026-11-26)
  - [Đọc](#đọc-3)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-3)
  - [Bảng tính tay (thời gian/bước; 1 bước = 500 thiết bị)](#bảng-tính-tay-thời-gianbước-1-bước-500-thiết-bị)
  - [Thiết kế A — kênh số cho StepCtx (commit 6)](#thiết-kế-a-kênh-số-cho-stepctx-commit-6)
  - [Đo sau A (commit 7) — điểm quyết định, không phải tier C](#đo-sau-a-commit-7-điểm-quyết-định-không-phải-tier-c)
  - [Thiết kế B — bench từ JS biên dịch (commit 8)](#thiết-kế-b-bench-từ-js-biên-dịch-commit-8)
  - [Đo sau B (commit 9) — tính ngưỡng mới](#đo-sau-b-commit-9-tính-ngưỡng-mới)
  - [Hạ ngưỡng (commit 10) — chỉ sau khi đo, commit riêng](#hạ-ngưỡng-commit-10-chỉ-sau-khi-đo-commit-riêng)
  - [Commit 11–12 (= commit 7–8 cũ của §27, đổi số để nối tiếp — tham chiếu, không plan lại)](#commit-1112-commit-78-cũ-của-27-đổi-số-để-nối-tiếp-tham-chiếu-không-plan-lại)
  - [Điểm quyết định tier C (tóm tắt)](#điểm-quyết-định-tier-c-tóm-tắt)
  - [Gate + PR](#gate-pr)
  - [File (mới/sửa)](#file-mớisửa-2)
  - [OQ mới (OQ-320…326) + tier C còn mở](#oq-mới-oq-320326-tier-c-còn-mở)
  - [Kết quả commit 10 — hạ ngưỡng plant §12 xuống 1500 (2026-11-26)](#kết-quả-commit-10-hạ-ngưỡng-plant-12-xuống-1500-2026-11-26)
  - [Kết quả commit 11 — server tối thiểu + PlantFaultPanel + e2e parity (2026-11-26)](#kết-quả-commit-11-server-tối-thiểu-plantfaultpanel-e2e-parity-2026-11-26)
  - [Kết quả commit 12 — docs §23 hoàn thiện (2026-11-26)](#kết-quả-commit-12-docs-23-hoàn-thiện-2026-11-26)
  - [Kết quả commit 13 — ci.yml: rebase lên gói A của develop (2026-11-26, parent fix trước PR)](#kết-quả-commit-13-ciyml-rebase-lên-gói-a-của-develop-2026-11-26-parent-fix-trước-pr)
- [29. P2.5 — đọc CSV/XLSX + mapping + transform (plan, 2026-11-26)](#29-p25-đọc-csvxlsx-mapping-transform-plan-2026-11-26)
  - [Đọc](#đọc-4)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-4)
  - [Phạm vi](#phạm-vi-3)
  - [Thiết kế](#thiết-kế-3)
  - [Bảng tính tay (sniff / header / transform — kiểm bằng test, không sao chép từ implementation)](#bảng-tính-tay-sniff-header-transform-kiểm-bằng-test-không-sao-chép-từ-implementation)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-3)
  - [Test target + gate](#test-target-gate-2)
  - [Rủi ro top-3](#rủi-ro-top-3-3)
  - [Kết quả triển khai](#kết-quả-triển-khai-3)
  - [Commit plan (nhỏ, theo thứ tự — implementer làm tiếp)](#commit-plan-nhỏ-theo-thứ-tự-implementer-làm-tiếp)
  - [File (mới/sửa) — dự kiến](#file-mớisửa-dự-kiến)
  - [OQ mới (OQ-327…340) + tier C còn mở](#oq-mới-oq-327340-tier-c-còn-mở)
- [§30 — P2.6 — Chuẩn hóa địa chỉ / validate / diff & commit (PLAN)](#30-p26-chuẩn-hóa-địa-chỉ-validate-diff-commit-plan)
  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-5)
  - [Phạm vi](#phạm-vi-4)
  - [Thiết kế](#thiết-kế-4)
  - [Bảng tính tay](#bảng-tính-tay)
  - [Mơ hồ (tier A/B/C)](#mơ-hồ-tier-abc)
  - [Test target + gate](#test-target-gate-3)
  - [Rủi ro (top 3)](#rủi-ro-top-3-4)
  - [Kết quả triển khai (điền sau khi implement — commit 7)](#kết-quả-triển-khai-điền-sau-khi-implement-commit-7)
  - [Commit plan (7 commit, mỗi commit gate xanh)](#commit-plan-7-commit-mỗi-commit-gate-xanh)
  - [File mới/sửa](#file-mớisửa-3)
  - [OQ mới (OQ-341…360) + tier C còn mở](#oq-mới-oq-341360-tier-c-còn-mở)
- [§31 — P2.7 — Auto-suggest thiết bị (§9) + CLI `vcs suggest` (PLAN)](#31-p27-auto-suggest-thiết-bị-9-cli-vcs-suggest-plan)
  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán-1)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-6)
  - [X-003 — trạng thái và ranh giới chặn (đọc trước khi implement)](#x-003-trạng-thái-và-ranh-giới-chặn-đọc-trước-khi-implement)
  - [Phạm vi](#phạm-vi-5)
  - [Thiết kế](#thiết-kế-5)
  - [Bảng tính tay](#bảng-tính-tay-1)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-4)
  - [Test target + gate](#test-target-gate-4)
  - [Rủi ro top-3](#rủi-ro-top-3-5)
  - [Commit plan (7 commit, mỗi commit gate xanh)](#commit-plan-7-commit-mỗi-commit-gate-xanh-1)
  - [File mới/sửa](#file-mớisửa-4)
  - [OQ mới (OQ-361…380) + tier C còn mở](#oq-mới-oq-361380-tier-c-còn-mở)
  - [Kết quả triển khai (điền sau khi implement — commit 6)](#kết-quả-triển-khai-điền-sau-khi-implement-commit-6)
- [§32 — P2.8 — UI: import wizard, Tag Manager, Plant Designer, Simulation inspector (PLAN)](#32-p28-ui-import-wizard-tag-manager-plant-designer-simulation-inspector-plan)
  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán-2)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-7)
  - [Phạm vi](#phạm-vi-6)
  - [Thiết kế](#thiết-kế-6)
  - [Bảng tính tay](#bảng-tính-tay-2)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-5)
  - [Test target + gate](#test-target-gate-5)
  - [Rủi ro top-3](#rủi-ro-top-3-6)
  - [Commit plan (9 commit, mỗi commit gate xanh)](#commit-plan-9-commit-mỗi-commit-gate-xanh)
  - [File mới/sửa](#file-mớisửa-5)
  - [OQ mới (OQ-382…398) + tier C còn mở](#oq-mới-oq-382398-tier-c-còn-mở)
  - [Kết quả implement](#kết-quả-implement)
- [§33 — D-009 — resolveDb: IN_OUT top-level theo kích thước tự nhiên (PLAN)](#33-d-009-resolvedb-in_out-top-level-theo-kích-thước-tự-nhiên-plan)
  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán-3)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-8)
  - [Phạm vi](#phạm-vi-7)
  - [Thiết kế](#thiết-kế-7)
  - [Bảng tính tay](#bảng-tính-tay-3)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-6)
  - [Test target + gate](#test-target-gate-6)
  - [Rủi ro top-3](#rủi-ro-top-3-7)
  - [Commit plan (5 commit, mỗi commit gate xanh)](#commit-plan-5-commit-mỗi-commit-gate-xanh)
  - [File mới/sửa](#file-mớisửa-6)
  - [OQ mới + tier C còn mở](#oq-mới-tier-c-còn-mở)
  - [Kết quả implement](#kết-quả-implement-1)
- [§34 — G2 — Gói nghiệm thu M2 (§14 #8 follow-up + docs/acceptance/M2.md) (PLAN)](#34-g2-gói-nghiệm-thu-m2-14-8-follow-up-docsacceptancem2md-plan)
  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán-4)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết-8-dòng-9)
  - [Phạm vi](#phạm-vi-8)
  - [Thiết kế](#thiết-kế-8)
  - [Bảng tính tay](#bảng-tính-tay-4)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại-7)
  - [Test target + gate](#test-target-gate-7)
  - [Rủi ro top-3](#rủi-ro-top-3-8)
  - [Commit plan (6 commit, mỗi commit gate xanh)](#commit-plan-6-commit-mỗi-commit-gate-xanh)
  - [File mới/sửa](#file-mớisửa-7)
  - [OQ mới + tier C còn mở](#oq-mới-tier-c-còn-mở-1)
  - [Kết quả đo (implementer điền ở commit 2 — số thật từ CLI, không ghi trước)](#kết-quả-đo-implementer-điền-ở-commit-2-số-thật-từ-cli-không-ghi-trước)
  - [Kết quả implement](#kết-quả-implement-2)

> **AI đọc file này đầu mỗi phiên và cập nhật cuối mỗi phiên.** Chủ sản phẩm kiểm tra và ký ở mục "Ký duyệt milestone". Giữ ngắn: tối đa ~150 dòng; lịch sử chi tiết nằm ở git và `docs/acceptance/`.

## 0. Năng lực công cụ (AI điền ở phiên đầu tiên)

- Shell: bash (Linux VM) · git: bản sao làm việc local (nhánh `m0/p0.4-orchestrator`, commit local, KHÔNG push — mọi thay đổi GitHub đi qua trình duyệt UI trên máy chủ sản phẩm theo chỉ đạo 2026-11-24; `git clone` HTTPS trực tiếp bị chặn, repo private, không có credential trong VM) · `gh` CLI: 2.102.0, chưa login · Node 24.22.1, npm 10.9.4, pnpm: **không có binary** (`pnpm: command not found`, `corepack` không có) nhưng **dùng được qua `npx -y pnpm@10.15.0`** (10.15.0, ĐÃ CHẠY) · .NET SDK: **thiếu** · mạng: github.com 200, registry.npmjs.org 200 · mở được phiên reviewer độc lập: có (subagent)
- Quirk VM (2026-11-24, P0.1; **gặp lại ở P0.2** khi `pnpm add zod/yaml/fast-check`): `pnpm install`/`pnpm add` trong `~/workspace/vcs` (btrfs `/home/hatch`) luôn lỗi cuối `EPERM chown <file tạm>` (exit 255) — chown trực tiếp lúc được lúc không; `pnpm-lock.yaml` vì thế không ghi được tại chỗ. Cách xử lý: sinh lockfile trong bản sao ở `/tmp/vcs-p02` (ở đó pnpm ghi được, exit 0) rồi chép về; `node_modules` vẫn cài đủ (đã kiểm `tsc/eslint/vitest` chạy được) nhưng link workspace `@vcs/*` phải tạo tay (`ln -s`, đã tạo 7 link) vì install dừng trước bước link. **Hậu quả: `pnpm install --frozen-lockfile` CHƯA CHẠY ĐƯỢC trong VM này — phải kiểm lại trên CI và máy Windows (T-001).** Xem OQ-007. **Sửa P0.2 (2026-11-24):** 7 link tay đã xóa; `node_modules` hiện do `pnpm install` thật tạo (đồng bộ từ `/tmp/vcs-fix`). Link tay từng che mất lỗi khai báo dependency khiến PR #9 CI đỏ (ERR_MODULE_NOT_FOUND) — xem OQ-012. **P0.4:** đồng bộ `node_modules` từ `/tmp` về phải gồm cả `node_modules` từng package (`apps/cli`, `packages/*`), không chỉ root — thiếu `apps/cli/node_modules/commander` làm lint/typecheck đỏ ở bản chính trong khi bản `/tmp` xanh dù source giống hệt (lỗi `commander` không resolve được type). **P0.5 (2026-11-24): `pnpm install --frozen-lockfile` CHẠY ĐƯỢC lần đầu trong bản sao `/tmp/vcs-p05` (exit 0, "Already up to date")** — lockfile hiện đầy đủ, không còn thiếu link workspace; trong `~/workspace/vcs` vẫn EPERM nên mọi `pnpm add/install` vẫn phải làm ở `/tmp` rồi chép lockfile + đồng bộ `node_modules` về. Lưu ý: `depcheck` ở bản chính đếm 61 module/115 dep, ở `/tmp` 57/101 — lệch do bản chính có `apps/*/dist/` (build output) cũng bị cruise; cả hai đều "no violations".
- Hệ điều hành/ môi trường chạy: Linux VM (Muse); máy Windows của chủ sản phẩm đã kiểm (T-001 xong 2026-11-24, `pnpm test` 439/439 sau fix OQ-074; e2e/.NET SDK/Playwright trên máy thật chưa báo cáo — gộp vào gate Windows M1, verify-owner-guide §4)

## 1. Vị trí hiện tại

- Milestone: **M1 — ĐÃ KÝ 2026-11-25** (M0 đã ký 2026-11-24, trên main `31c7200`; P1.1–P1.7 + G1 đã merge vào `develop` qua PR #20–#27; M1 đã đẩy main PR #29 `1a2beed3`; P0.9 đã merge PR #30 `6a9d083` vào `develop`)
- Prompt đang làm / vừa xong: P2.2 — **✔ đã merge PR #32 `6e5505c` vào `develop` 2026-11-26 04:59 +07**. Tiếp theo: P2.3 (plan §26, bản này).
- Nhánh: `m2/p2.3-other-models` (từ `52b9fbb` = P2.2 trên `develop` `6e5505c`)
- Cập nhật lần cuối: 2026-11-26 bởi AI (P2.2 đã merge PR #32; P2.3 plan §26)

## 2. Tiến độ prompt

| Prompt | Trạng thái                                                                                                                                                     | Commit/PR                                         | Gate (đã tự chạy lại bởi chủ sản phẩm?)                                                                                                                                   | Ghi chú                                                           |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| P0.1   | ✔ xong (gate xanh local; CI 6/6 xanh, đã merge PR #8 `e8707f2` vào `develop` 2026-11-24)                                                                       | PR #8, nhánh `m0/p0.1-repo-tooling` (đã merge)    | lint/typecheck/depcheck/test/review:cheats xanh 2026-11-24 (10 test local; CI 6/6)                                                                                        | `pnpm install --frozen-lockfile` chưa chạy được trong VM (OQ-007) |
| P0.2   | ✔ xong (gate xanh local; đã merge PR #9 `f3d769a` vào `develop` 2026-11-24, CI 6/6 xanh sau sửa lỗi khai báo `workspace:*`)                                    | PR #9, nhánh `m0/p0.2-schemas-project` (đã merge) | lint/typecheck/depcheck/test/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (163 test; chạy lại sau sửa lỗi CI: 163/163 trên install thật, không symlink tay) | `@vcs/schemas` + `@vcs/project` + diagnostics; chi tiết §4        |
| P0.3   | ✔ xong (gate xanh local cả bản sao `/tmp` install thật lẫn bản sao chính; bench 4/4 PASS; đã merge PR #10 `4a1181a` vào `develop` 2026-11-24)                  | PR #10, nhánh `m0/p0.3-kernel` (đã merge)         | lint/typecheck/depcheck/test/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (272 test, 19 file; 109 test mới)                                                 | xem §10 + §4                                                      |
| P0.4   | ✔ xong (gate xanh cả bản sao `/tmp` install thật lẫn bản sao chính; bench TagDB 4/4 PASS; bench orchestrator PASS 504 606 bước/s sau sửa OQ-032 — xem A17; đã merge PR #11 `fc167e1` vào `develop` 2026-11-24) | PR #11, nhánh `m0/p0.4-orchestrator` (đã merge) | lint/typecheck/depcheck/test/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (369 test, 27 file; 97 test mới)                                                 | xem §11 + §4                                                      |
| P0.5   | ✔ xong (gate xanh cả bản sao `/tmp` install thật lẫn bản sao chính; test 420/420, 51 test mới; bench guard PASS; đã merge PR #12 `65cd373` vào `develop` 2026-11-24, CI 6/6 xanh sau sửa OQ-056)                                                                                                                                                       | PR #12, nhánh `m0/p0.5-server` (đã merge) | lint/typecheck/depcheck/test/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (420 test, 31 file; 51 test mới) + build tsup xanh + smoke dist | xem §12                                                           |
| P0.6   | ✔ xong (gate xanh cả bản sao `/tmp/vcs-p06` install thật lẫn bản sao chính; vitest 438/438, e2e 5/5 local; bench guard PASS; kiểm cuộn 20 000 dòng: probe PASS 1 lần, đo tay 45,7–60,0 FPS — xem §13; OQ-062 đã quyết (a), A19)                                                                                         | PR #13, nhánh `m0/p0.6-web` (đã merge `471a2ec` 2026-11-24 16:48 +07, CI 8/8 xanh) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (438 test vitest, 35 file; 17 test unit mới + 5 e2e) + build xanh + smoke `GET /` | xem §13 |
| P0.7   | ✔ xong (gate xanh cả bản sao `/tmp/vcs-p07` install thật lẫn bản sao chính; test 439/439 + coverage §13 PASS + e2e 5/5; bench baseline + hồi quy; đã merge PR #14 `0188cf8` vào `develop` 2026-11-24 17:24 +07, CI 8 successful + 2 skipped) | PR #14, nhánh `m0/p0.7-docs` (đã merge) | lint/typecheck/depcheck/test (+coverage)/test:e2e/review:cheats + `docs:diagnostics --check` xanh 2026-11-24 (439 test vitest, 35 file; 1 test ghim hash mới) + build xanh + bench PASS | xem §14 |
| P0.8   | ✔ xong (gate xanh local; đã merge PR #19 `aecb372` vào `develop` 2026-11-25 00:31 +07, CI 8 successful + 2 skipped) | PR #19, nhánh `m0/p0.8-interfaces` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` + build xanh 2026-11-24 (507 test, 36 file; 68 test mới) + bench TagDB 4/4 + orchestrator 443.627 bước/s | xem §15; OQ-075…081 đóng |
| P0.9   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #30 `6a9d083` vào `develop` 2026-11-26 01:33 +07, CI 8 successful + 2 skipped) | nhánh `m0/p0.9-pwa` | test 1946/1946, e2e 11/11 + E7.6 | plan-first; HTTPS cho LAN ghi ADR-0009, D-007 đã quyết A (mkcert) 2026-11-27, không tự đổi bind              |
| G0     | ✔ đã ký 2026-11-24 (gói bằng chứng `docs/acceptance/M0.md`, 12/12 §15 ĐẠT; probe bổ sung 3/3 PASS; Windows 439/439 sau fix OQ-074) | nhánh `m0/g0-acceptance` (đã merge PR #15) | gate xanh 2026-11-24 ở bản sao sạch (439 test + coverage PASS, e2e 5/5, bench PASS, hash ghim khớp 2 lần chạy) | gói nghiệm thu M0 |
| P1.1   | ✔ xong (gate xanh local; đã merge PR #20 `8b3dbb6` vào `develop` 2026-11-25 01:13 +07, CI xanh) | PR #20, nhánh `m1/p1.1-runtime-iec` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh (651 test, 40 file; 144 test mới) + build xanh + bench guard PASS | xem §16; OQ-082…091 đóng |
| P1.2   | ✔ xong (gate xanh local; đã merge PR #21 `278e3af` vào `develop` 2026-11-25 05:13 +07, CI 8 successful + 2 skipped) | PR #21, nhánh `m1/p1.2-scl-parser` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh (746 test, 42 file; 95 test mới) + build xanh + bench guard PASS | xem §17; OQ-092…104 đóng, OQ-105 mở |
| P1.3   | ✔ xong (gate xanh local; đã merge PR #22 `681e39d` vào `develop` 2026-11-25 07:24 +07, CI 8 successful + 2 skipped) | PR #22, nhánh `m1/p1.3-typecheck-lower` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh (1310 test; 564 test mới) + build xanh + bench TagDB 4/4 (49,1M ops/s) + orchestrator 481.809 bước/s | xem §18; OQ-106…129 đóng |
| P1.4   | ✔ xong (gate xanh local; đã merge PR #23 `ae0bed3` vào `develop` 2026-11-25 10:56 +07, CI 10 checks passed)                                                                                                                                                         |                                                   |                                                                                                                                                                           | X-002/S1 vẫn mở nhưng không chặn (làm theo §7/§8, OQ-152) |
| P1.5   | ✔ xong (gate xanh local; đã merge PR #24 `02d75ef` vào `develop` 2026-11-25 11:59 +07, CI 8 successful + 2 skipped) | PR #24, nhánh `m1/p1.5-std-blocks` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh 2026-11-25 (1666 test, 63 file; 100 test mới) + build xanh + bench guard PASS | xem §20; OQ-162…181 đóng, OQ-161 mở |
| P1.6   | ✔ xong (gate xanh local; đã merge PR #25 `0f58e15` vào `develop` 2026-11-25 13:28 +07, CI 8 successful + 2 skipped) | PR #25, nhánh `m1/p1.6-lad` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh 2026-11-25 (1749 test, 68 file; 83 test mới) + build xanh + bench guard PASS | xem §21; OQ-182…196 đóng, OQ-161 mở |
| P1.7   | ✔ xong (gate xanh local; đã merge PR #26 `7a927e1` vào `develop` 2026-11-25 16:23 +07, CI 8 successful + 2 skipped) | PR #26, nhánh `m1/p1.7-golden-runner` (đã merge) | lint/typecheck/depcheck/test/test:e2e/review:cheats + `docs:diagnostics --check` xanh 2026-11-25 (1927 test, 76 file; 178 test mới) + build xanh + bench softplc 1738 scan/s (parent) / 1664 scan/s (G1) | xem §22; OQ-197…216 đóng, OQ-217 mới, OQ-161 mở |
| G1     | ✔ đã ký 2026-11-25 (gói nghiệm thu `docs/acceptance/M1.md`, 9/9 §16 ĐẠT; probe bổ sung 4/4 PASS; §16.5 + OQ-161 chưa quyết, giữ mặc định) | nhánh `m1/g1-acceptance` (đã merge PR #27 `85ab770`) | gate xanh 2026-11-25 ở bản sao sạch `/tmp/vcs-g1` (1927 test + coverage PASS, e2e 6/6, bench softplc 1664 scan/s) | gói nghiệm thu M1; ký là tier C |
| P2.1   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #31 `348f4dd` vào `develop` 2026-11-26 03:49 +07, CI 8 successful + 2 skipped) | PR #31, nhánh `m2/p2.1-plant-foundation` (đã merge) | lint/typecheck/depcheck/test/review:cheats xanh 2026-11-26 (2121 test, 87 file; 175 test mới) + build xanh + bench softplc 1677 scan/s (parent) | xem §24; OQ-235…252 đóng |
| P2.2   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #32 `6e5505c` vào `develop` 2026-11-26 04:59 +07, CI 8 successful + 2 skipped) | PR #32, nhánh `m2/p2.2-motor-dol` (đã merge) | lint/typecheck/depcheck/test/review:cheats xanh 2026-11-26 (2171 test, 91 file; 50 test mới) + build xanh + bench softplc 1708 scan/s (parent) | xem §25; OQ-253…266 đóng, OQ-267 mở |
| P2.3   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #34 `aec87ef9` vào `develop` 2026-11-26 10:26 +07, CI xanh) | PR #34, nhánh `m2/p2.3-other-models` (đã merge) | test 2333/2333, golden 77 case, plant coverage 97,13% | xem §26; OQ-268…300 đóng, OQ-301/302/303 mở tier B |
| P2.4   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #35 `0c4308f` vào `develop` 2026-11-26 17:15 +07, CI 3 successful + 2 skipped) | PR #35, nhánh `m2/p2.4-closed-loop` (đã merge) | test 2440/2440, e2e 15+1, plant 2572 ≥ 1500, vòng kín 1351 ≥ 1000 | xem §27–28; OQ-305…319, 308/318, 326 đóng; OQ-301/302/303, OQ-320…325 mở tier B |
| P2.5   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #36 `ef853b4` vào `develop` 2026-11-26 19:03 +07, CI xanh) | PR #36, nhánh `m2/p2.5-io-import` (đã merge) | test 2563/2563, importers 99,53%, smoke 20k 1093 ms | xem §29; OQ-327…340 đóng |
| P2.6   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #37 `ef5da92` vào `develop` 2026-11-26 20:33 +07, CI xanh) | PR #37, nhánh `m2/p2.6-address-validate` (đã merge) | test 2761/2761, importers 92,69%, smoke 20k 455 ms | xem §30; OQ-341…360 đóng |
| P2.7   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #38 `411fd05` vào `develop` 2026-11-26 22:37 +07, CI xanh) | PR #38, nhánh `m2/p2.7-auto-suggest` (đã merge) | test 2845/2845, importers 97,21%, precision (a) 175/177, (b) 50/50, (c) 300/300 | xem §31; OQ-361…379 đóng, OQ-380 mở tier C |
| P2.8   | ✔ xong (gate xanh local + parent re-verify trên bản sao sạch; đã merge PR #39 `1508fc5` vào `develop` 2026-11-27 02:58 +07, CI xanh) | PR #39, nhánh `m2/p2.8-ui` (đã merge) | test 2910/2910, e2e 14/14 | xem §32; OQ-382…398 đóng, R-010 chờ duyệt sau |
| G2     | ☑ xong, ĐÃ KÝ 2026-11-30 (gói nghiệm thu docs/acceptance/M2.md — 9/9 ĐẠT; §14 #4 đo trên dữ liệu thật X-003)                                                                                                         |                                                   |                                                                                                                                                                           | gói nghiệm thu M2                                                 |
| P3.1   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P3.2   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P3.3   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P3.4   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-004                                                         |
| P3.5   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-004                                                         |
| P3.6   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P3.7   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P3.8   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| G3     | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | gói nghiệm thu M3                                                 |
| P4.1   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P4.2   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P4.3   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P4.4   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first, cần X-005                                           |
| P4.5   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P4.6   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P4.7   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-005                                                         |
| P4.8   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P4.9   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| G4     | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | gói nghiệm thu M4                                                 |
| P5.1   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P5.2   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P5.3   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           |                                                                   |
| P5.4   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-006                                                         |
| P5.5   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first                                                      |
| P5.6   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-006                                                         |
| P5.7   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-007                                                         |
| P5.8   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | ⚠ plan-first, cần X-007                                           |
| P5.9   | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | cần X-008                                                         |
| G5     | ☐ chưa                                                                                                                                                         |                                                   |                                                                                                                                                                           | gói nghiệm thu M5                                                 |

Trạng thái: ☐ chưa · ◐ đang làm · ✔ xong (gate xanh + đã kiểm) · ✖ bị chặn (nêu lý do)

## 3. Việc đang dở (cho phiên sau)

- File/hàm đang sửa: — (G0 xong file nghiệm thu, CHƯA mở PR — xem `docs/acceptance/M0.md`)
- Test đang hỏng (nguyên văn): — (G0: gate xanh ở bản sao sạch `/tmp/vcs-g0` install thật — vitest 439/439 + coverage §13 PASS (kernel 97,66%, schemas 95,92%, project 97,83%), e2e 5/5, review:cheats SẠCH, diagnostics khớp, build 3/3; bench TagDB 4/4 (set/get 44,8M ops/s), orchestrator 442 432 bước/s; `check-bench-regression` exit 0, không có hồi quy > 20%; hash ghim khớp 2 lần chạy. P0.7 trước đó: TagDB set/get 51,7M ops/s, orchestrator 508 058 bước/s bản chính.)
- Lệnh tái hiện nhanh: `npx -y pnpm@10.15.0 run lint && npx -y pnpm@10.15.0 run typecheck && npx -y pnpm@10.15.0 run depcheck && npx -y pnpm@10.15.0 run test && npx -y pnpm@10.15.0 run test:e2e && npx -y pnpm@10.15.0 run review:cheats && npx -y pnpm@10.15.0 run docs:diagnostics --check` (ĐÃ CHẠY 2026-11-24 ở P0.6: cả 7 xanh ở cả bản sao `/tmp/vcs-p06` (`pnpm install --frozen-lockfile` exit 0 — OQ-007) lẫn bản sao chính; vitest 438 passed / 35 file (17 test unit mới); e2e 5/5 local (E1–E5, Chromium cài được ở VM — xem §6); depcheck "no violations, 82 modules, 134 dependencies" ở `/tmp` (86 modules, 148 dependencies ở bản chính — lệch do cruise cả `apps/*/dist/` + `test-results/`, không có violation); review:cheats SẠCH, quét 108 file; diagnostics --check khớp, 24 mã). `pnpm bench` ĐÃ CHẠY: set/get 45,4M ops/s (≥10M), flush 5000/0 đổi 0,14 µs (≤50), flush 1000 đổi + 1 sub 0,062 ms (≤1), heap −0,05 MB (<1) — TagDB 4/4 PASS; orchestrator 513 310 bước/s — PASS. `pnpm build` ĐÃ CHẠY: turbo xanh 3 app (server/cli tsup + web vite, `apps/web/dist` có `index.html` + assets); smoke: `vcs serve examples/hello-tags` → `GET /` trả `index.html`, `/api/health` `{"ok":true}`, asset JS 200.
- Bước tiếp theo cụ thể: **P1.5 triển khai** theo plan §20 (nhánh `m1/p1.5-std-blocks`), rồi mở PR P1.5 (plan + triển khai chung một PR), chờ CI xanh, merge; rồi P1.6 plan-first (LAD). X-002/S1 vẫn mở (chủ sản phẩm đưa mã SCL thật khi có) — không chặn P1.5. OQ-054 (sửa golden S1 dòng 6) chờ duyệt sau — không chặn. OQ-161 (layout IN_OUT multi-instance lồng) vẫn mở — P1.5 không quyết (xem §20).
- Đẩy qua UI — danh sách file P0.7 (so với `develop` @ `471a2ec`, nhánh `m0/p0.7-docs`, CHƯA mở PR): `package.json` (script `test` thêm `--coverage`, devDep `@vitest/coverage-v8@4.1.12`), `pnpm-lock.yaml`, `vitest.config.ts` (coverage v8, ngưỡng dòng theo glob §13), `apps/cli/src/commands/run.test.ts` (+1 test ghim hash §15.6), `packages/kernel/src/tags.test.ts` (timeout 60 s cho test heap 10M ops khi đo coverage — xem §14), `.github/workflows/ci.yml` (comment coverage + job bench gọi `check-bench-regression.mjs`), `scripts/check-bench-regression.mjs` (mới), `bench/baseline.json` (mới, trung vị 5 mẫu), `docs/architecture.md` (mới), `docs/semantics.md` (mới, phần M0), `docs/adr/0001-package-jit-monorepo.md` … `0007-main-guard-tsup-split.md` (mới), `README.md` (viết lại), `docs/STATE.md`, `docs/open-questions.md` (OQ-071…073 đóng). KHÔNG đẩy `node_modules/`, `apps/*/dist/`, `bench/results.json`, `coverage/`, `test-results/`.
- Đẩy qua UI — danh sách file P0.6 (so với `develop` @ `65cd373`, nhánh `m0/p0.6-web`, đã merge PR #13 `471a2ec` 2026-11-24): `package.json` (script `test:e2e`, `typecheck` thêm web tsconfig, devDep `@playwright/test@1.65.0`), `pnpm-lock.yaml` (react 19.3.1, react-dom 19.3.1, zustand 5.1.0, @tanstack/react-virtual 3.14.26, vite 8.3.7, @vitejs/plugin-react 6.3.0, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, @types/react 19.3.0, @types/react-dom 19.3.0, @playwright/test 1.65.0 + link workspace; lưu ý: `vite@8.3.8` trong lockfile là transitive của vitest 4.1.12, đã có từ trước P0.6 — không phải vite của web (8.3.7); `immer`/`use-sync-external-store` là peer optional của zustand, pnpm KHÔNG cài), `tsconfig.json` (exclude `apps/web/**`, include `playwright.config.ts`), `playwright.config.ts`, `.gitignore` (`apps/web/e2e/fixtures/big-project/`, `test-results/`), `.github/workflows/ci.yml` (job `e2e` mới, ubuntu), `scripts/ensure-web-dist.mjs`, `apps/web/package.json` (deps + script `dev`/`build`) + `tsconfig.json` (riêng: lib DOM, jsx react-jsx — root tsconfig lib ES2022 không typecheck được `.tsx`, xem §13) + `vite.config.ts` + `index.html` + `src/{main.tsx,App.tsx,format.ts,format.test.ts,store.ts,store.test.ts,ws-client.ts,ws-client.test.ts,vite-env.d.ts,index.css}` + `src/i18n/{index,vi,en}.ts` + `index.test.ts` + `src/components/{SimBar,TagTable,DiagnosticsPanel}.tsx` + `e2e/{helpers,e1,e2,e3,e4,e5,perf-scroll}.spec.ts` + `e2e/fixtures/gen-big-project.ts`, `apps/server/src/ws.test.ts` (fix OQ-044: test trỏ `webDistDir` vào thư mục tạm trống — kiểm chứng gate của parent), `docs/STATE.md`, `docs/open-questions.md` (OQ-057…OQ-070 đã ghi từ plan; OQ-062 đóng). KHÔNG đẩy `node_modules/`, `apps/*/dist/`, `bench/results.json`, `apps/web/e2e/fixtures/big-project/`, `test-results/`.
- Đẩy qua UI — danh sách file P0.4 (so với `develop` @ `4a1181a`): `package.json` (script `vcs` + dep `@vcs/project`), `pnpm-lock.yaml` (commander 15.1.0 + link workspace), `tsconfig.base.json` (path `@vcs/kernel/demo`), `.gitignore` (`bench/project-5000/`), `packages/kernel/package.json` (export `./demo`), `packages/kernel/src/{component,errors,orchestrator,builder,pacer,index}.ts` + `demo/{loopback,extension,index}.ts` + test (`orchestrator`, `builder`, `pacer`, `demo/loopback` test), `packages/test-utils/src/sim.ts` + `index.ts` + `sim.test.ts`, `apps/cli/package.json` (commander 15.1.0), `apps/cli/tsconfig.json`, `apps/cli/src/{index,extensions}.ts`, `apps/cli/src/commands/{index,version,validate,run}.ts` + test, `examples/hello-tags/{vcs.project.yaml,tags/tags.yaml}`, `scripts/gen-bench-project.ts`, `bench/orchestrator.bench.ts`, `docs/STATE.md`, `docs/open-questions.md` (OQ-030/031/032). KHÔNG đẩy `node_modules/`, `bench/results.json`, `bench/project-5000/`, file profile tạm (đã xóa).
- Đẩy qua UI — bản sửa OQ-032 (so với PR #11 @ `aa4e9ea`, commit riêng `fix(m0): sparse I/O in LoopbackController + empty bench project (OQ-032)`): `docs/AMENDMENTS.md` (hàng A17), `docs/STATE.md`, `docs/open-questions.md` (đóng OQ-032, cập nhật OQ-026), `scripts/gen-bench-project.ts` (project "rỗng" 8 rule), `bench/orchestrator.bench.ts` (comment A17), `packages/kernel/src/demo/{loopback,extension}.ts` (I/O thưa), `packages/kernel/src/demo/loopback.test.ts` (test mới), `packages/kernel/src/tags.ts` (`flush()` duyệt danh sách dirty), `packages/kernel/src/{builder,orchestrator}.test.ts` (truyền TagDB vào constructor LoopbackController). KHÔNG đẩy `node_modules/`, `bench/results.json`, `bench/project-5000/`.
- Đẩy qua UI — danh sách file P0.5 (so với `develop` @ `fc167e1`, nhánh `m0/p0.5-server`, CHƯA mở PR): `package.json` (script `dev`/`build`, devDep `tsup@9.0.0` + `@types/ws@8.18.2`), `pnpm-lock.yaml` (fastify 5.12.8, @fastify/websocket 11.3.7, @fastify/static 10.1.10, pino 10.4.0, ws 8.22.2 dev, tsup 9.0.0, @types/ws 8.18.2 + link workspace), `eslint.config.js` (ignore `**/dist/**`), `apps/server/package.json` + `tsconfig.json` + `tsup.config.ts` + `src/{index,main,server,routes,ws,config,sim-service,extensions,version}.ts` + test (`config`, `sim-service`, `ws` test), `apps/cli/package.json` (dep `@vcs/server` + `yaml`/`fastify`/@fastify/*/`pino` trực tiếp cho dist) + `tsconfig.json` + `tsup.config.ts` + `src/commands/{index,serve}.ts` + `serve.test.ts` + `version.test.ts` (đổi unknown command `'serve'` → `'lạ'`), `packages/schemas/src/diagnostics-catalog.ts` (WS-E003), `docs/diagnostics.md` (24 mã), `docs/STATE.md`, `docs/open-questions.md` (OQ-033…OQ-055). KHÔNG đẩy `node_modules/`, `apps/*/dist/`, `bench/results.json`.
- Đẩy qua UI — danh sách file P0.3 (so với `develop` @ `f3d769a`): `package.json` (script `bench` + dep `@vcs/kernel`, script `test` thêm `NODE_OPTIONS=--expose-gc`), `pnpm-lock.yaml`, `tsconfig.json` (include `bench/`), `eslint.config.js` (console cho phép ở `bench/`), `.gitignore` (`bench/results.json`), `.github/workflows/ci.yml` (job `bench` tay/nightly), `packages/kernel/package.json`, `packages/kernel/src/{clock,errors,tags,iobus,hasher,index}.ts` + test (`clock/tags/iobus/hasher/golden-timeline.test.ts`), `packages/test-utils/package.json`, `packages/test-utils/src/{tags,clock,record,wait,index}.ts` + `test-utils.test.ts`, `bench/tagdb.bench.ts`, `docs/STATE.md`, `docs/open-questions.md` (không đổi nội dung OQ). KHÔNG đẩy `node_modules/`, `bench/results.json` (đã ignore).
- Đẩy qua UI — danh sách file P0.2 (đã merge PR #9 `f3d769a`, không cần đẩy lại): `package.json`, `pnpm-lock.yaml`, `packages/project/package.json`, `tsconfig.json`, `.prettierignore`, `.dependency-cruiser.cjs`, `.github/workflows/ci.yml`, `packages/schemas/package.json`, `packages/schemas/src/{common,duration,diagnostics-catalog,yaml,project,tags,migrate,protocol,index}.ts` + test, `packages/project/src/{fs,hash,load,index}.ts` + test, `scripts/gen-diagnostics.ts`, `tests/gen-diagnostics.test.ts`, `tests/tooling-gates.test.ts`, `docs/diagnostics.md`, `docs/STATE.md`, `docs/open-questions.md`. KHÔNG đẩy `node_modules/` (đã .gitignore).

## 4. Quyết định và giả định gần đây

| Ngày       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Tham chiếu (ADR/OQ/spec §)                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| 2026-11-24 | Bootstrap: tài liệu đã đúng vị trí MANIFEST, không cần `git mv`; chỉ tạo 3 thư mục rỗng + audit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | docs/acceptance/docs-audit.md                                                     |
| 2026-11-24 | Sửa cơ học tầng A: `M0 §17.4` → `M0 §17 mục 4`; `AGENTS §9.7` → `§9 mục 7`; ví dụ `D-007` → `D-003`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | docs-audit §5, A-01…A-03                                                          |
| 2026-11-24 | Tên sản phẩm đã thống nhất "Virtual Commissioning Studio" (6 lần, không biến thể) — đổi tên là no-op                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | docs-audit §5 A-05                                                                |
| 2026-11-24 | PR template do chủ sản phẩm cung cấp, đưa nguyên văn lên `.github/pull_request_template.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | OWNER-INBOX §3 (ghi chú)                                                          |
| 2026-11-24 | P0.1: ghim phiên bản devDeps đúng quy tắc ≥ 14 ngày (M0 §3.2): typescript 5.9.3, typescript-eslint 8.72.2, eslint 10.14.0, @eslint/js 9.39.5, prettier 3.9.10, vitest 4.1.12, dependency-cruiser 18.7.2, turbo 2.11.10, tsx 4.23.15, cross-env 10.1.0, @types/node 24.19.2. Bản `latest` lúc cài vi phạm quy tắc (typescript 7.0.2, typescript-eslint 8.74.0 mới 1 ngày, vitest 5.1.1 mới 6 ngày, eslint 10.15.0 mới 11 ngày, prettier 3.10.1 mới 12 ngày, dependency-cruiser 18.9.0 mới 2 ngày)                                                                                                                                                                                                                                                                                                                   | M0 §3.2; ngày phát hành kiểm bằng `npm view <pkg> time`                           |
| 2026-11-24 | P0.1: dùng vitest 4.1.12 thay vì vitest 5 — vitest 5 yêu cầu Node ^22.12/24/26, mâu thuẫn M0 §13 (CI chạy Node 20 và 22); vitest 4.1.12 hỗ trợ Node ^20/22/24                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | M0 §13; `npm view vitest@5.1.0 engines`                                           |
| 2026-11-24 | P0.1: ESLint 10 không còn bundle `@eslint/js` (dòng 10.x không tồn tại; mới nhất là 9.39.5, không có peerDependencies) — thêm `@eslint/js@9.39.5` làm devDependency trực tiếp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Kiểm bằng `npm view @eslint/js` + đọc `eslint@10.14.0/package.json`               |
| 2026-11-24 | P0.1: Vitest 4 bỏ `defineWorkspace` (trả `undefined`) — `vitest.workspace.ts` export trực tiếp mảng project                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Kiểm bằng `node -e` trên `vitest/dist/config.js`                                  |
| 2026-11-24 | P0.1: Prettier mặc định tự chọn (spec không quy định style): singleQuote, trailingComma all, printWidth 100, semi, LF                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `.prettierrc`                                                                     |
| 2026-11-24 | P0.1: package `schemas/kernel/project/test-utils` chỉ có khung (`package.json` + `tsconfig.json` + `src/index.ts` chứa `export {};` + chú thích prompt nào điền) — chưa có logic nghiệp vụ; `apps/*` chỉ có `package.json` (tsconfig/src đến ở prompt của app). `turbo.json` đã tạo nhưng root scripts chưa gọi turbo (tránh chạy trùng/lặp) — turbo dùng từ P0.2 khi có script theo package                                                                                                                                                                                                                                                                                                                                                                                                                       | P0.1 prompt ("Không làm: logic nghiệp vụ"); M0 §3.1 "chỉ tạo package có nội dung" |
| 2026-11-24 | P0.1: CHƯA tạo script `dev/build/vcs/bench/test:e2e/docs:diagnostics` (chưa có code để chạy) — thêm ở prompt sở hữu: `vcs` P0.4, `bench` P0.3, `test:e2e` P0.6, `docs:diagnostics` P0.2, `dev/build` P0.5–P0.7. CI hiện chỉ có job `check` + `test` (ubuntu + windows × Node 22, bỏ Node 20 theo A16); job `e2e`/`bench`/`docs:diagnostics --check` thêm cùng prompt trên                                                                                                                                                                                                                                                                                                                                                                                                                                          | M0 §3.3, §13; OQ-008                                                              |
| 2026-11-24 | P0.1: **bỏ Node 20 khỏi CI** (quyết B của chủ sản phẩm): PR #8 CI đỏ ở job test Node 20 (ubuntu + windows) vì `dependency-cruiser@18.7.2` yêu cầu Node `^22\|\|^24\|\|>=26` (`ERR_PNPM_UNSUPPORTED_ENGINE`); job `check` và test Node 22 xanh. Ghi AMENDMENTS **A16** (thắng M0 §13), sửa `.github/workflows/ci.yml` ma trận `node: [22]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | AMENDMENTS A16; PR #8; CI run #17/#18                                             |
| 2026-11-24 | P0.1: làm theo mặc định D-002 (A: repo private, UNLICENSED, giữ `@vcs/*`) để viết `package.json` — chờ chủ sản phẩm quyết D-002 (ghi R-002, có quyền veto)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | OWNER-INBOX D-002, R-002                                                          |
| 2026-11-24 | P0.1 không có phần ngữ nghĩa thời gian (chưa có SimClock/TagDB) nên không có bảng timeline tính tay — golden timeline bắt đầu từ P0.3/P0.4 theo SKILL-testing-and-verification §2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | SKILL-testing-and-verification §2                                                 |
| 2026-11-24 | P0.2: ghim phiên bản đúng quy tắc ≥ 14 ngày (M0 §3.2): `zod@4.6.7` (2026-10-12), `yaml@2.9.1` (2026-09-11) vào `@vcs/schemas`; `fast-check@4.10.2` (2026-09-19) làm root devDependency. `fast-check@4.11.0` mới 3 ngày → loại                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | M0 §3.2; `npm view <pkg> time`                                                    |
| 2026-11-24 | P0.2: `TagCatalog` (M0 §6.5) đặt trong `@vcs/schemas` (`tags.ts`) để `@vcs/project` dùng trong `loadProject` mà không import `kernel` (graph §3.5 cấm project → kernel); `kernel` dùng lại ở P0.3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | M0 §6.5, §3.5; OQ-009                                                             |
| 2026-11-24 | P0.2: sửa lỗi rule `schemas-standalone` trong `.dependency-cruiser.cjs` (P0.1): rule cũ cấm schemas import **mọi** package kể cả chính nó → 12 vi phạm giả khi schemas có nhiều file; thêm `pathNot` cho phép import nội bộ, vẫn cấm import package khác. Thêm 2 test hồi quy vào `tests/tooling-gates.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | M0 §3.5; depcheck xanh                                                            |
| 2026-11-24 | P0.2: `docs:diagnostics` (M0 §4.1, §13) — script `scripts/gen-diagnostics.ts` (tsx) sinh `docs/diagnostics.md` (23 mã) từ `DiagnosticCatalog`, quét source tìm mã chưa đăng ký (trừ `*.test.ts`), hỗ trợ `--check`; thêm script root + bước CI vào job `check` (sau `depcheck`, không đổi ma trận Node); `docs/diagnostics.md` thêm vào `.prettierignore` (file sinh tự động, không format tay)                                                                                                                                                                                                                                                                                                                                                                                                                    | M0 §4.1, §13; OQ-008 (đóng phần diagnostics)                                      |
| 2026-11-24 | P0.2 — quyết định ngữ nghĩa: (a) khóa lạ phát hiện bằng descriptor `YamlShape` song song zod schema (zod v4 `z.object` strip khóa lạ, không báo được `unrecognized_keys`); PRJ-W001 kèm gợi ý Levenshtein ≤ 2; (b) zod v4 issue không có trường `input` — thông điệp thân thiện tra cứu giá trị từ object đã parse theo `issue.path`; (c) `schemaVersion` ≠ 1 không bị zod từ chối, `loadProject` gọi `migrateProject` (bảng M0 rỗng) rồi báo PRJ-E006; (d) hash project = sha256 của các dòng `${path}:${sha256}` đã sắp xếp; `hashText` strip BOM + CRLF→LF; (e) `SimState = IDLE \| RUNNING \| PAUSED` (M0 §8.2); `PROTOCOL_VERSION = 1`; (f) controller `external` bắt buộc `endpoint`                                                                                                                         | M0 §4–5, §6.5, §8.2, §9.2; OQ-010, OQ-011                                         |
| 2026-11-24 | P0.2 — số lượng test theo M0 §12.1: duration 33 (≥15), yaml 21 (≥20), project+tags 50 (≥35), loadProject+memoryFS+hashText 23 (≥15), protocol 12 (≥12); tổng 163 test / 13 file. 3 lỗi kỳ vọng test được sửa trong lúc chạy (dòng của khóa lạ lồng nhau, định dạng gợi ý, `stepMs=0` → PRJ-E007 chứ không phải E003) — implementation không đổi, đều có bằng chứng debug                                                                                                                                                                                                                                                                                                                                                                                                                                           | M0 §12.1                                                                          |
| 2026-11-24 | P0.2 — sửa lỗi CI PR #9 (nguyên nhân gốc): `packages/project/package.json` và root `package.json` chưa từng khai báo `@vcs/schemas` dù `load.ts` và `scripts/gen-diagnostics.ts` import nó; `pnpm-lock.yaml` có 0 dòng `@vcs/schemas`. Gate local xanh chỉ vì 7 symlink tay trong `node_modules/@vcs` (workaround EPERM P0.1) che mất lỗi. Sửa: thêm `"@vcs/schemas": "workspace:*"` vào cả hai `package.json`; sinh lại lockfile bằng `pnpm install` trong bản sao `/tmp/vcs-fix` (exit 0; lockfile có `link:packages/schemas` và `link:../schemas`); xóa symlink tay, đồng bộ `node_modules` thật về bản sao chính; chạy lại đủ gate ở cả hai nơi: 163/163 test, không còn ERR_MODULE_NOT_FOUND. Grep toàn repo: không còn import `@vcs/*` nào thiếu dependency                                                  | M0 §3.2, §13; OQ-012                                                              |
| 2026-11-24 | P0.3 đã xong local: `ManualClock`, `TagDB` (mảng song song theo handle, flush theo lô, validate + ownership, snapshot/restore/reset), `TagDbIoBus` + `IoPort`, `TraceHasher` (sha256 tăng dần, mã hóa §6.9), `TagError` ở kernel; `@vcs/test-utils` (`defineTags`/`makeTags`/`FakeClock`/`recordChanges`/`waitFor`); bench TagDB + script `pnpm bench` + job CI `bench` tay/nightly. Test mới 109: clock 13 (≥6), TagDB 47 (≥40), IoBus 16 (≥12), Hasher 10 (≥6), golden timeline 2, test-utils 21 — tổng 272 test / 19 file. `docs/diagnostics.md` không đổi (không thêm mã mới)                                                                                                                                                                                                                                  | M0 §6.1–6.5, 6.9, §7, §12; STATE §10                                              |
| 2026-11-24 | P0.3 — bench trên VM này (CPU chia sẻ): set/get 35,1M ops/s; flush 5000/0 đổi 0,17 µs; flush 1000 đổi + 1 sub 0,056 ms; heap −0,06 MB sau 10M thao tác — 4/4 PASS, không hạ ngưỡng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | M0 §12.4; `pnpm bench`                                                            |
| 2026-11-24 | P0.3 — script `test` thêm `NODE_OPTIONS=--expose-gc` (qua `cross-env`) để test không cấp phát dùng được `gc()` (SKILL-testing §9); đã kiểm chứng NODE_OPTIONS tới được vitest worker trên Linux; `bench` cũng dùng `--expose-gc`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | SKILL-testing-and-verification §9                                                 |
| 2026-11-24 | P0.3 — `flush()`: cập nhật baseline `lastFlushed` + reset `writes` TRƯỚC khi gọi subscriber, nên subscriber ném lỗi (lan truyền, OQ-015) cũng không làm change bị phát lại ở flush sau                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | M0 §6.2 quy tắc 3; OQ-015                                                         |
| 2026-11-24 | P0.3 — `namesHash` tính bằng sha256 trực tiếp bằng `node:crypto` trong kernel (không import `hashText` từ `@vcs/project` — đồ thị §3.5 cấm kernel → project); tên tag không chứa BOM/CRLF nên kết quả giống hệt `hashText` (OQ-018)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | M0 §3.5, §6.2; OQ-018                                                             |
| 2026-11-24 | P0.3 — 16 test đỏ ở lần chạy đầu đều là lỗi test (không phải lỗi implementation): ghi source `'plant'` vào tag owner `free`, và `set(h, i)` với `i` vượt khoảng Int trong test/bench heap — sửa test/bench, không sửa implementation; ghi lại để tránh lặp (xem OQ-012: phân biệt lỗi test và lỗi code)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | M0 §6.2; AGENTS §6                                                                |
| 2026-11-24 | P0.2 đã merge PR #9 (`f3d769a`, 37 file +3039/−35, 11 commit, CI 6/6 xanh) — `develop` đã có `packages/schemas/src/yaml.ts`, `packages/project/src/load.ts`, `docs/diagnostics.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | PR #9                                                                             |
| 2026-11-24 | P0.3 (kế hoạch §10): `TagError` định nghĩa ở `@vcs/kernel` (`errors.ts`, `code: TAG-E001\|E002\|E003`, message từ `DiagnosticCatalog`) — schemas chưa có class này (chỉ có `DurationError`); tag M/DB đưa vào `TagDB` → ném `Error` thường (lỗi lập trình, nêu tên tag + area + hướng lọc I/Q), không dùng sai mã TAG-E003                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | M0 §6.2; OQ-016                                                                   |
| 2026-11-24 | P0.3 (kế hoạch §10): `TraceHasher` băm sha256 tăng dần bằng `node:crypto` (tiền lệ `hashText` ở P0.2) thay vì `@noble/hashes` — kernel M0 chạy ở server Node; `@noble/hashes` chỉ cần khi kernel chạy trong trình duyệt (ngoài M0)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | M0 §6.9, §16                                                                      |
| 2026-11-24 | P0.3 (kế hoạch §10): `makeSim` + `FakeController` (M0 §7) dời sang P0.4 — cần `createSimulation`/`SimComponent` (§6.6–6.8) chưa có; hơn nữa `makeSim` theo §7 cần `memoryFS` (`@vcs/project`) nhưng rule `test-utils-deps` cấm test-utils import project — mâu thuẫn nội bộ spec, mặc định: `makeSim` nhận `ProjectModel` đã nạp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | M0 §7, §3.5; OQ-017                                                               |
| 2026-11-24 | P0.4 đã xong local: `SimComponent`/`ControllerAdapter` (+ khai báo `ControllerIntrospection`/`isIntrospectable`, cài thật ở P1.4), `SimulationOrchestrator` đúng thuật toán §6.7 (pha plant → controllers → gateways, `post()`/inbox snapshot, `throw`/`isolate`, async → SIM-E002, snapshot/restore), `createSimulation` + extension, `LoopbackController` + `demoExtension` (`@vcs/kernel/demo`), `Pacer` (công thức OQ-022), `makeSim` + `FakeController` (OQ-017), `apps/cli` (`version`/`validate`/`run`, exit 0/2/3) + script root `vcs`, `examples/hello-tags`, bench orchestrator. Test mới 96: Pacer 12 (≥10), Orchestrator 32 (≥30), Builder/extension 12 (≥10), Loopback 12 (≥8), CLI 20 (≥10), makeSim/FakeController 8 — tổng 368 test / 27 file. `docs/diagnostics.md` không đổi (không thêm mã mới) | M0 §6.6–6.8, 6.10, §8.1, §12.1–12.2; STATE §11                                    |
| 2026-11-24 | P0.4 — `commander@15.1.0` cho `@vcs/cli`: phát hành 2026-11-07 (17 ngày trước 2026-11-24), đạt quy tắc ≥ 14 ngày (M0 §3.2, kiểm bằng `npm view commander@15.1.0 time`); dependency mới duy nhất của P0.4; khai báo trong `apps/cli/package.json` trước khi chạy gate, lockfile sinh bằng `pnpm install` thật trong `/tmp/vcs-p04` (có `commander@15.1.0` + `link:` workspace)                                                                                                                                                                                                                                                                                                                                                                                                                                      | M0 §3.2; OQ-012                                                                   |
| 2026-11-24 | P0.4 — OQ-030: `createSimulation(project: ProjectModel, ...)` (§6.8) không thực thi được vì rule `kernel-deps` cấm kernel import project (cùng mâu thuẫn cho `makeSim` ở test-utils) — dùng interface cấu trúc `SimulationProject { config, tags, catalog, diagnostics }` định nghĩa trong `@vcs/kernel`; `ProjectModel` thỏa mãn cấu trúc nên caller truyền trực tiếp được. OQ-031: version CLI là hằng `VERSION = '0.1.0'` trong code, đồng bộ thủ công với `apps/cli/package.json`                                                                                                                                                                                                                                                                                                                              | M0 §6.8, §3.5; OQ-030, OQ-031                                                     |
| 2026-11-24 | P0.4 — bench orchestrator (M0 §12.4): 469 bước/s lúc đầu → tối ưu `LoopbackController.#scan` sang fast path `IoPort` (ghi ảnh output bằng `writeOutputsFrom`, vị trí tính trước ở init, không Record/`Object.entries`/lookup tên mỗi scan; ngữ nghĩa giữ nguyên, test cũ xanh) → **2 639 bước/s** (trung vị 5 mẫu, warm-up). Profile: khung orchestrator không controller 0,22 µs/bước (4,5M bước/s); `TagDB.set` ~60 ns; 2 400 set/bước = 144 µs sàn → tối đa ~7 000 bước/s với project này. Ngưỡng 100 000 không đạt được với project 5 000 tag + 2 400 rule — ghi số thật, không hạ ngưỡng, chờ quyết định tầng C                                                                                                                                                                                               | M0 §12.4; OQ-032                                                                  |
| 2026-11-24 | P0.4 — 6 test đỏ ở lần chạy đầu đều là lỗi test/kỳ vọng (không phải lỗi implementation): (1) counter wrap: init đọc giá trị từ `TagDef.initial` (đúng OQ-026), test ghi TagDB trước init — sửa test đặt `initial: 32767`; (2) T3: hook `beforeExternals` tồn tại qua các bước nên post lại C đè D — sửa test chỉ post C một lần; (3) restoreAll faulted: `stepCalls` khôi phục từ snapshot là 1, bước kế bị skip nên vẫn 1 — sửa kỳ vọng; (4) Pacer resume: thiếu `clock.set(600)` trước `start(100)` theo T7; (5) CSV: quên 9 lần đổi `LAMP_HEARTBEAT` (510 change, 511 dòng); (6) `--step-ms 5`: scan vẫn 10 ms nên `SCAN_CNT` = 500, không phải 1000. Implementation không đổi, đều có bằng chứng (CSV thật, bảng T7)                                                                                           | M0 §12.1; AGENTS §6                                                               |
| 2026-11-24 | P0.4 — bài học đồng bộ: `rsync` main → `/tmp` chép cả `pnpm-lock.yaml` cũ và đè mất lockfile mới vừa sinh bằng `pnpm install` trong `/tmp` (phát hiện khi `grep commander@15.1.0` = 0); từ nay sinh lockfile xong chép về ngay, các lần rsync sau phải `--exclude pnpm-lock.yaml`. Đồng bộ `node_modules` về bản chính phải gồm cả `node_modules` từng package (xem §0)                                                                                                                                                                                                                                                                                                                                                                                                                                            | OQ-007, OQ-012                                                                    |

| 2026-11-24 | PR #11 P0.4 đã mở vào `develop` (nhánh `m0/p0.4-orchestrator`, head `aa4e9ea`, 13 commit, 38 file +4268/−143; CI 6/6 xanh push + pull_request, bench skip tay/nightly) — CHƯA merge, chờ sửa OQ-032 | PR #11 |
| 2026-11-24 | OQ-032 — chủ sản phẩm quyết (b) định nghĩa lại project bench "rỗng" (5 000 tag, 4 controller, 2 rule loopback/controller) rồi (ii) I/O thưa cho LoopbackController (chỉ tag có rule) sau khi thử nghiệm 8 rule chứng minh nguyên nhân gốc không phải số rule: 8 rule vẫn chỉ 4 071–4 145 bước/s; `#scan` đọc/ghi toàn bộ ảnh I/O (~4 996 thao tác TagDB/bước ≈ 250 µs); controller 0 rule đạt 6 596 328 bước/s | OQ-032; AMENDMENTS A17 |
| 2026-11-24 | OQ-032 — sửa I/O thưa: `LoopbackController` nhận `TagDB` qua constructor (factory `demoExtension` truyền `ctx.tags` từ `BuildCtx` — không đổi interface spec §6.3/§6.6); `#scan` chỉ `get/set` theo handle của tag có rule; `init` vẫn dùng `IoPort` để đối chiếu tên → handle (một lần). Thay đổi duy nhất: output không có rule giữ nguyên giá trị hiện tại thay vì bị ghi đè về initial mỗi scan (giống PLC thật hơn); có test mới chứng minh. 8 điểm gọi `new LoopbackController` cập nhật (extension + loopback/builder/orchestrator test) | OQ-032, OQ-026; M0 §6.10 |
| 2026-11-24 | OQ-032 — `TagDB.flush()` chỉ duyệt danh sách dirty (O(dirty) thay vì O(n)): thêm `#dirtyList` (mảng tái dùng, xếp tại chỗ theo handle tăng dần, đúng M0 §6.4 quy tắc 3 "duyệt danh sách dirty"); `#applyWrite` thêm handle khi chuyển dirty, `#refreshDirty` (restore/reset) dựng lại danh sách. Ngữ nghĩa giữ nguyên (thứ tự handle, chỉ phát khi khác lần flush trước; property test chuỗi ghi/flush ngẫu nhiên vẫn xanh). Đo: flush 4 dirty/bước (5 000 tag) 13,79 → 0,42 µs; flush 1000 đổi + 1 sub 0,119 ms (≤ 1) | M0 §6.4 quy tắc 3; OQ-032 |
| 2026-11-24 | OQ-032 — bench sau sửa (trung vị 5 mẫu, warm-up, 5 lần chạy ở 2 bản sao): orchestrator **374 059–540 811 bước/s PASS** (ngưỡng ≥ 100 000, biên độ thấp nhất 3,7×); TagDB 4/4 PASS (set/get 51,7M ops/s; flush 5000/0 đổi 0,19 µs; flush 1000 đổi + 1 sub 0,119 ms; heap −0,04 MB). Tổng test 369/369 (27 file; Loopback 13, mới 1 test I/O thưa) | M0 §12.4; OQ-032 |
| 2026-11-24 | P0.5 — dependency mới (đều đạt quy tắc ≥ 14 ngày, cắt 2026-11-10): `fastify@5.12.8` (2026-11-02), `@fastify/websocket@11.3.7` (2026-11-04), `@fastify/static@10.1.10` (2026-11-04 — KHÔNG 10.1.12 ra 2026-11-19), `pino@10.4.0` (2026-10-02), `ws@8.22.2` devDep (2026-11-08 — KHÔNG 8.23.0 ra 2026-11-12), `tsup@9.0.0` (2026-10-14), `@types/ws@8.18.2` root devDep (2026-09-29; `ws` không kèm type, `@fastify/websocket` chỉ khai báo ở devDependencies). Lockfile sinh bằng `pnpm install` thật trong `/tmp/vcs-p05`, chép về ngay; `pnpm install --frozen-lockfile` CHẠY ĐƯỢC lần đầu ở `/tmp` (exit 0) | M0 §3.2; OQ-007, OQ-012 |
| 2026-11-24 | P0.5 — tsup ESM bundle vs `require` động: `yaml` làm `require('process')`, `avvio` (dep fastify) làm `require('events')` → esbuild `__require` shim không xử lý được builtin → CLI dist lỗi `Dynamic require of "process" is not supported`. Sửa: `external: ['yaml']` ở cả 2 config (CLI thêm `fastify`, `@fastify/websocket`, `@fastify/static`, `pino` — vì `@vcs/server` bundle vào CLI qua `noExternal` nên cả cây fastify bị kéo theo); khai báo các dep đó trực tiếp ở `apps/cli/package.json` để pnpm link vào `node_modules` cho runtime resolve từ `dist/` | M0 §8.2 |
| 2026-11-24 | P0.5 — main-guard trong `apps/server/src/index.ts` (`import.meta.url === pathToFileURL(process.argv[1]).href`) chạy nhầm khi server bị bundle vào CLI: `import.meta.url` là file dist của CLI nên guard tưởng CLI là server, chạy `main()` thêm lần nữa với argv CLI (`version` → exit 3, `không tìm thấy thư mục 'version'`). Sửa cấu trúc: `main()` tách ra `apps/server/src/main.ts`; `index.ts` chỉ export (không side-effect); dev script → `tsx watch src/main.ts`; tsup entry server → `['src/index.ts', 'src/main.ts']` (dist `index.js` thư viện + `main.js` chạy được). Ghi ADR hoãn sang P0.7 theo phạm vi plan | M0 §8.2 |
| 2026-11-24 | P0.5 — OQ-054 (tầng B): golden S1 dòng 6 trong plan sai — delta đúng là `[[0,true],[3,true],[6,20]]` (tính tay + probe service xác nhận: `BTN_START` vừa ghi lật F→T ở drain bước 11, `flush()` báo change, LWW giữ lại). OQ-055 (tầng C) ĐÃ QUYẾT 2026-11-24 (chủ sản phẩm chọn giữ cap 150 ms ở gate, ghi nhận kiểm 50 ms trên máy yên): drift `timeScale max` — máy yên p95 6–7 ms, max 6–10 ms (5 lần, ĐẠT 50 ms); bộ test đầy tải trên VM 1,5 CPU p95 57–74 ms trong khi baseline IDLE cùng lúc 35–48 ms (máy đóng góp phần lớn, server thêm ~10–20 ms). Gate test đo 1 s ở max, log số, assert cap p95 ≤ 150 ms (chỉ bắt vòng lặp kẹt) + stepCount tăng. Ngưỡng §12.4 KHÔNG đổi; ghi A18. OQ-056: CI Windows PR #12 đỏ test `message > 64 KB → đóng 1009` (thấy 1006, chỉ Windows) — nguyên nhân gốc ws `close()` gọi `socket.end()` ngay khi receiver lỗi quá tải (receiver.errorEmitted), frame 1009 đua với teardown; sửa bằng close(1009) tường minh trong `#onMessage` + `maxPayload` ws nâng 1 MB (chỉ chống phình bộ nhớ); test không đổi kỳ vọng, thêm test biên đúng 64 KB không bị đóng; chờ CI Windows xanh xác nhận | OQ-054, OQ-055; M0 §12.4; A18 |
| 2026-11-24 | P0.5 — xong local: `apps/server` (`SimulationService`, `WsHub`, REST, config, `SERVER_EXTENSIONS`, `VERSION = '0.1.0'`) + `vcs serve` (exit 3/2/0) + script root `dev`/`build` (tsup). Test mới 51 (config 12, sim-service 11, ws 22, serve 6) — tổng **420/420, 31 file**. Gate xanh cả bản sao `/tmp/vcs-p05` (install thật, frozen-lockfile exit 0) lẫn bản chính: lint 0 lỗi, typecheck sạch, depcheck no violations (57/101 ở `/tmp`, 61/115 ở bản chính — lệch do cruise cả `dist/`), review:cheats SẠCH (82 file), diagnostics --check khớp (24 mã, +WS-E003). Bench guard: TagDB 4/4 PASS, orchestrator 514 972 bước/s bản chính / 507 739 `/tmp` | M0 §8.2, §12.4; STATE §12 |
| 2026-11-24 | P0.6 đã merge PR #13 (`471a2ec`, 2026-11-24 16:48 +07, CI 8/8 xanh — xác minh qua MCP read: merged true, merged_at 2026-11-24T09:48:05Z) — `develop` hiện chứa web + e2e; nhánh plan P0.7 `m0/p0.7-docs` tách từ `d893736` (= nội dung `develop` sau merge) | PR #13 |
| 2026-11-24 | P0.7 plan §14: 7 ADR (0001–0006 theo M0 §11 + 0007 main-guard hoãn từ P0.5 — OQ-071); bằng chứng §15.1 lấy theo A16, không sửa chữ spec (OQ-072); baseline bench là `bench/baseline.json` được commit, `results.json` vẫn gitignore (OQ-073); §15.5 đường async = `stepOnceAsync` + `SIM-E002` đã có từ P0.4 (T6), C1 là P0.8; §15.6 cần ghim giá trị hash; coverage §13 chưa bật | OQ-071, OQ-072, OQ-073; M0 §11, §13, §15 |
| 2026-11-27 | D-003 — chủ sản phẩm quyết A: KHÔNG đưa dữ liệu thật vào công cụ AI / repo; chỉ dữ liệu ẩn danh ở `fixtures-real/` (đã .gitignore) hoặc kho riêng. Áp dụng X-003…X-008. Không đổi spec (AMENDMENTS E8 đã ghi nguyên tắc này). | OWNER-INBOX D-003; AMENDMENTS E8 |
| 2026-11-27 | D-007 — chủ sản phẩm quyết A (mkcert): HTTPS cho LAN bằng mkcert; việc tiếp theo (riêng sau P0.9): `mkcert -install` trên máy chủ, tạo cert cho tên-máy/IP-LAN, server đọc `VCS_TLS_CERT`/`VCS_TLS_KEY` khi cấu hình, cài CA root lên từng tablet; mặc định vẫn HTTP + bind `127.0.0.1`. | OWNER-INBOX D-007; ADR-0009 |
| 2026-11-27 | D-002 — chủ sản phẩm quyết A: giữ repo private, proprietary/UNLICENSED, tên gói `@vcs/*`; `package.json` không đổi, không thêm file LICENSE. R-002 (P0.1 làm theo mặc định A) nay được chốt chính thức. | OWNER-INBOX D-002 |
| 2026-11-27 | D-006 — chủ sản phẩm quyết A: giữ nguyên 3 mã lỗi (U001/T001/P002); chỉ sửa 1 câu chữ M1 §16.5 cho đúng thực tế (SCR chỉ đổi tài liệu, không sửa code/parser/test). Ghi AMENDMENTS **D9**. | OWNER-INBOX D-006; AMENDMENTS D9; M1 §16.5 |
| 2026-11-27 | D-009 — chủ sản phẩm quyết A: sửa OQ-125 theo bằng chứng TIA — `resolveDb` layout IN_OUT top-level theo kích thước tự nhiên + hiện field (đọc được như field thường); sửa M1 §3.5 + AMENDMENTS (SCR OQ-399); cập nhật test ghim slot/T005. Bảng P không đổi. | OWNER-INBOX D-009; OQ-399; M1 §3.5 |
| 2026-11-27 | D-010 — chủ sản phẩm quyết A: probe thêm 1 FB đa kiểu trên TIA (FB_Probe: DInt/Real/LReal/Array/UDT/nhiều Bool) để chốt quy tắc căn tổng quát rồi mới viết lại §3.4/defs + golden (SCR OQ-400); hướng dẫn probe ở `docs/verify-owner-guide.md`. | OWNER-INBOX D-010; OQ-400 |

## 5. Đang chờ chủ sản phẩm

Chỉ liệt kê **ID** (chi tiết ở `docs/OWNER-INBOX.md`; câu hỏi/ giả định ở `docs/open-questions.md`):

- Chặn tiến độ: T-002, T-003 (nên làm sớm, quyết định khả thi M5); D-001/D-004 đã xong (D-001 rule `main` đã tạo, not enforced — free plan, chấp nhận; D-004 server Node); D-003/D-007 đã quyết 2026-11-27 (D-003 A, D-007 A mkcert); D-002/D-006 đã quyết A 2026-11-27; D-009/D-010 đã quyết A 2026-11-27 (D-009 triển khai phase nhỏ; D-010 chờ anh probe FB_Probe); OQ-161 đã đóng 2026-11-27 (IN_OUT lồng kích thước tự nhiên, code đúng không đổi)
- Không còn mục chặn P0.6 (OQ-062 đã quyết 2026-11-24, A19).
- Không chặn (duyệt sau): D-005, S-001, S-002, S-003, R-001, R-002; OQ-006, OQ-007, OQ-009, OQ-010, OQ-011, OQ-012, OQ-013, OQ-014, OQ-015, OQ-016, OQ-017, OQ-018, OQ-019, OQ-020, OQ-021, OQ-022, OQ-023, OQ-024, OQ-025, OQ-026, OQ-027, OQ-028, OQ-029, OQ-030, OQ-031, OQ-033, OQ-034, OQ-035, OQ-036, OQ-037, OQ-038, OQ-039, OQ-040, OQ-041, OQ-042, OQ-043, OQ-044, OQ-045, OQ-046, OQ-047, OQ-048, OQ-049, OQ-050, OQ-051, OQ-052, OQ-053, OQ-054, OQ-057, OQ-058, OQ-059, OQ-060, OQ-061, OQ-063, OQ-064, OQ-065, OQ-066, OQ-067, OQ-068, OQ-069, OQ-070, OQ-071, OQ-072, OQ-073 (mở, xem `docs/open-questions.md`)

## 6. Dữ liệu/môi trường cần có (🔑) và tình trạng

| Cần                                         | Cho prompt | Tình trạng                                                                                                                                                                                                                                   |
| ------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repo + CI                                   | P0.6       | ✔ P0.6 xong local (gate xanh cả 2 nơi, vitest 438/438, e2e 5/5 local; bench guard PASS — TagDB 4/4, orchestrator 513 310 bước/s bản chính / 494 731 `/tmp`) — mở PR qua UI lên `develop`, chờ CI (check + test + job `e2e` mới), merge khi xanh. `pnpm install --frozen-lockfile` CHẠY ĐƯỢC trong `/tmp` (exit 0, OQ-007 một phần xong — trong `~/workspace/vcs` vẫn EPERM). Playwright Chromium cài được trong VM: `~/.cache/ms-playwright/` có `chromium-1254` + `chromium_headless_shell-1254` + `ffmpeg-1013`; lưu ý: `/tmp` là tmpfs 512M, cài Chromium phải đặt `TMPDIR=/home/hatch/.cache/pw-tmp` (tải ~198 MiB qua proxy chậm 0,7–2,5 MiB/s, 2 lần lỗi trước khi đổi TMPDIR); giết server thừa theo PID (không `pkill -f` — pattern trùng shell tự giết mình) |
| I/O list thật ẩn danh + quy ước tên         | P2.7       | ☐ (X-003)                                                                                                                                                                                                                                    |
| C&E thật ẩn danh + biểu mẫu FAT             | P3.4–P3.5  | ☐ (X-004)                                                                                                                                                                                                                                    |
| SCADA đích + node id                        | P4.4       | ☐ (X-005)                                                                                                                                                                                                                                    |
| Windows + TIA + PLCSIM Advanced + giấy phép | P5.4, P5.6 | ☐ (X-006, T-002/T-003)                                                                                                                                                                                                                       |
| ≥ 10 file SimaticML thật + XSD              | P5.7       | ☐ (X-007)                                                                                                                                                                                                                                    |
| Dự án VCS_Conformance                       | P5.9       | ☐ (X-008)                                                                                                                                                                                                                                    |
| Khảo sát độ phủ SCL thật (Spike S1)         | trước P1.2 | ☐ (X-002) — P1.2 KHÔNG chờ (làm theo EBNF §4.2; S1 chạy khi có mã thật, xem §17 OQ-105) |

## 7. Rủi ro đang theo dõi

| Rủi ro                                                        | Mức | Giảm thiểu                                                                  | Người theo dõi            |
| ------------------------------------------------------------- | --- | --------------------------------------------------------------------------- | ------------------------- |
| Soft-PLC tự viết không tương đương PLC thật                   | C   | Chỉ conformance trên PLCSIM (M5 §10, ≥10/14 thí nghiệm) mới chứng minh được | AI + chủ sản phẩm (T-002) |
| Chưa có dữ liệu thật nào (X-001…X-008)                        | C   | Fixture tổng hợp trước; dữ liệu thật ẩn danh khi có                         | Chủ sản phẩm              |
| Môi trường Windows đã chứng minh một phần (S6, T-001 xong 2026-11-24: `pnpm test` 439/439) — còn thiếu e2e + .NET/Playwright trên máy thật | B/C | Gộp vào gate Windows M1 (verify-owner-guide §4) khi anh chạy | Chủ sản phẩm      |
| Hiệu năng OPC UA 2.000 monitored item @100 ms chưa có số liệu | B   | Bench S4 trước P4.4; không đạt → push (ADR)                                 | AI                        |
| Scope creep + sai im lặng                                     | A   | Gate + review:cheats + reviewer độc lập mỗi PR                              | AI                        |

## 8. Ký duyệt milestone

| Milestone | Gói nghiệm thu        | Ngày ký | Người ký | Ghi chú |
| --------- | --------------------- | ------- | -------- | ------- |
| M0        | docs/acceptance/M0.md | 2026-11-24 | Tiến | 12/12 §15 ĐẠT (G0, PR #15 `b7e764e`); probe bổ sung 3/3 PASS; Windows: demo OK, hash trùng, `pnpm test` 439/439 sau fix OQ-074 (PR #16 `cda44d3`); D-001 rule `main` đã tạo (not enforced — free plan, chấp nhận), D-004 server Node (A) |
| M1        | docs/acceptance/M1.md | 2026-11-25 | Tiến | 9/9 §16 ĐẠT (G1, PR #27 `85ab770`); probe bổ sung 4/4 PASS (demo A–D 24/24, 5 lỗi vị trí chính xác, STRING→U001/POINTER→T001, snapshot/restore giống hệt); §16.5 và OQ-161 chưa quyết — giữ mặc định hiện tại, quyết sau (OQ-161 trước M2 nếu chạm FB lồng có IN_OUT); hướng dẫn kiểm chứng: `docs/verify-owner-guide.md` |
| M2        | docs/acceptance/M2.md | 2026-11-30 | Tiến | 9/9 §14 ĐẠT (G2, PR #43 `6ae8775` + X-003 đo 199/199 trên file signal_list_v2.xlsx, nhánh m2/g2-x003-measure `a99d2dc`); R-010 đã duyệt (chấp nhận); §14 #4 đo trên dữ liệu thật, không còn UNVERIFIED; còn mở (không chặn ký): probe FB_Probe (D-010), VERIFY §14, T-002/T-003 |
| M3        | docs/acceptance/M3.md |         |          |         |
| M4        | docs/acceptance/M4.md |         |          |         |
| M5        | docs/acceptance/M5.md |         |          |         |

## 9. Ghi chú (10 dòng — đọc & nội hóa, 2026-11-24)

Cốt lõi: VCS là nền tảng web mô phỏng điều khiển công nghiệp trước commissioning, local-first, TypeScript monorepo + .NET Windows; bất biến lõi là sim time nguyên ms, plant trước controller, tất định theo seed, mọi lỗi đều có mã + vị trí, sai im lặng là lỗi nghiêm trọng nhất.
Rủi ro 1 (C): Soft-PLC tự viết không tương đương PLC thật — chỉ conformance trên PLCSIM (M5 §10, ≥10/14 thí nghiệm) mới chứng minh được, chưa có môi trường/dữ liệu để chạy.
Rủi ro 2 (C): Chưa có dữ liệu thật nào (X-001…X-008: I/O list, C&E, SimaticML, SCADA, TIA/PLCSIM) — nghiệm thu M2–M5 phụ thuộc trực tiếp vào chúng, fixture tổng hợp chỉ là xấp xỉ.
Rủi ro 3 (B/C): Môi trường Windows chưa được chứng minh (S6; VM này không có pnpm/.NET, gh chưa login) — P0.1 và CI Windows có thể chặn ngay từ đầu.
Rủi ro 4 (B): Hiệu năng OPC UA 2.000 monitored item @100 ms (E3/S4) chưa có số liệu — nếu pull không đạt phải đổi sang push, ảnh hưởng M4 §7.4.
Rủi ro 5 (A): Scope creep + sai im lặng — 6 milestone, 50 prompt, nhiều đầu ra "sẽ tạo sau" (semantics.md, facts/, acceptance/) dễ trôi nếu thiếu gate + review:cheats + reviewer độc lập mỗi PR.
Mơ hồ 1 (C): PRD §9 dùng M1–M8 cho lĩnh vực chức năng, trùng số milestone M0–M5 — SCR-001 đề xuất đổi thành F1–F8.
Mơ hồ 2 (B) + 3 (B): Số golden M1: PRD §13 ≥60 vs M1 §16 ≥80; thời lượng M0: PRD 1–2 tuần vs M0 spec 4–6 ngày — SCR-002/SCR-003, mặc định lấy spec chi tiết làm chuẩn.
Mơ hồ 4 (A): Tham chiếu gãy `M0 §17.4` (2 lần) và ký hiệu `AGENTS §9.7` — sửa cơ học thành `M0 §17 mục 4` / `§9 mục 7`; ví dụ `D-007` dùng ID quyết định chưa tồn tại.
Mơ hồ 5 (C): Worker vs server (E6/D-004, mặc định server Node, Worker chỉ là tùy chọn sau) — chờ quyết định của chủ sản phẩm, không chặn P0.1–P0.7.

## 10. Kế hoạch P0.3 — @vcs/kernel dữ liệu + @vcs/test-utils (plan-first, 2026-11-24)

**Phạm vi (M0 §6.1–6.5, 6.9, 7; PROMPTS P0.3):** `ManualClock`, `TagDB`, `TagCatalog` (dùng lại `createTagCatalog` ở `@vcs/schemas`, OQ-009 — không viết lại), `TagDbIoBus` + `IoPort`, `TraceHasher`, `@vcs/test-utils`. **Không làm:** orchestrator/builder/Pacer/LoopbackController (§6.6–6.8, 6.10 → P0.4), server/CLI/web, mã chẩn đoán mới (SIM/TAG đã đủ trong catalog: SIM-W001, SIM-E001…E003, TAG-E001…E003 — `docs/diagnostics.md` không đổi).

**File (mới/sửa):**

| File                                               | Nội dung                                                                                                                                                                                                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/kernel/src/clock.ts`                     | `SimClock`, `ManualClock` (nowMs/advance/reset/snapshot/restore; `advance(dt≤0` hoặc không nguyên → `RangeError`)                                                                                                                               |
| `packages/kernel/src/errors.ts`                    | `TagError extends Error { code: 'TAG-E001'\|'TAG-E002'\|'TAG-E003' }`, message từ `DiagnosticCatalog` (OQ-016)                                                                                                                                  |
| `packages/kernel/src/tags.ts`                      | `TagDB` + `TagHandle/TagMeta/Tag/TagChange/TagDBSnapshot/TagSource/Quality` (dùng lại `TagOwner/DataType/IoArea/SignalKind/TagDef/TagValue/Unsub` từ `@vcs/schemas`); `TagMeta.scaling` lấy kiểu `Scaling` của schemas (dòng spec §6.2 viết dở) |
| `packages/kernel/src/iobus.ts`                     | `IoBus`, `IoPort`, `TagDbIoBus` (input = tag `I` của controller, output = tag `Q`, thứ tự handle; `writeOutputs` source `'plc'`)                                                                                                                |
| `packages/kernel/src/hasher.ts`                    | `TraceHasher` (subscribe `'*'`, sha256 tăng dần bằng `node:crypto`, mã hóa §6.9)                                                                                                                                                                |
| `packages/kernel/src/index.ts`                     | export JIT toàn bộ trên                                                                                                                                                                                                                         |
| `packages/kernel/package.json`                     | thêm `dependencies: { "@vcs/schemas": "workspace:*" }` (bài học OQ-012: khai báo trước khi chạy gate)                                                                                                                                           |
| `packages/test-utils/src/tags.ts`                  | `makeTags(defs?)`, `defineTags(shorthand)` (vd `'IN_A:Bool:I:%I0.0'`)                                                                                                                                                                           |
| `packages/test-utils/src/clock.ts`                 | `FakeClock` (trên `ManualClock` + `set(ms)` để nhảy thời gian trong test)                                                                                                                                                                       |
| `packages/test-utils/src/record.ts`                | `recordChanges(tags)` → `{ changes, dispose }`                                                                                                                                                                                                  |
| `packages/test-utils/src/wait.ts`                  | `waitFor(...)` (chỉ dùng cho đường async P0.4+; test P0.3 không chờ wall time)                                                                                                                                                                  |
| `packages/test-utils/src/index.ts`                 | export JIT; `package.json` thêm deps `@vcs/schemas` + `@vcs/kernel` (`workspace:*`)                                                                                                                                                             |
| `bench/tagdb.bench.ts` + script root `bench` (tsx) | bench TagDB theo §12.4; ghi `bench/results.json` (file sinh tự động, thêm vào `.gitignore`, **không** commit ở P0.3 — baseline commit ở P0.7)                                                                                                   |
| `pnpm-lock.yaml`                                   | sinh lại bằng `pnpm install` thật trong bản sao `/tmp` (OQ-007), kiểm lockfile có `link:` cho kernel/test-utils; **không** symlink tay; kiểm `node_modules/@vcs` chỉ có link do pnpm tạo                                                        |
| `.github/workflows/ci.yml`                         | job `bench` chạy tay/nightly (M0 §13, OQ-008): chạy `pnpm bench`, upload artifact `bench/results.json`; so sánh hồi quy > 20% → cảnh báo CI dời sang P0.7 (chưa có baseline)                                                                    |

**Thiết kế nhỏ nhất:** TagDB lưu mảng song song theo handle (values/quality/ts/source + `lastFlushed` + dirty-set không trùng); `get/set` không cấp phát; `flush()` chỉ cấp phát mảng `TagChange[]` khi có subscriber và có thay đổi; `snapshot()` JSON-serializable, `namesHash = hashText(tên nối '\n')` (OQ-018); sau `restore`/`reset`, `flush()` phát thay đổi so với giá trị flush cuối (baseline giữ nguyên). `TagDBOptions` mặc định cả hai `true`; bench/production truyền tường minh `false` (OQ-014). Subscriber `flush()` ném lỗi → lan truyền, không nuốt (OQ-015). **Đã loại:** (1) lưu TagDB bằng `Map<string, Tag>` — chậm hơn và cấp phát ở đường nóng; (2) `TagError` đặt ở `@vcs/schemas` — schemas là dữ liệu thuần, lỗi runtime thuộc kernel (OQ-016).

**Bảng timeline tính tay (golden cho test P0.3; nguồn: M0 §6.2 + AGENTS §4; chưa có orchestrator nên driver thủ công: plant ghi → controller qua IoBus → `flush()` → `advance(10)`):**

- Tag (thứ tự = handle): h0 `BTN_START` Bool I DI `false` (owner `free`); h1 `SENSOR` Bool I DI `false` (owner `free` → `setOwner(h,'plant')` như M2 gán thiết bị); h2 `LAMP_RUN` Bool Q DO `false` (owner `controller`); h3 `CNT` Int Q AO `0` (owner `controller`). `stepMs = plcScanMs = 10` (mặc định D2). Subscriber `'*'` ghi mọi `TagChange`.

| Bước | T     | Plant ghi (source `'plant'`)                                                                                     | Controller qua IoBus (source `'plc'`)                                                | `flush()` phát (thứ tự handle tăng dần)                                | T sau |
| ---- | ----- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ----- |
| 1    | 0     | `SENSOR` false→true                                                                                              | đọc `{BTN:false, SENSOR:true}` → `LAMP_RUN=true`, `CNT=1`                            | h1 false→true (writes 1); h2 false→true (1); h3 0→1 (1)                | 10    |
| 2    | 10    | —                                                                                                                | `LAMP_RUN=true` (ghi lại), `CNT=2`                                                   | h3 1→2 (1); h2 true→true **không phát**                                | 20    |
| 3    | 20    | `SENSOR`=false rồi true (2 lần ghi)                                                                              | đọc `SENSOR=true` → `LAMP_RUN=true`, `CNT=3`                                         | h3 2→3 (1); h1 true→true **không phát dù writes=2**; h2 **không phát** | 30    |
| 4    | 30    | `SENSOR` true→false                                                                                              | `LAMP_RUN=false`, `CNT=4`                                                            | h1 true→false; h2 true→false; h3 3→4 (mỗi writes 1)                    | 40    |
| 5a   | 40    | snapshot: clock=40, values `[F,F,F,4]`; chạy 2 bước: T=40 `CNT=5`, T=50 `CNT=6`                                  | flush phát h3 4→5, 5→6                                                               | T=60                                                                   |
| 5b   | 60→40 | `restore(snapshot)` → clock=40, `CNT=4`; `flush()` phát h3 6→4 (ts=30 đã lưu, source `'plc'`, writes=0 — OQ-019) | `hasher.reset()` rồi chạy lại T=40 `CNT=5`, T=50 `CNT=6` → hash **giống hệt** lần 5a | 60                                                                     |

- Đối chiếu spec: plant ghi ở bước T, PLC đọc đúng giá trị plant của cùng bước T (bước 1: `SENSOR=true` → `LAMP_RUN=true` ngay T=0) — khớp AGENTS §4 "plant trước controller". Không phát hiện mâu thuẫn spec ở bảng này. Chú ý: `hasher.reset()` sau restore là bắt buộc — nếu không, lần phát h3 6→4 sau restore sẽ lọt vào luồng băm và hai lần chạy không cùng hash (quy trình §12.2).
- Mã hóa `TraceHasher` mẫu: change đầu tiên (T=0, h1, `true`) = `simTime uint64 BE (0)` | `handle uint32 BE (1)` | `0x01`; sha256 hex của luồng byte nối tiếp.

**Ownership — `checkWrite` (M0 §6.2 quy tắc 6; mặc định D5):**

| Tag                             | Owner        | `plant` | `plc`  | `test` | `hmi`  | `system` |
| ------------------------------- | ------------ | ------- | ------ | ------ | ------ | -------- |
| `SENSOR` (sau `setOwner` plant) | `plant`      | ok      | denied | denied | denied | ok       |
| `LAMP_RUN` / `CNT`              | `controller` | denied  | ok     | denied | denied | ok       |
| `BTN_START`                     | `free`       | denied  | denied | ok     | ok     | ok       |

**Validate — ví dụ số (M0 §6.2 quy tắc 5):** `CNT` Int: `32767` ok, `32768` → `TAG-E001`, `1.5` → `TAG-E001`; Bool ghi `1` → `TAG-E001`; Real chấp nhận mọi số kể cả NaN/±Infinity; Time phải nguyên. `ts` của tag = `clock.nowMs()` lúc ghi.

**Test (M0 §12.1–12.2; gate P0.3: ≥ 60 test):** `ManualClock` ≥ 6; `TagDB` ≥ 40 (handle, validate, ownership, flush gom lô, quay về cũ, thứ tự, snapshot/restore, reset, không cấp phát); `TagDbIoBus` + `IoPort` ≥ 12; `TraceHasher` ≥ 6; test-utils helpers ~6 (defineTags/makeTags/recordChanges); **mục tiêu ≥ 70**. Property (fast-check, seed cố định): chuỗi ghi/flush ngẫu nhiên so với mô hình tham chiếu đơn giản; `restore(snapshot())` là phép đồng nhất; hai lần chạy + restore giữa chừng ⇒ hash giống hệt. Bảng timeline trên thành test golden (không sửa bảng cho khớp code — SKILL-testing-and-verification §2). Vitest: root config đã include `packages/*/src/**/*.test.ts` nên không cần thêm workspace project. Không cấp phát: đo heap sau 10 triệu `set/get` (tăng < 1 MB).

**Bench (M0 §12.4; gate P0.3):** `TagDB.set/get` ≥ 10 triệu thao tác/giây; `flush()` 5.000 tag/0 thay đổi ≤ 50 µs; `flush()` 1.000 thay đổi + 1 subscriber ≤ 1 ms. Bench orchestrator (≥ 100.000 bước/giây) thuộc P0.4, không làm ở đây.

**Rủi ro + cách kiểm:** (1) Hiệu năng không đạt trên VM này (CPU chia sẻ) → đo bằng `pnpm bench` có warm-up, nhiều lần đo; nếu sát ngưỡng, ghi số thật vào STATE, không hạ ngưỡng (hạ ngưỡng là tầng C). (2) Lỗi khai báo dependency lặp lại kiểu PR #9 → kiểm `node_modules/@vcs` chỉ có link pnpm + gate chạy trên bản sao `/tmp` cài thật. (3) `flush()` phát sau restore làm lệch hash nếu quên `reset()` → test tất định bắt đúng quy trình trên.

**Ngoài phạm vi:** orchestrator/builder/Pacer/LoopbackController/CLI (P0.4), `makeSim` + `FakeController` (dời P0.4, OQ-017), `semantics.md`/ADR (P0.7), sửa package khác (trừ `package.json` root + `ci.yml` + `.gitignore` đã nêu, có lý do).

## 11. Kế hoạch P0.4 — Orchestrator + builder + demo controller + CLI (plan-first, 2026-11-24)

**Phạm vi (M0 §6.6–6.8, 6.10, 8.1, 12.2; PROMPTS P0.4; AMENDMENTS A1, A2, A6, D1, D4):** `SimComponent`/`ControllerAdapter` (+ `ControllerIntrospection`/`isIntrospectable` — chỉ khai báo interface + hàm kiểm, cài đặt thật ở P1.4, D3), `SimulationOrchestrator` đúng thuật toán §6.7, builder + extension (`createSimulation`), `LoopbackController` + `demoExtension` (`@vcs/kernel/demo`), `Pacer`, `makeSim` + `FakeController` (OQ-017 — dời từ P0.3), `apps/cli` (`version`/`validate`/`run`, khung `commands/*.ts` theo A14) + script root `vcs` (M0 §3.3, OQ-008 — **thuộc P0.4**), `examples/hello-tags`, bench orchestrator (§12.4). **Không làm:** `vcs serve` (cần server, → P0.5); server/web (P0.5/P0.6); mã chẩn đoán mới — SIM-E001/E002/E003, SIM-W001 đã có trong catalog, `docs/diagnostics.md` không đổi; `semantics.md`/ADR (P0.7).

**Thiết kế nhỏ nhất:** orchestrator giữ 3 danh sách component theo pha (thứ tự đăng ký) + inbox (hàng đợi lệnh) + hook + listener sự kiện; `stepOnce()` theo đúng pseudocode §6.7 (không timer, không `Date.now`/`Math.random` — mọi thời gian từ `SimClock`); `stepOnceAsync()` giống hệt nhưng `await` từng component tuần tự; `createSimulation` theo đúng 5 bước §6.8 (factory key: builtin → `` `builtin:${vendor}` ``, external → `` `external:${adapter}` ``; `ControllerConfig.tags` = mọi tag của controller đó từ `TagCatalog`, kể cả M/DB — TagDB chỉ nhận I/Q). `Pacer` thuần tính toán từ hàm `now()` tiêm vào (không gọi `performance.now` trực tiếp; công thức mặc định ở OQ-022). Loopback giữ trạng thái tối thiểu (`scanCount`, `lastScanSimMs`, `blinkNext[]`, `accMs`) + đọc/ghi qua `IoBus`/`IoPort`. CLI mỏng: mỗi lệnh một file, gọi thẳng `loadProject`/`createSimulation`/`TraceHasher`, in bằng `formatDiagnostic` (đã có ở schemas).

**File (mới/sửa):**

| File                                                                                                           | Nội dung                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/kernel/src/component.ts`                                                                             | `SimComponent`, `ControllerAdapter`, `ControllerConfig`, `ControllerDiagnostics`, `ControllerIntrospection`, `isIntrospectable`, `StepResult`                                                      |
| `packages/kernel/src/errors.ts`                                                                                | thêm `SimComponentError { id, phase, simTimeMs, cause }`, `ProjectInvalidError { diagnostics }` (OQ-020)                                                                                           |
| `packages/kernel/src/orchestrator.ts`                                                                          | `Phase`, `StepHooks`, `ExternalCommand`, `OrchestratorOptions`, `SimSnapshot`, `SimEvents`, `SimulationOrchestrator`                                                                               |
| `packages/kernel/src/builder.ts`                                                                               | `ControllerKey`, `ControllerFactory`, `BuildCtx`, `SimulationExtension`, `SimulationBundle`, `createSimulation`                                                                                    |
| `packages/kernel/src/pacer.ts`                                                                                 | `PacerOptions`, `Pacer` (công thức OQ-022)                                                                                                                                                         |
| `packages/kernel/src/demo/loopback.ts`                                                                         | `LoopbackController` (config `loopback`/`blink`/`counter`, OQ-026)                                                                                                                                 |
| `packages/kernel/src/demo/extension.ts`                                                                        | `demoExtension` (id `'demo'`, đăng ký `builtin:demo`)                                                                                                                                              |
| `packages/kernel/src/demo/index.ts`                                                                            | export subpath `@vcs/kernel/demo`                                                                                                                                                                  |
| `packages/kernel/package.json`                                                                                 | thêm export `"./demo": "./src/demo/index.ts"`                                                                                                                                                      |
| `packages/kernel/src/index.ts`                                                                                 | export component/orchestrator/builder/pacer/errors mới (không export demo — subpath riêng)                                                                                                         |
| `packages/kernel/src/{orchestrator,builder,pacer}.test.ts`, `packages/kernel/src/demo/loopback.test.ts`        | test theo §12.1 + golden T1–T8                                                                                                                                                                     |
| `packages/test-utils/src/sim.ts`                                                                               | `makeSim(project: ProjectModel, opts?)`, `FakeController` (OQ-028)                                                                                                                                 |
| `packages/test-utils/src/index.ts`                                                                             | export `makeSim`/`FakeController` (không thêm dependency — không import `@vcs/project`, OQ-017)                                                                                                    |
| `apps/cli/src/index.ts`, `apps/cli/src/commands/{index,version,validate,run}.ts`, `apps/cli/src/extensions.ts` | entry commander + 3 lệnh + danh sách extension `[demoExtension]` (một chỗ, §6.8)                                                                                                                   |
| `apps/cli/src/commands/*.test.ts`                                                                              | test CLI ≥ 10 (§12.1): gọi hàm lệnh trực tiếp (trả exit code), 2 test spawn `pnpm vcs` thật                                                                                                        |
| `apps/cli/package.json`, `apps/cli/tsconfig.json`                                                              | deps `@vcs/kernel` + `@vcs/project` + `@vcs/schemas` (`workspace:*`), `commander@15.1.0` (phát hành 2026-11-07, ≥ 14 ngày ✓, A14); tsconfig mới (apps/cli hiện chỉ có package.json)                |
| `package.json` (root)                                                                                          | thêm script `"vcs": "tsx apps/cli/src/index.ts"` + dep `@vcs/project: workspace:*` (bench orchestrator nạp project qua `loadProject`)                                                              |
| `examples/hello-tags/vcs.project.yaml`, `examples/hello-tags/tags/tags.yaml`                                   | theo M0 §10 nguyên văn (≈ 12 tag; M/DB chỉ để kiểm `TagCatalog`, không vào TagDB)                                                                                                                  |
| `scripts/gen-bench-project.ts`, `bench/orchestrator.bench.ts`                                                  | sinh `bench/project-5000` (5 000 tag, 4 controller demo, không commit) + bench orchestrator ≥ 100 000 bước/s (§12.4); script root `bench` chạy cả 2 bench; `.gitignore` thêm `bench/project-5000/` |
| `pnpm-lock.yaml`                                                                                               | sinh lại bằng `pnpm install` thật trong bản sao `/tmp` (OQ-007), kiểm lockfile có `link:` cho kernel/cli/commander; **không** symlink tay                                                          |
| `docs/STATE.md`, `docs/open-questions.md`                                                                      | kế hoạch này + OQ-020…OQ-029                                                                                                                                                                       |

**Test (M0 §12.1–12.2; P0.4 mới ≥ 68):** `Pacer` ≥ 10 (đồng hồ giả: 1×, 10×, max, tụt, tạm dừng); Orchestrator ≥ 30 (thứ tự pha/hook, post/inbox, `throw`/`isolate`, async path, snapshot/restore round-trip, reset, tất định); Builder/extension ≥ 10 (thứ tự, thiếu factory → `SIM-W001`, lỗi init); `LoopbackController` ≥ 8; CLI ≥ 10 (`validate` mã thoát 0/2/3, `run`, `--hash`, `--csv`). Property (fast-check, seed cố định): hai lần chạy cùng cấu hình + cùng chuỗi `post` ⇒ hash giống hệt; chạy N bước, snapshot, chạy M bước (hash), restore, chạy lại M bước ⇒ hash giống hệt (§12.2). Tổng sau P0.4: ≥ 340 test. **Gate P0.4 (PROMPTS):** `vcs run examples/hello-tags --until 5s --hash` cho cùng hash qua các lần chạy (test CLI so sánh 2 lần chạy — chạy được cả trên CI ubuntu + windows, thay cho chạy tay); snapshot→restore tái lập hash; component async trong `stepOnce()` → SIM-E002.

**Bench (M0 §12.4):** orchestrator rỗng (project 5 000 tag + LoopbackController) ≥ 100 000 bước/giây; đo có warm-up, không hạ ngưỡng (VM CPU chia sẻ: ghi số thật nếu sát ngưỡng).

**Rủi ro + cách kiểm:** (1) Công thức `Pacer.plan()` do spec không cho — mặc định OQ-022 + test thể hiện đúng công thức, chủ sản phẩm có thể sửa sau (chỉ đổi pacer + test của nó). (2) Bench orchestrator không đạt trên VM chia sẻ → đo nhiều lần, ghi số thật, không hạ ngưỡng (tầng C). (3) Lỗi khai báo dependency lặp lại kiểu PR #9 → khai báo trước khi chạy gate + gate trên bản sao `/tmp` cài thật (OQ-012). (4) `commander@15.1.0` là dependency ngoài mới — spec bắt buộc (A14, M0 §2 dòng 14), đã ghim đúng quy tắc ≥ 14 ngày.

**Ngoài phạm vi:** `vcs serve`, server, web, `semantics.md`/ADR, sửa package khác (trừ `package.json` root + `.gitignore` + lockfile đã nêu, có lý do).

**Kịch bản chung cho các bảng timeline (golden; nguồn: M0 §6.6–6.8, 6.10, §10; AGENTS §4):** tag hello-tags theo thứ tự handle — h0 `BTN_START` Bool I DI `false` (free); h1 `SW_AUTO` Bool I DI `false` (free → plant `setOwner('plant')` lúc setup); h2 `PT01` Int I AI `0` (free, scaling chỉ là metadata); h3 `LAMP_RUN` Bool Q DO `false` (controller); h4 `LAMP_AUTO` Bool Q DO `false` (controller); h5 `LAMP_HEARTBEAT` Bool Q DO `false` (controller); h6 `SCAN_CNT` Int Q AO `0` (controller). TagDB size 7 (tag M/DB `%M0.0`, `DB1.DBW0` chỉ ở catalog). PLC1 builtin demo, `stepMs = plcScanMs = 10`, seed 1, `scanCount₀ = 0`, `lastScanSimMs₀ = 0`, `blinkNext₀ = 500`. Plant `"plant"` (pha plant), PLC1 (pha controllers), gateway `"gw"` (pha gateways, đọc `LAMP_RUN` mỗi bước). Hook `beforeExternals`/`afterStep` ghi log. Subscriber `'*'` ghi mọi `TagChange`.

**T1 — Thứ tự một bước (T = 0; trước bước đã `post` C0: `BTN_START := true`, source `'test'`):**

| #   | Hành động                                           | Kết quả                                                     |
| --- | --------------------------------------------------- | ----------------------------------------------------------- |
| 1   | `beforeExternals(0)`                                | log `before:0`                                              |
| 2   | drain inbox: C0                                     | h0 F→T (ts 0, source `test`, writes 1)                      |
| 3   | plant.step(0, 10): `SW_AUTO := true`                | h1 F→T (ts 0, source `plant`, writes 1)                     |
| 4   | PLC1.step(0, 10): scan#1, đọc `{BTN:true, SW:true}` | h3 F→T, h6 0→1 (source `plc`); h4 `!true = false` không đổi |
| 5   | gw.step(0, 10)                                      | đọc được `LAMP_RUN = true`                                  |
| 6   | `tags.flush()`                                      | phát theo handle: h0, h1, h3, h6                            |
| 7   | `afterStep(0)`                                      | log `(T=0, SCAN_CNT=1)`                                     |
| 8   | `clock.advance(10)`                                 | clock 10, stepCount 1                                       |

Thứ tự sự kiện golden: `before:0 → cmd → plant → plc → gw → flush[h0,h1,h3,h6] → after:0 → clock 10`.

**T2 — Độ trễ plant→PLC 1 bước (plant: T=0 `SW_AUTO := true`; T=10, T=20 đọc `LAMP_RUN`; giữa bước T=0 và T=10 test `post` C1: `BTN_START := true`):**

| T   | Pha plant                                       | Pha controllers                                                                | `flush()` phát | Plant quan sát |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------ | -------------- | -------------- |
| 0   | `SW_AUTO` F→T                                   | đọc `SW_AUTO=true` cùng bước → `LAMP_AUTO = false` (không đổi); `SCAN_CNT` 0→1 | h1, h6         | —              |
| 10  | đọc `LAMP_RUN = false` (PLC chưa chạy bước này) | drain C1: h0 F→T → `LAMP_RUN = true`, `SCAN_CNT` 1→2                           | h0, h3, h6     | `false`        |
| 20  | đọc `LAMP_RUN = true`                           | không đổi đầu vào → chỉ `SCAN_CNT` 2→3                                         | h6             | `true`         |

Kết luận: PLC thấy giá trị plant **cùng bước** T=0; plant thấy output PLC ở **T+dt** (ghi ở T=10, thấy ở T=20).

**T3 — post()/inbox (sim mới; plant: T=0 `SW_AUTO := true`, sau đó nghỉ; chạy 2 bước T=0, 10 → clock 20, sc 2, `SCAN_CNT` = 2):**

| Thời điểm | Hành động                                                       | Kết quả                                                                                         |
| --------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Giữa bước | `post` A (`BTN := true`), `post` B (`BTN := false`)             | inbox = [A, B]                                                                                  |
| Giữa bước | `snapshotAll()`                                                 | ném `SIM-E003` ("có lệnh đang chờ"), clock vẫn 20                                               |
| T=20      | `beforeExternals(20)` `post` C (`PT01 := 100`, source `'test'`) | C vào inbox sau A, B                                                                            |
| T=20      | drain A, B, C theo thứ tự post                                  | A: h0 F→T (w1); B: h0 T→F (w2) — về bằng giá trị đã flush → **không phát h0**; C: h2 0→100 (w1) |
| T=20      | plant.step: `post` D (`PT01 := 200`)                            | D **không** drain ở bước này (drain đã xong)                                                    |
| T=20      | PLC: đầu vào không đổi → `SCAN_CNT` 2→3                         | flush: h2 0→100, h6 2→3; clock 30, sc 3                                                         |
| T=30      | drain D: h2 100→200; PLC `SCAN_CNT` 3→4                         | flush: h2, h6; clock 40, sc 4                                                                   |

Kết luận: lệnh `post` trong `beforeExternals` chạy cùng bước (drain chạy sau hook); lệnh `post` trong pha plant chạy ở bước kế (OQ-029).

**T4 — snapshot/restore + hash tất định (sim mới; plant: T=0 `SW_AUTO := true`, sau đó nghỉ):**

| Giai đoạn                                      | Trạng thái                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chạy 10 bước (T=0..90)                         | clock 100, sc 10, `SCAN_CNT` = 10, `LAMP_AUTO` = false, heartbeat false                                                                             |
| Snapshot S                                     | `{simTimeMs: 100, stepCount: 10, tags: [F,T,0,F,F,F,10], loopback: {scanCount: 10, lastScanSimMs: 90, blinkNext: 500}, faulted: []}`                |
| `hasher.reset()`; chạy 5 bước (T=100..140)     | clock 150, sc 15, `SCAN_CNT` = 15; `hashM` = hash của 5 bước này                                                                                    |
| `restoreAll(S)`                                | clock 100, sc 10, `SCAN_CNT` = 10, loopback như S; `flush()` phát h6 15→10 (ts = 90 đã lưu, source `'plc'`, writes = 0 — OQ-019); emit `'restored'` |
| `hasher.reset()`; chạy lại 5 bước (T=100..140) | clock 150, sc 15, `SCAN_CNT` = 15; `hashM'` **== `hashM`**                                                                                          |

Chú ý: không `reset()` hasher sau restore thì change h6 15→10 lọt vào luồng băm và hai lần chạy lệch hash (bài học P0.3).

**T5 — isolate vs throw (sim mới + `FakeController "boom"` ở pha controllers, đăng ký sau PLC1; ném `Error('boom')` từ lần `step()` thứ 3):**

| Chế độ                     | Bước T=20 (lần step thứ 3 của boom)                                                                                                                                                | Các bước sau                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `throw`                    | PLC1 chạy (`SCAN_CNT` 2→3, chưa flush); boom ném → `SimComponentError{id 'boom', phase 'controllers', T 20, cause}` lan ra ngoài; `flush()` **không** chạy; clock ở 20, sc ở 2     | `stepOnce` kế vẫn ném (boom ném từ lần thứ 3 trở đi); sim kẹt ở T=20 |
| `isolate`                  | boom ném → `faulted = {'boom'}`; emit `componentFault{id 'boom', phase 'controllers', T 20, error 'boom'}` + diagnostic `SIM-E001`; gw chạy; `flush()` phát h6 2→3; clock 30, sc 3 | T=30: boom **bị bỏ qua** (faulted); PLC1 tiếp tục, `SCAN_CNT` 3→4    |
| `resetAll()` (sau isolate) | xóa `faulted`; clock 0; sc 0; `tags.reset()`; `boom.reset()` (đếm lần gọi về 0); `flush()`; emit `'reset'`                                                                         | chạy lại: boom lại ném ở bước T=20                                   |

`snapshotAll` sau khi fault: `faulted: ['boom']` trong snapshot; `restoreAll` khôi phục danh sách faulted.

**T6 — async: SIM-E002 + stepOnceAsync (sim mới + `FakeController "slow"` ở pha controllers sau PLC1; `step()` trả `Promise.resolve()`):**

| Đường chạy                              | Kết quả                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `stepOnce()` T=0                        | plant → PLC1 (`SCAN_CNT` 0→1, chưa flush) → `slow.step()` trả Promise → ném `SIM-E002`; `flush()` không chạy; clock 0, sc 0          |
| `stepOnceAsync()` T=0 (sim mới)         | plant → PLC1 → `await slow.step()` → gw → `flush()` phát h6 0→1 → `afterStep` → clock 10, sc 1; thứ tự pha giữ nguyên                |
| `stepOnceAsync()` + slow reject ở lần 2 | T=0 ok (sc 1); T=10: isolate → faulted + `SIM-E001`, bước hoàn tất (clock 20, sc 2); throw → `SimComponentError`, clock ở 10, sc ở 1 |

`stepOnceAsync` với toàn component đồng bộ cho kết quả giống hệt `stepOnce` (cùng thứ tự, cùng flush).

**T7 — Pacer.plan() với đồng hồ giả (`stepMs = 10`, `sliceBudgetMs = 8`, `maxLagMs = 1000`; công thức OQ-022):**

| Trường hợp              | Gọi                                                                | Kết quả `{steps, lagging, achievedScale}`                       |
| ----------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- |
| 1×, `start(0)` @wall 0  | `plan(0, 10)` @wall 0                                              | `{0, false, 0}` (elapsed 0, due 0)                              |
| 1×                      | `plan(0, 10)` @wall 100                                            | `{10, false, 0}` (target 100, due 100)                          |
| 1×, đã chạy 10 bước     | `plan(100, 10)` @wall 100                                          | `{0, false, 1}` (due 0; achieved = (100−0)/100)                 |
| 10×, `start(0)` @wall 0 | `plan(0, 10)` @wall 100                                            | `{100, false, 0}` (target 1000, due 1000 = maxLagMs → chưa lag) |
| 10×, đã chạy 100 bước   | `plan(1000, 10)` @wall 150                                         | `{50, false, 6.67}` (target 1500, due 500; achieved = 1000/150) |
| Tụt, 1×                 | `plan(0, 10)` @wall 2000                                           | `{0, true, 0}` (due 2000 > 1000 → đặt lại mốc (2000, 0))        |
| Sau tụt                 | `plan(0, 10)` @wall 2100                                           | `{10, false, 0}` (elapsed 100, due 100)                         |
| max                     | `plan(0, 10)` @wall 50                                             | `{∞, false, 0}` (service tự cắt theo `sliceBudgetMs`)           |
| pause                   | `pause()` rồi `plan(0, 10)` @wall 500                              | `{0, false, 0}`                                                 |
| resume                  | `start(100)` @wall 600 (đặt lại mốc) rồi `plan(100, 10)` @wall 700 | `{10, false, 0}`                                                |

**T8 — CLI golden: `vcs run examples/hello-tags --until 5s --hash` (không có plant component ở M0 — plant phase trống; `runUntil(5000)` chạy T=0..4990):**

| Hạng mục                       | Giá trị sau 500 bước                                                       |
| ------------------------------ | -------------------------------------------------------------------------- |
| clock / stepCount              | 5000 / 500                                                                 |
| `SCAN_CNT`                     | 500 (1 scan/bước, chưa wrap: 500 < 32767)                                  |
| `LAMP_RUN`                     | `false` (`BTN_START` false suốt)                                           |
| `LAMP_AUTO`                    | `true` (`SW_AUTO` false → đảo → true, từ scan T=0)                         |
| `LAMP_HEARTBEAT`               | `true` (đảo ở T=500, 1000, …, 4500 — 9 lần, số lẻ)                         |
| `PT01`, `SW_AUTO`, `BTN_START` | `0`, `false`, `false`                                                      |
| TagDB size                     | 7 (tag M/DB không vào TagDB)                                               |
| Hash                           | chạy 2 lần → giống hệt (luồng flush chỉ chứa sim time, không có wall time) |

`vcs validate examples/hello-tags` → exit 0, không diagnostic.

## 12. Kế hoạch P0.5 — Server: REST/WS/SimulationService + `vcs serve` (plan-first, 2026-11-24)

**Hiểu biết (tóm tắt):** (1) Server Node là nơi duy nhất chạy mô phỏng ở M0 (A10/D-004): `vcs serve` nạp project, dựng `SimulationBundle` bằng `createSimulation` với `errorPolicy: 'isolate'`, phục vụ REST tối thiểu + WS theo schema zod chung đã có ở `@vcs/schemas/protocol` (P0.2, `PROTOCOL_VERSION = 1`). (2) `SimulationService` sở hữu bundle + vòng chạy: mỗi lát hỏi `Pacer.plan()` (công thức OQ-022, `now()` do server tiêm `Date.now` — `apps/*` được dùng thời gian thật, B10), chạy `stepOnce()` đúng số bước trong ngân sách `sliceBudgetMs = 8 ms`, rồi nhường event loop (`setImmediate` khi `max`/tụt, `setTimeout` khi đủ nhanh); lệnh xếp hàng, áp dụng giữa các lát. (3) WS `/ws`: mỗi kết nối subscribe riêng; một subscriber `'*'` của TagDB gom thay đổi vào bộ đệm last-write-wins theo handle, phát `tags.delta` theo nhịp `VCS_UI_RATE_HZ = 10 Hz`, lọc theo handle từng kết nối; giới hạn message ≤ 64 KB, kiểm Origin, tối đa 8 kết nối. (4) `tag.write` từ UI: `checkWrite(h, 'hmi')` → ok thì `post()` (hiệu lực đầu bước kế; tạm dừng thì `applyInbox`, D4), denied → `TAG-E002`. (5) `vcs serve` là lệnh CLI thứ tư (A14, mỗi lệnh một file); `dev`/`build` (M0 §3.3) thuộc P0.5–P0.7. (6) Gate P0.5: ≥ 15 test server; `tag.write` vào tag không-free bị từ chối; `timeScale max` không làm event loop trễ > 50 ms (§12.4).

**Phạm vi (M0 §8.2, §9, §12.1, §12.4, §13; PROMPTS P0.5; AMENDMENTS A10, A14, B10, D4, D5):** `apps/server` (`sim-service.ts`, `server.ts`, `routes.ts`, `ws.ts`, `config.ts`, `extensions.ts`, entry `index.ts` + `VERSION` OQ-051), lệnh `vcs serve` (+ `--port/--host/--open`), REST `GET /api/health` + `GET /api/project`, WS `/ws` đúng schema, gom `tags.delta` 10 Hz, kiểm Origin/kích thước/số kết nối, bind `127.0.0.1` mặc định, mã mới `WS-E003` (OQ-039/041) + sinh lại `docs/diagnostics.md`, script root `dev` (turbo: server watch; vite chờ P0.6) + `build` (tsup bundle `apps/server` + `apps/cli`), test server bằng client `ws` thật trên cổng `port: 0`. **Không làm:** `apps/web` (P0.6; chỉ đăng ký `@fastify/static` có điều kiện khi build tồn tại, OQ-044), e2e Playwright (P0.6), `semantics.md`/ADR (P0.7), các mục P0.8 (B2 `applyInbox` đã có từ P0.4/D4; `validateTagValue`, `asyncStep`/`requiresAsync`, `files.comms`/`files.hmi`, `sym:` — chờ P0.8), mã chẩn đoán khác ngoài `WS-E003`, Worker transport (A10/E6 — tùy chọn sau).

**Thiết kế nhỏ nhất:** `SimulationService` thuần điều phối trên `SimulationBundle` có sẵn: không timer riêng cho sim (chỉ một `setTimeout`/`setImmediate` nối lát), không thread/worker; trạng thái là một object `{state, simTimeMs, stepCount, timeScale, lagging, achievedScale}` đọc từ bundle + Pacer; hàng đợi lệnh là mảng hàm áp dụng giữa các lát. WS handler mỏng: validate zod → điều phối service → serialize `ServerMessage`; bộ đệm delta là `Map<handle, TagValue>` (last-write-wins) + danh sách subscribe mỗi kết nối (`'*'` hoặc `Set<handle>`); tick 10 Hz bằng một `setInterval` duy nhất của server (không phải mỗi kết nối). REST mỏng: đọc thẳng từ bundle/project. `config.ts` đọc env `VCS_PORT/VCS_HOST/VCS_LOG_LEVEL/VCS_UI_RATE_HZ` + cờ CLI (CLI thắng env). Log `pino` JSON (OQ-046). **Lựa chọn đã loại:** (1) Dùng `ws` trực tiếp thay Fastify — loại: spec §3.2 chỉ định Fastify + `@fastify/websocket`, REST + static cần cùng một server. (2) Phát `tags.delta` ngay mỗi `flush()` — loại: spec §8.2 bắt gom theo nhịp 10 Hz; 5 000 tag đổi liên tục sẽ ngập client. (3) Vòng chạy bằng `setInterval` cố định — loại: `Pacer.plan()` + `sliceBudgetMs` mới bám đúng `timeScale`, phát hiện `lagging`, nhường event loop khi `max`.

**Mơ hồ (phân loại):** **Chặn — không có:** mọi mơ hồ đều có mặc định tầng B. **Có mặc định — OQ-033…OQ-053 (21 mục):** OQ-033 snapshot gồm M/DB (quyết định e2e §12.3, xem S1); OQ-034 thứ tự `defs`; OQ-035 gửi lại snapshot sau `reset`; OQ-036 Origin; OQ-037 message > 64 KB → đóng 1009; OQ-038 kết nối thứ 9 → đóng 1013; OQ-039 sai schema/trước `hello` → `WS-E003`, version khác → `WS-E001` rồi đóng 1008; OQ-040 lệnh sai trạng thái (no-op, trừ `step` khi RUNNING → `WS-E002` đã có trong spec); OQ-041 `timeScale` sai → `WS-E003`; OQ-042 `GET /api/project`; OQ-043 `--open`; OQ-044 `GET /` khi chưa có web build; OQ-045 project lỗi → exit 2; OQ-046 log `pino`; OQ-047 nhịp `sim.state`/`delta` khi dừng; OQ-048 `simTimeMs` của delta + không gửi delta rỗng; OQ-049 subscribe tên lạ; OQ-050 SIGINT/SIGTERM; OQ-051 `VERSION` server; OQ-052 `stepOnce()` ném trong lát → pause + diagnostics; OQ-053 thời điểm gửi `diagnostics`. **Không ảnh hưởng:** `ControllerIntrospection`/`isIntrospectable` vẫn chỉ khai báo (P1.4); gateway ngoài chưa có nên `gateways` phase trống.

**File (mới/sửa):**

| File | Nội dung |
| --- | --- |
| `packages/schemas/src/diagnostics-catalog.ts` | thêm `WS-E003` (thông điệp không hợp lệ / `timeScale` sai / gửi trước `hello`) |
| `docs/diagnostics.md` | sinh lại bằng `pnpm docs:diagnostics` (24 mã) |
| `apps/server/package.json`, `apps/server/tsconfig.json` | deps `fastify@5.12.8` (2026-11-02), `@fastify/websocket@11.3.7` (2026-11-04), `@fastify/static@10.1.10` (2026-11-04 — **không** lấy latest 10.1.12 ra 2026-11-19, vi phạm ≥ 14 ngày), `pino@10.4.0` (2026-10-02), workspace `@vcs/kernel` + `@vcs/project` + `@vcs/schemas`; devDep `ws@8.22.2` (2026-11-08 — **không** lấy 8.23.0 ra 2026-11-12) chỉ cho test client thật; tsconfig mới |
| `apps/server/src/config.ts` | `ServerConfig` + đọc env/cờ CLI, mặc định §8.2 (port 4170, host 127.0.0.1, 10 Hz, 8 kết nối, 64 KB) |
| `apps/server/src/sim-service.ts` | `SimulationService` (state, `run/pause/step/reset/setTimeScale`, hàng đợi lệnh giữa các lát, vòng `Pacer.plan` + `sliceBudgetMs` 8 ms, `tag.write` qua `checkWrite` + `post`, bắt lỗi lát → pause + diagnostics OQ-052) |
| `apps/server/src/ws.ts` | WS `/ws`: Origin (OQ-036), giới hạn kết nối/kích thước (OQ-037/038), `hello`/`welcome` (OQ-039), subscribe + snapshot (OQ-033/034/049), buffer delta LWW + tick 10 Hz (OQ-047/048), điều phối lệnh (OQ-040/041), `diagnostics` (OQ-053) |
| `apps/server/src/routes.ts` | `GET /api/health`, `GET /api/project` (OQ-042), `GET /` 404 khi chưa có web build + `@fastify/static` có điều kiện (OQ-044) |
| `apps/server/src/server.ts` | `createServer(dir, config)`: `loadProject` → `createSimulation({extensions, errorPolicy: 'isolate'})` → Fastify + routes + WS + service; `start/stop` (OQ-045/050) |
| `apps/server/src/extensions.ts` | `[demoExtension]` — danh sách extension một chỗ, mirror `apps/cli` (§6.8) |
| `apps/server/src/index.ts` | entry + `VERSION = '0.1.0'` (OQ-051) |
| `apps/server/src/*.test.ts` | test server (xem dưới) |
| `apps/server/tsup.config.ts`, `apps/cli/tsup.config.ts` | bundle ESM `src/index.ts` → `dist` cho `pnpm build` (§3.2) |
| `apps/cli/src/commands/serve.ts`, `apps/cli/src/commands/serve.test.ts` | `vcs serve <dir> [--port] [--host] [--open]`; exit 3/2 (OQ-045), `--open` (OQ-043), `--host 0.0.0.0` → cảnh báo |
| `apps/cli/src/commands/index.ts` | đăng ký `serve` |
| `apps/cli/package.json` | thêm dep `@vcs/server: workspace:*` |
| `package.json` (root) | script `dev` (`turbo run dev`: server watch; vite chờ P0.6) + `build` (`turbo run build`); devDep `tsup@9.0.0` (2026-10-14, ≥ 14 ngày ✓) |
| `turbo.json` | kiểm tra pipeline `dev`/`build`, thêm nếu chưa có |
| `.dependency-cruiser.cjs` | kiểm tra rule `apps/server` (đã cho phép mọi package §3.5); test import sai phải fail (mẫu M0 §15.8) |
| `pnpm-lock.yaml` | sinh lại bằng `pnpm install` thật trong bản sao `/tmp` (OQ-007); kiểm `link:` cho server/fastify; **không** symlink tay |
| `docs/STATE.md`, `docs/open-questions.md` | kế hoạch này + OQ-033…OQ-053 |

**Test (M0 §12.1; P0.5 mới ≥ 20, spec đòi ≥ 15):** server WS thật (client `ws`, Fastify trên `port: 0`, fake `now()` cho Pacer + real timer cho drift): hello/welcome + version khác → `WS-E001` rồi đóng; subscribe `'*'` → snapshot 12 defs đúng S1; subscribe mảng tên (gồm tên lạ → bỏ qua, OQ-049); run/pause/step/reset đúng S1; `step` khi RUNNING → `WS-E002`; `timeScale` số + `'max'` + sai → `WS-E003`; `tag.write` ok (free, hiệu lực bước kế, delta chứa change — S1 dòng 5–6); denied `TAG-E002`; tên không tồn tại → `TAG-E003`; delta gom LWW (SCAN_CNT 1..10 → chỉ `[6,10]`); `lagging` khi Pacer tụt (fake clock nhảy 2000 ms → `lagging: true`, S1/T7); message > 64 KB → đóng 1009; Origin lạ → 403, Origin rỗng/localhost → ok; kết nối thứ 9 → 1013; REST `/api/health` + `/api/project` đúng OQ-042; `serve` exit 3 (thiếu thư mục) / 2 (project lỗi); reset → snapshot lại (OQ-035); `diagnostics` gửi sau `welcome` khi project có warning; vòng chạy gặp `stepOnce()` ném → pause + diagnostics (OQ-052). **Hiệu năng (§12.4, là test không phải bench):** `timeScale max` với hello-tags, đo timer drift event loop ≤ 50 ms (real timers, 1 s). Tổng sau P0.5: ≥ 389 test. **Gate P0.5 (PROMPTS):** ≥ 15 test server; `tag.write` vào tag không-free bị từ chối; `timeScale max` không làm event loop trễ > 50 ms. Gate chuẩn: `lint && typecheck && depcheck && test && review:cheats && docs:diagnostics --check` (WS-E003 → regen `docs/diagnostics.md`); `pnpm bench` chạy lại (TagDB + orchestrator, guard hồi quy, không bench mới).

**Rủi ro + cách kiểm:** (1) OQ-033 (snapshot M/DB) sai → e2e §12.3 #1 (< 10 hàng) đỏ ở P0.6 — kiểm ngay ở P0.5 bằng test đếm defs = 12, không chờ P0.6. (2) Fastify + `@fastify/websocket` phiên bản mới (API đổi) — ghim đúng bản đã kiểm ngày phát hành, test WS thật bắt lỗi tương thích. (3) Timer drift > 50 ms ở `max` trên VM chia sẻ — đo bằng real timer, ghi số thật, không hạ ngưỡng (tầng C nếu đỏ). (4) Lỗi khai báo dependency lặp lại kiểu PR #9 — khai báo trước khi gate + gate trên bản sao `/tmp` cài thật (OQ-012). (5) `@fastify/static` latest vi phạm quy tắc ≥ 14 ngày — đã ghim 10.1.10, ghi rõ lý do ở đây để lần sau không "nâng cấp" nhầm.

**Ngoài phạm vi:** `apps/web`, e2e Playwright, `semantics.md`/ADR, P0.8, sửa package khác (trừ `package.json` root + `pnpm-lock.yaml` + `turbo.json` + `.dependency-cruiser.cjs` đã nêu, có lý do).

**S1 — Golden: phiên WS với `examples/hello-tags` (tính tay; nguồn: M0 §8.2, §9, §6.7; Pacer OQ-022/T7; OQ-033…035, 039–041, 047–048).** Giả thiết: `stepMs = plcScanMs = 10`, seed 1, wall clock giả, tick UI 100 ms, `timeScale = 1×`. Snapshot `defs` (OQ-033/034, thứ tự khai báo): idx 0 `BTN_START` F, 1 `SW_AUTO` F, 2 `PT01` 0, 3 `LAMP_RUN` F, 4 `LAMP_AUTO` F, 5 `LAMP_HEARTBEAT` F, 6 `SCAN_CNT` 0, 7 `M_FLAG` F, 8 `M_CNT` 0, 9 `M_ALARM` F, 10 `DB1_VAL` 0, 11 `DB1_FLAG` F. `SCAN_CNT` tăng 1/bước; `LAMP_AUTO = !SW_AUTO` từ scan đầu (T=0); blink đảo ở T=500, 1000, …; `BTN_START`/`SW_AUTO` ban đầu `false`.

| # | Wall | Client → Server | Server → Client / trạng thái sau |
| --- | --- | --- | --- |
| 1 | 0 | kết nối, `hello {protocolVersion: 1}` | `welcome {protocolVersion: 1, project: {name: 'Hello Tags', language: 'vi', stepMs: 10}, sim: {state: 'IDLE', simTimeMs: 0, stepCount: 0, timeScale: 1, lagging: false, achievedScale: 0}}` |
| 2 | 0 | `tags.subscribe {names: '*'}` | `tags.snapshot {defs: 12 (như trên), values: [F,F,0,F,F,F,0,F,0,F,0,F], simTimeMs: 0}` |
| 3 | 0 | `sim.command {cmd: 'run'}` | `sim.state {state: 'RUNNING', simTimeMs: 0, stepCount: 0, timeScale: 1, lagging: false, achievedScale: 0}` (gửi ngay vì đổi trạng thái); `Pacer.start(0)`, mốc (W=0, sim=0) |
| 4 | 100 | — (tick) | `plan(0, 10)` → `{steps: 10, lagging: false, achievedScale: 0}` (elapsed 100, target 100, due 100). Chạy 10 bước T=0..90: bước 1: `LAMP_AUTO` F→T (idx 4), `SCAN_CNT` 0→1; bước 2..10: `SCAN_CNT` 2..10. Buffer LWW `{4: true, 6: 10}`. → `sim.state {RUNNING, 100, 10, 1, false, 1}` (achievedScale tính lại sau lát = 100/100); `tags.delta {simTimeMs: 100, changes: [[4, true], [6, 10]]}` |
| 5 | 150 | `tag.write {name: 'BTN_START', value: true}` | `checkWrite` ok (free) → `post()` → áp dụng ở drain bước 11 (T=100, bước kế tiếp): `BTN_START` F→T, loopback `LAMP_RUN` F→T (idx 3) |
| 6 | 200 | — (tick) | `plan(100, 10)` → `{10, false, 0.5}` (elapsed 200, achieved = 100/200). Bước 11..20 (T=100..190): `SCAN_CNT` 11..20; bước 11: `LAMP_RUN` T. Buffer `{3: true, 6: 20}`. → `sim.state {RUNNING, 200, 20, 1, false, 1}`; `tags.delta {simTimeMs: 200, changes: [[3, true], [6, 20]]}` |
| 7 | 500 | — (tick) | Bước 41..50 (T=400..490): `SCAN_CNT` 41..50; blink chưa đảo (`blinkNext = 500`, đảo ở bước 51). → `sim.state {RUNNING, 500, 50, 1, false, 1}`; `tags.delta {simTimeMs: 500, changes: [[6, 50]]}` |
| 8 | 600 | — (tick) | Bước 51..60 (T=500..590): bước 51 đảo `LAMP_HEARTBEAT` F→T (idx 5); `SCAN_CNT` 51..60. → `sim.state {RUNNING, 600, 60, 1, false, 1}`; `tags.delta {simTimeMs: 600, changes: [[5, true], [6, 60]]}` |
| 9 | 600 | `tag.write {name: 'LAMP_RUN', value: false}` | `checkWrite` denied (owner `controller`) → `error {code: 'TAG-E002', message: …}`. Không đổi trạng thái, không delta |
| 10 | 650 | `sim.command {cmd: 'step', steps: 1}` khi RUNNING | `error {code: 'WS-E002'}`. Bỏ qua, vẫn RUNNING |
| 11 | 700 | `sim.command {cmd: 'pause'}` | `sim.state {state: 'PAUSED', simTimeMs: 700, stepCount: 70, timeScale: 1, lagging: false, achievedScale: 1}` gửi ngay; timer vẫn chạy nhưng không gửi `sim.state` định kỳ khi dừng (OQ-047) |
| 12 | 750 | `sim.command {cmd: 'step', steps: 3}` | 3× `stepOnce` (T=700, 710, 720): `SCAN_CNT` 71, 72, 73; `simTimeMs` 730, `stepCount` 73. Buffer `{6: 73}` |
| 13 | 800 | — (tick) | `tags.delta {simTimeMs: 730, changes: [[6, 73]]}`; không gửi `sim.state` (PAUSED, không đổi) |
| 14 | 850 | `sim.command {cmd: 'reset'}` | `resetAll`: sim về 0, tag về initial. → `tags.snapshot` đủ 12 defs, values initial, `simTimeMs: 0` + `sim.state {IDLE, 0, 0, 1, false, 0}` (OQ-035) |
| 15 | 900 | `sim.timeScale {value: 'max'}` | `timeScale` → `'max'`; `sim.state {IDLE, 0, 0, 'max', false, 0}` (gửi vì `timeScale` đổi). `run` tiếp → `plan()` trả `∞`, service cắt lát theo `sliceBudgetMs` 8 ms + `setImmediate` |

Lưu ý khi viết test từ S1 (dễ nhầm): `Pacer.plan().achievedScale` tính **trước** khi chạy lát (dòng 4: 0; dòng 6: 0.5), còn `sim.state.achievedScale` tính **sau** lát (luôn 1 ở trạng thái ổn định 1×). Hai giá trị khác nhau là đúng — test phải assert đúng chỗ. `tag.write` ở dòng 5 áp dụng ở drain bước 11 (T=100), không phải bước 16 (T=150): sim time chỉ tăng khi bước chạy, lệnh xếp hàng chờ bước kế tiếp.

**Kết quả P0.5 (2026-11-24, xong local, chưa mở PR).** Code theo đúng phạm vi §12 + OQ-033…OQ-053; không làm `apps/web`, e2e, `semantics.md`/ADR, P0.8, Worker.

- **File mới:** `apps/server/{package.json,tsconfig.json,tsup.config.ts}` + `src/{index,main,server,routes,ws,config,sim-service,extensions,version}.ts` + test (`config` 12, `sim-service` 11, `ws` 22 test); `apps/cli/tsup.config.ts`, `apps/cli/src/commands/{serve,serve.test}.ts` (6 test).
- **File đổi:** `package.json` (script `dev`/`build`, devDep `tsup@9.0.0` + `@types/ws@8.18.2`), `pnpm-lock.yaml`, `eslint.config.js` (ignore `**/dist/**`), `apps/cli/package.json` (dep `@vcs/server` + `yaml`/`fastify`/@fastify/*/`pino` trực tiếp), `apps/cli/tsconfig.json`, `apps/cli/src/commands/{index,version.test}.ts`, `packages/schemas/src/diagnostics-catalog.ts` (WS-E003), `docs/diagnostics.md` (24 mã), `docs/STATE.md`, `docs/open-questions.md` (OQ-033…OQ-055).
- **Test: 51 mới, tổng 420/420 (31 file)** — vượt mục tiêu ≥ 20 mới / ≥ 389 tổng. Client WS thật (`ws`) trên `port: 0`, fake `now()` cho Pacer; golden S1 làm chuẩn.
- **Sai khác so với plan (đều ghi OQ, không tự đổi spec):** OQ-054 — S1 dòng 6 delta đúng `[[0,true],[3,true],[6,20]]` (plan ghi `[[3,true],[6,20]]`, thiếu change `BTN_START`); OQ-055 — drift `timeScale max` (xem §4). Race S1 ở test: gửi `tag.write` cùng turn với `set nowMs=200` làm lát 10 ms chạy trước khi WS xử lý — sửa test (đợi sim 150/15, đợi `sim.state` mới qua `waitForNew` rồi mới tăng clock), không sửa service.
- **Sửa trong lúc code (ghi §4):** (1) tsup `external: ['yaml']` (+ fastify/*, pino ở CLI) vì `require` động của builtin; (2) tách `main()` ra `apps/server/src/main.ts`, `index.ts` chỉ export; (3) `port: 0` cho phép ở config (test cần); (4) nhánh `'max'` đo ngân sách lát bằng `Date.now()` thật (không dùng `now()` giả — clock đóng băng sẽ lặp vô hạn); (5) `lagging` chỉ lấy từ lần `plan()` đầu (lần 2 sau reset anchor luôn trả `false`); (6) `--host` rỗng bị từ chối exit 3; (7) ignore eslint `**/dist/**` (pattern cũ chỉ phủ dist root, lint quét cả bundle).
- **Gate (ĐÃ CHẠY, cả 2 nơi):** bản chính — lint 0 lỗi/cảnh báo; typecheck sạch (root + 2 app tsconfig, gồm cả `tsup.config.ts`); depcheck no violations (61 module, 115 dep — gồm `dist/`); test 420 passed/31 file; review:cheats SẠCH (82 file); diagnostics --check khớp (24 mã). Bản `/tmp/vcs-p05` — `pnpm install --frozen-lockfile` exit 0 (lần đầu trong VM); lint/typecheck/depcheck (57 module, 101 dep)/test 420/420/cheats SẠCH/diagnostics khớp đều xanh.
- **Build + smoke dist (ĐÃ CHẠY):** `pnpm build` tsup xanh cả 2 app (server dist 1,1 MB, CLI 3,13 MB). CLI dist: `version` → `vcs 0.1.0` exit 0; `--version` → `0.1.0` exit 0; `validate examples/hello-tags` → `OK: Hello Tags — 12 tags, 1 controllers` exit 0; `serve` cổng test trả `/api/health` `{ok:true,version:'0.1.0'}` + `/api/project` đúng (12 tag). Server dist: `node dist/main.js examples/hello-tags --port N` chạy, `/api/health` đúng.
- **Bench guard (ĐÃ CHẠY, không bench mới):** TagDB 4/4 PASS (set/get 51,5M ops/s; flush 5000/0 đổi 0,14 µs; flush 1000 đổi + 1 sub 0,061 ms; heap −0,06 MB); orchestrator **514 972 bước/s** bản chính / **507 739** bản `/tmp` — PASS (≥ 100 000).
- **Sửa số liệu P0.4:** bench orchestrator sau sửa OQ-032 ở bản chính là **504 606 bước/s** (parent đo), không phải 374 059 như §1/§2/§3/§6 ghi trước đây — đã sửa ở các mục đó (374 059 là giá trị thấp nhất trong dải 374 059–540 811 ở §4, vẫn đúng trong ngữ cảnh dải).
- **Tiếp theo:** mở PR qua trình duyệt UI (danh sách file §3), chờ CI xanh, merge; rồi P0.6 plan-first.

## 13. Kế hoạch P0.6 — Web + Playwright e2e (plan-first, 2026-11-24)

**Hiểu biết (tóm tắt):** (1) Web là client duy nhất của server P0.5: một trang Tags, nói WS JSON với server qua schema zod chung `@vcs/schemas/protocol` (`PROTOCOL_VERSION = 1`); server đã chạy xong — `hello`/`welcome`, `tags.subscribe '*'` → snapshot 12 defs (OQ-033/034), `tags.delta` LWW 10 Hz, `sim.command`/`sim.timeScale`/`tag.write`, `diagnostics` sau `welcome`, lỗi `TAG-E002`/`WS-E002`/`WS-E003`. (2) Web chỉ được import `@vcs/schemas` (M0 §3.5, rule `web-deps` đã có trong `.dependency-cruiser.cjs`); mọi trạng thái sim/tag đến qua WS, không gọi REST ở M0 (OQ-065). (3) Server đã phục vụ web tĩnh có điều kiện: `apps/web/dist/index.html` tồn tại → `@fastify/static` phục vụ ở `/` (OQ-044); chưa có build → 404 JSON — nên P0.6 chỉ cần sinh ra `dist`, không sửa server. (4) Stack theo M0 §3.2: React + Vite + Tailwind + Zustand + `@tanstack/react-virtual` (bảng ảo hóa), i18n tự viết nhẹ, WS client tự viết có tự kết nối lại. (5) e2e theo M0 §12.3 (3 kịch bản trên hello-tags) + kiểm cuộn 20 000 dòng §12.4 (chạy tay, không bắt buộc CI). (6) Mô phỏng chạy ở server Node (A10/E6); Worker transport là tùy chọn sau, không làm ở P0.6. (7) Gate P0.6: web unit ≥ 10 + e2e ≥ 3 (M0 §12.1); job CI `e2e` mới (ubuntu, build + Playwright chromium, upload trace khi lỗi).

**Phạm vi (M0 §8.3, §9, §12.1, §12.3, §12.4, §13, §15.2/15.8; PROMPTS P0.6; AMENDMENTS A10, B7, B10, E6; OQ-033/034/035, OQ-044, OQ-053):** `apps/web` — khung (header: tên dự án, badge kết nối, đổi ngôn ngữ vi/en, dark mode), Sim bar (Run/Pause, Step 1 bước, Reset, chọn tốc độ 0.1×/1×/2×/10×/100×/max, `simTime` `mm:ss.mmm` + ms, `stepCount`, trạng thái, cảnh báo `lagging` + `achievedScale`), bảng Tags ảo hóa (cột Tên/Kiểu/Vùng/Địa chỉ/Controller/Mô tả/Giá trị; Bool `TRUE/FALSE` + chấm màu + chữ; ô đổi nháy nhẹ; lọc chuỗi tên/mô tả + lọc controller/vùng; ô giá trị tag `free` sửa được — Bool nút bật/tắt, số nhập — → `tag.write`), Diagnostics panel (danh sách thu gọn), state Zustand, cập nhật gom theo `requestAnimationFrame`, WS client tự kết nối lại (backoff 0.5 s → 5 s), i18n `t('key')` vi/en, trợ năng (bàn phím Sim bar, nhãn ARIA, tương phản đủ sáng/tối), Vite dev proxy `/api` + `/ws` → `127.0.0.1:4170`, build ra `apps/web/dist`. Playwright e2e theo §12.3 (E1–E5, xem dưới) + `playwright.config.ts` + job CI `e2e`. Script root `test:e2e` (`playwright test`) + script `dev`/`build` cho web; `docs/STATE.md` + `docs/open-questions.md` (OQ-057…OQ-070). **Không làm:** trang khác ngoài Tags (không tạo trang giữ chỗ), React Router (chưa có route thứ hai), `semantics.md`/ADR (P0.7), P0.8 (`validateTagValue`, `asyncStep`, `files.comms`/`files.hmi`, `sym:`), Worker transport (A10/E6), sửa `apps/server` (trừ khi e2e phát hiện lỗi phục vụ static — khi đó sửa lỗi trong phạm vi P0.6 và ghi rõ), mã chẩn đoán mới, test render component (OQ-068).

**Thiết kế nhỏ nhất:** Web thuần hiển thị + điều khiển, không logic mô phỏng: `WsClient` (class mỏng quanh WebSocket native, constructor tiêm `WebSocket` để test — gửi `ClientMessage` đã validate bằng `clientMessageSchema`, parse `ServerMessage` bằng `serverMessageSchema`, sai schema từ server → log + bỏ message) → Zustand store thuần (`defs`, `values: Map<index, TagValue>`, `sim: SimState`, `connection`, `diagnostics`, `lastError`, `changed: Set<index>`): `applySnapshot` (thay toàn bộ), `applyDelta` (ghi đè LWW theo index), `applyState`; React render qua `useStore` + selector theo hàng (mỗi hàng chỉ render lại khi giá trị của nó đổi); gom render bằng rAF (OQ-060); bảng ảo hóa bằng `useVirtualizer` (`@tanstack/react-virtual`, `estimateSize` 36px, `overscan` 10); lọc bằng derived selector (không copy mảng lớn — lọc trên 12 tag rẻ, trên 20 000 tag vẫn O(n) mỗi lần gõ, chấp nhận ở M0); Sim bar là component thuần đọc store + gọi `client.send`; i18n là object dict + `t(key)` (OQ-063); dark mode class `.dark` trên `<html>` (OQ-064). `vite.config.ts`: plugin React + Tailwind v4, proxy `/api` + `/ws` (ws: true) → `http://127.0.0.1:4170`, build `outDir: dist`, `sourcemap: false`. `index.html` ở `apps/web/` (vite root). **Lựa chọn đã loại:** (1) React Router — loại: M0 chỉ một trang (§8.3), thêm router là code chết; thêm khi M1+ có trang thứ hai. (2) Test render component bằng jsdom — loại: e2e Playwright đã kiểm hành vi thật trên trình duyệt; unit test chỉ logic thuần trong node (OQ-068). (3) TanStack Query/SWR cho REST — loại: web M0 không gọi REST (OQ-065), trạng thái đến qua WS. (4) `eslint-plugin-react-hooks` — loại: thêm dependency chỉ cho một luật; kỷ luật hook do review + TypeScript strict giữ; xem lại ở P0.7 nếu cần. (5) Server-side rendering — loại: app local-first, phục vụ tĩnh là đủ.

**Mơ hồ (phân loại):** **Đã quyết — OQ-062 (tier C, A19):** §8.3 mâu thuẫn §12.3 #3 — chủ sản phẩm chọn (a) 2026-11-24: ô non-free có nút "Ghi thử", bấm gửi `tag.write` thật, server trả `TAG-E002`; E4 làm tiếp. **Có mặc định — OQ-057…OQ-061, OQ-063…OQ-070 (13 mục):** OQ-057 không fallback SPA ở M0; OQ-058 WS URL cùng origin; OQ-059 reconnect backoff 0.5→5 s, gửi lại hello + subscribe, write lúc mất kết nối thì bỏ; OQ-060 store cập nhật ngay, render gom rAF; OQ-061 ô số chỉ kiểm cú pháp, khoảng do server quyết (TAG-E001); OQ-063 i18n mặc định `project.language`, lưu `localStorage['vcs.lang']`, chỉ dịch chuỗi giao diện; OQ-064 dark mode mặc định `prefers-color-scheme`, lưu `localStorage['vcs.theme']`, class `.dark`; OQ-065 diagnostics từ WS, web không gọi REST; OQ-066 e2e `webServer` chạy `vcs serve` cổng 4170, một server, `workers: 1`; OQ-067 fixture 20 000 tag sinh bằng script (gitignored), đo FPS bằng rAF + trace, chạy tay không vào CI; OQ-068 unit test logic thuần trong node, không jsdom; OQ-069 `mm` = tổng phút (60:00.000); OQ-070 lọc substring không phân biệt hoa/thường (tên/mô tả) + đơn chọn controller/vùng, AND. **Không ảnh hưởng:** `tags.unsubscribe` (không có đường UI ở M0 — một trang, không hủy subscribe), `ControllerIntrospection`/M-DB ghi (P1.4/P4.1), `comms.status`/`comms.log` (B4, P4.1).

**File (mới/sửa):**

| File | Nội dung |
| --- | --- |
| `apps/web/package.json` | deps `react@19.3.1` (2026-10-14), `react-dom@19.3.1` (2026-10-14), `zustand@5.1.0` (2026-11-06), `@tanstack/react-virtual@3.14.26` (2026-11-03 — **không** lấy 3.14.27/3.14.28, ra 2026-11-22), `@vcs/schemas: workspace:*`; devDep `vite@8.3.7` (2026-11-09 — **không** lấy 8.3.8 ra 2026-11-11), `@vitejs/plugin-react@6.3.0` (2026-11-09), `tailwindcss@4.3.5` (2026-11-06), `@tailwindcss/vite@4.3.5` (2026-11-06), `@types/react@19.3.0` (2026-09-09), `@types/react-dom@19.3.0` (2026-09-09); script `dev` (`vite`, cổng 5173) + `build` (`vite build`); peer tự cài `immer@11.2.10` (2026-11-10, đúng ngưỡng), `use-sync-external-store@1.7.0` (2026-09-09) — kiểm lại trong lockfile, nếu pnpm resolve bản mới hơn thì ghim tường minh |
| `apps/web/vite.config.ts` | React + Tailwind v4, proxy `/api` + `/ws` (ws: true) → `127.0.0.1:4170`, `outDir: dist` |
| `apps/web/index.html` | entry, `<div id="root">`, title "Virtual Commissioning Studio" |
| `apps/web/src/main.tsx` | mount React, import `index.css`, `<App />` |
| `apps/web/src/App.tsx` | khung: header + Sim bar + bảng Tags + Diagnostics panel |
| `apps/web/src/ws-client.ts` | `WsClient` (connect, send, reconnect backoff OQ-059, validate zod 2 chiều) + `FakeWebSocket` cho test |
| `apps/web/src/store.ts` | Zustand store thuần (`applySnapshot/applyDelta/applyState`, filter selector, `changed` flash) |
| `apps/web/src/components/SimBar.tsx` | Run/Pause/Step/Reset, chọn tốc độ, `simTime`/`stepCount`/`lagging` |
| `apps/web/src/components/TagTable.tsx` | bảng ảo hóa + lọc + ô giá trị (Bool toggle, số nhập, nút "Ghi thử" cho ô non-free — OQ-062 chọn (a), A19) |
| `apps/web/src/components/DiagnosticsPanel.tsx` | danh sách thu gọn + badge đếm |
| `apps/web/src/i18n/index.ts` (+ `vi.ts`, `en.ts`) | `t(key)`, dict vi/en (OQ-063) |
| `apps/web/src/format.ts` | `formatSimTime(ms)` → `mm:ss.mmm` (OQ-069) |
| `apps/web/src/index.css` | `@import "tailwindcss"`, `@custom-variant dark` (OQ-064), class `.flash` cho ô đổi |
| `apps/web/src/*.test.ts(x)` | unit test logic thuần (xem dưới; chạy bằng `pnpm test`, không jsdom) |
| `playwright.config.ts` (root) | `testDir: apps/web/e2e`, `webServer` (OQ-066), `workers: 1`, trace `retain-on-failure`, chỉ chromium |
| `apps/web/e2e/*.spec.ts` | E1–E5 (xem dưới) |
| `apps/web/e2e/fixtures/gen-big-project.ts` | sinh project 20 000 tag (OQ-067, gitignored output) |
| `apps/web/e2e/perf-scroll.spec.ts` | đo FPS cuộn 20 000 dòng (chạy tay, **không** vào CI) |
| `package.json` (root) | script `test:e2e` (`playwright test`); devDep `@playwright/test@1.65.0` (2026-11-05 — **không** lấy 1.65.1 ra 2026-11-13) |
| `tsconfig.json` (root) | include thêm `apps/web/vite.config.ts` (root typecheck đã bao `apps/*/src/**`) |
| `.github/workflows/ci.yml` | job `e2e` (ubuntu, Node 22): install → `playwright install --with-deps chromium` → `pnpm build` → `pnpm test:e2e` → upload trace khi lỗi (M0 §13; OQ-008 phần e2e đóng) |
| `pnpm-lock.yaml` | sinh lại bằng `pnpm install` thật trong bản sao `/tmp` (OQ-007); kiểm `link:` cho web/schemas; **không** symlink tay |
| `.gitignore` | `apps/web/e2e/fixtures/big-project/` (OQ-067) |
| `docs/STATE.md`, `docs/open-questions.md` | kế hoạch này + OQ-057…OQ-070 |

**Test (M0 §12.1; web unit ≥ 10, e2e ≥ 3):** unit (node, logic thuần, 15 test): `formatSimTime` 6 ca (0 → `00:00.000`, 10 → `00:00.010`, 1500 → `00:01.500`, 60000 → `01:00.000`, 61500 → `01:01.500`, 3600000 → `60:00.000`); store: apply snapshot 12 defs, apply delta LWW (`SCAN_CNT` 1..10 → 10), lọc tên substring không phân biệt hoa/thường, lọc controller + vùng (AND); i18n: `t()` vi/en + khóa thiếu → trả key; WS client: backoff 0.5, 1, 2, 4, 5, 5 (capped), reconnect gửi lại hello + subscribe, message sai schema từ server bị bỏ. e2e (5 test, theo E1 dưới): E1 load, E2 run/pause/step/reset, E3 ghi tag free → `LAMP_RUN` bật, E4 ghi bị từ chối `TAG-E002` (**chờ OQ-062**), E5 `timeScale max` → stepCount tăng nhanh. **Tổng sau P0.6: ≥ 440 test** (420 + 15 unit + 5 e2e). **Gate P0.6:** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check`; `pnpm bench` chạy lại (guard hồi quy, không bench mới); `pnpm build` + smoke: `vcs serve examples/hello-tags` → `GET /` trả `index.html`, WS từ trang đã serve hoạt động (e2e bao phủ). Depcheck: kiểm rule `web-deps` bằng test mẫu import sai (theo mẫu `tests/tooling-gates.test.ts` — import `@vcs/kernel` từ `apps/web/src` phải làm `depcheck` fail).

**Rủi ro + cách kiểm:** (1) Playwright browser không chạy được trong VM này (thiếu thư viện hệ thống cho Chromium) — VM chạy quyền root, `cdn.playwright.dev` đã kiểm tới được (proxy 200); cách kiểm: `npx playwright install chromium` + `install-deps chromium` ở bản sao `/tmp` trước khi viết e2e; nếu không chạy được thì e2e CHỈ kiểm trên CI (ghi rõ CHƯA CHẠY local, không bịa kết quả). (2) OQ-062 chưa quyết → E4 + nút "Ghi thử" phải chờ; e2e E1–E3/E5 làm trước, E4 thêm sau khi quyết (không chặn merge các phần khác nhưng merge P0.6 cần E4 hoặc quyết định hoãn E4 bằng văn bản). (3) Tailwind v4 + React 19 + Vite 8 đều là major mới (peer/transitive có thể lệch) — ghim đúng bản đã kiểm ngày phát hành, `pnpm install` thật ở `/tmp` bắt lỗi peer; kiểm `immer`/`use-sync-external-store` tự cài không vượt ngưỡng 14 ngày. (4) Bảng 20 000 dòng chậm hơn 50 FPS — đo bằng probe chạy tay (OQ-067) trước khi kết luận; nếu dưới 50 FPS thì ghi số thật + đề xuất (giảm overscan, memo hàng) thay vì hạ ngưỡng. (5) Lỗi khai báo dependency lặp lại kiểu PR #9 — khai báo `@vcs/schemas` trước khi gate + gate trên bản sao `/tmp` cài thật (OQ-012).

**Ngoài phạm vi:** trang khác, React Router, `semantics.md`/ADR (P0.7), P0.8, Worker transport, sửa package khác (trừ root `package.json` + `tsconfig.json` + `pnpm-lock.yaml` + `.gitignore` + CI đã nêu, có lý do).

**E1 — Golden: luồng e2e trên `examples/hello-tags` (tính tay; nguồn: M0 §8.3, §9.2, §12.3; STATE §12 S1 + OQ-054; OQ-033/034/035/047/048/059/062).** Giả thiết: `stepMs = plcScanMs = 10`, seed 1, `timeScale = 1×`, server chạy `vcs serve examples/hello-tags --port 4170` (build web đã có), trình duyệt mở `http://127.0.0.1:4170/`. Snapshot `defs` (thứ tự khai báo): 0 `BTN_START` F, 1 `SW_AUTO` F, 2 `PT01` 0, 3 `LAMP_RUN` F, 4 `LAMP_AUTO` F, 5 `LAMP_HEARTBEAT` F, 6 `SCAN_CNT` 0, 7 `M_FLAG` F, 8 `M_CNT` 0, 9 `M_ALARM` F, 10 `DB1_VAL` 0, 11 `DB1_FLAG` F. `SCAN_CNT` = `stepCount` (tăng 1/bước từ 0); `LAMP_AUTO` = T từ bước 1 (`SW_AUTO` F, invert); blink đảo ở T=500, 1000, 1500, … (F→T→F→T…).

| # | Hành động (UI) | Giá trị tính tay / assert |
| --- | --- | --- |
| 1 | Mở trang, chờ `welcome` + snapshot | 12 hàng tag (≥ 10, §12.3 #1); badge "đã kết nối"; `simTime` `00:00.000`, `stepCount` 0, trạng thái IDLE; `BTN_START` FALSE, `SCAN_CNT` 0; panel diagnostics trống (hello-tags không có diagnostic) |
| 2 | Bấm Run, chờ wall 1,5 s (poll 100 ms) | `simTime` > 1000 ms, `stepCount` ≥ 100, `SCAN_CNT` ≥ 100; `LAMP_AUTO` TRUE (ổn định từ bước 1); `LAMP_HEARTBEAT` **đã thấy TRUE ít nhất một lần** trong cửa sổ (TRUE ở sim [500,1000) rồi FALSE ở [1000,1500) — không assert giá trị tại một thời điểm vì trễ wall/sim có thể lệch qua mốc 1500) |
| 3 | Bấm Pause; đọc `simTime` 2 lần cách 300 ms | Hai lần bằng nhau; `stepCount` bằng nhau; trạng thái PAUSED |
| 4 | Bấm Step (đang PAUSED) | `simTime` +10 ms **đúng**, `stepCount` +1, `SCAN_CNT` +1 (một bước tất định, không phụ thuộc wall clock) |
| 5 | Bấm Reset | Snapshot gửi lại (OQ-035): `simTime` 0, `stepCount` 0, `SCAN_CNT` 0, `BTN_START` FALSE, `LAMP_HEARTBEAT` FALSE, trạng thái IDLE |
| 6 | Bấm Run; chờ 300 ms; bật `BTN_START` (ô giá trị) | `tag.write {BTN_START: true}` → checkWrite ok → drain ở bước kế: `BTN_START` TRUE, loopback `LAMP_RUN` TRUE; chờ tối đa 2 s (poll + auto-retry của Playwright): `LAMP_RUN` TRUE, `BTN_START` TRUE (theo S1 dòng 5–6 đã sửa OQ-054: delta `[[0,true],[3,true],[6,20]]` ở wall 200) |
| 7 | Thử ghi `LAMP_RUN` = false (**chờ OQ-062**) | Server trả `error {code: 'TAG-E002'}` → UI hiện thông báo chứa `TAG-E002`; `LAMP_RUN` vẫn TRUE; `SCAN_CNT` tiếp tục tăng (sim vẫn RUNNING) |
| 8 | Chọn tốc độ `max`; chờ wall 1 s | `stepCount` tăng ≥ 500 trong 1 s wall (sim chạy hết ngân sách lát; hello-tags nhẹ nên thực tế hàng nghìn bước — ngưỡng 500 có biên lớn); `lagging` hiển thị đúng giá trị server gửi (không assert true/false vì phụ thuộc máy) |

Lưu ý khi viết test từ E1 (dễ nhầm): (a) **Không assert `LAMP_HEARTBEAT` tại một thời điểm** sau Run — chỉ assert "đã thấy TRUE trong cửa sổ poll" (dòng 2). (b) Dòng 6 phải Run **trước** khi bật `BTN_START`: sim IDLE thì `tag.write` áp dụng ngay qua `applyInbox` (D4) nhưng `LAMP_RUN` chỉ đổi khi có bước chạy (loopback scan trong `step()`); bật khi IDLE rồi mới Run cũng được nhưng tính tay phức tạp hơn — test dùng thứ tự Run → bật. (c) Step +10 ms chỉ đúng khi PAUSED (dòng 4); bấm Step khi RUNNING → server trả `WS-E002` (test E2 không bấm trường hợp này). (d) Mọi assert giá trị sim đều dùng `expect(locator).toHaveText()` có timeout (auto-retry), **không** `waitForTimeout` cố định rồi đọc một lần — trừ dòng 3 (Pause, đọc 2 lần cách nhau là chủ đích). (e) Các test chia sẻ một server (`workers: 1`): mỗi test Reset qua UI ở đầu test; E2 để lại sim ở IDLE sau Reset, E3/E4 bắt đầu từ đó.

**Kết quả triển khai (2026-11-24, nhánh `m0/p0.6-web`, CHƯA mở PR):**
- **OQ-062 ĐÃ QUYẾT (a) 2026-11-24, A19** — E4 đã làm: ô non-free hiển thị giá trị + nút "Ghi thử" (title "tag thuộc controller — server sẽ từ chối"); bấm gửi `tag.write` thật, server trả `TAG-E002` → UI hiện thông báo, giá trị không đổi. Không còn phần chặn nào.
- **Gate ĐÃ CHẠY (cả 2 nơi):** bản sao `/tmp/vcs-p06` (install thật `pnpm install --frozen-lockfile` exit 0) và bản sao chính (đồng bộ `node_modules` cả root lẫn từng package từ `/tmp`, theo bài học OQ-012): `lint` 0 lỗi 0 cảnh báo; `typecheck` sạch (root + web); `depcheck` "no dependency violations found" (82 modules, 134 dependencies ở `/tmp`; 86/148 ở bản chính — lệch do cruise cả `apps/*/dist/` + `test-results/`, không violation); `test` **438 passed / 35 file** (420 + 17 unit mới: format 6, store 5, i18n 2, ws-client 4); `test:e2e` **5 passed** (E1–E5, Chromium headless, ~11–13 s); `review:cheats` SẠCH (108 file); `docs:diagnostics --check` khớp (24 mã); `build` 3 task thành công (`apps/web/dist` có `index.html` + assets); smoke `vcs serve examples/hello-tags` → `GET /` trả `index.html`, `/api/health` `{"ok":true}`, asset 200. **Bench guard:** TagDB 4/4 PASS (set/get 45,4M ops/s bản chính / 44,6M `/tmp`; flush 0,14 µs; flush 1000 0,062 ms; heap −0,05 MB), orchestrator 513 310 bước/s bản chính / 494 731 `/tmp` — PASS.
- **Chromium chạy được trong VM:** `~/.cache/ms-playwright/` có `chromium-1254`, `chromium_headless_shell-1254`, `ffmpeg-1013`. Lưu ý môi trường: `/tmp` là tmpfs 512M — cài Chromium phải đặt `TMPDIR=/home/hatch/.cache/pw-tmp` (tải ~198 MiB qua proxy chậm 0,7–2,5 MiB/s; 2 lần lỗi trước khi đổi TMPDIR: download failure + timeout 280 s ở 60%). Giết server thừa theo PID (không `pkill -f` — pattern trùng dòng lệnh shell tự giết mình).
- **Lệch plan §13 (ghi lại, không phải sai spec):** (1) Plan nói root typecheck đã bao phủ `apps/*/src/**` — chỉ đúng với `.ts`; `.tsx` + lib DOM cần `apps/web/tsconfig.json` riêng + script `typecheck` nối 2 tsconfig. (2) Store giữ `WsDiagnostic` (kiểu suy ra từ zod `serverMessageSchema`) thay vì interface `Diagnostic` — `exactOptionalPropertyTypes` làm 2 kiểu không gán được (`file?: string | undefined` vs `file?: string`). (3) `App.tsx` cast `new WebSocket(url) as unknown as WsSocketLike` kèm comment `// boundary:` (kiểu handler DOM hẹp hơn `unknown`). (4) Test probe depcheck `web-deps` đã có sẵn trong `tests/tooling-gates.test.ts` (thêm ở commit plan) — không viết test mới.
- **Sửa test đỏ (nguyên nhân gốc, không sửa golden):** (a) E5 lần đầu đỏ: assert `toContainText('lagging:')` sai — nhãn thật là `Đang trễ (lagging): FALSE` (dấu `:` nằm sau `)`, không có chuỗi con `lagging:`); sửa assert thành `toContainText('lagging')` (kiểm đúng ý plan: hiển thị giá trị server gửi, không assert true/false) → E5 xanh. (b) `perf-scroll.spec.ts`: `ROOT` tính sai 1 cấp (`join(.., '..')` ra `apps/` thay vì gốc repo — `apps/web/e2e` cách gốc 3 cấp); sửa thành 3 `..` → probe chạy được. (c) **Kiểm chứng gate của parent (sau commit 2ba70f3):** `pnpm test` đỏ 1 test — `GET / → 404 JSON khi chưa có web build (OQ-044)` — vì `apps/web/dist/index.html` đã có sau `build` nên server phục vụ web thay vì trả 404. Test phụ thuộc vào trạng thái ambient của cây (thứ tự chạy: test trước build thì xanh). **Sửa:** `startServer` trong `ws.test.ts` nhận thêm `webDistDir` (dùng sẵn seam `CreateServerOptions.webDistDir` của server) và test OQ-044 trỏ vào thư mục tạm trống — kỳ vọng 404 không đổi, test không còn phụ thuộc dist. Sau sửa: test 438/438, e2e 5/5, gate đủ xanh (xem §4).
- **Kiểm cuộn 20 000 dòng (§12.4, chạy tay, không vào CI):** fixture sinh bằng `apps/web/e2e/fixtures/gen-big-project.ts` (20 000 tag, seed 1, 1 controller `builtin:demo`, không rule loopback; 120 001 dòng `tags.yaml`). Probe Playwright PASS 1 lần (≥ 50 FPS). Đo tay bằng script rAF độc lập (3 s, cuộn 600 px/16 ms): cuộn **45,7 / 48,0 / 60,0 FPS**, baseline không cuộn **53,3 / 60,3 FPS** — baseline tự nó đã gần ngưỡng, cuộn bám sát baseline (60,0 vs 60,3) → máy chia sẻ 1,5 CPU + Chromium headless là yếu tố giới hạn, chưa kết luận được app chậm. **KHÔNG hạ ngưỡng.** Đề xuất nếu đo lại trên máy yên mà cuộn vẫn thua baseline rõ: giảm `overscan` (hiện 10), memo hàng (`React.memo` + selector theo tag), rồi đo lại. Kết quả đo ghi ở đây, không đưa vào CI.
- **Dep đã kiểm lại trong lockfile:** `vite@8.3.8` xuất hiện là transitive của vitest 4.1.12 (đã có từ trước P0.6) — vite trực tiếp của web là 8.3.7; `immer`/`use-sync-external-store` chỉ là khai báo peer optional của zustand, pnpm KHÔNG cài — không vi phạm quy tắc ≥ 14 ngày.

## 14. Kế hoạch P0.7 — Tài liệu, ADR, hardening, kiểm Windows (plan-first, 2026-11-24)

**Điểm xuất phát:** P0.6 đã merge PR #13 (`471a2ec`, 2026-11-24 16:48 +07, CI 8/8 xanh — xem §1). Nhánh plan `m0/p0.7-docs` từ `d893736` (= nội dung `develop` sau merge P0.6). Hiện trạng: `docs/architecture.md` + `docs/semantics.md` **chưa có**; `docs/adr/` chỉ có `0000-template.md`; `README.md` còn ghi "M0 chưa bắt đầu" (lỗi thời); `docs/diagnostics.md` có 24 mã, `--check` khớp; `bench/results.json` local hiện tại: set/get 51 508 551 ops/s, flush 0,3 µs / 0,087 ms, heap −0,04 MB, orchestrator 426 480 bước/s (tất cả PASS, gitignored — không commit); job bench CI chỉ upload artifact, chưa so sánh hồi quy; `pnpm test` chưa chạy coverage (M0 §13 yêu cầu ngưỡng kernel/schemas ≥ 85%, project ≥ 80%).

**Hiểu biết (tóm tắt):** (1) P0.7 là prompt docs + hardening, không thêm tính năng: viết lại kiến thức đã làm ở P0.1–P0.6 thành tài liệu có thể đọc độc lập (`architecture.md`, `semantics.md` phần M0, 7 ADR, README), không phát minh kiến trúc mới. (2) 6 ADR theo đúng M0 §11 (0001–0006) + thêm 0007 main-guard hoãn từ P0.5 (OQ-071). (3) Gate của P0.7 là **đối chiếu từng mục M0 §15 (1–12)**: mục nào đã đạt từ P0.1–P0.6 thì ghi bằng chứng, mục nào chưa đạt thì liệt kê — không tự nhận đạt. (4) Windows không có local (VM không có Windows/.NET — T-001/S6 vẫn mở, thuộc chủ sản phẩm): bằng chứng Windows là CI `windows-latest` + test ghim hash chạy cả 2 nền tảng. (5) Bench baseline không phải `bench/results.json` (gitignored, D8) mà là `bench/baseline.json` được commit (OQ-073). (6) Hai chỗ spec ghi Node 20 (§13, §15.1) đã lỗi thời so với A16 — bằng chứng lấy theo A16, không sửa chữ spec trong P0.7 (OQ-072). (7) "Đường async" ở §15.5 là `stepOnceAsync` + `SIM-E002` đã có từ P0.4 (T6), không phải C1/`requiresAsync` của P0.8 — đã kiểm code, ghi rõ ở bảng §15 dưới.

**Phạm vi (M0 §11, §13, §15; PROMPTS P0.7; AMENDMENTS A16–A19, D8; OQ-071…073):** `docs/architecture.md`, `docs/semantics.md` (phần M0), 7 ADR, `docs/diagnostics.md` (chỉ regen + `--check`, không sửa tay), `README.md` (viết lại), kiểm `AGENTS.md` theo 9 điểm §11 (102 dòng ≤ 120 — chỉ sửa nếu thiếu), hardening: bật coverage theo §13 + test ghim hash (§15.6) + baseline bench + so sánh hồi quy > 20% ở job bench CI, chạy toàn bộ gate local + CI, kiểm Windows qua CI. **Không làm:** P0.8, P0.9 PWA, code mới ngoài 3 mục hardening trên + sửa lỗi gate tối thiểu nếu phát sinh (quy tắc: sửa tối thiểu, ghi lý do, không đổi hành vi, không hạ ngưỡng).

**Thiết kế nhỏ nhất:** Docs viết từ code + STATE §4 + AMENDMENTS, không viết từ trí nhớ: mỗi khẳng định trong `architecture.md`/`semantics.md` trỏ về file code hoặc test (vd: thứ tự bước → `orchestrator.ts` + golden T1–T8; quyền ghi tag → `checkWrite` + TAG-E002). `semantics.md` ghi nhãn từng điểm **VERIFIED** (có test) / **UNVERIFIED** (chưa có test trực tiếp — không bịa test). ADR theo đúng `0000-template.md` (mỗi file ≤ 1 trang: bối cảnh, lựa chọn, quyết định, hệ quả, chỉ báo sai). Coverage: bật `--coverage` ở job `test` (provider `@vitest/coverage-v8` — kiểm quy tắc ≥ 14 ngày ở triển khai; nếu bản hiện tại vi phạm thì ghim bản cũ đủ 14 ngày), ngưỡng `thresholds` theo §13 (kernel/schemas ≥ 85% dòng, project ≥ 80%); đo trước — nếu dưới ngưỡng thì bổ sung test tối thiểu, **không hạ ngưỡng**. Baseline bench: `bench/baseline.json` (5 số từ lần chạy P0.7, trung vị 5 mẫu) + `scripts/check-bench-regression.mjs` (đọc `results.json`, vượt > 20% → in `::warning::`, exit 0 — cảnh báo, không fail).

**Bảng đối chiếu M0 §15 (1–12) — kết quả kiểm ở plan (triển khai kiểm lại bằng lệnh + ghi số):**

| # | Tiêu chí §15 | Kết luận ở plan | Bằng chứng / việc P0.7 phải làm |
|---|---|---|---|
| 1 | Gate xanh Linux + Windows, Node 20 và 22 | **ĐẠT MỘT PHẦN** | CI check + test (ubuntu/windows) + e2e xanh qua PR #8–#13. **Node 20 không chạy theo A16** (OQ-072) — bằng chứng lấy theo A16 (Node 22). **Coverage §13 CHƯA có** (`pnpm test` không `--coverage`) → P0.7 bật coverage + ngưỡng. `pnpm install --frozen-lockfile` trong `~/workspace/vcs` **CHƯA CHẠY** (EPERM, OQ-007) — bằng chứng local qua bản sao `/tmp` + CI. |
| 2 | Web hello-tags: Run → simTime tăng; Pause/Step/Reset đúng (e2e xanh) | **ĐẠT** | P0.6: e2e E1–E5 xanh local (5/5) + job CI `e2e`. P0.7 chỉ chạy lại, không viết thêm. |
| 3 | `vcs validate` báo lỗi đúng dòng/cột cho ≥ 10 lỗi mẫu; exit 0/2/3 | **ĐẠT** (đếm lại ở triển khai) | yaml 21 + project/tags 50 + load 23 test (P0.2); CLI validate 5 `it`. P0.7 liệt kê đủ 10 mẫu (cú pháp YAML, sai schema, trùng tag, controller không tồn tại, khóa lạ + gợi ý, thiếu file, schemaVersion, stepMs=0, …) + chạy `vcs validate` trên fixture lỗi, assert dòng/cột + exit code. |
| 4 | TagDB: mọi quy tắc §6.2 có test; không cấp phát `get/set`; bench §12.4 | **ĐẠT** | TagDB 47 test (≥ 40) + property test chuỗi ghi/flush (P0.3); heap < 1 MB sau 10M thao tác; bench TagDB 4/4 PASS (51,5M ops/s; flush 0,3 µs / 0,087 ms). |
| 5 | Orchestrator: thứ tự bước đúng §6.7; snapshot/restore hash giống hệt; `isolate` không sập; đường async hoạt động; async trong `stepOnce()` → `SIM-E002` | **ĐẠT** | Golden T1–T8 + property test hash (P0.4); T6 async: `stepOnce()` gặp Promise → `SIM-E002`, `stepOnceAsync()` await giữ thứ tự pha, `resetAllAsync` (orchestrator.ts:161, test:431). **Ghi rõ:** C1 (`asyncStep?`/`requiresAsync()`/service tự chọn async) là P0.8, **không** thuộc §15.5 — §15.5 chỉ đòi đường async M0 đã có. |
| 6 | `vcs run examples/hello-tags --until 5s --hash` cùng hash trên Windows + Linux + qua lần chạy | **ĐẠT MỘT PHẦN** | Tất định qua lần chạy đã có test (CLI `run.test.ts`: `--until 5s` cho cùng hash qua 2 lần chạy; test này chạy cả trên CI Windows và Linux). **Giá trị hash chưa ghim** → P0.7 thêm 1 test ghim hash (giá trị lấy từ lần chạy local, CI Windows + Linux cùng assert một giá trị) mới chứng minh được "cùng hash trên Windows và Linux". |
| 7 | Lint chặn `Date.now/Math.random/...` ở package lõi (có test), không chặn allow-list | **ĐẠT** | Probe test trong `tests/tooling-gates.test.ts`: chặn `Date.now` ở kernel, `Math.random` ở schemas; không chặn ở `apps/*` (B10). |
| 8 | Đồ thị phụ thuộc bị ép; `apps/web` không kéo `kernel` | **ĐẠT** | Probe depcheck: chặn kernel import `@vcs/project` (`kernel-deps`), chặn web import `@vcs/kernel` (`web-deps`); depcheck xanh 87 module/148 dep (P0.6). |
| 9 | Mọi mã chẩn đoán đã đăng ký; `docs/diagnostics.md` sinh tự động và khớp | **ĐẠT** | 24 mã (PRJ 12 E + 2 W, SIM 3 E + 1 W, TAG 3, WS 3); `pnpm docs:diagnostics --check` khớp qua mọi PR. |
| 10 | Server: giao thức đúng schema, `tag.write` non-free bị từ chối, giới hạn kích thước/Origin, `timeScale max` không trễ quá ngưỡng | **ĐẠT** | WS 22 test (P0.5: hello/subscribe/run/pause/step/reset/timeScale/write ok + denied TAG-E002/lagging/64 KB→1009/Origin/9-conn). Drift: A18 — máy yên p95 6–7 ms ≤ 50 ms (§12.4); gate assert cap 150 ms (tripwire) + stepCount tăng. |
| 11 | Có `AGENTS.md`, `README.md`, 6 ADR, `architecture.md`, `semantics.md` (phần M0) | **CHƯA ĐẠT — PHẠM VI P0.7** | `AGENTS.md` ✓ (102 dòng ≤ 120; kiểm lại 9 điểm §11 ở triển khai). `README.md` cần viết lại (hiện ghi "M0 chưa bắt đầu"). 6 ADR + 0007, `architecture.md`, `semantics.md` chưa có. |
| 12 | Không `any` ngoài ranh giới I/O đã validate; mọi lỗi nêu mã + vị trí/đối tượng + hướng sửa | **ĐẠT** (spot-check ở triển khai) | `grep ': any\|as any'` ở `packages/` + `apps/` (không test) = 0 kết quả (kiểm 2026-11-24). Lỗi qua `Diagnostic` + `DiagnosticCatalog` (mỗi mã có gợi ý sửa trong `docs/diagnostics.md`). |

**Mục chưa đạt cuối plan (3 mục):** §15.1 (coverage chưa bật + ghi chú Node 20 theo A16), §15.6 (chưa ghim giá trị hash), §15.11 (docs + ADR — phạm vi P0.7). Không mục nào thuộc P0.8/P0.9. G0 nghiệm thu M0 chỉ làm sau khi cả 3 mục này xanh + CI PR P0.7 xanh.

**Ví dụ tính tay — bảng kiểm §15: mục nào tự kiểm được local, mục nào chỉ CI Windows chứng minh được (P0.7 là docs nên "tính tay" = bảng kiểm này):**

| Nhóm | Kiểm local được (VM Linux) | Chỉ CI Windows chứng minh được |
|---|---|---|
| §15.2, 3, 4, 5, 7, 8, 9, 10, 11, 12 | Có — chạy `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check && build && bench` + đọc docs/ADR + đếm test/mã | Không cần |
| §15.1 (phần Windows) | Không — VM không có Windows/.NET | Có — job `test` windows-latest xanh |
| §15.6 (hash Win == Linux) | Không — chỉ chạy được một nền tảng | Có — test ghim hash phải xanh cả 2 job `test` (ubuntu + windows) |
| `pnpm install --frozen-lockfile` trong `~/workspace/vcs` | **CHƯA CHẠY** (EPERM, OQ-007) — bằng chứng thay thế: bản sao `/tmp` (exit 0) + CI install xanh | CI install xanh cả 2 OS |

**Mơ hồ (phân loại):** **Tier A (tự quyết):** cấu trúc `architecture.md` (sơ đồ pha + luồng dữ liệu + đồ thị phụ thuộc + hướng dẫn thêm package/extension/lệnh CLI, theo §11); thứ tự viết ADR 0001→0007; tên file ADR (`0001-package-jit-monorepo.md` … `0007-main-guard-tsup.md`); bố cục README (Cài đặt / Chạy hello-tags / Bảo mật cục bộ / Tài liệu). **Tier B (mặc định + ghi OQ):** OQ-071 (7 ADR thay vì đúng 6), OQ-072 (bằng chứng §15.1 theo A16, không sửa chữ spec), OQ-073 (`bench/baseline.json` + script so sánh, warning không fail). **Tier C: không có mục chặn dự kiến** — nếu §15 mục nào đỏ ở triển khai (coverage dưới ngưỡng, hash ghim lệch Win/Linux, bench vượt 20%) thì dừng mục đó, ghi OWNER-INBOX + OQ, **không hạ ngưỡng, không sửa kỳ vọng**; quy tắc này là mặc định của plan, không cần hỏi trước.

**File (mới/sửa):**

| File | Nội dung |
|---|---|
| `docs/architecture.md` | Mới: sơ đồ pha + luồng dữ liệu `plant → TagDB → IoBus → controller → TagDB → plant`, hooks, snapshot; đồ thị phụ thuộc (§3.5); hướng dẫn thêm package/extension/lệnh CLI |
| `docs/semantics.md` | Mới (phần M0): 7 điểm §11 (thời gian ms nguyên; thứ tự bước; plant trước controller; trễ 1 bước; thông báo theo lô; `flush` chỉ phát khi khác; quyền sở hữu tag) + điểm đã quyết OQ-014/015/022/026/030/054/055; mỗi điểm nhãn VERIFIED/UNVERIFIED |
| `docs/adr/0001-package-jit-monorepo.md` | ADR 0001 (§11): package JIT (`exports` → `src/index.ts`) + monorepo pnpm + Turborepo — nguồn: P0.1, A14/A15 |
| `docs/adr/0002-simulation-runs-in-server.md` | ADR 0002 (§11): mô phỏng chạy trong server Node, UI qua WS; Worker là tùy chọn sau — nguồn: A10/E6, D-004 |
| `docs/adr/0003-integer-ms-time-pacer.md` | ADR 0003 (§11): thời gian nguyên ms + Pacer tách biệt (không `SimClock.setTimeScale`) — nguồn: A5, OQ-022, §16 |
| `docs/adr/0004-tagdb-handle-batch-notify.md` | ADR 0004 (§11): TagDB theo handle + thông báo theo lô tại `flush()` — nguồn: P0.3 (OQ-014/015/018), A17 (flush duyệt dirty list) |
| `docs/adr/0005-simcomponent-phases-extension.md` | ADR 0005 (§11): SimComponent/phases/extension + `throw`/`isolate` — nguồn: P0.4 (OQ-030 interface cấu trúc, hooks) |
| `docs/adr/0006-diagnostic-catalog.md` | ADR 0006 (§11): Diagnostic + catalog mã, `docs/diagnostics.md` sinh tự động — nguồn: P0.2 (D6), 24 mã |
| `docs/adr/0007-main-guard-tsup-split.md` | ADR 0007 (OQ-071): tách `main()` ra `main.ts`, `index.ts` export-only; tsup `external: ['yaml']` (+ fastify/* ở CLI) — nguồn: P0.5, STATE §4 (hoãn từ P0.5) |
| `README.md` | Viết lại: cài đặt (`pnpm install --frozen-lockfile`), chạy `pnpm vcs serve examples/hello-tags` (mở `http://127.0.0.1:4170`), cảnh báo bảo mật cục bộ (bind 127.0.0.1, không auth, kiểm Origin); bỏ dòng "M0 chưa bắt đầu" |
| `AGENTS.md` | Chỉ sửa nếu kiểm 9 điểm §11 thấy thiếu (hiện 102 dòng ≤ 120) — không viết lại toàn bộ |
| `docs/diagnostics.md` | Chỉ regen (`pnpm docs:diagnostics`) + `--check` — không sửa tay (D8) |
| `bench/baseline.json` | Mới: 5 số baseline từ lần chạy bench P0.7 (trung vị 5 mẫu) — nguồn cho so sánh hồi quy (OQ-073) |
| `scripts/check-bench-regression.mjs` | Mới: so `bench/results.json` với `bench/baseline.json`, vượt > 20% → `::warning::`, exit 0 |
| `.github/workflows/ci.yml` | Job `bench`: thêm bước so sánh hồi quy sau `pnpm bench`. Job `test`: thêm coverage (`--coverage` + ngưỡng §13) |
| `package.json` (+ `pnpm-lock.yaml`) | devDep `@vitest/coverage-v8` nếu cần (kiểm quy tắc ≥ 14 ngày ở triển khai); script coverage nếu cần — không thêm dependency khác |
| `vitest.workspace.ts` / config coverage | Ngưỡng coverage §13 (kernel/schemas ≥ 85% dòng, project ≥ 80%) — file config cụ thể xác định ở triển khai |
| `apps/cli/src/commands/run.test.ts` | +1 test ghim hash `vcs run examples/hello-tags --until 5s --hash` (§15.6; giá trị lấy từ lần chạy local ở triển khai) |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§14) + OQ-071…OQ-073 |

**Test (P0.7 — hardening, không test tính năng mới):** +1 test ghim hash (§15.6); coverage: bật + đo, bổ sung test tối thiểu nếu dưới ngưỡng §13 (không hạ ngưỡng); bench: chạy lại 5 mẫu lấy trung vị làm baseline + kiểm script hồi quy (giả lập results.json vượt 20% → warning xuất hiện, exit 0). Tổng test sau P0.7: ≥ 439 (438 + 1 ghim hash; + thêm nếu coverage đòi). **Gate P0.7:** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + `bench` + bảng §15 đủ 12 mục có bằng chứng + CI (check + test ubuntu/windows + e2e ubuntu + bench manual/nightly) xanh.

**Rủi ro + cách kiểm:** (1) Coverage dưới ngưỡng §13 (chưa từng đo) — đo trước bằng `--coverage`; nếu dưới ngưỡng thì liệt kê file thiếu, bổ sung test tối thiểu; không hạ ngưỡng, không đổi config để né file. (2) Hash ghim lệch giữa Windows và Linux — nếu CI Windows đỏ test ghim hash trong khi Linux xanh thì đó là phát hiện khác biệt nền tảng thật (nghi đầu tiên: `hashText`/EOL/đường dẫn trong hash); điều tra nguyên nhân gốc, không đổi kỳ vọng. (3) Baseline bench trên VM chia sẻ dao động > 20% giữa các lần chạy → cảnh báo giả — lấy trung vị 5 mẫu làm baseline, so sánh theo trung vị; ghi rõ độ dao động trong STATE. (4) ADR 0007 vượt số lượng "6 ADR" của §11/§15.11 — đã ghi OQ-071 (7 ⊇ 6, không vi phạm chữ "có 6 ADR").

**Ngoài phạm vi:** P0.8 (`applyInbox`, `validateTagValue`, `files.comms`/`files.hmi`, `comms.status`/`comms.log`, `asyncStep`/`requiresAsync`, `sym:`), P0.9 PWA, sửa package khác ngoài danh sách trên, sửa chữ spec (§13/§15.1 — xem OQ-072), đóng T-001/S6 (máy Windows thật thuộc chủ sản phẩm), G0 (gói nghiệm thu M0 — làm sau P0.7).

## Kết quả triển khai P0.7 (2026-11-24, xong local — CHƯA mở PR)

**Đã làm:** `docs/architecture.md` + `docs/semantics.md` (phần M0, nhãn
VERIFIED/UNVERIFIED) + 7 ADR (0001–0007) + `README.md` viết lại +
`docs/diagnostics.md` regen (24 mã, `--check` khớp) + coverage bật
(`@vitest/coverage-v8@4.1.12`, 2026-10-15, thỏa ≥ 14 ngày; ngưỡng dòng theo
glob §13) + 1 test ghim hash §15.6 + `bench/baseline.json` (trung vị 5 mẫu) +
`scripts/check-bench-regression.mjs` + job bench CI gọi script. `AGENTS.md`
**không sửa** (102 dòng ≤ 120, đủ 9 điểm §11 — kiểm lại ở dưới).

**Gate ĐÃ CHẠY (bản chính, sau khi đồng bộ `node_modules` từ `/tmp/vcs-p07`
install thật, theo OQ-012):** lint 0 lỗi; typecheck sạch (root + web);
depcheck "✔ no dependency violations found (87 modules, 148 dependencies)";
test **439 passed / 35 file** (kèm coverage, không lỗi ngưỡng);
test:e2e **5 passed** (14,0 s); review:cheats SẠCH (109 file);
`docs:diagnostics --check` khớp (24 mã); build 3/3 (turbo, 0 cached lần đầu,
3,29 s lần sau); bench TagDB 4/4 PASS (set/get 51 658 338 ops/s ≥ 10M; flush
5000/0 đổi 0,3 µs ≤ 50; flush 1000 đổi + 1 sub 0,084 ms ≤ 1; heap −0,05 MB
< 1), orchestrator **508 058 bước/s** PASS (≥ 100 000). Bản `/tmp`: test
439/439 + e2e 5/5, bench 5 lần lấy trung vị (xem baseline).

**Coverage dòng (§13, đo bằng `--coverage`, provider v8):** kernel **97,66%**
(627/642, ngưỡng ≥ 85%), schemas **95,92%** (329/343, ≥ 85%), project
**97,83%** (90/92, ≥ 80%) — cả 3 PASS với biên lớn, **không cần bổ sung
test**. Toàn repo 91,36% dòng. (apps/cli 78,12%, apps/web 76,16% — không có
ngưỡng §13, chỉ đo.)

**Hash ghim (§15.6):** `vcs run examples/hello-tags --until 5s --hash` chạy
trực tiếp 2 lần đều cho `21096ab25e36d6e3a31850ceccea482a3f58fffedcd67da625eb2cff7e8b1d53`
— test ghim đúng giá trị này (`run.test.ts`), chạy trong suite 439.
Bằng chứng "cùng hash trên Windows và Linux" chỉ có khi CI job `test`
windows-latest xanh (CHƯA CHẠY — chờ PR).

**Sửa test đỏ (nguyên nhân gốc, không sửa kỳ vọng):** bật `--coverage` làm
test heap TagDB (10M set/get) timeout 5 s — v8 chèn bộ đếm vào mọi hàm nên
vòng lặp chạy chậm hơn nhiều (chi phí đo, không phải hành vi đổi). Sửa:
timeout riêng 60 s cho test đó (`tags.test.ts`), khẳng định heap < 1 MB
không đổi → xanh. Không sửa golden/ngưỡng.

**Bench baseline (5 lần `pnpm bench`, trung vị):** set/get 45 354 782 ops/s
(phạm vi 5 lần: 36,9M–52,2M); flush 0 đổi 0,15 µs (0,14–0,27); flush 1000
đổi 0,063 ms (0,061–0,105); heap −0,04 MB; orchestrator 411 614 bước/s
(337 259–488 762). Độ dao động lớn trên VM chia sẻ — đúng như rủi ro (3) ở
plan. **Phát hiện:** script hồi quy (theo đúng quy tắc plan: > 20% → warning)
cảnh báo cả trên dữ liệu dùng làm baseline (lần chạy 5/5: flushNoChangeUs
+73%, flushChangesMs +67%; lần chạy ở bản chính: +100% / +33%) — vì các số
flush ở thang sub-µs, chênh tuyệt đối chỉ 0,11 µs / 0,021 ms trong khi ngưỡng
spec là 50 µs / 1 ms. Script **không fail** (exit 0, đúng thiết kế); cảnh báo
flush là nhiễu đo, không phải hồi quy thật. Đề xuất cho sau này (không làm ở
P0.7): thêm ngưỡng tuyệt đối (chỉ cảnh báo khi giá trị cũng gần ngưỡng spec).
Kiểm script: giả lập results.json giảm 27–34% (orchestrator 300 000,
set/get 30 000 000) → 4 `::warning::`, exit 0; thiếu baseline → warning bỏ
qua, exit 0.

**Sửa so với plan §14 (ghi lại):** (1) TagDB có **42** test (đếm `it(` trong
`tags.test.ts`), không phải 47 như plan ghi — vẫn ≥ 40 theo §12.1. (2) Ngưỡng
coverage cấu hình **theo glob** trong `vitest.config.ts` (Vitest 4 hỗ trợ
ngưỡng theo glob — đã kiểm code provider `resolveThresholds`), không cần
script kiểm riêng. (3) `coverage/` đã có trong `.gitignore` từ trước (dòng
5) — không cần thêm.

**Bảng đối chiếu M0 §15 (kiểm lại ở triển khai):**

| # | Tiêu chí §15 | Kết luận | Bằng chứng |
|---|---|---|---|
| 1 | Gate xanh Linux + Windows, Node 20 và 22 | **ĐẠT MỘT PHẦN** | Local Linux xanh đủ gate (kèm coverage). Node 20 không chạy theo **A16** (OQ-072) — bằng chứng lấy theo A16 (Node 22). `pnpm install --frozen-lockfile` trong `~/workspace/vcs` **CHƯA CHẠY** (EPERM, OQ-007); bằng chứng thay thế: `/tmp/vcs-p07` install exit 0 + CI. Windows: chỉ CI job `test` windows-latest chứng minh được (chờ PR). |
| 2 | Web hello-tags: Run → simTime tăng; Pause/Step/Reset đúng (e2e xanh) | **ĐẠT** | e2e E1–E5 xanh local 5/5 (14,0 s) + job CI `e2e`. |
| 3 | `vcs validate` báo lỗi đúng dòng/cột cho ≥ 10 lỗi mẫu; exit 0/2/3 | **ĐẠT** | Chuỗi kiểm tra lỗi: yaml 21 + project 15 + tags 16 + load 13 test; mẫu có dòng/cột: tab indent, khóa trùng, flow mapping không đóng, khóa bắt buộc thiếu, nhiều lỗi sắp theo vị trí, `locate()` tags[0].kind, BOM+CRLF, văn bản rỗng, vendor sai dòng, trùng tag không phân biệt hoa/thường (PRJ-E004), stepMs=0 (PRJ-E007), khóa lạ + lỗi type, chỉ comment. Kiểm tay: `vcs validate` trên fixture lỗi → `vcs.project.yaml:5:23 error PRJ-E007`, `11:1 warning PRJ-W001`, exit 2. CLI validate 5 test (exit 0/2/3). |
| 4 | TagDB: mọi quy tắc §6.2 có test; không cấp phát `get/set`; bench §12.4 | **ĐẠT** | TagDB **42** test (≥ 40); property test chuỗi ghi/flush; heap < 1 MB sau 10M ops (test, timeout 60 s khi đo coverage); bench TagDB 4/4 PASS. |
| 5 | Orchestrator: thứ tự bước đúng §6.7; snapshot/restore hash giống hệt; `isolate` không sập; đường async hoạt động; async trong `stepOnce()` → `SIM-E002` | **ĐẠT** | Golden T1–T8 + property test hash; T6 async (`stepOnce()` → SIM-E002, `stepOnceAsync()` await giữ thứ tự pha, `resetAllAsync`). C1 (`asyncStep?`/`requiresAsync()`) là P0.8, không thuộc §15.5. |
| 6 | `vcs run examples/hello-tags --until 5s --hash` cùng hash trên Windows + Linux + qua lần chạy | **ĐẠT MỘT PHẦN** | Tất định qua lần chạy: test cũ (2 lần chạy cùng hash) + **test ghim mới** giá trị `21096ab2…1d53` (đã chạy kiểm chứng local 2 lần). "Cùng hash trên Windows và Linux": chỉ CI job `test` windows-latest xanh mới chứng minh được (chờ PR). |
| 7 | Lint chặn `Date.now/Math.random/...` ở package lõi (có test), không chặn allow-list | **ĐẠT** | Probe test `tests/tooling-gates.test.ts` (10 test): chặn `Date.now` ở kernel, `Math.random` ở schemas; không chặn ở `apps/*` (B10). |
| 8 | Đồ thị phụ thuộc bị ép; `apps/web` không kéo `kernel` | **ĐẠT** | Probe depcheck (`kernel-deps`, `web-deps`); depcheck xanh 87 module/148 dep. |
| 9 | Mọi mã chẩn đoán đã đăng ký; `docs/diagnostics.md` sinh tự động và khớp | **ĐẠT** | 24 mã (PRJ 12 E + 2 W, SIM 3 E + 1 W, TAG 3, WS 3); regen + `--check` khớp. |
| 10 | Server: giao thức đúng schema, `tag.write` non-free bị từ chối, giới hạn kích thước/Origin, `timeScale max` không trễ quá ngưỡng | **ĐẠT** | WS 23 test (hello/subscribe/run/pause/step/reset/timeScale/write ok + denied TAG-E002/lagging/64 KB→1009/Origin/9-conn). Drift: A18 — máy yên p95 6–7 ms ≤ 50 ms; gate assert cap 150 ms + stepCount tăng. |
| 11 | Có `AGENTS.md`, `README.md`, 6 ADR, `architecture.md`, `semantics.md` (phần M0) | **ĐẠT** | `AGENTS.md` 102 dòng ≤ 120, đủ 9 điểm §11 (kiểm lại từng điểm ở triển khai — không sửa). `README.md` viết lại. **7 ADR** (0001–0006 theo §11 + 0007 main-guard, OQ-071). `architecture.md` + `semantics.md` mới. |
| 12 | Không `any` ngoài ranh giới I/O đã validate; mọi lỗi nêu mã + vị trí/đối tượng + hướng sửa | **ĐẠT** | `grep ': any\|as any'` ở `packages/` + `apps/` (không tính test) = 0 kết quả. Lỗi qua `Diagnostic` + catalog (mỗi mã có gợi ý sửa trong `docs/diagnostics.md`). |

**Kết luận §15:** 10/12 ĐẠT, 2 ĐẠT MỘT PHẦN (§15.1, §15.6) — phần còn lại
của 2 mục này chỉ CI Windows chứng minh được (test ghim hash + job `test`
windows-latest). Không mục nào đỏ ở triển khai. G0 nghiệm thu M0 làm sau khi
PR P0.7 merge + CI xanh.

**OQ-071…073 đóng ở P0.7** (tier B, đã áp dụng): OQ-071 — viết 7 ADR;
OQ-072 — bằng chứng §15.1 theo A16, không sửa chữ spec; OQ-073 —
`bench/baseline.json` + script so sánh, warning không fail.

## 15. Kế hoạch P0.8 — Vá trước giao diện M4/M5: applyInbox, validateTagValue, files.comms/hmi, protocol additive, asyncStep/requiresAsync, sym: (plan-first, 2026-11-24)

**Điểm xuất phát:** M0 đã ký 2026-11-24 (G0 PR #15 `b7e764e`, 12/12 §15 ĐẠT; Windows 439/439 sau fix OQ-074 PR #16 `cda44d3`; D-001/D-004 đã quyết; `main` đã có M0 ở `31c7200`; develop head `17790f1` sau PR #17). Nhánh plan `m0/p0.8-interfaces` từ `9ca4964` (= nội dung develop sau merge PR #17). Tổng test hiện tại **439/439** (35 file); CI 8 successful + 2 skipped. PROMPTS P0.8: "áp TRƯỚC các điều chỉnh giao diện rẻ... Mỗi thứ có test; KHÔNG thêm chức năng ngoài danh sách. Gate: toàn bộ test M0 vẫn xanh + test mới; không đổi hành vi hiện có."

**Phát hiện quan trọng khi đọc code (2/7 mục đã có sẵn — KHÔNG code lại):**
- `orchestrator.applyInbox()` **đã có** (`packages/kernel/src/orchestrator.ts:146`, từ P0.4 theo D4): drain inbox tại `clock.nowMs()`; `SimulationService` gọi nó khi PAUSED/IDLE rồi `tags.flush()` (`apps/server/src/sim-service.ts:392-393`); test đã có (`orchestrator.test.ts:585`). P0.8 chỉ chạy lại test hiện có, không sửa hàm này.
- Địa chỉ `sym:` **đã chấp nhận ở schema** (`isValidAddressLight`, `packages/schemas/src/tags.ts:20`, C2 từ P0.2; test `tags.test.ts:29-35`: `sym:Motor.Start`, `sym:DB1.MyVar` hợp lệ, `sym:` rỗng không hợp lệ). `TagAddressMap` hiểu `sym:` (phân giải symbolic → offset) là P1.4/P5.7, không phải P0.8. P0.8 chỉ thêm test mức `loadProject` (xem dưới).

**Hiểu biết (tóm tắt):** (1) P0.8 là "vá giao diện", không phải tính năng: 7 mục, 2 đã có sẵn, 5 cần code mới — tất cả đều **cộng thêm** (trường optional, hàm export mới, key schema có default, message mới trong union) và **không đổi hành vi** của bất kỳ đường chạy hiện có nào. (2) Server **không phát** message mới nào ở P0.8; web không đổi; `SimulationService` không đổi hành vi — validate trước khi ghi là P4.1 (broker), chuyển sang `stepOnceAsync` theo cờ là P5.1, đặt `locked = true` là P4.1/P5.1. (3) Hai hình dạng chưa được spec ghim (`TagValueError`, envelope `comms.*`) → đề xuất mặc định + OQ tier B (OQ-075/076/077), không hỏi trước. (4) Không dependency mới, không mã diagnostic mới, không đổi `.dependency-cruiser.cjs` (không thêm package, không thêm hướng import mới), không ADR mới (quyết định đã có ở AMENDMENTS B/C). (5) `PROTOCOL_VERSION` giữ 1 — test hiện có assert (`protocol.test.ts:5-7`). (6) `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước; vì không có dependency mới nên `pnpm-lock.yaml` phải **không đổi** (diff lockfile xuất hiện là cờ đỏ, dừng kiểm tra).

**Phạm vi (PROMPTS P0.8; AMENDMENTS B2, B3, B4-schema, B5, C1, C2; M4 §2–§5, §10.1; M5 §2 hàng 1–2, 5):**

| File | Nội dung |
|---|---|
| `packages/kernel/src/tags.ts` | `validateTagValue(type, v)` + `TagValueError` (OQ-075); refactor `validateValue` nội bộ dùng nó (giữ nguyên thông điệp `TAG-E001`) |
| `packages/kernel/src/index.ts` | Export `validateTagValue` + `TagValueError` |
| `packages/kernel/src/component.ts` | `ControllerAdapter.asyncStep?: boolean` (C1) |
| `packages/kernel/src/orchestrator.ts` | `requiresAsync(): boolean` (C1) |
| `packages/schemas/src/project.ts` | `files.comms` (default `'comms/comms.yaml'`), `files.hmi` (default `'hmi/'`) + `PROJECT_SHAPE` |
| `packages/schemas/src/protocol.ts` | `sim.state.locked?` + schema `comms.status`/`comms.log` + thêm vào `serverMessageSchema` (OQ-076/077) |
| `packages/kernel/src/tags.test.ts` | Test `validateTagValue` (bảng tính tay dưới) + tương đương với `TagDB.write` |
| `packages/kernel/src/orchestrator.test.ts` | Test `requiresAsync` + `stepOnce`/`stepOnceAsync` với adapter async |
| `packages/schemas/src/project.test.ts` | Test `files` defaults/explicit + không `PRJ-W001` |
| `packages/schemas/src/protocol.test.ts` | Test message mới + `locked` optional + `PROTOCOL_VERSION` 1 |
| `packages/project/src/load.test.ts` | Test load project có địa chỉ `sym:` + hash hello-tags không đổi |
| `docs/semantics.md` | Thêm mục §11 ngắn: `validateTagValue` TYPE/RANGE + `requiresAsync` + `locked?` chưa phát (nhãn VERIFIED) |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§15) + OQ-075…081 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, file chạm tới, chỗ KHÔNG làm):**

1. **`orchestrator.applyInbox()` (B2) — ĐÃ CÓ, không code.** Chỉ chạy lại test hiện có (`orchestrator.test.ts:585`). Lưu ý đã kiểm: định nghĩa M4 §2 hàng 2 nói "chạy lệnh chờ rồi `tags.flush()`" — code hiện tại chỉ drain, service tự `flush()` sau (`sim-service.ts:393`); **giữ nguyên cách tách này**, không gộp `flush()` vào `applyInbox()` (đổi hành vi + test hiện có). Chốt "cấm gọi trong bước" chưa có → OQ-079 (để P4.1).
2. **`validateTagValue` (B3, M4 §3 hàng 3 + §4.2) — hàm mới ở kernel, không đổi hành vi ghi.** Đặt trong `packages/kernel/src/tags.ts` (cạnh `TYPE_RANGES` + `validateValue` nội bộ đã có), export từ `@vcs/kernel`:
```ts
export interface TagValueError { kind: 'TYPE' | 'RANGE'; message: string }
export function validateTagValue(type: DataType, v: TagValue): TagValueError | undefined
```
Quy tắc tách (OQ-075): TYPE = sai kiểu JS (Bool cần boolean, String cần string, kiểu số cần number); RANGE = number ngoài khoảng kiểu hoặc không nguyên với kiểu nguyên; Real/LReal chấp nhận mọi số kể cả NaN/±Infinity; Time: số nguyên ≥ 0. `validateValue` nội bộ refactor thành `const e = validateTagValue(type, v, ...); if (e) throw new TagError('TAG-E001', message)` — **thông điệp lỗi giữ nguyên văn bản hiện tại** (`${where}: giá trị ... không hợp lệ cho kiểu '...'`), nên mọi test `TAG-E001` cũ vẫn xanh. `validateTagValue` **không normalize** (fround `Real`, `>>> 0` cho DWord/UDInt vẫn chỉ trong `TagDB.write` — test ghim ranh giới này, xem dưới). Đường nóng: trả `undefined` khi hợp lệ → **không cấp phát** ở đường thành công; chỉ cấp phát object lỗi ở đường lỗi (giống `validateValue` hiện tại chỉ throw khi lỗi). `SimulationService.tagWrite` **không** dùng hàm mới ở P0.8 (validate trước ghi + trả `TAG-E001` đồng bộ là việc của broker P4.1; hành vi hiện tại — lỗi kiểu/khoảng phát thành diagnostic `SIM-E001` trong drain theo OQ-021 — giữ nguyên).
3. **`files.comms` / `files.hmi` (B5, M4 §2 hàng 5) — chỉ schema + default, loader không đổi.** `projectSchema.files` thêm `comms: z.string().default('comms/comms.yaml')`, `hmi: z.string().default('hmi/')`; `PROJECT_SHAPE.files.keys` thêm `'comms', 'hmi'` (không thêm thì `files.comms` bị `PRJ-W001` khóa lạ). `loadProject` **không đọc** hai file này ở P0.8 (chỉ đọc `files.tags` — `load.ts:91`); hash project chỉ gồm file đã đọc nên hash hello-tags **không đổi** (test ghim, xem dưới). Nạp file `comms.yaml`/`hmi/` là P4.1.
4. **Protocol additive (B4, M4 §2 hàng 4 + §5.3/§5.4/§10.1) — chỉ schema, không phát message.** `PROTOCOL_VERSION` giữ 1. `simStateSchema` thêm `locked: z.boolean().optional()` (`exactOptionalPropertyTypes`: service `simState()` **không** đặt trường này ở P0.8 → không xuất hiện trên dây, hành vi cũ giữ nguyên). Hai schema mới vào `serverMessageSchema` (discriminated union theo `type`, cộng thêm — message cũ parse như cũ):
```ts
// M4 §5.3 GatewayStats, nguyên văn:
const gatewayStatsSchema = z.object({
  state: z.enum(['stopped', 'starting', 'running', 'error']),
  startedAtWallMs: z.number().int().optional(),
  lastError: z.string().optional(),
  clients: z.number().int().min(0), reads: z.number().int().min(0),
  writes: z.number().int().min(0), errors: z.number().int().min(0),
  monitoredItems: z.number().int().min(0).optional(),
  subscriptions: z.number().int().min(0).optional(),
});
const commsStatusSchema = z.object({ type: z.literal('comms.status'),
  gateways: z.array(z.object({ id: z.string(),
    kind: z.enum(['opcua-server', 'modbus-server']),
    stats: gatewayStatsSchema, endpoints: z.array(z.string()) })) });
// M4 §5.4 RingLog entry, nguyên văn (level xem OQ-077):
const commsLogEntrySchema = z.object({ tWallMs: z.number().int(),
  gateway: z.string(), level: z.string(),
  kind: z.enum(['session', 'request', 'write', 'error', 'info']),
  summary: z.string(), detail: z.string().optional() });
const commsLogSchema = z.object({ type: z.literal('comms.log'),
  entries: z.array(commsLogEntrySchema) });
```
(OQ-076: envelope này do M4 không ghim; danh sách adapter ngoài chưa đưa vào `comms.status` — thêm ở P4.1; kind `'s7-server'` là M5/C7, không có ở P0.8.) Server **không gửi** `comms.*` ở P0.8 (chưa có `GatewayManager`/`RingLog` — P4.1/P4.6); web **không đổi** (không xử lý message mới; union thêm variant không phá parse message cũ).
5. **`ControllerAdapter.asyncStep?` + `orchestrator.requiresAsync()` (C1, M5 §2 hàng 1) — cờ + hàm hỏi, không đổi đường chạy.** `component.ts`: `readonly asyncStep?: boolean` trên `ControllerAdapter` (vắng = `false`, đồng bộ). `orchestrator.ts`:
```ts
/** true khi và chỉ khi có ≥ 1 component đã đăng ký là ControllerAdapter với asyncStep === true (OQ-078). */
requiresAsync(): boolean {
  for (const { component } of this.#byId.values()) {
    if ('asyncStep' in component && (component as ControllerAdapter).asyncStep === true) return true;
  }
  return false;
}
```
`LoopbackController`/`FakeController` **không** đặt cờ (đồng bộ như cũ). `stepOnce()` gặp component trả Promise vẫn ném `SIM-E002` như M0 — kể cả khi `requiresAsync()` là true cho adapter khác (caller phải tự chọn `stepOnceAsync`; xem bảng dưới). `SimulationService`/CLI/M3 chuyển sang `stepOnceAsync` theo cờ là **P5.1, không làm ở P0.8**.
6. **Địa chỉ `sym:` (C2, M5 §2 hàng 2) — ĐÃ CÓ ở schema, chỉ thêm test mức load.** `isValidAddressLight` đã chấp nhận `sym:<đường dẫn>` (bất kỳ chuỗi nào sau `sym:`, dài > 4). P0.8 không sửa regex, không sửa `TagDB` (constructor không kiểm địa chỉ — chỉ kiểm `initial`), không sửa `IoBus` (làm việc theo handle/tên, không theo địa chỉ). Test load-level chứng minh project có `sym:` nạp được end-to-end (xem Test).

**Đã loại:** (1) `validateTagValue` đặt ở `@vcs/schemas` — B3 ghi rõ kernel export; schemas đã có `initialMatchesType` cho PRJ-E014, thêm hàm thứ hai vào schemas sẽ nhân bản logic validate sang package thứ ba. (2) Hợp nhất hai bảng `TYPE_RANGES` (kernel vs schemas) — đổi vị trí nguồn sự thật của khoảng kiểu, ngoài phạm vi "chỉ thêm giao diện" (OQ-081; test chéo hai bảng để bắt lệch). (3) Service dùng `validateTagValue` trong `tagWrite` ngay — P4.1 broker (đổi hành vi trả lỗi: `TAG-E001` đồng bộ thay vì `SIM-E001` trong drain). (4) Service/CLI chuyển sang `stepOnceAsync` khi `requiresAsync()` — P5.1. (5) `TagBroker`, tách `@vcs/expr`, `GatewayManager`/`RingLog`, REST `/api/comms/*`, CLI `--no-comms`/`--hmi-readonly`, `vcs comms export` — tất cả P4.1/P4.6. (6) Thu hẹp `comms.log` `level` thành enum — spec không ghim giá trị (OQ-077).

**Bảng tính tay (golden cho test — tính từ M0 §6.2 quy tắc 5 + `TYPE_RANGES`, chưa chạy code):**

`validateTagValue(type, v)` — `—` = `undefined` (hợp lệ):

| type | v | Kết quả | type | v | Kết quả |
|---|---|---|---|---|---|
| Bool | `true` / `false` | — | Int | `32767` | — |
| Bool | `1` / `'true'` | TYPE | Int | `32768` / `1.5` / `'5'` | RANGE / RANGE / TYPE |
| Word | `0` / `65535` | — | DWord | `4294967295` | — |
| Word | `-1` / `65536` | RANGE | DWord | `4294967296` / `-1` | RANGE |
| Real | `NaN` / `+Infinity` | — | SInt | `-128` | — |
| Real | `'x'` | TYPE | SInt | `-129` | RANGE |
| Time | `0` | — | String | `''` | — |
| Time | `-1` / `1.5` | RANGE | String | `5` | TYPE |

Ranh giới validate ≠ normalize (test ghim): `validateTagValue('Real', 0.30000000000000004)` → `—` (không fround ở đây); `tags.write(h, 0.30000000000000004, 'system')` rồi `get` → `Math.fround(...)` (chuẩn hóa chỉ trong `TagDB.write`, như cũ). `validateTagValue('DWord', 4294967295)` → `—`; giá trị ghi vẫn qua `>>> 0` ở `write` như cũ.

`requiresAsync()` (tính từ định nghĩa cờ, không cần chạy bước):

| Component đã đăng ký | `requiresAsync()` | `stepOnce()` với adapter async |
|---|---|---|
| (không có controller) | `false` | n/a |
| chỉ `LoopbackController` | `false` | n/a (đồng bộ) |
| adapter stub `asyncStep: true` | `true` | ném `SIM-E002` (giữ M0) |
| loopback + stub async | `true` | ném `SIM-E002` ở adapter async |
| adapter `asyncStep: false` tường minh | `false` | n/a |

**Test (mục tiêu: ≥ 31 test mới; tổng ≥ 470 = 439 + 31):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| `validateTagValue` (~14) | `packages/kernel/src/tags.test.ts` | Bảng tính tay trên, mỗi ô một case (dùng `it.each` với bảng case dùng chung); tương đương với `TagDB.write`: case lỗi → `write` (validate: true) ném `TagError('TAG-E001')` cùng message; case hợp lệ → `write` thành công; ranh giới validate ≠ normalize (Real fround / DWord `>>> 0` chỉ ở `write`); import từ `@vcs/kernel` (index) để ghim export |
| `files.comms/hmi` (~5) | `packages/schemas/src/project.test.ts` + `packages/project/src/load.test.ts` | `files` vắng → defaults `{ tags: 'tags/tags.yaml', comms: 'comms/comms.yaml', hmi: 'hmi/' }`; `files.comms`/`files.hmi` tường minh được giữ; `files.comms`/`files.hmi` không báo `PRJ-W001`; `loadProject` hello-tags: hash **không đổi** so với giá trị trước P0.8 (ghim ở triển khai: chạy load trên cây trước thay đổi, ghi giá trị, assert sau thay đổi bằng đúng giá trị đó) |
| Protocol additive (~8) | `packages/schemas/src/protocol.test.ts` (+ 1 ở `apps/server/src/ws.test.ts` hoặc `sim-service.test.ts`) | `sim.state` thiếu `locked` → parse ok; `locked: true/false` → parse ok; `locked: 'yes'` → fail; `comms.status` hợp lệ → parse ok; thiếu `stats` / `state` lạ / `kind` lạ → fail; `comms.log` 0 entry + 1 entry đủ trường → parse ok; `kind` lạ / thiếu `summary` → fail; `PROTOCOL_VERSION` vẫn 1 (test đã có, chạy lại); `service.simState()` **không** chứa key `locked` (ghim hành vi P0.8 — P4.1 sẽ sửa test này khi bắt đầu gửi `locked`) |
| `asyncStep`/`requiresAsync` (~6) | `packages/kernel/src/orchestrator.test.ts` | Bảng `requiresAsync` trên (5 case, adapter async là stub local trong file test, không sửa `FakeController`/`LoopbackController`); `stepOnce` với adapter async → ném `SIM-E002`; `stepOnceAsync` với adapter async → chạy đủ pha, `flush()` chạy, `stepCount` tăng |
| `sym:` (~2) | `packages/project/src/load.test.ts` | Project có tag address `sym:"DB_Motor"."M01"."Start"` → `validate` exit 0 + `loadProject` ok, tag có mặt trong catalog với address nguyên văn; (regex `sym:` rỗng đã có test ở schemas — không lặp) |
| `applyInbox` (0 mới) | — | Chạy lại test hiện có `orchestrator.test.ts:585` |

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí `validateTagValue` trong `tags.ts` (cạnh `validateValue`) thay vì file mới; test dùng bảng case dùng chung (`it.each`) cho cả `validateTagValue` và `TagDB.write`; mục §11 mới trong `docs/semantics.md`; thứ tự triển khai các mục (làm theo thứ tự mục 2→6 ở trên, mục 1 chỉ chạy lại test). **Tier B (mặc định + ghi OQ):** OQ-075 (`TagValueError` `{ kind: 'TYPE'|'RANGE', message }`), OQ-076 (envelope `comms.status`/`comms.log` theo M4 §5.3/§5.4, chưa gồm adapter), OQ-077 (`level: string`, không enum), OQ-078 (`requiresAsync` chỉ theo cờ), OQ-079 (chưa thêm chốt "cấm gọi trong bước" cho `applyInbox`), OQ-080 (chưa quyết quy tắc `locked = true` — M4 vs M5/C5), OQ-081 (giữ hai bảng `TYPE_RANGES`, test chéo bắt lệch). **Tier C: không có mục chặn dự kiến** — nếu khi triển khai phát hiện M4/M5 ghi khác về hình dạng đã đề xuất (vd `GatewayStats` có thêm trường bắt buộc) thì dừng mục đó, ghi OQ/SCR, **không tự sửa spec**; nếu test nào đỏ vì hành vi hiện có đổi (không phải do code mới) thì dừng, báo nguyên nhân gốc.

**Rủi ro + cách kiểm:** (1) Hình dạng `comms.*` đề xuất lệch nhu cầu P4.1 thật — giảm thiểu: chỉ thêm trường optional khi mở rộng (additive); server P0.8 không phát nên không client nào phụ thuộc; P4.1 được phép sửa schema kèm test của chính nó. (2) `requiresAsync` theo cờ bỏ sót component trả Promise không đặt cờ — theo thiết kế (OQ-078); `stepOnce` vẫn ném `SIM-E002` nên lỗi ồn ào, không im lặng. (3) Quy tắc `locked` M4 vs M5/C5 chưa quyết — không ảnh hưởng P0.8 vì trường chỉ thêm vào schema, không phát; quyết ở P4.1/P5.1 (OQ-080). (4) Refactor `validateValue` làm lệch thông điệp `TAG-E001` — test tương đương (cùng message) bắt ngay; chạy `pnpm test` sau mỗi bước refactor nhỏ, không refactor lớn một lần. (5) `files` defaults làm đổi hash project — test ghim hash hello-tags bắt ngay; nếu hash đổi thì dừng (loader đã chạm nhầm `files.comms/hmi`).

**Ngoài phạm vi:** `TagBroker` (P4.1); tách `@vcs/expr` (P4.1); `SimulationService` dùng `validateTagValue` trong `tagWrite` (P4.1); service chuyển `stepOnceAsync` theo `requiresAsync` (P5.1); phát `locked = true` (P4.1/P5.1); gửi/nhận `comms.*` ở server/web, REST `/api/comms/*`, `GatewayManager`/`RingLog` runtime (P4.1/P4.6); CLI `--no-comms`/`--hmi-readonly`, `vcs comms export` (P4.6); `TagAddressMap` hiểu `sym:` (P1.4/P5.7); `ControllerIntrospection.readMany`/`listSymbols` (P1.4); Worker transport (A10/E6); P0.9 PWA; đổi `.dependency-cruiser.cjs` (không cần — không thêm package/hướng import; `depcheck` phải xanh như cũ); ADR mới; mã diagnostic mới (`docs/diagnostics.md` giữ 24 mã, `--check` khớp).

**Gate P0.8 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s — `requiresAsync` không nằm trên đường nóng, `validateTagValue` không cấp phát ở đường thành công; nếu bench rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P0.8: **≥ 470**.

**Kết quả triển khai (2026-11-24, nhánh `m0/p0.8-interfaces`):** làm đủ 5 mục code mới + 2 mục đã có sẵn chỉ thêm test; không đổi hành vi (server không phát message mới, web không đổi, hash CLI `21096ab2…1d53` giống hệt 2 lần chạy). **Test mới 68, tổng 507/507 (36 file)** — vượt mục tiêu ≥ 31/≥ 470: validateTagValue 28, requiresAsync 7, files 4, protocol 6, sym: 2, hash pin 1, simState locked 1, test chéo TYPE_RANGES 19. Gate xanh ở bản sao sạch `/tmp/vcs-p08` (install `--frozen-lockfile` thật): lint 0, typecheck sạch, depcheck 82 modules/134 deps, test 507/507 + coverage kernel 97,84%/schemas 95,97%/project 97,83%, e2e 5/5, review:cheats SẠCH, diagnostics --check khớp (24 mã), build 3/3, bench TagDB 4/4 PASS (set/get 50,6M ops/s) + orchestrator 447.228 bước/s, regression exit 0. `pnpm-lock.yaml` không đổi. OQ-075…081 đóng (đã áp dụng). Hình dạng M4/M5 khớp đề xuất trong plan — không mục nào phải dừng ghi SCR.

**Chỗ lệch plan (ghi rõ):** (1) `validateTagValue` bản đầu dùng closure `bad` tạo ở mỗi lần gọi → bench set/get rớt còn 4,1M ops/s (FAIL ngưỡng 10M); A/B cùng máy chứng minh do code mới (stash code → 43,6M PASS). Đã sửa: chỉ tính `kind` bằng biến cục bộ, object lỗi chỉ tạo ở đường lỗi — bench sau sửa 50,6M ops/s PASS. Bài học: "không cấp phát ở đường thành công" phải hiểu cả closure, không chỉ object trả về. (2) Plan không liệt kê nhưng bắt buộc theo type mới: 2 fixture test cũ dựng `ProjectConfig` với `files: { tags }` phải thêm `comms`/`hmi` (`builder.test.ts:71`, `sim.test.ts:42`) — hệ quả trực tiếp của thay đổi schema, không đổi hành vi; và `EMPTY_PROJECT_CONFIG` ở `load.ts` tương tự. (3) Regression script cảnh báo 1 mục `flushChangesMs` +285,7% so baseline (0,063 → 0,243 ms) — giá trị tuyệt đối vẫn trong ngưỡng ≤ 1 ms, là nhiễu đo dưới mili-giây đã biết từ P0.7; script chỉ warn, exit 0.

## 16. Kế hoạch P1.1 — runtime-iec: types/memory/layout + vendor-siemens: address (plan-first, 2026-11-25)

**Điểm xuất phát:** M0 đã ký + lên `main` (`31c7200`); P0.8 đã merge PR #19 (merge commit `aecb372`, develop head `aecb372` — parent xác minh qua MCP read, `merged_at` 2026-11-24T17:30:56Z; nhánh local `m0/p0.8-interfaces` HEAD `fd3578e` = nội dung develop sau merge, chỉ STATE.md §1/§2 còn ghi P0.8 "chưa mở PR" — đã cập nhật trong commit plan này). Tổng test hiện tại **507/507** (36 file); CI 8 successful + 2 skipped. PROMPTS P1.1: "runtime-iec: types.ts, memory.ts (big-endian, DataView), layout.ts (DB/struct); vendor-siemens: address.ts. Test chồng lấn %MW/%MB/bit, layout struct theo M1 §3.4. Không làm: parser/interpreter. Gate: test bộ nhớ/địa chỉ/layout xanh; property test ghi-đọc nhiều độ rộng so với mô hình tham chiếu byte-array."

**Hiểu biết (tóm tắt):** (1) P1.1 là nền móng số học/bộ nhớ cho toàn bộ M1: mọi prompt P1.2–P1.7 đều đứng trên `types`/`memory`/`layout`/`address` — sai ở đây thì golden P1.4–P1.7 sai theo, nên bảng tính tay phải tự tính trước, không sao chép số từ implementation. (2) Spec cho đủ thuật toán (§3.2 chồng lấn + ví dụ, §3.3 bảng địa chỉ, §3.4 layout 6 quy tắc) — chỉ 2 điểm gắn `VERIFY` (LReal căn chẵn không căn 8; Array of Bool gói bit) + vài khoảng trống parser (chữ thường, DB0, lỗi ngoài vùng) → mặc định tier B + OQ, không hỏi trước. (3) Hạ tầng đã sẵn, không cần sửa config ngoài 1 dòng ngưỡng coverage: `pnpm-workspace.yaml` bao `packages/*`; root `tsconfig.json` include `packages/*/src/**`; `vitest.config.ts` include `packages/*/src/**/*.test.ts`; `.dependency-cruiser.cjs` đã có rule `runtime-iec-deps` (được import schemas, kernel) + `vendor-siemens-deps` (schemas, runtime-iec); `eslint.config.js` `CORE_FILES` đã gồm `runtime-iec` + `vendor-*` (cấm `Date.now`/`Math.random` — P1.1 không dùng thời gian/ngẫu nhiên, trừ fast-check có seed cố định trong test); `fast-check@4.10.2` đã là root devDep và đã dùng trong test hiện có. (4) `DataType` đã có đủ 13 kiểu M1 §3.1 trong `@vcs/schemas` (`common.ts`: Bool/Byte/Word/DWord/SInt/USInt/UInt/UDInt/Int/DInt/Real/LReal/Time + String dành sẵn); `validateTagValue` + `TagValueError` đã có ở kernel từ P0.8 — P1.1 tái dùng, không viết lại bảng khoảng kiểu. (5) `String` ngoài phạm vi M1 (§1.3: STRING/WSTRING không hỗ trợ) — `types.ts` không định nghĩa kích thước cho nó (OQ-087). (6) 8 "golden" của M1 §12.2 hàng "Bộ nhớ & địa chỉ" ở P1.1 là **bảng tính tay assert bằng unit test** — chưa có golden runner YAML (P1.7) và các case này không cần SCL/SoftPlc (OQ-082).

**Phạm vi (PROMPTS P1.1; M1 §2–3; AMENDMENTS A3, A8, A12, E5):**

| File | Nội dung |
|---|---|
| `packages/runtime-iec/package.json` | Mới: `@vcs/runtime-iec` 0.1.0, `exports` → `./src/index.ts`, deps `@vcs/schemas: workspace:*` (kernel **chưa** khai — thêm ở P1.4 khi `SoftPlc` cần `ControllerAdapter`), scripts `lint`/`typecheck`/`test` theo mẫu kernel |
| `packages/runtime-iec/tsconfig.json` | Mới: extends `../../tsconfig.base.json`, include `src/**/*.ts` (mẫu kernel) |
| `packages/runtime-iec/src/types.ts` | `TypeInfo` + `TYPE_INFO` + `sizeOf` + phân loại kiểu (M1 §3.1) |
| `packages/runtime-iec/src/memory.ts` | `MemoryArea` + `DbStore` + accessor big-endian qua `DataView` (M1 §3.2) |
| `packages/runtime-iec/src/layout.ts` | `layoutStruct` + `FieldDecl`/`FieldType`/`FieldInfo` (M1 §3.4) |
| `packages/runtime-iec/src/index.ts` | Export 3 module trên |
| `packages/runtime-iec/src/{types,memory,layout}.test.ts` | Test types/memory/layout (bảng tính tay dưới + property) |
| `packages/vendor-siemens/package.json` | Mới: `@vcs/vendor-siemens` 0.1.0, deps `@vcs/schemas` + `@vcs/runtime-iec` (`workspace:*`), scripts theo mẫu kernel |
| `packages/vendor-siemens/tsconfig.json` | Mới: như trên |
| `packages/vendor-siemens/src/address.ts` | `parseAddress` + `formatAddress` + `AbsAddress` (M1 §3.3) |
| `packages/vendor-siemens/src/index.ts` | Export `address.ts` |
| `packages/vendor-siemens/src/address.test.ts` | Test parser địa chỉ (bảng tính tay dưới + property) |
| `vitest.config.ts` | Thêm ngưỡng dòng 85 cho `packages/runtime-iec/src/**` + `packages/vendor-siemens/src/**` (OQ-088) |
| `docs/semantics.md` | Thêm mục §12: bộ nhớ Siemens M1 §3.2–§3.4, mỗi quy tắc gắn `VERIFIED`/`UNVERIFIED` |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§16) + OQ-082…091 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, chỗ KHÔNG làm):**

1. **`types.ts` (M1 §3.1) — bảng kích thước + phân loại, không logic.** `DataType` lấy từ `@vcs/schemas` (không định nghĩa lại):
```ts
export interface TypeInfo {
  readonly name: DataType;
  readonly sizeBytes: number; // Bool = 1 (1 bit trong 1 byte); LReal = 8
  readonly kind: 'bool' | 'signed' | 'unsigned' | 'float' | 'time';
}
export const TYPE_INFO: Readonly<Record<Exclude<DataType, 'String'>, TypeInfo>>;
export function sizeOf(type: DataType): number | undefined; // undefined cho 'String' (OQ-087)
export function isIntegerType(type: DataType): boolean; // SInt/USInt/UInt/UDInt/Int/DInt/Time
export function isFloatType(type: DataType): boolean;   // Real/LReal
export function isBitStringType(type: DataType): boolean; // Byte/Word/DWord
```
Kích thước: Bool 1 (bit, tính theo byte chứa), Byte/SInt/USInt 1, Word/Int/UInt 2, DWord/DInt/UDInt/Real/Time 4, LReal 8. Không hàm chuyển đổi số học ở đây (quy tắc §7.2 là P1.4).
2. **`memory.ts` (M1 §3.2) — một vùng byte + DataView big-endian, không biết tag/kiểu khai báo.** `MemoryArea` là nguyên thủy duy nhất; `DbStore` = `MemoryArea` + số DB (dùng cho diagnostic sau này):
```ts
export class MemoryArea {
  constructor(sizeBytes: number);
  readonly sizeBytes: number;
  getBit(byte: number, bit: number): boolean;          // bit 0 = LSB (§3.2)
  setBit(byte: number, bit: number, value: boolean): void;
  read(type: Exclude<DataType, 'Bool' | 'String'>, byteOffset: number): TagValue;
  write(type: Exclude<DataType, 'Bool' | 'String'>, byteOffset: number, value: TagValue): void;
  snapshot(): Uint8Array;                              // bản sao (không lộ buffer nội bộ)
  restore(data: Uint8Array): void;                     // data.length phải = sizeBytes, sai → RangeError
}
export class DbStore extends MemoryArea {
  constructor(readonly dbNumber: number, sizeBytes: number);
}
```
Quy tắc ghim: **big-endian mọi độ rộng** (`DataView.getUint16(offset, false)`…); `read`/`write` dùng `DataView` trên cùng `Uint8Array` (không sao chép); `write('Real', …)` ép `Math.fround`, `write('DWord'|'UDInt', …)` ép `>>> 0` (AGENTS §4); `write` **validate bằng `validateTagValue` (kernel, P0.8)**, sai → ném `TagError('TAG-E001')` (OQ-091 — wrap/chuẩn hóa là việc của interpreter trước khi ghi, §7.2); `read('Bool', …)` → ném `Error('dùng getBit cho Bool')` (tránh ngữ nghĩa bit mơ hồ — bit nào của byte?); truy cập ngoài vùng (`byteOffset < 0`, `byteOffset + size > sizeBytes`, `bit` ngoài 0..7) → ném `RangeError` nêu rõ vùng/offset/kích thước (OQ-086 — P1.4 map thành `RuntimeFault ARRAY_RANGE` khi phù hợp); `restore` sai độ dài → `RangeError`. **Không** có: container I/Q/M + DB (đó là `SoftPlc`, P1.4); đọc/ghi theo tên symbolic (đó là `TagAddressMap`, P1.4); `Time` đọc như DInt ms (cùng encoding, khác kiểu khai báo).
3. **`layout.ts` (M1 §3.4) — hàm thuần, input là khai báo trung lập (AST sẽ map sang ở P1.3):**
```ts
export type FieldType =
  | { kind: 'elem'; type: DataType }
  | { kind: 'array'; elem: FieldType; lo: number; hi: number }   // 1 chiều, lo..hi bao hàm
  | { kind: 'struct'; name?: string; fields: FieldDecl[] };
export interface FieldDecl { name: string; type: FieldType; }
export interface FieldInfo {
  name: string; byteOffset: number; bitOffset?: number; size: number;
  type: FieldType; fields?: FieldInfo[]; elem?: FieldInfo; count?: number;
}
export interface StructLayout { size: number; fields: FieldInfo[]; }
export function layoutStruct(fields: readonly FieldDecl[]): StructLayout;
```
Thuật toán = đúng 6 quy tắc §3.4 (Bool gói bit trong byte; Byte/SInt/USInt 1 byte không căn; ≥ 2 byte bắt đầu chẵn; LReal chẵn — OQ-084; Struct/UDT/Array bắt đầu chẵn + kết thúc chẵn; tổng làm tròn chẵn). `byteOffset`/`bitOffset` trong `FieldInfo` là **tuyệt đối** trong struct gốc (dùng trực tiếp cho `memory.ts`); với array, `elem` là layout của **một** phần tử tính từ đầu phần tử đầu tiên (`byteOffset` = đầu mảng), `count = hi - lo + 1`, phần tử i ở `byteOffset + i * elem.size`. DB dùng thẳng `layoutStruct` (DB = struct; không có `layoutDb` riêng). Lỗi → ném `Error` nêu tên field + lý do: tên field trùng trong cùng struct; `lo > hi`; array lồng array (nhiều chiều ngoài M1, §3.1); struct chứa `String` (OQ-087); kiểu không rõ. Struct rỗng → `size 0` (hợp lệ).
4. **`address.ts` (M1 §3.3) — parser tuyệt đối, chỉ vị trí, không mang kiểu (OQ-089):**
```ts
export type AbsAddress =
  | { kind: 'area'; area: 'I' | 'Q' | 'M'; byte: number; bit?: number; width: 1 | 8 | 16 | 32 }
  | { kind: 'db'; db: number; byte: number; bit?: number; width: 1 | 8 | 16 | 32 };
export function parseAddress(text: string): AbsAddress;   // sai → throw Error (OQ-090)
export function formatAddress(addr: AbsAddress): string;  // chuẩn '%I0.0' / 'DB1.DBW4'
```
Dạng nhận: `%I0.0`/`%IB10`/`%IW64`/`%ID20` (tương tự Q/M); không `%` cũng parse được (`I0.0`, `IW64` — chuẩn hóa nội bộ thành dạng `%`); `DB<n>.DBX<b>.<bit>`/`DBB`/`DBW`/`DBD`. Width theo chữ cái: (bit) → 1, `B` → 8, `W` → 16, `D` → 32 — **không có dạng 64-bit tuyệt đối** (`%ML` không tồn tại trong §3.3; LReal đọc qua layout/field, không qua chuỗi địa chỉ). Kiểu diễn giải (Int vs Word vs Real với cùng `%IW`) lấy từ **khai báo**, không từ chuỗi địa chỉ (§3.3 "đọc như Int/Word tùy kiểu khai báo"). `%IW65` (word ở byte lẻ) parse được — §3.4 chỉ là quy tắc layout struct, không ràng buộc địa chỉ tuyệt đối. `sym:…` → throw (không phải địa chỉ tuyệt đối; symbolic do `TagAddressMap` P1.4/P5.7 phân giải). Chữ thường (`%i0.0`, `db1.dbw4`) chấp nhận + chuẩn hóa hoa; `DB0` từ chối; bit phải 0..7; không kiểm giới hạn vùng ở parse (byte 1023+ vẫn parse — giới hạn vùng kiểm ở lúc truy cập bộ nhớ) (OQ-085). `formatAddress(parseAddress(s))` là dạng chuẩn (dùng cho test round-trip property).

**Đã loại:** (1) Container PlcMemory (I/Q/M + DBs) — P1.4 `SoftPlc`. (2) `layoutDb` riêng — DB = `layoutStruct`. (3) Đọc/ghi theo tên symbolic, `TagAddressMap` — P1.4/P5.7. (4) Kiểu mới (`Char`, `WChar`, `String` có kích thước) — ngoài M1 §1.3. (5) Lexer/parser SCL, AST, IR — P1.2/P1.3 (PROMPTS "Không làm: parser/interpreter"). (6) S7 codec/Snap7/PUT-GET — M5. (7) Bench mới cho runtime-iec — bench M1 §12.4 (200 FB_Motor, ≥ 1000 scan/s) là P1.7; P1.1 chỉ chạy bench guard hiện có để bắt hồi quy. (8) ADR mới — cấu trúc package theo M1 §2 (spec), không quyết định kiến trúc ngoài spec. (9) Mã diagnostic mới — mã SCL ở P1.2/P1.3 (A8/D6); `docs/diagnostics.md` giữ 24 mã. (10) File `docs/facts/` — nguồn sự thật ở đây là spec M1 (AGENTS §1), không phải manual/API hãng; các mục `VERIFY` theo dõi qua `semantics.md` + OQ + M1 §14 (E11).

**Bảng tính tay A — chồng lấn %MW/%MB/bit/Real (M1 §3.2; bộ nhớ khởi tạo toàn 0; mỗi dòng tính độc lập trừ khi ghi "trên nền trên"):**

| Thao tác | %MB0 | %MB1 | %MB2 | %MB3 | %MW0 | %MW2 | %MD0 | Kiểm thêm |
|---|---|---|---|---|---|---|---|---|
| ghi `%MW0 := 0x1234` (vd §3.2) | 0x12 | 0x34 | 0x00 | 0x00 | 0x1234 | 0x0000 | 0x12340000 | M0.1=1, M0.4=1, M1.2=1, M1.4=1, M1.5=1; M0.0=0, M1.0=0 |
| trên nền trên, ghi `%MB1 := 0xFF` | 0x12 | 0xFF | 0x00 | 0x00 | 0x12FF | 0x0000 | 0x12FF0000 | M1.0..7 = 1 |
| ghi `%MD0 := 0x12345678` | 0x12 | 0x34 | 0x56 | 0x78 | 0x1234 | 0x5678 | 0x12345678 | M2.1=1, M2.6=1, M3.3=1, M3.4=1, M3.5=1, M3.6=1; M3.7=0 |
| set `%M0.3 := true` | 0x08 | 0x00 | 0x00 | 0x00 | 0x0800 | 0x0000 | 0x08000000 | M0.3=1, các bit khác 0 |
| ghi Int `-1` tại `%MW0` | 0xFF | 0xFF | 0x00 | 0x00 | 0xFFFF | 0x0000 | 0xFFFF0000 | đọc Word = 65535, Int = -1 |
| ghi DInt `-1` tại `%MD0` | 0xFF | 0xFF | 0xFF | 0xFF | 0xFFFF | 0xFFFF | 0xFFFFFFFF | DWord = 4294967295, Real = NaN |
| ghi Real `1.5` tại `%MD0` | 0x3F | 0xC0 | 0x00 | 0x00 | 0x3FC0 | 0x0000 | 0x3FC00000 | DWord = 1069547520 |
| ghi Real `0.1` tại `%MD0` | 0x3D | 0xCC | 0xCC | 0xCD | 0x3DCC | 0xCCCD | 0x3DCCCCCD | đọc Real = `fround(0.1)` = 0.10000000149011612 |
| ghi Time `1500` tại `%MD0` | 0x00 | 0x00 | 0x05 | 0xDC | 0x0000 | 0x05DC | 0x000005DC | DInt = 1500 |

Cách tính mẫu (0x12 = 0001 0010 → bit 1, 4; 0x34 = 0011 0100 → bit 2, 4, 5; 0x56 = 0101 0110 → bit 1, 2, 4, 6; 0x78 = 0111 1000 → bit 3, 4, 5, 6; float32 1.5 = 0x3FC00000, 0.1 = 0x3DCCCCCD).

**Bảng tính tay B — layout struct `Motor_Data` (M1 §3.4, tự tính):**

| # | Field | Kiểu | byteOffset | bitOffset | size | Vì sao |
|---|---|---|---|---|---|---|
| 1 | running | Bool | 0 | 0 | 1 bit | |
| 2 | fault | Bool | 0 | 1 | | gói chung byte 0 |
| 3 | ready | Bool | 0 | 2 | | gói chung byte 0 |
| 4 | mode | Byte | 1 | – | 1 | không-Bool → đóng byte 0 |
| 5 | speed | Int | 2 | – | 2 | ≥ 2 byte → chẵn |
| 6 | current | Real | 4 | – | 4 | |
| 7 | temp | LReal | 8 | – | 8 | chẵn (VERIFY, OQ-084) |
| 8 | count | DInt | 16 | – | 4 | |
| 9 | enabled | Bool | 20 | 0 | | |
| 10 | alarm | Bool | 20 | 1 | | gói chung byte 20 |
| 11 | name_len | USInt | 21 | – | 1 | đóng byte 20 |
| 12 | pressure | Word | 22 | – | 2 | chẵn |
| 13 | nested | Struct {a: Bool, b: Bool, c: Word} | 24 | – | 4 | bắt đầu chẵn; a byte 24 bit 0, b byte 24 bit 1, c Word 26..27; kết thúc chẵn 28 |
| 14 | values | Array[1..3] of Int | 28 | – | 6 | 3×2, 28..33 |

Tổng size = **34** (chẵn). Kiểm: các field ≥ 2 byte đều ở offset chẵn; không field nào chồng lấn; byte 24–27 thuộc `nested`, 28–33 thuộc `values`.

**Bảng tính tay C — layout trường hợp biên (§3.4):**

| Struct | Kết quả tính tay |
|---|---|
| `{x: Word, b1..b9: Bool×9, y: Byte}` | x 0..1; b1..b8 byte 2 bit 0..7; b9 byte 3 bit 0; y byte 4; size 5 → **6** |
| `{a: Word, b1, b2: Bool}` | a 0..1; b1 byte 2 bit 0; b2 byte 2 bit 1; size 3 → **4** |
| `{m: Byte, s: Struct{a: Word}}` | m byte 0; s bắt đầu chẵn → 2; a 2..3; size **4** |
| `{m: Byte, arr: Array[0..1] of Word}` | m byte 0; arr bắt đầu chẵn → 2..5; size **6** |
| `{w: Word, flags: Array[0..9] of Bool}` | w 0..1; flags bắt đầu chẵn → byte 2..3 (10 bit); size **4** |
| `{flags: Array[0..6] of Bool}` | flags byte 0 (7 bit = 1 byte) → kết thúc chẵn → size **2** (VERIFY, OQ-083) |
| `{b: Bool}` (DB 1 field) | b byte 0 bit 0; size 1 → **2** |
| `{}` (struct rỗng) | size **0** |
| `{v: Array[1..3] of LReal}` | bắt đầu chẵn → 0..23 (3×8); size **24** |
| `{a: Array[0..2] of Struct{x: Byte, y: Word}}` | elem size 4 (x byte 0, y 2..3); mảng 0..11; size **12** |

**Bảng tính tay D — `parseAddress` (M1 §3.3):**

| Text | Kết quả | Text | Kết quả |
|---|---|---|---|
| `%I0.0` | `{area I, byte 0, bit 0, w 1}` | `%QW0` | `{area Q, byte 0, w 16}` |
| `%I0.7` | `{area I, byte 0, bit 7, w 1}` | `%MB10` | `{area M, byte 10, w 8}` |
| `%I1023.7` | `{area I, byte 1023, bit 7, w 1}` (không kiểm giới hạn vùng) | `%MW0` | `{area M, byte 0, w 16}` |
| `%IB10` | `{area I, byte 10, w 8}` | `%MD20` | `{area M, byte 20, w 32}` |
| `%IW64` | `{area I, byte 64, w 16}` | `I0.0` / `IW64` / `MB10` | như có `%` |
| `%ID20` | `{area I, byte 20, w 32}` | `%IW65` | `{area I, byte 65, w 16}` (byte lẻ vẫn parse) |
| `%Q0.0` / `%QB0` / `%QD0` | area Q, w 1/8/32 | `DB1.DBX0.0` | `{db 1, byte 0, bit 0, w 1}` |
| `%i0.0` / `%mw0` / `db1.dbw4` | chấp nhận, chuẩn hóa hoa (OQ-085) | `DB1.DBB0` / `DB1.DBW4` / `DB1.DBD8` | w 8/16/32 |
| `''`, `%X0.0`, `%I0.8`, `%I`, `%IW`, `%M0.0.0` | throw | `DB0.DBW0`, `DB1.DBZ0`, `DB1.DBW`, `%DB1.DBW0`, `sym:Motor.Start` | throw |

**Test (mục tiêu: ≥ 45 test mới; tổng ≥ 552 = 507 + 45):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| types (~8) | `packages/runtime-iec/src/types.test.ts` | `sizeOf` 13 kiểu M1 (Bool 1, Byte/SInt/USInt 1, Word/Int/UInt 2, DWord/DInt/UDInt/Real/Time 4, LReal 8); `sizeOf('String')` → `undefined` (OQ-087); phân loại `isIntegerType`/`isFloatType`/`isBitStringType` (mỗi loại ≥ 2 case đúng + 2 case sai) |
| memory (~16, gồm bảng A 9 dòng) | `packages/runtime-iec/src/memory.test.ts` | Bảng A: mỗi dòng 1 case (ghi rồi đọc lại đủ độ rộng + bit); `getBit`/`setBit` ranh giới (byte 0 bit 0/7, byte cuối); LReal 64-bit ghi-đọc; `snapshot`/`restore` (đổi rồi restore → đúng byte cũ; `snapshot()` trả bản sao — sửa bản sao không đổi vùng nhớ); OOB: `read`/`write`/`getBit`/`setBit` ngoài vùng → `RangeError`; `write` sai khoảng → `TagError('TAG-E001')` (OQ-091); `read('Bool', …)` → throw (dùng `getBit`); `restore` sai độ dài → `RangeError` |
| layout (~14, gồm bảng B + C) | `packages/runtime-iec/src/layout.test.ts` | Bảng B: assert toàn bộ `FieldInfo` + `size 34` (mỗi field 1 case hoặc 1 case assert deep-equal cả bảng); bảng C: 10 case; lỗi: tên trùng → throw; `lo > hi` → throw; array lồng array → throw; struct chứa `String` → throw (OQ-087); struct rỗng → size 0 |
| address (~20) | `packages/vendor-siemens/src/address.test.ts` | Bảng D: valid ~16 case (gồm không-`%`, DB, chữ thường chuẩn hóa, `%IW65`); invalid ~12 case (throw, message chứa text gốc); `formatAddress(parseAddress(s))` = dạng chuẩn; `parseAddress` không nhận `sym:` |
| property (~3, fast-check, seed cố định) | `memory.test.ts` / `layout.test.ts` / `address.test.ts` | (1) Bộ nhớ: sinh dãy thao tác ghi ngẫu nhiên nhiều độ rộng (8/16/32/bit) tại offset ngẫu nhiên, đọc lại bằng độ rộng khác → bằng **mô hình tham chiếu byte-array viết độc lập** (mảng `number[]` + phép toán big-endian bằng tay, **không** dùng `DataView`); (2) Layout: sinh struct ngẫu nhiên → layout 2 lần giống hệt, mọi offset < size, size chẵn, field không-Bool không chồng lấn; (3) Địa chỉ: sinh địa chỉ hợp lệ → `format` → `parse` → deep-equal dạng chuẩn hóa |

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file + tên hàm/API như mục thiết kế; test dùng `it.each` với bảng case dùng chung cho bảng A/D; trùng tên field trong cùng struct → throw; `parseAddress` trim khoảng trắng đầu/cuối; thứ tự triển khai (types → memory → layout → address); `DbStore extends MemoryArea` + `dbNumber`. **Tier B (mặc định + ghi OQ):** OQ-082 (8 "golden" §12.2 = bảng tính tay bằng unit test, không chuyển YAML ở P1.7), OQ-083 (Array of Bool gói bit + kết thúc chẵn), OQ-084 (LReal căn chẵn, không căn 8), OQ-085 (parser: chữ thường, DB0, sym:, bit 0..7, không kiểm giới hạn vùng, trim), OQ-086 (ngoài vùng → `RangeError`, P1.4 map thành `ARRAY_RANGE`), OQ-087 (`String`: `sizeOf` → `undefined`, struct chứa String → throw), OQ-088 (ngưỡng coverage 85 dòng cho 2 package mới), OQ-089 (`AbsAddress` chỉ mang width, kiểu theo khai báo), OQ-090 (`parseAddress` throw `Error`, P1.2 chuyển thành Diagnostic), OQ-091 (`write` validate + throw `TAG-E001`, wrap là việc interpreter). **Tier C: không có mục chặn dự kiến** — không cần dữ liệu thật, không cần quyết định chủ sản phẩm trước khi triển khai; nếu khi triển khai phát hiện M1 §3 ghi khác thuật toán đã tính tay (vd quy tắc Bool packing) thì dừng mục đó, ghi OQ/SCR, **không tự sửa spec**.

**Rủi ro + cách kiểm:** (1) Layout `VERIFY` (LReal, Array of Bool) lệch PLC thật — giảm thiểu: golden P1.7 gắn `expectedFrom: spec` cho các case này; xác minh bằng PLCSIM thí nghiệm E11 (M1 §14 mục 11) rồi sửa layout + test (ghi SCR nếu spec đổi). (2) Mặc định parser (chữ thường, DB0) lệch TIA — P1.2 đối chiếu hành vi editor TIA khi có mẫu thật; sửa parser + test, không sửa ngữ nghĩa khác. (3) `AbsAddress` không mang type → P1.3 `lower` phải mang type từ khai báo khi tạo `IrLValue.abs`; nếu quên thì đọc sai (Int vs Word) — giảm thiểu: test P1.3 cho mỗi kiểu đọc qua địa chỉ tuyệt đối. (4) `MemoryArea.write` throw `TAG-E001` ở đường lỗi có thể làm P1.4 phải bọc try/catch — thiết kế P1.4: interpreter chuẩn hóa/wrap trước khi ghi (§7.2) nên scan bình thường không chạm đường lỗi; đo bench P1.7 (≥ 1000 scan/s, 200 FB_Motor). (5) Property test flaky/chậm — seed cố định (fast-check `seed`), giới hạn số mẫu vừa đủ (mặc định 100/case như test hiện có).

**Ngoài phạm vi:** parser/lexer SCL, AST, typecheck, IR/lower, interpreter, scheduler, `SoftPlc`, force, snapshot/restore PLC (P1.2–P1.5); `TagAddressMap` (P1.4/P5.7); `ControllerIntrospection` (P1.4, D3/B8); std blocks TON/CTU/R_TRIG (P1.5); LAD (P1.6); golden runner YAML + demo `motor-interlock` + UI + bench M1 §12.4 (P1.7); container PlcMemory; S7 codec/Snap7/PLCSIM (M5); đổi `.dependency-cruiser.cjs` / `eslint.config.js` / root `tsconfig.json` (đã bao sẵn 2 package mới — `depcheck` + lint phải xanh như cũ); ADR mới; mã diagnostic mới; `docs/facts/` mới; P0.9 PWA.

**Gate P1.1 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s — P1.1 không chạm đường nóng bench; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.1: **≥ 552**. `pnpm-lock.yaml` **không đổi** (không dependency mới; diff lockfile xuất hiện là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile`.

**Kết quả triển khai (2026-11-25, nhánh `m1/p1.1-runtime-iec`):** làm đủ phạm vi plan §16; không đổi hành vi hiện có (chỉ thêm 2 package mới + ngưỡng coverage + `semantics.md` §12; hash CLI `21096ab2…1d53` giống hệt 2 lần chạy). **Test mới 144, tổng 651/651 (40 file)** — vượt mục tiêu ≥ 45/≥ 552: types 48, memory 23, layout 19, address 54 (gồm 3 property test fast-check seed cố định). Gate xanh ở bản sao sạch `/tmp/vcs-p11` (install `--frozen-lockfile` thật, exit 0): lint 0, typecheck sạch, depcheck "no violations" (88 modules, 141 deps), test 651/651 + coverage dòng runtime-iec types 100% (6/6), memory 93,84% (61/65), layout 100% (68/68), vendor-siemens address 100% (47/47) — đều trên ngưỡng 85, e2e 5/5 (13,7 s), review:cheats SẠCH, diagnostics --check khớp (24 mã), build 3/3, bench TagDB 4/4 PASS (set/get 50,3M ops/s) + orchestrator 440.445 bước/s, regression exit 0 (2 warning nhiễu đo dưới mili-giây: flushNoChangeUs 0,15 → 0,23 µs, flushChangesMs 0,063 → 0,088 ms — giá trị tuyệt đối vẫn trong ngưỡng ≤ 50 µs / ≤ 1 ms). OQ-082…091 đóng (đã áp dụng). `docs/semantics.md` thêm §12 (bộ nhớ M1 §3.2–§3.4; 2 mục `VERIFY` OQ-083/084 ghi `UNVERIFIED`, chờ PLCSIM E11).

**Chỗ lệch plan (ghi rõ):** (1) `packages/runtime-iec/package.json` khai thêm dep `@vcs/kernel: workspace:*` — plan ghi kernel "chưa khai, thêm ở P1.4", nhưng `memory.ts` phải import `validateTagValue`/`TagError` từ kernel ngay ở P1.1 (thiết kế §16 mục 2 + OQ-091); rule dep-cruiser `runtime-iec-deps` đã cho phép kernel từ trước nên không đổi config. (2) `pnpm-lock.yaml` **đổi +18 dòng** — plan ghi "không đổi" là sai ở nghĩa hẹp: lockfile bắt buộc thêm 2 importer mới (`packages/runtime-iec`, `packages/vendor-siemens`, chỉ link `workspace:*`, không đổi version, không dependency ngoài mới); `pnpm install --frozen-lockfile` lần đầu FAIL (`ERR_PNPM_OUTDATED_LOCKFILE`), đã sinh lại lockfile bằng `pnpm install` thật ở `/tmp/vcs-p11`, kiểm diff chỉ có 2 importer mới rồi chép về — sau đó frozen install exit 0. (3) Lỗi regex trong `address.ts` bản đầu: lớp ký tự DB viết `[XBD]` thiếu `W` nên `DB1.DBW4` parse lỗi — property test round-trip bắt được ngay (5/121 đỏ), đã sửa thành `[XBWD]`, sau đó 144/144 xanh. (4) `FieldInfo.size`: byte với mọi kiểu, riêng Bool = 1 (bit) — plan không ghim đơn vị cho Bool; đã ghi rõ trong comment `layout.ts` + `semantics.md` §12.

## 17. Kế hoạch P1.2 — Lexer + parser SCL (Chevrotain) (plan-first, 2026-11-25)

**Điểm xuất phát:** M0 đã ký + lên `main`; P0.8 merge PR #19; P1.1 **đã merge PR #20** (merge commit `8b3dbb6`, develop head `8b3dbb6` — parent xác minh qua MCP read, `merged_at` 2026-11-24T18:13:20Z tức 2026-11-25 01:13 +07; CI xanh, job `check` có 1 warning annotation nhưng succeeded — nội dung warning chưa đọc được qua API, xem khi duyệt PR #20). Tổng test hiện tại **651/651** (40 file). PROMPTS P1.2: "lexer + parser SCL (Chevrotain) theo EBNF M1 §4.2, bảng ưu tiên 4.3, phục hồi lỗi mức statement. AST có type + vị trí. Gate: ≥ 15 test lexer, ≥ 40 parse hợp lệ, ≥ 12 test lỗi (line/col chính xác). Không type check ở bước này."

**Hiểu biết (tóm tắt):** (1) P1.2 là front-end đầu tiên của M1: P1.3–P1.7 (typecheck, lower→IR, interpreter, golden) đều đứng trên AST của P1.2 — AST sai hình thì lower sai theo, nên bảng tính tay (token, ưu tiên, AST, vị trí lỗi) phải tự tính trước, không sao chép từ implementation. (2) Spec cho đủ ngữ pháp: EBNF §4.2 (bắt buộc bám sát), bảng ưu tiên §4.3 (10 mức), lexer §4.1 (từ khóa không phân biệt hoa/thường, `"..."` phân biệt, comment `//` + `(* *)` không lồng, literal đầy đủ) — các khoảng trống là: `init` (DB) và `const_expr` không định nghĩa; kết hợp `**` không nói; mã lỗi parser chỉ nêu tên SCL-P001; comment lồng chỉ ghi VERIFY — tất cả mặc định tier B + OQ, không hỏi trước. (3) `compileScl` ở M1 §10 trả `IrBlock[]` — đó là việc P1.3 (cần typecheck + lower); P1.2 chỉ cung cấp `parseScl` (AST + diagnostics) làm nền, và `tokenizeScl` cho test lexer. (4) Chevrotain là lựa chọn bắt buộc theo M1 §17 (không ANTLR); bản mới nhất 13.2.0 phát hành 2026-08-01 (thỏa quy tắc ≥ 14 ngày), engines Node >= 22.0.0 (khớp CI Node 22), ESM-only (khớp `moduleResolution: bundler` của repo). (5) X-002/S1 (mã SCL thật ≥ 10 khối) vẫn mở — nhưng PROMPTS §4 ghi mã thật cho M1 là "(tùy chọn)", và EBNF §4.2 đã đủ để cài parser + test bằng fixture tự viết; P1.2 **không chờ X-002** (xem OQ-105). (6) Hạ tầng đã sẵn: rule `vendor-siemens-deps` cho phép import schemas/runtime-iec/vendor-siemens (chevrotain là dep ngoài, không chạm rule); `vitest.config.ts` đã có ngưỡng 85 dòng cho vendor-siemens (OQ-088); `parseAddress` (P1.1) tái dùng cho token địa chỉ tuyệt đối; `Diagnostic` chuẩn ở schemas (A8). (7) Mã chẩn đoán SCL chưa có trong `DiagnosticCatalog` — `scripts/gen-diagnostics.ts` hiện chỉ biết `PRJ_CATALOG`, nên P1.2 phải thêm `SCL_CATALOG` + cập nhật script gộp catalog rồi sinh lại `docs/diagnostics.md` (24 → 29 mã).

**Phạm vi (PROMPTS P1.2; M1 §4.1–4.3, §12.2 nhóm lexer/parser; AMENDMENTS A8, D6; M1 §17):**

| File | Nội dung |
|---|---|
| `packages/vendor-siemens/package.json` | Thêm dep `chevrotain@13.2.0` (exact; phát hành 2026-08-01, ≥ 14 ngày; engines Node >= 22) |
| `pnpm-lock.yaml` | Sinh lại bằng `pnpm install` thật ở `/tmp` — chỉ thêm `chevrotain` + 5 gói `@chevrotain/*` 13.2.0, không đổi version khác |
| `packages/vendor-siemens/src/scl/lexer.ts` | Token Chevrotain + `tokenizeScl` + `parseLiteralValue` (chuyển text literal → giá trị) |
| `packages/vendor-siemens/src/scl/ast.ts` | Kiểu AST + `SrcLoc` (mọi node có vị trí) |
| `packages/vendor-siemens/src/scl/parser.ts` | `SclParser extends EmbeddedActionsParser` + `parseScl` + phục hồi lỗi mức statement |
| `packages/vendor-siemens/src/scl/lexer.test.ts` | Test lexer (bảng A + literal + property round-trip token) |
| `packages/vendor-siemens/src/scl/parser.test.ts` | Test parse hợp lệ (bảng B + C) + test lỗi (bảng D + phục hồi) |
| `packages/vendor-siemens/src/index.ts` | Export `parseScl`, `tokenizeScl`, kiểu AST/token (dùng cho P1.3) |
| `packages/schemas/src/diagnostics-catalog.ts` | Thêm `SCL_CATALOG`: SCL-L001, SCL-P001, SCL-P002, SCL-P003, SCL-U001 (OQ-095) |
| `scripts/gen-diagnostics.ts` | Gộp `PRJ_CATALOG` + `SCL_CATALOG` (hiện chỉ biết PRJ) khi quét/sinh |
| `docs/diagnostics.md` | Sinh lại bằng script (24 → 29 mã) — không sửa tay |
| `docs/semantics.md` | Thêm §13: quyết định lexer/parser SCL, mỗi điểm gắn `VERIFIED`/`UNVERIFIED` |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§17) + OQ-092…105 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, chỗ KHÔNG làm):**

1. **`lexer.ts` (M1 §4.1) — token + chuyển literal, không biết grammar.** Dùng `createToken` + `Lexer` của Chevrotain; token không phân biệt hoa/thường với từ khóa (`ignoreCase: true`), `"..."` và `#name` giữ nguyên dạng viết:
```ts
export interface SclToken {
  readonly type: string;   // tên token type (vd 'If', 'Semicolon', 'IntLiteral')
  readonly image: string;  // text gốc
  readonly line: number; readonly col: number;
  readonly endLine: number; readonly endCol: number;
  readonly offset: number; readonly length: number;
}
export interface TokenizeResult { tokens: SclToken[]; diagnostics: Diagnostic[]; }
export function tokenizeScl(source: string, fileName: string): TokenizeResult;
export function parseLiteralValue(raw: string, kind: 'int' | 'real' | 'bool' | 'time' | 'typed')
  : { value: number | boolean; type?: DataType };
```
Token: từ khóa (ORGANIZATION_BLOCK, FUNCTION, FUNCTION_BLOCK, TYPE, STRUCT, END_STRUCT, END_TYPE, DATA_BLOCK, END_DATA_BLOCK, VAR_INPUT, VAR_OUTPUT, VAR_IN_OUT, VAR, VAR_TEMP, VAR_CONSTANT, END_VAR, BEGIN, END_ORGANIZATION_BLOCK, END_FUNCTION, END_FUNCTION_BLOCK, IF, THEN, ELSIF, ELSE, END_IF, CASE, OF, END_CASE, FOR, TO, BY, DO, END_FOR, WHILE, END_WHILE, REPEAT, UNTIL, END_REPEAT, EXIT, CONTINUE, RETURN, AND, OR, XOR, NOT, MOD, DIV, TRUE, FALSE, ARRAY); `Ident` (`[A-Za-z_][A-Za-z0-9_]*` — tên biến/kiểu/hàm không có `#`/`"`); `LocalVar` (`#[A-Za-z_][A-Za-z0-9_]*`); `GlobalVar` (`"[^"\n]*"` — không khớp qua dòng); `AbsAddress` (`%(I|Q|M)[A-Za-z]*\d+(\.\d+)?` và `DB\d+\.DB[XBWD]\d+(\.\d+)?`, không phân biệt hoa/thường — **trước** `Ident` trong thứ tự token, nếu không `DB1` sẽ bị cắt thành Ident); literal `IntLiteral` (thập phân có `_`, `16#FF`, `2#1010_0101`, `8#17`), `RealLiteral` (`1.5`, `3.0E-2`, `1e3`), `TimeLiteral` (`T#5s`, `T#1h30m`, `TIME#...`), `TypedLiteral` (`INT#5`, `WORD#16#FFFF` — một token duy nhất, vì `#` lẻ không phải token hợp lệ); toán tử/tách: `:=`, `=>`, `;`, `:`, `,`, `.`, `..` (**trước** `.` — nếu không `1..3` bị đọc thành Real `1.`), `(`, `)`, `[`, `]`, `=`, `<>`, `<`, `>`, `<=`, `>=`, `+`, `-`, `*`, `/`, `**` (**trước** `*`), `&`. Thứ tự token trong Chevrotain: khớp dài nhất thắng, cùng độ dài thì token khai trước thắng — từ khóa trước `Ident`, `..` trước `.`, `**` trước `*`, `:=` trước `:`, `=>` trước `=`, `<=`/`>=`/`<>` trước `<`/`>`/`=`. Khoảng trắng/comment bỏ qua (không thành token): `//` tới hết dòng; `(* ... *)` **không lồng** — pattern khớp tới `*)` đầu tiên, kiểm tra hậu kỳ: token comment không kết thúc bằng `*)` → SCL-L001 "comment không đóng" tại vị trí `(*` (OQ-096). Dấu `"` không đóng → lexer không khớp token nào → SCL-L001 tại `"`. `SclToken` là dữ liệu thuần (map từ `IToken` của Chevrotain, không lộ kiểu Chevrotain ra ngoài lexer). Giá trị literal (bảng A): `16#FF` → 255, `2#1010_0101` → 165, `8#17` → 15, `T#1h30m` → 5400000 ms, `T#-2s` → -2000, `INT#5` → `{value: 5, type: 'Int'}`, `WORD#16#FFFF` → `{value: 65535, type: 'Word'}`; chữ số sai cơ số (vd `2#2`) → SCL-L001; Real giữ double JS (ép `fround` là việc của interpreter P1.4, §7.2); Time = ms nguyên.
2. **`ast.ts` — cây thuần (plain object, serializable JSON), mọi node có `loc`:**
```ts
export interface SrcLoc { line: number; col: number; endLine: number; endCol: number; offset: number; length: number; }
export type SclFile = { kind: 'file'; blocks: SclBlock[]; loc: SrcLoc };
export type SclBlock = ObBlock | FcBlock | FbBlock | UdtBlock | DbBlock;
// ObBlock { kind: 'OB'; name: string; varSections: VarSection[]; body: SclStmt[]; loc }
// FcBlock { kind: 'FC'; name: string; returnType?: SclType; varSections: VarSection[]; body: SclStmt[]; loc }
// FbBlock { kind: 'FB'; ... }  UdtBlock { kind: 'UDT'; name: string; fields: VarDecl[]; loc }
// DbBlock { kind: 'DB'; name: string; fbName?: string; fields?: VarDecl[]; init?: SclAssign[]; loc }
export interface VarSection { kind: 'VAR_INPUT' | 'VAR_OUTPUT' | 'VAR_IN_OUT' | 'VAR' | 'VAR_TEMP' | 'VAR_CONSTANT'; decls: VarDecl[]; loc: SrcLoc; }
export interface VarDecl { name: string; type: SclType; init?: SclExpr; loc: SrcLoc; }
export type SclType =
  | { kind: 'elementary'; name: string; loc: SrcLoc }   // tên kiểu viết trong code ('Int', 'Bool', ...)
  | { kind: 'array'; lo: number; hi: number; elem: SclType; loc: SrcLoc }
  | { kind: 'struct'; fields: VarDecl[]; loc: SrcLoc }  // struct nội tuyến (OQ-104)
  | { kind: 'named'; name: string; loc: SrcLoc };       // tên UDT/kiểu chưa phân giải — P1.3 phân giải
export type SclStmt = AssignStmt | IfStmt | CaseStmt | ForStmt | WhileStmt | RepeatStmt | ExitStmt | ContinueStmt | ReturnStmt | CallStmt | EmptyStmt;
export type SclExpr = LiteralExpr | RefExpr | UnaryExpr | BinaryExpr | CallExpr;
export type SclLValue = { base: SclRef; path: SclPathElem[]; loc: SrcLoc };
export type SclRef =
  | { kind: 'local'; name: string; loc: SrcLoc }                 // #name
  | { kind: 'global'; name: string; loc: SrcLoc }                // "Name"
  | { kind: 'abs'; address: AbsAddress; raw: string; loc: SrcLoc }; // %I0.0, DB1.DBW4 (parseAddress P1.1)
export type SclPathElem = { kind: 'member'; name: string; loc: SrcLoc } | { kind: 'index'; index: SclExpr; loc: SrcLoc };
export type SclCallArg =
  | { kind: 'named'; name: string; value: SclExpr; loc: SrcLoc }
  | { kind: 'namedOut'; name: string; target: SclLValue; loc: SrcLoc }  // Q => #y
  | { kind: 'positional'; value: SclExpr; loc: SrcLoc };
export type SclLiteral =
  | { kind: 'int' | 'real' | 'bool' | 'time'; value: number | boolean; raw: string; type?: string; loc: SrcLoc };
```
Quy tắc ghim: tên kiểu trong `elementary` giữ nguyên text (`'Int'`, không chuẩn hóa — P1.3 chuẩn hóa/kiểm tra); tên UDT chưa biết giữ dạng `named` (parser **không** kiểm tra tên kiểu tồn tại — trừ `String`/`WString` → SCL-U001, OQ-102); `loc` tính từ token đầu tới token cuối của node (helper `locFrom(first, last)`); AST không chứa function/class instance (serializable JSON, phục vụ debug + P1.3).
3. **`parser.ts` — `EmbeddedActionsParser`, AST trực tiếp (OQ-101):**
```ts
export interface ParseResult { ast: SclFile; diagnostics: Diagnostic[]; }
export function parseScl(source: string, fileName: string): ParseResult;
```
Chọn `EmbeddedActionsParser` (action trả AST node ngay) thay vì `CstParser` + visitor (thêm một lượt CST→AST, phải map vị trí thủ công). `recoveryEnabled: true`. Rule theo đúng EBNF §4.2: `file { block }`; `block = ob | fc | fb | udt | db`; `var_section` 6 loại + `END_VAR`; `var_decl = ident ":" type [":=" const_expr] ";"` (const_expr parse như `expr` thường — tính hằng kiểm ở P1.3, OQ-094); `type` 4 dạng; `stmt` 11 dạng (kể cả `";"` rỗng); `if/case/for/while/repeat` đúng từ khóa kết thúc + `;` cuối; `call` = callee + `args` + `;` (callee là ref hoặc ident — OQ-100); `args` 3 dạng (`:=`, `=>`, positional). Ưu tiên theo bảng §4.3 bằng rule lồng nhau: `or → xor → and → eq → rel → add → mul → unary → power → primary`, trong đó `power = primary [ "**" unary ]` (kết hợp phải — OQ-092) và `unary = ("+"|"-"|"NOT")* power` (nên `-2 ** 2` = `-(2 ** 2)`, `2 ** -3` vẫn parse được). Phân biệt assign/call: sau `ref` có thể là `:=` (assign) hoặc `(` (call) — dùng `$.BACKTRACK` trên nhánh assign (thử parse lvalue + `:=`, thất bại thì backtrack sang nhánh call); không dùng lookahead 1 token vì lvalue có path dài (`#a.b[1] := ...` thì `:=` ở xa hơn token thứ 2). Địa chỉ tuyệt đối: token `AbsAddress` chuyển qua `parseAddress` (P1.1); `parseAddress` throw → Diagnostic SCL-P002 nêu text gốc (vd `DB0.DBW0`). `EXIT`/`CONTINUE` ngoài vòng lặp, `RETURN` ở đâu, positional cho FB, FC không trả giá trị gọi như statement — parser **chấp nhận hết** (kiểm ngữ nghĩa là P1.3, §4.4). **Phục hồi lỗi (§4.4):** lỗi ở một statement không dừng parse — ghi Diagnostic rồi đồng bộ (bỏ qua token) tới `;` hoặc từ khóa kết thúc block (`END_IF`/`END_FOR`/`END_WHILE`/`END_REPEAT`/`END_CASE`/`END_<BLOCK>`) rồi parse statement tiếp theo; tối đa **100** diagnostics, vượt thì dừng và thêm 1 diagnostic SCL-P003 (OQ-095). `parseScl` luôn trả AST **từng phần** + diagnostics khi có lỗi (OQ-099); P1.3 từ chối lower khi diagnostics chứa lỗi (ghi làm bàn giao, không cài ở P1.2). Map lỗi Chevrotain → Diagnostic: lỗi thiếu `;` (token kỳ vọng là `;`) → **SCL-P001 tại vị trí token trước đó** (đúng ghi chú §4.2 — dùng `previousToken` của lỗi Chevrotain); các lỗi khớp token khác → **SCL-P002 tại token lỗi** kèm "expected X"; lỗi lexer → **SCL-L001**; cấu trúc chưa hỗ trợ (`String`, ...) → **SCL-U001**. Chi tiết API đồng bộ token của Chevrotain xác nhận bằng spike nhỏ ở đầu triển khai (parse thử 1 file có 2 lỗi) trước khi viết grammar đầy đủ — nếu API không cho phép thì dùng chiến lược dự phòng: `recoveryEnabled` mặc định của Chevrotain + test phục hồi quyết định (OQ-101).
4. **Mã chẩn đoán (A8/D6) — đăng ký trước khi dùng:**
```ts
// packages/schemas/src/diagnostics-catalog.ts — thêm SCL_CATALOG
'SCL-L001': { severity: 'error', title: 'Lỗi từ vựng SCL', hint: 'Kiểm tra ký tự tại vị trí đã báo; đóng comment (* *) và dấu nháy "...".' }
'SCL-P001': { severity: 'error', title: 'Thiếu \';\' cuối statement', hint: 'Thêm \';\' cuối statement tại vị trí đã báo.' }
'SCL-P002': { severity: 'error', title: 'Lỗi cú pháp SCL', hint: 'Sửa theo "expected ..." tại vị trí đã báo.' }
'SCL-P003': { severity: 'error', title: 'Quá nhiều lỗi cú pháp (tối đa 100)', hint: 'Sửa 100 lỗi đầu đã báo rồi biên dịch lại.' }
'SCL-U001': { severity: 'error', title: 'Cấu trúc SCL chưa hỗ trợ', hint: 'Dùng cấu trúc trong phạm vi M1 (xem M1 §4.2 và Phụ lục A); String không hỗ trợ.' }
```
`scripts/gen-diagnostics.ts` gộp `PRJ_CATALOG` + `SCL_CATALOG` (hiện chỉ quét PRJ — sửa 2 chỗ: vòng sinh + hàm kiểm mã chưa đăng ký); chạy `pnpm docs:diagnostics` sinh lại `docs/diagnostics.md` (24 → 29 mã); `docs:diagnostics --check` phải khớp ở gate.

**Đã loại:** (1) `CstParser` + visitor — thêm lượt chuyển đổi không cần thiết (OQ-101). (2) Viết lexer/parser tay (recursive descent) — spec §17 chỉ định Chevrotain. (3) ANTLR — spec §17 cấm rõ. (4) In lại AST (printer `print(ast)`) — không có trong PROMPTS P1.2; property test lexer không cần printer. (5) Typecheck/lower/IR/`compileScl`/`vcs ir dump` — P1.3. (6) `compileProject` đọc file `plc/*.scl` — P1.7 (P1.2 chỉ parse text đã nạp). (7) Script spike S1 — chạy khi có mã thật (X-002), không thuộc P1.2. (8) ADR mới — Chevrotain do M1 §17 chỉ định, không phải quyết định kiến trúc của P1.2; chỉ ghi version pin + lý do vào plan này. (9) Sửa EBNF §4.2 — các khoảng trống ghi OQ, không sửa spec.

**Bảng tính tay A — lexer: token của một OB mẫu (tính tay, không chạy code):**

Nguồn mẫu (dùng nguyên văn làm fixture test):
```
ORGANIZATION_BLOCK "Main"
VAR_TEMP
  x : Int := 5;
END_VAR
BEGIN
  #x := #x + 16#FF;
  IF #x > 10 THEN
    %Q0.0 := TRUE;
  END_IF;
END_ORGANIZATION_BLOCK
```

| Dòng | Token (theo thứ tự) | Vị trí (dòng, cột, dài) |
|---|---|---|
| 1 | `ORGANIZATION_BLOCK`, `"Main"` | (1,1,18), (1,20,6) |
| 2 | `VAR_TEMP` | (2,1,8) |
| 3 | `x`, `:`, `Int`, `:=`, `5`, `;` | (3,3,1), (3,5,1), (3,7,3), (3,11,2), (3,14,1), (3,15,1) |
| 4 | `END_VAR` | (4,1,7) |
| 5 | `BEGIN` | (5,1,5) |
| 6 | `#x`, `:=`, `#x`, `+`, `16#FF`, `;` | (6,3,2), (6,6,2), (6,9,2), (6,12,1), (6,14,5), (6,19,1) |
| 7 | `IF`, `#x`, `>`, `10`, `THEN` | (7,3,2), (7,6,2), (7,9,1), (7,11,2), (7,14,4) |
| 8 | `%Q0.0`, `:=`, `TRUE`, `;` | (8,5,5), (8,11,2), (8,14,4), (8,18,1) |
| 9 | `END_IF`, `;` | (9,3,6), (9,9,1) |
| 10 | `END_ORGANIZATION_BLOCK` | (10,1,22) |

Kiểm: `ORGANIZATION_BLOCK` = 18 ký tự; `"Main"` bắt đầu cột 20 (sau 1 khoảng trắng ở cột 19); `16#FF` dài 5; `%Q0.0` dài 5. Comment/khoảng trắng không thành token: `// ...` tới hết dòng; `(* ... *)` tới `*)` đầu tiên.

**Bảng tính tay A2 — giá trị literal (tính tay):** `123` → 123; `16#FF` → 255; `2#1010_0101` → 165 (128+32+4+1); `8#17` → 15 (8+7); `1.5` → 1.5; `3.0E-2` → 0.03; `1e3` → 1000; `TRUE`/`FALSE` → true/false; `T#5s` → 5000 ms; `T#1h30m` → 5400000 ms (3600000+1800000); `T#500ms` → 500; `T#-2s` → -2000; `TIME#2s` → 2000; `INT#5` → {5, Int}; `REAL#1.0` → {1, Real}; `DINT#-1` → {-1, DInt}; `WORD#16#FFFF` → {65535, Word}; `2#2` → SCL-L001 (chữ số 2 sai cơ số 2); `1..3` token hóa thành `1`, `..`, `3` (không phải Real `1.` — Real yêu cầu chữ số sau `.`).

**Bảng tính tay B — ưu tiên toán tử (§4.3): cây AST, gốc là toán tử nào (tính tay):**

| # | Biểu thức | Gốc AST | Cấu trúc |
|---|---|---|---|
| 1 | `a + b * c` | `+` | `+(a, *(b, c))` |
| 2 | `a * b + c * d` | `+` | `+(*(a, b), *(c, d))` |
| 3 | `NOT a AND b` | `AND` | `AND(NOT(a), b)` |
| 4 | `a AND b OR c AND d` | `OR` | `OR(AND(a, b), AND(c, d))` |
| 5 | `a OR b XOR c` | `OR` | `OR(a, XOR(b, c))` |
| 6 | `a = b AND c <> d` | `AND` | `AND(=(a, b), <>(c, d))` |
| 7 | `a < b = c` | `=` | `=(<(a, b), c)` |
| 8 | `-a + b` | `+` | `+(-(a), b)` |
| 9 | `-2 ** 2` | unary `-` | `-(2 ** 2)` = -4 (mũ chặt hơn unary) |
| 10 | `2 ** 3 ** 2` | `**` | `2 ** (3 ** 2)` = 512 (kết hợp phải — OQ-092) |
| 11 | `a + b - c` | `-` | `-(+(a, b), c)` (cùng mức, kết hợp trái) |
| 12 | `a / b MOD c` | `MOD` | `MOD(/(a, b), c)` (cùng mức, kết hợp trái) |
| 13 | `NOT NOT a` | `NOT` | `NOT(NOT(a))` |
| 14 | `(a + b) * c` | `*` | `*(+(a, b), c)` |
| 15 | `a AND b & c` | `AND` | `AND(AND(a, b), c)` (`&` = bí danh AND) |

**Bảng tính tay C — AST của một FB mẫu (tính tay, dạng rút gọn — `loc` lược, chỉ ghi kind/name/cấu trúc):**

Nguồn:
```
FUNCTION_BLOCK "FB_Motor"
VAR_INPUT
  iStart : Bool;
END_VAR
VAR_OUTPUT
  qRun : Bool;
END_VAR
BEGIN
  #qRun := #iStart;
END_FUNCTION_BLOCK
```

```json
{ "kind": "file", "blocks": [
  { "kind": "FB", "name": "FB_Motor",
    "varSections": [
      { "kind": "VAR_INPUT", "decls": [
        { "name": "iStart", "type": { "kind": "elementary", "name": "Bool" } } ] },
      { "kind": "VAR_OUTPUT", "decls": [
        { "name": "qRun", "type": { "kind": "elementary", "name": "Bool" } } ] } ],
    "body": [
      { "kind": "assign",
        "target": { "base": { "kind": "local", "name": "qRun" }, "path": [] },
        "value": { "kind": "ref",
          "ref": { "base": { "kind": "local", "name": "iStart" }, "path": [] } } } ] } ] }
```

Kiểm: 2 var_section (INPUT rồi OUTPUT); body 1 assign; target là local `#qRun` (không có path); value là ref `#iStart` bọc trong expr `ref`; không có `returnType` (FB không trả giá trị).

**Bảng tính tay D — lỗi + vị trí chính xác (tính tay):**

| # | Nguồn lỗi | Mã | Vị trí | Thông điệp / kỳ vọng |
|---|---|---|---|---|
| D1 | `#x := 5` thiếu `;` (dòng sau là `#y := 6;`) | SCL-P001 | (3,9) — token `5` | `expected ';'` tại token trước đó (đúng ghi chú §4.2) |
| D2 | `(* comment` không đóng (tới EOF) | SCL-L001 | (3,3) — vị trí `(*` | "comment không đóng" |
| D3 | `#x := 5 $ 3;` | SCL-L001 | (2,11) — ký tự `$` | ký tự không hợp lệ |
| D4 | `IF THEN` (thiếu điều kiện) | SCL-P002 | (2,6) — token `THEN` | `expected expression` |
| D5 | `s : String;` trong VAR | SCL-U001 | (2,7) — token `String` | kiểu String chưa hỗ trợ |
| D6 | `(* a (* b *) c *)` (comment lồng) | SCL-L001 | tại `*` của `*)` thừa | comment chỉ khớp tới `*)` đầu tiên (OQ-096) |
| D7a | `%X0.0` trong biểu thức | SCL-L001 | tại `%` | không có token địa chỉ nào khớp |
| D7b | `DB0.DBW0` trong biểu thức | SCL-P002 | tại token `DB0.DBW0` | `parseAddress` từ chối DB0 |
| D8 | Phục hồi: 2 statement lỗi xen 1 statement đúng — `#x := ;` (lỗi), `#y := 2;` (đúng), `#z := ;` (lỗi) | SCL-P002 × 2 | tại `;` sau `:=` mỗi dòng lỗi | 2 diagnostics; AST vẫn chứa assign `#y := 2;`; parse tiếp tục sau mỗi lỗi |
| D9 | `;` lẻ ở cấp file (sau `END_ORGANIZATION_BLOCK`) | SCL-P002 | tại `;` | file chỉ chứa block, không có statement lẻ |
| D10 | Vượt 100 lỗi trong một file | SCL-P003 | cuối danh sách | đúng 100 diagnostics lỗi + 1 SCL-P003, parse dừng |

**Test (mục tiêu: ≥ 70 test mới; tổng ≥ 721 = 651 + 70):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| lexer (~21) | `packages/vendor-siemens/src/scl/lexer.test.ts` | Bảng A: toàn bộ token + vị trí của OB mẫu (1 test assert deep-equal cả stream, hoặc 1 test/dòng); bảng A2: mỗi literal 1 case (giá trị đúng + `2#2` → SCL-L001); `1..3` → `1`,`..`,`3`; comment `//` + `(* *)` bị bỏ qua (không thành token); comment không đóng → SCL-L001 (D2); ký tự lạ `$` → SCL-L001 (D3); từ khóa không phân biệt hoa/thường (`if`, `If`, `IF` cùng token type; `"Main"` giữ nguyên case); property (fast-check, seed cố định): nối `image` của token = nguồn đã bỏ khoảng trắng/comment |
| parse hợp lệ (~45, gồm bảng B 15 + C) | `packages/vendor-siemens/src/scl/parser.test.ts` | Bảng B: 15 case ưu tiên (assert gốc AST + cấu trúc); bảng C: FB mẫu assert deep-equal AST (trừ `loc` — assert riêng `loc` của 2–3 node: block name, assign, literal); 5 loại block (OB/FC/FB/UDT/DB — mỗi loại ≥ 1 case, gồm FC có/không return type, DB dạng `"fbname"` và dạng STRUCT + BEGIN init); 6 var_section (mỗi loại ≥ 1); type: Array 1 chiều, struct nội tuyến, named; statement: assign (member `.` + index `[]`), IF/ELSIF/ELSE, CASE (label đơn + khoảng `..` + kết hợp `,`), FOR (có/không BY), WHILE, REPEAT, EXIT/CONTINUE/RETURN, call FB (`#sT(IN := #x, PT := T#3s)`), call FC trong biểu thức (`#r := "FC_Scale"(x := #a)`), `Q => #y`, positional arg, statement `;` rỗng, địa chỉ tuyệt đối `%I0.0`/`DB1.DBW4` trong lvalue |
| lỗi (~15, gồm bảng D) | `packages/vendor-siemens/src/scl/parser.test.ts` | D1–D10 (mỗi dòng 1–2 test: mã + line/col chính xác); thiếu `END_IF` → SCL-P002 tại EOF; ngoặc không đóng → SCL-P002; `String` → SCL-U001 (D5); `DB0.DBW0` → SCL-P002 (D7b); phục hồi D8: 2 diagnostics + AST chứa statement đúng; vượt 100 lỗi → 100 + SCL-P003 (D10) |
| diagnostics | `packages/schemas/src/diagnostics-catalog.test.ts` (nếu có) + `tests/gen-diagnostics.test.ts` | 5 mã SCL-* đăng ký trong catalog; `docs:diagnostics --check` khớp sau khi sinh lại (24 → 29 mã); mã SCL dùng trong parser đều có trong catalog (không mã lạ) |

**Mơ hồ (phân loại):** **Tier A (tự quyết):** chọn `EmbeddedActionsParser` (OQ-101 ghi lý do); tên hàm/API `parseScl`/`tokenizeScl`/`parseLiteralValue` + tên node AST như mục thiết kế; `SclToken` là dữ liệu thuần map từ `IToken`; thứ tự triển khai (lexer → ast → parser → diagnostics → test lỗi); test dùng `it.each` với bảng case dùng chung cho bảng A/B/D. **Tier B (mặc định + ghi OQ):** OQ-092 (`**` kết hợp phải), OQ-093 (`init` DB = `lvalue ":=" const_expr ";"`), OQ-094 (`const_expr` parse như `expr`, tính hằng kiểm ở P1.3), OQ-095 (bộ mã SCL-L001/P001/P002/P003/U001 + cách map từ lỗi Chevrotain), OQ-096 (comment lồng: khớp tới `*)` đầu tiên), OQ-097 (time literal đơn vị lạ → SCL-L001), OQ-098 (`#name` giữ dạng viết, so sánh không phân biệt hoa/thường ở P1.3), OQ-099 (`parseScl` trả AST từng phần + diagnostics; P1.3 từ chối lower khi có lỗi), OQ-100 (dạng callee của call statement/expression + positional chấp nhận ở parser), OQ-101 (recovery = `recoveryEnabled` + đồng bộ thủ công, spike-check API đầu triển khai), OQ-102 (`String`/`WString` → SCL-U001), OQ-103 (tên block chấp nhận ident trần hoặc `"..."`), OQ-104 (struct nội tuyến trong `type` có thân `{ var_decl }`). **Tier C (không chặn P1.2, đã ghi ở OWNER-INBOX):** OQ-105 (X-002/S1 — mã SCL thật chưa có; P1.2 làm theo EBNF, không chờ; khi có mã thật thì chạy S1, kết quả có thể sinh SCR điều chỉnh grammar — follow-up, không thuộc P1.2). Nếu khi triển khai phát hiện EBNF thiếu cấu trúc mà chỉ mã thật mới có → **không tự mở rộng grammar**, ghi OQ/SCR.

**Rủi ro + cách kiểm:** (1) X-002/S1 chưa có: EBNF có thể thiếu cấu trúc mà mã thật dùng nhiều (vd `POINTER`, `ANY`, mảng nhiều chiều, `ENO`) — giảm thiểu: parser báo SCL-U001 rõ ràng cho cấu trúc chưa hỗ trợ (không chạy sai im lặng); khi S1 chạy xong, top-10 thiếu sẽ thành SCR điều chỉnh phạm vi (P1.7 hoặc milestone sau). (2) API recovery của Chevrotain không cho đồng bộ mức statement như thiết kế — giảm thiểu: spike-check ở đầu triển khai (OQ-101); nếu không được thì dùng `recoveryEnabled` mặc định + test phục hồi quyết định, ghi rõ giới hạn vào STATE §17. (3) Chevrotain 13 ESM không khớp `moduleResolution: bundler`/vitest — giảm thiểu: smoke test import Chevrotain ở đầu triển khai (trước khi viết grammar); nếu lỗi thì dừng, báo nguyên nhân (không tự đổi bundler/tsconfig — đó là quyết định kiến trúc, tầng C). (4) `**` kết hợp phải (OQ-092) lệch TIA — giảm thiểu: test ghim mặc định; xác minh bằng đoạn SCL thật khi có (S1) hoặc PLCSIM, sửa parser + test nếu khác (ghi SCR nếu spec đổi). (5) Lỗi `previousToken` của Chevrotain không trỏ đúng token cho SCL-P001 — giảm thiểu: test D1 ghim vị trí; nếu API khác thì tự tính token trước đó từ token stream (lexer trả đủ token + offset).

**Ngoài phạm vi:** typecheck (`typecheck.ts`), lower AST→IR (`lower.ts`), `ir.ts`, `compileScl`/`compileProject`, `vcs ir dump` (P1.3); interpreter/scheduler/`SoftPlc`/force/snapshot (P1.4); std blocks (P1.5); LAD (P1.6); golden runner YAML + demo `motor-interlock` + UI + bench M1 §12.4 (P1.7); `project.ts` đọc file `plc/*.scl` (P1.7); script spike S1 (chạy khi có mã thật); sửa EBNF §4.2 / M1 §4.4; đổi `.dependency-cruiser.cjs` / `eslint.config.js` / root `tsconfig.json` / `vitest.config.ts` (ngưỡng vendor-siemens 85 đã có từ OQ-088); ADR mới; mã diagnostic ngoài 5 mã SCL; `docs/facts/` mới; P0.9 PWA.

**Gate P1.2 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s — P1.2 không chạm đường nóng bench; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.2: **≥ 721**. `pnpm-lock.yaml` chỉ thêm `chevrotain` + 5 gói `@chevrotain/*` (không đổi version khác — diff khác là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile` (dùng `git archive` để copy, không `cp -r` cả cây kèm `node_modules` — bài học ENOSPC ở P0.8).

## Kết quả triển khai P1.2 (2026-11-25, xong local — CHƯA mở PR)

**Triển khai ở bản sao `/tmp/vcs-p12`** (git archive từ HEAD `b17d4cc`, cài thật
`pnpm install --frozen-lockfile` exit 0; chevrotain cài bằng
`pnpm --filter @vcs/vendor-siemens add chevrotain@13.2.0 --save-exact`).
**Gate xanh toàn bộ ở bản sao:** lint 0 lỗi/0 warning; typecheck 0; depcheck
sạch (92 module, 151 dep); **test 746/746 (42 file) — mới +95** (lexer 32,
parser 57, diagnostics 6: catalog 4 + gen-diagnostics 2); coverage dòng
kernel 97.84 / schemas 95.98 / project 97.83 / runtime-iec 97.12 /
vendor-siemens 97.01 (ngưỡng 85/85/80/85/85 — đều đạt; riêng `scl/` 91.55
dòng); review:cheats SẠCH (124 file); `docs:diagnostics --check` khớp
(29 mã); build 3/3; bench TagDB 4/4 PASS (set/get 46.6M ops/s) +
orchestrator 480,893 bước/s PASS; test:e2e 5/5 (11.8 s); regression script
exit 0 (1 warning nhiễu sub-ms: flushChangesMs 0.063→0.09 ms, ngưỡng 1 ms —
hiện tượng đã ghi ở P0.7 §14, không fail). Lockfile chỉ thêm `chevrotain` +
5 gói `@chevrotain/*` 13.2.0, không đổi version khác (đã diff). Tổng test
**746 ≥ 721** (mục tiêu ≥ 70 mới: đạt 95).

**Lệch so với plan (ghi rõ, không sửa plan ngược):**
1. **Chevrotain 13 không có `ignoreCase`** trong `ITokenConfig` (kiểm từ
   `.d.ts` đã cài) — từ khóa dùng regex flag `i`. (Plan §17 ghi "spike-check
   `ignoreCase`" — API này không tồn tại.)
2. **Lexer Chevrotain là first-match theo thứ tự khai báo, KHÔNG phải
   longest-match** (đọc `tokenizeInternal` trong `lexer_public.ts`; chỉ
   `longer_alt` mới thay token đã khớp bằng token dài hơn). Plan ghi
   "longest-match" là sai. Hệ quả bắt buộc: `LineComment` trước `Slash`
   (không thì `// abc` thành `/`,`/`,`abc`); `RealLiteral` trước `IntLiteral`
   (không thì `1.5` thành `1`,`.`,`5` và `1e3` thành `1`,`e3`); mọi từ khóa +
   `BoolLiteral` có `longer_alt: Identifier` (không thì `IFX` thành `IF`+`X`).
   Đã probe xác nhận 3 bug rồi sửa; comment trong `lexer.ts` ghi rõ quy tắc
   thứ tự. `docs/semantics.md` §13 ghi VERIFIED.
3. **`DIAGNOSTIC_CODE_RE` mở rộng `-[EW]` → `-[ELPWU]`** — nếu không, scan
   mã chưa đăng ký của `gen-diagnostics.ts` bỏ qua lặng lẽ mã SCL
   (regex cũ không khớp `-L/-P/-U`). Kèm test `scanCodes` tìm được
   `SCL-P002`/`SCL-L001`.
4. **Giới hạn 100 diagnostics cắt sau khi parse xong** (`capDiagnostics`:
   giữ 100 đầu + thêm SCL-P003), không dừng sớm giữa chừng — dừng sớm làm
   block không đóng được và `file()` trả `undefined` (đã gặp khi thử, D10
   crash). `addDiag` vẫn chặn diagnostic thủ công khi đủ 100.
5. **D6 test dùng nguồn sạch** `(* outer (* inner *) *)` (1 SCL-L001 tại
   (3,24)); bản plan `(* a (* b *) c *)` còn tạo thêm P002 từ ident `c` thừa
   sau `*)` đầu tiên — hành vi đúng, không phải bug, ghi trong test.
6. **Vị trí D3/D4/D5/D7a/D9 trong test parser lệch plan** vì nguồn test có
   wrapper OB+BEGIN (+1 dòng) và khoảng trắng khác: D3 `$` (3,9) thay vì
   (2,11); D4 `THEN` (3,6) thay vì (2,6); D5 `String` (3,7) thay vì (2,7);
   D7a `%` (3,3); D9 `;` thừa ở (4,23) — ngay sau `END_ORGANIZATION_BLOCK`
   cùng dòng, không phải (4,1). D2 sort theo vị trí nên P002 (2,6) đứng
   trước L001 (3,3). Thiếu `END_IF`: P002 tại `END_ORGANIZATION_BLOCK`
   (5,1) — token lỗi là token đó, không phải EOF (EOF chỉ khi OB cũng không
   đóng; khi đó vị trí = cuối token thật cuối).
7. **2 bug parser tìm ra khi viết test (đã sửa code, không sửa kỳ vọng):**
   (a) `dbBlock` dạng STRUCT thiếu `;` sau `END_STRUCT` (UDT có, DB không)
   → P002 tại `;`; đã thêm `CONSUME(Semicolon)` như UDT. (b) rule `type`
   không chấp nhận kiểu named dạng `"UDT_Motor"` (chỉ Array/Struct/ident)
   → P002; đã thêm alternative `GlobalVar` → `named` (bỏ ngoặc kép).
8. **3 lỗi lint/typecheck khi chạy gate (đã sửa):** `toSclP002` check
   `token === undefined` thừa (type `IToken` không undefined — bỏ);
   `Object.values(SclTokens) as TokenType[]` assertion thừa (bỏ);
   `endTok` trong `udtBlock` gán mà không dùng (bỏ biến); helper `exprShape`
   trong test chạm `.name` trên `SclRef` abs (dùng `refShape` cho callee
   dạng ref); sort test dùng `!` (đổi sang object `{line, col}` + `?? 0`).

**OQ-092…104 đóng** (đã áp dụng ở P1.2, ghi ở open-questions.md).
**OQ-105 vẫn mở** (tier C, X-002/S1 chờ mã thật — quyết định "không chờ"
đã áp dụng; S1 chạy khi có mã thật, kết quả có thể sinh SCR).

**Đề xuất follow-up (không làm trong P1.2):** (i) `check-bench-regression.mjs`
cảnh báo nhiễu trên metric sub-ms (flushChangesMs) — thêm ngưỡng tuyệt đối
như đã ghi ở P0.7 §14. (ii) `#fb(...)` ở vị trí biểu thức cho SCL-P001 —
hành vi đúng theo OQ-100, nhưng thông điệp có thể rõ hơn ở P1.3 (ghi "FB
call không phải expression").

## 18. Kế hoạch P1.3 — Typecheck + lower AST→IR + `vcs ir dump` (plan-first, 2026-11-25)

**Điểm xuất phát:** P1.2 **đã merge PR #21** (merge commit `278e3af`, develop head `278e3af` — parent xác minh qua MCP read, `merged_at` 2026-11-24T22:12:54Z tức 2026-11-25 05:12 +07; CI 8 successful + 2 skipped). Tổng test hiện tại **746/746** (42 file). Diagnostic: **29 mã**. PROMPTS P1.3 nguyên văn: "Làm P1.3 theo AGENTS.md §9 (plan-first). Đọc: … → AMENDMENTS (A8) → M1 §4.4, 6. Nhiệm vụ: typecheck.ts (widening ngầm định; thu hẹp phải tường minh), lower.ts (AST → IR cây có kiểu, serializable JSON), CLI vcs ir dump. Diagnostic dùng bản chuẩn ở @vcs/schemas. Gate: ≥ 20 test kiểu; IR dump JSON ổn định (golden)."

**Hiểu biết (tóm tắt):** (1) P1.3 là tầng ngữ nghĩa đầu tiên đứng trên AST của P1.2: typecheck sai thì IR sai, interpreter P1.4 chạy sai mà "trông có vẻ đúng" — nên bảng tính tay (lattice widening, kết quả nhị phân, IR JSON, vị trí lỗi) phải tự tính trước, không sao chép từ implementation. (2) Spec cho đủ quy tắc: §4.4 (widening ngầm định, thu hẹp phải tường minh, kiểu kết quả, kiểm tra phải làm) + §6 (hình IR) + §10 (`compileScl`) + §7.1/§7.2/§7.3 (quy tắc runtime mà typecheck/lower phải chuẩn bị: TEMP warning, đệ quy SCL-S020, intrinsic) — các khoảng trống là: IR dùng `Map` nhưng phải serializable JSON; `SrcMap`/`SrcRef`/`IrDb`/`IrUdt`/`IrObBinding`/`IrInterface`/`PrimitiveType`/`BinFn` không được định nghĩa; chỉ có 1 mã lỗi được nêu tên (SCL-T010); diễn giải kiểu của địa chỉ tuyệt đối trần; FC trả giá trị bằng cách nào; OB ánh xạ sang số OB ra sao; system FB (TON…) ở P1.3 chưa có layout — tất cả mặc định tier B + OQ, không hỏi trước. (3) Ràng buộc đồ thị phụ thuộc (`.dependency-cruiser.cjs`) quyết định vị trí file: `runtime-iec` chỉ được import schemas/kernel/runtime-iec; `vendor-siemens` được import schemas/runtime-iec/vendor-siemens; interpreter P1.4 nằm ở `runtime-iec` nên **không thể import vendor-siemens** → kiểu IR phải nằm ở `runtime-iec/src/ir.ts`, còn typecheck/lower/compile nằm ở `vendor-siemens/src/scl/` và import IR từ runtime-iec. (4) `apps/cli` chưa phụ thuộc `@vcs/vendor-siemens`/`@vcs/runtime-iec` — `vcs ir dump` cần thêm `@vcs/vendor-siemens: workspace:*` vào `apps/cli/package.json` + sinh lại lockfile bằng `pnpm install` thật ở `/tmp` (link workspace, không đổi version khác). (5) X-002/S1 vẫn mở — P1.3 **không chờ** (xem OQ-121): typecheck/lower theo spec §4.4/§6, không theo mã thật; strict là mặc định của spec, S1/PLCSIM sau này chỉ có thể nới lỏng qua SCR. (6) Hạ tầng đã sẵn: `parseScl` trả `{ ast, diagnostics }` (OQ-099 — P1.3 từ chối lower khi diagnostics chứa lỗi); `layoutStruct` (P1.1) nhận `FieldType` trung lập — P1.3 map `SclType` → `FieldType`; `TYPE_INFO`/`isIntegerType`/`isFloatType`/`isBitStringType` (P1.1); `DIAGNOSTIC_CODE_RE` hiện `-[ELPWU]` — phải mở rộng thêm `T`/`S` nếu không scan mã mới sẽ bỏ qua lặng lẽ (bài học P1.2 #3); ngưỡng coverage 85 dòng đã có cho cả runtime-iec và vendor-siemens (OQ-088); `formatDiagnostic` ở schemas.

**Phạm vi (PROMPTS P1.3; M1 §4.4, §6, §7.1–§7.3, §10, §12.1–§12.2; AMENDMENTS A8, D6; M1 §17):**

| File | Nội dung |
|---|---|
| `packages/runtime-iec/src/ir.ts` | Kiểu IR (mục 1 thiết kế): `IrProgram`, `IrBlock`, `IrStmt`, `IrExpr`, `IrLValue`, `IrType`, `PrimitiveType`, `BinFn`, `IrInterface`, `IrVar`, `IrField`, `IrDb`, `IrUdt`, `IrObBinding`, `SrcRef` |
| `packages/runtime-iec/src/index.ts` | Export các kiểu IR |
| `packages/vendor-siemens/src/scl/typecheck.ts` | Đại số kiểu (lattice widening, kiểu kết quả) + kiểm tra (scope, const eval, definite-assignment TEMP, call graph đệ quy) + `typecheckFile` |
| `packages/vendor-siemens/src/scl/lower.ts` | `lowerFile`: AST đã typecheck → `IrProgram` (chèn `convert`, fold `VAR_CONSTANT`, ánh xạ call) |
| `packages/vendor-siemens/src/scl/compile.ts` | `compileScl` (chữ ký M1 §10), `compileSclProgram`, `CompileContext`, `irToJson` (stable stringify) |
| `packages/vendor-siemens/src/scl/typecheck.test.ts` | Test typecheck (bảng A + C + D) |
| `packages/vendor-siemens/src/scl/lower.test.ts` | Test lower (bảng B + D) |
| `packages/vendor-siemens/src/scl/compile.test.ts` | Test compile + golden `irToJson` (bảng E) |
| `packages/vendor-siemens/src/scl/golden/*.json` | 3 golden IR dump: `fb-motor.json`, `fc-scale.json`, `db-motor.json` (bảng B + E) |
| `packages/vendor-siemens/src/index.ts` | Export `compileScl`, `compileSclProgram`, `typecheckFile`, `lowerFile`, kiểu IR (re-export từ runtime-iec) |
| `packages/schemas/src/diagnostics-catalog.ts` | Thêm 13 mã: SCL-T001…T011, SCL-S020, SCL-W001 (OQ-107); `DIAGNOSTIC_CODE_RE` mở rộng `-[ELPWU]` → `-[ELPSTWU]` |
| `docs/diagnostics.md` | Sinh lại bằng script (29 → 42 mã) — không sửa tay |
| `apps/cli/package.json` + `pnpm-lock.yaml` | Thêm dep `@vcs/vendor-siemens: workspace:*` cho CLI (lockfile sinh lại bằng `pnpm install` thật ở `/tmp` — chỉ thêm link workspace) |
| `apps/cli/src/commands/ir.ts` | Lệnh `vcs ir dump <file.scl> [--out <file>]` (mục 6 thiết kế) |
| `apps/cli/src/commands/index.ts` | Đăng ký lệnh `ir` |
| `apps/cli/src/commands/ir.test.ts` | Test CLI (exit code + stdout JSON) |
| `docs/semantics.md` | Thêm §14: quyết định typecheck/lower/IR, mỗi điểm gắn `VERIFIED`/`UNVERIFIED` |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§18) + OQ-106…126 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, chỗ KHÔNG làm):**

1. **`ir.ts` (M1 §6) — kiểu IR thuần (plain object, serializable JSON), mọi `IrStmt`/`IrBlock` có `src`.** Quyết định nền (OQ-106): `IrProgram` dùng **mảng** (`blocks: IrBlock[]`, `dbs: IrDb[]`, `udts: IrUdt[]`, `organization: IrObBinding[]`), sắp xếp theo `id`/`name`/`ob` để dump tất định — spec §6 phác `Map` nhưng đồng thời yêu cầu serializable JSON (`Map` stringify thành `{}`); interpreter P1.4 tự build index `Map` một lần lúc nạp. Struct type inline field (không tham chiếu tên UDT) để interpreter không cần tra cứu; `IrProgram.udts` giữ định nghĩa chuẩn.
```ts
export type PrimitiveType = Exclude<DataType, 'String'>; // String không hỗ trợ ở M1
export type IrType =
  | PrimitiveType
  | { kind: 'array'; elem: IrType; lo: number; hi: number }
  | { kind: 'struct'; name?: string; fields: IrField[] };
export interface IrField {
  name: string; type: IrType;
  byteOffset: number; bitOffset?: number;
  size: number; // byte, trừ Bool = 1 (bit) — cùng quy ước layout.ts FieldInfo (P1.1)
  init?: number | boolean; // chỉ dùng cho field DB có giá trị khởi tạo (bảng D-c)
}
export interface IrVar { name: string; type: IrType; init?: number | boolean; }
export interface IrInterface {
  input: IrVar[]; output: IrVar[]; inout: IrVar[]; static: IrVar[]; temp: IrVar[];
  returnType?: IrType; // chỉ FC
}
export interface SrcRef { file: string; line: number; col: number; endLine: number; endCol: number; }
// SrcMap trong spec §6 = SrcRef (cùng hình: vị trí block/statement); không định nghĩa riêng.
export interface IrBlock {
  id: string; kind: 'OB' | 'FC' | 'FB'; name: string; number?: number; // number: số OB (OQ-113); FC/FB không có số trong nguồn → undefined
  interface: IrInterface; body: IrStmt[]; src?: SrcRef;
}
export interface IrDb { id: string; name: string; fbName?: string; fields: IrField[]; size: number; }
export interface IrUdt { id: string; name: string; fields: IrField[]; size: number; }
export interface IrObBinding { ob: number; block: string; cycleMs?: number; }
export interface IrProgram { blocks: IrBlock[]; dbs: IrDb[]; udts: IrUdt[]; organization: IrObBinding[]; }
export type BinFn = 'add' | 'sub' | 'mul' | 'div' | 'mod'
  | 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge' | 'and' | 'or' | 'xor';
export type IrExpr =
  | { op: 'const'; type: IrType; value: number | boolean }
  | { op: 'load'; type: IrType; ref: IrLValue }
  | { op: 'unary'; fn: 'neg' | 'not' | 'bnot'; type: IrType; a: IrExpr }
  | { op: 'binary'; fn: BinFn; type: IrType; a: IrExpr; b: IrExpr }
  | { op: 'convert'; from: IrType; to: IrType; a: IrExpr; mode?: 'round' | 'trunc' }
  | { op: 'intrinsic'; fn: string; type: IrType; args: IrExpr[] }
  | { op: 'callFcExpr'; block: string; args: [string, IrExpr][]; type: IrType };
export type IrLValue =
  | { k: 'local'; name: string }
  | { k: 'static'; path: string[] }
  | { k: 'dbField'; db: string; path: string[] }
  | { k: 'abs'; area: 'I' | 'Q' | 'M'; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'absDb'; db: number; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'index'; base: IrLValue; index: IrExpr };
export type IrStmt =
  | { op: 'assign'; target: IrLValue; value: IrExpr; src?: SrcRef }
  | { op: 'if'; cond: IrExpr; then: IrStmt[]; elsif: { cond: IrExpr; body: IrStmt[] }[]; else: IrStmt[]; src?: SrcRef }
  | { op: 'case'; sel: IrExpr; arms: { labels: (number | [number, number])[]; body: IrStmt[] }[]; else: IrStmt[]; src?: SrcRef }
  | { op: 'for'; var: string; from: IrExpr; to: IrExpr; by?: IrExpr; body: IrStmt[]; src?: SrcRef }
  | { op: 'while'; cond: IrExpr; body: IrStmt[]; src?: SrcRef }
  | { op: 'repeat'; body: IrStmt[]; until: IrExpr; src?: SrcRef }
  | { op: 'exit'; src?: SrcRef }
  | { op: 'continue'; src?: SrcRef }
  | { op: 'return'; src?: SrcRef }
  | { op: 'callFb'; instance: IrLValue; block: string; inArgs: [string, IrExpr][]; outArgs: [string, IrLValue][]; inoutArgs: [string, IrLValue][]; src?: SrcRef }
  | { op: 'callFc'; block: string; args: [string, IrExpr][]; ret?: IrLValue; src?: SrcRef }
  | { op: 'callSys'; fn: string; instance?: IrLValue; inArgs: [string, IrExpr][]; outArgs: [string, IrLValue][]; src?: SrcRef };
```
Quy tắc ghim: `IrExpr` **không** có `src` (spec §6 chỉ yêu cầu `src` trên `IrStmt` — lỗi ở biểu thức lấy vị trí từ AST lúc typecheck, không cần src trong IR); `**` không có trong `BinFn` — lower thành `intrinsic 'POWER'` (OQ-114); `elsif` là danh sách, không phải `if` lồng nhau (đọc "ELSIF lồng nhau" ở §6 theo nghĩa danh sách nhánh); `for.var` là tên string (lấy từ `ForStmt.var` là `SclLValue` — phải là local trần, không path, xem mục 2); `callFc.args` luôn là cặp `[tên, expr]` — arg positional của FC được lower đặt tên theo thứ tự khai báo (OQ-123).

2. **`typecheck.ts` — kiểm tra, không sửa AST.** `typecheckFile` trả bảng tra cứu kiểu (key là node AST, không mutate AST P1.2) để `lower` dùng lại — tránh nhân đôi logic suy luận kiểu:
```ts
export type Section = 'input' | 'output' | 'inout' | 'static' | 'temp' | 'const';
export interface SymbolInfo { name: string; section: Section; type: IrType; init?: number | boolean; fbType?: string; }
export interface BlockSymbols { blockId: string; vars: Map<string, SymbolInfo>; } // key = tên local lowercased (OQ-098)
export interface TypecheckResult {
  diagnostics: Diagnostic[];
  types: Map<SclExpr | SclLValue, IrType>; // kiểu đã phân giải của mọi expr/lvalue
  blocks: Map<string, BlockSymbols>;       // key = block id lowercased
  udts: Map<string, IrUdt>;                // key = tên UDT lowercased (OQ-119)
  dbs: Map<string, IrDb>;                  // key = tên DB lowercased
}
export function typecheckFile(file: SclFile, fileName: string, ctx: CompileContext): TypecheckResult;
// Hàm đại số kiểu thuần, export để lower dùng chung (không nhân đôi):
export function widen(from: PrimitiveType, to: PrimitiveType): boolean; // có cạnh widening trực tiếp/gián tiếp
export function commonType(a: IrType, b: IrType): IrType | undefined;    // LUB trong lattice, undefined = không có
export function binaryResultType(op: string, lt: IrType, rt: IrType): IrType | undefined;
export function unaryResultType(op: '+' | '-' | 'NOT', t: IrType): IrType | undefined;
export function evalConst(expr: SclExpr, scope: BlockSymbols): { value: number | boolean } | { error: string };
```
**Lattice widening (§4.4, chỉ đúng các cạnh liệt kê — không thêm):** `SInt→Int→DInt→Real→LReal`; `USInt→UInt→UDInt`; `Byte→Word→DWord`; `Real→LReal`. `Bool` không widening đi đâu; `Time` không widening sang `DInt`/`Real` (OQ-124). **Kiểu kết quả nhị phân:** `Int ∘ Int → Int` (không tự nâng lên DInt); hai vế widening về `commonType` rồi tính; `**` luôn `Real`/`LReal` (`Int ** Int → Real`); `/` và `DIV` trên số nguyên đều cắt về 0 (cùng `BinFn 'div'`); `MOD` chỉ số nguyên, dấu theo số bị chia; so sánh (`=`,`<>`,`<`,`>`,`<=`,`>=`) trả `Bool`; `AND`/`OR`/`XOR` trên `Bool` = logic, trên `Byte`/`Word`/`DWord` = bitwise (hai vế phải cùng họ sau widening); phép số học (`+`,`-`,`*`,`/`,`MOD`,`DIV`,`**`) chỉ trên số nguyên/số thực/`Time` — trên bit-string → SCL-T003 (spec không nói; mặc định an toàn, ghi ở OQ-107/T003); `=`/`<>` được trên mọi kiểu cùng họ (kể cả `Bool`, bit-string); `<`/`>`/`<=`/`>=` không được trên `Bool`/bit-string → SCL-T003. **Gán:** widening được → OK (lower chèn `convert`); thu hẹp trong họ hoặc chéo họ số/bit-string (`DInt→Int`, `Real→Int`, `Word→Int`, `Int→Word`, `DWord→DInt`…) → **SCL-T010** + hint hàm chuyển đổi; không liên quan (`Bool↔Int`, `Time↔Int`, struct/array sai) → **SCL-T002**. **Kiểm tra (§4.4, mỗi kiểm tra có mã + test bảng C):** tên chưa khai báo → T001; gán vào `VAR_INPUT` (FB/FC) hoặc `VAR_CONSTANT` → T006; gọi FB thiếu instance → T004; tham số không tồn tại / thừa / thiếu bắt buộc (FC) / sai kiểu → T004 (tham số FC có `init` là tùy chọn, không bắt buộc); truy cập member/index sai, chỉ số hằng ngoài khoảng → T005; `EXIT`/`CONTINUE` ngoài vòng lặp → T007; `RETURN` ở đâu cũng hợp lệ (thoát block hiện tại); FC không trả giá trị mà dùng trong biểu thức → T004; OB dùng làm callee → T004; khai báo trùng tên trong cùng scope → T009; `const_expr` không hằng (init `VAR`/`VAR_CONSTANT`, label CASE, init DB) → T008; UDT đệ quy → T011; tên kiểu không biết → T001. **Địa chỉ tuyệt đối (OQ-110):** load/store trần diễn giải mặc định theo width — bit→`Bool`, 8→`Byte`, 16→`Int`, 32→`DInt` (64 → `LReal` — `%MD` 64-bit không có trong P1.1, `width` 64 chỉ dành cho `LReal` qua DBD kép? Không — ghi rõ: width 64 chỉ xuất hiện khi type là `LReal` qua khai báo; load abs trần tối đa 32 bit → `DInt`); muốn diễn giải khác phải dùng hàm chuyển đổi tường minh (vd `DINT_TO_REAL(%MD0)`). **Hằng:** `evalConst` chỉ tính literal + unary/binary trên hằng + ref tới `VAR_CONSTANT` (đã tính trước); ref khác → lỗi T008. **`VAR_CONSTANT` ref được lower fold thành literal** (không có vùng nhớ runtime); không fold phép tính hằng (`5 * 2` giữ nguyên trong IR — IR trung thực với nguồn, P1.4 tính). **TEMP (OQ-120, M1 §7.1):** phân tích definite-assignment đơn giản — đọc `VAR_TEMP` trước khi gán trong cùng block → cảnh báo **SCL-W001** (severity `warning`, không làm fail compile); luật join: sau `IF`, biến chỉ "đã gán" nếu gán ở cả hai nhánh (hoặc trước đó); trong vòng lặp chỉ tính gán trước vòng lặp. **Đệ quy (OQ-122, M1 §7.1):** build call graph từ các call trong unit biên dịch + `ctx.blocks`; chu trình → **SCL-S020** tại callee gây chu trình (trực tiếp + gián tiếp); chỉ phát hiện trong phạm vi đã nạp, không quét toàn project. **System FB (OQ-111):** kiểu `TON`/`CTU`/`R_TRIG`/… trong `VAR` và call tới chúng → **SCL-U001** "system block chưa hỗ trợ (P1.5)" — chưa có layout std nên không thể kiểm tra arg; ồn ào, không im lặng. **FOR (OQ-117):** biến vòng lặp phải là local integer đã khai báo (`SInt`/`Int`/`DInt`/`USInt`/`UInt`/`UDInt`, không path); `from`/`to`/`by` widening về kiểu biến vòng lặp; `by` mặc định 1, được âm; **không** kiểm việc sửa biến vòng lặp trong thân (spec không nói — ghi rõ là không kiểm). **CASE (OQ-118):** selector phải integer (widening được); label phải hằng (không → T008), giá trị label trùng (kể cả trùng trong khoảng) → T005.
3. **`lower.ts` — AST + `TypecheckResult` → `IrProgram`, không kiểm tra lại kiểu (chỉ tra cứu).**
```ts
export function lowerFile(file: SclFile, checked: TypecheckResult, fileName: string): IrProgram;
```
Quy tắc: mỗi `SclType` → `IrType` qua `resolveType` (elementary chuẩn hóa case-insensitive về `DataType` — tên kiểu không biết đã bị T001 chặn ở typecheck; `named` → struct inline từ `checked.udts`; `array` → `{kind:'array', elem, lo, hi}`; `struct` nội tuyến → `{kind:'struct', fields}` qua `layoutStruct`); interface block lấy từ 6 `VarSection` (thứ tự khai báo giữ nguyên); `init` của `VarDecl` → `IrVar.init` (đã `evalConst` ở typecheck); `SclLValue` → `IrLValue`: local `#x` → `local` (tra `BlockSymbols`: nếu là instance FB → `static` với path; nếu là member của instance → `static` path `[fb, ...]`); `"DB".field` → `dbField`; `%I0.0`/`DB1.DBW4` → `abs`/`absDb` với `type` theo OQ-110; `base[index]` → `index` (chỉ số không hằng thì kiểm runtime ở P1.4, hằng ngoài khoảng đã bị T005 chặn). Biểu thức: literal → `const` (int literal mặc định `Int`; typed literal lấy `type` — `WORD#16#FFFF` → `Word`; time literal → `Time`, giá trị ms); ref → `load`; unary `+` bỏ (identity), `-` → `neg`, `NOT` trên `Bool` → `not`, trên bit-string → `bnot`; binary → `binary` với `fn` theo bảng (`+`→add, `-`→sub, `*`→mul, `/`/`DIV`→div, `MOD`→mod, `=`→eq, `<>`→ne, `<`→lt, `<=`→le, `>`→gt, `>=`→ge, `AND`/`&`→and, `OR`→or, `XOR`→xor) + chèn `convert` widening hai vế về `commonType`; `**` → `intrinsic 'POWER'` (OQ-114); call FC trong biểu thức → `callFcExpr`; call FC dạng statement → `callFc` (`ret` = target của `Q =>` nếu có, ngược lại undefined — FC có return type mà gọi dạng statement thì giá trị trả bị bỏ); call FB → `callFb` (instance từ callee: `#fb` → `local`, `"DB"` → `dbField` path `[]`; arg `:=` → `inArgs` nếu tham số là INPUT, `inoutArgs` nếu IN_OUT (giá trị phải là lvalue — không phải lvalue → T004); arg `=>` → `outArgs`; arg positional cho FB → đã bị T004 chặn ở typecheck; arg positional cho FC → đặt tên theo thứ tự khai báo, IN_OUT positional phải là lvalue); call system FB → không tới được lower (đã bị SCL-U001 chặn); intrinsic call (`ABS`/`SQRT`/…/`X_TO_Y`, OQ-115) → `convert` cho `REAL_TO_INT`/`ROUND` (mode `round`), `TRUNC` (mode `trunc`), `INT_TO_REAL`… (không mode, widening tường minh); `CEIL`/`FLOOR`/`ABS`/`SQRT`/`MIN`/`MAX`/`LIMIT`/`SHL`/`SHR`/`ROL`/`ROR`/`NORM_X`/`SCALE_X` → `intrinsic` với `fn` = tên gốc; `BOOL_TO_*` chỉ chấp nhận `BOOL_TO_INT`/`BOOL_TO_DINT`/`BOOL_TO_BYTE`/`BOOL_TO_WORD`/`BOOL_TO_DWORD` (theo "bảng VERIFY" §7.3 — bảng không tồn tại trong spec, mặc định hẹp, ghi OQ-115); tên intrinsic không biết → T004 ở typecheck. **FC trả giá trị (OQ-112):** gán vào tên FC của chính block đó (`"FC_Scale" := …` hoặc `#FC_Scale := …`, so sánh không phân biệt hoa/thường) → lower thành assign tới local tổng hợp tên = tên FC; lower tự thêm `IrVar { name: <tên FC>, type: returnType }` vào `interface.temp` (P1.4 đọc local này sau khi `callFcExpr` chạy); khai báo biến trùng tên FC → T009 ở typecheck; `RETURN` trong FC chỉ điều khiển luồng (giá trị trả = local FC-name hiện tại, mặc định 0/false). **DB/UDT:** UDT block → `IrUdt` (field qua `layoutStruct`, `size` làm tròn chẵn theo §3.4); DB dạng STRUCT → `IrDb` + `init` từ `DbBlock.init` (lvalue base global phải là chính tên DB — khác → T005; field không tồn tại → T005; giá trị không hằng → T008; gán trùng field → T009; giá trị vào `IrField.init`); DB dạng `"fbname"` → `IrDb` với `fbName`, layout = `VAR_INPUT + VAR_OUTPUT + VAR_IN_OUT` (4 byte nội bộ, không lộ — lower vẫn tính 4 byte vào layout nhưng không tạo field) + `VAR(static)` theo thứ tự khai báo (§3.5, OQ-125), fbName không biết → T001; FB khai báo trong `VAR` (static) của FB cha → field struct lồng (multi-instance, layout lồng trong DB cha). **OB (OQ-113):** `IrBlock.number` + `organization`: tên `"Main"` (không phân biệt hoa/thường) → OB 1; tên khớp `/^OB(\d+)$/i` → số đó; tên khác → không có binding (block vẫn biên dịch, không vào `organization` — binding là việc mức project, `compileProject` P1.7). **Vị trí:** `IrStmt.src`/`IrBlock.src` lấy từ `SclStmt.loc`/`SclBlock.loc` (đổi `offset`/`length` bỏ đi — `SrcRef` chỉ giữ file/line/col/endLine/endCol); `endCol` exclusive (quy ước repo, P1.2).
4. **`compile.ts` — pipeline + điểm vào CLI (OQ-108, OQ-109).**
```ts
export interface CompileContext {
  udts: Map<string, IrUdt>; dbs: Map<string, IrDb>; blocks: Map<string, IrBlock>; // key = id/name lowercased
}
export function createCompileContext(): CompileContext;
export function compileScl(source: string, fileName: string, ctx?: CompileContext)
  : { blocks: IrBlock[]; diagnostics: Diagnostic[] }; // đúng chữ ký M1 §10
export function compileSclProgram(source: string, fileName: string, ctx?: CompileContext)
  : { program: IrProgram; diagnostics: Diagnostic[] }; // toàn bộ IR (kể cả UDT/DB) cho `vcs ir dump`
export function irToJson(program: IrProgram): string; // stable stringify: sort key đệ quy + indent 2 (OQ-126)
```
Pipeline `compileScl`: `parseScl` → nếu `diagnostics` chứa lỗi (OQ-099) → trả `{ blocks: [], diagnostics }` ngay, **không lower**; `typecheckFile` → nếu có lỗi → trả `{ blocks: [], diagnostics: parse + typecheck }` (warning W001 không chặn); `lowerFile` → cập nhật `ctx` (udts/dbs/blocks của file này) → trả `blocks` (chỉ OB/FC/FB của file này, theo §10). `compileSclProgram`: cùng pipeline, trả `program` = toàn bộ `ctx` sau khi lower (blocks/dbs/udts đã tích lũy + sắp xếp). Diagnostics sắp xếp theo vị trí (`sortDiagnostics` ở schemas). `irToJson` phải tất định theo từng byte (key sort đệ quy, không phụ thuộc thứ tự chèn của `Map`).
5. **Mã chẩn đoán (A8/D6) — đăng ký trước khi dùng (OQ-107):**
```ts
// packages/schemas/src/diagnostics-catalog.ts — thêm vào SCL_CATALOG
'SCL-T001': { severity: 'error', title: 'Tên chưa khai báo', hint: 'Khai báo biến/kiểu/block trước khi dùng, kiểm tra chính tả.' }
'SCL-T002': { severity: 'error', title: 'Kiểu không khớp', hint: 'Đổi kiểu biến hoặc giá trị cho khớp; thu hẹp phải dùng hàm chuyển đổi tường minh.' }
'SCL-T003': { severity: 'error', title: 'Toán tử không áp dụng cho kiểu', hint: 'Phép số học chỉ dùng cho số nguyên/số thực/Time; AND/OR/XOR/NOT dùng cho Bool hoặc Byte/Word/DWord.' }
'SCL-T004': { severity: 'error', title: 'Lỗi gọi block/hàm', hint: 'Gọi FB cần instance (#fb hoặc "DB"); kiểm tra tên và kiểu tham số trong khai báo block.' }
'SCL-T005': { severity: 'error', title: 'Truy cập member/index sai', hint: 'Kiểm tra tên field, kiểu index và khoảng chỉ số hằng của mảng.' }
'SCL-T006': { severity: 'error', title: 'Gán không hợp lệ', hint: 'VAR_INPUT chỉ đọc trong FB/FC; VAR_CONSTANT không được gán.' }
'SCL-T007': { severity: 'error', title: 'EXIT/CONTINUE ngoài vòng lặp', hint: 'EXIT/CONTINUE chỉ dùng trong FOR/WHILE/REPEAT.' }
'SCL-T008': { severity: 'error', title: 'Biểu thức không hằng', hint: 'Giá trị khởi tạo, label CASE và init DB phải là hằng (literal, phép tính trên hằng, VAR_CONSTANT).' }
'SCL-T009': { severity: 'error', title: 'Khai báo trùng tên', hint: 'Đổi tên một trong hai khai báo trong cùng scope.' }
'SCL-T010': { severity: 'error', title: 'Thu hẹp ngầm định', hint: 'Dùng REAL_TO_INT(...)/TRUNC(...) hoặc hàm X_TO_Y tường minh.' }
'SCL-T011': { severity: 'error', title: 'Định nghĩa kiểu đệ quy', hint: 'UDT không được chứa chính nó (trực tiếp hay gián tiếp).' }
'SCL-S020': { severity: 'error', title: 'Đệ quy gọi block', hint: 'FC/FB không được gọi chính nó (trực tiếp hay gián tiếp) — tách thành block khác.' }
'SCL-W001': { severity: 'warning', title: 'Đọc TEMP trước khi ghi', hint: 'TEMP không khởi tạo trên PLC thật; gán giá trị trước khi đọc.' }
```
`DIAGNOSTIC_CODE_RE`: `-[ELPWU]` → `-[ELPSTWU]` (nếu không, scan mã chưa đăng ký của `gen-diagnostics.ts` bỏ qua lặng lẽ mã T/S — bài học P1.2 #3); kèm test `scanCodes` tìm được `SCL-T002`/`SCL-S020`. Chạy `pnpm docs:diagnostics` sinh lại `docs/diagnostics.md` (29 → 42 mã); `docs:diagnostics --check` phải khớp ở gate.
6. **CLI `vcs ir dump` (M1 §6, OQ-126):** `apps/cli/src/commands/ir.ts` export `registerIr(program: Command)` — tạo nhóm `ir` + subcommand `dump <file.scl> [--out <file>]`; đọc file (UTF-8, chuẩn hóa BOM/CRLF như `loadProject`); gọi `compileSclProgram`; nếu diagnostics có lỗi → in từng dòng qua `formatDiagnostic` (schemas) + exit **2**; thành công → in `irToJson(program)` ra stdout (hoặc ghi `--out`) + exit **0**; thiếu file/tham số sai → exit **3** với thông điệp usage (đúng quy ước `run.ts` P0.4: 0 ok, 2 lỗi nội dung, 3 lỗi tham số). `apps/cli/src/commands/index.ts` gọi `registerIr`. Thêm dep `@vcs/vendor-siemens: workspace:*` vào `apps/cli/package.json` (tsup build giữ nguyên pattern P0.5 — dep workspace khai báo trực tiếp để dist resolve được; `tsconfig.base.json` paths `@vcs/*` đã có sẵn nên typecheck không cần thêm gì).
7. **Golden + semantics:** 3 golden JSON ở `packages/vendor-siemens/src/scl/golden/` (`fb-motor.json`, `fc-scale.json` từ bảng B; `db-motor.json` từ bảng D-c/E3); test `compile.test.ts` assert `irToJson(compileSclProgram(...))` bằng đúng file golden (so sánh string, không parse lại — để bắt cả thứ tự key); `ir.test.ts` assert exit code + stdout JSON parse được và bằng golden `fb-motor.json` (không golden riêng cho CLI). `docs/semantics.md` thêm §14 (typecheck/lower/IR) với nhãn `VERIFIED`/`UNVERIFIED` cho từng điểm (lattice, convert, FC return, abs mặc định, TEMP warning, đệ quy, OB binding).

**Đã loại:** (1) IR dùng `Map` như phác §6 — mâu thuẫn yêu cầu serializable JSON (OQ-106). (2) Mutate AST để gắn kiểu (thêm field `type` vào node) — phá tính thuần/serializable của AST P1.2 và làm vỡ test deep-equal; dùng side-table `Map` keyed by node. (3) Lower tự suy luận lại kiểu — nhân đôi logic §4.4; lower chỉ tra `TypecheckResult` + hàm đại số dùng chung. (4) Typecheck dạng Hindley-Milner/suy luận kiểu đầy đủ — SCL là ngôn ngữ khai báo tường minh, không cần. (5) Fold phép tính hằng ở lower — IR giữ nguyên phép tính, P1.4 tính (chỉ fold ref `VAR_CONSTANT` vì không có vùng nhớ). (6) Phát hiện đọc TEMP trước khi ghi bằng dataflow đầy đủ (reaching definitions) — dùng definite-assignment đơn giản, đủ cho §7.1. (7) Chấp nhận system FB (`TON`…) ở P1.3 — chưa có layout std, chấp nhận sẽ kiểm tra arg sai im lặng; báo SCL-U001 tới P1.5 (OQ-111). (8) `compileProject` đọc nhiều file `plc/*.scl` — P1.7 (P1.3 chỉ một file + `CompileContext` tích lũy). (9) Interpreter/scheduler/`SoftPlc`/force/snapshot — P1.4. (10) Dependency mới — không cần (chỉ thêm link workspace). (11) ADR mới — quyết định IR/lattice là thực thi spec §6/§4.4, không phải quyết định kiến trúc mới; ghi vào plan + semantics §14.

**Bảng tính tay A — widening + kiểu kết quả nhị phân (§4.4, tính tay):**

Lattice (chỉ các cạnh này, bắc cầu): `SInt→Int→DInt→Real→LReal`; `USInt→UInt→UDInt`; `Byte→Word→DWord`; `Real→LReal`. `Bool`, `Time`: không widening.

| # | Biểu thức | Kiểu kết quả | Convert chèn vào IR | Ghi chú |
|---|---|---|---|---|
| A1 | `Int + DInt` | `DInt` | trái `Int→DInt` | widening trái |
| A2 | `Int + Real` | `Real` | trái `Int→Real` | |
| A3 | `Real + LReal` | `LReal` | trái `Real→LReal` | |
| A4 | `SInt + Int` | `Int` | trái `SInt→Int` | |
| A5 | `SInt + DInt` | `DInt` | trái `SInt→DInt` (bắc cầu) | |
| A6 | `USInt + UInt` | `UInt` | trái `USInt→UInt` | |
| A7 | `Byte AND Word` | `Word` | trái `Byte→Word` (bitwise) | |
| A8 | `Int + Word` | **lỗi SCL-T002** | — | khác họ, không có LUB |
| A9 | `Bool AND Bool` | `Bool` | — | logic |
| A10 | `Bool + Bool` | **lỗi SCL-T003** | — | `+` không áp dụng cho Bool |
| A11 | `Time + Time` | `Time` | — | OQ-124 |
| A12 | `Time + Int` | **lỗi SCL-T003** | — | |
| A13 | `DInt / Int` | `DInt` | phải `Int→DInt`; `7 / 2 = 3`, `-7 / 2 = -3` (cắt về 0) | `/` = `DIV` trên số nguyên |
| A14 | `Real / Int` | `Real` | phải `Int→Real` | chia thực |
| A15 | `Int ** Int` | `Real` | — | `**` luôn Real/LReal → intrinsic `POWER` |
| A16 | `LReal ** Int` | `LReal` | — | |
| A17 | `Int = DInt` | `Bool` | trái `Int→DInt` | so sánh widening được |
| A18 | `Bool = Bool` | `Bool` | — | |
| A19 | `Bool < Bool` | **lỗi SCL-T003** | — | không có thứ tự trên Bool |
| A20 | `Word = Word` | `Bool` | — | `=` được trên bit-string |
| A21 | `Word < Word` | **lỗi SCL-T003** | — | không có thứ tự trên bit-string |
| A22 | `NOT Byte` | `Byte` | — | bitwise → `bnot` |
| A23 | `NOT Int` | **lỗi SCL-T003** | — | |
| A24 | `-Int` | `Int` | — | `neg` |
| A25 | `-Byte` | **lỗi SCL-T003** | — | |
| A26 | gán `DInt := Int` | OK | giá trị `Int→DInt` | widening |
| A27 | gán `Int := DInt` | **lỗi SCL-T010** | — | hint `DINT_TO_INT(...)` |
| A28 | gán `Real := Int` | OK | giá trị `Int→Real` | |
| A29 | gán `Int := Real` | **lỗi SCL-T010** | — | hint `REAL_TO_INT(...)/TRUNC(...)` |
| A30 | gán `Word := Int` | **lỗi SCL-T010** | — | chéo họ số/bit-string → T010, hint `INT_TO_WORD(...)` |
| A31 | gán `Bool := Int` | **lỗi SCL-T002** | — | không liên quan, không phải thu hẹp |
| A32 | gán `Int := Bool` | **lỗi SCL-T002** | — | |

**Bảng tính tay B — lower: IR JSON của một FB và một FC (tính tay, golden `fb-motor.json` / `fc-scale.json`):**

Nguồn FB (file `FB_Motor.scl`, đúng 20 dòng):
```
1  FUNCTION_BLOCK "FB_Motor"
2  VAR_INPUT
3    iStart : Bool;
4    iStop : Bool;
5  END_VAR
6  VAR_OUTPUT
7    qRun : Bool;
8  END_VAR
9  VAR
10   latched : Bool;
11 END_VAR
12 BEGIN
13   IF #iStart THEN
14     #latched := TRUE;
15   END_IF;
16   IF #iStop THEN
17     #latched := FALSE;
18   END_IF;
19   #qRun := #latched;
20 END_FUNCTION_BLOCK
```
Kiểm vị trí (cột 1-based, `endCol` exclusive): `FUNCTION_BLOCK` dài 14 → (1,1)–(1,15); `"FB_Motor"` dài 10 → (1,16)–(1,26); `END_FUNCTION_BLOCK` dài 19 → block `src` (1,1)–(20,20). L13: `IF` (13,3), `#iStart` (13,6)–(13,13), `THEN` (13,14)–(13,18); L15 `END_IF;` → if `src` (13,3)–(15,10). L14: `#latched` (14,5)–(14,13), `TRUE` (14,17)–(14,21), `;` → assign `src` (14,5)–(14,22). L16: `#iStop` (16,6)–(16,12), `THEN` (16,13)–(16,17); if `src` (16,3)–(18,10). L17: `FALSE` (17,17)–(17,22) → assign `src` (17,5)–(17,23). L19: `#qRun` (19,3)–(19,8), `#latched` (19,12)–(19,20) → assign `src` (19,3)–(19,21).

```json
{
  "blocks": [
    {
      "id": "FB_Motor", "kind": "FB", "name": "FB_Motor",
      "interface": {
        "input": [{ "name": "iStart", "type": "Bool" }, { "name": "iStop", "type": "Bool" }],
        "output": [{ "name": "qRun", "type": "Bool" }],
        "inout": [], "static": [{ "name": "latched", "type": "Bool" }], "temp": []
      },
      "body": [
        { "op": "if",
          "cond": { "op": "load", "type": "Bool", "ref": { "k": "local", "name": "iStart" } },
          "then": [{ "op": "assign", "target": { "k": "local", "name": "latched" },
                     "value": { "op": "const", "type": "Bool", "value": true },
                     "src": { "file": "FB_Motor.scl", "line": 14, "col": 5, "endLine": 14, "endCol": 22 } }],
          "elsif": [], "else": [],
          "src": { "file": "FB_Motor.scl", "line": 13, "col": 3, "endLine": 15, "endCol": 10 } },
        { "op": "if",
          "cond": { "op": "load", "type": "Bool", "ref": { "k": "local", "name": "iStop" } },
          "then": [{ "op": "assign", "target": { "k": "local", "name": "latched" },
                     "value": { "op": "const", "type": "Bool", "value": false },
                     "src": { "file": "FB_Motor.scl", "line": 17, "col": 5, "endLine": 17, "endCol": 23 } }],
          "elsif": [], "else": [],
          "src": { "file": "FB_Motor.scl", "line": 16, "col": 3, "endLine": 18, "endCol": 10 } },
        { "op": "assign", "target": { "k": "local", "name": "qRun" },
          "value": { "op": "load", "type": "Bool", "ref": { "k": "local", "name": "latched" } },
          "src": { "file": "FB_Motor.scl", "line": 19, "col": 3, "endLine": 19, "endCol": 21 } }
      ],
      "src": { "file": "FB_Motor.scl", "line": 1, "col": 1, "endLine": 20, "endCol": 20 }
    }
  ],
  "dbs": [], "udts": [], "organization": []
}
```

Nguồn FC (file `FC_Scale.scl`, đúng 10 dòng):
```
1  FUNCTION "FC_Scale"
2  VAR_INPUT
3    raw : Int;
4  END_VAR
5  VAR_OUTPUT
6    scaled : Real;
7  END_VAR
8  BEGIN
9    #scaled := #raw * 2;
10 END_FUNCTION
```
Kiểm vị trí: `FUNCTION` (1,1)–(1,9); `"FC_Scale"` (1,10)–(1,20); `END_FUNCTION` dài 12 → block `src` (1,1)–(10,13). L9: `#scaled` (9,3)–(9,10), `#raw` (9,14)–(9,18), `*` (9,19), `2` (9,21)–(9,22) → assign `src` (9,3)–(9,23). Kiểu: `#raw * 2` → `Int` (`Int ∘ Int`); gán vào `Real` → chèn `convert Int→Real` **ngoài** phép nhân (không phải trong — convert áp cho kết quả, không cho toán hạng).

```json
{
  "blocks": [
    {
      "id": "FC_Scale", "kind": "FC", "name": "FC_Scale",
      "interface": {
        "input": [{ "name": "raw", "type": "Int" }],
        "output": [{ "name": "scaled", "type": "Real" }],
        "inout": [], "static": [], "temp": []
      },
      "body": [
        { "op": "assign", "target": { "k": "local", "name": "scaled" },
          "value": { "op": "convert", "from": "Int", "to": "Real",
                     "a": { "op": "binary", "fn": "mul", "type": "Int",
                            "a": { "op": "load", "type": "Int", "ref": { "k": "local", "name": "raw" } },
                            "b": { "op": "const", "type": "Int", "value": 2 } } },
          "src": { "file": "FC_Scale.scl", "line": 9, "col": 3, "endLine": 9, "endCol": 23 } }
      ],
      "src": { "file": "FC_Scale.scl", "line": 1, "col": 1, "endLine": 10, "endCol": 13 }
    }
  ],
  "dbs": [], "udts": [], "organization": []
}
```

**Bảng tính tay C — lỗi typecheck + vị trí chính xác (tính tay; mỗi case là một file độc lập, wrapper OB/FC/FB như ghi):**

| # | Nguồn lỗi (dòng gây lỗi) | Mã | Vị trí | Thông điệp / kỳ vọng |
|---|---|---|---|---|
| C1 | `#x := #y;` (`#y` chưa khai báo) — OB, L6 `  #x := #y;` | SCL-T001 | (6,9)–(6,11) — ref `#y` | "tên chưa khai báo: #y" |
| C2 | `#a := #b + TRUE;` (`#b` Bool) — OB, L7 | SCL-T003 | (7,9)–(7,18) — toàn bộ `#b + TRUE` | "`+` không áp dụng cho Bool" |
| C3 | `#i := #r;` (`#i` Int, `#r` Real) — OB, L7 | SCL-T010 | (7,9)–(7,11) — giá trị `#r` | hint "dùng REAL_TO_INT(...)/TRUNC(...)" |
| C4 | `IF #n THEN` (`#n` Int) — OB, L6 | SCL-T002 | (6,6)–(6,8) — điều kiện `#n` | "điều kiện IF phải là Bool" |
| C5 | `#i := TRUE;` trong FB (`#i` là VAR_INPUT) — FB, L6 | SCL-T006 | (6,3)–(6,5) — target `#i` | "VAR_INPUT chỉ đọc" |
| C6 | `#fb(TRUE);` (gọi FB positional) — OB, L12 | SCL-T004 | (12,7)–(12,11) — arg positional `TRUE` | "FB phải dùng tham số đặt tên" |
| C7 | `"FB_X"(i := TRUE);` (gọi FB bằng tên kiểu, không instance) — OB, L9 | SCL-T004 | (9,3)–(9,9) — callee `"FB_X"` | "gọi FB cần instance (#fb hoặc \"DB\")" |
| C8 | label CASE `#m` (`#m` là biến, không hằng) — OB, L8 `    #m : #n := 1;` | SCL-T008 | (8,5)–(8,7) — label `#m` | "label CASE phải là hằng" |
| C9 | `EXIT;` ngoài vòng lặp — OB, L3 | SCL-T007 | (3,3)–(3,7) | "EXIT chỉ dùng trong vòng lặp" |
| C10 | `#n.field := 1;` (`#n` Int) — OB, L6 | SCL-T005 | (6,6)–(6,11) — member `field` | "Int không có field 'field'" |
| C11 | `#a[5] := 1;` (`#a: Array[0..3] of Int`) — OB, L6 | SCL-T005 | (6,6)–(6,7) — index `5` | "chỉ số 5 ngoài [0..3]" |
| C12 | khai báo trùng `x` lần 2 trong VAR_TEMP — OB, L4 `  x : Bool;` | SCL-T009 | (4,3)–(4,4) — tên `x` thứ hai | "tên đã khai báo: x" |
| C13 | `"FC_A" := "FC_A"(i := #i);` trong FC_A (có returnType Int) — FC, L6 | SCL-S020 | (6,13)–(6,19) — callee `"FC_A"` | "đệ quy: FC_A gọi chính nó" |
| C14 | `#x := #t;` (`#t` là VAR_TEMP, chưa gán trước đó) — OB, L7 | SCL-W001 (warning) | (7,9)–(7,11) — lần đọc `#t` | "đọc TEMP trước khi ghi"; compile vẫn thành công |
| C15 | `u : Udt_NoSuch;` trong VAR_TEMP — OB, L3 | SCL-T001 | (3,7)–(3,17) — tên kiểu | "kiểu chưa biết: Udt_NoSuch" |
| C16 | `#x := "FC_B"(i := 1);` (`FC_B` không có returnType) — OB, L12 | SCL-T004 | (12,9)–(12,15) — callee `"FC_B"` | "FC_B không trả giá trị" |

Kiểm vị trí C6: L12 `  #fb(TRUE);` — `#fb` (12,3)–(12,6), `TRUE` (12,7)–(12,11). C7: L9 `  "FB_X"(i := TRUE);` — `"FB_X"` (9,3)–(9,9). C13: L6 `  "FC_A" := "FC_A"(i := #i);` — callee thứ hai (6,13)–(6,19). C16: L12 `  #x := "FC_B"(i := 1);` — `"FC_B"` (12,9)–(12,15).

**Bảng tính tay D — const eval + CASE + DB init (tính tay):**

- **D-a (VAR_CONSTANT fold):** `VAR_CONSTANT c : Int := 2 + 3;` → `evalConst` = 5 (phép tính trên hằng, không cần literal đơn). `#x := #c * 2;` (`#x` Int) → lower: ref `#c` fold thành `const 5`; phép `*` **không** fold → IR: `binary mul(Int, const 5, const 2)`. Kiểm: `2 + 3 = 5` (không phải 6); fold chỉ áp cho ref hằng, không áp cho phép tính.
- **D-b (CASE label):** selector `#n` Int; arm `1..3, 5 : …` → labels `[1,3]` + `5`; arm thứ hai `2 : …` → trùng với khoảng `1..3` → **SCL-T005** tại label `2`. Label `1 + 1` (const expr = 2) → hợp lệ, giá trị 2 (evalConst tính được); label `#m` (biến) → SCL-T008 (bảng C8).
- **D-c (DB init + layout, golden `db-motor.json`):** nguồn:
```
1  DATA_BLOCK "DB_Motor"
2  STRUCT
3    speed : Int;
4    run : Bool;
5  END_STRUCT;
6  BEGIN
7    "DB_Motor".speed := 1500;
8  END_DATA_BLOCK
```
Layout (§3.4): `speed` Int → byteOffset 0, size 2; `run` Bool → byteOffset 2, bitOffset 0, size 1 (bit); tổng dùng 3 byte → làm tròn chẵn → **size 4**. `init`: `speed = 1500` (hằng Int trong khoảng); `run` không init → mặc định false/0. IR (cùng file còn có UDT `UDT_Motor` với đúng 2 field trên — xem bảng E3):
```json
{ "blocks": [], "organization": [],
  "dbs": [{ "id": "DB_Motor", "name": "DB_Motor",
    "fields": [
      { "name": "speed", "type": "Int", "byteOffset": 0, "size": 2, "init": 1500 },
      { "name": "run", "type": "Bool", "byteOffset": 2, "bitOffset": 0, "size": 1 } ],
    "size": 4 }],
  "udts": [{ "id": "UDT_Motor", "name": "UDT_Motor",
    "fields": [
      { "name": "speed", "type": "Int", "byteOffset": 0, "size": 2 },
      { "name": "run", "type": "Bool", "byteOffset": 2, "bitOffset": 0, "size": 1 } ],
    "size": 4 }] }
```
Kiểm: `1500` vừa Int 16-bit (−32768..32767); init `speed := 40000` → lỗi (vượt khoảng Int — mã nào? `validateTagValue` là runtime; ở typecheck, literal Int ngoài khoảng kiểu đích → **SCL-T002** với thông điệp nêu khoảng — ghi ở test D-c, không cần OQ riêng vì đã có T002); init vào field không tồn tại → T005; init không hằng → T008; init trùng field → T009.

**Bảng tính tay E — golden IR dump (CLI `vcs ir dump`):**

| # | File nguồn | Golden | Nội dung kỳ vọng (tóm tắt — JSON đầy đủ ở bảng B/D-c) |
|---|---|---|---|
| E1 | `FB_Motor.scl` (bảng B, 20 dòng) | `packages/vendor-siemens/src/scl/golden/fb-motor.json` | đúng JSON bảng B (1 block FB, 3 stmt, `src` đầy đủ, `dbs`/`udts`/`organization` rỗng) |
| E2 | `FC_Scale.scl` (bảng B, 10 dòng) | `packages/vendor-siemens/src/scl/golden/fc-scale.json` | đúng JSON bảng B (1 block FC, `convert Int→Real` ngoài phép `mul`) |
| E3 | file chứa `TYPE "UDT_Motor" … END_TYPE` + DB bảng D-c | `packages/vendor-siemens/src/scl/golden/db-motor.json` | đúng JSON bảng D-c (`blocks` rỗng, 1 DB + 1 UDT, layout size 4, `init` 1500) |
| E4 | `FB_Motor.scl` qua CLI | — (không golden riêng) | `vcs ir dump` exit 0, stdout JSON parse được và bằng đúng `fb-motor.json` |

**Test (mục tiêu: ≥ 70 test mới; tổng ≥ 816 = 746 + 70):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| typecheck — lattice + kết quả (~18) | `packages/vendor-siemens/src/scl/typecheck.test.ts` | Bảng A: A1–A7/A9/A11/A13–A18/A20/A22/A24/A26/A28 (mỗi case 1 test: kiểu kết quả + convert chèn đúng vị trí — assert qua `types` map hoặc qua lower); A8/A10/A12/A19/A21/A23/A25/A27/A29–A32 (mỗi case 1 test: đúng mã + vị trí) |
| typecheck — lỗi kiểm tra (~16) | `packages/vendor-siemens/src/scl/typecheck.test.ts` | Bảng C: C1–C16 (mỗi case 1 test: mã + line/col/endCol chính xác + severity; C14 là warning, compile vẫn thành công) |
| typecheck — const + FOR/CASE + TEMP (~8) | `packages/vendor-siemens/src/scl/typecheck.test.ts` | Bảng D-a (fold `VAR_CONSTANT`, không fold phép tính); D-b (label trùng trong khoảng → T005; label `1+1` hợp lệ); FOR: biến vòng lặp không phải integer → T003, `by` âm hợp lệ, `from` widening về kiểu biến; TEMP: đọc sau gán thì hết warning, đọc trong nhánh IF chỉ gán một bên vẫn warning |
| typecheck — đệ quy + system FB (~4) | `packages/vendor-siemens/src/scl/typecheck.test.ts` | C13 (trực tiếp); đệ quy gián tiếp A→B→A → SCL-S020; gọi `TON` trong VAR → SCL-U001; gọi `#sT(IN := …)` khi `sT : TON` → SCL-U001 |
| lower (~20) | `packages/vendor-siemens/src/scl/lower.test.ts` | Bảng B: FB_Motor deep-equal IR (trừ `src` assert riêng); FC_Scale deep-equal (convert ngoài `mul`); call FB (`#fb(IN := #x, Q => #y)` → `callFb` với `inArgs`/`outArgs` đúng); call FC trong biểu thức → `callFcExpr`, dạng statement → `callFc` (`ret` khi có `Q =>`); `**` → intrinsic `POWER`; `REAL_TO_INT` → `convert` mode `round`, `TRUNC` → `trunc`, `CEIL` → intrinsic; FC return (`"FC_X" := …` → assign tới local tổng hợp + `interface.temp` có `<tên FC>`); `IF`/`ELSIF`/`ELSE` → `elsif` list; `CASE` (label đơn + khoảng); `FOR`/`WHILE`/`REPEAT`/`EXIT`/`CONTINUE`/`RETURN` đúng `op`; abs `%I0.0` → `abs` type `Bool`, `%MD0` → `abs` type `DInt` (OQ-110), `DB1.DBW4` → `absDb` type `Int`; index `#a[#i]` → `index`; `src` trên statement/block đúng bảng B |
| compile + golden (~8) | `packages/vendor-siemens/src/scl/compile.test.ts` | E1–E3: `irToJson(compileSclProgram(...))` bằng đúng file golden (so sánh string); `compileScl` trả blocks theo §10 (UDT/DB không nằm trong `blocks`); có lỗi parse → blocks rỗng, không lower; có lỗi typecheck → blocks rỗng + diagnostics gộp (parse + typecheck, sort theo vị trí); warning W001 không chặn (blocks vẫn có); `compileScl` lần 2 cùng `ctx` thấy được UDT/DB của lần 1 |
| CLI (~5) | `apps/cli/src/commands/ir.test.ts` | `dump` file FB_Motor → exit 0, stdout = `fb-motor.json`; file có lỗi typecheck → exit 2 + in `SCL-T010`; file không tồn tại → exit 3; `--out` ghi file thay vì stdout; `irToJson` tất định: dump 2 lần ra string giống hệt nhau theo từng byte |
| diagnostics (~2) | `packages/schemas/src/diagnostics-catalog.test.ts` (nếu có) + `tests/gen-diagnostics.test.ts` | 13 mã mới đăng ký trong catalog; `scanCodes` tìm được `SCL-T002`/`SCL-S020` (regex mở rộng); `docs:diagnostics --check` khớp sau khi sinh lại (29 → 42 mã) |

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo đồ thị phụ thuộc (ir.ts ở runtime-iec, typecheck/lower/compile ở vendor-siemens); side-table `Map` keyed by node thay vì mutate AST; `irToJson` sort key đệ quy + indent 2; thứ tự triển khai (ir.ts → catalog mã → typecheck → lower → compile → CLI → golden); test dùng `it.each` với bảng case dùng chung cho bảng A/C. **Tier B (mặc định + ghi OQ):** OQ-106 (IR mảng thay Map + struct inline + elsif list); OQ-107 (bộ 13 mã + regex + quy tắc T002/T003/T010 + phép số học trên bit-string → T003); OQ-108 (vị trí file theo dep graph); OQ-109 (`compileScl` đúng §10 + `compileSclProgram` cho dump); OQ-110 (abs mặc định theo width); OQ-111 (system FB → SCL-U001 tới P1.5); OQ-112 (FC return = gán tên FC → local tổng hợp trong `temp`); OQ-113 (OB → organization: `Main`→1, `OB<n>`→n, khác → không binding); OQ-114 (`**` → intrinsic POWER; `/`=`DIV` trên số nguyên); OQ-115 (X_TO_Y → convert/intrinsic + tập `BOOL_TO_*` hẹp); OQ-116 (gán `VAR_CONSTANT` → T006); OQ-117 (FOR: biến integer, `by` mặc định 1 được âm, không kiểm sửa biến vòng lặp); OQ-118 (CASE: selector integer, label trùng → T005); OQ-119 (tên kiểu không biết → T001; UDT đệ quy → T011; tra cứu block/UDT không phân biệt hoa/thường cho ident); OQ-120 (TEMP read-before-write → W001, definite-assignment đơn giản); OQ-121 (X-002 không chặn P1.3); OQ-122 (đệ quy → SCL-S020 trong phạm vi unit + ctx); OQ-123 (FB/FC call: instance LValue, IN_OUT bằng tham chiếu, FB positional → T004, FC positional theo thứ tự khai báo); OQ-124 (Time: chỉ `+`/`-` giữa Time, không widening); OQ-125 (DB instance layout §3.5 + init DB: base phải là chính DB, field không tồn tại → T005); OQ-126 (`vcs ir dump`: JSON ổn định, exit 0/2/3, golden ở `vendor-siemens/src/scl/golden/`). **Tier C (không chặn P1.3):** không có mục mới — OQ-105 (X-002/S1) vẫn mở từ P1.2, không chặn (OQ-121 ghi rõ lý do); nếu khi triển khai phát hiện §4.4/§6 thiếu quy tắc mà chỉ mã thật/PLCSIM mới quyết được → ghi OQ/SCR, không tự nới lỏng strict.

**Rủi ro + cách kiểm:** (1) X-002/S1 chưa có: mã thật có thể dùng chuyển đổi ngầm định mà P1.3 từ chối (vd `Int := Real` trong code TIA cũ) — giảm thiểu: strict là mặc định của spec (§4.4), lỗi T010 nêu rõ hàm chuyển đổi (không chạy sai im lặng); khi S1 chạy xong, nếu TIA cho phép rộng hơn thì sinh SCR nới lỏng (không tự sửa typecheck). (2) Diễn giải abs mặc định (OQ-110) lệch code thật (vd `%MD0` chứa Real mà không qua convert) — giảm thiểu: test ghim mặc định; xác minh bằng đoạn SCL thật (S1) hoặc PLCSIM, sửa qua SCR nếu khác. (3) FC return bằng gán tên FC (OQ-112) lệch TIA (TIA còn cho `RETURN` với giá trị?) — giảm thiểu: test ghim mặc định; kiểm bằng mã thật khi có. (4) `**` kết hợp phải đã ghim ở P1.2 (OQ-092) — P1.3 chỉ lower theo AST, không kiểm lại. (5) `DIAGNOSTIC_CODE_RE` quên mở rộng → mã T/S bị scan bỏ qua lặng lẽ — giảm thiểu: test `scanCodes` tìm được `SCL-T002`/`SCL-S020` (bài học P1.2 #3). (6) `vcs ir dump` kéo `@vcs/vendor-siemens` vào CLI làm phình dist/break tsup — giảm thiểu: pattern P0.5 đã chứng minh với `@vcs/server`; nếu tsup không bundle được thì dừng, báo nguyên nhân (không tự đổi cấu hình build — quyết định kiến trúc, tầng C). (7) Golden JSON dài (bảng B) — rủi ro sai tay ở `src`/thứ tự key: giảm thiểu: `irToJson` sort key nên thứ tự không phụ thuộc code; test so sánh string bắt sai lệch ngay; bảng B tính tay độc lập với implementation.

**Ngoài phạm vi:** interpreter/scheduler/`SoftPlc`/force/snapshot/`step()` (P1.4); std blocks `TON`/`CTU`/`R_TRIG` (P1.5 — P1.3 chỉ báo SCL-U001); LAD (P1.6); golden runner YAML + demo `motor-interlock` + UI + bench M1 §12.4 (P1.7); `compileProject` đọc nhiều file `plc/*.scl` (P1.7); sửa EBNF §4.2 / M1 §4.4/§6; đổi `.dependency-cruiser.cjs` / `eslint.config.js` / root `tsconfig.json` / `vitest.config.ts` (ngưỡng 85 đã có); ADR mới; mã diagnostic ngoài 13 mã; `docs/facts/` mới; P0.9 PWA; script spike S1 (chạy khi có mã thật).

**Gate P1.3 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s — P1.3 không chạm đường nóng bench; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.3: **≥ 816** (≥ 70 mới; riêng typecheck ≥ 20 theo gate PROMPTS — plan đặt ≥ 46 test typecheck). `pnpm-lock.yaml` chỉ thêm link workspace `@vcs/vendor-siemens` cho CLI (không đổi version khác — diff khác là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile` (dùng `git archive` để copy, không `cp -r` cả cây kèm `node_modules` — bài học ENOSPC ở P0.8). **Cần kiểm lại khi triển khai:** root `package.json` không bị ghi đè (bài học P1.2: từng bị ghi đè bằng nội dung vendor-siemens — kiểm `name: "vcs"` + diff vs HEAD trống trước khi commit).

## Kết quả triển khai P1.3 (2026-11-25, xong local — CHƯA mở PR)

**Kết quả:** 105 test mới đợt 1 (typecheck 64, lower 24, compile 9, CLI 6,
diagnostics 2) + 347 test `algebra.test.ts` (hàm thuần + intrinsic) +
83 test `typecheck-coverage.test.ts` (DB/UDT/cross-file/call-args/statement)
+ 29 test `lower-coverage.test.ts` (FC positional/ident, FB IN_OUT + DB
instance, OB số, intrinsic convert, throw nội bộ) = **564 test mới, tổng
1310** (746 trước P1.3). 13 mã mới SCL-T001…T011 + SCL-S020 + SCL-W001 (diagnostics
29 → 42). Không dependency mới; chỉ thêm link workspace
`@vcs/vendor-siemens` cho CLI (lockfile +3 dòng). OQ-106…126 đã đóng (đã áp
dụng ở P1.3); thêm OQ-127 (FC OUT, tier B) và OQ-128 (FC IN_OUT, tier B),
đã áp dụng + đóng. `docs/semantics.md` §14 đã viết (mỗi điểm gắn
VERIFIED/UNVERIFIED).

### Lệch so với plan

1. **6 giá trị `src.endCol` trong bảng B tính tay bị sai** — bằng chứng là
   test P1.2 (`parser.test.ts:170-181`): (a) `END_FUNCTION_BLOCK` dài **18**
   ký tự, không phải 19 → block endCol 19, không phải 20; (b) loc của
   statement/block trong parser **không gồm dấu `;` cuối** (endCol = ngay
   sau token có nghĩa cuối), nên mọi endCol của stmt trong bảng B đều thừa
   1 (L14 assign 21 không phải 22; L15 if 9 không phải 10; L17 assign 22
   không phải 23; L19 assign 20 không phải 21; L16 if 9 không phải 10;
   FC_Scale assign L9 endCol 22 không phải 23; block FC endCol 13 đúng).
   Golden giữ theo parser (nguồn sự thật), không sửa lower để "khớp" bảng
   B. Test `lower.test.ts` assert đúng giá trị đã sửa, ghi chú rõ trong test.
2. **`CompileContext` (compile.ts) = `CrossFileTables` (typecheck.ts) về
   mặt cấu trúc, định nghĩa riêng** để tránh import vòng type-only
   typecheck ↔ compile.
3. **`ROUND`/`TRUNC`: `IntrinsicInfo` có kind `roundConvert`
   (`{kind:'roundConvert', mode:'round'|'trunc'}`)** thay vì hardcode
   `from: Real, to: Int` — `from` thực là kiểu đối số (Real/LReal), `to`
   là DInt.
4. **Địa chỉ tuyệt đối bit (`%I0.0`, `DB1.DBX0.0`): IR
   `IrLValue.abs/absDb.width` là `8|16|32|64` (không có 1)** nên width 1
   map sang **8** (một byte) kèm `bit`.
5. **Giá trị init DB do typecheck tính vào `IrField.init` trong
   `checkDbInit`; lower chỉ copy `checked.dbs`** (plan ghi lower làm —
   cùng kết quả quan sát được, tránh nhân đôi logic phân giải path ở lower).
6. **Tham số OUT của FC (không phải `Q`) → SCL-T004 (OQ-127, tier B)** —
   `IrStmt.callFc` không có slot `outArgs`, hạ im lặng sẽ mất ghi.
7. **Tham số IN_OUT của FC → SCL-T004 (OQ-128, tier B)** — IR `callFc`/
   `callFcExpr` không có slot inout; hạ thành load sẽ mất ghi lại. Áp dụng
   cả dạng biểu thức lẫn statement, cả positional lẫn named.
8. **Intrinsic thắng khi trùng tên FC do user; callee không biết → T001;
   FB làm callee trong biểu thức → T004; OB làm callee → T004; system FB
   làm callee → SCL-U001.** Intrinsic chỉ nhận tham số vị trí; named arg →
   T004.
9. **`SQRT` trên int → Real (LReal nếu arg LReal); `CEIL`/`FLOOR` → DInt;
   `NORM_X`/`SCALE_X` chấp nhận số, widen về Real (LReal nếu có arg
   LReal); `MIN`/`MAX`/`LIMIT` widen các arg về kiểu chung;
   `SHL`/`SHR`/`ROL`/`ROR` cần giá trị int/bit-string + count int.**
10. **`getBlockSymbols` lượt 2 viết lại:** fixpoint im lặng cho
    `VAR_CONSTANT` (hằng tham chiếu hằng khai báo sau), rồi lượt có chẩn
    đoán (checkExpr trước, evalConst với guard tránh báo T008 trùng khi tên
    chưa khai báo, kiểm kiểu gán + khoảng); `suppressW001` khi kiểm init;
    lưu/khôi phục `currentBlock`/`currentSymbols` để gọi đệ quy không lệch
    ngữ cảnh.
11. **Inline-struct field init dùng cơ chế pending
    (`pendingStructInits`, flush sau khi tính xong const của block);
    UDT/DB field init tính ngay với `EMPTY_SYMBOLS`.**
12. **`TypecheckResult.blocks` có thể chứa entry tổng hợp cho block ctx**
    (để `lowerFile` tra cứu interface callee chéo file không cần tham số
    ctx); `lookupInterface` cache kiểu trả của FC từ ctx vào `fcReturnTypes`
    để lower dùng qua `TypecheckResult.returnTypes` (đã thêm field này vào
    `TypecheckResult`).
13. **Member của struct local (`#udt.field`) → `static` path `[udt,
    field, ...]`** — plan chỉ nêu member của instance FB; struct local dùng
    cùng cơ chế vì `local` không có path.
14. **Thêm variant `member` vào `IrLValue`** (`{k:'member', base, field}`)
    cho member sau index (`#a[0].field`) — plan không quy định;
    `static.path` chỉ chứa string nên không biểu diễn được index xen giữa.
    Member trực tiếp trên root vẫn dùng `static.path` theo plan.
15. **`lower` không kiểm tra lại kiểu: thiếu kiểu trong `types` map = lỗi
    nội bộ → throw ồn ào. `convertIfNeeded` chỉ cho widening (khác kiểu mà
    không widening → throw).**
16. **FC gọi dạng statement không có `Q =>` thì giá trị trả bị bỏ (ret
    undefined); FC trong biểu thức không nhận `Q =>` (T004).**
17. **`irToJson` trả JSON + newline cuối; golden file kết thúc bằng
    newline; CLI ghi đúng chuỗi đó.**
18. **Trong `lowerCallStmt`, tên FB chuẩn lấy từ `blockId` của symbols
    (không phải tên khai báo as-written).**
19. **Đệ quy chéo file (OQ-122): `recordEdge` chỉ ghi cạnh tới block trong
    file hiện tại — chu trình A→B→A với A, B ở hai file lọt im lặng.**
    Plan nói call graph gồm "call trong unit biên dịch + `ctx.blocks`" nên
    đây là thiếu sót so với plan, không phải mặc định: sửa `recordEdge`
    (ghi cả cạnh tới block trong ctx) + `checkRecursion` seed thêm cạnh
    trích từ IR của `ctx.blocks` (walker `ctxCallEdges`, bỏ qua block cũng
    có trong file hiện tại để re-compile bỏ call không báo đệ quy giả;
    diagnostic S020 mang đúng file của call site gây chu trình). Test
    `typecheck-coverage.test.ts` (đệ quy qua ctx + re-compile bỏ call).
20. **`MIN`/`MAX`/`LIMIT` với arg bit-string (vd `MIN(#i, #w)`) → SCL-T003,
    không phải T002.** `commonNumeric` kiểm tra `isNumeric` trước và báo
    T003 khi gặp Word/Byte/DWord, chưa tới bước LUB (nơi mới sinh T002).
    Bit-string không phải họ số nên T003 nhất quán với OQ-107/T003 (phép
    số học trên bit-string → T003); đường T002 vẫn tồn tại cho hai họ số
    không có LUB (vd `MIN(#i, #u)` Int+UInt → T002). Test trong
    `algebra.test.ts` ghim cả hai hành vi.
21. **Gán trực tiếp vào member INPUT của instance FB (`#fb.IN := …`) →
    cho phép (OQ-129, tier B).** Plan không quy định; `resolveLValue` trả
    symbol của instance (section `var`), không phải của member, nên T006
    không bật. Mặc định: member là field của DB instance, ghi trực tiếp
    tương đương truyền ở lần gọi sau; chỉ cấm gán vào VAR_INPUT của chính
    block đang kiểm (T006). Chờ S1/PLCSIM xác nhận.
22. **Chỉ số mảng không phải số nguyên → SCL-T005 (không phải T003).**
    Message: "chỉ số mảng phải là số nguyên". Test đã sửa kỳ vọng theo
    implementation (implementation đúng với quy tắc T005 "truy cập
    member/index sai" ở plan §18).

### Sửa bug phát hiện khi viết test (nguyên nhân gốc, không sửa kỳ vọng)

- **A8 (`Int + Word`): implementation trả T003, plan bảng A yêu cầu T002.**
  Nguyên nhân: `binaryResult` chưa phân biệt "một vế số + một vế
  bit-string" (khác họ, không có LUB → T002) với "cả hai vế bit-string /
  Bool tham gia" (toán tử không áp dụng → T003). Sửa: thêm
  `numericBitMismatch` → T002 cho các nhánh số học/`**`/`MOD` (test A8
  pass; message T002 đã có sẵn ở `checkExpr`).
- **`X_TO_Y` bị T001 ("tên chưa khai báo"):** `classifyIntrinsic` so sánh
  tên đã upper-case (`'REAL'`) với `CONVERTIBLE_TYPES` chứa tên
  mixed-case (`'Real'`). Sửa: set dùng chữ HOA (chỉ chỗ này dùng set).
  (`BOOL_TO_*` không dính vì `BOOL_TO_TARGETS` đã là chữ HOA.)
- **Lower crash "thiếu kiểu cho node" ở intrinsic call:** `checkCallExpr`
  ghi `types` map cho nhánh FC nhưng **không** ghi cho nhánh intrinsic
  (`checkIntrinsicCall` trả kiểu mà không `set`). Sửa: ghi `types` ở
  nhánh intrinsic trong `checkCallExpr` (như nhánh FC).
- **FC return dạng `"FC_A" := …` hạ thành `dbField` thay vì local tổng
  hợp:** `lowerLValue` chỉ xử lý tên FC ở nhánh base `local` (`#FC_A`),
  còn dạng quoted (`"FC_A"`) rơi vào nhánh `global` → `dbField`. Sửa:
  nhánh `global` kiểm tra tên FC của chính block (không phân biệt
  hoa/thường) → `{k:'local', name: block.name}` (đúng plan §18: cả hai
  dạng đều → local tổng hợp).
- **Arg bị từ chối (FB positional, FC IN_OUT) sinh thêm lỗi "thiếu tham
  số bắt buộc" giả:** `checkCallArgs` `continue` mà không đánh dấu
  `provided`, nên kiểm missing-param sau vòng lặp báo thêm một T004 tại
  vị trí callee (sớm hơn vị trí arg thật). Sửa: đánh dấu `provided` khi
  từ chối arg đã cung cấp giá trị (sai hình thức, không phải thiếu).
- **Lower không phân giải được callee FC/FB ở file khác (throw "không tìm
  được FC 'FC_A'"):** `lookupInterface` nhánh ctx chỉ cache kiểu trả vào
  `fcReturnTypes` mà không ghi entry tổng hợp vào `this.blocks`, nên
  `lower.fcTarget` (chỉ có `TypecheckResult`, không có ctx) không tìm
  được callee. Sửa: nhánh ctx của `lookupInterface` gọi thêm
  `lookupBlockSymbols` (qua `blockSymbolsFromIr`) để ghi entry tổng hợp
  — đúng thiết kế đã ghi ở mục 12. Phát hiện nhờ test đệ quy qua ctx
  (compile FC_B gọi FC_A từ ctx); test mới `typecheck-coverage.test.ts`
  (gọi FB/FC từ ctx qua `compileScl`) ghim hành vi này.
- **Test fixture:** helper `obWith` ban đầu thiếu `END_VAR` (mọi số dòng
  bảng C tính tay lệch 1 — đã đếm lại); bảng A đổi fixture sang FB với
  `VAR_INPUT` (toán hạng) + `VAR_TEMP` (kết quả) vì `VAR_TEMP` đọc trước
  khi gán dính W001 hợp lệ; `TRUNC` trả DInt nên đích test phải là DInt
  (không phải Int); lower sort blocks theo tên nên test tìm block theo
  tên, không theo index.

### Chưa làm / rủi ro còn lại

- **Sự cố VM restart giữa phiên (2026-11-25 ~23:32 +07):** VM restart xóa
  toàn bộ tmpfs `/tmp`, mất bản sao làm việc `/tmp/vcs-p13` (toàn bộ code
  + test P1.3 chưa copy về `~/workspace/vcs`). Khôi phục từ session log
  (`/home/hatch/agents/agent-0039e177…/sessions/*.jsonl` + log subagent
  algebra): replay 150 op `muse.write`/`muse.edit` theo đúng thứ tự seq
  (146/150 áp dụng; 4 edit fail là retry thừa trong phiên gốc, trạng thái
  cuối đã đúng), sinh lại golden (`tsx gen-golden.mts`), diagnostics
  (`pnpm docs:diagnostics`), lockfile (`pnpm install`, +3 dòng), OQ
  (sed). Kiểm chứng: tsc 0, eslint 0, full test 1281/1281 ngay sau khôi
  phục (trước khi viết thêm test coverage). Bài học: **không để bản duy
  nhất của code chưa commit trong `/tmp`** — sau khôi phục đã rsync toàn
  bộ cây làm việc về `~/workspace/vcs` ngay và sau mỗi bước lớn; `/tmp`
  chỉ còn là nơi chạy install/test.
- `X_TO_Y` với `SInt`/`USInt`/`UInt`/`UDInt`/`Time` hiện không nhận (tập
  `CONVERTIBLE_TYPES` chỉ 8 kiểu) — chờ mã thật S1 xác nhận có cần mở
  rộng không (ghi ở `semantics.md` §14 UNVERIFIED).
- Tier-B OQ-106…129 đã đóng dạng "đã áp dụng" (OQ-129 mới: gán `#fb.IN`,
  xem mục 21); chủ sản phẩm có quyền veto qua cơ chế R (OWNER-INBOX §6)
  — plan P1.3 không tạo R-entry riêng cho các OQ này (cùng thực tế với
  P1.2).
- Coverage: `vendor-siemens/src` 90,7% lines (cần ≥85%), `runtime-iec/src`
  97,1%. Các nhánh `throw` nội bộ trong lower còn lại (abs có path, gọi
  abs/FB trong biểu thức, arg convert sai số lượng, FB positional, CASE
  label không hằng, FOR var có path) **không tới được qua chương trình
  hợp lệ** (typecheck đã chặn) nên không có test trực tiếp — chỉ 4 throw
  tới được qua `TypecheckResult` crafted có test.
- Flaky đã thấy 1 lần: `tests/gen-diagnostics.test.ts` fail ENOENT
  (`apps/web/src/__probe-dep-bad.ts`) khi chạy full suite song song — file
  probe do một test khác tạo/xóa trong lúc scan; chạy lại và chạy lẻ đều
  pass (7/7). Không sửa (không phải lỗi P1.3); theo dõi ở gate cuối.
- Tiếp theo: P1.4 plan-first (interpreter/SoftPlc).

## 19. Kế hoạch P1.4 — Interpreter + scheduler + SoftPlc (plan-first, 2026-11-25)

**Điểm xuất phát:** P1.3 **đã merge PR #22** (merge commit `681e39d`, develop head `681e39d` — xác minh qua MCP read, `merged_at` 2026-11-25T00:24:17Z tức 2026-11-25 07:24 +07; CI 8 successful + 2 skipped). Tổng test hiện tại **1310**. Diagnostic: **42 mã**. PROMPTS P1.4 nguyên văn: "Làm P1.4 theo AGENTS.md §9 (plan-first). Đọc: … → AMENDMENTS (A1, A2, A12, D2, D3, E5) → M1 §7–8, 10, 12. Nhiệm vụ: interpreter (IR → closures), quy tắc số học bảng M1 §7.2 (mỗi quy tắc có dòng semantics.md + test), scheduler (OB1/OB100/cyclic OB), SoftPlc implements ControllerAdapter (step ĐỒNG BỘ, snapshot/restore) + ControllerIntrospection (read/write/force/unforce/listForces/start/stop), force, TagAddressMap. TRƯỚC KHI CODE: tự tính tay ≥ 6 scan (process image latch input đầu scan/ghi output cuối scan; OB100 một lần; cyclic OB). Gate: golden xanh; snapshot→restore→chạy lại cho trace giống hệt; lint chặn Date.now trong runtime-iec."

**Hiểu biết (tóm tắt):** (1) P1.4 là tầng thực thi đầu tiên: IR của P1.3 chỉ là cây có kiểu — mọi quyết định ngữ nghĩa runtime (§7.2 số học, §8 scan, §10 API) đều thành hành vi quan sát được ở đây. Sai ở đây là sai im lặng (chạy "gần đúng"), nên bảng tính tay (scan timing, process image, OB, số học, force/snapshot) phải tự tính trước, không sao chép từ implementation. (2) Đồ thị phụ thuộc quyết định vị trí: `runtime-iec` chỉ được import schemas/kernel/runtime-iec (dep-cruiser `runtime-iec-deps`) — SoftPlc + interpreter + TagAddressMap đều nằm ở `runtime-iec`, **không** import `vendor-siemens` (nên `parseAddress` của P1.1 không dùng được ở đây — xem OQ-137); `vendor-siemens` không được import kernel nên extension không nằm ở đó. (3) Hạ tầng đã sẵn, không cần sửa: `ControllerAdapter` + `ControllerIntrospection` đã khai báo ở `packages/kernel/src/component.ts` (D3, B8); `step(): void | Promise<void>` (A1 — SoftPlc đồng bộ, trả `void`); `snapshot()`/`restore()` bắt buộc (A2); `IoBus` + `IoPort` fast path (`readInputsInto`/`writeOutputsFrom`, không cấp phát) đã có; `createSimulation` + extension (`registerController('builtin:<vendor>')`, factory nhận `def` + `ctx`, `init` nhận `ControllerConfig` với `scanPeriodMs` đã tính theo D2 + `tags` của controller) đã có; `MemoryArea`/`DbStore` (big-endian, `snapshot()`/`restore()` theo byte) đã có; `layoutStruct` đã có; lint cấm `Date.now`/`performance.now`/`Math.random`/`new Date()` đã bao `packages/runtime-iec/src/**/*.ts` trong `CORE_FILES` (eslint.config.js) — **không cần sửa eslint**, gate chỉ cần probe chứng minh rule chặn (xem Gate). (4) Khoảng trống spec phải lấp bằng mặc định tier B + OQ: mô hình thời gian scan (nội suy đều hay "tại simTimeMs hiện tại"); số DB gán thế nào (`IrDb` không có số, chỉ có tên); period/phase của cyclic OB lấy từ đâu (`compileScl` không sinh `cycleMs`); `TagAddressMap` lấy từ đâu (constructor hay `init`); `write()`/`force()` vào từng loại ref ra sao; `callSys` khi chưa có std block (P1.5); intrinsics §7.3 (PROMPTS chỉ nêu §7.2 nhưng interpreter phải xử lý mọi `IrExpr` — xem OQ-144); golden runner YAML là P1.7 nên golden P1.4 là bảng TS (xem OQ-151). (5) X-002/S1 vẫn mở — P1.4 **không chờ** (xem OQ-152): interpreter thực thi đúng spec §7/§8, không theo mã thật; mã thật chỉ ảnh hưởng các mục VERIFY (§14) và P1.5 (system FB). (6) Chương trình P1.4 chạy được vẫn bị giới hạn bởi P1.3: system FB (`TON`…) → SCL-U001 ở compile nên IR hợp lệ không chứa `callSys` tới std block; `callSys` ở P1.4 chỉ là điểm cắm registry để P1.5 điền vào (OQ-143).

**Phạm vi (PROMPTS P1.4; M1 §7, §8, §10, §12.1–§12.2; AMENDMENTS A1, A2, A12, D2, D3, E5; M1 §17):**

| File | Nội dung |
|---|---|
| `packages/runtime-iec/src/faults.ts` | `RuntimeFault`, `RuntimeFaultCode` (8 mã, mục 2 thiết kế), `FaultCollector` (gom theo code+block+src, đếm) |
| `packages/runtime-iec/src/arithmetic.ts` | Hàm thuần §7.2: wrap Int/DInt/unsigned, `roundHalfEven` (banker's), `convertChecked` (mode round/trunc + CONV_RANGE), `intBinary` (cộng/trừ/nhân/chia/mod + OV/DIV_ZERO), `shiftOp` (SHL/SHR/ROL/ROR) |
| `packages/runtime-iec/src/intrinsics.ts` | `IntrinsicRegistry` + `createIntrinsicRegistry()` (§7.3: POWER, ABS, SQRT, MIN, MAX, LIMIT, SHL, SHR, ROL, ROR, CEIL, FLOOR, NORM_X, SCALE_X) |
| `packages/runtime-iec/src/tagmap.ts` | `TagAddressMap`, `TagAddr`, `buildTagAddressMap(tags)`, `parsePlcRef(ref, tagMap)`, `canonicalRef` (key force + hiển thị) |
| `packages/runtime-iec/src/interpreter.ts` | `Frame`, `Ref`, `DbView`, `Interpreter` (compile IR → closures một lần: `compileProgram`/`compileBlock`/`compileExpr`/`compileStmt`), `callBlock`, `maxCallDepth`/`maxLoopIterations` |
| `packages/runtime-iec/src/softplc.ts` | `SoftPlc` (ControllerAdapter + ControllerIntrospection), `SoftPlcConfig`, `SoftPlcSnapshot`, `ScanInfo`, scheduler §8.2/§8.3, force, snapshot/restore, `onScan` |
| `packages/runtime-iec/src/extension.ts` | `softPlcExtension(program, opts?)` — đăng ký factory `builtin:siemens` |
| `packages/runtime-iec/src/index.ts` | Export các kiểu/lớp/hàm mới trên |
| `packages/runtime-iec/src/arithmetic.test.ts` | Test hàm thuần §7.2 (bảng E ở mức hàm) |
| `packages/runtime-iec/src/intrinsics.test.ts` | Test §7.3 (mỗi hàm + biên) |
| `packages/runtime-iec/src/tagmap.test.ts` | Test map/parser/canonical + cross-test với `parseAddress` (P1.1) |
| `packages/runtime-iec/src/interpreter.test.ts` | Test closures/frame: eval expr, flow, TEMP reset, IN_OUT ref, call depth, loop limit |
| `packages/runtime-iec/src/softplc.test.ts` | Test API SoftPlc: load/start/stop/reset/init/read/write/force/diagnostics/onScan |
| `packages/runtime-iec/src/softplc-scan.test.ts` | Golden scan (bảng A–D, G): timing, process image, OB100/cyclic, block calls, flow |
| `packages/runtime-iec/src/softplc-snapshot.test.ts` | Golden force + snapshot/restore (bảng F) + tích hợp `makeSim` + `softPlcExtension` |
| `docs/semantics.md` | Thêm §15: interpreter/scheduler/SoftPlc, mỗi điểm gắn `VERIFIED`/`UNVERIFIED` |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§19) + OQ-130…160 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, chỗ KHÔNG làm):**

1. **`faults.ts` — lỗi runtime gom lại, không bao giờ im lặng (§7.2).** `RuntimeFault` không nằm trong `DiagnosticCatalog` (nó là lỗi lúc chạy, không phải lỗi biên dịch — không thêm mã PRJ/SCL mới).
```ts
export type RuntimeFaultCode =
  | 'DIV_ZERO' | 'CONV_RANGE' | 'ARRAY_RANGE' | 'CALL_DEPTH'
  | 'LOOP_LIMIT' | 'CYCLE_OVERRUN' | 'SCAN_OVERRUN' | 'SYS_UNSUPPORTED';
export interface RuntimeFault {
  code: RuntimeFaultCode; blockName?: string; src?: SrcRef;
  simTimeMs: number; // thời điểm lần đầu ghi nhận
  count: number; // số lần ghi nhận (gom theo code + blockName + src)
  message: string; // thông điệp lần đầu (đối tượng + vị trí + nguyên nhân)
}
export class FaultCollector {
  record(code: RuntimeFaultCode, opts: { blockName?: string; src?: SrcRef; simTimeMs: number; message: string }): void;
  faults(): RuntimeFault[]; // theo thứ tự lần xuất hiện đầu tiên
  clear(): void;
  snapshot(): RuntimeFault[]; restore(f: RuntimeFault[]): void;
}
```
Quy tắc ghim: cùng (code, blockName, src) → `count++`, giữ `simTimeMs`/`message` lần đầu; khác `src` (hai dòng khác nhau) là hai fault riêng. `getDiagnostics().faults` map từ đây thành `{code, message, count}` (kernel `ControllerDiagnostics`).

2. **`arithmetic.ts` — hàm thuần, không trạng thái, test trực tiếp không cần SoftPlc.**
```ts
export function wrapInt16(x: number): number; // ((x + 32768) & 0xFFFF) - 32768
export function wrapInt32(x: number): number; // x | 0
export function wrapUnsigned(bits: 8 | 16 | 32, x: number): number; // x & ((1 << bits) - 1), 32-bit dùng >>> 0
export function roundHalfEven(x: number): number; // banker's: .5 về số chẵn gần nhất (2.5→2, 3.5→4, -2.5→-2, -3.5→-4)
export function convertChecked(from: PrimitiveType, to: PrimitiveType, value: number | boolean, mode?: 'round' | 'trunc')
  : { value: number | boolean; fault?: 'CONV_RANGE' };
export function intBinary(fn: 'add' | 'sub' | 'mul' | 'div' | 'mod', type: PrimitiveType, a: number, b: number)
  : { value: number; ov?: boolean; fault?: 'DIV_ZERO' };
export function shiftOp(fn: 'SHL' | 'SHR' | 'ROL' | 'ROR', type: PrimitiveType, value: number, count: number): number;
```
Quy tắc ghim (§7.2 + OQ): `Int` tràn → wrap 16-bit + `ov=true`; `DInt` tràn → wrap 32-bit (`ov` không đặt — spec chỉ nêu cờ OV cho `Int`); chia/mod số nguyên cho 0 → giá trị 0 + `DIV_ZERO` (OQ-133: `MOD` cũng vậy); `Real` sau mỗi phép tính → `Math.fround` (OQ-159; `LReal` giữ float64); `REAL_TO_INT`/`ROUND` → `roundHalfEven` rồi kiểm khoảng đích (ngoài khoảng/NaN → 0 + `CONV_RANGE`, OQ-150); `TRUNC` → cắt về 0 (`Math.trunc`); `CEIL`/`FLOOR` → `Math.ceil`/`Math.floor` (kết quả DInt, kiểm khoảng như convert); `SQRT` số âm → `NaN` (không fault); shift: độ rộng theo kiểu (Byte 8, Word/UInt/Int 16, DWord/UDInt/DInt 32), count ≥ độ rộng → 0, count < 0 → 0 (OQ-134), `SHR` số có dấu mở rộng dấu (`>>`), không dấu dùng `>>>`; `ROL`/`ROR` xoay trong độ rộng; `ABS` số nguyên nhỏ nhất → wrap về chính nó (OQ-134, vd `ABS(-32768: Int) = -32768`).

3. **`intrinsics.ts` — registry §7.3, P1.5 điền `callSys` vào registry riêng (không chung).**
```ts
export type IntrinsicFn = (args: TagValue[], type: PrimitiveType) => TagValue;
export interface IntrinsicRegistry { get(name: string): IntrinsicFn | undefined; }
export function createIntrinsicRegistry(): IntrinsicRegistry;
```
Registry mặc định chứa đúng 14 hàm: `POWER, ABS, SQRT, MIN, MAX, LIMIT, SHL, SHR, ROL, ROR, CEIL, FLOOR, NORM_X, SCALE_X` (OQ-144). Ngữ nghĩa: `POWER` = `Math.pow` (kết quả Real fround, LReal giữ nguyên); `ABS`/`SQRT`/`MIN`/`MAX` theo kiểu `type` (số nguyên wrap như mục 2, Real fround); `LIMIT(MN, IN, MX)` = `MIN(MAX(IN, MN), MX)`; `SHL`/`SHR`/`ROL`/`ROR` gọi `shiftOp` (mục 2); `CEIL`/`FLOOR` → DInt (kiểm khoảng, `CONV_RANGE` nếu ngoài — đi qua `convertChecked` ở interpreter, không tự fault trong registry: registry trả giá trị đã convert, interpreter ghi fault nếu có); `NORM_X(MIN, VALUE, MAX)` → `(VALUE − MIN) / (MAX − MIN)` float32 (fround từng bước? Không — tính double rồi fround kết quả một lần, OQ-159); `SCALE_X(MIN, VALUE, MAX)` → `VALUE * (MAX − MIN) + MIN`, kiểu ra nguyên thì làm tròn như `ROUND`; giá trị ngoài [0..1] **không kẹp** (VERIFY §14.4 — ghi `UNVERIFIED` ở semantics §15). Tên intrinsic không có trong registry → lỗi nội bộ ở compile (throw ồn ào — không tới được qua IR hợp lệ vì lower chỉ sinh tên đã biết).

4. **`tagmap.ts` — ánh xạ tag ↔ địa chỉ (A12, C2, M1 §10).**
```ts
export interface TagAddr { area: 'I' | 'Q' | 'M' | 'DB'; byte: number; bit?: number; db?: number; type: PrimitiveType; }
export type TagAddressMap = ReadonlyMap<string, TagAddr>; // key = tên tag (giữ nguyên case)
export function buildTagAddressMap(tags: readonly TagDef[]): TagAddressMap;
export type ParsedRef =
  | { k: 'abs'; area: 'I' | 'Q' | 'M'; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'absDb'; db: number; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'dbField'; db: string; path: string[] }
  | { k: 'tag'; name: string };
export function parsePlcRef(ref: string, tagMap: TagAddressMap): ParsedRef; // sai cú pháp/không tìm thấy → throw RangeError nêu ref
export function canonicalRef(parsed: ParsedRef, tagMap: TagAddressMap): string; // key force + chuỗi hiển thị trong listForces
```
Quy tắc ghim: `buildTagAddressMap` dùng `TagDef.address` + `TagDef.type` đã khai báo (không diễn giải lại theo OQ-110 — tag khai báo kiểu tường minh); địa chỉ `sym:` → throw `Error('TagAddressMap: sym: chưa hỗ trợ (P5.7)')` (OQ-137); tên tag trùng → throw (loud); `parsePlcRef` nhận: `%I0.0`, `%MW10`, `%MD0`, `%Q0.0`, `%M0.0`, `DB1.DBW4`, `DB1.DBX0.0`, `"DB_Name".field[.sub]`, tên tag symbolic (tra map); `#name`/`sym:` → throw; kiểu mặc định cho abs trần theo OQ-110 (bit→Bool, 8→Byte, 16→Int, 32→DInt); `canonicalRef` chuẩn hóa mọi dạng về một key: abs → `%I0.0`/`%MW10` (kèm width để `%MB10` ≠ `%MW10`), absDb → `DB1.DBW4`, dbField → `"DB".field`, tag → dạng abs tương ứng (OQ-142 — force bằng tên tag và bằng địa chỉ là cùng một force). Parser này là bản sao nhỏ của `vendor-siemens` `parseAddress` (P1.1) — **không** di chuyển code P1.1 sang (Đã loại #8); test cross-check hai parser cho ra cùng area/byte/bit/type trên mọi dạng địa chỉ (tiền lệ P0.8 `TYPE_RANGES` cross-test).

5. **`interpreter.ts` — IR → closures một lần, không duyệt cây mỗi scan (§6).**
```ts
export interface Ref { get(): TagValue; set(v: TagValue): void; }
export interface DbView { store: DbStore; fields: IrField[]; base: number; } // view vào store tại offset (multi-instance lồng)
export interface Frame {
  temp: Map<string, TagValue>; // VAR_TEMP + biến local FC — cấp phát mới mỗi lần gọi, reset về mặc định kiểu
  vars: Map<string, TagValue>; // FC: VAR_INPUT/OUTPUT + local tên FC (giá trị trả); OB: VAR_TEMP (dùng chung temp)
  instance?: DbView; // instance DB của FB đang chạy
  inout: Map<string, Ref>; // IN_OUT: tham chiếu tới LValue nơi gọi (OQ-148)
  returnValue?: TagValue;
  loopDepth: number;
  flow: 'normal' | 'exit' | 'continue' | 'return';
  ov: boolean; // cờ tràn Int (§7.2), xóa ở đầu mỗi scan (OQ-135)
  depth: number; // độ sâu lời gọi (OB = 0; vượt maxCallDepth → CALL_DEPTH, bỏ qua lời gọi — OQ-157)
}
export interface CompiledBlock { id: string; kind: 'OB' | 'FC' | 'FB'; run(frame: Frame): void; }
export class Interpreter {
  constructor(program: IrProgram, mem: PlcMemory, faults: FaultCollector, opts?: {
    intrinsics?: IntrinsicRegistry; sysCalls?: Map<string, SysCallHandler>;
    maxCallDepth?: number; maxLoopIterations?: number;
  });
  runBlock(blockId: string, frame: Frame): void;
  // nội bộ (không export khỏi package): compileExpr/compileStmt/compileBlock, resolveLValue, readMem/writeMem
}
export type SysCallHandler = (instance: DbView | undefined, inArgs: Map<string, TagValue>, outArgs: Map<string, Ref>, nowMs: number) => void;
export interface PlcMemory { i: MemoryArea; q: MemoryArea; m: MemoryArea; dbs: Map<string, DbStore>; dbNumbers: Map<string, number>; }
```
Quy tắc ghim: compile ở constructor (mỗi node IR → closure một lần); statement biên dịch trả `void` và đặt `frame.flow`, sequence dừng khi `flow !== 'normal'` (không throw cho điều khiển luồng — không cấp phát ở đường nóng); vòng lặp: `FOR` bao hàm hai đầu, kiểm tra tràn trước khi tăng (§7.2), `by` mặc định 1, 0 lần lặp khi hướng sai (OQ-149); `WHILE`/`REPEAT` kiểm `maxLoopIterations` (mặc định 10_000, OQ-132) → vượt thì `LOOP_LIMIT`, thoát vòng lặp, chạy tiếp sau vòng lặp; `EXIT`/`CONTINUE`/`RETURN` đặt `flow` tương ứng, vòng lặp dịch `continue` → normal + lặp tiếp, `exit` → normal + thoát, `return` → lan truyền; `callFcExpr`/`callFc`: frame mới (temp/vars mới, `depth+1`), copy IN, chạy, đọc local tên FC làm giá trị trả (OQ-112), `ret` ghi ra nếu có; `callFb`: resolve instance thành `DbView` (xem mục 6), copy IN vào field input của view, chạy với `frame.instance = view`, copy OUT ra `outArgs`, IN_OUT qua `Ref` (ghi thẳng nơi gọi, không copy-back — OQ-148); `callSys`: tra `sysCalls` — không có handler → `SYS_UNSUPPORTED`, bỏ qua lời gọi, chạy tiếp (OQ-143); `index`: chỉ số ngoài khoảng → đọc 0/false + `ARRAY_RANGE`, ghi bỏ qua + `ARRAY_RANGE` (chỉ số không nguyên → lỗi nội bộ throw — typecheck đã chặn); `load`/`assign`: đọc/ghi qua `resolveLValue` → `Ref` (local/static/dbField/abs/absDb/index/member — xem mục 6); mọi giá trị Real ghi vào bộ nhớ đều `Math.fround` trước (memory.ts đã fround ở `write`, interpreter fround cả giá trị trong frame trước khi so sánh — OQ-159); `convert` → `convertChecked` (fault `CONV_RANGE` ghi vào collector với `blockName`/`src` của statement chứa nó); `intrinsic` → registry (tên không có → throw nội bộ ồn ào).

6. **Phân giải LValue → storage (interpreter nội bộ, dùng `DbView` + layout P1.1/P1.3).** `local`: tra interface block đang chạy — tên thuộc `input`/`output` của FB → field trong `frame.instance` (đường dẫn `[tên]`); tên thuộc `static` → field trong `frame.instance` (đường dẫn `[tên, ...]`); tên thuộc `inout` → `frame.inout.get(tên)` (Ref); tên thuộc `temp` (hoặc mọi local của FC/OB) → `frame.temp`/`frame.vars`; tên = tên block FC → `frame.vars` (local giá trị trả, OQ-112). `static` path `[a, b, ...]`: đi từ `frame.instance`, mỗi bước tra field trong layout (struct lồng = multi-instance, §3.5); field là system FB (`TON`…) không tới được (U001 ở compile). `dbField` `{db, path}`: store = `mem.dbs.get(db)` (không có → throw nội bộ ở load — xem mục 7), đi theo path bằng layout `IrDb.fields`. `member` `{base, field}`: resolve `base` thành `DbView` rồi đi tiếp một field (P1.3 lệch #14). `abs`/`absDb`: memory area theo `area`/`db` + `byte`/`bit`/`width` (bit → `getBit`/`setBit`, còn lại `read`/`write` với `type`; width 8 cho bit là quy ước P1.3 lệch #4 — interpreter dùng `bit !== undefined` để chọn đường bit, không dùng width). `index`: base → `DbView`/mảng trong frame, chỉ số tính từ `IrExpr` (phải nguyên — typecheck đã chặn; ngoài khoảng → `ARRAY_RANGE` như mục 5). Đọc `%M`/DB: trực tiếp, tức thời (§8.4). Đọc `%I`: từ PII (`mem.i`, đã latch đầu scan). Đọc `%Q`: từ PIQ (`mem.q`, giá trị vừa ghi trong cùng scan — VERIFY §14.10, ghi `UNVERIFIED`). Ghi `%Q`: vào PIQ (chỉ cuối scan mới đẩy ra IoBus). **Kích thước vùng nhớ** tính ở `load()`: quét toàn bộ `IrProgram` (mọi `abs`/`absDb` + mọi tag trong `TagAddressMap` dùng cho latch/output) lấy `byte + ceil(width/8)` lớn nhất cho từng area I/Q/M (tối thiểu 0); DB sized theo `IrDb.size`; DB không dùng tới vẫn cấp phát đủ `size` (snapshot/restore cần đủ). **Số DB** (OQ-136): `load()` gán số 1..n cho các `IrDb` theo thứ tự `id` đã sắp xếp (IrProgram mảng đã sort ở P1.3); `absDb` với số ngoài 1..n → `load()` throw `RangeError` nêu block/src; `dbField` với tên DB không có → `load()` throw. Số DB này chỉ dùng nội bộ cho `absDb`; TIA numbering thật là việc P5.7/SimaticML.

7. **`softplc.ts` — CPU + scheduler (§8, §10; A1, A2, D2, D3).**
```ts
export interface SoftPlcConfig {
  id: string; scanPeriodMs: number; maxScansPerStep?: number; // mặc định 50 (M1 §17)
  faultPolicy?: 'continue' | 'stop'; // mặc định 'continue'
  maxCallDepth?: number; // mặc định 24 (§7.1)
  maxLoopIterations?: number; // mặc định 10_000 (OQ-132)
  outputsOnStop?: 'zero' | 'hold'; // mặc định 'zero' (§17)
}
export interface ScanInfo { scanTimeMs: number; scanCount: number; }
export interface SoftPlcSnapshot {
  version: 1; state: 'STOP' | 'RUN';
  scanCount: number; lastScanSimMs: number; accMs: number; lastScanTimeMs: number | null;
  ob100Done: boolean; cyclic: { ob: number; lastIdx: number }[];
  memI: number[]; memQ: number[]; memM: number[]; // byte theo từng vùng (OQ-147)
  dbs: { name: string; bytes: number[] }[];
  forces: { ref: string; value: TagValue }[]; // ref đã chuẩn hóa (OQ-142)
  faults: RuntimeFault[];
}
export class SoftPlc implements ControllerAdapter, ControllerIntrospection {
  constructor(program: IrProgram, tagMap: TagAddressMap, cfg: SoftPlcConfig);
  readonly id: string; readonly kind: 'builtin';
  load(program: IrProgram): void; // yêu cầu STOP (không thì throw); gán số DB (OQ-136); xóa forces + reset trạng thái (OQ-139)
  start(): void; stop(): void; reset(): void; // reset = cold: bộ nhớ về init, xóa forces/faults/scanCount/acc/cyclic (OQ-140)
  step(simTimeMs: number, dtMs: number): void; // ĐỒNG BỘ (A1), trả void
  read(ref: string): TagValue; write(ref: string, v: TagValue): void;
  force(ref: string, v: TagValue): void; unforce(ref: string): void;
  listForces(): { ref: string; value: TagValue }[];
  getDiagnostics(): ControllerDiagnostics;
  snapshot(): SoftPlcSnapshot; restore(s: unknown): void; // s sai hình → throw (loud)
  onScan(cb: (info: ScanInfo) => void): Unsub;
  init(cfg: ControllerConfig, io: IoBus): Promise<void>; // build lại TagAddressMap từ cfg.tags (OQ-138); scanPeriodMs lấy từ cfg (D2); gọi 2 lần → throw
}
```
**Scheduler (§8.2, OQ-130 — mô hình lưới thời gian đều):** trạng thái: `accMs`, `lastScanTimeMs: number | null` (null = chưa rebase), `scanCount`, `lastScanSimMs`, `ob100Done`, `cyclicLastIdx: Map<ob, number>`. `step(T, dt)`: STOP → no-op; `dt < 0` → `RangeError`; `T < lastScanTimeMs` (khi đã set) → `RangeError` (OQ-160); nếu `lastScanTimeMs === null` → rebase: `lastScanTimeMs = T`, `cyclicLastIdx` mỗi OB = `floor((T − phaseMs) / periodMs)`; `accMs += dt`; `n = floor(accMs / scanPeriodMs)`; nếu `n > maxScansPerStep` → `SCAN_OVERRUN` count += `n − maxScansPerStep`, `n = maxScansPerStep` (phần acc thừa GIỮ LẠI để bắt kịp ở bước sau — OQ-131); lặp `k = 1..n`: `scanTime = lastScanTimeMs + scanPeriodMs`, chạy scan tại `scanTime`, `lastScanTimeMs = scanTime`; `accMs −= n * scanPeriodMs`. Hệ quả ghim (bảng A): stepMs = scanPeriodMs = 10 → scan tại 10, 20, 30… (không phải 0, 10, 20); `start()` rebase lại lưới (không reset bộ nhớ — chỉ `reset()` làm việc đó, OQ-154). **Một scan tại `t` (§8.2 bước 3):** (a) latch: `IoPort.readInputsInto` (mảng tái dùng, không cấp phát) → ghi từng input tag vào PII theo `TagAddressMap`, rồi áp force I (OQ-142); không có `io` (dùng trực tiếp, chưa `init`) → bỏ qua latch/output; (b) nếu là scan đầu sau RUN (`!ob100Done`): chạy OB100 (block có `organization.ob === 100`) một lần, `ob100Done = true` (không có OB100 → bỏ qua im lặng — không phải lỗi); (c) cyclic OB đến hạn: `idx = floor((t − phaseMs) / periodMs)`, đến hạn khi `idx > lastIdx`, mỗi OB tối đa 1 lần/scan, chạy theo số OB tăng dần, trễ bỏ qua: `CYCLE_OVERRUN` count += `idx − lastIdx − 1`, rồi `lastIdx = idx` (OQ-145); (d) chạy OB1 (block có `organization.ob === 1`); không có OB1 → scan chạy 0 block (vẫn latch/output, vẫn đếm scan — OQ-146); (e) áp force Q rồi `IoPort.writeOutputsFrom` (mảng tái dùng) từ PIQ; `scanCount++`, `lastScanSimMs = t`, xóa `frame.ov` ở đầu scan (OQ-135), gọi `onScan({scanTimeMs: t, scanCount})`; nếu `faultPolicy === 'stop'` và có fault mới trong scan → `stop()` sau khi scan xong (OQ-158). **STOP/RUN (§8.1, OQ-153/154):** `start()` khi đã RUN → no-op; `stop()` khi đã STOP → no-op; `start()` không reset bộ nhớ; STOP→RUN re-arms OB100 (`ob100Done = false` + rebase lưới ở bước kế); vào STOP: Q về 0 ngay nếu `outputsOnStop === 'zero'` (mặc định) — `stop()` đẩy ảnh Q ra IoBus ngay (không chờ scan), `hold` thì giữ nguyên; `reset()` = cold (OQ-140). **`read`/`write` (OQ-141):** `read`: `%I` → PII, `%Q` → PIQ, `%M`/DB → bộ nhớ trực tiếp, tất cả force-aware (force thắng); tên tag symbolic → qua map; `"DB".field` → DbView; ref không tìm thấy → throw `RangeError` nêu ref; `sym:` → throw `Error` chưa hỗ trợ. `write`: `%I` → ghi PII (thấy tới lần latch kế), `%Q` → ghi PIQ (thấy ngay trong scan, đẩy ra ở output update kế), `%M`/DB → ghi trực tiếp; ghi vào ref đang force → bỏ qua (force thắng, không báo lỗi — force là trạng thái hiển thị, xem bảng F3); kiểu sai → throw `TagError('TAG-E001')` qua `validateTagValue`. **`force`/`unforce`/`listForces` (OQ-142):** `force` validate kiểu như `write` (sai → TAG-E001); force lưu theo key chuẩn hóa (mọi dạng ref cùng địa chỉ là một force); `unforce` ref không có force → no-op (không throw); `listForces` trả ref dạng chuẩn (`%I0.0`, `%MW10`, `"DB".field`) + giá trị, sắp xếp theo ref. **Snapshot/restore (A2, §10, §16.8):** `snapshot()` chụp đủ để tái lập hoàn toàn: state, scanCount, lastScanSimMs, accMs, lastScanTimeMs, ob100Done, cyclic lastIdx, toàn bộ byte I/Q/M/DB (dạng `number[]` — OQ-147), forces, faults; `restore(s: unknown)` validate `version === 1` + đủ trường + độ dài byte khớp vùng nhớ (sai → throw `RangeError`/`Error` nêu trường sai); restore xong chạy tiếp cho trace giống hệt (gate — bảng F6/F7). **Diagnostics:** `getDiagnostics()` → `{state, scanCount, lastScanSimMs, faults: [{code, message, count}]}` (map từ `FaultCollector`; `info` không dùng ở P1.4). **`onScan`:** gọi sau mỗi scan (sau output update); lỗi trong callback → lan truyền ra `step()` (loud — orchestrator xử lý theo errorPolicy).

8. **`extension.ts` — nối SoftPlc vào `createSimulation` (OQ-155).**
```ts
export function softPlcExtension(program: IrProgram, opts?: {
  faultPolicy?: SoftPlcConfig['faultPolicy']; maxCallDepth?: number;
  maxLoopIterations?: number; maxScansPerStep?: number; outputsOnStop?: SoftPlcConfig['outputsOnStop'];
}): SimulationExtension;
```
Factory đăng ký `builtin:siemens` → `new SoftPlc(program, emptyTagMap, { id: def.id, scanPeriodMs: 20 })`; `init(cfg, io)` ghi đè `scanPeriodMs` bằng `cfg.scanPeriodMs` (D2 — builder đã tính `def.config.scanPeriodMs ?? simulation.plcScanMs`) và build lại `TagAddressMap` từ `cfg.tags` (OQ-138). Extension KHÔNG thêm vào `apps/cli/src/extensions.ts` / `apps/server/src/extensions.ts` ở P1.4 (chưa có nguồn program từ project file — việc đó là P1.7 `compileProject`); test dùng `makeSim(project, { extensions: [softPlcExtension(program)] })`.

**Đã loại:** (1) Golden runner YAML (`runtime-iec/golden/*.golden.yaml` + runner, M1 §12.1) — P1.7; golden P1.4 là bảng TS tính tay, mỗi test ghi `expectedFrom: 'spec'` trong tên/comment (OQ-151). (2) Phương thức `scanAt(t)` công khai — test điều khiển qua `step(T, dt)`; P1.7 có thể thêm điểm vào scan trực tiếp cho runner (OQ-156). (3) CLI (`vcs plc run`, demo `motor-interlock`, Watch) — P1.7. (4) std blocks `TON`/`CTU`/`R_TRIG`/… — P1.5; P1.4 chỉ có điểm cắm `sysCalls` + fault `SYS_UNSUPPORTED`. (5) LAD — P1.6. (6) `compileProject` nhiều file — P1.7. (7) Số DB thật từ TIA — P5.7; P1.4 gán 1..n theo id đã sort (OQ-136). (8) Di chuyển `parseAddress` từ `vendor-siemens` sang `runtime-iec` — giữ nguyên code P1.1 đã test; `tagmap.ts` viết parser nhỏ riêng + cross-test (OQ-137). (9) Warm restart / retentive — M1 §8.1: không có; `reset()` luôn cold. (10) ENO/OV đọc được từ SCL — IR không có đường đọc; OV chỉ theo dõi trên frame (OQ-135). (11) Mã diagnostic mới — `RuntimeFault` không vào catalog (D6 chỉ áp cho diagnostic biên dịch). (12) Benchmark M1 §12.4 (200 FB_Motor, ≥ 1000 scan/s) — P1.7; P1.4 chỉ giữ quy tắc không cấp phát ở đường nóng (closures build một lần, mảng IO tái dùng, fault là ngoại lệ duy nhất được cấp phát) + đo smoke một lần ghi vào STATE (không ngưỡng, không gate). (13) `step()` bất đồng bộ — A1: SoftPlc đồng bộ, `asyncStep` không đặt (mặc định false). (14) Thay đổi `.dependency-cruiser.cjs` / `eslint.config.js` / `vitest.config.ts` / `packages/kernel` / `packages/schemas` — không cần: rule đã cho phép (runtime-iec ← kernel; lint đã chặn Date.now ở runtime-iec; ngưỡng coverage 85 đã có cho runtime-iec).

**Bảng tính tay A — scan timing (mô hình lưới đều, OQ-130; stepMs = 10 trừ khi ghi khác):**

| # | Cấu hình | Diễn biến | Kỳ vọng |
|---|---|---|---|
| A1 | period 20, `start()` ở T=0 | step T=0 dt=10: acc 0→10, 0 scan. step T=10: acc 10→20, n=1, scan tại 0+20=20, acc=0. step T=20: acc 10. step T=30: scan tại 40. | Sau 10 bước (T=0..90, clock=100): scan tại 20,40,60,80,100; scanCount=5, lastScanSimMs=100, acc=0 |
| A2 | period 20, dt=50 | step T=0 dt=50: acc 0→50, n=2, scan tại 20, 40; acc=10. step T=50 dt=50: acc 10→60, n=3, scan tại 60, 80, 100; acc=0. | Scan tại 20,40,60,80,100 — lưới đều 20, không trôi |
| A3 | period 20, dt=1200, maxScans=50 | step T=0: acc=1200, n_raw=60 → cap 50, scan tại 20..1000 (cách 20); acc giữ 200; SCAN_OVERRUN count += 10. step T=1200 dt=10: acc 200→210, n=10, scan tại 1020..1200; acc=10. | scanCount=60 sau 2 bước; SCAN_OVERRUN count=10; lưới vẫn đều |
| A4 | period 20, STOP giữa chừng | 3 scan (20,40,60) rồi `stop()`; 5 bước nữa (T=60..100) | scanCount giữ 3; không scan mới; Q về 0 ngay khi `stop()` (outputsOnStop 'zero') |
| A5 | period 20, restart | Sau A4: `start()` rồi step T=110 dt=10 (rebase lastScanTime=110, acc=10), step T=120: scan tại 130 | Scan đầu sau restart tại 130 (lưới rebase, không phải 120); OB100 chạy lại ở scan này |
| A6 | period 10 (= stepMs) | step T=0: acc=10, n=1, scan tại 10. step T=10: scan tại 20. | Scan tại 10,20,30… (không có scan tại 0) — ghim khác biệt với mô hình "scan tại T" |

**Bảng tính tay B — process image (§8.4; period 10, stepMs 10, scan tại 10,20,…):**

Chương trình B1 (OB "Main", VAR_TEMP `t : Bool`):
```
#t := %I0.0;
%Q0.0 := #t;
%Q0.1 := %Q0.0;
%I0.1 := %I0.0;
#t := %I0.1;
%M0.0 := #t;
```
| Scan | TagDB I0.0 trước step | PII sau latch | Q0.0/Q0.1 sau scan | M0.0 sau scan | Ghi chú |
|---|---|---|---|---|---|
| t=10 | TRUE | I0.0=1, I0.1=0 | 1 / 1 | 1 | Q0.1=1 chứng minh đọc `%Q` thấy giá trị vừa ghi cùng scan; `#t := %I0.1` = 1 chứng minh ghi `%I` vào PII |
| t=20 | FALSE | I0.0=0, I0.1=0 (latch ghi đè giá trị chương trình ghi ở scan trước) | 0 / 0 | 0 | Latch đầu scan ghi đè PII |

Chương trình B2 (chỉ `IF %I0.0 THEN %M0.0 := TRUE; END_IF;`): scan t=10 với I0.0=TRUE → M0.0=1; scan t=20 với I0.0=FALSE → M0.0 vẫn 1 (không ghi → giữ; `%M` trực tiếp, không latch).

**Bảng tính tay C — OB100 một lần + cyclic OB (§8.3; stepMs 10, OB1 period 20, scan tại 20,40,…):**

Chương trình: OB100: `%MW2 := 1;` · OB35 (period 100, phase 0): `%MW4 := %MW4 + 1;` · OB1: `%MW0 := %MW0 + 1;` (MW init 0).

| Sau scan | MW0 (OB1) | MW2 (OB100) | MW4 (OB35) | Ghi chú |
|---|---|---|---|---|
| t=20 | 1 | 1 | 0 | OB100 chạy ở scan đầu; OB35 idx floor(20/100)=0, lastIdx init 0 → chưa đến hạn |
| t=40,60,80 | 2,3,4 | 1 | 0 | Chỉ OB1 |
| t=100 | 5 | 1 | 1 | OB35 idx=1 > 0 → đến hạn, chạy TRƯỚC OB1 |
| t=200 | 10 | 1 | 2 | OB35 idx=2 → đến hạn |

Biến thể C-overrun (OB1 period 200, OB35 period 100 phase 0; scan tại 200,400,600): scan t=200: OB35 idx=2 > lastIdx 0 → chạy 1 lần, trễ 1 kỳ (idx 1) → CYCLE_OVERRUN count=1, MW4=1; t=400: idx=4 → chạy, overrun=2, MW4=2; t=600: MW4=3, overrun=3. Biến thể C-phase (OB35 period 100 phase 30, OB1 period 20): đến hạn ở scan t=40 (idx 0 > lastIdx floor((0−30)/100)=−1), t=140 (idx 1), t=240 (idx 2) → sau scan t=140: MW4=2, overrun=0.

**Bảng tính tay D — gọi block: FB + IN_OUT + TEMP + độ sâu + giới hạn vòng lặp:**

FB `FB_Latch` (VAR_INPUT `iSet, iReset : Bool`; VAR_OUTPUT `qOut : Bool`; VAR `sLatched : Bool`; VAR_IN_OUT `ioCount : Int`):
```
IF #iSet THEN #sLatched := TRUE; END_IF;
IF #iReset THEN #sLatched := FALSE; END_IF;
#qOut := #sLatched;
#ioCount := #ioCount + 1;
```
OB1: `"FB_Latch_DB"(iSet := %I0.0, iReset := %I0.1, ioCount := %MW10); %Q0.0 := "FB_Latch_DB".qOut;` (MW10 init 0; period 10, scan tại 10,20,30,40):

| Scan | I0.0 / I0.1 trước step | sLatched | qOut / Q0.0 | MW10 | Ghi chú |
|---|---|---|---|---|---|
| t=10 | 0 / 0 | FALSE | 0 | 1 | IN_OUT tăng mỗi scan dù không set/reset |
| t=20 | 1 / 0 | TRUE | 1 | 2 | iSet chốt |
| t=30 | 0 / 0 | TRUE | 1 | 3 | static giữ giữa các scan |
| t=40 | 0 / 1 | FALSE | 0 | 4 | iReset xả; MW10 chứng minh IN_OUT ghi thẳng nơi gọi |

TEMP reset — FC `FC_Temp` (VAR_INPUT `x : Int`; VAR_TEMP `t : Int`; body `#t := #t + #x; "FC_Temp" := #t;`), OB1: `%MW12 := "FC_Temp"(x := 5);`: scan 1 → MW12=5 (`t` bắt đầu 0); scan 2 → MW12=5 (không phải 10 — TEMP không giữ). Độ sâu — chuỗi FC_1→…→FC_25, mỗi FC trả `FC_{k+1}() + 1`, FC_25 trả 0, maxCallDepth=24 (OB depth 0): lời gọi tới FC_25 (depth 25) → CALL_DEPTH, bỏ qua, trả mặc định 0 → FC_24=1, …, FC_1=24; CALL_DEPTH count=1. Giới hạn vòng lặp — `WHILE TRUE DO #i := #i + 1; END_WHILE;` (`#i` init 0): sau 10_000 lần lặp → LOOP_LIMIT count=1, thoát vòng lặp, `#i`=10000, chạy tiếp sau vòng lặp.

**Bảng tính tay E — số học §7.2 (tính tay, mỗi case là một gán trong OB rồi đọc kết quả):**

| # | Biểu thức | Kết quả | Fault / cờ |
|---|---|---|---|
| E1 | `32767 + 1` (Int) | −32768 | ov=true |
| E2 | `−32768 − 1` (Int) | 32767 | ov=true |
| E3 | `32767 * 2` (Int) | −2 (65534 wrap: ((65534+32768) & 0xFFFF) − 32768 = 32766 − 32768) | ov=true |
| E4 | `2147483647 + 1` (DInt) | −2147483648 | (không đặt ov) |
| E5 | `7 / 2`, `−7 / 2`, `7 MOD 2`, `−7 MOD 2` (Int) | 3, −3, 1, −1 | cắt về 0; MOD dấu theo số bị chia |
| E6 | `7 / 0`, `7 MOD 0` (Int) | 0, 0 | DIV_ZERO ×1 mỗi phép |
| E7 | `1.0 / 0.0`, `−1.0 / 0.0`, `0.0 / 0.0` (Real) | +Infinity, −Infinity, NaN | không fault (IEEE) |
| E8 | `SQRT(−1.0)`, `SQRT(4.0)` | NaN, 2.0 | không fault |
| E9 | `REAL_TO_INT`: 2.5, 3.5, −2.5, −3.5, 0.5, 1.5 | 2, 4, −2, −4, 0, 2 | banker's rounding |
| E9b | `TRUNC(2.9)`, `TRUNC(−2.9)`, `CEIL(2.1)`, `CEIL(−2.1)`, `FLOOR(2.9)`, `FLOOR(−2.9)` | 2, −2, 3, −2, 2, −3 | TRUNC cắt về 0 |
| E10 | `REAL_TO_INT(40000.0)`, `REAL_TO_INT(NaN)` | 0, 0 | CONV_RANGE ×1 mỗi phép |
| E10b | `INT_TO_REAL(16777217)` | 16777216.0 | 2^24+1 không biểu diễn được ở float32 → fround |
| E11 | `#r := 0.1 + 0.2; #b := #r = 0.3;` | `#r` = 0.30000001192092896, `#b` = TRUE | cả hai vế fround về cùng float32 |
| E12 | Word `16#0001 SHL 3`, `SHL 16`, Int `−1 SHR 1`, Word `16#8000 SHR 1`, Byte `16#81 ROL 1`, `ROR 1`, SHL count −1 | `16#0008`, 0, −1, `16#4000`, `16#03`, `16#C0`, 0 | shift ≥ độ rộng → 0; SHR có dấu mở rộng dấu; count âm → 0 |
| E13 | `#a : Array[0..3] of Int`, đọc `#a[5]`, ghi `#a[5] := 7` | đọc 0; ghi bỏ qua, `#a[0..3]` không đổi | ARRAY_RANGE ×1 mỗi lần |
| E14 | `FOR #i := 1 TO 3`, `3 TO 1 BY −1`, `5 TO 1 BY 1`, `32766 TO 32767` (Int) | 3 lần, 3 lần, 0 lần, 2 lần (32766, 32767 — không tràn) | bao hàm hai đầu; kiểm tràn trước khi tăng |
| E15 | `NORM_X(0, 5, 10)`, `SCALE_X(0, 0.5, 10)`, `NORM_X(0, 15, 10)`, `SCALE_X(0, 2.0, 10)` | 0.5, 5.0, 1.5, 20.0 | ngoài [0..1] không kẹp (UNVERIFIED §14.4) |
| E16 | `MIN(3, 7)`, `MAX(3, 7)`, `LIMIT(0, −5, 10)`, `LIMIT(0, 15, 10)`, `LIMIT(0, 5, 10)` | 3, 7, 0, 10, 5 | |
| E17 | `#r := 7;` (`#r` Real, `#x` Int = 7) | 7.0 | widening Int→Real |

**Bảng tính tay F — force + snapshot/restore (chương trình đếm: OB1 `#c := #c + 1; %Q0.0 := #c >= 3;` với `#c` là static? Không — dùng `%MW0 := %MW0 + 1; %Q0.0 := %MW0 >= 3;`):**

| # | Thao tác | Kỳ vọng |
|---|---|---|
| F1 | Force `%I0.0` = TRUE (IoBus FALSE); scan | Chương trình thấy `%I0.0` = TRUE. `unforce` → scan kế thấy FALSE |
| F2 | Force `%Q0.0` = TRUE; chương trình ghi FALSE; scan xong | IoBus `%Q0.0` = TRUE (force thắng ở output update). `listForces()` = `[{ref: "%Q0.0", value: true}]`. `unforce` → giá trị chương trình chảy lại |
| F3 | Force `%M0.0` = TRUE; chương trình ghi `%M0.0 := FALSE`; đọc `read("%M0.0")` | Đọc = TRUE (force thắng); bộ nhớ M0.0 vẫn FALSE (ghi bị bỏ qua, không đổi bộ nhớ). `unforce` → đọc = FALSE |
| F4 | Force `"DB_X".run` = TRUE; chương trình ghi FALSE | Đọc = TRUE; ghi bỏ qua |
| F5 | Force bằng tên tag `"START_PB"` (map → `%I0.0`) | `listForces()` hiện `{ref: "%I0.0", value: …}` (dạng chuẩn, OQ-142); force lại bằng `"%I0.0"` ghi đè cùng force (không tạo 2 force) |
| F6 | Chạy 5 scan (MW0=5, scanCount=5, Q0.0=TRUE vì 5≥3) → snapshot S; chạy 3 scan nữa (MW0=8, scanCount=8, ghi trace Q0.0 = [1,1,1]) → `restore(S)` → chạy 3 scan | MW0=8, scanCount=8, trace Q0.0 = [1,1,1] giống hệt; faults giống hệt (kể cả count) |
| F7 | Force `%I0.0`=TRUE → snapshot → `unforce` → `restore` | `listForces()` hiện lại force `%I0.0` (force nằm trong snapshot) |
| F8 | Tích hợp orchestrator: `makeSim` + `softPlcExtension`, chạy 5 bước, `snapshotAll`, chạy 3 bước (ghi TagDB Q0.0), `restoreAll`, chạy 3 bước | TagDB Q0.0 + scanCount + simTime giống hệt sau restore |

**Bảng tính tay G — điều khiển luồng (mỗi case 1 chương trình OB nhỏ, kết quả cuối sau 1 scan trừ khi ghi khác):**

| # | Chương trình | Kỳ vọng |
|---|---|---|
| G1 | `CASE #n OF 1..3: #r := 1; 5: #r := 2; ELSE #r := 3; END_CASE;` với `#n` = 2 / 5 / 9 | `#r` = 1 / 2 / 3 |
| G2 | `#i := 0; WHILE #i < 10 DO #i := #i + 1; IF #i = 3 THEN EXIT; END_IF; END_WHILE;` | `#i` = 3 |
| G3 | `FOR #i := 1 TO 5 DO IF #i MOD 2 = 0 THEN CONTINUE; END_IF; #s := #s + #i; END_FOR;` (`#s` init 0) | `#s` = 9 (1+3+5) |
| G4 | `#r := 1; RETURN; #r := 2;` | `#r` = 1 (lệnh sau RETURN không chạy) |
| G5 | `#i := 0; REPEAT #i := #i + 1; UNTIL TRUE; END_REPEAT;` | `#i` = 1 (REPEAT chạy ít nhất 1 lần) |
| G6 | `IF #a THEN #r := 1; ELSIF #b THEN #r := 2; ELSE #r := 3; END_IF;` với (`#a`,`#b`) = (0,1) / (0,0) / (1,0) | `#r` = 2 / 3 / 1 |
| G7 | `WHILE #i < 3 DO #i := #i + 1; END_WHILE;` lồng trong `IF FALSE THEN … END_IF;` | `#i` = 0 (nhánh không chạy) |
| G8 | Bit logic: `#q0 := #i0 AND #i1; #q1 := #i0 OR #i1; #q2 := NOT #i0; #q3 := #i0 XOR #i1;` với (I0.0,I0.1) = (1,0) / (1,1) / (0,0) | (0,1,0,1) / (1,1,0,0) / (0,0,1,0) |

**Test (mục tiêu: ≥ 100 test mới; tổng ≥ 1410 = 1310 + 100):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| arithmetic — hàm thuần (~20) | `packages/runtime-iec/src/arithmetic.test.ts` | Bảng E ở mức hàm: E1–E5 (wrap + ov), E6 (div/mod 0), E9/E9b (banker's/TRUNC/CEIL/FLOOR, đủ 6 giá trị .5), E10 (CONV_RANGE + NaN), E10b (fround 16777217), E12 (shift đủ 7 case), `roundHalfEven` property (fast-check: kết quả luôn chẵn khi .5, `roundHalfEven(x)` = `Math.round` khi không .5) |
| intrinsics (~12) | `packages/runtime-iec/src/intrinsics.test.ts` | Mỗi hàm §7.3 ≥ 1 test: POWER (0, âm, phân số), ABS (âm, min-int wrap), SQRT (âm → NaN), MIN/MAX/LIMIT (đủ 5 case E16), SHL/SHR/ROL/ROR (bảng E12), CEIL/FLOOR (E9b), NORM_X/SCALE_X (E15, gồm ngoài khoảng không kẹp) |
| tagmap (~8) | `packages/runtime-iec/src/tagmap.test.ts` | Build từ TagDef (I/Q/M/DB, bit/word/dword), `parsePlcRef` đủ dạng (`%I0.0`, `%MW10`, `DB1.DBW4`, `"DB".field.sub`, tên tag), `sym:` → throw, tên trùng → throw, cross-test `parsePlcRef` vs `parseAddress` (P1.1) trên ~20 địa chỉ (cùng area/byte/bit/type), canonical (`%MB10` ≠ `%MW10`, tag → địa chỉ) |
| interpreter — closures/frame (~15) | `packages/runtime-iec/src/interpreter.test.ts` | Eval: const/load/unary/binary/convert/intrinsic/callFcExpr (mỗi op 1 test); flow: if/elsif/case/for/while/repeat/exit/continue/return (bảng G ở mức interpreter, không qua SoftPlc); TEMP reset qua 2 lần gọi FC (bảng D); IN_OUT Ref ghi thẳng nơi gọi (đổi trong callee → caller thấy ngay); call depth (bảng D, CALL_DEPTH); loop limit (bảng D, LOOP_LIMIT); `callSys` không handler → SYS_UNSUPPORTED, chạy tiếp |
| softplc scan goldens (~38) | `packages/runtime-iec/src/softplc-scan.test.ts` | Bảng A (A1–A6, mỗi case 1 test: scanCount/lastScanSimMs/acc + SCAN_OVERRUN), bảng B (B1 2 scan + B2 2 scan), bảng C (OB100/cyclic: 4 scan mốc + overrun + phase = 6), bảng D (FB 4-scan + TEMP + depth + loop = 4 test, IN_OUT assert qua MW10 từng scan), bảng G (G1–G8, mỗi case 1 test), bit logic 8 (G8 + 7 chương trình AND/OR/NOT/latch/seal — xem ghi chú dưới) |
| softplc math goldens (14) | `packages/runtime-iec/src/softplc-scan.test.ts` | Bảng E1–E17 qua chương trình OB thật (mỗi case 1 test: giá trị cuối + fault count); riêng E11 assert `0.1+0.2 = 0.3` TRUE |
| force/snapshot (~10) | `packages/runtime-iec/src/softplc-snapshot.test.ts` | Bảng F1–F8 (mỗi case 1 test; F6 assert trace 3 scan giống hệt từng giá trị + scanCount + faults; F8 qua `makeSim` + `snapshotAll`/`restoreAll`) + `restore` sai hình → throw (version sai, thiếu trường, độ dài byte sai) |
| softplc API (~12) | `packages/runtime-iec/src/softplc.test.ts` | `load` khi RUN → throw; `load` DB ref không tồn tại → throw; `load` xong scanCount/acc/faults reset; `start`/`stop` idempotent; `stop` đẩy Q=0 ra IoBus ngay (outputsOnStop 'zero') vs 'hold' giữ; `reset` cold (forces/faults/memory về init); `init` 2 lần → throw; `read`/`write` ref không tìm thấy → throw; `write` sai kiểu → TAG-E001; `getDiagnostics` (state/scanCount/faults gom count); `onScan` gọi đúng số lần + unsub |
| scheduler (~8) | `packages/runtime-iec/src/softplc.test.ts` | `step` dt=0 → no-op; dt<0 → RangeError; T đi ngược → RangeError; STOP → step no-op; `faultPolicy: 'stop'` → STOP sau scan có fault đầu tiên (Q về 0); `maxScansPerStep` custom (vd 2) cap đúng; scan không có OB1 → scanCount vẫn tăng, Q vẫn đẩy |

Ghi chú đếm: bit logic 8 = G8 (1 test với 3 bộ input) + 7 test chương trình AND/OR/NOT/latch SET-RST/seal/contact-coil (mỗi chương trình 1–2 scan, giá trị I cho trước, Q kỳ vọng tính tay — không liệt kê từng dòng ở plan, test tự ghi bảng truth). Tổng bảng trên ≈ 20+12+8+15+38+14+10+12+8 = **137 test mới** (mục tiêu sàn ≥ 100, tổng ≥ 1410). Đối chiếu M1 §12.2 cho phần P1.4: bit logic 8 ✓, toán/so sánh/convert/tràn/chia 0: 14 ✓, điều khiển luồng: 8 (G1–G8) ✓, gọi block: 8 (bảng D: FB 4-scan + IN_OUT + TEMP + FC return + depth + loop + multi-instance + callSys — 8 test) ✓, bộ nhớ & địa chỉ: 8 golden (bảng B) + unit tagmap/interpreter ✓, scan: 6 (bảng A) ✓, force/snapshot: 4+ (bảng F) ✓. Mỗi golden ghi `expectedFrom: 'spec'` trong tên test (OQ-151).

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo dep graph (mọi thứ P1.4 ở `runtime-iec`, không đụng `vendor-siemens`/`kernel`/`schemas`); `Frame.flow` thay vì throw cho điều khiển luồng; `FaultCollector` gom theo (code, blockName, src); mảng IO tái dùng cho latch/output (không cấp phát/scan); test dùng `compileSclProgram` + `SoftPlc` trực tiếp, tích hợp dùng `makeSim` + `softPlcExtension`; thứ tự triển khai (faults → arithmetic → intrinsics → tagmap → interpreter → softplc → extension → semantics §15). **Tier B (mặc định + ghi OQ):** OQ-130 (scan lưới đều, scan tại `lastScanTime + period`); OQ-131 (cap scan giữ acc thừa + SCAN_OVERRUN đếm số scan bị cắt); OQ-132 (maxLoopIterations 10_000 + LOOP_LIMIT thoát vòng lặp); OQ-133 (MOD 0 → 0 + DIV_ZERO); OQ-134 (shift count âm → 0 + bảng độ rộng + ABS min-int wrap); OQ-135 (OV trên frame, xóa đầu scan, không lộ ra IR); OQ-136 (số DB 1..n theo id sort ở `load()`; ref ngoài → load throw); OQ-137 (parser địa chỉ riêng ở runtime-iec + cross-test; `sym:` → throw); OQ-138 (`init` build lại map từ `cfg.tags`); OQ-139 (`load` yêu cầu STOP + xóa forces + validate DB ref); OQ-140 (`reset` cold toàn phần); OQ-141 (`write` theo từng loại ref + force thắng + TAG-E001); OQ-142 (force chuẩn hóa về key địa chỉ, `listForces` dạng chuẩn); OQ-143 (`callSys` không handler → SYS_UNSUPPORTED, chạy tiếp); OQ-144 (intrinsics §7.3 trong phạm vi P1.4); OQ-145 (cyclic period/phase từ `organization.cycleMs`); OQ-146 (thiếu OB100/OB1 → bỏ qua im lặng, scan vẫn đếm); OQ-147 (snapshot bộ nhớ dạng `number[]`); OQ-148 (IN_OUT = alias trực tiếp, không copy-back); OQ-149 (FOR bao hàm, 0 lần khi hướng sai, kiểm tràn trước khi tăng); OQ-150 (convert kiểm khoảng theo kiểu đích, NaN → 0 + CONV_RANGE); OQ-151 (golden P1.4 là bảng TS + `expectedFrom: 'spec'`; YAML runner là P1.7); OQ-152 (X-002 không chặn P1.4); OQ-153 (`step` khi STOP = no-op; `stop()` đẩy Q ra IoBus ngay); OQ-154 (`start`/`stop` idempotent; `start` không reset bộ nhớ; STOP→RUN re-arm OB100); OQ-155 (`softPlcExtension(program)` đăng ký `builtin:siemens`, chưa thêm vào CLI/SERVER_EXTENSIONS); OQ-156 (không thêm `scanAt()` ở P1.4); OQ-157 (bộ 8 mã fault + key gom + message lần đầu); OQ-158 (`faultPolicy: 'stop'` dừng sau khi scan xong); OQ-159 (Real fround sau mỗi phép tính, so sánh trên giá trị đã fround); OQ-160 (`step` T đi ngược/dt âm → RangeError, dt=0 → no-op). **Tier C (không chặn P1.4):** không có mục mới — OQ-105 (X-002/S1) vẫn mở từ P1.2, không chặn (OQ-152 ghi rõ lý do); nếu khi triển khai phát hiện §7/§8 thiếu quy tắc mà chỉ mã thật/PLCSIM mới quyết được → ghi OQ/SCR, không tự nới lỏng.

**Rủi ro + cách kiểm:** (1) Mô hình thời gian scan (OQ-130) lệch TIA: "tại simTimeMs hiện tại" có thể hiểu là scan tại T (bảng A6 sẽ khác: scan tại 0,10,20 thay vì 10,20,30) — giảm thiểu: bảng A ghim mô hình lưới đều (thỏa "nội suy tăng đều" cho multi-scan + khớp kịch bản §13 với t=0 là trạng thái đầu); xác minh bằng PLCSIM khi có (VERIFY §14.14 cyclic OB + §14.9 R_TRIG scan đầu); nếu sai thì SCR đổi mô hình + sửa bảng A (test là bằng chứng). (2) Số DB gán 1..n theo id (OQ-136) lệch số DB thật trong TIA — giảm thiểu: chỉ dùng nội bộ cho `absDb`; số thật đi theo SimaticML ở P5.7; ghi `UNVERIFIED` ở semantics §15. (3) OV/ENO không quan sát được từ SCL (OQ-135) — nếu PLCSIM cho thấy ENO ảnh hưởng luồng (vd `ENO` sau phép chia 0) thì cần SCR thêm ENO vào IR (P1.7). (4) X-002/S1: mã thật có thể dùng `TON`… (compile báo U001 — P1.4 không chạy được chương trình đó cho tới P1.5) hoặc dùng `%MD0` như Real (OQ-110 đã ghim ở P1.3) — giảm thiểu: lỗi ồn ào, không chạy sai im lặng. (5) Hiệu năng: closures mỗi node + không cấp phát/scan là thiết kế đúng hướng cho bench §12.4, nhưng P1.4 chưa có bench đo — giảm thiểu: đo smoke một lần với chương trình 200 FB_Motor (ghi số vào STATE, không ngưỡng, không gate); bench chính thức là P1.7. (6) `readInputsInto`/`writeOutputsFrom` ném `RangeError` nếu mảng ngắn hơn số input/output — giảm thiểu: SoftPlc cấp mảng theo đúng số tag trong map ở `init` (test assert không throw khi đủ tag). (7) VM restart mất `/tmp` (bài học P1.3): triển khai làm ở bản sao `/tmp` nhưng **rsync về `~/workspace/vcs` sau mỗi bước lớn**, không để bản duy nhất trong `/tmp`.

**Ngoài phạm vi:** std blocks `TON`/`TOF`/`TP`/`TONR`/`CTU`/`CTD`/`CTUD`/`R_TRIG`/`F_TRIG`/`SR`/`RS` (P1.5 — P1.4 chỉ có điểm cắm `sysCalls`); LAD (P1.6); golden runner YAML + demo `motor-interlock` + UI + bench M1 §12.4 (P1.7); `compileProject` đọc nhiều file (P1.7); CLI `vcs plc run` (P1.7); sửa EBNF §4.2 / M1 §7/§8/§10; đổi `.dependency-cruiser.cjs` / `eslint.config.js` / `vitest.config.ts` / `packages/kernel` / `packages/schemas` / `apps/cli` / `apps/server` / `examples/`; ADR mới (quyết định scan/DB/force là thực thi spec §7/§8/§10, không phải quyết định kiến trúc mới — ghi vào plan + semantics §15); mã diagnostic mới; `docs/facts/` mới; P0.9 PWA; script spike S1 (chạy khi có mã thật).

**Gate P1.4 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard M0 (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s — P1.4 không chạm đường nóng bench; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + **probe lint**: thêm `Date.now()` vào một file scratch trong `packages/runtime-iec/src/` ở bản sao `/tmp` → `pnpm lint` exit 1 (chứng minh rule chặn Date.now trong runtime-iec), xóa file probe sau khi kiểm (tiền lệ probe M0) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.4: **≥ 1410** (≥ 100 mới). `pnpm-lock.yaml` **không đổi** (không dependency mới — diff lockfile khác rỗng là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile` (dùng `git archive` để copy, không `cp -r` cả cây kèm `node_modules` — bài học ENOSPC ở P0.8), **rsync về `~/workspace/vcs` sau mỗi bước lớn** (bài học VM restart P1.3). **Cần kiểm lại khi triển khai:** root `package.json` không bị ghi đè (bài học P1.2: từng bị ghi đè bằng nội dung vendor-siemens — kiểm `name: "vcs"` + diff vs HEAD trống trước khi commit).

**Triển khai P1.4 — KẾT QUẢ (2026-11-25, bản sao `/tmp/vcs-p14`, install thật `--frozen-lockfile`):**

**File (18 file phạm vi + 1 file testkit + 2 file sửa P1.3):** `packages/runtime-iec/src/faults.ts`, `arithmetic.ts`, `intrinsics.ts`, `tagmap.ts`, `interpreter.ts` (~1833 dòng), `softplc.ts` (~700 dòng), `extension.ts`, `index.ts`; test: `arithmetic.test.ts`, `intrinsics.test.ts`, `tagmap.test.ts`, `interpreter.test.ts`, `interpreter-composite.test.ts`, `interpreter-view.test.ts`, `softplc.test.ts`, `softplc-scan.test.ts`, `softplc-snapshot.test.ts`, `ir-testkit.ts` (helper test-only, không export từ index); tích hợp SCL→IR→SoftPlc: `packages/vendor-siemens/src/scl/softplc.test.ts`; sửa P1.3: `packages/vendor-siemens/src/scl/typecheck.ts` (`resolveDb` — xem bug 11) + `packages/runtime-iec/src/ir.ts` (`IrObBinding.phaseMs?`); docs: `docs/semantics.md` §15, `docs/STATE.md` §19 (mục này), `docs/open-questions.md` (OQ-130…160 đóng, OQ-145 bổ sung, OQ-161 mới).

**Test: 256 mới, tổng 1566/1566 (59 file)** — vượt mục tiêu ≥ 100 mới / ≥ 1410 tổng. Chi tiết: arithmetic 26, intrinsics 12, tagmap 19, interpreter 20, interpreter-composite 24, interpreter-view 27, softplc 26, softplc-scan 56, softplc-snapshot 19, vendor-siemens softplc 22 (+45 test khác đã có ở các file này từ trước — tổng mới ròng 256).

**Gate (chạy thật trên `/tmp/vcs-p14`):** lint 0; typecheck 0; depcheck sạch (105 module, 190 dep, no violations); test 1566/1566 (59 file), exit 0 (coverage runtime-iec ≥ 85% — interpreter 85.36% dòng, softplc 86.49%, arithmetic/faults/intrinsics 100%, tagmap 91.89%, memory 98.46%); test:e2e 5/5 (12,1 s); review:cheats SẠCH; docs:diagnostics --check khớp (42 mã); build OK (3 task, 3,582 s); bench guard M0: TagDB 4/4 PASS (set/get 47.306.848 ops/s; flush 5000 tag/0 đổi 0,39 µs; flush 1000 đổi + 1 sub 0,084 ms; heap −0,05 MB), orchestrator 458.835 bước/s PASS (≥ 100.000); probe lint Date.now trong `packages/runtime-iec/src/`: thêm file scratch `__probe-date-now.ts` → `pnpm lint` exit 1 (`no-restricted-properties`), đã xóa file probe. `pnpm-lock.yaml` **không đổi**; root `package.json` không bị ghi đè (kiểm trước khi commit).

**Smoke bench 200 FB_Motor (không ngưỡng, không gate — plan §19):** 2000 scan, FB latch iStart/iStop → qRun, 200 DB riêng: **519 scan/s** (3,86 s) và **533 scan/s** (3,75 s) — 2 lần, ổn định ~520–535, **dưới mục tiêu P1.7 ≥ 1000 scan/s** (~1,9 ms/scan, ~9,6 µs/FB call). Đây là số đo thật, không phải gate P1.4; tối ưu + bench chính thức là P1.7. SUY ĐOÁN nguyên nhân: cấp phát Frame/Ref mỗi lần gọi + đi qua viewFieldRef mỗi lần truy cập field — cách kiểm: profile ở P1.7 trước khi tối ưu.

**Bug thật đã tìm và sửa trong triển khai (12):** (1) `roundHalfEven(-3.5)` sai (−2 thay vì −4; `Math.round` làm tròn .5 về +∞, r lẻ → số chẵn gần nhất là `r−1`). (2) `parsePlcRef` nhận nhầm tag `DB1_VAL` thành ref DB (check `startsWith('DB')` trước tra map) — sửa tra map trước. (3) `DbStore` constructor 2 đối số `(dbNumber, sizeBytes)`, code gọi 1 đối số. (4) `compileSclProgram` không sinh `cycleMs` → cyclic mặc định 100 ms (bổ sung OQ-145). (5) testkit `abs`/`absDb` hardcode `width: 8` — sai cho Int/DInt/LReal (đã sửa theo `widthFor`). (6) `dbForFb` truyền `FieldType` dạng string trần → rơi nhánh struct, crash `fields is not iterable` (đã bọc `{kind:'elem', type}`). (7) `SoftPlc.init` không `async` → throw đồng bộ, test `.rejects` không bắt được; đã đổi `async` rồi REVERT về sync vì lint `require-await` (test đổi sang expect sync). (8) testkit `runSteps` luôn bắt đầu T=0 → lần gọi thứ 2 bị "T đi ngược" (thêm tham số `startT`). (9) `SCAN_OVERRUN`/`CYCLE_OVERRUN` đếm sai: `FaultCollector.record` chỉ +1/lần gọi → thêm `count?: number`, SCAN_OVERRUN truyền số scan bị cắt, CYCLE_OVERRUN truyền số kỳ trễ. (10) `IrObBinding` không có phase — plan bảng C cần → thêm `phaseMs?: number` (mặc định 0) vào `ir.ts`. (11) **BUG P1.3 THẬT — layout DB instance FB sai spec:** `resolveDb` (typecheck.ts) chỉ lấy `iface.static` + prefix 4 byte, trong khi M1 §3.5 + OQ-125 + semantics §14 đều nói layout = `VAR_INPUT + VAR_OUTPUT + VAR_IN_OUT` (slot 4 byte nội bộ, không lộ) + `VAR(static)`; hệ quả: interpreter throw "không tìm thấy field 'iStart'" với mọi IR do compiler sinh, OB không đọc được `"DB".qRun` (T005). Đã sửa `resolveDb` + cập nhật 2 test ghim layout cũ với kỳ vọng tính tay mới (FB_S: fields [['i',0,1],['st',2,2],['b',4,1]], size 6; FB_T có IN_OUT: [['a',0,1],['q',0,1],['st',6,2]], size 8, `io` không trong fields, `"DB_T".io` → T005); đồng bộ `dbForFb` trong testkit. Sau sửa: FB_Motor SCL latch compile + chạy 4 scan đúng; toàn suite 1566/1566. (12) **BUG THẬT — `compositeRef` nhánh struct:** `field()` luôn đệ quy `compositeRef(subField.type, …)` nên truy cập member scalar của struct TEMP (`#u.speed`, speed: Int) ném "compositeRef chỉ dùng cho mảng/struct" ngay lúc compile — nhánh array xử lý scalar đúng, chỉ nhánh struct sai. Đã sửa: tách `getParent`/`getSub`/`setSub`; field scalar → `baseRef`, field composite → đệ quy.

**Sửa kỳ vọng test (không phải bug code, có lý do):** test C-phase: 7 bước chỉ tới scan t=120, cần 14 bước (clock 0→140, period 20) mới tới scan t=140; test `write %I`: latch ghi đè PII từ TagDB ở scan kế nên Q=FALSE sau scan 1 rồi TRUE khi TagDB IN_A=TRUE; test `memM: [0,0]` đúng độ dài thật (MW0 = 2 byte) nên đổi thành `[0]`; test F6: trace ghi từng scan, so faults sau 2 lần chạy 3 scan với nhau; FaultCollector gom theo code+block+src nên 2 lần ARRAY_RANGE OOB → 1 entry count 2; WHILE điều kiện Int: `condFn(frame) === true` nên body bị bỏ qua, không throw (typecheck P1.3 đã chặn non-Bool); `irTypeSize(MOTOR)` = 4 theo §3.4 rule 6; `resolveInstance` dbField chưa nạp throw lúc CHẠY block, không phải lúc dựng Interpreter; `convertChecked('Int','Time',5)` KHÔNG throw — `Time` là đích số hợp lệ (INT_RANGES gồm Time, min 0, max +Inf); `sizeOf('Nope')` crash `TYPE_INFO[type] undefined` trước khi tới nhánh "không có kích thước" — nhánh đó trong `memory.ts#sizeOf` là **dead code** (chỉ `String` cho `undefined`, nhưng đã bị chặn ở trên), chỉ còn dòng 152 chưa cover (memory 98.46%); `intBinary`/`shiftOp` nhận op trước type (`intBinary('add','Real',…)`), không phải type trước.

**Lệch plan (12, đã ghi ở trên + trong báo cáo):** (1) test runtime-iec KHÔNG import được `compileSclProgram` (dep-cruiser cấm runtime-iec → vendor-siemens) — test runtime-iec dựng IR tay qua `ir-testkit.ts`; pipeline thật SCL→IR→SoftPlc ở `vendor-siemens/src/scl/softplc.test.ts`; F8 dùng `createSimulation` trực tiếp (không phải `makeSim` — test-utils cũng không import được từ runtime-iec). (2) Frame thêm `composite: Map<string, LocalValue>` cho biến local mảng/struct; Ref thêm `elem`/`field` tùy chọn. (3) CEIL/FLOOR registry trả số thô, interpreter chuẩn hóa qua `convertChecked`. (4) `convertChecked` kiểm khoảng với mọi chuyển đổi số (OQ-150). (5) FOR BY 0 → cắt bởi LOOP_LIMIT, không special-case. (6) Member sau index sâu hơn 1 cấp + mảng trong mảng → throw ồn ào lúc compile (chưa hỗ trợ). (7) `irTypeToFieldTypeForLayout` đã viết rồi xóa (không cần). (8) Cross-test `parsePlcRef` vs `parseAddress` dời vào file test vendor-siemens (dep-cruiser). (9) `start()` reset `accMs` về 0 cùng rebase lưới; `reset()` về STOP; cyclic không `cycleMs` → 100 ms. (10) `ir-testkit.ts` là helper test-only trong `packages/runtime-iec/src/` (không có tiền lệ shared helper — các package khác dùng `@vcs/test-utils`, runtime-iec không import được). (11) `FaultCollector.record` thêm `count?: number`; `IrObBinding` thêm `phaseMs?`; `resolveDb` sửa theo §3.5 (bug 11); `fbInterfaceStruct` (multi-instance lồng) vẫn layout IN_OUT theo kích thước tự nhiên, không slot 4 byte — **không nhất quán với DB top-level** (OQ-161 mới, mở). (12) `SoftPlc.init` revert về sync (bug 7); `FaultCollector.restore` validate qua type guard `isRuntimeFault`.

**OQ-130…160: đóng (đã áp dụng ở P1.4).** OQ-145 bổ sung: `compileSclProgram` không sinh `cycleMs` → mặc định 100 ms. OQ-161 mới (tier B, mở): layout IN_OUT của multi-instance lồng chưa nhất quán với DB top-level. X-002/S1 vẫn mở, không chặn P1.4 (OQ-152).

**SỰ CỐ `.git` bị xóa (2026-11-25 ~09:00, trong phiên triển khai):** subagent chạy `rsync -a --delete …` không exclude `.git`; nguồn `/tmp/vcs-p14` (từ `git archive`, không có `.git`) nên rsync xóa `~/workspace/vcs/.git`. Chỉ `.git` mất — cây làm việc nguyên vẹn (dry-run rsync không còn diff; manifest hash cây ở `~/workspace/vcs-p14-tree-manifest.sha256`, 248 file). **Không thể commit "feat(m1): P1.4 interpreter + SoftPlc" cho tới khi `.git` được khôi phục** (quyết định của parent: true clone có history, vd máy Windows của owner; KHÔNG re-init mù). Từ nay rsync KHÔNG dùng `--delete` (hoặc luôn `--exclude .git`). Bài học: rsync đích có `.git` thì `--delete` mà không exclude `.git` là lệnh phá hoại.

**Việc tiếp theo:** khôi phục `.git` (parent) → commit duy nhất "feat(m1): P1.4 interpreter + SoftPlc" trên `m1/p1.4-interpreter` (kiểm root `package.json` + lockfile không đổi + `user-chat/` không trong commit) → parent xác minh gate độc lập trên bản sao sạch → PR qua cloud browser → CI xanh → merge → P1.5 plan-first (std blocks).

## 20. Kế hoạch P1.5 — System blocks: R_TRIG/F_TRIG, SR/RS, TON/TOF/TP/TONR, CTU/CTD/CTUD (plan-first, 2026-11-25)

**Điểm xuất phát:** P1.4 **đã merge PR #23** (merge commit `ae0bed3`, develop head `ae0bed3` — xác minh qua MCP read, `merged_at` 2026-11-25T03:56:20Z tức 2026-11-25 10:56 +07; CI 10 checks passed). Tổng test hiện tại **1566**. Diagnostic: **42 mã**. PROMPTS P1.5 nguyên văn: "Làm P1.5 theo AGENTS.md §9 (plan-first). Đọc: … → M1 §9, 12.2. Nhiệm vụ: std blocks: R_TRIG/F_TRIG, SR/RS, TON/TOF/TP/TONR, CTU/CTD/CTUD theo sim time của scan. TRƯỚC KHI CODE: tự tính tay bảng timeline cho mỗi loại timer (gồm PT=0, IN dao động, timer không được gọi vài scan) và counter (R/LD ưu tiên, biên). Dùng làm golden. Gate: ≥ 14 golden timer, ≥ 10 golden counter, property test timer (TON ⇔ IN liên tục ≥ PT)."

**Hiểu biết (tóm tắt):** (1) P1.5 là prompt cuối cùng mở khóa chương trình SCL "thật": từ P1.3 mọi chương trình dùng `TON`/`CTU`/`R_TRIG`/… đều dừng ở compile với SCL-U001 (OQ-111), và IR hợp lệ không bao giờ chứa `callSys` tới std block — P1.5 tháo đúng nút thắt đó ở cả ba tầng: typecheck chấp nhận kiểu + lời gọi, lower sinh `callSys`, interpreter chạy handler. (2) Điểm cắm đã có sẵn từ P1.4, không cần phát minh thêm: IR `callSys {fn, instance?, inArgs, outArgs}` (`ir.ts:184`), `SysCallHandler(instance, inArgs, outArgs, nowMs)` + registry `sysCalls` ở `Interpreter` (`interpreter.ts:86,640`), `callSys` không handler → fault `SYS_UNSUPPORTED` (OQ-143) — P1.5 chỉ việc điền registry và nối dây. (3) Một định nghĩa duy nhất cho mỗi block phải phục vụ cả hai phía: typecheck/lower cần interface (tên + kiểu + tham số bắt buộc) và layout instance DB; handler cần offsets các field (cả ẩn) — nguồn sự thật duy nhất đặt ở `runtime-iec/src/std/defs.ts`, `vendor-siemens` import từ `@vcs/runtime-iec` (rule `vendor-siemens-deps` đã cho phép, P1.3 đã import `ir.ts`/`layout.ts` theo đường này). (4) Timer/counter là trạng thái theo **sim time của scan** (`Interpreter.nowMs`, SoftPlc đặt trước mỗi scan, OQ-130): ET có độ phân giải = chu kỳ scan, PT không chia hết chu kỳ thì Q lật ở scan đầu tiên `elapsed ≥ PT` (bảng B2/B3); timer không được gọi vài scan thì trạng thái đóng băng, lần gọi sau dùng `now − _start` thật nên Q có thể lật ngay (M1 §9.3, bảng D). (5) Instance DB của std block = layout §3.5 (public + ẩn) nhưng chỉ field công khai được đọc/ghi từ SCL — field ẩn (`_start`, `_running`, `_prevIn`, `_accum`, `_m`, `_prevCU`…) chiếm byte trong layout nhưng không truy cập được (`"T1"._start` → T005, OQ-163); tiền lệ đã có ở P1.3: `resolveDb` layout cả slot IN_OUT 4 byte rồi lọc khỏi `IrDb.fields` (OQ-125). (6) Counter chỉ làm biến thể **Int** ở P1.5: spec §9.4 nói "biến thể DInt theo tham số kiểu" nhưng không định nghĩa cú pháp SCL nào để chọn (EBNF §4.2 cũng không có) — làm Int, ghi OQ-168, chờ mẫu TIA/S1. (7) X-002/S1 vẫn mở và lần này **liên quan trực tiếp** (VERIFY §14 mục 5–9 đều là ngữ nghĩa std block) nhưng vẫn **không chặn** P1.5 (OQ-179, cùng mẫu OQ-152): làm đúng spec §9, các mục VERIFY ghi `UNVERIFIED` ở semantics §16, S1/PLCSIM sau này chỉ nới lỏng qua SCR. (8) OQ-161 (layout IN_OUT multi-instance lồng) **vẫn mở sau P1.5**: P1.5 chạm `fbInterfaceStruct` (thêm trường hợp std) nhưng không quyết câu hỏi IN_OUT lồng — std block không có IN_OUT nên không bị ảnh hưởng; plan ghim hành vi hiện tại bằng test (bảng P) và để OQ-161 mở (OQ-173).

**Phạm vi (PROMPTS P1.5; M1 §9, §12.2–12.3; AMENDMENTS — không có mục mới áp dụng; M1 §17):**

| File | Nội dung |
|---|---|
| `packages/runtime-iec/src/std/defs.ts` | `StdBlockDef` × 11 block (interface + hidden + layout đã tính — bảng O), `STD_BLOCKS`, `getStdBlockDef`, `stdBlockInterface` |
| `packages/runtime-iec/src/std/handlers.ts` | `createStdSysCalls(): Map<string, SysCallHandler>` + 11 handler (§9.1–9.4) |
| `packages/runtime-iec/src/std/index.ts` | Export `std/*` |
| `packages/runtime-iec/src/std/defs.test.ts` | Test defs/layout (bảng O) |
| `packages/runtime-iec/src/std/handlers.test.ts` | Test handler trực tiếp với `DbStore` tay (không qua SoftPlc) |
| `packages/runtime-iec/src/softplc-std.test.ts` | Golden scan (bảng A–N) qua SoftPlc + IR tay (`ir-testkit.ts`) |
| `packages/runtime-iec/src/softplc.ts` | Nối `createStdSysCalls()` mặc định vào `Interpreter` (OQ-170) |
| `packages/runtime-iec/src/ir-testkit.ts` | Helper test-only: dựng std instance DB + node `callSys` (thêm) |
| `packages/runtime-iec/src/ir.ts` | Thêm `hidden?: boolean` vào `IrField` (OQ-163) |
| `packages/runtime-iec/src/index.ts` | Export std defs/handlers |
| `packages/vendor-siemens/src/scl/typecheck.ts` | Chấp nhận kiểu std + DB std + lời gọi std + member public-only (mục 4 thiết kế) |
| `packages/vendor-siemens/src/scl/lower.ts` | Hạ lời gọi std (local `#sT(...)` + global `"T1"(...)`) → `callSys` (mục 5) |
| `packages/vendor-siemens/src/scl/typecheck.test.ts` | Thêm test typecheck std (mục Test) |
| `packages/vendor-siemens/src/scl/lower.test.ts` | Thêm test lower `callSys` (mục Test) |
| `packages/vendor-siemens/src/scl/softplc-std.test.ts` | Pipeline SCL thật → IR → SoftPlc (mục Test, P-S1…P-S8) |
| `docs/semantics.md` | Thêm §16: std blocks, mỗi điểm gắn `VERIFIED`/`UNVERIFIED` (VERIFY §14 mục 5–9) |
| `docs/STATE.md`, `docs/open-questions.md` | Plan này (§20) + OQ-162…181 |

**Thiết kế nhỏ nhất (từng mục — signature chính xác, chỗ KHÔNG làm):**

1. **`std/defs.ts` — một định nghĩa duy nhất cho mỗi block (OQ-162).** Layout tính bằng `layoutStruct` (§3.4) **một lần lúc nạp module** trên danh sách field đầy đủ (public + ẩn, theo thứ tự interface: input + output + static-ẩn); kết quả là bảng offset dùng chung cho typecheck (size + public fields) và handler (mọi offset). Không tính layout lại lúc chạy scan.
```ts
export interface StdFieldDecl { name: string; type: PrimitiveType; hidden?: boolean; init?: number | boolean; }
export interface StdBlockDef {
  name: 'TON' | 'TOF' | 'TP' | 'TONR' | 'CTU' | 'CTD' | 'CTUD' | 'SR' | 'RS' | 'R_TRIG' | 'F_TRIG';
  kind: 'edge' | 'bistable' | 'timer' | 'counter';
  input: StdFieldDecl[]; output: StdFieldDecl[]; hidden: StdFieldDecl[];
  /** Toàn bộ field (input + output + hidden) kèm offset đã tính — bảng O. */
  layout: IrField[]; size: number;
}
export declare const STD_BLOCKS: ReadonlyMap<string, StdBlockDef>;
export function getStdBlockDef(name: string): StdBlockDef | undefined; // name không phân biệt hoa/thường
export function stdBlockInterface(name: string): IrInterface | undefined; // input/output/temp rỗng, R/LD mang init=false
```
Định nghĩa interface (theo M1 §9; `init: false` = tham số tùy chọn theo luật `hasInit` sẵn có của `checkCallArgs` — OQ-181):
| Block | Input (bắt buộc, trừ ghi chú) | Output | Hidden |
|---|---|---|---|
| R_TRIG | `CLK: Bool` | `Q: Bool` | `_m: Bool` |
| F_TRIG | `CLK: Bool` | `Q: Bool` | `_m: Bool` |
| SR | `S1: Bool`, `R: Bool` | `Q1: Bool` | — |
| RS | `S: Bool`, `R1: Bool` | `Q1: Bool` | — |
| TON | `IN: Bool`, `PT: Time` | `Q: Bool`, `ET: Time` | `_start: DInt`, `_running: Bool`, `_prevIn: Bool` |
| TOF | `IN: Bool`, `PT: Time` | `Q: Bool`, `ET: Time` | `_start: DInt`, `_running: Bool`, `_prevIn: Bool` |
| TP | `IN: Bool`, `PT: Time` | `Q: Bool`, `ET: Time` | `_start: DInt`, `_running: Bool`, `_prevIn: Bool` |
| TONR | `IN: Bool`, `R: Bool` (tùy chọn), `PT: Time` | `Q: Bool`, `ET: Time` | `_start: DInt`, `_running: Bool`, `_prevIn: Bool`, `_accum: DInt` |
| CTU | `CU: Bool`, `R: Bool` (tùy chọn), `PV: Int` | `QU: Bool`, `CV: Int` | `_prevCU: Bool` |
| CTD | `CD: Bool`, `LD: Bool` (tùy chọn), `PV: Int` | `QD: Bool`, `CV: Int` | `_prevCD: Bool` |
| CTUD | `CU: Bool`, `CD: Bool`, `R: Bool` (tùy chọn), `LD: Bool` (tùy chọn), `PV: Int` | `QU: Bool`, `QD: Bool`, `CV: Int` | `_prevCU: Bool`, `_prevCD: Bool` |
Quy tắc ghim: `_prevIn` có mặt ở cả 4 timer dù TON/TONR không đọc nó — thống nhất một bộ hidden theo dòng "Nội bộ: `_start`, `_running`, `_prevIn`" ở M1 §9.3, và nhờ Bool packing nó **không tốn thêm byte** nào (chung byte 16 với `_running`, bảng O); TONR thêm `_accum`. Counter **chỉ Int** (OQ-168 — không có biến thể DInt ở P1.5). Không có block nào có IN_OUT.

2. **`std/handlers.ts` — 11 handler thuần theo `SysCallHandler` (P1.4).** Mỗi handler nhận `instance: DbView | undefined` (undefined → throw `Error` ồn ào — typecheck bảo đảm mọi lời gọi std đều có instance, tới đây mà thiếu là lỗi nội bộ), đọc inArgs đã tính sẵn, đọc/ghi field qua `instance.store` + offset trong `def.layout` + `instance.base` (không qua `instance.fields` — field ẩn không có trong đó), ghi output ra DB trước rồi ghi tiếp các out-arg `Ref` nếu có (OQ-175). Không cấp phát ngoài việc đọc/ghi trực tiếp (không `Map`, không mảng mới trong handler — Map inArgs/outArgs do closure `callSys` của P1.4 cấp phát, xem Rủi ro (3)). `nowMs` = sim ms của scan hiện tại (SoftPlc đặt `interpreter.nowMs` trước mỗi scan, OQ-130). `PT` hiệu dụng `PT' = max(PT, 0)` (OQ-172 — PT âm xử như 0, ET không bao giờ âm).
```ts
export function createStdSysCalls(): Map<string, SysCallHandler>; // đủ 11 tên, key hoa ('TON', …)
```
Ngữ nghĩa từng handler (M1 §9; `elapsed = nowMs − _start`, mọi phép tính Time là số nguyên ms):
- **R_TRIG:** `Q = CLK AND NOT _m; _m = CLK` (đọc CLK từ inArgs; `_m` khởi tạo false ở DB init — OQ-164).
- **F_TRIG:** `Q = NOT CLK AND _m; _m = CLK`.
- **SR:** `Q1 = S1 OR (Q1 AND NOT R)` (đọc Q1 cũ từ DB, ghi lại — không hidden).
- **RS:** `Q1 = NOT R1 AND (S OR Q1)`.
- **TON:** `PT' ≤ 0` → `Q = IN; ET = 0; _running = false` (không chạm `_start`). Ngược lại: `IN` false → `Q=false; ET=0; _running=false`. `IN` true và `_running` false → `_start=now; _running=true`. `_running` → `ET=min(now−_start, PT'); Q=(now−_start) ≥ PT'`.
- **TOF:** `IN` true → `Q=true; ET=0; _running=false`. `IN` false và `_prevIn` true → `_start=now; _running=true`. `_running` → `ET=min(now−_start, PT'); nếu (now−_start) ≥ PT' thì Q=false; _running=false` (ET giữ = PT' cho tới khi IN lên lại). Cuối mọi lần gọi: `_prevIn = IN`. `PT' ≤ 0`: cạnh xuống → Q=false ngay trong scan đó, ET=0 (cùng công thức với PT'=0).
- **TP:** cạnh lên (`IN` true và `_prevIn` false) và `_running` false → `_start=now; _running=true`. `_running` → `ET=min(now−_start, PT'); Q=(now−_start) < PT'`; khi `(now−_start) ≥ PT'` → `_running=false` (Q=false). Không `_running` và `IN` false → `ET=0` (xung đã kết thúc + IN false — OQ-165: khi xung kết thúc mà IN vẫn true thì ET giữ = PT', Q=false, không kích lại cho tới khi IN xuống rồi lên). Cuối mọi lần gọi: `_prevIn = IN`. `PT' ≤ 0`: cạnh lên → Q=false ngay (xung độ dài 0), ET=0.
- **TONR:** `R` true → `ET=0; Q=false; _accum=0; _running=false` (R thắng IN cùng scan — OQ-166). Ngược lại: `IN` true và `_running` false → `_start=now; _running=true`; `IN` true → `ET=_accum+(now−_start); Q=ET ≥ PT'`; `IN` false và `_running` → `_accum=_accum+(now−_start); _running=false; ET=_accum; Q=ET ≥ PT'`. `PT' ≤ 0` → `Q=IN; ET=0; _accum=0; _running=false` (OQ-166).
- **CTU:** `R` true → `CV=0`. Ngược lại: cạnh lên CU (`CU` true và `_prevCU` false): nếu `CV < 32767` thì `CV+=1`. `QU = CV ≥ PV`. Cuối mọi lần gọi: `_prevCU = CU`. (R thắng đếm cùng scan; kẹp max, không wrap, không fault — OQ-167/177.)
- **CTD:** `LD` true → `CV=PV`. Ngược lại: cạnh lên CD: nếu `CV > −32768` thì `CV−=1`. `QD = CV ≤ 0`. Cuối: `_prevCD = CD`. (LD thắng đếm cùng scan.)
- **CTUD:** `R` true → `CV=0`. Ngược lại `LD` true → `CV=PV`. Ngược lại: cạnh lên CU → nếu `CV < 32767` thì `CV+=1`; cạnh lên CD → nếu `CV > −32768` thì `CV−=1` (cả hai cùng cạnh → tăng rồi giảm = giữ nguyên — OQ-167). `QU = CV ≥ PV; QD = CV ≤ 0`. Cuối: `_prevCU = CU; _prevCD = CD`. Thứ tự ưu tiên: **R > LD > đếm**.

3. **Nối dây ở `SoftPlc` (OQ-170).** `SoftPlc` giữ một `#sysCalls = createStdSysCalls()` duy nhất và truyền vào **cả hai** chỗ dựng `Interpreter` (field initializer `softplc.ts:273` + `load()` `softplc.ts:745` — P1.4 cả hai đều không truyền `sysCalls`). `SoftPlcConfig` thêm `sysCalls?: Map<string, SysCallHandler>` tùy chọn: nếu caller truyền thì **thay thế** map mặc định (điểm nối cho test + cho P5 adapter ngoài nếu cần); không truyền → std đầy đủ. `Interpreter` không đổi (opts.sysCalls rỗng vẫn = không handler → SYS_UNSUPPORTED, giữ nguyên để test đường fault OQ-143).

4. **Typecheck (`vendor-siemens/src/scl/typecheck.ts`) — tháo SCL-U001 đúng 4 chỗ, không viết lại checker:**
   - `resolveTypeNode` (`named`): tên thuộc `SYSTEM_FB_NAMES` → trả `{ type: { kind: 'struct', fields: def.layout }, fbType: name }` (struct layout **đầy đủ gồm hidden** — dùng cho layout lồng, mục 6) thay vì U001 (dòng ~848). Kiểu std chỉ chấp nhận ở **VAR (static) + DATA_BLOCK**; ở VAR_TEMP → T004 (TEMP reset mỗi lần gọi nên timer/counter vô nghĩa — lỗi ồn ào thay vì chạy sai im lặng), ở vị trí kiểu khác (FC return, phần tử mảng, VAR_INPUT của FB người dùng) → T004 (OQ-171).
   - `resolveDb`: `block.fbName` thuộc `SYSTEM_FB_NAMES` → không gọi `findBlock` (sẽ T001 sai); dựng `IrDb` từ def: layout trên toàn bộ field (public + hidden) qua `layoutIrFields`, `fields` = chỉ field public (lọc hidden như tiền lệ lọc IN_OUT ở OQ-125), `size` = `laid.size` (gồm hidden), `fbName` = tên std (giữ nguyên — lower phân biệt bằng `SYSTEM_FB_NAMES`). DB STRUCT thường vẫn từ chối instance FB (quy tắc cũ, không đổi).
   - Lời gọi: đường local (`#sT(...)`, ~2147) và global (`"T1"(...)`, ~2205) — khi `sym.fbType` / `db.fbName` là tên std: `iface = stdBlockInterface(name)`, `checkCallArgs({ kind: 'FB', name, iface }, …)` **tái dùng nguyên xi** (luật `hasInit` sẵn có → R/LD tùy chọn, các input khác bắt buộc; namedOut `=>` cho phép vì kind 'FB' không rơi nhánh OQ-127 của FC; positional → T004 như FB thường, OQ-100). **Không** `recordEdge` cho lời gọi std (std là lá, không đệ quy — `callSys` không có trong call graph, xem comment ~2307). Lời gọi tên std **không có instance** (ident trần `TON(...)`, ~1518/~2261) → vẫn U001? Không — đổi thành T004 "gọi system block cần instance (#tOn hoặc \"T1\")" (cùng thông điệp như FB thường, ~2229) vì đây là lỗi dùng sai, không phải "chưa hỗ trợ". Lời gọi std trong **biểu thức** (`TON(...)` ở `checkCallExpr`, ~1518) → T004 (statement-only, OQ-175; lower không có đường callSys trong biểu thức).
   - Member: `"T1".Q` / `#sT.ET` / `"C1".CV` phân giải qua field public của def; truy cập field ẩn (`"T1"._start`, `#sT._prevIn`) → **SCL-T005** "không tìm thấy field" (nhờ `IrField.hidden`, OQ-163 — kiểm tra ở mọi cấp, cả lồng trong struct cha). Đọc output std qua DB field là đường chính để quan sát Q/ET/QU/CV trong OB (không cần out-arg).
   - `lookupInterface(name)`: tên std → trả `stdBlockInterface(name)` (dùng chung cho local/global/ctx; không duplicate bảng interface ở vendor-siemens — OQ-162).

5. **Lower (`vendor-siemens/src/scl/lower.ts`) — sinh `callSys`, không đổi `callFb`/`callFc`:**
   - `lowerCallStmt` nhánh local (`#sT(...)`, ~580): nếu `sym.fbType` thuộc `SYSTEM_FB_NAMES` → `{ op: 'callSys', fn: fbType, instance: { k: 'local', name }, inArgs, outArgs }` (tách args bằng `lowerFbArgs` hiện có với iface std — inArgs `:=`, outArgs `=>`; inoutArgs gặp phải → throw nội bộ vì typecheck đã chặn T004).
   - Nhánh global (`"T1"(...)`, ~600): nếu `db.fbName` thuộc `SYSTEM_FB_NAMES` → `{ op: 'callSys', fn: db.fbName, instance: { k: 'dbField', db: callee.name, path: [] }, inArgs, outArgs }`. Các nhánh còn lại không đổi. `callSys` không có trong call graph / không sinh cạnh S020 (đã đúng từ P1.3).
   - `ir.ts`: `IrField` thêm `hidden?: boolean` (tùy chọn, JSON-serializable; chỉ field ẩn của std mới đặt). Không đổi shape `callSys` (đã đủ: fn/instance/inArgs/outArgs). **Ràng buộc:** golden IR JSON hiện có không đổi (không field nào cũ có `hidden`; `irToJson` chỉ thêm key khi field có giá trị — kiểm bằng diff trước khi commit).

6. **Multi-instance + OQ-161 (OQ-173).** FB con kiểu std trong `VAR` (static) của FB cha: `fbInterfaceStruct` đã nối `iface.static` vào layout cha — field kiểu std mang struct layout đầy đủ (public + hidden) nên vùng con có đúng size/offset (bảng P); lời gọi `#tOn(...)` trong cha resolve instance qua `frame.instance` + path như FB con thường (P1.4 `resolveInstance`/`walkView` đã hỗ trợ struct lồng). **OQ-161 vẫn mở:** nó hỏi về IN_OUT của FB *người dùng* lồng (slot 4 byte hay kích thước tự nhiên) — P1.5 không đụng tới (std không có IN_OUT); plan ghim hành vi hiện tại (IN_OUT lồng = kích thước tự nhiên, bảng P: `sub.io` Int @34, tổng size 38; nếu OQ-161 sau này quyết slot 4 byte thì bảng P đổi thành 40 kèm SCR) và **không** coi đó là quyết định OQ-161.

7. **Snapshot/restore (OQ-180): không thêm code.** Trạng thái std (kể cả hidden) nằm trong byte của instance DB → `snapshot()`/`restore()` hiện có đã bao trọn; timer sau restore tiếp tục với `_start`/`_accum` đã lưu và đồng hồ đã restore nên `elapsed` nhất quán (không trôi). Một golden ghim: snapshot giữa TON đang chạy → chạy 3 scan → restore → chạy 3 scan → trace Q/ET/scanCount giống hệt.

8. **`docs/semantics.md` §16** — std blocks: mỗi khối ghi ngữ nghĩa + `VERIFIED`/`UNVERIFIED`; các mục VERIFY §14.5 (TON PT=0/dao động/không gọi), §14.6 (TP IN giữ), §14.7 (TOF retrigger), §14.8 (counter biên/ưu tiên), §14.9 (R_TRIG scan đầu) ghi `UNVERIFIED` chờ PLCSIM/S1; OQ-162…181 dẫn chiếu. OQ-111 (U001) đóng ở P1.5 (đã áp dụng); `semantics.md` dòng OQ-111 cập nhật "đã hỗ trợ từ P1.5".

**Đã loại:** (1) Biến thể counter DInt (OQ-168). (2) Tối ưu cấp phát `callSys` (xem Rủi ro (3) — P1.7). (3) Golden runner YAML + port ví dụ §12.1 `ton_basic_3s` sang YAML (P1.7; P1.5 dùng bảng TS + `expectedFrom: 'spec'`, OQ-174). (4) LAD (P1.6). (5) Demo `motor-interlock` / CLI / Watch / bench M1 §12.4 (P1.7). (6) Mã diagnostic mới — std dùng mã sẵn có (T004/T005/U001 đã đổi vai trò, SYS_UNSUPPORTED đã có); `docs/diagnostics.md` **không đổi** (42 mã, `--check` khớp). (7) ADR mới — std blocks là thực thi spec §9, không phải quyết định kiến trúc mới. (8) Sửa EBNF §4.2 / M1 §9. (9) Đổi `.dependency-cruiser.cjs` / `eslint.config.js` / `vitest.config.ts` / `packages/kernel` / `packages/schemas` / `apps/*` / `examples/` — không cần (rule dep đã cho phép vendor-siemens → runtime-iec; lint CORE_FILES đã bao runtime-iec; ngưỡng coverage 85 đã có cho cả hai package).

**Bảng tính tay (tự tính, không sao chép từ implementation — dùng làm golden):**

Quy ước chung: `scanPeriodMs = stepMs` (mỗi step = đúng 1 scan); scan tại `t = period, 2·period, …` (OQ-130 — scan đầu tại `t = period`, không phải 0). Cột input = giá trị tag trước step tạo ra scan đó (đặt qua TagDB/`write` trước step); cột output = giá trị sau scan đó (đọc qua `read("T1".Q)` / `read("T1".ET)` / …). Timer: period 100. Edge/bistable/counter: period 10. `ET`/`PT` tính bằng ms nguyên.

**Bảng A — TON cơ bản (PT=3000):** OB1: `"T1"(IN := %M0.0, PT := T#3s);` (đọc Q/ET qua `"T1".Q` / `"T1".ET`).

| Scan t | %M0.0 (IN) | ET | Q | Ghi chú |
|---|---|---|---|---|
| 100 | FALSE | 0 | FALSE | chưa lên |
| 200 | TRUE | 0 | FALSE | cạnh lên: `_start=200` |
| 300 | TRUE | 100 | FALSE | |
| 1100 | TRUE | 900 | FALSE | |
| 3100 | TRUE | 2900 | FALSE | |
| 3200 | TRUE | 3000 | TRUE | `elapsed=3000 ≥ PT` |
| 3300 | TRUE | 3000 | TRUE | ET kẹp ở PT |
| 3400 | FALSE | 0 | FALSE | IN xuống → reset |

**Bảng B — TON PT biên:**
| # | PT | Diễn biến | Kỳ vọng |
|---|---|---|---|
| B1 | `T#0s` | t=100 IN=F; t=200 IN=T; t=300 IN=T; t=400 IN=F | (F,0,F) → (T,0,T) → (T,0,T) → (F,0,F): `Q=IN` ngay, ET=0 |
| B2 | `T#50ms` (không chia hết chu kỳ 100) | t=100 IN=F; t=200 IN=T (cạnh lên); t=300 IN=T | (F,0,F) → (T,0,F) → (T,50,T): Q lật ở scan đầu `elapsed ≥ PT`, ET kẹp 50 |
| B3 | `T#250ms` | t=200 IN=T; t=300; t=400; t=500 | ET 0 → 100 → 200 → 250; Q F,F,F,T (`elapsed=300 ≥ 250` ở t=500) |

**Bảng C — TON IN dao động (PT=1000):** IN: TRUE t=200, FALSE t=500, TRUE t=700.

| Scan t | IN | ET | Q | Ghi chú |
|---|---|---|---|---|
| 200 | TRUE | 0 | FALSE | cạnh lên `_start=200` |
| 400 | TRUE | 200 | FALSE | |
| 500 | FALSE | 0 | FALSE | IN xuống → reset, đếm lại từ đầu |
| 700 | TRUE | 0 | FALSE | cạnh lên `_start=700` |
| 1600 | TRUE | 900 | FALSE | |
| 1700 | TRUE | 1000 | TRUE | `elapsed=1000 ≥ PT` |

**Bảng D — TON không được gọi vài scan (PT=2000):** OB1: `IF %M0.1 THEN "T1"(IN := %M0.0, PT := T#2s); END_IF;` (%M1.0 := "T1".Q ngoài IF). %M0.0=TRUE từ t=200; %M0.1=TRUE trừ các scan 300…1500 (FALSE).

| Scan t | Gọi? | ET | Q | Ghi chú |
|---|---|---|---|---|
| 200 | có | 0 | FALSE | cạnh lên `_start=200` |
| 300…1500 | không | 0 | FALSE | đóng băng ở giá trị lần gọi cuối (ET=0) |
| 1600 | có | 1400 | FALSE | "nhảy": `1600−200=1400` (timestamp, không phải 100) |
| 2200 | có | 2000 | TRUE | `elapsed=2000 ≥ PT` |

**Bảng E — TOF cơ bản (PT=2000):** IN TRUE từ đầu, FALSE từ t=500.

| Scan t | IN | ET | Q | Ghi chú |
|---|---|---|---|---|
| 100 | TRUE | 0 | TRUE | IN true → Q=true, ET=0 |
| 500 | FALSE | 0 | TRUE | cạnh xuống: `_start=500` |
| 1500 | FALSE | 1000 | TRUE | đang đếm xuống |
| 2400 | FALSE | 1900 | TRUE | |
| 2500 | FALSE | 2000 | FALSE | `elapsed=2000 ≥ PT` → Q=false, ET giữ 2000 |
| 2600 | FALSE | 2000 | FALSE | ET giữ = PT cho tới khi IN lên lại |
| 3000 | TRUE | 0 | TRUE | IN lên → Q=true, ET=0 |

**Bảng F — TOF retrigger (PT=2000):** IN: TRUE, FALSE t=500, TRUE t=1500 (đang đếm), FALSE t=2000.

| Scan t | IN | ET | Q | Ghi chú |
|---|---|---|---|---|
| 500 | FALSE | 0 | TRUE | cạnh xuống `_start=500` |
| 1400 | FALSE | 900 | TRUE | |
| 1500 | TRUE | 0 | TRUE | IN lên giữa chừng → hủy đếm, ET=0 |
| 2000 | FALSE | 0 | TRUE | cạnh xuống mới `_start=2000` |
| 4000 | FALSE | 2000 | FALSE | đếm mới đủ PT |

**Bảng G — TP cơ bản (PT=1000):** IN TRUE t=200, giữ TRUE, FALSE t=1500, TRUE t=1600.

| Scan t | IN | ET | Q | Ghi chú |
|---|---|---|---|---|
| 200 | TRUE | 0 | TRUE | cạnh lên `_start=200` |
| 1100 | TRUE | 900 | TRUE | |
| 1200 | TRUE | 1000 | FALSE | `elapsed=1000` → hết xung, `_running=false` |
| 1300 | TRUE | 1000 | FALSE | IN vẫn true: **không** kích lại, ET giữ 1000 (OQ-165) |
| 1500 | FALSE | 0 | FALSE | xung đã hết + IN false → ET=0 |
| 1600 | TRUE | 0 | TRUE | cạnh lên mới → xung mới |
| 2600 | TRUE | 1000 | FALSE | hết xung thứ hai |

**Bảng H — TP cạnh lên trong lúc phát xung bị bỏ qua (PT=1000):** IN TRUE t=200, FALSE t=400, TRUE t=600.
| Scan t | IN | ET | Q | Ghi chú |
|---|---|---|---|---|
| 200 | TRUE | 0 | TRUE | cạnh lên `_start=200` |
| 400 | FALSE | 200 | TRUE | xung vẫn chạy dù IN đã xuống |
| 600 | TRUE | 400 | TRUE | cạnh lên trong xung → bỏ qua, `_start` vẫn 200 |
| 1200 | TRUE | 1000 | FALSE | xung kết thúc đúng t=1200 (không phải 1600) — chứng minh không retrigger |
Biến thể H2 (IN xuống t=400 và giữ FALSE): t=1200 → Q=FALSE, **ET=0** (xung kết thúc + IN false → ET=0, khác H1 giữ 1000).

**Bảng I — TONR (PT=1000):** cột (IN, R, ET, Q).
| Scan t | IN | R | ET | Q | Ghi chú |
|---|---|---|---|---|---|
| 200 | TRUE | FALSE | 0 | FALSE | cạnh lên `_start=200` |
| 600 | TRUE | FALSE | 400 | FALSE | |
| 700 | FALSE | FALSE | 500 | FALSE | IN xuống: `_accum=500`, `_running=false` |
| 1200 | TRUE | FALSE | 500 | FALSE | cạnh lên `_start=1200`, ET=`_accum+0` |
| 1700 | TRUE | FALSE | 1000 | TRUE | `500+500 ≥ PT` |
| 2000 | TRUE | TRUE | 0 | FALSE | R thắng IN: ET=0, `_accum=0` |
| 2100 | TRUE | FALSE | 0 | FALSE | cạnh lên lại sau reset |
Biến thể I3 (TONR PT=0): (IN=T → Q=TRUE, ET=0), (IN=F → Q=FALSE, ET=0), `_accum` giữ 0 suốt (OQ-166).

**Bảng J — R_TRIG / F_TRIG (period 10):** CLK: F,F,T,T,F,T,F ở t=10…70.

| Scan t | CLK | R_TRIG Q | F_TRIG Q | Ghi chú |
|---|---|---|---|---|
| 10 | FALSE | FALSE | FALSE | `_m=false` |
| 20 | FALSE | FALSE | FALSE | |
| 30 | TRUE | TRUE | FALSE | R: cạnh lên; F: `NOT CLK` |
| 40 | TRUE | FALSE | FALSE | |
| 50 | FALSE | FALSE | TRUE | F: cạnh xuống |
| 60 | TRUE | TRUE | FALSE | |
| 70 | FALSE | FALSE | TRUE | |
J3 (scan đầu sau load, CLK=TRUE ở t=10): R_TRIG Q=**TRUE** (`_m` khởi tạo false), F_TRIG Q=**FALSE**. J5 (STOP→RUN giữ `_m`): chạy t=10 CLK=TRUE → `_m=TRUE`; `stop()`; `start()`; scan CLK=TRUE → R_TRIG Q=**FALSE** (OQ-164, VERIFY §14.9).

**Bảng K — SR / RS (period 10):**
| Scan t | SR (S1,R) → Q1 | RS (S,R1) → Q1 | Ghi chú |
|---|---|---|---|
| 10 | (0,0) → 0 | (0,0) → 0 | Q1 init 0 |
| 20 | (1,0) → 1 | (1,0) → 1 | set |
| 30 | (0,0) → 1 | (0,0) → 1 | giữ |
| 40 | (0,1) → 0 | (0,1) → 0 | reset |
| 50 | (1,1) → **1** | (1,1) → **0** | cả hai true: SR set-dominant, RS reset-dominant |
| 60 | (0,1) → 0 | (1,0) → 1 | |
K3: SR và RS trong cùng OB, cùng cặp (S=1,R=1) một scan → SR Q1=1, RS Q1=0 (đối chiếu dominance trong cùng scan).

**Bảng L — CTU (PV=3, period 10):** cột (CU, R, CV, QU).
| Scan t | CU | R | CV | QU | Ghi chú |
|---|---|---|---|---|---|
| 10 | FALSE | FALSE | 0 | FALSE | |
| 20 | TRUE | FALSE | 1 | FALSE | cạnh lên CU |
| 40 | TRUE | FALSE | 2 | FALSE | cạnh lên lần 2 (CU đã xuống ở t=30) |
| 50 | TRUE | FALSE | 2 | FALSE | CU giữ — không cạnh, không đếm |
| 70 | TRUE | FALSE | 3 | TRUE | `CV ≥ PV` |
| 90 | TRUE | TRUE | 0 | FALSE | R thắng đếm cùng scan |
| 100 | TRUE | FALSE | 0 | FALSE | CU giữ (`_prevCU=TRUE`) — không đếm lại |
| 120 | TRUE | FALSE | 1 | FALSE | cạnh lên mới (CU đã xuống ở t=110) |
L3 (biên max): ghi `"C1".CV := 32767` trước scan, CU cạnh lên → CV giữ **32767** (kẹp, không wrap), QU=TRUE; R=TRUE scan sau → CV=0.

**Bảng M — CTD (PV=3, period 10):** cột (CD, LD, CV, QD).
| Scan t | CD | LD | CV | QD | Ghi chú |
|---|---|---|---|---|---|
| 10 | FALSE | FALSE | 0 | TRUE | `CV ≤ 0` |
| 20 | FALSE | TRUE | 3 | FALSE | LD nạp PV |
| 40 | TRUE | FALSE | 2 | FALSE | cạnh lên CD |
| 70 | TRUE | FALSE | 1 | FALSE | cạnh lên lần 2 |
| 90 | TRUE | FALSE | 0 | TRUE | `CV ≤ 0` |
| 100 | FALSE | TRUE | 3 | FALSE | LD nạp lại |
| 110 | TRUE | TRUE | 3 | FALSE | LD thắng đếm cùng scan (không xuống 2) |
M3 (biên min): ghi `"C1".CV := −32768` trước scan, CD cạnh lên → CV giữ **−32768**, QD=TRUE.

**Bảng N — CTUD (PV=5, period 10):** cột (CU, CD, R, LD, CV, QU, QD).
| Scan t | CU | CD | R | LD | CV | QU | QD | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| 10 | F | F | F | F | 0 | FALSE | TRUE | init |
| 20 | F | F | F | T | 5 | TRUE | FALSE | LD nạp PV |
| 30 | T | F | F | F | 6 | TRUE | FALSE | CU lên |
| 50 | F | T | F | F | 5 | TRUE | FALSE | CD lên |
| 60 | T | T | F | F | 5 | TRUE | FALSE | cả hai cùng cạnh → tăng rồi giảm = giữ nguyên |
| 80 | T | F | T | F | 0 | FALSE | TRUE | R cao nhất (không đếm dù CU lên) |
| 90 | F | F | T | T | 0 | FALSE | TRUE | R thắng LD |
| 100 | F | F | F | T | 5 | TRUE | FALSE | LD (R false) |
| 110 | T | F | F | F | 6 | TRUE | FALSE | CU lên |
N4 (PV=0): CV=0 → QU=**TRUE** (`0 ≥ 0`) và QD=**TRUE** (`0 ≤ 0`) cùng lúc; CU cạnh lên → CV=1, QU=TRUE, QD=FALSE.

**Bảng O — layout instance DB std block (§3.4; Bool gói theo bit, ≥2 byte bắt đầu ở offset chẵn, tổng làm tròn lên chẵn):**

| Block | Fields (offset) | Size |
|---|---|---|
| R_TRIG | `CLK@0.0`, `Q@0.1`, `_m@0.2` | 2 |
| F_TRIG | `CLK@0.0`, `Q@0.1`, `_m@0.2` | 2 |
| SR | `S1@0.0`, `R@0.1`, `Q1@0.2` | 2 |
| RS | `S@0.0`, `R1@0.1`, `Q1@0.2` | 2 |
| TON | `IN@0.0`, `PT@2`, `Q@6.0`, `ET@8`, `_start@12`, `_running@16.0`, `_prevIn@16.1` | 18 |
| TOF | như TON | 18 |
| TP | như TON | 18 |
| TONR | `IN@0.0`, `R@0.1`, `PT@2`, `Q@6.0`, `ET@8`, `_start@12`, `_running@16.0`, `_prevIn@16.1`, `_accum@18` | 22 |
| CTU | `CU@0.0`, `R@0.1`, `PV@2`, `QU@4.0`, `CV@6`, `_prevCU@8.0` | 10 |
| CTD | `CD@0.0`, `LD@0.1`, `PV@2`, `QD@4.0`, `CV@6`, `_prevCD@8.0` | 10 |
| CTUD | `CU@0.0`, `CD@0.1`, `R@0.2`, `LD@0.3`, `PV@2`, `QU@4.0`, `QD@4.1`, `CV@6`, `_prevCU@8.0`, `_prevCD@8.1` | 10 |
Ví dụ tính tay (TON): IN Bool byte 0 bit 0; PT Time (4 byte) cần offset chẵn → 2..5; Q Bool byte 6 bit 0; ET Time → offset chẵn 8..11; `_start` DInt → 12..15; `_running`/`_prevIn` Bool gói chung byte 16 (bit 0/1); tổng 17 byte → làm tròn chẵn = **18**. Nếu `layoutStruct` tính khác bảng này → đó là bug (của layout hoặc của bảng), báo và sửa theo §3.4 — **không** sửa bảng cho khớp code (AGENTS §6).

**Bảng P — multi-instance lồng (OQ-161, ghim hành vi hiện tại):** FB `FB_Motor` (VAR_INPUT `iStart: Bool`; VAR_OUTPUT `qRun: Bool`; VAR `tOn: TON; cCount: CTU; sub: FB_Sub;`) với `FB_Sub` (VAR_INPUT `a: Int`; VAR_OUTPUT `q: Bool`; VAR_IN_OUT `io: Int`; VAR `s: Bool`). Layout DB top-level của `FB_Motor` (resolveDb §3.5: input + output + IN_OUT-slot + static, theo thứ tự khai báo):

| Vùng | Offset tuyệt đối | Ghi chú |
|---|---|---|
| `iStart` | `0.0` | Bool |
| `qRun` | `0.1` | Bool (gói chung byte 0) |
| `tOn` (TON, size 18) | `2..19` | struct bắt đầu ở offset chẵn; trong vùng: `IN@+0.0`, `PT@+2`, `Q@+6.0`, `ET@+8`, `_start@+12`, `_running@+16.0`, `_prevIn@+16.1` |
| `cCount` (CTU, size 10) | `20..29` | trong vùng: `CU@+0.0`, `R@+0.1`, `PV@+2`, `QU@+4.0`, `CV@+6`, `_prevCU@+8.0` |
| `sub` (FB_Sub, size 8) | `30..37` | trong vùng (theo `fbInterfaceStruct` hiện tại — IN_OUT kích thước tự nhiên): `a@+0`, `q@+2.0`, `io@+4`, `s@+6.0` |
| **Tổng size** | **38** | chẵn |
Nếu OQ-161 sau này quyết IN_OUT lồng cũng là slot DInt 4 byte: `sub.io` thành slot `@+4..7`, `s@+8.0`, sub size 10, **tổng 40** — test bảng P lúc đó đổi kỳ vọng kèm SCR (không phải sửa lén).

**Test (mục tiêu: ≥ 80 test mới; tổng ≥ 1646 = 1566 + 80):**

| Nhóm | File | Test mới (tên + kỳ vọng) |
|---|---|---|
| defs/layout (~13) | `packages/runtime-iec/src/std/defs.test.ts` | Bảng O: mỗi block 1 test deep-equal `def.layout` (tên/kiểu/offset/bit/size) + `size` (11 test); `stdBlockInterface('TON')` trả input/output đúng + `R`/`LD` mang `init: false` (1); `getStdBlockDef('nope')` → `undefined` (1) |
| handler unit (~24) | `packages/runtime-iec/src/std/handlers.test.ts` | Gọi handler trực tiếp với `DbStore` tay + `nowMs` cho trước (không qua SoftPlc): TON 4 (cơ bản, PT=0, PT=50 kẹp ET, IN xuống reset), TOF 3 (cơ bản, retrigger, PT=0), TP 3 (cơ bản, cạnh lên trong xung bỏ qua, xung hết + IN false → ET=0), TONR 2 (tích lũy + R reset, PT=0), edge 2 (R_TRIG/F_TRIG pattern 7 scan), bistable 2 (SR/RS truth + cả hai true), CTU 3 (đếm + QU, R thắng đếm, kẹp max), CTD 2 (LD + đếm xuống, kẹp min), CTUD 3 (cả hai cạnh cùng lúc, R>LD, QU/QD) |
| typecheck/lower (~15) | `packages/vendor-siemens/src/scl/typecheck.test.ts` + `lower.test.ts` (thêm) | `VAR sT : TON` chấp nhận (hết U001); `DATA_BLOCK "T1" TON` → IrDb đúng bảng O; thiếu PT → T004; arg không tồn tại → T004; out-arg `Q => %M1.0` chấp nhận; arg IN_OUT cho std → T004; std trong biểu thức → T004; std làm kiểu trả FC → T004; std trong VAR_TEMP → T004; `"T1"._start` → T005; `"T1".Q` kiểu Bool / `"T1".ET` kiểu Time; CTU `PV`/`CV` kiểu Int (không có DInt); CTU không truyền `R` vẫn chấp nhận (init FALSE); lower: `#tOn(...)` → `callSys` local; `"T1"(...)` → `callSys` global |
| golden scan (34) | `packages/runtime-iec/src/softplc-std.test.ts` | **Edge/bistable 8** (§12.2): J1 R_TRIG pattern, J2 F_TRIG pattern, J3 R_TRIG scan đầu CLK=true → Q=true, J4 F_TRIG scan đầu → Q=false, J5 R_TRIG STOP→RUN giữ `_m` → Q=false, K1 SR, K2 RS, K3 SR+RS cùng scan (dominance đối chiếu). **Timer 16** (§12.2 ≥ 14): A1 TON 3s, B1 TON PT=0, B2 TON PT=50, B3 TON PT=250, C1 TON IN dao động, D1 TON không gọi vài scan, E1 TOF cơ bản, E2 TOF PT=0, F1 TOF retrigger, G1 TP cơ bản, G2 TP PT=0, H1 TP cạnh lên trong xung bỏ qua, H2 TP xung hết + IN false → ET=0, I1 TONR tích lũy, I2 TONR R reset, I3 TONR PT=0. **Counter 10** (§12.2): L1 CTU đếm + QU, L2 CTU R ưu tiên + đếm lại, L3 CTU kẹp max, M1 CTD LD + đếm xuống + QD, M2 CTD LD thắng đếm, M3 CTD kẹp min, N1 CTUD đếm lên/xuống, N2 CTUD hai cạnh cùng lúc → giữ, N3 CTUD R>LD, N4 CTUD PV=0 (QU và QD cùng true). Mỗi golden ghi `expectedFrom: 'spec'` trong tên test (OQ-174). |
| pipeline SCL (8) | `packages/vendor-siemens/src/scl/softplc-std.test.ts` | Chương trình SCL thật → `compileSclProgram` → SoftPlc (chứng minh cả ba tầng nối nhau): P-S1 TON (bảng A thu gọn), P-S2 TOF, P-S3 TP, P-S4 TONR, P-S5 R_TRIG + SR trong một OB, P-S6 CTU + CTUD, P-S7 multi-instance (`sT : TON` trong VAR của FB + gọi `#sT(...)`, bảng P thu gọn: `"Motor_DB".tOn.Q` đọc đúng), P-S8 out-arg `=>` (`"T1"(IN := %M0.0, PT := T#1s, Q => %M1.0, ET => %MD4)` với tag `%MD4` kiểu Time trong map test — Q và ET vừa ghi vào DB vừa ra Ref cùng giá trị) |
| property (2) | `packages/runtime-iec/src/softplc-std.test.ts` | TON ⇔ IN liên tục ≥ PT (fast-check, seed cố định, §12.3: chuỗi IN ngẫu nhiên + dt ngẫu nhiên {10, 50, 100} so với mô hình tham chiếu tính thời điểm cạnh lên); counter: chuỗi CU/CD/R/LD ngẫu nhiên → CV luôn trong [min,max] + QU/QD đúng công thức theo CV/PV |
| snapshot (1) | `packages/runtime-iec/src/softplc-std.test.ts` | Snapshot giữa TON đang chạy (ET=1500) → chạy 3 scan → restore → chạy 3 scan → trace Q/ET/scanCount giống hệt (OQ-180) |
Tổng bảng trên = 13+24+15+34+8+2+1 = **97 test mới** (mục tiêu sàn ≥ 80, tổng ≥ 1646). Đối chiếu M1 §12.2 cho phần P1.5: R_TRIG/F_TRIG/SR/RS 8 ✓, timer 16 (≥ 14) ✓, counter 10 ✓. Thứ tự triển khai đề xuất: defs → handlers → SoftPlc wiring → typecheck → lower → semantics §16 (test viết cùng từng bước, golden scan cuối cùng).

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo dep graph (`std/*` ở `runtime-iec`, typecheck/lower ở `vendor-siemens`); `IrField.hidden` là flag tùy chọn; handler đọc/ghi qua def offsets (không qua `instance.fields`); thứ tự triển khai (defs → handlers → wiring → typecheck → lower → semantics §16); test dùng `compileSclProgram` + SoftPlc ở vendor-siemens, IR tay qua `ir-testkit` ở runtime-iec (tiền lệ P1.4). **Tier B (mặc định + ghi OQ):** OQ-162 (một nguồn sự thật defs ở runtime-iec); OQ-163 (hidden trong layout, public-only ở member, flag `hidden`); OQ-164 (R_TRIG `_m` init false ở load/reset, STOP→RUN giữ — VERIFY §14.9); OQ-165 (TP xung hết + IN true: ET giữ PT', không kích lại — VERIFY §14.6); OQ-166 (TONR R thắng IN, PT≤0 → Q=IN/ET=0/`_accum`=0); OQ-167 (counter R > LD > đếm; CU+CD cùng cạnh → giữ nguyên — VERIFY §14.8); OQ-168 (counter chỉ Int, DInt hoãn); OQ-169 (timer không gọi vài scan: timestamp, đóng băng giữa các lần gọi — VERIFY §14.5); OQ-170 (SoftPlc nối std mặc định + `cfg.sysCalls` thay thế); OQ-171 (kiểu std chỉ VAR static + DB; VAR_TEMP/FC return/mảng → T004); OQ-172 (PT hiệu dụng `max(PT,0)`); OQ-173 (multi-instance std theo §3.5; OQ-161 vẫn mở); OQ-174 (golden TS + `expectedFrom: 'spec'`; YAML là P1.7); OQ-175 (out-arg `=>` hỗ trợ; handler ghi DB rồi Ref); OQ-176 (PT tính mỗi lần gọi, đổi giữa chừng áp dụng từ lần gọi sau); OQ-177 (counter kẹp max/min, không wrap/không fault — VERIFY §14.8); OQ-178 (SR/RS Q1 là output field, không hidden; dominance theo công thức); OQ-179 (X-002/S1 không chặn P1.5); OQ-180 (snapshot bao trạng thái std tự động); OQ-181 (R/LD tùy chọn `init: false`, input khác bắt buộc, output tùy chọn). **Tier C (không có mục mới):** không mục nào chặn P1.5 — OQ-105 (X-002/S1) vẫn mở từ P1.2, không chặn (OQ-179 ghi rõ lý do); OQ-161 vẫn mở, không chặn (OQ-173); nếu khi triển khai phát hiện §9 thiếu quy tắc mà chỉ mã thật/PLCSIM mới quyết được → ghi OQ/SCR, không tự nới lỏng.

**Rủi ro + cách kiểm:** (1) Ngữ nghĩa std lệch TIA (VERIFY §14.5–9: TON PT=0/dao động/không gọi, TP kích lại, TOF retrigger, counter biên/ưu tiên, R_TRIG scan đầu) — giảm thiểu: mọi case trên đều có golden ghim lựa chọn spec + ghi `UNVERIFIED` ở semantics §16; xác minh bằng PLCSIM khi có (thí nghiệm M5 §10, P5.9) hoặc mẫu SCL thật (S1); nếu sai thì SCR đổi ngữ nghĩa + sửa golden (test là bằng chứng). (2) Tương tác với lưới scan OQ-130: ET có độ phân giải = chu kỳ scan; PT không chia hết chu kỳ → Q lật ở scan đầu `elapsed ≥ PT` (bảng B2/B3 ghim); nếu TIA tính timer theo thời gian thực bên trong scan thì sai lệch tối đa 1 chu kỳ — ghi `UNVERIFIED`, kiểm bằng PLCSIM. (3) Hiệu năng: closure `callSys` của P1.4 cấp phát 2 `Map` (inArgs/outArgs) **mỗi lần gọi mỗi scan** — với bench P1.7 (200 FB_Motor × 3 timer/edge) là 600 cặp Map/scan cộng thêm; P1.4 smoke đã chỉ ~520 scan/s (dưới mục tiêu P1.7 ≥ 1000 scan/s) **trước** P1.5 — giảm thiểu: P1.5 không tối ưu (ngoài phạm vi), nhưng handler tự thân không cấp phát; đo lại smoke ở P1.7 trước khi tối ưu (vd tái dùng Map hoặc truyền args theo vị trí). (4) OQ-161 lật: nếu IN_OUT lồng quyết slot 4 byte thì bảng P đổi 38 → 40 + sửa `fbInterfaceStruct` — giảm thiểu: test bảng P ghim số hiện tại, đổi kỳ vọng chỉ kèm SCR. (5) Mã thật dùng counter DInt hoặc timer trong VAR_TEMP: P1.5 từ chối ồn ào (T004) — không chạy sai im lặng; nếu S1 cho thấy TIA cho phép thì SCR nới lỏng (OQ-168/OQ-171). (6) `IrField.hidden` là thay đổi IR: golden IR JSON cũ không được đổi (kiểm bằng diff trước commit — mục 5 thiết kế); nếu `irToJson`/test nào assert shape field tuyệt đối thì đó là chỗ phải sửa test có lý do, báo trong triển khai.

**Ngoài phạm vi:** biến thể counter DInt (OQ-168); LAD (P1.6); golden runner YAML + port ví dụ §12.1 `ton_basic_3s` (P1.7); demo `motor-interlock` + CLI `vcs plc run` + Watch + bench M1 §12.4 (P1.7); tối ưu cấp phát `callSys` (P1.7); S7/PLCSIM/SimaticML (M5); sửa EBNF §4.2 / M1 §9; đổi `.dependency-cruiser.cjs` / `eslint.config.js` / `vitest.config.ts` / `packages/kernel` / `packages/schemas` / `apps/*` / `examples/`; ADR mới; mã diagnostic mới (`docs/diagnostics.md` giữ 42 mã); `docs/facts/` mới; P0.9 PWA; script spike S1 (chạy khi có mã thật).

**Gate P1.5 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard M0 (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.5: **≥ 1646** (≥ 80 mới), trong đó golden timer ≥ 14 + counter ≥ 10 (PROMPTS) + edge/bistable 8 (§12.2) + 2 property test fast-check (seed cố định). `pnpm-lock.yaml` **không đổi** (không dependency mới — diff lockfile khác rỗng là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile` (dùng `git archive` để copy, không `cp -r` cả cây kèm `node_modules` — bài học ENOSPC ở P0.8), **rsync về `~/workspace/vcs` sau mỗi bước lớn, KHÔNG dùng `--delete` (hoặc luôn `--exclude .git`) — bài học mất `.git` ở P1.4**. **Cần kiểm lại khi triển khai:** root `package.json` không bị ghi đè (bài học P1.2 — kiểm `name: "vcs"` + diff vs HEAD trống trước khi commit); `user-chat/` không trong commit; golden IR JSON cũ không đổi (mục 5 thiết kế).

**Kết quả triển khai P1.5 (2026-11-25, commit feat(m1) — xem `git log` nhánh `m1/p1.5-std-blocks`):**

- **File:** mới `runtime-iec/src/std/defs.ts` (11 def + `STD_BLOCKS`/`getStdBlockDef`/`stdBlockInterface`, layout qua `layoutStruct` tính 1 lần lúc load module), `runtime-iec/src/std/handlers.ts` (`createStdSysCalls()` + 11 handler, đọc/ghi qua def offsets + `instance.base`, không cấp phát mỗi lần gọi, lookup field giải 1 lần lúc tạo handler), `runtime-iec/src/std/index.ts`, `runtime-iec/src/std/defs.test.ts` (15), `runtime-iec/src/std/handlers.test.ts` (26), `runtime-iec/src/softplc-std.test.ts` (37: 34 golden + 2 property + 1 snapshot), `vendor-siemens/src/scl/softplc-std.test.ts` (8 pipeline P-S1…P-S8); sửa `runtime-iec/src/ir.ts` (`IrField.hidden?`), `runtime-iec/src/index.ts` (export std), `runtime-iec/src/softplc.ts` (`SoftPlcConfig.sysCalls?` + nối `createStdSysCalls()` mặc định ở cả hai chỗ dựng Interpreter), `runtime-iec/src/ir-testkit.ts` (helper `stdDb`), `vendor-siemens/src/scl/typecheck.ts` (U001 gỡ ở 4 điểm: `lookupInterface` → std iface, `resolveTypeNode` placement static/other, `resolveDb` fbName → IrDb std, `checkCallExpr`/`checkCallStmt`/`checkCallStmtIdent` + T005 cho field hidden), `vendor-siemens/src/scl/lower.ts` (`#sT(...)`/`"T1"(...)` → `callSys`), `docs/semantics.md` §16 + cập nhật đoạn OQ-111 ở §14 ("hỗ trợ từ P1.5"). Không dependency mới; `pnpm-lock.yaml` + root `package.json` không đổi; diagnostics giữ 42 mã; golden IR JSON cũ không đổi (`git status` thư mục `golden/` sạch; `irToJson` chỉ thêm key `hidden` khi set — không field nào cũ có hidden).
- **Test: 100 mới, tổng 1666 (1566 + 100)** — defs 15, handlers 26, golden scan 37 (34 + 2 property fast-check seed 20261125/20261124 + 1 snapshot), typecheck 12, lower 2, pipeline 8. Vượt sàn ≥ 80 mới / ≥ 1646 tổng. Golden timer 16 + counter 10 + edge/bistable 8 (§12.2) + 2 property.
- **OQ-162…181 đóng (đã áp dụng)** — xem `open-questions.md`; **OQ-161 vẫn mở** (bảng P ghim 38 byte). OQ-111 cập nhật "hỗ trợ từ P1.5" (semantics §14 + §16).
- **Lệch so với plan (ghi rõ, không sửa bảng):**
  1. **Bảng N (CTUD):** các hàng liên tiếp trên lưới 10 ms tự mâu thuẫn — hàng t=50 có CD=true nhưng hàng t=60 cần cạnh lên CD, đòi scan trung gian CD=false không tồn tại giữa t=50 và t=60. Golden N1 chèn scan trung gian all-false (hàng "cả hai cùng cạnh" thành t=70); logic ghim không đổi (cả hai cạnh cùng scan → CV giữ nguyên). Bảng L/M không mâu thuẫn (khoảng 20–30 ms cho phép scan trung gian).
  2. **Cú pháp DATA_BLOCK std:** plan viết `DATA_BLOCK "T1" TON` (không ngoặc) nhưng EBNF M1 §4.2 bắt tên FB trong ngoặc kép (`"\"" fbname "\""`) — parser P1.2/P1.3 đã theo EBNF (như `DATA_BLOCK "DB_X" "FB_X"`). Test dùng dạng có ngoặc `DATA_BLOCK "T1" "TON"`; đây là cách viết đúng theo grammar, không phải nới lỏng.
  3. **`#sT(...)` trong biểu thức không parse được** (parser chỉ chấp nhận call dạng `"tên"(...)` ở vị trí biểu thức, như FC — FB không trả giá trị nên đúng là không có ý nghĩa); test "std trong biểu thức → T004" dùng dạng `"TON"(...)` trong OB thay vì `#sT(...)` trong FB.
  4. **P-S4…P-S8:** thứ tự block khác bảng plan (P-S4 CTU thay vì TONR; P-S6 TONR+CTD thay vì CTU+CTUD; CTUD chỉ ở golden scan + handler, không ở pipeline); P-S8 out-arg ET vào `"DB_Out".et` thay vì `%MD4`; P-S7 DB tên `DB_Motor` (plan viết `"Motor_DB"`), đọc `"DB_Motor".cCount.CV`. Ý định (chứng minh cả ba tầng nối nhau qua SCL thật) giữ nguyên; mọi block đều có pipeline trừ CTUD/F_TRIG/RS (chỉ golden scan).
  5. **TONR ET không kẹp PT:** P-S6 ghim ET=1200 khi IN xuống sau khi đã vượt PT=1000 (công thức §9.3 `ET=_accum+(now−_start)` không có kẹp; bảng I không có hàng vượt PT nên không ghim ngược). Ghi `UNVERIFIED` ở semantics §16 — chờ S1/PLCSIM; nếu TIA kẹp thì SCR + sửa handler + golden.
  6. **P-S6 lúc đầu kỳ vọng sai:** tưởng TONR Q=false khi IN xuống sau khi Q đã lên — sai, TONR giữ Q (retentive, M1 §9.3: IN false → `Q = ET ≥ PT`). Test sửa kỳ vọng theo spec (Q=true, ET=1200 ở i=13; R reset rồi chạy đủ PT mới có cạnh CD thứ hai ở i=25) — đây là sửa test theo spec đã đọc lại, không phải sửa để xanh.
  7. **3 test cũ đổi kỳ vọng do chính tính năng P1.5** (không phải sửa để qua gate): `typecheck.test.ts` "TON trong VAR_TEMP → U001" thành T004 (OQ-171), "gọi #sT → U001" thành hợp lệ; `typecheck-coverage.test.ts` "gọi system FB dạng statement → U001" thành T001 (không có DB). Thêm 1 test P1.4 phải đổi setup: `softplc-scan.test.ts` "TON không handler → SYS_UNSUPPORTED" nay truyền `sysCalls: new Map()` tường minh (OQ-170 — SoftPlc mặc định đã có handler); test vẫn ghim đúng hành vi OQ-143 và đồng thời kiểm đường override `cfg.sysCalls?`.
- **Gate (ĐÃ CHẠY thật ở bản sao `/tmp/vcs-p15`, install thật `--frozen-lockfile`, log `/tmp/p15-*.log`):** lint EXIT=0; typecheck EXIT=0; depcheck EXIT=0 (115 modules, 218 deps, no violations); test **1666/1666** (63 files) EXIT=0; review:cheats **SẠCH** (161 file) EXIT=0; docs:diagnostics --check **khớp, 42 mã** EXIT=0; build EXIT=0; test:e2e **5 passed** EXIT=0; bench TagDB 4/4 PASS (set/get 49,169,293 ops/s ≥ 10M) + orchestrator **491,403 steps/s** (≥ 100k) EXIT=0. Smoke 200 FB_Motor CHƯA CHẠY (đo ở P1.7 theo plan).
- **Việc tiếp theo:** PR P1.5 qua cloud browser (theo quy trình chuẩn) → CI xanh → merge → P1.6 (LAD).

---

## 21. P1.6 — LAD: schema + validate + lower → IR (plan, 2026-11-25)

**Prompt P1.6 (nguyên văn):** "Làm P1.6 theo AGENTS.md §9. Đọc: … → M1 §5. Nhiệm vụ: LAD: schema zod + validate + lower LAD → IR (dùng chung interpreter, không interpreter riêng). RLO/EN/ENO theo 5.2. Gate: ≥ 8 golden LAD."

**Tóm tắt hiểu biết (5 dòng):** (1) LAD là JSON: `LadBlock {kind, name, number?, interface, networks[]}`, mỗi network là một rung (mảng element) — M1 §5.1. (2) Ngữ nghĩa RLO §5.2: RLO bắt đầu `true` ở thanh nguồn trái; tiếp điểm NO/NC, `parallel` = OR, `not` đảo RLO, coil ghi RLO, set/reset chỉ ghi khi RLO, box lấy RLO làm EN. (3) Lower LAD → **cùng IR với SCL** (§6), chạy bằng interpreter P1.4 — không interpreter riêng; box std (TON…) → `callSys` (P1.5), box toán/so sánh → `binary`/`intrinsic`. (4) Khác SCL: LAD không có tên `"..."` trỏ DB — operand `{sym}` là **tag** (giải qua tag catalog), `{abs}` là địa chỉ tuyệt đối, `{local}` là `#var` của block. (5) Spec để trống nhiều chỗ (tên key input box toán, ngữ nghĩa pos/neg, RLO sau box trừ TON, instance DB cho LAD) — 15 OQ tier B dưới đây, không có tier C.

**Đọc:** M1 §5 (dòng 213–265: schema §5.1 + ngữ nghĩa §5.2), §3.5 (layout DB), §6 (IR), §12.1–12.2 (golden + `expectedFrom`), §14 (mục 5–11: VERIFY), §16–17 (chấp nhận + mặc định); AMENDMENTS — không mục nào chạm §5 (A16 CI, A17 bench, A18 drift, A19 "Ghi thử", A10 server Node); STATE §19–§20; semantics §14–§16; skill `SKILL-siemens-integration` §3 — ghi chú: câu "LAD/FBD = đồ thị Parts/Wires → dataflow, không ép về series/parallel" chỉ áp dụng cho **SimaticML import (S3, P5.x)**, không áp dụng cho P1.6: M1 §5 định nghĩa LAD JSON theo mô hình rung RLO, P1.6 theo spec; RLO chính là giá trị dataflow cho logic tiếp điểm.

**Phạm vi:**
- Mới: `packages/vendor-siemens/src/lad/{schema.ts, validate.ts, lower.ts}` + test; export ở `packages/vendor-siemens/src/index.ts`; 9 mã diagnostic LAD (`LAD_CATALOG` trong `packages/schemas/src/diagnostics-catalog.ts`, `scripts/gen-diagnostics.ts` thêm vào `CATALOGS` — tiền lệ P1.2; `docs/diagnostics.md` sinh lại bằng script, không sửa tay — AGENTS §11); `docs/semantics.md` §17 mới.
- Tái dùng (không viết lại): IR `packages/runtime-iec/src/ir.ts` (**không đổi** — không thêm field); interpreter + `callSys` + `getStdBlockDef` (P1.4/P1.5); `parseAddress` (P1.1, OQ-110 độ rộng → kiểu); `interfaceFromSymbols` + `layoutIrFields` + `sclTypeToIrType` (export sẵn từ `typecheck.ts`); `obNumber` (export sẵn từ `lower.ts`, OQ-113); `compileSclProgram`/`CompileContext` để chương trình hỗn hợp SCL+LAD chung một ctx; luật widening + `binaryResultType` của SCL cho box toán/so sánh; `TagAddressMap`/`buildTagAddressMap` (OQ-137/138).
- KHÔNG thuộc phạm vi: interpreter riêng cho LAD; LAD editor UI (P1.7); golden runner YAML (P1.7); demo/examples mới ngoài golden; CLI mới (`vcs ir dump` cho LAD để P1.7 — dump qua `compileProject` sau); gọi FB/FC người dùng từ LAD (schema §5.1 không có box call — giới hạn, xem mục "Ngoài phạm vi"); STL/GRAPH; S7/PLCSIM/SimaticML (M5); sửa EBNF §4.2 / M1 §5; ADR mới; `docs/facts/` mới; P0.9.

**Thiết kế (6 điểm):**
1. **Schema (zod) — `lad/schema.ts`:** `LadBlock {kind: 'FC'|'FB'|'OB', name, number?, interface, networks[]}`; `LadNetwork {id, title?, comment?, rung: LadElement[]}`; element: `contact {NO|NC, operand}`, `pos`/`neg {operand, memBit}`, `parallel {branches: LadRung[]}`, `not`, `coil {normal|negated, operand}`, `set`/`reset {operand}`, `box {fn, instance?, inputs, outputs}`. Interface JSON **cùng dạng SCL** — `{input?, output?, inout?, static?, temp?}`, mỗi decl `{name, type, init?}` — validate dựng `BlockSymbols` rồi tái dùng `interfaceFromSymbols` → `IrInterface`. Kiểu trong interface là chuỗi: tên nguyên thủy (không phân biệt hoa/thường, OQ-098), tên UDT/FB trong ctx, tên std block (chỉ VAR static/DB — OQ-171 tái dùng), `Array[lo..hi] of T` (OQ-191). Kind FC/OB → `static` phải rỗng (mirror SCL — OQ-192).
2. **Validate — `lad/validate.ts`:** `validateLad(block, opts: {tags: TagDef[], ctx?: CompileContext}) → {irInterface, networks: ValidatedNetwork[], diagnostics}`. Operand: `{sym}` → tra tag catalog (kiểu từ catalog; không thấy → LAD-T001); `{abs}` → `parseAddress` + kiểu theo độ rộng OQ-110 (bit→Bool, 8→Byte, 16→Int, 32→DInt); `{local}` → `#name[.member]*`, member theo luật SCL (T005, hidden → T005 — OQ-163). Contact/coil/set/reset/pos/neg operand phải Bool, else LAD-T002. **DB field không địa chỉ trực tiếp qua operand** (schema chỉ có 3 dạng) — đọc Q/ET của std box qua (a) RLO sau box, (b) `outputs` của box, (c) `#tOn.Q` local (OQ-187). Coil ghi VAR_INPUT của chính block → LAD-T006 (mirror OQ-129). Rung rỗng / nhánh parallel rỗng / `branches: []` → LAD-S001. Diagnostic LAD: `line=1, col=1` (JSON không có vị trí nguồn), message luôn ghi network id + chỉ số element (OQ-193).
3. **Box instance — `validate.ts` (tiếp):** `instance?: Operand` giải theo **namespace riêng theo vị trí**: `{local}` → static var của block (kiểu std, layout §3.5 qua `resolveDb`); `{sym}` → DB toàn cục theo tên trong `ctx.dbs`, `fbName` phải đúng fn (mirror `resolveDb` P1.3 — sai tên/không có DB → LAD-T001); `{abs}` → LAD-T004. Instance DB cho LAD ở OB lấy từ ctx (biên dịch SCL `DATA_BLOCK "T1" "TON"` trước, rồi LAD tham chiếu `{sym: "T1"}`) — P1.6 không thêm cú pháp DATA_BLOCK cho LAD (OQ-188). Box std thiếu instance → LAD-T004. Box toán/so sánh/MOVE: `instance` phải vắng (có → LAD-T004).
4. **Lower — `lad/lower.ts`:** `lowerLad(validated) → {block: IrBlock, networkMap: Record<networkId, number[]>}`; `compileLad(block, opts, ctx?) → {program, diagnostics}` hợp nhất IrBlock vào ctx chung với SCL (dùng `programFromCtx`, OB binding qua `obNumber` — OQ-113 tái dùng). Temp: **một `__lad_rlo` chung** (mỗi network gán lại `const true` ở đầu — RLO bắt đầu ở thanh nguồn) + temp nhánh `__lad_b<depth>_<idx>` cho parallel; tên temp suy ra từ network id, đụng tên người dùng → LAD-T009 (OQ-189). Temp nằm trong `interface.temp` (tiền lệ synthetic local OQ-112). Map network → chỉ số trong `IrBlock.body` (IR không có node id — OQ-186). Thứ tự: network chạy theo thứ tự mảng; nhiều coil cùng operand trong một network → coil sau thắng (assign tuần tự).
5. **Quy tắc RLO/EN/ENO (từ §5.2 + OQ):**

   | Element | Công thức RLO / hành vi | IR sinh ra |
   |---|---|---|
   | contact NO | `rlo = rlo AND v` | `assign __rlo = binary(and, __rlo, load(v))` |
   | contact NC | `rlo = rlo AND NOT v` | `... unary(not, load(v))` |
   | `pos` | `rlo = rlo AND (v AND NOT m)`; sau đó `m := v` | 2 assign (m = memBit) |
   | `neg` | `rlo = rlo AND (NOT v AND m)`; sau đó `m := v` | 2 assign |
   | `parallel` | `rlo = OR(nhánh_i(rlo_vào))`, nhánh tính theo thứ tự mảng | temp nhánh + OR |
   | `not` | `rlo = NOT rlo` | `assign __rlo = unary(not, __rlo)` |
   | coil normal / negated | `operand := rlo` / `:= NOT rlo` (mọi scan) | 1 assign |
   | `set` / `reset` | nếu rlo thì `operand := true` / `false`; giữ nguyên khi rlo=false | `if (__rlo) { assign ... }` |
   | box std (9 khối) | **luôn `callSys`, không bọc `if (EN)`**; rlo sau = Q-like (bảng dưới) | `callSys` + `assign __rlo = load(instance.<Q-like>)` |
   | box compare | `rlo = EN AND cmp` (không cần bọc if — EN=false cho kết quả false giống hệt) | `assign __rlo = binary(and, __rlo, binary(cmp, in1, in2))` |
   | box toán/MOVE/CONVERT/NORM_X/SCALE_X/LIMIT/MIN/MAX | **chỉ thực thi khi EN** (bọc `if (__rlo)`); rlo sau = ENO = EN (không đổi) | `if (__rlo) { assign OUT = ... }` |

   Bảng rlo sau box std (OQ-184 — spec chỉ quy ước TON→Q, còn lại là mặc định tier B, VERIFY):

   | Box | rlo sau | Box | rlo sau |
   |---|---|---|---|
   | TON / TOF / TP / TONR | Q | CTU | QU |
   | R_TRIG / F_TRIG | Q | CTD | QD |
   | SR / RS | Q1 | CTUD | QU (QD đọc qua `outputs`) |

   Chữ ký box (OQ-194 — tên key chưa có trong spec; theo TIA + tên arg intrinsic SCL):

   | Box | inputs (bắt buộc trừ ghi chú) | outputs | rlo sau |
   |---|---|---|---|
   | TON / TOF / TP / TONR | IN, PT | Q, ET (tùy chọn, qua `=>`) | Q |
   | CTU | CU, PV, R? | QU, CV | QU |
   | CTD | CD, PV, LD? | QD, CV | QD |
   | CTUD | CU, CD, PV, R?, LD? | QU, QD, CV | QU |
   | SR / RS | S, R | Q1 | Q1 |
   | R_TRIG / F_TRIG | CLK | Q | Q |
   | EQ / NE / LT / LE / GT / GE | IN1, IN2 | — (rlo là kết quả) | EN AND cmp |
   | ADD / SUB / MUL / DIV | IN1, IN2 | OUT | EN |
   | MOVE | IN | OUT | EN |
   | CONVERT | IN | OUT (kiểu đích = kiểu OUT) | EN |
   | NORM_X / SCALE_X | MIN, MAX, VALUE | OUT | EN |
   | LIMIT | MN, MX, IN | OUT | EN |
   | MIN / MAX | IN1, IN2 | OUT | EN |

   R/LD tùy chọn (`init: false` — OQ-181 tái dùng). Kiểu box toán/so sánh theo luật SCL (`binaryResultType`, widening; sai → LAD-T002/T003). `Const` không type: number → Int, bool → Bool; PT kiểu Time bắt buộc `type: 'Time'` (OQ-195). DIV 0 → fault `DIV_ZERO` của interpreter (không kiểm ở validate). CONVERT: mode mặc định như SCL `X_TO_Y` (OQ-150 — range → 0 + `CONV_RANGE`).
6. **Diagnostics mới — 9 mã LAD** (tiền lệ P1.2; `DIAGNOSTIC_CODE_RE` đã khớp chữ L/T/S/U — không cần nới; tổng 42 → **51 mã**): LAD-S001 schema/cấu trúc (zod fail + rung/parallel rỗng + box có `instance` thừa/thiếu dạng + FC/OB có static); LAD-T001 tên chưa khai báo (sym/local/DB instance); LAD-T002 kiểu không khớp (contact/coil/box in-out/const); LAD-T003 box/toán tử không áp dụng cho kiểu (ADD trên Bool, so sánh struct); LAD-T004 lỗi gọi box (thiếu input bắt buộc, instance sai, output không tồn tại, std trong biểu thức n/a); LAD-T005 member sai (local path, hidden); LAD-T006 gán không hợp lệ (coil ghi VAR_INPUT); LAD-T009 trùng tên (var, network id, temp `__lad_*`); LAD-U001 chưa hỗ trợ (box fn ngoài tập M1, kiểu String, Array lồng nhau). Mỗi mã ≥ 1 test (AGENTS §6).

**Dependencies mới:** **zod 4.6.7** (phát hành 2026-10-12, 44 ngày — thỏa quy tắc ≥14 ngày) thêm làm dependency **trực tiếp** của `packages/vendor-siemens` (`"zod": "4.6.7"`): zod đã là dep của `@vcs/schemas` nhưng không re-export; LAD schema sống ở vendor-siemens theo M1 §2 nên khai báo trực tiếp (không import xuyên package). Lockfile thay đổi **chỉ** thêm importer `vendor-siemens → zod` (tiền lệ P1.1: +18 dòng cho 2 importer) — diff khác là cờ đỏ, dừng kiểm tra. Không dependency mới nào khác. `pnpm install` trong VM vẫn EPERM (OQ-007) — làm ở bản sao `/tmp` như các prompt trước.

**Golden LAD — 12 bảng tính tay (vượt sàn §12.2: ≥ 8 — series/parallel/box/coil phủ định/edge).** Quy ước chung: lưới scan đều 10 ms trừ khi ghi khác (OQ-130: scan đầu ở t=10, không phải 0); `expectedFrom: 'spec'` trong tên test (OQ-174). Mỗi bảng là trace SoftPlc đầy đủ (không sao chép số từ implementation — AGENTS §6).

- **Bảng A — series NO + NC + coil.** OB, rung: `[NO %I0.0] — [NC %I0.1] — (coil %Q0.0)`.

  | scan | I0.0 | I0.1 | RLO sau c1 | RLO sau c2 | Q0.0 |
  |---|---|---|---|---|---|
  | 10 | F | T | F | F | F |
  | 20 | T | F | T | T | T |
  | 30 | T | T | T | F | F |
  | 40 | F | F | F | F | F |

  IR tương ứng (OB `Main`, temp `__lad_N1_rlo: Bool`):
  ```
  assign __lad_N1_rlo = const Bool true
  assign __lad_N1_rlo = binary(and, Bool, load(__lad_N1_rlo), load(abs %I0.0 Bool))
  assign __lad_N1_rlo = binary(and, Bool, load(__lad_N1_rlo), unary(not, Bool, load(abs %I0.1 Bool)))
  assign abs %Q0.0 Bool = load(__lad_N1_rlo)
  ```
  Các golden còn lại dùng cùng mẫu IR (assign/binary/unary/if/callSys) — chỉ ghi trace giá trị + ghi chú IR khác biệt.

- **Bảng B — parallel (OR).** Rung: `parallel[ [NO %I0.0], [NO %I0.1, NO %I0.2] ] — (coil %Q0.0)`. RLO = `I0.0 OR (I0.1 AND I0.2)`.

  | scan | I0.0 | I0.1 | I0.2 | nhánh 1 | nhánh 2 | Q0.0 |
  |---|---|---|---|---|---|---|
  | 10 | F | T | T | F | T | T |
  | 20 | F | T | F | F | F | F |
  | 30 | T | F | F | T | F | T |
  | 40 | F | F | T | F | F | F |

- **Bảng C — `not` + coil phủ định (phủ định kép).** Rung 1: `[NO %I0.0] — (not) — (coil negated %Q0.0)`; rung 2: `[NO %I0.0] — (coil %Q0.1)`.

  | scan | I0.0 | RLO sau c1 | RLO sau not | Q0.0 (neg) | Q0.1 |
  |---|---|---|---|---|---|
  | 10 | F | F | T | F | F |
  | 20 | T | T | F | T | T |

- **Bảng D — edge `pos`/`neg` (đối chiếu R_TRIG/F_TRIG P1.5).** Rung 1: `[pos %I0.0 mem %M0.0] — (coil %Q0.0)`; rung 2: `[neg %I0.0 mem %M0.1] — (coil %Q0.1)`. `pos`: Q = v AND NOT m_trước, rồi m := v; `neg`: Q = NOT v AND m_trước, rồi m := v.

  | scan | I0.0 | Q0.0 (pos) | Q0.1 (neg) | M0.0 | M0.1 |
  |---|---|---|---|---|---|
  | 10 | F | F | F | F | F |
  | 20 | F | F | F | F | F |
  | 30 | T | T | F | T | T |
  | 40 | T | F | F | T | T |
  | 50 | F | F | T | F | F |
  | 60 | T | T | F | T | T |
  | 70 | F | F | T | F | F |

- **Bảng E — set/reset (SR latch + thứ tự network).** N1: `[NO %I0.0] — (S %M0.0)`; N2: `[NO %I0.1] — (R %M0.0)`; N3: `[NO %M0.0] — (coil %Q0.0)`.

  | scan | I0.0 (set) | I0.1 (reset) | M0.0 sau | Q0.0 |
  |---|---|---|---|---|
  | 10 | F | F | F | F |
  | 20 | T | F | T | T |
  | 30 | F | F | T (giữ) | T |
  | 40 | F | T | F | F |
  | 50 | T | T | F (set rồi reset cùng scan → reset thắng) | F |
  | 60 | T | F | T | T |

- **Bảng F — TON box + rlo sau = Q.** OB, network: `[NO %I0.0] — [TON instance {sym:"T1"} inputs {IN:%I0.0, PT:T#3s} outputs {Q:%M1.0}] — (coil %Q0.0)`. DB `"T1" "TON"` biên dịch từ SCL trước (ctx chung). Chu kỳ 100 ms; IN: F@100, T@200…3300, F@3400. IR: `callSys TON` không bọc if; sau đó `assign __rlo = load(dbField("T1",["Q"]))`.

  | scan | I0.0 (IN) | EN (=I0.0) | T1.ET | T1.Q | Q0.0 |
  |---|---|---|---|---|---|
  | 100 | F | F | 0 | F | F |
  | 200 | T | T | 0 | F | F |
  | 300 | T | T | 100 | F | F |
  | 1100 | T | T | 900 | F | F |
  | 3100 | T | T | 2900 | F | F |
  | 3200 | T | T | 3000 | T | T |
  | 3300 | T | T | 3000 | T | T |
  | 3400 | F | F | 0 | F | F |

- **Bảng G — CTU box + compare box nối tiếp.** Network: `[CTU instance {sym:"C1"} inputs {CU:%I0.0, R:%I0.1, PV:3} outputs {CV:%MW10}] — [EQ inputs {IN1:%MW10, IN2:3}] — (coil %Q0.0)`. R=F suốt. IR: `callSys CTU` + `assign __rlo = load(dbField("C1",["QU"]))`, rồi `assign __rlo = binary(and, __rlo, binary(eq, Int, load(%MW10), const 3))`.

  | scan | CU | CV sau CTU | QU | EQ (CV==3) | Q0.0 |
  |---|---|---|---|---|---|
  | 10 | F | 0 | F | F | F |
  | 20 | T | 1 | F | F | F |
  | 30 | F | 1 | F | F | F |
  | 40 | T | 2 | F | F | F |
  | 50 | F | 2 | F | F | F |
  | 60 | F | 2 | F | F | F |
  | 70 | T | 3 | T | T | T |
  | 80 | F | 3 | T | T | T |
  | 90 | T | 4 | T | F | F |

- **Bảng H — math box + MOVE, EN gating.** N1: `[NO %I0.0] — [ADD inputs {IN1:%MW10, IN2:5} outputs {OUT:%MW12}] — (coil %Q0.0)`; N2: `[NO %I0.1] — [MOVE inputs {IN:%MW12} outputs {OUT:%MW14}]`. MW10=10 đặt trước. IR: `if (__rlo) { assign %MW12 = binary(add, Int, %MW10, 5) }`; rlo sau box không đổi (ENO=EN).

  | scan | I0.0 | MW12 sau | Q0.0 | scan | I0.1 | MW14 sau |
  |---|---|---|---|---|---|---|
  | 10 | F | 0 (giữ — không thực thi khi EN=false) | F | 50 | T | 15 (MOVE khi EN) |
  | 20 | T | 15 | T | 60 | F | 15 (giữ) |
  | 30 | T | 15 | T | | | |
  | 40 | F | 15 (giữ) | F | | | |

- **Bảng I — multi-network, network sau đọc giá trị network trước ghi cùng scan.** N1: `[NO %I0.0] — (coil %M0.0)`; N2: `[NO %M0.0] — (coil %Q0.0)`.

  | scan | I0.0 | M0.0 sau N1 | Q0.0 sau N2 |
  |---|---|---|---|---|
  | 10 | F | F | F |
  | 20 | T | T | T (cùng scan) |
  | 30 | F | F | F |

- **Bảng J — FB LAD multi-instance (static TON + local).** FB `FB_Lad`: VAR_INPUT `iStart: Bool`; VAR_OUTPUT `qRun: Bool`; VAR `sT: TON`. Network: `[NO #iStart] — [TON instance {local:"#sT"} inputs {IN:#iStart, PT:T#300ms}] — (coil #qRun)`. Chu kỳ 100 ms; iStart: F@100, T@200…500, F@600. Test qua chương trình hỗn hợp: SCL OB1 gọi `FB_Lad_DB` + LAD FB + SCL `DATA_BLOCK "FB_Lad_DB" "FB_Lad"` trong một ctx (chứng minh ctx chung SCL+LAD). IR: `callSys TON` instance `{k:'static', path:['sT']}`; rlo sau = `load(static ["sT","Q"])`.

  | scan | iStart | sT.ET | sT.Q | qRun |
  |---|---|---|---|---|
  | 100 | F | 0 | F | F |
  | 200 | T | 0 | F | F |
  | 300 | T | 100 | F | F |
  | 400 | T | 200 | F | F |
  | 500 | T | 300 | T | T |
  | 600 | F | 0 | F | F |

- **Bảng K — parallel lồng nhau.** Rung: `parallel[ [NO %I0.0, NO %I0.1], [parallel[ [NO %I0.2], [NO %I0.3, NO %I0.4] ]] ] — (coil %Q0.0)`. RLO = `(I0.0 AND I0.1) OR (I0.2 OR (I0.3 AND I0.4))`.

  | scan | I0.0 | I0.1 | I0.2 | I0.3 | I0.4 | Q0.0 |
  |---|---|---|---|---|---|---|
  | 10 | T | T | F | F | F | T (nhánh 1) |
  | 20 | T | F | F | F | F | F |
  | 30 | F | F | T | F | F | T (nhánh 2a) |
  | 40 | F | F | F | T | T | T (nhánh 2b) |
  | 50 | F | F | F | T | F | F |

- **Bảng L — EN=false: timer vẫn chạy, math không chạy (ghim lựa chọn OQ-185).** N1: `[NO %I0.0] — [TON instance {sym:"T1"} inputs {IN:%I0.1, PT:T#200ms}] — (coil %Q0.0)`; N2: `[NO %I0.0] — [ADD inputs {IN1:1, IN2:2} outputs {OUT:%MW20}]`. I0.0=F suốt (EN=false); I0.1: F@100, T@200…500. Chu kỳ 100 ms.

  | scan | I0.0 (EN) | I0.1 (IN) | T1.ET | T1.Q | Q0.0 | MW20 |
  |---|---|---|---|---|---|---|
  | 100 | F | F | 0 | F | F | 0 |
  | 200 | F | T | 0 | F | F | 0 |
  | 300 | F | T | 100 | F | F | 0 |
  | 400 | F | T | 200 | T | T | 0 |
  | 500 | F | T | 200 | T | T | 0 |

  Hành vi gây bất ngờ nhưng đúng theo spec-literal: TON chạy dù EN=false (IN lái timer) nên Q lên ở scan 400 và coil sau nó lên **dù contact trước mở**; ADD không bao giờ thực thi nên MW20 giữ 0. Nếu PLCSIM cho thấy TIA chặn timer khi EN=false → SCR + sửa OQ-185 + bảng L (xem rủi ro 1).

**Test target (≥ 60 mới, tổng ≥ 1726):**

| Nhóm | File | Số lượng |
|---|---|---|
| schema (12) | `packages/vendor-siemens/src/lad/schema.test.ts` | block hợp lệ; kind sai; thiếu networks; rung rỗng; parallel rỗng; box fn lạ; operand sai dạng; interface trùng tên; Array sai cú pháp; init sai kiểu; network id trùng; `number?` sai kiểu |
| validate (18) | `packages/vendor-siemens/src/lad/validate.test.ts` | sym không thấy → T001; abs sai → T001; local member sai → T005; hidden → T005; coil VAR_INPUT → T006; contact kiểu Int → T002; ADD Bool → T003; TON thiếu PT → T004; std không instance → T004; instance abs → T004; compare có outputs → S001; box fn ngoài tập → U001; FC có static → S001; CONVERT đích = kiểu OUT; PT const không type → T002; temp `__lad_*` đụng tên → T009; DB instance sai fbName → T001; diagnostics (9 mã, mỗi mã ≥ 1 test) |
| lower (10) | `packages/vendor-siemens/src/lad/lower.test.ts` | IR bảng A deep-equal; IR box F/G/H (callSys / compare / if); temp allocation + network map (chỉ số body); nested parallel; OB `Main`→1 / `OB35`→35; multi-network thứ tự; rlo sau CTUD = QU |
| golden scan (12) | `packages/runtime-iec/src/lad-golden.test.ts` | bảng A–L, `expectedFrom: 'spec'` (IR tay qua `ir-testkit` + SoftPlc — tiền lệ P1.4/P1.5) |
| pipeline (6) | `packages/vendor-siemens/src/lad/softplc-lad.test.ts` | P-L1 LAD OB series (bảng A); P-L2 LAD OB TON qua SCL DB (bảng F); P-L3 hỗn hợp SCL OB1 → LAD FB (bảng J); P-L4 LAD OB CTU+EQ (bảng G); P-L5 LAD OB math/MOVE (bảng H); P-L6 hai block LAD (OB+FB) trong một ctx, `programFromCtx` sắp xếp đúng |
| property (2) | `packages/runtime-iec/src/lad-golden.test.ts` | (1) rung series/parallel ngẫu nhiên ≡ biểu thức Bool SCL tương đương (fast-check, seed cố định; cùng inputs, so SoftPlc LAD vs SCL `IF`); (2) `pos`/`neg` ≡ R_TRIG/F_TRIG (chuỗi I0.0 ngẫu nhiên → Q/m giống hệt) |

Tổng bảng = 12+18+10+12+6+2 = **60 test mới** (sàn ≥ 8 golden §12.2 → 12; tổng ≥ 1726). Coverage: `packages/vendor-siemens/src/**` lines ≥ 85% (ngưỡng hiện có, OQ-088 — không đổi). Thứ tự triển khai đề xuất: schema → validate (operand/box) → lower (RLO/box) → diagnostics catalog → golden scan → pipeline → semantics §17 (test viết cùng từng bước).

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo M1 §2 + dep graph (`lad/*` ở vendor-siemens); không đổi IR; temp `__lad_rlo` chung + temp nhánh; nhiều coil cùng operand → coil sau thắng; set/reset giữ nguyên khi rlo=false (spec-literal); `zod` khai báo trực tiếp ở vendor-siemens; thứ tự triển khai (schema → validate → lower → diagnostics → golden → pipeline → semantics §17); test dùng `ir-testkit` ở runtime-iec, `compileSclProgram`/`compileLad` + SoftPlc ở vendor-siemens (tiền lệ P1.4). **Tier B (mặc định + ghi OQ):** OQ-182 (X-002/S1 không chặn P1.6 — làm theo M1 §5, tiền lệ OQ-105/121/152/179); OQ-183 (`pos`/`neg` theo R_TRIG/F_TRIG: pos `rlo AND (v AND NOT m)`, m:=v; neg `rlo AND (NOT v AND m)`, m:=v; nhánh parallel tính theo thứ tự mảng, cập nhật memBit ngay — VERIFY); OQ-184 (bảng rlo sau box std; CTUD→QU là mặc định tùy ý — VERIFY); OQ-185 (box std luôn gọi, box toán/compare/MOVE chỉ khi EN — VERIFY; golden L ghim); OQ-186 (network map = chỉ số body, trả kèm ngoài IrBlock); OQ-187 (DB field không địa chỉ trực tiếp qua operand); OQ-188 (instance DB OB-level từ ctx.dbs/SCL DATA_BLOCK; instance `{sym}` = namespace DB); OQ-189 (temp `__lad_rlo`/`__lad_b…` trong interface.temp; đụng tên → LAD-T009); OQ-190 (export `fbInterfaceStruct` cho kiểu tên UDT/FB trong interface LAD); OQ-191 (`Array[lo..hi] of T` qua parser regex nhỏ); OQ-192 (FC/OB không VAR static — mirror SCL); OQ-193 (diagnostic LAD line=1, col=1, message ghi network id + chỉ số element); OQ-194 (tên key box toán/so sánh: IN1/IN2, OUT, MIN/MAX/VALUE, MN/MX/IN); OQ-195 (Const không type: number→Int, bool→Bool; PT bắt buộc `type:'Time'`); OQ-196 (`local` hỗ trợ đường dẫn `#name.member[.sub]`; `sym` là tên tag thuần, không dấu chấm). **Tier C (không có mục mới):** không mục nào chặn P1.6 — OQ-105 (X-002/S1) vẫn mở từ P1.2, không chặn (OQ-182 ghi rõ lý do); OQ-161 vẫn mở, không chặn (LAD FB dùng layout §3.5 hiện tại; nếu OQ-161 lật, bảng J đổi theo + SCR); nếu khi triển khai phát hiện §5 thiếu quy tắc mà chỉ mã thật/PLCSIM mới quyết được → ghi OQ/SCR, không tự nới lỏng. **Triển khai liên tục (chủ sản phẩm 2026-11-25 12:11 +07):** plan không có tier C → sau plan, triển khai → tự kiểm gate → PR → merge, không dừng chờ.

**Rủi ro + cách kiểm:** (1) RLO sau box / EN-gating lệch TIA (OQ-184/185) — nhất là bảng L (coil sau TON lên dù contact trước mở) và CTUD→QU: giảm thiểu — mọi lựa chọn đều có golden ghim + ghi `UNVERIFIED` ở semantics §17; xác minh bằng PLCSIM khi có (thí nghiệm M5 §10, P5.9) hoặc mẫu LAD thật (S1); nếu sai thì SCR đổi ngữ nghĩa + sửa golden (test là bằng chứng). (2) Instance DB cho LAD (OQ-188): mã LAD thật có thể khai báo DB trong chính file LAD (vd key `dbs` trong `LadBlock`) — P1.6 từ chối ồn ào (T001) thay vì đoán; nếu S1 cho thấy cần thì SCR thêm trường + golden. (3) Tên key box toán/so sánh + kiểu Const (OQ-194/195): spec không đặt tên; nếu S1 dùng tên khác (vd `IN` thay vì `IN1`) thì đổi schema + golden — giảm thiểu: tên theo TIA/intrinsic SCL, test ghim rõ. (4) OQ-161 lật: nếu IN_OUT lồng quyết slot 4 byte thì bảng J (FB DB size) đổi theo — test ghim số hiện tại, đổi kỳ vọng chỉ kèm SCR. (5) Hiệu năng: LAD không tệ hơn SCL (cùng `callSys`, cùng interpreter); mỗi network thêm 1 assign `__rlo=true` + temp — đo lại smoke 200 FB_Motor ở P1.7 (mục tiêu ≥ 1000 scan/s; P1.4/P1.5 ~520 — đã biết, không phải gate P1.6).

**Ngoài phạm vi:** interpreter riêng cho LAD; LAD editor UI (P1.7); golden runner YAML + port ví dụ §12.1 (P1.7); demo `motor-interlock` + CLI `vcs plc run` + Watch + bench M1 §12.4 (P1.7); tối ưu cấp phát `callSys` (P1.7); gọi FB/FC từ LAD (schema không có box call — nếu cần, SCR/P1.7 thêm box `call`); S7/PLCSIM/SimaticML (M5); sửa EBNF §4.2 / M1 §5; đổi `.dependency-cruiser.cjs` / `eslint.config.js` / `vitest.config.ts` / `packages/kernel` / `packages/schemas` (trừ thêm `LAD_CATALOG`) / `apps/*` / `examples/`; ADR mới; mã diagnostic ngoài 9 mã LAD (`docs/diagnostics.md` 42 → 51); `docs/facts/` mới; P0.9 PWA; script spike S1 (chạy khi có mã thật).

**Gate P1.6 (triển khai):** `lint && typecheck && depcheck && test && test:e2e && review:cheats && docs:diagnostics --check` + `build` + bench guard M0 (`pnpm bench`: TagDB 4/4 PASS + orchestrator ≥ 100 000 bước/s; rớt > 20% so với baseline thì dừng điều tra, không hạ ngưỡng) + CI (check + test ubuntu/windows + e2e ubuntu) xanh. Tổng test sau P1.6: **≥ 1726** (≥ 60 mới), trong đó golden LAD 12 (≥ 8 theo §12.2) + 2 property test fast-check (seed cố định). `pnpm-lock.yaml` thay đổi **chỉ** ở importer `vendor-siemens → zod` (diff khác rỗng là cờ đỏ, dừng kiểm tra). `pnpm install` trong VM vẫn EPERM (OQ-007) — triển khai làm ở bản sao `/tmp` như các prompt trước, cài thật `--frozen-lockfile` (dùng `git archive` để copy, không `cp -r` cả cây kèm `node_modules` — bài học ENOSPC ở P0.8), **rsync về `~/workspace/vcs` sau mỗi bước lớn, KHÔNG dùng `--delete` (hoặc luôn `--exclude .git`) — bài học mất `.git` ở P1.4**. **Cần kiểm lại khi triển khai:** root `package.json` không bị ghi đè (bài học P1.2 — kiểm `name: "vcs"` + diff vs HEAD trống trước khi commit); `user-chat/` không trong commit; golden IR JSON cũ không đổi (IR không đổi — kiểm `git status` thư mục `golden/` sạch); `docs/diagnostics.md` sinh lại bằng script (`pnpm docs:diagnostics`), không sửa tay.

**Kết quả triển khai (2026-11-25, commit feat P1.6):** ĐÃ TRIỂN KHAI đúng
phạm vi §21 — 1 commit `feat(m1): P1.6 LAD` trên nhánh `m1/p1.6-lad`.
OQ-182…196 đóng (đã áp dụng); OQ-161 vẫn mở. `docs/semantics.md` §17
mới (OQ-183/184/185 ghi UNVERIFIED). Test mới **83** (schema 15,
validate 35, lower 13, golden 14 = 12 scan + 2 property, pipeline 6),
tổng **1749/1749** (68 file) — vượt mục tiêu ≥ 1726 (≥ 60 mới). Coverage
`packages/vendor-siemens/src/**` lines **87,27% ≥ 85%** (lad/validate.ts
68,8%, lad/lower.ts 81,2% — riêng thư mục lad thấp hơn nhưng ngưỡng
tính theo glob toàn package, xem `coverage-summary.json`).

Gate đầy đủ trong bản sao sạch `/tmp/vcs-p16` (git archive + `pnpm
install --frozen-lockfile`, exit code thật từng lệnh; log
`/tmp/p16-*.log`): lint exit 0; typecheck exit 0 (cả root + apps/web);
depcheck exit 0 (118 modules, 233 deps, no violations); test exit 0
(1749/1749 — lần chạy đầu 1748/1749 do 1 test flaky môi trường, xem
dưới); test:e2e exit 0 (5/5); review:cheats SẠCH (169 file); docs:
diagnostics --check exit 0 (khớp; catalog 42 → **51** mã, 9 LAD mới);
build exit 0 (3 tasks); bench exit 0 — TagDB 4/4 PASS (set/get
~37–39M ops/s) + orchestrator ~337–357k bước/s ≥ 100 000 PASS.
`pnpm-lock.yaml` diff **chỉ +3 dòng** (importer vendor-siemens → zod
4.6.7). Root `package.json` không đổi; `golden/` sạch (IR không đổi).

Lệch so với plan §21 (đã ghi vào semantics §17 + OQ tương ứng):
1. **SR/RS tên input:** plan viết "S, R" nhưng `StdBlockDef` (single
   source of truth, P1.5) dùng SR = `S1`+`R`, RS = `S`+`R1`. Code dùng
   tên thật qua `getStdBlockDef`; bảng plan sai điểm này.
2. **Tên temp:** plan viết một `__lad_rlo` chung + `__lad_b<depth>_
   <idx>`, nhưng bảng A ghim `__lad_N1_rlo`. Code dùng temp riêng từng
   network `__lad_<id>_rlo` và `__lad_<id>_b<n>` (đếm theo thứ tự duyệt,
   parallel lồng chiếm số sau) — đọc nhất quán với bảng A. OQ-189 đã
   sửa nội dung theo.
3. **Trùng tên:** plan xếp "interface trùng tên" + "network id trùng"
   vào test schema, nhưng mã chẩn đoán là LAD-T009 → kiểm ở validate
   (T009); rung rỗng/parallel rỗng là S001 ở schema (zod `.min(1)`);
   "Array sai cú pháp" là S001 ở validate (OQ-191); "box fn lạ" là
   U001 ở validate. Test nhóm lại theo mã.
4. **Kiểu tag strict (quyết định tier B):** `{sym}` ngoài kiểu từ
   catalog còn yêu cầu kiểu tag == kiểu theo độ rộng địa chỉ (OQ-110),
   lệch → LAD-T002 (catalog mâu thuẫn với độ rộng địa chỉ là lỗi cấu
   hình; tin nó sẽ sinh abs ref sai kiểu).
5. **`BoxInput.target`:** input box std mang kiểu tham số từ def để
   lower convert không cần bảng kiểu thứ hai (bảng `stdParamType`
   hardcode đã viết rồi xóa vì vi phạm single source of truth).
6. **CONVERT box:** `mode: undefined` trước đây lẫn "không convert"
   với "convert không mode" (vd Int→Real); lower nay quyết bằng so
   sánh `input.type === out.type`, luôn sinh node convert khi kiểu
   khác.
7. **Bug thật — `parseAddress` ném:** `parseAddress` THROWS khi đầu
   vào sai, không trả undefined — các kiểm `=== undefined` trong
   validate là dead code (lint phát hiện). Đã thêm `tryParseAddress`
   bọc try/catch; `{abs}` sai hoặc địa chỉ tag sai → LAD-T001, không
   bao giờ throw. Đây là bug tiềm ẩn trong code P1.1 (mọi caller cũ
   đều truyền địa chỉ đã validate nên chưa nổ).
8. **`binary()` helper lower:** nhận kiểu kết quả làm tham số thứ 4
   tường minh (caller biết: 'Bool' cho logic/so sánh, `resultType`
   cho toán) thay vì suy từ `a.type` (eslint type-aware báo `a.type`
   là error type).
9. **Interface loop validate:** dùng mảng tường minh từng section thay
   vì index `LadInterface` bằng `Section` (Section có `'const'` mà
   LadInterface không có); member walk dùng helper `structField`
   thay vì narrowing trong vòng lặp.
10. **Ghi chú IR bảng J trong plan sai:** plan viết instance box std
    là `{k:'static', path:['sT']}` — interpreter `resolveInstance`
    chỉ nhận `local`/`dbField` (lỗi ồn ào "instance FB phải là local
    hoặc dbField"). Golden J tay dùng `local('sT')` (như SCL lower
    `#sT(...)`); lower thật vốn đã đúng (P-L3 xanh trước khi sửa J).
11. **CONVERT Int→Bool ĐƯỢC (test sai, không phải code sai):**
    `classifyIntrinsic('INT_TO_BOOL')` trả về convert hợp lệ vì
    `CONVERTIBLE_TYPES` chứa cả INT và BOOL — SCL chấp nhận
    `INT_TO_BOOL(...)` nên LAD cũng phải chấp nhận. Test đổi thành:
    Time→Int (`TIME_TO_INT` ngoài bảng) → LAD-T003; Int→Bool → không
    lỗi.
12. **Bug Array (đã sửa):** type string bắt đầu `Array[` nhưng không
    khớp regex (vd `Array[1..x] of Int`) rơi xuống "kiểu chưa biết"
    LAD-T001; nay → LAD-S001 (OQ-191).

Sự cố trong quá trình triển khai (bài học):
- Rsync đầu sang /tmp dùng trailing slash nhiều nguồn (`packages/
  scripts/...`) làm phẳng cây, 158 lỗi lint là artifact — lệnh đúng:
  `rsync -a --exclude .git --exclude node_modules --exclude user-chat
  --exclude docs/acceptance ~/workspace/vcs/ /tmp/vcs-p16/` (một nguồn
  duy nhất). Bản sao xây lại sạch bằng `git archive` + install.
- `pnpm install` chạy trước khi sync lockfile → zod chưa link, 111
  lỗi TS5012 — chạy lại install sau sync thì hết.
- Typecheck lần đầu (trên cây polluted) exit 0 là **giả**: `lad/` nằm
  ngoài `packages/` nên tsc không thấy code mới. Typecheck thật sau
  đó bắt 11 lỗi type (exactOptionalPropertyTypes: `| undefined` ở
  options + `instance` của zod; map cmp/math bị widen thành string;
  `sclTypeToIrType` trả `IrType | undefined`; helper test hẹp kiểu)
  — đã sửa hết, typecheck cuối exit 0.
- Golden A–L + property 1 fail loạt lần đầu: program tay `prog()`
  không có `organization` nên SoftPlc không chạy OB nào — đã thêm
  helper `mainProg` (organization `[{ob:1, block:'Main'}]`). Không
  phải lỗi lower.
- Full test lần 1: 1748/1749 — `sim-service.test.ts` "timeScale 'max'"
  được 91 bước (cần >100) do tải VM; chạy riêng 12/12 xanh; lần 2
  full 1749/1749. Đây là test nhạy thời gian đã biết từ P1.4, không
  phải hồi quy P1.6.
- Bench: orchestrator ~337–357k bước/s (P1.5: 511k) — thấp hơn nhưng
  vẫn PASS với biên 3,4×. SUY ĐOÁN: tải VM (cùng cửa sổ sim-service
  cũng thiếu bước); không có đường nhân quả từ P1.6 (bench không
  import lad/schemas mới; orchestrator/TagDB không đụng). Cách kiểm:
  chạy bench trên máy rảnh / so với develop cùng thời điểm.

CHƯA CHẠY: CI trên GitHub (chạy sau khi PR mở — parent mở PR qua
cloud browser, chờ CI xanh rồi merge). SUY ĐOÁN: không có.

## 22. P1.7 — Golden runner + demo motor-interlock + UI Watch + bench (plan, 2026-11-25)

**Prompt P1.7 (nguyên văn):** "Làm P1.7 theo AGENTS.md §9. Đọc: … → AMENDMENTS (A10, E6) → M1 §11–13, 14. Nhiệm vụ: golden runner (format 12.1, expectedFrom), demo examples/motor-interlock (4 kịch bản M1 §13), editor SCL tối thiểu + Watch table (qua server WS — KHÔNG Worker), benchmark M1 §12.4, docs/semantics.md (VERIFIED/UNVERIFIED), danh sách VERIFY (M1 §14) thành docs/verify-experiments-draft.md. Gate: 4 kịch bản đúng qua CLI và UI; bench ≥ 1000 scan/s (200 FB_Motor); mọi mục M1 §16."

**Tóm tắt hiểu biết (6 dòng):** (1) P1.7 là prompt "đóng gói" M1: mọi mảnh P1.1–P1.6 đã có (parser, typecheck, IR, interpreter, std, LAD) — P1.7 nối chúng thành chương trình chạy được từ file project + bằng chứng golden dạng YAML + UI tối thiểu + bench. (2) Golden runner chạy file `*.golden.yaml` (§12.1: sources + steps + expectedFrom) trên SoftPlc trực tiếp, mỗi file là 1 test case trong `pnpm test`. (3) Demo motor-interlock (§13) là 4 kịch bản A–D trên cùng FB_Motor — vừa là golden YAML, vừa là e2e CLI (`vcs golden run`) và UI (Playwright E6). (4) UI theo A10/E6: mô phỏng chạy trong server Node, web qua WS — KHÔNG Worker (§11 ghi Worker nhưng AMENDMENTS A10 thắng). (5) Bench §12.4: 200 FB_Motor × ~30 statement, ≥ 1000 scan/s; hiện trạng smoke P1.4 chỉ 519/533 scan/s — cần profile trước, tối ưu sau, không hạ ngưỡng. (6) `verify-experiments-draft.md` liệt kê mọi mục VERIFY (§14 + UNVERIFIED trong semantics) thành thí nghiệm chờ PLCSIM/S1 — P1.7 chỉ viết bản nháp, không chạy thí nghiệm (việc của chủ sản phẩm, M5/P5.9).

**Đọc:** PROMPTS P1.7 (dòng 242); M1 §11 (UI tối thiểu), §12.1–12.4 (golden format, số lượng, property, bench), §13 (demo + 4 kịch bản), §14 (14 mục VERIFY), §16 (9 tiêu chí nghiệm thu), §17 (mặc định); AMENDMENTS A10 (server Node thay Worker), E6, D2 (scanPeriodMs), D3 (introspection P1.4), D6 (diagnostic catalog), E5 (fround), E7 (examples/); STATE §19 (smoke 519/533 scan/s; OQ-151 port 56 golden; OQ-156 scanAt), §20 (OQ-174 port 34 golden; rủi ro callSys 2 Map/scan), §21 (OQ-182…196; LAD golden A–L); semantics §12–17 (18 điểm UNVERIFIED); open-questions OQ-161 (mở), OQ-105 (X-002/S1); AGENTS.md §9 (quy trình), §3 (dep graph), §11 (không sửa file sinh tay).

**Phát hiện quan trọng (quyết định thiết kế):**
1. **OB1.scl mẫu §13 hiện KHÔNG biên dịch được.** Nó dùng `"START_PB"`, `"RUN_CMD"` (tên tag trong `tags.yaml`) — typecheck P1.3 chỉ giải `"..."` thành DB/block (không thấy → SCL-T001 `tên chưa khai báo`, typecheck.ts:1434); không có chỗ nào trong `typecheck.ts`/`lower.ts`/`compile.ts` tra tag. P1.7 phải thêm giải tên tag vào compile (OQ-198): `CompileContext` nhận thêm bảng tag (từ `tags.yaml` qua `buildTagAddressMap`), `"NAME"` không phải DB/block → tra tag → lower thành abs ref; không thấy → T001. Không được "sửa demo dùng %I0.0" — §13 là spec-literal, tên symbol chính là ý nghĩa của tags.yaml.
2. **`compileProject` là mảnh còn thiếu đã được hẹn từ P1.4** (`extension.ts`: "chưa có nguồn program từ project file — việc đó là P1.7 `compileProject`"). Nó biên dịch nhiều file (SCL + LAD JSON) trong một ctx chung, trả `{program, diagnostics}`; CLI/server dùng nó để nạp `examples/motor-interlock` và để `vcs ir dump <dir>`.
3. **SoftPlc đã đủ API cho runner/UI mà không cần thêm `scanAt`** (OQ-156 → OQ-213: không thêm): `step(T, dt)` + `start/stop` + `read/write/force/unforce/listForces` + `snapshot/restore` + `getDiagnostics` (scanCount, faults). Runner lái scan qua `step()` theo quy tắc bảng E.
4. **Server chưa hề dùng `ControllerIntrospection`** (grep `sim-service/ws/routes`: 0 kết quả) và `SimulationBundle.controllers` đã có sẵn (builder.ts:69) — Watch đi qua đó, không cần API mới ở kernel.
5. **Web không được import vendor-siemens/runtime-iec** (rule `web-deps`: chỉ schemas/expr/hmi) — mọi compile/Watch đều qua server (REST/WS). Build ở web = POST lên server, không compile trong browser.

**Phạm vi:**
- Mới: golden runner (`packages/runtime-iec/src/golden/runner.ts` + test; file YAML ở `packages/runtime-iec/golden/*.golden.yaml`); `compileProject` (`packages/vendor-siemens/src/scl/compile-project.ts` + test); CLI `vcs golden run` (`apps/cli/src/commands/golden.ts`); `vcs run --scans N`; `vcs ir dump <dir>`; demo `examples/motor-interlock/` (project + tags + 3 file SCL + 4 golden YAML); server PLC wiring (`apps/server/src/plc.ts`: nạp + compile + `softPlcExtension`, dùng chung cho `serve`/`run` qua `@vcs/server`); WS `plc.*` (`protocol.ts` + `sim-service.ts` + `ws.ts`); web PLC Workspace (file tree + Monaco + Build/Save + Watch table + SimBar mở rộng scan/fault count); bench `bench/softplc.bench.ts` + baseline; `docs/verify-experiments-draft.md`; ADR-0008 (Monaco); `docs/semantics.md` §18.
- Tái dùng (không viết lại): `compileSclProgram`/`compileLad`/`programFromCtx` (ctx chung SCL+LAD); `SoftPlc` + `softPlcExtension` (P1.4, OQ-155/170); `buildTagAddressMap`/`parsePlcRef` (P1.4, OQ-137/138); `IrProgram`/`irToJson` (P1.3); `loadProject`/`nodeFS` (P0.2); `createSimulation` + `SimulationBundle.controllers` (P0.4); `SimulationService` (lệnh xếp hàng giữa lát, D4); WS protocol + `tags.delta` 10 Hz LWW (P0.5, OQ-033); SimBar/TagTable/DiagnosticsPanel (P0.6); `check-bench-regression.mjs` + `bench/baseline.json` (P0.7); fast-check seed cố định (P1.1).
- KHÔNG thuộc phạm vi: LAD editor đồ họa (§11: không bắt buộc trong M1); Worker transport (A10 thắng — KHÔNG làm); hot reload chương trình PLC khi Build (Build chỉ compile-check, OQ-208); PLCSIM/S1/thí nghiệm VERIFY (chỉ viết draft, M5/P5.9); S7/SimaticML (M5); M2 plant (P2.x); P0.9; sửa EBNF §4.2 / M1 §5/§13 (demo giữ nguyên văn, kể cả khi §13 có điểm lạ — xem bảng B–E); ADR khác ngoài 0008; `docs/facts/` mới.

**Thiết kế (8 điểm):**
1. **Golden runner — `packages/runtime-iec/src/golden/runner.ts`:** schema zod `GoldenFile {id, description?, config: {scanPeriodMs}, sources: [{file, text}], organization?, steps: [{t, set?, expect?, faults?, force?, unforce?, snapshot?, restore?}], expectedFrom}` (OQ-200: `force/unforce/snapshot/restore` là mở rộng ngoài §12.1 cho nhóm force/snapshot; `organization?` mặc định = organization của program; `set/expect` nhận ref `%M0.0`, `"DB".field`, tên tag). `loadGolden(text, fileName) → {golden, diagnostics}` (lỗi file → `GoldenError` có file+step, OQ-201 — không thêm mã catalog). `runGolden(golden) → {pass, failures[]}`: compile sources bằng `compileSclProgram`/`compileLad` trên ctx chung (LAD cần DB SCL biên dịch trước, OQ-214); `new SoftPlc(program, tagMap, {scanPeriodMs})` + `start()`; mỗi step theo quy tắc bảng E (OQ-199); `expect` so Real bằng `Object.is` sau fround hoặc `{approx, eps}`; `faults` so mã RuntimeFault trong `getDiagnostics()`; lỗi in rõ id + step + ref + mong đợi vs thực tế + nguồn IR (§12.1). Test discovery: `packages/runtime-iec/src/golden/runner.test.ts` duyệt `../golden/*.golden.yaml` (vitest `describe.each`), mỗi file = 1 test case — `pnpm test` chạy toàn bộ golden (OQ-211).
2. **`compileProject` — `packages/vendor-siemens/src/scl/compile-project.ts`:** `compileProject(files: Array<{path, text}>, opts: {tags: TagDef[]}) → {program, diagnostics}`. Discovery (OQ-202): đọc `plc/*.scl` + `plc/*.lad.json` trong thư mục project, sắp xếp theo tên file; biên dịch theo thứ tự tên tăng dần, LAD sau SCL (DB phải có trước khi LAD tham chiếu, OQ-188); file khác bỏ qua. Tag: `tags` từ catalog của `loadProject` → `buildTagAddressMap` → đưa vào ctx (OQ-198). DB numbering 1..n theo id đã sort (OQ-136, không đổi). Lỗi biên dịch → diagnostics gộp có file/line/col; compile fail → CLI/server dừng ồn ào (exit 2 / server không start), không chạy chương trình rỗng.
3. **CLI:** `vcs golden run <path>` (OQ-205): path là file `.golden.yaml` hoặc thư mục (đệ quy `*.golden.yaml`, sắp xếp); in từng file PASS/FAIL + tóm tắt; exit 0 hết xanh / 1 có fail / 2 lỗi file/CLI. `vcs run <dir> --scans N` (OQ-203): chạy orchestrator tới khi SoftPlc `scanCount` tăng N (đọc qua `bundle.controllers` + `isIntrospectable`); không có controller siemens → lỗi exit 2. `vcs ir dump <dir>` (OQ-204): dir mode = `compileProject` rồi `irToJson` (file mode cũ giữ nguyên). `vcs run`/`vcs serve` trên project có `plc/` → nạp qua `plc.ts` (điểm 4); project không có `plc/` → hành vi cũ không đổi (hello-tags).
4. **Server PLC wiring — `apps/server/src/plc.ts`:** `loadPlcExtensions(dir, model) → SimulationExtension[]`: nếu `plc/` tồn tại → đọc file → `compileProject` → `[softPlcExtension(program)]`, dùng `cfg.scanPeriodMs` từ controller def (`config.scanPeriodMs ?? simulation.plcScanMs`, D2); compile fail → throw có diagnostics (server không start). `main.ts`/`serve.ts` dùng helper này thay `SERVER_EXTENSIONS` cố định khi project có PLC; CLI `run` import helper từ `@vcs/server` (CLI đã phụ thuộc `@vcs/server`; server thêm link workspace `@vcs/vendor-siemens` + `@vcs/runtime-iec` — lockfile chỉ thêm importer). `softPlcExtension` không đổi (OQ-155: vẫn không thêm vào `SERVER_EXTENSIONS`/`CLI_EXTENSIONS` tĩnh — wiring là động theo project).
5. **Watch + editor qua server (A10/E6, KHÔNG Worker):** protocol additive, `PROTOCOL_VERSION` giữ 1 (tiền lệ P0.8). Client → server: `plc.watch {refs: string[]}`, `plc.unwatch`, `plc.write {ref, value}`, `plc.force {ref, value}`, `plc.unforce {ref}` (OQ-206). Server → client: `plc.values {simTimeMs, values: [string, TagValue][]}` — server poll `introspection.read` cho refs đang watch ở cùng nhịp 10 Hz với `tags.delta`, chỉ gửi khi đổi (LWW). `sim.state` thêm optional `plc?: {scanCount: number, faultCount: number}` (OQ-207) — SimBar hiện scan count + số RuntimeFault (§11). `plc.write` → `introspection.write` (sai kiểu → `TAG-E001` qua message `error`); `plc.force` → `introspection.force` (force thắng ghi, OQ-141; Watch hiện badge Force). Không có controller siemens → server trả message `error` với code `'PLC-NO-CONTROLLER'` (chuỗi tự do của message `error`, không đăng ký catalog — mã catalog chỉ cho diagnostic đã định nghĩa ở D6). REST: `GET /api/project` thêm `plcFiles: string[]` (additive); `POST /api/plc/build {files: [{path, text}]}` → compile-check, trả diagnostics (OQ-208: không hot reload — áp dụng chương trình mới cần restart server, ghi rõ trong UI); `POST /api/plc/files {path, text}` → Save, chỉ cho path trong `plc/` (chặn traversal, lỗi 400 nếu ra ngoài). Web: trang PLC Workspace (cây file trái từ `plcFiles`; Monaco editor SCL + marker Diagnostic từ Build; nút Build/Save; Watch table: thêm ref tay, giá trị realtime ≤ 10 Hz, cột write + checkbox Force; SimBar hiện có tái dùng + thêm scan/fault count). Monaco: xem OQ-209.
6. **Bench M1 §12.4 — `bench/softplc.bench.ts`:** chương trình bench = FB_Motor §13 × 200 instance (mỗi instance ~30 statement, 2 std call R_TRIG + TON — §12.4 mô tả "3 timer/edge" nhưng FB_Motor nguyên văn chỉ có 2; bench dùng nguyên văn, ghi rõ trong báo cáo, không bịa thêm call). Scan 10 ms sim; warm-up; 5 mẫu, lấy trung vị (tiền lệ bench orchestrator); ngưỡng **≥ 1000 scan/s, exit ≠ 0 nếu FAIL**; heap: sau warm-up chạy 2000 scan, heap tăng < 1 MB (OQ-210 — lấy bound từ test heap TagDB, không tune theo số đo). Kết quả merge vào `bench/results.json`; baseline mới `bench/baseline.json` thêm mục softplc (trung vị 5 lần, commit); `check-bench-regression.mjs` so softplc > 20% → warning (không fail, tiền lệ P0.7). `pnpm bench` chạy tagdb + orchestrator + softplc. **Profile trước, tối ưu sau:** chạy `node --cpu-prof` trên bench (hoặc timing theo pha) rồi mới sửa; ứng viên đã biết (chưa chứng minh — đo rồi mới chọn): (a) `callSys` cấp phát 2 Map/call/scan (600 cặp Map/scan — §20 rủi ro 3); (b) Frame/Ref cấp phát mỗi lần gọi FB (§19 smoke SUY ĐOÁN); (c) `viewFieldRef` mỗi lần truy cập field. Ràng buộc: không đổi ngữ nghĩa (toàn bộ golden + test cũ phải xanh); không cấp phát mới ở đường nóng sau tối ưu.
7. **`docs/verify-experiments-draft.md` (OQ-212):** bảng mỗi mục VERIFY: ID (V-01… từ M1 §14 mục 1–14 + UNVERIFIED trong semantics §12/§14/§15/§16/§17), câu hỏi, cách kiểm (project TIA S7-1500 + PLCSIM Advanced, hoặc mẫu S1), golden liên quan + `expectedFrom` hiện tại (`spec`) → đổi thành `plcsim` khi có kết quả, trạng thái (chưa làm). Không chạy thí nghiệm nào trong P1.7; không đổi `expectedFrom` của golden.
8. **`docs/semantics.md` §18 (mới):** golden runner + compileProject + Watch + bench — quy tắc nào VERIFIED (runner stepping, tag resolution, demo A–D qua test) / UNVERIFIED (ngữ nghĩa timer/counter/layout đã ghi từ §15–17 giữ nguyên — P1.7 không xác minh thêm cái nào, chỉ liệt kê lại + trỏ draft).

**Golden tính tay (bảng A–H; nguồn §12.1/§13 đã verify bằng tay — không sao chép số từ implementation):**
- **Bảng A — §12.1 `ton_basic_3s` (mẫu format, chu kỳ 100 ms):** IN lên t=200 → ET=0 tại t=200; t=300 ET=100; t=3100 ET=2900; t=3200 ET=3000, Q=true; t=3300 IN=false → ET=0, Q=false. (TON timestamp: ET = now − lúc IN lên; xem bảng E.)
- **Bảng B — Demo kịch bản A (chạy bình thường rồi trip overload, reset; scan 100 ms; đầu STOP_OK=OVL_OK=PERM=1):** t=0 RUN=0 FAULT=0; t=100 START=1 → RUN=1; t=200 START=0 → RUN=1; t=300 RUN_FB=1 → RUN=1, ET=0; t=400 OVL=0 → RUN=0 FAULT=1; t=500 OVL=1 → RUN=0 FAULT=1 (chốt); t=600 RESET=1 → FAULT=0 RUN=0; t=700 RESET=0 START=1 → RUN=1. Đã tính tay từng scan theo code FB_Motor (§13): tại t=400 `sSeal AND NOT OVL` set qFault trước khi `qFault` clear seal; tại t=600 `iReset AND iOverloadOk` clear fault trước khi seal-set (edge Q=0 nên không seal lại).
- **Bảng C — Kịch bản B (mất feedback, RUN_FB luôn 0):** t=100 START=1 → RUN=1; t=200 START=0 → RUN=1 (timer bắt đầu: ET=0 tại scan 200 vì seal mới lên ở scan 100, timer call ở scan 100 thấy seal=0); t=3100 → RUN=1, ET=2900; t=3200 → RUN=0 FAULT=1 (ET=3000 → Q → qFault → seal=0); t=3300 → RUN=0 FAULT=1, ET=0. Khớp §13 (ET=2900 tại 3100 chứng tỏ TON tính từ lúc IN lên, không phải cộng dồn từ scan đầu).
- **Bảng D — Kịch bản C/D (permissive):** C: PERM=0 khi đang chạy → RUN=0, FAULT=0 (không set qFault — chỉ clear seal); PERM=1 lại → vẫn RUN=0 (cần cạnh START mới — `sStartEdge.Q` đã qua). D: START khi PERM=0 → không chạy (điều kiện seal đòi `iPermissive`).
- **Bảng E — Quy tắc step của runner (chứng minh từ `SoftPlc.step`, softplc.ts:410–448):** lưới scan đều: lần `step()` đầu rebase `lastScanTimeMs = simTimeMs`; mỗi scan tại `lastScanTime + k·period`. Runner: với các step YAML theo thời gian tăng dần t₀<t₁<…: gọi `step(tᵢ₋₁, tᵢ − tᵢ₋₁)` (step đầu `step(t₀, 0)` = no-op, chỉ kiểm trạng thái đầu). Kiểm chứng với bảng A: t₀=0 → no-op; t=100 → rebase 0, scan tại 100; t=200 → scan tại 200 (ET=0); t=300 → ET=100; gap 300→3100 → 28 scan tại 400…3100 (ET=2900) ✓. Hệ quả: gap `(tᵢ − tᵢ₋₁)` phải chia hết cho `scanPeriodMs`, không thì `GoldenError` (OQ-199); `t` giảm → `GoldenError`.
- **Bảng F — Bench baseline (số đo thật P1.4, STATE §19):** 200 FB latch × 2000 scan: 519 scan/s (3,86 s) và 533 scan/s (3,75 s); ~1,9 ms/scan, ~9,6 µs/FB call. Mục tiêu ≥ 1000 scan/s ⇒ cần nhanh ≥ 1,9× (≤ 1,0 ms/scan, ≤ 5,0 µs/FB). Chương trình bench P1.7 nặng hơn smoke P1.4 (FB_Motor §13 đầy đủ thay cho FB latch) nên số đo P1.7 không so trực tiếp với 519/533 — baseline mới đo ở P1.7, ngưỡng giữ 1000.
- **Bảng G — Tồn kho golden TS hiện có (nguồn port sang YAML):** P1.4: interpreter 22 + softplc 33 + softplc-scan 57 + softplc-snapshot 20 (+ arithmetic 17 cases §19) — nhóm §12.2 của P1.4 = 56 golden (OQ-151); P1.5: golden scan 37 (bảng A–P, §20) — nhóm §12.2 của P1.5 = 34 (OQ-174); P1.6: golden scan 12 (bảng A–L, §21) — nhóm LAD §12.2 = 8. Port không sao chép số từ implementation: giá trị kỳ vọng lấy từ bảng tính tay trong STATE §19/§20/§21 (đã verify ở các prompt đó); runner chạy YAML là kiểm độc lập lần nữa — YAML nào đỏ thì lỗi ở khâu port hoặc ở code cũ (báo, không sửa kỳ vọng).
- **Bảng H — Tồn kho YAML đích (§12.2 + demo, OQ-211):**

  | Nhóm (§12.2) | YAML | Nguồn |
  |---|---|---|
  | Bit logic / contact / coil / set / reset | 8 | Mới tính tay (P1.7) — P1.4 không có bảng golden riêng cho nhóm này |
  | R_TRIG / F_TRIG / SR / RS | 8 | Port P1.5 (bảng edge/bistable) |
  | Timer TON/TOF/TP/TONR (PT=0, IN dao động, không gọi vài scan) | 14 | Port P1.5 (bảng timer) |
  | Counter CTU/CTD/CTUD (R/LD ưu tiên, biên max/min) | 10 | Port P1.5 (bảng counter) |
  | Toán/so sánh/convert/làm tròn/tràn số/chia 0 | 14 | Port P1.4 (bảng số học §19, 17 cases → chọn 14) + mới cho convert |
  | Điều khiển luồng (IF/CASE/FOR/WHILE/REPEAT/EXIT/CONTINUE/RETURN, giới hạn vòng lặp) | 8 | Port P1.4 (interpreter tests) |
  | Gọi block: FC trả giá trị, FB + instance DB, multi-instance, IN_OUT, TEMP | 8 | Port P1.4 (softplc tests) |
  | Bộ nhớ & địa chỉ: chồng lấn %MW/%MB, big-endian, bit trong DB, layout struct | 8 | Port P1.1 (bảng A–C) + P1.4 (memory tests) |
  | Scan: process image I/Q, OB100 1 lần, cyclic OB, STOP/RUN/reset | 6 | Port P1.4 (softplc-scan tests) |
  | Force/snapshot/restore | 4 | Port P1.4 (softplc-snapshot tests) — cần key `force/snapshot/restore` (OQ-200) |
  | LAD (series/parallel/box/negated coil/edge) | 8 | Port P1.6 (bảng A–L → chọn 8) |
  | E2E demo motor-interlock | 4 | Bảng B–E (§13) |
  | **Tổng** | **100** | Vượt sàn §16.2 (≥ 80); runner assert ≥ 80 + đủ minima từng nhóm |

**Dependencies mới:**
- `packages/runtime-iec`: thêm dep trực tiếp **`yaml@2.9.1`** (đã có trong cây qua `@vcs/schemas`; phát hành 2024, thỏa ≥ 14 ngày) + **`zod@4.6.7`** (đã có trong cây qua schemas/vendor-siemens). Lockfile chỉ thêm 2 importer (tiền lệ P1.1/P1.6). Không dep mới nào khác cho runner.
- `apps/web`: **`monaco-editor`** (phiên bản ghim ở triển khai, kiểm ngày phát hành ≥ 14 ngày bằng `npm view` trước khi thêm — như P1.6 đã làm với zod; nếu bản mới nhất < 14 ngày thì lấy bản trước đó đủ tuổi). Dep lớn → **ADR-0008** (AGENTS §5). Nạp worker qua Vite `?worker` (không thêm plugin monaco vite). Nếu build Vite gặp vấn đề với worker → dừng, báo (không tự đổi sang textarea — đó là đổi spec §11).
- `apps/server`: thêm link workspace `@vcs/vendor-siemens` + `@vcs/runtime-iec` (chỉ importer, lockfile). CLI đã có vendor-siemens; `vcs golden` import runner — ưu tiên import qua `@vcs/vendor-siemens` re-export để khỏi thêm link cho CLI; nếu re-export làm mờ ranh giới thì thêm link `@vcs/runtime-iec` trực tiếp cho CLI + ghi rõ trong triển khai.
- Không dep mới cho bench (dùng `node --cpu-prof` có sẵn).

**Test target (≥ 163 mới, tổng ≥ 1912):**

| Nhóm | File | Số lượng |
|---|---|---|
| YAML golden (100) | `packages/runtime-iec/golden/*.golden.yaml` (chạy qua runner.test.ts) | 100 (bảng H; mỗi file = 1 test case) |
| runner unit (20) | `packages/runtime-iec/src/golden/runner.test.ts` | schema lỗi (thiếu field, expectedFrom sai); stepping rule (gap không chia hết, t giảm); approx Real; faults; force/snapshot/restore; lỗi compile (SCL-T001 + vị trí); LAD source; `set` tên tag vs abs vs DB field |
| compileProject (12) | `packages/vendor-siemens/src/scl/compile-project.test.ts` | discovery (sắp xếp, bỏ file lạ); tag `"NAME"` → abs (OQ-198) + T001 khi không thấy; multi-file FB+OB+DB; LAD sau SCL; lỗi gộp nhiều file; dir rỗng; DB numbering 1..n |
| CLI (10) | `apps/cli/src/commands/golden.test.ts` (+ `run.test.ts`, `ir.test.ts`) | golden run pass/fail/exit 0/1/2; `--scans` đúng N scan; `--scans` không có PLC → exit 2; `ir dump <dir>`; `run examples/motor-interlock` in cuối RUN_CMD (spawn thật, tiền lệ run.test.ts) |
| server WS (8) | `apps/server/src/ws.test.ts` + `sim-service.test.ts` | plc.watch → plc.values đổi mới gửi; plc.write sai kiểu → error TAG-E001; plc.force/unforce + listForces; watch ref sai → error; không có PLC → error; sim.state có `plc.scanCount` |
| web unit (10) | `apps/web/src/store.test.ts` + `ws-client.test.ts` + `sclLanguage.test.ts` | apply plc.values (LWW); gửi plc.watch/write/force; Monarch SCL: keyword/comment/string/number đăng ký đúng (không render component — tiền lệ P0.6) |
| property (2) | `packages/runtime-iec/src/golden/property.test.ts` | timer §12.3 (Q TON ⇔ IN liên tục ≥ PT); counter §12.3 (CV không vượt biên) — fast-check, seed cố định |
| e2e (1) | `apps/web/e2e/e6.spec.ts` | E6: motor-interlock qua UI — serve demo, START qua Watch write, RUN_CMD=1; OVL=0 → FAULT=1; RESET → FAULT=0 (kịch bản A rút gọn) |

Tổng bảng = 100+20+12+10+8+10+2+1 = **163 test mới** (tổng ≥ 1912). Coverage: giữ ngưỡng hiện có (runtime-iec/vendor-siemens ≥ 85% lines; web không có ngưỡng coverage — tiền lệ P0.6). Thứ tự triển khai đề xuất: compileProject (tag resolution) → demo project + golden A–D → runner + YAML port theo nhóm → CLI golden/run/ir → bench profile + tối ưu → server plc.* + web Watch/editor → verify-experiments-draft + semantics §18 (test viết cùng từng bước).

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo M1 §2 + dep graph (runner ở runtime-iec; compileProject ở vendor-siemens; plc.ts ở server; web chỉ qua REST/WS); `GoldenError` thay vì mã catalog mới; thứ tự triển khai trên; demo giữ nguyên văn §13 (kể cả tên tag `"..."`); bench dùng FB_Motor §13 nguyên văn (2 std call/instance, ghi rõ không đủ 3 như §12.4 mô tả); `pnpm bench` chạy 3 bench. **Tier B (mặc định + ghi OQ):** OQ-197 (X-002/S1 không chặn P1.7 — làm theo M1 §11–13, tiền lệ OQ-105/121/152/179/182); OQ-198 (tag `"NAME"` → abs qua ctx tags; không thấy → T001); OQ-199 (quy tắc step bảng E; gap không chia hết → GoldenError); OQ-200 (key YAML mở rộng force/snapshot/restore; approx Real; faults; organization? mặc định = program); OQ-201 (lỗi runner = GoldenError; exit 0/1/2); OQ-202 (discovery `plc/*.scl` + `plc/*.lad.json`, tên tăng dần, LAD sau SCL); OQ-203 (`--scans N` đếm scanCount SoftPlc); OQ-204 (`ir dump <dir>` = compileProject); OQ-205 (`vcs golden run` file/thư mục); OQ-206 (WS `plc.*`, 10 Hz LWW, controller đầu tiên introspectable); OQ-207 (`sim.state.plc?` additive); OQ-208 (Build compile-check, không hot reload; Save chỉ trong `plc/`); OQ-209 (Monaco + ADR-0008 + Monarch tối thiểu); OQ-210 (heap bench < 1 MB/2000 scan; profile trước); OQ-211 (100 YAML; assert ≥ 80 + minima nhóm); OQ-212 (draft VERIFY, không chạy thí nghiệm); OQ-213 (không thêm `scanAt` — OQ-156 quyết xong); OQ-214 (LAD YAML cần DB SCL trước); OQ-215 (layout demo: stepMs/plcScanMs 100, controller `builtin/siemens`); OQ-216 (Watch write/force qua introspection; sai kiểu → TAG-E001; force có badge). **Tier C (không có mục mới):** không mục nào chặn P1.7 — OQ-105 (X-002/S1) vẫn mở từ P1.2, không chặn (OQ-197 ghi rõ lý do); OQ-161 vẫn mở, không chặn (demo dùng layout §3.5 hiện tại; nếu OQ-161 lật, bảng P + golden layout đổi theo + SCR); nếu khi triển khai phát hiện §11–13 thiếu quy tắc mà chỉ mã thật/PLCSIM mới quyết được → ghi OQ/SCR, không tự nới lỏng. **Triển khai liên tục (chủ sản phẩm 2026-11-25 12:11 +07):** plan không có tier C → sau plan, triển khai → tự kiểm gate → PR → merge, không dừng chờ.

**Rủi ro + cách kiểm:** (1) **Bench không đạt 1000 scan/s sau tối ưu** — rủi ro lớn nhất P1.7: smoke P1.4 chỉ ~520; nếu profile cho thấy cổ chai là kiến trúc interpreter (không phải cấp phát) thì tối ưu có thể chạm ngữ nghĩa. Giảm thiểu: profile trước (OQ-210), tối ưu từng bước nhỏ có đo lại sau mỗi bước, giữ toàn bộ golden xanh; nếu 3 lần tối ưu không đạt → dừng theo AGENTS §9 (gate hỏng 3 lần), báo nguyên nhân + đề xuất thu hẹp (vd bench với FB latch thay FB_Motor đầy đủ — nhưng đó là đổi §12.4, cần chủ sản phẩm quyết, tier C). Không hạ ngưỡng 1000. (2) **Tag `"NAME"` làm đổi hành vi typecheck cũ** — `"NAME"` trước đây luôn T001; nay tag hợp lệ → lower thành abs. Giảm thiểu: thứ tự giải — DB/block trước, tag sau (tag không được che tên DB/block); test hồi quy: `"..."` không phải tag vẫn T001; golden IR JSON cũ không đổi (kiểm bằng diff). (3) **Monaco build rắc rối trên Vite/Windows** — worker + CSS + bundle lớn. Giảm thiểu: ADR-0008 ghi rõ cách nạp; kiểm build + e2e trên CI windows (job test windows chạy build? — CI `check` chạy build? nếu CI không build web thì e2e ubuntu là bằng chứng; ghi rõ trong triển khai). Nếu Monaco chặn build → dừng, báo (không tự thay editor). (4) **YAML port sai lệch TS golden** — 100 file viết tay, lỗi đánh máy cho số kỳ vọng sai. Giảm thiểu: port theo bảng tính tay STATE (không sao chép từ code), runner là kiểm độc lập; file nào đỏ thì tra bảng gốc trước khi nghi code. (5) **OQ-161 lật** — golden layout/memory đổi theo; test ghim số hiện tại, đổi kỳ vọng chỉ kèm SCR (tiền lệ P1.5/P1.6). (6) **Watch realtime qua WS chậm/lệch** — poll 10 Hz + LWW; nếu SimBar scan count và Watch lệch nhau do nhịp khác nhau → ghi chú trong UI (Watch ≤ 10 Hz theo spec §11, không cam kết từng scan).

**Kết quả (triển khai 2026-11-25, commit `feat(m1): P1.7 golden runner + demo + Watch + bench`):**

- **Test mới: 178, tổng 1927/1927** (1749 + 178 — gate đầy đủ đếm thật,
  hơn đếm tay 1):
  YAML 101 (97 `packages/runtime-iec/golden/` + 4 demo) + runner unit 22 +
  compileProject 12 + property 2 (TON/CTUD, fast-check seed 20261125) +
  server PLC 10 (`apps/server/src/plc.test.ts`) + CLI 15 (golden 6 + run-plc 6
  + ir-dir 3) + web unit 13 (store 6 + ws-client 2 + plc-helpers 5) + e2e E6 1
  + hồi quy interpreter 1 (TEMP/instance độc lập — xem dưới).
- **Gate đầy đủ (bản sao sạch `/tmp/vcs-p17v`, `git archive ad4e625` +
  `pnpm install --frozen-lockfile` exit 0; log `/tmp/p17-gate-*.log`):**
  lint **0**, typecheck **0**, depcheck **0** (121 module), test
  **1927/1927 (76 file)**, test:e2e **6/6** (E1–E6, 20.8 s),
  review:cheats **SẠCH** (186 file), diagnostics --check **khớp** (51 mã),
  build **OK** (3 task), bench **exit 0**: TagDB set/get 42,502,739 ops/s
  PASS + flush 0.14 µs PASS + heap −0.05 MB PASS; orchestrator 331,091
  steps/s PASS; **softplc 1730 scan/s PASS** (ngưỡng ≥ 1000) + heap +0.22 MB
  PASS. Gate đỏ 2 lần trong quá trình chạy (lint 11 lỗi + typecheck 2 lỗi
  ở code mới; depcheck 132 lỗi giả do quét `dist/` — xem lệch 16, 17),
  sửa đúng gốc rồi amend, gate cuối xanh toàn bộ.
- **OQ-197…216 đóng (đã áp dụng); OQ-217 mới (tier B, đã áp dụng, xem
  open-questions.md); OQ-161 vẫn mở.**
- **ADR-0008** (Monaco 0.57.0); `docs/semantics.md` §18 mới;
  `docs/verify-experiments-draft.md` mới (M1 §14 mục 1–14 + 13 mục ngoài,
  CHƯA chạy thí nghiệm nào).

**Lệch so với plan §22 (ghi rõ, không sửa plan ngược):**

1. **Demo DB đổi tên:** `plc/db.scl` → `plc/FB_Motor_DB.scl`. Cả hai kiểu
   sort đều biên dịch sai với `db.scl` (case-sensitive: OB1 trước db →
   T001 `FB_Motor_DB`; case-insensitive: db trước FB → T001 `FB_Motor`).
   Sort là case-insensitive (OQ-202 bổ sung).
2. **Bug thật P1.3 — cross-file DB instance:** `TypecheckResult.dbs` chỉ có
   DB file hiện tại; `lower.ts` tra `checked.dbs` → gọi instance DB ở file
   khác ném `lower: không tìm được FC ...` dù typecheck chấp nhận. Sửa:
   `dbs: new Map([...ctx.dbs, ...this.dbs])` (file hiện tại thắng khi trùng
   tên). Chưa từng nổ vì P1.4 đặt FB+DB+OB trong một file. Demo 3 file là
   hồi quy. FC cross-file đã probe: đúng cả hai vị trí (statement/expression).
3. **Bug thật — SoftPlc không bao giờ start qua server/CLI:** `SoftPlc`
   khởi tạo STOP; chỉ golden runner gọi `start()`. Sửa:
   `startPlcControllers(bundle)` trong `apps/server/src/plc.ts`, gọi ở
   `SimulationService.run()`/`step()` + CLI `runCommand`. Hồi quy:
   `plc.test.ts` "sim.command run → scanCount ≥ 2".
4. **Bug thật (E6 phát hiện) — Build status trống khi build sạch:**
   `PlcWorkspace` hiện status theo `diagnostics.length === 0 → ''` nên
   build thành công không diagnostic thì không hiện gì. Sửa: theo
   `plcFiles.length === 0 → ''` (chưa build), có file + không lỗi →
   "Build OK".
5. **E6 phải Force input (OQ-141), không Write:** write `%I` chỉ tới lần
   latch kế (scan latch %I từ IoBus/TagDB rồi mới áp force). Test cũ chỉ ghi
   START_PB=true (thiếu STOP_OK/OVL_OK/PERM) và ghi khi đang chạy → RUN_CMD
   không bao giờ lên. Sửa E6: Watch 5 ref → ghi true khi IDLE → poll true
   → Force từng cái → Run → RUN_CMD TRUE → Reset → FALSE, scan 0. Nút Force
   force giá trị đang hiển thị. `afterAll` kill cả process group (pnpm
   spawn để lại server chiếm 4171).
6. **101 YAML thay vì 100:** bitlogic 9 (plan 8) + arith 14 (plan 14, đã
   đúng) — inventory test assert tổng ≥ 100 + minima nhóm nên 101 vẫn đạt.
7. **Property test ở `packages/vendor-siemens/src/golden/property.test.ts`**
   (plan ghi nhầm `packages/runtime-iec/src/golden/property.test.ts`).
8. **Không có `sclLanguage.test.ts`** (plan liệt kê trong web unit):
   Monarch đăng ký chưa có test unit; e2e E6 (editor hiện + Build OK) là
   bằng chứng. Web unit thực tế 13 (store 6 + ws-client 2 + helpers 5).
9. **Server WS test ở `apps/server/src/plc.test.ts` (10 test)** thay vì
   `ws.test.ts` + `sim-service.test.ts` như plan ghi (8 test).
10. **CLI 15 test thay vì 10** (golden 6 + run-plc 6 + ir-dir 3).
11. **Thêm ngoài plan (nhỏ, có lý do):** `GET /api/plc/files?path=` (editor
    cần ĐỌC file; 404 khi thiếu, 400 khi thoát `plc/`); OQ-217 fail-fast
    PLC (tier B, quyết lúc triển khai).
12. **Root `package.json` suýt ghi đè** (lệnh `cp` nhiều nguồn vào thư mục
    — xem AGENTS.md bài học): phát hiện qua `git status`, khôi phục bằng
    `git checkout -- package.json`; thay đổi hợp lệ duy nhất là 1 dòng
    script `bench`.
13. **`compilePlcDir` thiếu export** ở `apps/server/src/index.ts` (2 test
    ir-dir lỗi `TypeError: compilePlcDir is not a function`): thêm export.
14. **Monaco worker:** `monaco-editor/esm/vs/editor/editor.worker?worker`
    không resolve dưới Vite 8/Rolldown; đúng là
    `monaco-editor/editor/editor.worker.js?worker`. Monaco ghim **0.57.0**
    (2026-09-24, ≥ 14 ngày); 0.58.0 ra 2026-11-23 mới 2 ngày — loại.
15. **Deps:** lockfile +46 dòng vs plan commit (runtime-iec yaml+zod +6;
    server + CLI workspace links +9; web monaco-editor 0.57.0 +31). Chỉ
    importer, không đổi version ngoài.
16. **Gate tìm ra: depcheck quét `apps/web/dist/`** — config chỉ loại trừ
    `node_modules`/test, không loại `dist/`; chunk Monaco có circular
    import nội bộ do bundler sinh → 132 lỗi giả, depcheck exit 26 (lần
    chạy đầu trước khi build thì exit 0 nên không lộ). Sửa đúng gốc:
    `.dependency-cruiser.cjs` thêm `/dist/` vào `exclude` (build output
    không phải source; không nới lỏng rule nào cho source). Sau sửa:
    depcheck exit 0 với `dist/` còn nguyên, 121 module.
17. **Gate tìm ra: 11 lỗi lint + 2 lỗi typecheck ở code mới P1.7**
    (nửa đầu chỉ chạy vitest nên không lộ): `runUntilScans`/`main`
    async không await → sync; 2 arrow trả void shorthand → thêm `{}`;
    `as unknown` thừa; template literal với số → `String(...)`;
    `afterAll` async không await; disable comment cho rule
    `react-hooks/exhaustive-deps` không tồn tại trong config → xóa
    (AGENTS §5 cấm eslint-disable); `fmt` dùng `??` thừa +
    `expected !== null` thừa; property test thiếu `id` trong
    `SoftPlcConfig`. Sửa code, không sửa kỳ vọng; amend vào commit.

**Bench — tối ưu interpreter (profile trước, từng bước có đo, golden xanh
sau mỗi bước; baseline 127 scan/s, heap PASS):**

| Bước | Thay đổi | Kết quả |
|---|---|---|
| A | Index DB theo tên (`#dbsByName`) thay quét tuyến tính `program.dbs` mỗi lần gọi FB | 127 → 127 (0× — quét DB không phải cổ chai; giữ lại) |
| B | Fast path `callFb` (instance dbField + mọi arg scalar + không IN_OUT): resolve view/offset/field một lần lúc compile, ghi/đọc trực tiếp `writeMemValue`/`readMemValue` | 127 → 618 (4.9×) |
| C | `createFrame` dùng chung Map rỗng cho section không có biến (mọi ghi frame map đều qua `byName`; vòng reset mặc định vẫn chạy khi section có biến) | 618 → 760 (1.23×) |
| E | `viewFieldRef` tính trước offset + field lá lúc compile (canonical layout: fields DB đầu tiên mỗi FB; constructor kiểm chứng mọi DB cùng FB cùng layout, lệch → slow path) | 760 → **1652–1660 (2.17×) — PASS** |

- Tổng **127 → ~1660 scan/s (13×)**, ngưỡng ≥ 1000 đạt với biên ~66%;
  heap +0.17–0.19 MB/2000 scan PASS. "set TextDecoder" 21.6% trong profile
  tsx là artifact của tsx (không có `TextDecoder` trong code; profile CLI
  dist không thấy) — không truy tiếp vì bench A/B đã cho đáp án.
- **Không làm Opt D** (callSys tái dùng Map theo site): không cần vì đã vượt
  ngưỡng; ghi làm cơ hội sau (ước ~800 Map/scan).
- **Test hồi quy mới** (`softplc.test.ts`, +1): hai instance cùng FB độc
  lập + TEMP về 0 ở đầu mỗi lần gọi. Kiểm chứng bằng mutation: bỏ vòng
  reset frame → test đỏ (`[0,5]` thay vì `[0,0]`) — test thực sự ghim bất
  biến, không phải test trang trí. Lưu ý tính tay: `#qCnt` gán TRƯỚC khi
  `#sCnt` tăng nên trễ 1 scan (`[0,0],[0,0],[1,0],[2,0],[2,1]`).
- **Rủi ro còn lại:** bench đo trên VM share 1.5 CPU — số tuyệt đối dao động
  theo tải (1652 vs 1660 giữa 2 lần chạy); biên 66% đủ lớn. CI bench job
  là manual/nightly (skipped ở PR) nên gate bench là local.

## 23. P0.9 — PWA shell + ADR HTTPS cho LAN (plan, 2026-11-25)

**Prompt P0.9 (nguyên văn):** "Làm P0.9 theo AGENTS.md §9. Đọc: … → docs/skills/SKILL-ui-pwa-hmi.md §9 (PWA) + M0 §8.2–8.3. Nhiệm vụ: PWA tối thiểu cho apps/web: manifest, service worker (precache tài nguyên tĩnh; KHÔNG cache /api và WebSocket), trang offline, thông báo bản cập nhật, chế độ kiosk (?kiosk=1, Fullscreen, Wake Lock có kiểm tính khả dụng). Ghi ADR về HTTPS cho truy cập LAN (service worker chỉ chạy trên HTTPS/localhost) — đề xuất phương án (mkcert/reverse proxy) vào OWNER-INBOX mục D, KHÔNG tự đổi bind mặc định. Gate: Playwright: manifest hợp lệ, service worker đăng ký trên localhost, offline fallback hiện khi server tắt, /api không bị cache."

**Tóm tắt hiểu biết (7 dòng):** (1) P0.9 là prompt tùy chọn ngoài M0–M5 (skill UI §9): PWA tối thiểu cho `apps/web` — cài đặt như ứng dụng, kiosk cho tablet witness, trang offline — nhưng **không** phải chạy mô phỏng offline (mô phỏng chạy trên server Node, A10/E6). (2) Hiện trạng web: React 19 + Vite 8.3.7 + Tailwind 4 + Monaco 0.57.0, **chưa có** manifest/SW/kiosk (grep `kiosk|serviceWorker|manifest` trong `apps/web/src` + `apps/server/src`: 0 kết quả); `index.html` chỉ có viewport + title. (3) Server phục vụ `apps/web/dist` qua `@fastify/static` (prefix `/`, không header cache riêng, **không** SPA fallback — OQ-057) — SW/manifest/offline.html nằm trong dist là phục vụ được, nhưng cần header `no-cache` riêng cho `sw.js` + manifest (OQ-223). (4) SW chỉ sống trên secure context: `localhost` OK, `http://192.168.x.x` KHÔNG — quyết HTTPS cho LAN là việc của owner (D-007), P0.9 chỉ viết ADR đề xuất, không đổi bind, không thêm TLS vào server. (5) Cập nhật: banner "Có bản mới — tải lại", **không** tự reload giữa lúc đang chạy/chỉnh sửa (skill §9). (6) Kiosk `?kiosk=1`: Fullscreen cần user gesture, Wake Lock xin lại khi tab hiện lại, chặn pull-to-refresh/zoom ngoài ý muốn. (7) Gate P0.9 = Playwright E7 (manifest, SW đăng ký, offline fallback, /api không cache) + full gate hiện có giữ xanh.

**Đọc:** PROMPTS P0.9 (dòng 192); skill UI §9 (toàn bộ) + §10 (lỗi hay gặp: "cache nhầm `/api`", "PWA trên HTTP LAN không chạy") + §11 checklist PWA; M0 §8.2 (server: bind 127.0.0.1, `--host 0.0.0.0` in cảnh báo; static `@fastify/static` fallback `index.html`) + §8.3 (web: khung, Sim bar, Tags, Zustand, WS tự nối lại, i18n vi/en, a11y); AMENDMENTS A10/E6 (server Node, không Worker), D6 (mã diagnostic — P0.9 không thêm mã mới), D8 (file sinh tay); STATE §13 (P0.6: web unit test pure logic node, không jsdom; e2e workers: 1, webServer `vcs serve examples/hello-tags` port 4170) + §22 (P1.7: Monaco worker qua `?worker`; depcheck loại `/dist/`); `apps/web/vite.config.ts` (proxy /api + /ws → 127.0.0.1:4170, build ra dist); `apps/server/src/server.ts:112` (fastifyStatic, không setHeaders); `apps/web/src/App.tsx` (`wsUrl()` đã chọn `wss:` khi `https:` — WSS không cần sửa code khi lên HTTPS); `apps/web/src/main.tsx` (StrictMode — đăng ký SW phải idempotent); OWNER-INBOX D-005 (đã quyết B: làm P0.9 ngay; ADR đề xuất phương án, không đổi bind).

**Phát hiện quan trọng (quyết định thiết kế):**
1. **Plugin: `vite-plugin-pwa@2.0.0` (generateSW, Workbox 7.4.1)** — đã kiểm bằng `npm view`: bản 2.0.0 phát hành **2026-10-03** (53 ngày tuổi, thỏa quy tắc ≥ 14 ngày); peer `vite ^3–^8` khớp Vite 8.3.7; là **devDependency build-time** (SW sinh ra ở `vite build`, không phải runtime dep của app) nên không cần ADR riêng cho plugin (tiền lệ P0.5 tsup; khác P1.7 Monaco là dep runtime lớn → ADR-0008). Ghim chính xác `2.0.0`, lockfile. Phương án SW viết tay bị loại: phải tự sinh precache manifest theo hash build + tự quản lifecycle — đúng việc plugin đã làm, viết tay là phát minh lại Workbox.
2. **Navigation fallback = trang offline riêng, không fallback về shell đã cache (OQ-219).** Shell không server là app nửa chết (tags rỗng, nút sim chết, WS reconnect chạy vô ích); `offline.html` nói rõ "không kết nối được server" + nút "Thử lại" mới là trạng thái thật. Workbox: navigation `NetworkFirst` → fallback `createHandlerBoundToURL('/offline.html')`.
3. **`/api` và `/ws` không bao giờ qua cache (OQ-220).** Workbox chỉ cache GET theo rule mình khai; runtimeCaching = `networkOnly` cho `/api/*`; `/ws` là upgrade WebSocket, không phải fetch event nên SW không chạm được — ghi rõ trong semantics để không ai "sửa" sau này. POST/PUT không cache (Workbox mặc định GET-only).
4. **Server phải set header cho `sw.js` + manifest (OQ-223).** `@fastify/static` mặc định không set `Cache-Control`; SW/manifest bị HTTP cache giữ sẽ làm cập nhật chậm/mất. Sửa nhỏ ở `server.ts` (`setHeaders` khi path là `/sw.js` hoặc `/manifest.webmanifest` → `no-cache`); asset khác giữ mặc định. Đây là thay đổi server duy nhất của P0.9.
5. **Icon không cần dep mới (OQ-224).** Nguồn SVG vẽ tay `apps/web/public/icons/icon.svg`; PNG 192/512 + maskable 512 + apple-touch-icon 180 sinh bằng script `scripts/gen-pwa-icons.mjs` dùng Playwright chromium screenshot (`@playwright/test` đã có ở root, không thêm dep); PNG commit vào repo, script ghi cách sinh lại.
6. **Kiosk là lớp phủ UI, không phải trang riêng.** `?kiosk=1` đọc ở `main.tsx` → store slice `pwa.kiosk`; App ẩn header controls + tab PLC Workspace (chỉ xem Tags + Sim bar + diagnostics — OQ-226); Fullscreen/Wake Lock là hàm trong `pwa.ts`, gọi từ nút bấm (không tự chạy khi load — trình duyệt chặn + gây bất ngờ). Thoát kiosk = nút bấm, không khóa hẳn.

**Phạm vi:**
- Mới: `apps/web/public/manifest.webmanifest` + `apps/web/public/icons/*` (SVG nguồn + PNG sinh) + `apps/web/public/offline.html` (tĩnh, song ngữ — OQ-232); `apps/web/src/pwa.ts` (đăng ký SW qua `virtual:pwa-register`, state cập nhật, helper kiosk/fullscreen/wake-lock, hàm thuần để unit test); `apps/web/vite.config.ts` (+ plugin `VitePWA`); `apps/web/package.json` (+ `vite-plugin-pwa@2.0.0` devDep); `apps/web/index.html` (link manifest, `theme-color`, `apple-touch-icon`); `apps/web/src/main.tsx` (đăng ký SW + đọc `?kiosk=1`); `apps/web/src/App.tsx` + `apps/web/src/store.ts` (slice `pwa`: `updateAvailable`, `kiosk`, `wakeLockSupported/held`; banner cập nhật + kiosk bar); `apps/web/src/i18n/{vi,en}.ts` (key `pwa.*`, `kiosk.*`); `apps/server/src/server.ts` (header `no-cache` cho `sw.js` + manifest — OQ-223); `scripts/gen-pwa-icons.mjs`; `apps/web/e2e/e7.spec.ts` (E7 — xem Test target); `docs/adr/0009-https-lan.md` (ADR HTTPS cho LAN — xem dưới); `docs/semantics.md` §19 (mới); `docs/verify-owner-guide.md` thêm mục kiểm tay kiosk trên tablet thật (xem Rủi ro 3).
- Tái dùng (không viết lại): WS client + reconnect + banner `lastError` (P0.6 — trạng thái mất kết nối đã có; offline là tầng SW, không sửa WS); `wsUrl()` (đã chọn `wss:` khi `https:`); i18n vi/en; e2e helpers (`gotoTags`, `resetSim`); `scripts/ensure-web-dist.mjs` (E7 chạy trên dist đã build như E1–E6); `test:e2e` (không đổi script).
- KHÔNG thuộc phạm vi: TLS trong server / đổi bind mặc định (D-005, D-007 quyết sau); push notification, background sync (skill §9: chưa có yêu cầu); SW ở `vite dev` (OQ-231); PWA cho `examples/` khác ngoài web chính; sửa E1–E6; sửa M0 §8.2–8.3 (P0.9 ngoài spec, không sửa spec); ADR khác ngoài 0009; `docs/facts/` mới; thay icon "đẹp" (cosmetic, thay sau).

**Thiết kế (7 điểm):**
1. **Manifest** (`public/manifest.webmanifest`, OQ-225): `name` "Virtual Commissioning Studio", `short_name` "VCS", `start_url` "/", `scope` "/", `display` "standalone", `lang` "vi" (cố định), `theme_color` "#111827" (khớp header dark `dark:bg-gray-900` ở App.tsx:113), `background_color` "#ffffff", icons 192/512 `any` + 512 `maskable`. `index.html` thêm `<link rel="manifest">` + `<meta name="theme-color">` + `<link rel="apple-touch-icon">`.
2. **Service worker** (`vite.config.ts` → `VitePWA({ registerType: 'prompt', injectRegister: false, workbox: {...} })`, OQ-218/220/221): `globPatterns` toàn bộ dist assets; `maximumFileSizeToCacheInBytes: 5 MB` (mặc định Workbox 2 MB sẽ bỏ qua chunk Monaco lớn — build phải warn nếu file bị bỏ qua, ghi tổng precache vào log build); `runtimeCaching: [{ urlPattern: /^\/api\//, handler: 'NetworkOnly' }]`; `navigateFallback: '/offline.html'` (navigation NetworkFirst — OQ-219); `cleanupOutdatedCaches: true`; `skipWaiting: false`, `clientsClaim: false` (prompt model — OQ-222). Đăng ký ở `main.tsx` qua `registerSW` từ `virtual:pwa-register` (OQ-233: kiểm depcheck xanh; module ảo không thuộc rule `web-deps`).
3. **Cập nhật** (OQ-222): SW mới → `onNeedRefresh` → store `updateAvailable = true` → banner "Có bản mới — tải lại" (i18n, có `data-testid="pwa-update-banner"` + nút `pwa-update-reload`); **không** tự reload. Bấm tải lại: nếu editor PLC đang dirty → hộp xác nhận ("Còn thay đổi chưa lưu — tải lại sẽ mất?"); sim đang RUNNING vẫn cho reload (state ở server, reload chỉ subscribe lại). `updateSW(true)` rồi `location.reload()` do plugin lo.
4. **Trang offline** (`public/offline.html`, OQ-232): file tĩnh, không JS ngoài nút "Thử lại" (`location.reload()`), song ngữ vi (chính) + en (phụ), precache; không dùng i18n runtime. Hiển thị khi: SW đã đăng ký + server tắt + reload/điều hướng (navigation fallback).
5. **Kiosk** (`pwa.ts` + App/store, OQ-226…229): `?kiosk=1` → `pwa.kiosk = true` (đọc 1 lần ở khởi động; đổi param cần reload — ghi rõ). Layout kiosk: ẩn nút đổi ngôn ngữ/dark mode + tab PLC Workspace; giữ tên project, badge kết nối, Sim bar, Tags, Diagnostics; kiosk bar có nút "Toàn màn hình" + "Thoát kiosk" + ghi chú Wake Lock khi không hỗ trợ. Fullscreen: `document.documentElement.requestFullscreen()` chỉ từ nút bấm, fail → bắt lỗi, kiosk chạy tiếp không fullscreen. Wake Lock: `navigator.wakeLock?.request('screen')` khi vào kiosk, xin lại ở `visibilitychange` → visible, release khi thoát; không hỗ trợ → ghi chú 1 dòng trong kiosk bar. Chống vuốt/zoom: CSS kiosk `overscroll-behavior: none` + `touch-action: manipulation` trên root; viewport `maximum-scale=1, user-scalable=no` **chỉ** khi kiosk (đổi meta động), chế độ thường giữ zoom (a11y P0.6).
6. **Server header** (OQ-223): `fastifyStatic` thêm `setHeaders`: path `/sw.js` hoặc `/manifest.webmanifest` → `Cache-Control: no-cache`; còn lại mặc định. Không chạm route `/api` hay WS. Test: E7 đọc header response của `/sw.js`.
7. **ADR-0009 HTTPS cho LAN** (xem bảng dưới — nội dung đầy đủ để triển khai chỉ việc chuyển thành file `docs/adr/0009-https-lan.md`): vấn đề là SW chỉ chạy trên secure context; `vcs serve` mặc định bind `127.0.0.1` → localhost OK; tablet FAT qua `http://192.168.x.x` → không secure → SW không đăng ký, không cài PWA. **Không** đổi bind, **không** thêm TLS vào server trong P0.9. Quyết định chọn phương án là **D-007 (owner)**.

**Bảng A — ADR-0009: phương án HTTPS cho LAN (để triển khai viết thành file ADR):**

| Phương án | Cách làm | Ưu | Nhược | Ghi chú |
|---|---|---|---|---|
| **A — mkcert (đề xuất)** | `mkcert -install` 1 lần trên máy chủ (tạo CA nội bộ tin cậy local) + `mkcert <tên-máy/IP-LAN>` tạo cert; server dùng cert qua TLS (cần thêm TLS vào Fastify — việc riêng sau khi D-007 quyết, không trong P0.9); cài CA root mkcert lên từng tablet (1 lần/tablet) | 1 lệnh, không thêm service chạy thường trực; cert tin cậy nội bộ, trình duyệt không cảnh báo sau khi cài CA | CA phải cài tay trên mỗi tablet; cert có hạn, cần gia hạn theo chu kỳ mkcert; cần cấu hình TLS ở server (chưa có) | `wsUrl()` đã chọn `wss:` khi `https:` nên WS theo tự động, không sửa code web |
| B — Reverse proxy TLS (Caddy/nginx) | Proxy đứng trước server, terminate TLS bằng cert nội bộ/self-signed (trust trên tablet) hoặc cert từ CA nội bộ sẵn có; passthrough `wss://` | Không sửa code server; tách bạch TLS khỏi app | Thêm 1 service cần vận hành + cấu hình proxy (đặc biệt passthrough WebSocket) | Cân nhắc nếu đã có hạ tầng proxy |
| C — Chỉ localhost (không LAN PWA) | Không làm gì: tablet dùng trình duyệt thường qua http, không cài PWA, không SW; witness xem qua máy chủ hoặc remote desktop | Không việc thêm | Mất offline/update/kiosk trên tablet | Phương án dự phòng nếu A/B đều không muốn làm |

**Bảng B — SW xử lý từng loại request (tính tay từ thiết kế điểm 2, dùng làm kỳ vọng test):**

| Request | SW làm gì | Vì sao |
|---|---|---|
| GET `/` (navigation, server chạy) | NetworkFirst → trả `index.html` mới từ server | Luôn lấy shell mới nhất khi có mạng |
| GET `/` (navigation, server tắt) | Network fail → trả precached `/offline.html` | Trạng thái thật là offline, không đưa app nửa chết |
| GET `/assets/*`, `/manifest.webmanifest`, `/icons/*` (đã precache) | Trả từ precache | Tài nguyên tĩnh có hash, không đổi theo bản |
| GET `/sw.js` | Trình duyệt tự fetch với `no-cache` (header server OQ-223); không nằm trong precache | SW mới phải được kiểm tra mỗi lần load |
| GET `/api/*` | NetworkOnly — không đọc/không ghi cache | Dữ liệu live; cache là sai (lỗi hay gặp skill §10) |
| `/ws` (WebSocket upgrade) | SW không chạm (không phải fetch event) | WS không đi qua Cache Storage |
| POST/PUT bất kỳ | Không cache (Workbox mặc định chỉ GET) | Ghi không được cache |

**Bảng C — Ma trận kiosk theo khả năng thiết bị (tính tay, dùng làm kỳ vọng test + kiểm tay):**

| Khả năng | Có | Không có |
|---|---|---|
| Fullscreen API | Kiosk toàn màn hình | Kiosk vẫn chạy trong cửa sổ trình duyệt, ghi chú trong kiosk bar |
| Wake Lock | Màn hình thức trong kiosk | Ghi chú "thiết bị không hỗ trợ Wake Lock", màn hình tắt theo hệ thống |
| Secure context (localhost) | PWA đầy đủ (SW + cài đặt) | http LAN → không SW/không cài được, cần D-007 |
| `?kiosk=1` | Layout kiosk | Layout thường |

**Dependencies mới:**
- `apps/web`: **`vite-plugin-pwa@2.0.0`** (devDependency, build-time; đã kiểm `npm view`: 2.0.0 phát hành 2026-10-03, 53 ngày tuổi — thỏa ≥ 14 ngày; peer `vite ^3–^8` khớp 8.3.7, `workbox-build`/`workbox-window ^7.4.1` đi kèm). Ghim chính xác; lockfile thêm importer + workbox. Không dep runtime mới cho app (Workbox runtime chỉ nằm trong `sw.js` sinh ra, không import vào bundle). Không ADR riêng cho plugin (devDep build-time, tiền lệ tsup P0.5; khác Monaco runtime → ADR-0008).
- Không dep mới cho server (chỉ `setHeaders`, API sẵn của `@fastify/static`), không dep mới cho icon (script dùng `@playwright/test` đã có).
- Lockfile: chỉ thêm importer `vite-plugin-pwa` + `workbox-*` ở `apps/web`; `pnpm-lock.yaml` sinh bằng `pnpm install` thật trong `/tmp` rồi chép về (tiền lệ OQ-007 — không `pnpm add` tại chỗ trong `~/workspace/vcs`).

**Test target (≥ 17 mới, tổng ≥ 1944):**

| Nhóm | File | Số lượng |
|---|---|---|
| web unit (12) | `apps/web/src/pwa.test.ts` (mới) | `parseKioskParam` (?kiosk=1/0/thiếu/sai → true/false); `isCacheableRequest` (bảng B: /api → false, /ws → false, POST → false, /assets → true, / → navigation); `shouldShowUpdateBanner` (waiting + !dirty → true; dirty → confirm); `wakeLockAvailable` (navigator-like giả); `offlinePage` content check (chuỗi vi/en có mặt); manifest object validate (field bắt buộc, icon đủ size) |
| e2e E7 (5) | `apps/web/e2e/e7.spec.ts` (mới) | E7.1 manifest hợp lệ (fetch `/manifest.webmanifest`: name/short_name/start_url/display/icons + từng icon 200); E7.2 SW đăng ký trên localhost (`navigator.serviceWorker.ready` + `registration.active` sau `gotoTags`); E7.3 offline fallback (load app → SW active → `context.setOffline(true)` → reload → trang offline hiện, có nút "Thử lại"); E7.4 `/api` không bị cache (offline → `fetch('/api/health')` phải lỗi, không trả từ cache); E7.5 header `/sw.js` có `Cache-Control: no-cache` |
| e2e update (1, opt-in) | `apps/web/e2e/e7.spec.ts` (cùng file, skip mặc định) | E7.6 banner cập nhật: chỉ chạy khi `VCS_RUN_PWA_UPDATE=1` (tiền lệ perf-scroll — OQ-230): sửa comment trong source → `vite build` → `registration.update()` → banner "Có bản mới" hiện; cleanup try/finally (`git checkout` file + build lại). Implementer chạy tay với flag trước merge, dán kết quả |
| hồi quy | E1–E6 (cũ) | Phải xanh nguyên — SW không được phục vụ shell cũ làm sai E1–E6 (Playwright dùng profile mới mỗi lần chạy nên không dính SW cũ; ghi rõ nếu E1–E6 đỏ sau khi thêm SW thì lỗi ở SW, không sửa kỳ vọng cũ) |

Tổng bảng = 12 + 5 + 1 = **18 test mới** (tổng ≥ 1945). Coverage: web không có ngưỡng coverage (tiền lệ P0.6); `pwa.ts` hàm thuần phải có test cho mọi nhánh (không `any`, không chuỗi cứng — qua i18n). Thứ tự triển khai đề xuất: manifest + icons + offline.html → vite config + SW đăng ký → server header → banner cập nhật → kiosk → E7 (E7.1–E7.5 trước, E7.6 chạy tay cuối) → ADR-0009 + semantics §19.

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo M0 §8.2–8.3 + dep graph (mọi thứ PWA ở `apps/web`, trừ header ở `apps/server/src/server.ts`); `vite-plugin-pwa@2.0.0` generateSW (đã kiểm ngày phát hành, devDep, không ADR riêng); icon SVG vẽ tay + PNG sinh bằng Playwright (không dep mới); thứ tự triển khai trên; offline page không dùng i18n runtime; `start_url` "/" (không kiosk). **Tier B (mặc định + ghi OQ + R-005):** OQ-218 (plugin generateSW vs SW viết tay); OQ-219 (navigation fallback → offline.html riêng, không về shell cache); OQ-220 (NetworkOnly cho /api, /ws không chạm, POST không cache); OQ-221 (precache toàn dist, `maximumFileSizeToCacheInBytes` 5 MB, đo tổng precache ở build); OQ-222 (prompt update, không tự reload; dirty editor → confirm; RUNNING vẫn cho reload); OQ-223 (header `no-cache` cho sw.js + manifest); OQ-224 (icon SVG nguồn + PNG sinh bằng script Playwright); OQ-225 (manifest: name/short_name/display/lang vi cố định/theme #111827); OQ-226 (kiosk ẩn header controls + tab PLC Workspace); OQ-227 (Fullscreen chỉ từ nút bấm, fail thì chạy tiếp); OQ-228 (Wake Lock xin lại khi visible, không hỗ trợ thì ghi chú); OQ-229 (chặn pull-to-refresh/zoom: CSS kiosk + viewport maximum-scale chỉ khi kiosk); OQ-230 (E7.6 update chỉ chạy với `VCS_RUN_PWA_UPDATE=1`); OQ-231 (không bật SW ở `vite dev`); OQ-232 (offline.html tĩnh song ngữ); OQ-233 (`virtual:pwa-register` kiểm depcheck xanh). **Tier C (không có mục chặn P0.9):** D-007 (chọn phương án HTTPS cho LAN: A mkcert / B reverse proxy / C chỉ localhost) — là quyết định của owner, nhưng **không chặn** P0.9 vì PWA chạy đủ trên localhost; ADR-0009 chỉ đề xuất, không quyết. Không đổi bind mặc định (D-005), không thêm TLS vào server, không hạ ngưỡng, không thêm dep runtime lớn. Nếu khi triển khai phát hiện `vite-plugin-pwa` 2.0.0 không tương thích Vite 8.3.7 (dù peer khai ^8) → dừng, báo + đề xuất (không tự hạ Vite hay đổi plugin). **Triển khai liên tục (chủ sản phẩm 2026-11-25 12:11 +07):** plan không có tier C chặn → sau plan, triển khai → tự kiểm gate → PR → merge, không dừng chờ.

**Rủi ro top-3:**
1. **SW phục vụ shell cũ** (sau deploy user thấy bản cũ; E1–E6 sai vì cache). Giảm: prompt-update (không auto), SW update check mỗi lần load, e2e profile mới mỗi lần chạy. Nếu E1–E6 đỏ sau khi thêm SW → lỗi ở SW, không sửa kỳ vọng cũ.
2. **Precache bỏ qua chunk Monaco lớn** (Workbox mặc định 2 MB/file) → offline thiếu editor. Giảm: `maximumFileSizeToCacheInBytes` 5 MB + build warn nếu file bị bỏ qua + đo tổng precache. Lưu ý: editor offline không phải yêu cầu (không server thì không mô phỏng được) — chỉ shell + offline page mới bắt buộc.
3. **Kiosk trên tablet thật chưa kiểm được ở P0.9** (gate chỉ có Chromium desktop qua Playwright; iPad/Android: Fullscreen API, Wake Lock, cài PWA hành vi khác nhau theo hãng — SUY ĐOÁN, chưa có mẫu thật). Giảm: ghi rõ trong `docs/semantics.md` §19 là UNVERIFIED + thêm mục kiểm tay vào `docs/verify-owner-guide.md` ở triển khai (mở app trên tablet thật với `?kiosk=1`, kiểm fullscreen/wake lock/cài đặt); không chặn merge P0.9.

**Kết quả triển khai (2026-11-26):** 1 commit feat (sau plan `66607f9`). **19 test
mới (18 unit `pwa.test.ts` + E7.6 opt-in), tổng 1946/1946 (77 files)** — vượt
mục tiêu ≥ 18/≥ 1945 (plan tính 12 unit, thực tế 19: parseKioskParam 4,
classifyRequest 7, banner/confirm 4, wakeLock 2, offline 1, manifest 1).
E2E: **E1–E7.5 11/11 xanh** (E7.6 skip mặc định) + **E7.6 xanh thủ công với
`VCS_RUN_PWA_UPDATE=1`** (24.2s). Gate trên bản copy sạch (real install):
lint 0, typecheck 0, depcheck 0 (126 modules), test 1946/1946, review:cheats
SẠCH, diagnostics --check khớp (51 codes), build OK (precache 107 entries,
13.9 MiB), bench PASS (TagDB 51.1M ops/s; orchestrator 520,108 steps/s;
softplc 1,684 scan/s ≥ 1000; heap +0.22 MB).

**Lệch plan (ghi OQ-234 + cập nhật OQ-221/230/218):**
1. **OQ-218 — generateSW → injectManifest (OQ-234 mới).** `generateSW` +
   `navigateFallback` không làm được bảng B: Workbox `navigateFallback`
   đăng ký NavigationRoute trả precached fallback cho MỌI navigation, không
   bao giờ chạm network (đọc `workbox-build@7.4.1` templates/sw-template.js
   + docs vite-pwa injectManifest). Với `navigateFallback: '/offline.html'`,
   navigation lúc online sẽ trả offline.html thay vì index.html mới — trái
   bảng B. Đổi sang **injectManifest** (cùng plugin 2.0.0, plugin vẫn sinh
   precache manifest; chỉ routing viết tay trong `src/sw.ts`): NavigationRoute
   NetworkOnly + `setCatchHandler` → precached `/offline.html`;
   `precacheAndRoute(manifest, { directoryIndex: '' })` (chuỗi rỗng = tắt
   map "/" → "/index.html"; type workbox chỉ nhận string, `null` không qua
   typecheck nhưng runtime cần falsy). Cùng plugin, cùng gate, cùng file —
   sửa cơ chế, không phải tier C.
2. **OQ-221 — `maximumFileSizeToCacheInBytes` 5 MB → 8 MiB.** Build đầu lỗi
   ở hook PWA: chunk `ts.worker` của Monaco 6,927,783 bytes (> 5 MB);
   vite-plugin-pwa 2.0.0 biến asset quá giới hạn thành **lỗi build** (không
   chỉ warn). Đặt 8 MiB, có comment ghi số đo.
3. **`workbox-window@7.4.1` thêm làm devDep trực tiếp của `@vcs/web`.**
   Build 2 lỗi Rolldown: không resolve được `workbox-window` từ
   `virtual:pwa-register` (pnpm strict node_modules không expose dep của
   plugin cho app). Guide React của vite-plugin-pwa yêu cầu dep này.
4. **`pwa.ts` helper tên `classifyRequest`** (trả 3 giá trị
   `'precache' | 'navigation' | 'network-only'`) thay cho `isCacheableRequest`
   của plan — `/` cần kết quả thứ ba 'navigation'.
5. **`shouldShowUpdateBanner(waiting)` + `reloadNeedsConfirm(dirty)` tách
   riêng** thay cho 1 hàm 2 tham số (banner hiện khi có update chờ; dirty
   chỉ đổi hành động reload).
6. **Đăng ký SW tách:** `pwa.ts` thuần (test node) vs `pwa-register.ts`
   (import `virtual:pwa-register`, chỉ browser, chỉ main.tsx import) — plan
   đặt đăng ký trong pwa.ts sẽ làm vỡ unit test node.
7. **Thoát kiosk xóa `?kiosk=1` khỏi URL** (replaceState) để reload sau không
   tự vào lại kiosk.
8. **E7.6 probe đổi từ comment sang câu lệnh thật.** Comment trong source bị
   Vite production build strip → bundle không đổi hash → SW không thấy bản
   mới → banner không hiện (E7.6 đỏ lần đầu, 41.7s). Probe mới gán
   `window.__e76probe = 1` (side effect, minifier giữ lại); finally khôi
   phục source nguyên văn + build lại (đã kiểm: App.tsx giống hệt cây live,
   dist về đúng hash bundle gốc).
9. **`server.ts` setHeaders dùng `reply.header(...)`** (FastifyReply), không
   phải `res.setHeader(...)` — type `@fastify/static@10` là FastifyReply;
   lint + typecheck bắt, đã sửa.
10. **`sw.ts` catch handler dùng `request` riêng** (RouteHandlerCallbackOptions
    có `request` ngang hàng `event`, không nằm trong `event`); `getCacheKeyForURL`
    là đồng bộ (`string | undefined`), không `await`.
11. **Test `classifyRequest(':::', ...)` sai kỳ vọng:** `':::'` parse được
    (pathname `/:::`) nên implementation trả 'precache' là đúng; test sửa
    sang URL tuyệt đối sai cú pháp `'http://[::1'` (ném thật) — lỗi test-code,
    không sửa kỳ vọng để cho xanh.
12. **E7.6 skip vào allow-list** `scripts/check-cheats.allow.json`
    (`test-skip`, max 1, lý do OQ-230) — cơ chế allow-list của gate
    (AGENTS §6), không nới rule.
13. **Sự cố dist cũ (bug quy trình, không phải code P0.9):** e2e lần đầu đỏ
    4 test (E6, E7.2–E7.4) — nguyên nhân: cây live còn `apps/web/dist/` từ
    thời M1 (pre-P1.7, 2026-11-24 23:50, gitignored) và rsync live→/tmp
    (không --delete) đã chép đè `index.html` cũ lên bản build mới trong bản
    copy gate → app phục vụ là bundle pre-P1.7 (không có PLC Workspace, không
    có code đăng ký SW); `ensure-web-dist.mjs` chỉ build khi thiếu index.html
    nên không phát hiện. Sửa: xóa `apps/*/dist` khỏi cây live (build output,
    gitignored), build lại mới trong bản copy gate → e2e 11/11 xanh. Bài học:
    rsync về sau loại trừ cả `dist` (đã thêm vào lệnh rsync); không giữ dist
    trong cây live.

**OQ-218…233 đóng (applied); OQ-234 mới (tier B, applied). OQ-161, D-006,
D-007 vẫn mở (không chặn P0.9).** ADR-0009 đã viết (đề xuất A mkcert, chưa
quyết); `docs/semantics.md` §19 mới (kiosk tablet thật = UNVERIFIED);
`docs/verify-owner-guide.md` thêm mục P0.9 (kiosk tablet + D-007).

## 24. P2.1 — Nền plant: schemas, rng, adapter, source, FaultManager, PlantEngine, EventLog (plan, 2026-11-26)

**M2 gồm (PROMPTS.md, thứ tự):** P2.1 nền plant (§3–6) → P2.2 `motor_dol` (§7.1) → P2.3 các model còn lại (§7.2–7.8) → P2.4 vòng kín + CLI `plant run` (§5.1, 11.4) → P2.5 đọc CSV/XLSX + mapping (§8.1–8.4) → P2.6 địa chỉ + validate + diff/commit (§8.5–8.8) → P2.7 auto-suggest (§9, cần X-003) → P2.8 UI import wizard + Plant Designer (§10) → G2 gói nghiệm thu M2 (§14). **X-003 (I/O list thật) KHÔNG chặn P2.1** — P2.1 chỉ dùng model giả + tag tổng hợp; X-003 chỉ chặn P2.7 (đã có sẵn trong OWNER-INBOX §3, không tạo mục mới). OQ-161/D-006 không chạm P2.1 (không có FB lồng IN_OUT).

**Phạm vi (M2 §3–6 + PROMPTS P2.1):** schemas `equipment/naming/profile/fault` (zod); `rng` (mulberry32); `delay` + helper lag/rate-limit/hysteresis/on-off-delay; `adapter` scaling (M2 §3.2); `source` (manual/const/ramp/sine/link + topo); `FaultManager` (equipment + signal fault); `PlantEngine` (step tất định, snapshot/restore); `EventLog`. Cấm `Math.random`/`Date.now`/`performance.now`/`new Date()` trong `plant` (lint đã có sẵn rule cho `packages/plant/src/**` — eslint.config.js `CORE_FILES`, không sửa config). Chỉ dùng **model giả để test engine** (model thật ở P2.2–P2.3).

**Thiết kế (10 điểm):**
1. **Package mới `packages/plant`** (`package.json` `@vcs/plant`, exports → `src/index.ts`; deps `workspace:*` tới `@vcs/schemas` + `@vcs/kernel` — đúng rule dep-cruiser `plant-deps` đã có sẵn, không sửa config). **Không dep ngoài mới** (zod 4.6.7 + yaml 2.9.1 đã có ở schemas; fast-check 4.10.2 đã có ở root devDeps; mulberry32/delay viết tay).
2. **Schemas mới trong `packages/schemas/src/`:** `equipment.ts` (zod `EquipmentInstance` theo M2 §4.2: id/model/params/signals/initial + `controller`), `naming.ts` (M2 §4.3: `tagPattern`, `equipmentIdTemplate`, `equipmentCodeToModel`, `roleOverrides`), `import-profile.ts` (M2 §4.4 — chỉ schema, loader ở P2.5), `fault.ts` (`SignalFaultType` 14 loại §6.2, `FaultRequest`, `FaultInfo`). `tags.ts` đã có sẵn dạng cuối M2 §4.1 (A9: `signal`/`scaling`/`equipment`/`role`/`provenance`/`origin`).
3. **`rng.ts`:** `mulberry32(seed)` + `hash32` (FNV-1a, OQ-235); mỗi thiết bị một PRNG `seed_i = hash32(globalSeed, equipmentId)` (OQ-236); helper Box–Muller dùng PRNG của thiết bị, spare cache trong state để tất định (OQ-243).
4. **`delay.ts`:** `DelayLine` (ring buffer, `n = round(delayMs/dt)`); helper `lag` (công thức bước chính xác §5.4: `y += (target−y)×(1−exp(−dt/τ))`, `τ≤0 → y=target`), `rateLimit`, `hysteresis`, `onDelay`/`offDelay`.
5. **`adapter.ts`:** `engToRaw`/`rawToEng` theo §3.2, kẹp raw trong `[−4864, 32511]`; tag `Real` ghi trực tiếp eng sau `Math.fround` (E5) + cảnh báo `PL-W020` 1 lần ở validate (OQ-239); khoảng ngược (`engMin > engMax`) công thức xử lý tự nhiên, không hoán đổi (OQ-238, bảng A); nguồn thông số ưu tiên `params` → `tag.signal.scaling` → mặc định theo role; không xác định được khoảng → `PL-E012` ở validate; đọc raw→eng **không kẹp** (over-range đọc lại thành eng vượt khoảng — đó là cách thấy over-range, test ghim).
6. **`source.ts`:** resolve `manual | const | ramp | sine | link`; topo sort (Kahn, hòa bằng id tăng dần); link vòng/thiếu đích/tự link → `PL-E020` ở validate; link áp `eng = obs × scale + offset` (OQ-249).
7. **`registry.ts`:** `registerModel`/`getModel`/`listModels`; shape `EquipmentModel` theo §4.5 (roles/paramsSchema/observables/faults/presets/init/step); state `S` JSON-serializable (không Map/Set/hàm); `deriveModel` (composition) để P2.3 dùng cho `damper` — khai báo sẵn, chưa dùng.
8. **`faults.ts` (FaultManager):** vòng đời `pending → active → cleared`, id `F-0001…`; `at` (`now`/`timeMs`/`afterMs`) + `durationMs` (tự gỡ); `repeat`/`random` là P1 tùy chọn theo §6.1 → **không làm ở P2.1**; `ctx.fault(id)` cho model; signal fault áp theo thứ tự cố định §6.2 (`delay → gain → offset → drift → noise → spike → stuck/freeze/invert/chatter/outOfRange/wireBreak`, sau thắng trước — terminal `wireBreak` thắng `stuck`, OQ-241); `applyPreset` map preset → signal/equipment fault.
9. **`engine.ts` (PlantEngine, API §5.2):** `step(T, dt)`: `faults.advance(T)` (D1 — orchestrator không có pha faults riêng) → resolve source theo topo → step model theo topo → emit qua adapter + signal fault → ghi DI/AI vào TagDB. Ownership: `setOwner(handle, 'plant')` cho role DI/AI đã gán (D5); DO/AO do controller sở hữu, engine chỉ đọc; tag chưa gán = virtual input, không bị ghi (test ghim). Tag handle resolve 1 lần ở init (không tra `Map<string>` mỗi bước, §5.6). `validate()` = hàm thuần `validatePlantConfig(cfg, tags): Diagnostic[]` (dùng chung cho UI P2.8); constructor fail-fast: ném `Error` kèm mã diagnostic đầu tiên nếu có lỗi mức error, warning không chặn (OQ-248). `snapshot()`/`restore()`: state JSON (gồm cả state int32 của PRNG + spare flag) — restore giữa chừng cho trace hash giống hệt (gate). `reset()` về init cùng seed. `step()` khớp chữ ký `SimComponent.step` để P2.4 bọc thành pha `'plant'` (pha đã có sẵn trong kernel `Phase`).
10. **`events.ts` (EventLog):** ring buffer N=100 000, entry `{t, type, equipment, key, from, to, msg}`; model gọi `ctx.log`; engine tự ghi khi fault bật/tắt + cảnh báo cấu hình; tràn thì bỏ cũ nhất im lặng (OQ-247).

**Mã chẩn đoán mới (PL_CATALOG, D6):** `PL-E001` (thiếu role bắt buộc), `PL-E002` (role trỏ tag không tồn tại), `PL-E003` (1 tag gán nhiều role/thiết bị), `PL-E012` (analog không xác định được khoảng), `PL-E020` (link vòng/thiếu), `PL-W001` (stepMs/plcScanMs, chỉ khi `plcScanMs` có trong config — OQ-244), `PL-W020` (tag Real ghi trực tiếp eng). Tổng 7 mã mới (51 → 58); `PL-W010` (tham chiếu treo sau re-import) để P2.6. `gen-diagnostics.ts` hợp nhất catalog theo tiền lệ SCL/LAD; `DIAGNOSTIC_CODE_RE` đã khớp `PL` (không sửa). `docs/semantics.md` §20 mới ở triển khai (ghi VERIFY: kẹp raw §3.2, `wireBreakRaw` mặc định 32767).

**Bảng tính tay (tính trước khi code, AGENTS §6):**

*Bảng A — adapter scaling (engMin=0, engMax=100, rawMin=0, rawMax=27648; `raw = round((eng−engMin)/(engMax−engMin)×(rawMax−rawMin))+rawMin`, kẹp [−4864, 32511]):*

| eng | tính | raw |
|---|---|---|
| 0 | 0 | 0 |
| 50 | 0.5×27648 | 13824 |
| 100 | 27648 | 27648 |
| 110 | 1.1×27648 = 30412.8 → 30413 | 30413 (trong vùng kẹp) |
| 125 | 1.25×27648 = 34560 → kẹp | 32511 |
| −10 | −0.1×27648 = −2764.8 → −2765 | −2765 |
| −20 | −0.2×27648 = −5529.6 → −5530 → kẹp | −4864 |
| ngược (engMin=100, engMax=0): eng=0 → 27648; eng=100 → 0 | theo công thức, không hoán đổi | — |
| Real eng=50.5 | ghi trực tiếp sau fround | 50.5 (không scale) |
| đọc ngược raw=13824 → eng 50.0; raw=32511 → eng ≈ 117.58 (over-range, không kẹp chiều đọc) | | |

*Bảng B — signal fault chồng lớp (base pv=50.0 eng, AI, 0..100%):*

| faults (theo thứ tự §6.2) | tính | eng cuối → raw |
|---|---|---|
| gain 1.1, offset +10, drift +2 (7200 eng/h × 1 s) | 50×1.1=55 → +10=65 → +2=67 | 67.0 → round(0.67×27648)=18524 |
| gain 1.1, stuck(42) | stuck terminal thắng | 42.0 → 11612 |
| stuck(42), wireBreak | wireBreak cuối cùng thắng | raw 32767 (mặc định) |
| delay 25 ms, dt=10 | n = round(25/10) = 3 bước | đổi ở T=0 → thấy ở T=30 |
| DI base false, invert | — | true |

*Bảng C — RNG golden vector (tính từ định nghĩa thuật toán mulberry32 + FNV-1a, bằng script tham chiếu độc lập — không lấy từ implementation; implementer kiểm lại bằng test):*

| đầu vào | ra |
|---|---|
| mulberry32(0), 3 giá trị đầu | 0.2664292087, 0.0003297457, 0.2232720274 |
| mulberry32(1), 3 giá trị đầu | 0.6270739406, 0.0027357212, 0.5274470400 |
| mulberry32(42), 3 giá trị đầu | 0.6011037519, 0.4482905590, 0.8524657935 |
| hash32 FNV-1a `42:CR01_M01` / `42:CR01_M02` / `7:CR01_M01` | 1296374874 / 1279597255 / 1292621609 (khác equipmentId → khác seed; khác global seed → khác seed) |

*Bảng D — determinism (model giả `fake_motor`: roles runCmd DO Bool, runFb DI Bool, currentFb AI Int opt; params startDelayMs=500; hành vi tối thiểu: runCmd=1 → sau 500 ms runFb=1, currentFb eng = running ? 42.0 : 0):*

| T (ms) | tác động (giữa các bước) | kỳ vọng sau step |
|---|---|---|
| 100 | ghi runCmd=1 vào TagDB | STARTING (t0=100), runFb=0 |
| 590 | — | runFb=0 (490 < 500) |
| 600 | — | runFb=1, currentFb raw = round(42/100×27648) = 11612 |
| trace hash | chạy 2 lần + 1 lần snapshot ở T=300 → restore → chạy tiếp | SHA-256 trace (mọi tag plant mỗi bước + event) giống hệt 3 lần |
| thứ tự khai báo | đảo thứ tự equipment trong config | hash không đổi (topo + id) |

**Test target:** ≥ 100 test mới, tổng ≥ 2046 (từ 1946).

| Nhóm | File test | Nội dung |
|---|---|---|
| schemas (~28) | `packages/schemas/src/{equipment,naming,import-profile,fault}.test.ts` | zod chấp/nhận đúng: equipment.yaml §4.2 (thiếu role, sai model), naming.yaml §4.3, import-profile §4.4, FaultRequest §6.1 (14 loại signal fault, `at`/`durationMs`) |
| rng (~6) | `packages/plant/src/rng.test.ts` | bảng C (golden vector 3 seed); 2 run cùng seed → dãy giống hệt; seed khác → dãy khác; hash32 bảng C; fast-check: mọi seed cho giá trị trong [0,1) |
| delay/lag/rate (~13) | `packages/plant/src/delay.test.ts` | delay line n=3 (bảng B); lag τ=500 dt=10: y sau 1 bước = target×(1−e^(−0.02)) ≈ 0.0198×target (tính: 1−e^(−0.02)=0.019801); τ≤0 → y=target; rate limiter clamp up/down; hysteresis + on/off-delay |
| adapter (~16) | `packages/plant/src/adapter.test.ts` | bảng A đủ 9 dòng (gồm khoảng ngược + Real fround + đọc ngược over-range); thiếu range → PL-E012 (qua validate); priority params > tag.scaling > mặc định role |
| source (~14) | `packages/plant/src/source.test.ts` | manual/const/ramp (from→to trong durationMs, tuyến tính)/sine (mean/amp/periodMs — kiểm tại t=0, T/4, T/2)/link (scale/offset); topo: sensor sau motor; vòng link → PL-E020; link thiếu đích → PL-E020 |
| faults (~18) | `packages/plant/src/faults.test.ts` | bảng B đủ 5 dòng; vòng đời pending→active→cleared (at + durationMs); equipment fault qua ctx.fault; preset map (noRunFeedback = stuck(false) trên runFb — test bằng model giả khai preset); chồng 2 signal fault cùng role |
| engine (~22) | `packages/plant/src/engine.test.ts` | bảng D; validate: PL-E001/E002/E003/E012/E020 mỗi mã ≥ 1 test; constructor fail-fast khi có error; ownership: tag DI chưa gán không bị ghi; 2 role cùng tag → PL-E003; snapshot/restore giữa STARTING chạy tiếp đúng; reset về init cùng seed; event log ghi fault bật/tắt + cap ring |
| registry (~5) | `packages/plant/src/registry.test.ts` | register/get/list; trùng tên → throw; model thiếu roles → throw ở register |
| determinism (~4) | `packages/plant/src/determinism.test.ts` | hash trace 3 lần giống hệt (2 run + restore); đảo thứ tự khai báo; seed khác → hash khác |
| hồi quy | toàn suite | M1 không hồi quy; `pnpm test` ≥ 2046 |

Tổng bảng ≈ 126 test (mục tiêu ≥ 100 để có biên). Coverage: thêm ngưỡng `packages/plant/src/**: { lines: 85 }` vào `vitest.config.ts` (tiền lệ OQ-088, OQ-251). Thứ tự triển khai đề xuất: schemas → rng/delay/helper → registry → adapter → source (+topo) → faults → engine → events → PL_CATALOG + diagnostics regen → semantics §20.

**Mơ hồ (phân loại):** **Tier A (tự quyết):** vị trí file theo M2 §2 + dep graph (mọi thứ plant ở `packages/plant`, schemas ở `packages/schemas`); `mulberry32` viết tay (không dep); thứ tự triển khai trên; fake model chỉ trong test file; `EventLog` ring buffer; `F-0001…` đánh số tăng dần. **Tier B (mặc định + ghi OQ + R-006):** OQ-235 (hash32 = FNV-1a của `${seed}:${equipmentId}`); OQ-236 (seed_i = hash32 dùng thẳng làm seed mulberry32); OQ-237 (golden vector bảng C, tính từ định nghĩa thuật toán); OQ-238 (khoảng ngược: công thức tự xử lý, không hoán đổi); OQ-239 (Real: ghi trực tiếp sau fround, PL-W020 1 lần ở validate); OQ-240 (delay ring buffer cấp phát lúc inject, n = round(delayMs/dt), < dt/2 → n=0); OQ-241 (terminal fault: áp theo thứ tự liệt kê, sau thắng trước — wireBreak thắng stuck); OQ-242 (drift tích từ sinceMs theo simTime); OQ-243 (Box–Muller: spare cache trong state, serialize được); OQ-244 (PL-W001 chỉ khi `plcScanMs` có trong PlantConfig; P2.4 kiểm ở wiring); OQ-245 (bench plant §12 hoãn tới P2.3 (engine-alone) + P2.4 (vòng kín) — P2.1 không có file bench); OQ-246 (fake model chỉ trong test file, registry là seam); OQ-247 (EventLog tràn bỏ cũ nhất im lặng); OQ-248 (validate thuần + constructor fail-fast khi có error, warning không chặn); OQ-249 (link: eng = obs × scale + offset; tự link → PL-E020); OQ-250 (setManual/setSource thấy từ step() kế tiếp); OQ-251 (coverage plant 85 lines); OQ-252 (load file plant/equipment.yaml + naming.yaml hoãn tới P2.4 — P2.1 test dựng instance bằng code). **Tier C (không có mục chặn P2.1):** không đổi spec/kiến trúc lõi; không dep ngoài mới; không hạ ngưỡng (thêm ngưỡng plant 85 = ngang kernel/schemas, không nới); không dữ liệu thật (X-003 chỉ chặn P2.7); không kiểm thật. Nếu khi triển khai phát hiện `PlantEngine` cần sửa interface lõi kernel (orchestrator/IoBus) → dừng, ghi SCR + báo (không tự sửa lõi).

**Rủi ro top-3:**
1. **Adapter scaling sai dấu/kẹp ở biên** (AI/AO là đường duy nhất giữa plant và PLC — sai là sai cả vòng kín P2.4). Giảm: bảng A ghim 9 dòng + property test round-trip `engToRaw(rawToEng(x)) ≈ x` (fast-check, seed cố định) + test khoảng ngược.
2. **Mất tất định do PRNG/state không serialize hết** (restore giữa chừng cho hash khác — lỗi im lặng nguy hiểm nhất của engine). Giảm: state PRNG là int32 + spare flag, snapshot test ghim hash 3 lần (bảng D); lint cấm Math.random/Date.now đã bao `packages/plant`.
3. **Topo sort sai khi link chéo nhiều tầng** (sensor link motor, silo link conveyor — sai thứ tự là sai giá trị 1 bước). Giảm: test topo 3 tầng + vòng link → PL-E020 + đảo thứ tự khai báo cho hash không đổi.

**Kết quả triển khai (2026-11-26, commit feat sau plan — xem git log):** 175 test mới
(plant 147: engine 45, faults 27, delay 16, adapter 16, source 15, registry 10,
rng 11, events 4, determinism 3; schemas `equipment.test.ts` 28), **tổng 2121/2121
(87 files)**. Coverage plant **91.84% lines** (ngưỡng 85, OQ-251). PL_CATALOG
**58 mã** (51 → 58). `docs/semantics.md` §20 viết xong (raw clamp + wireBreakRaw
32767 + Real fround = UNVERIFIED). Gate chạy thật trên bản copy sạch
`~/.cache/vcs-p21` (real `pnpm install`, không symlink node_modules tay):
lint 0 (cần `NODE_OPTIONS=--max-old-space-size=4096` — lint OOM ở heap mặc
định ~2 GB); typecheck 0; depcheck 0 (141 modules, 291 deps); test 2121/2121;
review:cheats SẠCH (217 files); diagnostics --check khớp (58 mã); build OK
(3 tasks); bench PASS (TagDB 48,011,265 ops/s ≥ 10M; orchestrator 512,543
steps/s ≥ 100k; softplc 1,622 scan/s ≥ 1000); e2e 11/11 + 1 skipped (E7.6
opt-in). OQ-235…252 đóng hết (18/18, đã áp dụng ở P2.1).

**Lệch plan + lý do (đều là tier B, ghi lại, không đổi spec):**
- Plan ghi catalog dạng `{severity, message}` + gen-diagnostics CATALOGS
  `{importPath, member}` — không khớp code thực tế. Làm theo code thực tế:
  `defineDiagnostics` + `title`/`hint`, CATALOGS là mảng catalog object.
- Repo không dùng `.strict()` ở đâu — bỏ `.strict()` khỏi 4 schema mới
  (unknown keys bị strip, khớp quyết định FaultRequest).
- Bảng A read-back: plan ghi "≈ 117.58" là sai làm tròn; đúng là
  **117.58897569… (≈ 117.589)** — test ghim `toFixed(4) === '117.5890'`.
- Bug thật bắt được bằng test: `engToRaw` bản đầu kẹp eng vào [engMin,
  engMax], nhưng bảng A (110 → 30413, 125 → 32511 kẹp, −20 → −4864) chứng
  minh chỉ RAW bị kẹp — eng KHÔNG kẹp. Sửa: `engToRaw = clampRaw(round(scale(eng)))`.
- `SIGNAL_FAULT_ORDER` chỉ 12 loại emit-side; `lost`/`stuckCmd` là cmd-side
  (order 99 ở fallback sort).
- `setObs` lần gán đầu (prev `undefined`) là baseline, không phải change event.
- Determinism: `tags.flush()` phải chạy sau `TagDB.restore()` và trước khi tạo
  TraceHasher thứ hai (restore giữ flush baseline cũ → flush sau restore phát
  thay đổi giả — đã ghi chú trong `TraceHasher.reset()`).
- `deriveModel`: `P extends Record<string, unknown>` → `P extends object`
  (object literal type không có index signature).
- Engine coi model params là record không type ở ranh giới (`model.defaultParams
  as Record<string, unknown>`, validate bằng zod schema của model) — sửa lỗi
  TS2698 spread-of-unknown.
- `FaultManagerOptions.wireBreakRaw` explicit-undefined sửa bằng helper
  `#makeFaultManager()` (exactOptionalPropertyTypes); `resolveRange` dựng
  Range không gán `unit: undefined` (cùng lý do).
- PL-E001 dùng làm mã lỗi cấu hình plant chung (trùng id, model/link-target/
  role lạ, params sai); tag thiếu → TAG-E003; stepMs sai → PRJ-E007.
- **PL-W020 chỉ đăng ký, chưa phát ở bản đầu** — đã bổ sung sau đối chiếu
  OQ-239: validate phát PL-W020 1 lần/tag Real (test ghim).
- **OQ-244:** `PlantConfig` có thêm `plcScanMs?` (tùy chọn); validate phát
  PL-W001 khi có giá trị mà không phải số nguyên ≥ stepMs (quy tắc PRJ-E007,
  mức warning). PL-W001 vì thế là cảnh báo cấu hình plant chung (role chưa
  gán + plcScanMs) — title catalog đổi thành "Cảnh báo cấu hình plant".
- **OQ-249:** `SourceSpec` có thêm `scale?` (link: eng = obs × scale +
  offset); tự link → PL-E020 (test ghim, cùng chu trình A↔B).
- **2 role cùng tag → PL-E001, không phải PL-E003 như bảng test của plan:**
  PL-E003 nghĩa là "thiếu tag bắt buộc"; trùng gán là lỗi cấu hình chung
  (cùng nhóm PL-E001). Test ghim PL-E001.
- Test schema gộp 1 file `packages/schemas/src/equipment.test.ts` (28 test
  cho cả 4 module) thay vì 4 file như bảng plan — chỉ khác tổ chức file.
- Fake model (`fake_motor`, `fake_sensor`) đặt trong
  `packages/plant/src/test-helpers.ts` (test support, không export khỏi
  package, không nằm trong `src/models/`) — thỏa OQ-246.
- OQ-239/244/249 ban đầu chưa làm trong bản triển khai đầu, đã bổ sung sau
  khi đối chiếu lại plan §24 + OQ (thêm 14 test, 2107 → 2121).

**Vẫn mở sau P2.1:** OQ-161, D-006 (§16.5), D-007 (HTTPS cho LAN), X-003
(chỉ chặn P2.7). PL-W020 phát ở validate (đã làm); `wireBreakRaw` mặc định
32767 + raw clamp + Real fround ghi UNVERIFIED ở semantics §20. P2.2 tiếp
theo: `motor_dol` (model thật đầu tiên).

## 25. P2.2 — model `motor_dol` (plan)

**Prompt (PROMPTS M2, phase P2.2 — nguyên văn):**
```
Làm P2.2 theo AGENTS.md §9 (plan-first). Đọc: … → M2 §7.1, 11.1.
Nhiệm vụ: motor_dol đúng máy trạng thái M2 §7.1 + docgen sinh docs/equipment/motor_dol.md.
TRƯỚC KHI CODE: tự tính tay bảng timeline M2 §11.1 (startDelayMs 500, stopDelayMs 800, stepMs 10) và thêm ≥ 6 timeline cho fault (overload, failToStart, contactorStuck, notReady, localMode).
Gate: ≥ 14 golden motor_dol; mỗi fault/preset có test.
```
**Nhánh:** `m2/p2.2-motor-dol` (từ `598618f`, nội dung = develop sau PR #31).
**Trạng thái:** ☑ plan → ☑ implement → ☑ gate (xanh, bản sao sạch `~/.cache/vcs-p22`) → ☑ PR #32 → ☑ merge `6e5505c` vào `develop` 2026-11-26 04:59 +07.

### Đọc
- AGENTS.md (luật, gate, tier A/B/C); PROMPTS M2 phase P2.2; M2 spec §2
  (file golden/docgen), §3–§7 (nền plant), §7.1 (`motor_dol`), §11.1
  (timeline mẫu), §11.2 (snapshot), §12 (bench); STATE §24 (P2.1);
  AMENDMENTS; OWNER-INBOX (§6 R-006); PACKAGE-RULES.md §`@vcs/plant`.
- Điểm xuất phát P2.1 (đã merge PR #31, commit `348f4dd`): `@vcs/plant`
  (registry, engine, FaultManager, adapter, delay/lag/hysteresis, rng
  mulberry32, EventLog, source manual/const/ramp/sine/link + topo,
  snapshot/restore, fake model trong test-helpers), `@vcs/schemas`
  (equipment/naming/profile/fault), 2121 test (87 file), plant coverage
  91.84% lines, diagnostics 58 mã, lint heap 4096 (commit `598618f`).

### Tóm tắt hiểu biết (≤ 8 dòng)
1. P2.2 = model thật đầu tiên trên nền P2.1: `motor_dol` (M2 §7.1); không
   đổi nền trừ phần mở rộng ghi ở đây.
2. Model: 6 role (runCmd DO Bool bắt buộc; runFb DI Bool bắt buộc;
   ready/remote/overloadOk DI Bool tùy chọn; currentFb AI Int tùy chọn),
   14 tham số có mặc định, 5 trạng thái, 5 fault thiết bị + 4 preset.
3. State machine 6 luật theo thứ tự 1–6; emit mỗi bước
   runFb/overloadOk/ready/remote/currentFb; speedPct + currentA là observable.
4. Golden: 1 file YAML/model, 14 case tối thiểu (§11.1) — bảng A–K tính tay
   dưới đây.
5. Docgen: `plant/src/docgen.ts` + script `scripts/gen-equipment-docs.ts`
   → `docs/equipment/motor_dol.md`, CI `--check`.
6. Không cần I/O list thật (X-003 chỉ chặn P2.7); không chạm OQ-161
   (không FB lồng); không đổi spec M1 → không SCR.
7. Không mã diagnostic mới (dùng PL-E001 chung); không bench mới (OQ-245:
   bench ở P2.3/P2.4).
8. Test target ≥ 44 mới, tổng ≥ 2165.

### Phạm vi
**Làm:**
- `packages/plant/src/models/motor_dol.ts`: `MotorDolParams` (zod, mặc định
  §7.1), `MotorDolState`, `motorDolModel: EquipmentModel` (qua helper
  `register()` của registry), `docs` (states/transitions/notes, OQ-260).
- Đăng ký model vào `defaultRegistry` (`models/index.ts` import + register;
  `motor_dol` export công khai khỏi `@vcs/plant` qua `index.ts`).
- Golden runner plant: `packages/plant/src/golden/{schema,runner}.ts` +
  harness `packages/plant/src/golden/motor-dol.test.ts` (mẫu M1:
  `readdirSync` + `describe.each`, P1.7) + file
  `packages/plant/golden/motor_dol.golden.yaml` (14 case A–K).
- Docgen: `packages/plant/src/docgen.ts` (`generateEquipmentMarkdown`) +
  `scripts/gen-equipment-docs.ts` (+ `--check`) + script `docs:equipment` ở
  root `package.json` + CI check job 1 dòng + `docs/equipment/motor_dol.md`
  (sinh ra, commit).
- Unit test: state machine (edge case ngoài golden), params validation,
  docgen, snapshot/restore giữa STARTING (§11.2).
- `docs/semantics.md` §21 mới: ngữ nghĩa motor_dol + các điểm UNVERIFIED
  (OQ-256, OQ-259).
**Không làm (out of scope):** model khác (conveyor_simple, valve_2way… —
P2.3); loader file `plant/*.yaml` (P2.4, OQ-252); import CSV/XLSX (P2.5);
address/validate/diff (P2.6); auto-suggest (P2.7, X-003); UI (P2.8); bench
plant (P2.3/P2.4, OQ-245); sửa nền P2.1 (engine/FaultManager/adapter) trừ
khi test chỉ ra lỗi — khi đó sửa nền + ghi vào §25 "Lệch so với plan".

### Thiết kế
1. **Model định nghĩa** (`motor_dol.ts`, ~250 dòng): `paramsSchema` zod
   (không `.strict()` — theo quy ước P2.1 §24; unknown key bị zod strip,
   test ghim hành vi này). Roles đúng bảng §7.1, synonyms nguyên văn (không
   tự bịa): runCmd DO Bool bắt buộc [RUN_CMD, START_CMD, RUN, START, CMD,
   BETRIEB_BEFEHL]; runFb DI Bool bắt buộc [RUN_FB, RUNNING, RUN_ST, AUX,
   RUN_FBK, RUECKMELDUNG]; ready DI Bool tùy chọn [READY, RDY, MCB_OK,
   BREAKER_ON]; remote DI Bool tùy chọn [REMOTE, REM, AUTO_SEL]; overloadOk
   DI Bool tùy chọn [OVL_OK, OL_OK, THERMAL_OK, OVERLOAD_OK, OVL];
   currentFb AI Int tùy chọn [CUR, CURRENT, AMP, I_ACT] unit A. Params +
   mặc định đúng §7.1 (14 tham số): các `*_Ms` int ≥ 0; `ratedCurrentA ≥ 0`;
   `noLoadCurrentFrac`/`loadFraction` ∈ [0,1]; `inrushMult ≥ 1`;
   `inrushMs ≥ 0`; `overloadNC`/`resetRequiresCmdOff`/`defaultRemote`/
   `defaultReady` boolean. Sai → zod throw → engine validate phát PL-E001
   (mã cấu hình chung, không mã mới). `version: '1.0.0'` (string — theo
   registry P2.1; spec §4.5 ghi `version: number` là lệch so với registry đã
   làm, motor_dol theo registry, không đổi registry). State:
   `{state, t0, t1, speedPct, tripClearedAt}` (JSON-serializable;
   `initialState` = STOPPED, t0=t1=0, speedPct=0, tripClearedAt=undefined).
2. **State machine** (`step(ctx)`): đọc `runCmd = ctx.cmd('runCmd')` (DO
   Bool); `canRun` từ `ctx.fault('localMode')`/`ctx.fault('notReady')`
   (không đọc tag ready/remote — chúng là đầu ra emit, OQ-259). 6 luật theo
   thứ tự, **một chuyển đổi duy nhất mỗi bước** (else-if, OQ-255): luật 1
   overload trip (T−sinceMs ≥ tripDelayMs; sinceMs = activateAtMs —
   FaultManager đặt sinceMs = activateAtMs khi advance, đã kiểm code);
   luật 2 STOPPED→STARTING (t0=T); luật 3 STARTING: !runCmd → STOPPED, else
   T−t0 ≥ startDelayMs → RUNNING; luật 4 RUNNING: !runCmd &&
   !contactorStuck → STOPPING (t1=T); luật 5 STOPPING: T−t1 ≥ stopDelayMs →
   STOPPED (runCmd trong STOPPING bị bỏ qua); luật 6 TRIPPED: !overload.active
   && T−clearedAtMs ≥ overloadResetMs && (!resetRequiresCmdOff || !runCmd) →
   STOPPED (clearedAtMs = ctx.fault('overload').clearedAtMs, OQ-263).
   - `speedPct`: target = (state sau chuyển đổi ∈ {STARTING, RUNNING}) ?
     100 : 0 (OQ-256); dùng lại `rateLimitStep(speedPct, target, 10,
     100/accelTimeMs, 100/coastTimeMs)` của P2.1.
   - `currentFb`: nếu state sau chuyển đổi ∈ {STARTING, RUNNING} và
     ratedCurrentA > 0: base = rated×(noLoad + (1−noLoad)×load×speed/100);
     cộng inrush rated×(inrushMult−1)×(1−(T−t0)/inrushMs) khi T−t0 <
     inrushMs; ngược lại 0. Emit qua `ctx.emit('currentFb', currentA)`
     (tag harness dùng scaling 0..100 A, OQ-258).
   - Emit mỗi bước: `runFb = state ∈ {RUNNING, STOPPING}`; `overloadOk =
     overloadNC ? (state != TRIPPED) : (state == TRIPPED)`; `ready = readyOk
     && state != TRIPPED`; `remote = remoteOk`. (Role chưa gán → engine bỏ
     qua emit, không lỗi.)
   - Observables: `state` (string), `speedPct`, `currentA`,
     `running = speedPct > 5`, `energized = state ∈ {STARTING, RUNNING}`.
   - Không cấp phát trong step (§5.6): model không new object/array/Map
     trong step; API ctx của P2.1 đã có — implementer kiểm tra
     `ctx.fault()`/`ctx.cmd()`/`ctx.emit()` không tạo object mới mỗi bước;
     nếu API hiện tại cấp phát thì ghi OQ, không sửa nền trong P2.2.
3. **Faults + presets** (§7.1): 5 equipment fault — `overload`,
   `failToStart` (lệnh bị bỏ qua, không dòng), `contactorStuck` (giữ RUNNING
   dù hết lệnh; runFb vẫn true), `notReady`, `localMode` (PLC không điều
   khiển được; remote=false). Tất cả latch tới khi clear (không
   durationMs); không paramsSchema (spec không khai param). 4 preset:
   `noRunFeedback` = signal `stuck(false)` trên `runFb`;
   `feedbackStuckOn` = `stuck(true)` trên `runFb`; `overloadTrip` =
   equipment `overload`; `commandLost` = signal `lost` trên `runCmd`.
   Engine P2.1 đã có `injectFault`/`clearFault`/`applyPreset` (inject sau
   step(t) với `when: {at:'now'}` → activateAtMs = simTime = t, hiệu lực từ
   step t+dt; clear → clearedAtMs = t) — golden runner dùng đúng các API
   này, không thêm API engine.
4. **Golden runner plant** (`packages/plant/src/golden/`): `schema.ts`
   (zod cho file golden — OQ-253), `runner.ts` (`parseGoldenYaml`,
   `runPlantGolden(engine, golden)` — harness dựng fresh `PlantEngine` mới
   cho mỗi case, không phụ thuộc `engine.reset()`), harness
   `motor-dol.test.ts` (mẫu `vendor-siemens/src/golden/golden.test.ts`:
   `readdirSync` + `describe.each` + test inventory: đủ 14 case, id duy
   nhất). Định dạng file (OQ-253/254/264):
   ```yaml
   model: motor_dol
   stepMs: 10
   seed: 42
   cases:
     - id: start-stop
       description: Timeline §11.1 — start/stop cơ bản
       params: {}            # ghi đè defaultParams (tùy chọn)
       steps:
         - t: 0
           expect: {state: STOPPED, runFb: false, overloadOk: true, ready: true, remote: true, speedPct: 0, running: false, energized: false}
         - t: 100
           cmd: {runCmd: true}
           expect: {state: STOPPED}
         - t: 110
           expect: {state: STARTING, runFb: false, speedPct: 0.6667}
   ```
   Ngữ nghĩa 1 step entry `{t, cmd?, fault?, expect?}` (OQ-254): runner gọi
   `engine.step(t)`; kiểm `expect` sau step, TRƯỚC khi áp cmd/fault của
   entry này; sau đó áp `cmd` (ghi TagDB trực tiếp — cùng cơ chế test P2.1
   dùng), `fault` (inject/preset/signal với `when: {at:'now'}`), `clear`.
   `fault` entry: `{id: overload}` | `{preset: overloadTrip}` |
   `{signal: {role: runFb, type: stuck, params: {value: false}}}` |
   `{clear: overload}`; inject thêm `durationMs?`. Validate: t tăng dần,
   gap là bội số stepMs (mirror M1 OQ-199); `stepMs` trong file phải bằng
   stepMs harness (10). `expect` (OQ-257): key resolve role trước (giá trị
   tag sau step, eng đối với AI), rồi observable
   (state/speedPct/currentA/running/energized); key lạ → GoldenError. Số:
   |a−b| ≤ 0.01 mặc định; `{approx, eps}` ghi đè; Bool/string chính xác.
   Harness tags (OQ-258): gán đủ 6 role qua helper trong
   `packages/plant/src/test-helpers.ts` (mở rộng helper hiện có); currentFb
   scaling 0..100 A explicit; currentA kiểm qua observable, không qua tag
   (tag read-back qua adapter có sai số làm tròn — kiểm riêng ở unit test).
   Dep mới: `yaml@2.9.1` vào `packages/plant/package.json` (OQ-262; đã có
   trong tree qua `@vcs/schemas`, không dep ngoài mới).
5. **Docgen** (`packages/plant/src/docgen.ts`): `generateEquipmentMarkdown(
   model: EquipmentModel): string` — thuần, tất định: `# <type>`,
   description, version; bảng Roles (role/kind/type/optional/synonyms);
   bảng Tham số (tên/mặc định/mô tả — motor_dol ghi `.describe()` tiếng
   Việt cho mỗi field paramsSchema); bảng Observables; bảng Equipment fault;
   bảng Preset; mục Trạng thái + Chuyển đổi (từ `model.docs`, OQ-260); mục
   Ghi chú (từ `docs.notes` — gồm OQ-259: defaultRemote/defaultReady chưa
   dùng). `EquipmentModel` thêm `docs?: { states?: Array<{state: string;
   description: string}>; transitions?: string[]; notes?: string[] }`
   (OQ-260) — additive, không breaking; motor_dol điền states/transitions
   từ §7.1. Script `scripts/gen-equipment-docs.ts`: import
   `defaultRegistry` từ `@vcs/plant` (root package.json thêm
   `@vcs/plant: workspace:*` vào devDependencies — tiền lệ
   `scripts/gen-diagnostics.ts` dùng `@vcs/schemas`; OQ-261); lặp
   `listModels()` → ghi `docs/equipment/<type>.md`; `--check`: so sánh với
   file đã commit, khác → exit 1 + liệt kê file. Npm script
   `docs:equipment` (root); CI check job thêm `pnpm docs:equipment --check`
   sau `pnpm docs:diagnostics --check` (1 dòng). `docs/equipment/motor_dol.md`
   commit (file sinh ra).

### Bảng tính tay (quy ước chung — OQ-254)
- T = thời điểm step; `cmd`/`fault`/`clear` ghi ở cột "sau step T" được áp
  sau `engine.step(T)` (hiệu lực từ step T+dt); `expect` kiểm sau step(T),
  trước khi áp cmd/fault của entry đó. stepMs = 10, dt = 10 ms.
- speedPct: +2/3 mỗi bước khi target 100 (100/1500×10), −1/3 mỗi bước khi
  target 0 (100/3000×10); target lấy theo state SAU chuyển đổi (OQ-256).
  Số bước tăng từ 110: T=600 → 50 bước → 33.33; T=610 → 51 → 34;
  T=1000 → 90 → 60.
- currentA (bảng B): base = rated×(noLoad + (1−noLoad)×load×speed/100);
  inrush = rated×(inrushMult−1)×(1−(T−t0)/inrushMs) trong inrushMs đầu từ t0.

**Bảng A — §11.1 base (start/stop), tham số mặc định, ratedCurrentA=0:**
| T | sự kiện sau step | expect sau step T |
|---|---|---|
| 0 | — | STOPPED, runFb=0, overloadOk=1, ready=1, remote=1, speedPct=0, running=0, energized=0 |
| 100 | runCmd=1 | STOPPED (plant chưa thấy) |
| 110 | — | STARTING, runFb=0, speedPct≈0.67 |
| 600 | — | STARTING, runFb=0, speedPct≈33.33 |
| 610 | — | RUNNING, runFb=1, speedPct=34 |
| 1000 | runCmd=0 | RUNNING, runFb=1, speedPct=60 |
| 1010 | — | STOPPING, runFb=1, speedPct≈59.67 |
| 1800 | — | STOPPING, runFb=1, speedPct≈33.33 |
| 1810 | — | STOPPED, runFb=0, speedPct=33 |

**Bảng B — currentFb (ratedCurrentA=10, noLoad 0.35, load 0.8, inrush ×6/1000 ms),**
cmd như bảng A (runCmd=1 sau step 100, =0 sau step 2000):
| T | tính tay | expect |
|---|---|---|
| 110 | base 10×(0.35+0.65×0.8×0.0067)=3.53; inrush 10×5×(1−0)=50 | currentA≈53.53, speedPct≈0.67 |
| 610 | base 10×(0.35+0.52×0.34)=5.27; inrush 10×5×(1−0.5)=25 | currentA≈30.27, speedPct=34 |
| 1110 | base 10×(0.35+0.52×0.6733)=7.00; inrush 0 (1000 ms đã hết) | currentA≈7.00, speedPct≈67.33 |
| 1610 | speed=100 (đạt ở bước 1600: 150 bước ×2/3) | currentA=8.70, speedPct=100 |
| 2010 | STOPPING — contactor đã nhả (state ∉ {STARTING, RUNNING}) | currentA=0, speedPct≈99.67 |

**Bảng C — overload khi RUNNING → TRIPPED + reset (F1):** start như bảng A
(RUNNING từ 610). T=700: fault overload (sau step) — expect RUNNING.
T=710: TRIPPED, runFb=0, overloadOk=0, ready=0, speedPct≈39.67 (ở 700:
60 bước ×2/3=40, rồi target 0 → 40−1/3). T=1000: clear overload (sau
step) — expect TRIPPED. T=1010: TRIPPED (10 < 1000). T=1200: runCmd=0 (sau
step) — expect TRIPPED. T=2000: STOPPED (2000−1000=1000 ≥ 1000, runCmd=0),
speedPct=0 (về 0 ở bước 1900: 39.67 ÷ 1/3 = 119 bước). T=2100: runCmd=1
(sau step) — expect STOPPED. T=2110: STARTING. T=2610: RUNNING.

**Bảng D — overload khi STARTING + tripDelayMs=200 (F2):** runCmd=1 sau
step 100 → STARTING 110. T=300: fault overload (sau step) — expect
STARTING. T=490: STARTING (490−300=190 < 200). T=500: TRIPPED
(500−300=200 ≥ 200), runFb=0 (chưa kịp lên), speedPct≈26.33 (40 bước
×2/3=26.67 rồi target 0 → 26.67−1/3).

**Bảng E — failToStart (F3):** T=100: fault failToStart + runCmd=1 (sau
step) — expect STOPPED. T=110…490: STOPPED, runFb=0, currentA=0,
speedPct=0. T=500: clear failToStart (sau step) — expect STOPPED. T=510:
STARTING (runCmd vẫn 1). T=1010: RUNNING (510+500).

**Bảng F — contactorStuck (F4):** RUNNING từ 610. T=700: fault
contactorStuck (sau step). T=1000: runCmd=0 (sau step) — expect RUNNING.
T=1010: RUNNING (kẹt), runFb=1, speedPct≈60.67 (91 bước ×2/3). T=1500:
clear stuck (sau step) — expect RUNNING. T=1510: STOPPING, runFb=1,
speedPct≈93.67 (141 bước ×2/3=94 rồi target 0 → 94−1/3). T=2310: STOPPED,
speedPct≈66.67 (81 bước giảm ×1/3: 93.67−27).

**Bảng G — notReady (F5):** T=100: fault notReady + runCmd=1 (sau step) —
expect STOPPED, ready=0. T=400: clear notReady (sau step) — expect STOPPED,
ready=0 (tại step 400 fault còn active). T=410: STARTING, ready=1. T=910:
RUNNING.

**Bảng H — localMode (F6):** T=100: fault localMode + runCmd=1 (sau step) —
expect STOPPED, remote=0. T=400: clear localMode (sau step) — expect
STOPPED, remote=0. T=410: STARTING, remote=1. T=910: RUNNING.

**Bảng I — runCmd lại true trong lúc STOPPING bị bỏ qua (F7):** RUNNING từ
610. T=1000: runCmd=0 (sau step) → STOPPING 1010. T=1200: runCmd=1 (sau
step) — expect STOPPING. T=1810: STOPPED (chỉ 1 chuyển đổi/step — OQ-255;
luật 2 không bắn cùng bước), runFb=0, speedPct≈32.67 (1010: 59.67; 81 bước
giảm ×1/3 → 59.67−27). T=1820: STARTING, speedPct≈33.33 (32.67+2/3).
T=2320: RUNNING, speedPct≈66.67 (50 bước ×2/3 sau 1820: 33.33+33.33).

**Bảng J — STARTING abort (F8):** runCmd=1 sau step 100 → STARTING 110.
T=300: runCmd=0 (sau step) — expect STARTING, speedPct≈13.33 (20 bước
×2/3). T=310: STOPPED, runFb=0 (chưa kịp lên), speedPct=13.

**Bảng K — presets (4):**
- K1 noRunFeedback: preset sau step 100 (+runCmd=1). T=610: RUNNING nhưng
  runFb=0 (stuck false thắng emit true), speedPct=34.
- K2 feedbackStuckOn: preset sau step 0. T=10: STOPPED nhưng runFb=1.
- K3 overloadTrip: preset sau step 700 (như bảng C). T=710: TRIPPED.
- K4 commandLost: preset sau step 1000 (đang RUNNING). T=1010: STOPPING
  (plant thấy runCmd=0 dù tag PLC vẫn 1), runFb=1. T=1810: STOPPED.

Tổng: 10 timeline (A–J) + 4 preset (K1–K4) = **14 golden case** = tối thiểu
§11.1; 8 timeline fault (C–J) ≥ 6 theo prompt (5 fault + 3 edge
restart/abort).

### Test target
- Golden: 14 case (A–J + K1–K4) trong 1 file
  `packages/plant/golden/motor_dol.golden.yaml` + harness
  `motor-dol.test.ts` (readdirSync + describe.each + test inventory: đủ 14
  case, id duy nhất).
- Unit (~30):
  - Model definition (2): roles/synonyms/params mặc định đúng §7.1;
    paramsSchema reject (startDelayMs âm, ratedCurrentA âm, loadFraction >
    1, noLoadCurrentFrac < 0) → PL-E001 qua validate.
  - State machine edge (10): overload khi STOPPED không trip; overload clear
    trước khi hết tripDelay → không trip; resetRequiresCmdOff=false → reset
    khi runCmd còn 1 (sau overloadResetMs); overloadNC=false → overloadOk
    đảo; role ready/remote không gán → emit bỏ qua, canRun chỉ theo fault
    (OQ-259); speedPct kẹp 100 (chạy dài); currentFb = 0 khi STOPPING;
    runFb trong STOPPING vẫn true; snapshot/restore giữa STARTING (§11.2:
    snapshot ở T=300, chạy tới 700, restore, chạy lại → trace giống hệt,
    so sánh hash).
  - Golden runner (6): schema reject (t không tăng; gap không phải bội
    stepMs; expect key lạ; file thiếu case); cmd/fault áp sau step (bảng A
    t=100); `{approx, eps}`.
  - Docgen (4): md chứa đủ bảng (roles/params/observables/faults/presets/
    states); states/transitions từ docs render đúng; file commit khớp
    `--check` (CI chạy --check thật).
  - Harness/tags (2): currentFb tag round-trip qua adapter với scaling
    0..100 A (eng→raw→eng); golden harness gán đủ 6 role (validate không
    báo role bắt buộc thiếu).
- **Tổng: ≥ 44 test mới (14 golden + ~30 unit) → tổng ≥ 2165** (từ 2121).
  Coverage plant giữ ≥ 85 lines (OQ-251/OQ-265); diagnostics giữ 58 mã
  (không mã mới).

### Mơ hồ (phân loại)
**Tier A (tự quyết):** vị trí file theo M2 §2 + dep graph; fake model ở lại
test-helpers; `version: '1.0.0'` string theo registry (spec §4.5 ghi number
là lệch, theo registry); spec §7.1 liệt kê **5** fault thiết bị (không phải
6) — "≥6 timeline" thỏa bằng 8 timeline C–J; overload khi STOPPED không
trip (luật 1 chỉ STARTING/RUNNING); overload clear trước tripDelay → không
trip (luật 1 xét lại mỗi bước); `speedPct`/`currentFb` dùng `rateLimitStep`
P2.1; `paramsSchema` không `.strict()` theo quy ước P2.1.
**Tier B (mặc định + ghi OQ + R-007):** OQ-253 (1 file golden/model,
`cases: [...]`); OQ-254 (cmd/fault/clear áp sau step(t), expect sau step(t));
OQ-255 (1 chuyển đổi/step, else-if); OQ-256 (speed/current target theo
state sau chuyển đổi); OQ-257 (expect: số ±0.01 mặc định, `{approx, eps}`
ghi đè, Bool/string chính xác, key lạ → lỗi); OQ-258 (harness gán đủ 6 role,
currentFb scaling 0..100 A, currentA kiểm qua observable); OQ-259
(defaultRemote/defaultReady: chấp nhận, không ảnh hưởng hành vi P2.2 —
luật §7.1 chỉ dùng fault; ghi vào md + semantics, chờ dữ liệu thật xác
minh); OQ-260 (EquipmentModel.docs? + cấu trúc md); OQ-261 (script
`docs:equipment` + CI `--check` + root dep `@vcs/plant`); OQ-262
(`yaml@2.9.1` cho `@vcs/plant`); OQ-263 (tripClearedAt mirror
`ctx.fault('overload').clearedAtMs` — FaultManager là nguồn thật); OQ-264
(định dạng fault entry golden); OQ-265 (coverage plant 85 lines, không
ngưỡng mới); OQ-266 (không bench ở P2.2 — OQ-245 đứng, bench ở P2.3/P2.4;
không-cấp-phát-trong-step kiểm bằng review, không file bench mới).
**Tier C (không có mục chặn P2.2):** không đổi spec/kiến trúc lõi; không dep
ngoài mới (`yaml` đã có trong tree); không hạ ngưỡng; không dữ liệu thật
(X-003 chỉ chặn P2.7); OQ-161 không chạm; D-006/D-007 không liên quan; không
kiểm thật. Plan → triển khai liên tục theo quyết định 2026-11-25.

### Rủi ro top-3
1. **Sai ngữ nghĩa timing 1 bước** (cmd/fault áp trước hay sau step; 1
   chuyển đổi/step) → sai cả 14 golden. Giảm: bảng tính tay A–K + OQ-254/255
   + test ghim t=100 (bảng A).
2. **Speed/current target tính theo state trước/sau chuyển đổi** (OQ-256) —
   nếu sai, speed lệch 1 bước ở mọi biên (610/1010/1810). Giảm: bảng A ghim
   speedPct tại 610/1010/1810 + OQ-256.
3. **Docgen/CI `--check` drift** (md commit khác md sinh). Giảm: test so
   sánh + CI `--check` (mẫu gen-diagnostics); script chạy trong gate.

### Kết quả triển khai
**Kết quả triển khai (2026-11-26, commit feat sau plan — xem git log):** 50 test mới
(14 golden + 16 model unit + 14 runner + 4 docgen + 1 inventory + 1 registry),
tổng **2171/2171 (91 file)** — vượt mục tiêu ≥ 44/≥ 2165. Gate xanh ở bản sao
sạch `~/.cache/vcs-p22` (install thật, lockfile cập nhật): lint 0, typecheck 0,
depcheck 0 (145 modules, 301 deps), test 2171/2171 + coverage plant **93.94%
lines** (motor_dol 100%, docgen 100%, runner 85.18%; ≥ 85), diagnostics
--check khớp (58 mã, không mã mới), docs:equipment --check khớp (1 model),
review:cheats SẠCH, build 3/3. e2e CHƯA CHẠY (không chạm web); bench không
làm ở P2.2 (OQ-266). OQ-253…266 đóng (đã áp dụng, bằng chứng ở gate này);
OQ-267 mới (tier B, mở): `ctx.fault()`/`ctx.emit()` cấp phát mỗi bước —
ghi nhận, sửa ở P2.3/P2.4. `docs/semantics.md` thêm §21. `docs/equipment/
motor_dol.md` sinh bằng `pnpm docs:equipment` (4623 bytes).

**Lệch so với plan (tier B — test/bảng tính tay chứng minh, không đổi spec):**
1. **Bảng tính tay speedPct sai ở bước chuyển trạng thái (D/F/I):** plan tính
   speed ở bước chuyển như vừa tăng (theo state cũ) vừa giảm (theo state
   mới); thực tế rate limiter chỉ áp 1 lần/bước theo target của state SAU
   chuyển đổi (OQ-256). Script tham chiếu độc lập (`/tmp/p22-ref.mjs`,
   chỉ cài luật §7.1) xác nhận giá trị đúng — golden dùng giá trị đúng:
   D T=500: 25.6667 (plan 26.33); F T=1510: 93 (plan 93.67), T=2310: 66.3333
   (plan 66.67); I T=1810: 33 (plan 32.67), T=1820: 33.6667 (plan 33.33),
   T=2320: 67 (plan 66.67). Bảng A/C/E/G/H/J khớp plan.
2. **Bảng G/H, T=100:** plan ghi ready/remote=0, nhưng theo OQ-254 fault chỉ
   áp SAU step(100) nên ở T=100 ready/remote vẫn =1; giá trị 0 dời sang
   T=110 (đã thêm step T=110 vào golden, expect ready/remote=false).
3. **Số tham số:** spec §7.1 liệt kê **15** tham số (plan ghi 14 là đếm
   thiếu) — implement đủ 15, test ghim `defaultParams` đủ 15.
4. **Bug nền P2.1 (sửa nền + ghi đây):** `PlantEngine.snapshot()` giữ
   `state` bằng reference nên restore không tua được state (probe:
   snapshot ở T=300 STARTING/14, chạy tới 600, restore vẫn RUNNING/34).
   Sửa 1 dòng `engine.ts`: `state: structuredClone(rt.state)` (S là
   JSON-serializable theo hợp đồng). Test snapshot P2.2 ghim cả state sau
   restore (STARTING, speedPct ≈ 14) lẫn hash trace. Lưu ý: test hash cũ
   của P2.1 vẫn xanh vì `TraceHasher` chỉ hash luồng thay đổi tag (không có
   timestamp) — runFb false→true xảy ra 1 lần ở cả 2 lần chạy nên hash trùng
   dù thời điểm khác nhau; test P2.2 mới ghim state nên bắt được lỗi.
5. **Hình dạng API golden:** `runPlantGolden(engine, golden)` trong plan
   thành `runPlantGoldenCase(ctx, case)` (1 case/lần, harness dựng fresh
   engine mỗi case + `describe.each`) — cùng ngữ nghĩa OQ-253/254, chỉ rõ
   hình dạng hàm.
6. **`docs` của `EquipmentModel`:** thêm `ModelDocs` + `deriveModel`
   chuyển tiếp `docs` (additive, không breaking) — plan chỉ nói
   `EquipmentModel.docs?`, deriveModel cần cùng field để không mất docs
   khi derive.
7. **Test `speedPct kẹp 100`:** plan không cho mốc cụ thể; test chia 2 pha
   (chạy dài tới 2000 kẹp 100; dừng ở 2010, về 0 ở 5100).
8. **Test `currentFb` tag round-trip:** đọc lại qua adapter cho 53.53 ±
   0.01 (sai số làm tròn raw 1 đơn vị ≈ 0.0036 A) — ghim ở OQ-258.

## 26. P2.3 — các model còn lại (plan)

**Prompt (PROMPTS M2, phase P2.3 — nguyên văn):**
```
Làm P2.3 theo AGENTS.md §9. Đọc: … → M2 §7.2–7.8, 11.1.
Nhiệm vụ: motor_vfd, valve_onoff, valve_ctrl + damper (deriveModel), analog_sensor, switch_di, silo_bin, conveyor_simple. Mỗi model 1 commit; golden timeline + test fault; docgen.
Gate: số golden theo M2 §11.1; docs/equipment/*.md sinh tự động và CI --check khớp.
```
**Nhánh:** `m2/p2.3-other-models` (từ `52b9fbb`, nội dung = develop sau PR #32).
**Trạng thái:** ☑ plan → ☐ implement → ☐ gate → ☐ PR → ☐ merge.

### Đọc
- AGENTS.md (luật, gate, tier A/B/C); docs/agent/SOUL.md; docs/AUTONOMY.md;
  PROMPTS M2 phase P2.3; M2 spec §7.2–7.8 (model), §11.1 (golden tối thiểu),
  §11.2 (engine), §12 (bench), §15 (mặc định); STATE §25 (P2.2);
  AMENDMENTS (không mục nào đổi M2 §7/§11); OWNER-INBOX (§6 R-007);
  PACKAGE-RULES.md §`@vcs/plant`.
- Điểm xuất phát P2.2 (đã merge PR #32 `6e5505c`, 2026-11-26 04:59 +07):
  `@vcs/plant` (registry + `deriveModel`, engine, FaultManager, adapter,
  delay/lag/rate-limit/hysteresis/on-off-delay/`DelayLine`, rng mulberry32,
  EventLog, source manual/const/ramp/sine/link + topo, snapshot/restore
  deep-copy state, golden runner + schema, docgen + `docs:equipment` +
  CI `--check`), model `motor_dol` (6 role, 15 param, 5 state, 6 luật),
  2171 test (91 file), plant coverage 94.06% lines, diagnostics 58 mã,
  lint heap 4096 (script `lint` đã có NODE_OPTIONS).
- Đã kiểm code thật (không suy đoán): `registry.ts` (`deriveModel` spread
  base + patch, không override `paramsSchema`); `engine.ts` (1 source/thiết
  bị qua `inst.source`, `setSource`/`setManual`, `ctx` ổn định identity mỗi
  bước, `#emit` tạo key `${id}:${role}` + object kết quả `applyEmit`,
  `equipmentFault()` spread params — OQ-267); `source.ts` (`evalSource`
  thuần, nhận `getObs`); `delay.ts` (`DelayLine` ring buffer n bước +
  snapshot/restore — chỉ FaultManager dùng, KHÔNG ở được trong state model
  vì class instance không JSON-serializable); `golden/runner.ts`
  (expect resolve role trước rồi observable; số `|a−b| ≤ 0.01`);
  `golden/motor-dol.test.ts` (inventory assert đúng 1 file/14 case — sẽ vỡ
  khi thêm file golden thứ 2, OQ-295); `scripts/gen-equipment-docs.ts`
  (lặp `defaultRegistry.list()` — model mới tự vào docs);
  `scripts/check-bench-regression.mjs` (METRICS hardcode 4 key +
  heap tuyệt đối, chưa có key plant); `bench/*.bench.ts` (mỗi file merge
  key riêng vào `bench/results.json`); `fault.ts` (14 loại signal fault).

### Tóm tắt hiểu biết (≤ 8 dòng)
1. P2.3 = 7 model mới + `damper` (derive từ `valve_ctrl`): `motor_vfd`,
   `valve_onoff`, `valve_ctrl`, `damper`, `analog_sensor`, `switch_di`,
   `silo_bin`, `conveyor_simple` (M2 §7.2–7.8); mỗi model 1 commit.
2. Tái dùng toàn bộ nền P2.1/P2.2: golden runner/schema, docgen, helpers
   (`lagStep`/`rateLimitStep`/`hysteresisStep`/on-off-delay), adapter,
   FaultManager, source engine. Chỉ mở rộng nền ở 2 chỗ (đều additive):
   named sources cho `silo_bin`/`conveyor_simple` (OQ-290), harness golden
   tổng quát (OQ-295).
3. Golden tối thiểu §11.1: vfd 10, valve_onoff 10, valve_ctrl 6, damper 3
   (không có trong §11.1 — OQ-298), analog_sensor 8, switch_di 8,
   silo_bin 6, conveyor_simple 8 = **59 case**; mỗi fault ≥ 1 test.
4. Bench plant §12 (OQ-245 hoãn từ P2.1): 500 thiết bị hỗn hợp, ≥ 5000
   bước/s, heap < 1 MB sau 100 000 bước — đo ở P2.3 (OQ-296).
5. OQ-267 (ctx.fault/emit cấp phát mỗi bước): đo bằng bench trước, sửa
   sau, ghi số trước/sau (OQ-297) — không sửa mù.
6. Không cần I/O list thật (X-003 chỉ chặn P2.7); không chạm OQ-161
   (không FB lồng); không đổi spec M1 → không SCR.
7. Không mã diagnostic mới (dùng PL-E001/E003/E012/E020 có sẵn);
   coverage plant giữ 85 lines; diagnostics giữ 58 mã.
8. Test target ≥ 150 mới (59 golden + ~83 unit + ~18 nền/harness/bench),
   tổng ≥ 2321.

### Phạm vi
**Làm:**
- 8 model mới (`packages/plant/src/models/<model>.ts` + test + golden YAML
  + đăng ký `defaultRegistry` trong `models/index.ts` + export qua
  `index.ts`): `motor_vfd`, `valve_onoff`, `valve_ctrl`, `damper`
  (deriveModel từ `valve_ctrl`), `analog_sensor`, `switch_di`,
  `silo_bin`, `conveyor_simple` (deriveModel từ `motor_dol` + step wrapper).
- Nền additive (2 chỗ): named sources (OQ-290, trong commit `silo_bin`);
  harness golden tổng quát (OQ-295, trong commit `motor_vfd`).
- Bench plant `bench/plant.bench.ts` + nối vào script `pnpm bench` +
  `check-bench-regression.mjs` mở rộng + `bench/baseline.json` thêm key
  plant (OQ-296); sửa OQ-267 (OQ-297) — 2 commit riêng (bench, rồi fix).
- `docs/equipment/<model>.md` × 8 (sinh bằng `pnpm docs:equipment`,
  commit); `docs/semantics.md` §22 mới; STATE §26 + OQ-268…300 + R-008.
- Thứ tự commit (PROMPTS: mỗi model 1 commit): (1) `motor_vfd`,
  (2) `valve_onoff`, (3) `valve_ctrl`, (4) `damper`, (5) `analog_sensor`,
  (6) `switch_di`, (7) `silo_bin`, (8) `conveyor_simple`,
  (9) bench plant, (10) OQ-267 fix.
**Không làm (out of scope):** loader file `plant/*.yaml` (P2.4, OQ-252);
vòng kín + CLI `plant run` (P2.4); import CSV/XLSX (P2.5);
address/validate/diff (P2.6); auto-suggest (P2.7, X-003); UI (P2.8);
model P1 (crusher, mill, fan+damper, kiln drive, clinker cooler — ngoài M2,
chỉ cần framework cho phép thêm bằng `registerModel`); sửa nền P2.1/P2.2
(engine/FaultManager/adapter) trừ 2 chỗ ghi trên + khi test chỉ ra lỗi —
khi đó sửa nền + ghi vào §26 "Lệch so với plan".

### Thiết kế
**0. Nguyên tắc chung (tái dùng P2.2, không phát minh lại):** mỗi model là
`EquipmentModel` (`paramsSchema` zod không `.strict()` — quy ước P2.1;
unknown key bị strip, test ghim); roles + synonyms **nguyên văn §7.2–7.8**
(không tự bịa); `docs` (states/transitions/notes, OQ-260) cho docgen;
`version: '1.0.0'` string (theo registry, spec §4.5 ghi `version: number`
là lệch đã biết từ P2.2, không đổi registry); state JSON-serializable;
step không cấp phát (trừ 1 ngoại lệ có ghi OQ: proxy ctx của conveyor,
OQ-292); cmd/fault áp sau step(t), expect sau step(t) (OQ-254); số so
`|a−b| ≤ 0.01` (OQ-257); 1 file golden/model, harness dựng fresh engine
mỗi case (OQ-253/295). Harness test-helpers: thêm `make<Model>Setup`
mỗi model + dispatcher `makeModelSetup(model, …)` (OQ-295); tag harness
gán đủ role (OQ-258); AO scaling 0..100 % (OQ-299).
**1. `motor_vfd` (§7.2):** 8 role (runCmd DO bắt buộc; speedRef AO % bắt
buộc; runFb DI bắt buộc; speedFb AI % bắt buộc; ready/vfdFaultOk/remote DI
tùy chọn; currentFb AI A tùy chọn); 9 tham số (`accelTimeS 10`,
`decelTimeS 10`, `minSpeedPct 0`, `maxSpeedPct 100`, `runThresholdPct 2`,
`speedFbLagMs 200`, `coastTimeS 20`, `ratedCurrentA 0`, `loadFraction 0.7`).
`target = runCmd && canRun ? clamp(speedRef, min, max) : 0`; `speed` đuổi
`target` bằng `rateLimitStep` (up `100/(accelTimeS×1000)`,
down `100/(decelTimeS×1000)` mỗi ms); `runFb = speed > runThresholdPct`;
`speedFb = lag(speed, speedFbLagMs)` (+ offset fault = 0, OQ-268);
`currentA` theo OQ-274. States `STOPPED/RAMP_UP/AT_SPEED/RAMP_DOWN/TRIPPED`,
chuyển đổi + thoát TRIPPED theo OQ-273 (so bằng `|speed−target| ≤ 1e-9`,
không `===` float). Faults: `vfdTrip` (target=0, decel coast
`100/(coastTimeS×1000)`, `ready=false`, `vfdFaultOk=false`),
`rampFail` (OQ-272), `speedDeviation{pct}` (OQ-270), `commLoss` (OQ-271),
`notReady`, `localMode`. Emit mỗi bước: runFb/speedFb/ready/remote/
vfdFaultOk/currentFb (ready/remote/vfdFaultOk theo OQ-269).
Observables: `speedPct`, `targetPct`, `currentA`, `running`, `state`.
**2. `valve_onoff` (§7.3):** 5 role (openCmd DO bắt buộc; closeCmd DO tùy
chọn; openLs/closedLs DI bắt buộc; fault DI tùy chọn); 5 tham số
(`travelTimeMs 5000`, `singleSolenoid false`, `lsThresholdPct 1`,
`initialPosPct 0`, `bothCmdPolicy 'hold'`). `dir = +1` nếu openCmd (và
!closeCmd khi double), `−1` nếu closeCmd hoặc (single && !openCmd), `0`
nếu hold; `pos += dir × 100/travelTimeMs × dt` (clamp 0..100);
`openLs = pos ≥ 100−thr`, `closedLs = pos ≤ thr`. States
`CLOSED/OPENING/OPEN/CLOSING/INTERMEDIATE` suy từ pos + dir
(pos==0 → CLOSED; pos==100 → OPEN; dir +1 → OPENING; dir −1 → CLOSING;
còn lại INTERMEDIATE). Faults: `stuckOpen`/`stuckClosed` (OQ-278),
`stuckAtPos{pct}` (pos đóng băng tại giá trị khi fault bật — lưu vào
state `frozenPos`), `slowTravel{factor}` (OQ-279), `travelTimeout`
(OQ-276), `lsOpenFail`/`lsClosedFail` (LS tương ứng luôn false).
`fault` DI = OR các equipment fault đang active, polarity theo OQ-275.
`bothCmdPolicy` chỉ `'hold'` (OQ-277, warn 1 lần qua `ctx.log('warn')`
+ flag state `warnedBothCmd`). Observables: `posPct`, `moving`
(dir != 0), `state`.
**3. `valve_ctrl` + `damper` (§7.4):** 5 role (posRef AO % bắt buộc;
posFb AI % bắt buộc; fault DI tùy chọn; closedLs/openLs DI tùy chọn);
6 tham số (`strokeTimeS 20`, `lagMs 0`, `deadbandPct 0.5`,
`failPosition 'hold'|'close'|'open'`, `initialPosPct 0`,
`posFbRange {engMin:0, engMax:100}`). `target = |posRef−pos| >
deadband ? clamp(posRef,0,100) : pos`; `rateLimitStep` với
`100/(strokeTimeS×1000)`; `posFb = lag(pos, lagMs)` (lagMs=0 → bám ngay).
closedLs/openLs ngưỡng cố định 1% (OQ-280). Faults: `stuck` (pos đóng
băng), `drift{pctPerHour}` (OQ-281), `positionerFail` (OQ-282),
`signalLoss` (OQ-283). `fault` DI theo OQ-275. Observables: `posPct`,
`targetPct`. `damper = deriveModel(valve_ctrl, {type:'damper',
defaultParams:{strokeTimeS:30}, description, docs})` — cùng
`paramsSchema` (deriveModel không override schema, đã kiểm code);
golden riêng 3 case (OQ-298).
**4. `analog_sensor` (§7.5):** 1 role (`raw` AI Int bắt buộc, unit theo
param); 6 tham số (`engMin`, `engMax`, `unit` — bắt buộc, OQ-284;
`tauMs 0`, `noiseStd 0`, `initialValue` — OQ-286); `hasSource: true`
(bắt buộc có source: manual/const/ramp/sine/link — engine mặc định
`const 0` khi không cấu hình, như `fake_sensor` P2.1). `pv_target =
ctx.source()`; `pv = lag(pv, pv_target, tauMs)`; `eng_out = pv + noise`
(noise Gaussian Box-Muller, OQ-285; `noiseStd==0` → không gọi `rand()`
để khỏi trôi PRNG stream); `emit('raw', eng_out)` (engine scale về raw
theo `engMin/engMax`, clamp raw [−4864, 32511]). Không có equipment fault
riêng — dùng signal fault (`drift`, `stuck`, `freeze`, `noise`, `spike`,
`wireBreak`, `offset`, `gain` — 8/14 loại của `signalFaultTypeSchema`,
mỗi loại ≥ 1 golden). Preset: `wireBreak`/`drift`/`stuck`/`noisy` →
signal fault tương ứng trên role `raw`, không params (dùng mặc định
FaultManager); drift rate cụ thể thì dùng entry `{signal}` trực tiếp
trong golden. Observables: `pv` (eng), `raw` (int).
**5. `switch_di` (§7.6):** 1 role (`di` DI Bool bắt buộc); 8 tham số
(`kind` — bắt buộc, enum `level_high|level_low|zero_speed|pull_cord|
limit|generic`; `invert false`; `onDelayMs 0`; `offDelayMs 0`;
`threshold` — mặc định 0 khi không cho; `hysteresis 0`;
`condition` — mặc định `'gt'`; `initialActive false`);
`hasSource: true` (manual bool, hoặc link tới observable số/bool).
`cond`: source bool → `cond = value`; source số → so theo `condition`
(`gt/ge/lt/le`) + hysteresis qua `hysteresisStep` (bật khi vượt
`threshold`, tắt khi trở lại qua `threshold ∓ hysteresis` — `gt/ge`:
tắt khi `≤ threshold − hysteresis`; `lt/le`: tắt khi
`≥ threshold + hysteresis`). `cond` → on/off-delay qua
`onDelayStep`/`offDelayStep` (state `DelayTimerState`) → `active` →
fault `stuckActive`/`stuckInactive` (OQ-289) → `chatter{periodMs}`
(OQ-288) → `di = invert ? !active : active`. Mặc định theo `kind`
(OQ-287): `pull_cord` ép `invert=true` (params.invert bị bỏ qua, ghi
docs); `zero_speed` ép `condition='lt'`; các kind khác dùng params.
Observables: `active`, `di`.
**6. `silo_bin` (§7.7):** 4 role (đều tùy chọn: `levelRaw` AI,
`levelHigh`/`levelLow`/`levelHighHigh` DI); 9 tham số (`capacityT 100`,
`initialLevelPct 30`, `highPct 90`, `lowPct 10`, `highHighPct 97`,
`hystPct 2`, `engMin 0`, `engMax 100`, `levelLagMs 0`); KHÔNG có
equipment fault (spec không liệt kê — chỉ signal fault trên `levelRaw`).
Nguồn vào/ra là **named sources** `inflow`/`outflow` (OQ-290, mặc định
`const 0` khi không cấu hình). `mass += (inflow − outflow) ×
dt/3 600 000` (t/h × ms), clamp `[0, capacityT]`; `levelPct =
mass/capacityT×100`; `levelPct` báo cáo = lag(levelPct, levelLagMs),
`massT` không lag (OQ-291). Switch có hysteresis: `levelHigh` bật khi
`≥ highPct`, tắt khi `< highPct − hystPct`; `levelLow` bật khi
`≤ lowPct`, tắt khi `> lowPct + hystPct`; `levelHighHigh` mirror
levelHigh (OQ-291). `emit('levelRaw', levelPct_lagged)` (adapter scale
theo `engMin/engMax` của params). Observables: `levelPct`, `massT`,
`inflowTph`, `outflowTph`.
**7. `conveyor_simple` (§7.8):** `deriveModel(motorDolModel, …)` + step
wrapper (OQ-292): 8 role (6 của motor_dol + `zeroSpeed` DI tùy chọn +
`pullCord` DI tùy chọn); 19 tham số (15 của motor_dol +
`zeroSpeedThresholdPct 5`, `transportDelayMs 20000`, `loadTph 0`,
`pullCordHardwired true`). Step: (1) `inhibited = fault('pullCordTrip')
.active && pullCordHardwired` → gọi `motorDolModel.step(proxyCtx)` với
proxy `cmd('runCmd')` ép `false` khi inhibited (1 object/step/conveyor —
ngoại lệ không-cấp-phát duy nhất, OQ-292, bench đo); (2)
`beltSpeed = fault('beltSlip').active ? 0 : state.speedPct` (speedPct
của motor sau step); `zeroSpeed = beltSpeed < threshold`;
(3) `load = named source 'load' nếu có, ngược lại params.loadTph`
(OQ-294); `deliveredTph = delayLine(load × beltSpeed/100,
transportDelayMs)` — delay line là **ring buffer inline trong state**
`{buf: number[], idx: number}` (KHÔNG dùng class `DelayLine` — instance
class không JSON-serializable cho state model; OQ-292); `n =
transportDelayMs/stepMs` bước, output = input của n bước trước, khởi
tạo 0. (4) `pullCord = !fault('pullCordTrip').active` (emit mỗi bước).
Faults: 5 của motor_dol + `beltSlip`, `pullCordTrip`, `beltBlocked`
(OQ-293: deliveredTph=0 + delay line đóng băng). Observables: của
motor_dol + `beltSpeedPct`, `deliveredTph`.
**8. Named sources (OQ-290, landing ở commit `silo_bin`):**
`equipmentInstanceSchema` thêm `sources?: Record<string, SourceSpec>`
(additive, `@vcs/schemas`); engine: `rt.namedSources: Map<string,
SourceRuntime>` + `rt.namedSourceValues`, resolve mỗi bước bằng
`evalSource` (như source chính); `StepCtx.source(name?: string)`
(additive — không đối số = source chính, không đổi hành vi);
`validatePlantConfig` + topo sort bao cả link của named sources
(chu trình → PL-E020); snapshot/restore mở rộng entry equipment với
named sources (deep-copy như source chính, theo mẫu P2.2);
`setSource(equipmentId, spec, name?)` + `setManual(equipmentId, value,
name?)` (tham số `name?` additive). Unit test riêng cho named sources
(const/ramp/link + topo + snapshot/restore + validate lỗi link treo).
**9. Harness golden tổng quát (OQ-295, landing ở commit `motor_vfd`):**
thay `packages/plant/src/golden/motor-dol.test.ts` bằng
`packages/plant/src/golden/golden.test.ts`: `readdirSync` mọi
`*.golden.yaml` + `describe.each` chạy mọi case + inventory test
assert tối thiểu §11.1 theo model (motor_dol 14, motor_vfd 10,
valve_onoff 10, valve_ctrl 6, damper 3, analog_sensor 8, switch_di 8,
silo_bin 6, conveyor_simple 8), stepMs 10, seed 42, id duy nhất;
dispatch setup theo model qua `makeModelSetup(model, …)` trong
`test-helpers.ts` (mỗi model có `make<Model>Setup` riêng, mẫu
`makeMotorDolSetup`: signals/defMap/tagDefs).
**10. Bench plant (OQ-296, commit 9):** `bench/plant.bench.ts` (mẫu
`bench/softplc.bench.ts`: warm-up + trung vị + ngưỡng + exit ≠ 0 khi
FAIL): 500 thiết bị hỗn hợp, mix ×10 của fixture §11.3 (80 motor_dol,
40 motor_vfd, 60 valve_onoff, 30 valve_ctrl, 140 analog_sensor,
100 switch_di, 30 silo_bin, 20 conveyor_simple); stepMs 10; ngưỡng §12:
**≥ 5000 bước/s** và **heap < 1 MB sau 100 000 bước**; nối vào script
`pnpm bench` (bước thứ 4, sau softplc); kết quả merge key
`plantStepsPerSec` + `plantHeapIncreaseMB` vào `bench/results.json`
(theo mẫu merge của `orchestrator.bench.ts`); `check-bench-regression.mjs`
thêm `plantStepsPerSec` (higherIsBetter) + kiểm heap plant tuyệt đối
(< 1 MB); `bench/baseline.json` thêm key plant sau khi đo trung vị
5 lần chạy trên VM (implementer đo + ghi median + ranges, mẫu P0.7).
**11. OQ-267 fix (OQ-297, commit 10):** đo trước bằng bench plant (ghi
số baseline vào §26), rồi sửa 2 điểm nóng: (a)
`FaultManager.equipmentFault()` trả về **object kết quả cache theo
record** (cập nhật tại chỗ khi advance/inject/clear; `params` trả về
tham chiếu, hợp đồng chỉ-đọc — ghi chú trong code, không spread mỗi
lần gọi); (b) `PlantEngine.#emit` precompute key `${id}:${role}` lúc
init (cache theo role trên RuntimeEquipment) + `applyEmit` ghi vào
slot kết quả tái dùng thay vì tạo object mới mỗi emit. Kiểm lại: bench
chạy lại (ghi số trước/sau), determinism không đổi (toàn bộ golden
xanh — hành vi giống hệt), gate đủ xanh. Nếu bench cho thấy heap đã
< 1 MB với biên lớn VÀ steps/s ≥ 5000 với biên lớn thì vẫn sửa (cấp
phát là lãng phí rõ ràng, không phải tối ưu mù) — ghi rõ số đo.

### Bảng tính tay A–K (script tham chiếu độc lập `/tmp/p23-ref.mjs` — chỉ cài luật spec, không import code repo; giá trị dưới đây là output của script, implementer dùng làm kỳ vọng golden)
Quy ước chung: stepMs 10; cmd/fault áp SAU step(t) (OQ-254); expect kiểm
sau step(t). Giá trị số làm tròn 4 chữ số thập phân (golden so ±0.01).
- **A — motor_vfd cơ bản** (accel 10s, decel 10s, speedRef 50, lag 200,
  thr 2, rated 10, load 0.7; runCmd=1 + speedRef=50 áp sau step(100),
  runCmd=0 áp sau step(6000)):

  | T | speed | speedFb | runFb | currentA | state |
  |---|---|---|---|---|---|
  | 110 | 0.1 | 0.0049 | false | 0.007 | RAMP_UP |
  | 300 | 2.0 | 0.7671 | **true** | 0.14 | RAMP_UP |
  | 310 | 2.1 | 0.8321 | true | 0.147 | RAMP_UP |
  | 5100 | 50 | 48.0496 | true | 3.5 | AT_SPEED |
  | 6010 | 49.9 | 49.9745 | true | 3.493 | RAMP_DOWN |
  | 11000 | 0 | 1.9504 | false | 0 | STOPPED |

  **Bẫy float (ghi rõ để implementer KHÔNG "sửa" theo toán exact):**
  T=300 speed tích lũy float = 2.0000000000000004 > 2 → `runFb=true`
  (toán exact cho 2.0 → false). Golden ghim `true` (script đã kiểm).
  T=11000 speedFb vẫn 1.9504 (lag tụt sau speed — speed về 0 dần trong
  5 s, không phải tức thì).
- **B — valve_onoff cơ bản** (travel 5000ms, 0.2%/bước; openCmd=1 sau
  step(100), closeCmd=1 sau step(6000)):

  | T | pos | openLs | closedLs | state |
  |---|---|---|---|---|
  | 110 | 0.2 | false | true | OPENING |
  | 5050 | 99 | true | false | OPENING |
  | 5100 | 100 | true | false | OPEN |
  | 10950 | 1 | false | true | CLOSING |
  | 11000 | 0 | false | true | CLOSED |
- **C — valve_ctrl cơ bản** (stroke 20s, 0.05%/bước, deadband 0.5;
  posRef=80 sau step(100)):

  | T | pos | ghi chú |
  |---|---|---|
  | 110 | 0.05 | — |
  | 16100 | **79.55** | **dừng trong deadband, KHÔNG đạt 80** (|80−79.55|=0.45 ≤ 0.5 → target giữ 79.55); implementer KHÔNG sửa thành 80 |

  Deadband: pos=80, posRef=80.3 → |80.3−80|=0.3 ≤ 0.5 → target giữ 80.
- **D — analog_sensor cơ bản** (source const 50, tau 100, noise 0,
  eng 0..100; raw = round(pv×276.48)):

  | T | pv | raw |
  |---|---|---|
  | 10 | 9.0635 | 2506 |
  | 100 | 33.3564 | 9222 |
  | 200 | 43.8772 | 12131 |
  | 500 | 49.6952 | 13740 |

  (T=10 là sau 2 bước T=0,10 — lag factor 1−exp(−0.1)=0.095163/bước.)
- **E — switch_di cơ bản** (gt, thr 50, hyst 5, onDelay 100, offDelay 200;
  source link số: 60 từ sau step(100), 40 từ sau step(1000)):

  | T | value | cond | active | di |
  |---|---|---|---|---|
  | 110 | 60 | true | false | false |
  | 200 | 60 | true | true | true |
  | 1010 | 40 | false | true | true |
  | 1200 | 40 | false | false | false |

  (onDelay đủ 100 ms tại T=200 — elapsed tích từ T=110; off-delay giữ
  active tới T=1200. cond tắt khi value < 45 = thr − hyst.)
- **F — silo_bin cơ bản** (capacity 100t, init 30t; inflow 3600 t/h =
  0.01 t/bước; outflow 3600 t/h = 0.01 t/bước):

  | Case | T | mass | levelPct | switch |
  |---|---|---|---|---|
  | inflow 3600, outflow 0 | 1000 | 31.01 | 31.01 | — |
  | inflow 3600, outflow 0 | 59990 | 90.0 | 90.0 | levelHigh=true (≥ 90) |
  | inflow 3600, outflow 0 | 60000 | 90.01 | 90.01 | levelHigh=true |
  | inflow 0, outflow 3600 | 19990 | 10.0 | 10.0 | levelLow=true (≤ 10) |
  | inflow 0, outflow 3600 | 20000 | 9.99 | 9.99 | levelLow=true |
- **G — conveyor_simple cơ bản** (motor_dol mặc định: accel 1500,
  coast 3000, startDelay 500; loadTph 100; transportDelay 20000ms =
  2000 bước; threshold 5; runCmd=1 sau step(100)):

  | T | state | speedPct | beltSpeed | zeroSpeed | deliveredTph |
  |---|---|---|---|---|---|
  | 110 | STARTING | 0.6667 | 0.6667 | true | 0 |
  | 180 | STARTING | 5.3333 | 5.3333 | false | 0 |
  | 610 | RUNNING | 34 | 34 | false | 0 |
  | 1610 | RUNNING | 100 | 100 | false | 0 |
  | 20110 | RUNNING | 100 | 100 | false | 0.6667 (= input T=110) |
  | 20610 | RUNNING | 100 | 100 | false | 34 (= input T=610) |
  | 21610 | RUNNING | 100 | 100 | false | 100 (= input T=1610) |
- **H — motor_vfd trip/coast** (đang chạy speed 50, vfdTrip áp sau
  step(6000), coast 20s = 0.05%/bước): T=6010 speed 49.95, ready=false,
  vfdFaultOk=false; T=11010 speed 24.95; T=16010 speed 0 (50/0.05 =
  1000 bước).
- **I — valve_onoff fault/edge** (travel 5000): (1) bothCmd: openCmd=1
  + closeCmd=1 sau step(100) → pos giữ 0, warn 1 lần, state
  INTERMEDIATE (pos 0 nhưng dir 0 — CLOSED hay INTERMEDIATE? pos==0 →
  CLOSED theo định nghĩa §Thiết kế.2 — golden ghim CLOSED + warn);
  (2) slowTravel factor 2 (travel hiệu dụng 10000ms, 0.1%/bước):
  openCmd=1 sau step(100) → pos 99 tại T=10000, pos 100 tại T=10100;
  (3) stuckAtPos 40: pos đóng băng 40 dù openCmd=1 (fault áp sau
  step(1000) khi pos=18 — frozenPos=18, golden ghim pos=18 sau đó).
  (Lưu ý (3): frozenPos lấy giá trị pos TẠI LÚC fault bật — implementer
  lưu `frozenPos` trong state khi fault chuyển active.)
- **J — analog_sensor signal fault** (source const 50, tau 0, noise 0):
  wireBreak preset → raw=32767 (wireBreakRaw mặc định); stuck →
  pv đóng băng tại giá trị khi fault bật; drift → pv trôi (rate theo
  params của FaultManager — golden dùng entry `{signal}` explicit);
  noise σ=1 → giá trị pv từng bước theo Box-Muller — implementer tính
  bằng script tham chiếu mở rộng (cùng PRNG mulberry32 seed 42) rồi
  ghim, không đoán.
- **K — switch_di kind/chatter:** (1) pull_cord (manual bool):
  manual=false → di=true (bình thường); manual=true áp sau step(100)
  → active=true → di=false tại T=110 (onDelay 0); (2) chatter
  periodMs=100 (fault áp sau step(100), cond=true từ trước): di lật
  mỗi 100 ms — T=200 di=false, T=300 di=true, T=400 di=false
  (toggle theo `floor((T−sinceMs)/100) % 2`).

### Mơ hồ (phân loại)
**Tier A (tự quyết):** tên file model/golden (`<model>.ts`,
`<model>.golden.yaml`); tên helper test-helpers (`make<Model>Setup`);
cấu trúc `bench/plant.bench.ts` theo mẫu softplc; key results
`plantStepsPerSec`/`plantHeapIncreaseMB`; thứ tự 10 commit (§Phạm vi);
bố cục `docs/semantics.md` §22 theo mẫu §21.
**Tier B (mặc định + ghi OQ):** OQ-268…300 dưới đây (33 mục) — tóm tắt:
OQ-268 speedFb offset=0; OQ-269 faultNC vfd + ready/remote/vfdFaultOk;
OQ-270 speedDeviation = target lệch; OQ-271 commLoss latch lệnh +
speedFb freeze; OQ-272 rampFail đóng băng speed; OQ-273 state vfd +
eps 1e-9; OQ-274 currentA vfd; OQ-275 fault DI valve = OR + faultNC
default false; OQ-276 travelTimeout inject (đóng băng pos);
OQ-277 bothCmdPolicy chỉ 'hold' + warn 1 lần; OQ-278 stuckOpen/Closed
ép pos 100/0; OQ-279 slowTravel nhân travelTime; OQ-280 LS valve_ctrl
cố định 1%; OQ-281 drift; OQ-282 positionerFail; OQ-283 signalLoss;
OQ-284 analog_sensor engMin/engMax/unit bắt buộc; OQ-285 noise
Gaussian + presets; OQ-286 initialValue; OQ-287 switch_di kind
defaults + threshold default 0; OQ-288 chatter toggle mỗi periodMs;
OQ-289 stuckActive/Inactive ở mức active; OQ-290 named sources;
OQ-291 levelLag + levelHighHigh hyst; OQ-292 conveyor derive + proxy
ctx + ring buffer inline; OQ-293 beltBlocked đóng băng delay line;
OQ-294 loadTph vs loadSource; OQ-295 harness tổng quát; OQ-296 bench
plant; OQ-297 OQ-267 fix; OQ-298 damper 3 golden; OQ-299 AO scaling
harness; OQ-300 ngưỡng/diagnostics không đổi.
**Tier C (chặn — KHÔNG CÓ):** không mục nào chặn P2.3. X-003 chỉ chặn
P2.7; OQ-161 không chạm (không FB lồng); D-006/D-007 không liên quan;
không đổi spec M1 → không SCR; không dep mới (yaml đã có, không thêm
dep); không hạ ngưỡng. Plan → triển khai liên tục theo quyết định
2026-11-25.

### Test target + gate
- **Golden:** 59 case tối thiểu (§11.1 + OQ-298): motor_vfd 10,
  valve_onoff 10, valve_ctrl 6, damper 3, analog_sensor 8, switch_di 8,
  silo_bin 6, conveyor_simple 8. Mỗi fault của model ≥ 1 test
  (vfd 6, valve_onoff 7, valve_ctrl 4, switch_di 3, conveyor 3 mới +
  5 motor_dol kế thừa, silo 0, analog_sensor 0 equipment);
  mỗi signal fault dùng bởi analog_sensor ≥ 1 test (8 loại).
- **Unit (ước ~83):** vfd 12, valve_onoff 12, valve_ctrl 10, damper 3,
  analog_sensor 12, switch_di 12, silo_bin 10, conveyor_simple 12
  (params validation, edge ngoài golden, presets, snapshot/restore,
  docs). **Nền/harness (~18):** named sources 6, ring buffer inline 3,
  harness tổng quát 4, registry/deriveModel 2, docgen 2, bench smoke 1
  (bench exit 0 + key plant trong results.json — kiểm bằng test gọi
  script? Không: bench chạy trong gate, không phải vitest — ghi 0 test
  vitest cho bench, thay bằng gate `pnpm bench`).
- **Tổng mới ≥ 150, tổng ≥ 2321** (2171 + 150). Coverage plant giữ 85
  lines (OQ-300); diagnostics giữ 58 mã (OQ-300).
- **Gate (chạy thật):** `lint && typecheck && depcheck && test &&
  docs:diagnostics --check && docs:equipment --check && review:cheats &&
  build && test:e2e && bench` (bench: TagDB + orchestrator + softplc
  cũ vẫn PASS + plant mới PASS). e2e không chạm web nhưng chạy lại
  theo chuẩn parent re-verify (11/11 + 1 skipped). Gate đỏ 3 lần cùng
  lỗi → dừng, báo nguyên nhân gốc + đề xuất thu hẹp.

### Rủi ro top-3
1. **Sai ngữ nghĩa timing 1 bước / float** (OQ-254/273, bẫy bảng A/C) —
   sai cả 59 golden. Giảm: bảng A–K từ script tham chiếu độc lập +
   ghi rõ 2 bẫy float/deadband, test ghim.
2. **Named sources chạm nền engine** (OQ-290) — sai validate/topo/
   snapshot sẽ vỡ test P2.1/P2.2. Giảm: thay đổi additive, test riêng
   6 mục, gate đủ chạy lại toàn bộ 2171 test cũ.
3. **Bench plant không đạt §12** (500 thiết bị, ≥ 5000 bước/s) do
   OQ-267 chưa sửa hoặc proxy ctx conveyor — giảm: bench đo trước
   (commit 9), sửa OQ-267 sau (commit 10), ghi số trước/sau; không hạ
   ngưỡng.

### Kết quả triển khai
*(Implementer điền: commit SHA, số test mới/tổng, kết quả từng bước gate,
bằng chứng bench trước/sau OQ-267 fix.)*

**Commit 1 — motor_vfd + harness golden tổng quát (2026-11-26, xong local — CHƯA mở PR):**
- Model `motor_vfd` (10 params incl. `faultNC` default true, 8 roles, 5 states, 6 faults) + 10 golden case (§11.1 đủ tối thiểu) + 15 unit test; harness tổng quát `golden.test.ts` (readdirSync + describe.each + inventory theo model, id duy nhất toàn cục) thay `motor-dol.test.ts`; runner đổi cmd AO eng→raw theo scaling tag (OQ-299) + fault equipment truyền `params` (OQ-270/…); test-helpers `makeMotorVfdSetup` + `makeModelSetup` dispatcher; `docs/equipment/motor_vfd.md` sinh bằng docgen.
- **Test mới viết 42, net +27 (trừ 15 của harness cũ), tổng 2198/2198 (92 file)** — plant 224 test, coverage plant 95,6% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations" (146 modules, 305 deps), test 2198/2198, diagnostics --check khớp, equipment --check khớp, review:cheats SẠCH (228 file), build 3/3, e2e 11/11 + 1 skipped (E7.6), bench TagDB 36,9M ops/s + orchestrator 368.584 bước/s + softplc 1.231 scan/s — đều PASS (số tuyệt đối thấp hơn P2.2 do VM chia sẻ tải cao, vẫn trên ngưỡng).
- OQ-268…274, OQ-295, OQ-299 đóng (đã áp dụng ở commit 1); OQ-301 mới (tier B, mở): spec §7.2–§7.8 không có bảng synonym — dùng quy ước hậu tố mirror §7.1.

**Commit 2 — valve_onoff (2026-11-26, xong local — CHƯA mở PR):**
- Model `valve_onoff` (6 params incl. `faultNC` default false thêm theo OQ-275, 5 roles, 5 states, 7 faults) + 10 golden case (§11.1 đủ tối thiểu) + 13 unit test; `docs/equipment/valve_onoff.md` sinh bằng docgen.
- **Test mới 23, tổng 2221/2221 (92 file)** — plant 247 test. Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations", test 2221/2221, diagnostics --check khớp, equipment --check khớp, review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB + orchestrator + softplc PASS.
- OQ-275…279 đóng (đã áp dụng ở commit 2); OQ-302 mới (tier B, mở): state van suy bằng eps 1e-9 (xem "Lệch so với plan").

**Commit 3 — valve_ctrl (2026-11-26, xong local — CHƯA mở PR):**
- Model `valve_ctrl` (7 params incl. `faultNC` default false theo OQ-275, 5 roles, 4 faults) + 6 golden case (§11.1 đủ tối thiểu) + 11 unit test; `docs/equipment/valve_ctrl.md` sinh bằng docgen.
- **Test mới 17, tổng 2238/2238 (93 file)** — plant 264 test. Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations", test 2238/2238, diagnostics --check khớp, equipment --check khớp, review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB + orchestrator + softplc PASS.
- OQ-280…283 đóng (đã áp dụng ở commit 3); OQ-303 mới (tier B, mở): bảng C 79.55 → 79.5 do lượng tử hóa AO (xem "Lệch so với plan").

**Commit 4 — damper (2026-11-26, xong local — CHƯA mở PR):**
- Model `damper = deriveModel(valve_ctrl, {type:'damper', defaultParams:{strokeTimeS:30}})` (cùng paramsSchema/roles/faults/step với valve_ctrl) + 3 golden case (OQ-298) + 6 unit test; `docs/equipment/damper.md` sinh bằng docgen.
- **Test mới 9, tổng 2247/2247 (94 file)** — plant 273 test. Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations", test 2247/2247, diagnostics --check khớp, equipment --check khớp, review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB + orchestrator + softplc PASS.
- OQ-298 đóng (đã áp dụng ở commit 4).

**Commit 5 — analog_sensor (2026-11-26, xong local — CHƯA mở PR):**
- Model `analog_sensor` (1 role `raw` AI Int, 6 params, 0 equipment fault, 4 preset signal; `hasSource: true`) + 10 golden case (tối thiểu §11.1 là 8: base bảng D + noisy + 8 signal fault drift/stuck/freeze/noise/spike/wireBreak/offset/gain) + 10 unit test; `docs/equipment/analog_sensor.md` sinh bằng docgen; harness golden thêm `source` theo case (schema + test-helpers passthrough).
- **Test mới 20, tổng 2267/2267 (96 file)** — plant 293 test, coverage plant 96,57% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations" (150 modules, 322 deps), test 2267/2267, diagnostics --check khớp, equipment --check khớp (6 model), review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB 35,8M ops/s + orchestrator 320.772 bước/s + softplc 1.244 scan/s — đều PASS (số tuyệt đối thấp hơn P2.2 do VM chia sẻ tải cao, vẫn trên ngưỡng).
- OQ-284…286 đóng (đã áp dụng ở commit 5; OQ-285 vẫn UNVERIFIED chờ S1). Giá trị noisy/signal-noise tính bằng script tham chiếu độc lập `/tmp/p25-ref.mjs` (FNV-1a + mulberry32 seed 42 + Box-Muller; bảng D khớp plan: pv 9.0635/33.3564/43.8772/49.6952, raw 2506/9222/12131/13740).

**Commit 6 — switch_di (2026-11-26, xong local — CHƯA mở PR):**
- Model `switch_di` (1 role `di` DI Bool, 8 params, 3 faults stuckActive/stuckInactive/chatter, `hasSource: true`) + 8 golden case (§11.1 đủ tối thiểu: bảng E + K(1)(2) + zero-speed + stuck×2 + hysteresis-lt + invert) + 12 unit test; harness golden thêm `source` theo step (schema + runner: manual → setManual, còn lại → setSource); `docs/equipment/switch_di.md` sinh bằng docgen.
- **Test mới 20, tổng 2287 (2286/2287 full run — 1 lỗi là flaky đã biết sim-service 8ms, 83 bước, họ OQ-055; chạy riêng 12/12 xanh; 97 file)** — plant 313 test, coverage plant 96,66% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations" (151 modules, 326 deps), test 2286/2287 (flaky trên), diagnostics --check khớp, equipment --check khớp (7 model), review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB + orchestrator 383.830 bước/s + softplc 1.185 scan/s PASS.
- OQ-287…289 đóng (đã áp dụng ở commit 6).

**Commit 7 — silo_bin + named sources (2026-11-26, xong local — CHƯA mở PR):**
- Model `silo_bin` (4 role đều tùy chọn, 9 params, 0 equipment fault, `hasSource: true` — source chính không dùng) + 8 golden case (§11.1 đủ tối thiểu: bảng F inflow/outflow + highhigh + clamp×2 + lag + hysteresis-high-off + signal-wirebreak) + 12 unit test; named sources OQ-290 (engine-native: `sources?` trong `equipmentInstanceSchema`, `StepCtx.source(name?)`, resolve mỗi bước, validate link + topo chu trình PL-E020, snapshot/restore mở rộng, `setSource`/`setManual` thêm `name?`); harness golden thêm `sources` theo case.
- **Test mới 20, tổng 2307/2307 (98 file)** — plant 333 test, coverage plant 96,83% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations", test 2307/2307, diagnostics --check khớp, equipment --check khớp (8 model), review:cheats SẠCH, build 3/3, e2e 11/11 + 1 skipped, bench TagDB 32,6M ops/s + orchestrator 367.133 bước/s + softplc 1.262 scan/s PASS.
- OQ-290…291 đóng (đã áp dụng ở commit 7).

**Commit 8 — conveyor_simple (2026-11-26, xong local — CHƯA mở PR):**
- Model `conveyor_simple = deriveModel(motor_dol, …)` (8 role, 19 param, 5 state kế thừa, 8 fault, 7 observable, `hasSource: true`) + 8 golden case (§11.1 đủ tối thiểu: bảng G start-delay + pullcord-hardwired/not-hardwired + beltslip + beltblocked + loadsource + overload-trip + stop-zerospeed) + 13 unit test + 1 test deriveModel paramsSchema; `docs/equipment/conveyor_simple.md` sinh bằng docgen; harness golden thêm 'conveyor_simple' vào EXPECTED_MODELS.
- **Test mới 22, tổng 2329/2329 (99 file)** — plant 355 test, coverage plant 96,91% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23b` (install `--frozen-lockfile` thật): lint 0, typecheck 0, depcheck "no violations" (153 modules, 334 deps), test 2329/2329, diagnostics --check khớp, equipment --check khớp (9 model), review:cheats SẠCH (242 file), build 3/3, e2e 11/11 + 1 skipped, bench TagDB 35,6M ops/s + orchestrator 372.256 bước/s + softplc 1.200 scan/s PASS (lần chạy bench đầu softplc 663 FAIL do VM tải cao — load 5,48, chạy lại 1.200 PASS; commit 8 không chạm đường softplc).
- OQ-292…294 đóng (đã áp dụng ở commit 8); OQ-301…303 vẫn mở.

**Commit 9 — bench plant (2026-11-26, xong local — CHƯA mở PR):**
- Bench `bench/plant.bench.ts` (mẫu softplc: warm-up 200 + trung vị 5 mẫu × 2000 bước + heap 100 000 bước, `--expose-gc`): 500 thiết bị mix ×10 fixture §11.3 (80 motor_dol, 40 motor_vfd, 60 valve_onoff, 30 valve_ctrl, 140 analog_sensor, 100 switch_di, 30 silo_bin, 20 conveyor_simple), stepMs 10, engine-alone (không `tags.flush()` — flush là việc của TagDB, đo riêng bằng bench tagdb; `TagDB.#applyWrite` chỉ đưa mỗi handle vào dirty list tối đa 1 lần nên không flush vẫn bị chặn bộ nhớ theo số tag ~1770); nối vào `pnpm bench` (bước thứ 4); key `plantStepsPerSec` + `plantHeapIncreaseMB` merge vào `bench/results.json`; `check-bench-regression.mjs` thêm `plantStepsPerSec` (higherIsBetter) + kiểm heap plant tuyệt đối (< 1 MB); `bench/baseline.json` thêm key plant (trung vị 5 runs).
- **Baseline trước fix (trung vị 5 lần chạy trên VM, 2026-11-26 00:32–01:03 +07): 128 bước/s (phạm vi 120–131; ngưỡng M2 §12 ≥ 5.000) — FAIL, thiếu ~39×; heap −16,18 MB / 100.000 bước (ngưỡng < 1 MB) — PASS.** Heap âm ổn định (−16,176 ở cả 5 lần): GC thu hồi ~16 MB giữ từ pha xây dựng/mẫu trước khi đo heap.
- cpu-prof (bản rút gọn 3.800 bước, 90 bước/s): **EventLog.push 74,7% CPU** — `shift()` O(n) trên mảng 100k khi log đầy (log đầy sau ~400 bước, ~250 push/bước); `#emit` 4,7%, `applyEmit` 0,6%, `step` 2,0%. Đây là nguyên nhân chính của FAIL — sửa ở commit 10 (OQ-304) cùng 2 điểm nóng OQ-267.
- **Test mới 0, tổng 2329/2329 (99 file)** — bench không thêm test (số đo là bằng chứng). Diagnostics khớp 58 mã, không mã mới.
- Gate xanh ở bản sao sạch `~/.cache/vcs-p23b` (install `--frozen-lockfile` thật): lint 0 (sau 1 fix: bỏ `as string` thừa ở `bench/plant.bench.ts:88` theo `@typescript-eslint/no-unnecessary-type-assertion`), typecheck 0, depcheck "no violations" (153 modules, 335 deps), test 2329/2329, diagnostics --check khớp, equipment --check khớp (9 model), review:cheats SẠCH (242 file), build 3/3, e2e 11/11 + 1 skipped, bench TagDB 50.243.252 ops/s + orchestrator 518.428 bước/s + softplc 1.746 scan/s PASS, **bench plant 129 bước/s FAIL (kỳ vọng — baseline trước fix, trong phạm vi 120–131; heap −16,18 MB PASS)**.
- OQ-296 đóng (đã áp dụng ở commit 9); OQ-301…303 vẫn mở; OQ-304 mới (tier B, mở → commit 10): EventLog `shift()` O(n) mỗi push khi log đầy.

**Commit 10 — OQ-267 fix, đo-trước-sửa-sau (2026-11-26, xong local — CHƯA mở PR):**
- Sửa 4 điểm (đo bằng cpu-prof trước fix): (1) EventLog ring buffer `#buf`/`#head`/`#count`, push O(1), không cấp phát sau khi đầy (OQ-304 — ngoài 2 điểm nóng của plan; cpu-prof: `shift()` O(n) chiếm 74,7% CPU); (2) `FaultManager.equipmentFault()` trả cùng object theo `(equipment, fault)` — cập nhật tại chỗ khi advance/inject/clear, `params` by-reference (hợp đồng chỉ-đọc, model chỉ đọc), chưa có record → hằng số chia sẻ; (3) `applyEmit` ghi vào slot tái dùng (`#emitValueSlot`/`#emitRawSlot`) + `#activeSignalFaults` trả mảng chia sẻ khi 0 record; (4) `PlantEngine.#emit` precompute key `${id}:${role}` lúc init (`emitKeys`) + hoist `getObs` closure (`#getObsBound`, khỏi ~350 closure/bước). `restore()` thay `#records` mới → cache miss, tạo result mới (đúng).
- **Bench plant trước/sau (trung vị 5 runs trên VM): 128 → 1300 bước/s (phạm vi trước 120–131, sau 1207–1394) — ×10,2; heap −16,18 MB cả trước/sau — PASS.** Ngưỡng M2 §12 ≥ 5.000 vẫn FAIL (thiếu ×3,85) — KHÔNG hạ ngưỡng; profile sau fix phẳng (`step` 19,8%, `#emit` 19,7%, tsx `runCallSync` 7,4%, closure engine 6,1%, GC 4,5%) — không còn điểm nóng đơn lẻ; nguyên nhân gốc + đề xuất thu hẹp xem "Lệch so với plan" + semantics §22 (tier C — owner chọn A 2026-11-26 09:34 +07: chấp nhận 1300 ở P2.3, làm lại vòng nóng ở P2.4; ngưỡng §12 giữ nguyên).
- **Test mới 4, tổng 2333/2333 (99 file)** — plant 359 test, coverage plant 97,13% lines (ngưỡng 85). Diagnostics khớp 58 mã, không mã mới. Toàn bộ golden xanh (hành vi giống hệt trước fix).
- Gate ở bản sao sạch `~/.cache/vcs-p23b` (install `--frozen-lockfile` thật): lint 0 (sau 1 fix: bỏ `as PlantEvent` thừa ở `events.ts:42`), typecheck 0, depcheck "no violations" (153 modules, 335 deps), test 2333/2333, diagnostics --check khớp, equipment --check khớp (9 model), review:cheats SẠCH (242 file), build 3/3, e2e 11/11 + 1 skipped, bench TagDB 30.570.640 ops/s + orchestrator 300.731 bước/s + softplc 1.110 scan/s PASS, **bench plant 1.367 bước/s FAIL (ngưỡng ≥ 5000; heap −16,18 MB PASS)** — số gate trùng run sau-fix thứ 2 (trung vị 5 runs sau fix: 1300).
- OQ-297 + OQ-304 đóng (đã áp dụng ở commit 10); OQ-300 đóng (ngưỡng giữ nguyên); OQ-301…303 vẫn mở (tier B).

**Tổng phase P2.3 (10 commit):**
- Test: 2171 → 2333 (**+162 mới**, vượt mục tiêu ≥150; tổng ≥2321 ✓); 99 file (91 → 99); plant 359 test, coverage plant 97,13% lines (P2.2: 94,06%).
- Golden: 14 → 77 case (63 mới: vfd 10, valve_onoff 10, valve_ctrl 6, damper 3, analog 10, switch 8, silo 8, conveyor 8); §11.1 tối thiểu đủ cho cả 8 model.
- Model: 1 → 9 (motor_dol + 8 mới); docs/equipment 9 model, --check khớp; semantics thêm §22.
- Diagnostics: 58 mã, không mã mới. OQ: plan 268…300 (33) + mới 301…304; đóng hết trừ 301/302/303 còn mở (tier B).
- Bench plant: 128 → 1300 bước/s (×10,2), heap −16,18 MB PASS; ngưỡng §12 ≥ 5000 **CHƯA ĐẠT** (tier C — owner chọn A 2026-11-26 09:34 +07: chấp nhận 1300 ở P2.3, làm lại vòng nóng ở P2.4, xem "Lệch so với plan" + semantics §22).

### Lệch so với plan
*(Implementer điền tier B — test/bảng tính tay chứng minh, không đổi spec.)*
- **Commit 2 (OQ-302, tier B):** state van suy bằng eps 1e-9 thay vì `pos==0/100` exact — 0.1 cộng 1000 lần = 99.9999999999986, van không đạt đúng 100 với slowTravel factor 2, state kẹt OPENING dù bảng I.2 ghim OPEN tại T=10100 (mirror OQ-273 vfd; posPct giữ nguyên giá trị tích lũy). Bằng chứng: `node -e` tính tay + golden slow-travel xanh sau sửa.
- **Commit 2 (tier B):** `faultNC` là param thứ 6 của valve_onoff (default false) — plan §26 mục Thiết kế.2 chỉ liệt kê 5 param của spec §7.3, nhưng OQ-275 yêu cầu polarity `faultNC` và plan phần tóm tắt đã nói "plan adds faultNC param (vfd default true, valve default false)".
- **Commit 2 (tier B):** golden base-travel nhả `openCmd=false` cùng lúc đặt `closeCmd=true` tại t=6000 — bảng B chỉ ghi "closeCmd=1 sau step(6000)" nhưng số liệu đóng (pos 1 tại 10950, 0 tại 11000) yêu cầu dir −1, tức openCmd phải nhả (nếu không cả hai lệnh true → hold).
- **Commit 3 (OQ-303, tier B):** bảng C ghim pos dừng 79.55 với posRef=80 exact; thực tế posRef qua AO lượng tử hóa (raw 22118 → eng 79.9986) nên deadband dừng sớm hơn một bước ở 79.5. Golden ghim hành vi thật (79.5); tương tự signalLoss failPosition=close dừng ở 0.5 (deadband giữ), không về 0. Không đổi model — deadband áp dụng đúng như spec §7.4; script tham chiếu của plan không mô hình hóa lượng tử hóa AO.
- **Commit 5 (tier B):** golden schema + harness thêm `source` theo case (`sourceSpecSchema`, passthrough qua `makeModelSetup`) — plan không nêu nhưng analog_sensor bắt buộc có source (bảng D cần const 50, case freeze cần ramp); `ModelSetupOverrides.source` đã có sẵn từ P2.1, chỉ thiếu passthrough ở harness.
- **Commit 5 (OQ-284, tier B):** `engMin`/`engMax`/`unit` bắt buộc bằng zod `.optional()` + `.refine` (bắt buộc có mặt, engMin<engMax) vì `defaultParams` không thể chứa giá trị mặc định cho trường "không default"; thiếu → validatePlantConfig báo PL-E001; `init` throw phòng vệ nếu tới được đây.
- **Commit 5 (tier B):** signal `spike` lấy `durationMs` từ params của fault (mặc định = dtMs), không phải duration của record — golden spike phải truyền cả hai (`params.durationMs=100` + `durationMs=100` ở step); nếu chỉ truyền record duration thì cửa sổ spike chỉ 10 ms, tag không lên 60.
- **Commit 5 (tier B):** `clear` trong runner golden không tra được signal fault (chỉ tra `eq:`/`preset:`) — golden freeze dùng `durationMs=5000` thay clear (hết hạn tại T=6000, emit tại T=6000 đã sạch). Sửa runner để clear được signal fault là việc ngoài phạm vi commit 5, ghi lại làm đề xuất.
- **Commit 5 (ghi chú — sửa hiểu lầm):** `rngGaussian` của FaultManager dùng `u = rngNext` trực tiếp + vòng do-while tránh 0 (không phải `1−u`); chỉ model noise của analog_sensor dùng `u1' = 1−u1` theo OQ-285. Script tham chiếu ban đầu dùng nhầm biến thể 1−u cho signal-noise nên golden lệch (51.7361 thực tế vs 50.2966 dự đoán); đã sửa script theo code thật của `rng.ts` và ghim lại 4 giá trị (51.7361/48.5135/50.4702/51.7542).
- **Commit 6 (tier B):** harness golden thêm `source` theo step (schema + runner) — bảng E đổi source giữa case (0 → 60 sau step(100) → 40 sau step(1000)); golden bảng E dùng const thay cho "link số" của plan (harness 1 thiết bị không có đích link để đổi giữa case; link được kiểm bằng unit test 2 thiết bị analog_sensor → switch_di).
- **Commit 6 (tier B):** off-delay chỉ giữ khi active trước đó đã true (guard trong model) — `offDelayStep` giữ true trong `delayMs` đầu dù output chưa từng true, trái bảng E (T=0..110 active=false); bảng E bắt buộc guard này.
- **Commit 6 (tier B):** `manualValue` mặc định của engine là số 0, không phải `false` — case pull-cord dùng source const `false` cho giá trị ban đầu (đường bool), rồi đổi sang manual `true` giữa case qua step-`source` (runner gọi setManual); unit test đặt `setManual(false)` tường minh trước bước 0.
- **Commit 6 (tier B):** `initialActive=true` + offDelay 200 hết hạn tại T=190, không phải T=200 — bước false đầu tiên (T=0) đã tính 10 ms theo quy ước `offDelayStep` (cùng quy ước bảng E: cond tắt tại step T=1010, hết hạn T=1200).
- **Commit 7 (tier B):** ngưỡng tắt hysteresis của silo nghiêm ngặt (`<` / `>`) theo đúng §7.7 — khác `hysteresisStep` (tắt tại `≤`); model dùng helper riêng `highHysteresis` (bật ≥, tắt <). Unit test ghim đúng biên 12.00 (low giữ true) / 12.01 (tắt).
- **Commit 7 (tier B):** golden bảng F dùng named sources const qua field `sources` của case (thay "link số" — harness 1 thiết bị); link qua named source được kiểm bằng unit test (analog_sensor pv × 72 → inflow 3600).
- **Commit 8 (OQ-292, tier B):** `deriveModel` ở P2.1/P2.2 không hỗ trợ patch `paramsSchema` — zod strip unknown key nên 4 param thêm của conveyor sẽ mất. Mở rộng `deriveModel` thêm field `paramsSchema?` (additive) + cast base `as unknown as EquipmentModel<ConveyorSimpleParams, ConveyorSimpleState>` (patch thay cả init lẫn step nên init/step của base không chạy trên model dẫn xuất). Bằng chứng: unit test paramsSchema (motor schema strip 4 param; conveyor schema validate đủ 19).
- **Commit 8 (OQ-294, tier B):** `ctx.source('load')` trả 0 cả khi chưa cấu hình lẫn khi cấu hình const 0 — model không phân biệt được "source thắng" với "dùng param". Thêm `StepCtx.hasSource?(name?: string)` (optional, additive — ctx dựng tay trong test không có vẫn compile) + engine implement (`rt.namedSources.has(name)`); conveyor: `hasSource('load') ? source('load') : loadTph`.
- **Commit 8 (tier B):** case golden `base` đổi tên thành `start-delay` — id `base` đã có ở analog_sensor, inventory yêu cầu id duy nhất toàn cục.
- **Commit 8 (tier B):** golden case phải khai `params: { loadTph: 100 }` tường minh — loadTph mặc định 0 nên bảng G (tính với loadTph 100) cho deliveredTph=0 nếu không khai; case loadsource khai cả loadTph 100 + sources load 50 để ghim "source thắng param khác 0".
- **Commit 8 (tier B):** `beltBlocked` resume — idx đóng băng cùng buf nên vật liệu "trong ống" chỉ replay khi idx quay lại 0..600 (T≈35000), không phải ngay sau clear; golden ghim T=36000 → 60 (= in T=1000), T=36110 → 67.3333 (= in T=1110), T=41010 → 100 (= in T=21010). Script tham chiếu `/tmp/p23b-ref.mjs` tính độc lập.
- **Commit 8 (tier B):** zeroSpeed so sánh nghiêm ngặt `<` — T=8850 speed 5.0 → false, T=8860 4.6667 → true (286 bước coast).
- **Commit 8 (ghi chú):** bench lần 1 softplc 663 scan/s FAIL do VM tải cao (load 5,48 — tiến trình Chromium/dashboard khác chạy cùng lúc); chạy lại 1.200 PASS. Commit 8 không chạm runtime-iec/vendor-siemens nên không phải hồi quy code.
- **Commit 9 (tier B):** `packages/plant/src/index.ts` (follow-up commit 8) — `models/index.ts` đã export `conveyorSimpleModel` nhưng index gốc của package chưa export; bench plant import từ `@vcs/plant` nên cần thêm export này. Không đổi hành vi, chỉ thiếu export.
- **Commit 9 (tier B):** bench đo engine-alone (không `tags.flush()` mỗi bước) — flush là việc của TagDB, đã đo riêng bằng bench tagdb (`flushChangesMs`); `TagDB.#applyWrite` chỉ đưa mỗi handle vào dirty list tối đa 1 lần nên không flush vẫn bị chặn bộ nhớ theo số tag (~1770).
- **Commit 10 (OQ-304, tier B):** EventLog ring buffer — ngoài phạm vi 2 điểm nóng của plan; cpu-prof chứng minh `shift()` chiếm 74,7% CPU, là nguyên nhân chính của FAIL (128 bước/s). Ring buffer giữ nguyên API (push/length/entries/toJSON/clear) + thứ tự chèn; 2 test vòng tròn mới (2×MAX, clear-sau-khi-đầy).
- **Commit 10 (tier B):** hoist `getObs` closure (`#getObsBound`) — ngoài 2 điểm nóng của plan; mỗi `evalSource` trước đây cấp phát 1 closure (~350/bước). Không đổi hành vi.
- **Commit 10 (tier B — kết quả đo, không phải lệch thiết kế):** sau fix 1300 bước/s, vẫn thiếu ×3,85 so với ngưỡng §12. Profile sau fix phẳng, không còn điểm nóng đơn lẻ. Nguyên nhân gốc: chi phí rải theo kiến trúc vòng nóng (closure dispatch qua StepCtx, Map lookup mỗi emit/cmd, gọi đa hình 8 model step, tsx loader ~7%). Đề xuất thu hẹp (tier C — owner chọn A 2026-11-26 09:34 +07: chấp nhận 1300 ở P2.3, làm lại vòng nóng ở P2.4 — cần plan riêng; ngưỡng §12 giữ nguyên, KHÔNG hạ): (A) chấp nhận 1300 ở P2.3, làm lại vòng nóng ở P2.4 (kênh emit/cmd tính trước, dispatch đơn hình theo model, pool event object) — cần plan riêng; (B) đo lại trên máy chuyên dụng / biên dịch JS trước thay vì tsx (tsx `runCallSync` ~7%); (C) owner hạ ngưỡng §12 với lý do ghi lại. Ghi ở semantics §22.

### File (mới/sửa)
| File | Nội dung |
|---|---|
| `packages/plant/src/models/motor_vfd.ts` + `.test.ts` | Model vfd + unit test |
| `packages/plant/src/models/valve_onoff.ts` + `.test.ts` | Model valve_onoff + unit test |
| `packages/plant/src/models/valve_ctrl.ts` + `.test.ts` | Model valve_ctrl + unit test |
| `packages/plant/src/models/damper.ts` + `.test.ts` | deriveModel từ valve_ctrl + unit test |
| `packages/plant/src/models/analog_sensor.ts` + `.test.ts` | Model analog_sensor + unit test |
| `packages/plant/src/models/switch_di.ts` + `.test.ts` | Model switch_di + unit test |
| `packages/plant/src/models/silo_bin.ts` + `.test.ts` | Model silo_bin + unit test |
| `packages/plant/src/models/conveyor_simple.ts` + `.test.ts` | Model conveyor_simple + unit test |
| `packages/plant/src/models/index.ts` | Đăng ký 8 model vào defaultRegistry + export |
| `packages/plant/golden/<model>.golden.yaml` × 8 | 59 golden case |
| `packages/plant/src/golden/golden.test.ts` | Harness tổng quát (thay motor-dol.test.ts) |
| `packages/plant/src/test-helpers.ts` | `make<Model>Setup` × 8 + dispatcher |
| `packages/plant/src/engine.ts` + `packages/schemas/src/equipment.ts` | Named sources (OQ-290) + OQ-267 fix (OQ-297) |
| `packages/plant/src/faults.ts` | OQ-267 fix (cached fault result, applyEmit slot) |
| `packages/plant/src/events.ts` + `.test.ts` | Ring buffer O(1) (OQ-304) + 2 test vòng tròn |
| `bench/plant.bench.ts` + `package.json` + `bench/baseline.json` + `scripts/check-bench-regression.mjs` | Bench plant (OQ-296) |
| `docs/equipment/<model>.md` × 8 | Sinh bằng `pnpm docs:equipment` (commit) |
| `docs/semantics.md` | §22 mới (P2.3) |
| `docs/STATE.md` (§26), `docs/open-questions.md` (OQ-268…300), `docs/OWNER-INBOX.md` (R-008) | Plan này |

## 27. P2.4 — vòng kín + CLI `plant run` + làm lại vòng nóng (plan)

**Prompt (PROMPTS M2, phase P2.4 — nguyên văn):**
```
Làm P2.4 theo AGENTS.md §9 (plan-first). Đọc: … → AMENDMENTS (A6, A7, D1) → M2 §5.1, 11.4.
Nhiệm vụ: plantExtension (đăng ký PlantEngine pha 'plant', setOwner), vòng kín với SoftPlc: demo A–D (M2 §11.4) + CLI vcs plant run.
Gate: 4 kịch bản qua CLI và UI cho cùng kết quả; hash tất định; bench vòng kín ≥ 1000 bước/giây.
```
**Nhánh:** `m2/p2.4-closed-loop` (từ `ed3cae2`, nội dung = develop sau PR #34).
**Trạng thái:** ☑ plan → ☑ implement (commit 1–5) → ☐ gate → ☐ PR → ☐ merge — **DỪNG ở điểm tier C sau commit 6 (D-008)**, chờ owner quyết hướng hot-loop; commit 7–8 chưa làm.

### Đọc
- AGENTS.md (luật, gate, tier A/B/C); docs/agent/SOUL.md; docs/AUTONOMY.md;
  PROMPTS M2 phase P2.4; M2 spec §5.1 (vòng lặp), §5.6 (hiệu năng), §11.4
  (demo vòng kín A–D), §12 (bench), §14 (nghiệm thu M2), §15 (mặc định),
  §4.2 (equipment.yaml); STATE §26 (P2.3 — điểm xuất phát + bench 1300);
  docs/semantics.md §22 (bench plant + quyết định A); AMENDMENTS (A6, A7,
  D1, A20); OWNER-INBOX (§6 R-008); PACKAGE-RULES.md §`@vcs/plant`;
  docs/skills/SKILL-plc-simulation.md (§2, §8, §12),
  SKILL-testing-and-verification.md (§2, §5, §9, §13),
  SKILL-tools-and-protocols.md (§2, §12).
- Đã kiểm code thật (không suy đoán): `packages/kernel/src/orchestrator.ts`
  (pha plant/controllers/gateways, `register`, `post`/`applyInbox`,
  `snapshotAll`/`restoreAll`, `stepOnce`); `packages/kernel/src/builder.ts`
  (`createSimulation` 5 bước, `SimulationProject`, `BuildCtx`,
  `CLI/SERVER_EXTENSIONS` một chỗ); `packages/plant/src/engine.ts`
  (737 dòng: `validatePlantConfig`, `#initializeEquipment`,
  `step`/`#cmd`/`#emit`, snapshot/restore, `setSource`/`setManual`,
  `injectFault`/`applyPreset`); `packages/plant/src/faults.ts`
  (`advance`, `equipmentFault` cache OQ-267, `applyEmit`/`applyCmd`,
  `#activeSignalFaults` filter+sort); `packages/plant/src/registry.ts`
  (`StepCtx`, `EquipmentModel`); `packages/runtime-iec/src/std/handlers.ts`
  (`makeTon`: `elapsed = nowMs − _start`, `_start` đặt ở scan đầu IN=true,
  `Q = elapsed ≥ PT`); `packages/plant/src/models/motor_dol.ts` (6 luật,
  `startDelayMs 500`, `stopDelayMs 800`, `overloadResetMs 1000`,
  `tripDelayMs 0`, `resetRequiresCmdOff true`, `overloadNC true`);
  `examples/motor-interlock/plc/FB_Motor.scl` (seal + TON PT=3000ms +
  reset); `apps/cli/src/commands/run.ts` + `index.ts` (commander, exit
  0/2/3, `--steps/--until/--scans/--hash/--csv`); `apps/cli/src/extensions.ts`
  + `apps/server/src/extensions.ts` (chỉ `[demoExtension]`);
  `packages/project/src/load.ts` (chỉ nạp `vcs.project.yaml` + tags);
  `packages/schemas/src/project.ts` (`files: {tags, comms, hmi}`, chưa có
  `plant`); `bench/plant.bench.ts` (500 thiết bị, trung vị 5 runs),
  `bench/softplc.bench.ts` (1 SoftPlc, OB1 gọi FB_Motor 200×, 1110–1746
  scan/s), `bench/orchestrator.bench.ts` (mẫu project bench);
  `scripts/check-bench-regression.mjs` (chỉ cảnh báo `::warning::`, không
  fail); `.dependency-cruiser.cjs` (quy tắc `plant-deps`: plant được import
  `{schemas, kernel, plant}` — runner scenario đặt trong `@vcs/plant`
  được phép import runtime `@vcs/kernel`).
- Điểm xuất phát P2.3 (đã merge PR #34 `aec87ef9`, 2026-11-26 10:26 +07):
  9 model plant, test **2333/2333 (99 file)**, plant 359 test, coverage
  plant **97,13%** lines, diagnostics **58 mã**, golden 77 case,
  bench plant **1300 bước/s** (trung vị 5 runs, phạm vi 1207–1394; lần kiểm
  độc lập 1768), heap −16,18 MB PASS; bench TagDB ~30–50M ops/s,
  orchestrator ~300–518k bước/s, softplc 1110–1746 scan/s (dao động theo
  tải VM). Ngưỡng M2 §12: engine-alone ≥ 5000 bước/s (thiếu ×3,85),
  vòng kín ≥ 1000 bước/s (chưa đo). OQ-301/302/303 vẫn mở (tier B);
  OQ-267 vẫn mở (theo dõi tới P2.4).

### Tóm tắt hiểu biết (≤ 8 dòng)
1. P2.4 = 3 việc trong 1 phase: (a) nối plant vào vòng kín (loader
   `plant/equipment.yaml` + `plantExtension` đăng ký PlantEngine pha
   'plant'); (b) demo A–D (§11.4) qua CLI `vcs plant run` mới + qua UI
   (cùng kết quả, cùng hash); (c) làm lại vòng nóng plant (quyết định A
   của owner) để bench engine-alone đạt ≥ 5000 bước/s.
2. Vòng kín đã có sẵn khung: orchestrator có pha plant (trống) +
   `createSimulation` 5 bước + extension một chỗ (CLI/server); chỉ thiếu
   plantExtension + loader; `setOwner` engine đã tự làm trong constructor.
3. Thứ tự bước (§5.1): externalInputs → faults.advance → plant → PLC
   scan → flush → advance; PLC thấy plant cùng bước T, plant thấy output
   PLC từ T+dt (trễ 1 bước) — bảng A–D tính tay theo đúng luật này.
4. Bench vòng kín §12 (200 FB_Motor + 200 motor_dol, ≥ 1000 bước/s) rất
   sát ngưỡng theo cấu tạo: 1 scan SoftPlc 200 FB đã 0,65–0,9 ms trong
   ngân sách 1,0 ms/bước — plant chỉ còn ~0,1–0,3 ms.
5. Vòng nóng hiện tại (1300 bước/s): chi phí rải đều, không còn điểm nóng
   đơn lẻ (profile sau fix: step 19,8%, #emit 19,7%, tsx 7,4%, closure
   6,1%, GC 4,5%) — phải đổi kiến trúc (kênh tính trước, dispatch đơn
   hình), không phải vá 1 hàm.
6. UI chưa có gì cho plant (không inspector, không fault panel, server
   chưa có API plant) — chân UI của gate §11.4 phải làm tối thiểu trong
   P2.4, inspector đầy đủ ở lại P2.8.
7. Không cần I/O list thật (X-003 chỉ chặn P2.7); không chạm OQ-161
   (không FB lồng); không mã diagnostic mới (OQ-319).
8. Test target ~76 mới, tổng ~2409; coverage plant giữ ≥ 85; diagnostics
   giữ 58 mã; bench plant ≥ 5000 + bench vòng kín ≥ 1000 là điều kiện
   nghiệm thu cứng (không hạ ngưỡng, không sửa bench để qua).

### Phạm vi
**Làm:**
- Loader `plant/equipment.yaml` (OQ-252, hoãn từ P2.1): `files.plant`
  trong project schema + `loadProject` nạp + `SimulationProject.plant`.
- `plantExtension` (`@vcs/plant`): dựng PlantEngine từ config project,
  đăng ký pha 'plant'; thêm vào `CLI_EXTENSIONS` + `SERVER_EXTENSIONS`.
- Scenario runner + CLI `vcs plant run` (OQ-305/306/307/315/316/319):
  schema YAML kịch bản, runner lõi trong `@vcs/plant`, lệnh CLI mỏng,
  exit 0/1/2/3.
- Demo A–D (§11.4): `examples/motor-interlock/plant/equipment.yaml` +
  `examples/motor-interlock/scenarios/{a,b,c,d}.yaml` (bảng tính tay A–D
  dưới đây là kỳ vọng; file scenario khai `simulation: {stepMs: 10,
  plcScanMs: 10}`).
- Bench vòng kín `bench/closedloop.bench.ts` (200 FB_Motor + 200
  motor_dol, ≥ 1000 bước/s) + nối vào `pnpm bench` + baseline +
  regression script (OQ-314); đo-trước (commit 3) rồi mới tối ưu.
- Làm lại vòng nóng (quyết định A): kênh emit/cmd tính trước (commit 4),
  dispatch đơn hình theo model (commit 5), fault fast-path (commit 6 —
  chỉ làm phần profile chứng minh cần; xem Thiết kế.7).
- Server tối thiểu + UI parity (OQ-308/318): WS `plant.fault.*`,
  `GET /api/plant`, `GET /api/sim/hash`, panel fault tối thiểu, e2e
  A–D qua UI so hash với CLI.
- `docs/semantics.md` §23 mới; STATE §27 + OQ-305…319 + R-009 (gồm
  OQ-301/302/303 mang sang từ P2.3).
- Thứ tự commit: (1) loader + plantExtension, (2) scenario + CLI
  `plant run`, (3) bench vòng kín (đo-trước), (4) hot-loop 1 kênh tính
  trước, (5) hot-loop 2 dispatch đơn hình, (6) hot-loop 3 fault
  fast-path, (7) server + UI parity, (8) docs (§23 hoàn thiện + kết quả
  + R-009).
**Không làm (out of scope):** import CSV/XLSX (P2.5); address/validate/
  diff (P2.6); auto-suggest (P2.7, X-003); UI plant đầy đủ — designer +
  inspector đầy đủ + fault panel đầy đủ (P2.8); model P1 (crusher, mill…);
  sửa SoftPlc/interpreter (trừ khi bench vòng kín chứng minh lỗi ở đó —
  khi đó dừng, báo tier C, không tự sửa); sửa nền P2.1/P2.2/P2.3 trừ các
  chỗ ghi trên + khi test chỉ ra lỗi — khi đó sửa nền + ghi vào §27
  "Lệch so với plan".

### Thiết kế
**0. Nguyên tắc chung:** đo-trước-sửa-sau cho mọi tối ưu (bench trung vị
5 runs, ghi số trước/sau vào §27); hành vi giống hệt (toàn bộ 2333 test +
77 golden xanh sau mỗi commit hot-loop + determinism hash không đổi);
không đổi interface `StepCtx` (OQ-309 — model không chạm); không
rename/delete file trong các commit implement (bài học PR #34: web upload
không đổi tên/xóa được — nếu bắt buộc thì ghi rõ "bước xóa/đổi tên riêng
trên GitHub UI"); không sửa file ví dụ M1 hiện có (chỉ thêm file mới
dưới `examples/motor-interlock/plant/` + `scenarios/`).
**1. Loader `plant/equipment.yaml` (commit 1, OQ-252/312/313):**
`packages/schemas/src/project.ts`: `files` thêm `plant:
z.string().default('plant/equipment.yaml')` + `PROJECT_SHAPE.files.keys`
thêm `'plant'`; `EMPTY_PROJECT_CONFIG.files` thêm plant default.
`packages/schemas/src/equipment.ts`: thêm `equipmentFileSchema =
z.array(equipmentInstanceSchema)` (file là danh sách thiết bị theo
§4.2). `packages/project/src/load.ts`: sau khi nạp tags, nếu file
`config.files.plant` tồn tại → đọc + `parseYamlWithSchema` với
`equipmentFileSchema` → `model.plant: EquipmentInstance[]`, đưa file vào
`model.files` (tính vào `model.hash`); file sai schema → diagnostics
lỗi (load fail như tags); file không tồn tại → im lặng, `model.plant`
undefined (plant là opt-in theo project; `vcs plant run` không thấy
plant sẽ lỗi rõ ở đó — OQ-312). `ProjectModel` thêm `plant?:
EquipmentInstance[]`. `packages/kernel/src/builder.ts`:
`SimulationProject` thêm `plant?: readonly EquipmentInstance[]`
(additive, optional; kiểu từ `@vcs/schemas`). Test loader: file hợp lệ
→ nạp + hash đổi khi file đổi; YAML sai → diagnostic lỗi; thiếu file →
valid true, plant undefined; `controller` lạ trong equipment (§4.2 có
trường `controller: PLC1`) — schema `equipmentInstanceSchema` hiện
không có trường này: thêm `controller?: string` (optional, additive)
để file §4.2 parse được; không validate chéo controller ở loader
(engine không dùng trường này ở P2.4 — ghi OQ-312).
**2. `plantExtension` (commit 1):** `packages/plant/src/extension.ts`
mới, export `plantExtension(): SimulationExtension` (id `'plant'`):
đọc `ctx.project.plant`; vắng → no-op; có → `new PlantEngine({ stepMs:
project.config.simulation.stepMs, seed: project.config.seed, equipment:
plant, tags: new Map(project.tags.map(t => [t.name, t])),
plcScanMs: project.config.simulation.plcScanMs }, ctx.tags)` →
`ctx.register('plant', engine)`. PlantEngine constructor đã fail-fast
khi config lỗi (PL-E001/E003/…) và đã `setOwner(h, 'plant')` cho role
DI/AI trong `#initializeEquipment` — extension không làm thêm.
Config lỗi → lỗi lan truyền khỏi `createSimulation` (không nuốt, không
chạy sim thiếu plant — OQ-313); CLI map về exit 2 (xem Thiết kế.4).
Export extension từ `packages/plant/src/index.ts`. Thêm 1 dòng vào
`apps/cli/src/extensions.ts` + `apps/server/src/extensions.ts`
(`[... , plantExtension()]` — thứ tự: plant trước plcExtension, vì
extension chạy trước controller ở builder bước 3–4; thứ tự mảng không
ảnh hưởng pha chạy — pha do orchestrator quyết). Test: extension đăng
ký pha plant + setOwner (DI/AI owner 'plant', DO/AO giữ 'controller');
không plant → no-op (0 component plant); equipment lỗi (model lạ,
trùng tag, thiếu role bắt buộc) → throw kèm mã PL; project chỉ plant
không PLC → chạy được (engine-alone, plant.step vẫn chạy).
**3. Scenario runner (commit 2, OQ-305/315/317/319):**
`packages/plant/src/scenario.ts` mới (đặt trong `@vcs/plant` được phép
import runtime `@vcs/kernel` theo quy tắc `plant-deps`): zod
`scenarioSchema` (mẫu plant golden schema ở `golden/schema.ts`):
`{ name?: string, simulation?: { stepMs?: number, plcScanMs?: number },
steps: Array<{ at: number, set?: Record<string, boolean | number>,
fault?: FaultRequest, clear?: string, preset?: { equipment: string,
preset: string } }>, expects: Array<{ at: number, tags?: Record<string,
boolean | number>, observables?: Record<string, Record<string, number |
boolean | string>> }> }`. `FaultRequest` tái dùng `faultRequestSchema`
của schemas; `when` của fault lấy từ `at` (runner truyền
`when: { time: at }` — chính xác tuyệt đối, không dùng 'now' để tránh
lệch 1 bước do `#simTimeMs` còn ở bước trước). Runner
`runScenario(sim, engine, scenario, opts?: { untilMs?: number })`:
vòng lặp bước T = 0, stepMs, …: (1) áp dụng action đúng `at == T`:
tag-set qua `sim.post({ label, run: ctx => ctx.tags.set(handle, v,
'system') })` (drain ở đầu bước, trước pha plant — đúng §11.4 "tác động
đặt ở đầu bước T, trước plant.step"); fault/clear/preset gọi trực tiếp
`engine.injectFault/clearFault/applyPreset` với `when: { time: T }`;
(2) `sim.stepOnce()`; (3) kiểm expects đúng `at == T` **sau bước T
đầy đủ** (sau flush — OQ-315): tag qua `sim.tags.read(name).value`,
observable qua `engine.getObservable(id, key)`; số so
`|a−b| ≤ 0.01` (mirror OQ-257), bool/string so exact; ghi failures
`[{ at, key, expected, actual }]`; (4) `TraceHasher` subscribe từ đầu
(chủ CLI truyền vào hoặc runner tự tạo — runner nhận hasher optional,
CLI tạo như `run.ts` đã làm) → trả `{ passed, failures, hash,
stepCount }`. Determinism (§11.2/§14.3, OQ-317): test chạy scenario A
2 lần + 1 lần restore ở T=1000 rồi chạy tiếp → hash giống hệt (dùng
`snapshotAll`/`restoreAll` của orchestrator; inbox phải rỗng trước
snapshot — runner post hết action của bước trước khi snapshot).
Lỗi scenario (file sai schema, tag/equipment/observable không tồn tại,
`at` không phải bội stepMs) → `ScenarioError` (mirror `GoldenError`
OQ-201), **không mã Diagnostic mới** (OQ-319): CLI in message + exit 2.
**4. CLI `vcs plant run` (commit 2, OQ-306/316):**
`apps/cli/src/commands/plant.ts` mới + đăng ký group `plant` trong
`apps/cli/src/commands/index.ts` (mẫu group `ir`/`golden`):
`vcs plant run [dir] [--scenario <file> ...] [--until <dur> |
--steps <n>] [--step-ms <n>] [--plc-scan-ms <n>] [--watch <tags>]
[--csv <file>] [--hash] [--json]`. Hành vi: `loadProject` →
`loadPlcProgram` (như `run.ts`; lỗi biên dịch → exit 2, OQ-217) →
`createSimulation` với `CLI_EXTENSIONS` + `plcExtension` →
`startPlcControllers` → nếu có `--scenario`: mỗi file chạy 1 lần qua
runner (simulation override: cờ CLI `--step-ms/--plc-scan-ms` thắng
`scenario.simulation`, thắng project config — OQ-307; `stepMs ≤
plcScanMs` và `plcScanMs` là bội của `stepMs`, vi phạm → cảnh báo
PL-W001 theo §5.1, vẫn chạy) → in từng checkpoint PASS/FAIL + hash →
exit **0** tất cả pass, **1** có expect fail, **2** không chạy được
(project/scenario lỗi — gồm lỗi plantExtension OQ-313), **3** sai tham
số (mirror `run`/`golden run`). Không có `--scenario`: smoke mode
(OQ-316): chạy tới `--until/--steps` như `vcs run`, in tags + hash,
exit 0. `--json` in `{ name, simTimeMs, stepCount, hash, scenarios:
[{ file, passed, failures }] }`. `--csv` ghi chuỗi thay đổi như
`run.ts`. Test CLI (mẫu `run.test.ts`): exit codes, `--hash` khớp
`TraceHasher` tính tay, scenario fail → 1 + in đúng checkpoint, file
scenario thiếu → 2, cờ sai → 3, smoke mode không scenario → 0.
**5. Demo A–D (commit 2):** `examples/motor-interlock/plant/
equipment.yaml` (1 thiết bị M01 motor_dol, params mặc định, signals
`runCmd: RUN_CMD, runFb: RUN_FB, overloadOk: OVL_OK`; `ready`/`remote`/
`currentFb` không gán → cảnh báo PL-W001 ở validate, chấp nhận — đúng
§11.4) + `examples/motor-interlock/scenarios/{a-normal-overload,
b-no-feedback, c-local-mode, d-contactor-stuck}.yaml` (mỗi file khai
`simulation: {stepMs: 10, plcScanMs: 10}` + steps/expects theo bảng
A–D dưới đây). KHÔNG sửa file ví dụ M1 hiện có (tags/plc/golden/
vcs.project.yaml giữ nguyên stepMs 100 — demo M1 không hồi quy).
Test tham số hóa: 1 test/1 file scenario qua CLI thật (spawn `vcs
plant run`, assert exit 0 + hash ổn định 2 lần chạy).
**6. Bench vòng kín (commit 3, OQ-314 — đo-trước):**
`bench/closedloop.bench.ts` mới (mẫu `softplc.bench.ts` +
`plant.bench.ts`, dựng in-code, không file YAML): 1 SoftPlc với OB1 gọi
FB_Motor 200× (200 DB, mirror `softplc.bench.ts` nhưng mỗi FB nhận
input riêng: `iRunFb := %I<k>` của motor thứ k, `iStart/iStopOk/
iOverloadOk/iPermissive/iReset` chung từ virtual input) + 200 thiết bị
`motor_dol` (params mặc định) gán `runCmd=RUN_CMD_k` (`%Q`),
`runFb=RUN_FB_k`, `overloadOk=OVL_OK_k`; `stepMs = plcScanMs = 10`;
warm-up 200 bước; trung vị 5 mẫu × 2000 bước qua
`orchestrator.runSteps`; ngưỡng **≥ 1000 bước/s** (M2 §12, không hạ);
heap chỉ in (không ngưỡng — §12 không cho heap vòng kín), tách in 3
phần (plant.step / controllers.step / flush) để biết phần nào chiếm
ngân sách (bằng chứng cho điểm quyết định tier C nếu < 1000).
`package.json` script `bench`: thêm bước thứ 5
(`bench/closedloop.bench.ts`); `bench/baseline.json`: thêm key
`closedloopStepsPerSec` + range (trung vị 5 runs trên VM);
`scripts/check-bench-regression.mjs`: thêm `closedloopStepsPerSec`
(higherIsBetter, chỉ `::warning::` khi hồi quy > 20% — như các key
khác, không fail). 0 test mới (số đo là bằng chứng). Ngân sách ước
tính trước khi đo (KHÔNG phải cam kết — commit 3 đo thật): 1 ms/bước =
plant 200 motor ~0,08 ms (từ 5000 bước/s ÷ 500 thiết bị) + 1 scan
SoftPlc 200 FB 0,65–0,9 ms (đo ở bench softplc 1110–1746 scan/s) +
flush ~0,06–0,10 ms + orchestrator ~0,003 ms → ~0,8–1,1 ms, tức
~900–1250 bước/s — **sát ngưỡng theo cấu tạo** (xem Rủi ro 1).
**7. Làm lại vòng nóng (commit 4–6, quyết định A):** mục tiêu
engine-alone **≥ 5000 bước/s** (từ 1300, ×3,85; 1,54 µs → 0,40 µs
mỗi thiết bị-bước), heap < 1 MB sau 100 000 bước (giữ PASS). Mỗi commit
đo bench plant + bench vòng kín trước/sau (trung vị 5 runs), ghi vào
§27; hành vi giống hệt = toàn bộ gate xanh + determinism hash không
đổi (thêm test hồi quy: chạy config bench plant 500 thiết bị 2 lần +
restore giữa chừng → cùng hash — OQ-317 mở rộng sang engine-alone).
- **Commit 4 — kênh emit/cmd tính trước:** thay 4 Map mỗi thiết bị
  (`handles`, `roles`, `ranges`, `emitKeys`) bằng `channels: Channel[]`
  (1 record/role, theo thứ tự `model.roles`: `{ role, handle, kind,
  dataType, range, emitKey }`) + `roleSlot: Map<string, number>` (1
  lookup/string mỗi lần gọi ctx thay vì 3–4). `#cmd`/`#emit`/
  `#initialValue` đọc `channels[slot]`; interface `StepCtx` KHÔNG đổi
  (OQ-309 — 9 model không chạm); `obs` (object phẳng) + `pendingObs`
  (chỉ chạm khi đổi) giữ nguyên; `#getObsBound` giữ nguyên. Test mới
  ~6 (precompute đúng cho role không gán/kind Real/Int, restore giữ
  channels, 2 thiết bị cùng model không chia sẻ state).
- **Commit 5 — dispatch đơn hình theo model:** ở `#initializeEquipment`
  (sau topoSort): dựng DAG mức model (cạnh A→B nếu có thiết bị model A
  link tới thiết bị model B) + topo-sort model; nếu DAG model có chu
  trình → fallback về thứ tự topo thiết bị (không nhóm) + công khai
  `engine.groupedByModel: boolean` (để test/bench quan sát — không im
  lặng, OQ-310). Vòng step: lặp theo nhóm model (thứ tự topo model),
  trong nhóm lặp thiết bị theo thứ tự topo (giữ đúng thứ tự link cùng
  model) → mỗi vòng lặp gọi cùng 1 hàm `model.step` (monomorphic call
  site thay vì megamorphic 9 hàm ở `#order` trộn model). ctx mỗi thiết
  bị giữ nguyên (cùng shape — đã đồng nhất). Test mới ~6 (thứ tự nhóm
  với link chéo model; fallback khi chu trình mức model; bench mix
  `groupedByModel === true`; link analog→silo cho kết quả đúng sau
  nhóm). Đo cả 2 bench trước/sau.
- **Commit 6 — fault fast-path (chỉ làm phần profile chứng minh cần):**
  `#activeSignalFaults` hiện filter+sort toàn bộ `#records` mỗi
  emit/cmd — khi có fault active sẽ cấp phát + sort mỗi lần gọi; cache
  danh sách active theo `(equipment, role)`, invalidate ở
  inject/clear/`advance` (record đổi trạng thái). Lưu ý: bench chuẩn có
  0 record nên phần này **không** cải thiện bench plant — chỉ cải thiện
  chạy có fault; nếu cpu-prof sau commit 5 không thấy nó trong top 5
  thì **BỎ QUA commit 6** (ghi "bỏ qua vì profile không cần" vào §27
  kết quả, không code cho có). **Event-object pool: KHÔNG làm** —
  `entries()` giữ event để trả về, pool sẽ phá API (object bị tái dùng
  sau khi trả); đã cân nhắc và loại, ghi nhận ở đây (đề xuất P2.3 chỉ
  là gợi ý, không phải yêu cầu). **Spike tsx (OQ-311, làm trong commit
  4):** đo bench plant dưới tsx vs JS biên dịch trước (`tsc` build →
  `node`): ghi số; chỉ đổi cách chạy bench/CLI nếu nhanh hơn ≥ 20% và
  đổi được bằng cách additive (không đổi hành vi đo) — mặc định giữ tsx
  để so được với baseline 1300.
- **Điểm quyết định (tier C) sau commit 6:** nếu engine-alone vẫn
  < 5000 bước/s → **DỪNG**, báo cáo số đo + profile + 3 phương án (a)
  kênh số cho StepCtx (breaking — viết lại 9 model dùng slot số thay
  vì tên role); (b) chạy bench/CLI từ JS biên dịch trước (nếu spike
  OQ-311 cho thấy tsx chiếm ≥ 20%); (c) owner chấp nhận số đạt được và
  hạ ngưỡng §12 (ghi lý do). Chủ sản phẩm quyết — implementer KHÔNG tự
  chọn, KHÔNG hạ ngưỡng, KHÔNG sửa bench để qua. Tương tự: nếu bench
  vòng kín < 1000 và phần tách (commit 3) cho thấy SoftPlc chiếm phần
  lớn → tier C (việc SoftPlc nằm ngoài phạm vi plant của P2.4).
**8. Server tối thiểu + UI parity (commit 7, OQ-308/318):** server:
WS thêm `plant.fault.inject` / `plant.fault.clear` (validate bằng
`faultRequestSchema`, lỗi → WS error kèm mã PL — mẫu `tag.write`/
`plc.*` ở `ws.ts`); `GET /api/plant` (danh sách equipment + faults
`listFaults()` + observables snapshot qua `getObservable`); `GET
/api/sim/hash` (hash trace hiện tại — `sim-service` subscribe 1
`TraceHasher` vào tags khi dựng sim, như CLI `run.ts` làm; hash đổi
theo từng bước, đọc tại thời điểm gọi). Web: component tối thiểu
`PlantFaultPanel` (liệt kê fault của M01 + nút Inject/Clear qua WS,
tái dùng pattern `ws-client.ts` + i18n vi/en; đặt trong tab PLC
Workspace cạnh Watch — implementer chốt vị trí, ghi vào §27).
Inspector đầy đủ + designer ở lại P2.8 — KHÔNG làm ở đây. e2e
`apps/web/e2e/plant-closedloop.spec.ts` (1 file, 4 test A–D): serve
`examples/motor-interlock`, lái bằng tay qua UI (ghi virtual input
qua Watch, inject/clear fault qua panel, chờ mốc simTime qua polling
`sim.state` — KHÔNG sleep wall-clock), đọc tag cuối + `GET
/api/sim/hash`, assert hash == hash CLI (`vcs plant run` cùng scenario,
spawn 1 lần/scenario trong test) + tag cuối khớp bảng A–D. Rủi ro
flake họ E2 (timing VM) — chờ theo mốc simTime + luật thử lại 3 lần
của AGENTS.md §9.5. Test server mới ~8 (WS inject/clear + REST
`/api/plant` + `/api/sim/hash`).
**9. Docs (commit 8):** `docs/semantics.md` §23 mới (viết khung ở commit
2, hoàn thiện ở commit 8): vòng kín (plant trước PLC, trễ 1 bước;
TON `elapsed = T − _start`; action đầu bước / expect cuối bước),
scenario format, model-grouping giữ thứ tự topo (link), bench (số
trước/sau hot-loop + vòng kín), UI parity. STATE §27 "Kết quả triển
khai" + "Lệch so với plan"; OQ-305…319 đóng/mở theo bằng chứng;
OQ-267 đóng khi bench plant ≥ 5000 (bằng chứng: số đo commit 6);
OWNER-INBOX R-009 (OQ-301/302/303 mang sang + OQ-305…319).

### Bảng tính tay A–D (kịch bản vòng kín — kỳ vọng cho demo + golden CLI)
Quy ước chung (M2 §5.1 + AGENTS §4): tác động đặt ở **đầu bước T,
trước plant.step** (qua `post()`/inject `when: {time: T}`); kỳ vọng
kiểm **sau bước T đầy đủ** (sau scan PLC + flush). `stepMs =
plcScanMs = 10`; PLC scan mọi bước, kể cả T=0. Tag: `START_PB %I0.0`,
`STOP_OK %I0.1`, `OVL_OK %I0.2`, `PERM %I0.3`, `RUN_FB %I0.4`,
`RESET_PB %I0.5`, `RUN_CMD %Q0.0`, `FAULT_LAMP %Q0.1`; M01 =
`motor_dol` (`runCmd=RUN_CMD`, `runFb=RUN_FB`, `overloadOk=OVL_OK`).
Trạng thái đầu: `STOP_OK=1, PERM=1`. Luật dùng: FB_Motor (seal; TON
PT=3000ms; `qFault` khi `sSeal ∧ ¬OVL_OK` hoặc timer Q; reset cần
`iReset ∧ iOverloadOk`); motor_dol 6 luật (transitions ở
`motor_dol.ts` docs); TON thật: `elapsed = T − _start`, `_start` đặt
ở scan đầu IN=true → scan đầu ET=0 (đã kiểm code `handlers.ts`
`makeTon` — KHÔNG phải ET += dt mỗi scan).

**Bảng A — chạy bình thường rồi overload, reset, chạy lại** (đã tính
tay lại toàn bộ theo luật + code thật — **khớp bảng §11.4 ở cả 17 mốc**;
implementer dùng làm kỳ vọng, không sao chép mù):
| T | Tác động | Kỳ vọng sau bước T |
|---|---|---|
| 0 | — | `RUN_CMD=0, OVL_OK=1, RUN_FB=0` (plant STOPPED; PLC scan T=0: seal false) |
| 100 | `START_PB=1` | `RUN_CMD=1` (scan T=100 thấy cạnh lên R_TRIG, seal=true; plant ở T=100 vẫn thấy runCmd=0 vì plant chạy trước PLC) |
| 110 | — | plant `STARTING` (t0=110 — plant thấy runCmd=1 từ scan T=100); PLC: timer FB bắt đầu đếm (IN = sSeal ∧ ¬RUN_FB, `_start`=110, ET=0) |
| 200 | `START_PB=0` | `RUN_CMD=1` (seal giữ; R_TRIG Q=false không ảnh hưởng) |
| 600 | — | `RUN_FB=0` (600−110 = 490 < 500 = startDelayMs) |
| 610 | — | plant `RUNNING`, `RUN_FB=1` (610−110 = 500 ≥ 500); PLC cùng bước thấy `RUN_FB=1` → timer IN=false, ET=0; `RUN_CMD=1` |
| 1000 | inject `overload` | `OVL_OK=0`, `RUN_FB=0` (plant TRIPPED: `T − sinceMs = 0 ≥ tripDelayMs 0`); PLC cùng bước: `FAULT_LAMP=1`, `RUN_CMD=0` (seal ∧ ¬OVL_OK → qFault=1 → seal=false) |
| 1010 | — | plant thấy `runCmd=0`, vẫn `TRIPPED` |
| 2000 | clear `overload` | plant bắt đầu đếm `overloadResetMs` (clearedAt=2000; vẫn TRIPPED, `OVL_OK=0`) |
| 2990 | — | `OVL_OK=0` (2990−2000 = 990 < 1000) |
| 3000 | — | `OVL_OK=1`, plant `STOPPED` (1000 ms trôi qua, `runCmd=0` thỏa `resetRequiresCmdOff`) |
| 3100 | `RESET_PB=1` | `FAULT_LAMP=0` (reset: `iReset ∧ iOverloadOk`) |
| 3200 | `RESET_PB=0`, `START_PB=1` | `RUN_CMD=1` (cạnh lên tại scan T=3200; plant ở T=3200 vẫn thấy runCmd=0) |
| 3210 | — | plant thấy `runCmd=1` → `STARTING` (t0=3210) |
| 3300 | `START_PB=0` | `RUN_CMD=1` |
| 3700 | — | `RUN_FB=0` (3700−3210 = 490 < 500) |
| 3710 | — | plant `RUNNING`, `RUN_FB=1`; PLC cùng bước thấy `RUN_FB=1` |

**Bảng B — mất feedback (preset `noRunFeedback` bật từ T=0, `runFb`
stuck false):** timer FB: IN=true từ scan T=110 (`_start`=110) →
ET = T−110 → Q khi ET ≥ 3000, tức T=3110 (đã kiểm code TON — khớp
bảng §11.4; nếu tính ET += dt/scan sẽ lệch 1 bước về 3100 — SAI).
| T | Tác động | Kỳ vọng |
|---|---|---|
| 0 | preset `noRunFeedback` | `RUN_FB=0` (stuck false; plant STOPPED) |
| 100 | `START_PB=1` | `RUN_CMD=1` |
| 110 | — | timer FB bắt đầu (`_start`=110, ET=0); plant `STARTING` (t0=110) |
| 610 | — | plant `RUNNING` nhưng `RUN_FB=0` (stuck); timer vẫn đếm (IN=true) |
| 3100 | — | `RUN_CMD=1` (ET=2990 < 3000) |
| 3110 | — | `FAULT_LAMP=1`, `RUN_CMD=0` (ET=3000 ≥ PT → Q → qFault=1 → seal=false) |
| 3120 | — | plant thấy `runCmd=0` → `STOPPING` (t1=3120); `RUN_FB=0` |
| 3920 | — | plant `STOPPED` (3920−3120 = 800 = stopDelayMs); `RUN_FB=0` |

**Bảng C — `localMode` (tính tay mới — spec chỉ nêu bằng lời, chưa có
bảng số):** fault `localMode` bật từ T=0 → `canRun` false
(`remoteOk=false`); timer như bảng B.
| T | Tác động | Kỳ vọng |
|---|---|---|
| 0 | inject `localMode` | plant `STOPPED`, `RUN_FB=0` |
| 100 | `START_PB=1` | `RUN_CMD=1` (PLC không biết localMode — seal=true) |
| 110 | — | plant vẫn `STOPPED` (localMode chặn STARTING); timer bắt đầu (`_start`=110, ET=0) |
| 3100 | — | `RUN_CMD=1` (ET=2990); plant `STOPPED`, `RUN_FB=0` |
| 3110 | — | `FAULT_LAMP=1`, `RUN_CMD=0` (ET=3000 → Q) |
| 3120 | — | plant `STOPPED`, `RUN_FB=0`, `RUN_CMD=0`, `FAULT_LAMP=1` |

**Bảng D — `contactorStuck` (tính tay mới — spec chỉ nêu bằng lời):**
chạy bình thường như bảng A tới RUNNING, rồi mất lệnh nhưng contactor
dính.
| T | Tác động | Kỳ vọng |
|---|---|---|
| 100 | `START_PB=1` | `RUN_CMD=1` |
| 110 | — | plant `STARTING` (t0=110) |
| 610 | — | plant `RUNNING`, `RUN_FB=1` |
| 1000 | inject `contactorStuck` | plant `RUNNING`, `RUN_FB=1` (runCmd còn 1 nên chưa thấy khác biệt) |
| 1100 | `STOP_OK=0` | `RUN_CMD=0` (scan T=1100: seal=false; plant ở T=1100 vẫn thấy runCmd=1) |
| 1110 | — | plant vẫn `RUNNING`, `RUN_FB=1` (luật 4: `!runCmd && !stuck` mới → STOPPING; stuck active nên ở lại RUNNING) |
| 2000 | — | `RUN_CMD=0`, `RUN_FB=1`, `FAULT_LAMP=0`, state `RUNNING` (PLC không giả định feedback tắt: timer IN = seal ∧ ¬RUN_FB = false → không lỗi) |
| 3000 | clear `contactorStuck` | plant → `STOPPING` (t1=3000; runCmd=0, stuck hết) |
| 3790 | — | `STOPPING`, `RUN_FB=1` (790 < 800) |
| 3800 | — | plant `STOPPED`, `RUN_FB=0` (800 ≥ 800) |

### Mơ hồ (phân loại)
- **Chặn:** không có (không tier C trong plan — các điểm quyết định đã
  có: quyết định A của owner cho hot-loop; các OQ dưới đều tier B).
- **Có mặc định (tier B — OQ-305…319, xem `docs/open-questions.md`):**
  OQ-305 format scenario YAML; OQ-306 hình dạng `vcs plant run`;
  OQ-307 override stepMs/plcScanMs; OQ-308 phạm vi chân UI (tối thiểu,
  inspector đầy đủ ở P2.8); OQ-309 giữ nguyên interface `StepCtx`;
  OQ-310 nhóm theo model + fallback khi DAG model có chu trình; OQ-311
  spike tsx vs JS biên dịch; OQ-312 `files.plant` + file thiếu im lặng;
  OQ-313 config plant lỗi → fail-fast + exit 2; OQ-314 hình dạng bench
  vòng kín (1 SoftPlc × 200 FB, dựng in-code); OQ-315 expects kiểm sau
  bước T đầy đủ; OQ-316 smoke mode không `--scenario`; OQ-317
  determinism (2 lần + restore → cùng hash); OQ-318 hình dạng API
  server plant; OQ-319 lỗi scenario không mã Diagnostic mới.
- **Không ảnh hưởng:** OQ-301/302/303 (mở từ P2.3 — đã áp dụng trong
  code, mang sang R-009 để owner veto; P2.4 không chạm); D-007 (HTTPS
  LAN, không chặn); X-003 (chỉ chặn P2.7).

### Test target + gate
- Test mới ~76, tổng ~2409 (2333 + 76): commit 1 ~20 (loader ~12 +
  extension ~8); commit 2 ~30 (scenario schema ~8 + runner ~12 + CLI
  ~10); commit 3: 0 (bench là bằng chứng); commit 4 ~6; commit 5 ~6;
  commit 6 ~4 (hoặc 0 nếu bỏ qua); commit 7 ~10 (server ~8 + e2e 1
  file 4 test); commit 8: 0. Coverage plant giữ ≥ 85 lines (hiện
  97,13%); diagnostics giữ 58 mã (không mã mới — OQ-319).
- Gate mỗi commit (bản sao sạch, install thật — mẫu P2.3): `lint` 0,
  `typecheck` 0, `depcheck` 0, `test` xanh, `docs:diagnostics --check`
  khớp 58, `docs:equipment --check` khớp 9 model, `review:cheats`
  SẠCH, `build` 3/3, `test:e2e` xanh (kể cả spec mới commit 7),
  `bench` (TagDB/orchestrator/softplc PASS; plant ≥ 5000 + vòng kín
  ≥ 1000 — **chỉ commit 6 trở đi mới bắt buộc đạt 2 ngưỡng này**;
  commit 1–3 đo và ghi số, ngưỡng plant/vòng kín được phép FAIL có ghi
  nhận vì hot-loop chưa làm; commit 3 ghi baseline vòng kín).
- Gate phase (P2.4 xong): demo A–D xanh qua CLI (`vcs plant run`,
  exit 0 + hash ổn định 2 lần) **và** qua UI (e2e, hash == CLI);
  determinism: scenario A 2 lần + restore ở T=1000 → cùng hash;
  bench plant ≥ 5000 bước/s (trung vị 5 runs, heap < 1 MB) + bench vòng
  kín ≥ 1000 bước/s (trung vị 5 runs); M1 không hồi quy (golden M1 +
  e2e cũ xanh — ví dụ motor-interlock không sửa file cũ).

### Rủi ro top-3
1. **Bench vòng kín sát ngưỡng theo cấu tạo** (SoftPlc 200 FB đã
   0,65–0,9 ms trong ngân sách 1,0 ms/bước; plant chỉ còn ~0,1–0,3 ms)
   — giảm: commit 3 đo phần tách (plant/PLC/flush) trước khi tối ưu;
   nếu PLC chiếm phần lớn và tổng < 1000 → tier C (việc SoftPlc, ngoài
   phạm vi P2.4), không thu nhỏ mix bench để qua.
2. **Hot-loop không đạt ×3,85 bằng đổi nội bộ giữ nguyên interface**
   — giảm: đo từng commit (4→5→6), điểm quyết định tier C sau commit
   6 với 3 phương án (kênh số breaking / JS biên dịch / chấp nhận +
   hạ ngưỡng); không hạ ngưỡng im lặng.
3. **e2e UI parity flake** (họ E2 timing dưới tải VM; lái tay qua UI
   phụ thuộc mốc simTime) — giảm: chờ theo mốc simTime (poll
   `sim.state`), luật thử lại 3 lần, chân UI làm cuối (commit 7) để
   không chặn các commit lõi; nếu e2e UI không ổn định sau 3 lần sửa
   → báo tier C (hoãn chân UI sang P2.8, giữ CLI + hash làm bằng chứng
   vòng kín — cần owner quyết vì đổi gate §11.4).

### Kết quả triển khai
- **Commit 1 — loader + plantExtension (`1104ee1`, 19 file +446/−13):**
  `files.plant` + `equipmentFileSchema` + `controller?` (schemas);
  `loadProject` nạp `plant/equipment.yaml` (thiếu → im lặng, sai → error,
  tính vào hash); `SimulationProject.plant?`; `plantExtension()` đăng ký
  pha 'plant', no-op khi vắng, fail-fast kèm mã PL khi config lỗi;
  `CLI/SERVER_EXTENSIONS` + dep `@vcs/plant` (lockfile cập nhật).
  Test mới 26 (loader 9 + extension 9 + schemas 8), tổng **2359/2359
  (100 file)**. Gate bản sao sạch `~/.cache/vcs-p24c1` (install thật
  `--frozen-lockfile`, 3s): lint 0, typecheck 0, depcheck 0, test
  2359/2359, diagnostics khớp 58, equipment khớp 9 model, cheats SẠCH,
  build 3/3, e2e 11/11 + 1 skipped. OQ-312/313 đóng (bằng chứng: test
  loader + extension). Lưu ý môi trường: `pnpm install` (không frozen)
  kẹt ở prompt tương tác "xóa node_modules cài lại từ đầu?" khi lockfile
  lệch — phải pipe `y` (hoặc `--lockfile-only` trước, nhưng offline
  thiếu metadata nên vẫn cần online); test `run.test.ts` + build cần
  binary `pnpm` trên PATH — đã tạo shim `~/.local/bin/pnpm` (node
  pnpm.cjs từ npx cache). 2 lỗi gate ban đầu đều do thiếu shim, không
  phải code.
- **Commit 2 — scenario + CLI `plant run` + demo A–D (chưa commit):**
  `packages/plant/src/scenario.ts` (schema strict + `parseScenarioYaml` +
  `runScenario` + `ScenarioError`, không mã Diagnostic mới);
  `packages/kernel/src/orchestrator.ts` thêm getter `stepMs` (additive —
  runner cần lặp đúng lưới); `PlantEngine.clearFault(id, atMs?)`
  additive (xem "Lệch so với plan"); `apps/cli/src/commands/plant.ts`
  (`vcs plant run`, exit 0/1/2/3) + group `plant` trong
  `commands/index.ts`; `examples/motor-interlock/plant/equipment.yaml`
  (M01 motor_dol) + `scenarios/{a-normal-overload,b-no-feedback,
  c-local-mode,d-contactor-stuck}.yaml` (bảng A–D, 17+8+6+10 checkpoint);
  `docs/semantics.md` §23 khung. Test mới 35 (scenario 20 — schema 8 +
  runner 12 incl. determinism restore T=1000 OQ-317; CLI 14 — demo A–D
  4 + cả 4 + --json + hash 2 lần + lỗi 4 + smoke 2 + spawn pnpm 1;
  engine 1 — clearFault atMs), tổng **2394/2394** (từ 2359, 100 file).
  Demo A–D xanh ngay lần đầu qua CLI thật (không sửa bảng tính tay).
  OQ-305/306/307/315/316/317/319 đóng (bằng chứng: scenario.test.ts +
  plant.test.ts). Gate commit 2 XANH trên bản sao sạch `~/.cache/vcs-p24c2b`
  (commit `c8b586a`, install --frozen-lockfile): lint 0, typecheck 0,
  depcheck 0, test **2394/2394** (102 file), diagnostics 0, equipment 0,
  cheats 0, build 0, e2e 11 passed; bench TagDB 51,1M ops/s PASS,
  orchestrator 496.807 bước/s PASS, softplc 1.680 scan/s PASS,
  **plant 1.910 bước/s FAIL** vs M2 §12 ≥ 5.000 (heap −16,22 MB PASS) —
  đúng kỳ vọng commit 2 (hot-loop chưa làm; 1.910 > baseline 1.300 là
  dao động VM, 1 lần chạy, chưa phải trung vị 5).

- **Commit 3 — bench vòng kín (chưa commit):** `bench/closedloop.bench.ts`
  mới (in-code, mirror softplc + plant bench): 1 SoftPlc × OB1 gọi
  FB_Motor 200× (mỗi FB iRunFb riêng %I của motor thứ k, 5 input chung
  %I0.0/0.1/0.2/0.3/0.5, qRun → RUN_CMD_k %Q, qFault → %M) + 200
  motor_dol (params mặc định); `stepMs = plcScanMs = 10`, warm-up 200,
  trung vị 5×2000 bước; in thêm phần tách plant/PLC/còn lại (ms/bước)
  + heap chỉ in; **assertion sau warm-up: M001_RUN_CMD=true và M001
  state=RUNNING** (chống đo nhầm trạng thái STOPPED). Nối vào
  `pnpm bench` qua runner mới `bench/run-all-benches.mjs` (xem "Lệch")
  + `baseline.json` (key `closedLoopStepsPerSec`) +
  `check-bench-regression.mjs` (METRICS) + CI bench job: regression step
  thêm `if: always()` (vì `pnpm bench` exit 1 khi plant FAIL nên step
  sau mặc định bị skip).
  **Đo-trước: 1.250 bước/s PASS** (trung vị 5 lần chạy trực tiếp:
  1274/1205/1273/1127/1250, phạm vi [1127, 1274]) vs M2 §12 ≥ 1.000 —
  **KHÔNG chạm điểm dừng tier C** (điều kiện dừng: < 1000 + PLC chiếm
  phần lớn; ở đây qua ngưỡng). Tách (trung vị): plant ~0,160 /
  **PLC ~0,614 (~77%)** / còn lại (flush + orchestrator) ~0,013
  ms/bước — đúng dự đoán plan (SoftPlc chiếm phần lớn) nhưng vẫn qua
  ngưỡng; heap −0,22 MB. OQ-314 đóng. 0 test mới (tổng giữ 2394).
  Số đo lần đầu **1.319 bước/s đã HỦY** (bẫy 3 dưới đây) — baseline ghi
  số đúng 1250.
  Ba bẫy khi làm bench (ghi lại): (1) PLC ở STOP sau `init` — phải
  `start()` như CLI/server (`startPlcControllers`); lần chạy đầu quên
  start đo nhầm 6.355 bước/s (chỉ plant + overhead). (2) Vòng tách gọi
  `step()` trực tiếp đẩy đồng hồ nội bộ PLC/engine vượt đồng hồ sim —
  phải đo heap trước, vòng tách chạy cuối cùng, T tách bắt đầu đúng tại
  `sim.simTimeMs` (bước kế của orchestrator). (3) **`post` sai shape**
  — `ExternalCommand` là `{ label, run }`, shape `{ name, value,
  source }` không tồn tại: tsx chạy không typecheck nên lệnh sai được
  đẩy vào inbox, `drainInbox` bắt lỗi thành diagnostic SIM-E001 im
  lặng, 5 input chung không bao giờ được set, motor không bao giờ
  RUNNING — số 1.319 đo sai trạng thái. Sửa: post `{ label, run }` với
  handle resolve trước + assertion RUNNING sau warm-up. Bài học: bench
  phải assert trạng thái đạt được, không chỉ đo thời gian.
  Gate commit 3 XANH trên bản sao sạch `~/.cache/vcs-p24c3b` (commit
  `c79007b`, install --frozen-lockfile): lint 0, typecheck 0, depcheck 0,
  test **2394/2394** (102 file), diagnostics 0, equipment 0, cheats 0,
  build 0; bench TagDB PASS, orchestrator 401.954 bước/s PASS, softplc
  1.625 scan/s PASS, **plant 1.835 bước/s FAIL** vs ≥ 5.000 (đúng kỳ
  vọng, hot-loop chưa làm), **closedloop 1.242 bước/s PASS** vs ≥ 1.000
  (tách plant 0,149 / PLC 0,541 / còn lại 0,115 ms/bước). Test flaky
  OQ-055 (sim-service 8ms slice) đỏ 1 lần ở gate trước, qua 12/12 khi
  chạy riêng — không phải lỗi thật.

- **Commit 4 — kênh emit/cmd tính trước (chưa commit):**
  `packages/plant/src/engine.ts`: 4 Map mỗi thiết bị (`handles`, `roles`,
  `ranges`, `emitKeys`) → `channels: Channel[]` (1 record/role, theo thứ
  tự `model.roles`: `{ role, handle, kind, dataType, range, emitKey }`)
  + `roleSlot: Map<string, number>`; `#cmd`/`#emit`/`#initialValue`/
  `injectFault`/`has` đọc `channels[slot]` (1 lookup + 1 index mảng).
  `StepCtx` KHÔNG đổi (OQ-309); `obs`/`pendingObs`/`#getObsBound` giữ
  nguyên. Role không khai báo gọi qua ctx → throw Error rõ (trước đây
  TypeError từ `as RoleDef`); role chưa gán → `has` false, `cmd`
  undefined, `emit` no-op (như cũ). Test mới 6 (probe model +
  `engine.test.ts`): role không gán; Real (cmd fround / emit eng);
  Int có scaling (cmd rawToEng / emit engToRaw); restore giữ channels;
  2 thiết bị cùng model không chia sẻ channels; determinism
  engine-alone (OQ-317 mở rộng: config hỗn hợp fake_motor + fake_sensor
  + probe, 2 lần + restore → cùng hash đoạn 50→100). Tổng **2400/2400**
  (2394 + 6). **Đo bench (trung vị 5, cây live): plant 1.886 bước/s**
  (1804/1772/1922/1886/2132; trước commit 4: 1.835 ở gate commit 3 —
  **+2,8%, trong dao động VM, KHÔNG cải thiện đáng kể**; heap −16,06 MB
  PASS) — kênh tính trước không phải điểm nghẽn; chi phí còn lại nằm ở
  `model.step` closures / `FaultManager.applyEmit/applyCmd` / `tags.set`
  / EventLog (đúng profile P2.3: chi phí rải đều). **Vòng kín 1.224
  bước/s** (1224/1133/1278/1241/1138; trước: 1.242 — −2%, nhiễu) PASS,
  tách plant ~0,147 / PLC ~0,611 / còn lại ~0,078 ms/bước. Ghi chú đo:
  1 lần closedloop cho dư âm −0,171 (PLC-alone 0,816 spike) — nhiễu VM,
  trung vị 5 lần mới đáng tin; phần tách chỉ là ước lượng.
  **Spike OQ-311 (tsx vs JS biên dịch):** `node --expose-gc
  bench/plant.bench.ts` chạy trực tiếp **LỖI** `ERR_MODULE_NOT_FOUND
  .../packages/kernel/src/clock.js` — source import kiểu ESM `.js`,
  chỉ tsx mới map `.js`→`.ts`; node type-stripping không làm việc này.
  Build `tsc` thật cần biên dịch cả workspace packages sang dist +
  đổi exports (không additive, vượt phạm vi spike). Profile P2.3: tsx
  `runCallSync` chỉ 7,4% < ngưỡng 20% của OQ-311 → **giữ tsx, không
  đổi cách chạy**. OQ-311 đóng.
  Gate commit 4 XANH trên bản sao sạch `~/.cache/vcs-p24c4` (commit
  `623ecd3`, install --frozen-lockfile): lint 0, typecheck 0, depcheck 0,
  test **2400/2400** (102 file), diagnostics 0, equipment 0, cheats 0,
  build 0; bench TagDB PASS, orchestrator 521.666 bước/s PASS, softplc
  1.675 scan/s PASS, **plant 2.038 bước/s FAIL** vs ≥ 5.000 (đúng kỳ
  vọng; số lần chạy này cao hơn trung vị 1.886 ở cây live — dao động
  VM), **closedloop 1.270 bước/s PASS** vs ≥ 1.000 (tách plant 0,154 /
  PLC 0,584 / còn lại 0,049 ms/bước).

- **Commit 5 — dispatch đơn hình theo model (chưa commit):**
  `packages/plant/src/engine.ts`: `#initializeEquipment` dựng DAG mức
  model (cạnh A→B nếu thiết bị model A link tới thiết bị model B —
  **link cùng model không tính**: thứ tự link cùng model giữ bằng thứ
  tự topo thiết bị trong nhóm, đúng ý plan) + topo-sort model; DAG có
  chu trình chéo model → fallback về `#order` (không nhóm) + công khai
  `engine.groupedByModel: boolean` (OQ-310). `step()`: đường nhóm lặp
  theo nhóm model, trong nhóm lặp thiết bị theo thứ tự topo, `model`
  hoist ngoài vòng trong → cùng 1 hàm `model.step` ở 1 call site
  (monomorphic); đường fallback giữ `rt.model.step` như cũ. Thân bước
  tách thành `#prepareOne` (source + ctx) / `#drainPendingObs`
  (event state). `StepCtx` KHÔNG đổi. Test mới 4 (`engine.test.ts`):
  link chéo model analog→silo đọc cùng bước (khai báo ngược thứ tự);
  chu trình mức model → fallback + kết quả vẫn đúng; link cùng model
  giữ thứ tự trong nhóm; mix 9 model thật (không link, dựng tag theo
  generator) → `groupedByModel === true` + tất định 2 lần. Tổng
  **2404/2404** (2400 + 4). **Đo bench (trung vị 5, cây live): plant
  1.896 bước/s** (1824/1859/1937/1912/1896; trước commit 5: 1.886 —
  **+0,5%, không cải thiện**) — dispatch cũng không phải điểm nghẽn;
  **vòng kín 1.282 bước/s** (1300/1106/1320/1282/1257; trước: 1.224)
  PASS, tách plant ~0,142 / PLC ~0,572 / còn lại ~0,056 ms/bước.
  **Profile CPU sau commit 5** (`node --cpu-prof` trên bench plant,
  52.388 mẫu, self-time): `#emit` **25,0%**, `#prepareOne` 10,4%,
  `#applyWrite` (TagDB) 10,1%, engine `step` 8,6%,
  `#drainPendingObs` 5,8%, `#channelOf` 5,6%, các `model.step` ~16%
  tổng, GC 2,0%, **`#activeSignalFaults` chỉ 0,2%** (không vào top 20).
- **Commit 6 — fault fast-path: BỎ QUA (theo plan).** Plan Thiết kế.7:
  chỉ làm phần profile chứng minh cần; cpu-prof sau commit 5 không
  thấy `#activeSignalFaults` trong top 5 (chỉ 0,2% — bench chuẩn có 0
  record) → **không code commit 6**. Event-object pool đã loại từ plan
  (không làm).
- **ĐIỂM DỪNG tier C (sau commit 6) — ĐÃ CHẠM.** Engine-alone vẫn
  **1.896 bước/s << M2 §12 ≥ 5.000** (thiếu ×2,64) sau cả 2 lần làm
  lại vòng nóng (commit 4: +2,8%; commit 5: +0,5% — đều trong dao
  động VM). Profile chứng minh chi phí nằm ở bản thân máy móc
  step/emit/tag (65%), không còn điểm nóng đơn lẻ để vá. **DỪNG ở
  đây, không tự chọn, không hạ ngưỡng, không sửa bench.** Quyết định
  ghi OWNER-INBOX **D-008** (3 phương án + đề xuất của AI). Nhánh
  dừng ở commit 5; commit 7 (server/UI) + commit 8 (docs) CHƯA làm —
  chờ owner quyết D-008 (phương án chọn có thể đổi phạm vi việc còn
  lại). Bench vòng kín **1.282 ≥ 1.000 PASS** (yêu cầu vòng kín dùng
  thật đã đạt; chỉ bench engine-alone tổng hợp 500 thiết bị là chưa).
  Gate commit 5 XANH trên bản sao sạch `~/.cache/vcs-p24c5` (commit
  `ac3ed77`, install --frozen-lockfile): lint 0, typecheck 0, depcheck 0,
  test **2404/2404** (102 file), diagnostics 0, equipment 0, cheats 0,
  build 0, e2e 11 passed; bench TagDB PASS, orchestrator 522.205 bước/s
  PASS, softplc 1.705 scan/s PASS, **plant 2.105 bước/s FAIL** vs ≥ 5.000
  (đúng kỳ vọng; số lần chạy này cao hơn trung vị 1.896 ở cây live —
  dao động VM), **closedloop 1.294 bước/s PASS** vs ≥ 1.000 (tách plant
  0,142 / PLC 0,557 / còn lại 0,073 ms/bước).

### Lệch so với plan
- **Commit 2 — `PlantEngine.clearFault(id, atMs?)` (additive, engine.ts):**
  plan (Thiết kế 3) ghi "fault/clear/preset gọi trực tiếp … với `when:
  {time: T}`" — nhưng `clearFault` cũ không nhận thời điểm, nó lấy
  `clearedAtMs` từ `#simTimeMs` của engine (trước bước T còn là T−dt).
  Bằng chứng: bảng A cần `clearedAtMs=2000` đúng (T=2990 OVL_OK=0,
  T=3000 STOPPED) — clear trước bước không atMs cho 1990 → STOPPED ở
  2990 (sai); bảng D cần lỗi hết hiệu lực TRONG bước 3000 (STOPPING
  t1=3000, STOPPED 3800) — clear sau bước cho clearedAtMs đúng nhưng
  trễ 1 bước (RUNNING ở 3000, STOPPING ở 3800 — sai). Chỉ `atMs` tường
  minh thỏa cả hai bảng. Thay đổi additive (tham số optional, mặc định
  `#simTimeMs` — mọi caller cũ không đổi hành vi); test mới
  `engine.test.ts` (clearedAtMs đúng 500 / mặc định 0) + runner test
  overload 2990/3000 ghim hành vi. Không đổi spec/model.
- **Commit 2 — CLI ghi đè `config.scanPeriodMs` của controller def khi
  override plcScanMs:** plan (OQ-307) chỉ nói "runner dùng
  `scenario.simulation` (thắng project config)" — nhưng builder lấy
  `def.config['scanPeriodMs'] ?? project plcScanMs`, nên chỉ đổi project
  plcScanMs thì SoftPlc vẫn scan theo def (100 ms) và demo A–D sai mốc.
  CLI `plant run` ghi đè def khi (và chỉ khi) cờ CLI/scenario khai
  plcScanMs; khôi phục def về gốc trước mỗi scenario. Không sửa file ví
  dụ M1. Ghi chú trong `buildSim` (plant.ts).
- **Commit 2 — `scenarioFaultSchema` = `faultRequestSchema.omit({when})
  .strict()`; schema scenario strict toàn bộ:** plan ghi "fault?:
  FaultRequest" + "`when` lấy từ `at`" — file không được khai `when`
  (runner đặt `{at:'time', timeMs: at}` — shape thật của `FaultTiming`,
  không phải `{time: at}` như shorthand trong plan). Strict để bắt typo
  key trong file scenario (test ghim).
- **Commit 2 — runner: tag expects so RAW; expects vượt `untilMs` →
  `ScenarioError`:** tag không có scaling trong runner (không có TagDef)
  — muốn so eng dùng observable (ghi trong doc scenario.ts). Expects
  vượt untilMs là lỗi (không bỏ qua im lặng); test determinism dùng
  scenario rút gọn cho leg đầu vì vậy.
- **Commit 2 — `--json` scenario mode:** shape plan `{name, simTimeMs,
  stepCount, hash, scenarios}` — nhiều scenario thì 3 trường đầu là của
  scenario cuối (ghi trong code); 1 scenario (trường hợp thường) đúng
  như plan.
- **Commit 11 — thêm message `plant.fault.preset` (tier B):** plan §27 mục
  8 chỉ liệt kê inject/clear — nhưng kịch bản B chỉ lái được bằng tay qua
  preset `noRunFeedback` (không có fault thiết bị tương đương). Thêm
  `plant.fault.preset` (`{equipment, preset, when?}`) vào protocol +
  server + ws-client + panel (ghi chú trong protocol.ts).
- **Commit 11 — e2e assert parity NGỮ NGHĨA, không so hash UI == CLI (tier
  B, phát hiện bằng đo):** hash UI ≠ hash CLI cho cùng scenario dù multiset
  (ts, handle, value) giống hệt cả 4 scenario (probe tạm
  `apps/cli/src/probe-parity.mts`, đã xóa sau khi đo; A: cùng 19 event,
  runner hash `ce95b887…` vs UI `541d4d92…`; B/C: `f3c6a4ee…` vs
  `b9a5b33c…`; D: `7d337ac0…` vs `47ab4def…`). Nguyên nhân: `TagDB.flush()`
  gộp mọi thay đổi trong bước theo handle tăng dần — runner post set trước
  bước nên flush cuối bước T=0 ra `[STOP_OK(h1), OVL_OK(h2), PERM(h3)]`;
  UI tag.write khi paused flush ngay từng write nên ra `[STOP_OK, PERM,
  OVL_OK]`; hasher băm theo thứ tự nhận. Không thể xen kẽ qua UI (sau bước,
  clock đã sang T+10; set muộn đóng dấu T+10). Đây là khác biệt nhóm flush,
  không phải khác ngữ nghĩa. E2e thay bằng: mọi expects của scenario tại
  mọi mốc (tags qua TagTable + observables qua `GET /api/plant`),
  stepCount cuối, CLI hash == golden commit 2 (beforeAll, `--json`), và UI
  hash tất định khi reset + lái lại (test A). Sửa hash-parity cần đổi
  hasher/flush (tier C) — ghi lại làm đề xuất, không làm ở commit 11.
- **Commit 11 — `plantFaultClear` truyền atMs tường minh = simTime
  orchestrator (tier B, lỗi thật do e2e bắt được):** clear qua WS không
  atMs lấy `#simTimeMs` của engine (= T−dt trước bước T) → clearedAtMs
  lệch 1 bước so với runner — e2e A fail `OVL_OK=FALSE at T=2990` (clear
  T=2000 thành 1990 → OVL_OK hồi ở 2990 thay vì 3000). Sửa 1 dòng ở
  `sim-service.ts` + test hồi quy (`clearedAtMs: 100` sau 1 bước stepMs
  100). Inject/preset không lệch (panel gửi `when {at:'time', timeMs:
  simTimeMs}` tường minh).
- **Commit 11 — `applyPreset` báo preset lạ kèm `(PL-E001)` (tier B, 1
  dòng engine.ts):** lỗi cùng hàm cho thiết bị lạ đã có `(PL-E001)`, lỗi
  preset lạ thì không → WS trả SIM-E001 thay vì mã PL như plan yêu cầu.
  Sửa message cho nhất quán; không đổi hành vi khác.
- **Commit 11 — e2e lái qua bản sao tạm + chi tiết driver (đã nêu trong
  plan §27, ghi lại cách làm):** bản sao `examples/motor-interlock` với
  `stepMs/plcScanMs/scanPeriodMs` 100 → 10 (file gốc giữ 100 — mặc định
  demo M1); CLI chạy trên thư mục gốc (`--json` in full hash — `--hash`
  chỉ tác dụng ở smoke mode, không in hash ở scenario mode); driver bước
  tới đúng simTime T trước khi làm actions (panel/clear dùng simTime hiện
  tại); một step xử lý từng field độc lập (set + preset/fault cùng step);
  reset đầu mỗi test (server dùng chung cho 4 test); hello WS dùng
  `protocolVersion` (không phải `protocol`).


### File (mới/sửa)
| File | Nội dung |
|---|---|
| `packages/schemas/src/project.ts` + `project.test.ts` | `files.plant` + `PROJECT_SHAPE` |
| `packages/schemas/src/equipment.ts` + `equipment.test.ts` | `equipmentFileSchema` + `controller?` optional |
| `packages/project/src/load.ts` + `load.test.ts` | Nạp `plant/equipment.yaml` |
| `packages/kernel/src/builder.ts` | `SimulationProject.plant?` |
| `packages/plant/src/extension.ts` + `.test.ts` | `plantExtension` |
| `packages/plant/src/index.ts` | Export extension |
| `apps/cli/src/extensions.ts` + `apps/server/src/extensions.ts` | Thêm `plantExtension()` |
| `packages/plant/src/scenario.ts` + `.test.ts` | Schema + runner kịch bản |
| `apps/cli/src/commands/plant.ts` + `.test.ts` | `vcs plant run` |
| `apps/cli/src/commands/index.ts` | Đăng ký group `plant` |
| `examples/motor-interlock/plant/equipment.yaml` | M01 motor_dol (mới) |
| `examples/motor-interlock/scenarios/{a,b,c,d}.yaml` | Demo A–D (mới) |
| `bench/closedloop.bench.ts` | Bench vòng kín (mới) |
| `package.json` (script `bench`) + `bench/baseline.json` + `scripts/check-bench-regression.mjs` | Nối bench vòng kín |
| `packages/plant/src/engine.ts` (+ `.test.ts` mới cho kênh/nhóm) | Hot-loop commit 4–6 |
| `packages/plant/src/faults.ts` | Fast-path commit 6 (nếu làm) |
| `apps/server/src/ws.ts` + `sim-service.ts` + `routes.ts` | WS `plant.fault.*`, `GET /api/plant`, `GET /api/sim/hash` |
| `apps/web/src/components/PlantFaultPanel.tsx` (+ test) | Panel fault tối thiểu |
| `apps/web/e2e/plant-closedloop.spec.ts` | e2e parity A–D qua UI |
| `docs/semantics.md` | §23 mới (vòng kín + scenario + bench) |
| `docs/STATE.md` (§27), `docs/open-questions.md` (OQ-305…319), `docs/OWNER-INBOX.md` (R-009) | Plan này |

## 28. P2.4 (tiếp) — D-008: làm A+B, hạ ngưỡng theo số đạt được (plan, 2026-11-26)

**Quyết định của chủ sản phẩm (2026-11-26 13:38 +07 — thay thế các lựa chọn A/B/C cũ trong OWNER-INBOX D-008):** làm cả A (kênh số cho StepCtx) và B (bench từ JS biên dịch trước) để tăng tốc vòng lặp lên tối đa, rồi **hạ ngưỡng M2 §12 theo số đạt được** (band khả năng tối đa anh nêu: 2000–2500 bước/s). Phương án viết lại engine riêng để giữ 5000 đã được phân tích cùng ngày (13:30 +07) và KHÔNG chọn: cỡ P2.1+P2.2+P2.3 cộng lại, đổi vĩnh viễn hợp đồng viết model, chứng minh lại toàn bộ golden, mà vòng kín chỉ hưởng +11% (PLC chiếm ~79% bước).
**Nhánh:** `m2/p2.4-closed-loop` (nối tiếp commit 1–5), HEAD `24baaec`, cây sạch (chỉ 2 untracked có sẵn từ trước: `docs/acceptance/state-notes-draft.md`, `user-chat/` — không commit). Không nhánh mới, không PR mới cho A+B — cùng PR P2.4 vào develop.
**Trạng thái:** ☑ plan (§28) → ☑ implement (commit 6–12) → ☐ gate → ☐ PR → ☐ merge.

### Đọc
- AGENTS.md (luật, gate, tier A/B/C; luật cứng `.git`); SOUL.md (10 nguyên tắc, báo cáo ĐÃ CHẠY/CHƯA CHẠY/SUY ĐOÁN); STATE §27 (plan P2.4 + commit 1–5 + D-008); open-questions OQ-309 (giữ StepCtx — quyết định này ĐẢO NGƯỢC nó), OQ-310/311/314; AMENDMENTS A20; OWNER-INBOX D-008; M2 spec §12 + §5.6; `bench/plant.bench.ts`, `bench/run-all-benches.mjs`, `bench/baseline.json`, `bench/closedloop.bench.ts`.
- Đã kiểm code thật (không suy đoán): `packages/plant/src/registry.ts` (`StepCtx`, `EquipmentModel.step(ctx)`); `packages/plant/src/engine.ts` (ctx tạo ở init dòng 413, `#prepareOne`, `#channelOf`, `#emit`, `#cmd`, `#drainPendingObs`; `roleSlot` đã gán chỉ số kênh từ commit 4); `packages/plant/src/models/*.ts` — **cả 8 file định nghĩa model đều khai `observables` + `faults`** (motor_dol observables khớp đúng 5 key `setObs` dùng); `damper` kế thừa qua `deriveModel`; `conveyor_simple.ts:140` có `proxyCtx` spread `...ctx` + override `cmd` (A phải forward slots qua proxy, so sánh với slot `runCmd`, không còn chuỗi `'runCmd'`); `packages/plant/src/registry.test.ts:65` dựng StepCtx giả bằng tay (test-helper phải sửa theo); golden runner (`packages/plant/src/golden/runner.ts`) KHÔNG chạm StepCtx (chạy model qua engine); `packages/plant/src/faults.ts` (`equipmentFault`, `applyEmit`, `#activeSignalFaults`); `apps/cli/tsup.config.ts` + `apps/server/tsup.config.ts` (pattern bundle: `noExternal: /^@vcs\//`, `external: ['yaml', ...]` — yaml bundle cùng nổ `Dynamic require of "process"`); `node_modules/.bin/esbuild` có sẵn; `.gitignore` có `bench/results.json` nhưng CHƯA có `bench/dist/`.
- Số liệu đã đo (không bịa): bench plant tsx phiên 2026-11-26 13:22 **2054 bước/s** (trung vị 5 mẫu nội bộ); node + esbuild bundle cùng phiên **2331 (+13,5%)**; quy hoạch B +8–14%. A sàn +6% (chỉ xóa `#channelOf` 5,6% CPU), lạc quan +20%. Profile sau commit 5: `#emit` 25%, `#prepareOne` 10,4%, `#applyWrite` 10,1%, step 8,6%, `#drainPendingObs` 5,8%, `#channelOf` 5,6%, model step ~16%, GC 2%.

### Tóm tắt hiểu biết (≤ 8 dòng)
1. A đổi interface StepCtx sang slot số (breaking, đảo OQ-309 — đã ghi AMENDMENTS A21 trước khi code); bảng slot dựng một lần ở init từ định nghĩa model (roles/observables/faults đã khai sẵn), không đổi schema định nghĩa.
2. B chỉ đổi cách ĐO bench (bundle esbuild theo pattern server, yaml external), không đổi exports packages (giữ JIT src), không làm vòng lặp production nhanh hơn — production (server/CLI dist) đã chạy JS biên dịch từ M0.
3. Đo sau mỗi bước (A rồi B), cùng protocol: trung vị 5 lần chạy bench, mỗi lần đã là trung vị 5 mẫu nội bộ, máy rảnh; ghi cả phạm vi.
4. Ngưỡng mới = min quan sát sau A+B trừ ~15% (dự kiến ~2000 nếu trung tâm ~2400–2500); chỉ hạ SAU khi đo, ở commit riêng.
5. Vòng kín chỉ +4–6% từ A+B (PLC ~79% bước) — không hứa hơn; ngưỡng vòng kín 1000 giữ nguyên.
6. 77 golden case + determinism + hash demo A–D phải giống hệt bit sau A — lệch là đổi hành vi, DỪNG, không sửa golden.

### Bảng tính tay (thời gian/bước; 1 bước = 500 thiết bị)
| Trường hợp | Hệ số | Bước/s | µs/bước | Ghi chú |
|---|---|---|---|---|
| Gốc tsx (đo 13:22) | 1,00 | 2054 | 487 | Gốc so sánh cho A |
| B đo được (node bundle) | ×1,135 | 2331 | 429 | Một cặp chạy cùng phiên; quy hoạch +8–14% |
| A sàn (chỉ xóa `#channelOf`) | ×1,059 | 2175 | 460 | 1/0,944 — trần của riêng `#channelOf` 5,6% |
| A lạc quan (+dispatch) | ×1,20 | 2465 | 406 | Đầu cao ước tính D-008 |
| **A+B sàn** | ×1,059 × ×1,08 | **2349** | 426 | |
| **A+B trung tâm** | ×1,13 × ×1,11 | **2576** | 388 | |
| **A+B lạc quan** | ×1,20 × ×1,135 | **2798** | 357 | |
| A+B từ gốc 1932 (hôm qua) | sàn / trung tâm / lạc quan | 2210 / 2423 / 2631 | 452 / 413 / 380 | Dao động VM giữa ngày |
| Mục tiêu 2000 / 2500 / 5000 | — | 2000 / 2500 / 5000 | 500 / 400 / 200 | Band anh nêu: 2000–2500 |
- Kiểm chéo: 487 µs/500 thiết bị = 0,97 µs/thiết bị/bước; motor_dol ~16 lần gọi ctx/bước (1 cmd + 5 fault + 5 setObs + 5 emit) → ~60 ns/lần gọi — đúng bậc Map.get + thân emit, khớp profile.
- Ngưỡng dự kiến: trung tâm 2400–2500, min ~2300 → min −15% ≈ **2000** (làm tròn xuống trăm). Trường hợp sàn (trung vị ~2210–2350, min ~2100) → min −15% ≈ **1800** — ngưỡng theo công thức, không theo band; band mô tả số đạt được, không phải ngưỡng.
- Vòng kín: 1285 bước/s (778 µs/bước; plant 160 µs, PLC 614 µs, còn lại 13 µs). A+B trung tâm (plant ×1,25) → plant 128 µs → tổng 746 µs → **1340**; lạc quan (×1,36) → 118 µs → 736 µs → **1359**. Tức +4–6%, ngưỡng 1000 vẫn dư ~35%.

### Thiết kế A — kênh số cho StepCtx (commit 6)
- Chữ ký mới: `EquipmentModel.step(ctx, slots)`; `slots: ModelSlots` là object đóng băng, model **destructure một lần ở đầu step** rồi dùng local số sau đó (không lookup trong vòng nóng). `slots = { role, obs, fault, source }`, mỗi namespace là `Record<string, Slot>` (OQ-321).
- Slot là số có brand theo miền (OQ-322): `RoleSlot` / `ObsSlot` / `FaultSlot` / `SourceSlot` (kiểu `number & { readonly __x: unique symbol }`) — trộn miền là lỗi typecheck.
- Bảng slot dựng một lần ở init (OQ-320): `role` từ `model.roles`, `obs` từ `model.observables`, `fault` từ `model.faults` (đã khai sẵn, thứ tự = thứ tự mảng trong định nghĩa); `source` per-equipment từ key config `sources` (thứ tự chèn) + slot mặc định cho source không tên. `RoleSlot` chính là giá trị `roleSlot` đã có từ commit 4 (chỉ số vào `channels[]`) — A chỉ dời lookup từ mỗi lần gọi về init + đưa chỉ số cho model.
- `StepCtx` mới: `cmd(slot: RoleSlot)`, `emit(slot: RoleSlot, v)`, `has(slot: RoleSlot)`, `fault(slot: FaultSlot): FaultState` (trả object có `.active` như cũ), `setObs(slot: ObsSlot, v)`, `source(slot?: SourceSlot)`, `rand()`, `dtMs`/`simTimeMs`/`params`/`state` giữ nguyên. `hasSource(name)` BỎ — model kiểm `slots.source.<tên> !== undefined` (object đóng băng, kiểm ở đầu step).
- Engine đổi nội bộ: `rt.obs` (object) → mảng theo `ObsSlot` + mảng `prevObs` (drain so sánh trực tiếp, bỏ Map `pendingObs`); `namedSourceValues` (Map) → mảng theo `SourceSlot`; fault state per-thiết bị theo `FaultSlot` (FaultManager thêm API theo chỉ số, giữ API theo tên cho đường lạnh/inject). `roleSlot` Map giữ lại cho init + đường lạnh.
- Reverse map cho thông báo lỗi (đường lạnh, không tốn vòng nóng): per-model `slotToName: { role: string[]; obs: string[]; fault: string[] }` — mọi lỗi slot không hợp lệ nêu TÊN role/obs/fault như cũ (`role speedFb không khai báo…`), không nêu số slot trần.
- Bất biến: (1) bảng slot tất định (thứ tự mảng định nghĩa + thứ tự key config); (2) hành vi giống hệt — golden/determinism/demo hash không đổi; (3) không đổi schema định nghĩa model (slot suy ra, không khai thêm); (4) snapshot/restore không đổi (bảng slot thuộc instance engine, dựng lại giống hệt ở init).
- File chạm: `packages/plant/src/registry.ts` (StepCtx + `step(ctx, slots)`), `engine.ts` (bảng slot, ctx số, obs/source/fault theo mảng), `faults.ts` (API theo chỉ số), `models/*.ts` (9 model — 8 file định nghĩa + `damper` kế thừa), `models/conveyor_simple.ts` (proxyCtx forward slots, override `cmd` so với slot `runCmd`), `registry.test.ts:65` (StepCtx giả viết tay) + test mới (slot sai → lỗi nêu tên; bảng slot đủ key — mọi `setObs`/`fault` model dùng đều có trong định nghĩa). Golden runner KHÔNG đổi (không chạm StepCtx). Docgen KHÔNG đổi (không thêm field định nghĩa).

### Đo sau A (commit 7) — điểm quyết định, không phải tier C
- Đo lại gốc tsx TRƯỚC khi đo sau A (cùng phiên/VM, tránh trôi giữa ngày): bench plant ×5 lần chạy + bench vòng kín ×5; ghi trung vị + phạm vi vào §28 (append, không sửa `bench/baseline.json` — baseline chỉ đổi ở commit 10).
- Điểm quyết định: nếu A < +5% (trung vị sau A / trung vị gốc tsx − 1) → **báo vào §28 + OWNER-INBOX, KHÔNG chặn B** (A sàn đã dự kiến +6% nên < +5% nghĩa là giả định sai, cần ghi lại để B đo trên nền đó). Nếu golden/determinism/demo hash lệch → DỪNG (xem tier C TC-2).

**Kết quả đo (commit 7, 2026-11-26, cùng phiên tsx cả hai phía — baseline từ bản sao sạch `~/.cache/vcs-p24c5` @ `24baaec`, sau A từ cây live @ `f9ed204`):**
- plant: baseline [1449, 1618, 1480, 1527, 1622] trung vị **1527** (1449–1622) → sau A [1816, 1797, 1700, 1922, 1665] trung vị **1797** (1665–1922) → **A = +17,7%** (1797/1527 − 1). Vượt xa điểm quyết định +5% → KHÔNG báo OWNER-INBOX, tiếp tục B. Vượt sàn +6% vì A không chỉ bỏ `#channelOf` (5,6% profile) mà còn bỏ các `Map.get` theo tên trong `#emit`/`#prepareOne`/`#drainPendingObs` (pendingObs + namedSources thành mảng).
- vòng kín: baseline [922, 899, 933, 808, 811] trung vị **899** (808–933) → sau A [990, 942, 959, 873, 962] trung vị **959** (873–990) → **+6,7%**. Phần plant trong vòng kín 0,196 → 0,162 ms/bước (−17%, khớp plant +17,7%); PLC ~0,84 ms không đổi. Ngưỡng 1000 vẫn FAIL trong phiên này (xem lưu ý VM).
- Lưu ý VM: số tuyệt đối phiên này thấp hơn hẳn lần kiểm parent 12:52 (plant 1932, vòng kín 1285, cùng code `24baaec`) — máy chậm toàn diện (phần PLC trong vòng kín 0,84 ms so với 0,614 ms lúc đó). Chỉ so sánh cùng phiên mới có ý nghĩa; ngưỡng mới ở commit 9 lấy min của phiên đo sau A+B và vẫn chịu biến động máy (xem phân tích C trong báo cáo D-008). Run 4 vòng kín sau A in "còn lại −0,031 ms/bước" — nhiễu đo của phép tách (tổng − plant − PLC), không phải hồi quy.
- Độ lệch commit 6 so với "Thiết kế A" ở trên (tier B, ghi lại): (1) chữ ký ctx nhận `Slot | undefined` (không phải `Slot` thuần) — `noUncheckedIndexedAccess` bắt `slots.role.X` thành `... | undefined`; slot thiếu fail-fast ở engine với lỗi nêu tên model/thiết bị, brand type vẫn cấm trộn miền; (2) lỗi slot sai nêu model + thiết bị + số slot + tổng số miền — slot ngoài bảng không có tên để nêu (reverse map `slotNames` dùng cho snapshot/restore/drain, không đặt tên được cho slot không tồn tại); (3) `equipmentFaultBySlot` thêm tham số `modelType?` để lỗi fault nêu tên model (FaultManager chỉ biết equipmentId).

### Thiết kế B — bench từ JS biên dịch (commit 8)
- Script mới `scripts/build-bench-bundle.mjs`: esbuild bundle `bench/<tên>.bench.ts` → `bench/dist/<tên>.bench.mjs` (`format: esm`, `platform: node`, `bundle: true`, `external: ['yaml']`), dùng `node_modules/.bin/esbuild` (có sẵn; fallback PATH như cách `run-all-benches.mjs` tìm tsx). Thêm `bench/dist/` vào `.gitignore` (hiện chưa có).
- yaml resolve được lúc chạy (OQ-323): mặc định **thêm `yaml@2.9.1` làm root devDependency** (đúng version `@vcs/schemas` + `apps/server` đang dùng) + chạy `pnpm install` để cập nhật lockfile trong cùng commit (CI `--frozen-lockfile` sẽ fail nếu thiếu). LOẠI: symlink `node_modules` (bẫy spike 13:22 — Windows-hostile, dễ gãy). Kiểm: depcheck của repo là dependency-cruiser (quy tắc kiến trúc), không phải unused-dep — xác nhận không trip rule nào, nếu trip thì ghi tier B.
- Sửa tính `ROOT` (OQ-325): `run-all-benches.mjs` truyền `VCS_REPO_ROOT=<root>` qua env khi spawn; `bench/plant.bench.ts` + `bench/closedloop.bench.ts` ưu tiên env, fallback về `import.meta.url` (giữ chạy trực tiếp bằng tsx được). Lỗi spike đã thấy: bundle ở `bench/.spike/` tính `ROOT = bench/` → ghi nhầm `bench/bench/results.json` — commit 8 phải có test tay: chạy bundle 1 lần, xác nhận `bench/results.json` đúng chỗ (và `FB_Motor.scl` ở closedloop cũng resolve đúng).
- Runner `run-all-benches.mjs`: **plant + closedloop** chạy bằng `node bench/dist/<tên>.bench.mjs` (build trước, fail-fast nếu bundle lỗi); tagdb/orchestrator/softplc GIỮ tsx (OQ-324 — chỉ bench §12 đổi cách đo, giữ baseline M0). Giữ `NODE_OPTIONS=--expose-gc`. KHÔNG đổi exports packages (giữ JIT `src/index.ts`), KHÔNG build `tsc` toàn workspace, KHÔNG đổi server/CLI/dev workflow.
- CI bench job: không đổi `ci.yml` (job gọi `pnpm bench` như cũ, runner che đường bundle) — xác nhận esbuild có trong CI install (devDep bắc cầu qua tsup/vite; nếu thiếu thì thêm direct devDep, ghi tier B).
- Bẫy đã biết (ghi để implementer khỏi đạp lại): yaml bundle cùng → `Error: Dynamic require of "process" is not supported` (đúng lý do config tsup server để yaml external); bundle xong phải chạy thử trước khi đo.

**Kết quả commit 8 (2026-11-26):** bundle build xong lần đầu (plant 932 KB, closedloop 1,5 MB, ~0,3 s); chạy thử bundle: plant 1947 bước/s, closedloop 974 bước/s (đơn lẻ, phiên chậm), `bench/results.json` đúng chỗ (không có `bench/bench/`), closedloop tìm được `FB_Motor.scl`; fallback tsx (không env) vẫn chạy (chỉ chứng minh fallback, số nhiễu dưới tải lint song song). `pnpm bench` end-to-end: plant bundle 2081, closedloop bundle 1008 PASS, exit 1 chỉ vì plant FAIL ngưỡng cũ 5000 (trạng thái đã biết tới commit 10).
- Độ lệch tier B so với plan: **esbuild thành root devDep trực tiếp (`esbuild@0.28.2`)** — kiểm tra install sạch cho thấy `.bin/esbuild` KHÔNG có sau `pnpm install --frozen-lockfile` (chỉ có bin của direct dep), nên script bundle không tìm được esbuild trên CI; thêm direct dep theo đúng fallback plan đã nêu ("nếu thiếu thì thêm"). Đã chứng minh bằng bản sao sạch `~/.cache/vcs-c8check` (frozen install): `.bin/esbuild` + `node_modules/yaml` đều có, bundle build + chạy được (plant 2006).
- Quirk môi trường (không chặn, ghi lại): `pnpm install` trên VM này luôn kết bằng `EPERM chown .../.modules.yaml.<số>` (tái hiện cả ở bản sao c5 không đổi gì) nhưng vẫn áp dụng đủ thay đổi (lockfile/symlink); bản sao mới install sạch thì KHÔNG gặp — CI (runner mới) không bị ảnh hưởng.

### Đo sau B (commit 9) — tính ngưỡng mới
- Bench plant ×5 lần chạy + vòng kín ×5 (đường bundle), ghi trung vị + phạm vi + min vào §28.
- Ngưỡng mới = **min quan sát (plant, sau A+B) −15%**, làm tròn XUỐNG trăm gần nhất (OQ-326). Ngưỡng vòng kín giữ 1000.
- **Điểm tier C TC-1: nếu trung vị plant sau A+B < 2000 bước/s (dưới band chủ sản phẩm) → DỪNG**, báo cáo vào §28 + OWNER-INBOX, chờ chủ sản phẩm quyết — KHÔNG tự hạ ngưỡng dưới 2000, KHÔNG tự chọn hướng khác (viết lại engine / chấp nhận số thấp hơn).

**Kết quả đo (commit 9, 2026-11-26, đường bundle — cây live @ `8d4a1fc`):**
- plant: [1974, 1840, 2035, 1921, 1941] trung vị **1941** (min **1840**, max 2035). B = 1941/1797 − 1 = **+8,0%** so với tsx sau A (trong quy hoạch +8–14%); A+B cộng dồn so với baseline tsx 1527 = **+27,1%**.
- vòng kín: [985, 984, 973, 1021, 997] trung vị **985** (973–1021); phần plant 0,140–0,164 ms/bước, PLC ~0,78 ms không đổi. Ngưỡng 1000 vẫn FAIL trung vị trong phiên này (xem lưu ý VM).
- **⛔ TC-1 XẢY RA: trung vị plant sau A+B = 1941 < 2000 → DỪNG.** Không làm commit 10 (không hạ ngưỡng), không làm commit 11–12, chờ chủ sản phẩm quyết. Theo công thức OQ-326, ngưỡng sẽ là min 1840 −15% = 1564 → làm tròn xuống trăm = **1500** — con số này CHƯA áp dụng, chỉ ghi để anh quyết (nó dưới band 2000–2500 anh nêu).
- Lưu ý VM (quan trọng khi quyết): số tuyệt đối dao động mạnh giữa phiên — cùng code `24baaec` đo tsx được plant 1932 (parent kiểm 12:52) nhưng chỉ 1527 trong phiên đo commit 7; vòng kín cùng code được 1285 lúc 12:52 nhưng chỉ 899–985 trong phiên này (phần PLC 0,78–0,84 ms so với 0,614 ms lúc đó). Trung vị 1941 chỉ thấp hơn 2000 có 59 bước/s (3%); đo lại vào phiên máy yên có thể qua 2000 — đó là một lựa chọn cho anh, không phải điều implementer tự làm.

### Hạ ngưỡng (commit 10) — chỉ sau khi đo, commit riêng
- `docs/specs/M2-plant-and-io-import-spec.md` §12: `≥ 5 000 bước/giây (≥ 50× realtime)` → `≥ <N> bước/giây (≥ <N×0,01>× realtime)` với N = ngưỡng mới; §14 mục 6 không có số, không đổi. `docs/semantics.md` §22: cập nhật ghi chú ngưỡng (kèm số đo + phạm vi + ngày).
- AMENDMENTS A22: bỏ dấu DRAFT, điền số N + bằng chứng đo (trung vị/phạm vi/min, ngày đo).
- `bench/plant.bench.ts`: `THRESHOLD_STEPS_PER_SEC` → N + sửa comment đầu file (hiện ghi "Ngưỡng (không hạ)"). `bench/baseline.json`: `plantStepsPerSec` + `ranges.plantStepsPerSec` theo 5 lần chạy sau A+B; cập nhật luôn `closedLoopStepsPerSec` + ranges nếu trung vị mới lệch (tránh `check-bench-regression` cảnh báo sai). `scripts/check-bench-regression.mjs`: không đổi (đọc baseline + results).
- OWNER-INBOX D-008: ghi số ngưỡng cuối + số đo vào mục quyết định (ghi lại, không quyết mới).

### Commit 11–12 (= commit 7–8 cũ của §27, đổi số để nối tiếp — tham chiếu, không plan lại)
- Commit 11: server tối thiểu + `PlantFaultPanel` + e2e parity (OQ-308/318, §27 mục 8). **Tiêu chí gate thêm:** hash demo A–D sau A phải GIỐNG HỆT commit 2 — lệch là hồi quy hành vi, DỪNG.
- Commit 12: docs §23 hoàn thiện (`docs/semantics.md`).

### Điểm quyết định tier C (tóm tắt)
- **TC-1 (sau đo commit 9):** trung vị plant sau A+B < 2000 → DỪNG, chờ owner. (Đã nêu ở "Đo sau B".)
- **TC-2 (bất cứ lúc nào sau A):** golden case / determinism / hash demo A–D lệch → DỪNG, điều tra nguyên nhân gốc; **KHÔNG sửa golden cho xanh** (SOUL.md §9). Nếu lệch do A làm tròn khác (vd `Math.fround` ở ranh giới) thì báo cáo đúng bản chất, owner quyết.
- **TC-3 (nếu B tắc):** bundle không chạy được sau 3 lần sửa (yaml/ROOT/esbuild) → fallback: giữ bench tsx, đo A-only, ngưỡng theo số A-only, báo owner quyết (B chỉ là đo, không phải tốc độ thật — không được để B chặn P2.4).

### Gate + PR
- Gate đầy đủ theo AGENTS.md §9: lint, typecheck, depcheck, test, `review:cheats`, diagnostics/equipment `--check`, build 3/3, e2e, bench plant ×5 + bench vòng kín ×5, demo A–D qua CLI. **Lưu ý:** giữa commit 6–9, `pnpm bench` vẫn exit 1 do ngưỡng cũ 5000 — trạng thái này đã có từ P2.3, KHÔNG phải hồi quy; gate các commit đó dùng số đo trung vị so với baseline, không dùng exit code. Chỉ sau commit 10 bench mới xanh trở lại.
- Parent kiểm gate độc lập trên bản sao sạch (`~/.cache/vcs-*`, `pnpm install --frozen-lockfile`) trước khi báo xong; upload qua cloud browser, mở PR vào develop, chờ CI xanh, merge (merge commit, không squash, không xóa nhánh); xác minh merge qua GitHub MCP read.

### File (mới/sửa)
| File | Nội dung |
|---|---|
| `packages/plant/src/registry.ts` + `registry.test.ts` | StepCtx slot số, `step(ctx, slots)`, brand types, StepCtx giả |
| `packages/plant/src/engine.ts` (+ `.test.ts`) | Bảng slot ở init, ctx số, obs/source/fault theo mảng, reverse map lỗi |
| `packages/plant/src/faults.ts` | API fault theo chỉ số (giữ API theo tên cho đường lạnh) |
| `packages/plant/src/models/*.ts` (9 model) | Viết lại dùng slot; `conveyor_simple.ts` proxyCtx forward slots |
| `scripts/build-bench-bundle.mjs` (mới) | Bundle bench bằng esbuild (yaml external) |
| `bench/run-all-benches.mjs` | Dual path: plant + closedloop qua node+bundle, còn lại tsx; truyền `VCS_REPO_ROOT` |
| `bench/plant.bench.ts` + `bench/closedloop.bench.ts` | ROOT ưu tiên env `VCS_REPO_ROOT`; plant: ngưỡng mới ở commit 10 |
| `package.json` + `pnpm-lock.yaml` | Root devDep `yaml@2.9.1` (cho bundle resolve) |
| `.gitignore` | Thêm `bench/dist/` |
| `bench/baseline.json` | Chỉ commit 10: số sau A+B + ranges |
| `docs/specs/M2-plant-and-io-import-spec.md` §12 + `docs/semantics.md` §22 | Chỉ commit 10: ngưỡng mới + ghi chú đo |
| `docs/STATE.md` (§28), `docs/open-questions.md` (OQ-309 đảo + OQ-320…326), `docs/OWNER-INBOX.md` (D-008 đã quyết), `docs/AMENDMENTS.md` (A21 + A22 DRAFT) | Plan này |
| Commit 11–12: xem §27 mục 8 (server/UI + docs §23) | Tham chiếu, không plan lại |

### OQ mới (OQ-320…326) + tier C còn mở
- OQ-320…326: xem `docs/open-questions.md` (bảng slot ở init; chữ ký `step(ctx, slots)`; brand types; yaml root devDep; bench nào bundle; ROOT qua env; công thức ngưỡng).
- Tier C còn mở: TC-1 (A+B < 2000), TC-2 (golden lệch sau A), TC-3 (B tắc) — cả ba đều DỪNG + báo owner, implementer không tự quyết.
- OQ cũ còn mở liên quan: OQ-301/302/303 (tier B); OQ-308/318 ☑ đóng ở commit 11 (xem "Kết quả commit 11").

### Kết quả commit 10 — hạ ngưỡng plant §12 xuống 1500 (2026-11-26)
- **TC-1 KHÔNG tái hiện (parent đo lại độc lập, bản sao sạch `~/.cache/vcs-tc1pv`, HEAD `d64ebfc`, cài thật):** plant bundle ×5 [2061, 2032, 2131, 2036, 1825] trung vị **2036** (phạm vi 1825–2131) ≥ 2000; vòng kín bundle ×3 [975, 963, 931] trung vị **963** < 1000 (cùng hiện tượng máy chậm như phiên implementer — PLC không đổi từ lúc PASS 1285; đo lại ở parent gate).
- **Quyết định owner 2026-11-26 15:09 +07: (a) chấp nhận ngưỡng 1500, làm tiếp commit 10–12.** Công thức OQ-326 cho 1500 ở cả hai bộ dữ liệu (implementer min 1840 −15% = 1564 → 1500; parent min 1825 −15% = 1551 → 1500).
- Thay đổi: M2 §12 `≥ 5 000` → `≥ 1 500 bước/giây (≥ 15× realtime)`; AMENDMENTS A22 chốt ĐÃ QUYẾT với N=1500 + bằng chứng đo; `bench/plant.bench.ts` `THRESHOLD_STEPS_PER_SEC = 1500` + sửa comment đầu file; `bench/baseline.json` plant 1941 (phạm vi 1840–2035) + closedLoop 985 (phạm vi 973–1021) + ghi chú; `docs/semantics.md` §22 ghi chú ngưỡng; OQ-326 ☑ đóng. Ngưỡng vòng kín 1000 KHÔNG đổi.

### Kết quả commit 11 — server tối thiểu + PlantFaultPanel + e2e parity (2026-11-26)
- Server: `plant.fault.inject` / `.clear` / `.preset` (thêm preset — xem Lệch §27) qua WS, validate schema, lỗi → WS error kèm mã PL; `GET /api/plant` (equipment + faults + observables + faultDefs/presets); `GET /api/sim/hash` (`TraceHasher` subscribe khi dựng sim, `reset()` sau `resetAll()`). Web: `ws-client` thêm 3 method + 1 test; i18n `plant.*` (vi/en); `PlantFaultPanel` mới (poll `/api/plant` 1 s + refresh 300 ms sau thao tác; inject/preset gửi `when {at:'time', timeMs: simTimeMs}`) trong tab PLC Workspace sau Watch; `App` wiring. E2e mới `apps/web/e2e/plant-closedloop.spec.ts` (4 test A–D, xem Lệch §27 về parity ngữ nghĩa + temp-copy + driver).
- Test mới 13 (sim-service 6 + ws 6 + ws-client 1), tổng **2440/2440 (103 file)**. Gate cây live: lint 0, typecheck 0, depcheck 0 (161 modules, 368 deps), test 2440/2440, cheats SẠCH (253 file), diagnostics khớp, equipment khớp (9 model), build 3/3, e2e toàn suite **15 passed + 1 skipped** (2.2m), bench tất cả PASS — plant **2706 bước/s** (≥ 1500), vòng kín **1373 bước/s** (≥ 1000, xanh trở lại sau 963–985 ở các phiên máy chậm), tagdb 4/4, orchestrator 497 479, softplc 1676 scans/s. Golden **78/78**; hash demo A–D giống hệt commit 2 (`ce95b887…` / `f3c6a4ee…` / `f3c6a4ee…` / `7d337ac0…`) — **TC-2 clear**.
- OQ-308/318 ☑ đóng (bằng chứng: sim-service/ws/ws-client test + e2e A–D + hash CLI == golden). Lệch so với plan: xem §27 "Lệch so với plan" (preset thêm; parity ngữ nghĩa thay cho hash-parity; clear atMs tường minh; applyPreset kèm PL-E001; chi tiết driver e2e).

### Kết quả commit 12 — docs §23 hoàn thiện (2026-11-26)
- `docs/semantics.md` §23: bỏ "KHUNG", ghi VERIFIED với số cuối P2.4 (bench vòng kín 1373 ≥ 1000, plant 2706 vs ngưỡng 1500, A+B +27,1%, server/UI parity, phát hiện hash UI vs CLI) + quy tắc clear WS (atMs tường minh = simTime orchestrator). OQ-305…319 tất cả đã đóng (308/318 ở commit 11). Không đổi code; chỉ docs (STATE §28 + §27 "Lệch" đã ghi ở commit 11).

### Kết quả commit 13 — ci.yml: rebase lên gói A của develop (2026-11-26, parent fix trước PR)
- Nhánh P2.4 tách từ `ed3cae2` (tip P2.3) trước khi PR #33 (gói A, `e06cfaa`) merge vào develop — nên `ci.yml` trên nhánh vẫn là bản trước gói A. Đẩy nguyên lên PR sẽ ghi đè, mất gói A (push chỉ develop/main, cancel-in-progress, test Windows có điều kiện, nightly chỉ bench).
- Sửa: lấy `ci.yml` của develop (SHA `f14a2b03`, kiểm qua GitHub MCP read với `ref: develop`) + giữ đúng 3 dòng P2.4 thêm ở commit 3 (`if: always()` + comment cho bước regression). Diff với develop chỉ còn đúng 3 dòng đó; YAML parse OK. Không đổi code; gate đã kiểm ở `fcec7fe` vẫn nguyên (code giống hệt).

---

## 29. P2.5 — đọc CSV/XLSX + mapping + transform (plan, 2026-11-26)

**Prompt (M2 §13, phase P2.5 — nguyên văn):**
```
Theo 8.1–8.4, cài đọc CSV/XLSX (exceljs), sniff, dò header, gợi ý mapping bằng từ điển synonym vi/en/de, transform, lưu/đọc `import-profile.yaml`. Viết fixture generator `scripts/gen-io-fixture.ts` trước (mục 11.3) và dùng nó làm dữ liệu test.
```
**Nhánh:** `m2/p2.5-io-import` (từ `c1af53e`, nội dung = develop sau PR #35).
**Trạng thái:** ☑ plan → ☑ implement (commit 1–6 + fix perf read-xlsx + commit 7 docs) → ☑ gate (implementer, xem "Kết quả commit 7") → ☐ PR → ☐ merge.

### Đọc
- AGENTS.md (luật, gate, tier A/B/C, §3 đồ thị phụ thuộc, §5 dep mới, §8 dữ liệu); docs/agent/SOUL.md; M2 spec §2 (cấu trúc package + `importers` phụ thuộc `schemas` + `plant/registry`; CSV bằng `papaparse` hoặc tự viết RFC 4180; XLSX bằng `exceljs`), §4.3–4.4 (`naming.yaml` + `import-profile.yaml`), §8.1–8.4 (pipeline, đọc file, header/mapping, transform), §11.3 (fixture 300 tín hiệu + nghiệm thu thống kê), §12 (import ≤ 10 s — đã validate + suggest, tức P2.6/P2.7), §13 (kế hoạch ngày 9–10 + prompt P2.5), §14 (nghiệm thu M2 mục 4–5), §15 (mặc định: exceljs, server/Node), §16 (việc owner — X-003); AMENDMENTS (A8 diagnostic, A20 gói A, E8 dữ liệu thật); STATE §27–28 (P2.4 — điểm xuất phát + tiền lệ OQ-319 ScenarioError, OQ-323 yaml root devDep); OWNER-INBOX (D-003/X-003 — chỉ chặn P2.7).
- Đã kiểm code thật (không suy đoán): `packages/schemas/src/import-profile.ts` (P2.1, chỉ có `columns {tagName, address, type?, comment?, unit?}` + `strip` + `naming` — CHƯA có `mapping/transforms/rules/headerRow` của §4.4; chỉ dùng trong `equipment.test.ts` + export ở `index.ts`, không consumer khác); `packages/schemas/src/tags.ts` (`TagDef.signal {engMin...}`, `origin {file, sheet, row}`, `provenance: 'import' | 'manual'` — đã có sẵn cho truy vết nguồn §8.7); `packages/schemas/src/diagnostics-catalog.ts` (`PRJ/SCL/LAD/PL_CATALOG`; `gen-diagnostics.ts` quét mã trong source, fail nếu mã chưa đăng ký); `.dependency-cruiser.cjs` (rule `importers-deps`: importers chỉ được import `{schemas, plant, importers}`); `vitest.config.ts` (ngưỡng lines theo glob: kernel/schemas/runtime-iec/vendor-siemens/plant = 85, project = 80); `scripts/gen-diagnostics.ts` (script root import `@vcs/schemas` bằng tên package — tiền lệ cho `gen-io-fixture.ts`); `package.json` scripts (`docs:diagnostics` chạy `tsx scripts/...`); `packages/plant/src/registry.ts` (`RoleDef {role, kind, dataType, synonyms, descKeywords}`, `ModelRegistry`, `deriveModel`; `conveyor_simple` kế thừa 6 role `motor_dol` + 2 role riêng); `.gitignore` (chỉ `fixtures-real/` bị ignore — `fixtures/` commit được).
- Đã kiểm phiên bản thật (npm, 2026-11-26): `exceljs` latest **4.4.0** (release 2023-10-19 — hơn 14 ngày, thỏa AGENTS §5); `papaparse` latest **5.7.1** (release 2026-11-11 — 15 ngày trước ngày plan, vừa qua ngưỡng 14 ngày; xem OQ-327).
- Điểm xuất phát P2.4 (đã merge PR #35 `0c4308f`, 2026-11-26 17:15 +07): test **2440/2440 (103 file)**, diagnostics **58 mã**, e2e 15+1, plant 2572 ≥ 1500, vòng kín 1351 ≥ 1000. Chưa có package `importers`; chưa có `exceljs`/`papaparse` trong `package.json`/`pnpm-lock.yaml`. OQ-301/302/303, OQ-320…325 vẫn mở (tier B, không liên quan P2.5).

### Tóm tắt hiểu biết (≤ 8 dòng)
1. P2.5 = 2 việc trong 1 phase: (a) **fixture generator TRƯỚC** (`scripts/gen-io-fixture.ts`, §11.3: 300 tín hiệu + `expected.yaml` + bản CSV) — fixture là ground truth cho P2.5/P2.6/P2.7; (b) **importer đọc + mapping** (§8.1–8.4): CSV/XLSX → sniff → header detect → gợi ý mapping → transform → profile. Mọi bước là **hàm thuần** (input → output + diagnostics), chạy được trong CLI/test không cần UI.
2. Không làm ở P2.5: chuẩn hóa địa chỉ + validate mã IO-* + diff/commit (§8.5–8.8 → P2.6), auto-suggest (§9 → P2.7, cần X-003), UI wizard (§10 → P2.8). CLI `vcs import-io` ở P2.5 chỉ preview + mapping (không `--commit`/`--report` — P2.6).
3. Nền đã sẵn: `import-profile.ts` (P2.1, cần mở rộng lên hình §4.4), `TagDef.origin/provenance` (truy vết nguồn đã có), `plant/registry` (role + synonym là nguồn sự thật cho fixture + mapping), rule `importers-deps` đã khai (importers ← schemas, plant).
4. Rủi ro lớn nhất không phải thuật toán mà là **fixture**: §11.3 nói "≈ 300 tín hiệu" nhưng tín hiệu suy từ role của 50 thiết bị chỉ có **177** (đếm tay từ registry, xem OQ-329) — phải thêm ~123 tín hiệu "thêm" có chủ đích, nếu không P2.7 không có đủ dữ liệu đạt ngưỡng 90%/95%.
5. Hai dependency đều do spec chỉ định (§2/§15): `exceljs` (XLSX) + `papaparse` (CSV, hoặc tự viết RFC 4180) — không phải quyết định kiến trúc mới, chỉ cần pin đúng version + kiểm tuổi ≥ 14 ngày (AGENTS §5).
6. Không có mã Diagnostic mới ở P2.5: lỗi tầng đọc là `ImportReadError` + exit CLI 2 (tiền lệ OQ-319 ScenarioError); bộ mã IO-* đăng ký ở P2.6 cùng validate.
7. X-003 (I/O list thật) **không chặn P2.5** — chỉ chặn P2.7; fixture tổng hợp là dữ liệu làm việc, giới hạn ghi rõ (E8).

### Phạm vi
**Làm:**
- `scripts/gen-io-fixture.ts` + `fixtures/io-list-300.xlsx` + `fixtures/io-list-300.csv` + `fixtures/expected.yaml` (§11.3, viết TRƯỚC, commit 1).
- Package mới `@vcs/importers`: `src/io-list/{read-csv, read-xlsx, sniff, header-detect, mapping, transform}.ts` + `index.ts` (§8.1–8.4); `vitest` threshold lines 85 (theo tiền lệ OQ-251 cho plant).
- Mở rộng `packages/schemas/src/import-profile.ts` lên hình §4.4 (`mapping/transforms/rules/headerRow/firstDataRow/fillDownColumns/encoding/delimiter/defaults/addressDerive`) + test schemas tương ứng.
- CLI `vcs import-io <file> [--sheet X] [--profile <yaml>]` — preview 50 dòng + mapping JSON, exit 0/2 (chưa `--commit`/`--report`).
- Perf smoke: đọc + mapping file XLSX 20 000 dòng, đo số, ghi STATE (chưa ngưỡng — §12 ≤ 10 s là cả validate + suggest, tức P2.6/P2.7).
**Không làm (ghi lại, không code):** chuẩn hóa địa chỉ (§8.5), chuẩn hóa tên tag (§8.6), validate mã IO-* (§8.7), diff/commit (§8.8), auto-suggest (§9), UI wizard/tag manager (§10), endpoint server cho upload (P2.8/server sau). Đề xuất ngoài phạm vi → ghi mục này, không làm.

### Thiết kế
- **Layout (M2 §2):** `packages/importers/src/io-list/` — `read-csv.ts` (papaparse), `read-xlsx.ts` (exceljs), `sniff.ts` (encoding/delimiter), `header-detect.ts`, `mapping.ts` (synonym + content sniffing), `transform.ts`; `src/index.ts` export API thuần. Dep: `schemas` (profile/tag types), `plant/registry` (chỉ đọc role/synonym — KHÔNG import engine), `importers` nội bộ. Cấm import `project/kernel/runtime-iec` (rule `importers-deps` đã ép).
- **Kiểu dữ liệu (thuần, zod ở biên):** `RawGrid { sheets?: SheetInfo[]; headers: string[]; rows: CellValue[][]; origin: {file, sheet} }` (cell = `string | number | boolean | null`); `SniffResult { encoding, delimiter?, confidence, reason }`; `HeaderGuess { headerRow, firstDataRow, matches: number }`; `MappingSuggestion { field, column, confidence, reason }[]`; `TransformResult { rows, changed: {row, field, op, from, to}[] }` (ghi lại bước nào đổi giá trị, §8.4); `NormalizedSignal` ánh xạ thẳng sang field `TagDef` (`tag/description/signalType/address/controller/engMin/engMax/unit/equipment/polarity` + `origin {file, sheet, row}`).
- **read-csv (papaparse 5.7.1, pin exact):** parse toàn file (không stream ở P2.5 — 20 000 dòng vừa bộ nhớ; streaming ở server là P2.6+ nếu đo thấy cần); hỗ trợ dấu nháy kép + xuống dòng trong ô (papaparse RFC 4180); delimiter lấy từ `sniff` (không để papaparse tự đoán — cần số liệu nhất quán để test).
- **sniff:** encoding — đọc BOM: UTF-8 BOM → utf-8; UTF-16 LE/BE BOM → thử UTF-16; không BOM → thử UTF-8 strict, lỗi → Windows-1252 (TextDecoder có sẵn các label này, không dep mới); delimiter — với mỗi ứng viên `, ; \t |`, đếm số cột trên 20 dòng đầu, chọn ứng viên có phương sai số cột nhỏ nhất + số cột > 1 (tính tay ví dụ ở dưới).
- **read-xlsx (exceljs 4.4.0, pin exact):** `listSheets()` kèm số dòng/cột; `readSheet(name)` — ô công thức lấy **giá trị cache** (`cell.value` là `{formula, result}` → lấy `result`); merged dọc: điền xuống theo `fillDownColumns` (mặc định bật cho cột `station/area` nếu phát hiện merge dọc — OQ-335); bỏ qua dòng ẩn mặc định, cột ẩn giữ lại mặc định (OQ-336). Spike-check API exceljs ở đầu commit 3 (TC-1 nếu không được).
- **header-detect:** quét 30 dòng đầu; chuẩn hóa tên ô (NFD → bỏ dấu vi, lowercase, bỏ ký tự không chữ/số); đếm khớp từ điển synonym §8.3; chọn dòng có số khớp cao nhất, yêu cầu ≥ 3 khớp, hòa → dòng đầu tiên; `firstDataRow` mặc định = dòng không trống đầu tiên sau header (OQ-337); người dùng chỉnh được `headerRow/firstDataRow` qua profile.
- **mapping:** từ điển synonym §8.3 encode thành const map trong `mapping.ts` (nguồn sự thật = bảng spec, không bịa thêm cột); mỗi field gợi ý 1 cột tốt nhất + `confidence` (khớp chính xác synonym = cao; khớp content-sniff = trung bình) + `reason` (nêu rõ vì sao: tên cột hay nội dung); content sniffing: cột > 70% giá trị khớp regex địa chỉ → `address`; tập {DI,DO,AI,AO,...} → `signalType`; cột số ≥ 70% giá trị trong [0,100] hoặc [4,20] → ứng viên range (OQ-334). Trả về `{field, column, confidence, reason}[]`; cột không gợi ý được → để trống, UI/CLI báo rõ (không đoán im lặng).
- **transform (§8.4):** các op `replace{pattern,with}`, `upper`, `lower`, `trim`, `prefix`, `suffix`, `map{table}`, `split{pattern,into:[field,field]}`, `concat`, `default` — áp theo thứ tự khai báo trong profile; `split`/`concat` được phép sinh/tách field; mỗi lần đổi giá trị ghi vào `changed[]` để xem trước. Transform chạy SAU mapping, TRƯỚC normalize (normalize là P2.6 — transform không tự chuẩn hóa địa chỉ/tag, chỉ đổi chuỗi theo profile).
- **profile (§4.4 + §8.3):** mở rộng `import-profile.ts` — `mapping` (canonical field → tên cột hoặc chỉ số A,B..), `transforms[]`, `rules` (mức độ, dùng ở P2.6 nhưng khai schema từ P2.5), `headerRow/firstDataRow/lastDataRow`, `skipRowsWhen`, `fillDownColumns`, `encoding/delimiter` (`auto` | cụ thể), `defaults`, `addressDerive` (khai schema, dùng ở P2.6). Lưu/đọc `import-profile.yaml` (zod parse, lỗi → diagnostic thường, không mã mới); khớp profile theo tên sheet + bộ header (OQ-333). `columns/strip` cũ: chỉ dùng trong test schemas, không consumer khác → thay bằng `mapping`, cập nhật test (ghi rõ lý do: hình §4.4 là nguồn sự thật, không phải sửa test để xanh — OQ-332).
- **Fixture generator (`scripts/gen-io-fixture.ts`, chạy `tsx`, script `gen:io-fixture`):** hàm thuần `generateIoFixture({seed, dirty})` + phần CLI ghi file. Nguồn sự thật: `defaultRegistry` của `@vcs/plant` (roles/synonyms từng model) + `exceljs` (ghi xlsx) + `yaml` (ghi expected.yaml — đã là root devDep). Seed cố định (mặc định 20261126) → sinh lại cho cùng nội dung parse được (OQ-330). Thiết bị đúng §11.3: 8 `motor_dol`, 4 `motor_vfd`, 6 `valve_onoff`, 3 `valve_ctrl`, 14 `analog_sensor`, 10 `switch_di`, 3 `silo_bin`, 2 `conveyor_simple` (tổng 50 thiết bị). Tín hiệu: 177 tín hiệu suy từ role (đếm tay: 48+32+30+15+14+10+12+16 — xem OQ-329) + ~123 tín hiệu thêm thực tế theo bảng riêng từng model trong generator (vd motor: AI nhiệt độ, AI dòng, DI local/remote) với ground-truth `role: null` → tổng **đúng 300** (assert trong generator + test). Làm bẩn (số lượng chính xác, ghi vào expected.yaml): header ở dòng 6 + tiêu đề phụ phía trên; cột `station` merge dọc; địa chỉ lẫn `I0.0`/`E0.0`/`%I0.0`/`PEW64`; 15 dòng (~5%) thiếu `signalType`; 9 dòng (~3%) sai chính tả hậu tố (`RUN_FBK`, `RUNNING`, `RUN_ST`); 6 dòng (~2%) trùng tag; 6 dòng (~2%) trùng/chồng địa chỉ; mô tả lẫn vi/en/de; 1 sheet phụ không liên quan. `expected.yaml`: mỗi tín hiệu `{tag, equipment, role|null, model, address, signalType, row}` + danh sách dòng bẩn có chủ đích (để P2.6 assert phát hiện). Bản CSV: cùng dữ liệu, delimiter `;`, Windows-1252 (kèm ký tự có dấu), cùng chỉ số dòng bẩn nếu có thể (OQ-338). Perf: `generateIoFixture({signalCount: 20000})` dùng cho smoke test (ghi file tạm, không commit).
- **CLI (`apps/cli/src/commands/import-io.ts`, commander, theo mẫu `run.ts`):** `vcs import-io <file> [--sheet X] [--profile <yaml>]` → đọc + sniff + header + mapping + transform, in preview 50 dòng + mapping JSON; lỗi đọc → `ImportReadError` message + exit 2; file không có header đạt ≥ 3 khớp → exit 2 kèm gợi ý chỉnh `headerRow`. Chưa `--commit`/`--report` (P2.6). `apps/cli/package.json` thêm `@vcs/importers: workspace:*` + sinh lại lockfile bằng `pnpm install` thật (tiền lệ P0.2/OQ-012: không symlink tay).
- **Dependency:** `exceljs@4.4.0` = dependency của `@vcs/importers` + root devDependency (script `gen-io-fixture.ts` chạy bằng tsx từ root — tsx resolve từ root, tiền lệ OQ-323 `yaml` root devDep); `papaparse@5.7.1` = dependency của `@vcs/importers`. Cả hai pin exact, lockfile commit cùng. Không ADR (spec chỉ định + tuổi ≥ 14 ngày — OQ-327/328).

### Bảng tính tay (sniff / header / transform — kiểm bằng test, không sao chép từ implementation)
- **Ví dụ 1 — sniff delimiter (3 dòng đầu của CSV mẫu):** dòng `Tag;Type;Address` / `M01_RUN;DI;I0.0` / `M01_STOP;DI;I0.1`. Ứng viên `;` → số cột [3,3,3] (phương sai 0, > 1) → chọn. Ứng viên `,` → [1,1,1] (1 cột — loại vì không tách được). Ứng viên `\t` → [1,1,1] (loại). Ứng viên `|` → [1,1,1] (loại). Kết luận: delimiter `;`, confidence cao. Trường hợp hòa (vd 1 cột cho mọi ứng viên) → `SniffResult` báo không xác định được + gợi ý người dùng chọn (không đoán im lặng).
- **Ví dụ 2 — header detect (fixture):** dòng 1–5 là tiêu đề phụ (mỗi dòng ≤ 2 ô có chữ, khớp synonym 0–1); dòng 6: `Tag Name | Description | Type | Address | PLC | Range Lo | Range Hi | Unit | Equipment` → khớp: `tag` (Tag Name), `description` (Description), `signalType` (Type), `address` (Address), `controller` (PLC), `engMin` (Range Lo), `engMax` (Range Hi), `unit` (Unit), `equipment` (Equipment) = **9 khớp ≥ 3** → `headerRow = 6`, `firstDataRow = 7` (dòng 7 là dòng dữ liệu đầu, không trống).
- **Ví dụ 3 — transform chain:** profile `[{field: tag, op: replace, pattern: "\\s+", with: "_"}, {field: tag, op: upper}, {field: signalType, op: map, table: {"DE": DI, "DA": DO, "AE": AI, "AA": AO}}]`. Input `tag = "M01 RUN FB"`, `signalType = "DE"` → bước 1: `"M01_RUN_FB"` (đổi, ghi `changed`); bước 2: `"M01_RUN_FB"` (không đổi — đã hoa, không ghi `changed`); bước 3: `signalType = "DI"` (đổi, ghi `changed`). Output: `tag = "M01_RUN_FB"`, `signalType = "DI"`, `changed` có 2 mục.
- **Ví dụ 4 — content sniffing thắng tên cột:** cột header `"Kanal"` (không có trong từ điển synonym) chứa `I0.0, I0.1, Q0.0, %I0.2, E0.3` → 5/5 = 100% > 70% khớp regex địa chỉ → gợi ý `address`, confidence trung bình, reason `"5/5 giá trị khớp mẫu địa chỉ"`. Ngược lại cột header `"Type"` chứa `DI, DO, AI` → gợi ý `signalType` bằng cả tên cột lẫn nội dung, confidence cao.
- **Ví dụ 5 — đếm tín hiệu fixture (tính tay từ registry):** motor_dol 6 role × 8 = 48; motor_vfd 8 × 4 = 32; valve_onoff 5 × 6 = 30; valve_ctrl 5 × 3 = 15; analog_sensor 1 × 14 = 14; switch_di 1 × 10 = 10; silo_bin 4 × 3 = 12; conveyor_simple (6 kế thừa + zeroSpeed + pullCord = 8) × 2 = 16. Tổng role = **177**. Cần thêm 300 − 177 = **123** tín hiệu thêm (role null) để đạt đúng 300.

### Mơ hồ (phân loại)
**Tier A (tự quyết):** layout file theo M2 §2 (`io-list/`); tên hàm/API thuần (`readCsv/readXlsx/sniffEncoding/sniffDelimiter/detectHeader/suggestMapping/applyTransforms/loadProfile/saveProfile`); thứ tự commit (fixture → scaffold+csv/sniff → xlsx → header/mapping/profile → transform → CLI → docs); test dùng fixture sinh ra + bảng case `it.each` cho synonym/transform; `NormalizedSignal` ánh xạ thẳng field `TagDef`.
**Tier B (mặc định + ghi OQ):** OQ-327 (papaparse 5.7.1), OQ-328 (exceljs 4.4.0 + root devDep), OQ-329 (fixture 177 + 123 tín hiệu thêm), OQ-330 (định nghĩa tính định fixture), OQ-331 (lỗi đọc không mã Diagnostic mới), OQ-332 (mở rộng import-profile.ts, bỏ `columns`), OQ-333 (khớp profile theo sheet + header), OQ-334 (ngưỡng content-sniff range), OQ-335 (merged fill-down), OQ-336 (dòng/cột ẩn), OQ-337 (firstDataRow), OQ-338 (dòng bẩn trong expected.yaml + CSV), OQ-339 (CLI P2.5 chỉ preview+mapping), OQ-340 (perf smoke chưa ngưỡng).
**Tier C (dừng phần bị chặn, làm tiếp phần còn lại):**
- **TC-1:** exceljs không đọc được merged cell / dòng ẩn / giá trị cache của công thức như §8.2 yêu cầu sau khi spike-check ở đầu commit 3 → DỪNG phần xlsx, báo owner (đổi lib xlsx là quyết định kiến trúc); phần CSV + fixture + header/mapping (dùng dữ liệu CSV) vẫn làm tiếp.
- **TC-2:** phát hiện mâu thuẫn trong spec (vd bảng synonym §8.3 xung đột hình profile §4.4) → ghi SCR vào open-questions + OWNER-INBOX mục S, tiếp tục theo spec hiện hành cho tới khi owner quyết.
- **Không phải tier C:** X-003 (chỉ chặn P2.7); papaparse không hợp → dùng hand-roll RFC 4180 (phương án spec đã nêu, tier B); OQ-329 nếu owner không đồng ý tín hiệu thêm → fixture vẫn làm được với 177 tín hiệu + ghi chú (số 300 là mục tiêu, không phải chặn kỹ thuật) — nhưng ngưỡng §11.3 cho P2.7 sẽ phải SCR sau.

### Test target + gate
- **Test mới ≥ 60** (tổng repo → ~2500): fixture ~8 (số lượng thiết bị/tín hiệu đúng, dirty có đủ, CSV khớp, sinh lại cho cùng nội dung parse được, perf 20k smoke 1); CSV ~12 (encoding UTF-8/BOM/1252/UTF-16 BOM, delimiter 4 loại, nháy kép + xuống dòng trong ô, lỗi file không đọc được); XLSX ~10 (liệt kê sheet, chọn sheet, formula cache, merge fill-down, dòng ẩn, cột ẩn, sheet phụ bị bỏ qua); sniff ~8; header ~6 (fixture row 6, hòa, < 3 khớp → lỗi, override); mapping ~15 (mỗi field canonical ≥ 1, chuẩn hóa NFD/bỏ dấu, content sniffing 3 loại, confidence/reason có mặt, cột không gợi ý được để trống); transform ~12 (mỗi op §8.4 ≥ 1, thứ tự, `changed[]`, split/concat); profile ~6 (save/load round-trip, khớp sheet+header, sai khớp → gợi ý lại, zod từ chối sai hình); CLI ~4 (preview 50 dòng, mapping JSON, exit 2 khi không đọc được/không tìm header).
- **Property test:** delimiter sniff ổn định khi xáo trộn thứ tự 20 dòng đầu; transform `trim` idempotent; mapping không đổi khi đổi thứ tự cột (trừ khi trùng tên cột — ghi rõ).
- **Coverage:** thêm `'packages/importers/src/**': { lines: 85 }` vào `vitest.config.ts` (tiền lệ OQ-251: package mới bằng kernel/schemas).
- **Gate:** `lint && typecheck && depcheck && test && review:cheats` (+ `docs:diagnostics --check` — không mã mới, phải giữ xanh; + `build`). **Không** e2e (không UI ở P2.5). Bench smoke: đọc + mapping XLSX 20 000 dòng, ghi số vào STATE, không ngưỡng ở P2.5. Cùng gate hỏng 3 lần → dừng, báo nguyên nhân + đề xuất thu hẹp (AGENTS §9.5).
- **Không sửa:** golden/threshold hiện có; `docs/diagnostics.md` (không mã mới); hành vi package khác (trừ mở rộng `import-profile.ts` đã nêu + `apps/cli` thêm command).

### Rủi ro top-3
1. **exceljs khác kỳ vọng** (merged/hidden/formula cache): giảm thiểu — spike-check API ở đầu commit 3 bằng fixture thật (file xlsx nhỏ tự sinh), TC-1 nếu chặn; không tự viết parser xlsx (đó là quyết định kiến trúc).
2. **papaparse 5.7.1 vừa qua ngưỡng 14 ngày (15 ngày):** giảm thiểu — pin 5.7.1, không đuổi latest khi triển khai; nếu API streaming/không khớp thì hand-roll RFC 4180 (phương án spec, tier B, không cần owner).
3. **Fixture sai ground truth → P2.6/P2.7 test trên dữ liệu sai:** giảm thiểu — `expected.yaml` là file review được (YAML, commit cùng); generator assert số lượng thiết bị/tín hiệu/dòng bẩn; plan commit này ghi rõ số đếm tay (177 + 123) để reviewer kiểm; khi P2.7 chạy thống kê, số lệch > 5% so với kỳ vọng → dừng kiểm tra fixture trước khi nghi ngờ thuật toán suggest.

### Kết quả triển khai
*(Implementer điền sau mỗi commit — theo mẫu §27/§28: gate số, lệch so với plan, OQ đóng.)*

#### Kết quả commit 1 — fixture generator + fixtures/io-list-300 (2026-11-26)
- Mới: `scripts/gen-io-fixture.ts` (hàm thuần `generateIoFixture()` + `writeIoFixture()` + CLI `--out/--seed`, script `gen:io-fixture`), `tests/gen-io-fixture.test.ts` (11 test), `fixtures/io-list-300.xlsx` (21 017 B) + `io-list-300.csv` (19 134 B) + `expected.yaml` (46 330 B). Sửa: root `package.json` (`exceljs@4.4.0` devDep + script) + `pnpm-lock.yaml`.
- Số đếm tay đã kiểm bằng registry thật (không tin plan mù): role/device 48+32+30+15+14+10+12+16 = **177**; tín hiệu thêm 32+12+12+6+14+20+9+18 = **123**; tổng **300** (assert trong generator). Dòng bẩn 15+9+6+6 = 36, tập rời nhau. Header dòng 6, merge station `A7:A163` + `A164:A306`, sheet phụ `Cover`.
- Test mới 11/11 (file test riêng): số lượng/model, mẫu tag §4.3, dòng bẩn từng loại, trùng tag/địa chỉ thật, mô tả 3 thứ tiếng, tính định (sinh lại deep-equal + ghi lại parse-giống hệt), smoke `generateIoFixture({signalCount: 20000})` ≈ **22 ms** (in-memory, VM này). Typecheck 0, lint 0 (2 file mới).
- Lệch so với plan (ghi rõ, không sửa plan):
  1. `pnpm add -D -w exceljs@4.4.0` kết thúc bằng EPERM chown quen thuộc: lockfile + node_modules đã áp nhưng `package.json` KHÔNG được cập nhật → thêm `exceljs 4.4.0` vào `package.json` bằng tay + `pnpm install --frozen-lockfile` EXIT=0 để kiểm tính nhất quán.
  2. Chế độ `signalCount`: vòng lặp thêm cả thiết bị nên vượt 20000 (đo được 20002) → cắt đúng `signalCount`, chỉ giữ thiết bị còn ≥ 1 tín hiệu (test bắt được, sửa code, không sửa test).
  3. CSV Windows-1252 không chứa được ký tự tiếng Việt có dấu (ả/ộ/đ ngoài latin1) → mô tả vi trong CSV bỏ dấu (NFD + đ→d), mô tả de giữ ü/ö/ß; XLSX giữ nguyên dấu. `expected.yaml` không chứa description nên ground truth không đổi. Fail-fast nếu ký tự nào vượt latin1.
  4. `RUN_FBK`/`RUNNING`/`RUN_ST` (§11.3 gọi là "sai chính tả") nhưng cả ba đều có trong synonyms của role `runFb` trong registry → fixture coi là hậu tố không chuẩn (không dùng synonym đầu `RUN_FB`); ground truth role vẫn `runFb`.
  5. `main()` chỉ chạy khi file là entry point (guard `import.meta.url`) — import từ test không sinh file (khác tiền lệ `gen-diagnostics.ts` chạy main khi import).
  6. CSV generator ghi CRLF (RFC 4180) nhưng `.gitattributes` của repo là `* text=auto eol=lf` nên blob commit lưu LF — `git status` vẫn sạch nhờ clean filter, và papaparse đọc cả hai kiểu giống nhau nên không ảnh hưởng chức năng. Giữ CRLF ở generator (chuẩn Windows-1252), không sửa `.gitattributes` riêng cho 1 file.
- OQ-329/330/338: đã áp dụng mặc định trong commit này (đóng chính thức ở commit 7 theo plan).

#### Kết quả commit 2 — package @vcs/importers + read-csv + sniff (2026-11-26)
- Mới: `packages/importers/{package.json,tsconfig.json}`, `src/index.ts`, `src/io-list/{sniff.ts,read-csv.ts}` + test (`sniff.test.ts` 14, `read-csv.test.ts` 12). Sửa: `vitest.config.ts` (ngưỡng `packages/importers/src/**` lines 85), `pnpm-lock.yaml`.
- Deps: `papaparse@5.7.1` + `exceljs@4.4.0` (importers) + `@types/papaparse@5.5.2` (devDep, xem Lệch); `@vcs/plant` + `@vcs/schemas` workspace. `pnpm install` xong `--frozen-lockfile` EXIT=0.
- API: `sniffEncoding` (BOM UTF-8/UTF-16 LE/BE → thử UTF-8 strict → Windows-1252), `decodeText`, `sniffDelimiter` (parse thử từng ứng viên bằng papaparse preview 20 dòng, phương sai cột nhỏ nhất), `readCsvText`/`readCsvFile` → `RawGrid` (giữ vị trí dòng, ô trống → null, `headers: []` tới commit 4), `ImportReadError` + exit 2 ở CLI sau (OQ-331).
- Test mới 26/26: sniff encoding 5 + delimiter 8 + property shuffle 1; read-csv 12 (cơ bản, nháy kép + xuống dòng trong ô, sniff/explicit delimiter, CRLF/LF riêng, dòng trống giữ vị trí, lỗi delimiter/nháy/lỗi muộn sau preview, BOM/1252, file không tồn tại, fixture CSV 306 dòng). Coverage importers **100% lines** (sniff 31/31, read-csv 27/27 sau khi thêm test lỗi muộn). Typecheck 0, lint 0.
- Lệch so với plan (ghi rõ, không sửa plan):
  1. `papaparse@5.7.1` KHÔNG kèm types → thêm `@types/papaparse@5.5.2` devDep (types chuẩn, API parse ổn định từ 5.5).
  2. Sniff delimiter lúc đầu đếm cột theo dòng vật lý → sai khi ô chứa xuống dòng trong dấu nháy (test bắt được). Đổi sang parse thử từng ứng viên bằng papaparse preview 20 dòng (xử lý đúng quote + newline trong ô).
  3. Papaparse (`skipEmptyLines: false`) sinh thêm 1 dòng `[null]` cuối khi text kết thúc bằng newline → bỏ đúng 1 dòng cuối đó (dòng trống giữa file vẫn giữ để không lệch vị trí dòng). Test mixed CRLF/LF trong cùng 1 file bỏ (papaparse chỉ nhận 1 kiểu newline/file — hành vi của lib, không phải bug code) → test CRLF và LF riêng.
  4. `pnpm install` lại gặp EPERM chown: lockfile cập nhật nhưng lần đầu chưa link `papaparse` vào `packages/importers/node_modules` (kiểm nhầm ở root `node_modules` — pnpm link dep của workspace package vào `node_modules` của package đó, không phải root); chạy lại `--frozen-lockfile` EXIT=0 thì đủ.
- OQ-327/328: đã áp dụng mặc định trong commit này (đóng chính thức ở commit 7 theo plan).

#### Kết quả commit 3 — read-xlsx (exceljs) + fill-down + hidden rows (2026-11-26)
- **Spike-check TC-1 ĐÃ CHẠY trước khi code** (`/tmp/spike-exceljs.mjs`, xóa sau khi chạy): exceljs đọc được sheets, row/columnCount, formula cache `{formula, result}`, merges `['A2:A4']`, hidden row/column, rich text, Date, error, hyperlink — **TC-1 không nổ**, làm tiếp phần xlsx.
- Mới: `packages/importers/src/io-list/read-xlsx.ts` + `read-xlsx.test.ts` (16 test); sửa `src/index.ts` (export), `read-csv.ts` (RawGrid: thêm `sheets`/`rowNumbers`, `meta` tổng quát hóa `{encoding?, delimiter?, merges?}`), `read-csv.test.ts` (assert `rowNumbers`).
- API: `listSheets(path)`, `readXlsxFile(path, {sheet?, skipHiddenRows? = true, fillDownColumns? = chữ cột})`, `readXlsxBuffer(bytes, ...)`, `applyFillDown(grid, columnLetters)` (hàm thuần, trả lưới mới).
- Hành vi: formula → `result` (không cache → null); rich text nối run; Date → ISO; error giữ chuỗi `#DIV/0!`; hyperlink → text; dòng ẩn bỏ qua mặc định (OQ-336), cột ẩn giữ; `rowNumbers` = số dòng Excel thật; `meta.merges` giữ nguyên range exceljs.
- Fill-down (OQ-335): mặc định mọi ô slave của merge → null (không bịa dữ liệu); chỉ cột liệt kê trong `fillDownColumns` mới nhận giá trị master. ExcelJS tự gán giá trị master cho ô slave khi đọc — `applyFillDown` ghi đè lại theo quy tắc này nên không phụ thuộc hành vi đó. Tự phát hiện cột station/area theo tên → commit 4 (cần header).
- Test mới 16/16 (listSheets 2, fixture 6, giá trị ô 5, applyFillDown 1 + no-sheet 1 + empty/không phải xlsx 1): fixture 306 dòng, merges `A7:A163`/`A164:A306`, fill-down `['A']` đổi trạm đúng chỗ (CR01 → CR02 ở dòng 164). Tổng importers 42/42. Coverage importers: read-xlsx 98,8% lines (83/84), read-csv/sniff 100%. Typecheck 0, lint 0.
- Lệch so với plan (ghi rõ, không sửa plan):
  1. `RawGrid` thêm `rowNumbers` (cần cho origin đúng khi dòng ẩn bị bỏ qua — CSV: 1..N, XLSX: số dòng Excel thật).
  2. `fillDownColumns` ở tầng đọc nhận **chữ cột** (vd `['A']`), không phải tên cột — tên cột chỉ biết sau header-detect (commit 4 sẽ map tên → chữ cột rồi gọi `applyFillDown`).
  3. exceljs d.ts khai báo `Buffer` riêng (`interface Buffer extends ArrayBuffer`) → `load()`/`writeBuffer()` dùng kiểu đó, xung đột với `Buffer` của @types/node v24: `loadWorkbook` copy bytes sang `ArrayBuffer` mới trước khi load; test `toBuffer` đổi sang `Uint8Array`. Ghi chú `boundary:` trong code.
  4. Dòng 39 `read-xlsx.ts` (`return null` cuối `normalizeCellValue`) không có test bao phủ — nhánh phòng thủ cho object lạ ngoài union `CellValue` của exceljs, không dựng được từ API có type; 98,8% ≥ ngưỡng 85 nên giữ.
  5. SUY ĐOÁN (chưa kiểm bằng file Excel thật): file do Excel/LibreOffice ghi cũng cho exceljs resolve merge như file exceljs ghi — `applyFillDown` không phụ thuộc hành vi đó cho giá trị slave, chỉ phụ thuộc `model.merges` + giá trị master. Cách kiểm: file I/O list thật ở X-003 (P2.7).
- OQ-335/336: đã áp dụng mặc định trong commit này (đóng chính thức ở commit 7 theo plan).

#### Kết quả commit 4 — header-detect + mapping + profile (2026-11-26)
- Mới: `packages/importers/src/io-list/{header-detect,mapping,profile}.ts` + test (7 + 20 + 14); sửa `packages/schemas/src/import-profile.ts` (hình §4.4, OQ-332), `packages/schemas/src/{index,equipment.test}.ts`, `packages/importers/src/io-list/read-xlsx.ts` (export `parseMergeRange`/`columnLetterToIndex`/`MergeRange`), `src/index.ts`, `package.json` + lockfile (`yaml@2.9.1`).
- header-detect: quét 30 dòng đầu, đếm ô khớp synonym §8.3 (chuẩn hóa NFD → bỏ dấu vi, đ→d, lowercase, bỏ ký tự không chữ/số), chọn dòng khớp cao nhất ≥ 3, hòa → dòng đầu; firstDataRow = dòng không trống đầu tiên sau header (OQ-337). Fixture: header dòng 6, **10 khớp** (xem Lệch 1), firstDataRow 7.
- mapping: từ điển synonym §8.3 nguyên văn (không bịa thêm); mỗi field lấy cột khớp tốt nhất — synonym đứng trước thắng, hòa → cột trái nhất (vd 'PLC' thắng 'Station' cho controller); content sniffing (mẫu tối đa 500 giá trị/cột): địa chỉ > 70% regex IEC, signalType > 70% tập {DI,DO,AI,AO,DE,DA,AE,AA}, range ≥ 70% trong [0,100] → engMin rồi engMax trái→phải (OQ-334); `detectFillDownColumns`/`findStationAreaColumns` (cột station/area có merge dọc → chữ cột/tên).
- profile: `saveProfile`/`loadProfile` (yaml + zod, lỗi → Error thường, không mã mới), `matchesProfile` (OQ-333: sheet khớp chính xác + bộ header bằng nhau không kể thứ tự, chuẩn hóa tên; profile cũ không có `headers` → fallback: mọi tên cột mapping phải có mặt; chữ cột A,B.. không tham gia so khớp), `buildProfile` (dựng từ lưới + header + suggestions; fillDownColumns suy từ merge, encoding/delimiter từ meta CSV).
- Test mới 41/41 (header 7 + mapping 20 + profile 14; tổng importers 83/83, schemas equipment 117/117 cùng chạy). Coverage importers: header-detect 100%, mapping 99,34%, profile 100%, read-xlsx 98,8%. Typecheck 0, lint 0.
- Lệch so với plan (ghi rõ, không sửa plan):
  1. Ví dụ tính tay 2 của plan nói header fixture khớp **9** — đếm lại theo bảng §8.3 là **10** ('Station' cũng khớp synonym 'station' của controller). Implementation đếm đúng luật (số ô khớp từ điển); test assert 10. Không đổi luật.
  2. Ví dụ 4 của plan nói cột 'Kanal' "không có trong từ điển synonym" — SAI: 'kanal' là synonym của `channel` trong bảng §8.3. Để ví dụ 4 vẫn đúng kết luận (Kanal chứa địa chỉ → gợi ý address), thêm luật ĐẢO hẹp: content address/signalType (> 70%) đảo gợi ý theo tên CHỈ khi tên đó thuộc nhóm cấu trúc (rack/slot/channel/module); gợi ý field lõi không bị đảo; range không đảo (cột channel vốn là số). Reason nêu rõ việc đảo.
  3. zod v4: `z.record(enum, ...)` bắt buộc ĐỦ key → mapping phải dùng `z.partialRecord` (mọi field tùy chọn).
  4. `concat` (§8.4 chỉ liệt kê tên op): tham số mặc định `{from: string[], separator?: string}` — ghi nhận là mặc định tier B.
  5. signalType content-sniff: ngưỡng > 70% (spec §8.3 không ghi số; lấy cùng ngưỡng address) + tập mở rộng DE/DA/AE/AA (dạng Đức trong ví dụ transform §8.4).
  6. `pnpm add yaml` lại gặp EPERM chown: lockfile cập nhật nhưng `package.json` không → thêm `yaml@2.9.1` tay + `pnpm install --frozen-lockfile` EXIT=0 (tiền lệ commit 1).
  7. Dòng 105 `mapping.ts` (`return null` cuối `toNumber`, nhánh boolean) không có test bao phủ — `sampleColumnValues` đã lọc boolean trước khi gọi; 99,34% ≥ ngưỡng 85 nên giữ (cùng loại nhánh phòng thủ như dòng 39 read-xlsx.ts).
  8. Fixture cho 9 gợi ý mapping (không phải 10): Station và PLC cùng khớp controller, PLC thắng nên Station không có gợi ý — đúng §4.4 (station không phải field mapping; nó đi vào `fillDownColumns`).
- OQ-332/333/334/337: đã áp dụng mặc định trong commit này (đóng chính thức ở commit 7 theo plan).

#### Kết quả commit 5 — transform §8.4 + change tracking (2026-11-26)
- Mới: `packages/importers/src/io-list/transform.ts` + `transform.test.ts` (18 test); sửa `mapping.ts` (export `headerRowIndex`), `src/index.ts`.
- API: `applyTransforms(rows, transforms)` → `{rows (bản sao), changed[]}`; `gridToRecords(grid, headerRow, firstDataRow, mapping, lastDataRow?)` → `IoRecord[]` (field → giá trị ô; tên header không tìm thấy → field vắng mặt; dòng trống vẫn giữ).
- Ops (§8.4, theo thứ tự khai báo, bước sau thấy kết quả bước trước): `replace` (RegExp global, `with` theo ngữ nghĩa JS String.replace), `upper`/`lower`/`trim`/`prefix`/`suffix` (chỉ chuỗi; ô không chuỗi hoặc field vắng → bỏ qua), `map` (tra `String(cell)` trong table — chuỗi/số/boolean, null → bỏ qua; trúng → giá trị table), `split` (tách chuỗi nguồn, gán từng phần cho `into[]`; thiếu → null, thừa → bỏ; nguồn GIỮ NGUYÊN; nguồn không chuỗi → into-field thành null), `concat` (nối `String()` các field `from`, null → ''; tất cả null → null; tạo field đích), `default` (vắng/null/'' → value).
- `changed[]`: `{row (chỉ số 0-based của record), field, op, from, to}` — chỉ ghi khi giá trị THỰC SỰ đổi; field vắng mặt mà `to` khác null thì tạo field + ghi `from: null`; tạo field null (split thiếu phần, concat toàn null) thì KHÔNG ghi changed. Regex pattern sai → Error nêu field + op (fail loud lúc chạy transform).
- Test 18/18 (ví dụ tính tay 3 của plan: replace → upper không đổi → map, changed đúng 2 mục; từng op; thứ tự; regex sai; gridToRecords fixture 300 records + lastDataRow). Tổng importers 98/98. Coverage transform 100% lines. Typecheck 0, lint 0.
- Lệch so với plan (ghi rõ, không sửa plan):
  1. `split` GIỮ NGUYÊN field nguồn (không tiêu thụ) — §8.4 không nói nguồn có mất không; không phá dữ liệu là mặc định an toàn.
  2. `concat{from, separator}` theo hình schema commit 4 (mặc định tier B đã ghi ở commit 4).
  3. `changed[].row` là chỉ số 0-based của record (không phải số dòng file) — CLI (commit 6) cộng offset firstDataRow khi hiển thị.
  4. File fixture ghi địa chỉ dạng hiển thị ('A0.0' — biến thể Đức của %Q0.0 theo seed); expected.yaml giữ dạng chuẩn — test gridToRecords assert theo FILE ('A0.0'), transform không chuẩn hóa địa chỉ (việc P2.6).
- OQ: không có OQ mới ở commit 5.

#### Kết quả commit 6 — CLI `vcs import-io` (2026-11-26)
- Mới: `apps/cli/src/commands/import-io.ts` + `import-io.test.ts` (11 test); sửa `apps/cli/src/commands/index.ts` (đăng ký lệnh), `apps/cli/package.json` + lockfile (`@vcs/importers: workspace:*`), `packages/importers/src/index.ts` (re-export type `CanonicalField/ImportProfile/RuleSeverity/TransformStep` từ `@vcs/schemas`, `columnIndexToLetter`).
- Lệnh: `vcs import-io <file> [--sheet X] [--profile <yaml>] [--json]` → đọc (CSV sniff / XLSX theo sheet, mặc định sheet đầu) → dò header → fill-down (profile theo tên ưu tiên, không thì tự phát hiện merge dọc station/area) → mapping (profile ưu tiên, không thì gợi ý) → records → transform → preview 50 dòng + mapping JSON. Exit 0 ok, 2 lỗi đọc/header/profile, 3 sai tham số/thiếu file/đuôi không hỗ trợ (.xls cũ → 3).
- Profile: `--profile` sai khớp (OQ-333) → cảnh báo stderr + bỏ qua profile, dùng gợi ý tự động (khi dò header được); không dò được header VÀ profile không khớp → exit 2. Profile có headerRow nhưng file không dò được header → chạy được bằng headerRow của profile (đường hồi phục của plan). `profile.delimiter` (khác auto) được truyền cho readCsvFile; `profile.encoding` KHÔNG được CLI dùng ở P2.5 (xem Lệch 3).
- Output: text (file/sheet/encoding/delimiter, header/firstDataRow, mapping kèm confidence/reason/source, preview 50, changed tối đa 20 + số còn lại) hoặc `--json` (đầy đủ: meta + mapping + preview 50 + changed toàn bộ). Cảnh báo/lỗi ra stderr để stdout JSON sạch. `changed` hiển thị theo số bản ghi #n (1-based); mapping trống → cảnh báo, vẫn exit 0.
- Test 11/11 (fixture XLSX/CSV, --json, --sheet Cover → exit 2, lỗi tham số/đọc, profile khớp/không khớp/hỏng, file không header + profile headerRow). CLI thật chạy được: `pnpm vcs import-io fixtures/io-list-300.xlsx` → header dòng 6, 300 bản ghi, mapping 9 field. Typecheck 0, lint 0.
- Lệch so với plan (ghi rõ, không sửa plan):
  1. `pnpm add @vcs/importers` cho CLI lại gặp EPERM chown: lockfile cập nhật nhưng `apps/cli/package.json` không → thêm tay + `pnpm install --frozen-lockfile` EXIT=0 (tiền lệ commit 1/4).
  2. 3 test spawn `pnpm vcs thật` (plant/run) ĐỎ khi chạy vitest trực tiếp bằng `npx` (`/bin/sh: pnpm: not found` — VM không có binary pnpm) — KHÔNG phải do commit 6; chạy qua `pnpm test` (script thật) thì 27/27 xanh. Gate cuối (commit 7) chạy qua `pnpm test` nên không ảnh hưởng.
  3. `profile.encoding` chưa được CLI dùng (readCsvFile không có tham số ép encoding) — sniff là tất định trên cùng bytes nên đọc lại cho cùng kết quả; ép encoding là việc P2.6 nếu cần.
- OQ-339: đã áp dụng trong commit này (đóng chính thức ở commit 7 theo plan).

#### Fix perf read-xlsx (giữa commit 6 và 7 — smoke OQ-340 tìm ra)
- Smoke 20k dòng lần 1: `readXlsxFile` **146 206 ms** (tổng đọc+mapping+records 146 230 ms) — vượt xa ngân sách §12 ≤ 10 s (dù ngưỡng chưa áp dụng ở P2.5).
- Profile (`/tmp/profile-20k.mts`, đã xóa sau khi đo): `wb.xlsx.load` 952 ms; `eachRow+eachCell` 17 ms / 200 014 cells; vòng `ws.getRow(r).getCell(c)` lồng nhau **160 982 ms** — chính pattern truy cập của `read-xlsx.ts` (commit 3) gây chậm, không phải exceljs.
- Sửa: đọc bằng `ws.eachRow({includeEmpty: true})` + `row.eachCell({includeEmpty: true})`, pad null tới `ws.columnCount` để giữ hợp đồng lưới cũ (mọi dòng cùng độ rộng, `rowNumbers` = số dòng Excel thật, bỏ dòng ẩn). Ghi rõ lý do + số đo trong comment code.
- Smoke lần 2 (sau fix): `readXlsxFile` **995 ms** (20 006 dòng lưới), detectHeader 1 ms, suggestMapping 1 ms, fill-down + gridToRecords 85 ms → **tổng 1 081 ms** (≈ 135× nhanh hơn). Test importers + CLI import-io 109/109 xanh, không đổi kỳ vọng.
- Kiểm tra thêm: file 20k chỉ có 1 merge `A7:A20006` — ĐÚNG theo generator (chế độ signalCount dùng một station tổng hợp `SM01` cho mọi thiết bị thêm, `gen-io-fixture.ts:429`); fixture 300 dòng vẫn 2 merge CR01/CR02. Không phải bug.
- Lệch so với plan: commit 7 (docs) tách thành 2 commit — fix này trước (1 việc), rồi docs đóng OQ — tổng P2.5 thành 8 commit thay vì 7. Lý do: smoke tìm ra bug thật, để lại số 146 s mà không sửa thì vi phạm "không im lặng" (SOUL §2); fix nhỏ, cô lập, có test bao phủ, không đổi spec/ngưỡng/dep.

#### Kết quả commit 7 — docs + đóng OQ (2026-11-26)
- Sửa: `docs/open-questions.md` (đóng OQ-327…340 — 13 mục ở các commit trước + OQ-340 ở commit này), `docs/STATE.md` (mục này + trạng thái P2.5).
- Gate cuối (implementer, cây live @ `9bed3e1` + docs chưa commit — docs không ảnh hưởng gate): **lint 0, typecheck 0, depcheck 0 (169 modules, 380 deps, no violations), test 2563/2563 (112 files), review:cheats SẠCH (270 file), docs:diagnostics --check khớp, build 3/3**.
- Test mới P2.5: **120** (fixture generator 11 + importers 98 + CLI import-io 11) so với mục tiêu ≥ 60; tổng repo 2440 → 2563 (+123, gồm 3 test schema cập nhật ở commit 4). Coverage `packages/importers/src/io-list`: **99,53% lines** (ngưỡng 85).
- Perf smoke OQ-340 (XLSX 20 000 dòng, file tạm, không commit): gen+write 3 002 ms; đọc+mapping+records **1 081 ms** (read 995 ms, detectHeader 1 ms, suggestMapping 1 ms, fill-down+records 85 ms) — nằm trong ngân sách §12 ≤ 10 s dù ngưỡng chưa áp dụng chính thức ở P2.5 (chốt ở P2.6/P2.7).
- OQ-327…340: **đóng hết (14/14)**. TC-1 không nổ (exceljs đọc được merged/hidden/formula cache — spike-check commit 3). TC-2 không nổ (không mâu thuẫn spec). Không cần quyết định owner — OWNER-INBOX không thêm mục.
- Lệch tổng kết so với plan §29: (1) P2.5 thành 8 commit (thêm fix perf read-xlsx giữa commit 6 và 7 — xem mục trên); (2) commit 6: `profile.encoding` chưa được CLI dùng (sniff tất định), 3 test spawn `pnpm vcs thật` đỏ khi chạy vitest trực tiếp (thiếu pnpm trên PATH) nhưng xanh qua `pnpm test`; (3) các lệch nhỏ đã ghi ở từng commit (CSV Windows-1252 strip dấu vi; header fixture 10 match thay vì 9; `kanal` là synonym channel — rule overturn hẹp; zod `z.partialRecord`; `concat {from, separator}`; `split` giữ source field; `changed[].row` là chỉ số bản ghi 0-based; địa chỉ trong file là display variant, `expected.yaml` giữ canonical — transform không chuẩn hóa địa chỉ, việc P2.6).

### Commit plan (nhỏ, theo thứ tự — implementer làm tiếp)
1. `feat(importers): fixture generator scripts/gen-io-fixture.ts + fixtures/io-list-300.{xlsx,csv} + expected.yaml` — generator thuần + CLI ghi file, `exceljs@4.4.0` root devDep + script `gen:io-fixture`, test số lượng + dirty + tính định (OQ-329/330/338).
2. `feat(importers): package @vcs/importers scaffold + read-csv (papaparse) + sniff (encoding/delimiter)` — deps `papaparse@5.7.1` + `exceljs@4.4.0` (importers), threshold coverage 85, test CSV + sniff (OQ-327/328).
3. `feat(importers): read-xlsx (sheets, formula cache, merged fill-down, hidden rows)` — spike-check exceljs đầu commit (TC-1 nếu chặn) (OQ-335/336).
4. `feat(importers): header-detect + mapping (synonym §8.3 + content sniffing) + profile save/load` — mở rộng `import-profile.ts` lên hình §4.4 (OQ-332/333/334/337).
5. `feat(importers): transform ops §8.4 + change tracking` — test mỗi op + thứ tự.
6. `feat(cli): vcs import-io preview (50 dòng + mapping JSON, exit 0/2)` — `apps/cli` thêm `@vcs/importers`, lockfile sinh lại bằng `pnpm install` thật (OQ-339).
7. `docs(m2): P2.5 kết quả + perf smoke 20k dòng + đóng OQ` — chỉ docs, ghi số đo (OQ-340).

### File (mới/sửa) — dự kiến
- Mới: `packages/importers/package.json`, `packages/importers/tsconfig.json` (theo mẫu `@vcs/plant`), `packages/importers/src/io-list/{read-csv,read-xlsx,sniff,header-detect,mapping,transform}.ts`, `packages/importers/src/index.ts`, `packages/importers/src/io-list/*.test.ts`, `scripts/gen-io-fixture.ts`, `fixtures/io-list-300.xlsx`, `fixtures/io-list-300.csv`, `fixtures/expected.yaml`, `apps/cli/src/commands/import-io.ts` (+ test).
- Sửa: `packages/schemas/src/import-profile.ts` (+ `equipment.test.ts` tương ứng), `apps/cli/src/commands/index.ts`, `apps/cli/package.json`, `package.json` (root devDep `exceljs@4.4.0` + script `gen:io-fixture`), `pnpm-lock.yaml`, `vitest.config.ts` (threshold importers 85), `docs/STATE.md`, `docs/open-questions.md`.
- Không sửa: `docs/diagnostics.md` (không mã mới), golden/threshold hiện có, package khác.

### OQ mới (OQ-327…340) + tier C còn mở
- OQ-327…340: tier B, xem `open-questions.md` (đầy đủ ở dưới).
- OWNER-INBOX: **không thêm mục mới** — P2.5 không cần quyết định owner; X-003/D-003 đã có (chặn P2.7, không chặn P2.5); M2 §16 mục 1–2 vẫn mở từ trước, fixture tổng hợp chỉ là xấp xỉ (E8).
- Đề xuất ngoài phạm vi (ghi lại, không làm): `vcs import-io --commit/--report` (P2.6); UI wizard (P2.8); streaming read cho file > 20k dòng nếu perf smoke cho thấy cần (đo trước, P2.6+).

---

## §30 — P2.6 — Chuẩn hóa địa chỉ / validate / diff & commit (PLAN)

> **Prompt (M2 §13, ngày 11):** "Theo 8.5–8.8, cài chuẩn hóa địa chỉ (≥ 40 test), kiểm tra chồng lấn bằng bitmap, toàn bộ mã IO-*, diff/commit idempotent, báo cáo HTML/JSON."
>
> **Branch:** `m2/p2.6-address-validate` (tách từ `88493e7`, tip nhánh P2.5 = `develop` trên GitHub sau merge PR #36).
> **Trạng thái:** ☑ implement xong (commit 1–7 + 1 fix perf + 1 fix test ripple) → ☐ parent gate → ☐ PR → ☐ merge. Gate trên cây live xanh (xem kết quả commit 7).
> **Phạm vi:** §8.5 normalize địa chỉ + §8.6 normalize tên tag + §8.7 validate mã IO-* (đăng ký diagnostics) + §8.8 diff/commit + CLI `vcs import-io --commit/--report` (phần hoãn từ P2.5). Ground truth: fixture 300 tín hiệu + `expected.yaml` của P2.5 (địa chỉ display variant trong file → canonical trong `expected.yaml`; transform P2.5 KHÔNG chuẩn hóa).
> **Prompt:** M2 §13 ngày 11 (trích ở trên); các prompt ngày 12 (suggest) thuộc P2.7, không làm ở đây.

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- M2 §8.5–8.8 (§8.5 bảng chuẩn hóa, §8.6 tên tag, §8.7 bảng 15 mã IO-* + severity, §8.8 diff/commit/report); §9 (P2.7 cần gì từ P2.6: `suggest` dùng records đã normalize + validate; `apply` dùng diff/commit; PL-E004/PL-E010 là kiểm tra của P2.7, KHÔNG phải P2.6); §10 CLI (`vcs import-io <file> --profile <yaml> [--sheet X] [--commit] [--report]`); §11.3 (acceptance: ≥90% equipment+role, ≥95% model, 100% address, 100% lỗi cố ý phát hiện, 0 false positive trên dòng sạch; ≥40 case địa chỉ; property: normalize idempotent, re-import idempotent, overlap khớp bitmap tham chiếu; ≥1 test/mã diagnostic); §12 (import XLSX 20 000 dòng → kết quả đã validate + suggest ≤ 10 s — suggest chỉ có ở P2.7, xem OQ-357); §14 (#4/#5); §15 (mặc định: E→I, A→Q, PEW/PAW strip P + warn, dup tag case-insensitive = lỗi, re-import không ghi đè `provenance: manual`).
- `packages/schemas/src/diagnostics-catalog.ts`: `PL_CATALOG` qua `defineDiagnostics` (PL-E001/E002/E003/E012/E020, PL-W001/W020). **Mã IO-* CHƯA đăng ký ở đâu**; `scripts/gen-diagnostics.ts` có `CATALOGS = [PRJ, SCL, LAD, PL]` và fail `--check` với mã chưa đăng ký — P2.6 phải thêm `IO_CATALOG` + đưa vào CATALOGS + chạy `pnpm docs:diagnostics` (không sửa tay `docs/diagnostics.md`). `DIAGNOSTIC_CODE_RE` đã nhận `IO-` (2–4 chữ hoa + `-E`/`-W` + 3 số). **PL-W010 có trong spec §9.4/§8.8 ("tham chiếu treo sau khi re-import") nhưng CHƯA có trong catalog và CHƯA dùng trong code** — P2.6 đăng ký nó (spec đã định nghĩa; không phải phát minh mã mới). PL-E004/PL-E010 (§9.4) cũng chưa có trong code — KHÔNG phải việc P2.6 (kiểm tra ở bước apply của P2.7).
- **PL-E001 drift (tier-B, ghi nhận — KHÔNG sửa ở P2.6):** spec §9.4 ghi PL-E001 = "Thiếu role bắt buộc", nhưng trong code (`packages/plant/src/engine.ts:133,173,184,193,200,230,260,877,883,905,923`) PL-E001 là lỗi chung cấu hình plant (dup id, model lạ, role chưa khai báo, tag gán 2 lần, link sai). Title catalog "Model không tồn tại" chỉ là rút gọn. Xem OQ-359.
- `packages/schemas/src/tags.ts`: `tagSchema` (`name` regex `TAG_NAME_RE`, `type`, `area` I/Q/M/DB, `address` qua `isValidAddressLight` — nhận `%I0.0`, `%IW64`, `%M0.0`, `DB1.DBW0`, `sym:`; KHÔNG nhận `E0.0`/`A0.0`/`PEW64`/`%I0.0:P` — các dạng này phải được normalize TRƯỚC khi dựng TagDef, đó là việc P2.6), `signal: {kind: DI/DO/AI/AO|null, scaling: {rawMin,rawMax,engMin,engMax,unit?}, polarity: NO/NC}`, `origin {file, sheet?, row?}`, `provenance: 'import'|'manual'`, `equipment?`, `role?`. `tagsFileSchema` superRefine: dup tag case-insensitive → **PRJ-E004** (commit phải từ chối ghi tags.yaml mà load sẽ fail; chạy `tagsFileSchema.parse` trên danh sách cuối làm safety net). PRJ-E010 (DI/AI phải area I, DO/AO area Q) và PRJ-E013 (DI/DO phải Bool; AI/AO numeric) trùng IO-E012/IO-E013 — validate báo mã IO lúc import; load kiểm lại mã PRJ.
- `packages/schemas/src/import-profile.ts` (§4.4): `mapping` (partialRecord), `transforms`, `rules: {duplicateTag, duplicateAddress, missingType, missingRange}` (4 khóa nhóm chung, KHÔNG phải từng mã), `headerRow/firstDataRow/lastDataRow/skipRowsWhen/fillDownColumns`, `encoding/delimiter`, `defaults`, `addressDerive: {moduleStartColumn, channelColumn, moduleTypeColumn?, channelBase mặc định 0}`, `headers`, `naming?`. Spec §8.7 muốn cấu hình severity theo từng mã trong `rules` — 4 khóa nhóm không diễn tả được; mặc định tier-B: thêm `rules.overrides: Partial<Record<IOCode, RuleSeverity>>`, thứ tự ưu tiên override theo mã > khóa nhóm > mặc định catalog; giữ 4 khóa nhóm để tương thích ngược (xem OQ-348).
- `packages/importers/src/io-list/transform.ts`: `IoRecord = Record<string, CellValue>` — **không mang thông tin dòng**. `gridToRecords(grid, headerRow, firstDataRow, mapping, lastDataRow?)` trả records theo thứ tự, dùng `grid.rowNumbers` nội bộ (CSV 1..N, XLSX số dòng Excel thật). Diagnostic của validate cần số dòng file + origin link-back → mặc định tier-B: validate nhận `{records, rowNumbers, origin: {file, sheet}}` với helper thuần tính rowNumbers căn với output của gridToRecords (KHÔNG gắn trường ẩn `_row` vào IoRecord).
- CLI `apps/cli/src/commands/import-io.ts` (P2.5 commit 6, OQ-339): `vcs import-io <file> [--sheet X] [--profile <yaml>] [--json]` → read → detectHeader → fill-down → mapping → records → transform → preview 50 + mapping JSON; exit 0 ok, 2 lỗi đọc/header/profile, 3 sai tham số/không hỗ trợ đuôi file. `changed[].row` là record index 0-based; CLI cộng firstDataRow offset khi hiển thị. `--commit`/`--report` cắm vào sau transform. CLI đã phụ thuộc `@vcs/importers`, `@vcs/project`, `@vcs/plant`, `@vcs/schemas`, `yaml` — không cần workspace dep mới. Real time được phép ở `apps/*` (lint allow-list) nên tên file report `reports/import-<timestamp>.json|html` dùng wall time ở tầng CLI; builder report thuần nhận timestamp inject (test xác định).
- Fixture ground truth (`fixtures/expected.yaml`, `fixtures/io-list-300.csv`): 300 tín hiệu, 177 role + 123 extra (role null), header dòng 6, first data dòng 7, merges `A7:A163`/`A164:A306`, sheet `Cover`. Dirty list: **36 dòng** — 9 suffix-variant (dòng 8, 18, 28, 38, 49, 60, 148, 165, 175; `RUN_FBK`/`RUNNING`/`RUN_ST` vs role ground-truth `runFb`), 15 thiếu type (dòng 25, 36, 45, 47, 86, 96, 106, 124, 161, 171, 180, 194, 216, 239, 291; ground truth AI/DI/DO/AO), 6 dup-tag (dòng 75, 81, 91, 144, 270, 296), 6 dup-address (dòng 50, 78, 137, 158, 163, 255; vd dòng 50 `%IW96 → %IW74` trùng dòng 23). Địa chỉ CSV: 299 distinct/300, **217 non-canonical** (thiếu `%`, dạng E/A Đức, tiền tố P: E0.0/E0.2/EW66/PEW70/PQW64…); **không có** space, `:P`, DB, M trong fixture — bảng ≥40 case phải lấy thêm từ bảng spec + case lỗi, không chỉ fixture.
- `packages/project/src/load.ts`: `files.tags` mặc định `tags/tags.yaml`, `files.plant` mặc định `plant/equipment.yaml`; thiếu tags file → warning, tags rỗng. Không có khóa `files.io` trong config project → đường ra của commit mặc định tương đối: `io/io-list.normalized.csv`, `io/import-profile.yaml`, `reports/import-<timestamp>.json|html` (tier-B; không cấu hình được ở P2.6).
- `examples/motor-interlock/plant/equipment.yaml`: M01 motor_dol, signals runCmd=RUN_CMD, runFb=RUN_FB, overloadOk=OVL_OK (ready/remote/currentFb chưa gán); `examples/motor-interlock/tags/tags.yaml` có START_PB %I0.0, STOP_OK %I0.1, OVL_OK %I0.2, PERM %I0.3, RUN_FB %I0.4, RESET_PB… (+ RUN_CMD %Q0.0) — testbed tự nhiên cho PL-W010 (re-import bỏ RUN_CMD phải warn PL-W010, nêu equipment M01 + role runCmd).
- `yaml`: `yaml.stringify` có sẵn (`scripts/gen-io-fixture.ts` dùng); `@vcs/importers` đã phụ thuộc `yaml@2.9.1` — ghi YAML ở commit không cần dep mới. Không có dep mới nào khác (hàm thuần).
- Dependency-cruiser: rule `importers-deps` cho phép importers ← {schemas, plant, importers} — module mới P2.6 (`address.ts`, `normalize.ts`, `validate.ts`, `diff.ts`, `commit.ts`, `report.ts` trong `@vcs/importers`) không cần đổi rule. CLI đã được phép import importers.
- `vitest.config.ts` thresholds: `packages/importers/src/**` lines 85 (P2.5); không cần đổi cho P2.6 (cùng package).
- `packages/schemas/src/naming.ts`: không có `tagPattern`/`equipmentCodeToModel` (grep không ra) — naming là việc P2.7 (grouping); normalize tên tag ở P2.6 chỉ theo §8.6 (trim, space → `_` mặc định bật, giữ case, charset `[A-Za-z0-9_.-]`, bắt đầu chữ/`_`, ≤128 ký tự, còn lại IO-W002 với đề xuất đã làm sạch; dup case-insensitive → IO-E001). KHÔNG đụng naming ở P2.6.
- Project schema (`packages/schemas/src/project.ts`): controllers chỉ có `id` + discriminated union theo `mode` (builtin/external) — **không khai báo vùng địa chỉ**. Nên IO-W010 ("vùng khai báo của controller") không có nguồn nào ngoài mặc định: I/Q 1024 byte, M 1024 byte, DB không giới hạn (xem OQ-349).
- CLI registration (`apps/cli/src/commands/index.ts:102`): lệnh `import-io` đã có; thêm flag `--commit`/`--report`/`--overwrite-manual` tại đây + mở rộng `import-io.ts`.

### Tóm tắt hiểu biết (≤ 8 dòng)

1. P2.6 biến records thô của P2.5 thành **TagDef hợp lệ để ghi tags.yaml**: normalize địa chỉ (§8.5) + tên tag (§8.6) trước, validate mã IO-* (§8.7) sau, rồi diff/commit (§8.8).
2. Địa chỉ trong file là **display variant** (E/A, thiếu `%`, P-prefix, `:P`, DB, M); canonical luôn có `%` (trừ DB) và dùng I/Q; kiểu suy từ width + kind.
3. Validate là hàm thuần trên records đã normalize: 15 mã IO-* + PL-W010; mỗi diagnostic có (code, severity hiệu dụng, row file, tag, message, hint); severity: override theo mã > khóa nhóm `rules` > mặc định catalog.
4. Chồng lấn kiểm bằng **khoảng bit** theo (controller, area): bit→1 bit, B→8, W→16, D→32, DB tách theo số DB; giao nhau → IO-E011, báo cả hai dòng.
5. Diff khóa theo **tag đã normalize (case-insensitive)**: added/removed/changed/unchanged/renamedCandidates + `skippedManual` (mở rộng thêm, xem OQ-355); `renamedCandidates` chỉ đề xuất, không tự áp.
6. Commit **từ chối khi có lỗi** (error-level), warning không chặn; safety net cuối: `tagsFileSchema.parse` trên danh sách cuối — nếu fail thì từ chối ghi dù validate đã pass (TC-2).
7. Tag `provenance: manual` không bao giờ bị ghi đè/xóa trừ `--overwrite-manual`; tag unchanged giữ nguyên TagDef cũ (kể cả origin) để re-import cho tags.yaml byte-identical.
8. Report JSON + HTML cùng dữ liệu; `--commit` luôn viết report; `--report` một mình = validate+diff+report, không ghi tags.yaml; re-import cùng file → diff rỗng (idempotent).

### Phạm vi

**Làm:**
- `address.ts`: parse/normalize địa chỉ (§8.5) + suy kind/type từ địa chỉ + khoảng bit cho overlap + `addressDerive` (module→địa chỉ).
- `normalize.ts`: normalize tên tag (§8.6) + dựng normalized record (TagDef + metadata: `derivedKind`, `cleanedTag`, peripheral flag).
- `IO_CATALOG` (15 mã) + PL-W010 vào catalog; `pnpm docs:diagnostics` tái sinh `docs/diagnostics.md`.
- `validate.ts`: toàn bộ mã IO-* + PL-W010, severity theo `rules` (+ `overrides`), stats (kể cả `inferredKinds`).
- `diff.ts` / `commit.ts` / `report.ts`: diff 5 bucket + skippedManual, ghi tags.yaml (sort controller, area, address — sort số học theo byte/bit, không sort chuỗi), normalized CSV, profile, report JSON+HTML.
- CLI `--commit` / `--report` / `--overwrite-manual` + exit code (0 ok / 1 lỗi validate chặn commit / 2 không chạy được / 3 sai tham số).
- Test: ≥40 case địa chỉ (bảng dưới), ≥1 test/mã diagnostic, property (normalize idempotent, overlap khớp bitmap tham chiếu, re-import idempotent), smoke 20k (read→validate→diff ≤ 10 s, guard — xem OQ-357).

**Không làm (ghi lại, không chạm):**
- Suggest/apply (P2.7) — nhưng P2.6 phải để lại API sạch cho P2.7 dùng: `normalizeImport(records)` và `validateImport(...)` là hàm thuần, export từ `@vcs/importers`.
- UI wizard (P2.8); streaming read file > 20k (chỉ đo, chưa làm trừ khi smoke đỏ — xem TC-3).
- Sửa PL-E001 (drift title, OQ-359); sửa `mapping.ts` ngoài 1 dòng regex sniff thiếu `O` (xem commit 1 — fix nhỏ có test, vì `O0.0` là biến thể hợp lệ theo §8.5).
- Đổi ngưỡng/golden hiện có; đổi `tagsFileSchema` (PRJ-E004/E010/E013) — validate/commit chỉ DÙNG nó làm safety net.
- Tự tạo controller khi IO-W020 (chỉ warn + gợi ý; tạo là việc P2.8 hoặc flag CLI sau này, xem OQ-350).
- Chuẩn hóa `sym:` — passthrough nguyên văn (OQ-341); Real cho D-word — mặc định DInt, không có nguồn Real trong P2.6 (OQ-342).

### Thiết kế

**Layout (mới trong `@vcs/importers`, không đụng package khác ngoài catalog + CLI):**

```
packages/importers/src/io-list/
  address.ts        # normalizeAddress, deriveKindFromAddress, deriveType, addressBitRange, deriveFromModule
  address.test.ts   # bảng ≥ 40 + property idempotent + overlap
  normalize.ts      # normalizeTagName, normalizeImport(records, opts) -> NormalizedSignal[]
  normalize.test.ts
  validate.ts       # validateImport({records, rowNumbers, origin, profile?, declaredControllers?, assignedTags?}) -> ValidateResult
  validate.test.ts  # mỗi mã ≥ 1 + fixture counts + rules severity
  diff.ts           # diffImport(normalized, existingTags) -> ImportDiff
  diff.test.ts
  commit.ts         # commitImport(...) -> ghi tags.yaml / normalized CSV / profile / report
  commit.test.ts
  report.ts         # renderImportReportJson, renderImportReportHtml (string template, escape HTML)
  report.test.ts
packages/schemas/src/diagnostics-catalog.ts  # + IO_CATALOG (15 mã) + PL-W010 vào PL_CATALOG
scripts/gen-diagnostics.ts                   # CATALOGS += IO_CATALOG
apps/cli/src/commands/import-io.ts           # + --commit/--report/--overwrite-manual
apps/cli/src/commands/index.ts               # đăng ký flag
apps/cli/src/commands/import-io.test.ts      # + case CLI
```

**Kiểu chính (định nghĩa ở `normalize.ts`, `validate.ts`, `diff.ts`):**

```ts
type NormalizedSignal = {
  tag: string;                 // đã normalize (§8.6)
  originalTag: string;         // tên gốc trong file (để report)
  tagDef: TagDef;              // sẵn sàng ghi tags.yaml (type/area/address/controller/signal/origin/provenance)
  derivedKind: boolean;        // kind suy từ địa chỉ (không có trong file)
  cleanedTag: boolean;         // tên đã bị làm sạch (IO-W002)
  peripheral: boolean;         // địa chỉ có P/:P (đã strip + IO-W030)
  row: number;                 // số dòng file (1-based, theo grid.rowNumbers)
};
type ValidateResult = {
  signals: NormalizedSignal[];
  diagnostics: Diagnostic[];  // sort (row, code) — xác định
  stats: { records: number; errors: number; warnings: number; infos: number;
           inferredKinds: number; skippedRows: number; diagnosticsByCode: Record<string, number> };
};
type ImportDiff = {
  added: NormalizedSignal[]; removed: TagDef[];
  changed: { tag: string; fields: { field: string; old: unknown; next: unknown }[] }[];
  unchanged: string[];        // tag
  renamedCandidates: { from: string; to: string; address: string }[];
  skippedManual: { tag: string; fields: string[] }[];  // mở rộng thêm ngoài §8.8
  dangling: { tag: string; equipment: string; role: string }[]; // PL-W010
};
```

**Thứ tự pipeline (CLI `--commit`/`--report`):** read → detectHeader → fill-down → mapping → `gridToRecords` → transform → `normalizeImport` (address + tag + derive kind/type + `addressDerive` nếu có module/channel) → `validateImport` (15 mã IO-* + PL-W010, severity theo rules) → `diffImport` (vs tags.yaml hiện có, scope = controller có trong file) → nếu `--commit`: lỗi → từ chối (exit 1, vẫn ghi report); không lỗi → safety net `tagsFileSchema.parse` → ghi tags.yaml + normalized CSV + profile + report. Nếu chỉ `--report`: validate+diff+report, không ghi tags.yaml. Mặc định (không flag): preview như P2.5.

**Quy tắc chi tiết (mỗi quy tắc có test; OQ tương ứng ghi ở mục Mơ hồ):**
- Normalize địa chỉ: trim/bỏ mọi whitespace, uppercase, strip `%` đầu, E→I, A→Q, O→Q (§8.5 bảng), strip P-prefix (PIW/PEW/PQW/PAW) + strip hậu tố `:P` → peripheral + IO-W030; parse `^(I|Q|M)(B|W|D)?(\d+)(\.(\d+))?$` hoặc `^DB(\d+)\.DB([XBWD])(\d+)(\.(\d+))?$`; canonical `%` + area + size + số (+ `.bit`); bit phải 0–7, byte ≥ 0 nguyên, B/W/D không lấy phần bit, area lạ → IO-E010; rỗng + không derive được → IO-E010; `sym:` passthrough nguyên văn.
- Suy kiểu: bit→Bool; B→Byte; W→Int nếu kind AI/AO, còn lại Word; D→DInt (Real: không có nguồn trong P2.6 — OQ-342).
- Suy kind (khi thiếu signalType): I+bit→DI, I+W/D→AI, Q+bit→DO, Q+W/D→AO; M/DB không suy được → IO-E003. Kind suy ra được ghi `derivedKind: true` + đếm `stats.inferredKinds`.
- IO-E013 (type vs width): kind rõ ràng mâu thuẫn width → lỗi. DI/DO đòi bit; AI/AO đòi W/D (không phải bit, không phải B); B-width + bất kỳ kind nào → lỗi. Kind suy từ địa chỉ không bao giờ mâu thuẫn (suy nhất quán theo construction).
- IO-E012 (hướng): DI/AI đòi area I; DO/AO đòi area Q; M/DB + kind bất kỳ → lỗi.
- IO-W003 (alignment): W đòi byte offset chẵn; D đòi byte offset chia hết cho 4 (kể cả DBW/DBD trong DB).
- IO-W010 (range): I/Q byte offset 0–1023, M 0–1023, DB không giới hạn (controllers không khai báo vùng — OQ-349).
- IO-E001 (dup tag): kiểm trên tên ĐÃ normalize, case-insensitive; báo dòng sau (mirror PRJ-E004), message nêu dòng đầu. IO-E011 (dup/overlap): báo CẢ HAI dòng (spec nói rõ); overlap = giao khoảng bit (xem bảng dưới).
- IO-W002: tên có ký tự ngoài `[A-Za-z0-9_.-]` hoặc bắt đầu bằng số → làm sạch (ký tự lạ → `_`, bắt đầu bằng số → thêm `_` đầu); rỗng sau làm sạch hoặc dài > 128 → IO-E002. Tên đã làm sạch có thể đụng tag khác → IO-E001 kiểm SAU làm sạch. `--commit` ghi tên ĐÃ làm sạch + liệt kê trong report (OQ-351).
- IO-W040: engMin ≥ engMax hoặc non-number → warn; non-number → bỏ range, AI/AO khi đó thêm IO-W001; engMin === engMax thì safety net `tagsFileSchema.parse` (PRJ-E012) chặn commit (OQ-352).
- IO-I001: dòng trong vùng data mà tag/address/signalType/description/equipment đều trống → bỏ qua + info (không phải record). Có field nhưng thiếu tag → IO-E002 (OQ-353).
- `addressDerive`: moduleStart từ cột `moduleStartColumn` — parse số byte nguyên HOẶC địa chỉ (`%IB8` → byte 8); không parse được → IO-E010 dòng đó; byte = moduleStart + floor(ch/8), bit = ch % 8 (DI/DQ); AI/AQ byte = moduleStart + ch×2; channelBase mặc định 0 (spec: VERIFY với project thật). Fixture không có cột module/rack/slot/channel → test addressDerive bằng grid tổng hợp (OQ-347).
- Diff: khóa = tag đã normalize (case-insensitive); so sánh field: type, area, address, controller, description, signal.kind, signal.scaling (engMin/engMax/unit/rawMin/rawMax), equipment, role. origin KHÔNG so sánh; tag unchanged giữ nguyên TagDef cũ (kể cả origin) để re-import cho tags.yaml byte-identical. Scope diff/commit = controller có trong file; tag của controller khác không đụng. Removed chỉ xóa tag provenance `import` (hoặc không có); tag `manual` không xóa, không ghi đè trừ `--overwrite-manual` (OQ-354/355).
- Commit ghi tags.yaml sort: controller, area (I/Q/M/DB), address (sort số học byte/bit, không sort chuỗi — `%I10.0` sau `%I2.0`).
- Report: JSON `{generatedAt, file, sheet, profile?, stats, diagnostics, diff, filesWritten?}` + HTML cùng dữ liệu (template chuỗi, escape HTML, không dep). `--commit` luôn ghi report; `--report` một mình ghi report, không ghi tags.yaml; không có `vcs.project.yaml` → `--commit` exit 2, `--report` vẫn chạy với baseline rỗng + warn stderr (OQ-356).
- Severity: `rules.overrides[code]` > khóa nhóm (`duplicateTag`→IO-E001, `duplicateAddress`→IO-E011, `missingType`→IO-E003, `missingRange`→IO-W001) > mặc định catalog. `'ignore'` = không emit diagnostic đó. Lưu ý: hạ IO-E001 xuống warn vẫn bị safety net chặn (tags.yaml sẽ fail PRJ-E004) — test tương tác này rõ ràng (OQ-348).

### Bảng tính tay

**Bảng 1 — Normalize địa chỉ (55 case; spec yêu cầu ≥ 40).** Tính tay theo §8.5 + OQ-341/342/349/358. "Kiểu suy ra" là khi kind chưa biết; nếu kind đã biết (AI/AO) thì W→Int.

| # | Đầu vào | Chuẩn hóa | Area | Kiểu suy ra | Ghi chú / diagnostic |
|---|---|---|---|---|---|
| 1 | `I0.0` | `%I0.0` | I | Bool | infer DI |
| 2 | `I 0.0` | `%I0.0` | I | Bool | strip space |
| 3 | `%I0.0` | `%I0.0` | I | Bool | — |
| 4 | `E0.0` | `%I0.0` | I | Bool | E→I |
| 5 | `E 0.0` | `%I0.0` | I | Bool | E→I + space |
| 6 | `Q0.0` | `%Q0.0` | Q | Bool | infer DO |
| 7 | `A0.0` | `%Q0.0` | Q | Bool | A→Q |
| 8 | `O0.0` | `%Q0.0` | Q | Bool | O→Q (§8.5 bảng; lưu ý regex sniff P2.5 thiếu O — commit 1 sửa) |
| 9 | `%Q0.0` | `%Q0.0` | Q | Bool | — |
| 10 | `IB0` | `%IB0` | I | Byte | — |
| 11 | `EB0` | `%IB0` | I | Byte | E→I |
| 12 | `IW64` | `%IW64` | I | Word (Int nếu AI/AO) | infer AI nếu kind thiếu |
| 13 | `EW64` | `%IW64` | I | Word/Int | E→I |
| 14 | `PIW64` | `%IW64` | I | Word/Int | strip P + IO-W030 |
| 15 | `PEW64` | `%IW64` | I | Word/Int | P+E→I + IO-W030 |
| 16 | `QW64` | `%QW64` | Q | Word/Int | infer AO nếu kind thiếu |
| 17 | `AW64` | `%QW64` | Q | Word/Int | A→Q |
| 18 | `PQW64` | `%QW64` | Q | Word/Int | strip P + IO-W030 |
| 19 | `PAW64` | `%QW64` | Q | Word/Int | P+A→Q + IO-W030 |
| 20 | `ID0` | `%ID0` | I | DInt | — |
| 21 | `ED0` | `%ID0` | I | DInt | E→I |
| 22 | `QD0` | `%QD0` | Q | DInt | — |
| 23 | `AD0` | `%QD0` | Q | DInt | A→Q |
| 24 | `M0.0` | `%M0.0` | M | Bool | kind thiếu → IO-E003; kind có → IO-E012 |
| 25 | `MW10` | `%MW10` | M | Word | kind thiếu → IO-E003 |
| 26 | `MD20` | `%MD20` | M | DInt | kind thiếu → IO-E003 |
| 27 | `MB5` | `%MB5` | M | Byte | kind bất kỳ → IO-E013 |
| 28 | `DB1.DBX0.0` | `DB1.DBX0.0` | DB | Bool | giữ nguyên dạng (không `%`); kind thiếu → IO-E003 |
| 29 | `DB1.DBW4` | `DB1.DBW4` | DB | Word/Int | — |
| 30 | `DB1.DBD8` | `DB1.DBD8` | DB | DInt | — |
| 31 | `DB1.DBB2` | `DB1.DBB2` | DB | Byte | kind bất kỳ → IO-E013 |
| 32 | `%I0.0:P` | `%I0.0` | I | Bool | strip `:P` + IO-W030 |
| 33 | `i0.0` | `%I0.0` | I | Bool | case-insensitive |
| 34 | `%iw64` | `%IW64` | I | Word/Int | case-insensitive |
| 35 | `  %I0.0  ` | `%I0.0` | I | Bool | trim |
| 36 | `I0.8` | — | — | — | **IO-E010** (bit > 7) |
| 37 | `I0.9` | — | — | — | **IO-E010** |
| 38 | `DB1.DBX0.8` | — | — | — | **IO-E010** (bit > 7) |
| 39 | `I-1.0` | — | — | — | **IO-E010** (byte âm) |
| 40 | `X0.0` | — | — | — | **IO-E010** (area lạ) |
| 41 | `T1` | — | — | — | **IO-E010** |
| 42 | `` (rỗng, không derive) | — | — | — | **IO-E010** |
| 43 | `IW64.0` | — | — | — | **IO-E010** (W không lấy phần bit) |
| 44 | `IB0.1` | — | — | — | **IO-E010** |
| 45 | `DB1.DBW4.0` | — | — | — | **IO-E010** |
| 46 | `I0.0.0` | — | — | — | **IO-E010** (thừa phần) |
| 47 | `%` | — | — | — | **IO-E010** |
| 48 | `sym:DB1.MyTag` | `sym:DB1.MyTag` | — | — | passthrough nguyên văn; kind thiếu → IO-E003 |
| 49 | `%IW65` | `%IW65` | I | Word/Int | **IO-W003** (W offset lẻ) |
| 50 | `%ID66` | `%ID66` | I | DInt | **IO-W003** (D offset 66 không chia hết cho 4) |
| 51 | `%IW1024` | `%IW1024` | I | Word/Int | **IO-W010** (byte 1024–1025 vượt I 1024) |
| 52 | `%I1023.7` | `%I1023.7` | I | Bool | bit cuối hợp lệ, không warn |
| 53 | `%I1024.0` | `%I1024.0` | I | Bool | **IO-W010** |
| 54 | `PEW70` | `%IW70` | I | Word/Int | **IO-W030** |
| 55 | `PQW64` | `%QW64` | Q | Word/Int | **IO-W030** |

Kiểm tra thêm bằng property test: `normalizeAddress(normalizeAddress(x)) === normalizeAddress(x)` với mọi input hợp lệ (idempotent); và `normalizeAddress` không bao giờ trả về dạng mà `isValidAddressLight` từ chối (trừ `sym:` — `isValidAddressLight` đã nhận `sym:`).

**Bảng 2 — Chồng lấn (khoảng bit).** Khoảng tính theo bit trong (controller, area): bit→[8b+f, 8b+f+1); B→[8b, 8b+8); W→[8b, 8b+16); D→[8b, 8b+32); DB tách theo số DB.

| A | B | Giao nhau? | Kết quả |
|---|---|---|---|
| `%IB0` | `%I0.3` | có (bit 3 ∈ byte 0) | IO-E011 cả hai dòng |
| `%IW64` | `%IB65` | có (byte 65 ∈ word 64–65) | IO-E011 cả hai dòng |
| `%IW64` | `%IB66` | không (66 ∉ 64–65) | OK |
| `%ID0` | `%IW2` | có (bytes 2–3 ∈ 0–3) | IO-E011 cả hai dòng |
| `%ID0` | `%IW4` | không (4 ∉ 0–3) | OK |
| `%I0.0` | `%I0.1` | không | OK |
| `%I0.0` | `%I0.0` | có (trùng hẳn) | IO-E011 cả hai dòng |
| `%Q0.0` | `%I0.0` | không (area khác) | OK |
| `%M0.0` | `%I0.0` | không (area khác) | OK |
| `DB1.DBW0` | `DB1.DBW2` | không (bytes 0–1 vs 2–3) | OK |
| `DB1.DBX0.0` | `DB1.DBB0` | có | IO-E011 cả hai dòng |
| `DB1.DBW0` | `DB2.DBW0` | không (DB khác) | OK |
| `%IB0` (PLC1) | `%IB0` (PLC2) | không (controller khác) | OK |
| `%IW64` | `%IB64` | có (byte 64 ∈ word 64–65) | IO-E011 cả hai dòng |
| `%ID64` | `%IW66` | có (bytes 66–67 ∈ 64–67) | IO-E011 cả hai dòng |

Property test: overlap của implementation khớp mô hình tham chiếu bitmap brute-force (Set bit) viết độc lập trong test file.

**Bảng 3 — Normalize tên tag (§8.6).** Mặc định `replaceSpaces: '_'` (bật).

| Đầu vào | Đầu ra | Diagnostic |
|---|---|---|
| ` RUN_CMD ` | `RUN_CMD` | — (trim) |
| `M01 RUN FB` | `M01_RUN_FB` | — (space → `_`) |
| `M01  RUN   FB` | `M01_RUN_FB` | — (nhiều space → 1 `_`) |
| `RUN-CMD` | `RUN-CMD` | — (`-` hợp lệ) |
| `RUN.CMD` | `RUN.CMD` | — (`.` hợp lệ) |
| `RUN!CMD` | `RUN_CMD` | IO-W002 (đề xuất đã làm sạch) |
| `1RUN_CMD` | `_1RUN_CMD` | IO-W002 (bắt đầu bằng số → thêm `_`) |
| `RUN@CMD#1` | `RUN_CMD_1` | IO-W002 |
| `` (rỗng) | — | IO-E002 |
| `A` × 129 | — | IO-E002 (quá 128 ký tự) |
| `M01_RUN_CMD` vs `m01_run_cmd` (2 dòng) | — | IO-E001 (dup case-insensitive, báo dòng sau) |

**Bảng 4 — Diff (ví dụ tính tay).**
- Cũ (tags.yaml): A=`%I0.0` DI; B=`%I0.1` DI (provenance manual); C=`%Q0.0` DO.
- Mới (import): A=`%I0.0` DI (y hệt); B=`%I0.1` DI description đổi; D=`%I0.2` DI.
- Kỳ vọng: added [D], removed [C], changed [], unchanged [A], skippedManual [B (description)], renamedCandidates [].
- Ví dụ rename: cũ E=`%I1.0` DI; mới F=`%I1.0` DI (E không còn) → renamedCandidates [{from: E, to: F, address: `%I1.0`}], removed [E], added [F]; commit áp removed+added (E xóa, F thêm) và báo candidate trong report.
- Ví dụ changed: cũ G=`%IW64` AI range 0–100; mới G=`%IW64` AI range 0–27648 → changed [{tag: G, field: `signal.scaling.engMax`, old: 100, next: 27648}].

**Bảng 5 — Kỳ vọng validate trên fixture 300 (để implementer assert trong test; ĐẾM BẰNG SCRIPT trước khi code validate, ghi số thật vào STATE commit 4).**
- Đã tính tay từ dirty list P2.5: IO-E001 ×6 (dup-tag, báo dòng sau); IO-E011 ×12 (6 cặp dup-address × cả hai dòng — gồm dòng 50 `%IW96 → %IW74` trùng dòng 23; kiểm tra 5 cặp còn lại bằng script); IO-E003 ×0 (15 dòng thiếu type đều suy được kind từ địa chỉ — script kiểm tra từng dòng vs ground truth trong expected.yaml, nếu có dòng suy sai thì đó là lỗi fixture, báo lại, không sửa validate cho vừa); 9 dòng suffix-variant → 0 diagnostic ở P2.6 (P2.7 mới xử lý role).
- Chưa đếm — script đếm trước khi code, rồi assert đúng số đó: IO-W001 (AI thiếu Range Lo/Hi), IO-W003 (offset lẻ trong file), IO-W030 (số địa chỉ P-prefix/`:P`), IO-W040 (engMin ≥ engMax / non-number), IO-W010 (vượt range — dự kiến 0, địa chỉ lớn nhất ~%IW214), IO-W020 (controller chưa khai báo — dự kiến 0 trong examples/motor-interlock vì PLC1 đã khai báo), IO-W002 (ký tự lạ trong tag — dự kiến 0).
- Script đếm: tsx nhỏ đọc `fixtures/io-list-300.csv` + `fixtures/expected.yaml` (dùng `readXlsx`/`readCsv` + `gridToRecords` có sẵn), in ra các số trên; chạy TRƯỚC commit 4 và ghi kết quả vào STATE (không đoán số trong test).

### Mơ hồ (tier A/B/C)

**Tier A (tự quyết, ghi trong code/test):**
- Diagnostics sort (row, code) để output xác định; report JSON key order ổn định (insertion order, không sort lại).
- HTML report: template chuỗi thuần, escape HTML cho mọi giá trị từ file; không dùng CSS framework, không dep.
- Normalized CSV: cột canonical (tag, description, signalType, address, controller, engMin, engMax, unit, equipment, polarity, rack, slot, channel, module) — cùng thứ tự cột với mapping canonical §8.3, giá trị ĐÃ normalize.
- Import profile đã lưu (`io/import-profile.yaml`): ghi profile ĐÃ DÙNG (kể cả profile tự suy ra từ mapping gợi ý) để lần sau `--profile` tái dùng được.

**Tier B (mặc định + ghi OQ, tiếp tục):** OQ-341…360 (đầy đủ ở `open-questions.md`).
- OQ-341 normalize địa chỉ: canonical/parse/lỗi/`sym:` passthrough; regex sniff `mapping.ts` thiếu `O` (fix 1 dòng ở commit 1).
- OQ-342 suy kiểu: D→DInt (Real không có nguồn trong P2.6).
- OQ-343 overlap bitmap khoảng bit (DB/controller tách riêng).
- OQ-344 IO-E012 vs PRJ-E010 (validate báo IO, load kiểm lại PRJ, không báo trùng).
- OQ-345 IO-E013: trigger = kind rõ ràng mâu thuẫn width.
- OQ-346 IO-E003: suy kind từ I/Q + width; M/DB không suy được.
- OQ-347 addressDerive: moduleStart parse số hoặc địa chỉ; channelBase mặc định 0; test bằng grid tổng hợp (fixture không có dữ liệu).
- OQ-348 rules: thêm `overrides` theo mã; precedence override > nhóm > catalog; safety net chặn hạ cấp IO-E001.
- OQ-349 IO-W010: mặc định I/Q 1024, M 1024, DB không giới hạn (controllers không khai báo vùng).
- OQ-350 IO-W020: chỉ warn + gợi ý, không tự tạo controller.
- OQ-351 IO-W002/IO-E002: `--commit` ghi tên đã làm sạch + liệt kê report; rỗng/quá dài → lỗi chặn.
- OQ-352 IO-W040: non-number → bỏ range (+ IO-W001 nếu analog); `=` thì safety net chặn.
- OQ-353 IO-I001: dòng toàn trống → skip + info; có field nhưng thiếu tag → IO-E002.
- OQ-354 diff/commit scope theo controller trong file; removed chỉ xóa provenance import; renamed chỉ đề xuất.
- OQ-355 `skippedManual` bucket + unchanged giữ nguyên TagDef cũ (idempotence byte-identical).
- OQ-356 report JSON+HTML; `--commit` luôn ghi report; `--report` không project → baseline rỗng + warn stderr.
- OQ-357 perf §12: smoke P2.6 (read→validate→diff, chưa suggest) ≤ 10 s làm regression guard; ngưỡng chính thức (có suggest) chốt ở P2.7.
- OQ-358 IO-W003: W chẵn, D chia hết cho 4 (kể cả DB).
- OQ-359 PL-W010 đăng ký (spec đã có) + PL-E001 title drift (ghi nhận, không sửa).
- OQ-360 controller mặc định: `defaults.controller` → controller đầu tiên trong `vcs.project.yaml` → `'PLC1'`.

**Tier C (dừng phần bị chặn, báo owner):**
- **TC-1 — Mâu thuẫn spec:** ground truth (expected.yaml) hoặc §8.5/§8.7 mâu thuẫn nhau theo cách làm đổi số acceptance (vd một quy tắc normalize làm sai > 0 dòng ground truth mà không phải lỗi fixture) → SCR + OWNER-INBOX mục S, tiếp tục theo spec hiện hành, không tự chọn.
- **TC-2 — Baseline không load được / validate và load bất đồng:** tags.yaml hiện có của project không load được (lỗi PRJ-*) → DỪNG phần diff/commit (không có baseline an toàn); phần normalize/validate trên file mới vẫn làm tiếp. Hoặc: `tagsFileSchema.parse` (safety net) từ chối một tags.yaml mà validate đã pass → DỪNG, tìm nguyên nhân gốc trước khi viết thêm đường commit nào (không sửa safety net cho vừa).
- **TC-3 — Perf smoke > 10 s sau 3 lần tối ưu:** smoke 20k (read→validate→diff) vượt 10 s sau 3 lần sửa có đo → DỪNG, báo owner + đề xuất thu hẹp (vd kiểm overlap chỉ trong controller, hoặc streaming read) — không hạ ngưỡng âm thầm.

### Test target + gate

- Mới ≥ 100 test (tổng → ~2660): address 55 (bảng 1 — mỗi dòng 1 case) + property idempotent + overlap 15 (bảng 2) + property bitmap tham chiếu; normalize tag 11 (bảng 3) + property; validate: mỗi mã IO-* ≥ 1 + PL-W010 ≥ 1 + fixture counts (bảng 5) + severity rules (override/nhóm/mặc định/ignore + tương tác IO-E001 hạ cấp) + rowNumbers/origin link-back; diff: bảng 4 + idempotent (commit 2 lần → diff rỗng + tags.yaml byte-identical) + manual-skipped + renamed; commit: ghi file sort đúng + safety net + report json+html + PL-W010 với examples/motor-interlock; CLI: `--commit` thành công / bị từ chối (exit 1, tags.yaml không đổi) / `--report` một mình / `--overwrite-manual` / không project (exit 2) / sai tham số (exit 3).
- Smoke 20k: `generateIoFixture({signalCount: 20000})` → read → mapping → transform → normalize → validate → diff (baseline = tags.yaml 20k sinh từ cùng fixture) → assert ≤ 10 s (guard, OQ-357) + ghi số thật vào STATE.
- Gate: `lint && typecheck && depcheck && test && review:cheats` + `docs:diagnostics --check` + build 3/3. Không e2e (không có UI). Coverage importers giữ lines 85 (không đổi config). Không sửa ngưỡng/golden hiện có.

### Rủi ro (top 3)

1. **Overlap sai (false positive/negative)** — bitmap tính sai width/offset → commit từ chối file đúng hoặc cho qua file trùng. Mitigate: bảng 2 + property test vs bitmap tham chiếu brute-force + fixture 6 cặp dup (IO-E011 ×12).
2. **Commit ghi tags.yaml mà load fail** — validate và `tagsFileSchema` bất đồng (vd IO-E012/E013 thiếu case). Mitigate: safety net `tagsFileSchema.parse` bắt buộc trước mọi lần ghi + test commit với fixture dirty (phải từ chối) + test idempotence.
3. **Severity rules tương tác xấu** — user hạ IO-E001 xuống warn rồi commit vẫn bị chặn (safety net), gây khó hiểu. Mitigate: ghi rõ trong docs + test tương tác + message của safety net nêu rõ "đã hạ cấp nhưng tags.yaml vẫn không load được (PRJ-E004)".

### Kết quả triển khai (điền sau khi implement — commit 7)

#### Kết quả commit 1 — `feat(importers): chuẩn hóa địa chỉ (§8.5)`
- `address.ts`: `normalizeAddress` (55 case bảng 1), `deriveKindFromAddress`, `deriveType`, `addressBitRange`/`rangesOverlap` (bảng 2), `parseModuleStart`/`deriveFromModule` (OQ-347). `mapping.ts`: regex sniff thêm `O` (1 dòng, OQ-341) + test `O0.0` → address.
- Test: `address.test.ts` **102 passed** (55 bảng 1 + property canonical-idempotent + property isValidAddressLight + 12 deriveKind + 15 bảng 2 + property bitmap brute-force 22×22 cặp + 9 deriveFromModule + 10 parseModuleStart); `mapping.test.ts` +1 test O0.0. Lint + typecheck xanh.
- Lệch tier A (ghi lại): property idempotent trong plan (`norm(norm(x)) === norm(x)`) KHÔNG đúng theo nghĩa đen với địa chỉ peripheral — P bị strip ở lần đầu nên lần 2 cho `peripheral: false`; test assert tính chất đúng: canonical là fixed point, area/size/byte/bit/db giữ nguyên. Không sửa implementation cho vừa test.
- OQ-341/342/343/358: code xong, đóng ở commit 7 (theo plan).

#### Kết quả commit 2 — `feat(importers): chuẩn hóa tên tag + dựng normalized record (§8.6)`
- `normalize.ts`: `normalizeTagName` (bảng 3), `parseSignalType` (DI/DO/AI/AO + DE/DA/AE/AA), `parsePolarity`, `normalizeImport` → `NormalizedSignal` (TagDef + metadata: address/kind/engMin/engMax/controller/record gốc), `extractDeriveColumns` (trích cột addressDerive từ lưới theo tên header, căn hàng với gridToRecords).
- Test: `normalize.test.ts` **39 passed** (11 bảng 3 + property TAG_NAME_RE + parseSignalType/Polarity + 9 normalizeImport + 6 addressDerive). Lint + typecheck xanh.
- Lệch/quyết định tier A (ghi lại):
  - `NormalizedSignal.tagDef: TagDef | null` (plan ghi `TagDef` không-null): record lỗi (tên rỗng/>128, địa chỉ lỗi, sym: thiếu kind, thiếu type) không thể dựng TagDef hợp lệ — bịa một TagDef giả còn tệ hơn; các record này luôn kèm diagnostic lỗi nên commit bị chặn.
  - `NormalizedSignal` mở rộng thêm `address/addressError/kind/givenKind/engMin/engMax/rangeNonNumeric/controller/record` so với sketch trong plan — validate/diff/commit cần các trường đã parse này, không parse lại từ record thô.
  - `deriveType` với sym:: DI/DO→Bool, AI/AO→Int, thiếu kind→null (sym: không có width; nếu không suy type thì tag sym: có kind cũng không commit được).
  - signalType Đức DE/DA/AE/AA được nhận trực tiếp (spec §4.4 ví dụ transform map DE→DI…); dạng lạ → coi như thiếu kind.
  - scaling: dựng khi AI/AO + engMin/engMax đều là số, raw 0..27648 (chuẩn Siemens — file không có cột raw range); engMin===engMax vẫn dựng để safety net PRJ-E012 chặn commit (OQ-352); non-number → bỏ range.
  - addressDerive: cột là TÊN HEADER (§4.4: "Module Start"/"Channel"/"Module"); CLI trích từ lưới qua `extractDeriveColumns` đưa vào `opts.deriveColumns`; fallback đọc `record[column]` (record tự dựng trong test). Thiếu moduleType → suy area/size từ kind (DI/DO→bit, AI/AO→word) vì cỡ module không ảnh hưởng công thức địa chỉ. Hạn chế: cột "Module Start" chưa map vào canonical field thì CLI chỉ lấy được qua deriveColumns (đã làm) — không cần map thêm.
- OQ-346/351/360: code xong, đóng ở commit 7.

#### Kết quả commit 4 — `feat(importers): validate mã IO-* (§8.7) + rules.overrides`
- `validate.ts`: `validateImport` (records+rowNumbers → signals+diagnostics sort (row, code)+stats), `resolveSeverity` (overrides theo mã > khóa nhóm rules > catalog), `recordRowNumbers` (căn với gridToRecords), `isEmptyRow`. `import-profile.ts`: `rules.overrides` (`z.partialRecord(ioCodeSchema, ruleSeveritySchema)`, OQ-348) + export `ioCodeSchema`.
- Số đếm fixture 300 (assert trong test, KHỚP script đếm độc lập trước commit 4): **IO-E001 ×6, IO-E011 ×12** (dòng 23, 31, 50, 78, 116, 131, 137, 158, 163, 223, 255, 289), **IO-W030 ×23**; IO-E003/IO-W001/IO-W002/IO-W003/IO-W010/IO-W020/IO-W040 ×0. Tổng 41 diagnostic (error 18, warning 23, info 0); records 300, skipped 0, inferredKinds 15.
- Test: `validate.test.ts` **24 passed** (mỗi mã ≥ 1 + mức độ + sort/stats + fixture). Lint + typecheck xanh.
- Lệch/quyết định tier A (ghi lại):
  - `RuleSeverity` của profile là `'error'|'warn'|'ignore'`, còn `Diagnostic.severity` là `'error'|'warning'|'info'` — `resolveSeverity` map `'warn' → 'warning'` qua `toEffective` (không đổi schema rules đã có từ P2.5).
  - IO-E012/E013 không kiểm với sym: (không có area/width); IO-E003 chỉ khi địa chỉ parse được mà kind null (địa chỉ lỗi → chỉ IO-E010, không kèm IO-E003).
  - IO-E011: một diagnostic cho MỖI cặp chồng lấn × cả hai dòng (3 dòng cùng địa chỉ → 6 diagnostic).
  - PL-W010 emit không gắn dòng file (`line` undefined — không có dòng nguồn); assignedTags do CLI lọc theo tags.yaml hiện có (chỉ tag đang tồn tại mới tính là "bị xóa").
  - Dòng trống lọc TRƯỚC normalize (chỉ IO-I001, không kèm lỗi khác); deriveColumns lọc cùng chỉ số để không lệch hàng.
  - Bug do test tìm ra (implementation đúng theo plan, test sai): test IO-W002 dùng tag `'PUMP 1'` (space) — bảng 3 plan nói space → `_` KHÔNG diagnostic; đã sửa test dùng `'PUMP!1'` + thêm case space không báo.
- OQ-344/345/347/348/349/350/352/353: code xong, đóng ở commit 7.

#### Kết quả commit 5 — `feat(importers): diff + commit + report (§8.8)`
- `diff.ts`: 5 bucket spec + `skippedManual` (OQ-355, kèm `reason: 'changed'|'removed'`); scope = controller có trong file (OQ-354); tag manual không ghi đè/xóa trừ `--overwrite-manual`; `renamedCandidates` chỉ đề xuất (ghép tham lam theo tên tag, tất định); so sánh field: type/area/address/controller/description/signal.kind/signal.polarity/signal.scaling.* (không so initial/equipment/role/origin/provenance — import không cung cấp, giữ nguyên khi commit).
- `commit.ts`: `applyCommit` thuần (không ghi file — ghi ở biên CLI); tag changed/added lấy TagDef mới nhưng giữ initial/equipment/role cũ; sort ổn định controller → area → địa chỉ (byte/size/bit; DB theo số DB); `serializeTags` (yaml stringify, round-trip qua tagsFileSchema bằng); `safetyNetCheck` qua `tagsFileSchema` (PRJ-E003 mặc định, mã từ zod params) — chặn commit trước khi ghi (TC-2).
- `report.ts`: `buildReport` + JSON + HTML (template chuỗi, escape HTML, không dep; `generatedAt` inject).
- Test: `diff.test.ts` 7 + `commit.test.ts` 8 + `report.test.ts` 7 = **22 passed** (bảng 4 cả 3 ví dụ, idempotence commit 2 lần → diff rỗng + YAML byte-identical, safety net PRJ-E004/E010/E011/E012, PL-W010 ×3 với examples/motor-interlock thật, report JSON/HTML + escape). Lint + typecheck xanh.
- Lệch/quyết định tier A (ghi lại):
  - `normalizeAddress` trả union phân biệt `{ok, address} | {ok: false, reason}` (không phải `{address: ParsedAddress | null}`) — `compareTagDefs` dùng `pa.ok && pb.ok`; địa chỉ không parse được/sym: → so chuỗi.
  - Safety net: scaling trên DI là **PRJ-E011** (không phải E012 như test viết ban đầu — E012 là engMin==engMax); đã sửa test + thêm case engMin==engMax → PRJ-E012 (validate warn IO-W040, safety net chặn ở commit — đúng OQ-352).
  - Test report: tag manual không vào bảng changed nên description không render trong HTML — thêm tag E không manual cho case escape.
- OQ-354/355/356: code xong, đóng ở commit 7.

#### Kết quả commit 6 — `feat(cli): vcs import-io --commit/--report [--overwrite-manual]`
- `import-io.ts`: flow mới sau transform khi `--commit`/`--report` — tìm project đi lên từ file import (`vcs.project.yaml`); `loadProject` (baseline hỏng → exit 1, TC-2); validate (§8.7) với declaredControllers/assignedTags/defaultController từ project; diff (§8.8); gate: lỗi validate hoặc safety net → từ chối exit 1 (tags.yaml không đổi, report vẫn ghi kèm lý do); `--commit` ghi tags.yaml + `io/io-list.normalized.csv` + `io/import-profile.yaml` + `reports/import-<timestamp>.json|html`; `--report` chỉ ghi report. Exit: 0 ok, 1 từ chối, 2 không project cho --commit/lỗi đọc, 3 sai tham số. `--json` mở rộng thêm validate/diff/commit (tương thích P2.5).
- `index.ts`: 3 flag mới (`--commit`, `--report`, `--overwrite-manual`).
- Test: `import-io.test.ts` +6 = **17 passed** (commit thành công motor-interlock: +NEW_TAG/−6/unchanged 2/PL-W010 ×1; commit bị từ chối exit 1 + tags.yaml byte-identical; report một mình; overwrite-manual 2 lượt; không project exit 2; report --json).
- Lệch/quyết định tier A (ghi lại):
  - **Bug thật tìm ra khi debug test đỏ**: `project.config.controllers` là `ControllerDef[]` ({id, mode, vendor…}), KHÔNG phải `string[]` — CLI ban đầu truyền nguyên object làm controller → diff sai (controller changed, removed 0) và safety net từ chối (controller không phải string). Sửa: `.map(c => c.id)` cho declaredControllers/defaultController.
  - Project không khai báo controller nào → bỏ qua kiểm IO-W020 (không có cơ sở để kiểm) thay vì warn mọi record.
  - `--report` một mình exit 0 kể cả khi validate có lỗi (report là đầu ra, không phải gate); chỉ `--commit` mới exit 1 khi có lỗi. `--report` không ghi normalized CSV/profile (chỉ report) — tách bạch dry-run vs commit.
  - Safety-net diagnostics được gộp vào report diagnostics (stats tính lại) để report ghi rõ lý do từ chối.
- OQ-339 follow-up: code xong, đóng ở commit 7.

#### Kết quả commit 7 — `docs(m2): P2.6 kết quả + perf smoke 20k + đóng OQ-341…360`
- OQ-341…360: **đóng cả 20** trong `docs/open-questions.md` (mỗi dòng ghi commit + bằng chứng).
- Smoke 20k (script tạm `scripts/tmp-p26-smoke.mts`, đã xóa sau khi chạy): sinh fixture 20k → read→validate→diff **420 ms ≤ 10 s** (OQ-357, TC-3 không nổ). Phân rã: readCsv 74 ms, header/mapping/transform 27 ms, validate 169 ms, diff 149 ms. Số đếm smoke (fixture tổng hợp tràn không gian I/Q 1024 byte nên nhiều lỗi — không phải lỗi validate): records 20000, errors 28478 (IO-E011 ×28478), warnings 9350 (IO-W030 ×1134, IO-W010 ×8216), diff added 20000.
- Lệch so với plan (ghi lại):
  - Thêm 1 commit fix perf giữa commit 6 và 7 (`b9681f6`): smoke lần đầu 4925 ms (validate 2501 ms + diff 2323 ms) do 2 vòng lặp O(n²) — `added.includes()` trong filter của diff và so từng cặp địa chỉ ở IO-E011. Sửa: sweep-line cho IO-E011 + Set cho renamed-candidates → 420 ms; số diagnostic giống hệt, test fixture không đổi (286/286 io-list xanh sau sửa).
  - Thêm 1 sửa test ripple trong commit 7 (`packages/plant/src/engine.test.ts`): test ghim PL_CATALOG 7 mã, commit 3 thêm PL-W010 → cập nhật thành 8 mã + tiêu đề (58 → 74 mã tổng). Đây là kỳ vọng cũ theo catalog cũ, không phải sửa test cho xanh: PL-W010 do spec §9.4 định nghĩa, plan commit 3 yêu cầu đăng ký.
  - Plan nói 7 commit; thực tế 9 commit (7 + fix perf + docs commit 7 chứa cả fix test ripple). Nội dung các commit 1–6 đúng plan.
- Gate đầy đủ trên cây live (HEAD `b9681f6` + sửa engine.test.ts + STATE/OQ của commit 7, nội dung đúng như sẽ commit):
  - `pnpm lint` — exit 0. `pnpm typecheck` — exit 0. `pnpm depcheck` — exit 0 (175 modules, 397 dependencies, no violations).
  - `pnpm test` — **2761/2761 passed, 118 files** (2 lần chạy đầy đủ liên tiếp đều xanh; lần 1: 2760/2761 — 1 lỗi PL_CATALOG ripple ở trên, đã sửa; lần 2 và 3: 2761/2761). Tổng mới +198 test so với P2.5 (2563): address 102, normalize 39, validate 24, diff 7, commit 9, report 6, diagnostics-catalog +4, import-io +6, mapping +1. Coverage `packages/importers/src/**` lines **92,69%** (ngưỡng 85).
  - `pnpm review:cheats` — SẠCH (282 file). `pnpm docs:diagnostics --check` — khớp (74 mã). `pnpm build` — 3/3 tasks thành công.
  - TC-1/TC-2/TC-3: **không nổ**.
- OQ-341…360: đóng ở commit 7 (cả 20).

#### Kết quả commit 3 — `feat(schemas): đăng ký mã IO-* + PL-W010`
- `IO_CATALOG` (15 mã §8.7) + `PL-W010` vào `PL_CATALOG`; `IO_CODES`/`IoCode` export từ `@vcs/schemas`; `gen-diagnostics.ts` CATALOGS += IO; `DIAGNOSTIC_CODE_RE` thêm `I` (cho IO-I001 — đã grep: chưa có mã `-I###` nào khác trong source nên không phát sinh mã lạ).
- `pnpm docs:diagnostics` tái sinh: 74 mã (+16: 15 IO + PL-W010); `--check` khớp. PL-E001 drift chỉ ghi nhận (OQ-359), không sửa.
- Test: `diagnostics-catalog.test.ts` **13 passed** (đủ 15 mã IO + mức độ + title/hint + PL-W010). Lint + typecheck xanh.

### Commit plan (7 commit, mỗi commit gate xanh)

1. `feat(importers): chuẩn hóa địa chỉ (§8.5) + bảng ≥ 40 test` — `address.ts` (normalize/derive kind/type/bit-range/deriveFromModule) + `address.test.ts` (bảng 1 + property idempotent + bảng 2 + property bitmap) + fix regex sniff thiếu `O` (`mapping.ts` 1 dòng + test). OQ-341/342/343/358.
2. `feat(importers): chuẩn hóa tên tag + dựng normalized record (§8.6)` — `normalize.ts` + `normalize.test.ts` (bảng 3 + property). OQ-346/351/360.
3. `feat(schemas): đăng ký mã IO-* + PL-W010` — `IO_CATALOG` + PL-W010 vào `PL_CATALOG`, `gen-diagnostics.ts` CATALOGS += IO, `pnpm docs:diagnostics` tái sinh, test mỗi mã có entry. OQ-359 (ghi nhận drift, không sửa PL-E001).
4. `feat(importers): validate mã IO-* (§8.7)` — `validate.ts` + `validate.test.ts` (mỗi mã ≥ 1, fixture counts bảng 5 — ĐẾM BẰNG SCRIPT TRƯỚC, severity rules). OQ-344/345/347/348/349/350/352/353.
5. `feat(importers): diff + commit + report (§8.8)` — `diff.ts`, `commit.ts`, `report.ts` + test (bảng 4, idempotence, safety net, PL-W010 với motor-interlock, report json+html). OQ-354/355/356.
6. `feat(cli): vcs import-io --commit/--report [--overwrite-manual]` — `import-io.ts` + `index.ts` + `import-io.test.ts` (exit 0/1/2/3, report paths). OQ-339 follow-up.
7. `docs(m2): P2.6 kết quả + perf smoke 20k + đóng OQ-341…360` — chỉ docs: số test, smoke thật, OQ đóng/mở, lệch.

### File mới/sửa

- Mới: `packages/importers/src/io-list/{address,normalize,validate,diff,commit,report}.ts` + test tương ứng; `apps/cli/src/commands/import-io.test.ts` (mở rộng).
- Sửa: `packages/schemas/src/diagnostics-catalog.ts`, `scripts/gen-diagnostics.ts`, `docs/diagnostics.md` (tái sinh), `packages/importers/src/io-list/mapping.ts` (1 dòng regex), `apps/cli/src/commands/{import-io.ts,index.ts}`, `docs/STATE.md` §30, `docs/open-questions.md` (OQ-341…360).
- Không sửa: `packages/schemas/src/tags.ts`, `packages/project/src/load.ts`, `packages/plant/*`, ngưỡng/golden hiện có, `docs/verify-owner-guide.md`.

### OQ mới (OQ-341…360) + tier C còn mở

- OQ-341…360: tier B, xem `open-questions.md` (đầy đủ ở dưới).
- OWNER-INBOX: **không thêm mục mới** — P2.6 không cần quyết định owner; X-003/D-003 đã có (chặn P2.7, không chặn P2.6); PL-E001 drift chỉ ghi nhận (OQ-359), không cần owner quyết ở P2.6.
- Đề xuất ngoài phạm vi (ghi lại, không làm): suggest/apply (P2.7); UI wizard (P2.8); streaming read file > 20k nếu smoke đỏ (TC-3); tự tạo controller khi IO-W020 (P2.8 hoặc flag CLI sau).


## §31 — P2.7 — Auto-suggest thiết bị (§9) + CLI `vcs suggest` (PLAN)

> **Prompt (M2 §13, ngày 12):** "Theo mục 9, cài thuật toán gợi ý đúng 6 bước, lấy role/synonym trực tiếp từ `plant/registry`. Mọi suggestion có `reasons`. Chạy trên fixture 300 tín hiệu và in bảng precision theo role/model; đạt ngưỡng 11.3. Không "học" bằng LLM hay mạng ngoài."
>
> **Branch:** `m2/p2.7-auto-suggest` (tách từ `7d62668`, tip nhánh P2.6 = `develop` trên GitHub sau merge PR #37).
> **Trạng thái:** ☑ plan → ☑ implement (commit 1–6 + fix smoke cd52c2d) → ☑ gate (xanh, xem kết quả commit 7) → ☐ PR → ☐ merge. **X-003 ĐÃ QUYẾT B 2026-11-26 21:55: chưa có file I/O thật lúc này — acceptance thật UNVERIFIED tới khi có dữ liệu, M2 ký sau** (TC-2 không còn là đo thật mà là ghi nhận hoãn đo ở commit 7).
> **Phạm vi:** §9 (suggest 6 bước + apply + roleOverrides) + §10 CLI (`vcs suggest [--accept-confident]`, `vcs plant validate`) + §11.3 (nghiệm thu thống kê trên fixture) + §12 (chốt ngưỡng import 20k ≤ 10 s, đã validate + suggest). Ground truth: fixture 300 tín hiệu + `expected.yaml` của P2.5 (177 role-known + 123 extra role null) + registry model P2.2/P2.3 (synonyms/descKeywords) + `plant/naming.yaml` mới (quy ước cement-default theo §4.3).
> **Prompt:** M2 §13 ngày 12 (trích ở trên); ngày 13–14 (UI wizard) thuộc P2.8, không làm ở đây.

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- M2 §9 (thuật toán 6 bước cố định + interface `Suggestion`/`SuggestResult` + §9.3 apply + §9.4 bảng mã PL-*), §10 CLI (`vcs suggest [--accept-confident]`, `vcs plant validate`), §11.3 (nghiệm thu thống kê: (a) ≥90% equipment+role, (b) ≥95% model, (c) 100% địa chỉ, (d) 100% lỗi cố ý phát hiện, 0 báo nhầm dòng sạch), §12 (import XLSX 20 000 dòng → kết quả đã validate + suggest ≤ 10 s), §14 (#4), §15 (heuristic có giải thích; không ML/LLM trong M2), §16 mục 1 (owner cung cấp I/O list thật + quy ước tên), §4.3 (`plant/naming.yaml`: `tagPattern`, `equipmentIdTemplate`, `equipmentCodeToModel`, `roleOverrides`), §4.4 (profile).
- **X-003 CHƯA có:** không có thư mục `fixtures-real/`; OWNER-INBOX §3 X-003 chưa tick; D-003 (chính sách dữ liệu) chưa quyết (cả 2 lựa chọn chưa tick); STATE §46 P2.7 "cần X-003"; AMENDMENTS E8 (dữ liệu thật trước P2.7/P3.5/P4.4/P5.7). Xem mục "X-003" dưới.
- `packages/plant/src/registry.ts`: `RoleDef` có `synonyms: string[]` + `descKeywords: string[]`; 9 model đã đăng ký (8 trong fixture + `damper` derive từ `valve_ctrl`, OQ-298). OQ-301 (quy ước hậu tố mirror §7.1 cho synonym, tier B) vẫn mở. Bảng role bắt buộc/tùy chọn (đọc code thật, script đếm): motor_dol bắt buộc {runCmd DO, runFb DI}, tùy chọn {ready, remote, overloadOk, currentFb}; motor_vfd bắt buộc {runCmd DO, speedRef AO, runFb DI, speedFb AI}, tùy chọn {ready, vfdFaultOk, remote, currentFb}; valve_onoff bắt buộc {openCmd DO, openLs DI, closedLs DI}, tùy chọn {closeCmd, fault}; valve_ctrl bắt buộc {posRef AO, posFb AI}, tùy chọn {fault, closedLs, openLs}; damper = valve_ctrl (derive); analog_sensor bắt buộc {raw AI}; switch_di bắt buộc {di DI}; **silo_bin KHÔNG có role bắt buộc nào** (cả 4 role đều optional — xem OQ-363); conveyor_simple = motor_dol + {zeroSpeed, pullCord} (cả 2 optional, OQ-292) → bắt buộc {runCmd, runFb}.
- `packages/schemas/src/naming.ts`: chỉ có `namingConfigSchema` (template `{n}` sinh tên tag, dùng ở `import-profile.ts` — KHÔNG được đụng). **Schema quy ước §4.3 (`tagPattern`/`equipmentCodeToModel`/`roleOverrides`) CHƯA tồn tại ở đâu; không code nào đọc `naming.yaml`; không có file `plant/naming.yaml` trong repo.**
- **Chưa có code suggest nào:** grep `suggest` chỉ ra `suggestMapping` (P2.5, mapping cột) + `suggest()` gợi ý key YAML — không có `suggest.ts`, không có `tagPattern`, không có `equipmentCodeToModel`.
- P2.6 để lại cho P2.7: `normalizeImport` + `validateImport` là hàm thuần, export từ `@vcs/importers` (dùng làm đầu vào suggest); `NormalizedSignal.tagDef: TagDef | null` (record lỗi không dựng được TagDef); `ValidateResult` có stats + diagnostics; diff/commit/report dùng cho apply. PL-E004/PL-E010 (§9.4) CHƯA có trong code.
- **Drift mã PL-* ở `validatePlantConfig` (`packages/plant/src/engine.ts:148–280`) — kiểm tra sau áp dụng (§9.3) dùng hàm này NGUYÊN VẸN, không đổi mã (OQ-359 tiền lệ, xem OQ-371):**

  | Kiểm tra §9.3 | Mã spec §9.4 | Mã code thật |
  |---|---|---|
  | Thiếu role bắt buộc | PL-E001 | **PL-E003** (`Thiếu tag bắt buộc cho role…`, engine.ts:212) |
  | Tag gán trùng (1 tag → 2 role) | PL-E003 | **PL-E001** (engine.ts:232) |
  | Kind tag không khớp role | PL-E004 | **PL-E002** (engine.ts:223) |
  | Role trỏ tag không tồn tại | PL-E002 | **TAG-E003** (engine.ts:223) |
  | Tham số sai schema | PL-E010 | **PL-E001** (engine.ts:196) |
  | Role analog thiếu range | PL-E012 | PL-E012 ✓ (engine.ts:244) |
  | Link tạo vòng | PL-E020 | PL-E020 ✓ |

  Ngoài ra: role optional chưa gán → PL-W001 (warning, không chặn); Real → PL-W020 (OQ-239).
- CLI (`apps/cli/src/commands/index.ts` + `plant.ts`): subcommand `plant` chỉ có `run`; **chưa có `vcs plant validate`, chưa có `vcs suggest`**. Các lệnh khác nhận `[dir]` tùy chọn (mặc định cwd), exit 0/1/2/3 theo convention repo.
- Dependency-cruiser: rule `importers-deps` cho phép importers ← {schemas, plant, importers} — `suggest.ts` trong `@vcs/importers` được import registry từ `@vcs/plant`, không cần đổi rule.
- Fixture — đo bằng script trên `fixtures/io-list-300.csv` + `expected.yaml` (không đoán): **50 nhóm thiết bị** (motor_dol 8, motor_vfd 4, valve_onoff 6, valve_ctrl 3, analog_sensor 14, switch_di 10, silo_bin 3, conveyor_simple 2); **cả 300 tag đều khớp `tagPattern`** (bước 1 fallback không được fixture bao phủ — test tổng hợp); **6 tín hiệu có prefix tag ≠ equipment ground-truth** (cùng 6 dòng mà cột `Equipment` cũng lệch theo prefix — fallback (a) không cứu được), trong đó **2 tín hiệu có role**: `CR01_MV02_REMOTE` (ground truth FCV01 posFb; có 2 dòng cùng tên — 1 là remote thật của MV02 desc "Remote mode" DI, 1 là bản dup desc "Position feedback" AI) và `CR01_SS01_TEST` (ground truth CR02_BC02 zeroSpeed); **trần đạt được của §11.3(a) = 175/177 = 98,9%** (xem bảng 5). 6 dòng trùng tag (IO-E001) gồm cả 2 trường hợp lệch prefix trên — suggest gặp cả 2 bản ghi cùng tên (xem OQ-365).
- Generator 20k (`scripts/gen-io-fixture.ts`, `signalCount: 20000`): tag `SM01_<CODE><nn>_<suffix>`, tất cả khớp `tagPattern`, nhóm ~10 tín hiệu/thiết bị — suggest không có nhóm khổng lồ; rủi ro perf chỉ ở fallback LCP nếu làm ngây thơ O(n²) (xem OQ-368).
- docgen (`scripts/gen-equipment-docs.ts`, `docs:equipment`): render `synonyms` vào `docs/equipment/*.md`, KHÔNG render `descKeywords` — mở rộng descKeywords (OQ-364) không đổi docs sinh ra, không cần regen.

### Tóm tắt hiểu biết (≤ 8 dòng)

1. P2.7 cài thuật toán §9.2 đúng 6 bước (parse tag → gom nhóm → suy model → gán role → confidence → mồ côi), lấy synonym/descKeywords trực tiếp từ registry; mọi suggestion có `reasons`.
2. Đầu vào suggest là `NormalizedSignal[]` của P2.6 (đã normalize + validate); CLI `vcs suggest` chạy trên project đã commit (đọc `tags.yaml`), không đọc file import thô.
3. `plant/naming.yaml` (mới, §4.3) chứa `tagPattern` + `equipmentCodeToModel` + `roleOverrides`; thiếu file → dùng mặc định cement-default trong code + warn.
4. Apply = ghi `equipment.yaml` (params mặc định + signals map) + cập nhật `equipment`/`role` trong `tags.yaml` (qua machinery diff/commit P2.6); kiểm tra sau áp dụng bằng `validatePlantConfig` nguyên vẹn (mã thực tế khác spec §9.4 — ghi nhận, không đổi).
5. Nghiệm thu trên fixture: (a) ≥90% equipment+role trên 177 tín hiệu có role (trần 98,9% do 2 tín hiệu lệch prefix), (b) ≥95% model trên 50 thiết bị; (c)/(d) là hồi quy P2.6.
6. Ngưỡng §12 ≤ 10 s cho 20k dòng (đã validate + suggest) CHỐT ở P2.7 (OQ-357) — đo pipeline đầy đủ, không hạ ngưỡng nếu suggest chậm (TC-3).
7. X-003 chưa có: implement làm hết được; chỉ đo acceptance 90% trên dữ liệu thật là chặn (TC-2) — fixture chỉ là proxy, không được coi là bằng chứng cho dữ liệu thật.
8. Không ML/LLM, không học từ dữ liệu (trừ `roleOverrides` do người dùng ghi tường minh, học ở P2.8 UI — xem OQ-370).

### X-003 — trạng thái và ranh giới chặn (đọc trước khi implement)

- **Chưa có** (bằng chứng: không có `fixtures-real/`; OWNER-INBOX §3 X-003 chưa tick; D-003 chưa quyết).
- **Làm được KHÔNG cần X-003 (commit 1–6):** toàn bộ engine suggest + `naming.yaml` mặc định + CLI `vcs suggest` + apply + `vcs plant validate` + đo precision trên fixture + smoke 20k. Fixture 300 là dữ liệu làm việc hợp lệ cho code + test (E8).
- **CHẶN chờ X-003 (TC-2):** (1) đo acceptance §11.3(a)/(b) trên I/O list thật (≥90%/≥95%); (2) hiệu chỉnh `naming.yaml`/`synonym`/`descKeywords` theo quy ước tên thật; (3) ký nghiệm thu M2 §14 #4 trên dữ liệu thật (G2). **Không dùng số fixture để tuyên bố đạt 90% trên dữ liệu thật** — fixture là proxy theo đúng chữ spec §11.3, nhưng OWNER-INBOX X-003 + M2 §16 mục 1 + E8 đều nói fixture "chỉ là xấp xỉ"; con số fixture chỉ chứng minh engine chạy đúng spec, không chứng minh đúng với quy ước tên thật.
- **OWNER-INBOX:** thêm mục X-003/P2.7 (mục mới trong §3, xem OQ-380) — mô tả chính xác cần gì (định dạng, số lượng tối thiểu, ẩn danh, cách giao). D-003 vẫn mở từ trước (không tạo mục mới cho D-003).

### Phạm vi

**Làm:**
- `namingConventionSchema` (zod, §4.3) + `DEFAULT_NAMING_CONVENTION` (cement-default, đúng ví dụ spec §4.3) + loader `loadNamingConvention(projectDir)` (thiếu file → mặc định + warn; file lỗi → exit 2) + `examples/motor-interlock/plant/naming.yaml` (bản mặc định để CLI chạy được trên ví dụ).
- `suggest.ts` trong `@vcs/importers`: `parseTag` (bước 1) + `groupSignals` (bước 2) + `scoreModel` (bước 3) + `assignRoles` (bước 4, ghép tham lam) + `equipmentConfidence` (bước 5) + `suggest` (bước 6, orchestration) + types `Suggestion`/`SuggestResult` đúng §9.1.
- Mở rộng `descKeywords` vi/de trong định nghĩa model (OQ-364, bảng 6 — chỉ thêm từ khóa, không đổi synonym/step; docgen không render descKeywords nên không đổi docs).
- Precision harness: test chạy pipeline thật trên fixture → `suggest()` → so `expected.yaml`, in bảng per-role/per-model; assert (a) ≥160/177, (b) ≥48/50; hồi quy (c) 300/300 địa chỉ, (d) counts P2.6 (IO-E001 ×6, IO-E011 ×12, IO-W030 ×23).
- Apply: `applySuggestions` — ghi `equipment.yaml` (instance mới: params mặc định model + signals map; instance đã có: cập nhật signals, giữ params) + cập nhật `equipment`/`role` trong `tags.yaml` (qua `applyCommit`/safety net P2.6) + kiểm tra sau áp dụng bằng `validatePlantConfig` (mã thực tế, xem bảng drift); idempotent (apply 2 lần → không đổi).
- CLI `vcs suggest [dir] [--accept-confident] [--json]` + `vcs plant validate [dir]` (subcommand mới trong `plant.ts`); exit 0/1/2/3 (xem OQ-372/376).
- Smoke 20k pipeline đầy đủ (read→validate→suggest→diff) ≤ 10 s; chốt ngưỡng §12 ở P2.7 (OQ-373).
- Test: ≥80 test mới (tổng ~2840); gate `lint && typecheck && depcheck && test && review:cheats` + `docs:diagnostics --check` + build 3/3; không e2e (không UI — e2e ở P2.8).

**Không làm (ghi lại, không chạm):**
- Học `roleOverrides` từ lựa chọn người dùng (ghi lại ở P2.8 UI — CLI không có bước sửa tay để học; cơ chế ĐỌC overrides thì có, xem OQ-370).
- UI wizard / Plant Designer tab Suggestions (P2.8); streaming read file > 20k (chỉ đo, trừ khi smoke đỏ — TC-3).
- Đổi mã PL-* trong `validatePlantConfig` cho khớp spec §9.4 (drift OQ-359 — cần SCR riêng, không làm ở P2.7; xem OQ-371).
- Đổi synonym hiện có trong model defs (chỉ THÊM descKeywords vi/de — synonym đã có quy ước OQ-301); đổi `namingConfigSchema` (template sinh tên, việc khác); đổi ngưỡng/golden hiện có.
- Tự tạo controller khi IO-W020 (P2.6 đã warn; tạo là việc P2.8 hoặc flag CLI sau).
- Đo acceptance trên dữ liệu thật (chặn TC-2 — chờ X-003); dùng fixture làm bằng chứng thay dữ liệu thật.

### Thiết kế

**Layout (mới trong `@vcs/importers` + `@vcs/schemas`, không đụng package khác ngoài CLI):**

```
packages/schemas/src/naming.ts          # + namingConventionSchema + DEFAULT_NAMING_CONVENTION (mới; giữ nguyên namingConfigSchema)
packages/importers/src/io-list/
  naming.ts                             # loadNamingConvention(projectDir) — đọc plant/naming.yaml, lỗi → Diagnostic/throw
  naming.test.ts
  suggest.ts                            # parseTag, groupSignals, scoreModel, assignRoles, equipmentConfidence, suggest
  suggest.test.ts                       # unit 6 bước + synthetic (fallback, tie, 0-required, dup tag)
  suggest.precision.test.ts             # harness fixture: pipeline thật → suggest → so expected.yaml, bảng per-role/per-model
  apply.ts                              # applySuggestions — ghi equipment.yaml + cập nhật tags.yaml + validatePlantConfig
  apply.test.ts                         # idempotence, từ chối khi lỗi, instance đã có giữ params
packages/plant/src/models/*.ts          # + descKeywords vi/de (OQ-364, dữ liệu — không đổi step/synonym)
apps/cli/src/commands/suggest.ts        # vcs suggest [dir] [--accept-confident] [--json]
apps/cli/src/commands/suggest.test.ts
apps/cli/src/commands/plant.ts          # + subcommand `validate` (vcs plant validate [dir])
apps/cli/src/commands/index.ts          # đăng ký `suggest`
examples/motor-interlock/plant/naming.yaml   # bản mặc định cement-default (để CLI chạy được trên ví dụ)
```

**Kiểu (đúng M2 §9.1, thêm trường truy vết):**

```ts
interface Suggestion {
  equipmentId: string; model: string; confidence: number;   // 0..1
  signals: { tag: string; role: string; confidence: number; reasons: string[] }[];
  missingRequiredRoles: string[]; unusedOptionalRoles: string[];
  status: 'confident' | 'review' | 'unmatched';              // ≥0.8 | 0.5–0.8 | <0.5 (so với eps 1e-9, OQ-361)
  modelCandidates?: { model: string; score: number }[];       // top-2 khi chênh ≤ 0.1 (OQ-367)
}
interface SuggestResult {
  suggestions: Suggestion[];
  unassignedTags: { tag: string; reasons: string[] }[];
  stats: { totalTags: number; assignedTags: number; confident: number; review: number; unmatched: number };
}
```

**Thứ tự pipeline (CLI `vcs suggest` trên project; harness fixture dùng cùng hàm, khác nguồn đầu vào):**

1. CLI: đọc `tags.yaml` của project (đã commit, đã dedup theo định nghĩa) → `TagDef[]` → chuyển thành `NormalizedSignal[]` (tag/kind/description/address/controller/equipment cột nếu có). Harness: fixture CSV → read → detectHeader → suggestMapping → gridToRecords → transform → `normalizeImport` → `NormalizedSignal[]` (không qua commit — đo trong bộ nhớ).
2. `loadNamingConvention(projectDir)` (thiếu file → mặc định + warn stderr; file lỗi zod → exit 2).
3. `suggest(signals, naming, registry)` → `SuggestResult` (thuần, tất định: không `Date.now`/`Math.random`; thứ tự sort ổn định theo tên tag).
4. In bảng (text) hoặc JSON (`--json`); `--accept-confident` → `applySuggestions` (chỉ status confident) → kiểm tra `validatePlantConfig` → lỗi thì từ chối ghi (exit 1), warn thì ghi kèm report.
5. Ghi `equipment.yaml` + cập nhật `tags.yaml` qua safety net `tagsFileSchema.parse` (mirror P2.6 commit — tags.yaml fail load thì từ chối ghi).

**Quy tắc tính điểm (mặc định tier B — spec §9.2 không định nghĩa hết, xem OQ):**

- **Bước 1 parse:** thử `tagPattern` trước → `{area, eqcode, roleToken}`; không khớp → cột `equipment` (nếu có, tách `equipmentId` từ giá trị cột — dạng `{area}_{eqcode}` hoặc nguyên chuỗi làm key); không có → tách theo `_ - .`, lấy **tiền tố chung dài nhất với các tag khác** làm `equipmentKey` (OQ-368: chỉ so trong cùng bucket token đầu tiên, không O(n²)). Ghi `reason` cho mỗi tag (pattern/equipment-column/lcp).
- **Bước 3 model score (thô, chưa chuẩn hóa):** `+0.5` nếu tiền tố chữ của eqcode khớp `equipmentCodeToModel` — **chỉ model khớp DÀI NHẤT được +0.5** ("MV" thắng "M", OQ-369); `+0.4 × coverage` với coverage = tỷ lệ role bắt buộc có ≥ 1 tín hiệu trong nhóm đạt điểm role ≥ 0.4 cho role đó (tính bằng scoring bước 4, trước greedy — OQ-366); tín hiệu thừa: **−0.1 mỗi tín hiệu không gán được cho role nào (điểm tốt nhất < 0.4), tối đa −0.3**; signature (OQ-362): `+0.3` cho MỖI chữ ký khớp (AO+runCmd → motor_vfd; hai LS → valve_onoff; chỉ có AI → analog_sensor; chỉ có 1 DI → switch_di; posRef AO → valve_ctrl) và `−0.2` cho motor_dol khi có AO+runCmd. "Chỉ có AI/1 DI" xét trên toàn bộ tín hiệu của nhóm (kể cả thừa).
- **Bước 4 role score:** exact synonym (token chuẩn hóa == synonym, không phân biệt hoa/thường) `+0.6`; chứa ở biên token `+0.4` (token chứa synonym ở đầu/cuối/giữa với phân cách `_ - .`, vd `RUN_CMD_1` chứa `RUN_CMD`); `roleOverrides` khớp exact → tính như exact `+0.6` cho role đó và chặn exact của role khác trên cùng token (OQ-370); descKeywords `+0.2` theo quy tắc (OQ-364); kind khớp `+0.2`, kind không khớp `−0.5`. Ghép tham lam theo điểm giảm dần, hòa điểm → tên tag asc rồi row asc; mỗi role tối đa 1 tín hiệu; tín hiệu < 0.4 cho mọi role → `unassignedTags`. Role confidence = `clamp(score, 0, 1)` (OQ-367).
- **Bước 5 confidence thiết bị:** `0.5 × modelScoreChuẩnHóa + 0.5 × trung bình confidence role − 0.15 × số role bắt buộc thiếu`; **modelScoreChuẩnHóa = `clamp(rawModelScore, 0, 1)`** (OQ-361 — xem bảng 1: raw 0.6 → 0.6); phân loại `confident ≥ 0.8`, `review 0.5–0.8`, `unmatched < 0.5`, **so sánh với eps 1e-9** (0.5×0.6+0.5×1.0 = 0.7999999999999999 ở IEEE754 — không có eps sẽ rớt khỏi confident, xem bảng 1); **chênh model ≤ 0.1 → status review bất kể confidence** (bảng 4).
- **Bước 6 mồ côi:** tag không thuộc nhóm nào có model → `unassignedTags` với `reasons[]` (vd "no equipment group", "no role ≥ 0.4", "invalid record (tagDef null)", "duplicate tag — role taken by row N").
- **Coverage khi model không có role bắt buộc (silo_bin):** tỷ lệ = **1.0** (OQ-363 — không role nào thiếu).
- **Đầu vào suggest:** chỉ record có `tagDef` non-null (record lỗi IO-E002/IO-E010 không dựng được TagDef → bỏ qua, vào `unassignedTags` với lý do mã lỗi); record có diagnostic khác (IO-E001 dup, IO-E011 overlap…) vẫn suggest bình thường (OQ-365).

### Bảng tính tay

**Bảng 1 — CR01_M01 (motor_dol, fixture dòng 7–16: 6 tín hiệu có role + 4 thừa TEMP/VIB/PWR/ESTOP).** Tất cả 10 tag khớp `tagPattern` → area CR01, eqcode M01.

| Bước | Tính | Kết quả |
|---|---|---|
| 3 — model score | motor_dol: prefix `M` +0.5; required {runCmd, runFb} phủ 2/2 → +0.4; thừa 4 × −0.1, cap −0.3; signature 0 | **0.6** |
| 3 — đối thủ | motor_vfd: prefix 0 (chỉ khớp dài nhất `M` được +0.5, `MV` không khớp `M01`); required phủ 2/4 (runCmd ✓, runFb ✓, speedRef ✗, speedFb ✗ — CUR chỉ đạt 0.2 cho speedFb) → +0.2; signature 0; thừa −0.3 | **−0.1** (chênh 0.7 → không review) |
| 4 — RUN_CMD → runCmd | exact `RUN_CMD` +0.6; kind DO=DO +0.2; desc "Laufbefehl" chứa de `lauf` (prefix, len 4) +0.2 | **1.00** |
| 4 — RUN_FBK → runFb | exact `RUN_FBK` +0.6; kind DI +0.2; desc "Run feedback" chứa `run`/`feedback` +0.2 | **1.00** |
| 4 — READY → ready | exact +0.6; kind +0.2; desc "San sang" chứa vi `sẵn sàng` (strip dấu → "san sang", phrase) +0.2 | **1.00** |
| 4 — REMOTE → remote | exact +0.6; kind +0.2; desc "Remote mode" chứa `remote` +0.2 | **1.00** |
| 4 — OVL_OK → overloadOk | exact +0.6; kind +0.2; desc "Overload OK" chứa `overload` +0.2 | **1.00** |
| 4 — CUR → currentFb | exact `CUR` +0.6; kind AI +0.2; desc "Dong dong co" chứa vi `dòng` (strip dấu → "dong", whole-word) +0.2 | **1.00** |
| 4 — TEMP/VIB/PWR/ESTOP | điểm tốt nhất 0.2 (chỉ kind khớp, vd TEMP vs currentFb: kind AI +0.2, synonym/desc 0) < 0.4 | **unassigned** |
| 5 — confidence | 0.5 × clamp(0.6) + 0.5 × 1.00 − 0.15 × 0 = **0.80** → **confident** (eps 1e-9; float thô 0.7999999999999999 < 0.8 — KHÔNG có eps sẽ thành review) | confident |
| Kết quả | equipment đúng, 6/6 role đúng | (a) +6, (b) +1 |

**Bảng 2 — CR01_MV01 (motor_vfd, 11 tín hiệu: 8 có role + 3 thừa TEMP/VIB/PWR).**

| Bước | Tính | Kết quả |
|---|---|---|
| 3 — model score | motor_vfd: prefix `MV` +0.5 (khớp dài nhất, thắng `M`); required 4/4 → +0.4; signature AO+runCmd +0.3; thừa 3 × −0.1 = −0.3 | **0.9** |
| 3 — đối thủ | motor_dol: prefix 0 (chỉ khớp dài nhất được +0.5); required 2/2 → +0.4; signature AO+runCmd → −0.2; thừa −0.3 | **−0.1** (chênh 1.0 → không review) |
| 4 — 8 role | RUN_CMD "Run command" 1.00; SPEED_REF "Speed setpoint" 1.00 (exact + kind AO + `speed`/`setpoint`); RUNNING "Run feedback" 1.00; SPEED_FB "Speed feedback" 1.00; READY "Ready" 1.00; VFD_OK "VFD fault OK" 1.00 (`vfd` whole-word); REMOTE "Remote mode" 1.00; CUR "Dong dong co" 1.00 (`dòng`) | avg **1.00** |
| 5 — confidence | 0.5 × 0.9 + 0.5 × 1.00 = **0.95** → **confident** | confident |
| Kết quả | equipment đúng, 8/8 role đúng | (a) +8, (b) +1 |

**Bảng 3 — CR01_LT01 (analog_sensor, 2 tín hiệu) + CR01_BIN01 (silo_bin, 7 tín hiệu).**

| Nhóm | Bước 3 | Bước 4 | Bước 5 |
|---|---|---|---|
| LT01 | prefix `LT` +0.5; required {raw} phủ 1/1 → +0.4; thừa BYPASS 1 × −0.1; signature "chỉ có AI" KHÔNG kích (nhóm có AI + DI) → 0. Tổng **0.8** | RAW "Measured value": exact `RAW` +0.6, kind AI +0.2, `measure` (len 7) là prefix của "measured" +0.2 → **1.00**. BYPASS vs raw: kind DI≠AI −0.5 → unassigned | 0.5×0.8 + 0.5×1.00 = **0.90** → confident |
| BIN01 | prefix `BIN` +0.5; required 0/0 → **mặc định 1.0** → +0.4 (OQ-363); thừa WEIGHT/TEMP/DUST 3 × −0.1 = −0.3; signature 0. Tổng **0.6** | LEVEL_RAW "Fullstand": exact +0.6, kind +0.2, de `füllstand` +0.2 → 1.00; LEVEL_HIGH "High level" 1.00; LEVEL_LOW "Low level" 1.00; LEVEL_HIGH_HIGH "High-high level" 1.00 | 0.5×0.6 + 0.5×1.00 = **0.80** → confident (eps; nếu coverage mặc định 0.0 thì 0.2 → 0.60 review — nhạy với OQ-363) |

**Bảng 4 — Trường hợp tie tổng hợp (chênh ≤ 0.1 → review bất kể confidence).** Nhóm giả: `XX_M01_RUN_CMD` (DO), `XX_M01_SPEED_REF` (AO), `XX_M01_RUN_FB` (DI), naming mặc định.

| Model | Tính | Điểm |
|---|---|---|
| motor_dol | prefix `M` +0.5; required 2/2 +0.4; signature AO+runCmd → −0.2; thừa 0 | **0.7** |
| motor_vfd | prefix 0 (khớp dài nhất là `M` → dol); required 3/4 (runCmd ✓, speedRef ✓, runFb ✓, speedFb ✗) → +0.3; signature AO+runCmd +0.3; thừa 0 | **0.6** |
| Kết luận | Chênh 0.7 − 0.6 = **0.1 ≤ 0.1 → status review**, cả hai model liệt kê trong `reasons` + `modelCandidates`. Gán role theo model cao nhất (dol): RUN_CMD→runCmd 1.00, RUN_FB→runFb 1.00, SPEED_REF không có role dol (điểm tốt nhất < 0.4) → unassigned. Confidence = 0.5×0.7 + 0.5×1.00 = 0.85 nhưng status vẫn **review** (quy tắc tie thắng phân loại confidence). | review |

**Bảng 5 — Thiết kế đo precision trên fixture (harness, không commit).**

| Chỉ tiêu §11.3 | Mẫu số | Trần đạt được (tính tay) | Ngưỡng assert trong test |
|---|---|---|---|
| (a) equipment + role đúng | 177 tín hiệu có role (OQ-329 tái xác nhận: 123 extra role null LOẠI khỏi mẫu số) | **175/177 = 98,9%** — 2 tín hiệu không thể đúng bằng grouping theo prefix: `CR01_MV02_REMOTE` (ground truth FCV01 posFb) và `CR01_SS01_TEST` (ground truth CR02_BC02 zeroSpeed); cột `Equipment` cũng lệch theo prefix ở cả 6 dòng lệch nên fallback (a) không cứu được | ≥ **160/177 (90,4%)** |
| (b) model đúng | 50 thiết bị | **50/50 = 100%** (2 tín hiệu lệch không đổi model của nhóm chứa chúng) | ≥ **48/50 (96%)** |
| (c) địa chỉ chuẩn hóa đúng | 300 | 300/300 (hồi quy P2.6) | 300/300 |
| (d) lỗi cố ý phát hiện / 0 báo nhầm dòng sạch | counts P2.6 | IO-E001 ×6, IO-E011 ×12, IO-W030 ×23, tổng 41 (hồi quy P2.6) | đúng từng mã |
| Per-model role-known (để debug, không assert riêng lẻ) | dol 48, vfd 32, onoff 30, ctrl 15, analog 14, switch 10, silo 12, conveyor 16 (= 177) | ctrl tối đa 14/15 (mất posFb), conveyor tối đa 15/16 (mất zeroSpeed) | in bảng, không assert |

**Bảng 6 — Mở rộng `descKeywords` vi/de (OQ-364, chỉ THÊM từ khóa — bản dịch generic của nghĩa role, không đào từ fixture).**

| Model / role | Thêm vi | Thêm de |
|---|---|---|
| runCmd | chạy, khởi động | lauf, einschalten |
| runFb | phản hồi chạy, đang chạy | rückmeldung, läuft |
| ready | sẵn sàng | bereit, betriebsbereit |
| remote | từ xa, điều khiển xa | fern |
| overloadOk | quá tải | überlast |
| currentFb | dòng, dòng điện | strom |
| speedRef | tốc độ đặt, đặt tốc độ | drehzahl, sollwert |
| speedFb | tốc độ thực, phản hồi tốc độ | drehzahl, istwert |
| vfdFaultOk | lỗi biến tần | umrichter |
| openCmd / openLs | mở | öffnen / offen |
| closeCmd / closedLs | đóng | schließen / geschlossen |
| fault | lỗi | fehler, störung |
| posRef / posFb | vị trí, đặt vị trí | stellung, sollwert / istwert |
| raw (analog) | đo, giá trị đo | messwert |
| di (switch) | công tắc, tiếp điểm | schalter, kontakt |
| level* (silo) | mức, mức cao, mức thấp, mức rất cao | füllstand, hoch, niedrig |
| zeroSpeed | dừng, đứng yên | stillstand |
| pullCord | giật, khẩn cấp | notzug, reißleine |

Quy tắc khớp desc (OQ-364): chuẩn hóa cả hai phía (lowercase + strip dấu NFKD + gom whitespace); keyword nhiều từ → chứa chuỗi (vd "san sang" trong "san sang"); keyword 1 từ → bằng đúng 1 từ trong mô tả, HOẶC (len ≥ 4) là prefix của 1 từ (vd "measure" ~ "measured", "lauf" ~ "laufbefehl"); keyword ≤ 3 ký tự chỉ khớp whole-word (vd "mo" không khớp "motor"/"remote").

### Mơ hồ (phân loại)

**Tier A (tự quyết, ghi lại):** layout module mới trong `@vcs/importers` (không đụng package khác ngoài schema + CLI); `Suggestion`/`SuggestResult` đúng §9.1 + trường `modelCandidates`; thứ tự pipeline CLI ở trên; `vcs suggest [dir]` theo convention các lệnh khác (positional dir, mặc định cwd).

**Tier B (mặc định + ghi OQ + "Duyệt sau" trong OWNER-INBOX + tiếp tục):** OQ-361 (chuẩn hóa model score clamp [0,1] + eps 1e-9); OQ-362 (signature +0.3 mỗi chữ ký, dol −0.2 khi AO+runCmd); OQ-363 (coverage 0 required role = 1.0); OQ-364 (descKeywords vi/de + quy tắc khớp); OQ-365 (nguồn đầu vào suggest + record tagDef null + dup tag); OQ-366 (định nghĩa coverage + tín hiệu thừa); OQ-367 (role confidence clamp + tie-break greedy + modelCandidates); OQ-368 (LCP fallback có giới hạn); OQ-369 (chỉ khớp dài nhất được +0.5 prefix); OQ-370 (apply + roleOverrides chỉ đọc ở P2.7, học ở P2.8); OQ-371 (post-apply check dùng `validatePlantConfig` nguyên vẹn, mã thực tế); OQ-372 (`vcs suggest` contract); OQ-373 (chốt ngưỡng §12 ≤ 10 s ở P2.7); OQ-374 (mẫu số precision 177 + trần 98,9%); OQ-375 (`plant/naming.yaml` + mặc định khi thiếu); OQ-376 (`vcs plant validate`); OQ-377 (damper trong scoring); OQ-378 (reasons cho unassigned); OQ-379 (học roleOverrides ở P2.8, không phải P2.7 CLI); OQ-380 (giao thức đo X-003 khi dữ liệu về).

**Tier C (chặn — dừng phần bị chặn, báo owner, không tự đổi):**
- **TC-1:** precision trên fixture < ngưỡng §11.3 ((a) < 160/177 hoặc (b) < 48/50) sau khi implement xong → DỪNG, không hạ ngưỡng, không sửa `expected.yaml`, báo owner kèm bảng per-role/per-model (nguyên nhân thường là synonym/descKeyword thiếu hoặc hiểu sai thuật toán — sửa dữ liệu/thuật toán, không sửa số).
- **TC-2:** X-003 chưa về khi tới bước nghiệm thu → DỪNG bước đo trên dữ liệu thật; P2.7 vẫn merge được với bằng chứng fixture (ghi rõ "UNVERIFIED trên dữ liệu thật" ở STATE + acceptance); không tuyên bố đạt 90% thật, không dùng fixture làm bằng chứng thay.
- **TC-3:** smoke 20k pipeline đầy đủ > 10 s sau 3 lần tối ưu → DỪNG, đề xuất thu hẹp (vd cache scoring, giới hạn LCP) — không hạ ngưỡng §12.

### Test target + gate

- Test mới **≥ 80** (tổng ~2840): suggest unit (parse/group/score/assign/confidence, synthetic fallback/tie/0-required/dup) ~50; naming (schema + loader + mặc định) ~8; precision harness (fixture, bảng per-role/per-model, assert (a)/(b) + hồi quy (c)/(d)) ~10; apply (idempotence, từ chối khi lỗi, giữ params) ~10; CLI suggest + plant validate ~8; coverage `packages/importers/src/**` lines 85 (ngưỡng hiện có).
- Gate: `lint && typecheck && depcheck && test && review:cheats` + `docs:diagnostics --check` + `build` 3/3; không e2e (không UI). Smoke 20k (read→validate→suggest→diff) ≤ 10 s, ghi phân rã thời gian theo chặng (read/validate/suggest/diff).
- Precision harness chạy trong `vitest` (không phải script ngoài): đọc fixture thật qua pipeline P2.5/P2.6, so `expected.yaml` bằng code (không hard-code số 177/175 vào test ngoài assert ngưỡng — bảng per-role in ra console/log để đọc).

### Rủi ro top-3

1. **Confidence calibration (OQ-361/363):** công thức §9.2 + fixture nhiều tín hiệu thừa đẩy confidence về biên 0.80 (bảng 1/3) — sai mặc định chuẩn hóa là đổi cả confident/review trên diện rộng. Giảm bằng bảng tính tay 4 ví dụ + test ghim đúng các số đó (0.80/0.95/0.90/0.80) + eps 1e-9.
2. **descKeywords vi/de (OQ-364):** từ khóa sai/thiếu làm role mất +0.2 nhưng KHÔNG đổi đúng/sai (vẫn ≥ 0.8 nhờ exact+kind) — rủi ro thấp cho precision, cao cho confident rate. Giảm bằng bảng 6 (bản dịch generic) + test ghim từng ví dụ (Laufbefehl/San sang/Dong dong co/Storung/Offnen Befehl).
3. **X-003 không về (TC-2):** M2 §14 #4 không ký được trên dữ liệu thật dù P2.7 merge — giảm bằng tách rõ implement (làm được) khỏi acceptance thật (chặn), ghi UNVERIFIED thay vì tuyên bố đạt.

### Commit plan (7 commit, mỗi commit gate xanh)

1. `feat(schemas): naming.yaml schema + default cement-default + loader` — `namingConventionSchema` + `DEFAULT_NAMING_CONVENTION` (đúng ví dụ §4.3) trong `packages/schemas/src/naming.ts` (giữ nguyên `namingConfigSchema`); `loadNamingConvention` trong `@vcs/importers`; `examples/motor-interlock/plant/naming.yaml` (bản mặc định). OQ-375.
2. `feat(importers): suggest bước 1–2 (parse tag + gom nhóm)` — `parseTag` (tagPattern → equipment column → LCP có giới hạn, OQ-368) + `groupSignals`; test synthetic fallback (không khớp pattern, cột equipment trống, LCP). OQ-368/369.
3. `feat(importers): suggest bước 3–5 (model score + gán role + confidence)` — `scoreModel` + `assignRoles` (greedy) + `equipmentConfidence` + mở rộng `descKeywords` vi/de (OQ-364, bảng 6); test ghim bảng 1–4 đúng từng số (0.80/0.95/0.90/0.80 + tie review). OQ-361/362/363/364/366/367.
4. `feat(importers): suggest bước 6 + precision harness trên fixture` — `suggest()` orchestration + `unassignedTags` + stats + test precision (bảng per-role/per-model, assert (a) ≥160/177, (b) ≥48/50, hồi quy (c)/(d)). OQ-374/378.
5. `feat(importers+cli): apply suggestion + vcs plant validate` — `applySuggestions` (ghi equipment.yaml + cập nhật tags.yaml qua safety net + `validatePlantConfig` kiểm tra sau, mã thực tế OQ-371) + subcommand `vcs plant validate`; test idempotence + từ chối khi lỗi. OQ-370/371/376.
6. `feat(cli): vcs suggest [--accept-confident]` — wiring CLI + in bảng/JSON + exit code + smoke 20k pipeline đầy đủ ≤ 10 s (chốt ngưỡng §12, OQ-373). OQ-372/373.
7. `docs(m2): P2.7 kết quả + đóng OQ-361…379 (X-003 ở lại)` — chỉ docs: số test, precision thật, smoke thật, OQ đóng/mở; OQ-380 (X-003) KHÔNG đóng — chờ dữ liệu thật.

### File mới/sửa

- Mới: `packages/importers/src/io-list/{naming,suggest,apply}.ts` + test; `packages/importers/src/io-list/suggest.precision.test.ts`; `apps/cli/src/commands/suggest.ts` + test; `examples/motor-interlock/plant/naming.yaml`.
- Sửa: `packages/schemas/src/naming.ts` (+ schema mới, không đụng `namingConfigSchema`); `packages/plant/src/models/*.ts` (chỉ thêm `descKeywords`); `apps/cli/src/commands/{plant,index}.ts`; `docs/STATE.md` §31; `docs/open-questions.md` (OQ-361…380); `docs/OWNER-INBOX.md` (mục X-003/P2.7 + §0).
- Không sửa: `packages/schemas/src/tags.ts`, `packages/plant/src/engine.ts` (đặc biệt `validatePlantConfig` + mã PL-*), `packages/importers/src/io-list/{address,normalize,validate,diff,commit,report}.ts`, ngưỡng/golden hiện có, `docs/verify-owner-guide.md`.

### OQ mới (OQ-361…380) + tier C còn mở

- OQ-361…380: tier B, xem `open-questions.md` (đầy đủ ở dưới). OQ-380 (X-003) là tier C về acceptance, không phải tier B.
- OWNER-INBOX: **thêm mục X-003/P2.7** (mục mới trong §3 — mô tả chính xác dữ liệu cần, xem OQ-380); D-003 vẫn mở từ trước (không tạo mục mới); không có quyết định owner nào khác cần ở P2.7 — implement không chặn.
- Đề xuất ngoài phạm vi (ghi lại, không làm): UI wizard + tab Suggestions + học roleOverrides từ dropdown (P2.8); streaming read file > 20k nếu smoke đỏ (TC-3); SCR đổi mã PL-* cho khớp spec §9.4 (cần quyết riêng, không làm ở P2.7); tự tạo controller khi IO-W020 (P2.8 hoặc flag CLI sau).

### Kết quả triển khai (điền sau khi implement — commit 6)

#### Kết quả commit 1 — `feat(schemas,importers): naming.yaml schema + loader + ví dụ (§4.3)`
- `packages/schemas/src/naming.ts`: `namingConventionSchema` (zod, `convention`/`tagPattern`/`equipmentIdTemplate`/`equipmentCodeToModel`/`roleOverrides`, mọi trường có default) + `DEFAULT_TAG_PATTERN` + `DEFAULT_EQUIPMENT_CODE_TO_MODEL` (20 mục, đúng ví dụ §4.3) + `DEFAULT_NAMING_CONVENTION = namingConventionSchema.parse({})`. `namingConfigSchema` cũ giữ nguyên, không đụng.
- `packages/importers/src/io-list/naming.ts`: `parseNamingConvention` (YAML → zod, lỗi → `NamingConventionError`) + `loadNamingConvention` (thiếu file → mặc định + warning, `usedDefault: true`; file lỗi → throw). `examples/motor-interlock/plant/naming.yaml` = đúng mặc định (parse ra `toEqual(DEFAULT_NAMING_CONVENTION)`).
- Test: `naming.test.ts` **12 passed** (ví dụ §4.3 đầy đủ, `{}` → mặc định, file ví dụ, tagPattern thiếu nhóm đặt tên / RegExp lỗi / template thiếu `{area}`/`{eqcode}` / key map không phải chữ hoa / YAML lỗi cú pháp → throw; loader thiếu file / có file / file lỗi; tagPattern mặc định tách đúng `CR01_MV02_REMOTE`). Typecheck `@vcs/schemas` + `@vcs/importers` xanh.
- OQ-375: code xong, đóng ở commit 6 (theo plan).

#### Kết quả commit 2 — `feat(importers): suggest bước 1–2 (parseTag + groupSignals)`
- `packages/importers/src/io-list/suggest.ts`: `SuggestInput` + `normalizedSignalsToInputs` (errorCode khớp validateImport: tag rỗng/>128 → IO-E002, địa chỉ lỗi → IO-E010, còn lại tagDef null → IO-E003) + `tagDefsToInputs` (equipment từ TagDef, row = thứ tự) + `parseTag` (pattern → cột equipment → LCP fallback; pattern thắng khi tag khớp cả hai) + `groupSignals` (pattern/column lấy equipmentId từ parseTag; LCP: bucket theo first token, mỗi tag lấy LCP dài nhất với 2 neighbour đã sort, cắt tới separator cuối, không candidate → first token; group sort theo equipmentId, tín hiệu sort theo (tag, row)) + helper export `firstToken`/`stripEquipmentPrefix`/`truncateToSeparator`.
- Fixture 300 (đo ở commit 2, neo trong test): **50 group = 50 thiết bị, 300/300 source pattern** (LCP không nổ trên fixture), 0 tagDef-null, 0 errorCode; map cỡ group đã chốt nguyên văn trong test.
- Test: `suggest.test.ts` **16 passed** (parseTag 4 + helper 3 + groupSignals 5 + fixture 1 + converters 3). Lint + typecheck `@vcs/importers` xanh.
- Lệch/quyết định tier A (ghi lại):
  - Test đầu sai expectation (cột equipment với tag khớp pattern): implementation đúng thứ tự plan (pattern trước) — sửa test, không sửa code.
  - `noUncheckedIndexedAccess`: test dùng `.find()` + optional chaining / `.map()`/`.flatMap()` thay cho index `[i]`; `IoRecord` import từ `./transform.js` (không export từ `./normalize.js`).
  - Tag rỗng → group `''` (groupSignals thuần, không lọc; suggest ở commit 4 sẽ đưa vào unassigned vì tagDef null).

#### Kết quả commit 3 — `feat(importers,plant): suggest bước 3–5 (scoreModel + assignRoles + confidence) + descKeywords vi/de`
- `suggest.ts`: `scoreRole` (exact +0.6 / biên +0.4 / descKeywords +0.2 theo OQ-364 / kind +0.2/−0.5; roleOverrides exact +0.6 cho role đó và chặn exact role khác — OQ-370) + `scoreModel` (prefix dài nhất toàn cục +0.5 — OQ-369; coverage 0.4×, 0 required → 1.0 — OQ-363/366; thừa −0.1, cap −0.3; chữ ký +0.3 mỗi cái, dol −0.2 khi AO+runCmd — OQ-362; posRef AO cho cả valve_ctrl và damper — OQ-377) + `assignRoles` (greedy ≥ 0.4, hòa điểm → tag asc, row asc, role asc tie-break cuối) + `equipmentConfidence` (0.5×clamp(raw)+0.5×avg−0.15×thiếu, clamp [0,1]) + `normalizeDescText`/`descKeywordMatches` (lowercase + NFKD + gom whitespace) + `SUGGEST_EPS = 1e-9`.
- `packages/plant/src/models/*.ts` (8 file, chỉ 32 dòng descKeywords): mở rộng vi/de theo Bảng 6 (damper hưởng qua derive từ valve_ctrl); synonym không đổi (diff kiểm: 0 dòng ngoài descKeywords).
- Test: `suggest.test.ts` **33 passed** (16 cũ + 17 mới: desc 4 + scoreRole 4 + scoreModel 6 + assign/conf 2 + descKeywords 1). Bảng 1–3 ghim đúng từng số trên dữ liệu fixture thật (M01 dol 0.6/vfd −0.1; MV01 vfd 0.9/dol −0.1; LT01 analog 0.8; BIN01 silo 0.6; M01 gán 6, thừa 5 kể cả dup row 81; confidence 0.80/0.95/0.65-missing-1). Lint + typecheck `@vcs/importers`/`@vcs/plant` xanh; plant models 109/109.
- Lệch/quyết định tier A (ghi lại):
  - **Hiệu đính Bảng 4 §31 (sai số tay của plan, KHÔNG đổi quy tắc):** Bảng tính dol 0.7 (thừa 0) — sai: SPEED_REF (AO) không đạt ≥ 0.4 cho role nào của dol (kind −0.5 khắp nơi) nên là thừa −0.1 theo đúng định nghĩa OQ-366 → dol **0.6**, vfd 0.6, chênh 0.0 → vẫn **review** (kết luận không đổi, tie còn chặt hơn). Test ghim 0.6/0.6. Bảng 4 trong plan giữ nguyên chữ, hiệu đính ghi ở đây.
  - Bảng 4 viết tag `XX_M01_*` — `XX` không khớp area `[A-Z]{2}\d{2}` của pattern mặc định (rớt LCP, tách 2 nhóm) — test dùng `CR99_M01_*` để giữ đúng 1 nhóm; eqcode `M01` nên điểm không đổi.
  - **Số float plan "0.5×0.6+0.5×1.0 = 0.7999999999999999" không tái hiện** với thứ tự phép tính của implementation (điểm thô 0.5+0.4−0.3 = 0.6000000000000001 → confidence đúng 0.8; literal cũng ra đúng 0.8 — đã kiểm bằng node). Giá trị vẫn nằm ngay biên làm tròn nên **eps 1e-9 giữ nguyên** (đúng tinh thần OQ-361); test ghim tính chất biên (|raw−0.6| < eps, conf+eps ≥ 0.8) thay vì literal sai.
  - `normalizeDescText` gộp thêm `đ`→`d` (NFKD không phân rã `đ`): không có bước này, từ khóa vi chứa `đ` (đặt, đóng, điều khiển, đo, dừng) không bao giờ khớp mô tả ASCII trong fixture (`Dat toc do`, `Dung khan cap`) — chỉ ảnh hưởng +0.2 desc, không đổi gán.
  - posRef: Bảng 6 gộp "posRef / posFb: vị trí, đặt vị trí" — tách theo nghĩa: posRef + `đặt vị trí`/`sollwert`, posFb + `phản hồi vị trí`/`istwert` (cả hai đều + `vị trí`/`stellung`).
  - Test đầu sai 3 chỗ (truyền array `groupSignals()` thay vì 1 group vào `signalOf`) — sửa test, không sửa code.
- OQ-361/362/363/364/366/367/369/370/377: code xong, đóng ở commit 6 (theo plan).

#### Kết quả commit 4 — `feat(importers): suggest() + precision harness trên fixture`
- `suggest.ts`: `scoreRole` refactor về helper chung + `scoreRoleDetails` (điểm + reasons: `exact synonym X` / `role override TOKEN → role` / `boundary synonym X` / `description keyword X` / `kind DI matches` / `kind AI ≠ DI`; hành vi không đổi — 33 test cũ vẫn xanh) + `suggest(inputs, convention, registry)` — bước 6 (§9.1): input tagDef null → unassignedTags (`invalid record (tagDef null)` + `: IO-Exxx` khi có errorCode — OQ-365); mỗi group: scoreModel → assignRoles → equipmentConfidence → status (tie chênh ≤ 0.1+eps → review bất kể confidence — OQ-367; còn lại confident ≥ 0.8−eps, review ≥ 0.5−eps, unmatched < 0.5); `modelCandidates` top-2 chỉ khi tie; lý do mồ côi theo OQ-378 (`no role ≥ 0.4`; `duplicate tag — role taken by row N` chỉ khi điểm tốt nhất ≥ 0.4 và role bị lấy bởi record cùng tag; còn lại `role R taken by TAG (row N)`); stats {totalTags, assignedTags, confident, review, unmatched}; suggestions sort theo equipmentId, unassignedTags sort theo (tag, row).
- Thêm tier A: `SuggestedSignal` có thêm field trace `row: number` (cần để phân biệt tag trùng khi matching/apply; §9.1 cho phép thêm field trace).
- `suggest.precision.test.ts` (mới): pipeline thật (CSV → normalize → suggest) so với `fixtures/expected.yaml`; assert (a) ≥160/177, (b) ≥48/50, (c) 300/300 địa chỉ, (d) counts P2.6 (errors 18, warnings 23, IO-E001 ×6, IO-E011 ×12, IO-W030 ×23, tổng 41); in bảng per-model/per-role + misses qua `process.stdout.write` (không `console.*` — no-console cấm ở package, `eslint-disable` bị `review:cheats` cấm); header ghi rõ số fixture là PROXY, không chứng minh 90% thật (X-003/OQ-380/TC-2).
- **Kết quả đo (lần chạy đầu, 2026-11-26 ~14:12 +07): (a) 175/177 — đúng trần tính tay của plan; (b) 50/50; (c) 300/300; (d) khớp P2.6.** Per-model: analog_sensor 14/14, conveyor_simple 15/16, motor_dol 48/48, motor_vfd 32/32, silo_bin 12/12, switch_di 10/10, valve_ctrl 14/15, valve_onoff 30/30 (khớp Bảng 5: ctrl mất posFb, conveyor mất zeroSpeed). Status: confident=36, review=14, unmatched=0, assigned=176/300. 2 miss (a) đúng 2 tín hiệu plan đã tiên đoán không đạt được bằng grouping prefix: `CR01_MV02_REMOTE@91` (gt CR01_FCV01/posFb) và `CR01_SS01_TEST@296` (gt CR02_BC02/zeroSpeed) — cả hai đều unassigned, không gán sai. 14 review đều là confidence 0.70–0.79 (không phải tie — không có modelCandidates): nhóm switch đơn có tín hiệu thừa + desc không khớp (di 0.8 thay vì 1.0), M04 0.78, BC01/BC02 0.79/0.76, FCV01 0.75 (thiếu posFb).
- Test: `suggest.test.ts` **40 passed** (33 cũ + 7 mới suggest()) + harness **1 passed** = **41 passed**. Lint + typecheck `@vcs/importers` xanh.
- Lệch/quyết định tier A (ghi lại):
  - Harness ban đầu import `zod` — `@vcs/importers` không có dependency zod trực tiếp (chỉ `@vcs/schemas` có) → "Cannot find package 'zod'". Sửa bằng `parseExpected()` thủ công (plain TS, không thêm dependency) thay vì thêm zod vào importers.
  - `mkInput` test helper mặc định `tagDef: null` → suggest() lọc hết sang unassigned (đúng OQ-365) — sửa helper thành TagDef tối thiểu hợp lệ, không sửa code.
  - 2 expectation test đầu sai: (1) tie test kỳ vọng conf 0.85 theo Bảng 4 cũ — với desc rỗng role chỉ 0.8 → conf 0.7; đổi sang desc thật (`Run command`/`Run feedback`) để conf = 0.8 (đủ confident theo số) và tie vẫn ép review — chứng minh đúng quy tắc OQ-367. (2) Nhóm TEMP đơn kỳ vọng `unmatched` — thực tế dol 0.4 vs silo_bin 0.3 chênh đúng 0.1 → tie ép review dù confidence 0 (OQ-367 không trừ nhóm rỗng; quy tắc đọc theo chữ). Test ghim hành vi này; nếu chủ sản phẩm muốn nhóm rỗng → unmatched thì là thay đổi quy tắc 1 dòng.
  - Harness in bảng: plan viết `console.log` nhưng AGENTS.md §5 + `review:cheats` cấm `eslint-disable` và no-console là error ở package → in qua `process.stdout.write` (cách CLI/e2e vẫn dùng), đầu ra giống hệt.
- OQ-365/367/378: code xong, đóng ở commit 6 (theo plan).

#### Kết quả commit 5 — `feat(importers+cli): apply suggestion + vcs plant validate`
- `packages/importers/src/io-list/apply.ts`: `buildApplySuggestions(oldTags, oldEquipment, suggestions, opts)` — hàm thuần, không ghi file, không đột biến đầu vào. Instance mới: params = `model.defaultParams` (spread) + signals map (thứ tự theo model roles) + controller lấy từ tag đầu tiên (sort theo tên); instance đã có: cập nhật signals (bỏ entry cũ dùng tag nay gán sang role khác để tránh 1 tag 2 role; role cũ không đụng thì giữ — không xóa gán tay), GIỮ params/model/source/sources/controller (OQ-370); model khác suggestion → giữ model cũ, validate sau áp dụng từ chối nếu role không khớp (lộ ra); tag không có trong tags.yaml → lỗi TAG-E003 + bỏ tín hiệu đó; suggestion 0 signal → skip (không tạo instance rỗng); model không tồn tại → skip + PL-E001. Tags: set equipment/role cho tín hiệu được áp dụng, sort bằng `compareTagDefs`; equipment sort theo id. Kiểm tra sau áp dụng: `validatePlantConfig` nguyên vẹn + `safetyNetCheck` + `equipmentFileSchema.safeParse` (OQ-371); diagnostics đã sort; có error → CLI từ chối ghi. `serializeEquipment` = YAML mảng top-level (như ví dụ P2.4). Tên hàm là `buildApplySuggestions` (pure builder; plan gọi `applySuggestions` — file ghi ở biên CLI, commit 6).
- `apps/cli/src/commands/plant.ts`: `vcs plant validate [dir] [--json]` (OQ-376) + helper export `buildPlantConfig(model)` (dùng lại ở commit 6 cho `vcs suggest`): stepMs/plcScanMs từ config.simulation, seed từ config gốc; exit 0 ok (warning vẫn 0, in OK kèm diagnostics), 2 có error/không project/không plant, 3 sai tham số; `--json` in `{name, valid, equipment, tags, diagnostics}`. Đăng ký trong `index.ts` (subcommand `plant validate`, trước `plant run`).
- Test: `apply.test.ts` **14 passed** (mới: params mặc định, giữ params khi merge, tag đổi role, model khác → giữ + từ chối, idempotence, skip model lạ/0 signal, TAG-E003, không đột biến, equipment lạ giữ nguyên, serialize round-trip) + `plant.test.ts` **20 passed** (14 cũ + 6 mới validate: motor-interlock exit 0 + OK + PL-W001, --json, thiếu dir → 3, thư mục không có → 3, hello-tags không plant → 2, model lạ → 2 + PL-E001). Lint + typecheck `@vcs/importers`/`@vcs/cli` xanh.
- Lệch/quyết định tier A + phát hiện (ghi lại):
  - **PL-E012 (phát hiện mới, engine thật):** role AI/AO (dataType ≠ Real) cần dải đo — params engMin/engMax, scaling trong tag, hoặc unit '%'. Test M01 đầu tiên đỏ vì tag CUR không có scaling → PL-E012; sửa test setup (thêm scaling 0–27648/0–10 A, đúng thực tế project) + thêm test ghim PL-E012. Hệ quả: `vcs suggest --accept-confident` trên project có tag AI không scaling sẽ bị từ chối với PL-E012 — đúng hành vi "lộ ra, không im lặng" (người dùng bổ sung scaling/engMin-engMax rồi chạy lại); apply KHÔNG tự bịa dải đo.
  - **Params bắt buộc không có trong defaultParams (OQ-284/287):** instance MỚI analog_sensor (thiếu engMin/engMax/unit) và switch_di (thiếu kind) bị validate từ chối PL-E001 — hành vi theo đúng plan (params mặc định + từ chối khi lỗi), đã ghim bằng test. Hệ quả tương tự PL-E012: accept-confident từ chối cả project có sensor/switch mới cho tới khi params được điền (đề xuất follow-up: điền engMin/engMax/unit từ scaling của tag, hoặc cờ CLI nhập params — cần quyết, không làm ở P2.7).
  - `plant validate` in OK: lúc đầu chỉ in OK khi diagnostics rỗng → ví dụ motor-interlock (3 PL-W001) không có dòng tổng kết; sửa thành in OK khi không có error (warning vẫn 0) — đúng ngữ nghĩa exit code.
  - `buildPlantConfig`: `plcScanMs` sau transform luôn là number (mặc định = stepMs, project.ts:59) — bỏ conditional spread (linter `no-unnecessary-condition`).
- OQ-370/371/376: code xong, đóng ở commit 6 (theo plan).

#### Kết quả commit 6 — `feat(cli): vcs suggest [--accept-confident] + smoke 20k (chốt §12)`
- `apps/cli/src/commands/suggest.ts`: `vcs suggest [dir] [--accept-confident] [--json]` (OQ-372) — dir mặc định cwd; đọc `tags.yaml` + `plant/naming.yaml` (thiếu → mặc định + warn stderr, lỗi → exit 2); `tagDefsToInputs` → `suggest()` → in bảng text (equipment/model/conf/status/signals + ứng viên tie + role thiếu + unassigned) hoặc `--json` (SuggestResult, kèm `apply` khi accept); dry-run KHÔNG ghi file; `--accept-confident` chỉ áp dụng status confident qua `buildApplySuggestions` (stepMs/seed/plcScanMs từ project) → lỗi validate → in diagnostics + từ chối ghi, exit 1; ok → ghi `tags.yaml` + `plant/equipment.yaml`, in `apply: N thiết bị (...), ghi ...`. Exit 0/1/2/3 đúng OQ-372. Đăng ký trong `index.ts`.
- `apps/cli/src/commands/suggest.test.ts` **9 passed**: dry-run motor-interlock exit 0 + bảng (ghi file byte-identical), --json parse được, thư mục không có → 3, accept trên motor-interlock 0 confident → không ghi, accept M01 confident → ghi equipment.yaml + tags.yaml + chạy lại idempotent, accept analog_sensor thiếu params → exit 1 + PL-E001 + không ghi file, naming.yaml lỗi → 2, project hỏng → 2.
- `packages/importers/src/io-list/suggest.smoke.test.ts` (mới): smoke 20k pipeline đầy đủ read(CSV)→mapping→normalize→validate→suggest→diff trên file sinh `signalCount: 20000`, in phân rã từng chặng, assert tổng < 10000 ms. **Kết quả (2 lần chạy): tổng 2.942 ms / 3.061 ms** — read 77, mapping 26–34, normalize 66–80, validate 207–220, suggest 2.380–2.435, diff 149–172; signals 20000, suggestions 4210, assigned 20000/20000, diff added 20000. Ngưỡng §12 (M2 §12: XLSX 20k → ≤ 10 s) đã có sẵn trong spec — P2.7 "chốt" bằng đo: pipeline XLSX đo riêng 1 lần (script tạm, readXlsxFile): **tổng 3.962 ms** (read 1.062, mapping 73, normalize 94, validate 147, suggest 2.451, diff 135) — đạt cả đúng chữ XLSX.
- **TC-3 nổ rồi xử lý xong (smoke đỏ → tối ưu, KHÔNG hạ ngưỡng):** lần đo đầu tổng **11.456 ms / 10.411 ms** (vượt 10 s), chặng nóng là `suggest()` 9.859 ms (95%). `node --cpu-prof` chứng minh: `normalizeDescText` **45,9%** CPU — mô tả được chuẩn hóa lại cho mỗi từ khóa × mỗi role × mỗi model (1 tín hiệu chấm ~36 lần). Tối ưu trong `suggest.ts` (chỉ bớt tính thừa, không đổi điểm số): mô tả chuẩn hóa 1 lần/tín hiệu/nhóm (`prepareGroup`, dùng chung cho cả 9 model ở scoreModel + assignRoles); từ khóa chuẩn hóa 1 lần/RoleDef (WeakMap memoize thuần); `assignRoles` tính reasons cùng lúc với điểm, `suggest()` dùng lại thay vì tính lại. **Kết quả: suggest 9.859 → 2.380 ms (4,1×), tổng 10.411 → 2.942 ms.** Precision harness đo lại sau tối ưu: vẫn **(a) 175/177, (b) 50/50, (c) 300/300, (d) khớp P2.6** — tối ưu không đổi hành vi.
- Lệch/quyết định tier A + phát hiện (ghi lại):
  - **OQ-381 (mới, tier B, MỞ): synonym gap `FB` trần.** `RUN_FB` (ví dụ motor-interlock dùng RUN_FB, không phải RUN_FBK) → roleToken `FB` không có trong synonyms runFb → chỉ 0.2 (kind) → nhóm RUN gợi ý silo_bin thay vì motor_dol, 0 tag gán. Dry-run `vcs suggest` trên motor-interlock: **8 tags → 7 thiết bị (0 confident, 6 review, 1 unmatched), 0 tags gán** — đúng theo spec hiện hành (synonym là nguồn duy nhất, OQ-301); test ghim đúng hành vi này (đã sửa 2 expectation đầu sai: kỳ vọng RUN → motor_dol). KHÔNG đổi synonym ở P2.7 (plan cấm); OQ-381 ghi trong open-questions.md + unit test ghim `scoreRole(runFb, FB) = 0.2`. START/STOP dính tiền tố `ST` → analog_sensor là quy tắc prefix dài nhất OQ-369 trên từ tự do (không phải lỗi).
  - Smoke test import `scripts/gen-io-fixture.js` bằng đường dẫn tương đối (`../../../../scripts/…`) — depcheck exclude file `.test.ts` nên không vi phạm đồ thị package.
  - Từ chối apply (exit 1): chỉ in diagnostics + dòng từ chối, không in bảng suggest (tránh gây hiểu lầm là đã áp dụng).
- OQ-372/373: code xong, đóng ở commit 7 (docs, theo plan). OQ-381 mới, giữ MỞ.

#### Kết quả commit 7 — `docs(m2): P2.7 kết quả + đóng OQ-361…379 (X-003 chọn B, acceptance thật UNVERIFIED)`

**X-003 QUYẾT ĐỊNH B (2026-11-26 21:55, owner):** chưa có file I/O thật lúc này — hoãn đo acceptance. P2.7 merge với bằng chứng fixture; acceptance thật ghi **UNVERIFIED** tới khi có dữ liệu, M2 ký sau. Vì B, "commit acceptance" (TC-2) chỉ còn là ghi nhận hoãn đo (commit này) — **KHÔNG đo/tuyên bố acceptance 90% trên dữ liệu thật, KHÔNG hiệu chỉnh naming.yaml/synonym theo dữ liệu thật** (không có dữ liệu để hiệu chỉnh). OQ-380 giữ MỞ (dữ liệu thật vẫn là dependency tới khi có file hoặc M2 ký). OWNER-INBOX mục X-003/P2.7 đã tick B + ngày quyết định.

**Gate cuối (cây live, HEAD `cd52c2d`, 2026-11-26 ~22:05 +07) — XANH toàn bộ:**
- `pnpm lint` — EXIT 0
- `pnpm typecheck` — EXIT 0
- `pnpm depcheck` — EXIT 0 (`✔ no dependency violations found (179 modules, 414 dependencies cruised)`)
- `pnpm test` — EXIT 0: **Test Files 124 passed (124); Tests 2845 passed (2845)**; coverage importers lines **97,21%** (1359/1398; ngưỡng 85); toàn repo lines 89,31%
- `pnpm review:cheats` — EXIT 0
- `pnpm docs:diagnostics --check` — EXIT 0
- `pnpm build` — EXIT 0 (Tasks: 3 successful, 3 total)
- **Test mới P2.7: 84** (naming 12 + suggest.test.ts 41 + precision harness 1 + apply.test.ts 14 + plant.test.ts +6 + CLI suggest.test.ts 9 + smoke 1) — đạt target plan ≥ 80. Tổng 2761 → **2845**.

**Precision fixture (PROXY — không chứng minh 90% thật, xem OQ-380):** harness `suggest.precision.test.ts` trên fixture 300: **(a) 175/177** equipment+role (ngưỡng ≥ 160, đúng trần tính tay 175), **(b) 50/50** model (ngưỡng ≥ 48), **(c) 300/300** địa chỉ, **(d) counts khớp P2.6** (errors 18, warnings 23, IO-E001 ×6, IO-E011 ×12, IO-W030 ×23). Status: confident 36, review 14, unmatched 0, assigned 176/300. 2 miss đúng như dự đoán (không gán sai): `CR01_MV02_REMOTE@91`, `CR01_SS01_TEST@296`.

**Smoke 20k (§12, OQ-373) — chốt:** CSV pipeline đầy đủ: wall standalone **2.942/3.061 ms**; XLSX đo riêng **3.962 ms** — đều ≤ 10 s. **Fix sau commit 6 (`cd52c2d`):** khẳng định smoke chuyển từ wall-clock sang **CPU time** (`process.cpuUsage`) — wall-clock dưới suite song song đo cả thời gian chờ CPU (suggest 2.380 ms standalone → 14.613 ms trong suite, ×6, làm test đỏ giả trên VM 1,5 CPU); pipeline đơn luồng nên CPU ≈ wall trên máy yên (standalone: wall 4.475 ms, CPU 4.568 ms). **Ngưỡng §12 vẫn 10 s, không hạ.** Trong gate cuối: **TỔNG CPU 7.331 ms** (wall trong suite 15.9 s do tải song song — chỉ tham khảo), signals 20000, suggestions 4210, assigned 20000/20000.

**Gate đỏ giả gặp trong quá trình chạy gate (nguyên nhân gốc, không sửa kỳ vọng):**
- Smoke wall-clock đỏ 2 lần chạy gate đầu (17.905 ms trong suite) → fix `cd52c2d` trên (CPU time); gate cuối xanh.
- `sim-service.test.ts` 8 ms-slice (`expected 55 to be greater than 100`) đỏ 1/4 lần chạy gate đầy đủ — flake đã biết họ OQ-055 dưới tải VM; **không sửa kỳ vọng** (quyết định owner giữ ngưỡng); test này xanh ở gate cuối và khi chạy riêng.
- `tags.test.ts` (heap < 1 MB) đỏ khi chạy `vitest` trực tiếp — lỗi cách gọi của implementer (thiếu `NODE_OPTIONS=--expose-gc` mà script `test` có); chạy qua `pnpm run test` thì xanh.

**OQ:** đóng 361…379 (19 mục, đã áp dụng mặc định commit 1–6) + 372/373 (code xong commit 6). **MỞ:** OQ-380 (X-003, tier C — B đã chọn, vẫn mở chờ dữ liệu thật hoặc M2 ký), OQ-381 (tier B — synonym gap `FB` trần, xem commit 6).

**Lệch so với plan:**
- Smoke khẳng định trên CPU time thay wall-clock (ngưỡng 10 s không đổi) — xem trên.
- Thêm 1 commit fix `cd52c2d` giữa commit 6 và commit 7 (smoke CPU time).
- Phạm vi commit 7 đổi theo quyết định B của owner: làm luôn commit docs cuối ghi B/UNVERIFIED thay vì dừng trước commit acceptance như brief ban đầu (với B, acceptance commit chỉ còn là ghi nhận hoãn đo).
- Không lệch khác: Bảng 4 (dol 0.6 không phải 0.7), float 0.8, `đ`→`d`, tách posRef/posFb đã ghi ở commit 3; PL-E012/PL-E001, tie-review đã ghi ở commit 5/4.

**Điểm cần parent kiểm (trước PR):**
- OQ-381: có thêm `FB` vào synonyms role *Fb không (đổi dữ liệu theo quy ước OQ-301 — cần quyết định, không làm trong P2.7).
- `--accept-confident` từ chối khi instance mới analog_sensor/switch_di thiếu params (PL-E001, OQ-284/287) và khi role AI/AO thiếu range (PL-E012) — đề xuất follow-up (điền engMin/engMax/unit từ tag scaling, hoặc cờ params CLI) cần quyết định.
- Tie rule (OQ-367) cũng ép review cho nhóm không gán được role nào (confidence 0 → review, không phải unmatched) — đọc literal, test đã ghim.
- X-003/B đã ghi vào OWNER-INBOX + OQ-380 + STATE (commit 7 này); không còn gì chặn merge P2.7.

## §32 — P2.8 — UI: import wizard, Tag Manager, Plant Designer, Simulation inspector (PLAN)

> **Prompt (M2 §13, ngày 13–14):** "UI: theo mục 10; bảng ảo hóa; Playwright e2e cho luồng *import → duyệt suggestion → run → bật fault → thấy PLC báo lỗi*."
>
> **Hiệu đính số mục (ghi lại để implementer khỏi đọc nhầm):** UI spec nằm ở **M2 §10** (không phải §13 — §13 là bảng kế hoạch ngày, trong đó ngày 13–14 là UI). Mọi trích "§10" dưới đây là đúng spec.
>
> **Branch:** `m2/p2.8-ui` (tách từ `691c9d0`, tip nhánh P2.7 = `develop` trên GitHub sau merge PR #38).
> **Trạng thái:** ☑ plan → ☑ implement → ☑ gate → ☐ PR → ☐ merge (implement + gate xong local 2026-11-26, chờ parent gate độc lập + PR).
> **Phạm vi:** M2 §10 (4 mục: import wizard, I/O & Tag Manager, Plant Designer, Simulation view) + AMENDMENTS B9 (`GET /api/project` thêm `equipment`) + OQ-381 (quyết `FB` — xem dưới) + follow-up P2.7 (accept-confident bị từ chối khi thiếu params/range — OQ-392). Nghiệm thu: M2 §14 #8 (luồng trọn vẹn qua UI, e2e xanh) + #3 (demo A–D qua UI, inspector mới thay PlantFaultPanel tối thiểu P2.4).
> **Prompt:** M2 §13 ngày 13–14 (trích ở trên).

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- M2 §10 (4 mục UI + CLI), §9.3 (duyệt + áp dụng + học roleOverrides: "hỏi trước khi ghi"), §11.4 (demo A–D qua UI), §12 (UI bảng 20 000 dòng cuộn mượt virtualized; import ≤ 10 s), §14 #3/#8, §15 (mặc định), §4.2 (equipment.yaml), §8.8 (diff/commit), §9.4 (mã PL-* hiển thị sau áp dụng).
- AMENDMENTS B9 (`GET /api/project` thêm `equipment: [{id, model, roles}]` — P2.8/P4.7), A10/E6 (server Node, không Worker), A19 (ô non-free + nút "Ghi thử"), A21/A22 (không liên quan UI).
- STATE §31 (P2.7 để lại: `suggest()` + `buildApplySuggestions` + `validatePlantConfig` là hàm thuần, export từ `@vcs/importers`; CLI `vcs suggest`/`vcs plant validate`; OQ-381 `FB` trần; OQ-370/379 học roleOverrides ở P2.8; OQ-308 chân UI tối thiểu P2.4 đã đóng — PlantFaultPanel + WS `plant.fault.*` + `GET /api/plant` + `GET /api/sim/hash`).
- Code thật (đọc, không suy đoán):
  - `apps/web`: App có 2 view `tags`/`plc`; TagTable đã ảo hóa bằng `@tanstack/react-virtual` 3.14.26 (có sẵn); PlantFaultPanel poll `GET /api/plant` 1 s + WS `plant.fault.inject/clear/preset`; store Zustand, defs WS **KHÔNG có** `equipment`/`role`; i18n vi/en 80 key, khóa thiếu → `t()` trả chính key; **không có** @testing-library/jsdom trong repo (web test hiện chỉ logic thuần: store/ws-client/format — xem OQ-393).
  - `apps/server`: routes.ts có `GET /api/project` (**không** equipment), `GET /api/plant` (chỉ equipment/faults/observables/faultDefs/presets — **không** signals/params/role values/events), `GET /api/sim/hash`; ws.ts có `plant.fault.*`; **KHÔNG có** endpoint import/upload/suggest/tags; **KHÔNG có** reload/restart (server load project 1 lần lúc khởi động — xem OQ-384); **KHÔNG dep** `@vcs/importers`, **KHÔNG** multipart (xem OQ-383).
  - `packages/plant`: mọi model có `paramsSchema: ZodType` + `defaultParams` (registry.ts:115–116) — form tham số sinh được từ zod; engine có `setManual`/`setSource` (engine.ts:838/858) + EventLog `entries()` (engine.ts:968); `packages/schemas/src/protocol.ts` defs `tags.snapshot`: name/type/area/address/controller/description/owner/writable — **không** equipment/role.
  - Skill UI (`docs/skills/SKILL-ui-pwa-hmi.md` §3/§4/§5/§8): ảo hóa bảng lớn; form sinh từ zod, i18n `t('key')`, không chuỗi cứng; lỗi qua Diagnostic; a11y (không chỉ dựa vào màu; lệnh nguy hiểm có xác nhận; chạm ≥ 44 px); diagnostic click → nhảy tới dòng nguồn; tiến trình dài có thanh tiến độ + hủy; kết quả lọc/xuất CSV.
- OQ mở liên quan: OQ-381 (tier B, `FB`); OQ-301/302/303, OQ-320…325 (tier B, không chạm UI — ghi nhận, không làm ở P2.8); OQ-380 (tier C, X-003 — không chạm P2.8, vẫn mở).

### Tóm tắt hiểu biết (≤ 8 dòng)

1. P2.8 đưa 4 mục §10 lên UI: wizard import 5 bước (server chạy pipeline P2.5/P2.6 qua session), Tag Manager (bảng ảo hóa 20k + sửa equipment/role), Plant Designer (Suggestions/Equipment/Unassigned), Simulation inspector + Event log (mở rộng PlantFaultPanel tối thiểu P2.4).
2. Mọi tính toán nặng ở server (Node): upload base64 → session trong bộ nhớ → mapping/validate/diff/commit + suggest/apply tái dùng đúng hàm thuần P2.5–P2.7; web chỉ render + gửi thao tác.
3. Commit ghi file (tags.yaml/equipment.yaml/profile) — server KHÔNG hot reload: sim đang chạy giữ tags cũ; UI báo cần khởi động lại server (mặc định OQ-384); e2e khởi động lại process server giữa commit và run.
4. Form tham số sinh từ zod: server serialize `paramsSchema` mỗi model thành mô tả field (`GET /api/plant/models`); web không import `@vcs/plant` (đồ thị phụ thuộc cấm).
5. Inspector đọc giá trị role raw/eng do server tính bằng adapter (`GET /api/plant` mở rộng); manual/source qua WS mới `plant.manual.set`/`plant.source.set` (additive, PROTOCOL_VERSION 1).
6. Học roleOverrides: sửa role bằng dropdown → hỏi trước khi ghi vào `plant/naming.yaml` (§9.3, OQ-379) — không ghi im lặng.
7. Nghiệm thu §14 #8 bằng 1 e2e Playwright duy nhất đi trọn luồng trên fixture 300 + motor-interlock; assert parity NGỮ NGHĨA, không assert hash UI == CLI (bài học P2.4: flush grouping khác nhau).
8. OQ-381 (`FB` trần) quyết ở P2.8: thêm `FB` vào synonyms runFb (chỉ runFb) vì Suggestions tab trên motor-interlock đang gợi ý sai model; đo lại harness (không đổi) + CLI motor-interlock (đổi, có lý do).

### Phạm vi

**Làm:**
- Server API mới (xem Thiết kế): import session (upload → sheet → header/preview → mapping → validate → diff → commit), suggest/apply, tags (đọc/ghi file), plant models, `GET /api/project` += equipment (B9), `GET /api/plant` mở rộng (signals, role values raw/eng, events), WS `plant.manual.set`/`plant.source.set`.
- Web: ImportWizard (5 bước đúng §10.1, có "sửa nhanh" IO-W002 ở bước 4); Tag Manager (§10.2: ảo hóa 20k, lọc, sửa ô equipment/role, nhóm theo thiết bị, xuất CSV) + Watch hiểu tag plant (cột equipment/role) + sửa cosmetic Ghi/Force chật ở 1280 px (ghi chú M1 probe, xem OQ-395); Plant Designer (§10.3: 3 tab Suggestions/Equipment/Unassigned, "Accept all confident", dropdown model/role, panel chi tiết reasons, form params sinh từ zod, học roleOverrides có hỏi trước); Simulation view (§10.4: Equipment inspector + Event log, mở rộng PlantFaultPanel; nút bật/tắt fault, đặt manual/source).
- OQ-381: thêm `FB` vào synonyms runFb (motor_dol + motor_vfd) + đo lại harness + CLI motor-interlock + cập nhật test đã ghim hành vi cũ (có lý do rõ ràng, xem Bảng tính tay).
- OQ-392: accept-confident/apply bị từ chối khi thiếu params/range — UI hiện diagnostics + hướng sửa; auto-fill engMin/engMax/unit từ scaling của tag khi có (không bịa khi tag không có scaling — khi đó chặn + form điền tay).
- i18n: mọi chuỗi mới qua `vi.ts`/`en.ts` (§10.5); e2e Playwright luồng trọn vẹn (§14 #8) + hồi quy plant-closedloop + perf-scroll mở rộng cho Tag Manager 20k.

**Không làm (ghi lại, không chạm):**
- Reload/hot-reload project trên server đang chạy (mặc định OQ-384: khởi động lại server; reload endpoint là follow-up riêng nếu owner chọn B — không làm ở P2.8).
- Đổi synonym ngoài `FB`→runFb (OQ-301 vẫn mở; synonym các role khác giữ nguyên); đổi mã PL-* (drift OQ-359/371 — cần SCR riêng); đổi ngưỡng/golden hiện có (trừ test ghim hành vi OQ-381, có lý do).
- HMI/SVG designer (M4), OPC UA/Modbus (M4), test DSL (M3), 3D, C&E matrix (M3).
- Đổi `validatePlantConfig`, `suggest()` (thuật toán), pipeline P2.5/P2.6 (chỉ tái dùng); đổi protocol WS ngoài 2 message mới additive (không đổi PROTOCOL_VERSION, không đổi message hiện có).
- Dữ liệu thật (X-003 vẫn mở, OQ-380 không chạm P2.8).

### Thiết kế

**Nguyên tắc:** server làm hết việc nặng bằng hàm thuần đã có (P2.5–P2.7); web là lớp render mỏng; không thêm dependency ngoài (xem OQ-383/393); mọi file ghi qua đúng machinery P2.6 (safety net + validate, lỗi → từ chối ghi).

**Server — API mới (file mới `apps/server/src/import-routes.ts` + mở rộng `routes.ts`/`ws.ts`/`sim-service.ts`; server thêm dep workspace `@vcs/importers` — đồ thị cho phép `apps/server ← importers`, depcheck phải xanh):**

| Endpoint | Việc | Tái dùng |
|---|---|---|
| `POST /api/import/session` `{filename, contentBase64}` → `{sessionId, sheets[], detectedSheet}` | Tạo session trong bộ nhớ (OQ-382/383); đọc workbook từ buffer | `readXlsxBuffer`/`readCsvBuffer` (P2.5) |
| `POST /api/import/session/:id/sheet` `{sheet}` → `{headerRow, preview50, columns[]}` | Chọn sheet; dò header + xem trước 50 dòng (§10.1 bước 2) | `detectHeader` (P2.5) |
| `POST /api/import/session/:id/mapping` `{mapping?, profile?}` → `{records, mapping, profile}` | Gợi ý mapping + cho sửa + lưu profile → `io/import-profile.yaml` (OQ-333/356) | `suggestMapping`, profile schema (P2.5) |
| `POST /api/import/session/:id/validate` → `{diagnostics[], stats}` | Validate + bảng diagnostic lọc mức/mã (§10.1 bước 4) | `normalizeImport` + `validateImport` (P2.6) |
| `POST /api/import/session/:id/quickfix` `{row, code: 'IO-W002'}` → `{records, diagnostics}` | "Sửa nhanh" IO-W002: chấp nhận tên đã làm sạch cho dòng đó, validate lại (OQ-390) | `normalizeImport` chạy lại trên session |
| `POST /api/import/session/:id/diff` → `{diff}` | Diff vs tags.yaml hiện tại (§10.1 bước 5) | `diffTags` (P2.6, scope + manual + skippedManual) |
| `POST /api/import/session/:id/commit` → `{filesWritten, report}` | Commit: ghi tags.yaml + normalized CSV + profile + report; lỗi validate → từ chối (exit tương đương CLI: 400 + diagnostics) | `applyCommit` + safety net (P2.6) |
| `DELETE /api/import/session/:id` | Hủy session (OQ-382) | — |
| `POST /api/suggest` `{}` → `SuggestResult` | Chạy suggest trên tags.yaml đã commit của project | `suggest()` (P2.7) |
| `POST /api/suggest/apply` `{accepted: Suggestion[]}` → `{equipment, tags, diagnostics}` | Áp dụng gợi ý đã duyệt (chỉ confident khi "Accept all confident"); lỗi validate → từ chối ghi | `buildApplySuggestions` + `validatePlantConfig` (P2.7) |
| `POST /api/suggest/role-override` `{token, role}` | Học roleOverrides: ghi vào `plant/naming.yaml` (chỉ khi user xác nhận ở UI — OQ-397) | `namingConventionSchema` (P2.7) |
| `GET /api/tags` → `TagDef[]` | Tag Manager: đọc tags.yaml từ đĩa (OQ-385) | `tagsFileSchema` |
| `POST /api/tags` `{name, equipment?, role?}` | Sửa ô equipment/role (ghi tags.yaml qua safety net; lỗi → 400 + diagnostics) | `tagsFileSchema` + safety net |
| `GET /api/plant/models` → `[{model, roles[], params[], faults[], presets[], observables[]}]` | Metadata cho form Designer (OQ-386): roles (kind/type/unit/optional/synonyms), params = field descriptors serialize từ `paramsSchema` (tên/kiểu/đơn vị/mặc định/min-max/mô tả), faults/presets/observables | `defaultRegistry` + zod walk server-side |
| `POST /api/plant/equipment` `{equipment: EquipmentInstance[]}` | Lưu equipment.yaml từ tab Equipment (validate `validatePlantConfig`, lỗi → từ chối ghi) | `validatePlantConfig` |
| `GET /api/project` += `equipment: [{id, model, roles: [{role, tag}]}]` | AMENDMENTS B9 (static, không cần sim chạy) | `project.plant` |
| `GET /api/plant` += `signals`, `roleValues: {role: {tag, raw, eng}}`, `events[≤100]` | Inspector: signals từ instance; eng do server tính bằng adapter từ scaling của tag (OQ-387); events từ `engine.entries()` (OQ-389) | adapter (P2.1), `plantSnapshot()` |
| WS `plant.manual.set` / `plant.source.set` | Đặt manual/source cho named source (OQ-388); validate bằng schema source; lỗi → WS error kèm mã PL | `engine.setManual`/`setSource` (P2.1) |

**Web — component mới (React 19 + zustand store hiện có; state wizard/designer giữ local trong component, chỉ dữ liệu sim chung ở store):**

```
apps/web/src/components/ImportWizard.tsx    # 5 bước + thanh tiến độ + hủy (skill §8)
apps/web/src/components/TagManager.tsx      # bảng ảo hóa (tái dùng pattern TagTable) + lọc + sửa ô + nhóm + xuất CSV
apps/web/src/components/PlantDesigner.tsx   # 3 tab: Suggestions / Equipment / Unassigned
apps/web/src/components/EquipmentInspector.tsx  # chọn thiết bị → state/observables/role raw-eng/fault/manual-source
apps/web/src/components/EventLog.tsx        # log sự kiện plant (poll 1 s, ≤ 100 dòng)
apps/web/src/api/import.ts                   # client fetch typed cho API import/suggest/tags (pure, test được)
apps/web/src/i18n/vi.ts + en.ts             # khóa mới import.*/designer.*/inspector.* (§10.5)
apps/web/src/App.tsx                         # thêm view 'import' | 'plant'; kiosk ẩn tab import/plant (OQ-396, mirror OQ-226)
apps/web/e2e/p28-import-suggest-run.spec.ts  # e2e luồng trọn vẹn (§14 #8)
```

**Luồng dữ liệu (wizard):** browser chọn file → base64 POST session (1 lần) → các bước sau chỉ gửi `sessionId` + tham số (không re-upload) → commit ghi file → UI banner "khởi động lại server để sim nhận tags/thiết bị mới" (OQ-384) → user restart `vcs serve` (hoặc e2e restart process) → Designer/Simulation đọc dữ liệu mới từ `GET /api/project` + `GET /api/plant`.

**Lựa chọn đã loại:**
- (a) Parse file ở browser (papaparse/exceljs trong web bundle): LOẠI — spec §2 bắt parse ở server/Node; exceljs nặng bundle, trùng logic P2.5.
- (b) Wizard stateless (re-upload file mỗi bước): LOẠI — upload lại MBs mỗi bước, server parse lại 20k dòng (~1 s) mỗi lần; session trong bộ nhớ rẻ hơn và đúng bản chất "phiên làm việc".
- (c) Hot-reload tags vào sim đang chạy: LOẠI ở P2.8 — cần merge TagDef vào TagDB live + rebuild plant engine giữa chừng, rủi ro trạng thái chạy; tiền lệ repo là KHÔNG hot reload (OQ-208 PLC). Follow-up riêng nếu owner chọn (OQ-384).

### Bảng tính tay

**Bảng 1 — Adapter raw→eng cho inspector (OQ-387, kiểm bằng tay trước khi code):** tag AI scaling raw 0..27648, eng 0..100 (%): `eng = (raw − 0)/(27648 − 0) × 100`. raw = 13824 → **eng = 50.0**; raw = 0 → 0.0; raw = 27648 → 100.0; raw = 32511 (over-range) → eng = 117.6 (hiện đúng số, kèm cảnh báo over-range — không kẹp im lặng). Inspector hiện cả 2 cột raw + eng; nếu tag không có scaling → chỉ hiện raw + ghi "chưa có scaling" (không bịa eng).

**Bảng 2 — Wizard trên fixture 300 (số kỳ vọng ở bước 4, hồi quy P2.6):** errors **18**, warnings **23**, IO-E001 ×**6**, IO-E011 ×**12**, IO-W030 ×**23**, tổng **41**; preview bước 2 = 50 dòng đầu sau header (dòng 6); bước 3 mapping gợi ý = mapping P2.5 (đã có test). UI phải hiện đúng từng số này — lệch là lỗi UI (không phải lỗi pipeline).

**Bảng 3 — Nhóm RUN của motor-interlock sau OQ-381 (tính tay, tag KHÔNG có description — kiểm lại bằng chạy `vcs suggest` thật sau fix):** 8 tag → LCP fallback: nhóm `RUN` = {RUN_CMD (DO), RUN_FB (DI)}; 6 tag còn lại mỗi tag 1 nhóm (first token khác nhau).
- RUN_FB → runFb: token `FB` exact synonym (sau fix) +0.6; kind DI +0.2; desc 0 → **0.80**, gán.
- RUN_CMD → runCmd: token `CMD` không khớp synonym; desc 0; kind DO +0.2 → **0.20** < 0.4, không gán (unassigned, lý do "no role ≥ 0.4 (best: runCmd 0.20)").
- Model dol: prefix `RUN` không trong map → 0; coverage 1/2 (chỉ runFb) → +0.2; thừa RUN_CMD 1 × −0.1 → **0.10**.
- silo_bin: coverage 1.0 (0 required) → +0.4; thừa 2 × −0.1, cap −0.3 → **0.10**. Chênh 0.0 ≤ 0.1 → **tie → review, modelCandidates [motor_dol, silo_bin]** (dol trước theo thứ tự registry — implementer xác nhận bằng chạy thật; nếu implementation chọn khác thì ghi lại, không sửa test để khớp).
- Confidence dol = 0.5×0.10 + 0.5×0.80 − 0.15×1 (thiếu runCmd) = **0.30** → theo confidence là unmatched, nhưng tie ép **review**.
- Kết luận: sau fix, RUN → **motor_dol, review (tie), 1/2 tag gán** (trước fix: silo_bin review, 0 gán — OQ-381). CLI dry-run tổng sẽ đổi từ "0 tags gán" thành "1 tag gán" — test ghim hành vi cũ (`suggest.test.ts` CLI + unit `scoreRole FB → 0.2`) PHẢI cập nhật kèm lý do OQ-381 (không phải sửa test để xanh — hành vi đổi theo quyết định có ghi nhận).

### Mơ hồ (phân loại)

**Tier A (tự quyết, ghi lại):** layout file mới (server `import-routes.ts`, web component theo tên trên); shape JSON các endpoint (đặt tên theo bảng Thiết kế); Tag Manager lọc client-side trên defs (chỉ mục tên, mirror TagTable); Event log hiển thị theo thời gian tăng dần + auto-scroll (tôn trọng prefers-reduced-motion — tắt auto-scroll khi giảm chuyển động); nút "Accept all confident" chỉ áp status confident (mirror CLI).

**Tier B (mặc định + ghi OQ + "Duyệt sau" trong OWNER-INBOX + tiếp tục):** OQ-382 (session trong bộ nhớ, UUID, hết hạn 30 phút không hoạt động, tối đa 5 session/50 MB, mất khi restart server); OQ-383 (upload base64 JSON, chỉ `.xlsx`/`.csv`, cap 20 MB — không thêm `@fastify/multipart`); OQ-384 (không hot reload — commit ghi file + banner khởi động lại; e2e restart process); OQ-385 (Tag Manager đọc `GET /api/tags` từ đĩa; Watch join equipment/role theo tên tag; giá trị live vẫn qua WS snapshot); OQ-386 (params form từ `GET /api/plant/models`, serialize zod server-side); OQ-387 (eng do server tính; không scaling → chỉ raw + ghi rõ); OQ-388 (WS mới `plant.manual.set`/`plant.source.set`, additive); OQ-389 (events ≤ 100 dòng mới nhất, poll 1 s như PlantFaultPanel); OQ-390 ("sửa nhanh" IO-W002 = chấp nhận tên đã làm sạch trong session + validate lại; chỉ IO-W002, không sửa nhanh mã khác); OQ-391 (OQ-381: thêm `FB` vào synonyms runFb — chỉ runFb, không speedFb/posFb; đo lại harness + CLI); OQ-392 (thiếu params/range khi apply: auto-fill engMin/engMax/unit từ scaling của tag khi có; không có scaling → chặn + form điền tay; switch_di `kind` không auto-fill được → chặn + dropdown chọn kind); OQ-393 (không thêm @testing-library/jsdom — UI test bằng e2e + unit logic thuần); OQ-394 (e2e assert parity ngữ nghĩa, không hash; restart server giữa commit và run trong e2e); OQ-395 (Watch thêm cột equipment/role + sửa cosmetic Ghi/Force chật ở 1280 px khi chạm Watch); OQ-396 (kiosk ẩn tab import/plant, mirror OQ-226); OQ-397 (học roleOverrides: confirm dialog trước khi ghi naming.yaml; từ chối thì không ghi); OQ-398 (B9: `GET /api/project` equipment shape `{id, model, roles: [{role, tag}]}`).

**Tier C (chặn — dừng phần bị chặn, báo owner, không tự đổi):**
- **TC-1:** e2e luồng trọn vẹn (§14 #8) đỏ sau 3 lần sửa → DỪNG, đề xuất thu hẹp (tách e2e wizard khỏi e2e run, hoặc hoãn commit qua UI sang CLI) — không hạ tiêu chí §14 #8 im lặng, không sửa expects để xanh.
- **TC-2:** đo lại sau OQ-381 làm harness đổi số (phải giữ (a) 175/177, (b) 50/50 — fixture dùng RUN_FBK nên không được đổi; nếu đổi → synonym fix sai, DỪNG và báo).
- **TC-3:** Tag Manager 20k cuộn giật trong e2e perf-scroll sau 3 lần tối ưu → DỪNG, đề xuất thu hẹp (giảm cột hiển thị mặc định / phân trang) — không bỏ yêu cầu virtualized §12.
- **Không có tier C chặn bắt đầu P2.8** (không quyết định owner nào còn mở chặn code; X-003/OQ-380 không chạm P2.8).

### Test target + gate

- Test mới **≥ 60 vitest** (tổng ~2905): server ~30 (session lifecycle + expiry, mapping/validate/diff/commit qua fastify inject trên fixture 300 + file 20k tổng hợp, suggest/apply API, tags read/write + safety net, plant models metadata, B9, plant snapshot mở rộng, WS manual/source); web logic thuần ~20 (API client typed, filter/group/sort Tag Manager, CSV export builder, field-descriptor → input mapping, i18n key coverage — mọi key dùng trong component mới đều có ở cả vi + en); component React KHÔNG unit test (OQ-393 — không testing-library; hành vi UI do e2e bắt).
- e2e Playwright (mới `p28-import-suggest-run.spec.ts`, ≥ 6 case): (1) wizard 5 bước trên fixture 300 (số diagnostic bước 4 đúng Bảng 2; quickfix IO-W002; diff; commit; banner restart); (2) restart server → Designer Suggestions hiện đúng bảng P2.7 (confident 36/review 14); (3) "Accept all confident" → equipment.yaml + tags.yaml ghi đúng, validate sau áp dụng xanh; (4) Equipment tab sửa params (form zod) + lưu → validate; (5) Simulation: chạy scenario A qua inspector (run → overload → FAULT_LAMP=1) + bật fault tay → PLC báo lỗi (parity ngữ nghĩa với CLI, KHÔNG assert hash — bài học P2.4); (6) Unassigned gán tay + học roleOverrides (confirm dialog → naming.yaml có override).
- Hồi quy e2e: `plant-closedloop.spec.ts` (A–D qua UI cũ) + `perf-scroll.spec.ts` mở rộng cho Tag Manager 20k dòng (cuộn mượt §12 — đo bằng Playwright trace, không tối ưu theo cảm giác).
- Gate: `lint && typecheck && depcheck && test && review:cheats` + `docs:diagnostics --check` + `build` 3/3 + `test:e2e` (spec mới + hồi quy); không hạ ngưỡng nào; smoke import 20k đã có ở P2.7 (không đo lại trừ khi pipeline server đổi).

### Rủi ro top-3

1. **Hiển thị sai mà trông đúng (rủi ro lớn nhất của UI):** wizard hiện sai số diagnostic / designer hiện sai confidence / inspector hiện sai eng → người dùng duyệt nhầm rồi commit file sai. Giảm bằng: số UI luôn lấy từ cùng hàm thuần server đã có (không tính lại ở web); Bảng 2 ghim số fixture; e2e assert số hiển thị == số CLI; eng hiện kèm raw để đối chiếu.
2. **Session/upload (OQ-382/383):** file lớn + session mất giữa chừng (restart server, hết hạn) → wizard mất trạng thái giữa bước 4–5, user phải làm lại. Giảm bằng: banner rõ khi session hết hạn (lỗi 410 + nút tải lại file); cap + expiry ghi trong API; test session expiry.
3. **Commit khi sim đang chạy (OQ-384):** user commit rồi tưởng sim đã nhận tags mới (sai im lặng). Giảm bằng: banner bắt buộc sau commit + Tag Manager/Designer hiện "đang xem file trên đĩa" vs "sim đang chạy bản cũ" (lấy từ `GET /api/sim/hash` + stepCount? — tối thiểu: banner + disable nút Run cho tới khi restart? KHÔNG disable — chỉ banner + ghi rõ; e2e chứng minh luồng restart).

### Commit plan (9 commit, mỗi commit gate xanh)

1. `fix(plant): thêm FB vào synonyms runFb (OQ-381)` — `FB` vào synonyms runFb của motor_dol + motor_vfd (chỉ runFb); đo lại harness (giữ 175/177, 50/50) + CLI motor-interlock (Bảng 3: RUN → motor_dol review tie, 1 tag gán); cập nhật test đã ghim hành vi cũ kèm lý do OQ-391. OQ-391.
2. `feat(server): GET /api/project equipment (B9) + GET /api/plant mở rộng` — project += equipment; plantSnapshot += signals + roleValues raw/eng + events ≤ 100; test. OQ-387/389/398.
3. `feat(server): import session API (upload → sheet → preview)` — session store trong bộ nhớ (UUID, expiry 30 phút) + 3 endpoint đầu wizard; test session lifecycle. OQ-382/383.
4. `feat(server): import mapping/validate/quickfix/diff/commit API` — 5 endpoint còn lại của wizard, tái dùng machinery P2.5/P2.6 (safety net); test trên fixture 300 (số Bảng 2). OQ-390.
5. `feat(server): suggest/apply/tags/models API + WS manual/source` — `POST /api/suggest`, `/suggest/apply`, `/suggest/role-override`, `GET /api/tags`, `POST /api/tags`, `GET /api/plant/models`, `POST /api/plant/equipment`, WS `plant.manual.set`/`plant.source.set`; test. OQ-386/388/392/397.
6. `feat(web): Import wizard 5 bước` — component + i18n + API client; unit logic thuần; e2e case (1).
7. `feat(web): Tag Manager + Watch hiểu tag plant` — bảng ảo hóa + lọc + sửa ô equipment/role + nhóm + xuất CSV; Watch thêm cột equipment/role; sửa cosmetic Ghi/Force ở 1280 px; e2e perf-scroll mở rộng. OQ-385/395.
8. `feat(web): Plant Designer + Equipment inspector + Event log` — 3 tab + form params zod + học roleOverrides (confirm) + inspector (role raw/eng, fault, manual/source) + Event log; e2e case (2)(3)(4)(6). OQ-386/392/397.
9. `docs(m2): P2.8 kết quả + đóng OQ-382…398` — chỉ docs: số test, e2e, OQ đóng/mở; e2e case (5) luồng trọn vẹn chạy ở commit 8 hoặc 9 (ghi rõ ở đâu).

### File mới/sửa

- Mới: `apps/server/src/import-routes.ts`, `apps/server/src/import-session.ts` (+ test); `apps/web/src/components/{ImportWizard,TagManager,PlantDesigner,EquipmentInspector,EventLog}.tsx`; `apps/web/src/api/import.ts`; `apps/web/e2e/p28-import-suggest-run.spec.ts`.
- Sửa: `apps/server/src/{routes,ws,sim-service}.ts` (+ test); `apps/server/package.json` (+ `@vcs/importers` workspace); `apps/web/src/{App.tsx,store.ts,i18n/vi.ts,i18n/en.ts}`; `apps/web/e2e/perf-scroll.spec.ts` (mở rộng Tag Manager); `packages/plant/src/models/{motor_dol,motor_vfd}.ts` (chỉ thêm synonym `FB` cho runFb — commit 1); `packages/schemas/src/protocol.ts` (2 message WS mới, additive); `docs/STATE.md` §32; `docs/open-questions.md` (OQ-382…398); `docs/OWNER-INBOX.md` (R-010 + §0).
- Không sửa: `packages/importers/src/**` (chỉ tái dùng), `packages/plant/src/engine.ts` (trừ khi WS manual/source cần getter events đã có — không đổi hành vi), ngưỡng/golden hiện có, `docs/verify-owner-guide.md`, `docs/AMENDMENTS.md` (B9 đã có từ trước — không thêm mục mới).

### OQ mới (OQ-382…398) + tier C còn mở

- OQ-382…398: tier B, xem `open-questions.md` (đầy đủ ở dưới). Không có OQ tier C mới ở P2.8.
- OWNER-INBOX: thêm **R-010** (duyệt sau — 17 mặc định tier B OQ-382…398 + quyết OQ-381); không có D/X/S mới; X-003/OQ-380 không đổi (vẫn mở, không chạm P2.8).
- Đề xuất ngoài phạm vi (ghi lại, không làm): reload endpoint `POST /api/sim/reload` (nếu owner veto mặc định OQ-384 — follow-up riêng, cần thiết kế stop/rebuild service an toàn); HMI/SVG designer (M4); test DSL (M3); đổi synonym ngoài `FB` (OQ-301 vẫn mở); SCR đổi mã PL-* (OQ-359/371).

### Kết quả implement

**Commit 1 — `fix(plant): thêm FB vào synonyms runFb (OQ-381)` (OQ-391):** `FB` vào synonyms runFb của motor_dol + motor_vfd (chỉ runFb; speedFb/posFb không đổi). Docgen lại: `docs/equipment/{motor_dol,motor_vfd,conveyor_simple}.md` (conveyor kế thừa roles dol). Precision harness giữ nguyên (a) 175/177, (b) 50/50, (c) 300/300, (d) khớp P2.6 — **TC-2 không nổ**. Gate commit 1: lint 0, typecheck 0, depcheck 0, test 2845/2845 (124 file).
- **Lệch Bảng 3 (tính tay sai, đo thật khác — ghi lại, không sửa test để khớp tính tay):** CLI motor-interlock thật ra `8 tags → 7 thiết bị (0 confident, 6 review, 1 unmatched), 2 tags gán`; RUN → **conveyor_simple** review conf 0.60, signals runCmd + runFb; ứng viên conveyor_simple=0.40, motor_dol=0.40. Nguyên nhân: (1) token `CMD` vốn đã là synonym runCmd → RUN_CMD đạt 0.8 (Bảng 3 viết nhầm 0.20); (2) conveyor_simple kế thừa toàn bộ roles motor_dol nên cũng đạt 0.40, hòa điểm chọn tên model asc → conveyor_simple thắng. Test đã cập nhật theo hành vi đo thật kèm lý do OQ-391: `suggest.test.ts` (OQ-381: scoreRole RUN_FB 0.2 → 0.8), `apps/cli/.../suggest.test.ts` (0 → 2 tags gán, RUN silo_bin → conveyor_simple, signals 0 → 2), `motor-dol.test.ts` (synonyms runFb += 'FB').

**Commit 2 — `feat(server): GET /api/project equipment (B9) + GET /api/plant mở rộng` (OQ-387/389/398):** `GET /api/project` += `equipment: [{id, model, roles: [{role, tag}]}]` static từ `model.plant` (không plant → `[]`); `plantSnapshot()` += `signals` (role→tag), `roleValues` (raw từ TagDB + eng do server tính bằng adapter), `events` ≤ 100 mới nhất; `GET /api/plant` trả `{equipment, events}`. Đơn vị eng theo thứ tự: params instance → scaling tag → role def → range (analog_sensor giữ unit trong params, role 'raw' không có unit — phát hiện khi test). Test mới: `sim-service.test.ts` (+1, Bảng 1 trên project tạm: raw 13824 → eng 50.0; raw 32511 → eng ≈ 117.589 + overRange; role Bool chỉ raw, không eng) + `ws.test.ts` (+1 REST B9 M01; cập nhật OQ-042 `equipment: []` và `/api/plant` hello-tags `{equipment: [], events: []}`). Gate commit 2: lint 0, typecheck 0, depcheck 0, test 2847/2847 (124 file).
- **Lệch Bảng 1:** plan ghi over-range eng "117.6" (làm tròn 1 chữ số); giá trị đúng 32511/27648×100 = 117.58897… — test assert giá trị đúng, ghi rõ làm tròn. **Không dựng được case "role analog không scaling → chỉ raw":** engine validate PL-E012 và từ chối load config như vậy — nhánh "không eng" trong `#roleValues` chỉ là phòng thủ (role Bool và config ngoài engine); ghi nhận ở test.

**Commit 3 — `feat(server): import session API (upload → sheet → preview)` (OQ-382/383):** store session trong bộ nhớ (`import-session.ts`: UUID, TTL 30 phút không hoạt động, tối đa 5 session/50 MB, hết hạn lười + chạm gia hạn); routes (`import-routes.ts`): `POST /api/import/session` (base64 JSON, chỉ .xlsx/.csv, cap 20 MB → 413, vượt session → 429, đọc workbook bằng `readXlsxBuffer`/`readCsvText`+`decodeText`), `GET /api/import/session/:id`, `POST /api/import/session/:id/sheet` (dò header + preview50 + columns), `DELETE`. Session mất/hết hạn → 410 + "tải lại file". Server thêm dep workspace `@vcs/importers` (lockfile cập nhật, `pnpm install` có EPERM chown `.modules.yaml` đã biết nhưng vẫn áp dụng). Test mới 12 (`import-routes.test.ts`, fastify inject + đồng hồ giả): fixture XLSX 2 sheet (IO List 306×10, Cover), header dòng 6, 10 cột, preview50 = 50, totalRows 300; CSV header dòng 6; 400/410/413/429; expiry; giới hạn store. Gate commit 3: lint 0, typecheck 0, depcheck 0 (181 modules), test 2859/2859 (125 file).
- **Lệch nhỏ:** Fastify giới hạn body mặc định 1 MB nên payload base64 lớn bị chặn trước khi tới handler (413 "Payload Too Large" không có thông báo rõ) → đặt `bodyLimit` riêng 30 MB cho route tạo session (base64 file 20 MB ≈ 27 MB); cap 20 MB thật vẫn do handler kiểm.

**Commit 4 — `feat(server): import mapping/validate/quickfix/diff/commit API` (OQ-390):** 5 endpoint còn lại của wizard trong `import-routes.ts`, tái dùng đúng machinery P2.5/P2.6 (`suggestMapping`, `buildProfile`, `gridToRecords`, `applyTransforms`, `validateImport`, `diffTags`, `applyCommit`, `safetyNetCheck`, `serializeTags`, `buildReport`/`reportToJson`/`reportToHtml`, `saveProfile`); session mở rộng với `mapping/profile/records/changed/validated/diff/acceptedCleanRows`; `registerImportRoutes` nhận project `dir`; profile build ở mapping nhưng chỉ ghi đĩa ở commit (tier A). Quickfix chỉ IO-W002 (chấp nhận tên làm sạch cho dòng đó trong session + validate lại). Commit từ chối khi có lỗi validate (400) hoặc safety-net lỗi (400); ghi tags.yaml + `io/io-list.normalized.csv` + `io/import-profile.yaml` + `reports/import-<timestamp>.json/.html`. Test mới 7 (`import-routes.test.ts`, 19 test trong file). Gate commit 4: lint 0, typecheck 0, depcheck 0 (181 modules), test 2866/2866 (125 file), cheats SẠCH (295 file).
- **Lệch Bảng 2 (đo thật khác — Bảng 2 đo không có equipment baseline):** validate fixture trên baseline motor-interlock = errors **18**, warnings **26** (23 IO-W030 + **3 PL-W010** — tag RUN_CMD/RUN_FB/OVL_OK đã gán của M01 vắng trong fixture; đúng theo `assignedTags` baseline), tổng **44** — không phải 18/23/41 của Bảng 2. Diff fixture vs motor-interlock: added **300**, removed **8**, unchanged **0**.
- **Luật IO-W002 (§8.6 bảng 3, đo thật):** space → `_` KHÔNG tính là đã làm sạch; chỉ ký tự lạ (vd `/` trong `MOTOR/01`) hoặc sửa leading-digit mới trigger IO-W002. Test quickfix dùng `MOTOR/01`.
- **Commit áp đúng diff kể cả xóa:** commit CSV sạch 2 tag xóa 8 tag cũ của motor-interlock (đúng ngữ nghĩa diff, mirror CLI); test assert `RUN_CMD` vắng sau commit.

**Commit 5 — `feat(server): suggest/apply/tags/models API + WS manual/source` (OQ-386/388/392/397):** file mới `apps/server/src/plant-routes.ts` + `zod-describe.ts` (+ test); `packages/schemas/src/protocol.ts` += WS `plant.manual.set` (value number|boolean — string chặn ở schema) + `plant.source.set` (sourceSpecSchema), additive, PROTOCOL_VERSION giữ 1; `sim-service.ts` += `plantManualSet`/`plantSourceSet` → ServiceResult; `ws.ts` += dispatch + handler; `server.ts` đăng ký `registerPlantRoutes(fastify, dir)`; `apps/server/package.json` += `zod: 4.6.7` (pin chính xác đã dùng toàn repo; lockfile +3 dòng).
- Endpoint: `POST /api/suggest` (suggest trên tags.yaml đã commit + naming); `POST /api/suggest/apply` (`{accepted, onlyConfident?}` — mirror CLI `--accept-confident`; auto-fill OQ-392: instance mới thiếu engMin/engMax/unit điền từ scaling của tag AI, rồi validate lại, diagnostics cũ trừ theo multiset `subtractDiagnostics`, từ chối 400 khi còn lỗi, ngược lại ghi tags.yaml + equipment.yaml; response gồm `autoFilled`); `POST /api/suggest/role-override` (token→role, role phải có trong registry, ghi `plant/naming.yaml` bằng dump đã validate schema — comment tay trong file mất ở lần học đầu, như serializeTags); `GET /api/tags` (từ đĩa); `POST /api/tags` (`{name, equipment?, role?}` — null xóa, chuỗi rỗng → 400, safety net); `GET /api/plant/models` (roles/params/faults/presets/observables/hasSource; params serialize bằng zod v4 public `z.toJSONSchema`); `POST /api/plant/equipment` (equipmentFileSchema + validatePlantConfig, từ chối 400).
- Test mới 17 (tổng 2883): zod-describe 4, plant-routes 10, ws manual/source 3. Gate commit 5: lint 0, typecheck 0, depcheck 0 (183 modules), cheats SẠCH (299 file), test **2882/2883** với 1 flake đã biết (sim-service 8ms-slice, họ OQ-055, dưới tải VM; chạy lại riêng 19/19 xanh — KHÔNG sửa kỳ vọng).
- **Đo thật (thí nghiệm, không suy đoán):** `z.toJSONSchema` cho type/minimum/maximum/enum/description/required; `.int()` sinh maximum **9007199254740991** (artifact MAX_SAFE_INTEGER) — đã bỏ, như minimum −MAX_SAFE_INTEGER. YAML dump quote `%` thành `unit: "%"`. `plcScanMs` luôn có sau transform của project-schema (mặc định = stepMs). `plCodeOf` trả `SIM-E001` cho lỗi engine không có mã nhúng nên manual/source trả `PL-E001` trực tiếp (mọi mode lỗi đều là lỗi plant-config). Nhóm LCP tách `M01_RUN_CMD`/`M01_RUN_FB` vs `M01_OVL_OK` thành 2 nhóm (`M01_RUN` + `M01`); `CR01_M01_*` gom 1 nhóm motor_dol **confident** (không phải review như ước tính); `CR01_PT01_PV` analog_sensor đơn tag cũng **confident**. switch_di chỉ có role `di` (synonyms DI/SWITCH/LS) — test tag phải là `CR01_LSH01_DI` mới gán được. Test WS phải giữ đủ 8 tag gốc motor (plc/ biên dịch với chúng); tag PV dùng địa chỉ `%IW4` (không phải `%IW0`, chồng `%I0.0/%I0.1`).

**Commit 6 — `feat(web): Import wizard 5 bước` (OQ-382/383/384):** 9 file, +1411/−4. `apps/web/src/api/import.ts` (client fetch typed `createImportClient(fetchFn = fetch)`, `ImportApiError` {status, message, diagnostics}, createSession/selectSheet/applyMapping/validate/quickfix/diff/commit/deleteSession; kiểu response local mirror JSON server — web KHÔNG import `@vcs/importers`, chỉ schemas/expr/hmi); `api/import.test.ts` (5 test, fetch stub); `components/ImportWizard.tsx` (5 bước, state local, tiến độ + hủy bằng DELETE session, bước 4 lọc diagnostic theo severity/code, click diagnostic → nhảy tới dòng nguồn trong preview 50 dòng bằng `scrollIntoView` + highlight, nút quickfix mỗi dòng IO-W002, bước 5 diff + commit + banner restart OQ-384; nút hủy ở CẢ 5 bước — thêm sau khi e2e thấy bước 5 thiếu); `App.tsx` (view `'import'`, nút `nav-import`, kiosk ẩn theo OQ-396); i18n khóa `import.*` (~50) ở `vi.ts`/`en.ts` + `I18N_KEYS` ở `i18n/index.ts` + test coverage (mọi key I18N_KEYS có ở cả 2 dict); e2e `p28-import-suggest-run.spec.ts` case (1a)(1b)(1c) — 3 test, xanh. Gate commit 6: lint 0, typecheck 0, depcheck 0 (186 modules), test **2889/2889** (128 file, +6), cheats SẠCH (303 file), e2e p28 3/3.
- **Lệch wire-shape (server là sự thật, đo bằng trace + curl):** server trả `sheets` là object `{name, rowCount, columnCount}`, KHÔNG phải `string[]` — client render object thành React child làm cả app unmount (tên file không hiện ở 1b); preview sheet là field `preview50`, KHÔNG phải `preview` (bước 2 không render ở 1a); kiểu `DiffResult` sai — shape thật từ `packages/importers/src/io-list/diff.ts`: `changed: TagChange[] {tag, field, old, next}`, `skippedManual: SkippedManual[] {tag, fields, reason}`, `renamedCandidates: {from, to, address}[]`. Client map wire → UI (`SessionCreateWire`, `SheetWire`); test stub dùng đúng shape wire thật.
- **Case (1) của plan viết ra không làm được — lệch đã giải quyết:** fixture 300 có 18 lỗi NỘI TẠI (IO-E001×6 tag trùng + IO-E011×12 địa chỉ chồng trong chính file) nên commit của nó luôn bị từ chối 400 theo luật commit 4. E2E hiện tại: (1a) CSV bẩn 2 dòng (`MOTOR/01`) → quickfix IO-W002, warnings 4→3 (1 IO-W002 + 3 PL-W010 từ baseline M01); (1b) fixture 300 → bước 4 errors 18 / warnings 26 (IO-E001×6, IO-E011×12, IO-W030×23, PL-W010×3), diff 300/8/0, commit **BỊ TỪ CHỐI** (assert banner lỗi 'validate có 18 lỗi', không `import-committed`, không banner restart); (1c) CSV sạch 2 tag (`CLEAN01/02` ở `%I1.0/%I1.1`, không chồng baseline `%I0.0–0.5`/`%Q0.0–0.1`) → diff 2/8/0, commit OK, filesWritten gồm tags/tags.yaml + io/io-list.normalized.csv + io/import-profile.yaml + reports/import-*, banner restart hiện. E2E spawn server riêng trên bản sao tạm motor-interlock ở cổng 4171 (pattern `plant-closedloop.spec.ts`/`e6.spec.ts`); webServer của suite vẫn phục vụ hello-tags ở 4170.
- **Bài học commit 6:** không sửa 2 file cùng lúc bằng 2 `muse.edit` song song (race làm mất edit — đã mất 1 lần ở commit 5/6, làm lại tuần tự); `echo "EXIT=$?"` sau pipe báo exit của pipe (tail), không phải của pnpm — đọc dòng `ELIFECYCLE` để biết exit thật của lint/typecheck.

**Commit 7 — `feat(web): Tag Manager + Watch hiểu tag plant` (OQ-385/395):** 14 file, +1235/−386. `TagManager.tsx` THAY `TagTable.tsx` làm view tags (xóa TagTable; `TagValueCell.tsx` tách ra, giữ nguyên hành vi ghi/ghi thử A19): bảng ảo hóa 20k (cùng pattern @tanstack/react-virtual), lọc theo tên/mô tả + controller + area + type + equipment, cột equipment/role join từ `GET /api/tags` (file trên đĩa) theo tên tag, sửa inline ô equipment/role (text + datalist, Enter/blur lưu qua `POST /api/tags`, rỗng = xóa/null), nhóm theo equipment (dòng header nhóm trong virtualizer, chưa gán '—' cuối), xuất CSV (builder thuần), ghi chú nguồn ("equipment/role đọc từ file trên đĩa…") + nút refresh (OQ-385); giữ toàn bộ testid của TagTable (`filter-text`, `filter-controller`, `filter-area`, `tags-count`, `tags-body`, `tag-<name>`, `value-<name>`, `toggle-*`, `input-*`, `try-write-*`). `tag-manager.ts` logic thuần (filterTagRows/groupTagRows/distinctEquipment/distinctRoles/buildTagCsv) + 8 unit test; `api/import.ts` += `getTags`/`updateTag` (+1 test). Watch (`PlcWorkspace.tsx`): +2 cột equipment/role (join GET /api/tags) + lọc theo equipment; sửa cột Ghi/Force chật ở 1280 px (ghi chú probe M1 trong `docs/verify-owner-guide.md`: "cột Ghi/Force hơi chật ở viewport 1280px, chữ dính nhau ('GhiForce'/'Bỏ forceXóa')") bằng padding ô `px-2 py-1` + `whitespace-nowrap` + input ghi `w-20`. i18n: `tags.filter.allTypes/allEquipment/unassigned`, `tags.col.equipment/role`, `tags.groupBy/exportCsv/refresh/sourceNote/meta.error`, `plc.watchFilterEquipment`. e2e: mới `tag-manager.spec.ts` (2 test: sửa equipment/role qua UI → file đổi, kiểm qua GET /api/tags; lọc + nhóm; Watch cột/lọc + bounding box Ghi/Force tách nhau ở viewport 1280 px) + mở rộng `perf-scroll.spec.ts` (test FPS nhóm) + sửa rò server perf-scroll (afterAll kill process group bằng `detached: true`, pattern e6/p28). Gate commit 7: lint 0, typecheck 0, depcheck 0, test **2898/2898** (129 file, +9), cheats SẠCH, e2e p28 3/3 + tag-manager 2/2 + plant-closedloop 4/4.
- **§10.2 "lọc theo trạng thái lỗi" KHÔNG làm được:** không có trạng thái lỗi cấp tag trong GET /api/tags hay WS snapshot — ghi là gap, không bịa.
- **Perf (đo thật, do môi trường, KHÔNG phải hồi quy):** perf-scroll 20k trên VM này — TagManager **30.7 FPS** không nhóm / **24.3** có nhóm; baseline đo trên worktree tại commit 6 (TagTable cũ, `~/.cache/vcs-c7base`, đã xóa): **19.3 / 34.3 FPS** qua 2 lần chạy (phương sai lớn giữa các lần). Ngưỡng 50 FPS không đạt được trên VM này (1.5 CPU chia sẻ) với cả 2 implementation. **Không đốt lần tối ưu TC-3 nào** (tối ưu theo trần VM là vô ích); cần đo lại trên phần cứng thật/CI. perf-scroll vẫn chạy tay (`VCS_RUN_PERF=1`, ngoài CI). Fixture `apps/web/e2e/fixtures/big-project/` sinh bằng `scripts/gen-big-project.ts` (gitignore, 20k tag: 10 000 DI + 10 000 DO, không có rule loopback).
- **Bài học commit 7:** `git add -u <file-đã-xóa>` lỗi sau khi `git rm` đã stage xóa (pathspec không khớp) — kiểm tra status trước khi add lại. ESLint `no-unnecessary-type-assertion` / `no-unnecessary-condition` bắt `as`/`??` thừa (sửa 2 lần ở commit 6/7). Repo cấm `eslint-disable` nếu không có ADR + allow-list (AGENTS.md §5) — dùng `useCallback` thay cho disable exhaustive-deps.

**Commit 8 — `feat(web): Plant Designer + Equipment inspector + Event log` (OQ-386/392/397):** 22 file, +6666/−3 (`043195f`). Server: `GET /api/plant/equipment` mới (file-backed, đọc equipment.yaml trên đĩa mỗi lần — nguồn params cho tab Equipment sau apply, không cần restart) + test (đọc lại file → GET sau trả bản mới; M01 gốc không có `params` — dùng default model, test assert đúng thực tế này); script `gen:suggest-project` vào root `package.json`. Web: `api/import.ts` += suggest/applySuggest/learnRoleOverride/getModels/getEquipment/saveEquipment/getPlant (+2 test); `plant-designer.ts` logic thuần (lastToken, parseParamValue theo ParamField, formatParamValue, isScalarParam, filterSuggestions, blockedEquipmentIds, formatEventLine, formatRoleValue) + 9 test; `ws-client.ts` += `plantManualSet`/`plantSourceSet` (validate clientMessageSchema chặn value string → false) + assert trong test hiện có; `PlantDesigner.tsx` 3 tab (Suggestions/Equipment/Unassigned) + `EquipmentInspector.tsx` (observables, roleValues raw/eng + cờ vượt dải, fault inject/clear/preset, manual/source khi hasSource) + `EventLog.tsx` (poll 1 s, ≤100 dòng); `App.tsx` view `'plant'` (kiosk ẩn, OQ-396) + nối callback manual/source/fault; i18n 64 khóa mới (`designer.*`/`inspector.*`/`eventlog.*`/`nav.plant`, cả vi + en, test coverage key xanh). Fixture `apps/web/e2e/fixtures/suggest-project/` (294 tag, sinh bằng `scripts/gen-suggest-project.ts` — mirror pipeline P2.5/P2.6 + dedupe 6 tên trùng, giữ địa chỉ chồng) + README. Gate commit 8: lint 0, typecheck 0, depcheck 0 (193 modules), test **2910/2910** (130 file, +12 mới), cheats SẠCH (313 file), `docs:diagnostics --check` khớp, build 3/3, e2e p28 7/7 lần đầu + plant-closedloop 4/4 + tag-manager 2/2.
- **Lệch so với plan (ghi lại, tier A):** plan không chỉ nguồn params cho tab Equipment sau apply — `GET /api/project` là snapshot lúc khởi động nên cũ sau apply; endpoint mới `GET /api/plant/equipment` là nguồn đúng (file-backed). Không sửa shape B9.
- **Phát hiện đo thật (OQ-392, trước khi code UI):** `vcs suggest --accept-confident` trên project 294 tag BỊ TỪ CHỐI (analog_sensor thiếu engMin/engMax/unit + switch_di CR02_SS02 thiếu kind); endpoint server auto-fill sửa hết analog_sensor, chỉ còn CR02_SS02 → apply 35/36 thành công (200, applied 35, autoFilled 29, diagnostics []), `vcs plant validate` OK (35 thiết bị, 294 tags). Vì vậy case (3) là 2 bước: "Accept all confident" → 400 nêu CR02_SS02 → "Áp dụng các nhóm còn lại" → 35. Đây là hành vi OQ-392 đúng thiết kế, không phải workaround.
- **Case (6) đo thật:** token unassigned toàn là distractor (BYPASS 23, TEMP 17, PWR/VIB 14, TEST 10, LOCAL/TORQ/ESTOP 8) — không có cặp tag→role sạch về ngữ nghĩa (mọi equipment đều đã đủ role optional). Chọn `CR01_BC01_SPEED` → `CR01_BC01` / `zeroSpeed` (tín hiệu tốc độ dùng cho phát hiện tốc độ 0 — hợp lý nhất trong fixture) + học token `SPEED` → `zeroSpeed`; test assert file (naming.yaml + tags.yaml), không khẳng định ngữ nghĩa tuyệt đối.
- **Bài học commit 8:** `GET /api/project` equipment của M01 không có `params` — test assert `undefined` thay vì default 500 (default chỉ tồn tại trong model, không trong file).

**Commit 9 — `docs(m2): P2.8 kết quả + đóng OQ-382…398` (commit này):** chỉ docs — bổ sung kết quả commit 4–8 vào STATE §32 (commit 4–7 trước đó chỉ báo cáo qua handoff, chưa ghi vào STATE), đóng OQ-381 + OQ-382…398 trong `open-questions.md`, ghi chú R-010 ở OWNER-INBOX. E2E case (5) luồng trọn §14 #8 chạy ở commit 9 (xem dưới) — TC-1 không nổ (đỏ 3 lần nhưng sửa xong trong 3 lần sửa cho phép: xem chi tiết).
- **Case (5) — 3 lần đỏ, 3 lần sửa (TC-1 KHÔNG nổ vì sửa xong trong giới hạn):** (1) tag fault vẫn false sau inject — nguyên nhân: sim khởi động ở IDLE, phải bấm Run mới chạy (chính là chân "chạy" của §14 #8); sửa: bấm `btn-run` + chờ `sim-state` RUNNING trước khi tiêm. (2) `page.goto` ERR_CONNECTION_REFUSED sau restart — nguyên nhân: race restart, server mới bind EADDRINUSE khi server cũ chưa nhả cổng 4172, health check chạm nhầm server cũ đang tắt dần; sửa: chờ cổng tự do hẳn rồi mới spawn. (3) assert Tag Manager sai — cell hiển thị `TRUE` (chữ hoa) kèm nút "Ghi thử" trong cùng cell, `toHaveText('true')` sai; sửa: `toContainText('TRUE')`. Sau sửa 3: p28 8/8 xanh.
- **Giới hạn §14 #8 (ghi thật, không phóng đại):** luồng trọn được bao phủ bởi case (1)+(2)+(3)+(5) cộng lại, KHÔNG phải 1 test duy nhất — vì fixture 300 không commit được qua wizard (18 lỗi nội tại) còn motor-interlock có 0 confident để apply. Đề xuất follow-up (không làm ở P2.8): nút "áp dụng nhóm review đã chọn" ở Designer, hoặc fixture 300 biến thể commit được, để 1 test duy nhất đi hết luồng trên 1 project.
- **Tổng kết P2.8 (đo thật, gate cuối trên cây live):** lint 0; typecheck 0; depcheck 0 (193 modules); test **2910/2910** (130 file — từ 2845 cuối P2.7, **+65 test mới**, vượt target ≥60); cheats SẠCH (313 file); `docs:diagnostics --check` khớp; build 3/3; e2e **p28 8/8** (1a, 1b, 1c, 2, 3, 4, 5, 6) + plant-closedloop 4/4 + tag-manager 2/2; perf-scroll KHÔNG chạy trong gate (chạy tay, VM-limited — xem commit 7). TC-1 không nổ; TC-2 không nổ (harness giữ 175/177, 50/50, 300/300); TC-3 không đốt lần tối ưu nào (trần VM, cần đo lại trên phần cứng thật — KHÔNG hạ ngưỡng 50 FPS).
- **OQ đóng ở P2.8:** OQ-381 (qua OQ-391, commit 1) + OQ-382…398 (17 OQ, commit 2–9). Vẫn mở: OQ-380 (tier C, X-003 — acceptance thật UNVERIFIED, M2 ký sau), OQ-301/302/303, OQ-320…325 (tier B, không chạm P2.8).

## §33 — D-009 — resolveDb: IN_OUT top-level theo kích thước tự nhiên (PLAN)

> **Prompt (D-009, SCR OQ-399):** "Sửa `resolveDb` — IN_OUT top-level layout theo kích thước tự nhiên + hiện field (đọc được như field thường), thay slot DInt 4 byte ẩn + đọc → T005."
>
> **Bối cảnh:** Bằng chứng TIA 2026-11-27 của chủ sản phẩm (CPU 1511-1 PN): `DB_Sub.io: Int` @4.0 (2 byte, hiện trong DB), `s` @6.0 — IN_OUT top-level cũng kích thước tự nhiên, giống IN_OUT lồng (OQ-161 đã đóng). OQ-125 (quyết 2026-11-25) bị bác bỏ → SCR OQ-399. Chủ sản phẩm quyết D-009 = A 2026-11-27 (sửa ngay phase nhỏ).
> **Branch:** `m1/d009-inout-natural` (tách từ `a77ebd1`, tip nhánh `docs/toc-index` = `develop` trên GitHub sau merge PR #40).
> **Trạng thái:** ☑ plan → ☑ implement → ☑ gate → ☐ PR → ☐ merge.
> **Phạm vi:** `resolveDb` + `dbForFb` (đồng bộ) + M1 §3.5 + AMENDMENTS A23 + semantics §12/§14/§15 + đóng OQ-399. Bảng P (38 byte) KHÔNG đổi. OQ-400 (lệch layout rộng hơn) KHÔNG chạm — D-010/probe FB_Probe là việc riêng.

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- M1 spec §3.5 (dòng 173–174): layout instance DB = `VAR_INPUT + VAR_OUTPUT + VAR_IN_OUT (tham chiếu, M1: 4 byte nội bộ không lộ) + VAR(static)` — 1 dòng duy nhất nói về slot 4 byte trong spec (grep "4 byte": chỉ dòng 174; dòng 146 là vùng nhớ, không liên quan).
- `packages/vendor-siemens/src/scl/typecheck.ts` — `resolveDb` (~dòng 1141): nhánh FB thường map IN_OUT → `type: 'DInt'` (dòng 1194) rồi lọc khỏi `fields` (dòng 1208–1209); nhánh system-FB/OQ-163 (dòng ~1147) layout từ def, không có IN_OUT — giữ nguyên. `fbInterfaceStruct` (dòng 611): input+output+inout(tự nhiên)+static — đã đúng, KHÔNG đổi. Tra cứu field DB → T005 ở dòng 1488/1506 (lookup chung, không special-case IN_OUT — sau sửa `io` tự resolve, không sửa lookup).
- `packages/runtime-iec/src/layout.ts` (§3.4, 6 quy tắc): (1) Bool gói bit; (2) Byte 1 byte; (3) kiểu ≥ 2 byte bắt đầu chẵn; (4) LReal chẵn (không căn 8); (5) struct bắt đầu/kết thúc chẵn; (6) **tổng làm tròn chẵn** (`roundUpEven`, trừ struct rỗng). DInt chỉ căn chẵn (không căn 4) — khớp FB_T cũ (slot @2..5).
- `packages/runtime-iec/src/ir-testkit.ts` — `dbForFb` (dòng 315): lặp lại quy tắc slot (map inout → DInt, dòng ~320; lọc fields) — PHẢI đồng bộ. Callers có IN_OUT: FB_Inc (`interpreter.test.ts:224`, `softplc-scan.test.ts:494`, inout `cnt: Int`) và FB_Latch (`softplc-scan.test.ts:312`, inout `ioCount: Int`); FB_Out/FB_X không có IN_OUT.
- Bằng chứng TIA (2026-11-27, đã đo): DB_Motor iStart @0.0, qRun @2.0, tOn @4.0 TON_TIME 16 byte, cCount @20.0 CTU_INT 6 byte, sub @26.0 (a @26.0, q @28.0, io @30.0, s @32.0) = 33 byte; DB_Sub a @0.0, q @2.0, io @4.0, s @6.0 = 7 byte nội dung.
- Đã đo thật bằng compile (parent, `compileSclProgram`): DB_Motor size 38 (iStart @0.0, qRun @0.1, tOn @2, cCount @20, sub @30); DB_Sub size 10 (a @0, q @2.0, s @8.0, io ẩn slot DInt @4–7).
- Golden IR JSON: `fb-motor.json` (`inout: []`), `fc-scale.json` (`inout: []`), `db-motor.json` (DB STRUCT, không phải fbname) — **không golden nào chứa DB có IN_OUT → không đổi golden**.
- OQ mở liên quan: OQ-399 (SCR này, tier B); OQ-400 (tier B, lệch layout rộng — không chạm); OQ-161 đã đóng 2026-11-27.

### Tóm tắt hiểu biết (≤ 8 dòng)

1. Chỉ 2 chỗ lặp quy tắc slot: `resolveDb` (production) + `dbForFb` (testkit) — sửa cả hai, cùng một thay đổi: IN_OUT dùng đúng kiểu khai báo, không lọc khỏi fields.
2. Sau sửa, `"DB".io` resolve như field thường qua lookup chung (typecheck.ts:1488/1506) — không sửa lookup, interpreter, lower hay `DbStore` (size lấy từ `IrDb.size`).
3. Bảng tính tay (dưới): DB_Sub 10 → 8 (không phải 7 — quy tắc (6) làm tròn chẵn; offsets khớp TIA từng byte); FB_T 8 → 6; FB_X (lower) 6 → 4; FB_Inc_DB 4 → 2; FB_Latch_DB 8 → 6; DB_Motor giữ 38.
4. Spec đổi 1 dòng (§3.5) + AMENDMENTS **A23** mới (ghi TRƯỚC khi code, theo luật SCR); semantics 4 chỗ (§12 note + §14/~564 + §15/~686, ~705).
5. Init DB ghi vào `io`: cho phép (field tồn tại — cùng luật OQ-125: chỉ field không tồn tại mới T005); ghim bằng test, ghi lựa chọn tier B vào plan.
6. Test: 3 `it` cập nhật kỳ vọng (FB_T, FB_X, FB_S chỉ đổi tên) + 5 `it` mới (DB_Sub layout/read/init, `dbForFb` unit, runtime read); không golden nào đổi.
7. Gate: lint + typecheck + depcheck + test + review:cheats + diagnostics --check; KHÔNG e2e/bench (compiler-only, không đổi server/UI/hiệu năng).
8. Tier C: bảng P đổi; golden churn ngoài danh sách; slot 4 byte còn sót ở chỗ khác.

### Phạm vi

**Làm:**
- Code: `resolveDb` nhánh FB thường (typecheck.ts ~1183–1209): IN_OUT dùng `toDecl` như input/output (giữ `init` nếu có — như các section khác), bỏ map DInt + bỏ lọc `inoutNames`; cập nhật comment §3.5/OQ-125. `dbForFb` (ir-testkit.ts ~306–348): cùng thay đổi (bỏ map DInt + bỏ lọc), cập nhật comment.
- Spec/docs TRƯỚC code: M1 §3.5 dòng 174 → câu mới; AMENDMENTS **A23** (bảng A, xem Thiết kế); semantics §12 note + §14 + §15 (xem Thiết kế); OQ-399 đóng khi merge (không đóng ở plan).
- Test (xem Test target): cập nhật 3 `it` cũ + thêm 5 `it` mới; testkit `dbForFb` có unit test trực tiếp mới.
- Init-DB: cho phép ghi vào field IN_OUT (test ghim lựa chọn tier B).

**Không làm (ghi lại, không chạm):**
- `fbInterfaceStruct` (đã đúng — OQ-161 đóng), nhánh system-FB/OQ-163, lookup T005 (1488/1506), interpreter/lower/`DbStore`/SoftPlc, bảng P (38 byte), golden IR JSON, `docs/acceptance/M1.md` (bản ghi nghiệm thu đã ký — kết luận ở OQ table + STATE + semantics).
- OQ-400 (Bool gói bit / TON 18 vs 16 / CTU 10 vs 6 / tổng 38 vs 33): D-010 + probe FB_Probe là việc riêng; phase này chỉ sửa đúng IN_OUT top-level.
- Hạ ngưỡng/sửa golden để cho xanh; e2e/bench (không cần — xem Test target).

### Thiết kế

**Thay đổi code (2 chỗ, cùng một thay đổi ngữ nghĩa):**
1. `typecheck.ts` `resolveDb` (~1183–1209): `decls` = input + output + inout (qua `toDecl`, giữ nguyên kiểu khai báo + `init`) + static; xóa dòng map `type: 'DInt'` (1194) và lọc `inoutNames` (1208–1209) — `fields = laid.fields` trực tiếp. Comment mới: "Layout instance DB (§3.5, OQ-399/A23): VAR_INPUT + VAR_OUTPUT + VAR_IN_OUT (kích thước tự nhiên, hiện field) + VAR(static), theo thứ tự khai báo."
2. `ir-testkit.ts` `dbForFb` (~306–348): tương tự — `decls` dùng đúng kiểu khai báo cho mọi section (bỏ nhánh DInt), bỏ `.filter` loại inout; comment mới cùng nội dung. (Chỉ kiểu scalar — tiền lệ hiện có giữ nguyên; FB có IN_OUT kiểu struct/array vẫn throw như cũ.)

**Thứ tự bắt buộc (luật SCR):** commit spec (M1 §3.5 + A23) TRƯỚC commit code. Không code theo §3.5 mới khi AMENDMENTS chưa ghi.

**AMENDMENTS A23 (bảng A — implementer ghi nguyên văn, chỉ thay "Khi nào" nếu cần):**
| A23 | M1 §3.5: instance DB layout `VAR_IN_OUT` (tham chiếu, 4 byte nội bộ không lộ) | **IN_OUT layout theo kích thước tự nhiên của kiểu khai báo, hiện field như field thường (đọc/ghi/init được).** Bằng chứng TIA 2026-11-27 (CPU 1511-1 PN): `DB_Sub.io: Int` @4.0 (2 byte), `s` @6.0. Quyết bởi chủ sản phẩm 2026-11-27 (D-009 chọn A). `resolveDb` + `dbForFb` đồng bộ; bảng P không đổi. | D-009 |

**M1 §3.5 dòng 174 (mới):** "- Mỗi FB được gọi với instance DB (`\"FB_Motor_DB\"`) có layout = `VAR_INPUT + VAR_OUTPUT + VAR_IN_OUT (kích thước tự nhiên, hiện field) + VAR(static)` theo thứ tự khai báo."

**Semantics (4 chỗ):**
- §12 note TIA (dòng 361): "…`resolveDb` (top-level, slot DInt 4 byte ẩn + T005) **sai so với TIA** (SCR OQ-399)" → "…`resolveDb` top-level **đã sửa ở D-009 (A23)**: IN_OUT kích thước tự nhiên, hiện field; DB_Sub 8 byte (7 nội dung + làm tròn chẵn §3.4(6)) vs TIA 7 byte — lệch 1 byte đuôi, xem OQ-400".
- §14 (~dòng 564): công thức layout "(4 byte nội bộ, không lộ)" → "(kích thước tự nhiên, hiện field)".
- §15 (~dòng 686): cùng công thức + "truy cập field IN_OUT trong DB → T005" → "truy cập field IN_OUT trong DB như field thường (A23)".
- §15 (~dòng 705): "Layout IN_OUT của **multi-instance lồng** chưa nhất quán với DB top-level (`fbInterfaceStruct` dùng kích thước tự nhiên, không slot 4 byte — OQ-161, mở)" → "Layout IN_OUT **nhất quán ở cả hai mức** (kích thước tự nhiên) — OQ-161 đóng 2026-11-27, OQ-399/A23 sửa top-level."

### Bảng tính tay

Tính từ `layout.ts` (Bool gói bit; kiểu ≥ 2 byte bắt đầu chẵn; tổng làm tròn chẵn — quy tắc (6)). Đối chiếu TIA 2026-11-27.

> **Hiệu đính (quan trọng):** brief ban đầu kỳ vọng DB_Sub mới size **7**. Tính tay từ `layout.ts` cho **8**: nội dung kết thúc byte 7 (s @6.0, 1 bit) → quy tắc (6) làm tròn chẵn → 8. Offsets khớp TIA từng byte (a @0, q @2.0, io @4.0, s @6.0); chỉ đuôi 1 byte lệch (TIA 7 — TIA không làm tròn chẵn ở đây; xem OQ-400). Test assert **8**, kèm comment giải thích (quy tắc (6) + TIA 7). KHÔNG đổi quy tắc (6) trong phase này.

| DB | Cũ (slot DInt, đã đo) | Mới (tự nhiên, tính tay) | TIA |
|---|---|---|---|
| DB_Sub (a Int, q Bool, io Int IN_OUT, s Bool) | size 10: a @0, q @2.0, io ẩn @4–7, s @8.0 | **size 8**: a @0 (2B), q @2.0, io @4 (2B), s @6.0; fields [['a',0,2],['q',2,1],['io',4,2],['s',6,1]] | 7 byte nội dung (cùng offsets) |
| FB_T (a Bool, q Bool, io Int IN_OUT, st Int) | size 8: a @0.0, q @0.1, io ẩn @2–5, st @6; `"DB_T".io` → T005 | **size 6**: a @0.0, q @0.1, io @2 (2B), st @4 (2B); fields [['a',0,1],['q',0,1],['io',2,2],['st',4,2]]; `"DB_T".io` đọc được (Int) | — (FB_T chỉ dùng test) |
| FB_X lower (IN Bool, Q Bool, IO Int IN_OUT) | size 6: IN @0.0, Q @0.1, IO ẩn @2–5 | **size 4**: IN @0.0, Q @0.1, IO @2 (2B); fields [['IN',0,1],['Q',0,1],['IO',2,2]] | — |
| FB_Inc_DB (cnt Int IN_OUT) | size 4, fields [] | **size 2**, fields [['cnt',0,2]] | — |
| FB_Latch_DB (iSet/iReset Bool, qOut Bool, ioCount Int IN_OUT, sLatched Bool) | size 8: iSet @0.0, iReset @0.1, qOut @0.2, ioCount ẩn @2–5, sLatched @6.0 | **size 6**: iSet @0.0, iReset @0.1, qOut @0.2, ioCount @2 (2B), sLatched @4.0 | — |
| DB_Motor (bảng P, không IN_OUT top-level) | size 38 | **size 38 — KHÔNG ĐỔI** (guard tier C) | 33 (lệch OQ-400, không chạm) |

### Mơ hồ (phân loại)

**Tier A (tự quyết):** thứ tự commit (spec → code+test → semantics/OQ-đóng); tên test mới; vị trí file test mới (`ir-testkit.test.ts` mới cho unit `dbForFb`); comment giải thích size 8 vs TIA 7 trong test DB_Sub.
**Tier B (mặc định + ghi OQ):** Init DB ghi vào field IN_OUT → **cho phép** (field tồn tại — cùng luật OQ-125: chỉ field không tồn tại mới T005); ghim bằng test; nếu bằng chứng TIA sau này cho thấy khác thì SCR mới. `init` trên khai báo IN_OUT (vd `io : Int := 5` trong VAR_IN_OUT) → giữ nguyên luật `toDecl` (init đi kèm field như mọi section) — test ghim cùng test init-DB.
**Tier C (dừng, hỏi — xem "tier C còn mở"):** TC-1/TC-2/TC-3 dưới đây.

### Test target + gate

**Cập nhật (3 `it`, kỳ vọng cũ → mới, kèm lý do trong comment/test name):**
1. `packages/vendor-siemens/src/scl/typecheck-coverage.test.ts` — `it('DB dạng "fbname" có IN_OUT → slot 4 byte, field không lộ (truy cập → T005)')` → đổi tên thành `... IN_OUT kích thước tự nhiên, field hiện (đọc được)` + kỳ vọng FB_T mới (fields + size 6) + thay assert T005 bằng assert đọc `"DB_T".io` OK (gán vào `#n : Int`, `expectNoErrors`).
2. `packages/vendor-siemens/src/scl/lower-coverage.test.ts` — `it('DB dạng "fbname" qua lowerFile → IrDb có fbName + layout ...')` → fields + size 4 (FB_X mới).
3. `packages/vendor-siemens/src/scl/typecheck-coverage.test.ts` — `it('DB dạng "fbname" → layout INPUT+OUTPUT+IN_OUT(4B, không lộ)+STATIC (§3.5)')` (FB_S, không có IN_OUT) → chỉ đổi tên (bỏ "(4B, không lộ)"), kỳ vọng giữ nguyên (size 6).

**Mới (5 `it`):**
4. `typecheck-coverage.test.ts` — DB_Sub layout: fields [['a',0,2],['q',2,1],['io',4,2],['s',6,1]], size 8 (comment: quy tắc (6) + TIA 7).
5. `typecheck-coverage.test.ts` — `"DB_Sub".io` đọc được (gán vào temp Int, `expectNoErrors`) + ghi được (`"DB_Sub".io := 5` compile OK).
6. `typecheck-coverage.test.ts` — init DB ghi vào `io`: `DATA_BLOCK "DB_Sub" "FB_Sub" BEGIN "DB_Sub".io := 5; END_DATA_BLOCK` → `expectNoErrors` + `init == 5` (ghim lựa chọn tier B).
7. `packages/runtime-iec/src/ir-testkit.test.ts` (MỚI) — unit `dbForFb` với interface có IN_OUT (FB_T-like): fields + size 6, `io` hiện.
8. `packages/vendor-siemens/src/scl/softplc-std.test.ts` (nhóm P-S7, cạnh bảng P) — runtime: compile FB_Sub + DB_Sub + Main gọi DB_Sub, chạy scan, `plc.read('"DB_Sub".io')` trả đúng giá trị đã ghi/alias (chứng minh field sống trong bộ nhớ, không chỉ ở typecheck).

**Không đổi:** golden IR JSON (không file nào chứa DB có IN_OUT — đã rà: `fb-motor.json`/`fc-scale.json` `inout: []`, `db-motor.json` là DB STRUCT); bảng P (38 byte, test P-S7 giữ nguyên); FB_Inc/FB_Latch/FB_Out/FB_X behavior tests (không assert layout — chạy lại để xác nhận, không sửa kỳ vọng).

**Gate (theo repo AGENTS.md §2 — chạy thật, dán kết quả):** `pnpm lint && pnpm typecheck && pnpm depcheck && pnpm test && pnpm review:cheats` + `pnpm docs:diagnostics --check` (catalog không đổi — T005 vẫn dùng ở lookup chung; `--check` chỉ xác nhận file sinh không lệch). **KHÔNG e2e** (không đổi server/UI — compiler-only), **KHÔNG bench** (không đổi đường nóng). Target test: toàn suite xanh (baseline 2910 test, +5 mới −0 xóa → ~2915; implementer báo số chính xác).

### Rủi ro top-3

1. **Size 8 vs TIA 7 gây hiểu lầm "chưa khớp TIA"** — giảm thiểu: comment trong test + plan + semantics ghi rõ quy tắc (6) làm tròn chẵn; lệch 1 byte đuôi thuộc OQ-400, không phải lỗi của phase này.
2. **`dbForFb` sót ở test khác (FB_Inc/FB_Latch đổi size 4→2 / 8→6)** — giảm thiểu: đã rà — không test nào assert size/fields/snapshot-bytes của 2 DB này (chỉ assert hành vi alias qua %M); gate full suite bắt nếu sót.
3. **Init-DB vào IN_OUT (tier B) sai so với TIA** — giảm thiểu: test ghim lựa chọn + ghi rõ trong plan; bằng chứng TIA ngược lại → SCR mới, không sửa lén.

### Commit plan (5 commit, mỗi commit gate xanh)

1. ☑ `docs: OQ-161 đóng (bằng chứng TIA) + SCR OQ-399/400 + D-009/D-010` (`5c4a0c2`) — gom docs chờ commit sẵn (OQ-161/OQ-399/OQ-400, D-009/D-010, STATE §4/§5, semantics §12, verify-guide §5). KHÔNG code.
2. ☑ `plan(m1): D-009 — resolveDb IN_OUT tự nhiên (STATE §33)` — plan này + OQ-399 ghi "plan: STATE §33" (vẫn mở tới khi merge). KHÔNG code.
3. ☐ `docs(m1): §3.5 + AMENDMENTS A23` — spec TRƯỚC code (1 dòng §3.5 + 1 hàng A23 nguyên văn trong Thiết kế). Gate: lint/typecheck (docs-only, test không cần chạy lại nhưng chạy nhanh để chắc).
4. ☐ `fix(vendor-siemens): resolveDb + dbForFb IN_OUT tự nhiên` — code 2 chỗ + cập nhật 3 `it` cũ + thêm 5 `it` mới (mục Test target). Gate full (lint/typecheck/depcheck/test/cheats + diagnostics --check).
5. ☐ `docs: semantics §12/§14/§15 + đóng OQ-399` — 4 chỗ semantics + OQ-399 → "☑ đóng (D-009, merge phase m1/d009-inout-natural)" + STATE §33 điền "Kết quả implement". Gate full rồi mới PR.

### File mới/sửa

| File | Đổi gì |
|---|---|
| `docs/STATE.md` §33 | Plan này (commit 2); commit 5 điền "Kết quả implement" |
| `docs/open-questions.md` OQ-399 | Commit 2: ghi "plan: STATE §33"; commit 5: đóng |
| `docs/specs/M1-soft-plc-spec.md` §3.5 (dòng 174) | 1 dòng → câu mới (commit 3) |
| `docs/AMENDMENTS.md` | Thêm hàng **A23** (commit 3) |
| `packages/vendor-siemens/src/scl/typecheck.ts` | `resolveDb` ~1183–1209 (commit 4) |
| `packages/runtime-iec/src/ir-testkit.ts` | `dbForFb` ~306–348 (commit 4) |
| `packages/vendor-siemens/src/scl/typecheck-coverage.test.ts` | Cập nhật 2 `it` (FB_T, FB_S tên) + thêm 3 `it` (DB_Sub layout/read/init) (commit 4) |
| `packages/vendor-siemens/src/scl/lower-coverage.test.ts` | Cập nhật 1 `it` (FB_X) (commit 4) |
| `packages/runtime-iec/src/ir-testkit.test.ts` | MỚI — unit `dbForFb` (commit 4) |
| `packages/vendor-siemens/src/scl/softplc-std.test.ts` | Thêm 1 `it` runtime DB_Sub.io (commit 4) |
| `docs/semantics.md` §12 + §14 + §15 | 4 chỗ (commit 5) |

### OQ mới + tier C còn mở

- Không OQ mới (OQ-399 đã có từ 2026-11-27; không phát sinh OQ trong plan — init-DB tier B ghi trong plan, không mở OQ).
- **TC-1 — bảng P đổi:** test P-S7 DB_Motor ≠ 38 byte → **DỪNG**, không sửa kỳ vọng bảng P; báo parent (tiền đề "FB_Motor không có IN_OUT top-level" sai hoặc `resolveDb` chạm static).
- **TC-2 — golden IR churn ngoài danh sách:** `git diff` chạm golden JSON khác (`fb-motor.json`/`fc-scale.json`/`db-motor.json` phải KHÔNG đổi) → **DỪNG**, báo parent (không tự đổi golden).
- **TC-3 — slot 4 byte còn sót:** grep `slot 4 byte|4 byte nội bộ|type: 'DInt'` sau commit 4 còn hit ngoài comment lịch sử (STATE/OQ/AMENDMENTS) → **DỪNG**, mở rộng phạm vi có phê duyệt (không tự sửa ngoài danh sách File mới/sửa).

### Kết quả implement

- Commit 3 `fe645e5` docs(m1): §3.5 dòng 174 + AMENDMENTS A23 (nguyên văn §33). Gate: lint + typecheck xanh.
- Commit 4 `4f0efce` fix(vendor-siemens): `resolveDb` (IN_OUT qua `toDecl`, bỏ map DInt + bỏ lọc `inoutNames`, `fields = laid.fields`) + `dbForFb` đồng bộ + `checkDbInit` cho nhánh DB instance FB (trước đây chỉ chạy ở nhánh STRUCT nên init ở DB `"fbname"` từng bị bỏ qua im lặng — cần cho test init `io == 5`; xem "Sai khác" dưới). 3 `it` cũ cập nhật (FB_T size 6, FB_X size 4, FB_S chỉ đổi tên) + 5 `it` mới (DB_Sub layout size 8, đọc/ghi `"DB_Sub".io`, init `io == 5`, unit `dbForFb`, runtime alias ghi 8 vào DB). Bảng P giữ 38 byte (test P-S7 xanh). Golden JSON không đổi (TC-2). Không còn slot 4 byte IN_OUT (TC-3 — 5 hit `type: 'DInt'` còn lại ở `std/defs.ts` là field ẩn `_start`/`_accum` của TON/CTU, có từ trước phase, không phải slot IN_OUT).
- Commit 5 `docs: semantics §12/§14/§15 + đóng OQ-399` (commit này): 4 chỗ semantics theo §33 + OQ-399 → ☑ đóng.
- Gate cuối (implementer, chạy thật): `pnpm lint` xanh; `pnpm typecheck` xanh; `pnpm depcheck` xanh (no dependency violations, 193 modules); `pnpm test` **2915/2915** (131 files; baseline 2910 + 5 mới, đúng plan); `pnpm review:cheats` SẠCH (314 file); `pnpm docs:diagnostics --check` khớp. KHÔNG e2e/bench (compiler-only, theo §33).
- Lưu ý: 2 lần chạy `vitest` trực tiếp (không qua script `test`) báo 1–2 test đỏ — đều là test `tags.test.ts` cần `globalThis.gc` (`NODE_OPTIONS=--expose-gc` chỉ có ở script `test`); chạy đúng `pnpm test` thì 2915/2915 xanh. Không phải lỗi code.

## §34 — G2 — Gói nghiệm thu M2 (§14 #8 follow-up + docs/acceptance/M2.md) (PLAN)

> **Prompt (G2):** "Lập plan cho gói nghiệm thu G2 (M2) — chỉ lập plan, KHÔNG code, KHÔNG commit, KHÔNG mở PR. Phạm vi: (1) §14 #8 follow-up (luồng trọn 1 test duy nhất); (2) gói nghiệm thu `docs/acceptance/M2.md` cho cả 9 mục §14, #4 ghi UNVERIFIED chờ file X-003."
>
> **Bối cảnh:** M2 P2.1–P2.8 đã merge hết vào develop (PR #31–#39 + #41 D-009 + #42 bench `.cmd` fix, develop `5a9cc99`); test 2915/2915; bench trên máy Windows của chủ sản phẩm 5/5 PASS (2026-11-27 15:08 +07). G2 chưa ký (docs/STATE.md/§8 hàng M2 trống); `docs/acceptance/M2.md` chưa có. X-003 ĐÃ QUYẾT A 2026-11-27 15:15 (gửi file I/O thật để đo) — file chưa có (chủ sản phẩm báo 17:07 +07: chưa làm được ngay, chắc sang tuần). Plan này chỉ làm phần KHÔNG cần file thật.
> **Branch:** `m2/g2-acceptance` (cắt từ `origin/develop` @ `5a9cc99` — implementer fetch + xác nhận `git rev-parse origin/develop` trước khi cắt; KHÔNG cắt từ nhánh local `m2/bench-windows-spawn` @ `f407bd1` vì nó chứa 3 commit local đã có nội dung tương đương trên develop; nhánh local cũ giữ nguyên, không xóa).
> **Trạng thái:** ☑ plan → ☐ implement → ☐ gate → ☐ PR → ☐ merge → ☐ ký (ký là tier C, chỉ chủ sản phẩm).
> **Phạm vi:** (1) §14 #8 follow-up — 1 e2e duy nhất đi trọn luồng trên 1 project; (2) `docs/acceptance/M2.md` — bằng chứng cho cả 9 mục M2 §14 (theo mẫu `docs/acceptance/M1.md`, G1/PR #27). §14 #4 GHI UNVERIFIED chờ file X-003 (không dùng số fixture để tuyên bố đạt trên dữ liệu thật).

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- M2 spec §14 (9 tiêu chí, tất cả phải đạt), §11.1/§11.2 (golden model + engine), §11.3 (fixture 300 + ngưỡng (a)–(d)), §11.4 (demo A–D), §12 (ngưỡng: plant ≥ 1500 sau A22, closedloop ≥ 1000), §8.5 (chuẩn hóa địa chỉ), §16 mục 1 (việc của chủ sản phẩm).
- AMENDMENTS: A21 (StepCtx slot số, D-008), A22 (ngưỡng plant 1500), A23 (IN_OUT tự nhiên, D-009), D9 (§16.5 chữ), E8 (dữ liệu thật ẩn danh), B9 (`GET /api/project` equipment).
- docs/STATE.md/§32 (P2.8, commit 9: giới hạn §14 #8 + đề xuất follow-up), §33 (D-009 — mẫu plan phase nhỏ + commit plan), §2 (bảng tiến độ: hàng G2 "☐ chưa"; hàng P2.7/P2.8 lỗi thời — đã merge PR #38/#39 nhưng bảng chưa cập nhật), §8 (ký duyệt — hàng M2 trống).
- docs/acceptance/M1.md (mẫu gói: mục lục, kết luận, CHƯA ĐẠT, CẦN KIỂM TAY, bằng chứng từng tiêu chí, bằng chứng bổ sung, sai khác, quyết định còn chờ, ký duyệt).
- `apps/web/e2e/p28-import-suggest-run.spec.ts` (header comment + case (1b) 18 lỗi/commit bị từ chối + (1c) commit OK + case (2)(3)(5) Designer/run/fault).
- `packages/importers/src/io-list/validate.ts` (IO-E001 dòng 290: báo dòng sau; IO-E011 dòng 305: báo CẢ HAI dòng mỗi cặp chồng lấn), `suggest.precision.test.ts` (harness: 177 role-known, assert errors 18/warnings 23/IO-E001 6/IO-E011 12/IO-W030 23/tổng 41), `scripts/gen-io-fixture.ts` (DIRTY_COUNTS dòng 249; `buildExpectedYaml` viết từ signals SAU khi áp dirt — expected.yaml của biến thể phải sinh mới, không dùng lại file gốc).
- docs/OWNER-INBOX.md/X-003 (A 2026-11-27 15:15, đang chờ file; D-003 A ẩn danh) + R-010 (chờ chủ sản phẩm duyệt sau — AI không tick thay).
- `apps/web/e2e/fixtures/suggest-project/` (`vcs.project.yaml`: controller PLC1 loopback, stepMs/plcScanMs 100, không có `plc/`; README: 294 tag, 50 thiết bị — 36 confident/14 review/0 unmatched, 176 tag gán).

### Tóm tắt hiểu biết (≤ 8 dòng)

1. G2 = 2 việc: (1) 1 e2e duy nhất §14 #8; (2) `M2.md` cho 9 mục §14 — #4 UNVERIFIED chờ X-003.
2. Fixture 300 bẩn có 18 lỗi nội tại (E001×6 + E011×12) nên không commit được qua wizard — đó là lý do P2.8 phải tách luồng; sửa fixture gốc bị cấm (bằng chứng §11.3 (d) + harness ghim 18/23/41).
3. Biến thể sạch = cùng seed, chỉ tắt dirt trùng (6 tag + 6 địa chỉ khôi phục) → 0 lỗi, commit được; expected.yaml phải sinh mới (file gốc viết từ signals sau dirt).
4. Base cho 1 test phải là project tối thiểu (0 tag, loopback, không `plc/`) — lấy motor-interlock làm base thì commit xóa 8 tag baseline → PLC FB_Motor mất tag (commit áp đúng diff kể cả xóa — đã đo ở P2.8 commit 4).
5. Số assert e2e phải đo bằng CLI trước (suggest/apply stats), không ghim từ plan.
6. `M2.md` theo mẫu `M1.md`; kết luận ghi rõ 8/9 ĐẠT + #4 UNVERIFIED (tiền lệ G1: M1 ký với §16.5 + OQ-161 chưa quyết, ghi rõ trong gói).
7. Ký M2 là tier C — plan này không ký, không tick R-010, không quyết X-003 path.
8. Edit chưa commit (verify-guide §1, X-003 A) đi theo nhánh G2 ở commit 0 — không mất, không PR docs riêng (xem Thiết kế).

### Phạm vi

**Làm:**
- Việc 1 (§14 #8): cờ sinh fixture sạch + fixture `io-list-300-clean` (3 file) + fixture base project tối thiểu + 1 e2e duy nhất `g2-full-flow.spec.ts` đi trọn luồng trên 1 project/1 server.
- Việc 2 (gói M2): `docs/acceptance/M2.md` — bằng chứng cho cả 9 mục §14 (số liệu từ gate bản sao sạch ở commit 4) + mục CẦN KIỂM TAY + QUYẾT ĐỊNH CÒN CHỜ + bảng KÝ DUYỆT để trống.
- Docs kèm: STATE §34 (plan này + điền kết quả), §2 (hàng G2 + sửa 2 hàng P2.7/P2.8 lỗi thời), commit 0 gom edit chưa commit (xem Thiết kế).

**Không làm (ghi lại, không chạm):**
- Đo §14 #4 trên dữ liệu thật (chờ file X-003 — follow-up riêng, xem Thiết kế); dùng số fixture để tuyên bố đạt trên dữ liệu thật.
- Sửa fixture 300 gốc (`fixtures/io-list-300.xlsx`/`.csv`/`expected.yaml`) — bằng chứng §11.3 + precision harness; sửa nó phá 2 bằng chứng.
- Sửa pipeline P2.5/P2.6 (`validate`/`diff`/`commit`/`suggest`/`apply`), server, web Designer (trừ khi e2e chứng minh cần — khi đó dừng, báo parent, không tự mở rộng).
- Hạ ngưỡng §14 (plant 1500/closedloop 1000/90%/95%), sửa golden/ngưỡng để xanh, sửa expects để xanh.
- Ký M2, tick R-010, quyết X-003 path (file vs ký với #4 UNVERIFIED), probe FB_Probe (D-010), VERIFY §14, T-002/T-003, S-001/2/3 — việc của chủ sản phẩm, ghi trong M2.md mục còn chờ.
- `docs/acceptance/M1.md` (bản ghi đã ký), `docs/acceptance/state-notes-draft.md` (nháp, không commit), `user-chat/` (không commit).

### Thiết kế

**Quyết định §14 #8 — CHỌN phương án B (fixture 300 biến thể commit được).**

| Phương án | Nội dung | Kết luận |
|---|---|---|
| **B — CHỌN** | Biến thể sạch của fixture 300 (cùng seed, chỉ tắt dirt trùng) + 1 e2e duy nhất trên project tối thiểu | Nhỏ nhất thỏa đúng chữ §14 #8, bằng chứng mạnh nhất |
| A — LOẠI | Nút "áp dụng nhóm review đã chọn" ở Designer | Xem lý do loại dưới |
| C — LOẠI | Sửa fixture 300 gốc cho sạch | Phá bằng chứng §11.3 (d) + harness ghim 18/23/41 |
| D — LOẠI | Import fixture 300 vào motor-interlock rồi sửa 18 lỗi bằng tay qua wizard | Không có quickfix cho E001/E011 (chỉ IO-W002 có "sửa nhanh"); sửa tay 18 dòng = "sửa file bằng tay", trái §14 #8; commit xóa 8 tag baseline → PLC mất tag |
| E — LOẠI | Bỏ chân import khỏi e2e #8, chỉ test Designer → run | Trái chữ §14 #8 ("import → …") |

**Vì sao B nhỏ nhất + đúng nhất:**
1. Không đổi code sản phẩm (chỉ script sinh fixture + dữ liệu fixture + e2e) — rủi ro hồi quy thấp nhất; A đổi UI Designer (checkbox chọn nhóm + nút + wiring apply) vì một nhu cầu của test.
2. Luồng nhân quả liền mạch: chính 300 tag vừa import được gợi ý → áp dụng → chạy → tiêm lỗi → quan sát. A: chân import (2 tag CLEAN01/02, 0 confident) và chân apply (nhóm RUN của baseline motor-interlock) không liên quan nhau — thỏa chữ nhưng bằng chứng yếu, reviewer có thể chất vấn.
3. Tái dùng machinery đã có: `gen-io-fixture.ts` (thêm cờ), pattern `gen-suggest-project.ts`, helper restart server của case (5), assert quan sát của case (5).
4. A vướng ambiguity tie-model: nhóm RUN hòa điểm motor_dol/conveyor_simple 0.40 (đo thật ở P2.8 commit 1) — UI phải cho chọn model, thêm việc + thêm quyết định. B không vướng.
5. Nút "áp dụng nhóm review đã chọn" vẫn là tính năng tốt cho người dùng thật — ghi lại làm follow-up riêng (không làm ở G2), không vứt ý.

**Việc 1 — chi tiết:**
- Generator: thêm cờ `--clean-duplicates` vào `scripts/gen-io-fixture.ts` (parse args ở `main`, ~dòng 695): khi bật, `DIRTY_COUNTS.duplicateTag = 0`, `duplicateAddress = 0`; giữ `missingType` 15 + `suffixVariant` 9 (không sinh lỗi — đã chứng minh ở Bảng 1) và seed mặc định 20261126. `writeIoFixture` ghi vào thư mục out mới — KHÔNG ghi đè `fixtures/`.
- Fixture mới: `fixtures/io-list-300-clean/` — `io-list-300-clean.xlsx` + `io-list-300-clean.csv` + `expected.yaml` (sinh mới — khác gốc đúng 12 dòng: 6 tag + 6 địa chỉ khôi phục) + `README.md` ngắn (nguồn: cùng seed 20261126, chỉ tắt dirt trùng; dùng cho e2e §14 #8; KHÔNG dùng cho precision harness §11.3 — harness vẫn dùng fixture bẩn gốc).
- Base project mới (viết tay, 3 file + README): `apps/web/e2e/fixtures/empty-project/` — `vcs.project.yaml` (sao khối simulation/controller của suggest-project: PLC1 loopback, stepMs/plcScanMs 100; KHÔNG có `plc/`), `tags/tags.yaml` rỗng (schema-valid — implementer xác nhận `tagsFileSchema` chấp nhận; nếu không thì dùng file rỗng tối thiểu mà schema chấp nhận, ghi rõ), `plant/equipment.yaml` rỗng (như suggest-project ban đầu).
- E2e mới: `apps/web/e2e/g2-full-flow.spec.ts` — 1 test duy nhất, port 4173 (implementer grep xác nhận trống; pattern server riêng như p28, webServer của suite ở 4170):
  1. Wizard: upload variant XLSX → sheet IO List → header dòng 6 → total 300 → mapping tag/address → validate: errors **0**, warnings = IO-W030 ×N (số đo commit 2, neo 23) → diff added **300** / removed **0** / unchanged **0** → commit OK → filesWritten (tags/tags.yaml + io/io-list.normalized.csv + io/import-profile.yaml + reports/import-*) → banner restart hiện.
  2. Restart server (tái dùng đúng pattern `restartServer2` của case (5): chờ cổng tự do hẳn rồi mới spawn — race EADDRINUSE đã đỏ 1 lần).
  3. Designer Suggestions: stats (số đo commit 2; neo suggest-project: 50 thiết bị, 36 confident, 14 review, 0 unmatched, 176 gán) → "Accept all confident" → THEO SỐ ĐO: nếu 400 vì CR02_SS02 thiếu kind thì bấm "áp dụng các nhóm còn lại" (như case (3)), nếu OK thì đi tiếp — KHÔNG sao chép case (3) mù → applied N (neo 35, đo lại) → `GET /api/plant/equipment` thấy N thiết bị → `vcs plant validate` OK.
  4. Restart server lần 2 (OQ-384).
  5. Simulation: sim IDLE → bấm Run → chờ `sim-state` RUNNING (chính là chân "chạy" của §14 #8 — bài học case (5) lần đỏ 1) → inspector chọn CR01_FCV02 (valve_ctrl; xác nhận có sau apply — theo số đo) → inject fault `stuck` → quan sát 3 chỗ như case (5): inspector fault hiện + role fault true; Event log có fault + CR01_FCV02; Tag Manager lọc `CR01_FCV02_FAULT` → `TRUE` (assert `toContainText('TRUE')` — chữ hoa + nút "Ghi thử" trong cùng cell, bài học case (5) lần đỏ 3).
  6. Toàn bộ qua UI + restart server theo OQ-384 — không sửa file bằng tay (test chỉ lái UI; restart process không phải sửa file).
- Assert parity NGỮ NGHĨA, không assert hash UI == CLI (bài học P2.4).
- **Đo trước, viết assert sau (luật):** commit 2 đo CLI xong, ghi số thật vào §34 mục "Kết quả đo" rồi mới viết assert e2e ở commit 3. Số neo trong plan là ước/neo, không phải kỳ vọng ghim.

**Việc 2 — `docs/acceptance/M2.md` (theo mẫu `M1.md`):**
- Mục lục; bảng meta (ngày lập, nhánh `m2/g2-acceptance`, môi trường bản sao sạch + lệnh install thật, Node, PR chứa M2: #31–#39 + #41 + #42).
- Kết luận tổng thể: **8/9 ĐẠT + §14 #4 UNVERIFIED** (ghi rõ ngay đầu, không giấu) — tiền lệ G1: M1 ký với §16.5 + OQ-161 chưa quyết, ghi rõ trong gói.
- Tiêu chí CHƯA ĐẠT: chỉ #4 (UNVERIFIED — chờ file X-003; lý do + follow-up).
- Tiêu chí CẦN KIỂM TAY (chủ sản phẩm): (1) rà M2.md + duyệt R-010; (2) VERIFY M2 §14 với PLCSIM + mã thật (đang mở — xem `docs/verify-owner-guide.md` §3); (3) probe FB_Probe (D-010 — không chặn G2, ghi rõ); (4) X-003: gửi file (khi tới — đo + ký sau) hoặc quyết ký với #4 UNVERIFIED; (5) ký M2 ở STATE §8 (tier C).
- Bằng chứng theo từng tiêu chí §14 (mỗi mục "Trạng thái: ..." + lệnh đã chạy + kết quả dán nguyên văn/số):

| Mục §14 | Trạng thái (dự kiến) | Bằng chứng (nguồn — đo lại ở gate G2, commit 4) |
|---|---|---|
| #1 gate xanh, M1 không hồi quy | ĐẠT | `lint && typecheck && depcheck && test && review:cheats && docs:diagnostics --check && docs:equipment --check && build && test:e2e && bench` trên bản sao sạch; test 2915/2915 + test mới của việc 1 (implementer báo số chính xác) |
| #2 golden model (§11.1) + engine (§11.2) | ĐẠT | Đếm case golden thật (`golden/<model>.golden.yaml` + test count) theo số tối thiểu §11.1 (dol 14, vfd 10, onoff 10, ctrl 6, analog 8, switch 8, silo 6, conveyor 8; mỗi fault ≥ 1 test; adapter ≥ 12); engine: determinism/thứ tự/link/ownership/snapshot/restore/heap; neo: P2.3 golden 77 case, plant coverage 97,13% |
| #3 demo A–D qua CLI + UI, hash tất định | ĐẠT | CLI `vcs plant run` A–D (§11.4) + e2e `plant-closedloop.spec.ts` 4/4; determinism 2 lần + restore giống hệt (OQ-317) |
| #4 import fixture 300 đạt §11.3 | **UNVERIFIED** | Proxy fixture: (a) 175/177, (b) 50/50, (c) 300/300, (d) 18 lỗi/23 warnings — GHI RÕ là proxy, KHÔNG chứng minh trên dữ liệu thật; follow-up X-003 (dưới) |
| #5 mã chẩn đoán IO-*/PL-* có test + thông báo hành động được | ĐẠT | 74 mã (P2.6), mỗi mã ≥ 1 test; message nêu dòng/tag/gợi ý; `docs/diagnostics.md` sinh tự động, CI `--check` khớp |
| #6 hiệu năng §12 | ĐẠT (kèm giới hạn đã biết) | Bench Bảng 3 (VM đo lại ở gate G2 + Windows 15:08 đã đo); ngưỡng plant ≥ 1500 (A22/D-008), closedloop ≥ 1000, softplc ≥ 1000, TagDB ≥ 10M, orchestrator ≥ 100k. Giới hạn ghi rõ: perf-scroll 20k 30.7/24.3 FPS trên VM vs ngưỡng 50 — KHÔNG hạ, cần đo lại trên phần cứng thật (P2.8 commit 7) |
| #7 `docs/equipment/*.md` sinh tự động, CI kiểm không lệch | ĐẠT | `pnpm docs:equipment --check` khớp trên bản sao sạch |
| #8 UI luồng trọn, e2e xanh | ĐẠT (sau việc 1) | `g2-full-flow.spec.ts` 1 test xanh (import variant → duyệt gợi ý → chạy → tiêm lỗi → quan sát, không sửa file bằng tay) |
| #9 không `any` ngoài ranh giới I/O; `plant` không import `runtime-iec`/UI; không thời gian/ngẫu nhiên thật | ĐẠT | lint (allow-list thời gian/ngẫu nhiên) + depcheck/dependency-cruiser xanh |
- Bằng chứng bổ sung (gate + bench đầy đủ, bản sao sạch — như M1.md); Sai khác so với spec (đã được quyết — chỉ cái chạm M2: A22 ngưỡng 1500, A21 StepCtx slot số (D-008 A+B), A23 (D-009), D9 chữ §16.5); Quyết định còn chờ chủ sản phẩm (X-003, R-010, D-010 probe, T-002/T-003, S-001/2/3 — ghi rõ cái nào chặn ký, cái nào không); Ký duyệt (bảng trống như M1.md — "Chữ ký ghi vào STATE §8 sau khi duyệt — AI không tự ký").

**Commit 0 — edit chưa commit đi theo nhánh này (quyết định của plan, KHÔNG được làm mất):**
- `docs/verify-owner-guide.md` (§1 bench 15:08): ĐI THEO NHÁNH G2 (commit 0) — là bằng chứng §14 #6 mà M2.md tham chiếu; PR docs riêng tạo phụ thuộc thứ tự merge mà không thêm giá trị.
- `docs/OWNER-INBOX.md` + `docs/open-questions.md` (X-003 B→A, OQ-380): ĐI THEO NHÁNH G2 (commit 0) — là bản ghi quyết định mà M2.md §14 #4 dựa vào; đã do chủ sản phẩm quyết, implementer chỉ commit lại, không quyết thêm.
- `docs/acceptance/state-notes-draft.md` + `user-chat/`: KHÔNG commit (untracked, không bao giờ commit).
- §2 hàng P2.7/P2.8 lỗi thời (đã merge PR #38/#39 nhưng bảng ghi "plan xong/chưa làm") → sửa kèm commit 0 (docs-only, 2 dòng).
- Kiểm tra sau khi cắt nhánh: `git status --short` phải hiện đúng 4 file sửa (OWNER-INBOX, open-questions, verify-owner-guide, STATE) + 0 file lạ; nếu thiếu file nào → DỪNG, báo parent.

**Follow-up khi file X-003 tới (KHÔNG làm ở phase này — ghi sẵn để không quên):**
- Nhánh riêng `m2/g2-x003-measure` (từ develop sau khi G2 merge — hoặc trên nhánh G2 nếu file tới trước khi G2 merge/PR).
- File ẩn danh theo D-003 A → `fixtures-real/` (đã `.gitignore`, không commit) hoặc kênh riêng; AI chỉ đọc trong VM, không commit.
- Chạy `vcs suggest` trên file thật; ground truth = equipment+role do chủ sản phẩm xác nhận (duyệt bảng suggest hoặc file đối chiếu); mẫu số = tín hiệu có ground truth; pass khi ≥ 90% tín hiệu và ≥ 95% thiết bị (§11.3).
- Nếu < 90% → hiệu chỉnh `naming.yaml`/synonym/descKeywords (đổi dữ liệu, không đổi thuật toán) rồi đo lại; ghi kết quả vào `M2.md` #4 + đóng OQ-380.
- PR → merge → chủ sản phẩm ký M2 (STATE §8). Nếu chủ sản phẩm ký G2 TRƯỚC khi file tới (với #4 UNVERIFIED — tiền lệ G1), việc đo trở thành follow-up sau M2 (ghi rõ trong M2.md + STATE) — quyết định này là của chủ sản phẩm (tier C), implementer không tự chọn.
- **Quyết định 2026-11-30 10:05 +07 (owner chọn "Chờ file X-003, đo rồi ký sau"):** đo trước, ký sau — nhánh "ký trước với #4 UNVERIFIED" KHÔNG được chọn. Thứ tự cố định: file tới → đo trên `m2/g2-x003-measure` → cập nhật M2.md #4 + đóng OQ-380 → PR → ký M2 ở §8.
- **Kết quả đo 2026-11-30 (nhánh `m2/g2-x003-measure`, commit `e44a9ec` + `bc4bdf8` + `1a6f309`):** file `signal_list_v2.xlsx` về 13:12 +07 (199 tín hiệu, PLC air blaster prepolSC — làm lại từ đầu vòng 3, chỉ dựa trên file v2); vòng 3: baseline 36/199, W1/W2 = 199/199 (100%); phát hiện F7 (tie-break A–Z gán nhầm `closeCmd`, SCR OQ-403) + F5/F6 tái diễn (SCR OQ-402) + crash khi file có cell comment (SCR OQ-404); template import IO list chuẩn `docs/acceptance/io-list-template.xlsx` (14 cột, đã kiểm thử import không profile: mapping 14/14 high, 0 lỗi). Chủ sản phẩm trả lời 5/5 câu hỏi 13:24 +07 (PON1 = openCmd đúng; 9 Y = 9 van độc lập; chọn W2; PRV01 làm sạch table, không cần đo; F5/F6 CÓ ưu tiên sửa phase tiếp theo). Parent tự chạy lại W2 13:25 +07: KHỚP 199/199, `closeCmd` 0. **§14 #4 ĐẠT** (a) 199/199, (b) 199/199, (c) 199/199 — `docs/acceptance/M2.md` #4 cập nhật ĐẠT, OQ-380 ĐÃ ĐÓNG, `docs/acceptance/x003-naming.yaml` (W2) chính thức. Còn lại: PR nhánh này merge → mở PR develop→main (D-001). ✅ ĐÃ KÝ 2026-11-30 (anh rà M2.md + tick R-010 + ký, 13:44 +07).

### Bảng tính tay

**Bảng 1 — 18 lỗi của fixture 300 (suy ra từ code thật, khớp số đo).** Nguồn: `scripts/gen-io-fixture.ts` dòng 249 (`DIRTY_COUNTS = { missingType: 15, suffixVariant: 9, duplicateTag: 6, duplicateAddress: 6 }`); `packages/importers/src/io-list/validate.ts` dòng 290 (IO-E001: báo dòng sau) + dòng 305 (IO-E011: báo CẢ HAI dòng mỗi cặp chồng lấn).

| Dirt | Số hàng | Diagnostic | Cách tính | Số lỗi |
|---|---|---|---|---|
| duplicate-tag (6) | 6 | IO-E001 | Mỗi hàng dirt 1 lỗi (chỉ báo dòng sau; hàng donor trước đó không bị báo) | ×6 |
| duplicate-address (6) | 6 | IO-E011 | Mỗi cặp chồng lấn báo cả 2 dòng (hàng dirt + hàng donor) → 6×2 | ×12 |
| missing-type (15) | 15 | — (0) | signalType suy ra từ địa chỉ (sniff/normalize) → không diagnostic | 0 |
| suffix-variant (9) | 9 | — (0) | Chỉ đổi hậu tố runFb (RUN_FBK/RUNNING/…) → không diagnostic, chỉ ảnh hưởng scoring | 0 |
| Địa chỉ PEW/PIW (23) | 23 | IO-W030 | Cảnh báo bỏ tiền tố P (§8.5) — không chặn commit | warnings ×23 |
| **Tổng** | | | **Lỗi 18 + warnings 23 = 41 diagnostics** | **18 lỗi** |

Khớp số đo: precision harness assert `errors 18, warnings 23, IO-E001 6, IO-E011 12, IO-W030 23, total 41`; case (1b) đo thêm +3 PL-W010 (baseline motor-interlock M01 — không phải lỗi của fixture).

**Bảng 2 — Biến thể sạch kỳ vọng (implementer đo lại bằng CLI ở commit 2, ghi số thật vào §34 trước khi viết assert e2e).**

| Hạng mục | Kỳ vọng (suy ra) | Ghi chú |
|---|---|---|
| Validate variant (CLI, không baseline) | errors **0**; warnings = IO-W030 ×N | 0 lỗi vì không còn trùng tag/địa chỉ (Bảng 1: missingType/suffixVariant không sinh lỗi). N neo 23 — CÓ THỂ lệch ±vài vì 6 địa chỉ gốc được khôi phục có thể là PEW/PIW; KHÔNG ghim 23, đo lại |
| PL-W010 trên base trống | ×0 | Không có tag baseline đã gán (khác case (1b) +3) |
| Diff trên base trống | added **300** / removed **0** / unchanged **0** | Base không có tag nào — suy ra từ định nghĩa diff, implementer xác nhận bằng chạy thật |
| Commit | OK (0 lỗi) → filesWritten: tags/tags.yaml + io/io-list.normalized.csv + io/import-profile.yaml + reports/import-*.json/.html + banner restart | Warnings không chặn commit (tiền lệ case (1c): 3 warnings vẫn commit OK) |
| Suggest trên variant (CLI) | Đo lại — neo suggest-project (294 tag): 50 thiết bị (36 confident, 14 review, 0 unmatched), 176 tag gán | Variant 300 tag → dự kiến ~50 thiết bị, confident ~36–38, assigned ~182 — CHỈ LÀ ƯỚC, KHÔNG GHIM |
| Apply | "Accept all confident" → theo số đo (400 vì CR02_SS02 thiếu kind như case (3), hoặc OK); "áp dụng các nhóm còn lại" → applied N (neo 35, đo lại) → `vcs plant validate` OK | KHÔNG sao chép case (3) mù — hành vi theo số đo variant |
| Run/fault | Sau restart lần 2: sim RUNNING → inject `stuck` CR01_FCV02 → inspector fault + role fault true; Event log có fault + CR01_FCV02; Tag Manager `CR01_FCV02_FAULT` = TRUE | Như case (5) — CR01_FCV02 phải có trong N thiết bị đã apply (xác nhận theo số đo) |

**Bảng 3 — Bench §14 #6 (đã đo — gate G2 đo lại số VM trên bản sao sạch; số Windows lấy từ verify-owner-guide §1, không đo lại).**

| Bench | Ngưỡng | VM (parent gate PR #42, bản sao sạch) | Windows máy anh (15:08 +07, develop sau PR #42) |
|---|---|---|---|
| TagDB set/get | ≥ 10.000.000 ops/s | 47.838.792 | 100.303.468 |
| Orchestrator | ≥ 100.000 bước/s | 507.879 | 1.034.340 |
| SoftPlc | ≥ 1.000 scan/s | 1.683 | 3.833 |
| Plant | ≥ 1.500 bước/s (A22) | 2.602 | 5.957 |
| Closed-loop | ≥ 1.000 bước/s | 1.358 | 3.340 |

### Mơ hồ (phân loại)

**Tier A (tự quyết, ghi lại):** tên cờ (`--clean-duplicates` — gợi ý, implementer có thể đổi tên nếu lý do rõ), tên thư mục fixture (`fixtures/io-list-300-clean/`), tên file e2e (`g2-full-flow.spec.ts`), port e2e (4173 — kiểm tra trống bằng grep trước), thứ tự commit, wording `M2.md` (theo mẫu `M1.md`), tên test mới (nếu có).
**Tier B (mặc định + ghi lại, không mở OQ mới trừ khi ghi rõ):**
- B1: base project tối thiểu dùng loopback controller, không PLC thật — vì §14 #8 không đòi PLC (chân "PLC báo lỗi" quan sát qua tag fault ở Tag Manager, như case (5)); demo A–D qua PLC thật đã có ở §14 #3 (plant-closedloop e2e + CLI). Ghi trong §34 + `M2.md` #8.
- B2: assert e2e theo số đo CLI (ghi số thật vào §34 trước khi viết assert); số neo trong plan không phải kỳ vọng ghim.
- B3: mục "Cần kiểm tay" nằm trong `M2.md` (như `M1.md`); implementer kiểm tra `docs/REVIEW-CHECKLISTS.md` §2 đã có mục M2 chưa — nếu chưa có thì KHÔNG tạo file/checklist mới ở phase này.
- B4: perf-scroll 20k ghi là giới hạn đã biết ở §14 #6 (không hạ ngưỡng, không đo lại ở G2 — đo lại trên phần cứng thật là việc riêng, như P2.8 đã ghi).
- B5: OQ-380 giữ MỞ tới khi đo X-003 xong hoặc M2 ký (theo quyết định của chủ sản phẩm lúc ký).
- B6: expected.yaml của variant khác gốc đúng 12 dòng (6 tag + 6 địa chỉ); precision harness gốc KHÔNG đổi (vẫn assert 18/23/41 trên fixture bẩn).
**Tier C (chặn — xem "tier C còn mở" dưới):** TC-G1…TC-G4; ký M2; quyết X-003 path; hạ ngưỡng §14; sửa golden/ngưỡng.

### Test target + gate

- **Vitest mới: 0 bắt buộc** (phase này không thêm unit test — chỉ fixture + e2e; nếu implementer muốn ghim cờ generator thì +1 test nhỏ cho `--clean-duplicates`, tier A).
- **e2e mới: `g2-full-flow.spec.ts`, 1 test** (luồng trọn §14 #8 — xem Thiết kế). Hồi quy trong gate G2: `p28-import-suggest-run.spec.ts` 8/8 + `plant-closedloop.spec.ts` 4/4 + `tag-manager.spec.ts` 2/2 (chạy trong gate G2, không chỉ spec mới).
- **Gate (theo repo AGENTS.md §2 + mẫu M1.md — chạy thật, dán kết quả):** bản sao sạch trên home disk (`~/.cache/vcs-g2-gate`, KHÔNG `/tmp` — `/tmp` nhỏ; `TMPDIR=$HOME/.cache/tmp`; `git archive` + `pnpm install --frozen-lockfile` thật): `lint && typecheck && depcheck && test && review:cheats && docs:diagnostics --check && docs:equipment --check && build && test:e2e && bench`. Ghi log ra file + `echo $?` từng lệnh, KHÔNG pipe qua `tail` trong chuỗi `&&`; `pnpm` qua `npx -y pnpm@10.15.0` (exec VM không có pnpm trần). Bench VM đo lại (Bảng 3); bench Windows lấy số đã đo (không chạy lại trên VM). Target: toàn suite xanh (baseline 2915 test + 0 mới bắt buộc → implementer báo số chính xác); e2e mới 1/1 + hồi quy 14/14.

### Rủi ro top-3

1. **Số đo variant lệch neo mà không rõ nguyên nhân** (confident/review/assigned khác suggest-project nhiều) → giảm: đo CLI trước, ghi số vào §34, đối chiếu từng nhóm review (harness in danh sách review groups); TC-G3.
2. **E2e 1 test dài, flake do timing/restart** (tiền lệ case (5) đỏ 3 lần: IDLE-chưa-Run, race cổng EADDRINUSE, `TRUE` chữ hoa) → giảm: tái dùng đúng pattern restart (chờ cổng tự do hẳn), bấm Run + chờ RUNNING, assert `toContainText('TRUE')`; TC-G1 sau 3 lần sửa.
3. **Gói M2.md bị hiểu là "M2 đã đạt" trong khi #4 UNVERIFIED** → giảm: kết luận tổng thể ghi rõ "8/9 ĐẠT + #4 UNVERIFIED" ngay đầu; mục CHƯA ĐẠT chỉ có #4; bảng ký duyệt để trống "(chờ duyệt)"; STATE §8 không ký cho tới khi chủ sản phẩm quyết.

### Commit plan (6 commit, mỗi commit gate xanh)

0. `docs: ghi X-003 A + bench §1 Windows + sửa hàng §2 P2.7/P2.8` — gom edit chưa commit (OWNER-INBOX, open-questions OQ-380, verify-owner-guide §1) + sửa 2 hàng §2 lỗi thời. Chỉ docs. Gate: lint/typecheck nhanh (docs-only). Kiểm tra `git status --short` trước/sau — đủ 4 file, không mất edit (xem Thiết kế).
1. `plan(m2): G2 — gói nghiệm thu M2 (STATE §34)` — plan này + hàng G2 ở §2 → "☑ plan xong (plan STATE §34; implement chưa — chờ triển khai)". KHÔNG code.
2. `feat(test): fixture io-list-300-clean + đo CLI` — cờ `--clean-duplicates` + 3 file fixture + đo validate/suggest/apply bằng CLI, ghi số thật vào §34 mục "Kết quả đo". Gate: lint/typecheck/test (harness gốc không đổi — assert 18/23/41 còn nguyên).
3. `test(e2e): 1 test luồng trọn §14 #8 (g2-full-flow)` — fixture empty-project + spec mới, assert theo số đo commit 2. Gate full + e2e (mới 1/1 + hồi quy p28 8/8 + plant-closedloop 4/4 + tag-manager 2/2).
4. `docs(m2): gói nghiệm thu docs/acceptance/M2.md` — 9 mục §14 + cần-kiểm-tay + quyết-định-còn-chờ + ký-duyệt (trống). Số liệu từ gate bản sao sạch (commit này chạy gate đầy đủ, dán kết quả vào M2.md). Gate full trên bản sao sạch.
5. `docs: G2 kết quả + STATE §34` — điền "Kết quả implement" §34; cập nhật §2 hàng G2 → "☑ xong, chờ ký"; KHÔNG đóng OQ-380 (vẫn mở), KHÔNG tick R-010 (chờ chủ sản phẩm). Gate full rồi mới PR.

### File mới/sửa

| File | Đổi gì |
|---|---|
| `docs/STATE.md` §34 | Plan này (commit 1); commit 2 điền "Kết quả đo"; commit 5 điền "Kết quả implement" |
| `docs/STATE.md` §2 | Hàng G2 → plan xong (commit 1) → xong, chờ ký (commit 5); hàng P2.7/P2.8 sửa lỗi thời (commit 0) |
| `docs/OWNER-INBOX.md` (X-003) + `docs/open-questions.md` (OQ-380) | Gom edit chưa commit (commit 0) — đã do chủ sản phẩm quyết, chỉ commit lại |
| `docs/verify-owner-guide.md` §1 | Gom edit chưa commit (commit 0) — bằng chứng bench Windows §14 #6 |
| `scripts/gen-io-fixture.ts` | Thêm cờ `--clean-duplicates` (commit 2) |
| `fixtures/io-list-300-clean/` (MỚI) | `io-list-300-clean.xlsx` + `.csv` + `expected.yaml` + `README.md` (commit 2) |
| `apps/web/e2e/fixtures/empty-project/` (MỚI) | `vcs.project.yaml` + `tags/tags.yaml` + `plant/equipment.yaml` + `README.md` (commit 3) |
| `apps/web/e2e/g2-full-flow.spec.ts` (MỚI) | 1 test luồng trọn §14 #8 (commit 3) |
| `docs/acceptance/M2.md` (MỚI) | Gói nghiệm thu 9 mục §14 (commit 4) |

### OQ mới + tier C còn mở

- Không OQ mới (gap §14 #8 đã ghi ở STATE §32, không phải OQ; B1–B6 ghi trong plan, không mở OQ).
- **TC-G1 — e2e luồng trọn đỏ sau 3 lần sửa:** DỪNG, đề xuất thu hẹp (tiền lệ P2.8 TC-1: tách e2e wizard khỏi e2e run, hoặc ghi §14 #8 là "bao phủ bởi case cộng lại" như P2.8) — KHÔNG tự quyết thu hẹp (đổi bằng chứng nghiệm thu, cần chủ sản phẩm quyết), không hạ §14 #8 im lặng, không sửa expects để xanh.
- **TC-G2 — variant không commit được (errors ≠ 0 sau khi tắt dirt trùng):** DỪNG, báo parent (tiền đề "chỉ trùng tag/địa chỉ gây lỗi" sai — có thể missingType hoặc rule khác gây lỗi; không sửa validate để xanh).
- **TC-G3 — số suggest/apply trên variant lệch neo không lý do:** DỪNG, kiểm tra (variant sinh sai hoặc suggest đổi hành vi; không sửa expects để xanh).
- **TC-G4 — gate bản sao sạch đỏ sau 3 lần sửa:** DỪNG (luật chung — tìm nguyên nhân gốc, đề xuất thu hẹp).
- **Tier C còn mở (không chặn bắt đầu G2):** ký M2 (chỉ chủ sản phẩm); quyết X-003 path (gửi file rồi đo, hoặc ký với #4 UNVERIFIED); OQ-380 (mở tới khi đo xong hoặc M2 ký); R-010 (chờ chủ sản phẩm tick); D-010 probe FB_Probe; VERIFY §14; T-002/T-003; S-001/2/3 (không chặn G2).

### Kết quả đo (implementer điền ở commit 2 — số thật từ CLI, không ghi trước)

- Validate variant (không baseline): errors = **0**, warnings = **23** (IO-W030 ×23, toàn PEW/PQW strip). Diff **+300/−0/0/0**. Lệnh: `vcs import-io <variant>.xlsx --report` (exit 0) rồi `--commit` (exit 0; ghi tags/tags.yaml, io/io-list.normalized.csv, io/import-profile.yaml). Đo trên project nháp `~/.cache/vcs-g2-measure` (vcs.project.yaml sao từ suggest-project, tags rỗng, equipment rỗng).
- Suggest trên variant: **50** thiết bị (**37** confident, **13** review, **0** unmatched), **177** tags gán, 123 chưa gán (toàn extra role null). Lệnh: `vcs suggest <dir>` (exit 0). Review (13): CR01_BC01 (0.79), CR01_LSH01/LSL01, CR01_M04 (0.78), CR01_SS01, CR01_ZS01/ZS02, CR02_LSH02, CR02_M04 (0.78), CR02_PC01/PC02, CR02_SS02, CR02_ZS03. Lệch neo có lý do (không phải TC-G3): BC02 → confident 0.80 nhờ tag CR02_BC02_ZERO_SPEED khôi phục (exact match thay SPEED extra); FCV01 → confident 1.00 nhờ posFb khôi phục; SS02 → review 0.75 vì BYPASS extra còn lại trừ −0.1 (OQ-366) — ở suggest-project BYPASS bị dedupe mất nên SS02 đủ điểm confident.
- Apply (server endpoint, đo qua POST /api/suggest/apply như UI — script `~/.cache/vcs-g2-commit1/measure-apply.mjs`): "Accept all confident" → **200 OK, applied 37/37**, autoFilled 33, filesWritten tags/tags.yaml + plant/equipment.yaml — **KHÔNG 400** (khác case (3) p28: CR02_SS02 là review nên không vào tập confident; không cần bước "áp dụng các nhóm còn lại"). GET /api/plant/equipment = **37** thiết bị. `vcs plant validate` sau apply: **OK — 37 thiết bị, 300 tags** (trước apply: OK — 0 thiết bị, 300 tags).
- CLI `vcs suggest --accept-confident` (không phải server): exit 1, bị từ chối PL-E001 ×14 analog_sensor (thiếu engMin/engMax/unit) — hành vi đã biết (P2.8 commit 8: CLI không auto-fill, chỉ server auto-fill). Số này KHÔNG dùng cho e2e (e2e đi qua UI/server).
- (Lệnh đã chạy + log: `~/.cache/vcs-g2-commit1/measure-{report,commit,suggest,accept,validate,apply}.log`.)

### Kết quả implement

**Commit 0 — `59f1f29` `docs: ghi X-003 A + bench §1 Windows + plan G2 (§34) + sửa hàng §2 P2.7/P2.8`:** gom 4 file sửa chưa commit (STATE §34 plan + §2, OWNER-INBOX X-003 A, open-questions OQ-380, verify-owner-guide §1 bench Windows 15:08) + sửa 2 hàng §2 lỗi thời (P2.7 → PR #38 `411fd05` 2026-11-26 22:37, test 2845/2845; P2.8 → PR #39 `1508fc5` 2026-11-27 02:58, test 2910/2910, e2e 14/14 — sha/giờ xác nhận lại từ lịch sử `origin/develop`). Gate: lint 0, typecheck 0. **Lệch so với plan:** commit 0 và commit 1 của plan gộp thành 1 commit (plan §34 đã nằm trong cây làm việc khi planner viết xong — nội dung giống hệt, 1 commit thay vì 2).

**Commit 1 (plan 2) — `08a99c1` `feat(test): fixture io-list-300-clean + đo CLI`:** cờ `--clean-duplicates` ở `scripts/gen-io-fixture.ts` + `fixtures/io-list-300-clean/` (xlsx + csv + expected.yaml + README.md) + §34 "Kết quả đo". Gate: lint 0, typecheck 0 (sau khi sửa lỗi `exactOptionalPropertyTypes` ở dòng 730 bằng spread `...(cleanDuplicates ? { fileBase: 'io-list-300-clean' } : {})`), test **2915/2915** (131 file), depcheck 0, cheats SẠCH. Hồi quy fixture bẩn: CSV + expected.yaml byte-identical với file commit (đường dữ liệu không đổi); XLSX sha khác — chỉ metadata zip (điểm kiểm chứng mở, xem dưới).

**Commit 2 (plan 3) — `81b6c50` `test(e2e): 1 test luồng trọn §14 #8 (g2-full-flow)`:** `apps/web/e2e/fixtures/empty-project/` (vcs.project.yaml loopback PLC1, tags rỗng, equipment rỗng, README) + `apps/web/e2e/g2-full-flow.spec.ts` (1 test, timeout 120s). Gate full: lint 0, typecheck 0, depcheck 0, test 2915/2915, cheats 0, diagnostics 0, equipment 0, build 0, e2e **26 passed + 1 skipped** (g2 1/1 — 23,1s; p28 8/8; closedloop 4/4; tag-manager 2/2). E2e mới PASS ngay lần chạy đầu — TC-G1 không nổ. **Lệch so với plan:** `test(name, { timeout }, fn)` không được Playwright bản này chấp nhận (`timeout` không có trong `TestDetails`) → dùng `test.setTimeout(120_000)` trong test.

**Commit 3 (plan 4) — `a313285` `docs(acceptance): gói nghiệm thu M2 — 8/9 ĐẠT + §14 #4 UNVERIFIED`:** `docs/acceptance/M2.md` (271 dòng, TOC 23 mục bằng script `gen-docs-toc.mjs`). Số liệu từ **gate bản sao sạch** `~/.cache/vcs-g2-gate` (`git archive HEAD` tại `81b6c50`, install thật, log `~/.cache/vcs-g2-commit3/`): install 0, lint 0, typecheck 0, depcheck 0 (194 modules, 465 deps, không vi phạm), test **2915/2915** (131 file), cheats SẠCH (315 file), diagnostics --check 0, equipment --check 0, build 0, e2e **26 passed + 1 skipped**, bench 0 — TagDB 44 166 432 ops/s, orchestrator 516 262 bước/s, softplc 1 735 scan/s, plant 2 634 bước/s, closedloop 1 303 bước/s, tất cả PASS. CLI A–D (`vcs plant run --hash`): A 372 bước `ce95b887b29f` (chạy 2 lần giống hệt), B 393 bước `f3c6a4ee470e`, C 313 bước `f3c6a4ee470e` (= B — đúng, xem M2.md #3), D 381 bước `7d337ac0880b`. Golden đếm thật 77 case; adapter 16 test; 23 fault + 8 preset đều có test; 23 mã IO/PL đều có test; importers coverage 97,28% dòng.

**Commit 4 (plan 5) — (commit này):** điền mục này; §2 hàng G2 → "☑ xong, chờ ký". **KHÔNG đóng OQ-380** (vẫn mở, chờ file X-003). **KHÔNG tick R-010** (chờ chủ sản phẩm).

**TC stops:** không TC nào nổ (TC-G1: e2e PASS lần đầu; TC-G2: variant commit được, errors 0; TC-G3: lệch neo có lý do xác định; TC-G4: gate bản sao sạch xanh lần đầu).

**Điểm kiểm chứng mở / follow-up (ngoài phạm vi G2, không sửa):** (1) so sánh sheet-XML của XLSX sinh lại vs file commit chưa hoàn tất (CSV + expected.yaml đã byte-identical); (2) `vcs plant run --csv` bị bỏ qua im lặng ở scenario mode (chỉ smoke mode ghi CSV) — đề xuất follow-up: báo lỗi hoặc ghi CSV thật.

**Việc còn lại cho parent:** parent gate độc lập trên bản sao sạch → mở PR `m2/g2-acceptance` → `develop` → chờ CI xanh → merge (merge commit, không squash, không xóa nhánh) → báo cáo chủ sản phẩm (rà M2.md + quyết X-003/ký).

## §35 — Nút tải template IO list trong ImportWizard + thư mục `templates/` (PLAN, 2026-11-30)

**Yêu cầu (chủ sản phẩm, 2026-11-30 13:36 +07):** phần import IO list trong app có nút cho user download template; template lưu sẵn trong mã nguồn ở thư mục `templates/` mới. Nhánh `m2/import-template-download` (từ `origin/develop` 6ae8775), chạy song song với PR nhánh `m2/g2-x003-measure` — KHÔNG chạm nhánh đó, không merge trong phiên này.

**Hiểu biết (đọc code thật):** web gọi server cùng origin bằng URL tương đối `/api/...`; Vite dev proxy chỉ `/api` + `/ws` → route tải phải nằm dưới `/api` (không sửa proxy). Server build tsup ra `apps/server/dist/`; `import.meta.url` ở dev là `src/` (3 cấp tới gốc repo), ở bundle là `dist/` (2 cấp) → resolve thư mục templates bằng walk-up. ImportWizard bước 1 đã có file input + hint + i18n `import.*` (vi/en + union type). Spec M2 §8 không có khái niệm template → bổ sung UI theo yêu cầu trực tiếp, KHÔNG sửa spec.

**Thiết kế (chọn):** `GET /api/import/template` trong `registerImportRoutes` — stream file `templates/io-list-template.xlsx` với `Content-Type` xlsx + `Content-Disposition: attachment`, thiếu file → 404 JSON rõ ràng. Resolve bằng helper `resolveTemplatesDir()` (walk-up tối đa 8 cấp tìm `templates/io-list-template.xlsx`) + option `templatesDir` ở `CreateServerOptions` để test tiêm thư mục. Web: anchor `<a href="/api/import/template" download>` ở bước 1, gần file input, text qua i18n.
**Đã loại:** (1) `@fastify/static` prefix `/templates/` — cần sửa Vite proxy cho dev, không set Content-Disposition; (2) nhúng xlsx vào bundle — giòn, phình bundle, đổi file mẫu phải build lại.

**Việc làm:** 1. `templates/io-list-template.xlsx` = copy byte-identical từ file đã kiểm chứng (sha256 `0fef0e1c82093d9673596be779b7e7fdb3bd64c9be56c509b579b9d19715c2eb`); 2. server route + helper + option; 3. nút web + i18n vi/en; 4. test server (inject: 200 + header + bytes khớp file đĩa; 404 khi thư mục trống) + e2e (nút hiện + download trả 200); 5. commit nhỏ; 6. parent gate bản sao sạch.
**Mơ hồ (tier A):** tên route `/api/import/template` (theo quy ước `/api/import/*` sẵn có); tên file tải về = `io-list-template.xlsx`.
**Follow-up (không làm ở nhánh này):** hiện có 2 bản template cùng nội dung — `templates/io-list-template.xlsx` (nhánh này, bản được phục vụ) và `docs/acceptance/io-list-template.xlsx` (nhánh đo lường, PR đang mở). Sau khi PR đo lường merge: XÓA bản `docs/acceptance/`, GIỮ bản `templates/` (đổi mọi tham chiếu trong bảng đo sang `templates/`).

**Kết quả (bản sao sạch `~/.cache/vcs-tpl-gate`, `git archive HEAD` + install thật):** lint exit 0; typecheck exit 0; depcheck exit 0 (196 modules, 469 deps, 0 vi phạm); test exit 0 — **2920/2920** (132 file; 2915 gốc + 5 mới); review:cheats SẠCH (318 file); build exit 0 (server dist + web dist). Test mới: `apps/server/src/import-template.test.ts` 5/5 (200 + header + bytes khớp; 404 khi thư mục trống; 404 khi templatesDir null; `resolveTemplatesDir` từ src/ và dist/). E2E mới `apps/web/e2e/import-template.spec.ts` 1/1 cục bộ (nút hiện + download `io-list-template.xlsx` + GET 200). **Bị chặn (ngoài phạm vi, SCR OQ-405):** chứng minh đường bundle bằng server thật không làm được — bundle server crash lúc khởi động do exceljs dynamic require `crypto` (CÓ SẴN trên develop, đã kiểm trên bản sao sạch `origin/develop` 6ae8775, cùng lỗi); chỉ chứng minh được bằng unit test `resolveTemplatesDir` từ độ sâu dist/ (đã có trong 5 test trên). Đường chạy chính thức (`pnpm vcs serve`, tsx source) không bị ảnh hưởng. E2E đầy đủ trên bản sao sạch: exit 0 — **27 passed + 1 skipped** (4,1 phút), gồm spec mới `import-template.spec.ts`.
