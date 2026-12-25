// Test hạ đồ thị pin FlgNet thành IR — @vcs/vendor-siemens (P5.8, M5 §9.6).
import { describe, expect, it } from 'vitest';
import type { IrInterface, IrLValue, IrType } from '@vcs/runtime-iec';
import { parseSimaticBlock } from './interface.js';
import { parseFlgNet } from './flgnet.js';
import { parseSimaticXml, type XmlNode } from './xml.js';
import { lowerPinGraph, SML_UNSUPPORTED_SENTINEL, type FlgLowerContext } from './flgnet-lower.js';

/** Bọc một đoạn `<FlgNet>` thành doc SimaticML tối thiểu, trả node FlgNet. */
function parseNet(inner: string): XmlNode {
  const doc = parseSimaticXml(
    `<Document><Engineering version="V21" /><SW.Blocks.OB ID="1"><AttributeList><Name>Main</Name><Number>1</Number><ProgrammingLanguage>LAD</ProgrammingLanguage></AttributeList><ObjectList><SW.Blocks.CompileUnit ID="2"><AttributeList><NetworkSource><FlgNet>${inner}</FlgNet></NetworkSource><ProgrammingLanguage>LAD</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit></ObjectList></SW.Blocks.OB></Document>`,
    'test.xml',
  );
  const { block } = parseSimaticBlock(doc);
  const src = block.networks[0]?.source;
  if (src === undefined) throw new Error('không có network source');
  return src;
}

const acc = (uid: string, name: string, scope = 'GlobalVariable'): string =>
  `<Access Scope="${scope}" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;

const accLocal = (uid: string, name: string): string => acc(uid, name, 'LocalVariable');

const accConst = (uid: string, type: string, value: string): string =>
  `<Access Scope="LiteralConstant" UId="${uid}"><Constant><ConstantType>${type}</ConstantType><ConstantValue>${value}</ConstantValue></Constant></Access>`;

const part = (uid: string, name: string, negated?: string): string =>
  negated === undefined
    ? `<Part Name="${name}" UId="${uid}" />`
    : `<Part Name="${name}" UId="${uid}"><Negated Name="${negated}" /></Part>`;

const wire = (uid: string, ends: string): string => `<Wire UId="${uid}">${ends}</Wire>`;
const rail = (): string => '<Powerrail />';
const ident = (uid: string): string => `<IdentCon UId="${uid}" />`;
const nameCon = (uid: string, pin: string): string => `<NameCon UId="${uid}" Name="${pin}" />`;

const iface = (sections: Partial<IrInterface>): IrInterface => ({
  input: [],
  output: [],
  inout: [],
  static: [],
  temp: [],
  ...sections,
});

const GLOBAL_TYPES: Record<string, IrType> = {
  start_pb: 'Bool',
  stop_pb: 'Bool',
  perm_ok: 'Bool',
  motor_run: 'Bool',
  open_cmd: 'Bool',
  close_cmd: 'Bool',
  opened: 'Bool',
  tag_5: 'Int',
  tag_6: 'Int',
  tag_7: 'Real',
  tag_8: 'Real',
  tag_9: 'Int',
  q_out: 'Bool',
  et_out: 'Time',
  mem_bit: 'Bool',
  out_real: 'Real',
};

/** resolveGlobal cho test: biến global → local ref (kiểu theo bảng trên). */
function testResolveGlobal(components: readonly string[]): { ref: IrLValue; type: IrType } | undefined {
  const first = components[0] as string;
  const type = GLOBAL_TYPES[first.toLowerCase()];
  if (type === undefined) return undefined;
  if (components.length === 1) return { ref: { k: 'local', name: first }, type };
  return { ref: { k: 'dbField', db: first, path: components.slice(1) }, type };
}

function testCtx(overrides: Partial<FlgLowerContext> = {}): FlgLowerContext {
  const doc = parseSimaticXml(
    `<Document><Engineering version="V21" /><SW.Blocks.OB ID="1"><AttributeList><Name>Main</Name><Number>1</Number><ProgrammingLanguage>LAD</ProgrammingLanguage></AttributeList></SW.Blocks.OB></Document>`,
    'test.xml',
  );
  const { block } = parseSimaticBlock(doc);
  return {
    block,
    iface: iface({}),
    interfaces: new Map(),
    resolveGlobal: testResolveGlobal,
    udtTypes: new Map(),
    dbs: new Map([
      [
        'db_motor_inst',
        { id: 'db_motor_inst', name: 'DB_Motor_Inst', fbName: 'FB_Motor', fields: [], size: 0 },
      ],
      ['db_ton1', { id: 'db_ton1', name: 'DB_TON1', fbName: 'TON', fields: [], size: 16 }],
      ['db_pid1', { id: 'db_pid1', name: 'DB_PID1', fbName: 'PID_SIM', fields: [], size: 92 }],
    ]),
    source: 'test.xml',
    ...overrides,
  };
}

function lower(inner: string, ctxOverrides: Partial<FlgLowerContext> = {}, onUnsupported: 'skip' | 'stub' | 'fail' = 'skip') {
  const { graph, diagnostics: parseDiags } = parseFlgNet(parseNet(inner), 'test.xml');
  expect(parseDiags).toEqual([]);
  expect(graph).toBeDefined();
  if (graph === undefined) throw new Error('không parse được mạng');
  return lowerPinGraph(graph, testCtx(ctxOverrides), { onUnsupported });
}

/** Mạng 1 của OB1 thật (cấu trúc nguyên văn). */
const OB1_NET1 = `<Parts>
  ${acc('21', 'Start_PB')}
  ${acc('22', 'Stop_PB')}
  ${acc('23', 'Perm_OK')}
  ${acc('24', 'Motor_Run')}
  ${part('25', 'Contact')}
  ${part('26', 'Contact')}
  ${part('27', 'Contact')}
  <Call UId="28"><CallInfo Name="FB_Motor" BlockType="FB">
    <Instance Scope="GlobalVariable" UId="29"><Component Name="DB_Motor_Inst" /></Instance>
    <Parameter Name="Start" Section="Input" Type="Bool" />
    <Parameter Name="Stop" Section="Input" Type="Bool" />
    <Parameter Name="Permissive" Section="Input" Type="Bool" />
    <Parameter Name="Running" Section="Output" Type="Bool" />
  </CallInfo></Call>
