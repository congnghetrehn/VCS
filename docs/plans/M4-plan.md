# M4 — Truyền thông (OPC UA / Modbus TCP) và HMI cơ bản (PLAN, 2026-12-01)

## Mục lục

  - [Đọc (kiểm chứng bằng code thật, không suy đoán)](#đọc-kiểm-chứng-bằng-code-thật-không-suy-đoán)
  - [Tóm tắt hiểu biết (≤ 8 dòng)](#tóm-tắt-hiểu-biết--8-dòng)
  - [Phạm vi](#phạm-vi)
  - [Thiết kế](#thiết-kế)
  - [Bảng tính tay](#bảng-tính-tay)
  - [Mơ hồ (phân loại)](#mơ-hồ-phân-loại)
  - [Test target + gate](#test-target--gate)
  - [Rủi ro top-3](#rủi-ro-top-3)
  - [File mới/sửa](#file-mớisửa)
  - [OQ mới + tier C còn mở](#oq-mới--tier-c-còn-mở)
  - [Tóm tắt đưa vào STATE.md (≤ 15 dòng)](#tóm-tắt-đưa-vào-statemd--15-dòng)
  - [Phụ lục A — Đề xuất nội dung chi tiết X-005](#phụ-lục-a--đề-xuất-nội-dung-chi-tiết-x-005)
  - [Phụ lục B — Câu hỏi cho anh ngày mai (2026-12-02)](#phụ-lục-b--câu-hỏi-cho-anh-ngày-mai-2026-12-02)

> **Prompt (M4):** "Lập plan M4 (comms/HMI) — plan-first, CHỈ plan, KHÔNG code, KHÔNG PR." (parent, 2026-12-01 23:32 +07 — ngay sau khi anh Tiến đồng ý làm tiếp M4 khi M3 đã xong).
>
> **Bối cảnh:** M0/M1/M2/M3 đã ký; M3 đã lên main (PR #70, merge `4060d6f`, 2026-12-01 23:26 +07). develop head `cb03d31` (merge PR #71 fix Windows). Test 3450/3450 (166 file), e2e 33 passed + 1 skipped. M4 = milestone #5, các phase docs/STATE.md/P4.1–docs/STATE.md/P4.9, nghiệm thu G4. Điều kiện đầu vào của spec M4 (M0–M3 đạt nghiệm thu) đã thỏa. Quy tắc docs/PRD.md/§13 "Không bắt đầu M(n+1) khi M(n) chưa đạt nghiệm thu" — M3 đã ký + lên main nên M4 được bắt đầu. `docs/acceptance/M4.md` CHƯA tồn tại (tạo ở gói nghiệm thu G4, như `docs/acceptance/M3.md` của G3).
> **Branch:** plan này KHÔNG commit, KHÔNG PR — viết ra file `docs/plans/M4-plan.md` trên cây live (untracked) để parent xem rồi mới dispatch. Khi duyệt: nhánh `m4/plan` (worktree riêng, KHÔNG checkout cây live) + PR vào develop theo lệ M3 (PR #53), hoặc parent quyết cách khác.
> **Trạng thái:** ☑ plan → ☐ implement → ☐ gate → ☐ PR → ☐ merge → ☐ ký (ký là tier C, chỉ chủ sản phẩm).
> **Phạm vi:** 9 phase docs/STATE.md/P4.1–docs/STATE.md/P4.9 theo docs/specs/M4-comms-and-hmi-spec.md/§16 (prompt mẫu) + gói nghiệm thu G4 cuối (tương tự G3: `docs/acceptance/M4.md` + 13 tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17).

### Đọc (kiểm chứng bằng code thật, không suy đoán)

- Spec M4 toàn bộ (867 dòng, v0.1 2026-11-21): docs/specs/M4-comms-and-hmi-spec.md/§1–§19 + Phụ lục A/B/C. Trọng tâm: docs/specs/M4-comms-and-hmi-spec.md/§17 (13 tiêu chí nghiệm thu, tất cả phải đạt), docs/specs/M4-comms-and-hmi-spec.md/§13.1 (454 test tối thiểu), docs/specs/M4-comms-and-hmi-spec.md/§14 (hiệu năng bắt buộc), docs/specs/M4-comms-and-hmi-spec.md/§15 (mã `COM-*`/`HMI-*`), docs/specs/M4-comms-and-hmi-spec.md/§16 (kế hoạch 18 ngày + 9 prompt mẫu), docs/specs/M4-comms-and-hmi-spec.md/§18 (quyết định mặc định), docs/specs/M4-comms-and-hmi-spec.md/§19 (8 việc của chủ sản phẩm).
- PRD: docs/PRD.md/§13 M4 (3–4 tuần; nghiệm thu: SCADA/OPC UA client công khai đọc/ghi tag VCS; PLC ngoài giả lập điều khiển plant qua adapter chế độ B), docs/PRD.md/§9 M6/M7 (Comms/HMI theo nghĩa §9 — lưu ý docs/OWNER-INBOX.md/S-001: số §9 không phải số milestone).
- AMENDMENTS: docs/AMENDMENTS.md/B1–B12 (điều chỉnh từ M4 §2; B2/B3-`validateTagValue`/B4-schema/B5/C1/C2 đã pre-apply ở P0.8), docs/AMENDMENTS.md/C5 (M5 thay khóa 1× bằng khai `timeScale: {min, max, locked}` ở P5.2 — P4.1 áp luật M4 trước, ghi rõ điểm đổi ở P5.1), docs/AMENDMENTS.md/D3 (`ControllerIntrospection` đã có từ P1.4), docs/AMENDMENTS.md/D8 (file sinh không sửa tay — gồm JSON màn hình HMI), docs/AMENDMENTS.md/E3 (bench pull-sampling node-opcua 2 000 item trước; không đạt → push I/Q + ADR, ở P4.4), docs/AMENDMENTS.md/E8 (dữ liệu thật ẩn danh — X-005).
- STATE.md: docs/STATE.md/§8 đã có sẵn hàng docs/STATE.md/P4.1–docs/STATE.md/P4.9 + G4 (P4.3/P4.4 ghi "⚠ plan-first", P4.4/P4.7 ghi "cần X-005"); docs/STATE.md/§6 bảng ký (M4 → `docs/acceptance/M4.md`, chưa ký); docs/STATE.md/§15 P0.8 (7 mục: `applyInbox` + `sym:` đã có sẵn, 5 mục code mới; OQ-075…081 đóng; ghi rõ `applyInbox` chưa có chốt "cấm gọi trong bước" → để P4.1, và quy tắc `locked` chưa quyết → để P4.1/P5.1); docs/STATE.md/§36 form plan M3 (mẫu cho file này); rủi ro docs/STATE.md/§5 dòng 385 (hiệu năng OPC UA 2 000 monitored item @100 ms chưa có số liệu — tier B).
- OWNER-INBOX: docs/OWNER-INBOX.md/X-004 (chi tiết, mặc định B, KHÔNG chặn code — chỉ chặn tinh chỉnh + ký G3; đã quyết giữ B 2026-12-01); docs/OWNER-INBOX.md/X-005 (CHỈ có 1 dòng checklist "cần trước P4.4" — CHƯA có mục chi tiết với câu hỏi; plan này đề xuất nội dung chi tiết ở Phụ lục A); docs/OWNER-INBOX.md/X-006/X-007/X-008 (M5, không thuộc M4).
- Code thật (đã kiểm bằng grep/ls trên cây live, develop @ `cf8bef2` — sau PR #67, trước PR #69/#70/#71; các thay đổi sau đó chỉ chạm `testing/src/ce` + `scripts/mutate-scl.ts`, không ảnh hưởng M4):
  - P0.8 ĐÃ CÓ đủ: `validateTagValue` (`packages/kernel/src/tags.ts:111`); `files.comms`/`files.hmi` defaults (`packages/schemas/src/project.ts:71-72`); `comms.status`/`comms.log` (`packages/schemas/src/protocol.ts:257/284`); `asyncStep`/`requiresAsync` (`packages/kernel/src/orchestrator.ts:157-162`); `sym:` ở schema (P0.8). P4.1 KHÔNG làm lại các mục này — chỉ dùng + thêm phần còn thiếu (broker, chốt `applyInbox`, enum `level`, quy tắc `locked`).
  - `packages/expr` CHƯA tồn tại — expr vẫn ở `packages/testing/src/expr/` (`ast/compile/lexer/parser/resolver/functions/index.ts`): tách sang `@vcs/expr` là việc của P4.1 (docs/AMENDMENTS.md/B6).
  - WS hiện dùng TagDB trực tiếp (`apps/server/src/ws.ts`: `tags.snapshot` từ `service.snapshot()`, `tags.delta` từ subscriber `'*'`): P4.1 chuyển sang `TagBroker` (defs gồm cả M/DB).
  - `GET /api/project` ĐÃ có `equipment` (`apps/server/src/routes.ts:28-66`, từ P2.8 theo docs/AMENDMENTS.md/B9): P4.7 giải `$EQ.role` dùng luôn, không cần thêm.
  - `ControllerIntrospection` đã có (`packages/kernel/src/component.ts:59`, `isIntrospectable` `:70`, từ P1.4 theo docs/AMENDMENTS.md/D3): P4.1 dùng luôn cho broker đọc/ghi M/DB. `readMany` CHƯA có (tùy chọn, P1 — không làm ở M4); `listSymbols` CHƯA có (P1 — không làm).
  - `SimulationService.tagWrite` (`apps/server/src/sim-service.ts:645`) + `timeScale` (`:140-253`): CHƯA có khóa 1× khi controller ngoài — P4.3 thêm.
  - Chưa có gì cho M4: `packages/comms`/`packages/hmi` chưa tồn tại; `node-opcua` = 0 trong `pnpm-lock.yaml`; `modbus-serial` = 0; `dompurify@3.4.15` chỉ là transitive (3 dòng trong lockfile); KHÔNG có script/project/CI job `test:integration` (vitest workspace hiện chỉ `vitest.config.ts`); KHÔNG có `docs/scada-integration.md`; `examples/crusher-sequence/` chưa có `comms/`/`hmi/` (chỉ `io/plant/plc/reports/tags/tests/vcs.project.yaml`).
  - `docs/acceptance/M4.md` không tồn tại (đã kiểm cây live + `origin/develop` + `origin/main`): tạo ở G4.

### Tóm tắt hiểu biết (≤ 8 dòng)

1. M4 có 2 mặt: (A) SCADA/HMI thật kết nối vào VCS như PLC thật (OPC UA server + Modbus server qua `TagBroker`); (B) VCS làm plant cho PLC ngoài qua adapter (OPC UA/Modbus client, `step()` đồng bộ + cache + vòng nền, khóa tốc độ 1×).
2. `TagBroker` là lõi chung: hợp nhất đọc/ghi/subscribe I/Q (TagDB) + M/DB (`ControllerIntrospection`); luật ghi cố định docs/specs/M4-comms-and-hmi-spec.md/§4.2 (từ chối tag plant/controller-owned; ghi xếp hàng qua `post`, hiệu lực đầu bước kế hoặc ngay khi tạm dừng).
3. P0.8 đã vá trước 7 giao diện M4/M5 — P4.1 chỉ làm phần còn thiếu: broker, tách `@vcs/expr`, chuyển WS sang broker, chốt `applyInbox`, enum `level`, quy tắc `locked`, deps + ADR, hạ tầng `test:integration`.
4. Modbus tự cài codec/server/client bằng `node:net` (thuần, dễ test); `modbus-serial` chỉ làm bên thứ ba độc lập trong test. OPC UA dùng `node-opcua` (server + client) — dependency lớn, cần ADR + ghim chính xác.
5. OPC UA đọc mặc định pull (getter); bench 2 000 monitored item @100 ms ở P4.4 quyết định có cần fallback push cho I/Q không (docs/AMENDMENTS.md/E3) — đây là rủi ro hiệu năng lớn nhất của M4.
6. HMI nội bộ: schema zod + symbol theo trạng thái + sanitizer allowlist (bắt buộc, có test) + designer (command stack, etag) + runtime (stale khi mất WS, momentary luôn nhả cả phía server).
7. Chế độ B không tất định (ghi ngoài theo đồng hồ thật); test M3 chạy headless, không bật gateway; `snapshot()` của adapter ngoài không khôi phục được PLC thật → M3 baseline/checkpoint báo `TS-E040`.
8. docs/OWNER-INBOX.md/X-005 (SCADA đích + node id thật + chính sách bảo mật) KHÔNG chặn code — chỉ chặn nghiệm thu thật trên SCADA (tiêu chí §17 #2/#3/#4), như docs/OWNER-INBOX.md/X-003 với P2.7 và docs/OWNER-INBOX.md/X-004 với G3.

### Phạm vi

**Làm:**
- 9 phase docs/STATE.md/P4.1–docs/STATE.md/P4.9 theo docs/specs/M4-comms-and-hmi-spec.md/§16 (prompt mẫu) + G4 (bảng dưới).
- Mỗi phase: phạm vi (mục spec), phụ thuộc, test tối thiểu (docs/specs/M4-comms-and-hmi-spec.md/§13.1), gate.
- `docs/acceptance/M4.md` ở G4 (theo mẫu `docs/acceptance/M1.md`/`docs/acceptance/M2.md`/`docs/acceptance/M3.md`).
- `docs/scada-integration.md` ở P4.9 (dàn ý docs/specs/M4-comms-and-hmi-spec.md/Phụ lục C).
- OQ mới cho các mặc định tier B (mục "Mơ hồ"); đề xuất nội dung chi tiết docs/OWNER-INBOX.md/X-005 (Phụ lục A — parent quyết có đưa vào OWNER-INBOX không).

**Không làm (ghi lại, không chạm):**
- P1 docs/specs/M4-comms-and-hmi-spec.md/§1.2: trend (uPlot) + bộ đệm lịch sử, alarm list, faceplate, RBAC (chỉ `--hmi-readonly` làm sẵn ở P0 vì rẻ — theo §1.2 thì `--hmi-readonly` làm ở P4.8; xem D3), `EURange/EngineeringUnits`, xuất NodeSet2 XML, `listSymbols()`, OPC UA methods điều khiển mô phỏng.
- Ngoài phạm vi docs/specs/M4-comms-and-hmi-spec.md/§1.3: S7comm/Snap7, EtherNet/IP (M5+), Modbus RTU/serial, OPC UA PubSub/Alarms&Conditions/Historical Access, Bridge Agent PLCSIM (M5), xác thực/phân quyền người dùng (P2), 3D, đa người dùng đồng thời chỉnh HMI.
- `readMany` (tùy chọn, P1) và `listSymbols` (P1) — broker đọc M/DB từng tag qua `introspection.read`.
- Sửa code layout docs/open-questions.md/OQ-400 (phase riêng, không thuộc M4); sửa docs/open-questions.md/OQ-401/403/404/405 (SCR importer/bundle — phase riêng); sửa docs/open-questions.md/OQ-407/408/409 (SCR M3, đã quyết giữ B, chờ sửa spec sau).
- Hạ ngưỡng docs/specs/M4-comms-and-hmi-spec.md/§14/§17, sửa golden/ngưỡng để xanh, sửa expects để xanh.
- Ký M4, tick R-xxx thay chủ sản phẩm; thử bằng tay với UaExpert/Modbus master/SCADA thật (việc của chủ sản phẩm, docs/specs/M4-comms-and-hmi-spec.md/§19.4 — AI chỉ chuẩn bị checklist + fixture).

### Thiết kế

**Bảng phase (theo docs/specs/M4-comms-and-hmi-spec.md/§16 prompt mẫu — 9 phase + G4; ngày trong spec chỉ để ước lượng):**

| Phase | Phạm vi (spec) | Phụ thuộc | Test tối thiểu (docs/specs/M4-comms-and-hmi-spec.md/§13.1) | Gate |
|---|---|---|---|---|
| docs/STATE.md/P4.1 | Nền (docs/specs/M4-comms-and-hmi-spec.md/§2, §4, §5.3/§5.4): `TagBroker` kernel (§4.1–§4.3) + chốt `applyInbox` (OQ-079) + enum `level` (OQ-077) + quy tắc `locked` M4 (OQ-080); tách `packages/testing/src/expr` → `@vcs/expr` (resolver tiêm vào), `testing` import lại, **test M3 vẫn xanh**; chuyển WS sang broker (defs gồm M/DB, `writable` theo broker); deps `node-opcua` (+ ADR, ghim chính xác) + `dompurify` thành direct dep; hạ tầng `test:integration` (project vitest + script + job CI Linux + Windows); cập nhật `.dependency-cruiser.cjs` (docs/AMENDMENTS.md/B7) | — | ≥ 70 (prompt §16: expr ≥ 20 + broker ≥ 30 + applyInbox/validate ≥ 10 + ~10 WS/broker) | lint/typecheck/depcheck/test/cheats/diagnostics + CI job integration mới xanh |
| docs/STATE.md/P4.2 | Modbus codec + server (docs/specs/M4-comms-and-hmi-spec.md/§6.1–§6.4 + §5.1/§5.2 phần Modbus): codec MBAP/PDU thuần (FC 1,2,3,4,5,6,15,16 + exception), mã hóa kiểu × `byteOrder` (golden), `autoMap` tất định + `map:` ghi đè + `COM-E011`, xuất CSV, server `node:net` (all-or-nothing §6.4, gap, partial, unit id, giới hạn kết nối), `vcs comms export` + `vcs comms lock` (CLI, docs/AMENDMENTS.md/A14) | docs/STATE.md/P4.1 (broker) — phần codec thuần có thể bắt đầu song song với P4.1 | ≥ 130 (codec ≥ 50 + encoding golden ≥ 40 + server ≥ 30 + map Modbus ≥ 10) | gate chuẩn + `test:integration` (kiểm tương thích `modbus-serial` làm client độc lập) |
| docs/STATE.md/P4.3 | Khung adapter ngoài + Modbus adapter (docs/specs/M4-comms-and-hmi-spec.md/§9 + §6.5–§6.6): `ExternalAdapterBase` (`step()` đồng bộ + cache + vòng nền), Modbus client (`modbus/client.ts`) + adapter `external:modbus` (gom khối `gapMax` 4, ghi khi đổi, nối lại + ghi lại toàn bộ, `onDisconnect` hold/zero), khóa `timeScale` 1× trong `SimulationService` (`COM-W020`, `sim.state.locked = true`), `TS-E040` khi M3 chạy với controller ngoài, `fake-plc-modbus.ts` (logic giống `FB_Motor`) | docs/STATE.md/P4.1 (adapter base, khóa tốc độ) + docs/STATE.md/P4.2 (Modbus client) | ≥ 15 (adapter) + 2/4 kịch bản vòng kín Chế độ B (phần Modbus) | gate chuẩn + `test:integration` (vòng kín fake PLC ↔ adapter ↔ plant `motor_dol`, tolerance rộng, `waitFor`) |
| docs/STATE.md/P4.4 | OPC UA server (docs/specs/M4-comms-and-hmi-spec.md/§7): không gian node + sơ đồ `s7-1500`/`vcs` (namespace giữ chỗ, `ns=3` mặc định), ánh xạ kiểu + quyền (§7.2), đọc pull qua broker + subscription, ghi qua broker với bảng StatusCode (§7.4), bảo mật + PKI (§7.3: Basic256Sha256, username, tự sinh chứng chỉ, quy trình Trust), vòng đời (§7.5), thư mục chẩn đoán `Objects/VCS/Simulation`; **bench 2 000 monitored item** (docs/AMENDMENTS.md/E3 — không đạt → push I/Q + ADR) | docs/STATE.md/P4.1 (broker) | ≥ 55 (server ≥ 30 + bảo mật ≥ 10 + node id ≥ 15) | gate chuẩn + `test:integration` + bench (§14) |
| docs/STATE.md/P4.5 | OPC UA client adapter (docs/specs/M4-comms-and-hmi-spec.md/§8 + §9): adapter `external:opcua` (subscription tag Q, ghi theo lô tag I, đọc `DataType`/`AccessLevel` lúc nối, `COM-W010`/`COM-W011`, mất kết nối/đồng bộ lại, `getDiagnostics()`), `fake-plc-opcua.ts` (sơ đồ `s7-1500`, logic `FB_Motor`, quét 10 ms), vòng kín Chế độ B với plant | docs/STATE.md/P4.3 (khung adapter) + docs/STATE.md/P4.4 (sơ đồ node id/mapping) | ≥ 20 (adapter) + 2/4 kịch bản vòng kín Chế độ B (phần OPC UA) | gate chuẩn + `test:integration` (nghiệm thu Chế độ B §17 #6) |
| docs/STATE.md/P4.6 | GatewayManager + Communications UI (docs/specs/M4-comms-and-hmi-spec.md/§5.3/§5.4 + §10): `GatewayManager` (start/stop từng gateway, lỗi 1 gateway không ảnh hưởng gateway khác/mô phỏng), `RingLog` (1 000 mục, verbose ≤ 200 mục/s), REST/WS `comms.*` (§10.1: gateways/mapping/export/log/pki/status), CLI `vcs serve --no-comms`, trang Communications (§10.2: thẻ gateway, tab Mapping/Log/Security) | docs/STATE.md/P4.2 + docs/STATE.md/P4.4 (gateway để quản lý) + docs/STATE.md/P4.3/docs/STATE.md/P4.5 (diagnostics adapter) | ≥ 15 (REST/WS) + e2e §13.3 #1 | gate chuẩn + `test:e2e` |
| docs/STATE.md/P4.7 | HMI nền (docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.5 + §11.8): schema zod màn hình/widget/symbol (`packages/hmi`, thuần), validate mã `HMI-*`, compile binding bằng `@vcs/expr` + resolver (`$EQ.role` giải lúc biên dịch, dùng `equipment` đã có ở `GET /api/project`), symbol states (ưu tiên trên→dưới, `data-show`/`data-fill-state`/`data-level`), **sanitizer allowlist** (mỗi phần tử/thuộc tính cấm ≥ 1 test), thư viện symbol chuẩn (Phụ lục B: motor/motor_vfd/valve_onoff/valve_ctrl/conveyor/silo/fan/pump/tank/instrument/switch), JSON ghi tất định | docs/STATE.md/P4.1 (`@vcs/expr`) — chạy song song được với docs/STATE.md/P4.2–docs/STATE.md/P4.6 | ≥ 60 (hmi) | gate chuẩn |
| docs/STATE.md/P4.8 | HMI runtime + designer (docs/specs/M4-comms-and-hmi-spec.md/§11.4 + §11.6 + §11.7 + §11.9): runtime (store selector, rAF, stale khi mất WS, điều khiển có quyền/confirm/momentary an toàn), designer (command stack ≤ 200, snap, nhóm, panel thuộc tính từ schema, autocomplete, Problems, lưu etag + xung đột, chế độ Test), REST HMI (`hmi-routes.ts`, `412` khi etag lệch, `403` khi `--hmi-readonly`), `vcs serve --hmi-readonly` | docs/STATE.md/P4.7 (schema/symbol) + docs/STATE.md/P4.1 (broker/WS) | ≥ 90 (runtime ≥ 40 + designer ≥ 40 + REST/WS ≥ 10) + e2e §13.3 #3/#4/#5 | gate chuẩn + `test:e2e` |
| docs/STATE.md/P4.9 | Tài liệu + ví dụ + bench (docs/specs/M4-comms-and-hmi-spec.md/§13.4 + Phụ lục C): `docs/scada-integration.md`, `examples/crusher-sequence/comms/comms.yaml` (OPC UA `s7-1500` ns=3 + Modbus) + `hmi/` (màn hình tổng quan: 7 motor, băng tải, silo, đèn, nút Start/Stop/Reset, E-stop) + `docs/` hướng dẫn UaExpert, chạy bench/integration Linux + Windows, đệm | Tất cả các phase trên | e2e §13.3 #2 | gate đầy đủ + bench (§14) + `test:integration` Linux + Windows |
| G4 | Gói nghiệm thu (docs/specs/M4-comms-and-hmi-spec.md/§17): `docs/acceptance/M4.md` (13 tiêu chí) + xác minh demo + vòng kín Chế độ B + kiểm tay UaExpert/Modbus master (chủ sản phẩm, §19.4) + ký (tier C) | Tất cả | 13/13 tiêu chí ĐẠT | gate bản sao sạch đầy đủ + CI xanh |

**Thứ tự + song song:** đường găng docs/STATE.md/P4.1 → docs/STATE.md/P4.2 → docs/STATE.md/P4.3 → docs/STATE.md/P4.5 → G4; nhánh OPC UA docs/STATE.md/P4.1 → docs/STATE.md/P4.4 → docs/STATE.md/P4.5; docs/STATE.md/P4.6 sau docs/STATE.md/P4.2 + docs/STATE.md/P4.4; docs/STATE.md/P4.7 sau docs/STATE.md/P4.1, chạy song song với docs/STATE.md/P4.2–docs/STATE.md/P4.6; docs/STATE.md/P4.8 sau docs/STATE.md/P4.7; docs/STATE.md/P4.9 cuối; G4 cuối cùng. Thời lượng theo spec: 18 ngày công (3–4 tuần, docs/PRD.md/§13 M4).

**Quyết định thiết kế:**
- **D1 — P4.1 KHÔNG làm lại P0.8:** `validateTagValue`, `files.comms/hmi`, protocol additive, `asyncStep`/`requiresAsync`, `sym:` đã có + test xanh — P4.1 chỉ thêm broker, tách expr, chuyển WS, chốt `applyInbox`, enum `level`, quy tắc `locked`. Loại: làm lại 7 mục P0.8 (churn vô ích, rủi ro hồi quy).
- **D2 — Tách `@vcs/expr` ở P4.1 (không tách sớm hơn):** docs/AMENDMENTS.md/B6 ấn định P4.1; M3 đã cố tình không tách (docs/STATE.md/§36 D2). `testing` import lại `@vcs/expr`; HMI dùng chung (docs/specs/M4-comms-and-hmi-spec.md/§11.3). Loại: giữ expr trong `testing` và để HMI import xuyên package (vi phạm docs/AMENDMENTS.md/B7).
- **D3 — `--hmi-readonly` làm ở P4.8 (không phải P1):** spec §1.2 nói "làm sẵn ở P0 vì rẻ" — P0 ở đây là phạm vi P0 của M4, tức P4.8 cài cờ chặn `PUT` (403) + UI báo chỉ đọc; phần RBAC đầy đủ vẫn là P2. Loại: để `--hmi-readonly` sang P2 cùng RBAC (mất một tiêu chí §17 #11 rẻ tiền).
- **D4 — `test:integration` là hạ tầng riêng ngay từ P4.1:** project vitest riêng + script `pnpm test:integration` + job CI Linux + Windows (theo docs/specs/M4-comms-and-hmi-spec.md/§13.2), mặc định TẮT trong `pnpm test`. Loại: nhét test mạng vào suite unit (chậm, flake, vi phạm §13.2).
- **D5 — Bench OPC UA ở P4.4, không đợi G4:** 2 000 monitored item @100 ms đo ngay khi server xong; fallback push I/Q đã đặc tả sẵn ở docs/specs/M4-comms-and-hmi-spec.md/§7.4 nên không cần hỏi lại nếu bench rớt — chỉ ghi ADR. Loại: đo bench cuối M4 (phát hiện muộn, sửa kiến trúc đắt).
- **D6 — Fake PLC viết logic `FB_Motor` bằng JS (không tái dùng SoftPlc):** `fake-plc-opcua.ts`/`fake-plc-modbus.ts` là fixture test độc lập, quét 10 ms theo đồng hồ thật; vòng kín Chế độ B kiểm adapter + plant, không kiểm SoftPlc (SoftPlc đã có M1/M3). Loại: chạy SoftPlc thật làm fake PLC (chậm, rối ranh giới test).

### Bảng tính tay

**Bảng 1 — Nút `momentary` + `TagBroker.write` tính tay (`stepMs = plcScanMs = 10`, sim RUNNING 1×, tag `START_PB` Bool `free`, logic PLC kiểu `FB_Motor`: cạnh lên `START_PB` → `RUN_CMD` latch = 1).** Nguồn: thứ tự bước AGENTS.md/§4 (`beforeExternals` → drain `post()` → plant → controllers → `tags.flush()` → `afterStep` → `clock.advance(dt)`) + docs/specs/M4-comms-and-hmi-spec.md/§4.2 (ghi xếp hàng qua `post`, hiệu lực đầu bước kế hoặc ngay khi tạm dừng) + docs/specs/M4-comms-and-hmi-spec.md/§11.6 (momentary: `pointerdown` → ghi `true`; `pointerup`/`pointercancel`/`pointerleave`/`blur`/mất WS → ghi `false`; server ghi `false` cho mọi tag momentary của kết nối khi WS đóng). Tính lại từng mốc, KHÔNG sao chép spec rồi đối chiếu:

| t (ms) | Tính tay | Khớp spec? |
|---|---|---|
| 10–20 (giữa 2 bước) | `pointerdown` → WS `tag.write START_PB=true` → `broker.write(..., 'hmi')` → validate OK → `post({label:'broker:write START_PB'})` xếp hàng; trả `ok` (đã xếp hàng, chưa hiệu lực) | ✓ (§4.2: phản hồi sau khi xếp hàng) |
| 20 | `beforeExternals`: drain `post()` → `tags.write(START_PB, true)`. Pha plant: `runCmd` vẫn 0 (PLC chưa scan). Scan PLC: latch `START_PB=1`, cạnh lên → `RUN_CMD=1`. `flush` → `RUN_CMD=1` | ✓ (hiệu lực đầu bước kế; độ trễ ≤ 1 bước + RTT ≤ `stepMs` + 20 ms theo §14) |
| 20–30 (giữa 2 bước) | `pointerup` → WS `tag.write START_PB=false` → xếp hàng | ✓ (§11.6) |
| 30 | Drain → `START_PB=0`. Scan PLC: cạnh xuống, `RUN_CMD` giữ 1 (latch bởi `FB_Motor`, không phải mức) | ✓ (giữ trạng thái đúng kiểu latch) |
| **Nhấn nhanh < 1 bước** | `pointerdown` + `pointerup` cùng rơi vào khoảng 10–20 → inbox `[write true, write false]` → drain ở bước 20 theo thứ tự: `true` rồi `false` → `START_PB` cuối 0 → scan PLC ở bước 20 thấy 0, **không có cạnh lên → `RUN_CMD` giữ 0**. Nhấn nhanh có thể **vô hình với PLC** | ⚠ **spec §11.6 KHÔNG nói trường hợp này** — tier B (ghi OQ + test thể hiện hành vi, không thêm min-hold ở P4.8; xem "Mơ hồ" B4) |
| **Mất WS khi đang giữ** | Đang giữ `true` (`START_PB=1`, `RUN_CMD=1`), WS đóng không có `pointerup` → server duyệt danh sách `held` của kết nối → `broker.write(START_PB, false, 'hmi')` → xếp hàng → bước kế `START_PB=0`. Nếu sim PAUSED lúc đóng → `applyIfIdle()` → hiệu lực ngay | ✓ (§11.6: server không giữ trạng thái "đang nhấn" sau khi WS đóng) |
| **Pulse `pulseMs=500`** | `pointerdown` → `true`; timer wall ở server hẹn nhả sau 500 ms → `post` ghi `false` → hiệu lực ở bước kế sau timer (≥ 1 bước, theo §11.6). Nếu sim PAUSED khi timer tới → không có bước kế → tag giữ `true` tới khi resume, TRỪ khi đường nhả dùng `applyIfIdle` | ⚠ **spec không nói pulse khi tạm dừng** — tier B (mặc định: nhả dùng đường `applyIfIdle`, hiệu lực ngay khi tạm dừng; xem B5) |

Điểm mấu chốt chứng minh bằng tính tay: ghi từ HMI/SCADA **không bao giờ tức thì khi đang chạy** — luôn qua 1 bước mô phỏng; và **hai lệnh ghi ngược nhau trong cùng một khoảng giữa-bước sẽ triệt tiêu nhau trước khi PLC kịp thấy**. Golden test của broker + runtime HMI phải tái tạo đúng bảng này (§17 #10).

**Bảng 2 — Ngân sách độ trễ vòng kín Chế độ B (tính tay từ docs/specs/M4-comms-and-hmi-spec.md/§9: trễ = trễ `step` ≤ 1 bước + chu kỳ poll/publish + RTT + quét PLC; KHÔNG bù trễ).** Với `stepMs = plcScanMs = 10`, `pollMs = 50` (Modbus), `publishingIntervalMs = 50` (OPC UA), RTT LAN ~1–5 ms:

| Đường | `step` | poll/publish | RTT | quét PLC | Tổng xấu nhất | Ghi chú |
|---|---|---|---|---|---|---|
| Modbus adapter | ≤ 10 ms | 50 ms | ~5 ms | 10 ms | ~75 ms | Trễ chủ yếu do `pollMs`, không phải `step` |
| OPC UA adapter | ≤ 10 ms | 50 ms | ~5 ms | 10 ms | ~75 ms | Tương tự; `queueSize 10, discardOldest` (§8.2) |
| Ghi SCADA → tag (§14) | ≤ `stepMs` | — | ~5–20 ms | — | ≤ `stepMs` + 20 ms | Khớp ngưỡng §14 |

Hệ quả cho P4.3/P4.5: test vòng kín dùng `waitFor` với timeout rộng (vd ≥ 500 ms), KHÔNG assert thời gian chính xác; báo cáo nêu rõ độ trễ này trong `docs/scada-integration.md` (§19.8: ghi từ SCADA có hiệu lực ở bước kế — chấp nhận được cho FAT hay không là câu hỏi cho anh, xem Phụ lục B).

**Bảng 3 — Test tối thiểu docs/specs/M4-comms-and-hmi-spec.md/§13.1 cộng dồn theo phase.**

| Nhóm (§13.1) | Số tối thiểu | Thuộc phase |
|---|---|---|
| `@vcs/expr` sau tách + resolver HMI | ≥ 20 | docs/STATE.md/P4.1 |
| `TagBroker` | ≥ 30 | docs/STATE.md/P4.1 |
| `applyInbox`, `validateTagValue` (M0 vá) | ≥ 10 | docs/STATE.md/P4.1 |
| WS/broker (thêm theo prompt §16 P4.1 "Test ≥ 70") | ~10 | docs/STATE.md/P4.1 |
| Modbus codec | ≥ 50 | docs/STATE.md/P4.2 |
| Mã hóa kiểu × `byteOrder` (golden) | ≥ 40 | docs/STATE.md/P4.2 |
| Modbus server | ≥ 30 | docs/STATE.md/P4.2 |
| Mapping/node id (phần Modbus) | ≥ 10 | docs/STATE.md/P4.2 |
| Modbus adapter | ≥ 15 | docs/STATE.md/P4.3 |
| Mapping/node id (phần OPC UA) | ≥ 15 | docs/STATE.md/P4.4 |
| OPC UA server | ≥ 30 | docs/STATE.md/P4.4 |
| OPC UA bảo mật | ≥ 10 | docs/STATE.md/P4.4 |
| OPC UA adapter | ≥ 20 | docs/STATE.md/P4.5 |
| Vòng kín Chế độ B (kịch bản) | ≥ 4 | docs/STATE.md/P4.3 (2) + docs/STATE.md/P4.5 (2) |
| `hmi` (schema/validate/symbol/sanitizer) | ≥ 60 | docs/STATE.md/P4.7 |
| HMI runtime (RTL) | ≥ 40 | docs/STATE.md/P4.8 |
| Designer | ≥ 40 | docs/STATE.md/P4.8 |
| REST/WS mới | ≥ 25 | docs/STATE.md/P4.6 (≥ 15) + docs/STATE.md/P4.8 (≥ 10) |
| Playwright e2e | ≥ 5 | docs/STATE.md/P4.6 (#1) + docs/STATE.md/P4.8 (#3/#4/#5) + docs/STATE.md/P4.9 (#2) |
| **Tổng mới** | **≥ 464** (454 theo §13.1 + 10 thêm ở P4.1) | **Mục tiêu: ≥ 3914/3914** (từ nền 3450/3450, 166 file) |

### Mơ hồ (phân loại)

**Tier A (tự quyết — không ghi OQ):** vị trí `TagBroker` ở `packages/kernel/src/broker.ts` (theo §3.1); `GatewayManager`/`RingLog` ở `packages/comms/src/`; `readMany` không làm (P1); thứ tự triển khai trong P4.2 (codec thuần trước, server sau); `addressBase` chỉ ảnh hưởng hiển thị CSV/UI; `gapPolicy`/`readOnlyException` lấy mặc định §5.1 (`zero`/`3`); command stack designer giới hạn 200 (§11.7); JSON màn hình 2 dấu cách + LF + tọa độ ≤ 2 chữ số thập phân (§11.1).

**Tier B (mặc định + ghi OQ, không chặn code):**
| # | Vấn đề | Mặc định đề xuất | Ghi ở |
|---|---|---|---|
| B1 | Chốt "cấm gọi trong bước" cho `applyInbox` (OQ-079 để lại cho P4.1): gọi giữa bước thì ném hay bỏ qua? Spec chỉ nói "cấm" | Ném `SIM-E002` (fail-loud, nhất quán với `stepOnce()` gặp Promise → `SIM-E002`); test: gọi giữa bước → `SIM-E002` | OQ mới, P4.1 |
| B2 | `RingLog.level` thu hẹp thành enum hay giữ `string` (OQ-077 để lại cho P4.1) | Enum `debug \| info \| warn \| error` — nay đã có sender thật duy nhất là server mình, thu hẹp an toàn | OQ mới, P4.1 |
| B3 | Quy tắc `locked = true` M4 vs M5/C5 (OQ-080): P4.1 áp luật nào? | Áp luật M4 (§9: có controller ngoài → `timeScale` = 1, `locked = true`); ghi rõ P5.1 sẽ đổi sang khai `timeScale: {min, max, locked}` theo docs/AMENDMENTS.md/C5 | OQ-080 (mở lại, ghi quyết P4.1), P4.1 |
| B4 | Nhấn `momentary` nhanh hơn 1 bước có thể vô hình với PLC (Bảng 1 — spec §11.6 không nói) | Ghi rõ hành vi + test thể hiện (nhấn < 1 bước → `RUN_CMD` không đổi); KHÔNG thêm min-hold ở P4.8 | OQ mới, P4.8 |
| B5 | Nhả `pulse` khi sim tạm dừng: timer wall tới nhưng không có bước kế (Bảng 1) | Đường nhả dùng `applyIfIdle()` như `broker.write` — hiệu lực ngay khi tạm dừng | OQ mới, P4.8 |
| B6 | `toggle` đọc giá trị hiện tại lúc bấm: 2 lần bấm nhanh cùng đọc 1 giá trị → chỉ đổi 1 lần | Ghi rõ + test 1 lần bấm; không khóa/mutex thêm | OQ mới, P4.8 |
| B7 | `unknownUnit` (§6.4 nêu `ignore\|exception`, mặc định `ignore`) không có trong ví dụ YAML §5.1 | Thêm trường optional `unknownUnit: 'ignore' \| 'exception'`, default `'ignore'` | OQ mới, P4.2 |
| B8 | `Time` → OPC UA `Int32` (ms) ghi `VERIFY` với S7-1500 (§7.2) | Mặc định `Int32` (ms); giữ cờ VERIFY, giải quyết bằng dữ liệu X-005 | OQ mới, P4.4 |
| B9 | `namespaceIndex = 3` + namespace giữ chỗ (§7.1) ghi `VERIFY` với PLC thật | Mặc định `s7-1500`, `namespaceIndex` 3 (theo §18); giữ cờ VERIFY, giải quyết bằng dữ liệu X-005 | OQ mới, P4.4 |
| B10 | Chuẩn HMI `standard: default | isa101` (§11.2): mặc định màn hình mới dùng gì? | Mặc định `default`; `isa101` chỉ khi anh chọn (§19.5) | OQ mới, P4.7 |
| B11 | OPC UA đọc pull vs push (§7.4 + docs/AMENDMENTS.md/E3) | Pull trước, bench ở P4.4; không đạt → push I/Q + ADR (không hỏi lại) | ADR nếu kích hoạt, P4.4 |
| B12 | `GET /api/comms/export/:id.csv` + `vcs comms export` có cần chạy server không? | Không cần chạy server (§2 hàng 11) — export đọc config + catalog từ project đã nạp | P4.2/P4.6 |

**Tier C (chặn — cần chủ sản phẩm; ghi OWNER-INBOX, phần bị chặn dừng lại, phần khác làm tiếp):**
| # | Vấn đề | Cần gì từ anh | Chặn cái gì |
|---|---|---|---|
| C1 | docs/OWNER-INBOX.md/X-005 — SCADA đích + ví dụ node id/tag + chính sách bảo mật (cần trước P4.4) | Trả lời Phụ lục A (8 câu: SCADA nào, giao thức tới PLC thật, file tag/node id thật, policy/mode, chứng chỉ tự ký?, UaExpert/Modbus master thử tay, symbol/chuẩn HMI, giấy phép node-opcua + firewall) | Chặn **nghiệm thu thật** §17 #2/#3/#4 trên SCADA thật — KHÔNG chặn code P4.4 (làm với mặc định `s7-1500`/ns=3/Basic256Sha256 + cờ VERIFY) |
| C2 | Kiểm tay với UaExpert + Modbus master + SCADA thật (§19.4, §13.2) | Anh chạy checklist trong `docs/scada-integration.md` trên mạng FAT/lab tách biệt; báo kết quả | Chặn **ký G4** (tiêu chí §17 #2/#6 cần bằng chứng tay) — KHÔNG chặn code/merge các phase |
| C3 | Bộ symbol chuẩn của công ty + chuẩn HMI (§19.5/§19.6) | Cung cấp/duyệt SVG symbol + bảng màu trạng thái (run/stop/fault/warn) + chốt ISA-101 hay riêng + có cần faceplate/alarm/trend ngay không (đang P1) | Chặn **nội dung cuối** của thư viện symbol P4.7 — KHÔNG chặn code (làm với thư viện chuẩn Phụ lục B; symbol dự án ghi đè được) |
| C4 | SCADA dùng S7 protocol gốc thay vì OPC UA? (§19.1) | Cho biết SCADA đang dùng giao thức gì tới PLC thật | Chặn **phạm vi M5** (cần mục S7comm ở M5 nếu SCADA dùng S7) — KHÔNG chặn M4 |
| C5 | Giấy phép node-opcua + firewall (§19.7) | Anh kiểm tra điều khoản giấy phép thư viện + chính sách mở cổng 4840/1502 trên máy FAT | Chặn **ký G4** nếu giấy phép không cho phép — KHÔNG chặn code (P4.1 ghi license vào ADR) |
| C6 | Ký M4 (G4) | Chỉ anh ký ở docs/STATE.md/§8 sau khi 13/13 tiêu chí §17 đạt | Chặn ký — như mọi milestone |

### Test target + gate

- **Nền:** test 3450/3450 (166 file), e2e 33 passed + 1 skipped (sau M3, main `4060d6f`).
- **Mục tiêu M4:** ≥ 3914 test (≥ 464 mới theo Bảng 3), e2e ≥ 38 passed + 1 skipped (≥ 5 e2e mới §13.3), `test:integration` xanh trên **Linux và Windows** (job CI riêng, §13.2), bench §14 đạt (đặc biệt OPC UA 2 000 monitored item + HMI 500 widget).
- **Gate mỗi phase:** `lint && typecheck && depcheck && test && review:cheats && docs:diagnostics --check` (+ `test:integration` từ P4.2, `test:e2e` ở P4.6/P4.8/P4.9, `bench` ở P4.4/P4.9) — chạy thật trên bản sao sạch, parent gate độc lập trước PR (theo lệ M3). Cùng một gate hỏng 3 lần → dừng, tìm nguyên nhân gốc, đề xuất thu hẹp.
- **G4 (nghiệm thu):** gate bản sao sạch đầy đủ + CI xanh (check + test ubuntu/windows + e2e + integration) + 13/13 tiêu chí docs/specs/M4-comms-and-hmi-spec.md/§17 + kiểm tay của anh (C2) + ký (C6).

### Rủi ro top-3

1. **R1 — node-opcua pull-sampling không đạt §14 (2 000 monitored item @100 ms, CPU ≤ 25% 1 lõi).** Đã ghi ở docs/STATE.md/§5 (rủi ro 4, tier B) + docs/AMENDMENTS.md/E3. Giảm: bench ngay ở P4.4 (D5); fallback push I/Q đã đặc tả (§7.4) + ADR; M/DB vẫn pull. Nếu cả push cũng không đạt → thu hẹp: giảm số monitored item mặc định hoặc nâng `minSamplingIntervalMs` (cần SCR, tier C).
2. **R2 — `node-opcua` là dependency lớn, mới hoàn toàn (0 dòng trong lockfile).** Rủi ro: kích thước cài đặt, tương thích Node 22, CI Windows, giấy phép (C5). Giảm: ghim chính xác + ADR ở P4.1 (theo AGENTS.md §5: dependency lớn cần ADR); gate P4.1 chạy CI Linux + Windows; anh kiểm giấy phép trước G4.
3. **R3 — P4.8 (HMI runtime + designer) là phase lớn nhất (18 ngày trong spec §16, designer 2 ngày + runtime 1 ngày).** Rủi ro tràn phạm vi (xoay widget, faceplate, trend là P1). Giảm: giữ đúng bảng P4.8 (command stack, snap, nhóm, panel schema, etag); mọi tính năng P1 ghi lại, không làm; chia nhỏ commit (runtime trước, designer sau).

### File mới/sửa

**Mới:** `packages/expr/` (tách từ `testing/src/expr`); `packages/comms/src/` (`config/gateway/log/mapping/modbus/* /opcua/* /external/extension.ts`, `test/fixtures/fake-plc-opcua.ts`, `fake-plc-modbus.ts`); `packages/hmi/` (schema/widget/symbol/sanitizer/validate/compile); `apps/server/src/{comms-service, hmi-routes, comms-routes}.ts`; `apps/web/src/features/{communications, hmi-designer, hmi-runtime}/`; `docs/scada-integration.md`; `docs/acceptance/M4.md` (G4); `examples/crusher-sequence/comms/comms.yaml` + `examples/crusher-sequence/hmi/` (P4.9); ADR `docs/adr/NNNN-node-opcua.md` (+ ADR push nếu bench rớt); job CI `test:integration` (`.github/workflows/ci.yml`).

**Sửa:** `packages/kernel/src/broker.ts` (mới, TagBroker) + `orchestrator.ts` (chốt `applyInbox`); `packages/schemas/src/protocol.ts` (enum `level` — thu hẹp từ `string`, P4.1); `packages/schemas/src/project.ts` (không đổi — `files.comms/hmi` đã có); `apps/server/src/ws.ts` (chuyển sang broker) + `sim-service.ts` (khóa `timeScale`, `locked`); `apps/web/src/features/tags` (defs gồm M/DB — theo §2 hàng 4); `.dependency-cruiser.cjs` (B7); `packages/testing/src/expr/*` (chuyển đi, `testing` import lại `@vcs/expr`); `docs/open-questions.md` (OQ mới B1–B10); `docs/STATE.md` (§37 plan M4 — parent ghi sau khi duyệt plan này, ≤ 15 dòng ở mục dưới).

**Không sửa:** golden M0–M3, ngưỡng docs/specs/M4-comms-and-hmi-spec.md/§14/§17, file sinh (`docs/diagnostics.md` chỉ regen, `docs/equipment/*.md`, `tests/generated/**`), ví dụ cũ (`hello-tags`, `motor-interlock` — chỉ thêm `crusher-sequence/comms` + `hmi/`).

### OQ mới + tier C còn mở

- **OQ mới (tier B, B1–B10 ở mục "Mơ hồ"):** 10 OQ mới dự kiến ở P4.1 (B1/B2/B3), P4.2 (B7), P4.4 (B8/B9), P4.7 (B10), P4.8 (B4/B5/B6) — implementer ghi vào `docs/open-questions.md` khi làm tới phase đó, kèm test thể hiện lựa chọn. OQ-080 mở lại ở P4.1 (ghi quyết luật M4).
- **Tier C còn mở (C1–C6 ở mục "Mơ hồ"):** X-005 (C1), kiểm tay SCADA (C2), symbol/chuẩn HMI (C3), S7comm/M5 (C4), giấy phép + firewall (C5), ký M4 (C6). Không có tier C nào chặn code P4.1 — **P4.1 bắt đầu ngay được**.
- **Dữ liệu thật còn thiếu (tổng hợp):** (a) file tag/node id SCADA thật ẩn danh (X-005 → P4.4/G4); (b) bộ symbol + bảng màu công ty (C3 → P4.7/G4); (c) C&E thật (X-004 — đã quyết giữ B, không chặn M4; chỉ liên quan nếu P4.9 muốn đo lại demo trên file thật); (d) SimaticML/TIA (X-006/X-007/X-008 — M5, không thuộc M4).

### Tóm tắt đưa vào STATE.md (≤ 15 dòng)

1. M4 = milestone #5: comms (OPC UA/Modbus server + adapter chế độ B) + HMI (designer/runtime/symbol), 9 phase P4.1–P4.9 + G4 (§16 spec, 18 ngày công).
2. Nền: M3 đã ký + lên main (PR #70, `4060d6f`); test 3450/3450; P0.8 đã vá trước 7 giao diện M4/M5 — P4.1 không làm lại.
3. P4.1 (nền, bắt đầu ngay): TagBroker + tách `@vcs/expr` + WS→broker + chốt `applyInbox` + enum `level` + quy tắc `locked` + deps node-opcua (ADR) + hạ tầng `test:integration`.
4. P4.2 Modbus codec+server → P4.3 khung adapter + Modbus adapter → P4.4 OPC UA server (+ bench 2 000 item) → P4.5 OPC UA adapter → P4.6 GatewayManager + Communications UI.
5. P4.7 HMI nền (song song P4.2–P4.6) → P4.8 runtime + designer → P4.9 docs/scada-integration.md + ví dụ → G4 (13 tiêu chí §17).
6. Đường găng: P4.1 → P4.2 → P4.3 → P4.5 → G4; P4.7 song song sau P4.1.
7. Mục tiêu test: ≥ 3914 (≥ 464 mới, §13.1); e2e ≥ 38+1; integration xanh Linux + Windows.
8. Rủi ro lớn nhất: node-opcua pull-sampling 2 000 item (E3) — bench ở P4.4, fallback push + ADR.
9. Tier C: X-005 (chặn nghiệm thu thật, không chặn code), kiểm tay SCADA (chặn ký G4), symbol/chuẩn HMI (chặn nội dung P4.7), S7comm (chặn phạm vi M5), giấy phép + firewall, ký M4.
10. Tính tay: momentary nhấn < 1 bước có thể vô hình với PLC (tier B, ghi OQ + test); trễ vòng kín Chế độ B ~75 ms xấu nhất.
11. `docs/acceptance/M4.md` chưa tồn tại — tạo ở G4. Plan đầy đủ: `docs/plans/M4-plan.md`.

### Phụ lục A — Đề xuất nội dung chi tiết X-005

(Đề xuất để parent đưa vào docs/OWNER-INBOX.md/X-005 — hiện chỉ có 1 dòng checklist. Mỗi câu có lựa chọn + mặc định, theo mẫu X-003/X-004. Nguồn: docs/specs/M4-comms-and-hmi-spec.md/§19 mục 1–3, §7.1/§7.2 VERIFY, §13.2.)

**Bối cảnh:** P4.4 (OPC UA server) làm được bằng mặc định (`s7-1500`, `namespaceIndex` 3, Basic256Sha256) + fixture, nhưng 2 chỗ spec ghi `VERIFY` và tiêu chí §17 #2/#3/#4 chỉ chứng minh được trên SCADA thật. Cần dữ liệu trước P4.4 (lý tưởng) hoặc chậm nhất trước G4.

1. **SCADA đích + giao thức tới PLC thật:** (A) anh cho biết tên SCADA (WinCC Professional/Unified, PCS 7, Ignition, hãng khác) + giao thức đang dùng (OPC UA / S7 / Modbus); (B) chưa rõ — làm mặc định OPC UA `s7-1500`. **Mặc định: B.** (Nếu SCADA dùng S7 gốc → cần mục S7comm ở M5, xem C4.)
2. **Danh sách tag/node id thật:** (A) anh xuất CSV/XML từ 1 dự án SCADA (đã ẩn danh theo D-003) kèm vài ví dụ `ns=…;s=…` → chốt `namespaceIndex`, kiểu quote node id, quy ước DB/UDT, làm fixture kiểm tra; (B) chưa có — dùng fixture tổng hợp, đo lại khi file tới. **Mặc định: B.**
3. **Chính sách bảo mật:** (A) anh cho biết security policy/mode SCADA yêu cầu (Basic256Sha256? chứng chỉ do ai cấp? có cho dùng chứng chỉ tự ký không?) + xác thực user/anonymous; (B) dùng mặc định: dev None/anonymous, khuyến nghị Basic256Sha256 + SignAndEncrypt + username. **Mặc định: B.**
4. **Thử tay:** (A) anh thử bằng UaExpert + 1 Modbus master (ModbusPoll/QModMaster) theo checklist `docs/scada-integration.md`, rồi thử 1 SCADA thật trên mạng FAT/lab tách biệt (không nối mạng sản xuất); (B) chỉ thử bằng UaExpert/Modbus master. **Mặc định: A** (là tiêu chí §17 #2 — cần anh làm ở G4).
5. **Bộ symbol + chuẩn HMI:** (A) anh cung cấp/duyệt bộ symbol SVG của công ty + bảng màu trạng thái + chốt ISA-101 hay riêng; (B) dùng thư viện chuẩn Phụ lục B + chuẩn `default`. **Mặc định: B** (quyết cuối ở G4).
6. **Faceplate/alarm/trend (P1):** (A) cần ngay trong M4 → đưa 1–2 mục lên P0 (cần SCR, đổi §17); (B) giữ P1, làm sau M4. **Mặc định: B.**
7. **Giấy phép + firewall:** (A) anh kiểm tra giấy phép node-opcua (+ phụ thuộc) và chính sách mở cổng 4840/1502 trên máy FAT; (B) AI ghi license vào ADR, anh duyệt ở G4. **Mặc định: B.**
8. **Ghi từ SCADA có hiệu lực ở bước kế (không tức thì khi đang chạy):** (A) chấp nhận được cho FAT; (B) cần cơ chế khác → nêu rõ (tier C, đổi thiết kế §4.2). **Mặc định: A.**

### Phụ lục B — Câu hỏi cho anh ngày mai (2026-12-02)

(Để parent trình anh — tối đa 3 câu mỗi lượt, mỗi câu có lựa chọn + mặc định đề xuất. Thứ tự ưu tiên: C1 trước P4.4, còn lại gom vào G4.)

1. **SCADA đích là gì, dùng giao thức gì tới PLC thật?** (A) OPC UA — làm như plan; (B) S7 gốc — M5 cần thêm mục S7comm; (C) chưa rõ — làm mặc định OPC UA trước. *Đề xuất: trả lời (A)/(B) nếu biết, không thì (C).*
2. **Anh có gửi được file tag/node id SCADA thật (ẩn danh) trước P4.4 không?** (A) có — chốt `namespaceIndex`/quote/DB ngay; (B) chưa có — làm fixture trước, đo lại ở G4. *Đề xuất: (B) nếu chưa sẵn file — không chặn code P4.1–P4.3.*
3. **Ghi từ SCADA hiệu lực ở bước kế (không tức thì) có chấp nhận được cho FAT không?** (A) chấp nhận; (B) cần tức thì — phải đổi thiết kế (tier C). *Đề xuất: (A).*
