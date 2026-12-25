// Lõi sequence thuần (M6 §9.4, P6.3.2 commit 2): loader/validate/
// serialize giữ thứ tự/hash + graph/rename quét sequence + bindings groups.
import { describe, expect, it } from 'vitest';
import { bindingsSchema, type EquipmentInstance, type TagDef } from '@vcs/schemas';

import { buildReferenceGraph, type ProjectFile } from './graph.js';
import { previewRename } from './rename.js';
import {
  parseSequenceYaml,
  sequenceDownstream,
  sequenceHash,
  sequenceMaterialEdges,
  sequenceUpstream,
  serializeSequence,
  validateGroupBindingKeys,
  validateSequence,
} from './sequence.js';

const YAML = `schemaVersion: 1
id: crusher_line
title: Dây chuyền nghiền
group: [FN01, BC01, AF01]
start:
  - { eq: FN01, command: start, waitFor: "$FN01.runFb == true", timeout: 10s }
  - { eq: BC01, command: start, waitFor: "$BC01.runFb == true", timeout: 15s, delay: 1s }
  - { eq: AF01, command: start, timeout: 15s, onTimeout: continue }
stop:
  - { eq: AF01, command: stop, waitFor: "not $AF01.runFb", timeout: 20s }
  - { eq: BC01, command: stop, timeout: 20s, delay: 5s }
  - { eq: FN01, command: stop, timeout: 20s }
materialPath: [AF01, BC01, BIN01]
trip: { propagation: upstream, downstream: runOut }
permissives:
  - { id: estop_ok, expr: "ESTOP_OK == true" }
abortPolicy: leave
restart: { requiresReset: true, resetScope: group }
na: { GS-06: "E-stop kiểm riêng" }
`;

const EQUIPMENT: EquipmentInstance[] = ['FN01', 'BC01', 'AF01', 'BIN01'].map((id) => ({
  id,
  model: 'motor_dol',
  controller: 'PLC1',
  signals: { runCmd: `${id}_RUN_CMD`, runFb: `${id}_RUN_FB` },
}));

function tag(name: string, area: 'I' | 'Q' | 'M' = 'M'): TagDef {
  return { name, type: 'Bool', area, address: '%M0.0', controller: 'PLC1' };
}

const TAGS: TagDef[] = [
  ...EQUIPMENT.flatMap((e) => [tag(`${e.id}_RUN_CMD`, 'Q'), tag(`${e.id}_RUN_FB`, 'I')]),
  tag('ESTOP_OK', 'I'),
  tag('GRP_START'),
  tag('GRP_FAULT', 'Q'),
];

describe('parse/serialize/hash sequence', () => {
  it('parse + serialize giữ thứ tự khai báo, roundtrip bằng nhau, tất định', () => {
    const { sequence, diagnostics } = parseSequenceYaml(YAML, 'sequences/crusher_line.yaml');
    expect(diagnostics).toEqual([]);
    expect(sequence).toBeDefined();
    const text = serializeSequence(sequence as NonNullable<typeof sequence>);
    const again = parseSequenceYaml(text, 'sequences/crusher_line.yaml');
    expect(again.diagnostics).toEqual([]);
    expect(again.sequence).toEqual(sequence);
    expect(serializeSequence(again.sequence as NonNullable<typeof sequence>)).toBe(text);
    // Thứ tự khai báo giữ nguyên (group FN01 trước dù materialPath AF01 trước).
    expect(text.indexOf('FN01')).toBeLessThan(text.indexOf('materialPath'));
    expect(sequenceHash(sequence as NonNullable<typeof sequence>)).toMatch(/^[0-9a-f]{64}$/);
    expect(sequenceHash(again.sequence as NonNullable<typeof sequence>)).toBe(
      sequenceHash(sequence as NonNullable<typeof sequence>),
    );
  });

  it('YAML/schema hỏng → SEQ-E001 có file + trường', () => {
    const bad = parseSequenceYaml('schemaVersion: 1\nid: x\ngroup: [A]\n', 'sequences/x.yaml');
    expect(bad.sequence).toBeUndefined();
    expect(bad.diagnostics.every((d) => d.code === 'SEQ-E001')).toBe(true);
    expect(bad.diagnostics[0]?.file).toBe('sequences/x.yaml');
    const syntax = parseSequenceYaml('a: [1,\n', 'sequences/x.yaml');
    expect(syntax.diagnostics[0]?.code).toBe('SEQ-E001');
  });

  it('material edges/upstream/downstream chỉ từ materialPath', () => {
    const { sequence } = parseSequenceYaml(YAML, 'sequences/crusher_line.yaml');
    const seq = sequence as NonNullable<typeof sequence>;
    expect(sequenceMaterialEdges(seq)).toEqual([
      { from: 'AF01', to: 'BC01' },
      { from: 'BC01', to: 'BIN01' },
    ]);
    expect(sequenceUpstream(seq, 'BC01')).toEqual(['AF01']);
    expect(sequenceDownstream(seq, 'BC01')).toEqual([]);
    expect(sequenceUpstream(seq, 'FN01')).toBeUndefined();
  });
});

