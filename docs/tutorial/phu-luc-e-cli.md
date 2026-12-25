# Phụ lục E — CLI tra cứu: 92 lệnh lá theo miền

## Mục lục

- [Cách dùng](#cách-dùng)
- [Chạy và phục vụ](#chạy-và-phục-vụ)
- [Dữ liệu và mô hình](#dữ-liệu-và-mô-hình)
- [Controller, comms, intake](#controller-comms-intake)
- [Kiểm chứng](#kiểm-chứng)
- [FAT và báo cáo](#fat-và-báo-cáo)
- [Vận hành: workspace, alarm, training, process, packs](#vận-hành-workspace-alarm-training-process-packs)

Phụ lục tra cứu tại commit đóng băng
`14d227ddb1fb26ffdccab29b4554e168539e6f58`, app `0.1.0`, cộng lệnh
`vcs token generate` thêm ở hotfix OQ-696 sau ký G6.9. Bảng gồm
đúng **92 lệnh lá** của ma trận bao phủ (phụ lục A), đối chiếu
`vcs --help` chạy thật 2026-12-25 và mô tả lệnh trong code. Lệnh nhóm (ví dụ `vcs fat`, `vcs verify`) không phải lệnh
lá: gõ `vcs <nhóm> --help` để xem lệnh con, `vcs <lệnh lá> --help`
để xem tham số/option/exit code đầy đủ của đúng lệnh đó — phụ lục
này chỉ cho một dòng mục đích + chương dạy, không thay `--help`.

## Cách dùng

- Học bằng mã nguồn: tiền tố `pnpm vcs …` ở thư mục gốc mã nguồn
  (ví dụ `pnpm vcs version` in `vcs 0.1.0`). Học bằng bộ kit
  training offline: mở Command Prompt tại thư mục kit, bỏ tiền tố
  `pnpm`, chạy `vcs …` qua shim `vcs.bat` cạnh `node.exe` (ví dụ
  `vcs version`, `vcs validate app\examples\crusher-sequence`).
  Phần còn lại của lệnh giống nhau; đường dẫn dự án tính từ thư
  mục kit.
- Exit code là một phần của kết quả: đa số lệnh quy ước `0` đạt,
  `1` có FAIL/bị từ chối có kiểm soát, `2` lỗi dữ liệu/không đạt,
  `3` sai tham số/không đọc được — nhưng từng lệnh có bảng riêng
  trong `--help`, đọc trước khi viết script dựa vào exit code.
- Lệnh ghi file (import/commit/rename/install/generate…) thường có
  preview/diff hoặc yêu cầu xác nhận; đọc preview trước khi commit,
  làm trên bản sao dự án khi thử nghiệm. Lệnh chỉ đọc (validate/
  status/list/show/score) an toàn để chạy đối chiếu số liệu chương.
- Ba lệnh chỉ tra cứu ở phụ lục này, không có chương riêng:
  `vcs version` (in phiên bản — kiểm nhanh bản đang chạy có khớp
  tutorial không), `vcs ir dump` (biên dịch SCL ra IR JSON nội bộ
  cho người phát triển/gỡ lỗi compiler, không phải bằng chứng FAT),
  `vcs golden run` (chạy golden YAML hồi quy). Cần sâu hơn thì đọc
  `--help` của chính lệnh và tài liệu spec được nêu trong mô tả.


### Chạy và phục vụ

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs version` | In phiên bản | Phụ lục E |
| `vcs validate` | Nạp dự án và in diagnostics | Chương 1 |
| `vcs run` | Chạy mô phỏng headless | Chương 8 |
| `vcs run record` | Ghi journal đầu vào + snapshot ra file recording gzip | Chương 8 |
| `vcs run to-test` | Chuyển recording thành tests/recorded/<slug>.test.yaml, chỉ steps+cảnh báo | Chương 8 |
| `vcs run replay` | Phát lại recording, so hash | Chương 8 |
| `vcs serve` | Chạy server REST + WebSocket | Chương 1 |
| `vcs test` | Chạy suite test tự động | Chương 13 |
| `vcs test gen` | Sinh test tự động | Chương 13 |

### Dữ liệu và mô hình

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs import-io` | Đọc I/O list CSV/XLSX, xem trước 50 dòng + mapping JSON | Chương 3 |
| `vcs suggest` | Gợi ý thiết bị từ tags.yaml | Chương 4 |
| `vcs plant validate` | Kiểm tra cấu hình plant | Chương 4 |
| `vcs plant run` | Chạy kịch bản vòng kín | Chương 4 |
| `vcs req import` | Tạo/cập nhật tests/requirements.yaml từ CSV | Chương 5 |
| `vcs ce import` | Đọc C&E matrix CSV/XLSX theo ce-profile.yaml, validate + diff + commit | Chương 12 |
| `vcs ce status` | Tóm tắt ma trận C&E đã import | Chương 12 |
| `vcs ce suggest-bindings` | Gợi ý bindings từ ma trận C&E | Chương 12 |
| `vcs ce generate` | Sinh test từ ma trận C&E + bindings | Chương 13 |
| `vcs data impact` | Where-used của entity | Chương 5 |
| `vcs data rename` | Rename tag/equipment/screen/test id: preview diff, apply giao dịch + audit | Chương 5 |
| `vcs data consistency` | Nhất quán A/B/C I/O–PLC–SCADA + xuất danh sách thay đổi CSV/XLSX | Chương 5 |
| `vcs data topology validate` | Validate topology TOP-* | Chương 4 |
| `vcs data topology suggest` | Gợi ý cạnh topology kèm bằng chứng C&E/link/tên, không ghi file | Chương 4 |
| `vcs data design-review` | Design review DR-001…012 trên C&E/topology + accept/revoke rủi ro + xuất CSV/XLSX/JSON | Chương 5 |
| `vcs data sources list` | Liệt kê nguồn + trạng thái tính lại + gợi ý legacy | Chương 3 |
| `vcs data sources add` | Thêm nguồn: chép file vào sources/files/<id>-<hash8>.<ext> (≤50MB) + audit | Chương 3 |
| `vcs data sources import` | Preview diff/tác động rồi commit một giao dịch + audit | Chương 3 |
| `vcs data sources reimport` | Re-import nguồn đã import (diff/tác động, giao dịch, audit source.reimported) | Chương 3 |

### Controller, comms, intake

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs comms export` | Xuất mapping Modbus ra CSV | Chương 6 |
| `vcs comms lock` | Khóa địa chỉ Modbus vào file lock | Chương 6 |
| `vcs s7 probe` | Chẩn đoán kết nối S7 (chỉ đọc): SZL + đọc thử DB/M/I | Chương 6 |
| `vcs tia import` | Import SimaticML mode symbols từ thư mục export TIA | Chương 6 |
| `vcs tia report` | Chỉ xuất Compatibility Report từ thư mục export TIA, không ghi tags/logic | Chương 6 |
| `vcs bridge` | Bridge Agent PLCSIM Advanced qua VBP/1 | Chương 6 |
| `vcs conformance run` | Chạy thí nghiệm conformance lockstep | Chương 6 |
| `vcs intake doctor` | Kiểm sidecar rung: manifest/checksum/doctor | Chương 7 |
| `vcs intake inspect` | Đọc archive PLC (.zap21/.zip) không cần TIA | Chương 7 |
| `vcs intake diff` | Diff tư vấn hai snapshot viewer JSON (P6.8.3; exit 0 diff xong, 2 không so được, 3 tham số sai; không kết luận FAT) | Chương 7 |
| `vcs intake diff-verify` | Verify gói ZIP change report diff tư vấn | Chương 7 |

### Kiểm chứng

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs ir dump` | Biên dịch file SCL/thư mục ra IR JSON | Phụ lục E |
| `vcs golden run` | Chạy golden YAML | Phụ lục E |
| `vcs verify library` | Liệt kê template lõi + dự án, sets, áp dụng được cho N thiết bị | Chương 13 |
| `vcs verify preview` | Expand template cho một thiết bị thành YAML DSL M3 | Chương 13 |
| `vcs verify copy` | Sao chép template vào scenarios/<id>.yaml kèm derivedFrom + audit | Chương 13 |
| `vcs verify sequences list` | Liệt kê sequences/*.yaml + diagnostic SEQ-* | Chương 13 |
| `vcs verify sequences validate` | Validate sequence (toàn bộ hoặc một id) theo SEQ-* | Chương 13 |
| `vcs verify sequences preview` | Preview ma trận GS-01…07 generated/UNBOUND/N/A | Chương 13 |
| `vcs verify generate` | Sinh test hợp nhất template/sequence/C&E + dedupe + manifest | Chương 13 |
| `vcs verify builder validate` | Validate file test bằng loader DSL M3 + resolve tag/role/fault/binding | Chương 13 |
| `vcs verify gate` | Cổng hồi quy FR-510: chạy requiredSets rồi đánh giá, hoặc --run đánh giá run cũ | Chương 14 |
| `vcs verify compare` | So hai run đã persist (P6.3.5) | Chương 14 |
| `vcs verify runs list` | Liệt kê run gần nhất | Chương 13 |
| `vcs verify runs show` | Chi tiết một run | Chương 13 |
| `vcs verify coverage` | Coverage 7 loại dự kiến/chứng minh + ngưỡng cảnh báo | Chương 13 |
| `vcs baseline create` | Tạo baseline + khóa ngay + audit (gate pass/waived, warn ghi rõ; exit 0 khóa, 2 gate chưa đạt/stale, 3 tham số) | Chương 16 |
| `vcs baseline list` | Liệt kê baseline + trạng thái dirty | Chương 16 |
| `vcs baseline show` | Chi tiết baseline theo id hoặc nhãn | Chương 16 |
| `vcs baseline compare` | So hai baseline: tệp/diff/thực thể/test ảnh hưởng/gate/coverage | Chương 14 |
| `vcs baseline dirty` | Kiểm cây định nghĩa so baseline hiện hành | Chương 16 |
| `vcs equivalence validate` | Validate định nghĩa verify/equivalence/*.yaml | Chương 14 |
| `vcs equivalence run` | Chạy equivalence, ghi run kind=equivalence | Chương 14 |
| `vcs mutation list` | Liệt kê mutant sinh từ SCL | Chương 14 |
| `vcs mutation run` | Chạy mutation mẫu/seed, ghi run kind=mutation | Chương 14 |
| `vcs mutation show` | Xem lịch sử/trend hoặc chi tiết run mutation | Chương 14 |

### FAT và báo cáo

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs report build` | Dựng HTML từ results.json, hoặc báo cáo dự án theo --kind | Chương 18 |
| `vcs package build` | Đóng gói FAT một phiên | Chương 18 |
| `vcs package verify` | Verify gói FAT không DB | Chương 18 |
| `vcs fat procedure validate` | Validate procedure (treo test/set/requirement chặn; exit 0 đạt, 2 lỗi, 3 tham số) | Chương 16 |
| `vcs fat procedure import` | Import Excel procedure qua staging preview→commit (tệp gốc vào sổ nguồn) | Chương 16 |
| `vcs fat session list` | Liệt kê punch (lọc status/severity) | Chương 17 |
| `vcs fat session show` | Chi tiết phiên FAT + cổng hoàn tất/ký | Chương 17 |
| `vcs fat session export` | Xuất JSON phiên FAT (snapshot/kết quả/punch/baseline) | Chương 18 |
| `vcs fat session gate` | Checklist cổng complete/sign phiên FAT | Chương 17 |
| `vcs fat session sign` | Ký lite phiên FAT (engineer/witness tự ký vai mình; không phải PKI pháp lý) | Chương 17 |
| `vcs fat session delta` | Tạo phiên delta từ phiên completed/signed/closed (fail/punch/impact) | Chương 17 |
| `vcs fat punch` | Liệt kê punch (lọc status/severity) | Chương 17 |
| `vcs loopcheck generate` | Sinh procedure loopcheck\|sat từ tag signal.kind + equipment | Chương 16 |
| `vcs loopcheck validate` | Validate procedure loopcheck\|sat | Chương 16 |

### Vận hành: workspace, alarm, training, process, packs

| Lệnh | Mục đích | Chương dạy |
|---|---|---|
| `vcs workspace export` | Xuất dự án thành gói zip có manifest/hash | Chương 2 |
| `vcs workspace import` | Nhập gói zip thành dự án mới (verify manifest/hash, id trùng bị từ chối) | Chương 2 |
| `vcs alarms validate` | Kiểm alarms/alarms.yaml strict + source | Chương 10 |
| `vcs alarms suggest` | Preview gợi ý alarm từ tag/C&E, không ghi file | Chương 10 |
| `vcs training validate` | Kiểm training/scenarios/*.yaml + actions.yaml + model.yaml strict | Chương 20 |
| `vcs training score` | Chấm tất định kịch bản với sự kiện JSON theo sim time | Chương 20 |
| `vcs process validate` | Kiểm plant/process.yaml, file đồ thị hoặc pack (equipment DSL golden + process graph) | Chương 4 |
| `vcs process run` | Chạy đồ thị process step-test tất định | Chương 4 |
| `vcs process golden` | Chạy golden timeline equipment DSL trong file/pack, kiểm hash | Chương 4 |
| `vcs packs list` | Liệt kê pack dự án/workspace/built-in + trạng thái lock | Chương 4 |
| `vcs packs validate` | Kiểm pack zip/thư mục strict: manifest, SHA256SUMS, đuôi/magic/SVG, zip an toàn | Chương 4 |
| `vcs packs install` | Cài pack zip/thư mục vào workspace libraries hoặc packs/ dự án, không ghi đè lặng | Chương 4 |
| `vcs packs create` | Tạo pack zip từ file định nghĩa dự án, loại secret/.vcs/.git/fixtures-real | Chương 4 |
| `vcs token generate` | Sinh token vai engineer/witness/instructor/trainee: in token một lần + hash scrypt + đoạn `workspace.yaml` mẫu để admin tự dán, không tự ghi file; vai sai exit 3 | Chương 21 |

## Ghi chú đối chiếu

- `vcs bridge` là lệnh lá có tham số hành động (Bridge Agent PLCSIM
  Advanced qua VBP/1), không phải nhóm — xem `vcs bridge --help` cho
  danh sách action và endpoint mặc định `tcp://127.0.0.1:4850`.
- `vcs test` vừa là lệnh lá chạy suite vừa có lệnh con `vcs test
  gen`; `vcs run` tương tự với `record`/`to-test`/`replay`. Gõ đúng
  cả cụm lệnh lá trong bảng, option đặt sau cụm đó.
- Thêm lệnh mới vào CLI mà không thêm dòng ma trận bao phủ thì
  script `check:tutorial` đỏ và nêu tên lệnh — bảng này vì thế khớp
  ma trận theo cấu trúc, không phải chép tay rời rạc.
