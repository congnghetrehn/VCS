// Test lõi P6.6.2: scene nhiều model + ngân sách tổng bão hòa,
// behavior tất định/xung đột/cô lập, mapping gợi ý/validate/áp YAML,
// lọc internal instance/behavior, pack nhiều model. Tính tay theo
// docs/plans/P6.6.2.md mục 3 — không sao chép số từ implementation.
import { describe, expect, it } from 'vitest';
import type { TwinDef } from '@vcs/schemas';
import {
  applyTwinMappingYaml,
  estimateTwinSceneBudget,
  evaluateTwinBehaviors,
  filterTwinDiagnosticsForRole,
  normalizeTwinAngleDeg,
  parseTwinDef,
  resolveTwinBindings,
  resolveTwinScene,
  saturatingAdd,
  saturatingMul,
  suggestTwinMappings,
  twinBehaviorsForRole,
  twinNodesForRole,
  validateGlb,
  validatePackTwinContent,
  validateTwinMappingAssignment,
  type GlbStats,
  type TwinCatalog,
} from './index.js';

function pad4(buf: Buffer, fill = 0): Buffer {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, fill)]);
}

function triangleGlb(): Buffer {
  const positions = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => positions.writeFloatLE(v, i * 4));
  const indices = Buffer.alloc(6);
  [0, 1, 2].forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const bin = pad4(Buffer.concat([positions, indices]));
  const jsonBuf = pad4(
    Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: 'M01_Body', mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: 36 },
          { buffer: 0, byteOffset: 36, byteLength: 6 },
        ],
        buffers: [{ byteLength: 42 }],
      }),
      'utf8',
    ),
    0x20,
  );
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.write('JSON', 4, 'latin1');
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.write('BIN\0', 4, 'latin1');
  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, bin]);
}

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

const catalog: TwinCatalog = {
  tags: [
    { name: 'RUN_FB', kind: 'bool' },
    { name: 'M01_SPEED', kind: 'number', unit: 'rpm' },
    { name: 'OPEN_PCT', kind: 'number', unit: '%' },
    { name: 'LEVEL', kind: 'number', unit: 'm' },
    { name: 'PRESS', kind: 'number', unit: 'bar' },
  ],
  equipment: [{ id: 'M01' }, { id: 'M02' }, { id: 'XV01' }],
  alarms: [{ id: 'ALM_M01', equipment: 'M01' }],
};

const MULTI_YAML = [
  '# comment giữ khi mapping ghi',
  'version: 1',
  'scene:',
  '  models:',
  '    - id: lineA',
  '      model: twin/models/motor.glb',
  '      transform: { position: [0, 0, 0] }',
  '    - id: lineB',
  '      model: pack:demo/models/motor.glb',
  '      transform: { position: [4, 0, 0], rotationDeg: [0, 90, 0], scale: [2, 2, 2] }',
  'nodes:',
  '  - id: M01',
  '    modelInstance: lineA',
  '    modelNode: M01_Body',
  '    equipment: M01',
  '    tag: RUN_FB',
  '  - id: M02',
  '    modelInstance: lineB',
  '    modelNode: M01_Body',
  '    equipment: M02',
  'behaviors:',
  '  - { id: spin, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }',
  '  - { id: valve, kind: valve, node: M02, axis: z, tag: OPEN_PCT, unit: "%", inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 }',
  '',
].join('\n');

