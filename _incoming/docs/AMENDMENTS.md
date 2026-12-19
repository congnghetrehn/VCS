# AMENDMENTS — Sổ đối chiếu chéo giữa các spec

> **Quy tắc:** các spec được viết lần lượt (PRD → M1 → M2 → M3 → M0 → M4 → M5), nên spec sau điều chỉnh spec trước. Ở mỗi điểm dưới đây, **sổ này thắng** nội dung cũ. Khi bắt đầu một milestone, AI đọc mục của milestone đó.
> Cột "Khi nào" = prompt/milestone **áp dụng**. Mục **D** là làm rõ bổ sung và **E** là điểm hở cần quyết định (có đề xuất mặc định).

---

## A. Điều chỉnh từ M0 §2 (áp dụng khi làm M1, M2, M3)

| # | Spec cũ | Điều chỉnh | Khi nào |
|---|---|---|---|
| A1 | M1 §10: `ControllerAdapter.step(): Promise<void>` | `step(): void \| Promise<void>`; **`SoftPlc.step` đồng bộ** (trả `void`). `stepOnce()` ném `SIM-E002` nếu gặp Promise | P1.4 |
| A2 | PRD 8.4: `ControllerAdapter` không có snapshot | Thêm **`snapshot()`/`restore()` bắt buộc** (JSON-serializable) | P1.4 |
| A3 | PRD 8.4: `TagValue` có `bigint` | `boolean \| number \| string` | M0 → mọi milestone |
| A4 | PRD/M2: `write(name, v, {source})` | `write(ref: string \| TagHandle, v, source = 'system')` + API theo handle | P0.3 |
| A5 | PRD 8.4: `SimClock.setTimeScale` | Bỏ; tốc độ thuộc `Pacer` (kernel). Thời gian = số nguyên ms | P0.3–P0.4 |
| A6 | M3 §6.1 vá orchestrator | Hooks `beforeExternals/afterStep`, `snapshotAll/restoreAll/resetAll/stepOnce` **đã có sẵn từ M0** | P3.3 không phải vá |
| A7 | M2 §2: `IoBusImpl` thuộc M2 | **M0 cài** (`TagDbIoBus` + `IoPort`); M2 chỉ dùng | P2.4 |
| A8 | M1: `Diagnostic` tự định nghĩa | Chuẩn ở `@vcs/schemas`; `runtime-iec` import + mở rộng (`RuntimeFault` giữ ở runtime-iec) | P1.3 |
| A9 | PRD 8.2: tag có `plantRef` | Dùng **dạng cuối M2 §4.1**: `equipment` + `role` + `provenance` + `origin` | P0.2 |
| A10 | M1 §11: SoftPlc chạy trong Web Worker | **Mô phỏng chạy trong server Node**, UI qua WebSocket; Worker transport là tùy chọn sau | P1.7 |
| A11 | M3 `testing/exec/pace.ts` | `Pacer` ở `@vcs/kernel`; M3 chỉ tái sử dụng | P3.3–P3.4 |
| A12 | M1/M2: tag I/Q và M/DB lẫn lộn | `TagDB` chỉ I/Q; M/DB ở `TagCatalog` + `ControllerIntrospection` | P1.4, P2.4 |
| A13 | M3 §3.2: tự định nghĩa thời lượng | Dùng `parseDuration` của `@vcs/schemas` | P3.2 |
| A14 | M1–M3: lệnh `vcs …` | Khung `apps/cli` (commander); mỗi lệnh một file `commands/*.ts` | mọi milestone |
| A15 | PRD 7.2 | Thêm `@vcs/project`, `@vcs/test-utils` | P0.1–P0.2 |

## B. Điều chỉnh từ M4 §2 (áp dụng khi làm M4; một phần có thể làm trước ở **P0.8**)

