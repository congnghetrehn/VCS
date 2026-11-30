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
