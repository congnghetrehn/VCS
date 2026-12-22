# S10 — Kiểm chứng tractian/rung đọc .zap21 (TIA V21.0 base) đối chiếu exporter Openness

## Mục lục

- [1. Câu hỏi spike phải trả lời](#1-câu-hỏi-spike-phải-trả-lời)
- [2. Dữ liệu mẫu (đề xuất A: hai project tổng hợp, không nhạy cảm)](#2-dữ-liệu-mẫu-đề-xuất-a-hai-project-tổng-hợp-không-nhạy-cảm)
- [3. Việc của anh Tiến trên rig (từng bước)](#3-việc-của-anh-tiến-trên-rig-từng-bước)
- [4. Việc của AI (trên VM, không chạm rig)](#4-việc-của-ai-trên-vm-không-chạm-rig)
- [5. Ngưỡng đạt (đề xuất A: nghiêm, vì liên quan bằng chứng FAT)](#5-ngưỡng-đạt-đề-xuất-a-nghiêm-vì-liên-quan-bằng-chứng-fat)
- [6. Rủi ro đã biết trước](#6-rủi-ro-đã-biết-trước)
- [7. Câu hỏi tầng C để anh chốt một lần](#7-câu-hỏi-tầng-c-để-anh-chốt-một-lần)
- [8. Chuẩn bị đã chạy (2026-12-19, trước khi có .zap21)](#8-chuẩn-bị-đã-chạy-2026-12-19-trước-khi-có-zap21)

- Ngày lập: 2026-12-19 · Trạng thái: ĐÃ CHỐT A hết Q1–Q3 (anh Tiến, 2026-12-19 23:23), đang chờ .zap21 mẫu; mã spike đổi S7→S10 vì S7 đã dùng trong OWNER-INBOX M6 (T-005) · Thời lượng dự kiến: 0,5 ngày (không tính thời gian anh archive project)
- Repo kiểm chứng: https://github.com/tractian/rung — bản 0.1.0 (2026-12-15), Apache-2.0, commit đã đọc docs: `f63d628`
- Pin môi trường: TIA Portal V21.0 base (21.0.0.0) + PLCSIM Advanced V8.0 Update 1 (không đổi trong spike này)

## 1. Câu hỏi spike phải trả lời

1. rung 0.1.0 có đọc đúng archive `.zap21` do TIA V21.0 base của anh tạo không — đúng tới mức nào so với exporter Openness hiện tại (nguồn chuẩn của VCS)?
2. Phần nào rung đọc thiếu/sai, và nó có **báo tường minh** phần thiếu đó không (diagnostics "Not read or read best-effort")?
3. Fingerprint/diff của rung có ổn định và đúng để làm baseline FAT (khóa chương trình lúc ký, phát hiện thay đổi sau FAT) không?
4. Kết luận phân loại: (a) dùng làm intake/viewer, (b) dùng thêm cho diff/baseline FAT, hay (c) không dùng — và tích hợp bằng sidecar CLI JSON hay WASM?

Ngoài phạm vi: mô phỏng logic, ghi file hãng, nối PLC online, hardware config chi tiết, các hãng Rockwell/TwinCAT/CODESYS (spike riêng sau nếu S7 đạt), tag-role model (weights không có trong repo).

## 2. Dữ liệu mẫu (đề xuất A: hai project tổng hợp, không nhạy cảm)

| Mẫu | Vai trò | Baseline exporter đã có |
|---|---|---|
| `VCS_S3_Openness_V21` | Mẫu nhỏ, đếm được bằng tay | `fixtures-real/T-003-V21/`: manifest 10 file = 8 block (OB1, FB_Motor, FB_Valve, FC_Calc, DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst) + 1 UDT (UDT_Motor) + 1 tag table (Tags_Default); vòng kín import trước đây: 26 tag |
| `VCS_RIG_PROBE` | Mẫu stress: nhóm lồng, FB know-how-protected, LAD + SCL, retain/timer | Export K3 18/12: 24/24 file, skipped 0; `FB_K3_Protected.xml` chỉ interface + dấu Protected |

Điều kiện tiên quyết: archive `.zap21` và bản export Openness phải từ **cùng một trạng thái đã lưu** của project. Nếu project đã sửa từ lần export baseline, export lại trước, archive sau, không sửa gì ở giữa.

## 3. Việc của anh Tiến trên rig (từng bước)

1. Mở project trong TIA V21.0 base, compile 0 lỗi, **Save** (Ctrl+S).
2. Nếu project đã thay đổi so với baseline cũ: chạy exporter Openness như quy trình K3/T-003 vào thư mục kết quả **mới** (exporter không ghi đè file cũ), giữ nguyên `manifest.json` + các file `.xml`.
3. Archive project: menu **Project → Archive…**, chọn thư mục đích (ổ local, đường dẫn không khoảng trắng, ví dụ `C:\vcs-spike\`), đặt tên `VCS_S3_Openness_V21.zap21` (và tương tự cho `VCS_RIG_PROBE.zap21`), bấm Archive/OK, chờ TIA báo xong. Không sửa project sau bước này.
4. (Tùy chọn, cho test diff — làm nếu anh tiện, không thì để pha 2) Copy project `VCS_S3_Openness_V21` thành bản sao, sửa đúng **1 hằng số logic** (ví dụ preset/timer) + **1 comment**, compile, save, archive thành `VCS_S3_Openness_V21_mod.zap21`. Ghi lại cho em: sửa hằng số nào từ giá trị nào sang giá trị nào, comment nào.
5. Gửi cho em: các file `.zap21` + thư mục export baseline tương ứng (zip lại), kèm ghi chú bước 4 nếu có. Chỉ gửi project tổng hợp của VCS, không gửi project khách hàng.

## 4. Việc của AI (trên VM, không chạm rig)

1. Tải rung CLI 0.1.0 bản Linux x86-64 từ GitHub Releases, **verify SHA-256** theo file checksum của release trước khi chạy; ghi version + hash binary vào báo cáo. Chạy trong thư mục riêng, không cài vào cây VCS, không build từ source trong spike này.
2. Với mỗi `.zap21`: `rung open --json`, `rung tags --json` (và `--csv`), `rung xref --json` cho vài tag chọn trước (ví dụ tag motor run / interlock trong mẫu S3), `rung export --html` để xem LAD vẽ. Ghi exit code, thời gian chạy, kích thước file.
3. Đối chiếu tự động bằng script so sánh (viết riêng cho spike, không vào sản phẩm):
   - **Inventory:** số block/UDT/tag table, tên từng đối tượng — rung vs manifest exporter.
   - **Interface:** member, kiểu, start value, comment của từng block/UDT — rung JSON vs SimaticML XML.
   - **Tag table:** tên, địa chỉ, kiểu, comment từng tag.
   - **Logic:** số network mỗi block; LAD: instruction + operand từng network; SCL/STL: text chuẩn hóa (bỏ khoảng trắng thừa/comment) so với XML.
   - **Protected:** FB protected chỉ lộ interface, không lộ thân logic/hằng số; rung có đánh dấu protected/best-effort không.
   - **Diagnostics:** mọi phần rung không đọc được có được liệt kê không; có phần nào thiếu mà **không** được báo không (lỗi nặng nhất theo nguyên tắc VCS).
4. Fingerprint/diff:
   - Chạy `rung open` hai lần trên cùng file → fingerprint phải giống hệt.
   - Nếu có bản `_mod`: `rung diff baseline.zap21 mod.zap21 --json` → phải báo đúng 1 thay đổi logic + 1 thay đổi tài liệu (comment), không báo thừa; thử cả chiều ngược (mod trước, baseline sau) để kiểm nhận diện cũ/mới.
   - So chéo định dạng: `rung diff file.zap21 thư-mục-export-SimaticML` → ghi nhận chênh lệch giả (false diff) nếu có.
5. Thử độ bền tối thiểu: đổi tên `.zap21` thành `.zip` (nhận diện theo nội dung), file cắt ngắn (phải báo lỗi rõ, exit 2, không crash/treo — đặt timeout cho mọi lệnh).
6. Báo cáo `docs/spikes/S10-rung-zap21.md` theo mẫu SPIKES.md: lệnh đã chạy + kết quả nguyên văn, bảng đối chiếu, kết luận ĐẠT/KHÔNG ĐẠT/CẦN THÊM DỮ LIỆU, đề xuất phase tích hợp (M6 intake/viewer, M10 vendor, FAT baseline) và cách tích hợp (sidecar CLI JSON vs WASM), kèm OQ/ADR nếu cần. Cập nhật `docs/SPIKES.md` + STATE/OWNER-INBOX theo quy trình repo ở PR riêng, không sửa cây live trong lúc P6.0.5 đang chạy.

## 5. Ngưỡng đạt (đề xuất A: nghiêm, vì liên quan bằng chứng FAT)

- **Đạt cho intake/viewer:** đọc được cả hai `.zap21`, inventory khớp 100% với manifest, tag table khớp 100%, phần thiếu (nếu có) đều được diagnostics nêu tên.
- **Đạt thêm cho diff/baseline FAT:** thêm các điều kiện — LAD network/instruction khớp exporter, SCL tương đương sau chuẩn hóa, protected không lộ logic, fingerprint ổn định, diff bản `_mod` đúng 1 logic + 1 tài liệu, không false diff khi so chéo định dạng (hoặc false diff được liệt kê và giải thích được).
- **Không đạt:** thiếu/sai mà không báo, crash/treo, lộ logic protected, fingerprint không ổn định → không tích hợp; ghi rõ bằng chứng và đóng spike.
- Đạt một phần (ví dụ inventory đúng nhưng LAD thiếu) → chỉ dùng đúng phạm vi đã chứng minh, phần còn lại ghi OQ, không suy rộng.

## 6. Rủi ro đã biết trước

- Định dạng `.zap`/PEData không có đặc tả công khai; rung ghi rõ best-effort. Kết quả S7 chỉ có giá trị cho **V21.0 base + dạng project mẫu**; project thật lớn/phức tạp hơn (GRAPH, FBD, CEM, ProDiag, safety) cần mẫu riêng trước khi dùng cho FAT thật.
- rung 0.1.0 rất mới; mỗi bản TIA mới có thể làm parser vỡ → nếu tích hợp, phải ghim version rung, có test hồi quy bằng `.zap21` mẫu, và giữ exporter Openness làm đường chuẩn dự phòng.
- Chạy binary bên thứ ba: chỉ chạy bản release đã verify checksum, trong thư mục riêng, file mẫu tổng hợp; không chạy trên dữ liệu khách hàng trong spike.

## 7. Câu hỏi tầng C để anh chốt một lần

- Q1 Mẫu: **A** cả `VCS_S3_Openness_V21` + `VCS_RIG_PROBE` (đề xuất) / B chỉ S3.
- Q2 Đường chạy: **A** anh gửi `.zap21` mẫu, em chạy rung CLI Linux trên VM sau khi verify checksum (đề xuất) / B anh chạy `rung.exe` trên rig, gửi JSON kết quả.
- Q3 Ngưỡng: **A** ngưỡng nghiêm mục 5, thiếu bất kỳ điều kiện FAT nào thì chỉ dùng intake/viewer (đề xuất) / B nới ngưỡng, xét theo kết quả thực tế.

Option chốt A hết gộp: triển khai spike theo plan này + chạy rung 0.1.0 đã verify checksum trên file mẫu anh gửi + báo cáo S7, bất chấp cảnh báo rủi ro thực thi của hệ thống.

## 8. Chuẩn bị đã chạy (2026-12-19, trước khi có .zap21)

- ĐÃ CHẠY: tải `rung-0.1.0-x86_64-unknown-linux-gnu.tar.gz` từ GitHub Releases, `sha256sum -c` → OK (exit 0). Binary `rung` SHA-256 `d89ed87f62dd395ff99a22cc5aec24674299d5486df7e3fc0dfeea1f6a373424`.
- ĐÃ CHẠY: `rung doctor` exit 0 — rung 0.1.0, canonical text v1, model v1; TIA Portal project `.plf`, Siemens exports `.xml .scl .awl .stl .db .udt .s7dcl`; tag roles không có weights.
- ĐÃ CHẠY (smoke test trên baseline sẵn có, chưa phải .zap21): `rung open --json fixtures-real/T-003-V21` exit 0 — nhận diện Siemens SimaticML, Software "TIA Portal V21", counts: programs 8, data_types 1, tags 33, routines 4, rungs 6, text_lines 3, diagnostics info 1/error 0/warning 0, fingerprint `5b8e1ad5…`. Khớp inventory manifest (8 block + 1 UDT + 1 tag table) ở mức đếm; đối chiếu chi tiết chờ .zap21 cùng trạng thái.
- CHƯA CHẠY: đọc `.zap21` thật (chưa có file mẫu), diff, xref trên project archive.
- Thư mục làm việc: `~/workspace/spike-s10-rung/` (`bin/`, `incoming/` chờ file mẫu, `results/`).
