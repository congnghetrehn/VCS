# `@vcs/testing` (M3)

- Executor: máy trạng thái `READY/WAIT_TIME/WAIT_COND/WAIT_EXP`; kỳ vọng `within` chặn, `never` nền, `assert` không chặn. Teardown luôn chạy.
- Runner hỗ trợ orchestrator async (M5) và `isolation: baseline | reset | none`; `TS-E040` chỉ cho adapter ngoài không tất định.
- Sinh test: tất định từng byte, `--check` cho CI; `UNBOUND` luôn có lý do; negative checks `scoped` mặc định; `inhibit` luôn kèm test đối chứng dương.
- Báo cáo: HTML tự chứa, SVG vẽ bằng code, in A4, bất biến byte; `projectHash`/`resultsHash`.
- `TestHost` định tuyến ghi: I/Q → TagDB (`checkWrite('test')`); M/DB → `ControllerIntrospection.write` (xem AMENDMENTS §D).
- *Hay sai:* quan sát trước khi PLC scan xong; thời gian wall lẫn vào `hash`; sửa file `tests/generated/**` bằng tay.

## P3.1 — expr (M3 §5)

- Ngôn ngữ biểu thức **thuần**, resolver tiêm vào; compile → closure, tag resolve thành chỉ số lúc compile; không `eval`, không truy cập global.
- Lỗi có vị trí chính xác + gợi ý gần nhất (`TS-E001`, Levenshtein ≤ 3).
- Định tuyến ref (B1/E1, xem `src/expr/resolver.ts`): `fast` = area I/Q (TagDB), `slow` = area M/DB (`ControllerIntrospection`, đọc 1 lần/bước/tag, cache theo bước — `TestHost` ở P3.3), `plant` = `@EQ.obs` (observable của plant, eng, tức thời).
- `"..."` (nháy kép) = tên tag dạng quoted; `'...'` (nháy đơn) = string literal. `"X"` không trùng tên tag đã biết → string literal (quyết định tier B, P3.1 — xem `src/expr/compile.ts`).
- `eng(tag)`: đổi raw → eng theo `TagDef.signal.scaling`; tag không có scaling → identity. Chia cho 0 → 0 (như SCL, M1 §7.2).
- History (`prev`/`rose`/`fell`/`changed`/`since`): mỗi lời gọi cấp 1 history slot; `evaluate()` thuần (ghi pending), `commit(nowMs)` cuối bước mới cập nhật `prev`/`changedAtMs`; `reset()` xóa history. `since(x)` so sánh giá trị hiện tại với prev ngay lúc evaluate (đổi trong bước → 0), vì `commit()` chạy sau `evaluate()`.
- `printExpr` dạng chuẩn tối thiểu ngoặc: `not` có prec 2.5 (giữa `and`=2 và `cmp`=3) vì văn phạm `not` liên kết lỏng hơn so sánh — `a == not b` bắt buộc in `a == (not b)`, còn `not a == b` in gọn là `not (a == b)`.

## P3.2 — DSL + macro (M3 §3)

