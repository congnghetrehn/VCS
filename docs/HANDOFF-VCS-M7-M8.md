# Bàn giao cho AI agent — VCS M7 + M8 (build theo lộ trình M7 §15.1)

> **Trạng thái 2027-01-02:** onboarding merge PR #234, P7.0 đã merge PR #236, a0 P8.0a đang mở PR #237, chưa cổng G7/G8 nào ký; xem `docs/STATE.md` §1/`docs/ROADMAP.md`. Delta G7 chưa có trong repo, chờ REQ-08, không coi là quy tắc có hiệu lực tới khi có file. Nội dung dưới đây là lịch sử bàn giao rev1.

**Ngày:** 2026-12-31 · **Phiên bản:** rev 1 · **Người ký/chủ sản phẩm:** anh Tiến  
**Phạm vi:** dán prompt ở §3–§5 vào AI coding agent (Claude Code / Codex / Copilot…) theo thứ tự. **Chưa phase M7/M8 nào được build** (M0–M6 đã build xong).

**Giới hạn của bản bàn giao này (assistant):**
- Em không truy cập repo code; không thấy `AGENTS.md`, `AUTONOMY.md`, `STATE.md`, `OWNER-INBOX.md`, `ROADMAP.md`, `PROMPTS.md` thật. Vì vậy **Prompt 1 bắt đầu bằng onboarding + audit repo (không code)**, không giả định kit đã đủ.
- Tìm kiếm SharePoint `0-VCS` chỉ trả về một phần danh mục (ví dụ thấy checklist P7.6). Danh mục §2 là danh mục **em kỳ vọng phải có**; anh/agent đối chiếu với thư mục thật.
- Script `audit_project.py` / `scaffold_kit.py` của skill agent-project-kit không truy cập được phiên này; agent chạy nếu kit đã cài trong repo.

---

## 1. Việc của anh (chủ sản phẩm) trước khi dán prompt

| # | Việc | Vì sao | Chặn gì |
|---|---|---|---|
| 1 | Đưa **bộ tài liệu §2** vào repo đúng đường dẫn đích; xóa file cũ/trùng tên | Agent đọc theo đường dẫn; trùng tên = đọc nhầm (rà soát F-01, F-02) | Mọi phase |
| 2 | Xác nhận **đường dẫn repo**, nhánh `develop`, bảo vệ nhánh `main`, quyền push nhánh `m7/*`, `m8/*` | Quy ước nhánh theo plan | Prompt 1 |
| 3 | **Máy build có Blender 4.5.14 LTS** (Linux) — hoặc xác nhận chưa có (dòng G-05 NOT RUN) | P7.1 K2 | P7.1 rebuild |
| 4 | **Laptop GPU tích hợp** đo FPS (K3) — hoặc chuẩn bị waiver | P7.1 G-04, G7.0 | G7.0 |
| 5 | **Rig TIA V21 + PLCSIM Advanced V8.0 Upd1** — hoặc chuẩn bị waiver | P8.0c, G8.0a | G8.0a |
| 6 | **Header-only** của consumer/equipment/IO/instrument list thật (không giá trị) | P7.3 importer (PD-16); không có → NOT RUN profile thật | P7.3 profile thật |
| 7 | **Duyệt bảng giấy phép** IfcOpenShell / OpenCascade / FreeCAD **trước P7.7** (PD-61) | Cổng G73-06 | P7.7 |
| 8 | Chỉ định **người duyệt theo họ thiết bị** (mặc định anh) | PD-47, OQ-P79-5 | P7.6 / P7.C0 |
| 9 | Dữ liệu bên ngoài, chỉ khi tới phase: X-015 (WinCC Unified + TIA project) → P8.5b; X-010 (historian) → P8.6c; dự án tham chiếu Content → P7.C0/P7.C1 | Phase đó mới cần | P8.5b/c, P8.6c, Content |
| 10 | Trả lời hộp thư agent (`docs/OWNER-INBOX.md`) khi có `[REQ-…]` | Agent không tự quyết các mục này | — |

