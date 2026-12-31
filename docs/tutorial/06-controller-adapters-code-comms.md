# Chương 6 — Controller, code SCL và comms: SoftPlc nội bộ tới gateway thật

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 45–60 phút · Tiên quyết: chương 5,
> crusher đang mở sạch, server chạy `--no-comms` như chương 1–2 ·
> Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung 1440×900,
> Chromium headless (swiftshader) từ server thật phục vụ bản sao
> crusher-sequence, chụp 2026-12-25; chú thích đánh số trong caption
> khớp số bước.

## Bạn sẽ làm được gì

Bạn đọc được controller của crusher: một **SoftPlc nội bộ** (PLC1,
mode builtin, vendor siemens, scan 100 ms) chạy code SCL thật trong
`plc/` — OB1 + FB_Motor + FB_Delay — và phân biệt nó với **adapter
ngoài** (PLCSIM Advanced, S7) và **comms gateway** (Modbus TCP
server, OPC UA server) theo đúng build tại commit đóng băng. Bạn
biết chỗ import SCL/Openness, chỗ cấu hình gateway trong
`comms/comms.yaml`, và giới hạn nào cần rig thật mới kiểm được.
Chương này không nối PLC thật và không sửa code mẫu.

## Khái niệm trong 5 phút

Bốn lớp đừng trộn:

- **SoftPlc nội bộ (builtin):** trình thông dịch SCL chạy trong
  server VCS, tất định theo sim time, snapshot/replay được. Crusher
  dùng lớp này: `vcs.project.yaml` khai một controller `PLC1`,
  `mode: builtin`, `vendor: siemens`, `scanPeriodMs: 100`, dự án
  `stepMs/plcScanMs` đều 100, seed 1. Mọi số chương 8 (RUN_FB sau 7
  bước…) là của lớp này.
- **Adapter ngoài:** cầu nối tới controller chạy ngoài VCS —
  PLCSIM Advanced qua bridge, CPU/PLCSIM qua S7 (PUT/GET). Adapter
  thật cần PLCSIM/rig và dữ liệu thật; tutorial không chạy chúng,
  màn hình chỉ hiện trạng thái **Chưa cấu hình adapter — chưa nối
  agent**. Controller ngoài không tất định tuyệt đối: recording/
  replay với nó chỉ best-effort, snapshot có thể bị khóa nếu adapter
  không hỗ trợ (chương 8).
- **Comms gateway:** VCS đóng vai server cho SCADA/HMI ngoài đọc/ghi
  tag — theo build tại commit đóng băng, `comms/comms.yaml` khai
  `modbusServers` (Modbus TCP) và `opcuaServers` (OPC UA server),
  kèm `gateways`/`adapters` cho kết nối ngoài. Đừng hứa giao thức
  ngoài danh sách này. Chạy `--no-comms` như tutorial từ chương 1
  thì không gateway nào khởi động, thanh trạng thái ghi `Comms: 0`.
  Ghi từ SCADA/gateway là **đầu vào ngoài**: nó vào journal theo
  bước mô phỏng như mọi thao tác watch/HMI, không ghi tắt qua mặt
  logic PLC. Tag/node SCADA thật chờ X-005; ví dụ trong repo là
  fixture tổng hợp `examples/scada/`.
- **Import code:** hai cửa khác nhau. **TIA Import (SimaticML)** nạp
  export từ TIA Portal theo mode `symbols` (chỉ bảng symbol/tag),
  `logic` (chỉ logic) hoặc `all`, luôn có **Compatibility Report
  (dry-run)** trước **Commit vào project**. **Rung intake**
  `.zap21` là cửa xem archive chỉ tư vấn — chương 7, không phải
  đường nạp chương trình chuẩn FAT; exporter Openness vẫn là nguồn
  chuẩn.

Quyền và mạng: mặc định server bind `127.0.0.1`, vai
`engineer (localhost)` không cần token. Mở ra LAN là quyết định
triển khai riêng: cấp token từng vai bằng CLI `vcs token generate
<role>`, dán hash scrypt vào `workspace.yaml` (chương 21; biến cũ
`VCS_ADMIN_TOKEN` đã deprecated), HTTPS qua cặp `VCS_TLS_CERT` +
`VCS_TLS_KEY` (thiếu/sai một trong hai thì server dừng nêu lỗi,
không rơi xuống HTTP im lặng), và phân vai
engineer/instructor/trainee/witness ép ở server (vai chỉ xem bấm
nút ghi sẽ bị chặn 403, không phải chỉ mờ nút). Kit offline chương
1 cố ý chỉ nghe localhost — đừng sửa launcher để mở LAN.

## Làm theo từng bước

Crusher đang mở, server `--no-comms`, Problems 0/30.

