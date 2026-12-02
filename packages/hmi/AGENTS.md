# `@vcs/hmi` (M4)

- Package thuần (docs/specs/M4-comms-and-hmi-spec.md/§11): schema zod, validate, compile binding, sanitizer SVG, thư viện symbol chuẩn, autobind, JSON tất định. **Không I/O, không thời gian thật** (AMENDMENTS B10) — chỉ import `schemas`, `expr` (ép bằng dependency-cruiser, rule `hmi-deps`).
- Biểu thức HMI = tập con M3 §5.1: không `@EQ.obs`, không `prev/rose/fell/changed/since` → `HMI-E004`; mọi lỗi `@vcs/expr` (TS-*) được map sang `HMI-E004`, giữ message/vị trí/hint. Ngữ cảnh bool chấp nhận bool|number; ngữ cảnh số yêu cầu number.
- Symbol states: ưu tiên trên→dưới, không khớp → trạng thái cuối; lỗi khi đánh giá được coi "không khớp", không bao giờ ném. `data-fill-state` trên `<g>` áp cho mọi hình con.
- Sanitizer (§11.8): parser XML/SVG thu nhỏ tự viết, allowlist phần tử/thuộc tính; vi phạm → `HMI-E005`, symbol không render. `javascript:`/`data:` bị chặn kể cả mã hóa bằng thực thể.
- Thư viện chuẩn = Phụ lục B (11 symbol; `pipe` là polyline, không phải symbol). Chuẩn riêng của công ty (tier C C3) chưa có — gap ở docs/open-questions.md/OQ-417.
- Autobind (§11.5): chỉ bind input có role tương ứng; `motor.fault` ưu tiên `not $EQ.overloadOk` → `$EQ.faultTag` → `not $EQ.vfdFaultOk`; level silo/tank không autobind (observable). Expr sinh ra mang id thiết bị cụ thể (`$CR01.runFb`).
- JSON tất định: thứ tự khóa cố định, 2 spaces, LF, số hình học làm tròn 2 chữ số thập phân; cùng nội dung → byte-identical.
- Luồng nạp màn hình: `parseScreenJson` → `resolveScreenInputs` (autobind) → `compileScreenBindings` → `validateScreen` (gộp cả ba bước kiểm).
- *Hay sai:* `round` của `@vcs/expr` chỉ nhận 1 đối số (không có số chữ số thập phân); chia 0 trong expr trả 0 chứ không ném; `compileAst` trả thêm lỗi kiểu kéo theo khi ref thiếu (2 diagnostic cho một lỗi gốc là bình thường).