- Loader 3 pha (`src/dsl/load.ts`): (A) parse YAML + envelope thô (`parseYamlWithSchema`, lỗi cú pháp YAML → TS-E006); (B) chuẩn hóa dạng 2 về dạng suite + expand macro; (C) validate strict (trùng id → TS-E003, `only` trong CI → TS-E004, khóa lạ/kiểu sai → TS-E006) + kiểm cú pháp biểu thức (`parseExpr`, TS-E006) + cảnh báo thời lượng không chia hết `stepMs` (TS-W010, mặc định `stepMs` 10).
- Khóa lạ → lỗi TS-E006 (strictObject), không phải cảnh báo PRJ-W001 như file project: file test sai im lặng nguy hiểm hơn lỗi ồn ào.
- Macro (`src/dsl/macros.ts`): thay văn bản `${param}` trong thân macro; sâu ≤ 8, đệ quy (trực tiếp/gián tiếp) → TS-E021; thiếu tham số → TS-E020; macro lạ → TS-E006 (+ gợi ý Levenshtein ≤ 3); tên trần tìm ở macros của file trước rồi tới std, `std.` bắt buộc dùng std; tham số danh sách nhân bản bước (fan-out, tối đa 1 tham số danh sách/bước — cơ chế tối thiểu để `startAll{order}` nhận danh sách); `${...}` còn sót sau thay → TS-E020; `${...}` ở bước gốc (ngoài macro) là chuỗi thường.
- `std/macros.yaml`: 6 macro chuẩn (`pressStart`/`pressStop`/`resetFault`/`startEquipment`/`stopEquipment`/`startAll`); tag lệnh `START_<EQ>`/`STOP_<EQ>`/`RESET_<EQ>` theo M3 §12.2 (ví dụ §8.1 dùng `CR01_START` là tên tag của một dự án ví dụ, không phải quy ước chung — chốt quy ước thật ở docs/OWNER-INBOX.md/X-004 Q2 thì rà lại); xung 200 ms.
- JSON Schema cho editor: `testFileJsonSchema` (zod `toJSONSchema`); schema nạp và schema editor xây chung một builder tham số hóa theo duration (transform không biểu diễn được trong JSON Schema nên bản editor dùng `durationInputSchema` không transform).
- Loader chỉ kiểm cú pháp biểu thức, KHÔNG resolve tag/role (TS-E001/E002 — P3.3), KHÔNG kiểm quyền ghi `set` (TS-E010/E011 — P3.3) và binding macro chuẩn (TS-E030 — P3.6). Trùng id chỉ kiểm trong một file (xuyên file do runner kiểm, P3.4). Config defaults resolve lúc load: `responseWindowMs` 2000, `toleranceMs` 500, `maxSimTimeMs` 600000, `maxWallTimeMs` 60000, `warmupMs` 1000, `sampleObservablesMs` 100, isolation mặc định `baseline` (M3 §16 + §3.1).
- *Hay sai:* chạy `gen-docs-toc.mjs` trên cả thư mục `docs/` (chỉ chạy trên bản sao 1 file rồi copy ngược lại); `pnpm install` trong worktree lỗi EPERM chown `.modules.yaml` (quirk VM — deps vẫn được cài, exit code 255 bỏ qua được sau khi kiểm `node_modules`); `vitest run` từ trong package không khớp include của root config — chạy từ root.

## P3.3 — executor (M3 §4 + §6)

- `TestHost` (`src/exec/host.ts`): cầu nối duy nhất executor ↔ mô phỏng.
  Định tuyến E1: I/Q → TagDB; M/DB → `ControllerIntrospection` (đọc 1
  lần/pha/tag, cache theo pha — pha hành động đầu bước và pha quan sát cuối
  bước là hai thời điểm khác nhau: đọc trước scan và sau scan phải thấy hai
  giá trị khác nhau; `set`/`force`/`unforce` xóa cache của tag đó);
  `@EQ.obs` → `PlantEngine.getObservable`. Ghi test: `checkWrite('test')` +
  `post()` (tag free, hiệu lực cùng bước); plant-owned → E010,
  controller-owned → E011; M/DB → `controller.write` ở đầu bước.
  `resetAll()` của host = `orchestrator.resetAll()` + `startControllers()`
  (khớp mô tả §6.1 "PLC reset+start"; `resetAll()` thô để PLC ở STOP).
  `snapshotAll()`/`restoreAll()` drain hộp thư trước (`applyInbox`) để
  không ném SIM-E003 khi `set` và checkpoint cùng bước.
  `controller reset` = reset() rồi start() lại (về RUN). Đọc tag chậm thử
  các controller introspectable theo thứ tự đăng ký, controller đầu tiên
  đọc được thì thắng.
- `TraceStore` (`src/exec/trace.ts`): delta (tag đổi mới ghi) + lấy mẫu
  observable theo `sampleMs`; giới hạn cứng 2M sự kiện/test → TS-W030 +
  cắt phần giữa (giữ 1/4 đầu + 1/4 cuối).
- `TestPacer` (`src/exec/pace.ts`): bọc kernel `Pacer`; `max` → Infinity;
  `realtime(timeScale)` bám wall; đồng hồ `now` do caller tiêm (file này
  không chạm wall clock — runner P3.4 tiêm).
- `testkit.ts` (CHỈ cho test, không export từ index — như expr/fixtures):
  fake controller cài đặt đúng phương trình FB_Motor.scl + OB1.scl, lưới
  scan như SoftPlc (scanTime = lastScan + scanPeriodMs); plant dùng model
  thật `motor_dol`. Giới hạn fake: không IR; `write()` chỉ hỗ trợ ref
  M/DB; `stop()` về 0 output (mặc định SoftPlc); `read()` tag M/DB chưa
  ghi trả false (khởi tạo bộ nhớ). Tích hợp SoftPlc thật kiểm ở P3.7.