1. Menu **Điều khiển & mô phỏng → Controller**, tab **PLC** của hub
   legacy (route `/p/crusher-sequence/controller/code`). Màn **PLC
   Workspace** liệt kê **File PLC**: `FB_Delay.scl`,
   `FB_Delay_DB.scl`, `FB_Motor.scl`, bảy instance DB
   `FB_Motor_DB_<EQ>.scl` (AF01, BC01, BC02, BC03, CR01, FN01,
   OP01), `OB1.scl`, nút **File mới**, và trạng thái **Build OK**
   cạnh nút **Build**/**Lưu**. Chưa mở file thì vùng soạn ghi "Chưa
   mở file — chọn file bên trái". Panel **Watch** dưới ghi "Chưa có
   ref nào — thêm ref để theo dõi"; panel **Plant — Lỗi & Quan sát**
   liệt kê lỗi thiết bị tiêm được theo equipment (vd PS01
   stuckActive/stuckInactive/chatter) — tiêm lỗi học trọn ở chương
   10 qua màn Lỗi của run console.

   ![PLC Workspace crusher: danh sách file SCL FB_Delay FB_Motor bảy instance DB và OB1, trạng thái Build OK, panel Watch trống và Plant Lỗi Quan sát](assets/ch06/controller-code.png)

   *Hình 6.1 — (1) Code SoftPlc của crusher: 11 file SCL, Build OK.
   Đây là chương trình PLC thật của mẫu, không phải sơ đồ minh họa.*

2. Mở `OB1.scl` và đọc ba khối theo thứ tự scan: gọi `FB_Delay`
   trước (trễ dầu thấp 5 s, zero-speed 10 s/máy, dòng CR01 quá
   110% trong 10 s, nhiệt vòng bi quá 95 °C trong 5 s), tính mặt nạ
   interlock từng máy (ESTOP, pull-cord, hạ nguồn đang chạy, mức
   LSH/LSHH), rồi gọi `FB_Motor` từng máy theo thứ tự khởi động
   FN01 trước, AF01 cuối. Mở `FB_Motor.scl` đọc luật chốt: seal hút
   khi có cạnh lên của start **và** stop-ok, overload-ok, permissive
   đều đúng **và** chưa fault; fault chốt khi đang chạy mà mất
   overload-ok hoặc mất feedback quá 3 s; reset chỉ xóa fault khi
   overload-ok đã trở lại. Hai file này giải thích mọi số đo chương
   8/10 — đọc chúng trước khi chạy là cách học đúng thứ tự. **Không
   sửa, không bấm Lưu** trên mẫu. Nếu bạn lỡ gõ sửa (nhãn file hiện
   **(Chưa lưu)**) rồi chuyển tab/màn khác, VCS hỏi hộp thoại
   **Thay đổi chưa lưu**: **Ở lại** (mặc định, Esc cũng vậy) giữ
   nguyên nội dung đang sửa, **Bỏ thay đổi** mới rời màn và mất phần
   chưa lưu — không còn mất im lặng (P6.7.6/OQ-712). Luật này áp cho
   mọi editor có trạng thái chưa lưu (Plant, Comms, Topology,
   Builder…), kể cả đóng/tải lại trang và bấm nút **Back/Forward**
   của trình duyệt (P6.7.7/OQ-713): Back khi chưa lưu cũng hỏi
   **Ở lại**/**Bỏ thay đổi** như chuyển tab, không còn mất im lặng.

3. Sang tab **TIA Import** (route
   `/p/crusher-sequence/controller/import`). Màn **TIA Import
   (SimaticML)** có ô **Thư mục export TIA (trên máy chạy server)**,
   chọn **Mode** `symbols`/`logic`/`all`, nút **Xem Compatibility
   Report (dry-run)** và **Commit vào project**, ghi chú thư mục
   chứa file `.xml` (+ `manifest.json` nếu có), đường dẫn tuyệt đối
   hoặc tương đối so với thư mục project. Trạng thái ban đầu: "Chưa
   có report — nhập thư mục export rồi chạy dry-run." Quy trình
   đúng với dữ liệu thật: dry-run đọc report tương thích trước
   (symbol nào khớp, logic nào không hỗ trợ), chỉ commit khi report
   sạch hoặc mọi lệch đã được chấp nhận có ghi chép. Tutorial không
   có export TIA thật để nạp — mẫu thật chờ dữ liệu TIA của dự án;
   CLI song song là `pnpm vcs tia report <thư-mục-export>` (chỉ xuất
   report, không ghi) và `pnpm vcs tia import --help`.

