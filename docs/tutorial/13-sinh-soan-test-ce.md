# Chương 13 — Sinh và soạn test từ C&E: thư viện, wizard, builder, chạy và đọc coverage

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đi nhanh 1 buổi + Đầy đủ · Thời gian: 75–90 phút · Tiên
> quyết: chương 12 đạt checkpoint (20 cause · 9 effect · 70 cell ·
> 70 BOUND), bản sao học tập `vcs-workspace/crusher-sequence` theo
> chương 2, server đang phục vụ bản sao đó, Problems
> `0 error · 30 warning` · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng giao diện thật + CLI trên bản sao. Ảnh chụp: theme
> Sáng, tiếng Việt, khung 1440×900, Chromium headless (swiftshader)
> từ server thật phục vụ bản sao crusher-sequence, chụp 2026-12-25;
> chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn sinh được test từ ba nguồn — template thư viện kịch bản,
sequence nhóm và ma trận C&E — bằng wizard **Sinh test tự động** và
CLI song song, đọc preview trước khi ghi, và hiểu vì sao preview mặc
định của crusher **không sạch**: 8 template UNBOUND, 7 ca GS UNBOUND
và lỗi tham số analog. Bạn soạn một test tay trong **Scenario
builder**, chạy một test C&E, test tay và toàn bộ suite
**114 test PASS · C&E 70/70 ô PASS**, rồi đọc runs, so sánh hai run
và coverage dự kiến/chứng minh mà không trộn hai khái niệm. Chương
này chưa khóa baseline, chưa chạy equivalence/mutation — đó là
chương 14; chưa chuẩn bị FAT — chương 16.

Mọi thao tác ghi trong chương này làm trên **bản sao**
`vcs-workspace/crusher-sequence`, không ghi vào `examples/` gốc.
Lệnh CLI trong chương viết đường bản sao đó; route giao diện dùng id
`crusher-sequence`. Test chạy trên SoftPlc + plant model nội bộ:
PASS ở đây chứng minh logic mô phỏng khớp kỳ vọng đã khai, **không**
chứng minh PLC thật, wiring thật hay thiết bị thật sẽ hành xử giống
vậy.

## Khái niệm trong 5 phút

Chương này nằm ở chặng **kiểm chứng** của workflow: dữ liệu
(chương 3/12) → mô hình → controller → chạy/quan sát → **kiểm chứng
(chương 13–14)** → FAT/gói (chương 16–18). Ba nguồn sinh test và
một đường soạn tay:

| Nguồn | Sinh từ | File đích | Trạng thái crusher mẫu |
|---|---|---|---|
| Template thư viện | Mẫu kịch bản theo model thiết bị, expand cho từng thiết bị | `tests/generated/scenario/<EQ>.test.yaml` | 33 mẫu core, 3 mẫu chưa khả dụng |
| Sequence nhóm | `sequences/crusher.yaml`, 7 ca GS-01…GS-07 | `tests/generated/sequence/…` khi bind được | **GS UNBOUND** — chưa có lệnh start/stop nhóm PLC thật |
| Ma trận C&E | 70 ô + `tests/bindings.yaml` (chương 12) | `tests/generated/ce.test.yaml` | 26 test, 0 unbound, đã có sẵn và khớp tái sinh |
| Soạn tay (builder) | Timeline/YAML hai chiều, draft cô lập | Chỉ `tests/manual/**` | File sinh tự động chỉ đọc; muốn sửa thì copy sang manual |

Bốn khái niệm phải phân biệt trước khi bấm bất cứ nút sinh nào:

- **Preview không ghi.** Wizard và `vcs verify generate` mặc định
  chỉ xem trước: file nào `new`/`adoptable`/`superseded`/`orphan`,
  test nào trùng chữ ký bị dedupe bỏ qua, mục nào UNBOUND kèm lý do.
  Ghi đè/xóa chỉ xảy ra khi bạn tick đúng file và xác nhận; mặc định
  không xóa. File `tests/generated/**` không sửa tay — sửa tay sẽ bị
  manifest phát hiện là hand-edit ở lần `--check` sau.
- **UNBOUND là kết quả tường minh, không phải PASS lặng.** Ô/ca
  không bind được cách kích thích/quan sát thì ghi lý do
  (`SEQ-W001`, `VF-E004`…) và không sinh test giả. Crusher có hai
  nhóm UNBOUND cố ý: sequence GS thiếu bindings nhóm, và template
  van/băng-tải-kẹt không có thiết bị áp dụng trong dự án này.
- **Draft builder không phải bằng chứng.** **Chạy nháp cô lập**
  chạy cô lập để xem timeline; nó không ghi RunStore, không tính
  coverage, không vào FAT. Bằng chứng chỉ sinh khi test đã lưu
  chính thức được chạy qua suite/gate và persist thành run.
- **Coverage có hai lớp.** *Dự kiến* = phân tích tĩnh định nghĩa
  test (có test nào nhắm tới mục đó không). *Chứng minh* = chỉ PASS
  thật khớp hash định nghĩa hiện tại. Test sửa sau khi chạy thì
  bằng chứng cũ thành stale và không còn phủ. Độ phủ cao cũng không
  bảo đảm test mạnh — chương 14 đo thêm bằng mutation.

Giới hạn bằng chứng nói ngay: suite 114 PASS của crusher gồm
26 test C&E + 87 test motor sinh sẵn + 1 test tay demo. Nó không phủ
sequence nhóm (GS UNBOUND), không phủ alarm/PID/comms (template
chưa khả dụng: alarm engine đã có nhưng sinh test từ alarm chưa nối,
comms cần rig/gateway, PID mở ở P6.5.5), và không thay thế test
trên PLCSIM/PLC thật. Vòng PID dùng PID_Compact nội bộ phát cảnh báo
`PID-W001` — không phải bằng chứng FAT của hãng (chương 0/6).

