## 2026-12-23 09:34 +07 — anh Tiến

đọc repo https://github.com/polius/filesync và hướng dẫn a setup để truyền file giữa 2 máy (pc-pc và pc-android)

## 2026-12-23 09:34 +07 — Charmy_03 (em Mi)

Đọc repo và hướng dẫn setup FileSync host trên ndt-laptop qua Docker + Tailscale Serve HTTPS, cách dùng PC-PC/PC-Android, caveat HTTP/RAM, TURN relay chặn private/Tailscale range, phương án domain public, và lựa chọn Taildrop nếu chỉ truyền giữa máy của anh. Chi tiết đầy đủ trong chat; anh chọn A (chuẩn bị kit FileSync cho laptop) hoặc B (chỉ dùng Taildrop).

## 2026-12-23 09:39 +07 — anh Tiến

B: Chỉ dùng Taildrop, hướng dẫn em bật

## 2026-12-23 09:39 +07 — Charmy_03 (em Charmy)

Hướng dẫn bật Taildrop: admin console Settings > General > Send Files; cài/đăng nhập Tailscale Android cùng tài khoản; test laptop→Android trước (desktop offline ban ngày), PC↔PC buổi tối; cách gửi Windows/Android, thư mục nhận Downloads, giới hạn thiết bị cá nhân cùng tài khoản và checklist lỗi thường gặp. Chờ anh bật xong báo kết quả test file nhỏ.

## 2026-12-23 09:50 +07 — anh Tiến

a muốn dùng filesync để send file giữa máy lapto và workstation (ko đc cài tailscale, ko cài pnpm) chứ ko phải android

## 2026-12-23 09:51 +07 — anh Tiến

Đúng hơn là setup để send file giữa 2 máy bất kỳ có kết nối internet

## 2026-12-23 09:51 +07 — Charmy_03 (em Mi)

Chốt lại yêu cầu: FileSync giữa 2 máy bất kỳ có internet, workstation không cài Tailscale/pnpm nên chỉ dùng browser. Hướng dẫn kiến trúc VPS Linux public IP + domain HTTPS (Option B của repo): DNS A record, firewall 80/443 TCP + 3478 TCP/UDP + 50000–50100 UDP, docker-compose-ssl.yml + Caddyfile, kiểm chứng room laptop↔workstation, lưu ý relay bandwidth, instance public không có auth, và vì sao host laptop + Tailscale Funnel không đủ cho cặp khác NAT (Funnel chỉ TCP/HTTPS, không UDP TURN). Lựa chọn thử ngay filesync.app nếu file không nhạy cảm. Chờ anh cho biết đã có VPS/domain chưa.

## 2026-12-23 09:53 +07 — anh Tiến

em tự setup trên ndt-laptop cho anh theo hướng dùng laptop làm vps nhé. Domain là ndt.ap.vn

## 2026-12-23 09:53 +07 — Charmy_03 (em Charmy)

Preflight SSH vcs-runner vào ndt-laptop: Docker chưa cài, WSL chưa cài, cổng 80/443/3478 trống, LAN 192.168.0.87/.88 sau NAT, IP public hiện tại 118.70.15.60, DNS ndt.ap.vn chưa có bản ghi A/CNAME (kiểm qua 8.8.8.8 từ laptop). Chưa setup trực tiếp được vì tài khoản vcs-runner không admin. Đã chuẩn bị kit filesync-laptop-kit-2026-12-23.zip (SHA-256 edc24b7e…b31f7, CHƯA CHẠY Windows thật): WSL2 mirrored + Docker Engine trong WSL + compose SSL chính thức vá coturn external-ip, firewall, scheduled task autostart. Chờ anh: DNS A/DDNS, kiểm tra CGNAT + port-forward router, chạy kit admin; xong assistant kiểm chứng từ ngoài.

## 2026-12-23 10:04 +07 — Charmy_03 (em Mi, chủ động rà soát kit)

Rà lại kit v1 phát hiện lỗi im lặng: lệnh `docker compose -f docker-compose-ssl.yml` khiến Compose không tự nạp `docker-compose.override.yml`, bản vá coturn external-ip bị bỏ qua. Đã đóng kit v2 (SHA-256 ec34b021…d487) sửa: liệt kê cả hai file -f + tự kiểm compose config, boot command wsl.conf thay sudo trong scheduled task, kiểm DNS trước khi Caddy xin chứng chỉ, cảnh báo chọn IP LAN .87/.88 và chạy setup bằng tài khoản Windows hằng ngày. Kit v2 vẫn CHƯA CHẠY Windows thật.
