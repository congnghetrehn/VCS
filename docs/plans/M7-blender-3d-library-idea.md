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
- [10. Ý tưởng assistant đề xuất thêm (chưa duyệt — chờ thảo luận sâu)](#10-ý-tưởng-assistant-đề-xuất-thêm-chưa-duyệt--chờ-thảo-luận-sâu)
  - [10.1 Taxonomy element: hai lớp nhà máy xi măng + công nghiệp chung](#101-taxonomy-element-hai-lớp-nhà-máy-xi-măng--công-nghiệp-chung)
  - [10.2 Parametric thật và ngân sách scene](#102-parametric-thật-và-ngân-sách-scene)
  - [10.3 Thư viện behavior template theo role](#103-thư-viện-behavior-template-theo-role)
  - [10.4 Động cơ gợi ý sâu](#104-động-cơ-gợi-ý-sâu)
  - [10.5 Lắp scene tự động và template dây chuyền](#105-lắp-scene-tự-động-và-template-dây-chuyền)
  - [10.6 Nhập model ngoài của hãng/khách](#106-nhập-model-ngoài-của-hãngkhách)
  - [10.7 Quản trị thư viện và kiểm định element](#107-quản-trị-thư-viện-và-kiểm-định-element)
  - [10.8 AI hỗ trợ có kiểm soát](#108-ai-hỗ-trợ-có-kiểm-soát)
  - [10.9 Giá trị training/FAT](#109-giá-trị-trainingfat)
- [11. MVP, chỉ số thành công, rủi ro và câu hỏi thảo luận sâu](#11-mvp-chỉ-số-thành-công-rủi-ro-và-câu-hỏi-thảo-luận-sâu)
- [12. Tận dụng model native E3D/Inventor của dự án thật (đề xuất, chưa duyệt)](#12-tận-dụng-model-native-e3dinventor-của-dự-án-thật-đề-xuất-chưa-duyệt)
  - [12.1 Kết luận đề xuất: lai hai lớp, không dựng lại từng dự án](#121-kết-luận-đề-xuất-lai-hai-lớp-không-dựng-lại-từng-dự-án)
  - [12.2 Metadata quan trọng hơn mesh](#122-metadata-quan-trọng-hơn-mesh)
  - [12.3 Khóa nối dữ liệu](#123-khóa-nối-dữ-liệu)
  - [12.4 Ba mức thay thế theo họ thiết bị](#124-ba-mức-thay-thế-theo-họ-thiết-bị)
  - [12.5 Fit/scale parametric theo kích thước thật](#125-fitscale-parametric-theo-kích-thước-thật)
  - [12.6 Pipeline nhập model native](#126-pipeline-nhập-model-native)
  - [12.7 Quy trình user và nhập lại bản sửa đổi](#127-quy-trình-user-và-nhập-lại-bản-sửa-đổi)
  - [12.8 Pilot đo trước khi chốt (cũng là dữ liệu thật X-011)](#128-pilot-đo-trước-khi-chốt-cũng-là-dữ-liệu-thật-x-011)
  - [12.9 Rủi ro và giới hạn](#129-rủi-ro-và-giới-hạn)
- [13. Template theo loại dự án của công ty (đề xuất, chưa duyệt)](#13-template-theo-loại-dự-án-của-công-ty-đề-xuất-chưa-duyệt)
  - [13.1 Template dây chuyền là đơn vị tái sử dụng chính](#131-template-dây-chuyền-là-đơn-vị-tái-sử-dụng-chính)
  - [13.2 Schema template: slot, tham số, gói tùy chọn](#132-schema-template-slot-tham-số-gói-tùy-chọn)
  - [13.3 On/off theo equipment list thực + gắn tag tự động](#133-onoff-theo-equipment-list-thực--gắn-tag-tự-động)
  - [13.4 Scale theo công suất: cấp rời rạc trước, parametric sau](#134-scale-theo-công-suất-cấp-rời-rạc-trước-parametric-sau)
  - [13.5 Quản trị template](#135-quản-trị-template)
  - [13.6 Kết hợp với lai native và thứ tự dựng](#136-kết-hợp-với-lai-native-và-thứ-tự-dựng)
  - [13.7 Rủi ro và chỉ số đo](#137-rủi-ro-và-chỉ-số-đo)
- [14. Thuộc tính/behavior đặt sẵn cho template và nguồn dữ liệu dự án (đề xuất, chưa duyệt)](#14-thuộc-tínhbehavior-đặt-sẵn-cho-template-và-nguồn-dữ-liệu-dự-án-đề-xuất-chưa-duyệt)
  - [14.1 Nhóm thuộc tính đặt sẵn theo slot/element](#141-nhóm-thuộc-tính-đặt-sẵn-theo-slotelement)
  - [14.2 Behavior đặt sẵn theo họ thiết bị](#142-behavior-đặt-sẵn-theo-họ-thiết-bị)
  - [14.3 Nguồn dữ liệu dự án → thuộc tính](#143-nguồn-dữ-liệu-dự-án--thuộc-tính)
  - [14.4 Cách lấy và điền thuộc tính](#144-cách-lấy-và-điền-thuộc-tính)
  - [14.5 Kiểm chéo nhất quán giữa các nguồn](#145-kiểm-chéo-nhất-quán-giữa-các-nguồn)
  - [14.6 Dùng thông tin trên twin và ranh giới trung thực](#146-dùng-thông-tin-trên-twin-và-ranh-giới-trung-thực)
- [15. Quyết định tầng C đã chốt (2026-12-27)](#15-quyết-định-tầng-c-đã-chốt-2026-12-27)
  - [15.1 Q1=A — Template theo loại dự án là đơn vị tái sử dụng chính](#151-q1a--template-theo-loại-dự-án-là-đơn-vị-tái-sử-dụng-chính)
  - [15.2 Q2=A — Parametric lai, sinh phía thư viện, đóng pack](#152-q2a--parametric-lai-sinh-phía-thư-viện-đóng-pack)
  - [15.3 Q3=A — Duyệt mapping theo tầng tin cậy](#153-q3a--duyệt-mapping-theo-tầng-tin-cậy)
  - [15.4 Hệ quả bắt buộc kèm theo](#154-hệ-quả-bắt-buộc-kèm-theo)
  - [15.5 Q4=A — Schema slot/element đóng băng cứng ngay M7.0](#155-q4a--schema-slotelement-đóng-băng-cứng-ngay-m70)
  - [15.6 Q5=A — Instance dự án lưu diff so với template+version](#156-q5a--instance-dự-án-lưu-diff-so-với-templateversion)
  - [15.7 Q6=A — Gate kiểm định element bắt buộc](#157-q6a--gate-kiểm-định-element-bắt-buộc)
  - [15.8 Cơ sở đào sâu kèm quyết định Q4–Q6](#158-cơ-sở-đào-sâu-kèm-quyết-định-q4q6)
- [16. Đào sâu thư viện 3D/template (thảo luận tối 2026-12-27, đề xuất chưa duyệt triển khai)](#16-đào-sâu-thư-viện-3dtemplate-thảo-luận-tối-2026-12-27-đề-xuất-chưa-duyệt-triển-khai)
  - [16.1 Chuẩn hóa hợp đồng slot dùng chung M7–M8](#161-chuẩn-hóa-hợp-đồng-slot-dùng-chung-m7m8)
  - [16.2 An toàn và bảo trì](#162-an-toàn-và-bảo-trì)
  - [16.3 Nameplate và datasheet](#163-nameplate-và-datasheet)
  - [16.4 Vòng đời thư viện](#164-vòng-đời-thư-viện)
  - [16.5 Checklist commissioning theo slot](#165-checklist-commissioning-theo-slot)
  - [16.6 Tìm kiếm và preview thư viện](#166-tìm-kiếm-và-preview-thư-viện)
  - [16.7 Mức chi tiết theo zoom (LOD ngữ nghĩa)](#167-mức-chi-tiết-theo-zoom-lod-ngữ-nghĩa)
  - [16.8 AI sinh element](#168-ai-sinh-element)
  - [16.9 Hiển thị dòng liệu và quá trình](#169-hiển-thị-dòng-liệu-và-quá-trình)
  - [16.10 Cộng tác duyệt mapping](#1610-cộng-tác-duyệt-mapping)
  - [16.11 Offline và bảo mật](#1611-offline-và-bảo-mật)
- [17. Chi tiết hóa phase P7.x và cổng nghiệm thu G7 (đề xuất 2026-12-27)](#17-chi-tiết-hóa-phase-p7x-và-cổng-nghiệm-thu-g7-đề-xuất-2026-12-27)
  - [17.1 P7.0 — Hợp đồng slot/element/role/signal, đóng băng schema v1](#171-p70--hợp-đồng-slotelementrolesignal-đóng-băng-schema-v1)
  - [17.2 P7.1 — Pipeline element + gate kiểm định + thư viện đợt crusher](#172-p71--pipeline-element--gate-kiểm-định--thư-viện-đợt-crusher)
  - [17.3 P7.2 — Template crusher trọn vòng (MVP)](#173-p72--template-crusher-trọn-vòng-mvp)
  - [17.4 P7.3 — Động cơ gợi ý mapping + duyệt cộng tác](#174-p73--động-cơ-gợi-ý-mapping--duyệt-cộng-tác)
  - [17.5 P7.4 — Lắp scene, tìm kiếm/preview, LOD, dòng liệu](#175-p74--lắp-scene-tìm-kiếmpreview-lod-dòng-liệu)
  - [17.6 P7.5 — An toàn/bảo trì, nameplate/QR/datasheet, checklist slot](#176-p75--an-toànbảo-trì-nameplateqrdatasheet-checklist-slot)
  - [17.7 P7.6 — Pack, vòng đời, offline/bảo mật, AI sinh element nháp](#177-p76--pack-vòng-đời-offlinebảo-mật-ai-sinh-element-nháp)
  - [17.8 P7.7 — Lai native E3D/Inventor pilot](#178-p77--lai-native-e3dinventor-pilot)
  - [17.9 P7.8 — Template loại dự án thứ hai + tutorial/Help/kit trọn](#179-p78--template-loại-dự-án-thứ-hai--tutorialhelpkit-trọn)
  - [17.10 Cổng nghiệm thu G7.x và ký đóng G7](#1710-cổng-nghiệm-thu-g7x-và-ký-đóng-g7)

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

> Cập nhật 2026-12-27: Q1=A đã chốt template theo loại dự án là đơn
> vị tái sử dụng chính (mục 15.1); thứ tự phase dưới đây điều chỉnh
> theo quyết định đó khi lập plan phase, không dựng catalog element
> lẻ trước template.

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

> Cập nhật 2026-12-27: câu 2 (parametric) và câu 7 (mức tự động
> duyệt) đã chốt A ở mục 15.2/15.3; các câu còn lại vẫn mở.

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
   equipment khi tên lệch nhau. Mẫu thật ẩn danh đã ghi
   docs/OWNER-INBOX.md/X-014 (anh Tiến cấp sau, cần trước M7.0/M7.1).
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

## 10. Ý tưởng assistant đề xuất thêm (chưa duyệt — chờ thảo luận sâu)

> Toàn bộ mục 10–11 là ý tưởng assistant tự phát triển theo chỉ định
> 2026-12-27 10:27 +07 ("em tự phát triển thêm các ý tưởng cho M7 ghi vào
> plan nhé. A chỉ định hướng ban đầu như thế. sẽ quay lại thảo luận sâu
> sau"). Định hướng gốc của anh Tiến là mục 1–9; mục 10–11 **chưa được
> anh duyệt**, ghi để thảo luận, không tự chốt.

### 10.1 Taxonomy element: hai lớp nhà máy xi măng + công nghiệp chung

Đề xuất tổ chức catalog hai lớp để vừa đúng miền của anh, vừa tái dùng
cho dự án ngoài xi măng:

- **Lớp miền xi măng**: crusher (hàm/nón/búa/roller), raw mill (bi/vertical
  roller), kiln (ống lò quay + bệ đỡ + vòng răng + burner), cooler (ghi,
  quạt), cement mill, silo nguyên liệu/bột liệu/clinker/xi măng, packing
  (máy đóng bao, băng tải bao), hệ cấp liệu than, tháp trao đổi nhiệt
  (cyclone + duct), lọc bụi túi/điện. Đây là họ có giá trị demo/training
  cao nhất vì đúng dây chuyền anh làm; kiln/cooler nối thẳng M9 clinker
  cooler sau này.
- **Lớp công nghiệp chung**: motor DOL/VFD/soft-start, gearbox, pump,
  fan/blower, compressor, valve, damper, conveyor các loại, tank, mixer,
  filter, transformer/MCC/tủ điện, sensor/switch, cột đèn/ESTOP (mục 3).
- **Element lắp ghép (assembly)**: motor + coupling + gearbox + máy được
  dẫn là một assembly có node con map riêng từng phần (motor quay theo
  `runFb`, trục ra quay chậm hơn theo tỉ số truyền hiển thị). Lý do: dự án
  thật hiếm khi có motor đứng một mình; map một lần cả cụm nhanh hơn map
  bốn element rời, mà vẫn tách được khi user muốn chi tiết.
- **Element nối (connector)**: ống, máng trượt, duct, băng tải nối giữa
  hai thiết bị — khai **port** (điểm nối, hướng dòng vào/ra, cỡ mặt bích)
  để lắp scene tự nối đúng miệng thiết bị thay vì user căn tay từng ống.
  Đánh đổi: schema port là tầng C và cần kiểm va chạm; đổi lại scene
  trông như nhà máy thật chứ không phải thiết bị xếp hàng rời rạc.
- **Kết cấu + an toàn**: sàn thao tác, cầu thang, lan can, khung đỡ,
  vùng cấm/vùng bảo trì tô mờ. Giá trị training/FAT: chỉ ra vị trí đứng
  thao tác, điểm LOTO, khoảng hở bảo trì; chi phí hình học thấp (hộp/thanh).

### 10.2 Parametric thật và ngân sách scene

- **Parametric theo tham số** (size/power/type/tốc độ/điện áp/kiểu lắp/
  vật liệu/màu) sinh GLB bằng Blender headless từ `parts.json` mở rộng:
  một script cho cả họ, option đổi số là hình đổi đúng tỉ lệ (băng tải dài
  12 m khác hẳn 40 m, silo 500 t khác 5.000 t). **Biến thể dựng sẵn** chỉ
  hợp khi tổ hợp option ít và hình học không đổi theo số. Đề xuất lai:
  parametric cho họ mà size là bản chất (conveyor, silo, tank, duct),
  dựng sẵn cho họ hình phức tạp ít biến thể (kiln, crusher).
- **Cache theo hash tham số**: khóa = element id + version + bộ option đã
  chuẩn hóa; sinh một lần, pin sha256 bản sinh vào project; máy khác mở
  project dùng GLB đã pin, không cần Blender. Giới hạn tổ hợp bằng dải
  option rời rạc (size theo bước chuẩn) để cache không phình vô hạn.
- **LOD + instancing**: element có 2–3 mức chi tiết; scene hàng trăm
  consumer dùng instancing cho element lặp và LOD xa cho element nhỏ.
  Ngân sách đề xuất theo cấp máy: tablet/rig yếu ≤ 300k tam giác vẽ,
  máy trạm ≤ 1M (trần validator hiện tại); vượt ngân sách thì cảnh báo
  kèm gợi ý hạ LOD, không lặng lẽ vẽ chậm. Số này là đề xuất, phải đo
  GPU thật trước khi chốt.

### 10.3 Thư viện behavior template theo role

Mỗi họ element kèm behavior template khai theo **hợp đồng role**: role,
kiểu, đơn vị kỳ vọng, scale mặc định, tốc độ hiển thị chuẩn hóa theo loại
máy (motor 360–720 °/s, rotor crusher 540, băng tải 360, kiln 30–60 —
lò quay thật ~1–4 rpm nên hiển thị nhanh hơn thật có ghi rõ). Template đề
xuất ngoài rotate/valve/level đã có:

- **Flow animation**: hạt/dòng vật liệu chạy trong máng/ống/băng tải khi
  thiết bị upstream chạy — minh họa dòng công nghệ cho training, tắt
  được, không suy ra lưu lượng thật nếu không có tag lưu lượng.
- **Màu theo nhiệt độ/trạng thái**: thang màu cho kiln/cooler/bearing
  theo tag nhiệt, có legend + đơn vị; quá ngưỡng đổi màu + hotspot.
- **Rung khi fault/quá tải**: dịch chuyển nhỏ tần số cao khi alarm dòng
  cao — chỉ minh họa, biên độ cố định, không phải đo rung thật.
- **Mức đầy + dự báo**: silo hiện mức + vệt mức cao nhất trong ca, nhãn
  tấn ước tính nếu khai dung tích (ghi rõ ước tính).
- Mọi behavior template ghi nhãn **minh họa** trong Help/twin.yaml;
  không behavior nào là bằng chứng FAT, twin read-only giữ nguyên.

### 10.4 Động cơ gợi ý sâu

- **Nguồn vào**: consumer list, equipment list, IO list, topology, C&E,
  datasheet Excel/PDF (trích bảng có kiểm chứng, không tin PDF mù).
  Consumer list là nguồn mạnh cho motor: power + type khởi động quyết
  định element motor DOL/VFD/soft-start và size; IO list quyết behavior.
- **Từ điển tên VI/EN/DE + pattern tag học theo dự án**: quy ước đặt tên
  mỗi nhà máy một kiểu (`CR01_RUN_FB`, `MTR_..._RUN`, tiếng Đức
  `LAUF`/`STOERUNG`). Khi user sửa một gợi ý, VCS đề xuất ghi thành luật
  local trong project ("hậu tố `_FB` = feedback") để lần sau gợi ý đúng
  hơn; luật lưu trong project, không gửi đi đâu, user xem/xóa được.
  Đánh đổi: học luật sai thì gợi ý sai hệ thống — luật phải hiện rõ và
  chỉ áp dụng khi user duyệt luật đó.
- **Ba tầng tin cậy**: chắc (khớp model + role + đơn vị + power), gợi ý
  (khớp một phần, có bằng chứng), chưa rõ (chỉ khớp tên). Duyệt hàng
  loạt chỉ mở cho tầng chắc; tầng chưa rõ bắt duyệt từng dòng. Trước khi
  ghi hiện **diff** toàn bộ mapping/behavior sẽ thêm/sửa/xóa.
- **Phát hiện thiếu/thừa**: consumer không có element, element không có
  tín hiệu nào, hai thiết bị map trùng một node, tag feedback chưa map
  trong khi tag lệnh đã map — báo thành danh sách việc, không tự sửa.

### 10.5 Lắp scene tự động và template dây chuyền

- Bố trí từ topology: trái → phải theo dòng công nghệ, hàng theo nhóm
  (nghiền liệu, lò, nghiền xi), khoảng cách theo size + clearance bảo
  trì, kiểm va chạm bounding-box và báo chỗ chồng lấn.
- **Mặt bằng 2D kéo thả trước, nâng 3D sau**: user quen mặt bằng nhà máy
  hơn xoay 3D; 2D chốt vị trí/hướng, 3D tự dựng theo element + option.
- **Template nguyên dây chuyền**: crusher line (đã có spike), nghiền
  liệu, lò nung + cooler, nghiền xi, đóng bao — user chọn template,
  VCS gợi ý mapping thiết bị dự án vào từng vị trí template, user sửa
  tiếp. Đây là đường demo/training nhanh nhất và là bài kiểm thật cho
  động cơ gợi ý.

### 10.6 Nhập model ngoài của hãng/khách

STEP/IFC/FBX/GLB từ hãng hoặc khách → pipeline chuyển đổi (Blender
headless) + giảm đa giác theo ngân sách + kiểm pivot/trục/ngân sách +
gắn behavior template theo role. Ranh giới cứng: model khách không rời
máy, không đưa vào thư viện chuẩn, provenance ghi nguồn; model hãng có
bản quyền thì chỉ dùng trong project được cấp quyền. Model nhập không
qua được kiểm pivot thì gắn behavior quay là sai trục — phải báo và cho
user đặt pivot tay trong studio, không đoán.

### 10.7 Quản trị thư viện và kiểm định element

- Pack element: version + pin sha256 + chữ ký nguồn; cập nhật element
  thì mapping cũ **migrate có báo cáo** (node đổi tên/mất node thì liệt
  kê, không lặng lẽ bỏ mapping).
- Element tùy biến: user clone element chuẩn + sửa option/hình trong
  studio, lưu vào thư viện project; element chuẩn không sửa trực tiếp.
- **Gate cho từng element** như gate code: golden render 3 góc, check
  pivot/khe hở/ngân sách, behavior test theo role mẫu, preview đúng
  option biên (size min/max). Tiêu chí nhận vào thư viện chuẩn: qua gate
  + có họ/role rõ + không trùng element đã có + provenance sạch.

### 10.8 AI hỗ trợ có kiểm soát

Sinh element **nháp** từ ảnh/datasheet/kích thước: AI viết script Blender
theo `parts.json`, vòng render → tự phê bình lỗi nặng nhất → sửa, người
duyệt mới vào thư viện project; không tự đưa vào thư viện chuẩn, ghi
provenance (nguồn ảnh/số đo, ai duyệt). Cách này đã chứng minh ở spike
crusher; rủi ro là hình trông hợp lý mà sai tỉ lệ — bắt buộc có ít nhất
một kích thước thật và kiểm khe hở bằng số như spike.

### 10.9 Giá trị training/FAT

Kịch bản lỗi nhìn thấy trên 3D: kẹt băng tải (dòng vật liệu dừng + alarm
pull-cord), quá tải crusher (dòng cao + rung minh họa), silo mức cao
(hotspot + dừng cấp liệu theo C&E), mất feedback chạy. Liên kết hai
chiều twin ↔ faceplate/C&E/alarm đã có từ M6.6; thêm bookmark góc nhìn
theo bài học tutorial để học viên mở đúng cảnh của chương. Ranh giới:
mọi thao tác điều khiển vẫn qua faceplate/HMI, 3D chỉ quan sát.

## 11. MVP, chỉ số thành công, rủi ro và câu hỏi thảo luận sâu

**MVP cắt lát dọc nhỏ nhất** (đề xuất): 10 element họ crusher/conveyor/
motor/feeder/silo/fan/valve + gợi ý mapping từ một consumer list mẫu +
IO list crusher + duyệt hàng loạt tầng chắc + lắp scene từ topology
crusher. Chứng minh trọn vòng: import danh sách → gợi ý → duyệt → twin
chuyển động, trước khi mở rộng catalog.

**Chỉ số đo được**: thời gian từ import tới twin chạy cho một dây chuyền
(mục tiêu đề xuất < 30 phút duyệt), tỉ lệ gợi ý tầng chắc đúng không cần
sửa (mục tiêu > 90% trên mẫu), số thiết bị chưa map còn lại, FPS scene
200 consumer trên tablet thật, ngân sách tam giác/byte mỗi element.

**Rủi ro chính + giảm thiểu**:

- Gợi ý sai hàng loạt được duyệt ẩu → ba tầng tin cậy + diff trước ghi +
  tầng chưa rõ bắt duyệt từng dòng.
- Thư viện phình tổ hợp option → parametric + cache hash + dải option
  rời rạc; element không ai dùng thì loại khỏi catalog chuẩn.
- Scene lớn chậm trên rig/tablet → LOD/instancing/ngân sách theo cấp
  máy, đo GPU thật sớm ở M7.0/M7.3.
- Model đẹp mà sai kỹ thuật (pivot, chiều quay, role) → gate element +
  hợp đồng role + nhãn minh họa, không tuyên bố FAT.
- Consumer list mỗi công ty một mẫu → import có bước map cột do user
  duyệt, lưu mẫu map theo nguồn.

**Câu hỏi để thảo luận sâu với anh Tiến**:

1. Ưu tiên họ thiết bị nào trước: dây chuyền xi măng trọn tuyến hay
   consumer điện (motor/MCC) vì consumer list sẵn có nhất?
2. Parametric sinh GLB theo option hay biến thể dựng sẵn, hay lai như
   đề xuất mục 10.2? Blender sinh tại máy user hay đóng gói sẵn?
3. Consumer list chuẩn của công ty anh gồm cột nào, mẫu file thật (ẩn
   danh) để thiết kế import + gợi ý đúng dữ liệu thật?
4. Mức tự động chấp nhận được: duyệt hàng loạt tầng chắc một chạm, hay
   luôn duyệt từng thiết bị?
5. Thư viện element phân phối kèm VCS hay pack riêng theo khách/ngành;
   element do khách đóng góp xử lý bản quyền thế nào?
6. Ngân sách scene mục tiêu: bao nhiêu consumer trên một màn twin, máy
   đích yếu nhất là gì (tablet/rig/máy trạm)?

## 12. Tận dụng model native E3D/Inventor của dự án thật (đề xuất, chưa duyệt)

Anh Tiến hỏi 2026-12-27 10:58 +07 nguyên văn:

> "gợi ý phương hướng để 3d twin giống với thiết kế thực tế. anh đã có
> sẵn model dự án đầy đủ trên E3D/inventor, kích thước chuẩn nhưng 3D là
> các đối tượng rời rạc trên model gốc native (xuất ra có thể chỉ là các
> element hình học hoặc là 1 khối tổng). Như vậy ko điều khiển behavior
> và ko gắn tag tự động đc. Ta nên làm gì để tận dụng dữ liệu này cho
> vcs (ví dụ: cần xây lại đối tượng qua blender/tạo thư viện đối tượng
> chuẩn trên blender và có khả năng scale lại theo dự án thực tế để tránh
> xây mới cho tất cả dự án, ..)"

### 12.1 Kết luận đề xuất: lai hai lớp, không dựng lại từng dự án

Không chọn một trong hai cực — dùng nguyên model native (đúng thiết kế
nhưng không behavior, không gắn tag) hay dựng lại toàn bộ bằng Blender
cho từng dự án (đắt, không nhân rộng được). Đề xuất **lai hai lớp**:

- **Lớp as-designed**: hình học xuất từ E3D/Inventor giữ nguyên bố trí,
  kích thước, kết cấu, đường ống/duct, vỏ thiết bị — làm bối cảnh tĩnh
  đúng thiết kế thực tế.
- **Lớp behavior element**: element thư viện VCS (mục 3/10) đặt đúng vị
  trí thiết bị, scale/fit theo kích thước thật, mang node chuyển động
  pivot đúng trục + behavior template + gắn tag; phần native tương ứng
  được ẩn hoặc thay thế (mức A/B/C ở mục 12.4).

Dựng bằng Blender chỉ làm **một lần cho thư viện element chuẩn** (tham
số hóa size/power/type), mỗi dự án chỉ là mapping + fit/scale lại — đúng
ý anh Tiến nêu, tránh xây mới cho tất cả dự án. Model native càng giữ
được danh tính thiết bị thì việc mapping/fit càng tự động; mất danh tính
thì vẫn cứu được bằng ghép không gian (mục 12.3).

### 12.2 Metadata quan trọng hơn mesh

Mesh đẹp mà vô danh thì không mapping tự động được. Khi xuất từ
E3D/Inventor, thứ cần giữ nhất là **hierarchy + thuộc tính**, không phải
độ mịn hình học:

- E3D: xuất kèm attribute (equipment tag/name, type, spec, nozzle/port,
  vị trí/hướng, kích thước bao) qua PML/attribute export thành bảng
  CSV/JSON đi kèm hình học; hierarchy site/zone/equipment giữ nguyên.
- Inventor: iProperties + BOM + parameters (part number, description,
  kích thước tham số) xuất kèm; tên part/assembly giữ nguyên.
- Định dạng hình học ưu tiên giữ cấu trúc + tên đối tượng: IFC, STEP
  AP214 (assembly structure), JT. Tránh STL/OBJ một khối: mất hierarchy,
  mất tên, mất danh tính — chỉ còn hình học câm.

Ba kịch bản xuất và khả năng tự động giảm dần:

| Kịch bản xuất | Tự động mapping | Cách cứu khi thiếu |
|---|---|---|
| Hierarchy + tên/tag + thuộc tính | Cao: khớp trực tiếp equipment tag | — |
| Element hình học rời, tên bị đổi/vô danh | Trung bình: ghép theo vị trí + kích thước bao + material/layer với equipment list | Từ điển tên, ghép không gian, user duyệt ngoại lệ |
| Một khối tổng duy nhất | Thấp: không còn ranh giới thiết bị | Tách theo connected component/material/layer; không tách được thì dùng làm bối cảnh tĩnh + đặt element thư viện lên trên theo tọa độ equipment list; đánh dấu tay pivot/trục trong VCS |

Đánh dấu tay (pivot, trục quay, điểm gắn element) lưu thành **overlay
trong `twin.yaml`**, không sửa model gốc native — nhập lại bản model
mới overlay vẫn áp được nếu tag/tọa độ còn khớp.

### 12.3 Khóa nối dữ liệu

Một khóa duy nhất xuyên suốt: **equipment tag** nối object E3D/Inventor
↔ dòng consumer/equipment list ↔ IO tag (role runFb/speedFb/...) ↔
instance element thư viện ↔ behavior. Khi tên/tag mất khi xuất, ghép dự
phòng theo không gian: vị trí tâm + elevation + kích thước bao so với
equipment list (nếu list có tọa độ/kích thước), cộng từ điển tên
VI/EN/DE và pattern tag như mục 10.4. Mọi ghép dự phòng đều là gợi ý
kèm độ tin cậy, user duyệt mới ghi (etag/audit), không tự gắn lặng.

### 12.4 Ba mức thay thế theo họ thiết bị

| Mức | Cách làm | Hợp với |
|---|---|---|
| A. Phủ phần chuyển động | Giữ vỏ/khung native, chỉ thay rotor/con lăn/cánh quạt bằng node thư viện có pivot + behavior; ẩn hình học động native nếu tách được | Crusher, conveyor, fan, feeder — thiết bị lớn, vỏ đặc thù dự án |
| B. Thay toàn thiết bị | Ẩn native, đặt element thư viện fit theo bbox + port | Motor, pump, valve, consumer tiêu chuẩn lặp nhiều lần |
| C. Native tĩnh + phủ thông tin | Giữ nguyên native, phủ label/hotspot/mức chất/màu trạng thái | Kết cấu thép, duct, vỏ tank/silo, đường ống |

Tiêu chí chọn mức theo họ thiết bị ghi trong catalog element; user đổi
mức được khi duyệt mapping. Mức A cho cảm giác "giống thiết kế thật"
nhất vì phần lớn hình học vẫn là của dự án.

### 12.5 Fit/scale parametric theo kích thước thật

Element thư viện khai **anchor/port** (mặt đế, tâm trục, mặt bích vào/ra)
+ tham số (dài/rộng/cao, đường kính trục/tang, frame motor/power...).
Fit vào dự án theo thứ tự:

1. Đặt theo anchor + hướng trục, giữ footprint/elevation/port alignment
   với native.
2. Scale từng trục trong **ngưỡng méo cho phép** (đề xuất ±15–20% tùy họ
   thiết bị, chốt khi thảo luận) — đủ cho đa số biến thể gần nhau.
3. Vượt ngưỡng: sinh **biến thể parametric bằng Blender headless** theo
   tham số thật của dự án (cache theo hash tham số, mục 10.2), không
   scale méo hình.
4. Sai số fit (lệch port, chồng lấn, hở khe) báo rõ trên UI duyệt,
   không lặng lẽ chấp nhận.

### 12.6 Pipeline nhập model native

- Chuyển đổi STEP/IFC qua OCCT/IfcOpenShell/FreeCAD với tessellation có
  kiểm soát (độ lệch dây cung theo cấp chi tiết), decimation + LOD +
  instancing cho consumer lặp, đơn giản vật liệu về palette VCS.
- Chuẩn hóa origin/pivot, đơn vị (mm → m), hệ tọa độ dự án (gốc tọa độ,
  hướng Bắc/trục nhà máy) về quy ước twin; ghi transform vào overlay.
- Ngân sách tam giác/byte toàn scene như M6.6; model native thường nặng
  hơn ngân sách nhiều lần nên bước giảm hình là bắt buộc, đo trước khi
  chốt ngưỡng.
- Bản quyền/know-how: model khách không rời máy user; pack thư viện
  element tách hẳn khỏi dữ liệu dự án; overlay mapping là dữ liệu dự án.

### 12.7 Quy trình user và nhập lại bản sửa đổi

1. User nhập gói: hình học native + bảng thuộc tính + equipment/consumer
   list (+ IO list nếu có).
2. VCS đề xuất phân loại object → thiết bị, mức thay thế A/B/C, mapping
   tag, fit/scale — tô màu độ tin cậy ngay trên 3D (chắc/gợi ý/chưa rõ).
3. User duyệt hàng loạt phần chắc, xử lý ngoại lệ, chỉnh pivot/trục/
   scale tại chỗ; xác nhận mới ghi etag/audit.
4. Nhập lại bản model đã sửa: diff theo equipment tag + hash hình học,
   giữ nguyên mapping/overlay cũ, chỉ báo phần thay đổi để duyệt lại —
   không mapping lại từ đầu mỗi lần thiết kế đổi.

### 12.8 Pilot đo trước khi chốt (cũng là dữ liệu thật X-011)

Trước khi chốt kiến trúc M7, chạy pilot trên **một khu vực dây chuyền
thật** (đề xuất khu crusher): xuất từ E3D/Inventor 2–3 cách (IFC/STEP
giữ hierarchy, STEP khối rời, STL khối tổng) kèm equipment/consumer
list, rồi đo:

- % object còn tên/equipment tag sau xuất, % khớp được consumer list
  tự động theo từng kịch bản;
- số tam giác/dung lượng trước/sau tessellation + decimation;
- phần chuyển động (rotor/con lăn) có tách được khỏi vỏ không;
- thời gian user duyệt mapping cho khu vực đó.

Cổng quyết định dựa số đo này: kịch bản xuất nào thành chuẩn khuyến
nghị cho user, mức A/B/C nào khả thi thật, ngưỡng scale méo bao nhiêu.
Pilot này đồng thời là dữ liệu mô hình thật cho X-011 (đang mở từ M6.6).

### 12.9 Rủi ro và giới hạn

- Tessellation model nhà máy đầy đủ có thể vượt xa ngân sách scene —
  cần LOD theo zone/khoảng cách, không nạp cả nhà máy một màn.
- Tên/tag bị đổi hoặc cắt ngắn khi xuất qua một số định dạng — phải đo
  ở pilot, không giả định.
- Scale méo làm sai nhận diện thiết bị nếu ngưỡng quá rộng; sinh biến
  thể parametric tốn thời gian dựng thư viện ban đầu.
- Model native thường không có phần động tách sẵn (rotor vẽ dính vỏ)
  → mức A có thể phải ẩn cả cụm native và thay element thư viện (rơi
  xuống mức B) cho một số họ thiết bị.
- Behavior vẫn là minh họa trạng thái, không phải bằng chứng FAT; hình
  giống thiết kế thật không biến twin thành hồ sơ nghiệm thu.

## 13. Template theo loại dự án của công ty (đề xuất, chưa duyệt)

Anh Tiến bổ sung 2026-12-27 11:09 +07 nguyên văn:

> "thông thường dự án cty anh có mấy loại chính thôi, ví dụ: clinker
> cooler, crusher, prepolSC, quadropol, ... Các dự án này có model gần
> giống nhau, chỉ khác về kích thước, công suất, và một số thiết bị phụ
> trợ (thay đổi về số nhánh duct, sensor, conveyor,...) nên về cơ bản có
> thể sử dụng model mẫu, sau đó cho on/off các thiết bị theo equipment
> list thực của dự án. Như vậy anh nghĩ tiềm năng build model mẫu cho
> mỗi loại dự án khá ổn, sau đó có thể kết nối tự động tag, và on/off
> các thành phần theo equipment list thực. Em gợi ý thêm và và vào plan
> M7"

Anh đã chọn chỉ ghi plan, thảo luận sâu sau, chưa làm checklist pilot.

### 13.1 Template dây chuyền là đơn vị tái sử dụng chính

Nếu dự án của công ty chỉ có vài loại chính lặp lại (crusher, clinker
cooler, prepolSC, quadropol, ...), đơn vị tái sử dụng mạnh nhất không
phải element lẻ (mục 3/10) mà là **template theo loại dự án**: một dây
chuyền mẫu đầy đủ — hình học, node chuyển động pivot đúng trục, behavior
template, pattern tên tag, topology dòng công nghệ — dựng một lần bằng
pipeline Blender. Dự án mới **khởi tạo từ template rồi cấu hình**, thay
vì lắp từng element từ trang trống. Element lẻ vẫn là vật liệu cấu
thành template và đường lui cho thiết bị ngoài mẫu.

### 13.2 Schema template: slot, tham số, gói tùy chọn

- **Slot thiết bị**: mỗi vị trí trong dây chuyền là một slot có vai trò
  (vd cấp liệu, nghiền, vận chuyển, khử bụi, đo lường), đánh dấu bắt
  buộc/tùy chọn, số lượng min–max (vd 1–3 tuyến conveyor, 2–4 nhánh
  duct), biến thể element được phép cho slot.
- **Tham số dự án**: công suất danh định, kích thước/cấp máy, điện áp,
  DOL hay VFD cho từng consumer chính.
- **Gói tùy chọn phụ trợ** đóng gói sẵn, không bật tắt tự do từng món:
  số nhánh duct, bộ sensor (nhiệt/áp/rung), tuyến conveyor phụ, khử
  bụi, thiết bị dự phòng. Mỗi gói là tổ hợp đã kiểm chứng hình học +
  behavior + tag pattern.
- **Luật phụ thuộc/ràng buộc**: tổ hợp hợp lệ khai tường minh (vd công
  suất trên ngưỡng X bắt buộc 2 nhánh duct; chọn VFD thì slot có thêm
  role speedFb). Mục đích: chặn bùng nổ biến thể tự do — số tổ hợp
  được phép là hữu hạn, kiểm được, render vàng được.

### 13.3 On/off theo equipment list thực + gắn tag tự động

- Khởi tạo instance từ template, VCS đối chiếu **equipment/consumer
  list thực của dự án**: slot có thiết bị tương ứng thì **bật**, không
  có thì **tắt**.
- Thiết bị tắt: ẩn khỏi scene, behavior không chạy, **không đòi tag**,
  Problems không báo thiếu mapping — tắt là trạng thái hợp lệ có ghi
  nhận, không phải lỗi.
- Thiết bị bật: gợi ý gắn tag tự động theo **pattern tên của slot**
  (vd slot băng tải chính kỳ vọng `BC01_RUN_FB`, `BC01_OVERLOAD_OK`)
  khớp với consumer/IO list; độ tin cậy cao thì duyệt hàng loạt, user
  chỉ xử lý ngoại lệ tin cậy thấp/thiếu tag (mục 10.4).
- Cấu hình instance lưu dạng **diff so với template + version** trong
  `twin.yaml` (slot nào bật/tắt, tham số, override), ghi etag/audit như
  mapping editor — không sao chép cả dây chuyền vào từng dự án.

### 13.4 Scale theo công suất: cấp rời rạc trước, parametric sau

- Ưu tiên **cấp kích thước rời rạc chuẩn** theo công suất (frame motor,
  khổ băng, đường kính tang/rotor theo dãy chuẩn của công ty) — chọn
  cấp gần nhất thay vì scale liên tục làm méo hình và sai nhận diện.
- Scale toàn dây chuyền chỉ cho bố trí tổng thể (khoảng cách, elevation,
  port alignment giữ nguyên quan hệ); từng thiết bị đổi cấp độc lập.
- Vượt dải cấp có sẵn: sinh biến thể parametric bằng Blender headless
  theo tham số thật, cache hash (mục 10.2/12.5), rồi cân nhắc đưa cấp
  mới vào template chuẩn.

### 13.5 Quản trị template

- Template có **version + golden template** (render vàng, behavior test,
  ngân sách tam giác/byte) chạy như gate mỗi lần sửa template.
- Cập nhật template: instance dự án nhận **diff migrate** để duyệt —
  slot mới mặc định tắt, thay đổi behavior/tag pattern báo rõ; không tự
  đổi twin dự án đang chạy.
- Override riêng dự án ghi tường minh trong diff instance; lệch khỏi
  template quá ngưỡng (nhiều slot fork, bố trí khác hẳn) thì **fork
  template con** có tên/version riêng thay vì chất override vô hạn.

### 13.6 Kết hợp với lai native và thứ tự dựng

- Có model E3D/Inventor của dự án: template **fit theo anchor/bbox
  native** (mục 12) — native làm bối cảnh đúng thiết kế, template cấp
  behavior + tag. Không có native: template đứng độc lập vẫn đúng loại
  dự án, đủ cho FAT/training/demo.
- Thứ tự dựng đề xuất theo danh mục công ty: **crusher trước** (đã có
  spike + P6.6.4), **clinker cooler** khớp M9, rồi **prepolSC**,
  **quadropol** và các loại còn lại khi có dự án thật kéo theo.
- Giá trị phụ: demo/báo giá theo công suất (đổi tham số thấy ngay dây
  chuyền), training theo đúng loại máy học viên sẽ vận hành.

### 13.7 Rủi ro và chỉ số đo

- Template trôi lệch thực tế khi thiết kế công ty thay đổi mà template
  không cập nhật → golden template + rà soát theo dự án thật đầu tiên
  của mỗi loại.
- Quá tham số hóa: slot/gói tùy chọn phình tới mức không kiểm chứng
  hết tổ hợp → giới hạn gói option có kiểm chứng, tổ hợp ngoài gói là
  fork template con.
- Biến thể phụ trợ ngoài dự kiến ở dự án thật → đường lui element lẻ +
  overlay đánh dấu tay (mục 12.2), ghi nhận để bổ sung gói tùy chọn.
- Chỉ số đo: thời gian dựng twin dự án mới từ template (mục tiêu đề
  xuất tính bằng giờ duyệt, không phải ngày dựng model), % tag tự khớp
  không sửa, số ngoại lệ phải sửa tay mỗi dự án, số slot tắt/bật đúng
  theo equipment list.

## 14. Thuộc tính/behavior đặt sẵn cho template và nguồn dữ liệu dự án (đề xuất, chưa duyệt)

Anh Tiến bổ sung 2026-12-27 11:18 +07 nguyên văn:

> "suy nghĩ về các thuộc tính/behavior đặt sẵn cho template để đầy đủ
> thông tin cho digital twin, và cách lấy các thông tin đó từ dự án
> (ví dụ cần IO list, signal list, consumer list, equipment list,
> datasheet for motor/fan/equipment...)"

### 14.1 Nhóm thuộc tính đặt sẵn theo slot/element

Mỗi slot của template (mục 13.2) khai sẵn schema thuộc tính: kiểu dữ
liệu, đơn vị chuẩn, khoảng hợp lệ, bắt buộc hay tùy chọn, và giá trị
mặc định theo cấp công suất nếu có. Nhóm đề xuất:

| Nhóm | Thuộc tính tiêu biểu |
|---|---|
| Định danh | Equipment tag, tên VI/EN, loại/model, hãng, serial, vị trí/zone |
| Công nghệ | Công suất danh định, vật liệu xử lý, lưu lượng, nhiệt độ/áp suất thiết kế và vận hành, tốc độ trục |
| Cơ khí | Kích thước bao, khối lượng, đường kính trục, loại bạc đạn, bôi trơn, kiểu truyền động (khớp nối/hộp số/dây đai) |
| Điện | kW, điện áp, dòng FLA, cosφ, hiệu suất, số cực, khởi động DOL/VFD/sao-tam giác, cáp cấp nguồn |
| Đo lường | Sensor kèm theo (loại, dải đo, đơn vị, ngưỡng alarm/trip), vị trí điểm đo |
| Điều khiển | Role tín hiệu cmd/fb/status/alarm, liên động C&E, bước trình tự khởi động/dừng, vòng PID nếu có |
| An toàn/bảo trì | Vùng nguy hiểm, che chắn, ESTOP liên quan, chu kỳ bảo trì, phụ tùng hao mòn |
| Hiển thị | Màu RAL, vật liệu bề mặt, nhãn tên trên 3D |
| Tham số behavior | Tốc độ hiển thị/scale, chiều quay, dải mức tank, thời gian đóng/mở van, trễ khởi động/dừng |

Thuộc tính không chỉ để xem: ngưỡng alarm, dải đo, FLA, tốc độ là đầu
vào cho behavior và màu trạng thái (mục 14.6), nên schema phải chặt như
dữ liệu kỹ thuật thật, không phải text tự do.

### 14.2 Behavior đặt sẵn theo họ thiết bị

Mỗi họ thiết bị có behavior template ghi rõ: tín hiệu cần, tín hiệu
thay thế khi thiếu, và **nhãn trung thực** của giá trị hiển thị — đo
thật, ước lượng, hay mặc định. Ước lượng phải hiển thị rõ là ước
lượng, không giả làm đo thật.

| Họ thiết bị | Behavior | Tín hiệu chính | Khi thiếu |
|---|---|---|---|
| Motor | Quay trục, màu trạng thái, dòng điện | runFb, speedFb, current | Thiếu speedFb: ước lượng từ runFb + trễ khởi động/dừng, nhãn ước lượng |
| Conveyor | Quay con lăn/tang, dòng vật liệu | runFb, speedFb, belt scale | Thiếu belt scale: hiện dòng theo trạng thái chạy, không bịa lưu lượng |
| Crusher | Quay rotor, mức buồng nghiền | runFb, current/power, level | Thiếu level: chỉ rotor + dòng, ẩn mức |
| Fan/blower | Quay cánh, dòng trong duct | runFb, speedFb, áp/lưu lượng | Thiếu đo áp: màu duct theo trạng thái chạy, nhãn mặc định |
| Pump | Quay, dòng chảy ống | runFb, áp suất, lưu lượng | Thiếu lưu lượng: ước lượng theo đường cong bơm nếu có datasheet |
| Valve/damper | Mở theo % | openPct fb, cmd | Chỉ có cmd: chuyển động theo thời gian đóng/mở khai báo, nhãn ước lượng |
| Tank/silo | Mức chất | level %, level switches | Chỉ có switch cao/thấp: hiện dải mức rời rạc, không nội suy giả |
| Sensor | Giá trị + màu ngưỡng | AI value, quality | Tín hiệu stale/hỏng: xám + nhãn chất lượng, giữ giá trị cuối kèm thời gian |
| Duct/ống | Dòng, màu nhiệt độ | flow, temperature | Thiếu đo: màu trung tính theo trạng thái tuyến |
| Cooler/mill | Quay tang, mức, nhiệt | runFb, speedFb, temperature | Thiếu nhiệt: ẩn lớp màu nhiệt, không mặc định số |

Chất lượng tín hiệu (tốt/stale/hỏng/thay thế) đi kèm mọi behavior;
mất tín hiệu thì behavior đóng băng có nhãn, không tiếp tục chạy như
bình thường.

### 14.3 Nguồn dữ liệu dự án → thuộc tính

| Nguồn dự án | Lấy được gì |
|---|---|
| IO list | Signal, địa chỉ, loại (DI/DO/AI/AO), dải, đơn vị, mô tả |
| Signal list | Role tín hiệu (cmd/fb/status/alarm) + quy ước đặt tên của dự án |
| Consumer list | Công suất, loại consumer, starter DOL/VFD, điện áp, dòng |
| Equipment list | Loại thiết bị, số lượng, công suất, kích thước, hãng/model |
| Datasheet motor | FLA, tốc độ, số cực, cosφ, hiệu suất, frame, cấp cách điện |
| Datasheet fan/equipment | Lưu lượng/áp suất, đường cong quạt, tốc độ, công suất trục |
| Instrument list/index | Loại sensor, dải đo, đơn vị, ngưỡng alarm/trip, vị trí |
| Cable list | Cáp nguồn/tín hiệu, tiết diện, tuyến |
| P&ID | Topology dòng công nghệ, liên động, điểm đo |
| C&E | Ma trận nguyên nhân-hệ quả, điều kiện khởi động/dừng |
| Bản vẽ GA, E3D/Inventor | Kích thước, vị trí, elevation, hướng trục (mục 12) |
| Manual hãng | Giới hạn vận hành, chu kỳ bảo trì, phụ tùng |

Không nguồn nào bắt buộc đủ ngay: template dựng twin được với dữ liệu
thiếu, phần thiếu hiện thành danh sách bổ sung dần (mục 14.4).

### 14.4 Cách lấy và điền thuộc tính

- **Tái dùng importer sẵn có của VCS**: import IO list với profile +
  gợi ý cột + preview đã có từ M2; mở rộng cùng cơ chế cho consumer/
  equipment/instrument list, kèm **template Excel chuẩn** cho từng loại
  list để công ty điền một mẫu thống nhất.
- **Datasheet PDF/ảnh nameplate**: trích bảng bằng OCR/AI chỉ tạo
  **nháp thuộc tính** kèm trích dẫn vị trí trong tài liệu; người duyệt
  mới ghi — không tự điền lặng số liệu kỹ thuật.
- **Mặc định theo cấp công suất** khi thiếu (vd FLA ước theo kW/điện áp,
  tốc độ hiển thị theo họ máy), luôn kèm **cờ provenance** từng thuộc
  tính: đo thật / datasheet / list dự án / mặc định / ước lượng, cộng
  độ tin cậy.
- **Điểm đầy đủ thông tin** theo slot (vd 12/18 thuộc tính có nguồn
  thật) + danh sách thiếu xếp ưu tiên; thiếu không chặn dựng twin,
  chỉ hạ nhãn trung thực của behavior liên quan.

### 14.5 Kiểm chéo nhất quán giữa các nguồn

- FLA khớp công suất/điện áp/cosφ trong dung sai; tốc độ khớp số cực
  và tần số; lưu lượng quạt khớp tiết diện duct; ngưỡng alarm nằm
  trong dải sensor; công suất consumer list khớp equipment list.
- Xung đột giữa nguồn: khai **thứ tự ưu tiên nguồn** theo nhóm thuộc
  tính (vd điện: datasheet > consumer list > mặc định), nhưng mọi xung
  đột vượt dung sai đều báo user quyết — không lặng lẽ ghi đè, giá trị
  bị thay vẫn giữ trong lịch sử provenance.

### 14.6 Dùng thông tin trên twin và ranh giới trung thực

- Click thiết bị trên 3D mở **panel thông tin**: thuộc tính, provenance
  từng dòng, tín hiệu sống, ngưỡng alarm; màu trạng thái theo ngưỡng
  thật khi có, theo mặc định có nhãn khi không.
- Training/FAT: kịch bản lỗi dùng giới hạn vận hành từ manual/datasheet;
  overlay bảo trì (chu kỳ, phụ tùng, điểm bôi trơn) cho đào tạo bảo trì.
- Ranh giới: giá trị mặc định/ước lượng **không phải bằng chứng FAT**;
  báo cáo FAT chỉ trích thuộc tính có provenance đo thật/datasheet/list
  dự án đã duyệt.

## 15. Quyết định tầng C đã chốt (2026-12-27)

Anh Tiến chốt nguyên văn ngày 2026-12-27 21:29 +07: "Chốt A hết
Q1–Q3, ghi vào plan M7" và 21:35 +07: "Chốt A hết Q4–Q6, ghi vào
plan M7". Sáu quyết định dưới đây là **đã chốt** và
thay thế các đề xuất tương ứng ở mục 7, 8 và 11 khi mâu thuẫn; phần
còn lại của tài liệu vẫn là idea/đề xuất chưa duyệt triển khai, chờ
thảo luận sâu và plan phase riêng.

### 15.1 Q1=A — Template theo loại dự án là đơn vị tái sử dụng chính

- Template dây chuyền theo loại dự án của công ty (crusher, clinker
  cooler, prepolSC, quadropol...) là đơn vị tái sử dụng chính của M7.
- Element thư viện là vật liệu dựng template, không triển khai catalog
  element lẻ trước rồi mới lắp template sau.
- Giá trị đích: khởi tạo dây chuyền từ template trong vài phút, cấu
  hình on/off thiết bị theo equipment list thực của dự án, gắn tag tự
  động theo pattern slot (mục 13).

### 15.2 Q2=A — Parametric lai, sinh phía thư viện, đóng pack

- Cấp kích thước rời rạc dựng sẵn đóng trong pack thư viện là mặc
  định; vượt ngưỡng méo cho phép mới sinh biến thể bằng Blender ở
  phía dựng thư viện, qua gate kiểm asset, rồi đóng pack mới.
- User cuối không cài Blender; kit offline chạy nguyên; mọi GLB tới
  tay user đều đã qua kiểm asset/validator trước phân phối.
- Không sinh GLB tại máy user trong runtime M7.

### 15.3 Q3=A — Duyệt mapping theo tầng tin cậy

- Gợi ý tầng chắc (khớp đồng thời tag + role + đơn vị + scaling)
  được duyệt hàng loạt một chạm, luôn kèm diff trước khi ghi.
- Tầng chưa rõ và mọi tag lệnh bắt buộc duyệt từng dòng; không duyệt
  từng thiết bị cho toàn bộ dự án.
- Nguyên tắc không tự gắn lặng giữ nguyên: ghi twin.yaml chỉ sau xác
  nhận của engineer, qua etag atomic + audit.

### 15.4 Hệ quả bắt buộc kèm theo

- **Hợp đồng tín hiệu trong schema slot**: bài học hotfix AF01 ngày
  2026-12-27 (label 9527% vì `AF01_SPEED_FB` mang raw 0..27648 mà
  twin giả định %; PR #223, STATE §99, OQ-710) — schema slot/element
  bắt buộc khai raw/eng scaling, đơn vị, dải giá trị và provenance
  ngay từ đầu. Gợi ý mapping đúng tên nhưng thiếu scaling không được
  xếp tầng chắc.
- **Dữ liệu thật để thiết kế schema/import**: mẫu consumer list chuẩn
  của công ty (ẩn danh) ghi ở docs/OWNER-INBOX.md/X-014, anh Tiến cấp
  sau; cần trước M7.0/M7.1, phương án tạm là consumer list mẫu tổng
  hợp crusher.
- **MVP trọng tâm crusher template trọn vòng**: import
  consumer/equipment/IO list mẫu → on/off thiết bị theo equipment
  list → gắn tag tự động → twin chuyển động đúng scale; đo thời gian
  duyệt và tỉ lệ gợi ý đúng. Chỉ dựng template loại dự án thứ hai sau
  khi MVP này chứng minh trọn vòng.

### 15.5 Q4=A — Schema slot/element đóng băng cứng ngay M7.0

- Schema slot/element/template đóng băng cứng ngay ở M7.0, có version
  và migration tường minh khi đổi; không schema mềm sửa dần không
  version.
- Mọi thay đổi schema sau đóng băng đi qua migration có test và ghi
  rõ instance/pack cũ nâng cấp thế nào; không lặng lẽ đổi nghĩa trường.

### 15.6 Q5=A — Instance dự án lưu diff so với template+version

- Instance dự án lưu diff so với template kèm version (override riêng
  ghi rõ từng mục), không lưu bản sao đầy đủ độc lập.
- Template cập nhật: dự án nhận diff để duyệt áp dụng, không tự ghi
  đè override; lệch quá ngưỡng quy định thì fork template con thay vì
  nhồi override vô hạn.

### 15.7 Q6=A — Gate kiểm định element bắt buộc

- Mọi element vào thư viện chuẩn bắt buộc qua gate kiểm định: pivot/
  trục node động, khe hở lắp ghép, behavior test theo role, ngân sách
  tam giác/byte, render vàng đối chiếu; không kiểm thủ công tùy tiện.
- Element không qua gate không vào pack chuẩn, kể cả element dựng gấp
  cho một dự án (đi đường thư viện dự án riêng, ghi rõ chưa kiểm định).

### 15.8 Cơ sở đào sâu kèm quyết định Q4–Q6

- **Hợp đồng hình học element**: pivot tại tâm quay của node động, trục
  quay khai tường minh, port/anchor cho duct/ống/băng tại mặt nối
  chuẩn, mặt đáy đặt trên sàn, hướng dòng công nghệ, hệ tọa độ và đơn
  vị chuẩn thống nhất toàn thư viện.
- **Trị bùng nổ biến thể**: option rời rạc theo cấp chuẩn + gói tùy
  chọn có luật ràng buộc tổ hợp hợp lệ; element/biến thể không ai dùng
  thì loại khỏi catalog chuẩn.
- **Ngân sách scene**: instancing cho element lặp, LOD theo khoảng
  cách, trần tam giác/byte/instance theo cấp máy; đo GPU/tablet thật
  ngay từ M7.0, không đợi scene lớn mới đo.
- **Luật scale theo công suất**: quạt theo luật đồng dạng, khổ băng
  theo cấp chuẩn, frame motor theo cấp chuẩn; scale tự do chỉ trong
  ngưỡng méo cho phép (mục 12.5), vượt ngưỡng sinh biến thể parametric
  phía thư viện theo Q2=A.
- **Behavior xung đột**: luật ưu tiên tường minh khi nhiều behavior
  cùng điều khiển một thuộc tính, cô lập behavior lỗi không kéo sập
  scene, nhãn trung thực đo thật/ước lượng/mặc định (mục 14.2).

## 16. Đào sâu thư viện 3D/template (thảo luận tối 2026-12-27, đề xuất chưa duyệt triển khai)

Anh Tiến duyệt từng mục trong thảo luận ("mục này ổn") và chốt nguyên
văn 2026-12-27 22:10 +07: "Ghi tất cả vào plan M7". Các mục dưới là
idea/đề xuất đã được anh xem và đồng ý ghi lại, **chưa phải phê duyệt
triển khai**; quyết định tầng C đã chốt vẫn là Q1–Q6 ở mục 15.

### 16.1 Chuẩn hóa hợp đồng slot dùng chung M7–M8

Một schema slot dùng chung cho thư viện 3D/template (M7) và tiêm lỗi/
sinh tín hiệu/diễn tập commissioning (M8), bốn mặt khai báo trên mỗi
slot thiết bị:

- **Attribute**: định danh, công nghệ, cơ khí, điện (mục 14.1).
- **Tín hiệu**: signal role chuẩn hóa (`runCmd`, `runFb`, `speedFb`,
  `currentFb`, `fault`, `ready`, …) kèm kiểu, đơn vị, scaling raw/eng,
  dải, ngưỡng alarm/trip, provenance. Behavior 3D đọc tín hiệu nào thì
  bộ sinh tín hiệu M8 sinh đúng tín hiệu đó, cùng đơn vị/scaling —
  lỗi label 9527% của AF01 (PR #223, docs/open-questions.md/OQ-710)
  không có cửa tái diễn ở tầng schema.
- **Behavior hình ảnh**: quay/màu trạng thái/mức khai tham chiếu tới
  signal role, không ghi cứng tên tag dự án.
- **Tiêm lỗi + sinh tín hiệu + scene mặc định**: slot khai sẵn lỗi
  tiêm được theo role, tín hiệu sinh được bằng model nào, scene IO mặc
  định của thiết bị; template dây chuyền mang theo bộ kịch bản diễn
  tập của nó.

Chuẩn hóa đi kèm: taxonomy role một nguồn (`motor_vfd`, `conveyor`,
`fan`, `valve`, …) cho element/injector/generator/faceplate; máy
trạng thái chung `stopped/starting/running/stopping/fault` cho màu 3D,
symbol HMI, assertion kịch bản, checklist; gate chéo M7×M8 (mọi
behavior có tín hiệu sinh được, mọi lỗi tiêm có hiệu ứng nhìn thấy
trên 3D/HMI hoặc ghi rõ không có, mọi signal role map được sang IO
list); tương thích version element × injector/generator khai trong
pack, lệch báo tường minh. Element tự khai khả năng diễn tập: preview
trong thư viện chạy thử behavior + tiêm lỗi mẫu.

### 16.2 An toàn và bảo trì

- **Vùng nguy hiểm/che chắn**: element khai vùng quanh bộ phận quay,
  bề mặt nóng, điểm kẹp băng, khu vực rơi liệu (hình khối đơn giản +
  loại nguy hiểm + khoảng cách an toàn); che chắn tháo được khai riêng
  để diễn tập tình huống che chắn tháo mà máy vẫn chạy. Template cộng
  các vùng thành bản đồ an toàn toàn tuyến, thấy vùng nguy hiểm chồng
  lối đi.
- **LOTO**: điểm cách ly điện/khí nén/thủy lực; năng lượng tích còn
  lại sau dừng (băng trôi, quạt quay quán tính, silo còn áp, damper
  còn lực); twin hiển thị trạng thái cách ly từng điểm, diễn tập
  khóa–gắn thẻ–trả năng lượng về 0.
- **Tiếp cận/nâng hạ**: lối đi, sàn thao tác, thang, khoảng trống rút
  motor/bạc đạn (kiểm va chạm trên twin), điểm móc cẩu + khối lượng
  nâng, yêu cầu làm việc trên cao, không gian hạn chế (silo).
- **Nhiệm vụ bảo trì**: điểm bôi trơn, chu kỳ kiểm tra, phụ tùng hao
  mòn, cảm biến nhiệt/rung bạc đạn nối sinh tín hiệu M8 (rung/nhiệt
  tăng dần — diễn tập nhận biết hư hỏng sớm), checklist + thời gian
  ước tính từng nhiệm vụ.
- **Hiển thị/gate**: chế độ xem an toàn riêng (tô vùng nguy hiểm,
  điểm LOTO, lối thoát) tách chế độ vận hành; gate element: thiết bị
  quay bắt buộc khai vùng nguy hiểm + điểm cách ly mới vào thư viện
  chuẩn. Twin hỗ trợ huấn luyện/rà soát, không thay đánh giá rủi ro
  chính thức của dự án.

### 16.3 Nameplate và datasheet

- **Nameplate số theo role**: motor (kW, điện áp, FLA, cosφ, tốc độ,
  số cực, cấp cách điện, IP, frame), quạt (lưu lượng, cột áp, tốc độ,
  đường cong), băng tải (khổ băng, tốc độ, công suất), van/damper
  (DN, PN, hành trình, thời gian đóng mở); biển tên bố cục như biển
  thật + tag dự án + serial. Diễn tập đối chiếu nhãn với IO list ngay
  trên 3D.
- **QR hiện trường**: mã QR in dán máy thật, quét ra trang thiết bị
  trong VCS (nameplate, datasheet, lịch bảo trì, tín hiệu sống) — cầu
  nối twin ↔ hiện trường hai chiều.
- **Datasheet quản trị**: đính kèm theo thiết bị với version/nguồn/
  ngày/người duyệt, đóng pack offline; bản quyền manual hãng chỉ lưu
  trong dự án khách, không vào thư viện chuẩn phân phối.
- **Điền bán tự động**: OCR/AI đọc ảnh nameplate/PDF datasheet sinh
  nháp, kỹ sư duyệt mới ghi; kiểm chéo FLA↔kW/điện áp, tốc độ↔số
  cực, lưu lượng quạt↔tiết diện duct — lệch cảnh báo, không tự sửa;
  điểm đầy đủ hồ sơ từng thiết bị trước commissioning.
- **Đa ngôn ngữ/đơn vị**: nhãn theo ngôn ngữ operator, chuyển đổi
  SI/Imperial ghi rõ, giá trị gốc giữ nguyên.

### 16.4 Vòng đời thư viện

- **Trạng thái**: nháp → đang duyệt → chuẩn → ngừng dùng → lưu trữ;
  chỉ bản chuẩn hiện mặc định khi khởi tạo dự án, nháp dùng thử ghi rõ
  nhãn; ngừng dùng không xóa — dự án cũ mở đúng hình đã bàn giao.
- **Version/ghim dự án**: dự án ghim version đã dùng; bản mới gửi diff
  (hình học/attribute/behavior/mapping ảnh hưởng) để duyệt nâng, không
  tự cập nhật lặng; rollback một chạm.
- **Cổng thư viện chuẩn**: gate Q6 + người duyệt chịu trách nhiệm từng
  họ thiết bị; element khách đóng góp đường riêng (kiểm asset, nguồn/
  bản quyền, chỉ vào thư viện công ty khi có thỏa thuận; model riêng
  khách không tự thành tài sản chung).
- **Pack**: manifest/hash/chữ ký nguồn gốc, kiểm tương thích schema +
  version injector/generator M8 trước cài.
- **Thống kê/tỉa**: element dùng nhiều/ít, không ai dùng trong chu kỳ
  dài thì ngừng dùng; lỗi từ dự án quay về element gốc sửa một chỗ.

### 16.5 Checklist commissioning theo slot

- **Bước chuẩn theo role**: motor VFD (nameplate, cách điện, chiều
  quay, không tải, feedback, interlock/ESTOP), băng tải (pull-cord,
  lệch băng, kẹt liệu), sensor (dải, scaling raw/eng, ngưỡng alarm,
  đứt dây); bước tự động gắn assertion + tín hiệu kỳ vọng, bước tay
  ghi hướng dẫn cụ thể + bằng chứng chụp/đo.
- **Template lắp toàn tuyến**: thứ tự khởi động + điều kiện tiên quyết
  liên thiết bị; thiết bị off theo equipment list tự ẩn bước, không
  báo thiếu.
- **Một checklist, ba bối cảnh**: diễn tập M8 trên mô phỏng, FAT ghi
  bằng chứng ký, hiện trường đối chiếu — một nguồn, lệch là thấy ngay.
- **Kết quả quay về thư viện**: bước hay fail sửa checklist chuẩn;
  punch gắn đúng slot trên twin, bấm thiết bị thấy punch còn mở.

### 16.6 Tìm kiếm và preview thư viện

- **Lọc kỹ thuật**: role, dải công suất, kiểu khởi động, tín hiệu có
  sẵn, kích thước, khả năng tiêm lỗi, trạng thái chuẩn/nháp; thuật ngữ
  VI/EN/DE.
- **Preview sống**: element quay theo behavior mẫu, tiêm overload xem
  màu/alarm, kéo mức silo — chọn bằng hành vi, không chỉ hình dáng.
- **So sánh biến thể**: cạnh nhau cùng tỉ lệ, attribute diff, ngân
  sách tam giác/byte từng bản.
- **Tương thích dự án**: element cần signal role nào, IO list có đủ
  không, thiếu báo rõ + gợi ý tag gần nhất; gợi ý ngược từ consumer
  chưa map (nối động cơ gợi ý Q3).
- **Thumbnail tự sinh** từ chính GLB qua pipeline gate, không lệch
  hình thật; chỉ mục đóng trong pack offline.

### 16.7 Mức chi tiết theo zoom (LOD ngữ nghĩa)

Bối cảnh: label twin crusher ở zoom mặc định khó đọc (quan sát
2026-12-27). LOD ngữ nghĩa theo khoảng cách: xa thấy toàn tuyến + màu
trạng thái + lỗi nổi bật; trung thấy tên + giá trị chính; gần thấy
label tín hiệu sống/nameplate/điểm LOTO; rất gần thấy chi tiết cơ
khí/vùng an toàn. Ưu tiên label khi chồng: alarm/trip > đang chạy >
thông thường, label ẩn gom dấu hiệu bấm mở, hysteresis chống nhấp
nháy khi zoom qua lại. LOD hình học + instancing + ngân sách theo cấp
máy (mục 15.8); chất lượng tự hạ khi máy yếu nhưng ghi rõ mức đang
dùng. Bookmark góc nhìn theo khu vực/tình huống cho diễn tập; tablet
cảm ứng chạm mở faceplate, cỡ chữ theo người dùng, tương phản ngoài
trời hiện trường.

### 16.8 AI sinh element

- **Đầu ra có cấu trúc**: đầu vào ảnh thiết bị/datasheet/kích thước
  chính/role đích; đầu ra `parts.json` + script Blender parametric
  (bộ phận, pivot, trục, port, kích thước) — không mesh trần (pivot
  sai, không sửa/parametric/gate được).
- **Vòng lặp render–kiểm–sửa**: sinh nháp → dựng headless → kiểm khe
  hở/pivot/ngân sách → render preview → AI đối chiếu ảnh gốc sửa →
  kỹ sư duyệt (spike crusher vòng đầu bắt 3 lỗi thật bằng kiểm khe hở).
- **Không ngoại lệ cổng chuẩn**: gate Q6 + người duyệt như element dựng
  tay; nhãn nguồn AI/đầu vào/người duyệt; attribute/behavior/scaling
  AI đề xuất là nháp duyệt.
- **Bản quyền/dữ liệu khách**: ảnh/datasheet khách chỉ trong dự án đó,
  không đưa dịch vụ ngoài chưa phép; chạy phía dựng thư viện, user
  không cần AI/Blender (khớp Q2).

### 16.9 Hiển thị dòng liệu và quá trình

Hạt liệu trên băng/máng/silo theo lưu lượng + tốc độ băng, băng dừng
liệu dừng đúng vị trí, kẹt liệu hạt dồn tại điểm kẹt, mức silo dâng
theo liệu vào; luồng khí duct theo quạt/damper, bụi tại điểm chuyển
liệu khi dedusting tắt; màu nhiệt bề mặt theo cảm biến, thang màu ghi
rõ dải. Nhãn trung thực đo/ước lượng/mặc định — hạt là minh họa theo
tín hiệu, không phải mô phỏng vật lý rời rạc, không tạo chính xác giả.
Ngân sách hạt theo cấp máy, xa tắt hạt giữ màu trạng thái; lớp hiển
thị tách riêng, tắt không ảnh hưởng behavior thiết bị.

### 16.10 Cộng tác duyệt mapping

Chia việc theo khu vực/role, tiến độ duyệt theo khu, tầng chắc duyệt
hàng loạt (Q3), tầng chưa rõ vào hàng đợi từng dòng; ghim nhận xét
ngay trên 3D tại thiết bị kèm góc nhìn, quyết định lưu cùng dự án tra
lại khi FAT; xung đột hai người sửa bằng etag + diff cho người sau
quyết, audit người/thời gian/lý do; khách hàng chỉ đọc + góp ý qua
ghim, buổi duyệt chung chốt từng khu, biên bản tự sinh từ nhận xét đã
đóng.

### 16.11 Offline và bảo mật

- **Offline mặc định**: pack thư viện mang theo kit (chỉ mục/preview
  trong pack), hiện trường không mạng vẫn khởi tạo template/diễn tập/
  tra datasheet; cập nhật pack qua USB/LAN kiểm hash/chữ ký, giữ bản
  cũ rollback.
- **Dữ liệu khách không rời máy**: model native/datasheet/consumer
  list xử lý tại chỗ; phân loại dữ liệu chuẩn/công ty/khách ghi trong
  schema, pack xuất lọc theo phân loại.
- **Element là dữ liệu, không phải mã**: GLB + YAML/JSON thuần,
  validator chặn tham chiếu ngoài/extension lạ; script Blender chỉ
  chạy phía dựng thư viện trong môi trường kiểm soát, không chạy trên
  máy user khi mở twin.
- **Quyền truy cập**: token role (engineer/operator/witness) áp cho ba
  cửa sổ diễn tập M8, HTTPS LAN khi có chứng chỉ, mặc định bind
  localhost, audit thay đổi mapping/template/pack.

## 17. Chi tiết hóa phase P7.x và cổng nghiệm thu G7 (đề xuất 2026-12-27)

Anh Tiến bổ sung nguyên văn 2026-12-27 22:29 +07: "đào sâu và chi tiết
hóa cho plan M7, chia thành các phase nhỏ hơn (P7.0, P7.1,...), bao
gồm cả các phase nghiệm thu (G7,...)". Mục này chi tiết hóa/thay khung
chia phase dự kiến ở mục 7 (giữ mục 7 làm lịch sử); trạng thái vẫn là
đề xuất chưa duyệt triển khai, quyết định tầng C đã chốt là Q1–Q6 mục
15. Mỗi phase khi triển khai có plan riêng `docs/plans/P7.x.md`, gate
độc lập FULL trên bản sao sạch, Help/tutorial/kit cập nhật cùng PR
theo luật tutorial hiện hành. Thứ tự phase có thể đổi theo dữ liệu
thật: docs/OWNER-INBOX.md/X-014 (consumer list mẫu) chờ cho P7.3,
docs/OWNER-INBOX.md/X-011 (model native thật) chờ cho P7.7 — điểm chờ
dữ liệu không chặn các phase trước, phase liên quan dùng mẫu tổng hợp
và ghi rõ giới hạn cho tới khi dữ liệu thật tới.

### 17.1 P7.0 — Hợp đồng slot/element/role/signal, đóng băng schema v1

- **Phạm vi**: schema slot/element/option/behavior template đóng băng
  cứng v1 (Q4), taxonomy role một nguồn, signal role chuẩn + hợp đồng
  tín hiệu raw/eng/unit/dải/ngưỡng/provenance, máy trạng thái chung,
  hợp đồng dùng chung M7–M8 (mục 16.1), version + migration tường minh.
- **Đầu ra**: schema validate strict, tài liệu hợp đồng, 3–5 element
  mẫu khai theo schema, bộ test migration v0→v1 mẫu.
- **Phụ thuộc**: Q1–Q6 mục 15; nền twin P6.6.4.
- **Tầng C cần chốt trước**: trường bắt buộc/tùy chọn của schema,
  danh sách role đợt đầu, quy ước version/migration.
- **Nghiệm thu đo được**: schema từ chối mẫu sai có diagnostic rõ vị
  trí; migration test xanh; element mẫu qua validator GLB + binding
  0 diagnostic; behavior mẫu tính tay khớp.
- **Help/tutorial/kit**: ghi ảnh hưởng dự kiến, chưa bắt buộc chương
  mới ở phase nền.
- **Rủi ro chính**: đóng băng sớm sai trường — giảm bằng element mẫu
  đa role và migration test ngay từ đầu.

### 17.2 P7.1 — Pipeline element + gate kiểm định + thư viện đợt crusher

- **Phạm vi**: pipeline Blender headless phía thư viện (Q2), gate kiểm
  định element bắt buộc (Q6: pivot/trục, khe hở, behavior test theo
  role, ngân sách tam giác/byte, render vàng), thư viện đợt đầu khoảng
  10 element họ crusher/conveyor/motor/feeder/silo/fan/valve, cấp kích
  thước rời rạc + option size/power/type.
- **Đầu ra**: catalog element đợt 1 đóng pack nội bộ, báo cáo gate từng
  element, ngân sách scene đo được.
- **Phụ thuộc**: P7.0 schema.
- **Tầng C cần chốt trước**: trần ngân sách element/scene theo cấp máy,
  cấp kích thước chuẩn đợt đầu.
- **Nghiệm thu đo được**: 100% element đợt 1 qua gate; render vàng ổn
  định; mapping tay vào crusher mẫu behavior đúng tính tay; FPS đo trên
  GPU thật ghi số.
- **Help/tutorial/kit**: trang thư viện element trong Help, ảnh preview.
- **Rủi ro chính**: bùng nổ biến thể — option rời rạc + gói ràng buộc
  (mục 15.8).

### 17.3 P7.2 — Template crusher trọn vòng (MVP)

- **Phạm vi**: template dây chuyền crusher (Q1): slot thiết bị,
  on/off theo equipment list, instance lưu diff so với template+
  version (Q5), scale theo cấp công suất/luật đồng dạng, gắn tag gợi
  ý ban đầu theo slot.
- **Đầu ra**: khởi tạo dự án mẫu từ template, twin crusher chạy đúng
  scale từ template thay vì dựng tay.
- **Phụ thuộc**: P7.0, P7.1.
- **Tầng C cần chốt trước**: ngưỡng lệch fork template con, bảng cấp
  công suất crusher.
- **Nghiệm thu đo được**: thời gian khởi tạo tới twin chạy đo được
  (mục tiêu duyệt < 30 phút); thiết bị off không đòi tag/không báo
  Problems; label/scale trong dải đúng, không cô lập behavior.
- **Help/tutorial/kit**: chương tutorial khởi tạo từ template bản nháp.
- **Rủi ro chính**: template lệch thực tế — MVP một loại dự án đo trước
  khi nhân rộng.

### 17.4 P7.3 — Động cơ gợi ý mapping + duyệt cộng tác

- **Phạm vi**: gợi ý mapping từ consumer/equipment/IO list (dữ liệu
  thật docs/OWNER-INBOX.md/X-014 khi có), chấm điểm + bằng chứng, ba
  tầng tin cậy, duyệt hàng loạt tầng chắc kèm diff (Q3), tầng chưa rõ
  + tag lệnh duyệt từng dòng, chia khu/ghim nhận xét/audit (mục 16.10).
- **Đầu ra**: import danh sách → gợi ý → duyệt → ghi etag/audit trọn
  vòng trên crusher + một mẫu ẩn danh.
- **Phụ thuộc**: P7.2; X-014 cho mẫu thật (không chặn bản mẫu tổng hợp).
- **Tầng C cần chốt trước**: ngưỡng tầng chắc, cột tối thiểu consumer
  list chuẩn.
- **Nghiệm thu đo được**: tỉ lệ gợi ý tầng chắc đúng > 90% trên mẫu đo;
  không ghi khi chưa xác nhận (probe); phân quyền role đúng; xung đột
  etag hiện diff.
- **Help/tutorial/kit**: Help import/gợi ý/duyệt, dữ liệu training mẫu.
- **Rủi ro chính**: gợi ý sai hàng loạt được duyệt ẩu — diff + tầng
  chưa rõ bắt duyệt từng dòng.

### 17.5 P7.4 — Lắp scene, tìm kiếm/preview, LOD, dòng liệu

- **Phạm vi**: lắp scene từ topology/template, tìm kiếm lọc kỹ thuật +
  preview sống + so sánh biến thể (mục 16.6), LOD ngữ nghĩa theo zoom
  + ưu tiên label + bookmark (mục 16.7), hiển thị dòng liệu/quá trình
  (mục 16.9), instancing scene lớn.
- **Đầu ra**: journey người mới import danh sách → twin chuyển động đọc
  được label ở mọi mức zoom.
- **Phụ thuộc**: P7.1–P7.3.
- **Tầng C cần chốt trước**: ngân sách scene máy đích yếu nhất
  (tablet/rig), trần instance/tam giác.
- **Nghiệm thu đo được**: FPS GPU/tablet thật trên scene 200 consumer
  ghi số; label alarm không bị che trong test journey; ngân sách hạt
  dòng liệu theo cấp máy.
- **Help/tutorial/kit**: cập nhật chương twin 3D + screenshot mới.
- **Rủi ro chính**: scene lớn chậm — đo GPU thật sớm, LOD/instancing
  bắt buộc theo ngưỡng.

### 17.6 P7.5 — An toàn/bảo trì, nameplate/QR/datasheet, checklist slot

- **Phạm vi**: vùng nguy hiểm/che chắn/LOTO/tiếp cận/nhiệm vụ bảo trì
  + chế độ xem an toàn (mục 16.2); nameplate số/QR/datasheet quản trị/
  OCR nháp duyệt/kiểm chéo (mục 16.3); checklist commissioning theo
  slot nối diễn tập M8 và FAT (mục 16.5).
- **Đầu ra**: twin crusher có lớp an toàn + biển tên + checklist toàn
  tuyến dùng được ba bối cảnh.
- **Phụ thuộc**: P7.2 (slot/template), hợp đồng M8 mục 16.1.
- **Tầng C cần chốt trước**: trường nameplate bắt buộc theo role, phân
  loại bản quyền datasheet.
- **Nghiệm thu đo được**: gate element quay thiếu vùng nguy hiểm/điểm
  cách ly bị chặn; đối chiếu nhãn diễn tập khớp IO list; checklist
  chạy được ở diễn tập/FAT/hiện trường trên cùng dữ liệu mẫu.
- **Help/tutorial/kit**: Help an toàn/nameplate/checklist, bài tập mẫu.
- **Rủi ro chính**: dữ liệu an toàn sai gây hiểu nhầm — nhãn nguồn/
  provenance, không thay đánh giá rủi ro chính thức.

### 17.7 P7.6 — Pack, vòng đời, offline/bảo mật, AI sinh element nháp

- **Phạm vi**: pack thư viện manifest/hash/chữ ký, vòng đời trạng thái/
  version/ghim/diff nâng cấp/rollback (mục 16.4), offline kit + phân
  loại dữ liệu + element là dữ liệu không mã (mục 16.11), AI sinh
  element nháp `parts.json` + script parametric qua gate không ngoại
  lệ (mục 16.8).
- **Đầu ra**: cài/nâng/rollback pack trên máy sạch offline; một element
  AI sinh qua trọn gate vào thư viện nháp→chuẩn.
- **Phụ thuộc**: P7.1, P7.4.
- **Tầng C cần chốt trước**: định dạng pack (hệ pack M6.5 hay riêng),
  chính sách đóng góp/bản quyền element khách.
- **Nghiệm thu đo được**: mapping cũ giữ nguyên hoặc báo lệch tường
  minh khi nâng pack; pack sai hash bị từ chối; dữ liệu phân loại
  khách không lọt pack xuất (probe); element AI không qua gate không
  vào chuẩn.
- **Help/tutorial/kit**: Help pack/offline, kit training mang pack ghim.
- **Rủi ro chính**: rò dữ liệu khách/bản quyền — phân loại + lọc pack
  xuất kiểm tự động.

### 17.8 P7.7 — Lai native E3D/Inventor pilot

- **Phạm vi**: pilot một khu vực thật (mục 12): import model native,
  fit/replace/overlay element thư viện, khóa nối equipment tag, ba mức
  thay thế, re-import bản sửa diff giữ mapping cũ.
- **Đầu ra**: báo cáo pilot đo được + quyết định phạm vi lai native.
- **Phụ thuộc**: P7.1, P7.4; dữ liệu thật docs/OWNER-INBOX.md/X-011
  (chặn pilot thật, không chặn phase trước).
- **Tầng C cần chốt trước**: ngưỡng méo fit, định dạng export ưu tiên,
  ranh giới dữ liệu khách.
- **Nghiệm thu đo được**: % object có tên/tag, % khớp consumer list,
  tam giác/dung lượng sau giảm, bộ phận động tách được hay không — số
  đo trên khu vực thật, không suy đoán.
- **Help/tutorial/kit**: ghi giới hạn pilot, chưa hứa quy trình chuẩn.
- **Rủi ro chính**: metadata export nghèo — phương án khôi phục mục
  12.2, đo trước khi cam kết.

### 17.9 P7.8 — Template loại dự án thứ hai + tutorial/Help/kit trọn

- **Phạm vi**: template clinker cooler (khớp hướng M9) dùng lại hợp
  đồng/pipeline/gate, tutorial/Help/kit training cập nhật trọn M7,
  ma trận bao phủ + walkthrough chương bị ảnh hưởng.
- **Đầu ra**: hai template loại dự án chạy trọn vòng; kit training bản
  mới kiểm Windows thật.
- **Phụ thuộc**: P7.2–P7.6 (P7.7 có thể song song theo dữ liệu).
- **Tầng C cần chốt trước**: phạm vi template thứ hai, waiver phần chưa
  làm nếu có.
- **Nghiệm thu đo được**: thời gian khởi tạo template 2 so với template
  1 (đo tính tái sử dụng); ma trận bao phủ xanh; walkthrough mù đạt;
  kit giải nén/chạy máy thật ghi bằng chứng.
- **Help/tutorial/kit**: điều kiện trình ký G7, thiếu thì waiver tường
  minh.
- **Rủi ro chính**: template 2 lộ giả định riêng crusher trong hợp
  đồng — sửa schema qua migration, không vá lặng.

### 17.10 Cổng nghiệm thu G7.x và ký đóng G7

Mỗi cổng trình anh Tiến bằng chứng đo được + phần CHƯA CHẠY nêu rõ;
không tự ký thay anh.

- **G7.0** (sau P7.0–P7.1, nền schema + element): schema v1 đóng băng,
  gate element chạy thật, element đợt 1 qua gate 100%, ngân sách/FPS
  GPU thật có số. CHƯA CHẠY phải nêu: dữ liệu thật X-014/X-011 nếu
  chưa có.
- **G7.1** (sau P7.2–P7.3, MVP crusher trọn vòng): khởi tạo template →
  gợi ý mapping → duyệt → twin chạy đúng scale; thời gian duyệt và tỉ
  lệ gợi ý đúng đo trên mẫu; không ghi chưa xác nhận. Đây là cổng giá
  trị cốt lõi của M7.
- **G7.2** (sau P7.4–P7.5, trải nghiệm + an toàn): journey người mới
  đạt, scene 200 consumer FPS máy đích thật, lớp an toàn/LOTO/nameplate/
  checklist dùng được ba bối cảnh.
- **G7.3** (sau P7.6–P7.8, phân phối + native + template 2): pack
  cài/nâng/rollback offline, pilot native có số đo thật, template thứ
  hai tái sử dụng đo được, tutorial/Help/kit trọn.
- **G7 ký đóng M7**: mọi phase gate độc lập FULL xanh trên exact head,
  CI xanh, tutorial/Help/kit cập nhật + ma trận bao phủ xanh, waiver
  tường minh mọi phần chưa làm (gồm dữ liệu thật còn chờ nếu có),
  STATE ghi trạng thái đóng và phần còn mở chuyển milestone sau. Anh
  Tiến ký mới đóng; assistant chỉ trình bằng chứng.
