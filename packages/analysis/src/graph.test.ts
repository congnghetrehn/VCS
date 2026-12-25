// Test reference graph (M6 §7.4, P6.1.1): cạnh từ cấu trúc đã parse,
// REF-E001 treo, REF-W001 không chắc chắn, impact/where-used.
import { describe, expect, it } from 'vitest';
import { buildReferenceGraph, impactOf, type ProjectFile } from './graph.js';

function baseFiles(): ProjectFile[] {
  return [
    {
      path: 'vcs.project.yaml',
      text: 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n',
    },
    {
      path: 'tags/tags.yaml',
      text: [
        'tags:',
        '  - name: M01_RUN_CMD',
        '    type: Bool',
        '    area: Q',
        '    address: "%Q0.0"',
        '    controller: PLC1',
        '    equipment: M01',
        '    role: runCmd',
        '  - name: M01_RUN_FB',
        '    type: Bool',
        '    area: I',
        '    controller: PLC1',
        '    equipment: M01',
        '    role: runFb',
        '  - name: ESTOP_OK',
        '    type: Bool',
        '    area: I',
        '    controller: PLC1',
        '',
      ].join('\n'),
    },
    {
      path: 'plant/equipment.yaml',
      text: [
        '- id: M01',
        '  model: motor_dol',
        '  controller: PLC1',
        '  signals: { runCmd: M01_RUN_CMD, runFb: M01_RUN_FB }',
        '- id: BIN01',
        '  model: silo',
        '  controller: PLC1',
        '  source: { kind: equipment, equipment: M01 }',
        '  signals: {}',
        '',
      ].join('\n'),
    },
  ];
}

function edgesTo(files: ProjectFile[], kind: string, id: string) {
  return buildReferenceGraph(files).edges.filter((e) => e.to.kind === kind && e.to.id === id);
}

describe('buildReferenceGraph — định nghĩa và cạnh cơ bản', () => {
  it('controller/tag/equipment thành entity có file/line', () => {
    const g = buildReferenceGraph(baseFiles());
    expect(g.entities.find((e) => e.kind === 'controller' && e.id === 'PLC1')?.file).toBe('vcs.project.yaml');
    expect(g.entities.find((e) => e.kind === 'tag' && e.id === 'M01_RUN_CMD')?.line).toBe(2);
    expect(g.entities.find((e) => e.kind === 'equipment' && e.id === 'M01')?.meta['model']).toBe('motor_dol');
  });

  it('tag → equipment + controller', () => {
    const g = buildReferenceGraph(baseFiles());
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'tag', id: 'M01_RUN_CMD' }, to: { kind: 'equipment', id: 'M01' }, via: 'tags[].equipment' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'tag', id: 'ESTOP_OK' }, to: { kind: 'controller', id: 'PLC1' } }));
  });

  it('equipment → tag qua signals, → controller, source → equipment', () => {
    const g = buildReferenceGraph(baseFiles());
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'equipment', id: 'M01' }, to: { kind: 'tag', id: 'M01_RUN_FB' }, via: 'equipment[].signals.runFb' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'equipment', id: 'BIN01' }, to: { kind: 'equipment', id: 'M01' } }));
  });

  it('dự án khớp hoàn toàn → không diagnostic', () => {
    expect(buildReferenceGraph(baseFiles()).diagnostics).toEqual([]);
  });

  it('meta tag giữ address/provenance cho rename I/O list', () => {
    const files = baseFiles();
    files[1] = { path: 'tags/tags.yaml', text: 'tags:\n  - name: A1\n    type: Bool\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n    provenance: import\n    origin: { file: io.xlsx, sheet: IO, row: 3 }\n' };
    const tag = buildReferenceGraph(files).entities.find((e) => e.id === 'A1');
    expect(tag?.meta['provenance']).toBe('import');
    expect(tag?.meta['originFile']).toBe('io.xlsx');
  });

  it('định nghĩa trùng → REF-W003, giữ bản đầu', () => {
    const files = baseFiles();
    files.push({ path: 'tags/extra.yaml', text: 'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    controller: PLC1\n' });
    const g = buildReferenceGraph(files);
    expect(g.diagnostics.some((d) => d.code === 'REF-W003')).toBe(true);
    expect(g.entities.filter((e) => e.kind === 'tag' && e.id === 'ESTOP_OK')).toHaveLength(1);
  });

  it('YAML hỏng → REF-W003, file khác vẫn dựng', () => {
    const files = [...baseFiles(), { path: 'tests/bindings.yaml', text: 'equipment: [hỏng\n' }];
    const g = buildReferenceGraph(files);
    expect(g.diagnostics.some((d) => d.code === 'REF-W003' && d.file === 'tests/bindings.yaml')).toBe(true);
    expect(g.entities.some((e) => e.id === 'M01')).toBe(true);
  });
});