4. Sang màn **adapter/comms** (route
   `/p/crusher-sequence/controller/adapters`, tab **Comms** của hub).
   Vì server chạy `--no-comms`, màn **Communications** ghi **Chưa
   có gateway hay adapter nào**, và khối **Adapter ngoài** liệt kê
   **PLCSIM Advanced** cùng **S7 (CPU/PLCSIM qua S7comm)** đều ở
   trạng thái **Chưa cấu hình adapter — chưa nối agent**. Đọc đúng
   ý: khả năng đã đăng ký trong build (panel Chi tiết chương 1 liệt
   kê Vendor đã đăng ký), nhưng chưa nối thiết bị nào. Event log
   dock vẫn trống — khi gateway thật chạy, dock chỉ ghi **chuyển
   trạng thái** gateway/endpoint một dòng mỗi lần đổi, dòng trùng
   gộp `×N`, không đổ nhịp tim thống kê mỗi giây (bản sửa P6.7.1,
   chương 1 bước 9).

   ![Màn Communications khi chạy no-comms: chưa có gateway hay adapter nào, PLCSIM Advanced và S7 đều chưa cấu hình adapter chưa nối agent](assets/ch06/controller-adapters.png)

   *Hình 6.2 — (4) Adapter/comms ở trạng thái chưa nối: gateway
   không khởi động vì --no-comms, adapter ngoài chưa cấu hình.
   Đây là trạng thái đúng của tuyến tutorial nội bộ.*

5. Đọc cấu hình gateway bằng file ví dụ có sẵn (không chạy): mở
   `training-data/ch06/comms.yaml` (kit) hoặc
   `docs/tutorial/training-data/ch06/comms.yaml` (mã nguồn; bản
   gốc trong repo là `examples/scada/modbus/comms.yaml`, manifest
   training-data khai cả hai đường). File khai một
   `modbusServers` id `modbus-motor`, controller PLC1, host
   `127.0.0.1`, port 1502, unitIds [1], `autoMap` include `*` và
   một dòng map ghim `FAULT_LAMP` vào coil 10 cho địa chỉ SCADA ổn
   định. Cách dùng ghi ngay đầu file: chép thành
   `<dự-án>/comms/comms.yaml` rồi `pnpm vcs comms export <dự-án>`
   xuất mapping Modbus ra CSV mà không cần server chạy;
   `pnpm vcs comms lock <dự-án>` khóa địa chỉ vào file lock để địa
   chỉ SCADA không trôi khi thêm tag. Bài phụ trên bản sao
   motor-interlock: chép file ví dụ vào bản sao, chạy `comms
   export`, đối chiếu CSV sinh ra với
   `training-data/ch06/modbus-motor-interlock.generated.csv`
   (kit; mã nguồn
   `docs/tutorial/training-data/ch06/modbus-motor-interlock.generated.csv`,
   bản gốc `examples/scada/modbus/modbus-motor-interlock.generated.csv`)
   có sẵn. **Không** chép comms.yaml vào crusher mẫu và không bỏ
   `--no-comms` trong tuyến chính — gateway chạy thật là bài riêng
   trên bản sao, có cổng mạng thật phải quản.

6. Giới hạn rig, ghi rõ để không hứa lố: `pnpm vcs s7 probe`,
   `pnpm vcs bridge` (PLCSIM Advanced) và
   `pnpm vcs conformance run` (đối chiếu SoftPlc/PLCSIM) đều cần
   PLCSIM/PLC/rig thật — **CHƯA CHẠY** trong tutorial này, ma trận
   bao phủ xếp chúng là giới hạn đã biết. Số đo conformance trên rig
   là bằng chứng riêng của buổi rig, không suy ra từ mô phỏng nội
   bộ. Tương tự, PID_Compact/PID-W001 không phải bằng chứng hãng
   (chương 0/11).

7. Kiểm lại trạng thái cuối chương: Dashboard crusher,
   `Controller: IDLE`, `Comms: 0`, Problems 0 error/30 warning.
   Chương này không ghi file nào vào mẫu; code SCL, comms và
   adapter đều nguyên trạng chưa nối.

> **Cảnh báo an toàn/bằng chứng:** nối adapter/gateway thật là chạm
> thiết bị và mạng thật — ghi tag qua S7/OPC UA/Modbus có thể tác
> động chương trình PLC đang chạy. Chỉ làm trên rig/dự án được phép,
> với token/TLS khi ra khỏi localhost, và ghi lại cấu hình
> `comms.yaml` + lockfile vào hồ sơ. Mô phỏng nội bộ trong tutorial
> không chạm thiết bị nào; đừng dùng kết luận nội bộ thay cho kiểm
> chứng trên PLCSIM/PLC thật khi nghiệm thu yêu cầu.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Controller crusher | 1 controller PLC1 builtin/siemens, scan 100 ms, stepMs/plcScanMs 100, seed 1 |
| PLC Workspace | 11 file SCL (FB_Delay, FB_Motor, 7 instance DB, OB1…), **Build OK** |
| TIA Import | Mode symbols/logic/all, dry-run report trước commit, "Chưa có report" ban đầu |
| Adapter/comms | **Chưa có gateway hay adapter nào**; PLCSIM Advanced + S7 **Chưa cấu hình adapter**; `Comms: 0` |
| Gateway theo build | `modbusServers` + `opcuaServers` trong `comms/comms.yaml`; ví dụ Modbus port 1502, coil ghim FAULT_LAMP = 10 |
| CLI | `comms export/lock`, `tia report/import` có thật; `s7 probe`/`bridge`/`conformance run` cần rig — CHƯA CHẠY |