describe('parseTwinDef scene nhiều model + behavior semantic', () => {
  it('models[] + transform + behaviors hợp lệ; tương thích model cũ', () => {
    const parsed = parseTwinDef(MULTI_YAML);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.def?.scene.models).toHaveLength(2);
    const legacy = parseTwinDef(
      'version: 1\nscene: { model: twin/models/motor.glb }\nnodes: [{ id: M01, modelNode: M01_Body, equipment: M01 }]\n',
    );
    expect(legacy.diagnostics).toEqual([]);
    expect(resolveTwinScene(legacy.def as TwinDef).models[0]?.id).toBe('main');
  });
  it('khai cả model+models / vắng cả hai / instance trùng / node mơ hồ -> TWN-E007', () => {
    const both = parseTwinDef(
      'version: 1\nscene: { model: twin/models/a.glb, models: [{ id: a, model: twin/models/a.glb }] }\nnodes: [{ id: M01, decorative: true }]\n',
    );
    expect(codes(both.diagnostics)).toContain('TWN-E007');
    const neither = parseTwinDef('version: 1\nscene: {}\nnodes: [{ id: M01, decorative: true }]\n');
    expect(codes(neither.diagnostics)).toContain('TWN-E007');
    const dupInst = parseTwinDef(
      'version: 1\nscene: { models: [{ id: a, model: twin/models/a.glb }, { id: a, model: twin/models/b.glb }] }\nnodes: [{ id: M01, decorative: true }]\n',
    );
    expect(codes(dupInst.diagnostics)).toContain('TWN-E007');
    const ambiguous = parseTwinDef(
      MULTI_YAML.replace('    modelInstance: lineA\n', ''),
    );
    expect(codes(ambiguous.diagnostics)).toContain('TWN-E007');
    const ghost = parseTwinDef(MULTI_YAML.replace('modelInstance: lineA', 'modelInstance: ghost'));
    expect(codes(ghost.diagnostics)).toContain('TWN-E007');
  });
  it('transform 1e999/NaN/tỉ lệ 0 bị chặn trước renderer', () => {
    const inf = parseTwinDef(
      'version: 1\nscene: { models: [{ id: a, model: twin/models/a.glb, transform: { position: [1e999, 0, 0] } }] }\nnodes: [{ id: M01, decorative: true }]\n',
    );
    expect(inf.def).toBeUndefined();
    expect(codes(inf.diagnostics)).toContain('TWN-E001');
    const zeroScale = parseTwinDef(
      'version: 1\nscene: { models: [{ id: a, model: twin/models/a.glb, transform: { scale: [0, 1, 1] } }] }\nnodes: [{ id: M01, decorative: true }]\n',
    );
    expect(zeroScale.def).toBeUndefined();
  });
  it('behavior xung đột cùng node+property -> TWN-E008; khác trục qua', () => {
    const conflict = parseTwinDef(
      [
        'version: 1',
        'scene: { model: twin/models/motor.glb }',
        'nodes: [{ id: M01, equipment: M01 }]',
        'behaviors:',
        '  - { id: a, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }',
        '  - { id: b, kind: valve, node: M01, axis: y, tag: OPEN_PCT, inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 }',
        '',
      ].join('\n'),
    );
    expect(conflict.def).toBeUndefined();
    expect(codes(conflict.diagnostics)).toContain('TWN-E008');
    const ok = parseTwinDef(
      [
        'version: 1',
        'scene: { model: twin/models/motor.glb }',
        'nodes: [{ id: M01, equipment: M01 }]',
        'behaviors:',
        '  - { id: a, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }',
        '  - { id: b, kind: valve, node: M01, axis: z, tag: OPEN_PCT, inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 }',
        '  - { id: c, kind: tankLevel, node: M01, tag: LEVEL, inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1 }',
        '  - { id: d, kind: alarmBlink, node: M01, alarmId: ALM_M01, periodMs: 1000 }',
        '',
      ].join('\n'),
    );
    expect(ok.diagnostics).toEqual([]);
    const xor = parseTwinDef(
      'version: 1\nscene: { model: twin/models/m.glb }\nnodes: [{ id: M01, equipment: M01 }]\nbehaviors: [{ id: a, kind: rotate, node: M01, axis: y, speedDegPerSec: 1, tag: M01_SPEED }]\n',
    );
    expect(codes(xor.diagnostics)).toContain('TWN-E008');
    const range = parseTwinDef(
      'version: 1\nscene: { model: twin/models/m.glb }\nnodes: [{ id: M01, equipment: M01 }]\nbehaviors: [{ id: a, kind: valve, node: M01, axis: z, tag: OPEN_PCT, inputMin: 100, inputMax: 100, minDeg: 0, maxDeg: 90 }]\n',
    );
    expect(codes(range.diagnostics)).toContain('TWN-E008');
    const ghostNode = parseTwinDef(
      'version: 1\nscene: { model: twin/models/m.glb }\nnodes: [{ id: M01, equipment: M01 }]\nbehaviors: [{ id: a, kind: rotate, node: GHOST, axis: y, speedDegPerSec: 1 }]\n',
    );
    expect(codes(ghostNode.diagnostics)).toContain('TWN-E008');
  });
});

