# `@vcs/store` (M6, P6.0.2)

- RunStore (SQLite per project tại `<project>/.vcs/vcs.db`) + ArtifactStore
  (content-addressed sha256 tại `.vcs/artifacts/`) — kết quả/bằng chứng ở
  DB+artifact, định nghĩa ở file/git (docs/AMENDMENTS.md/F3, F-D2).
  Chỉ import `schemas` (ép bằng dependency-cruiser, rule `store-deps`).
- **Native sau một file:** chỉ `src/driver.ts` import `better-sqlite3`
  (13.2.0 exact-pin, Q1 docs/STATE.md/§43); phần còn lại nói chuyện qua
  interface `SqlDriver`. Đổi driver = sửa một file.
- **Bất biến chỉ-thêm** (AGENTS.md/§4 M6): `fat_results`, `signatures`,
  `audit_log`, `punch_history`, `alarms_history` (v8 P6.4.1), `operator_actions` (v9 P6.4.3 — UPDATE chặn tuyệt đối, DELETE chỉ permit một lần + audit cùng transaction), `history_samples`/`history_epochs` (v10 P6.4.4 — lịch sử trend theo epoch, UPDATE chặn tuyệt đối, DELETE mẫu chỉ permit + audit, epoch không xóa), `training_sessions`/`training_events` (v11 P6.4.6 — phiên đóng một lần running→finished/aborted, đóng dấu official/modelApproved/scenario không sửa, sự kiện không UPDATE/thêm sau đóng, DELETE chỉ permit engineer + lý do + audit), `training_commands`/`training_checkpoints`/`training_comments`/`training_debriefs`/`training_session_origins` (v12 P6.4.7 — lệnh instructor/checkpoint/nhận xét/debrief/origin nhánh append-only, khử trùng commandId, DELETE chỉ permit engineer + lý do + audit), `fat_deviations` (duyệt một lần), `fat_witness_confirmations` (v6 P6.3.8,
  rút = supersedes) + phiên signed/closed bất biến trigger v6,
  snapshot `fat_sessions`, xóa `fat_sessions`/`punch_items` cấm bằng trigger (v5 P6.3.7);
  `baselines` cấm sửa/xóa khi `locked=1`, khóa 0→1 đúng một lần không
  đổi cột khác cùng UPDATE. Repo không có update/delete các bảng này;
  sửa = insert `supersedes_id`, đọc hiện hành = bản không bị supersede.
- Migration forward-only, checksum + backup `.vcs/backup/` trước nâng;
  checksum lệch/DB mới hơn code → `STO-E001` dừng ồn ào, không tự sửa.
- Wall time được phép cho metadata (docs/AMENDMENTS.md/F12 — store không
  nằm trong CORE_FILES của lint tất định); không dùng wall time cho
  logic mô phỏng/chấm điểm.
- Đổi schema DB/migration là **tầng C** (docs/AUTONOMY.md mục 2.10).
