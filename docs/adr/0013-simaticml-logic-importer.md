# ADR-0013: SimaticML importer mode `logic` — SCL dựng lại + FlgNet→IR trực tiếp (P5.8)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — P5.8, 2026-12-11
- **Ngày:** 2026-12-11
- **Người quyết định:** AI theo plan P5.8 đã duyệt (tier C A/A/A của owner: OQ-442/443/444)
- **Người đề xuất:** AI (P5.8)
- **Liên quan:** docs/plans/P5.8-plan.md; docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.5–§9.6, §9.9; docs/open-questions.md/OQ-442–OQ-448; docs/facts/simaticml-v21.md

## Bối cảnh

Mode `symbols` (P5.7) chỉ import interface/tag. Mode `logic` phải đưa code
thực thi (SCL/LAD/FBD) thành IR để SoftPlc chạy được, từ 10 file thật T-003
V21 rất mỏng: SCL chỉ 3 câu lệnh (FB_Motor 2, FC_Calc 1), LAD chỉ
Contact/Coil/Call (OB1, FB_Valve), không timer/counter/STL/FBD. Spec §9.6
viện dẫn "Phụ lục A của M1" làm bảng instruction map — phụ lục này không
tồn tại (OQ-445, SCR). Cần chốt: SCL xử lý thế nào, LAD/FBD hạ ra sao,
lệnh lạ thì sao, và global/instance DB giải quyết thế nào.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **SCL: dựng lại text → chạy pipeline M1 có sẵn** | Không parser mới; diagnostic SCL-* gốc giữ nguyên; typecheck/lower M1 đã kiểm chứng | Cần bọc text thành file đầy đủ (interface + BEGIN/END) + remap diagnostic về XML qua tokenMap | Trung bình — wrapper phải đúng `bodyStartLine`, stub phải cắt text giữ nguyên số dòng |
| B. SCL: viết parser/lower riêng cho StructuredText | Không cần wrapper/remap | Trùng lặp toàn bộ M1; hai nguồn sự thật cho cùng ngữ nghĩa | Cao — sai lệch với M1 khó phát hiện |
| C. **FlgNet→IR trực tiếp (không qua LAD JSON M1)** | Đúng spec §9.6 (cấm qua JSON LAD); đồ thị pin + topo sort rõ ràng | Phải tự xử EN/ENO, temp cho output hộp, OR nhiều wire vào 1 pin | Trung bình — đã có lower LAD M1 §5.2 làm mẫu ngữ nghĩa |
| D. FlgNet→LAD JSON M1→IR | Tái dùng lower LAD M1 | Spec §9.6 cấm; LAD JSON không biểu diễn được Call FB/FC + instance DB | Cao — vi phạm spec |
| E. **Lệnh lạ → SML-U003 ồn ào + `--on-unsupported` (mặc định `skip`)** | Không chạy sai im lặng; stub opt-in qua sentinel `callSys __SML_UNSUPPORTED__` → `RuntimeFault SYS_UNSUPPORTED` | Block chứa lệnh lạ bị bỏ cả block ở chế độ mặc định | Thấp — đúng spec §9.1/§9.6/§18 |
| F. Lệnh lạ → đoán cấu trúc / bỏ qua im lặng | Import "chạy được" nhiều hơn | Sai im lặng — vi phạm nguyên tắc 1 (sự thật trước tiện lợi) | Cao — bằng chứng FAT sai mà trông đúng |

## Quyết định

1. **SCL (A):** `reconstructSclText` dựng lại text từ `StructuredText`
   (Token nguyên văn, Blank/NewLine 1 space/LF, `@Num` khi có; Access
   Local/Global/LiteralConstant; Call theo hình dạng CallInfo như FlgNet;
   comment giữ nguyên), bọc thành file đầy đủ bằng `wrapSclBlock`
   (interface VAR_* + `BEGIN` + thân + `END_*`), biên dịch bằng
   `compileScl` của M1. Diagnostic SCL-* giữ nguyên code/message, remap
   file/line/col về XML qua `tokenMap` (UId → vị trí XML) với offset
   `bodyStartLine`.
2. **SCL stub (B8):** chỉ call ở vị trí *câu lệnh* mới stub được: cắt text
   thành khoảng trắng giữ nguyên số dòng (`blankSpan`), biên dịch lại, chèn
   sentinel `callSys __SML_UNSUPPORTED__` trước câu lệnh IR đầu tiên sau
   dòng đã cắt. Call ở vị trí *biểu thức* + stub → fallback skip cả block +
   SML-U003. Sentinel hoisting vào IF là giới hạn đã biết (ghi trong code):
   fault có thể kích hoạt cả khi nhánh không chạy — ồn ào, không im lặng.
