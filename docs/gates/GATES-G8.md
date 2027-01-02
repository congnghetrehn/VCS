# Hồ sơ nghiệm thu cổng — G8 (ký đóng M8)

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 2 (2026-12-31) — năm điểm §11 (DG8-1…DG8-5) **đã chốt**; thay rev 1  
**Nguồn:** M8 spec **v1.3** §15, §15.2 (DG8-1…5) (G8 ký đóng M8), §15.1 (nội dung diễn tập theo phase content), §17 (tiêu chí nghiệm thu M8), §4 (ma trận D8), §19–§20; M7 spec v1.5 §15.1, §15.2; `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev 2 (G8.0a, G8.0, G8.1, G8.2), `GATES-G7.3_G8.3.md` rev 1 (G8.3), `GATES-G7.md` rev 2; checklist P8.0–P8.8.  
**Thay đổi rev 2:** chốt DG8-1…DG8-5 theo đề xuất (M8 spec v1.3 §15.2); sửa luật §7 (danh sách mục "Cấm" chính xác); không đổi tiêu chí G8M-01…26.  
**Đi cùng:** dùng lại **§0 (chỉ dẫn verifier), §1 (C-01…C-13), §10 (mẫu báo cáo + luật kết luận)** của GATES rev 2; **C-14…C-17** của GATES-G7.3_G8.3; **§7a (rà bổ sung khi có commit sau chữ ký)** của `GATES-G7.md` (áp dụng nguyên văn, thay "G7" bằng "G8").  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

---

## 1. Bản chất của cổng G8

G8 là cổng **tổng hợp**, cùng kiểu với G7: xác nhận chuỗi cổng thành phần đã ký, **chạy lại** hồi quy trên một HEAD đóng, kiểm 8 tiêu chí nghiệm thu M8 (§17 spec) và xử lý **những gì chưa thuộc cổng nào**.

**Điều kiện đóng M8 (spec §15):** mọi phase FULL xanh, waiver tường minh, STATE/OQ ghi trạng thái.

**Phần chưa thuộc cổng thành phần nào (phát hiện khi viết hồ sơ này):**
- **P8.4b** (diễn tập đầy đủ sau P7.5): GATES rev 2 loại khỏi G8.2 ("không thuộc G8.2"), G8.3 chỉ gồm P8.5–P8.8. P8.4b hiện **không nằm trong cổng nào** → G8 kiểm trực tiếp (G8M-15). *(DG8-2)*
- **Ma trận D8 cuối cùng** (`capabilities.json` mọi controller mode): G8.0a kiểm báo cáo spike, G8 kiểm trạng thái cuối (G8M-16).

**Không là điều kiện đóng M8:** gói diễn tập theo từng phase content (P7.C1…P7.C8 — thuộc cổng G-Cn của M7, spec M8 §15.1); injector quá trình cần process model M9; converter WinCC Classic/Pro; chấm điểm operator khách; SSO (M8 §1.3).

**Vai trò của verifier:** (a) kiểm chuỗi chữ ký; (b) chạy lại hồi quy + kiểm chéo trên HEAD đóng; (c) tổng hợp bằng chứng và **sổ waiver hợp nhất**; không lặp lại từng cổng thành phần.

## 2. Điều kiện vào

| Mục | Kiểm | Bằng chứng |
|---|---|---|
| E-01 | **Năm cổng M8 đã ký:** G8.0a, G8.0, G8.1, G8.2, G8.3; báo cáo cổng nằm trong repo/`0-VCS` | Bản ghi `Ký: <tên>, <ngày>, <ĐẠT / ĐẠT CÓ WAIVER [ds]>` từng cổng |
| E-02 | **Cổng M7 mà M8 dựa vào đã ký (DG8-1):** **G7.2** (P7.4 + P7.5 → P8.4b dùng checklist đầy đủ, LOD/CP-4/lớp an toàn) và **G7.3** (P7.6 governance → P8.7; kit chung M7+M8). **G7.4, G-C0, G-C1, G7 (đóng M7) không bắt buộc** | Biên bản G7.2, G7.3 |
| E-03 | **P8.4b đã merge**; `P8.4-checklist-nghiem-thu.xlsx` sheet P8.4b đã điền | git log + checklist |
| E-04 | `docs/OWNER-INBOX.md` không còn `REQ-G8…` quá hạn; sổ waiver của từng cổng đã chép vào STATE | File |
| E-05 | **Không có thay đổi chưa qua cổng sau chữ ký:** HEAD đóng là hậu duệ của mọi commit ký ở E-01; mỗi commit từ commit ký → HEAD đóng đã phân loại theo **bảng §7a của GATES-G7** | `git merge-base --is-ancestor`; `git log <sha ký>..HEAD` |
| E-06 | Mỗi checklist chỉ còn **một file**, mẫu chuẩn PASS/FAIL/NOT RUN/WAIVER/N/A (C-13) | Danh sách file + hash |

Thiếu E-01…E-04 → **BLOCKED**. E-05 xử lý theo §7a (không BLOCKED nếu owner đã duyệt rà bổ sung).

## 3. Chuỗi chữ ký — bảng tổng hợp (verifier điền, **trang 1 báo cáo**)

| Cổng | Hồ sơ | Ngày ký | HEAD lúc ký | Waiver đã ký (số + nội dung) | Finding còn mở | Ancestor của HEAD đóng? | Commit sau ký chạm vùng cổng (số / đã rà bổ sung) |
|---|---|---|---|---|---|---|---|
| G8.0a | GATES-G7.0-G7.2… §4 | | | | | | |
| G8.0 | §6 cùng file | | | | | | |
| G8.1 | §7 cùng file | | | | | | |
| G8.2 | §8 cùng file | | | | | | |
| G8.3 | GATES-G7.3_G8.3 §4 | | | | | | |
| G7.2 (tham chiếu) | GATES-G7.0-G7.2… §9 | | | | | | |
| G7.3 (tham chiếu) | GATES-G7.3_G8.3 §3 | | | | | | |
| P8.4b (không có cổng riêng) | G8M-15 dưới đây | | | | | | |

Ô trống, hoặc "ĐẠT CÓ WAIVER" không kèm danh sách → BLOCKED.

## 4. Tiêu chí riêng cổng

**Quy ước mã:** tiền tố **G8M-** (đã nêu ở DG7-1 của GATES-G7).  
Cột "NOT RUN/WAIVER?": **Cấm** = chỉ PASS mới qua; **Không** = phải PASS, waiver chỉ khi owner ký kèm lý do + Finding; **Có** = ghi rõ trong ô.

### 4.1 Toàn vẹn và hồi quy trên HEAD đóng

| ID | Tiêu chí | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|
| G8M-01 | **Chuỗi chữ ký đủ** (E-01, E-02); mọi waiver đã ký có trong **sổ hợp nhất** (§6); không waiver "mồ côi" | Bảng §3 + sổ §6 | Cấm |
| G8M-02 | **Không trôi sau chữ ký:** từ commit ký tới HEAD đóng, schema đóng băng không đổi trừ additive có test + migration: signalPrimitive v1 (+ `series` v1.1), injectorProfile v1, peerStub v1, ioScene v1 (+ `environment` v1.1), scenarioTimeline v1, campaign v1, mutantSet, environmentProfile v1, `vcs.hmi-extract/1`, `vcs.hmi-conversion-report/1`, `vcs.historian-csv/1`; **và** các schema M7 mà M8 tiêu thụ (contract v1, registry r1.x, element v1/v1.1, template v1/v1.1/v1.2) | `git diff <sha ký>..HEAD` thư mục schema + snapshot test | Cấm |
| G8M-03 | **Gate FULL xanh trên HEAD đóng:** lint, typecheck, depcheck, unit, integration, e2e, build; CI gồm Windows nếu có | Lệnh + exit + CI (C-01…C-03) | Cấm |
| G8M-04 | **Hash baseline M0–M7 giữ nguyên** (§17 #8): hello-tags, motor-interlock, crusher-sequence, Problems golden crusher, training replay cũ; **cộng baseline M7 đã chốt trong STATE** (hash resolve FX-1, crusher-library, ngưỡng đo G7.x) — *DG8-4* | Output so STATE | Cấm |
| G8M-05 | **Hồi quy M7:** FX-1, FX-1R, FX-2, FX-3, FX-4 validate strict 0 diagnostic; twin chạy; nếu G7 đã ký → chạy lại G7M-02/04/05 trên HEAD đóng M8 và ghi vào báo cáo | Test | Cấm |
| G8M-06 | **Một nguồn** (§17 #1): không định nghĩa lại role/contract/converter/state/overlay/governance — depcheck + test import | depcheck + grep | Cấm |

### 4.2 Tiêu chí nghiệm thu M8 (§17 spec) — kiểm trực tiếp ở HEAD đóng

| ID | Tiêu chí (§17) | Cách kiểm | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|---|
| G8M-07 | **#2** Mọi đầu vào diễn tập qua `InputJournal`; SoftPlc replay trùng hash | Replay trùng hash trên: hai fixture G8.1 (ca đêm mưa, hệ cũ mất permissive), scene load, timeline, injector (tiêm/chỉnh/gỡ/hết hạn), environment profile, historian replay (synthetic), journey G8.2 | Test hash | Cấm |
| G8M-08 | **#3** Không last-write-wins im lặng; nguồn hiệu lực hiển thị đúng | Hai nguồn nền → lỗi; `effectiveSource {base, transforms, forced}` đúng trên Watch/bàn dẫn/log; env + injector cùng tín hiệu → cảnh báo | Test + probe | Cấm |
| G8M-09 | **#4** Trainee/khách không nhận dữ liệu bàn dẫn | Probe API trên **mọi** kênh: topic WS, `/desk` 403, effectiveSource, injection đang hoạt động, sự kiện timeline sắp tới, đáp án, advisory, listener ngoài (LAN/VPN) | Probe log | Cấm |
| G8M-10 | **#5** Freeze/rewind/load scene không vượt ma trận §4 | Nút chỉ hiện khi ô ✔; gọi API trực tiếp khi ô ✘ → từ chối; PLCSIM realtime freeze = pause plant + cảnh báo | Probe + E2E | Cấm |
| G8M-11 | **#6** Diễn tập không tạo bằng chứng FAT ký; operator khách không có điểm số | Ký phiên `rehearsal` bị từ chối; watermark mọi báo cáo; không chỉ số cá nhân; báo cáo khách lọc đáp án/nguồn hiệu lực/chỉ số đội | Probe + file báo cáo | Cấm |
| G8M-12 | **#7** Brownfield chỉ peer stub tại điểm giao diện; không mô phỏng logic hệ cũ; không injector thiết bị trên slot `existing` | Probe API; chiều `out` không đổi PLC output | Probe | Cấm |
| G8M-13 | **#8** Tutorial/Help/kit cập nhật; **ma trận bao phủ M8** đủ hàng P8.0–P8.8; CI kiểm link xanh; tutorial 4 chương mới (tại site/từ xa) | Ma trận + CI | File ma trận | Ô trống chỉ có waiver đã ký |
| G8M-14 | **#8** Mọi CHƯA CHẠY/NOT RUN có waiver hoặc OQ theo C-17 | Sổ §6 đối chiếu mọi NOT RUN trong P8.0…P8.8 | Sổ §6 | Cấm |

### 4.3 Phần chưa thuộc cổng thành phần

| ID | Tiêu chí | Dòng/nguồn | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|---|
| **G8M-15** | **P8.4b diễn tập đầy đủ (DG8-2):** procedure sinh từ checklist template (P7.5c, PD-40) cho instance, có **mục kiểm giao diện** chạy trên FX-1R; bước checklist mở bookmark (người dẫn; trainee theo PD8-52); cửa sổ 3D có LOD/CP-4/lớp an toàn trong phiên, nhãn minh họa, ngân sách P7.4; probe quyền lặp lại với 3D đầy đủ | `P8.4-checklist-nghiem-thu.xlsx` sheet P8.4b (T84b-1…4 và dòng B của checklist chuẩn) | E2E + probe + bench | Không (chỉ phụ thuộc phần mềm + G7.2) |
| **G8M-16** | **Ma trận D8 cuối:** `capabilities.json` cho **từng controller mode** (SoftPlc, PLCSIM lockstep/scaled/realtime theo rig); mỗi ô freeze/rewind/load scene/startFromOperating/maxSpeed là **đã đo** (có `evidence`) hoặc `VERIFY` kèm lý do + người gỡ; **không tính năng UI nào mâu thuẫn ma trận** | `capabilities.json`, báo cáo D8, G8M-10 | Test + review | **Có** → ô chưa đo = WAIVER rig (đã ký ở G8.0a/G8.1/G8.2), không waiver mới |
| **G8M-17** | **Bảng đóng "CHƯA CHẠY" (mục §5):** mỗi hạng mục dữ liệu thật/phần cứng của M8 ở trạng thái PASS hoặc WAIVER **có hạn + điều kiện gỡ**: WinCC Unified thật (X-015), historian thật (X-010), OPC UA trạm Classic/Pro (E6), VPN, RDP, PLCSIM (rig V21 + Adv V8.0 Upd1), ngân sách HMI/replay, tablet (N/A), kit Windows | Bảng §5 + sổ §6 | Bảng + biên bản | Có → WAIVER đã ký ở cổng thành phần; **thiếu hạn/điều kiện gỡ → FAIL** |
| G8M-18 | **Quét cuối không dữ liệu khách chưa ẩn danh** (tên khách, tag gốc, tên nhà máy, thời gian tuyệt đối) trong repo, log CI, báo cáo, pack, kit; canary của P7.9 và dữ liệu X-015/X-010 gốc không vào kit | Probe quét trên exact HEAD + artefact CI | Probe log | **Cấm** (C-15) |
| G8M-19 | **Thư viện M8 qua governance chung:** 9 loại artifact (8 loại PD8-74 + `environmentProfiles`) đăng ký, đi trọn draft→standard→release→cài→nâng→rollback không chạm lõi; 3 pack built-in `1.0.0` kênh standard có `index.yaml`; **không assertion `unproven` trong campaign standard**; mutantSet core có owner duyệt; gateFixture bắt buộc; advisory trong phiên không tự gỡ | `P8.7-checklist` A/B, báo cáo gate | E2E + git diff | Không |
| G8M-20 | **Nội dung lõi còn chạy ở HEAD đóng:** 7 scene (FX-1 ×5, FX-1R ×2) đạt `reached`; hai fixture G8.1 xanh trên logic gốc; **10 mutant bắt buộc killed đúng assertion** (chạy lại, không dựa kết quả G8.1 cũ) | Mutation report + E2E | Report | Không |

### 4.4 Bàn giao và trạng thái đóng

| ID | Tiêu chí | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|
| G8M-21 | **Bàn giao cho Content (M8 §15.1):** bảng mỗi phase P7.C0…P7.C8 → thứ M8 cung cấp (injector/scene/timeline/peer stub/env profile áp dụng), thứ **không khả dụng** và lý do, hàng đợi/OQ tương ứng; **đã đồng bộ với M7 v1.5** (P7.C1 = crusher nghiền thô/đập; P7.C6 = nghiền xi măng/clinker polycom®) — *DG8-5* | Bảng trong STATE/ROADMAP + diff M8 §15.1 | Không |
| G8M-22 | **Bàn giao cho M9:** danh sách injector/behavior cần process model (tụt áp dưới ghi, tắc cyclone, nhiệt calciner…), trạng thái demo FX-4 (G73-12), E8/E10/E11, injector quá trình đang "không khả dụng" — **ghi là phạm vi M9, không phải waiver** (§5 B) | STATE + OQ | Không |
| G8M-23 | **Schema bàn giao** ghi vào STATE: phiên bản đóng băng cuối của mọi schema M8 + migration; file cũ vẫn mở; peer stub mặc định (3 s / timeout 10 s) còn synthetic, chờ tài liệu giao diện thật ở P7.C8 | STATE + snapshot | Không |
| G8M-24 | **Spec M8 đóng:** header đổi sang trạng thái đóng + ngày + HEAD; §15, §15.1, §19, §20 cập nhật; mục "Việc của chủ sản phẩm" (§20) đối chiếu | Diff spec | Không |
| G8M-25 | **Ranh giới báo cáo:** không tuyên bố converter WinCC ngoài phạm vi đo X-015; không tuyên bố historian thật nếu waiver; không tuyên bố bằng chứng FAT/SAT từ diễn tập; không tuyên bố gói diễn tập Content hay cooler (M9); không tuyên bố đóng M7 | Review báo cáo | Cấm |
| G8M-26 | **Owner ký G8** | Biên bản | Không — cần owner |

## 5. Bảng đóng "CHƯA CHẠY" của M8 (G8M-17) — verifier điền

Phân loại theo DG8-3: **(A) dữ liệu/phần cứng thật → PASS hoặc WAIVER có hạn**; **(B) vốn ngoài phạm vi M8 → bàn giao, không waiver**.

| # | Hạng mục | Loại | Nguồn dòng | Kết quả (PASS / WAIVER số … / bàn giao) | Hạn + điều kiện gỡ | Chủ sở hữu |
|---|---|---|---|---|---|---|
| 1 | WinCC Unified thật (X-015) — phạm vi converter theo biên bản chốt | A | G83-02, T5b-*, T5c-* | | | |
| 2 | OPC UA trạm Classic/Pro ↔ PLCSIM Adv | A | G83-03, T5c-5 | | | |
| 3 | Historian thật (X-010) — replay + biên độ profile | A | G83-08, T6c-* | | | |
| 4 | Ngân sách replay 200 tag × 8 h | A | G83-07, T6b-10 | | | |
| 5 | Rig PLCSIM chuẩn (TIA V21 + Adv V8.0 Upd1): spike D8, load scene, checkpoint | A | G80a-05, G81-09, G82-07 | | | |
| 6 | Ngân sách HMI ≤ 200 ms / 1 000 tag (máy đích) | A | G82-06, G83-18 | | | |
| 7 | Độ trễ qua VPN (IT verify) | A | G83-16, T8b-2 | | | |
| 8 | Remote desktop (IT) | A | G83-17, T8a-11 | | | |
| 9 | Kit Windows sạch (dùng chung G73-14) | A | G83-19 | | | |
| 10 | Tablet cho HMI operator | N/A nếu không có | T8c-5 | | | |
| 11 | Injector quá trình thật (tụt áp dưới ghi, tắc cyclone, nhiệt calciner) | **B → M9 / P7.C2–C3** | M8 §15.1, G73-12 | bàn giao | M9 | |
| 12 | Gói diễn tập theo từng loại dự án | **B → G-Cn của M7** | M8 §15.1 | bàn giao | theo từng P7.Cx | |
| 13 | Peer stub theo tài liệu giao diện thật | **B → P7.C8** | M8 §6.6 | bàn giao | P7.C8 | |
| 14 | Process block FX-4 duyệt (`modelApproved`) | **B → M9** | PD-83 | bàn giao | M9 | |

## 6. Sổ waiver hợp nhất (verifier điền)

| # | Cổng nguồn | Dòng/ID | Nội dung waiver | Người ký + ngày | Hạn xử lý | Điều kiện gỡ | Ảnh hưởng tới M9/Content |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

Quy tắc: mọi NOT RUN trong bất kỳ checklist thuộc G8 phải có dòng ở sổ hoặc là OQ theo C-17; sổ chép vào `docs/STATE.md` khi ký. **Mỗi waiver loại (A) bắt buộc có hạn + điều kiện gỡ** (DG8-3); waiver quá hạn mà chưa gỡ → Finding Major ở cổng kế tiếp liên quan.

## 7. Luật kết luận riêng (bổ sung GATES rev 2 §10)

- **Cấm** không PASS (G8M-01…14, G8M-18, G8M-25) → **KHÔNG ĐỀ NGHỊ KÝ**; không nhận đề nghị waiver cho các mục "Cấm".
- C-15: phát hiện dữ liệu khách chưa ẩn danh/canary ở bất kỳ artefact (G8M-18) → **Blocker**, không đề nghị ký tới khi gỡ.
- **G8M-17:** hạng mục loại (A) không PASS và không có WAIVER đã ký **kèm hạn + điều kiện gỡ** → FAIL. Hạng mục loại (B) ghi "bàn giao" không cần waiver nhưng phải có dòng ở G8M-21/22.
- **G8M-15 (P8.4b)** không PASS → KHÔNG ĐỀ NGHỊ KÝ; không chuyển sang waiver vì không phụ thuộc phần cứng/dữ liệu ngoài.
- Thiếu E-01…E-04 → BLOCKED.
- **Commit sau chữ ký (E-05):** áp nguyên **§7a của GATES-G7** (phân loại ngoài vùng / trong vùng an toàn / trong vùng đổi hành vi hoặc schema / schema không additive-không migration = Blocker; rà bổ sung do verifier thực hiện, chữ ký owner chỉ xác nhận).
- **Mục "Có"** (G8M-16, G8M-17) chỉ qua bằng waiver đã ký ở cổng thành phần, dẫn chiếu số waiver.

## 8. Mẫu báo cáo (dùng GATES rev 2 §10, thêm các mục)

```
# Báo cáo nghiệm thu cổng G8 (đóng M8)
- Ngày … | Verifier … | HEAD đóng: <sha> | Bản sao sạch: có | Môi trường …
## 0. Chuỗi chữ ký (bảng §3) — trang đầu
## 1. Điều kiện vào E-01…E-06 (kèm bảng phân loại commit §7a GATES-G7)
## 2. Tiêu chí chung C-01…C-17 (nêu mục áp dụng)
## 3. Tiêu chí riêng G8M-01…26
## 4. Bảng đóng CHƯA CHẠY (§5)
## 5. Sổ waiver hợp nhất (§6) — gồm dòng rà bổ sung
## 6. Finding (Blocker/Major/Minor)
## 7. Yêu cầu owner [REQ-G8-…]
## 8. Kết luận đề nghị: ĐỀ NGHỊ KÝ | ĐỀ NGHỊ KÝ CÓ WAIVER [ds] | KHÔNG ĐỀ NGHỊ KÝ | BLOCKED
## 9. Ký (owner): Ký: …, ngày …, ĐẠT / ĐẠT CÓ WAIVER [ds] / KHÔNG ĐẠT
```

## 9. Sau khi ký G8

1. Verifier cập nhật `docs/STATE.md`: M8 đóng, HEAD, sổ waiver kèm hạn, phiên bản schema bàn giao, danh sách bàn giao Content (G8M-21) và M9 (G8M-22).
2. Cập nhật spec M8 header + §15 + §15.1 + §19/§20 (G8M-24).
3. Mở đường cho: gói diễn tập của từng phase Content (cổng G-Cn của M7), M9 (cooler MVP — process model), và gỡ các waiver loại (A) khi có rig/dữ liệu.

## 10. Yêu cầu owner có thể được hỏi

| Mục | Loại |
|---|---|
| Ký G8 (G8M-26) | KÝ |
| Ký kết quả rà bổ sung nếu có commit sau chữ ký trong vùng đổi hành vi | DUYỆT |
| Waiver loại (A) còn thiếu hạn/điều kiện gỡ (G8M-17) | WAIVER |
| Xác nhận bảng bàn giao Content/M9 (G8M-21, G8M-22) | DUYỆT |
| Xác nhận sổ waiver hợp nhất trước khi chép vào STATE | DUYỆT |

## 11. Quyết định đã chốt (2026-12-31)

Năm điểm của rev 1 được anh Tiến chốt theo đề xuất ("chốt năm điểm DG8-1…DG8-5 theo đề xuất"), và đã vào **M8 spec v1.3 §15.2**. Hồ sơ này theo spec; mâu thuẫn → theo spec.

| Mã | Quyết định | Áp dụng ở |
|---|---|---|
| **DG8-1** | G8 cần **G7.2 + G7.3**; không cần G7.4, G-C0, G-C1, G7 | E-02, §2 |
| **DG8-2** | **P8.4b thuộc G8** (G8M-15); không cổng riêng | §1, E-03, G8M-15 |
| **DG8-3** | "CHƯA CHẠY": (A) PASS hoặc WAIVER có hạn + điều kiện gỡ; (B) bàn giao, không waiver | §5, G8M-17, G8M-21/22, §7 |
| **DG8-4** | "Baseline M0–M7" = M0–M6 (3 ví dụ, Problems golden, training replay) + baseline M7 trong STATE | G8M-04 |
| **DG8-5** | M8 §15.1 đồng bộ M7 v1.5: P7.C1 crusher nghiền thô/đập; P7.C6 nghiền xi măng/clinker polycom® chính | G8M-21 |

**Còn mở (không chặn viết hồ sơ):** danh sách waiver loại (A) và hạn xử lý chỉ biết khi các cổng thành phần ký; chủ sở hữu từng waiver ghi vào sổ §6 lúc đó.
