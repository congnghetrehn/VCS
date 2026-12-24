# Chương 4 — Equipment, topology, process model và packs: dựng mô hình nhà máy

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 45–60 phút · Tiên quyết: chương 3,
> crusher đang mở, Problems 0 error/30 warning · Phiên bản app
> `0.1.0`, commit đóng băng `14d227ddb1fb26ffdccab29b4554e168539e6f58`,
> kiểm số liệu 2026-12-25. Ảnh chụp: theme Sáng, tiếng Việt, khung
> 1440×900, Chromium headless (swiftshader) từ server thật phục vụ
> bản sao crusher-sequence, chụp 2026-12-25; chú thích đánh số trong
> caption khớp số bước.

## Bạn sẽ làm được gì

Bạn đọc được mô hình thiết bị của crusher: 13 equipment trong
topology (13 node, 13 cạnh), gợi ý gán tag vào thiết bị ở Plant
Designer, màn Process với cảnh báo chưa modelApproved, và Thư viện
pack với 8 pack built-in cùng luật ưu tiên dự án > workspace >
built-in. Chương này **chỉ đọc và đối chiếu** trên crusher mẫu —
không lưu topology, không bật pack, không lưu process.yaml; sửa mô
hình là việc trên bản sao dự án của bạn sau khi hiểu số liệu gốc.

## Khái niệm trong 5 phút

Tag là tín hiệu; **equipment** là thiết bị vật lý gom các tín hiệu
theo vai trò (role): motor có `runCmd`, `runFb`, `overloadOk`;
băng tải thêm `pullCord`, `zeroSpeed`; cảm biến analog có `raw`.
Plant model mô phỏng hành vi thiết bị (ramp tốc độ, feedback, lỗi)
nối vào tag qua các role đó — chương 8 bạn sẽ thấy `BC01_RUN_FB`
lên TRUE sau khi ghi `START_BC01` chính nhờ lớp này. **Topology**
là đồ thị quan hệ giữa thiết bị: cạnh **Vật liệu** (dòng đá
AF01 → CR01 → BC01 → BC02 → BC03), cạnh **Tín hiệu** (CT01/TT01 đo
cho thiết bị khác), cạnh **Liên động** (điều kiện khóa chéo, ghi kèm
tag liên động như `interlock · BC01_OVL_OK`).

**Process model** là lớp trên equipment: đồ thị khối quá trình
(Gain, FirstOrderLag, MassBalance…) trong Model Studio, shadow chỉ
đọc để đối chiếu, historian so với dữ liệu vận hành. Crusher mẫu
chưa có `plant/process.yaml` và màn hình cảnh báo thẳng
**Chưa modelApproved (PRC-W001)**: mô hình chưa hiệu chỉnh hiện
trường, không dùng làm bằng chứng FAT hay huấn luyện chính thức;
shadow tuyệt đối không ghi ngược thiết bị/tag/journal. Dữ liệu
historian thật chờ X-010 nên chương này không có file historian mẫu
trong bộ training — waiver ghi trong
[training-data.md](training-data.md).

**Pack** là gói dữ liệu dùng lại giữa dự án (model thiết bị, symbol
HMI, kịch bản, khối process…), cài từ zip/thư mục, bật theo dự án,
`packs.lock.yaml` ghim version + hash. Ưu tiên khi trùng id:
**dự án > workspace > built-in**. Chưa có chữ ký PKI — SHA256SUMS là
mỏ neo toàn vẹn duy nhất, chỉ cài pack từ nguồn tin cậy, không có
marketplace online. Thư viện nằm ở nhóm **Thiết kế & dữ liệu** vì
pack là dữ liệu dùng lại (chương 1).

## Làm theo từng bước

Crusher đang mở, kiểm thanh trạng thái trước mỗi màn.

1. Menu **Thiết kế & dữ liệu → Mô hình**, mở màn equipment (Plant
   Designer, tab **Plant** của hub legacy). Đầu màn ghi **63 tags ·
   25 đã gán · 0 confident · 12 review · 4 unmatched** — đây là kết
   quả **gợi ý gán tag vào thiết bị** quét từ tên tag, không phải
   trạng thái gán thật trong `plant/equipment.yaml`: 0 gợi ý đủ tự
   tin (confident), 12 cần người rà (review, vd `AF01 — motor_vfd —
   review — 65% — 4 Tín hiệu`, `BC01 — conveyor_simple — review —
   75%`), 4 không khớp (unmatched, vd `LSH01 — switch_di —
   unmatched — 20%`). Nút **Chấp nhận tất cả confident** lúc này
   không có gì để chấp nhận. **Không bấm chấp nhận/lưu gì** trên
   crusher mẫu: gợi ý sai kiểu `CT01 — silo_bin — review — 15%` cho
   thấy vì sao gợi ý phải qua mắt kỹ sư — CT01 là cảm biến dòng,
   không phải silo.

   ![Plant Designer crusher: dòng 63 tags 25 đã gán 0 confident 12 review 4 unmatched, danh sách gợi ý thiết bị kèm phần trăm và số tín hiệu, Equipment Inspector phía dưới](assets/ch04/model-equipment.png)

   *Hình 4.1 — (1) Gợi ý gán thiết bị từ tag: 0 confident, 12
   review, 4 unmatched; gợi ý là ứng viên để rà, không phải sự thật
   đã gán.*

