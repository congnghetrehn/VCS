# Rà soát bộ spec/plan/checklist VCS M7–M8 trước khi build

**Ngày:** 2026-12-31 · **Người rà:** assistant (Charmy) · **Phạm vi:** thư mục SharePoint `0-VCS` + các file sinh trong phiên (M7 v1.5, P7.9 rev 2, checklist P7.9) · **Trạng thái:** để owner duyệt

**Giới hạn:** rà dựa trên metadata và phần đầu/nội dung trích của từng file tìm được qua tìm kiếm; **chưa đọc trọn văn bản từng plan** P7.0–P7.6, P8.0–P8.7. Không truy cập repo code (AGENTS.md, STATE.md… nằm trong repo, không trong `0-VCS`). Kết luận "không tìm thấy" nghĩa là tìm kiếm không trả về, chưa chắc là không tồn tại.

## 1. Hiện trạng tài liệu

| Nhóm | Bản mới nhất | Ghi chú |
|---|---|---|
| M7 spec | **v1.5** (file đầu ra phiên này) — SharePoint còn **v1.4** | Cần tải v1.5 lên thay |
| M8 spec | v1.2 (2026-12-31 02:51) | Viết trước M7 v1.4/v1.5 |
| Plan M7 | P7.0 rev3; P7.1–P7.8 rev1; **P7.9 rev2** (đầu ra phiên này; SharePoint còn rev1) | |
| Plan M8 | P8.0–P8.8 rev1 | |
| Checklist M7 | P7.2, (P7.0?–P7.6) mẫu chi tiết; P7.7, P7.8 mẫu rút gọn; **P7.9 rev3** (đầu ra) | Hai mẫu khác nhau — F-03 |
| Checklist M8 | P8.0–P8.4, P8.7 mẫu chi tiết; P8.5, P8.6, P8.8 mẫu rút gọn | F-03 |
| Hồ sơ cổng | `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev1 (theo M7 v0.9, M8 v0.8) | G7.3, G7.4, G7, G8.3, G-C0, G-C1 chưa có — F-05 |

## 2. Phát hiện

Mức: **Blocker** = phải xử lý trước khi giao agent build · **Major** = xử lý trước cổng liên quan · **Minor** = dọn khi tiện.

| ID | Mức | Phát hiện | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| F-01 | **Blocker** | Bản trên SharePoint lạc hậu so với quyết định đã chốt: M7 spec còn v1.4 (chưa có PD-106…PD-110, §15.6), P7.9 còn rev1, checklist P7.9 còn rev1 | Metadata `0-VCS` | Tải M7 v1.5, P7.9 rev2, checklist P7.9 rev3 lên `0-VCS`, xóa bản cũ |
| F-02 | **Blocker** | **File trùng tên** trong `0-VCS` (hai bản khác ID): P7.7-checklist, P7.9-checklist, P8.0-checklist, P8.2-checklist. Agent/verifier có thể đọc nhầm bản | Kết quả tìm kiếm trả hai sourcedoc khác nhau cho cùng tên | Giữ một bản (bản sửa sau cùng, đủ sheet), xóa bản kia; kiểm thêm các file khác |
| F-03 | **Major** | **Hai mẫu checklist không cùng quy ước.** Mẫu chi tiết (P7.2, P8.0–P8.4, P8.7): sheet Hướng dẫn, kết quả PASS/FAIL/NOT RUN/**WAIVER**/N/A, cột Loại kiểm (Máy/Người/Owner), Bắt buộc, Tổng hợp tự tính. Mẫu rút gọn (P7.7, P7.8, P7.9, P8.5, P8.6, P8.8): Chưa kiểm/Đạt/Không đạt/NOT RUN, **không có WAIVER/N/A**, không Loại kiểm | Nội dung checklist; GATES rev1 §0.2 bắt buộc đúng 5 giá trị PASS/FAIL/NOT RUN/WAIVER/N/A | Chuẩn hóa 6 checklist rút gọn sang mẫu chi tiết (giữ mã T…, thêm Loại kiểm, Bắt buộc, sheet Hướng dẫn, Tổng hợp). Làm trước khi viết hồ sơ cổng G7.3/G8.3 |
| F-04 | **Major** | **Trùng mã mục kiểm** giữa checklist: P7.7 dùng `G7-1…G7-3` (mục cổng của P7.7); checklist P7.9 rev2 dùng `G7-1…G7-7` cho sheet G7 | Checklist P7.7; P7.9 rev2 | **Đã sửa** trong P7.9 rev3: đổi thành `G7C1-1…7`. Quy ước: mã mục cổng = `<phase>-G…`, không dùng tên cổng trần |
| F-05 | **Major** | Hồ sơ cổng mới có G7.0–G7.2, G8.0a–G8.2 (rev1, theo M7 v0.9/M8 v0.8). Thiếu: **G7.3, G8.3, G7.4, G7 (đóng M7), G-C0, G-C1**. G7 đã đổi định nghĩa (PD-87: dựng lại P7.C1 bằng builder thuộc G7) | GATES rev1 header; M7 v1.5 §15.2 | Viết `GATES-G7.3-G7.4-G7_G8.3.md`; G-C0/G-C1 viết cùng plan P7.C0/P7.C1. Kiểm lại GATES rev1 với M7 v1.5 (G7.0–G7.2 không đổi nội dung theo §15.2 — chỉ cần cập nhật dòng nguồn) |
| F-06 | **Major** | Kit chung M7+M8 (P8.8 §7.1, PD8-129) liệt kê fixture FX-1/FX-1R/FX-4; P7.9 thêm FX-1I/FX-1P/FX-4P có **canary** và mô phỏng dữ liệu customer. Chưa có quy tắc loại trừ khỏi kit | P8.8 §7.1; P7.9 rev2 §7.1 | Ghi rõ (M8 spec §14 + P8.8): FX-1P/FX-4P/FX-1I và danh sách canary **không vào kit**; chỉ dùng trong CI. Thêm một dòng kiểm vào checklist P8.8c |
| F-07 | **Major** | P7.8 rev1 viết theo M7 v1.2; quyết định "kit Windows P7.8 là **một kit chung M7+M8**" (M7 v1.3 / PD8-129) có thể chưa phản ánh trong P7.8 plan/checklist | M7 v1.3 changelog; P7.8 header (Spec M7 v1.2) | Kiểm P7.8 §7.3; nếu thiếu → P7.8 rev2 (chỉ sửa §7.3 + T8c tương ứng) |
| F-08 | Minor | M8 scene schema được P8.6 nâng v1.1 (thêm `environment`, sửa PD8-36) sau khi P8.2 rev1 viết với scene schema v1 | M8 v1.1 changelog | Thêm ghi chú trong P8.2 §schema: "v1.1 additive ở P8.6, không đổi đóng băng v1"; không cần rev mới nếu P8.6 đã nêu migration |
| F-09 | Minor | Dòng "Nguồn" của plan/checklist trỏ phiên bản spec lúc viết (P7.6 → M7 v0.9, M8 v0.3; P8.0 → M8 v0.4…). Không sai, nhưng agent có thể mở nhầm mục đã đổi số | Header các plan | Thêm vào AGENTS/STATE quy tắc: "spec hiện hành = M7 v1.5, M8 v1.2; số § trong plan theo spec hiện hành, phiên bản trong header là lịch sử" |
| F-10 | Minor | Trạng thái spec không đồng nhất: M7 "chưa duyệt triển khai phase nào **ngoài P7.0**"; M8 "chưa duyệt triển khai phase nào" | Header M7, M8 | Chốt một câu chung khi phát lệnh build (mục #2) |
| F-11 | Minor | Repo kit (AGENTS.md, AUTONOMY.md, STATE.md — P7.6 §1 có tham chiếu) không nằm trong `0-VCS`; chưa xác nhận STATE/ROADMAP đã có M7/M8 | P7.6 §1 | Mục #2: audit repo bằng agent-project-kit (chế độ AUDIT/EVOLVE) |
| F-12 | Minor | `Content-reference-project-selection.xlsx` và `M7-spec-v1.5-delta-reference-projects.md` (đầu ra trước đó) chưa đối chiếu với M7 v1.5 §15.6 | Thư mục đầu ra | Đối chiếu khi lập plan P7.C1; trọng số/K/S/B lấy theo §15.6 |

## 3. Nhất quán đã kiểm — không phát hiện vấn đề

- Thứ tự §15.1 ↔ phụ thuộc plan: P7.9 cần P7.8, P8.3, P8.7 (bước 8–10) trước bước 12 — khớp P7.9 E1–E5.
- P8.8 phụ thuộc P7.8 (kit, ma trận), P7.6 (bundle), P8.7 — khớp M7 §15.1 bước 10.
- PD-87: dựng lại P7.C1 bằng builder thuộc G7, không thuộc G7.4 — khớp M7 v1.5 §15.2, P7.9 rev2 §8, checklist P7.9 rev3.
- PD-106 polycom®: M7 v1.5 §15.4, §15.6.4, §20, Phụ lục D và P7.9 rev2 §9 thống nhất; không ảnh hưởng plan Framework (chỉ Content).
- Template schema v1 → v1.1 (PD-80) → v1.2 (PD-100) đều additive; P7.2 (đóng băng v1) không cần sửa.

## 4. Việc cần làm (thứ tự)

| # | Việc | Ai | Mức |
|---|---|---|---|
| 1 | Tải M7 v1.5, P7.9 rev2, checklist P7.9 rev3 lên `0-VCS`; xóa bản cũ | Owner | F-01 |
| 2 | Dọn file trùng tên (P7.7, P7.9, P8.0, P8.2 checklist) | Owner | F-02 |
| 3 | Chuẩn hóa 6 checklist rút gọn sang mẫu chi tiết | Assistant | F-03 |
| 4 | Bổ sung quy tắc loại fixture canary khỏi kit (M8 §14, P8.8, checklist P8.8c) | Assistant | F-06 |
| 5 | Kiểm P7.8 §7.3 về kit chung; rev2 nếu thiếu | Assistant | F-07 |
| 6 | Viết hồ sơ cổng G7.3, G7.4, G7, G8.3; cập nhật nguồn GATES rev1 | Assistant | F-05 |
| 7 | Ghi chú P8.2 về scene v1.1; quy tắc phiên bản spec hiện hành trong AGENTS/STATE | Assistant | F-08, F-09 |
| 8 | Sang mục #2 (bàn giao build): audit repo, cập nhật ROADMAP/STATE/PROMPTS | Assistant + owner | F-10, F-11 |