| # | Điều chỉnh | Khi nào | Pre-apply ở P0.8? |
|---|---|---|---|
| B1 | `ProtocolGateway` (PRD 8.4) định nghĩa ở M4 §5.3; pha `gateways` để trống (gateway không đăng ký `SimComponent`) | P4.6 | — |
| B2 | **`orchestrator.applyInbox()`**: chạy lệnh đang chờ tại `clock.nowMs()` rồi `tags.flush()`; cấm gọi trong bước | P4.1 | **Có** |
| B3 | Kernel export **`validateTagValue(type, v)`** và `TagBroker` | P4.1 | `validateTagValue`: **Có**; broker: không |
| B4 | WS dùng `TagBroker`; `tags.snapshot.defs` gồm **mọi tag catalog (I/Q/M/DB)**; thêm `comms.status`, `comms.log`; `sim.state.locked?` (giữ `PROTOCOL_VERSION = 1`, additive) | P4.1/P4.6 | Chỉ phần schema giao thức: Có |
| B5 | Schema dự án: `files.comms` (mặc định `comms/comms.yaml`), `files.hmi` (mặc định `hmi/`) | P4.1 | **Có** |
| B6 | Tách `packages/testing/src/expr` → **`@vcs/expr`** (resolver tiêm vào); `testing` import lại; **test M3 vẫn xanh** | P4.1 | Nếu muốn: có thể tách ngay ở P3.1 |
| B7 | Đồ thị phụ thuộc: `expr → schemas`; `comms → schemas, kernel`; `hmi → schemas, expr`; `apps/web → schemas, expr, hmi` | P4.1 | Cập nhật `.dependency-cruiser.cjs` từ P0.1 |
| B8 | M1 `ControllerIntrospection` **bắt buộc** cho SoftPlc (+ `readMany` tùy chọn, `listSymbols` P1) | P1.4 | Có (xem D3) |
| B9 | `GET /api/project` thêm `equipment: [{id, model, roles}]` | P2.8/P4.7 | — |
| B10 | Lint tất định: `comms`, `apps/*` được dùng thời gian thật; `hmi`, `expr` **không** | P0.1 (cấu hình) | Có |
| B11 | CLI: `vcs serve --no-comms --hmi-readonly`; `vcs comms export` | P4.6 | — |
| B12 | Chạy có gateway/ghi ngoài **không tất định**; test M3 chạy headless, **không bật gateway** | luôn | — |

## C. Điều chỉnh từ M5 §2 (áp dụng khi làm M5; một phần có thể làm trước ở **P0.8**)

| # | Điều chỉnh | Khi nào | Pre-apply ở P0.8? |
|---|---|---|---|
| C1 | `ControllerAdapter.asyncStep?: boolean`; `orchestrator.requiresAsync()`; `SimulationService` dùng `stepOnceAsync` khi cần | P5.1 | **Có** |
| C2 | Địa chỉ tag cho phép **`sym:<đường dẫn symbolic>`** (DB optimized); `TagAddressMap` hiểu `sym:` | P0.2 (regex) / P1.4 / P5.7 | Regex ở schema: **Có** |
| C3 | `compileProject` nhận `plc/import/**/*.xml` (SimaticML) và `*.scl/*.db/*.udt` do TIA sinh | P5.7–P5.8 | — |
| C4 | M3 runner hỗ trợ orchestrator **async** (`runStepsAsync`); `TS-E040` chỉ cho adapter **không tất định**; `capabilities.snapshot=false` → `isolation: baseline` rơi về `reset` + cảnh báo | P5.2 | Thiết kế runner có `runStepsAsync` từ P3.4: nên |
| C5 | M4 §9 "khóa 1×" thay bằng khai báo `timeScale: {min, max, locked}` theo adapter | P5.2 | — |
| C6 | Adapter ngoài cài `ControllerIntrospection` bằng **cache + `watch(refs)`** | P5.2 | — |
| C7 | `s7Servers` trong `comms.yaml`; `GatewayManager` đăng ký `s7-server` | P5.5 | — |
| C8 | Thêm `tools/` (.NET) ngoài workspace pnpm; CI job Windows riêng | P5.3 | — |
| C9 | Vòng `VERIFY` của M1 §14 đóng bằng harness conformance (M5 §10) | P5.9 | — |

---

