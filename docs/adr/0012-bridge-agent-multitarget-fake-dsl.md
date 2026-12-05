# ADR-0012: Bridge Agent .NET multi-target net48;net8.0 + Fake JSON logic DSL (P5.3)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — P5.3, 2026-12-03
- **Ngày:** 2026-12-03
- **Người quyết định:** AI theo plan M5 đã duyệt (không phải tier C — cấu trúc build nội bộ + DSL của backend giả, không phải định dạng Siemens)
- **Người đề xuất:** AI (P5.3)
- **Liên quan:** P5.3 (Bridge Agent .NET Core + Fake); docs/adr/0011-vbp-protocol.md (VBP/1); docs/specs/M5-plcsim-s7-simaticml-spec.md/§5–§6; docs/open-questions.md/OQ-426, OQ-427

## Bối cảnh

Bridge Agent .NET phải chạy trên máy Windows có PLCSIM Advanced — API PLCSIM
là .NET Framework, nên agent đích phải là **net48, x64**. Nhưng agent cũng
cần build/test được trên máy dev Linux và CI Windows mà không cần máy Windows
thật cho mọi lần chạy, và backend Fake phải mô phỏng được một chương trình PLC
tối thiểu (latch + counter) để test lockstep mà không cần PLC thật.

Hai câu hỏi cần chốt: (1) target framework nào; (2) logic của Fake viết bằng gì.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **net48 duy nhất** | Đúng runtime đích; không phân nhánh code | Không build/test được trên Linux; CI chỉ Windows; dev không có Windows thì không chạy được agent | Trung bình — mọi test .NET đều lệ thuộc Windows |
| B. **net8.0 duy nhất** | Build/test mọi nơi; API hiện đại (Span, BinaryPrimitives, CryptographicOperations) | Không tải được API PLCSIM (.NET Framework) ở P5.4 — phải viết lại hoặc thêm target lúc đó | Cao — sai runtime đích, P5.4 phải làm lại |
| C. **Multi-target net48;net8.0 (đề xuất)** | Một codebase, đúng runtime đích (net48) + build/test được trên Linux (net8.0); CI Windows chạy cả hai TFM | Phải tránh API chỉ có ở net8.0 (viết tay BE helpers, so sánh hằng-thời-gian); LangVersion kẹp ở 11 | Thấp — build net48 kiểm bằng reference assemblies trên Linux, test net48 kiểm trên CI Windows |
| D. **Fake logic hard-code C#** | Đơn giản nhất | Mỗi chương trình test mới phải sửa code + rebuild; không mô phỏng được "tải chương trình" | Thấp nhưng cứng nhắc |
| E. **Fake logic = JSON DSL (đề xuất)** | Chương trình Fake là dữ liệu (JSON): nạp được nhiều chương trình test mà không sửa code; parse-time validation cho lỗi rõ ràng | Phải viết thêm parser + test; DSL chỉ phục vụ Fake, không phải ngôn ngữ PLC | Thấp — DSL nhỏ (expr ref/const/and/or/not; rule assign/increment/timer) |
| F. **Fake logic = tập con SCL** | Giống PLC thật nhất | Vượt phạm vi P5.3 (parser SCL thuộc M1/M5.7); rủi ro ngữ nghĩa lớn | Cao — không làm |

## Quyết định

1. **Multi-target `net48;net8.0`, LangVersion 11** cho cả 4 project
   (`VCS.Bridge.Core`, `VCS.Bridge.Fake`, `VCS.Bridge.Agent`,
   `VCS.Bridge.Tests`), qua `Directory.Build.props` ở `tools/bridge-agent/`.
   net48 build trên Linux bằng gói `Microsoft.NETFramework.ReferenceAssemblies.net48`
   (1.0.3); net48 **test** chỉ chạy trên Windows (không có runtime .NET
   Framework trên Linux) — CI Windows (job `dotnet-test`) chạy cả hai TFM.
2. **Tránh API chỉ có ở net8.0**: helper big-endian viết tay (`BeIO`,
   `BinaryPrimitives`/`Span` không có ở net48); so sánh HMAC hằng-thời-gian
   viết tay (`CryptographicOperations` không có ở net48).
3. **Fake logic = JSON DSL** (`FakeLogic.cs`): biểu thức `ref`/`const`/`and`/
   `or`/`not`; luật `assign`/`increment`/`timer`; validate lúc parse (tag
   chưa khai báo, kiểu sai, timer thiếu `presetMs` → lỗi rõ ràng, không chạy
   sai im lặng). Chương trình mặc định (`FakeScript.cs`) mirror fake TS:
   latch `%M0.0 := (IN_START OR LATCH) AND NOT IN_STOP`, `RUN %Q0.0 := LATCH`,
   `CNT %MW2 += 1/scan`.
4. **Backend `plcsim` chưa viết** (D3): chạy agent với `--backend plcsim`
   (hoặc `backend: "plcsim"` trong config) → báo lỗi rõ ràng + exit 2,
   không rơi về fake im lặng.

## Hệ quả

- `dotnet build` / `dotnet test -f net8.0` chạy được trên Linux và CI;
  `dotnet test` không `-f` trên Windows chạy cả net48 + net8.0
  (140 test P5.3, gồm 3 test byte-exact ghim đúng byte TS gửi).
- Sửa lỗi phát hiện ở P5.3: port .NET ban đầu mã hóa sym sai 3 chỗ so với
  phía TS + ADR 0011 (list count u32 thay vì u16; độ dài tên u32 thay vì
  u16; độ dài String u32 thay vì u16) — Int (i32) và Real (f32) đã đúng.
  Lỗi chỉ lộ khi test chéo ngôn ngữ thật (BridgeClient TS ↔ agent .NET);
  test round-trip thuần .NET không bắt được vì encode/decode sai cùng chiều.
  Bài học: **mọi codec hai phía đều cần ít nhất một test byte-exact theo
  phía còn lại** (nay có 3 test như vậy trong `VbpSymTests.cs`).
- JSON DSL chỉ dùng cho Fake; chương trình PLC thật (SCL/SimaticML) không
  đi qua DSL này. DSL không có vòng lặp/timer thật ngoài `timer` (đếm theo
  số scan, không dùng đồng hồ thật — khớp bất biến lockstep).
- `tags.update` phía .NET trả `{count}` (số tag sau cập nhật) trong khi fake
  TS trả `{}` — client TS bỏ qua field thừa nên không ảnh hưởng; ghi nhận
  là sai khác nhỏ, không sửa fake TS (tránh chạm code M4-era ngoài phạm vi).