2. Ở **Equipment Inspector** chọn `BC01 — conveyor_simple` và đọc
   các role/signal của nó; đối chiếu file
   `examples/crusher-sequence/plant/equipment.yaml` (bộ kit:
   `app/examples/crusher-sequence/plant/equipment.yaml`): BC01 có
   `runCmd: BC01_RUN_CMD`, `runFb: BC01_RUN_FB`,
   `overloadOk: BC01_OVL_OK`, `pullCord: BC01_PC`,
   `zeroSpeed: BC01_ZS`. Mười ba equipment của crusher: AF01
   motor_vfd, BC01/BC02/BC03 conveyor_simple, BIN01 silo_bin, CR01/
   FN01/OP01 motor_dol, CT01/TT01 analog_sensor, LSH01/LSHH01/PS01
   switch_di. BIN01 cố ý không có tín hiệu riêng (công tắc mức là
   LSH01/LSHH01 độc lập) — gốc của một cảnh báo CON-W006 chương 1.

3. Mở **Topology** (nhóm Thiết kế & dữ liệu → Dữ liệu → topology,
   route `/p/crusher-sequence/data/topology`). Đầu màn ghi
   **Topology thiết bị — lưu plant/topology.yaml · 13 node · 13
   cạnh**. Đọc đồ thị: node ghi id + model (AF01 motor_vfd, BC01
   conveyor_simple…), cạnh ghi loại và tag liên động
   (`interlock · BC01_OVL_OK`, `signal · CT01`,
   `interlock · LSHH01`). Thanh công cụ có **Loại cạnh khi nối**
   (Vật liệu/Tín hiệu/Liên động), **Lọc loại cạnh**, **Hoàn tác**,
   **Làm lại**, **Gợi ý cạnh**, **Lưu topology**; panel dưới ghi
   "Chọn node hoặc cạnh để xem/sửa. Shift+click chọn nhiều node."
   Lọc tắt/hiện từng loại cạnh để đọc riêng dòng vật liệu, rồi trả
   lọc về đủ ba loại. **Không kéo node, không bấm Lưu topology**
   trên mẫu.

   ![Topology crusher: đồ thị 13 node thiết bị với cạnh vật liệu tín hiệu liên động ghi tag, thanh lọc loại cạnh và nút Gợi ý cạnh Lưu topology](assets/ch04/data-topology.png)

   *Hình 4.2 — (3) Topology 13 node/13 cạnh: cạnh liên động ghi
   tag khóa chéo, cạnh tín hiệu từ CT01/TT01, dòng vật liệu qua
   các băng tải.*

4. Bài phụ CLI đối chiếu topology và gợi ý cạnh (terminal thứ hai):

   ```sh
   pnpm vcs data topology validate vcs-workspace/crusher-sequence
   pnpm vcs data topology suggest vcs-workspace/crusher-sequence
   ```

   Lệnh đầu in `Topology plant/topology.yaml: 13 node, 13 cạnh, 0 lỗi, 0 cảnh báo`
   (exit 0). Lệnh sau in danh sách cạnh liên động **gợi ý** suy từ
   C&E, mỗi dòng kèm bằng chứng, vd
   `BC01 -> AF01 [interlock] (high) qua BC01_OVL_OK: C&E CE-003 …`.
   Gợi ý không tự ghi topology — người kỹ sư quyết cạnh nào là quan
   hệ thật của nhà máy, cạnh nào chỉ là hệ quả logic trong ma trận.

