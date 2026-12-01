// Test isolation + checkpoint/restore + teardown — @vcs/testing (M3 §6.2, P3.3).
// Mọi bảng thời gian tính tay từ spec trước khi code.

import { describe, expect, it } from 'vitest';

import { runYaml, traceEventsOf } from './executor-helpers.js';

const SETUP = `setup:
  - set: { STOP_OK: true, PERM: true }
`;

describe('checkpoint / restore', () => {
  it('checkpoint lúc đang chạy, inject, restore → về trạng thái đang chạy', async () => {
    const { result } = await runYaml(`${SETUP}id: T_checkpoint_restore
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - checkpoint: cp_running
  - inject: { equipment: M01, fault: overload }
  - expect: [{ within: 100ms, assert: "RUN_CMD == false and FAULT_LAMP == true" }]
  - restore: cp_running
  - expect: [{ assert: "FAULT_LAMP == false and RUN_CMD == true" }]
`, { traceTags: ['FAULT_LAMP', 'RUN_CMD'] });
    expect(result.status).toBe('PASS');
    expect(result.expectations.map((e) => e.status)).toEqual(['pass', 'pass']);
    expect(result.expectations[0]?.armedAtMs).toBe(520);
    expect(result.expectations[0]?.timeToMs).toBe(0);
    expect(result.expectations[1]?.armedAtMs).toBe(530);
    expect(traceEventsOf(result, 'FAULT_LAMP')).toEqual([
      { t: 0, value: false },
      { t: 520, value: true },
      { t: 530, value: false },
    ]);
    expect(traceEventsOf(result, 'RUN_CMD')).toEqual([
      { t: 0, value: true },
      { t: 520, value: false },
      { t: 530, value: true },
    ]);
  });

  it('checkpoint cùng tên ghi đè: restore lấy checkpoint sau (đã trip)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_checkpoint_overwrite
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - checkpoint: cp
  - inject: { equipment: M01, fault: overload }
  - wait: 10ms
  - checkpoint: cp
  - restore: cp
  - expect: [{ assert: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.armedAtMs).toBe(530);
  });

  it('checkpoint giữ trạng thái lỗi: clear + reset xong, restore → lỗi quay lại', async () => {
    const { result } = await runYaml(`${SETUP}id: T_checkpoint_fault
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - inject: { equipment: M01, fault: overload }
  - checkpoint: cp_tripped
  - clearFault: all
  - controller: { action: reset }
  - wait: 100ms
  - expect: [{ assert: "FAULT_LAMP == false" }]
  - wait: 10ms
  - restore: cp_tripped
  - expect: [{ assert: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations.map((e) => e.status)).toEqual(['pass', 'pass']);
    expect(result.expectations[0]?.armedAtMs).toBe(620);
    expect(result.expectations[1]?.armedAtMs).toBe(630);
  });

  it('hai checkpoint: restore checkpoint đầu (RUN_FB vẫn 0 — chưa chạy)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_checkpoint_first
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - checkpoint: cp0
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - checkpoint: cp1
  - inject: { equipment: M01, fault: overload }
  - expect: [{ within: 100ms, assert: "FAULT_LAMP == true" }]
  - restore: cp0
  - expect: [{ assert: "RUN_FB == false" }]
`, { traceTags: ['RUN_FB'] });
    expect(result.status).toBe('PASS');
    expect(result.expectations.map((e) => e.status)).toEqual(['pass', 'pass']);
    expect(result.expectations[1]?.armedAtMs).toBe(530);
    expect(traceEventsOf(result, 'RUN_FB')).toEqual([
      { t: 0, value: false },
      { t: 510, value: true },
      { t: 520, value: false }, // trip ở bước 520 (restore ở 530 giữ nguyên false)
    ]);
  });

  it('restore trong teardown: về trạng thái đang chạy; expect teardown bị bỏ qua', async () => {
    const { result } = await runYaml(`${SETUP}id: T_restore_teardown
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - checkpoint: cp_running
  - inject: { equipment: M01, fault: overload }
  - expect: [{ within: 100ms, assert: "RUN_CMD == false and FAULT_LAMP == true" }]
teardown:
  - restore: cp_running
  - expect: [{ assert: "RUN_CMD == true" }]
`, { traceTags: ['RUN_CMD'] });
    expect(result.status).toBe('PASS');
    expect(result.expectations).toHaveLength(1);
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.steps.some((s) => s.kind === 'restore' && s.t === 530)).toBe(true);
    expect(traceEventsOf(result, 'RUN_CMD')).toEqual([
      { t: 0, value: true },
      { t: 520, value: false },
      { t: 530, value: true },
    ]);
  });
});

