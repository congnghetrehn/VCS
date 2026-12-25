# Đo X-003 trên file test PLC — PLCTags_DI_DO.xlsx

## Mục lục

- [0. File và phương pháp](#0-file-và-phương-pháp)
- [1. Import — `vcs import-io`](#1-import--vcs-import-io)
  - [1a. Preview KHÔNG profile: FAIL (phát hiện F1)](#1a-preview-không-profile-fail-phát-hiện-f1)
  - [1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)](#1b-import-có-profile-pass-workaround-theo-đúng-cơ-chế-cli)
  - [1c. Validate + diff (`--report --json`): SẠCH](#1c-validate--diff---report---json-sạch)
  - [1d. Commit vào project scratch (`--commit`): OK](#1d-commit-vào-project-scratch---commit-ok)
- [2. Suggest — `vcs suggest` (quy ước mặc định `cement-default`)](#2-suggest--vcs-suggest-quy-ước-mặc-định-cement-default)
  - [2a. 30 nhóm engine suy ra (kiểm chứng bằng `groupSignals` thật)](#2a-30-nhóm-engine-suy-ra-kiểm-chứng-bằng-groupsignals-thật)
  - [2b. Tag gán duy nhất — FALSE POSITIVE](#2b-tag-gán-duy-nhất--false-positive)
  - [2c. Vì sao baseline thấp đến vậy (nguyên nhân gốc, đã kiểm chứng)](#2c-vì-sao-baseline-thấp-đến-vậy-nguyên-nhân-gốc-đã-kiểm-chứng)
- [3. Cấu trúc thật của file (phân tích tên — chưa phải ground truth)](#3-cấu-trúc-thật-của-file-phân-tích-tên--chưa-phải-ground-truth)
- [4. Vì sao CHƯA hiệu chỉnh naming.yaml (bước 7 của §34 — bị chặn)](#4-vì-sao-chưa-hiệu-chỉnh-namingyaml-bước-7-của-34--bị-chặn)
- [5. Câu hỏi cho chủ sản phẩm (cần trả lời trước khi hiệu chỉnh + đo lại)](#5-câu-hỏi-cho-chủ-sản-phẩm-cần-trả-lời-trước-khi-hiệu-chỉnh--đo-lại)
- [6. Tái lập phép đo](#6-tái-lập-phép-đo)
- [0. File và quan hệ với file vòng 1](#0-file-và-quan-hệ-với-file-vòng-1)
- [1. Import — `vcs import-io`](#1-import--vcs-import-io-1)
  - [1a. Preview KHÔNG profile: exit 0 nhưng mapping SAI (phát hiện F5)](#1a-preview-không-profile-exit-0-nhưng-mapping-sai-phát-hiện-f5)
  - [1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)](#1b-import-có-profile-pass-workaround-theo-đúng-cơ-chế-cli-1)
  - [1c. Validate + diff (`--report --json`): 0 lỗi / 261 cảnh báo](#1c-validate--diff---report---json-0-lỗi--261-cảnh-báo)
  - [1d. Commit vào project scratch (`--commit`): OK](#1d-commit-vào-project-scratch---commit-ok-1)
- [2. Suggest baseline — `vcs suggest` (quy ước mặc định `cement-default`, dry-run)](#2-suggest-baseline--vcs-suggest-quy-ước-mặc-định-cement-default-dry-run)
- [3. Hiệu chỉnh naming.yaml — từ chính dữ liệu file](#3-hiệu-chỉnh-namingyaml--từ-chính-dữ-liệu-file)
- [4. Phân tích mô hình — 1 STE có 11 tín hiệu (2 PS + 9 PON1)](#4-phân-tích-mô-hình--1-ste-có-11-tín-hiệu-2-ps--9-pon1)
- [5. Spare CH — có phải kênh module không? (để ngoài mẫu số?)](#5-spare-ch--có-phải-kênh-module-không-để-ngoài-mẫu-số)
- [6. Tái lập phép đo](#6-tái-lập-phép-đo-1)
- [7. Câu hỏi còn lại cho chủ sản phẩm](#7-câu-hỏi-còn-lại-cho-chủ-sản-phẩm)
- [0. File v2 và cấu trúc (kiểm chứng độc lập từ file)](#0-file-v2-và-cấu-trúc-kiểm-chứng-độc-lập-từ-file)
- [1. Import — `vcs import-io`](#1-import--vcs-import-io-2)
  - [1a. Preview KHÔNG profile: exit 0, header đúng, mapping SAI (F5 tái diễn trên v2)](#1a-preview-không-profile-exit-0-header-đúng-mapping-sai-f5-tái-diễn-trên-v2)
  - [1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)](#1b-import-có-profile-pass-workaround-theo-đúng-cơ-chế-cli-2)
  - [1c. Validate + diff (`--report --json`): 0 lỗi / 199 cảnh báo](#1c-validate--diff---report---json-0-lỗi--199-cảnh-báo)
  - [1d. Commit vào project scratch (`--commit`): OK](#1d-commit-vào-project-scratch---commit-ok-2)
- [2. Suggest baseline — `vcs suggest` (quy ước mặc định `cement-default`, dry-run)](#2-suggest-baseline--vcs-suggest-quy-ước-mặc-định-cement-default-dry-run-1)
- [3. Hiệu chỉnh naming.yaml — chỉ từ dữ liệu file v2](#3-hiệu-chỉnh-namingyaml--chỉ-từ-dữ-liệu-file-v2)
- [4. Phân tích mô hình — 1 STE có 11 tín hiệu (2 PS + 9 PON1), từ file v2](#4-phân-tích-mô-hình--1-ste-có-11-tín-hiệu-2-ps--9-pon1-từ-file-v2)
- [5. Đánh giá §14 #4 trên file v2 (chưa kết luận PASS/FAIL — cần chủ sản phẩm xác nhận)](#5-đánh-giá-14-4-trên-file-v2-chưa-kết-luận-passfail--cần-chủ-sản-phẩm-xác-nhận)
- [6. Tái lập phép đo](#6-tái-lập-phép-đo-2)
- [7. Câu hỏi mới cho chủ sản phẩm (chỉ dựa trên file v2)](#7-câu-hỏi-mới-cho-chủ-sản-phẩm-chỉ-dựa-trên-file-v2)
- [Trả lời của chủ sản phẩm (2026-11-30 13:24 +07) — 5/5 câu](#trả-lời-của-chủ-sản-phẩm-2026-11-30-1324-07--55-câu)

> Đo ngày 2026-11-30, nhánh `m2/g2-x003-measure` (base `origin/develop` `6ae8775`, PR #43).
> File test PLC do chủ sản phẩm gửi 2026-11-30 ~10:06 +07 — KHÔNG phải dự án thật, không có thông tin khách hàng/dự án thật, không cần ẩn danh thêm.
> **Chưa kết luận PASS/FAIL §14 #4** — chỉ đưa số. `docs/acceptance/M2.md` #4 vẫn UNVERIFIED, OQ-380 vẫn MỞ. Ký M2 vẫn chờ sau khi đo + xác nhận ground truth (quyết 2026-11-30 10:05: đo rồi ký sau).

## 0. File và phương pháp

| Mục | Giá trị |
| --- | ------- |
| File | `fixtures-real/PLCTags_DI_DO.xlsx` (gitignored, KHÔNG commit) |
| Kích thước / sha256 | 26 764 byte / `32ed6afbbd8626bcdcf12e0c27575dea3ead2a0e3b67e357a04dfeba2b034069` |
| Sheet | `PLC Tags` — 377 dòng (1 header + 376 dữ liệu) |
| Tín hiệu | **376** — 80 DI + 296 DQ, toàn Bool, 0 trùng tên/địa chỉ |
| Header (dòng 1) | `Name \| Path \| Data Type \| Logical Address \| Comment / Equipment \| Hmi Visible \| Hmi Accessible \| Hmi Writeable \| Typeobject ID \| Version ID` |
| Tên | Dạng `DI_4G1ND01…` / `DQ_4G1ND01…`; `Path` = `IQ\DI` / `IQ\DQ`; `Logical Address` = `%I0.0` / `%Q3.0` |
| Comment | Chỉ 80 dòng DI có comment; 296 dòng DQ KHÔNG có comment |
| Project đo | Bản sao `apps/web/e2e/fixtures/empty-project` ở `/tmp/x003-project` (scratch, không commit) + file xlsx copy vào đó để `--commit` tìm được `vcs.project.yaml` |
| Naming | Mặc định `cement-default` (scratch project không có `plant/naming.yaml` — CLI báo rõ) |

## 1. Import — `vcs import-io`

### 1a. Preview KHÔNG profile: FAIL (phát hiện F1)

```
$ vcs import-io fixtures-real/PLCTags_DI_DO.xlsx
EXIT=2
vcs import-io: không tìm thấy dòng header (cần ≥ 3 khớp synonym) — chỉnh headerRow trong profile (--profile) rồi chạy lại
```

**F1 — Auto-detect header KHÔNG nhận header export TIA Portal tag table: 0/3 khớp.**
Chuẩn hóa tên cột (`normalizeColumnName`: lowercase + bỏ mọi ký tự không phải `[a-z0-9]`) rồi đối chiếu từ điển synonym M2 §8.3:

| Header trong file | Chuẩn hóa | Khớp synonym? |
| --- | --- | --- |
| `Name` | `name` | KHÔNG (`tag` chỉ có tag/tagname/tagno/signal/… — không có `name`) |
| `Path` | `path` | KHÔNG |
| `Data Type` | `datatype` | KHÔNG (`signalType` chỉ có type/signaltype/iotype/io/… — không có `datatype`) |
| `Logical Address` | `logicaladdress` | KHÔNG (`address` chỉ có address/addr/plcaddress/adresse/diachi/absoluteaddress — không có `logicaladdress`) |
| `Comment / Equipment` | `commentequipment` | KHÔNG |
| `Hmi Visible / Accessible / Writeable`, `Typeobject ID`, `Version ID` | — | KHÔNG |

Header detection (`packages/importers/src/io-list/header-detect.ts`) chỉ đếm khớp synonym, KHÔNG dùng content sniffing (sniff địa chỉ/kind chỉ chạy ở bước gợi ý mapping SAU khi đã có header). Kết quả: file export TIA chuẩn — đúng định dạng mà M2 §8.3 nói "header auto-detected" — lại không import được nếu không có profile tay. Đây là khoảng trống spec–implementation (M2 §8.3 nói synonym + content sniffing, nhưng sniffing không tham gia dò header). Cần SCR/OQ — parent quyết.

### 1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)

Dùng `--profile` (cơ chế có sẵn của CLI, spec M2 §4.4/§8.3 — KHÔNG sửa code importer).
Profile `fixtures-real/tia-plc-tags.profile.yaml` (gitignored cùng file xlsx; toàn văn ở §6 để tái lập):

- Mapping: `tag ← Name`, `signalType ← Path`, `address ← Logical Address`, `description ← Comment / Equipment`; `headerRow: 1`, `firstDataRow: 2`, `sheet: PLC Tags`.
- Transform bắt buộc (**phát hiện F2**): `signalType` map `IQ\DI → DI`, `IQ\DQ → DO` — vì `parseSignalType` (`packages/importers/src/io-list/normalize.ts`) chỉ nhận `DI/DO/AI/AO/DE/DA/AE/AA` trần, không hiểu giá trị `Path` kiểu TIA (`IQ\DI`/`IQ\DQ` → null → thiếu signalType). 376/376 dòng đều qua transform này.

```
$ vcs import-io fixtures-real/PLCTags_DI_DO.xlsx --profile fixtures-real/tia-plc-tags.profile.yaml
EXIT=0 — Lưới: 377 dòng · Header: dòng 1 · Dữ liệu từ dòng 2 · Bản ghi: 376
Mapping (4 field): tag <- Name, signalType <- Path, address <- Logical Address, description <- Comment / Equipment [high, profile]
Thay đổi do transform (376): signalType "IQ\DI" → "DI" (map) / "IQ\DQ" → "DO" (map)
```

### 1c. Validate + diff (`--report --json`): SẠCH

```
$ vcs import-io /tmp/x003-project/PLCTags_DI_DO.xlsx --profile ... --report --json
EXIT=0
Validate: 376 bản ghi · 0 lỗi · 0 cảnh báo · 0 info · 0 kind suy ra · 0 dòng bỏ qua
Diff (baseline rỗng): +376 thêm · -0 xóa · 0 đổi · 0 không đổi · 0 bỏ qua (manual) · 0 đề xuất đổi tên
Diagnostics: (0)
```

### 1d. Commit vào project scratch (`--commit`): OK

```
EXIT=0 — Đã commit: tags/tags.yaml, io/io-list.normalized.csv, io/import-profile.yaml (+ reports/import-*.json/html)
tags.yaml: 376 tag (vd DI_4G1ND01XCC01_CVON1, type Bool, area I, address "%I0.0", controller PLC1, kind DI)
```

## 2. Suggest — `vcs suggest` (quy ước mặc định `cement-default`)

```
$ vcs suggest /tmp/x003-project --json
EXIT=0
suggest: 376 tags → 30 thiết bị (0 confident, 0 review, 30 unmatched), 1 tag gán
```

| Chỉ số | Số |
| --- | --- |
| Tổng tín hiệu | 376 |
| Thiết bị suy ra (nhóm LCP) | 30 — **0 confident, 0 review, 30 unmatched** |
| Tín hiệu gán được role | **1 / 376 (0,27%)** |
| Tín hiệu chưa gán | 375 (367 × `no role ≥ 0.4`; 8 × `role closedLs taken by …`) |

### 2a. 30 nhóm engine suy ra (kiểm chứng bằng `groupSignals` thật)

Nhóm LCP gom theo first token `DI`/`DQ` rồi cắt ở separator cuối — KHÔNG theo cấu trúc tên thật:

| Nhóm (equipmentId) | Số tag | Model engine chọn | Conf | Status | Gán |
| --- | --- | --- | --- | --- | --- |
| `DI` | 48 | silo_bin | 0,05 | unmatched | 0 |
| `DI_4G1ND01XCC01` | 7 | silo_bin | 0,05 | unmatched | 0 |
| `DI_4G1ND01XCC01K9101` | 9 | valve_onoff | 0,12 | unmatched | 1 (xem 2b) |
| `DI_4G1ND01XCC01K9105` | 16 | silo_bin | 0,05 | unmatched | 0 |
| `DQ` | 246 | silo_bin | 0,05 | unmatched | 0 |
| `DQ_4G1ND01XCC01K9202` … `K9274` (25 nhóm) | 2 mỗi nhóm | silo_bin | 0,10 | unmatched | 0 |

- Nhóm `DI` = toàn bộ 48 tag `STE01P01_PS` … `STE24P02_PS` (LCP `DI_4G1ND01STE01P0` cắt ở separator cuối chỉ còn `DI`).
- Nhóm `DQ` = toàn bộ 240 tag `STE01Y01_PON1` … `STE24Y10_PON1` + 6 tag `PRV01Y01` … `PRV01Y06_PON1`.
- Model `silo_bin`/`valve_onoff` ở đây là tie-break trong số các model điểm ≈ 0 (không prefix bonus nào khớp: tiền tố `STE`/`PRV`/`XCC`/`K` không có trong `equipmentCodeToModel`; `ST` → analog_sensor cũng không thắng vì coverage = 0).

### 2b. Tag gán duy nhất — FALSE POSITIVE

`DI_4G1ND01XCC01K9101_CH08 → closedLs` (valve_onoff), score đúng 0,40 = 0,2 (desc keyword `closed` trong comment *"Compressed air pipe offshoretable - Pipe closed"*) + 0,2 (kind DI khớp). Đây KHÔNG phải van — chỉ là công tắc "pipe closed" của đường khí nén, và 8 tag còn lại trong nhóm bị chặn vì `role closedLs taken by …`.

**Phát hiện F3 — desc keyword chung chung (`closed`) gây gán sai:** từ khóa mô tả của role `closedLs` khớp cả khi thiết bị không phải van. Số gán ĐÚNG thực tế ở baseline này là **0/376**, không phải 1/376.

### 2c. Vì sao baseline thấp đến vậy (nguyên nhân gốc, đã kiểm chứng)

1. `tagPattern` mặc định (`^(?<area>[A-Z]{2}\d{2})[_-](?<eqcode>[A-Z]{1,4}\d{2,3})[_-](?<role>[A-Z0-9_]+)$`) không parse được tên nào trong file (tên bắt đầu `DI_`/`DQ_` + mã khu vực `4G1ND01` chứa số ở giữa) → mọi tag rơi về fallback LCP → nhóm sai (mục 2a).
2. Không hậu tố nào trong file (`PS`, `PON1`, `CVON1…7`, `CH00…16`) nằm trong synonym của bất kỳ role nào trong 9 model; `equipmentCodeToModel` cũng không có tiền tố `STE`/`PRV`/`XCC`/`K`.
3. 296 dòng DQ không có comment nên không có điểm desc nào; 80 dòng DI có comment nhưng từ khóa desc của các model không chứa `pressure`, `voltage`, `shockblower`, `spare`, `pipe`, `control voltage`.

## 3. Cấu trúc thật của file (phân tích tên — chưa phải ground truth)

Tên đều khớp `^(DI|DQ)_4G1ND01<phần giữa>_<hậu tố>$`. Gom theo phần giữa:

| Nhóm cấu trúc (tên) | Số tag | Kind | Hậu tố | Comment (DI) |
| --- | --- | --- | --- | --- |
| `STE01` … `STE24` (24 nhóm) | 12 mỗi nhóm | 2 DI + 10 DQ | `P01_PS`, `P02_PS`, `Y01_PON1` … `Y10_PON1` | `Shockblower N - Operating pressure reached` (PS); DQ không comment |
| `PRV01` | 6 | 6 DQ | `Y01_PON1` … `Y06_PON1` | — (DQ, không comment) |
| `XCC01` | 7 | 7 DI | `CVON1` … `CVON7` | `Control voltage XCC01 … not disturbed` |
| `XCC01K9101` | 9 | 9 DI | `CH08` … `CH16` | `Compressed air pipe N - Pipe closed` |
| `XCC01K9105` | 16 | 16 DI | `CH00` … `CH15` | `Spare` (6) / `Shockblower N …` (10) |
| `XCC01K9202` … `K9274` (25 nhóm) | 2 mỗi nhóm | 2 DQ | `CH02`, `CH03` | — (DQ, không comment) |
| **Tổng** | **376** | 80 DI + 296 DQ | | |

**Phát hiện F4 — Comment KHÔNG khớp tên (không dùng làm ground truth):** 74/80 dòng DI có mã trong comment không xuất hiện trong tên tag (vd tên `DI_4G1ND01STE13P01_PS` nhưng comment `PRV01P17_PS`; tên `DI_4G1ND01XCC01K9101_CH08` nhưng comment `PP03G10_GSL`). Comment đếm 55 dòng "Shockblower N" (50 số + 5 biến thể offshore table) nhưng chỉ có 48 tag PS; 3 tag PS lại mang comment `Spare`. Tên và comment đến từ hai danh sách khác nhau — chỉ dùng comment làm mô tả tiếng Anh, không dùng mã trong comment làm mã thiết bị.

## 4. Vì sao CHƯA hiệu chỉnh naming.yaml (bước 7 của §34 — bị chặn)

§34 cho hiệu chỉnh `naming.yaml`/synonym/descKeywords (chỉ đổi dữ liệu, không đổi thuật toán) khi < 90% — nhưng hiệu chỉnh đó phải dựa trên quy ước đặt tên của dự án, mà file này không kèm theo (X-003 đã hỏi `naming.yaml` hoặc mô tả quy ước; chủ sản phẩm mới chỉ gửi file xlsx). Tự viết mapping lúc này sẽ là bịa ngữ nghĩa nhà máy:

- Mỗi nhóm `STE01…24` có 12 tín hiệu (2 DI + 10 DQ) — **không model nào trong 9 model có hình đó** (motor_dol 6 role, valve_onoff 5 role, switch_di 1 role…). Gán `STE → motor_dol` + `PON1 → runCmd` chỉ để cho ra số đẹp là tự định nghĩa "đúng" rồi đo theo định nghĩa của mình — số đó không chứng minh được gì.
- 296 DQ không có comment — không có căn cứ nào để gán role cho `PON1` ngoài tên.
- Các kênh `K9101/K9105/K92xx` có thể chỉ là kênh module I/O (không phải thiết bị) — nếu đúng thì chúng phải ở ngoài mẫu số, nhưng đó cũng là quyết định của chủ sản phẩm, không phải của AI.

Vì vậy bước này DỪNG ở baseline + bảng này. Khi chủ sản phẩm trả lời mục 5, AI viết `naming.yaml` theo đúng quy ước đó rồi đo lại và ghi số trước/sau.

## 5. Câu hỏi cho chủ sản phẩm (cần trả lời trước khi hiệu chỉnh + đo lại)

1. **STE01…STE24 là thiết bị gì?** Mỗi STE có 2 DI `P01_PS`/`P02_PS` + 10 DQ `Y01…Y10_PON1`. Có phải mỗi STE là 1 thiết bị (vd 1 shockblower với 2 công tắc áp suất + 10 đầu ra)? Model nào trong 9 model (hay cần model mới)? `PS` = pressure switch? `PON1` = gì (power on?)?
2. **PRV01Y01…Y06 là gì?** 6 DQ `PON1` — có phải 6 van/đầu ra của cùng hệ shockblower? Thuộc về thiết bị nào?
3. **XCC01_CVON1…7 là gì?** 7 DI giám sát điện áp điều khiển — có phải 1 tủ điện? Có gán model nào không, hay để ngoài (không phải thiết bị)?
4. **K9101/K9105 (DI) và K9202…K9274 (DQ) có phải thiết bị không?** Hay chỉ là kênh module I/O (K9101/K9105 = module DI, K92xx = module DQ) và nên để UNMATCHED? Comment K9101 nói "pipe closed", K9105 nói "Spare" — bên nào đúng?
5. **DQ không có comment** — có mô tả nào khác cho 246 đầu ra `PON1` không (vd danh sách thiết bị, bản vẽ)? Nếu không, ground truth cho DQ lấy từ đâu?
6. **Có file `naming.yaml` hoặc mô tả quy ước đặt tên của dự án này không?** (M2 §16 mục 1 đã hỏi — đây chính là thứ còn thiếu để hiệu chỉnh.)

## 6. Tái lập phép đo

```yaml
# fixtures-real/tia-plc-tags.profile.yaml (gitignored, toàn văn)
name: tia-plc-tags
format: xlsx
file: PLCTags_DI_DO.xlsx
sheet: PLC Tags
headerRow: 1
firstDataRow: 2
mapping:
  tag: Name
  signalType: Path
  address: Logical Address
  description: Comment / Equipment
transforms:
  - field: signalType
    op: map
    table:
      'IQ\DI': DI
      'IQ\DQ': DO
headers:
  - Name
  - Path
  - Data Type
  - Logical Address
  - Comment / Equipment
  - Hmi Visible
  - Hmi Accessible
  - Hmi Writeable
  - Typeobject ID
  - Version ID
```

```bash
# 1. Nhánh + file
git fetch origin                                  # origin/develop = 6ae8775
git checkout -b m2/g2-x003-measure origin/develop
cp ~/workspace/user/files/PLCTags_DI_DO.xlsx fixtures-real/PLCTags_DI_DO.xlsx
# git check-ignore fixtures-real/PLCTags_DI_DO.xlsx -> .gitignore:7:fixtures-real/
# git status không hiện file xlsx (đã ignore) — sha256 khớp file gốc

# 2. Project scratch (không commit)
cp -r apps/web/e2e/fixtures/empty-project /tmp/x003-project
cp fixtures-real/PLCTags_DI_DO.xlsx /tmp/x003-project/

# 3. Import (preview không profile -> exit 2; có profile -> exit 0; report -> 0 lỗi; commit -> exit 0)
npx -y pnpm@10.15.0 vcs import-io fixtures-real/PLCTags_DI_DO.xlsx
npx -y pnpm@10.15.0 vcs import-io fixtures-real/PLCTags_DI_DO.xlsx --profile fixtures-real/tia-plc-tags.profile.yaml
npx -y pnpm@10.15.0 vcs import-io /tmp/x003-project/PLCTags_DI_DO.xlsx --profile fixtures-real/tia-plc-tags.profile.yaml --report --json
npx -y pnpm@10.15.0 vcs import-io /tmp/x003-project/PLCTags_DI_DO.xlsx --profile fixtures-real/tia-plc-tags.profile.yaml --commit

# 4. Suggest (dry-run, không --accept-confident, không ghi file)
npx -y pnpm@10.15.0 vcs suggest /tmp/x003-project --json
```

Log thô: `/tmp/x003-import-preview.txt`, `/tmp/x003-import-profile-preview.txt`, `/tmp/x003-import-report-clean.json`, `/tmp/x003-import-commit.txt`, `/tmp/x003-suggest-clean.json`, `/tmp/x003-groups.txt` (log tạm trên VM, không commit).

---

# Vòng 2 — file signal_list.xlsx (form COMOS/PLANUS, air blaster prepolSC)

> Đo ngày 2026-11-30, nhánh `m2/g2-x003-measure` (tiếp tục, không cắt nhánh mới).
> File do chủ sản phẩm gửi 2026-11-30 11:01 +07, ghi chú: "PLC điều khiển air blaster cho hệ prepolSC", "form import tiêu chuẩn".
> **Chưa kết luận PASS/FAIL §14 #4** — chỉ đưa số. `docs/acceptance/M2.md` #4 vẫn UNVERIFIED, OQ-380 vẫn MỞ.
> Kết quả chính: baseline 36/261 (13,8%); sau hiệu chỉnh naming.yaml từ chính dữ liệu file: **199/261 (76,2%) — và 199/199 (100%) nếu chỉ tính 199 tín hiệu có Function** (62 Spare không Function, xem §5: mẫu số là câu hỏi cho chủ sản phẩm).

## 0. File và quan hệ với file vòng 1

| Mục | Giá trị |
| --- | --- |
| File | `fixtures-real/signal_list.xlsx` (gitignored, KHÔNG commit) |
| Kích thước / sha256 | 51 612 byte / `7935247df1303c19b767c8caf998478f1ffbb29d2577cc2065c90a3aca214803` |
| Sheet | `Query` — 263 dòng (dòng 1 là nhãn cột `F3`…`F33`, không phải header; dòng 2 header thật; 261 dữ liệu) |
| Tín hiệu | **261** — DO 201 + DI 60, toàn `Signal type` = `Hardware`; 0 trùng tên/địa chỉ, 0 thiếu địa chỉ |
| Header (dòng 2) | `Signal Owner label acc. PLANUS \| Customer code \| Signal labeling (POLCID) \| Signal description \| Signal name \| Customer signal name \| System of installation \| Measuring data processing System \| Card \| Channel \| IO-Field \| Rack \| address \| Signal level \| Signal data \| Signal type \| Function \| Controller range min/max/unit \| Measuring range adjusted min/max/unit \| Alarm HH/H/L/LL \| Type of bus \| Bus line \| Bus address \| Group \| Sec` |
| Tag (POLCID) | Dạng `4G1ND01STE01P01_PS` — **không** có tiền tố `DI_`/`DQ_` như file vòng 1 |
| Mô tả | Chỉ 3 giá trị: `Air-blast conveying system / Valve ON/OFF` ×163, `… / Spare` ×62, `… / Pressure switch` ×36 |
| Cấu trúc | STE01…18 × 11 tín hiệu (2 DI `PS` + 9 DO `PON1`), PRV01 × 1 (`Y01_PON1`, DO), Spare × 62 (`CH00`…`CH15`, không `Function`) |
| Project đo | Bản sao `apps/web/e2e/fixtures/empty-project` ở `/tmp/x003b-project` (scratch, không commit) + file xlsx copy vào đó để `--commit` tìm được `vcs.project.yaml` |

**Quan hệ tập con với file vòng 1 (đã kiểm chứng bằng so set sau khi strip tiền tố `DI_`/`DQ_`):**
- Mọi tag vòng 2 đều có trong vòng 1: `mới − cũ = ∅` (261/261), giao nhau = 261.
- Vòng 2 thiếu 115 tag so với vòng 1: STE19…24 toàn bộ (6 × 12 = 72), `Y10` của STE01…18 (18), PRV01 `Y02`…`Y06` (5), XCC01 `CVON1`…`CVON7` (7), K9101 `CH16` (1), 6 nhóm K92xx (`K9259/K9262/K9265/K9268/K9271/K9274`) × 2 (12). Tổng 72+18+5+7+1+12 = 115. Vòng 2 không thêm tag mới nào.

**Chi tiết mới so với vòng 1 (căn cứ để hiệu chỉnh vòng 2):**
- Cột `Function` dạng `4G1.ND01.STE01.P01` — cho thiết bị (STE01) + sub-device (P01/Y01) một cách tường minh.
- Cột `Signal description` có ngữ nghĩa role (`Valve ON/OFF` / `Pressure switch` / `Spare`).
- Dòng `PS` có range: `Measuring range adjusted 3000–3300 mbar`, `Alarm H = 3000`, `Controller range unit = mbar` — công tắc áp suất có ngưỡng.
- Dòng Spare có `Card` (`K9105` ×16, `K9101` ×8, `K9202`…`K9256` ×2 mỗi nhóm) + `Measuring data processing System` = `4G1.ND01.XCC01` (cả 62 dòng); `Rack`/`IO-Field`/`Bus`/`Group`/`Sec` trống toàn file; `Customer signal name` trống toàn file.
- Cột `Signal Owner label acc. PLANUS` dạng `4G1.ND01.STE01.P01-B7001` / `…Y01-M6101` / `4G1.ND01.XCC01-K9256` (không dùng để import).
- `Signal level`: `24 VDC` ×223 (toàn bộ 199 tín hiệu có Function + 24 Spare DI), `230 VAC` ×38 (38 Spare DO trên card K92xx).

## 1. Import — `vcs import-io`

### 1a. Preview KHÔNG profile: exit 0 nhưng mapping SAI (phát hiện F5)

```
$ vcs import-io fixtures-real/signal_list.xlsx
EXIT=0
File: fixtures-real/signal_list.xlsx (XLSX, sheet "Query", 1 sheet)
Lưới: 262 dòng · Header: dòng 2 · Dữ liệu từ dòng 3 · Bản ghi: 261
Mapping (5 field):
  tag        <- Signal name [high, suggest] tên cột "Signal name" khớp synonym "signalname" của tag
  channel    <- Channel [high, suggest]
  rack       <- Rack [high, suggest]
  address    <- address [high, suggest]
  signalType <- Signal type [high, suggest] tên cột "Signal type" khớp synonym "signaltype" của signalType
Preview (50/261 bản ghi):
  #1 tag=PON1 channel=(trống) rack=(trống) address=%Q1.0 signalType=Hardware
  #2 tag=PS channel=(trống) rack=(trống) address=%I2.0 signalType=Hardware
```

**F5 — Form chuẩn COMOS/PLANUS được dò header (5 khớp synonym, dòng 2) nhưng mapping gợi ý SAI 2 cột:**
- `tag ← "Signal name"` — cột này chỉ chứa hậu tố (`PON1` ×163, `PS` ×36, `CHxx` ×62), không phải tag. Cột tag thật là `Signal labeling (POLCID)` (`signallabelingpolcid` không có trong từ điển tag §8.3).
- `signalType ← "Signal type"` — cột này toàn giá trị `Hardware` (×261, không phải kind). Kind thật nằm ở cột `Signal data` (`DI`/`DO`); `signaldata` không có trong từ điển signalType.
- `address ← address` đúng; `channel`/`rack` đúng tên cột nhưng rỗng ở 199 dòng có Function (chỉ Spare mới có `Channel`).
- Validate (`--report --json`, exit 0): **243 × IO-E001** (tag trùng: 261 bản ghi − 18 tag distinct `PON1/PS/CH00…CH15`); diff +261 (toàn tag hậu tố trùng nhau). Preview exit 0 và **không cảnh báo gì** — sai im lặng ở preview, chỉ validate mới bắt được (khác vòng 1: vòng 1 lỗi ồn ào exit 2 ngay ở dò header).
- Cần SCR/OQ — parent quyết (mở rộng OQ-401 hay OQ mới: synonym `signalname`/`signaltype` khớp nhầm cột ở form COMOS; content sniffing không sửa được mapping tag).

### 1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)

Dùng `--profile` (cơ chế có sẵn của CLI, spec M2 §4.4/§8.3 — KHÔNG sửa code importer).
Profile `fixtures-real/signal-list.profile.yaml` (gitignored cùng file xlsx; toàn văn ở §6):

- Mapping: `tag ← Signal labeling (POLCID)`, `signalType ← Signal data`, `address ← address`, `description ← Signal description`, `equipment ← Function`; `headerRow: 2`, `firstDataRow: 3`, `sheet: Query`.
- Không cần transform: `Signal data` đã là `DI`/`DO` (`parseSignalType` nhận thẳng).

```
$ vcs import-io fixtures-real/signal_list.xlsx --profile fixtures-real/signal-list.profile.yaml
EXIT=0 — Lưới: 262 dòng · Header: dòng 2 · Dữ liệu từ dòng 3 · Bản ghi: 261
Mapping (5 field): tag <- Signal labeling (POLCID), signalType <- Signal data,
  address <- address, description <- Signal description, equipment <- Function [high, profile]
Thay đổi do transform (0):
```

### 1c. Validate + diff (`--report --json`): 0 lỗi / 261 cảnh báo

```
$ vcs import-io /tmp/x003b-project/signal_list.xlsx --profile ... --report --json
EXIT=0
Validate: 261 bản ghi · 0 lỗi · 261 cảnh báo · 0 info · 0 kind suy ra · 0 dòng bỏ qua
Diff (baseline rỗng): +261 thêm · -0 xóa · 0 đổi · 0 không đổi · 0 bỏ qua (manual) · 0 đề xuất đổi tên
Diagnostics: 261 × IO-W002 (xem F6)
```

**F6 — Mọi tag bị đổi tên do bắt đầu bằng chữ số (`IO-W002` ×261):** `normalizeTagName` (§8.6) yêu cầu tag bắt đầu `[A-Za-z_]`; mọi tag form COMOS bắt đầu bằng `4` (`4G1ND01…`) nên bị thêm `_` đầu → `_4G1ND01STE01P01_PS` trong `tags.yaml`. Chỉ đổi tên, không mất thông tin (0 lỗi, địa chỉ 261/261 đúng — §11.3 (c) đạt); nhưng form mà chủ sản phẩm gọi là "chuẩn" lại sinh 261 cảnh báo trên một import sạch, và mọi `tagPattern` cho suggest phải tính `_` đầu này. Cần SCR/OQ — parent quyết (quy tắc tag §8.6 vs quy ước đặt tên COMOS bắt đầu bằng số).

### 1d. Commit vào project scratch (`--commit`): OK

```
EXIT=0 — Đã commit: tags/tags.yaml, io/io-list.normalized.csv, io/import-profile.yaml (+ reports)
tags.yaml: 261 tag (vd _4G1ND01STE01P01_PS, type Bool, area I, address "%I2.0",
  kind DI, description "Air-blast conveying system / Pressure switch",
  equipment "4G1.ND01.STE01.P01", provenance import)
Validate: 261 bản ghi · 0 lỗi · 261 cảnh báo (IO-W002) · 0 info
Diff: +261 thêm · -0 xóa · 0 đổi · 0 không đổi
```

## 2. Suggest baseline — `vcs suggest` (quy ước mặc định `cement-default`, dry-run)

```
$ vcs suggest /tmp/x003b-project --json
EXIT=0
suggest: 261 tags → 220 thiết bị (0 confident, 36 review, 184 unmatched), 36 tag gán
```

| Chỉ số | Số |
| --- | --- |
| Tổng tín hiệu | 261 |
| Thiết bị suy ra (nhóm) | 220 — **0 confident, 36 review, 184 unmatched** |
| Tín hiệu gán được role | **36 / 261 (13,8%)** — 36/199 tín hiệu có Function (18,1%) |
| Tín hiệu chưa gán | 225 × `no role ≥ 0.4` |

- 36 tag gán: toàn bộ 36 `PS` → `switch_di` role `di` @0,40 (`description keyword switch` + `kind DI matches`), nhóm review, confidence nhóm 0,55. **Gán ĐÚNG vai trò** (pressure switch → switch_di) — file tự cho căn cứ (mô tả `Pressure switch`), không cần hiệu chỉnh.
- 163 `PON1`: 0 gán. Mỗi nhóm 1 tín hiệu DO (cột `Function` tách riêng từng `Y01`…`Y09`) rơi về model `silo_bin` (unmatched, confidence nhóm 0,15). Nguyên nhân (đã kiểm chứng bằng code `scoreModel`): `silo_bin` không có role bắt buộc nào nên coverage = 1 miễn phí (0,4×1 − 0,1 thừa = 0,3), thắng `valve_onoff` (0,133: `openCmd` 0,4 nhờ desc keyword `valve` + kind DO, coverage 1/3). Đây là hành vi engine (công thức coverage OQ-366), không phải lỗi dữ liệu.
- 62 Spare: 21 nhóm LCP (`_4G1ND01XCC01K9101`, `K9105`, `K9202`…`K9256`), model `silo_bin`, 0 gán.
- Nhóm = 199 cột `Function` (mỗi Function 1 tín hiệu) + 21 nhóm LCP Spare. Nhóm equipment-column có `equipmentId` dạng `4G1.ND01.STE01.P01` (giữ nguyên dấu `.`).

## 3. Hiệu chỉnh naming.yaml — từ chính dữ liệu file

Nguyên tắc (khác vòng 1 — vòng 2 file TỰ cho căn cứ nên được hiệu chỉnh): chỉ map cái nào file chứng minh được — `Function` = thiết bị + sub-device; `Signal description` = ngữ nghĩa role (`Valve ON/OFF` / `Pressure switch` / `Spare`); `Signal name` = hậu tố; `Signal data` = kind. Không map `PS` vào limit switch của van (sai ngữ nghĩa: công tắc áp suất không phải `closedLs`/`openLs`).

| Biến thể | Thay đổi so với mặc định | Nhóm | Gán | % /261 | % /199 | Confident | Review | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (mặc định) | — | 220 | 36 | 13,8% | 18,1% | 0 | 36 | 184 |
| V0 (control) | Chỉ pattern (khớp 261/261), không mapping/override | 220 | 36 | 13,8% | 18,1% | 0 | 36 | 184 |
| **V1** | `STE/PRV → valve_onoff`, `PON1 → openCmd` | 220 | **199** | **76,2%** | **100%** | 0 | 199 | 21 |
| **V2b** (phương án b) | Tách P/Y thành eqcode riêng; `P → switch_di`, `Y → valve_onoff`; `PS → di`, `PON1 → openCmd` | 220 | **199** | **76,2%** | **100%** | 36 | 163 | 21 |
| V3 (mirror V1) | `STE/PRV → switch_di`, `PS → di` | 220 | 36 | 13,8% | 18,1% | 36 | 163 | 21 |

Chi tiết từng biến thể (đều `vcs suggest … --json`, dry-run, exit 0):
- **V0 — control:** pattern `^_?(?<area>4G1ND01)(?<eqcode>[A-Z]+[0-9]+[A-Z0-9]*)_(?<role>[A-Z0-9_]+)$` (khớp 261/261 tag đã chuẩn hóa, có `_` đầu) + map rỗng. Kết quả **giống hệt baseline** (36 gán, cùng nhóm review) — chứng minh pattern một mình không thêm gì; mọi cải thiện ở V1/V2b đến từ mapping/override.
- **V1:** `equipmentCodeToModel: STE → valve_onoff, PRV → valve_onoff`; `roleOverrides: PON1 → openCmd` (căn cứ: mô tả `Valve ON/OFF` + kind DO — `PON1` là lệnh điều khiển van; xem câu hỏi 3 ở §7 về `PON1` = mở van hay chỉ cấp nguồn). Kết quả: 163 `PON1 → openCmd` @1,0 (nhóm `valve_onoff`, review, confidence nhóm 0,517, thiếu `openLs`/`closedLs` — nhóm van 1 tín hiệu không bao giờ đạt confident vì phạt −0,15 × 2 role bắt buộc thiếu); 36 `PS → di` @0,4 (`switch_di` thắng `valve_onoff` nhờ desc keyword `switch` dù `STE` được prefix bonus cho van, review 0,55). 0 tag `CH` nào gán. 62 Spare chưa gán (`no role ≥ 0.4`), 21 nhóm Spare unmatched, model `silo_bin`.
- **V2b — phương án (b):** pattern `^_?(?<area>4G1ND01[A-Z]+[0-9]+)(?<eqcode>[A-Z][0-9]+)_(?<role>[A-Z0-9_]+)$` (khớp 261/261) — `area` nuốt cả mã thiết bị (`4G1ND01STE01`), `eqcode` chỉ còn `P01`/`Y01`/`K9101`; `P → switch_di`, `Y → valve_onoff`; `PS → di`, `PON1 → openCmd`. Kết quả: cùng 199 gán như V1 (163 `openCmd` + 36 `di`), nhưng 36 nhóm `PS` thành **confident** (confidence tín hiệu 1,0, nhóm 1,0 — prefix bonus + override exact); 163 nhóm `PON1` vẫn review (0,517). **CAVEAT: pattern này dùng nhóm `area` chứa cả mã thiết bị để tách P/Y — đo thử được, không phải quy ước sạch để dùng lâu dài** (area lẽ ra chỉ là `4G1ND01`).
- **V3 — mirror:** `STE/PRV → switch_di`, `PS → di`. Kết quả: chỉ 36 gán (`PS → di` @1,0, confident); 163 nhóm `PON1` 0 gán nhưng ở status **review** (confidence nhóm 0,05, 0 tín hiệu) do tie model (`switch_di` 0,4 nhờ prefix bonus vs `silo_bin` 0,3, chênh đúng 0,1 → ép review theo OQ-367). **Bằng chứng: status `review` ≠ `đã gán`** — V3 có 163 review nhưng chỉ 36 tag gán. Chỉ đếm tag gán mới đúng §11.3 (a).

Vị trí file: biến thể đang đặt ở `/tmp/x003b-project/plant/naming.yaml` (hiện là **V3** — biến thể chạy cuối cùng); toàn văn V1 + V2b ở §6; các file biến thể gốc ở `/tmp/x003b-variants/` (log tạm, không commit). **KHÔNG commit naming.yaml hiệu chỉnh vào repo** — chưa chắc phương án (b) hay (a), chờ chủ sản phẩm chọn (§7 câu 2 + 5).

## 4. Phân tích mô hình — 1 STE có 11 tín hiệu (2 PS + 9 PON1)

Không model nào trong 9 model có hình đó (`motor_dol` 6 role, `valve_onoff` 5 role, `switch_di` 1 role…).

- **(a) 1 STE = 1 thiết bị, model mới (air-blaster / shockblower): KHÔNG đo được bằng 9 model hiện có.** Model mới cần khoảng 11 role riêng biệt (2× `PS` DI + 9× `PON1` DO) vì engine gán mỗi role tối đa 1 lần/nhóm — không thể dùng 1 role `blastCmd` cho 9 tín hiệu. Tạo model mới = quyết định tầng C (thiết kế role + params + faults + test + golden) + một phase implement riêng. **Chỉ đề xuất, KHÔNG tự tạo model** (đúng giới hạn task).
- **(b) Mỗi Y = 1 `valve_onoff` + mỗi P = 1 `switch_di`: đo được bằng dữ liệu (V1/V2b) — 199/199 tín hiệu có Function (100%), 199 thiết bị.** Căn cứ: `Function` riêng từng `Y01`…`Y09` (9 function khác nhau dưới 1 STE), mỗi Y 1 địa chỉ DO riêng, mô tả `Valve ON/OFF`. **CAVEAT lớn: file không nói 9 Y là 9 van độc lập hay 9 đầu ra của 1 cụm blaster.** Nếu là 1 cụm blaster với 9 đầu ra thì (b) là xấp xỉ mô hình — số thiết bị 199 bị phình so với thực tế 19 (18 STE + 1 PRV). Đây là câu hỏi 2 ở §7, chỉ chủ sản phẩm trả lời được.
- **(c) Phương án khác:** đã xét — giữ STE làm thiết bị với model `valve_onoff` (V1): `PS` không gán được vào van là **đúng** (PS không phải limit switch), nên (c) "1 STE = 1 van + PS đi kèm" không đo được bằng dữ liệu hiện có. Không còn phương án (c) nào khác.
- **Kết luận đo:** với 9 model hiện có, chỉ (b) đo được; (a) cần quyết định + model mới thì §14 #4 mới đo được theo đúng thực tế vật lý (nếu (a) mới là đúng).

## 5. Spare CH — có phải kênh module không? (để ngoài mẫu số?)

Bằng chứng từ chính file (7 điểm):
1. Không `Function` (62/62) — file tự nó không gán thiết bị nào cho Spare.
2. `System of installation` = `Sub PLC` (khác `DCS` / `Distributed Control System (DCS)` của 199 tín hiệu thật).
3. `Measuring data processing System` = `4G1.ND01.XCC01` (cả 62 dòng) — thuộc về tủ XCC01, không thuộc STE/PRV nào.
4. `Card` = `K9101`/`K9105`/`K92xx` (mã module I/O) + `Channel` = `CHxx` — đúng dạng liệt kê kênh dự phòng trên module.
5. `Signal name` = `CHxx` (số kênh, không phải tên chức năng như `PON1`/`PS`).
6. `Signal description` = `Spare` (ghi rõ dự phòng).
7. `Signal level`: 38 Spare DO là `230 VAC` (khác `24 VDC` của toàn bộ 199 tín hiệu thật) — kênh trên card khác.

**Kết luận: Spare = kênh dự phòng trên module I/O của tủ XCC01, không phải thiết bị → đề xuất để ngoài mẫu số.** Nhưng mẫu số chính thức của §14 #4 là quyết định của chủ sản phẩm — báo cả hai mẫu số (§11.3 (a) ≥90% tín hiệu gán đúng equipment+role; (b) ≥95% thiết bị đúng model; (c) 100% địa chỉ):

| Mẫu số | (a) Tín hiệu | (b) Thiết bị (phương án b) | (c) Địa chỉ |
| --- | --- | --- | --- |
| 261 (tính cả Spare) | **Trần tối đa 199/261 = 76,2% < 90%** — §14 #4 (a) KHÔNG THỂ đạt trên file này dù hiệu chỉnh hoàn hảo | 199/199 = 100% nếu Spare không tính là thiết bị | 261/261 = 100% ✓ |
| 199 (chỉ tín hiệu có Function) | **V1/V2b = 199/199 = 100% ≥ 90% ✓** | 199/199 = 100% ≥ 95% ✓ | 261/261 = 100% ✓ |

Lưu ý: file vòng 1 có thêm 7 tín hiệu `CVON` của XCC01 (DI giám sát điện áp tủ) — file vòng 2 không có `CVON`, nên XCC01 không còn tín hiệu nào có Function trong vòng 2.

## 6. Tái lập phép đo

```yaml
# fixtures-real/signal-list.profile.yaml (gitignored, toàn văn)
name: signal-list
format: xlsx
file: signal_list.xlsx
sheet: Query
headerRow: 2
firstDataRow: 3
mapping:
  tag: Signal labeling (POLCID)
  signalType: Signal data
  address: address
  description: Signal description
  equipment: Function
headers:
  - Signal Owner label acc. PLANUS
  - Customer code
  - Signal labeling (POLCID)
  - Signal description
  - Signal name
  - Customer signal name
  - System of installation
  - Measuring data processing System
  - Card
  - Channel
  - IO-Field
  - Rack
  - address
  - Signal level
  - Signal data
  - Signal type
  - Function
  - Controller range min.
  - Controller range max.
  - Controller range unit
  - Measuring range adjusted min.
  - Measuring range adjusted max.
  - Measuring range unit
  - Alarm HH
  - Alarm H
  - Alarm L
  - Alarm LL
  - Type of bus
  - Bus line
  - Bus address
  - Group
  - Sec
```

```yaml
# V1 — plant/naming.yaml (biến thể đề xuất chính; đặt vào /tmp/x003b-project/plant/naming.yaml)
convention: x003b-v1-valve
tagPattern: "^_?(?<area>4G1ND01)(?<eqcode>[A-Z]+[0-9]+[A-Z0-9]*)_(?<role>[A-Z0-9_]+)$"
equipmentIdTemplate: "{area}_{eqcode}"
equipmentCodeToModel:
  STE: valve_onoff
  PRV: valve_onoff
roleOverrides:
  PON1: openCmd
```

```yaml
# V2b — plant/naming.yaml (phương án (b) tách P/Y; CAVEAT area nuốt mã thiết bị — xem §3)
convention: x003b-v2b-split-py
tagPattern: "^_?(?<area>4G1ND01[A-Z]+[0-9]+)(?<eqcode>[A-Z][0-9]+)_(?<role>[A-Z0-9_]+)$"
equipmentIdTemplate: "{area}_{eqcode}"
equipmentCodeToModel:
  P: switch_di
  Y: valve_onoff
roleOverrides:
  PS: di
  PON1: openCmd
```

```yaml
# V0 — chỉ pattern, map rỗng (control): như V1 nhưng equipmentCodeToModel: {} và roleOverrides: {}
# V3 — như V1 nhưng STE/PRV -> switch_di và roleOverrides: {PS: di} (không có PON1)
```

```bash
# 1. Nhánh + file (tiếp tục nhánh vòng 1, không cắt nhánh mới)
git checkout m2/g2-x003-measure   # đã checkout, base origin/develop 6ae8775
cp ~/workspace/user/files/signal_list.xlsx fixtures-real/signal_list.xlsx
# git check-ignore fixtures-real/signal_list.xlsx -> .gitignore:7:fixtures-real/
# sha256 7935247df1303c19b767c8caf998478f1ffbb29d2577cc2065c90a3aca214803 (khớp file gốc)

# 2. Project scratch (tạo LẠI — /tmp đã bị dọn sau vòng 1)
rm -rf /tmp/x003b-project && cp -r apps/web/e2e/fixtures/empty-project /tmp/x003b-project
cp fixtures-real/signal_list.xlsx /tmp/x003b-project/

# 3. Import (không profile -> exit 0, mapping sai, 243 x IO-E001;
#    có profile -> exit 0, 261 bản ghi; report -> 0 lỗi / 261 cảnh báo; commit -> exit 0)
npx -y pnpm@10.15.0 vcs import-io fixtures-real/signal_list.xlsx
npx -y pnpm@10.15.0 vcs import-io fixtures-real/signal_list.xlsx --profile fixtures-real/signal-list.profile.yaml
npx -y pnpm@10.15.0 vcs import-io /tmp/x003b-project/signal_list.xlsx --profile fixtures-real/signal-list.profile.yaml --report --json
npx -y pnpm@10.15.0 vcs import-io /tmp/x003b-project/signal_list.xlsx --profile fixtures-real/signal-list.profile.yaml --commit

# 4. Suggest (dry-run, không --accept-confident, không ghi file)
npx -y pnpm@10.15.0 vcs suggest /tmp/x003b-project --json   # baseline: mặc định, không plant/naming.yaml
# Hiệu chỉnh: cp <biến thể>.yaml /tmp/x003b-project/plant/naming.yaml rồi chạy lại lệnh trên
#   V0 / V1 / V2b / V3 — mỗi biến thể 1 lần, exit 0
```

Log thô: `/tmp/x003b-analyze.txt`, `/tmp/x003b-sample.txt`, `/tmp/x003b-import-noprofile.txt`, `/tmp/x003b-import-noprofile-report.txt`, `/tmp/x003b-import-profile.txt`, `/tmp/x003b-import-report.txt`, `/tmp/x003b-import-commit.txt`, `/tmp/x003b-suggest-baseline.txt`, `/tmp/x003b-suggest-v0.txt`, `/tmp/x003b-suggest-v1.txt`, `/tmp/x003b-suggest-v2b.txt`, `/tmp/x003b-suggest-v3.txt`, `/tmp/x003b-summary.txt` (log tạm trên VM, không commit). Biến thể naming.yaml: `/tmp/x003b-variants/{v0,v1,v2b,v3}.yaml`.

## 7. Câu hỏi còn lại cho chủ sản phẩm

1. **Spare CH có để ngoài mẫu số §14 #4 không?** Nếu tính cả 62 Spare thì trần tối đa là 76,2% < 90% — §14 #4 (a) không thể đạt trên file này dù hiệu chỉnh hoàn hảo. (Đề xuất: để ngoài — bằng chứng §5.)
2. **9 Y của 1 STE là 9 van độc lập (phương án b) hay 9 đầu ra của 1 cụm blaster (phương án a — cần model mới)?** Quyết định này đổi hẳn cách đếm thiết bị (199 vs 19) và quyết định §14 #4 đo được hay không với 9 model hiện có.
3. **`PON1` = lệnh mở van (`openCmd`) đúng không, hay chỉ là "cấp nguồn" (power on)?** V1/V2b map `PON1 → openCmd` dựa trên mô tả `Valve ON/OFF` + kind DO. Nếu `PON1` chỉ cấp nguồn cho cụm (không phải lệnh mở từng van) thì mapping này sai và phải xét lại.
4. **PRV01 chỉ còn 1 tín hiệu `Y01` trong file này** (vòng 1 có `Y01`…`Y06`) — PRV01 là gì, và 5 tín hiệu kia ở đâu? File vòng 2 có phải bản rút gọn cho 1 cụm prepolSC (STE01…18, không STE19…24, không `Y10`, không `CVON`)?
5. **Chọn V1 hay V2b làm `naming.yaml` chính thức?** V2b cho 36 nhóm `PS` confident nhưng pattern xấu (area nuốt mã thiết bị); V1 pattern sạch hơn nhưng `PS` chỉ review 0,55. Hay chờ model mới theo phương án (a)?
6. **F5/F6 có ghi SCR/OQ không?** F5: mapping gợi ý sai cột tag/kind ở form chuẩn COMOS (`Signal name`/`Signal type` khớp synonym nhầm); F6: tag bắt đầu bằng số → `IO-W002` ×261 (quy tắc tag §8.6 vs quy ước đặt tên COMOS).

# Vòng 3 — file signal_list_v2.xlsx (làm lại từ đầu, chỉ dựa trên file v2)

> Đo ngày 2026-11-30, nhánh `m2/g2-x003-measure` (tiếp tục, không cắt nhánh mới).
> File do chủ sản phẩm gửi 2026-11-30 13:12 +07, yêu cầu: **làm lại test với file này, bỏ qua hết thông tin trong list trước; mapping và câu hỏi chỉ dựa trên list này**.
> Vì vậy vòng 3 KHÔNG dùng lại các biến thể naming.yaml vòng 2 (V0/V1/V2b/V3) hay kết luận vòng 2 (phân tích Spare, tranh luận mẫu số 261 vs 199, phân tích mô hình (a)/(b)) làm đầu vào — mọi mapping/câu hỏi dưới đây suy ra từ CHÍNH file v2. Các biến thể vòng 3 đặt tên mới (W0/W1a/W1b/W1/W2/W3/W4). Các mục vòng 1/vòng 2 giữ nguyên làm lịch sử. Các phát hiện sản phẩm cũ (F1–F6, OQ-401/OQ-402) vẫn giữ nguyên, không mở lại.
> **Chưa kết luận PASS/FAIL §14 #4** — chỉ đưa số. `docs/acceptance/M2.md` #4 vẫn UNVERIFIED, OQ-380 vẫn MỞ.
> Kết quả chính: baseline 36/199 (18,1%); sau hiệu chỉnh naming.yaml từ chính dữ liệu file v2: **199/199 (100%)** với W1/W2 — NHƯNG 100% này còn điều kiện: cần chủ sản phẩm xác nhận `PON1` = lệnh mở van (câu 1, §7) và ranh giới thiết bị 199 vs 19 (câu 2, §7). Phát hiện mới F7: không có override, `PON1` bị gán nhầm thành `closeCmd` (đóng van) do tie-break chữ cái — "100% gán" có thể che 163 role sai.

## 0. File v2 và cấu trúc (kiểm chứng độc lập từ file)

| Mục | Giá trị |
| --- | --- |
| File | `fixtures-real/signal_list_v2.xlsx` (gitignored, KHÔNG commit) |
| Kích thước / sha256 | 43 567 byte / `bfea73c965972a0cb7efe3412308cdb8b702a3ea0c2da513986a03a8c8fe98d2` |
| Sheet | `Query` — 200 dòng (dòng 1 là header thật; **không còn dòng nhãn `F3`…`F33`** như file vòng 2) |
| Tín hiệu | **199** — DO 163 + DI 36, toàn `Signal type` = `Hardware`, toàn `Signal level` = `24 VDC`; 199 tag distinct, 199 địa chỉ distinct, 0 thiếu Function/address/description |
| Header (dòng 1) | `Signal Owner label acc. PLANUS \| Customer code \| Signal labeling (POLCID) \| Signal description \| Signal name \| Customer signal name \| System of installation \| Measuring data processing System \| Card \| Channel \| IO-Field \| Rack \| address \| Signal level \| Signal data \| Signal type \| Function \| Controller range min/max/unit \| Measuring range adjusted min/max/unit \| Alarm HH/H/L/LL \| Type of bus \| Bus line \| Bus address \| Group \| Sec` |
| Tag (POLCID) | Dạng `4G1ND01STE01P01_PS` — không có tiền tố `DI_`/`DQ_` |
| Mô tả | Chỉ 2 giá trị: `Air-blast conveying system / Valve ON/OFF` ×163, `… / Pressure switch` ×36 |
| Hậu tố | Chỉ 2: `PON1` ×163 (DO), `PS` ×36 (DI) |
| Cấu trúc | 19 nhóm Function — 18 STE × 11 tín hiệu (2 DI `P01_PS`/`P02_PS` + 9 DO `Y01_PON1`…`Y09_PON1`), PRV01 × 1 (`Y01_PON1`, DO) |
| Không còn | Spare/CH, Card, Channel, Measuring data processing System (trống toàn file v2); `Customer signal name`/`Group`/`Sec`/`Bus` trống toàn file |
| Project đo | Bản sao `apps/web/e2e/fixtures/empty-project` ở `/tmp/x003c-project` (scratch, không commit) + file xlsx copy vào đó để `--commit` tìm được `vcs.project.yaml` |

**Chi tiết mới chỉ có trong file v2 (căn cứ để hiệu chỉnh vòng 3):**
- Cột `Function` dạng `4G1.ND01.STE01.P01` — cho thiết bị (STE01) + sub-device (P01/Y01) một cách tường minh; 199 Function distinct (mỗi tín hiệu 1 Function riêng).
- Cột `Signal description` có ngữ nghĩa role (`Valve ON/OFF` / `Pressure switch`).
- Cả 36 dòng `PS` có cùng range: `Measuring range adjusted 3000–3300 mbar`, `Alarm H = 3000`, `Controller range unit = mbar` — P01 và P02 giống hệt nhau theo file (cùng ngưỡng; file không nói chúng dự phòng nhau hay đóng mở ở 2 mức khác nhau).
- Dòng `PON1`: không range/alarm nào; `System of installation` = `DCS` (163); dòng `PS`: `System of installation` = `Distributed Control System (DCS)` (36).
- `Signal Owner label acc. PLANUS` dạng `4G1.ND01.STE01.P01-B7001` / `…Y01-M6101` / `4G1.ND01.PRV01.Y01-M6101` (không dùng để import).
- Header là dòng 1 (form sạch hơn vòng 2 — không còn dòng nhãn cột) — nhưng mapping gợi ý vẫn sai như cũ (xem §1, F5 tái diễn).

## 1. Import — `vcs import-io`

### 1a. Preview KHÔNG profile: exit 0, header đúng, mapping SAI (F5 tái diễn trên v2)

```
$ vcs import-io fixtures-real/signal_list_v2.xlsx
EXIT=0
File: fixtures-real/signal_list_v2.xlsx (XLSX, sheet "Query", 1 sheet)
Lưới: 200 dòng · Header: dòng 1 · Dữ liệu từ dòng 2 · Bản ghi: 199
Mapping (5 field):
  tag        <- Signal name [high, suggest] tên cột "Signal name" khớp synonym "signalname" của tag
  channel    <- Channel [high, suggest]
  rack       <- Rack [high, suggest]
  address    <- address [high, suggest]
  signalType <- Signal type [high, suggest] tên cột "Signal type" khớp synonym "signaltype" của signalType
Preview (50/199 bản ghi):
  #1 tag=PON1 channel=(trống) rack=(trống) address=%Q1.0 signalType=Hardware
  #2 tag=PS channel=(trống) rack=(trống) address=%I2.0 signalType=Hardware
```

**F5 tái diễn trên file v2 (đo lại từ chính file v2, không suy từ vòng 2):** header dò ĐÚNG dòng 1 (5 khớp synonym — form v2 sạch hơn vòng 2 ở điểm này), nhưng mapping gợi ý vẫn SAI 2 cột như cũ: `tag ← "Signal name"` (chỉ hậu tố `PON1`/`PS`, không phải tag; cột tag thật `Signal labeling (POLCID)` không có trong từ điển tag) và `signalType ← "Signal type"` (toàn `Hardware`; kind thật ở cột `Signal data`). Validate (`--report --json`, exit 0): **197 × IO-E001** (199 bản ghi − 2 tag distinct `PON1`/`PS`); diff +199 (toàn tag hậu tố trùng nhau). Preview exit 0, **không cảnh báo gì** — sai im lặng ở preview, chỉ validate mới bắt được. Đã có OQ-402 ghi F5 — **không mở OQ mới** (cùng nguyên nhân gốc: synonym `signalname`/`signaltype` khớp nhầm cột ở form COMOS).

### 1b. Import CÓ profile: PASS (workaround theo đúng cơ chế CLI)

Dùng `--profile` (cơ chế có sẵn của CLI, spec M2 §4.4/§8.3 — KHÔNG sửa code importer).
Profile `fixtures-real/signal-list-v2.profile.yaml` (gitignored cùng file xlsx; toàn văn ở §6; viết mới cho v2 — headerRow 1, firstDataRow 2):

- Mapping: `tag ← Signal labeling (POLCID)`, `signalType ← Signal data`, `address ← address`, `description ← Signal description`, `equipment ← Function`; `headerRow: 1`, `firstDataRow: 2`, `sheet: Query`.
- Không cần transform: `Signal data` đã là `DI`/`DO` (`parseSignalType` nhận thẳng).

```
$ vcs import-io fixtures-real/signal_list_v2.xlsx --profile fixtures-real/signal-list-v2.profile.yaml
EXIT=0 — Lưới: 200 dòng · Header: dòng 1 · Dữ liệu từ dòng 2 · Bản ghi: 199
Mapping (5 field): tag <- Signal labeling (POLCID), signalType <- Signal data,
  address <- address, description <- Signal description, equipment <- Function [high, profile]
Thay đổi do transform (0):
```

### 1c. Validate + diff (`--report --json`): 0 lỗi / 199 cảnh báo

```
$ vcs import-io /tmp/x003c-project/signal_list_v2.xlsx --profile ... --report --json
EXIT=0
Validate: 199 bản ghi · 0 lỗi · 199 cảnh báo · 0 info · 0 kind suy ra · 0 dòng bỏ qua
Diff (baseline rỗng): +199 thêm · -0 xóa · 0 đổi · 0 không đổi · 0 bỏ qua (manual) · 0 đề xuất đổi tên
Diagnostics: 199 × IO-W002 (xem F6)
```

**F6 tái diễn trên file v2 (đo lại từ chính file v2):** `normalizeTagName` (§8.6) yêu cầu tag bắt đầu `[A-Za-z_]`; mọi tag form COMOS bắt đầu bằng `4` (`4G1ND01…`) nên bị thêm `_` đầu → `_4G1ND01STE01P01_PS` trong `tags.yaml`. Chỉ đổi tên, không mất thông tin (0 lỗi, địa chỉ 199/199 đúng — §11.3 (c) đạt); nhưng form "chuẩn" lại sinh 199 cảnh báo trên một import sạch, và mọi `tagPattern` cho suggest phải tính `_` đầu này. Đã có OQ-402 ghi F6 — **không mở OQ mới**.

### 1d. Commit vào project scratch (`--commit`): OK

```
EXIT=0 — Đã commit: tags/tags.yaml, io/io-list.normalized.csv, io/import-profile.yaml (+ reports)
tags.yaml: 199 tag (vd _4G1ND01STE01P01_PS, type Bool, area I, address "%I2.0",
  kind DI, description "Air-blast conveying system / Pressure switch",
  equipment "4G1.ND01.STE01.P01", provenance import)
Validate: 199 bản ghi · 0 lỗi · 199 cảnh báo (IO-W002) · 0 info
Diff: +199 thêm · -0 xóa · 0 đổi · 0 không đổi
```

(Lưu ý vệ sinh: lệnh `--report` chạy ở repo root tạo thư mục `reports/` lạ trong cây live — đã xóa tay ngay sau khi chạy, `git status` sạch. Báo cáo import nằm ở `/tmp/x003c-project/reports/`.)

## 2. Suggest baseline — `vcs suggest` (quy ước mặc định `cement-default`, dry-run)

```
$ vcs suggest /tmp/x003c-project --json
EXIT=0
vcs suggest: không có plant/naming.yaml — dùng quy ước mặc định cement-default
suggest: 199 tags → 199 thiết bị (0 confident, 36 review, 163 unmatched), 36 tag gán
```

| Chỉ số | Số |
| --- | --- |
| Tổng tín hiệu | 199 |
| Thiết bị suy ra (nhóm) | 199 — **0 confident, 36 review, 163 unmatched** (nhóm = 199 giá trị cột `Function`, mỗi nhóm 1 tín hiệu) |
| Tín hiệu gán được role | **36 / 199 (18,1%)** |
| Tín hiệu chưa gán | 163 × `no role ≥ 0.4` |

- 36 tag gán: toàn bộ 36 `PS` → `switch_di` role `di` @0,40 (`description keyword switch` + `kind DI matches`), nhóm review, confidence nhóm 0,55. **Gán ĐÚNG vai trò** (pressure switch → switch_di) — file v2 tự cho căn cứ (mô tả `Pressure switch`), không cần hiệu chỉnh.
- 163 `PON1`: 0 gán. Mỗi nhóm 1 tín hiệu DO rơi về model `silo_bin` (unmatched, confidence nhóm 0,15). Nguyên nhân (đã kiểm chứng bằng code `scoreModel` ở vòng 2, cùng công thức): `silo_bin` không có role bắt buộc nào nên coverage = 1 miễn phí, thắng `valve_onoff` (role `openCmd`/`closeCmd` chỉ 0,4 nhờ desc keyword `valve` + kind DO, coverage 1/3). Đây là hành vi engine (công thức coverage), không phải lỗi dữ liệu.

## 3. Hiệu chỉnh naming.yaml — chỉ từ dữ liệu file v2

Nguyên tắc: chỉ map cái nào file v2 chứng minh được — `Function` = thiết bị + sub-device; `Signal description` = ngữ nghĩa role (`Valve ON/OFF` / `Pressure switch`); `Signal name` = hậu tố; `Signal data` = kind. Không map `PS` vào limit switch của van (sai ngữ nghĩa: công tắc áp suất không phải `closedLs`/`openLs`). Cả hai pattern dùng dưới đây đều đã kiểm bằng Node khớp **199/199 tag đã chuẩn hóa** (có `_` đầu) trước khi chạy suggest.

| Biến thể | Thay đổi so với mặc định | Nhóm | Gán | % /199 | Confident | Review | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (mặc định) | — | 199 | 36 | 18,1% | 0 | 36 | 163 |
| W0 (control) | Chỉ pattern (khớp 199/199), map rỗng | 199 | 36 | 18,1% | 0 | 36 | 163 |
| **W1a** | `STE/PRV → valve_onoff` (KHÔNG override) | 199 | **199** | **100%** | 0 | 36 | 163 |
| W1b | Chỉ `PON1 → openCmd` (KHÔNG map model) | 199 | 36 | 18,1% | 0 | 36 | 163 |
| **W1** | `STE/PRV → valve_onoff` + `PON1 → openCmd` | 199 | **199** | **100%** | 0 | 199 | 0 |
| **W2** | Tách P/Y thành eqcode riêng; `P → switch_di`, `Y → valve_onoff`; `PS → di`, `PON1 → openCmd` | 199 | **199** | **100%** | 36 | 163 | 0 |
| W3 (mirror) | `STE/PRV → switch_di` + `PS → di` | 199 | 36 | 18,1% | 36 | 163 | 0 |
| W4 (coarse STE) | 1 STE = 1 nhóm (11 tín hiệu); `STE/PRV → valve_onoff`, không override | 19 | 37 | 18,6% | 0 | 0 | 19 |

Chi tiết từng biến thể (đều `vcs suggest … --json`, dry-run, exit 0):
- **W0 — control:** pattern `^_?(?<area>4G1ND01)(?<eqcode>[A-Z]+[0-9]+[A-Z0-9]*)_(?<role>[A-Z0-9_]+)$` (khớp 199/199) + map rỗng. Kết quả **giống hệt baseline** (36 gán, cùng nhóm review) — chứng minh pattern một mình không thêm gì; mọi cải thiện ở W1/W1a/W2 đến từ mapping/override.
- **W1a — map model, KHÔNG override: 199/199 NHƯNG SAI ROLE (phát hiện F7, xem §4).** `equipmentCodeToModel: STE → valve_onoff, PRV → valve_onoff`. Kết quả: 163 `PON1 → closeCmd` @0,40 (nhóm `valve_onoff`, **unmatched**, confidence nhóm 0,067); 36 `PS → di` @0,40 (review 0,55). Số "gán" là 199/199 nhưng 163 role là **lệnh ĐÓNG van thay vì MỞ** — đếm số gán không thôi sẽ kết luận sai. Xem F7 ở §4.
- **W1b — chỉ override, KHÔNG map model: 36/199, giống hệt baseline.** `roleOverrides: PON1 → openCmd`. Nhóm vẫn là `silo_bin` (override chỉ có tác dụng với role của model ĐÃ CHỌN; `silo_bin` không có role `openCmd` nên `PON1` không gán được). Chứng minh override một mình không lật được model — map model mới là thứ lật nhóm sang `valve_onoff`.
- **W1:** `equipmentCodeToModel: STE → valve_onoff, PRV → valve_onoff`; `roleOverrides: PON1 → openCmd` (căn cứ: mô tả `Valve ON/OFF` + kind DO — xem câu hỏi 1 ở §7 về `PON1` = mở van hay chỉ cấp nguồn). Kết quả: 163 `PON1 → openCmd` @1,0 (nhóm `valve_onoff`, review, confidence nhóm 0,517, thiếu `openLs`/`closedLs` — nhóm van 1 tín hiệu không bao giờ đạt confident vì phạt role bắt buộc thiếu); 36 `PS → di` @0,40 (review 0,55). 0 tag chưa gán.
- **W2 — tách P/Y:** pattern `^_?(?<area>4G1ND01[A-Z]+[0-9]+)(?<eqcode>[A-Z][0-9]+)_(?<role>[A-Z0-9_]+)$` (khớp 199/199) — `area` nuốt cả mã thiết bị (`4G1ND01STE01`), `eqcode` chỉ còn `P01`/`Y01`; `P → switch_di`, `Y → valve_onoff`; `PS → di`, `PON1 → openCmd`. Kết quả: cùng 199 gán như W1 (163 `openCmd` + 36 `di`), nhưng 36 nhóm `PS` thành **confident** (tín hiệu 1,0, nhóm 1,0 — prefix bonus + override exact); 163 nhóm `PON1` vẫn review (0,517). **CAVEAT: pattern này dùng nhóm `area` chứa cả mã thiết bị để tách P/Y — đo thử được, không phải quy ước sạch để dùng lâu dài** (area lẽ ra chỉ là `4G1ND01`).
- **W3 — mirror:** `STE/PRV → switch_di`, `PS → di`. Kết quả: chỉ 36 gán (`PS → di` @1,0, confident); 163 nhóm `PON1` 0 gán nhưng ở status **review** (confidence nhóm 0,05, 0 tín hiệu) do tie model. **Bằng chứng: status `review` ≠ `đã gán`** — W3 có 163 review nhưng chỉ 36 tag gán. Chỉ đếm tag gán mới đúng §11.3 (a).
- **W4 — 1 STE = 1 nhóm (11 tín hiệu), đo phương án (a) bằng model hiện có:** pattern `^_?(?<area>4G1ND01)(?<eqcode>[A-Z]{2,4}\d{2})(?<role>[A-Z0-9_]+)$` (khớp 199/199; role lúc này là `P01_PS`/`Y01_PON1`…); `STE/PRV → valve_onoff`, không override. Kết quả: **19 nhóm, tất cả unmatched, chỉ 37/199 gán (18,6%)** — mỗi nhóm STE chỉ gán được 2/11 tín hiệu (`Y01 → closeCmd`, `Y02 → openCmd`, cả hai @0,40 — do tie-break, xem F7); 7 Y còn lại không gán được (cả 2 role DO đã bị chiếm) và 2 PS không gán được (không có role nào trong `valve_onoff` khớp công tắc áp suất). PRV01 (1 tín hiệu): `Y01 → closeCmd`. Chứng minh: **với 9 model hiện có, phương án (a) không đo được** — 1 STE 11 tín hiệu vượt quá số role của mọi model (tối đa 5 role ở `valve_onoff`, mỗi role gán tối đa 1 lần/nhóm). Xem phân tích mô hình ở §4.

Vị trí file: biến thể đang đặt ở `/tmp/x003c-project/plant/naming.yaml` (hiện là **W4** — biến thể chạy cuối cùng); toàn văn W1 + W2 ở §6; các file biến thể gốc ở `/tmp/x003c-variants/` (log tạm, không commit). **KHÔNG commit naming.yaml hiệu chỉnh vào repo** — chưa chắc phương án, chờ chủ sản phẩm chọn (§7 câu 2 + 3).

## 4. Phân tích mô hình — 1 STE có 11 tín hiệu (2 PS + 9 PON1), từ file v2

Không model nào trong 9 model có hình đó (`motor_dol` 6 role, `valve_onoff` 5 role, `switch_di` 1 role…).

- **(a) 1 STE = 1 thiết bị, model mới (air-blaster / shockblower): KHÔNG đo được bằng 9 model hiện có — đã đo thử (W4): 37/199 (18,6%).** Model mới cần khoảng 11 role riêng biệt (2× `PS` DI + 9× `PON1` DO) vì engine gán mỗi role tối đa 1 lần/nhóm. Tạo model mới = quyết định tầng C (thiết kế role + params + faults + test + golden) + một phase implement riêng. **Chỉ đề xuất, KHÔNG tự tạo model** (đúng giới hạn task).
- **(b) Mỗi Y = 1 `valve_onoff` + mỗi P = 1 `switch_di`: đo được bằng dữ liệu v2 (W1/W2) — 199/199 (100%), 199 thiết bị.** Căn cứ từ chính file v2: `Function` riêng từng `Y01`…`Y09` (9 function khác nhau dưới 1 STE), mỗi Y 1 địa chỉ DO riêng, mô tả `Valve ON/OFF`. **CAVEAT lớn: file v2 không nói 9 Y là 9 van độc lập hay 9 đầu ra của 1 cụm blaster.** Nếu là 1 cụm blaster với 9 đầu ra thì (b) là xấp xỉ mô hình — số thiết bị 199 bị phình so với thực tế 19 (18 STE + 1 PRV). Đây là câu hỏi 2 ở §7, chỉ chủ sản phẩm trả lời được.
- **(c) Phương án khác:** đã xét — giữ STE làm thiết bị với model `valve_onoff` (W4): `PS` không gán được vào van là **đúng** (PS không phải limit switch), và mỗi nhóm chỉ gán tối đa 2/11 tín hiệu. Không còn phương án (c) nào khác đo được bằng 9 model hiện có.
- **Kết luận đo:** với 9 model hiện có, chỉ (b) đo được; (a) cần quyết định + model mới thì §14 #4 mới đo được theo đúng thực tế vật lý (nếu (a) mới là đúng).

**Phát hiện F7 (mới, từ file v2) — tie-break chữ cái gán nhầm role khi không có override:**
- `openCmd` và `closeCmd` (cùng model `valve_onoff`) đều có desc keyword `valve` trong danh sách từ khóa, mô tả file v2 là `Valve ON/OFF` (có `valve`, không có từ `open`/`close` riêng) → cả hai role cùng điểm 0,40 (desc 0,2 + kind DO 0,2).
- `assignRoles` (`packages/importers/src/io-list/suggest.ts`) xếp cặp (tín hiệu, role) theo: điểm giảm dần → tên tag → số dòng → **tên role tăng dần (A–Z)**. `closeCmd` < `openCmd` theo thứ tự chữ cái → `closeCmd` thắng tie.
- Hệ quả đo được: W1a gán 163 `PON1 → closeCmd` (lệnh ĐÓNG) trong khi ý định là mở van — **199/199 "gán" nhưng 163 role sai**. W4 cũng vậy: `Y01 → closeCmd`, `Y02 → openCmd` — hai đầu ra giống hệt nhau trong file lại nhận hai role ngược nhau chỉ vì thứ tự tag.
- Hệ quả cho §14 #4: **chỉ đếm "số tag gán" là không đủ — phải kiểm role gán có đúng ngữ nghĩa không**. Override `PON1 → openCmd` (W1/W2) là thứ phá tie và là **bắt buộc**, không phải tùy chọn: không có nó, 100% gán che 163 role đảo ngược. Override này chỉ đúng nếu `PON1` thật sự là lệnh mở van — câu hỏi 1 ở §7.

## 5. Đánh giá §14 #4 trên file v2 (chưa kết luận PASS/FAIL — cần chủ sản phẩm xác nhận)

File v2 không còn Spare nên không có tranh luận mẫu số như vòng 2 — mẫu số là **199** (toàn bộ tín hiệu trong file). Ba tiêu chí §11.3:

| Tiêu chí | Kết quả đo (W1/W2) | Ngưỡng | Ghi chú |
| --- | --- | --- | --- |
| (a) Tín hiệu gán đúng equipment+role | **199/199 = 100%** | ≥90% | ✓ theo số — NHƯNG điều kiện: `PON1 = openCmd` phải đúng (câu 1, §7) và ranh giới thiết bị 199 sub-device phải đúng (câu 2, §7). Nếu `PON1` chỉ là cấp nguồn thì 163 role sai → (a) chỉ còn 36/199 = 18,1%. |
| (b) Thiết bị đúng model | **199/199 = 100%** (W1/W2: 163 `valve_onoff` + 36 `switch_di`) | ≥95% | ✓ theo số — NHƯNG chỉ đúng nếu ground truth là 199 thiết bị (phương án b). Nếu ground truth là 19 thiết bị (phương án a) thì cách đếm này không áp dụng được — cần model mới rồi đo lại. |
| (c) Địa chỉ đúng | **199/199 = 100%** | 100% | ✓ — 0 lỗi validate, 199 địa chỉ distinct, import có profile 0 lỗi. |

**Kết luận sau trả lời của chủ sản phẩm (2026-11-30 13:24 +07, xem §7):** cả 3 điều kiện đã xác nhận (`PON1 = openCmd` đúng; 199 thiết bị đúng; W2 chính thức) → (a) **100% ✓**, (b) **100% ✓**, (c) **100% ✓** — **§14 #4 ĐẠT trên file v2.** Parent tự chạy lại W2 13:25 +07 (`vcs suggest` với `/tmp/x003c-variants/w2.yaml`): 199 nhóm, 199 tag gán, roles `openCmd` 163 + `di` 36, `closeCmd` 0, confident 36 / review 163, 0 unmatched — KHỚP báo cáo vòng 3. `docs/acceptance/M2.md` #4 đã cập nhật ĐẠT; OQ-380 đã đóng.

## 6. Tái lập phép đo

```yaml
# fixtures-real/signal-list-v2.profile.yaml (gitignored, toàn văn)
name: signal-list-v2
format: xlsx
file: signal_list_v2.xlsx
sheet: Query
headerRow: 1
firstDataRow: 2
mapping:
  tag: Signal labeling (POLCID)
  signalType: Signal data
  address: address
  description: Signal description
  equipment: Function
headers:
  - Signal Owner label acc. PLANUS
  - Customer code
  - Signal labeling (POLCID)
  - Signal description
  - Signal name
  - Customer signal name
  - System of installation
  - Measuring data processing System
  - Card
  - Channel
  - IO-Field
  - Rack
  - address
  - Signal level
  - Signal data
  - Signal type
  - Function
  - Controller range min.
  - Controller range max.
  - Controller range unit
  - Measuring range adjusted min.
  - Measuring range adjusted max.
  - Measuring range unit
  - Alarm HH
  - Alarm H
  - Alarm L
  - Alarm LL
  - Type of bus
  - Bus line
  - Bus address
  - Group
  - Sec
```

```yaml
# W1 — plant/naming.yaml (biến thể đề xuất chính)
convention: x003c-w1
tagPattern: "^_?(?<area>4G1ND01)(?<eqcode>[A-Z]+[0-9]+[A-Z0-9]*)_(?<role>[A-Z0-9_]+)$"
equipmentIdTemplate: "{area}_{eqcode}"
equipmentCodeToModel:
  STE: valve_onoff
  PRV: valve_onoff
roleOverrides:
  PON1: openCmd
```

```yaml
# W2 — plant/naming.yaml (phương án (b) tách P/Y; CAVEAT area nuốt mã thiết bị — xem §3)
convention: x003c-w2-split-py
tagPattern: "^_?(?<area>4G1ND01[A-Z]+[0-9]+)(?<eqcode>[A-Z][0-9]+)_(?<role>[A-Z0-9_]+)$"
equipmentIdTemplate: "{area}_{eqcode}"
equipmentCodeToModel:
  P: switch_di
  Y: valve_onoff
roleOverrides:
  PS: di
  PON1: openCmd
```

```yaml
# W0 — chỉ pattern, map rỗng (control): như W1 nhưng equipmentCodeToModel: {} và roleOverrides: {}
# W1a — như W1 nhưng KHÔNG có roleOverrides (đo F7: PON1 -> closeCmd)
# W1b — chỉ roleOverrides: {PON1: openCmd}, equipmentCodeToModel: {}
# W3 — như W1 nhưng STE/PRV -> switch_di và roleOverrides: {PS: di} (không có PON1)
# W4 — pattern "^_?(?<area>4G1ND01)(?<eqcode>[A-Z]{2,4}\\d{2})(?<role>[A-Z0-9_]+)$",
#      STE/PRV -> valve_onoff, roleOverrides: {} (1 STE = 1 nhóm, đo phương án (a))
```

```bash
# 1. Nhánh + file (tiếp tục nhánh vòng 1/vòng 2, không cắt nhánh mới)
git checkout m2/g2-x003-measure   # đã checkout, base origin/develop 6ae8775
cp ~/workspace/user/files/signal_list_v2.xlsx fixtures-real/signal_list_v2.xlsx
# git check-ignore fixtures-real/signal_list_v2.xlsx -> .gitignore:7:fixtures-real/
# sha256 bfea73c965972a0cb7efe3412308cdb8b702a3ea0c2da513986a03a8c8fe98d2 (khớp file gốc)

# 2. Project scratch (tạo MỚI — /tmp hay bị dọn sau mỗi vòng)
rm -rf /tmp/x003c-project && cp -r apps/web/e2e/fixtures/empty-project /tmp/x003c-project
cp fixtures-real/signal_list_v2.xlsx /tmp/x003c-project/

# 3. Import (không profile -> exit 0, mapping sai, 197 x IO-E001;
#    có profile -> exit 0, 199 bản ghi; report -> 0 lỗi / 199 cảnh báo; commit -> exit 0)
npx -y pnpm@10.15.0 vcs import-io fixtures-real/signal_list_v2.xlsx
npx -y pnpm@10.15.0 vcs import-io fixtures-real/signal_list_v2.xlsx --report --json
npx -y pnpm@10.15.0 vcs import-io fixtures-real/signal_list_v2.xlsx --profile fixtures-real/signal-list-v2.profile.yaml
npx -y pnpm@10.15.0 vcs import-io /tmp/x003c-project/signal_list_v2.xlsx --profile fixtures-real/signal-list-v2.profile.yaml --report --json
npx -y pnpm@10.15.0 vcs import-io /tmp/x003c-project/signal_list_v2.xlsx --profile fixtures-real/signal-list-v2.profile.yaml --commit

# 4. Suggest (dry-run, không --accept-confident, không ghi file)
npx -y pnpm@10.15.0 vcs suggest /tmp/x003c-project --json   # baseline: mặc định, không plant/naming.yaml
# Hiệu chỉnh: cp /tmp/x003c-variants/<w>.yaml /tmp/x003c-project/plant/naming.yaml rồi chạy lại lệnh trên
#   W0 / W1a / W1b / W1 / W2 / W3 / W4 — mỗi biến thể 1 lần, exit 0
```

Log thô: `/tmp/x003c-import-noprofile.txt`, `/tmp/x003c-import-noprofile-report.txt`, `/tmp/x003c-import-profile.txt`, `/tmp/x003c-import-report.txt`, `/tmp/x003c-import-commit.txt`, `/tmp/x003c-suggest-baseline.txt`, `/tmp/x003c-suggest-w0.txt`, `/tmp/x003c-suggest-w1a.txt`, `/tmp/x003c-suggest-w1b.txt`, `/tmp/x003c-suggest-w1.txt`, `/tmp/x003c-suggest-w2.txt`, `/tmp/x003c-suggest-w3.txt`, `/tmp/x003c-suggest-w4.txt` (log tạm trên VM, không commit). Biến thể naming.yaml: `/tmp/x003c-variants/{w0,w1a,w1b,w1,w2,w3,w4}.yaml`.

## 7. Câu hỏi mới cho chủ sản phẩm (chỉ dựa trên file v2)

1. **`PON1` = lệnh mở van (`openCmd`) đúng không, hay chỉ là "cấp nguồn" (power on)?** File v2 chỉ cho: mô tả `Valve ON/OFF` + kind DO + hậu tố `PON1`. W1/W2 map `PON1 → openCmd` và đạt 199/199 — nhưng nếu `PON1` chỉ cấp nguồn cho cụm (không phải lệnh mở từng van) thì 163 role này sai và (a) chỉ còn 36/199 = 18,1%. Đây là câu hỏi quyết định số đo có ý nghĩa hay không.
2. **9 Y của 1 STE là 9 van độc lập (199 thiết bị) hay 9 đầu ra của 1 cụm blaster (19 thiết bị)?** File v2 cho mỗi Y 1 Function riêng (`4G1.ND01.STE01.Y01`…`Y09`) + 1 địa chỉ DO riêng, nhưng không nói chúng là 9 van độc lập hay 9 đầu ra của cùng 1 cụm. Quyết định này đổi hẳn cách đếm thiết bị cho §14 #4 (b) (199 vs 19) và quyết định có cần model mới không (W4 đo phương án 19 thiết bị chỉ được 37/199 với 9 model hiện có).
3. **Chọn W1 hay W2 làm `naming.yaml` chính thức?** W2 cho 36 nhóm `PS` confident (1,0) nhưng pattern xấu (nhóm `area` nuốt cả mã thiết bị `4G1ND01STE01`); W1 pattern sạch hơn nhưng `PS` chỉ review 0,55. Hay chờ model mới theo phương án (a) ở câu 2 rồi mới chốt naming.yaml?
4. **PRV01 là gì mà chỉ có 1 tín hiệu `Y01_PON1`?** Trong file v2, PRV01 xuất hiện đúng 1 lần (`4G1.ND01.PRV01.Y01`, DO, `Valve ON/OFF`, `%Q1.0`, label `…-M6101`) — không có `P` (pressure switch) nào, không có `Y02…`. PRV01 là 1 van đơn lẻ, hay là 1 đầu ra của cụm nào đó? Nó có thuộc về cụm STE nào không?
5. **F5/F6 (đã có OQ-402) có ưu tiên sửa trong phase tiếp theo không?** Trên file v2, F5 tái diễn (mapping sai im lặng, 197 × IO-E001 — chỉ validate mới bắt được) và F6 tái diễn (199 × IO-W002 do tag đầu số `4`). Form v2 đã sạch hơn (header dòng 1) nhưng 2 lỗi này vẫn còn — user import form chuẩn mà không có profile sẽ vẫn gặp.

## Trả lời của chủ sản phẩm (2026-11-30 13:24 +07) — 5/5 câu

1. **`PON1 = openCmd`: ĐÚNG.** → 163 role `openCmd` của W1/W2 đúng ngữ nghĩa; (a) 199/199 = 100% ✓.
2. **9 Y của 1 STE = 9 van độc lập (199 thiết bị).** → phương án (b); (b) 199/199 = 100% ✓. Không cần model mới.
3. **Chọn W2 làm `naming.yaml` chính thức.** → `docs/acceptance/x003-naming.yaml` (toàn văn W2). Lưu ý: pattern W2 xấu ở nhóm `area` (nuốt cả mã thiết bị) — ghi nhận, không sửa pattern trong lúc đo.
4. **PRV01 là 1 thiết bị làm sạch table, điều khiển đơn giản nên không cần đo gì cả.** → giải thích vì sao PRV01 chỉ có 1 tín hiệu `Y01_PON1`; PRV01 vẫn đếm trong 199 thiết bị (1 `valve_onoff`/`openCmd`).
5. **F5/F6 (OQ-402): CÓ ưu tiên sửa ở phase tiếp theo.** → OQ-402 đã ghi quyết định này; chưa sửa trong nhánh đo này.

## Cập nhật 2026-12-17 — OQ-403/F7 đã sửa (T-OQ-011)

Hòa điểm role đối nghịch không còn tie-break A–Z: tín hiệu hòa điểm cao nhất giữa `openCmd`/`closeCmd` (và các cặp đối nghịch khác) mà không có bằng chứng phân biệt → **không gán**, `unassignedTags` ghi lý do "hòa điểm role đối nghịch … cần override". Đối chiếu số vòng 3 (không đo lại file thật — file ở `fixtures-real/` gitignored, suy ra từ cơ chế + test đơn vị tính tay):

- **W1/W2 (có `roleOverrides: PON1 → openCmd`): 199/199 KHÔNG đổi** — override exact phá hòa (openCmd 1,0 vs closeCmd 0,40), test đơn vị khóa ca này.
- **W1a (không override): 199 gán → 36 gán + 163 unassigned-có-lý-do** — 163 `PON1` trước đây gán `closeCmd` sai im lặng, nay lộ rõ chờ override. Đây là thay đổi chủ đích của OQ-403, không phải hồi quy.
- **W4 (coarse STE):** `Y01 → closeCmd`, `Y02 → openCmd` không còn xảy ra — mọi `Y*` hòa điểm đều unassigned-có-lý-do.
