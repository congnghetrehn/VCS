# ADR-0014: Đánh số lại roadmap — M6 Webapp FAT-first, M7/M8 trống, M9 cooler, M10+ hãng khác

> **Cập nhật 2027-01-02:** phần “M7/M8 trống, không làm” đã superseded. M7 thư viện phần tử 3D + template và M8 fault-injection + rehearsal có spec v1.5/v1.3, đang build (P7.0 đã merge PR #236), chưa cổng G7/G8 nào ký; xem `docs/ROADMAP.md` + `docs/STATE.md` §1. Phần đánh số M6 Webapp FAT-first, M9 cooler, M10+ hãng khác giữ nguyên.

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — chủ sản phẩm duyệt 2026-12-19 (docs/OWNER-INBOX.md/D-020)
- **Ngày:** 2026-12-19
- **Người quyết định:** anh Tiến (chủ sản phẩm)
- **Người đề xuất:** AI (pha hợp nhất docs M6, nhánh `chore/docs-m6-merge`)
- **Liên quan:** docs/ROADMAP.md; docs/AMENDMENTS.md/D7; docs/specs/M6-webapp-spec.md/§1, §18; docs/PRD.md/§13; docs/acceptance/docs-merge-m6.md; ADR kiến trúc docs/adr/0015-m6-server-architecture.md

## Bối cảnh

docs/PRD.md/§13 đánh số cũ: M6 = clinker cooler lite, M7+ = Rockwell/ABB/3D/multi-user/cloud. Thực tế M0–M5 đã ký 6/6 (M5 ký 2026-12-16 với gap ghi rõ), và nhu cầu gần nhất là biến VCS thành webapp dùng trọn vẹn cho virtual commissioning/FAT (spec M6 mới), trước khi làm nội dung cooler hay hãng PLC khác. Kit/spec M6 đến từ `_incoming/` trên `main` commit upload `36dbb05` (30 file, không có trên `develop`); tiền đề trong prompt kit "M0–M5 chưa ký" là sai so với thực tế — không ký lại milestone nào.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **Đánh số lại: M6 Webapp FAT-first, M7/M8 trống, M9 cooler MVP, M10+ hãng khác** | Thứ tự làm khớp giá trị (FAT trước, 3D sau); cooler thành nội dung pack trên nền tổng quát; hãng khác qua vendor registry | docs/PRD.md/§13 và docs/AMENDMENTS.md/D7 phải cập nhật; người đọc cũ dễ nhầm M6 cũ/mới | Nhầm lẫn tài liệu cũ — giảm bằng ghi chú ở docs/PRD.md/§13 + docs/ROADMAP.md là nguồn sự thật |
| B. Giữ đánh số PRD (M6 cooler lite trước) | Không sửa docs cũ | Làm nội dung cooler trên UI/server rời rạc M0–M5; FAT/webapp lùi sau | Nợ nền tảng chồng chất, cooler phải làm lại khi có khung M6 |
| C. Gộp webapp vào M6 cooler | Ít milestone hơn | Phạm vi khổng lồ, không cổng nghiệm thu rõ | Không cắt được theo MoSCoW, rủi ro trễ toàn bộ |

## Quyết định

1. **Roadmap mới (A)** như bảng docs/ROADMAP.md: M6 Webapp hoàn thiện **FAT-first** (M6.0 nền → M6.1 data hub → M6.2 run console → M6.3 Verify & FAT ưu tiên số 1 → M6.4 HMI/alarm/huấn luyện → M6.5 packs/quá trình → M6.6 3D sau FAT → M6.7 tích hợp); **M7/M8 để trống** (PLC training/hỗ trợ lập trình nhanh — không làm, không đoán nội dung, chỉ giữ điểm cắm module/vendor registry); **M9 Clinker cooler MVP** (nội dung pack); **M10+ PLC hãng khác** qua vendor registry, UI trung lập hãng.
2. **Ngoại lệ bắt đầu M6.0:** được bắt đầu M6.0 dù còn việc chờ dữ liệu thật của milestone trước (docs/OWNER-INBOX.md/X-004, docs/OWNER-INBOX.md/X-005, K4/K5 hoãn) vì chúng không chặn nền M6.0.
3. **Ánh xạ ID kit → ID sống:** ID quyết định trong kit `_incoming` (D-006…D-011) trùng ID đã dùng nên đổi thành docs/OWNER-INBOX.md/D-016…D-021 (bảng đầy đủ ở docs/OWNER-INBOX.md/§7 và docs/acceptance/docs-merge-m6.md); X-009…X-012, T-005/T-006 giữ nguyên vì còn trống.
4. **`main` còn `_incoming/`:** commit upload `36dbb05` trên `main` vẫn chứa `_incoming/` (30 file). Pha này không chạm `main`; việc dọn `_incoming` khỏi `main` chờ chủ sản phẩm quyết riêng (không tự sửa lịch sử/merge ngược).

## Hệ quả

- docs/ROADMAP.md là nguồn sự thật đánh số; docs/AMENDMENTS.md/D7 và ghi chú docs/PRD.md/§13 trỏ về đó; nội dung cũ PRD giữ làm lịch sử.
- Prompt tiếp theo là P6.0.1 (audit UI/parity); M7/M8 không có prompt/spec cho tới khi chủ sản phẩm định nghĩa.
- Mọi tham chiếu docs mới dùng ID sống (D-016…D-021); tham chiếu D-006…D-011 trong tài liệu cũ vẫn là nghĩa cũ đã quyết.
