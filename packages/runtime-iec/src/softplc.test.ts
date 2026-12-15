// Test API SoftPlc: load/start/stop/reset/init/read/write/force/diagnostics/onScan
// + scheduler (dt, T ngược, faultPolicy, maxScansPerStep, thiếu OB1).
// expectedFrom: 'spec'.

import { ManualClock, TagDB, TagDbIoBus } from '@vcs/kernel';
import type { TagHandle } from '@vcs/kernel';
import type { ControllerDef, TagDef } from '@vcs/schemas';
import { describe, expect, it } from 'vitest';
import type { IrBlock } from './ir.js';
import {
  abs,
  absDb,
  assign,
  bin,
  bool,
  callFcStmt,
  callSysStmt,
  dbField,
  dbForFb,
  dbFromDecls,
  fbBlock,
  fcBlock,
  iface,
  index,
  load,
  local,
  makePlc,
  member,
  num,
  obBlock,
  prog,
  runSteps,
  structType,
  v,
} from './ir-testkit.js';
import { dbNumbersForProgram, type SoftPlc } from './softplc.js';

function counterProgram(): { ob: IrBlock } {
  const ob = obBlock('Main', 1, [
    assign(abs('M', 0, 'Int'), bin('add', load(abs('M', 0, 'Int'), 'Int'), num(1), 'Int')),
  ]);
  return { ob };
}

function divZeroProgram(): IrBlock {
  return obBlock('Main', 1, [assign(abs('M', 0, 'Int'), bin('div', num(7), num(0), 'Int'))]);
}