Điều hướng nhóm **Kiểm chứng & nghiệm thu**: menu trái **Kiểm
chứng** mở **Dashboard kiểm chứng**; các màn con mở bằng command
palette **Ctrl+K** gõ tên màn (vd `kich ban` → **Thư viện kịch
bản**) hoặc gõ thẳng route trong chương. Nút **Trợ giúp** trên thanh
trên mở Help theo ngữ cảnh của màn đang xem.

## Làm theo từng bước

1. Mở **Dashboard kiểm chứng** (menu **Kiểm chứng**, route
   `/p/crusher-sequence/verify/dashboard`). Trên bản sao chưa chạy
   test lần nào, thẻ **Cổng hồi quy** chưa có verdict của run thật,
   **Baseline hiện hành** ghi `Chưa có baseline hiện hành`,
   **Coverage chứng minh** toàn 0% trừ các loại noData. Đừng bấm
   **Run gate** vội — bạn sẽ chạy suite có chủ đích ở bước 11 rồi
   mới quay lại đây đọc verdict. Ghi lại trạng thái ban đầu này để
   đối chiếu sau khi chạy.

2. Mở **Thư viện kịch bản** (Ctrl+K gõ `kich ban`, route
   `/p/crusher-sequence/verify/library`). Đọc phụ đề: pack
   core-scenarios + mẫu dự án `scenarios/*.yaml`; mẫu chưa khả dụng
   hiện phase mở, không sinh test giả. Bảng có **33 mẫu core**: lọc
   **Nguồn** = `core`, để ý ba dòng **Chưa khả dụng** —
   `core.alarm.trigger_ack` và `core.comms.smoke` ghi "sau M6 (chưa
   xếp phase)" kèm lý do (alarm engine đã giao ở P6.4.1/P6.4.2 nhưng
   sinh test từ `alarms.yaml` chưa nối; comms thật cần rig/gateway),
   `core.pid.step_response` mở ở P6.5.5 — và cột **Áp dụng
   được**: `core.motor.start_stop` áp dụng 7 thiết bị,
   `core.conveyor.pull_cord` 3 thiết bị, các mẫu van 0 thiết bị.
   Cuối bảng là các set truy vấn tag: smoke 6 mẫu khớp,
   regression 28, fat 32, sat 14. CLI song song in cùng danh sách:

   ```sh
   pnpm vcs verify library vcs-workspace/crusher-sequence
   ```

   Dòng chốt phải khớp: `set smoke: 6 template khớp`,
   `set regression: 28 template khớp`, `set fat: 32 template khớp`,
   `set sat: 14 template khớp`, exit 0.

   ![Màn Thư viện kịch bản crusher: bộ lọc Danh mục Tag Mức Nguồn, bảng tên mẫu loại mức nguồn version/hash áp dụng được, dòng alarm chưa khả dụng (ảnh chụp trước P6.7.2, nhãn phase trong ảnh còn ghi P6.4.2), Problems 0 error 30 warning](assets/ch13/verify-library.png)

   *Hình 13.1 — (2) Thư viện kịch bản: bộ lọc Danh mục/Tag/Mức/
   Nguồn ở trên, cột Áp dụng được cho biết mẫu expand được cho bao
   nhiêu thiết bị của dự án này; mẫu chưa khả dụng ghi phase mở
   ngay trên dòng, không ẩn đi.*

3. Xem trước expand một mẫu cho một thiết bị, chưa ghi file nào.
   Trong thư viện bấm tên mẫu **Motor khởi động/dừng
   (core.motor.start_stop)**, ở **Chi tiết mẫu** chọn thiết bị
   `BC01` rồi bấm **Xem trước**. Mục **Test sẽ sinh** hiện một test
   `BC01_start_stop`: setup đóng permissive, pulse `START_BC03` →
   chờ `BC03.runFb`, pulse `START_BC02` → chờ, pulse `START_BC01`,
   kỳ vọng `BC01.runFb == true`, pulse `STOP_BC01` 200 ms, kỳ vọng
   `runCmd == false` trong 2000 ms và `runFb == false` trong
   1300 ms. Chú ý chuỗi tiền điều kiện BC03 → BC02 được template tự
   suy từ topology/bindings — đó là lý do test motor của băng tải
   giữa dây chuyền không đứng một mình. CLI tương đương:

   ```sh
   pnpm vcs verify preview vcs-workspace/crusher-sequence core.motor.start_stop --equipment BC01
   ```

   Output là YAML DSL bắt đầu bằng
   `# GENERATED by vcs verify preview — DO NOT EDIT`, suite
   `scenario-BC01`, một test `BC01_start_stop`, exit 0. Preview
   không ghi file; đóng chi tiết mẫu, chưa sao chép gì ở bước này.

4. Sao chép mẫu vào dự án để tùy biến — làm trên bản sao và hiểu
   hệ quả trước khi bấm. Trong chi tiết mẫu, ô **Id đích (để trống =
   mặc định project.\*)** để trống, bấm **Sao chép vào dự án**; hoặc
   CLI:

   ```sh
   pnpm vcs verify copy vcs-workspace/crusher-sequence core.motor.start_stop
   ```

   Phải thấy `Đã sao chép core.motor.start_stop →
   scenarios/project.motor.start_stop.yaml (id
   project.motor.start_stop, …)`, exit 0. Chạy lại
   `pnpm vcs verify library vcs-workspace/crusher-sequence`: thư
   viện nay có thêm dòng `project.motor.start_stop … [project] áp
   dụng 7 thiết bị` và mỗi set tăng 1 (smoke 7, regression 29,
   fat 33, sat 15). **Cảnh báo tại commit đóng băng:** ngay sau khi
   copy, dock Problems xuất hiện **2 error `REF-E001`** trỏ vào
   `scenarios/project.motor.start_stop.yaml` dòng 35/41, nói
   equipment `${eq}` không tồn tại. Đây là dương tính giả đã kiểm
   chứng: bộ quét tham chiếu đọc placeholder `${eq}` của template
   như tên thiết bị thật. Không sửa `${eq}` thành tên máy (sẽ phá
   tính tham số hóa của mẫu), không khai equipment giả. Ghi nhận
   hai error này là lỗi đã biết của bản đóng băng; muốn Problems về
   đúng `0 error · 30 warning` thì xóa/thu hồi file
   `scenarios/project.motor.start_stop.yaml` khỏi bản sao sau khi
   học xong bước này. Mọi error khác ngoài hai dòng REF-E001 này
   vẫn phải dừng xử lý như thường.

