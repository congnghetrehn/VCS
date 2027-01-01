# Hồ sơ nghiệm thu cổng — G7.0 → G7.2 và G8.0a → G8.2

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 2 (2026-12-31) — thay rev 1 (2026-12-30)  
**Nguồn:** M7 spec **v1.5** §15.2, §17; M8 spec **v1.2** §15, §17; plan + checklist P7.0–P7.5, P8.0–P8.4 (`docs/plans/*.md`, `*-checklist-nghiem-thu.xlsx`).  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

**Thay đổi rev 2:**
- Nguồn cập nhật theo spec hiện hành M7 v1.5 / M8 v1.2. Định nghĩa G7.0–G7.2, G8.0a–G8.2 **không đổi** so với rev 1 (M7 §15.2 v1.5 giữ nguyên các cổng này).
- G7.0 gắn checklist mới **P7.0-checklist-nghiem-thu.xlsx** (36 dòng) và **P7.1-checklist-nghiem-thu.xlsx** (29 dòng, 28 bắt buộc); bỏ câu "verifier lập bảng từ plan".
- Sửa **G70-07**: scene đo FPS là **crusher-library và crusher-library ×5** (theo P7.1 §9.3, K3), không phải "FX-1 + ×5".
- Tách **G70-08**: ghim Blender 4.5.14 LTS (không NOT RUN) và **G70-10** rebuild tái lập (NOT RUN được khi không có build host — khớp P7.1 K2, dòng G-05).
- Bỏ tham chiếu "bản sửa" của checklist P8.1; mỗi checklist chỉ còn một file trong `0-VCS` (đã dọn file trùng 2026-12-31).
- §1 thêm **C-13** (một file/tên, đúng mẫu kết quả) và quy tắc tạm cho checklist mẫu rút gọn (P7.5) tới khi được chuẩn hóa.
- §2 thêm dòng cổng tiếp theo (G7.3, G8.3, G7.4, G7) để biết hồ sơ nằm ở file khác.

---

## 0. Chỉ dẫn cho AI nghiệm thu

### 0.1 Vai trò
Bạn là verifier độc lập. Bạn **không sửa code sản phẩm**, không merge, không đổi spec/plan. Việc của bạn: chạy kiểm, thu bằng chứng, điền checklist, viết báo cáo cổng, và **hỏi owner** những gì chỉ owner trả lời được.

### 0.2 Nguyên tắc
- **Bằng chứng = lệnh chạy thật + exit status + log/artefact**, trên **bản sao sạch** (clone mới, `git status` sạch) ở **exact HEAD** ghi trong báo cáo. Không dùng kết quả do implementer báo lại thay cho lần chạy của bạn.
- Plan/spec **không phải** bằng chứng. Chỉ code + test + số đo.
- Mỗi tiêu chí có đúng một kết quả: PASS | FAIL | NOT RUN | WAIVER | N/A.
  - NOT RUN: phải ghi lý do (thiếu rig, thiếu dữ liệu…) và ai có thể gỡ.
  - WAIVER: chỉ owner cấp; bạn chỉ ghi "đề nghị waiver" + lý do.
  - N/A: phải ghi vì sao không áp dụng.
- Không suy diễn: số đo phần cứng (FPS, PLCSIM) không có → NOT RUN, không ước lượng.
- Phát hiện mâu thuẫn spec ↔ code → ghi **Finding** (mức Blocker/Major/Minor) + đề xuất, không tự quyết.
- Không đọc hoặc xuất dữ liệu customer/company thật; cổng giai đoạn khung chỉ dùng synthetic.
- Spec hiện hành: **M7 v1.5, M8 v1.2**. Số phiên bản spec ghi trong header plan/checklist là lịch sử lúc viết; mâu thuẫn → theo spec hiện hành + ghi Finding Minor.

