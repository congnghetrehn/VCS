// Test rename preview (M6 §7.4, P6.1.1): diff theo file, chặn I/O list,
// generated, trùng tên, vị trí không chắc chắn.
import { describe, expect, it } from 'vitest';
import type { ProjectFile } from './graph.js';
import { previewRename } from './rename.js';

function files(): ProjectFile[] {
  return [
    { path: 'vcs.project.yaml', text: 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n' },
    {
      path: 'tags/tags.yaml',
      text: [
        'tags:',
        '  - name: M01_RUN_CMD',
        '    type: Bool',
        '    area: Q',
        '    controller: PLC1',
        '    equipment: M01',
        '    role: runCmd',
        '  - name: ESTOP_OK',
        '    type: Bool',
        '    area: I',
        '    controller: PLC1',
        '',
      ].join('\n'),
    },
    {
      path: 'plant/equipment.yaml',
      text: '- id: M01\n  model: motor_dol\n  controller: PLC1\n  signals: { runCmd: M01_RUN_CMD }\n',
    },
    {
      path: 'tests/bindings.yaml',
      text: 'equipment:\n  M01:\n    start: { pulse: { tag: M01_RUN_CMD, ms: 200 } }\n    runningExpr: $M01.runCmd == true\n',
    },
    { path: 'plc/OB1.scl', text: 'ORGANIZATION_BLOCK "Main"\nBEGIN\n  #x := "M01_RUN_CMD";\nEND_ORGANIZATION_BLOCK\n' },
  ];
}

describe('previewRename tag', () => {
  it('sửa định nghĩa + signals + bindings + PLC symbol, diff theo file', () => {
    const p = previewRename(files(), 'tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    expect(p.blocked).toBe(false);
    expect(p.referenceCount).toBe(3);
    expect(p.files.map((f) => f.file)).toEqual(['plant/equipment.yaml', 'plc/OB1.scl', 'tags/tags.yaml', 'tests/bindings.yaml']);
    const tags = p.files.find((f) => f.file === 'tags/tags.yaml');
    expect(tags?.newText).toContain('name: M01_CMD_RUN');
    expect(tags?.diff).toContain('-   - name: M01_RUN_CMD');
    expect(tags?.diff).toContain('+   - name: M01_CMD_RUN');
    const plc = p.files.find((f) => f.file === 'plc/OB1.scl');
    expect(plc?.newText).toContain('"M01_CMD_RUN"');
  });

  it('không sửa comment/chuỗi chứa tên cũ', () => {
    const f = files();
    f.push({ path: 'tests/demo.test.yaml', text: 'suite: d\n# M01_RUN_CMD comment\ntests:\n  - id: D-1\n    title: "M01_RUN_CMD"\n    steps: []\n' });
    const p = previewRename(f, 'tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    expect(p.files.some((x) => x.file === 'tests/demo.test.yaml')).toBe(false);
  });

  it('không sửa symbol trong comment khối/chuỗi SCL', () => {
    const f = files();
    f.push({
      path: 'plc/extra.scl',
      text: '(* "M01_RUN_CMD" *)\n#s := \'"M01_RUN_CMD"\';\n',
    });
    const p = previewRename(f, 'tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    expect(p.blocked).toBe(false);
    expect(p.files.some((x) => x.file === 'plc/extra.scl')).toBe(false);
    expect(p.referenceCount).toBe(3);
  });

  it('định nghĩa trùng của chính tag → REF-E003 blocked, không bỏ sót im lặng', () => {
    const f = files();
    f.push({ path: 'tags/more.yaml', text: 'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n' });
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_NEW');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics.some((d) => d.code === 'REF-E003' && d.message.includes('định nghĩa trùng'))).toBe(true);
  });

  it('file YAML hỏng trong snapshot → preview lộ REF-W003', () => {
    const f = files();
    f.push({ path: 'tests/broken.test.yaml', text: 'tests: [\n  - id: X\n' });
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_NEW');
    expect(p.diagnostics.some((d) => d.code === 'REF-W003')).toBe(true);
  });

  it('tên mới không hợp lệ → REF-E003 blocked', () => {
    const p = previewRename(files(), 'tag', 'ESTOP_OK', '9BAD NAME');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics.some((d) => d.code === 'REF-E003')).toBe(true);
  });

  it('tên mới trùng tag khác (không phân biệt hoa/thường) → REF-E003', () => {
    const p = previewRename(files(), 'tag', 'ESTOP_OK', 'm01_run_cmd');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics.some((d) => d.code === 'REF-E003')).toBe(true);
  });

  it('tên mới = tên cũ → REF-E003', () => {
    expect(previewRename(files(), 'tag', 'ESTOP_OK', 'ESTOP_OK').blocked).toBe(true);
  });

  it('entity không tồn tại → REF-E004', () => {
    const p = previewRename(files(), 'tag', 'KHONG_CO', 'MOI');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics[0]?.code).toBe('REF-E004');
  });

  it('tag provenance import + address → REF-E002 chặn; confirm → REF-W004 cho qua', () => {
    const f = files();
    f[1] = { path: 'tags/tags.yaml', text: 'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n    provenance: import\n' };
    const blocked = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(blocked.blocked).toBe(true);
    expect(blocked.diagnostics.some((d) => d.code === 'REF-E002')).toBe(true);
    const confirmed = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2', { confirmIoSource: true });
    expect(confirmed.blocked).toBe(false);
    expect(confirmed.diagnostics.some((d) => d.code === 'REF-W004')).toBe(true);
  });

  it('tag có address manual → REF-W004 cảnh báo, không chặn', () => {
    const f = files();
    f[1] = { path: 'tags/tags.yaml', text: 'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n    provenance: manual\n' };
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(p.blocked).toBe(false);
    expect(p.diagnostics.some((d) => d.code === 'REF-W004')).toBe(true);
  });

  it('chạm tests/generated → REF-E006 chặn', () => {
    const f = files();
    f.push({ path: 'tests/generated/ce.test.yaml', text: 'suite: ce\ntests:\n  - id: CE-1\n    setup:\n      - set: { ESTOP_OK: true }\n    steps: []\n' });
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics.some((d) => d.code === 'REF-E006')).toBe(true);
  });

  it('expr trong scalar block → REF-W002, không sửa chỗ đó', () => {
    const f = files();
    f.push({ path: 'tests/demo.test.yaml', text: 'suite: d\ntests:\n  - id: D-1\n    steps:\n      - expect:\n        - never: |\n            ESTOP_OK == false\n' });
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(p.diagnostics.some((d) => d.code === 'REF-W002')).toBe(true);
    const demo = p.files.find((x) => x.file === 'tests/demo.test.yaml');
    expect(demo).toBeUndefined();
  });
});

