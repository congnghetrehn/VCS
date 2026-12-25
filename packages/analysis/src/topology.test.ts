// Test lõi topology (P6.1.4 commit 1): kỳ vọng tính tay trên đồ thị
// crusher AF01→CR01→BC01→BC02→BC03→BIN01 (dòng vật liệu theo
// examples/crusher-sequence/tests/bindings.yaml), không sinh từ code.
import { describe, expect, it } from 'vitest';
import type { EquipmentInstance, TopologyEdge, TopologyFile } from '@vcs/schemas';
import { buildReferenceGraph } from './graph.js';
import { previewRename } from './rename.js';
import {
  layoutTopology,
  parseTopologyFile,
  serializeTopologyFile,
  suggestTopologyEdges,
  suggestedTopologyNodes,
  topologyAncestors,
  topologyDescendants,
  topologyEdgeId,
  validateTopology,
} from './topology.js';

const EQUIPMENT_IDS = ['AF01', 'BC01', 'BC02', 'BC03', 'BIN01', 'CR01', 'FN01', 'OP01'];
const EQUIPMENT: EquipmentInstance[] = EQUIPMENT_IDS.map((id) => ({
  id,
  model: id.startsWith('BC') ? 'conveyor_simple' : 'motor_dol',
}));

function edge(from: string, to: string, kind: TopologyEdge['kind'] = 'material', viaTag?: string): TopologyEdge {
  return {
    id: topologyEdgeId(from, to, kind, viaTag),
    from,
    to,
    kind,
    ...(viaTag !== undefined ? { viaTag } : {}),
  };
}

const CRUSHER: TopologyFile = {
  schemaVersion: 1,
  nodes: EQUIPMENT_IDS.map((equipment) => ({ equipment })),
  edges: [
    edge('AF01', 'CR01'),
    edge('CR01', 'BC01'),
    edge('BC01', 'BC02'),
    edge('BC02', 'BC03'),
    edge('BC03', 'BIN01'),
    edge('BC01', 'CR01', 'interlock', 'BC01_RUN_FB'),
    edge('FN01', 'AF01', 'interlock', 'FN01_RUN_FB'),
  ],
};

const codes = (file: TopologyFile, ids: string[] = EQUIPMENT_IDS, tags?: string[]): string[] =>
  validateTopology(file, ids, tags === undefined ? {} : { tagNames: tags }).map((d) => d.code);

