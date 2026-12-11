// Test parse mạng FlgNet SimaticML — @vcs/vendor-siemens (P5.8, M5 §9.6).
import { describe, expect, it } from 'vitest';
import { parseSimaticBlock } from './interface.js';
import { boxSpecFor, parseFlgNet, pinDirection } from './flgnet.js';
import { parseSimaticXml, type XmlNode } from './xml.js';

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

function parse(inner: string): ReturnType<typeof parseFlgNet> {
  return parseFlgNet(parseNet(inner), 'test.xml');
}

const acc = (uid: string, name: string, scope = 'GlobalVariable'): string =>
  `<Access Scope="${scope}" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;

const part = (uid: string, name: string, negated?: string): string =>
  negated === undefined
    ? `<Part Name="${name}" UId="${uid}" />`
    : `<Part Name="${name}" UId="${uid}"><Negated Name="${negated}" /></Part>`;

const wire = (uid: string, ends: string): string => `<Wire UId="${uid}">${ends}</Wire>`;
const rail = (): string => '<Powerrail />';
const ident = (uid: string): string => `<IdentCon UId="${uid}" />`;
const nameCon = (uid: string, pin: string): string => `<NameCon UId="${uid}" Name="${pin}" />`;

/** Mạng 1 của OB1 thật (cấu trúc nguyên văn, tên giữ nguyên để đối chiếu). */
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

describe('parseFlgNet — mạng thật OB1', () => {
  it('mạng 1 OB1: 8 node, 8 wire, thứ tự topo = thứ tự Parts', () => {
    const { graph, diagnostics } = parse(OB1_NET1);
    expect(diagnostics).toEqual([]);
    expect(graph).toBeDefined();
    expect(graph?.nodes.size).toBe(8);
    expect(graph?.wires).toHaveLength(8);
    expect(graph?.order).toEqual(['21', '22', '23', '24', '25', '26', '27', '28']);
  });

  it('Access GlobalVariable + Call FB_Motor + instance + params', () => {
    const { graph } = parse(OB1_NET1);
    const acc21 = graph?.nodes.get('21');
    expect(acc21?.kind).toBe('access');
    expect(acc21?.access).toEqual({ scope: 'GlobalVariable', components: ['Start_PB'] });
    const call = graph?.nodes.get('28');
    expect(call?.kind).toBe('call');
    expect(call?.name).toBe('FB_Motor');
    expect(call?.blockType).toBe('FB');
    expect(call?.instance).toEqual({ scope: 'GlobalVariable', name: 'DB_Motor_Inst' });
    expect(call?.params).toEqual([
      { name: 'Start', section: 'Input', type: 'Bool' },
      { name: 'Stop', section: 'Input', type: 'Bool' },
      { name: 'Permissive', section: 'Input', type: 'Bool' },
      { name: 'Running', section: 'Output', type: 'Bool' },
    ]);
  });

  it('Contact không có Negated → negated rỗng', () => {
    const { graph } = parse(OB1_NET1);
    expect(graph?.nodes.get('25')?.negated.size).toBe(0);
  });
});

describe('parseFlgNet — mạng thật FB_Valve', () => {
  const NET2 = `<Parts>
    ${acc('21', 'Close_Cmd', 'LocalVariable')}
    ${acc('22', 'Opened', 'LocalVariable')}
    ${acc('23', 'Opened', 'LocalVariable')}
    ${part('24', 'Contact', 'operand')}
    ${part('25', 'Contact')}
    ${part('26', 'Coil')}
  </Parts><Wires>
    ${wire('27', `${rail()}${nameCon('24', 'in')}`)}
    ${wire('28', `${ident('21')}${nameCon('24', 'operand')}`)}
    ${wire('29', `${nameCon('24', 'out')}${nameCon('25', 'in')}`)}
    ${wire('30', `${ident('22')}${nameCon('25', 'operand')}`)}
    ${wire('31', `${nameCon('25', 'out')}${nameCon('26', 'in')}`)}
    ${wire('32', `${ident('23')}${nameCon('26', 'operand')}`)}
  </Wires>`;

  it('Negated là child element → negated = {operand}', () => {
    const { graph, diagnostics } = parse(NET2);
    expect(diagnostics).toEqual([]);
    expect(graph?.nodes.get('24')?.negated).toEqual(new Set(['operand']));
    expect(graph?.nodes.get('25')?.negated.size).toBe(0);
    expect(graph?.order).toEqual(['21', '22', '23', '24', '25', '26']);
  });

  it('LiteralConstant Int 10 → constant {Int, 10}', () => {
    const { graph } = parse(
      `<Parts><Access Scope="LiteralConstant" UId="21"><Constant><ConstantType>Int</ConstantType><ConstantValue>10</ConstantValue></Constant></Access>${part('22', 'Coil')}</Parts><Wires>${wire('23', `${rail()}${nameCon('22', 'in')}`)}${wire('24', `${ident('21')}${nameCon('22', 'operand')}`)}</Wires>`,
    );
    expect(graph?.nodes.get('21')?.access).toEqual({
      scope: 'LiteralConstant',
      constant: { type: 'Int', value: '10' },
    });
  });
});

describe('parseFlgNet — lỗi SML-E010', () => {
  it('chu trình: Contact A out → B in, B out → A in', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('20', 'A')}${part('21', 'Contact')}${part('22', 'Contact')}</Parts><Wires>` +
        `${wire('23', `${rail()}${nameCon('21', 'in')}`)}${wire('24', `${nameCon('21', 'out')}${nameCon('22', 'in')}`)}${wire('25', `${nameCon('22', 'out')}${nameCon('21', 'in')}`)}` +
        `${wire('26', `${ident('20')}${nameCon('21', 'operand')}`)}${wire('27', `${ident('20')}${nameCon('22', 'operand')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
    expect(diagnostics[0]?.message).toMatch(/chu trình/);
  });

  it('wire trỏ tới UId không có → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${part('21', 'Contact')}</Parts><Wires>${wire('22', `${rail()}${nameCon('21', 'in')}`)}${wire('23', `${ident('99')}${nameCon('21', 'operand')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('wire có 2 nguồn (Powerrail + IdentCon) → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('21', 'A')}${part('22', 'Contact')}</Parts><Wires>${wire('23', `${rail()}${ident('21')}${nameCon('22', 'in')}`)}${wire('24', `${ident('21')}${nameCon('22', 'operand')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('pin bắt buộc chưa nối (Contact thiếu operand) → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${part('21', 'Contact')}</Parts><Wires>${wire('22', `${rail()}${nameCon('21', 'in')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
    expect(diagnostics[0]?.message).toMatch(/operand/);
  });

  it('UId trùng → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${part('21', 'Contact')}${part('21', 'Coil')}</Parts><Wires />`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('pin không tồn tại ở node (Contact pin foo) → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('21', 'A')}${part('22', 'Contact')}</Parts><Wires>${wire('23', `${rail()}${nameCon('22', 'in')}`)}${wire('24', `${ident('21')}${nameCon('22', 'foo')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });

  it('IdentCon trỏ tới Part (không phải Access) → SML-E010', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${part('21', 'Contact')}</Parts><Wires>${wire('22', `${rail()}${nameCon('21', 'in')}`)}${wire('23', `${ident('21')}${nameCon('21', 'operand')}`)}</Wires>`,
    );
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
    expect(diagnostics.some((d) => d.message.includes('IdentCon'))).toBe(true);
  });

  it('Access không có Symbol/Constant → SML-E010', () => {
    const { graph, diagnostics } = parse(`<Parts><Access Scope="LocalVariable" UId="21" /></Parts><Wires />`);
    expect(graph).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-E010');
  });
});