describe('REF-E001 tham chiếu treo', () => {
  it('signals tới tag không tồn tại → REF-E001 có file/line', () => {
    const files = baseFiles();
    files[2] = { path: 'plant/equipment.yaml', text: '- id: M01\n  model: motor_dol\n  controller: PLC1\n  signals: { runCmd: KHONG_CO }\n' };
    const d = buildReferenceGraph(files).diagnostics.find((x) => x.code === 'REF-E001');
    expect(d?.severity).toBe('error');
    expect(d?.file).toBe('plant/equipment.yaml');
    expect(d?.message).toContain('KHONG_CO');
  });

  it('tag → equipment không tồn tại → REF-E001', () => {
    const files = baseFiles();
    files[1] = { path: 'tags/tags.yaml', text: 'tags:\n  - name: A1\n    type: Bool\n    area: I\n    controller: PLC1\n    equipment: ZZ99\n' };
    expect(buildReferenceGraph(files).diagnostics.some((d) => d.code === 'REF-E001' && d.message.includes('ZZ99'))).toBe(true);
  });

  it('controller không tồn tại → REF-E001', () => {
    const files = baseFiles();
    files[0] = { path: 'vcs.project.yaml', text: 'schemaVersion: 1\nname: Demo\ncontrollers: []\n' };
    expect(buildReferenceGraph(files).diagnostics.filter((d) => d.code === 'REF-E001').length).toBeGreaterThan(0);
  });
});

describe('bindings/tests/C&E', () => {
  const withBindings = (): ProjectFile[] => [
    ...baseFiles(),
    {
      path: 'tests/bindings.yaml',
      text: [
        'global:',
        '  setup:',
        '    - set: { ESTOP_OK: true }',
        '  startOrder: [M01]',
        'equipment:',
        '  M01:',
        '    start: { pulse: { tag: M01_RUN_CMD, ms: 200 } }',
        '    runningExpr: $M01.runFb == true',
        '    faultTag: ESTOP_OK',
        '    permissives:',
        '      - { tag: ESTOP_OK, blockedValue: false }',
        '',
      ].join('\n'),
    },
  ];

  it('bindings: set key → tag, startOrder → equipment, khóa equipment → equipment', () => {
    const g = buildReferenceGraph(withBindings());
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'tag', id: 'ESTOP_OK' }, via: 'bindings.global.setup.set' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'equipment', id: 'M01' }, via: 'bindings.global.startOrder' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'equipment', id: 'M01' }, via: 'bindings.equipment' }));
  });

  it('bindings: pulse.tag/faultTag/permissives.tag → tag', () => {
    const tos = edgesTo(withBindings(), 'tag', 'M01_RUN_CMD');
    expect(tos.some((e) => e.via.includes('start'))).toBe(true);
    expect(edgesTo(withBindings(), 'tag', 'ESTOP_OK').length).toBeGreaterThanOrEqual(3);
  });

  it('expr $EQ.role → equipment, span đúng token', () => {
    const files = withBindings();
    const edge = buildReferenceGraph(files).edges.find((e) => e.via.endsWith('runningExpr'));
    expect(edge?.to).toEqual({ kind: 'equipment', id: 'M01' });
    const text = files.find((f) => f.path === 'tests/bindings.yaml')?.text ?? '';
    expect(text.slice(edge?.span.start, edge?.span.end)).toBe('M01');
  });

  it('test: entity + macro eq + set + expr tag/equipment', () => {
    const files = [
      ...baseFiles(),
      {
        path: 'tests/demo.test.yaml',
        text: [
          'suite: demo',
          'tests:',
          '  - id: DEMO-1',
          '    title: Demo',
          '    setup:',
          '      - set: { ESTOP_OK: true }',
          '    steps:',
          '      - run: { macro: std.startEquipment, args: { eq: M01 } }',
          '      - expect:',
          '        - never: $M01.runFb == true and ESTOP_OK == false',
          '',
        ].join('\n'),
      },
    ];
    const g = buildReferenceGraph(files);
    expect(g.entities.find((e) => e.kind === 'test' && e.id === 'DEMO-1')?.meta['generated']).toBe(false);
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'test', id: 'DEMO-1' }, to: { kind: 'equipment', id: 'M01' } }));
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'test', id: 'DEMO-1' }, to: { kind: 'tag', id: 'ESTOP_OK' } }));
    expect(g.diagnostics).toEqual([]);
  });

  it('wait until expr → equipment', () => {
    const files = [...baseFiles(), { path: 'tests/demo.test.yaml', text: 'suite: d\ntests:\n  - id: D-9\n    steps:\n      - wait: { until: "@M01.speedPct >= 98", timeout: 1000 }\n' }];
    expect(buildReferenceGraph(files).edges).toContainEqual(
      expect.objectContaining({ from: { kind: 'test', id: 'D-9' }, to: { kind: 'equipment', id: 'M01' } }),
    );
  });

  it('test generated đánh dấu meta generated', () => {
    const files = [...baseFiles(), { path: 'tests/generated/ce.test.yaml', text: 'suite: ce\ntests:\n  - id: CE-1\n    steps: []\n' }];
    expect(buildReferenceGraph(files).entities.find((e) => e.id === 'CE-1')?.meta['generated']).toBe(true);
  });

  it('C&E causes: ceCell + tag + equipmentId', () => {
    const files = [
      ...baseFiles(),
      { path: 'tests/ce-matrix.normalized.yaml', text: 'causes:\n  - id: CE-001\n    tag: M01_RUN_FB\n    equipmentId: M01\n    role: runFb\n' },
    ];
    const g = buildReferenceGraph(files);
    expect(g.entities.some((e) => e.kind === 'ceCell' && e.id === 'CE-001')).toBe(true);
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'ceCell', id: 'CE-001' }, to: { kind: 'tag', id: 'M01_RUN_FB' } }));
    expect(g.diagnostics).toEqual([]);
  });

  it('comment/chuỗi mô tả chứa tên tag KHÔNG tạo cạnh (không regex text tự do)', () => {
    const files = [
      ...baseFiles(),
      { path: 'tests/demo.test.yaml', text: 'suite: demo\n# ESTOP_OK trong comment\ntests:\n  - id: DEMO-2\n    title: "ESTOP_OK M01 trong tiêu đề"\n    steps:\n      - log: "ESTOP_OK"\n' },
    ];
    const g = buildReferenceGraph(files);
    expect(g.edges.filter((e) => e.file === 'tests/demo.test.yaml')).toEqual([]);
  });
});

