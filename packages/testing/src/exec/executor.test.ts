// Test executor — @vcs/testing (M3 §4 + §6, P3.3).
// Mọi bảng thời gian tính tay từ spec trước khi code (AGENTS.md §6).
// Golden §6.5 viết TRƯỚC executor (red → green).

import { describe, expect, it } from 'vitest';

import { runYaml, traceEventsOf } from './executor-helpers.js';

/** YAML §6.5 nguyên văn (M3-test-automation-spec.md/§6.5) + setup bắt buộc:
 * STOP_OK/PERM là NC/permissive — mặc định false trong tags.yaml của
 * example (xem host.test.ts: "test phải set true"), không có `initial`.
 * Bảng §6.5 ngầm giả định permissive đã đóng (motor khởi động được ở
 * t=0) nên test cần setup đóng chúng trước pulse; setup chạy ở đầu bước
 * t=0, trước pulse, nên các mốc t của bảng không đổi. Thiếu sót này của
 * spec đã ghi OQ-407 (SCR, tier B). */
const GOLDEN_YAML = `id: MI_overload_trip
title: Overload khi đang chạy → RUN_CMD về 0 và FAULT_LAMP lên
requirement: [FAT-1.1]
setup:
  - set: { STOP_OK: true, PERM: true }
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - inject: { equipment: M01, fault: overload }
  - expect:
      - within: 100ms
        assert: "RUN_CMD == false and FAULT_LAMP == true"
`;

describe('golden §6.5 MI_overload_trip', () => {
  it('tái hiện đúng bảng §6.5 (từng mốc thời gian)', async () => {
    const { result } = await runYaml(GOLDEN_YAML, {
      traceTags: ['START_PB', 'RUN_CMD', 'RUN_FB', 'FAULT_LAMP', 'OVL_OK'],
    });

    expect(result.status).toBe('PASS');
    expect(result.id).toBe('MI_overload_trip');
    expect(result.requirement).toEqual(['FAT-1.1']);
    // t=510 plant RUNNING, WAIT_COND thoát; t=520 inject + expect armed.
    expect(result.simDurationMs).toBe(520);
    expect(result.startSimMs).toBe(1000); // warmup baseline 1000 ms
    expect(result.endSimMs).toBe(1520);

    // Kỳ vọng duy nhất: within armed 520, pass ngay cuối bước 520.
    expect(result.expectations).toHaveLength(1);
    const exp = result.expectations[0];
    expect(exp).toBeDefined();
    expect(exp?.id).toBe('MI_overload_trip#1');
    expect(exp?.kind).toBe('within');
    expect(exp?.status).toBe('pass');
    expect(exp?.armedAtMs).toBe(520);
    expect(exp?.resolvedAtMs).toBe(520);
    expect(exp?.deadlineMs).toBe(620);
    expect(exp?.timeToMs).toBe(0);

    // Trace theo bảng §6.5 (delta-encoded, t tương đối).
    expect(traceEventsOf(result, 'START_PB')).toEqual([
      { t: 0, value: true },
      { t: 100, value: false },
    ]);
    expect(traceEventsOf(result, 'RUN_CMD')).toEqual([
      { t: 0, value: true },
      { t: 520, value: false },
    ]);
    expect(traceEventsOf(result, 'RUN_FB')).toEqual([
      { t: 0, value: false },
      { t: 510, value: true },
      { t: 520, value: false },
    ]);
    expect(traceEventsOf(result, 'FAULT_LAMP')).toEqual([
      { t: 0, value: false },
      { t: 520, value: true },
    ]);
    expect(traceEventsOf(result, 'OVL_OK')).toEqual([
      { t: 0, value: true },
      { t: 520, value: false },
    ]);

    // StepLog: setup (đóng permissive) + pulse + wait + inject + expect.
    expect(result.steps.map((s) => `${String(s.t)}:${s.kind}`)).toEqual([
      '0:set',
      '0:pulse',
      '0:wait',
      '520:inject',
      '520:expect',
    ]);
    expect(result.steps.every((s) => s.ok)).toBe(true);
    expect(result.trace.truncated).toBe(false);
  });
});

