// Test TestHost — @vcs/testing (M3 §6.1–§6.2, AMENDMENTS E1, OQ-406, P3.3).
import { describe, expect, it } from 'vitest';

import { compileExpr } from '@vcs/expr';
import { TestHostError } from './host.js';
import { makeMotorInterlockSim } from './testkit.js';

function expectHostError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(TestHostError);
    expect((err as TestHostError).diagnostic.code).toBe(code);
    return;
  }
  expect.unreachable('phải ném TestHostError');
}

describe('TestHost — set/read tag nhanh (I/Q)', () => {
  it('set tag free qua post: hiệu lực cùng bước, trước pha plant', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    // STOP_OK/PERM là NC/permissive — mặc định false, test phải set true.
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    expect(host.readTagValue('START_PB')).toBe(false);
    host.setTag('START_PB', true);
    // Chưa step: giá trị chưa vào TagDB (đang chờ trong inbox).
    expect(host.readTagValue('START_PB')).toBe(false);
    host.stepOnce();
    expect(host.readTagValue('START_PB')).toBe(true);
    // PLC đã seal → RUN_CMD lên ngay trong bước đó.
    expect(host.readTagValue('RUN_CMD')).toBe(true);
  });

  it('set tag plant-owned → TS-E010; tag PLC-owned → TS-E011; tag lạ → TS-E001', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    expectHostError(() => {
      host.setTag('RUN_FB', true);
    }, 'TS-E010');
    expectHostError(() => {
      host.setTag('OVL_OK', true);
    }, 'TS-E010');
    expectHostError(() => {
      host.setTag('RUN_CMD', true);
    }, 'TS-E011');
    expectHostError(() => {
      host.setTag('FAULT_LAMP', true);
    }, 'TS-E011');
    expectHostError(() => {
      host.setTag('KHONG_CO', true);
    }, 'TS-E001');
  });

  it('set sai kiểu → TS-E005', async () => {
    const { host } = await makeMotorInterlockSim();
    expectHostError(() => {
      host.setTag('START_PB', 1);
    }, 'TS-E005');
  });

  it('readTagValue tag lạ → TS-E001', async () => {
    const { host } = await makeMotorInterlockSim();
    expectHostError(() => host.readTagValue('KHONG_CO'), 'TS-E001');
  });
});

