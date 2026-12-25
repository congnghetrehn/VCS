# HF — compare.tags/ignore pattern treo im lặng (OQ-697)

## Mục lục

- [1. Phê duyệt và nền](#1-phê-duyệt-và-nền)
- [2. Tái hiện (gốc lỗi)](#2-tái-hiện-gốc-lỗi)
- [3. Thiết kế diagnostic](#3-thiết-kế-diagnostic)
- [4. Kiểm tầng C](#4-kiểm-tầng-c)
- [5. Ảnh hưởng tutorial/Help/kit](#5-ảnh-hưởng-tutorialhelpkit)
- [6. Gate implementer và giới hạn](#6-gate-implementer-và-giới-hạn)
- [7. Kết quả implementer](#7-kết-quả-implementer)

## 1. Phê duyệt và nền

Anh Tiến chốt 2026-12-25 19:22 +07: "Chạy luôn phần tự làm được:
sửa compare.tags + e2e GP/audit perf-a11y-i18n trên VM + cập nhật
tracker/dashboard, xong trình gói đóng M6". Đợt này chỉ Phase A
(compare.tags/ignore) implement + commit local; gate độc lập FULL,
push/PR/merge, e2e GP/audit và tracker/dashboard do coordinator làm
sau. Branch `m6/compare-tags-diagnostic` cắt từ `517bd1eb` (tip
hotfix OQ-691…696, tree khớp merge PR #211 `adb077f1` trên develop —
coordinator/implementer kiểm `gh api` metadata, không fetch/clone/
pull). `main` nguyên `36dbb05`. Không sửa `ci.yml`, không dependency
mới, baseline hash 3 mẫu không đổi.

## 2. Tái hiện (gốc lỗi)

`validateEquivalence` (`packages/analysis/src/equivalence.ts`) khi có
`ctx.tags` chỉ báo `EQ-E004` (error) khi **tổng** pattern
`compare.tags` khớp 0 tag I/Q số/bool, hoặc `compare.ignore` nuốt hết
tag đã khớp. Pattern treo **một phần** bị bỏ im lặng:

- `tags: ["*_RUN_CMD", "ZZZ_*"]` trên dự án có `CR01_RUN_CMD` →
  resolved 1 tag, diagnostics rỗng: người dùng tưởng `ZZZ_*` cũng
  được so, verdict pass trên phạm vi hẹp hơn khai báo mà không ai
  biết (sai im lặng — đúng lớp lỗi sản phẩm cấm).
- `ignore: ["*_DIAG*", "QQQ_*"]` tương tự: pattern ignore treo không
  diagnostic nào, gõ sai tên tag cần loại trừ thì tag đó vẫn bị so
  (hoặc ngược lại tưởng đã loại).
- `EquivalenceService.diagnostics()` (nguồn Problems) gọi
  `validateEquivalence(def, path)` **không ctx** nên ngay cả
  `EQ-E004` tổng (khớp 0 / ignore nuốt hết) cũng không hiện trong
  dock Problems; chỉ thấy khi mở màn Equivalence/validate/run.

Lỗi có sẵn ở base `517bd1eb`, không do hotfix trước. Mở OQ-697.

## 3. Thiết kế diagnostic

Hai mã warning mới trong catalog (`packages/schemas/src/
diagnostics-catalog.ts`, sinh lại `docs/diagnostics.md` bằng
`pnpm docs:diagnostics`, không sửa tay file generated):

- `EQ-W006` (warning) — từng pattern `compare.tags` hợp lệ khớp 0
  tag I/Q số/bool của dự án, **khi ít nhất một pattern khác khớp**
  (treo một phần). Khớp 0 toàn bộ giữ nguyên `EQ-E004` error duy
  nhất (message đã liệt kê mọi pattern) — không nhân thêm warning
  trùng ý.
- `EQ-W007` (warning) — từng pattern `compare.ignore` hợp lệ khớp 0
  tag I/Q số/bool của dự án (kể cả khi pattern khớp tag ngoài phạm vi
  compare thì không báo: ignore phòng thủ/dùng chung vẫn hợp lệ).

Quy tắc biên:

- Pattern glob không hợp lệ đã có `EQ-E002` error — không chồng
  W006/W007 lên cùng pattern. Pattern trùng lặp chỉ báo một lần.
- **Warning, không phải error**: định nghĩa dùng chung nhiều dự án
  (pattern khớp ở dự án này, vắng ở dự án kia) không bị chặn
  lưu/chạy và verdict/score/resolvedTags không đổi — chỉ lộ ra.
  Đây là điều kiện "glob hợp lệ dùng chung không báo giả thành lỗi":
  nó hiện cảnh báo đúng sự thật tại dự án hiện tại, không phá
  workflow dùng chung. Muốn sạch Problems thì sửa/bỏ pattern ở bản
  sao của dự án đó.
- Message nêu pattern nguyên văn + phạm vi đối chiếu (tag I/Q
  số/bool; tag String/M/DB không so được nên pattern chỉ khớp các
  tag đó vẫn treo theo nghĩa compare) + hint catalog hướng sửa.
- Không ctx.tags → không kết luận treo (giữ ngữ nghĩa ctx vắng =
  không resolve glob như hiện hành).
- Warning validate đi vào `result.warnings` của run equivalence
  (bằng chứng pass không giấu phạm vi hẹp); CLI validate in mọi
  diagnostic ra stderr và exit 0 khi chỉ có warning (hành vi sẵn
  có theo severity, không đổi).

Problems có ctx: `EquivalenceService` nhận dep tùy chọn
`problemsContext?: () => EquivalenceValidateContext` do
`ProjectSession` cấp từ model đã nạp (controllers + tag I/Q
non-String, cùng cách `#context()` async dựng cho validate/run;
precedent faceplate catalog getter từ model). `diagnostics()` dùng
ctx đó khi có; không cấp (test/CLI dựng service trần) thì hành vi cũ
không ctx. Recording/testSet không cấp cho Problems (store/sets đổi
ngoài model; EQ-E005 treo recording/testSet vẫn hiện ở màn
Equivalence/validate — ghi giới hạn ở mục 6, không mở rộng phạm vi).
Golden Problems crusher giữ 0 error/30 warning (mẫu không có định
nghĩa equivalence treo; nếu có diagnostic mới lạ, golden đỏ là tín
hiệu thật, không sửa allowlist cho xanh).

## 4. Kiểm tầng C

Không chạm: schema/migration (không trường YAML mới), bất biến FAT/
gói FAT/pack (định nghĩa equivalence hash không đổi — diagnostic
không vào hash), ma trận quyền vai (warning không đổi đường
403/422: `ok`/chặn chạy vẫn chỉ theo severity error), dependency
mới (chỉ dùng glob/catalog sẵn có). Thêm mã diagnostic vào catalog
là mở rộng tương thích ngược (mã cũ nguyên nghĩa/mức). Không cần
quyết định tầng C mới; mức warning là mặc định tầng B ghi tại đây +
OQ-697 để gate/anh Tiến phản biện nếu muốn error.

## 5. Ảnh hưởng tutorial/Help/kit

- Chương 14: thêm đoạn/bảng "Nếu không giống hình" cho
  EQ-W006/W007 + EQ-E004 hiện ở Problems; kỳ vọng EQ-TUTORIAL
  (2 tag khớp thật) không đổi, Problems crusher giữ 30 warning.
- Phụ lục B: `EQ-*` 15 (10/5/0) → 17 (10/7/0) + hàng mã hay gặp
  EQ-W006/W007/EQ-E004.
- Help: chủ đề equivalence nhắc hai mã mới nếu nội dung hiện hành
  liệt kê mã EQ (kiểm vi/en, giữ parity khóa).
- Kit training đóng trước đợt này lệch ở các điểm trên (catalog/
  chương 14/phụ lục B/Problems) — đóng lại kit cùng đợt sau hotfix
  OQ-691…696, ghi STATE §94; không đóng kit trong Phase A.
- Ma trận bao phủ tutorial: không route/CLI/Help-topic mới nên
  không thêm dòng; chạy `check:tutorial` nếu chạm docs tutorial.

## 6. Gate implementer và giới hạn

Test đỏ trước: unit `validateEquivalence` (treo một phần tags →
W006 từng pattern; khớp 0 → chỉ EQ-E004; ignore treo → W007; ignore
khớp tag ngoài compare → sạch; glob dùng chung khớp đủ → sạch;
pattern trùng/invalid không nhân diagnostic; không ctx → không
W006/W007) + server Problems ctx (định nghĩa treo một phần/khớp 0
hiện trong `diagnostics()` khi cấp ctx; golden crusher 0/30).
Tự kiểm: lint file chạm + depcheck + typecheck root + unit đích
(analysis equivalence, schemas catalog, server equivalence/
problems-golden) + `docs:diagnostics --check` + `check:tutorial`
nếu chạm tutorial + baseline hash 3/3. Log ra file + exit code thật
từng lệnh, không pipe `tail` trong chuỗi `&&`.

Giới hạn ghi rõ: ctx Problems lấy từ model lúc mở session (tag/
controller sửa ngoài UI cần mở lại dự án mới phản ánh — cùng giới
hạn faceplate catalog hiện hành; validate/run vẫn đọc tươi qua
`#context()`); EQ-E005 recording/testSet treo chưa vào Problems;
compare trên trace (`compareEquivalence`) không thêm W006/W007 theo
tag trace (phạm vi khai báo đã validate ở biên dự án; tag thiếu phía
trace đã có EQ-W002/missing). Gate độc lập FULL + probe đối kháng +
e2e problems-jump toàn bộ + push/PR/CI/Windows do coordinator.

## 7. Kết quả implementer

OQ-697 đóng (STATE §94). Test đỏ trước: unit analysis 3
failed/13 passed, server Problems 1 failed (diagnostics rỗng vì
không ctx), server run 1 failed (result.warnings chỉ EQ-W004).
Sau sửa: unit đích 54/54, server OQ-697 2/2 (Problems ctx hiện
EQ-E004/W006/W007; run pass 100% kèm W006/W007, verdict không
đổi), golden Problems 3/3 (crusher 0 error/30 warning), unit rộng
liên quan 19 file 319 passed; lint 8 file chạm + typecheck root/
web + depcheck (791/2900) exit 0; docs:diagnostics --check khớp
502 mã; check:tutorial KHỚP 281 dòng, check:parity KHỚP 66 hàng,
check:i18n 2854 khóa; build web exit 0, e2e problems-jump 2/2;
baseline hash 3/3 khớp ghim. Chương 14 + phụ lục B (EQ-* 17
(10/7/0), catalog 502 mã) + Help vi/en đồng bộ. Giới hạn: ctx
Problems snapshot model lúc mở session; EQ-E005 recording/testSet
chưa vào Problems; kit training đóng lại đợt sau. CHƯA CHẠY: gate
độc lập FULL + probe đối kháng, push/PR/CI/Windows/merge, e2e
GP/audit/tracker/dashboard/gói đóng M6 (coordinator/Phase B/C),
e2e toàn bộ, Windows thật kit.