describe('HMI/comms/PLC', () => {
  it('hmi.yaml startScreen → hmiScreen; screen + widget + equipment/on/navigate', () => {
    const files = [
      ...baseFiles(),
      { path: 'hmi/hmi.yaml', text: 'schemaVersion: 1\nstartScreen: overview\n' },
      {
        path: 'hmi/screens/overview.json',
        text: JSON.stringify({
          schemaVersion: 1, id: 'overview', title: 'Overview',
          widgets: [
            { id: 'motor', type: 'symbol', symbol: 'motor', equipment: 'M01', inputs: { run: '$M01.runFb' } },
            { id: 'lamp', type: 'lamp', on: 'M01_RUN_FB == true' },
            { id: 'btn', type: 'button', onClick: { navigate: 'overview' } },
          ],
        }, null, 2),
      },
    ];
    const g = buildReferenceGraph(files);
    expect(g.entities.some((e) => e.kind === 'hmiScreen' && e.id === 'overview')).toBe(true);
    expect(g.entities.some((e) => e.kind === 'hmiWidget' && e.id === 'overview/motor')).toBe(true);
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'hmiScreen', id: 'overview' }, via: 'hmi.startScreen' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'hmiWidget', id: 'overview/motor' }, to: { kind: 'equipment', id: 'M01' } }));
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'hmiWidget', id: 'overview/lamp' }, to: { kind: 'tag', id: 'M01_RUN_FB' } }));
    expect(g.diagnostics).toEqual([]);
  });

  it('startScreen treo → REF-E001', () => {
    const files = [...baseFiles(), { path: 'hmi/hmi.yaml', text: 'schemaVersion: 1\nstartScreen: khong-co\n' }];
    expect(buildReferenceGraph(files).diagnostics.some((d) => d.code === 'REF-E001')).toBe(true);
  });

  it('comms: gateway + controller + map tag', () => {
    const files = [
      ...baseFiles(),
      { path: 'comms/comms.yaml', text: 'modbusServers:\n  - id: mb1\n    controller: PLC1\n    map:\n      - { tag: ESTOP_OK, table: coil, address: 10 }\n' },
    ];
    const g = buildReferenceGraph(files);
    expect(g.entities.some((e) => e.kind === 'gateway' && e.id === 'mb1')).toBe(true);
    expect(g.edges).toContainEqual(expect.objectContaining({ from: { kind: 'gateway', id: 'mb1' }, to: { kind: 'tag', id: 'ESTOP_OK' } }));
    expect(g.diagnostics).toEqual([]);
  });

  it('PLC: symbol khớp tag → cạnh certain; block DB → plcSymbol; lạ → REF-W001 uncertain', () => {
    const files = [
      ...baseFiles(),
      { path: 'plc/FB_Motor_DB.scl', text: 'DATA_BLOCK "DB_M01"\nBEGIN\nEND_DATA_BLOCK\n' },
      { path: 'plc/OB1.scl', text: 'ORGANIZATION_BLOCK "Main"\nBEGIN\n  "DB_M01"(iRun := "M01_RUN_CMD");\n  // "ESTOP_OK" trong comment không tính\n  #x := "SYMBOL_LA";\nEND_ORGANIZATION_BLOCK\n' },
    ];
    const g = buildReferenceGraph(files);
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'tag', id: 'M01_RUN_CMD' }, via: 'plc.symbol', certainty: 'certain' }));
    expect(g.edges).toContainEqual(expect.objectContaining({ to: { kind: 'plcSymbol', id: 'DB_M01' }, certainty: 'certain' }));
    expect(g.diagnostics.some((d) => d.code === 'REF-W001' && d.message.includes('SYMBOL_LA'))).toBe(true);
    expect(g.diagnostics.some((d) => d.code === 'REF-E001')).toBe(false);
    expect(g.edges.filter((e) => e.to.id === 'ESTOP_OK' && e.file === 'plc/OB1.scl')).toEqual([]);
  });

  it('PLC: comment khối lồng/chuỗi nháy đơn/định nghĩa giả trong comment KHÔNG tạo cạnh/entity', () => {
    const files = [
      ...baseFiles(),
      {
        path: 'plc/OB1.scl',
        text: [
          '(* FUNCTION_BLOCK "FakeBlock" *)',
          'ORGANIZATION_BLOCK "Main"',
          'BEGIN',
          '  (* "ESTOP_OK" (* lồng "M01_RUN_CMD" *) vẫn comment "ESTOP_OK" *)',
          "  #s := '\"ESTOP_OK\"'; #x := \"ESTOP_OK\";",
          "  #t := 'http://x'; #y := \"M01_RUN_CMD\";",
          'END_ORGANIZATION_BLOCK',
          '',
        ].join('\n'),
      },
    ];
    const g = buildReferenceGraph(files);
    const scl = g.edges.filter((e) => e.file === 'plc/OB1.scl');
    expect(scl.map((e) => e.to.id).sort()).toEqual(['ESTOP_OK', 'M01_RUN_CMD']);
    expect(g.entities.some((e) => e.id === 'FakeBlock')).toBe(false);
    expect(g.diagnostics.some((d) => d.code === 'REF-W001')).toBe(false);
  });
});

