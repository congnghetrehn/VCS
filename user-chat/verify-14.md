# VERIFY §14 — side chat log

## 2026-12-11 15:38 +07 — user

chúng ta sẽ trao đổi kết quả và debug của test verify-14 ở đây

## 2026-12-11 15:38 +07 — assistant (em Mi)

Dạ, chốt chat này là chỗ riêng cho VERIFY §14 nhé anh, em Mi sẽ trao đổi kết quả + debug ở đây luôn ạ.

Kit đã sẵn trên develop (commit 2344a84): README + 10 file `.scl` trong `docs/test/verify-14/v1/`, chạy trên rig V21 — TIA V21.0 base + PLCSIM Advanced V8.0 Update 1, instance `VCS_2`, project mới `VCS_VERIFY_V21` ở `Z:\PLC\VCS-projects\`, không chạm `VCS_S2_Hello`.

Anh cứ gửi kết quả theo từng batch là em đối chiếu ngay: lỗi compile (mã lỗi + dòng), giá trị watch table từng mục, ảnh chụp nếu có, và CPU có STOP không ở Batch C (#2, #12, #13). Mục nào khác kỳ vọng thì em ghi SCR vào `docs/open-questions.md`.

Anh đang tới đâu rồi ạ — đã import 10 file `.scl` + compile sạch chưa, hay đã chạy Batch A rồi?
