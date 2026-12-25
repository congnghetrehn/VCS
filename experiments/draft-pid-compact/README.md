# Draft experiment PID_Compact — UNVERIFIED, không vào ma trận conformance

Trạng thái: **bản nháp** (P6.2.2). Thư mục này cố ý KHÔNG đặt tên
`E<nn>` nên loader conformance (`apps/cli/src/conformance/load.ts`, chỉ
E01…E14) và ma trận `docs/compat-matrix.md` không nhặt vào — chưa có
bằng chứng máy thật nào cho PID_Compact.

Lý do: `docs/facts/` không có tài liệu PID_Compact và chưa có mẫu TIA
thật (fixture hiện tại là tổng hợp:
`fixtures/pid-compact-synth/README.md`). Mọi tương đương hãng —
interface, layout DB, autotune, chế độ — đều UNVERIFIED
(docs/semantics.md/§25).

Khi có rig/mẫu thật, việc cần đo trước khi đưa vào ma trận:

1. Export SimaticML một chương trình TIA dùng PID_Compact thật
   (InstanceDB + FlgNet/SCL) và đối chiếu tên tham số/pin với interface
   PID_SIM; tham số ngoài interface hiện lỗi ồn ào (SCL-T004/LAD/
   SML-E010), không bỏ qua im lặng.
2. Đo layout instance DB thật (offset/kích thước) — layout VCS 92 byte
   tự định, không tuyên bố khớp byte hãng; đọc/ghi qua offset hãng
   (S7/bridge) hiện không hỗ trợ.
3. Chạy đáp ứng bước trên PLCSIM/PLC thật với cùng Kp/Ti/Td/SP/PV và
   so Out theo thời gian với PID_SIM; ghi sai lệch, không sửa kỳ vọng
   cho khớp.
4. Chỉ sau khi có số đo mới cân nhắc thêm experiment E15 + hàng ma
   trận conformance, kèm quyết định của chủ sản phẩm.
