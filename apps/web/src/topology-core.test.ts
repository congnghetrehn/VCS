// Test lõi topology web (P6.1.4) — kỳ vọng tính tay đồ thị crusher.
import { describe, expect, it } from 'vitest';
import type { TopologyFileView } from './api/data.js';
import {
  applySuggestions,
  draftAncestors,
  draftDescendants,
  edgeAddIssue,
  makeEdge,
  materialCycleNodes,
  removeNodes,
  validateDraft,
} from './topology-core.js';

const CRUSHER: TopologyFileView = {
  schemaVersion: 1,
  nodes: ['AF01', 'CR01', 'BC01', 'BC02', 'BC03', 'BIN01'].map((equipment) => ({ equipment })),
  edges: [
    makeEdge('AF01', 'CR01', 'material'),
    makeEdge('CR01', 'BC01', 'material'),
    makeEdge('BC01', 'BC02', 'material'),
    makeEdge('BC02', 'BC03', 'material'),
    makeEdge('BC03', 'BIN01', 'material'),
    makeEdge('BC01', 'CR01', 'interlock', 'BC01_RUN_FB'),
  ],
};
const EQ = new Set(['AF01', 'CR01', 'BC01', 'BC02', 'BC03', 'BIN01', 'OP01']);

describe('topology-core', () => {
  it('ancestors/descendants material tính tay', () => {
    expect(draftAncestors(CRUSHER, 'BC02')).toEqual(['AF01', 'BC01', 'CR01']);
    expect(draftDescendants(CRUSHER, 'CR01')).toEqual(['BC01', 'BC02', 'BC03', 'BIN01']);
    expect(draftAncestors(CRUSHER, 'AF01')).toEqual([]);
  });

  it('edgeAddIssue: tự nối TOP-E003, trùng TOP-E002, node thiếu TOP-E001, signal song song khác viaTag ok', () => {
    expect(edgeAddIssue(CRUSHER, makeEdge('BC01', 'BC01', 'material'))?.code).toBe('TOP-E003');
    expect(edgeAddIssue(CRUSHER, makeEdge('BC01', 'BC02', 'material'))?.code).toBe('TOP-E002');
    expect(edgeAddIssue(CRUSHER, makeEdge('BC01', 'XX01', 'material'))?.code).toBe('TOP-E001');
    expect(edgeAddIssue(CRUSHER, makeEdge('BC01', 'CR01', 'interlock', 'TAG_KHAC'))).toBeNull();
  });

  it('validateDraft: mồ côi TOP-E001 + chưa vào TOP-W002, không chu trình', () => {
    const draft: TopologyFileView = {
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01' }, { equipment: 'ZZ01' }],
      edges: [],
    };
    const issues = validateDraft(draft, EQ);
    expect(issues.filter((i) => i.code === 'TOP-E001')).toHaveLength(1);
    expect(issues.filter((i) => i.code === 'TOP-W002').map((i) => i.message)).toContain(
      'Thiết bị OP01 chưa vào topology',
    );
    expect(materialCycleNodes(CRUSHER)).toEqual([]);
  });

  it('chu trình material BC01↔BC02 → TOP-W001', () => {
    const draft: TopologyFileView = {
      ...CRUSHER,
      edges: [...CRUSHER.edges, makeEdge('BC02', 'BC01', 'material')],
    };
    expect(materialCycleNodes(draft)).toEqual(['BC01', 'BC02']);
    expect(validateDraft(draft, EQ).some((i) => i.code === 'TOP-W001')).toBe(true);
  });

  it('removeNodes xóa cạnh chạm node; applySuggestions không nhân đôi', () => {
    const removed = removeNodes(CRUSHER, new Set(['BC02']));
    expect(removed.nodes.map((n) => n.equipment)).not.toContain('BC02');
    expect(removed.edges.some((e) => e.from === 'BC02' || e.to === 'BC02')).toBe(false);
    const applied = applySuggestions(
      CRUSHER,
      [{ equipment: 'OP01', x: 0, y: 140 }],
      [makeEdge('OP01', 'BIN01', 'signal'), makeEdge('BC01', 'BC02', 'material')],
    );
    expect(applied.nodes).toHaveLength(7);
    expect(applied.edges).toHaveLength(CRUSHER.edges.length + 1);
  });
});