## D. Làm rõ bổ sung (không đổi hành vi, tránh AI hiểu sai)

| # | Làm rõ |
|---|---|
| D1 | **`faults.advance(T)`** (M2 §5.1 bước 2) là bước đầu của `PlantEngine.step`; orchestrator **không** có pha `faults` riêng (chỉ `plant/controllers/gateways`). |
| D2 | **`plcScanMs` vs `scanPeriodMs`**: `ControllerConfig.scanPeriodMs = def.config.scanPeriodMs ?? simulation.plcScanMs` (M0 §6.6). Mặc định `plcScanMs = stepMs`. Scan chỉ xảy ra khi tích lũy ≥ chu kỳ; ví dụ timeline của M2/M3 dùng `stepMs = plcScanMs = 10` để mọi mốc không mơ hồ. |
| D3 | **`ControllerIntrospection` của SoftPlc** (read/write/force/unforce/listForces/start/stop) được cài **ngay ở P1.4**, vì M3 (`set` vào M/DB), M4 (`TagBroker`) và UI Watch đều cần. |
| D4 | **`post()` khi tạm dừng:** lệnh chờ tới bước kế; khi mô phỏng `PAUSED/IDLE`, `SimulationService` gọi `applyInbox()` để có hiệu lực ngay (M4 §4.2). |
| D5 | **Chủ sở hữu mặc định của tag:** DO/AO → `controller`; DI/AI → `free` cho tới khi **plant** gán thiết bị (`setOwner(h,'plant')` ở M2). Tag chưa gán thiết bị = virtual input. |
| D6 | **Diagnostic codes:** mọi mã mới (PRJ/SIM/TAG/WS/SCL/IO/PL/TS/CE/COM/HMI/BRG/PSA/S7/TIA/SML) đăng ký ở `DiagnosticCatalog`; `docs/diagnostics.md` sinh tự động. |
| D7 | **Đánh số milestone:** PRD §13 gọi M0–M7; các spec chi tiết hiện có **M0–M5** trùng số với PRD. **PRD M6 (clinker cooler lite) và M7+ (Rockwell/ABB, 3D…) chưa có spec** — không làm trước. |
| D8 | **File sinh tự động / không sửa tay:** `tests/generated/**`, `plc/generated/**`, `docs/diagnostics.md`, `docs/equipment/*.md`, JSON màn hình HMI (chỉ designer/API), `bench/results.json`, `reports/**`. |

## E. Điểm hở đã phát hiện — cần quyết định (kèm đề xuất mặc định)

| # | Vấn đề | Đề xuất mặc định | Quyết định tại |
|---|---|---|---|
| E1 | **M3 đọc/ghi tag M/DB:** biểu thức, `set`, `faultTag`/`alarmTag` thường là bit trong DB (không nằm trong TagDB). Spec M3 viết như thể mọi tag đều trong TagDB. | `TestHost` định tuyến: I/Q → TagDB; M/DB → `ControllerIntrospection` (đọc **một lần/bước/tag được tham chiếu**, cache theo bước). Resolver `@vcs/expr` phân biệt tag "nhanh" (I/Q) và "chậm" (M/DB). `set` vào M/DB đi qua `controller.write` ở đầu bước. | P3.1 + P3.3 (**⚠ plan-first**) |
| E2 | **M5: cô lập test với PLCSIM chậm** (reset instance vài–chục giây) | Chấp nhận; cảnh báo thời gian; khuyến nghị suite nhỏ hơn/`isolation: none` có dọn trạng thái | P5.2 |
| E3 | **M4: hiệu năng pull-sampling của node-opcua** (2 000 monitored item) | Chạy bench trước; không đạt → push cho I/Q (M4 §7.4) + ADR | P4.4 |
| E4 | **M5: độ chính xác import logic vs PLCSIM** | Importer `logic` chỉ để chạy Chế độ A; chuẩn vàng là PLCSIM; báo cáo "convertibility" rõ | P5.8 |
| E5 | **`TagValue` Real = double nhưng PLC dùng float32** | `Math.fround` ở **ranh giới** (SoftPlc ghi Q, plant adapter ghi AI, S7/OPC UA encode); test property cho round-trip | P1.4, P2.1 |
| E6 | **UI Worker vs server** (M1 §11) | Server là mặc định (A10); Worker chỉ nếu chủ sản phẩm yêu cầu (M0 §17.4) | P0.6/P1.7 |
| E7 | **Thư mục mẫu `examples/`**: `hello-tags` (M0), `motor-interlock` (M1), `crusher-sequence` (M3) | Giữ cùng tên; mỗi milestone chỉ **thêm**, không đổi hành vi ví dụ cũ (test hồi quy dùng chúng) | mọi milestone |
| E8 | **Dữ liệu thật để tinh chỉnh** (I/O list, C&E, SimaticML, SCADA node id) | AI làm bằng fixture tổng hợp trước; **chủ sản phẩm đưa dữ liệu thật ẩn danh** → chạy lại + chỉnh `naming.yaml`/bindings/synonym | trước P2.7, P3.5, P4.4, P5.7 |

