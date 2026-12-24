# Chạy test VCS

## 2026-12-20 22:08 +07 — anh Tiến
chạy test VCS:
a muốn chạy xem bản webapp mới nhất. em cho anh hướng dẫn.

## 2026-12-20 22:08 +07 — Charmy_03
Bản mới nhất đã merge là `develop` `37a9da8` (PR #165, P6.2.2 PID_SIM); P6.2.3 đang triển khai ở chat M6, chưa merge nên watch/scope chưa có trong bản này. ĐÃ CHẠY kiểm chứng trên VM: serve `examples/crusher-sequence`, trang chủ + API workspace trả 200, banner đúng. Hướng dẫn PowerShell cho máy có Node 22 + pnpm 10 + internet: clone riêng `C:\vcs-test`, checkout/pull develop, `pnpm install --frozen-lockfile`, `pnpm --filter @vcs/web build`, `pnpm vcs serve examples/crusher-sequence --open`, mở http://127.0.0.1:4170; xem PID_SIM thì Ctrl+C rồi serve `examples/pid-loop`. Lưu ý rig offline/không pnpm không chạy bộ lệnh này, cần kit offline riêng; artifact vcs-webapp là snapshot cũ 16/12, không dùng để đánh giá bản mới.

## 2026-12-24 10:39 +07 — anh Tiến
Đóng kit offline chạy webapp trên rig cho anh

## 2026-12-24 10:39 +07 — Charmy_03
Đã nhận đóng kit offline từ develop mới nhất đã merge 535e471 (P6.5.2; P6.5.3 đang chạy chưa merge): Node portable v22.14.0 đã kiểm trên rig, web dist + server bundle + examples crusher/pid-loop/hello + workspace trống, launcher .bat double-click, giải nén C:\vcs-webapp-kit. Điểm kiểm kỹ nhất: better-sqlite3 phải là prebuild Windows x64 đúng ABI Node 22, không để sót .node Linux. Kiểm chứng bằng giải nén zip sạch chạy server + curl trang/API trước khi giao; phần node.exe/.node Windows chưa chạy Windows thật sẽ nói rõ khi giao.

## 2026-12-24 10:40 +07 — anh Tiến
cho a thêm cả hướng dẫn để chỉ cần git pull và chạy webapp lại với bản mới nhất nhé

## 2026-12-24 10:40 +07 — Charmy_03
Đã gửi bổ sung vào kit đang đóng: README thêm mục cập nhật trên máy có internet + repo (git checkout develop, git pull --ff-only, pnpm install --frozen-lockfile, pnpm --filter @vcs/web build, pnpm vcs serve examples/crusher-sequence --open; giải thích bỏ build là xem UI cũ im lặng) và file cap-nhat-va-chay.bat copy vào gốc repo clone để double-click tự pull+install+build+serve, dừng báo rõ khi pull lỗi/cây bẩn, không reset/stash thay anh. Rig offline không git pull được, vẫn nhận kit zip mới.

## 2026-12-24 10:49 +07 — Charmy_03 (giao kit)
Kit offline đóng xong: your_files/vcs-webapp-kit-2026-12-24.zip, 78.013.230 byte, SHA-256 0f7d69601552ccc7a1891aee4f81c748e8d21a2e24e4c3c57763a5071f25065e, nguồn develop 535e471 (P6.5.2). Gồm node.exe v22.14.0 bản đã chạy trên rig, web+server+CLI bundle, examples crusher/pid-loop/hello, workspace trống, 3 launcher chay-*.bat, cap-nhat-va-chay.bat cho máy internet+repo, README mục 6 hướng dẫn git pull. better-sqlite3 chỉ giữ prebuild win32-x64 PE32+ (N-API), file .node duy nhất trong zip, 0 symlink. ĐÃ CHẠY: giải nén zip sạch chạy server Node Linux (thêm .node Linux chỉ ở bản kiểm) 3 case crusher/pid-loop/workspace trống, GET / + asset + API workspace/projects 200 đúng, SQLite .vcs tạo, dừng exit 0. CHƯA CHẠY Windows thật (node.exe + .node win32 + .bat/Tee-Object) — lần chạy đầu trên rig là phép kiểm, có thể cần 1 vòng sửa delta. Giới hạn: không sidecar rung .zap21, bind 127.0.0.1:4170, dữ liệu test trong thư mục kit. Chờ anh chạy trên rig báo kết quả/log.
