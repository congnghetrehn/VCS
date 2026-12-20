# Ví dụ bảng tag SCADA — từ xuất CSV tới vận hành

Mục đích: cho thấy quy trình chuẩn bị bảng tag SCADA cho một dự án
(`examples/motor-interlock`, 8 tag I/Q, PLC1) từ file cấu hình VCS,
không cần server đang chạy ở bước 1–3. Thuộc
docs/specs/M4-comms-and-hmi-spec.md/§5.1 + Phụ lục C mục 3.

## File trong thư mục

| File | Nguồn |
|---|---|
| `comms.yaml` | Cấu hình cả hai server (OPC UA `opcua-motor` + Modbus `modbus-motor`) — hợp của hai ví dụ `../uaexpert/` và `../modbus/`. |
| `modbus-motor-interlock.generated.csv` | Bảng địa chỉ Modbus đã xuất bằng lệnh thật (nội dung giống hệt file cùng tên ở `../modbus/` vì cấu hình Modbus giống nhau). |
| `tags.csv` | Bảng tag phía SCADA (một hàng một tag) — file này là file duy nhất viết tay trong ví dụ; mọi cột địa chỉ/nodeId trong đó đều đối chiếu từ hai file CSV đã xuất bằng code thật. |

## Bước 1 — chép cấu hình vào dự án (không cần server)

```sh
cp examples/scada/tag-table/comms.yaml examples/motor-interlock/comms/comms.yaml
```

## Bước 2 — xuất bảng địa chỉ Modbus (không cần server)

```sh
pnpm vcs comms export examples/motor-interlock --server modbus-motor
# OK: modbus-motor → examples/motor-interlock/comms/modbus-modbus-motor.generated.csv (8 entries)
```

So sánh file vừa xuất với `modbus-motor-interlock.generated.csv`
trong thư mục này — phải giống hệt từng byte. Nếu đổi tag trong
`tags.yaml` thì xuất lại, đừng sửa tay file CSV.

## Bước 3 — lập bảng tag SCADA (không cần server)

`tags.csv` gộp hai bảng đã xuất thành một hàng một tag:

| Cột | Lấy từ đâu |
|---|---|
| `tag`, `area`, `address`, `type` | `tags/tags.yaml` của dự án (`%I0.0` … `%Q0.1`). |
| `modbus_table`, `modbus_address0`, `modbus_addressDisplay`, `modbus_fc` | File CSV Modbus đã xuất (bước 2). |
| `opcua_nodeId`, `opcua_browsePath` | File CSV OPC UA đã xuất (`../uaexpert/opcua-motor-interlock.generated.csv`, cùng cấu hình OPC UA nên cùng nội dung). |
| `access` | Quyền ghi live của broker (`readwrite` = SCADA ghi được qua OPC UA; `read` = chỉ đọc). |
| `description` | Mô tả vận hành (viết tay, theo `tags.yaml`). |

Quy tắc kiểm tay trước khi đưa bảng vào SCADA:

1. Mọi `tag` trong `tags.csv` phải có trong `tags.yaml` (test tích
   hợp kiểm điều này).
2. `modbus_address0` phải khớp file CSV Modbus đã xuất (test kiểm).
3. `opcua_nodeId` phải khớp file CSV OPC UA đã xuất (test kiểm).
4. Tag nào `access = read` thì trong SCADA đặt **chỉ đọc** — ghi vào
   sẽ bị từ chối (`BadNotWritable` qua OPC UA, exception 3 qua Modbus).

Lưu ý về địa chỉ Modbus: `RUN_CMD` ở coil 11, không phải coil 0
— vì `map:` ghim `FAULT_LAMP` ở coil 10 và autoMap gán tag còn lại
sau địa chỉ lớn nhất đã dùng (xem `../modbus/README.md`).

## Bước 4 — chạy server và kiểm chứng (cần server)

```sh
pnpm vcs serve examples/motor-interlock
```

- OPC UA: nối UaExpert tới `opc.tcp://127.0.0.1:4840` theo
  `../uaexpert/README.md`; đối chiếu nodeId trong UaExpert với cột
  `opcua_nodeId` của `tags.csv`.
- Modbus: đọc thử discrete 0–5 và coil 10–11 ở `127.0.0.1:1502`,
  unit 1, đối chiếu với cột Modbus của `tags.csv`.
- REST: `GET /api/v1/comms/export/opcua-motor.csv` và
  `GET /api/v1/comms/export/modbus-motor.csv` phải trả đúng nội dung
  hai file CSV trong ví dụ.

## Đưa sang dự án thật

1. Thay `examples/motor-interlock` bằng thư mục dự án thật (có
   `vcs.project.yaml` + `tags/tags.yaml`).
2. Sửa `comms.yaml`: đổi `controller`, cổng, `namespaceIndex`,
   `nodeIdScheme` cho khớp tag SCADA đang dùng; thêm `map:` để ghim
   địa chỉ Modbus ổn định.
3. Chạy lại bước 2, lập lại `tags.csv` từ CSV mới xuất.
4. Tag/nodeId SCADA thật (nếu có) thắng fixture tổng hợp — xem
   docs/scada-integration.md mục 8 (checklist nghiệm thu).
