# Fixture tổng hợp PID_Compact (P6.2.2)

Fixture TỔNG HỢP do VCS tự viết để kiểm đường alias `PID_Compact` →
`PID_SIM` + cảnh báo `PID-W001` ở SCL/LAD/SimaticML. **Chưa có mẫu TIA
thật**: `docs/facts/` không có tài liệu PID_Compact, nên tên tham số,
layout DB và hành vi hãng đều UNVERIFIED — fixture này chỉ dùng
interface PID_SIM của VCS (docs/specs/M6-webapp-spec.md/§8.5,
docs/semantics.md/§25), không tuyên bố khớp chương trình TIA thật.

- `pid.scl` — DATA_BLOCK instance `PID_Compact` + OB gọi với tham số
  interface PID_SIM.
- `pid.lad.json` — LAD FB static kiểu `PID_Compact` + box `PID_Compact`.
- `pid-instance-db.xml` — SimaticML InstanceDB `InstanceOfName=PID_Compact`
  (hình dạng XML theo fixture SimaticML hiện có của repo, nội dung tổng hợp).
