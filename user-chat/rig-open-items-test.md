## 2026-12-17 16:16 +07 — Charmy_03
Anh Tiến ơi, kit offline cho buổi rig gộp đóng xong rồi ạ, em Charmy gửi anh tại chat này để mình dẫn nhau từng bước ở đây; chat “Review VCS open questions” chỉ update docs thôi ạ.

![Kit rig open items](sandbox://workspace/your_files/vcs-rig-open-kit.zip)

Kit nặng **90 MB**, gồm **K1** probe SCL, **K2** bridge, **K3** exporter, **K4** bench chỉ đọc và **K5** tablet/mkcert. Em đã fake/dry-run trên VM, nhưng **CHƯA CHẠY** trên TIA/PLCSIM thật nên mình vẫn kiểm từng bước trên rig của anh ạ.

Bước đầu tiên: anh giải nén vào `Z:\PLC\VCS-tests\vcs-rig-open-kit\`, mở PowerShell ngay trong thư mục đó rồi chạy `.\node.exe --version` và gửi em kết quả nhé. Mình tạo instance riêng **`VCS_PROBE`**, không đè `VCS_2` ạ.

Một lưu ý nhỏ để anh khỏi giật mình: CT `BRG-E020` hiện ném vô điều kiện nên bước CT trong K2 dự kiến **FAIL đúng kỳ vọng**, không phải kit hỏng đâu ạ. Plan ở `docs/plans/rig-session-open-items-plan.md` trên `develop`, theo đúng A/A/A anh đã chốt.