function fakeStats(partial: Partial<GlbStats>): GlbStats {
  return {
    bytes: 1000,
    triangles: 96,
    vertices: 24,
    textures: 0,
    texturePixels: 0,
    images: 0,
    glbNodes: 8,
    meshes: 1,
    primitives: 8,
    materials: 1,
    animations: 0,
    drawnTriangles: 96,
    drawnVertices: 0,
    drawnPrimitives: 8,
    accessorBytes: 500,
    nodeNames: ['M01_Body'],
    duplicateNodeNames: [],
    nodeTriangles: { M01_Body: 12 },
    nodeStats: {
      M01_Body: { triangles: 12, drawnVertices: 0, primitives: 1, accessorBytes: 100 },
    },
    ...partial,
  };
}

describe('ngân sách tổng toàn scene bão hòa', () => {
  it('1000 instance cùng model bị trần chặn, không tràn số', () => {
    const def: TwinDef = {
      version: 1,
      scene: {
        models: Array.from({ length: 1000 }, (_, i) => ({
          id: `m${String(i)}`,
          model: 'twin/models/motor.glb',
        })),
      },
      nodes: [{ id: 'M01', decorative: true }],
    };
    const stats = new Map(
      (def.scene.models ?? []).map((inst) => [inst.id, fakeStats({})] as const),
    );
    const budget = estimateTwinSceneBudget(def, stats);
    // Tính tay: primitive 1000×8=8000 > 5000; instance 1000 > 256;
    // drawn 1000×96 + hộp procedural 12 = 96012 (dưới trần tam giác).
    expect(budget.primitives).toBe(8001);
    expect(budget.drawnTriangles).toBe(96012);
    expect(budget.exceeded.map((e) => e.metric)).toContain('instances');
    expect(budget.exceeded.map((e) => e.metric)).toContain('primitives');
    expect(Number.isFinite(budget.bytes)).toBe(true);
  });
  it('clone node lặp cộng subtree; stats khổng lồ bão hòa không Infinity', () => {
    const def: TwinDef = {
      version: 1,
      scene: { model: 'twin/models/motor.glb' },
      nodes: [
        { id: 'A', modelNode: 'M01_Body', equipment: 'M01' },
        { id: 'B', modelNode: 'M01_Body', equipment: 'M01' },
        { id: 'C', modelNode: 'M01_Body', equipment: 'M01' },
      ],
    };
    const budget = estimateTwinSceneBudget(
      def,
      new Map([['main', fakeStats({ drawnTriangles: 100, drawnPrimitives: 10, accessorBytes: 1000 })]]),
    );
    // 100 + 2 clone × 12 = 124; primitive 10 + 2×1 = 12; accessor 1000 + 2×100 = 1200.
    expect(budget.drawnTriangles).toBe(124);
    expect(budget.primitives).toBe(12);
    expect(budget.accessorBytes).toBe(1200);
    expect(saturatingAdd(Infinity, 1)).toBe(Number.MAX_SAFE_INTEGER);
    expect(saturatingMul(1e308, 1e308)).toBe(Number.MAX_SAFE_INTEGER);
    expect(saturatingAdd(Number.NaN, 5)).toBe(5);
    const huge = estimateTwinSceneBudget(
      def,
      new Map([['main', fakeStats({ bytes: 1e308, drawnTriangles: 1e308 })]]),
    );
    expect(Number.isFinite(huge.bytes)).toBe(true);
    expect(huge.exceeded.length).toBeGreaterThan(0);
  });
  it('GLB thật: accessorBytes + nodeStats từ validator', () => {
    const glb = validateGlb(triangleGlb(), 'motor.glb');
    expect(glb.ok).toBe(true);
    // POSITION 3×12=36 + indices 3×2=6 -> 42.
    expect(glb.stats?.accessorBytes).toBe(42);
    expect(glb.stats?.nodeStats?.['M01_Body']).toEqual({
      triangles: 1,
      drawnVertices: 0,
      primitives: 1,
      accessorBytes: 42,
    });
    expect(glb.stats?.drawnPrimitives).toBe(1);
  });
});

