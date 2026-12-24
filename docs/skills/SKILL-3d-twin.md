# SKILL — 3D twin read-only (GLB + twin.yaml + binding trạng thái)

## Mục lục

- [1. Nguyên tắc bất biến](#1-nguyên-tắc-bất-biến)
- [2. Hợp đồng đầu vào GLB](#2-hợp-đồng-đầu-vào-glb)
- [3. twin.yaml và binding](#3-twinyaml-và-binding)
- [4. Ngân sách asset và hiệu năng](#4-ngân-sách-asset-và-hiệu-năng)
- [5. Read-only, quyền vai và ranh giới faceplate](#5-read-only-quyền-vai-và-ranh-giới-faceplate)
- [6. Fallback và vòng đời renderer](#6-fallback-và-vòng-đời-renderer)
- [7. Giới hạn FAT/bằng chứng](#7-giới-hạn-fatbằng-chứng)
- [8. Lỗi hay gặp](#8-lỗi-hay-gặp)
- [9. Checklist tự kiểm](#9-checklist-tự-kiểm)
- [10. Bài học P6.6.2: mapping/scene nhiều model/behaviors](#10-bài-học-p662-mappingscene-nhiều-modelbehaviors)
- [11. Bài học P6.6.3: tương tác/behaviors mở rộng/rotate tích phân/pack mẫu](#11-bài-học-p663-tương-tácbehaviors-mở-rộngrotate-tích-phânpack-mẫu)

> Dùng khi: làm 3D twin (viewer/mapping/behaviors M6.6), validator
> GLB/twin.yaml, binding node↔thiết bị/tag/alarm, pack chứa model
> 3D, hiệu năng/fallback WebGL. Nguồn sự thật:
> docs/specs/M6-webapp-spec.md/§12, docs/plans/P6.6.1.md + docs/plans/P6.6.2.md + docs/plans/P6.6.3.md (Q1–Q3=A). Skill không thay spec; mâu thuẫn thì
> spec/AMENDMENTS thắng.

## 1. Nguyên tắc bất biến

- **Twin là quan sát, không phải điều khiển.** Màn 3D chỉ đọc
  tag/alarm/thiết bị và tô màu/hiện giá trị. Không đường ghi
  tag/journal/operator-log từ twin — cả UI lẫn API. Lệnh thiết bị
  chỉ qua cơ chế HMI/faceplate hiện có (confirm/audit riêng);
  click node mở faceplate không biến twin thành đường ghi, và
  docs/Help phải ghi rõ ranh giới đó.
- **Sai im lặng nguy hiểm hơn lỗi ồn ào.** Node không binding,
  binding đích không tồn tại, sai đơn vị, modelNode không có trong
  GLB, GLB vượt ngân sách/external ref: diagnostic có mã `TWN-*` +
  đối tượng + hướng sửa, hiện ở Problems/màn twin. Không tô màu
  mặc định che binding hỏng, không bỏ qua node lạ lặng.
- **Asset là dữ liệu không tin cậy.** GLB/twin.yaml đến từ
  pack/upload/pipeline ngoài: validator thuần kiểm trước khi
  renderer thấy byte (external URI, data URI, accessor/bufferView
  tràn, JSON hỏng, trần DoS). Renderer không tải URI trong GLB,
  không eval, không innerHTML tên node/ghi chú.
- **Định nghĩa trong git, trạng thái sống ngoài file.**
  `twin/twin.yaml` + `twin/models/*.glb` (hoặc pack) là định
  nghĩa; giá trị tag/alarm đọc live qua WS/REST hiện có, không ghi
  ngược vào YAML/DB/journal. Vắng twin.yaml là trạng thái hợp lệ:
  sim/baseline hash không đổi, app không tải chunk 3D.
- **Chunk 3D nạp lười, offline.** Three.js đóng gói trong bundle,
  tách chunk chỉ tải khi mở màn twin có scene; trần bundle shell
  không nới vì 3D, chunk 3D có trần riêng đo bằng script. Không
  CDN, không tải model từ mạng ngoài; model qua API cùng origin có
  token (guardrail Electron: renderer không Node/IPC tối thiểu).

## 2. Hợp đồng đầu vào GLB

- glTF 2.0 binary (GLB), đơn vị mét, Y-up; tên node = mã thiết bị
  hoặc khai `modelNode` tường minh trong twin.yaml; bộ phận
  chuyển động tách node riêng, pivot tại tâm khớp (behaviors
  rotate/valve/tank P6.6.2 dựa vào đó; pivot sai thì quay quanh
  điểm sai mà số liệu vẫn trông đúng — kiểm bằng fixture).
- Chỉ buffer BIN nhúng + image bufferView (hoặc data URI
  png/jpeg/webp nhỏ, magic khớp mime). Buffer/image URI ngoài
  (http/file/đường dẫn tương đối) bị từ chối `TWN-E002`: model
  phải tự chứa để offline + hash kiểm được, pipeline ngoài đóng
  gói lại GLB tự chứa trước khi đưa vào pack/dự án.
- Accessor/bufferView phải nằm trọn trong BIN, count/componentType
  khai đúng; sparse accessor và extension bắt buộc chưa hỗ trợ
  (Draco/meshopt/KTX2) bị từ chối tường minh `TWN-E003` cho tới
  khi có decoder + test — không render "gần đúng" từ asset chưa
  hiểu hết. Texture chỉ png/jpeg/webp, dimension đọc từ header để
  tính ngân sách pixel.
- Validate khi cài/bật/nâng cấp/tạo pack và khi lưu twin.yaml/
  phục vụ model: byte chưa qua validator không tới renderer.

## 3. twin.yaml và binding

- Schema strict (zod): khóa lạ, node id trùng, alias/anchor/
  custom tag/trùng key/`__proto__`/NaN/Infinity là lỗi `TWN-E001`
  ở parser trước schema (cùng mẫu process.yaml). Scene khai model
  ref, camera/ánh sáng mặc định, màu theo trạng thái; node khai
  `modelNode`/`equipment`/`tag`/`alarmId`/`unit`/`stateRule`/
  `transform`/`decorative`/`internal`/`internalNote`.
- Model ref chỉ hai dạng: asset dự án dưới `twin/` (vd
  `twin/models/motor.glb`) hoặc `pack:<pack-id>/<path>.glb` từ
  pack đã bật/built-in; trong pack, ref tương đối trong pack.
  Đường thoát phạm vi/symlink/model không tồn tại: `TWN-E006`.
- Binding kiểm theo catalog dự án thật: thiết bị/tag/alarm phải
  tồn tại, đơn vị khai phải khớp đơn vị catalog khi cả hai biết
  (`TWN-E005`); node không binding mà không khai `decorative:
  true` là `TWN-W002`. Trạng thái suy thuần: alarm active →
  fault, tag Bool → run/stop, tag số + stateRule → run/stop, còn
  lại unknown/unbound — không đoán trạng thái từ tên node.
- Engineer sửa binding qua API etag atomic validate-trước-ghi +
  audit; xung đột etag 409 không ghi đè lặng, không merge tự động.

## 4. Ngân sách asset và hiệu năng

- Trần cứng là hằng có tên trong lõi twin + `TWN-E004`: GLB
  50 MiB, 1.000.000 tam giác, 64 texture, dimension 4096, tổng
  32 Mpx texture, 5.000 node GLB, 2.000 node twin (spec §12.3:
  ≥30 FPS ≤1M tam giác laptop GPU tích hợp, nạp 50 MB ≤10 s,
  ≤500 draw call — mục tiêu đo trên GPU thật, headless không thay
  thế được). Vượt trần là chặn kèm số đo, không cắt cụt lặng;
  muốn nới trần phải có đo thật + quyết định, không sửa hằng cho
  qua gate.
- Thiết bị lặp cùng modelNode/geometry: instancing plan thuần
  gộp nhóm ≥2 thành InstancedMesh (màu theo instance), node đơn
  lẻ clone material riêng để tô trạng thái không lan sang node
  khác. Draw call ước lượng từ plan, ghi ở DTO/log đo.
- Giảm chất lượng tự động theo FPS đo thật phía client:
  pixelRatio → shadow → hiệu ứng, có hysteresis (xuống nhanh khi
  FPS thấp bền, lên chậm khi FPS cao bền) chống dao động; trạng
  thái chất lượng hiện trên UI, không âm thầm mờ đi.
- Tag delta dồn (coalesce) một lần áp màu mỗi ~100 ms; alarm poll
  thưa; render loop chỉ chạy khi màn mở + có thay đổi/camera
  chuyển động hoặc FPS đo — không đốt CPU/GPU nền.

## 5. Read-only, quyền vai và ranh giới faceplate

- Mọi vai xem twin theo quyền dự án (`viewTwin`); chỉ engineer
  sửa định nghĩa. Node/ghi chú `internal` lọc phía server khỏi
  DTO cho trainee/witness (chỉ engineer/instructor) — ẩn UI
  không đủ, DTO/WS không được chứa node ẩn. Giới hạn đã biết:
  hình học GLB là asset chung, internal ẩn binding/ghi chú chứ
  không giấu hình; cần giấu hẳn thì tách model/quyền file.
- Hover tooltip + panel thông tin là text thuần (React escape);
  tên node/ghi chú chứa `<script>` hiện nguyên văn dạng chữ.
- Click node chọn + mở thông tin; nút mở faceplate dùng
  `FaceplatePopup` hiện có. Twin không tự gửi lệnh, không ghi
  operator log; mọi lệnh trong faceplate đi đường HMI đã audit.

## 6. Fallback và vòng đời renderer

- Không WebGL/context lost/GLB lỗi render: fallback danh sách 2D
  (node + trạng thái + giá trị + click mở faceplate) vẫn dùng
  được, kèm lý do tường minh — không màn trắng, không mất đường
  vận hành quan sát. Danh sách 2D luôn có cạnh canvas (bàn phím/
  accessibility), không phải chế độ hạng hai giấu đi.
- Đóng màn/đổi dự án/model: dispose geometry/material/texture/
  render target/renderer, hủy listener/ResizeObserver/rAF, thu
  hồi blob URL. Leak WebGL context là lỗi thật (trình duyệt giới
  hạn số context) — test vòng đời mount/unmount.
- Camera mặc định từ twin.yaml; orbit/pan/zoom phía client không
  ghi ngược định nghĩa. Bookmark camera lưu riêng
  `twin/bookmarks.yaml` (P6.6.3, engineer etag atomic + audit),
  không sửa twin.yaml và không phải đường điều khiển.

## 7. Giới hạn FAT/bằng chứng

- Twin nền P6.6.1 là quan sát read-only: màu node theo tag/alarm
  mô phỏng, không phải bằng chứng FAT, không thay faceplate/HMI/
  alarm list khi nghiệm thu. Ảnh chụp 3D làm bằng chứng chỉ khi
  quy trình FAT phase sau quy định kèm hash/trạng thái đóng dấu.
- Fixture GLB tổng hợp/procedural phải ghi rõ synthetic (tên file/
  YAML/Help/STATE); mô hình thật X-011 chưa có thì không tuyên bố
  độ trung thực hình học/vị trí thiết bị hiện trường. Chưa PKI
  cho pack/model: hash SHA256 là mỏ neo duy nhất (gap G6.5).
- Số FPS/nạp đo headless swiftshader chỉ kiểm cơ chế; tuyên bố
  hiệu năng GPU/tablet/rig phải đo trên máy thật ghi môi trường.

## 8. Lỗi hay gặp

- GLB xuất từ CAD còn texture/buffer ngoài → `TWN-E002`: đóng gói
  lại tự chứa (embed) ở pipeline ngoài, đừng nới validator.
- Node tô màu sai hàng loạt: kiểm binding `modelNode` trùng tên
  trong GLB (tên trùng bị validator cảnh báo/chặn theo plan) và
  material dùng chung chưa clone/instance màu.
- Trainee thấy node nội bộ: lọc phải ở DTO server; kiểm cả
  diagnostics nhắc id node internal và model ref.
- Bundle shell phình: three bị import tĩnh vào shell/view khác —
  chỉ dynamic import trong màn twin, check-bundle phải bắt được
  chunk 3D lọt index.html.
- Context lost khi chuyển dự án nhiều lần: dispose chưa đủ
  (texture/render target/listener) — sửa vòng đời, không tăng
  giới hạn context bằng cách reload trang lặng.

## 9. Checklist tự kiểm

- [ ] GLB/twin.yaml độc bị chặn có mã trước renderer/pack cài.
- [ ] Binding hỏng/unbound hiện Problems, không màu mặc định che.
- [ ] Trainee/witness DTO không chứa node/ghi chú internal.
- [ ] Không route/UI twin nào ghi tag/journal/operator-log.
- [ ] Vắng twin.yaml: baseline hash 3/3 + không tải chunk 3D.
- [ ] Shell bundle ≤ trần cũ; chunk 3D ≤ trần riêng, lazy thật.
- [ ] Fallback list dùng được khi không WebGL/context lost.
- [ ] Dispose đủ khi đóng màn/đổi dự án; FPS/chất lượng hiện UI.
- [ ] Selection/isolate/đo chỉ từ DTO lọc vai; bookmark internal/
  hỏng không lộ tên/camera/ref cho witness/trainee.
- [ ] Rotate tag tích phân lịch sử: replay/scrub/snapshot cùng
  lịch sử trùng góc; gap đầu TWN-W005, đoạn hỏng TWN-W004.
- [ ] Label/hotspot/bookmark name text thuần, không innerHTML;
  đo điểm/tỉ lệ hỏng TWN-E009, không số giả.
- [ ] Pack twin mẫu qua validator + pin + ngân sách; chưa bật
  TWN-E006, trainee chỉ phần đã bật/không internal.
- [ ] Help 3 lớp vi/en + screenshot thật; fixture ghi synthetic.
- [ ] Đo hiệu năng ghi môi trường; chưa GPU thật thì ghi CHƯA CHẠY.

## 10. Bài học P6.6.2: mapping/scene nhiều model/behaviors

- **Ngân sách là TỔNG scene, đếm bảo thủ theo lần vẽ.** Trần một
  GLB áp lên tổng mọi instance + clone subtree + procedural
  (byte/tam giác vẽ/primitive/vertex/texture/accessor-byte);
  cùng model nhân nhiều instance đếm đủ từng lần — 1000 instance
  phải bị `TWN-E004` chặn, cộng/nhân bão hòa không tràn
  Infinity/âm. Đếm "model duy nhất" là lách trần lặng.
- **Instance tường minh, không đoán.** Nhiều instance thì node
  có `modelNode` bắt buộc `modelInstance` (`TWN-E007` nếu
  thiếu); node id duy nhất toàn cục, tên GLB trùng giữa model
  phân biệt bằng (instance, tên) ở renderer/pick/tint/clone.
  `scene.model` cũ = instance `main` tương thích ngược; khai cả
  `model` lẫn `models` là lỗi.
- **Pin sha256 phải quote trong YAML.** Pin toàn chữ số không
  quote bị YAML parse thành số → `TWN-E001`; ví dụ/docs/test
  luôn `sha256: "…"`. Pack winner/hash đổi lệch pin:
  `TWN-E007` vào Problems + không phục vụ byte lệch pin; DTO
  hiện sha/source hiện hành để winner đổi nhìn thấy được.
- **Gợi ý mapping không bao giờ tự gán.** Gợi ý theo tên chỉ
  điền nháp; API ghi bắt buộc `confirmed: true` (chưa xác nhận
  422), Validate kiểm đích/đơn vị/loại `TWN-E005` trước ghi,
  lưu etag atomic giữ comment YAML (YAML Document edit, không
  serialize lại toàn file), etag lệch 409. Catalog lọc vai phía
  server: trainee 403, witness không thấy gợi ý internal.
- **Behavior xung đột: từ chối khai báo, không chọn thắng.**
  Cùng node+property (rotation:axis/scaleY/color) hai behavior
  là `TWN-E008` khi parse — thứ tự khai báo không quyết định
  transform. Runtime tag thiếu/NaN/Infinity/sai loại/tốc độ
  vượt trần/simTime hỏng: cô lập từng behavior `TWN-W004`,
  không áp transform NaN, scene còn lại chạy.
- **Tất định từ sim time, nguồn simTime phải tick cả khi tag
  đứng yên.** `tags.delta` rỗng không phát và run-store từng bỏ
  delta rỗng → rotate hằng đứng 0° dù sim chạy (e2e P6.6.2 bắt
  được). Twin đọc simTime từ `sim.state` (tick khi RUNNING),
  run-store delta rỗng vẫn tiến simTime + regression test.
  Không `Date.now`/`Math.random` trong tính transform; rotate
  theo tag ở P6.6.2 từng là hàm giá trị hiện tại + sim time,
  P6.6.3 đã thay bằng tích phân lịch sử mẫu (mục 11) — không
  khôi phục công thức cũ gây nhảy góc.
  internal và behavior trên node internal đều lọc server cho
  witness/trainee (DTO/Problems/diagnostic/model byte/catalog);
  `TWN-E004` khi có internal thay thông báo chung để số tổng
  không lộ độ lớn phần ẩn. Hình học/tên node GLB vẫn asset
  chung (OQ-676).
- **Mirror web/lõi khóa bằng bảng tính tay hai phía** (OQ-679):
  behavior/state/quality ở `twin-core.ts` mirror
  `packages/twin`; hằng dùng chung (màu blink mặc định) đặt ở
  `@vcs/schemas` để không hex hard-code lọt ui-tokens và không
  trôi hai phía.

## 11. Bài học P6.6.3: tương tác/behaviors mở rộng/rotate tích phân/pack mẫu

- **Selection/isolate/đo là trạng thái xem suy từ DTO đã lọc
  server.** Một store chọn dùng chung phía web
  (equipment/tag/twinNode + nguồn twin/watch/faceplate/hmi):
  chọn node twin tô sáng Watch, Watch/faceplate chọn thì twin
  khớp tag chính xác trước, thiết bị sau. Không endpoint
  selection/isolate/measure riêng, không ghi tag/journal/
  operator-log; vai thấp không nhận id internal trong DTO nên
  không thể chọn/isolate/đo phần ẩn. Áp bookmark ở client vẫn
  bỏ ref vắng trong DTO vai hiện hành (phòng thủ sâu).
- **Bookmark lọc hẳn, không cắt một phần.** Bookmark
  `internal: true` hoặc chứa ref node/instance internal bị lọc
  toàn bộ phía server cho witness/trainee — tên/camera cũng có
  thể lộ vị trí phần ẩn. Ghi bookmark chứa ref internal mà
  không khai `internal: true` bị `TWN-E009`; engineer ghi etag
  atomic validate-trước-ghi + audit chỉ count/etag, instructor/
  witness/trainee đọc/áp phần được phép. Bài học probe thật:
  file bookmark hỏng chứa ref ghost + tên/id nhạy cảm từng lọt
  vai thấp vì không có cờ internal — luật đúng là vai thấp chỉ
  nhận bookmark **validate sạch theo def + không internal**;
  engineer/instructor nhận cả bản hỏng để sửa, vai thấp chỉ
  chẩn đoán chung `TWN-E009` ở DTO/Problems.
- **Rotate tag tích phân lịch sử, chính sách gap tường minh.**
  Mẫu `{simTimeMs, speedDegPerSec | null}` piecewise-constant:
  `accumulated = phase + Σ speed_i·(min(t_{i+1},T)−t_i)/1000`,
  góc normalize [-180,180) kèm tổng chưa modulo. Trước mẫu đầu
  tốc độ 0 + `TWN-W005` (không đoán quá khứ, không
  `speed_hiện_tại × simTime`); giữa/sau mẫu cuối giữ tốc độ
  cuối; đoạn null/NaN/Infinity/sai loại/|speed|>3600 tốc độ
  đoạn 0 + `TWN-W004`, đoạn hiện tại hỏng cô lập hẳn; mẫu trùng
  thời điểm mẫu sau thắng, ngoài thứ tự sort tất định, trần
  100.000 mẫu + |accumulated|≤1e12°. Web quan sát lịch sử và
  cắt nhánh tương lai khi simTime lùi rồi chạy lại; snapshot
  lịch sử JSON thuần khôi phục cùng góc. Giới hạn còn mở:
  journal/recording server chưa tự cấp lịch sử đầy đủ khi mở
  màn muộn — ghi `TWN-W005`, không tuyên bố góc tuyệt đối.
- **Behavior mới vẫn property-conflict + cô lập runtime.**
  translate `position:<axis>` (fraction clamp, offset mét trần
  1000), visibility `visibility` (đúng một alarm/tag Bool, ẩn
  behavior thắng isolate, tag hỏng không ẩn lặng), label
  `label` (đúng một `{value}`, định dạng tất định, text thuần),
  hotspot `hotspot` (đúng một alarm/tag Bool, text localized).
  Translate khác trục và label+hotspot cùng node được phép;
  cùng node+property là `TWN-E008`. Label/hotspot/bookmark name
  hiển thị React text/canvas `fillText`, tuyệt đối không
  innerHTML — markup hiện nguyên văn dạng chữ. Sprite hotspot
  thắng label, panel hiện cả hai; node ẩn/isolate/behavior-ẩn
  không pick/hover nhưng vẫn hàng + badge ở fallback list.
- **Đo khoảng cách phải khai tỉ lệ scene.** `scene.measure.
  metersPerUnit` tường minh (mặc định 1 đơn vị = 1 m), điểm
  nhập tay/node/click canvas; điểm NaN/Infinity/vượt trần,
  tỉ lệ 0/âm/vượt trần chặn `TWN-E009`, không hiện số giả.
  Đo là read-only và phụ thuộc tỉ lệ khai: sai tỉ lệ là sai số
  hệ thống, không phải bằng chứng vị trí hiện trường.
- **Pack mẫu synthetic phải qua đúng đường pack thật.**
  `core-twin@1.0.0` sinh 2 GLB hộp đặt tên tất định trong code
  pack, pin sha256 từng instance khóa cứng bằng test (builder
  đổi là đỏ ồn ào, cập nhật pin chủ đích), scene 2 instance +
  đủ 8 behaviors + node/behavior internal demo qua
  `validatePackTwinContent` + validator pack + ngân sách tổng.
  Built-in **chưa bật không tự khả dụng** cho twin: model ref
  `pack:core-twin/...` bị `TWN-E006`, trainee không thấy pack;
  bật mới dùng, tắt chặn lại. Tag/thiết bị/alarm `SAMPLE_*`
  phải mapping lại theo dự án; README/Help ghi synthetic,
  X-011 chưa có, geometry GLB asset chung không giấu hộp
  internal.
- **Mirror OQ-679 khóa mọi behavior + đo bằng số tính tay hai
  phía.** Lõi `packages/twin` và web `twin-core.ts` cùng bảng
  kỳ vọng độc lập cho rotate tích phân/valve/tankLevel/
  alarmBlink/translate/visibility/label/hotspot/đo; sửa ngữ
  nghĩa phải sửa cả hai + test cùng PR. Mirror vẫn tồn tại nên
  OQ-679 thu hẹp, không đóng hẳn khi chưa gộp logic/depcheck.
