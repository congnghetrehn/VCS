# HOTFIX 2026-12-24 — Triage Problems (34) + regression gate

> Anh Tiến chốt 2026-12-24 16:32 +07: "Em tự dựng lại trên VM, triage
> Problems (34) và thêm regression vào gate — không cần quyền tab";
> xác nhận chạy code clone `origin/develop` `e720471` 16:36 cùng ngày
> (cài dependencies, server/test/gate độc lập, sửa báo sai + "Tới nguồn",
> regression, push `fix/problems-triage-regression`, PR + merge `develop`
> khi CI xanh; không chạm `main`, gate nặng xếp sau P6.6.2).
> Số OQ/STATE dự kiến: OQ-684+, STATE §86 (P6.6.2 đang giữ OQ-680…683,
> §85 — đánh số lại khi tích hợp nếu develop đã tiến).

## 1. Tái hiện (ĐÃ CHẠY trên VM, bản sao tạm, server/API/WS thật)

Dock Problems = WS topic `problems` ← `ProjectSession.problems()`
(`apps/server/src/project-session.ts:408`, gộp 18 nguồn diagnostics).
Repro: `vcs serve <bản sao tạm examples/...> --no-comms`, WS hello
protocol 2 + subscribe `problems`, lấy snapshot — đúng dữ liệu dock hiện.

| Project mẫu      | Tổng   | Phân rã                                                    |
| ---------------- | ------ | ---------------------------------------------------------- |
| crusher-sequence | **33** | error REF-E001 ×3, warning CON-W006 ×23, warning DR-008 ×7 |
| hello-tags       | **0**  | —                                                          |
| motor-interlock  | **57** | error VF-E001 ×52, warning CON-W006 ×5                     |

Chênh 33 so với 34 anh thấy trên kit: ĐÃ KIỂM chạy lại crusher **không**
`--no-comms` vẫn 33. SUY ĐOÁN: kit của anh là build cũ hơn `e720471`
(kit webapp 24/12 ghi develop `535e471` P6.5.2) và/hoặc trạng thái
project trên máy anh khác bản sao sạch (`.vcs/`, baseline). Không có
bằng chứng để khẳng định mục thứ 34 là gì; 33 mục trên bản sạch được
triage đủ dưới đây, golden regression khóa trạng thái bản sạch từ nay.

## 2. Triage từng mục

### 2.1 crusher-sequence — 3 error REF-E001: BÁO SAI (lớp nhận diện loại file)

`io/ce-profile.yaml:8:9` tag `'Tag'`, `:10:15` tag `'Condition'`,
`:13:14` equipment `'5'`. `causeColumns.tag/condition` là **tên header
cột** trong Excel C&E, `effectHeaderRows.equipment: 5` là **số hàng**
header — không phải tham chiếu tag/equipment
(`packages/schemas/src/ce-profile.ts`). Nguyên nhân:
`packages/analysis/src/graph.ts` `classify()` không nhận diện
`io/ce-profile.yaml` → `generic` → `scanNode()` thấy khóa
`tag`/`condition` (EXPR_KEYS)/`equipment` là tạo cạnh tham chiếu.
Cùng lớp: `io/import-profile.yaml` `mapping: {tag: 'Tag Name',
equipment: 'Equipment', controller: ...}` là tên cột CSV/XLSX
(`packages/schemas/src/import-profile.ts`) — chưa có trong mẫu nhưng
project thật import IO list xong là dính. Ngược lại `twin/twin.yaml`
khóa `tag`/`equipment` là tham chiếu thật (rename phải cập nhật) —
generic scan ở đó đúng, không được tắt.

**Sửa:** `classify()` nhận diện `io/ce-profile.yaml|yml` +
`io/import-profile.yaml|yml` là `profile` → không quét generic
(file entity vẫn có cho where-used cấp file). Rename tag/equipment
không được sửa header `"Tag"`. Generic file khác khóa `tag` treo thật
vẫn REF-E001.

### 2.2 crusher-sequence — 23 warning CON-W006