5. Mở **Sequence nhóm** (Ctrl+K gõ `sequence`, route
   `/p/crusher-sequence/verify/sequences`). Dòng duy nhất ghi
   `crusher — chưa bindings nhóm (GS UNBOUND)`; **Sơ đồ dòng vật
   liệu** hiện AF01 → CR01 → BC01 → BC02 → BC03 → BIN01 kèm thứ tự
   start/stop từng máy; form **Định nghĩa sequence — crusher** hiện
   nhóm `FN01, OP01, BC03, BC02, BC01, CR01, AF01` và
   `materialPath` — chỉ đọc, không bấm **Lưu sequence**/**Xóa
   sequence** trong bài này. Bấm **Preview GS-01…07**: **Ma trận
   GS** hiện cả 7 ca UNBOUND với mã `SEQ-W001` và lý do thiếu
   `bindings groups.crusher` trong `tests/bindings.yaml` (lệnh PLC
   thật của nhóm); GS-05 thiếu thêm block/restore cho permissive
   `estop_ok`, GS-06 thiếu estopRestore/reset, GS-07 thiếu
   faultExpr. Đây là trạng thái đúng của crusher mẫu: generator
   không suy lệnh nhóm từ lệnh từng máy. CLI song song:

   ```sh
   pnpm vcs verify sequences list vcs-workspace/crusher-sequence
   pnpm vcs verify sequences validate vcs-workspace/crusher-sequence crusher
   pnpm vcs verify sequences preview vcs-workspace/crusher-sequence crusher
   ```

   `list` in một dòng sequence kèm `bindings chưa (GS UNBOUND)`,
   exit 0. `validate` in `Sequence crusher hợp lệ (không diagnostic
   SEQ-*)`, exit 0 — định nghĩa hợp lệ không có nghĩa là bind được.
   `preview` in 7 dòng `GS-01 UNBOUND SEQ-W001: …` tới `GS-07`,
   exit **2**. Exit 2 ở đây là tín hiệu "có ca UNBOUND", không phải
   lệnh hỏng; đừng "sửa" bằng cách khai bindings nhóm giả.

   ![Màn Sequence nhóm crusher: dòng crusher chưa bindings nhóm GS UNBOUND, sơ đồ dòng vật liệu AF01 CR01 BC01 BC02 BC03 BIN01, form định nghĩa sequence với nhóm và materialPath](assets/ch13/verify-sequences.png)

   *Hình 13.2 — (5) Sequence nhóm: nhãn GS UNBOUND ngay trên dòng
   sequence, sơ đồ dòng vật liệu và form định nghĩa chỉ để đọc
   trong bài này; preview GS-01…07 nằm dưới form.*

6. Mở wizard **Sinh test tự động** (Ctrl+K gõ `sinh test`, route
   `/p/crusher-sequence/verify/generate`). Bốn bước của wizard:
   **1 · Nguồn & phạm vi**, **2 · Mẫu & tham số**, **3 · Xem
   trước**, **4 · Sinh**. Ở bước 1, ba nguồn khả dụng đã tick:
   **Template kịch bản**, **Sequence nhóm (GS-01…07)**, **Ma trận
   C&E** kèm dòng `Ma trận C&E: tests/ce-matrix.normalized.yaml ·
   70 ô có ký hiệu`; ba nguồn **Báo động (alarm)**, **Vòng PID**,
   **Truyền thông (comms)** ghi **Chưa khả dụng** kèm phase mở và
   không tick được. Để nguyên phạm vi mặc định, bấm **Tiếp** qua
   bước 2 (không chọn mẫu/thiết bị = mọi mẫu khả dụng/mọi thiết bị
   áp dụng), tới bước 3 **Xem trước** và đọc kỹ trước khi nghĩ tới
   nút **Sinh test**:

   - `tests/generated/ce.test.yaml` là **adoptable** (26 test —
     file legacy khớp tái sinh, nhận nuôi vào manifest, không ghi
     lại);
   - 7 file `tests/generated/motor/<EQ>.test.yaml` là
     **superseded** (đã có bản scenario tương đương — tick xóa để
     tránh trùng id xuyên file, mặc định giữ);
   - 13 file `tests/generated/scenario/<EQ>.test.yaml` là **new**,
     tổng **106 test** (AF01 14, BC01 16, BC02 16, BC03 14,
     BIN01 2, CR01 16, CT01 1, FN01 10, LSH01 2, LSHH01 2, OP01 10,
     PS01 2, TT01 1);
   - mục **UNBOUND** gồm 8 template `VF-E004` không thiết bị áp
     dụng (belt_blocked + 7 mẫu van/van điều khiển) và 7 ca GS
     `SEQ-W001`;
   - **Coverage dự kiến** equipmentFault tăng `26 → 30/54`;
   - chẩn đoán **error `VF-E003`** cho tham số bắt buộc
     `sourceValue` của mẫu analog high/low/out_of_range (mỗi mẫu
     2 thiết bị) và `diTag` của `core.io.di_do_check` — preview mặc
     định vì vậy kết thúc exit 2 ở CLI.

   **Không bấm Sinh test với phạm vi mặc định trong bài này.** Sinh
   106 test scenario chồng lên 87 test motor legacy chưa tick xóa
   sẽ tạo trùng id xuyên file, và lỗi VF-E003 cho thấy mẫu analog
   cần tham số người kỹ sư cấp. Bài học của bước này là đọc
   preview; sinh thật có phạm vi hẹp ở bước 7. CLI preview mặc định
   in đúng các dòng trên:

   ```sh
   pnpm vcs verify generate vcs-workspace/crusher-sequence
   ```

   Lệnh không `--apply` nên không ghi file; dòng cuối là `token …`
   của preview (không chia sẻ token này ra ngoài phiên làm việc),
   exit 2 vì có error VF-E003. Kiểm drift manifest hiện tại bằng:

   ```sh
   pnpm vcs verify generate vcs-workspace/crusher-sequence --check
   ```

   Trên bản sao sạch, `--check` liệt kê 8 file generated legacy
   (ce + 7 motor) là **adoptable** kèm cảnh báo `VF-W004`, exit 2 —
   nghĩa là chưa có manifest nhận nuôi chúng, không phải file đã bị
   sửa tay. Phân biệt adoptable (khớp tái sinh) với stale/hand-edit/
   orphan (lệch thật) trước khi tick bất cứ ô ghi đè/xóa nào.

   ![Màn Sinh test tự động bước 1 Nguồn và phạm vi: ba nguồn Template kịch bản Sequence nhóm Ma trận C&E đã tick, ba nguồn alarm PID comms chưa khả dụng kèm phase, dòng ma trận 70 ô có ký hiệu](assets/ch13/verify-generate.png)

   *Hình 13.3 — (6) Wizard Sinh test tự động bước 1: nguồn khả
   dụng tick được, nguồn chưa khả dụng ghi phase mở; preview ở
   bước 3 mới là nơi quyết định ghi hay không.*

7. Sinh hẹp một mẫu một thiết bị để thấy dedupe hoạt động. CLI:

   ```sh
   pnpm vcs verify generate vcs-workspace/crusher-sequence --templates core.motor.start_stop --equipment BC01 --sequences none --no-ce
   ```

   Preview ghi `new tests/generated/scenario/BC01.test.yaml (0
   test — mọi test ứng viên trùng chữ ký sẵn có (skipExact) —
   không ghi file)`, exit 0: test `BC01_start_stop` ứng viên trùng
   chữ ký với test motor legacy đã có nên dedupe bỏ qua, không sinh
   bản trùng. Các file generated ngoài phạm vi hẹp này hiện là
   **orphan** trong preview — orphan ở đây chỉ nghĩa "không thuộc
   phạm vi/manifest của lần sinh này", không tự nó là lệnh xóa.
   Nếu chạy thêm `--apply --yes` mà không tick xóa orphan, lệnh ghi
   manifest rỗng `tests/generated/manifest.yaml`
   (`entries: []`), in `skipped (chưa tick)` cho từng orphan và exit
   2; sau đó `--check` sẽ báo 8 file orphan thay vì adoptable. Vì
   vậy trong bài học này **chỉ preview, không apply**: muốn sinh
   thật vào dự án của mình, hãy quyết định tường minh số phận file
   legacy (nhận nuôi vào manifest hoặc tick xóa superseded) trong
   một lần sinh trọn phạm vi, có review preview như một diff.

8. Sinh lại test C&E và test motor bằng hai lệnh chuyên dụng, kiểm
   chúng khớp file đã có. Trên bản sao:

   ```sh
   pnpm vcs ce generate vcs-workspace/crusher-sequence
   ```

   Phải in `ce generate: 26 test · 0 unbound →
   tests/generated/ce.test.yaml`, exit 0, và file không đổi so với
   trước khi chạy (26 test = 20 cause + 6 test inhibit/control của
   CE-008/CE-019; 70 ô được phủ bởi kỳ vọng trong các test này,
   không phải 70 file). Lệnh motor chạy trong thư mục dự án:

   ```sh
   cd vcs-workspace/crusher-sequence
   ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test gen motor BC01
   cd ../..
   ```

   Phải in `test gen motor: BC01 — 14 test · 0 mẫu unbound →
   tests/generated/motor/BC01.test.yaml`, exit 0, file không đổi.
   Hai lệnh này là `vcs ce generate` và `vcs test gen` — đường sinh
   legacy chuyên dụng; wizard bước 6 là đường hợp nhất có
   manifest/dedupe. Đừng sửa tay file đích của cả hai đường; muốn
   đổi kỳ vọng thì đổi nguồn (ma trận/bindings/template) rồi sinh
   lại. Trên Windows, gọi `..\..\node_modules\.bin\tsx.cmd` thay
   cho đường `.bin/tsx`. Đường kit offline không có mã nguồn thì
   chạy test qua giao diện (bước 10–11), CLI `vcs test`/`vcs test
   gen` cần đường mã nguồn vì chúng lấy thư mục làm việc hiện tại
   làm thư mục dự án.

9. Soạn test tay bằng builder và fixture mẫu. Mở **Scenario
   builder** (Ctrl+K gõ `builder`, route
   `/p/crusher-sequence/verify/builder`). Nhãn màn này đã dịch
   tiếng Việt ở P6.7.2 (**Tạo test thủ công**, **Timeline**,
   **YAML**, **Chạy & xem**, **Tham số hóa**; tên riêng Scenario
   builder/Timeline/YAML giữ nguyên). Danh sách liệt kê mọi test
   hiện có kèm **Nguồn** (Generated/Thủ công/…) và **Tệp**; test
   generated ghi **Chỉ đọc**. Bấm **Mở** ở dòng `CE-005` (route chi tiết
   `/p/crusher-sequence/verify/builder/CE-005?path=tests%2Fgenerated%2Fce.test.yaml`):
   tiêu đề **Scenario builder: CE-005**, dòng nguồn ghi test sinh tự
   động không sửa tay, bốn tab **Timeline/YAML/Chạy & xem/
   Tham số hóa**, nút **Chép sang thủ công**. Chỉ đọc timeline/YAML
   của CE-005, không copy, không sửa; quay lại bằng **← Danh sách test**.

   Test tay của bài này lấy từ fixture synthetic
   `training-data/ch13/tutorial-fn01.test.yaml` (trong repo:
   `docs/tutorial/training-data/ch13/tutorial-fn01.test.yaml`).
   Chép file đó vào bản sao thành
   `tests/manual/tutorial-fn01.test.yaml` (tạo thư mục
   `tests/manual/` nếu chưa có), mở lại builder: dòng
   `TUT-FN01-START-STOP` xuất hiện với Source Manual. Mở chi tiết,
   đọc timeline: setup đóng `ESTOP_OK` + `STOP_FN01`, pulse
   `START_FN01` 200 ms, chờ `$FN01.runFb == true`, kỳ vọng
   `runCmd == true`, pulse `STOP_FN01`, kỳ vọng `runCmd == false`.
   Ở tab **Chạy & xem** bấm **Chạy nháp cô lập** để xem nháp chạy
   cô lập — nhớ dòng cảnh báo của màn: draft không phải bằng chứng,
   không ghi test-runs/coverage/FAT. Validate chính thức bằng CLI:

   ```sh
   pnpm vcs verify builder validate vcs-workspace/crusher-sequence tests/manual/tutorial-fn01.test.yaml
   pnpm vcs verify builder validate vcs-workspace/crusher-sequence tests/demo-manual.test.yaml
   ```

   Hai lệnh đều in `<file>: hợp lệ (<test id>)`, exit 0 — lần lượt
   `TUT-FN01-START-STOP` và `DEMO-STARTUP-ORDER`. Validate sạch chỉ
   nói DSL/tag/role resolve được; test có PASS hay không là bước 10.

   ![Màn Scenario builder: form tạo test thủ công với đường dẫn file và Test id, bảng Id Tiêu đề Nguồn Tệp liệt kê test C&E generated chỉ đọc](assets/ch13/verify-builder.png)

   *Hình 13.4 — (9) Scenario builder: tạo test tay chỉ ghi
   tests/manual, test generated trong danh sách ghi Chỉ đọc;
   ảnh chụp trước P6.7.2 nên nhãn trong ảnh còn tiếng Anh, nhãn
   hiện hành theo bước 9.*

10. Chạy chọn lọc trước khi chạy toàn bộ. Mở **Test kiểm chứng**
    (route `/p/crusher-sequence/verify/tests`): mỗi dòng là kết quả
    gần nhất của một test + badge flaky từ RunStore; bản sao chưa
    chạy thì chưa có kết quả. Màn legacy **Test Center** (route
    `/p/crusher-sequence/verify/test-center`, tab **Test** trong
    khung legacy) cho chạy theo file/grep/tag/seed và **Dừng sau
    lỗi đầu (fail-fast)** — dùng được để chạy nhanh một file, nhưng
    tuyến chính chương này chạy bằng CLI để có số đo tất định và
    run persist rõ ràng. Trong thư mục bản sao:

    ```sh
    cd vcs-workspace/crusher-sequence
    ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test --grep CE-005
    ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test --grep TUT-FN01
    ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test --only-manual
    cd ../..
    ```

    Đây là lệnh `vcs test` (gọi qua tsx của repo vì `vcs test` lấy
    thư mục làm việc hiện tại làm dự án; `pnpm --dir … vcs test` sẽ
    đổi thư mục làm việc về gốc repo và báo thiếu
    `vcs.project.yaml`). Kết quả kỳ vọng, không tính thời gian
    tường của máy bạn:

    - `--grep CE-005`: `test: 1 test — PASS 1, FAIL 0, ERROR 0,
      SKIP 0, UNBOUND 0, NOT_RUN 0 (sim 7400 ms, …)` và dòng C&E
      `70 cell — PASS 5, FAIL 0, ERROR 0, UNBOUND 0, NOT_RUN 65` —
      đúng 5 ô `T` của hàng CE-005 ở chương 12, 65 ô còn lại chưa
      chạy chứ không phải fail;
    - `--grep TUT-FN01`: `1 test — PASS 1 … (sim 1100 ms, …)`, dòng
      C&E vẫn `PASS 0 … NOT_RUN 70` vì test tay FN01 không gắn ô
      C&E nào;
    - `--only-manual`: trên bản sao đã thêm fixture chương này sẽ
      chạy cả test tay demo lẫn TUT (2 test); trên crusher nguyên
      trạng chỉ có `DEMO-STARTUP-ORDER` (1 test, sim 72100 ms).

    Mỗi lần chạy in dòng `run: run-… (RunStore)` — run đã persist,
    xem lại ở bước 12. Exit 0 khi PASS hết; FAIL cho exit 1, ERROR
    exit 2, sai tham số/không nạp được dự án exit 3.

11. Chạy toàn bộ suite và xuất báo cáo. Vẫn trong thư mục bản sao:

    ```sh
    cd vcs-workspace/crusher-sequence
    ../../node_modules/.bin/tsx ../../apps/cli/src/index.ts test --report ../../report-ch13
    cd ../..
    ```

    Trên crusher nguyên trạng (chưa thêm fixture TUT) kỳ vọng
    nguyên văn phần số: `test: 114 test — PASS 114, FAIL 0, ERROR 0,
    SKIP 0, UNBOUND 0, NOT_RUN 0 (sim 544500 ms, wall …)` và
    `C&E: 70 cell — PASS 70, FAIL 0, ERROR 0, UNBOUND 0, NOT_RUN 0`.
    Đã thêm fixture TUT ở bước 9 thì tổng là 115 test PASS và sim
    tăng thêm 1100 ms. Thư mục báo cáo có `report.html`,
    `results.json`, `results.schema.json`, `junit.xml`. Dòng
    `resultsHash: …` là hash tất định của kết quả: chạy lại cùng
    định nghĩa/cùng seed phải cho cùng hash; hash đổi mà bạn không
    đổi định nghĩa là dấu hiệu phải điều tra, không phải số để
    "cập nhật cho khớp". Lưu ý màn **Ma trận C&E** legacy (chương
    12) vẫn hiện `70 NOT_RUN` sau lần chạy CLI này — tổng hợp ô của
    màn legacy theo phiên chạy trong giao diện, không đọc RunStore;
    bằng chứng 70/70 nằm ở output `vcs test`, RunStore và coverage
    bước 13. Đừng kết luận test chưa chạy chỉ vì lưới C&E chưa đổi
    màu.

12. Đọc runs và so sánh hai run. Mở **Runs kiểm chứng** (route
    `/p/crusher-sequence/verify/runs`): bảng **Bắt đầu/Trạng thái/
    Set/Kết quả/Gate/Người chạy/Nguồn**, run mới nhất trên cùng;
    sau bước 10–11 bạn có các run `1/1 PASS` và run `114/114 PASS`
    (hoặc 115/115). Tick hai run toàn bộ (chạy suite hai lần nếu
    mới có một) rồi bấm **So sánh (2/2)** — hoặc mở thẳng **So sánh
    hai run** (route `/p/crusher-sequence/verify/compare`), chọn
    **Run A** (gốc) và **Run B**, bấm **So sánh**. Hai run cùng
    định nghĩa phải cho chênh lệch bằng 0: CLI tương đương ở chương
    14 in dạng `newFail 0 · newPass 0 · stillFail 0 · stillPass 114
    · added 0 · removed 0 · statusChanged 0`. Bấm **Mở** một run
    (route `/p/crusher-sequence/verify/runs/<run-id>`) để xem chi
    tiết từng test/kỳ vọng và tải `results.json`/`report.html`/
    `junit.xml` của riêng run đó. CLI song song:

    ```sh
    pnpm vcs verify runs list vcs-workspace/crusher-sequence
    pnpm vcs verify runs show vcs-workspace/crusher-sequence <run-id>
    ```

    `list` in mỗi run một dòng `done … pass=114/114 … source=cli`
    và dòng chốt `tổng N run`; `show` in từng test `PASS <id>
    sim=…ms wall=…ms`. Nút **Xóa** trên màn Runs xóa run tường minh
    có audit và không khôi phục được — không xóa run trong bài học;
    run là bằng chứng chỉ-thêm, xóa là quyết định quản trị chương
    21. Ô **Chạy set** trên màn này chạy một set theo id (vd
    `smoke`) — set đó chỉ có nghĩa khi dự án đã khai
    `verify/sets.yaml`, việc của chương 14.

13. Đọc coverage sau khi đã có bằng chứng. Mở **Coverage kiểm
    chứng** (Ctrl+K gõ `coverage`, route
    `/p/crusher-sequence/verify/coverage`). Sau suite toàn bộ PASS,
    số kỳ vọng trên crusher nguyên trạng:

    | Loại | Dự kiến | Chứng minh |
    |---|---|---|
    | I/O số | 7/37 (18,9%) | 13/37 (35,1%) |
    | I/O tương tự | 0/2 (0%) | 0/2 (0%) |
    | Ô C&E | 70/70 (100%) | 70/70 (100%) |
    | Lỗi thiết bị | 26/54 (48,1%) | 26/54 (48,1%) |
    | Báo động | Chưa có dữ liệu — nguồn chưa khả dụng | — |
    | Sequence GS | 0/1 (0%) | 0/1 (0%) |
    | Requirement | 0/0 | 0/0 |

    Dòng bằng chứng ghi dạng `Bằng chứng test-runs: N file · PASS
    khớp hash M · stale (hash lệch, không phủ) 0` với N/M tùy số run
    bạn đã chạy. Ba điều phải đọc đúng: (a) I/O số chứng minh
    (13) cao hơn dự kiến (7) vì PASS thật quan sát cả hai trạng
    thái false+true của nhiều tag hơn phân tích tĩnh dự đoán —
    hai lớp đo hai thứ khác nhau, không lớp nào "sai"; (b) Ô C&E
    100% cả hai lớp là điểm mạnh thật của crusher, nhưng Lỗi thiết
    bị mới 48,1% và Sequence GS 0% — đọc cả bảng, đừng chỉ đọc ô
    đẹp nhất; (c) nút **Mục chưa phủ (24)** ở I/O số mở danh sách
    mục chưa phủ kèm đường **Sinh test để phủ** — đó là danh sách
    việc, không phải lỗi. **Xuất CSV**/**Xuất XLSX** xuất đúng bảng
    này. CLI song song:

    ```sh
    pnpm vcs verify coverage vcs-workspace/crusher-sequence
    ```

    CLI in đúng cột *dự kiến* như bảng trên nhưng cột *chứng minh*
    toàn 0 và dòng `bằng chứng: 0 file · PASS khớp 0 · stale 0`,
    kể cả sau khi suite PASS — tại commit đóng băng, CLI coverage
    chỉ quét file bằng chứng `.vcs/test-runs`, không đọc RunStore
    như server/giao diện. Đây là giới hạn đã kiểm chứng của lệnh
    CLI, không phải bằng chứng của bạn biến mất: số chứng minh
    chuẩn đọc ở màn Coverage/dashboard. Ghi rõ nguồn số khi trích
    coverage vào hồ sơ.

    ![Màn Coverage kiểm chứng crusher sau suite PASS: I/O số dự kiến 7/37 chứng minh 13/37, I/O tương tự 0/2, Ô C&E 70/70 cả hai lớp, Lỗi thiết bị 26/54, nút Mục chưa phủ và Xuất CSV XLSX](assets/ch13/verify-coverage.png)

    *Hình 13.5 — (13) Coverage hai lớp dự kiến/chứng minh sau suite
    toàn bộ: Ô C&E 100% nhưng Lỗi thiết bị 48,1% và I/O tương tự
    0% — đọc cả bảng trước khi kết luận độ phủ.*