Dữ liệu thật **không** vào repo core; đặt offline, ẩn danh theo từng phase.

---

## 2. Danh mục tài liệu phải có trong repo

**Quy tắc:** *Spec hiện hành thắng plan; plan thắng checklist; code + test là bằng chứng; spec/plan chỉ là ý định.* Số phiên bản trong header plan/checklist là lịch sử lúc viết (rà soát F-09).

### 2.1 Spec (docs/specs/)
| File | Phiên bản hiện hành | Ghi chú |
|---|---|---|
| `M7-3d-library-templates-spec.md` | **v1.5** (2026-12-31) | Delta G7 (v1.6) **chưa gộp** — `M7-spec-v1.5-delta-G7-rules.md` đi kèm, agent coi là quy tắc có hiệu lực nhưng không tự sửa spec |
| `M8-rehearsal-spec.md` | **v1.3** (2026-12-31) | Đã gồm DG8-1…5 (§15.2) |
| Lịch sử (docs/plans/, chỉ đọc) | `M7-blender-3d-library-idea.md`, `M8-fault-injection-rehearsal-idea.md` | Nguồn lý do; spec thắng |

### 2.2 Plan (docs/plans/)
**M7:** `P7.0.md` (rev 3), `P7.1.md`, `P7.2.md`, `P7.3.md`, `P7.4.md`, `P7.5.md`, `P7.6.md`, `P7.7.md`, `P7.8.md` (rev 1), **`P7.9.md` (rev 2)**.  
**M8:** `P8.0.md`, `P8.1.md`, `P8.2.md`, `P8.3.md`, `P8.4.md`, `P8.5.md`, `P8.6.md`, `P8.7.md`, `P8.8.md`.  
**Không có plan (viết khi tới lượt, agent không tự viết):** `P7.C0…C10`, `P7.10`.  
**Xóa/đừng nạp:** `P7.0-rev2.md`, các bản spec M7 cũ v0.5–v0.8, `P7.9-checklist…rev2/rev3.xlsx`.

### 2.3 Checklist nghiệm thu (docs/acceptance/) — mỗi phase **một file**
`P7.0, P7.1, P7.2, P7.3, P7.4, P7.5, P7.6, P7.7, P7.8, P7.9, P8.0, P8.1, P8.2, P8.3, P8.4, P8.5, P8.6, P8.7, P8.8` — dạng `P<x>-checklist-nghiem-thu.xlsx`. Mẫu: PASS / FAIL / NOT RUN / WAIVER / N/A; cột Loại kiểm (Máy/Người/Owner); cột Bắt buộc; sheet Tổng hợp. Bản chuẩn hóa ngày 2026-12-31: P7.0, P7.1, P7.5, P7.7, P7.8, P7.9, P8.5, P8.6, P8.8.

### 2.4 Hồ sơ cổng (docs/gates/)
`GATES-G7.0-G7.2_G8.0a-G8.2.md` (rev 2), `GATES-G7.3_G8.3.md` (rev 1), `GATES-G7.4.md`, `GATES-G-C0_G-C1.md`, `GATES-G7.md` (rev 2), `GATES-G8.md` (rev 2).  
**Quan trọng:** hồ sơ cổng dành cho **verifier** (AI nghiệm thu độc lập), không phải cho agent build. Agent build **chỉ đọc để biết tiêu chí**, không điền báo cáo cổng.

### 2.5 Content (docs/content/)
`Content-reference-project-selection.xlsx` (chọn dự án tham chiếu §15.6). Chưa dùng tới khi vào Content.

