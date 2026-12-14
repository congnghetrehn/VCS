# VERIFY §14 — side chat log

## 2026-12-11 15:38 +07 — user

chúng ta sẽ trao đổi kết quả và debug của test verify-14 ở đây

## 2026-12-11 15:38 +07 — assistant (em Mi)

Dạ, chốt chat này là chỗ riêng cho VERIFY §14 nhé anh, em Mi sẽ trao đổi kết quả + debug ở đây luôn ạ.

Kit đã sẵn trên develop (commit 2344a84): README + 10 file `.scl` trong `docs/test/verify-14/v1/`, chạy trên rig V21 — TIA V21.0 base + PLCSIM Advanced V8.0 Update 1, instance `VCS_2`, project mới `VCS_VERIFY_V21` ở `Z:\PLC\VCS-projects\`, không chạm `VCS_S2_Hello`.

Anh cứ gửi kết quả theo từng batch là em đối chiếu ngay: lỗi compile (mã lỗi + dòng), giá trị watch table từng mục, ảnh chụp nếu có, và CPU có STOP không ở Batch C (#2, #12, #13). Mục nào khác kỳ vọng thì em ghi SCR vào `docs/open-questions.md`.

Anh đang tới đâu rồi ạ — đã import 10 file `.scl` + compile sạch chưa, hay đã chạy Batch A rồi?

## 2026-12-14 08:45 +07 — user

a import scl bị lỗi (ảnh)
[4 ảnh: FB_VRF_Arith 3 lỗi (#en, dòng 33 Semicolon missing + Unknown instruction); FB_VRF_Counters 3 lỗi (#en, #ctu1.Q, #ctd1.Q); FB_VRF_EdgeMem 1 lỗi (#en); FB_VRF_Timers 1 lỗi (#en)]

## 2026-12-14 08:45 +07 — assistant (em Mi)

Lỗi của kit em hết anh ạ, 3 nguyên nhân rõ ràng — em Mi sửa và đẩy lên develop luôn rồi (commit d8f84c2, đã kiểm khớp GitHub).

1. `#en` ở cả 4 FB: `EN` là chân hệ thống của block, không phải input cục bộ khai trong `VAR_INPUT` được, nên TIA báo "Tag #en not defined". Em đổi input thành `run` ở cả 4 FB, README đổi lệnh gọi OB1 thành `(run := TRUE)` và mục #17 thành `"DB_VRF_Timers".run`.
2. Counters `#ctu1.Q` / `#ctd1.Q`: member của cấu trúc `CTU_INT`/`CTD_INT` tên là `QU`/`QD`, không phải `Q` — đúng như `#ctud1.QU/.QD` không bị báo lỗi và probe layout DB_Probe đã đo (CU–QD). Em sửa thành `#ctu1.QU`, `#ctd1.QD`.
3. Arith dòng code 33 là `r26_c := 7 MOD 3 + 10 DIV 3;` — SCL của TIA không có toán tử `DIV`, chỉ có `/` và `MOD`, nên mới "Semicolon missing / Unknown instruction". Em đổi thành `10 / 3`, kỳ vọng #26 vẫn là 4. Tin tốt: `**`, `NORM_X`, `SCALE_X` không bị báo lỗi nào.

Anh `git pull` ở `Z:\PLC\VCS`, thay 4 file FB trong *External source files* (xóa source cũ, add lại bản mới) rồi *Generate blocks from source* lại, ghi đè block lỗi nhé. Nếu anh đã tạo instance DB rồi thì TIA sẽ đòi update interface vì input đổi tên `en` → `run`; chưa tạo thì không vướng gì.

CHƯA CHẠY: bản sửa này chưa compile lại trong TIA — anh generate lại rồi gửi em kết quả, còn lỗi nào em sửa tiếp ngay. Mấy file còn lại (DB_VRF, DB_VRF_Layout, các FC) anh generate có sạch không ạ?

## 2026-12-14 08:49 +07 — user

[ảnh: PS D:\PLC\VCS> git pull — error: local changes to docs/test/verify-14/v1/README.md would be overwritten by merge; Aborting]

## 2026-12-14 08:49 +07 — assistant (em Charmy)

Đừng xóa vội anh nhé — file README trên máy anh đang có sửa đổi cục bộ, lỡ anh đã điền kết quả vào bảng thì mất. Em Charmy chỉ anh cách giữ lại rồi pull:

