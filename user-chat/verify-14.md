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