describe('previewRename equipment/screen/test', () => {
  it('equipment: định nghĩa + tag.equipment + bindings key + expr $EQ', () => {
    const p = previewRename(files(), 'equipment', 'M01', 'M02');
    expect(p.blocked).toBe(false);
    const bindings = p.files.find((f) => f.file === 'tests/bindings.yaml');
    expect(bindings?.newText).toContain('  M02:');
    expect(bindings?.newText).toContain('$M02.runCmd');
    const tags = p.files.find((f) => f.file === 'tags/tags.yaml');
    expect(tags?.newText).toContain('equipment: M02');
    // Tên tag M01_RUN_CMD không bị đổi theo equipment.
    expect(tags?.newText).toContain('name: M01_RUN_CMD');
  });

  it('equipment id không phải ident → REF-E003', () => {
    expect(previewRename(files(), 'equipment', 'M01', 'M 01').blocked).toBe(true);
  });

  it('screen: id + startScreen + navigate + đổi tên file', () => {
    const f = [
      ...files(),
      { path: 'hmi/hmi.yaml', text: 'schemaVersion: 1\nstartScreen: overview\n' },
      { path: 'hmi/screens/overview.json', text: '{\n  "id": "overview",\n  "widgets": [{ "id": "b", "type": "button", "onClick": { "navigate": "overview" } }]\n}\n' },
    ];
    const p = previewRename(f, 'hmiScreen', 'overview', 'main');
    expect(p.blocked).toBe(false);
    expect(p.fileRenames).toEqual([{ from: 'hmi/screens/overview.json', to: 'hmi/screens/main.json' }]);
    expect(p.files.find((x) => x.file === 'hmi/hmi.yaml')?.newText).toContain('startScreen: main');
    expect(p.files.find((x) => x.file === 'hmi/screens/overview.json')?.newText).toContain('"id": "main"');
  });

  it('screen đích đã tồn tại file → REF-E003', () => {
    const f = [
      ...files(),
      { path: 'hmi/screens/overview.json', text: '{ "id": "overview", "widgets": [] }\n' },
      { path: 'hmi/screens/main.json', text: '{ "id": "main", "widgets": [] }\n' },
    ];
    const p = previewRename(f, 'hmiScreen', 'overview', 'main');
    expect(p.blocked).toBe(true);
    expect(p.diagnostics.some((d) => d.code === 'REF-E003')).toBe(true);
  });

  it('test id: định nghĩa, giữ nguyên nội dung khác', () => {
    const f = [...files(), { path: 'tests/demo.test.yaml', text: 'suite: d\ntests:\n  - id: DEMO-1\n    steps: []\n' }];
    const p = previewRename(f, 'test', 'DEMO-1', 'DEMO-2');
    expect(p.blocked).toBe(false);
    expect(p.files).toHaveLength(1);
    expect(p.files[0]?.newText).toContain('id: DEMO-2');
  });

  it('test id không hợp lệ → REF-E003', () => {
    const f = [...files(), { path: 'tests/demo.test.yaml', text: 'suite: d\ntests:\n  - id: DEMO-1\n    steps: []\n' }];
    expect(previewRename(f, 'test', 'DEMO-1', 'DEMO 2').blocked).toBe(true);
  });

  it('quoted scalar giữ nháy khi rename', () => {
    const f = files();
    f[3] = { path: 'tests/bindings.yaml', text: 'equipment:\n  M01:\n    faultTag: "ESTOP_OK"\n' };
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(p.files.find((x) => x.file === 'tests/bindings.yaml')?.newText).toContain('faultTag: "ESTOP_OK2"');
  });

  it('set key rename đúng khóa, không đụng giá trị', () => {
    const f = [...files(), { path: 'tests/demo.test.yaml', text: 'suite: d\ntests:\n  - id: D-1\n    setup:\n      - set: { ESTOP_OK: true }\n    steps: []\n' }];
    const p = previewRename(f, 'tag', 'ESTOP_OK', 'ESTOP_OK2');
    expect(p.files.find((x) => x.file === 'tests/demo.test.yaml')?.newText).toContain('{ ESTOP_OK2: true }');
  });
});