```powershell
git diff -- docs/test/verify-14/v1/README.md
git stash push -m verify14-readme -- docs/test/verify-14/v1/README.md
git pull
git stash pop
```

Lệnh đầu để anh xem mình đã sửa gì trong README. `stash push` cất tạm sửa đổi đó, `git pull` lấy bản sửa kit d8f84c2 về, `stash pop` trả sửa đổi của anh lại lên trên. Nếu `stash pop` báo conflict thì cứ gửi em ảnh, em chỉ cách gỡ — đừng chọn ours/theirs vội.

Còn nếu xem diff xong thấy chỉ là sửa linh tinh, không cần giữ, thì cách nhanh là `git checkout -- docs/test/verify-14/v1/README.md` rồi `git pull` lại — nhưng cách này bỏ hẳn sửa đổi cục bộ đấy anh.

Pull xong anh thay 4 file FB trong External source files rồi generate lại giúp em nhé.

## 2026-12-14 09:04 +07 — user

a import xong 10 file scl rỒI. bƯỚC tiẾP theo là làm gì? Hướng dẫn bảo mở OB1 nhập mã SCL, nhưng main chỉ cho nhập dạng LAD hoặc FBD mà.

## 2026-12-14 09:04 +07 — assistant (em Mi)

Đúng rồi anh, Main [OB1] mặc định là LAD và không đổi cả block sang SCL được — hướng dẫn của em thiếu bước này, em Mi sửa README và đẩy lên develop rồi (5517852). Cách làm là chèn một network SCL vào trong Main LAD, làm theo thứ tự này nhé:

1. Tạo 4 instance DB trước, vì dán lệnh gọi FB vào SCL không tự tạo DB: Program blocks → Add new block → Data block, tên DB_VRF_Arith, Type chọn Instance DB, Instance of chọn FB_VRF_Arith → OK. Lặp lại DB_VRF_Timers/FB_VRF_Timers, DB_VRF_Counters/FB_VRF_Counters, DB_VRF_EdgeMem/FB_VRF_EdgeMem.
2. Mở Main [OB1], chuột phải lên thanh tiêu đề Network 1 → Insert SCL network. Network SCL trống hiện ra, anh dán đoạn này vào:

"DB_VRF_Arith"(run := TRUE);
"DB_VRF_Timers"(run := TRUE);
"DB_VRF_Counters"(run := TRUE);
"DB_VRF_EdgeMem"(run := TRUE);
"DB_VRF".r18_ret := "FC_VRF_Ret"();
"DB_VRF".ob1Count := "DB_VRF".ob1Count + 1;
// Batch C — CHI CHAY RIENG TUNG CAI, xem muc 3 (co the STOP CPU):
// "FC_VRF_DivZero"();   // #2
// "FC_VRF_ArrayOob"(); // #13
// "FC_D01"();           // #12

Network LAD trống còn lại anh xóa đi cũng được, để cũng không sao.
3. Compile toàn bộ project — kỳ vọng sạch lỗi. Xong anh báo em kết quả compile, mình đi tiếp watch table W_VRF + download xuống VCS_2 chạy Batch A. Còn lỗi nào anh cứ chụp gửi em như vừa rồi nhé.

## 2026-12-14 09:11 +07 — user

lỗi compile
[2 ảnh: FC_VRF_ArrayOob 3 lỗi "indexes must not exceed declared limits"; FC_VRF_DivZero 2 lỗi "Division by zero"; FC_VRF_Ret compiled OK; FB_VRF_Arith 1 lỗi "Negative base specified for power operation" + 3 warning]

## 2026-12-14 09:11 +07 — assistant (em Charmy)

Mấy lỗi này hay lắm anh — TIA kiểm tra hằng ngay lúc compile, nên nó chặn trước cả 3 thí nghiệm. Em Charmy sửa kit và đẩy lên develop rồi (89dfbe8):

