// Test điều phối SimaticBlock → IR logic — @vcs/vendor-siemens (P5.8, M5 §9.6).
import { describe, expect, it } from 'vitest';
import type { IrLValue, IrType } from '@vcs/runtime-iec';
import { parseSimaticBlock, type SimaticBlock } from './interface.js';
import { parseSimaticXml } from './xml.js';
import { simaticBlocksToIr, simaticBlocksToLogic, memberToIrType } from './convert.js';
import { createLogicContext, logicBlockToIr, renderIrAsScl, simaticInterfaceToIr, wrapSclBlock, type LogicOptions } from './logic.js';

/** Parse một doc SimaticML tối thiểu thành SimaticBlock. */
function parseDoc(xml: string): SimaticBlock {
  const doc = parseSimaticXml(xml, 'test.xml');
  const { block, diagnostics } = parseSimaticBlock(doc);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return block;
}

const SECTIONS_V5 = 'xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5"';

function fbDoc(name: string, sections: string, networks: string, language = 'SCL'): SimaticBlock {
  return parseDoc(
    `<Document><Engineering version="V21" /><SW.Blocks.FB ID="1"><AttributeList><Interface><Sections ${SECTIONS_V5}>${sections}</Sections></Interface><Name>${name}</Name><Number>1</Number><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList><ObjectList>${networks}</ObjectList></SW.Blocks.FB></Document>`,
  );
}

function fcDoc(name: string, sections: string, networks: string, language = 'SCL'): SimaticBlock {
  return parseDoc(
    `<Document><Engineering version="V21" /><SW.Blocks.FC ID="1"><AttributeList><Interface><Sections ${SECTIONS_V5}>${sections}</Sections></Interface><Name>${name}</Name><Number>1</Number><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList><ObjectList>${networks}</ObjectList></SW.Blocks.FC></Document>`,
  );
}

function obDoc(name: string, sections: string, networks: string, language = 'LAD'): SimaticBlock {
  return parseDoc(
    `<Document><Engineering version="V21" /><SW.Blocks.OB ID="1"><AttributeList><Interface><Sections ${SECTIONS_V5}>${sections}</Sections></Interface><Name>${name}</Name><Number>1</Number><ProgrammingLanguage>${language}</ProgrammingLanguage><SecondaryType>ProgramCycle</SecondaryType></AttributeList><ObjectList>${networks}</ObjectList></SW.Blocks.OB></Document>`,
  );
}

const compileUnit = (inner: string, language = 'SCL'): string =>
  `<SW.Blocks.CompileUnit ID="2"><AttributeList><NetworkSource>${inner}</NetworkSource><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit>`;

