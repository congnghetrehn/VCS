// Test dựng lại SCL từ StructuredText SimaticML — @vcs/vendor-siemens (P5.8, M5 §9.5).
import { describe, expect, it } from 'vitest';
import { parseSimaticBlock } from './interface.js';
import { reconstructSclText } from './structured-text.js';
import { parseSimaticXml, type XmlNode } from './xml.js';

/** Bọc một đoạn `<StructuredText>` thành doc SimaticML tối thiểu, trả node StructuredText. */
function parseSt(inner: string, language = 'SCL'): XmlNode {
  const doc = parseSimaticXml(
    `<Document><Engineering version="V21" /><SW.Blocks.FB ID="1"><AttributeList><Name>FB_X</Name><Number>1</Number><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList><ObjectList><SW.Blocks.CompileUnit ID="2"><AttributeList><NetworkSource><StructuredText>${inner}</StructuredText></NetworkSource><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit></ObjectList></SW.Blocks.FB></Document>`,
    'test.xml',
  );
  const { block } = parseSimaticBlock(doc);
  const src = block.networks[0]?.source;
  if (src === undefined) throw new Error('không có network source');
  return src;
}

function reconstruct(inner: string, language = 'SCL'): ReturnType<typeof reconstructSclText> {
  return reconstructSclText(parseSt(inner, language), 'test.xml');
}

const acc = (name: string, uid: string, scope = 'LocalVariable'): string =>
  `<Access Scope="${scope}" UId="${uid}"><Symbol><Component Name="${name}" /></Symbol></Access>`;

