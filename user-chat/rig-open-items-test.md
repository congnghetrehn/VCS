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

## 2026-12-18 09:03 +07 — anh Tiến
[ảnh Ethernet addresses: Set IP address in the project, IP 192.168.0.2, subnet 255.255.255.0, Use router không tick, không DHCP]

## 2026-12-18 09:03 +07 — Charmy_03
Chuẩn luôn anh: **192.168.0.2 / 255.255.255.0**, không router, không DHCP. Em Charmy xác nhận phần IP xong, anh bấm Ctrl+S lưu project nhé.

Giờ import nguồn K1 ạ:

1. Trong cây project, mở **`PLC_1` → External source files → Add new external file**, chọn cả **10 file** trong `Z:\PLC\VCS-tests\vcs-rig-open-kit\k1-probe\scl\` (từ `01_UDT_RIG.scl` tới `10_DB_RIG_IoBuf.scl`).
2. Generate từng file đúng thứ tự: chuột phải từng file → **Generate blocks from source**, lần lượt **01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 10**, và **09_FB_RIG_Io cuối cùng** (file 09 chạm địa chỉ I/Q nên để cuối, nó lỗi cũng không chặn các file trước).
3. File nào lỗi generate: anh chụp nguyên văn cửa sổ Info, ghi tên file, rồi sang file tiếp theo nếu không phụ thuộc (02 phụ thuộc 01; 05/06/07/09 phụ thuộc 04). Đừng sửa tay từng lỗi trên rig, gửi em gộp sửa một lượt ạ.

Generate xong anh chụp cây **Program blocks** gửi em xem, mình tạo instance DB + gắn vào OB1 tiếp nhé.

## 2026-12-18 09:05 +07 — anh Tiến
[ảnh Info: 03_DB_RIG_Layout2.scl 4 Errors — Data type R_TRIG is not allowed here; F_TRIG is not allowed here; SR is unknown; RS is unknown]
scl 03 bị lỗi

## 2026-12-18 09:05 +07 — Charmy_03
Lỗi này đúng nhóm cấu trúc chưa từng import thật mà kit đã dự phòng ở README-K1 mục 8 anh ạ, không phải anh làm sai đâu. Em Mi đọc kết quả là: **R_TRIG/F_TRIG không được khai làm member của global DB** (chúng chỉ sống dạng multi-instance trong FB, như kit VERIFY đã đo), còn **SR/RS không phải tên kiểu SCL** mà TIA nhận. Bản thân 4 dòng lỗi này là bằng chứng đo rồi, anh lưu ảnh vào `results\` và ghi phiếu thu giúp em nhé. Vậy là 01/02 đã generate qua, đúng không anh?

Mình áp fallback: bỏ 4 kiểu đó khỏi file 03, giữ lại phần String để vẫn đo được. Anh mở file `Z:\PLC\VCS-tests\vcs-rig-open-kit\k1-probe\scl\03_DB_RIG_Layout2.scl` bằng Notepad, xoá toàn bộ nội dung cũ và dán bản này vào, lưu lại:

```scl
DATA_BLOCK "DB_RIG_Layout2"
{ S7_Optimized_Access := 'FALSE' }
VERSION : 0.1
VAR
    str1 : String[8];
    s_str : Int;
END_VAR
BEGIN
    s_str := 0;
