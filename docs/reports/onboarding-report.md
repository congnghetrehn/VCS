# Báo cáo onboarding M7/M8 — 2027-01-01

## Mục lục

- [Tóm tắt](#tóm-tắt)
- [a. Điểm audit và thiếu sót](#a-điểm-audit-và-thiếu-sót)
- [b. File đã tạo/sửa](#b-file-đã-tạosửa)
- [c. Quyết định cần anh Tiến](#c-quyết-định-cần-anh-tiến)
- [d. Việc anh Tiến làm ngoài repo](#d-việc-anh-tiến-làm-ngoài-repo)
- [e. Đề xuất nhánh và thứ tự phase đầu tiên](#e-đề-xuất-nhánh-và-thứ-tự-phase-đầu-tiên)
- [Bằng chứng đã chạy](#bằng-chứng-đã-chạy)

## Tóm tắt

Phiên onboarding + audit trên nhánh `chore/onboarding-m7-m8` (tip gốc `12ded0db`), develop `5caa35d3`. Đã đọc đúng thứ tự tài liệu, audit tồn kho/tham chiếu, chạy gate baseline develop bản sao sạch + hash, đồng bộ kit. Không code sản phẩm, không nhánh phase, không sửa spec/plan/checklist, không cổng nào ký, mọi phase M7/M8 chưa build. Chi tiết audit: docs/reports/onboarding-audit.md; trạng thái ghi docs/STATE.md/§104.

## a. Điểm audit và thiếu sót

1. **Hai lệch đường dẫn thật** (docs/open-questions.md/OQ-715): spec M8 ở `docs/specs/M8-rehearsal-spec.md.md` thay vì `docs/specs/M8-rehearsal-spec.md`; bảng Content ở `docs/contents/...` thay vì `docs/content/...`. Sáu nhắc spec M8 + hai nhắc docs/content/ trong HANDOFF/spec/plan hiện trỏ vào đường dẫn không tồn tại.
2. **Còn lại đủ:** plans P7.0–P7.9 + P8.0–P8.8 = 19/19, checklist xlsx 19/19, gates 6/6, không trùng basename toàn repo. Header khớp kỳ vọng: M7 v1.5, M8 v1.3, P7.0 rev3.
3. **Script audit không chạy được:** `python3 scripts/audit_project.py .` exit 1 thiếu `references/catalog.json`; delta G7 mà HANDOFF nói đi kèm không có trong repo (docs/open-questions.md/OQ-716).
4. **Tham chiếu:** 1 anchor mục lục hỏng thật (Phụ lục B spec M7); 17 đường dẫn tương lai có chủ ý (báo cáo/coverage/runbook sinh khi tới phase) không tính lỗi; 4 viết tắt mơ hồ.
5. **Lỗi thời/mâu thuẫn nhẹ:** ROADMAP/PROMPTS/AGENTS ở HEAD chưa có M7/M8 (đã đồng bộ phiên này); spec M7 nói cổng còn lại chưa viết nhưng đã có 6 file gates; phiên bản chéo trong header cũ (lịch sử, spec hiện hành thắng); plan ghi sẵn sàng trong khi spec ghi chưa duyệt triển khai — sẵn sàng không phải đã duyệt.
6. **Gate baseline develop sạch:** xanh về nội dung; unit 7584 passed/1 timeout flake/2 skipped và e2e 117 passed/3 timeout flake/1 skipped, rerun riêng cả hai chỗ đỏ đều xanh (bảng đầy đủ docs/reports/onboarding-audit.md/§6). Hash baseline khớp 3/3.

## b. File đã tạo/sửa

- `AGENTS.md` — thêm §14 "M7/M8 — bất biến" chép nguyên 10 gạch.
- `docs/ROADMAP.md` — cập nhật hàng M6 đã ký, M7/M8 spec hiện hành; thêm bảng lộ trình 12 bước trạng thái chưa build.
- `docs/PROMPTS.md` — thêm §9 prompt khởi động từng phase theo mẫu docs/HANDOFF-VCS-M7-M8.md/§6.
- `docs/STATE.md` — thêm §104 M7/M8 (spec, trạng thái phase, NOT RUN/waiver rỗng, hash, môi trường; không cổng đã ký).
- `docs/OWNER-INBOX.md` — tóm tắt §0 + §8 REQ-ONBOARDING-01…08.
- `docs/open-questions.md` — OQ-715 (lệch đường dẫn), OQ-716 (catalog audit + delta G7 + lỗi thời).
- `docs/reports/onboarding-audit.md`, `docs/reports/onboarding-report.md` — mới.
- Không sửa spec/plan/checklist/gates; không code sản phẩm.

## c. Quyết định cần anh Tiến

1. REQ-ONBOARDING-07: đổi tên 2 file lệch đường dẫn về dạng kỳ vọng (đề xuất A, git mv không đổi nội dung, trước P7.0) hay giữ tên và sửa tham chiếu.
2. REQ-ONBOARDING-08: cấp `references/catalog.json` + delta G7, hay xác nhận bỏ khỏi kit.
3. REQ-ONBOARDING-06: người duyệt theo họ thiết bị (mặc định anh).
4. REQ-ONBOARDING-05: duyệt bảng giấy phép CAD trước P7.7 (chưa chặn phase đầu).
5. Duyệt báo cáo onboarding này + merge PR, rồi duyệt khởi động P7.0 (spec M7 ghi chưa duyệt triển khai phase nào ngoài P7.0; P7.0 cần anh gật đầu mới bắt đầu).

## d. Việc anh Tiến làm ngoài repo

- REQ-ONBOARDING-01: rig TIA V21 + PLCSIM Advanced V8.0 Upd1 cho spike D8 (chặn P8.0c/G8.0a) hoặc waiver.
- REQ-ONBOARDING-02: Blender host 4.5.14 LTS cho rebuild element (chặn P7.1/G7.0) — VM hiện có bản headless 4.5.14, anh xác nhận dùng VM làm host hay máy riêng.
- REQ-ONBOARDING-03: laptop GPU tích hợp đo FPS (chặn P7.1/G7.0) hoặc waiver.
- REQ-ONBOARDING-04: header-only consumer/equipment/IO/instrument list thật ẩn danh (chặn profile thật P7.3).
- Dữ liệu phase sau khi tới lượt: X-015 WinCC Unified (P8.5b/c), X-010 historian (P8.6c), dự án tham chiếu Content (P7.C0/P7.C1) — chưa cần bây giờ.

## e. Đề xuất nhánh và thứ tự phase đầu tiên

1. Merge PR onboarding này vào develop sau khi anh duyệt; xử lý REQ-ONBOARDING-07 (đổi tên file) trong commit docs riêng nếu chọn A.
2. Bước 1: **P7.0** nhánh `m7/p7.0-contract-registry` từ develop — contract v1 + registry r1 đóng băng, không đóng băng element/template, checklist P7.0 36 dòng.
3. Bước 2 song song sau P7.0 merge: **P7.1** `m7/p7.1-element-pipeline` ∥ **P8.0a/b** `m8/p8.0a-primitives`, `m8/p8.0b-sensors` (P8.0c spike khi có rig), cổng G7.0 + G8.0a do verifier độc lập kiểm, anh ký.
4. Mỗi phase một nhánh một PR theo docs/PROMPTS.md/§9; không chạy song song khi chạm cùng file/schema đóng băng, ưu tiên M7.

## Bằng chứng đã chạy

- ĐÃ CHẠY: kiểm kê `git ls-files` + quét tham chiếu 30 file; `python3 scripts/audit_project.py .` exit 1 (thiếu catalog); gate baseline develop `5caa35d3` bản sao sạch — install/build/lint/typecheck/depcheck/integration exit 0, unit/e2e exit 1 do timeout flake tải và rerun riêng xanh (số đầy đủ docs/reports/onboarding-audit.md/§6); hash 3 project exit 0 khớp baseline 3/3; Blender `--version` 4.5.14 LTS exit 0.
- CHƯA CHẠY: ruột checklist xlsx (chỉ đếm file); FPS GPU laptop (không phần cứng, REQ-ONBOARDING-03); spike rig PLCSIM (REQ-ONBOARDING-01); audit script tự động (thiếu catalog, OQ-716); CI của PR onboarding tại thời điểm viết báo cáo này.
- SUY ĐOÁN: không có kết luận nào dựa suy đoán; hai chỗ đỏ gate kết luận flake dựa rerun riêng xanh, không dựa cảm giác.