const acc = (name: string, uid: string, scope = 'LocalVariable'): string =>
  `<Access Scope="${scope}" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;

const tok = (text: string, uid: string): string => `<Token Text="${text}" UId="${uid}" />`;
const blank = (uid: string): string => `<Blank UId="${uid}" />`;
const nl = (uid: string): string => `<NewLine UId="${uid}" />`;

const GLOBAL_TYPES: Record<string, IrType> = {
  start_pb: 'Bool',
  stop_pb: 'Bool',
  perm_ok: 'Bool',
  motor_run: 'Bool',
  tag_5: 'Int',
  tag_6: 'Int',
};

function testResolveGlobal(components: readonly string[]): { ref: IrLValue; type: IrType } | undefined {
  const first = components[0] as string;
  const type = GLOBAL_TYPES[first.toLowerCase()];
  if (type === undefined) return undefined;
  if (components.length === 1) return { ref: { k: 'local', name: first }, type };
  return { ref: { k: 'dbField', db: first, path: components.slice(1) }, type };
}

function logicOpts(overrides: Partial<LogicOptions> = {}): LogicOptions {
  return {
    onUnsupported: 'skip',
    udtTypes: new Map(),
    udts: [],
    dbs: [],
    resolveGlobal: testResolveGlobal,
    memberType: (m) => memberToIrType(m, () => undefined),
    ...overrides,
  };
}

/** FB_Motor thu nhỏ: Input Start/Stop/Permissive, Output Running, Static Seal. */
function fbMotorBlock(): SimaticBlock {
  const sections = `<Section Name="Input">
      <Member Name="Start" Datatype="Bool" /><Member Name="Stop" Datatype="Bool" /><Member Name="Permissive" Datatype="Bool" />
    </Section><Section Name="Output"><Member Name="Running" Datatype="Bool" /></Section>
    <Section Name="InOut" /><Section Name="Static"><Member Name="Seal" Datatype="Bool" /></Section>
    <Section Name="Temp" /><Section Name="Constant" />`;
  // #Seal := (#Start AND #Permissive) OR (#Seal AND NOT #Stop);
  // #Running := #Seal;
  const st = `${acc('Seal', '21')}${blank('22')}${tok(':=', '23')}${blank('24')}${tok('(', '25')}${acc('Start', '26')}${blank('27')}${tok('AND', '28')}${blank('29')}${acc('Permissive', '30')}${tok(')', '31')}${blank('32')}${tok('OR', '33')}${blank('34')}${tok('(', '35')}${acc('Seal', '36')}${blank('37')}${tok('AND', '38')}${blank('39')}${tok('NOT', '40')}${blank('41')}${acc('Stop', '42')}${tok(')', '43')}${tok(';', '44')}${nl('45')}${acc('Running', '46')}${blank('47')}${tok(':=', '48')}${blank('49')}${acc('Seal', '50')}${tok(';', '51')}`;
  return fbDoc('FB_Motor', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
}

/** FC_Calc thu nhỏ: Input A/B Int, Return Int; #FC_Calc := #A + #B; */
function fcCalcBlock(): SimaticBlock {
  const sections = `<Section Name="Input">
      <Member Name="A" Datatype="Int" /><Member Name="B" Datatype="Int" />
    </Section><Section Name="Output" /><Section Name="InOut" /><Section Name="Temp" /><Section Name="Constant" />
    <Section Name="Return"><Member Name="Ret_Val" Datatype="Int" /></Section>`;
  const st = `${acc('FC_Calc', '21')}${blank('22')}${tok(':=', '23')}${blank('24')}${acc('A', '25')}${blank('26')}${tok('+', '27')}${blank('28')}${acc('B', '29')}${tok(';', '30')}`;
  return fcDoc('FC_Calc', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
}

describe('simaticInterfaceToIr', () => {
  it('FB_Motor: Input/Output/Static đúng; member informative bị bỏ', () => {
    const block = fbMotorBlock();
    const { iface, diagnostics } = simaticInterfaceToIr(block, (m) => memberToIrType(m, () => undefined));
    expect(diagnostics).toEqual([]);
    expect(iface?.input.map((v) => v.name)).toEqual(['Start', 'Stop', 'Permissive']);
    expect(iface?.output.map((v) => v.name)).toEqual(['Running']);
    expect(iface?.static.map((v) => v.name)).toEqual(['Seal']);
    expect(iface?.returnType).toBeUndefined();
  });

  it('FC_Calc: returnType Int + temp mang tên FC', () => {
    const block = fcCalcBlock();
    const { iface, diagnostics } = simaticInterfaceToIr(block, (m) => memberToIrType(m, () => undefined));
    expect(diagnostics).toEqual([]);
    expect(iface?.input.map((v) => v.name)).toEqual(['A', 'B']);
    expect(iface?.returnType).toBe('Int');
    expect(iface?.temp).toEqual([{ name: 'FC_Calc', type: 'Int' }]);
  });

  it('OB Main: member informative bị bỏ → interface rỗng', () => {
    const block = obDoc(
      'Main',
      `<Section Name="Input"><Member Name="Initial_Call" Datatype="Bool" Informative="true" /><Member Name="Remanence" Datatype="Bool" Informative="true" /></Section><Section Name="Temp" /><Section Name="Constant" />`,
      '',
    );
    const { iface, diagnostics } = simaticInterfaceToIr(block, (m) => memberToIrType(m, () => undefined));
    expect(diagnostics).toEqual([]);
    expect(iface?.input).toEqual([]);
  });

  it('member kiểu chưa hỗ trợ (String) → SML-U010, iface undefined', () => {
    const block = fbDoc(
      'FB_X',
      `<Section Name="Input"><Member Name="Name" Datatype="String" /></Section><Section Name="Output" /><Section Name="InOut" /><Section Name="Static" /><Section Name="Temp" /><Section Name="Constant" />`,
      '',
    );
    const { iface, diagnostics } = simaticInterfaceToIr(block, (m) => memberToIrType(m, () => undefined));
    expect(iface).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-U010');
  });
});

describe('wrapSclBlock', () => {
  it('FB_Motor: FUNCTION_BLOCK + VAR sections + BEGIN + END_FUNCTION_BLOCK; bodyStartLine đúng', () => {
    const block = fbMotorBlock();
    const { text, bodyStartLine } = wrapSclBlock(block, '#Seal := TRUE;');
    expect(text).toContain('FUNCTION_BLOCK "FB_Motor"');
    expect(text).toContain('VAR_INPUT');
    expect(text).toContain('Start : Bool;');
    expect(text).toContain('VAR_OUTPUT');
    expect(text).toContain('Running : Bool;');
    expect(text).toContain('VAR\n    Seal : Bool;');
    expect(text).toContain('BEGIN');
    expect(text).toContain('#Seal := TRUE;');
    expect(text).toContain('END_FUNCTION_BLOCK');
    // Đếm dòng header: FUNCTION_BLOCK + VAR_INPUT(3+2) + VAR_OUTPUT(1+2) + VAR(1+2) + BEGIN.
    const lines = text.split('\n');
    expect(lines[bodyStartLine - 1]).toBe('#Seal := TRUE;');
  });

  it('FC_Calc: FUNCTION + kiểu trả về', () => {
    const block = fcCalcBlock();
    const { text } = wrapSclBlock(block, '#FC_Calc := #A + #B;');
    expect(text).toContain('FUNCTION "FC_Calc" : Int');
    expect(text).toContain('END_FUNCTION');
  });
});

describe('simaticBlocksToLogic — SCL', () => {
  it('FB_Motor SCL → IrBlock, body 2 assign; generatedScl là source đầy đủ', () => {
    const block = fbMotorBlock();
    const { ctx } = createLogicContext([block], logicOpts());
    expect(ctx).toBeDefined();
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('converted');
    expect(r.diagnostics).toEqual([]);
    expect(r.irBlock?.kind).toBe('FB');
    expect(r.irBlock?.body).toHaveLength(2);
    expect(r.irBlock?.body[0]?.op).toBe('assign');
    expect(r.irBlock?.body[1]?.op).toBe('assign');
    expect(r.generatedScl).toContain('FUNCTION_BLOCK "FB_Motor"');
    expect(r.generatedScl).toContain('#Seal := (#Start AND #Permissive) OR (#Seal AND NOT #Stop);');
    expect(r.networksConverted).toBe(1);
    expect(r.networksTotal).toBe(1);
  });

  it('FC_Calc SCL → IrBlock, returnType Int; body gán temp FC_Calc', () => {
    const block = fcCalcBlock();
    const { ctx } = createLogicContext([block], logicOpts());
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('converted');
    expect(r.irBlock?.interface.returnType).toBe('Int');
    expect(r.irBlock?.body).toHaveLength(1);
  });

  it('SCL lỗi cú pháp → SKIPPED, giữ diagnostic SCL-* gốc (file về XML)', () => {
    const sections = `<Section Name="Input"><Member Name="A" Datatype="Int" /></Section><Section Name="Output" /><Section Name="InOut" /><Section Name="Temp" /><Section Name="Constant" />`;
    // Thiếu ';' sau #A → lỗi parse.
    const st = `${acc('A', '21')}${blank('22')}${tok(':=', '23')}${blank('24')}${acc('A', '25')}`;
    const block = fbDoc('FB_Bad', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
    const { ctx } = createLogicContext([block], logicOpts());
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('skipped');
    expect(r.irBlock).toBeUndefined();
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics[0]?.file).toBe('test.xml');
    expect(r.diagnostics[0]?.code.startsWith('SCL-')).toBe(true);
  });

  it('SCL gọi FC lạ ở vị trí câu lệnh + stub → sentinel callSys, block partial', () => {
    const sections = `<Section Name="Input"><Member Name="A" Datatype="Int" /></Section><Section Name="Output" /><Section Name="InOut" /><Section Name="Temp" /><Section Name="Constant" />`;
    // FC_La(#A); — call ở vị trí câu lệnh.
    const st = `${tok('FC_La', '21')}${tok('(', '22')}${acc('A', '23')}${tok(')', '24')}${tok(';', '25')}`;
    const block = fbDoc('FB_Stub', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
    const { ctx } = createLogicContext([block], logicOpts({ onUnsupported: 'stub' }));
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('partial');
    expect(r.irBlock).toBeDefined();
    expect(r.unsupported).toContain('Call FC_La');
    expect(r.diagnostics.map((d) => d.code)).toContain('SML-U003');
    const sentinel = r.irBlock?.body.find((s) => s.op === 'callSys' && s.fn === '__SML_UNSUPPORTED__');
    expect(sentinel).toBeDefined();
  });

  it('SCL gọi FC lạ ở vị trí câu lệnh + skip → SKIPPED + SML-U003', () => {
    const sections = `<Section Name="Input"><Member Name="A" Datatype="Int" /></Section><Section Name="Output" /><Section Name="InOut" /><Section Name="Temp" /><Section Name="Constant" />`;
    const st = `${tok('FC_La', '21')}${tok('(', '22')}${acc('A', '23')}${tok(')', '24')}${tok(';', '25')}`;
    const block = fbDoc('FB_Skip', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
    const { ctx } = createLogicContext([block], logicOpts({ onUnsupported: 'skip' }));
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('skipped');
    expect(r.diagnostics.map((d) => d.code)).toContain('SML-U003');
  });

  it('SCL gọi FC lạ ở vị trí biểu thức + stub → fallback skip + SML-U003', () => {
    const sections = `<Section Name="Input"><Member Name="A" Datatype="Int" /></Section><Section Name="Output"><Member Name="B" Datatype="Int" /></Section><Section Name="InOut" /><Section Name="Temp" /><Section Name="Constant" />`;
    // #B := FC_La(#A); — call ở vị trí biểu thức.
    const st = `${acc('B', '21')}${blank('22')}${tok(':=', '23')}${blank('24')}${tok('FC_La', '25')}${tok('(', '26')}${acc('A', '27')}${tok(')', '28')}${tok(';', '29')}`;
    const block = fbDoc('FB_Expr', sections, compileUnit(`<StructuredText>${st}</StructuredText>`));
    const { ctx } = createLogicContext([block], logicOpts({ onUnsupported: 'stub' }));
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('skipped');
    expect(r.diagnostics.map((d) => d.code)).toContain('SML-U003');
  });
});

describe('simaticBlocksToLogic — LAD/FlgNet', () => {
  it('OB Main LAD (Contact → Coil) → IrBlock + generatedScl render đơn giản', () => {
    const accG = (uid: string, name: string): string =>
      `<Access Scope="GlobalVariable" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;
    const part = (uid: string, name: string): string => `<Part Name="${name}" UId="${uid}" />`;
    const wire = (uid: string, ends: string): string => `<Wire UId="${uid}">${ends}</Wire>`;
    const rail = (): string => '<Powerrail />';
    const ident = (uid: string): string => `<IdentCon UId="${uid}" />`;
    const nameCon = (uid: string, pin: string): string => `<NameCon UId="${uid}" Name="${pin}" />`;
    const net = `<FlgNet><Parts>
      ${accG('21', 'Start_PB')}
      ${accG('22', 'Motor_Run')}
      ${part('23', 'Contact')}
      ${part('24', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'operand')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires></FlgNet>`;
    const block = obDoc(
      'Main',
      `<Section Name="Input"><Member Name="Initial_Call" Datatype="Bool" Informative="true" /></Section><Section Name="Temp" /><Section Name="Constant" />`,
      compileUnit(net, 'LAD'),
      'LAD',
    );
    const { ctx } = createLogicContext([block], logicOpts());
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('converted');
    expect(r.diagnostics).toEqual([]);
    expect(r.irBlock?.kind).toBe('OB');
    expect(r.irBlock?.number).toBe(1);
    expect(r.irBlock?.body).toHaveLength(1);
    expect(r.generatedScl).toContain('Motor_Run');
    expect(r.generatedScl).toContain('Start_PB');
  });

  it('ngôn ngữ STL → SML-U001, SKIPPED', () => {
    const block = fbDoc(
      'FB_STL',
      `<Section Name="Input" /><Section Name="Output" /><Section Name="InOut" /><Section Name="Static" /><Section Name="Temp" /><Section Name="Constant" />`,
      compileUnit('<STL></STL>', 'STL'),
      'STL',
    );
    const { ctx } = createLogicContext([block], logicOpts());
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('skipped');
    expect(r.diagnostics.map((d) => d.code)).toContain('SML-U001');
  });

  it('<NetworkSource /> rỗng → bỏ qua, đếm networksEmpty (OQ-447), block converted rỗng', () => {
    const block = obDoc(
      'Main',
      `<Section Name="Input" /><Section Name="Temp" /><Section Name="Constant" />`,
      `<SW.Blocks.CompileUnit ID="2"><AttributeList><NetworkSource /><ProgrammingLanguage>LAD</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit>`,
      'LAD',
    );
    const { ctx } = createLogicContext([block], logicOpts());
    if (ctx === undefined) throw new Error('không tạo được ctx');
    const r = logicBlockToIr(block, ctx);
    expect(r.status).toBe('converted');
    expect(r.irBlock?.body).toEqual([]);
    expect(r.networksConverted).toBe(0);
    expect(r.networksTotal).toBe(1);
    expect(r.networksEmpty).toBe(1);
  });
});

