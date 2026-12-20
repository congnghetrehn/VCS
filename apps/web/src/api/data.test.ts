// Test client data refs (P6.1.1): used-in aggregation cho TagManager.
import { describe, expect, it } from 'vitest';
import { usedInByTag, type RefEdge } from './data.js';

function edge(toId: string, file: string): RefEdge {
  return {
    from: { kind: 'file', id: file },
    to: { kind: 'tag', id: toId },
    via: 'test',
    file,
    line: 1,
    col: 1,
    certainty: 'certain',
    renameable: true,
  };
}

describe('usedInByTag', () => {
  it('đếm cạnh + file duy nhất theo tag', () => {
    const map = usedInByTag([
      edge('A', 'plant/equipment.yaml'),
      edge('A', 'plant/equipment.yaml'),
      edge('A', 'tests/bindings.yaml'),
      edge('B', 'plc/OB1.scl'),
    ]);
    expect(map.get('A')).toEqual({ count: 3, files: ['plant/equipment.yaml', 'tests/bindings.yaml'] });
    expect(map.get('B')?.count).toBe(1);
    expect(map.get('C')).toBeUndefined();
  });
});
