# Tích hợp SCADA (M4)

## Mục lục

- [0. Trước khi bắt đầu](#0-trước-khi-bắt-đầu)
- [1. Tổng quan](#1-tổng-quan)
- [2. OPC UA](#2-opc-ua)
  - [2.1 NodeId — chọn scheme khớp tag SCADA](#21-nodeid--chọn-scheme-khớp-tag-scada)
  - [2.2 Bảo mật và PKI](#22-bảo-mật-và-pki)
  - [2.3 Kiểm tra bằng UaExpert](#23-kiểm-tra-bằng-uaexpert)
  - [2.4 Lỗi thường gặp](#24-lỗi-thường-gặp)
- [3. Modbus TCP](#3-modbus-tcp)
- [4. Tốc độ mô phỏng khi SCADA tham gia](#4-tốc-độ-mô-phỏng-khi-scada-tham-gia)
- [5. Ghi từ SCADA](#5-ghi-từ-scada)
- [6. Tag chỉ đọc và tag SCADA được ghi](#6-tag-chỉ-đọc-và-tag-scada-được-ghi)
- [7. Chế độ B — VCS làm plant cho PLC thật](#7-chế-độ-b--vcs-làm-plant-cho-plc-thật)
  - [7.1 Cấu hình](#71-cấu-hình)
  - [7.2 Hành vi và giới hạn](#72-hành-vi-và-giới-hạn)
- [8. Checklist nghiệm thu với SCADA thật](#8-checklist-nghiệm-thu-với-scada-thật)
- [Phụ lục A — Lệnh và route tham chiếu](#phụ-lục-a--lệnh-và-route-tham-chiếu)
- [Phụ lục B — Ánh xạ kiểu và mã chẩn đoán](#phụ-lục-b--ánh-xạ-kiểu-và-mã-chẩn-đoán)

Hướng dẫn nối SCADA (OPC UA client, Modbus TCP master) tới VCS để chạy
FAT/virtual commissioning: cấu hình server, xuất bảng tag, nối UaExpert,
xử lý lỗi, chế độ B (VCS làm plant cho PLC thật), checklist nghiệm thu.

Phạm vi: OPC UA server + Modbus TCP server của VCS
(docs/specs/M4-comms-and-hmi-spec.md/§5–§8, §10) và adapter ngoài chế
độ B (§6.6, §8, §9). S7 comm thuộc M5, không có trong tài liệu này.
Mọi lệnh, file, route nêu dưới đây đều đối chiếu với code thật
(xem ví dụ trong `examples/scada/`).

## 0. Trước khi bắt đầu

- **Mạng FAT tách biệt.** Chạy VCS và SCADA trên mạng FAT riêng
  (switch riêng hoặc VLAN riêng), **không nối mạng sản xuất**. Lý do:
  VCS mô phỏng PLC — SCADA nối nhầm sang PLC thật (hoặc ngược lại)
  sẽ ghi giá trị mô phỏng ra thiết bị thật.
- **Firewall.** Mở cổng OPC UA (mặc định 4840) và Modbus (mặc định 1502)
  chỉ cho máy SCADA; cổng web của VCS (mặc định 4170) chỉ mở cho máy
  vận hành. Bind `0.0.0.0` để SCADA máy khác nối được sẽ kèm cảnh báo
  `COM-W002` (xem mục 2).
- **Chọn cổng trước.** Hai server không được trùng `(host, port)` —
  trùng lúc nạp file → `COM-E001`, server từ chối khởi động; cổng bị
  chiếm lúc chạy → `COM-E002` theo từng gateway (gateway lỗi không làm
  sập server hay mô phỏng).
- **Chưa có file tag/nodeId SCADA thật** thì dùng fixture tổng hợp
  trong `examples/scada/` trước; đo lại bằng dữ liệu thật ở G4
  (docs/OWNER-INBOX.md/X-005).

## 1. Tổng quan

```text
SCADA (UaExpert / Modbus master) ── OPC UA / Modbus TCP ──► VCS server
                                                        ┌─ OPC UA server (port 4840)
                                                        └─ Modbus server (port 1502)
VCS server ── TagBroker ── mô phỏng (SoftPlc + plant) ──► tag I/Q/M/DB
```

- Mọi giao tiếp SCADA đi qua **TagBroker** (`broker.write(name, v,
  'gateway')`) — không ghi thẳng TagDB, không bypass luật quyền
  (mục 6).
- Cấu hình nằm ở **`comms/comms.yaml`** trong thư mục dự án (đường dẫn
  mặc định `comms/comms.yaml` — xem `files.comms` trong
  `vcs.project.yaml`; có thể đổi đường dẫn đó). File gồm hai mảng
  `opcuaServers` và `modbusServers`; sai schema → `COM-E001` kèm
  vị trí lỗi, server từ chối khởi động (exit 2).
- **Lưu ý:** ví dụ `comms.yaml` trong tài liệu này không có trường
  `schemaVersion` — parser hiện tại (zod, không `.strict()`) bỏ qua
  khóa lạ ở cấp cao nhất, nên ghi `schemaVersion: 1` cũng không lỗi
  nhưng không có tác dụng (xem docs/open-questions.md/OQ-419).
- Khởi động:

```sh
pnpm vcs serve <thư-mục-dự-án> [--port 4170] [--host 127.0.0.1]
```

  `--no-comms` chạy server không khởi động gateway (adapter ngoài vẫn
  chạy — chúng là controller của mô phỏng). Xem trang **Communications**
  để Start/Stop từng gateway, xem mapping, log, chứng chỉ.

- Ví dụ đầy đủ (dự án `examples/motor-interlock`, 8 tag I/Q):

| Ví dụ | Nội dung |
|---|---|
| `examples/scada/uaexpert/` | Nối UaExpert tới OPC UA server + xuất bảng node. |
| `examples/scada/modbus/` | Xuất bảng địa chỉ Modbus + nối Modbus master. |
| `examples/scada/tag-table/` | Quy trình lập bảng tag SCADA (bước 1–3 không cần server). |

## 2. OPC UA

### 2.1 NodeId — chọn scheme khớp tag SCADA

SCADA đã có sẵn tag trỏ tới PLC thật phải dùng được ngay → chọn
`nodeIdScheme: s7-1500` để mô phỏng cách S7-1500 đặt nodeId
(mặc định; `vcs` là sơ đồ đơn giản).

| Sơ đồ | NodeId | Cây browse |
|---|---|---|
| `s7-1500` | `ns=<namespaceIndex>;s="<seg1>"."<seg2>"…` — mỗi đoạn tên tag trong dấu nháy kép. Ví dụ tag `START_PB` → `ns=3;s="START_PB"`; tag `DB_Motor.M01.Start` → `ns=3;s="DB_Motor"."M01"."Start"` | `Objects/<controller>/{Inputs,Outputs,Memory,DataBlocks}/…` |
| `vcs` | `ns=<n>;s=<controller>.<tagName>` | `Objects/VCS/<controller>/<area>/<tag>` |

- `namespaceIndex` mặc định **3** cho `s7-1500`, **2** cho `vcs`
  (`N < 2` → `COM-E001`). `namespaceUri` mặc định
  `urn:vcs:<controller>` (controller `*` → `urn:vcs:<serverId>`).
  **Kiểm tra số `ns=` SCADA đang dùng** trước khi chốt — chỉ số này
  là `VERIFY` với PLC thật.
- Ghi đè từng tag: `tags.yaml` hỗ trợ `opcua: { nodeId: ... }`
  hoặc file `comms/opcua-overrides.yaml` (`[{tag, nodeId}]`) — file
  thắng `tags.yaml`; trùng nodeId → `COM-E010`.
- Thư mục chẩn đoán chỉ đọc **`Objects/VCS/Simulation`** (nodeId
  `ns=<ownNs>;s=VCS.Simulation.<State|SimTimeMs|StepCount|TimeScale>`)
  — SCADA/UaExpert xem được trạng thái mô phỏng.
- Mỗi node: `DisplayName` = đoạn cuối tên tag, `Description` = mô tả
  tag, `Value`, `DataType`, `AccessLevel` (`CurrentRead` luôn;
  thêm `CurrentWrite` nếu tag ghi được — xem mục 6).

### 2.2 Bảo mật và PKI

- **Mặc định (dev):** `policies: [None]`, `modes: [None]`,
  `allowAnonymous: true`, bind `127.0.0.1`. Chỉ dùng trên mạng FAT
  tách biệt.
- **Dùng với SCADA thật (khuyến nghị):** `Basic256Sha256` +
  `SignAndEncrypt` (tùy chọn thêm `Aes128_Sha256_RsaOaep`,
  `Aes256_Sha256_RsaPss`). Các chính sách cũ (`Basic128Rsa15`,
  `Basic256`) **không** hỗ trợ. Xác thực: anonymous và/hoặc
  username/password (so khớp hằng thời gian; mật khẩu từ biến môi
  trường, **không** ghi vào YAML — thiếu biến lúc start → `COM-E004`,
  server từ chối khởi động).
- **PKI** ở `<dự án>/.vcs/pki/<serverId>/` (`own/`, `trusted/`,
  `rejected/`, `issuers/`): lần đầu server **tự sinh chứng chỉ tự ký**
  (RSA ≥ 2048, SHA-256, hiệu lực 5 năm) với
  `applicationUri = urn:<hostname>:vcs:<serverId>` và SAN gồm hostname,
  `localhost`, các IP cục bộ. **IP đổi không tạo lại chứng chỉ**
  (tạo lại làm vỡ trust của SCADA); tạo lại + cảnh báo khi hostname
  thiếu khỏi SAN (xem docs/open-questions.md/OQ-414 điểm 7).
- **Policy/mode read-only trên UI:** tab Security chỉ hiển thị; đổi policy/mode bằng `comms.yaml` rồi khởi động lại server (docs/OWNER-INBOX.md/D-014, quyết A 2026-12-17).
- **Quy trình tin cậy:** client lạ kết nối → chứng chỉ vào
  `rejected/`; trang Communications → tab Security hiện danh sách
  (thumbprint, subject, applicationUri, thời điểm) với nút
  **Trust / Reject / Delete** (`Trust` chuyển file sang
  `trusted/certs/`). Ngoài ra có thể thả file chứng chỉ của SCADA
  (`.der`/`.pem`) vào `trusted/certs/`. `autoTrustClients: true` chỉ
  cho dev (bật là cảnh báo `COM-W003`).
- Giới hạn: `maxSessions`, `maxSubscriptionsPerSession`,
  `maxMonitoredItems`, `minSamplingIntervalMs` (client yêu cầu thấp
  hơn → server nâng lên).

### 2.3 Kiểm tra bằng UaExpert

Chi tiết từng bước ở `examples/scada/uaexpert/README.md`: nối tới
`opc.tcp://127.0.0.1:4840`, chọn endpoint `None / Anonymous` (cấu
hình mẫu), browse `Objects → PLC1 → Inputs / Outputs`, kéo node vào
Data Access View. Ảnh chụp màn hình các bước UaExpert chưa có trong
repo — cần chụp trên máy Windows có UaExpert (mục kiểm tay G4, C2).

### 2.4 Lỗi thường gặp

| Lỗi / triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Không nối được endpoint | Gateway chưa `running`; sai cổng; firewall chặn 4840. |
| `BadSecurityChecksFailed` | Client chọn policy/mode server không mở. |
| `BadCertificateUriInvalid` | `applicationUri` trong chứng chỉ không khớp hostname — xem tab Security. |
| Lệch đồng hồ | Chứng chỉ chưa có hiệu lực / hết hạn theo đồng hồ client — đồng bộ NTP hai máy. |
| `BadNodeIdUnknown` | Tag đổi tên/xóa — xuất lại CSV, đối chiếu `nodeId` mới. |
| `BadNotWritable` khi ghi | Tag chỉ đọc — xem mục 6. |
| `BadTypeMismatch` / `BadOutOfRange` | Giá trị ghi sai kiểu / vượt khoảng tag (xem mục 5). |

## 3. Modbus TCP

Chi tiết từng bước ở `examples/scada/modbus/README.md`. Tóm tắt:

- **Xuất CSV** (không cần server đang chạy):

```sh
pnpm vcs comms export <thư-mục-dự-án> [--server <id>] [--out <file>]
```

  File ra `comms/modbus-<id>.generated.csv`, cột:
  `table,address0,addressDisplay(addressBase),fc,tag,type,regs,access,unit,scaleRaw→Eng,controller`.
  Nhập file này vào SCADA — đừng gõ tay địa chỉ.
- **Bảng:** Bool DI → `discrete` (FC 2, chỉ đọc), Bool DO → `coil`
  (FC 1), số AI → `input` (FC 4), số AO → `holding` (FC 3).
  Tag `String` không ánh xạ được (`COM-E012`).
- **Luật gán địa chỉ:** `autoMap` gán theo thứ tự tag trong
  `tags.yaml`, liên tục từ 0 trong từng bảng. **`map:` ghi đè được
  đặt trước; autoMap gán các tag còn lại SAU địa chỉ lớn nhất đã dùng
  trong bảng** — không lấp lỗ trống (ví dụ: ghim `FAULT_LAMP` ở
  coil 10 thì `RUN_CMD` rơi vào coil 11, không phải coil 0; coil 0–9
  để trống). Luôn đối chiếu file CSV đã xuất.
- **`byteOrder`** mặc định `ABCD` (big-endian chuẩn) cho số 32/64-bit;
  đổi `CDAB`/`BADC`/`DCBA` nếu SCADA yêu cầu.
- **0/1-based:** `addressBase` chỉ ảnh hưởng cột hiển thị
  (`addressDisplay`); PDU trên dây luôn 0-based. SCADA đặt 0-based
  thì để `addressBase: 0`; SCADA hiển thị 1-based thì đặt `1` và nhập
  cột `addressDisplay`.
- **Ghi (FC 5/6/15/16) tất cả-hoặc-không:** mọi địa chỉ phải được ánh
  xạ (không → exception 2); mọi tag phải `writable` (không →
  `readOnlyException`, mặc định 3); ghi một phần tag nhiều-word →
  exception 3; giá trị sai kiểu/vượt khoảng → exception 3.
  `unitId` không thuộc `unitIds` → server **không trả lời** (mặc định
  `unknownUnit: ignore`). Vùng trống: `gapPolicy: zero` trả 0 trong
  phạm vi đã ánh xạ, vượt phạm vi → exception 2.
- **Giữ địa chỉ ổn định** khi tag bị xóa khỏi dự án:

```sh
pnpm vcs comms lock <thư-mục-dự-án>
# → comms/modbus-<id>.lock.yaml (chạy lại idempotent)
```

## 4. Tốc độ mô phỏng khi SCADA tham gia

- **Giữ `timeScale` = 1× khi SCADA tham gia.** Timestamp/alarm của
  SCADA theo đồng hồ thật; chạy nhanh hơn làm SCADA thấy chuỗi sự
  kiện dồn lại, sai lệch với thời gian thực. Tốc độ cao chỉ dùng khi
  chạy test headless (không có SCADA/người xem).
- Có controller ngoài (chế độ B, mục 7) thì `timeScale` bị **khóa 1×**
  (`COM-W020`; lệnh đổi tốc độ → `WS-E003`, UI vô hiệu hóa chọn tốc độ).
- Ngưỡng hiệu năng (§14): OPC UA 2 000 monitored item @100 ms —
  CPU server ≤ 25% một lõi, độ trễ ghi → hiệu lực ≤ `stepMs + 20 ms`,
  drift mô phỏng ≤ 50 ms; khởi động server 5 000 node ≤ 5 s; Modbus
  đọc 125 thanh ghi ≤ 2 ms, 1 000 request/giây ổn định.

## 5. Ghi từ SCADA

- **Ghi có hiệu lực ở bước mô phỏng kế tiếp** (hoặc ngay khi mô phỏng
  đang tạm dừng). Ghi từ SCADA không bao giờ hiệu lực giữa bước.
  Đây là hành vi đã chốt cho FAT (quyết định chủ sản phẩm 2026-12-01).
- OPC UA — kết quả `broker.write` dịch sang StatusCode:

| Kết quả broker | StatusCode OPC UA |
|---|---|
| `ok` | `Good` (giá trị **đã xếp hàng**) |
| `DENIED` / `UNSUPPORTED` | `BadNotWritable` |
| `TYPE` | `BadTypeMismatch` |
| `RANGE` | `BadOutOfRange` |
| `NOT_FOUND` | `BadNodeIdUnknown` |

  Ghi nhiều node trong một yêu cầu xử lý độc lập từng node (OPC UA
  không bảo đảm nguyên tử); trả StatusCode theo từng node.
- Modbus — xem mục 3 (tất cả-hoặc-không, exception 2/3).
- **Nút nhấn (momentary):** nhấn+nhả trong cùng một bước mô phỏng
  thì PLC có thể **không thấy** sườn lên (chỉ thấy giá trị cuối).
  Muốn chắc chắn thì giữ tín hiệu qua ít nhất một bước (xem
  docs/open-questions.md/OQ-418 điểm 2). Không có min-hold tự động.

## 6. Tag chỉ đọc và tag SCADA được ghi

- Quy tắc duy nhất: SCADA ghi được tag **khi và chỉ khi
  `broker.get(name).writable` là true** lúc server khởi động. Với tag
  I/Q, `writable` = owner là `free` (không thuộc plant hay PLC);
  tag M/DB ghi được khi có controller introspectable.
- Ghi vào tag không ghi được → OPC UA `BadNotWritable`, Modbus
  exception 3 (`readOnlyException`). Đây không phải lỗi cấu hình —
  đó là luật sở hữu: plant sở hữu đầu vào nó mô phỏng, PLC sở hữu
  đầu ra nó điều khiển.
- Ví dụ thật (dự án motor-interlock, 8 tag — đối chiếu file CSV
  trong `examples/scada/`):

| Tag | Owner lúc chạy | SCADA ghi được? | Lý do |
|---|---|---|---|
| START_PB, STOP_OK, PERM, RESET_PB | `free` | **Có** (OPC UA `readwrite`) | Nút nhấn/permissive chưa ai sở hữu |
| OVL_OK, RUN_FB | `plant` | Không | Plant mô phỏng quá tải / phản hồi chạy |
| RUN_CMD, FAULT_LAMP | `controller` | Không | PLC sở hữu đầu ra |
| (qua Modbus) cả 8 tag | — | Không | DI nằm bảng discrete (chỉ đọc); Q thuộc PLC |

  Cột `access` trong file CSV đã xuất chính là quyền này — SCADA
  đặt tag `access = read` thành **chỉ đọc** trong cấu hình của nó.
- Muốn SCADA điều khiển một đầu vào mà plant đang sở hữu (ví dụ
  ép `OVL_OK = false` để thử lỗi quá tải) thì dùng **fault injection**
  ở Plant view, không ghi từ SCADA.

## 7. Chế độ B — VCS làm plant cho PLC thật

VCS mô phỏng plant, PLC thật (hoặc PLCSIM) chạy chương trình điều
khiển; hai bên trao đổi I/Q qua adapter ngoài. Thuộc
docs/specs/M4-comms-and-hmi-spec.md/§6.6, §8, §9.

### 7.1 Cấu hình

Khai controller ngoài trong `vcs.project.yaml` (thay vì
`mode: builtin`):

```yaml
controllers:
  - id: PLC2
    mode: external
    adapter: modbus
    endpoint: tcp://192.168.0.20:502
    config:
      unitId: 1
      pollMs: 50        # chu kỳ đọc output PLC
      writeMs: 20       # chu kỳ gộp ghi input
      timeoutMs: 1000
      byteOrder: ABCD
      onDisconnect: hold   # hold | zero
      mapping: comms/plc2-modbus-map.yaml
```

hoặc OPC UA:

```yaml
controllers:
  - id: PLC2
    mode: external
    adapter: opcua
    endpoint: opc.tcp://192.168.0.10:4840
    config:
      securityMode: None
      publishingIntervalMs: 50
      writeBatchMs: 20
      connectTimeoutMs: 5000
      reconnect: { initialMs: 500, maxMs: 10000 }
      onDisconnect: hold
```

- `mapping`: `[{tag, table, address, type?, scale?}]` (Modbus) hoặc
  `[{tag, nodeId, dataType?}]` (OPC UA). Tag không có mapping →
  `COM-W010`, tag giữ `quality 'bad'`.
- Hướng dữ liệu: tag **area I** = plant → PLC (VCS **ghi** sang PLC);
  tag **area Q** = PLC → plant (VCS **đọc/subscribe** từ PLC).
  DB giao diện mô phỏng I/O trong PLC dùng chung quy tắc này
  (I ghi vào DB, Q đọc từ DB).

### 7.2 Hành vi và giới hạn

- **Độ trễ vòng kín** = trễ `step` (≤ 1 bước) + chu kỳ poll/publish
  + RTT + quét PLC. **Không bù trễ.** Đo tay worst-case khoảng
  75 ms với `pollMs`/`publishingIntervalMs` 50 ms (xem plan M4).
  RTT xem ở `getDiagnostics()` (Communications → adapter: `rttMsAvg`,
  `lastWriteAgeMs`, `lastReadAgeMs`, `dirtyCount`, `missingNodes`).
- **Mất kết nối:** `onDisconnect: hold` giữ giá trị cuối của output
  PLC trong TagDB nhưng đặt `quality 'bad'`; `zero` ghi 0/false
  (kèm `quality 'bad'`); nối lại theo backoff; khi nối lại: đăng ký
  lại subscription, **ghi lại toàn bộ** input plant → PLC.
- **`timeScale` khóa 1×** khi có controller ngoài (xem mục 4).
  `Reset` mô phỏng **không** đặt lại PLC ngoài (hiển thị cảnh báo).
- **Snapshot/checkpoint không dùng với controller ngoài:** `restore()`
  chỉ nạp lại `lastSent` (trạng thái PLC ngoài không khôi phục được);
  runner kiểm `kind` và báo `TS-E040` nếu test dùng checkpoint.
- Kiểu không tương thích → `COM-W011`, node đó không đọc/ghi.
  Ghi bị PLC từ chối (`BadNodeIdUnknown`/`BadNotWritable`/
  `BadTypeMismatch`) → tag đó `quality 'bad'`, ngừng thử tới khi
  nối lại.

## 8. Checklist nghiệm thu với SCADA thật

Làm theo thứ tự; mục nào chưa đạt thì ghi lại, không bỏ qua im lặng.

1. [ ] Mạng FAT tách biệt, firewall chỉ mở cổng cần thiết (mục 0).
2. [ ] `vcs serve` chạy, cả hai gateway `running` (trang Communications).
3. [ ] UaExpert nối được endpoint, browse đủ tag theo `tags.csv`
      (đối chiếu `nodeId` từng tag).
4. [ ] Modbus master đọc đủ địa chỉ theo CSV đã xuất (đối chiếu
      `address0`/`addressDisplay`).
5. [ ] Ghi thử một tag `readwrite` từ SCADA (ví dụ `START_PB`),
      quan sát đầu ra đổi ở bước kế (mục 5).
6. [ ] Ghi thử một tag `read` từ SCADA, xác nhận bị từ chối đúng mã
      (`BadNotWritable` / exception 3).
7. [ ] Chế độ B (nếu dùng): vòng kín chạy ổn định, RTT trong ngưỡng,
      ngắt kết nối thử → `quality 'bad'` + nối lại đồng bộ lại.
8. [ ] Tốc độ giữ 1× trong suốt buổi FAT.
9. [ ] Thu thập log khi báo lỗi: trang Communications → tab Log
      (lọc theo gateway), hoặc `GET /api/comms/log?since=<ms>&gateway=<id>`
      (xem Phụ lục A). Đính kèm log + file `comms.yaml` + file CSV đã
      xuất khi báo lỗi cho bên phát triển.

## Phụ lục A — Lệnh và route tham chiếu

```sh
# Chạy server (exit 0 dừng bằng signal, 2 project lỗi, 3 sai tham số)
pnpm vcs serve <dir> [--port 4170] [--host 127.0.0.1] [--open] [--no-comms] [--hmi-readonly]

# Xuất / khóa bảng Modbus (exit 0 ok, 2 lỗi, 3 sai tham số; không cần server)
pnpm vcs comms export <dir> [--server <id>] [--out <file>] [--json]
pnpm vcs comms lock <dir> [--server <id>] [--json]
```

| Route | Mô tả |
|---|---|
| `GET /api/comms/gateways` | Danh sách gateway + adapter ngoài (`getDiagnostics`). |
| `POST /api/comms/gateways/:id/start` \| `stop` | Điều khiển gateway. |
| `GET /api/comms/mapping/:id` | Bảng mapping (Modbus: bảng địa chỉ; OPC UA: danh sách node). |
| `GET /api/comms/export/:id.csv` | CSV (Modbus map / OPC UA nodes: `nodeId, browsePath, tag, dataType, access, controller`). |
| `GET /api/comms/log?since=&gateway=` , WS `comms.log` | Log (RingLog 1 000 mục; verbose ≤ 200/s). |
| `POST /api/comms/log/verbose` `{gateway, on}` | Bật/tắt ghi chi tiết. |
| `GET /api/comms/pki/:id`, `POST /api/comms/pki/:id/trust\|reject\|delete` `{thumbprint}` | Chứng chỉ. |
| WS `comms.status` | Đẩy trạng thái khi đổi và mỗi 1 s. |

Các `POST` cần `Origin` hợp lệ; nếu đặt `VCS_ADMIN_TOKEN` thì cần
header `Authorization: Bearer <token>` (thiếu/sai → 401). `GET` công khai.

## Phụ lục B — Ánh xạ kiểu và mã chẩn đoán

Ánh xạ kiểu tag → OPC UA (docs/specs/M4-comms-and-hmi-spec.md/§7.2):

| Kiểu tag | OPC UA | Ghi chú |
|---|---|---|
| Bool | Boolean | |
| Byte | Byte | |
| SInt | SByte | |
| USInt | Byte | |
| Word, UInt | UInt16 | |
| Int | Int16 | |
| DWord, UDInt | UInt32 | |
| DInt | Int32 | |
| Time | Int32 (ms) | `VERIFY` với S7-1500 |
| Real | Float | `Math.fround` |
| LReal | Double | |
| String | String | (dành sẵn; không ánh xạ được sang Modbus — `COM-E012`) |

Chất lượng: `good → Good`, `uncertain → Uncertain`,
`bad → BadNoCommunication`.

Mã chẩn đoán thường gặp (đầy đủ ở `docs/diagnostics.md`):

| Mã | Ý nghĩa |
|---|---|
| COM-E001 | Cấu hình comms không hợp lệ (schema/giá trị, trùng id/port). |
| COM-E002 | Không mở được cổng (bị chiếm/không quyền). |
| COM-E003 | Lỗi chứng chỉ/PKI. |
| COM-E004 | Thiếu biến môi trường mật khẩu. |
| COM-E010 | Trùng NodeId. |
| COM-E011 | Trùng/chồng địa chỉ Modbus. |
| COM-E012 | Kiểu dữ liệu không ánh xạ được. |
| COM-W002 | Bind ngoài localhost. |
| COM-W003 | `autoTrustClients` bật. |
| COM-W010 | Node/địa chỉ của PLC ngoài không tồn tại / chưa ánh xạ. |
| COM-W011 | Kiểu node không tương thích với tag. |
| COM-W020 | Có controller ngoài → `timeScale` bị khóa 1×. |
| COM-W030 | Ghi (xếp hàng) thất bại lúc thực thi. |
| COM-I001 | Client kết nối/ngắt. |