</Parts><Wires>
  ${wire('30', `${rail()}${nameCon('28', 'en')}${nameCon('25', 'in')}${nameCon('26', 'in')}${nameCon('27', 'in')}`)}
  ${wire('31', `${ident('21')}${nameCon('25', 'operand')}`)}
  ${wire('32', `${nameCon('25', 'out')}${nameCon('28', 'Start')}`)}
  ${wire('33', `${ident('22')}${nameCon('26', 'operand')}`)}
  ${wire('34', `${nameCon('26', 'out')}${nameCon('28', 'Stop')}`)}
  ${wire('35', `${ident('23')}${nameCon('27', 'operand')}`)}
  ${wire('36', `${nameCon('27', 'out')}${nameCon('28', 'Permissive')}`)}
  ${wire('37', `${nameCon('28', 'Running')}${ident('24')}`)}
</Wires>`;

/** Mạng 2 của FB_Valve thật (Contact phủ định nối tiếp Contact → Coil). */
const VALVE_NET2 = `<Parts>
  ${accLocal('21', 'Close_Cmd')}
  ${accLocal('22', 'Opened')}
  ${part('23', 'Contact', 'operand')}
  ${part('24', 'Contact')}
  ${part('25', 'Coil')}
</Parts><Wires>
  ${wire('26', `${rail()}${nameCon('23', 'in')}`)}
  ${wire('27', `${ident('21')}${nameCon('23', 'operand')}`)}
  ${wire('28', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
  ${wire('29', `${ident('22')}${nameCon('24', 'operand')}`)}
  ${wire('30', `${nameCon('24', 'out')}${nameCon('25', 'in')}`)}
  ${wire('31', `${nameCon('25', 'operand')}${ident('22')}`)}
</Wires>`;

const FB_MOTOR_IFACE = iface({
  input: [
    { name: 'Start', type: 'Bool' },
    { name: 'Stop', type: 'Bool' },
    { name: 'Permissive', type: 'Bool' },
  ],
  output: [{ name: 'Running', type: 'Bool' }],
});

const FC_CALC_IFACE = iface({
  input: [
    { name: 'A', type: 'Int' },
    { name: 'B', type: 'Int' },
  ],
  returnType: 'Int',
});

describe('lowerPinGraph — mạng thật OB1', () => {
  it('3 Contact + Call FB_Motor → 1 callFb, en Powerrail = không bọc if', () => {
    const { lowered, diagnostics } = lower(OB1_NET1, {
      interfaces: new Map([['fb_motor', FB_MOTOR_IFACE]]),
    });
    expect(diagnostics).toEqual([]);
    expect(lowered).toBeDefined();
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('callFb');
    if (stmt?.op !== 'callFb') throw new Error('không phải callFb');
    expect(stmt.block).toBe('FB_Motor');
    expect(stmt.instance).toEqual({ k: 'dbField', db: 'DB_Motor_Inst', path: [] });
    expect(stmt.inArgs).toHaveLength(3);
    // Start = Powerrail AND Start_PB (biểu thức lồng, không câu lệnh riêng).
    const start = stmt.inArgs[0];
    expect(start?.[0]).toBe('Start');
    expect(start?.[1]).toEqual({
      op: 'binary',
      fn: 'and',
      type: 'Bool',
      a: { op: 'const', type: 'Bool', value: true },
      b: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } },
    });
    expect(stmt.outArgs).toEqual([['Running', { k: 'local', name: 'Motor_Run' }]]);
    expect(lowered?.converted).toBe(8);
    expect(lowered?.total).toBe(8);
    expect(lowered?.temps).toEqual([]);
    // srcMap: call + 3 contact đều trỏ tới câu lệnh 0.
    expect(lowered?.srcMap['28']).toEqual([0]);
    expect(lowered?.srcMap['25']).toEqual([0]);
  });
});

describe('lowerPinGraph — mạng thật FB_Valve', () => {
  it('Contact phủ định nối tiếp Contact → Coil: 1 assign, Opened := (NOT Close_Cmd) AND Opened', () => {
    const valveIface = iface({
      input: [
        { name: 'Open_Cmd', type: 'Bool' },
        { name: 'Close_Cmd', type: 'Bool' },
      ],
      output: [{ name: 'Opened', type: 'Bool' }],
    });
    const { lowered, diagnostics } = lower(VALVE_NET2, { iface: valveIface });
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Opened' },
      value: {
        op: 'binary',
        fn: 'and',
        type: 'Bool',
        a: {
          op: 'binary',
          fn: 'and',
          type: 'Bool',
          a: { op: 'const', type: 'Bool', value: true },
          b: { op: 'unary', fn: 'not', type: 'Bool', a: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Close_Cmd' } } },
        },
        b: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Opened' } },
      },
    });
  });
});

describe('lowerPinGraph — Coil/SCoil/RCoil', () => {
  it('SCoil: ghi true có điều kiện; RCoil: ghi false có điều kiện', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Motor_Run')}
      ${part('23', 'SCoil')}
      ${part('24', 'RCoil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}${nameCon('24', 'in')}`)}
      ${wire('31', `${nameCon('23', 'operand')}${ident('22')}`)}
      ${wire('32', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    expect(lowered?.stmts[0]).toEqual({
      op: 'if',
      cond: { op: 'const', type: 'Bool', value: true },
      then: [{ op: 'assign', target: { k: 'local', name: 'Motor_Run' }, value: { op: 'const', type: 'Bool', value: true } }],
      elsif: [],
      else: [],
    });
    expect(lowered?.stmts[1]).toEqual({
      op: 'if',
      cond: { op: 'const', type: 'Bool', value: true },
      then: [{ op: 'assign', target: { k: 'local', name: 'Motor_Run' }, value: { op: 'const', type: 'Bool', value: false } }],
      elsif: [],
      else: [],
    });
  });

  it('Coil phủ định: operand := NOT in', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Motor_Run')}
      ${part('23', 'Coil', 'operand')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${nameCon('23', 'operand')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    expect(lowered?.stmts[0]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Motor_Run' },
      value: { op: 'unary', fn: 'not', type: 'Bool', a: { op: 'const', type: 'Bool', value: true } },
    });
  });
});

