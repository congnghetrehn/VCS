# SPIKES — Thử nghiệm nhỏ để giảm rủi ro (làm sớm, giới hạn thời gian)

## Mục lục

- [S6 — Môi trường Windows (0.5 ngày)](#s6--môi-trường-windows-05-ngày)
- [S1 — Khảo sát độ phủ ngôn ngữ trên mã thật (0.5–1 ngày)](#s1--khảo-sát-độ-phủ-ngôn-ngữ-trên-mã-thật-051-ngày)
- [S4 — Bench node-opcua (0.5 ngày)](#s4--bench-node-opcua-05-ngày)
- [S5 — SCADA smoke test (0.5 ngày, cần SCADA)](#s5--scada-smoke-test-05-ngày-cần-scada)
- [S2 — PLCSIM Advanced "hello" (1 ngày, cần PLCSIM)](#s2--plcsim-advanced-hello-1-ngày-cần-plcsim)
- [S3 — Openness export (1 ngày, cần TIA)](#s3--openness-export-1-ngày-cần-tia)
- [S7 — Chuyển đổi mô hình 3D sang GLB (1 ngày; trước M6.6, nên làm sớm)](#s7--chuyển-đổi-mô-hình-3d-sang-glb-1-ngày-trước-m66-nên-làm-sớm)
- [S8 — PDF bằng Playwright trên máy mục tiêu (0.5 ngày)](#s8--pdf-bằng-playwright-trên-máy-mục-tiêu-05-ngày)
- [S9 — Biểu mẫu FAT thật → mapping import (0.5 ngày)](#s9--biểu-mẫu-fat-thật--mapping-import-05-ngày)
- [S10 — rung đọc `.zap21` không cần TIA (đã chạy 2026-12-22)](#s10--rung-đọc-zap21-không-cần-tia-đã-chạy-2026-12-22)
- [Mẫu `docs/spikes/Sx-<tên>.md`](#mẫu-docsspikessx-tênmd)

> Spike = thí nghiệm **0.5–1 ngày** nhằm trả lời một câu hỏi có thể làm đổ kế hoạch. Kết quả ghi vào `docs/spikes/Sx-*.md` (mẫu cuối file) và cập nhật `OWNER-INBOX.md`/`STATE.md`. Spike **không** là mã sản phẩm: có thể bỏ.
> Spike cần phần cứng/phần mềm/ dữ liệu của anh sẽ được AI ghi thành mục 🔑 trong `OWNER-INBOX.md` kèm hướng dẫn từng bước; AI tiếp tục làm việc khác trong lúc chờ.

| ID | Câu hỏi cần trả lời | Làm trước | Ai làm | Quyết định bị ảnh hưởng |
|---|---|---|---|---|
| **docs/SPIKES.md/S6** | Môi trường Windows của anh dựng được repo không? (Node, pnpm, Playwright, cổng, .NET SDK) | P0.1 | AI viết script kiểm; anh chạy | OS phát triển, CI, đường dẫn |
| **docs/SPIKES.md/S1** | **Mã SCL/LAD thật** của anh dùng những cấu trúc/lệnh/kiểu nào? M1 phủ được bao nhiêu %? | P1.2 | Anh đưa mã; AI thống kê | Phạm vi M1 (STRING? mảng nhiều chiều? lệnh nào ưu tiên?) |
| **docs/SPIKES.md/S4** | node-opcua có đạt 2 000 monitored item @100 ms với CPU ≤ 25%? | P4.4 | AI | Pull vs push (ADR) |
| **docs/SPIKES.md/S5** | SCADA đích nối được server OPC UA mẫu kiểu `s7-1500` + policy bảo mật không? | P4.4 | Anh (có SCADA) + AI viết server mẫu | Mặc định bảo mật, `namespaceIndex`, quy trình Trust |
| **docs/SPIKES.md/S2** | PLCSIM Advanced "hello": tạo/adopt instance, đọc/ghi bit & byte vùng, `RunToNextSyncPoint`, đo RTT/chu kỳ, kiểm giấy phép | trước M5 (tốt nhất sớm) | Anh + AI viết console C# | Khả thi lockstep, tên API bulk-I/O, tốc độ, giấy phép, môi trường CI |
| **docs/SPIKES.md/S3** | TIA Openness xuất 1 block + 1 bảng tag: SimaticML trông thế nào ở bản TIA của anh? | trước P5.7 | Anh + AI viết exporter tối thiểu | Parser SimaticML, fixture, phiên bản hỗ trợ |
| **docs/SPIKES.md/S7** | Mô hình 3D thật chuyển sang GLB giữ được phân cấp/tên node/pivot không? | trước P6.6.1 (nên sớm, song song M6.0) | Anh đưa mô hình (docs/OWNER-INBOX.md/X-011, docs/OWNER-INBOX.md/T-005); AI thử chuỗi chuyển đổi | Hợp đồng đầu vào 3D (docs/specs/M6-webapp-spec.md/§12.1), ngân sách tam giác/kích thước |
| **docs/SPIKES.md/S8** | Chromium headless (Playwright) chạy được trên máy chạy FAT để in PDF không? | trước P6.3.9 | Anh kiểm trên máy mục tiêu (docs/OWNER-INBOX.md/T-006, docs/OWNER-INBOX.md/D-017); AI viết hướng dẫn/script mẫu | PDF tự động hay in từ trình duyệt (docs/specs/M6-webapp-spec.md/§9.11) |
| **docs/SPIKES.md/S10** | rung 0.1.0 đọc `.zap21` TIA V21.0 base không cần TIA tới đâu (inventory/tag/protected/diff)? | trước M6.8 | AI đo trên `.zap21` tổng hợp S3/probe; anh cấp `_mod.zap21` cho diff | Intake/viewer/diff tư vấn M6.8; exporter Openness vẫn nguồn chuẩn FAT |
| **docs/SPIKES.md/S9** | Biểu mẫu FAT thật của công ty map vào `fat/procedures` + mẫu báo cáo thế nào? | trước P6.3.7 (nên sớm) | Anh đưa biểu mẫu ẩn danh (docs/OWNER-INBOX.md/X-009); AI phân tích mapping | Profile import FAT + bố cục báo cáo (docs/specs/M6-webapp-spec.md/§9.8, §9.11) |

## S6 — Môi trường Windows (0.5 ngày)
- **Làm:** `scripts/doctor.mjs` kiểm: phiên bản Node/pnpm/git, quyền ghi, cổng 4170/4840/1502 rảnh, Playwright cài được trình duyệt, (tùy chọn) `dotnet --info`, mã hóa/ EOL git (`core.autocrlf`).
- **Đạt khi:** `pnpm install` + một test mẫu + một e2e mẫu chạy trên máy anh.
- **Đầu ra:** báo cáo + hướng dẫn khắc phục vào `docs/spikes/S6-env.md`.

## S1 — Khảo sát độ phủ ngôn ngữ trên mã thật (0.5–1 ngày)
- **Anh đưa:** ≥ 10 khối thật ẩn danh (SCL/LAD/FBD; xuất nguồn SCL từ TIA bằng "Generate source" nếu được) và danh sách các FB "kiểu công ty" (motor, valve, group).
- **AI làm:** script đếm cấu trúc (IF/CASE/FOR…), kiểu dữ liệu, lệnh/ FB hệ thống (TON/CTU/SCALE_X/…), việc dùng `STRING`, `ARRAY` nhiều chiều, `POINTER/ANY/VARIANT`, `ENO`, truy cập `:P`, `RD_SYS_T`…; so với M1 Phụ lục A; ước tính **% block chuyển được** và **top 10 lệnh/kiểu thiếu** (theo tần suất).
- **Đầu ra:** `docs/spikes/S1-coverage.md` + đề xuất điều chỉnh phạm vi M1 (SCR nếu cần).

## S4 — Bench node-opcua (0.5 ngày)
- **Làm:** server node-opcua 2 000 biến, client tạo 2 000 monitored item @100 ms, mô phỏng đổi 5% giá trị mỗi 100 ms; đo CPU, độ trễ cập nhật, bộ nhớ; thử **pull** (getter) vs **push** (`setValueFromSource`).
- **Đạt khi:** có số liệu đủ để chọn; ghi ADR.

## S5 — SCADA smoke test (0.5 ngày, cần SCADA)
- **Làm:** AI dựng server node-opcua mẫu có vài node `ns=3;s="Tag"` + `"DB"."Member"`, security None và Basic256Sha256; anh thử kết nối từ SCADA đích; ghi lỗi gặp (chứng chỉ, URI, hostname, policy).
- **Đầu ra:** `docs/spikes/S5-scada.md` + danh sách chính sách bảo mật được chấp nhận.

## S2 — PLCSIM Advanced "hello" (1 ngày, cần PLCSIM)
- **Anh:** cài PLCSIM Advanced, nhóm `PlcSimUsers`, tạo 1 instance, tải chương trình mẫu rất nhỏ (ví dụ OB1 sao chép `%I0.0 → %Q0.0`, một bộ đếm trong DB).
- **AI viết** console C# (net48, API bản đang cài; **đọc manual/ header đi kèm**): liệt kê instance, `PowerOn/Run`, `UpdateTagList`, đọc/ghi bit & byte vùng, đọc tag symbolic, đặt chế độ SingleStep + `RunToNextSyncPoint()` 1000 lần.
- **Đo:** RTT một lần trao đổi; số chu kỳ/giây ở lockstep; thời gian `reset`; hành vi khi ghi input (có được lấy ở đầu chu kỳ?).
- **Ghi:** kết quả vào `docs/facts/plcsim-api-*.md` (F-xxx `VERIFIED`) + `docs/spikes/S2-plcsim.md`.

## S3 — Openness export (1 ngày, cần TIA)
- **Anh:** TIA ở **Offline**, nhóm `Siemens TIA Openness`, một dự án nhỏ (SCL + LAD + DB standard + DB optimized + UDT + bảng tag).
- **AI viết** exporter tối thiểu (net48, tham chiếu `Siemens.Engineering.dll` của bản đang cài) xuất block/ UDT/ bảng tag + manifest; **không sửa dự án**.
- **Đầu ra:** ≥ 10 file SimaticML (đưa vào kho fixture riêng), phát hiện khác biệt phiên bản, `docs/facts/simaticml-*.md`.

## S7 — Chuyển đổi mô hình 3D sang GLB (1 ngày; trước M6.6, nên làm sớm)
- **Anh đưa:** một mô hình thật (cooler/ crusher) từ Inventor/E3D/Navisworks/Revit (hoặc file đã chuyển) + quy ước tên thiết bị.
- **AI làm:** thử chuỗi chuyển đổi (ví dụ → FBX/IFC → GLB; hoặc công cụ có sẵn của anh), kiểm **giữ phân cấp & tên node**, đơn vị/ trục, bộ phận chuyển động tách node + pivot; tối ưu bằng gltf-transform (dedupe/prune/simplify/meshopt); đo số tam giác, kích thước, thời gian nạp trong three.js.
- **Đầu ra:** `docs/spikes/S7-3d.md` + `docs/3d-pipeline.md` bản nháp (hợp đồng đầu ra) + mẫu GLB cho fixture. Ghi giới hạn (mất metadata? cần đặt lại pivot?).

## S8 — PDF bằng Playwright trên máy mục tiêu (0.5 ngày)
- Kiểm: Chromium headless chạy được trên máy chạy FAT (quyền/ chính sách IT); in HTML báo cáo mẫu ra PDF A4; so sánh hai lần in (tất định?); kích thước/ font tiếng Việt; thời gian với báo cáo 200 trang.
- **Đầu ra:** `docs/spikes/S8-pdf.md`; nếu không khả thi → quy trình "in từ trình duyệt" + cảnh báo trong UI.

## S9 — Biểu mẫu FAT thật → mapping import (0.5 ngày)
- **Anh đưa:** 1–2 quy trình FAT Excel/Word thật (ẩn danh) và mẫu báo cáo.
- **AI làm:** phân tích cấu trúc (mục, bước, tiêu chí, ký), đề xuất mapping vào `fat/procedures` + bố cục báo cáo; liệt kê trường thiếu/ thừa.
- **Đầu ra:** `docs/spikes/S9-fat-template.md` + profile import mẫu.

## S10 — rung đọc `.zap21` không cần TIA (đã chạy 2026-12-22)
- **Plan/báo cáo:** `docs/spikes/S10-rung-zap21-plan.md`, `docs/spikes/S10-rung-zap21.md`; plan tích hợp `docs/plans/M6.8-rung-intake.md`, phase đầu `docs/plans/P6.8.1.md`.
- **Kết quả:** ĐẠT intake/viewer (inventory + tag table khớp 100% mẫu S3/probe, protected kín + diagnostic nêu tên, file hỏng từ chối rõ); ĐẠT MỘT PHẦN diff/baseline (fingerprint `.zap21`-so-`.zap21` ổn định, so chéo export còn false diff protected/dấu ngoặc kép, diff `_mod` thật ĐÃ CHẠY 2026-12-23: logic 10→11 bắt đúng sạch false diff hai chiều, nhưng comment network LAD không được đọc và không diagnostic nêu tên — docs/OWNER-INBOX.md/X-013, phụ lục trong báo cáo S10).
- **Quyết định:** M6.8 rung chỉ intake/tư vấn, đóng gói ghim version + SHA-256, không tự tải/PATH; exporter Openness nguồn chuẩn FAT/interface protected.

## S11 — Blender headless → GLB element (1 ngày, CHƯA CHẠY)
- **Câu hỏi:** pipeline Blender headless xuất GLB cho element synthetic có đạt gate element không?
- **REQ liên quan:** máy có Blender cho P7.1/G7.0.
- **Tiêu chí đóng:** 1 element khó xuất GLB + gate CLI xanh + log/phiên bản Blender nộp trong báo cáo spike.
- **NOT RUN:** chưa có máy Blender thì ghi NOT RUN, không ghi đã chạy và không suy đoán kết quả.

## S12 — FPS GPU tích hợp (0.5 ngày, CHƯA CHẠY)
- **Câu hỏi:** fixture crusher-library có đạt ngân sách FPS trên GPU tích hợp không?
- **REQ liên quan:** laptop GPU tích hợp cho P7.1/G7.0.
- **Tiêu chí đóng:** số FPS đo thật + cấu hình máy + ngân sách đối chiếu trong báo cáo spike.
- **NOT RUN:** chưa có laptop GPU tích hợp thì ghi NOT RUN, không suy đoán số FPS.

## S13 — Peer stub / rig rehearsal (1 ngày, CHƯA CHẠY)
- **Câu hỏi:** peer stub/injector có chạy với rig TIA/PLCSIM ở mức tối thiểu không, giữ nguyên `official:false`?
- **REQ liên quan:** rig cho P8.0c/G8.0a.
- **Tiêu chí đóng:** phiên rehearsal tối thiểu chạy + bằng chứng rig + giới hạn ghi rõ trong báo cáo spike.
- **NOT RUN:** chưa có rig thì ghi NOT RUN, không ghi đã chạy; kết quả rehearsal không phải bằng chứng FAT.

## Mẫu `docs/spikes/Sx-<tên>.md`
```
# Sx — <tên> · Ngày · Người/AI thực hiện · Môi trường (OS, phiên bản phần mềm)
Câu hỏi:
Cách làm (lệnh/ mã, liên kết commit):
Kết quả (số liệu/ log nguyên văn):
Kết luận: ĐẠT / KHÔNG ĐẠT / CẦN THÊM DỮ LIỆU
Quyết định đề xuất (ADR/SCR/OQ):
Việc tiếp theo:
```