### 0.3 Quy trình mỗi cổng
1. Đọc §1 (chung) + mục cổng.
2. Kiểm "Điều kiện vào cổng" — thiếu → dừng, báo BLOCKED.
3. Clone sạch, checkout HEAD đích, cài dependencies, ghi môi trường (OS, Node, commit, máy).
4. Chạy gate FULL của repo (lint, depcheck, typecheck, unit, e2e, baseline hash) — ghi lệnh + exit.
5. Với mỗi checklist phase thuộc cổng: điền mọi dòng Bắt buộc = Có (cột Kết quả/Người kiểm/Ngày/Bằng chứng).
6. Kiểm "Tiêu chí riêng của cổng" (không có trong checklist phase).
7. Gom danh sách NOT RUN / đề nghị WAIVER / Finding.
8. Gửi "Yêu cầu owner" (§0.4) cho mục cần owner.
9. Viết báo cáo cổng theo mẫu §10 → trạng thái đề nghị: ĐỀ NGHỊ KÝ | ĐỀ NGHỊ KÝ CÓ WAIVER | KHÔNG ĐỀ NGHỊ KÝ | BLOCKED.

### 0.4 Yêu cầu owner (anh Tiến chỉ bổ sung khi được hỏi)
Ghi vào `docs/OWNER-INBOX.md` (hoặc phần "Yêu cầu owner" của báo cáo) theo mẫu:
```
[REQ-<cổng>-<nn>] <loại: DUYỆT | WAIVER | DỮ LIỆU | PHẦN CỨNG | QUYẾT ĐỊNH>
Cần gì: …
Vì sao (tiêu chí / dòng checklist): …
Hạn đề nghị: … | Nếu không có: <hệ quả, vd NOT RUN dòng X>
```
Chỉ hỏi khi: cần ký/duyệt của owner (dòng loại Owner), cần waiver, cần phần cứng/dữ liệu owner giữ, hoặc Finding cần quyết định. **Không hỏi** những gì kiểm được bằng máy.

### 0.5 Ký cổng
Cổng chỉ "đã ký" khi owner ghi vào báo cáo: `Ký: <tên>, <ngày>, <ĐẠT | ĐẠT CÓ WAIVER [danh sách]>`. Verifier cập nhật `docs/STATE.md` mục cổng **sau** khi có chữ ký.

## 1. Tiêu chí chung mọi cổng (C-*)

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| C-01 | Bản sao sạch, exact HEAD, môi trường ghi đủ | `git rev-parse HEAD`, `git status --porcelain` rỗng, OS/Node/version |
| C-02 | Gate FULL repo xanh (lint, depcheck, typecheck, unit, e2e) | Lệnh + exit 0 + log |
| C-03 | CI xanh trên commit đích (gồm Windows nếu pipeline có) | Link run CI |
| C-04 | Hash baseline không đổi: hello-tags, motor-interlock, crusher-sequence; training replay cũ không đổi điểm | Output baseline + so sánh STATE |
| C-05 | Mọi checklist phase thuộc cổng: 0 dòng Bắt buộc ở FAIL; dòng chưa PASS chỉ là NOT RUN có lý do hoặc WAIVER đã ký | File xlsx đã điền + sheet Tổng hợp |
| C-06 | Không có package thuần dùng Date.now/Math.random (M0 §3.6) | Lint/grep + depcheck |
| C-07 | Không định nghĩa lại role/contract/converter/state/overlay/governance (một nguồn) | depcheck + review import |
| C-08 | Mã chẩn đoán mới đã đăng ký catalog, có vi/en + unit test | Catalog diff + test |
| C-09 | Help/SKILL của các phase đã cập nhật; route mới không còn exemption Help | Review + test Help |
| C-10 | `docs/STATE.md` ghi mặc định thực thi (§3.3 mỗi plan), OQ mới, NOT RUN | Diff STATE |
| C-11 | OQ mới phát sinh: liệt kê, mỗi OQ có chủ sở hữu và ảnh hưởng tới cổng (chặn / không chặn) | `docs/open-questions.md` |
| C-12 | Dữ liệu dùng là synthetic, có nhãn; không có dữ liệu company/customer trong repo core (probe) | Probe phân loại / grep |
| **C-13** | Mỗi checklist thuộc cổng là **đúng một file** trong `0-VCS`/repo, dùng bộ kết quả PASS/FAIL/NOT RUN/WAIVER/N/A. Checklist còn mẫu rút gọn (Chưa kiểm/Đạt/Không đạt/NOT RUN — hiện P7.5 tới khi chuẩn hóa): verifier ghi **Đạt → PASS, Không đạt → FAIL**, WAIVER/N/A ghi ở cột Ghi chú kèm chữ ký owner, và ghi Finding Minor "checklist chưa chuẩn hóa" | Danh sách file + hash |

