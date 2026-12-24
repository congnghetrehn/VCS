// Test lõi @vcs/twin (P6.6.1 Q1–Q3): GLB validator độc/ngân sách,
// twin.yaml strict, binding/Problems, lọc vai internal, trạng thái/
// instancing/quality/fallback thuần, pack content chặn. GLB fixture
// dựng tay trong test (synthetic), tam giác tính tay: 1 tam giác
// indices 3 -> 1; hộp 24 đỉnh/36 indices -> 12.
import { describe, expect, it } from 'vitest';
import {
  deriveTwinNodeState,
  estimateTwinDrawCalls,
  filterTwinDiagnosticsForRole,
  nextTwinQuality,
  parseTwinDef,
  parseTwinModelRef,
  planTwinInstancing,
  resolveTwinBindings,
  twinFallbackDecision,
  twinNodesForRole,
  validateGlb,
  validatePackTwinContent,
  type TwinCatalog,
} from './index.js';

function pad4(buf: Buffer, fill = 0): Buffer {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, fill)]);
}

/** Dựng GLB từ JSON + BIN (chunk JSON đệm khoảng trắng theo chuẩn). */
function makeGlb(json: unknown, bin: Buffer = Buffer.alloc(0)): Buffer {
  const jsonBuf = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binBuf = pad4(bin);
  const total = 12 + 8 + jsonBuf.length + (binBuf.length > 0 ? 8 + binBuf.length : 0);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.write('JSON', 4, 'latin1');
  const parts = [header, jsonHeader, jsonBuf];
  if (binBuf.length > 0) {
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binBuf.length, 0);
    binHeader.write('BIN\0', 4, 'latin1');
    parts.push(binHeader, binBuf);
  }
  return Buffer.concat(parts);
}

/** GLB 1 tam giác: POSITION 3 đỉnh float (36B) + indices uint16 (6B). */
function triangleGlb(
  extra: Record<string, unknown> = {},
  mutateBin?: (bin: Buffer) => void,
): Buffer {
  const positions = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => positions.writeFloatLE(v, i * 4));
  const indices = Buffer.alloc(6);
  [0, 1, 2].forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const bin = Buffer.concat([positions, indices, Buffer.alloc(2)]);
  mutateBin?.(bin);
  return makeGlb(
    {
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
      ...extra,
    },
    bin,
  );
}

function pngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

describe('validateGlb — quét dữ liệu POSITION/indices', () => {
  it('đỉnh NaN -> TWN-E003', () => {
    const result = validateGlb(
      triangleGlb({}, (bin) => bin.writeFloatLE(Number.NaN, 0)),
      'models/nan.glb',
    );
    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toContain('TWN-E003');
  });
  it('min/max khai lệch dữ liệu thật -> TWN-E003', () => {
    const result = validateGlb(
      triangleGlb({
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [0.5, 1, 0] },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
      }),
      'models/lie.glb',
    );
    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toContain('TWN-E003');
  });
  it('index vượt POSITION count -> TWN-E003', () => {
    const result = validateGlb(
      triangleGlb({}, (bin) => bin.writeUInt16LE(7, 36 + 4)),
      'models/oor.glb',
    );
    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toContain('TWN-E003');
  });
});

describe('validateGlb — hợp lệ + stats tính tay', () => {
  it('1 tam giác: ok, triangles=1, nodeNames đúng', () => {
    const result = validateGlb(triangleGlb(), 'models/tri.glb');
    expect(result.diagnostics).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.stats?.triangles).toBe(1);
    expect(result.stats?.vertices).toBe(3);
    expect(result.stats?.nodeNames).toEqual(['M01_Body']);
    expect(result.stats?.primitives).toBe(1);
  });
  it('data URI PNG 1x1 hợp lệ được phép, pixel đếm 1', () => {
    const png1x1 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const result = validateGlb(
      triangleGlb({
        images: [{ uri: `data:image/png;base64,${png1x1}` }],
        textures: [{ source: 0 }],
      }),
      'models/tex.glb',
    );
    expect(result.ok).toBe(true);
    expect(result.stats?.textures).toBe(1);
    expect(result.stats?.texturePixels).toBe(1);
  });
  it('tên node trùng ghi duplicateNodeNames (binding mới chặn)', () => {
    const glb = triangleGlb({
      nodes: [
        { name: 'Dup', mesh: 0 },
        { name: 'Dup', mesh: 0 },
      ],
      scenes: [{ nodes: [0, 1] }],
    });
    const result = validateGlb(glb, 'models/dup.glb');
    expect(result.ok).toBe(true);
    expect(result.stats?.duplicateNodeNames).toEqual(['Dup']);
  });
});