function ioDefs(): TagDef[] {
  return [
    { name: 'IN_A', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
    { name: 'OUT_A', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
  ];
}

async function plcWithIo(program: IrBlock[], outputsOnStop?: 'zero' | 'hold'): Promise<{
  plc: SoftPlc;
  tags: TagDB;
}> {
  const clock = new ManualClock();
  const tags = new TagDB(ioDefs(), clock);
  const io = new TagDbIoBus(tags);
  const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
  const plc = makePlc(
    prog(program, [], [{ ob: 1, block: 'Main' }]),
    outputsOnStop !== undefined ? { outputsOnStop } : {},
  );
  await plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io);
  return { plc, tags };
}

describe('load/start/stop/reset', () => {
  it('load khi RUN → throw', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    expect(() => { plc.load(prog([ob], [], [{ ob: 1, block: 'Main' }])); }).toThrow(/yêu cầu STOP/);
  });

  it('load DB ref không tồn tại → throw (absDb 99, dbField lạ)', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    const badAbs = obBlock('Main', 1, [assign(abs('M', 0, 'Int'), load(absDb(99, 0, 'Int'), 'Int'))]);
    expect(() => { plc.load(prog([badAbs], [], [{ ob: 1, block: 'Main' }])); }).toThrow(/DB số 99/);
    const badField = obBlock('Main', 1, [
      assign(abs('M', 0, 'Int'), load(dbField('NOPE', ['x']), 'Int')),
    ]);
    expect(() => { plc.load(prog([badField], [], [{ ob: 1, block: 'Main' }])); }).toThrow(/DB 'NOPE'/);
  });

  it('load xong scanCount/acc/faults/forces reset', () => {
    const ob = divZeroProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    runSteps(plc, 3);
    plc.force('%I0.0', true);
    expect(plc.getDiagnostics().scanCount).toBe(3);
    expect(plc.getDiagnostics().faults.length).toBe(1);
    expect(plc.listForces()).toHaveLength(1);
    plc.stop();
    plc.load(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    expect(plc.getDiagnostics().scanCount).toBe(0);
    expect(plc.getDiagnostics().faults).toHaveLength(0);
    expect(plc.listForces()).toHaveLength(0);
  });

  it('start/stop idempotent', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    plc.start();
    expect(plc.getDiagnostics().state).toBe('RUN');
    plc.stop();
    plc.stop();
    expect(plc.getDiagnostics().state).toBe('STOP');
  });

  it('warm restart STOP→RUN: non-retain về start value, retain giữ (OQ-463)', () => {
    const ob = obBlock('Main', 1, []);
    const db = dbFromDecls('DB_W', [
      { name: 'a', type: 'Int', init: 5 },
      { name: 'b', type: 'Int', init: 7, retain: true },
      { name: 'c', type: 'Bool' },
      { name: 'd', type: 'Bool', retain: true },
    ]);
    const plc = makePlc(prog([ob], [db], [{ ob: 1, block: 'Main' }]));
    plc.start();
    plc.write('"DB_W".a', 99);
    plc.write('"DB_W".b', 42);
    plc.write('"DB_W".c', true);
    plc.write('"DB_W".d', true);
    plc.stop();
    plc.start();
    expect(plc.read('"DB_W".a')).toBe(5);
    expect(plc.read('"DB_W".b')).toBe(42);
    expect(plc.read('"DB_W".c')).toBe(false);
    expect(plc.read('"DB_W".d')).toBe(true);
  });

  it('M retentive 128 byte (OQ-467, số đo rig): MW100=12345 giữ, MW200=2222 về 0', () => {
    const ob = obBlock('Main', 1, [
      assign(abs('M', 100, 'Int'), load(abs('M', 100, 'Int'), 'Int')),
      assign(abs('M', 200, 'Int'), load(abs('M', 200, 'Int'), 'Int')),
    ]);
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { retentiveMBytes: 128 });
    plc.start();
    plc.write('%MW100', 12345);
    plc.write('%MW200', 2222);
    plc.stop();
    plc.start();
    expect(plc.read('%MW100')).toBe(12345);
    expect(plc.read('%MW200')).toBe(0);
  });

  it('M retentive mặc định 0 byte: warm restart xóa toàn bộ M (đúng TIA mặc định)', () => {
    const ob = obBlock('Main', 1, [
      assign(abs('M', 100, 'Int'), load(abs('M', 100, 'Int'), 'Int')),
    ]);
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    plc.write('%MW100', 12345);
    plc.stop();
    plc.start();
    expect(plc.read('%MW100')).toBe(0);
  });

  it('M retentive biên byte 127/128 với range 128', () => {
    const ob = obBlock('Main', 1, [
      assign(abs('M', 128, 'Byte'), load(abs('M', 128, 'Byte'), 'Byte')),
    ]);
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { retentiveMBytes: 128 });
    plc.start();
    plc.write('%MB127', 0xaa);
    plc.write('%MB128', 0xbb);
    plc.stop();
    plc.start();
    expect(plc.read('%MB127')).toBe(0xaa);
    expect(plc.read('%MB128')).toBe(0);
  });

  it('retentiveMBytes âm/không nguyên → RangeError', () => {
    const ob = obBlock('Main', 1, []);
    expect(() => makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { retentiveMBytes: -1 })).toThrow(
      RangeError,
    );
    expect(() => makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { retentiveMBytes: 1.5 })).toThrow(
      RangeError,
    );
  });

  it("stop đẩy Q=0 ra IoBus ngay (outputsOnStop 'zero')", async () => {
    const ob = obBlock('Main', 1, [assign(abs('Q', 0, 'Bool', 0), bool(true))]);
    const { plc, tags } = await plcWithIo([ob], 'zero');
    plc.start();
    runSteps(plc, 1);
    expect(tags.get(1 as TagHandle)).toBe(true);
    plc.stop();
    expect(tags.get(1 as TagHandle)).toBe(false);
  });

  it("stop giữ Q (outputsOnStop 'hold')", async () => {
    const ob = obBlock('Main', 1, [assign(abs('Q', 0, 'Bool', 0), bool(true))]);
    const { plc, tags } = await plcWithIo([ob], 'hold');
    plc.start();
    runSteps(plc, 1);
    expect(tags.get(1 as TagHandle)).toBe(true);
    plc.stop();
    expect(tags.get(1 as TagHandle)).toBe(true);
  });

  it('reset cold: forces/faults/memory/scanCount về init, state STOP', () => {
    const ob = divZeroProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    runSteps(plc, 2);
    plc.force('%I0.0', true);
    plc.write('%MW0', 99);
    plc.reset();
    expect(plc.getDiagnostics().state).toBe('STOP');
    expect(plc.getDiagnostics().scanCount).toBe(0);
    expect(plc.getDiagnostics().faults).toHaveLength(0);
    expect(plc.listForces()).toHaveLength(0);
    expect(plc.read('%MW0')).toBe(0);
  });

  it('init 2 lần → throw', async () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(ioDefs(), clock);
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    await plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io);
    expect(() =>
      plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io),
    ).toThrow(/init gọi 2 lần/);
  });
});