- **21 tag lệnh** `START_/STOP_/RESET_<EQ>` (AF01, BC01, BC02, BC03,
  CR01, FN01, OP01 × 3): chưa gán `equipment` trong `tags/tags.yaml`.
  Phân loại: **thiếu sót dữ liệu mẫu, sửa được** — tag lệnh của thiết
  bị nào thì gán thiết bị đó (bindings pulse đúng thiết bị tương ứng).
  Sửa cả `examples/crusher-sequence/tags/tags.yaml` lẫn template
  `DEMO_TAGS_YAML` trong `scripts/gen-ce-fixture.ts` để sinh lại không
  revert. Nếu gán làm lệch `bindings.expected.yaml`/hash chạy mẫu
  (kiểm bằng test + `vcs run --hash` trước/sau) thì revert phần gán,
  chuyển 21 mục vào allowlist golden kèm lý do — không sửa kỳ vọng
  test cho xanh.
- **`ESTOP_OK` chưa gán thiết bị**: tag an toàn toàn hệ, không thuộc
  một thiết bị. **Cảnh báo thật, kỳ vọng ở mẫu** → allowlist golden
  kèm lý do. Cơ chế khai "tag hệ thống, cố ý không gán" chưa có —
  OQ-684.
- **`BIN01` không tín hiệu**: `signals: {}` chủ đích B62, ghi rõ ở đầu
  `plant/equipment.yaml` (level switch là LSH01/LSHH01 riêng).
  **Cảnh báo thật, kỳ vọng ở mẫu** → allowlist golden kèm lý do B62.

### 2.3 crusher-sequence — 7 warning DR-008: cảnh báo thật, fixture demo chủ đích

AF01/CR01/BC01/BC02/BC03/FN01/OP01 trip chốt trong C&E nhưng ma trận
không có effect/cell reset (tag `RESET_<EQ>` có tồn tại và bindings
dùng, nhưng luật DR-008 xét ma trận). E2E
`apps/web/e2e/data-design-review.spec.ts` kỳ vọng đúng 7 finding này
để demo accept/revoke — **không** suppress/acceptance trong mẫu,
allowlist golden kèm lý do. Đường xử lý đúng cho project thật là
acceptance design-review kèm lý do (hint đã nói) hoặc bổ sung reset
effect vào ma trận.

### 2.4 motor-interlock — 52 error VF-E001: BÁO SAI (trùng namespace `scenarios/`)

`scenarios/{a-normal-overload,b-no-feedback,c-local-mode,
d-contactor-stuck}.yaml` là **plant scenario M2**
(`name/simulation/steps/expects`, CLI `vcs plant` vẫn chạy, test
`apps/cli/src/commands/plant.test.ts`). `apps/server/src/
verify-service.ts` parse **mọi** `scenarios/*.yaml` thành verify
template (`kind: template`, P6.3) → 13 lỗi schema × 4 file = 52
VF-E001. Cùng lớp nhận diện loại file như 2.1.

**Sửa:** verify-service phân biệt hình dạng: file có `kind` → template
(parse + lỗi như cũ); file đúng hình plant scenario legacy
(`name` + `steps` + (`expects` hoặc `simulation`), không `kind`) →
bỏ qua không diagnostic (đã có consumer CLI riêng); hình dạng khác
không khớp cả hai → vẫn parse template và báo lỗi (không im lặng
nuốt file hỏng/gõ sai). Rà `builder-service.ts` `builderSourceOf`
(`scenarios/` → `template`) cùng lớp: builder summaries không vào
dock Problems, nhưng nếu phân biệt được bằng nội dung tại điểm đọc
thì sửa cùng; nếu không, ghi OQ thay vì đoán.

### 2.5 motor-interlock — 5 warning CON-W006: cảnh báo thật, kỳ vọng ở mẫu

`FAULT_LAMP/PERM/RESET_PB/START_PB/STOP_OK` chưa gán thiết bị.
`tags/tags.yaml` ghi "M1 §13 nguyên văn" — không sửa mẫu lệch spec
để làm đẹp Problems. Allowlist golden kèm lý do (tag panel/hệ thống
của motor M01 duy nhất, mẫu nguyên văn spec). Cơ chế khai cố ý
không gán: OQ-684.

### 2.6 hello-tags — 0 mục. Khóa golden 0/0.

## 3. "Tới nguồn" nhảy sai/ngõ cụt

`apps/web/src/ui/DiagnosticList.tsx` `problemTarget()` map theo tiền
tố thư mục; `io/` không khớp → mặc định `/data/refs`, không truyền
file/dòng → user bị thả vào danh sách entity không chọn sẵn, entity
treo thì không tồn tại để chọn.