14. Quay lại **Dashboard kiểm chứng** và chạy gate mặc định. Bấm
    **Run gate**: với cấu hình mặc định của crusher (mode `warn`,
    chưa khai requiredSets), gate chạy toàn bộ suite, persist run
    mới và thẻ **Cổng hồi quy** hiện `pass mode warn`. Hiểu đúng
    mức chặt của verdict này: mode warn + requiredSets rỗng nghĩa
    là gate chưa chặn theo set/coverage nào — pass ở đây là "suite
    chạy xanh", chưa phải cổng nghiệm thu. Chương 14 sẽ khai set
    smoke + mode block để gate có răng. Thẻ **Coverage chứng minh**
    trên dashboard khớp bảng bước 13 (ioDigital 35,1%, ce 100%,
    equipmentFault 48,1%, alarm/requirement noData, sequence 0%);
    **Test flaky (0)** ghi không có test flaky trong cửa sổ 10 run.
    Thẻ **Pass-rate run gần nhất** hiện `100.0%` (passRate API đã
    là phần trăm 0–100; bản cũ nhân thừa 100 thành `10000.0%` đã
    sửa ở hotfix P6.7.5/OQ-711 — kit đóng trước hotfix còn hiện số
    lỗi đó, khi ấy đọc số đếm thật `114/114 PASS` ở màn Runs).
    Mục **Waiver
    gate** để trống trong bài này; waiver là chấp nhận rủi ro có
    lý do/hạn, học ở chương 14/16, không dùng để làm xanh gate học
    tập.

    ![Màn Dashboard kiểm chứng crusher sau Run gate: Cổng hồi quy pass mode warn, Pass-rate 100.0% (ảnh chụp trước hotfix P6.7.5 còn hiện 10000.0%), Baseline chưa có, Coverage chứng minh ioDigital 35.1% ce 100% equipmentFault 48.1%, Test flaky 0](assets/ch13/verify-dashboard.png)

    *Hình 13.6 — (14) Dashboard sau Run gate mặc định: verdict
    pass mode warn, coverage chứng minh khớp bước 13; pass-rate
    đúng là 100,0% (114/114 ở màn Runs) — ảnh chụp trước hotfix
    P6.7.5 còn hiện 10000,0%, chờ chụp lại khi đóng kit.*

