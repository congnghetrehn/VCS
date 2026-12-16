# T-003 — Hướng dẫn chạy Spike S3: TIA Openness export (SimaticML)

## Mục lục

- [0. T-003 là gì, xong thì được cái gì](#0-t-003-là-gì-xong-thì-được-cái-gì)
- [1. Cần chuẩn bị trước khi bắt đầu](#1-cần-chuẩn-bị-trước-khi-bắt-đầu)
- [2. Phần A — Kiểm tra phiên bản đã cài](#2-phần-a--kiểm-tra-phiên-bản-đã-cài)
  - [A1. TIA Portal là bản mấy?](#a1-tia-portal-là-bản-mấy)
  - [A2. Tài khoản Windows đã ở trong nhóm `Siemens TIA Openness` chưa?](#a2-tài-khoản-windows-đã-ở-trong-nhóm-siemens-tia-openness-chưa)
  - [A3. Giấy phép TIA còn không?](#a3-giấy-phép-tia-còn-không)
  - [A4. Tìm DLL Openness và thư mục XSD](#a4-tìm-dll-openness-và-thư-mục-xsd)
  - [A5. Kiểm tra .NET](#a5-kiểm-tra-net)
- [3. Phần B — Tạo dự án mẫu trong TIA Portal](#3-phần-b--tạo-dự-án-mẫu-trong-tia-portal)
  - [B1. Tạo project mới](#b1-tạo-project-mới)
  - [B2. Thêm CPU 1511-1 PN](#b2-thêm-cpu-1511-1-pn)
  - [B3. Tạo UDT `UDT_Motor`](#b3-tạo-udt-udt_motor)
  - [B4. Tạo DB standard `DB_Config` (GlobalDB, truy cập Standard)](#b4-tạo-db-standard-db_config-globaldb-truy-cập-standard)
  - [B5. Tạo DB standard thứ hai `DB_Alarm` (GlobalDB, Standard)](#b5-tạo-db-standard-thứ-hai-db_alarm-globaldb-standard)
  - [B6. Viết `FB_Motor` bằng SCL + DB instance optimized](#b6-viết-fb_motor-bằng-scl--db-instance-optimized)
  - [B7. Viết `FC_Calc` bằng SCL](#b7-viết-fc_calc-bằng-scl)
  - [B8. Viết `OB1` và `FB_Valve` bằng LAD](#b8-viết-ob1-và-fb_valve-bằng-lad)
  - [B9. Tạo bảng tag `Tags_Default`](#b9-tạo-bảng-tag-tags_default)
  - [B10. Bật simulation support rồi biên dịch (compile)](#b10-bật-simulation-support-rồi-biên-dịch-compile)
- [4. Phần C — Xuất nguồn SCL bằng TIA UI (không cần Openness)](#4-phần-c--xuất-nguồn-scl-bằng-tia-ui-không-cần-openness)
- [5. Phần D — Chương trình exporter C# (em viết, anh chạy)](#5-phần-d--chương-trình-exporter-c-em-viết-anh-chạy)
  - [D1. Gửi em 4 thông tin (sau khi xong Phần A)](#d1-gửi-em-4-thông-tin-sau-khi-xong-phần-a)
  - [D2. Em viết chương trình — nó làm gì?](#d2-em-viết-chương-trình--nó-làm-gì)
  - [D3. Anh chạy chương trình như thế nào?](#d3-anh-chạy-chương-trình-như-thế-nào)
- [6. Phần E — Các phép đo và bảng ghi kết quả](#6-phần-e--các-phép-đo-và-bảng-ghi-kết-quả)
- [7. Phần F — Dán kết quả về đâu](#7-phần-f--dán-kết-quả-về-đâu)
- [8. Xử lý lỗi thường gặp](#8-xử-lý-lỗi-thường-gặp)
- [9. Checklist cuối](#9-checklist-cuối)
- [10. Ghi chú](#10-ghi-chú)
- [11. Nhánh V21 (bắt buộc) — chạy lại T-003 trên TIA V21](#11-nhánh-v21-bắt-buộc--chạy-lại-t-003-trên-tia-v21)
  - [11.1 Phần A' — Kiểm tra phiên bản V21](#111-phần-a--kiểm-tra-phiên-bản-v21)
  - [11.2 Phần B' — Tạo dự án mẫu mới trên V21 (KHÔNG mở project V19 bằng V21)](#112-phần-b--tạo-dự-án-mẫu-mới-trên-v21-không-mở-project-v19-bằng-v21)
  - [11.3 Phần C' — Xuất nguồn SCL bằng TIA UI (như Phần C)](#113-phần-c--xuất-nguồn-scl-bằng-tia-ui-như-phần-c)
  - [11.4 Phần D' — Exporter build theo DLL V21 (song song bản V19)](#114-phần-d--exporter-build-theo-dll-v21-song-song-bản-v19)
  - [11.5 Phần E' — Đo và đối chiếu V19 vs V21](#115-phần-e--đo-và-đối-chiếu-v19-vs-v21)
  - [11.6 Bảng ghi kết quả nhánh V21 (chép bảng này, đừng sửa bảng V19)](#116-bảng-ghi-kết-quả-nhánh-v21-chép-bảng-này-đừng-sửa-bảng-v19)

> **Đối tượng:** anh Tiến — đã có TIA Portal V19 Update 3 và PLCSIM
> Advanced V6.0 Update 1 trên máy Windows (đo ở docs/OWNER-INBOX.md/T-002),
> đã tạo dự án TIA và tải chương trình xuống PLCSIM, nhưng **chưa dùng
> TIA Openness bao giờ**. Hướng dẫn này viết cho người bắt đầu từ đó: mọi
> bước đều có thao tác cụ thể, không giả định anh biết trước. Chỗ nào phụ
> thuộc đúng bản cài của anh thì ghi rõ "kiểm tra theo bản của anh" — đừng
> đoán, cứ chụp màn hình gửi em.
>
> **Nguồn sự thật:** docs/OWNER-INBOX.md/T-003, docs/SPIKES.md/S3,
> docs/specs/M5-plcsim-s7-simaticml-spec.md/§8 (công cụ xuất),
> docs/specs/M5-plcsim-s7-simaticml-spec.md/§9 (importer, đầu vào/đầu ra),
> docs/specs/M5-plcsim-s7-simaticml-spec.md/Phụ lục C (phần tử SimaticML —
> **định hướng, không phải đặc tả**; bắt buộc đối chiếu XSD + mẫu thật).
> Mọi tên API, tên nhóm Windows, tên phần tử XML trong file này đều lấy
> từ đó. **API Openness khác nhau giữa các bản TIA chính** — em chỉ viết
> exporter sau khi anh gửi đúng số bản + đường dẫn DLL ở bước D1.

## 0. T-003 là gì, xong thì được cái gì

**Mục đích** (docs/OWNER-INBOX.md/T-003): biết **SimaticML ở bản TIA của
anh trông thế nào**, để viết parser. Đây là thí nghiệm **chặn
docs/STATE.md/P5.7** (importer SimaticML): nếu không có ≥ 10 file mẫu thật
+ XSD của đúng bản TIA thì không được viết parser từ trí nhớ
(docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.3) — nên làm sớm, **ước
tính 1 ngày**.

**Xong T-003 nghĩa là có đủ 4 thứ:**

| # | Kết quả cần có | Dùng để làm gì sau này |
|---|---|---|
| 1 | **≥ 10 file SimaticML** (.xml) xuất từ dự án mẫu: SCL + LAD + DB standard + DB optimized + UDT + bảng tag | Fixture thật cho importer docs/STATE.md/P5.7; parser đối chiếu mẫu thật, không bịa cấu trúc |
| 2 | Biết **khác biệt DB standard vs DB optimized** trong XML (`MemoryLayout`, offset) | Importer tính đúng offset DB standard, dùng `sym:` cho DB optimized |
| 3 | Biết **SCL trong SimaticML trông thế nào** (dạng token `StructuredText`) và **LAD trông thế nào** (dạng `FlgNet`) | Importer dựng lại SCL → parser M1; chuyển FlgNet → IR |
| 4 | Biết **đường dẫn XSD** của bản TIA anh đang cài + **manifest** exporter cần có | Parser validate XML theo đúng schema bản đó; mọi file xuất ra đều có nguồn gốc rõ ràng |

**Anh làm phần nào, em làm phần nào:**

| Người làm | Việc |
|---|---|
| Anh | Kiểm tra TIA + nhóm Windows + DLL Openness, tạo dự án mẫu, xuất nguồn SCL bằng TIA UI, chạy exporter, gửi file kết quả |
| Em (AI) | Viết chương trình exporter C# theo đúng DLL của bản TIA anh đang cài, đọc file XML anh gửi, ghi phát hiện vào `docs/facts/simaticml-*.md` + `docs/spikes/S3-*.md` |

## 1. Cần chuẩn bị trước khi bắt đầu

- [ ] Máy Windows (máy anh đang dùng, repo ở `F:\Coding\vcs`).
- [ ] **TIA Portal V19 Update 3** đã cài (bản anh đã dùng ở
      docs/OWNER-INBOX.md/T-002 — nếu đã đổi bản thì báo em số bản mới).
- [ ] Quyền admin trên máy (để thêm tài khoản vào nhóm Windows nếu chưa có).
- [ ] Khoảng 1 ngày rảnh, làm theo đúng thứ tự A → B → C → D → E.
- [ ] Dự án T-002 (`VCS_S2_Hello`) vẫn còn — **không cần mở lại**, T-003
      dùng dự án mẫu mới `VCS_S3_Openness` (tránh lẫn file đo của 2 spike).
- [ ] **Không cần** mua thêm gì trước khi làm xong Phần A — Openness đi
      kèm TIA Portal, không phải mua riêng; nếu thiếu quyền hay thiếu DLL,
      dừng lại và báo em, đừng mua vội.

> **Bài học từ lần trước (docs/open-questions.md/OQ-074):** đừng đặt dự án
> ở đường dẫn có dấu cách — shell chẻ đối số và test lỗi. Mọi thư mục
> trong hướng dẫn này đều dùng đường dẫn ngắn, không dấu cách, vd
> `F:\Coding\VCS_S3_Openness`.

## 2. Phần A — Kiểm tra phiên bản đã cài

Làm phần này trước, mất khoảng 15 phút. **Ghi lại mọi số bản anh thấy**
— em cần đúng số bản để viết exporter (API Openness **không tương thích
giữa các phiên bản chính**, phải build theo đúng DLL của bản anh cài).

### A1. TIA Portal là bản mấy?

1. Mở **TIA Portal**.
2. Menu **Help → Installed software** (hoặc **Help → About**).
3. Ghi lại: **TIA Portal V__** (kỳ vọng: **V19 Update 3**, như ở
   docs/OWNER-INBOX.md/T-002 — nếu khác thì ghi đúng bản anh thấy).
4. Ghi lại luôn **phiên bản firmware** có sẵn cho CPU 1511-1 PN khi thêm
   thiết bị ở Phần B.

### A2. Tài khoản Windows đã ở trong nhóm `Siemens TIA Openness` chưa?

Openness chỉ cho phép tài khoản thuộc nhóm Windows **`Siemens TIA
Openness`** gọi API (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.1).
Nhóm này khác nhóm `PlcSimUsers` của T-002 — phải kiểm tra riêng.

1. Nhấn `Win + R`, gõ `lusrmgr.msc`, Enter (cần quyền admin).
2. Vào **Groups**, tìm nhóm **`Siemens TIA Openness`**.
   - Nếu **không thấy nhóm này**: TIA chưa cài thành phần Openness —
     dừng ở đây, báo em (có thể cần sửa lại cài đặt TIA, tick thêm
     "TIA Openness" trong installer).
   - Nếu thấy nhóm: mở nhóm, xem tài khoản Windows của anh có trong danh
     sách **Members** không.
3. Nếu chưa có: bấm **Add**, thêm tài khoản của anh vào nhóm, rồi
   **đăng xuất / đăng nhập lại Windows** (nhóm mới chỉ có hiệu lực sau
   khi đăng nhập lại).
4. Ghi lại: nhóm **có / không**, tài khoản **đã ở trong nhóm / vừa thêm**.

> Nhóm `PlcSimUsers` (T-002) vẫn giữ nguyên — 2 nhóm độc lập, không thay
> thế nhau.

### A3. Giấy phép TIA còn không?

1. Mở **Automation License Manager** (Start menu → Siemens Automation →
   Automation License Manager).
2. Xem mục **TIA Portal** (hoặc `STEP 7 Professional`): ghi lại loại
   giấy phép và hạn (nếu là trial thì ghi ngày hết hạn).
3. Ghi lại luôn giấy phép **PLCSIM Advanced** còn không — không bắt buộc
   cho T-003 (spike này chỉ cần TIA Offline, không cần PLCSIM), nhưng
   biết để khỏi lẫn với vụ trial hết ~22/12/2026 ở T-002.

### A4. Tìm DLL Openness và thư mục XSD

1. Mở File Explorer, vào thư mục cài TIA (thường là):

   ```text
   C:\Program Files\Siemens\Automation\Portal V19\PublicAPI\V19\
   ```

   (Đổi `V19` theo đúng bản anh thấy ở bước A1.)
2. Ghi lại: trong thư mục đó có file **`Siemens.Engineering.dll`** không,
   và **số phiên bản** của nó (chuột phải → Properties → Details → File
   version, vd `19.0.x.x`).
3. Trong cùng thư mục cài TIA (hoặc thư mục con `PublicAPI`), tìm các
   file **`.xsd`** (schema của SimaticML): gõ `*.xsd` vào ô Search của
   File Explorer khi đang ở thư mục `C:\Program Files\Siemens\Automation\Portal V19\`.
   Ghi lại: **đường dẫn đầy đủ** của (các) file `.xsd` tìm thấy, và tên
   file (vd có tên chứa `SimaticML` hay `Openness` không).
   - Nếu **không tìm thấy file `.xsd` nào**: ghi rõ "không thấy" — em sẽ
     tra lại vị trí schema theo manual bản V19, đừng đoán.
   - **DLL và XSD của Siemens không được phân phối lại**
     (docs/specs/M5-plcsim-s7-simaticml-spec.md/§3) — em chỉ cần biết
     **tên file, số bản và đường dẫn**, không cần anh gửi file DLL/XSD.
4. Tìm tài liệu **"TIA Portal Openness — Function Manual"** (PDF hoặc
   HTML) trong thư mục cài đặt hoặc Start menu. Ghi lại có tìm thấy
   không; nếu có, em sẽ đối chiếu tên API với manual đó.

### A5. Kiểm tra .NET

Exporter viết bằng .NET Framework (như console T-002: net48, csc.exe,
C# 5). Chạy trong **PowerShell**:

```powershell
dotnet --list-sdks
```

Ghi lại kết quả (để em biết build exporter bằng công cụ nào trên máy
anh). Nếu máy chưa có .NET SDK thì vẫn build được bằng `csc.exe` có sẵn
trong .NET Framework (như T-002) — cứ gửi kết quả rồi em quyết.

## 3. Phần B — Tạo dự án mẫu trong TIA Portal

Dự án mẫu tên **`VCS_S3_Openness`**, CPU **1511-1 PN** (giống T-002 để
khỏi học thêm phần cứng mới). Dự án này cố tình chứa **đủ 6 loại đối
tượng** mà importer docs/STATE.md/P5.7 phải xử lý: SCL, LAD, DB
standard, DB optimized, UDT, bảng tag. Tổng cộng xuất ra được **10 file
SimaticML** (xem Phần E).

> **Quy tắc vàng:** dự án mẫu chỉ chứa khối **tự viết**, không copy khối
> thật của khách hàng, không bật **know-how protection** cho các khối
> chính (trừ 1 khối thử riêng ở bước E9, tùy chọn). Dữ liệu khách hàng
> không vào spike này (docs/OWNER-INBOX.md/D-003).

### B1. Tạo project mới

1. Mở **TIA Portal** → **Create new project**.
2. Project name: **`VCS_S3_Openness`**.
3. Path: **`F:\Coding`** (đường dẫn ngắn, không dấu cách).
4. Nhấn **Create**.

### B2. Thêm CPU 1511-1 PN

1. **Add new device** → **Controllers** → **SIMATIC S7-1500** →
   **CPU** → **CPU 1511-1 PN** (chọn đúng firmware anh thấy ở bước A1).
2. Device name để mặc định **`PLC_1`** (exporter ở Phần D sẽ tìm đúng
   tên này — nếu anh đổi tên thì báo em tên mới). **Lưu ý — `PLC_1` là
   tên CPU (device item) bên trong station, không phải tên station:**
   Openness đọc `Project.Devices[].Name` thì được tên station (vd
   `S7-1500/ET200MP station_1`, tên mặc định TIA đặt khi thêm CPU) —
   tên station khác `PLC_1` là bình thường, không cần đổi; exporter
   (bản v2 trở đi) tìm CPU `PLC_1` trong `Device.Items` của station rồi
   mới lấy software. TIA đặt tên PLC software theo tên CPU item, không
   theo tên station.
3. **Không** cần cấu hình IP hay tải chương trình xuống PLC ở spike này
   (T-003 chỉ xuất file, không chạy PLC).

### B3. Tạo UDT `UDT_Motor`

1. Trong Project tree: **PLC_1 → PLC data types → Add new data type**,
   tên **`UDT_Motor`**.
2. Khai báo 5 thành viên (kiểu và thứ tự này cố tình để đo layout):

   | Tên | Kiểu dữ liệu | Ghi chú |
   |---|---|---|
   | `Cmd_Start` | Bool | Lệnh chạy |
   | `Cmd_Stop` | Bool | Lệnh dừng |
   | `Running` | Bool | Đang chạy |
   | `Fault` | Bool | Lỗi |
   | `Speed` | Real | Tốc độ đặt (vd 1500.0) |

3. Lưu (Ctrl+S).

### B4. Tạo DB standard `DB_Config` (GlobalDB, truy cập Standard)

1. **PLC_1 → Program blocks → Add new block → Data block (DB)**,
   tên **`DB_Config`**, Type: **Global DB**.
2. **Quan trọng — chọn kiểu truy cập Standard:** trong hộp thoại tạo DB,
   bỏ tick **"Optimized block access"** (để DB ở chế độ **Standard** —
   DB này dùng để đo xem SimaticML thể hiện offset tuyệt đối thế nào).
3. Khai báo:

   | Tên | Kiểu dữ liệu | Giá trị khởi tạo |
   |---|---|---|
   | `Motor` | `UDT_Motor` | (mặc định) |
   | `Speed_Setpoint` | Real | 1500.0 |
   | `Count` | DInt | 0 |

4. Lưu.

### B5. Tạo DB standard thứ hai `DB_Alarm` (GlobalDB, Standard)

1. Tạo DB **`DB_Alarm`**, Type: Global DB, **bỏ tick "Optimized block
   access"** (Standard).
2. Khai báo 3 thành viên Bool: `Alarm_High`, `Alarm_Low`, `Ack`.
3. Lưu.

### B6. Viết `FB_Motor` bằng SCL + DB instance optimized

1. **Add new block → Function block (FB)**, tên **`FB_Motor`**,
   Language: **SCL**.
2. Interface — Input: `Start` (Bool), `Stop` (Bool), `Permissive`
   (Bool); Output: `Running` (Bool); Static: `Seal` (Bool).
3. Thân SCL (logic seal giống FB_Motor của M1 — nhả `Start` không dừng
   motor, chỉ `Stop` mới dừng):

   ```scl
   #Seal := (#Start AND #Permissive) OR (#Seal AND NOT #Stop);
   #Running := #Seal;
   ```

4. Tạo DB instance: khi chèn FB vào OB1 ở bước B8, TIA hỏi tạo
   instance DB — đặt tên **`DB_Motor_Inst`**, để mặc định
   **"Optimized block access" được tick** (DB instance này ở chế độ
   **Optimized** — cặp đối chứng với `DB_Config` ở B4).
5. Lưu.

### B7. Viết `FC_Calc` bằng SCL

1. **Add new block → Function (FC)**, tên **`FC_Calc`**, Language:
   **SCL**.
2. Interface — Input: `A` (Int), `B` (Int); Return: `FC_Calc` (Int).
3. Thân:

   ```scl
   #FC_Calc := #A + #B;
   ```

4. Lưu.

### B8. Viết `OB1` và `FB_Valve` bằng LAD

1. Mở **OB1** (đã có sẵn khi thêm CPU), Language: **LAD**.
2. **Network 1** — gọi `FB_Motor` với instance `DB_Motor_Inst`:
   chèn box **Call** → chọn `FB_Motor`, instance DB `DB_Motor_Inst`,
   nối chân: `Start` ← `%I0.0`, `Stop` ← `%I0.1`, `Permissive` ←
   `%M0.0`, `Running` → `%Q0.0`.
3. **Network 2** — gọi `FC_Calc`: chèn box Call → `FC_Calc`, nối `A` ←
   `%MW10`, `B` ← `10`, kết quả → `%MW12`.
4. **Add new block → Function block (FB)**, tên **`FB_Valve`**,
   Language: **LAD**. Interface — Input: `Open_Cmd` (Bool),
   `Close_Cmd` (Bool); Output: `Opened` (Bool).
5. Trong `FB_Valve`, **Network 1**: contact `#Open_Cmd` → coil
   `#Opened`; **Network 2**: contact `#Close_Cmd` (thường đóng) nối
   tiếp contact `#Opened` → coil `#Opened` (tự giữ — seal kiểu LAD).
6. Tạo instance DB cho `FB_Valve` khi cần: đặt tên **`DB_Valve_Inst`**,
   để mặc định **Optimized** (tick "Optimized block access").
7. Lưu tất cả.

### B9. Tạo bảng tag `Tags_Default`

1. **PLC_1 → PLC tags → Show all tags** (bảng mặc định) — đổi tên bảng
   thành **`Tags_Default`** nếu TIA cho đổi, không thì giữ tên mặc định
   và báo em tên thật.
2. Thêm 6 tag:

   | Name | Data type | Logical address |
   |---|---|---|
   | `Start_PB` | Bool | %I0.0 |
   | `Stop_PB` | Bool | %I0.1 |
   | `Reset_PB` | Bool | %I0.2 |
   | `Motor_Run` | Bool | %Q0.0 |
   | `Perm_OK` | Bool | %M0.0 |
   | `Speed_SP` | Real | %MD10 |

3. Lưu.

### B10. Bật simulation support rồi biên dịch (compile)

1. **Project Properties → Protection** → tick **"Support simulation
   during block compilation"** (bài học T-002: không tick thì tải xuống
   PLCSIM lỗi; ở T-003 tuy không tải xuống nhưng cứ bật cho dự án mẫu
   đồng nhất với T-002).
2. Chuột phải **PLC_1 → Compile → Hardware and software (only
   changes)**.
3. Kết quả phải là **0 errors, 0 warnings**. Nếu có lỗi, chụp lỗi gửi
   em (đừng sửa bừa — lỗi compile là dữ liệu).
4. **Lưu project** (Ctrl+S). **Để TIA ở chế độ Offline** trong suốt
   spike này — exporter ở Phần D **không chạy được khi TIA đang online**
   (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.1).

**Kiểm kê sau Phần B** (đối chiếu trước khi sang Phần C):

| Loại | Tên | Ngôn ngữ / kiểu truy cập |
|---|---|---|
| OB | `OB1` | LAD |
| FB | `FB_Motor` | SCL |
| FB | `FB_Valve` | LAD |
| FC | `FC_Calc` | SCL |
| DB (Global) | `DB_Config` | Standard |
| DB (Global) | `DB_Alarm` | Standard |
| DB (Instance) | `DB_Motor_Inst` | Optimized |
| DB (Instance) | `DB_Valve_Inst` | Optimized |
| UDT | `UDT_Motor` | — |
| Bảng tag | `Tags_Default` | 6 tag |

## 4. Phần C — Xuất nguồn SCL bằng TIA UI (không cần Openness)

Bước này làm **trước** khi chạy exporter, để có bản đối chiếu độc lập:
nguồn `.scl` do TIA tự sinh ("Generate source") sẽ được so với SCL
dạng token trong SimaticML ở Phần E (E6). LAD/FBD không có dạng nguồn
(docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.1) nên chỉ làm cho 2 khối
SCL.

1. Trong Project tree, chuột phải **`FB_Motor` → Generate source from
   block** (tên menu theo đúng bản V19 của anh — nếu không thấy thì
   chụp menu chuột phải gửi em).
2. Lưu file nguồn vào **`F:\Coding\VCS_S3_Export\sources\FB_Motor.scl`**.
3. Làm tương tự cho **`FC_Calc`** → `F:\Coding\VCS_S3_Export\sources\FC_Calc.scl`.
4. Mở 2 file `.scl` bằng Notepad, kiểm tra nhanh: nội dung có đúng SCL
   anh đã viết ở B6/B7 không (kèm thêm phần khai báo interface do TIA
   sinh ra).
5. Ghi lại: 2 file `.scl` đã có, tổng số dòng mỗi file (để đối chiếu ở
   E6). **Không sửa** nội dung 2 file này — chúng là ground truth.

## 5. Phần D — Chương trình exporter C# (em viết, anh chạy)

Phần này **anh không cần viết code**. Em viết chương trình console C#
theo đúng DLL Openness của bản TIA anh đang cài. Anh chỉ cần gửi em 4
thông tin ở bước D1, rồi chạy file `.exe` em đưa ở bước D3.

> **Mã nguồn exporter sẽ commit:** sau khi chạy xong, exporter (`.cs` +
> `build.bat` + `README.md`) sẽ được đưa vào `docs/test/T-003/` theo mẫu
> console T-002 (`docs/test/T-002/v1/` … `v4/`). Build bằng `build.bat`
> (csc.exe, C# 5, net48, x64) trên máy Windows.

### D1. Gửi em 4 thông tin (sau khi xong Phần A)

1. **Số bản TIA + số bản DLL:** kết quả bước A1 và A4 — vd `TIA V19
   Update 3`, `Siemens.Engineering.dll` File version `19.0.x.x`.
2. **Đường dẫn đầy đủ tới `Siemens.Engineering.dll`** (bước A4.1) và
   **đường dẫn các file `.xsd`** tìm thấy (bước A4.3).
3. **Nhóm Windows:** tài khoản đã ở trong nhóm `Siemens TIA Openness`
   chưa (bước A2).
4. **Kết quả `dotnet --list-sdks`** (bước A5).

> **Kết quả thật 2026-12-01 (để đối chiếu, không phải để chép):** ở
> T-002, thư mục `API\6.0` của PLCSIM chỉ có 3 file và DLL x64 là
> assembly .NET thật (Version 6.0.0.1). Với Openness V19, em **dự đoán**
> (chưa xác minh) thư mục `PublicAPI\V19` chứa `Siemens.Engineering.dll`
> — anh cứ gửi đúng những gì anh thấy, khác dự đoán cũng được, đó mới
> là dữ liệu thật.

### D2. Em viết chương trình — nó làm gì?

Chương trình console (tên dự kiến `VcsTiaExport.exe`, .NET Framework
4.8) làm đúng các bước của docs/OWNER-INBOX.md/T-003, theo thứ tự:

1. **Kiểm tra môi trường (`--dry-run` trước):** tài khoản có trong nhóm
   `Siemens TIA Openness` không, DLL có đúng bản không, TIA có đang
   chạy không.
2. **Mở dự án ở chế độ không giao diện** (`WithoutUserInterface`) từ
   file `F:\Coding\VCS_S3_Openness\VCS_S3_Openness.ap19` — **không lưu**,
   đóng khi xong. (Nếu anh đang mở sẵn TIA thì exporter **gắn vào TIA
   đang chạy** thay vì mở mới, và **không đóng** TIA sau đó —
   docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2.)
3. **Xuất từng đối tượng** bằng `PlcBlock.Export(FileInfo,
   ExportOptions)` ra SimaticML XML
   (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2):
   - Block: `OB1`, `FB_Motor`, `FB_Valve`, `FC_Calc`, `DB_Config`,
     `DB_Alarm`, `DB_Motor_Inst`, `DB_Valve_Inst` (duyệt đệ quy
     `BlockGroup.Groups`).
   - UDT: `UDT_Motor` (`PlcType`).
   - Bảng tag: `Tags_Default` (`PlcTagTable`, gồm hằng nếu có).
   - Thông tin phần cứng CPU (tên, MLFB, firmware) nếu đọc được.
4. **Chỉ-đọc tuyệt đối:** không gọi Save / Import / Download / Compile.
   Nếu TIA đang **online** thì exporter dừng ngay với lỗi `TIA-E010`
   ("chuyển TIA sang Offline rồi chạy lại") — không cố xuất khi online.
5. **Block know-how protected hoặc không xuất được → bỏ qua + ghi vào
   manifest** (`TIA-W010`), không bao giờ cố vượt bảo vệ
   (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2).
6. **Ghi `manifest.json`** theo
   docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.3: `exporterVersion`,
   `tiaVersion`, `exportedAtUtc`, `project`, `plc` (tên, type,
   orderNumber, firmware), `files[]` (đường dẫn, `sha256`, kind,
   blockType, language, name, number), `skipped[]`, `warnings[]`.
   `sha256` tính trên nội dung đã chuẩn hóa (bỏ BOM, LF).
7. **In toàn bộ kết quả ra màn hình** (log nguyên văn) và thoát mã 0
   nếu xuất đủ 10 file, mã khác 0 nếu có bước fail — kèm đúng thông
   báo lỗi của Openness.

Bố cục đầu ra (docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.3):

```text
F:\Coding\VCS_S3_Export\
  manifest.json
  plc\PLC_1\blocks\OB1.xml
  plc\PLC_1\blocks\FB_Motor.xml
  plc\PLC_1\blocks\FB_Valve.xml
  plc\PLC_1\blocks\FC_Calc.xml
  plc\PLC_1\blocks\DB_Config.xml
  plc\PLC_1\blocks\DB_Alarm.xml
  plc\PLC_1\blocks\DB_Motor_Inst.xml
  plc\PLC_1\blocks\DB_Valve_Inst.xml
  plc\PLC_1\types\UDT_Motor.xml
  plc\PLC_1\tags\Tags_Default.xml
  sources\FB_Motor.scl        (từ Phần C, không phải exporter sinh ra)
  sources\FC_Calc.scl         (từ Phần C)
```

### D3. Anh chạy chương trình như thế nào?

1. Em gửi anh thư mục chứa `VcsTiaExport.exe` (qua kênh anh chọn —
   **không commit file `.exe` hay DLL Siemens vào repo**).
2. Đảm bảo TIA đang **Offline** và project `VCS_S3_Openness` đã lưu
   (Phần B xong). Đóng TIA cũng được — exporter tự mở không giao diện.
   **Lần đầu chạy**, TIA có thể hiện hộp thoại hỏi **cấp quyền truy cập
   Openness** — bấm **Allow / Yes** (chỉ hỏi 1 lần).
3. Mở **PowerShell**, chuyển vào thư mục chứa file `.exe`:

   ```powershell
   cd F:\Coding\VCS_S3_Export_Console
   .\VcsTiaExport.exe --project F:\Coding\VCS_S3_Openness\VCS_S3_Openness.ap19 --plc PLC_1 --out F:\Coding\VCS_S3_Export > ket-qua-s3.txt 2>&1
   ```

   (Đổi tên file `.ap19` / thư mục theo đúng chỗ thật trên máy anh —
   đuôi `.ap19` theo TIA V19; bản khác thì đuôi khác, vd `.ap21`.)
4. Đợi chương trình chạy xong (xuất 10 file nhỏ, chỉ vài giây tới vài
   chục giây).
5. Mở file `ket-qua-s3.txt`, kiểm tra dòng cuối: **PASS** hay **FAIL**,
   và đếm file `.xml` trong `F:\Coding\VCS_S3_Export` — phải đủ **10**.
6. Gửi em **toàn bộ file `ket-qua-s3.txt` + file `manifest.json` + 10
   file `.xml`** (gửi file qua kênh anh chọn) — xem Phần F.

> **Lưu ý:** chạy exporter bằng **đúng tài khoản Windows đã vào nhóm
> `Siemens TIA Openness`** (bước A2). Nếu chương trình báo lỗi quyền
> truy cập (access denied / unauthorized), 99% là do nhóm — xem §8.
> File `.txt` do PowerShell `>` tạo ra là **UTF-16LE** — em đọc được,
> anh cứ gửi nguyên file.

## 6. Phần E — Các phép đo và bảng ghi kết quả

Exporter ở Phần D tự đếm file và ghi manifest; các mục E2–E9 anh (hoặc
em, sau khi nhận file) kiểm tra bằng cách **mở file `.xml` bằng Notepad
/ trình xem XML** và đối chiếu với bảng dưới đây.

| # | Phép đo | Cách đo | Kết quả của anh | Kỳ vọng |
|---|---|---|---|---|
| E1 | **Đủ ≥ 10 file SimaticML** | Đếm file `.xml` trong `F:\Coding\VCS_S3_Export` | | 10 file: OB1, FB_Motor, FB_Valve, FC_Calc, DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst, UDT_Motor, Tags_Default |
| E2 | **Root element + AttributeList mỗi loại block** | Mở từng `.xml`, ghi `Document` root (vd `SW.Blocks.FB`) + các thuộc tính `Name`, `Number`, `ProgrammingLanguage`, `MemoryLayout` | | Mỗi file có đúng root theo loại block; `ProgrammingLanguage` khớp SCL/LAD; `MemoryLayout` khớp Standard/Optimized |
| E3 | **DB standard vs optimized** | So `DB_Config.xml` (Standard) với `DB_Motor_Inst.xml` (Optimized): ghi khác biệt ở `MemoryLayout`, có `StartValue` / offset tuyệt đối không | | Ghi rõ khác biệt (dùng để quyết cách tính offset ở importer) |
| E4 | **UDT trong XML** | Mở `UDT_Motor.xml`, ghi root (kỳ vọng `SW.Types.PlcStruct`) + 5 `Member` có đủ không, kiểu `Real` của `Speed` viết thế nào | | Đủ 5 Member, đúng kiểu |
| E5 | **Bảng tag trong XML** | Mở `Tags_Default.xml`, ghi root (kỳ vọng `SW.Tags.PlcTagTable`) + 6 `PlcTag` có đủ `Name`, `DataTypeName`, `LogicalAddress` không | | Đủ 6 tag, địa chỉ `%I0.0`… đúng như B9 |
| E6 | **SCL dạng token** | Mở `FB_Motor.xml`, tìm `StructuredText`: ghi các phần tử con thấy được (`Token`, `Blank`, `NewLine`, `Access`…) + đối chiếu câu lệnh seal với `FB_Motor.scl` ở Phần C | | Dựng lại được đúng SCL từ token (quy tắc docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.3) |
| E7 | **LAD dạng FlgNet** | Mở `OB1.xml` và `FB_Valve.xml`, tìm `FlgNet`: ghi các `Part` thấy được (`Contact`, `Coil`, `Call`…) + `Call` tới `FB_Motor` có đủ `CallInfo` (Name, BlockType, Instance, Parameter) không | | Đủ Part/Wire để dựng đồ thị chân; Call có đủ thông tin |
| E8 | **Manifest đầy đủ** | Mở `manifest.json`, kiểm đủ trường: `exporterVersion`, `tiaVersion`, `project`, `plc`, `files[]` (10 mục, có `sha256`), `skipped[]`, `warnings[]` | | Đủ trường; `files[]` = 10, `sha256` khớp file thật |
| E9 | **XSD tìm thấy** | (Từ bước A4.3) Ghi đường dẫn + tên file `.xsd`, số file tìm thấy | | Có ít nhất 1 file XSD để đối chiếu (nếu không thấy thì ghi rõ "không thấy") |

**Tiêu chí ĐẠT của T-003** (docs/OWNER-INBOX.md/T-003): ≥ 10 file
SimaticML + phát hiện khác biệt phiên bản, ghi vào
`docs/facts/simaticml-*.md`. Không có ngưỡng tốc độ ở spike này — số đo
dùng để thiết kế importer docs/STATE.md/P5.7, không phải để pass/fail
ngay.

> **E9 tùy chọn — thử block know-how protected (chỉ làm nếu còn thời
> gian):** tạo 1 FB thử `FB_Protected` (SCL, 1 dòng), chuột phải →
> **Know-how protection** → đặt mật khẩu (ghi lại mật khẩu!), compile,
> chạy lại exporter. Kỳ vọng: exporter **bỏ qua** khối này + ghi vào
> `manifest.json` mục `skipped[]` với lý do (mã `TIA-W010`), **không**
> báo lỗi, các file khác vẫn xuất đủ. Xong thì **gỡ bảo vệ** bằng đúng
> mật khẩu đó (hoặc xóa khối thử). Nếu quên mật khẩu thì khối đó coi như
> bỏ — đừng thử trên khối chính.

## 7. Phần F — Dán kết quả về đâu

Chọn **một** trong hai cách (cách 1 nhanh nhất):

**Cách 1 — Gửi file vào chat (khuyên dùng):**

- Gửi **file `ket-qua-s3.txt`** (log exporter) + **`manifest.json`** +
  **10 file `.xml`** vào chat, kèm dòng đầu:
  `docs/OWNER-INBOX.md/T-003`.
- Kèm theo 5 dòng phiên bản ở cuối Phần A (TIA, nhóm Openness, giấy
  phép, DLL + XSD, `dotnet --list-sdks`).
- Nếu có lỗi: gửi **nguyên văn thông báo lỗi + ảnh chụp màn hình** (theo
  docs/OWNER-INBOX.md/T-003) — em sẽ chẩn đoán, anh đừng sửa bừa.

**Cách 2 — Em ghi vào repo:**

- Em ghi kết quả vào `docs/spikes/S3-*.md` (theo mẫu cuối
  docs/SPIKES.md: câu hỏi / cách làm / kết quả / kết luận / quyết định
  đề xuất / việc tiếp theo) và `docs/facts/simaticml-*.md` (phát hiện
  khác biệt phiên bản, các mục F-xxx đánh dấu `VERIFIED`).
- File SimaticML mẫu (từ dự án tự tạo, không nhạy cảm) sẽ được đưa vào
  **kho fixture riêng** (`fixtures-real/`, đã `.gitignore` — không vào
  repo) hoặc giữ trong `docs/test/T-003/` sau khi anh duyệt — **không
  commit dữ liệu nhạy cảm**, quyết sau khi có file.
- Anh chỉ cần gửi file như Cách 1; em lo phần ghi file + PR.

## 8. Xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân hay gặp nhất | Làm gì |
|---|---|---|
| Không thấy nhóm `Siemens TIA Openness` trong `lusrmgr.msc` | TIA chưa cài thành phần Openness | Dừng, báo em — có thể cần chạy lại installer TIA, tick thêm "TIA Openness" |
| Exporter báo lỗi quyền / "Access denied" / "Unauthorized" | Tài khoản chưa vào nhóm `Siemens TIA Openness`, hoặc chưa đăng nhập lại Windows sau khi thêm nhóm | Làm lại bước A2, đăng xuất/đăng nhập lại Windows rồi chạy lại |
| TIA hiện hộp thoại hỏi cấp quyền Openness | Lần đầu dùng Openness (đúng hành vi) | Bấm **Allow / Yes**; nếu bấm nhầm Deny thì vào TIA → Options → Settings → (mục Openness/quyền) cho phép lại, hoặc báo em |
| Exporter lỗi `TIA-E010` (TIA đang online) | TIA đang Online với PLC/PLCSIM | Chuyển TIA sang **Offline** (nút Online/Offline trên thanh công cụ) rồi chạy lại |
| Exporter báo không tìm thấy DLL / `FileNotFoundException: Siemens.Engineering` | Build sai bản DLL (vd build theo V21 mà máy cài V19) | Gửi em đường dẫn + số bản DLL ở bước D1.1 — em build lại đúng bản |
| Exporter báo `BadImageFormatException` | Lẫn x86/x64 | Báo em đúng thông báo — exporter phải build x64 như console T-002 |
| Project bị khóa ("project is locked / already opened") | TIA khác đang mở project, hoặc lần chạy trước chưa đóng hẳn | Đóng hết TIA, kiểm tra Task Manager còn tiến trình TIA không, rồi chạy lại |
| File `.xml` xuất ra rỗng / thiếu block | Block chưa compile, hoặc block nằm trong nhóm con exporter chưa duyệt | Compile lại project (B10), kiểm tra block có trong Project tree không; gửi em log + manifest |
| Block know-how protected bị lỗi thay vì bị bỏ qua | Exporter chưa xử lý `TIA-W010` | Gửi em log nguyên văn — đây là dữ liệu, em sửa exporter (không được cố vượt bảo vệ) |
| Không tìm thấy file `.xsd` | Schema nằm ở vị trí khác theo bản V19, hoặc chỉ có trong gói tài liệu riêng | Ghi rõ "không thấy" + chụp thư mục `PublicAPI` gửi em — em tra manual V19 |
| Compile lỗi (FB_Motor / OB1) | Gõ sai tên tag, sai kiểu interface (vd `Seal` khai ở Output thay vì Static) | So lại từng khai báo với §3 Phần B; chụp lỗi gửi em |
| TIA V19 không có menu "Generate source from block" | Tên menu khác theo bản / block LAD không có nguồn | Chụp menu chuột phải gửi em; chỉ cần nguồn của 2 khối SCL (B6/B7) |
| Chỉ thấy **TIA Portal** bản khác (vd V21) thay vì V19 | Máy đã cài thêm bản mới | Ghi đúng bản anh thấy ở A1 — exporter build theo bản đó, không cần giống tài liệu |

**Nguyên tắc khi gặp lỗi lạ:** dừng ở đúng bước đó, **chụp màn hình +
copy nguyên văn thông báo lỗi**, gửi em. Đừng thử "sửa bừa" nhiều cách
liên tiếp — mỗi lần thử đều làm mất dấu vết gốc, em khó chẩn đoán.

## 9. Checklist cuối

Tick khi xong từng mục (copy checklist này vào tin nhắn cuối gửi em cũng được):

- [ ] A1–A5: đã ghi đủ 5 dòng phiên bản + nhóm Openness + giấy phép + DLL/XSD + .NET.
- [ ] B1–B10: project `VCS_S3_Openness` tạo xong, đủ 10 đối tượng theo bảng kiểm kê, compile **0 errors, 0 warnings**, TIA đang **Offline**.
- [ ] C: đã có 2 file `.scl` (`FB_Motor.scl`, `FC_Calc.scl`) trong `F:\Coding\VCS_S3_Export\sources\`.
- [ ] D1: đã gửi em số bản DLL + đường dẫn DLL/XSD + nhóm + `dotnet --list-sdks`.
- [ ] D3: đã chạy `VcsTiaExport.exe`, có file `ket-qua-s3.txt` + `manifest.json`.
- [ ] E1–E9: đã có đủ 9 mục trong bảng Phần E (hoặc đã gửi nguyên 10 file `.xml` cho em điền hộ).
- [ ] F: đã gửi kết quả vào chat với ID `docs/OWNER-INBOX.md/T-003`.

## 10. Ghi chú

- **T-003 không phải là nghiệm thu M5.** Nó chỉ trả lời "SimaticML ở
  bản TIA của anh trông thế nào". Nghiệm thu thật của importer là
  docs/STATE.md/P5.7 (symbols đúng 100% địa chỉ/kiểu trên ≥ 10 file
  thật, logic chuyển được ≥ 90% block) — làm sau, khi T-003 đã xong.
- **Không sửa file XML đã xuất để "cho khớp".** Nếu SimaticML thật khác
  với Phụ lục C của spec thì đó là dữ liệu (ghi vào
  `docs/facts/simaticml-*.md`), không phải thứ cần giấu — sửa kỳ vọng
  để cho xanh là cấm (docs/AGENTS.md §6). Phụ lục C ghi rõ chỉ là
  **định hướng**, bắt buộc đối chiếu XSD + mẫu thật.
- **Không đưa dữ liệu khách hàng / project thật vào spike này.** Chỉ dùng
  project mẫu `VCS_S3_Openness` tự tạo. File SimaticML thật (≥ 10 file)
  đưa vào kho fixture riêng, không commit dữ liệu nhạy cảm vào repo.
- **Giấy phép và pháp lý:** DLL Openness và XSD của Siemens **không
  được phân phối lại**; công cụ TIA Export sau này phụ thuộc phần mềm
  Siemens của người dùng — xem
  docs/specs/M5-plcsim-s7-simaticml-spec.md/§12 và §19 mục 8 trước khi
  thương mại hóa.
- **T-003 độc lập với T-002:** không cần PLCSIM chạy, không cần tải
  chương trình, chỉ cần TIA Offline. Trial PLCSIM hết ~22/12/2026
  **không ảnh hưởng** T-003. Nhưng nếu anh làm T-003 sau 22/12 thì vẫn
  làm được bình thường.
- **Sau T-003:** spike tiếp theo cần anh là docs/OWNER-INBOX.md/T-004
  (SCADA smoke test, chặn docs/STATE.md/P4.4) — có hướng dẫn riêng khi
  tới đó, đừng gộp 2 spike vào một buổi, mỗi spike 1 ngày.
- **csc.exe là C# 5** (.NET Framework 4.8.1): code exporter phải tránh cú
  pháp C# 6/7 (pattern matching…); kiểm biên dịch với `LangVersion 5` +
  net48 + x64 trước khi gửi. File log console do PowerShell `>` tạo ra
  là **UTF-16LE** — đọc bằng `iconv -f UTF-16LE -t UTF-8`.


## 11. Nhánh V21 (bắt buộc) — chạy lại T-003 trên TIA V21

> Quyết định docs/OWNER-INBOX.md/D-012 (2026-12-02, đính chính 2026-12-03, dời pin 2026-12-05): VCS ưu tiên TIA V21.0 (bản gốc, 21.0.0.0)
> + PLCSIM Advanced V8.0 Update 1, đồng thời hỗ trợ TIA V19. Phần 1–10
> trên là nhánh V19 (TIA V19 Update 3). Mục này là nhánh V21 —
> **bắt buộc** trước khi importer tuyên bố hỗ trợ SimaticML V21: cần bộ
> ≥ 10 file SimaticML xuất từ V21 + XSD V21
> (docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.3, §13.2). Chạy lại
> **toàn bộ** T-003 (Phần A–F) trên TIA V21, không tái dùng file V19 để
> kết luận cho V21.

### 11.1 Phần A' — Kiểm tra phiên bản V21

Làm lại Phần A với bản V21:

- **A1'.** TIA Portal **V21.0 (bản gốc)** (ghi đúng bản anh thấy; nếu máy cài
  V21.1 thì ghi rõ V21.1 — xem docs/open-questions.md/OQ-423, V21.1 không phải bản chính — đã đóng 2026-12-03).
  Firmware CPU 1511-1 PN khi thêm thiết bị: kỳ vọng **V4.1**.
- **A2'/A3'.** Nhóm `Siemens TIA Openness` và giấy phép TIA: kiểm tra
  lại như Phần A (nhóm Windows độc lập phiên bản, nhưng kiểm lại cho
  chắc sau khi cài đặt mới).
- **A4'.** Tìm DLL Openness V21 — **KHÁC V19, đọc kỹ:**
  - Thư mục: `C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\`
    (layout `PublicAPI` đổi ở V21 — thêm `net48`).
  - **KHÔNG còn file `Siemens.Engineering.dll` monolithic.** Thay vào
    đó là 16 assembly version `21.0.0.0`, token mới
    `29bfe5fdf4ba5d3b`; exporter V21 cần ít nhất
    **`Siemens.Engineering.Base.dll`** + **`Siemens.Engineering.Step7.dll`**.
    Ghi lại: hai file này có không, File version bao nhiêu.
  - Tìm file **`.xsd`** (schema SimaticML) trong thư mục cài TIA V21
    (gõ `*.xsd` ở `C:\Program Files\Siemens\Automation\Portal V21\`).
    **Vị trí `Schemas\` ở V21 chưa xác minh** — ghi đúng đường dẫn anh
    tìm thấy, không thấy thì ghi "không thấy", đừng đoán.
  - Registry key Openness V21:
    `HKEY_LOCAL_MACHINE\SOFTWARE\Siemens\Automation\Openness\21.0\PublicAPI\21.0.0.0\net48\`
    (chỉ ghi nhận có/không khi em hỏi thêm — không cần tự mở registry
    nếu anh không quen).

### 11.2 Phần B' — Tạo dự án mẫu mới trên V21 (KHÔNG mở project V19 bằng V21)

- Tạo project **mới** trên TIA V21 (tên gợi ý `VCS_S3_Openness_V21`,
  file `.ap21`, đặt ở `Z:\PLC\VCS-projects\`), làm lại Phần B với **cùng nội dung** (UDT `UDT_Motor`,
  `DB_Config`/`DB_Alarm` standard, `FB_Motor` SCL + DB instance
  optimized, `FC_Calc` SCL, `OB1`/`FB_Valve` LAD, bảng tag
  `Tags_Default`, CPU 1511-1 PN **FW V4.1**, bật simulation support,
  compile).
- **TUYỆT ĐỐI KHÔNG mở project V19 (`VCS_S3_Openness`, `.ap19`) bằng
  TIA V21 để "tái dùng"**: TIA V21 sẽ migrate project lên V21 một chiều,
  không quay lại được. Muốn đối chiếu V19/V21 thì tạo project V21 mới
  với cùng nội dung, không phải cùng file.

### 11.3 Phần C' — Xuất nguồn SCL bằng TIA UI (như Phần C)

Làm lại Phần C trên project V21 (xuất `FB_Motor.scl`, `FC_Calc.scl` bằng
"Generate source from blocks"). Ghi lại nếu TIA V21 đổi tên menu/nút so
với V19.

### 11.4 Phần D' — Exporter build theo DLL V21 (song song bản V19)

- Em viết exporter **bản V21 riêng** (song song bản V19, không sửa bản
  V19): tham chiếu `Base.dll` + `Step7.dll` ở `PublicAPI\V21\net48`,
  `Copy Local: False`. Anh chạy như D3, với project `.ap21`:
  Chép `docs/test/T-003/v1/` sang `Z:\PLC\VCS-tests\VCS_S3_Export_Console\` rồi chạy `build.bat` ở đó, sau đó chạy:
  ```powershell
  .\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21 > ket-qua-s3-v21.txt 2>&1
  ```
- Xuất đủ **10 file SimaticML V21** (cùng danh sách Phần D) + ghi
  `manifest.json` (trường `tiaVersion` phải là V21).
- **Ghi chú cho em (gửi kèm kết quả):** lần đầu chạy, TIA V21 có hỏi
  cấp quyền Openness lại không (firewall key đổi thành `AllowList` từ
  V21 — app chỉ cần phê duyệt một lần cho mọi version ≥ V21).

### 11.5 Phần E' — Đo và đối chiếu V19 vs V21

- Đếm file `.xml` trong `Z:\PLC\VCS-tests\VCS_S3_Export_V21` — phải đủ **10**.
- **Đối chiếu (em làm, anh chỉ cần gửi đủ file cả hai nhánh):** diff
  XML V19 vs V21 của **cùng một project nội dung** — xem khác nhau ở
  đâu trước: `Engineering version` / `DocumentInfo` (header),
  `BlockTypeSupervisions` (`.../v3` ở V20 → `.../v4` ở V21), giá trị
  `ProgrammingLanguage` mới `ST`, phần tử NVT (named value data types)
  nếu có. Ghi kết quả diff vào `docs/facts/simaticml-v21.md` (mới).
- **Kiểm tra import chéo (chỉ làm khi em hướng dẫn):** file V19 import
  vào TIA V21 được không, file V21 import vào TIA V19 thì sao — ghi
  đúng kết quả, không tự strip header version để "lừa" TIA import được
  (docs/specs/version-framework-spec.md/§6.4).
- 10 file SimaticML V21 + XSD V21 đưa vào kho fixture riêng (không
  commit dữ liệu nhạy cảm — như Phần F).

### 11.6 Bảng ghi kết quả nhánh V21 (chép bảng này, đừng sửa bảng V19)

| Mục | Kết quả V21 (ghi đúng số/bản anh thấy) |
|---|---|
| TIA Portal | V21.0 (bản gốc) — 21.0.0.0, FileVersion 2100.0.121.1 |
| `Base.dll` + `Step7.dll` | CÓ — File version **2100.0.121.1** cả hai (29/10/2025; `Base.dll` 1.469 KB, `Step7.dll` 495 KB), thư mục `C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48\` (ghi 2026-12-10) |
| Thư mục XSD V21 | **Không thấy SimaticML .xsd** (tìm `*SimaticML*.xsd` đệ quy dưới `Portal V21\`, 2026-12-10; có nhiều .xsd khác: TCI-Primitives, SymbolPrinterSettings, CatalogBinder, Common-Primitives, GSDML-DeviceProfile v1.0–v2.35) |
| Firmware CPU 1511-1 PN | V4.1 (đã xác nhận ở X-006 / T-002 V21) |
| Project V21 | **ĐÃ TẠO** — `VCS_S3_Openness_V21.ap21` mới trên V21, không migrate từ `.ap19` (`Z:\PLC\VCS-projects\VCS_S3_Openness_V21\`); cây project hiện `PLC_1 [CPU 1511-1 PN]`, firmware V4.1 |
| Exporter V21 | FAIL 0/10 — chạy lần 2, 11:15: Attach OK nhưng dừng ở `BOOT cannot read the Path of the open projects (VERIFY-T3X-02)`; chạy lần 3, 11:20: dry-run PASS, mở project headless OK (T3X-01 đã xác nhận), nhưng v1 so tên station (`S7-1500/ET200MP station_1`) với `PLC_1` nên dừng — chẩn đoán 11:26: `PLC_1` là tên CPU DeviceItem, không phải tên station; **v2 (1.1.0, commit 9e0dae2) sửa bằng cách tìm CPU trong `Device.Items`, đã gửi anh 11:30, CHƯA BIÊN DỊCH + CHƯA CHẠY — đang chờ chạy lại** (xem ghi chú dưới) |
| Lần đầu chạy có hỏi quyền Openness lại không | chưa tới bước đó (fail ở Attach) |
| Diff V19 vs V21 (em điền sau khi nhận file) | header: __; `BlockTypeSupervisions`: __; `ST`/NVT: __ |
| Import chéo V19→V21 / V21→V19 | __ / __ (chỉ khi em hướng dẫn) |

- Chạy đầu 2026-12-11 11:05 đã chứng minh: build.bat OK (exe chạy, CLR 4.0.30319, x64); assembly `Siemens.Engineering.Base` + `Step7` Version 21.0.0.0, PublicKeyToken `29bfe5fdf4ba5d3b`; bind được `TiaPortal`, enum `TiaPortalMode` với `WithoutUserInterface = 0`, `GetProcesses()` → `IList`, `TiaPortalProcess.Attach()` (1 tiến trình TIA đang chạy). Lỗi duy nhất là quyền nhóm — sửa bằng cách kiểm tra `net localgroup "Siemens TIA Openness"` + `whoami /groups`, rồi đăng xuất/đăng nhập lại Windows và chạy lại (xem log chat T-003).
- Chạy lần 2, 2026-12-11 11:15: quyền nhóm ĐÃ THÔNG — Attach thành công. Dừng mới ở `BOOT cannot read the Path of the open projects (VERIFY-T3X-02)`: không đọc được Path của project đang mở trong TIA nên exporter dừng trước khi xuất (0/10, không có manifest.json/xml — out dir chưa được ghi gì). Cách sửa: đóng hẳn TIA rồi chạy lại để exporter mở project headless (không giao diện).
- Chạy lần 3, 2026-12-11 11:20: dry-run PASS (nhóm, DLL, file project tồn tại, 0 tiến trình TIA); mở project headless OK — T3X-01 ĐÃ XÁC NHẬN (`TiaPortal(TiaPortalMode)` + `ProjectComposition.Open(FileInfo)`); `Project.Devices` + `Name` cũng bind được (liệt kê 1 device). Dừng mới: device tên `S7-1500/ET200MP station_1`, không phải `PLC_1` (guide §3/B2) — đổi tên device thành `PLC_1` trong TIA (chuột phải → Rename, Ctrl+S, đóng TIA) rồi chạy lại; KHÔNG dùng `--plc` với tên đó vì chứa `/` sẽ làm hỏng đường dẫn xuất. 11:24 anh gửi ảnh: cây project hiện `PLC_1 [CPU 1511-1 PN]` — tên trong UI đúng; đang chờ chạy lại sau khi lưu (Ctrl+S) + đóng TIA để xác nhận Openness thấy `PLC_1` (exporter mở file .ap21 trên đĩa, chưa lưu thì vẫn tên cũ). **Chẩn đoán lại 2026-12-11 11:26: anh đúng — `PLC_1` đã đặt đúng từ lúc tạo project. Openness đọc đúng chỗ khác: `Project.Devices[].Name` là tên STATION (`S7-1500/ET200MP station_1`, tên mặc định TIA đặt khi thêm CPU), còn `PLC_1` là tên CPU DeviceItem bên trong station; TIA đặt tên PLC software theo tên CPU item, không theo tên station (nguồn: https://plcware.io/en/docs/create-devices-hardware-network — `CreateWithItem(typeId, "PLC_1", "Station_1")`). Lỗi ở exporter v1 (so tên station với `PLC_1`), không phải ở project — v2 sửa bằng cách tìm CPU `PLC_1` trong `Device.Items` rồi mới lấy software; guide §3/B2 đã sửa chú thích cho đúng.**
- Chạy v2 lần 4, 2026-12-11 11:35 FAIL 0/10: dry-run PASS (nhóm, DLL, 0 TIA process, file tồn tại); export mở headless OK; `[PLC] station "S7-1500/ET200MP station_1" (DeviceImpl)`, chỉ thấy 1 item `Rail_0` (DeviceItemImpl) — CPU `PLC_1` KHÔNG phải item trực tiếp của station mà là module cắm vào rack, nằm sâu hơn qua `DeviceItem.Items`. Lỗi ở v2 (chỉ duyệt 1 tầng `Device.Items`); v3 sửa bằng cách duyệt cây đệ quy toàn bộ station → rack → CPU → interface.
- Chạy v3 lần 5, 2026-12-11 11:46 FAIL 0/10: cây đệ quy ĐÃ HIỆN ĐẦY ĐỦ (9 node): station `S7-1500/ET200MP station_1` → `Rail_0` → `PLC_1` (TÌM THẤY ở `station/Rail_0/PLC_1`) → `Card reader/writer_1`, `CPU display_1`, `OPC UA_1`, `PROFINET interface_1` → `Port_1`, `Port_2`. **T3X-02 ĐÃ XÁC NHẬN** (DeviceItem.Items đệ quy). Dừng mới: T3X-03 — không DeviceItem nào (kể cả property của nó) expose `BlockGroup`; software object phải lấy qua service `GetService<SoftwareContainer>()` rồi `.Software` → `PlcSoftware`, không phải qua property `BlockGroup` trực tiếp trên item. v4 sửa theo hướng đó.
- Chạy v4 lần 6, 2026-12-11 11:55 **8/10 FILE** — T3X-03 ĐÃ XÁC NHẬN (`GetService<SoftwareContainer>` ở assembly Base → `.Software` = `PlcSoftware`); xuất được FB_Motor, FB_Valve, FC_Calc, DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst, UDT_Motor; manifest.json đã ghi. **Kiểm Part E′ (em tự kiểm trên file anh gửi): cả 8 file đều là XML well-formed, root `<Document>`, `<Engineering version="V21"/>`, đúng phần tử SW.* (FB×2, FC, GlobalDB×2, InstanceDB×2, PlcStruct); sha256 (bỏ BOM, CRLF→LF) khớp manifest 8/8.** Thiếu 2: (1) OB1 — project có block tên `Main` (chính là OB1, Number=1), exporter chỉ tìm tên "OB1" nên skip; (2) Tags_Default — v4 thử sai tên property (TagTables/PlcTagTables), tên đúng là `TagTableGroup` trên PlcSoftware. v5 sửa cả hai. Quan sát nhỏ: manifest ghi `"language": null` cho mọi block (chưa đọc được ngôn ngữ lập trình) và plc type/orderNumber/firmware vẫn "unknown" (T3X-08, chỉ warning).
- Chạy lần 7, 2026-12-11 12:05 — CHẠY NHẦM BẢN v4: log dòng 1 ghi `VcsTiaExport v4 (exporterVersion 1.3.0)`, manifest cũng 1.3.0; kết quả y hệt lần 6 (8/10, thiếu OB1 + Tags_Default) vì vẫn là code cũ — thư mục console trên máy anh chưa được chép đè bằng v5 (hoặc chưa chạy `build.bat` để build lại exe). Đang chờ chạy lại bằng v5 (dòng 1 log phải ghi `v5 / 1.4.0`).
- Chạy v5 lần 8, 2026-12-11 13:04 **PASS 10/10, 0 skipped, 0 failures** (4 warnings) — **T-003 NHÁNH V21 XUẤT ĐỦ**. OB1 khớp bằng kiểu OB + Number==1: `Main` (Number=1, `Siemens.Engineering.SW.Blocks.OB`, LAD, ProgramCycle) → OB1.xml (11.289 byte); Tags_Default tìm thấy qua `TagTableGroup` (`PlcTagTableSystemGroup`, 1 bảng) → Tags_Default.xml (6.888 byte). **T3X-04, T3X-05, T3X-06, T3X-03b ĐÃ XÁC NHẬN** bằng lần chạy này. **Kiểm Part E′ (em tự kiểm trên file anh gửi): đủ 10 file; cả 10 đều XML well-formed, root `<Document>`, `<Engineering version="V21"/>`, đúng SW.* (OB, FB×2, FC, GlobalDB×2, InstanceDB×2, PlcStruct, PlcTagTable); sha256 (bỏ BOM, CRLF→LF) khớp manifest 10/10; nội dung thật: Tags_Default có 8 tag (Start_PB Bool %I0.0, Stop_PB Bool %I0.1, Perm_OK Bool %M0.0, Motor_Run Bool %Q0.0, Tag_5 Int %MW10, Tag_6 Int %MW12, Reset_PB Bool %I0.2, Speed_SP Real %MD10); FB_Motor SCL + CompileUnit; OB1 LAD. Còn mở: T3X-07 (IsOnline không đọc được — warn), T3X-08 (plc type/orderNumber/firmware "unknown" — warn; lưu ý: manifest ghi `language: null` nhưng trong XML có `ProgrammingLanguage` đầy đủ — exporter đọc sai chỗ, không phải dữ liệu thiếu), T3X-09 (không còn cần — headless open đã chạy), T3X-10 (ExportOptions — đã dùng thành công ở cả 3 loại export). Chưa làm: diff V19-vs-V21 (cần chạy nhánh V19 — chưa có baseline), kiểm import chéo (chỉ khi hướng dẫn), đưa 10 file vào kho fixture riêng (đã chép vào `fixtures-real/T-003-V21/`, gitignored).

- Dán kết quả về như Phần F (ID "docs/OWNER-INBOX.md/T-003", ghi rõ
  "nhánh V21").
