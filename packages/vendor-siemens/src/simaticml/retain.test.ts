// Remanence="Retain" SimaticML (OQ-467, đo rig V21 2026-12-15):
// fixture db-retprobe.xml/fb-retprobe.xml rút từ export thật của
// DB_RetProbe/FB_RetProbe (bỏ DocumentInfo/ObjectList).
import { readFileSync } from 'node:fs';
import type { Diagnostic } from '@vcs/schemas';
import { describe, expect, it } from 'vitest';
import { simaticBlocksToIr } from './convert.js';
import { parseSimaticBlock, type SimaticBlock } from './interface.js';
import { parseSimaticXml } from './xml.js';

function parseFixture(name: string): { block: SimaticBlock; diagnostics: Diagnostic[] } {
  return parseSimaticBlock(parseSimaticXml(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8'), name));
}

describe('Remanence SimaticML (OQ-467)', () => {
  it('DB mẫu thật: remanence gốc đọc được, member thường không có', () => {
    const { block, diagnostics } = parseFixture('db-retprobe.xml');
    expect(diagnostics).toEqual([]);
    const members = block.sections.flatMap((s) => s.members);
    expect(members.map((m) => [m.name, m.remanence])).toEqual([
      ['r_bool', 'Retain'],
      ['r_int', 'Retain'],
      ['r_real', 'Retain'],
      ['n_int', undefined],
    ]);
  });

  it('convert DB: IrField.retain theo Remanence', () => {
    const { block } = parseFixture('db-retprobe.xml');
    const { dbs, diagnostics } = simaticBlocksToIr([block]);
    expect(diagnostics).toEqual([]);
    expect(dbs[0]?.fields.map((f) => [f.name, f.retain === true])).toEqual([
      ['r_bool', true],
      ['r_int', true],
      ['r_real', true],
      ['n_int', false],
    ]);
  });

  it('convert InstanceDB của FB mẫu thật: stat_ret retain, stat_norm không', () => {
    const { block: fb } = parseFixture('fb-retprobe.xml');
    const inst: SimaticBlock = {
      kind: 'InstanceDB',
      name: 'DB_RetInst',
      number: 11,
      instanceOfName: 'FB_RetProbe',
      sections: [],
      networks: [],
      source: 'inst.xml',
    };
    const { dbs, diagnostics } = simaticBlocksToIr([fb, inst]);
    expect(diagnostics).toEqual([]);
    const byName = new Map(dbs[0]?.fields.map((f) => [f.name, f.retain === true]));
    expect(byName.get('stat_ret')).toBe(true);
    expect(byName.get('stat_norm')).toBe(false);
  });

  it('Remanence giá trị lạ → SML-W001 + coi như non-retain (không đoán)', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Blocks.GlobalDB ID="0">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Static">
            <Member Name="a" Datatype="Int" Remanence="NonRetain" />
          </Section>
        </Sections>
      </Interface>
      <MemoryLayout>Optimized</MemoryLayout>
      <Name>DB_X</Name>
      <Number>12</Number>
      <ProgrammingLanguage>DB</ProgrammingLanguage>
    </AttributeList>
  </SW.Blocks.GlobalDB>
</Document>`;
    const { block, diagnostics } = parseSimaticBlock(parseSimaticXml(xml, 'x.xml'));
    const converted = simaticBlocksToIr([block]);
    const all = [...diagnostics, ...converted.diagnostics];
    expect(all.some((d) => d.code === 'SML-W001')).toBe(true);
    expect(converted.dbs[0]?.fields[0]?.retain).toBeUndefined();
  });

  it('Remanence ở member lồng (children) → SML-W001 chưa hỗ trợ, không bỏ im lặng', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Blocks.GlobalDB ID="0">
    <AttributeList>
      <Interface>
        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">
          <Section Name="Static">
            <Member Name="s" Datatype="Struct">
              <Member Name="a" Datatype="Int" Remanence="Retain" />
            </Member>
          </Section>
        </Sections>
      </Interface>
      <MemoryLayout>Optimized</MemoryLayout>
      <Name>DB_Y</Name>
      <Number>13</Number>
      <ProgrammingLanguage>DB</ProgrammingLanguage>
    </AttributeList>
  </SW.Blocks.GlobalDB>
</Document>`;
    const { block, diagnostics } = parseSimaticBlock(parseSimaticXml(xml, 'y.xml'));
    const converted = simaticBlocksToIr([block]);
    const all = [...diagnostics, ...converted.diagnostics];
    expect(all.some((d) => d.code === 'SML-W001')).toBe(true);
  });
});
