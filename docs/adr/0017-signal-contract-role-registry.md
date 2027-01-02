# ADR-0017: Signal contract v1 + role registry r1.0 là nguồn duy nhất cho tín hiệu/slot M7/M8

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)
- [Ghi chú xác minh](#ghi-chú-xác-minh)

- **Trạng thái:** đã chấp nhận triển khai P7.0 (PR #236 đã merge vào `develop`); **chưa ký cổng G7.0**
- **Ngày:** 2027-01-02
- **Người quyết định:** anh Tiến (chủ sản phẩm, chốt phương án A + gật đầu build P7.0, `docs/STATE.md` §105)
- **Người đề xuất:** AI (P7.0-BUILD, Charmy_04; ghi ADR DOC-12-45)
- **Liên quan:** spec M7 §5 + Phụ lục A; `docs/plans/P7.0.md`, `docs/plans/P7.0-BUILD.md`, `docs/signal-contract.md`, `docs/diagnostics.md`, AGENTS §14

## Bối cảnh

M7 element/template và M8 fault-injection/rehearsal cùng cần một hợp đồng tín hiệu và danh mục slot/role chung. Trước P7.0, role sống ở `RoleDef` M2 theo từng model, scaling analog có nguy cơ mỗi phía tiêu thụ tự clamp/gắn thang khác nhau (bài học AF01/OQ-710), và chưa có mã chẩn đoán riêng cho lỗi contract. Bất biến AGENTS §14 yêu cầu một nguồn cho mỗi khái niệm, schema đóng băng chỉ đổi additive có test + migration, twin/preview read-only, không clamp/ghi đè im lặng.

## Các lựa chọn đã xem xét

| Lựa chọn | Ưu | Nhược | Rủi ro |
|---|---|---|---|
| A. **Signal contract v1 + role registry r1.0 trong `@vcs/schemas`** | Một nguồn role/contract/converter/state; fixture synthetic kiểm được; M2 giữ nguyên tên trong `equipment.yaml` qua `modelRoleMap` | Phải duy trì registry/version/migration lâu dài | Đổi nghĩa ID đã phát hành gây lệch âm thầm — cấm bằng D2/`SIG-E015` |
| B. Mỗi phase tự định nghĩa role/scaling riêng | Nhanh lúc đầu | Nhiều nguồn sự thật, twin/fault/training lệch thang | Sai im lặng trong bằng chứng FAT |
| C. Đổi tên thẳng role M2 sang ID mới | Một hệ tên duy nhất | Phá dự án M6 mẫu và baseline hash | Regression diện rộng không cần thiết |

## Quyết định

Chọn A, đúng bản đã merge PR #236 (`docs/signal-contract.md`, `docs/STATE.md` §105):

1. **Role registry r1.0** (`ROLE_REGISTRY_R1`, `registryVersion: 1.0.0` tách khỏi `schemaVersion`) là nguồn duy nhất cho slot/role. Role ID namespaced, healthy role riêng, thêm role tăng minor chỉ ở registry core; đổi nghĩa ID đã phát hành bị cấm (ID mới + deprecated/replacedBy).
2. **Signal contract v1 đóng băng cứng** (strict, `schemaVersion: 1`): thêm trường phải tăng version + migration; extension `mustUnderstand` chưa biết bị từ chối tường minh. Không `invert` ở contract/binding, polarity giữ tham số model M2.
3. **Scaling tường minh qua converter dùng chung** `decodeSignal`/`encodeSignal`: không clamp/extrapolate phía tiêu thụ, raw over-range và identity lệch range bị từ chối bằng mã SIG, không gắn số sai thang im lặng.
4. **Ánh xạ M2** qua `MODEL_ROLE_MAP`/`semanticRoleFor`, gồm `valve.fault` fault-positive → `valve.faultActive`; model tổng quát chưa phân loại → `unclassified`, không đoán role.
5. **State/quality/source** theo profile `unknown` khi thiếu/bad/uncertain, một primary writer theo direction, scene chỉ seed; arbiter runtime thuộc M8.
6. **Diagnostics** `SIG-E001…E015`/`SIG-W002` đăng ký trong catalog `docs/diagnostics.md`, sinh từ catalog, không sửa tay.
7. Element assembly ở P7.0 chỉ identity/machineClass/behavior/mapping + part/sub-slot; element v1 đầy đủ đóng băng cuối P7.1, nameplate/LOTO/checklist thuộc P7.5.

## Hệ quả

- Tốt: P7.1/P7.2 element/template và P8.1 fault-injection có hợp đồng chung để đối chiếu, test fixture synthetic 5 bộ khóa ngữ nghĩa.
- Phải trả giá: mọi role/trường mới đi qua registry/version/migration + test, không thêm tiện tay ở phase tiêu thụ.
- Việc phải làm theo: docs P7.1/P7.2 bổ sung phụ lục B/Help 16 mã SIG đối chiếu exact head; element v1 đóng băng cuối P7.1.
- Cách phát hiện nếu quyết định sai: fixture/golden lệch, dự án M6 mẫu đổi hash baseline qua lớp semantic, hoặc mã SIG phát sinh ngoài catalog.

## Ghi chú xác minh

Giới hạn bằng chứng khi ghi ADR: PR #236 đã merge và `docs/STATE.md` §105 ghi verifier độc lập + CI exact head/Windows dispatch trước merge do Charmy_03 điều phối; **cổng G7.0 chưa ký**, nên ADR này ghi quyết định triển khai đã chấp nhận, không thay hồ sơ cổng G7.0. Kiểm lại khi ký G7.0 và khi element v1 đóng băng cuối P7.1.
