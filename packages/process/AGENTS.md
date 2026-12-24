# `@vcs/process` (M6.5, P6.5.2–P6.5.3)

- Process Model Kit + Equipment Model DSL lõi (docs/specs/M6-webapp-spec.md/§11.1,
  plan docs/plans/P6.5.2.md, skill docs/skills/SKILL-process-modeling.md):
  đồ thị khối tất định đủ catalog process-kit (23 khối), vòng đại số
  `PRC-E010`, đơn vị `PRC-E011`, seed theo (seed, blockId), snapshot JSON;
  DSL thiết bị data thuần + golden timeline/hash; validator nội dung pack
  tiêm từ host vào `@vcs/packs` (cùng mẫu SVG sanitizer).
- P6.5.3 (plan docs/plans/P6.5.3.md): `layout` canvas chỉ hiển thị
  (compile kiểm id/tọa độ, engine không đọc); shadow read-only lõi thuần
  (`validateShadowBindings` catalog tiêm, alarm hysteresis — không tham
  chiếu ghi nào, links chỉ gợi ý `PRC-E012`); historian CSV strict +
  replay/RMSE + xuất chống injection/escape (`PRC-E013`).
- Chỉ import `schemas` + `expr` (depcheck rule `process-deps`, spec §3.1).
  Không I/O, không wall-clock/Math.random (lint tất định F12): host
  server/CLI đọc/ghi file, audit, quyền, chạy shadow cạnh sim.
- Chưa `modelApproved` (`PRC-W001`): kết quả process/shadow/historian
  không là bằng chứng FAT/training official; shadow không ghi ngược
  thiết bị/tag/journal, links ghi thật chưa có.
