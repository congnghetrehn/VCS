// Test parse block/interface SimaticML — @vcs/vendor-siemens (P5.7, M5 §9.4).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  datatypeToFieldType,
  engineeringVersionOf,
  memberToFieldType,
  parseDatatype,
  parseSimaticBlock,
  parseStartValue,
  udtFieldsMap,
} from './interface.js';
import { parseSimaticXml } from './xml.js';

function loadFixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
}

function parseFixture(name: string): ReturnType<typeof parseSimaticBlock> {
  return parseSimaticBlock(parseSimaticXml(loadFixture(name), name));
}

describe('parseDatatype', () => {
  it.each([
    ['Bool', { kind: 'primitive', type: 'Bool' }],
    ['Real', { kind: 'primitive', type: 'Real' }],
    ['DInt', { kind: 'primitive', type: 'DInt' }],
    ['Time', { kind: 'primitive', type: 'Time' }],
  ])('%s -> primitive', (raw, expected) => {
    expect(parseDatatype(raw)).toEqual({ ok: true, datatype: expected });
  });

  it('"UDT_Pump" -> udt', () => {
    expect(parseDatatype('"UDT_Pump"')).toEqual({ ok: true, datatype: { kind: 'udt', name: 'UDT_Pump' } });
  });

  it('Array[0..3] of Int -> array', () => {
    expect(parseDatatype('Array[0..3] of Int')).toEqual({
      ok: true,
      datatype: { kind: 'array', lo: 0, hi: 3, elem: { kind: 'primitive', type: 'Int' } },
    });
  });

  it('Array[1..2] of "UDT_Pump" -> array of udt', () => {
    expect(parseDatatype('Array[1..2] of "UDT_Pump"')).toEqual({
      ok: true,
      datatype: { kind: 'array', lo: 1, hi: 2, elem: { kind: 'udt', name: 'UDT_Pump' } },
    });
  });

  it('Array[5..2] of Int -> khong hop le (lo > hi)', () => {
    expect(parseDatatype('Array[5..2] of Int').ok).toBe(false);
  });

  it('String -> khong ho tro (SML-U010)', () => {
    const result = parseDatatype('String');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/SML-U010/);
  });

  it('TON (ten hop chuan khong trich dan) -> udt de lay struct tu def layout (P5.8)', () => {
    expect(parseDatatype('TON')).toEqual({ ok: true, datatype: { kind: 'udt', name: 'TON' } });
  });

  it('chuoi rong -> khong hop le', () => {
    expect(parseDatatype('').ok).toBe(false);
  });
});

describe('parseStartValue', () => {
  it('Bool true/false (khong phan biet hoa/thuong)', () => {
    expect(parseStartValue('true', 'Bool')).toBe(true);
    expect(parseStartValue('FALSE', 'Bool')).toBe(false);
  });

  it('Real 250.5 -> 250.5; Int 7 -> 7', () => {
    expect(parseStartValue('250.5', 'Real')).toBe(250.5);
    expect(parseStartValue('7', 'Int')).toBe(7);
  });

  it('Int 1.5 -> undefined; Time T#5s -> undefined', () => {
    expect(parseStartValue('1.5', 'Int')).toBeUndefined();
    expect(parseStartValue('T#5s', 'Time')).toBeUndefined();
  });
});

