# examples/pid-loop — vòng kín PID_SIM (P6.2.2)

Vòng điều khiển mô phỏng: `PID_SIM` (Kp=2, Ti=5s, Auto, reverse-acting)
điều khiển plant bậc nhất tau=10s viết trong SCL, SP=50, PV khởi 0,
scan 100ms. PV hội tụ về 50 và Out về 50 (đáp ứng bước, kiểm bằng test
vòng kín ở `packages/runtime-iec/src/std/pid.test.ts` + record-replay
hash ở `apps/cli/src/commands/run-record-replay.test.ts`).

Chạy: `pnpm vcs run examples/pid-loop --until 60s --hash` (PV_VAL gần 50).
PID_SIM là mô phỏng đơn giản hóa của VCS, không phải PID_Compact hãng —
khác biệt ở docs/semantics.md/§25.
