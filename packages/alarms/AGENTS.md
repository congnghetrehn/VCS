# `@vcs/alarms` (M6.4, P6.4.1)

- Alarm engine lõi thuần (docs/specs/M6-webapp-spec.md/§10.2, plan
  docs/plans/P6.4.1.md): FSM normal/active-unack/active-ack/
  cleared-unack, deadband, on/offDelay, suppressWhen, shelving có hạn,
  ack required|none — tất định theo sim time, là `SimComponent` pha
  `gateways`. Gợi ý từ tag/C&E chỉ là preview, không tự ghi file.
- Chỉ import `schemas`, `kernel`, `expr` (depcheck rule `alarms-deps`);
  nằm trong CORE_FILES lint tất định (cấm wall clock/ngẫu nhiên).
  Đọc/ghi tag, ghi lịch sử DB và audit là việc của host (server).
