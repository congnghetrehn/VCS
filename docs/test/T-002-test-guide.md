# T-002 — Hướng dẫn chạy Spike S2: PLCSIM Advanced "hello"

## Mục lục

- [0. T-002 là gì, xong thì được cái gì](#0-t-002-là-gì-xong-thì-được-cái-gì)
- [1. Cần chuẩn bị trước khi bắt đầu](#1-cần-chuẩn-bị-trước-khi-bắt-đầu)
- [2. Phần A — Kiểm tra phiên bản đã cài](#2-phần-a--kiểm-tra-phiên-bản-đã-cài)
  - [A1. TIA Portal là bản mấy?](#a1-tia-portal-là-bản-mấy)
  - [A2. PLCSIM Advanced là bản mấy? Có phải bản Advanced không?](#a2-plcsim-advanced-là-bản-mấy-có-phải-bản-advanced-không)
  - [A3. Giấy phép còn không?](#a3-giấy-phép-còn-không)
  - [A4. Tài khoản Windows đã ở trong 2 nhóm chưa?](#a4-tài-khoản-windows-đã-ở-trong-2-nhóm-chưa)
  - [A5. Kiểm tra .NET và card mạng ảo](#a5-kiểm-tra-net-và-card-mạng-ảo)
- [3. Phần B — Tạo dự án mẫu trong TIA Portal](#3-phần-b--tạo-dự-án-mẫu-trong-tia-portal)
  - [B1. Tạo project mới](#b1-tạo-project-mới)
  - [B2. Thêm CPU 1511-1 PN](#b2-thêm-cpu-1511-1-pn)
  - [B3. Viết OB1: sao chép `%I0.0 → %Q0.0`](#b3-viết-ob1-sao-chép-i00--q00)
  - [B4. Thêm DB đếm: `DB_Count`](#b4-thêm-db-đếm-db_count)
  - [B5. Bật simulation support rồi biên dịch (compile)](#b5-bật-simulation-support-rồi-biên-dịch-compile)
  - [B6. Lưu project](#b6-lưu-project)
- [4. Phần C — Tạo instance PLCSIM Advanced, tải chương trình, chạy](#4-phần-c--tạo-instance-plcsim-advanced-tải-chương-trình-chạy)
  - [C1. Tạo instance](#c1-tạo-instance)
  - [C2. Tải chương trình từ TIA xuống instance](#c2-tải-chương-trình-từ-tia-xuống-instance)
  - [C3. Chạy CPU và kiểm tra bằng mắt](#c3-chạy-cpu-và-kiểm-tra-bằng-mắt)
- [5. Phần D — Chương trình console C# (em viết, anh chạy)](#5-phần-d--chương-trình-console-c-em-viết-anh-chạy)
  - [D1. Gửi em 3 thông tin (sau khi xong Phần A)](#d1-gửi-em-3-thông-tin-sau-khi-xong-phần-a)
  - [D2. Em viết chương trình — nó làm gì?](#d2-em-viết-chương-trình--nó-làm-gì)
  - [D3. Anh chạy chương trình như thế nào?](#d3-anh-chạy-chương-trình-như-thế-nào)
- [6. Phần E — Các phép đo và bảng ghi kết quả](#6-phần-e--các-phép-đo-và-bảng-ghi-kết-quả)
- [7. Phần F — Dán kết quả về đâu](#7-phần-f--dán-kết-quả-về-đâu)
- [8. Xử lý lỗi thường gặp](#8-xử-lý-lỗi-thường-gặp)
- [9. Checklist cuối](#9-checklist-cuối)
- [10. Ghi chú](#10-ghi-chú)
- [11. Nhánh V21 (bắt buộc) — chạy lại T-002 trên PLCSIM Advanced V8.0](#11-nhánh-v21-bắt-buộc--chạy-lại-t-002-trên-plcsim-advanced-v80)
  - [11.1 Bẫy phải biết trước: V6.0 và V8.0 KHÔNG cài song song được](#111-bẫy-phải-biết-trước-v60-và-v80-không-cài-song-song-được)
  - [11.2 Phần A' — Kiểm tra phiên bản V21](#112-phần-a--kiểm-tra-phiên-bản-v21)
  - [11.3 Phần B' — Tạo dự án mẫu mới trên V21 (KHÔNG mở project V19 bằng V21)](#113-phần-b--tạo-dự-án-mẫu-mới-trên-v21-không-mở-project-v19-bằng-v21)
  - [11.4 Phần C'/D' — Instance V8.0 + console theo API 8.0](#114-phần-cd--instance-v80--console-theo-api-80)
  - [11.5 Phần E' — Đo lại E1–E7 + 2 phép đo mới](#115-phần-e--đo-lại-e1e7--2-phép-đo-mới)
  - [11.6 Bảng ghi kết quả nhánh V21 (chép bảng này, đừng sửa bảng V19)](#116-bảng-ghi-kết-quả-nhánh-v21-chép-bảng-này-đừng-sửa-bảng-v19)

> **Đối tượng:** anh Tiến — đã từng mở DB trong TIA Portal để xem layout
> (DB_Motor, DB_Sub, DB_Probe, CPU 1511-1 PN), nhưng **chưa từng tạo dự án,
> tải chương trình xuống PLC, và chưa dùng PLCSIM Advanced**. Hướng dẫn này
> viết cho người bắt đầu từ đó: mọi bước đều có thao tác cụ thể, không giả
> định anh biết trước. Chỗ nào phụ thuộc đúng bản cài của anh thì ghi rõ
> "kiểm tra theo bản của anh" — đừng đoán, cứ chụp màn hình gửi em.
>
> **Nguồn sự thật:** docs/OWNER-INBOX.md/T-002, docs/SPIKES.md/S2,
> docs/specs/M5-plcsim-s7-simaticml-spec.md/§3 (sự thật kỹ thuật đã tra cứu
> đầu 11/2026 — **phải xác minh lại với bản cài thật**), §6, §10, §19.
> Mọi tên API, tên nhóm Windows, tên chế độ trong file này đều lấy từ đó.

## 0. T-002 là gì, xong thì được cái gì

**Mục đích** (docs/OWNER-INBOX.md/T-002): biết PLCSIM Advanced có làm được
**lockstep** (chạy từng chu kỳ PLC theo lệnh từ ngoài), **tên API bulk-I/O**,
**tốc độ**, và **giấy phép** không. Đây là thí nghiệm **chặn M5**
(docs/STATE.md/P5.4, docs/STATE.md/P5.6): nếu PLCSIM Advanced không làm
được lockstep thì toàn bộ kiến trúc M5 phải đổi — nên làm sớm, **ước tính
1 ngày**.

**Xong T-002 nghĩa là có đủ 4 thứ:**

> ✅ **ĐÃ XONG 2026-12-01** — đo đủ E1–E7 trên máy Windows của anh Tiến
> (TIA V19 Update 3, PLCSIM Advanced V6.0 Update 1, trial hết ~22/12/2026).
> Kết quả tóm tắt ở §6; chi tiết đầy đủ: docs/spikes/S2-plcsim.md,
> facts API: docs/facts/plcsim-api-v6.md.

| # | Kết quả cần có | Dùng để làm gì sau này |
|---|---|---|
| 1 | Đọc/ghi được **bit và byte theo vùng** (input/output area) | Bridge Agent của M5 đọc/ghi I/Q bằng vùng byte (rất nhanh) |
| 2 | `RunToNextSyncPoint()` chạy được **1000 lần** liên tiếp ở chế độ SingleStep | Lockstep: VCS điều khiển từng chu kỳ PLC |
| 3 | Có số **RTT một lần trao đổi** và **số chu kỳ/giây** ở lockstep | Biết M5 chạy được nhanh tới đâu, có đạt ngưỡng không |
| 4 | Biết **thời gian reset** instance và **hành vi khi ghi input** (input ghi vào có được lấy ở đầu chu kỳ không?) | Thiết kế vòng lặp test và reset giữa các test |

**Anh làm phần nào, em làm phần nào:**

| Người làm | Việc |
|---|---|
| Anh | Cài/kiểm tra phần mềm, tạo dự án mẫu, tạo instance, tải chương trình, chạy console, dán kết quả |
| Em (AI) | Viết chương trình console C# theo đúng API của bản anh đang cài, đọc log anh gửi, ghi kết quả vào `docs/spikes/S2-plcsim.md` + `docs/facts/plcsim-api-*.md` |

## 1. Cần chuẩn bị trước khi bắt đầu

- [ ] Máy Windows (máy anh đang dùng, repo ở `F:\Coding\vcs`).
- [ ] **TIA Portal** đã cài (bản nào cũng được, báo đúng số bản cho em).
- [ ] **S7-PLCSIM Advanced** đã cài + **giấy phép** (xem Phần A cách kiểm tra).
- [ ] Quyền admin trên máy (để thêm tài khoản vào nhóm Windows nếu chưa có).
- [ ] Khoảng 1 ngày rảnh, làm theo đúng thứ tự A → B → C → D → E.
- [ ] **Không cần** mua thêm gì trước khi làm xong Phần A — nếu thiếu giấy
      phép hay thiếu phần mềm, dừng lại và báo em, đừng mua vội.

> **Bài học từ lần trước (docs/open-questions.md/OQ-074):** đừng đặt dự án
> ở đường dẫn có dấu cách (vd `C:\Users\Admin\Downloads\PLC simulate\...`)
> — shell chẻ đối số và test lỗi. Mọi thư mục trong hướng dẫn này đều
> dùng đường dẫn ngắn, không dấu cách, vd `F:\Coding\VCS_S2_Hello`.

## 2. Phần A — Kiểm tra phiên bản đã cài

Làm phần này trước, mất khoảng 15 phút. **Ghi lại mọi số bản anh thấy**
— em cần đúng số bản để viết chương trình C# (API **không tương thích
giữa các phiên bản chính**, phải build theo đúng bản API).

### A1. TIA Portal là bản mấy?

1. Mở **TIA Portal**.
2. Menu **Help → Installed software** (hoặc **Help → About**).
3. Ghi lại: **TIA Portal V__** (vd V21), có Update mấy (vd Update 3).
4. Ghi lại luôn **phiên bản firmware** có sẵn cho CPU 1511-1 PN khi thêm
   thiết bị ở Phần B (vd V2.9 / V3.1 / V4.1).

> Tham khảo: docs/specs/M5-plcsim-s7-simaticml-spec.md/§3 ghi TIA **V21**
> (đã có Update 3, 10/2026). Bản của anh có thể khác — cứ ghi đúng bản
> anh thấy, không cần phải giống tài liệu.

### A2. PLCSIM Advanced là bản mấy? Có phải bản Advanced không?

1. Mở Start menu, tìm **S7-PLCSIM Advanced** (tên đầy đủ có chữ
   **Advanced**).
2. Mở **Runtime Manager** (cửa sổ quản lý instance), menu **Help → About**,
   ghi lại: **S7-PLCSIM Advanced V__** (vd V8.0), Update mấy.
3. **Phân biệt quan trọng:** Siemens còn có **S7-PLCSIM V21 (standard)**
   — bản standard **không có API co-simulation**, không dùng được cho
   spike này. Nếu máy anh chỉ có bản standard thì dừng ở đây và báo em.

> Tham khảo: docs/specs/M5-plcsim-s7-simaticml-spec.md/§3 ghi PLCSIM
> Advanced **V8.0 (Update 1)**; V8 hỗ trợ dự án TIA **V14–V21**, firmware
> CPU **V1.8–V4.1**, API **V3.0–V8.0**, S7-1200 G2; kết nối Runtime Manager
> **được mã hóa** từ V8.
>
> **Kết quả thật 2026-12-01:** máy anh cài **V6.0 Update 1** (không phải
> V8.0 như spec tham chiếu). API V6.0 **không tương thích** với các bản API
> cũ; Runtime Manager V6.0 thì tương thích API cũ; các bản API cũ cũng được
> cài kèm (`API\1.0`–`API\6.0`). Console build theo API **V6.0**.

### A3. Giấy phép còn không?

1. Mở **Automation License Manager** (Start menu → Siemens Automation →
   Automation License Manager).
2. Tìm dòng **S7-PLCSIM Advanced** trong danh sách giấy phép.
3. Ghi lại: có giấy phép không, loại nào, còn hạn không.
4. Nếu không thấy giấy phép: **dừng lại, chụp màn hình gửi em** — đừng
   mua vội. Cần biết rõ: giấy phép tính theo **instance** (các đời cũ:
   1 giấy phép = 2 instance; bản V8 cần xác minh lại — đây là một trong
   những câu hỏi T-002 phải trả lời).

> **Kết quả thật 2026-12-01:** giấy phép là **trial 21 ngày**, hết hạn
> ~**22/12/2026**. Trial đủ chức năng trong thời hạn; mỗi lần instance
> start đều hiện hộp thoại cảnh báo trial — **phải bấm OK kịp thời**, nếu
> không instance không start (xem §8, lỗi `-10`/`-14`).

### A4. Tài khoản Windows đã ở trong 2 nhóm chưa?

1. Nhấn `Win + R`, gõ `lusrmgr.msc`, Enter (mở Local Users and Groups).
2. Vào **Groups**, mở nhóm **`PlcSimUsers`** → xem tài khoản của anh có
   trong danh sách Members không.
3. Làm tương tự với nhóm **`Siemens TIA Openness`**.
4. Nếu thiếu nhóm nào: nhờ tài khoản admin thêm vào (chuột phải nhóm →
   Add to Group → thêm tài khoản của anh), rồi **đăng xuất Windows và
   đăng nhập lại** mới có hiệu lực.

> Nếu máy anh không mở được `lusrmgr.msc` (bản Windows Home không có
> sẵn): mở PowerShell **quyền admin** và chạy
> `net localgroup PlcSimUsers` và `net localgroup "Siemens TIA Openness"`
> để xem thành viên; thêm bằng `net localgroup PlcSimUsers <tên-tài-khoản> /add`.

### A5. Kiểm tra .NET và card mạng ảo

1. Mở **PowerShell**, chạy `dotnet --list-sdks` rồi Enter.
   - Ghi lại kết quả (có SDK nào không, bản mấy). Nếu báo "không nhận
     lệnh" thì ghi đúng câu đó — em sẽ hướng dẫn cách build khác.
   - Chương trình console em viết dùng **.NET Framework 4.8** (theo
     docs/specs/M5-plcsim-s7-simaticml-spec.md/§3: các worker .NET đã công
     bố của bên thứ ba dùng .NET Framework 4.8).
2. Nhấn `Win + R`, gõ `ncpa.cpl`, Enter (mở Network Connections).
   - Tìm card tên **Siemens PLCSIM Virtual Ethernet Adapter**. Ghi lại:
     có hay không.
   - Card này là đường mạng ảo để client S7/OPC UA trên cùng máy nối vào
     PLCSIM; T-002 chưa cần dùng nó, nhưng biết nó có sẵn hay không giúp
     chẩn đoán sau này.

**Xong Phần A thì gửi em một tin với 5 dòng sau** (chụp màn hình cũng được):

```text
TIA Portal: V__ (Update __)
PLCSIM Advanced: V__ (Update __)
Giấy phép PLCSIM Advanced: có/không (loại: ___)
Nhóm PlcSimUsers: có/không — Nhóm Siemens TIA Openness: có/không
dotnet --list-sdks: (dán kết quả)
```

## 3. Phần B — Tạo dự án mẫu trong TIA Portal

Mục tiêu: một dự án **nhỏ nhất có thể tải được vào PLCSIM** — CPU 1511-1 PN
(cùng CPU anh đã dùng khi xem layout DB), OB1 sao chép `%I0.0 → %Q0.0`,
một bộ đếm trong DB. Không thêm gì khác.

> Anh đã từng mở DB trong TIA để xem layout (DB_Motor, DB_Sub, DB_Probe)
> — phần này dùng lại đúng thao tác đó, chỉ thêm bước **tạo project** và
> **tải xuống**. Nếu bước nào khác với bản TIA của anh, chụp màn hình gửi
> em, đừng đoán.

### B1. Tạo project mới

1. Mở **TIA Portal** → màn hình Portal view → **Create new project**.
2. Project name: `VCS_S2_Hello`.
3. Path: `F:\Coding` (đường dẫn ngắn, **không dấu cách** — xem
   docs/open-questions.md/OQ-074). TIA sẽ tạo thư mục
   `F:\Coding\VCS_S2_Hello`.
4. Nhấn **Create**. TIA chuyển sang Project view.

### B2. Thêm CPU 1511-1 PN

1. Trong cây Project tree bên trái, nhấn đúp **Add new device**.
2. Chọn **Controllers → SIMATIC S7-1500 → CPU → CPU 1511-1 PN**.
3. Chọn **phiên bản firmware** (Version) — lấy bản cao nhất có trong danh
   sách, ghi lại số bản (vd V3.1). Nhấn **OK**.
4. Cây project giờ có một CPU tên `PLC_1` (đổi tên thành `PLC_S2` cho dễ
   nhớ cũng được — chuột phải → Rename).

### B3. Viết OB1: sao chép `%I0.0 → %Q0.0`

1. Mở **PLC_S2 → Program blocks → Main [OB1]** (nhấn đúp).
2. Ngôn ngữ mặc định là LAD (thang). Nếu OB1 đang ở ngôn ngữ khác, đổi
   sang LAD ở góc trên bên phải trình soạn thảo.
3. **Network 1** — kéo một **normally open contact** và một **coil** vào
   network, nối như sau:

   ```text
   Network 1: sao chép input sang output
   --| I0.0 |----( Q0.0 )--
   ```

   - Gõ địa chỉ cho contact: `%I0.0` (nhấn Enter sau khi gõ).
   - Gõ địa chỉ cho coil: `%Q0.0`.
4. Ý nghĩa: mỗi chu kỳ PLC, output Q0.0 bằng đúng input I0.0. Đây là
   chương trình nhỏ nhất để kiểm tra "đọc input — chạy 1 chu kỳ — đọc
   output" ở Phần D/E.

### B4. Thêm DB đếm: `DB_Count`

1. Chuột phải **Program blocks → Add new block → Data block (DB)**.
2. Name: `DB_Count`. **Bỏ tick "Optimized block access"** (để DB ở dạng
   standard access — giống DB_Probe anh đã xem layout, dễ đối chiếu địa
   chỉ tuyệt đối sau này).
3. Nhấn **OK**, mở DB lên, thêm một dòng:

   | Name | Data type | Start value |
   |---|---|---|
   | Count | Int | 0 |

4. **Network 2 trong OB1** — thêm khối **CTU** (bộ đếm lên) từ hộp
   Instructions (Basic instructions → Counter operations → CTU), nối:

   ```text
   Network 2: đếm số lần I0.1 lên mức 1
   --| I0.1 |----[ CTU ]----( Q0.1 )--
                 CU     Q
                 R      CV -> "DB_Count".Count
                 PV=100
   ```

   - `CU`: `%I0.1` (mỗi lần I0.1 chuyển 0 → 1 thì Count tăng 1).
   - `R`: `%I0.2` (I0.2 = 1 thì Count về 0).
   - `PV`: `100` (đếm tới 100 thì Q lên 1).
   - `CV`: `"DB_Count".Count` (giá trị đếm hiện tại).
   - `Q`: `%Q0.1` (báo đã đếm đủ 100).
5. Ý nghĩa: chương trình C# ở Phần D sẽ **xung I0.1 N lần rồi đọc
   `DB_Count.Count`** — đếm đúng N thì đường ghi input → chạy chu kỳ →
   đọc DB đã thông.

### B5. Bật simulation support rồi biên dịch (compile)

> ⚠️ **Bước bắt buộc, làm TRƯỚC khi compile lần đầu** (rút ra 2026-12-01):
> vào **Properties của project → tab Protection → mục "Support for
> simulation and virtual PLCs"** → tick **"Support simulation during block
> compilation"**. Ô thứ hai ("Enable usage of S7-1500 blocks in virtual
> PLCs") để **không tick** vẫn tải được. Nếu quên bước này, TIA báo OB1
> không simulate được và download lỗi (xem §8).

1. Chuột phải vào **PLC_S2 → Compile → Software (rebuild all)**.
2. Đợi biên dịch xong, xem cửa sổ **Info → Compile**.
   - **0 errors, 0 warnings**: đi tiếp Phần C.
   - Có lỗi: chụp màn hình phần lỗi gửi em — đừng sửa bừa. Lỗi thường gặp
     nhất là gõ sai địa chỉ tag (vd `I0.0` thiếu `%`, hoặc `"DB_Count".Count`
     gõ sai tên DB).

### B6. Lưu project

Nhấn **Ctrl+S** (hoặc Project → Save). Giữ nguyên project này — nó sẽ
còn dùng ở các thí nghiệm M5 sau (docs/specs/M5-plcsim-s7-simaticml-spec.md/§10
dùng dự án `VCS_Conformance` lớn hơn, nhưng project mẫu này là bước
khởi đầu).

> **Không commit project TIA vào repo.** File dự án TIA/SimaticML thật
> không vào repo (docs/STATE.md/§8 — quy tắc dữ liệu). Project nằm ở
> `F:\Coding\VCS_S2_Hello`, chỉ trên máy anh.

## 4. Phần C — Tạo instance PLCSIM Advanced, tải chương trình, chạy

### C1. Tạo instance

1. Mở **S7-PLCSIM Advanced** (Start menu). Cửa sổ **Runtime Manager**
   hiện ra.
2. Nhấn **Create new instance** (hoặc nút `+` / "Add instance" tùy bản).
3. Đặt tên instance: `VCS_S2`.
4. Chọn **CPU type: S7-1500** (khớp với CPU 1511-1 PN ở Phần B).
5. Nhấn **Create**. Instance `VCS_S2` xuất hiện trong danh sách, trạng
   thái ban đầu là OFF.
6. Nhấn **PowerOn** cho instance `VCS_S2` (nút nguồn). Đợi trạng thái
   chuyển sang **STOP** (CPU đã bật nguồn, chưa chạy chương trình).
   - Nếu hiện **hộp thoại cảnh báo trial license**: bấm **OK ngay** —
     không xác nhận trong thời gian cho phép thì instance không start
     (lỗi `-10 ConnectionError` khi gọi `PowerOn` qua API).

### C2. Tải chương trình từ TIA xuống instance

1. Quay lại **TIA Portal**, mở project `VCS_S2_Hello`.
2. Đặt **PG/PC interface** sang PLCSIM: menu **Online → ...** hoặc trong
   hộp thoại Download ở bước sau — chọn interface **PLCSIM** (không phải
   card mạng thật).
3. Chuột phải **PLC_S2 → Download to device → Hardware and software
   (only changes)** — hoặc menu **Online → Download to device**.
4. Hộp thoại "Extended download to device" hiện ra:
   - **Type of the PG/PC interface:** chọn **PLCSIM**.
   - **PG/PC interface:** chọn **PLCSIM (S7-PLCSIM Advanced)**.
   - **Không có dropdown chọn instance** (khác với mô tả ở bản cũ):
     V6.0/V19 tìm instance bằng **scan** — nhấn **Start search**, kết quả
     hiện đúng 1 device tương thích: **CPU-1500 Simulation, tên hiển thị
     `CPUcommon`, IP 192.168.0.1**. `CPUcommon` là tên CPU mà instance
     đang chạy tự giới thiệu — chính là instance `VCS_S2` (Runtime Manager
     chỉ có 1 instance đang PowerOn).
5. Chọn dòng `CPUcommon` trong kết quả, nhấn **Load**.
6. TIA hỏi "Load preview" → nhấn **Load**; nếu hỏi "Start CPU?" → chọn
   **Start** (hoặc để STOP rồi start tay ở bước C3).
7. Đợi tải xong: cửa sổ **Info → General** báo **Download completed
   successfully**. Nếu báo lỗi, xem §8.

### C3. Chạy CPU và kiểm tra bằng mắt

1. Trong PLCSIM Advanced Runtime Manager, đặt instance `VCS_S2` sang
   **RUN** (nút Run).
2. Kiểm tra nhanh bằng **watch table** trong TIA (cách chắc chắn nhất):
   - Trong Project tree: **PLC_S2 → Watch and force tables → Add new
     watch table**, đặt tên `W_S2`.
   - Thêm 4 dòng: `%I0.0`, `%Q0.0`, `%I0.1`, `"DB_Count".Count`.
   - Nhấn nút **"Monitor all"** (biểu tượng kính lúp) để online.
   - Nhấn **"Modify"** để ghi giá trị: đặt `%I0.0 = TRUE` → xem
     `%Q0.0` có thành TRUE không (phải thành TRUE trong 1 chu kỳ).
   - Xung `%I0.1`: đặt TRUE rồi FALSE vài lần → xem `"DB_Count".Count`
     tăng đúng số lần không.
   - Đặt `%I0.2 = TRUE` → Count về 0.
3. Nếu cả 3 kiểm tra trên đều đúng: **chương trình mẫu đã chạy thật trên
   PLCSIM**. Giữ instance ở RUN, chuyển sang Phần D.

> **Mẹo:** nếu TIA báo "không kết nối được" khi monitor, kiểm tra lại:
> instance đang PowerOn chưa, PG/PC interface có đúng PLCSIM không, và
> project đã tải đúng vào instance `VCS_S2` chưa (không phải instance
> khác).

## 5. Phần D — Chương trình console C# (em viết, anh chạy)

Phần này **anh không cần viết code**. Em viết chương trình console C# theo
đúng API của bản PLCSIM Advanced anh đang cài (đọc manual/header đi kèm
bản đó — docs/SPIKES.md/S2). Anh chỉ cần gửi em 3 thông tin ở bước D1,
rồi chạy file `.exe` em đưa ở bước D3.

> **Mã nguồn console đã commit:** các bản console dùng trong T-002 nằm ở
> `docs/test/T-002/v1/` (bản đầu), `v2/` (chờ Freeze trước mỗi lần ghi),
> `v3/` (E1 2-cycle), `v4/` (chẩn đoán lỗi `-14`, D1–D4) — mỗi thư mục đủ
> bộ `.cs` + `build.bat` + `README.md`. Build bằng `build.bat` (csc.exe,
> C# 5, net48, x64) trên máy Windows; xem README của từng bản để biết
> khác biệt và cách chạy.

### D1. Gửi em 3 thông tin (sau khi xong Phần A)

1. **Số bản API:** mở thư mục cài đặt PLCSIM Advanced, tìm thư mục con
   `API`. Đường dẫn thường có dạng:

   ```text
   C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\<ver>\
   ```

   (Đường dẫn thật lấy từ registry
   `HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`,
   giá trị `Path`, + `API\<ver>`.)

   Ghi lại: tên thư mục `<ver>` là gì (vd `8.0`), và **danh sách các file
   `.dll` trong đó** (chụp màn hình thư mục gửi em là nhanh nhất).

> **Kết quả thật 2026-12-01:** `API\6.0` chỉ có 3 file —
> `Siemens.Simatic.Simulation.Runtime.Api.x64.dll` (2.248.864 byte),
> `Siemens.Simatic.Simulation.Runtime.Api.x86.dll` (1.986.424 byte),
> `SimulationRuntimeApi.h` (170.117 byte). Không có assembly .NET riêng,
> không có `.lib`. DLL x64 **là assembly .NET thật**
> (`Siemens.Simatic.Simulation.Runtime.Api.x64`, Version **6.0.0.1**) —
> nạp được bằng `Assembly.LoadFile`. Manual API là HTML, không phải PDF:
> `C:\Program Files (x86)\Siemens\Automation\PLCSIMADV\documents\HTML5_API\en-US\index.html`
> (manual V6.0 UPD1 A5E53246567-AB 03/2024).
   - **DLL API không được phân phối lại** (docs/specs/M5-plcsim-s7-simaticml-spec.md/§3)
     — em chỉ cần biết **tên file và số bản**, không cần anh gửi file DLL.
2. **Tài liệu API:** trong thư mục cài đặt hoặc Start menu, tìm tài liệu
   **"SIMATIC S7-PLCSIM Advanced — Function Manual API"** (PDF). Ghi lại
   có tìm thấy không; nếu có, em sẽ đối chiếu tên phương thức với manual
   đó.
3. **Kết quả `dotnet --list-sdks`** (đã chạy ở bước A5) — để em biết build
   chương trình bằng công cụ nào trên máy anh.

### D2. Em viết chương trình — nó làm gì?

Chương trình console (tên dự kiến `VcsPlcsimHello.exe`, .NET Framework
4.8) làm đúng các bước của docs/OWNER-INBOX.md/T-002, theo thứ tự:

1. **Liệt kê instance** đang có (phải thấy `VCS_S2`).
2. **`PowerOn` / `Run`** instance `VCS_S2` (nếu chưa chạy).
3. **`UpdateTagList`** — nạp danh sách tag từ chương trình đã tải.
4. **Đọc/ghi bit theo vùng:** ghi `%I0.0 = TRUE`, chạy 1 chu kỳ, đọc
   `%Q0.0` (phải bằng TRUE); ghi `%I0.0 = FALSE`, đọc lại (phải bằng
   FALSE).
5. **Đọc/ghi byte theo vùng:** ghi 1 byte vào vùng input, đọc lại byte
   vùng output tương ứng.
6. **Đọc tag symbolic:** đọc `"DB_Count".Count` theo tên (không theo địa
   chỉ tuyệt đối).
7. **Xung I0.1 10 lần** (ghi TRUE → chạy 1 chu kỳ → ghi FALSE → chạy
   1 chu kỳ, lặp 10 lần), đọc `"DB_Count".Count` — phải bằng 10.
   **Quy tắc bắt buộc (rút ra 2026-12-01):** ở chế độ SingleStep, phải
   **chờ CPU thật sự Freeze** (đợi event sync-point / poll
   `OperatingState == Freeze`) **trước mỗi lần ghi input** — ghi ngay sau
   `RunToNextSyncPoint()` khi CPU còn đang Run sẽ bị mất (v1: 10 xung
   chỉ đếm được 2).
8. **Chế độ SingleStep + `RunToNextSyncPoint()` 1000 lần:** đặt
   `OperatingMode` sang SingleStep, gọi `RunToNextSyncPoint()` 1000 lần,
   đo thời gian (xem Phần E).
9. **Đo thời gian reset:** reset instance, đo mất bao lâu tới khi CPU về
   STOP rồi RUN lại được.
   **Lưu ý:** `MemoryReset()` **XÓA chương trình** khỏi instance — sau mỗi
   lần reset thành công phải tải lại chương trình từ TIA trước lần chạy
   sau. Ngoài ra reset chỉ chạy được khi **trial license đã được xác nhận**
   (`LicenseStatus == OK`); nếu chưa bấm OK ở hộp thoại trial thì reset
   lỗi `-14 InstanceNotRunning` (xem §8).

Chương trình **in toàn bộ kết quả ra màn hình** (log nguyên văn) và thoát
với mã 0 nếu mọi kiểm tra pass, mã khác 0 nếu có bước fail — kèm đúng
thông báo lỗi của API.

### D3. Anh chạy chương trình như thế nào?

1. Em gửi anh thư mục chứa `VcsPlcsimHello.exe` (qua kênh anh chọn —
   **không commit file `.exe` hay DLL Siemens vào repo**).
2. Đảm bảo instance `VCS_S2` đang **PowerOn** và chương trình mẫu đã tải
   (Phần C xong).
3. Mở **PowerShell**, chuyển vào thư mục chứa file `.exe`:

   ```powershell
   cd F:\Coding\VCS_S2_Hello_Console
   .\VcsPlcsimHello.exe > ket-qua-s2.txt 2>&1
   ```

   (Đổi tên thư mục theo đúng chỗ em gửi file.)
4. Đợi chương trình chạy xong (phần SingleStep 1000 lần chạy nhanh, chỉ
   vài giây tới vài chục giây).
5. Mở file `ket-qua-s2.txt`, kiểm tra dòng cuối: **PASS** hay **FAIL**.
6. Gửi em **toàn bộ file `ket-qua-s2.txt`** (dán nguyên văn vào chat hoặc
   gửi file) — xem Phần F.

> **Lưu ý:** chạy console bằng **đúng tài khoản Windows đã vào nhóm
> `PlcSimUsers`** (bước A4). Nếu chương trình báo lỗi quyền truy cập
> (access denied / unauthorized), 99% là do nhóm — xem §8.

## 6. Phần E — Các phép đo và bảng ghi kết quả

Chương trình console ở Phần D tự đo và in ra các số sau. Anh chỉ cần
**copy số từ log** vào bảng này (hoặc gửi nguyên file log cho em, em điền
hộ). Đơn vị: mili-giây (ms) cho thời gian, chu kỳ/giây cho tốc độ.

| # | Phép đo | Cách đo (console làm) | Kết quả của anh | Kỳ vọng |
|---|---|---|---|---|
| E1 | **RTT một lần trao đổi** | Ghi 1 bit input + chạy **2 chu kỳ** + đọc output; lặp 100 lần, lấy trung bình | **PASS — 15.771,6 µs/exchange** (100 lần, 0 mismatch, 1577,2 ms) | Có số là được (chưa có ngưỡng) |
| E2 | **Số chu kỳ/giây ở lockstep** | `RunToNextSyncPoint()` 1000 lần, đo tổng thời gian T → 1000/T chu kỳ/giây | **PASS — ~1200 chu kỳ/giây** (1207,7 / 1194,7 / 1197,6 qua 3 lần chạy) | 1000 lần chạy xong không lỗi |
| E3 | **Thời gian reset instance** | Từ lúc gọi reset tới lúc CPU về STOP và sẵn sàng RUN lại | **43–47 s** (đo 2 lần: 42.893 ms v1, 46.588 ms v4) | Có số là được |
| E4 | **Hành vi khi ghi input** | Ghi `%I0.0 = TRUE` **trước** chu kỳ → chạy 1 chu kỳ → đọc `%Q0.0`. Ghi `%I0.0` **giữa** chu kỳ → đọc `%Q0.0` | **PASS — input latch trễ đúng 1 cycle** (xem ghi chú dưới bảng) | Input ghi trước chu kỳ phải được lấy ngay trong chu kỳ đó |
| E5 | **Đọc/ghi byte theo vùng** | Ghi 1 byte input, đọc byte output | **PASS** | Pass |
| E6 | **Đọc tag symbolic** | Đọc `"DB_Count".Count` theo tên | **PASS** (giá trị = 10 sau 10 xung I0.1) | Pass (giá trị = 10 sau 10 xung I0.1) |
| E7 | **Số instance theo giấy phép** | (Hỏi/trao đổi, không đo bằng console) Tạo instance thứ 2 có được không? | **PASS — instance thứ 2 `VCS_S2_B` chạy được, 2 instance đồng thời, KHÔNG báo `LimitReached (-33)`**; giới hạn trần chưa đo (chỉ biết ≥ 2) | Ghi rõ giới hạn giấy phép bản V8 |

> **Quy tắc one-cycle input-latch lag (đo 2026-12-01, console v2/v3):**
> giá trị input ghi lúc CPU đang Freeze được **latch ở sync point kế**,
> rồi cycle **sau nữa** mới tiêu thụ — tức trễ đúng 1 cycle so với cách đo
> 1-cycle ngây thơ (v2: đọc luôn bằng giá trị ghi ở lần lặp trước, 99/100
> mismatch). Vì vậy E1 đúng = **write + 2 cycle + read** (v3: 0 mismatch).
> ~14 ms trong avg E1 là overhead chờ freeze của console; 2 cycle thô
> ≈ 1,67 ms — engine M5 đợi bằng event có thể đạt ~600 bước/s, console
> chờ kiểu poll chỉ ~63 bước/s.
>
> **Tên tag thật:** STagInfo.Name trả về `DB_Count.Count` (**không** ngoặc
> kép) — khác dạng manual `"DB_Count".Count`.

**Tiêu chí ĐẠT của T-002** (docs/OWNER-INBOX.md/T-002): đọc/ghi bit &
byte vùng được; `RunToNextSyncPoint()` chạy 1000 lần; có số RTT và
chu kỳ/giây. Không có ngưỡng tốc độ cứng ở spike này — số đo dùng để
thiết kế M5, không phải để pass/fail M5 ngay.

## 7. Phần F — Dán kết quả về đâu

Chọn **một** trong hai cách (cách 1 nhanh nhất):

**Cách 1 — Dán vào chat (khuyên dùng):**

- Dán **nguyên văn** file `ket-qua-s2.txt` (log console) vào chat, kèm
  dòng đầu: `docs/OWNER-INBOX.md/T-002`.
- Kèm theo 5 dòng phiên bản ở cuối Phần A (TIA, PLCSIM Advanced, giấy
  phép, nhóm Windows, `dotnet --list-sdks`).
- Nếu có lỗi: dán **nguyên văn thông báo lỗi + ảnh chụp màn hình** (theo
  docs/OWNER-INBOX.md/T-002) — em sẽ chẩn đoán, anh đừng sửa bừa.

**Cách 2 — Em ghi vào repo:**

- Em ghi kết quả vào `docs/spikes/S2-plcsim.md` (theo mẫu cuối
  docs/SPIKES.md: câu hỏi / cách làm / kết quả / kết luận / quyết định
  đề xuất / việc tiếp theo) và `docs/facts/plcsim-api-*.md` (các mục
  F-xxx đánh dấu `VERIFIED`).
- Anh chỉ cần gửi log như Cách 1; em lo phần ghi file + PR.

## 8. Xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân hay gặp nhất | Làm gì |
|---|---|---|
| Mở PLCSIM báo lỗi quyền / "Access denied" | Tài khoản chưa vào nhóm `PlcSimUsers` | Làm lại bước A4, đăng xuất/đăng nhập lại Windows |
| TIA không tìm thấy instance khi Download | Instance chưa PowerOn; hoặc PG/PC interface không phải PLCSIM | PowerOn instance (C1.6); chọn đúng interface PLCSIM (C2.2–C2.4) |
| Download báo "CPU already in RUN" / không tải được | CPU đang RUN | Đặt CPU về STOP trong Runtime Manager rồi tải lại |
| Compile lỗi (OB1/DB) | Gõ sai địa chỉ tag (thiếu `%`, sai tên DB) | So lại từng địa chỉ với §3 Phần B; chụp lỗi gửi em |
| Watch table không online được | Chưa tải chương trình; sai instance; card mạng ảo thiếu | Kiểm tra lại C2 + C3; xem card ở bước A5.2 |
| Console báo không tìm thấy instance | Tên instance gõ sai / instance chưa PowerOn | Kiểm tra tên `VCS_S2` trong Runtime Manager |
| Console lỗi `BadImageFormatException` / không load được DLL | Build sai bản API (vd build theo V7 mà máy cài V8) | Gửi em danh sách DLL ở bước D1.1 — em build lại đúng bản |
| Console báo lỗi license | Hết giấy phép / giấy phép không bao instance này | Chụp đúng thông báo gửi em; đừng mua thêm vội |
| `DB_Count.Count` không tăng khi xung I0.1 | Khối CTU nối sai (CU/R/PV/CV) hoặc R đang giữ TRUE | So lại Network 2 với §3 Phần B; kiểm tra `%I0.2` đang FALSE |
| Q0.0 không theo I0.0 | OB1 chưa tải / CPU chưa RUN / Network 1 nối sai | Kiểm tra lại C2, C3; xem Network 1 có đúng contact `%I0.0` → coil `%Q0.0` không |
| Chỉ thấy **S7-PLCSIM (standard)**, không thấy Advanced | Máy chưa cài bản Advanced | Dừng, báo em — bản standard không làm được spike này |
| TIA/PLCSIM treo khi tạo instance | (Hiếm) xung đột driver/card mạng ảo | Khởi động lại máy, thử lại 1 lần; vẫn lỗi thì chụp màn hình gửi em |
| Download báo "Error downloading to module CPUcommon" / "Loading has been aborted" | Chưa bật simulation support ở project | Vào Project Properties → Protection → tick "Support simulation during block compilation" → recompile hardware → Load lại (xem B5) |
| Download báo "Connection was lost during download" / "preconditions are not met" | Instance kẹt Freeze/SingleStep hoặc runtime lỗi sau MemoryReset | Kiểm tra state/mode instance ở Runtime Manager; power-cycle instance (PowerOff → PowerOn); nếu runtime kẹt hẳn thì xóa instance tạo mới rồi tải lại |
| `PowerOn` qua API lỗi `-10 ConnectionError` / instance đang Off | Chưa bấm OK ở hộp thoại cảnh báo trial license | Bấm OK ở hộp thoại trial trong Runtime Manager rồi PowerOn lại (xem A3) |
| `MemoryReset()` lỗi `-14 InstanceNotRunning` | Trial license chưa được xác nhận (`LicenseStatus = WarningTrialModeActive (44)`) | Bấm OK ở hộp thoại trial để `LicenseStatus` thành `OK (0)` rồi gọi lại `MemoryReset` — reset = tắt process + khởi động lại, restart bị chặn khi trial chưa xác nhận |
| Sau `MemoryReset()` thành công, chương trình "mất" (Q0.0 không theo I0.0) | `MemoryReset()` **xóa chương trình** khỏi instance (đúng hành vi, không phải lỗi) | Tải lại chương trình từ TIA trước lần chạy sau (xem D2 bước 9) |
| Console v1: 10 xung I0.1 chỉ đếm được 2 | Ghi input khi CPU chưa Freeze thật (ghi ngay sau `RunToNextSyncPoint()`) | Luôn chờ Freeze trước mỗi lần ghi ở SingleStep (xem D2 bước 7) |

**Nguyên tắc khi gặp lỗi lạ:** dừng ở đúng bước đó, **chụp màn hình +
copy nguyên văn thông báo lỗi**, gửi em. Đừng thử "sửa bừa" nhiều cách
liên tiếp — mỗi lần thử đều làm mất dấu vết gốc, em khó chẩn đoán.

## 9. Checklist cuối

Tick khi xong từng mục (copy checklist này vào tin nhắn cuối gửi em cũng được):

- [ ] A1–A5: đã ghi đủ 5 dòng phiên bản + giấy phép + nhóm + .NET + card mạng.
- [ ] B1–B6: project `VCS_S2_Hello` tạo xong, compile **0 errors, 0 warnings**.
- [ ] C1–C3: instance `VCS_S2` đã tạo, chương trình đã tải, CPU RUN;
      watch table kiểm tra tay **I0.0 → Q0.0 đúng**, **Count tăng đúng**,
      **I0.2 reset Count về 0**.
- [ ] D1: đã gửi em số bản API + danh sách DLL + tài liệu API (có/không).
- [ ] D3: đã chạy `VcsPlcsimHello.exe`, có file `ket-qua-s2.txt`.
- [ ] E1–E7: đã có đủ 7 số trong bảng Phần E (hoặc đã gửi nguyên file log).
- [ ] F: đã dán kết quả vào chat với ID `docs/OWNER-INBOX.md/T-002`.

## 10. Ghi chú

- **T-002 không phải là nghiệm thu M5.** Nó chỉ trả lời "PLCSIM Advanced
  có làm được lockstep không, nhanh tới đâu, giấy phép thế nào". Nghiệm thu
  thật của M5 là conformance 14 thí nghiệm (docs/specs/M5-plcsim-s7-simaticml-spec.md/§10),
  dùng dự án `VCS_Conformance` riêng — làm sau, khi T-002 đã xong.
- **Không sửa dự án mẫu để "cho chạy được".** Nếu chương trình mẫu lỗi,
  đó là dữ liệu (ghi vào log), không phải thứ cần giấu — sửa kỳ vọng để
  cho xanh là cấm (docs/AGENTS.md §6).
- **Không đưa dữ liệu khách hàng / project thật vào spike này.** Chỉ dùng
  project mẫu `VCS_S2_Hello` tự tạo. File SimaticML thật (≥ 10 file) là
  việc của docs/OWNER-INBOX.md/T-003, làm riêng, đưa vào kho fixture
  riêng, không commit vào repo.
- **Giấy phép và pháp lý:** DLL API của Siemens **không được phân phối
  lại**; công cụ Bridge Agent/TIA Export sau này phụ thuộc phần mềm
  Siemens của người dùng — xem docs/specs/M5-plcsim-s7-simaticml-spec.md/§12
  và §19 mục 8 trước khi thương mại hóa.
- **Nếu anh muốn làm T-003 luôn sau đó:** hướng dẫn riêng cho T-003
  (xuất SimaticML) sẽ viết tương tự khi tới đó — đừng gộp 2 spike vào
  một buổi, mỗi spike 1 ngày.
- **T-002 ĐÃ XONG 2026-12-01** (E1–E7 đủ, xem §6; chi tiết
  docs/spikes/S2-plcsim.md). **Trial PLCSIM Advanced hết ~22/12/2026** —
  mọi việc M5 cần PLCSIM thật phải làm trong cửa sổ này hoặc có giấy phép
  mới.
- **csc.exe là C# 5** (.NET Framework 4.8.1): code console phải tránh cú
  pháp C# 6/7 (pattern matching…); kiểm biên dịch với `LangVersion 5` +
  net48 + x64 trước khi gửi. File log console do PowerShell `>` tạo ra
  là **UTF-16LE** — đọc bằng `iconv -f UTF-16LE -t UTF-8`.


## 11. Nhánh V21 (bắt buộc) — chạy lại T-002 trên PLCSIM Advanced V8.0

> Quyết định docs/OWNER-INBOX.md/D-012 (2026-12-02, đính chính 2026-12-03, dời pin 2026-12-05): VCS ưu tiên TIA V21.0 (bản gốc, 21.0.0.0)
> + PLCSIM Advanced V8.0 Update 1, đồng thời hỗ trợ TIA V19. Phần 1–10
> trên là nhánh V19 (đã đo xong 2026-12-01 trên PLCSIM V6.0 Update 1).
> Mục này là nhánh V21 — **bắt buộc** trước khi VCS tuyên bố hỗ trợ V21.
> Chạy lại **toàn bộ** T-002 (Phần A–F) trên rig V21, không tái dùng kết
> quả V19 để kết luận cho V21.

### 11.1 Bẫy phải biết trước: V6.0 và V8.0 KHÔNG cài song song được

Siemens (manual PLCSIM Advanced): "When you install S7-PLCSIM Advanced,
you update any earlier version to the current version." — cài V8.0 sẽ
**thay thế V6.0** trên cùng một PC. Chọn **một** trong hai cách trước khi
bắt đầu:

- **(a) Máy/VM thứ hai cho V21+V8.0** (khuyến nghị nếu cần giữ rig V19+V6.0
  nguyên vẹn cho dự án cũ — vd trial V6.0 còn hạn tới ~22/12/2026).
- **(b) Nâng cấp máy hiện tại lên V8.0**, rồi **đo lại cả project V19
  trên V8.0** (V8.0 hỗ trợ project TIA V14–V21 — nhưng phải đo lại, không
  giả định; xem test 9 trong checklist nghiên cứu V21 vs V19).

Ghi rõ đã chọn (a) hay (b) vào bảng kết quả §11.6. Nếu chọn (b) thì kết
quả V19 cũ (Phần E) vẫn giữ nguyên làm baseline, và thêm một cột "V19
trên V8.0" để đối chiếu.

### 11.2 Phần A' — Kiểm tra phiên bản V21

Làm lại Phần A với bản V21:

- **A1'.** TIA Portal **V21.0 (bản gốc)** (ghi đúng bản anh thấy; nếu máy cài
  V21.1 thì ghi rõ V21.1 — xem docs/open-questions.md/OQ-423, V21.1 không
  phải bản chính — đã đóng 2026-12-03). Firmware CPU 1511-1 PN khi thêm thiết bị: kỳ vọng
  **V4.1** (V19 là V3.1).
- **A2'.** **S7-PLCSIM Advanced V8.0 Update 1** (đúng bản đã cài — xem
  docs/open-questions.md/OQ-420, đã đóng 2026-12-03, supersede 2026-12-05). Ghi đúng bản anh thấy. Vẫn phân biệt bản
  **Advanced** với **S7-PLCSIM V21 (standard)** — standard không có API,
  không dùng được.
- **A3'.** Giấy phép PLCSIM Advanced V8.0: trial 21 ngày hay giấy phép
  mua? (docs/open-questions.md/OQ-421 ĐÃ ĐÓNG 2026-12-05: license mua riêng trên máy mới,
  không dùng SUS — ghi đúng loại license anh thấy).
- **A4'/A5'.** Nhóm `PlcSimUsers` / `Siemens TIA Openness` và .NET/card
  mạng ảo: kiểm tra lại như Phần A (nhóm Windows độc lập phiên bản,
  nhưng kiểm lại cho chắc sau khi cài đặt mới).

### 11.3 Phần B' — Tạo dự án mẫu mới trên V21 (KHÔNG mở project V19 bằng V21)

- Tạo project **mới** trên TIA V21 (tên gợi ý `VCS_S2_V21`), làm lại
  Phần B (CPU 1511-1 PN **FW V4.1**, OB1 sao chép `%I0.0 → %Q0.0`,
  `DB_Count`, bật simulation support, compile).
- **TUYỆT ĐỐI KHÔNG mở project V19 (`VCS_S2`, `.ap19`) bằng TIA V21 để
  "tái dùng"**: TIA V21 sẽ migrate project lên V21 một chiều, không quay
  lại được — project gốc V19 sẽ mất. Muốn đối chiếu V19/V21 thì tạo
  project V21 mới với **cùng nội dung** (cùng OB1/DB), không phải cùng
  file.

### 11.4 Phần C'/D' — Instance V8.0 + console theo API 8.0

- Tạo instance từ project V21, tải chương trình, chạy (làm lại Phần C).
- Console C#: **console v4 hardcode đường dẫn `API\6.0`**
  (`docs/test/T-002/v4/VcsPlcsimHelloV4.cs:85`) — **KHÔNG chạy được
  trên máy chỉ có V8.0** (thư mục là `API\8.0`). Em sẽ viết console mới
  (hoặc tham số hóa đường dẫn theo version) build theo **API 8.0**
  trước khi anh chạy nhánh V21 — anh **không tự sửa** đường dẫn trong
  console v4. Gửi em kết quả A1'/A2' trước như D1.
- **Câu hỏi riêng nhánh V21 (ghi vào bảng kết quả):** client build theo
  API 6.0 có chạy trên runtime V8.0 không (docs/open-questions.md/OQ-422)?
  Thử **sau** khi console API 8.0 đã chạy được — không thử trước để khỏi
  lẫn lỗi.
- **ĐÁP ÁN OQ-422 — CÓ (đo 2026-12-10 15:58, docs/open-questions.md/OQ-422
  ĐÃ ĐÓNG):** console v3b (docs/test/T-002/v3b/, bản sao trung thực của
  v3, client API 6.0, instance `VCS_2`) chạy đủ trên runtime V8.0:
  nạp assembly `Siemens.Simatic.Simulation.Runtime.Api.x64` Version
  **6.0.0.1** từ `API\6.0`, Manager `Version` báo 524288 (= 8.0.0.0),
  S01–S12: **13 PASS, 0 FAIL**. E1 **15.680,8 µs** (0 mismatch),
  E2 **5319,1 cycles/s** (1000x trong 188 ms), E3 **3.554 ms** — gần y
  hệt console v5 (client API 8.0, cùng rig/instance: 15.635,6 µs /
  5618,0 cycles/s / 3.530 ms; chênh +0,3% / −5,3% / +0,7%, cỡ nhiễu
  giữa các lần chạy). **Suy ra (SUY ĐOÁN, so sánh có kiểm soát trên
  cùng rig, chỉ khác bản API client): bản API client KHÔNG phải nguyên
  nhân khiến E2/E3 nhanh hơn V19 — còn lại phiên bản runtime và/hoặc
  phần cứng.** `MemoryReset()` qua client 6.0 cũng chạy được (3.554 ms)
  và vẫn xóa chương trình như thường — tải lại từ TIA trước lần sau.

### 11.5 Phần E' — Đo lại E1–E7 + 2 phép đo mới

- Đo lại **đủ E1–E7** trên V8.0 (RTT exchange, cycles/s lockstep, thời
  gian reset, input latch, byte area, tag symbolic, 2 instance). Ghi
  kết quả vào **bảng riêng** (§11.6) — không ghi đè bảng V19.
- **E8 (mới).** Kết nối Runtime Manager **được mã hóa từ V8.0**: nếu
  console/agent nối **remote** (không phải localhost) thì thử đường
  remote trên V8.0 và ghi kết quả; dùng local thì ghi "local — chưa thử
  remote".
- **E9 (mới).** Project **V19 (FW V3.1)** tải lên instance V8.0 (chỉ
  khi chọn cách (b) ở §11.1): có chạy được không, có khác gì so với
  trên V6.0 không.

### 11.6 Bảng ghi kết quả nhánh V21 (chép bảng này, đừng sửa bảng V19)

| Mục | Kết quả V21 (ghi đúng số/bản anh thấy) |
|---|---|
| Cách giữ rig V19 (§11.1) | (a) máy thứ hai — máy mới hoàn toàn (rig V21 khác máy với rig V19) |
| TIA Portal | V21.0 (bản gốc) |
| PLCSIM Advanced | V8.0 Update 1 |
| Instance | `VCS_2` (ID=0, CPUType CPU1511, IP 192.168.0.1) |
| API | 8.0.0.1 (assembly `Siemens.Simatic.Simulation.Runtime.Api.x64`, Version=8.0.0.1; Manager Version=524288 = 8.0.0.0) |
| Ngày chạy console v5 | 2026-12-10 15:20 (log `ket-qua-s2-v5.txt`, S01–S12: 13 PASS, 0 FAIL) |
| Firmware CPU 1511-1 PN | V4.1 |
| Tên project V21 | `VCS_S2_Hello` (tạo mới trên V21, không migrate từ V19) |
| Giấy phép V8.0 | giấy phép mua riêng (đã xác nhận 2026-12-05 — docs/open-questions.md/OQ-421 ĐÃ ĐÓNG) / trial 21 ngày (hết __) |
| E1 RTT exchange | **15.635,6 µs** (100 lần, 0 mismatch; 1563,6 ms) |
| E2 cycles/s lockstep | **5618,0 cycles/s** (1 lần chạy: 1000x `RunToNextSyncPoint` trong 178 ms, avg 178,0 µs/cycle) |
| E3 thời gian reset | **3.530 ms** (`MemoryReset` + settle về Stop; chương trình bị xóa, cần tải lại từ TIA) |
| E4 input latch | PASS (10 xung → Count=10; input latch trễ đúng 1 cycle như V19) |
| E5 byte area | PASS (byte area round trip) |
| E6 tag symbolic | PASS (tag `DB_Count.Count`, Count cuối = 10) |
| E7 2 instance | **PASS — instance thứ 2 `VCS_2_B` (S7-1500) lên STOP song song với `VCS_2`, KHÔNG báo `LimitReached (-33)`**; giới hạn trần chưa đo (chỉ biết ≥ 2) |
| E8 remote/encrypted Runtime Manager | local — chưa thử remote (CHỐT 2026-12-11: chỉ dùng local, không cần đo remote) |
| E9 project V19 trên V8.0 | không áp dụng (rig mới, cách (a)) — ĐÃ ĐÓNG 2026-12-11 |

- **T-002 ĐÃ ĐÓNG 2026-12-11 (quyết định owner 13:59 +07):** E1–E7 đo đủ V21, OQ-422 đóng (CÓ), E8 chốt local, E9 N/A cách (a).

- **So với V19 (docs/test/T-002-test-guide.md/§6):** E1 gần như giống hệt
  (~15,6 ms so với ~15,8 ms); E2 nhanh ~4,7x (5618 so với ~1200);
  E3 nhanh ~12x (3,5 s so với ~45 s).
- **CAVEAT (ghi rõ, SUY ĐOÁN / chưa tách được):** rig V21 là máy mới hoàn
  toàn, khác máy với rig V19 — các delta trên gộp cả phiên bản runtime +
  phần cứng, **KHÔNG được quy cho riêng API version**. Muốn tách riêng
  ảnh hưởng của phiên bản thì phải đo cùng một máy.
- Giả định "API 8.0 giữ nguyên mặt .NET như 6.0" **ĐÃ ĐƯỢC XÁC NHẬN** bởi
  lần chạy này: console v5 (late-bound qua reflection) bind đủ mọi member
  đã dùng ở V19 (`SimulationRuntimeManager`, `IInstance`, `IIOArea`,
  `PowerOn`/`Run`/`MemoryReset`/`UpdateTagList`/`ReadInt16`/`RunToNextSyncPoint`/`RegisterOnSyncPointReachedEvent`/`WaitForOnSyncPointReachedEvent`,
  `InputArea`/`OutputArea` mỗi vùng 32768 byte) — xem
  docs/facts/plcsim-api-v8.md.
- docs/open-questions.md/OQ-422 (client build API 6.0 có chạy trên runtime
  V8.0 không) **ĐÃ ĐÓNG 2026-12-10 — ĐÁP ÁN: CÓ** — console v3b (client API
  6.0, assembly 6.0.0.1) chạy 15:58, S01–S12 13 PASS, 0 FAIL (E1 15.680,8
  µs, E2 5319,1 cycles/s, E3 3.554 ms — gần y hệt console v5); xem
  docs/test/T-002/v3b/ và docs/test/T-002-test-guide.md/§11.4.

- Kết quả đo được ghi thành facts mới **`docs/facts/plcsim-api-v8.md`**
  (F-xxx riêng cho V8.0) — **không sửa** `docs/facts/plcsim-api-v6.md`
  (bằng chứng V19 giữ nguyên).
- Dán kết quả về như Phần F (ID "docs/OWNER-INBOX.md/T-002", ghi rõ
  "nhánh V21").
