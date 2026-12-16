# Runbook conformance live — bản 3, từ bước OB35 (2026-12-16 13:27 +07)

Bản này thay bước 5 của runbook v2. Lý do: khối `Cyclic35` sinh từ
nguồn là Organization Block loại Program cycle, TIA không cho đổi
Number về 35 (anh chụp xác nhận 11:53 +07). Cách đúng: `FC_E14.scl`
bản mới sinh FC thường `FC_E14Cyc`, còn OB35 tạo tay trong TIA loại
Cyclic interrupt gọi FC đó.

Trạng thái lúc viết: Exp_IO, FC_E01…FC_E13 và Main đã generate xong
trên rig (E09 qua sau bản sửa rename instance R_TRIG). Còn: pull bản
sửa E14, generate lại FC_E14, xóa khối `Cyclic35` cũ, tạo OB35 tay,
compile, download, chạy harness.

## Luật cứng

- Không MemoryReset, không destroy instance `VCS_2`.
- Download thay chương trình VERIFY đang nạp trong `VCS_2`; project
  `VCS_VERIFY_V21` trên đĩa không mất, download lại là khôi phục.
- Nguồn `experiments/merged/` là file sinh tự động: lỗi compile khác
  cảnh báo tràn hằng thì chụp nguyên văn gửi em, không sửa nguồn cho qua.
- Mỗi đợt harness một thư mục `--out` riêng.

## 1. Pull và kiểm đúng bản trước khi generate

1. Command Prompt: `cd /d Z:\PLC\VCS` rồi `git pull`.
2. Mở `Z:\PLC\VCS\experiments\merged\FC_E14.scl`, kiểm có dòng
   `FUNCTION "FC_E14Cyc" : Void` và **không** còn
   `ORGANIZATION_BLOCK "Cyclic35"`.
   - Chưa có `FC_E14Cyc` = chưa pull được bản sửa (develop chưa có
     commit `05d3e5c`). Dừng, báo em, đừng generate lại bản cũ.
3. Trong TIA, cây PLC_1 → *External source files*: nếu file
   `FC_E14.scl` trong project là bản cũ, chuột phải file đó →
   *Generate blocks from source* sau khi pull (TIA đọc lại file trên
   đĩa; nếu TIA báo file đã đổi và hỏi reload thì chọn reload/yes).
   Kết quả kỳ vọng: có thêm khối `FC_E14Cyc` trong *Program blocks*,
   khối `FC_E14` được ghi đè bản mới, không lỗi.

## 2. Xóa khối Cyclic35 cũ (bắt buộc, đừng bỏ)

1. PLC_1 → *Program blocks*: tìm khối `Cyclic35` (Organization Block
   sinh từ bản FC_E14 cũ).
2. Chuột phải `Cyclic35` → *Delete*, xác nhận xóa.
   - Vì sao bắt buộc: khối này chạy mỗi vòng quét chính và cộng
     `e14_cyclic` khi sel=14. Để lại thì số đếm chu kỳ của E14 sai
     hoàn toàn, thí nghiệm mất giá trị đo.
   - Chỉ xóa khối `Cyclic35` trong *Program blocks*. Không xóa file
     nguồn `FC_E14.scl` trong *External source files*.

## 3. Tạo OB35 tay trong TIA

1. PLC_1 → *Program blocks* → *Add new block*.
2. Trong hộp thoại: chọn **Organization block**, loại
   **Cyclic interrupt**. Đặt Name là `Cyclic35`, Number là **35**,
   ngôn ngữ **SCL**. Chu kỳ (cycle time) đặt **100 ms**, phase offset
   **0** — hai ô này có thể nằm ngay trong hộp thoại Add new block
   hoặc trong *Properties* của khối sau khi tạo, tùy cách TIA V21
   hiển thị.
   - Không thấy mục Cyclic interrupt, hoặc không sửa được Number về
     35, hoặc không thấy ô chu kỳ: dừng, chụp hộp thoại/màn hình đó
     gửi em nguyên trạng, đừng chọn loại OB khác thay thế.
3. Mở khối OB35 vừa tạo, thân khối chỉ một dòng:

   ```
   "FC_E14Cyc"();
   ```

4. Chuột phải khối OB35 → *Properties*, chụp màn hình gửi em trước
   khi compile: cần thấy loại Cyclic interrupt, Number 35, chu kỳ
   100 ms, phase 0.

## 4. Compile