### 2.6 Lỗ hổng tài liệu đã biết — agent **không tự sửa im lặng**, ghi OWNER-INBOX khi chạm tới
| ID | Lỗ hổng | Ảnh hưởng |
|---|---|---|
| K-1 | Delta G7 (v1.6) chưa gộp vào M7 spec | Chỉ ảnh hưởng hồ sơ G7 |
| K-2 | `GATES-G7.0-G7.2…` rev 2 còn ghi P7.5 có 33 dòng, G7.4 "chưa viết" | Verifier đọc nhầm số dòng |
| K-3 | P7.8 (rev 1) có thể chưa phản ánh "kit chung M7+M8" (PD8-129) | Khi tới P7.8c |
| K-4 | Fixture có canary (FX-1I, FX-1P, FX-4P) chưa có quy tắc loại khỏi kit | P7.9c, P8.8c |
| K-5 | P8.2 chưa ghi chú scene schema v1.1 do P8.6 thêm (additive) | Khi tới P8.6 |
| K-6 | Plan P7.0–P7.6, P8.0–P8.7 có header trỏ spec phiên bản cũ | Chỉ là lịch sử |

---

## 3. PROMPT 1 — Onboarding + audit (không viết code sản phẩm)

Dán nguyên khối dưới đây vào agent. Xong prompt này **dừng và chờ anh xác nhận** rồi mới sang Prompt 2.

~~~~text
Bạn là AI coding agent làm việc cho dự án VCS (Virtual Commissioning Studio). Chủ sản phẩm: anh Tiến (ngôn ngữ làm việc: tiếng Việt). M0–M6 đã build xong. Bây giờ bắt đầu M7 + M8.

NHIỆM VỤ PHIÊN NÀY: ONBOARDING + AUDIT. KHÔNG viết code sản phẩm, KHÔNG tạo nhánh phase, KHÔNG sửa spec/plan/checklist.

1. ĐỌC THEO THỨ TỰ (không bỏ):
   a. AGENTS.md, AUTONOMY.md, SOUL.md (nếu có), docs/STATE.md, docs/OWNER-INBOX.md, docs/ROADMAP.md, docs/PROMPTS.md.
   b. docs/specs/M7-3d-library-templates-spec.md (v1.5): đọc trọn §0–§5 và §15; mục lục còn lại đọc theo nhu cầu.
   c. docs/specs/M8-rehearsal-spec.md (v1.3): §0–§4, §15.
   d. docs/gates/GATES-G7.0-G7.2_G8.0a-G8.2.md: §0 và §1 (để biết bằng chứng nào được tính).
   e. docs/plans/P7.0.md (rev 3) và docs/plans/P8.0.md (hai plan phase đầu tiên).

2. QUY TẮC ƯU TIÊN TÀI LIỆU: spec hiện hành (M7 v1.5, M8 v1.3) thắng plan; plan thắng checklist; code + test hiện hành là bằng chứng triển khai; spec/plan chỉ là ý định. Số phiên bản ghi trong header plan/checklist là lịch sử, không phải tiêu chí. Khi mâu thuẫn: DỪNG trong phạm vi đó, ghi vào docs/open-questions.md + OWNER-INBOX kèm phương án đề xuất; không tự đổi thiết kế.

3. AUDIT REPO (chỉ đọc + chạy lệnh kiểm):
   - Nếu repo có scripts/audit_project.py hoặc lệnh audit trong AGENTS.md → chạy và lưu kết quả vào docs/reports/onboarding-audit.md.
   - Kiểm các file sau tồn tại ĐÚNG ĐƯỜNG DẪN và chỉ MỘT bản mỗi tên: specs (2), plans P7.0–P7.9 + P8.0–P8.8 (19), checklist docs/acceptance/P*-checklist-nghiem-thu.xlsx (19), docs/gates/GATES-*.md (6), docs/content/Content-reference-project-selection.xlsx.
   - Liệt kê file thiếu, trùng tên, hoặc tham chiếu hỏng.
   - Chạy gate baseline hiện có (lint, typecheck, depcheck, unit, integration, e2e, build) trên develop sạch; ghi lệnh + exit status + số test. Ghi hash baseline hello-tags, motor-interlock, crusher-sequence vào báo cáo.
   - Ghi môi trường: OS, Node, pnpm, Blender (có/không, bản nào), GPU laptop (có/không), rig TIA/PLCSIM (có/không).

