# SKILL — UX/UI webapp VCS (phân cấp thị giác, màu, icon, nút)

## Mục lục

- [1. Nguyên tắc bất biến](#1-nguyên-tắc-bất-biến)
- [2. Hai vùng màu: app shell và HMI runtime](#2-hai-vùng-màu-app-shell-và-hmi-runtime)
- [3. Màu nhóm chức năng](#3-màu-nhóm-chức-năng)
- [4. Phân cấp nút và hành động](#4-phân-cấp-nút-và-hành-động)
- [5. Icon](#5-icon)
- [6. Typography, spacing, elevation, bo góc](#6-typography-spacing-elevation-bo-góc)
- [7. Trạng thái tương tác](#7-trạng-thái-tương-tác)
- [8. Tiếp cận: contrast, chạm, chuyển động](#8-tiếp-cận-contrast-chạm-chuyển-động)
- [9. Token: nơi duy nhất chứa màu](#9-token-nơi-duy-nhất-chứa-màu)
- [10. Quy trình audit + screenshot + gate](#10-quy-trình-audit--screenshot--gate)
- [11. Lỗi hay gặp](#11-lỗi-hay-gặp)
- [12. Checklist tự kiểm](#12-checklist-tự-kiểm)
- [13. Số liệu P6.7.1 và danh sách ngoại lệ raw button](#13-số-liệu-p671-và-danh-sách-ngoại-lệ-raw-button)

> Dùng khi: sửa shell/menu, thêm module/màn hình/nút/icon, đổi
> token/theme, làm Help screenshot, review bất kỳ phase nào chạm
> `apps/web/src`. Nguồn sự thật: `docs/specs/M6-webapp-spec.md`
> (phần UI/UX), `docs/plans/P6.7.0.md` (nền token/component),
> `docs/plans/P6.7.1.md` (phân cấp thị giác, Q1–Q3=A chốt
> 2026-12-24), `docs/OWNER-INBOX.md/D-019` (logo/bảng màu).
> Skill không thay spec; mâu thuẫn thì spec/AMENDMENTS thắng.
> Đưa vào repo trong P6.7.1 (anh Tiến chốt A hết Q1–Q3 + 3 điểm bổ
> sung 2026-12-24); số liệu triển khai ở mục 13, cập nhật cuối phase.

## 1. Nguyên tắc bất biến

- **Quét mắt 3 giây phải trả lời được 3 câu:** tôi đang ở nhóm
  chức năng nào, hành động chính của màn này là gì, có gì bất
  thường không. Nếu phải đọc chữ mới biết, phân cấp đã hỏng.
- **Màu mạnh là tín hiệu, không phải trang trí.** Đỏ/vàng alarm
  chỉ cho bất thường/nguy hiểm thật. Màu nhóm chức năng dùng tông
  muted (nền tile nhạt + icon đậm), không bao giờ bão hòa ngang
  alarm. Xanh lá bão hòa dành cho trạng thái chạy/đạt; không dùng
  làm màu nhóm/màu nút thường.
- **Không truyền nghĩa chỉ bằng màu.** Mọi trạng thái màu đều kèm
  icon + chữ (StatusBadge đã làm mẫu). Người mù màu, màn hình
  chói nắng ở hiện trường, in đen trắng báo cáo FAT đều phải đọc
  được.
- **Một nguồn component, một nguồn token.** Nút qua
  `ui/Button.tsx`, màu qua token `--vcs-*` trong
  `apps/web/src/index.css` (+ `ui/tokens.ts` cho canvas). Tự chế
  lớp màu/nút trong view là lỗi review, không phải sáng tạo.
- **Nhất quán hơn đẹp riêng lẻ.** Màn mới trông giống hệ thống
  hiện có quan trọng hơn một màn "đẹp hơn" nhưng lệch chuẩn.
  Muốn đổi chuẩn thì đổi token/component một chỗ cho toàn hệ,
  kèm screenshot before/after, không đổi lẻ từng màn.
- **Sai im lặng nguy hiểm hơn lỗi ồn ào** (nguyên tắc chung VCS):
  nút nguy hiểm trông như nút thường, trạng thái khóa/dirty trông
  như bình thường, hành động ghi trông như hành động xem — đều là
  lỗi UX nghiêm trọng ngang lỗi logic, vì người vận hành sẽ bấm
  nhầm hoặc ký nhầm.

## 2. Hai vùng màu: app shell và HMI runtime

Đây là ranh giới quan trọng nhất của skill này. Trộn hai vùng là
nguyên nhân giao diện đơn điệu trước P6.7.1 (ISA-101 bị áp cho cả
app) và cũng là cách làm hỏng an toàn vận hành nếu sửa quá tay
theo chiều ngược lại.

| | App shell (menu, dashboard, editor, FAT, báo cáo…) | HMI runtime (màn vận hành, faceplate, symbol) |
|---|---|---|
| Chuẩn | Bản sắc VCS: xanh công nghiệp + teal phụ + màu nhóm muted | ISA-101 high-performance HMI: nền trung tính, màu chỉ cho bất thường |
| Mục tiêu | Định hướng nhanh, phân biệt nhóm/hành động | Phát hiện bất thường trong <1 giây, không mỏi mắt ca dài |
| Token | `--vcs-*` (accent, group-*, action-*, surface-*) | `--hmi-*` (+ class `.hmi-standard-isa101`) |
| Đỏ/vàng | Chỉ danger/alarm/badge bất thường | Chỉ fault/warn/alarm; chạy bình thường là xám/trung tính ở chế độ isa101 |
| Cấm | Nền bão hòa lớn, gradient trang trí, màu nhóm đè lên badge trạng thái | Tô màu thiết bị đang chạy bình thường bằng xanh lá rực ở chế độ isa101; dùng màu nhóm shell trong symbol |

- Theme `hmi-calm` là theme shell trầm cho phòng điều khiển tối/
  ca đêm, **không** đồng nghĩa ISA-101 runtime: shell vẫn giữ
  màu nhóm nhưng giảm bão hòa; runtime vẫn theo `--hmi-*`.
- Khi một màn chứa cả hai vùng (HMI workspace có toolbar shell +
  canvas runtime), toolbar theo shell, canvas theo runtime, và
  ranh giới phải nhìn thấy được (khung/nền canvas khác bề mặt
  shell). Không để màu nhóm shell "rò" vào canvas.

## 3. Màu nhóm chức năng

Sáu nhóm, cố định theo workflow virtual commissioning. Thêm
module mới phải khai `group` trong registry thuộc một trong sáu
nhóm này; thêm nhóm thứ bảy là quyết định tầng C (đổi taxonomy
toàn hệ), không tự thêm trong phase thường.

| Nhóm (vi / en) | Module | Tông muted | Ý nghĩa định hướng |
|---|---|---|---|
| Tổng quan / Overview | projects, dashboard | xanh dương | "Tôi đang ở đâu, dự án nào, sức khỏe tổng thể" |
| Thiết kế & dữ liệu / Design & data | data, model, libraries | teal | "Định nghĩa đầu vào: tag, mô hình, thư viện" |
| Điều khiển & mô phỏng / Control & simulation | controller, run, hmi, twin | indigo | "Chạy và quan sát hệ đang sống" |
| Kiểm chứng & nghiệm thu / Verification & acceptance | verify, fat, reports, audit | tím muted | "Bằng chứng, ký, truy vết" |
| Huấn luyện / Training | train | plum muted | "Môi trường học, không phải vận hành thật" |
| Hệ thống / System | env, settings, legacy, help | slate trung tính | "Cấu hình và hỗ trợ, lùi xuống nền" |

Quy tắc dùng màu nhóm:

- Chỉ xuất hiện ở: icon tile menu, tiêu đề nhóm, vạch/nhấn active
  của mục đang chọn, thẻ nhóm ở dashboard, eyebrow/nhãn ngữ cảnh
  đầu màn. **Không** tô nền cả màn, không tô nút primary theo
  màu nhóm (primary luôn xanh công nghiệp để mắt học một chỗ),
  không tô badge trạng thái theo màu nhóm.
- Dạng chuẩn: tile nền nhạt (`--vcs-group-<nhóm>-tile`) + icon
  đậm (`--vcs-group-<nhóm>`) đạt contrast ≥4.5:1 trên tile (icon
  kèm label chữ nên đây là ngưỡng an toàn, không phải tối thiểu
  pháp lý cho đồ họa). Mục active: nền tile + chữ đậm + vạch trái
  3px màu nhóm + `aria-current="page"`; không chỉ đổi màu chữ.
- Menu phải có tiêu đề nhóm (chữ nhỏ, muted, uppercase hoặc
  semibold) và khoảng cách giữa nhóm lớn hơn khoảng cách giữa
  mục trong nhóm. Nhóm rỗng sau lọc vai trò/capability thì ẩn cả
  tiêu đề — trainee không thấy tiêu đề nhóm không có mục nào.
- Màu nhóm không mang nghĩa trạng thái: tím của Kiểm chứng không
  có nghĩa "đang chờ", teal của Thiết kế không có nghĩa "đạt".
  Trạng thái luôn qua StatusBadge/token status.

## 4. Phân cấp nút và hành động

Thứ bậc thị giác cố định, mắt người dùng học một lần dùng mọi màn:

1. **Primary** — hành động chính, **tối đa 1 nút primary đang
   hiển thị cho mỗi vùng hành động của một màn** (toolbar màn,
   footer dialog, thẻ trống). Nền xanh công nghiệp đặc, chữ
   trắng. Nếu một màn có hai việc "chính" thật, tách vùng hoặc
   hạ một việc xuống secondary kèm lý do ghi trong plan/review;
   hai primary cạnh nhau là lỗi audit. Primary trong danh sách/
   bảng lặp lại từng hàng thì không dùng primary — dùng secondary/
   ghost, primary chỉ ở cấp màn.
2. **Secondary** — hành động phụ thường dùng. Nền surface, viền
   rõ, chữ ink. Đây là mặc định của `Button`.
3. **Ghost** — hành động phụ tần suất thấp, trong toolbar/bảng/
   hàng danh sách. Không nền, không viền (hoặc viền rất nhạt),
   hover mới hiện nền. Ghost không dùng cho hành động ghi quan
   trọng (lưu, ký, chạy) dù tần suất thấp.
4. **Danger** — xóa/ghi đè/hủy không khôi phục được. Chỉ trong
   vùng nguy hiểm tách riêng (cuối form, mục riêng có tiêu đề/
   khoảng cách), luôn kèm confirm nêu đối tượng + hậu quả; không
   đặt danger cạnh primary cùng hàng mà không có khoảng tách.
   Danger dạng đặc chỉ ở nút xác nhận cuối trong dialog; nút mở
   vùng nguy hiểm dùng danger-outline/ghost-danger để không hét
   thường trực.
5. **Success** — hiếm: xác nhận hoàn tất một quy trình (ký đạt,
   chốt baseline). Không dùng success thay primary cho "Lưu"/
   "Chạy" thường; xanh lá bão hòa phải giữ nghĩa trạng thái.

Quy tắc cứng:

- **Cấm raw `<button>` ngoài `ui/` và ngoại lệ đã khai.** Ngoại
  lệ hợp lệ duy nhất: phần tử tương tác không phải nút hành động
  (ô bảng chọn hàng, node canvas, tab, mục menu, vùng kéo thả) —
  và khi đó phải có `aria-label`/role đúng, focus-visible rõ,
  touch target đạt mục 8. Ngoại lệ mới phải ghi lý do ngay tại
  code + vào danh sách audit của phase. Mục tiêu P6.7.1: raw
  button hành động về 0; số còn lại đều thuộc loại ngoại lệ trên
  và đếm được bằng grep.
- Nút ghi (lưu/chạy/ký/gửi) phải phân biệt được với nút xem bằng
  variant + nhãn động từ cụ thể ("Lưu mapping", "Chạy kiểm
  chứng", không "OK"/"Thực hiện"). Nút chỉ icon cho hành động ghi
  là cấm; icon-only chỉ cho hành động phụ quen thuộc (đóng, làm
  mới, mở rộng) kèm tooltip + aria-label.
- Trạng thái loading: khóa bấm + spinner + `aria-busy` (Button đã
  có), giữ nguyên kích thước nút không nhảy layout. Disabled phải
  kèm lý do nhìn thấy được hoặc tooltip (menu disabled kèm lý do
  là mẫu đúng) — nút xám câm là lỗi.
- Thứ tự trong hàng nút: primary ở vị trí nhất quán toàn hệ
  (cuối hàng phía phải ở footer dialog/form; đầu toolbar màn),
  danger tách xa primary nhất có thể. Không đổi thứ tự theo màn.

## 5. Icon

- **Một bộ duy nhất: lucide-react**, import từng icon (tree-shake;
  cấm `import * as icons`). Không emoji làm icon, không SVG tự vẽ
  rời, không icon 3D/màu riêng từng module. Thiếu icon phù hợp
  thì chọn icon lucide gần nghĩa nhất + label chữ rõ; không tự
  chế glyph.
- Chuẩn hình: size 18px ở menu/nút, 16px inline trong chữ/bảng,
  20–24px ở thẻ nhóm/empty-state; stroke mặc định lucide (2),
  không trộn stroke mỏng/dày trong cùng vùng; icon tile menu
  32×32px, bo góc 8px, nền màu nhóm nhạt, icon màu nhóm đậm.
- Icon luôn đi cùng label chữ ở menu và nút quan trọng. Icon-only
  bắt buộc: `aria-label` + tooltip hiện khi hover/focus, touch
  target ≥44px. Icon trang trí cạnh chữ thì `aria-hidden`.
- Cùng một khái niệm = cùng một icon toàn hệ (chạy = Play, lưu =
  Save/Check theo ngữ cảnh đã chốt, cảnh báo = TriangleAlert,
  khóa = Lock…). Bảng ánh xạ khái niệm→icon sống ở
  `shell/icons.tsx` (module) + `ui/status-core.ts` (trạng thái);
  thêm khái niệm mới thì đăng ký vào đó, không import rải rác
  mỗi view một icon khác nhau cho cùng việc.
- Icon trạng thái trong StatusBadge/Alert/Toast theo token
  notice/status, không theo màu nhóm. Icon alarm đỏ/vàng chỉ khi
  có bất thường thật.

## 6. Typography, spacing, elevation, bo góc

- Thang chữ cố định, không cỡ lẻ: tiêu đề màn 20px/600, tiêu đề
  thẻ/panel 15–16px/600, thân 14px, phụ/muted 13px, nhãn nhóm/
  eyebrow 11–12px/600 uppercase letter-spacing nhẹ. Số liệu đo/
  tag/giá trị dùng tabular-nums để cột số không nhảy.
- Nhịp spacing bội số 4px; khoảng cách giữa nhóm > trong nhóm
  (menu: mục cách nhau 2–4px, nhóm cách nhau 16–20px; form:
  trường 12px, cụm trường 24px). Mật độ mặc định thoáng cho
  tablet; bảng dữ liệu dày được phép nén hàng nhưng touch target
  của phần tử bấm trong hàng vẫn ≥44px theo chiều cao vùng chạm
  (padding trong suốt nếu cần).
- Elevation tiết chế: bề mặt phẳng + viền 1px là mặc định; shadow
  chỉ cho lớp nổi thật (dialog, menu thả, toast, faceplate
  popup). Không shadow trang trí cho mọi thẻ — phân cấp bằng nền
  surface/surface-2 + viền + khoảng cách trước, shadow sau.
- Bo góc thống nhất: nút/input/tile 8px, thẻ/panel 12px, dialog
  16px, badge pill. Không trộn bo góc vuông/tròn tùy màn.
- Header màn chuẩn: eyebrow màu nhóm (tên nhóm) + tiêu đề +
  mô tả một dòng muted + hàng hành động phải (primary cuối).
  Màn nào cũng theo khung này để mắt không phải học lại.

## 7. Trạng thái tương tác

- **Focus-visible:** vòng focus 2px token `--vcs-focus` + offset,
  hiện rõ trên mọi bề mặt kể cả tile màu nhóm và nền primary;
  không bao giờ `outline: none` không thay thế. Thứ tự Tab theo
  thứ tự đọc/hành động, dialog bẫy focus và trả focus khi đóng.
- **Hover/active:** đổi nền theo token action-*-hover/active đã
  có; không đổi kích thước/vị trí khi hover (không nhảy layout).
  Mục menu hover nền surface-2, active theo mục 3.
- **Selected/current:** nền + viền/vạch + `aria-current`/
  `aria-selected`, không chỉ màu chữ. Hàng bảng chọn: nền
  row-selected + checkbox/radio khi chọn nhiều.
- **Disabled/readonly:** disabled giảm tương phản nhưng chữ vẫn
  đọc được (không mờ dưới ngưỡng đọc), kèm lý do; readonly khác
  disabled — giá trị vẫn chọn/copy được, nền readonly riêng,
  không khóa focus khỏi trường chỉ-đọc cần đọc bằng trình đọc
  màn hình.
- **Loading:** skeleton cho vùng nội dung lớn, spinner trong nút
  cho hành động; không chặn toàn màn vì một panel tải chậm;
  trạng thái rỗng (EmptyState) nêu nguyên nhân + hành động tiếp
  theo, không để khoảng trắng câm.
- **Lỗi:** lỗi trường gắn tại trường (viền + icon + chữ), lỗi
  hành động qua Alert/Toast có mã diagnostic khi có; không chỉ
  tô đỏ viền.

## 8. Tiếp cận: contrast, chạm, chuyển động

- Contrast WCAG 2.1 AA: chữ thường ≥4.5:1, chữ lớn/UI component
  ≥3:1, kiểm tự động bằng `scripts/check-contrast.mjs` — token
  mới/cặp màu mới phải thêm vào danh sách cặp kiểm, không chỉ
  tính tay một lần. Cả 3 theme (sáng/tối/hmi-calm) đều phải đạt;
  theme tối không phải đảo màu máy móc.
- Touch target ≥44×44px cho mọi phần tử bấm trên tablet (Button
  size tablet min-h-11 là chuẩn; icon-only min-w-11). Desktop
  được nén xuống 40px chỉ ở toolbar dày đã khai, không nén nút
  hành động chính.
- `prefers-reduced-motion`: tắt blink/spinner quay/chuyển cảnh
  trượt; trạng thái nhấp nháy alarm chuyển thành viền/icon tĩnh
  vẫn phân biệt được. Animation chỉ để chỉ quan hệ không gian
  (mở panel, chuyển màn ≤200ms), không trang trí lặp vô hạn
  ngoài blink alarm có chủ đích.
- Không dựa vào hover để lộ hành động duy nhất (tablet không có
  hover): hành động trong hàng bảng phải bấm được trực tiếp hoặc
  qua menu nút thật.
- Kiểm bằng bàn phím thuần mỗi phase UI: Tab tới được mọi hành
  động, Enter/Space kích hoạt, Esc đóng lớp nổi, focus không
  biến mất sau khi dialog đóng/nội dung tải lại.

## 9. Token: nơi duy nhất chứa màu

- Màu chỉ sống ở `apps/web/src/index.css` (token `--vcs-*`,
  `--hmi-*`) và `apps/web/src/ui/tokens.ts` (canvas/chart).
  `scripts/check-ui-tokens.mjs` cấm hex hard-code ngoài hai nơi
  này — không nới script để qua gate; thiếu token thì thêm token.
- Đặt tên theo nghĩa, không theo màu: `--vcs-group-design`,
  `--vcs-action-primary-bg`, không `--vcs-teal-600` dùng trực
  tiếp trong component. Thang màu thô (nếu có) chỉ là lớp dưới
  token ngữ nghĩa.
- Thêm token = thêm đủ 3 theme + cặp contrast vào
  check-contrast + ánh xạ Tailwind `@theme inline` nếu dùng qua
  utility. Token chỉ có ở theme sáng là lỗi.
- Logo/màu công ty (D-019) khi anh cấp sẽ thay giá trị token
  accent/nhóm, không sửa component. Vì vậy component không bao
  giờ biết hex cụ thể.
- Chart palette (`--vcs-chart-1…16`) không dùng màu alarm cho dữ
  liệu thường; series bất thường mới được dùng đỏ/vàng và phải
  kèm nhãn.

## 10. Quy trình audit + screenshot + gate

Mọi phase chạm UI (kể cả phase tính năng có màn mới) phải qua:

1. **Audit trước khi sửa:** đếm raw `<button>`/variant/icon bằng
   grep (ghi lệnh + số vào plan), liệt kê màn thiếu/thừa primary
   trong phạm vi phase. Số liệu, không cảm tính.
2. **Screenshot before/after** cùng viewport/dữ liệu mẫu cho màn
   bị chạm, cả theme sáng + tối (hmi-calm khi chạm shell/menu).
   Screenshot Help trong cùng PR phải chụp lại nếu giao diện đổi
   — Help cũ chụp giao diện cũ là tài liệu sai.
3. **Gate checklist UI** (ngoài gate FULL thường):
   - `check:contrast` + `check:ui-tokens` xanh, cặp token mới đã
     đăng ký kiểm.
   - Grep raw button không tăng; ngoại lệ mới có lý do tại code.
   - Mỗi màn chạm tới: ≤1 primary/vùng hành động, danger tách
     vùng, disabled có lý do, icon-only có aria-label+tooltip.
   - Menu/nhóm: lọc vai trò không lộ nhóm rỗng/nội dung internal;
     trainee/witness kiểm bằng tài khoản vai thật trong e2e.
   - Bàn phím: Tab/Esc/focus-visible qua màn mới; axe 0
     serious/critical ở e2e đích.
   - Bundle: icon import từng cái, không kéo cả thư viện; shell
     vẫn dưới trần, chunk lazy không phình vì icon.
   - Reduced-motion + touch target kiểm ở màn mới.
4. **Probe đối kháng UX** khi đổi shell/token: theme tối/hmi-calm
   mọi màn chính, chữ dài vi/en tràn nút/menu, zoom 200%, viewport
   tablet hẹp, tên dự án/thiết bị dài, trạng thái rỗng/lỗi/
   loading, vai trainee. Lỗi tràn/mất nút là lỗi thật, không
   "để phase sau" nếu phase này chạm vùng đó.

## 11. Lỗi hay gặp

- Tô màu nhóm lên nút primary/badge → mắt mất mốc "nút chính luôn
  xanh, đỏ là nguy hiểm". Màu nhóm chỉ ở tile/nhãn/vạch active.
- Thêm primary thứ hai vì "việc này cũng quan trọng" → cả hai
  cùng mất tính chính. Tách vùng hoặc hạ cấp kèm lý do.
- Dùng đỏ cho "nổi bật" (số lượng, nhãn mới) → pha loãng alarm;
  ở hiện trường đỏ phải luôn nghĩa là có chuyện.
- Icon-only không tooltip/aria vì "nhìn là hiểu" → tablet không
  hover, trình đọc màn hình câm, người mới không hiểu.
- Đổi màu bằng hex trong view cho nhanh → check-ui-tokens đỏ,
  theme tối/hmi-calm vỡ, D-019 sau này không thay được.
- Chỉ kiểm theme sáng → theme tối chữ muted trên surface-2 và
  tile nhóm là chỗ contrast hay chết nhất.
- Screenshot Help không chụp lại sau đổi giao diện → hướng dẫn
  chỉ sai vị trí nút, tệ hơn không có hình.
- Nén touch target để "gọn" → tablet đeo găng ở hiện trường bấm
  nhầm hàng bên cạnh; gọn bằng spacing/typography, không bằng
  vùng chạm.

## 12. Checklist tự kiểm

- [ ] Quét 3 giây: biết nhóm, biết hành động chính, biết bất thường.
- [ ] ≤1 primary/vùng; danger tách vùng + confirm; ghost không
      gánh hành động ghi quan trọng.
- [ ] Raw `<button>` mới = 0, hoặc ngoại lệ khai lý do tại code.
- [ ] Màu mới chỉ qua token `--vcs-*` đủ 3 theme + cặp contrast
      đăng ký; check:contrast + check:ui-tokens xanh.
- [ ] Icon lucide chuẩn size/stroke; icon-only có aria-label +
      tooltip; khái niệm cũ dùng icon cũ.
- [ ] Menu nhóm đúng taxonomy 6 nhóm; lọc vai không lộ nhóm rỗng.
- [ ] ISA-101 runtime không bị màu shell rò vào; đỏ/vàng chỉ
      bất thường; nghĩa không chỉ bằng màu.
- [ ] Focus-visible, Tab/Esc, touch ≥44px, reduced-motion qua
      màn mới; axe e2e đích 0 serious/critical.
- [ ] Screenshot before/after sáng+tối; Help screenshot chụp lại
      nếu giao diện đổi; chữ dài vi/en + zoom 200% không tràn.

## 13. Số liệu P6.7.1 và danh sách ngoại lệ raw button

Đo trên base `ad11b39` (develop sau PR #204 P6.6.3 + hotfix
Problems PR #203), branch `m6/p6.7.1-ux-visual-hierarchy`:

- Raw `<button>` (quét `apps/web/src/**/*.tsx`, loại `*.test.tsx`):
  **276 → 39**. Chuyển 237 về `Button`/`IconButton` variant
  (primary theo vùng, secondary mặc định, ghost, danger-outline;
  danger đặc chỉ xác nhận cuối). Cuối phase (đếm lại trên tip
  gate, `grep -rn --include='*.tsx' '<Button\b' apps/web/src`
  loại `*.test.tsx`, tương tự cho từng literal variant):
  611 `<Button>` + 13 `<IconButton>` trong src; literal
  `variant="primary"` 75 (rải theo màn/vùng/dialog, không đồng
  thời), `danger-outline` 21, `danger` 7, `ghost` 165,
  secondary là mặc định không ghi literal. Segmented/tab/list-selected không dùng primary
  (selected = secondary + `aria-pressed`/`aria-selected`/
  `aria-current`, unselected = ghost).
- Contrast: `check-contrast` **369 → 462 cặp** 3 theme WCAG 2.1
  AA (thêm accent-2, 6 nhóm × 3 theme × tile/eyebrow/text/focus,
  danger-outline); sát ngưỡng nhất dark badge info 4.63:1/4.5:1.
  Hai lệch mock tối thiểu vì AA: dark primary-hover `#1c66bd`
  (mock `#2b7dde` với chữ trắng chỉ 4.12:1); accent-2 sáng
  `#0e7490` không dùng làm chữ trên surface-3/row-selected
  (4.25/4.39:1), chỉ trên surface/app-bg/panel/table-bg.
- Bundle: shell **313.7 KB gzip / 350 KB** (313.2 trước bổ sung Event log 21:55), twin lazy
  **159.3 KB gzip / 200 KB** (`check-bundle` ĐẠT). Baseline hash
  3/3 không đổi. i18n 2.853 khóa vi/en khớp.
- Screenshot Help: chụp lại **37/38 file** (19 crusher/help
  1152×720 server thật + 18 trạng thái thật do e2e spec ghi:
  alarm/hmi/libraries/process/training/twin headless
  swiftshader/intake); `intake-terminal-light.png` là ảnh
  terminal không đổi giao diện nên giữ nguyên. Registry 48 mục /
  38 file, 10 mục dùng chung file qua `sharedSrcId`.

Ngoại lệ raw `<button>` còn lại (tổng trần 23 sau P6.7.4 đợt 1 —
LegacyApp gỡ đóng băng: nav 9 tab về `Tabs` segmented, nút
header/banner về `Button`, raw button 16 → 0; khóa bằng
`apps/web/src/ui/raw-button-budget.test.ts` — file ngoài danh
sách phải 0, file trong danh sách không vượt trần; test cũng
khóa mọi `IconButton` có `aria-label` + `title` tooltip):

| File | Trần | Lý do |
|---|---:|---|
| `ui/Button.tsx` | 1 | chính component Button |
| `ui/Tabs.tsx` | 1 | tab `role=tab`/`aria-selected` |
| `ui/DataTable.tsx` | 1 | tiêu đề cột sắp xếp |
| `ui/Alert.tsx` | 1 | link mã chẩn đoán underline mở Help |
| `shell/Shell.tsx` | 1 | scrim phủ đóng drawer tablet |
| `components/HmiRuntime.tsx` | 3 | widget/symbol/numeric HMI runtime ISA-101 trên canvas |
| `components/TagValueCell.tsx` | 1 | ô giá trị Bool TRUE/FALSE chọn ghi |
| `components/Communications.tsx` | 2 | hàng chọn gateway + tab `role=tab` |
| `components/CeView.tsx` | 1 | ô ma trận C&E chọn cause/effect |
| `components/PlantDesigner.tsx` | 2 | hàng chọn gợi ý + hàng chọn thiết bị |
| `components/PlcWorkspace.tsx` | 1 | hàng chọn file PLC |
| `components/HmiDesigner.tsx` | 3 | mục palette widget/symbol (2) + hàng chọn problem |
| `views/ProcessStudio.tsx` | 3 | mục palette kéo-thả + cổng in/out node canvas |
| `views/TwinView.tsx` | 1 | hàng chọn node twin |
| `views/RunWatchView.tsx` | 1 | hàng chọn tag watch (`aria-pressed`) |

Thêm ngoại lệ mới phải sửa cả bảng này + `RAW_BUDGET` trong test
kèm lý do; giảm được ngoại lệ thì hạ trần + tổng 23 tương ứng.