## Checkpoint

- [ ] Bạn phân biệt được SoftPlc nội bộ, adapter ngoài, comms
  gateway và cửa import TIA/rung bằng ví dụ trên crusher.
- [ ] Bạn đọc được luật chốt của FB_Motor và thứ tự scan của OB1 mà
  không cần chạy mô phỏng.
- [ ] Bạn nêu đúng giao thức gateway có trong build và chỗ cấu hình
  (`comms/comms.yaml`), không hứa giao thức ngoài danh sách.
- [ ] Bạn giải thích vì sao `Comms: 0` và adapter chưa nối là trạng
  thái đúng của tuyến tutorial, và việc nào phải chờ rig thật.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| PLC Workspace báo Build lỗi | Code SCL của bản sao đã bị sửa, hoặc đang ở dự án khác | Kiểm tên dự án; khôi phục bản sao crusher sạch; lỗi build thật trên bản sạch cùng commit là lỗi phải báo kèm dòng diagnostic nguyên văn |
| Màn Communications có gateway đang chạy | Server khởi động không có `--no-comms` và dự án có `comms/comms.yaml` | Đó là cấu hình thật của bản sao đó; tuyến tutorial dừng server, chạy lại `--no-comms`, hoặc ghi rõ gateway nào đang chạy trước khi học tiếp |
| TIA Import dry-run báo nhiều mục không tương thích | Export TIA chứa khối/hàm ngoài tập hỗ trợ, hoặc mode chọn sai phạm vi | Đọc report từng mục; thử mode `symbols` trước để nạp bảng symbol, logic không hỗ trợ thì ghi nhận giới hạn — không commit ép |
| Bấm nút ghi/cấu hình bị chặn 403 | Vai trò hiện tại chỉ xem, server ép quyền | Học bằng engineer localhost; mở LAN phải có token/TLS và vai đúng — không tìm cách lách quyền |
| Event log đầy dòng trạng thái lặp | Đang chạy bản cũ trước sửa Event log, hoặc gateway thật đang chập chờn chuyển trạng thái | Kiểm commit đóng băng; gateway chập chờn là sự cố thật phải xử lý ở thiết bị/mạng, không tắt log cho yên |

## Vì sao bước này tồn tại

Virtual commissioning đứng giữa hai thế giới: logic chạy tất định
trong máy tính và controller/thiết bị thật ngoài kia. Trộn hai thế
giới — tưởng SoftPlc nội bộ là PLC hãng, tưởng gateway chưa nối là
SCADA đã thông, tưởng import dry-run là đã nạp chương trình — là
nguồn của kết luận nghiệm thu sai. Chương này vẽ ranh giới bằng
trạng thái thật trên màn hình: cái gì đang chạy, cái gì mới đăng ký
khả năng, cái gì chờ rig.

## Bài tập

1. Trên bản sao motor-interlock, chép
   `training-data/ch06/comms.yaml` (kit; mã nguồn
   `docs/tutorial/training-data/ch06/comms.yaml`) thành
   `comms/comms.yaml` của bản sao rồi chạy
   `pnpm vcs comms export <bản-sao>`; đối chiếu địa chỉ coil của
   `FAULT_LAMP` trong CSV sinh ra với file
   `training-data/ch06/modbus-motor-interlock.generated.csv` có
   sẵn.
2. Đọc `FB_Delay.scl` và liệt kê bốn thời gian trễ cùng điều kiện
   kích hoạt của chúng.

**Đáp án/kết quả kỳ vọng:** (1) `FAULT_LAMP` ở coil **10** đúng dòng
map ghim trong comms.yaml, các tag còn lại do autoMap gán; lệch địa
chỉ so với CSV mẫu nghĩa là bản sao/tags đã khác ví dụ gốc. (2) Dầu
thấp (PS01) 5 s, zero-speed từng băng BC01/BC02/BC03 10 s, dòng
CR01 quá ngưỡng 10 s, nhiệt vòng bi CR01 quá ngưỡng 5 s — bốn TON
trong FB_Delay, gọi trước mặt nạ interlock trong OB1.