4. ĐỒNG BỘ KIT (chỉ file dự án, không động tới tài liệu spec/plan):
   - docs/ROADMAP.md: thêm bảng lộ trình theo M7 spec §15.1 (12 bước), cột trạng thái ban đầu "chưa build" cho mọi phase M7/M8.
   - docs/STATE.md: thêm mục "M7/M8" — spec hiện hành, trạng thái từng phase, danh sách NOT RUN/waiver (rỗng), baseline hash, môi trường (bước 3). KHÔNG ghi bất kỳ cổng nào là "đã ký".
   - docs/PROMPTS.md: thêm prompt khởi động từng phase theo mẫu ở cuối tài liệu bàn giao (xem docs/HANDOFF-VCS-M7-M8.md §6). Mỗi prompt = một phase = một nhánh = một PR.
   - AGENTS.md: thêm mục "M7/M8 — bất biến" gồm đúng danh sách ở mục 5 dưới đây (chép nguyên, không diễn giải).
   - docs/OWNER-INBOX.md: tạo REQ cho từng việc còn thiếu của anh (rig, Blender host, laptop FPS, header list, giấy phép CAD, người duyệt), mỗi REQ ghi "chặn phase nào".

5. BẤT BIẾN M7/M8 (chép vào AGENTS.md):
   - Twin read-only tuyệt đối: không route ghi tag/lệnh/journal từ twin, preview, gợi ý, builder.
   - Không clamp/gắn/ghi đè im lặng ở phía tiêu thụ; scaling analog tường minh qua converter dùng chung; AF01-like phải bị từ chối.
   - Một nguồn cho mỗi khái niệm: role registry, signal contract, converter, state vocabulary, overlay, governance. Không bản sao.
   - Schema đóng băng chỉ đổi additive có test + migration; cấm vá lặng. Thứ tự đóng băng: contract v1 + registry r1 (P7.0), element v1 (P7.1), template v1 (P7.2).
   - Package thuần: không Date.now/Math.random; thời gian = sim time.
   - Runtime không sinh GLB, không có Blender/AI trong runtime. Element/template là dữ liệu.
   - Dữ liệu: giai đoạn khung chỉ SYNTHETIC có nhãn. Dữ liệu company/customer không vào repo core; không đưa dữ liệu thật vào log/CI/báo cáo.
   - Lệnh PLC/controllerToPlant không bao giờ bị scene/replay/preview ghi; diễn tập là official:false, không ký FAT.
   - Không tự ký cổng, không tự đánh WAIVER, không tự chọn dự án/dữ liệu thật. Cổng do verifier độc lập kiểm, owner ký.
   - "Xong" = đã chạy lệnh có kết quả (lệnh + exit status + số test), trên bản sao sạch. Phần chưa chạy ghi NOT RUN + lý do + ai gỡ được.

6. KẾT THÚC PHIÊN: viết báo cáo vào docs/reports/onboarding-report.md gồm: (a) điểm audit/thiếu sót, (b) file đã tạo/sửa, (c) quyết định cần anh, (d) việc anh phải làm ngoài repo, (e) đề xuất nhánh và thứ tự phase đầu tiên. Commit trên nhánh chore/onboarding-m7-m8, mở PR, DỪNG.
~~~~

---

## 4. PROMPT 2 — Khởi động build bước 1: P7.0

Chỉ dán **sau khi** anh đã đọc báo cáo onboarding và xử lý các mục Blocker. (P7.1 ∥ P8.0 ở bước 2 là prompt riêng — dùng mẫu §6.)

~~~~text
Bạn đang làm dự án VCS (M7/M8). Đã onboarding xong (docs/reports/onboarding-report.md). Quy tắc làm việc: AGENTS.md §9 + mục "M7/M8 — bất biến".