## 2. Thứ tự và phụ thuộc cổng

| Cổng | Bước lộ trình (M7 §15.1) | Phase bao gồm | Cổng trước bắt buộc | Hồ sơ |
|---|---|---|---|---|
| **G7.0** | 2 | P7.0, P7.1 | — | file này §3 |
| **G8.0a** | 2 | P8.0a, P8.0b (+ P8.0c hoặc waiver) | — (cần P7.0 merge) | §4 |
| **G7.1** | 4 | P7.2 (a/b/c), P7.3a, P7.3b | G7.0 | §5 |
| **G8.0** | 4 | P8.0 (a/b/c), P8.1 (a/b/c) | G8.0a; P7.2 merge | §6 |
| **G8.1** | 5 | P8.2 (a/b/c), P8.3 (a/b/c) | G8.0 | §7 |
| **G8.2** | 6 | P8.4a | G8.1 | §8 |
| **G7.2** | 7 | P7.4 (a/b/c), P7.5 (a/b/c) | G7.1 | §9 |
| G7.3, G8.3 | 8–10 | P7.6a/b, P7.7, P7.8; P8.5–P8.8 | G7.2; G8.2 | GATES-G7.3_G8.3 (chưa viết) |
| G7.4 | 12 | P7.9 | G7.3 | GATES-G7.4 (chưa viết) |
| G7 (đóng M7) | sau G-C1 | P7.0–P7.9 + P7.C0 + P7.C1 (+ dựng lại P7.C1 bằng builder A2 — PD-87) | G7.4, G-C0, G-C1 | GATES-G7 (chưa viết) |

Ghi chú: P7.3c không chặn G7.1; P8.4b không chặn G8.2 (làm sau G7.2). **G7.1 + G8.2** là điều kiện mở track Content (M7 §15.3).

## 3. G7.0 — Signal contract, registry, element, pipeline, gate element

**Mục tiêu (M7 §15.2):** signal-contract v1 + registry r1 + element v1 đóng băng; gate element chạy thật; đợt archetype qua gate 100%, đủ 10 archetype; ngân sách + FPS GPU thật (hoặc waiver).  
**Điều kiện vào:** P7.0 và P7.1 merge; checklist P7.0/P7.1 đã điền.  
**Checklist phase:** `P7.0-checklist-nghiem-thu.xlsx` (sheet P7.0, 36 dòng, đều bắt buộc; F-05 = owner ký phần P7.0), `P7.1-checklist-nghiem-thu.xlsx` (sheet P7.1, 29 dòng, 28 bắt buộc; G-05 rebuild không bắt buộc; H-05 = owner ký G7.0).

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G70-01 | Snapshot schema signal-contract v1, registry r1 (registryVersion), element v1 đã commit; test snapshot xanh | File snapshot + test | Không |
| G70-02 | Converter round-trip + chặn AF01-like (P7.0) | Test | Không |
| G70-03 | Gate element chạy trong CI **không cần Blender**; gate độc lập validate artefact | CI log | Không |
| G70-04 | 15 element đợt 1 qua gate 100%; **mỗi archetype R1, R2, R3, T1, T2, L, P, V, A, S có ≥ 1 element** | Báo cáo gate + bảng archetype | Không |
| G70-05 | Owner đã duyệt golden render đợt 1 (K1) | Biên bản duyệt (review.md) | Không — cần owner |
| G70-06 | Ngân sách K4: ≤ 20k tam giác/element (crusher/mill ≤ 40k), ≤ 2 MB/GLB, scene crusher-library ≤ 150k tam giác, ≤ 150 draw call | Báo cáo đo | Không |
| G70-07 | **FPS trên laptop GPU tích hợp thật** (K3), scene **crusher-library và crusher-library ×5**; không SwiftShader | Log đo + cấu hình máy + ảnh HUD | Có → cần WAIVER owner |
| G70-08 | Pipeline ghim **Blender 4.5.14 LTS** (K2); lệch phiên bản → script dừng; build-meta ghi đủ | Log + build-meta | Không |
| G70-09 | Migration test nếu element v1 khác nháp | Test | N/A nếu không đổi |
| G70-10 | Rebuild tái lập trên build host Linux có Blender: byte-identical hoặc tương đương cấu trúc (ghi phương án) | Log rebuild + hash | Có → NOT RUN có lý do (không cần waiver) |