describe('read/write', () => {
  it('read/write ref không tìm thấy → throw RangeError nêu ref', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    expect(() => plc.read('%I9.9')).toThrow(RangeError);
    expect(() => { plc.write('%I9.9', true); }).toThrow(RangeError);
    expect(() => plc.read('NOPE')).toThrow(RangeError);
  });

  it('write sai kiểu → TagError TAG-E001', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    expect(() => { plc.write('%MW0', 3.5); }).toThrow(/TAG-E001/);
    expect(() => { plc.write('%I0.0', 5); }).toThrow(/TAG-E001/);
    expect(() => { plc.write('%I0.0', 'x'); }).toThrow(/TAG-E001/);
  });

  it('write %I thấy ngay trước scan; latch ghi đè từ TagDB ở scan kế; TagDB mới là nguồn input', async () => {
    const ob = obBlock('Main', 1, [
      assign(abs('Q', 0, 'Bool', 0), load(abs('I', 0, 'Bool', 0), 'Bool')),
    ]);
    const { plc, tags } = await plcWithIo([ob]);
    // write API thấy ngay (chưa scan).
    plc.write('%I0.0', true);
    expect(plc.read('%I0.0')).toBe(true);
    plc.start();
    // Scan 1: latch ghi đè PII từ TagDB (IN_A=false) → Q=false.
    runSteps(plc, 1);
    expect(plc.read('%I0.0')).toBe(false);
    expect(plc.read('%Q0.0')).toBe(false);
    // Nguồn input thật là TagDB: set IN_A=true → scan kế Q=true.
    tags.write('IN_A', true, 'test');
    runSteps(plc, 1, 10, 10);
    expect(plc.read('%Q0.0')).toBe(true);
  });
});

describe('diagnostics/onScan', () => {
  it('getDiagnostics: state/scanCount/lastScanSimMs/faults gom count', () => {
    const ob = divZeroProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    runSteps(plc, 3);
    const d = plc.getDiagnostics();
    expect(d.state).toBe('RUN');
    expect(d.scanCount).toBe(3);
    expect(d.lastScanSimMs).toBe(30);
    expect(d.faults).toHaveLength(1);
    expect(d.faults[0]).toMatchObject({ code: 'DIV_ZERO', count: 3 });
  });

  it('onScan gọi đúng số lần + unsub', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    const seen: { scanTimeMs: number; scanCount: number }[] = [];
    const unsub = plc.onScan((info) => seen.push(info));
    plc.start();
    runSteps(plc, 3);
    expect(seen).toEqual([
      { scanTimeMs: 10, scanCount: 1 },
      { scanTimeMs: 20, scanCount: 2 },
      { scanTimeMs: 30, scanCount: 3 },
    ]);
    unsub();
    runSteps(plc, 2, 10, 30);
    expect(seen).toHaveLength(3);
  });
});

describe('scheduler', () => {
  it('step dt=0 → no-op', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    plc.step(0, 0);
    expect(plc.getDiagnostics().scanCount).toBe(0);
    plc.step(0, 10);
    expect(plc.getDiagnostics().scanCount).toBe(1);
  });

  it('dt<0 → RangeError; T đi ngược → RangeError', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.start();
    expect(() => { plc.step(0, -1); }).toThrow(RangeError);
    runSteps(plc, 1);
    expect(() => { plc.step(5, 10); }).toThrow(RangeError);
  });

  it('STOP → step no-op', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    plc.step(0, 10);
    expect(plc.getDiagnostics().scanCount).toBe(0);
  });

  it("faultPolicy 'stop' → STOP sau scan có fault đầu tiên", () => {
    const ob = divZeroProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { faultPolicy: 'stop' });
    plc.start();
    runSteps(plc, 3);
    expect(plc.getDiagnostics().state).toBe('STOP');
    expect(plc.getDiagnostics().scanCount).toBe(1);
  });

  it('maxScansPerStep custom cap đúng (2): dt=100 period 10 → 2 scan + SCAN_OVERRUN 8', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]), { maxScansPerStep: 2 });
    plc.start();
    plc.step(0, 100);
    expect(plc.getDiagnostics().scanCount).toBe(2);
    expect(
      plc
        .getDiagnostics()
        .faults.find((f) => f.code === 'SCAN_OVERRUN')?.count,
    ).toBe(8); // OQ-131: count = số scan bị cắt (10 − 2), không phải số lần overrun
    expect(plc.read('%MW0')).toBe(2);
  });

  it('scan không có OB1 → scanCount vẫn tăng (OB100 chạy 1 lần)', () => {
    const ob100 = obBlock('Init', 100, [assign(abs('M', 0, 'Int'), num(1))]);
    const plc = makePlc(prog([ob100], [], [{ ob: 100, block: 'Init' }]));
    plc.start();
    runSteps(plc, 2);
    expect(plc.getDiagnostics().scanCount).toBe(2);
    expect(plc.read('%MW0')).toBe(1);
  });

  it('program rỗng (không OB nào) → scan vẫn đếm', () => {
    const plc = makePlc(prog([], [], []));
    plc.start();
    runSteps(plc, 2);
    expect(plc.getDiagnostics().scanCount).toBe(2);
  });
});

