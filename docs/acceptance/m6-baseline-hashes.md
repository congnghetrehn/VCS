# Baseline hash trước M6 — TraceHasher của 3 ví dụ

## Mục lục

- [Bất biến](#bất-biến)
- [Mốc chạy và lý do chọn](#mốc-chạy-và-lý-do-chọn)
- [Kết quả đo](#kết-quả-đo)
- [Test hồi quy](#test-hồi-quy)
- [Giới hạn của bằng chứng này](#giới-hạn-của-bằng-chứng-này)

## Bất biến

**M6 không được đổi `TraceHasher` của `examples/hello-tags`,
`examples/motor-interlock` và `examples/crusher-sequence` ở mốc dưới đây**
(docs/specs/M6-webapp-spec.md/§19 mục 5). Hash đổi nghĩa là ngữ nghĩa mô
phỏng, thứ tự bước, mã hóa trace hoặc nội dung ví dụ đã đổi — phải điều tra
nguyên nhân gốc và báo rõ; **không sửa giá trị ghim trong test/file này cho
test xanh** (AGENTS.md/§6, §11). Nếu một thay đổi ngữ nghĩa có chủ đích được
chủ sản phẩm duyệt (tầng C), cập nhật file này + test trong cùng PR và ghi
lý do, ngày, quyết định.

## Mốc chạy và lý do chọn

- Lệnh chuẩn (từ gốc repo): `pnpm vcs run examples/<dự-án> --until 5s --hash`.
  Trên VM này `pnpm` trần không có trên PATH nên lệnh đã chạy thật là
  `npx -y pnpm@10.15.0 vcs run examples/<dự-án> --until 5s --hash`
  (cùng pnpm 10.15.0 ghim trong `package.json`).
- Spec M6 và docs/PROMPTS.md không quy định thời lượng cho baseline này.
  Chọn **`--until 5s`** vì: (1) đây là mốc đã ghim từ M0 cho `hello-tags`
  (docs/specs/M0-skeleton-spec.md/§15.6, test trong
  `apps/cli/src/commands/run.test.ts`) nên giá trị cũ kiểm chứng chéo được;
  (2) cùng một thời lượng sim cho cả 3 dự án, dễ so sánh; (3) chạy nhanh
  (hello-tags `stepMs` 10 → 500 bước; motor-interlock và crusher-sequence
  `stepMs` 100 → 50 bước) nên test hồi quy rẻ.
- CLI không có mặc định thời lượng ngầm: thiếu cả `--steps`/`--until`/
  `--scans` thì exit 3 (docs/open-questions.md/OQ-027, `parseRunOptions`
  trong `apps/cli/src/commands/run.ts`). `--hash` in dòng
  `hash: <64 hex>` sau khi chạy.

## Kết quả đo

Đo ngày **2026-12-19** trên commit nền **`890f3d1`** (develop sau PR #152,
gồm PR #150 TONR 16 byte), worktree sạch, sau
`npx -y pnpm@10.15.0 install --frozen-lockfile` (exit 0). Mỗi dự án chạy
**2 lần**, exit 0 cả 6 lần, hash hai lần giống hệt nhau (ĐÃ CHẠY):

| Dự án | Lệnh (nguyên văn, lần 1 và 2 như nhau) | Hash (cả 2 lần) |
|---|---|---|
| `examples/hello-tags` | `npx -y pnpm@10.15.0 vcs run examples/hello-tags --until 5s --hash` | `21096ab25e36d6e3a31850ceccea482a3f58fffedcd67da625eb2cff7e8b1d53` |
| `examples/motor-interlock` | `npx -y pnpm@10.15.0 vcs run examples/motor-interlock --until 5s --hash` | `1159733578d5d9e0ce12397b7a8a6354fea36a9999a77ef4b86f08124b825537` |
| `examples/crusher-sequence` | `npx -y pnpm@10.15.0 vcs run examples/crusher-sequence --until 5s --hash` | `99d5b5d53241eb4162450366f4b58ffcb706708e8d97c6b980b9bb1b0414e375` |

Giá trị `hello-tags` khớp đúng giá trị đã ghim từ M0
(`21096ab2…1d53`, docs/acceptance/M0.md/§15.6) — bằng chứng ngữ nghĩa lõi
không trôi từ M0 tới nền M6 ở mốc này. Giá trị cuối tag quan sát kèm theo:
hello-tags `SCAN_CNT = 500`, `LAMP_AUTO = true`, `LAMP_HEARTBEAT = true`;
motor-interlock mọi output `false`, `OVL_OK = true`; crusher-sequence
63 tag (không in từng tag vì > 50).

## Test hồi quy

`apps/cli/src/commands/run.test.ts`, khối
`vcs run — baseline hash trước M6 (--until 5s --hash)`: 3 test ghim đúng
3 hash trên qua `runCommand` trực tiếp (không spawn shell, đường dẫn dựng
bằng `path.join` nên chạy được ubuntu + windows trong CI). ĐÃ CHẠY
2026-12-19: `vitest run apps/cli/src/commands/run.test.ts -t "baseline hash"`
→ 3 passed, exit 0. Test ghim hash hello-tags cũ (M0 §15.6) giữ nguyên,
không sửa kỳ vọng nào.

## Giới hạn của bằng chứng này

- CHƯA CHẠY trên Windows trong phiên đo này; tính giống hệt Windows/Linux
  của mốc hello-tags đã có bằng chứng CI từ M0 (docs/acceptance/M0.md/§15.6)
  và test hồi quy mới sẽ chạy trong CI cả hai OS từ PR này trở đi.
- Hash ở trạng thái không có đầu vào ngoài (không ai bấm Start) chủ yếu
  ghim chuyển trạng thái ban đầu + timer/heartbeat, không phủ hành vi
  sequence đầy đủ của motor-interlock/crusher-sequence. Phủ hành vi đó
  vẫn dựa vào golden/demo/test hiện có (M1 demo A–D, M3 demo 114/114),
  không phải baseline này. SUY ĐOÁN: nếu sau này cần baseline giàu chuyển
  trạng thái hơn, thêm mốc có kịch bản đầu vào thay vì đổi mốc 5s này.