describe('validateTopology', () => {
  it('đồ thị crusher đủ node: không diagnostic nào', () => {
    expect(validateTopology(CRUSHER, EQUIPMENT_IDS, { tagNames: ['BC01_RUN_FB', 'FN01_RUN_FB'] })).toEqual([]);
  });

  it('node mồ côi TOP-E001, thiết bị thiếu node TOP-W002', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01' }, { equipment: 'XX99' }],
      edges: [],
    };
    const diags = validateTopology(file, ['BC01', 'BC02']);
    expect(diags.map((d) => d.code)).toEqual(['TOP-E001', 'TOP-W002']);
    expect(diags[0]?.message).toContain('XX99');
    expect(diags[1]?.message).toContain('BC02');
  });

  it('cạnh tới node không có TOP-E001 (dù thiết bị tồn tại)', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01' }],
      edges: [edge('BC01', 'BC02')],
    };
    // BC02 vừa là đầu cạnh thiếu node (E001) vừa chưa vào topology (W002).
    expect(codes(file, ['BC01', 'BC02'])).toEqual(['TOP-E001', 'TOP-W002']);
  });

  it('cạnh trùng TOP-E002; khác viaTag thì không trùng', () => {
    const dup: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }],
      edges: [edge('A', 'B', 'signal', 'T1'), { ...edge('A', 'B', 'signal', 'T1'), id: 'khac' }],
    };
    expect(codes(dup, ['A', 'B'])).toEqual(['TOP-E002']);
    const parallel: TopologyFile = {
      ...dup,
      edges: [edge('A', 'B', 'signal', 'T1'), edge('A', 'B', 'signal', 'T2')],
    };
    expect(codes(parallel, ['A', 'B'])).toEqual([]);
  });

  it('tự nối TOP-E003', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }],
      edges: [edge('A', 'A', 'interlock')],
    };
    expect(codes(file, ['A'])).toEqual(['TOP-E003']);
  });

  it('trùng node + trùng id cạnh TOP-E004', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'A' }, { equipment: 'B' }],
      edges: [
        { id: 'e1', from: 'A', to: 'B', kind: 'material' },
        { id: 'e1', from: 'B', to: 'A', kind: 'signal' },
      ],
    };
    expect(codes(file, ['A', 'B'])).toEqual(['TOP-E004', 'TOP-E004']);
  });

  it('viaTag lạ TOP-E006 chỉ khi có danh sách tag', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }],
      edges: [edge('A', 'B', 'signal', 'KHONG_CO')],
    };
    expect(codes(file, ['A', 'B'], ['TAG_THAT'])).toEqual(['TOP-E006']);
    expect(codes(file, ['A', 'B'])).toEqual([]);
  });

  it('chu trình material TOP-W001 cảnh báo, nêu vòng', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }, { equipment: 'C' }],
      edges: [edge('A', 'B'), edge('B', 'C'), edge('C', 'A')],
    };
    const diags = validateTopology(file, ['A', 'B', 'C']);
    expect(diags.map((d) => d.code)).toEqual(['TOP-W001']);
    expect(diags[0]?.severity).toBe('warning');
    expect(diags[0]?.message).toContain('A → B → C → A');
  });

  it('chu trình interlock TOP-W003; chu trình signal không cảnh báo', () => {
    const interlock: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }],
      edges: [edge('A', 'B', 'interlock'), edge('B', 'A', 'interlock')],
    };
    expect(codes(interlock, ['A', 'B'])).toEqual(['TOP-W003']);
    const signal: TopologyFile = {
      ...interlock,
      edges: [edge('A', 'B', 'signal'), edge('B', 'A', 'signal')],
    };
    expect(codes(signal, ['A', 'B'])).toEqual([]);
  });

  it('hai chu trình material rời nhau → hai TOP-W001', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: ['A', 'B', 'C', 'D'].map((equipment) => ({ equipment })),
      edges: [edge('A', 'B'), edge('B', 'A'), edge('C', 'D'), edge('D', 'C')],
    };
    expect(codes(file, ['A', 'B', 'C', 'D'])).toEqual(['TOP-W001', 'TOP-W001']);
  });

  it('file trống + không thiết bị: sạch; có thiết bị: W002 từng thiết bị', () => {
    const empty: TopologyFile = { schemaVersion: 1, nodes: [], edges: [] };
    expect(codes(empty, [])).toEqual([]);
    expect(codes(empty, ['B', 'A'])).toEqual(['TOP-W002', 'TOP-W002']);
  });
});

describe('ancestors/descendants tính tay crusher', () => {
  it.each([
    ['BC02', ['AF01', 'BC01', 'CR01']],
    ['BIN01', ['AF01', 'BC01', 'BC02', 'BC03', 'CR01']],
    ['AF01', []],
    ['CR01', ['AF01']],
    ['FN01', []],
  ])('ancestors material %s', (id, expected) => {
    expect(topologyAncestors(CRUSHER, id)).toEqual(expected);
  });

  it.each([
    ['CR01', ['BC01', 'BC02', 'BC03', 'BIN01']],
    ['AF01', ['BC01', 'BC02', 'BC03', 'BIN01', 'CR01']],
    ['BIN01', []],
    ['BC03', ['BIN01']],
  ])('descendants material %s', (id, expected) => {
    expect(topologyDescendants(CRUSHER, id)).toEqual(expected);
  });

  it('kinds interlock: ancestors CR01 gồm BC01+FN01 (FN01→AF01 không tới CR01)', () => {
    // interlock: BC01→CR01, FN01→AF01. Ancestors interlock của CR01 = {BC01}.
    expect(topologyAncestors(CRUSHER, 'CR01', ['interlock'])).toEqual(['BC01']);
    expect(topologyDescendants(CRUSHER, 'FN01', ['interlock'])).toEqual(['AF01']);
  });

  it('chu trình: không lặp vô hạn, loại chính nó', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }],
      edges: [edge('A', 'B'), edge('B', 'A')],
    };
    expect(topologyAncestors(file, 'A')).toEqual(['B']);
    expect(topologyDescendants(file, 'A')).toEqual(['B']);
  });
});

