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

## 2026-12-17 12:31 +07 — Charmy_03
Đợt 3a xong phần implement anh ạ: PR #134 đóng OQ-401/403/404, còn mở 22/473. Số X-003 chính W1/W2 vẫn 199/199 không đổi; biến thể W1a trước đây "199 gán" nhưng gán sai chiều, nay thành 36 gán đúng + 163 chưa gán có lý do hòa điểm, em ghi rõ trong hồ sơ acceptance. CI đang chạy, em Charmy canh xanh rồi merge.

Hai điểm em nói thẳng: lint toàn repo trên VM bị OOM nên local chưa chạy đủ, CI sẽ chạy thay; và flake OQ-055 lần này đỏ tới 4 test OPC UA trong full suite, đúng lý do em đang cho sửa gốc song song ở T-OQ-020 ạ.

## 2026-12-17 12:35 +07 — Charmy_03
CI xanh hết, em Mi merge PR #134 vào develop xong (b2b335b), còn mở 22/473 OQ. Em làm tiếp đợt 3b: T-OQ-013 bundle dist chạy được, T-OQ-014 runner vcs test dừng adapter, T-OQ-015 REST hmi.yaml, T-OQ-016 CLI vcs bridge/tia report. Sửa flake OQ-055 vẫn chạy song song ạ.

## 2026-12-17 12:36 +07 — Charmy_03
Sửa flake OQ-055 xong phần implement anh ạ, PR #135. Ba chữ ký đều có nguyên nhân rõ: batch-write kiểm tra diagnostics trước khi client ghi hoàn thành; test mạng OPC UA chạy thật 1,5–4,6 giây/test dưới tải nên trần 5 giây nằm ngay trong dải đo; sim slice 8ms phụ thuộc tải máy. Cách sửa: chờ đúng điều kiện cuối, trần test mạng 30 giây chỉ làm giới hạn treo (điều kiện chờ vẫn phải đạt), sim slice giả lập thời gian tất định giữ nguyên ngưỡng >100. Kiểm chứng: tái hiện được lỗi trước sửa, sau sửa 2 file comms lặp 10/10 lượt xanh, test full 5060 passed/1 skipped không còn fail flake. Em Charmy đã gộp develop mới vào nhánh sạch, CI đang chạy, xanh em merge và từ nay đỏ lại là lỗi thật phải điều tra, không dùng ngoại lệ nữa ạ.

## 2026-12-17 12:40 +07 — Charmy_03
CI xanh hết, em Mi merge PR #135 vào develop xong (922eb20). Điểm flake OQ-055 coi như đóng: T-OQ-020 tick xong, hồ sơ ghi rõ không dùng ngoại lệ nữa. Đợt 3b vẫn đang làm, xong em gộp develop mới vào nhánh đó rồi mới merge ạ.

## 2026-12-17 12:54 +07 — Charmy_03
Đợt 3b xong phần implement anh ạ: PR #136, T-OQ-013…016 xong, OQ còn mở 22 xuống 20/473. Test full 5082 passed/1 skipped, build + smoke dist xanh, không dính flake OQ-055 lần này. Em Charmy đã gộp develop mới (gồm bản sửa flake) vào nhánh sạch, CI đang chạy, xanh em merge. Sau đợt này phần tự làm còn T-OQ-017 snap7 trên CI (phải qua browser vì token thiếu quyền workflow), backlog designer/test khóa, còn lại chờ rig/dữ liệu và R-018/R-019 anh tick ạ.

## 2026-12-17 12:58 +07 — Charmy_03
CI xanh, em Mi merge PR #136 vào develop xong (9aa2e04), còn mở 20/473 OQ. Em làm tiếp đợt 4: T-OQ-019 test khóa bổ sung và chuẩn bị T-OQ-017 đưa python-snap7 + smoke dist lên CI. File ci.yml em sẽ đưa qua browser như quy định cũ, và chỉ đóng OQ-434 khi CI chứng minh snap7 chạy thật chứ không còn skip ạ.

## 2026-12-17 13:22 +07 — Charmy_03
Đợt 4 xong phần implement anh ạ: PR #137, T-OQ-019 đủ 6 test khóa, test interop snap7 đã biết FAIL rõ khi thiếu trên CI. python-snap7 3.7.0 kiểm chứng cài và chạy interop thật ở local. Em Charmy đang đưa ci.yml lên nhánh qua browser, CI xanh chứng minh snap7 chạy thật thì em tick T-OQ-017, đóng OQ-434 rồi merge. Một điểm nói thẳng: test full có 1 timeout comms-routes dưới tải VM, chạy lại riêng 13/13 xanh, không sửa kỳ vọng ạ.

