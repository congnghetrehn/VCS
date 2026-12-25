# Chương 14 — Kiểm chứng nâng cao: gate có răng, equivalence, mutation, coverage sâu và baseline compare

## Mục lục

- [Bạn sẽ làm được gì](#bạn-sẽ-làm-được-gì)
- [Khái niệm trong 5 phút](#khái-niệm-trong-5-phút)
- [Làm theo từng bước](#làm-theo-từng-bước)
- [Kết quả phải thấy](#kết-quả-phải-thấy)
- [Checkpoint](#checkpoint)
- [Nếu không giống hình](#nếu-không-giống-hình)
- [Vì sao bước này tồn tại](#vì-sao-bước-này-tồn-tại)
- [Bài tập](#bài-tập)

> Tuyến: Đầy đủ · Thời gian: 90–120 phút (mutation mẫu 6 khoảng
> 1 phút chạy) · Tiên quyết: chương 13 đạt checkpoint, bản sao
> `vcs-workspace/crusher-sequence` đã có test tay
> `tests/manual/tutorial-fn01.test.yaml` và ít nhất một run toàn bộ
> PASS trong RunStore · Phiên bản app `0.1.0`, commit đóng băng
> `14d227ddb1fb26ffdccab29b4554e168539e6f58`, kiểm số liệu
> 2026-12-25 bằng giao diện thật + CLI trên bản sao. Ảnh chụp: theme
> Sáng, tiếng Việt, khung 1440×900, Chromium headless (swiftshader)
> từ server thật phục vụ bản sao crusher-sequence, chụp 2026-12-25;
> chú thích đánh số trong caption khớp số bước.

## Bạn sẽ làm được gì

Bạn biến gate mặc định `pass mode warn` của chương 13 thành cổng
chặn thật bằng set **smoke** + mode **block**, đọc waiver đúng bản
chất chấp nhận rủi ro có hạn, so sánh hai run bằng số chênh lệch,
chạy **equivalence** logic hiện tại so với recording của chính nó
đạt **100% identical** và hiểu phạm vi của con số đó, chạy
**mutation** mẫu 6 seed 1 (killed 4 · alive 2 · score thô 66,7%),
phân loại một mutant sống thành equivalent để score đã phân loại
thành 80,0% (4/5), đọc coverage/nhất quán A/B/C ở mức sâu, và tạo
hai baseline để **compare** đúng một file đổi. Đóng baseline cho
FAT, procedure và phiên ký là chương 16–17; chương này chỉ dùng
baseline như mốc so sánh kỹ thuật.

Giới hạn bằng chứng xuyên chương: equivalence chỉ tương đương
trong phạm vi recording/tag đã so, không phải chứng minh hình
thức; mutation score là chỉ số chất lượng bộ test trên SoftPlc nội
bộ, không phải bằng chứng FAT hãng; sequence GS vẫn UNBOUND nên
coverage sequence vẫn 0%; PID_Compact/`PID-W001` không thành bằng
chứng hãng nhờ bất cứ score nào trong chương này.

## Khái niệm trong 5 phút

Bốn câu hỏi khác nhau, bốn công cụ khác nhau — trộn chúng là nguồn
gốc của hầu hết kết luận sai ở chặng kiểm chứng:

| Câu hỏi | Công cụ | Đáp án dạng | Không trả lời được |
|---|---|---|---|
| Bộ test bắt buộc có xanh không, ai chấp nhận ngoại lệ? | Gate + set + waiver | verdict pass/warn/block/waived kèm item | Test có mạnh không |
| Logic mới có hành xử như logic cũ trên cùng kích thích không? | Equivalence | Điểm %, phân loại từng tag, lệch đầu | Hành vi ngoài phạm vi kích thích đã chạy |
| Bộ test có giết được lỗi logic cố ý cấy vào không? | Mutation | killed/alive, score thô + đã phân loại | Logic hiện tại có đúng ý đồ quá trình không |
| Định nghĩa đã đổi gì so mốc đã khóa, test nào bị ảnh hưởng? | Baseline compare + dirty | File thêm/xóa/đổi, diff, coverage delta | Bản mới có tốt hơn bản cũ không |

**Gate** đánh giá run theo cấu hình `verify/verify.yaml`: mode
`warn` chỉ cảnh báo, mode `block` chặn khi item fail;
`requiredSets` khai set bắt buộc phải chạy/xanh; ngưỡng coverage
xét lớp chứng minh. **Waiver** là ngoại lệ có phạm vi
(set/coverage/test), khóa, lý do và hạn — waiver hết hạn thì gate
đỏ lại; waiver không sửa test, không xóa bằng chứng fail, và tạo/
thu hồi cần vai engineer. **Set** khai trong `verify/sets.yaml`
bằng truy vấn tag: test gắn tag `smoke` thuộc set smoke bất kể file
nằm ở đâu.

**Equivalence** chạy cùng chuỗi đầu vào trên reference (logic cũ:
trace recording hoặc controller thứ hai) và candidate (logic mới),
so output theo glob tag với dung sai analog/thời gian.
**Open-loop** ép đầu vào từ trace reference — khuyến nghị vì cô lập
được khác biệt logic; **closed-loop** để plant phản hồi theo
candidate — gần thực tế hơn nhưng lệch nhỏ khuếch đại qua plant.
Phân loại từng tag: `identical`, `time-shift`, `value-diff`,
`missing`. Chấp nhận khác biệt cần lý do bắt buộc và đổi verdict
sau chấp nhận, không xóa lệch gốc.

**Mutation** cấy lỗi nhỏ vào SCL SoftPlc bằng 7 toán tử
(M-NEG phủ định điều kiện, M-ANDOR đổi AND/OR, M-DEL xóa gán,
M-CONST đổi hằng, M-EDGE bỏ phát hiện cạnh, M-NC đảo cực tính đầu
vào, M-ORD đảo thứ tự câu lệnh), chạy suite trên bản sao tạm.
Mutant **killed** = có test fail vì lỗi cấy; **alive** = suite vẫn
xanh, phải phân loại: `equivalent` (tương đương ngữ nghĩa, loại
khỏi mẫu số score đã phân loại), `missing-test`, `missing-binding`,
`accepted-risk`. Baseline gốc phải 100% PASS mới chạy mutation;
controller external không mutate. Score luôn đọc kèm mẫu số và
seed: 66,7% của mẫu 6 không so được với 66,7% của mẫu 100.

**Baseline** là tập định nghĩa đã khóa kèm gate verdict và
definition hash; baseline đã khóa bất biến, baseline mới
**supersede** baseline cũ chứ không sửa nó. Cây định nghĩa lệch
baseline hiện hành là **dirty**; run chỉ gắn baseline khi cây sạch.
Compare hai baseline cho diff file/thực thể/test bị ảnh hưởng/
coverage — danh sách test bị ảnh hưởng là ước lượng bảo thủ, đọc
ở bước 9.

## Làm theo từng bước

1. Khai set smoke và gate block trên bản sao bằng hai fixture
   synthetic: chép `training-data/ch14/sets-mau.yaml` (repo:
   `docs/tutorial/training-data/ch14/sets-mau.yaml`) thành
   `verify/sets.yaml`, và `training-data/ch14/verify-gate-mau.yaml`
   thành `verify/verify.yaml` trong bản sao
   `vcs-workspace/crusher-sequence` (tạo thư mục `verify/` nếu chưa
   có). Nội dung quyết định: set `smoke` lấy `tagsAny: [smoke]`;
   gate `mode: block`, `requiredSets: [smoke]`, ngưỡng coverage
   để trống `{}`. Test tay TUT chương 13 đã gắn tag `smoke` nên set
   có đúng 1 test trên bản sao của bạn. Nếu bản sao đã có
   `verify/verify.yaml`/`verify/sets.yaml` từ bài trước, đọc và gộp
   tay thay vì ghi đè mù — hai file này là định nghĩa dự án, đổi
   chúng là đổi ý nghĩa gate.

2. Chạy gate có răng và đọc verdict. CLI từ gốc mã nguồn:

   ```sh
   pnpm vcs verify gate vcs-workspace/crusher-sequence
   ```

   Kỳ vọng nguyên văn dạng: `gate: pass (mode block) · run run-…`
   và dòng `pass set:smoke`, exit 0. Khác gate chương 13 ở hai
   điểm đo được: mode **block** (fail sẽ cho exit 2 và verdict
   chặn, không chỉ cảnh báo) và run chỉ chứa set smoke
   (`pass=1/1 set=smoke` khi liệt kê runs), không chạy toàn bộ
   114/115 test. Đánh giá lại một run đã đóng mà không chạy sim:

   ```sh
   pnpm vcs verify gate vcs-workspace/crusher-sequence --run <run-id>
   ```

   Trên giao diện, **Dashboard kiểm chứng**
   (`/p/crusher-sequence/verify/dashboard`) nút **Run gate** chạy
   cùng cấu hình, **Đánh giá lại** đánh giá lại verdict từ dữ liệu
   đã persist. Mục **Waiver gate** ở cuối dashboard: form
   **Phạm vi** (set/coverage/test), **Khóa (set/coverage/test)**,
   **Lý do**, **Hạn (ISO, trống = +7 ngày)**, nút **Tạo waiver**;
   waiver đang hiệu lực có nút **Thu hồi**. Trong bài này **không
   tạo waiver**: gate đang pass thật, tạo waiver học tập sẽ để lại
   ngoại lệ sống trong bản sao và làm mọi verdict sau khó đọc.
   Chỉ tạo waiver khi có item fail thật, rủi ro được người có thẩm
   quyền chấp nhận, và hạn ngắn ghi rõ — waiver không phải cách
   làm xanh gate trước FAT.

3. So sánh hai run bằng số, không bằng cảm giác. Chọn run toàn bộ
   chương 13 và run gate toàn bộ (hoặc chạy suite lần hai) rồi:

   ```sh
   pnpm vcs verify compare vcs-workspace/crusher-sequence <run-A> <run-B>
   ```

   Hai run cùng định nghĩa cho nguyên văn dạng: `compare run-… →
   run-…: newFail 0 · newPass 0 · stillFail 0 · stillPass 114 ·
   added 0 · removed 0 · statusChanged 0` (115 nếu bản sao đã có
   fixture TUT và cả hai run đều chứa nó). Đọc từng trường:
   `newFail` là hồi quy mới phải điều tra trước mọi việc khác;
   `newPass` là test từng fail nay pass (kiểm xem sửa thật hay
   flaky); `added/removed` là test xuất hiện/biến mất giữa hai run
   — so run set smoke 1 test với run toàn bộ sẽ thấy added/removed
   lớn, đó là khác phạm vi chứ không phải hồi quy. Giao diện tương
   đương: **So sánh hai run** (`/p/crusher-sequence/verify/compare`)
   chọn **Run A**/**Run B** rồi **So sánh**, hoặc tick hai run ở
   màn Runs như chương 13. So sánh không tự kết luận bản nào đúng;
   nó chỉ khoanh vùng khác biệt để rà soát kỹ thuật.

4. Tạo recording FN01 làm reference equivalence. Trước hết đưa sim
   về sạch (**Đặt lại** trên sim bar nếu đang dở dang), mở tab
   **Ghi/Phát lại** của run console (route
   `/p/crusher-sequence/run/recordings`, chương 8 bước 8), điền
   **Nhãn bản ghi (tùy chọn)** là `tutorial equivalence FN01`, bấm
   **Bắt đầu ghi**. Sang **Watch** ghi ba tag `ESTOP_OK = TRUE`,
   `STOP_FN01 = TRUE`, `START_FN01 = TRUE` (nút **Ghi** từng dòng,
   chương 8 bước 4–5), bấm **Bước 10** ba lần (30 bước =
   3000 ms sim, đủ cho FN01 lên RUN_FB), quay lại **Ghi/Phát lại**
   bấm **Dừng ghi**. Bảng bản ghi có một dòng mới chế độ **Tất
   định**. Đây là kích thích ghi vào mô hình nội bộ; recording của
   controller ngoài sẽ là best-effort và equivalence phải ghi nhãn
   đó, không khẳng định tất định.

5. Tạo định nghĩa equivalence và chạy. Mở **Equivalence logic
   cũ/mới** (Ctrl+K gõ `equivalence`, route
   `/p/crusher-sequence/verify/equivalence`). Bản sao chưa có định
   nghĩa sẽ ghi chưa có định nghĩa nào trong `verify/equivalence/`
   và hiện biểu mẫu tạo. Điền: **Id định nghĩa** `EQ-TUTORIAL`,
   **Reference** = **Trace recording**, **Recording** chọn bản ghi
   `tutorial equivalence FN01`, **Candidate controller** `PLC1
   (builtin)`, **Chế độ** **Open-loop (khuyến nghị)**, **Nguồn đầu
   vào** **Recording** cùng bản ghi, **Glob tag so (phẩy)**
   `FN01_RUN_CMD, FAULT_FN01`, **Glob bỏ qua** và **tagMap** để
   trống, **Dung sai analog abs/rel** `0`, **Cửa sổ bool ±ms** `0`,
   **Warmup ms** `0`, **Điểm tối thiểu %** `100`. Bấm **Validate**:
   phải hiện `Hợp lệ · 2 tag so`. Bấm **Lưu định nghĩa** (ghi
   `verify/equivalence/EQ-TUTORIAL.yaml`), rồi **Chạy equivalence**.
   Kết quả kỳ vọng: **Điểm tương đương: 100.0% · Thời gian khớp:
   100.0% · Verdict: pass**, `identical 2 · time-shift 0 ·
   value-diff 0 · missing 0`, hai dòng tag `FAULT_FN01` và
   `FN01_RUN_CMD` đều `identical`, **Lệch đầu: —**, nhãn **tất
   định**, kèm cảnh báo `EQ-W004` cây chưa có baseline nên run
   không gắn baseline_id. CLI song song:

   ```sh
   pnpm vcs equivalence validate vcs-workspace/crusher-sequence
   pnpm vcs equivalence run vcs-workspace/crusher-sequence --id EQ-TUTORIAL
   ```

   Trước khi tạo định nghĩa, `validate` in `Chưa có định nghĩa
   equivalence nào trong verify/equivalence/.`, exit 0. Sau khi
   lưu: `EQ-TUTORIAL — verify/equivalence/EQ-TUTORIAL.yaml (hợp lệ,
   hash …)` và `EQ-TUTORIAL: điểm 100% (thời gian khớp 100%),
   verdict pass, lệch đầu —, run run-…`, exit 0, cảnh báo EQ-W004
   ở stderr. **Hai giới hạn phải nói thành lời:** (a) 100% ở đây là
   logic hiện tại so với recording của chính nó trên 2 tag/30 bước
   — nó chứng minh đường replay/so sánh hoạt động và logic chưa
   đổi, không chứng minh logic đúng ý đồ; muốn thấy value-diff,
   sửa logic trên bản sao (bài tập 2) rồi chạy lại. (b) Sau khi lưu
   định nghĩa, Problems **không** thêm error nào vì
   `inputs.mode: openLoop`: bộ quét tham chiếu phân loại đúng
   `mode` là enum của equivalence, không đọc thành tên tag — dock
   giữ nguyên 30 warning allowlist của crusher. Thấy
   `REF-E001` nói tag `openLoop` không tồn tại nghĩa là đang chạy
   bản cũ hoặc file đã lệch: không khai tag giả, không đổi mode để
   né, kiểm phiên bản và đọc nguyên văn vị trí trước khi kết luận.
   Nút **Báo cáo HTML/XLSX**, **Gói ZIP**,
   **Verify gói ZIP** dưới kết quả xuất bằng chứng của run này;
   **Chấp nhận khác biệt** chỉ dùng khi có lệch thật và lý do kỹ
   thuật ghi được — không chấp nhận để đạt điểm tối thiểu.

   ![Màn Equivalence sau khi chạy EQ-TUTORIAL: lịch sử run done 100.0% pass, điểm tương đương 100.0% thời gian khớp 100.0% verdict pass, cảnh báo EQ-W004 chưa baseline, bảng hai tag FAULT_FN01 và FN01_RUN_CMD identical](assets/ch14/verify-equivalence.png)

   *Hình 14.1 — (5) Equivalence identical 100% trên 2 tag của
   recording FN01, kèm EQ-W004 chưa baseline. Ảnh chụp tại commit
   đóng băng trước hotfix OQ-695 nên dock trong ảnh còn 1 error
   `REF-E001` `openLoop`; bản hiện hành dock không thêm error này.*

6. Liệt kê mutant trước khi chạy mutation. Mở **Mutation testing
   SCL** (Ctrl+K gõ `mutation`, route
   `/p/crusher-sequence/verify/mutation`): **Controller** ghi
   `PLC1 (builtin siemens): mutate được`, **Mutant sinh được: 155
   (M-ANDOR: 31, M-CONST: 10, M-DEL: 34, M-EDGE: 1, M-NC: 27,
   M-NEG: 5, M-ORD: 47)**, **Chưa cấu hình ngưỡng gate (không
   chặn)**. CLI liệt kê từng mutant kèm vị trí/mô tả:

   ```sh
   pnpm vcs mutation list vcs-workspace/crusher-sequence
   ```

   Dòng chốt: `Tổng: 155 mutant` + bảng đếm theo toán tử +
   `controller PLC1 (builtin siemens): mutate được`, exit 0. Đọc
   vài dòng để quen: `M-CONST-OB1-24-1` đổi hằng `15206 → 15207`
   (ngưỡng dòng CT01 > 110% trong OB1), `M-ORD-OB1-64-1` đảo thứ
   tự hai câu lệnh dòng 64/66. Lọc toán tử bằng
   `--operators M-NEG,M-DEL` khi cần đào sâu một họ lỗi.

7. Chạy mutation mẫu nhỏ có seed cố định. Trên giao diện đặt
   **Mẫu (số mutant)** `6`, **Seed** `1`, **Test set** **Mọi
   test**, giữ mọi **Toán tử** đã tick, bấm **Chạy mutation**; hoặc
   CLI:

   ```sh
   pnpm vcs mutation run vcs-workspace/crusher-sequence --sample 6 --seed 1
   ```

   Runner chạy baseline gốc trước (phải 100% PASS mới chạy tiếp),
   rồi từng mutant trên bản sao tạm; trên máy kiểm chứng 2026-12-25
   toàn bộ lệnh mất khoảng 71 giây tường kể cả khởi động CLI — máy
   bạn khác, đừng lấy thời gian tường làm kỳ vọng. Kết quả tất
   định theo seed 1: killed lần lượt `M-NEG-FB_Motor-39-1`,
   `M-DEL-FB_Motor-40-1`, `M-ANDOR-OB1-33-2`,
   `M-NEG-FB_Motor-26-1`; alive `M-ORD-OB1-64-1` và
   `M-CONST-OB1-24-1`; dòng chốt `killed 4, alive 2, invalid 0,
   error 0, equivalent 0`, **score thô 66.7% (4/6), đã phân loại
   66.7% (4/6)**, exit 0 (chưa cấu hình ngưỡng gate nên không chặn
   theo score). Lịch sử xem lại:

   ```sh
   pnpm vcs mutation show vcs-workspace/crusher-sequence
   ```

   Trước lần chạy đầu in `Chưa có run mutation nào.`; sau khi chạy
   in một dòng run `done … sample=6 seed=1 · đã phân loại 66.7%
   (4/6), thô 66.7% (4/6)`. Mẫu 6 là mẫu học tập: score của nó
   không đại diện cho 155 mutant, và đổi seed là đổi tập mutant
   được chọn — luôn ghi sample + seed cạnh score.

   ![Màn Mutation testing SCL crusher: controller PLC1 mutate được, mutant sinh được 155 theo bảy toán tử, cấu hình chạy mẫu seed test set worker timeout, lịch sử run sample 6 seed 1 đạt 66.7% 4/6](assets/ch14/verify-mutation.png)

   *Hình 14.2 — (6–7) Mutation: 155 mutant sinh được theo 7 toán
   tử, cấu hình mẫu/seed/test set/worker/timeout, lịch sử run mẫu
   6 seed 1 trước khi phân loại mutant sống.*

8. Phân loại hai mutant sống, không để alive treo vô chủ. Trong
   **Lịch sử run** bấm run mẫu 6, đọc **Score đã phân loại/Score
   thô**, **Baseline gốc: 114/114 PASS** (115/115 nếu kèm fixture
   TUT và baseline mutation chạy trên bản sao đó; kỳ vọng này
   cho run tạo từ màn hình này — run mutation tạo bằng CLI có
   thể hiện baseline 0/0 ở chi tiết API, khi đó đối chiếu suite
   PASS ở chương 13 thay vì kết luận mutation hỏng), bảng **Kết quả
   theo mutant** lọc **Lọc trạng thái** = `alive` còn hai dòng.
   Bấm `M-ORD-OB1-64-1`: **Diff splice (gốc → mutant)** cho thấy
   gán `"FAULT_BC03" := "DB_BC03".qFault;` đổi chỗ với lời gọi
   `DB_BC02(...)` — hai câu lệnh không phụ thuộc nhau, thứ tự không
   đổi hành vi quan sát được. Ở **Phân loại mutant sống** chọn
   **Loại phân loại** `equivalent — tương đương ngữ nghĩa`, điền
   **Lý do (bắt buộc)** dạng `Gán FAULT_BC03 và gọi DB_BC02 không
   phụ thuộc nhau; đổi thứ tự không đổi hành vi quan sát được`,
   bấm **Lưu phân loại**. Score đổi thành **đã phân loại 80.0%
   (4/5) · thô 66.7% (4/6) · equivalent 1** — equivalent bị loại
   khỏi mẫu số đã phân loại, score thô giữ nguyên để không ai quên
   mẫu gốc. Mutant còn lại `M-CONST-OB1-24-1` (15206 → 15207) là
   bài tập 3: đừng phân loại equivalent vội, ngưỡng dòng lệch
   1 đơn vị raw là khác biệt thật mà test hiện tại không nhạy tới
   vì giá trị kích thích nằm xa ngưỡng — đó là ứng viên
   `missing-test` (thiếu test biên) hoặc `accepted-risk` có lý do,
   quyết định thuộc người kỹ sư, không thuộc score.

9. Đọc coverage sâu và nhất quán A/B/C như danh sách việc còn
   thiếu. Quay lại **Coverage kiểm chứng** chương 13 bước 13 với
   con mắt chương 14: Ô C&E chứng minh 100% nhưng Lỗi thiết bị
   48,1%, I/O tương tự 0/2, Sequence GS 0/1, alarm/requirement
   noData. Ngưỡng coverage khai trong `verify/verify.yaml` mục
   `coverage.thresholds` xét lớp chứng minh; dưới ngưỡng hiện cảnh
   báo, chỉ thành item chặn khi gate cấu hình yêu cầu — fixture
   chương này để thresholds trống nên gate block bước 2 chỉ chặn
   theo set smoke. Bằng chứng stale: sửa định nghĩa một test đã
   PASS thì hash lệch, test đó không còn phủ cho tới khi chạy lại
   PASS — coverage tụt sau khi sửa test là cơ chế đúng, không phải
   số liệu hỏng. Mở **Nhất quán A/B/C (I/O – PLC – SCADA)**
   (menu **Dữ liệu**, route
   `/p/crusher-sequence/data/consistency`): dòng tổng hợp
   `63 thực thể · khớp 41 · 0 lỗi · 23 cảnh báo · A=63 B=0 C=0`,
   nguồn `A tags/tags.yaml · B — · C — · F plant/equipment.yaml`.
   Đọc đúng: crusher mẫu chỉ có tập A (I/O list) và F (equipment),
   chưa có B (PLC export) và C (SCADA) nên "khớp 41" không phải
   đối chiếu ba phía thật; 23 cảnh báo đều `CON-W006` (tag/thiết bị
   chưa gán tín hiệu, thuộc allowlist 30 warning cùng 7 DR-008).
   Lọc **Mã** = `CON-W006 (23)`, tick **Chỉ hàng có sai khác** để
   xem danh sách việc; **Xuất CSV/XLSX** xuất bảng đối chiếu.
   Khi dự án thật có B/C (chương 3/6), màn này mới trả lời được
   câu hỏi nhất quán ba phía; trên crusher, kết luận trung thực là
   "chưa đủ nguồn để đối chiếu", không phải "nhất quán đạt".

   ![Màn Nhất quán A/B/C crusher: 63 thực thể khớp 41, 0 lỗi 23 cảnh báo, A 63 B 0 C 0, nguồn A tags.yaml F equipment.yaml, bộ lọc mức mã và nút Xuất CSV XLSX](assets/ch14/consistency.png)

   *Hình 14.3 — (9) Nhất quán A/B/C trên crusher chỉ có tập A:
   63 thực thể, 23 cảnh báo CON-W006, B/C vắng mặt ghi rõ — chưa
   phải đối chiếu ba phía.*

10. Tạo hai baseline và compare đúng một file đổi. Mở **Baseline
    phát hành** (Ctrl+K gõ `baseline`, route
    `/p/crusher-sequence/verify/baselines`). Điều kiện tiên quyết:
    gate vừa pass ở bước 2 và cây định nghĩa không đổi từ lúc gate
    chạy — đổi file sau gate thì tạo baseline sẽ bị chặn stale,
    chạy lại gate trước. Điền **Nhãn (duy nhất)** `tutorial-1`,
    **Ghi chú** `Baseline mẫu tutorial chương 14`, để trống **Mã
    chương trình khai báo (controller ngoài)** (crusher dùng
    SoftPlc nội bộ; mã khai báo chỉ cho controller ngoài và là
    khai báo của kỹ sư, không phải bằng chứng đọc từ PLC), bấm
    **Xem trước** đọc số file/gate đủ điều kiện, rồi **Tạo + khóa
    baseline**. Bảng hiện `tutorial-1 … gate pass … hiện hành · đã
    khóa`, dòng trạng thái sạch khớp baseline. Trên bản sao đã có
    fixture chương 13–14, baseline gồm **34 tệp** định nghĩa (30 tệp crusher sạch + 4 tệp fixture chương 13–14: test tay TUT, `verify/sets.yaml`, `verify/verify.yaml`, `verify/equivalence/EQ-TUTORIAL.yaml`).
    Sau đó sửa đúng một dòng tiêu đề trong
    `sequences/crusher.yaml` của bản sao: `title: Dây chuyền
    nghiền` thành `title: Dây chuyền nghiền (tutorial)`. Quay lại
    màn Baseline: trạng thái chuyển dirty lệch 1 tệp. Chạy lại gate
    bước 2 (vẫn pass, set smoke không phụ thuộc tiêu đề sequence),
    tạo baseline thứ hai nhãn `tutorial-2`. Bảng nay có
    `tutorial-1 … đã supersede · đã khóa` và `tutorial-2 … hiện
    hành · đã khóa`, trạng thái `Sạch — khớp baseline tutorial-2`.
    Tick cả hai dòng, bấm **So sánh 2 baseline đã tick**; CLI tương
    đương:

    ```sh
    pnpm vcs baseline compare vcs-workspace/crusher-sequence tutorial-1 tutorial-2
    ```

    Kết quả kỳ vọng: dòng đầu `compare tutorial-1 → tutorial-2:
    +0 -0 ~1 tệp · gate pass→pass`, diff đúng một dòng title của
    `sequences/crusher.yaml`, coverage delta mọi loại bằng 0
    (trên tuyến đầy đủ đã chạy suite chương 13: ce 100→100,
    ioDigital 35,1→35,1, equipmentFault 48,1→48,1; số tuyệt đối
    theo bằng chứng đã gắn baseline của bạn, delta 0 mới là kỳ vọng). Danh sách **test bị ảnh hưởng** in rất dài — gần như
    toàn bộ suite — dù chỉ đổi một dòng tiêu đề: đó là ước lượng
    bảo thủ theo đồ thị phụ thuộc file, không phải khẳng định mọi
    test đó sẽ đổi kết quả. Đọc compare theo thứ tự: file đổi →
    diff nội dung → gate/coverage delta → danh sách ảnh hưởng như
    phạm vi cần chạy lại, và chạy lại gate/set liên quan thay vì
    tin danh sách. Baseline đã khóa không sửa/xóa được; muốn mốc
    khác thì tạo baseline mới supersede. Đóng baseline gắn phiên
    FAT, waiver FAT và ký nghiệm thu là chương 16–17 — baseline
    tutorial-1/2 trong bản sao học tập không phải baseline phát
    hành của dự án thật.

    ![Màn Baseline phát hành với hai baseline tutorial-1 đã supersede đã khóa và tutorial-2 hiện hành đã khóa, trạng thái sạch khớp tutorial-2, form nhãn ghi chú mã chương trình khai báo và nút So sánh 2 baseline đã tick](assets/ch14/verify-baselines.png)

    *Hình 14.4 — (10) Hai baseline tutorial-1/tutorial-2 đã khóa,
    tutorial-2 hiện hành và cây sạch; tick đúng hai dòng để so
    sánh, diff kỳ vọng chỉ một dòng title sequence.*

## Kết quả phải thấy

- Gate block: `gate: pass (mode block)`, `pass set:smoke`, run
  smoke 1/1; không waiver nào được tạo trong bài.
- Compare hai run cùng định nghĩa: newFail/newPass/added/removed/
  statusChanged đều 0, stillPass bằng tổng test của run.
- Equivalence EQ-TUTORIAL: Validate `Hợp lệ · 2 tag so`; chạy đạt
  100,0% identical 2/2 tag, verdict pass, EQ-W004 chưa baseline,
  Problems không thêm error vì `inputs.mode: openLoop`.
- Mutation: 155 mutant/7 toán tử; mẫu 6 seed 1 killed 4 alive 2,
  score thô 66,7% (4/6); sau phân loại M-ORD-OB1-64-1 equivalent,
  score đã phân loại 80,0% (4/5), thô giữ 66,7%.
- Coverage/nhất quán: Ô C&E chứng minh 100% nhưng Lỗi thiết bị
  48,1%, Sequence GS 0%, I/O tương tự 0%; nhất quán 63 thực thể ·
  khớp 41 · 0 lỗi · 23 CON-W006, B=C=0.
- Baseline: tutorial-1 supersede, tutorial-2 hiện hành, cả hai đã
  khóa gate pass; compare +0 −0 ~1 tệp, diff một dòng title,
  coverage delta không đổi.

## Checkpoint

- [ ] Bạn phân biệt được gate warn/rỗng chương 13 với gate
  block/smoke chương này bằng verdict + phạm vi run đo được, và
  nói được waiver hết hạn thì điều gì xảy ra.
- [ ] Compare hai run cho newFail 0 và bạn giải thích được
  added/removed lớn khi so run khác phạm vi không phải hồi quy.
- [ ] Equivalence đạt 100% identical trên 2 tag và bạn nêu được
  phạm vi không chứng minh được của con số đó + ý nghĩa EQ-W004.
- [ ] Mutation mẫu 6 seed 1 cho killed 4/alive 2; bạn phân loại
  được M-ORD-OB1-64-1 là equivalent kèm lý do và giải thích vì sao
  score đã phân loại đổi mẫu số còn score thô không.
- [ ] Bạn chỉ được ba khoảng trống bằng chứng còn lại sau chương:
  Sequence GS UNBOUND, coverage Lỗi thiết bị 48,1%/I/O tương tự
  0%, nhất quán chưa có tập B/C.
- [ ] Baseline compare cho đúng 1 file đổi và bạn đọc danh sách
  test bị ảnh hưởng như ước lượng bảo thủ, không phải kết luận.

## Nếu không giống hình

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Gate block fail ngay lần đầu | Set smoke rỗng (chưa có test gắn tag smoke) hoặc fixture chưa chép đúng `verify/sets.yaml`/`verify/verify.yaml` | Kiểm test TUT chương 13 còn trong `tests/manual/` và gắn tag smoke; đọc item fail nguyên văn, không tạo waiver để né |
| Gate pass nhưng run vẫn toàn bộ suite | Chưa chép `verify-gate-mau.yaml` hoặc requiredSets còn rỗng | Đối chiếu `verify/verify.yaml` trong bản sao: mode block + requiredSets [smoke]; server/CLI đọc file tươi mỗi lần chạy gate |
| Equivalence Validate báo EQ-E002/EQ-E005 | Tổ hợp reference/source sai hoặc recording chưa dừng/không tồn tại | Reference recording-trace đi với nguồn Recording cùng bản ghi; dừng ghi trước khi tạo định nghĩa; đọc mã EQ-* kèm hint |
| Validate/Problems/run báo EQ-W006 hoặc EQ-W007 | Một pattern `compare.tags` (W006) hoặc `compare.ignore` (W007) không khớp tag I/Q số/bool nào của dự án — gõ sai glob, hoặc định nghĩa dùng chung nhiều dự án mà dự án này thiếu nhóm tag đó; tag String/M-DB không so được nên pattern chỉ khớp các tag đó cũng treo | Đây là warning, không chặn lưu/chạy và không đổi verdict: phạm vi so thật chỉ gồm pattern còn khớp, warning đi kèm kết quả run. Sửa chính tả glob, hoặc bỏ pattern ở bản sao của dự án này nếu dùng chung có chủ đích rồi ghi lý do. Khớp 0 tag toàn bộ hoặc ignore nuốt hết là `EQ-E004` error và hiện cả trong dock Problems |
| Equivalence không đạt 100% | Logic đã đổi so recording, tag glob rộng hơn bài, hoặc recording chứa thao tác khác | Đọc **Lệch đầu** và bảng phân loại từng tag; ghi lại recording sạch đúng bước 4 nếu muốn mốc identical; lệch thật thì điều tra, không nới dung sai cho qua |
| Problems thêm REF-E001 `openLoop` | Đang chạy bản cũ trước hotfix quét enum `inputs.mode`, hoặc file equivalence đã lệch khỏi schema | Kiểm phiên bản/commit đang chạy, đọc nguyên văn vị trí; không khai tag giả, không đổi mode để né; đúng bản hiện hành mà vẫn hiện thì báo lỗi kèm nguyên văn, chưa kết luận equivalence |
| Mutation không chạy/baseline gốc fail | Suite gốc chưa 100% PASS trên bản sao hiện tại | Chạy suite chương 13 sửa fail gốc trước; mutation trên nền đỏ không cho score có nghĩa |
| Score mutation khác 66,7% | Khác sample/seed/test set/toán tử, hoặc định nghĩa bản sao đã lệch | Đặt lại Mẫu 6, Seed 1, Mọi test, đủ 7 toán tử; ghi sample+seed cạnh mọi score trích dẫn |
| Phân loại equivalent xong score thô cũng đổi | Đọc nhầm hai score hoặc phân loại nhầm mutant | Score thô giữ mẫu số gốc, đã phân loại loại equivalent; kiểm cột Phân loại của đúng mutant |
| Tạo baseline bị chặn stale/gate chưa đạt | Đổi file định nghĩa sau lần gate pass gần nhất | Chạy lại gate trên cây hiện tại rồi tạo baseline ngay; không sửa file giữa gate và baseline |
| Baseline compare liệt kê gần hết suite bị ảnh hưởng | Ước lượng bảo thủ theo đồ thị phụ thuộc | Đọc diff file thật trước, chạy lại gate/set liên quan; danh sách dài không tự nó là hồi quy |
| Nhất quán hiện khớp cao nhưng B/C bằng 0 | Dự án chưa nạp PLC export/SCADA tags | Kết luận "chưa đủ nguồn đối chiếu"; nạp nguồn B/C theo chương 3/6 cho dự án thật rồi đọc lại |

## Vì sao bước này tồn tại

Suite xanh mới trả lời một câu hỏi. FAT cần thêm ba câu nữa: cổng
chặn có thật sự chặn không, logic mới có lệch logic cũ ở đâu
không, và bộ test có nhạy với lỗi logic không. Gate block + waiver
có hạn biến "xanh" thành quyết định truy vết được; equivalence
khoanh lệch theo tag/thời điểm thay vì tranh luận cảm tính khi
refactor; mutation phơi bày test yếu mà coverage 100% che mất —
crusher phủ 70/70 ô C&E nhưng mutant đổi ngưỡng dòng 1 đơn vị vẫn
sống. Baseline compare khép vòng: mọi thay đổi sau mốc khóa đều
nhìn thấy được trước khi chương 16 biến mốc đó thành hồ sơ FAT.

## Bài tập

1. Đổi seed mutation thành 2, giữ mẫu 6, chạy lại. Tập mutant và
   score có giữ nguyên không? Ghi lại sample/seed/score kèm mẫu số
   và giải thích vì sao không so trực tiếp hai score khác seed như
   hai lần đo cùng một thứ.
2. Trên bản sao, sửa một dòng logic trong `plc/OB1.scl`: đổi
   `#mFn01 := "ESTOP_OK";` thành `#mFn01 := NOT "ESTOP_OK";` (đọc
   file tìm đúng dòng trước khi sửa; nếu dòng khác nguyên văn thì
   dừng và đối chiếu). Chạy lại equivalence EQ-TUTORIAL: điểm,
   phân loại `FN01_RUN_CMD` và lệch đầu thay đổi ra sao? Sau đó
   hoàn nguyên dòng logic, chạy lại equivalence về 100% và chạy
   gate smoke để xác nhận bản sao sạch trở lại.
3. Phân loại mutant `M-CONST-OB1-24-1` còn sống: chọn
   `missing-test` hay `accepted-risk`, viết lý do một câu có số
   (ngưỡng 15206 → 15207, giá trị kích thích của test hiện tại nằm
   xa ngưỡng). Score đã phân loại sau phân loại này là bao nhiêu,
   vì sao mẫu số không đổi như trường hợp equivalent?
4. Thêm ngưỡng coverage vào `verify/verify.yaml` của bản sao:
   `thresholds: { ce: 100, sequence: 50 }`, chạy lại gate và mở
   Coverage. Item nào cảnh báo/chặn, sequence 0% xử lý ra sao khi
   nguyên nhân là GS UNBOUND chứ không phải thiếu test thường?
   Hoàn nguyên thresholds về `{}` sau bài tập.

**Đáp án/kết quả kỳ vọng:** (1) Seed khác chọn tập mutant khác từ
155 mutant nên danh sách killed/alive và score nói chung khác;
kết quả đúng là bất cứ score nào kèm đúng sample=6/seed=2/mẫu số
của lần chạy đó — so sánh công bằng cần cùng sample, cùng seed,
cùng test set và cùng định nghĩa. (2) Equivalence không còn
100%: `FN01_RUN_CMD` chuyển `value-diff`, điểm dưới 100, lệch đầu
xuất hiện tại mốc FN01 đáng lẽ chạy; verdict fail ở điểm tối thiểu
100. Hoàn nguyên logic rồi chạy lại phải về identical 100% và gate
smoke pass — nếu không về, bản sao còn diff khác, tìm bằng compare
baseline/diff file thay vì chấp nhận khác biệt. (3) Phân loại hợp
lý là `missing-test`: ngưỡng đổi thật 15206 → 15207 nhưng không
test nào kích CT01 sát ngưỡng để giết mutant; `accepted-risk` chỉ
đúng nếu người kỹ sư ghi rõ chấp nhận độ nhạy ngưỡng 1 đơn vị raw.
Cả hai loại này không loại khỏi mẫu số nên score đã phân loại giữ
4/5 = 80,0% sau khi M-ORD đã equivalent (alive còn lại được phân
loại nhưng vẫn tính vào mẫu số), score thô giữ 66,7% (4/6).
(4) Ô C&E chứng minh 100% đạt ngưỡng ce 100; sequence chứng minh
0% dưới ngưỡng 50 nên coverage cảnh báo/item gate liên quan đỏ tùy
cấu hình chặn — nguyên nhân gốc là GS UNBOUND thiếu bindings nhóm,
cách xử lý đúng là ghi giới hạn/waiver có lý do hoặc bổ sung
bindings thật ở dự án thật, không hạ ngưỡng lặng để gate xanh.
