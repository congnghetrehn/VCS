# S10 — tractian/rung đọc .zap21 đối chiếu exporter Openness · 2026-12-22 · AI thực hiện trên VM Linux · TIA Portal V21.0 base (project mẫu), rung CLI 0.1.0

## Mục lục

- [Câu hỏi](#câu-hỏi)
- [Cách làm](#cách-làm)
- [Kết quả](#kết-quả)
- [Kết luận](#kết-luận)
- [Quyết định đề xuất](#quyết-định-đề-xuất)
- [Việc tiếp theo](#việc-tiếp-theo)
- [Phụ lục 2026-12-23 — diff `_mod.zap21` thật (X-013)](#phụ-lục-2026-12-23--diff-_modzap21-thật-x-013)

Câu hỏi: rung 0.1.0 có đọc đúng archive `.zap21` do TIA V21.0 base tạo không, đúng tới mức nào so với exporter Openness (nguồn chuẩn VCS), phần thiếu có được báo tường minh không, và fingerprint/diff có đủ tin cậy cho baseline FAT không? Plan + ngưỡng nghiêm đã chốt: docs/spikes/S10-rung-zap21-plan.md (PR #182).

## Cách làm

- Mẫu tổng hợp, cùng trạng thái đã lưu (export trước, Archive ngay sau, không sửa ở giữa): `VCS_S3_Openness_V21` (.zap21 437.488 byte; export Openness PASS 10 file, 0 skipped) và `VCS_RIG_PROBE` (.zap21 585.715 byte; export PASS 24 file, 0 skipped, có FB know-how-protected + nhóm lồng). File mẫu không commit vào repo.
- rung CLI 0.1.0 Linux, binary SHA-256 đã verify theo checksum release (`d89ed87f…a373424`), chạy ngoài cây VCS, mọi lệnh có timeout, đo thời gian bằng subprocess.
- Lệnh: `rung open --json` từng .zap21 và từng export zip (mỗi file 2 lần), `rung tags <zap> --csv … --json`, `rung export <zap> --html …`, `rung xref --json` cho tag tiêu biểu (S3: Motor_Run/Start_PB/Stop_PB; probe: K3_Run + 3 tag %IB/%QB), `rung diff` .zap21 vs export zip cùng project, đổi tên .zap21 thành .zip, file cắt ngắn một nửa. Script đối chiếu tự động so model zap vs model export vs manifest.json/SimaticML: inventory, interface member/kiểu/start value/comment, tag table tên/địa chỉ/kiểu/comment, routine/network/rungs/text, protected, diagnostics.
- Chưa có bản `_mod.zap21` nên diff thay đổi chủ đích: CHƯA CHẠY (pha 2 tùy chọn).

## Kết quả

| Chỉ số | S3 zap | S3 export | Probe zap | Probe export |
|---|---|---|---|---|
| programs (block) | 8 | 8 | 18 | 18 |
| data_types (UDT) | 1 | 1 | 4 | 4 |
| tags (tổng model) | 33 | 33 | 96 | 98 |
| routines | 4 | 4 | 8 | 8 |
| rungs/networks | 6 | 6 | 4 | 4 |
| text_lines | 3 | 3 | 57 | 57 |
| diagnostics error/warning/info | 0/0/1 | 0/0/0 | 0/1/2 | 0/1/0 |
| thời gian open | ~0,11 s | ~0,01–0,06 s | ~0,11–0,17 s | ~0,01–0,02 s |
| exit code | 0 | 0 | 0 | 0 |

- Nhận diện: cả hai .zap21 đều `Format: TIA Portal project`, `Software: TIA Portal V21`, CPU `6ES7 511-1AL03-0AB0`, firmware V4.1 — đúng pin rig. (Exporter manifest còn ghi plc type/order/firmware `unknown` do O-002; rung đọc được các trường này từ archive.)
- Inventory khớp manifest 100%: S3 8 block + 1 UDT + 1 tag table; probe 18 block + 4 UDT + 2 tag table. Tên từng block/UDT giống hệt hai phía.
- Tag table khớp 100% tên/địa chỉ/kiểu/comment: S3 8/8, probe 10/10 (hai bảng gộp trong model).
- Interface: S3 chênh 0. Probe chênh đúng 2: `FB_K3_Protected.enable` (Bool, input) và `secretOut` (Int, output) có trong export, không có trong model zap — xem protected dưới đây. Đây là toàn bộ chênh lệch tags 96 vs 98.
- Logic: routine/network/rungs/text_lines bằng nhau từng program cả hai mẫu. LAD instruction/operand và SCL text không có chênh lệch nào ngoài mục diff dưới đây.
- Protected: `FB_K3_Protected` trong model zap là opaque `KnowHowProtected`, tags rỗng, không lộ thân logic, không chứa hằng 42 (export cũng không). Diagnostics zap nêu tường minh: `protected-routine` (warning, đúng program) + `protected-blocks` (info: "1 block is know-how protected. They are listed by name, kind and number; their code is not read.") + `saved-state-only` (info). Nghĩa là interface của block protected không được đọc từ archive và việc đó nằm trong giới hạn đã được diagnostic công bố, không phải thiếu im lặng; nhưng interface đầy đủ chỉ có ở đường export Openness.
- Fingerprint ổn định: chạy open 2 lần, stdout giống hệt từng byte, fingerprint không đổi (S3 zap `ef51f292…`, probe zap `6a731406…`). Fingerprint zap khác fingerprint export cùng project (khác reader/model), nên fingerprint chỉ so được trong cùng một đường đọc.
- Diff chéo định dạng zap vs export: S3 exit 0, "Two versions of one program… No changes in what both readers read", 6 networks unchanged. Probe exit 1, verdict vẫn "Two versions of one program", 3 thay đổi — cả 3 là false diff giải thích được: 2 tag interface protected ở trên (chỉ export đọc) + 1 đoạn SCL 3 dòng khác nhau duy nhất ở dấu ngoặc kép quanh tên tag dạng `Tag__63933…` (zap giữ `"Tag__…"`, export bỏ ngoặc). Không có thay đổi logic thật nào bị báo, và không có thay đổi thật nào bị giấu trong hai mẫu này.
- xref/tags/html: xref exit 0 cho mọi tag thử, đúng địa chỉ (Motor_Run %Q0.0, Start_PB %I0.0, K3_Run %M100.0, tag %IB1024/%IB2047/%QB1024). `tags --csv` exit 0 (S3 1.011 byte, probe 3.197 byte); lưu ý `rung tags --json` không kèm `--csv/--xlsx` bị từ chối exit 2 "needs to know where to save" — hành vi CLI, không phải lỗi đọc. `export --html` exit 0 (S3 22.611 byte, probe 42.043 byte).
- Độ bền: đổi tên .zap21 thành .zip vẫn đọc exit 0 (nhận diện theo nội dung), fingerprint giữ nguyên. File cắt ngắn một nửa: exit 2 ngay (~0,007 s), lỗi rõ "Zip archive: refused: the zip archive is damaged: it has no end record", không crash/treo.
- Không phát hiện thiếu/sai mà không báo: mọi chênh lệch zap-vs-export đều hoặc được diagnostic nêu tên (protected, saved-state-only) hoặc hiện thành diff tường minh (ngoặc kép SCL).

## Kết luận

ĐẠT cho intake/viewer theo ngưỡng nghiêm đã chốt: inventory + tag table khớp 100% với exporter trên cả hai mẫu V21.0 base, phần không đọc được đều được diagnostics nêu tên, protected không lộ logic, file hỏng bị từ chối rõ ràng.

ĐẠT MỘT PHẦN cho diff/baseline FAT: fingerprint ổn định và diff chéo đúng verdict, mẫu không protected (S3) sạch tuyệt đối; nhưng project có know-how-protected hoặc tên tag cần ngoặc kép (probe) sinh false diff khi so chéo zap-vs-export. Baseline FAT khóa bằng fingerprint zap-so-zap (cùng đường đọc) là dùng được; so chéo hai đường đọc thì chưa đủ sạch để làm bằng chứng tự động. Diff thay đổi chủ đích CHƯA CHẠY (chưa có bản _mod).

Giới hạn bằng chứng: hai project tổng hợp nhỏ, LAD/SCL, không GRAPH/FBD/CEM/ProDiag/safety, không project khách hàng lớn. Kết luận chỉ có giá trị cho dạng mẫu đã đo trên V21.0 base + rung 0.1.0.

## Quyết định đề xuất

- Tích hợp rung làm **sidecar CLI JSON** ghim version 0.1.0 (verify checksum khi đóng gói, test hồi quy bằng .zap21 mẫu tổng hợp giữ ngoài repo/fixture riêng), cho intake archive + program viewer + xref + diff tư vấn. Không viết lại parser TypeScript; WASM để sau nếu cần preview phía browser không đưa file lên server.
- Exporter Openness vẫn là nguồn chuẩn cho bằng chứng FAT và interface block protected; rung không thay thế.
- Khi dùng diff: ưu tiên zap-so-zap; diff chéo định dạng phải hiển thị cảnh báo false diff đã biết (protected interface, ngoặc kép tên tag) thay vì kết luận tự động.
- Mở OQ cho hai false diff trên (theo dõi bản rung mới), không sửa kỳ vọng để che.

## Việc tiếp theo

1. Pha 2 tùy chọn: bản `_mod.zap21` sửa 1 hằng số + 1 comment để kiểm diff thay đổi chủ đích (kỳ vọng đúng 1 logic + 1 tài liệu).
2. Mẫu lớn hơn/có GRAPH-FBD-safety trước khi mở rộng phạm vi kết luận.
3. Phase tích hợp intake/viewer vào wizard M6/vendor registry M10+ theo quyết định trên, kèm checklist hardening zip/XML của rung cho zip import.

## Phụ lục 2026-12-23 — diff `_mod.zap21` thật (X-013)

ĐÃ CHẠY trên rig của anh Tiến + VM: copy `VCS_S3_Openness_V21` thành bản `_mod`, sửa đúng 1 hằng số logic **10 → 11** ở pin B của `FC_Calc` trong `Main` (OB1, cạnh `Tag_5`) và thêm comment network **"S10 mod diff test"**, compile 0 lỗi, Save, Archive `VCS_S3_Openness_v21_mod.zap21` (434.201 byte; bản gốc 437.488 byte). File không commit vào repo.

- `rung open --json` bản `_mod` exit 0, counts không đổi (programs 8, data_types 1, tags 33, routines 4, rungs 6, text_lines 3, diagnostics info 1); fingerprint gốc `ef51f292…d11b66` → `_mod` `77a39892…be69`, khác nhau đúng kỳ vọng.
- `rung diff` gốc → `_mod` exit 1 (có thay đổi): đúng **1 change category logic**, "The pin B of FC_Calc \"Tag_5\" changed from 10 to 11", `Main/Main/rung 2`, 5 networks unchanged, verdict "Two versions of one program". Chiều ngược `_mod` → gốc exit 1, đúng 11 → 10, cảnh báo thứ tự thời gian đúng. Không false diff logic nào.
- **PHÁT HIỆN QUAN TRỌNG — comment network không được đọc:** "S10 mod diff test" không xuất hiện trong model rung (grep 0 lần trong open/diff JSON, `comment=null` cả hai phía) và diff không báo thay đổi tài liệu; diagnostics cũng không nêu tên việc không đọc network comment. Đây là thiếu mà không báo, khác hẳn protected ở phần chính.

Kết luận cập nhật: điều kiện tiên quyết P6.8.3 về **diff logic thật ĐẠT** — diff `.zap21`-so-`.zap21` bắt đúng thay đổi hằng số, sạch false diff, cả hai chiều. **Diff comment network KHÔNG ĐẠT**: network comment LAD không được rung 0.1.0 đọc từ `.zap21` và không có diagnostic nêu tên, nên diff tài liệu qua rung chưa dùng làm bằng chứng và không kết luận đạt trọn "1 logic + 1 tài liệu". Rung vẫn chỉ intake/tư vấn; exporter Openness vẫn là nguồn chuẩn FAT. Theo dõi ở docs/open-questions.md/OQ-621 (phần comment còn mở) và docs/open-questions.md/OQ-632.