1. #13 ArrayOob + #2 DivZero: chỉ số 5/-1 và số chia 0 là hằng biết trước nên TIA báo lỗi compile, chưa kịp chạy runtime. Em thêm 4 tag vào DB_VRF — in_zeroI/in_zeroD/in_idxHi/in_idxLo, giá trị khởi tạo 0/0/5/-1 — và 2 FC đọc từ DB tag thay vì hằng. Compiler không biết trước giá trị DB nên cho qua, còn CPU chạy thật vẫn chia 0 / truy cập ngoài mảng như thí nghiệm cần đo. Trước Batch C anh kiểm 4 tag này trong watch table đúng 0/0/5/-1 giúp em.
2. #15b Arith "-2.0 ** 2.0": TIA báo "Negative base specified for power operation" — tức TIA gắn dấu trừ vào cơ số thành (-2.0) ** 2.0 rồi từ chối cơ số âm hằng. Đó chính là đáp án #15b luôn rồi, em comment dòng đó lại, r15_uminus giữ 0, còn r15_pow vẫn đo 512 hay 64 như thường.
3. 3 warning còn lại (tràn hằng ở #1, mất chính xác ở **) là kỳ vọng của thí nghiệm, không cần sửa. FC_VRF_Ret compile sạch rồi, tốt.

Anh git pull, thay 4 file VRF_DB.scl + FC_VRF_DivZero.scl + FC_VRF_ArrayOob.scl + FB_VRF_Arith.scl trong External source files, generate ghi đè, rồi compile lại giúp em. Instance DB không bị ảnh hưởng vì interface FB không đổi; DB_VRF thêm tag nên download sau này sẽ nạp giá trị khởi tạo mới.

CHƯA CHẠY: bản sửa chưa compile lại trong TIA. Compile xong anh gửi em kết quả — sạch lỗi (chỉ còn warning) là mình qua watch table + download Batch A luôn.

## 2026-12-14 09:19 +07 — user

chỗ này cụ thể là sao, em ghi rõ hơn đc ko? [ảnh bước 5 tạo watch table W_VRF]

## 2026-12-14 09:19 +07 — assistant (em Mi)

Được chứ anh, bước đó em viết tắt quá. Ý là tạo một bảng theo dõi chứa toàn bộ 71 tag của DB_VRF, để lúc chạy mình nhìn kết quả và sửa đầu vào ngay trong bảng đó. Em Mi ghi rõ lại vào README và đẩy lên develop rồi (5f7f9a1), anh làm thế này nhé:

1. Cây project → PLC_1 → Watch and force tables → Add new watch table → đổi tên thành W_VRF.
2. Thêm tag nhanh nhất: mở DB_VRF trong Program blocks, chọn toàn bộ dòng tag trong bảng khai báo (click dòng đầu, Shift+click dòng cuối), kéo thả sang cửa sổ watch table. Kéo thả không được thì gõ từng dòng dạng "DB_VRF".r1_int — gõ tới dấu chấm là TIA tự gợi ý tên tag.
3. Đủ 71 tag theo nhóm: kết quả số học r1_int, r2_*, r3_*, r4_*, r15_*, r26_*, r18_ret; đầu vào Batch C in_zeroI/in_zeroD/in_idxHi/in_idxLo; timer đầu vào tim_enCall/tim_inOsc/tp_in/tof_in/tonr_in/tonr_r và đầu ra ton0_*/ton_*/tonNc_*/tp_*/tof_*/tonr_*; counter đầu vào ctu_*/ctd_*/ctud_* (cu/cd/r/ld/pv) và đầu ra ctu_q/cv, ctd_q/cv, ctud_qu/qd/cv; còn lại clkHeld, r9_qSeen, r9_reset, r10_read, r13_arr[0..4], r13_read5/readNeg/a0..a4, r12_mid/deep, ob1Count, ob35Count. Danh sách đầy đủ từng tag em ghi trong README mục 2 bước 5.

Cách dùng lúc chạy: tag đầu vào anh sửa ở cột Modify value rồi bấm nút modify (tia sét); tag kết quả chỉ đọc ở cột Monitor value sau khi bấm Monitor all (kính lúp). Chưa download thì cột Monitor value trống là bình thường anh nhé.

Anh tạo xong W_VRF + compile sạch thì báo em, mình download xuống VCS_2 chạy Batch A luôn.

## 2026-12-14 09:26 +07 — user

[ảnh: Software synchronization before loading to a device — CPU contains changes that cannot be automatically synchronized; Main [OB1], DB_VRF_Layout | IEC_Counter_0_DB [DB2], DB_VRF | DB_Count [DB1], Tags — Manual synchronization required]

## 2026-12-14 09:26 +07 — assistant (em Charmy)

Bấm "Continue without synchronization" anh nhé, đừng bấm Cancel.

Hộp thoại này chỉ nói chương trình đang nằm trên instance VCS_2 là của project cũ (DB_Count, IEC_Counter_0_DB — không phải của VCS_VERIFY_V21), nên TIA không tự đồng bộ online/offline được. "Continue without synchronization" nghĩa là cứ download project offline của mình xuống, ghi đè chương trình cũ trên instance — đúng ý mình, vì VCS_2 dành cho test này. Project VCS_S2_Hello trên đĩa không bị chạm, chỉ chương trình trong instance bị thay.

Tiếp theo TIA hiện Load preview: anh cứ để mặc định, bấm Load; nếu nó hỏi dừng CPU thì chọn Stop all rồi Load, xong chọn Start all / chuyển CPU sang RUN. Download xong mở W_VRF, bấm Monitor all (kính lúp) — Batch A phần đọc ngay sẽ hiện luôn: r1_int, r3_a/b/c, r4_norm/scale, r15_pow, r26_a/b/c/d, r18_ret, r10_read, với ob1Count nhảy liên tục là CPU đang chạy. Anh chụp watch table gửi em, em đối chiếu kỳ vọng từng mục cho.

## 2026-12-14 09:27 +07 — assistant (em Mi)

Anh ơi, trong lúc anh download, em Mi soi lại trình tự Batch A và bắt được một lỗi nữa của kit ở mục #8 — lỗi trình tự, không phải lỗi code, nên anh không cần import hay compile lại gì cả. Em sửa luôn README và đẩy lên develop rồi (1d254e5), anh khỏi pull lại bây giờ, cứ chạy theo trình tự dưới đây.

Bước CTU trong README cũ (ctu_pv=32767, reset, xung ctu_cu) không đo được kẹp biên: PV của CTU chỉ là ngưỡng so sánh để bật Q, không nạp vào CV; R đưa CV về 0, nên một xung CU chỉ cho ctu_cv=1, ctu_q=FALSE. Chạy đúng README cũ sẽ ra số đó và mình dễ kết luận nhầm là counter không kẹp.

Cách đo đúng bằng chính CTUD đã có trong kit, vì LD nạp PV thẳng vào CV:
1. Biên trên: ctud_pv=32767 → ctud_ld=TRUE (đọc ctud_cv, kỳ vọng 32767) → ctud_ld=FALSE → xung ctud_cu TRUE rồi FALSE → đọc ctud_cv: giữ 32767 là kẹp, nhảy -32768 là wrap.
2. Biên dưới: ctud_pv=-32768 → ctud_ld=TRUE (đọc ctud_cv=-32768) → ctud_ld=FALSE → xung ctud_cd → đọc ctud_cv tương tự.
3. Ưu tiên R/LD: ctud_pv=123, đặt ctud_r=TRUE và ctud_ld=TRUE cùng lúc → ctud_cv=0 là R thắng, =123 là LD thắng. Xong trả cả hai về FALSE.
4. CU+CD cùng cạnh: từ một giá trị CV đã biết, đặt ctud_cu và ctud_cd cùng TRUE rồi cùng FALSE → đọc ctud_cv, kỳ vọng không đổi.

Phần CTD trong README (ctd_pv=-32768, ctd_ld, xung ctd_cd) thì đúng, giữ nguyên. Anh chạy Batch A theo trình tự trên và gửi em 4 giá trị ctud_cv ở 4 bước là đủ kết luận #8 ạ.

## 2026-12-14 09:31 +07 — user

em xem còn cần chụp gì thì bảo anh
[2 ảnh watch table W_VRF 71 tag, Monitor value đầy đủ]

## 2026-12-14 09:31 +07 — assistant (em Charmy)

Đủ rồi anh, 2 ảnh này nét hết 71 tag, không cần chụp thêm cho phần này đâu. Em Charmy đối chiếu xong và ghi kết quả vào README + mở SCR OQ-455, đẩy lên develop rồi (a733e9d):

Khớp kỳ vọng: #1 r1_int=-32768 CPU RUN (ob1Count=84402); #3 r3=2/4/-2; #4 r4_norm=1.5, r4_scale=150 không kẹp; #10 r10_read=TRUE; #18 r18_ret=42; #26 r26=14/3/4/TRUE; #21 CPU vẫn RUN sau tràn. Đầu vào Batch C đúng in_zeroI/in_zeroD=0, in_idxHi=5, in_idxLo=-1.

Lệch một mục quan trọng: #15 r15_pow=64.0 — TIA tính (2**3)**2 kết hợp TRÁI, còn VCS hiện kết hợp phải ra 512. Đây đúng là ca VERIFY sinh ra để bắt; em ghi SCR docs/open-questions.md/OQ-455 (kèm DIV không phải toán tử SCL, EN hệ thống, QU/QD) chờ anh quyết sửa parser theo TIA hay giữ dialect, chưa sửa code vội.

Tiếp theo là phần timer/counter cần anh sửa đầu vào trong W_VRF (cột Modify value + nút tia sét), anh làm lần lượt rồi báo em số, chụp 1 ảnh cuối là đủ:
1. #5a/5b: tim_inOsc=TRUE, đọc ngay ton0_q/ton0_et; chờ 6 giây đọc ton_q/ton_et; rồi tim_inOsc=FALSE.
2. #6: tp_in=TRUE giữ nguyên, chờ 4 giây đọc tp_q/tp_et; rồi tp_in=FALSE.
3. #7: tof_in=TRUE, rồi FALSE, chờ 1 giây, TRUE lại, đọc tof_q/tof_et; rồi tof_in=FALSE chờ hơn 3 giây đọc tof_q.
4. #22: tonr_in=TRUE chờ 2 giây, FALSE, đọc tonr_q/tonr_et; rồi tonr_r=TRUE rồi FALSE để reset.
5. #5c: tim_inOsc=TRUE chờ 3 giây, tim_enCall=FALSE (ghi tonNc_et), chờ 10 giây, tim_enCall=TRUE, đọc tonNc_q/tonNc_et; rồi tim_inOsc=FALSE.
6. #8 counter theo trình tự CTUD em vừa gửi, gửi em 4 giá trị ctud_cv.

## 2026-12-14 09:39 +07 — user

#5a: đạt
[ảnh: tim_inOsc=TRUE, ton0_q=TRUE, ton0_et=T#0MS]

## 2026-12-14 09:39 +07 — assistant (em Mi)

Đạt thật anh ạ — tim_inOsc=TRUE mà ton0_q lên TRUE ngay, ton0_et=T#0MS, đúng kỳ vọng #5a TON PT=0. Em Mi ghi nhận, anh giữ nguyên tim_inOsc=TRUE thêm cho đủ 6 giây rồi đọc ton_q/ton_et giúp em nhé: kỳ vọng ton_q=TRUE, ton_et=T#5S. Xong đặt tim_inOsc=FALSE rồi mình sang #6 TP luôn.

## 2026-12-14 09:42 +07 — user

5b đạt
[ảnh: tim_inOsc=TRUE, ton_q=TRUE, ton_et=T#5S]

## 2026-12-14 09:42 +07 — assistant (em Charmy)

5b đạt nốt anh ạ — ton_q=TRUE, ton_et=T#5S đúng kỳ vọng TON PT=5s. Em Charmy ghi nhận cả 5a/5b.

Giờ anh đặt tim_inOsc=FALSE, rồi sang #6 TP nhé: tp_in=TRUE và giữ nguyên, chờ 4 giây (quá PT=3s) rồi đọc tp_q/tp_et — kỳ vọng tp_q=FALSE (xung tắt dù IN còn TRUE, không kích lại), tp_et=T#3S. Đọc xong đặt tp_in=FALSE giúp em.

## 2026-12-14 09:44 +07 — user

#6 đạt
[ảnh: tp_in=TRUE, tp_q=FALSE, tp_et=T#3S]

## 2026-12-14 09:44 +07 — assistant (em Mi)

#6 đạt anh ạ — tp_in còn TRUE mà tp_q đã FALSE, tp_et=T#3S, đúng kỳ vọng TP không kích lại. Em Mi ghi nhận.

Anh đặt tp_in=FALSE, rồi sang #7 TOF nhé: tof_in=TRUE (tof_q phải TRUE), rồi tof_in=FALSE, chờ 1 giây, tof_in=TRUE lại giữa chừng và đọc tof_q/tof_et — kỳ vọng tof_q=TRUE, tof_et=T#0MS (đếm bị hủy). Sau đó tof_in=FALSE, chờ hơn 3 giây, đọc tof_q — kỳ vọng FALSE.

## 2026-12-14 09:47 +07 — user

#7 đạt
[2 ảnh: tof_in=TRUE lại giữa chừng tof_q=TRUE tof_et=T#0MS; tof_in=FALSE sau hơn 3s tof_q=FALSE tof_et=T#3S]

## 2026-12-14 09:47 +07 — assistant (em Charmy)

#7 đạt anh ạ — tof_in=TRUE lại giữa chừng thì tof_q=TRUE, tof_et=T#0MS (đếm hủy), rồi tof_in=FALSE hơn 3 giây thì tof_q=FALSE, tof_et=T#3S. Đúng kỳ vọng TOF cả hai chiều, em Charmy ghi nhận.

Sang #22 TONR nhé anh: tonr_in=TRUE, chờ 2 giây (quá PT=1s), rồi tonr_in=FALSE và đọc tonr_q/tonr_et — kỳ vọng tonr_q=TRUE, tonr_et khoảng T#2S, tức ET không kẹp ở PT=1s. Đọc xong anh đặt tonr_r=TRUE rồi FALSE để reset, kiểm tonr_et về T#0MS giúp em.

## 2026-12-14 09:52 +07 — user

#22, tonr_et = 1s ( sau khi tonr_in=TRUE thì =FALSE giá trị cũng ko đổi). Reset tonr_r=TRUE thì tonr_et về T#0MS
[2 ảnh: tonr_q=TRUE tonr_et=T#1S; sau reset tonr_q=FALSE tonr_et=T#0MS]

## 2026-12-14 09:52 +07 — assistant (em Mi)

Cái này là phát hiện thứ hai lệch VCS anh ạ, cảm ơn anh đo kỹ. tonr_et=T#1S đúng bằng PT dù anh giữ IN 2 giây, IN xuống cũng không đổi — nghĩa là TIA KẸP ET của TONR ở PT, trong khi VCS hiện không kẹp (golden đang ghim ET=1200 với PT=1000). Reset thì khớp: tonr_r đưa ET về T#0MS, Q tắt.

Em Mi ghi kết quả #5a/5b/6/7/22 vào README và mở SCR docs/open-questions.md/OQ-456, đẩy lên develop rồi (eab32bd). Chưa sửa code, chờ anh quyết cùng OQ-455 một lượt cho gọn.

Tiếp #5c timer không được gọi nhé anh: tim_inOsc=TRUE, chờ 3 giây, ghi tonNc_et; rồi tim_enCall=FALSE, chờ 10 giây (ghi lại tonNc_et, kỳ vọng đứng yên); rồi tim_enCall=TRUE, đọc tonNc_q/tonNc_et — kỳ vọng ET nhảy vọt tới PT=10s và Q=TRUE. Xong tim_inOsc=FALSE giúp em.

## 2026-12-14 09:59 +07 — user

tim_inOsc=TRUE, chờ 3 giây, ghi tonNc_et = 3xxx ms
tim_enCall=FALSE thì tonNc_et vẫn chạy tới max 10s
[2 ảnh: tim_enCall=FALSE, tonNc_et=T#9S_153MS rồi T#10S, tonNc_q=TRUE]

## 2026-12-14 09:59 +07 — assistant (em Charmy)

Phát hiện thứ ba anh ạ, và cái này hay: tim_enCall=FALSE, tức lời gọi #tonNc(...) bị bỏ qua hẳn, mà tonNc_et vẫn chạy 3xxx ms → T#9S_153MS → T#10S, tonNc_q tự lên TRUE. Nghĩa là ET/Q trong instance DB của timer hệ thống S7-1500 được cập nhật sống theo thời gian thực, không cần gọi block. VCS hiện đóng băng ET/Q khi không gọi, chỉ "nhảy" ở lần gọi tiếp theo — khác nhau đúng ở ca đọc member instance mà không gọi, như kit này làm.

Em Charmy ghi vào README + mở SCR docs/open-questions.md/OQ-457, đẩy lên develop rồi (9960564). Ba SCR OQ-455/456/457 em để anh quyết một lượt sau Batch A cho gọn, chưa sửa code mục nào.

Anh trả tim_inOsc=FALSE, tim_enCall=TRUE giúp em, rồi sang #8 counter theo trình tự CTUD nhé:
1. ctud_pv=32767 → ctud_ld=TRUE (đọc ctud_cv) → ctud_ld=FALSE → xung ctud_cu TRUE rồi FALSE → đọc ctud_cv.
2. ctud_pv=-32768 → ctud_ld=TRUE → ctud_ld=FALSE → xung ctud_cd → đọc ctud_cv.
3. ctud_pv=123, ctud_r=TRUE và ctud_ld=TRUE cùng lúc → đọc ctud_cv, rồi trả cả hai FALSE.
4. ctud_cu và ctud_cd cùng TRUE rồi cùng FALSE → đọc ctud_cv.
Anh gửi em 4 giá trị ctud_cv là kết luận được #8 ạ.

## 2026-12-14 10:00 +07 — assistant (em Mi)

Anh ơi, trước khi anh chạy bước 3–4 của #8, em Mi phải sửa cách làm một chút — trình tự em vừa gửi có chỗ đo không ra kết luận được, lỗi của em ạ. Em sửa luôn README và đẩy lên develop rồi (916a82a), anh khỏi pull lại, cứ làm theo dưới đây.

Bước 3 (ưu tiên R/LD) không cần đặt "cùng lúc": anh đặt ctud_pv=123 trước, rồi ctud_r=TRUE (đọc ctud_cv, phải về 0), sau đó mới ctud_ld=TRUE trong lúc ctud_r vẫn TRUE. ctud_cv giữ 0 là R thắng LD, nhảy lên 123 là LD thắng. Ngược lại, nếu đặt LD trước rồi R sau thì CV=0 chỉ chứng minh R reset được, không chứng minh ưu tiên. Xong trả cả hai về FALSE.

Bước 4 (CU+CD cùng cạnh) mới là chỗ khó: nếu anh bấm modify ctud_cu=TRUE rồi mới modify ctud_cd=TRUE bằng hai lần bấm riêng, CPU thấy hai cạnh ở hai scan khác nhau, CV tăng 1 rồi giảm 1, kết quả cuối không đổi — trông y hệt "cùng cạnh thì giữ nguyên" nhưng không chứng minh được gì. Anh điền sẵn Modify value=TRUE cho cả hai dòng, chọn cả hai dòng (Ctrl+click), rồi bấm Modify all selected values một lần duy nhất; trả về FALSE cũng làm một lần như vậy. Kể cả thế, em vẫn ghi kết quả bước 4 là SUY ĐOÁN về tính đồng thời của một lần modify-all, chưa phải bằng chứng chắc chắn hai cạnh rơi vào cùng một scan — anh cứ báo em cách anh bấm kèm giá trị ctud_cv trước/sau, em ghi đúng mức bằng chứng đó vào README, không kết luận quá tay.

Bước 1–2 (kẹp biên trên/dưới bằng LD nạp PV) giữ nguyên như em vừa gửi ạ.

## 2026-12-14 10:53 +07 — user

8.1. ctud_cv ko thấy thay đổi ở xung ctud_cu
[2 ảnh: ctu_pv=32767, ctud_pv=0, ctud_ld TRUE rồi FALSE, ctu_cv=0]

## 2026-12-14 10:53 +07 — assistant (em Charmy)

Anh đặt nhầm tag PV rồi ạ — trong ảnh ctu_pv=32767, còn ctud_pv vẫn =0, nên ctud_ld nạp 0 vào CV, xung CU sau đó chỉ đưa CV 0→1 chứ không ở biên trên để đo kẹp. Mà dòng ctud_cv còn nằm dưới ctu_cv, ngoài khung ảnh, nên anh không thấy nó đổi.

Anh làm lại bước 1 giúp em nhé: ctud_pv=32767 (modify), ctud_ld=TRUE rồi đọc ctud_cv (cuộn xuống dưới ctu_cv; kỳ vọng 32767), ctud_ld=FALSE, xung ctud_cu TRUE rồi FALSE, đọc lại ctud_cv — giữ 32767 là kẹp, nhảy -32768 là wrap.