describe('load/init/force — đường biên', () => {
  it('measureProgram: OB dùng index/member mảng/struct + callFc có ret + callSys có instance', async () => {
    const motor = structType('Motor', [
      { name: 'speed', type: 'Int' },
      { name: 'run', type: 'Bool' },
    ]);
    const fc = fcBlock(
      'FC_Add',
      iface([v('a', 'Int'), v('b', 'Int')], [], [], [], [v('FC_Add', 'Int')]),
      [assign(local('FC_Add'), bin('add', load(local('a'), 'Int'), load(local('b'), 'Int'), 'Int'))],
      'Int',
    );
    const dbSys = dbFromDecls('DB_SYS', [{ name: 'q', type: 'Bool' }], 'TON');
    const ob = obBlock(
      'Main',
      1,
      [
        assign(index(local('arr'), num(0)), num(7)),
        assign(member(local('u'), 'speed'), num(3)),
        callFcStmt(
          'FC_Add',
          [
            ['a', load(index(local('arr'), num(0)), 'Int')],
            ['b', load(member(local('u'), 'speed'), 'Int')],
          ],
          abs('M', 0, 'Int'),
        ),
        callSysStmt('MY_SYS', [], [], dbField('DB_SYS', [])),
      ],
      [
        v('arr', { kind: 'array', elem: 'Int', lo: 0, hi: 2 }),
        v('u', motor),
      ],
    );
    const { plc } = await (async () => {
      const clock = new ManualClock();
      const tags = new TagDB(ioDefs(), clock);
      const io = new TagDbIoBus(tags);
      const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
      const p = makePlc(prog([ob, fc], [dbSys], [{ ob: 1, block: 'Main' }]));
      await p.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io);
      return { plc: p };
    })();
    plc.start();
    runSteps(plc, 1);
    // 7 + 3 = 10; callSys không handler → SYS_UNSUPPORTED nhưng scan vẫn chạy.
    expect(plc.read('%MW0')).toBe(10);
    expect(plc.getDiagnostics().faults.some((f) => f.code === 'SYS_UNSUPPORTED')).toBe(true);
  });

  it('init với tag kiểu String → throw (không xác định được kích thước)', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(
      [
        ...ioDefs(),
        { name: 'S1', type: 'String', area: 'I', address: '%IB10', controller: 'PLC1' },
      ],
      clock,
    );
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    // init throw đồng bộ (trả Promise.resolve(), không async) nên dùng expect sync.
    expect(() =>
      plc.init(
        {
          id: 'PLC1',
          def,
          stepMs: 10,
          scanPeriodMs: 10,
          tags: [
            ...ioDefs(),
            { name: 'S1', type: 'String', area: 'I', address: '%IB10', controller: 'PLC1' },
          ],
        },
        io,
      ),
    ).toThrow(/không xác định được kích thước/);
  });

  it('load với organization trỏ block không tồn tại → throw', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    expect(() => { plc.load(prog([ob], [], [{ ob: 1, block: 'Nope' }])); }).toThrow(
      /organization trỏ tới block không tồn tại/,
    );
  });

  it('write vào ref đang force → bỏ qua, read vẫn ra giá trị force', async () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(ioDefs(), clock);
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    await plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io);
    plc.force('%MW0', 5);
    plc.write('%MW0', 10);
    expect(plc.read('%MW0')).toBe(5);
  });

  it('read DB số chưa nạp (DB1.DBW4) → RangeError', () => {
    const { ob } = counterProgram();
    const plc = makePlc(prog([ob], [], [{ ob: 1, block: 'Main' }]));
    expect(() => plc.read('DB1.DBW4')).toThrow(RangeError);
  });

  it('force DB bit bằng số → TAG-E001', async () => {
    const fbX = fbBlock('FB_X', iface([], [v('run', 'Bool')], [], [], []), []);
    const db = dbForFb('FB_X', 'DB_X', fbX.interface);
    const ob = obBlock('Main', 1, []);
    const plc = makePlc(prog([ob, fbX], [db], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(ioDefs(), clock);
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    await plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: ioDefs() }, io);
    expect(() => { plc.force('"DB_X".run', 5); }).toThrow(/TAG-E001/);
  });
});