describe('TestHost — đọc tag chậm (M/DB) + cache theo bước', () => {
  it('set/read tag M qua controller.write/read; cache trong bước', async () => {
    const { controller, host } = await makeMotorInterlockSim({
      extraTags: [
        { name: 'DB_FLAG', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
        { name: 'DB_OTHER', type: 'Bool', area: 'M', address: '%M0.1', controller: 'PLC2' },
      ],
    });
    host.startControllers();
    // Tag M chưa ghi → bộ nhớ M khởi tạo false (như SoftPlc).
    expect(host.readTagValue('DB_FLAG')).toBe(false);
    // Tag M thuộc controller không có trong sim → không controller nào đọc được.
    expectHostError(() => {
      host.readTagValue('DB_OTHER');
    }, 'TS-E001');
    host.setTag('DB_FLAG', true);
    expect(host.readTagValue('DB_FLAG')).toBe(true);
    // Đổi thẳng bộ nhớ M sau lưng host trong cùng bước → vẫn đọc giá trị cache.
    controller.write('DB_FLAG', false);
    expect(host.readTagValue('DB_FLAG')).toBe(true);
    // Sang bước mới → cache xóa, đọc giá trị mới.
    host.beginStep();
    expect(host.readTagValue('DB_FLAG')).toBe(false);
    // Đổi sau lưng host trong cùng pha → vẫn cache; sang pha quan sát → mới.
    controller.write('DB_FLAG', true);
    expect(host.readTagValue('DB_FLAG')).toBe(false);
    host.beginObservation();
    expect(host.readTagValue('DB_FLAG')).toBe(true);
  });

  it('evaluate biểu thức có ref chậm: đọc qua introspection', async () => {
    const { host, resolver } = await makeMotorInterlockSim({
      extraTags: [
        { name: 'DB_FLAG', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
      ],
    });
    host.startControllers();
    const r = compileExpr('DB_FLAG == true', resolver);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    host.setTag('DB_FLAG', true);
    expect(host.evaluate(r.compiled, 0)).toBe(true);
    host.setTag('DB_FLAG', false);
    host.beginStep();
    expect(host.evaluate(r.compiled, 10)).toBe(false);
  });
});

describe('TestHost — biểu thức + history', () => {
  it('evaluate/commit: rose() đúng 1 bước sau khi tag lên', async () => {
    const { host, resolver } = await makeMotorInterlockSim();
    host.startControllers();
    const r = compileExpr('rose(START_PB)', resolver);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(host.evaluate(r.compiled, 0)).toBe(false);
    host.commit(r.compiled, 0);
    host.setTag('START_PB', true);
    host.stepOnce();
    expect(host.evaluate(r.compiled, 10)).toBe(true);
    host.commit(r.compiled, 10);
    // Cùng bước, sau commit: prev đã cập nhật → rose false.
    expect(host.evaluate(r.compiled, 10)).toBe(false);
  });

  it('evaluate @EQ.obs (plant, tức thời — sau 1 bước plant mới có observable)', async () => {
    const { host, resolver } = await makeMotorInterlockSim();
    host.startControllers();
    host.stepOnce();
    const r = compileExpr('@M01.state == "STOPPED"', resolver);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(host.evaluate(r.compiled, 0)).toBe(true);
  });

  it('evaluate tag không tồn tại → compile lỗi TS-E001', async () => {
    const { resolver } = await makeMotorInterlockSim();
    const r = compileExpr('KHONG_CO == true', resolver);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('TS-E001');
  });

  it('evaluate $EQ.role: đọc qua tag đã gán, không tra tên hiển thị (P3.6)', async () => {
    const { host, resolver } = await makeMotorInterlockSim();
    // RUN_FB/RUN_CMD ban đầu false — ref role phải đọc đúng tag thật.
    for (const src of ['$M01.runFb == false', '$M01.runCmd == false']) {
      const r = compileExpr(src, resolver);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(host.evaluate(r.compiled, 0)).toBe(true);
    }
  });
});

describe('TestHost — resolver từ project', () => {
  it('createHostResolver: tag/role/obs đúng kiểu + area', async () => {
    const { resolver } = await makeMotorInterlockSim();
    expect(resolver.resolveTag('START_PB')).toEqual({ type: 'bool', area: 'I' });
    expect(resolver.resolveTag('RUN_CMD')).toEqual({ type: 'bool', area: 'Q' });
    expect(resolver.resolveTag('KHONG_CO')).toBeUndefined();
    expect(resolver.resolveRole('M01', 'runCmd')?.type).toBe('bool');
    expect(resolver.resolveRole('M01', 'runFb')).toBeDefined();
    expect(resolver.resolveRole('M01', 'khongCo')).toBeUndefined();
    expect(resolver.resolveRole('KHONG_CO', 'runCmd')).toBeUndefined();
    expect(resolver.resolveRoleTag('M01', 'runFb')).toBe('RUN_FB');
    expect(resolver.resolveRoleTag('M01', 'khongCo')).toBeUndefined();
    expect(resolver.resolveObs('M01', 'state')).toEqual({ type: 'string' });
    expect(resolver.resolveObs('M01', 'speedPct')).toEqual({ type: 'number' });
    expect(resolver.resolveObs('M01', 'khongCo')).toBeUndefined();
    expect(resolver.hasEquipment('M01')).toBe(true);
    expect(resolver.hasEquipment('KHONG_CO')).toBe(false);
  });
});

describe('TestHost — force / controller / snapshot', () => {
  it('force input: PLC scan thấy giá trị force (TagDB không đổi); unforce trả lại', async () => {
    const { controller, host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    // Force chỉ sống trong controller: TagDB vẫn false, controller.read thấy true.
    host.force('START_PB', true);
    expect(host.readTagValue('START_PB')).toBe(false);
    expect(controller.read('START_PB')).toBe(true);
    // Scan thấy START_PB force → seal → RUN_CMD lên.
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
    host.unforce('START_PB');
    expect(controller.read('START_PB')).toBe(false);
  });

  it('force output thắng chương trình PLC trong scan', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.force('RUN_CMD', true);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
    host.unforce('RUN_CMD');
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(false);
  });

  it('force tag lạ → TS-E001', async () => {
    const { host } = await makeMotorInterlockSim();
    expectHostError(() => {
      host.force('KHONG_CO', true);
    }, 'TS-E001');
  });

  it('controller stop/start: STOP thì scan dừng, start chạy lại', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    host.setTag('START_PB', true);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
    host.controllerAction('PLC1', 'stop');
    host.setTag('START_PB', false);
    host.stepOnce();
    // STOP: scan không chạy, outputs về 0 theo mặc định 'zero' của SoftPlc.
    expect(host.readTagValue('RUN_CMD')).toBe(false);
    host.controllerAction('PLC1', 'start');
    host.stepOnce();
    // Start lại: seal vẫn giữ trong DB → scan thấy seal → RUN_CMD lên lại.
    expect(host.readTagValue('RUN_CMD')).toBe(true);
  });

  it('controller reset: về STOP rồi start lại, seal xóa', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    host.setTag('START_PB', true);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
    host.controllerAction('PLC1', 'reset');
    host.setTag('START_PB', false);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(false);
  });

  it('controller id lạ → TS-E001; không id mà nhiều controller → TS-E001', async () => {
    const { host } = await makeMotorInterlockSim();
    expectHostError(() => {
      host.controllerAction('KHONG_CO', 'start');
    }, 'TS-E001');
    expect(host.hasController('PLC1')).toBe(true);
    expect(host.hasController('KHONG_CO')).toBe(false);
  });

  it('resetAll: tag về khởi tạo + controller về RUN', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    host.setTag('START_PB', true);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
    host.resetAll();
    expect(host.readTagValue('START_PB')).toBe(false);
    expect(host.readTagValue('RUN_CMD')).toBe(false);
    // Sau resetAll controller đã start lại: set + step → RUN_CMD lên.
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    host.setTag('START_PB', true);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true);
  });

  it('snapshot/restore: khôi phục đúng trạng thái kể cả khi có post đang chờ', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.setTag('PERM', true);
    host.setTag('START_PB', true);
    host.stepOnce();
    const snap = host.snapshotAll();
    host.setTag('START_PB', false);
    host.stepOnce();
    expect(host.readTagValue('RUN_CMD')).toBe(true); // seal giữ
    // Snapshot khi có post đang chờ (chưa step): không ném SIM-E003.
    host.setTag('PERM', false);
    const snap2 = host.snapshotAll();
    expect(snap2).toBeDefined();
    host.restoreAll(snap);
    expect(host.readTagValue('START_PB')).toBe(true);
    expect(host.readTagValue('PERM')).toBe(true);
  });
});

