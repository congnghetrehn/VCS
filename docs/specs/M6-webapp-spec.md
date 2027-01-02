# M6 — Webapp hoàn thiện (Virtual Commissioning Studio): Đặc tả chi tiết

## Mục lục

- [1. Mục tiêu, phạm vi, ưu tiên](#1-mục-tiêu-phạm-vi-ưu-tiên)
  - [1.1 Mục tiêu](#11-mục-tiêu)
  - [1.2 Ba tầng L1/L2/L3 trong M6 (nền tảng, không chứa nội dung cooler)](#12-ba-tầng-l1l2l3-trong-m6-nền-tảng-không-chứa-nội-dung-cooler)
  - [1.3 Mức ưu tiên (MoSCoW) — cắt theo đây nếu thiếu thời gian](#13-mức-ưu-tiên-moscow--cắt-theo-đây-nếu-thiếu-thời-gian)
  - [1.4 Ngoài phạm vi M6](#14-ngoài-phạm-vi-m6)
- [2. Đối chiếu và điều chỉnh so với PRD, M0–M5](#2-đối-chiếu-và-điều-chỉnh-so-với-prd-m0m5)
- [3. Kiến trúc tổng thể](#3-kiến-trúc-tổng-thể)
  - [3.1 Package mới/đổi](#31-package-mớiđổi)
  - [3.2 Dịch vụ server (mới)](#32-dịch-vụ-server-mới)
  - [3.3 Giao thức WS v2 (tóm tắt)](#33-giao-thức-ws-v2-tóm-tắt)
  - [3.4 Vai trò (roles-lite) và quyền](#34-vai-trò-roles-lite-và-quyền)
  - [3.5 Module registry (điểm cắm cho M7–M10)](#35-module-registry-điểm-cắm-cho-m7m10)
- [4. Mô hình dữ liệu và tệp mới](#4-mô-hình-dữ-liệu-và-tệp-mới)
  - [4.1 Bố cục dự án bổ sung (định nghĩa = tệp/git; kết quả = DB/artifact)](#41-bố-cục-dự-án-bổ-sung-định-nghĩa--tệpgit-kết-quả--dbartifact)
  - [4.2 Bảng RunStore (rút gọn; migration đánh phiên bản)](#42-bảng-runstore-rút-gọn-migration-đánh-phiên-bản)
- [5. Khung ứng dụng (App shell) và hệ thiết kế](#5-khung-ứng-dụng-app-shell-và-hệ-thiết-kế)
  - [5.1 Bố cục](#51-bố-cục)
  - [5.2 Thành phần dùng chung (bắt buộc dựng **một lần**, dùng mọi nơi)](#52-thành-phần-dùng-chung-bắt-buộc-dựng-một-lần-dùng-mọi-nơi)
  - [5.3 Design system](#53-design-system)
  - [5.4 Điều hướng (bản đồ route — Phụ lục A đầy đủ)](#54-điều-hướng-bản-đồ-route--phụ-lục-a-đầy-đủ)
  - [5.5 Hướng dẫn tích hợp (onboarding)](#55-hướng-dẫn-tích-hợp-onboarding)
- [6. Vòng đời dự án và Dashboard (M6.0)](#6-vòng-đời-dự-án-và-dashboard-m60)
  - [6.1 Màn hình "Dự án" (`/`)](#61-màn-hình-dự-án-)
  - [6.2 Dashboard dự án (`/p/:p/dashboard`)](#62-dashboard-dự-án-ppdashboard)
  - [6.3 Yêu cầu chức năng](#63-yêu-cầu-chức-năng)
- [7. Data hub (M6.1)](#7-data-hub-m61)
  - [7.1 Sổ nguồn dữ liệu (`sources/sources.yaml`)](#71-sổ-nguồn-dữ-liệu-sourcessourcesyaml)
  - [7.2 Quản lý thiết bị và tag](#72-quản-lý-thiết-bị-và-tag)
  - [7.3 Nhất quán nhiều nguồn](#73-nhất-quán-nhiều-nguồn)
  - [7.4 Đồ thị tham chiếu, tác động và đổi tên an toàn (EN-16)](#74-đồ-thị-tham-chiếu-tác-động-và-đổi-tên-an-toàn-en-16)
  - [7.5 Design review: phân tích C&E/ sequence (EN-15)](#75-design-review-phân-tích-ce-sequence-en-15)
  - [7.6 Yêu cầu chức năng Data hub](#76-yêu-cầu-chức-năng-data-hub)
- [8. Run console (M6.2)](#8-run-console-m62)
  - [8.1 Bố cục `/p/:p/run`](#81-bố-cục-pprun)
  - [8.2 Chức năng](#82-chức-năng)
  - [8.3 Ghi và phát lại (record/replay) — EN-04](#83-ghi-và-phát-lại-recordreplay--en-04)
  - [8.4 TraceStore và HistoryStore (EN-08)](#84-tracestore-và-historystore-en-08)
  - [8.5 PID mô phỏng trong SoftPlc (EN-01)](#85-pid-mô-phỏng-trong-softplc-en-01)
  - [8.6 Yêu cầu chức năng Run console](#86-yêu-cầu-chức-năng-run-console)
- [9. Kiểm chứng và FAT (M6.3) — ưu tiên số 1](#9-kiểm-chứng-và-fat-m63--ưu-tiên-số-1)
  - [9.1 Thư viện kịch bản (Scenario Library)](#91-thư-viện-kịch-bản-scenario-library)
  - [9.2 Trình sinh test (Generation Wizard)](#92-trình-sinh-test-generation-wizard)
  - [9.3 Trình dựng kịch bản (Scenario Builder)](#93-trình-dựng-kịch-bản-scenario-builder)
  - [9.4 Mô hình sequence và test nhóm (EN-02)](#94-mô-hình-sequence-và-test-nhóm-en-02)
  - [9.5 Coverage (EN-03) — định nghĩa cố định](#95-coverage-en-03--định-nghĩa-cố-định)
  - [9.6 Runs, so sánh, hồi quy](#96-runs-so-sánh-hồi-quy)
  - [9.7 Equivalence runner — nâng cấp/ thay PLC (EN-09)](#97-equivalence-runner--nâng-cấp-thay-plc-en-09)
  - [9.8 Quy trình và phiên FAT/SAT/loop-check (lõi)](#98-quy-trình-và-phiên-fatsatloop-check-lõi)
  - [9.9 Baseline và phát hành (EN-17)](#99-baseline-và-phát-hành-en-17)
  - [9.10 Punch list](#910-punch-list)
  - [9.11 Báo cáo và gói FAT (EN-05)](#911-báo-cáo-và-gói-fat-en-05)
  - [9.12 Màn hình (M6.3) — bố cục](#912-màn-hình-m63--bố-cục)
  - [9.13 Yêu cầu chức năng (M6.3)](#913-yêu-cầu-chức-năng-m63)
- [10. HMI hoàn chỉnh, Alarm và Huấn luyện (M6.4)](#10-hmi-hoàn-chỉnh-alarm-và-huấn-luyện-m64)
  - [10.1 Workspace HMI](#101-workspace-hmi)
  - [10.2 Alarm Engine (EN-07) và định nghĩa](#102-alarm-engine-en-07-và-định-nghĩa)
  - [10.3 Trend](#103-trend)
  - [10.4 Faceplate](#104-faceplate)
  - [10.5 Nền tảng huấn luyện (L3)](#105-nền-tảng-huấn-luyện-l3)
  - [10.6 Yêu cầu chức năng (M6.4)](#106-yêu-cầu-chức-năng-m64)
- [11. Nền tảng quá trình (L2), Thư viện, Môi trường, Controller (M6.5)](#11-nền-tảng-quá-trình-l2-thư-viện-môi-trường-controller-m65)
  - [11.1 Process Model Kit và DSL (EN-06)](#111-process-model-kit-và-dsl-en-06)
  - [11.2 Hiệu chỉnh mô hình (Calibration, EN-12)](#112-hiệu-chỉnh-mô-hình-calibration-en-12)
  - [11.3 Tuning workbench (EN-18)](#113-tuning-workbench-en-18)
  - [11.4 Thư viện và Pack (EN: packs)](#114-thư-viện-và-pack-en-packs)
  - [11.5 Môi trường và quản trị (`/env`, `/settings`)](#115-môi-trường-và-quản-trị-env-settings)
  - [11.6 Workspace Controller](#116-workspace-controller)
  - [11.7 Yêu cầu chức năng (M6.5)](#117-yêu-cầu-chức-năng-m65)
- [12. 3D và Digital Twin (M6.6) — làm sau FAT](#12-3d-và-digital-twin-m66--làm-sau-fat)
  - [12.1 Hợp đồng đầu vào (`docs/3d-pipeline.md`)](#121-hợp-đồng-đầu-vào-docs3d-pipelinemd)
  - [12.2 Mapping 3D ↔ thiết bị/ tag](#122-mapping-3d--thiết-bị-tag)
  - [12.3 Viewer và tương tác](#123-viewer-và-tương-tác)
  - [12.4 Yêu cầu chức năng (M6.6)](#124-yêu-cầu-chức-năng-m66)
- [13. Hoàn thiện engine (M6-E) — bảng tổng hợp](#13-hoàn-thiện-engine-m6-e--bảng-tổng-hợp)
- [14. Bề mặt API (tóm tắt; schema zod dùng chung ở `@vcs/schemas/api`)](#14-bề-mặt-api-tóm-tắt-schema-zod-dùng-chung-ở-vcsschemasapi)
- [15. Chiến lược test và đường vàng (golden paths)](#15-chiến-lược-test-và-đường-vàng-golden-paths)
  - [15.1 Lớp test](#151-lớp-test)
  - [15.2 Đường vàng (bắt buộc, mỗi cái là một e2e)](#152-đường-vàng-bắt-buộc-mỗi-cái-là-một-e2e)
  - [15.3 Bằng chứng cho chủ sản phẩm](#153-bằng-chứng-cho-chủ-sản-phẩm)
- [16. Ngân sách chất lượng](#16-ngân-sách-chất-lượng)
- [17. Mã chẩn đoán mới (đăng ký `DiagnosticCatalog`)](#17-mã-chẩn-đoán-mới-đăng-ký-diagnosticcatalog)
- [18. Kế hoạch triển khai, thứ tự (FAT trước, 3D sau)](#18-kế-hoạch-triển-khai-thứ-tự-fat-trước-3d-sau)
  - [Prompt (thứ tự; cổng G{n} do AI nộp gói bằng chứng, tuân kit AUTONOMY)](#prompt-thứ-tự-cổng-gn-do-ai-nộp-gói-bằng-chứng-tuân-kit-autonomy)
- [19. Tiêu chí nghiệm thu](#19-tiêu-chí-nghiệm-thu)
- [20. Quyết định mặc định](#20-quyết-định-mặc-định)
- [21. Việc của chủ sản phẩm (song song)](#21-việc-của-chủ-sản-phẩm-song-song)
- [22. Cập nhật bộ kit khi bắt đầu M6](#22-cập-nhật-bộ-kit-khi-bắt-đầu-m6)
- [Phụ lục A — Bản đồ route](#phụ-lục-a--bản-đồ-route)
- [Phụ lục B — Lệnh CLI mới (parity với UI)](#phụ-lục-b--lệnh-cli-mới-parity-với-ui)

> Thuộc dự án VCS. Phiên bản: 0.1 (2026-12). **Milestone lớn nhất**: ước tính 28–32 tuần công (P0+P1; riêng P0 ≈ 18–22 tuần) cho một luồng AI + chủ sản phẩm, chia M6.0–M6.7 (mục 18). Điều kiện đầu vào: M0–M5 đã build (kể cả khi UI còn thiếu — M6.0 kiểm kê và vá).
> Quy ước như các spec trước: spec thắng kiến thức sẵn có của AI; chỗ chưa chắc có mặc định + `VERIFY`; ngoài spec → chọn phương án đơn giản, ghi `open-questions.md`. **Khác biệt của spec này:** mô tả theo **màn hình và luồng người dùng** (không chỉ tính năng), vì M0–M5 mô tả UI rời rạc nên ứng dụng không có khung, không có luồng đi trọn vẹn.
> Thứ tự ưu tiên đã chốt: **FAT/hồi quy trước, 3D sau** (M6.6). M7/M8 để trống (PLC training, hỗ trợ lập trình nhanh), M9 = Cooler MVP (nội dung pack), M10+ = hệ PLC khác.

---

## 1. Mục tiêu, phạm vi, ưu tiên

### 1.1 Mục tiêu
Biến VCS thành **sản phẩm dùng trọn vẹn qua trình duyệt** cho virtual commissioning: tạo/mở dự án → nạp dữ liệu kỹ thuật → dựng mô hình thiết bị/quá trình → nối controller (SoftPlc/PLCSIM/PLC thật) → chạy & quan sát → **kiểm chứng và FAT** → báo cáo/ gói bàn giao; kèm HMI, huấn luyện vận hành (L3), mô hình quá trình + hiệu chỉnh + tinh chỉnh vòng điều khiển (L2), và **3D digital twin gắn tag**. Phần cooler-specific để M9; M6 làm **nền tảng tổng quát** sao cho M9 chỉ còn là nội dung (pack) + mô hình riêng.

### 1.2 Ba tầng L1/L2/L3 trong M6 (nền tảng, không chứa nội dung cooler)
- **L1 — Logic/tín hiệu:** Data hub, design review (phân tích C&E), nhất quán nhiều nguồn, Run console, Verify/FAT/SAT, hồi quy, equivalence (nâng cấp), HMI.
- **L2 — Quá trình:** *Process Model Kit* (khối + DSL khai báo), PID mô phỏng trong SoftPlc, **hiệu chỉnh** bằng dữ liệu historian, **tuning workbench**.
- **L3 — Huấn luyện:** instructor station, kịch bản huấn luyện, trainee view, chấm điểm, ghi/phát lại phiên, debrief.

### 1.3 Mức ưu tiên (MoSCoW) — cắt theo đây nếu thiếu thời gian
| Mức | Nội dung |
|---|---|
| **P0 (phải có)** | Foundations (khung, dự án, job, run DB, roles-lite, protocol v2), Data hub lõi (nguồn, nhất quán, đồ thị tham chiếu, đổi tên an toàn, Problems), Run console lõi (điều khiển, watch/force, scope, lỗi, snapshot, record/replay), Verify (thư viện kịch bản, builder, sinh từ C&E/thiết bị/sequence, coverage lõi, runs/so sánh), **FAT/SAT session + baseline + punch list + báo cáo/gói**, HMI hoàn chỉnh (trend, alarm, faceplate), Library/Packs (data packs), Environment |
| **P1 (nên có)** | Design review nâng cao, loop-check sinh tự động, equivalence runner, Process Model Kit + calibration + tuning workbench, training platform (L3), importers SCADA/motor/instrument, mutation UI, git integration, code workspace (online overlay) |
| **P2 (có thể)** | Auto-tune nâng cao, 3D schematic tự sinh, DOCX, multi-user thật (xác thực), chữ ký số hợp lệ pháp lý, pack code của bên thứ ba |
**3D (M6.6)** thuộc P1 nhưng **bắt buộc có** trước khi đóng M6; làm **sau** FAT. Spike chuyển đổi mô hình 3D chạy song song từ đầu.

### 1.4 Ngoài phạm vi M6
Công cụ PLC training/lập trình nhanh (M7/M8), debug từng bước/breakpoint, soạn thảo nâng cao (refactor/ snippet), nội dung cooler (M9), vendor Rockwell/ABB (M10+), xác thực người dùng doanh nghiệp (SSO), cloud/ SaaS, ứng dụng di động riêng.

---

## 2. Đối chiếu và điều chỉnh so với PRD, M0–M5

| # | Chủ đề | Điều chỉnh của M6 |
|---|---|---|
| 1 | Server một dự án (M0 §8.2) | **Workspace nhiều dự án**: `WorkspaceService` + `ProjectSession` (một dự án đang mở mỗi tiến trình); mở/đóng/chuyển dự án không cần khởi động lại; `vcs serve <workspace>` (và `vcs serve <projectDir>` vẫn chạy như workspace một dự án) |
| 2 | Giao thức WS (M0 §9, M4) | **Protocol v2**: chủ đề (topic) đăng ký, `jobs.*`, `run.*`, `alarm.*`, `fat.*`, `training.*`; `hello` đàm phán; v1 giữ tương thích một phiên bản (cờ `--legacy-ws`) rồi bỏ |
| 3 | Kết quả test (M3) | Persist vào **RunStore (SQLite)** thay vì chỉ file `reports/`; `TestRunner` ghi DB; báo cáo HTML/JSON/JUnit vẫn sinh như cũ |
| 4 | Pha `gateways` trống (M4 B1) | **Alarm Engine** đăng ký ở pha `gateways` (tất định, sim time); gateway mạng vẫn không đăng ký component |
| 5 | Vai trò thiết bị (M2 §3.1) | `RoleDef.kind` thêm **`MEM`** (tag bộ nhớ `M/DB` cho **giao diện lệnh HMI**: `hmiStart`, `hmiStop`, `hmiAuto`, `hmiMan`, `hmiSetpoint`, `hmiReset`…) — optional, không bắt buộc cho model hiện có |
| 6 | `process.yaml` (M2 FR-406, P1) | M6 định nghĩa **Process Model Kit + DSL** (mục 11.1) và dùng lại tên `plant/process.yaml` |
| 7 | M1 FR-208 (PID), FR-303 (online view) | Kéo từ P1 vào M6 (EN-01, EN-10) |
| 8 | M3 FR-505/507/508, FR-510, PDF/XLSX | Kéo vào M6 (EN-02..05) |
| 9 | M4 §11 P1: trend, alarm, faceplate, runtime-only | Kéo vào M6.4 |
| 10 | M3 `projectHash`/`resultsHash` | **Baseline** (mục 9.9) bao gồm và mở rộng chúng |
| 11 | `AGENTS.md` bất biến | Thêm: *kết quả FAT/ runs là dữ liệu bất biến sau khi ký* (không sửa/xóa; chỉ thêm phiên bản); *file định nghĩa ở git, kết quả ở DB/artifact* |
| 12 | UI M0–M5 | M6.0 **kiểm kê** UI hiện có (audit) và hợp nhất vào khung mới; không giữ trang riêng lẻ ngoài khung |

---

## 3. Kiến trúc tổng thể

```
Browser (apps/web)  ── HTTPS/WS v2 ──►  VCS Server (Node)
 Shell + Workspaces (module registry)      WorkspaceService ─ ProjectSession ─┬ SimulationBundle (M0–M5)
                                           JobService (hàng đợi, tiến độ)     ├ TagBroker, Gateways (M4)
                                           RunStore (SQLite, per project)     ├ AlarmEngine, TraceStore, HistoryStore
                                           ArtifactStore (content-addressed)  ├ ProcessEngine (L2), TrainingEngine (L3)
                                           FileService (etag, watcher)        └ Controllers: SoftPlc | PLCSIM | S7 | OPC UA…
                                           AuthLite (roles) · EventBus        Bridge Agent (Windows) · TIA Export (Windows)
```

### 3.1 Package mới/đổi
```
packages/
  analysis/        # design review (C&E), consistency, reference graph, refactor, coverage, equivalence compare, tuning analytics
  fat/             # procedure/session/punch/baseline/signature logic (thuần) + package export
  process/         # Process Model Kit (khối + DSL + engine), calibration
  training/        # kịch bản huấn luyện, chấm điểm, ghi/phát phiên
  alarms/          # Alarm Engine + định nghĩa
  packs/           # pack manifest, loader (data packs), registry, dependency/versions
  twin/            # (M6.6) schema mapping 3D, behavior compile, scene sync (thuần, không three.js)
  store/           # RunStore (SQLite schema + repo), ArtifactStore, migrations
  report/          # (tách từ testing/report) mẫu báo cáo mở rộng: FAT/SAT/loop-check/training/punch; HTML→PDF, XLSX
apps/server/src/{workspace,jobs,files,auth,history,routes/v1/*}
apps/web/src/{shell,modules/*,components/*,design-system/*}     # module registry
tools/ (không đổi)
```
Đồ thị phụ thuộc (cập nhật M0 §3.5): `analysis → schemas, kernel, plant, expr`; `fat → schemas, testing(types)`; `process → schemas, kernel, expr`; `training → schemas, expr, testing(types)`; `alarms → schemas, kernel, expr`; `packs → schemas`; `store → schemas`; `report → schemas`; `twin → schemas, expr`; `apps/web → schemas, expr, hmi, twin, packs(types)`; `apps/server → tất cả`.

### 3.2 Dịch vụ server (mới)
| Dịch vụ | Trách nhiệm |
|---|---|
| `WorkspaceService` | Thư mục workspace (`workspace.yaml`), danh sách/ tạo/ nhân bản/ lưu trữ/ xuất-nhập zip dự án; chỉ mục metadata |
| `ProjectSession` | Giữ **một** dự án mở: `SimulationBundle`, broker, gateways, alarm/process/training engine, trace/history, jobs; `close()` dọn sạch (dừng sim, đóng cổng) |
| `JobService` | Hàng đợi tác vụ dài (import, sinh test, chạy test, mutation, đóng gói, chuyển đổi 3D…) với tiến độ %, log, **hủy**, kết quả; tuần tự theo "làn" (lane): `sim` (độc quyền với mô phỏng đang chạy), `io`, `cpu`; lưu lịch sử |
| `RunStore` | SQLite (better-sqlite3) tại `<project>/.vcs/vcs.db`; migration có phiên bản; truy vấn có phân trang |
| `ArtifactStore` | Tệp bằng chứng/ trace/ ảnh/ báo cáo, địa chỉ hóa theo sha256 tại `<project>/.vcs/artifacts/`; tham chiếu từ DB; dọn rác theo chính sách giữ |
| `FileService` | CRUD tệp dự án trong whitelist (`vcs.project.yaml`, `tags/`, `plant/`, `plc/`, `tests/`, `fat/`, `hmi/`, `twin/`, `sequences/`, `alarms/`, `training/`, `io/`, `comms/`); **etag** (sha256), chặn path traversal, giới hạn kích thước, `chokidar` phát hiện thay đổi ngoài (đẩy `files.changed`) |
| `AuthLite` | Vai trò: `engineer`, `witness`, `instructor`, `trainee`; token băm trong `workspace.yaml`; chính sách mặc định localhost; xem mục 3.4 |
| `EventBus` | Phát sự kiện nội bộ → WS topics + audit log |
| `HistoryStore`/`TraceStore` | Bộ đệm vòng/ lưu lịch sử tag cho trend/scope/replay (mục 8.4) |

### 3.3 Giao thức WS v2 (tóm tắt)
Một kênh JSON; `hello { protocol: 2, role, token? }` → `welcome`. **Topics** (đăng ký/ hủy): `sim`, `tags:<selector>`, `alarms`, `jobs`, `run:<id>`, `fat:<sessionId>`, `training:<id>`, `files`, `problems`, `comms`, `history:<subscription>`. Thông điệp dạng `{ topic, type, seq, data }`; `seq` tăng đơn điệu theo topic để phát hiện mất tin; client có thể `resync(topic)`. Lệnh: `{ cmd, id, args }` → `{ id, ok, result|error }`. Giới hạn kích thước/ tốc độ (M0 §8.2). REST `/api/v1/*` cho CRUD/ tải tệp/ báo cáo (mục 14).

### 3.4 Vai trò (roles-lite) và quyền
| Quyền | engineer | witness | instructor | trainee |
|---|---|---|---|---|
| Xem dữ liệu/ kết quả | ✔ | ✔ (chỉ-đọc) | giới hạn | ✘ |
| Sửa định nghĩa (tệp dự án) | ✔ | ✘ | ✘ | ✘ |
| Điều khiển mô phỏng (run/pause/reset/time) | ✔ | ✘ | ✔ (phiên huấn luyện) | ✘ |
| Tiêm lỗi/ force | ✔ | ✘ | ✔ | ✘ |
| Chạy test/ phiên FAT | ✔ | chạy bước được giao | ✘ | ✘ |
| Ghi kết quả/ ký FAT | ✔ | ký + bình luận + tạo punch | ✘ | ✘ |
| HMI runtime (thao tác) | ✔ | quan sát | quan sát | ✔ (theo `hmi` + tag writable) |
- **Mặc định:** bind `127.0.0.1` và chưa cấu hình token ⇒ mọi kết nối là `engineer`. Bind ngoài loopback **bắt buộc** cấu hình token cho từng vai trò (ứng dụng từ chối khởi động nếu không). Token lưu dạng băm (scrypt) trong `workspace.yaml`; gửi qua `hello`; **không** phải xác thực doanh nghiệp (ghi rõ).
- **Chữ ký FAT** là "e-signature lite": tên + vai trò + công ty + thời điểm + xác nhận; **không** có giá trị chữ ký số theo luật; báo cáo in có khung ký tay (mục 9.10).
- Mọi thao tác thay đổi (ghi định nghĩa, tiêm lỗi, ghi tag, ký, tạo baseline) vào **audit log** (ai/vai trò/ khi/ gì).

### 3.5 Module registry (điểm cắm cho M7–M10)
```ts
interface WorkspaceModule {
  id: string; title: I18nText; icon: IconId; order: number;
  routes: RouteDef[];                         // lazy-loaded
  requires?: { capabilities?: string[]; roles?: Role[]; featureFlags?: string[] };
  commands?: CommandDef[];                    // command palette
  problemsProviders?: ProblemsProvider[];     // đưa Diagnostic vào panel Problems
  searchProviders?: SearchProvider[];         // tìm kiếm toàn cục
  inspectors?: InspectorDef[];                // panel chi tiết theo loại thực thể
}
registerModule(m: WorkspaceModule): void;     // gọi trong apps/web/src/modules/index.ts
```
Khung tự dựng menu từ registry; M7/M8 thêm module mà không sửa khung. **Vendor registry** (importer, adapter, ngôn ngữ soạn thảo) tương tự (`registerVendor`) — UI không hard-code Siemens.

---

## 4. Mô hình dữ liệu và tệp mới

### 4.1 Bố cục dự án bổ sung (định nghĩa = tệp/git; kết quả = DB/artifact)
```
sources/sources.yaml            # sổ nguồn dữ liệu (mục 7.1)
plant/topology.yaml             # đồ thị dòng vật liệu/ tín hiệu giữa thiết bị
plant/process.yaml              # Process Model Kit (mục 11.1)
sequences/*.yaml                # nhóm khởi động/ dừng (mục 9.4)
alarms/alarms.yaml              # định nghĩa alarm (mục 10.2)
scenarios/*.yaml                # kịch bản/ mẫu riêng của dự án (mục 9.1)
fat/procedures/*.yaml           # quy trình FAT/SAT/loop-check (mục 9.8)
training/scenarios/*.yaml       # kịch bản huấn luyện (mục 10.5)
twin/mapping.yaml, twin/models/*.glb   # 3D (M6.6)
hmi/ (M4)  tests/ (M3)  io/  comms/  plc/
packs.lock.yaml                 # pack đã bật + phiên bản
.vcs/vcs.db, .vcs/artifacts/    # KHÔNG commit (gitignore); xuất qua "Gói dự án/ gói FAT"
```
`vcs.project.yaml` thêm `files.*` tương ứng (mặc định như trên) và `modules: { enabled: [...] }`.

### 4.2 Bảng RunStore (rút gọn; migration đánh phiên bản)
`projects_meta`, `jobs(id, kind, state, progress, params_json, result_json, log_artifact, started, ended)`, `runs(id, kind: test|replay|equivalence|calibration|training, baseline_id, controller_mode, seed, started, ended, status, summary_json, results_hash)`, `run_tests(run_id, test_id, status, sim_ms, wall_ms, hash)`, `run_expectations(...)`, `run_traces(run_id, test_id, artifact_id)`, `artifacts(id sha256, kind, mime, size, created, meta_json)`, `baselines(id, label, created, project_hash, files_json, program_id_json, tool_versions_json, notes, locked, signed_json)`, `fat_sessions(id, procedure_id, procedure_version, kind, baseline_id, state, started, ended, participants_json)`, `fat_results(session_id, step_id, status, by_name, by_role, at, run_id, comment, evidence_json)`, `signatures(id, session_id, name, role, company, at, statement, hash)`, `punch_items(id, title, severity, status, source_json, assignee, due, created, closed)`, `punch_history(...)`, `audit_log(id, at, actor, role, action, entity, detail_json)`, `alarms_history(...)`, `recordings(id, run_id, kind, artifact_id, meta_json)`, `calibrations(id, model_ref, params_json, metrics_json, data_ref, at)`, `training_sessions(...)`.
**Bất biến:** `fat_results`, `signatures`, `baselines(locked)`, `audit_log` chỉ **thêm** (không UPDATE/DELETE); sửa = bản ghi mới tham chiếu bản cũ (`supersedes`).

---

## 5. Khung ứng dụng (App shell) và hệ thiết kế

### 5.1 Bố cục
- **Thanh trên:** chọn dự án (tên, trạng thái dirty/ baseline), **Sim bar toàn cục** (Run/Pause/Step/Reset, tốc độ, sim time, trạng thái controller), tìm kiếm toàn cục (Ctrl+K: tag/thiết bị/test/ màn hình/ lệnh), chuông thông báo (jobs, alarm, mục cần xử lý), vai trò hiện tại, ngôn ngữ/ giao diện.
- **Menu trái** (từ registry): Dự án · Dữ liệu · Mô hình · Controller · Chạy · HMI · Kiểm chứng & FAT · Báo cáo · Thư viện · Môi trường · (3D sau M6.6).
- **Vùng nội dung** + **panel phải** (inspector theo thực thể đang chọn) + **dock dưới** (Problems · Event log · Jobs · Scope nhỏ), thu/ phóng, nhớ trạng thái.
- **Thanh trạng thái:** controller(s), comms, baseline, tên dự án, số Problems (error/ warn), phiên bản.
- Responsive: desktop là chính; **tablet** (witness/ trainee) có bố cục rút gọn (không dock, panel dạng drawer).

### 5.2 Thành phần dùng chung (bắt buộc dựng **một lần**, dùng mọi nơi)
`DataTable` (ảo hóa, cột cấu hình, lọc/ sắp xếp, chọn nhiều, xuất CSV, sửa ô), `EntityPicker` (tag/thiết bị/test…), `ExprInput` (biểu thức + kiểm tra + autocomplete + giá trị sống), `ZodForm` (sinh form từ schema), `DiagnosticList`, `DiffView` (văn bản/ bảng), `Wizard`, `JobToast/JobPanel`, `TraceChart` & `TrendChart` (uPlot), `TimelineEditor`, `StatusBadge`, `EmptyState` (luôn có hành động tiếp theo), `ConfirmDialog` (lệnh nguy hiểm), `CodeEditor` (Monaco lười), `ArtifactViewer`, `Kbd` (phím tắt), `HelpPopover`.
**Quy tắc:** mọi màn hình có đủ 4 trạng thái **trống / đang tải / lỗi / có dữ liệu**; mọi thao tác dài là **Job** (có tiến độ + hủy); mọi lỗi nghiệp vụ hiện `Diagnostic` (mã + hướng sửa); thao tác thay đổi dữ liệu có **hoàn tác** khi khả thi (hoặc xác nhận rõ).

### 5.3 Design system
Token (màu/ khoảng cách/ chữ/ bo góc/ bóng) qua CSS variables; 3 giao diện: sáng, tối, **HMI-calm (ISA-101-like)** cho vùng vận hành; màu trạng thái luôn đi kèm biểu tượng/ chữ; cỡ chữ & mục tiêu chạm ≥ 44 px ở chế độ tablet; WCAG 2.1 AA (kiểm tự động axe-core trong e2e); i18n vi/en (khóa đầy đủ, kiểm thiếu khóa bằng script CI); phím tắt có trang trợ giúp (`?`).

**Tiêu chí xong phase (từ P6.7.0, chủ sản phẩm chốt 2026-12-22, docs/plans/P6.7.0.md):** mọi phase có màn hình phải dùng token ngữ nghĩa + component chung chuẩn (Button/Alert/Toast/StatusBadge/FormField/Tabs), cấm màu hard-code ngoài file token (script quét + ngoại lệ ghi lý do), contrast cặp chữ/nền WCAG 2.1 AA kiểm tự động; Help đi cùng PR với màn hình (chủ đề đủ dùng để làm gì/khi nào/các bước/ý nghĩa trạng thái-màu-icon/lỗi thường gặp+giới hạn/liên kết, coverage route/module kiểm tự động, liên kết hỏng đỏ gate); ảnh bằng chứng light + dark (màn vận hành thêm HMI-calm); e2e axe 0 serious/critical + focus bàn phím + empty/loading/error; thông báo đúng mức kèm hành động tiếp theo; màu không bao giờ là tín hiệu duy nhất (kèm icon + nhãn). HMI-calm giữ ISA-101: nền trung tính, màu mạnh chỉ cho bất thường.

**Guardrail đóng gói desktop/Electron (chốt A 2026-12-22 15:10):** tách UI/server rõ (UI chỉ nói API/WS, không import Node/server), API base + token cấu hình được (không hard-code localhost/cổng), server/bridge/rung chạy sidecar có version + health-check, tách data dir khỏi thư mục cài đặt, lưu ý native ABI `better-sqlite3` theo Electron/Node, asset + Help offline trong gói, CSP chặt + renderer không Node (nodeIntegration tắt, context isolation); spike đóng gói `.exe` ở M6.7, chưa build vỏ Electron trước spike đó.

### 5.4 Điều hướng (bản đồ route — Phụ lục A đầy đủ)
`/` (danh sách dự án) · `/p/:project/dashboard` · `/p/:project/data/*` · `/p/:project/model/*` · `/p/:project/controller/*` · `/p/:project/run/*` · `/p/:project/hmi/*` · `/p/:project/verify/*` · `/p/:project/fat/*` · `/p/:project/reports` · `/p/:project/libraries` · `/p/:project/twin/*` · `/env` · `/settings`.

### 5.5 Hướng dẫn tích hợp (onboarding)
Dự án mẫu cài sẵn (hello-tags, motor-interlock, crusher-sequence) mở một lần bấm; **checklist hướng dẫn** trên Dashboard theo "đường vàng" (golden path); empty state nêu "bước tiếp theo".

---

## 6. Vòng đời dự án và Dashboard (M6.0)

### 6.1 Màn hình "Dự án" (`/`)
- Danh sách thẻ (tên, mô tả, lần mở cuối, trạng thái baseline/FAT, % sẵn sàng); tìm kiếm/ lọc/ ghim; nút **Tạo dự án**, **Mở thư mục** (trong workspace), **Nhập zip**, **Mẫu** (sample projects + pack templates).
- **Tạo dự án (Wizard):** (1) tên + thư mục + ngôn ngữ + seed + `stepMs/plcScanMs`; (2) mẫu: *Trống* / *Từ I/O list* (đi tiếp sang import) / *Mẫu có sẵn*; (3) controller: SoftPlc Siemens / PLCSIM / S7 / OPC UA / Modbus (cấu hình sau được); (4) bật pack cần dùng; (5) xem lại → tạo (git init tùy chọn).
- Hành động mỗi dự án: Mở, Nhân bản, Đổi tên, **Xuất zip** (kèm/không kèm `.vcs` kết quả; không gồm bí mật/ `fixtures-real`), Lưu trữ, Xóa (xác nhận gõ tên).
- **Mở dự án:** nếu đang có dự án khác chạy → hỏi dừng; `ProjectSession.close()` rồi mở mới; hiển thị tiến độ nạp + **Problems** ngay sau khi nạp.

### 6.2 Dashboard dự án (`/p/:p/dashboard`)
- **Pipeline sẵn sàng** (thẻ theo vòng đời, mỗi thẻ có % và nút "Tiếp tục"): Dữ liệu (nguồn đã nạp, chất lượng) → Mô hình (thiết bị đã gán %, tham số) → Controller (đã cấu hình/ nạp chương trình) → Chạy thử (lần chạy gần nhất) → Kiểm chứng (số test, pass rate, coverage) → Baseline/FAT (baseline, phiên FAT, punch mở).
- **Việc cần làm** (gợi ý tự động từ trạng thái: "12 tag chưa gán thiết bị", "C&E có 3 ô UNBOUND", "baseline cũ hơn 5 thay đổi"…).
- **Hoạt động gần đây** (audit log), **Jobs**, **Problems tóm tắt**, trạng thái môi trường (Bridge/PLCSIM/cổng).
- **Git (P1):** nhánh/ dirty/ commit cuối; nút Commit (message) khi `git` khả dụng.

### 6.3 Yêu cầu chức năng
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| PJ-01 | Workspace nhiều dự án, tạo/mở/nhân bản/xuất-nhập zip, chuyển dự án không restart | P0 |
| PJ-02 | Tạo dự án bằng wizard, mẫu có sẵn, pack khởi tạo | P0 |
| PJ-03 | Dashboard pipeline + việc cần làm + hoạt động + Problems | P0 |
| PJ-04 | `ProjectSession.close()` dọn sạch tài nguyên (sim, cổng, job); kiểm rò rỉ bằng test | P0 |
| PJ-05 | Git: trạng thái, commit từ UI | P1 |
| PJ-06 | Sổ audit hiển thị/ lọc/ xuất | P0 |

---

## 7. Data hub (M6.1)

### 7.1 Sổ nguồn dữ liệu (`sources/sources.yaml`)
Mỗi nguồn: `id, kind (io-list|ce-matrix|motor-list|instrument-list|scada-tags|tia-export|historian-csv|3d-model|fat-procedure|requirements|other), path, importProfile, hash, lastImportAt, status (new|imported|stale|error)`.
**Màn hình Nguồn dữ liệu:** bảng nguồn + trạng thái; **Thêm nguồn** (tải lên/ chọn tệp) → chọn loại → wizard import tương ứng (tái dùng M2/M3/M5) → **Xem trước diff & phân tích tác động** → Commit. Phát hiện nguồn đổi (hash khác) → "stale" + nút Re-import.
**Importers bổ sung:** `motor-list`, `instrument-list` (FR-409: tham số thiết bị: công suất, dòng định mức, range, đơn vị → đổ vào `equipment.params`), `scada-tags` (CSV/XLSX tổng quát qua wizard mapping; định dạng xuất riêng của WinCC/Ignition **cần mẫu thật** `VERIFY`), `fat-procedure` (mục 9.8), `historian-csv` (mục 11.4).

### 7.2 Quản lý thiết bị và tag
- **I/O & Tag manager** (M2) tích hợp vào khung; thêm cột "dùng ở" (số test/ HMI widget/ 3D binding tham chiếu), cột nguồn gốc, lọc "chưa gán".
- **Plant/Equipment designer** (M2) + **Topology editor**: đồ thị thiết bị (React Flow): cạnh `material` (dòng vật liệu), `signal`, `interlock`; hướng thượng/hạ nguồn; tự gợi ý từ C&E/sequence/ tên; xuất `plant/topology.yaml`. Dùng cho design review, sinh test, 3D layout schematic (P2).
- **Tham số thiết bị:** bảng chỉnh hàng loạt + nhập từ motor/instrument list + đối chiếu với giá trị mặc định model (hiện sai khác).

### 7.3 Nhất quán nhiều nguồn
`ConsistencySet` = các tập thực thể từ: I/O list (A), tag PLC (B, từ SimaticML/TIA hoặc PLC symbols), tag SCADA (C), node 3D (D), danh sách thiết bị E3D/CSV (E), thiết bị trong `equipment.yaml` (F).
- **Kiểm tra:** hiện diện chéo (A∖B, B∖A…), **địa chỉ** khác nhau (A vs B), **kiểu**/ độ rộng, **range/ đơn vị** (A vs C vs thông số thiết bị), **mô tả** lệch (so khớp mờ), trùng khóa, thiết bị không có tín hiệu bắt buộc, tín hiệu không thuộc thiết bị.
- **UI:** ma trận hiện diện (hàng = thực thể, cột = nguồn; ô ✔/ ✘/ ⚠) + panel chi tiết sai khác; lọc theo mức/ loại; **danh sách thay đổi đề xuất** (xuất CSV/ XLSX gửi nhóm thiết kế/ SCADA) — công cụ **không** tự sửa nguồn ngoài.
- Mã chẩn đoán `CON-*`; kết quả đẩy vào Problems và Dashboard.

### 7.4 Đồ thị tham chiếu, tác động và đổi tên an toàn (EN-16)
- **Chỉ mục tham chiếu** (xây khi nạp dự án, cập nhật khi tệp đổi): thực thể `tag, equipment, controller, test, scenario, sequence, alarm, hmiWidget, hmiScreen, twinBinding, procedureStep, requirement, ceCell, pack`; cạnh `refersTo`.
- **API/ UI:** "Dùng ở đâu" (cho một thực thể); **phân tích tác động** khi import lại/ xóa/ đổi tên (danh sách đối tượng sẽ vỡ); **tham chiếu treo** thành `Problem`.
- **Đổi tên (rename) có xem trước:** tag/thiết bị/ screen/ test id → danh sách thay đổi theo tệp (diff) → áp dụng **một giao dịch** (tất cả tệp hoặc không) → tạo mục audit; có **Undo** (khôi phục từ bản sao tạm/ git). Không đổi tên tag có địa chỉ nếu nó là nguồn I/O list (cảnh báo: sẽ lệch nguồn).

### 7.5 Design review: phân tích C&E/ sequence (EN-15)
Chạy trên `CeMatrix` + `sequences/*` + `topology` + `equipment`. **Quy tắc** (mã `DR-*`, mức, hướng sửa):
- DR-001 cause không có effect; DR-002 effect không có cause; DR-003 thiết bị chỉ bị dừng bởi E-stop (thiếu bảo vệ riêng); DR-004 **mâu thuẫn** (một cause vừa dừng vừa khởi động cùng thiết bị); DR-005 **trip lan truyền sai hướng** so với topology (dừng hạ nguồn thay vì thượng nguồn — theo quy tắc cấu hình); DR-006 chu trình trip/ khóa lẫn nhau; DR-007 thiết bị có start nhưng thiếu permissive/ inhibit nào; DR-008 thiếu đường reset cho lỗi chốt; DR-009 delay bất thường (rất lớn/ 0 so với nhóm); DR-010 sequence tham chiếu thiết bị không có trong C&E; DR-011 thứ tự start/stop của sequence vi phạm topology (khởi động xuôi dòng vật liệu); DR-012 cause tham chiếu tag không tồn tại/ không gán.
- **UI "Design Review":** danh sách phát hiện (lọc/ nhóm theo thiết bị), mỗi mục có bằng chứng (hàng/cột C&E, sequence), gợi ý, trạng thái (mở/ chấp nhận rủi ro có ghi chú/ đã sửa); xuất báo cáo; chạy tự động mỗi khi C&E đổi. **Chỉ phân tích tĩnh**; không thay thế review kỹ thuật.

### 7.6 Yêu cầu chức năng Data hub
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| DH-01 | Sổ nguồn + trạng thái stale + re-import có diff/ tác động | P0 |
| DH-02 | Tích hợp I/O manager, equipment designer, C&E import vào khung (từ M2/M3) | P0 |
| DH-03 | Chỉ mục tham chiếu + "dùng ở đâu" + tham chiếu treo → Problems | P0 |
| DH-04 | Rename có xem trước, giao dịch, undo, audit | P0 |
| DH-05 | Problems panel toàn cục (aggregate mọi `Diagnostic`, lọc, nhảy tới nguồn) | P0 |
| DH-06 | Nhất quán A/B/C (I/O–PLC–SCADA) + xuất danh sách thay đổi | P1 |
| DH-07 | Importers motor/instrument list, SCADA tags | P1 |
| DH-08 | Topology editor + sinh `topology.yaml` | P1 |
| DH-09 | Design review `DR-001..012` + UI | P1 |
| DH-10 | Nhất quán D/E (3D, E3D list) | P1 (khi có 3D) |

---

## 8. Run console (M6.2)

### 8.1 Bố cục `/p/:p/run`
Tab: **Tổng quan** · **Watch** · **Scope** · **Lỗi & Nguồn** · **Sự kiện** · **Ghi/ Phát lại** · **Snapshot** · **Controller**. Sim bar toàn cục luôn hiển thị; console thêm **thanh thời gian** (sim time, tốc độ đạt được, drift với PLCSIM, `locked` theo adapter).

### 8.2 Chức năng
- **Điều khiển:** Run/Pause/Step (n bước)/Reset (xác nhận), tốc độ (0.1×–max theo `capabilities.timeScale`), chế độ controller (Soft/PLCSIM/S7/OPC UA), RUN/STOP CPU.
- **Watch:** nhiều bảng theo nhóm; thêm tag (picker), thiết bị (hiện role + observable), biểu thức (`ExprInput`); hiển thị giá trị raw/ eng, chất lượng, owner; **ghi giá trị** (tag free/ M/DB, kiểm quyền), **force/unforce** (nếu controller hỗ trợ), nháy khi đổi, lưu bố cục.
- **Scope (oscilloscope):** nhiều tín hiệu (bool bậc thang/ analog đường/ nhiều trục), cửa sổ cuộn, **trigger** (cạnh/ mức/ biểu thức) với pre/post buffer, con trỏ đo (Δt, Δy), phóng/ thu, ghim, xuất CSV/PNG; dữ liệu từ `TraceStore` (8.4); chế độ **sống** và **xem lại** (kéo thanh thời gian).
- **Lỗi & Nguồn:** danh mục lỗi theo thiết bị (equipment fault + signal fault, preset), lập lịch (`at/ afterMs/ duration`), danh sách lỗi đang hoạt động (gỡ từng cái/ tất cả), **source** của cảm biến/ switch (manual/ ramp/ sine/ link/ series CSV), bảng "đặt trạng thái nhanh" cho thiết bị (ví dụ nhấn nút local/ pull-cord).
- **Sự kiện:** log hợp nhất (state thiết bị, fault, alarm, ghi từ HMI/gateway/test, lỗi runtime, assert), lọc/ tìm, xuất.
- **Snapshot:** tạo/ đặt tên/ khôi phục (chỉ controller hỗ trợ: SoftPlc); hiển thị `capabilities.snapshot=false` rõ ràng với PLCSIM.
- **Controller:** trạng thái từng controller, `RuntimeFault`, thông tin adapter (RTT/drift/missing tags), nút Run/Stop/Reset; (PLCSIM) chế độ thời gian ảo.

### 8.3 Ghi và phát lại (record/replay) — EN-04
- **Ghi (Recording):** mọi **đầu vào ngoài** của mô phỏng theo bước: ghi tag (nguồn `hmi/test/gateway`), force, tiêm/gỡ lỗi, đổi source, đổi controller RUN/STOP, đổi time-scale; kèm `seed`, `baselineId`, `stepMs`, bản chụp tag ban đầu (hoặc snapshot gốc). Lưu `recordings` + artifact nén (định dạng JSON-lines có `schema`).
- **Phát lại (Replay):** áp lại chuỗi đầu vào **đúng bước**; với SoftPlc/lockstep **tất định** → so `TraceHasher` với bản ghi; với controller không tất định → chạy "best effort" + cảnh báo.
- **Từ ghi thành kịch bản:** "Chuyển thành test": sinh `steps` (set/pulse/inject/wait) và tạo `expect` **gợi ý** từ quan sát (người dùng duyệt từng expectation — công cụ không tự khẳng định đúng).
- **Tua/ scrub:** phát với thanh thời gian, theo dõi giá trị/ trace tại thời điểm.
- Yêu cầu: lệnh đầu vào đi qua **một cổng ghi nhận duy nhất** trong orchestrator (`InputJournal`) để không sót nguồn.

### 8.4 TraceStore và HistoryStore (EN-08)
- `TraceStore`: bộ đệm vòng theo tag/ observable đã đăng ký (mặc định 10 phút sim @ mỗi bước đổi + mẫu 100 ms cho analog), nén delta; giới hạn bộ nhớ (mặc định 200 MB) có cảnh báo cắt.
- `HistoryStore`: lịch sử dài cho trend HMI (mục 10.3), downsample LTTB/ min-max khi truy vấn (`maxPoints`).
- **Đã làm P6.4.4 (docs/STATE.md/§77):** tầng bền SQLite migration v10 `history_epochs`/`history_samples` append-only theo epoch/sim time (sampler pha `gateways`, chu kỳ `sampleMs` cấu hình trong `hmi/trends.json` mặc định 1.000 ms, chỉ điểm đổi, bool 0/1, tag chuỗi/pen biểu thức không vào lịch sử số); reset/restore/sim time lùi/hết replay mở epoch mới không trộn trục/ghi đè; retention cấu hình nhưng **không tự xóa ngầm** — giữ vô hạn tới xóa tường minh engineer + lý do + audit `hmi.history.deleted`, trigger chặn UPDATE và DELETE không permit.
- Lưu theo **lần chạy** (run) khi test/ ghi/ huấn luyện: artifact trace gắn `run_id`.

### 8.5 PID mô phỏng trong SoftPlc (EN-01)
Khối hệ thống `PID_SIM` (và alias `PID_Compact` hiển thị rõ "mô phỏng đơn giản hóa"): **tham số** `Kp, Ti, Td, Tf (lọc đạo hàm), SPmin/max, OUTmin/max, direction, mode (Auto/Manual/Tracking?), ManualValue, Setpoint, PV, Reset`; **thuật toán** PID dạng ISA, rời rạc theo chu kỳ gọi (`dt` = thời gian sim giữa hai lần gọi), đạo hàm trên PV, **chống windup** (kẹp tích phân/ back-calculation), chuyển Manual↔Auto **không giật** (bumpless). Nêu rõ trong `docs/semantics.md` các **khác biệt** so với PID_Compact thật (tự chỉnh/ tuning online/ lọc/ cấu hình chi tiết không mô phỏng). Test bằng đáp ứng bước tính tay (hệ bậc nhất giả định) + property (đầu ra luôn trong giới hạn; windup không vượt). Với PLCSIM/PLC thật, PID thật chạy (không dùng khối này).

### 8.6 Yêu cầu chức năng Run console
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| RC-01 | Điều khiển mô phỏng + tốc độ theo capability + trạng thái controller | P0 |
| RC-02 | Watch (nhóm, ghi, force, biểu thức, lưu bố cục) | P0 |
| RC-03 | Scope + trigger + con trỏ + xuất; TraceStore | P0 |
| RC-04 | Bảng lỗi (equipment/signal), lập lịch, source | P0 |
| RC-05 | Event log hợp nhất + lọc + xuất | P0 |
| RC-06 | Snapshot UI (capability-aware) | P0 |
| RC-07 | Record/Replay + "chuyển thành test" + scrub | P0 |
| RC-08 | `PID_SIM` + tests | P1 (P0 nếu dự án cần L2) |
| RC-09 | Controller panel (adapter info, RUN/STOP) | P0 |
| RC-10 | Layout lưu theo người dùng/ dự án | P1 |

---

## 9. Kiểm chứng và FAT (M6.3) — ưu tiên số 1

### 9.1 Thư viện kịch bản (Scenario Library)
Ba loại mục: **template** (có tham số + điều kiện áp dụng), **scenario** (một test cụ thể = test của M3), **set** (tập chạy: `smoke`, `regression`, `fat`, `sat`… theo tag/ truy vấn).
```yaml
# scenario template (pack hoặc dự án)
kind: template
id: core.motor.trip_overload
version: 1
title: { vi: "Motor trip khi quá tải", en: "Motor trips on overload" }
category: equipment/motor
severity: major                      # major | minor
tags: [interlock, fat]
requirement: ["CE-{cause}"]          # tham số hóa được
applicability:                       # chỉ áp cho thiết bị thỏa
  models: [motor_dol, motor_vfd, conveyor_simple]
  rolesRequired: [runCmd, runFb]
  where: "params.ratedCurrentA >= 0"
parameters:
  - { name: responseMs, type: duration, default: 2s }
preconditions: [ { run: { macro: std.startEquipment, args: { eq: "${eq}" } } } ]
steps: [ { inject: { equipment: "${eq}", fault: overload } } ]
expect: [ { within: "${responseMs}", assert: "$${eq}.runCmd == false" } ]
teardown: [ { clearFault: all } ]
generates: perEquipment              # perEquipment | perGroup | perCause | single
```
- **Pack lõi `core-scenarios`** gồm (mỗi mục là template): motor (7 mẫu M3), valve on/off (mở/đóng đạt vị trí, quá hành trình, LS hỏng), valve điều khiển (bám setpoint, kẹt), biến tần (ramp, lỗi, lệch tốc độ), cảm biến analog (cảnh báo cao/thấp, đứt dây, ngoài range), switch (mức cao/thấp), băng tải (zero-speed, pull-cord), silo (cao-cao), **sequence** (9.4), **alarm** (kích hoạt/ xóa/ ack từng alarm), **I/O check** (DI/DO ánh xạ đúng), **vòng PID** (đáp ứng bước — L2), **comms smoke**.
- **Màn "Thư viện kịch bản":** cây danh mục + bảng mẫu (cột: tên, loại, mức, nguồn pack, "áp dụng được cho N thiết bị trong dự án"), xem trước, tham số, nút **Áp vào…** (mở trình sinh), **Sao chép vào dự án** (để tùy biến), lọc theo tag/ mức/ pack.

### 9.2 Trình sinh test (Generation Wizard)
1. **Nguồn & phạm vi:** `Template × thiết bị/ nhóm/ khu vực` · `C&E` (M3) · `Sequences` · `Alarms` · `Loops (PID)`; chọn tập thiết bị (cây topology/ lọc theo model/ tag).
2. **Mẫu & tham số:** chọn mẫu, ghi đè tham số; hiển thị binding còn thiếu (M3 `UNBOUND`) kèm nút **sửa binding tại chỗ**.
3. **Xem trước:** danh sách test sẽ sinh (id, tiêu đề, thiết bị, requirement), **coverage dự kiến** (+X ô C&E, +Y lỗi thiết bị…), **trùng lặp** (chữ ký nội dung) với test sẵn có, danh sách `UNBOUND` + lý do.
4. **Sinh:** ghi `tests/generated/**` (không sửa tay; tất định; `--check` như M3) hoặc "tạo bản thủ công" (copy sang `tests/manual/`). Mỗi test lưu `generated.from { template, version, params, entities }`; **tái sinh** hiện diff.
5. Tùy chọn: đưa vào **set** (`fat`, `regression`) ngay.

### 9.3 Trình dựng kịch bản (Scenario Builder)
- **Timeline editor** (lane: Hành động · Lỗi/Nguồn · Chờ · Kỳ vọng) kéo-thả từ palette (set, pulse, inject, source, force, controller, wait, expect: assert/within/never/stableFor/ordered), panel thuộc tính (`ZodForm`), ô biểu thức (`ExprInput` có giá trị sống), macro; **tab YAML** hai chiều; kiểm tra tức thời bằng loader M3 (`TS-*`).
- **Chạy & xem:** chạy test đang soạn trong Run console (job `sim`) với trace phủ **đánh dấu kỳ vọng** (armed/ deadline/ resolved).
- **Ghi vào kịch bản:** nhận từ Recording (8.3). **Tham số hóa:** chuyển test thành template (chọn giá trị nào thành tham số).

### 9.4 Mô hình sequence và test nhóm (EN-02)
```yaml
# sequences/crusher.yaml
id: crusher_line
title: Dây chuyền nghiền
group: [FN01, OP01, BC03, BC02, BC01, CR01, AF01]
start:                                    # theo thứ tự
  - { eq: FN01, command: start, waitFor: "$FN01.runFb", timeout: 10s, onTimeout: abort }
  - { eq: OP01, command: start, waitFor: "$OP01.runFb", timeout: 10s, onTimeout: abort }
  - { eq: BC03, command: start, waitFor: "$BC03.runFb and not $BC03.zeroSpeed", timeout: 15s, onTimeout: abort }
stop:
  - { eq: AF01, command: stop, waitFor: "not $AF01.runFb", timeout: 20s }
  - { eq: CR01, command: stop, delay: 5s, waitFor: "not $CR01.runFb", timeout: 30s }
trip: { propagation: upstream, delay: 0s }      # upstream | explicit(list) | none
permissives: [ "$ESTOP_OK", "$OIL_OK" ]
abortPolicy: stopStarted                           # stopStarted | leave
```
**Template test nhóm (sinh tự động, cần binding `group.<id>.start/stop`):** GS-01 khởi động bình thường (đúng thứ tự `ordered`, mỗi bước trong timeout) · GS-02 một bước không có feedback → `abortPolicy` đúng (và nguyên nhân báo) · GS-03 dừng bình thường (thứ tự + delay, `notBefore`) · GS-04 trip thiết bị giữa chừng → lan truyền theo `trip` (thượng nguồn dừng, hạ nguồn chạy xả) với thời gian · GS-05 permissive mất → khóa khởi động (kèm đối chứng dương) · GS-06 E-stop · GS-07 khởi động lại sau trip cần reset. Sequence còn dùng cho design review (DR-011) và topology.

### 9.5 Coverage (EN-03) — định nghĩa cố định
| Loại | Định nghĩa "đã phủ" | Mẫu số |
|---|---|---|
| I/O (DI/DO) | tag quan sát/ kích **cả hai trạng thái** trong ≥ 1 test PASS | mọi DI/DO đã gán thiết bị |
| I/O (AI/AO) | giá trị quan sát trong ≥ 3 dải (thấp/ giữa/ cao theo range) | mọi AI/AO có range |
| C&E | ô có test PASS | tổng ô có ký hiệu (trừ UNBOUND tính riêng) |
| Lỗi thiết bị | cặp (thiết bị, fault) được tiêm **và** có kỳ vọng về phản ứng PLC, PASS | mọi fault trong catalog của thiết bị đã dùng |
| Alarm | alarm kích hoạt + xóa (+ ack nếu bắt buộc) trong test PASS | `alarms.yaml` |
| Sequence | cả 7 mẫu GS PASS (hoặc `N/A` có lý do) | sequences |
| Requirement | requirement có ≥ 1 test/ bước PASS | `requirements.yaml` |
Màn **Coverage:** gauge theo loại + ngưỡng cấu hình (`verify.yaml`), bảng drill-down các mục **chưa phủ** (nút "Sinh test để phủ"), xuất CSV/XLSX, xu hướng theo thời gian.

### 9.6 Runs, so sánh, hồi quy
- **Danh sách runs** (bộ lọc: set, controller mode, baseline, trạng thái, ngày), **chi tiết run** (bảng test, kỳ vọng, biểu đồ bằng chứng M3, artifact), **chạy lại test lỗi**, chạy nền (Job lane `sim`; chặn nếu mô phỏng khác đang chạy — hỏi dừng).
- **So sánh hai runs:** bảng chênh trạng thái (mới đỏ/ mới xanh), chênh thời gian phản ứng (`timeToMs`), phủ trace của cùng test, chênh baseline/ file (liên kết tới diff baseline).
- **Xu hướng:** pass rate, thời lượng, coverage, mutation score theo run; **phát hiện flaky** (cùng baseline+seed, kết quả khác).
- **Cổng hồi quy:** `verify.yaml` khai báo set bắt buộc/ ngưỡng; nút **Run gate**; dùng làm điều kiện tạo baseline và (CLI) `vcs verify gate` cho CI (FR-510).
- **Mutation (P1):** job "Phân tích chất lượng test" (M3 §12.3) từ UI: chọn mẫu/ seed, tiến độ, danh sách mutant sống để phân loại (tương đương/ thiếu test/ thiếu binding) lưu vào DB.

### 9.7 Equivalence runner — nâng cấp/ thay PLC (EN-09)
```yaml
# verify/equivalence.yaml
id: eq_cooler_migration
reference: { controller: PLC_OLD }          # controller A (logic cũ): SoftPlc từ nguồn cũ hoặc external:s7→PLCSIM classic
candidate: { controller: PLC1 }              # controller B (logic mới)
inputs: { mode: openLoopReplay, source: { recording: rec_2026_001 } }   # hoặc test set
compare:
  tags: [ "*_RUN_CMD", "CR01_*_SP", "ALM_*" ]
  analogTolerance: { abs: 0.5, rel: 0.01 }
  timeToleranceMs: 100
  ignore: [ "*_DIAG*" ]
  warmupMs: 2000
```
- **Open-loop replay (khuyến nghị):** cả hai controller nhận **cùng chuỗi tín hiệu plant→PLC** từ một run tham chiếu; so sánh **chuỗi output PLC→plant**. **Closed-loop:** cùng plant, so hành vi (có thể phân kỳ sau lần khác biệt đầu — hiển thị điểm khác biệt đầu tiên).
- **Kết quả:** theo tag: số bước lệch, điểm lệch đầu tiên, sai số lớn nhất, phân loại (giống hệt/ lệch thời gian ≤ dung sai/ khác giá trị); điểm "tương đương"; xem so sánh biểu đồ đồng bộ; xuất báo cáo; **chấp nhận khác biệt** có lý do (ghi vào báo cáo).
- **Giới hạn (ghi rõ trong UI):** controller không tất định (PLCSIM realtime, S7 classic PLCSIM) → so theo **cửa sổ sự kiện** ± dung sai, kết quả mang tính tham khảo; chỉ SoftPlc/lockstep cho tất định; khả năng chạy logic cũ phụ thuộc phiên bản/ hãng (`VERIFY`).

### 9.8 Quy trình và phiên FAT/SAT/loop-check (lõi)
**Quy trình (`fat/procedures/*.yaml`):**
```yaml
kind: fat                       # fat | sat | loopcheck
id: FAT-PLC1
version: 3
title: FAT hệ điều khiển cooler
references: { project: "…", contract: "…" }
sections:
  - id: "1"
    title: Kiểm tra phần cứng/ kết nối
    steps:
      - { id: "1.1", kind: manual, title: "Kiểm tra cấu hình CPU/ firmware", instruction: "…", acceptance: "Khớp phiếu cấu hình", evidenceRequired: true, witnessRequired: true, criticality: major }
      - { id: "1.2", kind: measure, title: "Điện áp nguồn", quantity: voltage, unit: V, min: 22.8, max: 25.2 }
  - id: "4"
    title: Interlock
    steps:
      - { id: "4.1", kind: auto, title: "C&E interlock", select: { set: fat, tags: [interlock] }, requirement: [CE-*] }
      - { id: "4.2", kind: auto, test: GS_crusher_line_GS-04, witnessRequired: true }
      - { id: "4.3", kind: gate, title: "Không còn punch loại A mở", rule: "punch.openA == 0" }
```
- Loại bước: `auto` (tham chiếu test/ truy vấn tập test → mở rộng thành nhiều bước con khi tạo phiên), `manual`, `measure` (giá trị + tolerance → tự đánh giá), `note`, `gate` (điều kiện tự đánh giá). Đánh số tự động; `requirement[]`; `witnessRequired`; `criticality`.
- **Builder UI:** cây (kéo thả), thêm "từ test/ set/ template", biểu mẫu bước thủ công, **import từ Excel** (wizard mapping cột: số mục, tiêu đề, hướng dẫn, tiêu chí, yêu cầu…), xem trước dạng tài liệu, kiểm tra (requirement chưa phủ, test không tồn tại, trùng số mục), **phiên bản** (`version` tăng khi đổi; so sánh phiên bản).
- **Vòng đời phiên:** `Nháp → Sẵn sàng (gắn baseline, tiền điều kiện OK) → Đang thực hiện → Hoàn tất → Đã ký → Đóng (bất biến)`. **Phiên bổ sung (delta FAT)** tạo từ phiên cũ: chỉ các bước Fail/Deferred/ bị ảnh hưởng bởi thay đổi (theo phân tích tác động giữa hai baseline).
- **Màn thực hiện phiên (engineer)** — xem wireframe 9.12/F2: cây quy trình (trạng thái từng bước), panel bước hiện tại (hướng dẫn, nút **Chạy** cho `auto` với xem trực tiếp timeline kỳ vọng; form kết quả cho `manual/measure`), nút **Chụp bằng chứng** (ảnh HMI/Scope/3D → PNG; snapshot trace; bảng giá trị tag liên quan), bình luận, **tạo punch** (bắt buộc khi Fail), panel phải (mini-HMI/ danh sách tag của bước, lịch sử kết quả của bước).
- **Kết quả `auto`:** do hệ thống ghi (từ run); người dùng **không sửa** trạng thái — muốn khác phải tạo **deviation** (ghi chú + người duyệt) được hiển thị trong báo cáo.
- **Witness (tablet):** danh sách bước theo trạng thái, xem bằng chứng, **xác nhận chứng kiến** từng bước `witnessRequired`, bình luận, tạo punch; không thao tác điều khiển.
- **Quy tắc cổng:** không `Hoàn tất` khi còn bước bắt buộc `notrun`/`fail` chưa có punch; không `Ký` khi còn punch A mở (trừ **waiver** có lý do + vai trò); phiên **bị vô hiệu** (cảnh báo đỏ) nếu cây làm việc lệch baseline đã gắn (9.9).
- **Loop-check/ SAT (EN-13):** từ I/O list + equipment sinh quy trình `loopcheck`: mỗi tín hiệu một dòng (tag, mô tả, loại, range/ đơn vị, thiết bị, vị trí tủ/ module/ kênh, **điểm kiểm** 0/50/100% hoặc ON/OFF, giá trị kỳ vọng ở PLC & HMI, ô kết quả/ đo/ ký). Giao diện **tablet** (lọc theo tủ/ khu vực, đánh dấu hàng loạt có xác nhận, nhập giá trị đo, ảnh đính kèm), in ra XLSX/PDF, dùng cùng engine phiên (kết quả vào DB, lệch bị làm nổi bật để tạo punch).

### 9.9 Baseline và phát hành (EN-17)
- **Tạo baseline:** nhãn + ghi chú; chụp `projectHash` (M3) + **danh sách hash tệp**; **định danh chương trình** (SoftPlc: hash nguồn/IR; PLCSIM/PLC: hash `manifest` của lần export TIA + thông tin CPU/ firmware + **mã chương trình do kỹ sư khai** — VCS không tự đọc được nội dung PLC thật); phiên bản công cụ (VCS, Bridge Agent, PLCSIM/TIA); `packs.lock`; tóm tắt `UNVERIFIED` của `semantics.md`; kết quả cổng hồi quy (xanh bắt buộc nếu bật cổng); tùy chọn tag git.
- **Khóa (`locked`)** sau khi tạo; **so sánh hai baseline** (tệp/ thực thể đổi, tác động tới test/ bước FAT/ HMI/ 3D); phát hiện **dirty** (cây làm việc khác baseline) → banner cảnh báo toàn ứng dụng khi đang trong phiên FAT.
- Mọi kết quả (runs, phiên) mang `baseline_id`.

### 9.10 Punch list
Trường: `id, title, description, severity (A|B|C — cấu hình được), status (open|in-progress|fixed|verified|closed|waived), source {session, step, test, run}, assignee, due, evidence[], history[]`. Luồng: tạo từ bước Fail (hoặc thủ công) → giao → sửa → **retest** (nút tạo bước chạy lại ở phiên delta) → verified → closed; **waiver** cần lý do + vai trò. Bảng lọc/ nhóm/ xuất (XLSX/CSV/PDF), thống kê theo mức/ trạng thái. Lịch sử bất biến.

### 9.11 Báo cáo và gói FAT (EN-05)
- **Loại báo cáo:** Run report (M3 mở rộng), **FAT report** (quy trình + kết quả + chữ ký + punch + baseline + bằng chứng + deviation), SAT/ loop-check report, Coverage, Design review, Consistency, Equivalence, Calibration/ Tuning, Training debrief, Traceability matrix.
- **Mẫu báo cáo (pack `core-reports`, tùy biến bằng pack/ dự án):** logo, số tài liệu/ revision, trang bìa, tiêu đề đầu/cuối, mục bật/tắt, ngôn ngữ vi/en/song ngữ; **không** cho phép script trong mẫu.
- **Định dạng:** HTML tự chứa (tất định), **PDF** (Chromium headless qua Playwright khi có; nếu không có → hướng dẫn in; nút ghi rõ trạng thái), **XLSX** (kết quả, punch, loop-check — `exceljs`), JSON, JUnit.
- **Gói FAT (ZIP):** `report.pdf/html`, `results.json`, `procedure-snapshot.yaml`, `evidence/` (ảnh/ trace/ bảng), `punch.xlsx`, `baseline.json`, `SHA256SUMS`, `README` (cách kiểm); CLI **`vcs package verify <zip>`** tính lại hash và báo mọi sai lệch.
- Khung ký tay trên báo cáo in; chữ ký "lite" hiển thị kèm tuyên bố.

### 9.12 Màn hình (M6.3) — bố cục
**V1 Verify dashboard** (`/verify`): hàng thẻ [Tổng test · Pass rate lần chạy cuối · Thời gian · Baseline hiện tại · Punch mở A/B/C] · khối Coverage (5 gauge) · khối "Chạy nhanh" (Smoke/ Regression/ FAT set/ Chỉ test lỗi) · biểu đồ xu hướng · danh sách việc cần làm (UNBOUND, chưa phủ, test mới chưa chạy). Trạng thái trống: "Chưa có test — Sinh từ C&E / Từ thư viện / Tạo mới".
**V2 Thư viện · V3 Sinh test · V4 Builder · V5 Danh sách test** (bảng: id, tiêu đề, loại, tag, requirement, kết quả gần nhất, flaky, nguồn sinh; hành động: chạy, xem, sửa, thêm vào set) · **V6 Runs & so sánh · V7 Coverage · V8 Sequences** (form + sơ đồ topology) · **V9 Equivalence · V10 Baselines**.
**F1 Quy trình** (danh sách + builder) · **F2 Phiên FAT** · **F3 Witness** · **F4 Punch** · **F5 Loop-check** · **F6 Gói & báo cáo**.
```
F2 — Phiên FAT (engineer)
┌ Thanh: FAT-PLC1 v3 │ Baseline B-007 ✔ │ Tiến độ 41/96 │ ● Đang chạy ─ [Tạm dừng] [Hoàn tất…] ┐
├ Cây quy trình ───────┬ Bước 4.2  Trip giữa chừng (auto, chứng kiến ✔) ───────┬ Ngữ cảnh ───────────┤
│ 1 Phần cứng      ✔  │ Mô tả/ tiêu chí …                                      │ Tag liên quan (live) │
│ 4 Interlock     ◐   │ [▶ Chạy]  Timeline kỳ vọng:  armed ─── ✔ 1.2s ─ deadline│ Mini HMI/Scope       │
│  4.1 C&E     ✔ 20/20│ Kết quả: PASS (run #381)  Deviation: —                  │ Punch liên quan (0)  │
│  4.2 GS-04   ▶      │ Bằng chứng: [Chụp ảnh] [Chụp trace] [Bảng tag]  2 mục   │ Lịch sử bước (2 lần) │
│  4.3 Gate    ○      │ Bình luận ………… [Tạo punch]                            │                      │
└──────────────────────┴────────────────────────────────────────────────────────┴──────────────────────┘
```

### 9.13 Yêu cầu chức năng (M6.3)
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| VF-01 | Thư viện kịch bản + pack lõi + áp dụng theo applicability | P0 |
| VF-02 | Trình sinh test (templates × thiết bị, C&E, sequences, alarms) + preview + dedupe + tất định/`--check` | P0 |
| VF-03 | Scenario builder (timeline + YAML + chạy & xem + từ recording) | P0 |
| VF-04 | Sequence model + 7 mẫu test nhóm | P0 |
| VF-05 | Coverage (7 loại) + ngưỡng + drill-down | P0 |
| VF-06 | Runs (RunStore), so sánh, xu hướng, flaky, cổng hồi quy | P0 |
| VF-07 | Quy trình FAT (builder, import Excel, phiên bản) | P0 |
| VF-08 | Phiên FAT/SAT (vòng đời, thực hiện, bằng chứng, deviation, witness, ký lite) | P0 |
| VF-09 | Baseline (tạo/ khóa/ so sánh/ dirty) | P0 |
| VF-10 | Punch list + waiver + retest + phiên delta | P0 |
| VF-11 | Báo cáo HTML/PDF/XLSX + gói FAT + `package verify` | P0 |
| VF-12 | Loop-check sinh tự động + giao diện tablet | P1 |
| VF-13 | Equivalence runner | P1 |
| VF-14 | Mutation từ UI | P1 |
| VF-15 | Cổng hồi quy CLI/CI (`vcs verify gate`, JUnit) | P0 |

---

## 10. HMI hoàn chỉnh, Alarm và Huấn luyện (M6.4)

### 10.1 Workspace HMI
Danh sách màn hình (lưới thumbnail, nhóm/ cây điều hướng, "dùng ở đâu"), **Designer/Runtime** (M4) trong khung, **quản lý symbol** (xem/ nhập SVG kèm báo cáo sanitizer/ sửa metadata & trạng thái/ xuất), **mẫu màn hình** (từ pack), chế độ **kiosk** cho trainee/ witness (route riêng, ẩn khung), **Operator action log** (mọi ghi từ HMI: vai trò/ thời điểm/ tag/ giá trị → event, dùng cho FAT và chấm điểm).

**Đã làm P6.4.3 (HM-01 + HM-05, docs/STATE.md/§76):** workspace `/p/:p/hmi/screens` (thumbnail, badge màn bắt đầu, symbol dùng, đi-tới-từ, nhãn chưa có đường tới, mẫu trống/tổng quan/động cơ không bịa tag), runtime/designer trong khung, kiosk `?kiosk=1` ẩn khung phụ của trang (chưa khóa trainee khỏi shell — khóa cứng thuộc training), symbol manager `/p/:p/hmi/symbols` (chuẩn + dự án ghi đè chuẩn, dùng-ở-đâu, import SVG qua sanitizer strict từ chối ồn ào `HMI-E005`, sửa metadata/xóa symbol dự án theo etag, không import PNG), operator log `/p/:p/hmi/operator-log` append-only SQLite migration v9 (ghi tag HMI thành công gồm momentary/pulse/release; trainee chỉ ghi không đọc, witness/instructor đọc, engineer đọc + xóa tường minh có lý do/audit; giữ vô hạn tới xóa tường minh). Guardrail Electron giữ nguyên: UI chỉ qua API/WS, API base/token cấu hình được, sidecar server, data dir tách thư mục cài, native ABI, offline/CSP.

### 10.2 Alarm Engine (EN-07) và định nghĩa
```yaml
# alarms/alarms.yaml
classes: { critical: {priority: 1, color: token:fault}, warning: {priority: 3, color: token:warn} }
alarms:
  - { id: ALM_CR01_TEMP_HH, source: "eng(CR01_TT01_PV)", type: highHigh, limit: 95, deadband: 2, onDelay: 5s, class: critical,
      message: { vi: "Nhiệt độ vòng bi CR01 quá cao", en: "CR01 bearing temperature HH" }, ack: required }
  - { id: ALM_FN01_FAULT, source: "FN01_FAULT", type: discrete, onDelay: 0s, class: warning, message: { vi: "Quạt FN01 lỗi", en: "FN01 fault" }, ack: required }
```
- Loại: `high/highHigh/low/lowLow/deviation/rate/discrete/expr`; `deadband`, `onDelay/offDelay`, `class/priority`, `message` i18n, `ack: required|none`, `shelvable` (P1), `suppressWhen` (biểu thức), `ackWriteTag` (tùy chọn ghi xác nhận cho PLC).
- **Máy trạng thái:** `Normal → Active-Unack → Active-Ack → Cleared-Unack → Normal` (+ `Returned` khi ack sau khi xóa). Engine là `SimComponent` ở pha `gateways` (tất định, sim time); phát `alarm.*` events; ghi `alarms_history`; **đọc được bằng biểu thức** (`@ALM:ALM_CR01_TEMP_HH.state`) trong test/ HMI.
- **UI:** `AlarmList` (widget HMI + trang), banner, bảng lịch sử (lọc/ xuất), **cấu hình alarm** (bảng + form + import), thống kê (đếm theo tag/ lớp, **chattering** = chuyển trạng thái > N lần/ 10 phút, **standing alarms** = tồn tại > T) và báo cáo hợp lý hóa alarm (P1).

### 10.3 Trend
Widget `trend`: `pens[] { expr|tag, label, color, axis (auto|fixed min/max|shared), style }`, cửa sổ thời gian (30 s…24 h), chế độ sống/ lịch sử/ ghim, con trỏ, phóng thu, ngưỡng đường (limit lines), xuất CSV/PNG. Dữ liệu từ `HistoryStore` (8.4) qua `GET /api/v1/history` (downsample theo `maxPoints`); popup trend từ faceplate. Ngân sách: 8 pen × 1 giờ @ 1 s mượt (≥ 30 FPS).
**Đã làm P6.4.4 (HM-03, docs/STATE.md/§77):** widget `trend` trong màn hình (pen tag vẽ từ history API poll 2 s, pen biểu thức chỉ giá trị live trong legend — không bịa đường cong lịch sử) + màn `/p/:p/hmi/trends` live/lịch sử/ghim, cửa sổ 30 s…24 h, chọn epoch, downsample LTTB/min-max, con trỏ step-fill, limit lines nhãn chữ, sửa pen/retention engineer (`editDefinitions`, định nghĩa `hmi/trends.json` etag atomic), xuất CSV (step-fill, chống formula injection, trần 50.000 hàng)/PNG chỉ engineer/witness/instructor (`exportTrend`), xóa lịch sử chỉ engineer (`deleteHistory`). Popup trend từ faceplate thuộc P6.4.5.

### 10.4 Faceplate
Màn hình loại `faceplate` có **tham số** `equipment`; bộ lõi (pack `core-hmi`): `motor`, `motor_vfd`, `valve_onoff`, `valve_ctrl`, `analog` (PV, đơn vị, giới hạn alarm, mini trend), `pid` (PV/SP/OUT, Auto/Man, tham số, mini trend), `group` (sequence: Start/Stop nhóm, bước hiện tại). Ràng buộc bằng role thiết bị, gồm **role `MEM`** cho lệnh (`hmiStart`, `hmiStop`, `hmiAuto`, `hmiMan`, `hmiReset`, `hmiSetpoint`); thiếu role lệnh → faceplate **chỉ đọc** (nút mờ + lý do). Lệnh nguy hiểm `confirm`. Mở từ click symbol (`onClick: openFaceplate`) hoặc chuột phải trong Watch/3D.
**Đã làm P6.4.5 (HM-04, docs/STATE.md/§78):** template lõi `@vcs/hmi` 7 loại (suy từ model plant/PID tag/group sequence, model lạ `HMI-E009` không đoán), role MEM khai optional trong model (tag M/DB free, không kênh plant, không ghi thay runCmd/openCmd), thiếu MEM/tag sai thì khóa từng lệnh kèm lý do chữ, engineer/trainee ra lệnh + witness/instructor xem, lệnh nguy hiểm confirm hai bước UI + server kiểm `confirm`, lệnh qua WS `tag.write` nguồn `hmi` đối chiếu equipment/command/tag/giá trị/pulse vào journal + operator log + audit, popup mini trend từ history API, trang `/p/:p/hmi/faceplates` + click symbol + chuột phải Watch. Không file `faceplates/` tùy biến/template hãng ở phase này (Q2=A); PLC khách chưa nối MEM thì máy không phản ứng (docs/open-questions.md/OQ-650).

### 10.5 Nền tảng huấn luyện (L3)
**Kịch bản huấn luyện (`training/scenarios/*.yaml`):**
```yaml
id: tr_fan_trip
title: Xử lý trip quạt làm mát
level: basic
start: { snapshot: snap_normal_run }          # hoặc { procedure: startup_normal } (SoftPlc: snapshot; PLCSIM: chạy quy trình khởi động)
timeline:
  - { at: 120s, inject: { equipment: FN01, fault: overload }, instructorNote: "Quạt FN01 trip" }
  - { when: "@ALM:ALM_FN01_FAULT.state == 'active'", after: 10s, source: { equipment: TT01, value: 88 } }
  - { at: 600s, end: true }
objectives: [ "Nhận biết trip và xác nhận alarm", "Chuyển chế độ tay…", "Đưa hệ thống về trạng thái an toàn" ]
scoring:
  - { id: r1, title: "Xác nhận alarm trong 30s", weight: 20, kind: response, when: "alarm:ALM_FN01_FAULT.active", expect: "action:ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: "Giảm tải quạt/ghi theo quy trình", weight: 40, kind: sequence, expect: ["action:setManual(AF01)", "action:stop(AF01)"], within: 120s }
  - { id: r3, title: "Không làm nhiệt độ vượt HH", weight: 30, kind: avoid, expect: "not alarm:ALM_CR01_TEMP_HH.active" }
  - { id: r4, title: "An toàn: không khởi động CR01 khi dầu thấp", weight: 10, critical: true, kind: avoid, expect: "not action:start(CR01) when @PS01.active" }
```
- **Action map (`training/actions.yaml`):** ánh xạ ghi tag/ lệnh HMI → tên hành động có nghĩa (`start(eq)`, `stop(eq)`, `setManual(eq)`, `ackAlarm(id)`, `setSetpoint(eq,value)`…) để chấm điểm độc lập với tên tag.
- **Instructor station** (`/train/instructor/:session`): điều khiển phiên (Bắt đầu/ Tạm dừng/ **Freeze**/ Tiếp tục/ Dừng; tốc độ), timeline kịch bản (sự kiện sắp tới: **kích ngay/ hoãn/ bỏ qua**), **kích lỗi thủ công** & đổi setpoint/ source, gửi **tin nhắn** cho trainee, **checkpoint/ khôi phục** (SoftPlc), **gương HMI** của trainee (chỉ xem), bảng **điểm trực tiếp** (trạng thái từng rule, thời gian phản ứng), ghi chú.
- **Trainee** (`/train/trainee/:session`): HMI runtime kiosk + khung tin nhắn; không có menu kỹ thuật; hành động được ghi lại.
- **Ghi phiên:** event + trace + hành động + alarm → `recordings`; **phát lại** có thanh thời gian; **Debrief report** (timeline, alarm, hành động vs kỳ vọng, điểm từng rule, rule `critical` vi phạm, nhận xét giảng viên) HTML/PDF.
- **Ràng buộc:** điểm công bằng cần engine tất định (SoftPlc/lockstep); với PLCSIM realtime dùng cửa sổ thời gian + dung sai và hiển thị cảnh báo; **mô hình quá trình phải được kỹ sư quá trình duyệt trước khi dùng huấn luyện** (cờ `modelApproved` trong pack/ dự án; chưa duyệt → banner "Chưa được phê duyệt cho huấn luyện").
- Pack `core-training`: vài kịch bản tổng quát (motor trip, quạt trip, alarm analog cao) để demo; kịch bản cooler ở M9.
**Đã làm P6.4.6 (TR-01 + TR-04, docs/STATE.md/§79):** package thuần `@vcs/training` chấm response/sequence/avoid/critical tất định theo sim time (critical vi phạm fail bất kể điểm, khử trùng `eventId` replay không nhân đôi, canonical + hash so replay), schema strict `training/scenarios/*.yaml` + `training/actions.yaml` (tagWrite/ackAlarm/faceplate → action `verb(arg)`, tham chiếu chưa khai `TRN-E002`) + `training/model.yaml` (`modelApproved` kèm approvedBy/approvedAt; chưa duyệt chỉ phiên practice `official=false` ghi rõ không chính thức, official bị 409 `TRN-E005`, duyệt sau không nâng cấp phiên cũ), ghi file etag atomic guard symlink/traversal, kết quả migration v11 `training_sessions`/`training_events` append-only + audit (xóa chỉ engineer + lý do), vai `manageTraining`/`runTraining`/`viewTraining`/`approveTrainingModel`/`deleteTraining` (trainee chỉ phiên/điểm mình, witness xem), API `/api/v1/training/*` + CLI `vcs training validate|score` + panel tối thiểu `/p/:p/training` (banner/kịch bản/tạo phiên/bảng điểm/chi tiết rule/finish/replay). Timeline mới tính due từ sự kiện, chưa tự tiêm lỗi vào sim; instructor/trainee/gương/tin nhắn/debrief (TR-02/TR-03) thuộc P6.4.7; pack `core-training`/kịch bản cooler chưa làm.
**Đã làm P6.4.7 (TR-02 + TR-03, docs/STATE.md/§80):** nguồn sự kiện tin cậy — trainee chỉ tạo sự kiện qua thao tác HMI/faceplate/ack alarm thật, hệ thống tự nối operator log (kèm faceplate equipment/command thật)/journal tap/alarm history vào phiên running theo sim time tương đối mốc `session.start`, khử trùng `eventId`/journal hash nên replay không nhân đôi; trainee ghi sự kiện trực tiếp qua API bị 403 `TRN-E007` kể cả kind thô tagWrite/ackAlarm/faceplate (khai báo không phải thao tác thật, simMs backdate được — gate probe P6.4.7), instructor/engineer ghi hộ/replay vẫn qua API; trainee không tự tạo phiên official, ack trainee chỉ ack đơn trong phiên (bulk ack 403), ingest trước mốc phiên/lúc freeze không tính điểm, finish/checkpoint drain ingest đang bay; snapshot/detail/list/finish/debrief trả trainee rút gọn ẩn expect/forbid/chi tiết critical/canonical/commands/timeline inject + sự kiện tag hệ thống/action người khác. Trạm giảng viên (`instructTraining` engineer/instructor): timeline kích/hoãn/bỏ (trạng thái pending/due/deferred/triggered/skipped), tiêm/xóa lỗi + đặt source vào sim đang chạy qua journal tất định, freeze/unfreeze, tin nhắn, điểm trực tiếp, gương HMI chỉ xem (trạng thái sim/tag/alarm + màn/thao tác gần nhất, trainee 403), mọi lệnh append-only khử trùng `commandId` (trùng khác payload 409 `TRN-E008`, sim từ chối không ghi lệnh ma) + audit; trainee kiosk khóa shell ở training/HMI runtime/screens/alarms/help của dự án phiên, tự mở khi phiên finished/aborted, ack alarm hẹp chỉ trong phiên running của mình (shelve vẫn cấm). Checkpoint = snapshot sim + scenario hash + events hash append-only migration v12, verify tính lại hash, khôi phục tạo phiên nhánh mới liên kết gốc không sửa lịch sử (official mặc định false, tường minh vẫn qua cổng modelApproved); nhận xét giảng viên append-only + audit; debrief HTML tất định từ kết quả đóng dấu + events/commands/messages/comments, verify tính lại điểm/events/payload/html hash (sửa ngoài hệ thống bị phát hiện, `commentsStale` khi có nhận xét mới), trainee nhận bản rút gọn render lại; xóa checkpoint/debrief chỉ engineer + lý do + audit permit. Timeline chưa tự tiêm đúng mốc due khi không ai bấm; gương chưa phải stream pixel; PLCSIM realtime/cooler/lớp thật chưa chạy (docs/open-questions.md/OQ-658…661).

### 10.6 Yêu cầu chức năng (M6.4)
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| HM-01 | Workspace HMI trong khung + quản lý symbol + mẫu màn hình + kiosk | P0 |
| HM-02 | Alarm Engine tất định + UI list/ banner/ history/ config | P0 |
| HM-03 | Trend (live + lịch sử) + HistoryStore | P0 |
| HM-04 | Faceplate bộ lõi + role `MEM` | P0 |
| HM-05 | Operator action log | P0 |
| HM-06 | Thống kê alarm (chattering/ standing) + hợp lý hóa | P1 |
| TR-01 | Kịch bản huấn luyện + action map + scoring engine | P1 |
| TR-02 | Instructor station + Trainee view + gương + tin nhắn | P1 |
| TR-03 | Ghi/ phát lại phiên + debrief report | P1 |
| TR-04 | Cờ `modelApproved` + banner | P1 |

---

## 11. Nền tảng quá trình (L2), Thư viện, Môi trường, Controller (M6.5)

### 11.1 Process Model Kit và DSL (EN-06)
`plant/process.yaml` mô tả **đồ thị khối tất định** chạy trong `PlantEngine` (sau các model thiết bị, theo thứ tự topo), tương tác với thiết bị qua **observable** và **source link**:
```yaml
version: 1
params: { k_bed: 1.2, n: 1.8, tau_p: 4s }
blocks:
  - { id: flow1, type: Expr,  expr: "@FN01.speedPct/100 * q_nom", params: { q_nom: 60 } }       # lưu lượng gió
  - { id: dp1,   type: PowerLawResistance, in: { flow: flow1.out, bed: bed1.out }, params: { k: "$k_bed", n: "$n" } }
  - { id: p1,    type: FirstOrderLag, in: dp1.out, params: { tau: "$tau_p" } }
  - { id: bed1,  type: MassBalance, in: { inflow: "@KILN.dischargeTph", outflow: "@GR1.transportTph" }, params: { capacity: 40, init: 12 } }
outputs:
  - { name: underPressure1, from: p1.out, unit: mbar }
links:                                      # đưa kết quả vào thế giới thiết bị
  - { to: "PT01.source", from: underPressure1, scale: 1, offset: 0 }
```
- **Khối chuẩn (tất định):** `Gain/Bias`, `Sum/Product`, `Saturation`, `RateLimiter`, `FirstOrderLag`, `SecondOrderLag`, `Integrator` (giới hạn/ reset), `Derivative` (lọc), `DeadTime` (ring buffer), `Hysteresis`, `Lookup1D` (nội suy tuyến tính, bảng), `PowerLawResistance` (`Δp = k·Q^n·f(bed)`), `MassBalance` (bin/ lớp vật liệu), `Splitter/Mixer` (lưu lượng), `HeatExchangerEffectiveness` (hiệu suất trao đổi nhiệt đơn giản), `TemperatureMix`, `Switch/Select`, `SeededNoise`, `Expr` (toán học qua `@vcs/expr`, **không** hàm có tác dụng phụ), `StateMachine` (trạng thái/ chuyển/ hành động theo biểu thức).
- **Quy tắc:** bước cố định `stepMs` (tùy chọn `substeps`); **vòng đại số** (không có `DeadTime`/ lag trong vòng) → lỗi `PRC-E010`; đơn vị khai báo và kiểm tra (`unit`); tham số có thể liên kết `calibration`; tất cả trạng thái JSON-serializable (snapshot); không cấp phát trong `step`; `seed` theo (seed, blockId).
- **Equipment Model DSL (data pack):** `equipment-models/*.yaml` khai báo `roles, params (schema), state, observables, faults, presets` và `step` bằng **máy trạng thái + phương trình biểu thức**, cho phép M9 thêm thiết bị cooler (ghi thủy lực, quạt+damper…) **không cần viết mã TS**. Mỗi model DSL **phải** kèm golden timeline (như M2) trong pack; validator chạy chúng khi cài pack.
- **Model Studio (UI):** soạn YAML + **canvas đồ thị** (React Flow, hai chiều), palette khối, bảng tham số (đơn vị), **Probe** (vẽ đầu ra khối khi chạy), **Step-test** (đặt bước đầu vào, xem đáp ứng), phát hiện vòng, tài liệu khối, so sánh phiên bản, nút "Dùng trong dự án".
> **Đã làm P6.5.2 (2026-12-24, docs/STATE.md/§82, EN-06 phần engine/DSL):** package `@vcs/process` chạy thật đủ 23 khối catalog process-kit (topo tất định, vòng đại số `PRC-E010` trừ vòng qua khối trạng thái, đơn vị `PRC-E011`, seed tất định theo (seed, blockId), snapshot JSON, trần DoS `PRC-E006`, YAML an toàn chặn alias/anchor/tag/trùng khóa); `plant/process.yaml` strict + API `/api/v1/process*` + CLI `vcs process validate|run|golden` + UI read-only `/p/:p/model/process` (bảng khối/probe/step-test/biểu đồ, không canvas — Model Studio P6.5.3). Equipment DSL `kind: equipmentModelDsl` trong `equipment-models/*.yaml` (phân biệt file mô tả catalog `kind: equipmentModel` P6.5.1) bắt buộc golden timeline + hash canonical, validator chạy khi cài/bật pack fail là chặn (`PRC-E007`/`PRC-E009`); DSL mẫu `motor_dol_dsl`/`valve_onoff_dsl` ở core-equipment 1.1.0 đối chiếu model code bằng test timeline, chưa thay 9 model plant. **Giới hạn:** chưa `modelApproved` (`PRC-W001` mọi run/UI), engine chưa nối vòng sim chính/PlantEngine, links chưa ghi thiết bị, không dùng FAT/training official; nối sim/modelApproved/hiệu chỉnh là OQ-666/OQ-668, DSL thay plant/consumer miền còn lại OQ-665/OQ-667.
> **Đã làm P6.5.3 (2026-12-24, docs/STATE.md/§83, EN-06 phần Model Studio/shadow/historian):** canvas `/p/:p/model/process` kéo/thả hoặc bấm palette catalog do server cấp, nối cổng kiểm đơn vị ngay khi nối (lệch biết chắc bị từ chối, chưa biết thì server validate khi lưu là chốt cuối `PRC-E010`/`PRC-E011`/finite/DoS), sửa params/Expr/unit có validate, xóa/nhân bản, undo/redo, auto-layout tất định, layout tọa độ lưu optional strict trong `plant/process.yaml`, lưu etag atomic validate-trước-ghi; engineer sửa, instructor/witness chỉ đọc, trainee 403/không menu. **Shadow read-only** khai strict `shadow` + `links` validate đích/đơn vị (`PRC-E012`), nhận input tag/observable, xuất probe/output/trend/alarm/link gợi ý đã scale/offset, chạy transient pha gateways, lỗi/NaN/DoS cô lập `PRC-W004` không sập sim và không vào snapshot; tuyệt đối không ghi ngược thiết bị/tag/journal/DB, nhãn cố định không phải bằng chứng FAT, `PRC-W001`, `modelApproved=false`. **Historian CSV** mapping cột thời gian/input/probe kèm đơn vị, kiểm thời gian tăng nghiêm ngặt/trùng/NaN/trần byte-hàng-cột-ô (`PRC-E013`), replay engine, RMSE/MAE/max lệch/bias, biểu đồ chồng CSV–mô hình, báo cáo HTML/JSON/CSV escape + chống CSV injection; engineer duyệt tay chỉ ghi audit, không tự `modelApproved`, không tự sửa params. **Giới hạn:** historian hiện trường thật X-010 chưa có (fixture tổng hợp chỉ kiểm cơ chế), links ghi thiết bị/tag thật + cổng `modelApproved` vẫn chưa có (OQ-666/OQ-672), calibration tự động khớp params thuộc P6.5.4, shadow plant/cooler/rig thật CHƯA CHẠY (OQ-669/OQ-670).

### 11.2 Hiệu chỉnh mô hình (Calibration, EN-12)
Luồng 5 bước (trang `/model/calibration`): **(1) Dữ liệu:** chọn nguồn `historian-csv` (Data hub), ánh xạ cột → kênh (thời gian, đơn vị, resample về `stepMs`, bù lệch thời gian) · **(2) Kênh:** *vào* (cột → `source: series` của cảm biến/ lệnh thiết bị) và *ra* (cột để so với observable) · **(3) Chạy:** job "replay với chuỗi vào" (không cần PLC thật khi chỉ hiệu chỉnh mô hình, hoặc kèm controller) · **(4) So sánh:** chồng biểu đồ, **chỉ số** RMSE/MAE/sai số lớn nhất/ tương quan/ trễ (cross-correlation), phần dư · **(5) Chỉnh:** tham số (thủ công) hoặc **khớp tham số** (P1): chọn tham số + biên → tối ưu tất định (Nelder–Mead/ lưới, seed cố định) giảm lỗi → xem trước → **Áp dụng** (diff `process.yaml`) + bản ghi `calibrations` (tham số, chỉ số, nguồn dữ liệu, người, ngày). Nhãn **"đã hiệu chỉnh"** hiển thị trên model; ghi chú giới hạn dải điều kiện đã hiệu chỉnh.

### 11.3 Tuning workbench (EN-18)
Trang `/model/tuning`: chọn vòng (PV, SP, OUT, mode, thông số PID), loại thử: **bước setpoint**, **nhiễu tải** (đổi source/ thiết bị), **bước mở vòng (manual)**; chạy trong kịch bản có kiểm soát (job); **chỉ số**: thời gian lên, thời gian xác lập, vọt lố, IAE/ISE, tỉ số suy giảm, chu kỳ dao động; **nhận dạng FOPDT** từ bước mở vòng (bình phương tối thiểu) → **gợi ý** thông số (Lambda/IMC, SIMC) kèm khoảng; so sánh lần chạy trước/ sau; **Áp dụng** (ghi tag tham số nếu ghi được, hoặc xuất bảng thông số) có xác nhận. Luôn hiển thị: *"Gợi ý từ mô hình; phải kiểm chứng tại hiện trường"*.

### 11.4 Thư viện và Pack (EN: packs)
```yaml
# pack.yaml
id: core-scenarios
version: 1.0.0
title: { vi: "Kịch bản lõi", en: "Core scenarios" }
requires: { vcs: ">=6.0", packs: { core-equipment: "^1.0" } }
provides:
  scenarioTemplates: [ scenarios/*.yaml ]
  sequenceTemplates: [ sequences/*.yaml ]
  equipmentModels:   [ equipment-models/*.yaml ]
  processBlocks:     [ process/*.yaml ]
  hmiSymbols: [ symbols/*.json ]  faceplates: [ faceplates/*.json ]  hmiScreens: [ screens/*.json ]
  alarmTemplates: [ alarms/*.yaml ]  trainingScenarios: [ training/*.yaml ]
  reportTemplates: [ reports/*.yaml ]  namingConventions: [ naming/*.yaml ]
  twinBehaviors: [ twin/*.yaml ]  ceTemplates: [ ce/*.yaml ]  importProfiles: [ profiles/*.yaml ]
checksums: { algorithm: sha256, file: SHA256SUMS }
```
- **Chỉ data pack** ở M6 (YAML/JSON/SVG/ảnh/ GLB), **không** mã thực thi; pack mã (TS) chỉ là **built-in** của VCS. Pack của bên thứ ba có mã: P2, cần cơ chế cô lập (ngoài phạm vi).
- Vị trí: built-in (đi kèm ứng dụng) · workspace `libraries/<id>/<version>/` · dự án `packs/`. Ưu tiên: **dự án > workspace > built-in**; trùng id → cảnh báo `PCK-W002`.
- **Library Manager (`/libraries`):** Đã cài/ Có sẵn/ Cập nhật; chi tiết pack (nội dung, phụ thuộc, tài liệu, changelog); **cài từ thư mục/ zip** (kiểm schema, checksums, SVG qua sanitizer, từ chối tệp thực thi); bật/ tắt theo dự án (`packs.lock.yaml` ghim phiên bản); **nâng cấp có phân tích tác động** (thay đổi nào ảnh hưởng thực thể nào của dự án) và diff; **Tạo pack từ dự án** (chọn tài sản → manifest → zip).
- Pack built-in: `core-equipment`, `core-scenarios`, `core-sequences`, `core-hmi`, `core-reports`, `core-training`, `process-kit`.
> **Đã làm P6.5.1 (2026-12-24, docs/STATE.md/§81, LB-01…LB-03):** loader/registry/lock + Library Manager `/p/:p/libraries` (tab Đã cài/Có sẵn, không tab Cập nhật vì không marketplace/tải mạng — nâng cấp upload bản mới có preview diff/impact rồi áp atomic theo previewHash) + CLI `vcs packs list|validate|install|create` + 7 built-in nội dung thật. `packs.lock.yaml` ghim id+version+source+hash(pack.yaml)+hash(SHA256SUMS); trùng id khác nguồn `PCK-W002` + shadowed, nhiều version cùng workspace giữ cho dự án khác ghim; hash lệch `PCK-E007`, mất bản ghim `PCK-W003` không rơi nguồn khác. Từ chối executable/symlink/hardlink/traversal/ADS/tên dành riêng Windows/duplicate/header zip lệch/zip-bomb (trần zip 64 MiB/tổng 256 MiB/file 64 MiB/2000 entry/tỉ lệ nén 100:1), SVG sanitizer strict, GLB/ảnh magic bytes. Quyền: engineer quản trị, witness/instructor xem, trainee chỉ pack đã bật rút gọn. **Chưa PKI** (`PCK-W001`, hash là mỏ neo duy nhất, OQ-662), không gỡ vật lý workspace qua UI (OQ-664), consumer miền chưa đọc nội dung pack thay core + process/equipment DSL engine thuộc P6.5.2 (OQ-665).

### 11.5 Môi trường và quản trị (`/env`, `/settings`)
- **Môi trường:** phiên bản (VCS/ Node/ OS), cổng & gateways (trạng thái, endpoint), **Bridge Agent** (kết nối, phiên bản, token, danh sách instance PLCSIM, nút "Kiểm tra"), phát hiện PLCSIM/TIA (qua agent), **PKI/ chứng chỉ** (Trust/ Reject — M4), giấy phép bên thứ ba, **trình xem log** (tail, mức, tải xuống), **gói chẩn đoán** (ẩn bí mật), dung lượng DB/ artifact + **chính sách giữ** (xóa run cũ không thuộc baseline đã ký), nút "Kiểm tra sức khỏe" (đèn xanh/ vàng/ đỏ theo từng hạng mục kèm hướng dẫn sửa).
- **Cài đặt:** ngôn ngữ, giao diện, đơn vị, múi giờ, phím tắt, **vai trò & token**, thư mục workspace, tùy chọn PDF (Playwright), giới hạn bộ nhớ trace.

### 11.6 Workspace Controller
Cây mã (`plc/**`), **SCL editor** (Monaco: lỗi M1, build), **LAD/FBD viewer** (render mạng từ IR/FlgNet), **overlay trực tuyến** (EN-10: giá trị biến cạnh dòng SCL; tô dòng điện LAD khi đang chạy), **call hierarchy & cross-reference** ("tag dùng ở khối nào"), **import TIA** (wizard M5 + trình xem Compatibility Report), **cấu hình adapter** (SoftPlc/PLCSIM/S7/OPC UA/Modbus bằng form từ schema, nút **Kiểm tra kết nối**), **bảng năng lực** (capabilities từng controller: snapshot, tất định, time-scale), bảng instance PLCSIM (trạng thái/ Run/ Stop/ chế độ thời gian). *Không* gồm debug từng bước/ breakpoint/ soạn thảo nâng cao (M8).

### 11.7 Yêu cầu chức năng (M6.5)
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| LB-01 | Pack manifest + loader (data pack) + registry + ưu tiên/ xung đột | P0 |
| LB-02 | Library Manager UI (cài/ bật tắt/ nâng cấp có tác động/ tạo pack) | P0 |
| LB-03 | Pack built-in (8 pack, gồm core-twin synthetic P6.6.3) | P0 |
| EV-01 | Trang Môi trường + health check + log + gói chẩn đoán | P0 |
| EV-02 | Cài đặt + vai trò/ token | P0 |
| PR-01 | Process Model Kit (khối + engine + snapshot) | P1 |
| PR-02 | Equipment Model DSL + validator + golden trong pack | P1 |
| PR-03 | Model Studio (YAML + canvas + probe + step-test) | P1 |
| PR-04 | Calibration (so sánh + chỉ số) / khớp tham số | P1 / P2 |
| PR-05 | Tuning workbench + FOPDT + gợi ý | P1 |
| CT-01 | Controller workspace (editor, viewer, overlay, xref, import, adapters) | P0 (overlay/ xref P1) |

---

## 12. 3D và Digital Twin (M6.6) — làm sau FAT

> **Đã làm P6.6.1+P6.6.2 (2026-12-24, docs/STATE.md/§84–§85, plan docs/plans/P6.6.1.md + docs/plans/P6.6.2.md, SKILL docs/skills/SKILL-3d-twin.md):** twin read-only `twin/twin.yaml` strict (mapping nằm cùng file này, KHÔNG tạo `twin/mapping.yaml` riêng — ví dụ §12.2 là phác thảo gốc, hợp nhất tên đã chốt ở P6.6.2/OQ-677) + GLB tự chứa validator ngân sách/mã `TWN-xxx`, scene một model tương thích ngược hoặc `scene.models[]` nhiều instance transform strict + pin sha256 từng instance (pack winner đổi lệch pin `TWN-E007`, không phục vụ byte lệch), ngân sách TỔNG toàn scene gồm instance/clone/procedural, mapping editor catalog + gợi ý theo tên chỉ đề xuất + preview + Validate đơn vị/loại + xác nhận tường minh + lưu etag atomic giữ comment (engineer sửa, instructor/witness xem, trainee không catalog/internal), behaviors read-only rotate/valve/tankLevel/alarmBlink tất định từ sim time/tag (xung đột cùng node+property từ chối `TWN-E008`, đầu vào runtime hỏng cô lập `TWN-W004`), API etag + lọc internal node/instance/behavior phía server, Three.js offline chunk lazy (ADR-0016), màu/behavior theo tag WS/alarm, click faceplate, fallback list, instancing/clone đúng instance/quality/dispose, fixture synthetic 2 instance, Help 3 lớp + screenshot headless swiftshader. TD-01 đạt một phần (chưa Draco/meshopt), TD-02 đạt một phần (mapping panel tìm/gợi ý/xác nhận; chưa kéo-thả/gizmo/báo cáo lệch đầy đủ/`mapping.yaml` riêng), TD-03 đạt một phần (rotate/valve≈fill-scale/alarmBlink≈material-blink; chưa translate/scrollTexture/label/hotspot/visibility/animation GLB, rotate tag không tích phân lịch sử), TD-04 đạt hover/click/faceplate/fallback (chưa lệnh chuột phải/đồng bộ chọn/bookmark/isolate/chụp bằng chứng FAT), TD-05/TD-06/TD-07 chưa. Mô hình hiện trường thật X-011 + FPS GPU/tablet/rig thật CHƯA CHẠY (OQ-673/OQ-674); twin không là bằng chứng FAT, không đường ghi tag/lệnh/journal từ twin/mapping/behavior.
>
> **Đã làm tiếp P6.6.3 (2026-12-24, docs/STATE.md/§87, plan docs/plans/P6.6.3.md):** đồng bộ chọn một selection twin↔Watch/faceplate-HMI (chỉ trạng thái xem client từ DTO lọc vai, không API/ghi tag/journal), isolate/ẩn node-instance + show-all, bookmark camera `twin/bookmarks.yaml` engineer ghi etag atomic validate-trước-ghi + audit `twin.bookmarks.write`, bookmark internal/chứa ref internal lọc hẳn phía server cho witness/trainee và bookmark hỏng vai thấp chỉ chẩn đoán chung `TWN-E009`; đo khoảng cách 2 điểm read-only theo `scene.measure.metersPerUnit` (điểm/tỉ lệ NaN/Infinity/vượt trần/≤0 chặn `TWN-E009`); behaviors mở rộng translate/visibility/label/hotspot text thuần (xung đột property `TWN-E008`, runtime hỏng cô lập `TWN-W004`, internal lọc server) đủ 8 loại; rotate tag tích phân piecewise-constant lịch sử mẫu tất định (trước mẫu đầu tốc độ 0 + `TWN-W005`, giữ tốc độ cuối giữa/sau mẫu, đoạn hỏng tốc độ 0 + `TWN-W004`, tổng tích lũy trần 1e12°, replay/scrub/snapshot cùng lịch sử trùng góc; lịch sử quan sát web, journal server đầy đủ khi mở muộn còn mở); pack built-in thứ 8 `core-twin@1.0.0` synthetic 2 GLB hộp đặt tên pin sha256 + scene 2 instance + đủ 8 behaviors + node/behavior internal demo qua validator pack/twin + ngân sách tổng, chưa bật model ref `pack:core-twin/...` bị `TWN-E006` và trainee không thấy pack, tag `SAMPLE_*` phải mapping lại, X-011 chưa có. TD-03 đạt thêm translate/visibility/label/hotspot + rotate tích phân (còn scrollTexture/animation GLB), TD-04 đạt thêm chọn đồng bộ/bookmark/isolate (còn lệnh chuột phải/chụp bằng chứng FAT/gizmo), TD-07 đạt phần đo khoảng cách (còn mặt cắt/particles/schematic), TD-02/TD-05/TD-06 giữ nguyên một phần/chưa. Không gizmo sửa transform; twin/selection/isolate/bookmark/đo/behavior không đường ghi tag/lệnh/journal/operator-log, route bịa 404.

### 12.1 Hợp đồng đầu vào (`docs/3d-pipeline.md`)
Định dạng chuẩn **glTF 2.0/GLB** (đơn vị mét, Y-up); **tên node = mã thiết bị** hoặc theo quy ước `naming.yaml` (ví dụ `CR01_M01/Body`); phân cấp giữ cụm lắp; **bộ phận chuyển động tách node riêng** với **pivot tại tâm khớp**; vật liệu PBR cơ bản; `extras { equipment, tag }` tùy chọn; không yêu cầu đèn/camera; tối đa ~1M tam giác sau đơn giản hóa; hỗ trợ nén Draco/meshopt và quantize. Việc **chuyển đổi** từ E3D/Inventor/Navisworks/Revit sang GLB là pipeline ngoài (đã có hướng ở dự án digital twin); M6 cung cấp **job tối ưu GLB** tùy chọn (P1: dedupe, prune, simplify, quantize, meshopt bằng `@gltf-transform/*`) và **Spike S7** kiểm chuyển đổi một mô hình thật (giữ phân cấp/ tên) sớm.

### 12.2 Mapping 3D ↔ thiết bị/ tag
```yaml
# twin/mapping.yaml
version: 1
model: twin/models/cooler.glb
nodes:
  - { node: "FN01/Impeller", equipment: FN01, behaviors: [ { type: rotate, axis: [0,0,1], rpm: "@FN01.speedPct * 9" } ] }
  - { node: "BC01/Belt",     equipment: BC01, behaviors: [ { type: scrollTexture, axis: u, speed: "@BC01.beltSpeedPct / 100 * 0.4" } ] }
  - { node: "XV01/Stem",     equipment: XV01, behaviors: [ { type: translate, axis: [0,1,0], range: [0, 0.2], value: "@XV01.posPct / 100" } ] }
  - { node: "BIN01/Fill",    equipment: BIN01, behaviors: [ { type: fill, axis: [0,1,0], value: "@BIN01.levelPct / 100" } ] }
  - { node: "CR01/Body",     equipment: CR01, behaviors:
        [ { type: material, states: [ { when: "$CR01.fault", emissive: "token:fault", blink: true }, { when: "@CR01.running", color: "token:run" } ] } ] }
labels: [ { node: "PT01/Tag", text: "@PT01.pv", unit: "bar" } ]
hotspots: [ { node: "CR01/Body", icon: alarm, when: "@ALM:ALM_CR01_TEMP_HH.state != 'normal'" } ]
views: [ { id: overview, camera: { position: [12, 8, 14], target: [0, 2, 0] } } ]
```
- **Hành vi** (`rotate`, `translate`, `fill/scale`, `material` (màu/ emissive/ opacity/ nhấp nháy), `visibility`, `scrollTexture`, `label`, `hotspot`; `particles` P2) dùng **cùng engine biểu thức**; `rotate` tích lũy góc theo thời gian khung hình (mượt) từ tốc độ mẫu mới nhất.
- **Màn mapping** (`/twin/mapping`): cây 3D (trái) ↔ viewport (giữa) ↔ danh sách thiết bị/ hành vi (phải); **tự khớp** theo (1) tên chính xác, (2) mẫu `naming.yaml`, (3) tiền tố phân cấp; **kéo-thả** gán thủ công; **áp hành vi mẫu** theo loại bộ phận từ pack (`twinBehaviors`); chỉnh pivot/ trục bằng gizmo; xem trước animation bằng thanh trượt giá trị giả; **báo cáo lệch** (node không có thiết bị; thiết bị không có node; node trùng).
- **Nhất quán D (3D)** nối vào Data hub (7.3).

### 12.3 Viewer và tương tác
Orbit/ pan/ zoom, **focus thiết bị**, tìm kiếm, **cô lập/ làm mờ phần còn lại**, mặt cắt (P1), đo khoảng cách (P2), **bookmark camera**, **chụp ảnh** (dùng làm bằng chứng FAT), HUD hiệu năng, chế độ **2D inspector dự phòng** khi không có WebGL. Hover → tooltip (tên, trạng thái, tag chính); click → mở **inspector/ faceplate**; chuột phải → lệnh (kiểm quyền/ `confirm`); chọn đồng bộ với Watch/ HMI/ cây thiết bị. Dữ liệu qua topic `tags:` cùng broker (≤ 10 Hz), nội suy hiển thị phía client.
**Ngân sách hiệu năng:** ≥ 30 FPS với ≤ 1M tam giác trên laptop GPU tích hợp; nạp GLB 50 MB ≤ 10 s; ≤ 500 draw call (instancing/ merge tĩnh); frustum culling; không rò bộ nhớ khi chuyển dự án (dispose geometry/ texture — có test).

### 12.4 Yêu cầu chức năng (M6.6)
| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| TD-01 | Nạp GLB (Draco/meshopt), cây node, viewer cơ bản + 2D fallback | P0 |
| TD-02 | Mapping UI (tự khớp, kéo-thả, báo cáo lệch) + `mapping.yaml` | P0 |
| TD-03 | Hành vi: rotate, translate, fill, material, visibility, scrollTexture, label, hotspot | P0 |
| TD-04 | Tương tác (hover/ click/ lệnh/ chọn đồng bộ/ bookmark/ isolate/ chụp ảnh) | P0 |
| TD-05 | Nhất quán 3D↔thiết bị/ I/O vào Data hub | P1 |
| TD-06 | Job tối ưu GLB | P1 |
| TD-07 | Mặt cắt, đo, particles, 3D schematic tự sinh từ topology | P2 |

---

## 13. Hoàn thiện engine (M6-E) — bảng tổng hợp
| ID | Nội dung | Mục | Sub-milestone |
|---|---|---|---|
| EN-01 | `PID_SIM` trong SoftPlc | 8.5 | M6.2 |
| EN-02 | Sequence model + test nhóm | 9.4 | M6.3 |
| EN-03 | Coverage engine | 9.5 | M6.3 |
| EN-04 | `InputJournal` + Record/Replay | 8.3 | M6.2 |
| EN-05 | Báo cáo PDF/XLSX + gói FAT + `package verify` | 9.11 | M6.3 |
| EN-06 | Process Model Kit + Equipment Model DSL | 11.1 | M6.5 |
| EN-07 | Alarm Engine (tất định) | 10.2 | M6.4 |
| EN-08 | TraceStore + HistoryStore | 8.4 | M6.2 |
| EN-09 | Equivalence runner | 9.7 | M6.3 |
| EN-10 | Overlay trực tuyến SCL/LAD | 11.6 | M6.5 |
| EN-11 | Training engine (kịch bản/ action map/ chấm điểm/ ghi phiên) | 10.5 | M6.4 |
| EN-12 | Calibration | 11.2 | M6.5 |
| EN-13 | Loop-check generator | 9.8 | M6.3 |
| EN-14 | Importers motor/instrument/SCADA/historian | 7.1, 11.2 | M6.1/6.5 |
| EN-15 | C&E/ sequence design review | 7.5 | M6.1 |
| EN-16 | Reference graph + refactor | 7.4 | M6.1 |
| EN-17 | Baseline + audit | 9.9 | M6.3 |
| EN-18 | Tuning analytics (FOPDT) | 11.3 | M6.5 |
Quy tắc chung: mọi EN là **thư viện thuần + job/ API mỏng**, có CLI tương ứng (parity), test tự tính tay, mã chẩn đoán đăng ký catalog.

---

## 14. Bề mặt API (tóm tắt; schema zod dùng chung ở `@vcs/schemas/api`)
**REST `/api/v1`:** `workspace` (GET/POST projects, open/close, export/import) · `files` (GET/PUT/DELETE kèm `If-Match`, `POST rename`) · `jobs` (GET/ cancel) · `runs` (list/ detail/ compare/ artifacts) · `verify` (templates, generate/preview, sets, coverage, gate) · `fat` (procedures, sessions, results, evidence upload, signatures, deviations, punch) · `baselines` · `reports` (build/ download/ package) · `history` (tag history query downsample + export CSV + delete tường minh) · `hmi/trends` (định nghĩa trend/retention GET/PUT etag) · `alarms` (defs, history, ack) · `hmi` (workspace, symbols/:id, symbols/import, operator-log + export/delete) · `training` (snapshot model/actions/scenarios rút gọn cho trainee, PUT scenarios/actions/model etag, sessions create/list/detail/events/finish/abort/replay/delete — P6.4.6; kiosk, sessions/:id/instructor|mirror|checkpoints|comments|debrief(+verify), checkpoints/:id/restore|verify|delete, debriefs/:id/delete — P6.4.7) · `process` (graphs, probes, calibrations, tuning) · `packs` · `twin` (mapping, models, optimize) · `refs` (where-used, impact, rename preview/apply) · `consistency` · `design-review` · `env` (health, logs, diag bundle) · `audit`.
**WS topics (mục 3.3):** `sim`, `tags:*`, `alarms`, `jobs`, `run:<id>`, `fat:<id>`, `training:<id>`, `files`, `problems`, `comms`, `history:<sub>`.
Mọi endpoint kiểm **vai trò** (mục 3.4), `Origin`, giới hạn kích thước; lỗi trả `Diagnostic`; thay đổi ghi `audit_log`.

---

## 15. Chiến lược test và đường vàng (golden paths)

### 15.1 Lớp test
| Lớp | Nội dung | Công cụ |
|---|---|---|
| Thuần | analysis (DR/consistency/ref graph), generators, coverage, scoring, PID (đáp ứng bước tính tay), process blocks (golden), alarm FSM, procedure/ session FSM, baseline hash, package verify | Vitest + fast-check |
| Tích hợp server | RunStore (migration, bất biến), JobService (hủy/ tiến độ), FileService (etag, traversal), AuthLite (ma trận quyền), WS v2 (topic/seq/resync), ProjectSession.close (không rò) | Vitest + SQLite tạm |
| UI | component (DataTable, ExprInput, TimelineEditor, faceplate...), reducer/ store | Vitest + Testing Library |
| **E2E golden paths** | GP1–GP10 | Playwright (kèm **ảnh chụp từng bước** → `docs/acceptance/M6/`), axe-core |
| Hiệu năng | ngân sách UI/ trace/ 3D | Playwright trace + bench |
| Parity | mọi lệnh CLI/ API có màn hình UI (hoặc ngoại lệ ghi rõ) | `scripts/check-parity.mjs` |
| i18n | không thiếu khóa vi/en | script CI |
| Hồi quy tất định | `TraceHasher` các dự án mẫu không đổi qua M6 | Vitest |

### 15.2 Đường vàng (bắt buộc, mỗi cái là một e2e)
- **GP1 — Từ I/O list đến báo cáo FAT:** tạo dự án (wizard) → nạp I/O list + C&E → gán thiết bị (suggest) → controller SoftPlc + logic mẫu → chạy thử → sinh test (C&E + mẫu + sequence) → chạy regression gate → tạo baseline → tạo quy trình FAT từ tập `fat` → thực hiện phiên (auto + thủ công + 1 punch + retest) → ký → xuất **gói FAT** → `package verify` đạt.
- **GP2 — Hồi quy sau đổi logic:** sửa logic → chạy gate → so sánh run → phát hiện lỗi → sửa → baseline mới → so sánh baseline.
- **GP3 — Witness (tablet):** đăng nhập vai trò witness → xem phiên → xác nhận chứng kiến → tạo punch → ký (không sửa được gì khác).
- **GP4 — SAT loop-check:** sinh loop-check từ I/O list → thực hiện trên viewport tablet → lệch → punch → báo cáo.
- **GP5 — HMI vận hành:** thiết kế màn hình + faceplate + trend + alarm → runtime → kích lỗi → alarm list/ ack → trend lịch sử.
- **GP6 — Huấn luyện:** instructor tạo phiên từ kịch bản → trainee thao tác → alarm/ lỗi → chấm điểm → debrief.
- **GP7 — Mô hình quá trình:** nạp historian CSV → so sánh → hiệu chỉnh → tuning workbench (bước setpoint) → áp dụng thông số.
- **GP8 — Equivalence:** ghi recording → chạy trên controller A và B (open-loop) → báo cáo khác biệt.
- **GP9 — Thư viện:** cài pack mẫu → áp template vào dự án → nâng cấp pack có phân tích tác động.
- **GP10 — 3D:** nạp GLB mẫu → mapping tự khớp + chỉnh → chạy → quan sát animation + click lệnh → chụp ảnh làm bằng chứng FAT.
Mỗi GP có kịch bản `e2e/golden/gpN.spec.ts`, dữ liệu mẫu (`examples/`), và **tiêu chí đạt định lượng** (ví dụ GP1 ≤ 15 phút thao tác trên dự án mẫu `crusher-sequence`, mọi bước hoàn tất không cần CLI).

### 15.3 Bằng chứng cho chủ sản phẩm
Mỗi G{n} nộp `docs/acceptance/M6/G{n}.md` + thư mục ảnh/ video ngắn của e2e; chủ sản phẩm có thể duyệt UI **mà không cần cài chạy**.

---

## 16. Ngân sách chất lượng
| Hạng mục | Ngưỡng |
|---|---|
| JS khởi tạo (shell) | ≤ 350 KB gzip; Monaco/ three/ uPlot/ React Flow **nạp lười** |
| Chuyển route | ≤ 300 ms (đã cache), mọi màn hình có skeleton |
| Bảng lớn | ≥ 20 000 dòng cuộn mượt; lọc ≤ 100 ms |
| Scope/ Trend | 8 tín hiệu × 10 phút @ 10 Hz ≥ 30 FPS; truy vấn lịch sử 1 h ≤ 300 ms |
| Alarm | 1 000 alarm định nghĩa, đánh giá/ bước ≤ 0.2 ms |
| Job | tiến độ cập nhật ≥ 1 Hz; hủy hiệu lực ≤ 2 s |
| Run DB | 1 000 test × 50 runs: truy vấn danh sách ≤ 200 ms |
| 3D | mục 12.3 |
| a11y | axe-core 0 lỗi nghiêm trọng/ nghiêm ở mọi trang e2e; thao tác bàn phím đầy đủ cho FAT session |
| i18n | 0 khóa thiếu vi/en |
| Tải/ bộ nhớ | không tăng > 50 MB heap sau 1 giờ chạy mô phỏng + UI mở (kiểm rò) |

---

## 17. Mã chẩn đoán mới (đăng ký `DiagnosticCatalog`)
`WA-*` ứng dụng/ khung · `PJ-*` dự án/ workspace · `JOB-*` · `STO-*` (DB/artifact) · `AUTH-*` · `CON-*` nhất quán (CON-E001 địa chỉ lệch, CON-E002 kiểu lệch, CON-W003 mô tả lệch, CON-W004 range lệch…) · `DR-001…012` design review · `REF-*` tham chiếu (REF-E001 treo) · `RUN-*`/`REC-*`/`RPL-*` (REC-E001 thiếu nguồn đầu vào, RPL-W002 controller không tất định) · `VF-*` kịch bản/ sinh/ coverage · `SEQ-*` · `FAT-*` (FAT-E001 baseline dirty, FAT-E002 gate chưa đạt, FAT-W003 deviation) · `PUN-*` · `BAS-*` · `EQV-*` · `PCK-*` (PCK-E001 schema, PCK-E002 checksum, PCK-W002 trùng id) · `PRC-*` (PRC-E010 vòng đại số, PRC-E011 thiếu đơn vị) · `CAL-*` · `ALM-*` · `HMI-*` (HMI-E007 workspace/symbol/operator-log, HMI-E008 trend/history, HMI-E009 faceplate/MEM/confirm) · `TRN-*` (TRN-E001 schema strict, TRN-E002 tham chiếu/trùng, TRN-E003 phiên/quyền phiên, TRN-E004 sự kiện/action map, TRN-E005 modelApproved, TRN-E006 etag/đường dẫn, TRN-E007 trainee ghi sự kiện trực tiếp qua API, TRN-E008 lệnh instructor/sim, TRN-E009 checkpoint/debrief hash/xóa) · `TWN-*` (TWN-W001 node không thiết bị, TWN-W002 thiết bị không node, TWN-E003 GLB lỗi). Thông báo luôn nêu đối tượng, vị trí, **hướng sửa**.

---

## 18. Kế hoạch triển khai, thứ tự (FAT trước, 3D sau)

| Sub | Nội dung | Ước tính | Nghiệm thu riêng |
|---|---|---|---|
| **M6.0** Nền | Audit UI + parity; store/jobs/files/auth/protocol v2; workspace/project lifecycle; **shell + module registry + design system**; Problems/ tìm kiếm | 3–4 tuần | khung chạy, tạo/ mở/ chuyển dự án, các trang cũ nằm trong khung |
| **M6.1** Data hub | Reference graph + rename; nguồn + diff/ tác động; nhất quán; topology; design review; importers | ~3 tuần | rename an toàn, nhất quán A/B/C, DR chạy trên mẫu |
| **M6.2** Run console | InputJournal/ record-replay; Trace/History; PID_SIM; UI run/ watch/ scope/ fault/ snapshot | ~3 tuần | ghi→phát lại cùng hash; scope đạt ngân sách |
| **M6.3** Verify & FAT | thư viện/ sinh/ builder; sequence; coverage; runs; baseline; FAT/SAT/punch; báo cáo/ gói; loop-check; equivalence | 5–6 tuần | **GP1–GP4, GP8** |
| **M6.4** HMI & Huấn luyện | HMI workspace; alarm; trend; faceplate; training | ~4 tuần | GP5, GP6 |
| **M6.5** Quá trình & Thư viện | packs + Library Manager; process kit + DSL; Model Studio; calibration; tuning; environment; controller workspace | 4–5 tuần | GP7, GP9 |
| **M6.6** 3D | twin schema/ viewer/ mapping/ tương tác/ tối ưu GLB | ~4 tuần | GP10 |
| **M6.7** Tích hợp | e2e GP1–GP10, hiệu năng/ a11y/ i18n, trợ giúp/ onboarding, tài liệu | 2–3 tuần | toàn bộ mục 19 |
**Tổng ước tính 28–32 tuần** nếu làm hết P0+P1 (làm riêng P0 ≈ 18–22 tuần). Ước lượng thô — chốt lại sau M6.0 khi đã có số liệu tốc độ thực tế. Spike song song: **S7** (chuyển đổi 3D), **S8** (PDF bằng Playwright trên máy mục tiêu), **S9** (Excel FAT mẫu của công ty → mapping import).

### Prompt (thứ tự; cổng G{n} do AI nộp gói bằng chứng, tuân kit AUTONOMY)
**M6.0:** P6.0.1 Audit UI + ma trận parity (`docs/acceptance/ui-audit.md`, `docs/parity-matrix.md`, `scripts/check-parity.mjs`) · P6.0.2 `store` (SQLite, migrations, bất biến) + ArtifactStore + JobService + FileService + AuthLite + EventBus + **protocol v2** · P6.0.3 WorkspaceService + ProjectSession (`close()` không rò) + API dự án + `vcs serve <workspace>` · P6.0.4 Shell + module registry + design system + thành phần dùng chung + i18n/a11y nền · P6.0.5 Danh sách dự án/ wizard/ dashboard + Problems + tìm kiếm + audit UI; **đưa Tags, Import, Plant, Communications, HMI, Test Center cũ vào khung** · **G6.0**.
**M6.1:** P6.1.1 Reference graph + Problems aggregation + rename · P6.1.2 Sổ nguồn + diff/ tác động + importers (motor/instrument/SCADA) · P6.1.3 Consistency engine + UI · P6.1.4 Topology + equipment designer trong khung · P6.1.5 Design review (DR-001…012) + UI · **G6.1**.
**M6.2:** P6.2.1 InputJournal + Record/Replay + Trace/HistoryStore · P6.2.2 `PID_SIM` · P6.2.3 Run console: điều khiển/ watch/ scope · P6.2.4 Lỗi & nguồn/ sự kiện/ snapshot/ controller panel · P6.2.5 Recording UI + scrub + chuyển thành test · **G6.2**.
**M6.3:** P6.3.1 Scenario library + template schema + pack `core-scenarios` · P6.3.2 Sequence model + test nhóm + mở rộng bindings · P6.3.3 Generation wizard + dedupe + Coverage · P6.3.4 Scenario builder · P6.3.5 Runs persist/ compare/ trend/ flaky/ gate + Verify dashboard · P6.3.6 Baseline + audit + dirty · P6.3.7 FAT procedures (schema/builder/Excel import) + session engine + punch + evidence · P6.3.8 Session UI (engineer/witness) + deviation + cổng + ký lite · P6.3.9 Reports (templates, PDF, XLSX) + gói FAT + `package verify` · P6.3.10 Loop-check + SAT + giao diện tablet · P6.3.11 Equivalence runner + UI · P6.3.12 Mutation UI · **G6.3** (GP1–GP4, GP8).
**M6.4:** P6.4.1 Alarm engine lõi · P6.4.2 AlarmList/UI alarm · P6.4.3 HMI workspace + symbol manager + operator log · P6.4.4 Trend + history API · P6.4.5 Faceplate + role `MEM` · P6.4.6 Training engine · P6.4.7 Instructor/Trainee UI + recording + debrief · **G6.4**. (Đánh số lại theo cắt của chủ sản phẩm 2026-12-23, đóng docs/open-questions.md/OQ-633 và docs/open-questions.md/OQ-641.)
**M6.5:** P6.5.1 Packs + Library Manager + pack built-in · P6.5.2 Process Kit + Equipment Model DSL + validator · P6.5.3 Model Studio · P6.5.4 Calibration + historian import · P6.5.5 Tuning workbench · P6.5.6 Environment/ Settings/ Roles UI · P6.5.7 Controller workspace · **G6.5**.
**M6.6:** P6.6.0 (song song) Spike S7 · P6.6.1 `twin` schema + viewer + hành vi · P6.6.2 Mapping UI + nhất quán 3D · P6.6.3 Tương tác + chụp bằng chứng + job tối ưu GLB · **G6.6**.
**M6.7:** P6.7.1 e2e GP1–GP10 + ảnh bằng chứng · P6.7.2 Kiểm toán hiệu năng/ a11y/ i18n + sửa · P6.7.3 Trợ giúp trong ứng dụng + onboarding + tài liệu người dùng · **G6.7**.

**Mẫu prompt (ví dụ, P6.3.8):** *"Làm P6.3.8 theo AGENTS.md §9 và AUTONOMY.md. Đọc M6 §9.8–9.10, 9.12 (F2/F3), 3.4. Nhiệm vụ: màn thực hiện phiên FAT (engineer + witness), deviation, cổng hoàn tất/ký, chữ ký lite, chụp bằng chứng. Bất biến: kết quả/ chữ ký chỉ-thêm. Gate: e2e GP1 (đoạn phiên) + GP3; axe 0 lỗi; test cổng (không ký khi còn punch A mở)."*

---

## 19. Tiêu chí nghiệm thu

**Toàn M6 (tất cả phải đạt):**
1. Người dùng đi **trọn GP1–GP10 chỉ bằng UI** (e2e xanh, có ảnh bằng chứng); không bước nào buộc dùng CLI.
2. **Parity:** `scripts/check-parity.mjs` — mọi lệnh CLI/ API công khai có màn hình UI tương ứng hoặc nằm trong danh sách ngoại lệ có lý do.
3. **UI audit** M0–M5 đã đóng: mọi mục UI trong spec cũ có route trong khung hoặc được ghi nhận bỏ có phê duyệt.
4. **Bất biến FAT:** test chứng minh không thể sửa/ xóa kết quả, chữ ký, baseline khóa, audit log (API và DB); phiên bị vô hiệu khi lệch baseline.
5. **Tất định:** `TraceHasher` của `hello-tags`, `motor-interlock`, `crusher-sequence` **không đổi** so với trước M6; record→replay cùng hash; sinh test/ báo cáo tất định từng byte.
6. **Gói FAT** tạo được, `vcs package verify` phát hiện đúng mọi chỉnh sửa cố ý (thử đổi 1 byte ở report/evidence/baseline).
7. Ngân sách mục 16 đạt; axe 0 lỗi nghiêm trọng; i18n vi/en đủ khóa; `ProjectSession.close()` không rò (đo tài nguyên).
8. **Vai trò:** ma trận quyền 3.4 có test; witness/ trainee không thể gọi API thay đổi định nghĩa; bind ngoài loopback không token → từ chối khởi động.
9. Pack: cài/ nâng cấp/ gỡ có phân tích tác động; pack có SVG/ tệp thực thi độc hại bị từ chối.
10. Mọi mã `DiagnosticCatalog` mới có test; `review:cheats` sạch; không `any` ngoài ranh giới; M0–M5 không hồi quy.

**Theo sub-milestone** (ghi ở mục 18 cột "Nghiệm thu riêng"; chi tiết: số test tối thiểu ≥ 30 mỗi gói thuần, e2e tương ứng GP, bench đạt ngân sách, `docs/acceptance/M6/G{n}.md`).
**Đặc biệt M6.3 (FAT-first):** thời gian dựng bộ test + quy trình FAT cho dự án mẫu từ I/O list + C&E ≤ 1 giờ thao tác; coverage dashboard khớp phép tính tay trên dự án mẫu; mọi bước `auto` của phiên FAT tái hiện đúng kết quả run đã lưu.

---

## 20. Quyết định mặc định
| Chủ đề | Quyết định |
|---|---|
| Lưu trữ kết quả | SQLite per project + artifact content-addressed; định nghĩa ở file/git |
| Bất biến | kết quả FAT/ chữ ký/ baseline khóa/ audit: chỉ thêm |
| Chữ ký | "lite" (tên/ vai trò/ thời điểm/ tuyên bố), khung ký tay trên báo cáo |
| Phân loại punch | A/B/C (cấu hình được) |
| Vai trò | 4 vai trò, token băm; localhost không token = engineer |
| Giao thức | WS v2 + REST `/api/v1`; v1 bỏ sau một bản |
| Mô phỏng | một dự án mở mỗi tiến trình |
| Pack | chỉ data pack ngoài built-in |
| PDF | Chromium headless qua Playwright nếu có; nếu không → in từ trình duyệt |
| Model quá trình | đồ thị khối tất định + DSL; cần cờ `modelApproved` cho huấn luyện |
| Equivalence | open-loop replay là mặc định |
| 3D | glTF/GLB + three.js; chuyển đổi nguồn là pipeline ngoài |
| PID | `PID_SIM` đơn giản hóa; PLCSIM/PLC dùng PID thật |
| Thời gian | không dùng wall clock trong logic tất định (alarm/ scoring/ process) |
| Thứ tự làm | FAT trước, HMI/ huấn luyện/ quá trình sau, 3D cuối |

---

## 21. Việc của chủ sản phẩm (song song)
1. **Mẫu quy trình/ biểu mẫu FAT thật** (Excel/Word) và **mẫu báo cáo FAT/SAT/loop-check** của công ty (bố cục, tiêu đề, khung ký, đánh số) — quyết định mapping import và mẫu báo cáo.
2. **Chính sách punch/ deviation/ waiver** (phân loại A/B/C của công ty, ai được waive, ai ký).
3. Mẫu **historian CSV** của một vòng điều khiển thật (ẩn danh) để thử calibration/ tuning.
4. **Mô hình 3D mẫu** (nguồn Inventor/E3D/Navisworks hoặc GLB) + quy ước tên thiết bị → spike S7.
5. Mẫu **xuất tag SCADA** (WinCC/ khác) → importer scada-tags.
6. Quyết định **HTTPS/ truy cập LAN** cho tablet witness/ trainee và quản lý token vai trò (liên quan PWA/ bảo mật).
7. Môi trường **PDF** (có được cài Chromium/ Playwright trên máy chạy FAT không) → spike S8.
8. Tiêu chí **chấm điểm huấn luyện** chấp nhận được và người **duyệt mô hình** (`modelApproved`).
9. Yêu cầu giao diện: logo, bảng màu, chuẩn HMI (ISA-101 hay riêng).
10. Duyệt các thay đổi kiến trúc server (nhiều dự án, SQLite, protocol v2) dưới dạng mục S trong OWNER-INBOX.

---

## 22. Cập nhật bộ kit khi bắt đầu M6
- `AMENDMENTS.md` thêm mục **F** (điều chỉnh từ M6 §2); `PROMPTS.md` thêm danh sách P6.x + G6.x; `REVIEW-CHECKLISTS.md` thêm mục M6 (kiểm tay GP1–GP10 bằng ảnh bằng chứng + kiểm bất biến FAT); `SPIKES.md` thêm S7/S8/S9; `OWNER-INBOX.md` thêm X/D/T mới (mẫu FAT, historian CSV, 3D, SCADA tags, HTTPS, PDF, punch policy); `AUTONOMY.md` Tầng C bổ sung "đổi schema DB/ bất biến FAT, thay đổi quyền vai trò".
- Skill mới (viết khi bắt đầu từng phần): `SKILL-fat-and-reporting.md` (thủ tục FAT, bằng chứng, bất biến), `SKILL-process-modeling.md` (khối/ hiệu chỉnh/ tuning), `SKILL-3d-twin.md` (three.js, glTF, mapping, hiệu năng).

---

## Phụ lục A — Bản đồ route
```
/                                   Danh sách dự án
/p/:p/dashboard                     Dashboard + việc cần làm
/p/:p/data/{sources|io|equipment|topology|ce|requirements|consistency|design-review|refs}
/p/:p/model/{equipment|process|studio|calibration|tuning}
/p/:p/controller/{code|viewer|import|adapters|capabilities}
/p/:p/run/{overview|watch|scope|faults|events|recordings|snapshots|controller}
/p/:p/hmi/{screens|designer/:id|runtime/:id|symbols|operator-log|alarms|trends}
/p/:p/verify/{dashboard|library|generate|builder/:id|tests|runs|runs/:id|compare|coverage|sequences|equivalence|baselines}
/p/:p/fat/{procedures|procedures/:id|sessions|sessions/:id|witness/:id|punch|loopcheck|packages}
/p/:p/reports                       Trung tâm báo cáo
/p/:p/libraries                     Library Manager
/p/:p/twin/{viewer|mapping|behaviors}          (M6.6)
/train/{instructor|trainee}/:session            (kiosk)
/env  /settings  /help
```

## Phụ lục B — Lệnh CLI mới (parity với UI)
`vcs workspace list|create|open|export|import` · `vcs data impact|rename|consistency|design-review` · `vcs record start|stop|replay|to-test` · `vcs verify generate|coverage|gate|compare` · `vcs baseline create|compare|show` · `vcs fat procedure import|validate` · `vcs fat session export` · `vcs loopcheck generate` · `vcs package build|verify` · `vcs equivalence run` · `vcs calibrate run` · `vcs tune run` · `vcs training validate|score` · `vcs pack install|list|create|validate` · `vcs twin validate|optimize` · `vcs alarms validate` · `vcs report build`.