describe('rename quét tests/design-review.yaml (P6.1.5)', () => {
  const withAcceptance = (): ProjectFile[] => [
    ...files(),
    {
      path: 'tests/design-review.yaml',
      text: [
        'schemaVersion: 1',
        'acceptances:',
        '  - rule: DR-008',
        '    equipment: M01',
        '    tag: M01_RUN_CMD',
        '    note: reset cứng ngoài C&E',
        '    acceptedBy: eng',
        '    acceptedAt: "2026-12-20T10:00:00.000Z"',
        '',
      ].join('\n'),
    },
  ];

  it('rename equipment cập nhật acceptance subject cùng giao dịch', () => {
    const preview = previewRename(withAcceptance(), 'equipment', 'M01', 'M02');
    expect(preview.blocked).toBe(false);
    const change = preview.files.find((f) => f.file === 'tests/design-review.yaml');
    expect(change?.newText).toContain('equipment: M02');
    expect(change?.newText).not.toContain('equipment: M01');
  });

  it('rename tag cập nhật acceptance tag', () => {
    const preview = previewRename(withAcceptance(), 'tag', 'M01_RUN_CMD', 'M01_CMD');
    expect(preview.blocked).toBe(false);
    const change = preview.files.find((f) => f.file === 'tests/design-review.yaml');
    expect(change?.newText).toContain('tag: M01_CMD');
  });
});
