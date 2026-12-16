# Kế hoạch VERIFY14-SCR — sửa VCS theo TIA cho 7 SCR VERIFY §14

> Trạng thái: ✅ ĐÃ DUYỆT — anh Tiến chốt A hết 2026-12-14 16:44 +07
> (docs/open-questions.md/OQ-455, OQ-456, OQ-457, OQ-463, OQ-464,
> OQ-465, OQ-466 đều ghi ĐÃ QUYẾT A). Triển khai liên tục, không chờ
> duyệt lại. Nhánh: `fix/verify14-scr` từ `origin/develop` 36034a5.
> Bằng chứng: docs/test/verify-14/v1/README.md cột "Kết quả thật"
> (đo PLCSIM Advanced V8.0 Update 1 + TIA V21.0, 2026-12-14).

## Mục lục

- [1. Phạm vi từng SCR](#1-phạm-vi-từng-scr)
- [2. Thứ tự + file chạm](#2-thứ-tự--file-chạm)
- [3. Thiết kế các mục lớn](#3-thiết-kế-các-mục-lớn)
- [4. Test + gate](#4-test--gate)
- [5. Rủi ro](#5-rủi-ro)

## 1. Phạm vi từng SCR

| SCR | Hành vi mới (A) | Golden/test chủ đích đổi |
|---|---|---|
| OQ-455 | `**` kết hợp trái (`2**3**2=64`); `DIV` infix → lỗi cú pháp | bảng B parser, `arith-power` |
| OQ-456 | TONR ET (và `_accum`) kẹp ở PT | `timer-tonr-over-pt` |
| OQ-457 | ET/Q timer cập nhật sống theo thời gian kể cả scan không gọi (đọc member instance); gọi đều không đổi kết quả | `timer-ton-not-called` |
| OQ-463 | Warm restart STOP→RUN: DB non-retentive về start value, field Retain giữ; khai báo Retain qua IR | test SoftPlc mới |
| OQ-464 | Convert BOOL_TO_SINT/USINT/UINT/UDINT, INT_TO_SINT/USINT/UINT/UDINT/TIME, TIME_TO_INT | test typecheck/intrinsics mới |
| OQ-465 | Comment `(* *)` lồng nhau đếm độ sâu | test lexer (D6/D7) |
| OQ-466 | Array OOB: fault dừng mô phỏng (STOP), có OB121 thì chạy OB121 rồi tiếp tục | `memory-array-oob-read/write` |

Ngoài phạm vi (ghi rõ, không stub im lặng): cú pháp khai báo Retain
trong nguồn SCL/SimaticML chưa có bằng chứng format từ TIA (chưa probe
generate-source của DB có Retain) — PR này làm lõi IR + runtime +
warm restart; đường khai báo từ nguồn là phase sau, mở OQ mới.
M area retentive range của TIA cũng chưa đo — warm restart PR này
chỉ áp cho DB (đúng bằng chứng #9), M giữ nguyên, ghi trong semantics.

## 2. Thứ tự + file chạm

1. Plan + docs/AMENDMENTS.md/C11 (trước code).
2. OQ-465 lexer (`scl/lexer.ts`) — nhỏ, độc lập.
3. OQ-455 parser (`scl/parser.ts`, bỏ Div khỏi mulExpr; power vòng
   lặp trái; unary minus vẫn gắn cơ số qua `unary→power` hiện tại —
   kiểm `-2.0 ** 2.0` parse thành `(-2.0) ** 2.0`), typecheck/lower
   bỏ nhánh DIV, spec §4.3.
4. OQ-464 typecheck `classifyIntrinsic` mở tập convert + kiểm
   intrinsics runtime đã xử lý kiểu đích mới (SInt/USInt/UInt/UDInt/
   Time đã có trong types.ts) + test biên tràn dấu.
5. OQ-456 handlers TONR kẹp ET/`_accum`.
6. OQ-457 timer live: handler ghi PT/IN vào instance khi gọi; khi
   đọc field ET/Q của instance timer, interpreter tính lại theo
   `_start/_running/_accum/PT/IN` + `nowMs` rồi ghi lại DB trước khi
   trả giá trị. Chỉ timer (TON/TOF/TP/TONR), chỉ đọc member.
7. OQ-466: interpreter ném `ProgrammingError` (ARRAY_RANGE) thay vì
   trả mặc định; SoftPlc bắt ở scan: có OB121 → chạy OB121 một lần,
   scan kết thúc, CPU RUN tiếp; không có → STOP (outputs theo
   `outputsOnStop`). Fault vẫn ghi `ARRAY_RANGE` kèm block/src.
   OB121 không còn bind như cyclic OB.
8. OQ-463: `IrField.retain`, SoftPlc.start() warm restart: mọi DB
   về start value trừ field retain (đệ quy struct/array); lần start
   đầu sau load/reset cũng áp (bộ nhớ đã init, vô hại trừ ghi tay
   trước start — đúng hành vi TIA modify-in-STOP).
9. Spec/semantics/OQ đóng + STATE sau merge.

## 3. Thiết kế các mục lớn

### OQ-457 timer live

Bằng chứng: chỉ TON, đọc `#tonNc.ET/Q` mỗi scan trong lúc không gọi
thì ET chạy tới PT, Q lên. Mô hình nhỏ nhất: tại điểm đọc field
ET/Q thuộc struct instance timer (nhận diện bằng field ẩn
`_start/_running` + PT/IN trong cùng struct), tính lại ET/Q theo
công thức handler tương ứng với IN/PT đã lưu lần gọi cuối và
`nowMs` hiện tại, ghi vào DB rồi trả. Gọi đều: handler đã ghi đúng
giá trị tại cùng `nowMs` nên đọc lại cho cùng kết quả. TP/TOF/TONR
áp cùng nguyên tắc (SUY ĐOÁN từ TON — ghi rõ trong semantics, chưa
đo riêng từng loại). Đọc qua watch/introspection ngoài scan: dùng
`nowMs` scan cuối — ghi giới hạn.

### OQ-466 array OOB → STOP / OB121

TIA: Area length error → Programming error → STOP nếu không OB121.
VCS: `recordArrayRange` đổi thành ném lỗi nội bộ mang fault info;
SoftPlc là nơi quyết định STOP/OB121 (interpreter thuần không biết
OB). Interpreter dùng độc lập (golden cũ) sẽ ném — golden đổi chủ
đích, ghi lý do. OB121 chạy tối đa một lần mỗi scan lỗi; lỗi trong
chính OB121 → STOP. Fault `ARRAY_RANGE` ghi một lần tại điểm lỗi.

### OQ-463 warm restart

`start()` từ STOP = warm restart: DB non-retentive về start value
(init hoặc 0/false), field `retain: true` giữ nguyên byte. Struct
lồng: retain ở field lá hoặc cả struct (giữ toàn bộ vùng). Array:
retain giữ toàn mảng. OB100 vẫn chạy sau start như hiện tại.
Snapshot/restore không đổi. Khai báo Retain từ SCL/SimaticML: phase
sau (OQ mới) vì chưa có bằng chứng format — IR đã sẵn sàng.

## 4. Test + gate

- Mỗi SCR: test đơn vị mới/sửa + golden chủ đích ghi lý do trong
  commit. Trước mỗi commit: lint + depcheck + typecheck + unit liên
  quan (log ra file, `echo $?` từng lệnh, không pipe tail).
- Gate cuối: lint, depcheck, typecheck, unit, integration, build,
  e2e nếu khả thi. Flake OQ-055 + ws B4: rerun.
- PR bằng gh CLI, CI xanh mới merge, cập nhật STATE sau merge.

## 5. Rủi ro

- Warm restart đổi hành vi mọi luồng stop→start hiện có (test cũ có
  thể dựa vào giữ trạng thái) — rà test đỏ, chỉ sửa kỳ vọng khi
  hành vi mới là chủ đích A.
- Timer live chạm đường đọc field nóng (bench) — chỉ tính lại khi
  struct có dấu timer và field là ET/Q; đo bench nếu nghi ngờ.
- Array OOB ném lỗi có thể lộ ở golden/example khác — rà toàn bộ
  test đỏ, phân loại chủ đích vs hồi quy.