1. Lưu project: Ctrl+S.
2. Chuột phải PLC_1 → *Compile* → *Software (rebuild all)*.
3. Kỳ vọng: compile xong, chỉ cảnh báo tràn hằng (nếu có). Lỗi khác:
   chụp nguyên văn dòng lỗi trong cửa sổ Info/Compile gửi em, dừng ở
   đó, không download.

## 5. Download xuống VCS_2 + chạy Bridge Agent

1. Kiểm instance `VCS_2` đang có trong PLCSIM Advanced Control Panel,
   IP 192.168.0.1.
2. Trong TIA: chuột phải PLC_1 → *Download to device* →
   *Software (all)*; chọn interface PLCSIM, địa chỉ 192.168.0.1,
   Load. Nếu TIA hỏi dừng CPU/đồng bộ thì chụp màn hình hỏi em trước
   khi bấm tiếp nếu nội dung lạ.
3. Sau download, đưa CPU về **RUN** (TIA online hoặc PLCSIM Advanced
   Control Panel).
4. Kiểm `bridge-agent.json` cạnh exe agent còn
   `"commandTimeoutMs": 60000` (đặt từ buổi P5.4; thiếu là harness
   timeout ở bước reset ~9 giây).
5. Command Prompt cửa sổ riêng, để chạy suốt buổi:

   ```
   cd /d Z:\PLC\VCS\tools\bridge-agent
   VCS.Bridge.Agent\bin\Debug\net48\VCS.Bridge.Agent.exe --backend plcsim
   ```

   Kỳ vọng: dòng lắng nghe cổng 4850, backend plcsim.

## 6. Chạy harness theo đợt

PowerShell mới: `cd Z:\PLC\VCS-tests\vcs-node-kit`

Đợt an toàn trước (9 thí nghiệm):

```
.\node.exe conformance.cjs Z:\PLC\VCS\experiments --target plcsim --instance VCS_2 --endpoint tcp://127.0.0.1:4850 --experiments E01,E03,E04,E05,E06,E07,E08,E10,E11 --out Z:\PLC\VCS-tests\conformance-out-safe
```

Gửi em `conformance.json` trong `conformance-out-safe` + ảnh cửa sổ
lệnh. Harness tự reset instance, ghi `Exp_IO.sel` chọn thí nghiệm.

Đợt hai (E09 + E14; bắt buộc `--capabilities OB35`, thiếu là E14
NOT_RUN):

```
.\node.exe conformance.cjs Z:\PLC\VCS\experiments --target plcsim --instance VCS_2 --endpoint tcp://127.0.0.1:4850 --capabilities OB35 --experiments E09,E14 --out Z:\PLC\VCS-tests\conformance-out-e09e14
```

Nhóm STOP cuối buổi, riêng từng cái E02 → E12 → E13, gửi json + trạng
thái CPU từng cái trước khi chạy cái tiếp; CPU STOP sau mỗi cái là kết
quả kỳ vọng, đưa CPU về RUN trước cái tiếp theo:

```
.\node.exe conformance.cjs Z:\PLC\VCS\experiments --target plcsim --instance VCS_2 --endpoint tcp://127.0.0.1:4850 --experiments E02 --out Z:\PLC\VCS-tests\conformance-out-e02
```

(Thay E02/out-e02 bằng E12/out-e12, rồi E13/out-e13.)

## 7. Xong buổi

Gửi đủ 5 file `conformance.json` (safe, e09e14, e02, e12, e13). Em đối
chiếu trace từng sel, ghi kết quả P5.9b vào docs cùng lượt, còn lại
là gói G5 chờ anh ký.

## Bài học live 2026-12-16 (đã sửa vào nguồn sinh)

- FUNCTION phải có `: Void`; Exp_IO khai VAR/END_VAR.
- Timer/counter: TON_TIME/TP_TIME/TOF_TIME/CTUD_INT.
- NORM_X/SCALE_X: tham số đặt tên MIN/VALUE/MAX.
- FB chứa R_TRIG: S7_Optimized_Access TRUE + VERSION 0.1,
  instance tên rtrig1.
- OB35: tạo tay Cyclic interrupt Number 35, 100000 µs, phase 0,
  thân gọi `"FC_E14Cyc"();` (không gọi chính Cyclic35).
- Main OB1: Temp mảng 20 Byte (interface tối thiểu 20 byte).
- Kết quả: PASS 6, DIFF 7, ERROR 1 — docs/verify-experiments.md/§10.