describe('reconstructSclText — dựng cơ bản', () => {
  it('gán đơn: #Out := #In1 AND #In2;', () => {
    const result = reconstruct(
      `${acc('Out', '21')}<Blank UId="22" /><Token Text=":=" UId="23" /><Blank UId="24" />${acc('In1', '25')}<Blank UId="26" /><Token Text="AND" UId="27" /><Blank UId="28" />${acc('In2', '29')}<Token Text=";" UId="30" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#Out := #In1 AND #In2;');
    expect(result.scl?.tokens).toBe(10);
  });

  it('NewLine → 1 LF; không thêm newline cuối nếu file không có', () => {
    const result = reconstruct(
      `${acc('A', '21')}<Token Text=";" UId="22" /><NewLine UId="23" />${acc('B', '24')}<Token Text=";" UId="25" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#A;\n#B;');
  });

  it('Blank Num=3 → 3 space; NewLine Num=2 → 2 LF', () => {
    const result = reconstruct(
      `${acc('A', '21')}<Blank UId="22" Num="3" /><Token Text=":=" UId="23" /><NewLine UId="24" Num="2" />${acc('B', '25')}<Token Text=";" UId="26" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#A   :=\n\n#B;');
  });

  it('tokenMap: (line, col) → UId', () => {
    const result = reconstruct(
      `${acc('Seal', '21')}<Blank UId="24" /><Token Text=":=" UId="25" /><Blank UId="26" /><Token Text="(" UId="27" />${acc('Start', '28')}<Token Text=";" UId="29" /><NewLine UId="30" />${acc('Running', '31')}<Token Text=";" UId="32" />`,
    );
    expect(result.ok).toBe(true);
    const map = result.scl?.tokenMap;
    expect(map?.get('1:1')).toBe('21');
    expect(map?.get('1:6')).toBe('24');
    expect(map?.get('1:7')).toBe('25');
    expect(map?.get('1:10')).toBe('27');
    expect(map?.get('1:11')).toBe('28');
    expect(map?.get('2:1')).toBe('31');
  });

  it('StructuredText rỗng → ok, text rỗng, 0 token', () => {
    const result = reconstruct('');
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('');
    expect(result.scl?.tokens).toBe(0);
  });

  it('Token chứa ký tự XML (&lt;) → giải mã', () => {
    const result = reconstruct(
      `${acc('A', '21')}<Blank UId="22" /><Token Text="&lt;" UId="23" /><Blank UId="24" />${acc('B', '25')}<Token Text=";" UId="26" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#A < #B;');
  });
});

describe('reconstructSclText — Access', () => {
  it('GlobalVariable nhiều component → "DB"."Motor"."Speed"', () => {
    const result = reconstruct(
      `<Access Scope="GlobalVariable" UId="21"><Symbol><Component Name="DB_Config" /><Component Name="Motor" /><Component Name="Speed" /></Symbol></Access><Token Text=";" UId="22" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('"DB_Config"."Motor"."Speed";');
  });

  it('LocalVariable nhiều component → #Motor.Speed', () => {
    const result = reconstruct(
      `<Access Scope="LocalVariable" UId="21"><Symbol><Component Name="Motor" /><Component Name="Speed" /></Symbol></Access><Token Text=";" UId="22" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#Motor.Speed;');
  });

  it.each([
    ['Int', '10', '10'],
    ['DInt', '-5', '-5'],
    ['Real', '1.5', '1.5'],
    ['Time', 'T#2s', 'T#2s'],
    ['Bool', 'true', 'TRUE'],
    ['Bool', 'false', 'FALSE'],
    ['String', 'hi', "'hi'"],
    ['Char', 'x', "'x'"],
  ])('LiteralConstant %s %s → %s', (type, value, expected) => {
    const result = reconstruct(
      `<Access Scope="LiteralConstant" UId="21"><Constant><ConstantType>${type}</ConstantType><ConstantValue>${value}</ConstantValue></Constant></Access><Token Text=";" UId="22" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe(`${expected};`);
  });

  it("String chứa dấu ' → gấp đôi", () => {
    const result = reconstruct(
      `<Access Scope="LiteralConstant" UId="21"><Constant><ConstantType>String</ConstantType><ConstantValue>o'clock</ConstantValue></Constant></Access><Token Text=";" UId="22" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe(`'o''clock';`);
  });

  it('Scope lạ → dựng thất bại + SML-W001', () => {
    const result = reconstruct(
      `<Access Scope="WeirdScope" UId="21"><Symbol><Component Name="A" /></Symbol></Access>`,
    );
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toContain('SML-W001');
    expect(result.diagnostics[0]?.message).toMatch(/Không dựng được SCL/);
  });

  it('LiteralConstant kiểu lạ → dựng thất bại + SML-W001', () => {
    const result = reconstruct(
      `<Access Scope="LiteralConstant" UId="21"><Constant><ConstantType>DTL</ConstantType><ConstantValue>2026-01-01</ConstantValue></Constant></Access>`,
    );
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toContain('SML-W001');
  });

  it('Access không có Symbol/Constant → dựng thất bại', () => {
    const result = reconstruct(`<Access Scope="LocalVariable" UId="21" />`);
    expect(result.ok).toBe(false);
  });
});

describe('reconstructSclText — Call', () => {
  it('gọi FC: "FC_Calc"(A := #A, B := 10)', () => {
    const result = reconstruct(
      `${acc('FC_Calc', '21')}<Blank UId="22" /><Token Text=":=" UId="23" /><Blank UId="24" />` +
        `<Call UId="25"><CallInfo Name="FC_Calc" BlockType="FC">` +
        `<Parameter Name="A" Section="Input" Type="Int">${acc('A', '26')}</Parameter>` +
        `<Parameter Name="B" Section="Input" Type="Int"><Access Scope="LiteralConstant" UId="27"><Constant><ConstantType>Int</ConstantType><ConstantValue>10</ConstantValue></Constant></Access></Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="28" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#FC_Calc := "FC_Calc"(A := #A, B := 10);');
  });

  it('gọi FB qua instance global: "DB_Motor_Inst"(Start := #Start, Running => #Running)', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FB_Motor" BlockType="FB">` +
        `<Instance Scope="GlobalVariable" UId="22"><Component Name="DB_Motor_Inst" /></Instance>` +
        `<Parameter Name="Start" Section="Input" Type="Bool">${acc('Start', '23')}</Parameter>` +
        `<Parameter Name="Running" Section="Output" Type="Bool">${acc('Running', '24')}</Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="25" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('"DB_Motor_Inst"(Start := #Start, Running => #Running);');
  });

  it('gọi FB qua instance local: #Inst(Start := #Start)', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FB_Motor" BlockType="FB">` +
        `<Instance Scope="LocalVariable" UId="22"><Component Name="Inst" /></Instance>` +
        `<Parameter Name="Start" Section="Input" Type="Bool">${acc('Start', '23')}</Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="24" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('#Inst(Start := #Start);');
  });

  it('tham số Output không giá trị → bỏ qua', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FC_X" BlockType="FC">` +
        `<Parameter Name="A" Section="Input" Type="Int">${acc('A', '22')}</Parameter>` +
        `<Parameter Name="Q" Section="Output" Type="Bool" />` +
        `</CallInfo></Call><Token Text=";" UId="23" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('"FC_X"(A := #A);');
  });

  it('tham số Input không giá trị → dựng thất bại', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FC_X" BlockType="FC">` +
        `<Parameter Name="A" Section="Input" Type="Int" />` +
        `</CallInfo></Call><Token Text=";" UId="22" />`,
    );
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toContain('SML-W001');
  });

  it('tham số Return → dựng thất bại (OQ-448)', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FC_X" BlockType="FC">` +
        `<Parameter Name="Ret_Val" Section="Return" Type="Int">${acc('A', '22')}</Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="23" />`,
    );
    expect(result.ok).toBe(false);
  });

  it('gọi FB không có Instance → dựng thất bại', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FB_Motor" BlockType="FB">` +
        `<Parameter Name="Start" Section="Input" Type="Bool">${acc('Start', '22')}</Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="23" />`,
    );
    expect(result.ok).toBe(false);
  });

  it('Call không có CallInfo → dựng thất bại', () => {
    const result = reconstruct(`<Call UId="21" /><Token Text=";" UId="22" />`);
    expect(result.ok).toBe(false);
  });

  it('tokenMap ghi UId của Call tại vị trí callee', () => {
    const result = reconstruct(
      `<Call UId="21"><CallInfo Name="FC_X" BlockType="FC">` +
        `<Parameter Name="A" Section="Input" Type="Int">${acc('A', '22')}</Parameter>` +
        `</CallInfo></Call><Token Text=";" UId="23" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.tokenMap.get('1:1')).toBe('21');
    // Access #A bên trong tham số vẫn có trong tokenMap (vị trí tuyệt đối).
    expect(result.scl?.text).toBe('"FC_X"(A := #A);');
    expect(result.scl?.tokenMap.get('1:13')).toBe('22');
  });
});

describe('reconstructSclText — Comment và lỗi', () => {
  it('Comment → (* note *); LineComment → // note', () => {
    const result = reconstruct(
      `<Comment UId="21">ghi chú</Comment><NewLine UId="22" /><LineComment UId="23">dòng chú</LineComment><NewLine UId="24" />${acc('A', '25')}<Token Text=";" UId="26" />`,
    );
    expect(result.ok).toBe(true);
    expect(result.scl?.text).toBe('(* ghi chú *)\n// dòng chú\n#A;');
  });

  it('Comment chứa *) → dựng thất bại', () => {
    const result = reconstruct(`<Comment UId="21">a *) b</Comment>`);
    expect(result.ok).toBe(false);
  });

  it('phần tử lạ → dựng thất bại + SML-W001', () => {
    const result = reconstruct(`${acc('A', '21')}<Foo UId="22" /><Token Text=";" UId="23" />`);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toContain('SML-W001');
    expect(result.diagnostics[0]?.message).toMatch(/<Foo>/);
  });

  it('Token thiếu Text → dựng thất bại', () => {
    const result = reconstruct(`${acc('A', '21')}<Token UId="22" />`);
    expect(result.ok).toBe(false);
  });

  it('Blank Num âm → dựng thất bại', () => {
    const result = reconstruct(`${acc('A', '21')}<Blank UId="22" Num="-1" />`);
    expect(result.ok).toBe(false);
  });
});