describe('parseSimaticBlock', () => {
  it('FB_Pump: FB, SCL, Optimized, Number 1, du section', () => {
    const { block, diagnostics } = parseFixture('fb-pump.xml');
    expect(block.kind).toBe('FB');
    expect(block.name).toBe('FB_Pump');
    expect(block.number).toBe(1);
    expect(block.language).toBe('SCL');
    expect(block.memoryLayout).toBe('Optimized');
    expect(block.sections.map((s) => s.name)).toEqual(['Input', 'Output', 'InOut', 'Static', 'Temp', 'Constant']);
    expect(block.sections[0]?.members.map((m) => m.name)).toEqual(['Go', 'Stop', 'Enable']);
    expect(block.sections[3]?.members.map((m) => m.name)).toEqual(['Latch']);
    expect(diagnostics).toEqual([]);
  });

  it('FC_Add: Return section co Sum', () => {
    const { block } = parseFixture('fc-add.xml');
    expect(block.kind).toBe('FC');
    const ret = block.sections.find((s) => s.name === 'Return');
    expect(ret?.members.map((m) => m.name)).toEqual(['Sum']);
  });

  it('OB Main: ten Main, Number 1, LAD, ProgramCycle, member Informative', () => {
    const { block } = parseFixture('ob-main.xml');
    expect(block.kind).toBe('OB');
    expect(block.name).toBe('Main');
    expect(block.number).toBe(1);
    expect(block.language).toBe('LAD');
    expect(block.secondaryType).toBe('ProgramCycle');
    const input = block.sections.find((s) => s.name === 'Input');
    expect(input?.members.map((m) => [m.name, m.informative])).toEqual([
      ['Initial_Call', true],
      ['Remanence', true],
    ]);
  });

  it('DB_Settings: Standard, Number 1, SetPoint + StartValue duoc doc', () => {
    const { block } = parseFixture('db-settings.xml');
    expect(block.kind).toBe('GlobalDB');
    expect(block.memoryLayout).toBe('Standard');
    const staticSection = block.sections.find((s) => s.name === 'Static');
    expect(staticSection?.members.map((m) => m.name)).toEqual(['Pump', 'Flow_SP', 'Cycles']);
    const flow = staticSection?.members[1];
    expect(flow?.datatype).toBe('Real');
    expect(flow?.setPoint).toBe(true);
    expect(flow?.startValue).toBe('250.5');
    expect(staticSection?.members[0]?.datatype).toBe('"UDT_Pump"');
  });

  it('UDT_Pump: PlcStruct, section None, 5 member', () => {
    const { block } = parseFixture('udt-pump.xml');
    expect(block.kind).toBe('PlcStruct');
    expect(block.name).toBe('UDT_Pump');
    expect(block.sections.map((s) => s.name)).toEqual(['None']);
    expect(block.sections[0]?.members.map((m) => `${m.name}:${m.datatype}`)).toEqual([
      'Go:Bool',
      'Stop:Bool',
      'Active:Bool',
      'Alarm:Bool',
      'Level:Real',
    ]);
  });

  it('DB_Pump_Inst: InstanceDB, InstanceOfName FB_Pump, khong co MemoryLayout', () => {
    const { block } = parseFixture('db-pump-inst.xml');
    expect(block.kind).toBe('InstanceDB');
    expect(block.instanceOfName).toBe('FB_Pump');
    expect(block.instanceOfType).toBe('FB');
    expect(block.memoryLayout).toBeUndefined();
  });

  it('Tags_Fixture: PlcTagTable, 4 tag + dia chi (commit 7)', () => {
    const { block, diagnostics } = parseFixture('tags-basic.xml');
    expect(block.kind).toBe('PlcTagTable');
    expect(block.name).toBe('Tags_Fixture');
    expect(diagnostics).toEqual([]);
    expect(block.sections).toHaveLength(1);
    expect(block.sections[0]?.name).toBe('Tags');
    expect(
      (block.sections[0]?.members ?? []).map((m) => [m.name, m.datatype, m.address]),
    ).toEqual([
      ['Btn_Start', 'Bool', '%I0.0'],
      ['Lamp_Run', 'Bool', '%Q0.0'],
      ['Count_SP', 'Int', '%MW20'],
      ['Speed_SP', 'Real', '%MD20'],
    ]);
  });

  it('FB STL: SML-U001, symbols van doc duoc', () => {
    const { block, diagnostics } = parseFixture('fb-stl.xml');
    expect(block.language).toBe('STL');
    expect(diagnostics.map((d) => d.code)).toContain('SML-U001');
    expect(block.sections[0]?.members.map((m) => m.name)).toEqual(['In1']);
  });

  it('Section la: SML-W001, member ben trong van doc', () => {
    const { block, diagnostics } = parseFixture('fb-weird-section.xml');
    expect(diagnostics.map((d) => d.code)).toContain('SML-W001');
    const weird = block.sections.find((s) => s.name === 'WeirdSection');
    expect(weird?.members.map((m) => m.name)).toEqual(['Mystery']);
  });

  it('file khong co SW.* -> throw Error', () => {
    const doc = parseSimaticXml('<Document><Engineering version="V21" /></Document>', 'x.xml');
    expect(() => parseSimaticBlock(doc)).toThrow(/SW\.\*/);
  });

  it('block thieu <Name> -> throw Error', () => {
    const doc = parseSimaticXml(
      '<Document><SW.Blocks.FB ID="0"><AttributeList><Number>1</Number></AttributeList></SW.Blocks.FB></Document>',
      'x.xml',
    );
    expect(() => parseSimaticBlock(doc)).toThrow(/thiếu <Name>/);
  });

  it('member thieu Name -> SML-W001 + bo member; thieu Datatype -> SML-U010 + bo member', () => {
    const doc = parseSimaticXml(
      `<Document><SW.Blocks.FB ID="0"><AttributeList><Interface><Sections><Section Name="Input">
        <Member Datatype="Bool" />
        <Member Name="NoType" />
        <Member Name="Ok" Datatype="Bool" />
      </Section></Sections></Interface><Name>FB_X</Name></AttributeList></SW.Blocks.FB></Document>`,
      'x.xml',
    );
    const { block, diagnostics } = parseSimaticBlock(doc);
    expect(block.sections[0]?.members.map((m) => m.name)).toEqual(['Ok']);
    expect(diagnostics.map((d) => d.code)).toEqual(['SML-W001', 'SML-U010']);
  });

  it('engineeringVersionOf tra V21', () => {
    const doc = parseSimaticXml(loadFixture('fb-pump.xml'), 'fb-pump.xml');
    expect(engineeringVersionOf(doc)).toBe('V21');
  });
});