---

## F. Điều chỉnh từ M6 §2 (áp dụng khi làm M6)

| # | Điều chỉnh | Khi nào |
|---|---|---|
| F1 | Server **workspace nhiều dự án** (`WorkspaceService` + `ProjectSession`); `vcs serve <workspace|projectDir>` | P6.0.3 |
| F2 | **WS protocol v2** (topics, `seq`, `resync`, `hello` đàm phán); v1 giữ một bản rồi bỏ | P6.0.2 |
| F3 | **RunStore (SQLite)** + **ArtifactStore** + **JobService** + **FileService (etag)** + **AuthLite (4 vai trò)** + **EventBus**; kết quả test ghi DB (báo cáo file vẫn sinh) | P6.0.2 |
| F4 | Pha `gateways` nay chứa **Alarm Engine** (SimComponent tất định); gateway mạng vẫn không đăng ký component | P6.4.2 |
| F5 | `RoleDef.kind` thêm **`MEM`** (tag M/DB làm giao diện lệnh HMI: `hmiStart/hmiStop/hmiAuto/hmiMan/hmiSetpoint/hmiReset`); optional | P6.4.4 |
| F6 | `plant/process.yaml` = **Process Model Kit** (đồ thị khối tất định) + **Equipment Model DSL** (data pack, kèm golden timeline) | P6.5.2 |
| F7 | Kéo từ P1 vào M6: `PID_SIM` (M1 FR-208), overlay trực tuyến (FR-303), test sequence (M3 FR-505), coverage (FR-507), record/replay (FR-508), PDF/XLSX, HMI trend/alarm/faceplate (M4 P1) | theo bảng M6 §13 |
| F8 | **Baseline** mở rộng `projectHash`/`resultsHash` của M3; kết quả FAT/ chữ ký/ baseline khóa/ audit **chỉ-thêm** (bất biến) | P6.3.6–P6.3.8 |
| F9 | **Một cổng ghi đầu vào duy nhất** (`InputJournal`) trong orchestrator cho mọi nguồn ngoài (HMI/test/gateway/force/fault/source/time) | P6.2.1 |
| F10 | UI cũ (Tags, Import, Plant, Communications, HMI, Test Center) **chuyển vào khung** M6; không giữ trang riêng lẻ | P6.0.5 |
| F11 | Packs: **chỉ data pack** (không mã thực thi) ngoài built-in; ưu tiên dự án > workspace > built-in | P6.5.1 |
| F12 | Lint tất định: `alarms`, `process`, `training`, `analysis` (logic tất định) **không** dùng thời gian/ngẫu nhiên thật; `apps/*`, `store`, `report` (metadata) được phép | P6.0.1 (cấu hình) |

**Làm rõ F-D1:** sim time là nguồn thời gian duy nhất của alarm/ scoring/ process; `wall time` chỉ gắn nhãn hiển thị/ audit. **F-D2:** định nghĩa (YAML/JSON) nằm ở git; kết quả/ bằng chứng ở `.vcs/` (gitignore) và xuất qua **gói FAT/ gói dự án**.