**Yêu cầu owner dự kiến:** duyệt golden (G70-05); phần cứng đo FPS hoặc waiver (G70-07); xác nhận có/không build host Blender (G70-10).

## 4. G8.0a — Primitive, sensor model (+ spike D8)

**Mục tiêu:** primitive/sensor tính tay + replay hash; schema signalPrimitive v1 đóng băng; báo cáo D8 (số đo hoặc NOT RUN + waiver).  
**Điều kiện vào:** P8.0a, P8.0b merge; P7.0 merge.  
**Checklist phase:** `P8.0-checklist-nghiem-thu.xlsx` — sheet P8.0a (A-01…A-18), P8.0b (B-01…B-08), P8.0c (C-01…C-12).

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G80a-01 | Hợp nhất hàm toán M2 ↔ @vcs/signals không đổi hash baseline (PD8-2); hàm giữ lại ở M2 có OQ | Baseline + báo cáo kiểm kê | Không |
| G80a-02 | Rewind SoftPlc giữa chừng = chạy liền (state primitive trong snapshot, PD8-8) | Test hash | Không |
| G80a-03 | Bench 500 primitive ≤ 20% chậm hơn số gốc (số gốc ghi STATE **trước** P8.0) | Bench log | Không |
| G80a-04 | Snapshot schema signalPrimitive v1 commit | File + test | Không |
| G80a-05 | P8.0c trên rig **TIA V21 + PLCSIM Adv V8.0 Upd1**: M1–M7 + capabilities.json | Báo cáo D8 | Có → WAIVER owner |
| G80a-06 | Ô ma trận §4 chưa đo vẫn là VERIFY (không suy diễn) | Diff capabilities.json + spec §4 | Không |

**Yêu cầu owner dự kiến:** rig chuẩn hoặc waiver P8.0c; duyệt PR cập nhật ma trận §4.

## 5. G7.1 — Template, overlay, gợi ý mapping (giá trị lõi M7)

**Mục tiêu (M7 §15.2):** FX-1 template → gợi ý → duyệt → twin đúng scale; FX-2…FX-4 đạt §7.6; template v1 đóng băng; công cụ đo cho ra số synthetic (nhãn rõ); không ghi khi chưa xác nhận; **chắc-sai = 0 trên bộ bẫy synthetic**.  
**Điều kiện vào:** G7.0 ký; P7.2a/b/c, P7.3a/b merge.  
**Checklist phase:** `P7.2-checklist-nghiem-thu.xlsx` (74 dòng), `P7.3-checklist-nghiem-thu.xlsx` (sheet P7.3a, P7.3b; **P7.3c không chặn**).

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G71-01 | **E2E xuyên phase FX-1**: list canonical → instance → gợi ý → duyệt (lô + từng dòng) → twin đúng scale | E2E log + ảnh | Không |
| G71-02 | FX-2…FX-4: schema + twin khối thô + FX-1R (§7.6) | Test | Không |
| G71-03 | Snapshot schema slot/template/instance v1 (đóng băng D1) + registry r1.1 | File + test | Không |
| G71-04 | Công cụ đo báo đủ 4 số (precision tầng chắc, số chắc-sai, độ phủ, thời gian duyệt) **có nhãn synthetic** | Báo cáo đo | Không |
| G71-05 | **Chắc-sai = 0** trên bộ bẫy synthetic (answer-key.yaml) | Báo cáo đo | Không |
| G71-06 | Không ghi khi chưa xác nhận; tag lệnh không vào duyệt lô (probe API) | Probe | Không |
| G71-07 | Bench 2 000 IO × 200 slot ≤ 3 s (PD-20) trên laptop văn phòng | Bench | Có → OQ (không chặn nếu owner chấp nhận) |
| G71-08 | Header thật consumer/IO list: nếu chưa có → profile thật NOT RUN (PD-16), không chặn | Ghi chú | Có |