- Mã đăng ký ở P3.3: E010/E011/F001/R001/R002/W030 (xem §14).
- Monitor (`src/exec/monitors.ts`): máy trạng thái thuần trên (T, giá trị
  biểu thức), không biết sim. Quyết định tier B: `never`+`until` — until
  thắng khi cùng đúng một bước; `stableFor` không `within` phải đúng ngay
  lần đánh giá đầu; `ordered` đánh giá mọi sự kiện chưa ghi mỗi bước, vi
  phạm thứ tự fail ngay; cửa sổ `for`/`within`/`ordered` bao hàm cả hai
  biên; `never`+`for` pass ngay tại bước armedAt+for khi biểu thức sai
  (không đợi thêm một bước — lỗi lệch 1 bước này do property test phát
  hiện, đã sửa, không sửa kỳ vọng). `within` với notBefore > within
  không bao giờ pass (fail ồn, không mã riêng). Property test
  (`executor-property.test.ts`): `within`/`never` đối chiếu mô hình tham
  chiếu thuần trên timeline bool ngẫu nhiên (500 run mỗi nhóm).
- *Hay sai:* đọc observable plant trước bước đầu tiên → `undefined`
  (engine chỉ điền `obs` khi step); force input chỉ PLC thấy, TagDB không
  đổi — kiểm force qua `controller.read` + hiệu ứng scan, không qua
  `readTagValue`; `resetAll()` thô để PLC ở STOP — host phải start lại.
- Executor (`src/exec/executor.ts` + `types.ts`): máy trạng thái
  READY/WAIT_TIME/WAIT_COND/WAIT_EXP/DONE; hooks chỉ đặt trong test +
  teardown (không warmup); thời gian kết quả là tương đối t = T − T0;
  hash sha256 trên {id, status, expectations, steps} (không wall time),
  `wallMs: 0` (runner P3.4 điền). Quyết định tier B: `set`/`source`
  nhận `= expr` (spec §3.2); `log` nội suy `${expr}`, `$$` → `$`
  (cùng quy ước escape với macro §3.3), `${` không đóng → TS-E006;
  `inject.at` = trễ tương đối từ bước inject — plant lấy `nowMs` bằng
  thời gian bước cuối nó đã chạy (T − stepMs) nên executor bù `+stepMs`,
  không thì lỗi kích sớm 1 bước (test stableFor phát hiện, đã sửa, không
  sửa kỳ vọng); `inject.duration` → auto-clear; preset cấm `at`/`duration`
  (TS-E006); `clearFault` không thấy → StepLog ok:false, test tiếp tục;
  giới hạn maxSim/maxWall kiểm ở ĐẦU afterStep, trước khi đánh giá
  monitor; wait timeout `fail` → test FAIL (không phải ERROR);
  teardown luôn chạy (expect bị bỏ qua + ghi log, wait được chờ đủ với
  onTimeout ép `continue`, lỗi trong teardown → ERROR, giới hạn trong
  teardown → dừng teardown); `restore` tua ngược đồng hồ sim, xóa pulse
  đang chờ; `set`/`pulse` drain inbox ngay (`applyInbox`) để lệnh sau
  trong cùng beforeExternals thấy giá trị mới (post() chỉ được drain sau
  beforeExternals — test log phát hiện, đã sửa, không sửa kỳ vọng);
  `wait: d` đúng khi d chia hết stepMs, không thì bước đầu ≥ Ta+d; đồng hồ
  wall do caller tiêm (executor không chạm wall clock).
- Golden §6.5 (`executor.test.ts`): tái hiện đúng bảng — within armed 520,
  pass 520, timeToMs 0; trace START_PB/RUN_CMD/RUN_FB/FAULT_LAMP/OVL_OK
  theo bảng. Lưu ý: YAML §6.5 thiếu setup đóng permissive (STOP_OK/PERM
  mặc định false trong example → motor không start được) — golden test
  thêm `setup: [{set: {STOP_OK: true, PERM: true}}]`; xem OQ-407.
- Sửa kiểu `TestStep`/`TestDef` ở `src/dsl/schema.ts` (P3.3, commit 3):
  `buildStepSchema` dùng mảng mở `z.ZodType[]` nên `z.union` suy ra
  `unknown` → executor không typecheck được. Sửa: biến thể để dạng const
  tuple, bỏ tham số `withRun` chết (không call site nào dùng `true` — raw
  form giữ steps là `unknown`), gõ chặt param `buildTestSchema` bằng
  `ReturnType<typeof buildStepSchema/buildExpectSchema>`. Chỉ đổi kiểu,
  không đổi hành vi runtime (test DSL P3.2 vẫn xanh).

