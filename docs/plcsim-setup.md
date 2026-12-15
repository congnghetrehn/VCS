# PLCSIM setup (rig V21) — checklist cài đặt / T3 và bản ghi đo thật

## Mục lục

- [1. Rig V21 (đã đo thật 2026-12-10)](#1-rig-v21-đã-đo-thật-2026-12-10)
- [2. Checklist cài đặt từ đầu](#2-checklist-cài-đặt-từ-đầu)
- [3. Nhóm quyền (X-006 mục 2)](#3-nhóm-quyền-x-006-mục-2)
- [4. Mạng và IP instance](#4-mạng-và-ip-instance)
- [5. Bridge Agent (X-006 mục 4 — còn chờ)](#5-bridge-agent-x-006-mục-4--còn-chờ)
- [6. Checklist T3 live](#6-checklist-t3-live)
- [7. Lockstep — chưa đo](#7-lockstep--chưa-đo)
- [8. Còn chờ](#8-còn-chờ)

> Checklist cài đặt/T3 theo docs/specs/M5-plcsim-s7-simaticml-spec.md/§13.3
> và docs/specs/M5-plcsim-s7-simaticml-spec.md/§17 (tiêu chí 5, 7, 10);
> plan docs/plans/P5.9-plan.md/§3 (mục 9). Các sự thật đã đo trên máy
> thật giữ nguyên và ghi rõ ngày đo; mục chưa đo ghi `chưa đo`, không
> suy diễn. Nguồn: docs/OWNER-INBOX.md/X-006,
> docs/test/T-002-test-guide.md/§11.6, docs/compat-matrix.md.

## 1. Rig V21 (đã đo thật 2026-12-10)

- TIA Portal V21.0 (bản gốc, 21.0.0.0); S7-PLCSIM Advanced V8.0 Update 1;
  giấy phép mua riêng (docs/open-questions.md/OQ-421 ĐÃ ĐÓNG). Pin:
  **không** update TIA lên bản mới hơn — giữ V21.0 base + PLCSIM
  Advanced V8.0 Update 1 (docs/compat-matrix.md hàng 1, `primary`).
- Instance `VCS_2` (ID=0, CPUType CPU1511); project `VCS_S2_Hello` (tạo
  mới trên V21, không migrate từ V19); firmware CPU 1511-1 PN V4.1.
- Project VERIFY/conformance: `VCS_VERIFY_V21` ở `Z:\PLC\VCS-projects\`
  (docs/verify-experiments.md/§3,
  docs/test/verify-14/v1/README.md/§1).
- Thư mục API có đủ 3.0–8.0, gồm 6.0 + 8.0 (docs/open-questions.md/OQ-422
  ĐÃ ĐÓNG 2026-12-10 — ĐÁP ÁN: CÓ, client API 6.0 chạy đủ trên runtime
  V8.0).
- Đường dẫn trên máy rig: repo `Z:\PLC\VCS`, project
  `Z:\PLC\VCS-projects`, test/kết quả `Z:\PLC\VCS-tests` (dời từ
  `F:\Coding\vcs` ngày 2026-12-11).

## 2. Checklist cài đặt từ đầu

Cho máy Windows mới, theo đúng pin ở mục 1 (thứ tự này là checklist;
trạng thái rig hiện tại ghi ở từng mục):

- [ ] Cài TIA Portal **V21.0 bản gốc (21.0.0.0)** — không cài update
  mới hơn khi chưa có quyết định đổi pin. *(Rig hiện tại: đã cài,
  đo 2026-12-04/2026-12-10.)*
- [ ] Cài S7-PLCSIM Advanced **V8.0 Update 1** + giấy phép hợp lệ.
  Lưu ý: V8.0 thay thế V6.0 trên cùng một PC — môi trường V19+V6.0
  nguyên vẹn chỉ giữ được trên máy/VM thứ hai (docs/compat-matrix.md
  ghi chú hàng 4). *(Rig hiện tại: đã cài, giấy phép mua riêng.)*
- [ ] Thêm tài khoản Windows vào nhóm `PlcSimUsers` và
  `Siemens TIA Openness`, rồi đăng xuất/đăng nhập lại để token nhận
  nhóm (mục 3). *(Rig hiện tại: đã xác nhận 2026-12-10.)*
- [ ] Enable card Siemens PLCSIM Virtual Ethernet Adapter; đặt IP
  instance (mục 4). *(Rig hiện tại: đã enable, `VCS_2` =
  192.168.0.1.)*
- [ ] Tạo/adopt instance PLCSIM `VCS_2` (CPU 1511, FW V4.1); kiểm tra
  thư mục API có bản 8.0 (và 6.0 nếu cần client API 6.0 trên runtime
  V8.0 — docs/open-questions.md/OQ-422).
- [ ] Clone repo vào `Z:\PLC\VCS` (nhánh `develop`), project TIA ở
  `Z:\PLC\VCS-projects\`, kết quả test ở `Z:\PLC\VCS-tests\`.
- [ ] Compile project trong TIA (sạch) → download xuống instance →
  CPU RUN → kiểm tra bằng watch table trước khi nối VCS
  (docs/verify-experiments.md/§3 cho project conformance).
- [x] Bridge Agent backend Fake: **đã build + chạy trên rig 2026-12-15** (mục 5); điều khiển instance thật chờ P5.4
  (docs/OWNER-INBOX.md/X-006 mục 4).

## 3. Nhóm quyền (X-006 mục 2)

- Tài khoản của anh đã vào nhóm `PlcSimUsers` và
  `Siemens TIA Openness` (xác nhận 2026-12-10).
- `PlcSimUsers` cần cho Bridge Agent điều khiển PLCSIM Advanced;
  `Siemens TIA Openness` cần cho exporter `vcs-tia-export`
  (docs/tia-export.md/§2). Thiếu quyền Windows là lỗi tường minh
  `BRG-E022` (docs/specs/M5-plcsim-s7-simaticml-spec.md/§15), không
  fallback im lặng.
- Sau khi thêm nhóm phải đăng xuất/đăng nhập lại; lần chạy Openness đầu
  tiên TIA có thể hiện hộp thoại xin cấp quyền — chọn Allow/Yes
  (docs/tia-export.md/§2).

## 4. Mạng và IP instance

- Card Siemens PLCSIM Virtual Ethernet Adapter: enable.
- IP instance `VCS_2`: 192.168.0.1 (trùng IP instance V19 `VCS_S2` trên
  rig cũ).
- Bridge Agent mặc định bind `127.0.0.1`, cổng 4850; token HMAC khi
  không loopback (docs/specs/M5-plcsim-s7-simaticml-spec.md/§18).
  Không mở ra mạng ngoài khi chưa có quyết định riêng.

## 5. Bridge Agent (X-006 mục 4 — Fake xong, live PlcSim chờ T3)

- Chạy thử Bridge Agent trên máy mới (docs/OWNER-INBOX.md/X-006 mục 4):
  **phần backend Fake ĐÃ XONG 2026-12-15** — rig cài .NET 8 SDK, build
  cả net48 + net8.0 0 Warning/0 Error, exe net48 `--backend fake` lắng
  nghe `127.0.0.1:4850`. Rig **không có internet**: restore NuGet phải
  dùng kit offline (11 gói .nupkg local, build kèm `--source` thư mục
  gói) — giữ cách này cho P5.4 (không thêm NuGet mới). Lỗi font log
  `l?ng nghe` đã sửa ở P5.4 (console UTF-8). Backend PlcSim thật đã
  code xong (reflection bind, `--backend plcsim`, `--probe` dump
  member, config `plcsimApiVersion` mặc định "8.0"); điều khiển
  instance thật qualify ở buổi T3 mục 6.
- Điều kiện mở P5.9b live: X-006 mục 4 xong + backend P5.4 +
  docs/OWNER-INBOX.md/X-008 (dự án conformance — nay là tái dùng
  `VCS_VERIFY_V21` + `Exp_IO`, docs/verify-experiments.md/§1 C2).
- Khi thử: liệt kê instance, adopt/create, Run/Stop/Reset,
  `tags.update`, đọc/ghi I/Q và symbolic kể cả DB optimized
  (docs/specs/M5-plcsim-s7-simaticml-spec.md/§17 tiêu chí 5). Ghi kết
  quả + ngày đo vào mục này; lỗi ghi nguyên văn mã chẩn đoán.

## 6. Checklist T3 live

Một buổi T3 trên rig V21, thứ tự an toàn trước (chi tiết conformance:
docs/verify-experiments.md/§5):

- [ ] Cập nhật repo `Z:\PLC\VCS`; ghi phiên bản thật của TIA / PLCSIM
  Advanced / firmware CPU vào log buổi chạy (đối chiếu pin mục 1).
- [ ] Instance `VCS_2` chạy, IP 192.168.0.1, card ảo enable, CPU RUN
  với project đã compile sạch (mục 2).
- [x] Probe trước (ĐÃ CHẠY 2026-12-15, overall PASS, F-023): `VCS.Bridge.Agent.exe --backend plcsim --probe > probe-p54.txt 2>&1`
  (build bằng kit offline `--source` như 2026-12-15) — kỳ vọng exit 0,
  `[BIND]` required đủ; gửi `probe-p54.txt` nguyên văn để chốt
  candidate (create/destroy/Stop/PowerOff/ScaleFactor/min-cycle/
  SystemTime/typed tag/STagInfo/EOperatingMode).
- [x] Agent thật (ĐÃ CHẠY 2026-12-15: log lắng nghe đúng tiếng Việt, instances.list thấy VCS_2, adopt OK; create/destroy instance thử CHƯA CHẠY) `--backend plcsim` net48: log `lắng nghe
  127.0.0.1:4850 (backend plcsim)` đúng tiếng Việt; `instances.list`
  thấy `VCS_2`, adopt; create instance thử `VCS_P54` nếu member có →
  PowerOn/Stop/Run/PowerOff/destroy; adopt không destroy được;
  cấm MemoryReset, giữ nguyên chương trình `VCS_2`.
- [x] Tags/I-Q (ĐÃ CHẠY 2026-12-15: 194 tags, type thật Int16/Bool/Float/Struct, đọc/ghi DB_RetProbe đúng 4242/true/3.25/-7, ioLayout 1024/1024, exchange đủ; String + lag 1 cycle CHƯA CHẠY riêng): `tags.update`+`tags.list` khớp project; đọc/ghi
  symbolic Bool/Int/Real/String gồm DB optimized, tên có ngoặc kép
  khớp qua chuẩn hóa; ghi ảnh input → đọc output đúng tính tay, kiểm
  lag 1 cycle F-014 qua agent.
- [x] Lockstep đo mục 7 (ĐÃ CHẠY 2026-12-15: 1000 bước 2161 ms = 462,7 bước/s, vượt mục tiêu 300; instance.reset 8,8-9,4 s chương trình giữ nguyên; timeScale 2x rồi về 1x OK, 0,5x CHƯA CHẠY) (`plcScanMs=10`, ≥1000 bước, ngưỡng ≥100
  bước/s, mục tiêu ≥300) + `instance.reset` đo thời gian, chương
  trình còn nguyên; scaled 2×/0,5× nếu ScaleFactor bind được.
- [ ] Bridge Agent nối được instance (mục 5); thẻ PLCSIM trên UI hiện
  trạng thái agent/instance, version runtime/API, sync mode, drift,
  RTT (docs/specs/M5-plcsim-s7-simaticml-spec.md/§11.2) — trạng thái
  chưa nối phải lộ rõ, không hiện số giả.
- [ ] Exporter live T3 nếu chưa chạy: docs/tia-export.md/§7.
- [ ] Conformance P5.9b: chạy harness `--target plcsim --instance
  VCS_2` theo đợt an toàn → E09/E14 → E02/E12/E13 riêng từng cái cuối
  buổi (docs/verify-experiments.md/§4–§6); gửi `conformance.json` +
  log để đối chiếu matrix/semantics/golden. Ngưỡng G5: ≥ 10/14 ô V21;
  cột V19 `planned — chưa đo (trial hết 22/12/2026)`.
- [x] Đo lockstep (mục 7): 462,7 bước/s trên rig V21, instance VCS_2 adopt, plcScanMs mặc định, 2026-12-15.
- [ ] Mọi DIFF/lỗi: ghi nguyên văn, xử lý theo
  docs/verify-experiments.md/§7 (SCR), không sửa kỳ vọng tại chỗ.

## 7. Lockstep — chưa đo

- **Chưa đo** trên PLCSIM thật: số bước lockstep/giây hiện **chưa có
  số đo nào** — không ghi số suy từ fake agent/SoftPlc.
- Ngưỡng spec (mục tiêu, không phải số đo):
  docs/specs/M5-plcsim-s7-simaticml-spec.md/§14 — tối thiểu
  ≥ 100 bước/giây ở `plcScanMs = 10`, mục tiêu ≥ 300 bước/giây; đo ở
  docs/STATE.md/P5.4 live qualification, P5.9b đối chiếu
  (docs/plans/P5.9-plan.md/§3 mục 14).
- Khi đo, ghi vào đây: ngày, máy, version TIA/PLCSIM/API, project,
  `plcScanMs`, số bước/giây đo được, drift/RTT kèm theo. Dưới
  100 bước/giây: không tự hạ ngưỡng — ghi vào G5 chờ chủ sản phẩm
  quyết (docs/plans/P5.9-plan.md/Phụ lục A).

## 8. Còn chờ

- Đường dẫn repo trên máy mới (X-006 mục 3): ✅ `Z:\PLC\VCS`
  (dời từ `F:\Coding\vcs` ngày 2026-12-11), project
  `Z:\PLC\VCS-projects`, test `Z:\PLC\VCS-tests`.
- Bridge Agent backend Fake trên rig: ✅ 2026-12-15 (mục 5); điều
  khiển instance thật thử ở T3, sau khi P5.4 xong.
- Lockstep thật: chưa đo (mục 7).
- Conformance E01–E14 × V21 bằng harness: chưa đo (P5.9b);
  docs/compat-matrix.md vùng conformance.
- E8 remote: local — chưa thử remote; E9: không áp dụng (rig mới,
  cách (a)).