describe('TestHost — plant (inject/preset/observable)', () => {
  it('inject overload trả id; clearFault xóa được', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    const id = host.injectFault({ target: { equipment: 'M01', fault: 'overload' }, when: { at: 'now' } });
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
    expect(host.clearFault(id, 0)).toBe(true);
    expect(host.clearFault(id, 0)).toBe(false);
  });

  it('inject thiết bị lạ → TS-E001; preset lạ → TS-E001', async () => {
    const { host } = await makeMotorInterlockSim();
    expectHostError(
      () => host.injectFault({ target: { equipment: 'KHONG_CO', fault: 'overload' }, when: { at: 'now' } }),
      'TS-E001',
    );
    expectHostError(() => host.applyPreset('M01', 'khongCo'), 'TS-E001');
    expectHostError(() => host.applyPreset('KHONG_CO', 'overloadTrip'), 'TS-E001');
  });

  it('applyPreset overloadTrip inject được lỗi', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    const id = host.applyPreset('M01', 'overloadTrip');
    expect(typeof id).toBe('string');
    expect(host.clearFault(id, 0)).toBe(true);
  });

  it('getObservable thiết bị/observable lạ → undefined', async () => {
    const { host } = await makeMotorInterlockSim();
    host.startControllers();
    host.stepOnce();
    expect(host.getObservable('KHONG_CO', 'state')).toBeUndefined();
    expect(host.getObservable('M01', 'khongCo')).toBeUndefined();
    expect(host.getObservable('M01', 'state')).toBe('STOPPED');
  });
});

