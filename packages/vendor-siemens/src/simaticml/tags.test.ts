// Test sinh tag tu SimaticBlock — @vcs/vendor-siemens (P5.7, M5 §9).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DataType } from '@vcs/schemas';
import type { SimaticBlock } from './interface.js';
import { parseSimaticBlock } from './interface.js';
import { parseSimaticXml } from './xml.js';
import {
  absDbAddress,
  dbToTags,
  signalKindFor,
  tagTableToTags,
  type TagGenContext,
} from './tags.js';

function loadFixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
}

function parseFixture(name: string): SimaticBlock {
  return parseSimaticBlock(parseSimaticXml(loadFixture(name), name)).block;
}

const CTX: TagGenContext = {
  udts: new Map([['UDT_Pump', parseFixture('udt-pump.xml')]]),
  fbs: new Map([['fb_pump', parseFixture('fb-pump.xml')]]),
};

const OPTS = { controller: 'PLC_1', onUnsupported: 'skip' as const, source: 'test.xml' };

describe('signalKindFor (M5 §9.7)', () => {
  it.each([
    ['%I0.0', 'Bool', 'DI'],
    ['%I0.0', 'Int', 'AI'],
    ['%Q0.0', 'Bool', 'DO'],
    ['%Q0.0', 'Real', 'AO'],
    ['%MW20', 'Int', null],
    ['%M0.0', 'Bool', null],
    ['DB1.DBW0', 'Int', null],
    ['sym:"DB"."X"', 'Bool', null],
  ])('%s %s -> %s', (address, type, expected) => {
    expect(signalKindFor(address, type as DataType)).toBe(expected);
  });
});

describe('absDbAddress', () => {
  it('Bool->DBX, Byte->DBB, Word->DBW, DInt/Real->DBD, LReal->DBL', () => {
    expect(absDbAddress(1, { path: ['A'], byteOffset: 0, bitOffset: 3, type: 'Bool' })).toBe('DB1.DBX0.3');
    expect(absDbAddress(1, { path: ['A'], byteOffset: 1, type: 'Byte' })).toBe('DB1.DBB1');
    expect(absDbAddress(2, { path: ['A'], byteOffset: 2, type: 'Int' })).toBe('DB2.DBW2');
    expect(absDbAddress(1, { path: ['A'], byteOffset: 4, type: 'DInt' })).toBe('DB1.DBD4');
    expect(absDbAddress(1, { path: ['A'], byteOffset: 4, type: 'Real' })).toBe('DB1.DBD4');
    expect(absDbAddress(1, { path: ['A'], byteOffset: 8, type: 'LReal' })).toBe('DB1.DBL8');
  });
});

