# Audit UI M0–M5 (P6.0.1)

## Mục lục

- [1. Phạm vi và cách kiểm kê](#1-phạm-vi-và-cách-kiểm-kê)
- [2. Khung hiện tại: chưa có shell/module registry](#2-khung-hiện-tại-chưa-có-shellmodule-registry)
- [3. Kiểm kê theo màn hình](#3-kiểm-kê-theo-màn-hình)
- [4. Phát hiện thuộc khung/UI — danh sách sửa trong M6.0](#4-phát-hiện-thuộc-khungui--danh-sách-sửa-trong-m60)
- [5. Phát hiện ngoài phạm vi M6.0 — đề xuất](#5-phát-hiện-ngoài-phạm-vi-m60--đề-xuất)
- [6. Đối chiếu golden path GP1–GP10](#6-đối-chiếu-golden-path-gp1gp10)
- [7. Chuẩn bị spike S7/S9](#7-chuẩn-bị-spike-s7s9)
- [8. Kết luận P6.0.1](#8-kết-luận-p601)
- [9. Cập nhật P6.0.4 (2026-12-19): khung shell/registry/design system đã có](#9-cập-nhật-p604-2026-12-19-khung-shellregistrydesign-system-đã-có)
- [Cập nhật P6.0.5 (2026-12-19)](#cập-nhật-p605-2026-12-19)
- [Cập nhật P6.1.1 (2026-12-20)](#cập-nhật-p611-2026-12-20)
- [Cập nhật P6.1.5 (2026-12-20) — đóng M6.1, chờ G6.1](#cập-nhật-p615-2026-12-20--đóng-m61-chờ-g61)

> P6.0.1 (docs/specs/M6-webapp-spec.md/§18, docs/PROMPTS.md/§6), audit 2026-12-19 trên `develop` `68f3c8f`. Ma trận năng lực CLI/API ↔ UI chi tiết: docs/parity-matrix.md (kiểm bằng `node scripts/check-parity.mjs`). File này là kiểm kê **màn hình + khung + golden path** và danh sách việc sửa; không sửa hành vi M0–M5 trong prompt này.

## 1. Phạm vi và cách kiểm kê

- Đọc code thật, không suy đoán: `apps/web/src/App.tsx` (điều hướng), `apps/web/src/components/*.tsx` (20 component), `apps/web/src/api/*.ts` (client REST), `apps/web/src/ws-client.ts` + `store.ts`, `apps/cli/src/commands/index.ts` (25 lệnh CLI lá), `apps/server/src/*-routes.ts`/`routes.ts`/`ws.ts` (72 route), `packages/schemas/src/protocol.ts` (26 loại thông điệp WS).
- Đối chiếu spec đích: docs/specs/M6-webapp-spec.md/§3.5 (module registry), §5 (shell/design system), §15.2 (GP1–GP10), Phụ lục A (bản đồ route), docs/AMENDMENTS.md/F10 (UI cũ vào khung ở P6.0.5).
- Vai trò: code hiện tại **không có** khái niệm vai trò người dùng (engineer/witness/instructor/trainee của docs/specs/M6-webapp-spec.md/§3.4 chưa tồn tại); chỉ có kiosk (`?kiosk=1`, ẩn điều hướng phía client) và token quản trị phía server (`VCS_ADMIN_TOKEN`, `--hmi-readonly`) mà web không nhập/gửi được. Mọi màn hình dưới đây ghi vai trò là "không phân biệt" trừ khi nêu khác.
- Trạng thái parity tổng: 35 hàng năng lực — có UI 6, một phần 20, chưa có UI 9, ngoại lệ 0 (docs/parity-matrix.md).

## 2. Khung hiện tại: chưa có shell/module registry

| Khía cạnh | Hiện trạng (bằng chứng) | Đích M6 |
|---|---|---|
| Điều hướng | `useState<'tags'\|'plc'\|'import'\|'tia'\|'plant'\|'test'\|'ce'\|'comms'\|'hmi'>` trong `App.tsx`; 9 nút nav cứng; **không router, không URL theo màn hình** (chỉ `?kiosk=1` đọc một lần ở `main.tsx`) → refresh mất view, không deep-link/chia sẻ link tới màn hình/test | Route `/p/:p/...` (Phụ lục A), menu dựng từ module registry (P6.0.4) |
| Module registry | Không tồn tại: grep `registerModule`/`WorkspaceModule` trong `apps/web/src` = 0; thêm màn hình = sửa `App.tsx` (516 dòng, chứa cả WS wiring, kiosk, PWA banner) | `apps/web/src/modules/index.ts` + `registerModule` (docs/specs/M6-webapp-spec.md/§3.5, P6.0.4) |
| Shell | Header (tên dự án, badge kết nối, ngôn ngữ vi/en, theme sáng/tối) + SimBar toàn cục + nav + DiagnosticsPanel luôn ở cuối; không thanh trạng thái, không tìm kiếm toàn cục (Ctrl+K), không chuông jobs/alarm, không inspector phải, không dock Problems/Event/Jobs | docs/specs/M6-webapp-spec.md/§5.1 (P6.0.4/P6.0.5) |
| Dự án | Server một dự án cố định lúc khởi động (`vcs serve <dir>`); UI chỉ hiện tên dự án từ WS `welcome`; không danh sách/tạo/mở/chuyển dự án, không dashboard | Workspace nhiều dự án (P6.0.3), danh sách + wizard + dashboard (P6.0.5) |
| Thành phần dùng chung | Chưa có design system/DataTable/EntityPicker/ExprInput/ZodForm/DiffView/Wizard/JobPanel dùng chung; mỗi trang tự dựng bảng/form (TagManager ảo hóa riêng, Communications 896 dòng, HmiDesigner 1185 dòng); Monaco nạp lười ở PlcEditor/YamlEditor là điểm tốt sẵn có | docs/specs/M6-webapp-spec.md/§5.2–§5.3 (P6.0.4) |
| Trạng thái màn hình | Nhiều trang có lỗi/loading/rỗng tự chế không nhất quán; banner lỗi toàn cục `lastError` + nút dismiss; mất kết nối WS có badge + chặn ghi tag, HMI runtime hiện "?" khi stale | 4 trạng thái trống/tải/lỗi/có dữ liệu mọi màn hình (P6.0.4) |
| Tác vụ dài | Test job có tiến độ WS nhưng không hủy; import session có hủy phía client (xóa session); không JobService/tiến độ %/lịch sử job thống nhất | JobService (P6.0.2) + JobPanel (P6.0.4) |
| Cập nhật sau ghi | Commit import/C&E/TIA, lưu equipment, Build PLC đều **không hot reload** — banner "khởi động lại server"; TagManager đọc file đĩa có thể cũ hơn sim đang chạy | ProjectSession nạp lại có kiểm soát (P6.0.3) |
| Dữ liệu live | WS cho sim/tag/plc/test/comms; plant + comms chi tiết **poll REST** (1 s plant, 5 s comms) vì WS chưa có topic tương ứng | WS v2 topics + seq/resync (P6.0.2) |
| PWA/kiosk | Manifest + service worker (không cache `/api/*`), banner cập nhật, kiosk fullscreen/wake-lock, kiosk chỉ hiện Test Center + C&E và ẩn Bindings/import — nhưng chỉ ẩn phía client, API vẫn gọi được | Kiosk witness/trainee theo vai trò thật (P6.0.2 AuthLite, P6.3.8/P6.4.6) |
| i18n/a11y | vi/en đầy đủ qua `t()`; aria/role có rải rác (78 chỗ) nhưng chưa có kiểm axe tự động trong e2e, chưa trang phím tắt | axe 0 lỗi nghiêm trọng + i18n check (P6.0.4 nền, P6.7.2 kiểm toán) |

**Trang nào đã trong khung, trang nào rời rạc:** cả 9 view đều nằm trong cùng `App.tsx` (header + SimBar + DiagnosticsPanel dùng chung) nên không có trang HTML rời; nhưng **chưa trang nào** nằm trong module registry/route của M6 — tất cả là nhánh `view === '...'` cứng. Đưa vào khung là việc P6.0.5 (docs/AMENDMENTS.md/F10), audit này chỉ ghi nhận.

## 3. Kiểm kê theo màn hình

| Màn hình (view) | Bố cục / thành phần | Thao tác chính | API/WS | Thiếu/lỗi ghi nhận |
|---|---|---|---|---|
| Toàn cục (header + SimBar + Diagnostics) | Header, SimBar (Run/Pause/Step/Reset, tốc độ, sim time, lag), banner lỗi/PWA, DiagnosticsPanel thu gọn | Điều khiển sim, đổi ngôn ngữ/theme, xem diagnostics nạp dự án | WS `sim.*`, `diagnostics`, `error`, `welcome` | Không version/health, không validate lại, không Problems hợp nhất, không tìm kiếm, không trạng thái controller/comms/baseline |
| Tags (`tags`) | TagManager: bảng ảo hóa ≥20 000 dòng, lọc tên/mô tả/controller/vùng/loại/thiết bị, nhóm theo thiết bị, TagValueCell | Ghi tag `free`, ghi thử tag non-free, sửa equipment/role, xuất CSV | WS `tags.*`, `tag.write`; `GET/POST /api/tags` | Lọc trạng thái lỗi không có nguồn dữ liệu; equipment/role từ file đĩa có thể cũ; không tạo/xóa tag; không watch-list/scope |
| PLC (`plc`) | PlcWorkspace: cây file `plc/`, Monaco SCL, Build/Save, Watch (lọc thiết bị), PlantFaultPanel | Sửa/tạo file SCL, build compile-check, watch/write/force/unforce, chèn lỗi plant | `GET/POST /api/plc/files`, `POST /api/plc/build`; WS `plc.*`, `plant.fault.*` | Build không hot reload; không xóa/đổi tên file; không IR dump, không online overlay, không LAD viewer |
| Import (`import`) | ImportWizard 5 bước: tải file/sheet → header/preview 50 dòng → mapping → validate/quickfix → diff/commit; nút tải template XLSX | Import I/O list CSV/XLSX trọn luồng, sửa nhanh IO-W002, hủy session | `GET /api/import/template`, `/api/import/session/*` (10 route) | Commit xong restart server; `--overwrite-manual/--report/--profile` không có UI; session hết hạn 410 về bước 1 |
| TIA (`tia`) | TiaImport: nhập đường dẫn thư mục export phía server + chọn mode symbols/logic/all, dry-run report + diff, Commit | Import SimaticML dry-run/commit | `POST /api/tia/import`, `POST /api/tia/import/commit` | Không upload thư mục từ trình duyệt; `--controller/--merge-io/--on-unsupported` không có UI; commit restart server |
| Plant (`plant`) | PlantDesigner 3 tab (Suggestions/Equipment/Unassigned) + EquipmentInspector (observables, fault, manual/source) + EventLog (≤100 dòng) | Suggest/apply, sửa params thiết bị, gán tag tay + học role, chèn/clear lỗi, đặt manual/source | `POST /api/suggest*`, `GET/POST /api/plant/equipment`, `GET /api/plant/models`, `GET /api/plant`; WS `plant.*` | Poll 1 s thay WS; không topology, không scenario runner UI, không validate plant riêng; apply bị chặn hiện diagnostics + áp dụng phần còn lại |
| Test Center (`test`) | Danh sách file test, grep/tag/seed/fail-fast, tiến độ live, bảng kết quả lọc trạng thái, chi tiết kỳ vọng + biểu đồ, YAML editor, nút báo cáo | Chạy suite, xem kết quả/biểu đồ, build + mở báo cáo FAT HTML | `POST /api/test/run`, `GET /api/test/jobs/:id`, `results/:id`, `chart`, `report`; WS `test.progress` | Không hủy job; thiếu tùy chọn CLI (requirement/only-*/ci/operator/format/strict); kết quả chỉ job gần nhất trong phiên, không lịch sử/so sánh; macro API không dùng |
| C&E (`ce`) | Ma trận cause×effect + đếm trạng thái, chi tiết ô (delay/within), UNBOUND có lý do, import C&E, BindingsEditor (YAML + gợi ý + thử), generate | Import/commit C&E, sửa bindings, áp dụng gợi ý, thử khởi động, sinh test, mở test trong Test Center | `/api/ce/*` (12 route) | `--sheet/--profile/--overwrite-manual/--check` không có UI; kết quả ô chỉ từ job gần nhất; kiosk ẩn bindings/import |
| Communications (`comms`) | Thẻ gateway + thẻ adapter (PLCSIM/S7/OPC UA/Modbus), tab Mapping/Log/Security | Start/stop gateway, sửa/xóa mapping, tải CSV, log verbose/clear, PKI trust/reject/delete, CPU run/stop, tags update, reconnect | `/api/comms/*` (17 route); WS `comms.status`, `comms.log` | Token quản trị không nhập được từ web; policy/mode read-only (đã quyết docs/OWNER-INBOX.md/D-014); `comms lock`/`s7 probe` không có UI; poll 5 s |
| HMI (`hmi`) | HmiView: chọn màn hình, runtime (widget live, momentary/toggle/numeric/confirm), designer (canvas, undo, autosave nháp localStorage, Publish etag + dialog xung đột, test mode) | Vận hành màn hình publish, thiết kế/sửa/publish/xóa màn hình, tạo màn hình mới | `/api/hmi/*` (7 route); WS tag qua store | Config `hmi.yaml` chỉ đọc; không trend/alarm/faceplate/symbol manager; nháp ở localStorage từng máy; runtime không có vai trò trainee/witness |

## 4. Phát hiện thuộc khung/UI — danh sách sửa trong M6.0

Theo thứ tự prompt (docs/specs/M6-webapp-spec.md/§18):

- **P6.0.2 (store/jobs/auth/protocol v2):** AuthLite 4 vai trò + chỗ nhập token trong web (thay `VCS_ADMIN_TOKEN` không nhập được); JobService có hủy/tiến độ cho test/import/sinh test; WS v2 topics thay poll plant 1 s/comms 5 s; `tags.unsubscribe` phía client hoặc bỏ khỏi protocol v2.
- **P6.0.3 (workspace/ProjectSession) — phía server/CLI ĐÃ XONG 2026-12-19 (docs/STATE.md/§44):** WorkspaceService + ProjectSession (đóng không rò, chuyển A→B→A), API `/api/v1/workspace/*`, topic WS `workspace`, `vcs serve <workspace> [--project <id>]`, reload có kiểm soát phía API. **Còn phía UI (P6.0.5):** màn danh sách dự án/wizard tạo/banner chưa mở dự án (route cũ 409 PJ-E005), nối nút nạp lại thay banner restart sau commit import/C&E/TIA/equipment và Build PLC.
- **P6.0.4 (shell/registry/design system):** router + route Phụ lục A (deep-link, refresh giữ màn hình), module registry dựng menu, thanh trạng thái (version/health/controller/comms/Problems), tìm kiếm Ctrl+K nền, thành phần dùng chung (DataTable, DiagnosticList, Wizard, JobPanel, EmptyState, ConfirmDialog), 4 trạng thái mọi màn hình, i18n/a11y nền + axe trong e2e.
- **P6.0.5 (dashboard/Problems/đưa UI cũ vào khung):** màn hình Dự án + wizard tạo dự án, dashboard, Problems hợp nhất (thay DiagnosticsPanel rời), đưa Tags/Import/Plant/Communications/HMI/Test Center/C&E/PLC/TIA vào module registry — không giữ nhánh view cứng trong `App.tsx`; kiosk chuyển thành chế độ theo vai trò (witness/trainee) thay ẩn nav phía client.
- **Dọn route thừa/chưa dùng** (quyết ở P6.0.2/P6.0.3 khi làm API v1): `GET /api/project`, `GET /api/sim/hash`, `GET /api/ce/import/:id`, `GET /api/import/session/:id`, `GET /api/test/macros` hiện không client web nào dùng — hoặc nối UI, hoặc ghi ngoại lệ, hoặc bỏ khi lên `/api/v1`.

## 5. Phát hiện ngoài phạm vi M6.0 — đề xuất

Đã có prompt M6 tương ứng trong docs/parity-matrix.md (cột Việc M6), không cần mục OWNER-INBOX/OQ mới cho từng mục. Ba điểm cần chủ sản phẩm quyết ở cổng G6.0 (ghi tại đây, chưa tạo mục mới vì chưa tới cổng):

1. **Ngoại lệ CLI-only:** `vcs ir dump`, `vcs golden run`, `vcs conformance run` (và có thể `vcs comms lock`) — làm UI trong M6.3/M6.5.7 hay duyệt ngoại lệ theo docs/specs/M6-webapp-spec.md/§19 mục 2. Mặc định audit: vẫn để "chưa có UI", không tự ghi ngoại lệ.
2. **Upload thư mục TIA từ trình duyệt** vs đường dẫn phía server hiện tại — liên quan FileService/giới hạn kích thước (P6.0.2/P6.1.2), không quyết trong audit.
3. **Nháp HMI ở localStorage** — khi có workspace/nhiều máy, nháp nên theo dự án/người dùng (P6.4.1); audit chỉ ghi nhận rủi ro mất nháp khi đổi máy/xóa dữ liệu trình duyệt.

Không phát hiện lỗi hành vi M0–M5 mới trong audit này (kiểm kê tĩnh từ code; không chạy thử UI thủ công — e2e hiện có ở `apps/web/e2e/` gồm import/test-center/ce/hmi/comms/tia/tag-manager/perf-scroll).

## 6. Đối chiếu golden path GP1–GP10

Đích: đi trọn chỉ bằng UI (docs/specs/M6-webapp-spec.md/§15.2). Hiện trạng từng bước:

| GP | Đi được bằng UI hiện tại | Chưa đi được (thiếu) |
|---|---|---|
| GP1 I/O list → báo cáo FAT | Nạp I/O list (Import wizard), gán thiết bị (Plant suggest), chạy thử (SimBar/Tags), sinh test C&E, chạy test, build báo cáo HTML | Tạo dự án wizard, nạp C&E kèm profile, sequence, regression gate, baseline, quy trình/phiên FAT, punch/retest, ký, gói FAT + `package verify` |
| GP2 Hồi quy sau đổi logic | Sửa SCL (PLC workspace), chạy lại test, xem kết quả | Hot reload logic, so sánh run, baseline mới/so sánh baseline |
| GP3 Witness tablet | Kiosk hiện Test Center + C&E (chỉ ẩn phía client) | Đăng nhập vai trò witness, xem phiên FAT, xác nhận/ký, tạo punch, chặn sửa ở API |
| GP4 SAT loop-check | — (chỉ có I/O list + test) | Sinh loop-check, thực hiện tablet, punch, báo cáo loop-check |
| GP5 HMI vận hành | Thiết kế màn hình, runtime, kích lỗi plant, quan sát tag | Faceplate, trend lịch sử, alarm list/ack |
| GP6 Huấn luyện | — | Instructor/trainee, kịch bản, chấm điểm, debrief |
| GP7 Mô hình quá trình | — (plant model có sẵn, không historian) | Nạp historian CSV, calibration, tuning workbench |
| GP8 Equivalence | Chạy test trên SoftPlc/adapter PLCSIM gián tiếp | Recording, chạy A/B open-loop, báo cáo khác biệt |
| GP9 Thư viện/pack | — | Cài pack, áp template, nâng cấp + phân tích tác động |
| GP10 3D | — | Nạp GLB, mapping, animation, click lệnh, chụp bằng chứng (spike S7 chuẩn bị sớm, mục 7) |

Kết luận: **chưa GP nào đi trọn bằng UI**; GP1/GP2/GP5 đi được đoạn đầu (đúng kỳ vọng trước M6 — FAT ở M6.3, HMI hoàn chỉnh ở M6.4, 3D ở M6.6).

## 7. Chuẩn bị spike S7/S9

- **S7 (3D → GLB):** docs/OWNER-INBOX.md/T-005 đã đủ hướng dẫn từng bước (chọn mô hình, xuất định dạng, ẩn danh tên file không sửa tên node, quy ước tên 5–10 ví dụ, đặt `fixtures-real/3d/`, kết quả mong đợi, cách gửi) + docs/OWNER-INBOX.md/X-011 cho dữ liệu. Không bổ sung thêm; chờ mô hình thật của anh, không chạy spike trong P6.0.1.
- **S9 (biểu mẫu FAT → mapping):** docs/OWNER-INBOX.md/X-009 đã nêu cần gì (1–2 quy trình FAT/SAT/loop-check + mẫu báo cáo), ẩn danh thế nào, đặt ở đâu, dùng để chốt docs/OWNER-INBOX.md/D-018, phương án tạm. Bổ sung tối thiểu trong P6.0.1: ghi rõ spike chạy khi có mẫu (trước P6.3.7) và đầu ra `docs/spikes/S9-fat-template.md` + profile import mẫu — đã có ở docs/SPIKES.md/S9, không cần sửa OWNER-INBOX. Chờ biểu mẫu thật, không chạy spike trong P6.0.1.

## 8. Kết luận P6.0.1

- Kiểm kê đủ 9 view + toàn cục, 25 lệnh CLI, 72 route API, 26 loại WS; ma trận parity ở docs/parity-matrix.md và được `scripts/check-parity.mjs` giữ khớp code (exit 0 khi khớp, exit 1 kèm đối tượng/vị trí/hướng sửa khi lệch).
- Khung M6 chưa tồn tại (không router/registry/workspace/vai trò) — đúng phạm vi P6.0.2–P6.0.5; UI cũ đủ giàu để đưa vào khung thay vì viết lại (đặc biệt Import wizard, Plant designer, Test Center, C&E, Communications, HMI designer/runtime).
- Việc tiếp theo: **P6.0.2** store (SQLite/migration/bất biến) + ArtifactStore/JobService/FileService/AuthLite/EventBus + protocol v2.

## 9. Cập nhật P6.0.4 (2026-12-19): khung shell/registry/design system đã có

> Đối chiếu §2–§4 của audit này: các phát hiện thuộc khung đã được xử lý ở P6.0.4 (docs/STATE.md/§45), UI cũ chưa đưa vào khung (P6.0.5).

- **Điều hướng/router:** router lịch sử tự viết + route Phụ lục A, deep-link/refresh chạy (SPA fallback server), menu dựng từ module registry lọc theo vai; legacy 9 view mount `/legacy/*` giữ data-testid. Module chưa tới phase placeholder trung thực nêu phase + việc tiếp.
- **Shell:** top bar (logo VCS tạm/chọn dự án/Ctrl+K/chuông/vai trò/vi-en/theme), sim bar toàn cục WS v2 (stale rõ, disabled theo vai), inspector phải, dock Problems/Event log/Jobs, status bar version/vai, tablet drawer không dock chạm ≥44px, kiosk wake-lock/fullscreen giữ legacy Test/C&E.
- **Design system:** token CSS variables 3 theme sáng/tối/HMI-calm ISA-101-like, components nền StatusBadge/EmptyState/ScreenState 4 trạng thái/ConfirmDialog/DiagnosticList/JobPanel/DataTable 20k/ZodForm/EntityPicker/Wizard/CodeEditor Monaco lười/Kbd/HelpPopover; hoãn ExprInput/DiffView/TraceChart/TrendChart/TimelineEditor/ArtifactViewer tới phase dùng nó (Q3=A).
- **i18n/a11y:** 588 khóa vi/en, `check-i18n` chạy CI đỏ khi thiếu khóa; axe e2e shell/placeholder 0 serious/critical; bundle index JS+CSS 231,4 KB gzip ≤350KB (`check-bundle` CI), chuyển route cached median 91ms.
- **Còn lại:** danh sách dự án/wizard/dashboard thật + đưa UI cũ vào khung + bỏ WS v1 sau một bản (P6.0.5); parity có UI 6/một phần 24/chưa 9 (docs/parity-matrix.md).

## Cập nhật P6.0.5 (2026-12-19)

> Đối chiếu §4/§6: danh sách dự án/wizard/dashboard + đưa UI cũ vào khung đã xong (docs/STATE.md/§46).

- **Dự án:** `/` danh sách thẻ/tìm/lọc/ghim/archived/invalid, mở/nhân bản/đổi tên/archive/export-import zip/hard-delete có điều kiện; wizard `/projects/new` 5 bước (trống/I-O list/mẫu examples, controller demo/none, pack disabled M6.5); dashboard `/p/:p/dashboard` pipeline đếm thật, baseline/FAT placeholder M6.3 không % giả, audit lọc/phân trang, jobs, git (commit UI hoãn ghi rõ).
- **Legacy vào khung:** 9 view ở route mới (tags→`data/io`, import→`data/sources`, plant→`model/equipment`, plc→`controller/code`, tia→`controller/import`, comms→`controller/adapters`, test→`verify/tests`, ce→`data/ce`, hmi→`hmi/screens`), giữ `data-testid`, banner khi `:p` khác dự án đang mở, `/legacy/*` redirect route mới, WS v1 giữ một bản xóa đầu M6.1; kiosk `/?kiosk=1` giữ Test/C&E.
- **Bằng chứng:** GP1 đoạn đầu + ảnh `docs/acceptance/M6/G0/`, gói cổng docs/acceptance/M6/G0.md; parity có UI 8/một phần 22/chưa 9 (docs/parity-matrix.md).
- **Còn lại:** Data hub M6.1, run console M6.2, FAT M6.3, xóa WS v1/REST cũ đầu M6.1.

## Cập nhật P6.1.1 (2026-12-20)

> Đối chiếu §4/§6: WS v1/REST cũ đã xóa, Problems hợp nhất + data refs/rename đã có (docs/STATE.md/§47).

- **Giao thức:** chỉ còn WS v2 + REST `/api/v1/*`; route không client (`/api/health`, `/api/project`, ce/import get, import session get, test macros) đã xóa, parity quét cấm tham chiếu cũ trong code sản phẩm.
- **Problems (DH-05):** dock gộp diagnostic startup + runtime + reference graph (`REF-*`), lọc severity/text/nguồn file, hiện file:line:col và nút nhảy màn nguồn theo file.
- **Data refs/rename:** `/p/:p/data/refs` where-used/impact + chẩn đoán treo; dialog rename diff theo file + undo toast (engineer), TagManager cột "dùng ở" + nút rename; witness/instructor chỉ xem, trainee không thấy module data và API trả 403.
- **Bằng chứng:** e2e rename `BIN01`→`BIN02` trên bản sao crusher-sequence + axe 0 serious/critical + ảnh `docs/acceptance/M6/P6.1.1/refs-rename-dialog.png`; parity có UI 9/một phần 22/chưa 8 (docs/parity-matrix.md).
- **Còn lại:** Data hub P6.1.2–P6.1.5 (equipment/requirements/consistency/topology/design-review), run console M6.2, FAT M6.3.

## Cập nhật P6.1.5 (2026-12-20) — đóng M6.1, chờ G6.1

> Đối chiếu §7.5: design review DR-001…012 đã có màn thật (docs/STATE.md/§51); P6.1.2 sổ nguồn, P6.1.3 consistency, P6.1.4 topology đã merge trước đó (docs/STATE.md/§48–§50).

- **Design review:** `/p/:p/data/design-review` lọc mức/quy tắc/trạng thái/thiết bị + nhóm thiết bị, bằng chứng hàng/cột C&E + gợi ý sửa, accept/revoke engineer (file `tests/design-review.yaml` + audit), xuất CSV/XLSX/JSON, DR-010/011 hiện chưa chạy — M6.3 tường minh; witness/instructor xem+xuất, trainee chặn registry + server 403; Ctrl+K tìm finding.
- **Bằng chứng:** crusher đúng 7 finding DR-008 tính tay, e2e `apps/web/e2e/data-design-review.spec.ts` cổng 4180 + axe 0 serious/critical + ảnh `docs/acceptance/M6/P6.1.5/design-review.png`/`design-review-detail.png`, gói cổng docs/acceptance/M6/G1.md (chưa ký); parity có UI 13/một phần 22/chưa 8 (docs/parity-matrix.md).
- **Còn lại:** anh Tiến xác nhận G6.1 (OQ-508…511 + OQ-512…516), run console M6.2, FAT M6.3 (sequence thật cho DR-010/011).
