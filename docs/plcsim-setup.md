# PLCSIM setup (rig V21) — bản ghi đo thật cho P5.4

## Mục lục

- [Rig V21 (đã đo thật 2026-12-10)](#rig-v21-đã-đo-thật-2026-12-10)
- [Nhóm quyền (X-006 mục 2)](#nhóm-quyền-x-006-mục-2)
- [Mạng và IP instance](#mạng-và-ip-instance)
- [Còn chờ](#còn-chờ)

> Bản ghi các sự thật đã đo trên máy thật, dùng cho P5.4 (backend PlcSim
> V8 + live) và checklist T3. Không phải checklist P5.4 — checklist đó
> viết ở P5.4. Nguồn: docs/OWNER-INBOX.md/X-006,
> docs/test/T-002-test-guide.md/§11.6.

## Rig V21 (đã đo thật 2026-12-10)

- TIA Portal V21.0 (bản gốc, 21.0.0.0); S7-PLCSIM Advanced V8.0 Update 1;
  giấy phép mua riêng (docs/open-questions.md/OQ-421 ĐÃ ĐÓNG).
- Instance `VCS_2` (ID=0, CPUType CPU1511); project `VCS_S2_Hello` (tạo
  mới trên V21, không migrate từ V19); firmware CPU 1511-1 PN V4.1.
- Thư mục API có đủ 3.0–8.0, gồm 6.0 + 8.0 (docs/open-questions.md/OQ-422
  ĐÃ ĐÓNG 2026-12-10 — ĐÁP ÁN: CÓ, client API 6.0 chạy đủ trên runtime
  V8.0).

## Nhóm quyền (X-006 mục 2)

- Tài khoản của anh đã vào nhóm `PlcSimUsers` và
  `Siemens TIA Openness` (xác nhận 2026-12-10).

## Mạng và IP instance

- Card Siemens PLCSIM Virtual Ethernet Adapter: enable.
- IP instance `VCS_2`: 192.168.0.1 (trùng IP instance V19 `VCS_S2` trên
  rig cũ).

## Còn chờ

- Đường dẫn repo clone trên máy mới (X-006 mục 3): ✅ `F:\Coding\vcs` (xác nhận 2026-12-10, nhánh `develop`).
- Chạy thử Bridge Agent trên máy mới (X-006 mục 4): thử ở T3, sau khi P5.4 xong.
- E8 remote: local — chưa thử remote; E9: không áp dụng (rig mới,
  cách (a)).
