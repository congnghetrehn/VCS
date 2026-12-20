# Chạy test VCS

## 2026-12-20 22:08 +07 — anh Tiến
chạy test VCS:
a muốn chạy xem bản webapp mới nhất. em cho anh hướng dẫn.

## 2026-12-20 22:08 +07 — Charmy_03
Bản mới nhất đã merge là `develop` `37a9da8` (PR #165, P6.2.2 PID_SIM); P6.2.3 đang triển khai ở chat M6, chưa merge nên watch/scope chưa có trong bản này. ĐÃ CHẠY kiểm chứng trên VM: serve `examples/crusher-sequence`, trang chủ + API workspace trả 200, banner đúng. Hướng dẫn PowerShell cho máy có Node 22 + pnpm 10 + internet: clone riêng `C:\vcs-test`, checkout/pull develop, `pnpm install --frozen-lockfile`, `pnpm --filter @vcs/web build`, `pnpm vcs serve examples/crusher-sequence --open`, mở http://127.0.0.1:4170; xem PID_SIM thì Ctrl+C rồi serve `examples/pid-loop`. Lưu ý rig offline/không pnpm không chạy bộ lệnh này, cần kit offline riêng; artifact vcs-webapp là snapshot cũ 16/12, không dùng để đánh giá bản mới.