5. Mở màn **Quá trình** (Mô hình → process, route
   `/p/crusher-sequence/model/process`). Đọc cảnh báo đầu màn
   nguyên văn ý chính: **Chưa modelApproved (PRC-W001)** — chưa hiệu
   chỉnh hiện trường, không bằng chứng FAT/huấn luyện chính thức,
   shadow chỉ đọc. Màn ghi **Chưa có process.yaml — canvas dưới là
   đồ thị khởi đầu** với một khối `g1 Gain (mbar)` mẫu và catalog
   khối process-kit (Gain, Bias, Sum, Saturation, FirstOrderLag,
   DeadTime, MassBalance, Splitter, Mixer…). Hướng dẫn trên màn:
   kéo khối từ catalog vào canvas hoặc bấm để thêm, bấm cổng ra rồi
   cổng vào để nối (kiểm đơn vị ngay khi nối), **Validate** rồi
   **Lưu process.yaml** ghi atomic theo etag, vòng đại số/đơn
   vị/binding hỏng bị chặn `PRC-E010/E011/E012`. **Không bấm Lưu**
   trên crusher mẫu — lưu sẽ tạo `plant/process.yaml` và đổi hành
   vi mô phỏng của mẫu. CLI kiểm chứng cùng sự thật:
   `pnpm vcs process validate vcs-workspace/crusher-sequence` kết
   thúc exit 3 với câu dự án không có `plant/process.yaml` hay
   `pack.yaml` — đó là trạng thái đúng của mẫu, không phải lỗi cài
   đặt.

6. Mở **Thư viện** (Thiết kế & dữ liệu → Thư viện). Đọc dòng giới
   thiệu: pack cài từ zip/thư mục, bật theo dự án
   (`packs.lock.yaml` ghim version + hash), nâng cấp có preview
   diff/tác động, ưu tiên dự án > workspace > built-in, chưa PKI,
   không marketplace. Tab **Đã cài** của crusher ghi **Không có
   pack nào ở tab này** — crusher mẫu không bật pack nào, toàn bộ
   model của nó nằm trong chính dự án. Bấm tab **Có sẵn
   (built-in)**: bảng liệt kê 8 pack, mỗi dòng ghi **bản hiệu lực**,
   version, nguồn built-in, trạng thái có sẵn, nội dung cung cấp,
   nút **Chi tiết** và **Bật**:

   | Pack | Version | Cung cấp |
   |---|---|---|
   | core-equipment | 1.1.0 | equipmentModels |
   | core-hmi | 1.0.0 | hmiSymbols, faceplates, hmiScreens |
   | core-reports | 1.0.0 | reportTemplates |
   | core-scenarios | 1.0.0 | scenarioTemplates |
   | core-sequences | 1.0.0 | (trình tự lõi) |
   | core-training | 1.0.0 | (huấn luyện lõi) |
   | core-twin | 1.0.0 | Twin 3D mẫu (synthetic) |
   | process-kit | 1.1.0 | Bộ khối quá trình |

   **Không bấm Bật** trên crusher mẫu ở chương này. Dưới bảng là
   khối **Cài pack** (file zip hoặc thư mục tương đối workspace/dự
   án, đích cài **Workspace libraries (dùng chung)** hoặc **Dự án
   packs/ (riêng dự án)**) và **Tạo pack từ dự án** (server loại
   cứng secret/`.vcs`/`.git`/`fixtures-real`/`node_modules` và quét
   mẫu secret trước khi đóng zip kèm `pack.yaml` + SHA256SUMS).

   ![Thư viện tab Có sẵn built-in: bảng 8 pack core-equipment core-hmi core-reports và các pack lõi khác với version nguồn trạng thái nút Chi tiết và Bật](assets/ch04/libraries-builtin.png)

   *Hình 4.3 — (6) Tám pack built-in ở tab Có sẵn; tab Đã cài của
   crusher trống vì mẫu không bật pack nào. Bản hiệu lực là bản
   thắng theo ưu tiên dự án > workspace > built-in.*

7. Bài phụ CLI đối chiếu pack:
   `pnpm vcs packs list vcs-workspace/crusher-sequence` in 8 dòng
   pack built-in `available` và dòng chốt `8 pack … * = bản hiệu
   lực theo ưu tiên dự án > workspace > built-in` (exit 0). Dấu `*`
   đầu mỗi dòng là bản hiệu lực hiện tại — cả 8 đều built-in vì
   chưa có bản workspace/dự án nào che chúng.

8. Quay về Dashboard crusher, kiểm Problems vẫn 0 error/30 warning.
   Chương này không ghi file nào vào mẫu; nếu số Problems đổi, bạn
   đã lỡ lưu topology/process hoặc bật pack — khôi phục bản sao
   sạch trước chương 5.

> **Cảnh báo bằng chứng:** gợi ý gán thiết bị, gợi ý cạnh topology
> và process model chưa modelApproved đều là **tư vấn**, không phải
> sự thật nhà máy. Chấp nhận gợi ý sai (CT01 thành silo) hoặc dùng
> shadow chưa hiệu chỉnh làm bằng chứng FAT là kết luận sai có đóng
> dấu. Pack không chữ ký PKI: chỉ cài từ nguồn tin cậy và kiểm
> SHA256SUMS/`packs.lock.yaml` sau khi bật.

