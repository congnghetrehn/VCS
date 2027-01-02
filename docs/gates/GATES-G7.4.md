# Hồ sơ nghiệm thu cổng — G7.4 (P7.9 Template Builder)

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 1 (2026-12-31)  
**Nguồn:** M7 spec **v1.5** §14A (PD-87…PD-105), §7.1 (template schema v1.2), §7.3A (kiểm gói nguồn), §7.6, §15.1 bước 12, §15.2 (G7.4); `docs/plans/P7.9.md` rev 2; `P7.9-checklist-nghiem-thu.xlsx` (bản chuẩn hóa 2026-12-31).  
**Đi cùng:** `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev 2 — dùng lại **§0 (chỉ dẫn verifier), §1 (C-01…C-13), §10 (mẫu báo cáo + luật kết luận)**; `GATES-G7.3_G8.3.md` rev 1 — dùng lại **C-14…C-17**.  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

---

## 1. Phạm vi cổng

**Mục tiêu (M7 §15.2):** builder đạt nghiệm thu §14A; **bắt buộc 0 canary, bốn đường tương đương, 3-way template con, trần 64, E2E không YAML tay**.

| Thuộc G7.4 | **Không** thuộc G7.4 |
|---|---|
| P7.9a lõi headless (lệnh, patch, undo/redo, etag, tổ hợp, diff/semver, chống rò, schema v1.2, CLI) | Dựng lại P7.C1 bằng builder A2 từ dự án crusher thật → **điều kiện G7 đóng M7** (PD-87), sheet "G7 - P7.C1 builder" (G7C1-1…7) |
| P7.9b UI mỏng: nguồn C, nguồn B (template con), FX-1R, gắn M8, placeholder, preview | Template công ty theo loại dự án (P7.C2…P7.C8, PD-105) |
| P7.9c nguồn A1/A2 trên fixture synthetic FX-1I, FX-1P, FX-4P; gate golden; ma trận tương đương; kiểm gói nguồn §7.3A; Help | Số đo thời gian dựng (T9c-11) — chỉ tham khảo, không tiêu chí đạt |

**Chỉ synthetic (PD-87, PD-91):** mọi fixture là synthetic mới (FX-1, FX-1I, FX-1P, FX-4, FX-4P, FX-1R), **không** dùng dự án M0–M6 làm nguồn và không dùng dữ liệu dự án thật.

## 2. Điều kiện vào

| Mục | Kiểm |
|---|---|
| E-01 | **G7.3 ký** (P7.6 governance + P7.8 FX-4/bookmark là nền của builder) |
| E-02 | P7.2, P7.3, P7.5 merge (đã có trong G7.1/G7.2) |
| E-03 | **P8.3 merge** (G8.1 ký) và **P8.7a + P8.7b merge**, gate a/b P8.7 đã ký — cần cho T9b-6 `applicableArtifacts()`. G8.3 **không** bắt buộc |
| E-04 | P7.9a/b/c merge; `P7.9-checklist-nghiem-thu.xlsx` (bản chuẩn hóa) đã điền |
| E-05 | Fixture FX-1I, FX-1P, FX-4P + answer-key + denylist/canary đã commit **trước** code nguồn A (bằng chứng: git log) |
| E-06 | SharePoint/repo chỉ còn **một** checklist P7.9 (đã xóa rev2/rev3 — C-13) |

**Checklist phase:** `P7.9-checklist-nghiem-thu.xlsx` — 33 dòng tính G7.4 (P7.9a 9, P7.9b 9, P7.9c 15 gồm K-01), **32 bắt buộc** (T9c-11 không bắt buộc). Sheet "G7 - P7.C1 builder" **không tính** vào G7.4; verifier không điền sheet này ở cổng G7.4.

## 3. Tiêu chí riêng cổng

Cột "NOT RUN/WAIVER?": **Cấm** = chỉ PASS mới qua, owner cũng không waiver (năm điểm bắt buộc của spec); **Không** = phải PASS, waiver chỉ khi owner ký kèm lý do và Finding; G7.4 không có tiêu chí phụ thuộc phần cứng/dữ liệu thật nên **không dự kiến waiver nào**.

| ID | Tiêu chí riêng cổng | Dòng checklist | Bằng chứng | NOT RUN/ WAIVER? |
|---|---|---|---|---|
| **G74-01** | **0 canary**: canary ở mọi biến thể chuẩn hóa bị bắt; quét cuối 0 canary trong template, overlay, ops-log, preview, golden metadata, pack, báo cáo gate, báo cáo kiểm gói nguồn; báo cáo probe không chứa giá trị | T9a-7, **T9c-4** | Probe log trên exact HEAD + artefact CI | **Cấm** |
| **G74-02** | **Bốn đường tương đương** (PD-103): FX-1 dựng theo A1 (FX-1I), A2 (FX-1P), B, C đều tương đương FX-1 gốc; khác biệt khai rõ trong `equivalence-exceptions.yaml` kèm lý do | **T9c-8**, T9c-1, T9c-2, T9b-1, T9c-7 | Ma trận tương đương + hash | **Cấm** |
| **G74-03** | **3-way template con**: nâng FX-4 cha (bản test) → tự áp / xung đột / thừa đúng; con lên version mới; instance của con **không** tự đổi; phát hành phẳng có `derivedFrom`; base là template con → chặn (kế thừa sâu 1) | **T9b-3**, T9b-2, T9b-4 | E2E + diff | **Cấm** |
| **G74-04** | **Trần 64 tổ hợp** (PD-92): 6 option nhị phân không rule (64) qua; 7 option (128) bị gate chặn; rule cắt còn ≤ 64 thì qua; bộ đếm sống trên UI khớp lõi | **T9a-4**, T9b-8 | Unit + E2E | **Cấm** |
| **G74-05** | **E2E không YAML tay** (PD-104): Playwright A2 → gate → review trên UI không mở YAML; CI replay ops-log trên mọi template nghiệm thu; CLI và UI cùng ops-log → cùng hash | **T9c-10**, T9c-9, T9a-9 | E2E + CI log | **Cấm** |
| G74-06 | Lõi lệnh: mỗi lệnh tạo đúng patch, vi phạm → từ chối + diagnostic, tệp không đổi; undo hết = bản đầu (property test, hash); etag chặn phiên sau, không mất dữ liệu | T9a-1…T9a-3 | Unit + property | Không |
| G74-07 | Tập kiểm đúng biên size/cardinality, resolve + validate toàn bộ (PD-99); diff + semver theo bộ golden tính tay, hạ mức bị từ chối | T9a-5, T9a-6 | Golden test | Không |
| G74-08 | **Schema v1.2 additive**: file v1, v1.1 vẫn hợp lệ; `request:` (placeholder) ở artifact review/standard bị chặn | T9a-8, T9b-7 | Snapshot + test | Không |
| G74-09 | **A2 pattern**: FX-4P suy `indexPattern` 22 quạt; sinh lại 100 % tag trừ ngoại lệ đã khai; tag lệch quy ước được báo; khởi tạo lại dự án từ template A2 + list FX-1P không lọt giá trị gốc | T9c-3, T9c-5 | Test + probe | Không |
| G74-10 | **Kiểm gói nguồn §7.3A**: FX-1P báo đúng 1 thiếu K2 + 1 thiếu B theo answer-key; FX-4P báo đủ; SP-3/SP-4 khớp tính tay; thiếu chỉ cảnh báo, A2 vẫn chạy; gói role independentCheck làm nguồn A2 → từ chối (SP-6); Content thử nghiệm thiếu `selection.signedBy` → gate chặn lên review (SP-5), fixture fx* không bị chặn; báo cáo ghi version danh mục yêu cầu | T9c-13, T9c-14 | Test + báo cáo | Không |
| G74-11 | **Phân loại**: đầu ra A là customer; xuất pack company bị chặn tới khi giải phân loại có lý do (PD-51); người duyệt ≠ tác giả | T9c-6 | Probe + audit | Không |
| G74-12 | FX-1R bằng builder: scope/interfaces đúng; thiếu interface ranh giới → LIB-W0xx | T9b-5 | E2E | Không |
| G74-13 | **Gắn M8 một nguồn**: danh sách artifact theo `applicableArtifacts()` khớp API, cùng kết quả bàn dẫn P8.4 (PD8-84); artifact không áp dụng có lý do | T9b-6 | Test so sánh hai bên gọi | Không |
| G74-14 | Preview: list sinh từ tagPattern và list nạp; đổi tổ hợp option cập nhật scene + Problems | T9b-9 | E2E | Không |
| G74-15 | Help/tutorial chương "Dựng template" (A, B, C) + mục "Kiểm gói nguồn"; ma trận bao phủ M7 thêm hàng P7.9, CI kiểm link | T9c-12 | Review + CI | Không |
| G74-16 | **Chỉ synthetic**: không dự án M0–M6, không dữ liệu dự án thật trong fixture/repo/log (probe phân loại + denylist); nhãn synthetic trên báo cáo | — | Probe + review | Không |
| G74-17 | **Hồi quy**: hash baseline M6 + FX-1/FX-4/FX-1R không đổi; gate P7.6/P8.7 xanh; template v1/v1.1 cũ mở + nâng có preview | — | Baseline CI | Không |
| G74-18 | **Ranh giới báo cáo**: không tuyên bố đã dựng lại P7.C1 bằng builder, không tuyên bố template công ty, không dùng T9c-11 làm tiêu chí; STATE ghi thời gian dựng (tham khảo) + OQ-P79-* còn mở | T9c-11 | Review báo cáo + diff STATE | Không |
| G74-19 | Owner ký P7.9 | K-01 | Biên bản | Không — cần owner |

## 4. Luật kết luận riêng (bổ sung GATES rev 2 §10)

- Bất kỳ G74-01…G74-05 không PASS → **KHÔNG ĐỀ NGHỊ KÝ**. Đề nghị waiver cho năm mục này là không hợp lệ; verifier ghi Finding Blocker nếu thấy waiver.
- Phát hiện canary hoặc giá trị nguồn ở bất kỳ artefact nào (G74-01, G74-09, G74-16) → Blocker, áp cả cho G7.3/G8.3 nếu cùng HEAD (C-14).
- Verifier **điền sheet G7** = Finding Minor (vượt phạm vi); kết quả G7C1-* không ảnh hưởng G7.4.
- T9c-11 không đo hoặc thiếu → không ảnh hưởng kết luận; chỉ ghi ở §5 báo cáo.

## 5. Sau khi ký G7.4

1. STATE ghi G7.4 ký + phiên bản builder/schema v1.2 dùng cho Content.
2. Mở điều kiện cho bước "dựng lại P7.C1 bằng builder A2" (G7C1-1…7) — chỉ chạy khi **G-C1 đã ký** và có `reference-project.yaml` selection đã ký theo §15.6.
3. G7 đóng M7 = G7.0…G7.4 + G-C0 + G-C1 + G7C1 (hồ sơ GATES-G7, chưa viết).

## 6. Yêu cầu owner có thể được hỏi

| Mục | Loại |
|---|---|
| Duyệt bộ fixture FX-1I/FX-1P/FX-4P + answer-key + denylist/canary (nếu chưa có biên bản) | DUYỆT |
| Người duyệt khác tác giả cho template nghiệm thu (mặc định owner, PD-47) | DUYỆT |
| OQ-P79-2 (stack UI/canvas) nếu còn mở khi build P7.9b | QUYẾT ĐỊNH |
| Ký K-01 / G7.4 | KÝ |
