// Unit builder-core web (M6 §9.3, P6.3.4).
import { describe, expect, it } from 'vitest';
import {
  addItem,
  builderTestOf,
  collectLiterals,
  copyToManualDocument,
  defaultItem,
  dominantEquipment,
  duplicateItem,
  laneOf,
  moveItem,
  newBuilderDocument,
  removeItem,
  sectionItems,
  updateItem,
} from './builder-core.js';

describe('builder-core web', () => {
  it('thao tác bước không đổi document gốc, lane 4 loại', () => {
    const doc = newBuilderDocument('tests/manual/a.test.yaml', 'A-1');
    const added = addItem(doc, 'steps', 0, defaultItem('inject'));
    expect(sectionItems(added, 'steps')).toHaveLength(2);
    expect(sectionItems(doc, 'steps')).toHaveLength(1);
    expect(laneOf(defaultItem('inject'))).toBe('fault');
    expect(laneOf(defaultItem('wait'))).toBe('wait');
    expect(laneOf(defaultItem('expect'))).toBe('expect');
    expect(laneOf(defaultItem('set'))).toBe('action');
    const dup = duplicateItem(added, 'steps', 0);
    expect(sectionItems(dup, 'steps')).toHaveLength(3);
    const moved = moveItem(added, 'steps', 0, 'teardown', 0);
    expect(sectionItems(moved, 'teardown')[0]).toEqual(defaultItem('inject'));
    const updated = updateItem(added, 'steps', 1, { log: 'x' });
    expect(sectionItems(updated, 'steps')[1]).toEqual({ log: 'x' });
    const removed = removeItem(added, 'steps', 0);
    expect(sectionItems(removed, 'steps')).toHaveLength(1);
  });

  it('copy sang manual giữ provenance, đổi id', () => {
    const doc = newBuilderDocument('tests/generated/x.test.yaml', 'GEN-1');
    const test = builderTestOf(doc);
    test['generated'] = { source: 'motor', equipment: 'CR01', template: 'core.motor.start_stop', hash: 'abc' };
    const withGen = { ...doc, raw: { suite: 'x', tests: [test] } };
    const copy = copyToManualDocument(withGen, 'tests/manual/gen-1-copy.test.yaml', 'GEN-1-COPY');
    const copied = builderTestOf(copy);
    expect(copied['id']).toBe('GEN-1-COPY');
    expect(copied['generated']).toMatchObject({ source: 'motor' });
  });

  it('collectLiterals + dominantEquipment', () => {
    const test = {
      id: 'T',
      steps: [
        { inject: { equipment: 'CR01', fault: 'overload' } },
        { expect: [{ within: 2000, assert: '$CR01.runFb == false' }] },
      ],
    };
    const occ = collectLiterals(test, new Set(['CR01']), new Set());
    expect(occ.find((o) => o.path === 'steps[0].inject.equipment')?.suggestedType).toBe('equipment');
    expect(occ.find((o) => o.path === 'steps[1].expect[0].within')?.suggestedType).toBe('duration');
    expect(dominantEquipment(test)).toBe('CR01');
  });
});
