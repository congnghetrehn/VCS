# Ví dụ Modbus TCP — xuất bảng địa chỉ và nối SCADA

Mục đích: xuất bảng địa chỉ Modbus của dự án `examples/motor-interlock`
(8 tag I/Q, PLC1) ra CSV để nhập vào SCADA, và chạy ModbusTcpServer
của VCS cho SCADA đọc. Thuộc docs/specs/M4-comms-and-hmi-spec.md/§6 +
Phụ lục C mục 3.

## File trong thư mục

| File | Nguồn |
|---|---|
| `comms.yaml` | Cấu hình server Modbus mẫu (port 1502, unit 1, `byteOrder: ABCD`, `addressBase: 0`, một ghi đè `map:` mẫu). |
| `modbus-motor-interlock.generated.csv` | Bảng địa chỉ đã xuất bằng lệnh thật `vcs comms export` (không cần server đang chạy). |

## Bước 1 — chép cấu hình vào dự án

```sh
cp examples/scada/modbus/comms.yaml examples/motor-interlock/comms/comms.yaml
```

(Đường dẫn comms mặc định là `comms/comms.yaml` — xem `files.comms`
trong `vcs.project.yaml`.)

## Bước 2 — xuất bảng địa chỉ (không cần server)

```sh
pnpm vcs comms export examples/motor-interlock
# OK: modbus-motor → examples/motor-interlock/comms/modbus-modbus-motor.generated.csv (8 entries)
```

File CSV xuất ra phải giống hệt `modbus-motor-interlock.generated.csv`
trong thư mục này. Chỉ xuất một server:

```sh
pnpm vcs comms export examples/motor-interlock --server modbus-motor --out /tmp/modbus.csv
```

Giữ địa chỉ ổn định khi tag bị xóa khỏi dự án:

```sh
pnpm vcs comms lock examples/motor-interlock
# → examples/motor-interlock/comms/modbus-modbus-motor.lock.yaml
```

## Bảng địa chỉ (đã kiểm bằng lệnh thật)

| Bảng | Địa chỉ 0-based | FC đọc | Tag | Quyền |
|---|---|---|---|---|
| discrete | 0 | 2 | START_PB | read |
| discrete | 1 | 2 | STOP_OK | read |
| discrete | 2 | 2 | OVL_OK | read |
| discrete | 3 | 2 | PERM | read |
| discrete | 4 | 2 | RUN_FB | read |
| discrete | 5 | 2 | RESET_PB | read |
| coil | 10 | 1 | FAULT_LAMP | read |
| coil | 11 | 1 | RUN_CMD | read |

## Luật gán địa chỉ — đọc kỹ trước khi nhập SCADA

- `autoMap` gán theo **thứ tự tag trong `tags.yaml`**, liên tục từ 0,
  trong từng bảng (Bool → discrete/coil, số → input/holding).
- **`map:` ghi đè được đặt TRƯỚC, rồi autoMap gán các tag còn lại
  SAU địa chỉ lớn nhất đã dùng trong bảng** — không lấp lỗ trống.
  Ví dụ này: `FAULT_LAMP` ghim ở coil 10, nên `RUN_CMD` (tag coil còn
  lại duy nhất) rơi vào **coil 11, không phải coil 0**; coil 0–9 để
  trống. Đừng tự suy địa chỉ coil 0 cho `RUN_CMD` — luôn đối chiếu file
  CSV đã xuất.
- `addressBase` chỉ ảnh hưởng **cột hiển thị** (`addressDisplay`):
  `addressBase: 1` thì SCADA thấy địa chỉ 1-based, còn PDU trên dây
  luôn 0-based.
- `byteOrder` mặc định `ABCD` (big-endian chuẩn) cho số 32/64-bit;
  đổi `CDAB`/`BADC`/`DCBA` nếu SCADA yêu cầu (xem
  docs/specs/M4-comms-and-hmi-spec.md/§6.2). Tag `String` không ánh xạ
  được sang Modbus (`COM-E012`).

## Bước 3 — chạy server cho SCADA đọc

```sh
pnpm vcs serve examples/motor-interlock
```

Modbus server lắng nghe ở `127.0.0.1:1502`, unit 1. SCADA nối tới đó
và đọc theo bảng trên (FC 1 coil, FC 2 discrete, FC 3 holding,
FC 4 input).

## Hành vi ghi và exception

- Ghi (FC 5/6/15/16) là **tất cả-hoặc-không** cho từng yêu cầu:
  mọi địa chỉ phải được ánh xạ (không → exception 2); mọi tag chạm tới
  phải `writable` (không → `readOnlyException`, mặc định 3 =
  Illegal Data Value); ghi một phần tag nhiều-word → exception 3;
  giá trị sai kiểu/vượt khoảng → exception 3.
- `unitId` không thuộc `unitIds` → server **không trả lời** (mặc định
  `unknownUnit: ignore`); vùng trống: `gapPolicy: zero` trả 0 trong
  phạm vi đã ánh xạ, vượt phạm vi → exception 2.
- **Trong ví dụ này SCADA chỉ đọc được qua Modbus**: 6 tag DI nằm ở
  bảng discrete (chỉ đọc theo bảng), 2 tag Q nằm ở coil nhưng thuộc
  PLC sở hữu (`writable = false`) nên ghi vào nhận exception 3.
  Muốn SCADA ghi input (ví dụ nhấn `START_PB` từ SCADA) thì dùng OPC
  UA — 4 tag `readwrite` trong ví dụ UaExpert — hoặc chế độ B
  (docs/scada-integration.md mục 7).

## Lỗi thường gặp

| Lỗi / triệu chứng | Nguyên nhân thường gặp |
|---|---|
| `vcs comms export` báo `COM-E001` | `comms.yaml` sai schema (xem `COM-E001` in kèm dòng lỗi); tag trong `map:` không tồn tại. |
| `COM-E011` | Hai tag chồng địa chỉ (ghi đè trùng autoMap hoặc trùng nhau) — đổi `address` trong `map:`. |
| SCADA đọc được 0 ở vùng đã ánh xạ | `gapPolicy: zero` + tag chưa có giá trị, hoặc mô phỏng chưa chạy (tag `quality = bad` vẫn trả giá trị cuối). |
| Ghi coil trả exception 3 | Tag chỉ đọc (xem bảng trên) — đổi sang OPC UA hoặc chế độ B. |
| Không nối được cổng 1502 | Server chưa chạy, sai cổng, hoặc cổng 502 cần quyền (ví dụ này dùng 1502). |
