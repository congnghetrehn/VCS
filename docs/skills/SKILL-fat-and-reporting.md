# SKILL — FAT, bằng chứng và báo cáo

## Mục lục

- [1. Nguyên tắc bất biến](#1-nguyên-tắc-bất-biến)
- [2. Quy trình FAT là định nghĩa trong git](#2-quy-trình-fat-là-định-nghĩa-trong-git)
- [3. Phiên, snapshot và baseline](#3-phiên-snapshot-và-baseline)
- [4. Kết quả từng loại bước](#4-kết-quả-từng-loại-bước)
- [5. Evidence](#5-evidence)
- [6. Punch, deviation, waiver](#6-punch-deviation-waiver)
- [7. Vai trò](#7-vai-trò)
- [8. Báo cáo và gói FAT](#8-báo-cáo-và-gói-fat)
- [9. Lỗi hay gặp](#9-lỗi-hay-gặp)
- [10. Checklist tự kiểm](#10-checklist-tự-kiểm)

> Dùng khi: làm procedure/phiên/kết quả/punch/deviation/evidence/báo cáo FAT-SAT-loop-check (M6.3, P6.3.7 trở đi). Nguồn sự thật: docs/specs/M6-webapp-spec.md/§9.8–§9.11, docs/AMENDMENTS.md/F, docs/plans/P6.3.7.md. Skill không thay spec; mâu thuẫn thì spec/AMENDMENTS thắng.

## 1. Nguyên tắc bất biến

- Kết quả FAT, chữ ký, baseline đã khóa, audit log, punch history là **chỉ-thêm**: không UPDATE/DELETE kể cả qua công cụ ngoài (trigger DB là hàng rào cuối). Muốn khác: bản ghi mới `supersedes` bản cũ, deviation có người duyệt, hoặc waiver có lý do/vai/hạn — mọi đường đều để vết.
- **Định nghĩa** (procedure, punch config) nằm ở file/git; **kết quả/bằng chứng** nằm ở DB + artifact `.vcs/`, xuất qua gói FAT có hash. Không ghi kết quả vào YAML định nghĩa, không ghi định nghĩa vào DB làm nguồn thật.
- Sai im lặng nguy hiểm hơn lỗi ồn ào: thiếu evidence/baseline/run thì **chặn kèm diagnostic có mã + hướng sửa**, không tự điền mặc định cho qua.
- Wall time chỉ gắn nhãn hiển thị/audit; thứ tự sự kiện mô phỏng theo sim time.

## 2. Quy trình FAT là định nghĩa trong git

- `fat/procedures/*.yaml`, schema **strict** (trường lạ = lỗi, không bỏ qua). `version` nguyên tăng khi nội dung đổi; hash = sha256 bytes tệp.
- Loại bước đóng: `manual | measure | auto | note | gate`. `gate` dùng tập luật đóng đếm được (vd `punch.openA == 0`) — **không eval** biểu thức tùy ý từ YAML.
- Validate ngữ cảnh trước khi lưu: test/set/requirement treo là lỗi chặn lưu, nêu id treo + bước chứa nó. Pattern requirement (`CE-*`) phải khớp ít nhất một requirement thật.
- Import Excel đi qua staging: tệp gốc vào sổ nguồn, wizard mapping cột, preview + diagnostics, commit mới ghi YAML. Không ghi một phần khi mapping lỗi; không đoán cột theo vị trí khi mapping chưa khai.
- Mẫu FAT công ty thật chưa có (docs/OWNER-INBOX.md/X-009): fixture tổng hợp phải ghi rõ là tổng hợp, không khẳng định khớp mẫu thật.

## 3. Phiên, snapshot và baseline

- Tạo phiên = chụp **snapshot bất biến** procedure đã mở rộng (bước `auto` select thành bước con từng test) vào artifact + hash. Procedure sửa sau đó không đổi phiên đã tạo; muốn theo bản mới thì tạo phiên mới (delta ghi `parent_session_id`).
- `ready` bắt buộc baseline **khóa** và cây định nghĩa sạch so baseline (definition hash khớp). Thiếu baseline/dirty → chặn, nêu tệp lệch.
- Đang chạy mà cây lệch baseline: cờ vô hiệu hiện rõ + **chặn ghi kết quả** tới khi sạch lại. Không tự gắn baseline khác giữa phiên, không ghi kết quả "tạm" rồi hợp thức hóa sau.
- FSM phiên: `draft → ready → running → completed → signed → closed`. Chuyển sai thứ tự là lỗi có mã, không nhảy trạng thái im lặng.

## 4. Kết quả từng loại bước

- `auto`: kết quả do hệ thống ghi từ run thuộc **đúng baseline của phiên**; người không sửa tay trạng thái. Run sai baseline/chưa đóng/thiếu test → chặn nêu lý do. Muốn khác kết quả auto: deviation.
- `measure`: người nhập giá trị + đơn vị khớp khai báo; **hệ thống** kết luận pass/fail theo min/max (biên inclusive), lưu giá trị gốc trong `value_json`.
- `manual`: pass/fail/na/deferred; `na` bắt buộc lý do. `note`: chỉ ghi nhận, không tính cổng.
- `evidenceRequired: true` mà thiếu evidence → không pass được (fail/deferred vẫn ghi được kèm punch/lý do theo luật).
- **Fail bắt buộc punch**: ghi fail và tạo/liên kết punch cùng một giao dịch; không có trạng thái fail "mồ côi" chờ bổ sung sau.
- Ghi lại kết quả = bản mới `supersedes` bản hiện hành cùng bước; lịch sử bước hiện đủ mọi bản, bản hiện hành là bản không bị supersede.

## 5. Evidence

- Evidence là artifact content-addressed (sha256 = id): ảnh chụp, trace snapshot, bảng tag, tệp đính kèm. `evidence_json` giữ artifact id + tên/mime/size; nội dung không nhúng base64 vào DB.
- Trần kích thước + kiểm mime ở biên; tệp vượt trần bị từ chối tường minh, không cắt cụt im lặng.
- Evidence gắn với kết quả/punch cụ thể; xóa evidence đã gắn vào kết quả là phá bằng chứng — không có đường xóa.

## 6. Punch, deviation, waiver

- Severity A/B/C mặc định spec; `fat/punch.yaml` tùy chọn cấu hình nhãn/thứ tự. Config sai schema → lỗi chặn dùng, không lặng lẽ quay về mặc định.
- FSM punch: `open → in-progress → fixed → verified → closed`; `waived` là nhánh riêng bắt buộc lý do + vai engineer + hạn. Waiver hết hạn hiện cảnh báo, không tự đổi trạng thái. Mọi chuyển/comment/evidence ghi `punch_history` chỉ-thêm.
- Deviation: tạo trên kết quả hiện hành kèm lý do; duyệt/từ chối **một lần** bởi engineer khác người tạo; không đổi trạng thái gốc — báo cáo hiện cả gốc lẫn deviation.
- Cổng: không `completed` khi còn bước bắt buộc notrun/fail chưa punch; không `signed` khi còn punch A mở chưa waived còn hạn.

## 7. Vai trò

- Engineer quản procedure/session/punch, duyệt deviation/waiver. Witness tạo punch, bình luận, xác nhận chứng kiến bước `witnessRequired` — không sửa kết quả/procedure. Instructor xem giới hạn chỉ-đọc. Trainee không vào FAT (403).
- Server ép quyền mọi API; ẩn nút ở UI không thay kiểm quyền. Actor là nhãn tự khai (roles-lite), ghi audit mọi thao tác ghi.

## 8. Báo cáo và gói FAT

- Báo cáo/gói (P6.3.9) đọc từ snapshot + kết quả hiện hành + lịch sử + punch + deviation + baseline + evidence hash; tất định theo đầu vào, không script trong mẫu.
- Số liệu trong báo cáo phải truy được về bản ghi gốc (run id, artifact id, baseline hash); thiếu dữ liệu hiện "thiếu" tường minh, không điền 0 giả.
- Chữ ký lite (P6.3.8) hiển thị kèm tuyên bố giới hạn; không giả chữ ký số doanh nghiệp.

## 8b. Loop-check/SAT (P6.3.10)

- Sinh checklist từ tag `signal.kind` DI/DO/AI/AO + equipment; AI/AO điểm 0/50/100% kỳ vọng raw+eng từ scaling, DI/DO OFF/ON polarity NC đảo kỳ vọng. Thiếu tủ/module/kênh/terminal/polarity = cảnh báo tường minh; thiếu scaling = UNBOUND không pass được; không bịa giá trị.
- Dung sai analog mặc định 1% span, cấu hình `fat/loopcheck.yaml`, biên inclusive; hệ thống tự kết luận từng điểm/dòng, người không chọn pass/fail. Provenance `manual-entry|live-tag|imported`; **không tự force DO/AO**. Fail bắt buộc punch; bulk chỉ dòng tick + xác nhận; `na` bắt buộc lý do.
- Import Excel staging preview→commit bổ sung tủ/module/kênh/terminal, lỗi từng dòng, tệp gốc vào sổ nguồn. Báo cáo/gói kind `loopcheck|sat`, chưa complete chỉ DRAFT; điểm đo loop nằm trong content hash ký lite.
- Giới hạn: mẫu công ty X-009 chưa có (fixture crusher), chưa kiểm rig PLCSIM/TIA/SCADA thật, live-tag là giá trị chụp kèm tham chiếu chưa nối PLC trực tiếp đã kiểm chứng.

## 9. Lỗi hay gặp

| Lỗi | Hậu quả | Chống |
|---|---|---|
| Sửa kết quả tại chỗ | Mất bằng chứng FAT | Chỉ-thêm + supersedes + trigger |
| Phiên đọc procedure sống | Quy trình đổi giữa phiên | Snapshot artifact + hash lúc tạo |
| Auto ghi tay pass | Bằng chứng giả | Chỉ từ run đúng baseline |
| Fail không punch | Lỗi trôi khỏi theo dõi | Cùng giao dịch, chặn nếu thiếu |
| Dirty vẫn ghi kết quả | Kết quả không thuộc baseline | Cờ vô hiệu + chặn ghi |
| Eval gate rule tùy ý | YAML thành code | Tập luật đóng parse chặt |
| Import Excel ghi thẳng | Mapping sai thành định nghĩa | Staging preview→commit |
| Waiver không hạn/vai | Miễn trừ vĩnh viễn im lặng | Lý do + engineer + hạn + audit |

## 10. Checklist tự kiểm

- [ ] Mọi đường ghi kết quả/punch/deviation có audit + kiểm vai ở server?
- [ ] Snapshot/hash/baseline kiểm lại ở từng lần ghi, không chỉ lúc tạo phiên?
- [ ] Diagnostic mới đăng ký catalog + có test phát ra mã?
- [ ] Test tính tay cho FSM/cổng/measure biên, không chép kỳ vọng từ implementation?
- [ ] Giới hạn (mẫu thật chưa có, ký lite, program khai) hiện rõ trong UI/docs?
