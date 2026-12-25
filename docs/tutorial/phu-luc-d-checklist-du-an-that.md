# Phụ lục D — Checklist dự án thật: dữ liệu cần chuẩn bị, FAT và giới hạn

## Mục lục

- [Cách dùng checklist này](#cách-dùng-checklist-này)
- [1. Dữ liệu đầu vào cần chuẩn bị](#1-dữ-liệu-đầu-vào-cần-chuẩn-bị)
- [2. Dựng dự án và mô hình](#2-dựng-dự-án-và-mô-hình)
- [3. Kiểm chứng trước FAT](#3-kiểm-chứng-trước-fat)
- [4. Chuẩn bị và chạy FAT](#4-chuẩn-bị-và-chạy-fat)
- [5. Gói bàn giao và lưu trữ](#5-gói-bàn-giao-và-lưu-trữ)
- [6. Đào tạo và vận hành](#6-đào-tạo-và-vận-hành)
- [Giới hạn phải ghi vào hồ sơ](#giới-hạn-phải-ghi-vào-hồ-sơ)

Checklist in được cho một dự án thật đi từ dữ liệu đầu vào tới gói
FAT. In trang này (hoặc chép vào hồ sơ dự án) và tick từng mục kèm
người chịu trách nhiệm + ngày; mục không áp dụng ghi **N/A + lý do**,
không để trống. Checklist này tổng hợp điều kiện tiên quyết của các
chương 2–21 — nó không thay procedure FAT của dự án, không thay
quy trình chất lượng của công ty, và tick đủ không tự nó là nghiệm
thu.

## Cách dùng checklist này

- Mỗi mục tick khi có **bằng chứng chỉ được**: file, baseline id,
  run id, gói FAT verify xanh, biên bản ký — không tick theo trí nhớ.
- Dữ liệu thật của khách/hiện trường không đưa vào bộ training/
  fixture dùng chung; dự án thật nằm trong workspace của hiện
  trường, backup theo chương 21.
- Mục ghi mã X- là dữ liệu thật còn chờ trong chương trình VCS
  (IO/SCADA/historian/mô hình 3D…): chưa có dữ liệu thì ghi rõ phần
  kiểm chứng nào bị giới hạn, dùng fixture synthetic chỉ để kiểm cơ
  chế và ghi nhãn synthetic trong hồ sơ.

## 1. Dữ liệu đầu vào cần chuẩn bị

- [ ] IO list chính thức (Excel/CSV) đúng revision: tag, địa chỉ,
  kiểu, range kỹ thuật, đơn vị, mô tả, equipment; người cấp + ngày
  + revision ghi vào sổ nguồn (chương 3).
- [ ] Ma trận C&E chính thức + profile import (`ce-profile.yaml`
  khớp header thật của file); cause/effect/cell đếm được và đối
  chiếu bản giấy ký duyệt (chương 12).
- [ ] Chương trình PLC: export Openness/SimaticML đúng version TIA
  của dự án (nguồn chuẩn FAT) và/hoặc archive `.zap21` cho intake
  tư vấn (chương 6–7). Ghi rõ version TIA/PLCSIM/firmware CPU đích.
- [ ] Tag table SCADA/HMI thật nếu đối chiếu nhất quán A/B/C
  (X-012 mẫu SCADA thật): cột mapping kiểm từng cột, không tin
  profile gợi ý synthetic (chương 3, 5).
- [ ] Danh sách thiết bị + topology dòng vật liệu/signal/interlock;
  thông số plant (thời gian chạy/dừng, trip, reset) từ datasheet/
  hiện trường, không lấy mặc định mẫu (chương 4).
- [ ] Alarm list/philosophy: lớp alarm, ngưỡng, deadband, shelve,
  ack write-back nếu có (chương 10).
- [ ] Màn HMI/symbol/faceplate yêu cầu + signals MEM
  (hmiStart/hmiStop/…) và xác nhận chương trình PLC khách có đọc
  MEM hay không (chương 11).
- [ ] Requirements kiểm chứng (ID, nội dung, nguồn) để truy vết
  test/C&E/FAT (chương 5, 13).
- [ ] Dữ liệu historian quá trình nếu hiệu chỉnh process model
  (X-010): khoảng thời gian, chu kỳ mẫu, mapping tag/đơn vị, chất
  lượng dữ liệu; chưa có thì ghi mô hình chưa hiệu chỉnh, không
  `modelApproved` (chương 4, 20).
- [ ] Mô hình 3D hiện trường nếu dùng twin vận hành (X-011): GLB tự
  chứa không Draco/meshopt/KTX2, tên node ổn định/duy nhất, tỉ lệ
  đo `scene.measure` có căn cứ, ngân sách scene đạt (chương 19).
  Chưa có thì twin chỉ synthetic định hướng, ghi rõ trong hồ sơ.
- [ ] Kịch bản đào tạo + action map theo thiết bị/alarm thật của dự
  án; quyết định modelApproved do kỹ sư quá trình ký tên/ngày nếu
  chấm official (chương 20).

## 2. Dựng dự án và mô hình

- [ ] Workspace dự án thật tách khỏi workspace học tập; serve đúng
  thư mục, vai engineer cho người dựng, token vai cấp riêng từng
  người khi mở LAN (chương 2, 21).
- [ ] Import IO/C&E qua sổ nguồn với preview diff đọc trước commit;
  diagnostic import xử lý ở nguồn gốc, không tạo dữ liệu giả dập mã
  (chương 3, phụ lục B).
- [ ] Equipment/topology/process gán xong; gợi ý tự động đã rà tay
  từng mục nhận/loại; Problems còn lại có allowlist lý do từng nhóm
  như mẫu crusher, không suppress lặng (chương 4–5).
- [ ] Nhất quán A/B/C chạy và xử lý: hiện diện, địa chỉ, kiểu/độ
  rộng, đơn vị, range; design review DR-001…012 finding đã sửa hoặc
  chấp nhận rủi ro có người ký (chương 5).
- [ ] Controller: SoftPlc/adapter/comms cấu hình đúng đích; phần cần
  PLCSIM/PLC/rig thật ghi lịch kiểm riêng, không kết luận từ mô
  phỏng nội bộ (chương 6). Diff rung chỉ tư vấn; bản chuẩn FAT từ
  Openness export.
- [ ] Pack dùng trong dự án ghim `packs.lock.yaml` (source +
  version + hash), nguồn pack tin cậy, ghi giới hạn chưa PKI
  (chương 4, 21).
- [ ] Alarm/HMI/faceplate/kiosk dựng xong; symbol import qua
  sanitizer; faceplate lệnh nguy hiểm confirm hai bước đã thử trên
  mô phỏng (chương 10–11).

## 3. Kiểm chứng trước FAT

- [ ] Test sinh từ C&E + template/sequence rà UNBOUND: ô nào chưa
  bound có lý do và kế hoạch, không tính đạt lặng (chương 12–13).
- [ ] Suite test chạy trên baseline dự kiến khóa; FAIL/ERROR xử lý
  nguyên nhân gốc, không sửa kỳ vọng cho xanh khi chưa có nguồn sự
  thật (chương 13).
- [ ] Coverage đọc theo lớp chứng minh (PASS thật), không chỉ số
  test sinh ra; ngưỡng coverage/gate của dự án ghi rõ (chương 13).
- [ ] Kiểm chứng nâng cao theo rủi ro: equivalence khi đổi logic,
  mutation cho logic trọng yếu, consistency sâu trước khóa baseline
  (chương 14). Kết quả best-effort/controller ngoài ghi nhãn rõ,
  không nâng thành tất định.
- [ ] Capstone trọn workflow chạy lại từ đầu trên bản sao sạch:
  mở dự án → chạy → tiêm lỗi → alarm → test → báo cáo (chương 15).
- [ ] Baseline tạo + khóa khi gate đạt/waived tường minh; cây định
  nghĩa sạch so baseline (không dirty) tại thời điểm khóa
  (chương 16).

## 4. Chuẩn bị và chạy FAT

- [ ] Procedure FAT (auto/manual/measure) validate đạt: test/set/
  requirement tham chiếu không treo, bước measure có quantity/unit/
  biên, bước evidenceRequired rõ bằng chứng phải đính (chương 16).
- [ ] Loop-check/SAT sinh từ tag/equipment đã rà phạm vi tín hiệu
  thật sẽ kiểm tại hiện trường (chương 16).
- [ ] Phiên FAT gắn baseline khóa + snapshot procedure; cây dirty
  giữa phiên là dừng ghi kết quả, xử lý bằng khôi phục baseline
  hoặc phiên delta trên baseline mới (chương 17).
- [ ] Vai FAT rõ người: engineer chạy/quản phiên, witness tự xác
  nhận bước witnessRequired và ký vai witness, instructor chỉ xem,
  trainee không vào FAT. Ký lite không PKI — hồ sơ giấy/quy trình
  công ty vẫn theo quy định nghiệm thu hiện hành (chương 17, 21).
- [ ] Bước auto chỉ nhận kết quả từ run đã đóng đúng baseline;
  manual `na` có lý do; measure nhập giá trị + đơn vị, hệ thống kết
  luận pass/fail; fail bắt buộc có punch (chương 17).
- [ ] Punch severity A/B/C có người nhận + hạn; cổng ký chặn khi
  còn punch A mở chưa waived còn hạn; deviation duyệt bởi người
  khác người tạo (chương 17).
- [ ] Delta-retest sau sửa lỗi: phiên delta từ phiên đã đóng, phạm
  vi retest theo impact, không sửa kết quả cũ (chương 17).

## 5. Gói bàn giao và lưu trữ

- [ ] Gói FAT build từ phiên đã ký/đóng; verify gói không DB trên
  máy/thư mục sạch cho kết quả đạt; thử sửa 1 byte trong bản sao
  gói phải verify đỏ (chương 18).
- [ ] Ghi giới hạn mỏ neo hash: gói tự chứa hash nội bộ, chưa mỏ
  neo hash ngoài gói (OQ-594) — lưu hash gói ở hệ thống hồ sơ độc
  lập của công ty nếu cần chống sửa đồng bộ.
- [ ] Báo cáo FAT/SAT/loop-check xuất đúng template/revision, số
  liệu khớp gói; báo cáo không thay gói bằng chứng gốc (chương 18).
- [ ] Backup: zip từng dự án (đọc cảnh báo loại trừ bí mật) + chép
  workspace khi dừng server + thử khôi phục mở dự án kiểm Problems;
  `workspace.yaml` cất riêng như bí mật (chương 21).
- [ ] Lưu trữ dài hạn: phiên bản app/commit, baseline id, gói FAT +
  hash ngoài, procedure revision, dữ liệu đầu vào revision — đủ để
  người khác verify lại sau nhiều năm mà không cần máy gốc.

## 6. Đào tạo và vận hành

- [ ] Kịch bản đào tạo validate đạt; phiên practice/official ghi
  nhãn đúng; official chỉ khi `modelApproved` do engineer duyệt
  kèm tên/ngày (chương 20).
- [ ] Giảng viên biết timeline không tự tiêm khi due; kế hoạch buổi
  học có người kích hoạt mốc, freeze/checkpoint, debrief + kiểm
  chứng hash lưu hồ sơ lớp (chương 20).
- [ ] Token vai cấp riêng từng người qua kênh riêng, không chia sẻ
  token engineer, không dán token vào tài liệu/ảnh; máy dùng chung
  xóa token + đóng tab + khóa máy (chương 21).
- [ ] Mở LAN: token vai cấu hình trước khi bind ngoài loopback,
  HTTPS cả cặp cert/key, tường lửa phạm vi mạng hiện trường; PWA
  chỉ là vỏ giao diện, server local vẫn phải chạy (chương 21).
- [ ] Kế hoạch cập nhật: phiên bản mới kiểm trên bản sao + baseline
  so sánh trước khi áp dự án đang nghiệm thu; tutorial/changelog
  đối chiếu commit đóng băng (phụ lục G).

## Giới hạn phải ghi vào hồ sơ

Tick các mục trên không xóa các giới hạn sau; ghi chúng vào hồ sơ
FAT/đào tạo của dự án khi liên quan:

- [ ] Twin 3D read-only, không bằng chứng FAT; GLB synthetic nếu
  X-011 chưa có; rotate mở muộn thiếu lịch sử (OQ-685); internal
  không giấu hình học và witness đọc nội dung pack còn OQ-688.
- [ ] Diff rung intake chỉ tư vấn, không đọc comment LAD, protected
  là unknown-protected; Openness export là nguồn chuẩn FAT.
- [ ] PID_Compact trong VCS (`PID-W001`) không là bằng chứng FAT
  hãng; process/shadow chưa hiệu chỉnh (`PRC-W001`) không dùng FAT/
  training official.
- [ ] Ký FAT lite + witness tự xác nhận không phải PKI/chữ ký pháp
  lý; training official không phải chứng chỉ; debrief khớp hash
  chỉ chứng minh không sửa ngoài hệ thống.
- [ ] Pack chưa PKI (`PCK-W001`); gói FAT chưa mỏ neo hash ngoài
  gói (OQ-594); roles-lite không phải xác thực doanh nghiệp.
- [ ] Phần chưa kiểm trên rig/GPU/tablet/PLC thật liệt kê riêng với
  lịch kiểm; waiver OQ-690 (GP e2e/kiểm toán/Electron) chưa đóng
  nếu hồ sơ nhắc tới các cổng đó.
