# M7 (đặt tạm) — Thư viện 3D element Blender + gợi ý mapping (IDEA, 2026-12-27)

## Mục lục

- [1. Trạng thái và nguồn gốc](#1-trạng-thái-và-nguồn-gốc)
- [2. Tầm nhìn](#2-tầm-nhìn)
- [3. Catalog element đề xuất](#3-catalog-element-đề-xuất)
- [4. Option cho từng loại consumer/equipment](#4-option-cho-từng-loại-consumerequipment)
- [5. Động cơ gợi ý mapping](#5-động-cơ-gợi-ý-mapping)
- [6. Lắp scene và phân phối thư viện](#6-lắp-scene-và-phân-phối-thư-viện)
- [7. Chia phase dự kiến](#7-chia-phase-dự-kiến)
- [8. Câu hỏi mở và quyết định tầng C cần thảo luận](#8-câu-hỏi-mở-và-quyết-định-tầng-c-cần-thảo-luận)
- [9. Quan hệ với milestone khác](#9-quan-hệ-với-milestone-khác)

## 1. Trạng thái và nguồn gốc

**IDEA — CHƯA DUYỆT triển khai.** File này ghi lại hướng để thảo luận tiếp,
không phải plan phase đã chốt, không tự chốt quyết định tầng C nào.

Anh Tiến nói nguyên văn 2026-12-27 10:26 +07:

> "sau này a muốn build sẵn thư viện blender cho vcs, để user có thể mapping
> theo thiết bị dự án với từng 3D elem (có sẵn behavior). VCS gợi ý mapping
> trước (dựa trên thông số thiết bị, IO list, consumer list, equipment
> list...) , user duyệt và thay đổi nếu cần. có thể lựa chọn các option cho
> từng loại consumer/equipment (size, power, type,....). Cái này sẽ là một
> milestone lớn đặt tạm là M7. em ghi plan/idea để sau thảo luận tiếp (cho
> lên develop)"

Trước đó M7/M8 để trống làm điểm cắm, không đoán nội dung. Từ 2026-12-27,
**M7 có hướng là thư viện 3D element này (đặt tạm)**; M8 vẫn để trống.
M9 clinker cooler và M10+ hãng khác giữ nguyên như đã định.

Nền đã có: spike Blender headless dựng dây chuyền crusher 2026-12-27
(26 node, GLB 41.212 tam giác, pivot đúng trục, validate bằng `@vcs/twin`
xanh) và phase P6.6.4 đang triển khai (rotate `enableTag`/`scale`, model
crusher vào `examples/crusher-sequence/twin/`, gợi ý behavior draft,
pipeline `scripts/blender-crusher/`). M7 là bước nhân rộng từ một dây
chuyền mẫu thành thư viện dùng cho dự án thật của user.

## 2. Tầm nhìn

Build sẵn một **thư viện 3D element** bằng pipeline Blender headless
(script `parts.json` + `build.py` + kiểm asset tự động, Blender chạy ngoài
runtime/CI, GLB là artifact đã commit/phân phối). Mỗi element ứng với một
loại consumer/equipment công nghiệp, có sẵn:

- hình học low-poly đủ nhận diện, node đặt tên theo quy ước
  `<EQ>_<Part>`, node chuyển động có origin đúng pivot tâm trục/bản lề,
  object rotation gốc bằng 0 để behavior quay đúng trục;
- **behavior template theo role tín hiệu**: quay theo `runFb`/`speedFb`,
  van mở theo `openPct`, mức theo `levelPct`, nhấp nháy alarm, nhãn giá
  trị — user không phải tự nghĩ behavior cho từng thiết bị;
- **option tham số** (mục 4) để một element phủ nhiều cỡ/loại thiết bị.

User mở dự án của mình, VCS **gợi ý mapping trước** từng thiết bị trong dự
án ↔ element phù hợp kèm option đề xuất (mục 5); user duyệt hàng loạt,
sửa chỗ chưa đúng, xác nhận mới ghi. Mục tiêu: dự án vài chục thiết bị có
twin 3D chuyển động đúng trạng thái trong thời gian tính bằng phút duyệt,
không phải dựng model từ đầu, và không bao giờ gắn tag lặng — gợi ý sai
mà user không thấy là sai im lặng nguy hiểm hơn không có twin.

Ngoài tầm nhìn (giữ nguyên bất biến M6.6): twin read-only tuyệt đối,
không điều khiển thiết bị từ 3D; model thư viện là minh họa vận hành,
không phải bản vẽ chế tạo, không phải bằng chứng FAT.

## 3. Catalog element đề xuất

Theo họ consumer/equipment, ưu tiên họ đã có equipment model/role trong
VCS để behavior template bám role thật:

| Họ element | Biến thể gợi ý | Node chuyển động | Role tín hiệu kỳ vọng |
|---|---|---|---|
| Motor DOL | chân đế/mặt bích, có/không quạt che | trục + khớp nối | `runCmd`, `runFb`, `overloadOk` |
| Motor VFD | như DOL + tủ biến tần rời | trục | `runCmd`, `runFb`, `speedRef`, `speedFb`, `vfdFaultOk` |
| Conveyor | ngang/nghiêng, có/không che, tripper | con lăn đầu/đuôi, gân băng | `runFb`, `overloadOk`, `pullCord`, `zeroSpeed` |
| Apron/belt feeder | phễu cấp liệu | con lăn, thanh xích | `speedFb` (VFD) hoặc `runFb` |
| Crusher | hàm/nón/búa, cutaway tùy chọn | rotor/jaw | `runFb`, dòng `CT`, nhiệt `TT` |
| Fan/blower | ly tâm/hướng trục | cánh quạt | `runFb`, `overloadOk` |
| Pump | ly tâm/trục vít | trục + khớp nối | `runFb`, áp/lưu lượng nếu có |
| Valve on/off | bi/bướm/cổng, actuator khí/điện | đĩa/lá van, ty van | `openCmd`, `openFb`, `closeFb` |
| Control valve | cầu/bướm + positioner | ty van translate | `openPct` |
| Damper | lá đơn/nhiều lá | lá damper xoay | `openPct` hoặc open/close fb |
| Tank/silo/bin | trụ đứng/nằm, đáy nón/phẳng, khung vòng | mức liệu scaleY, nắp | `levelPct`, `LSH/LSHH/LSL` |
| Mixer/agitator | cánh khuấy đứng/ngang | trục + cánh | `runFb`, `overloadOk` |
| Screen | rung/nghiêng | hộp sàng rung translate nhỏ | `runFb` |
| Sensor/switch | mức/áp/nhiệt/tốc độ, pull-cord | đèn trạng thái | DI/AI tương ứng |
| Panel/ESTOP | tủ điện, cột đèn, nút dừng khẩn | đèn alarm blink | `ESTOP_OK`, alarm |

Mỗi element khai trong catalog: id/version, họ + biến thể, danh sách node
(tĩnh/chuyển động, pivot, trục), behavior template theo role, option schema
(mục 4), ngân sách tam giác/byte mỗi instance, LOD nếu cần, ảnh preview,
ghi chú giới hạn hình học. Element dùng instancing khi lặp nhiều instance
cùng biến thể để scene lớn không phình ngân sách vẽ.

## 4. Option cho từng loại consumer/equipment

Option là tham số user chọn khi duyệt mapping, ví dụ:

- **Size**: kích thước chính (dài/rộng/cao, đường kính, chiều dài băng,
  dung tích silo) — chọn theo dải có sẵn hoặc nhập số trong giới hạn.
- **Power**: công suất kW (quyết định cỡ motor/tủ điện hiển thị, nhãn).
- **Type**: biến thể họ (DOL/VFD, kiểu van, kiểu lắp chân đế/mặt bích,
  hướng xả trái/phải, cutaway hay kín).
- **Điện**: điện áp, số cực/tốc độ danh định (chỉ để nhãn + tốc độ hiển
  thị đề xuất, không giả lập điện).
- **Trình bày**: màu sơn theo chuẩn nhà máy, vật liệu, hiện/ẩn phụ kiện
  (che đai, phễu, cột đèn), tốc độ hiển thị của behavior.

Hai cách hiện thực cần thảo luận (mục 8): biến thể dựng sẵn trong thư viện
(chọn là dùng ngay, thư viện phình theo tổ hợp option) hay parametric sinh
GLB theo option đã chọn bằng pipeline Blender (gọn thư viện, nhưng cần
bước sinh + kiểm asset trong luồng duyệt và pin sha256 theo bản sinh).
Hướng lai khả thi: biến thể phổ biến dựng sẵn, option size/power chỉ đổi
scale/nhãn, parametric chỉ cho element mà hình học thật sự đổi theo option.

## 5. Động cơ gợi ý mapping

Đầu vào (đã có hoặc sẽ có trong dự án VCS):

- **Equipment list**: equipment id, model (`motor_dol`, `motor_vfd`,
  `conveyor_simple`, `silo_bin`...), params (công suất, dung tích...).
- **IO list**: tag, signal/role (`runFb`, `speedFb`, `overloadOk`...),
  kiểu, đơn vị, dải đo — role là bằng chứng mạnh nhất cho behavior.
- **Consumer list**: danh sách tải điện (consumer, power kW, type, điện
  áp, khởi động DOL/VFD/soft-start) — nguồn chọn cỡ/biến thể motor và
  đối chiếu equipment; định dạng chuẩn của consumer list là câu hỏi mở
  (mục 8) vì mỗi dự án một mẫu bảng.
- **Thông số thiết bị**: datasheet nhập tay/import (size, power, type).
- **Topology/C&E** nếu có: thứ tự dòng vật liệu để gợi ý bố trí scene và
  kiểm tính nhất quán (thiết bị trong C&E mà chưa có element thì cảnh báo).

Cách chấm: tất định, giải thích được — mỗi gợi ý kèm bằng chứng ("model
`motor_vfd` + có `speedFb` % + consumer 75 kW → element `motor-vfd`
size L, behavior rotate scale 3,6") và độ tin cậy; không LLM/mạng trong
gợi ý, cùng nguyên tắc `suggestTwinMappings` P6.6.2. Điểm theo khớp
model/role/đơn vị/công suất/tên, xếp hạng giảm dần, hòa thì thứ tự ổn
định theo id.

Luồng duyệt: bảng gợi ý toàn dự án → user duyệt hàng loạt các gợi ý tin
cậy cao, sửa từng dòng (đổi element/option/tag/behavior tốc độ), xem
preview scene trước khi ghi → xác nhận mới ghi `twin.yaml` etag atomic +
audit, validate toàn bộ trước ghi, phân quyền/internal lọc vai như mapping
editor hiện tại. **Không tự gắn lặng**: đặc biệt `RUN_FB` ≠ `RUN_CMD`,
`speedRef` ≠ `speedFb` — máy gợi ý theo role nhưng user là người chốt tag.
Thiết bị không khớp element nào thì để trống có cảnh báo, không ép gắn
element gần giống.

## 6. Lắp scene và phân phối thư viện

- Bố trí ban đầu từ topology (thứ tự dòng vật liệu thành hàng, khoảng
  cách theo size element), user kéo/thả + gizmo chỉnh transform, bookmark
  camera; scene nhiều instance cùng element dùng instancing + ngân sách
  tổng như P6.6.2.
- Thư viện phân phối dạng **pack** như hệ pack M6.5: version, pin sha256
  từng GLB, validator khi cài/bật/nâng cấp, chỉ pack winner đã bật mới
  phục vụ model; element nội bộ của khách lọc theo vai như node internal.
- Kiểm asset tự động trong pipeline sinh element: node đủ tên, pivot lệch
  ≤ 1 mm, rotation gốc 0, khe hở theo danh sách điểm tựa, ngân sách tam
  giác/byte, GLB không extension nén bị validator từ chối, render preview
  kiểm bằng mắt. Element không qua kiểm thì không vào catalog.
- Ngân sách scene lớn trên GPU/tablet thật phải đo riêng trước khi hứa
  số lượng thiết bị; swiftshader không phải bằng chứng hiệu năng.

## 7. Chia phase dự kiến

Mỗi phase plan riêng `docs/plans/P7.x.x.md`, quyết định tầng C trình anh
chốt A/B, gate độc lập FULL, Help/tutorial cập nhật cùng PR:

- **M7.0 Spike catalog + schema element**: chốt schema element/option/
  behavior template (tầng C), dựng thử 3–5 element qua pipeline, đo ngân
  sách. Nghiệm thu: schema validate strict, element mẫu qua kiểm asset +
  validator, mapping tay vào một project mẫu chạy behavior đúng.
- **M7.1 Động cơ gợi ý mapping**: chấm điểm + bằng chứng + bảng duyệt
  hàng loạt + ghi etag/audit. Nghiệm thu: gợi ý đúng trên crusher +
  motor-interlock + một IO/consumer list mẫu ẩn danh, không ghi khi chưa
  xác nhận, probe phân quyền/sai role.
- **M7.2 Thư viện element đợt 1**: các họ mục 3 theo thứ tự giá trị
  (motor/conveyor/valve/tank/fan/pump trước), option size/power/type.
  Nghiệm thu: mỗi element có preview, behavior template test theo role,
  ngân sách đo được.
- **M7.3 Lắp scene + duyệt hàng loạt**: bố trí từ topology, gizmo,
  preview trước ghi, scene lớn instancing. Nghiệm thu: journey người mới
  từ import IO list tới twin chạy được, đo FPS GPU thật.
- **M7.4 Pack/phân phối + tutorial/Help**: đóng gói thư viện, nâng cấp
  version không phá mapping cũ, chương tutorial + kit training cập nhật.
  Nghiệm thu: cài/nâng pack qua validator, mapping cũ giữ nguyên hoặc
  báo lệch tường minh, ma trận bao phủ xanh.

## 8. Câu hỏi mở và quyết định tầng C cần thảo luận

1. Schema element/option/behavior template là tầng C: trường nào bắt
   buộc, version/migration khi schema đổi, element của bên thứ ba khai
   theo schema nào.
2. Parametric sinh GLB theo option hay biến thể dựng sẵn, hay lai (mục 4);
   nếu sinh tại chỗ thì Blender chạy ở đâu (máy user/kit offline/server),
   thời gian sinh và kiểm asset trong luồng duyệt ra sao.
3. Định dạng pack thư viện: dùng nguyên hệ pack M6.5 hay định dạng riêng;
   ký số/nguồn gốc element, bản quyền model khi phân phối cho khách.
4. Consumer list chuẩn: cột tối thiểu (consumer, power, type, điện áp,
   khởi động), import từ Excel/CSV mẫu nào, đối chiếu consumer ↔
   equipment khi tên lệch nhau.
5. Tốc độ hiển thị vs tốc độ thật cho từng họ (trần 3600 °/s, aliasing),
   mặc định theo công suất/số cực hay cố định theo họ.
6. Ngân sách scene lớn/GPU/tablet: trần instance/tam giác cho dự án thật,
   LOD và instancing bắt buộc từ ngưỡng nào.
7. Mức tự động được phép: gợi ý tin cậy cao có được duyệt hàng loạt một
   chạm không, ngưỡng nào bắt buộc duyệt từng dòng (tag lệnh/feedback).
8. Element cho thiết bị đặc thù của khách: user tự dựng bằng Blender
   theo quy ước node/pivot rồi nhập vào thư viện dự án theo đường nào,
   kiểm asset nào áp dụng.

## 9. Quan hệ với milestone khác

- **P6.6.4 là nền trực tiếp**: rotate `enableTag`/`scale`, model crusher
  mẫu, pipeline `scripts/blender-crusher/`, gợi ý behavior draft theo
  role. M7 nhân rộng ba thứ đó thành catalog + gợi ý toàn dự án.
- M6 đã ký đóng; M7 không mở lại bất biến FAT/read-only của M6.6.
- M8 vẫn để trống điểm cắm. M9 clinker cooler và M10+ hãng khác giữ
  nguyên; thư viện element M7 trung lập hãng, element riêng của hãng
  (nếu có) đi theo pack, không vào lõi.
- X-011 (mô hình hiện trường thật) vẫn mở độc lập: thư viện element là
  model minh họa theo loại thiết bị, không thay mô hình đúng kích thước
  hiện trường khi dự án yêu cầu.