describe('datatypeToFieldType / memberToFieldType', () => {
  it('UDT_Pump -> struct 5 field (dung udtFieldsMap)', () => {
    const { block: udt } = parseFixture('udt-pump.xml');
    const udts = new Map([['UDT_Pump', udt]]);
    const map = udtFieldsMap(udts);
    const fieldType = datatypeToFieldType({ kind: 'udt', name: 'UDT_Pump' }, map);
    expect(fieldType?.kind).toBe('struct');
    if (fieldType?.kind === 'struct') {
      expect(fieldType.fields.map((f) => f.name)).toEqual(['Go', 'Stop', 'Active', 'Alarm', 'Level']);
    }
  });

  it('UDT khong co trong map -> undefined', () => {
    expect(datatypeToFieldType({ kind: 'udt', name: 'UDT_Missing' }, new Map())).toBeUndefined();
  });

  it('member co con long (struct inline) -> struct tu cac con', () => {
    const doc = parseSimaticXml(
      `<Document><SW.Blocks.GlobalDB ID="0"><AttributeList><Interface><Sections><Section Name="Static">
        <Member Name="Inner" Datatype="Struct">
          <Member Name="A" Datatype="Bool" />
          <Member Name="B" Datatype="Int" />
        </Member>
      </Section></Sections></Interface><Name>DB_X</Name></AttributeList></SW.Blocks.GlobalDB></Document>`,
      'x.xml',
    );
    const { block } = parseSimaticBlock(doc);
    const member = block.sections[0]?.members[0];
    expect(member).toBeDefined();
    if (member === undefined) return;
    const fieldType = memberToFieldType(member, new Map());
    expect(fieldType?.kind).toBe('struct');
    if (fieldType?.kind === 'struct') {
      expect(fieldType.fields.map((f) => f.name)).toEqual(['A', 'B']);
    }
  });
});