PHASE: P7.0 — Hợp đồng Role/Signal (signal-contract v1 + role registry r1).
NHÁNH: m7/p7.0-contract-registry (từ develop). Một phase = một nhánh = một PR.
NGUỒN SỰ THẬT: docs/plans/P7.0.md (rev 3) — đọc TRỌN. Spec: docs/specs/M7-3d-library-templates-spec.md v1.5 §2, §5, Phụ lục A, Phụ lục B. Checklist: docs/acceptance/P7.0-checklist-nghiem-thu.xlsx (36 dòng bắt buộc) — dùng làm danh sách việc, mỗi dòng phải có bằng chứng.

ĐIỀU KIỆN VÀO: đã đạt (develop xanh, baseline hash ghi trong STATE). Nếu một điều kiện vào trong plan không đạt → DỪNG, ghi OWNER-INBOX.

THỰC HIỆN: theo đúng thứ tự Phase A→F trong P7.0 §8. Cụ thể:
- A: kiểm kê canonical (Tag, quality, equipment, twin, pack, role/mapping, scaling) → báo cáo; chạy gate baseline.
- B–E: registry + schema tĩnh, conversion thuần (tương đương adapter M2, không thuật toán làm tròn mới), state profile thuần, tương thích dự án M6 mẫu. Viết bảng tính tay/golden TRƯỚC code cho conversion và state profile (commit sớm hơn code).
- F: docs, mã SIG-, full gate, bằng chứng.
- Lỗi/diagnostic mới: kiểm namespace trước khi đặt mã (không trùng TWN-, PCK-, PL-, PRJ-).

RÀNG BUỘC CỨNG: không dùng enum quality thứ hai; "forced" KHÔNG là quality; không invert ở binding; không thêm role ngoài core; không đổi hash baseline M6; không đóng băng element/slot/template (chỉ contract + registry); không claim G7.0 / GPU / GLB.

HOÀN THÀNH KHI: mọi dòng Bắt buộc của checklist P7.0 có bằng chứng (hoặc NOT RUN có lý do); full gate xanh trên bản sao sạch; docs/reports/P7.0-result.md ghi: lệnh + exit status + số test, giới hạn, danh sách CHƯA CHẠY, quyết định đã áp dụng, OQ mới. KHÔNG điền cột Kết quả "PASS" thay verifier — ghi "agent-evidence: <đường dẫn log>" vào cột Ghi chú.

NẾU GẶP MÂU THUẪN spec ↔ code ↔ plan: dừng phần đó, ghi docs/open-questions.md + OWNER-INBOX (phương án đề xuất), tiếp tục phần không bị chặn. Cuối: commit, PR, DỪNG và chờ review. Không bắt đầu P7.1.
~~~~

---

## 5. PROMPT 3 — "Tiếp tục" (dùng cho mọi phiên sau)

~~~~text
Tiếp tục dự án VCS M7/M8.

1. Đọc docs/STATE.md, docs/OWNER-INBOX.md (phần đã trả lời), docs/ROADMAP.md. Chọn phase kế tiếp theo trạng thái ROADMAP + phụ thuộc M7 spec §15.1. Nếu có REQ của anh đã trả lời và đang chặn phase → áp dụng trước.
2. Chỉ làm MỘT phase (hoặc sub-phase a/b/c theo plan) một lần: nhánh m<7|8>/p<x.y><sub>-<slug>. Đọc plan của phase (trọn) + checklist + mục spec nêu ở header plan.
3. Quy tắc: AGENTS.md §9 + "M7/M8 — bất biến". Golden/bảng tính tay commit TRƯỚC code. Một việc = một commit có test.
4. Trước khi code: kiểm "Điều kiện vào" của plan. Thiếu → dừng, ghi OWNER-INBOX.
5. Cuối phiên: chạy full gate trên bản sao sạch; ghi docs/reports/P<x.y>-result.md (lệnh, exit, số test, CHƯA CHẠY, OQ); cập nhật STATE.md (trạng thái phase, NOT RUN, OQ), ROADMAP.md. Không đổi trạng thái cổng; không ký; không WAIVER.
6. Nếu cần dữ liệu/phần cứng/quyết định của anh: tạo [REQ-<phase>-<nn>] (loại: DUYỆT | WAIVER | DỮ LIỆU | PHẦN CỨNG | QUYẾT ĐỊNH) rồi làm tiếp phần không bị chặn.
7. DỪNG khi: (a) hoàn thành phase theo checklist, (b) gặp mâu thuẫn spec/plan/code, (c) cần dữ liệu thật, (d) sắp chạm schema đóng băng. Báo cáo ngắn: phase, đã xong, còn thiếu, REQ mới, đề xuất phase kế.
~~~~