**Yêu cầu owner dự kiến:** header-only list thật (nếu có); chấp nhận số bench nếu vượt.

## 6. G8.0 — Primitive + injector theo role + peer stub

**Mục tiêu (M8 §15):** primitive/sensor tính tay + replay hash; injector theo slot FX-1 có audit; báo cáo ma trận D8.  
**Điều kiện vào:** G8.0a ký; P8.1a/b/c merge; P7.2 merge.  
**Checklist phase:** `P8.0-checklist-nghiem-thu.xlsx` (đã đạt ở G8.0a), `P8.1-checklist-nghiem-thu.xlsx` (P8.1a A-01…A-16, P8.1b B-01…B-08, P8.1c C-01…C-10).

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G80-01 | Kiểm kê catalog ↔ M2: mọi mục available có test tự động FX-1 pass; mục unavailable có OQ | Báo cáo + test | Không |
| G80-02 | Gỡ = bỏ nguyên nhân; trạng thái chốt giữ tới reset HMI (PD8-17) | E2E | Không |
| G80-03 | FX-1R: injector giao diện đúng tính tay; chiều out không đổi PLC output (probe) | E2E + probe | Không |
| G80-04 | Probe quyền: witness/trainee không tiêm; topic trainee không có effectiveSource | Probe | Không |
| G80-05 | Replay SoftPlc có injector trùng hash | Test | Không |
| G80-06 | Session đọc capabilities.json; thiếu → mặc định an toàn + VERIFY | Test | Không |

**Yêu cầu owner dự kiến:** duyệt danh sách unavailable (OQ).

## 7. G8.1 — IO scene, timeline, campaign, mutant

**Mục tiêu (M8 §15):** scene load/diff/kế thừa; "ca đêm mưa" + "hệ cũ mất permissive" trọn từ khối thư viện; test sinh hai chiều; ma trận bao phủ.  
**Điều kiện vào:** G8.0 ký; P8.2a/b/c, P8.3a/b/c merge; **bảng đối chiếu khối P8.3 §7.1 đã owner ký**.  
**Checklist phase:** `P8.2-checklist-nghiem-thu.xlsx` (30 dòng), `P8.3-checklist-nghiem-thu.xlsx` (30 dòng; C-08 mutant tùy chọn không bắt buộc).  
*Lưu ý M8 v1.1 (PD8-36 sửa ở P8.6): scene schema v1.1 thêm `environment` (additive). G8.1 nghiệm thu scene v1; file v1 phải vẫn hợp lệ sau P8.6.*

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G81-01 | 7 scene (FX-1 ×5, FX-1R ×2) đạt reached; replay từ journal trùng hash kể cả sau khi sửa file scene thư viện | E2E | Không |
| G81-02 | Scene không ghi lệnh PLC; set chỉ biến scenable (probe) | Probe | Không |
| G81-03 | Hai fixture chạy trọn trên logic gốc, mọi assertion xanh, replay trùng hash | E2E | Không |
| G81-04 | **10 mutant bắt buộc** (M-N03/04/06/07/09, M-R01/03/04/06/07) đều killed **đúng assertion** | Mutation report | Không |
| G81-05 | Mọi khối thay thế (PD8-43) có OQ + chữ ký owner | Bảng đối chiếu | Không — cần owner |
| G81-06 | Ma trận bao phủ đúng 5 loại + hàng giao diện/quá trình; XLSX | File | Không |
| G81-07 | Migration training: mọi file cũ cùng điểm + hash, file cũ không bị sửa | Test | Không |
| G81-08 | Injector quá trình FX-1: không ghi tag đầu ra trực tiếp (probe) | Probe | Không |
| G81-09 | Load scene trên PLCSIM theo ma trận | Log rig | Có → WAIVER |