describe('parseFlgNet — phần tử lạ và hộp lạ', () => {
  it('phần tử lạ trong Parts → W001, graph vẫn trả', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('20', 'A')}${part('21', 'Contact')}<Foo UId="22" /></Parts><Wires>${wire('23', `${rail()}${nameCon('21', 'in')}`)}${wire('24', `${ident('20')}${nameCon('21', 'operand')}`)}</Wires>`,
    );
    expect(graph).toBeDefined();
    expect(diagnostics.map((d) => d.code)).toContain('SML-W001');
  });

  it('Part tên lạ (FooBox) → không E010 ở parse (lowerer báo U003)', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${part('21', 'FooBox')}</Parts><Wires>${wire('22', `${rail()}${nameCon('21', 'en')}`)}</Wires>`,
    );
    expect(graph).toBeDefined();
    expect(diagnostics).toEqual([]);
    expect(graph?.nodes.get('21')?.name).toBe('FooBox');
  });

  it('FlgNet rỗng → graph 0 node, order rỗng', () => {
    const { graph, diagnostics } = parse('<Parts /><Wires />');
    expect(diagnostics).toEqual([]);
    expect(graph?.nodes.size).toBe(0);
    expect(graph?.order).toEqual([]);
  });

  it('tên pin chuẩn hóa lowercase (Name="EN" → en)', () => {
    const { graph } = parse(
      `<Parts>${part('21', 'FooBox')}</Parts><Wires>${wire('22', `${rail()}${nameCon('21', 'EN')}`)}</Wires>`,
    );
    const wireEnds = graph?.wires[0]?.ends;
    expect(wireEnds).toContainEqual({ kind: 'name', uid: '21', pin: 'en' });
  });
});

