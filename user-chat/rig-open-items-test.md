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
