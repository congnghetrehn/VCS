// Test lõi bố cục Run console (P6.2.3): parse/serialize tất định,
// validate tham chiếu treo, graph rename quét run/layouts.yaml.
import { describe, expect, it } from 'vitest';
import { buildReferenceGraph } from './graph.js';
import { previewRename } from './rename.js';
import {
  parseRunLayoutsFile,
  serializeRunLayoutsFile,
  validateRunLayoutsRefs,
} from './run-layouts.js';
import type { RunLayoutsFile } from '@vcs/schemas';

const SAMPLE: RunLayoutsFile = {
  schemaVersion: 1,
  activeLayoutId: 'crusher',
  layouts: [
    {
      id: 'crusher',
      name: 'Nghiền',
      watchGroups: [
        {
          id: 'g1',
          name: 'Liên động',
          items: [
            { kind: 'tag', tag: 'ESTOP_OK' },
            { kind: 'equipment', equipment: 'CR01' },
            { kind: 'expr', expr: 'ESTOP_OK and CR01_OVL_OK', label: 'OK' },
          ],
        },
      ],
      scopeSignals: [{ tag: 'CT01', axis: 'A', color: '#ff0000' }, { tag: 'ESTOP_OK' }],
      trigger: { mode: 'edge', tag: 'ESTOP_OK', edge: 'falling', preMs: 500, postMs: 2000 },
      windowMs: 30000,
    },
  ],
};

describe('parse/serialize run layouts', () => {
  it('thiếu/rỗng → trống không lỗi', () => {
    expect(parseRunLayoutsFile(undefined)).toEqual({
      file: { schemaVersion: 1, layouts: [] },
      diagnostics: [],
    });
    expect(parseRunLayoutsFile('  \n').diagnostics).toEqual([]);
  });

  it('serialize → parse round-trip + byte-identical lần hai', () => {
    const text = serializeRunLayoutsFile(SAMPLE);
    const parsed = parseRunLayoutsFile(text);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.file).toEqual(SAMPLE);
    expect(serializeRunLayoutsFile(parsed.file)).toBe(text);
  });

  it('YAML hỏng → PRJ-E002; sai schema → PRJ-E003 nêu đường dẫn', () => {
    expect(parseRunLayoutsFile('layouts: [').diagnostics[0]?.code).toBe('PRJ-E002');
    const bad = parseRunLayoutsFile('schemaVersion: 2\nlayouts: []\n');
    expect(bad.diagnostics[0]?.code).toBe('PRJ-E003');
    expect(bad.diagnostics[0]?.message).toContain('schemaVersion');
  });

  it('validate refs: treo tag/equipment/trigger → REF-E001 từng mục', () => {
    const diags = validateRunLayoutsRefs(SAMPLE, {
      tags: new Set(['ESTOP_OK']),
      equipment: new Set<string>(),
    });
    // CR01 (equipment), CT01 (scope) treo; ESTOP_OK đủ ở mọi chỗ.
    expect(diags.map((d) => d.code)).toEqual(['REF-E001', 'REF-E001']);
    expect(diags[0]?.message).toContain('CR01');
    expect(diags[1]?.message).toContain('CT01');
    expect(
      validateRunLayoutsRefs(SAMPLE, {
        tags: new Set(['ESTOP_OK', 'CT01', 'CR01_OVL_OK']),
        equipment: new Set(['CR01']),
      }),
    ).toEqual([]);
  });
});

describe('graph rename quét run/layouts.yaml', () => {
  const files = [
    {
      path: 'tags/tags.yaml',
      text: 'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    address: "%I0.7"\n    controller: PLC1\n  - name: CT01\n    type: Int\n    area: I\n    address: "%IW10"\n    controller: PLC1\n',
    },
    {
      path: 'plant/equipment.yaml',
      text: 'equipment:\n  - id: CR01\n    model: crusher\n    controller: PLC1\n',
    },
    { path: 'run/layouts.yaml', text: serializeRunLayoutsFile(SAMPLE) },
  ];

  it('cạnh tag/equipment/expr từ layouts; CR01_OVL_OK treo REF-E001', () => {
    const graph = buildReferenceGraph(files);
    const fromLayouts = graph.edges.filter((e) => e.file === 'run/layouts.yaml');
    expect(fromLayouts.map((e) => `${e.to.kind}:${e.to.id}`).sort()).toEqual([
      'equipment:CR01',
      'tag:CR01_OVL_OK',
      'tag:CT01',
      'tag:ESTOP_OK',
      'tag:ESTOP_OK',
      'tag:ESTOP_OK',
      'tag:ESTOP_OK',
    ]);
    expect(graph.diagnostics.some((d) => d.code === 'REF-E001' && d.message.includes('CR01_OVL_OK'))).toBe(true);
  });

  it('rename ESTOP_OK sửa cả watch/scope/trigger/expr trong layouts', () => {
    const preview = previewRename(files, 'tag', 'ESTOP_OK', 'ESTOP_OK_NEW');
    expect(preview.blocked).toBe(false);
    const layoutsChange = preview.files.find((c) => c.file === 'run/layouts.yaml');
    expect(layoutsChange).toBeDefined();
    expect(layoutsChange?.newText).not.toContain('ESTOP_OK and');
    expect(layoutsChange?.newText.match(/ESTOP_OK_NEW/g)?.length).toBe(4);
  });

  it('rename equipment CR01 sửa watch equipment', () => {
    const preview = previewRename(files, 'equipment', 'CR01', 'CR02');
    expect(preview.blocked).toBe(false);
    const layoutsChange = preview.files.find((c) => c.file === 'run/layouts.yaml');
    expect(layoutsChange?.newText).toContain('equipment: CR02');
  });
});
