# `@vcs/training` (M6.4, P6.4.6)

- Training engine lõi thuần (docs/specs/M6-webapp-spec.md/§10.5, plan
  docs/plans/P6.4.6.md): chấm điểm response/sequence/avoid/critical
  theo sim time, action map resolve, timeline due — tất định, không
  wall-clock/ngẫu nhiên (CORE_FILES lint).
- Chỉ import `schemas` (depcheck rule `training-deps`). Đọc/ghi file
  YAML, DB append-only, audit và quyền vai là việc của host (server);
  Instructor/trainee/debrief lõi thuần ở `instructor.ts` (P6.4.7:
  redact đáp án trainee, trạng thái timeline từ lệnh, canonical
  checkpoint/debrief, render debrief HTML tất định).
