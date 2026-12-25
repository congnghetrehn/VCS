# Kế hoạch designer HMI tương tác đầy đủ (T-OQ-018, đóng điểm 9/13 của docs/open-questions.md/OQ-418)

> Plan độc lập, soạn 2026-12-17 theo lựa chọn của anh Tiến (lập plan luôn).
> Trạng thái: ✅ ĐÃ DUYỆT 2026-12-17 13:36 +07 — anh Tiến chốt **A cả 3 câu** Phụ lục B (Q1 group cấp cao nhất + resize co giãn children; Q2 clipboard nội bộ phiên; Q3 pan/zoom không lưu vào file màn hình); implement Phase 0→4 theo plan. **HOÀN TẤT 2026-12-17**: Phase 0–3 đã merge (PR #139–#142), Phase 4 pan/zoom + lưới + trợ giúp `?` trên nhánh `feat/designer-phase4` (PR vào develop, gate trong PR); đóng điểm 9/13 của docs/open-questions.md/OQ-418 (điểm cuối còn mở → OQ-418 đóng trọn) + tick T-OQ-018.
> Nền đã kiểm: `origin/develop` = `62d9a82` (PR #137 merge, OQ còn mở 19/473).
> Nguồn: docs/plans/open-questions-resolution-todo.md/T-OQ-018,
> docs/open-questions.md/OQ-418 điểm 9/13, docs/specs/M4-comms-and-hmi-spec.md/§11.2 + docs/specs/M4-comms-and-hmi-spec.md/§11.7.
> Mọi khẳng định code dưới đây đọc từ worktree develop `62d9a82`.

## Mục lục

- [1. Mục tiêu và phạm vi](#1-mục-tiêu-và-phạm-vi)
- [2. Hiện trạng có bằng chứng](#2-hiện-trạng-có-bằng-chứng)
- [3. Thiết kế](#3-thiết-kế)
- [4. Chia phase](#4-chia-phase)
- [5. Test và gate](#5-test-và-gate)
- [6. Rủi ro](#6-rủi-ro)
- [7. File sửa và ước lượng](#7-file-sửa-và-ước-lượng)
- [Phụ lục A. Điểm dừng](#phụ-lục-a-điểm-dừng)
- [Phụ lục B. Câu hỏi cho anh Tiến (tier C)](#phụ-lục-b-câu-hỏi-cho-anh-tiến-tier-c)

## 1. Mục tiêu và phạm vi

Đưa designer HMI từ "chọn đơn + sửa ô x/y/w/h" lên đủ tương tác
docs/specs/M4-comms-and-hmi-spec.md/§11.7 đã hứa: kéo-thả chuột di chuyển,
chọn nhiều (kéo khung/Shift), tay nắm resize 8 hướng, phím mũi tên,
Copy/Paste/Duplicate nhiều widget, Group/Ungroup, pan/zoom, phím tắt
(Ctrl+Z/Y/C/V/D/A, Delete, `?` trợ giúp). Xong thì đóng điểm 9/13 của
docs/open-questions.md/OQ-418 và tick
docs/plans/open-questions-resolution-todo.md/T-OQ-018.

Ngoài phạm vi (không làm trong plan này, ghi rõ để không phình):

- Xoay widget (spec docs/specs/M4-comms-and-hmi-spec.md/§11.7 ghi P1; schema có `rotation` nhưng runtime chưa
  render — việc riêng).
- Căn chỉnh/phân bố (align/distribute), smart guide, kéo từ palette thả
  vào canvas (giữ click-to-add như hiện tại), pinch-zoom cảm ứng.
- Đổi schema JSON màn hình / `schemaVersion` (xem mục 2: không cần).
- Cộng tác nhiều người sửa cùng màn hình; xung đột etag giữ nguyên cơ chế
  Publish hiện tại.
- Thêm loại widget mới vào palette (ellipse/line/polyline chưa có nút
  palette — gap có thật nhưng ngoài T-OQ-018; đề xuất task riêng).

## 2. Hiện trạng có bằng chứng

Tin tốt nhất: **lõi thuần đã xong từ P4.8, thiếu chủ yếu là wiring UI.**
Schema cũng đã có `group` nên **không cần đổi schema/migrate** — điểm này
không phải tier C.

| Hạng mục | Hiện trạng | Bằng chứng |
|---|---|---|
| Schema group | Có: `type:'group'`, `children` tọa độ tương đối, đệ quy zod; stringify/validate/compile/runtime đều duyệt children | `packages/hmi/src/schemas.ts:173-175,354-359`; `packages/hmi/src/stringify.ts:184`; `packages/hmi/src/validate.ts:46-53`; `apps/web/src/components/HmiRuntime.tsx:416-423` |
| Logic edit thuần | Đủ: add/move (nhiều id, tôn trọng `locked`)/resize/setProp/delete/duplicate/group/ungroup/toFront/toBack/lock/paste/setTitle/setSize/replace; undo/redo snapshot ≤200; chọn nhiều trong state (`selection: string[]`) | `packages/hmi/src/designer.ts:22,33-45,108-230`; test `packages/hmi/src/designer.test.ts:80-158` (group/ungroup/paste/duplicate đã có test) |
| Lưu/publish | Autosave bản nháp localStorage debounce 1,5 s; Publish PUT `ifMatch` etag, 412 → dialog tải lại/ghi đè; import/export JSON | `apps/web/src/components/HmiDesigner.tsx:104-115,140-160`; `apps/web/src/api/hmi-designer.ts` |
| Chọn widget trên canvas | Chỉ click chọn **đơn**; UI chỉ dùng `selection[0]`; khung chọn `pointerEvents:'none'` | `HmiDesigner.tsx:96,218-226,365-391` |
| Kéo-thả / resize bằng chuột / pan / zoom / phím tắt | **Chưa có**: không một handler pointer/mouse/key/wheel nào trong designer (grep rỗng); sửa vị trí/kích thước chỉ bằng ô số x/y/w/h, snap cứng 10 px | `HmiDesigner.tsx:411-414`; snap checkbox dòng 277-280 |
| Nút thao tác | Chỉ Duplicate/Delete/Bring-to-front/Send-to-back cho 1 widget; chưa có Group/Ungroup/Copy/Paste/Lock trên UI dù logic thuần có | `HmiDesigner.tsx:327-344` |
| Hit-test | Có thuần: tọa độ tuyệt đối cộng dồn group, widget trên cùng thắng | `apps/web/src/api/hmi-designer.ts` (`absoluteWidgets`, `hitTestWidget`); chưa có test riêng cho hai hàm này |
| Lưới | Schema có `grid {size, snap}` nhưng UI không render lưới, không đọc `screen.grid`, snap cứng 10 | `packages/hmi/src/schemas.ts:389`; `HmiDesigner.tsx` không nhắc `grid` |
| E2E designer | 1 test: thêm text → Publish → runtime thấy; xóa → Publish → hết. Chưa có e2e kéo/chọn/phím | `apps/web/e2e/hmi.spec.ts:118-158` |

Lỗi tiềm ẩn phát hiện khi khảo sát (phải xử lý trong plan, không để lộ
thêm khi UI mở các thao tác này):

1. **Button/numeric trong group render sai vị trí ở runtime:**
   `htmlControls` đệ quy vào children mà không cộng offset của group, rồi
   định vị theo % bằng tọa độ tương đối của con
   (`HmiRuntime.tsx:432-441`). Widget SVG trong group đúng (translate),
   riêng điều khiển HTML thì lệch đúng bằng offset group. Hiện chưa lộ vì
   UI chưa tạo được group; mở Group mà không sửa là sinh màn hình sai
   im lặng — đúng loại lỗi dự án cấm.
2. **Move trùng tổ tiên/con:** edit `move` map đệ quy mọi widget khớp id
   (`designer.ts:108-114`); chọn cả group lẫn con của nó rồi kéo → con bị
   cộng dx/dy hai lần. UI chọn nhiều phải loại id con khi đã chọn tổ tiên,
   hoặc logic thuần tự khử trùng — plan chọn sửa ở logic thuần + test.
3. **Duplicate widget trong group:** bản sao bị đẩy lên cấp cao nhất với
   tọa độ tương đối của con (`designer.ts:128-158`) → nhảy vị trí. Paste
   cũng luôn dán ở cấp cao nhất (chấp nhận được nếu quy ước rõ).
4. **Resize group:** chỉ đổi w/h khung, children giữ nguyên tọa độ/kích
   thước (`designer.ts` case `resize`) — khung và nội dung lệch nhau.
   Cần quy ước rõ (câu hỏi Q1 Phụ lục B).
5. **`locked` chưa nhất quán:** move tôn trọng locked, nhưng
   delete/resize/setProp thì không. Spec docs/specs/M4-comms-and-hmi-spec.md/§11.2: "locked: chỉ editor".
   Plan chốt: locked chặn move/resize/delete/nudge, vẫn chọn và mở khóa
   được; ghi test khóa hành vi.

## 3. Thiết kế

Nguyên tắc: **không thêm dependency** (không thư viện drag/canvas);
Pointer Events + hình học thuần tự viết, test được. Logic hình học thuần
đặt ở `apps/web/src/api/hmi-designer-geometry.ts` (cạnh
`hmi-designer.ts` hiện có) để unit test không cần DOM; sửa logic edit ở
`packages/hmi/src/designer.ts` khi thuộc ngữ nghĩa màn hình (khử trùng
move, locked, duplicate trong group, resize group theo Q1).

### 3.1. Mô hình chọn

- `selection` giữ nguyên `string[]` của `DesignerState`; UI dùng toàn bộ
  danh sách thay vì `selection[0]`. Panel thuộc tính: chọn 1 → như hiện
  tại; chọn nhiều → hiện số lượng + bbox chung + các nút thao tác nhóm
  (Group/Copy/Duplicate/Delete/z-order/lock), ô x/y sửa theo bbox (dịch
  cả nhóm), không sửa thuộc tính riêng lẻ hàng loạt.
- Click: chọn đơn (widget trên cùng theo hit-test hiện có). Shift+click:
  bật/tắt từng widget trong tập chọn. Click nền trống: bỏ chọn.
- Kéo khung (rubber-band) từ nền trống: chọn widget **cấp cao nhất** giao
  với khung (intersect, không đòi chứa trọn — nhanh tay hơn khi gom cụm;
  ghi rõ trong trợ giúp phím tắt). Shift+kéo khung: cộng thêm vào tập
  chọn hiện có.
- Group: click chọn cả group (hit-test trả con sâu nhất hiện nay — UI quy
  về tổ tiên cấp cao nhất khi đang ở cấp ngoài); double-click vào group
  để "vào trong" sửa con, Esc hoặc click ngoài để ra (phụ thuộc Q1).
- Khung chọn vẽ cho mọi widget được chọn + bbox chung khi chọn nhiều;
  tay nắm resize chỉ hiện trên bbox (chọn đơn = bbox của chính nó).

### 3.2. Kéo di chuyển và resize

- Pointer Events trên canvas: `pointerdown` ghi điểm bắt đầu + tập chọn,
  `setPointerCapture`; vượt ngưỡng 3 px mới coi là kéo (dưới ngưỡng là
  click chọn). Trong lúc kéo chỉ cập nhật **preview cục bộ** (offset vẽ
  khung + transform lớp phủ), **không** gọi `applyEdit` từng
  `pointermove` — tránh ngập undo stack và autosave nháp. `pointerup`:
  một `applyEdit({kind:'move', dx, dy})` duy nhất = một bước undo.
  `pointercancel`/Esc giữa chừng: hủy preview, không đổi màn hình.
- Snap: khi bật, snap **bbox chung** theo lưới (kích thước lưới lấy từ
  `screen.grid.size`, mặc định 10) thay vì snap từng widget — giữ nguyên
  khoảng cách tương đối trong cụm. Alt giữ để tạm tắt snap khi kéo.
- Resize 8 tay nắm trên bbox: hàm thuần
  `resizeRect(rect, handle, dx, dy, {min, snap, keepAspect})`; Shift giữ
  tỉ lệ; kích thước tối thiểu 4×4 px logic. Chọn đơn: một edit `resize`.
  Chọn nhiều/group: theo quy ước Q1 (co giãn children theo tỉ lệ bbox
  hoặc chỉ khung) — cần edit thuần mới `resizeMany`/mở rộng `resize` để
  một bước undo, không bắn nhiều edit rời.
- Widget `locked`: không kéo/resize/nudge/delete được; kéo trúng widget
  locked trong tập chọn nhiều thì widget đó đứng yên, phần còn lại đi
  (logic move hiện đã vậy) và khung preview thể hiện đúng điều đó.

### 3.3. Group/Ungroup, Copy/Paste/Duplicate

- Group: nút + Ctrl+G, cần ≥2 widget cấp cao nhất; dùng edit `group` sẵn
  có (bbox bao, con thành tọa độ tương đối, group lên trên cùng z).
  Ungroup: nút + Ctrl+Shift+G khi chọn đúng 1 group; edit `ungroup` sẵn
  có trả con về tọa độ tuyệt đối tại vị trí z của group.
- Clipboard: theo Q2. Phương án đề xuất A — clipboard **nội bộ phiên**
  (lưu clone widget trong module `hmi-designer.ts`, sống qua chuyển màn
  hình trong cùng phiên, không xin quyền clipboard hệ thống, không đọc
  dữ liệu ngoài). Ctrl+C chép tập chọn (cấp cao nhất), Ctrl+V dán qua
  edit `paste` sẵn có (id mới khi trùng, lệch 20 px; dán liên tiếp lệch
  dồn thêm để không chồng khít), Ctrl+D duplicate tại chỗ. Dán sang màn
  hình khác cùng dự án được; qua dự án/máy khác dùng export/import JSON
  đã có.
- Sửa kèm ở logic thuần: duplicate con trong group giữ nguyên cấp cha và
  vị trí tuyệt đối (+offset); move khử trùng tổ tiên/con; paste chọn
  luôn các widget vừa dán.

### 3.4. Pan/zoom và hệ tọa độ

- Viewport là **view state của designer, không lưu vào JSON màn hình**
  (Q3 phương án A): `{scale, tx, ty}`, mặc định scale-to-fit như hiện
  tại. Ctrl+cuộn chuột zoom quanh con trỏ (clamp 0,25–4), Space+kéo
  hoặc nút giữa chuột để pan, nút "vừa khung" reset. Cuộn thường không
  zoom (tránh cướp cuộn trang).
- Một hàm thuần duy nhất đổi tọa độ: `toLogical(clientX, clientY, rect,
  screenSize, viewport)` thay công thức rải rác trong `onCanvasClick`
  hiện tại; hit-test, kéo, rubber-band, resize đều đi qua nó. Lớp canvas
  bọc trong div transform `translate+scale`; khung chọn/tay nắm vẽ trong
  cùng hệ transform, độ dày viền/tay nắm chia cho scale để không phình
  khi zoom.
- Render lưới khi snap bật: nền CSS/SVG pattern theo `grid.size` trong
  hệ tọa độ logic (zoom theo), tắt khi snap tắt.
- Test mode và runtime không đổi: viewport chỉ tồn tại trong designer.

### 3.5. Bàn phím và trợ năng

- Canvas `tabIndex={0}`, click vào canvas thì focus; phím tắt chỉ ăn khi
  focus không nằm trong input/select/textarea/contentEditable (tránh cướp
  Ctrl+C/V/Z khi đang gõ thuộc tính).
- Mũi tên: nudge 1 px, Shift = 10 px (đúng spec docs/specs/M4-comms-and-hmi-spec.md/§11.7; không snap —
  nudge là chỉnh tinh). Delete/Backspace xóa tập chọn (trừ locked).
  Ctrl+A chọn hết cấp cao nhất, Ctrl+Z/Y undo/redo, Ctrl+C/V/D, Ctrl+G /
  Ctrl+Shift+G, Esc bỏ chọn/thoát group/hủy kéo, `?` mở trợ giúp phím
  tắt. Mỗi thao tác chuột đều có đường bàn phím tương đương (spec docs/specs/M4-comms-and-hmi-spec.md/§11.7).
- Nút mới có nhãn i18n vi/en đầy đủ (`apps/web/src/i18n/{vi,en,index}.ts`)
  + `data-testid` ổn định cho e2e; palette/panel giữ nhãn ARIA hiện có,
  canvas có `aria-label` mô tả phím tắt chính.

## 4. Chia phase

Mỗi phase một PR vào `develop`, gate xanh mới merge, không phase nào để
lại trạng thái nửa vời dùng được sai:

- **Phase 0 — sửa nền group (nhỏ, làm trước):** ✅ implement 2026-12-17
  trên nhánh `feat/designer-phase0` (PR vào develop, gate trong PR):
  `htmlControlAbsolutePositions` cộng offset group cho button/numeric,
  move khử trùng tổ tiên/con, duplicate giữ cấp cha, locked chặn
  move/resize/delete (group chứa con locked không bị xóa). Resize group
  co giãn children theo Q1 A thuộc Phase 2 như bảng mục 7. Sửa `htmlControls` cộng
  offset group (lỗi tiềm ẩn 1) + test; khử trùng move tổ tiên/con +
  duplicate trong group + locked nhất quán ở `packages/hmi/src/designer.ts`
  + test thuần. Chưa đổi UI. Đây là phase chống "mở Group là sinh màn
  hình sai im lặng".
- **Phase 1 — chọn nhiều + bàn phím:** ✅ implement 2026-12-17 trên nhánh `feat/designer-phase1` (PR vào develop, gate trong PR): `hmi-designer-geometry.ts` (bbox/intersect/toLogical/nudge/toggle/merge/topLevelAncestor), Shift+click + rubber-band (Shift cộng thêm), panel chọn nhiều theo bbox, phím mũi tên (1/Shift 10 px)/Delete/Ctrl+A/Z/Y/Esc có guard ô nhập liệu, e2e rubber-band+nudge+undo+Delete. Hình học thuần (bbox, intersect,
  toggle chọn, `toLogical` chưa viewport), Shift+click, rubber-band,
  panel chọn nhiều, phím mũi tên/Delete/Ctrl+A/Z/Y, focus management.
  E2E: kéo khung chọn 2 widget → nudge → vị trí đổi đúng, undo trả lại.
- **Phase 2 — kéo-thả + resize:** ✅ implement 2026-12-17 trên nhánh
  `feat/designer-phase2` (PR vào develop, gate trong PR): pointer drag
  preview/commit một undo, snap bbox theo `screen.grid.size` + Alt tắt
  snap, 8 tay nắm resize (đơn + bbox nhiều, group co giãn children theo
  Q1 A, fontSize giữ nguyên; locked/con cháu locked đứng yên),
  Shift giữ tỉ lệ, Esc/pointercancel hủy preview. E2E: kéo widget đổi
  x/y đúng lượng, resize góc đổi w/h, kéo tập chọn, mỗi thao tác một
  Ctrl+Z trả về trước kéo.
- **Phase 3 — Group/Ungroup + clipboard:** ✅ implement 2026-12-17 trên
  nhánh `feat/designer-phase3` (PR vào develop, gate trong PR): nút +
  Ctrl+G/Ctrl+Shift+G (Q1 A không lồng group mới, lõi thuần chặn), double-
  click vào trong group sửa con + Esc/click ngoài thoát, clipboard nội bộ
  phiên Ctrl+C/V/D (Q2 A, tọa độ tuyệt đối, offset dán dồn 20/40/60),
  lock/unlock UI, selection sau group/ungroup/duplicate/paste do lõi đặt.
  E2E: chọn 2 → Group → kéo cả cụm → vào trong kéo con → copy/paste →
  Publish → runtime button trong group đúng vị trí; Ungroup trả lại;
  lock chặn kéo/xóa; clipboard sống qua thoát/vào designer.
- **Phase 4 — pan/zoom + lưới + trợ giúp:** ✅ implement 2026-12-17 trên
  nhánh `feat/designer-phase4` (PR vào develop, gate trong PR): viewport
  thuần `{scale, tx, ty}` clamp 0,25–4 (Q3 A không lưu vào file màn hình,
  mở lại vừa khung), Ctrl+cuộn zoom quanh con trỏ + nút zoom/vừa khung,
  Space+kéo/nút giữa chuột pan, render lưới theo `screen.grid.size` khi
  snap bật, dialog `?` phím tắt, viền/tay nắm chia cho scale. Mọi
  chọn/kéo/rubber-band/resize đi qua `toLogical(..., viewport)` duy nhất.
  E2E: lưới theo snap, trợ giúp `?`, Ctrl+cuộn 161% rồi kéo đúng +20 px
  logic, Space pan dịch stage đúng lượng, zoom 125% rubber-band +
  resize đúng, vừa khung reset. Phase này đóng điểm 9/13 của
  docs/open-questions.md/OQ-418 + tick T-OQ-018 + cập nhật STATE §40.

Thứ tự này cố ý đưa pan/zoom cuối: nó chạm mọi phép đổi tọa độ, làm sau
khi kéo/chọn đã ổn định trên hệ tọa độ fit hiện tại thì rủi ro hồi quy
thấp nhất; Phase 1 đã tách `toLogical` sẵn để Phase 4 chỉ thêm viewport.

## 5. Test và gate

- Unit thuần (chạy trong `pnpm test`): hình học (bbox/intersect/
  resizeRect 8 hướng + min + snap + keepAspect, `toLogical` với viewport
  các scale), chọn (toggle/rubber-band cộng-trừ), clipboard (chép/dán/id
  mới/offset dồn), logic edit sửa ở Phase 0 (move khử trùng, duplicate
  trong group, locked chặn delete/resize), htmlControls offset group.
  Tính tay tọa độ kỳ vọng trước, không chép số từ implementation.
- E2E (`apps/web/e2e/hmi.spec.ts` mở rộng, mỗi phase thêm ca của phase
  đó): dùng `page.mouse` kéo thật trên canvas, assert qua
  `hmi-selection-info`/ô x/y/w/h và sau Publish ở runtime — không assert
  pixel screenshot.
- Gate mỗi PR: lint + typecheck + depcheck + test + review:cheats +
  build + `pnpm test:e2e` phần HMI (CI chạy đủ e2e). Không sửa golden/
  ngưỡng; không thêm dependency.
- Kiểm tay khi xong Phase 4 (ghi vào PR, không chặn merge): mở màn hình
  mẫu overview, gom cụm motor+đèn thành group, kéo/zoom/nudge, Publish,
  runtime + Test mode đúng vị trí.

## 6. Rủi ro

1. **Tọa độ lệch khi zoom/pan** (rủi ro lớn nhất): nhiều hệ tọa độ chồng
   nhau (client, rect canvas, logic, % của htmlControls). Chống: một hàm
   `toLogical` duy nhất + unit test các scale + e2e zoom-rồi-kéo ở
   Phase 4; không phase nào tự chế công thức riêng.
2. **Undo/autosave ngập** nếu commit từng `pointermove`: thiết kế preview
   cục bộ + commit một edit lúc `pointerup` (mục 3.2); test đếm bước undo
   sau một lần kéo dài.
3. **Group làm lộ lỗi runtime cũ** (htmlControls offset, resize khung):
   Phase 0 sửa trước khi UI tạo được group; e2e Phase 3 có button trong
   group sau Publish.
4. **Phím tắt cướp phím khi gõ thuộc tính**: chặn theo loại phần tử đang
   focus (mục 3.5) + e2e gõ Ctrl+Z trong ô nhãn không undo màn hình.
5. **E2E kéo chuột flaky**: kéo theo tọa độ tuyệt đối trên canvas đã biết
   kích thước, chờ trạng thái chọn/vị trí bằng expect có retry của
   Playwright, không sleep cứng.
6. **Hiệu năng màn hình 500 widget**: khung chọn chỉ vẽ cho tập chọn +
   bbox, preview kéo chỉ transform lớp phủ, không render lại toàn bộ
   runtime theo `pointermove` (throttle bằng requestAnimationFrame nếu
   cần đo thấy chậm — đo trước, không tối ưu đoán).

## 7. File sửa và ước lượng

| File | Việc | Phase |
|---|---|---|
| `apps/web/src/components/HmiRuntime.tsx` | htmlControls cộng offset group | 0 |
| `packages/hmi/src/designer.ts` + `designer.test.ts` | move khử trùng, duplicate trong group, locked, resize nhiều/group theo Q1 | 0, 2 |
| `apps/web/src/api/hmi-designer-geometry.ts` (mới) + test | bbox/intersect/resizeRect/toLogical/viewport thuần | 1, 2, 4 |
| `apps/web/src/api/hmi-designer.ts` | clipboard nội bộ phiên, hit-test theo cấp | 3 |
| `apps/web/src/components/HmiDesigner.tsx` | chọn nhiều, kéo/resize, group/clipboard UI, pan/zoom, phím tắt, lưới, trợ giúp | 1–4 |
| `apps/web/src/i18n/{vi,en,index}.ts` | nhãn nút/trợ giúp mới | 1–4 |
| `apps/web/e2e/hmi.spec.ts` | e2e từng phase | 1–4 |
| `docs/open-questions.md`, `docs/plans/open-questions-resolution-todo.md`, `docs/STATE.md` | đóng điểm 9/13 của docs/open-questions.md/OQ-418, tick T-OQ-018 | 4 |

Ước lượng: 5 PR nhỏ-vừa, tổng khoảng 1.200–1.800 dòng code + test, chủ
yếu ở `HmiDesigner.tsx` (hiện 524 dòng) và file hình học thuần mới.
Không đổi schema, không dependency mới, không chạm server/REST.

## Phụ lục A. Điểm dừng

- Anh chưa duyệt 3 câu Phụ lục B thì chỉ làm Phase 0 + Phase 1 (không phụ
  thuộc câu nào); Phase 2 chờ Q1 (resize group), Phase 3 chờ Q1+Q2,
  Phase 4 chờ Q3.
- Gate một phase hỏng 3 lần → dừng phase đó, báo nguyên nhân + đề xuất
  thu hẹp (docs/AUTONOMY.md mục 7), không nới ngưỡng/sửa kỳ vọng.
- Phát hiện phải đổi schema màn hình mới làm được → dừng, đó là tier C
  mới, trình anh trước khi code.

## Phụ lục B. Câu hỏi cho anh Tiến (tier C)

**Q1 — Ngữ nghĩa group:** A hay B?
A: Group chỉ tạo ở cấp cao nhất; double-click vào trong để sửa con, Esc
thoát; resize group/bbox chọn nhiều **co giãn children theo tỉ lệ** (vị
trí + kích thước con nhân hệ số, fontSize giữ nguyên); không tạo group
lồng group mới (group lồng có sẵn từ JSON vẫn render/sửa con được).
B: Group lồng tự do mọi cấp và resize group chỉ đổi khung, children giữ
nguyên kích thước.
Em đề xuất **A**: khớp cách người dùng gom cụm thiết bị (kéo cả cụm, phóng
cụm), tránh cây lồng sâu khó chọn/khó undo; hệ quả là co giãn nhiều lần
có thể làm tọa độ con lẻ thập phân (JSON đã làm tròn 2 chữ số, diff vẫn
sạch) và font không phóng theo cụm.

**Q2 — Clipboard Copy/Paste:** A hay B?
A: Clipboard nội bộ phiên làm việc (Ctrl+C/V giữa các màn hình cùng dự
án trong cùng phiên trình duyệt; qua dự án/máy khác dùng export/import
JSON đã có).
B: Clipboard hệ thống dạng JSON (dán qua dự án/máy khác, nhưng trình
duyệt hỏi quyền đọc clipboard, dán nội dung lạ phải validate + báo lỗi,
và hành vi khác nhau giữa trình duyệt/HTTPS).
Em đề xuất **A**: không xin quyền, không bề mặt bảo mật mới, đủ cho nhu
cầu gom cụm trong một dự án; hệ quả là đóng tab là mất clipboard.

**Q3 — Pan/zoom có lưu vào file màn hình không:** A hay B?
A: Không lưu — viewport chỉ là trạng thái xem của designer, mở lại luôn
vừa khung; JSON màn hình không đổi schema.
B: Lưu viewport (scale/offset) vào JSON màn hình để mở lại đúng khung
cũ — phải thêm trường schema (tương thích ngược được vì trường tùy chọn,
nhưng diff git nhiễu mỗi lần zoom và runtime phải quyết định có tôn
trọng viewport đã lưu không).
Em đề xuất **A**: màn hình FAT cần mở là thấy toàn cảnh, viewport cá nhân
không nên đi vào file dùng chung; hệ quả là không nhớ khung zoom giữa
các phiên sửa.
