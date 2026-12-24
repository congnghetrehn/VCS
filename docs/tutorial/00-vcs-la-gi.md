# Chương 0 — VCS là gì, workflow virtual commissioning toàn cảnh

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 20 phút đọc, chưa cần
> mở phần mềm · Tiên quyết: biết PLC/TIA ở mức cơ bản (tag, I/O, logic
> liên động) · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm nội dung
> 2026-12-24. Chương này không có screenshot; chương 1 mở phần mềm
> thật.

## Bạn sẽ làm được gì

Đọc xong chương này, bạn giải thích được bằng lời của mình: VCS dùng
để làm gì trước commissioning, sáu chặng của workflow virtual
commissioning và mỗi nhóm menu nằm ở chặng nào, bốn vai trò trong hệ
thống khác nhau ra sao, và — quan trọng nhất — bằng chứng nào VCS tạo
ra được, bằng chứng nào vẫn cần PLCSIM, PLC thật hoặc dữ liệu hiện
trường. Bạn chưa thao tác phần mềm ở chương này; chương 1 bắt đầu
chạy máy.

## Khái niệm trong 5 phút

**Virtual commissioning** là chạy thử hệ điều khiển trên mô hình mô
phỏng trước khi nối vào thiết bị thật: chương trình PLC chạy thật
(trong mô phỏng hoặc trên PLCSIM), còn động cơ, băng tải, cảm biến,
van là mô hình phần mềm phản ứng theo tín hiệu. Lỗi liên động, lỗi
trình tự khởi động, lỗi ma trận nguyên nhân–hậu quả lộ ra trên bàn làm
việc thay vì lúc chạy thử dây chuyền.

**VCS (Virtual Commissioning Studio)** là nền tảng web local-first cho
việc đó: dữ liệu dự án nằm trong thư mục file (YAML/Excel/SCL) bạn
kiểm soát bằng git, server chạy trên máy của bạn, giao diện mở bằng
trình duyệt. VCS không thay TIA Portal, không thay PLC thật và không
tự sinh bằng chứng hiện trường; nó tạo bằng chứng mô phỏng có vết,
kiểm lại được, để buổi FAT (Factory Acceptance Test — nghiệm thu tại
xưởng) và commissioning bớt bất ngờ.

Workflow sáu chặng, và nơi bạn sẽ gặp chúng trong tutorial:

| Chặng | Bạn làm gì | Nhóm menu / chương |
|---|---|---|
| 1. Dữ liệu | Nhập IO list, C&E, nguồn dữ liệu; kiểm nhất quán | Thiết kế & dữ liệu · chương 2, 3, 5 |
| 2. Mô hình | Dựng equipment, topology, process model, packs | Thiết kế & dữ liệu · chương 4 |
| 3. Controller | Nạp code SCL/Openness/rung, chọn adapter, nối tín hiệu | Điều khiển & mô phỏng · chương 6, 7 |
| 4. Chạy/quan sát | Chạy mô phỏng, watch/scope/trend, tiêm lỗi, alarm, HMI, twin | Điều khiển & mô phỏng · chương 8–11, 19 |
| 5. Kiểm chứng | Đọc C&E, sinh/chạy test, equivalence, mutation, baseline | Kiểm chứng & nghiệm thu · chương 12–15 (riêng màn C&E mở bằng **Dữ liệu** ở nhóm Thiết kế & dữ liệu rồi tab **C&E** — chương 12 thuộc tuyến Kiểm chứng nhưng màn hình nằm ở nhóm Dữ liệu) |
| 6. FAT/gói | Procedure, phiên FAT, witness, punch, gói bàn giao verify độc lập | Kiểm chứng & nghiệm thu · chương 16–18 |

Nhóm **Tổng quan** (Dự án, Tổng quan) là điểm vào và bảng sức khỏe dự
án; nhóm **Huấn luyện** (chương 20) dùng lại mô hình để đào tạo
operator; nhóm **Hệ thống** chứa Môi trường, Cài đặt, Giao diện cũ và
Trợ giúp. Màu của từng nhóm menu chỉ để định hướng vị trí trong
workflow, không phải trạng thái hay mức alarm.

Dự án xuyên suốt tutorial là **crusher-sequence**: dây chuyền nghiền
tổng hợp gồm cấp liệu AF01 (motor biến tần), máy nghiền CR01, ba băng
tải BC01–BC03, bơm dầu OP01, quạt FN01, silo BIN01 với công tắc mức
LSH01/LSHH01, cảm biến áp dầu PS01, dòng CT01 và nhiệt vòng bi TT01.
Thứ tự khởi động trong bindings mẫu là FN01 → OP01 → BC03 → BC02 →
BC01 → CR01 → AF01: thiết bị hạ nguồn chạy trước, cấp liệu chạy cuối.
Mọi số liệu trong tutorial lấy từ dự án này; nó là dữ liệu tổng hợp
để học, không phải dữ liệu một nhà máy thật.

