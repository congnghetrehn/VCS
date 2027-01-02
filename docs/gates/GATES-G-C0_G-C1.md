# Hồ sơ nghiệm thu cổng — G-C0 và G-C1 (track Content đầu tiên)

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 1 (2026-12-31) — **khung cổng**; tiêu chí chi tiết theo dòng sẽ gắn khi có plan `P7.C0.md`, `P7.C1.md` và checklist  
**Nguồn:** M7 spec **v1.5** §15.1 bước 11, §15.3 (track Content, G-C1), §15.4 (P7.C0, P7.C1, nghiệm thu G-Cn), §15.5 (hàng đợi yêu cầu element — nghiệm thu thuộc G-C0), §15.6 (chọn dự án tham chiếu), §20; M8 spec **v1.2** §15.1 (nội dung diễn tập theo phase content).  
**Đi cùng:** `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev 2 (§0, §1 C-01…C-13, §10); `GATES-G7.3_G8.3.md` (C-14…C-17); `GATES-G7.4.md`.  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

---

## 1. Khác biệt so với các cổng khung (G7.0…G7.4)

| ID | Quy tắc riêng cho cổng Content |
|---|---|
| CC-01 | **Dữ liệu thật là bắt buộc.** G-C1 được định nghĩa là "nội dung thật đầu tiên". Thiếu dữ liệu dự án thật → cổng **BLOCKED**, không WAIVER, **không thay bằng synthetic** (§15.1: phase chờ dữ liệu không được kết luận bằng synthetic). |
| CC-02 | **Phân loại dữ liệu.** Dữ liệu dự án vào như `customer`, chạy offline; đầu ra lên `company` chỉ sau **probe chống rò = 0 + giải phân loại có lý do** (PD-51, PD-105). Pack company **không vào repo core**. Verifier chỉ nhận báo cáo, hash, kết quả probe; không chép dữ liệu thật vào báo cáo cổng (C-15). |
| CC-03 | **Plan + checklist trước khi nghiệm thu.** `docs/plans/P7.C0.md`, `P7.C1.md` viết khi tới lượt (§15.3). Verifier dùng bảng tiêu chí §3, §4 dưới đây; khi checklist ra đời, mỗi dòng checklist phải trỏ về một ID GC0-/GC1- ở đây. Thiếu plan đã owner duyệt → BLOCKED. |
| CC-04 | **Thay đổi schema là kết quả hợp lệ.** Thiếu trường schema ở dữ liệu thật → **schema v2 qua migration có test** là kết quả dự kiến, không phải sự cố (§15.3). Vá schema lặng / sửa file v1 tay → Finding Blocker. |
| CC-05 | **Chốt ngưỡng tạm.** Các ngưỡng synthetic ghi "chốt lại ở G-C1" phải có quyết định owner (giữ hoặc đổi) trong báo cáo cổng — xem GC1-13. |
| CC-06 | **Người duyệt thật.** Danh sách người duyệt theo họ thiết bị phải được owner chỉ định **trước P7.C0** (PD-47, PD8-83, OQ-P79-5). Người duyệt ≠ tác giả cho mọi element/template company. |

## 2. Thứ tự và phụ thuộc

| Cổng | Phase | Điều kiện trước | Ghi chú |
|---|---|---|---|
| **G-C0** | P7.C0 generic equipment library + vận hành hàng đợi yêu cầu element | **G7.1 + G8.2** ký; G7.3 (governance P7.6) đã ký để phát hành qua kênh standard | Song song G-C1 |
| **G-C1** | P7.C1 template **crusher nghiền thô/đập** (không gồm polycom® — PD-106), dựng **thủ công qua pipeline** | **G7.1 + G8.2** ký; dự án tham chiếu chọn theo §15.6, owner ký; dữ liệu X-014 có | Element generic dùng từ P7.C0; thiếu → hàng đợi §15.5 |
| Sau | Dựng lại P7.C1 bằng builder A2 (G7C1-1…7) | G7.4 + G-C1 ký | Thuộc **G7 đóng M7** (PD-87), không thuộc G-C1 |

Ghi chú: P7.C0/P7.C1 có thể bắt đầu trước G7.3/G7.4 (§15.1 bước 11 chỉ cần G7.1 + G8.2); G-C0 cần G7.3 ký thì mới có kênh standard và governance để phát hành.

---

## 3. G-C0 — Generic equipment library + hàng đợi yêu cầu element

**Mục tiêu (M7 §15.4, §15.5; M8 §15.1):** thư viện thiết bị rời dùng chung mọi template ở **mức standard thật** (khác P7.1 synthetic); hàng đợi yêu cầu element chạy trọn vòng; mỗi element generic có injector thiết bị M8 tương ứng hoặc khai "không áp dụng".  
**Điều kiện vào:** G7.1, G8.2, G7.3 ký; plan P7.C0 + checklist owner duyệt; danh sách người duyệt theo họ đã chỉ định (CC-06); bảng dãy kích thước nguồn (tiêu chuẩn công khai, vd frame IEC + chuẩn nội bộ nếu có) đã cấp.

| ID | Tiêu chí | Bằng chứng | NOT RUN/ WAIVER? |
|---|---|---|---|
| GC0-01 | **Phạm vi họ** theo §15.4 có element hoặc lý do loại có owner ký: motor (dãy frame), quạt, bơm, van, damper, băng tải các khổ, gầu tải, feeder, bin/silo, cyclone/duct/cút, hộp số/khớp nối, tủ/MCC/panel, ESTOP, sensor/switch, xi lanh/trạm thủy lực, trạm bôi trơn | Bảng phủ họ × size class | Họ thiếu → WAIVER owner kèm yêu cầu trong hàng đợi |
| GC0-02 | Mọi element qua **gate element** (P7.1/P7.5: schema v1.1, ngân sách K4, hazards/LOTO theo họ, golden render) + lên **kênh standard** qua governance P7.6 | Báo cáo gate có hash + bản ghi duyệt | Không |
| GC0-03 | **Dãy kích thước từ nguồn thật**: mỗi size class có ≥ 1 kích thước thật + provenance (tiêu chuẩn/chuẩn nội bộ); không scale méo ngoài ngưỡng | Bảng size + provenance | Không |
| GC0-04 | **Phân loại đúng**: chỉ dựa tiêu chuẩn công khai → `core`; theo chuẩn nội bộ → `company`; probe xuất pack xanh | Probe + pack index | Không |
| GC0-05 | Owner/người duyệt theo họ duyệt render + kỹ thuật; người duyệt ≠ tác giả | Bản ghi duyệt | Không — cần người duyệt |
| GC0-06 | **Hàng đợi trọn vòng** trên **≥ 2 yêu cầu**: tạo (từ builder/gợi ý/native/FX-4/phase content) → triaged → in-progress → in-gate → released → template dùng được | Lịch sử trạng thái trong repo thư viện | Không |
| GC0-07 | Bản ghi yêu cầu đủ trường §15.5 (nguồn, họ + archetype, size, ≥ 1 kích thước thật cho element company, tài liệu + phân loại, ưu tiên, hạn, element tạm) | Validate schema | Không |
| GC0-08 | **Phát hiện trùng** (cùng họ + size class) trước khi dựng; rejected/duplicate có lý do + trỏ element thay thế | Test + bản ghi | Không |
| GC0-09 | **Element tạm** có nhãn "tạm"; khi element thật phát hành → đề xuất thay **bằng diff**, không tự thay | E2E | Không |
| GC0-10 | Báo cáo tồn đọng hàng đợi hiển thị trong VCS, chỉ đọc; lưu file/git cùng governance P7.6, không hệ ticket ngoài | E2E + probe ghi | Không |
| GC0-11 | **Nội dung M8**: mỗi element generic có injector thiết bị tương ứng hoặc khai "không áp dụng" có lý do (M8 §15.1); injector qua gate theo loại P8.7 | Bảng element × injector + báo cáo gate | Không |
| GC0-12 | Hồi quy: FX-1…FX-4, FX-1R vẫn qua gate khi thay element synthetic bằng generic (hoặc giữ synthetic có lý do); hash baseline M6 không đổi | Baseline CI | Không |
| GC0-13 | SLA hàng đợi + người phụ trách thư viện theo họ ghi trong plan/STATE (§15.5) | Diff STATE | Không |
| GC0-14 | Help: chương thư viện generic + quy trình gửi yêu cầu element; ma trận bao phủ thêm hàng P7.C0 | Review + CI link | Không |

**Yêu cầu owner dự kiến:** chỉ định người duyệt theo họ (trước P7.C0); cấp chuẩn nội bộ về kích thước nếu có; duyệt render; chốt SLA; ký G-C0.

---

## 4. G-C1 — Template crusher nghiền thô/đập từ dự án thật

**Mục tiêu (M7 §15.3, §15.4; M8 §15.1):** dựng element từ GA/outline thật + template + consumer/IO list thật (X-014), **thủ công qua pipeline** để rút yêu cầu cho builder; **đo thật mục tiêu Q3: > 90 % tầng chắc đúng, < 30 phút duyệt**; pilot native X-011 nếu có; gói diễn tập M8 tối thiểu; nghiệm thu G-Cn chung.  
**Điều kiện vào:**
- G7.1 + G8.2 ký; P7.C0 đủ element generic cho crusher (hoặc yêu cầu đang trong hàng đợi có element tạm).
- **Dự án tham chiếu**: đạt K1–K6, điểm S ≥ 60, đủ dữ liệu đặc thù B của P7.C1 (bảo vệ quá tải/kẹt, tốc độ rotor, khe xả, interlock băng/feeder, ESTOP/pull-cord); không thuộc mục "Tránh" (trạm di động, crusher bên thứ ba không tài liệu, polycom); `reference-project.yaml` có selection **owner ký** (§15.6, `Content-reference-project-selection.xlsx`).
- Gói tài liệu K2 rev cuối có, đã ẩn danh/đặt ở host offline customer.
- Plan P7.C1 + checklist owner duyệt.

| ID | Tiêu chí | Bằng chứng | NOT RUN/ WAIVER? |
|---|---|---|---|
| GC1-01 | **Element company** còn thiếu cho crusher (feeder, crusher hammer/impact/roll theo option, wobbler, băng xả, dedusting…) dựng từ GA/outline thật, qua gate + duyệt; kích thước thật có provenance | Báo cáo gate + duyệt | Không |
| GC1-02 | **Template** đủ: slot/cardinality/indexPattern, bảng size + tham số, option group + rule (≤ 64 tổ hợp), topology, layout, interfaces; validate strict 0 diagnostic; golden template §7.6 | Gate template | Không |
| GC1-03 | **tagPattern theo quy ước tag công ty**: sinh lại tag dự án nguồn 100 % trừ ngoại lệ khai (PD-92/PD-99); bảng quy ước tag công ty chốt (OQ-P79-1) | Báo cáo pattern | Không |
| GC1-04 | **Checklist commissioning theo slot** (FAT/SAT/loop-check) sinh procedure M6 chạy được | E2E FAT/SAT | Không |
| GC1-05 | **Gói diễn tập M8** (pack company, chỉ dùng cơ chế §6 M8): scene chuẩn; kịch bản kẹt/quá tải, pull-cord, dừng theo thứ tự, khởi động lại sau mất điện; checklist có bookmark; không viết injector/model mới — thiếu → hàng đợi `m8.*` hoặc OQ | Gate artifact P8.7 + danh sách | Không |
| GC1-06 | **Một buổi diễn tập M8 tối thiểu trên dữ liệu thật**, có người thật, biên bản | Biên bản + journal | Không — cần owner |
| GC1-07 | **Đo Q3 trên list thật**: tỉ lệ tầng chắc đúng **> 90 %**, thời gian duyệt **< 30 phút**, số override, chắc-sai đếm theo đối chiếu thủ công; nhãn "dữ liệu thật" | Báo cáo công cụ đo P7.3 | Không (xem §5 về trượt mục tiêu) |
| GC1-08 | **Khởi tạo lại ≥ 1 dự án** đã làm từ template + list thật; ưu tiên dự án **khác** dự án nguồn; chỉ có dự án nguồn → ghi rõ "**không độc lập**" (PD-105) | E2E + báo cáo | Không (ghi nhãn thay cho waiver) |
| GC1-09 | **Probe chống rò = 0** trên pack company (denylist từ dự án nguồn thật); giải phân loại có lý do; người duyệt ≠ tác giả | Probe + bản ghi | **Cấm** |
| GC1-10 | **Schema**: thiếu trường → schema v2 + migration có test, file v1 vẫn hợp lệ; không vá lặng (CC-04). Không thiếu → ghi "không đổi schema" | Snapshot + migration test | Không |
| GC1-11 | **Yêu cầu cho builder** rút từ dựng thủ công: danh sách thao tác lặp, điểm đau, thời gian dựng theo bước — đầu vào cho G7C1 (so builder vs thủ công) | Báo cáo trong STATE | Không |
| GC1-12 | Pilot native X-011 cho khu crusher | Báo cáo đo P7.7 | **N/A** nếu không có X-011 (ghi lý do) |
| GC1-13 | **Chốt ngưỡng tạm** (CC-05): méo ±15 % và fork > 30 % (PD-9); bảng size class; cột tối thiểu consumer list + ranh giới gợi ý/chưa rõ (PD-16); ngưỡng méo fit B 15 %/20 % (PD-69, nếu chưa chốt ở P7.C9); trường nameplate/dung sai theo datasheet công ty (PD-42) — mỗi mục: giữ/đổi + lý do + owner ký | Bảng quyết định trong báo cáo | Không — cần owner |
| GC1-14 | Help/tutorial ngắn cho template crusher; ma trận bao phủ thêm hàng P7.C1 | Review + CI | Không |
| GC1-15 | Ranh giới: không tuyên bố template dùng cho polycom/nghiền xi măng (P7.C6); không tuyên bố builder đã dựng lại P7.C1 (G7) | Review báo cáo | Không |

**Yêu cầu owner dự kiến:** ký chọn dự án tham chiếu; cấp gói K2 + B; bảng quy ước tag công ty; tham gia buổi diễn tập; quyết định ngưỡng GC1-13; quyết định nếu Q3 trượt; ký G-C1.

---

## 5. Luật kết luận riêng (bổ sung GATES rev 2 §10)

- Thiếu dữ liệu thật hoặc selection chưa ký → **BLOCKED** (CC-01), không đề nghị waiver.
- GC1-09 khác 0 → KHÔNG ĐỀ NGHỊ KÝ (Blocker).
- **GC1-07 trượt mục tiêu Q3** (≤ 90 % hoặc ≥ 30 phút): verifier ghi FAIL + phân tích nguyên nhân (header list, quy ước tag, engine, trọng số) và **không tự hạ mục tiêu**. Owner quyết: (a) sửa và đo lại, hoặc (b) ký G-C1 "ĐẠT CÓ WAIVER" với mục tiêu điều chỉnh ghi vào spec §20 + OQ. *(Đề xuất — cần anh chốt, xem ghi chú cuối.)*
- GC1-08 "không độc lập" không phải FAIL nhưng phải hiện ở trang đầu báo cáo.
- GC0-01 họ thiếu được ký kèm yêu cầu trong hàng đợi; không có bản ghi yêu cầu → FAIL.

## 6. Ghi chú cần owner chốt khi viết plan P7.C0/P7.C1

1. Cách hiểu "**> 90 % tầng chắc đúng**": em hiểu là *precision* của tầng chắc trên list thật (số dòng tầng chắc đúng / tổng dòng tầng chắc). Cách khác: tỉ lệ dòng đi vào tầng chắc và đúng trên tổng dòng (gần với *coverage*). Hai cách cho số rất khác nhau.
2. Q3 là **tiêu chí đạt** hay **mục tiêu đo** (§5 đề xuất xử lý khi trượt).
3. G-C0 có cần chờ **G7.3** ký không (em đề xuất có, vì phát hành standard cần governance P7.6).
