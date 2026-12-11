// Property test: DB ngau nhien -> tag sinh ra khop layout (P5.7).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildTagAddressMap, layoutDb, leavesFromFieldInfos } from '@vcs/runtime-iec';
import type { SimaticBlock, SimaticMember } from './interface.js';
import { absDbAddress, dbToTags, tagNameForLeaf } from './tags.js';
import { canonicalAddressKey } from './merge.js';

const TYPES = ['Bool', 'Byte', 'Word', 'Int', 'DInt', 'Real', 'LReal', 'Time'] as const;

function randomDb(types: readonly (typeof TYPES)[number][]): SimaticBlock {
  const members: SimaticMember[] = types.map((type, i) => ({
    name: `M${String(i)}`,
    datatype: type,
    informative: false,
    setPoint: false,
    children: [],
  }));
  return {
    kind: 'GlobalDB',
    name: 'DB_Prop',
    number: 1,
    memoryLayout: 'Standard',
    sections: [{ name: 'Static', members }],
    source: 'prop.xml',
    networks: [],
  };
}

describe('dbToTags — property (fast-check, 100 runs)', () => {
  it('tag khop layout: du la, dia chi duy nhat, parse lai dung offset', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...TYPES), { minLength: 1, maxLength: 8 }),
        (types) => {
          const block = randomDb(types);
          const result = dbToTags(block, { udts: new Map(), fbs: new Map() }, { controller: 'PLC_1', onUnsupported: 'skip', source: 'prop.xml' });
          expect(result.status).toBe('OK');
          expect(result.diagnostics).toHaveLength(0);
          const decls = block.sections[0]?.members.map((m) => ({ name: m.name, type: { kind: 'elem' as const, type: m.datatype as (typeof TYPES)[number] } })) ?? [];
          const laid = layoutDb(decls);
          const leaves = leavesFromFieldInfos(laid.fields, []);
          expect(result.tags).toHaveLength(leaves.length);
          expect(result.model?.size).toBe(laid.size);
          // Dia chi chuan hoa duy nhat.
          const keys = result.tags.map((t) => canonicalAddressKey(t.address));
          expect(new Set(keys).size).toBe(keys.length);
          // Parse lai qua buildTagAddressMap -> dung offset la.
          const map = buildTagAddressMap(result.tags);
          for (const leaf of leaves) {
            const tag = result.tags.find((t) => t.name === tagNameForLeaf('DB_Prop', leaf));
            expect(tag).toBeDefined();
            const addr = map.get(tag?.name ?? '');
            expect(addr?.byte).toBe(leaf.byteOffset);
            expect(addr?.bit ?? null).toBe(leaf.bitOffset ?? null);
            expect(addr?.db).toBe(1);
            expect(tag?.address).toBe(absDbAddress(1, leaf));
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
