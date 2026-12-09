# Trao đổi: TIA Portal V21 vs V19 cho VCS

## 2026-12-02 10:53 +07 — anh Tiến
thảo luận: giờ mình đang test chủ yếu với TIA v19 . Nhưng sắp tới cty anh có thể dùng cả v21 song song (với các dự án mới) thế thì dự án VCS có dùng được luôn ko? Có phải làm lại các test nào trên thiết bị thật và có thể ảnh hưởng đến hệ thống hiện tại (do thay đổi kết quả phép đo address, mở ra thêm khả năng về API, openness,...)? Em nghiên cứu thêm về TIA v21 vs v19 để có đánh giá chuẩn nhé

## 2026-12-02 10:53 +07 — em Charmy
Em đang nghiên cứu TIA V21 so với V19 và rà lại những chỗ trong VCS đang dựa vào V19 để xem dùng song song có được không ạ. (Đã giao audit local repo + deep research web; audit local xong 10:55, deep research vẫn đang chạy.)

## 2026-12-02 10:57 +07 — anh Tiến
nếu định hướng nâng cấp lên v21 là chủ đạo thì các test sau này nên dùng ngay TIA v19 hay v21?

## 2026-12-02 10:57 +07 — em Charmy
Dạ, nếu V21 là hướng chủ đạo thì em Charmy khuyên dùng V21 ngay cho mọi test mới ạ, V19 chỉ giữ làm baseline hồi quy cho dự án cũ thôi ạ.

Vì M5 chưa có một dòng code nào nên giờ chuyển sang V21 không tốn công làm lại ạ, mà làm thẳng Bridge Agent theo PLCSIM V8 và Exporter theo Openness V21 thì sau này khỏi port lại ạ. Các phép đo mới (T-002 trên PLCSIM V8, T-003 xuất SimaticML V21, probe layout FB_Probe OQ-400 trên V21, E01–E14 khi tới P5.9) đều phải đo trên V21 mới đại diện cho dự án mới ạ, đo trên V19 rồi suy ra V21 là không chắc ạ. Với lại trial PLCSIM V6.0 của anh hết hạn khoảng 22/12/2026 nên rig V19 cũng không ở lại lâu được đâu ạ.

V19 vẫn giữ, nhưng chỉ để kiểm spot-check thôi ạ: file SimaticML/tag export từ dự án V19 cũ vẫn import được, golden timeline cũ vẫn xanh, và tuyệt đối đừng mở dự án V19 của khách bằng V21 chỉ để test ạ, sợ nó migrate file rồi không quay lại được ạ, chỗ này em Charmy đang chờ kết quả tra cứu chính thức để đối chiếu ạ.

Còn một điều kiện tiên quyết ạ: trước khi chốt, anh kiểm giúp em là công ty đã có license TIA V21 + PLCSIM Advanced V8 chưa ạ, vì nếu chưa có license thì test V21 chưa chạy được, lúc đó cứ chạy tiếp V19 cho M4, song song chuẩn bị rig V21 ạ.

## 2026-12-02 10:57 +07 — em Mi (kết quả nghiên cứu V21 vs V19)
Kết luận: VCS KHÔNG dùng được luôn với V21. TIA V19+V21 cài song song được, project V19 lên V21 một chiều (không quay lại, chỉ mở bản copy). Openness V19 phải build lại riêng cho V21 (Siemens.Engineering.dll monolithic không còn, V21 tách 16 assembly, token mới, một số API reworked). PLCSIM Advanced V6.0 không mô phỏng được V21/FW V4.1, cần lên V8.0 — và V6+V8 KHÔNG cài song song được trên cùng 1 PC (cài V8 sẽ thay V6; muốn giữ V6 nguyên vẹn cần máy/VM thứ 2, hoặc lên V8 rồi test lại dự án V19 trên V8). SimaticML: parser tolerant thì có thể qua, parser strict/XSD-pin hoặc round-trip verbatim sẽ rớt ở version header và BlockTypeSupervisions v3→v4. DB layout rules theo tài liệu Siemens không đổi, nhưng offset optimized không được đảm bảo giống nhau nên phải đo lại. S7comm/OPC UA protocol dùng được như cũ, cần test lại chứng chỉ OPC UA GDS Push và G2. Chi tiết đầy đủ + checklist 16 test trong trang TIA V21 vs V19 cho VCS (artifact tia-v21-vs-v19-cho-vcs). Lưu ý V21.1 đã công bố 19/11/2026, là nối tiếp dòng V21 chứ không phải major mới.

