## 2026-12-17 16:16 +07 — Charmy_03
Anh Tiến ơi, kit offline cho buổi rig gộp đóng xong rồi ạ, em Charmy gửi anh tại chat này để mình dẫn nhau từng bước ở đây; chat “Review VCS open questions” chỉ update docs thôi ạ.

![Kit rig open items](sandbox://workspace/your_files/vcs-rig-open-kit.zip)

Kit nặng **90 MB**, gồm **K1** probe SCL, **K2** bridge, **K3** exporter, **K4** bench chỉ đọc và **K5** tablet/mkcert. Em đã fake/dry-run trên VM, nhưng **CHƯA CHẠY** trên TIA/PLCSIM thật nên mình vẫn kiểm từng bước trên rig của anh ạ.

Bước đầu tiên: anh giải nén vào `Z:\PLC\VCS-tests\vcs-rig-open-kit\`, mở PowerShell ngay trong thư mục đó rồi chạy `.\node.exe --version` và gửi em kết quả nhé. Mình tạo instance riêng **`VCS_PROBE`**, không đè `VCS_2` ạ.

Một lưu ý nhỏ để anh khỏi giật mình: CT `BRG-E020` hiện ném vô điều kiện nên bước CT trong K2 dự kiến **FAIL đúng kỳ vọng**, không phải kit hỏng đâu ạ. Plan ở `docs/plans/rig-session-open-items-plan.md` trên `develop`, theo đúng A/A/A anh đã chốt.

## 2026-12-18 08:11 +07 — anh Tiến
.\node.exe --version

## 2026-12-18 08:11 +07 — Charmy_03
Chào buổi sáng anh Tiến, em Mi đây ạ, mình bắt đầu buổi rig nhé.

Anh gửi em dòng kết quả ngay dưới lệnh đó nhé: đạt là **`v22.14.0`** ạ.

Nếu PowerShell báo không tìm thấy `.\node.exe` thì anh đang đứng ở thư mục ngoài — zip có thư mục con `rig-open-kit`, anh vào đúng thư mục chứa `node.exe` rồi chạy lại:

```powershell
cd Z:\PLC\VCS-tests\vcs-rig-open-kit\rig-open-kit
.\node.exe --version
```

Thấy `v22.14.0` thì bước kiểm Node xong. Anh chụp giúp em màn hình PLCSIM Advanced đang có những instance nào và trạng thái `VCS_2`, lưu ảnh vào thư mục `results\` trong kit rồi gửi em xem trước khi mình tạo `VCS_PROBE` ạ.

## 2026-12-18 08:12 +07 — anh Tiến
[ảnh PowerShell tại Z:\PLC\VCS-tests\vcs-rig-open-kit: .\node.exe --version → v22.14.0]

## 2026-12-18 08:12 +07 — Charmy_03
Đẹp luôn anh, **`v22.14.0`** đúng bản Node portable trong kit, đường dẫn cũng đúng thư mục rồi ạ. Bước kiểm Node xong, em Charmy ghi nhận đạt.

Tiếp theo mình chụp trạng thái gốc rồi tạo instance riêng, anh làm một lượt giúp em:

1. Mở **PLCSIM Advanced**, chụp màn hình danh sách instance hiện có — thấy rõ `VCS_2` và trạng thái của nó. Lưu ảnh vào thư mục `results\` trong kit.
2. Tạo instance mới tên **`VCS_PROBE`**, chọn cùng loại CPU như `VCS_2`. Chưa download gì vào nó vội, và không đụng vào `VCS_2` ạ.
3. Tạo xong chụp lại màn hình danh sách instance, gửi em cả hai ảnh (trước + sau).

Nếu lúc tạo nó hỏi IP hoặc báo lỗi license/giới hạn số instance thì anh dừng ở đó, chụp nguyên văn gửi em — mình không tự download đè `VCS_2` đâu ạ.