3. **FlgNet (C):** `parseFlgNet` → đồ thị pin (`Parts` + `Wires`,
   Powerrail = `true` hằng, nhiều wire vào 1 pin = OR) → topo sort Kahn
   ổn định theo thứ tự Parts → `lowerPinGraph` → `IrStmt[]`.
   `IdentCon` là nguồn giá trị chỉ khi wire không có nguồn xác định
   (Powerrail/out-pin); khi wire có nguồn out-pin thì IdentCon là đích ghi
   (`varSink`); Powerrail + IdentCon → SML-E010. UId trùng giữa các mạng
   (FB_Valve dùng lại 21–23) → `srcMap` khóa theo `${networkIndex}:${uid}`.
4. **Ngữ nghĩa hạ (theo M1 §5.2 + Siemens):** Call FB/FC bọc `if (en)`
   khi en không phải hằng true (EN=false → không chạy); hộp chuẩn
   (TON…) LUÔN `callSys` mỗi scan, không bọc `if EN`, `eno = en`;
   timer/counter luôn gọi mỗi scan, IN từ `inputs.IN`; compare là biểu
   thức thuần (`out = en AND cmp`); math/move/convert/norm/scale/limit/
   minmax chỉ chạy khi EN. Output hộp/call qua temp `__flg_<uid>_<pin>`
   (khai VAR_TEMP) khi nuôi pin trong, ghi thẳng varSink khi chỉ nuôi biến;
   `convertIfNeeded` chỉ widening, khác → SML-E010.
5. **Lệnh lạ (E):** Part/Call không có trong instruction map (suy từ M1
   §3 + §5.1 BoxFn + std lib — OQ-445) → SML-U003 theo `--on-unsupported`:
   `skip` (mặc định, bỏ block), `stub` (sentinel + fail-safe: output Bool
   = false, Coil không ghi), `fail` (throw). Stub pre-pass trước vòng hạ
   chính (wire chạm pin của Part lạ không tạo cạnh topo).
6. **Global/instance DB:** `resolveGlobal` hai tầng — DB đã convert trước
   (`dbField` + path chuẩn hóa theo layout IrDb), rồi tag PLC
   (1 thành phần → abs/absDb; tag `sym:`/String không phân giải → E010).
   InstanceDB hộp chuẩn (TON…) → IrDb từ def layout + size; member kiểu
   TON trong FB → struct từ def layout (multi-instance) — `parseDatatype`
   coi tên hộp chuẩn không ngoặc là kiểu `udt`.
7. **Thứ tự file XML:** `fast-xml-parser` không `preserveOrder` nên nhóm
   con theo tên tag, mất thứ tự tài liệu — `xml.ts` sắp lại `children`
   theo (line, col) từ metadata parser. Đây là bug thật tìm ra khi SCL
   dựng lại sai thứ tự token.
8. **Hợp nhất + C2/C3:** `compileProject` inject IrBlock logic import vào
   ctx TRƯỚC SCL/LAD viết tay; E020 pre-scan mở rộng sang FB/FC/OB logic
   (viết tay thắng); `discoverPlcFiles`/`compilePlcDir` nhận
   `plc/import/**/*.xml` đệ quy (`vcs run`); `vcs tia import` mode
   `logic`/`all` ghi `plc/generated/*.scl` (SCL dựng lại + render đơn giản
   cho LAD/FBD qua `renderIrAsScl`).

## Hệ quả

- Không parser SCL mới, không dependency mới, không đổi đồ thị phụ thuộc.
- Diagnostics mới: SML-E010 (mạng FlgNet không hợp lệ), SML-U003 (lệnh
  chưa hỗ trợ) — catalog 156 → 158 mã.
- Golden trace file thật (plan §5 bảng 6): Motor_Run=1, Tag_6=13,
  Opened=1 — kiểm bằng `logic-real.test.ts` (local-only) + integration
  local-only (mode all 4/4 block, 8 networks, 6 converted).
- Giới hạn còn lại: timer/counter/STL/FBD chỉ có fixture tổng hợp (mẫu
  thật không có); tên Part/pin suy từ M1 có thể lệch tên thật của Siemens
  (vd `NORM_X` vs `NormX`) — Part lạ → U003 ồn ào thay vì đoán (OQ-445);
  render SCL đơn giản không đảm bảo biên dịch lại được.
- Follow-up (không chặn): mẫu giàu hơn (OQ-442), hồi quy V19 khi có file
  thật (OQ-435), XSD (OQ-436), spike S3, `isValidAddressLight` thiếu
  `DBL`.