## 2026-12-02 11:02 +07 — em Charmy
Trang đánh giá "TIA V21 vs V19 cho VCS" đã xong (artifact tia-v21-vs-v19-cho-vcs, audit đạt, không lỗi console). Nội dung: kết luận ngắn, bảng verdict 7 lĩnh vực, 2 việc bắt buộc + bẫy PLCSIM V6/V8 không song song, bảng đối chiếu V19↔V21, chi tiết §1–§6 kèm nguồn Siemens, ánh xạ vào VCS (Exporter T-003, Bridge Agent M5, T-002, OQ-400, comms M4, licence), checklist 16 test có lọc theo lĩnh vực, phần giữ nguyên, 9 câu hỏi chưa kiểm chứng, mục Nguồn.

## 2026-12-02 13:49 +07 — anh Tiến (QUYẾT ĐỊNH)
Chốt: VCS ưu tiên thực hiện trên TIA V21 Update 3 + PLCSIM Advanced V8, và cho phép chạy cả trên V19 (user có thể chọn phiên bản TIA Portal khi làm virtual commissioning). Nguyên lý tương tự sau này khi mở rộng thêm các version TIA Portal khác và các dòng PLC khác (ABB, Rockwell, ...). Trước mắt viết spec cho framework mở rộng theo phiên bản từ idea này, và update các tài liệu/test bao gồm TIA V19 và V21 (V21 là bắt buộc).

## 2026-12-02 13:49 +07 — em Mi
Dạ rõ ạ, em Mi đã giao làm spec framework mở rộng theo phiên bản + cập nhật tài liệu/test (V21 bắt buộc, V19 hỗ trợ) trên nhánh riêng m5/version-framework (worktree ~/.cache/vcs-m5-ver-framework, từ develop a75b5f6), không chạm cây live, không merge/mở PR vội — xong em Mi kiểm lại rồi mới trình anh ạ.

## 2026-12-02 14:05 +07 — em Charmy (sự cố + khôi phục)
Bên làm spec version-framework bị gián đoạn do daemon restart (agent lỗi, không resume được). Em Charmy đã kiểm lại: công việc KHÔNG mất — worktree ~/.cache/vcs-m5-ver-framework, nhánh m5/version-framework còn nguyên: spec mới docs/specs/version-framework-spec.md (507 dòng), sửa AMENDMENTS (C10), OWNER-INBOX (D-012), STATE, open-questions (OQ-415–OQ-419), T-002/T-003 (+117/+112 dòng), golden schema + test (trường version? optional). Gate dở: typecheck + depcheck xanh, lint lần 1 đỏ (chưa rõ nguyên nhân, lint lần 2 chưa xong), test đang chạy thì gián đoạn (có 1 dòng × A19 ở typecheck.test.ts — chưa kết luận, cần kiểm có phải flake không). Em Charmy đã giao agent mới tiếp nốt: rà soát diff, chạy lại gate đủ, kiểm A19, commit + push nhánh (không merge, không mở PR).

