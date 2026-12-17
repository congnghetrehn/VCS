## 2026-12-17 11:01 +07 — anh Tiến
side chat này dùng để rà lại các open question còn mở của dự án vcs. Em ktra file open-questions.md và xem cái nào em tự quyết được thì quyết luôn (anh đồng ý). Cái nào phải cần anh (ví dụ type C) thì liệt kê ra để anh cùng em giải quyết dần

## 2026-12-17 11:01 +07 — Charmy_03
Dạ anh, em Mi đang rà trên `develop` mới nhất (`dd53853`) ạ: **112 OQ còn mở / 473 mục**. Em chia 6 dải kiểm chéo với code, spec, `docs/OWNER-INBOX.md` và `docs/STATE.md` để tránh đóng oan mục chỉ “trông đã xong”.

Mục nào đủ bằng chứng và thuộc quyền tự quyết, em sẽ quyết/đóng và ghi vào docs đưa PR lên `develop`. Mục tier C, cần rig/dữ liệu thật hoặc cần anh chọn hướng, em gom theo chủ đề kèm lựa chọn A/B + đề xuất mặc định để anh quyết dần, không hỏi rời từng mục ạ.

## 2026-12-17 11:03 +07 — anh Tiến
Mỗi question được chốt thì lập danh sách việc tương ứng bị ảnh hưởng bởi OQ đó và ghi ra file cần làm. Sau đó em tiến hành làm dần nhé

## 2026-12-17 11:03 +07 — Charmy_03
Dạ, em Charmy đã bổ sung đúng quy trình đó vào đợt rà soát rồi ạ. Mỗi OQ chốt xong sẽ có danh sách việc bị ảnh hưởng đi kèm: docs/spec nào phải sửa, code/module nào bị chạm, test/gate nào phải chạy, còn follow-up rig/dữ liệu gì không. Mục không còn việc kỹ thuật em ghi rõ “chỉ đóng hồ sơ” kèm bằng chứng, không để anh đoán.

Em đã tạo file cần làm bản làm việc, bản chính thức sẽ đưa vào repo ở `docs/plans/open-questions-resolution-todo.md` cùng PR ghi quyết định đợt đầu. Việc trong file chia 3 nhóm: tự làm ngay, chờ anh quyết, chờ rig/dữ liệu thật; mục chưa chốt em không lập task triển khai trước. Rà soát xong em làm dần theo đợt nhỏ, gate xanh mới merge ạ.

## 2026-12-17 11:06 +07 — Charmy_03
Rà xong rồi anh, kết quả gọn hơn em tưởng ạ. Trong 112 OQ còn mở: 73 mục đóng ngay được (phần lớn là trạng thái cũ chưa cập nhật — mặc định đã triển khai + có test, hoặc anh đã duyệt ở R-017/G3), 11 mục em tự quyết kèm sửa docs/code nhỏ, 6 bug/gap tự sửa, 20 mục tách phần (đóng phần xong, giữ điểm chờ rig/dữ liệu), 2 mục chờ rig nguyên vẹn. Cộng 12 mục hygiene chuẩn hóa thành đã đóng.

File cần làm đã lập đủ: 17 task tự làm theo 3 đợt + 2 backlog, 3 mục chờ anh, 5 mục chờ rig/dữ liệu. Em đang làm đợt 1 luôn: PR docs đóng 85 mục + phần đóng của các mục tách phần, sửa docs stale, đưa todo chính thức vào repo. Gate xanh em merge rồi làm tiếp đợt code nhỏ.

Chỉ còn 2 quyết định thật sự cần anh:
- Q1 (OQ-416 điểm 13): tab Security giữ read-only, đổi policy bằng comms.yaml + restart (A, em đề xuất) hay làm edit qua UI kèm auth/audit (B)?
- Q2 (OQ-453): sửa spec gác --compile/--include sources thành "chưa hỗ trợ, từ chối rõ ràng" (A, em đề xuất, khớp sản phẩm hiện tại) hay giữ cam kết rồi probe/implement trên rig (B)?
Ngoài ra R-018/R-019 chờ anh tick duyệt-sau khi tiện, không chặn việc nào. Phần chờ rig em gom thành 1 buổi TIA/PLCSIM gộp + X-004/X-005/X-002 như cũ ạ.

## 2026-12-17 11:10 +07 — anh Tiến
Chốt A cả Q1 và Q2

