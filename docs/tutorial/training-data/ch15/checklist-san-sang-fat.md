# Checklist sẵn sàng chuẩn bị FAT — capstone crusher (synthetic, chương 15)

Chép file này ra **ngoài** thư mục bản sao dự án rồi điền, để chính
checklist không làm cây định nghĩa lệch baseline. Mỗi dòng ghi số đo
thật + chỗ nhìn (màn/route hoặc lệnh CLI), không ghi "đạt" suông.
Cột kỳ vọng là số của crusher mẫu tại commit đóng băng tutorial sau
chương 13–14; dự án thật thay bằng số của dự án và ghi lý do lệch.

| # | Hạng mục | Kỳ vọng crusher mẫu | Số đo của bạn | Chỗ nhìn |
|---|---|---|---|---|
| 1 | Problems | 0 error thật · 30 warning allowlist đã biết; nếu giữ `EQ-TUTORIAL`, tối đa 1 `REF-E001` dương tính giả `openLoop` ghi riêng — mọi error khác là chưa sẵn sàng | | Dock Problems |
| 2 | Ma trận C&E | 20 cause · 9 effect · 70 cell · 70 BOUND · 0 UNBOUND | | `vcs ce status` |
| 3 | Suite test đầy đủ | 115 test PASS khi đã thêm fixture TUT chương 13 (114 trên crusher nguyên trạng) · FAIL 0 · ERROR 0 · UNBOUND 0 | | `vcs test` trong thư mục bản sao |
| 4 | Ô C&E sau suite | PASS 70 · FAIL 0 · NOT_RUN 0 | | Dòng `C&E:` cuối output `vcs test` |
| 5 | Gate | `pass (mode block)` + `pass set:smoke`; mode + requiredSets ghi rõ (mặc định warn/rỗng là chưa đủ chặt) | | Dashboard kiểm chứng / `vcs verify gate` |
| 6 | Coverage chứng minh | ce 70/70 (100%) · equipmentFault 26/54 (48,1%) · ioDigital 13/37 (35,1%) · ioAnalog 0/2 · sequence 0/1 (GS UNBOUND) | | Màn Coverage kiểm chứng (không lấy cột chứng minh của CLI tại commit đóng băng) |
| 7 | Sequence GS | GS-01…GS-07 UNBOUND có lý do `SEQ-W001` — ghi rõ là giới hạn, không tính đạt | | `vcs verify sequences preview` |
| 8 | Baseline | `tutorial-2` hiện hành · đã khóa · gate pass · cây sạch khớp baseline; compare `tutorial-1 → tutorial-2` là +0 −0 ~1 tệp | | Màn Baseline phát hành / `vcs baseline compare` |
| 9 | Equivalence | `EQ-TUTORIAL` 100% identical trên 2 tag của recording FN01; phạm vi tag/recording + cảnh báo baseline của run ghi rõ | | Màn Equivalence logic cũ/mới / `vcs equivalence validate` |
| 10 | Mutation | Mẫu 6 · seed 1 · score thô 66,7% (4/6); sau phân loại M-ORD equivalent, score đã phân loại 80,0% (4/5); mutant CONST còn sống đã phân loại hoặc ghi việc còn mở | | Màn Mutation testing SCL / `vcs mutation show` |
| 11 | Nhất quán A/B/C | 63 thực thể · khớp 41 · 0 lỗi · 23 cảnh báo `CON-W006`; B=0 · C=0 vắng mặt ghi rõ | | Màn Nhất quán A/B/C |
| 12 | Giới hạn bằng chứng | Test mô phỏng nội bộ, không phải PLC thật; GS UNBOUND, coverage còn trống, B/C vắng mặt, alarm/PID/comms chưa khả dụng và `PID_Compact`/`PID-W001` không là bằng chứng FAT hãng | | Ghi vào hồ sơ chuẩn bị FAT chương 16–18 |

Kết luận capstone (chọn một, ghi lý do):

- [ ] Sẵn sàng chuyển chương 16 chuẩn bị FAT **cho phạm vi đã kiểm
  chứng**, với các giới hạn ở mục 1, 6, 7, 11, 12 ghi tường minh.
- [ ] Chưa sẵn sàng vì mục số … : … .