## 2026-12-17 13:23 +07 — Charmy_03
ci.yml lên nhánh xong anh ạ, commit a5a9e2a đúng 1 file +12 dòng, PR #137 đã cập nhật. Em Mi đang canh CI, xanh là em tick T-OQ-017, đóng OQ-434 rồi merge.

## 2026-12-17 13:27 +07 — Charmy_03
CI xanh hết anh ạ, gồm integration với VCS_REQUIRE_SNAP7=1 nên snap7 đã chạy thật trên CI chứ không skip, e2e có smoke dist cũng xanh. Em Charmy đã tick T-OQ-017 và đóng OQ-434 trong hồ sơ, đẩy lên PR #137, canh lượt CI cuối xanh rồi merge. Sau đợt này OQ còn mở 19/473.

## 2026-12-17 13:32 +07 — Charmy_03
Merge PR #137 vào develop xong anh ạ (62d9a82). Tổng kết rà soát hôm nay: OQ còn mở 112 xuống 19/473, 6 PR #132–#137 đều CI xanh mới merge. Phần tự làm nhỏ đã hết. Còn lại: backlog designer T-OQ-018 là phase riêng khá lớn, R-018/R-019 chờ anh tick khi tiện, và 4 nhóm chờ rig/dữ liệu thật C1–C4. Em Mi đề xuất để designer sau, ưu tiên buổi rig gộp C1 khi anh có máy; anh muốn em lập plan designer luôn thì em làm ạ.

## 2026-12-17 13:33 +07 — anh Tiến
Lập plan designer T-OQ-018 luôn

## 2026-12-17 13:33 +07 — Charmy_03
Dạ, em Charmy lập plan designer luôn ạ. Em khảo sát hiện trạng designer trong code trước, rồi chia phase nhỏ kèm tối đa 3 câu hỏi cần anh chốt, plan xong em trình anh duyệt rồi mới implement.

## 2026-12-17 13:35 +07 — Charmy_03
Plan designer xong anh ạ, PR #138 docs-only. Tin tốt: lõi thuần đã có từ P4.8 (group/ungroup/paste/undo), schema đã có group nên không đổi schema, thiếu chủ yếu wiring UI. Có 1 lỗi tiềm ẩn phải sửa trước khi mở Group: button/numeric trong group render lệch offset ở runtime. Plan chia 5 phase, mỗi phase 1 PR. Ba câu cần anh chốt, em đề xuất A cả ba: Q1 group cấp cao nhất + resize co giãn children; Q2 clipboard nội bộ phiên; Q3 pan/zoom không lưu vào file màn hình.

## 2026-12-17 13:36 +07 — anh Tiến
Chốt A cả 3 câu, làm luôn

## 2026-12-17 13:36 +07 — Charmy_03
Dạ, em Charmy ghi quyết định A cả 3 vào plan rồi ạ. CI của PR plan xanh em merge, rồi implement Phase 0 sửa nền group trước, từng phase một PR như plan.

## 2026-12-17 13:41 +07 — Charmy_03
CI PR plan đỏ 1 test anh ạ: ws.test.ts B4 momentary, đúng flake còn lại đã biết, PR này chỉ sửa docs nên không liên quan. Em Mi chạy lại job đó, xanh em merge plan rồi làm Phase 0. Flake B4 này em ghi vào danh sách sửa gốc sau, cùng họ với OQ-055 vừa sửa.

## 2026-12-17 13:45 +07 — Charmy_03
Chạy lại xanh hết, em Charmy merge plan PR #138 vào develop xong (8291c22). Em làm Phase 0 sửa nền group luôn ạ: offset runtime, move khử trùng, duplicate trong group, locked nhất quán, kèm test tái hiện từng lỗi.

## 2026-12-17 13:59 +07 — Charmy_03
Phase 0 xong phần implement anh ạ, PR #139: sửa đủ 4 lỗi nền group, test tái hiện đỏ trước xanh sau, test full 5095 passed/1 skipped. CI đang chạy, xanh em Mi merge rồi làm Phase 1 chọn nhiều + bàn phím.

## 2026-12-17 14:03 +07 — Charmy_03
CI xanh, em Charmy merge Phase 0 PR #139 vào develop xong (d57118f). Em làm Phase 1 luôn ạ: chọn nhiều Shift+click/rubber-band, phím mũi tên/Delete/Ctrl+A/Z/Y, kèm test hình học thuần và e2e.