**Yêu cầu owner dự kiến:** ký bảng đối chiếu khối; duyệt số liệu synthetic 7 scene; waiver PLCSIM nếu chưa có rig.

## 8. G8.2 — Diễn tập ba cửa sổ (tối thiểu)

**Mục tiêu (M8 §15):** diễn tập ba cửa sổ đầu–cuối + probe quyền; **CHƯA CHẠY (được ghi sẵn): WinCC thật, từ xa, historian thật** (thuộc G8.3).  
**Điều kiện vào:** G8.1 ký; P8.4a merge; procedure FX-1 viết tay đã owner duyệt.  
**Checklist phase:** `P8.4-checklist-nghiem-thu.xlsx` sheet P8.4a (A-01…A-22). **P8.4b không thuộc G8.2.**

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G82-01 | **Journey 9 bước** (P8.4 §7) chạy trọn trên SoftPlc, quay video/ảnh từng bước | E2E + media | Không |
| G82-02 | Probe: trainee không nhận dữ liệu bàn dẫn, không tiêm, /desk 403; 3D không ghi; ký phiên rehearsal bị từ chối; view không lộ lỗi | Probe | Không |
| G82-03 | Đồng bộ sim time ba cửa sổ; lệch ≤ 1 bước sau nối lại | E2E | Không |
| G82-04 | Rewind tạo segment mới, segment cũ giữ; debrief xem được cả hai | E2E | Không |
| G82-05 | Báo cáo khách đã lọc; nhãn vai; không chỉ số cá nhân | File báo cáo | Không |
| G82-06 | Ngân sách HMI ≤ 200 ms / 1 000 tag trên máy đích | Bench | Có → OQ/WAIVER |
| G82-07 | PLCSIM checkpoint diễn tập theo ma trận | Log rig | Có → WAIVER |
| G82-08 | Một buổi diễn tập có người thật (owner + 1 người đóng vai operator) xác nhận dùng được | Biên bản | Không — cần owner |

**Yêu cầu owner dự kiến:** duyệt procedure FX-1; tham gia buổi diễn tập G82-08; waiver PLCSIM/ngân sách nếu cần.

## 9. G7.2 — Scene/LOD/hiệu năng + an toàn/nameplate/checklist

**Mục tiêu (M7 §15.2):** journey người mới; 200 consumer FPS máy đích thật; lớp an toàn/nameplate/checklist dùng được ở diễn tập/FAT/SAT trên dữ liệu mẫu.  
**Điều kiện vào:** G7.1 ký; P7.4a/b/c, P7.5a/b/c merge. (G8.2 nên ký trước để kiểm "dùng được ở diễn tập"; nếu chưa → tiêu chí G72-05 phần diễn tập NOT RUN.)  
**Checklist phase:** `P7.4-checklist-nghiem-thu.xlsx` (47 dòng), `P7.5-checklist-nghiem-thu.xlsx` (33 dòng — **mẫu rút gọn, áp quy tắc C-13** tới khi chuẩn hóa).

| ID | Tiêu chí riêng cổng | Bằng chứng | Có thể NOT RUN? |
|---|---|---|---|
| G72-01 | E2E **hành trình người mới** (PD-30) trọn | E2E | Không |
| G72-02 | Scene chuẩn 200 consumer: FPS/tam giác/draw call trên **máy đích thật** (PD-26) | Log đo | Có → WAIVER |
| G72-03 | Alarm/trip không bao giờ bị ẩn (LOD/gom cụm) | Test | Không |
| G72-04 | Element v1.1 (11 element) qua gate + owner duyệt ảnh lớp an toàn | Báo cáo + biên bản | Không — cần owner |
| G72-05 | Procedure sinh từ checklist template dùng được ở: **FAT ký** (E2E), **SAT/loop-check** (E2E), **diễn tập** (P8.4b nếu đã có, nếu chưa → NOT RUN) | E2E | Một phần |
| G72-06 | Procedure đã dùng trong phiên ký không bị ghi đè khi sinh lại (PD-40) | Probe | Không |
| G72-07 | Kiểm chéo nameplate: not-evaluated khi thiếu η / số cực, không suy diễn | Test | Không |
| G72-08 | Probe vendor: `docs/vendor/` không vào pack | Probe | Không |
| G72-09 | Banner chế độ an toàn luôn hiện | E2E | Không |