describe('dbNumbersForProgram + init sym: (P5.7, C2)', () => {
  it('so tuong minh giu nguyen; thieu so lay so duong nho nhat chua dung theo id', () => {
    const dbA = dbFromDecls('DB_A', [{ name: 'Flag', type: 'Bool' }]);
    dbA.number = 3;
    const dbB = dbFromDecls('DB_B', [{ name: 'Val', type: 'Int' }]);
    dbB.number = 1;
    const dbC = dbFromDecls('DB_C', [{ name: 'X', type: 'Int' }]);
    const numbers = dbNumbersForProgram(prog([], [dbA, dbB, dbC]));
    expect(numbers.get('db_a')).toBe(3);
    expect(numbers.get('db_b')).toBe(1);
    expect(numbers.get('db_c')).toBe(2);
  });

  it('khong so nao -> 1..n theo id (OQ-136, hoi quy)', () => {
    const dbX = dbFromDecls('DB_X', [{ name: 'A', type: 'Bool' }]);
    const dbY = dbFromDecls('DB_Y', [{ name: 'B', type: 'Bool' }]);
    const numbers = dbNumbersForProgram(prog([], [dbY, dbX]));
    expect(numbers.get('db_x')).toBe(1);
    expect(numbers.get('db_y')).toBe(2);
  });

  it('trung so / so 0 / so am / khong nguyen -> RangeError', () => {
    const dup1 = dbFromDecls('DB_1', [{ name: 'A', type: 'Bool' }]);
    dup1.number = 2;
    const dup2 = dbFromDecls('DB_2', [{ name: 'B', type: 'Bool' }]);
    dup2.number = 2;
    expect(() => dbNumbersForProgram(prog([], [dup1, dup2]))).toThrow(RangeError);
    const zero = dbFromDecls('DB_Z', [{ name: 'A', type: 'Bool' }]);
    zero.number = 0;
    expect(() => dbNumbersForProgram(prog([], [zero]))).toThrow(RangeError);
    const neg = dbFromDecls('DB_N', [{ name: 'A', type: 'Bool' }]);
    neg.number = -1;
    expect(() => dbNumbersForProgram(prog([], [neg]))).toThrow(RangeError);
    const frac = dbFromDecls('DB_F', [{ name: 'A', type: 'Bool' }]);
    frac.number = 1.5;
    expect(() => dbNumbersForProgram(prog([], [frac]))).toThrow(RangeError);
  });

  it('init() voi tag sym: -> DB3 dung (quy tac cu 1..n se throw DB 3 khong ton tai)', async () => {
    const dbA = dbFromDecls('DB_A', [{ name: 'Flag', type: 'Bool' }]);
    dbA.number = 3;
    const dbB = dbFromDecls('DB_B', [{ name: 'Val', type: 'Int' }]);
    dbB.number = 1;
    const ob = obBlock('Main', 1, []);
    const plc = makePlc(prog([ob], [dbA, dbB], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(ioDefs(), clock);
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    const symTag: TagDef = { name: 'DB_A.Flag', type: 'Bool', area: 'DB', address: 'sym:"DB_A"."Flag"', controller: 'PLC1' };
    await plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: [...ioDefs(), symTag] }, io);
  });

  it('init() voi tag sym: tro DB khong ton tai -> throw (khong co trong registry)', () => {
    const dbA = dbFromDecls('DB_A', [{ name: 'Flag', type: 'Bool' }]);
    dbA.number = 3;
    const ob = obBlock('Main', 1, []);
    const plc = makePlc(prog([ob], [dbA], [{ ob: 1, block: 'Main' }]));
    const clock = new ManualClock();
    const tags = new TagDB(ioDefs(), clock);
    const io = new TagDbIoBus(tags);
    const def: ControllerDef = { id: 'PLC1', mode: 'builtin', vendor: 'siemens', config: {} };
    const symTag: TagDef = { name: 'DB_NoSuch.Flag', type: 'Bool', area: 'DB', address: 'sym:"DB_NoSuch"."Flag"', controller: 'PLC1' };
    expect(() => plc.init({ id: 'PLC1', def, stepMs: 10, scanPeriodMs: 10, tags: [...ioDefs(), symTag] }, io)).toThrow(/không có trong registry/);
  });
});
