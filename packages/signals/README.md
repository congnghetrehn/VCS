# @vcs/signals

Primitive tín hiệu tất định cho M8 rehearsal (P8.0a, tier-C A).
Package thuần: không I/O, không `Date.now`/`Math.random`, thời gian là
sim time, không ghi PLC/TagDB.

- 12 primitive + compose sum/product/chain/follow (`createPrimitive`).
- `gaussianCosOnly`: sigma=0 không gọi rand, sigma>0 đúng 2 rand/mẫu,
  `u1 = 1 - rand()`, bỏ spare. Legacy M2 `rngGaussian` (giữ spare) ở
  plant là đường riêng, không gộp.
- Lag `firstOrderLag`: mẫu k=0 xuất y0 trước update; buffer/y0 khai
  tường minh, thiếu là lỗi SGN-E002.
- Child seed `hash(parentSeed, sourceId)`: thêm/bớt source khác không
  đổi dãy source cũ. Snapshot canonical `vcs.signalState/1` + rewind.
- Golden tính tay: `golden/primitives.json` (commit trước code).
- Kết quả phase: `docs/reports/P8.0a-a1-result.md`; ngữ nghĩa:
  `docs/semantics.md` mục Signal primitives.