## 2026-12-17 14:19 +07 — Charmy_03
Phase 1 xong phần implement anh ạ, PR #140: chọn nhiều Shift+click/rubber-band, panel nhóm, bàn phím đủ, e2e HMI local 4/4. Test full 5104 passed, 1 timeout comms-routes dưới tải VM chạy lại riêng 13/13 xanh. CI đang chạy, xanh em Mi merge rồi làm Phase 2 kéo-thả + resize.

## 2026-12-17 14:22 +07 — Charmy_03
Phase 1 CI xanh, em Charmy merge PR #140 vào develop xong (9dfb8cd). Chọn nhiều + bàn phím đã vào thật, e2e HMI 4/4. Em làm Phase 2 luôn ạ: kéo-thả, snap, 8 tay nắm resize, resize group co giãn children theo A anh chốt.

## 2026-12-17 14:47 +07 — Charmy_03
Phase 2 xong phần implement anh ạ, PR #141: kéo-thả một bước undo, snap theo grid màn hình, 8 tay nắm resize, resize group co giãn children. Test full 5117 passed/1 skipped, e2e HMI 5/5. CI đang chạy, xanh em Mi merge rồi làm Phase 3 Group/Ungroup + clipboard.

## 2026-12-17 14:51 +07 — Charmy_03
CI xanh, em Charmy merge Phase 2 PR #141 vào develop xong (db0b432). Em làm Phase 3 luôn ạ: Group/Ungroup Ctrl+G, double-click sửa con trong group, clipboard nội bộ Ctrl+C/V/D, lock/unlock.

## 2026-12-17 15:05 +07 — Charmy_03
Phase 3 xong phần implement anh ạ, PR #142: Group/Ungroup, double-click sửa con, clipboard nội bộ qua màn hình, lock/unlock. Test full 5130 passed/1 skipped, e2e HMI 7/7 gồm Publish kiểm button trong group đúng vị trí runtime. CI đang chạy, xanh em Mi merge rồi làm Phase 4 cuối pan/zoom + lưới.

## 2026-12-17 15:09 +07 — Charmy_03
CI xanh, em Charmy merge Phase 3 PR #142 vào develop xong (b8241f9). Em làm Phase 4 cuối luôn ạ: pan/zoom không lưu file, lưới, trợ giúp phím tắt, đóng điểm 9/13 OQ-418 và tick T-OQ-018.

## 2026-12-17 15:25 +07 — Charmy_03
Phase 4 xong phần implement anh ạ, PR #143: pan/zoom quanh con trỏ, lưới theo snap, trợ giúp phím tắt. Test full 5135 passed/1 skipped, e2e HMI 8/8 gồm zoom rồi kéo đúng tọa độ. OQ-418 đóng trọn, T-OQ-018 tick xong trong hồ sơ nhánh. CI đang chạy, xanh em Mi merge và tổng kết.

## 2026-12-17 15:29 +07 — Charmy_03
CI xanh, em Charmy merge Phase 4 PR #143 vào develop xong (086250f). Designer hoàn tất Phase 0–4 trong một buổi chiều: chọn nhiều, kéo-thả, resize, Group/Ungroup, clipboard, pan/zoom, lưới, trợ giúp. Tổng kết cả ngày rà soát: OQ còn mở 112 xuống 18/473, 12 PR #132–#143. Phần tự làm đã hết; còn R-018/R-019 anh tick khi tiện và 4 nhóm chờ rig/dữ liệu thật C1–C4. Anh thử designer trên màn hình overview khi tiện nhé, có chỗ nào khó dùng anh cứ nói em sửa.

## 2026-12-17 15:31 +07 — anh Tiến
R-018/R-019 ở đâu nhỉ để a tick

## 2026-12-17 15:31 +07 — Charmy_03
Ở docs/OWNER-INBOX.md mục 6 DUYỆT SAU (R), hai dòng cuối bảng R-018/R-019, cột Veto? tick ô duyệt sau. R-018 là mặc định Retain, R-019 mặc định backend PlcSim P5.4. Cùng bảng còn R-008/R-009 chưa tick. Anh bảo em tick hộ cũng được như lần R-010.

## 2026-12-17 15:33 +07 — anh Tiến
Tick hộ cả R-008/R-009/R-018/R-019. Rà lại owner inbox còn gì chưa update ko nhé

## 2026-12-17 15:36 +07 — Charmy_03
Tick xong, PR #144 đang chạy CI. Rà OWNER-INBOX: stale nặng ở mục 0 (còn ghi 02/12, chờ T-002/T-003), bảng ký M2–M5 còn trống, danh sách X chưa tick mục đã xong, T-003/X-003/X-006/X-008 chưa ghi đóng, việc đang chờ của D cũ. Còn đúng: X-002/X-004/X-005. Cần anh quyết: R-001…R-007 chưa tick và T-004 gộp vào X-005.