describe('timeline (mỗi test có bảng tính tay)', () => {
  /** Setup đóng permissive (xem chú thích golden). */
  const SETUP = `setup:
  - set: { STOP_OK: true, PERM: true }
`;

  it('wait 510ms → assert RUN_FB đúng ở cuối bước 510 (pass)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_wait_510
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: 510ms
  - expect: [{ assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations).toHaveLength(1);
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.armedAtMs).toBe(510);
    expect(result.expectations[0]?.resolvedAtMs).toBe(510);
  });

  it('wait 500ms → assert RUN_FB sai ở cuối bước 500 (fail, chứng minh wait chính xác từng bước)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_wait_500
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: 500ms
  - expect: [{ assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.status).toBe('fail');
    expect(result.expectations[0]?.armedAtMs).toBe(500);
    expect(result.expectations[0]?.resolvedAtMs).toBe(500);
  });

  it('wait until timeout (fail) → FAIL + TS-F001, kết thúc ở deadline', async () => {
    const { result } = await runYaml(`id: T_wait_timeout_fail
steps:
  - wait: { until: "RUN_FB == true", timeout: 100ms }
`);
    expect(result.status).toBe('FAIL');
    expect(result.error?.code).toBe('TS-F001');
    expect(result.simDurationMs).toBe(100);
    expect(result.steps.map((s) => `${String(s.t)}:${s.kind}:${String(s.ok)}`)).toEqual([
      '0:wait:true',
      '100:wait:false',
    ]);
  });

  it('wait until timeout (continue) → StepLog ok:false, test tiếp tục và pass', async () => {
    const { result } = await runYaml(`id: T_wait_timeout_continue
steps:
  - wait: { until: "RUN_FB == true", timeout: 100ms, onTimeout: continue }
  - expect: [{ assert: "RUN_CMD == false" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.armedAtMs).toBe(110);
    expect(result.steps.some((s) => s.t === 100 && s.kind === 'wait' && !s.ok)).toBe(true);
  });

  it('within: RUN_FB đúng ở 510 trong cửa sổ 600 → pass, timeToMs 510', async () => {
    const { result } = await runYaml(`${SETUP}id: T_within_time
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ within: 600ms, assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.armedAtMs).toBe(0);
    expect(e?.resolvedAtMs).toBe(510);
    expect(e?.deadlineMs).toBe(600);
    expect(e?.timeToMs).toBe(510);
  });

  it('within: không bao giờ đúng → fail tại deadline', async () => {
    const { result } = await runYaml(`id: T_within_expire
steps:
  - expect: [{ within: 100ms, assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('FAIL');
    const e = result.expectations[0];
    expect(e?.status).toBe('fail');
    expect(e?.resolvedAtMs).toBe(100);
  });

  it('within + notBefore: đúng sớm (510 < 550) → fail tại 510', async () => {
    const { result } = await runYaml(`${SETUP}id: T_within_notbefore_early
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ within: 600ms, notBefore: 550ms, assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.status).toBe('fail');
    expect(result.expectations[0]?.resolvedAtMs).toBe(510);
  });

  it('within + notBefore: đúng ở 510 ≥ 500 → pass', async () => {
    const { result } = await runYaml(`${SETUP}id: T_within_notbefore_ok
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ within: 600ms, notBefore: 500ms, assert: "RUN_FB == true" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.timeToMs).toBe(510);
  });

  it('never (thường): không vi phạm → pass khi test kết thúc', async () => {
    const { result } = await runYaml(`${SETUP}id: T_never_pass
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: 600ms
  - expect: [{ never: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.armedAtMs).toBe(600);
    expect(e?.resolvedAtMs).toBe(600);
  });

  it('never: vi phạm ở 520 (sau inject) → fail tại 520', async () => {
    const { result } = await runYaml(`${SETUP}id: T_never_fail
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - inject: { equipment: M01, fault: overload }
  - expect: [{ never: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.status).toBe('fail');
    expect(result.expectations[0]?.resolvedAtMs).toBe(520);
  });

  it('never + for 100ms: hết cửa sổ, không vi phạm → pass tại 100', async () => {
    const { result } = await runYaml(`${SETUP}id: T_never_for
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ never: "FAULT_LAMP == true", for: 100ms }]
  - wait: 600ms
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.armedAtMs).toBe(0);
    expect(e?.resolvedAtMs).toBe(100);
  });

  it('never + until: until đúng ở 510 → pass tại 510', async () => {
    const { result } = await runYaml(`${SETUP}id: T_never_until
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ never: "FAULT_LAMP == true", until: "RUN_FB == true" }]
  - wait: 600ms
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.resolvedAtMs).toBe(510);
  });

  it('stableFor: giữ đúng 200ms từ 520 → pass tại 720, timeToMs 200', async () => {
    const { result } = await runYaml(`${SETUP}id: T_stablefor_pass
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - expect: [{ stableFor: { assert: "RUN_FB == true", duration: 200ms } }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.armedAtMs).toBe(520);
    expect(e?.resolvedAtMs).toBe(720);
    expect(e?.timeToMs).toBe(200);
  });

  it('stableFor: overload kích ở 600 làm RUN_FB về 0 → fail tại 600', async () => {
    const { result } = await runYaml(`${SETUP}id: T_stablefor_fail
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - inject: { equipment: M01, fault: overload, at: 600ms }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - expect: [{ stableFor: { assert: "RUN_FB == true", duration: 2000ms } }]
`);
    expect(result.status).toBe('FAIL');
    const e = result.expectations[0];
    expect(e?.status).toBe('fail');
    expect(e?.resolvedAtMs).toBe(600);
  });

  it('stableFor không within: sai ngay lần đánh giá đầu → fail tại 0', async () => {
    const { result } = await runYaml(`id: T_stablefor_immediate_fail
steps:
  - expect: [{ stableFor: { assert: "RUN_FB == true", duration: 200ms } }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.resolvedAtMs).toBe(0);
  });

  it('stableFor + within 600: đúng ở 510, giữ 200 → pass tại 710', async () => {
    const { result } = await runYaml(`${SETUP}id: T_stablefor_within
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ stableFor: { assert: "RUN_FB == true", duration: 200ms, within: 600ms } }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.resolvedAtMs).toBe(710);
    expect(e?.timeToMs).toBe(710);
  });

  it('stableFor + within 100: không bao giờ đúng → fail tại 100', async () => {
    const { result } = await runYaml(`id: T_stablefor_within_expire
steps:
  - expect: [{ stableFor: { assert: "RUN_FB == true", duration: 200ms, within: 100ms } }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.resolvedAtMs).toBe(100);
  });

  it('ordered: RUN_CMD@0 rồi RUN_FB@510 → pass tại 510', async () => {
    const { result } = await runYaml(`${SETUP}id: T_ordered_pass
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect:
      - ordered: { events: ["RUN_CMD == true", "RUN_FB == true"], within: 1s }
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.resolvedAtMs).toBe(510);
    expect(e?.timeToMs).toBe(510);
  });

  it('ordered: RUN_FB trước RUN_CMD → fail khi RUN_FB đúng ở 510', async () => {
    const { result } = await runYaml(`${SETUP}id: T_ordered_fail
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect:
      - ordered: { events: ["RUN_FB == true", "RUN_CMD == true"], within: 1s }
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.resolvedAtMs).toBe(510);
  });

  it('ordered strict: hai sự kiện cùng bước 0 → fail tại 0', async () => {
    const { result } = await runYaml(`${SETUP}id: T_ordered_strict
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect:
      - ordered: { events: ["START_PB == true", "RUN_CMD == true"], within: 1s, strict: true }
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations[0]?.resolvedAtMs).toBe(0);
  });

  it('ordered không strict: hai sự kiện cùng bước 0 → pass tại 0', async () => {
    const { result } = await runYaml(`${SETUP}id: T_ordered_nonstrict
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect:
      - ordered: { events: ["START_PB == true", "RUN_CMD == true"], within: 1s }
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.resolvedAtMs).toBe(0);
    expect(result.expectations[0]?.timeToMs).toBe(0);
  });

  it('pulse 50ms: nhả đúng ở bước 50 (trace)', async () => {
    const { result } = await runYaml(`id: T_pulse_release
steps:
  - pulse: { tag: START_PB, ms: 50 }
  - wait: 100ms
`, { traceTags: ['START_PB'] });
    expect(result.status).toBe('PASS');
    expect(traceEventsOf(result, 'START_PB')).toEqual([
      { t: 0, value: true },
      { t: 50, value: false },
    ]);
    expect(result.simDurationMs).toBe(100);
  });

  it('set "= expr": đánh giá ở đầu bước', async () => {
    const { result } = await runYaml(`id: T_set_expr
steps:
  - set: { START_PB: "= true" }
  - wait: 100ms
  - set: { START_PB: false }
`, { traceTags: ['START_PB'] });
    expect(result.status).toBe('PASS');
    expect(traceEventsOf(result, 'START_PB')).toEqual([
      { t: 0, value: true },
      { t: 100, value: false },
    ]);
  });

  it('set tag plant-owned → ERROR TS-E010, không chạy', async () => {
    const { result } = await runYaml(`id: T_set_plant_owned
steps:
  - set: { RUN_FB: true }
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E010');
    expect(result.steps).toEqual([]);
  });

  it('set tag PLC-owned → ERROR TS-E011, không chạy', async () => {
    const { result } = await runYaml(`id: T_set_plc_owned
steps:
  - set: { RUN_CMD: true }
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E011');
    expect(result.steps).toEqual([]);
  });

  it('set tag không tồn tại → ERROR TS-E001, không chạy', async () => {
    const { result } = await runYaml(`id: T_set_unknown
steps:
  - set: { NO_SUCH_TAG: true }
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E001');
  });

  it('expect biểu thức không bool → ERROR TS-E005, không chạy', async () => {
    const { result } = await runYaml(`id: T_expect_nonbool
steps:
  - expect: [{ assert: "1 + 1" }]
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E005');
  });

  it('expect tag không tồn tại → ERROR TS-E001, không chạy', async () => {
    const { result } = await runYaml(`id: T_expect_unknown
steps:
  - expect: [{ assert: "NO_SUCH_TAG == true" }]
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E001');
  });

  it('skip: trả SKIP, không chạy bước nào', async () => {
    const { result } = await runYaml(`id: T_skip
skip: "chưa có thiết bị thật"
steps:
  - pulse: { tag: START_PB, ms: 100 }
`);
    expect(result.status).toBe('SKIP');
    expect(result.steps).toEqual([]);
    expect(result.expectations).toEqual([]);
  });

  it('nhiều kỳ vọng: id bước tiếp nối sau id cấp test (1-based)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_multi_expect
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - expect: [{ assert: "RUN_CMD == true" }]
  - wait: { until: "RUN_FB == true", timeout: 2s }
expect:
  - assert: "RUN_CMD == true"
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations.map((e) => e.id)).toEqual([
      'T_multi_expect#2',
      'T_multi_expect#1',
    ]);
    expect(result.expectations.map((e) => e.status)).toEqual(['pass', 'pass']);
    expect(result.expectations[0]?.armedAtMs).toBe(0);
    expect(result.expectations[1]?.armedAtMs).toBe(520);
  });

  it('assert fail không chặn: test tiếp tục, kỳ vọng sau vẫn pass', async () => {
    const { result } = await runYaml(`${SETUP}id: T_assert_fail_continue
steps:
  - expect: [{ assert: "RUN_FB == true" }]
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - expect: [{ assert: "RUN_CMD == true" }]
`);
    expect(result.status).toBe('FAIL');
    expect(result.expectations.map((e) => e.status)).toEqual(['fail', 'pass']);
    expect(result.expectations[0]?.resolvedAtMs).toBe(0);
    expect(result.expectations[1]?.armedAtMs).toBe(520);
  });

  it('force input: PLC thấy START_PB (TagDB không đổi) → RUN_CMD lên', async () => {
    const { result } = await runYaml(`${SETUP}id: T_force_input
steps:
  - force: { START_PB: true }
  - wait: 100ms
  - expect: [{ assert: "RUN_CMD == true" }]
  - unforce: [START_PB]
`, { traceTags: ['START_PB', 'RUN_CMD'] });
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(traceEventsOf(result, 'START_PB')).toEqual([{ t: 0, value: false }]);
    expect(traceEventsOf(result, 'RUN_CMD')).toEqual([{ t: 0, value: true }]);
  });

  it('controller stop/start: dừng → RUN_CMD 0, khởi động lại → RUN_CMD 1 (seal giữ)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_controller_stop_start
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - controller: { action: stop }
  - expect: [{ assert: "RUN_CMD == false" }]
  - wait: 100ms
  - controller: { action: start }
  - wait: 100ms
  - expect: [{ assert: "RUN_CMD == true" }]
`);
    expect(result.status).toBe('PASS');
    expect(result.expectations.map((e) => e.status)).toEqual(['pass', 'pass']);
    expect(result.expectations[0]?.armedAtMs).toBe(520);
    expect(result.expectations[1]?.armedAtMs).toBe(720);
  });

  it('inject preset noRunFeedback: TON 3s → FAULT_LAMP ở 3520, timeToMs 3000', async () => {
    const { result } = await runYaml(`${SETUP}id: T_inject_preset
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - inject: { equipment: M01, preset: noRunFeedback }
  - expect: [{ within: 4s, assert: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.resolvedAtMs).toBe(3520);
    expect(e?.timeToMs).toBe(3000);
  });

  it('inject signal stuck runFb=false: TON 3s → FAULT_LAMP ở 3520', async () => {
    const { result } = await runYaml(`${SETUP}id: T_inject_signal
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: { until: "RUN_FB == true", timeout: 2s }
  - inject: { equipment: M01, signal: runFb, type: stuck, params: { value: false } }
  - expect: [{ within: 4s, assert: "FAULT_LAMP == true" }]
`);
    expect(result.status).toBe('PASS');
    const e = result.expectations[0];
    expect(e?.status).toBe('pass');
    expect(e?.resolvedAtMs).toBe(3520);
    expect(e?.timeToMs).toBe(3000);
  });

  it('unforce tag chưa force: no-op, không lỗi', async () => {
    const { result } = await runYaml(`id: T_unforce_noop
steps:
  - unforce: [START_PB]
  - expect: [{ assert: "RUN_CMD == false" }]
`);
    expect(result.status).toBe('PASS');
  });

  it('controller id lạ → ERROR TS-E001 ở runtime', async () => {
    const { result } = await runYaml(`id: T_controller_unknown
steps:
  - controller: { id: NO_SUCH_PLC, action: stop }
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E001');
    expect(result.steps).toEqual([]);
  });

  it('restore checkpoint chưa tạo → ERROR TS-E001 ở compile', async () => {
    const { result } = await runYaml(`id: T_restore_unknown
steps:
  - restore: no_such_cp
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E001');
  });

  it('inject preset kèm at → ERROR TS-E006 ở compile', async () => {
    const { result } = await runYaml(`id: T_preset_at
steps:
  - inject: { equipment: M01, preset: noRunFeedback, at: 100ms }
`);
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-E006');
  });

  it('trace delta: chỉ ghi khi đổi', async () => {
    const { result } = await runYaml(`${SETUP}id: T_trace_delta
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - wait: 600ms
`, { traceTags: ['START_PB', 'RUN_CMD', 'RUN_FB'] });
    expect(result.status).toBe('PASS');
    expect(traceEventsOf(result, 'START_PB')).toEqual([
      { t: 0, value: true },
      { t: 100, value: false },
    ]);
    expect(traceEventsOf(result, 'RUN_CMD')).toEqual([{ t: 0, value: true }]);
    expect(traceEventsOf(result, 'RUN_FB')).toEqual([
      { t: 0, value: false },
      { t: 510, value: true },
    ]);
    expect(result.simDurationMs).toBe(600);
  });

  it('log nội suy ${...} ở pha hành động (trước scan)', async () => {
    const { result } = await runYaml(`${SETUP}id: T_log_interp
steps:
  - pulse: { tag: START_PB, ms: 100 }
  - log: "START_PB=\${START_PB}, RUN_CMD=\${RUN_CMD}"
`);
    expect(result.status).toBe('PASS');
    const logStep = result.steps.find((s) => s.kind === 'log');
    expect(logStep?.summary).toBe('START_PB=true, RUN_CMD=false');
  });

  it('vượt maxSimTimeMs → ERROR TS-R001', async () => {
    const { result } = await runYaml(`id: T_maxsim
steps:
  - wait: { until: "RUN_FB == true", timeout: 2s }
`, { maxSimTimeMs: 100 });
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-R001');
    expect(result.simDurationMs).toBe(110);
  });

  it('vượt maxWallTimeMs (đồng hồ tiêm) → ERROR TS-R002', async () => {
    let calls = 0;
    const wallNow = (): number => {
      calls += 1;
      return calls === 1 ? 0 : 70000;
    };
    const { result } = await runYaml(`id: T_wall_limit
steps:
  - wait: 100ms
`, { wallNow });
    expect(result.status).toBe('ERROR');
    expect(result.error?.code).toBe('TS-R002');
  });
});