**Yêu cầu owner dự kiến:** duyệt ảnh lớp an toàn; máy đích + tablet hoặc waiver FPS.

## 10. Mẫu báo cáo cổng (verifier điền)
```
# Báo cáo nghiệm thu cổng <Gx.y>
- Ngày: … | Verifier: … | HEAD: <sha> | Nhánh: … | Bản sao sạch: có
- Môi trường: OS …, Node …, máy …, (rig/máy đích nếu có)
## 1. Điều kiện vào
| Mục | Kết quả | Bằng chứng |
## 2. Tiêu chí chung C-01…C-13
| ID | Kết quả | Lệnh / bằng chứng | Ghi chú |
## 3. Checklist phase
| File | Bắt buộc | PASS | FAIL | NOT RUN | WAIVER | N/A | Bắt buộc chưa đạt |
## 4. Tiêu chí riêng cổng
| ID | Kết quả | Bằng chứng | Ghi chú |
## 5. NOT RUN và đề nghị WAIVER
| Mục | Lý do | Ai gỡ được | Đề nghị |
## 6. Finding
| ID | Mức (Blocker/Major/Minor) | Mô tả | Chỗ (file/test) | Đề xuất |
## 7. Yêu cầu owner
[REQ-…] …
## 8. Kết luận đề nghị
ĐỀ NGHỊ KÝ | ĐỀ NGHỊ KÝ CÓ WAIVER [ds] | KHÔNG ĐỀ NGHỊ KÝ [lý do] | BLOCKED [thiếu gì]
## 9. Ký (owner)
Ký: …, ngày …, ĐẠT / ĐẠT CÓ WAIVER [ds] / KHÔNG ĐẠT
```
**Luật kết luận:**
- Có Finding **Blocker** hoặc dòng Bắt buộc **FAIL** → KHÔNG ĐỀ NGHỊ KÝ.
- Chỉ còn NOT RUN thuộc cột "Có thể NOT RUN" → ĐỀ NGHỊ KÝ CÓ WAIVER (liệt kê). NOT RUN được phép không cần waiver (G70-10) chỉ liệt kê.
- NOT RUN ở tiêu chí "Không" → KHÔNG ĐỀ NGHỊ KÝ.
- Thiếu điều kiện vào → BLOCKED.

## 11. Tổng hợp mục owner có thể được hỏi (để anh chuẩn bị)

| Cổng | Mục | Loại |
|---|---|---|
| G7.0 | Duyệt golden đợt 1; laptop GPU tích hợp đo FPS (crusher-library, ×5); xác nhận build host Blender | DUYỆT, PHẦN CỨNG/WAIVER |
| G8.0a | Rig TIA V21 + PLCSIM Adv V8.0 Upd1; duyệt cập nhật ma trận §4 | PHẦN CỨNG/WAIVER, DUYỆT |
| G7.1 | Header-only list thật (tùy); chấp nhận bench | DỮ LIỆU, QUYẾT ĐỊNH |
| G8.0 | Danh sách injector unavailable | QUYẾT ĐỊNH |
| G8.1 | Ký bảng đối chiếu khối; số liệu 7 scene; waiver PLCSIM | DUYỆT, WAIVER |
| G8.2 | Duyệt procedure FX-1; tham gia buổi diễn tập; waiver PLCSIM/ngân sách | DUYỆT, THAM GIA, WAIVER |
| G7.2 | Duyệt ảnh lớp an toàn; máy đích/tablet hoặc waiver FPS | DUYỆT, PHẦN CỨNG/WAIVER |
