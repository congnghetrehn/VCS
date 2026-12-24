# Khuôn chương tutorial (template — không phải chương học)

## Mục lục

- [Cách dùng khuôn này](#cách-dùng-khuôn-này)
- [Chuẩn screenshot nhắc lại](#chuẩn-screenshot-nhắc-lại)
- [Khuôn chương](#khuôn-chương)

## Cách dùng khuôn này

Mỗi chương mới sao chép phần "Khuôn chương" ở dưới, thay nội dung
trong ngoặc vuông, giữ nguyên thứ tự mục. Giọng văn: câu ngắn, động từ
hành động, cầm tay chỉ việc; thuật ngữ tiếng Anh giữ nguyên và giải
thích ngay lần đầu xuất hiện; không dùng "đơn giản là"/"chỉ cần" cho
bước có điều kiện ẩn. Nhãn nút/menu trích đúng nhãn giao diện tiếng
Việt tại commit đóng băng, đối chiếu i18n/Help, không đoán nhãn. Mọi
số liệu kỳ vọng phải kiểm bằng chạy thật trên commit đóng băng trước
khi viết; số chưa kiểm được thì không khẳng định trong chương.

## Chuẩn screenshot nhắc lại

Theme Sáng, tiếng Việt, khung 1440×900, Chromium headless
(swiftshader) từ server thật; che đường dẫn cá nhân/token; alt text
không rỗng; chú thích đánh số trong caption khớp số bước; ảnh ở
`assets/ch<NN>/`; metadata commit/ngày chụp ở đầu chương. Ảnh Help cũ
chỉ tái dùng khi đúng màn/nhãn tại commit đóng băng và ghi rõ nguồn —
không giả làm ảnh chụp mới.

## Khuôn chương

# Chương N — [Tên chương: động từ + kết quả]

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: [Đi nhanh 1 buổi / Đầy đủ] · Thời gian: [X phút] ·
> Tiên quyết: [chương trước, trạng thái dự án] ·
> Phiên bản app `0.1.0`, commit đóng băng `[hash]`, kiểm số liệu
> [ngày]. [Ảnh chụp: theme Sáng, 1440×900, headless swiftshader,
> chụp ngày …, chú thích đánh số trong caption.]

## Bạn sẽ làm được gì

[1–3 dòng kết quả đo được sau chương. Nêu rõ chương không làm gì nếu
dễ hiểu nhầm phạm vi.]

## Khái niệm trong 5 phút

[Thuật ngữ mới giải thích lần đầu. Một bảng/sơ đồ nhỏ chỉ vị trí
chương này trong workflow 6 chặng: dữ liệu → mô hình → controller →
chạy/quan sát → kiểm chứng → FAT/gói. Giới hạn bằng chứng của chương
nói ngay tại đây, không để cuối chương mới lộ.]

## Làm theo từng bước

1. [Một hành động. Đường menu đúng taxonomy 6 nhóm, tên nút đúng
   nhãn, giá trị điền cụ thể.]
2. [Bước tiếp theo. Hộp cảnh báo nếu bước ghi tag/ép tín hiệu/tiêm
   lỗi: phân biệt mô phỏng nội bộ với PLC thật; bước FAT ghi rõ thao
   tác nào tạo bằng chứng, thao tác nào chỉ quan sát.]

## Kết quả phải thấy

![Alt text mô tả nội dung chính của ảnh](assets/chNN/ten-anh.png)

*Hình N.1 — Chú thích đánh số khớp bước: (1) …; (2) …; (3) …*

[Số liệu kỳ vọng dạng bảng/bullet: đúng con số người học phải thấy,
kèm chỗ nhìn. Bước nào kết quả không kiểm chứng được bằng mắt/số thì
viết lại bước đó.]

## Checkpoint

- [ ] [Điều kiện tự kiểm đạt/không đạt rõ ràng, 2–4 mục.]

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| [Thấy gì khác] | [Vì sao] | [Mở màn nào, sửa ở đâu, mã diagnostic liên quan; khi nào là lỗi thật phải dừng] |

## Vì sao bước này tồn tại

[Một đoạn ngắn nối thao tác với virtual commissioning/FAT: bỏ bước
này thì bằng chứng nào mất, lỗi nào lọt ra hiện trường. Không giảng
đạo.]

## Bài tập

1. [Biến thể nhỏ tự làm trên bản sao dự án nếu có sửa dữ liệu.]

**Đáp án/kết quả kỳ vọng:** [Số liệu cụ thể để tự chấm; đáp án dài
đưa phụ lục F và link tới đó.]