## Kết quả phải thấy

- Thư viện: 33 mẫu core, 3 chưa khả dụng có phase, set
  smoke/regression/fat/sat = 6/28/32/14 mẫu khớp; sau copy mẫu
  motor thành project.* thì 34 mẫu và mỗi set +1, kèm 2 error
  REF-E001 dương tính giả đã biết.
- Sequence: định nghĩa hợp lệ nhưng GS-01…GS-07 UNBOUND
  `SEQ-W001`, preview CLI exit 2.
- Wizard preview mặc định: ce adoptable 26 test, 7 motor
  superseded, 13 file scenario new tổng 106 test, 8 UNBOUND
  `VF-E004` + 7 UNBOUND GS, error `VF-E003` tham số analog/diTag,
  coverage dự kiến equipmentFault 26 → 30/54. Chưa ghi file nào.
- Sinh hẹp start_stop/BC01: dedupe skipExact, 0 test mới, không
  ghi file scenario.
- `vcs ce generate`: 26 test · 0 unbound, file không đổi.
  `vcs test gen motor BC01`: 14 test · 0 mẫu unbound, file không
  đổi.
- Test chọn lọc: CE-005 PASS, C&E PASS 5/NOT_RUN 65; TUT-FN01
  PASS sim 1100 ms.
- Suite toàn bộ: 114/114 PASS (115/115 nếu đã thêm fixture TUT),
  C&E 70/70 ô PASS, báo cáo đủ report.html/results.json/
  results.schema.json/junit.xml.
