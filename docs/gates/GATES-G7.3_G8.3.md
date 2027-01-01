# Hồ sơ nghiệm thu cổng — G7.3 và G8.3

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 1 (2026-12-31)  
**Nguồn:** M7 spec **v1.5** §15.1 bước 8–10, §15.2 (G7.3), §12–§14, §20; M8 spec **v1.2** §11–§14 (PD8-87…PD8-133), §15 (G8.3); checklist đã chuẩn hóa ngày 2026-12-31 (bước 3).  
**Đi cùng:** `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev 2. Hồ sơ này dùng lại **§0 (chỉ dẫn verifier), §1 (tiêu chí chung C-01…C-13), §10 (mẫu báo cáo + luật kết luận)** của file đó, không chép lại. Các mục chỉ riêng G7.3/G8.3 ghi ở §1 dưới đây.  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

---

## 1. Bổ sung cho §0–§1 của GATES rev 2

| ID | Nội dung |
|---|---|
| C-14 | **Chạy chung một HEAD.** G7.3 và G8.3 dùng chung P7.6/P8.7 (governance) và **một kit VCS chung M7+M8** (PD-86, PD8-129). Khuyến nghị nghiệm thu hai cổng trên **cùng exact HEAD**, cùng một lần cài kit. Nếu hai HEAD khác nhau → chạy lại toàn bộ tiêu chí dùng chung (G73-11/G83-10, G73-02/G83-05) trên HEAD sau. |
| C-15 | **Dữ liệu thật trong cổng này.** P8.5b/c (X-015) và P8.6c (X-010) dùng dữ liệu khách **đã ẩn danh**, chạy ngoài repo theo runbook. Verifier chỉ nhận báo cáo + hash + kết quả probe; **không** chép dữ liệu thật vào repo, log CI, báo cáo cổng. Phát hiện tên khách/tag gốc ở bất kỳ đâu → Finding **Blocker**. |
| C-16 | **Một kết quả cho một artefact dùng chung.** Kit Windows (P7.8 T8c-4 = P8.8 T8c-1) và ma trận bao phủ: kiểm một lần, ghi cùng bằng chứng vào cả hai checklist, ghi chú "dùng chung với …". |
| C-17 | **Dòng "hoặc NOT RUN + OQ".** Khác dòng waiver: NOT RUN + OQ có chủ sở hữu và hạn **là kết quả chấp nhận được của cổng** (không cần waiver), nhưng phải liệt kê ở báo cáo §5. Hiện áp cho G73-09 (demo quá trình FX-4) và T6a-12. |

## 2. Thứ tự và phụ thuộc

| Cổng | Phase bao gồm | Cổng trước bắt buộc | Điều kiện vào khác |
|---|---|---|---|
| **G7.3** | P7.6a, P7.6b (P7.6c không chặn), P7.7a/b/c, P7.8a/b/c | G7.2 ký | P7.6–P7.8 merge; owner đã duyệt bảng giấy phép (PD-61) **trước khi code P7.7** |
| **G8.3** | P8.5a/b/c, P8.6a/b/c, P8.7a/b, P8.8a/b/c | G8.2 ký | P8.5–P8.8 merge; P8.7 cần P7.6a+b merge; P8.8 cần P8.4 + P8.7 |
| Sau | G-C0/G-C1 (bước 11) cần G7.1 + G8.2; G7.4 (P7.9) cần P7.6, P7.8, P8.7 | — | G7.3 + G8.3 **không** chặn P7.C0/P7.C1, nhưng chặn P7.9 thực tế qua P7.8/P8.7 |
| G8 đóng M8 | Mọi phase M8 FULL xanh, waiver tường minh, STATE/OQ ghi trạng thái | G8.3 | Hồ sơ riêng (chưa viết) |

---

## 3. G7.3 — Governance, native (synthetic), FX-4 trọn vòng

**Mục tiêu (M7 §15.2):** pack cài/nâng/rollback offline; pipeline native chạy trên mẫu synthetic 3 kịch bản + re-import (S1/S2/S2-G/S3/S1′, PD-70), bảng giấy phép đã duyệt (PD-61), báo cáo đo sẵn bàn giao P7.C9; FX-4 trọn vòng (PD-75); báo cáo tái dùng R1/R2 (R2 = 0 ngoài PD-80, R1 liệt kê đủ lý do); bookmark; demo quá trình FX-4 (hoặc NOT RUN + OQ); ma trận bao phủ; kit Windows thật (hoặc waiver).  
**Điều kiện vào:** G7.2 ký; P7.6a/b, P7.7a/b/c, P7.8a/b/c merge; 3 checklist đã điền.  
**Checklist phase:**
- `P7.6-checklist-nghiem-thu.xlsx` — sheet P7.6a, P7.6b (bắt buộc); **P7.6c không chặn G7.3**, dòng C-06 AI thật không bắt buộc.
- `P7.7-checklist-nghiem-thu.xlsx` — 31 dòng (P7.7a 10, P7.7b 10, P7.7c 11 gồm G77-1…3 + K-01).
- `P7.8-checklist-nghiem-thu.xlsx` — 27 dòng (P7.8a 10, P7.8b 8, P7.8c 9 gồm G78-1…3 + K-01).

| ID | Tiêu chí riêng cổng | Dòng checklist | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|---|
| G73-01 | **Cài / nâng / rollback pack trên máy sạch không mạng**, đủ 3 thao tác; bundle offline đối chiếu hash, sửa 1 byte → từ chối | P7.6 B-09, B-13, B-08 | Log + ảnh trên máy offline | Không |
| G73-02 | Vòng đời artifact tất định: release 2 lần trùng byte; duyệt ≠ tác giả; 4 loại M7 qua interface; loại giả không chạm lõi | P7.6 A-04…A-12 | Test + git diff | Không |
| G73-03 | **Pipeline native 3 kịch bản** S1 (IFC4), S2/S2-G (STEP AP242 ± sidecar), S3 (không cấu trúc) tất định, giữ 100 % GlobalId/tên/tag (S1) | T7a-1…T7a-5, T7a-10 | CLI log + native-map | Không |
| G73-04 | **Re-import S1 → S1′**: đếm diff đúng answer-key; không áp khi chưa duyệt; quay về pack cũ; keyKind fallback | T7c-1…T7c-5 | Test | Không |
| G73-05 | Mức A/B/C đúng quy tắc (A hạ B có lý do; méo > 15 % không áp); overlay không sửa GLB/nguồn (hash) | T7b-4…T7b-9 | E2E + hash | Không |
| G73-06 | **Bảng giấy phép** IfcOpenShell/OpenCascade/FreeCAD owner duyệt, ngày duyệt **trước** commit code P7.7 đầu tiên | G77-1 | Biên bản + git log | Không — cần owner |
| G73-07 | **Báo cáo đo bàn giao P7.C9**: đủ 8 chỉ số cho S1/S2/S2-G/S3, dòng cảnh báo synthetic; công cụ chạy trên host offline, thư mục customer tách biệt | T7c-6, T7c-7 | Báo cáo md/json | Không |
| G73-08 | Không endpoint server nhận native; pack native phân loại customer, probe PD-51 chặn tham chiếu từ core/company | T7a-8, T7a-9 | Probe | Không |
| G73-09 | **FX-4 trọn vòng** (PD-75): template strict 0 diagnostic, 22 quạt, 3 quạt off; bẫy mảng; gợi ý chắc-sai = 0; twin + behavior đúng tính tay; procedure FAT chạy được; template lên standard | T8a-1…T8a-7 | E2E + báo cáo | Không |
| G73-10 | **Báo cáo tái dùng**: sinh tự động từ `p7.8-baseline`; **R2 = 0 ngoài PD-80**; R1 liệt kê đủ lý do; mỗi phát hiện có OQ. Chỉ số chính = dòng code thay đổi + số thay đổi schema | T8a-9, G78-1 | Báo cáo + git diff --stat | Không |
| G73-11 | **Bookmark**: template v1.1 additive (file v1 hợp lệ), camera tương đối slot, slot off → cảnh báo, round-trip overlay, mở từ checklist/tutorial/M8 | T8b-1…T8b-5 | Test + ảnh so tương đối | Không |
| G73-12 | **Demo quá trình FX-4** (PD8-59): block underGratePressure từ khối có sẵn đúng tính tay; injector không ghi thẳng tag; scene normalRun/fanTrip-ready reached; FX-4 là gateFixture ≥ 1 artifact M8 | T8b-6…T8b-8 | E2E + probe | **NOT RUN + OQ** (C-17) cho T8b-6; T8b-7, T8b-8 không |
| G73-13 | **Ma trận bao phủ** đủ hàng P7.0–P7.8, ô trống có waiver, CI kiểm link Help/tutorial | T8c-1, T8c-2 | File ma trận + CI | Không |
| G73-14 | **Kit Windows thật**: cài trên Windows sạch offline, đối chiếu hash; walkthrough có ảnh + FPS FX-4. Kit = kit chung M7+M8 (C-16) | T8c-4, T8c-5 | Log + ảnh + số đo | Có → WAIVER |
| G73-15 | Ngân sách FX-4 (tam giác/draw call, instancing quạt); FPS K3 | T8a-8 | Báo cáo đo | Có → WAIVER (phần FPS) |
| G73-16 | E2E journey người mới + nhánh FX-4 xanh; hồi quy FX-1 + hash baseline M6 không đổi | T8c-3, T8a-10, G78-2 | E2E + baseline | Không |
| G73-17 | STATE ghi: P7.7 chứng minh **cơ chế**, khả thi native **chưa kết luận** (chờ P7.C9); FX-4 synthetic; danh sách NOT RUN/waiver | G77-3, G78-3 | Diff STATE | Không |
| G73-18 | Ranh giới: báo cáo cổng **không** tuyên bố khả thi native với dữ liệu thật, không tuyên bố template cooler công ty (thuộc P7.C2) | — | Review báo cáo | Không |

**Yêu cầu owner dự kiến:** duyệt bảng giấy phép (nếu chưa có biên bản trước code — nếu duyệt muộn hơn commit đầu → Finding Major, owner quyết); duyệt OQ demo quá trình nếu T8b-6 NOT RUN; máy Windows sạch hoặc waiver kit; người duyệt artifact (mặc định owner, PD-47).

---

## 4. G8.3 — WinCC Unified, nhiễu/historian, governance M8, tại site/từ xa + kit

**Mục tiêu (M8 §15):** Unified mẫu render/binding với phần mất tường minh (hoặc waiver X-015); profile nhiễu tất định; thư viện qua governance chung; từ xa kín quyền; Help/kit trọn. **G8.3 ký khi P8.5–P8.8 đạt hoặc waiver theo PD8-99/PD8-101** (PD8-117). Cổng này đóng các mục **CHƯA CHẠY** của G8.2: WinCC thật, từ xa, historian thật.  
**Điều kiện vào:** G8.2 ký; P8.5–P8.8 merge; dữ liệu X-015, X-010 đã ẩn danh (hoặc owner báo trước sẽ waiver).  
**Checklist phase:**
- `P8.5-checklist-nghiem-thu.xlsx` — 27 dòng (P8.5a 12, P8.5b 5, P8.5c 10 gồm G85-1…3 + K-01).
- `P8.6-checklist-nghiem-thu.xlsx` — 32 dòng (P8.6a 13, P8.6b 10, P8.6c 9 gồm G86-1…3 + K-01).
- `P8.7-checklist-nghiem-thu.xlsx` — P8.7a (A-01…A-12), P8.7b (đã đúng mẫu chuẩn; header ghi M8 v0.9 → áp spec hiện hành, Finding Minor theo GATES rev 2 §0.2).
- `P8.8-checklist-nghiem-thu.xlsx` — 28 dòng (P8.8a 11, P8.8b 8, P8.8c 9 gồm G88-1…3 + K-01).

| ID | Tiêu chí riêng cổng | Dòng checklist | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|---|
| G83-01 | **HMI synthetic**: extract tất định, project bản sao không bị sửa, converter khớp answer-key, mọi object dropped có khung giữ chỗ, script không có đường thực thi, binding chắc-sai = 0 | P8.5a T5a-1…T5a-12 | Test + probe | Không |
| G83-02 | **HMI thật (X-015)**: màn ưu tiên trích xuất được, so ảnh runtime được người am hiểu HMI xác nhận, biên bản chốt phạm vi theo màn owner ký, màn lai ghi rõ | P8.5b, P8.5c T5c-1…T5c-4, T5c-6, G85-3 | Báo cáo spike + biên bản | Có → WAIVER X-015 (PD8-99) — **chỉ khi P8.5a đạt** |
| G83-03 | Smoke OPC UA trạm thật ↔ PLCSIM Adv | T5c-5 | Log rig | Có → WAIVER (E6) |
| G83-04 | **Profile nhiễu tất định**: 10 profile bắt buộc golden ≥ 3 thời điểm; cùng seed cùng hash; chỉ tác động bước 2 + `scenable`, không ghi lệnh; timeScale có nhãn; scene v1.1 + scene v1 cũ vẫn hợp lệ; rewind giữ state driver | P8.6a T6a-1…T6a-11, T6a-13 | Test + probe | Không |
| G83-05 | E8/E10/E11 trên FX-3/FX-4 | T6a-12 | Test | NOT RUN + OQ (C-17) |
| G83-06 | **Historian synthetic**: validator CSV/meta, UTC/DST, ghép tag chắc-sai = 0, lệnh PLC không thành nguồn ghi plant, lấy mẫu lại, replay tất định | P8.6b T6b-1…T6b-9 | Test + probe | Không |
| G83-07 | Ngân sách replay 200 tag × 8 h | T6b-10 | Bench | Có → WAIVER |
| G83-08 | **Historian thật (X-010)**: báo cáo tag ghép/loại owner duyệt; thống kê trong dung sai; biên độ profile hiệu chỉnh có provenance measured; một buổi diễn tập replay X-010 chạy trọn | P8.6c T6c-1…T6c-5, G86-3 | Báo cáo + biên bản | Có → WAIVER X-010 (PD8-101) — **chỉ khi P8.6b đạt** |
| G83-09 | **Quét cuối không dữ liệu khách chưa ẩn danh** trong repo, log CI, báo cáo, pack (tên khách, tag gốc, tên nhà máy, thời gian tuyệt đối) | T5b-4, T6b-7, T6c-3, G85-1, G86-1 | Probe quét trên exact HEAD + artefact CI | **Không** (C-15: phát hiện = Blocker) |
| G83-10 | **Governance M8**: 8 loại (PD8-74) + `environmentProfiles` (loại thứ 9, PD8-110) trọn vòng đời draft→standard→release→cài→nâng→rollback không chạm lõi; gate theo loại có ca đạt + ca trượt; gateFixture bắt buộc | P8.7a A-03…A-07 | E2E + git diff | Không |
| G83-11 | Campaign core lên standard: **mọi assertion bị mutant làm đỏ** (10 mutant G8.1 trong 2 mutantSet); assertion unproven chặn standard; owner duyệt 2 mutantSet core | P8.7a A-08, A-09, A-11 | Mutation report + biên bản | Không — cần owner |
| G83-12 | Ba pack built-in (`core-injectors`, `core-scenes`, `core-scenarios-m8`) phát hành `1.0.0` kênh standard có `index.yaml`; mục không qua gate ở `-draft`; dự án ghim legacy vẫn mở + nâng có preview (PD8-80) | P8.7b | Release + E2E | Không |
| G83-13 | `applicableArtifacts()` một nguồn cho bàn dẫn P8.4 và Template Builder P7.9 (PD8-84); advisory trong phiên không tự gỡ (PD8-85); đề cử chỉ qua `m8.promote` (PD8-81) | P8.7b | Test + probe | Không |
| G83-14 | **Tình huống chính laptop + LAN offline** (PD8-117): T8a-1…T8a-10, T8b-1, T8b-4…T8b-8 Đạt; phiên FX-1 trọn trên LAN cô lập hai máy không internet; preflight offline FX-1 + FX-4 | G88-1 | E2E + log | **Không** |
| G83-15 | **Từ xa kín quyền**: route bàn dẫn/engineering 404 trên listener ngoài; token operator gọi API bàn dẫn → 403; probe **hai máy, hai mạng**; TLS bắt buộc qua VPN; LAN không TLS chỉ khi bật cờ + banner; installer không mở firewall | T8a-1…T8a-8, G88-2 | Probe log | Không |
| G83-16 | Đo L1/L2 qua **VPN** (cần IT verify) | T8b-2 | Log đo | Có → WAIVER |
| G83-17 | **RDP** vào máy kỹ sư: runbook + thử nghiệm | T8a-11 | Log + ảnh | Có → WAIVER |
| G83-18 | Ngân sách HMI ≤ 200 ms / 1 000 tag giữ khi có client từ xa (LAN) | T8b-8 | Bench | Có → OQ/WAIVER (như G82-06) |
| G83-19 | **Kit chung M7+M8** cài Windows sạch offline, hash khớp; mang đủ pack mẫu M8 + FX-1/FX-1R/FX-4; mở diễn tập mẫu không mạng (C-16: cùng bằng chứng G73-14) | T8c-1, T8c-2 | Log + ảnh | T8c-1 có → WAIVER; T8c-2 không |
| G83-20 | **Help/kit trọn M8**: ma trận M8 đủ hàng P8.0–P8.8, ô trống có waiver, CI kiểm link; tutorial 4 chương mới, E2E chương "tại site qua LAN" xanh; Edge + Chrome ba cửa sổ (tablet N/A nếu không có) | T8c-3…T8c-5 | E2E + ma trận | Không (tablet: N/A) |
| G83-21 | **Đóng mục CHƯA CHẠY của G8.2**: bảng đối chiếu ba mục — WinCC thật (G83-02/03), từ xa (G83-15…17), historian thật (G83-08) — mỗi mục PASS hoặc WAIVER đã ký | — | Bảng trong báo cáo cổng | Không (bảng phải có) |
| G83-22 | STATE ghi: đường chọn theo màn + giới hạn Openness; profile đã hiệu chỉnh/ước lượng; VPN/CA/RDP (VERIFY/waiver) + số đo độ trễ | G85-2, G86-2, G88-3 | Diff STATE | Không |

**Yêu cầu owner dự kiến:** ký biên bản chốt phạm vi màn X-015 hoặc waiver X-015; duyệt báo cáo tag X-010 hoặc waiver X-010; duyệt 2 mutantSet core; xác nhận IT cho VPN/RDP hoặc waiver; máy Windows sạch + hai máy/hai mạng cho probe; rig OPC UA hoặc waiver E6.

---

## 5. Luật kết luận riêng (bổ sung GATES rev 2 §10)

- G83-02 WAIVER X-015 **không hợp lệ** nếu G83-01 (P8.5a) chưa PASS. Tương tự G83-08 WAIVER X-010 cần G83-06 PASS.
- G83-09 hoặc C-15 phát hiện dữ liệu chưa ẩn danh → **KHÔNG ĐỀ NGHỊ KÝ** cả G8.3 lẫn G7.3 nếu cùng HEAD, tới khi gỡ + viết lại lịch sử theo quyết định owner.
- G73-14 và G83-19 (kit chung): WAIVER một bên phải ghi cùng số waiver ở bên kia.
- NOT RUN + OQ theo C-17 → vẫn được ĐỀ NGHỊ KÝ (liệt kê ở §5 báo cáo), không cần waiver.

## 6. Tổng hợp mục owner có thể được hỏi

| Cổng | Mục | Loại |
|---|---|---|
| G7.3 | Bảng giấy phép CAD (xác nhận ngày duyệt); OQ demo quá trình FX-4; máy Windows sạch / waiver kit; FPS FX-4 / waiver | DUYỆT, QUYẾT ĐỊNH, PHẦN CỨNG/WAIVER |
| G8.3 | Phạm vi màn X-015 / waiver; báo cáo tag X-010 / waiver; 2 mutantSet core; VPN + RDP (IT) / waiver; rig OPC UA / waiver E6; hai máy hai mạng | DUYỆT, WAIVER, PHẦN CỨNG |
| Cả hai | Một HEAD chung cho hai cổng (C-14) | QUYẾT ĐỊNH |
