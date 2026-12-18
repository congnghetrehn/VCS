# Plan/guide buổi rig gộp — mọi phần open cần rig/máy thật

> Trạng thái: ✅ K1–K3 ĐÃ CHẠY rig thật 2026-12-18 (layout/timer/OV/
> Retain/String/ioBytes, bridge, exporter — số đo ghi ở
> docs/open-questions.md/OQ-425, docs/open-questions.md/OQ-430,
> docs/open-questions.md/OQ-452, docs/open-questions.md/OQ-454,
> docs/open-questions.md/OQ-457, docs/open-questions.md/OQ-469,
> docs/open-questions.md/OQ-472, docs/open-questions.md/OQ-473 và
> docs/STATE.md/§41). K4 bench + K5 tablet **CHƯA CHẠY — hoãn sang
> tuần sau** (anh Tiến 2026-12-18 17:04). Anh Tiến chốt A/A/A mục 9
> 2026-12-17 16:08; kit offline `vcs-rig-open-kit.zip` (K1–K5).
> Rig: TIA Portal V21.0 base (21.0.0.0) + PLCSIM Advanced V8.0 Update 1,
> instance `VCS_2` IP 192.168.0.1, repo `Z:\PLC\VCS`, project
> `Z:\PLC\VCS-projects`, rig **offline** (không internet, không Node cài sẵn)
> — mọi kit phải đóng gói offline trước buổi.

## Mục lục

