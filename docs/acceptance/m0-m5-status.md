# Hiện trạng M0–M5 trước M6 — báo cáo tổng hợp

## Mục lục

- [Phạm vi và phương pháp](#phạm-vi-và-phương-pháp)
- [Tổng quan](#tổng-quan)
- [M0 Skeleton](#m0-skeleton)
- [M1 Soft-PLC Siemens](#m1-soft-plc-siemens)
- [M2 Plant và I/O import](#m2-plant-và-io-import)
- [M3 Test automation](#m3-test-automation)
- [M4 Comms và HMI](#m4-comms-và-hmi)
- [M5 PLCSIM, S7 và SimaticML](#m5-plcsim-s7-và-simaticml)
- [Diễn biến sau khi ký tới 2026-12-19](#diễn-biến-sau-khi-ký-tới-2026-12-19)
- [Câu hỏi mở còn lại](#câu-hỏi-mở-còn-lại)
- [UNVERIFIED trong semantics](#unverified-trong-semantics)
- [Nợ kỹ thuật và tài liệu](#nợ-kỹ-thuật-và-tài-liệu)
- [Rủi ro lớn nhất cho M6](#rủi-ro-lớn-nhất-cho-m6)

## Phạm vi và phương pháp

Báo cáo này là ảnh chụp hiện trạng M0–M5 để bắt đầu M6 (pha B, 2026-12-19),
không ký lại milestone nào: **M0–M5 đã ký 6/6** (docs/STATE.md/§8,
docs/ROADMAP.md). Nền đo: develop **`890f3d1`** (PR #152 hợp nhất docs M6,
gồm PR #150 TONR 16 byte), fetch và kiểm 2026-12-19. `main` ở `36dbb05`
còn thư mục `_incoming/` chờ chủ sản phẩm quyết dọn — không chạm trong pha
này (docs/STATE.md/§1).

Nguồn số liệu: gói nghiệm thu docs/acceptance/M0.md … docs/acceptance/M5.md,
docs/STATE.md/§2 (tiến độ prompt) và docs/STATE.md/§8 (ký duyệt),
docs/open-questions.md, docs/semantics.md, docs/OWNER-INBOX.md, và CI thật
qua `gh run list --branch develop` (ĐÃ CHẠY 2026-12-19: run PR #150
`50435147646` success; run PR #152 `50435853183` success). Mỗi số dưới đây ghi nguồn + ngày; số lúc
nghiệm thu không phải số hiện tại. Nhãn ĐÃ CHẠY / CHƯA CHẠY / SUY ĐOÁN dùng
theo docs/agent/SOUL.md/§6.

Baseline tất định đi kèm: docs/acceptance/m6-baseline-hashes.md (hash
`vcs run --until 5s --hash` của 3 ví dụ, đo 2 lần/dự án trên cùng nền
`890f3d1`, test hồi quy trong `apps/cli/src/commands/run.test.ts`).

## Tổng quan

| Milestone | Prompt đã xong (docs/STATE.md/§2) | Nghiệm thu | Ký (docs/STATE.md/§8) | Test lúc nghiệm thu |
|---|---|---|---|---|
| M0 | P0.1–P0.9 + G0 | 12/12 ĐẠT (docs/acceptance/M0.md) | 2026-11-24 | 439/439 (docs/acceptance/M0.md, G0) |
| M1 | P1.1–P1.7 + G1 | 9/9 ĐẠT (docs/acceptance/M1.md) | 2026-11-25 | 1927/1927; 101 golden (docs/acceptance/M1.md) |
| M2 | P2.1–P2.8 + G2 | 9/9 ĐẠT (docs/acceptance/M2.md) | 2026-11-30 | 2915/2915; e2e 26+1 skipped (docs/acceptance/M2.md) |
| M3 | P3.1–P3.8 + G3 | **8/10 ĐẠT**, #6/#7 chưa (docs/acceptance/M3.md) | 2026-12-01 | 3447/3447; demo 114/114; mutation 97,3% (docs/acceptance/M3.md) |
| M4 | P4.1–P4.9 + G4 | **11/13 ĐẠT**, #2/#9 chưa (docs/acceptance/M4.md) | 2026-12-02 | 4125/4125; integration 22/22; e2e 37+1 (docs/acceptance/M4.md) |
| M5 | P5.0–P5.9 (+P5.1b) + G5 | **7/11 ĐẠT, 2 một phần, 2 chưa**; conformance 12/14 (docs/acceptance/M5.md) | 2026-12-16 | unit ~5039; dotnet bridge 180 (docs/acceptance/M5.md/#1) |

Số test hiện tại: gate pha B ngày 2026-12-19 trên nền `890f3d1` + test
baseline mới: **5140 passed / 1 skipped (5141), 249 file passed / 1 skipped**,
lint 0 error/96 warning, typecheck/depcheck/review:cheats/
docs:diagnostics --check đều exit 0 (ĐÃ CHẠY, log gate trong PR pha B).
Trước đó gate T-OQ-021 cùng ngày ghi 5136 passed / 1 flake serve SIGTERM
chạy lại riêng 11/11 / 1 skipped (docs/STATE.md/§41).

## M0 Skeleton

- **Đã xong:** monorepo pnpm/Turborepo, kernel (SimClock nguyên ms, TagDB,
  orchestrator, TraceHasher), schemas/project, server REST/WS, web tối
  thiểu, CLI `validate`/`run`/`serve`, PWA shell (P0.9). Gate G0 xanh trên
  bản sao sạch: vitest 439/439, e2e 5/5, coverage đạt ngưỡng, bench TagDB
  4/4, orchestrator 442 432 bước/s (docs/STATE.md/§3, ghi lúc G0).
- **Nghiệm thu:** 12/12 ĐẠT, không tiêu chí CHƯA ĐẠT (docs/acceptance/M0.md).
  Hash hello-tags `--until 5s` ghim `21096ab2…1d53` giống hệt Windows/Linux
  qua CI — đo lại 2026-12-19 vẫn khớp (docs/acceptance/m6-baseline-hashes.md).
- **Cần kiểm tay còn lại:** demo tay + gate trên máy Windows thật đã làm
  một phần (439/439 trên máy chủ sản phẩm sau fix
  docs/open-questions.md/OQ-074, docs/STATE.md/§8); e2e/.NET/Playwright
  trên máy thật chưa báo cáo đầy đủ (docs/STATE.md/§0) và P0.9
  mkcert/tablet qua LAN chưa kiểm (K5 hoãn, docs/STATE.md/§41).
- **Sai khác đã chấp nhận:** CI Node 22 only thay Node 20+22
  (docs/AMENDMENTS.md/A16); project bench "rỗng" 8 rule + I/O thưa
  (docs/AMENDMENTS.md/A17); cap drift 150 ms tripwire, ngưỡng 50 ms giữ
  (docs/AMENDMENTS.md/A18); nút "Ghi thử" ô non-free
  (docs/AMENDMENTS.md/A19) — tất cả chủ sản phẩm đã quyết
  (docs/acceptance/M0.md, mục Sai khác).
- **Nợ:** branch protection `main` không enforce được trên free plan,
  chấp nhận (docs/OWNER-INBOX.md/D-001, docs/STATE.md/§8).

## M1 Soft-PLC Siemens

- **Đã xong:** runtime-iec (layout big-endian, lexer/parser SCL, typecheck,
  lower IR, interpreter, system block TON/TOF/TP/TONR/CTU/CTD/CTUD,
  R_TRIG/F_TRIG, SR/RS), LAD schema/lower, golden runner, demo
  motor-interlock 4 kịch bản CLI + UI. Bench softplc 1 664 scan/s
  (ngưỡng ≥ 1 000) lúc G1 (docs/acceptance/M1.md/§16.6).
- **Nghiệm thu:** 9/9 ĐẠT, không CHƯA ĐẠT (docs/acceptance/M1.md);
  101 golden có `expectedFrom: spec`; lỗi biên dịch đúng vị trí từng ký tự;
  cấu trúc chưa hỗ trợ báo lỗi ồn ào (`SCL-U001`/`SCL-T001`/`SCL-P002`),
  không bỏ qua im lặng.
- **Cần kiểm tay / chưa chứng minh lúc ký:** VERIFY 14 mục với PLCSIM + mã
  thật (docs/OWNER-INBOX.md/X-002) — phần lớn đã đo sau đó: VERIFY §14 đo
  2026-12-14/15 và rig 2026-12-18 đóng thêm timer/layout/#21 OV
  (docs/STATE.md/§41). X-002 (mã SCL/LAD thật ≥ 10 khối) vẫn chưa có —
  độ phủ ngôn ngữ trên mã thật chưa đo (docs/SPIKES.md/S1).
- **Sai khác đã chấp nhận:** IR dùng mảng thay Map
  (docs/open-questions.md/OQ-106); typecheck tra tên tag
  (docs/open-questions.md/OQ-198); server fail-fast khi plc lỗi biên dịch
  (docs/open-questions.md/OQ-217); counter chỉ biến thể Int
  (docs/open-questions.md/OQ-168); mã lỗi tách riêng giữ nguyên
  (docs/OWNER-INBOX.md/D-006 quyết A 2026-11-27).
- **Sau ký:** TONR_TIME sửa 20→16 byte theo số đo rig, PR #150 merge
  2026-12-19 (docs/STATE.md/§41); bit R@+12.3 vẫn giả định chưa đo
  (docs/open-questions.md/OQ-425 còn mở một phần).

## M2 Plant và I/O import

- **Đã xong:** plant engine + 9 model thiết bị, vòng kín plant↔SoftPlc,
  import CSV/XLSX I/O list, mapping/transform, chuẩn hóa địa chỉ, diff &
  commit, auto-suggest thiết bị, UI import wizard/Tag Manager/Plant
  Designer. 77 golden model, 23 fault + 8 preset đều có test
  (docs/acceptance/M2.md/#2).
- **Nghiệm thu:** 9/9 ĐẠT (docs/acceptance/M2.md). #4 đo trên I/O list
  thật (docs/OWNER-INBOX.md/X-003, `signal_list_v2.xlsx` 199 tín hiệu):
  199/199 tín hiệu, 199/199 thiết bị, 199/199 địa chỉ, 2026-11-30.
- **Cần kiểm tay còn lại:** số liệu motor thật (contactor/VFD/valve),
  fault list hiện trường, raw analog/wire-break trên PLCSIM
  (docs/acceptance/M2.md, mục Cần kiểm tay 2–5) — CHƯA CHẠY, chờ dữ liệu
  thật. Perf-scroll 20 000 dòng đã đo máy thật 2026-12-17: 56,7/59,0 FPS,
  ngưỡng 50 giữ (docs/acceptance/M2.md mục 7).
- **Sai khác đã chấp nhận:** ngưỡng bench plant hạ 5000→1500 bước/s theo
  số đo, tối ưu A+B giữ (docs/OWNER-INBOX.md/D-008,
  docs/AMENDMENTS.md/A22); fixture variant clean cho G2; e2e timeout 120 s
  (docs/acceptance/M2.md, mục Sai khác).
- **Nợ ghi nhận lúc G2:** `vcs plant run --csv` bị bỏ qua im lặng ở
  scenario mode (docs/acceptance/M2.md, Ghi nhận thêm) — cần kiểm lại còn
  tồn tại không khi M6 chạm CLI/run console; SUY ĐOÁN là vẫn còn vì chưa
  thấy mục đóng trong docs/open-questions.md.

## M3 Test automation

- **Đã xong:** expr, DSL test, executor (hành động đầu bước/quan sát cuối
  bước), runner + báo cáo HTML/JSON/JUnit, C&E import + binding suggest,
  generate test, demo crusher-sequence 114/114, mutation 97,3% trên mẫu
  100 mutant, UI test (docs/acceptance/M3.md).
- **Nghiệm thu:** **8/10 ĐẠT** (docs/acceptance/M3.md). CHƯA ĐẠT:
  #6 vùng `notBefore` chưa tô trên biểu đồ báo cáo; #7 `junit.xml` không
  hợp lệ XSD JUnit (50 lỗi trên file demo). Ký 2026-12-01 với gap ghi rõ;
  2 mutant thiếu test chấp nhận sống (docs/STATE.md/§8).
- **Cần kiểm tay / dữ liệu:** C&E thật + mẫu FAT (docs/OWNER-INBOX.md/X-004)
  chưa có — suggest/generate mới đo trên fixture tổng hợp; ý nghĩa ký
  hiệu C&E và cực tính E-stop/pull-cord giữ mặc định
  (docs/STATE.md/§8). Đây là đầu vào trực tiếp của M6.3 Verify & FAT.
- **Sai khác đã chấp nhận:** `vcs test --timescale` chỉ nhận `max`;
  server không có endpoint test riêng (in-process + WS progress, parity
  UI/CLI 114/114 cùng hash); message observe theo Bảng 2 khác template
  spec (docs/acceptance/M3.md, mục Sai khác).
- **Nợ:** TraceStore cap 2M sự kiện ≈ 120 MB, không khớp ngưỡng 50 MB;
  overhead trace 15% chưa đo end-to-end (docs/acceptance/M3.md, Ghi nhận
  thêm) — M6.2 Trace/HistoryStore phải xử lý khi thiết kế lại.

## M4 Comms và HMI

- **Đã xong:** OPC UA server/adapter (node-opcua), Modbus codec/server/
  adapter, S7 adapter nền, gateway manager + trang Communications, HMI
  foundation/runtime/designer, symbol sanitizer, momentary luôn nhả,
  docs/scada-integration.md. Bench OPC UA 2000 monitored item đạt
  (docs/acceptance/M4.md/#7, đo P4.4 và đo lại G4).
- **Nghiệm thu:** **11/13 ĐẠT** (docs/acceptance/M4.md). CHƯA ĐẠT:
  #2 chưa có client OPC UA công khai (UaExpert) nối thật; #9 màn hình tổng
  quan crusher-sequence chưa tạo bằng designer. Ký 2026-12-02 với gap,
  kiểm tay UaExpert để sau ở FAT (docs/STATE.md/§8). Designer HMI hoàn
  tất Phase 0–4 sau ký, PR #138–#143 ngày 2026-12-17 (docs/STATE.md/§40)
  nhưng màn hình crusher-sequence vẫn chưa có bằng chứng đã tạo.
- **Cần kiểm tay / dữ liệu:** UaExpert thật, Modbus master thật, SCADA
  thật + tag/node id thật (docs/OWNER-INBOX.md/X-005, gồm
  docs/OWNER-INBOX.md/T-004 đã gộp) — CHƯA CHẠY. Ba nhóm bench §14 chưa
  đo: Modbus perf, adapter `step()`, HMI 500 widget (docs/acceptance/M4.md/#7).
- **Sai khác đã chấp nhận:** docs/AMENDMENTS.md/B1–B12; 121 điểm tier B
  (docs/open-questions.md/OQ-410–OQ-419) đã duyệt sau ở
  docs/OWNER-INBOX.md/R-017; flake họ docs/open-questions.md/OQ-055 từng
  được ngoại lệ lúc ký nhưng đã sửa gốc PR #135 ngày 2026-12-17 — từ nay
  đỏ lại là lỗi thật.
- **Nợ:** tab Security chỉ hiển thị (docs/OWNER-INBOX.md/D-014 quyết A
  2026-12-17 giữ read-only); `proper-lockfile` external trong tsup, không
  thêm dep thật.

## M5 PLCSIM, S7 và SimaticML

- **Đã xong:** bridge agent .NET (reflection bind, không DLL Siemens trong
  repo), lockstep, S7 server/adapter, SimaticML importer/exporter TIA
  Openness, version framework (TIA V21.0 base + PLCSIM Advanced V8.0
  Update 1 ưu tiên, V19 hỗ trợ — docs/OWNER-INBOX.md/D-012), conformance
  harness. Live V21: bridge adopt instance thật 2026-12-15, conformance
  **12/14 PASS** 2026-12-16, ngưỡng ≥ 10/14 (docs/acceptance/M5.md/#5, #8).
- **Nghiệm thu:** **7/11 ĐẠT, 2 một phần (#7 lockstep perf, #9 export/import
  vòng kín), 2 chưa (#4 importer ≥ 10 file TIA thật ≥ 90% block, #6 demo
  mode-B chương trình TIA thật + plant)** (docs/acceptance/M5.md). Ký
  2026-12-16, chủ sản phẩm chốt A hết: ký với gap, chấp nhận E06/E07 DIFF
  timer (~10 ms lệch thời gian thật), hoãn V19 (docs/STATE.md/§8).
- **Cần kiểm tay / dữ liệu:** dự án TIA thật để đo tỉ lệ importer và demo
  mode-B; CPU S7 thật (docs/OWNER-INBOX.md/X-005); V19 exporter UNVERIFIED,
  chưa đo. Rig 2026-12-18 (K1–K3) đóng thêm layout/timer/retain/exporter
  (docs/STATE.md/§41); K4 bench project thật + K5 tablet/mkcert hoãn sang
  tuần sau.
- **Việc sửa code sau rig:** T-OQ-021 TONR 16 byte ĐÃ XONG PR #150
  (2026-12-19); T-OQ-022 mapping String qua bridge (BRG-E014
  Unspecified) và T-OQ-023 nối SingleStep_CT (BRG-E020) còn chờ, gộp kit
  delta với K4/K5 (docs/plans/open-questions-resolution-todo.md).

## Diễn biến sau khi ký tới 2026-12-19

- Rà soát open questions 2026-12-17: 112 OQ mở → 18/473; rig 2026-12-18
  đóng thêm → **còn mở 12/473** (docs/STATE.md/§41; kiểm lại trên nền
  `890f3d1` ngày 2026-12-19: đúng 12 dòng trạng thái ☐ mở một phần).
- Perf-scroll 20k và Windows gate đóng trên máy thật 2026-12-17
  (docs/acceptance/M2.md mục 7).
- HMI designer Phase 0–4 merge PR #138–#143 (docs/STATE.md/§40).
- M6 khởi động 2026-12-19: kiến trúc server + FAT-first + roadmap mới đã
  duyệt (docs/OWNER-INBOX.md/D-020, docs/ROADMAP.md); quyết định M6 còn
  mở theo mặc định tầng B: docs/OWNER-INBOX.md/D-016, D-017, D-018, D-019,
  D-021; dữ liệu M6 cần: docs/OWNER-INBOX.md/X-009…X-012,
  docs/OWNER-INBOX.md/T-005, T-006.

## Câu hỏi mở còn lại

12 OQ mở một phần trên nền `890f3d1` (kiểm 2026-12-19, docs/open-questions.md;
mẫu số 473 là ID lớn nhất, bảng có 450 dòng vì một số ID nằm trong mục gộp):

| OQ | Phần còn mở (tóm tắt) |
|---|---|
| docs/open-questions.md/OQ-105 | Độ phủ SCL trên mã thật, chờ docs/OWNER-INBOX.md/X-002 |
| docs/open-questions.md/OQ-419 | Điểm 2: ảnh UaExpert thật chưa có |
| docs/open-questions.md/OQ-425 | Bit R TONR, 3 byte dự trữ, size R_TRIG/F_TRIG/SR/RS chưa đo |
| docs/open-questions.md/OQ-432 | PDU S7 đàm phán 480/960 chưa đo trên CPU thật |
| docs/open-questions.md/OQ-433 | Probe S7 trên CPU thật/checklist PUT-GET |
| docs/open-questions.md/OQ-445 | Bảng lệnh FlgNet/LAD, viện dẫn phụ lục không tồn tại |
| docs/open-questions.md/OQ-448 | Stub SCL cho lời gọi chưa biết ở vị trí biểu thức |
| docs/open-questions.md/OQ-461 | Kịch bản conformance: giới hạn diff, E11/E14 còn lại |
| docs/open-questions.md/OQ-462 | Harness/bench tia, K4 bench project thật (B7) |
| docs/open-questions.md/OQ-469 | Format Retain trong file SimaticML (phần chạy đã đo) |
| docs/open-questions.md/OQ-472 | SingleStep_CT chưa nối backend (T-OQ-023) |
| docs/open-questions.md/OQ-473 | Mapping String bridge (T-OQ-022) + mặc định backend còn lại |

## UNVERIFIED trong semantics

docs/semantics.md có 19 mục UNVERIFIED (đếm 2026-12-19, không kể phần định
nghĩa nhãn) và chỉ phủ tới §24 (M3 executor) — **chưa có mục semantics cho
M4 comms/HMI và M5 PLCSIM/S7/SimaticML**, dù hành vi đã có test/rig. Nhóm
chính:

- Kernel M0: `seed` chưa có tác dụng, trễ 1 bước controller→plant chưa có
  test end-to-end riêng, faulted component sau restore, thứ tự delta,
  thứ tự đăng ký extension (docs/semantics.md/§1, §3, §7, §9, §10).
- Layout/parser M1: LReal căn chẵn, Array of Bool gói bit (nhãn vẫn
  UNVERIFIED trong docs/semantics.md/§12 dù VERIFY §14 đã đo 2026-12-14 —
  nhãn chưa cập nhật theo bằng chứng, nợ tài liệu), `**` kết hợp phải,
  thứ tự ưu tiên còn lại, scan lưới đều/DB 1..n, timer/counter/LAD chờ
  PLCSIM (docs/semantics.md/§12–§18).
- PWA/plant: kiosk chờ kiểm tay; ngữ nghĩa thời gian/lượng của 9 model
  plant và `defaultRemote`/`defaultReady` chờ dữ liệu thiết bị thật
  (docs/semantics.md/§19–§23).

SUY ĐOÁN: một phần UNVERIFIED M1 đã được rig 14–18/12 trả lời nhưng chưa
đối chiếu ngược vào semantics; M6.0 nên rà nhãn này trước khi baseline M6
chụp "tóm tắt UNVERIFIED" (docs/specs/M6-webapp-spec.md/§9.9).

## Nợ kỹ thuật và tài liệu

- **UI rời rạc, thiếu khung:** web hiện là các màn hình theo milestone
  (Tags/Watch, Import, Plant, Test, Communications, HMI designer, PLCSIM)
  chưa có app shell/workspace/roles dùng chung — chính là việc M6.0
  (docs/specs/M6-webapp-spec.md/§5–§6); P6.0.1 audit UI + ma trận parity
  là prompt kế tiếp (docs/STATE.md/§1).
- **Gap nghiệm thu chưa đóng:** M3 #6/#7, M4 #2/#9, M5 #4/#6 + 2 một phần
  (xem từng milestone ở trên). M6 FAT-first chạm trực tiếp M3 #6/#7
  (báo cáo) và M5 #6 (mode-B) — không được coi là đã đạt.
- **Flake còn biết:** `apps/server/src/ws.test.ts` B4 momentary và
  comms-routes timeout 5 s dưới tải VM (chạy lại riêng xanh); flake
  OQ-055 đã sửa gốc, không còn ngoại lệ.
- **Tài liệu stale:** docs/STATE.md/§2 một số dòng P3.x/P5.1b/P5.9 còn ghi
  "chờ PR/đang làm" dù đã merge/ký; docs/STATE.md/§3 còn nội dung thời
  G0/P1.5; semantics thiếu M4/M5 và nhãn UNVERIFIED chưa đối chiếu rig.
  Pha B chỉ cập nhật tối thiểu docs/STATE.md/§1, không viết lại lịch sử.
- **Bench nhạy tải VM:** closedloop từng 919–985 < 1000 dưới tải, 1286 lúc
  máy yên (docs/acceptance/M4.md); ngưỡng không hạ — so bench phải đối
  chiếu develop cùng cửa sổ tải.

## Rủi ro lớn nhất cho M6

1. **Dữ liệu thật chưa có** (docs/OWNER-INBOX.md/X-002 mã SCL/LAD,
   docs/OWNER-INBOX.md/X-004 C&E/FAT, docs/OWNER-INBOX.md/X-005 SCADA/S7):
   M6.3 FAT và M6.1 data hub thiết kế trên fixture tổng hợp có thể lệch
   biểu mẫu/quy trình thật; giảm thiểu bằng spike S9 + X-009 sớm
   (docs/SPIKES.md/S9) và giữ importer profile cấu hình được.
2. **Gap importer thật + demo mode-B (M5 #4/#6):** chưa chứng minh trọn
   vòng dự án TIA thật → plant → FAT; M6 golden path GP1/GP8 phụ thuộc
   vòng này (docs/specs/M6-webapp-spec.md/§19).
3. **UI thiếu khung + parity:** dựng shell/workspace/WS v2 mà làm mất
   chức năng M0–M5 hiện có là rủi ro hồi quy lớn nhất phía web; P6.0.1
   audit + parity matrix phải chốt trước khi sửa UI, và baseline hash
   (docs/acceptance/m6-baseline-hashes.md) ghim phía mô phỏng.
4. **K4/K5 hoãn:** bench project thật (kích thước/tốc độ import-export
   thật) và tablet/mkcert LAN chưa đo — ảnh hưởng ngân sách hiệu năng
   M6.0/M6.3 và witness qua LAN (docs/OWNER-INBOX.md/D-016).
5. **Bất biến FAT là tầng C:** schema DB/migration, append-only, quyền
   vai trò, định dạng gói FAT/pack đổi là phải hỏi chủ sản phẩm
   (docs/AUTONOMY.md/§2 mục 10) — thiết kế sai ở M6.0/M6.3 sẽ đắt để sửa
   sau khi đã có phiên FAT thật.
