# ADR-0010: node-opcua + dompurify làm direct dep (P4.1)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — ghim exact ở root devDependencies, docs/STATE.md/P4.1, 2026-12-01
- **Ngày:** 2026-12-01
- **Người quyết định:** AI theo plan M4 đã duyệt (không phải tier C — dep đã có trong cây/là chuẩn ngành; giấy phép tương thích)
- **Người đề xuất:** AI (P4.1)
- **Liên quan:** P4.1 (hạ tầng); P4.4 (OPC UA server — dùng node-opcua); P4.7 (HMI sanitizer — dùng dompurify); docs/specs/M4-comms-and-hmi-spec.md/§2; docs/OWNER-INBOX.md/X-005

## Bối cảnh

M4 cần hai thư viện ngoài đã biết trước từ spec: OPC UA server/gateway
(P4.4, docs/specs/M4-comms-and-hmi-spec.md/§5) và bộ sanitize HTML/SVG cho
HMI designer (P4.7, §10 — SVG symbol qua sanitizer allowlist, AGENTS.md §4).
P4.1 ghim cả hai ngay từ đầu để lockfile, CI và `test:integration` ổn định
trước khi code dùng chúng; không đợi tới P4.4/P4.7 mới thêm dep (tránh đổi
lockfile giữa milestone). Code P4.1 chưa import hai dep này — chỉ ghim phiên
bản.

SCADA đích đã có đáp án 2026-12-01 23:52 (docs/OWNER-INBOX.md/X-005, đính
chính Q1): **cả OPC UA và S7 comm** — công ty hiện dùng S7 comm, migrate dần
sang OPC UA cho digital twin. M4 làm OPC UA trước theo plan; S7 thuộc phạm vi
M5, không thuộc M4 (tier C4 trong plan coi như đã có đáp án). ADR này chỉ
quyết cho OPC UA; S7comm cần ADR riêng ở M5.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **node-opcua 2.189.0** (đề xuất) | Thư viện OPC UA đầy đủ nhất cho Node (server + client + chứng chỉ + security policy); MIT; cộng đồng lớn, release đều | Gói lớn (nhiều transitive dep); API rộng, cần wrapper mỏng ở `packages/comms` để không rò API hãng ra ngoài | Thấp — chuẩn ngành cho OPC UA trên Node; đã có từ lâu (> 14 ngày) |
| B. Tự viết OPC UA tối thiểu | Không thêm dep | Giao thức OPC UA (binary + security + session + subscription) quá lớn để tự viết đúng; chứng chỉ/bảo mật dễ sai im lặng — vi phạm nguyên tắc "không im lặng" | Cao — không chấp nhận được |
| C. open62541 (C) qua binding | Stack OPC UA chuẩn công nghiệp | Cần build native/binding, không hợp toolchain TypeScript hiện tại; không có package Node chính thức | Trung bình — phức tạp vận hành |
| D. **dompurify 3.4.15** (đề xuất, cho HMI) | Chuẩn sanitize HTML/SVG (dùng rộng rãi); allowlist rõ ràng; đã có sẵn trong cây (transitive qua monaco-editor) nên không thêm mã mới | Cần jsdom khi chạy ở Node (server-side render/preview); ở browser dùng trực tiếp | Thấp — đưa transitive thành direct để version rõ ràng |
| E. sanitize-html thay dompurify | API đơn giản | Nặng hơn, ít tối ưu cho SVG; cộng đồng nhỏ hơn cho trường hợp HMI | Thấp — không có lợi hơn D |
| F. Tự viết allowlist sanitize | Không thêm dep | Dễ sót vector XSS (thuộc tính/event handler SVG); phải tự duy trì | Cao — không chấp nhận được cho HMI |

## Quyết định

Ghim chính xác ở root `package.json` devDependencies (theo mẫu `yaml`/
`exceljs` đã có — dep dùng chung cho tooling/test, chưa thuộc package nào):

- `node-opcua`: `2.189.0` (MIT, kiểm bằng `npm view` 2026-12-01)
- `dompurify`: `3.4.15` (MPL-2.0 OR Apache-2.0; đã có trong lockfile qua
  monaco-editor — giữ nguyên 3.4.15 để giảm churn, P4.7 có thể nâng)

KHÔNG thêm dependency nào khác ở P4.1. P4.4 chuyển `node-opcua` vào
`packages/comms` dependencies; P4.7 chuyển `dompurify` vào `packages/hmi`
dependencies (và xóa khỏi root khi không còn dùng chung).

## Hệ quả

- Tốt: lockfile ổn định từ đầu M4; CI cài được cả hai dep trước khi code
  dùng; giấy phép tương thích UNLICENSED (MIT + MPL-2.0/Apache-2.0, không
  copyleft).
- Xấu: `pnpm install` nặng thêm (node-opcua nhiều transitive dep); dung
  lượng `node_modules` tăng — chấp nhận được, CI cache pnpm lo.
- Rủi ro cần theo dõi: CVE của node-opcua/dompurify (đặc biệt dompurify —
  lỗi sanitize = XSS); P4.4/P4.7 rà lại phiên bản trước khi dùng thật và ghi
  vào STATE. API node-opcua không được rò ra ngoài `packages/comms`
  (wrapper mỏng, xem AMENDMENTS B7).
- S7comm (M5) chưa chọn thư viện — quyết riêng ở M5, không thuộc ADR này.