## P3.5 — C&E import (M3 §7)

- `src/ce/` (mirror `dsl/`): `model.ts` (CeMatrix/CeResultMatrix + `serializeCeMatrix`/`parseCeMatrixYaml`), `schema.ts` (zod strict, `.refine` trùng id → PRJ-E003), `profile.ts` (`ceProfileSchema` ở `@vcs/schemas`, `loadCeProfile`/`saveCeProfile`), `parse.ts` (`GridView` bất biến trục — cùng code cho `causesInRows`/`causesInColumns`; merges qua `meta.merges`, cột 0-based/hàng 1-based của `parseMergeRange`), `validate.ts` (E001/W001/W003), `diff.ts` (`diffCeMatrices`, so sánh theo **giá trị** — key ổn định, không phụ thuộc thứ tự), `commit.ts` (`applyCeCommit`, không ghi `provenance: manual`), `report.ts` (`buildCeImportReport`, `ceReportToJson/Html`), `index.ts`.
- Parser phát CE-E002/E003/E004, CE-W002/W004/W005/W006, CE-I001; validate phát CE-E001, CE-W001, CE-W003; caller gộp + `sortDiagnostics`. Lỗi → không commit, không report, exit 2 (CLI).
- Quyết định tier B (R-013, B13–B27): `◆` → inhibit TEMP (chờ X-004 Q3); delay trần → số giây (B20); `firstEffectColumn` chữ hoặc số 1-based (B21); merged header lấy ô góc trái (B22); transposed đổi trục đối xứng, cùng tên field (B27); normalized YAML thứ tự ổn định (B26). Quyết định tier A: `maxSimTimeMs` trong `CeProfile` (mặc định 600000); header cause thử action/single header row trước rồi quét hàng phía trên; action header lạ → CE-E002; condition lạ → confidence ≤ 0.5; delay lẻ ms làm tròn; `--profile` > `<root>/io/ce-profile.yaml` > CE-E002; equipment lạ ở header 2 hàng **giữ** `equipmentId` gốc + CE-W002, confidence 0 (không bỏ dữ liệu người dùng — single-row thì `equipmentId` undefined vì không có field riêng).
- Fixture tổng hợp `fixtures/ce-matrix-synth/` (script `scripts/gen-ce-fixture.ts`, `pnpm gen:ce-fixture`): 14 cause × 9 effect = 39 cell, diagnostics CE-W001…W005 mỗi loại ×1, 0 lỗi; CSV cùng nội dung; transposed → normalized giống trừ `src`; errors fixture 3 lỗi (E001/E003/E004) + 6 cảnh báo + 1 info, import → exit 2. Ground truth sinh bằng tay từ dữ liệu tay (không qua parser) — `tests/ce-matrix.normalized.yaml` commit kèm.
- Mã đăng ký ở P3.5: 11 mã CE-* (xem §14). `docs/diagnostics.md` sinh lại: 102 mã.
- *Hay sai:* `findUnregisteredCodes` quét cả comment — không viết mã CE-* chưa đăng ký trong comment; `CeResultMatrix` ở `runner/types.ts` đã thống nhất theo `ce/model.ts` (cells mang `action`/`delayMs`/`status: TestStatus`/`tests`); `pnpm install` trong worktree lỗi EPERM chown `.modules.yaml` (quirk VM — xem P3.2).

## P3.4 — runner + report (M3 §3.4 + §10 + §11.1)

- Runner (`src/runner/`): `TestRunner.runSuiteAsync` (async theo thiết kế
  C4/D4 — thực thi đồng bộ, `timeScale max`; async thật ở P5.2); 1 host
  cho cả lần chạy (factory tạo 1 lần), 1 `TestExecutor` mỗi file (baseline
  theo suite, §6.2); chọn lọc tag/grep/requirement/onlyGenerated/onlyManual,
  `only`, fail-fast → NOT_RUN; trùng id xuyên file → ERROR TS-E003;
  test sinh ra + TS-E002/TS-E030 → UNBOUND có lý do + hash tính lại
  (TS-E030 do resolver bindings phát ra ở P3.6 — runner chỉ NHẬN mã này,
  nhánh đó chưa có test end-to-end cho tới khi P3.6 phát ra mã);
  requirement lạ → TS-W020 **chỉ khi có requirements list** (không có file
  → requirement là nhãn, không cảnh báo); kết quả sắp xếp ổn định
  (suite, id); `resultsHash` = sha256 trên `test.hash` đã sắp xếp;
  meta `runAtUtc`/`timezone`/`machine` do runner điền (`wallNow` tiêm
  được, mặc định `Date.now` — cho phép ở runner theo AGENTS.md §4).