describe('tagTableToTags', () => {
  it('tags-basic: 4 tag + 1 W020 (Speed_SP %MD20 chong Count_SP %MW20)', () => {
    const { tags, diagnostics } = tagTableToTags(parseFixture('tags-basic.xml'), OPTS);
    expect(tags.map((t) => [t.name, t.type, t.area, t.address, t.signal?.kind ?? null])).toEqual([
      ['Btn_Start', 'Bool', 'I', '%I0.0', 'DI'],
      ['Lamp_Run', 'Bool', 'Q', '%Q0.0', 'DO'],
      ['Count_SP', 'Int', 'M', '%MW20', null],
      ['Speed_SP', 'Real', 'M', '%MD20', null],
    ]);
    for (const t of tags) {
      expect(t.controller).toBe('PLC_1');
      expect(t.provenance).toBe('import');
    }
    expect(diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(1);
    expect(diagnostics[0]?.message).toMatch(/Count_SP.*Speed_SP|Speed_SP.*Count_SP/);
  });
});

describe('dbToTags — GlobalDB Standard', () => {
  it('DB_Settings: 7 la, Level @2 (Real chi can chan, M1 §3.4), size 14', () => {
    const result = dbToTags(parseFixture('db-settings.xml'), CTX, OPTS);
    expect(result.status).toBe('OK');
    expect(result.diagnostics).toHaveLength(0);
    expect(result.model?.size).toBe(14);
    expect(result.model?.leaves.map((l) => [l.path.join('.'), l.byteOffset, l.bitOffset ?? null])).toEqual([
      ['Pump.Go', 0, 0],
      ['Pump.Stop', 0, 1],
      ['Pump.Active', 0, 2],
      ['Pump.Alarm', 0, 3],
      ['Pump.Level', 2, null],
      ['Flow_SP', 6, null],
      ['Cycles', 10, null],
    ]);
    expect(result.tags.map((t) => [t.name, t.type, t.address, t.initial ?? null])).toEqual([
      ['DB_Settings.Pump.Go', 'Bool', 'DB1.DBX0.0', null],
      ['DB_Settings.Pump.Stop', 'Bool', 'DB1.DBX0.1', null],
      ['DB_Settings.Pump.Active', 'Bool', 'DB1.DBX0.2', null],
      ['DB_Settings.Pump.Alarm', 'Bool', 'DB1.DBX0.3', null],
      ['DB_Settings.Pump.Level', 'Real', 'DB1.DBD2', null],
      ['DB_Settings.Flow_SP', 'Real', 'DB1.DBD6', 250.5],
      ['DB_Settings.Cycles', 'DInt', 'DB1.DBD10', null],
    ]);
  });

  it('DB_Flags: 3 Bool, size 1', () => {
    const result = dbToTags(parseFixture('db-flags.xml'), CTX, OPTS);
    expect(result.status).toBe('OK');
    expect(result.model?.size).toBe(1);
    expect(result.tags.map((t) => t.address)).toEqual(['DB2.DBX0.0', 'DB2.DBX0.1', 'DB2.DBX0.2']);
  });

  it('DB_Array: 15 tag, ten phan tu dang dot (Samples.0)', () => {
    const result = dbToTags(parseFixture('db-array.xml'), CTX, OPTS);
    expect(result.status).toBe('OK');
    expect(result.model?.size).toBe(14);
    expect(result.tags).toHaveLength(15);
    expect(result.tags.slice(0, 4).map((t) => [t.name, t.address])).toEqual([
      ['DB_Array.Samples.0', 'DB6.DBW0'],
      ['DB_Array.Samples.1', 'DB6.DBW2'],
      ['DB_Array.Samples.2', 'DB6.DBW4'],
      ['DB_Array.Samples.3', 'DB6.DBW6'],
    ]);
    expect(result.tags.slice(4, 6).map((t) => [t.name, t.address])).toEqual([
      ['DB_Array.Flags.0', 'DB6.DBX8.0'],
      ['DB_Array.Flags.1', 'DB6.DBX8.1'],
    ]);
    expect(result.tags[13]).toMatchObject({ name: 'DB_Array.Flags.9', address: 'DB6.DBX9.1' });
    expect(result.tags[14]).toMatchObject({ name: 'DB_Array.Tail', address: 'DB6.DBD10', type: 'Real' });
  });
});

describe('dbToTags — InstanceDB', () => {
  it('DB_Pump_Inst: 5 tag sym:, model size 5', () => {
    const result = dbToTags(parseFixture('db-pump-inst.xml'), CTX, OPTS);
    expect(result.status).toBe('OK');
    expect(result.model?.size).toBe(5);
    expect(result.model?.leaves.map((l) => [l.path.join('.'), l.byteOffset, l.bitOffset ?? null])).toEqual([
      ['Go', 0, 0],
      ['Stop', 0, 1],
      ['Enable', 0, 2],
      ['Active', 2, 0],
      ['Latch', 4, 0],
    ]);
    expect(result.tags.map((t) => [t.name, t.address])).toEqual([
      ['DB_Pump_Inst.Go', 'sym:"DB_Pump_Inst"."Go"'],
      ['DB_Pump_Inst.Stop', 'sym:"DB_Pump_Inst"."Stop"'],
      ['DB_Pump_Inst.Enable', 'sym:"DB_Pump_Inst"."Enable"'],
      ['DB_Pump_Inst.Active', 'sym:"DB_Pump_Inst"."Active"'],
      ['DB_Pump_Inst.Latch', 'sym:"DB_Pump_Inst"."Latch"'],
    ]);
  });

  it('FB thieu -> SML-W001 + SKIPPED (khong doan offset)', () => {
    const result = dbToTags(parseFixture('db-pump-inst.xml'), { udts: CTX.udts, fbs: new Map() }, OPTS);
    expect(result.status).toBe('SKIPPED');
    expect(result.tags).toHaveLength(0);
    expect(result.diagnostics.some((d) => d.code === 'SML-W001' && /FB_Pump/.test(d.message))).toBe(true);
  });
});

describe('dbToTags — onUnsupported', () => {
  it('DB_Bad (String): skip -> SKIPPED + U010; stub (Standard) -> SKIPPED + U010', () => {
    const bad = parseFixture('db-unsupported.xml');
    for (const mode of ['skip', 'stub'] as const) {
      const result = dbToTags(bad, CTX, { ...OPTS, onUnsupported: mode });
      expect(result.status).toBe('SKIPPED');
      expect(result.tags).toHaveLength(0);
      expect(result.diagnostics.some((d) => d.code === 'SML-U010' && /Label/.test(d.message))).toBe(true);
    }
  });

  it('DB_Bad: fail -> throw', () => {
    expect(() => dbToTags(parseFixture('db-unsupported.xml'), CTX, { ...OPTS, onUnsupported: 'fail' })).toThrow(/fail/);
  });

  it('UDT thieu -> SKIPPED + U010 neu ten UDT', () => {
    const block: SimaticBlock = {
      kind: 'GlobalDB',
      name: 'DB_X',
      number: 9,
      memoryLayout: 'Standard',
      sections: [
        {
          name: 'Static',
          members: [{ name: 'M', datatype: '"UDT_NoSuch"', informative: false, setPoint: false, children: [] }],
        },
      ],
      source: 'test.xml',
      networks: [],
    };
    const result = dbToTags(block, CTX, OPTS);
    expect(result.status).toBe('SKIPPED');
    expect(result.diagnostics.some((d) => d.code === 'SML-U010' && /UDT_NoSuch/.test(d.message))).toBe(true);
  });

  it('DB thieu Number -> SKIPPED + W001', () => {
    const block: SimaticBlock = {
      kind: 'GlobalDB',
      name: 'DB_NoNum',
      memoryLayout: 'Standard',
      sections: [
        {
          name: 'Static',
          members: [{ name: 'A', datatype: 'Bool', informative: false, setPoint: false, children: [] }],
        },
      ],
      source: 'test.xml',
      networks: [],
    };
    const result = dbToTags(block, CTX, OPTS);
    expect(result.status).toBe('SKIPPED');
    expect(result.diagnostics.some((d) => d.code === 'SML-W001')).toBe(true);
  });
});