describe('evaluateTwinBehaviors tính tay + tất định + cô lập', () => {
  const behaviors = parseTwinDef(
    [
      'version: 1',
      'scene: { model: twin/models/motor.glb }',
      'nodes: [{ id: M01, equipment: M01 }, { id: V01, equipment: XV01 }]',
      'behaviors:',
      '  - { id: spin, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }',
      '  - { id: valve, kind: valve, node: V01, axis: z, tag: OPEN_PCT, inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 }',
      '  - { id: tank, kind: tankLevel, node: V01, tag: LEVEL, inputMin: 0, inputMax: 10, minScaleY: 0.1, maxScaleY: 1 }',
      '  - { id: blink, kind: alarmBlink, node: M01, alarmId: ALM_M01, periodMs: 1000, dutyPercent: 50 }',
      '',
    ].join('\n'),
  ).def?.behaviors ?? [];

  it('rotate 90°/s: 1s=90, 5s=450->90; valve 25%=22.5 clamp; tank 5/10=0.55; blink pha', () => {
    const at = (simTimeMs: number, open: number, level: number) =>
      evaluateTwinBehaviors(behaviors, {
        simTimeMs,
        tagValues: new Map<string, number>([['OPEN_PCT', open], ['LEVEL', level]]),
        alarmActive: new Set(['ALM_M01']),
      });
    expect(at(1000, 25, 5).transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(at(5000, 25, 5).transforms.get('M01')?.rotationDeg?.y).toBe(90);
    expect(at(1000, 25, 5).transforms.get('V01')?.rotationDeg?.z).toBe(22.5);
    expect(at(1000, 150, 5).transforms.get('V01')?.rotationDeg?.z).toBe(90);
    expect(at(1000, -10, 5).transforms.get('V01')?.rotationDeg?.z).toBe(0);
    expect(at(1000, 25, 5).transforms.get('V01')?.scaleY).toBeCloseTo(0.55, 12);
    expect(at(250, 25, 5).transforms.get('M01')?.blinkOn).toBe(true);
    expect(at(750, 25, 5).transforms.get('M01')?.blinkOn).toBe(false);
    expect(at(1250, 25, 5).transforms.get('M01')?.blinkColor).toBe('#d64541');
    expect(normalizeTwinAngleDeg(180)).toBe(-180);
    expect(normalizeTwinAngleDeg(-270)).toBe(90);
  });
  it('cùng input + simTime -> cùng kết quả (lặp 3 lần bằng nhau)', () => {
    const input = {
      simTimeMs: 1234,
      tagValues: new Map<string, number>([['OPEN_PCT', 33], ['LEVEL', 7]]),
      alarmActive: new Set(['ALM_M01']),
    };
    const runs = [0, 1, 2].map(() => evaluateTwinBehaviors(behaviors, input));
    expect(runs[1]?.results).toEqual(runs[0]?.results);
    expect(runs[2]?.results).toEqual(runs[0]?.results);
  });
  it('tag NaN/thiếu/sai loại/tốc độ vượt trần cô lập TWN-W004, behavior khác vẫn chạy', () => {
    const mixed = evaluateTwinBehaviors(behaviors, {
      simTimeMs: 1000,
      tagValues: new Map<string, number | string>([['OPEN_PCT', Number.NaN], ['LEVEL', 5]]),
      alarmActive: new Set(),
    });
    expect(codes(mixed.diagnostics)).toEqual(['TWN-W004']);
    expect(mixed.transforms.get('V01')?.rotationDeg).toBeUndefined();
    expect(mixed.transforms.get('V01')?.scaleY).toBeCloseTo(0.55, 12);
    expect(mixed.transforms.get('M01')?.rotationDeg?.y).toBe(90);
    const speedTag = evaluateTwinBehaviors(
      [{ id: 's', kind: 'rotate', node: 'M01', axis: 'y', tag: 'M01_SPEED' }],
      { simTimeMs: 1000, tagValues: new Map([['M01_SPEED', 9999]]), alarmActive: new Set() },
    );
    expect(codes(speedTag.diagnostics)).toEqual(['TWN-W004']);
    expect(speedTag.transforms.size).toBe(0);
    const badTime = evaluateTwinBehaviors(behaviors, {
      simTimeMs: Number.NaN,
      tagValues: new Map(),
      alarmActive: new Set(),
    });
    expect(codes(badTime.diagnostics)).toEqual(['TWN-W004']);
    expect(badTime.transforms.size).toBe(0);
    const wrongType = evaluateTwinBehaviors(
      [{ id: 'b', kind: 'alarmBlink', node: 'M01', tag: 'RUN_FB', periodMs: 1000 }],
      { simTimeMs: 0, tagValues: new Map([['RUN_FB', 1]]), alarmActive: new Set() },
    );
    expect(codes(wrongType.diagnostics)).toEqual(['TWN-W004']);
  });
});

describe('binding behavior + mapping lõi', () => {
  it('behavior tag sai loại/đơn vị/alarm vắng -> TWN-E008; modelNode đúng instance', () => {
    const def = parseTwinDef(MULTI_YAML).def as TwinDef;
    const stats = validateGlb(triangleGlb(), 'motor.glb').stats;
    const statsMap = new Map([
      ['lineA', stats],
      ['lineB', stats],
    ]);
    expect(resolveTwinBindings(def, catalog, statsMap)).toEqual([]);
    const bad: TwinDef = {
      ...def,
      behaviors: [
        { id: 'x', kind: 'valve', node: 'M01', axis: 'z', tag: 'RUN_FB', inputMin: 0, inputMax: 1, minDeg: 0, maxDeg: 1 },
        { id: 'y', kind: 'tankLevel', node: 'M01', tag: 'PRESS', unit: 'mbar', inputMin: 0, inputMax: 1, minScaleY: 0.1, maxScaleY: 1 },
        { id: 'z', kind: 'alarmBlink', node: 'M01', alarmId: 'NOPE', periodMs: 1000 },
      ],
    };
    const diags = resolveTwinBindings(bad, catalog, statsMap);
    expect(codes(diags).filter((c) => c === 'TWN-E008')).toHaveLength(3);
  });
  it('gợi ý exact/prefix/token xếp tất định, không tự gán', () => {
    const suggestions = suggestTwinMappings(
      { id: 'M01', modelNode: 'M01_Body' },
      catalog,
    );
    expect(suggestions[0]).toEqual({ kind: 'equipment', target: 'M01', score: 100, reason: 'exact' });
    expect(suggestions.some((s) => s.target === 'M01_SPEED' && s.score === 80)).toBe(true);
    expect(suggestTwinMappings({ id: 'M01', modelNode: 'M01_Body' }, catalog)).toEqual(suggestions);
    const valve = suggestTwinMappings({ id: 'XV01', label: 'Van XV01' }, catalog);
    expect(valve[0]?.target).toBe('XV01');
  });
  it('validate gán: đơn vị/loại sai chặn TWN-E005; áp YAML giữ comment + xóa null', () => {
    const def = parseTwinDef(MULTI_YAML).def as TwinDef;
    const stats = validateGlb(triangleGlb(), 'motor.glb').stats;
    const statsMap = new Map([
      ['lineA', stats],
      ['lineB', stats],
    ]);
    const badUnit = validateTwinMappingAssignment(
      def,
      'M01',
      { tag: 'PRESS', unit: 'mbar' },
      catalog,
      statsMap,
    );
    expect(codes(badUnit.diagnostics)).toContain('TWN-E005');
    const badRule = validateTwinMappingAssignment(
      def,
      'M01',
      { tag: 'RUN_FB', stateRule: { op: 'gt', value: 1 } },
      catalog,
      statsMap,
    );
    expect(codes(badRule.diagnostics)).toContain('TWN-E005');
    const good = validateTwinMappingAssignment(
      def,
      'M02',
      { tag: 'OPEN_PCT', unit: '%' },
      catalog,
      statsMap,
    );
    expect(good.diagnostics).toEqual([]);
    expect(good.draftNode?.tag).toBe('OPEN_PCT');
    const applied = applyTwinMappingYaml(MULTI_YAML, 'M02', {
      tag: 'OPEN_PCT',
      unit: '%',
      equipment: null,
    });
    expect(applied.diagnostics).toEqual([]);
    expect(applied.yaml).toContain('# comment giữ khi mapping ghi');
    const reparsed = parseTwinDef(applied.yaml ?? '');
    expect(reparsed.diagnostics).toEqual([]);
    expect(reparsed.def?.nodes.find((n) => n.id === 'M02')?.tag).toBe('OPEN_PCT');
    expect(reparsed.def?.nodes.find((n) => n.id === 'M02')?.equipment).toBeUndefined();
    expect(codes(applyTwinMappingYaml(MULTI_YAML, 'GHOST', { tag: 'RUN_FB' }).diagnostics)).toContain('TWN-E005');
  });
  it('preview không xanh giả: instance ghost/mơ hồ nhiều instance TWN-E007, unit sai định dạng TWN-E005', () => {
    // Gate độc lập P6.6.2 probe: cả ba ca từng trả diagnostics []
    // (stats instance undefined bỏ qua binding, unit chỉ schema bắt
    // lúc ghi). Đường ghi đã chặn — preview phải chặn cùng mã.
    const def = parseTwinDef(MULTI_YAML).def as TwinDef;
    const stats = validateGlb(triangleGlb(), 'motor.glb').stats;
    const statsMap = new Map([
      ['lineA', stats],
      ['lineB', stats],
    ]);
    const ghost = validateTwinMappingAssignment(
      def,
      'M01',
      { modelInstance: 'ghost' },
      catalog,
      statsMap,
    );
    expect(codes(ghost.diagnostics)).toContain('TWN-E007');
    expect(ghost.diagnostics[0]?.message).toContain('ghost');
    const ambiguous = validateTwinMappingAssignment(
      def,
      'M01',
      { modelInstance: null },
      catalog,
      statsMap,
    );
    expect(codes(ambiguous.diagnostics)).toContain('TWN-E007');
    // Xóa cả modelNode thì không mơ hồ nữa (node procedural).
    const procedural = validateTwinMappingAssignment(
      def,
      'M01',
      { modelInstance: null, modelNode: null },
      catalog,
      statsMap,
    );
    expect(procedural.diagnostics).toEqual([]);
    const badUnitFormat = validateTwinMappingAssignment(
      def,
      'M01',
      { tag: 'PRESS', unit: '!!!<script>' },
      catalog,
      statsMap,
    );
    expect(codes(badUnitFormat.diagnostics)).toContain('TWN-E005');
    expect(
      badUnitFormat.diagnostics.some((d) => d.message.includes('sai định dạng')),
    ).toBe(true);
    // Instance tồn tại + unit đúng định dạng vẫn xanh (không chặn thừa).
    const good = validateTwinMappingAssignment(
      def,
      'M01',
      { modelInstance: 'lineB', tag: 'PRESS', unit: 'bar' },
      catalog,
      statsMap,
    );
    expect(good.diagnostics).toEqual([]);
  });
});

describe('lọc internal instance/behavior', () => {
  const yaml = [
    'version: 1',
    'scene:',
    '  models:',
    '    - { id: pub, model: twin/models/motor.glb }',
    '    - { id: secretLine, model: twin/models/secret.glb, internal: true }',
    'nodes:',
    '  - { id: M01, modelInstance: pub, modelNode: M01_Body, equipment: M01, tag: RUN_FB }',
    '  - { id: SEC, modelInstance: secretLine, modelNode: M01_Body, equipment: M01, tag: PRESS, internalNote: "bí mật" }',
    'behaviors:',
    '  - { id: spinPub, kind: rotate, node: M01, axis: y, speedDegPerSec: 10 }',
    '  - { id: spinSec, kind: rotate, node: SEC, axis: y, tag: PRESS }',
    '  - { id: blinkSec, kind: alarmBlink, node: M01, alarmId: ALM_M01, periodMs: 1000, internal: true }',
    '',
  ].join('\n');
  it('trainee/witness không thấy instance/node/behavior internal; instructor thấy', () => {
    const def = parseTwinDef(yaml).def as TwinDef;
    for (const role of ['trainee', 'witness'] as const) {
      expect(twinNodesForRole(def, role).map((n) => n.id)).toEqual(['M01']);
      expect(twinBehaviorsForRole(def, role).map((b) => b.id)).toEqual(['spinPub']);
      const scene = resolveTwinScene(def, role);
      expect(scene.models.map((m) => m.id)).toEqual(['pub']);
      expect(JSON.stringify(scene)).not.toContain('secret');
      const diags = resolveTwinBindings(
        { ...def, nodes: def.nodes.map((n) => (n.id === 'SEC' ? { ...n, equipment: 'NOPE' } : n)) },
        catalog,
        undefined,
      );
      const filtered = filterTwinDiagnosticsForRole(diags, def, role);
      expect(JSON.stringify(filtered)).not.toContain('SEC');
      expect(JSON.stringify(filtered)).not.toContain('secretLine');
    }
    expect(twinNodesForRole(def, 'instructor').map((n) => n.id)).toEqual(['M01', 'SEC']);
    expect(twinBehaviorsForRole(def, 'instructor')).toHaveLength(3);
    expect(resolveTwinScene(def, 'instructor').models).toHaveLength(2);
  });
});

describe('validatePackTwinContent nhiều model/behavior', () => {
  it('hai instance cùng GLB + behavior hợp lệ qua; xung đột/pin lệch chặn', () => {
    const glb = triangleGlb();
    const good = validatePackTwinContent([
      {
        path: 'twin/scene.yaml',
        data: [
          'version: 1',
          'scene: { models: [{ id: a, model: models/motor.glb }, { id: b, model: models/motor.glb, transform: { position: [3, 0, 0] } }] }',
          'nodes: [{ id: M01, modelInstance: a, modelNode: M01_Body, equipment: M01 }, { id: M02, modelInstance: b, modelNode: M01_Body, equipment: M02 }]',
          'behaviors: [{ id: spin, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }]',
          '',
        ].join('\n'),
      },
      { path: 'models/motor.glb', data: glb },
    ]);
    expect(good).toEqual([]);
    const conflict = validatePackTwinContent([
      {
        path: 'twin/scene.yaml',
        data: 'version: 1\nscene: { model: models/motor.glb }\nnodes: [{ id: M01, equipment: M01 }]\nbehaviors: [{ id: a, kind: rotate, node: M01, axis: y, speedDegPerSec: 1 }, { id: b, kind: rotate, node: M01, axis: y, speedDegPerSec: 2 }]\n',
      },
      { path: 'models/motor.glb', data: glb },
    ]);
    expect(codes(conflict)).toContain('TWN-E008');
    const pin = validatePackTwinContent([
      {
        path: 'twin/scene.yaml',
        data: `version: 1\nscene: { models: [{ id: a, model: models/motor.glb, sha256: "${'0'.repeat(64)}" }] }\nnodes: [{ id: M01, modelInstance: a, modelNode: M01_Body, equipment: M01 }]\n`,
      },
      { path: 'models/motor.glb', data: glb },
    ]);
    expect(codes(pin)).toContain('TWN-E007');
    const ghostInstanceNode = validatePackTwinContent([
      {
        path: 'twin/scene.yaml',
        data: 'version: 1\nscene: { models: [{ id: a, model: models/motor.glb }, { id: b, model: models/motor.glb }] }\nnodes: [{ id: M01, modelInstance: b, modelNode: Ghost, equipment: M01 }]\n',
      },
      { path: 'models/motor.glb', data: glb },
    ]);
    expect(codes(ghostInstanceNode)).toContain('TWN-E005');
  });
});
