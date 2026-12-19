# ADR-0015: Kiến trúc server M6 — workspace nhiều dự án, SQLite RunStore/ArtifactStore, WS v2, roles-lite

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — chủ sản phẩm duyệt 2026-12-19 (docs/OWNER-INBOX.md/D-020)
- **Ngày:** 2026-12-19
- **Người quyết định:** anh Tiến (chủ sản phẩm)
- **Người đề xuất:** AI (pha hợp nhất docs M6, nhánh `chore/docs-m6-merge`)
- **Liên quan:** docs/specs/M6-webapp-spec.md/§2, §3, §4, §20; docs/AMENDMENTS.md/F1–F3, F8–F9, F12; AGENTS.md/§4 (bất biến M6); docs/AUTONOMY.md mục 2.10; ADR roadmap docs/adr/0014-roadmap-m6-m10.md

## Bối cảnh

Server M0–M5 phục vụ một dự án, kết quả test nằm ở file `reports/`, WS protocol v1 không có topics/roles. M6 cần: mở/chuyển nhiều dự án không khởi động lại, kết quả FAT/bằng chứng bất biến truy vấn được, tác vụ dài có tiến độ/hủy, và vai trò witness/trainee qua LAN. Đây là thay đổi kiến trúc lõi (tầng C) nên ghi ADR riêng, tách khỏi ADR roadmap.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **Workspace nhiều dự án + SQLite per project + ArtifactStore content-addressed + WS v2 + roles-lite 4 vai** (spec M6 §3) | Kết quả/bằng chứng truy vấn + chỉ-thêm được; định nghĩa vẫn ở file/git; một tiến trình, local-first giữ nguyên | Schema DB/migration là bề mặt mới phải giữ tương thích; thêm package `store`/`fat`/… | Migration sai làm hỏng bằng chứng FAT — giảm bằng migration đánh phiên bản + test bất biến + tầng C khi đổi schema |
| B. Giữ một dự án/tiến trình, kết quả ở file như M3 | Không đổi kiến trúc | Không có truy vấn lịch sử/baseline/punch đáng tin; file sửa tay được → bằng chứng FAT yếu | Sai im lặng ở bằng chứng nghiệm thu |
| C. DB server ngoài (Postgres) + xác thực doanh nghiệp | Mạnh cho multi-user | Trái local-first/on-prem; vận hành nặng cho hiện trường | Ngoài phạm vi M6 (docs/specs/M6-webapp-spec.md/§1.4) |

## Quyết định

1. **Workspace nhiều dự án:** `WorkspaceService` + `ProjectSession` (một dự án đang mở mỗi tiến trình); `vcs serve <workspace|projectDir>` (docs/AMENDMENTS.md/F1).
2. **Lưu trữ:** **RunStore (SQLite per project)** + **ArtifactStore** (content-addressed theo sha256) + JobService + FileService (etag) + EventBus (docs/AMENDMENTS.md/F3). **Định nghĩa ở file/git; kết quả/bằng chứng ở DB + artifact trong `.vcs/` (gitignore)**, xuất qua gói FAT/gói dự án có hash kiểm được.
3. **WS protocol v2:** topics, `seq`, `resync`, `hello` đàm phán vai trò; v1 giữ một bản rồi bỏ (docs/AMENDMENTS.md/F2). REST `/api/v1/*` cho CRUD/tải tệp/báo cáo.
4. **Roles-lite 4 vai:** `engineer`/`witness`/`instructor`/`trainee` (bảng quyền docs/specs/M6-webapp-spec.md/§3.4); chi tiết token/LAN theo mặc định tầng B docs/OWNER-INBOX.md/D-016, HTTPS theo docs/OWNER-INBOX.md/D-007.
5. **Bất biến FAT:** kết quả FAT, chữ ký, baseline đã khóa, audit log **chỉ-thêm** — không sửa/xóa (AGENTS.md/§4, docs/AMENDMENTS.md/F8). Alarm/chấm điểm/mô hình quá trình dùng **sim time**, không wall clock.
6. **Điểm cắm:** module registry (UI) + vendor registry (hãng PLC) để M7–M10+ gắn vào không sửa khung; UI trung lập hãng.

## Hệ quả

- Đổi schema DB/migration, bất biến FAT, quyền vai trò, định dạng gói FAT/pack từ nay là **tầng C** (docs/AUTONOMY.md mục 2.10).
- Package mới (`analysis`, `fat`, `process`, `training`, `alarms`, `packs`, `twin`, `store`, `report`) tạo dần theo prompt P6.x; lint tất định docs/AMENDMENTS.md/F12 áp khi tạo từng package, không tạo package rỗng trước.
- Chưa quyết (mặc định spec tầng B, duyệt sau): token/LAN (docs/OWNER-INBOX.md/D-016), PDF/Playwright (docs/OWNER-INBOX.md/D-017), punch/deviation/waiver (docs/OWNER-INBOX.md/D-018), logo/bảng màu (docs/OWNER-INBOX.md/D-019), chấm điểm/`modelApproved` (docs/OWNER-INBOX.md/D-021).