- Coverage giao diện sau suite: bảng bước 13; CLI coverage chứng
  minh 0 do giới hạn quét file, đã ghi rõ.
- Dashboard: gate `pass mode warn`, flaky 0, pass-rate `100.0%`
  (114/114; kit trước hotfix P6.7.5 hiện lỗi 10000,0%).

## Checkpoint

- [ ] Bạn giải thích được preview wizard mặc định vì sao chưa nên
  bấm Sinh: adoptable/superseded/new/UNBOUND/VF-E003 mỗi nhóm là gì
  và tick xóa/ghi đè quyết định điều gì.
- [ ] `vcs verify sequences preview` exit 2 với 7 dòng GS UNBOUND
  SEQ-W001, và bạn nói được vì sao không khai bindings nhóm giả.
- [ ] Test tay TUT-FN01-START-STOP validate hợp lệ và PASS; bạn
  phân biệt được draft builder với run persist trong RunStore.
- [ ] Suite toàn bộ PASS 114/114 (hoặc 115/115 kèm fixture), dòng
  C&E 70/70, và bạn chỉ được run đó ở màn Runs + chi tiết run.
- [ ] Bạn đọc coverage hai lớp không trộn: nêu được một loại chứng
  minh cao hơn dự kiến (I/O số), một loại 0% có lý do (Sequence GS
  hoặc I/O tương tự), và giới hạn CLI coverage chứng minh 0.
