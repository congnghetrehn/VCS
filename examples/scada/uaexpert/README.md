# Ví dụ OPC UA — kiểm tra bằng UaExpert

Mục đích: nối UaExpert (Unified Automation) tới OPC UA server của VCS
và đọc/ghi tag của dự án `examples/motor-interlock` (8 tag I/Q, PLC1).
Thuộc docs/specs/M4-comms-and-hmi-spec.md/§7 + Phụ lục C mục 2.

## File trong thư mục

| File | Nguồn |
|---|---|
| `comms.yaml` | Cấu hình server OPC UA mẫu (port 4840, `nodeIdScheme: s7-1500`, `namespaceIndex: 3`, bảo mật `None` + anonymous — chỉ dùng trên mạng FAT tách biệt, xem docs/scada-integration.md). |
| `opcua-motor-interlock.generated.csv` | Bảng node đã xuất bằng server thật (`GET /api/v1/comms/export/opcua-motor.csv`); xem cột `access` để biết tag nào SCADA được ghi. |

## Bước 1 — chép cấu hình vào dự án

```sh
cp examples/scada/uaexpert/comms.yaml examples/motor-interlock/comms/comms.yaml
```

(Đường dẫn comms mặc định là `comms/comms.yaml` — xem `files.comms`
trong `vcs.project.yaml`; có thể đổi đường dẫn đó thay vì chép file.)

## Bước 2 — chạy server

```sh
pnpm vcs serve examples/motor-interlock
```

Server web chạy ở `http://127.0.0.1:4170`. Gateway OPC UA tự khởi động
cùng server khi `comms.yaml` hợp lệ; kiểm tra ở trang Communications
(hoặc `GET /api/v1/comms/gateways` — gateway `opcua-motor` phải ở trạng
thái `running`). Endpoint OPC UA:

```text
opc.tcp://127.0.0.1:4840
```

## Bước 3 — nối UaExpert

1. UaExpert → **Server → Add…** → **Custom Discovery** → nhập
   `opc.tcp://127.0.0.1:4840` → **OK**.
2. Chọn endpoint `None / Anonymous` (cấu hình mẫu không bật bảo mật)
   → **Connect**.
3. Cửa sổ Address Space → **Objects → PLC1 → Inputs / Outputs**:
   mỗi tag là một node, ví dụ `ns=3;s="START_PB"` ở `PLC1/Inputs/START_PB`.
4. Kéo node vào **Data Access View** để theo dõi giá trị (monitored item).
   Cột `access` trong file CSV cho biết node nào ghi được: `readwrite`
   (START_PB, STOP_OK, PERM, RESET_PB) thì UaExpert cho ghi, `read`
   (OVL_OK, RUN_FB, RUN_CMD, FAULT_LAMP) thì chỉ đọc — ghi vào sẽ nhận
   `BadNotWritable` (xem mục 5 docs/scada-integration.md).

> **Ảnh chụp màn hình các bước UaExpert chưa có trong repo** — cần chụp
> trên máy Windows có UaExpert (mục kiểm tay G4, C2, theo
> docs/specs/M4-comms-and-hmi-spec.md/§19.4). Các bước trên đã đối chiếu
> với endpoint, nodeId và quyền ghi do server thật sinh ra.

## Bước 4 — kiểm tra ghi (FAT nhanh)

Mô phỏng phải đang chạy (nút Run ở SimBar). Ghi từ UaExpert:

1. Ghi `STOP_OK = true`, `PERM = true` (hai permissive NC).
2. Ghi `START_PB = true` rồi `false` (xung — FB_Motor tự giữ bằng seal).
3. Quan sát `RUN_CMD = true`, `RUN_FB = true`, `FAULT_LAMP = false`.

Ghi có hiệu lực ở **bước mô phỏng kế tiếp** (docs/specs/M4-comms-and-hmi-spec.md/§7.4).
`OVL_OK` do plant sở hữu nên SCADA không ghi được; muốn thử lỗi quá tải
thì dùng Plant view (fault injection) thay vì ghi từ UaExpert.

## Biến thể bảo mật (dùng với SCADA thật)

Thay khối `security:` trong `comms.yaml` bằng:

```yaml
security:
  policies: [Basic256Sha256]
  modes: [SignAndEncrypt]
  allowAnonymous: false
  users:
    - { name: scada, passwordEnv: VCS_OPC_PWD }
  autoTrustClients: false
```

Đặt mật khẩu qua biến môi trường trước khi chạy server
(`VCS_OPC_PWD=...`; thiếu biến → server từ chối khởi động, `COM-E004`).
Lần đầu client lạ kết nối, chứng chỉ của nó vào `rejected/` — mở trang
Communications → tab Security → **Trust** (hoặc thả file `.der` của SCADA
vào `<dự án>/.vcs/pki/opcua-motor/trusted/certs/`). `applicationUri`
của server có dạng `urn:<hostname>:vcs:opcua-motor` (xem tab Security).

## Xuất lại bảng node

```sh
curl http://127.0.0.1:4170/api/v1/comms/export/opcua-motor.csv
```

hoặc trang Communications → tab Mapping → **Export CSV**. File CSV xuất
ra phải giống hệt `opcua-motor-interlock.generated.csv` trong thư mục này
(nếu đổi tag trong `tags.yaml` thì xuất lại — đừng sửa tay file CSV).

## Lưu ý về định dạng CSV

- `nodeId` chứa dấu nháy kép và dấu phẩy nên CSV bọc nó trong dấu nháy
  kép (`"ns=3;s=""START_PB"""`) — SCADA/UaExpert phải đọc bằng parser
  CSV, không tách chuỗi bằng dấu phẩy thô.
- Cột `dataType` là **kiểu tag VCS** (`Bool` ↔ OPC UA `Boolean`,
  xem docs/specs/M4-comms-and-hmi-spec.md/§7.2).
- Các hàng xếp theo area (`Inputs` rồi `Outputs`), trong mỗi area xếp
  theo tên tag.

## Lỗi thường gặp

| Lỗi / triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Không nối được endpoint | Gateway chưa `running` (xem trang Communications); sai cổng; firewall chặn 4840. |
| `BadSecurityChecksFailed` | Client chọn policy/mode server không mở (ví dụ server chỉ mở `None` mà client đòi `Basic256Sha256`, hoặc ngược lại). |
| `BadCertificateUriInvalid` | `applicationUri` trong chứng chỉ không khớp hostname — xem tab Security, kiểm hostname máy chạy server. |
| `BadNodeIdUnknown` khi đọc/ghi | Tag đã đổi tên/xóa — xuất lại CSV, đối chiếu `nodeId` mới. |
| Ghi trả `BadNotWritable` | Tag chỉ đọc (`access = read` trong CSV): tag thuộc plant/PLC — xem mục 6 docs/scada-integration.md. |
| Giá trị không đổi | Mô phỏng đang tạm dừng (ghi vẫn xếp hàng, hiệu lực khi chạy lại) hoặc tag `quality = bad` (mất nguồn). |
