# ADR-0011: Giao thức VBP/1 giữa VCS và Bridge Agent (P5.1a)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — P5.1a, 2026-12-03
- **Ngày:** 2026-12-03
- **Người quyết định:** AI theo plan M5 đã duyệt (không phải tier C — giao thức nội bộ VCS↔Bridge Agent, không phải định dạng Siemens)
- **Người đề xuất:** AI (P5.1a)
- **Liên quan:** P5.1a (codec + fake agent); P5.2 (PlcsimAdapter dùng codec); P5.3 (Bridge Agent .NET dùng codec); docs/specs/M5-plcsim-s7-simaticml-spec.md/§6.2 + Phụ lục A; docs/open-questions.md/OQ-427

## Bối cảnh

M5 cần một kênh giữa VCS (TypeScript) và Bridge Agent (.NET, chạy trên máy
Windows có PLCSIM Advanced) để tạo/quản instance, trao đổi I/O, chạy lockstep
và đọc/ghi tag. Spec M5 §6.2 + Phụ lục A định khung (TCP, frame nhị phân có
length, JSON cho lệnh, nhị phân cho I/O/step, HMAC hello) nhưng để mở một số
chi tiết (chuỗi canonical của HMAC, mã hóa sym nhị phân, cách dùng mã lỗi).
ADR này chốt các chi tiết tự định nghĩa đó để hai phía cài đặt khớp nhau;
phần nào Siemens đã định (S7comm, SimaticML, API PLCSIM) không thuộc ADR này.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **VBP/1 tự định nghĩa (đề xuất)** — frame length + type + requestId + flags; JSON cho lệnh, nhị phân cho I/O/step | Đơn giản, đủ dùng cho kênh nội bộ; hai phía đều cài được trong vài trăm dòng; không phụ thuộc ngoài; big-endian theo quy ước Siemens | Không tương thích với bất kỳ agent nào ngoài VCS (chấp nhận được — kênh nội bộ) | Thấp — codec có property test encode∘decode |
| B. gRPC/protobuf | Schema chặt, tooling sẵn | Thêm dep + codegen cho cả TS và .NET; nặng hơn nhu cầu (kênh nội bộ, message ít) | Trung bình — over-engineering so với spec §6.2 |
| C. JSON thuần qua TCP (không frame nhị phân) | Đơn giản nhất | I/O image + step cần nhị phân để gọn/nhanh; JSON cho mỗi cycle lockstep tốn kém, khó đóng khung stream | Trung bình — không đáp ứng §6.2 (frame nhị phân) |
| D. Dùng OPC UA làm kênh VCS↔Bridge Agent | Tận dụng stack M4 | Bridge Agent lúc đó phải chạy server OPC UA chỉ để làm cầu nối — nặng, không khớp §6.2; lockstep cần điều khiển bước tường minh | Cao — sai kiến trúc spec |

## Quyết định

Codec ở `packages/comms/src/plcsim/vbp.ts` (thuần, không I/O; dùng ở cả hai
phía — phía .NET cài lại theo đúng đặc tả này ở P5.3):

1. **Khung:** `u32 length BE (không tính 4 byte length) | u8 type |
   u32 requestId | u8 flags | payload`; length = 6 + payload.length; khung
   tối đa 4 MB (kể cả 4 byte length). Mọi số nguyên big-endian.
2. **Type:** 0x01 request JSON, 0x02 response JSON, 0x03 event JSON,
   0x10 IO exchange (nhị phân), 0x11 step (nhị phân), 0x7F ping/pong
   (payload rỗng, requestId ghép cặp).
3. **Flags:** bit0 = response error (chỉ response/event).
4. **Lỗi giao thức:** khung hỏng, JSON hỏng, type lạ, length vượt tối đa →
   `VbpProtocolError` (mã BRG-E001, message có tiền tố mã); phía nhận đóng
   kết nối + log diagnostic kèm theo. Lệnh JSON sai schema, auth hello sai,
   lệnh không hợp lệ → BRG-E001. Lệch phiên bản giao thức → BRG-E002.
5. **Hello auth:** `auth = HMAC-SHA256(secret, "vbp/1:hello:" + clientId)`,
   hex thường; kiểm tra bằng so sánh hằng thời gian. Secret rỗng bị từ chối
   (RangeError ở phía VCS; phía agent coi như auth sai).
6. **Mã hóa sym nhị phân (frame step):** mỗi sym =
   `u16 nameLen | name UTF-8 | u8 typeTag | value` — typeTag 0=Bool (1 byte
   0/1), 1=Int (4 byte BE, DInt −2³¹..2³¹−1), 2=Real (4 byte BE float,
   Math.fround), 3=String (u16 len + bytes UTF-8). Danh sách sym =
   `u16 count | sym...`.
7. **IO exchange (0x10):** `u32 inputLen | input bytes | u32 outputLen |
   output bytes` (ảnh I/Q thô, không qua scan PLC).
8. **Step (0x11):** request `u32 cycles (≥ 1) | symList(writes)`; response
   `i64 virtualTimeNs BE | symList(reads)` — reads là giá trị sau bước của
   chính các sym đã ghi (echo), virtualTimeNs tính bằng ns sim.
9. **Mã lỗi dùng lại:** BRG-E001 (frame/lệnh hỏng, auth sai, lệnh không hợp
   lệ), BRG-E012 (destroy instance không tồn tại). Các mã BRG-E020/E021/E022
   thuộc backend PlcSim (P5.4), chưa đăng ký ở P5.1a.
10. **Đặt tên:** hàm khung VBP mang tiền tố `Vbp` (`encodeVbpFrame` /
    `decodeVbpFrame`) vì `encodeFrame`/`decodeFrame` đã có ở codec Modbus —
    `export *` từ hai module sẽ lặng lẽ loại tên trùng.
11. **Instance trên khung nhị phân:** khung 0x10/0x11 mang instanceId ở đầu
    payload — `u32 idLen | id UTF-8`, rồi payload riêng của lệnh (§7/§8)
    — một kết nối TCP phục vụ nhiều instance; thiếu id hoặc id lạ →
    BRG-E001 (thiếu) / BRG-E012 (không tồn tại, đáp JSON lỗi cùng
    requestId).

## Hệ quả

- Codec có 37 test (unit + property encode∘decode cho frame, sym value,
  sym list) ở `packages/comms/src/plcsim/vbp.test.ts`; property test chuẩn
  hóa −0 → 0 (Int32 không có −0) và chỉ sinh giá trị hợp lệ với typeTag.
- Fake bridge agent (P5.1a, `packages/comms/test/fixtures/`) và PlcsimAdapter
  (P5.2) dùng codec này; Bridge Agent .NET (P5.3) cài lại theo đặc tả trên —
  kiểm bằng test tương tác (fake agent ↔ adapter) ở P5.2/P5.3.
- Thay đổi giao thức (thêm type, đổi mã hóa sym) cần ADR mới + tăng phiên
  bản giao thức (BRG-E002 làm cơ chế phát hiện lệch).