describe('gợi ý cạnh kèm bằng chứng', () => {
  const empty: TopologyFile = { schemaVersion: 1, nodes: [], edges: [] };

  it('tiền tố tên BC01→BC02→BC03 material medium, không nhảy số', () => {
    const equipment: EquipmentInstance[] = ['BC01', 'BC02', 'BC03', 'BC05', 'CR01'].map((id) => ({
      id,
      model: 'conveyor_simple',
    }));
    const s = suggestTopologyEdges({ equipment, existing: empty });
    expect(s.map((x) => `${x.from}->${x.to}:${x.kind}:${x.confidence}`)).toEqual([
      'BC01->BC02:material:medium',
      'BC02->BC03:material:medium',
    ]);
    expect(s[0]?.evidence[0]).toMatchObject({ source: 'name', ref: 'BC' });
  });

  it('C&E cause BC01 dừng CR01 → interlock kèm viaTag + bằng chứng cell', () => {
    const s = suggestTopologyEdges({
      equipment: EQUIPMENT,
      existing: empty,
      ce: {
        causes: [{ id: 'CE-003', tag: 'BC01_OVL_OK', equipmentId: 'BC01' }],
        effects: [{ id: 'E-02', verb: 'stop', equipmentId: 'CR01' }],
        cells: [{ cause: 'CE-003', effect: 'E-02', symbol: '●' }],
      },
    });
    const interlock = s.find((x) => x.kind === 'interlock');
    expect(interlock).toMatchObject({
      from: 'BC01',
      to: 'CR01',
      viaTag: 'BC01_OVL_OK',
      confidence: 'high',
    });
    expect(interlock?.evidence[0]?.detail).toContain('CE-003');
    expect(interlock?.evidence[0]?.detail).toContain('E-02 stop CR01');
  });

  it('C&E cùng thiết bị bị loại (không tự nối)', () => {
    const s = suggestTopologyEdges({
      equipment: EQUIPMENT,
      existing: empty,
      ce: {
        causes: [{ id: 'CE-1', tag: 'CR01_OVL_OK', equipmentId: 'CR01' }],
        effects: [{ id: 'E-1', verb: 'stop', equipmentId: 'CR01' }],
        cells: [{ cause: 'CE-1', effect: 'E-1' }],
      },
    });
    expect(s.some((x) => x.kind === 'interlock')).toBe(false);
  });

  it('source link + sources link → signal high kèm observable', () => {
    const equipment: EquipmentInstance[] = [
      { id: 'CR01', model: 'motor_dol' },
      {
        id: 'CT01',
        model: 'analog_sensor',
        source: { kind: 'link', equipment: 'CR01', observable: 'currentA' },
      },
      {
        id: 'BIN01',
        model: 'silo_bin',
        sources: { inflow: { kind: 'link', equipment: 'CR01', observable: 'flowTph' } },
      },
    ];
    const s = suggestTopologyEdges({ equipment, existing: empty });
    expect(s.map((x) => `${x.from}->${x.to}:${x.kind}`)).toEqual([
      'CR01->BIN01:signal',
      'CR01->CT01:signal',
    ]);
    expect(s[1]?.evidence[0]?.detail).toContain('currentA');
  });

  it('không gợi ý cạnh đã có (cùng from/to/kind)', () => {
    const existing: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01' }, { equipment: 'BC02' }],
      edges: [edge('BC01', 'BC02')],
    };
    const s = suggestTopologyEdges({ equipment: EQUIPMENT, existing });
    expect(s.some((x) => x.from === 'BC01' && x.to === 'BC02')).toBe(false);
    expect(s.some((x) => x.from === 'BC02' && x.to === 'BC03')).toBe(true);
  });

  it('gộp bằng chứng khi C&E + sequence cùng đầu mút', () => {
    const s = suggestTopologyEdges({
      equipment: EQUIPMENT,
      existing: empty,
      sequences: [{ id: 'SEQ1', materialPath: ['BC01', 'BC02'] }],
    });
    const bc = s.find((x) => x.from === 'BC01' && x.to === 'BC02');
    expect(bc?.confidence).toBe('high');
    expect(bc?.evidence.map((e) => e.source).sort()).toEqual(['name', 'sequence']);
  });

  it('sequence không materialPath không gợi ý material (không suy từ start order)', () => {
    const s = suggestTopologyEdges({
      equipment: EQUIPMENT,
      existing: empty,
      sequences: [{ id: 'SEQ1' }, { id: 'SEQ2', materialPath: ['CR01', 'BC03'] }],
    });
    expect(s.some((x) => x.evidence.some((e) => e.ref === 'SEQ1'))).toBe(false);
    const cr = s.find((x) => x.from === 'CR01' && x.to === 'BC03');
    expect(cr?.evidence.some((e) => e.source === 'sequence')).toBe(true);
  });

  it('thiết bị trong C&E không tồn tại bị loại, không bịa node', () => {
    const s = suggestTopologyEdges({
      equipment: EQUIPMENT,
      existing: empty,
      ce: {
        causes: [{ id: 'CE-9', equipmentId: 'XX01' }],
        effects: [{ id: 'E-9', verb: 'stop', equipmentId: 'CR01' }],
        cells: [{ cause: 'CE-9', effect: 'E-9' }],
      },
    });
    expect(s.some((x) => x.from === 'XX01')).toBe(false);
  });

  it('suggestedTopologyNodes: layout material, bỏ node đã có', () => {
    const suggestions = suggestTopologyEdges({ equipment: EQUIPMENT, existing: empty });
    const nodes = suggestedTopologyNodes(EQUIPMENT, suggestions, {
      schemaVersion: 1,
      nodes: [{ equipment: 'BC01', x: 5, y: 5 }],
      edges: [],
    });
    expect(nodes.some((n) => n.equipment === 'BC01')).toBe(false);
    const bc02 = nodes.find((n) => n.equipment === 'BC02');
    const bc03 = nodes.find((n) => n.equipment === 'BC03');
    // BC01 lớp 0 (material BC01→BC02→BC03), BC02 lớp 1 x=280, BC03 lớp 2 x=560.
    expect(bc02?.x).toBe(280);
    expect(bc03?.x).toBe(560);
  });
});