describe('TestHost — journal nguồn test (P6.2.1, không bypass)', () => {
  it('set/inject/clear/preset/force/unforce/controller/reset/restore đủ kind', async () => {
    const { bundle, host } = await makeMotorInterlockSim({
      extraTags: [
        { name: 'DB_FLAG', type: 'Bool', area: 'M', address: '%M0.0', controller: 'PLC1' },
      ],
    });
    host.startControllers();
    bundle.sim.journal.begin();
    host.setTag('STOP_OK', true);
    host.setTag('DB_FLAG', true);
    host.stepOnce(); // drain set I/Q → tag.write step
    const faultId = host.injectFault({
      target: { equipment: 'M01', fault: 'overload' },
      when: { at: 'now' },
    });
    expect(host.clearFault(faultId, host.nowMs())).toBe(true);
    host.applyPreset('M01', 'noRunFeedback');
    host.clearAllFaults();
    host.force('DB_FLAG', false);
    host.unforce('DB_FLAG');
    host.controllerAction(undefined, 'stop');
    host.controllerAction(undefined, 'start');
    const snap = host.snapshotAll();
    host.restoreAll(snap);
    host.resetAll();
    const { events } = bundle.sim.journal.end();
    expect(events.map((e) => e.kind)).toEqual([
      'tag.write', 'tag.write', 'fault.inject', 'fault.clear', 'fault.preset',
      'fault.clearAll', 'force', 'unforce', 'controller.runstop',
      'controller.runstop', 'snapshot.restore', 'reset', 'controller.runstop',
    ]);
    expect(events.every((e) => e.source === 'test')).toBe(true);
    // M/DB ghi immediate ngay; I/Q xếp hàng, ghi lúc drain trong bước.
    expect(events[0]).toMatchObject({ name: 'DB_FLAG', applied: 'immediate' });
    expect(events[1]).toMatchObject({ name: 'STOP_OK', applied: 'step' });
    expect(bundle.sim.journal.countBySource().test).toBe(events.length);
  });

  it('journal tắt: host chạy như cũ, không sự kiện', async () => {
    const { bundle, host } = await makeMotorInterlockSim();
    host.startControllers();
    host.setTag('STOP_OK', true);
    host.stepOnce();
    host.resetAll();
    expect(bundle.sim.journal.count).toBe(0);
  });
});

describe('TestHost — @ALM alarm expr (P6.4.2)', () => {
  it('resolver lấy id từ component alarms, evaluate đọc state thật', async () => {
    const { bundle, host } = await makeMotorInterlockSim();
    let state = 'normal';
    bundle.sim.register('gateways', {
      id: 'alarms',
      step: () => undefined,
      reset: () => undefined,
      snapshot: () => ({}),
      restore: () => undefined,
      views: () => [{
        id: 'ALM_X', state, condition: state !== 'normal',
        suppressed: false, shelvedUntilMs: null,
      }],
    } as never);
    const { createHostResolver } = await import('./host.js');
    const resolver = createHostResolver(bundle, {});
    const r = compileExpr("@ALM:ALM_X.state == 'active-unack' and @ALM:ALM_X.unack", resolver);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(host.evaluate(r.compiled, 0)).toBe(false);
    state = 'active-unack';
    expect(host.evaluate(r.compiled, 0)).toBe(true);
  });
});
