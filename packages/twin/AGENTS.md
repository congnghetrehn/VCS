# `@vcs/twin` (M6.6, P6.6.1)

- 3D twin nền read-only lõi thuần (docs/specs/M6-webapp-spec.md/§12,
  plan docs/plans/P6.6.1.md, skill docs/skills/SKILL-3d-twin.md):
  GLB validator ngân sách cứng `TWN-E002/E003/E004`, twin.yaml strict
  `TWN-E001`, binding resolution/Problems `TWN-E005/W002`, lọc vai
  node/ghi chú internal, trạng thái node/instancing plan/quality/
  fallback thuần, validator nội dung pack tiêm từ host vào
  `@vcs/packs` (cùng mẫu process/SVG sanitizer).
- Chỉ import `schemas` (depcheck rule `twin-deps`, spec §3.1:
  `twin → schemas, expr` — expr chưa cần ở nền read-only). Không
  three.js trong lõi (renderer ở apps/web chunk lazy), không I/O,
  không wall-clock/Math.random (lint tất định F12): host
  server/CLI đọc/ghi file, audit, quyền.
- Read-only tuyệt đối: không hàm ghi tag/lệnh/journal trong lõi;
  click mở faceplate là cơ chế HMI hiện có ở web. Chưa mô hình thật
  X-011/PKI: fixture synthetic ghi rõ, `TWN-W001` không bằng chứng FAT.