## Làm theo từng bước

Chương này là chương đọc hiểu. Làm bốn việc sau trên giấy hoặc trong
ghi chú của bạn; đáp án đối chiếu ở mục Kết quả phải thấy.

1. Viết lại sáu chặng workflow theo thứ tự, không nhìn bảng trên.
2. Với mỗi chặng, ghi một câu: đầu vào của chặng là gì, đầu ra bàn
   giao cho chặng sau là gì.
3. Đọc bảng vai trò dưới đây và tự trả lời: ai được sửa định nghĩa dự
   án, ai được điều khiển mô phỏng, ai ký FAT, ai chỉ thao tác HMI
   trong bài huấn luyện của mình?

| Vai trò | Làm được gì | Không làm được gì |
|---|---|---|
| engineer | Mọi việc: sửa định nghĩa, điều khiển mô phỏng, tiêm lỗi, chạy test, quản trị workspace/pack, ký FAT | — |
| instructor | Xem dữ liệu, điều khiển mô phỏng, tiêm lỗi, tạo/chấm/điều khiển phiên huấn luyện, ack alarm | Sửa định nghĩa dự án, chạy suite test tùy ý, ký FAT |
| trainee | Thao tác HMI runtime, ghi tag qua HMI, xem alarm, chạy phiên huấn luyện của mình, xem twin | Xem dữ liệu kỹ thuật, sửa định nghĩa, điều khiển mô phỏng tự do, ack alarm |
| witness | Xem dữ liệu/kết quả/audit, chạy bước FAT được giao, ký + bình luận + tạo punch, ack alarm | Sửa định nghĩa, điều khiển mô phỏng, tiêm lỗi, chạy suite test tùy ý |

Token vai trò là rào chắn hiện trường cho witness/trainee qua mạng
LAN, không phải xác thực doanh nghiệp. Trên máy cục bộ (localhost)
bạn mặc định là engineer — chương 1 bạn sẽ thấy dòng
`Vai trò: engineer (localhost)` trên thanh trên.

4. Đọc kỹ ba mức "controller chạy ở đâu" dưới đây và ghi lại mức nào
   bạn sẽ dùng trong tutorial này.

| Mức | Chương trình điều khiển chạy ở đâu | Bằng chứng nói được gì |
|---|---|---|
| Mô phỏng nội bộ (SoftPlc) | Trong VCS, cùng bước mô phỏng với mô hình plant; crusher dùng controller `PLC1` mode `builtin`, bước 100 ms, seed 1 | Logic liên động/trình tự đúng trên mô hình đã khai; chạy lại cùng đầu vào cho cùng kết quả |
| PLCSIM Advanced | Instance PLCSIM thật trên máy Windows, nối qua bridge agent | Hành vi CPU ảo của hãng trên chương trình đã nạp; vẫn chưa phải phần cứng, I/O thật hay thời gian thực của tủ điện |
| PLC thật / gateway | CPU thật qua S7, hoặc SCADA/gateway OPC UA/Modbus/S7 | Bằng chứng hiện trường theo đúng điểm nối đã kiểm; ghi từ ngoài đi qua broker và hiệu lực theo bước mô phỏng, không tức thì như sửa biến trong IDE |

Tutorial tuyến chính dùng mô phỏng nội bộ. PLCSIM/PLC thật xuất hiện
ở chương 6 dạng bài phụ và giới hạn đã biết, vì chúng cần máy/rig
thật mà tutorial không giả lập thay bạn.

## Kết quả phải thấy

Sáu chặng đúng thứ tự: **dữ liệu → mô hình → controller →
chạy/quan sát → kiểm chứng → FAT/gói**. Đầu ra mỗi chặng là đầu vào
chặng sau: dữ liệu đã kiểm nhất quán nuôi mô hình; mô hình + bindings
nối controller với thiết bị; lượt chạy tạo quan sát và sự kiện; kiểm
chứng biến quan sát thành test có kết luận đạt/không đạt; FAT đóng
kết luận đó vào baseline và gói bàn giao verify lại được khi không có
database của VCS.

Giới hạn bằng chứng — đọc trước khi tin bất kỳ màn hình xanh nào:

- **Rung intake chỉ tư vấn.** Đọc archive `.zap21` không cần TIA cho
  bạn xem logic và diff thay đổi, nhưng không đọc comment của network
  LAD, khối protected là hộp đen (opaque), và diff rung không phải
  bằng chứng FAT. Nguồn chuẩn cho FAT vẫn là export Openness/SCL.