- Hash (`src/runner/hash.ts`): `computeTestHash`/`computeResultsHash`/
  `computeProjectHash`; chuẩn hóa BOM/CRLF trước khi hash (LF, UTF-8).
- Báo cáo (`src/report/`): `results.json` + JSON Schema (`runResultSchema`
  zod, `runResultJsonSchema` — zod v4 `toJSONSchema` không nhận param
  `id`, `$id` đặt bằng spread sau khi chuyển); `junit.xml`
  (`<testsuite>` mỗi suite, FAIL → `<failure>`, ERROR → `<error>`,
  SKIP/UNBOUND → `<skipped>`); HTML tự chứa 9 mục §10.3, print CSS A4,
  lọc/tìm bằng JS, `results.json` nhúng với `<` escape; **bất biến byte**
  theo `meta.runAtUtc` (cùng RunResult + cùng UNVERIFIED → cùng bytes —
  property test 50 run); chart SVG (`charts.ts`): bậc thang bool/string,
  đường analog (downsample 100 ms), marker armed/deadline/resolved/failed,
  vùng vi phạm `never` tô màu; **hạn chế đã biết: vùng `notBefore` KHÔNG
  tô màu** — `ExpectationResult` không mang `notBeforeMs` (executor P3.3
  không ghi), chỉ có marker; tối đa 8 ref/chart.
- UNVERIFIED (`semantics.ts`): đọc `docs/semantics.md` lúc build báo cáo
  (B6) — file vắng → "không có danh sách", không lỗi; parse dòng
  `**UNVERIFIED.**` (bỏ `**` trước rồi mới bỏ `*` — thứ tự ngược làm
  mất ký tự, bug do test phát hiện).
- i18n (`i18n/vi.json`, `i18n/en.json`): mặc định `vi` (B11); nhãn trạng
  thái PASS/FAIL... giống nhau ở cả hai ngôn ngữ (test tách riêng key
  prose và key nhãn).
- CLI (`apps/cli/src/commands/test.ts|report.ts|req.ts`): `vcs test`
  (factory project thật ở CLI — `@vcs/testing` không được phụ thuộc
  `@vcs/project`/`@vcs/server`; obs type theo tên: `state`=string,
  `active|di|energized|moving|running`=bool, còn lại number),
  `vcs report build`, `vcs req import` (dùng `readCsvText` của
  `@vcs/importers` — trả `RawGrid`, dùng `grid.rows`).
- Quyết định tier B (P3.4): file test lỗi → kết quả ERROR tổng hợp
  `load:<file>` (TS-E006) để báo cáo thấy, không dừng lần chạy; không
  tìm thấy file test → exit 3; `--timescale` chỉ nhận `max` ở M3 (số →
  exit 3 + hướng dẫn P5.2); ERROR thắng FAIL (exit 2 > 1); `--operator`
  từ cờ hoặc env `VCS_OPERATOR`; project không load được → exit 3
  (§10.6 — không phải 2); UNVERIFIED tìm `docs/semantics.md` đi lên tối
  đa 8 cấp từ project dir; `results.json` không mang danh sách file
  nguồn nên HTML dựng lại bằng `vcs report build` khác HTML của
  `vcs test` ở mục 9 (mỗi lệnh bất biến byte trên đầu vào của nó);
  `validateRunResult` (zod) sắp xếp lại key theo thứ tự schema — so
  sánh HTML phải dùng giá trị đã validate.
- Mã đăng ký ở P3.4: TS-W020 (runner) + TS-E030 (runner nhận, §6.2).
  `docs/diagnostics.md` sinh lại: 90 mã.
- *Hay sai:* `pnpm install` trong worktree không cập nhật
  `pnpm-lock.yaml` khi thêm dep workspace mới (EPERM chown file tạm —
  gỡ bằng `chown root:root pnpm-lock.yaml` rồi `pnpm install
  --lockfile-only`, như P3.1); test CLI chạy sim thật (SoftPlc +
  motor_dol) trên bản sao `examples/motor-interlock` — project này dùng
  `stepMs`/`plcScanMs` 100 (không phải 10); `JSON.parse` trong test
  dùng `as` kiểu cụ thể (repo pattern), không dùng `expect.any`.