describe('lowerPinGraph — PBox/NBox', () => {
  it('PBox: bit := operand (không điều kiện); out = in AND operand AND NOT bit', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Mem_Bit')}
      ${acc('23', 'Motor_Run')}
      ${part('24', 'PBox')}
      ${part('25', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('24', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('24', 'operand')}`)}
      ${wire('32', `${nameCon('24', 'bit')}${ident('22')}`)}
      ${wire('33', `${nameCon('24', 'out')}${nameCon('25', 'in')}`)}
      ${wire('34', `${nameCon('25', 'operand')}${ident('23')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    // bit := Start_PB trước, rồi Motor_Run := out.
    expect(lowered?.stmts[0]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Mem_Bit' },
      value: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } },
    });
    const coil = lowered?.stmts[1];
    expect(coil?.op).toBe('assign');
    if (coil?.op !== 'assign') throw new Error('không phải assign');
    expect(coil.value).toEqual({
      op: 'binary',
      fn: 'and',
      type: 'Bool',
      a: {
        op: 'binary',
        fn: 'and',
        type: 'Bool',
        a: { op: 'const', type: 'Bool', value: true },
        b: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } },
      },
      b: { op: 'unary', fn: 'not', type: 'Bool', a: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Mem_Bit' } } },
    });
  });
});

