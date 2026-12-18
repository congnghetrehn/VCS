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

## 2026-12-18 08:30 +07 — anh Tiến
[2 ảnh PLCSIM Advanced: trước 1 instance VCS_2 / 192.168.0.1; sau 2 instance VCS_2 + VCS_PROBE cùng / 192.168.0.1, cả hai icon vàng]
2 instance cùng ip em ah. A có nên xoá vcs_2 cho khỏi trùng (instance ko mất, có thể khởi tạo sau)

## 2026-12-18 08:30 +07 — Charmy_03
Em Mi đề xuất **không xoá `VCS_2`** anh ạ. Xoá active instance thì tạo lại được thật, nhưng chương trình + trạng thái đang nạp trong nó mất, cuối buổi mình phải tạo lại và download lại để khôi phục — đúng cái việc instance riêng sinh ra để tránh. Cả hai đang icon vàng (STOP) chứ chưa RUN xanh, em ghi nhận trạng thái gốc này ạ; anh lưu 2 ảnh vào `results\` giúp em nhé.

IP trùng lúc này chưa phải vấn đề: instance mới hiện IP mặc định `192.168.0.1` — hồi 01/12 hai instance `VCS_S2`/`VCS_S2_B` cũng cùng hiện `.1` như vậy. IP thật của CPU do hardware config trong project quyết định, nên mình đặt project probe là **`192.168.0.2`** là tách khỏi `VCS_2`.

Chỗ em chưa chắc (SUY ĐOÁN): lúc download, màn hình Extended download có phân biệt rõ hai instance để chọn đúng `VCS_PROBE` hay không. Cách kiểm an toàn: tới bước download anh chụp màn hình scan gửi em **trước khi bấm Load**; nếu không phân biệt được thì mình dừng ở đó rồi mới tính tắt/xoá `VCS_2`, không download mù ạ.

Anh chốt giúp em một trong hai hướng dưới đây. Nếu theo hướng giữ `VCS_2` (em đề xuất), anh tạo project luôn: TIA V21 → *Create new project*, tên **`VCS_RIG_PROBE`**, thư mục `Z:\PLC\VCS-projects\`, thêm CPU **S7-1511-1 PN, FW V4.1**, vào *PROFINET interface [X1] → Ethernet addresses* đặt IP **`192.168.0.2`**, subnet `255.255.255.0`, không router/DHCP, rồi chụp màn hình IP gửi em kiểm ạ.
[lựa chọn: Giữ VCS_2, đặt IP probe 192.168.0.2 / Xoá VCS_2 luôn cho khỏi trùng]

## 2026-12-18 08:32 +07 — anh Tiến
nhưng làm sao để đặt ip 192.168.0.2 cho instance VCS_PROBE?

## 2026-12-18 08:32 +07 — Charmy_03
Câu này đúng chỗ khó nè anh: **IP không đặt trong PLCSIM Control Panel** ạ. Control Panel chỉ hiện IP mà instance đang mang; IP được đặt trong **hardware config của project TIA**, và instance nhận IP đó khi mình download hardware xuống. Nên trình tự là:

1. Trong project `VCS_RIG_PROBE`, mở *Device view*, bấm vào CPU, ở tab *Properties* phía dưới chọn **PROFINET interface [X1] → Ethernet addresses**, đặt **IP address `192.168.0.2`**, subnet mask `255.255.255.0`, bỏ chọn router/DHCP nếu đang bật. Anh chụp màn hình này gửi em kiểm nhé.
2. Import/generate/compile như bình thường, chưa download vội.
3. **Ngay trước lần download đầu tiên**: anh bấm nút nguồn tắt tạm `VCS_2` trong PLCSIM Control Panel (chỉ PowerOff, **không bấm X xoá**). Lúc đó scan trong hộp thoại *Extended download* chỉ còn thấy một device duy nhất là `VCS_PROBE`, không còn cảnh hai device cùng `.1` để chọn nhầm. Anh chụp màn hình scan gửi em trước khi bấm *Load* ạ.
4. Download xong, Control Panel phải hiện `VCS_PROBE / 192.168.0.2`. Anh bật nguồn lại `VCS_2`, nó về đúng trạng thái gốc STOP/`192.168.0.1`, chương trình trong nó không bị đụng tới.

Vậy là không cần xoá `VCS_2`, chỉ tắt tạm vài phút lúc download đầu để chọn target cho chắc thôi ạ. Em Charmy cũng nói rõ phần chưa đo: mình chưa từng download khi có hai instance cùng lúc trên rig này, nên bước chụp màn hình scan ở mục 3 là để kiểm thật trước khi Load, nếu scan hiện khác dự kiến thì dừng lại gửi em xem.

## 2026-12-18 08:33 +07 — anh Tiến
Giữ VCS_2, đặt IP probe 192.168.0.2

## 2026-12-18 08:33 +07 — Charmy_03
Chốt vậy nhé anh, em Mi ghi nhận: giữ `VCS_2`, probe dùng `192.168.0.2`, tắt tạm `VCS_2` chỉ lúc download đầu tiên.

Giờ anh tạo project giúp em một lượt: TIA V21 → *Create new project* → tên **`VCS_RIG_PROBE`**, thư mục `Z:\PLC\VCS-projects\` → thêm CPU **S7-1511-1 PN, FW V4.1** → *Device view*, bấm CPU, tab *Properties* → **PROFINET interface [X1] → Ethernet addresses** → IP **`192.168.0.2`**, subnet `255.255.255.0`, không router/DHCP.

Xong anh chụp màn hình Ethernet addresses gửi em, mình sang bước import 10 file SCL trong `k1-probe\scl\` ạ.
