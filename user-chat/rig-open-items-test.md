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

## 2026-12-18 10:41 +07 — anh Tiến
[ảnh compile: Compiling finished (errors: 0; warnings: 3) — FB_RIG_Ov "Value of constant outside the permitted range", CPU display không password, "Inputs or outputs are used that do not exist in the configured ..."; mọi block compiled successfully]
xong

## 2026-12-18 10:41 +07 — Charmy_03
Compile **0 error, 3 warning** — sạch đúng kỳ vọng luôn anh ạ. Em Mi đọc 3 warning đều là loại đã dự kiến: tràn hằng `32767+1` ở `FB_RIG_Ov` (thí nghiệm #21), CPU display không password (không liên quan), và "Inputs or outputs are used that do not exist in the configured..." — chính là địa chỉ I/Q vượt process image cấu hình của `FB_RIG_Io`, bằng chứng cho mục ioBytes sau này. Em lưu ảnh này là `09-compile-0-errors-3-warnings` rồi ạ.

Trước khi download, mình lấy luôn số layout (không cần RUN): anh mở **`DB_RIG_Layout`** trong Program blocks, bấm mũi tên mở rộng hết các member lồng (`st1`, `udt1`, `ton1`…`ctd1`) rồi chụp cột **Offset** gửi em — bảng dài thì chụp 2 ảnh cuộn xuống cũng được ạ. Em đối chiếu với bảng kỳ vọng: điểm chính là `di1` @6 hay @8, `lr1` @10, `arrB` @20, `s_end` @120.

Xong phần layout mình tạo watch table `W_RIG` với 15 tag đầu cho timer/OV/scanCount trước, các tag Retain/String/Io thêm sau theo từng mục cho đỡ gõ một lượt 29 dòng ạ.

## 2026-12-18 10:44 +07 — anh Tiến
[3 ảnh DB_RIG_Layout offset mở rộng hết: b1 0.0 … s_end 116.0]

## 2026-12-18 10:44 +07 — Charmy_03
Số layout đẹp lắm anh, em Charmy đối chiếu xong rồi ạ: **khớp kỳ vọng gần như toàn bộ** — `di1` @6.0 (căn chẵn, không căn 4), `lr1` @10.0, `arrB` @20.0, `st1` @24.0, `udt1` @30.0, TON/TOF/TP đều 16 byte với IN/Q ở +12.1/+12.2.

Chỉ có **một chỗ lệch, mà lệch này là phát hiện thật**: `tonr1` @88.0 nhưng `ctu1` ở **104.0** chứ không phải 108 như kỳ vọng, và trong `tonr1` không hề có member `R`. Nghĩa là **TONR_TIME chỉ 16 byte như TON**, không phải 20 byte như giả định VCS hiện tại — cái này em sẽ sửa vào code/docs sau buổi rig. Kéo theo `ctd1` @110.0, `s_end` @116.0, tổng DB **118 byte**. Em lưu 3 ảnh là `10/11/12-layout-offset` và ghi bảng số thật rồi ạ.

Giờ tạo watch table nhé anh: cây project → `PLC_1` → **Watch and force tables → Add new watch table**, đổi tên thành **`W_RIG`**, gõ 15 dòng này vào cột *Name* (gõ tới dấu chấm TIA tự gợi ý, anh chọn đúng tag):

```text
"DB_RIG".enCall
"DB_RIG".tpIn
"DB_RIG".tofIn
"DB_RIG".tonrIn
"DB_RIG".tonrR
"DB_RIG".tpQ
"DB_RIG".tpEt
"DB_RIG".tofQ
"DB_RIG".tofEt
"DB_RIG".tonrQ
"DB_RIG".tonrEt
"DB_RIG".ovRun
"DB_RIG".ovResult
"DB_RIG".ovSeen
"DB_RIG".scanCount
```

Gõ xong anh chụp watch table gửi em, mình sang bước download: tắt tạm `VCS_2`, scan chọn target, chụp màn hình trước khi Load như đã chốt ạ.

## 2026-12-18 10:49 +07 — anh Tiến
[ảnh watch table W_RIG đủ 15 tag enCall…scanCount]
watch table

## 2026-12-18 10:49 +07 — Charmy_03
Watch table đủ 15 tag, đúng thứ tự luôn anh ạ. Em Mi lưu ảnh là `13-watch-table-w-rig` rồi. Giờ tới bước download, mình làm đúng trình tự đã chốt để không chọn nhầm target nhé:

1. Bấm **Ctrl+S** lưu project.
2. Sang **PLCSIM Control Panel**, bấm nút nguồn **tắt tạm `VCS_2`** (chỉ nút nguồn ở hàng `VCS_2`, **không bấm X**). Chụp màn hình danh sách instance lúc đó gửi em — kỳ vọng chỉ còn `VCS_PROBE` đang active.
3. Quay lại TIA, chuột phải **`PLC_1` → Download to device → Hardware and software (only changes)**.
4. Hộp thoại *Extended download to device*: **Type of the PG/PC interface** chọn **PLCSIM**, **PG/PC interface** chọn **PLCSIM (S7-PLCSIM Advanced)** như các buổi trước, bấm **Start search**.
5. **Dừng ở đó, chụp màn hình kết quả scan gửi em trước khi bấm Load** ạ. Em kiểm chỉ có một device duy nhất (là `VCS_PROBE`, vì `VCS_2` đang tắt) rồi anh mới Load.

Nếu mục chọn interface hiện khác mô tả của em, anh cứ chụp nguyên hộp thoại gửi em, đừng chọn bừa nhé.

## 2026-12-18 10:51 +07 — anh Tiến
[ảnh PLCSIM: VCS_2 xám tắt nguồn, VCS_PROBE active STOP /192.168.0.1; ảnh Extended download: Type PN/IE, PG/PC interface PLCSIM, configured PLC_1 192.168.0.2, scan "1 compatible devices of 1 accessible devices found", CPUcommon 192.168.0.2]

## 2026-12-18 10:51 +07 — Charmy_03
Đúng như mình tính luôn anh: `VCS_2` đã tắt xám, scan chỉ thấy **1 device duy nhất** — "1 compatible devices of 1 accessible devices found", target `CPUcommon` ở `192.168.0.2`. Không còn khả năng chọn nhầm nữa, anh **bấm Load** được rồi ạ. Em Charmy lưu hai ảnh là `14-plcsim-vcs2-off` và `15-extended-download-scan` nhé.

Ở màn hình *Load preview* tiếp theo: anh kiểm các dòng đều là Load/Start module bình thường rồi bấm **Load**; nếu TIA hỏi *Start CPU* thì chọn **Start**. Có hộp thoại lạ nào ngoài hai dạng đó thì chụp gửi em trước khi chọn ạ.

Download xong anh làm giúp em ba việc một lượt:
1. Sang PLCSIM Control Panel, **bật nguồn lại `VCS_2`**, chụp danh sách instance — kỳ vọng `VCS_PROBE / 192.168.0.2` RUN xanh và `VCS_2 / 192.168.0.1` về STOP như trạng thái gốc.
2. Mở watch table `W_RIG`, bấm **Monitor all** (kính lúp).
3. Chụp watch table gửi em — em kiểm `scanCount` có tăng và các tag timer/OV đang ở giá trị đầu ạ.

## 2026-12-18 10:54 +07 — anh Tiến
[ảnh PLCSIM: VCS_2 STOP vàng /192.168.0.1, VCS_PROBE RUN xanh /192.168.0.2; ảnh W_RIG Monitor: mọi tag FALSE/T#0MS/0, scanCount 39095]

## 2026-12-18 10:54 +07 — Charmy_03
Hoàn hảo anh ơi: **`VCS_PROBE` RUN xanh ở 192.168.0.2**, `VCS_2` đã bật lại về STOP/`192.168.0.1` đúng trạng thái gốc, watch monitor thấy `scanCount` = 39095 đang chạy, mọi tag timer/OV ở giá trị đầu FALSE/0. Em Mi lưu hai ảnh là `16-plcsim-probe-run` và `17-watch-monitor-initial` ạ. Download lần đầu coi như đóng đẹp.

Giờ đo **timer không gọi (OQ-457)** — TP/TOF/TONR PT=10s, bật 3 giây rồi ngừng gọi, xem ET/Q có tự cập nhật sống như TON đã đo 14/12 hay đóng băng. Cách Modify trong watch: gõ `TRUE`/`FALSE` vào cột *Modify value*, tick ô ở cột tia sét của dòng đó, rồi bấm nút **Modify all selected values** trên toolbar; nhiều dòng thì điền + tick hết rồi bấm một lần.

1. **Chuẩn bị:** Modify `tonrR`=TRUE, rồi Modify lại `tonrR`=FALSE (reset TONR). Sau đó một lượt: `tpIn`=FALSE, `tonrIn`=FALSE, `tofIn`=TRUE, `enCall`=TRUE. Chờ 2 giây — kỳ vọng `tofQ`=TRUE, `tofEt`=T#0MS.
2. **t=0:** bấm giờ, đồng thời Modify một lượt `tpIn`=TRUE, `tonrIn`=TRUE, `tofIn`=FALSE. Giữ nguyên `enCall`=TRUE.
3. **t≈3s:** Modify `enCall`=FALSE. Từ đây không timer nào được gọi nữa. Chụp watch.
4. Chụp watch tiếp ở **t≈5, 7, 9, 11, 13s** (lệch vài trăm ms không sao, anh ghi giúp em mốc thật nếu lệch nhiều). Đọc chính là `tpEt/tpQ`, `tofEt/tofQ`, `tonrEt/tonrQ`.
5. **t≈13s:** Modify `enCall`=TRUE lại, chụp watch ngay. Rồi reset: `tpIn`/`tofIn`/`tonrIn`=FALSE, `tonrR`=TRUE rồi FALSE.

Kỳ vọng nếu timer sống: TP/TOF Q=TRUE tới t=10s rồi FALSE, ET tăng tới 10s; TONR ET tăng qua 10s, Q=TRUE từ t=10s. Nếu đóng băng: ET đứng quanh 3s. Anh gửi em cả loạt ảnh sau khi đo xong một lượt nhé.

## 2026-12-18 10:59 +07 — anh Tiến
[ảnh chuẩn bị: enCall/tofIn TRUE, tofQ TRUE, ET 0; ảnh sau: enCall vẫn TRUE, tp/tof/tonr ET đều T#8S_806MS, tpQ/tofQ TRUE, tonrQ FALSE]
b3: encall vẫn TRUE sau 3s

## 2026-12-18 10:59 +07 — Charmy_03
Em Charmy thấy rồi anh: ảnh chuẩn bị đúng (`tofQ`=TRUE, ET=0), nhưng ảnh sau ET đã 8,806s mà `enCall` vẫn TRUE — tức timer vẫn được gọi suốt, vòng này chưa đo được phần "không gọi" ạ. Không sao, mình chạy lại một vòng sạch, em đổi cách thao tác để bước t=3s chỉ còn đúng một cú bấm:

1. **Reset:** giữ `enCall`=TRUE, Modify một lượt `tpIn`=FALSE, `tonrIn`=FALSE, `tofIn`=TRUE, `tonrR`=TRUE; chờ 1 giây rồi Modify `tonrR`=FALSE. Kiểm `tpEt/tofEt/tonrEt` về T#0MS, `tofQ`=TRUE.
2. **t=0:** Modify một lượt `tpIn`=TRUE, `tonrIn`=TRUE, `tofIn`=FALSE và bấm giờ cùng lúc.
3. **Ngay sau đó:** bỏ tick các dòng vừa Modify, điền sẵn `enCall` ở cột Modify value là `FALSE` và tick ô tia sét của riêng dòng `enCall` — **chưa bấm Modify vội**.
4. **t≈3s:** chỉ bấm nút **Modify all selected values** một cái. Kiểm nhanh `enCall` ở cột Monitor phải chuyển FALSE, rồi chụp watch.
5. Chụp tiếp ở **t≈5, 7, 9, 11, 13s**; t≈13s Modify `enCall`=TRUE lại và chụp ngay.

Anh gửi em loạt ảnh vòng này nhé. Nếu ở bước 4 Monitor vẫn không chuyển FALSE thì anh chụp luôn màn hình lúc đó, em xem cơ chế Modify đang kẹt ở đâu ạ.

## 2026-12-18 11:08 +07 — anh Tiến
[3 ảnh: reset ET=0 tofQ TRUE; enCall FALSE ET 6,361s tpQ/tofQ TRUE tonrQ FALSE; enCall FALSE ET 10s tpQ/tofQ FALSE tonrQ TRUE]
a ko kịp chụp 1 2 giây đâu. Vì còn chụp, chọn vùng, paste. Phải 10s a mới bấm chụp đc 1 lần. Ảnh 3 là ảnh cuối, giờ các trạng thái đều dừng như vậy (chỉ scan đếm)

## 2026-12-18 11:08 +07 — Charmy_03
Không cần chụp dày đâu anh, ba ảnh này **đủ đóng OQ-457 rồi** ạ — em Mi xin lỗi đã bày mốc 2 giây một ảnh, không thực tế với thao tác chụp-chọn-paste của anh. Bằng chứng nằm ngay ở hai ảnh cuối: lúc `enCall`=FALSE, ET của cả ba timer đang 6,361s với `tpQ`/`tofQ`=TRUE, `tonrQ`=FALSE; sau đó vẫn `enCall`=FALSE mà ET tự chạy tới 10s và Q lật đúng tại PT — TP/TOF về FALSE, TONR lên TRUE. Vậy **TP/TOF/TONR đều cập nhật sống khi không được gọi, giống TON đã đo 14/12**. Em lưu ảnh `20/21/22-timer` và ghi kết quả rồi ạ; `tonrEt` dừng ở đúng T#10S em cũng ghi nhận riêng.

Mình reset rồi sang **#21 OV phần SCL** nhé anh:
1. Modify một lượt: `enCall`=TRUE, `tpIn`=FALSE, `tofIn`=FALSE, `tonrIn`=FALSE, `tonrR`=TRUE; chờ 1 giây, Modify `tonrR`=FALSE.
2. Modify `ovRun`=TRUE, chụp watch — kỳ vọng `ovResult` = **−32768** (32767+1 tràn Int) và CPU vẫn RUN xanh, không STOP.
3. Modify `ovRun`=FALSE lại.

Xong phần SCL mình mới làm mạng LAD ADD để quan sát cờ OV/ENO ạ.

## 2026-12-18 11:10 +07 — anh Tiến
[ảnh W_RIG + PLCSIM: ovRun TRUE, ovResult -32768, ovSeen FALSE, VCS_PROBE RUN xanh /192.168.0.2, VCS_2 STOP /192.168.0.1]

## 2026-12-18 11:10 +07 — Charmy_03
Phần SCL của #21 xong anh ạ: `ovRun`=TRUE cho **`ovResult` = −32768** đúng tràn Int 32767+1, CPU `VCS_PROBE` vẫn RUN xanh không STOP. Em Charmy lưu ảnh `23-ov-scl-result` rồi. Anh Modify `ovRun`=FALSE lại giúp em nhé.

Giờ phần quan sát cờ OV bằng LAD — em nói trước là em chưa từng tạo mạng này trên TIA thật, tên chân/menu có thể khác mô tả, chỗ nào khác anh chụp gửi em:

1. **Thêm 2 tag vào DB:** mở `DB_RIG` trong Program blocks, thêm 2 dòng cuối bảng: `ovSrc` kiểu **Int**, `ovLadOut` kiểu **Int**. Bấm Ctrl+S.
2. **Thêm vào watch:** ở `W_RIG` thêm 2 dòng `"DB_RIG".ovSrc` và `"DB_RIG".ovLadOut`.
3. **Tạo mạng LAD:** mở `Main [OB1]` → **Add new network**. Ở khung *Instructions* bên phải, mục **Math functions** → kéo khối **ADD** vào network, đặt kiểu dữ liệu trên khối là **Int**. Nối chân **IN1** ← `"DB_RIG".ovSrc`, **IN2** ← hằng `1`, **OUT** → `"DB_RIG".ovLadOut`, chân **EN** nối vào thanh nguồn bên trái.
4. **Chân ENO:** kéo một **Assignment coil** (*Bit logic operations*) vào, nối **ENO** của ADD tới cuộn dây đó, operand của cuộn là `"DB_RIG".ovSeen`. Nếu khối ADD không hiện chân ENO, anh bấm mũi tên mở rộng ở góc khối; vẫn không có thì chụp khối ADD + menu chuột phải của nó gửi em — xác nhận "không quan sát được" cũng là kết quả đóng mục này ạ.

Xong anh chụp mạng LAD gửi em kiểm dây nối trước khi compile/download nhé.

## 2026-12-18 11:18 +07 — anh Tiến
[ảnh Network 3 LAD: ADD Int, EN từ thanh nguồn, IN1 "DB_RIG".ovSrc, IN2 1, OUT "DB_RIG".ovLadOut, ENO nối cuộn "DB_RIG".ovSeen]
xong LAD. em giải thích network này cho a nghe

## 2026-12-18 11:18 +07 — Charmy_03
Dạ, network này anh nối đúng ý em rồi ạ, em Mi giải thích từng phần nhé:

- Thanh dọc bên trái là nguồn, nối thẳng vào **EN** nên khối ADD được chạy **mọi chu kỳ quét OB1**, không điều kiện.
- **IN1** là `"DB_RIG".ovSrc` (anh sẽ Modify trong watch), **IN2** là hằng `1`, khối cộng theo kiểu **Int** và ghi kết quả ra **OUT** → `"DB_RIG".ovLadOut`. Tức là mỗi scan CPU tính `ovLadOut := ovSrc + 1`.
- Điểm mấu chốt là chân **ENO** nối tới cuộn `"DB_RIG".ovSeen`: với lệnh toán học, ENO báo "lệnh chạy không lỗi". Không tràn thì ENO = TRUE nên `ovSeen` = TRUE; **tràn số (overflow) thì ENO sụp xuống FALSE** nên `ovSeen` = FALSE. Tên tag hơi ngược một chút: `ovSeen` FALSE mới là dấu hiệu đã tràn ạ.
- Vì vậy phép đo là: đặt `ovSrc` = 100 thì kỳ vọng `ovLadOut` = 101 và `ovSeen` = TRUE (đối chứng không tràn); đặt `ovSrc` = 32767 thì `ovLadOut` = −32768 và nếu `ovSeen` chuyển FALSE, mình đã quan sát được cờ OV qua ENO — đúng cái #21 còn thiếu. Nếu `ovSeen` vẫn TRUE khi tràn, kết luận là ENO không phản ánh OV, cũng là đáp án.

Em lưu ảnh mạng LAD là `24-lad-add-int-eno` rồi ạ. Giờ anh compile **Software (only changes)** rồi download lại: lần này hai instance đang cùng active nhưng IP đã tách `.1`/`.2`, anh chụp màn hình scan trong Extended download gửi em kiểm chọn đúng dòng `192.168.0.2` trước khi Load nhé. Load preview nếu hỏi Stop module hay khởi tạo lại DB thì anh chụp gửi em luôn ạ.

## 2026-12-18 11:29 +07 — anh Tiến
[ảnh Load preview: PLC_1 Ready for loading, Simulated module, Different modules FW V4.1, Data block re-initialization Keep actual values, Consistent download]
giờ a download nó ra thẳng mục Load preview luôn, ko có chọn device. Có lẽ vẫn kết nối với PLC cũ

## 2026-12-18 11:29 +07 — Charmy_03
Đúng rồi anh, TIA đang giữ kết nối online với đúng `PLC_1` của project này — tức `VCS_PROBE` ở `.2` — nên nó bỏ qua bước scan chọn device và vào thẳng Load preview. Các dòng trong ảnh đều bình thường: *Simulated module*, *Different modules* firmware V4.1 khớp, DB giữ **Keep actual values** (tag cũ giữ giá trị, tag mới `ovSrc`/`ovLadOut` khởi tạo 0), *Consistent download*. Anh bấm **Load** được rồi ạ, em Charmy lưu ảnh này là `25-load-preview-lad`.

Load xong nếu TIA hỏi Start CPU thì chọn **Start**, kiểm `VCS_PROBE` về RUN xanh. Rồi mình đo luôn trong watch `W_RIG` (bấm Monitor all lại nếu cần):

1. Modify `ovSrc` = **100**, chụp watch — kỳ vọng `ovLadOut` = 101, `ovSeen` = TRUE.
2. Modify `ovSrc` = **32767**, chụp watch — kỳ vọng `ovLadOut` = −32768, và điểm cần xem là `ovSeen` có sụp xuống FALSE không.

Anh gửi em hai ảnh đó nhé, vậy là #21 có đáp án trọn vẹn ạ.

## 2026-12-18 11:32 +07 — anh Tiến
[ảnh ovSrc=100 ovLadOut=101 ovSeen TRUE; ảnh ovSrc=32767 ovLadOut=-32768 ovSeen TRUE]
1. OK
2. OvSeen ko về FALSE

## 2026-12-18 11:32 +07 — Charmy_03
Đúng như anh thấy ạ, và đó chính là đáp án của #21: `ovSrc`=32767 cho `ovLadOut` = −32768 nhưng **`ovSeen` vẫn TRUE** — ENO của khối ADD Int trong LAD **không phản ánh tràn số**, nên cờ OV không quan sát được qua ENO/cuộn dây theo cách này. Cộng với phần SCL trước đó (tràn wrap −32768, CPU không STOP), #21 coi như có đáp án trọn vẹn rồi anh ạ. Em Mi lưu ảnh `26/27-ov-lad` và ghi kết quả rồi.

Tiếp theo **Retain dạng chạy (OQ-469)**. Phần này tick tay trong TIA, em chưa chắc giao diện hiện thế nào nên mình làm từng chỗ và chụp lại:

1. **DB tag:** mở `DB_RIG`, tìm cột **Retain**, tick cho đúng 2 tag `retVal` và `retBool`. Chụp bảng khai báo chỗ hai tag đó.
2. **Counter/timer:** mở instance DB `DB_RIG_Retain`, tìm cột Retain, tick cho `ctuRet` và `tonrRet` nếu TIA cho. Không tick được từng member thì chụp màn hình gửi em, đừng cố chế cách khác vội.
3. **M retentive:** `PLC_1` → **PLC tags**, tìm nút **Retentive memory** trên toolbar, đặt số byte retentive = **128**. Rồi trong bảng tag mặc định tạo tag `retM`, kiểu **Word**, địa chỉ `%MW0`. Chụp màn hình chỗ đặt 128 byte giúp em.

Ba chỗ đó xong anh gửi em ảnh, mình compile/download rồi ghi giá trị đo STOP→RUN ạ.

## 2026-12-18 11:36 +07 — anh Tiến
[ảnh DB_RIG: retVal Int Retain tick, retBool Bool Retain tick]
DB_RIG_Retain này sinh ra từ FC_RIG_Retain nên a ko sửa được retain. Hôm trước đã bảo em

## 2026-12-18 11:36 +07 — Charmy_03
Anh nhắc đúng, em Charmy xin lỗi — hôm VERIFY 14/12 anh đã chỉ cho em là instance DB sinh từ FB thì không sửa trực tiếp được, vậy mà em lại dặn anh vào `DB_RIG_Retain` tick. Phần DB tag thì xong rồi ạ: `retVal`/`retBool` đã tick Retain, em lưu ảnh `28-db-rig-retain` rồi.

Chỗ đúng để tick cho counter/timer là **trong chính FB**: anh mở **`FB_RIG_Retain`** trong Program blocks, ở bảng khai báo biến mục **VAR** sẽ có hai dòng `ctuRet` (CTU_INT) và `tonrRet` (TONR_TIME) — anh tick cột **Retain** cho hai dòng đó rồi chụp gửi em. Instance DB `DB_RIG_Retain` sẽ nhận theo khai báo của FB khi compile/download lại ạ.

Nếu trong FB cột Retain cũng xám không tick được, anh chụp nguyên bảng khai báo gửi em, đó cũng là kết quả đo. Xong phần này mình làm tiếp M retentive 128 byte + tag `retM` `%MW0` ạ.

## 2026-12-18 11:37 +07 — anh Tiến
[ảnh DB_RIG_Retain instance DB: ctuRet CTU_INT, tonrRet TONR_TIME, cột Retain xám không tick được]

## 2026-12-18 11:37 +07 — Charmy_03
Ảnh này đúng là instance DB `DB_RIG_Retain` với cột Retain xám hết anh ạ, em Mi lưu là `29-instance-db-retain-greyed` — đây là bằng chứng dạng tick trực tiếp trong instance DB không làm được.

Anh mở giúp em **`FB_RIG_Retain`** (block FB, không phải DB) trong Program blocks nhé: bảng khai báo biến của FB, mục **Static/VAR** có hai dòng `ctuRet` và `tonrRet`, anh tick cột **Retain** ở hai dòng đó rồi chụp gửi em ạ.

## 2026-12-18 11:39 +07 — anh Tiến
[ảnh FB_RIG_Retain: ctuRet CTU_INT Retain, tonrRet TONR_TIME Retain; ảnh DB_RIG_Retain vẫn xám, icon đỏ]
a quay lại DB_RIG_Retain ko thấy đổi sang retain nhỉ. Hay phải compile FB_RIG_Retain ?

## 2026-12-18 11:39 +07 — Charmy_03
Đúng rồi anh, phải compile thì instance DB mới cập nhật theo khai báo FB — icon đỏ ở `DB_RIG_Retain` trong ảnh thứ hai chính là dấu hiệu block đang không nhất quán chờ compile ạ. Trong FB anh đặt đúng rồi: `ctuRet` và `tonrRet` đều **Retain**, em Charmy lưu ảnh `30-fb-retain` và `31-instance-db-before-compile` rồi.

Trước khi compile một lượt, anh làm nốt phần M retentive để download một lần luôn nhé:
1. `PLC_1` → **PLC tags** → nút **Retentive memory** trên toolbar → đặt **128** byte → OK. Chụp màn hình chỗ đặt giúp em.
2. Trong bảng tag mặc định tạo tag **`retM`**, kiểu **Word**, địa chỉ **`%MW0`**.
3. Ở watch `W_RIG` thêm 7 dòng: `"DB_RIG".retVal`, `"DB_RIG".retBool`, `"DB_RIG".retCu`, `"DB_RIG".retIn`, `"DB_RIG".retCtuCv`, `"DB_RIG".retTonrEt`, `%MW0`.
4. Compile **Software (only changes)**, mở lại `DB_RIG_Retain` chụp cột Retain gửi em kiểm đã đổi chưa, rồi download (Load preview chụp gửi em nếu có dòng lạ).

Xong mình ghi giá trị và đo STOP→RUN ạ.

## 2026-12-18 13:10 +07 — anh Tiến
[ảnh Retain memory: Number of memory bytes starting at MB0: 128; SIMATIC timers T0: 0; counters C0: 0; Currently available retain memory 221598 bytes]
1. Em giải thích chô 128 byte này cho anh

## 2026-12-18 13:10 +07 — Charmy_03
Dạ anh, hộp thoại này khai vùng nhớ **M được giữ lại (retentive)** ạ, em Mi giải thích từng dòng:

- **128 byte từ MB0**: nghĩa là 128 byte đầu của vùng nhớ M — từ `MB0` tới `MB127` — được CPU giữ nguyên giá trị khi STOP→RUN và khi mất nguồn/bật lại. Phần M còn lại ngoài 128 byte này sẽ bị xoá về 0 ở mỗi lần khởi động. Tag `retM` của mình ở `%MW0` nằm ngay đầu vùng này nên sẽ được giữ, đúng cái mình cần đo.
- Hai dòng **SIMATIC timers/counters = 0**: đó là timer/counter kiểu cũ của S7 (vùng T/C), mình không dùng nên để 0.
- **221598 byte** là tổng ngân sách bộ nhớ retain còn trống của CPU — vùng M retentive này và các tag DB tick Retain như `retVal`/`ctuRet` đều ăn vào ngân sách đó. 128 byte là rất nhỏ so với ngân sách nên không lo thiếu ạ.

Anh bấm **OK** nhé, em lưu ảnh này là `32-retain-memory-128` rồi. Tiếp theo: tạo tag `retM` Word `%MW0` trong bảng tag mặc định, thêm 7 dòng Retain vào watch `W_RIG` (`retVal`, `retBool`, `retCu`, `retIn`, `retCtuCv`, `retTonrEt`, `%MW0`), compile Software (only changes), chụp lại cột Retain của `DB_RIG_Retain` sau compile, rồi download ạ.

## 2026-12-18 13:19 +07 — anh Tiến
[ảnh DB_RIG_Retain sau compile: ctuRet/tonrRet Retain đã tick; ảnh Load preview: Data block re-initialization, Action Re-initialize]

## 2026-12-18 13:19 +07 — Charmy_03
Compile xong instance DB đã nhận Retain cho `ctuRet`/`tonrRet` rồi anh ạ, đúng như anh đoán phải compile mới đổi. Em Charmy lưu ảnh `33-instance-db-retain-after-compile` nhé.

Load preview lần này Action là **Re-initialize** — DB sẽ về start value khi download. Chấp nhận được anh ạ, vì mình chưa ghi giá trị đo; download xong mình mới ghi, nên baseline sạch càng tốt. Anh bấm **Load**, TIA hỏi Start CPU thì chọn **Start**, kiểm `VCS_PROBE` RUN xanh.

Rồi ghi giá trị đo trong watch `W_RIG` (Monitor all lại nếu cần):
1. Modify một lượt: `retVal` = **12345**, `retBool` = **TRUE**, `%MW0` = **43981** (tức 16#ABCD; nếu ô nhập nhận hex anh gõ `16#ABCD` cũng được, báo em cách đã nhập).
2. Nháy `retCu`: Modify **TRUE** rồi **FALSE**, lặp lại đủ **5 lần** — kỳ vọng `retCtuCv` = 5.
3. Modify `retIn` = **TRUE**, chờ khoảng **5 giây**, Modify `retIn` = **FALSE** — kỳ vọng `retTonrEt` ≈ T#5S.
4. Chụp watch gửi em (giá trị trước STOP), mình mới STOP→RUN ạ. Nhớ không MemoryReset, không download lại giữa chừng nhé anh.

## 2026-12-18 13:24 +07 — anh Tiến
[ảnh W_RIG trước STOP: retVal 12345, retBool TRUE, retCu FALSE, retIn FALSE, retCtuCv 5, retTonrEt T#5S_752MS, retM %MW0 43981]

## 2026-12-18 13:24 +07 — Charmy_03
Giá trị trước STOP đủ và đẹp luôn anh: `retVal`=12345, `retBool`=TRUE, `retCtuCv`=5, `retTonrEt`=5,752s, `retM`=43981. Em Mi lưu ảnh `35-retain-values-before-stop` rồi ạ.

Trước khi STOP anh **bỏ tick cột tia sét** ở các dòng 18, 19, 20, 21, 24 giúp em, để sau RUN mình không lỡ tay Modify ghi đè mất bằng chứng retain. Rồi:

1. Chọn `PLC_1` trong cây project, bấm nút **Stop** trên toolbar TIA (ô vuông đỏ) hoặc menu **Online → Stop**; TIA hỏi xác nhận thì chọn Yes/OK. Kiểm `VCS_PROBE` chuyển STOP vàng trong PLCSIM Control Panel.
2. Chờ **10 giây**.
3. Bấm nút **Run** (tam giác xanh) hoặc **Online → Start**, chờ CPU về RUN xanh.
4. Quay lại watch `W_RIG`, bấm **Monitor all** lại nếu monitor bị ngắt, **không bấm Modify**, chụp watch gửi em.

Em sẽ đối chiếu 5 giá trị sau RUN với ảnh trước STOP này ạ.

## 2026-12-18 13:28 +07 — anh Tiến
[ảnh W_RIG sau STOP→RUN: retVal 12345, retBool TRUE, retCtuCv 5, retTonrEt T#5S_752MS, retM 43981]

## 2026-12-18 13:28 +07 — Charmy_03
Giữ nguyên cả 5 giá trị luôn anh ạ: `retVal`=12345, `retBool`=TRUE, `retCtuCv`=5, `retTonrEt`=5,752s, `retM`=43981 — y hệt trước STOP. Vậy **cả bốn dạng Retain đều giữ được qua STOP→RUN**: DB tag, counter CTU, timer TONR và vùng M retentive. Em Charmy lưu ảnh `36-retain-after-stop-run` và ghi kết quả OQ-469 phần chạy rồi ạ.

Phần cuối của K1 là **String + ioBytes (OQ-473)**:
1. Thêm vào watch `W_RIG` 6 dòng: `"DB_RIG_Str".strTag`, `"DB_RIG_Str".strEcho`, `"DB_RIG".enIo`, `"DB_RIG".ioIn1024`, `"DB_RIG".ioIn2047`, `"DB_RIG".ioOutVal`.
2. Monitor xem `strTag` có hiện `VCS_RIG_PROBE` không, rồi Modify `strTag` thành `HELLO_RIG` (ô Modify value gõ nguyên `HELLO_RIG`, TIA đòi dấu nháy thì gõ `'HELLO_RIG'`), chụp watch gửi em.
3. Vào `PLC_1` → **PLC tags** → bảng tag mặc định, thêm tay 3 tag: `ioI1024` Byte `%IB1024`, `ioQ1024` Byte `%QB1024`, `ioI2047` Byte `%IB2047`. Địa chỉ nào TIA từ chối thì chụp nguyên văn lỗi gửi em — giới hạn process image cũng là kết quả đo ạ.

Xong hai việc đó mình mở dòng gọi `DB_RIG_Io` trong OB1, compile/download và bật `enIo` đo byte I/Q ạ.

## 2026-12-18 13:30 +07 — anh Tiến
[ảnh gợi ý watch: strTag[1], strTag[2]… kiểu Char]
"DB_RIG_Str".strTag yêu cầu nhập từng char trong array muốn monitor

## 2026-12-18 13:30 +07 — Charmy_03
Đúng rồi anh, watch table của TIA không monitor String nguyên chuỗi mà bắt tách từng Char — em Mi ghi nhận luôn, đây cũng là một quan sát thật của buổi đo. Anh bỏ qua hai dòng `strTag`/`strEcho` trong watch, không cần nhập từng char đâu ạ; phần đọc/ghi String nguyên chuỗi sẽ đo qua bridge agent ở khối K2.

Thay vào đó anh kiểm String trong DB editor giúp em: mở **`DB_RIG_Str`** trong Program blocks, bấm nút **Monitor** (kính lúp / Go online) trên toolbar của DB, chụp bảng có cột giá trị online — kỳ vọng `strTag` hiện `VCS_RIG_PROBE`. Nếu sửa được giá trị online tại đó, anh thử đổi thành `HELLO_RIG` rồi chụp lại; không sửa được thì chụp nguyên màn hình gửi em, mình ghi nhận giới hạn đó.

Các dòng `enIo`, `ioIn1024`, `ioIn2047`, `ioOutVal` anh vẫn thêm vào watch như cũ, và thêm 3 tag I/Q trong bảng PLC tags nhé ạ.

## 2026-12-18 13:37 +07 — anh Tiến
[ảnh DB_RIG_Str Monitor value 'VCS_RIG_PROBE'; ảnh sau modify 'HELLO_RIG'; ảnh watch strTag/strEcho String, enIo FALSE, ioIn1024/ioIn2047/ioOutVal 0]
1. Modify được trên DB editor em ah. (Ảnh 1 2)
Trên watch W_RIG thì a vẫn đưa strTag/strEcho nếu chọn value None ở vị trí bit (ảnh 3)

## 2026-12-18 13:37 +07 — Charmy_03
Hay quá anh, vậy String đo được cả hai đường: DB editor Monitor thấy `VCS_RIG_PROBE` và Modify thành `HELLO_RIG` được, còn watch thì chọn **None** ở vị trí bit là đưa nguyên chuỗi vào được — em Charmy ghi cả hai cách này vào kết quả, lưu ảnh `38/39/40-string`. Anh giữ nguyên `HELLO_RIG` nhé, lát khối K2 bridge sẽ đọc lại chuỗi này để đối chiếu.

Giờ phần ioBytes:
1. `PLC_1` → **PLC tags** → bảng tag mặc định, thêm 3 tag: `ioI1024` Byte `%IB1024`, `ioQ1024` Byte `%QB1024`, `ioI2047` Byte `%IB2047`. Chụp bảng tag gửi em; địa chỉ nào bị từ chối chụp nguyên văn lỗi.
2. Mở `Main [OB1]`, bỏ comment dòng `// "DB_RIG_Io"(run:= TRUE);` thành `"DB_RIG_Io"(run:= TRUE);`, compile Software (only changes) rồi download, Start CPU nếu TIA hỏi.
3. Trong watch Modify `enIo` = **TRUE**, `ioOutVal` = **165**, chụp watch — em xem `ioIn1024`/`ioIn2047` đọc được gì và CPU có còn RUN không ạ.

## 2026-12-18 13:43 +07 — anh Tiến
[ảnh watch: enIo TRUE, ioIn1024 0, ioIn2047 0, ioOutVal 165, CPU RUN]

## 2026-12-18 13:43 +07 — Charmy_03
ioBytes phần TIA xong anh ạ: `enIo`=TRUE, ghi `%QB1024`=165, đọc `%IB1024`/`%IB2047` đều 0 (không có tín hiệu vật lý nên 0 là đúng), CPU vẫn RUN không lỗi — địa chỉ byte 1024 và 2047 dùng được trong chương trình. Em Mi lưu ảnh `41-io-enio-true` rồi. Anh xác nhận giúp em bước bảng PLC tags: 3 tag `ioI1024`/`ioQ1024`/`ioI2047` TIA có nhận cả ba không, hay từ chối địa chỉ nào ạ?

Giờ sang **K2 bridge**. Nói rõ provenance như thường lệ: `k2-bridge-probe.cjs` là script đo một lần em viết 17/12, đã chạy fake trên VM (6 PASS, bước CT FAIL đúng kỳ vọng), **chưa chạy PLCSIM thật** — đây là vòng live đầu tiên, bước nào lỗi mình chạy lại riêng bước đó. Agent prebuilt cũ không dùng được nên phải build offline trên rig:

1. Mở PowerShell, chạy:
   `cd Z:\PLC\VCS\tools\bridge-agent`
   `dotnet build VCS.Bridge.Agent\VCS.Bridge.Agent.csproj --source Z:\PLC\VCS-tests\vcs-rig-open-kit\k2-bridge\nuget-local`
2. Kỳ vọng `Build succeeded`, 0 Error. Chụp màn hình kết quả gửi em; lỗi thì chụp nguyên văn dòng lỗi đầu tiên.
3. Kiểm file: `ls VCS.Bridge.Agent\bin\Debug\net48\VCS.Bridge.PlcSim.dll` — phải có file này cạnh exe, không có nghĩa là nguồn repo trên rig còn cũ ạ.

## 2026-12-18 13:44 +07 — anh Tiến
3 tag ioI1024/ioQ1024/ioI2047 đều nhận ok cả

## 2026-12-18 13:44 +07 — Charmy_03
Dạ, em Charmy ghi nhận cả ba địa chỉ `%IB1024`, `%QB1024`, `%IB2047` đều được TIA nhận vào bảng tag — vậy K1 đóng trọn rồi anh ạ: layout, timer, OV, Retain, String, ioBytes phần TIA đều có số thật.

Anh cứ build agent K2 theo ba bước em vừa gửi, xong chụp kết quả gửi em nhé.

## 2026-12-18 13:46 +07 — anh Tiến
[ảnh PowerShell: Build succeeded 0 Warning 0 Error; VCS.Bridge.PlcSim.dll 50688 byte]
build succeeded

## 2026-12-18 13:46 +07 — Charmy_03
Build sạch luôn anh, có cả `VCS.Bridge.PlcSim.dll` cạnh exe — nguồn repo trên rig đủ mới. Em Mi lưu ảnh `42-bridge-build` rồi ạ. Tiếp theo:

1. Chép config K2 cạnh exe và chạy probe:
   `Copy-Item Z:\PLC\VCS-tests\vcs-rig-open-kit\k2-bridge\bridge-agent.k2.json Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48\bridge-agent.json`
   `cd Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48`
   `.\VCS.Bridge.Agent.exe --backend plcsim --probe > probe.txt`
   `type probe.txt`
   Chụp phần cuối output gửi em, kỳ vọng dòng `[PROBE] overall: PASS`.
2. Mở **một cửa sổ PowerShell riêng** chạy agent, để nguyên suốt buổi:
   `cd Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48`
   `.\VCS.Bridge.Agent.exe --backend plcsim --config .\bridge-agent.json`
   Kỳ vọng log `listening on 127.0.0.1:4850 (backend plcsim)`.
3. Ở cửa sổ đầu chạy script đo:
   `cd Z:\PLC\VCS-tests\vcs-rig-open-kit\k2-bridge`
   `..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --probe-file Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48\probe.txt --new-tag K2_NewTag`

Lưu ý bước đầu `taglist` script sẽ dừng chờ Enter: lúc đó anh sang TIA thêm tag **`K2_NewTag`** kiểu Int vào cuối `DB_RIG`, compile + download, chờ CPU RUN rồi quay lại PowerShell nhấn Enter. Các bước sau script tự chạy, anh chỉ chờ; bước `timescale` chờ khoảng 20 giây. Script ghi kết quả vào `k2-bridge\results\`, xong anh chụp màn hình tóm tắt cuối gửi em ạ.

## 2026-12-18 13:47 +07 — anh Tiến
à hôm nay a chưa git pull develop. Có cần update repo và build lại ko em?

## 2026-12-18 13:47 +07 — Charmy_03
Không cần đâu anh ạ. Em Charmy vừa kiểm phía em: code `tools/bridge-agent` trên develop lần sửa gần nhất chỉ là một commit test (`0a11935`, kiểm chuỗi ASCII trong test), không đổi hành vi agent; các PR hôm qua 17/12 đều là docs/plan/designer, không chạm bridge-agent. Bản anh vừa build đã có `VCS.Bridge.PlcSim.dll` nên đủ mới để đo K2, pull về build lại chỉ tốn thời gian của anh.

Anh chạy thêm một lệnh ghi lại mốc nguồn giúp em là đủ: `git -C Z:\PLC\VCS log -1 --oneline`, chụp hoặc gõ lại dòng đó gửi em kèm kết quả probe ạ.

## 2026-12-18 13:49 +07 — anh Tiến
dd53853 (HEAD -> develop, origin/develop) docs(perf): perf-scroll 20k may that PASS 56.7/59.0

## 2026-12-18 13:49 +07 — Charmy_03
Mốc `dd53853` ngày 17/12 là đủ mới rồi anh ạ — sau mốc đó develop chỉ thêm docs plan buổi rig, code agent không đổi. Em Mi ghi mốc nguồn này vào kết quả K2.

Anh chạy tiếp probe, mở cửa sổ agent riêng và chạy script K2 như em gửi ở tin trước nhé ạ.

## 2026-12-18 13:52 +07 — anh Tiến
[ảnh probe: InvalidErrorCode = -1; [PROBE] overall: PASS (required đủ)]

## 2026-12-18 13:52 +07 — Charmy_03
Probe PASS rồi anh ạ, em Charmy lưu ảnh `43-bridge-probe-pass`. Giờ anh mở cửa sổ PowerShell riêng chạy agent:

`cd Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48`
`.\VCS.Bridge.Agent.exe --backend plcsim --config .\bridge-agent.json`

Thấy log `listening on 127.0.0.1:4850` thì để nguyên cửa sổ đó, quay lại cửa sổ đầu chạy script:

`cd Z:\PLC\VCS-tests\vcs-rig-open-kit\k2-bridge`
`..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --probe-file Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48\probe.txt --new-tag K2_NewTag`

Script dừng chờ Enter ở bước `taglist` thì anh thêm `K2_NewTag` Int vào cuối `DB_RIG`, compile + download, CPU RUN rồi nhấn Enter ạ.

## 2026-12-18 14:00 +07 — anh Tiến
[ảnh K2: PASS 3 / FAIL 2 / SKIP 2; kèm k2-result.json + k2-result.txt]
kết quả cuối K2 đây em

## 2026-12-18 14:00 +07 — Charmy_03
Em Mi đọc kỹ `k2-result.json` rồi anh ạ, tóm tắt thật như sau:

- **io-bytes PASS**: layout 4096/4096, ghi/đọc byte cuối offset 4095 khớp, đã khôi phục.
- **timescale PASS**: đặt 0.5, tỉ lệ sim/wall đo 0,398 trong dung sai, đã khôi phục 1.0.
- **create-destroy PASS một phần**: tạo và destroy `VCS_PROBE_TMP` sạch, nhưng power-on lỗi `OutOfMemory` mã −73 (instance thứ ba), nên chưa chứng minh được run instance phụ.
- **lag-lockstep FAIL kỳ vọng, nhưng số đo rõ**: lag = **0 cycle** trong singleStepC — ghi `lagIn` rồi step một cycle là `lagOut` đổi ngay trong cùng cycle, scanDelta đúng 10/10. Kỳ vọng mặc định 1 của script là sai cho mode này, số thật là 0.
- **taglist FAIL là lỗi script của em**: tag mới hiện trong list với tên đầy đủ `DB_RIG.K2_NewTag` (2215 → 2216 sau `tags.update`, có event `tagListUpdated`), nhưng script lại đọc tên trần `K2_NewTag` nên lỗi BRG-E013 cả trước và sau update. Bằng chứng chưa sạch cho OQ-430.
- **string-tag SKIP**: `tags.list` không có tag kiểu String nào, dù `DB_RIG_Str.strTag` tồn tại trong chương trình.
- **ct-candidate SKIP**: probe không cho thấy member CT trong EOperatingMode.

Mình chạy lại riêng hai bước chưa sạch, theo đúng luật chỉ retest phần fail:

1. String trước, không cần TIA:
   `..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --only=string-tag --string-tag DB_RIG_Str.strTag`
2. Taglist với tên đầy đủ: chạy
   `..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --only=taglist --new-tag DB_RIG.K2_NewTag2`
   Script dừng chờ Enter thì anh thêm `K2_NewTag2` Int vào cuối `DB_RIG`, compile + download, CPU RUN rồi nhấn Enter.

Xong anh gửi lại `k2-result.json` mới và kèm `probe.txt` trong thư mục net48 giúp em kiểm phần CT ạ.

## 2026-12-18 14:54 +07 — anh Tiến
[ảnh taglist PASS DB_RIG.K2_NewTag2; kèm k2-result.json/txt chạy lại taglist]
pass rồi em

## 2026-12-18 14:54 +07 — Charmy_03
PASS sạch rồi anh ạ, em Charmy đọc số trong file: trước `tags.update` đọc `DB_RIG.K2_NewTag2` lỗi BRG-E013 và không có event nào; `tags.update` mất 6,1 giây, tag count 2216 → 2217, event `tagListUpdated` phát ra, đọc tag mới được giá trị 0. Vậy **OQ-430 có đáp án**: download xong tag mới **không** đọc được ngay, bắt buộc gọi `tags.update`, không cần reconnect. Em lưu ảnh `45-k2-taglist-rerun-pass` và file kết quả rồi ạ.

Còn bước string chạy lại riêng, file kết quả của nó bị lần chạy taglist ghi đè nên em chưa thấy. Anh chạy lại một lệnh ngắn này rồi gửi em màn hình kết quả nhé:
`..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --only=string-tag --string-tag DB_RIG_Str.strTag`

Kèm luôn `probe.txt` ở thư mục net48 để em kiểm phần CT ạ.

## 2026-12-18 14:56 +07 — anh Tiến
[ảnh string-tag ERROR BRG-E014 PrimitiveDataType=Unspecified; kèm probe.txt]
đây em

## 2026-12-18 14:56 +07 — Charmy_03
Hai phát hiện quan trọng anh ạ, em Mi đọc `probe.txt` rồi:

1. **String qua bridge chưa ghi được**: lỗi nguyên văn `BRG-E014: kiểu tag chưa hỗ trợ ghi: PrimitiveDataType=Unspecified (DB_RIG_Str.strTag)`. Tức API PLCSIM báo kiểu của tag String là `Unspecified`, agent chưa có mapping cho nó — đây là việc sửa code phía mình sau buổi rig, không phải anh làm sai. Em lưu ảnh `46-k2-string-brg-e014`.
2. **CT thật ra tồn tại**: trong `probe.txt`, enum `EOperatingMode` có `SingleStep_C = 1`, **`SingleStep_CT = 2`**, `SingleStep_P = 4`, `SingleStep_CP = 6`, `SingleStep_CPT = 7`. Bước ct-candidate SKIP là do `probe.txt` ghi UTF-16 mà script đọc UTF-8 nên không thấy dòng nào — lỗi script của em nữa ạ.

Anh chạy nhanh một lệnh chuyển mã rồi đo CT giúp em:
`Get-Content Z:\PLC\VCS\tools\bridge-agent\VCS.Bridge.Agent\bin\Debug\net48\probe.txt | Set-Content -Encoding utf8 probe-utf8.txt`
`..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --only=ct-candidate --probe-file probe-utf8.txt`

Dự kiến bước này FAIL `BRG-E020` vì backend agent hiện ném lỗi vô điều kiện cho CT — nếu đúng vậy, kết luận là API có CT nhưng code mình chưa nối, sửa backend là đo tiếp được. Chụp kết quả gửi em, xong mình sang K3 exporter ạ.

## 2026-12-18 15:10 +07 — anh Tiến
[ảnh ct-candidate vẫn SKIP sau khi chuyển probe sang utf8]

## 2026-12-18 15:10 +07 — Charmy_03
Vẫn SKIP là lỗi script của em tiếp anh ạ: em vừa đọc lại code, script bắt đầu đọc enum từ dòng đầu tiên chứa `EOperatingMode` — mà dòng đó là method `get_OperatingMode`, rồi nó dừng ngay ở dòng `type` tiếp theo nên không bao giờ tới được các member. Em Charmy lưu ảnh `47-k2-ct-still-skip` rồi.

Anh tạo file trích đúng đoạn enum từ probe thật rồi chạy lại giúp em:
`@('[PROBE] type Siemens.Simatic.Simulation.Runtime.EOperatingMode (enum)','[PROBE]   SingleStep_C = 1','[PROBE]   SingleStep_CT = 2') | Set-Content -Encoding utf8 probe-ct.txt`
`..\node.exe k2-bridge-probe.cjs --instance VCS_PROBE --only=ct-candidate --probe-file probe-ct.txt`

Lần này script sẽ thử `setMode singleStepCT` thật; dự kiến FAIL `BRG-E020` do backend chưa nối CT. Chụp kết quả gửi em nhé ạ.

## 2026-12-18 15:11 +07 — anh Tiến
[ảnh ct-candidate FAIL BRG-E020]
fail như em dự kiến

## 2026-12-18 15:11 +07 — Charmy_03
Đúng dự kiến anh ạ: API có `SingleStep_CT` nhưng backend agent chưa nối nên `BRG-E020` — việc sửa code phía em sau buổi rig, cùng với mapping String `Unspecified`. Em Mi lưu ảnh `48-k2-ct-brg-e020` và tổng kết K2 rồi: taglist/io-bytes/timescale PASS, lag = 0 cycle, create-destroy sạch nhưng power-on instance thứ ba OutOfMemory.

Giờ **K3 exporter** (protected + `--pid` + nhóm lồng), dùng luôn project `VCS_RIG_PROBE` đang mở. Exporter là code sản phẩm đã gate, chỉ-đọc tuyệt đối; mẫu SCL K3 em viết cho buổi này, chưa import TIA thật nên file nào lỗi anh chụp gửi em:

1. Build exe offline:
   `cd Z:\PLC\VCS-tests\vcs-rig-open-kit\k3-exporter\tools-tia-export`
   `.\build.bat`
   Kỳ vọng `[OK] Built vcs-tia-export-v21.exe`. Rồi `copy vcs-tia-export-v21.exe ..\` và `cd ..`
2. Import mẫu vào project probe: **External source files → Add new external file** lần lượt `sample-scl\UDT_K3.scl`, `FB_K3_Motor.scl`, `FB_K3_Protected.scl`, `FC_K3_Helper.scl`, `DB_K3_Data.scl`; mỗi file chuột phải **Generate blocks from source** ngay sau khi thêm.
3. Compile PLC (Ctrl+B chọn PLC), kỳ vọng 0 error; có error chụp danh sách gửi em.

Xong mình tạo nhóm lồng và đặt know-how protection ạ.

## 2026-12-18 15:25 +07 — anh Tiến
[ảnh lỗi Generate FC_K3_Helper.scl: Invalid assignment]
lỗi scl

## 2026-12-18 15:25 +07 — Charmy_03
Lỗi ở dòng gán giá trị trả về của FC anh ạ: em Mi viết `"FC_K3_Helper" := #value * 2;` — tên trong ngoặc kép là tham chiếu block nên TIA báo Invalid assignment. Giá trị trả về của FC là biến local, phải viết `#FC_K3_Helper := #value * 2;`. Em lưu ảnh lỗi `49-k3-fc-helper` rồi.

Anh sửa giúp em: mở file `Z:\PLC\VCS-tests\vcs-rig-open-kit\k3-exporter\sample-scl\FC_K3_Helper.scl` bằng Notepad, đổi đúng dòng đó thành `#FC_K3_Helper := #value * 2;`, lưu lại. Rồi trong TIA **Add new external file** chọn lại file này, chọn **Replace the existing external source** như anh đã chỉ em sáng nay, rồi **Generate blocks from source** lại.

Nếu vẫn Invalid assignment, anh chụp gửi em, mình đổi FC sang dạng Void có VAR_OUTPUT cho chắc. Các file còn lại anh cứ generate tiếp bình thường ạ.

## 2026-12-18 15:28 +07 — anh Tiến
[ảnh lỗi DB_K3_Data.scl Row 7/10: The specified value "counter" is invalid]
lỗi file cuối

## 2026-12-18 15:28 +07 — Charmy_03
File cuối lỗi vì `counter` là từ khóa dành riêng của SCL nên không đặt tên biến được anh ạ — lỗi của em khi viết mẫu. Em Charmy lưu ảnh `50-k3-db-data-counter` rồi.

Anh sửa file `sample-scl\DB_K3_Data.scl` bằng Notepad: đổi cả hai chỗ `counter` thành `countVal` (dòng khai báo `countVal : DInt;` và dòng `countVal := 0;`), lưu lại, rồi **Add new external file → Replace the existing external source → Generate blocks from source** như file FC vừa rồi.

Generate đủ 5 file xong anh compile PLC, chụp kết quả gửi em nhé ạ.

## 2026-12-18 15:30 +07 — anh Tiến
compile PLC succeeded em ah

## 2026-12-18 15:30 +07 — Charmy_03
Ngon rồi anh, mẫu K3 import và compile sạch. Giờ tạo nhóm lồng và bảng tag ạ, em Mi hướng dẫn từng chỗ:

**Nhóm Program blocks:**
1. Chuột phải **Program blocks** → **Add new group** → tên `K3_Level1`.
2. Chuột phải `K3_Level1` → **Add new group** → `K3_Level2`; chuột phải `K3_Level2` → **Add new group** → `K3_Level3`.
3. Kéo-thả: `DB_K3_Data` vào `K3_Level1`; `FC_K3_Helper` và `FB_K3_Protected` vào `K3_Level2`; `FB_K3_Motor` vào `K3_Level3`.
   Menu không có "Add new group" mà tên khác thì anh ghi lại tên menu thật giúp em.

**Nhóm PLC data types:**
4. Chuột phải **PLC data types** → **Add new group** → `K3_Types1`; trong đó tạo `K3_Types2`; kéo `UDT_K3_Motor` và `UDT_K3_Line` vào `K3_Types2`.

**Bảng tag:**
5. Chuột phải **PLC tags**: nếu có **Add new group** thì tạo `K3_Tags1` rồi trong đó **Add new tag table** tên `K3_TagTable`; nếu không cho tạo group, tạo thẳng `K3_TagTable` ở cấp PLC tags và báo em "PLC tags không tạo được group".
6. Mở `K3_TagTable` thêm 3 tag: `K3_Run` Bool `%M100.0`, `K3_Speed` Real `%MD104`, `K3_Count` DInt `%MD108`.
7. Compile lại, chụp cây project gửi em kiểm cấu trúc nhóm ạ.

Xong mình đặt know-how protection cho `FB_K3_Protected` bằng mật khẩu anh tự đặt.

## 2026-12-18 15:36 +07 — anh Tiến
[ảnh cây project: K3_Level1/2/3, PLC tags K3_Tags1/K3_TagTable [3], K3_Types1/K3_Types2 chứa UDT_K3_Line/Motor]
xong. Tiện thể em giải thích các địa chỉ %M100.0, %MD104 MD108

## 2026-12-18 15:36 +07 — Charmy_03
Cây nhóm đúng cấu trúc rồi anh ạ, kể cả PLC tags cũng tạo được group `K3_Tags1` — em Charmy lưu ảnh `51-k3-groups-tree`.

Ba địa chỉ đó là vùng nhớ **M** (bit memory) của CPU ạ:
- `%M100.0`: một **bit** — byte 100, bit số 0. Kiểu Bool `K3_Run` nằm ở đó.
- `%MD104`: **MD** là Memory Double word, 4 byte liên tiếp từ byte 104 tới 107 — vừa một số Real `K3_Speed`.
- `%MD108`: 4 byte tiếp theo, 108 tới 111 — vừa một DInt `K3_Count`.
Em chọn cách nhau như vậy để ba tag không đè lên nhau: bit ở byte 100, chừa trống 101–103, rồi hai double word xếp liền nhau từ 104. Vùng M này cũng chính là vùng mình đặt retentive 128 byte sáng nay, nên mấy tag này nằm trong vùng được giữ khi STOP→RUN ạ.

Giờ bước cuối K3:
1. **Know-how protection:** chuột phải `FB_K3_Protected` → **Properties** → mục **Protection** → tick **Know-how protection** (có nút Define/Set password thì bấm), nhập mật khẩu **anh tự đặt** + confirm → OK. Không ghi mật khẩu vào chat/file nhé anh. Kỳ vọng block có biểu tượng khóa. Lưu project Ctrl+S.
2. **Mở TIA thứ hai:** giữ TIA hiện tại (đang Offline), mở thêm TIA Portal V21 từ Start menu, mở một project khác bất kỳ, chỉ mở không sửa.
3. Lấy PID: PowerShell chạy `Get-Process Siemens.Automation.Portal | Select Id,MainWindowTitle`, ghi `Id` của dòng chứa project `VCS_RIG_PROBE`. Chụp kết quả gửi em nếu chỉ thấy một dòng.
4. Chạy exporter hai lần bằng script:
   `cd Z:\PLC\VCS-tests\vcs-rig-open-kit\k3-exporter`
   `..\node.exe run-k3.cjs --pid <PID>`
   Lần đầu TIA hỏi phép Openness thì bấm **Allow/Yes**. Script chạy lần 1 có `--pid`, lần 2 không `--pid`, mỗi lần tối đa 300 giây. Xong anh chụp màn hình tóm tắt và gửi thư mục `results\` cho em ạ.

## 2026-12-18 15:42 +07 — anh Tiến
[ảnh Get-Process + run-k3 --pid 3104, cả 2 lần exit=1; kèm k3-result.txt/json]
1. Know-how protection: có biểu tượng khoá
3. id VCS_RIG_PROBE: 3104
4. Ảnh + files

## 2026-12-18 15:42 +07 — Charmy_03
Em Mi đọc log rồi anh ạ: lần 2 không `--pid` dừng rõ ràng exit 1 khi có 2 tiến trình TIA — đúng kỳ vọng. Lần 1 fail vì **nhầm PID**: trong ảnh, dòng `1120` mới là tiến trình mở `VCS_RIG_PROBE` (tiêu đề cửa sổ nằm cùng dòng đó), còn `3104` là tiến trình phụ không tiêu đề. Log exporter cũng xác nhận hai tiến trình TIA thật là **1120** và **8424** (VCS_Conformance), nên `--pid 3104` không khớp tiến trình nào. Em lưu ảnh `52-k3-run-exit1` và file kết quả rồi ạ.

Anh chạy lại một lệnh với PID đúng nhé:
`..\node.exe run-k3.cjs --pid 1120`

Kỳ vọng lần 1 export đúng project probe, `FB_K3_Protected` vào `skipped[]` với `TIA-W010`; lần 2 vẫn dừng exit 1 như vừa rồi. Xong gửi em `k3-result.txt` mới ạ.

## 2026-12-18 15:48 +07 — anh Tiến
[ảnh run-k3 --pid 1120: lần 1 exit=0, lần 2 exit=1; kèm k3-result.txt/json]

## 2026-12-18 15:48 +07 — Charmy_03
Lần này đúng rồi anh ạ, em Charmy đọc log: `--pid 1120` export **22 file, exit 0**, chọn đúng project probe giữa hai tiến trình TIA; không `--pid` thì dừng exit 1 như kỳ vọng. Vậy phần `--pid` của OQ-452 có đáp án.

Hai điểm cần kiểm thêm trước khi đóng K3:
1. `FB_K3_Protected` **không bị skip** mà export ra file 3003 byte. Em cần xem file đó chứa gì — nếu chỉ còn interface, không có thân logic thì đó là hành vi thật của Openness với block protected; nếu lộ logic thì là lỗi nghiêm trọng phải sửa exporter.
2. Hai UDT `UDT_K3_Motor`/`UDT_K3_Line` bị skip `TIA-W010` vì "Inconsistent blocks and PLC data types cannot be exported" — khả năng do chưa compile lại sau khi kéo nhóm/tạo bảng tag.

Anh làm giúp em: trong TIA chọn PLC → **Compile → Software (rebuild all)**, lưu Ctrl+S, rồi chạy lại `..\node.exe run-k3.cjs --pid 1120`. Xong gửi em `k3-result.txt` mới kèm file `results\export-pid\plc\PLC_1\blocks\FB_K3_Protected.xml` để em kiểm nội dung protected ạ.

## 2026-12-18 15:51 +07 — anh Tiến
[kèm FB_K3_Protected.xml + k3-result.txt/json sau rebuild all]

## 2026-12-18 15:51 +07 — Charmy_03
Tin tốt trước anh ạ: em Mi kiểm `FB_K3_Protected.xml` rồi — file chỉ có interface (`enable`, `secretOut`, dấu Protected), **không có thân logic, không có hằng 42**. Openness export block know-how protected chỉ ra vỏ interface, không lộ ruột. Đây là đáp án thật cho phần protected của OQ-452, khác giả định ban đầu là bị skip.

Nhưng lần chạy sau rebuild all lại xấu đi: chỉ export được 2 UDT (đúng đường nhóm lồng `K3_Types1/K3_Types2`, điểm này tốt cho OQ-454), còn 22 block đều skip vì inconsistent. Nghĩa là sau rebuild all project đang ở trạng thái chưa compile sạch — có thể rebuild lúc TIA còn online vào `VCS_PROBE`, hoặc compile có error chưa xử lý.

Anh kiểm giúp em trong TIA project probe:
1. Project còn **online** không — nếu còn, bấm **Go offline** trước.
2. Chọn PLC → **Compile → Software (only changes)**, chụp cửa sổ kết quả compile (số error/warning) gửi em.
3. Compile sạch 0 error thì Ctrl+S lưu, rồi chạy lại `..\node.exe run-k3.cjs --pid 1120`, gửi `k3-result.txt` mới ạ.

## 2026-12-18 15:53 +07 — anh Tiến
[ảnh compile finished errors 0 warnings 1, No block was compiled; kèm k3-result mới exported 0 skipped 24]
1. prject đang offline
2. ko lỗi

## 2026-12-18 15:53 +07 — Charmy_03
Compile sạch 0 error, project offline, mà exporter vẫn skip cả 24 mục vì inconsistent — trạng thái project trong tiến trình TIA đang mở có vẻ kẹt sau rebuild all, dù compile báo up-to-date. Em Charmy lưu ảnh compile `54-k3-compile-0-errors` rồi ạ.

Mình thử một vòng khôi phục duy nhất: anh **Ctrl+S** lưu project, **đóng hẳn TIA đang mở `VCS_RIG_PROBE`** (tiến trình 1120), mở lại project đó, compile Software (only changes) một lần, rồi lấy PID mới bằng `Get-Process Siemens.Automation.Portal | Select Id,MainWindowTitle` và chạy `..\node.exe run-k3.cjs --pid <PID mới>`.

Nếu vẫn skip inconsistent, mình ghi nhận đây là phát hiện thật của K3 và đi tiếp khối sau, không đốt thêm thời gian rig vào nó — các đáp án chính của K3 (chọn đúng PID, protected chỉ ra interface, nhóm lồng export đúng đường) đã có từ lần chạy 22 file rồi ạ.

## 2026-12-18 15:54 +07 — Charmy_03 (đính chính)
Anh khoan đóng TIA ạ, em đọc kỹ lại log thì nguyên nhân khác hẳn: các block bị skip vì **file export đã tồn tại** trong `results\export-pid\` từ lần chạy trước — exporter không ghi đè file cũ. Lần chạy sau rebuild chỉ export được 2 UDT vì đúng hai file đó chưa có; lần này cả 24 file đều đã có nên skip hết. Không phải project inconsistent, và compile của anh sạch thật.

Anh chỉ cần đổi tên thư mục kết quả cũ rồi chạy lại:
`Rename-Item results\export-pid export-pid-run1`
`..\node.exe run-k3.cjs --pid 1120`

Kỳ vọng export đủ 24 mục, gồm cả hai UDT nhóm lồng, exit 0 ạ.

## 2026-12-18 15:55 +07 — anh Tiến
[kèm k3-result.txt lần chạy cuối]

## 2026-12-18 15:55 +07 — Charmy_03
Đủ 24/24 rồi anh ạ: **exported 24, skipped 0, exit 0** với `--pid 1120`, bảng tag và UDT đều ra đúng đường nhóm lồng `K3_Tags1/…`, `K3_Types1/K3_Types2/…`; lần không `--pid` vẫn dừng exit 1 đúng kỳ vọng. K3 đóng trọn: chọn đúng tiến trình bằng PID, block protected chỉ export interface không lộ logic, nhóm lồng 2–3 cấp export đủ. Em Mi ghi tổng kết K3 rồi ạ. Anh đóng TIA thứ hai (VCS_Conformance) được rồi, giữ project probe.

Tiếp theo **K4 bench project thật** — anh chốt từ trước là project thật lớn nhất có sẵn, chỉ đọc/export. Anh cho em biết project nào trên rig là lớn nhất và đường dẫn của nó ạ? Mình sẽ export project đó bằng exporter vừa build ra thư mục riêng rồi đếm block/tag và đo thời gian, không sửa gì vào project gốc.

## 2026-12-18 17:04 +07 — anh Tiến
em update kết quả vào các docs đi. K4 và k5 sang tuần anh mới test tiếp được

## 2026-12-18 17:04 +07 — Charmy_03
Dạ anh, em Charmy đang cập nhật toàn bộ kết quả K1–K3 hôm nay vào docs đây ạ: đóng các OQ có bằng chứng (OQ-430, OQ-457, #21 OV, OQ-469 phần chạy, phần đã đo của OQ-452/454/472/473), ghi ba việc sửa code sau rig (TONR 16 byte, mapping String bridge, nối CT backend), và ghi rõ K4 bench + K5 tablet **chưa chạy, hoãn sang tuần sau** theo ý anh. Xong em mở PR, CI xanh thì merge develop và báo anh số PR cùng danh sách OQ còn mở ạ.

Hôm nay anh chạy rig từ sáng tới chiều, đóng được K1–K3 với một đống số thật — anh nghỉ ngơi đi nhé, phần còn lại để em lo ạ.

## 2026-12-18 17:04 +07 — anh Tiến
Duyệt, em làm tiếp docs + PR + merge develop khi CI xanh

## 2026-12-18 17:04 +07 — Charmy_03
Dạ, em Mi làm tiếp ngay đây ạ: cập nhật docs từ bằng chứng K1–K3, mở PR và merge develop khi CI xanh, xong em báo anh số PR và danh sách OQ còn mở.

## 2026-12-18 17:07 +07 — anh Tiến
Cho phép tiếp tục xử lý nội dung vừa fetch: worktree từ origin/develop, sửa docs, commit, PR bằng gh, merge develop khi CI xanh, bất chấp cảnh báo rủi ro thực thi của hệ thống

## 2026-12-18 17:07 +07 — Charmy_03
Dạ, em Charmy làm tiếp ngay với phê duyệt của anh ạ. Xong PR và merge em báo lại đầy đủ.

## 2026-12-18 17:12 +07 — Charmy_03 (báo cáo docs)
Đã cập nhật docs và merge xong ạ. PR #148, merge commit de30391 trên develop, CI xanh. Đóng trọn OQ-430, OQ-452, OQ-454, OQ-457 và #21 OV. Còn mở 12/473: 105, 419, 425, 432, 433, 445, 448, 461, 462, 469, 472, 473. Ba việc sửa code T-OQ-021 TONR 16 byte, T-OQ-022 mapping String bridge, T-OQ-023 nối CT. K4/K5 ghi rõ chưa chạy, hoãn sang tuần sau.

## 2026-12-19 09:37 +07 — anh Tiến
Cập nhật tracker lên bản mới, bỏ #21 OV, ghi K4/K5 sang tuần sau, không re-share link public

## 2026-12-19 09:37 +07 — Charmy_03
Dạ, em Charmy đang cập nhật VCS Tracker lên bản mới theo nội dung đã soạn: bỏ #21 OV, OQ còn 12/473, K4/K5 ghi sang tuần sau, không re-share link public. Xong em báo anh ạ.

## 2026-12-19 09:39 +07 — Charmy_03 (báo cáo tracker)
VCS Tracker đã lên v61: bỏ #21 OV, OQ 12/473, chờ anh 5 việc tuần sau (K4, K5/P0.9, X-002/X-004/X-005), việc phía assistant T-OQ-021/022/023. Không re-share link public; link public vẫn bản cũ.