**Sửa:**

- `io/ce-profile.yaml` (+ file C&E `io/CE_matrix.*`) → `/data/ce`;
  `io/import-profile.yaml` + `io/` còn lại → `/data/import`;
  bổ sung tiền tố còn thiếu có màn đích rõ: `alarms/` → màn alarm,
  `twin/` → màn twin, `training/` → màn training, `fat/` → màn FAT,
  `sequences/` → màn sequence/verify, `scenarios/` → màn verify
  library, `verify/` → màn verify, `sources/` → `/data/sources`,
  `run/` → màn run, `process/` → màn process (đối chiếu route thật
  trong `apps/web/src/modules/index.ts`, route nào không tồn tại thì
  không bịa).
- Mọi cú nhảy mang query ngữ cảnh `?src=<file>&line=<n>` (khi có).
  Màn đích tiêu thụ ngữ cảnh trong phạm vi: `DataRefsView` đọc
  `src` → lọc/chọn sẵn entity thuộc file đó + hiện banner nguồn
  (`data-testid="refs-source-context"`); các màn legacy ít nhất
  không vỡ vì query lạ. Không map được file → **không hiện nút**
  (thay vì thả vào refs); file vẫn hiện trong dòng diagnostic.
- Help 3 lớp: cập nhật mục Problems/diagnostic jump nếu nội dung
  hiện tại mô tả hành vi cũ; screenshot chỉ khi màn đổi hình thức.

## 4. Regression vào gate

1. **Golden Problems project mẫu** (`apps/server/src/
problems-golden.test.ts`): copy tạm từng example, mở
   `ProjectSession` thật (`noComms: true`), `session.problems()`:
   error phải = 0 cho cả 3 mẫu; warning phải khớp **đúng allowlist
   tường minh** từng mục (code + khóa nhận diện trong message) kèm
   lý do viết trong test — crusher: DR-008 ×7 (demo design-review),
   CON-W006 `ESTOP_OK` (tag hệ thống), CON-W006 `BIN01` (B62);
   motor: CON-W006 ×5 (M1 §13 nguyên văn); hello: rỗng. Cấm snapshot
   mù: allowlist là danh sách viết tay có lý do, mục mới xuất hiện
   là test đỏ.
2. **Graph test cây file thật** (`packages/analysis/src/graph.test.ts`
   hoặc file test riêng): đọc snapshot thật `examples/crusher-sequence`
   (whitelist như `readProjectSnapshot`) → không REF-E001 từ
   `io/ce-profile.yaml`; thêm case tổng hợp: import-profile mapping
   không sinh cạnh, ce-profile transposed cột số không sinh cạnh,
   generic yaml khóa `tag` treo thật vẫn REF-E001, twin.yaml
   tag/equipment treo vẫn REF-E001, rename tag không sửa header
   `"Tag"` trong ce-profile.
3. **Verify-service test**: plant scenario legacy trong `scenarios/`
   không VF-E001; template `kind: template` hỏng vẫn VF-E001; file
   không khớp cả hai hình vẫn báo lỗi.
4. **E2E Problems journey** (`apps/web/e2e/problems-jump.spec.ts`,
   cổng riêng chưa dùng): mở crusher bản sao tạm, dock Problems hiện,
   bấm "Tới nguồn" của một diagnostic `io/ce-profile.yaml` giả lập
   qua fixture project có diagnostic io/ thật (hoặc diagnostic
   DR-008 file xlsx → màn C&E) và một diagnostic refs → assert URL
   đích + query `src` + ngữ cảnh chọn sẵn/banner, không chỉ view
   visible. Nếu dựng diagnostic io/ thật trong e2e không khả thi
   trong phạm vi, e2e dùng DR-008 (file `examples/.../CE_matrix.xlsx`
   — kiểm `problemTarget` xử lý tiền tố `examples/<project>/` thế
   nào) + unit test `problemTarget` phủ bảng map đầy đủ.
5. **Unit test `problemTarget`**: bảng map từng tiền tố + query
   src/line + file lạ → null (ẩn nút).
6. Chứng minh test mới **đỏ trên code cũ**: chạy các test mới trước
   khi sửa (hoặc revert tạm phần sửa) và ghi kết quả vào báo cáo/PR.