## 2026-12-17 11:10 +07 — Charmy_03
Dạ, em Charmy ghi quyết định A cả hai vào đợt 1 đang làm luôn ạ: OQ-416 đóng trọn với tab Security read-only (đổi policy bằng comms.yaml + restart), OQ-453 đóng sau khi sửa spec M5 §8.2 gác --compile/--include sources thành chưa hỗ trợ, từ chối rõ ràng. Hai mục chờ anh trong todo em tick xong, chỉ còn R-018/R-019 duyệt-sau khi anh tiện ạ.

## 2026-12-17 11:21 +07 — Charmy_03
Đợt 1 xong phần implement rồi anh: PR #132 đóng 95 mục (73 đóng ngay + 12 hygiene + 7 quyết docs + OQ-067 perf + OQ-416/OQ-453 theo A anh vừa chốt), còn mở 31/473. Todo chính thức đã vào docs/plans/open-questions-resolution-todo.md, tick xong T-OQ-001/002/003/C5/B1/B2. Gate local: lint/typecheck/depcheck sạch, test full 5048 passed/1 skipped, review:cheats sạch. CI trên PR đang chạy, em canh xanh rồi merge develop luôn, xong làm tiếp đợt 2 code nhỏ (T-OQ-004…009).

Một đính chính nhỏ: --include sources thực tế exit 1 kèm warning skipped, chỉ --compile exit 2; spec em ghi đúng hành vi thật thay vì ghi cả hai exit 2 như lúc báo anh ạ.

## 2026-12-17 11:24 +07 — Charmy_03
CI xanh hết rồi anh (check/test/integration/e2e pass), em Charmy merge PR #132 vào develop xong, develop ở 34b977a. Đợt 1 khép: còn mở 31/473 OQ. Em làm tiếp đợt 2 luôn: T-OQ-004…009 (test VERSION, log warning lúc serve, đếm mạng rỗng, hint COM-I001, checker import sâu, nối dây migrateProject), mỗi task một commit, gate đầy đủ rồi PR như cũ ạ.

## 2026-12-17 11:51 +07 — Charmy_03
Đợt 2 xong phần implement anh ạ: PR #133, 6 commit T-OQ-004…009, OQ còn mở 31 xuống 25/473. Gate local sạch; test full 5059 passed, 1 fail là flake OQ-055 đã biết, chạy lại riêng file đó 26/26 xanh, không sửa kỳ vọng. CI đang chạy, em Mi canh xanh rồi merge.

Một lệch kế hoạch em báo rõ: checker import sâu bắt được 1 import tương đối xuyên package có chủ đích (conformance target-fake import fixture fake-bridge của comms). Em khai allowlist tường minh kèm lý do trong check-cheats.allow.json, không nới im lặng; phần còn lại 0 vi phạm ạ.

## 2026-12-17 11:55 +07 — Charmy_03
CI xanh, em Charmy merge PR #133 vào develop xong (418deff), còn mở 25/473 OQ. Em làm tiếp đợt 3a phần importers: T-OQ-010 header TIA không cần profile tay, T-OQ-011 hòa điểm role không gán im lặng, T-OQ-012 XLSX cell comment không crash. Riêng T-OQ-011 có thể đổi số acceptance X-003 199/199, em sẽ ghi rõ số mới nếu đổi, không sửa kỳ vọng im lặng ạ.

## 2026-12-17 11:56 +07 — anh Tiến
em nhắc lại OQ-55 có vấn đề gì nhỉ? Flake là gì? A thấy bị dính tới xuyên suốt rất nhiều test về sau. Làm sao để đóng điểm này

## 2026-12-17 11:56 +07 — Charmy_03
Flake là test lúc xanh lúc đỏ trên cùng một code, không tất định, thường do thời gian/mạng/tải máy. OQ-055 gốc là chuyện đo drift event loop, đã đóng 24/11; từ 02/12 các test OPC UA đỏ thất thường bị ghi nối vào cùng mã này thành "họ OQ-055" và dùng làm ngoại lệ khi merge, nên nó dính xuyên suốt mà không ai sở hữu việc sửa gốc. Thủ phạm chính là test batch-write: chờ PLC giả nhận dữ liệu rồi kiểm tra ngay số đo rtt/dirtyCount, trong khi phía client chưa kịp ghi nhận hoàn thành dưới tải; cộng thêm vài test timeout 5 giây dùng mạng/timer thật. Em đã mở task T-OQ-020 và cho sửa song song: chờ đúng điều kiện hoàn thành thay vì kiểm tra ngay, rà sleep cố định, chạy lặp nhiều lần + full suite chứng minh, rồi ghi vào OQ-055 là từ nay không dùng ngoại lệ flake cho các test này nữa ạ.