describe('validateGlb — độc/external/tràn bị chặn có mã', () => {
  it('buffer uri ngoài + image http -> TWN-E002', () => {
    const bufferUri = validateGlb(
      triangleGlb({ buffers: [{ byteLength: 42, uri: 'https://evil.example/x.bin' }] }),
      'a.glb',
    );
    expect(bufferUri.ok).toBe(false);
    expect(codes(bufferUri.diagnostics)).toContain('TWN-E002');
    const imageUri = validateGlb(
      triangleGlb({ images: [{ uri: 'file:///etc/passwd' }], textures: [{ source: 0 }] }),
      'b.glb',
    );
    expect(codes(imageUri.diagnostics)).toContain('TWN-E002');
    const dataSvg = validateGlb(
      triangleGlb({
        images: [{ uri: 'data:image/svg+xml;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' }],
        textures: [{ source: 0 }],
      }),
      'c.glb',
    );
    expect(codes(dataSvg.diagnostics)).toContain('TWN-E002');
  });
  it('data URI quá lớn (trần test nhỏ) -> TWN-E002', () => {
    const png = pngHeader(2, 2).toString('base64');
    const result = validateGlb(
      triangleGlb({ images: [{ uri: `data:image/png;base64,${png}` }], textures: [{ source: 0 }] }),
      'big.glb',
      { maxDataUriImageBytes: 8 },
    );
    expect(codes(result.diagnostics)).toContain('TWN-E002');
  });
  it('accessor count khai lệch tràn bufferView -> TWN-E003', () => {
    const glb = triangleGlb({
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3000, type: 'VEC3' },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
    });
    const result = validateGlb(glb, 'overflow.glb');
    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toContain('TWN-E003');
    expect(result.diagnostics[0]?.message).toContain('accessors[0]');
  });
  it('bufferView tràn BIN + JSON hỏng + length lệch -> TWN-E003', () => {
    const bv = validateGlb(
      triangleGlb({
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: 36 },
          { buffer: 0, byteOffset: 36, byteLength: 6000 },
        ],
      }),
      'bv.glb',
    );
    expect(codes(bv.diagnostics)).toContain('TWN-E003');
    const broken = Buffer.from(triangleGlb());
    broken.write('{not json', 20, 'latin1');
    expect(codes(validateGlb(broken, 'broken.glb').diagnostics)).toContain('TWN-E003');
    const lengthLie = Buffer.from(triangleGlb());
    lengthLie.writeUInt32LE(9999, 8);
    expect(codes(validateGlb(lengthLie, 'len.glb').diagnostics)).toContain('TWN-E003');
    expect(codes(validateGlb(Buffer.from('not glb at all'), 'x.glb').diagnostics)).toContain('TWN-E003');
  });
  it('extension Draco/bắt buộc lạ -> TWN-E003 tường minh', () => {
    const draco = validateGlb(
      triangleGlb({
        extensionsUsed: ['KHR_draco_mesh_compression'],
        extensionsRequired: ['KHR_draco_mesh_compression'],
      }),
      'draco.glb',
    );
    expect(codes(draco.diagnostics)).toContain('TWN-E003');
    expect(draco.diagnostics.some((d) => d.message.includes('Draco') || d.message.includes('draco'))).toBe(true);
    const unknown = validateGlb(
      triangleGlb({ extensionsUsed: ['ACME_magic'], extensionsRequired: ['ACME_magic'] }),
      'unknown.glb',
    );
    expect(codes(unknown.diagnostics)).toContain('TWN-E003');
  });
  it('khóa __proto__ trong JSON -> TWN-E003', () => {
    const glb = makeGlb(
      JSON.parse('{"asset":{"version":"2.0"},"__proto__":{"polluted":true}}') as unknown,
    );
    const result = validateGlb(glb, 'proto.glb');
    expect(codes(result.diagnostics)).toContain('TWN-E003');
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('validateGlb — ngân sách cứng TWN-E004', () => {
  it('tam giác vượt trần (trần test 0) + file vượt trần', () => {
    expect(codes(validateGlb(triangleGlb(), 't.glb', { maxTriangles: 0 }).diagnostics)).toContain('TWN-E004');
    expect(codes(validateGlb(triangleGlb(), 't.glb', { maxBytes: 10 }).diagnostics)).toContain('TWN-E004');
  });
  it('texture dimension 5000 vượt trần 4096 (header PNG thật)', () => {
    const png = pngHeader(5000, 10);
    const bin = Buffer.concat([
      Buffer.alloc(36),
      Buffer.alloc(6),
      Buffer.alloc(2),
      pad4(png),
    ]);
    const positions = Buffer.alloc(36);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => positions.writeFloatLE(v, i * 4));
    positions.copy(bin, 0);
    const glb = makeGlb(
      {
        asset: { version: '2.0' },
        scenes: [{ nodes: [0] }],
        nodes: [{ name: 'N', mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: 36 },
          { buffer: 0, byteOffset: 36, byteLength: 6 },
          { buffer: 0, byteOffset: 44, byteLength: png.length },
        ],
        buffers: [{ byteLength: 44 + png.length }],
        images: [{ bufferView: 2, mimeType: 'image/png' }],
        textures: [{ source: 0 }],
      },
      bin,
    );
    const result = validateGlb(glb, 'tex-big.glb');
    expect(codes(result.diagnostics)).toContain('TWN-E004');
    expect(result.stats?.texturePixels).toBe(50_000);
  });
});

const TWIN_YAML = [
  'kind: twinScene',
  'version: 1',
  'synthetic: true',
  'scene:',
  '  model: twin/models/motor.glb',
  'nodes:',
  '  - id: M01',
  '    modelNode: M01_Body',
  '    equipment: M01',
  '    tag: RUN_FB',
  '  - id: secret',
  '    equipment: M01',
  '    internal: true',
  '    internalNote: "ghi chú nội bộ"',
  '  - id: decor',
  '    decorative: true',
  '',
].join('\n');

describe('parseTwinDef strict', () => {
  it('YAML hợp lệ + node trùng/alias/__proto__/NaN/khóa lạ bị chặn TWN-E001', () => {
    expect(parseTwinDef(TWIN_YAML).def?.nodes).toHaveLength(3);
    const dup = parseTwinDef(TWIN_YAML.replace('id: decor', 'id: M01'));
    expect(codes(dup.diagnostics)).toContain('TWN-E001');
    const alias = parseTwinDef('kind: twinScene\nversion: 1\nscene: &s { model: twin/models/m.glb }\nnodes: [{ id: A1, decorative: true }]\n');
    expect(codes(alias.diagnostics)).toContain('TWN-E001');
    const proto = parseTwinDef('version: 1\n__proto__: { polluted: true }\nscene: { model: twin/models/m.glb }\nnodes: [{ id: A1, decorative: true }]\n');
    expect(codes(proto.diagnostics)).toContain('TWN-E001');
    const nan = parseTwinDef('version: 1\nscene: { model: twin/models/m.glb, camera: { position: [.nan, 0, 0], target: [0, 0, 0] } }\nnodes: [{ id: A1, decorative: true }]\n');
    expect(codes(nan.diagnostics)).toContain('TWN-E001');
    const unknown = parseTwinDef(TWIN_YAML.replace('synthetic: true', 'synthetic: true\nwriteTag: RUN_CMD'));
    expect(codes(unknown.diagnostics)).toContain('TWN-E001');
    const dupKey = parseTwinDef('version: 1\nversion: 1\nscene: { model: twin/models/m.glb }\nnodes: [{ id: A1, decorative: true }]\n');
    expect(codes(dupKey.diagnostics)).toContain('TWN-E001');
  });
});

describe('parseTwinModelRef', () => {
  it('project/pack/packRelative hợp lệ; traversal/tuyệt đối/ngoài twin bị TWN-E006', () => {
    expect(parseTwinModelRef('twin/models/motor.glb', 'project').modelRef).toEqual({
      kind: 'project',
      path: 'twin/models/motor.glb',
    });
    expect(parseTwinModelRef('pack:core-3d/models/motor.glb', 'project').modelRef).toEqual({
      kind: 'pack',
      packId: 'core-3d',
      path: 'models/motor.glb',
    });
    expect(parseTwinModelRef('models/motor.glb', 'pack').modelRef).toEqual({
      kind: 'packRelative',
      path: 'models/motor.glb',
    });
    for (const bad of ['../secret.glb', '/abs/motor.glb', 'models/motor.glb', 'twin/../x.glb', 'twin/models/motor.gltf', 'https://x/y.glb']) {
      expect(codes(parseTwinModelRef(bad, 'project').diagnostics), bad).toContain('TWN-E006');
    }
    expect(codes(parseTwinModelRef('pack:other/models/m.glb', 'pack').diagnostics)).toContain('TWN-E006');
    expect(codes(parseTwinModelRef('../m.glb', 'pack').diagnostics)).toContain('TWN-E006');
  });
});

describe('resolveTwinBindings + lọc vai', () => {
  const catalog: TwinCatalog = {
    tags: [
      { name: 'RUN_FB', kind: 'bool' },
      { name: 'PRESS', kind: 'number', unit: 'bar' },
    ],
    equipment: [{ id: 'M01' }],
    alarms: [{ id: 'ALM_M01', equipment: 'M01' }],
  };
  it('binding đúng không diagnostic; sai đích/đơn vị/modelNode TWN-E005; unbound TWN-W002', () => {
    const def = parseTwinDef(TWIN_YAML).def;
    if (def === undefined) throw new Error('def');
    const glb = validateGlb(triangleGlb(), 'motor.glb');
    expect(resolveTwinBindings(def, catalog, glb.stats)).toEqual([]);

    const badYaml = [
      'version: 1',
      'scene: { model: twin/models/motor.glb }',
      'nodes:',
      '  - { id: A1, equipment: NOPE, tag: MISSING, alarmId: NOALM, modelNode: Ghost }',
      '  - { id: A2, tag: PRESS, unit: mbar }',
      '  - { id: A3 }',
      '',
    ].join('\n');
    const badDef = parseTwinDef(badYaml).def;
    if (badDef === undefined) throw new Error('badDef');
    const diags = resolveTwinBindings(badDef, catalog, glb.stats);
    expect(codes(diags).filter((c) => c === 'TWN-E005').length).toBeGreaterThanOrEqual(5);
    expect(codes(diags)).toContain('TWN-W002');
    expect(diags.some((d) => d.message.includes('mbar') && d.message.includes('bar'))).toBe(true);
  });
  it('trainee/witness DTO không node internal/ghi chú; engineer/instructor có', () => {
    const def = parseTwinDef(TWIN_YAML).def;
    if (def === undefined) throw new Error('def');
    for (const role of ['trainee', 'witness'] as const) {
      const nodes = twinNodesForRole(def, role);
      expect(nodes.map((n) => n.id)).toEqual(['M01', 'decor']);
      expect(JSON.stringify(nodes)).not.toContain('ghi chú nội bộ');
      expect(JSON.stringify(nodes)).not.toContain('secret');
    }
    for (const role of ['engineer', 'instructor'] as const) {
      const nodes = twinNodesForRole(def, role);
      expect(nodes.map((n) => n.id)).toContain('secret');
      expect(JSON.stringify(nodes)).toContain('ghi chú nội bộ');
    }
    const diags = resolveTwinBindings(
      { ...def, nodes: def.nodes.map((n) => (n.id === 'secret' ? { ...n, equipment: 'NOPE' } : n)) },
      catalog,
      undefined,
    );
    expect(filterTwinDiagnosticsForRole(diags, def, 'trainee')).toEqual([]);
    expect(filterTwinDiagnosticsForRole(diags, def, 'engineer').length).toBeGreaterThan(0);
  });
});

describe('deriveTwinNodeState tính tay', () => {
  const node = { id: 'M01', equipment: 'M01', tag: 'RUN_FB' };
  it('alarm fault > warn > bool run/stop > rule > unknown/unbound', () => {
    expect(deriveTwinNodeState(node, { tagValue: true, alarmActive: true })).toBe('fault');
    expect(deriveTwinNodeState(node, { tagValue: true, alarmClearedUnack: true })).toBe('warn');
    expect(deriveTwinNodeState(node, { tagValue: true })).toBe('run');
    expect(deriveTwinNodeState(node, { tagValue: false })).toBe('stop');
    expect(deriveTwinNodeState(node, {})).toBe('unknown');
    const ruled = { ...node, stateRule: { op: 'gt' as const, value: 10 } };
    expect(deriveTwinNodeState(ruled, { tagValue: 11 })).toBe('run');
    expect(deriveTwinNodeState(ruled, { tagValue: 10 })).toBe('stop');
    expect(deriveTwinNodeState(node, { tagValue: 42 })).toBe('unknown');
    expect(deriveTwinNodeState({ id: 'decor', decorative: true }, {})).toBe('unbound');
  });
});

describe('instancing/quality/fallback thuần', () => {
  it('node lặp cùng modelNode gộp instanced; draw call ước lượng', () => {
    const nodes = [
      { id: 'M01', modelNode: 'Motor' },
      { id: 'M02', modelNode: 'Motor' },
      { id: 'M03', modelNode: 'Motor' },
      { id: 'V01', modelNode: 'Valve' },
      { id: 'decor' },
    ];
    const plan = planTwinInstancing(nodes);
    expect(plan.find((g) => g.key === 'Motor')).toEqual({
      key: 'Motor',
      nodeIds: ['M01', 'M02', 'M03'],
      instanced: true,
    });
    expect(plan.find((g) => g.key === 'Valve')?.instanced).toBe(false);
    // primitive nền 10 + procedural 1 + instanced thừa 2 = 13
    expect(estimateTwinDrawCalls(10, nodes)).toBe(13);
  });
  it('quality hysteresis 20/50 FPS; fallback quyết định', () => {
    expect(nextTwinQuality('high', [15, 18])).toBe('medium');
    expect(nextTwinQuality('medium', [10])).toBe('low');
    expect(nextTwinQuality('low', [60, 55])).toBe('medium');
    expect(nextTwinQuality('medium', [30, 40])).toBe('medium');
    expect(nextTwinQuality('high', [])).toBe('high');
    expect(twinFallbackDecision({ webglAvailable: false })).toEqual({
      fallback: true,
      reason: 'no-webgl',
    });
    expect(twinFallbackDecision({ webglAvailable: true, contextLost: true }).reason).toBe('context-lost');
    expect(twinFallbackDecision({ webglAvailable: true })).toEqual({ fallback: false });
  });
});

describe('validatePackTwinContent', () => {
  it('pack twin hợp lệ qua; GLB độc/ref thiếu/modelNode vắng chặn', () => {
    const good = validatePackTwinContent([
      { path: 'twin/scene.yaml', data: 'version: 1\nscene: { model: models/motor.glb }\nnodes: [{ id: M01, modelNode: M01_Body, equipment: M01 }]\n' },
      { path: 'models/motor.glb', data: triangleGlb() },
    ]);
    expect(good).toEqual([]);
    const toxic = validatePackTwinContent([
      { path: 'models/evil.glb', data: triangleGlb({ buffers: [{ byteLength: 42, uri: 'https://evil/x.bin' }] }) },
    ]);
    expect(codes(toxic)).toContain('TWN-E002');
    const missing = validatePackTwinContent([
      { path: 'twin/scene.yaml', data: 'version: 1\nscene: { model: models/ghost.glb }\nnodes: [{ id: M01, decorative: true }]\n' },
    ]);
    expect(codes(missing)).toContain('TWN-E006');
    const ghostNode = validatePackTwinContent([
      { path: 'twin/scene.yaml', data: 'version: 1\nscene: { model: models/motor.glb }\nnodes: [{ id: M01, modelNode: Ghost, equipment: M01 }]\n' },
      { path: 'models/motor.glb', data: triangleGlb() },
    ]);
    expect(codes(ghostNode)).toContain('TWN-E005');
  });
});