## 5. Ngoài phạm vi / chờ anh

- OQ-684: cơ chế khai tag hệ thống/virtual cố ý không gán thiết bị
  (ESTOP_OK, panel PB) và equipment cố ý không tín hiệu (BIN01) để
  CON-W006 không lặp lại ở project thật; đồng thời namespace
  `scenarios/` hai định dạng (plant scenario M2 vs verify template
  P6.3) có đổi tên thư mục một phía không — hotfix chỉ phân biệt
  hình dạng, đổi tên là quyết định riêng (tier C nếu đổi đường dẫn
  project người dùng).
- Không đổi ngữ nghĩa DR-008/CON-W006, không suppress trong mẫu.
- Hash `vcs run --hash` hello-tags/motor-interlock/crusher-sequence
  kiểm trước/sau sửa mẫu; lệch là dừng phần sửa mẫu, báo rõ.

## 6. Gate + giao

Gate độc lập FULL bản sao sạch (lint/typecheck/depcheck/test/
review:cheats + e2e liên quan + build nếu chạm package.json) xếp
sau gate P6.6.2; tích hợp `origin/develop` mới nhất trước gate/PR,
gate đúng head cuối; probe đối kháng: ce-profile transposed, header
condition, rename trùng tên header, generic tag treo, import-profile
defaults, scenarios file lai hai hình, problemTarget file lạ.
PR `gh` CLI, CI xanh gồm Windows (dispatch nếu skip), merge
`develop`, verify merge có trong `origin/develop`. Cập nhật
STATE §86 + OQ-684 cùng PR.

## 7. Trạng thái triển khai (implementer, 2026-12-24)

Đã làm trên branch `fix/problems-triage-regression` (base `62b96fb`):
graph profile `5011f30`, scenarios shape `c25d875`, "Tới nguồn"
`8f3ba51`, golden Problems `190eb27`, e2e problems-jump cổng 4188
`a3c5773`, docs STATE §86 + OQ-684 (commit docs). Test mới chứng minh
đỏ trên code cũ trước khi sửa (graph 4/6 fail, verify-shape 4/8,
problemTarget 28/28, golden 2/3 đúng 33/57/0), xanh sau sửa
(golden+shape 12/12, golden+demo 11/11, hash `--until 5s` 3/3 không
đổi, eslint file chạm + tsc root/web exit 0).

Lệch thực tế so với §2.2/§4.1: **gán equipment 21 tag lệnh đã thử và
REVERT** — hash + bindings.expected không lệch nhưng sinh motor test
mất 14 test `M.start_inhibit_STOP_<EQ>` + control (87→73, B49 coi tag
có equipment là tự thân không `set` được), đúng điều kiện fallback
§2.2. Crusher sau sửa **30 warning/0 error** (không phải 9), motor
5/0, hello 0/0; allowlist golden gồm 21 tag lệnh kèm lý do virtual
input/B49. Consumer scenarios/ thứ ba ngoài §2.4 là
`ScenarioProjectLibrary` (@vcs/testing) — đã sửa cùng helper chung
`isLegacyPlantScenario`, builder summaries cũng loại legacy.

CHƯA CHẠY ở lượt implementer: e2e problems-jump + gate độc lập FULL
bản sao sạch/probe đối kháng/PR/CI Windows/merge (gate P6.6.2 đang
chạy nặng cùng VM; coordinator làm sau, tích hợp develop mới nhất +
đánh số lại §86/OQ-684 nếu P6.6.2 đã lấy §85/OQ-680…683 khác dự kiến).

Probe đối kháng coordinator (sau implementer): `import-profile`
`defaults.equipment` là giá trị thật — bỏ quét toàn file làm rename
equipment không cập nhật defaults và defaults treo không báo (đo bằng
script tsx). Đã sửa tách `ceProfile`/`importProfile`, import chỉ quét
subtree `defaults`; test mới đỏ 1/7 trước sửa, xanh 7/7 sau, eslint
file chạm exit 0. Probe còn lại xanh đúng kỳ vọng: header ce-profile
trùng tên tag thật không sinh cạnh/rename không sửa profile;
`isLegacyPlantScenario` biên (kind lạ, name rỗng, steps không mảng,
thiếu expects+simulation, simulation scalar, YAML hỏng, scalar) đều
false → đường template báo lỗi.