- [ ] Bạn nêu được ba giới hạn bằng chứng của chương: GS UNBOUND,
  template alarm/PID/comms chưa khả dụng, PASS mô phỏng nội bộ
  không phải PLC thật (PID-W001 không là bằng chứng FAT hãng).

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Problems thành 2 error REF-E001 sau khi copy template | Dương tính giả: placeholder `${eq}` trong `scenarios/project.motor.start_stop.yaml` bị quét như equipment thật | Không sửa placeholder, không khai equipment giả; ghi nhận lỗi đã biết, xóa file scenarios đã copy khỏi bản sao nếu cần Problems về 0 error; error khác vẫn xử lý bình thường |
| Wizard preview có error VF-E003 đỏ | Mẫu analog/io cần tham số bắt buộc `sourceValue`/`diTag` mà phạm vi mặc định không cấp | Thu hẹp phạm vi mẫu/thiết bị hoặc cấp tham số ở bước 2 · Mẫu & tham số; đừng sinh khi preview còn error chưa hiểu |
| `--check` báo adoptable + VF-W004, exit 2 | File generated legacy chưa có manifest nhận nuôi, nhưng khớp tái sinh | Đọc phân loại từng file; adoptable khác stale/hand-edit/orphan; chỉ tick ghi đè/xóa khi đã quyết định số phận file legacy |
| Apply hẹp xong `--check` báo orphan | Đã apply phạm vi hẹp ghi manifest rỗng, file ngoài phạm vi thành orphan | Khôi phục bản sao sạch hoặc sinh trọn phạm vi có tick tường minh; bài học: preview hẹp để học dedupe, không apply |
| `vcs test` báo thiếu `vcs.project.yaml` (PRJ-E001) | Chạy lệnh ở gốc repo hoặc qua `pnpm --dir` làm đổi thư mục làm việc | `cd` vào thư mục bản sao rồi gọi tsx tương đối như bước 10; lệnh verify/ce nhận đường dự án làm tham số nên chạy từ gốc repo được |
| Ma trận C&E vẫn 70 NOT_RUN sau khi suite PASS | Màn legacy tổng hợp theo phiên giao diện, không đọc RunStore | Kiểm bằng chứng ở output `vcs test`, màn Runs và Coverage; không chạy lại chỉ để lưới đổi màu |
| CLI coverage chứng minh toàn 0 dù vừa PASS | CLI chỉ quét file `.vcs/test-runs`, không đọc RunStore tại commit đóng băng | Đọc số chứng minh ở màn Coverage/dashboard; ghi rõ nguồn số khi trích dẫn |
| Dashboard pass-rate 10000,0% | Kit đóng trước hotfix P6.7.5/OQ-711: giao diện nhân thừa 100 | Đọc số đếm PASS/tổng ở màn Runs; bản sau hotfix hiện đúng 100,0% |
| Builder toàn nhãn tiếng Anh | i18n màn builder chưa dịch tại commit đóng băng | Dùng đúng nhãn tiếng Anh trong chương; các màn verify khác đã tiếng Việt |
| Test FAIL/ERROR thật khi chạy suite | Định nghĩa bản sao đã lệch mẫu (sửa tay generated, sửa bindings/logic) hoặc lỗi thật | Mở chi tiết run đọc kỳ vọng fail đầu tiên, đối chiếu diff bản sao với mẫu gốc; không sửa kỳ vọng cho xanh, không xóa run fail |

