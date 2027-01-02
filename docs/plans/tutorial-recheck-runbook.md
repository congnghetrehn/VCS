# Runbook kiểm lại tutorial trước lần đóng kit tiếp theo

> Nguồn: DOC-12-02 (phân loại 148 commit `14d227dd..5caa35d3` theo chương/Help
> bị chạm) và DOC-12-03 (runbook kiểm lại nhóm (ii)), base
> `develop@5caa35d3e960fb049b4ff68473f7cb36fd160b5a`.
> Trạng thái: **toàn bộ runbook này CHƯA CHẠY**. Brief chạy thật (install/run)
> cấp riêng khi tới cổng đóng kit. Tài liệu này không khẳng định số liệu hay
> ảnh nào đang sai; nó ghi rõ cần kiểm gì, kỳ vọng hiện tại là gì, và cách ghi
> kết quả khi lệch.

## 0. Bối cảnh và cách phân loại

Commit đóng băng tutorial là `14d227ddb1fb26ffdccab29b4554e168539e6f58` — base
đóng băng của P6.9.1. Khoảng `14d227dd..5caa35d3` gồm 148 commit (merge
PR #206–#233); phần lớn commit đầu khoảng là chính việc viết tutorial
P6.9.1–P6.9.4 (PR #206–#209: chương 0–21, phụ lục A–G, Help `tutorial`, kit),
không phải stale. Phần cần phân loại là các thay đổi sau khi chương đã viết:
P6.7.2 GP audit (PR #213), P6.6.4 twin crusher (PR #221), P6.7.4 UX legacy
đợt 1 (PR #222) + đợt 2 (PR #229), hotfix AF01 (PR #223), P6.7.5 tutorial
bugs (PR #227), P6.7.6 dirty guard (PR #231), P6.7.7 popstate (PR #233), cùng
hotfix OQ-691…697 (PR #211) và compare-tags (PR #212).

Mỗi chương/Help topic xếp một trong ba nhóm:

- **(i) Đã đồng bộ** trong chính PR gây thay đổi, có commit bằng chứng.
- **(ii) Bị chạm gián tiếp**, chưa kiểm lại số/ảnh trên `5caa35d3` — không kết
  luận sai, chỉ ghi rõ cần chạy gì để kiểm (mục 2).
- **(iii) Không bị chạm** sau khi viết.

Nhãn commit đóng băng `14d227dd` ghi trong mọi chương là stale về nhãn phiên
bản (đã nêu ở DOC-12-01), không phải bằng chứng số liệu sai.

## 1. Phân loại theo chương/Help (DOC-12-02)

### (i) Đã đồng bộ trong chính PR gây thay đổi

- Chương 19 twin ([19-twin-3d.md](../tutorial/19-twin-3d.md)): P6.6.4 crusher
  Blender/enable/scale/gợi ý draft — `304fd87a` Help vi/en + screenshot +
  chương 19; AF01 raw→eng — `dbca6f01` Help/tutorial chương 8/16/19 + phụ lục
  F, loopcheck 0 UNBOUND, hash chương 16 đo lại.
- Chương 3/5/12: P6.7.4 đợt 1 Import 5 bước/Tags/C&E/Nhất quán — `94a1746a`
  nhãn ch3/ch5/ch12, `9ab3e205` chụp lại ảnh ch03/ch12, kỳ vọng Nhất quán
  `CON-W006 (23 phát hiện · 22 dòng)` sửa trong PR.
- Chương 6: dirty guard P6.7.6 `ba1d9f28` + popstate P6.7.7 `c47adf61` đều cập
  nhật chương 6 Back/Forward/Ở lại/Bỏ thay đổi.
- Chương 13/17/21: P6.7.5 năm lỗi — `28fdb438` tutorial/Help đồng bộ,
  `07f5a649` chụp lại ảnh chương 13/17 hết ảnh cũ; pass-rate, tiến độ FAT
  6/6·5/5, hộp xuất zip tên/hash, actor tên có dấu, waive punch.
- Chương 14 + phụ lục B: EQ-W006/W007 — `3c1c326e` chương 14/phụ lục B/Help.
- Chương 2/15/21 + kit: OQ-696 `vcs token generate` thêm dòng CLI 92 vào ma
  trận, `5393dd09`/`517bd1eb` checkpoint kit chương 2 + checklist chương 15;
  kit Windows thật đạt ghi ở `c3edc7a8` (STATE/coverage), manifest kit cũ vẫn
  `windowsVerified:false` là trạng thái lịch sử đã ghi rõ.

### (ii) Bị chạm gián tiếp, chưa kiểm lại trên `5caa35d3`

- Chương 4 (Plant/equipment) + chương 11 (HMI): P6.7.4 đợt 2 thay chrome
  Plant/HMI/Comms/Test bằng hệ Field/card/bảng (`347409e8`, `b177ad30`,
  `03070981`, `1ca068ff`), chỉ chụp lại ảnh legacy + chương 13/17; ảnh/nhãn
  nút chương 4/11 chưa chụp lại.
- Chương 8/9 (chạy/scope/snapshot): ConfirmDialog snapshot OQ-708 (`78863c6c`)
  đổi hành vi khôi phục snapshot so với mô tả cũ; chương 8/9 không nằm trong
  commit đồng bộ đợt 2.
- Chương 10/20 (faults/training): GP audit P6.7.2 mở ack alarm cho trainee
  trong phiên (`f6b49012`), i18n 2861 khóa đổi nhãn phase cũ (`81397569`);
  chương 10/20 không đồng bộ trong PR đó.
- Chương 1 (tour/Ctrl+K): OQ-704 Ctrl+K index route legacy phân biệt ma trận
  C&E (`ebbeba6d`), phím `?`/Esc Help OQ-691 (`3b86ed23`); chương 1 chưa cập
  nhật hai điểm này.
- Help topic: các PR trên đồng bộ Help vi/en cho twin/AF01/5 lỗi/EQ; Help cho
  dirty guard/Ctrl+K/ConfirmDialog snapshot chưa thấy commit Help riêng — xếp
  (ii), cần rà topic `run-faults`/shell khi kiểm lại.

### (iii) Không bị chạm

- Chương 0/7/18 + phụ lục C–G (trừ B/F/G đã chạm): không thấy commit
  UI/CLI/số liệu chạm trực tiếp sau khi viết; chỉ còn nhãn commit đóng băng
  chung `14d227dd` như đã nêu ở mục 0.

## 2. Runbook kiểm lại nhóm (ii) — CHƯA CHẠY

### Chuẩn bị một buổi kiểm (VM, làm một lần)

1. Bản sao sạch của repo tại exact head được brief chỉ định, loại trừ 4 file
   `docs/test/T-002/v1..v4/build.bat` known-dirty khỏi mọi diff/status (CRLF
   blob vs `.gitattributes` `text eol=crlf`; không add/commit/normalize chúng,
   không sửa `.gitattributes` để làm sạch diff).
2. `npx -y pnpm@10.15.0 install --frozen-lockfile` trên bản sao sạch; ghi exit
   code. Không cài pnpm global/corepack, không sửa `packageManager`.
3. Chạy server bản sao crusher-sequence theo
   [chương 1](../tutorial/01-cai-chay-mo-crusher.md), viewport 1440×900, theme
   Sáng, tiếng Việt, Chromium headless **swiftshader** — mọi ảnh ghi nhãn
   swiftshader, không phải GPU thật.

### Quy ước ghi kết quả chung

- Đạt = khớp kỳ vọng, ghi commit + ảnh/log.
- Lệch nhãn/ảnh = chụp lại ảnh + sửa caption/chương trong PR đóng kit.
- Lệch hành vi/số liệu = **không tự sửa số kỳ vọng**, ghi nguyên văn quan sát
  + mở OQ/probe theo luật gate.

### Từng mục nhóm (ii)

- **Chương 1 Ctrl+K/phím Help** (OQ-704 `ebbeba6d`, OQ-691 `3b86ed23`): gốc
  chương 1 bước 10 (Ctrl+K, ảnh `docs/tutorial/assets/ch01/command-palette.png`)
  + checkpoint phím `?`. Thao tác: Ctrl+K gõ "C&E", gõ "Thư viện"; bấm `?` mở
  Help, Esc đóng, kiểm focus trả về nút Trợ giúp. Kỳ vọng hiện tại: kết quả
  C&E phân biệt Design review với ma trận legacy `/data/ce`, không còn thiếu
  index như OQ-704; `?` không gõ vào ô tìm. Bằng chứng: 2 ảnh palette + ảnh
  Help. Lệch → sửa bước 10/checkpoint chương 1, chụp lại `command-palette.png`.
- **Chương 4 Plant/equipment** (P6.7.4 đợt 2 `347409e8`): gốc các bước chụp
  ảnh chương 4. Thao tác: mở topology/equipment/process theo chương, đối chiếu
  từng nhãn nút/tab/bảng với chữ trong chương. Kỳ vọng: logic/route giữ
  nguyên, chrome hệ Field/card/bảng mật độ. Bằng chứng: ảnh từng màn chương 4
  dùng trong tutorial. Lệch nhãn/ảnh → chụp lại + sửa caption; lệch số thiết
  bị/Problems → dừng, ghi OQ.
- **Chương 8/9 snapshot ConfirmDialog** (OQ-708 `78863c6c`): gốc chương 8
  bước 2 tạo snapshot `truoc-khoi-dong` + bước 10 khôi phục về 0 ms. Thao tác:
  chạy vài bước, bấm Khôi phục → hộp thoại ConfirmDialog trong app (không phải
  `window.confirm` gốc); hủy → có notice, trạng thái không đổi; xác nhận → về
  0 ms. Kỳ vọng theo code hiện tại như trên. Bằng chứng: ảnh hộp thoại + ảnh
  sau khôi phục + log sim time. Lệch → sửa bước 10 chương 8 (+ chương 9 nếu
  nhắc snapshot), chụp lại `docs/tutorial/assets/ch08/run-snapshots.png` nếu
  bảng đổi.
- **Chương 10 faults/alarm nhãn i18n** (`81397569`): gốc bước tiêm
  pull-cord/overload + alarm ack/shelve. Thao tác: đi trọn hai sự cố BC01 theo
  chương, đối chiếu nhãn nút/alarm state. Kỳ vọng số: RUN_CMD rớt bước kế,
  RUN_FB rớt sau 9 bước (pull-cord); `ALM_FAULT_BC01` active-unack → ack →
  active-ack → gỡ lỗi → reset. Bằng chứng: ảnh alarm list + số bước. Lệch số
  bước/trạng thái → OQ, không sửa kỳ vọng.
- **Chương 11 HMI** (đợt 2 `b177ad30`): gốc bước faceplate/kiosk chương 11.
  Thao tác: mở HMI designer/runtime, đối chiếu toolbar/panel/dialog;
  canvas/kéo-thả/màu ISA-101 giữ nguyên. Bằng chứng: ảnh màn chương 11. Lệch
  chrome → chụp lại; lệch màu ISA-101/hành vi faceplate → OQ.
- **Chương 20 training ack trainee** (`f6b49012`): gốc bước phiên practice +
  trạm giảng viên. Thao tác: tạo phiên practice, phía trainee ack alarm thật
  qua UI trong phiên. Kỳ vọng hiện tại: trainee ack được alarm trong phiên
  (GP6), điểm practice vẫn `official:false`, không phải FAT. Bằng chứng: ảnh
  phiên + debrief/score. Lệch → sửa chương 20 mục vai trainee; nếu ack không
  được → OQ.
- **Help dirty guard/Ctrl+K/ConfirmDialog**: rà topic shell/`run-faults` vi+en
  đối chiếu hành vi P6.7.6/P6.7.7 (Ở lại mặc định an toàn, Esc = ở lại,
  Back/Forward hỏi) và ConfirmDialog snapshot. Kỳ vọng: Help mô tả đúng hoặc
  ghi rõ chưa có topic riêng. Lệch → bổ sung/sửa topic vi+en cùng PR, thêm
  dòng [coverage-matrix](../tutorial/coverage-matrix.md) nếu topic mới.

## 3. Số liệu tuyến Đi nhanh — kế hoạch kiểm trên VM, CHƯA CHẠY

- Problems crusher: chương 1 bước 7 kỳ vọng `0 error · 30 warning` trên bản
  sao sạch crusher-sequence; thu ảnh dock Problems + dòng nguyên văn. Lệch
  trên bản sạch cùng commit = lỗi phải báo, không sửa số.
- C&E: [chương 12](../tutorial/12-doc-ma-tran-ce.md) kỳ vọng 20 cause · 9
  effect · 70 cell, tổng hợp `0 PASS · 0 FAIL · 0 UNBOUND · 70 NOT_RUN`; kiểm
  bằng UI `/p/crusher-sequence/data/ce` + CLI `vcs ce status` như chương ghi,
  thu log nguyên văn.
- Hash/[phụ lục F](../tutorial/phu-luc-f-dap-an.md) + tiến độ FAT: chương
  16/17/18 đối chiếu baseline hash, loopcheck 0 UNBOUND sau AF01, tiến độ
  `6/6 bước · bắt buộc 5/5`, pass-rate không nhân thừa; thu log/ảnh từng điểm
  kiểm phụ lục F.
- Lệnh gate docs: `npx -y pnpm@10.15.0 check:tutorial` (script
  `scripts/check-tutorial-coverage.mjs`, coverage-matrix hai chiều), kiểm Help
  parity vi/en đếm khóa topic (76/76, correction DOC-12-06) + rà nội dung topic nhóm
  (ii). Ghi exit code từng lệnh.

## 4. Thứ tự buổi kiểm và VM vs Windows thật

Thứ tự chạy để không làm lại:

1. Số liệu Đi nhanh trước (mục 3).
2. Nhóm (ii) theo chương 1 → 4 → 8/9 → 10 → 11 → 20 + Help (mục 2).
3. `check:tutorial` + coverage-matrix + Help parity vi/en.
4. Đóng kit bằng script + `--verify` giải nén trên VM; PDF sinh cùng nguồn.
5. Windows thật cuối cùng.

Lý do: số liệu sai thì sửa chương trước khi chụp ảnh; kit chỉ đóng sau khi
chương/ảnh đã chốt.

- **VM trọn**: toàn bộ mục 2–3 và bước 1–4 ở trên, chụp ảnh swiftshader (ghi
  nhãn swiftshader, không phải GPU thật).
- **Bắt buộc Windows thật**: giải nén kit, `chay-crusher.bat` mở crusher cổng
  4170, `vcs.bat` CLI shim, mở PDF tutorial, đối chiếu MANIFEST — chỉ khi đó
  mới ghi `windowsVerified:true` cho kit mới; chưa chạy thì ghi `false` tường
  minh. Phần này chờ task rig Windows riêng, không tự pair/cài phần mềm.

## 5. Trạng thái

- CHƯA CHẠY / NOT RUN: toàn bộ runbook — install, server, journey, chụp ảnh,
  `check:tutorial`, đóng kit, Windows thật — đều chưa chạy, chờ brief cổng
  đóng kit.
- SUY ĐOÁN: một buổi kiểm VM trọn mục 2–3 khả thi trong một phiên nếu install
  frozen xanh ngay; điểm dễ kéo dài là chụp lại ảnh chương 4/11. Cách kiểm:
  chạy thật theo brief đóng kit và ghi thời gian từng mục.
- SUY ĐOÁN: nhóm (ii) chủ yếu lệch ảnh/nhãn, ít khả năng lệch số kỳ vọng vì
  các PR đợt 2 ghi giữ logic/route/testid/API. Cách kiểm: mục 2–3 ở trên.
