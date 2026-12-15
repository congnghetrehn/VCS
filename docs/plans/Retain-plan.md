# Kế hoạch triển khai khai báo Retain (đóng docs/open-questions.md/OQ-467)

> Plan độc lập, soạn 2026-12-15 sau buổi rig đo probe OQ-467.
> Trạng thái: ✅ ĐÃ DUYỆT 2026-12-15 10:00 +07 — chủ sản phẩm chọn A cả 3 câu tier C (Phụ lục B): gộp ba đường một phase; M range khai YAML `simulation.retentiveMBytes` mặc định 0; cú pháp chưa đo → diagnostic rõ + OQ.
> Nhánh đề xuất: `m5/retain-decl` (một PR vào develop).
> Nền đã kiểm: `origin/develop` = `dddd67c` (unit 4.999, diagnostics 160).
> Mọi khẳng định code dưới đây đọc từ worktree develop `dddd67c`.

## Mục lục

- [1. Đọc](#1-đọc)
- [2. Tóm tắt hiểu biết (≤ 8 dòng)](#2-tóm-tắt-hiểu-biết--8-dòng)
- [3. Bằng chứng đã đo](#3-bằng-chứng-đã-đo)
- [4. Hiện trạng code](#4-hiện-trạng-code)
- [5. Phạm vi](#5-phạm-vi)
- [6. Thiết kế](#6-thiết-kế)
- [7. Chưa biết / chưa đo — xử lý không bịa](#7-chưa-biết--chưa-đo--xử-lý-không-bịa)
- [8. Test target + gate](#8-test-target--gate)
- [9. Rủi ro top-3](#9-rủi-ro-top-3)
- [10. File mới / sửa + ước lượng](#10-file-mới--sửa--ước-lượng)
- [11. Thứ tự commit](#11-thứ-tự-commit)
- [Phụ lục A. Điểm dừng](#phụ-lục-a-điểm-dừng)
- [Phụ lục B. Câu hỏi cho anh Tiến (tier C)](#phụ-lục-b-câu-hỏi-cho-anh-tiến-tier-c)

## 1. Đọc

- docs/open-questions.md/OQ-467 (probe xong 2026-12-15), OQ-463 (lõi
  warm restart đã triển khai PR #104), docs/semantics.md/§16.
- File mẫu thật từ rig: `DB_RetProbe.db`, `FB_RetProbe.scl`
  (generate source TIA V21), XML `DB_RetProbe.xml`/`FB_RetProbe.xml`
  (tia-export). Mẫu của dự án, không phải dữ liệu khách hàng — đưa
  vào fixture được.

## 2. Tóm tắt hiểu biết (≤ 8 dòng)

Lõi warm restart đã có: `IrField.retain` + `softplc.start()` giữ field
retain, DB non-retain về start value. Thiếu đúng ba đường khai báo:
parser SCL chưa biết `VAR RETAIN`/`NON_RETAIN` (và chưa parse dạng DB
generate-source), importer SimaticML chưa đọc `Remanence="Retain"`,
vùng M chưa có khái niệm retentive range (hiện giữ nguyên toàn bộ M
qua warm restart — sai theo phép đo: ngoài vùng phải về 0). Phase này
nối ba đường đó vào lõi sẵn có, không đổi ngữ nghĩa runtime ngoài M.

## 3. Bằng chứng đã đo

Rig V21, 2026-12-15 (docs/open-questions.md/OQ-467):

- **SCL DB:** `DATA_BLOCK "DB_RetProbe" { S7_Optimized_Access :=
  'TRUE' } VERSION : 0.1 NON_RETAIN VAR RETAIN r_bool/r_int/r_real
  END_VAR VAR n_int END_VAR BEGIN END_DATA_BLOCK`. Lưu ý start value
  `r_int=123` không xuất hiện trong nguồn generate.
- **SCL FB:** `FUNCTION_BLOCK "FB_RetProbe" {attrs} VERSION : 0.1
  VAR RETAIN stat_ret END_VAR VAR stat_norm END_VAR BEGIN
  END_FUNCTION_BLOCK` (không có dòng cấp block).
- **SimaticML:** `Member` retentive có `Remanence="Retain"`, member
  thường không có thuộc tính — cả DB (Section Static) lẫn FB.
- **M retentive:** nút Retain trong PLC tag table, 128 byte từ MB0;
  `%MW100=12345` giữ qua STOP→RUN, `%MW200=2222` về 0. Mặc định
  trước khi đặt: 0 byte. Hộp thoại còn có SIMATIC timers/counters
  retentive (đo được 0, chưa đo hành vi).

## 4. Hiện trạng code

- `packages/runtime-iec/src/ir.ts:51` — `IrField.retain?: boolean` đã
  có; `IrVar` (interface FB) **chưa** có retain.
- `packages/runtime-iec/src/softplc.ts` `start()` — warm restart DB
  theo `field.retain` (kể cả struct lồng, Bool theo bit); comment ghi
  rõ "M area giữ nguyên (retentive range chưa đo)" — nay đã đo.
  Vùng M là `MemoryArea` (`#mem.m`), địa chỉ tuyệt đối qua tagmap.
- `packages/vendor-siemens/src/scl/lexer.ts` — keyword VAR_INPUT/
  OUTPUT/IN_OUT/VAR/TEMP/CONSTANT; chưa có RETAIN/NON_RETAIN.
  `ast.ts` — `VarSection.kind` chưa có `VAR_RETAIN`; `DbBlock` chỉ
  có dạng fbName hoặc `STRUCT...END_STRUCT`, chưa có dạng
  generate-source (attrs `{...}`, `VERSION`, `NON_RETAIN`, VAR
  sections, `BEGIN` rỗng). Parser FB/FC cũng chưa thấy xử lý attrs/
  VERSION (grep không có `S7_Optimized`/`VERSION` trong scl/).
- `packages/vendor-siemens/src/scl/typecheck.ts` — `LayoutFieldDecl`
  chưa có retain; `layoutIrFields`/`layoutIrDbFields` chưa chép
  retain sang IrField. FB static đi qua `iface.static.map(toDecl)`
  (dòng 709) thành struct instance DB.
- `packages/vendor-siemens/src/simaticml/interface.ts` —
  `SimaticMember` chưa có remanence; `convert.ts` member→IrType/
  IrField chưa truyền retain.
- `packages/schemas/src/project.ts` — YAML chưa có chỗ khai retentive
  range cho M (simulation chỉ có stepMs/plcScanMs/timeScale).

## 5. Phạm vi

**Trong:** (1) SCL `VAR RETAIN` cho FB static + DB; `NON_RETAIN` cấp
block DB; dạng DB/FB generate-source tối thiểu để đọc đúng hai file
mẫu thật (attrs, VERSION). (2) SimaticML `Remanence="Retain"` →
IrField.retain. (3) M retentive range: khai báo + warm restart xóa M
ngoài vùng, giữ trong vùng. (4) Fixture từ mẫu thật + golden test
warm restart ba đường. (5) Cập nhật docs/semantics.md/§16 +
đóng OQ-467.

**Ngoài:** SIMATIC timer/counter retentive (chưa đo hành vi);
`RETAIN` cấp block cho cả DB (chưa đo cú pháp — mục 7); Retain trong
UDT/struct lồng qua SimaticML children (chỉ làm nếu mẫu có — mẫu
không có, để diagnostic); UI cấu hình retentive range; PLCSIM thật
(P5.4/P5.9b).

## 6. Thiết kế

### 6.1 SCL parser + AST + typecheck

- Lexer: thêm keyword `RETAIN`, `NON_RETAIN` (cẩn thận: `VAR RETAIN`
  là hai token; biến tên `retain` của người dùng — kiểm quy ước
  keyword hiện tại có chặn tên biến trùng không, test kèm).
- AST: `VarSection.kind` thêm `'VAR_RETAIN'`; `DbBlock` thêm
  `sections?: VarSection[]` + `nonRetain?: boolean` cho dạng
  generate-source; giữ nguyên dạng STRUCT cũ.
- Parser: FB/FC/DB chấp nhận attrs `{ ... }` + `VERSION : x.y` ở đầu
  block (bỏ qua nội dung attrs nhưng parse đúng cú pháp; attrs lạ
  không đoán nghĩa). DB dạng mới: `[NON_RETAIN] (VAR|VAR RETAIN
  ... END_VAR)+ [BEGIN init] END_DATA_BLOCK`.
- Typecheck: `VAR_RETAIN` chỉ hợp lệ ở FB (static) và DB; ở FC hoặc
  VAR_INPUT... → diagnostic lỗi rõ (mã mới hoặc SCL-U001 mở rộng —
  xem mục 10). `IrVar` thêm `retain?: boolean`; `LayoutFieldDecl`
  thêm retain; `layoutIrFields`/`layoutIrDbFields` chép sang
  IrField. Instance DB của FB nhận retain qua đường static→struct
  sẵn có.

### 6.2 SimaticML importer

- `SimaticMember` thêm `remanence?: string` (chuỗi gốc);
  interface.ts đọc thuộc tính `Remanence`.
- convert.ts: `Remanence="Retain"` → retain=true; không có thuộc
  tính → false; giá trị khác → diagnostic warning rõ + coi như
  non-retain (không đoán, mục 7). Áp cho DB global + FB static
  (instance DB). Member lồng (children) có Remanence → warning
  chưa hỗ trợ, không im lặng bỏ.

### 6.3 M retentive range

- Khai báo: theo quyết định tier C câu 2 (Phụ lục B). Mặc định đề
  xuất YAML `simulation.retentiveMBytes: number` (0 = như TIA mặc
  định đo được), schema zod + validate ≥ 0 nguyên.
- Runtime: SoftPlc nhận `retentiveMBytes`; `start()` (warm restart)
  xóa `#mem.m` từ byte `retentiveMBytes` trở đi, giữ `[0, N)`.
  Cold reset giữ nguyên hành vi cũ (về init toàn bộ).
- **Đổi hành vi:** hiện M giữ nguyên toàn bộ qua warm restart; sau
  phase này mặc định 0 byte sẽ xóa toàn bộ M — đúng TIA mặc định đã
  đo, nhưng là thay đổi thấy được với project cũ dựa vào hành vi cũ.
  Ghi rõ trong STATE + semantics; tier C câu 1/2 quyết.

### 6.4 Fixture + golden

- Fixture mới từ mẫu thật (DB_RetProbe.db/.scl, hai XML) vào
  `packages/vendor-siemens/src/simaticml/__fixtures__/` hoặc thư mục
  fixture SCL tương ứng; ghi nguồn gốc rig V21 2026-12-15.
- Golden tính tay: DB r_int=777, n_int=555 → STOP→RUN → r_int=777,
  n_int=start; FB stat_ret/stat_norm tương tự; M: MW100/MW200 với
  retentiveMBytes=128 đúng số đo rig (12345 giữ, 2222→0) và với 0
  (cả hai về 0).

## 7. Chưa biết / chưa đo — xử lý không bịa

- `RETAIN` cấp block (cả DB retentive) viết thế nào trong SCL:
  chưa đo. Gặp token `RETAIN` đứng một mình cấp block → diagnostic
  "chưa hỗ trợ, chưa đo format" thay vì đoán; ghi OQ mới chờ probe.
- `Remanence` có giá trị nào khác `"Retain"` không (vd
  `"NonRetain"`): chưa đo → warning + non-retain, ghi vào report
  import để lộ ra.
- M retentive range trong SimaticML tag table ghi ra sao: chưa xuất
  mẫu → phase này không import từ tag table; tier C câu 2.
- Start value không xuất hiện trong generate source DB mẫu: không
  kết luận TIA luôn bỏ; parser vẫn nhận init nếu có.
- SIMATIC timers/counters retentive: ngoài phạm vi, ghi OQ.

## 8. Test target + gate

- Unit mới ước ~25–40: lexer/parser VAR RETAIN + NON_RETAIN + attrs/
  VERSION; typecheck retain→IrField (DB, FB instance); SimaticML
  Remanence ba ca (Retain/không có/giá trị lạ); warm restart golden
  ba đường; M range biên (0, 128, đúng biên byte 127/128).
- Gate đủ: lint + typecheck + depcheck + unit + integration +
  review:cheats + build; e2e không đổi UI nên chỉ chạy nếu gate
  chuẩn yêu cầu. Log ra file + echo $? từng lệnh.
- Không sửa golden/expectation cũ; test cũ nào dựa vào "M giữ
  nguyên" mà đỏ thì dừng báo, không sửa kỳ vọng lặng lẽ.

## 9. Rủi ro top-3

1. **Đổi hành vi M mặc định** làm project/test cũ lệch — giảm bằng
   tier C quyết trước + quét test liên quan warm restart trước khi
   code.
2. **Keyword RETAIN va tên biến người dùng** — kiểm lexer hiện tại
   và thêm test biến tên `retain`/`non_retain`.
3. **Dạng DB generate-source kéo theo cú pháp phụ** (attrs lạ,
   VERSION dạng khác) — chỉ parse đúng mẫu đã đo, phần lạ →
   diagnostic, không mở rộng đoán.

## 10. File mới / sửa + ước lượng

Sửa ~10–12 file: scl/lexer.ts, scl/ast.ts, scl/parser.ts,
scl/typecheck.ts, runtime-iec/ir.ts, runtime-iec/softplc.ts,
simaticml/interface.ts, simaticml/convert.ts, schemas/project.ts,
docs/semantics.md, docs/open-questions.md (+ STATE khi merge).
Fixture mới 4 file mẫu thật. Diagnostics mới ước 1–2 mã (VAR_RETAIN
sai vị trí; Remanence giá trị lạ) — đăng ký catalog, diagnostics
160 → 161/162. Độ lớn: một phase nhỏ, một PR.

## 11. Thứ tự commit

1. Fixture mẫu thật + test đỏ (parser/importer/warm restart).
2. SCL lexer/AST/parser/typecheck + IrVar/LayoutFieldDecl retain.
3. SimaticML Remanence.
4. M retentive range (schema + runtime).
5. Docs semantics/OQ-467 đóng + diagnostics catalog.
Gate đủ trước mỗi commit; PR vào develop, CI dispatch xanh mới merge.

## Phụ lục A. Điểm dừng

- Test cũ đỏ vì hành vi M mới → dừng, báo anh, không sửa kỳ vọng.
- Mẫu thật parse không qua vì cú pháp phụ chưa đo → dừng ở diagnostic
  rõ, ghi OQ, không đoán cú pháp.
- Gate hỏng 3 lần cùng gốc → dừng đề xuất thu hẹp.

## Phụ lục B. Câu hỏi cho anh Tiến (tier C)

**Câu 1 — Phạm vi phase:** (A) Gộp cả ba đường (SCL + SimaticML + M
retentive) một phase một PR — bằng chứng đủ cả ba, lõi runtime đã
sẵn, M là phần duy nhất đổi hành vi. (B) Tách M retentive sang phase
sau, phase này chỉ khai báo DB/FB — nhỏ hơn nhưng warm restart M vẫn
sai so với TIA thêm một thời gian. *Đề xuất A.*

**Câu 2 — M retentive range khai ở đâu:** (A) YAML project
`simulation.retentiveMBytes`, mặc định 0 đúng TIA — đơn giản, dùng
được ngay, import tag table bổ sung sau khi có mẫu. (B) Chỉ import
từ SimaticML tag table — đúng nguồn TIA nhất nhưng chưa có mẫu xuất,
phải chờ probe rig nữa và project viết tay không khai được.
(C) Cả hai, YAML thắng khi xung đột. *Đề xuất A.*

**Câu 3 — Cú pháp chưa đo (`RETAIN` cấp block, `Remanence` giá trị
lạ):** (A) Diagnostic rõ "chưa hỗ trợ/chưa đo" + ghi OQ chờ probe —
không bịa, đúng nguyên tắc dự án. (B) Đoán theo đối xứng
(`RETAIN` cấp block = mọi field retain) kèm cờ VERIFY — chạy được
ngay nhưng rủi ro sai im lặng đúng ca FAT. *Đề xuất A.*