## Vì sao bước này tồn tại

Sinh test tự động chỉ rẻ khi preview được đọc như một diff kỹ
thuật: nguồn nào sinh, file nào ghi đè, ca nào UNBOUND, tham số nào
thiếu. Bấm Sinh theo mặc định trên crusher sẽ chồng 106 test
scenario lên suite legacy và che mất hai sự thật quan trọng — GS
chưa bind được và mẫu analog chưa có tham số. Ngược lại, một suite
114 PASS kèm coverage hai lớp và run persist cho bạn bằng chứng
truy vết được: ô C&E nào đã chứng minh, loại nào còn 0%, run nào
chứa kết quả. Đó là nền để chương 14 hỏi câu khó hơn — test có đủ
mạnh không (mutation), logic mới có tương đương logic cũ không
(equivalence), và gate có đủ chặt để khóa baseline không.

## Bài tập

1. Preview hẹp mẫu `core.conveyor.pull_cord` cho thiết bị `BC02`
   bằng CLI, rồi preview cùng mẫu cho `AF01`. Mỗi lệnh cho bao
   nhiêu test, exit mấy, vì sao khác nhau?
2. Chạy `vcs test --grep CE-008` trong thư mục bản sao. Có mấy test
   chạy, dòng C&E ghi PASS/NOT_RUN bao nhiêu? Giải thích từ hàng
   CE-008 ở chương 12.
3. Ở màn Coverage, mở **Mục chưa phủ** của I/O tương tự và của
   Sequence GS. Mỗi danh sách nói thiếu điều gì: test, tham số,
   bindings hay nguồn dữ liệu?
4. Copy thêm mẫu `core.motor.trip_overload` vào bản sao, chạy lại
   `vcs verify library`, rồi thu hồi file scenarios vừa copy.
   Library/set thay đổi ra sao, Problems thêm mấy error REF-E001?

**Đáp án/kết quả kỳ vọng:** (1) BC02 là băng tải nên mẫu áp dụng
được: preview expand ra test pull-cord cho BC02, exit 0; AF01 là
cấp liệu biến tần, không thuộc model conveyor của mẫu nên không
expand được cho thiết bị này — preview báo UNBOUND/không áp dụng,
exit 2; kiểm bằng cột Áp dụng được (3 thiết bị: BC01/BC02/BC03) ở
thư viện trước khi chạy để tự chấm. (2) `--grep CE-008` khớp 3 test
(`CE-008`, `CE-008_inhibit_CR01`, `CE-008_inhibit_CR01_control`)
đều PASS; dòng C&E PASS 3 · NOT_RUN 67, vì hàng CE-008 có đúng
3 ô (`●5` AF01, `●5` CR01, `I` CR01) và test inhibit/control chứng
minh ô `I`. (3) I/O tương tự 0/2: chưa có test analog chứng minh
được và mẫu analog còn thiếu tham số `sourceValue` (VF-E003 ở
preview) — thiếu tham số/test, không thiếu bindings C&E. Sequence
GS 0/1: thiếu bindings nhóm lệnh PLC thật (SEQ-W001) — thiếu
bindings, sinh thêm test không giải quyết được. (4) Library thêm
`project.motor.trip_overload` áp dụng 6 thiết bị, mỗi set chứa mẫu
này tăng 1; Problems thêm error REF-E001 dương tính giả từ
placeholder trong file scenarios mới copy (số dòng tùy mẫu); thu
hồi file thì library/set và Problems trở lại trạng thái trước copy.