describe('pinDirection và boxSpecFor', () => {
  it('Contact: in/operand in, out out, foo undefined', () => {
    const { graph } = parse(OB1_NET1);
    const contact = graph?.nodes.get('25');
    expect(contact).toBeDefined();
    if (contact === undefined) return;
    expect(pinDirection(contact, 'in')).toBe('in');
    expect(pinDirection(contact, 'operand')).toBe('in');
    expect(pinDirection(contact, 'out')).toBe('out');
    expect(pinDirection(contact, 'foo')).toBeUndefined();
  });

  it('Coil: operand là target (đích ghi), không phải nguồn', () => {
    const { graph } = parse(
      `<Parts>${acc('21', 'A')}${part('22', 'Coil')}</Parts><Wires>${wire('23', `${rail()}${nameCon('22', 'in')}`)}${wire('24', `${ident('21')}${nameCon('22', 'operand')}`)}</Wires>`,
    );
    const coil = graph?.nodes.get('22');
    expect(coil).toBeDefined();
    if (coil === undefined) return;
    expect(pinDirection(coil, 'in')).toBe('in');
    expect(pinDirection(coil, 'operand')).toBe('target');
    expect(pinDirection(coil, 'out')).toBeUndefined();
  });

  it('Call FC: en in, eno out, Input in, Output/Return out', () => {
    const { graph } = parse(OB1_NET1);
    const call = graph?.nodes.get('28');
    expect(call).toBeDefined();
    if (call === undefined) return;
    expect(pinDirection(call, 'en')).toBe('in');
    expect(pinDirection(call, 'eno')).toBe('out');
    expect(pinDirection(call, 'Start')).toBe('in');
    expect(pinDirection(call, 'Running')).toBe('out');
    expect(pinDirection(call, 'Nope')).toBeUndefined();
  });

  it('boxSpecFor: TON suy từ std def (IN/PT in, Q/ET out)', () => {
    const spec = boxSpecFor('TON');
    expect(spec?.kind).toBe('std');
    expect(spec?.inputs).toEqual(['in', 'pt']);
    expect(spec?.outputs).toEqual(['q', 'et']);
  });

  it('boxSpecFor: ADD/GT/MOVE/CONVERT/NORM_X theo M1 §5.1', () => {
    expect(boxSpecFor('ADD')).toEqual({ kind: 'math', inputs: ['in1', 'in2'], outputs: ['out'] });
    expect(boxSpecFor('GT')).toEqual({ kind: 'compare', inputs: ['in1', 'in2'], outputs: ['out'] });
    expect(boxSpecFor('MOVE')).toEqual({ kind: 'move', inputs: ['in'], outputs: ['out'] });
    expect(boxSpecFor('NORM_X')).toEqual({ kind: 'norm', inputs: ['min', 'value', 'max'], outputs: ['out'] });
  });

  it('boxSpecFor: tên lạ → undefined; tên không phân biệt hoa/thường', () => {
    expect(boxSpecFor('FooBox')).toBeUndefined();
    expect(boxSpecFor('ton')?.kind).toBe('std');
    expect(boxSpecFor('Add')?.kind).toBe('math');
  });
});

describe('parseFlgNet — Part Instance và Call hộp chuẩn (P5.8 lowerer)', () => {
  it('Part TON mang Instance → node.instance đọc được (cùng hình dạng Call)', () => {
    const { graph, diagnostics } = parse(
      `<Parts><Part Name="TON" UId="21"><Instance Scope="GlobalVariable" UId="22"><Component Name="DB_TON1" /></Instance></Part></Parts><Wires>${wire('23', `${rail()}${nameCon('21', 'en')}`)}</Wires>`,
    );
    expect(diagnostics).toEqual([]);
    expect(graph?.nodes.get('21')?.instance).toEqual({ scope: 'GlobalVariable', name: 'DB_TON1' });
  });

  it('Call SFB tới TON: pin in/pt/q/et theo std def (không cần Parameter)', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('21', 'Start_PB')}${acc('22', 'Q_Out')}<Call UId="23"><CallInfo Name="TON" BlockType="SFB"><Instance Scope="GlobalVariable" UId="24"><Component Name="DB_TON1" /></Instance></CallInfo></Call></Parts><Wires>${wire('25', `${rail()}${nameCon('23', 'en')}`)}${wire('26', `${ident('21')}${nameCon('23', 'in')}`)}${wire('27', `${nameCon('23', 'q')}${ident('22')}`)}</Wires>`,
    );
    expect(diagnostics).toEqual([]);
    const call = graph?.nodes.get('23');
    expect(call).toBeDefined();
    if (call === undefined) return;
    expect(pinDirection(call, 'in')).toBe('in');
    expect(pinDirection(call, 'pt')).toBe('in');
    expect(pinDirection(call, 'q')).toBe('out');
    expect(pinDirection(call, 'et')).toBe('out');
    expect(pinDirection(call, 'foo')).toBeUndefined();
  });

  it('wire chạm tới pin của Part lạ → hasUnknownPin, parse vẫn trả graph (lowerer báo U003)', () => {
    const { graph, diagnostics } = parse(
      `<Parts>${acc('21', 'A')}${part('22', 'FooBox')}${part('23', 'Coil')}</Parts><Wires>${wire('24', `${rail()}${nameCon('22', 'en')}${nameCon('23', 'in')}`)}${wire('25', `${ident('21')}${nameCon('22', 'in')}`)}${wire('26', `${nameCon('22', 'out')}${nameCon('23', 'in')}`)}${wire('27', `${nameCon('23', 'operand')}${ident('21')}`)}</Wires>`,
    );
    expect(graph).toBeDefined();
    expect(diagnostics).toEqual([]);
    expect(graph?.wires).toHaveLength(4);
  });
});