describe('layout phân lớp material', () => {
  it('crusher: lớp AF/FN/OP=0, CR=1, BC01=2, BC02=3, BC03=4, BIN=5', () => {
    const laid = layoutTopology(CRUSHER);
    const at = (id: string) => laid.nodes.find((n) => n.equipment === id);
    expect(at('AF01')).toMatchObject({ x: 0, y: 0 });
    expect(at('FN01')).toMatchObject({ x: 0, y: 140 });
    expect(at('OP01')).toMatchObject({ x: 0, y: 280 });
    expect(at('CR01')).toMatchObject({ x: 280, y: 0 });
    expect(at('BC01')).toMatchObject({ x: 560, y: 0 });
    expect(at('BC02')).toMatchObject({ x: 840, y: 0 });
    expect(at('BC03')).toMatchObject({ x: 1120, y: 0 });
    expect(at('BIN01')).toMatchObject({ x: 1400, y: 0 });
  });

  it('giữ tọa độ đã có, chỉ điền node thiếu', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A', x: 999, y: 888 }, { equipment: 'B' }],
      edges: [edge('A', 'B')],
    };
    const laid = layoutTopology(file);
    expect(laid.nodes[0]).toMatchObject({ x: 999, y: 888 });
    expect(laid.nodes[1]).toMatchObject({ x: 280, y: 0 });
  });

  it('chu trình material: node vòng nhận lớp sau cùng, tất định', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'A' }, { equipment: 'B' }, { equipment: 'S' }],
      edges: [edge('S', 'A'), edge('A', 'B'), edge('B', 'A')],
    };
    const laid = layoutTopology(file);
    const at = (id: string) => laid.nodes.find((n) => n.equipment === id);
    expect(at('S')?.x).toBe(0);
    // A nhận lớp 1 từ S; B chỉ tới được qua chu trình nên lớp sau cùng 2.
    expect(at('A')?.x).toBe(280);
    expect(at('B')?.x).toBe(560);
    expect(JSON.stringify(layoutTopology(file))).toBe(JSON.stringify(laid));
  });

  it('không cạnh material: một lớp, y theo id', () => {
    const file: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'C' }, { equipment: 'A' }, { equipment: 'B' }],
      edges: [],
    };
    const laid = layoutTopology(file);
    expect(laid.nodes.map((n) => [n.equipment, n.x, n.y])).toEqual([
      ['C', 0, 280],
      ['A', 0, 0],
      ['B', 0, 140],
    ]);
  });
});