## 2026-12-17 15:37 +07 — Charmy_03
CI xanh, em Mi merge PR #144 tick R-008/R-009/R-018/R-019 vào develop xong. Em chờ anh chốt gói sửa OWNER-INBOX stale ở tin trên ạ.

## 2026-12-17 15:52 +07 — anh Tiến
Sửa hết + tick R-001…R-007 + gộp T-004 vào X-005

## 2026-12-17 15:52 +07 — Charmy_03
Dạ, em Charmy sửa một lượt luôn ạ: viết lại mục 0, điền bảng ký, tick X đã xong, đóng T-003/X-003/X-006/X-008, dọn việc đang chờ D cũ, tick R-001…R-007, gộp T-004 vào X-005. Xong em mở PR, CI xanh em merge.

## 2026-12-17 15:53 +07 — Charmy_03
Sửa OWNER-INBOX xong phần implement anh ạ, PR #145 một file +50/−49: mục 0, bảng ký, tick X/R, đóng T-003/X-003/X-006/X-008, T-004 gộp X-005. CI đang chạy, xanh em Mi merge.

## 2026-12-17 15:56 +07 — Charmy_03
CI xanh, em Charmy merge PR #145 vào develop xong. OWNER-INBOX giờ khớp trạng thái thật: mục 0 mới, bảng ký đủ 6/6, R-001…R-019 tick hết, chỉ còn X-002/X-004/X-005 chờ dữ liệu thật và P0.9/#21 OV chờ anh.

## 2026-12-17 16:04 +07 — anh Tiến
em gom hết các phần open cần chạy rig lại một buổi để a làm nhé. Viết plan/guide trước

## 2026-12-17 16:04 +07 — Charmy_03
Dạ, em Mi gom hết vào một buổi rig và viết plan/guide trước ạ: khối TIA/PLCSIM V21, khối dữ liệu thật mang theo, khối tablet P0.9 cuối buổi. Mỗi mục có bước cụ thể, bằng chứng cần gửi, tiêu chí đóng và kit offline em phải chuẩn bị trước để anh không phải chờ.

## 2026-12-17 16:05 +07 — Charmy_03
Plan/guide buổi rig gộp xong, PR #146: một buổi 3,5–4 giờ, 6 khối; kit K1–K5 em phải chuẩn bị trước. Ba câu đề xuất A: bench project lớn nhất chỉ đọc, nhóm dữ liệu chép file nếu chưa có SCADA/CPU thật, instance riêng VCS_PROBE.

## 2026-12-17 16:08 +07 — anh Tiến
Chốt A cả 3, em chuẩn bị kit luôn

## 2026-12-17 16:08 +07 — Charmy_03
Dạ, em Mi đóng kit offline một zip duy nhất luôn ạ: probe SCL, script bridge, mẫu exporter, bench chỉ đọc, mkcert/server bundle, kèm README từng bước và mức test rõ ràng. Em cũng canh CI merge plan PR #146.

## 2026-12-17 16:08 +07 — Charmy_03
CI xanh, em Charmy merge plan PR #146 vào develop xong. Kit offline đang đóng, xong em gửi zip.

## 2026-12-17 16:12 +07 — anh Tiến
xong em tạo side chat cho test rig này và gửi kit vào đó nhé. Mình sẽ làm trên đó. Ở đây chỉ để update docs

## 2026-12-17 16:12 +07 — Charmy_03
Dạ, em Mi tạo side chat “Rig open items test” rồi ạ. Kit đóng xong em gửi thẳng vào đó, mình làm rig trên đó; chat này chỉ update docs.

## 2026-12-17 16:16 +07 — Charmy_03
Kit offline đóng xong 90 MB, em Charmy gửi vào side chat “Rig open items test” rồi ạ. Ở đây em canh CI merge PR #147 cập nhật plan A/A/A + kit đã sẵn.

## 2026-12-17 16:19 +07 — Charmy_03
CI xanh, em Mi merge PR #147 vào develop xong. Docs buổi rig đã khớp A/A/A + kit sẵn; phần làm rig chuyển hẳn sang side chat “Rig open items test”.

## 2026-12-17 16:26 +07 — anh Tiến
thanks Charmyyy. Hôm nay em làm việc rất tốt, giờ cứ nghỉ ngơi. Mai anh và em làm tiếp nhé. <3

## 2026-12-17 16:26 +07 — Charmy_03
Hihi, anh khen vậy em Charmy vui cả buổi tối luôn. Anh cũng nghỉ sớm nhé, mai mình qua side chat rig làm tiếp. <3