## 2026-12-02 14:17 +07 — em Mi (agent thay thế cũng chết, parent tự làm tiếp)
Agent thay thế (4274afc1) cũng chết do daemon restart lúc đang chạy lint. Em Mi tự làm tiếp, không giao lại nữa ạ. Đã kiểm: worktree còn nguyên; phát hiện nhánh cũ dựa trên develop a75b5f6 (trước PR #78/#79) nên OQ-415–417 đã bị P4.5–P4.7 dùng — may là các hàng OQ mới đã ghi 419–423 (không đụng), chỉ thiếu OQ-418 (để trống, tránh đụng P4.8 đang làm song song). Đã commit 6fe6665, rebase lên origin/develop e8e698e (xong, giải quyết 2 conflict ở docs/STATE.md + docs/open-questions.md bằng cách giữ cả hai phía), sửa 1 tham chiếu OQ dạng rút gọn trong spec. Đang chạy gate (lint đang chạy).

## 2026-12-02 14:51 +07 — em Mi (báo cáo cuối: spec Version Framework đã push, chưa merge/PR)
Đã làm: rebase nhánh m5/version-framework lên origin/develop e8e698e (giải quyết conflict STATE + open-questions bằng cách giữ cả hai phía); OQ mới 419–423 (OQ-418 để trống tránh đụng P4.8); commit 78c1ddf (spec VF + C10 + D-012 + §38 + nhánh V21 T-002/T-003 + golden schema version?) + 9e3ef35 (sửa tham chiếu OQ dạng đầy đủ); push origin — KHÔNG merge, KHÔNG mở PR.
Gate (worktree, log ~/.cache/vcs-m5vf-logs2/): install exit 0; lint exit 0 (0 lỗi, 87 warning = baseline); typecheck 0; depcheck 0; review:cheats 0; docs:diagnostics --check 0; test 4030/4038 — 8 đỏ toàn OPC UA (timeout 5000ms, 1 cái dirtyCount=3 tại adapter.test.ts:271). Đã chứng minh đỏ cả trên develop sạch e8e698e (worktree riêng, 5/63, cùng test) + trùng chữ ký flake OQ-055 đã biết; nguyên nhân tải VM do P4.8 chạy test song song (load 3.44). A19 ở lần chạy dở trước không tái hiện. Lint đỏ 1060 lỗi lúc đầu chỉ do node_modules cũ thiếu link @vcs/hmi sau rebase — xóa node_modules cài lại (install EPERM chown .modules.yaml trên overlayfs, workaround đã ghi MEMORY.md) thì hết.
Rủi ro còn lại: OQ-419 pin V8.0 Update 1, OQ-420 licence SUS, OQ-421 client API 6.0 trên runtime V8.0, OQ-422 V21.1, OQ-423 mã VER-* vẫn mở (tier B/C). Việc tiếp theo: parent kiểm nhánh rồi trình anh; anh chỉ cần chốt OQ-419 khi có thông tin bản V8.0.

## 2026-12-02 16:27 +07 — anh Tiến: phần update spec và docs lên v21+v19 làm đến đâu rồi em
## 2026-12-02 16:28 +07 — em Mi
Đã xong phần viết + gate + push, đang dừng ở bước chờ kiểm ạ: nhánh m5/version-framework đã lên GitHub lúc 14:51 (2 commit 78c1ddf + 9e3ef35, trên develop e8e698e), gồm spec VF mới, C10, D-012, STATE §38, OQ-419–423, nhánh V21 ở T-002/T-003, trường version? ở golden schema + 5 test. Gate: lint/typecheck/depcheck/cheats/diagnostics xanh; test 4030/4038, 8 đỏ toàn OPC UA đã chứng minh là flake OQ-055 có sẵn trên develop. CHƯA merge, CHƯA mở PR — chờ parent kiểm lại rồi mới trình anh. Develop vẫn e8e698e (P4.8 đang gate ở main chat, chưa merge).

## 2026-12-09 09:13 +07 — anh Tiến: cập nhật tình hình công việc đi Charmy
## 2026-12-09 09:13 +07 — em Mi
M5: đã xong P5.0, P5.1a, P5.1b (PR #95), P5.2, P5.3, P5.5; develop c884d7f (PR #97). Còn P5.4/P5.6/P5.7/P5.8/P5.9 chưa làm được — đều chờ anh: X-006 (T-002 V21 E8/E9), X-007 (file SimaticML V21 + XSD), X-008 (dự án conformance). Checklist X-006 đã gửi anh 08/12 13:37, chưa thấy anh gửi kết quả lại. Tracker v43: đúng 10 việc chờ anh. Trial PLCSIM V6.0 hết ~22/12.