---

## 6. Mẫu prompt theo phase + thứ tự build

### 6.1 Mẫu (điền biến)
~~~~text
PHASE: {PHASE} — {TÊN}. NHÁNH: {NHÁNH} (từ develop; một phase = một nhánh = một PR).
ĐỌC TRỌN: docs/plans/{PLAN}.md. SPEC: {SPEC_MỤC}. CHECKLIST: docs/acceptance/{CHECKLIST} ({SỐ_DÒNG} dòng).
ĐIỀU KIỆN VÀO: {ĐIỀU_KIỆN}. Thiếu → dừng, ghi OWNER-INBOX.
RÀNG BUỘC RIÊNG: {RÀNG_BUỘC}.
HOÀN THÀNH KHI: mọi dòng Bắt buộc có bằng chứng (hoặc NOT RUN + lý do); full gate xanh; docs/reports/{PHASE}-result.md; không ký, không WAIVER, không claim cổng {CỔNG}.
Quy tắc chung: AGENTS.md §9 + "M7/M8 — bất biến"; golden commit trước code; mâu thuẫn → dừng + OQ + OWNER-INBOX.
~~~~

### 6.2 Thứ tự build và biến (theo M7 §15.1 — tuần tự; ∥ chỉ khi không chạm cùng file/schema đóng băng, ưu tiên M7)

| Bước | Phase / nhánh | Plan | Checklist | Điều kiện vào (ngoài phase trước) | Ràng buộc riêng | Cổng sau |
|---|---|---|---|---|---|---|
| 1 | **P7.0** `m7/p7.0-contract-registry` | P7.0 rev3 | P7.0 | develop xanh | Không đóng băng element/template | — |
| 2 | **P7.1** `m7/p7.1-element-pipeline` | P7.1 | P7.1 | P7.0 merge | Blender 4.5.14 ghim; element v1 đóng băng cuối; FPS GPU thật hoặc NOT RUN | **G7.0** |
| 2 | **P8.0a/b** `m8/p8.0a-primitives`, `m8/p8.0b-sensors`; **P8.0c** spike | P8.0 | P8.0 | P7.0 merge | Kiểm kê M2 trước; hash baseline không đổi (PD8-2); P8.0c cần rig V21 | **G8.0a** |
| 3 | **P7.2a/b/c** | P7.2 | P7.2 | P7.0, P7.1 | Đóng băng template v1 cuối P7.2c; FX-1 trọn vòng, FX-2…4 mức schema | — |
| 4 | **P7.3a/b/c** | P7.3 | P7.3 | P7.2 | Chắc-sai = 0; P7.3c không chặn | **G7.1** |
| 4 | **P8.1a/b/c** | P8.1 | P8.1 | G8.0a ký; P7.2 merge | Không model M2 mới | **G8.0** |
| 5 | **P8.2a/b/c → P8.3a/b/c** | P8.2, P8.3 | P8.2, P8.3 | G8.0 ký; overlay ổn định | Bảng đối chiếu khối P8.3 §7.1 chờ owner ký trước P8.3c | **G8.1** |
| 6 | **P8.4a** | P8.4 | P8.4 (sheet a) | G8.1 ký | `rehearsal` không ký được | **G8.2** |
| 7 | **P7.4a/b/c → P7.5a/b/c** | P7.4, P7.5 | P7.4, P7.5 | G7.1 ký | Element v1.1 additive; alarm không bị che | **G7.2** |
| 7+ | **P8.4b** | P8.4 | P8.4 (sheet b) | G7.2 ký | — | (thuộc G8) |
| 8 | **P7.6a/b/c**, **P8.7a/b** | P7.6, P8.7 | P7.6, P8.7 | P7.1, P7.4; P8.7: P8.3, P8.4a | Không sửa lõi packs để chứa M8 | — |
| 9 | **P7.7a/b/c** | P7.7 | P7.7 | **Owner đã duyệt bảng giấy phép CAD** | Chuyển đổi native ngoài runtime, offline | — |
| 9 | **P8.5a** (b/c cần X-015); **P8.6a/b** (c cần X-010) | P8.5, P8.6 | P8.5, P8.6 | P8.4a (P8.5a); P8.3 (P8.6) | Không dữ liệu khách chưa ẩn danh | — |
| 10 | **P7.8a/b/c** | P7.8 | P7.8 | P7.2–P7.6 | R1/R2 từ tag `p7.8-baseline`; không viết model quá trình mới | **G7.3** |
| 10 | **P8.8a/b/c** | P8.8 | P8.8 | P8.4, P8.7 | Tình huống chính laptop + LAN offline | **G8.3** |
| 11 | P7.C0 ∥ P7.C1 | **chưa có plan** | — | G7.1 + G8.2 | **Agent KHÔNG tự viết plan Content; dừng, hỏi anh** | G-C0, G-C1 |
| 12 | **P7.9a/b/c** | P7.9 rev2 | P7.9 | G7.3; P8.3; P8.7 | Fixture FX-1I/FX-1P/FX-4P có canary commit trước code nguồn A | **G7.4** |

