# `@vcs/analysis` (M6, P6.1.1)

- Lõi thuần reference graph + rename preview (docs/specs/M6-webapp-spec.md/§7.4):
  đầu vào là snapshot file dự án `{path, text}[]`, không đọc đĩa/mạng/đồng hồ.
  Chỉ import `schemas`, `expr` (ép bằng dependency-cruiser, rule `analysis-deps`).
- Cạnh `refersTo` chỉ từ cấu trúc đã parse (YAML/JSON AST, expr AST, token
  symbol SCL có nháy); không regex text tự do. Tham chiếu không chắc chắn
  (symbol PLC lạ, vị trí sửa không xác định) là cảnh báo riêng `REF-W*`,
  không tạo cạnh treo chắc chắn và không sửa im lặng khi rename.
- Rename ở đây chỉ là **preview** (edit span + diff + nội dung mới dự kiến);
  ghi giao dịch/audit/undo ở biên I/O (server/CLI). File sinh tự động
  (`tests/generated/**`) không sửa qua rename — chặn `REF-E006`, sinh lại
  từ nguồn.
- Tất định (docs/AMENDMENTS.md/F12): package nằm trong CORE_FILES của lint
  (cấm thời gian/ngẫu nhiên thật).
- Lõi sổ nguồn thuần (P6.1.2, §7.1): parse/serialize `sources/sources.yaml`
  tất định + tính stale/error từ hash biên I/O cấp; không đọc đĩa/đồng hồ.
  Ghi giao dịch/audit ở server/CLI.
- Lõi nhất quán A/B/C thuần (P6.1.3, §7.3): khớp khóa tên chuẩn hóa,
  so địa chỉ cấu trúc/kiểu/range/đơn vị/mô tả; địa chỉ cấu trúc do
  adapter server dựng từ XML gốc, lõi không import vendor.
- Lõi topology thuần (P6.1.4, §7.2): validate TOP-*/ancestors/gợi ý cạnh
  C&E+link+tên kèm bằng chứng/layout material/serialize tất định
  `plant/topology.yaml`; graph quét node/from/to/viaTag để rename cập nhật.
  Sequence chưa có schema file — chỉ điểm cắm đầu vào, không bịa định dạng.
- Lõi design review thuần (P6.1.5, §7.5): DR-001…012 trên C&E normalized +
  topology/equipment/tags; sequence chỉ điểm cắm đầu vào (schema
  sequences/*.yaml thuộc M6.3, DR-010/011 not-run tường minh ở biên).
  Acceptance ở `tests/design-review.yaml`, subject cấu trúc để rename quét;
  finding đã chấp nhận không vào Problems, CE-W001/W003 khử trùng với
  DR-001/002.
- Lõi bố cục Run console thuần (P6.2.3, §8.2): parse/serialize
  `run/layouts.yaml` v1 tất định + validate tham chiếu treo REF-E001;
  graph quét tag/equipment/expr trong layouts để rename cập nhật.
- Lõi sequence thuần (P6.3.2, §9.4): loader/validate/serialize giữ thứ
  tự khai báo/hash `sequences/*.yaml`, kiểm equipment/tag/expr +
  bindings groups; graph quét sequence + bindings groups để rename
  equipment/tag cập nhật; topology suggest chỉ từ materialPath.
- Lõi equivalence thuần (P6.3.11, §9.7): schema/validate định nghĩa
  `verify/equivalence/*.yaml` + so sánh trace hai phía
  identical/time-shift/value-diff/missing, dung sai analog/thời
  gian, warmup, ZOH, tagMap, điểm/verdict/chấp nhận — tất định,
  chỉ import schemas/expr, không đọc đĩa/mạng/đồng hồ.