describe('teardown', () => {
  it('teardown luôn chạy cả khi test FAIL', async () => {
    const { result } = await runYaml(`${SETUP}id: T_teardown_on_fail
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ assert: "RUN_FB == true" }]
teardown:
  - set: { START_PB: false }
  - log: "dọn dẹp sau fail"
`);
    expect(result.status).toBe('FAIL');
    expect(result.simDurationMs).toBe(10);
    expect(result.steps.map((s) => `${String(s.t)}:${s.kind}`)).toEqual([
      '0:set',
      '0:pulse',
      '0:expect',
      '10:set',
      '10:log',
    ]);
  });

  it('teardown wait được chờ đủ (100ms) rồi mới set', async () => {
    const { result } = await runYaml(`id: T_teardown_wait
steps:
  - pulse: { tag: START_PB, ms: 100 }
teardown:
  - wait: 100ms
  - set: { START_PB: false }
`);
    expect(result.status).toBe('PASS');
    expect(result.simDurationMs).toBe(100);
    expect(result.steps.some((s) => s.t === 100 && s.kind === 'set')).toBe(true);
  });

  it('expect trong teardown bị bỏ qua (không vào kết quả)', async () => {
    const { result } = await runYaml(`id: T_teardown_expect_skip
steps:
  - pulse: { tag: START_PB, ms: 100 }
teardown:
  - expect: [{ assert: "RUN_CMD == true" }]
  - set: { START_PB: false }
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations).toEqual([]);
    expect(result.steps.some((s) => s.kind === 'expect' && s.summary.includes('bỏ qua'))).toBe(true);
    expect(result.steps.some((s) => s.t === 0 && s.kind === 'set')).toBe(true);
  });
});

describe('isolation', () => {
  it('baseline: test sau thấy trạng thái baseline, không thấy test trước', async () => {
    const first = await runYaml(`id: T_iso_a
steps:
  - set: { START_PB: true }
`);
    const { result } = await runYaml(`id: T_iso_b
steps:
  - expect: [{ assert: "START_PB == false" }]
`, { executor: first.executor, sim: first.sim });
    expect(first.result.status).toBe('PASS');
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
  });

  it('isolation none: test sau thấy trạng thái test trước để lại', async () => {
    const first = await runYaml(`id: T_iso_a
steps:
  - set: { START_PB: true }
`);
    const { result } = await runYaml(`id: T_iso_none_b
isolation: none
steps:
  - expect: [{ assert: "START_PB == true" }]
`, { executor: first.executor, sim: first.sim });
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
  });

  it('isolation reset: resetAll + warmup → về trạng thái đầu', async () => {
    const first = await runYaml(`id: T_iso_a
steps:
  - set: { START_PB: true }
`);
    const { result } = await runYaml(`id: T_iso_reset_b
isolation: reset
steps:
  - expect: [{ assert: "START_PB == false" }]
`, { executor: first.executor, sim: first.sim });
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
  });

  it('baseline warmup 1000ms chạy trước T0 (startSimMs = 1000)', async () => {
    const { result } = await runYaml(`id: T_baseline_warmup
steps:
  - expect: [{ assert: "RUN_CMD == false" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.startSimMs).toBe(1000);
  });

  it('baseline: test 2 sau test 1 (motor đang chạy) thấy STOPPED — snapshot không trôi (P3.6)', async () => {
    // Hồi quy: PlantEngine.restore từng gán tham chiếu state của snapshot làm
    // live state — test 1 chạy motor tới RUNNING làm snapshot baseline "trôi"
    // theo, restore lần 2 khôi phục nhầm RUNNING (runFb bật ngay t=0).
    const first = await runYaml(`${SETUP}id: T_base_first
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - expect: [{ assert: "RUN_FB == true" }]
`);
    expect(first.result.status).toBe('PASS');
    const { result } = await runYaml(`setup:
  - set: { STOP_OK: false, PERM: true }
id: T_base_second
steps:
  - log: "state=\${@M01.state} runFb=\${RUN_FB}"
  - expect: [{ never: "$M01.runFb == true", for: 2s }]
`, { executor: first.executor, sim: first.sim });
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.resolvedAtMs).toBe(2000);
  });
});
