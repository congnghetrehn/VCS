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