describe('parse/serialize tất định', () => {
  it('serialize sắp node/cạnh, byte-identical khi đảo thứ tự đầu vào', () => {
    const shuffled: TopologyFile = {
      schemaVersion: 1,
      nodes: [...CRUSHER.nodes].reverse(),
      edges: [...CRUSHER.edges].reverse(),
    };
    expect(serializeTopologyFile(shuffled)).toBe(serializeTopologyFile(CRUSHER));
  });

  it('round-trip parse(serialize(x)) = x đã sắp xếp', () => {
    const laid = layoutTopology(CRUSHER);
    const parsed = parseTopologyFile(serializeTopologyFile(laid));
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.file.nodes.map((n) => n.equipment)).toEqual([...EQUIPMENT_IDS].sort());
    expect(parsed.file.edges).toHaveLength(CRUSHER.edges.length);
    expect(serializeTopologyFile(parsed.file)).toBe(serializeTopologyFile(laid));
  });

  it('tọa độ làm tròn 0,1 và -0 thành 0', () => {
    const text = serializeTopologyFile({
      schemaVersion: 1,
      nodes: [{ equipment: 'A', x: 10.26, y: -0.01 }],
      edges: [],
    });
    expect(text).toContain('x: 10.3');
    expect(text).toContain('y: 0');
  });

  it('thiếu/rỗng → trống không lỗi; YAML hỏng/sai schema TOP-E005', () => {
    expect(parseTopologyFile(undefined).diagnostics).toEqual([]);
    expect(parseTopologyFile('  \n').file.nodes).toEqual([]);
    expect(parseTopologyFile('nodes: [').diagnostics[0]?.code).toBe('TOP-E005');
    expect(parseTopologyFile('schemaVersion: 9\nnodes: []\nedges: []\n').diagnostics[0]?.code).toBe('TOP-E005');
  });

  it('topologyEdgeId tất định + làm sạch kí tự lạ', () => {
    expect(topologyEdgeId('BC01', 'BC02', 'material')).toBe('BC01__BC02__material');
    expect(topologyEdgeId('A B', 'C/D', 'signal', 'T.1')).toBe('A_B__C_D__signal__T_1');
  });
});

describe('reference graph + rename quét topology', () => {
  const files = [
    {
      path: 'plant/equipment.yaml',
      text: '- id: BC01\n  model: conveyor_simple\n- id: BC02\n  model: conveyor_simple\n',
    },
    {
      path: 'plant/topology.yaml',
      text: [
        'schemaVersion: 1',
        'nodes:',
        '  - equipment: BC01',
        '  - equipment: BC02',
        'edges:',
        '  - id: BC01__BC02__material',
        '    from: BC01',
        '    to: BC02',
        '    kind: material',
        '    viaTag: BC01_RUN_FB',
        '',
      ].join('\n'),
    },
    {
      path: 'tags/tags.yaml',
      text: 'tags:\n  - name: BC01_RUN_FB\n    type: Bool\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n',
    },
  ];

  it('graph có cạnh topology node/from/to/viaTag', () => {
    const graph = buildReferenceGraph(files);
    const vias = graph.edges.filter((e) => e.file === 'plant/topology.yaml').map((e) => e.via);
    expect(vias).toContain('topology.nodes[].equipment');
    expect(vias).toContain('topology.edges[].from');
    expect(vias).toContain('topology.edges[].to');
    expect(vias).toContain('topology.edges[].viaTag');
  });

  it('rename equipment BC01→BC10 sửa cả topology.yaml', () => {
    const preview = previewRename(files, 'equipment', 'BC01', 'BC10');
    expect(preview.blocked).toBe(false);
    const topo = preview.files.find((f) => f.file === 'plant/topology.yaml');
    expect(topo?.newText).toContain('equipment: BC10');
    expect(topo?.newText).toContain('from: BC10');
    expect(topo?.newText).not.toContain('equipment: BC01');
    expect(topo?.newText).not.toContain('from: BC01');
  });

  it('rename tag viaTag sửa topology.yaml', () => {
    const preview = previewRename(files, 'tag', 'BC01_RUN_FB', 'BC01_RUN_OK');
    const topo = preview.files.find((f) => f.file === 'plant/topology.yaml');
    expect(topo?.newText).toContain('viaTag: BC01_RUN_OK');
  });
});