describe('lowerPinGraph — hộp so sánh/toán', () => {
  it('EQ: out = en AND (a = b); out nuôi biến trực tiếp → assign', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${accConst('22', 'Int', '10')}
      ${acc('23', 'Motor_Run')}
      ${part('24', 'EQ')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('24', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('24', 'in1')}`)}
      ${wire('32', `${ident('22')}${nameCon('24', 'in2')}`)}
      ${wire('33', `${nameCon('24', 'out')}${ident('23')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    expect(lowered?.stmts[0]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Motor_Run' },
      value: {
        op: 'binary',
        fn: 'and',
        type: 'Bool',
        a: { op: 'const', type: 'Bool', value: true },
        b: {
          op: 'binary',
          fn: 'eq',
          type: 'Bool',
          a: { op: 'load', type: 'Int', ref: { k: 'local', name: 'Tag_5' } },
          b: { op: 'const', type: 'Int', value: 10 },
        },
      },
    });
  });

  it('ADD out nuôi pin in → temp; ADD out chỉ nuôi biến → ghi trực tiếp, bọc if EN', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${accConst('22', 'Int', '10')}
      ${acc('23', 'Tag_6')}
      ${acc('24', 'Start_PB')}
      ${acc('25', 'Motor_Run')}
      ${part('26', 'ADD')}
      ${part('27', 'ADD')}
      ${part('28', 'Contact')}
      ${part('29', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('26', 'en')}${nameCon('27', 'en')}${nameCon('28', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('26', 'in1')}`)}
      ${wire('32', `${ident('22')}${nameCon('26', 'in2')}`)}
      ${wire('33', `${nameCon('26', 'out')}${nameCon('27', 'in1')}`)}
      ${wire('34', `${ident('22')}${nameCon('27', 'in2')}`)}
      ${wire('35', `${nameCon('27', 'out')}${ident('23')}`)}
      ${wire('36', `${ident('24')}${nameCon('28', 'operand')}`)}
      ${wire('37', `${nameCon('28', 'out')}${nameCon('29', 'in')}`)}
      ${wire('38', `${nameCon('29', 'operand')}${ident('25')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    // ADD#26 → temp (nuôi in1 của ADD#27); ADD#27 → Tag_6 trực tiếp; Coil → Motor_Run.
    expect(lowered?.temps).toHaveLength(1);
    expect(lowered?.temps[0]?.name).toBe('__flg_26_out');
    expect(lowered?.temps[0]?.type).toBe('Int');
    expect(lowered?.stmts).toHaveLength(3);
    expect(lowered?.stmts[0]).toEqual({
      op: 'assign',
      target: { k: 'local', name: '__flg_26_out' },
      value: {
        op: 'binary',
        fn: 'add',
        type: 'Int',
        a: { op: 'load', type: 'Int', ref: { k: 'local', name: 'Tag_5' } },
        b: { op: 'const', type: 'Int', value: 10 },
      },
    });
    expect(lowered?.stmts[1]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Tag_6' },
      value: {
        op: 'binary',
        fn: 'add',
        type: 'Int',
        a: { op: 'load', type: 'Int', ref: { k: 'local', name: '__flg_26_out' } },
        b: { op: 'const', type: 'Int', value: 10 },
      },
    });
    expect(lowered?.stmts[2]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Motor_Run' },
      value: {
        op: 'binary',
        fn: 'and',
        type: 'Bool',
        a: { op: 'const', type: 'Bool', value: true },
        b: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } },
      },
    });
  });

  it('ADD với en từ Contact (không phải hằng true) → bọc if (en)', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Tag_5')}
      ${accConst('23', 'Int', '10')}
      ${acc('24', 'Tag_6')}
      ${part('25', 'Contact')}
      ${part('26', 'ADD')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('25', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('25', 'operand')}`)}
      ${wire('32', `${nameCon('25', 'out')}${nameCon('26', 'en')}`)}
      ${wire('33', `${ident('22')}${nameCon('26', 'in1')}`)}
      ${wire('34', `${ident('23')}${nameCon('26', 'in2')}`)}
      ${wire('35', `${nameCon('26', 'out')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('if');
    if (stmt?.op !== 'if') throw new Error('không phải if');
    expect(stmt.then).toHaveLength(1);
    expect(stmt.then[0]?.op).toBe('assign');
  });

  it('MOVE: out := in khi EN; CONVERT: đổi kiểu theo varSink', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${acc('22', 'Tag_7')}
      ${part('23', 'MOVE')}
      ${part('24', 'CONVERT')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}${nameCon('24', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'in')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'out')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    // MOVE Tag_5 (Int) → temp (nuôi CONVERT).
    expect(lowered?.stmts[0]).toEqual({
      op: 'assign',
      target: { k: 'local', name: '__flg_23_out' },
      value: { op: 'load', type: 'Int', ref: { k: 'local', name: 'Tag_5' } },
    });
    // CONVERT Int → Real (theo Tag_7).
    expect(lowered?.stmts[1]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'Tag_7' },
      value: { op: 'convert', from: 'Int', to: 'Real', a: { op: 'load', type: 'Int', ref: { k: 'local', name: '__flg_23_out' } } },
    });
  });

  it('NORM_X: intrinsic Real; SCALE_X: intrinsic theo kiểu đích', () => {
    const net = `<Parts>
      ${accConst('21', 'Real', '0')}
      ${acc('22', 'Tag_7')}
      ${accConst('23', 'Real', '100')}
      ${acc('24', 'Tag_8')}
      ${part('25', 'NORM_X')}
      ${part('26', 'SCALE_X')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('25', 'en')}${nameCon('26', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('25', 'min')}`)}
      ${wire('32', `${ident('22')}${nameCon('25', 'value')}`)}
      ${wire('33', `${ident('23')}${nameCon('25', 'max')}`)}
      ${wire('34', `${nameCon('25', 'out')}${nameCon('26', 'value')}`)}
      ${wire('35', `${ident('21')}${nameCon('26', 'min')}`)}
      ${wire('36', `${ident('23')}${nameCon('26', 'max')}`)}
      ${wire('37', `${nameCon('26', 'out')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    const norm = lowered?.stmts[0];
    expect(norm?.op).toBe('assign');
    if (norm?.op !== 'assign') throw new Error('không phải assign');
    expect(norm.value).toEqual({
      op: 'intrinsic',
      fn: 'NORM_X',
      type: 'Real',
      args: [
        { op: 'const', type: 'Real', value: 0 },
        { op: 'load', type: 'Real', ref: { k: 'local', name: 'Tag_7' } },
        { op: 'const', type: 'Real', value: 100 },
      ],
    });
    const scale = lowered?.stmts[1];
    expect(scale?.op).toBe('assign');
    if (scale?.op !== 'assign') throw new Error('không phải assign');
    expect(scale.target).toEqual({ k: 'local', name: 'Tag_8' });
    if (scale.value.op !== 'intrinsic') throw new Error('không phải intrinsic');
    expect(scale.value.fn).toBe('SCALE_X');
    expect(scale.value.type).toBe('Real');
  });

  it('LIMIT/MIN/MAX: intrinsic với kiểu chung', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${accConst('22', 'Int', '0')}
      ${accConst('23', 'Int', '100')}
      ${acc('24', 'Tag_6')}
      ${part('25', 'LIMIT')}
      ${part('26', 'MAX')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('25', 'en')}${nameCon('26', 'en')}`)}
      ${wire('31', `${ident('22')}${nameCon('25', 'mn')}`)}
      ${wire('32', `${ident('21')}${nameCon('25', 'in')}`)}
      ${wire('33', `${ident('23')}${nameCon('25', 'mx')}`)}
      ${wire('34', `${nameCon('25', 'out')}${nameCon('26', 'in1')}`)}
      ${wire('35', `${ident('23')}${nameCon('26', 'in2')}`)}
      ${wire('36', `${nameCon('26', 'out')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    const limit = lowered?.stmts[0];
    expect(limit?.op).toBe('assign');
    if (limit?.op !== 'assign') throw new Error('không phải assign');
    expect(limit.value).toEqual({
      op: 'intrinsic',
      fn: 'LIMIT',
      type: 'Int',
      args: [
        { op: 'const', type: 'Int', value: 0 },
        { op: 'load', type: 'Int', ref: { k: 'local', name: 'Tag_5' } },
        { op: 'const', type: 'Int', value: 100 },
      ],
    });
    const max = lowered?.stmts[1];
    expect(max?.op).toBe('assign');
    if (max?.op !== 'assign') throw new Error('không phải assign');
    expect(max.value).toEqual({
      op: 'intrinsic',
      fn: 'MAX',
      type: 'Int',
      args: [
        { op: 'load', type: 'Int', ref: { k: 'local', name: '__flg_25_out' } },
        { op: 'const', type: 'Int', value: 100 },
      ],
    });
  });
});

describe('lowerPinGraph — hộp chuẩn TON', () => {
  it('TON luôn callSys (không bọc if EN); Q → biến, ET → temp khi nuôi pin in', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${accConst('22', 'Time', '5000')}
      ${acc('23', 'Q_Out')}
      ${acc('24', 'ET_Out')}
      <Part Name="TON" UId="25"><Instance Scope="GlobalVariable" UId="27"><Component Name="DB_TON1" /></Instance></Part>
      ${part('26', 'MOVE')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('25', 'en')}${nameCon('26', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('25', 'in')}`)}
      ${wire('32', `${ident('22')}${nameCon('25', 'pt')}`)}
      ${wire('33', `${nameCon('25', 'q')}${ident('23')}`)}
      ${wire('34', `${nameCon('25', 'et')}${nameCon('26', 'in')}`)}
      ${wire('35', `${nameCon('26', 'out')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(2);
    const call = lowered?.stmts[0];
    expect(call?.op).toBe('callSys');
    if (call?.op !== 'callSys') throw new Error('không phải callSys');
    expect(call.fn).toBe('TON');
    expect(call.instance).toEqual({ k: 'dbField', db: 'DB_TON1', path: [] });
    expect(call.inArgs).toEqual([
      ['IN', { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } }],
      ['PT', { op: 'const', type: 'Time', value: 5000 }],
    ]);
    // Q → biến trực tiếp (outArg); ET → temp (nuôi MOVE).
    expect(call.outArgs).toEqual([
      ['Q', { k: 'local', name: 'Q_Out' }],
      ['ET', { k: 'local', name: '__flg_25_et' }],
    ]);
    expect(lowered?.temps).toHaveLength(1);
    expect(lowered?.temps[0]?.name).toBe('__flg_25_et');
    expect(lowered?.temps[0]?.type).toBe('Time');
    // MOVE: ET_Out := ET (qua temp).
    expect(lowered?.stmts[1]).toEqual({
      op: 'assign',
      target: { k: 'local', name: 'ET_Out' },
      value: { op: 'load', type: 'Time', ref: { k: 'local', name: '__flg_25_et' } },
    });
  });

  it('TON thiếu instance DB → SML-E010, không hạ được', () => {
    // Call SFB tới TON với instance DB không có trong đợt import.
    const callNet = `<Parts>
      ${acc('21', 'Start_PB')}
      ${accConst('22', 'Time', '5000')}
      <Call UId="23"><CallInfo Name="TON" BlockType="SFB">
        <Instance Scope="GlobalVariable" UId="24"><Component Name="DB_KHONG_CO" /></Instance>
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'in')}`)}
      ${wire('32', `${ident('22')}${nameCon('23', 'pt')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(callNet);
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });
});

