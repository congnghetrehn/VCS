# M8 (đặt tạm) — Thư viện tiêm lỗi/sinh tín hiệu + diễn tập commissioning (IDEA, 2026-12-27)

## Mục lục

- [1. Trạng thái và nguồn gốc](#1-trạng-thái-và-nguồn-gốc)
- [2. Định hướng của anh Tiến (nguyên văn và chốt trong thảo luận)](#2-định-hướng-của-anh-tiến-nguyên-văn-và-chốt-trong-thảo-luận)
- [3. Nền đã có và cái còn thiếu (đề xuất nhận định)](#3-nền-đã-có-và-cái-còn-thiếu-đề-xuất-nhận-định)
- [4. Kiến trúc thư viện đề xuất: sáu lớp tổ hợp](#4-kiến-trúc-thư-viện-đề-xuất-sáu-lớp-tổ-hợp)
- [5. Ba vấn đề thiết kế khó (đề xuất)](#5-ba-vấn-đề-thiết-kế-khó-đề-xuất)
- [6. Buổi diễn tập commissioning (đề xuất theo định hướng mục 2)](#6-buổi-diễn-tập-commissioning-đề-xuất-theo-định-hướng-mục-2)
- [7. Ba cửa sổ độc lập: HMI / 3D / VCS (đề xuất theo định hướng mục 2)](#7-ba-cửa-sổ-độc-lập-hmi--3d--vcs-đề-xuất-theo-định-hướng-mục-2)
- [8. HMI giống thiết kế thực: hướng WinCC (đề xuất, chưa duyệt)](#8-hmi-giống-thiết-kế-thực-hướng-wincc-đề-xuất-chưa-duyệt)
- [9. Quan hệ với milestone khác](#9-quan-hệ-với-milestone-khác)
- [10. Chia phase dự kiến (đề xuất, chưa duyệt)](#10-chia-phase-dự-kiến-đề-xuất-chưa-duyệt)
- [11. Câu hỏi mở và quyết định tầng C cần thảo luận](#11-câu-hỏi-mở-và-quyết-định-tầng-c-cần-thảo-luận)

## 1. Trạng thái và nguồn gốc

Tài liệu này ghi lại thảo luận tối 2026-12-27 giữa anh Tiến và assistant.
Trạng thái: **idea/định hướng, chưa duyệt triển khai**. Chưa có phase,
schema hay cam kết nào được chốt ngoài các định hướng anh Tiến nêu ở mục 2;
mọi kiến trúc, chia phase và chỉ số trong các mục còn lại là **đề xuất của
assistant chờ thảo luận sâu**, không phải quyết định đã duyệt.

M8 trước đây là điểm cắm trống sau M7. Tối 2026-12-27 anh Tiến đặt trục
này vào M8: thư viện bộ tiêm lỗi và sinh tín hiệu đo, tổ hợp thành kịch
bản vận hành phức hợp có tính kế thừa, phục vụ diễn tập commissioning
trước khi ra hiện trường. M9 clinker cooler và M10+ hãng khác giữ nguyên.

## 2. Định hướng của anh Tiến (nguyên văn và chốt trong thảo luận)

Ý tưởng gốc, anh Tiến viết 2026-12-27 21:43 +07:

> nghiên cứu thêm về thư viện cho các bộ tiêm lỗi, generate tín hiệu đo từ
> sensor/meters, mục đích để giả lập các nhiễu loạn môi trường thực tế và
> các thay đổi tín hiệu khi commissioning. Có tạo thành các thư viện kịch
> bản đi kèm với test cases . Kiểu như user có thể tạo các tổ hợp tín hiệu
> IO theo kịch bản (load IO templates/scenes) và thay đổi kịch bản, save
> lại thành các kịch bản/template quy mô hơn, từ đó xây dần thành các kịch
> bản vận hành và tiêm lỗi phức hợp (có kết hợp yếu tố thời gian, độ
> trễ,...) . Ý tưởng là từ các thành phần IO giả lập cơ bản có thể tùy
> biến, tổ hợp và build lên các kịch bản IO vận hành phức tạp dần, lưu vào
> thư viện của hệ thống, như vậy VCS có tính kế thừa và phát triển khi vận
> hành

Các định hướng anh Tiến chốt tiếp trong thảo luận:

- **Mục đích chính: diễn tập commissioning trước khi ra hiện trường**
  (21:47), không phải máy sinh test thuần túy; test case là sản phẩm kèm
  theo của thư viện kịch bản.
- **Đối tượng diễn tập gồm cả operator phía khách hàng** (21:50), không
  chỉ đội commissioning nội bộ.
- **3D và HMI đều phải giống thiết kế thực** (21:50). HMI mimic sát giao
  diện thật của dự án, lấy luôn từ design của dự án đi kèm code PLC design
  (21:54).
- **Ba cửa sổ độc lập khi render** (21:50): cửa sổ HMI, cửa sổ 3D, cửa sổ
  VCS với log và thông tin hệ thống.
- Bối cảnh HMI của công ty (21:58): dự án cũ hay dùng WinCC Classic/Pro,
  dự án mới chuyển dần sang Unified (anh Tiến viết "unify").
- Anh Tiến duyệt ghi hướng HMI + idea M8 lên develop lúc 21:58.

## 3. Nền đã có và cái còn thiếu (đề xuất nhận định)

VCS hiện đã có các mảnh nền: fault preset có lịch tiêm theo thời gian,
scenario core pack, model analog sensor có noise/drift/wire-break, training
timeline tiêm lỗi và chấm điểm, journal/replay tất định theo sim time,
snapshot/restore, HMI designer/runtime riêng và 3D twin read-only.

Cái còn thiếu đúng như anh Tiến mô tả: **tính tổ hợp và kế thừa**. Chưa có
thư viện primitive sinh tín hiệu dùng lại được, chưa có IO scene load/save
thành tổ hợp trạng thái, chưa có kịch bản con kế thừa kịch bản cha bằng
diff override, chưa có campaign kèm assertion sinh test case và ma trận
bao phủ, và chưa có buổi diễn tập commissioning với vai người dẫn/operator
tách bạch trên ba cửa sổ.

## 4. Kiến trúc thư viện đề xuất: sáu lớp tổ hợp

Đề xuất của assistant, chưa duyệt. Mỗi lớp lưu vào thư viện và tái dùng
được độc lập; lớp trên tổ hợp lớp dưới:

1. **Primitive tín hiệu:** step, ramp, sine, noise có seed, drift, spike,
   dropout, stuck-at, lượng tử hóa, trễ, lọc. Tất định theo sim time +
   seed, replay trùng hash; cùng đầu vào luôn cho cùng đầu ra.
2. **Model sensor/meter:** nhiệt độ, áp suất, lưu lượng, mức, dòng điện,
   rung — kèm hợp đồng tín hiệu đầy đủ: scaling raw/eng, đơn vị, dải,
   chất lượng tín hiệu. Bài học hotfix AF01 (label 9527% do raw 0..27648
   bị hiểu là phần trăm, PR #223) áp dụng nguyên vẹn: thiếu hợp đồng
   scaling là sinh tín hiệu đúng tên vẫn sai giá trị.
3. **Injector theo role thiết bị:** overload, pull-cord, kẹt băng, mất
   feedback, contactor dính, van kẹt, sensor đứt dây — gắn vào slot
   template M7 (docs/plans/M7-blender-3d-library-idea.md/mục 13), tự biết
   tag nào thuộc thiết bị nào thay vì khai tay từng tag.
4. **IO scene:** một tổ hợp trạng thái IO tại một thời điểm — permissive,
   setpoint, chế độ vận hành. Load scene là cả dây chuyền vào trạng thái
   đó; sửa rồi save thành scene mới, scene lớn tổ hợp từ scene nhỏ.
5. **Timeline kịch bản tổ hợp:** ghép scene + injector theo thời gian, độ
   trễ và trigger — thời gian tuyệt đối, điều kiện tín hiệu vượt ngưỡng,
   bước sequence, thao tác operator, ngẫu nhiên có seed trong cửa sổ.
   Kịch bản con **kế thừa** kịch bản cha bằng diff override, cùng cơ chế
   instance-diff đã chốt cho template M7
   (docs/plans/M7-blender-3d-library-idea.md/mục 15.6): sửa ở cấp dưới
   không phá cấp trên, thư viện cập nhật thì dự án nhận diff để duyệt.
6. **Campaign + test case:** kịch bản kèm assertion kỳ vọng phản ứng —
   alarm nào, interlock nào, trong bao lâu — tự sinh test case; ma trận
   bao phủ lỗi × thiết bị cho thấy tình huống nào chưa từng tiêm.

Nhiễu loạn môi trường nằm ở lớp 1–2: nhiệt độ môi trường dao động
ngày/đêm, tải liệu biến thiên, sụt áp nguồn, độ ẩm, bụi bám sensor. Khi
commissioning, user load scene vận hành bình thường rồi tiêm dần nhiễu và
lỗi phức hợp, lưu lại thành kịch bản của dự án; dự án sau kế thừa tiếp.
Đó là cơ chế "VCS có tính kế thừa và phát triển khi vận hành" trong ý
tưởng gốc.

Ví dụ kịch bản phức hợp đã thảo luận — crusher "ca đêm mưa": load scene
đầy tải, nhiệt độ môi trường giảm dần, độ ẩm làm sensor mức BIN01 drift
+8% trong 20 phút, liệu ướt làm dòng CR01 dao động, t=15 phút sụt áp
nguồn 0,5 giây, t=18 phút pull-cord BC02. Kỳ vọng: alarm drift không báo
giả quá sớm, CR01 không trip oan vì sụt áp, dây chuyền dừng đúng thứ tự
khi pull-cord, AF01 decel hết mới mất RUN_FB. Một kịch bản như vậy ghép
từ khoảng sáu khối thư viện, mỗi khối dùng lại được cho dự án khác.

## 5. Ba vấn đề thiết kế khó (đề xuất)

1. **Xung đột nguồn ghi.** Hai khối cùng lái một tag — scene đặt setpoint,
   injector ép giá trị, model sensor sinh tín hiệu. Cần luật ưu tiên tường
   minh theo lớp và hiển thị nguồn đang thắng; không để khối sau ghi đè
   lặng khối trước.
2. **Trigger.** Ngoài thời gian tuyệt đối cần kích hoạt theo điều kiện để
   kịch bản "sống" thay vì băng ghi sẵn: dòng vượt ngưỡng, bước sequence
   tới, operator thao tác, ngẫu nhiên có seed trong cửa sổ thời gian.
3. **Ba cấp thư viện.** Core đi kèm VCS, thư viện công ty dùng chung các
   dự án, thư viện riêng dự án. Kế thừa chạy xuống; sửa ở cấp dưới không
   phá cấp trên; core cập nhật thì dự án nhận diff duyệt, cùng cơ chế
   template M7.

Nguồn tín hiệu bổ sung đáng giá: **historian replay** — phát lại dữ liệu
vận hành thật của dự án cũ làm nhiễu nền cho dự án mới, khi có dữ liệu
thật docs/OWNER-INBOX.md/X-010.

**Gate kịch bản** đề xuất bắt buộc như gate element M7: tất định (chạy hai
lần trùng hash), biên giá trị hợp lệ, không tiêm lặng ngoài phạm vi khai,
assertion không xanh giả. Kịch bản vào thư viện chuẩn phải qua gate này.

## 6. Buổi diễn tập commissioning (đề xuất theo định hướng mục 2)

- **Điều khiển trực tiếp quan trọng hơn kịch bản đóng gói.** Người dẫn
  diễn tập tiêm lỗi bất ngờ giữa chừng, tăng/giảm nhiễu môi trường bằng
  tay, đóng băng thời gian để cả đội bàn, tua lại snapshot trước sự cố
  chạy lại phương án khác. Timeline kịch bản là khung, không phải băng
  phát một chiều.
- **Hai vai tách bạch.** Màn vận hành giống hiện trường để đội thao tác;
  bàn điều khiển riêng cho người dẫn — chọn scene, tiêm lỗi, xem đáp án kỳ
  vọng. Người diễn tập không thấy trước lỗi sắp tới.
- **Checklist và debrief.** Đi theo trình tự commissioning thật: kiểm
  permissive, khởi động từng thiết bị, chạy chuỗi, dừng khẩn, khôi phục
  sau mất điện. Mọi thao tác/alarm/tiêm lỗi có journal + sim time nên
  debrief phát lại đúng thời điểm sự cố, dừng hình bàn quyết định. Chỗ đội
  lúng túng hoặc lỗi logic lộ ra thành punch/OQ sửa trước hiện trường.
- **Chỉ số sẵn sàng:** thời gian khôi phục sau sự cố, tỉ lệ lỗi xử lý đúng
  quy trình, bao phủ tình huống bất thường đã tập — căn cứ nói đội sẵn
  sàng thay vì cảm tính.
- **Không biến operator khách thành kỳ thi.** Operator khách diễn tập để
  quen hệ thống; đánh giá ở dạng quan sát/góp ý trong debrief, số liệu
  chi tiết là của đội nội bộ dùng cải tiến kịch bản.
- **Tình huống ca vận hành:** bàn giao ca giữa chừng, mất liên lạc với
  hiện trường, khởi động lại sau mất điện toàn nhà máy — những chỗ
  commissioning thật hay vấp mà test logic không chạm.
- **Diễn tập từ xa:** operator khách ở nhà máy, đội dẫn ở văn phòng;
  yêu cầu độ trễ thấp và phân quyền chặt, cửa sổ VCS không bao giờ lộ
  sang phía khách.
- **Ngôn ngữ/thuật ngữ** theo ngôn ngữ operator khách dùng thật, khớp tài
  liệu vận hành sẽ bàn giao.

Ranh giới trung thực: diễn tập chứng minh đội và logic sẵn sàng, **không
thay nghiệm thu thiết bị thật**; chạy kịch bản tiêm lỗi là bằng chứng kiểm
thử logic, không tự thành bằng chứng FAT nếu không qua phiên FAT ký.

## 7. Ba cửa sổ độc lập: HMI / 3D / VCS (đề xuất theo định hướng mục 2)

- **Cửa sổ HMI** — operator thao tác như phòng điều khiển thật: faceplate,
  alarm, trend, khởi động chuỗi. Nơi tay nghề được tập.
- **Cửa sổ 3D** — thay việc chạy ra hiện trường nhìn thiết bị: băng nào
  đang quay, silo mức bao nhiêu, thiết bị nào đứng; operator học liên hệ
  màn hình với không gian thật trước khi công trình xong. Twin M7 là sân
  khấu của buổi diễn tập.
- **Cửa sổ VCS** — của người dẫn: log, trạng thái hệ thống, tiêm lỗi,
  scene, checklist, debrief. Operator khách không cần thấy cửa sổ này,
  tránh lộ đáp án và tránh thao tác nhầm vào tầng mô phỏng.

Hệ quả thiết kế đề xuất:

1. **Đồng bộ tuyệt đối:** ba cửa sổ cùng sim time, cùng trạng thái; đóng
   băng là cả ba đóng băng. Server là nguồn sự thật duy nhất, cửa sổ chỉ
   là mặt hiển thị.
2. **Phân quyền theo cửa sổ:** HMI được ra lệnh vận hành, 3D chỉ đọc tuyệt
   đối như đã chốt ở M6.6, chỉ VCS được tiêm lỗi và đổi scene. Operator
   khách mở nhầm cũng không chạm được tầng mô phỏng.
3. **Đa màn hình:** kéo mỗi cửa sổ sang một màn như phòng điều khiển thật,
   lưu bố cục theo người dùng. Cửa sổ trình duyệt độc lập làm được phần
   lớn hiện tại; vỏ Electron (đang hoãn theo waiver OQ-690) phát huy thêm
   khi có.

## 8. HMI giống thiết kế thực: hướng WinCC (đề xuất, chưa duyệt)

Trạng thái hiện tại đã kiểm trên develop 2026-12-27: HMI của VCS là
designer/runtime riêng (`hmi.yaml`, màn hình JSON, symbol/faceplate/trend
theo ISA-101, có kiosk), **chưa import hay render design WinCC từ TIA**.
WinCC trong docs mới ở mức spec và mục chờ dữ liệu xuất tag SCADA
docs/OWNER-INBOX.md/X-012.

Ba đường tới HMI giống thiết kế thực đã thảo luận:

- **Đường 1 — Import design WinCC Unified qua TIA Openness, chuyển đổi
  sang mô hình HMI của VCS để render.** Giống bố cục và gắn tag thật,
  chạy mọi nơi VCS chạy, không cần license WinCC, diễn tập từ xa được.
  Giới hạn: script/dynamic phức tạp chuyển đổi không hết; phần không
  chuyển được phải báo tường minh, không im lặng bỏ.
- **Đường 2 — Chạy WinCC runtime thật** nối PLCSIM/VCS qua OPC UA hoặc S7.
  Giống tuyệt đối vì chính là nó, nhưng cần máy Windows có license WinCC,
  nặng, phụ thuộc hạ tầng Siemens; hợp trạm diễn tập cố định.
- **Đường 3 — Lai:** import bố cục/symbol thật làm nền, faceplate/hành vi
  dùng của VCS. Rủi ro nuôi hai hệ symbol song song, giao diện "gần giống
  mà không giống" tệ cho quen tay.

Hướng đề xuất ghi lại theo bối cảnh dự án cũ Classic/Pro, dự án mới
Unified: **đường 1 làm chính cho Unified** (đầu tư đúng hướng tương lai,
tài sản dùng lâu dài), **đường 2 làm trạm cố định cho Classic/Pro** (xuất
design Classic qua Openness bị giới hạn, không đầu tư chuyển đổi cho công
nghệ đang lùi; số dự án cũ giảm dần nên chi phí trạm tự teo), **đường 3
chỉ fallback** cho màn hình cụ thể không chuyển đổi được ở đường 1 và phải
ghi rõ màn nào lai.

Khả thi đường 1 phụ thuộc mức Openness xuất được design Unified; assistant
chưa khẳng định tỉ lệ chuyển đổi. **Spike đo trước cam kết:** trên một
project TIA mẫu thật có WinCC Unified design (docs/OWNER-INBOX.md/X-015),
xuất design và đo tỉ lệ object/tag binding/dynamic/script chuyển đổi
được, phần nào mất, rồi mới quyết định phạm vi đường 1 bằng số liệu.

## 9. Quan hệ với milestone khác

- **M7 là nền trực tiếp:** slot template cho injector gắn theo role, thuộc
  tính/hợp đồng tín hiệu của slot, twin 3D làm sân khấu diễn tập
  (docs/plans/M7-blender-3d-library-idea.md/mục 13, mục 14, mục 15).
  M7 trả lời "dây chuyền trông thế nào, gắn tag ra sao"; M8 trả lời "dây
  chuyền cư xử thế nào khi môi trường và thiết bị giở chứng".
- M6 đã ký đóng; M8 không mở lại bất biến FAT/read-only của M6.6. Cửa sổ
  3D giữ read-only tuyệt đối; lệnh vận hành chỉ qua cửa sổ HMI/faceplate.
- M9 clinker cooler và M10+ hãng khác giữ nguyên. Thư viện kịch bản trung
  lập hãng; kịch bản riêng theo loại dự án của công ty đi theo cấp thư
  viện công ty.
- Dữ liệu thật liên quan: docs/OWNER-INBOX.md/X-010 (historian replay),
  docs/OWNER-INBOX.md/X-012 (xuất tag SCADA),
  docs/OWNER-INBOX.md/X-014 (consumer list cho slot M7),
  docs/OWNER-INBOX.md/X-015 (project WinCC Unified mẫu cho spike HMI).

## 10. Chia phase dự kiến (đề xuất, chưa duyệt)

Mỗi phase plan riêng `docs/plans/P8.x.x.md`, quyết định tầng C trình anh
Tiến chốt, gate độc lập FULL, Help/tutorial cập nhật cùng PR:

- **M8.0 Spike HMI Unified + schema thư viện:** spike đo chuyển đổi design
  Unified trên dữ liệu X-015; chốt schema primitive/scene/kịch bản (tầng
  C). Nghiệm thu: số liệu tỉ lệ chuyển đổi + phần mất tường minh; schema
  validate strict.
- **M8.1 Primitive + sensor/meter + injector theo role:** thư viện lớp
  1–3, gate kịch bản. Nghiệm thu: tất định replay trùng hash, injector
  gắn slot crusher chạy đúng, probe xung đột nguồn ghi.
- **M8.2 IO scene + timeline tổ hợp + kế thừa:** load/save scene, trigger,
  diff override, ba cấp thư viện. Nghiệm thu: kịch bản phức hợp crusher
  dựng từ khối thư viện, kịch bản con sửa không phá cha.
- **M8.3 Ba cửa sổ + buổi diễn tập:** cửa sổ HMI/3D/VCS độc lập, phân
  quyền theo cửa sổ, bàn dẫn tiêm trực tiếp/freeze/rewind, checklist +
  debrief replay. Nghiệm thu: journey diễn tập trọn buổi trên crusher,
  operator không chạm được tầng mô phỏng.
- **M8.4 Campaign/test case + thư viện công ty:** assertion sinh test,
  ma trận bao phủ, đóng gói thư viện, tutorial/Help. Nghiệm thu: campaign
  sinh test chạy xanh/đỏ đúng, ma trận bao phủ đo được.

## 11. Câu hỏi mở và quyết định tầng C cần thảo luận

1. Schema primitive/scene/kịch bản là tầng C: trường bắt buộc, version/
   migration, kịch bản bên thứ ba khai theo schema nào.
2. Luật ưu tiên xung đột nguồn ghi theo lớp và cách hiển thị nguồn thắng.
3. Phạm vi đường 1 HMI Unified sau spike X-015: object/dynamic/script nào
   cam kết chuyển đổi, phần mất xử lý ra sao (fallback đường 3 từng màn).
4. Trạm đường 2 cho Classic/Pro: license/máy cố định ai vận hành, nối
   PLCSIM hay VCS qua OPC UA/S7.
5. Phân quyền ba cửa sổ và diễn tập từ xa: xác thực operator khách, cửa
   sổ VCS không lộ, độ trễ chấp nhận được.
6. Đánh giá buổi diễn tập: chỉ số nào ghi, ai xem số liệu chi tiết của
   operator khách, lưu trữ biên bản debrief bao lâu.
7. Quản trị ba cấp thư viện: ai duyệt kịch bản vào cấp công ty, gate kịch
   bản áp ở cấp nào, loại bỏ kịch bản không dùng.
8. Historian replay X-010 làm nhiễu nền: ẩn danh, dịch thời gian, khớp
   tag dự án cũ sang dự án mới thế nào.
