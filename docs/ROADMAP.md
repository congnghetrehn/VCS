# ROADMAP — Lộ trình milestone VCS (M0–M10+)

## Mục lục

- [Bảng roadmap](#bảng-roadmap)
- [Nguyên tắc](#nguyên-tắc)
- [Lộ trình M7/M8 — 12 bước (docs/specs/M7-3d-library-templates-spec.md/§15.1)](#lộ-trình-m7m8--12-bước-docsspecsm7-3d-library-templates-specmd151)

> Nguồn sự thật về đánh số milestone từ 2026-12-19 (chủ sản phẩm duyệt, docs/OWNER-INBOX.md/D-020; ADR docs/adr/0014-roadmap-m6-m10.md). Đánh số cũ ở docs/PRD.md/§13 (M6 = clinker cooler lite, M7+ = Rockwell/ABB/3D) đã bị thay bởi bảng này — xem docs/AMENDMENTS.md/D7. docs/PRD.md/§9 dùng M1–M8 cho lĩnh vực chức năng, không phải milestone (docs/OWNER-INBOX.md/S-001).

## Bảng roadmap

| Milestone | Trạng thái | Nội dung | Spec | Phụ thuộc | Ghi chú |
|---|---|---|---|---|---|
| M0 | ✔ đã ký 2026-11-24 | Skeleton: monorepo, kernel, TagDB, server/web tối thiểu | docs/specs/M0-skeleton-spec.md | — | docs/acceptance/M0.md |
| M1 | ✔ đã ký 2026-11-25 | Soft-PLC Siemens (SCL/LAD, timer/counter, golden) | docs/specs/M1-soft-plc-spec.md | M0 | docs/acceptance/M1.md |
| M2 | ✔ đã ký 2026-11-30 | Plant model + I/O import + auto-suggest | docs/specs/M2-plant-and-io-import-spec.md | M1 | docs/acceptance/M2.md; X-003 đo 199/199 |
| M3 | ✔ đã ký 2026-12-01 | Test automation (DSL, C&E, báo cáo FAT HTML) | docs/specs/M3-test-automation-spec.md | M2 | docs/acceptance/M3.md; gap ghi rõ khi ký |
| M4 | ✔ đã ký 2026-12-02 | Comms (OPC UA/Modbus/S7) + HMI | docs/specs/M4-comms-and-hmi-spec.md | M3 | docs/acceptance/M4.md; gap #2/#9 chấp nhận khi ký |
| M5 | ✔ đã ký 2026-12-16 | PLCSIM Advanced + S7 + SimaticML (TIA V21 ưu tiên, V19 hỗ trợ) | docs/specs/M5-plcsim-s7-simaticml-spec.md, docs/specs/version-framework-spec.md | M4 | docs/acceptance/M5.md; G5 7/11 + 2 một phần + 2 chưa, conformance 12/14 |
| **M6** | **✔ đã ký 2026-12-26 (waiver Electron + gap ghi rõ, docs/STATE.md/§96)** | **Webapp hoàn thiện FAT-first**: M6.0 nền (workspace, SQLite RunStore/ArtifactStore, WS v2, roles-lite, shell) → M6.1 data hub → M6.2 run console → **M6.3 Verify & FAT (ưu tiên số 1)** → M6.4 HMI/alarm/trend/faceplate/huấn luyện → M6.5 packs/process kit/calibration/tuning → **M6.6 3D & digital twin (sau FAT)** → M6.7 tích hợp GP1–GP10 → **M6.8 rung intake** (mã sau M6.7, thực thi trước M6.4) | docs/specs/M6-webapp-spec.md | M5 đã ký; kiến trúc docs/OWNER-INBOX.md/D-020 | Prompt P6.0.1…P6.7.3 + G6 (docs/PROMPTS.md/§5); dữ liệu/quyết định song song docs/OWNER-INBOX.md/X-009…X-012, docs/OWNER-INBOX.md/D-016…D-019, docs/OWNER-INBOX.md/D-021 |
| M7 | đang build; P7.0 đã merge PR #236 (`60d29b10`), chưa ký cổng G7.0 | Thư viện 3D element + template theo loại dự án (framework synthetic trước, Content sau) | docs/specs/M7-3d-library-templates-spec.md v1.5 | M6 đã ký | Lộ trình 12 bước mục dưới; plan docs/plans/P7.0.md…P7.9.md |
| M8 | đang build a0 P8.0a PR #237 (head `8794ab67`), chưa cổng nào ký | Thư viện tín hiệu/tiêm lỗi + diễn tập commissioning ba cửa sổ | docs/specs/M8-rehearsal-spec.md.md v1.3 (tên file hiện tại có đuôi .md.md — xem docs/reports/onboarding-audit.md) | M7 (contract/overlay/governance) | Plan docs/plans/P8.0.md…P8.8.md |
| M9 | chưa bắt đầu | Clinker cooler MVP — nội dung pack + mô hình riêng trên nền M6 | — chưa có spec | M6 (packs, process kit, 3D) | M6 làm nền tảng tổng quát để M9 chỉ còn nội dung (docs/specs/M6-webapp-spec.md/§1.1) |
| M10+ | chưa bắt đầu | PLC hãng khác (Rockwell/ABB/…) qua **vendor registry**; UI trung lập hãng, không hard-code Siemens | — chưa có spec | M6 (vendor registry) | Mỗi hãng: importer + adapter + ngôn ngữ soạn thảo đăng ký qua registry (docs/specs/M6-webapp-spec.md/§3.5) |

## Nguyên tắc

- **FAT-first trong M6:** Verify & FAT (M6.3) trước HMI/huấn luyện/quá trình; 3D (M6.6) sau FAT, spike docs/SPIKES.md/S7 chạy song song từ đầu.
- **M7/M8 đã có spec** (M7 v1.5, M8 v1.3, chốt hướng 2026-12-31; onboarding + audit 2027-01-01, chưa phase nào build, chưa cổng nào ký). Thứ tự xen kẽ theo docs/specs/M7-3d-library-templates-spec.md/§15.1; spec hiện hành thắng plan, plan thắng checklist.
- **Điểm cắm thay vì đoán trước:** module registry (UI) + vendor registry (hãng PLC) là cách M7–M10+ gắn vào mà không sửa khung.
- **M6.8 rung intake:** mã đứng sau M6.7 theo số, thực thi ngay sau P6.7.0 và trước M6.4 (P6.8.1 sidecar/health/CLI xong docs/STATE.md/§71, P6.8.2 intake/viewer/tag staging docs/STATE.md/§72, P6.8.3 diff/baseline tư vấn docs/STATE.md/§73 (diff thật `_mod.zap21` ĐÃ CHẠY 2026-12-23 PR #190: bắt đúng thay đổi logic, comment network chưa đọc được — docs/open-questions.md/OQ-621); plan docs/plans/M6.8-rung-intake.md + docs/plans/P6.8.1.md + docs/plans/P6.8.2.md + docs/plans/P6.8.3.md). Rung chỉ intake/tư vấn, exporter Openness nguồn chuẩn FAT; spike đóng gói Electron vẫn ở M6.7.
- **M6.4 alarm/HMI/trend/faceplate:** P6.4.1 alarm engine lõi xong (docs/STATE.md/§74, plan docs/plans/P6.4.1.md — FSM sim time, alarms.yaml strict, ack theo vai, lịch sử append-only v8, gợi ý preview, panel tối thiểu trong Sự kiện); P6.4.2 AlarmList/banner/cấu hình/thống kê + @ALM expr + journal ack/shelve xong (docs/STATE.md/§75, plan docs/plans/P6.4.2.md); P6.4.3 HMI workspace + symbol manager + operator log xong (docs/STATE.md/§76, plan docs/plans/P6.4.3.md — import SVG sanitizer strict, operator log append-only v9 trainee chỉ ghi, sửa spec §18 đóng docs/open-questions.md/OQ-633/OQ-641); P6.4.4 trend + HistoryStore bền xong (docs/STATE.md/§77, plan docs/plans/P6.4.4.md — migration v10 epoch/sim time append-only, widget trend + màn /hmi/trends, xuất CSV/PNG theo vai, retention không tự xóa); P6.4.5 faceplate bộ lõi 7 template + role MEM xong (docs/STATE.md/§78, plan docs/plans/P6.4.5.md — popup trend, click symbol/chuột phải Watch, confirm lệnh nguy hiểm, journal + operator log, thiếu MEM chỉ đọc kèm lý do, không migration mới); P6.4.6 training engine lõi xong (docs/STATE.md/§79, plan docs/plans/P6.4.6.md — kịch bản YAML strict + action map + chấm response/sequence/avoid/critical sim time, modelApproved cổng official, migration v11 append-only, panel tối thiểu); P6.4.7 instructor/trainee/debrief xong (docs/STATE.md/§80, plan docs/plans/P6.4.7.md — nguồn sự kiện tin cậy + ẩn đáp án, trạm giảng viên/kiosk/gương, checkpoint nhánh + debrief verify migration v12); G6.4 + OQ-658…661 anh Tiến xác nhận 2026-12-24 (docs/STATE.md/§81), M6.4 đóng; OQ-613…657 còn chờ cổng sau.
- **M6.5 packs/process:** P6.5.1 Packs + Library Manager xong (docs/STATE.md/§81, plan docs/plans/P6.5.1.md — data pack strict + SHA256SUMS chưa PKI, 7 built-in, registry ưu tiên dự án > workspace > built-in, packs.lock.yaml ghim hash, nâng cấp preview diff/impact áp atomic, tạo pack loại secret, CLI/API/UI/Help/e2e); P6.5.2 Process Kit + Equipment Model DSL xong phần implementer (docs/STATE.md/§82, plan docs/plans/P6.5.2.md + docs/skills/SKILL-process-modeling.md — engine @vcs/process 23 khối tất định PRC-E010/E011/seed, plant/process.yaml + API/CLI/UI read-only step-test/probe, equipment DSL golden hash chặn cài/bật pack, DSL mẫu motor/valve đối chiếu model code; chưa modelApproved/nối vòng sim/links ghi thiết bị, OQ-662…668 chờ G6.5); P6.5.3 Model Studio canvas + shadow read-only + historian CSV xong phần implementer (docs/STATE.md/§83, plan docs/plans/P6.5.3.md — canvas kéo/thả/nối kiểm đơn vị/undo-redo/lưu etag, shadow transient không ghi ngược/cô lập PRC-W004, historian mapping/RMSE/báo cáo escape/duyệt tay audit không modelApproved; gate độc lập/PR/CI/Windows/merge do coordinator, historian thật X-010 + shadow plant/rig thật CHƯA CHẠY, OQ-669…672).
- **Lịch sau G6.3 (chủ sản phẩm chốt 2026-12-22):** G6.3 xác nhận → **P6.7.0 nền UX/UI + khung Help** (docs/plans/P6.7.0.md; kéo khung Help + nội dung tới M6.3 từ P6.7.3 lên trước, tour/video vẫn P6.7.3) → M6.8 rung intake (docs/plans/M6.8-rung-intake.md) → M6.4. Tiêu chí xong mọi phase sau P6.7.0: token/component chuẩn không màu hard-code, Help cùng PR, ảnh light+dark (vận hành thêm HMI-calm), e2e axe/focus/empty-loading-error, thông báo đúng mức + hành động tiếp, màu không là tín hiệu duy nhất (docs/specs/M6-webapp-spec.md/§5.3).
- **Guardrail Electron (chốt A 2026-12-22 15:10):** tách UI/server (UI chỉ API/WS), API base/token cấu hình được, sidecar server/bridge/rung có version + health-check, tách data dir khỏi thư mục cài, native ABI better-sqlite3, asset/Help offline, CSP + renderer không Node; spike đóng gói `.exe` ở M6.7, chưa build vỏ Electron trước đó (docs/plans/P6.7.0.md, docs/specs/M6-webapp-spec.md/§5.3).
- Ký milestone vẫn theo docs/AUTONOMY.md: gói bằng chứng G{n} ở `docs/acceptance/`, chủ sản phẩm ký ở docs/STATE.md/§8, chỉ khi đó mới merge `develop` → `main`.

## Lộ trình M7/M8 — 12 bước (docs/specs/M7-3d-library-templates-spec.md/§15.1)

Trạng thái 2027-01-02: bước 1 đang build (P7.0 đã merge PR #236 `60d29b10` chưa ký G7.0; PR #237 a0 P8.0a OPEN chờ CI + verifier); các bước sau chưa build. Cổng do verifier độc lập kiểm, owner ký; không cổng nào đã ký.

| Bước | Phase | Phụ thuộc | Cổng sau bước | Trạng thái |
|---|---|---|---|---|
| 1 | P7.0 contract + registry ∥ a0 P8.0a | Q1–Q6, D1–D3 | — | đang build PR #236/#237, chưa cổng nào ký |
| 2 | P7.1 pipeline + gate + đợt archetype ∥ P8.0 primitive/sensor + spike D8 | P7.0 | G7.0, G8.0a | chưa build |
| 3 | P7.2 template + overlay; FX-1 trọn vòng, FX-2…FX-4 schema | P7.0, P7.1 | — | 2a headless PR #245 chờ CI/verifier; 2b/2c chưa build |
| 4 | P7.3 gợi ý mapping ∥ P8.1 injector theo role | P7.2 | G7.1, G8.0 | chưa build |
| 5 | P8.2 IO scene → P8.3 timeline/campaign | P8.1, overlay | G8.1 | chưa build |
| 6 | P8.4 tối thiểu diễn tập ba cửa sổ | P8.3, P7.2 | G8.2 | chưa build |
| 7 | P7.4 scene/LOD/flow → P7.5 an toàn/nameplate/checklist | P7.1–P7.3 | G7.2 | chưa build |
| 8 | P7.6 governance (+ phần P8.7 hợp nhất) | P7.1, P7.4 | — | chưa build |
| 9 | P7.7 native (synthetic) · P8.5 WinCC · P8.6 nhiễu/historian | P7.1, P7.4; P8.5b/c cần X-015; P8.6c cần X-010 | — | chưa build |
| 10 | P7.8 FX thứ hai trọn vòng · P8.8 tại site/từ xa + kit | P7.2–P7.6; P8.8: P8.4, P8.7 | G7.3, G8.3 | chưa build |
| 11 | P7.C0 generic equipment library ∥ P7.C1 template content đầu tiên | G7.1, G8.2 | G-C0, G-C1 | chưa build |
| 12 | P7.9 Template Builder | P7.2, P7.3, P7.5, P7.6, P7.8, P8.3, P8.7 | G7.4; sau G-C1 → G7 ký đóng M7 | chưa build |

Sau bước 12 (docs/specs/M7-3d-library-templates-spec.md/§15.1 bước 13+): P7.C2…P7.C7, P7.C8, P7.10, P7.C9, P7.C10 — viết plan khi tới lượt, trạng thái chưa build. Song song (∥) chỉ khi hai phase không chạm cùng file/schema đang đóng băng; nếu chạm → tuần tự, ưu tiên M7.