describe('simaticBlocksToLogic — tập hợp + std InstanceDB', () => {
  it('FB_Motor + FC_Calc + OB Main: 3 block converted, metrics đủ', () => {
    const motor = fbMotorBlock();
    const calc = fcCalcBlock();
    const accG = (uid: string, name: string): string =>
      `<Access Scope="GlobalVariable" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;
    const part = (uid: string, name: string): string => `<Part Name="${name}" UId="${uid}" />`;
    const wire = (uid: string, ends: string): string => `<Wire UId="${uid}">${ends}</Wire>`;
    const rail = (): string => '<Powerrail />';
    const ident = (uid: string): string => `<IdentCon UId="${uid}" />`;
    const nameCon = (uid: string, pin: string): string => `<NameCon UId="${uid}" Name="${pin}" />`;
    const net = `<FlgNet><Parts>
      ${accG('21', 'Start_PB')}
      ${accG('22', 'Motor_Run')}
      ${part('23', 'Contact')}
      ${part('24', 'Coil')}
    </Parts><Wires>
      ${wire('30', `${rail()}${nameCon('23', 'in')}`)}
      ${wire('31', `${ident('21')}${nameCon('23', 'operand')}`)}
      ${wire('32', `${nameCon('23', 'out')}${nameCon('24', 'in')}`)}
      ${wire('33', `${nameCon('24', 'operand')}${ident('22')}`)}
    </Wires></FlgNet>`;
    const main = obDoc(
      'Main',
      `<Section Name="Input"><Member Name="Initial_Call" Datatype="Bool" Informative="true" /></Section><Section Name="Temp" /><Section Name="Constant" />`,
      compileUnit(net, 'LAD'),
      'LAD',
    );
    const result = simaticBlocksToLogic([motor, calc, main], {
      onUnsupported: 'skip',
      resolveGlobal: testResolveGlobal,
    });
    expect(result.metrics.blocksTotal).toBe(3);
    expect(result.metrics.blocksConverted).toBe(3);
    expect(result.metrics.blocksSkipped).toBe(0);
    expect(result.metrics.networksConverted).toBe(3);
    expect(result.metrics.networksEmpty).toBe(0);
    expect(result.irBlocks).toHaveLength(3);
    expect(result.generatedScl).toHaveLength(3);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('InstanceDB của TON → IrDb từ std def layout (16 byte)', () => {
    const dbDoc = parseDoc(
      `<Document><Engineering version="V21" /><SW.Blocks.InstanceDB ID="1"><AttributeList><Interface><Sections ${SECTIONS_V5}><Section Name="Static" /></Sections></Interface><Name>DB_TON1</Name><Number>10</Number><InstanceOfName>TON</InstanceOfName><InstanceOfType>SFB</InstanceOfType></AttributeList></SW.Blocks.InstanceDB></Document>`,
    );
    const converted = simaticBlocksToIr([dbDoc]);
    expect(converted.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const db = converted.dbs.find((d) => d.name === 'DB_TON1');
    expect(db).toBeDefined();
    expect(db?.fbName).toBe('TON');
    expect(db?.size).toBe(16);
    expect(db?.fields.length).toBeGreaterThan(0);
  });

  it('member kiểu TON trong FB → struct từ std def layout (multi-instance)', () => {
    const block = fbDoc(
      'FB_Timer',
      `<Section Name="Input" /><Section Name="Output" /><Section Name="InOut" /><Section Name="Static"><Member Name="T1" Datatype="TON" /></Section><Section Name="Temp" /><Section Name="Constant" />`,
      '',
    );
    const { iface, diagnostics } = simaticInterfaceToIr(block, (m) => memberToIrType(m, () => undefined));
    expect(diagnostics).toEqual([]);
    const t1 = iface?.static.find((v) => v.name === 'T1');
    const t1Type = t1?.type;
    expect(typeof t1Type === 'object' && t1Type.kind).toBe('struct');
    if (typeof t1Type === 'object' && t1Type.kind === 'struct') {
      expect(t1Type.name).toBe('TON');
      const { fields } = t1Type;
      expect(fields).not.toEqual([]);
    }
  });
});

describe('renderIrAsScl', () => {
  it('if/callFb/callFc/callSys/convert/intrinsic/case/for/while -> SCL don gian', () => {
    const body = [
      { op: 'assign', target: { k: 'local', name: 'A' }, value: { op: 'const', type: 'Int', value: 1 } },
      {
        op: 'if',
        cond: { op: 'load', type: 'Bool', ref: { k: 'local', name: 'A' } },
        then: [{ op: 'assign', target: { k: 'local', name: 'B' }, value: { op: 'convert', from: 'Int', to: 'Real', a: { op: 'const', type: 'Int', value: 2 } } }],
        elsif: [],
        else: [{ op: 'assign', target: { k: 'local', name: 'B' }, value: { op: 'intrinsic', fn: 'MIN', type: 'Int', args: [{ op: 'const', type: 'Int', value: 3 }] } }],
      },
      {
        op: 'callFb',
        instance: { k: 'dbField', db: 'DB_Motor_Inst', path: [] },
        block: 'FB_Motor',
        inArgs: [['Start', { op: 'const', type: 'Bool', value: true }]],
        outArgs: [['Running', { k: 'local', name: 'Motor_Run' }]],
        inoutArgs: [],
      },
      {
        op: 'callFc',
        block: 'FC_Calc',
        args: [['A', { op: 'const', type: 'Int', value: 3 }]],
        ret: { k: 'local', name: 'Tag_6' },
      },
      { op: 'callSys', fn: 'TON', instance: { k: 'dbField', db: 'DB_TON1', path: [] }, inArgs: [], outArgs: [] },
      {
        op: 'case',
        sel: { op: 'const', type: 'Int', value: 1 },
        arms: [{ labels: [1], body: [{ op: 'exit' }] }],
        else: [{ op: 'return' }],
      },
      {
        op: 'for',
        var: 'I',
        from: { op: 'const', type: 'Int', value: 0 },
        to: { op: 'const', type: 'Int', value: 9 },
        body: [{ op: 'continue' }],
      },
      { op: 'while', cond: { op: 'const', type: 'Bool', value: false }, body: [] },
    ] as never;
    const scl = renderIrAsScl('Main', body);
    expect(scl).toContain('// Generated SCL (simple render) for LAD/FBD block "Main"');
    expect(scl).toContain('#A := 1;');
    expect(scl).toContain('IF #A THEN');
    expect(scl).toContain('Real_TO_Int(2)');
    expect(scl).toContain('MIN(3)');
    expect(scl).toContain('"DB_Motor_Inst"("FB_Motor", Start := TRUE, Running => #Motor_Run);');
    expect(scl).toContain('#Tag_6 := FC_Calc(A := 3);');
    expect(scl).toContain('TON("DB_TON1");');
    expect(scl).toContain('CASE 1 OF');
    expect(scl).toContain('FOR #I := 0 TO 9 DO');
    expect(scl).toContain('WHILE FALSE DO');
    expect(scl).toContain('EXIT;');
    expect(scl).toContain('RETURN;');
    expect(scl).toContain('CONTINUE;');
  });
});

describe('logicBlockToIr — onUnsupported fail', () => {
  it('STL + fail -> throw SML-U001', () => {
    const block = fbDoc(
      'FB_STL',
      `<Section Name="Input" /><Section Name="Output" /><Section Name="InOut" /><Section Name="Static" /><Section Name="Temp" /><Section Name="Constant" />`,
      compileUnit('<STL></STL>', 'STL'),
      'STL',
    );
    const { ctx } = createLogicContext([block], logicOpts({ onUnsupported: 'fail' }));
    if (ctx === undefined) throw new Error('không tạo được ctx');
    expect(() => logicBlockToIr(block, ctx)).toThrow(/SML-U001/);
  });
});

describe('alias PID_Compact SimaticML (P6.2.2, fixture tổng hợp)', () => {
  it('InstanceDB PID_Compact: PID-W001, fbName chuẩn hóa PID_SIM, layout 92 byte', async () => {
    const { readFileSync } = await import('node:fs');
    const xml = readFileSync(
      new URL('../../../../fixtures/pid-compact-synth/pid-instance-db.xml', import.meta.url),
      'utf8',
    );
    const block = parseDoc(xml);
    expect(block.instanceOfName).toBe('PID_Compact');
    const converted = simaticBlocksToIr([block]);
    expect(converted.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const warnings = converted.diagnostics.filter((d) => d.code === 'PID-W001');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.severity).toBe('warning');
    const db = converted.dbs.find((d) => d.name === 'DB_PID_Inst');
    expect(db?.fbName).toBe('PID_SIM');
    expect(db?.size).toBe(92);
    expect(db?.fields.some((f) => f.name === 'Out')).toBe(true);
  });

  it('member Datatype=PID_Compact trong GlobalDB: PID-W001 + struct PID_SIM', () => {
    const block = parseDoc(
      `<Document><Engineering version="V21" /><SW.Blocks.GlobalDB ID="1"><AttributeList><Interface><Sections ${SECTIONS_V5}><Section Name="Static"><Member Name="pid" Datatype="PID_Compact" /></Section></Sections></Interface><Name>DB_Loop</Name><Number>9</Number></AttributeList></SW.Blocks.GlobalDB></Document>`,
    );
    const converted = simaticBlocksToIr([block]);
    expect(converted.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(converted.diagnostics.filter((d) => d.code === 'PID-W001')).toHaveLength(1);
    const db = converted.dbs.find((d) => d.name === 'DB_Loop');
    expect(db?.size).toBe(92);
  });
});