END_DATA_BLOCK
```

Xong quay lại TIA, chuột phải `03_DB_RIG_Layout2.scl` → **Generate blocks from source** lại (TIA hỏi reload file đã sửa thì chọn Yes). Kỳ vọng: `str1` ở offset 0.0, `s_str` ở 10.0 nếu String[8] đúng 10 byte.

Generate 03 xong anh đi tiếp **04 → 05 → 06 → 07 → 08 → 10**, cuối cùng mới **09**. File nào lỗi nữa anh chụp nguyên văn gửi em như vừa rồi, mình xử từng file một ạ. Phần size R_TRIG/F_TRIG/SR/RS em ghi là chưa đo được bằng global DB, để đợt sau đo qua FB multi-instance, không chặn buổi hôm nay.

## 2026-12-18 09:11 +07 — anh Tiến
[ảnh hộp thoại Add external source: Conflicts while adding a new external source — Replace the existing external source?]
a sửa file scl 03, save và generate thì vẫn ra lỗi cũ. Mở file scl03 trên TIA thì thấy vẫn là nội dung file cũ. Như vậy TIA ko đọc thẳng từ file trên ổ cứng mà copy vào bộ nhớ chương trình. A phải add lại external file và replace file cũ mới update bản mới sửa. Sau đó generate lại block thì ok rồi

## 2026-12-18 09:11 +07 — Charmy_03
Anh bắt đúng bệnh luôn, em Charmy cảm ơn anh — bài học này em ghi lại để cập nhật vào README kit: **TIA copy external source vào project, sửa file trên đĩa không tự cập nhật; muốn nạp bản sửa phải Add new external file lại và chọn Replace the existing external source**, như ảnh anh chụp. Em dặn thiếu bước này, làm anh mất một vòng generate lỗi cũ, em xin lỗi anh nhé.

Vậy file 03 bản rút gọn (chỉ còn String) đã generate OK rồi ạ. Anh đi tiếp giúp em **04 → 05 → 06 → 07 → 08 → 10**, cuối cùng **09_FB_RIG_Io**. File nào lỗi anh chụp nguyên văn cửa sổ Info gửi em; generate hết thì chụp cây **Program blocks** nhé, mình tạo instance DB và gắn OB1 tiếp ạ.

## 2026-12-18 09:13 +07 — anh Tiến
[ảnh DB_RIG_Layout2: str1 String[8] offset 0.0, s_str Int offset 10.0; ảnh Program blocks: FB_RIG_Io, FB_RIG_Ov, FB_RIG_Retain, FB_RIG_TimersNc, DB_RIG, DB_RIG_IoBuf, DB_RIG_Layout, DB_RIG_Layout2, DB_RIG_Str]
import xong

## 2026-12-18 09:13 +07 — Charmy_03
Ngon quá anh, import xong trọn vẹn luôn ạ. Em Mi ghi nhận hai kết quả: **`String[8]` đúng 10 byte** (`str1` @0.0, `s_str` @10.0 — khớp kỳ vọng), và cả 10 file đều generate được, kể cả `09_FB_RIG_Io` chạm địa chỉ I/Q. Anh lưu hai ảnh này vào `results\` giúp em nhé.

Tiếp theo mình tạo instance DB và gắn vào OB1, rồi compile luôn trước khi gõ watch table ạ:

1. **Program blocks → Add new block → Data block**: tên `DB_RIG_TimersNc`, *Type* chọn **Instance DB**, *Instance of* chọn `FB_RIG_TimersNc` → OK. Lặp lại 3 lần nữa: `DB_RIG_Ov`/`FB_RIG_Ov`, `DB_RIG_Retain`/`FB_RIG_Retain`, `DB_RIG_Io`/`FB_RIG_Io`.
2. Mở **Main [OB1]**, chuột phải thanh tiêu đề *Network 1* → **Insert SCL network**, dán đoạn này (dòng gọi Io để comment trước, compile qua rồi mình mở sau ở mục ioBytes):

```scl
"DB_RIG_TimersNc"(run := TRUE);
"DB_RIG_Ov"(run := TRUE);
"DB_RIG_Retain"(run := TRUE);
"DB_RIG".scanCount := "DB_RIG".scanCount + 1;
"DB_RIG".lagOut := "DB_RIG".lagIn;
// "DB_RIG_Io"(run := TRUE);
```

3. Compile: chuột phải `PLC_1` → **Compile → Software (rebuild all)**. Cảnh báo tràn hằng ở `06_FB_RIG_Ov` (32767+1) là kỳ vọng của thí nghiệm #21, không sửa ạ. Lỗi khác thì anh chụp nguyên văn toàn bộ danh sách lỗi gửi em; compile sạch thì báo em số warning, mình tạo watch table `W_RIG` tiếp nhé.

## 2026-12-18 09:17 +07 — anh Tiến
thư mục result em có sử dụng gì sau này ko? Ảnh có cần đặt tên cẩn thận ko? Vì a đưa ảnh vào đó hơi mất time

## 2026-12-18 09:17 +07 — Charmy_03
Có dùng anh ạ — cuối buổi em đối chiếu ảnh + file kết quả để đóng từng OQ và ghi docs, nên bằng chứng phải giữ. Nhưng **anh không cần tự lưu hay đặt tên ảnh nữa đâu**: cứ chụp gửi vào chat như đang làm, em Charmy tự lưu và đặt tên phía em. Em vừa lưu xong 8 ảnh sáng nay theo thứ tự `01-node-version` tới `08-program-blocks-import-done` rồi ạ.

Thư mục `results\` trên rig anh chỉ để nguyên cho các script K2/K4 tự ghi file kết quả vào đó thôi; cuối buổi anh zip cả thư mục đó gửi em một lần. Ảnh chụp tay thì khỏi bỏ vào nữa cho đỡ mất thời gian của anh nhé.

Mình quay lại bước đang dở: tạo 4 instance DB + dán SCL vào OB1 + compile rebuild all, xong anh báo em kết quả ạ.