describe('validateSequence', () => {
  const { sequence } = parseSequenceYaml(YAML, 'sequences/crusher_line.yaml');
  const seq = sequence as NonNullable<typeof sequence>;

  it('hợp lệ với equipment/tags/bindings nhóm thật → không diagnostic', () => {
    const bindings = bindingsSchema.parse({
      groups: {
        crusher_line: {
          start: { pulse: { tag: 'GRP_START', ms: 200 } },
          estop: { set: { ESTOP_OK: false } },
          faultExpr: 'GRP_FAULT == true',
          permissives: [
            { id: 'estop_ok', block: { set: { ESTOP_OK: false } }, restore: { set: { ESTOP_OK: true } } },
          ],
        },
      },
    });
    expect(validateSequence(seq, { equipment: EQUIPMENT, tags: TAGS, bindings })).toEqual([]);
    expect(validateGroupBindingKeys(bindings, new Set(['crusher_line']))).toEqual([]);
  });

  it('thiết bị treo SEQ-E003, expr treo SEQ-E004, bindings treo SEQ-E005', () => {
    const diags = validateSequence(seq, {
      equipment: EQUIPMENT.filter((e) => e.id !== 'AF01'),
      tags: TAGS.filter((t) => t.name !== 'ESTOP_OK'),
      bindings: bindingsSchema.parse({
        groups: {
          crusher_line: {
            start: { pulse: { tag: 'NOPE', ms: 1 } },
            faultExpr: 'NOPE_FAULT == true',
            permissives: [
              { id: 'la', block: { set: { ESTOP_OK: false } }, restore: { set: { ESTOP_OK: true } } },
            ],
          },
          ghost: { start: { pulse: { tag: 'GRP_START', ms: 1 } } },
        },
      }),
    });
    const codes = diags.map((d) => d.code);
    expect(codes).toContain('SEQ-E003');
    expect(codes).toContain('SEQ-E004');
    expect(codes.filter((c) => c === 'SEQ-E005').length).toBeGreaterThanOrEqual(2);
    expect(
      validateGroupBindingKeys(
        bindingsSchema.parse({ groups: { ghost: {} } }),
        new Set(['crusher_line']),
      )[0]?.code,
    ).toBe('SEQ-E005');
  });

  it('lệch topology material → SEQ-W002, topology trống không cảnh báo', () => {
    const topology = {
      schemaVersion: 1 as const,
      nodes: [],
      edges: [{ id: 'x', from: 'BC01', to: 'AF01', kind: 'material' as const }],
    };
    const diags = validateSequence(seq, { equipment: EQUIPMENT, tags: TAGS, topology });
    expect(diags.some((d) => d.code === 'SEQ-W002')).toBe(true);
    expect(
      validateSequence(seq, {
        equipment: EQUIPMENT,
        tags: TAGS,
        topology: { schemaVersion: 1, nodes: [], edges: [] },
      }),
    ).toEqual([]);
  });
});

describe('graph/rename quét sequence + bindings groups', () => {
  const files: ProjectFile[] = [
    {
      path: 'plant/equipment.yaml',
      text: '- id: BC01\n  model: conveyor_simple\n  signals: { runFb: BC01_RUN_FB }\n- id: FN01\n  model: motor_dol\n  signals: { runFb: FN01_RUN_FB }\n',
    },
    {
      path: 'tags/tags.yaml',
      text: 'tags:\n  - { name: BC01_RUN_FB, type: Bool, area: I, address: "%I0.0", controller: PLC1 }\n  - { name: FN01_RUN_FB, type: Bool, area: I, address: "%I0.1", controller: PLC1 }\n  - { name: GRP_START, type: Bool, area: M, address: "%M0.0", controller: PLC1 }\n  - { name: ESTOP_OK, type: Bool, area: I, address: "%I0.2", controller: PLC1 }\n',
    },
    { path: 'sequences/line_a.yaml', text: YAML.replaceAll('crusher_line', 'line_a') },
    {
      path: 'tests/bindings.yaml',
      text: 'groups:\n  line_a:\n    start: { pulse: { tag: GRP_START, ms: 200 } }\n    estop: { set: { ESTOP_OK: false } }\n    runningExpr: "$BC01.runFb == true"\n',
    },
  ];

  it('entity sequence + cạnh equipment/tag từ sequence và bindings groups', () => {
    const graph = buildReferenceGraph(files);
    expect(graph.entities.some((e) => e.kind === 'sequence' && e.id === 'line_a')).toBe(true);
    const vias = graph.edges.map((e) => e.via);
    expect(vias).toContain('sequence.group');
    expect(vias).toContain('sequence.materialPath');
    expect(vias).toContain('bindings.groups');
    expect(
      graph.edges.some(
        (e) => e.file === 'tests/bindings.yaml' && e.to.kind === 'tag' && e.to.id === 'GRP_START',
      ),
    ).toBe(true);
    expect(
      graph.edges.some(
        (e) => e.file === 'tests/bindings.yaml' && e.to.kind === 'equipment' && e.to.id === 'BC01',
      ),
    ).toBe(true);
  });

  it('rename equipment/tag sửa cả sequence + bindings groups', () => {
    const eqRename = previewRename(files, 'equipment', 'BC01', 'BC99');
    expect(eqRename.blocked).toBe(false);
    const seqChange = eqRename.files.find((f) => f.file === 'sequences/line_a.yaml');
    expect(seqChange?.newText).toContain('BC99');
    expect(seqChange?.newText).not.toContain('BC01');
    const bindChange = eqRename.files.find((f) => f.file === 'tests/bindings.yaml');
    expect(bindChange?.newText).toContain('$BC99.runFb');

    const tagRename = previewRename(files, 'tag', 'GRP_START', 'GRP_START_2');
    expect(tagRename.blocked).toBe(false);
    expect(
      tagRename.files.find((f) => f.file === 'tests/bindings.yaml')?.newText,
    ).toContain('GRP_START_2');
    const estopRename = previewRename(files, 'tag', 'ESTOP_OK', 'ESTOP_OK_2');
    expect(
      estopRename.files.find((f) => f.file === 'sequences/line_a.yaml')?.newText,
    ).toContain('ESTOP_OK_2');
  });
});