describe('parseSimaticBlock — networks (P5.8)', () => {
  function docWithNetworks(units: string, language = 'SCL'): ReturnType<typeof parseSimaticBlock> {
    const doc = parseSimaticXml(
      `<Document><Engineering version="V21" /><SW.Blocks.FB ID="1"><AttributeList><Name>FB_X</Name><Number>1</Number><ProgrammingLanguage>${language}</ProgrammingLanguage></AttributeList><ObjectList>${units}</ObjectList></SW.Blocks.FB></Document>`,
      'x.xml',
    );
    return parseSimaticBlock(doc);
  }

  const unit = (id: string, inner: string, language?: string): string =>
    `<SW.Blocks.CompileUnit ID="${id}"><AttributeList><NetworkSource>${inner}</NetworkSource>${language !== undefined ? `<ProgrammingLanguage>${language}</ProgrammingLanguage>` : ''}</AttributeList></SW.Blocks.CompileUnit>`;

  it('FB SCL: 1 network StructuredText, ngôn ngữ từ CompileUnit', () => {
    const { block, diagnostics } = docWithNetworks(
      unit('2', '<StructuredText><Token Text=";" UId="21" /></StructuredText>', 'SCL'),
    );
    expect(diagnostics).toEqual([]);
    expect(block.networks).toHaveLength(1);
    expect(block.networks[0]?.index).toBe(0);
    expect(block.networks[0]?.language).toBe('SCL');
    expect(block.networks[0]?.source?.localName).toBe('StructuredText');
  });

  it('OB LAD: 3 networks — 2 FlgNet + 1 NetworkSource rỗng (B3)', () => {
    const { block } = docWithNetworks(
      unit('2', '<FlgNet><Parts /></FlgNet>', 'LAD') +
        unit('3', '<FlgNet><Parts /></FlgNet>', 'LAD') +
        `<SW.Blocks.CompileUnit ID="4"><AttributeList><NetworkSource /><ProgrammingLanguage>LAD</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit>`,
      'LAD',
    );
    expect(block.networks).toHaveLength(3);
    expect(block.networks.map((n) => n.source?.localName)).toEqual(['FlgNet', 'FlgNet', undefined]);
    expect(block.networks[2]?.language).toBe('LAD');
  });

  it('ngôn ngữ CompileUnit ưu tiên hơn cấp block', () => {
    const { block } = docWithNetworks(unit('2', '<FlgNet><Parts /></FlgNet>', 'FBD'), 'LAD');
    expect(block.networks[0]?.language).toBe('FBD');
    expect(block.language).toBe('LAD');
  });

  it('ST không U001 (ST ≡ SCL — OQ-447/B4)', () => {
    const { block, diagnostics } = docWithNetworks(
      unit('2', '<StructuredText />', 'ST'),
      'ST',
    );
    expect(diagnostics.map((d) => d.code)).not.toContain('SML-U001');
    expect(block.language).toBe('ST');
    expect(block.networks[0]?.language).toBe('ST');
  });

  it('DB: networks rỗng', () => {
    const doc = parseSimaticXml(
      `<Document><SW.Blocks.GlobalDB ID="1"><AttributeList><Name>DB_X</Name><Number>1</Number><ProgrammingLanguage>DB</ProgrammingLanguage></AttributeList></SW.Blocks.GlobalDB></Document>`,
      'x.xml',
    );
    const { block } = parseSimaticBlock(doc);
    expect(block.networks).toEqual([]);
  });

  it('phần tử lạ trong NetworkSource → W001, vẫn lấy StructuredText', () => {
    const { block, diagnostics } = docWithNetworks(
      unit('2', '<StructuredText><Token Text=";" UId="21" /></StructuredText><Weird />', 'SCL'),
    );
    expect(block.networks[0]?.source?.localName).toBe('StructuredText');
    expect(diagnostics.map((d) => d.code)).toContain('SML-W001');
  });

  it('2 nội dung mạng trong 1 NetworkSource → W001, lấy phần tử đầu', () => {
    const { block, diagnostics } = docWithNetworks(
      unit('2', '<StructuredText /><FlgNet />', 'SCL'),
    );
    expect(block.networks[0]?.source?.localName).toBe('StructuredText');
    expect(diagnostics.map((d) => d.code)).toContain('SML-W001');
  });
});
