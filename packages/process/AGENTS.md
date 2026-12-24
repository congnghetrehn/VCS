# `@vcs/process` (M6.5, P6.5.2)

- Process Model Kit + Equipment Model DSL lõi (docs/specs/M6-webapp-spec.md/§11.1,
  plan docs/plans/P6.5.2.md, skill docs/skills/SKILL-process-modeling.md):
  đồ thị khối tất định đủ catalog process-kit (23 khối), vòng đại số
  `PRC-E010`, đơn vị `PRC-E011`, seed theo (seed, blockId), snapshot JSON;
  DSL thiết bị data thuần + golden timeline/hash; validator nội dung pack
  tiêm từ host vào `@vcs/packs` (cùng mẫu SVG sanitizer).
- Chỉ import `schemas` + `expr` (depcheck rule `process-deps`, spec §3.1).
  Không I/O, không wall-clock/Math.random (lint tất định F12): host
  server/CLI đọc/ghi file, audit, quyền.
- Chưa `modelApproved` (`PRC-W001`): kết quả không là bằng chứng
  FAT/training official; chưa nối vào vòng sim chính/links ghi thiết bị.
