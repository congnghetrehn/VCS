// Pipeline SCL → IR → SoftPlc cho std block (P1.5, STATE §20, test P-S1…P-S8).
// expectedFrom: 'spec' (OQ-174). Mỗi test compile SCL thật rồi chạy SoftPlc.

import { SoftPlc } from '@vcs/runtime-iec';
import { describe, expect, it } from 'vitest';
import { compileSclProgram } from './compile.js';

function compileOk(src: string, period: number): SoftPlc {
  const { program, diagnostics } = compileSclProgram(src, 'T.scl');
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: period });
  plc.start();
  return plc;
}

/** Một scan: đặt input rồi step; `now` lấy từ scanCount (mẫu softplc.test.ts). */
function scan(plc: SoftPlc, period: number, setInputs: () => void): void {
  setInputs();
  plc.step(plc.getDiagnostics().scanCount * period, period);
}

describe('pipeline std — timer qua SCL (P-S1…P-S3)', () => {
  it('P-S1 TON qua "T1"(...) + %Q0.0 := "T1".Q — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "T1" "TON"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "T1"(IN := %I0.0, PT := T#1s);
  %Q0.0 := "T1".Q;
END_ORGANIZATION_BLOCK`,
      100,
    );
    for (let i = 0; i < 12; i++) {
      scan(plc, 100, () => { plc.write('%I0.0', i >= 1); });
      if (i === 10) {
        expect(plc.read('%Q0.0')).toBe(false);
        expect(plc.read('"T1".ET')).toBe(900);
      }
      if (i === 11) {
        expect(plc.read('%Q0.0')).toBe(true);
        expect(plc.read('"T1".ET')).toBe(1000);
      }
    }
  });

  it('P-S2 TOF qua "T1"(...) — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "T1" "TOF"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "T1"(IN := %I0.0, PT := T#2s);
  %Q0.0 := "T1".Q;
END_ORGANIZATION_BLOCK`,
      100,
    );
    for (let i = 0; i < 26; i++) {
      scan(plc, 100, () => { plc.write('%I0.0', i <= 3); });
      if (i === 23) {
        expect(plc.read('%Q0.0')).toBe(true);
        expect(plc.read('"T1".ET')).toBe(1900);
      }
      if (i === 24) {
        expect(plc.read('%Q0.0')).toBe(false);
        expect(plc.read('"T1".ET')).toBe(2000);
      }
    }
  });

  it('P-S3 TP qua "T1"(...) — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "T1" "TP"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "T1"(IN := %I0.0, PT := T#1s);
  %Q0.0 := "T1".Q;
END_ORGANIZATION_BLOCK`,
      100,
    );
    for (let i = 0; i < 12; i++) {
      scan(plc, 100, () => { plc.write('%I0.0', i === 1 || i === 2); });
      if (i === 10) {
        expect(plc.read('%Q0.0')).toBe(true);
        expect(plc.read('"T1".ET')).toBe(900);
      }
      if (i === 11) {
        expect(plc.read('%Q0.0')).toBe(false);
        expect(plc.read('"T1".ET')).toBe(0);
      }
    }
  });
});

describe('pipeline std — counter / edge / bistable qua SCL (P-S4…P-S6)', () => {
  it('P-S4 CTU qua "C1"(...) + QU ra %Q0.0 — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "C1" "CTU"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "C1"(CU := %I0.0, R := %I0.1, PV := 3);
  %Q0.0 := "C1".QU;
END_ORGANIZATION_BLOCK`,
      10,
    );
    const cu = [false, true, false, true, true, false, true, false];
    for (let i = 0; i < cu.length; i++) {
      scan(plc, 10, () => {
        plc.write('%I0.0', cu[i] ?? false);
        plc.write('%I0.1', i === 7);
      });
      if (i === 6) {
        expect(plc.read('"C1".CV')).toBe(3);
        expect(plc.read('%Q0.0')).toBe(true);
      }
      if (i === 7) {
        expect(plc.read('"C1".CV')).toBe(0);
        expect(plc.read('%Q0.0')).toBe(false);
      }
    }
  });

  it('P-S5 R_TRIG + SR: "E1".Q làm input cho "S1" — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "E1" "R_TRIG"
BEGIN
END_DATA_BLOCK
DATA_BLOCK "S1" "SR"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "E1"(CLK := %I0.0);
  "S1"(S1 := "E1".Q, R := %I0.1);
  %Q0.0 := "S1".Q1;
END_ORGANIZATION_BLOCK`,
      10,
    );
    const rows: [boolean, boolean, boolean][] = [
      [false, false, false],
      [true, false, true],
      [true, false, true],
      [false, true, false],
    ];
    rows.forEach(([clk, rst, expected], i) => {
      scan(plc, 10, () => {
        plc.write('%I0.0', clk);
        plc.write('%I0.1', rst);
      });
      expect(plc.read('%Q0.0'), `scan ${String(i)}`).toBe(expected);
    });
  });

  it('P-S6 TONR + CTD: "T1".Q làm CD, LD preset, Q giữ khi IN xuống — expectedFrom: spec', () => {
    // M1 §9.3 TONR: IN false → ET giữ (ET là accum, T-OQ-021), Q = ET ≥ PT (retentive,
    // khác TON). Sau khi Q đã lên (ET=1000), IN xuống Q vẫn true; chỉ R
    // mới hạ Q. CD đếm lại chỉ sau khi R reset rồi chạy đủ PT lần nữa.
    const plc = compileOk(
      `DATA_BLOCK "T1" "TONR"
BEGIN
END_DATA_BLOCK
DATA_BLOCK "C1" "CTD"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "T1"(IN := %I0.0, R := %I0.1, PT := T#1s);
  "C1"(CD := "T1".Q, LD := %I0.2, PV := 2);
  %Q0.0 := "C1".QD;
END_ORGANIZATION_BLOCK`,
      100,
    );
    for (let i = 0; i < 26; i++) {
      scan(plc, 100, () => {
        plc.write('%I0.0', i >= 1 && i !== 13 && i !== 14);
        plc.write('%I0.1', i === 14);
        plc.write('%I0.2', i === 0);
      });
      if (i === 0) {
        expect(plc.read('"C1".CV')).toBe(2);
        expect(plc.read('%Q0.0')).toBe(false);
      }
      if (i === 11) {
        expect(plc.read('"C1".CV')).toBe(1);
        expect(plc.read('%Q0.0')).toBe(false);
      }
      if (i === 13) {
        expect(plc.read('"C1".CV')).toBe(1);
        expect(plc.read('"T1".Q')).toBe(true);
        // ET kẹp PT (OQ-456, đo TIA): IN chạy t=200..1400 → ET=1000.
        expect(plc.read('"T1".ET')).toBe(1000);
      }
      if (i === 14) {
        expect(plc.read('"T1".Q')).toBe(false);
        expect(plc.read('"T1".ET')).toBe(0);
        expect(plc.read('"C1".CV')).toBe(1);
      }
      if (i === 25) {
        expect(plc.read('"C1".CV')).toBe(0);
        expect(plc.read('%Q0.0')).toBe(true);
      }
    }
  });
});

describe('pipeline std — multi-instance + out-arg (P-S7…P-S8)', () => {
  it('P-S7 FB_Motor đa instance (bảng P): DB 33 byte = TIA, chạy thật — expectedFrom: spec (P5.0/OQ-400)', () => {
    const src = `FUNCTION_BLOCK "FB_Sub"
VAR_INPUT
  a : Int;
END_VAR
VAR_OUTPUT
  q : Bool;
END_VAR
VAR_IN_OUT
  io : Int;
END_VAR
VAR
  s : Bool;
END_VAR
BEGIN
  #q := #a >= 1;
  #s := #q;
END_FUNCTION_BLOCK

FUNCTION_BLOCK "FB_Motor"
VAR_INPUT
  iStart : Bool;
END_VAR
VAR_OUTPUT
  qRun : Bool;
END_VAR
VAR
  tOn : TON;
  cCount : CTU;
  sub : FB_Sub;
END_VAR
BEGIN
  #tOn(IN := #iStart, PT := T#500ms);
  #cCount(CU := #tOn.Q, PV := 2);
  #sub(a := #cCount.CV, io := #cCount.CV, q => #qRun);
END_FUNCTION_BLOCK

DATA_BLOCK "DB_Motor" "FB_Motor"
BEGIN
END_DATA_BLOCK

ORGANIZATION_BLOCK "Main"
BEGIN
  "DB_Motor"(iStart := %I0.0);
  %Q0.0 := "DB_Motor".qRun;
END_ORGANIZATION_BLOCK`;
    const { program, diagnostics } = compileSclProgram(src, 'Motor.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // Bảng P (P5.0/OQ-400, khớp TIA — OQ-161: sub.io @30.0, s @32.0):
    // iStart 0.0, qRun 2.0, tOn 4..19 (16B), cCount 20..25 (6B),
    // sub 26..32 (7B) — tổng 33 byte.
    const db = program.dbs.find((d) => d.name === 'DB_Motor');
    expect(db?.size).toBe(33);
    expect(db?.fields.map((f) => [f.name, f.byteOffset])).toEqual([
      ['iStart', 0],
      ['qRun', 2],
      ['tOn', 4],
      ['cCount', 20],
      ['sub', 26],
    ]);
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 100 });
    plc.start();
    for (let i = 0; i < 6; i++) {
      scan(plc, 100, () => { plc.write('%I0.0', true); });
      if (i === 4) expect(plc.read('%Q0.0')).toBe(false);
      if (i === 5) {
        expect(plc.read('%Q0.0')).toBe(true);
        expect(plc.read('"DB_Motor".cCount.CV')).toBe(1);
      }
    }
  });

  it('DB_Sub.io IN_OUT tự nhiên: init + ghi qua alias → đọc lại từ DB (A23)', () => {
    const src = `FUNCTION_BLOCK "FB_Sub"
VAR_INPUT
  a : Int;
END_VAR
VAR_OUTPUT
  q : Bool;
END_VAR
VAR_IN_OUT
  io : Int;
END_VAR
VAR
  s : Bool;
END_VAR
BEGIN
  #q := #a >= 1;
  #io := #a + 1;
  #s := #q;
END_FUNCTION_BLOCK

DATA_BLOCK "DB_Sub" "FB_Sub"
BEGIN
  "DB_Sub".io := 5;
END_DATA_BLOCK

ORGANIZATION_BLOCK "Main"
BEGIN
  "DB_Sub"(a := 7, io := "DB_Sub".io);
  %Q0.0 := "DB_Sub".q;
END_ORGANIZATION_BLOCK`;
    const { program, diagnostics } = compileSclProgram(src, 'Sub.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // DB_Sub: a @0 (2B), q @2.0, io @4 (2B), s @6.0 → size 7 = TIA
    // (P5.0/OQ-400: tổng DB không làm tròn chẵn).
    const db = program.dbs.find((d) => d.name === 'DB_Sub');
    expect(db?.size).toBe(7);
    expect(db?.fields.find((f) => f.name === 'io')?.init).toBe(5);
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 100 });
    plc.start();
    // Trước scan: io = init 5 trong bộ nhớ DB.
    expect(plc.read('"DB_Sub".io')).toBe(5);
    scan(plc, 100, () => {});
    // Sau scan: FB ghi #io := #a + 1 = 8 qua alias trỏ chính field DB → đọc lại 8.
    expect(plc.read('"DB_Sub".io')).toBe(8);
    expect(plc.read('%Q0.0')).toBe(true);
  });

  it('P-S8 out-arg => : Q và ET ra cả DB lẫn Ref (OQ-175) — expectedFrom: spec', () => {
    const plc = compileOk(
      `DATA_BLOCK "T1" "TON"
BEGIN
END_DATA_BLOCK
DATA_BLOCK "DB_Out"
STRUCT
  q : Bool;
  et : Time;
END_STRUCT;
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "T1"(IN := %I0.0, PT := T#1s, Q => "DB_Out".q, ET => "DB_Out".et);
  %Q0.0 := "T1".Q;
  %Q0.1 := "DB_Out".q;
END_ORGANIZATION_BLOCK`,
      100,
    );
    for (let i = 0; i < 12; i++) {
      scan(plc, 100, () => { plc.write('%I0.0', i >= 1); });
      if (i === 10) {
        expect(plc.read('"DB_Out".q')).toBe(false);
        expect(plc.read('"DB_Out".et')).toBe(900);
        expect(plc.read('"T1".ET')).toBe(900);
      }
      if (i === 11) {
        expect(plc.read('"DB_Out".q')).toBe(true);
        expect(plc.read('"DB_Out".et')).toBe(1000);
        expect(plc.read('"T1".ET')).toBe(1000);
        expect(plc.read('%Q0.0')).toBe(true);
        expect(plc.read('%Q0.1')).toBe(true);
      }
    }
  });
});

describe('pipeline std — golden DB_Probe 84 byte qua SCL (P5.0/OQ-400)', () => {
  // Nguồn SCL mô phỏng đúng FB_Probe đã probe ở TIA (DB_Probe [DB3],
  // CPU 1511-1 PN, standard access, Optimized block access TẮT):
  // IN di/r/lr/bIn; OUT qo/ro; IN_OUT ioD/ioR; VAR b1/b2/i1/arr/u/subD/t1/c1.
  const FB_PROBE = `FUNCTION_BLOCK "FB_SubD"
VAR_INPUT
  a : Int;
END_VAR
VAR_OUTPUT
  q : Bool;
END_VAR
VAR_IN_OUT
  ioD : DInt;
END_VAR
VAR
  s : Bool;
END_VAR
BEGIN
END_FUNCTION_BLOCK

TYPE "UDT_Probe"
STRUCT
  x : Int;
  y : Bool;
  z : DInt;
END_STRUCT;
END_TYPE

FUNCTION_BLOCK "FB_Probe"
VAR_INPUT
  di : DInt;
  r : Real;
  lr : LReal;
  bIn : Bool;
END_VAR
VAR_OUTPUT
  qo : Bool;
  ro : Real;
END_VAR
VAR_IN_OUT
  ioD : DInt;
  ioR : Real;
END_VAR
VAR
  b1 : Bool;
  b2 : Bool;
  i1 : Int;
  arr : Array[0..3] of Int;
  u : "UDT_Probe";
  subD : "FB_SubD";
  t1 : TON;
  c1 : CTU;
END_VAR
BEGIN
END_FUNCTION_BLOCK

DATA_BLOCK "DB_Probe" "FB_Probe"
BEGIN
END_DATA_BLOCK`;

  it('DB_Probe: tổng 84 byte, mọi field top-level khớp offset probe', () => {
    const { program, diagnostics } = compileSclProgram(FB_PROBE, 'Probe.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const db = program.dbs.find((d) => d.name === 'DB_Probe');
    expect(db?.size).toBe(84);
    expect(db?.fields.map((f) => [f.name, f.byteOffset, f.bitOffset ?? null, f.size])).toEqual([
      ['di', 0, null, 4],
      ['r', 4, null, 4],
      ['lr', 8, null, 8],
      ['bIn', 16, 0, 1],
      ['qo', 18, 0, 1],
      ['ro', 20, null, 4],
      ['ioD', 24, null, 4],
      ['ioR', 28, null, 4],
      ['b1', 32, 0, 1],
      ['b2', 32, 1, 1],
      ['i1', 34, null, 2],
      ['arr', 36, null, 8],
      ['u', 44, null, 8],
      ['subD', 52, null, 9],
      ['t1', 62, null, 16],
      ['c1', 78, null, 6],
    ]);
    // Offset lồng là TƯƠNG ĐỐI với đầu vùng chứa (interpreter cộng dồn):
    // u: x@+0, y@+2.0, z@+4; subD: a@+0, q@+2.0, ioD@+4 (DInt, 4B),
    // s@+8.0 — khớp probe (s tuyệt đối @60.0).
    const structFields = (name: string): [string, number, number | null][] => {
      const f = db?.fields.find((x) => x.name === name);
      if (f === undefined || typeof f.type === 'string' || f.type.kind !== 'struct') return [];
      return f.type.fields.map((x) => [x.name, x.byteOffset, x.bitOffset ?? null]);
    };
    expect(structFields('u')).toEqual([
      ['x', 0, null],
      ['y', 2, 0],
      ['z', 4, null],
    ]);
    expect(structFields('subD')).toEqual([
      ['a', 0, null],
      ['q', 2, 0],
      ['ioD', 4, null],
      ['s', 8, 0],
    ]);
    // t1 TON_TIME: PT@+4, ET@+8, IN@+12.1, Q@+12.2; c1 CTU_INT:
    // CU@+0.0, CD@+0.1, R@+0.2, LD@+0.3, QU@+0.4, QD@+0.5, PV@+2, CV@+4.
    expect(structFields('t1')).toEqual([
      ['_start', 0, null],
      ['PT', 4, null],
      ['ET', 8, null],
      ['_running', 12, 0],
      ['IN', 12, 1],
      ['Q', 12, 2],
      ['_prevIn', 12, 3],
      ['_reserved0', 13, null],
      ['_reserved1', 14, null],
      ['_reserved2', 15, null],
    ]);
    expect(structFields('c1')).toEqual([
      ['CU', 0, 0],
      ['CD', 0, 1],
      ['R', 0, 2],
      ['LD', 0, 3],
      ['QU', 0, 4],
      ['QD', 0, 5],
      ['_prevCU', 0, 6],
      ['PV', 2, null],
      ['CV', 4, null],
    ]);
    // subD mang sectionBreaks để layout tính lại vẫn đúng khi lồng.
    const subD = db?.fields.find((x) => x.name === 'subD');
    if (subD !== undefined && typeof subD.type !== 'string' && subD.type.kind === 'struct') {
      expect(subD.type.sectionBreaks).toEqual(['q', 'ioD', 's']);
    } else {
      throw new Error('subD không phải struct');
    }
    // Smoke: SoftPlc cấp phát DB 84 byte, đọc/ghi đúng offset tuyệt đối
    // (t1.PT @62+4=66, c1.CV @78+4=82).
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 100 });
    plc.start();
    plc.write('"DB_Probe".di', 42);
    expect(plc.read('"DB_Probe".di')).toBe(42);
    plc.write('"DB_Probe".t1.PT', 5000);
    expect(plc.read('"DB_Probe".t1.PT')).toBe(5000);
    plc.write('"DB_Probe".c1.CV', 7);
    expect(plc.read('"DB_Probe".c1.CV')).toBe(7);
  });
});

describe('pipeline std — PID_SIM qua SCL (P6.2.2, M6 §8.5)', () => {
  const pidSrc = `DATA_BLOCK "PID1" "PID_SIM"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "PID1"(Setpoint := 50.0, PV := 40.0, Kp := 2.0, Ti := 2.0);
END_ORGANIZATION_BLOCK`;

  it('arg tùy chọn (init số): chỉ truyền 4 input, PI Out 20→21→22, mặc định ghi vào DB', () => {
    const plc = compileOk(pidSrc, 100);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(20);
    expect(plc.read('"PID1".OUTmax')).toBe(100);
    expect(plc.read('"PID1".Mode')).toBe(1);
    expect(plc.read('"PID1".ActiveMode')).toBe(1);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(21);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(22);
    expect(plc.read('"PID1".Error')).toBe(10);
    expect(plc.read('"PID1".ParamError')).toBe(false);
  });

  it('snapshot/restore giữa chừng: trạng thái PID trong DB khôi phục đúng, chạy tiếp trùng', () => {
    const plc = compileOk(pidSrc, 100);
    scan(plc, 100, () => undefined);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(21);
    const snap = plc.snapshot();
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(22);
    plc.restore(snap);
    expect(plc.read('"PID1".Out')).toBe(21);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(22);
  });

  it('multi-instance: FB chứa 2 PID_SIM static độc lập', () => {
    const plc = compileOk(
      `FUNCTION_BLOCK "FB_TwoPid"
VAR_INPUT
  sp : Real;
  pv : Real;
END_VAR
VAR_OUTPUT
  outA : Real;
  outB : Real;
END_VAR
VAR
  pidA : PID_SIM;
  pidB : PID_SIM;
END_VAR
BEGIN
  #pidA(Setpoint := #sp, PV := #pv, Kp := 2.0, Ti := 2.0);
  #pidB(Setpoint := #sp, PV := #pv, Kp := 1.0);
  #outA := #pidA.Out;
  #outB := #pidB.Out;
END_FUNCTION_BLOCK
DATA_BLOCK "TwoPid_DB" "FB_TwoPid"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "TwoPid_DB"(sp := 50.0, pv := 40.0);
END_ORGANIZATION_BLOCK`,
      100,
    );
    scan(plc, 100, () => undefined);
    expect(plc.read('"TwoPid_DB".outA')).toBe(20);
    expect(plc.read('"TwoPid_DB".outB')).toBe(10);
    scan(plc, 100, () => undefined);
    // pidA tích phân +1, pidB P thuần giữ 10 — trạng thái không lẫn.
    expect(plc.read('"TwoPid_DB".outA')).toBe(21);
    expect(plc.read('"TwoPid_DB".outB')).toBe(10);
  });

  it('tham số sai lúc chạy: ParamError + fault PID-E001, scan không chết', () => {
    const plc = compileOk(
      `DATA_BLOCK "PID1" "PID_SIM"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "PID1"(Setpoint := 50.0, PV := 40.0, Kp := -1.0);
END_ORGANIZATION_BLOCK`,
      100,
    );
    scan(plc, 100, () => undefined);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".ParamError')).toBe(true);
    expect(plc.read('"PID1".Out')).toBe(0);
    const faults = plc.getDiagnostics().faults;
    expect(faults).toHaveLength(1);
    expect(faults[0]?.code).toBe('PID-E001');
    expect(faults[0]?.count).toBe(2);
    expect(plc.getDiagnostics().state).toBe('RUN');
  });

  it('tham số ngoài interface → lỗi compile ồn ào (SCL-T004)', () => {
    const { diagnostics } = compileSclProgram(
      `DATA_BLOCK "PID1" "PID_SIM"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "PID1"(Setpoint := 50.0, ThamSoLa := 1.0);
END_ORGANIZATION_BLOCK`,
      'T.scl',
    );
    const errors = diagnostics.filter((d) => d.severity === 'error');
    expect(errors.map((d) => d.code)).toContain('SCL-T004');
    expect(errors.some((d) => d.message.includes('ThamSoLa'))).toBe(true);
  });
});

describe('pipeline std — alias PID_Compact qua SCL (P6.2.2, fixture tổng hợp)', () => {
  it('fixture pid.scl: PID-W001 một lần, chạy như PID_SIM Out 20→21', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(
      new URL('../../../../fixtures/pid-compact-synth/pid.scl', import.meta.url),
      'utf8',
    );
    const { program, diagnostics } = compileSclProgram(src, 'pid.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const warnings = diagnostics.filter((d) => d.code === 'PID-W001');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.severity).toBe('warning');
    expect(warnings[0]?.message).toContain('mô phỏng đơn giản hóa');
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 100 });
    plc.start();
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(20);
    scan(plc, 100, () => undefined);
    expect(plc.read('"PID1".Out')).toBe(21);
  });

  it('static kiểu PID_Compact trong FB: PID-W001 tại khai báo, multi-instance chạy', () => {
    const { program, diagnostics } = compileSclProgram(
      `FUNCTION_BLOCK "FB_Pid"
VAR_OUTPUT
  outVal : Real;
END_VAR
VAR
  pid : PID_Compact;
END_VAR
BEGIN
  #pid(Setpoint := 50.0, PV := 40.0, Kp := 2.0);
  #outVal := #pid.Out;
END_FUNCTION_BLOCK
DATA_BLOCK "FB_Pid_DB" "FB_Pid"
BEGIN
END_DATA_BLOCK
ORGANIZATION_BLOCK "Main"
BEGIN
  "FB_Pid_DB"();
END_ORGANIZATION_BLOCK`,
      'T.scl',
    );
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(diagnostics.filter((d) => d.code === 'PID-W001')).toHaveLength(1);
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 100 });
    plc.start();
    scan(plc, 100, () => undefined);
    expect(plc.read('"FB_Pid_DB".outVal')).toBe(20);
  });
});
