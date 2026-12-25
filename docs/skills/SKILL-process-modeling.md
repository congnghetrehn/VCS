# SKILL — Mô hình quá trình và Equipment Model DSL

## Mục lục

- [1. Nguyên tắc bất biến](#1-nguyên-tắc-bất-biến)
- [2. Đồ thị khối process.yaml](#2-đồ-thị-khối-processyaml)
- [3. Vòng đại số và thứ tự bước](#3-vòng-đại-số-và-thứ-tự-bước)
- [4. Đơn vị](#4-đơn-vị)
- [5. Tất định, seed và nhiễu](#5-tất-định-seed-và-nhiễu)
- [6. Equipment Model DSL và golden](#6-equipment-model-dsl-và-golden)
- [7. Model Studio, shadow và historian (P6.5.3)](#7-model-studio-shadow-và-historian-p653)
- [8. Giới hạn FAT/modelApproved](#8-giới-hạn-fatmodelapproved)
- [9. Lỗi hay gặp](#9-lỗi-hay-gặp)
- [10. Checklist tự kiểm](#10-checklist-tự-kiểm)

> Dùng khi: làm Process Model Kit (khối/engine/step-test), Equipment
> Model DSL trong pack, validator golden, Model Studio/calibration/
> tuning sau này (M6.5, P6.5.2 trở đi). Nguồn sự thật:
> docs/specs/M6-webapp-spec.md/§11.1, docs/plans/P6.5.2.md (ngữ nghĩa
> từng khối + tính tay), docs/plans/P6.5.3.md (canvas/shadow/
> historian). Skill không thay spec; mâu thuẫn thì
> spec/AMENDMENTS thắng.

## 1. Nguyên tắc bất biến

- **Mô hình quá trình là định nghĩa trong git** (`plant/process.yaml`,
  `equipment-models/*.yaml` trong pack), schema **strict**: khóa lạ,
  params lạ, cổng lạ là lỗi có mã — sai chính tả mà bị bỏ qua sẽ chạy
  mô hình khác mô hình kỹ sư tưởng mình viết. Kết quả chạy/step-test
  là phép tính chỉ-đọc; không ghi kết quả vào YAML định nghĩa.
- **Sai im lặng nguy hiểm hơn lỗi ồn ào.** Vòng đại số, lệch đơn vị,
  tham chiếu treo, NaN/Infinity/overflow, golden lệch: chặn kèm
  diagnostic có mã + đối tượng + hướng sửa. Không tự điền mặc định
  cho qua, không kẹp giá trị lặng ngoài ngữ nghĩa khối đã khai
  (Saturation/MassBalance kẹp là ngữ nghĩa, và MassBalance chạm kẹp
  phải cảnh báo `PRC-W003` vì khối lượng bị cắt).
- **Sim time là thời gian duy nhất.** Bước cố định `stepMs`; cấm
  wall-clock/`Math.random` trong engine (lint tất định F12). Cùng
  đồ thị + seed + chuỗi đầu vào ⇒ cùng chuỗi đầu ra từng mẫu.
- **Data pack không chứa mã.** Equipment DSL là YAML + biểu thức
  `@vcs/expr` thuần; không eval, không hàm có tác dụng phụ, không
  history function trong Expr của đồ thị (đánh giá hai pha). Cần hành
  vi mới: thêm khối/DSL vào engine có test tính tay, không nhúng code
  vào pack.
- **Trần chống DoS là một phần ngữ nghĩa:** số khối/bước/bảng/trạng
  thái/YAML đều có trần diagnostic `PRC-E006`. Đầu vào từ pack/upload
  là không tin cậy: alias/anchor/custom tag/trùng key/`__proto__`/
  `.nan`/`.inf` bị từ chối ở parser trước schema.

## 2. Đồ thị khối process.yaml

- Chỉ dùng khối trong catalog process-kit built-in (23 khối P6.5.1);
  khối lạ là lỗi, không tự chế khối trong YAML. Ngữ nghĩa chuẩn từng
  khối + mở rộng tùy chọn (`init`, cổng `reset`, đầu ra phụ) ghi ở
  docs/plans/P6.5.2.md/mục 3.2 — đổi ngữ nghĩa khối là đổi bằng chứng
  của mọi golden/step-test đã chạy, phải có plan + OQ, không sửa lặng.
- Tham chiếu đầu vào tường minh: `block.output`, `@EQ.obs` (ngoài),
  `input:name` (khai ở `inputs[]`), hằng số. Đầu vào ngoài chưa có
  giá trị lúc validate tĩnh phải liệt kê (`PRC-W002`) để người chạy
  biết cần cấp gì; chạy mà thiếu giá trị là lỗi, không mặc định 0 lặng
  (trừ `default` khai trong `inputs[]`).
- Params toàn cục + `$ten` + duration `"4s"` là cách duy nhất chia sẻ
  tham số; không biểu thức trong params. Tham số hiệu chỉnh
  (calibration P6.5.4) ghi diff process.yaml có vết, không sửa trạng
  thái engine trực tiếp.
- `links` tới thiết bị là khai báo đích; P6.5.3 chỉ xuất **giá trị
  gợi ý** qua shadow read-only, tuyệt đối chưa ghi thiết bị/tag/
  journal/DB. UI/docs phải ghi rõ "không ghi ngược, không phải bằng
  chứng FAT" — không để người dùng tưởng giá trị đã vào plant/FAT.
- `layout.blocks.<id>.{x,y}` chỉ là tọa độ canvas optional strict
  trong `process.yaml`; engine không đọc layout khi chạy, compile
  vẫn kiểm id tồn tại/tọa độ hữu hạn/trần. Lưu từ canvas serialize
  YAML tất định (comment/format tay có thể mất) và vẫn qua validate
  server + etag atomic; client kiểm đơn vị khi nối chỉ là phản hồi
  sớm, server là trọng tài `PRC-E010`/`PRC-E011`/finite/DoS.
- Vắng `plant/process.yaml` = không có mô hình quá trình, hành vi cũ
  nguyên vẹn. Không tự sinh file mẫu vào dự án người dùng.

## 3. Vòng đại số và thứ tự bước

- Chu trình chỉ gồm khối đại số (không trạng thái) là **lỗi
  `PRC-E010`**, liệt kê chu trình. Không giải vòng lặp ẩn bằng lặp
  hội tụ: kết quả phụ thuộc số vòng lặp là không tất định theo nghĩa
  kỹ thuật và che lỗi mô hình.
- Vòng qua khối trạng thái (lag/DeadTime/integrator/Derivative/
  RateLimiter/Hysteresis/MassBalance/StateMachine) hợp lệ: khối
  trạng thái phá vòng. Ngữ nghĩa bước 3 pha (đại số với đầu ra trạng
  thái bước trước → cập nhật trạng thái → đại số lại) nghĩa là đường
  phản hồi đại số vào khối trạng thái trễ một bước — khai rõ khi giải
  thích đáp ứng, chọn `stepMs` đủ nhỏ so hằng số thời gian nhanh nhất
  (kinh nghiệm: dt ≤ tau/10 cho lag cần chính xác; DeadTime lượng tử
  hóa `max(1, round(delay/dt))` bước).
- Rời rạc hóa: lag bậc một dùng công thức chính xác
  `1-exp(-dt/tau)` (không Euler thô); bậc hai RK4; tích phân Euler
  thuận có kẹp. Đổi phương pháp rời rạc hóa = đổi timeline golden.
- Trạng thái mọi khối JSON-serializable, snapshot/restore giữa chừng
  cho chuỗi trùng khớp không snapshot. Step-test mỗi lượt dựng engine
  mới: không rò trạng thái integrator/noise/buffer giữa các lượt.

## 4. Đơn vị

- `outputs[].unit` bắt buộc (`PRC-E011` khi thiếu/lệch). Đơn vị là
  chuỗi khớp chặt, engine **không đổi đơn vị lặng** (mbar ≠ bar,
  t/h ≠ kg/s): muốn đổi, dùng Gain với hệ số khai rõ và đổi khai báo
  đơn vị ở đầu ra.
- Đơn vị suy được (khối giữ đơn vị, Sum/Mixer/Switch hai phía,
  TemperatureMix, HeatExchanger) kiểm tự động; đơn vị không suy được
  (Product/PowerLaw/Integrator/Derivative/Lookup1D/Expr — hệ số mang
  đơn vị) do kỹ sư khai ở khối/output và chịu trách nhiệm: ghi nguồn
  tham số (datasheet/hiệu chỉnh) trong comment/README mô hình.
- `-` là không thứ nguyên, chỉ khớp `-`. Tỉ lệ % khai `%`, không trộn
  với phân số 0..1 cùng một cổng. MassBalance: dòng t/h, khối lượng
  t, dt đổi s→h trong engine — cấp dòng kg/s vào cổng t/h là sai mô
  hình mà engine không tự biết; đơn vị khai ở `inputs[]` là hàng rào.
- Đầu vào `@EQ.obs` không biết đơn vị tĩnh: đối chiếu đơn vị
  observable thiết bị bằng mắt/review; đừng khẳng định đã kiểm.

## 5. Tất định, seed và nhiễu

- `SeededNoise` seed theo hash(seed, blockId): cùng seed + cùng đồ
  thị ⇒ cùng chuỗi; đổi tên khối là đổi chuỗi nhiễu (khai rõ); thêm
  khối nhiễu khác không đổi chuỗi của khối cũ.
- Nhiễu là mô hình, không phải đo thật: `std` phải có nguồn (độ lệch
  cảm biến/historian) và ghi trong mô hình; không dùng nhiễu để che
  mô hình thiếu động học. Golden chứa nhiễu phải ghim seed.
- Không `Math.random`, không thời gian thật, không thứ tự duyệt
  Map/Set phụ thuộc hash: topo tie-break theo thứ tự khai báo, sắp
  xếp tất định mọi danh sách xuất ra.

## 6. Equipment Model DSL và golden

- DSL khai `roles/params/state/observables/faults/presets` + `step`
  (transitions một-chuyển/bước, set đồng thời; equations tuần tự, có
  `when`). Biến biểu thức đóng: params/state/role vào/`fault_<id>`/
  `faultSince_<id>`/`faultClearedAt_<id>`/`simTimeMs`/`dtMs`. Tên lạ
  là lỗi compile, không mặc định 0.
- **Mỗi model DSL trong pack bắt buộc kèm golden timeline**; validator
  chạy golden khi cài/bật/nâng cấp pack, fail là chặn
  (`PRC-E007/E009`). Golden tính tay hoặc đối chiếu model code/hiện
  trường đã biết — không sinh golden từ chính implementation rồi coi
  là bằng chứng (đó là chụp ảnh, không phải kiểm chứng; nếu buộc phải
  chụp để khóa hồi quy, ghi rõ provenance trong pack).
- Golden kèm hash canonical model+golden: sửa tay expect/model mà
  không cập nhật hash bị phát hiện. Sửa đồng bộ cả hash + SHA256SUMS
  + lock vẫn qua được khi chưa PKI (giới hạn OQ-662) — golden chứng
  minh nhất quán nội bộ, không chứng minh nguồn gốc hay đúng hiện
  trường.
- DSL mẫu đối chiếu model code bằng timeline từng bước; phần chưa phủ
  (fault/preset/params đặc biệt) ghi rõ trong README pack + OQ. Chưa
  thay model plant trong sim cho tới khi có quyết định riêng + test
  đồng bộ đầy đủ.
- Trainee không thấy golden expect/đáp án nội bộ; witness chỉ
  pass/fail. Golden là đáp án kiểm chứng, không phải tài liệu vận hành.

## 7. Model Studio, shadow và historian (P6.5.3)

- **Canvas:** catalog + đơn vị đầu ra do server cấp từ một nguồn
  `BLOCK_SPECS`; UI không import process engine/Node/server
  (guardrail Electron). Kéo/thả và bấm palette đều thêm khối; nối
  cổng lệch đơn vị biết chắc bị từ chối ngay, chưa biết đơn vị thì
  cho nối tạm nhưng lưu phải qua compile server. Engineer sửa/lưu,
  instructor/witness chỉ đọc, trainee 403 và không thấy màn.
- **Shadow:** chỉ chạy khi có `shadow` và `enabled !== false`;
  binding input/link đích sai loại/không tồn tại/lệch đơn vị là
  `PRC-E012`. Shadow là component transient pha gateways, engine
  riêng, `snapshot()` không chứa trạng thái shadow, trần bắt kịp +
  trần công việc/bước và đếm `droppedSteps`. NaN/thiếu giá trị/
  overflow/lỗi engine → cô lập dính `PRC-W004` tới khi etag đồ thị
  đổi hoặc reset/restore; sim chính vẫn chạy, không chậm theo lỗi
  shadow. Không truyền bất kỳ hàm ghi nào vào shadow — chỉ hàm đọc
  tag/observable; link chỉ là gợi ý đã scale/offset.
- **Historian:** CSV là dữ liệu không tin cậy — trần byte/hàng/cột/
  ô, parser RFC4180, thời gian tăng nghiêm ngặt (ISO bắt buộc offset
  hoặc Z), cột đã map phải số hữu hạn strict, mapping trùng cột/đích
  hoặc lệch đơn vị là `PRC-E013`, thiếu input mapping là lỗi chứ
  không mặc định 0. Replay bằng engine thật; chỉ số RMSE/MAE/max
  lệch + thời điểm/bias/n; báo cáo HTML tự chứa không script/nguồn
  ngoài, escape đầy đủ, CSV xuất chống formula injection (số âm đã
  format không bị tiền tố). Duyệt tay của engineer chỉ ghi audit —
  không tự `modelApproved`, không tự sửa params; fixture tổng hợp
  không chứng minh đúng hiện trường khi X-010 chưa có.

## 8. Giới hạn FAT/modelApproved

- Chưa `modelApproved` (kỹ sư quá trình duyệt mô hình + dải điều kiện
  hiệu chỉnh) thì kết quả process/step-test/golden **không** là bằng
  chứng FAT và **không** dùng cho huấn luyện chính thức (official).
  UI banner + diagnostic `PRC-W001` trên mọi lượt chạy; docs/Help ghi
  cùng giới hạn. Practice/tham khảo thì ghi rõ nhãn đó.
- Tham số mẫu (k_bed, tau, effectiveness…) là số minh họa chưa hiệu
  chỉnh hiện trường: không khẳng định áp suất/nhiệt độ/lưu lượng thật.
  Hiệu chỉnh (P6.5.4) phải kèm dữ liệu historian, chỉ số khớp
  (RMSE/MAE), dải điều kiện đã hiệu chỉnh và người duyệt.
- Mô hình đơn giản khai giả thiết ngay trong ngữ nghĩa khối
  (HeatExchanger suất nhiệt bằng nhau, PowerLaw `bed` là hệ số cản
  không thứ nguyên, TemperatureMix tổng dòng 0 lấy trung bình) —
  dùng ngoài giả thiết là trách nhiệm kỹ sư, engine không tự cảnh báo
  được mọi lạm dụng.

## 9. Lỗi hay gặp

| Lỗi | Hậu quả | Chống |
|---|---|---|
| Vòng đại số "chạy tạm bằng lặp" | Kết quả phụ thuộc vòng lặp, che lỗi mô hình | `PRC-E010` + chèn khối trạng thái có ý nghĩa vật lý |
| dt lớn hơn tau/delay | Đáp ứng sai lượng tử, DeadTime lệch bước | dt ≤ tau/10; khai lượng tử hóa DeadTime |
| Trộn đơn vị mbar/bar, t/h/kg/s | Sai hệ số 1000 lặng | `PRC-E011`; Gain giữ nguyên đơn vị — đổi bằng Expr/Product/Lookup1D hệ số + khai unit đích ở khối đó |
| Golden sinh từ implementation | Tự chứng minh chính mình | Tính tay/đối chiếu code/hiện trường, ghi provenance |
| Sửa expect cho xanh | Mất bằng chứng | Hash golden + cấm sửa kỳ vọng không lý do (AGENTS.md) |
| Nhiễu không seed/không nguồn std | Không tái lập, che thiếu động học | Seed theo (seed, blockId), std có nguồn ghi mô hình |
| Tưởng links đã ghi vào plant | FAT trên giá trị không tồn tại | Shadow chỉ gợi ý read-only; banner chưa modelApproved; test tag thật không đổi |
| Shadow NaN/đồ thị nặng làm chậm sim | Sim chính treo vì mô hình phụ | Cô lập `PRC-W004`, trần bắt kịp/công việc, đếm droppedSteps |
| CSV historian chứa công thức/HTML | Injection khi mở báo cáo/bảng tính | Escape HTML/JSON, chống formula injection CSV, trần parser `PRC-E013` |
| Duyệt historian = modelApproved | FAT trên mô hình chưa hiệu chỉnh thật | Duyệt tay chỉ audit; cổng modelApproved riêng OQ-672 |
| Pack DSL thiếu golden vẫn cài được | Model không kiểm chứng vào dự án | Validator chặn cài/bật `PRC-E009` |
| Alias YAML bomb trong pack | DoS parser | Chặn alias/anchor/tag/trần kích thước ở parser |

## 10. Checklist tự kiểm

- [ ] Khối dùng có trong catalog, ngữ nghĩa đúng docs/plans/P6.5.2.md/mục 3.2?
- [ ] Vòng nào qua khối trạng thái, vòng nào bị `PRC-E010` — có test cả hai?
- [ ] Đơn vị mọi output khai + khớp suy được; đổi đơn vị bằng Expr/Product/Lookup1D hệ số tường minh + khai unit đích (Gain giữ nguyên đơn vị)?
- [ ] Cùng seed/đầu vào chạy hai lượt + snapshot/restore trùng khớp từng mẫu?
- [ ] NaN/Infinity/overflow/trần DoS/YAML độc đều diagnostic có mã + test?
- [ ] Golden tính tay/đối chiếu độc lập, hash khớp, sửa tay bị phát hiện?
- [ ] Cài/bật pack chứa DSL fail golden bị chặn thật qua API/CLI, không chỉ unit?
- [ ] UI/docs ghi chưa modelApproved, không FAT/training official, shadow/links không ghi ngược?
- [ ] Canvas nối lệch đơn vị bị từ chối, lưu etag qua validate server, trainee 403?
- [ ] Shadow lỗi/NaN/DoS cô lập `PRC-W004`, snapshot không chứa shadow, droppedSteps đếm đúng?
- [ ] Historian mapping/thời gian/đơn vị/trần/injection `PRC-E013`, RMSE tính tay khớp, duyệt tay không modelApproved?
- [ ] Trainee không thấy golden/route process; witness không thấy expect?
- [ ] Baseline hash 3 dự án mẫu không đổi; vắng process.yaml hành vi cũ?