describe('lowerPinGraph — Call FC', () => {
  it('Call FC_Calc: callFc với ret → biến; A/B từ tag + hằng', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${accConst('22', 'Int', '10')}
      ${acc('23', 'Tag_6')}
      <Call UId="24"><CallInfo Name="FC_Calc" BlockType="FC">
        <Parameter Name="A" Section="Input" Type="Int" />
        <Parameter Name="B" Section="Input" Type="Int" />
        <Parameter Name="Ret_Val" Section="Return" Type="Int" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('24', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('24', 'a')}`)}
      ${wire('32', `${ident('22')}${nameCon('24', 'b')}`)}
      ${wire('33', `${nameCon('24', 'ret_val')}${ident('23')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      interfaces: new Map([['fc_calc', FC_CALC_IFACE]]),
    });
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('callFc');
    if (stmt?.op !== 'callFc') throw new Error('không phải callFc');
    expect(stmt.block).toBe('FC_Calc');
    expect(stmt.args).toEqual([
      ['A', { op: 'load', type: 'Int', ref: { k: 'local', name: 'Tag_5' } }],
      ['B', { op: 'const', type: 'Int', value: 10 }],
    ]);
    expect(stmt.ret).toEqual({ k: 'local', name: 'Tag_6' });
  });

  it('Call FB với en từ Contact → bọc if (en)', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Stop_PB')}
      ${acc('23', 'Perm_OK')}
      ${acc('24', 'Motor_Run')}
      ${part('25', 'Contact')}
      <Call UId="26"><CallInfo Name="FB_Motor" BlockType="FB">
        <Instance Scope="GlobalVariable" UId="27"><Component Name="DB_Motor_Inst" /></Instance>
        <Parameter Name="Start" Section="Input" Type="Bool" />
        <Parameter Name="Stop" Section="Input" Type="Bool" />
        <Parameter Name="Permissive" Section="Input" Type="Bool" />
        <Parameter Name="Running" Section="Output" Type="Bool" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('25', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('25', 'operand')}`)}
      ${wire('32', `${nameCon('25', 'out')}${nameCon('26', 'en')}`)}
      ${wire('33', `${ident('22')}${nameCon('26', 'stop')}`)}
      ${wire('34', `${ident('23')}${nameCon('26', 'permissive')}`)}
      ${wire('35', `${nameCon('26', 'running')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      interfaces: new Map([['fb_motor', FB_MOTOR_IFACE]]),
    });
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('if');
    if (stmt?.op !== 'if') throw new Error('không phải if');
    expect(stmt.then).toHaveLength(1);
    expect(stmt.then[0]?.op).toBe('callFb');
  });

  it('Call FB với tham số InOut → inoutArgs mang LValue của biến', () => {
    const fbIface = iface({
      input: [{ name: 'Set', type: 'Bool' }],
      inout: [{ name: 'Count', type: 'Int' }],
      output: [],
    });
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Tag_6')}
      <Call UId="23"><CallInfo Name="FB_Cnt" BlockType="FB">
        <Instance Scope="GlobalVariable" UId="24"><Component Name="DB_Motor_Inst" /></Instance>
        <Parameter Name="Set" Section="Input" Type="Bool" />
        <Parameter Name="Count" Section="InOut" Type="Int" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'set')}`)}
      ${wire('32', `${ident('22')}${nameCon('23', 'count')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      interfaces: new Map([['fb_cnt', fbIface]]),
    });
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('callFb');
    if (stmt?.op !== 'callFb') throw new Error('không phải callFb');
    expect(stmt.inoutArgs).toEqual([['Count', { k: 'local', name: 'Tag_6' }]]);
  });

  it('Call FC với InOut đã nối → SML-U003 (M1 không hỗ trợ InOut cho FC)', () => {
    const fcIface = iface({
      input: [{ name: 'A', type: 'Int' }],
      inout: [{ name: 'B', type: 'Int' }],
      returnType: 'Int',
    });
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${acc('22', 'Tag_6')}
      <Call UId="23"><CallInfo Name="FC_X" BlockType="FC">
        <Parameter Name="A" Section="Input" Type="Int" />
        <Parameter Name="B" Section="InOut" Type="Int" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'a')}`)}
      ${wire('32', `${ident('22')}${nameCon('23', 'b')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      interfaces: new Map([['fc_x', fcIface]]),
    });
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-U003');
  });
});