- **PID_Compact trong VCS không phải bằng chứng hãng.** Alias
  PID_Compact chạy trên PID_SIM nội bộ và phát cảnh báo `PID-W001`;
  tương đương hành vi với khối PID của hãng chưa được xác minh bằng
  tài liệu/mẫu hãng. Đừng dùng kết quả PID trong VCS để nghiệm thu
  vòng PID thật.
- **Dữ liệu mẫu là tổng hợp.** IO list/C&E/SCADA/model 3D thật của dự
  án bạn chưa nằm trong tutorial; các mục chờ dữ liệu thật (IO/C&E,
  node SCADA, archive, model hiện trường) được ghi là giới hạn đã
  biết trong [ma trận bao phủ](coverage-matrix.md), không giả vờ đã
  kiểm trên hiện trường.
- **Mô hình đúng không có nghĩa thiết bị đúng.** Plant model phản ứng
  theo tham số bạn khai. Tham số sai thì mô phỏng vẫn chạy đẹp và kết
  luận vẫn sai; chương 4 và 21 chỉ rõ chỗ phải đối chiếu dữ liệu thật.
- **Ký FAT trong VCS là ký lite theo hash nội dung**, kèm audit chỉ
  thêm. Nó chứng minh gói không bị sửa sau khi ký trong hệ thống này;
  giá trị pháp lý của chữ ký nghiệm thu vẫn theo quy trình của dự án
  bạn, tutorial không tuyên bố thay.

## Checkpoint

- [ ] Bạn kể được sáu chặng workflow và chỉ được nhóm menu tương ứng
  mà không nhìn bảng.
- [ ] Bạn phân biệt được engineer/instructor/trainee/witness: ai sửa
  định nghĩa, ai điều khiển mô phỏng, ai ký FAT.
- [ ] Bạn nói được vì sao diff rung và kết quả PID_Compact trong VCS
  không dùng làm bằng chứng FAT/hãng.
- [ ] Bạn biết tuyến chính tutorial chạy mô phỏng nội bộ trên
  crusher-sequence tổng hợp, không chạm PLC thật.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Bạn nghĩ VCS thay TIA Portal | Nhầm vai trò công cụ | VCS nạp/đọc chương trình và mô phỏng quanh nó; lập trình PLC vẫn ở TIA/SCL, chương 6–7 chỉ rõ ranh giới |
| Bạn muốn bỏ qua chương này vào thẳng chạy máy | Chương 0 không có thao tác nên dễ coi là lý thuyết thừa | Đọc tối thiểu bảng sáu chặng + giới hạn bằng chứng; checkpoint chương 1 sẽ hỏi lại trạng thái ban đầu theo đúng khung này |
| Vai trò của bạn ở dự án thật không khớp bốn vai trên | Quy trình công ty khác mô hình vai của VCS | Ánh xạ tạm theo quyền: sửa định nghĩa = engineer, chứng kiến/ký = witness, dạy = instructor, học = trainee; quản trị vai/token ở chương 21 |

## Vì sao bước này tồn tại

Virtual commissioning chỉ có giá trị khi người đọc bằng chứng biết
bằng chứng đó chứng minh điều gì và không chứng minh điều gì. Một mô
phỏng chạy "trông đúng" mà không nói giới hạn nguy hiểm hơn một lỗi
báo rõ: nó đưa lỗi liên động ra hiện trường kèm sự tự tin giả. Chương
này đặt khung workflow và giới hạn trước mọi thao tác để các chương
sau, mỗi lần bạn thấy một kết quả xanh, bạn biết nó nằm ở chặng nào
và còn thiếu chặng nào phía sau.

## Bài tập

1. Dự án của bạn sắp FAT một dây chuyền có IO list Excel, chương trình
   TIA đã viết, chưa có SCADA. Ghi sáu chặng: chặng nào làm ngay bằng
   VCS được, chặng nào chờ dữ liệu/thiết bị thật?
2. Witness hỏi: "Test C&E xanh hết thì ký FAT được chưa?" Trả lời
   trong ba câu, dùng khái niệm baseline, punch và giới hạn mô hình.

**Đáp án/kết quả kỳ vọng:** (1) Dữ liệu/mô hình/controller nội bộ/
chạy quan sát/kiểm chứng làm ngay trên IO list + export chương trình;
SCADA thật và PLC thật chờ điểm nối hiện trường, ghi thành giới hạn
đã biết chứ không chặn các chặng trước. (2) Chưa ký chỉ vì test xanh:
phiên FAT chạy trên baseline đã đóng, mọi Fail phải có punch/deviation
xử lý rõ, và kết luận chỉ phủ mô hình + dữ liệu đã khai — phần chờ
hiện trường phải ghi trong gói bàn giao. Chi tiết ở chương 16–18
(dự kiến P6.9.3).
