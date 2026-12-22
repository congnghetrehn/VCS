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
  không tự ghi. Mọi từ chối là Diagnostic FAT-*/PUN-*/LOOP-* có hướng sửa. P6.3.10: bước kind:loop strict + sinh checklist từ signal.kind/equipment + dung sai/kết luận điểm kiểm trong loopcheck.ts; thiếu scaling = UNBOUND không pass, thiếu polarity giả định NO lộ rõ LOOP-W003, không tự force DO/AO ở lõi.