Điền biến: `{CỔNG}` = cổng cột cuối; `{SPEC_MỤC}` = các § nêu trong header plan (nhưng theo spec hiện hành).

### 6.3 Quy tắc phối hợp
- **Không chạy ∥** nếu hai phase cùng chạm file/schema; M7 đi trước.
- **Cổng do verifier kiểm** (prompt riêng — dùng `docs/gates/*.md`, vai trò khác agent build). Agent build **không** bắt đầu phase sau khi cổng chưa được ký, trừ khi ROADMAP ghi rõ phase tiếp được phép bắt đầu trước cổng (ví dụ P7.1 ∥ P8.0).
- Sub-phase a/b/c: một nhánh/PR mỗi sub-phase, tuần tự.

---

## 7. Điều agent build KHÔNG được làm (tóm tắt)

1. Ký cổng, đánh WAIVER, hoặc điền kết quả thay verifier.
2. Viết/đổi spec, plan, checklist, hồ sơ cổng, hoặc tự viết plan P7.C*/P7.10.
3. Dùng dữ liệu dự án thật, hoặc dự án M0–M6 làm nguồn/fixture cho Content/Template Builder.
4. Đổi schema đã đóng băng không additive; vá schema lặng.
5. Thêm đường ghi vào twin/preview/gợi ý/builder; ghi lệnh PLC từ scene/replay.
6. Sinh GLB hoặc chạy Blender/AI ở runtime.
7. Tạo model plant/process mới trong M7; viết injector/model ngoài cơ chế M8 §6 (thiếu → hàng đợi `m8.*` hoặc OQ).
8. Tuyên bố cổng đã đạt, hay "khả thi native", hay template công ty.

## 8. Mẫu báo cáo phiên (agent điền cuối mỗi phiên)

~~~~text
Phase/nhánh: … | HEAD: <sha> | Bản sao sạch: có/không | Môi trường: …
Đã xong (theo dòng checklist): …
Chưa xong / NOT RUN (lý do, ai gỡ): …
Lệnh đã chạy (lệnh — exit — số test): …
Quyết định đã áp dụng (PD/DG/K nào): …
Mâu thuẫn/OQ mới: …
REQ gửi anh: …
Đề xuất phiên kế: …
~~~~