describe('lowerPinGraph — nhiều wire vào một pin = OR', () => {
  it('2 wire vào operand của Contact → OR', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      ${acc('22', 'Stop_PB')}
      ${acc('23', 'Motor_Run')}
      ${part('24', 'Contact')}
      ${part('25', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('24', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('24', 'operand')}`)}
      ${wire('32', `${ident('22')}${nameCon('24', 'operand')}`)}
      ${wire('33', `${nameCon('24', 'out')}${nameCon('25', 'in')}`)}
      ${wire('34', `${nameCon('25', 'operand')}${ident('23')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('assign');
    if (stmt?.op !== 'assign') throw new Error('không phải assign');
    expect(stmt.value).toEqual({
      op: 'binary',
      fn: 'and',
      type: 'Bool',
      a: { op: 'const', type: 'Bool', value: true },
      b: {
        op: 'binary',
        fn: 'or',
        type: 'Bool',
        a: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Start_PB' } },
        b: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'Stop_PB' } },
      },
    });
  });
});

describe('lowerPinGraph — lệnh không hỗ trợ (SML-U003)', () => {
  const unknownNet = `<Parts>
    ${acc('21', 'Start_PB')}
    ${acc('22', 'Motor_Run')}
    ${part('23', 'UNKNOWN_BOX_X')}
    ${part('24', 'Coil')}
  </Parts><Wires>
    ${wire('30', `${rail()}${nameCon('23', 'en')}${nameCon('24', 'in')}`)}
    ${wire('31', `${ident('21')}${nameCon('23', 'in')}`)}
    ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
    ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
  </Wires>`;

  it("onUnsupported=skip: SML-U003, không hạ được (block SKIPPED)", () => {
    const { lowered, diagnostics } = lower(unknownNet, {}, 'skip');
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-U003');
  });

  it('onUnsupported=stub: sentinel callSys + fail-safe out = false', () => {
    const { lowered, diagnostics } = lower(unknownNet, {}, 'stub');
    expect(diagnostics.map((d) => d.code)).toContain('SML-U003');
    expect(lowered).toBeDefined();
    expect(lowered?.unsupported).toEqual(['Part UNKNOWN_BOX_X']);
    const sentinel = lowered?.stmts.find((s) => s.op === 'callSys' && s.fn === SML_UNSUPPORTED_SENTINEL);
    expect(sentinel).toBeDefined();
    // Coil sau stub đọc out = false → Motor_Run := false (qua Contact? không —
    // ở đây out của stub nuôi trực tiếp in của Coil → assign với false).
    expect(lowered?.stmts.some((s) => s.op === 'assign')).toBe(true);
  });

  it('onUnsupported=fail: ném Error', () => {
    const { graph } = parseFlgNet(parseNet(unknownNet), 'test.xml');
    expect(graph).toBeDefined();
    if (graph === undefined) throw new Error('không parse được mạng');
    expect(() => lowerPinGraph(graph, testCtx(), { onUnsupported: 'fail' })).toThrow(/SML-U003/);
  });

  it('Call tới block không có trong đợt import → SML-U003', () => {
    const net = `<Parts>
      ${acc('21', 'Start_PB')}
      <Call UId="22"><CallInfo Name="FB_KHONG_CO" BlockType="FB">
        <Instance Scope="GlobalVariable" UId="23"><Component Name="DB_Motor_Inst" /></Instance>
        <Parameter Name="Start" Section="Input" Type="Bool" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('22', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('22', 'start')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {}, 'skip');
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-U003');
  });
});

describe('lowerPinGraph — lỗi SML-E010', () => {
  it('biến global không tìm thấy → SML-E010', () => {
    const net = `<Parts>
      ${acc('21', 'TAG_KHONG_CO')}
      ${acc('22', 'Motor_Run')}
      ${part('23', 'Contact')}
      ${part('24', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'operand')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('biến local không có trong interface → SML-E010', () => {
    const net = `<Parts>
      ${accLocal('21', 'Bien_La')}
      ${accLocal('22', 'Opened')}
      ${part('23', 'Contact')}
      ${part('24', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'operand')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      iface: iface({ output: [{ name: 'Opened', type: 'Bool' }] }),
    });
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('operand của Contact không phải Bool → SML-E010', () => {
    const net = `<Parts>
      ${acc('21', 'Tag_5')}
      ${acc('22', 'Motor_Run')}
      ${part('23', 'Contact')}
      ${part('24', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'operand')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(lowered).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });
});

describe('lowerPinGraph — biến local dạng struct', () => {
  it('#Motor.Speed → static path [Motor, Speed]', () => {
    const motorType = { kind: 'struct', fields: [{ name: 'Speed', type: 'Real' }] } as IrType;
    const net = `<Parts>
      <Access Scope="LocalVariable" UId="21"><Symbol><Component Name="Motor" /><Component Name="Speed" /></Symbol></Access>
      ${acc('22', 'Tag_7')}
      ${part('23', 'MOVE')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'in')}`)}
      ${wire('32', `${nameCon('23', 'out')}${ident('22')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net, {
      iface: iface({ static: [{ name: 'Motor', type: motorType }] }),
    });
    expect(diagnostics).toEqual([]);
    expect(lowered?.stmts).toHaveLength(1);
    const stmt = lowered?.stmts[0];
    expect(stmt?.op).toBe('assign');
    if (stmt?.op !== 'assign') throw new Error('không phải assign');
    expect(stmt.value).toEqual({
      op: 'load',
      type: 'Real',
      ref: { k: 'static', path: ['Motor', 'Speed'] },
    });
  });
});

describe('lowerPinGraph — alias PID_Compact (P6.2.2)', () => {
  const pidPart = `<Part Name="PID_Compact" UId="23"><Instance Scope="GlobalVariable" UId="29"><Component Name="DB_PID1" /></Instance></Part>`;

  it('Part PID_Compact pin interface PID_SIM → callSys PID_SIM + PID-W001', () => {
    const net = `<Parts>
      ${accConst('21', 'Real', '50.0')}
      ${accConst('22', 'Real', '40.0')}
      ${acc('24', 'Out_Real')}
      ${pidPart}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'setpoint')}`)}
      ${wire('32', `${ident('22')}${nameCon('23', 'pv')}`)}
      ${wire('33', `${nameCon('23', 'out')}${ident('24')}`)}
    </Wires>`;
    const { lowered, diagnostics } = lower(net);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(diagnostics.filter((d) => d.code === 'PID-W001')).toHaveLength(1);
    const call = lowered?.stmts.find((s) => s.op === 'callSys');
    expect(call?.op === 'callSys' && call.fn).toBe('PID_SIM');
    if (call?.op === 'callSys') {
      expect(call.inArgs.map(([n]) => n)).toEqual(['Setpoint', 'PV']);
      expect(call.outArgs.map(([n]) => n)).toEqual(['Out']);
    }
  });

  it('Part PID_Compact pin ngoài interface → SML-E010 ồn ào', () => {
    const net = `<Parts>
      ${accConst('21', 'Real', '50.0')}
      ${pidPart}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'tham_so_la')}`)}
    </Wires>`;
    const { diagnostics: parseDiags } = parseFlgNet(parseNet(net), 'test.xml');
    expect(parseDiags.some((d) => d.code === 'SML-E010' && d.message.includes('tham_so_la'))).toBe(true);
  });

  it('Call PID_Compact Parameter ngoài interface → SML-E010 + PID-W001', () => {
    const net = `<Parts>
      ${accConst('21', 'Real', '50.0')}
      <Call UId="23"><CallInfo Name="PID_Compact" BlockType="FB">
        <Instance Scope="GlobalVariable" UId="29"><Component Name="DB_PID1" /></Instance>
        <Parameter Name="Setpoint" Section="Input" Type="Real" />
        <Parameter Name="Tham_So_La" Section="Input" Type="Real" />
      </CallInfo></Call>
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'en')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'setpoint')}`)}
      ${wire('32', `${ident('21')}${nameCon('23', 'tham_so_la')}`)}
    </Wires>`;
    const { diagnostics } = lower(net);
    expect(diagnostics.some((d) => d.code === 'SML-E010' && d.message.includes('Tham_So_La'))).toBe(true);
    expect(diagnostics.some((d) => d.code === 'PID-W001')).toBe(true);
  });
});