## Kết quả phải thấy

| Điểm kiểm | Số/chữ phải thấy |
|---|---|
| Plant Designer | **63 tags · 25 đã gán · 0 confident · 12 review · 4 unmatched** |
| Equipment crusher | 13 thiết bị; BC01 đủ 5 role runCmd/runFb/overloadOk/pullCord/zeroSpeed |
| Topology | **13 node · 13 cạnh**; CLI validate `0 lỗi, 0 cảnh báo` |
| Process | Cảnh báo **PRC-W001** chưa modelApproved; **Chưa có process.yaml**; CLI validate exit 3 đúng trạng thái mẫu |
| Thư viện | Tab Đã cài trống; tab Có sẵn **8 pack** built-in, core-equipment/process-kit 1.1.0, còn lại 1.0.0 |
| CLI packs | 8 dòng `available`, dòng chốt ưu tiên dự án > workspace > built-in |

## Checkpoint

- [ ] Bạn nêu được khác biệt gợi ý gán (0/12/4) với gán thật trong
  `plant/equipment.yaml`, và chỉ ra một gợi ý sai phải loại.
- [ ] Topology 13/13 đọc được ba loại cạnh; bạn giải thích một cạnh
  liên động bằng tag ghi trên cạnh.
- [ ] Bạn nói đúng giới hạn PRC-W001: process/shadow chưa
  modelApproved thì không dùng làm bằng chứng gì.
- [ ] Bạn liệt kê luật ưu tiên pack và vì sao tab Đã cài của crusher
  trống mà mô hình vẫn chạy đủ.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Plant Designer số confident/review khác | Bạn đang ở dự án khác, hoặc tags.yaml đã bị import/sửa | Kiểm tên dự án + Problems 0/30; khôi phục bản sao crusher sạch rồi đối chiếu lại |
| Topology không đủ 13 node/13 cạnh | Lọc loại cạnh đang tắt một loại, hoặc topology đã bị lưu sửa | Bật đủ Vật liệu/Tín hiệu/Liên động; vẫn lệch thì bản sao đã bị sửa — khôi phục mẫu |
| Màn Process đã có process.yaml | Ai đó đã bấm Lưu process.yaml trên bản sao này | Đừng học tiếp trên bản đã đổi hành vi; khôi phục bản sao sạch, ghi lại ai/khi nào đã lưu nếu là dự án thật |
| Tab Đã cài có pack, Problems đổi | Pack đã được bật vào crusher mẫu | Tắt/khôi phục bản sao sạch; bật pack là thay đổi dữ liệu dự án, phải có diff/lock để truy vết |
| CLI `process validate` exit 3 tưởng là lỗi cài đặt | Crusher mẫu cố ý không có process.yaml | Đọc câu lỗi nguyên văn: không có `plant/process.yaml` hay `pack.yaml` là trạng thái mẫu đúng |

## Vì sao bước này tồn tại

Mô phỏng chỉ đáng tin khi mô hình thiết bị khớp nhà máy: gán sai
role thì feedback/lỗi mô phỏng sai chỗ, topology thiếu cạnh liên
động thì test khóa chéo không có đất diễn, process model chưa hiệu
chỉnh mà đem ký FAT thì bằng chứng là số bịa có giao diện đẹp.
Pack + lockfile giải quyết phía còn lại: model dùng lại phải biết
đúng version nào, từ nguồn nào, bản nào đang thắng — nếu không hai
máy chạy cùng dự án cho hai kết luận khác nhau mà không ai biết vì
sao.

## Bài tập

1. Chạy `pnpm vcs suggest vcs-workspace/crusher-sequence` (chỉ xem,
   **không** thêm `--accept-confident`) và đối chiếu số
   confident/review/unmatched với Plant Designer bước 1.
2. Trong topology, lọc chỉ hiện cạnh **Liên động** và đếm số cạnh
   còn thấy; bật lại đủ ba loại và đếm lại tổng 13.

**Đáp án/kết quả kỳ vọng:** (1) CLI suggest là cùng engine gợi ý với
Plant Designer: 0 confident là điểm mấu chốt — không có gợi ý nào đủ
tự tin để áp dụng hàng loạt trên crusher, mọi gán đều cần người rà.
(2) Tổng luôn 13 cạnh khi bật đủ ba loại; số cạnh liên động bạn đếm
được phải khớp số cạnh ghi `interlock · …` trên đồ thị — đếm lệch
thì kiểm bộ lọc có đang tắt loại cạnh nào không trước khi kết luận
topology sai.
