# Version Framework — Chọn phiên bản vendor khi làm virtual commissioning

## Mục lục

- [1. Mục tiêu và phạm vi](#1-mục-tiêu-và-phạm-vi)
  - [1.1 Mục tiêu](#11-mục-tiêu)
  - [1.2 Trong phạm vi (P0)](#12-trong-phạm-vi-p0)
  - [1.3 Ngoài phạm vi](#13-ngoài-phạm-vi)
- [2. Khái niệm](#2-khái-niệm)
- [3. Registry và compatibility matrix](#3-registry-và-compatibility-matrix)
  - [3.1 Registry](#31-registry)
  - [3.2 Compatibility matrix (bắt buộc — Siemens)](#32-compatibility-matrix-bắt-buộc--siemens)
  - [3.3 Nơi công bố matrix](#33-nơi-công-bố-matrix)
- [4. Chọn version](#4-chọn-version)
  - [4.1 Nơi chọn](#41-nơi-chọn)
  - [4.2 Mặc định và fallback](#42-mặc-định-và-fallback)
  - [4.3 Phát hiện môi trường (không phải chọn hộ)](#43-phát-hiện-môi-trường-không-phải-chọn-hộ)
- [5. Build adapter theo version](#5-build-adapter-theo-version)
  - [5.1 Nguyên tắc](#51-nguyên-tắc)
  - [5.2 Openness V19 vs V21 (những điểm bắt buộc phải sửa khi port)](#52-openness-v19-vs-v21-những-điểm-bắt-buộc-phải-sửa-khi-port)
  - [5.3 PLCSIM Advanced v6 vs v8](#53-plcsim-advanced-v6-vs-v8)
  - [5.4 Adapter ngoài khác (M4) không bị ảnh hưởng](#54-adapter-ngoài-khác-m4-không-bị-ảnh-hưởng)
- [6. SimaticML version-tolerant](#6-simaticml-version-tolerant)
- [7. Golden và conformance gắn nhãn version](#7-golden-và-conformance-gắn-nhãn-version)
  - [7.1 Vấn đề](#71-vấn-đề)
  - [7.2 Trường `version` (additive, optional)](#72-trường-version-additive-optional)
  - [7.3 Ma trận conformance E01–E14 theo version (cần đo — chưa chạy)](#73-ma-trận-conformance-e01e14-theo-version-cần-đo--chưa-chạy)
- [8. Diagnostic](#8-diagnostic)
- [9. Mở rộng version và vendor mới](#9-mở-rộng-version-và-vendor-mới)
  - [9.1 Thêm một version TIA mới (vd V22)](#91-thêm-một-version-tia-mới-vd-v22)
  - [9.2 Thêm một vendor mới (vd ABB, Rockwell)](#92-thêm-một-vendor-mới-vd-abb-rockwell)
  - [9.3 Những gì KHÔNG được làm khi mở rộng](#93-những-gì-không-được-làm-khi-mở-rộng)
- [10. Chiến lược test và nghiệm thu](#10-chiến-lược-test-và-nghiệm-thu)
- [11. Quyết định mặc định](#11-quyết-định-mặc-định)

> **Trạng thái:** spec v0.1 (2026-12-02). Quyết định owner 2026-12-02 13:49 +07
> (side chat tia-v21): VCS ưu tiên TIA Portal **V21.0 (bản gốc, 21.0.0.0) + PLCSIM
> Advanced V8.0 Update 1**, đồng thời hỗ trợ **TIA V19** (người dùng chọn phiên bản
> TIA Portal khi làm virtual commissioning). Nguyên lý tương tự áp dụng khi
> mở rộng thêm version TIA khác và dòng PLC khác (ABB, Rockwell, ...) sau
> này — spec này chỉ thiết kế **điểm mở rộng**, KHÔNG implement ABB/Rockwell
> (PRD M7+ chưa có spec — docs/AMENDMENTS.md/D7).
>
> **Đính chính 2026-12-03 08:57 +07 (tin nhắn owner):** bản chính xác là
> TIA Portal **V21.0 Hotfix 1** + PLCSIM Advanced **V8.0 (bản gốc, không
> Update 1)** — thay "V21 Update 3" / "V8.0 Update 1" ở quyết định
> 2026-12-02. Mọi chỗ trong spec này đã cập nhật theo bản chính xác này.
>
> **Dời pin 2026-12-05 07:59 +07 (quyết định owner — chọn "Giữ V21.0 base, không update"):** bản chính xác nay là TIA Portal **V21.0 (bản gốc, 21.0.0.0)** + PLCSIM Advanced **V8.0 Update 1** — đúng bản đã cài trên máy anh (đo 2026-12-04: TIA base qua Help > Installed software; PLCSIM Upd1 xác nhận 3 nguồn khớp). Supersedes đính chính 2026-12-03 (Hotfix 1 + V8.0 bản gốc). Mọi chỗ trong spec này đã cập nhật theo pin mới này.
>
> Spec này là **lớp trên** của các spec vendor: nó không thay thế
> docs/specs/M5-plcsim-s7-simaticml-spec.md (Siemens),
> docs/specs/M4-comms-and-hmi-spec.md (OPC UA/Modbus) hay
> docs/specs/M1-soft-plc-spec.md (SoftPlc). Khi mâu thuẫn, spec vendor chi
> tiết thắng ở phần hành vi của vendor đó; spec này thắng ở phần **chọn
> version và fallback**. Điều chỉnh chéo ghi ở docs/AMENDMENTS.md/C10.
>
> Nguồn sự thật về V21 vs V19:
> `~/workspace/research_notes/tia-portal-v21-vs-v19-20261202-0353/report.md`
> (nghiên cứu 2026-12-02, nguồn Siemens là chính; những điểm chưa xác minh
> được ghi rõ ở docs/open-questions.md/OQ-420–docs/open-questions.md/OQ-424).

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu

- **VF-1.1.** Một project VCS làm virtual commissioning được với **nhiều
  phiên bản của cùng một vendor** mà không cần sửa code VCS: người dùng
  chọn version (vd TIA V21 hay V19) ở lúc cấu hình, VCS chọn đúng adapter/
  exporter/bridge tương ứng, hoặc **báo lỗi ồn ào** nếu version đó không
  được hỗ trợ.
- **VF-1.2.** Thêm một version mới (vd TIA V22) hay một vendor mới (vd ABB,
  Rockwell) là **thêm một mục registry + một adapter**, không sửa lõi
  (kernel, orchestrator, TagDB, SoftPlc, M3 runner).
- **VF-1.3.** Mọi bằng chứng đo được (golden, conformance, báo cáo) đều
  **gắn nhãn version đã đo** — hai version cho kết quả khác nhau thì không
  được gộp chung thành một golden (gap đã phát hiện 2026-12-02, xem
  docs/specs/version-framework-spec.md/§7).

### 1.2 Trong phạm vi (P0)

- Registry version + compatibility matrix cho **Siemens TIA V19 và V21**
  (bắt buộc), gồm: TIA Portal, TIA Openness, PLCSIM Advanced, firmware
  S7-1500, SimaticML.
- `VersionSelector`: chọn version ở UI/CLI/API, mặc định V21, fallback
  ồn ào (docs/specs/version-framework-spec.md/§4).
- Build adapter theo version: exporter Openness V19/V21, Bridge Agent
  PLCSIM API v6/v8, launcher chọn theo runtime (docs/specs/version-framework-spec.md/§5).
- SimaticML version-tolerant: đọc header version, cảnh báo phần tử lạ
  theo version (docs/specs/version-framework-spec.md/§6).
- Golden/conformance gắn nhãn version (docs/specs/version-framework-spec.md/§7).
- Diagnostic đề xuất cho version không hỗ trợ / mismatch
  (docs/specs/version-framework-spec.md/§8).
- Điểm mở rộng (interface + registry) cho version/vendor tương lai
  (docs/specs/version-framework-spec.md/§9).

### 1.3 Ngoài phạm vi

- **ABB / Rockwell:** chỉ thiết kế interface/registry (docs/specs/version-framework-spec.md/§9);
  không adapter, không codec, không importer, không fixture, không test
  live cho vendor nào ngoài Siemens. PRD M7+ chưa có spec
  (docs/AMENDMENTS.md/D7).
- **TIA V17/V18/V20:** registry cho phép khai báo, nhưng **không** nghiệm
  thu, không test live ở milestone này; M5 spec đã dự tính
  `TiaVersion ∈ {17,18,19,20,21}` nhưng chỉ V19/V21 có bằng chứng đo
  (T-002/T-003) và có trong matrix bắt buộc.
- **TIA V21.1:** không phải bản chính — owner đã chốt **V21.0 (bản gốc)**
  làm bản chính (2026-12-03 chốt Hotfix 1; 2026-12-05 dời sang bản gốc — xem VF-D1) (docs/open-questions.md/OQ-423 ĐÃ ĐÓNG).
  Registry ghi `21.1` ở trạng thái `planned`, không `supported`.
- **Tự động migrate project TIA** từ version này sang version khác
  (M5 §8.5: không tự động hóa ở M5). VCS không bao giờ mở project V19
  bằng TIA V21 để "nâng cấp hộ" — project V19 chỉ mở bằng TIA V19.

## 2. Khái niệm

| Khái niệm | Định nghĩa |
|---|---|
| **Vendor** | Hãng / dòng PLC: `siemens`, `abb`, `rockwell`, ... Một vendor có nhiều version. Vendor `siemens` là vendor duy nhất có adapter ở milestone này. |
| **VendorVersion** | Một phiên bản cụ thể của vendor, ghi bằng chuỗi có kiểm dạng (vd `tia-21.0`, `plcsim-8.0`, `fw-4.1`). Không dùng enum cứng — version mới không được bắt sửa schema (xem docs/specs/version-framework-spec.md/§7.2). |
| **Capability** | Một khả năng của adapter ở một version: `export`, `import-symbols`, `import-logic`, `lockstep`, `s7-classic`, `opcua-server`, ... Mỗi adapter khai báo capability theo version; capability thiếu thì **báo lỗi ồn ào**, không giả vờ có. |
| **Adapter** | Một cài đặt `ControllerAdapter` (M0) hoặc công cụ ngoài (exporter, Bridge Agent) gắn với **một vendor + một version** (vd `plcsim-advanced` API v8, `tia-export` V21). Adapter không tự chọn version — `VersionSelector` chọn. |
| **VersionSelector** | Thành phần duy nhất được phép chọn adapter theo version: nhận `VendorVersion` yêu cầu + registry + môi trường đã phát hiện (runtime đã cài), trả về adapter khớp hoặc diagnostic (docs/specs/version-framework-spec.md/§4). |
| **SupportLevel** | Mức hỗ trợ của một version trong matrix: `primary` (bản chính, test đầy đủ), `supported` (hỗ trợ, test hồi quy), `planned` (đã ghi trong registry, chưa có adapter/test), `unsupported` (đã biết là không hỗ trợ — vd PLCSIM V6.0 với project V21). |

## 3. Registry và compatibility matrix

### 3.1 Registry

- **VF-3.1.** Registry là **dữ liệu** (file YAML/JSON trong repo, vd
  `docs/compat-matrix.md` + file máy `compat-matrix.yaml`), không phải
  code rẽ nhánh theo version. Thêm version = thêm mục dữ liệu + adapter
  tương ứng; lõi không có `if (version === 'V21')` rải rác.
- **VF-3.2.** Mỗi mục registry ghi: `vendor`, `version`,
  `supportLevel`, `requires` (vd exporter V21 cần TIA V21 + .NET Framework
  4.8 + nhóm `Siemens TIA Openness`), `capabilities[]`,
  `knownLimitations[]` (vd "PLCSIM V6.0 không mô phỏng project V21"),
  `measuredBy` (vd `T-002 V21`, `T-003 V21` — liên kết tới bằng chứng đo,
  không ghi "hỗ trợ" khi chưa đo).
- **VF-3.3.** Registry **không được nói dối**: một version chỉ được ghi
  `primary`/`supported` khi đã có bằng chứng đo (T1/T2/T3 theo
  docs/specs/M5-plcsim-s7-simaticml-spec.md/§13). Chưa đo thì ghi
  `planned` + mục OQ.

### 3.2 Compatibility matrix (bắt buộc — Siemens)

| # | TIA Portal | PLCSIM Advanced | Firmware S7-1500 | TIA Openness | SimaticML | Mức hỗ trợ |
|---|---|---|---|---|---|---|
| 1 | **V21.0 (bản gốc, 21.0.0.0)** | **V8.0 Update 1** (đúng bản đã cài — đo 2026-12-04; docs/open-questions.md/OQ-420, xem ghi chú supersession 2026-12-05) | V4.1 | V21 (16 assembly, token mới) | Engineering V21 | **primary** |
| 2 | V19 Update 3 | V6.0 Update 1 | V3.1 | V19 (`Siemens.Engineering.dll` monolithic) | Engineering V19 | **supported** (hồi quy) |
| 3 | V21.0 (bản gốc) | V6.0 | V4.1 | V21 | V21 | **unsupported** — PLCSIM V6.0 chỉ tới TIA V14–V19 / FW V1.8–V3.1, không mô phỏng được project V21 |
| 4 | V19 Update 3 | V8.0 | V3.1 | V19 | V19 | **planned** (→ supported khi đo xong) — V8.0 hỗ trợ project TIA V14–V21, nhưng phải chạy lại T-002 trên V8.0 với project V19 (docs/open-questions.md/OQ-422 liên quan API; test 9 trong checklist nghiên cứu) |
| 5 | V21.0 (bản gốc) | V8.0 | V4.1 | V19 | V21 | **unsupported** — binary Openness V19 không chạy trên TIA V21 (Siemens: bắt buộc rebuild) |

- **VF-3.4.** Hàng 3 và 5 là **lỗi cấu hình**, không phải fallback im
  lặng: `VersionSelector` phải từ chối kèm diagnostic
  (docs/specs/version-framework-spec.md/§8) và hướng sửa (đổi PLCSIM lên
  V8.0 / build exporter V21).
- **VF-3.5.** Hàng 4 là lý do **không được xóa V6.0 khỏi máy bằng cách
  "cài đè V8.0 rồi quên"**: V8.0 thay thế V6.0 trên cùng một PC
  (Siemens: "When you install S7-PLCSIM Advanced, you update any earlier
  version"), nên môi trường V19+V6.0 nguyên vẹn chỉ giữ được trên
  **máy/VM thứ hai**, hoặc chấp nhận chạy V19 trên V8.0 sau khi đo lại
  (xem docs/test/T-002-test-guide.md/§11).
- **VF-3.6.** Matrix mở rộng theo cột: thêm version TIA mới (vd V22) là
  thêm hàng; thêm vendor mới (vd ABB) là thêm **bảng matrix riêng** của
  vendor đó — không gộp chung một bảng cho mọi vendor (mỗi vendor có
  bộ ba công cụ/version/firmware riêng, không so sánh được chéo).

### 3.3 Nơi công bố matrix

- `docs/compat-matrix.md`: bản con người đọc được (bảng trên + ngày đo +
  liên kết T-002/T-003). Đây là file M5 spec §4 đã hẹn trước
  (`docs/{plcsim-setup.md, tia-export.md, verify-experiments.md,
  compat-matrix.md}`) — VF spec này định nghĩa **nội dung**, M5 viết file
  khi tới P5.4/P5.6.
- `compat-matrix.yaml` (cùng thư mục, máy đọc được): nguồn để
  `VersionSelector` và CI kiểm tra — hai file phải khớp nhau (test đối
  chiếu ở docs/specs/version-framework-spec.md/§10).

## 4. Chọn version

### 4.1 Nơi chọn

- **VF-4.1.** Người dùng chọn version ở **một chỗ duy nhất** cho mỗi
  lần virtual commissioning: trường `tiaVersion` trong cấu hình
  controller (vd `controllers[].config.tiaVersion: "21"`), hoặc cờ CLI
  `--tia-version 21` (theo docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2),
  hoặc dropdown ở trang Communications/PLC (M5 §11.2). Ba mặt này đọc
  cùng một `VersionSelector` — không có logic chọn version thứ hai ở
  adapter.
- **VF-4.2.** Cấu hình mẫu (mở rộng docs/specs/M5-plcsim-s7-simaticml-spec.md/§6.1):
  ```yaml
  controllers:
    - id: PLC1
      mode: external
      adapter: plcsim-advanced
      config:
        vendor: siemens            # mặc định siemens (vendor duy nhất có adapter)
        tiaVersion: "21"           # "21" | "19"; mặc định "21" (VF-4.3)
        plcsimApiVersion: auto     # auto | 6 | 8; auto = dò runtime đã cài
  ```
  Trường `vendor`/`tiaVersion` là **optional có default** (additive —
  project cũ không có trường này vẫn chạy như trước, với mặc định V21;
  xem VF-4.4 về cảnh báo khi project cũ chạy trên mặc định mới).

### 4.2 Mặc định và fallback

- **VF-4.3.** Mặc định là **V21** (bản chính theo quyết định owner).
  `tiaVersion` bỏ trống → V21. `plcsimApiVersion: auto` → dò runtime đã
  cài (registry/thư mục `API\`); nếu dò được nhiều bản thì chọn bản
  **mới nhất mà matrix cho phép với `tiaVersion` đã chọn**.
- **VF-4.4.** Project cũ (viết khi chỉ có V19) chạy với mặc định V21
  phải **hiện cảnh báo ồn ào một lần** (log + UI): "project này chưa ghi
  `tiaVersion`, đang chạy với mặc định V21 — nếu project TIA gốc là V19
  thì đặt `tiaVersion: "19"`". Không tự suy ra version từ file `.ap19`/
  `.ap21` để chọn im lặng (tên file có thể đổi; version là **quyết định
  của người dùng**, không phải suy đoán của tool).
- **VF-4.5.** Fallback **không im lặng**: nếu version yêu cầu không có
  adapter (vd `tiaVersion: "20"` khi chưa có adapter V20, hay
  `vendor: abb` khi chưa có adapter ABB) thì `VersionSelector` **dừng
  với diagnostic** VER-E001 (docs/specs/version-framework-spec.md/§8),
  liệt kê các version có sẵn + cách thêm (registry). Cấm fallback về
  version khác "cho chạy được" (đó là chạy sai im lặng).
- **VF-4.6.** Mismatch version giữa các thành phần (vd project `.ap21`
  nhưng `tiaVersion: "19"`, hay exporter V21 nhưng TIA đang chạy là V19)
  → dừng với VER-E002 kèm cả hai version đã thấy (file cấu hình vs
  runtime phát hiện). Không tự "sửa" cấu hình cho khớp runtime.

### 4.3 Phát hiện môi trường (không phải chọn hộ)

- **VF-4.7.** VCS được phép **phát hiện** (detect) version đã cài để
  **hiển thị và kiểm tra**, không để chọn hộ: `vcs-tia-export --dry-run`
  và Bridge Agent launcher đọc registry/thư mục `API\` để liệt kê các
  bản có sẵn; `VersionSelector` đối chiếu danh sách đó với version yêu
  cầu và báo thiếu (VER-E001) nếu không có.
- **VF-4.8.** Khi TIA đang chạy, version của **tiến trình TIA đang chạy**
  thắng version ghi trong cấu hình cho thao tác attach (theo
  docs/specs/M5-plcsim-s7-simaticml-spec.md/§8.2 `--attach`): nếu
  mismatch → VER-E002 (không tự attach vào TIA sai version).

## 5. Build adapter theo version

### 5.1 Nguyên tắc

- **VF-5.1.** Một binary cho một version. Không có binary "đa version":
  Openness V19 (monolithic `Siemens.Engineering.dll`, token
  `d29ec89bac048f84`) và Openness V21 (16 assembly `21.0.0.0`, token
  `29bfe5fdf4ba5d3b`, thư mục `PublicAPI\V21\net48\`) là hai build riêng
  từ một codebase chung (core chia sẻ + adapter theo version). Tương tự,
  Bridge Agent build theo `PlcSimApiVersion ∈ {6,7,8}` thành
  `vcs-bridge-agent-v6/v7/v8.exe` (docs/specs/M5-plcsim-s7-simaticml-spec.md/§5.5).
- **VF-5.2.** Code chung (core) **không được** chứa hằng số riêng của
  một version (đường dẫn DLL, token, tên assembly, số version). Mọi hằng
  riêng version nằm trong **adapter của version đó** hoặc trong registry
  (docs/specs/version-framework-spec.md/§3). Test tĩnh: grep `V19`/`V21`/
  `API\6.0` trong core phải trả về 0 (trừ comment trỏ tới spec).
- **VF-5.3.** .NET target **không đổi theo version**: Openness V21 vẫn
  .NET Framework 4.8 như V19 (Siemens). Không retarget .NET 6/8 khi thêm
  version TIA mới, trừ khi Siemens đổi yêu cầu (khi đó ghi ADR).

### 5.2 Openness V19 vs V21 (những điểm bắt buộc phải sửa khi port)

- **VF-5.4.** V21 bỏ `Siemens.Engineering.dll` monolithic; exporter V21
  tham chiếu `Siemens.Engineering.Base.dll` + `Siemens.Engineering.Step7.dll`
  (và các assembly khác nếu cần). `Copy Local: False`; dọn thư mục đầu ra
  trước khi build (Siemens).
- **VF-5.5.** Các API reworked ở V21 phải viết lại trong adapter V21
  (không dùng được code V19): `GetFeedbackContext`/`GetMessageBox`/
  `GetProgressContext` → `GetService<...Provider>`;
  `IsSimulationDuringBlockCompilationEnabled` /
  `IsVirtualPlcDuringBlockCompilationEnabled` →
  `PlcSimulationSettingsProvider`/`VirtualPlcSettingsProvider`;
  `SimotionProvider` và `Workspace.UpdateLibraryInstancesInProject` bị
  **xóa không thay thế** — adapter V21 không được gọi chúng (nếu tính
  năng exporter cần chúng thì ghi `planned` + OQ, không stub giả).
  `ProgrammingLanguage` có thêm giá trị `ST` (block từ SIMATIC AX).
- **VF-5.6.** Registry key Openness đổi theo version (`...\Openness\21.0\
  PublicAPI\21.0.0.0\net48\`); code dò TIA qua registry/`AssemblyResolve`
  phải đọc theo version đã chọn, không hardcode đường dẫn V19.
- **VF-5.7.** Khả năng mới chỉ có ở V21 (không backport về adapter V19):
  SIMATIC SD (`.s7dcl`, text exchange, version-independent), snapshot DB,
  fast PLC comparison, Safety Validation Assistant, tham số SCALANCE/
  S7-1200 G2. Exporter V21 được phép dùng SIMATIC SD như một **định dạng
  xuất thêm** (P1, không nghiệm thu ở M5 — docs/specs/M5-plcsim-s7-simaticml-spec.md/§1.2);
  importer V21 vẫn đọc SimaticML như cũ (docs/specs/version-framework-spec.md/§6).

### 5.3 PLCSIM Advanced v6 vs v8

- **VF-5.8.** Launcher chọn exe Bridge Agent theo **runtime đã cài**
  (đọc registry/thư mục `API\`), không theo version yêu cầu trong cấu
  hình một cách mù quáng: nếu cấu hình xin API v8 nhưng máy chỉ có V6.0
  thì báo BRG-E020 (theo docs/specs/M5-plcsim-s7-simaticml-spec.md/§5.6)
  kèm hướng dẫn nâng cấp — không tự chạy bản v6 với project V21.
- **VF-5.9.** API V6.0 client có chạy trên runtime V8.0 không là **chưa
  xác minh** (docs/open-questions.md/OQ-422): V8.0 nói hỗ trợ API
  V3.0–V8.0, nhưng chưa có câu Siemens nào nêu đích danh client V6.0.
  Cho tới khi T-002 nhánh V21 đo xong, launcher **ưu tiên exe đúng bản
  API của runtime** (v8 trên V8.0) và ghi rõ trong log bản API đang dùng;
  không tuyên bố tương thích chéo.
- **VF-5.10.** Kết nối Runtime Manager **được mã hóa từ V8.0**: adapter
  v8 phải test riêng đường remote/distributed (test 10 trong checklist
  nghiên cứu); dùng local thì không giả định là "chắc chắn không ảnh
  hưởng" cho tới khi đo.

### 5.4 Adapter ngoài khác (M4) không bị ảnh hưởng

- **VF-5.11.** OPC UA client/server, Modbus, S7 classic (M4) **không**
  theo version TIA: giao thức S7comm/OPC UA không đổi giữa V19/V21
  (theo nghiên cứu 2026-12-02). Adapter `external:opcua`/
  `external:modbus`/`external:s7` **không có** trường `tiaVersion`;
  version của chúng (nếu có) là version **firmware CPU** hoặc **giao
  thức**, ghi ở §7 khi đo conformance, không phải ở selector TIA.
  Ngoại lệ duy nhất: OPC UA client-certificate qua GDS Push (mới ở
  V21/FW V4.1) — test lại khi đo, không đổi adapter (docs/specs/version-framework-spec.md/§10).

## 6. SimaticML version-tolerant

- **VF-6.1.** Importer SimaticML (docs/specs/M5-plcsim-s7-simaticml-spec.md/§9.3)
  **đọc được cả V19 và V21** nhờ các nguyên tắc đã có: so khớp phần tử
  theo `local-name` (bỏ qua URI namespace có hậu tố `v3/v4/v5...`),
  phần tử/thuộc tính lạ → cảnh báo `SML-W001` (không lỗi). VF spec này
  **thêm**: mọi cảnh báo `SML-W001` phải ghi kèm **version của file**
  (engineering version đọc từ header) để người đọc biết "lạ" là lạ so
  với version nào.
- **VF-6.2.** Version header (`Engineering version` / `DocumentInfo`)
  được **đọc và ghi vào báo cáo** (Compatibility Report), không bị strip
  im lặng. Khi **round-trip** (xuất lại file đã import): giữ nguyên
  engineering version của file gốc; không tự nâng V19 → V21 (nâng
  version là việc của TIA, không phải của importer).
- **VF-6.3.** Các điểm khác version đã biết (phải có test với fixture
  cả hai version — docs/test/T-003-test-guide.md/§11):
  `BlockTypeSupervisions` là `.../v3` ở V20 và `.../v4` ở V21 (file mang
  part schema của version khác sẽ bị TIA từ chối khi import ngược);
  `ProgrammingLanguage` có thêm giá trị `ST` ở V21; NVT (named value
  data types) là đối tượng mới ở V21 — parser gặp NVT lần đầu thì
  `SML-W001` + ghi báo cáo, không đoán cấu trúc.
- **VF-6.4.** Import chéo version (file V21 import vào project V19,
  hoặc ngược lại) **không được tự động**: importer báo rõ hướng nào
  được hỗ trợ theo matrix (docs/specs/version-framework-spec.md/§3.2)
  và dừng với VER-E002 nếu hướng đó là `unsupported`; nếu hướng đó là
  `supported` thì làm đúng hướng đó và ghi vào báo cáo. Không strip
  header version để "lừa" TIA import được (đó là vượt qua kiểm tra
  version của hãng — cấm theo AGENTS.md/§8).
- **VF-6.5.** XSD đối chiếu theo version: XSD của V19 và V21 nằm ở thư
  mục cài TIA tương ứng (V21: kiểm tra lại vị trí `Schemas\` vì layout
  `PublicAPI` đã đổi sang `...\net48\` — chưa xác minh, xem
  docs/test/T-003-test-guide.md/§11). Importer không hardcode một đường
  dẫn XSD duy nhất.

## 7. Golden và conformance gắn nhãn version

### 7.1 Vấn đề

- Golden schema cũ (`packages/runtime-iec/src/golden/schema.ts`) chỉ có
  `expectedFrom: 'spec' | 'siemens-docs' | 'plcsim'` — **không ghi
  version nào đã đo ra golden đó**. Nếu V19 và V21 cho kết quả khác nhau
  (vd layout DB, timer), golden hiện tại không phân biệt được. Đây là
  gap đã phát hiện trong audit 2026-12-02.

### 7.2 Trường `version` (additive, optional)

- **VF-7.1.** `goldenYamlSchema` thêm trường optional:
  ```ts
  version: z.strictObject({
    tiaVersion: z.string().regex(/^V\d+(\.\d+)?$/).optional(),     // vd "V21", "V19"
    plcsimVersion: z.string().regex(/^\d+\.\d+$/).optional(),       // vd "8.0", "6.0"
    firmware: z.string().regex(/^V\d+\.\d+(\.\d+)?$/).optional(),   // vd "V4.1", "V3.1"
  }).optional()
  ```
  Chuỗi tự do **có kiểm dạng** (regex), không enum cứng — để version/
  vendor tương lai không phải sửa schema. `version` vắng mặt = golden
  cũ (chưa gắn nhãn) — vẫn hợp lệ, không sửa kỳ vọng/golden hiện có.
- **VF-7.2.** Khi `expectedFrom: 'plcsim'`, golden **nên** có `version`
  (khuyến nghị mạnh, chưa bắt buộc ở milestone này — bắt buộc sẽ làm
  golden cũ (chưa gắn nhãn) lỗi hàng loạt; khi nào P5.9 sinh golden mới
  thì sinh kèm `version`). Runner sẽ in cảnh báo khi golden `plcsim` thiếu
  `version` (log, không fail) — implement ở P5.9 cùng conformance runner,
  chưa có ở task này (task này chỉ thêm schema + test). Dạng ngắn trong
  golden (`V21`, `8.0`, `V4.1`) là cách viết tắt của dạng đầy đủ trong
  registry (§2, vd `tia-21.0`); khi đối chiếu hai dạng thì chuẩn hóa qua
  `compat-matrix.yaml`, không so sánh chuỗi trực tiếp.
- **VF-7.3.** Conformance report (`vcs conformance run`,
  docs/specs/M5-plcsim-s7-simaticml-spec.md/§10.3) **bắt buộc** ghi
  version đã đo (TIA + PLCSIM + firmware) vào `conformance.json` và
  `docs/compat-matrix.md`. Report không có version = report chưa đủ để
  nghiệm thu.

### 7.3 Ma trận conformance E01–E14 theo version (cần đo — chưa chạy)

| Thí nghiệm | V19 / PLCSIM V6.0 / FW V3.1 | V21 / PLCSIM V8.0 / FW V4.1 |
|---|---|---|
| E01 INT tràn | cần đo | cần đo |
| E02 chia 0 | cần đo | cần đo |
| E03 làm tròn REAL→INT + gán ngầm | cần đo | cần đo |
| E04 `NORM_X/SCALE_X` ngoài khoảng | cần đo | cần đo |
| E05 TON `PT=0` + gọi lại sau nhiều scan | cần đo | cần đo |
| E06 TP khi IN giữ true | cần đo | cần đo |
| E07 TOF IN dao động | cần đo | cần đo |
| E08 bộ đếm biên/ưu tiên | cần đo | cần đo |
| E09 `R_TRIG` scan đầu sau STOP→RUN | cần đo | cần đo |
| E10 đọc lại `%Q` + thời điểm lấy `InputArea` | cần đo | cần đo |
| E11 layout DB standard | cần đo (đã có probe FB_Probe V19: quy tắc 5 điểm, docs/open-questions.md/OQ-400) | **cần đo lại** — offset optimized không đảm bảo giống nhau qua bản biên dịch |
| E12 độ sâu gọi/TEMP chưa khởi tạo | cần đo | cần đo |
| E13 chỉ số mảng ngoài khoảng | cần đo | cần đo |
| E14 cyclic OB không chia hết chu kỳ OB1 | cần đo | cần đo |

- **VF-7.4.** Ma trận này là **kế hoạch đo**, không phải kết quả: mọi ô
  đều "cần đo" cho tới khi P5.9 chạy thật (docs/STATE.md/P5.9, cần
  docs/OWNER-INBOX.md/X-008). Không ghi PASS/DIFF khi chưa chạy. E11
  cột V19 ghi chú probe đã có (bằng chứng thật 2026-11-30) để người đo
  V21 đối chiếu, không phải để tuyên bố E11 V19 đã xong (E11 là thí
  nghiệm conformance đầy đủ, probe layout chỉ là một phần).
- **VF-7.5.** Nếu một thí nghiệm cho kết quả **khác nhau** giữa hai
  version: ghi cả hai kết quả vào ma trận + sinh **hai golden riêng**
  (mỗi golden gắn `version` của nó) — cấm sửa golden chung cho "vừa"
  cả hai, cấm chọn một version làm chuẩn im lặng. Khác biệt đó là SCR
  (docs/open-questions.md) nếu nó đổi ngữ nghĩa M1.

## 8. Diagnostic

Các mã dưới đây là **đề xuất của spec này, CHƯA đăng ký** vào
`DiagnosticCatalog` (docs/AMENDMENTS.md/D6: mã mới phải đăng ký trước khi
dùng; VF chưa dùng mã nào trong code). Ghi docs/open-questions.md/OQ-424
để chốt mã trước khi P5.1/P5.3 dùng. Không sửa `docs/diagnostics.md`
(file sinh tự động) trong task này.

| Mã (đề xuất) | Mức | Khi nào | Thông báo phải có |
|---|---|---|---|
| `VER-E001` | error | Version yêu cầu không có adapter / không được hỗ trợ (vd `tiaVersion: "20"` chưa có adapter, `vendor: abb` chưa có adapter) | version yêu cầu + danh sách version có sẵn + cách thêm (registry) |
| `VER-E002` | error | Mismatch version giữa các thành phần (vd project `.ap21` nhưng cấu hình `"19"`; exporter V21 nhưng TIA đang chạy là V19; file SimaticML V21 import vào project V19 khi hướng đó là `unsupported`) | cả hai version đã thấy + nguồn của mỗi version (cấu hình/file/runtime) + hướng sửa |
| `VER-W001` | warn | Version mới hơn version đã biết (vd file SimaticML engineering V22 khi registry mới tới V21): importer thử đọc version-tolerant, cảnh báo rõ | version gặp + version mới nhất đã biết + "kết quả có thể thiếu phần tử mới" |

- **VF-8.1.** Các mã hiện có **giữ nguyên** và được dùng lại, không tạo
  mã mới trùng ý: `BRG-E020` (API không tương thích runtime — Bridge
  Agent), `TIA-E010` (TIA online), `SML-W001` (phần tử SimaticML lạ),
  `SML-U001/U002/U003` (ngôn ngữ/lệnh không hỗ trợ). `VER-*` chỉ dùng
  cho **lỗi ở tầng chọn version**, không thay thế mã của tầng adapter.
- **VF-8.2.** Mọi diagnostic version đều nêu **đối tượng + vị trí +
  hướng sửa** (AGENTS.md/§7): vd "controller PLC1: `tiaVersion: "20"`
  không hỗ trợ — các version có sẵn: 19, 21 — đặt `tiaVersion: "21"` hoặc
  thêm adapter V20 theo docs/specs/version-framework-spec.md/§9".

## 9. Mở rộng version và vendor mới

### 9.1 Thêm một version TIA mới (vd V22)

1. Thêm hàng vào compatibility matrix (docs/specs/version-framework-spec.md/§3.2)
   ở mức `planned` + mục OQ.
2. Build adapter mới từ codebase chung (Openness: tham chiếu assembly
   của version đó; Bridge Agent: `PlcSimApiVersion` mới nếu API đổi
   major; xem VF-5.1–VF-5.3).
3. Chạy T-002/T-003 nhánh version mới (theo mẫu
   docs/test/T-002-test-guide.md/§11 và docs/test/T-003-test-guide.md/§11)
   để có bằng chứng đo; đổi `planned` → `supported`/`primary` chỉ sau
   khi đo xong.
4. Thêm fixture SimaticML version mới (≥ 10 file) + golden `version`
   tương ứng (docs/specs/version-framework-spec.md/§7).
5. Cập nhật `docs/compat-matrix.md` + `compat-matrix.yaml` (khớp nhau —
   test đối chiếu).

### 9.2 Thêm một vendor mới (vd ABB, Rockwell)

1. **Vendor adapter interface:** vendor mới cài `ControllerAdapter`
   (M0) cho runtime + (nếu có) exporter/importer riêng của vendor đó.
   Interface lõi không đổi: orchestrator chỉ biết `ControllerAdapter`,
   không biết vendor (đồ thị phụ thuộc AGENTS.md/§3 giữ nguyên —
   vendor mới là package lá mới, vd `packages/vendor-abb`, import
   `schemas`/`kernel`/`runtime-iec` như `vendor-siemens`).
2. **Registry riêng:** vendor mới có bảng matrix riêng
   (docs/specs/version-framework-spec.md/§3.2 VF-3.6) với bộ ba
   công cụ/version/firmware của chính nó (vd ABB: Automation Builder +
   Control Builder + firmware AC500; Rockwell: Studio 5000 Logix Designer
   + firmware ControlLogix). Không ép vendor mới vào cột của Siemens.
3. **VersionSelector mở rộng:** `vendor` trong cấu hình (VF-4.2) là
   điểm mở rộng — thêm vendor = thêm mục registry + adapter; selector
   vẫn một đường duy nhất (không có selector riêng cho từng vendor).
4. **Capability khai báo theo vendor:** vd ABB/Rockwell có thể không có
   lockstep như PLCSIM — capability thiếu thì báo ồn ào (VF-2), không
   giả vờ có lockstep bằng polling.
5. **Không làm ở milestone này:** mọi mục trên là **thiết kế điểm mở
   rộng**, không code, không fixture, không test live. Khi nào PRD M7+
   có spec thì mới implement theo checklist này.

### 9.3 Những gì KHÔNG được làm khi mở rộng

- Không sửa lõi để "tiện" cho vendor mới (đổi thứ tự bước, đổi TagDB,
  đổi `ControllerAdapter` — đó là tầng C, cần quyết định + AMENDMENTS).
- Không rẽ nhánh theo vendor trong orchestrator/runner/UI (mọi rẽ nhánh
  theo version/vendor nằm trong adapter hoặc registry — VF-3.1/VF-5.2).
- Không tuyên bố hỗ trợ vendor/version khi chưa đo (VF-3.3).

## 10. Chiến lược test và nghiệm thu

| Nhóm | Số lượng tối thiểu | Ghi chú |
|---|---|---|
| Golden schema `version` (parse/giữ/thiếu/không hợp lệ) | ≥ 4 test | `packages/runtime-iec/src/golden/runner.test.ts` |
| `VersionSelector` (mặc định V21, chọn V19, VER-E001, VER-E002, detect-vs-cấu hình) | ≥ 8 test (T1, fake registry) | Viết ở P5.1/P5.3 cùng adapter; spec này chỉ ghim hành vi |
| Registry ↔ `docs/compat-matrix.md` khớp nhau | 1 test đối chiếu | Chạy ở CI; hai file lệch nhau → fail |
| SimaticML V19 vs V21 (header, `BlockTypeSupervisions` v3/v4, `ST`, NVT) | ≥ 6 fixture × 2 version | Fixture tổng hợp sau khi có mẫu thật (T-003 nhánh V21) |
| Conformance E01–E14 × 2 version | 28 ô ma trận | T3, P5.9; nghiệm thu một phần ≥ 10/14 **mỗi version** (M5 §17 tiêu chí 8 áp dụng cho từng version, không gộp) |
| T-002 nhánh V21 + T-003 nhánh V21 (live, thủ công) | 2 guide | docs/test/T-002-test-guide.md/§11, docs/test/T-003-test-guide.md/§11 |

**Tiêu chí nghiệm thu của spec này (không phải của M5):** (1) spec VF
được review + merge; (2) golden schema có trường `version` + test xanh;
(3) T-002/T-003 có nhánh V21; (4) docs/open-questions.md/OQ-420–docs/open-questions.md/OQ-424 đã ghi; (5) không có
code vendor mới nào (ABB/Rockwell) được thêm — kiểm bằng diff.

## 11. Quyết định mặc định

| # | Vấn đề | Mặc định đã dùng |
|---|---|---|
| VF-D1 | Bản chính | TIA V21.0 (bản gốc, 21.0.0.0) + PLCSIM Advanced V8.0 Update 1 (quyết định owner 2026-12-02, đính chính 2026-12-03, dời pin 2026-12-05 — đúng bản đã cài) |
| VF-D2 | Pin PLCSIM V8.0 | **V8.0 Update 1** — owner chốt 2026-12-05, supersedes đáp án 2026-12-03 (bản gốc) (docs/open-questions.md/OQ-420, xem ghi chú supersession) |
| VF-D3 | V21.1 | Không phải bản chính — owner chốt V21.0 (bản gốc) (docs/open-questions.md/OQ-423 ĐÃ ĐÓNG 2026-12-03; dời pin 2026-12-05 không đổi đáp án V21.1); ghi `planned` |
| VF-D4 | Version mặc định khi cấu hình thiếu | V21, kèm cảnh báo một lần cho project cũ (VF-4.4) |
| VF-D5 | Fallback khi version không hỗ trợ | Dừng + diagnostic, cấm fallback im lặng (VF-4.5) |
| VF-D6 | Golden thiếu `version` | Vẫn hợp lệ (golden cũ); khuyến nghị gắn nhãn khi sinh mới (VF-7.2) |
| VF-D7 | Mã diagnostic VER-* | Chỉ đề xuất, chưa đăng ký (docs/open-questions.md/OQ-424) |
