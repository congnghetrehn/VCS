# `@vcs/fat` (M6, P6.3.7)

- Lõi thuần FAT/SAT/loop-check (docs/specs/M6-webapp-spec.md/§9.8, §9.10):
  schema strict procedure `fat/procedures/*.yaml` + punch config
  `fat/punch.yaml`, validate tham chiếu treo, expand auto→bước con, FSM
  phiên/punch, cổng hoàn tất/ký, measure kết luận, gate-rule tập đóng
  (không eval), deviation lõi. Không I/O/đồng hồ/ngẫu nhiên; biên
  server/CLI cấp test/set/requirement index, run, punch counts, thời gian.
- Chỉ import `schemas` (ép dependency-cruiser rule `fat-deps`); nằm trong
  CORE_FILES lint tất định (docs/AMENDMENTS.md/F12).
- Bất biến chỉ-thêm nằm ở DB trigger + service; lõi chỉ quyết định luật,
  không tự ghi. Mọi từ chối là Diagnostic FAT-*/PUN-* có hướng sửa.