- [1. Tổng quan một buổi](#1-tổng-quan-một-buổi)
- [2. Chuẩn bị trước buổi](#2-chuẩn-bị-trước-buổi)
  - [2.1 Em chuẩn bị (kit offline, gửi trước, anh không phải chờ)](#21-em-chuẩn-bị-kit-offline-gửi-trước-anh-không-phải-chờ)
  - [2.2 Anh chuẩn bị](#22-anh-chuẩn-bị)
- [3. Nguyên tắc an toàn trên rig](#3-nguyên-tắc-an-toàn-trên-rig)
- [4. Nhóm 1 — chạy trên rig TIA/PLCSIM V21 (C1 + #21 OV)](#4-nhóm-1--chạy-trên-rig-tiaplcsim-v21-c1--21-ov)
  - [4.1 Layout offset — docs/open-questions.md/OQ-425 + OQ-461-B2 (E11)](#41-layout-offset--docsopen-questionsmdoq-425--oq-461-b2-e11)
  - [4.2 Timer không gọi cập nhật sống — docs/open-questions.md/OQ-457](#42-timer-không-gọi-cập-nhật-sống--docsopen-questionsmdoq-457)
  - [4.3 #21 OV quan sát trực tiếp — VERIFY §14](#43-21-ov-quan-sát-trực-tiếp--verify-14)
  - [4.4 Retain 5 dạng — docs/open-questions.md/OQ-469](#44-retain-5-dạng--docsopen-questionsmdoq-469)
  - [4.5 Download/tagList — docs/open-questions.md/OQ-430](#45-downloadtaglist--docsopen-questionsmdoq-430)
  - [4.6 Backend PlcSim còn lại — docs/open-questions.md/OQ-473 + OQ-472](#46-backend-plcsim-còn-lại--docsopen-questionsmdoq-473--oq-472)
  - [4.7 Exporter protected/--pid — docs/open-questions.md/OQ-452](#47-exporter-protected--pid--docsopen-questionsmdoq-452)
  - [4.8 Nhóm lồng/[BIND] — docs/open-questions.md/OQ-454](#48-nhóm-lồngbind--docsopen-questionsmdoq-454)
  - [4.9 Bench project thật — docs/open-questions.md/OQ-462-B7](#49-bench-project-thật--docsopen-questionsmdoq-462-b7)
- [5. Nhóm 2 — dữ liệu/mẫu thật mang theo (C2/C3/C4)](#5-nhóm-2--dữ-liệumẫu-thật-mang-theo-c2c3c4)
  - [5.1 C2 — X-005 SCADA/S7 (OQ-414 B8/B9, 417-15, 419-2, 432-2, 433-2)](#51-c2--x-005-scadas7-oq-414-b8b9-417-15-419-2-432-2-433-2)
  - [5.2 C3 — X-004 C&E/SimaticML/SCL Call (OQ-445-2, 448-3, đối chiếu 408/409)](#52-c3--x-004-cesimaticmlscl-call-oq-445-2-448-3-đối-chiếu-408409)
  - [5.3 C4 — X-002 mã thật (OQ-105 phần 2)](#53-c4--x-002-mã-thật-oq-105-phần-2)
- [6. Nhóm 3 — tablet/HTTPS P0.9](#6-nhóm-3--tablethttps-p09)
- [7. Bảng thu bằng chứng](#7-bảng-thu-bằng-chứng)
- [8. Rủi ro, fallback, sau buổi](#8-rủi-ro-fallback-sau-buổi)
- [9. Câu hỏi cho anh Tiến](#9-câu-hỏi-cho-anh-tiến)

> Trạng thái: ✅ K1–K3 ĐÃ CHẠY rig thật 2026-12-18 (layout/timer/OV/
> Retain/String/ioBytes, bridge, exporter — số đo ghi ở
> docs/open-questions.md/OQ-425, docs/open-questions.md/OQ-430,
> docs/open-questions.md/OQ-452, docs/open-questions.md/OQ-454,
> docs/open-questions.md/OQ-457, docs/open-questions.md/OQ-469,
> docs/open-questions.md/OQ-472, docs/open-questions.md/OQ-473 và
> docs/STATE.md/§41). K4 bench + K5 tablet **CHƯA CHẠY — hoãn sang
> tuần sau** (anh Tiến 2026-12-18 17:04). Anh Tiến chốt A/A/A mục 9
> 2026-12-17 16:08; kit offline `vcs-rig-open-kit.zip` (K1–K5).
> Rig: TIA Portal V21.0 base (21.0.0.0) + PLCSIM Advanced V8.0 Update 1,
> instance `VCS_2` IP 192.168.0.1, repo `Z:\PLC\VCS`, project
> `Z:\PLC\VCS-projects`, rig **offline** (không internet, không Node cài sẵn)
> — mọi kit phải đóng gói offline trước buổi.

## 1. Tổng quan một buổi

Mục tiêu: đóng tối đa phần còn mở của 18 OQ trong **một buổi ngồi rig**,
download project ít lần nhất. Ba nhóm không trộn:

| Nhóm | Nội dung | Đóng được tại chỗ? |
|---|---|---|
| 1. Rig V21 | docs/plans/open-questions-resolution-todo.md/T-OQ-C1 + #21 OV | Đo xong là đủ bằng chứng đóng/sửa |
| 2. Dữ liệu thật | C2 (X-005), C3 (X-004), C4 (X-002) | Thu thập + kiểm nhanh; em xử lý sau |
| 3. Tablet | P0.9 mkcert + kiosk | Đạt/không đạt ghi tại chỗ |

Lịch trình đề xuất (một buổi ~3,5–4 giờ, có đệm):

| Khối | Việc | Phút |
|---|---|---|
| 0 | Mở máy, kiểm instance/project, chụp trạng thái đầu, giải nén kit | 15 |
| 1 | Project probe gộp P1 download 1 lần: layout (425/461-B2), timer sống (457), OV (21), Retain dạng trong chương trình (469 phần chạy) | 60 |
| 2 | Bridge agent trên cùng chương trình: download/tagList (430), ioBytes/String/create-destroy/lag/0,5x (473/472) | 60 |
| 3 | Exporter: protected/--pid (452), nhóm lồng/[BIND] (454), Retain dạng export (469 phần file), bench project thật (462-B7) | 45 |
| 4 | Thu dữ liệu nhóm 2 (chép file, kiểm nhanh, ghi checklist) | 30 |
| 5 | Tablet/HTTPS P0.9 (nếu cùng LAN) | 30 |
| 6 | Đóng gói bằng chứng, khôi phục instance/project, tổng kết | 15 |

Nếu buổi ngắn hơn: ưu tiên khối 1+2 (đóng nhiều OQ nhất), khối 3 dời buổi sau
không ảnh hưởng.

## 2. Chuẩn bị trước buổi

### 2.1 Em chuẩn bị (kit offline, gửi trước, anh không phải chờ)

| Kit | Nội dung | Trạng thái |
|---|---|---|
| K1 probe SCL | 1 project nguồn `.scl` gộp: DB layout (TON/TOF/TP/TONR/CTD/R_TRIG/UDT lồng), timer không gọi (TP/TOF/TONR), tràn Int + LAD OV, Retain các dạng chạy được | ✅ Đã viết, diff kit VERIFY, chưa import TIA thật |
| K2 bridge probe | Bridge agent exe đóng gói offline (.NET) + script chạy chuỗi 430/473/472, tự ghi log JSON | Agent có sẵn `tools/bridge-agent`; ✅ Script chuỗi xong, fake-test VM; agent build offline trên rig |
| K3 exporter | `vcs-tia-export` exe + project mẫu nhóm lồng/protected dựng sẵn (nguồn import) | Exe có sẵn `tools/tia-export`; ✅ Nguồn mẫu xong; exe build trên rig bằng build.bat |
| K4 bench | Script đo bench project thật (thời gian export/import/tag count) | ✅ Xong, dry-run VM |
| K5 tablet | mkcert exe offline + server bundle chạy không cần cài Node/pnpm | ✅ Đã đóng gói, test VM HTTP/HTTPS 200 |
| K6 phiếu thu | Bảng mục 7 in sẵn dạng file điền số | Trong plan này |

Mọi kit: ghi rõ nguồn gốc (code sản phẩm đã gate hay script đo một lần),
đã test ở đâu (VM fake), timeout từng bước, log tự ghi file — anh chỉ chạy
và gửi lại thư mục kết quả.

### 2.2 Anh chuẩn bị

- Máy rig như thường lệ; xác nhận instance `VCS_2` và project hiện tại trong
  instance là gì trước buổi (chụp màn hình PLCSIM Advanced).
- Dữ liệu nhóm 2 theo checklist mục 5 (nếu có sẵn hôm đó).
- Tablet + cùng mạng LAN với máy chạy server (nhóm 3).
- USB/thư mục chép kết quả ra máy có internet để gửi em.

## 3. Nguyên tắc an toàn trên rig

1. **Không ghi đè instance/project gốc khi chưa hỏi anh.** Mọi download đi
   vào project probe riêng (`VCS_RIG_PROBE` ở `Z:\PLC\VCS-projects`) và
   instance riêng nếu tạo được; nếu phải dùng `VCS_2` thì chụp/ghi chương
   trình đang nạp trước, download lại chương trình gốc cuối buổi.
2. Không sửa project thật của anh; project bench (462-B7) chỉ **đọc/export**,
   không download đè.
3. Mỗi khối ghi kết quả ngay vào phiếu thu; mục nào lỗi ghi nguyên văn lỗi,
   không thử đi thử lại quá 2 lần — ghi fallback rồi đi tiếp.
4. CPU nhấp nháy vàng/chưa về RUN xanh: dừng, chụp trạng thái, không download
   tiếp chồng lên.

## 4. Nhóm 1 — chạy trên rig TIA/PLCSIM V21 (C1 + #21 OV)

Thứ tự trong khối 1 dùng **một lần download** chương trình probe gộp;
watch table `W_RIG` tạo sẵn trong kit (danh sách tag + cột Monitor/Modify
ghi rõ trong README kit).

### 4.1 Layout offset — docs/open-questions.md/OQ-425 + OQ-461-B2 (E11)

- Chuẩn bị: K1 (DB standard chứa TON_TIME/TOF_TIME/TP_TIME/TONR_TIME,
  CTD_INT, R_TRIG/F_TRIG/SR/RS, UDT lồng, struct Bool xen Byte/Word/LReal).
- Bước: import nguồn → compile → mở DB, cột **Offset** chụp từng member;
  so với bảng kỳ vọng in trong README kit (TON 16 byte, TONR 20, UDT làm
  tròn chẵn…).
- Bằng chứng: ảnh DB + offset từng member (hoặc export DB XML).
- Đóng khi: offset khớp mặc định → đóng 425 + 461-B2; lệch → ghi số thật,
  em sửa layout/test theo số đo. ~20 phút.

### 4.2 Timer không gọi cập nhật sống — docs/open-questions.md/OQ-457

- TON đã đo 14/12 (ET/Q chạy sống). Còn TP/TOF/TONR: K1 có 3 timer PT=10s,
  bật `enCall` 3s rồi tắt gọi, đọc ET/Q ở watch table mỗi ~2s tới 12s.
- Bằng chứng: 3 dãy số ET/Q theo thời gian (ảnh watch hoặc ghi tay).
- Đóng khi: biết TP/TOF/TONR sống như TON hay đóng băng → em chốt mô hình
  timer (đề xuất A trong OQ) + golden. ~15 phút, chạy song song lúc chờ 4.1.

### 4.3 #21 OV quan sát trực tiếp — VERIFY §14

- K1 có mạng LAD: ADD tràn Int (32767+1) → cuộn OV/ENO sau khối ADD ra tag
  `ovSeen`; chạy, đọc `ovSeen` + trạng thái CPU.
- Bằng chứng: ảnh LAD + giá trị tag + CPU RUN/STOP.
- Đóng khi: quan sát được OV hoặc xác nhận không quan sát được + CPU không
  STOP. ~10 phút.

### 4.4 Retain 5 dạng — docs/open-questions.md/OQ-469

Chia hai nửa: dạng **chạy** ở khối 1, dạng **file** ở khối 3.

- Chạy: M retentive 128 byte + timer/counter retentive > 0 → ghi giá trị →
  STOP → RUN → đọc lại (watch table Modify/Monitor).
- File: DB tick Retain cả block → generate source + export SimaticML;
  member struct/UDT lồng tick Retain → export; tag table khi M retentive.
- Bằng chứng: giá trị trước/sau STOP→RUN + thư mục export.
- Đóng khi: từng dạng có format thật hoặc xác nhận TIA không cho phép.
  ~15 phút chạy + 15 phút file.

### 4.5 Download/tagList — docs/open-questions.md/OQ-430

- K2 nối bridge agent vào instance đang chạy chương trình probe; thêm 1 tag
  mới vào project → download → xem log agent: có `tagListUpdated`/PSA-I010,
  tag mới đọc được không cần reconnect không.
- Bằng chứng: log JSON của K2 + thời gian từ download tới tag đọc được.
- Đóng khi: cơ chế phát hiện khớp mặc định hoặc ghi hành vi thật. ~20 phút
  (download lần 2 của buổi, vẫn project probe).

### 4.6 Backend PlcSim còn lại — docs/open-questions.md/OQ-473 + OQ-472

Một chuỗi K2 tự chạy, anh chỉ bấm chạy và chờ log:

1. ioBytes > 1024: chương trình probe có I/Q vượt 1024 byte (K1 khai sẵn
   vùng đệm) → đọc/ghi byte cuối.
2. String tag: đọc/ghi tag String qua agent.
3. Create/destroy instance phụ `VCS_PROBE_TMP` → chạy → hủy; **không đụng
   `VCS_2`** ngoài adopt đọc.
4. Lag 1 cycle: lockstep N cycle, so tag đếm scan PLC vs bước agent (472).
5. CT candidate: chỉ khi K2 báo member tồn tại mới đo, không đoán.
6. timeScale 0,5x: chạy scaled 20s, so sim time trôi.
- Bằng chứng: log JSON K2 nguyên thư mục.
- Đóng khi: từng mục có số đo/lỗi rõ. ~40 phút gồm chờ.

### 4.7 Exporter protected/--pid — docs/open-questions.md/OQ-452

- K3 project mẫu có 1 block know-how protected; mở 2 tiến trình TIA (project
  probe + project mẫu) → chạy exporter `--attach --pid <pid mẫu>` và một lần
  không `--pid` (kỳ vọng dừng rõ vì nhiều tiến trình).
- Bằng chứng: stdout/stderr + exit code + manifest skipped[].
- Đóng khi: protected skip + TIA-W010 + exit đúng, chọn pid đúng project.
  ~20 phút.

### 4.8 Nhóm lồng/[BIND] — docs/open-questions.md/OQ-454

- Cùng project mẫu K3 có nhóm block/type/tag lồng 2–3 cấp → export, xem log
  `[BIND]`, kiểm thư mục xuất đủ file theo cấp nhóm.
- Bằng chứng: thư mục export + log.
- Đóng khi: composition khớp giả định hoặc log chỉ rõ chỗ khác. ~15 phút,
  chung lần chạy 4.7.

### 4.9 Bench project thật — docs/open-questions.md/OQ-462-B7

- K4 chạy trên project thật anh chọn (câu hỏi Q1 mục 9): đếm block/tag,
  thời gian export + import report. Chỉ đọc.
- Bằng chứng: file kết quả bench (số block/tag, giây từng bước).
- Đóng khi: có số thật thay synthetic 500 block/20.000 tag. ~10 phút.

## 5. Nhóm 2 — dữ liệu/mẫu thật mang theo (C2/C3/C4)

Nguyên tắc: ẩn danh theo docs/OWNER-INBOX.md/D-003 A (xóa tên khách/dự án/
IP/ghi chú nội bộ, giữ cấu trúc + tên block/tag kỹ thuật). File thật không
commit, chỉ vào `fixtures-real/` hoặc kênh riêng.

### 5.1 C2 — X-005 SCADA/S7 (OQ-414 B8/B9, 417-15, 419-2, 432-2, 433-2)

Anh chuẩn bị nếu có:

- [ ] File tag/node id SCADA xuất CSV/XML + vài ví dụ `ns=…;s=…`
      (chốt namespaceIndex B9, kiểu Time B8, quote node id).
- [ ] Bộ symbol chuẩn công ty (file/thư mục symbol + quy ước màu/trạng thái)
      cho OQ-417-15.
- [ ] Chính sách bảo mật: policy/mode, chứng chỉ ai cấp, user/anonymous.
- [ ] Chi tiết S7: IP/rack/slot/DB, PUT/GET có bật được không, topology.
- [ ] UaExpert cài sẵn trên máy Windows (kiểm tại chỗ: nối endpoint VCS,
      browse, đọc/ghi 1 tag, chụp ảnh các bước — OQ-419-2; cần server VCS
      chạy từ K5 bundle).
- [ ] CPU S7 thật nếu có: chạy `vcs s7 probe` (432-2 PDU, 433-2 checklist).

Tại chỗ: UaExpert + s7 probe kiểm được ngay. Còn lại thu file, em đối chiếu
sau. ~30 phút nếu đủ đồ, 5 phút nếu chỉ chép file.

### 5.2 C3 — X-004 C&E/SimaticML/SCL Call (OQ-445-2, 448-3, đối chiếu 408/409)

- [ ] C&E thật ẩn danh + biểu mẫu FAT (XLSX/PDF).
- [ ] SimaticML có timer/counter/IEC Call/FBD (export từ project thật hoặc
      dựng nhanh trong TIA tại chỗ: 1 FB có TON + CTU + NORM_X dạng FBD/LAD
      rồi export bằng K3 — làm tại chỗ được, ~15 phút).
- [ ] SCL có lời gọi Call (export block SCL gọi FB/FC có tham số).
- [ ] Mô tả ngắn start/stop/reset + ký hiệu C&E nếu khác mặc định.

Tại chỗ: dựng + export mẫu Call/FBD. C&E chỉ thu, em đo bindings sau.

### 5.3 C4 — X-002 mã thật (OQ-105 phần 2)

- [ ] ≥10 khối SCL/LAD thật ẩn danh (export source hoặc SimaticML).
Chỉ thu thập; em chạy spike S1 coverage sau, báo lệch dạng SCR.

## 6. Nhóm 3 — tablet/HTTPS P0.9

Theo docs/verify-owner-guide.md/P0.9, gộp cuối buổi nếu tablet cùng LAN:

1. K5: chạy mkcert offline → `mkcert -install` → `mkcert <IP-LAN>` ra cert.
2. Chạy server bundle với `VCS_TLS_CERT`/`VCS_TLS_KEY`, `--host 0.0.0.0`,
   log in URL `https://…`.
3. Cài rootCA lên tablet → mở `https://<IP-LAN>:4170/?kiosk=1`: không cảnh
   báo chứng chỉ, PWA cài được, SW đăng ký.
4. Kiểm kiosk: header ẩn, Fullscreen, Thoát, Wake Lock 5 phút, chặn
   pull-to-refresh/pinch-zoom.
- Bằng chứng: ảnh tablet + model/trình duyệt + đạt/lỗi bước nào. ~30 phút
  (5 phút Wake Lock chạy nền lúc đóng gói bằng chứng).

## 7. Bảng thu bằng chứng

Điền ngay tại rig, gửi kèm thư mục kết quả:

| Mục | Kết quả (số/đạt/lỗi nguyên văn) | File/ảnh |
|---|---|---|
| 4.1 layout 425/461 | | |
| 4.2 timer 457 TP/TOF/TONR | | |
| 4.3 OV #21 | | |
| 4.4 Retain 469 (5 dạng) | | |
| 4.5 tagList 430 | | |
| 4.6 ioBytes/String/create-destroy/lag/0,5x 473/472 | | |
| 4.7 protected/--pid 452 | | |
| 4.8 nhóm lồng 454 | | |
| 4.9 bench 462-B7 | | |
| 5.1 SCADA/S7 C2 | | |
| 5.2 C&E/Call C3 | | |
| 5.3 mã thật C4 | | |
| 6 tablet P0.9 | | |
| Khôi phục instance/project gốc | | |

## 8. Rủi ro, fallback, sau buổi

- Kit lỗi trên rig: ghi log + ảnh, bỏ qua mục đó, **không chặn cả buổi**;
  em sửa kit, mục đó dời buổi sau hoặc anh chạy lại riêng phần lỗi.
- Download fail/CPU STOP: chụp diagnostic buffer, khôi phục chương trình
  trước, ghi nguyên văn.
- Thiếu dữ liệu nhóm 2: ghi rõ thiếu gì, các nhóm khác vẫn chạy.
- Sau buổi em làm: đối chiếu số đo → đóng/cập nhật từng OQ, sửa code/docs
  theo số thật (SCR nếu lệch spec), tick todo C1–C4 phần xong, cập nhật
  OWNER-INBOX/STATE/tracker, báo anh bảng đóng/mở mới.

## 9. Câu hỏi cho anh Tiến

1. Bench 462-B7 dùng project thật nào (tên + đường dẫn trên rig)? Em đề
   xuất project lớn nhất anh có sẵn, chỉ đọc/export.
2. Buổi rig có sẵn SCADA/UaExpert/CPU S7 thật không, hay nhóm 2 chỉ chép
   file? Em đề xuất chép file trước, UaExpert/s7 probe làm nếu đồ có sẵn.
3. Được dùng instance `VCS_2` cho chương trình probe (download đè rồi khôi
   phục cuối buổi) hay tạo instance riêng? Em đề xuất instance riêng
   `VCS_PROBE` nếu license cho phép, an toàn nhất cho chương trình gốc.