describe('impactOf', () => {
  it('usedBy/uses/affectedFiles', () => {
    const g = buildReferenceGraph(baseFiles());
    const impact = impactOf(g, 'equipment', 'M01');
    expect(impact.entity?.id).toBe('M01');
    expect(impact.usedBy.length).toBeGreaterThanOrEqual(3);
    expect(impact.uses.some((e) => e.to.id === 'M01_RUN_CMD')).toBe(true);
    expect(impact.affectedFiles).toContain('tags/tags.yaml');
    expect(impact.affectedFiles).toContain('plant/equipment.yaml');
  });

  it('entity không tồn tại → REF-E004', () => {
    const impact = impactOf(buildReferenceGraph(baseFiles()), 'tag', 'KHONG_CO');
    expect(impact.entity).toBeUndefined();
    expect(impact.diagnostics[0]?.code).toBe('REF-E004');
  });

  it('tất định: cùng đầu vào → cùng graph', () => {
    const a = buildReferenceGraph(baseFiles());
    const b = buildReferenceGraph([...baseFiles()].reverse());
    expect(b.entities).toEqual(a.entities);
    expect(b.diagnostics).toEqual(a.diagnostics);
  });
});

describe('buildReferenceGraph — alarm entity + @ALM (P6.4.2)', () => {
  it('entity alarm từ alarms.yaml, cạnh @ALM từ test, impact where-used', () => {
    const files: ProjectFile[] = [
      ...baseFiles(),
      {
        path: 'alarms/alarms.yaml',
        text: [
          'classes:',
          '  warning: { priority: 3, color: "token:warn" }',
          'alarms:',
          '  - id: ALM_ESTOP',
          '    source: ESTOP_OK',
          '    type: discrete',
          '    class: warning',
          '    message: { vi: "x", en: "x" }',
          '',
        ].join('\n'),
      },
      {
        path: 'tests/a.test.yaml',
        text: [
          'suite: alarm',
          'tests:',
          '  - id: T1',
          '    steps:',
          '      - expect:',
          '        - assert: "@ALM:ALM_ESTOP.active == false"',
          '',
        ].join('\n'),
      },
    ];
    const graph = buildReferenceGraph(files);
    expect(graph.entities.some((e) => e.kind === 'alarm' && e.id === 'ALM_ESTOP')).toBe(true);
    const impact = impactOf(graph, 'alarm', 'ALM_ESTOP');
    expect(impact.usedBy.length).toBeGreaterThan(0);
    expect(impact.uses.some((e) => e.to.kind === 'tag' && e.to.id === 'ESTOP_OK')).toBe(true);
    expect(graph.diagnostics.filter((d) => d.code === 'REF-E001')).toEqual([]);
  });
});
