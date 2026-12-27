// Test API 3D twin read-only (P6.6.1 Q2/Q3, docs/plans/P6.6.1.md
// mục 6): vắng twin.yaml hợp lệ mọi vai xem, trainee/witness DTO
// không node/ghi chú internal, ghi chỉ engineer etag atomic +
// validate-trước-ghi + audit, model bytes đã validate + etag/304,
// pack GLB độc bị chặn khi cài qua packs API, không route ghi tag.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSha256Sums, writePackZip, type PackFileInput } from '@vcs/packs';
import { AuthLite, generateRoleToken } from './auth.js';
import { PacksService } from './packs-service.js';
import { TwinService } from './twin-service.js';
import { registerPacksRoutes } from './routes/v1/packs.js';
import { registerTwinRoutes } from './routes/v1/twin.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type Role = 'engineer' | 'witness' | 'instructor' | 'trainee';
interface Harness {
  projectDir: string;
  fastify: FastifyInstance;
  tokens: Record<Role, string>;
  audit: string[];
  twin: TwinService;
}

function pad4(buf: Buffer, fill = 0): Buffer {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, fill)]);
}

/** GLB synthetic 1 tam giác, node M01_Body (cùng fixture lõi twin). */
function triangleGlb(extra: Record<string, unknown> = {}): Buffer {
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
        ...extra,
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
  '    internalNote: "ghi chú nội bộ không cho trainee"',
  '',
].join('\n');

function setup(withFixture = true): Harness {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-twin-api-'));
  dirs.push(ws);
  const projectDir = join(ws, 'proj1');
  const librariesDir = join(ws, 'libraries');
  mkdirSync(projectDir, { recursive: true });
  if (withFixture) {
    mkdirSync(join(projectDir, 'twin', 'models'), { recursive: true });
    writeFileSync(join(projectDir, 'twin', 'twin.yaml'), TWIN_YAML, 'utf8');
    writeFileSync(join(projectDir, 'twin', 'models', 'motor.glb'), triangleGlb());
  }
  const audit: string[] = [];
  const auditSink = (e: { action: string; entity: string; role: string }): void => {
    audit.push(`${e.action}:${e.entity}:${e.role}`);
  };
  const twin = new TwinService({
    projectDir,
    librariesDir,
    audit: auditSink,
    catalog: () => ({
      tags: [
        { name: 'RUN_FB', kind: 'bool' as const },
        { name: 'OPEN_PCT', kind: 'number' as const, unit: '%' },
        { name: 'PRESS', kind: 'number' as const, unit: 'bar' },
        { name: 'LEVEL', kind: 'number' as const, unit: 'm' },
      ],
      equipment: [
        { id: 'M01', model: 'motor_dol', roles: { runFb: 'RUN_FB' } },
        { id: 'M02' },
      ],
      alarms: [{ id: 'ALM_M01', equipment: 'M01' }],
    }),
  });
  const packsSvc = new PacksService({
    projectDir,
    librariesDir,
    workspaceDir: ws,
    audit: auditSink,
  });
  const roles: Role[] = ['engineer', 'witness', 'instructor', 'trainee'];
  const generated = Object.fromEntries(roles.map((r) => [r, generateRoleToken(r)])) as Record<
    Role,
    ReturnType<typeof generateRoleToken>
  >;
  const fastify = Fastify();
  const auth = new AuthLite({
    bindHost: '127.0.0.1',
    tokenHashes: Object.fromEntries(roles.map((r) => [r, generated[r].hash])),
  });
  registerTwinRoutes(fastify, { twin, auth });
  registerPacksRoutes(fastify, { packs: packsSvc, auth });
  return {
    projectDir,
    fastify,
    audit,
    twin,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Record<Role, string>,
  };
}

function headers(h: Harness, role: Role) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': `${role}1` };
}

describe('P6.6.1 twin API read-only + quyền vai', () => {
  it('vắng twin.yaml: exists=false mọi vai, model 404 TWN-E006 tường minh', async () => {
    const h = setup(false);
    for (const role of ['engineer', 'witness', 'instructor', 'trainee'] as const) {
      const r = await h.fastify.inject({ method: 'GET', url: '/api/v1/twin', headers: headers(h, role) });
      expect(r.statusCode, role).toBe(200);
      const body = r.json<{ exists: boolean; nodes: unknown[]; readOnly: boolean }>();
      expect(body.exists).toBe(false);
      expect(body.nodes).toEqual([]);
      expect(body.readOnly).toBe(true);
    }
    const model = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin/model',
      headers: headers(h, 'trainee'),
    });
    expect(model.statusCode).toBe(404);
    expect(JSON.stringify(model.json())).toContain('TWN-E006');
    await h.fastify.close();
  });

  it('trainee/witness DTO không node internal/ghi chú/yaml; engineer/instructor có; Problems lọc internal', async () => {
    const h = setup();
    for (const role of ['trainee', 'witness'] as const) {
      const r = await h.fastify.inject({ method: 'GET', url: '/api/v1/twin', headers: headers(h, role) });
      expect(r.statusCode, role).toBe(200);
      const text = r.payload;
      expect(text, role).not.toContain('secret');
      expect(text, role).not.toContain('ghi chú nội bộ');
      const body = r.json<{ nodes: Array<{ id: string }>; yaml?: string; synthetic: boolean; model?: { triangles: number } }>();
      expect(body.nodes.map((n) => n.id)).toEqual(['M01']);
      expect(body.yaml).toBeUndefined();
      expect(body.synthetic).toBe(true);
      expect(body.model?.triangles).toBe(1);
    }
    for (const role of ['engineer', 'instructor'] as const) {
      const r = await h.fastify.inject({ method: 'GET', url: '/api/v1/twin', headers: headers(h, role) });
      const body = r.json<{ nodes: Array<{ id: string }>; yaml?: string }>();
      expect(body.nodes.map((n) => n.id)).toContain('secret');
      if (role === 'engineer') expect(body.yaml).toContain('twin/models/motor.glb');
      else expect(body.yaml).toBeUndefined();
    }
    // Problems broadcast mọi vai: diagnostics() không lộ id internal.
    await h.twin.refresh();
    expect(JSON.stringify(h.twin.diagnostics())).not.toContain('secret');
    await h.fastify.close();
  });

  it('model bytes đã validate + etag/304; ghi chỉ engineer, trainee/witness/instructor PUT 403', async () => {
    const h = setup();
    const model = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin/model',
      headers: headers(h, 'trainee'),
    });
    expect(model.statusCode).toBe(200);
    expect(model.headers['content-type']).toContain('model/gltf-binary');
    expect(model.rawPayload.subarray(0, 4).toString('latin1')).toBe('glTF');
    const etag = model.headers['etag'];
    expect(typeof etag).toBe('string');
    const cached = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin/model',
      headers: { ...headers(h, 'trainee'), 'if-none-match': String(etag) },
    });
    expect(cached.statusCode).toBe(304);

    for (const role of ['trainee', 'witness', 'instructor'] as const) {
      const put = await h.fastify.inject({
        method: 'PUT',
        url: '/api/v1/twin',
        headers: headers(h, role),
        payload: { yaml: TWIN_YAML },
      });
      expect(put.statusCode, role).toBe(403);
      const validate = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/twin/validate',
        headers: headers(h, role),
        payload: { yaml: TWIN_YAML },
      });
      expect(validate.statusCode, role).toBe(403);
    }
    await h.fastify.close();
  });

  it('engineer PUT etag atomic + audit; etag cũ concurrent 409; validate-trước-ghi lỗi không ghi một phần', async () => {
    const h = setup();
    const before = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
    });
    const etag = before.json<{ etag: string }>().etag;
    const edited = TWIN_YAML.replace('synthetic: true', 'synthetic: true\nnote: "bản sửa engineer"');
    const put = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
      payload: { yaml: edited, etag },
    });
    expect(put.statusCode).toBe(200);
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(edited);
    expect(h.audit).toContain('twin.write:twin/twin.yaml:engineer');

    // PUT thứ hai cùng etag cũ (concurrent) phải 409, file giữ bản mới.
    const stale = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
      payload: { yaml: TWIN_YAML, etag },
    });
    expect(stale.statusCode).toBe(409);
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(edited);

    // Binding đích không tồn tại: 422 TWN-E005, file không đổi.
    const current = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
    });
    const bad = edited.replace('tag: RUN_FB', 'tag: KHONG_TON_TAI');
    const rejected = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
      payload: { yaml: bad, etag: current.json<{ etag: string }>().etag },
    });
    expect(rejected.statusCode).toBe(422);
    expect(JSON.stringify(rejected.json())).toContain('TWN-E005');
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(edited);
    await h.fastify.close();
  });

  it('không route ghi tag/lệnh từ twin (404 mọi đường bịa)', async () => {
    const h = setup();
    for (const url of ['/api/v1/twin/write', '/api/v1/twin/command', '/api/v1/twin/tags/RUN_CMD']) {
      const r = await h.fastify.inject({
        method: 'POST',
        url,
        headers: headers(h, 'engineer'),
        payload: { value: true },
      });
      expect(r.statusCode, url).toBe(404);
    }
    await h.fastify.close();
  });

  it('pack GLB external ref bị chặn khi cài TWN-E002; pack twin hợp lệ cài được', async () => {
    const h = setup(false);
    const packZip = (glb: Buffer): Buffer => {
      const manifest = [
        'id: acme-twin',
        'version: 1.0.0',
        'title: { vi: "Twin Acme", en: "Acme Twin" }',
        'provides:',
        '  twinBehaviors: ["twin/*.yaml"]',
        '  assets: ["models/*.glb"]',
        'checksums: { algorithm: sha256, file: SHA256SUMS }',
        '',
      ].join('\n');
      const files: PackFileInput[] = [
        { path: 'pack.yaml', data: Buffer.from(manifest) },
        {
          path: 'twin/scene.yaml',
          data: Buffer.from(
            'version: 1\nscene: { model: models/motor.glb }\nnodes: [{ id: M01, modelNode: M01_Body, equipment: M01 }]\n',
          ),
        },
        { path: 'models/motor.glb', data: glb },
      ];
      files.push({ path: 'SHA256SUMS', data: Buffer.from(buildSha256Sums(files)) });
      return writePackZip(files);
    };
    const install = async (zip: Buffer) =>
      h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/install',
        headers: headers(h, 'engineer'),
        payload: { target: 'workspace', zipBase64: zip.toString('base64') },
      });
    const evil = await install(
      packZip(triangleGlb({ buffers: [{ byteLength: 42, uri: 'https://evil.example/x.bin' }] })),
    );
    expect(evil.statusCode).toBe(422);
    expect(JSON.stringify(evil.json())).toContain('TWN-E002');
    const good = await install(packZip(triangleGlb()));
    expect(good.statusCode).toBe(201);
    expect(existsSync(join(h.projectDir, 'twin', 'twin.yaml'))).toBe(false);
    await h.fastify.close();
  });
});

describe('P6.6.1 gate độc lập — validate/cache/symlink/lọc internal', () => {
  it('validate draft không chạm Problems: draft tốt không xóa lỗi thật, draft hỏng không rò internal', async () => {
    const h = setup();
    // Binding hỏng trên đĩa -> Problems có E005 (secret equipment M01
    // hợp lệ trong fixture; sửa tag thành không tồn tại).
    writeFileSync(
      join(h.projectDir, 'twin', 'twin.yaml'),
      TWIN_YAML.replace('tag: RUN_FB', 'tag: KHONG_CO'),
      'utf8',
    );
    await h.twin.refresh();
    expect(h.twin.diagnostics().map((d) => d.code)).toContain('TWN-E005');
    const validDraft = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/twin/validate',
      headers: headers(h, 'engineer'),
      payload: { yaml: TWIN_YAML },
    });
    expect(validDraft.statusCode).toBe(200);
    expect(h.twin.diagnostics().map((d) => d.code)).toContain('TWN-E005');
    const brokenDraft = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/twin/validate',
      headers: headers(h, 'engineer'),
      payload: {
        yaml: 'version: 1\nscene: {model: twin/models/motor.glb}\nnodes:\n  - id: secret\n    internalNote: "bi-mat-draft-chua-dong\n',
      },
    });
    expect(brokenDraft.statusCode).toBe(200);
    const problems = h.twin.diagnostics().map((d) => d.message).join(' | ');
    expect(problems).not.toContain('bi-mat-draft');
    expect(problems).not.toContain('secret');
  });
  it('def hỏng trên đĩa: trainee DTO + Problems không lộ id internal, engineer thấy chi tiết', async () => {
    const h = setup();
    writeFileSync(
      join(h.projectDir, 'twin', 'twin.yaml'),
      [
        'version: 1',
        'scene: {model: twin/models/motor.glb}',
        'nodes:',
        '  - {id: secret, internal: true, internalNote: bi-mat, decorative: true}',
        '  - {id: secret, internal: true, decorative: true}',
        '',
      ].join('\n'),
      'utf8',
    );
    const trainee = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin',
      headers: headers(h, 'trainee'),
    });
    expect(trainee.statusCode).toBe(200);
    expect(trainee.body).not.toContain('secret');
    expect(trainee.body).not.toContain('bi-mat');
    await h.twin.refresh();
    expect(h.twin.diagnostics().map((d) => d.message).join(' | ')).not.toContain('secret');
    const engineer = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
    });
    expect(engineer.body).toContain('secret');
  });
  it('cache model: thay file cùng size + reset mtime vẫn phục vụ byte mới (ino/ctime)', async () => {
    const h = setup();
    const modelPath = join(h.projectDir, 'twin', 'models', 'motor.glb');
    const fixedTime = new Date(1_700_000_000_000);
    utimesSync(modelPath, fixedTime, fixedTime);
    const first = await h.twin.modelBytes('engineer');
    // GLB cùng độ dài, đỉnh x=2 thay 1 (min/max khớp), mtime reset y hệt.
    const positions = Buffer.alloc(36);
    [0, 0, 0, 2, 0, 0, 0, 1, 0].forEach((v, i) => positions.writeFloatLE(v, i * 4));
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
            { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [2, 1, 0] },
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
    const replacement = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, bin]);
    expect(replacement.length).toBe(first.bytes.length);
    writeFileSync(modelPath, replacement);
    utimesSync(modelPath, fixedTime, fixedTime);
    const second = await h.twin.modelBytes('engineer');
    expect(second.etag).not.toBe(first.etag);
    expect(second.bytes.equals(replacement)).toBe(true);
  });
  it('twin/ symlink trỏ trong dự án vẫn bị chặn đọc/ghi qua symlink', async () => {
    const h = setup(false);
    mkdirSync(join(h.projectDir, 'elsewhere', 'models'), { recursive: true });
    writeFileSync(join(h.projectDir, 'elsewhere', 'models', 'motor.glb'), triangleGlb());
    symlinkSync(join(h.projectDir, 'elsewhere'), join(h.projectDir, 'twin'), 'junction');
    const dto = await h.twin.readScene('engineer');
    expect(dto.scene).toBeUndefined();
    expect(dto.diagnostics.map((d) => d.code)).toContain('TWN-E006');
    await expect(
      h.twin.writeScene(TWIN_YAML, undefined, {
        actor: 'eng1',
        role: 'engineer',
      } as Parameters<TwinService['writeScene']>[2]),
    ).rejects.toThrow(/TWN-E006/);
    expect(existsSync(join(h.projectDir, 'elsewhere', 'twin.yaml'))).toBe(false);
    expect(readFileSync(join(h.projectDir, 'elsewhere', 'models', 'motor.glb')).length).toBeGreaterThan(0);
  });
});

const MULTI_YAML = [
  '# mapping comment phai giu',
  'version: 1',
  'synthetic: true',
  'scene:',
  '  models:',
  '    - { id: lineA, model: twin/models/motor.glb }',
  '    - { id: lineB, model: twin/models/motor.glb, transform: { position: [4, 0, 0] } }',
  '    - { id: secretLine, model: twin/models/motor.glb, internal: true }',
  'nodes:',
  '  - { id: M01, modelInstance: lineA, modelNode: M01_Body, equipment: M01, tag: RUN_FB }',
  '  - { id: M02, modelInstance: lineB, modelNode: M01_Body, equipment: M02 }',
  '  - { id: SEC, modelInstance: secretLine, modelNode: M01_Body, equipment: M01, tag: PRESS, internalNote: "bi mat mapping" }',
  'behaviors:',
  '  - { id: spin, kind: rotate, node: M01, axis: y, speedDegPerSec: 90 }',
  '  - { id: spinSec, kind: rotate, node: SEC, axis: y, speedDegPerSec: 10 }',
  '  - { id: blinkSec, kind: alarmBlink, node: M01, alarmId: ALM_M01, periodMs: 1000, internal: true }',
  '',
].join('\n');

function setupMulti(): Harness {
  const h = setup(true);
  writeFileSync(join(h.projectDir, 'twin', 'twin.yaml'), MULTI_YAML, 'utf8');
  return h;
}

describe('P6.6.2 twin API scene nhieu model + mapping + behaviors', () => {
  it('DTO nhieu instance loc internal node/instance/behavior theo vai; model byte tung instance', async () => {
    const h = setupMulti();
    const trainee = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'trainee'),
    });
    expect(trainee.statusCode).toBe(200);
    const dto = trainee.json<{

      scene: { models: Array<{ id: string; sha256?: string; source?: string }> };
      nodes: Array<{ id: string; modelInstance?: string }>;
      behaviors: Array<{ id: string }>;
      model?: { instances?: number; drawnTriangles?: number };
      modelStats?: Array<{ instanceId: string }>;
    }>();
    expect(dto.scene.models.map((m) => m.id)).toEqual(['lineA', 'lineB']);
    expect(dto.scene.models[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(dto.scene.models[0]?.source).toBe('project');
    expect(dto.nodes.map((n) => n.id)).toEqual(['M01', 'M02']);
    expect(dto.nodes[1]?.modelInstance).toBe('lineB');
    expect(dto.behaviors.map((b) => b.id)).toEqual(['spin']);
    expect(dto.model?.instances).toBe(2);
    expect(dto.modelStats?.map((m) => m.instanceId)).toEqual(['lineA', 'lineB']);
    expect(trainee.body).not.toContain('secretLine');
    expect(trainee.body).not.toContain('bi mat mapping');
    expect(trainee.body).not.toContain('spinSec');

    const instructor = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'instructor'),
    });
    const idto = instructor.json<typeof dto>();
    expect(idto.scene.models.map((m) => m.id)).toEqual(['lineA', 'lineB', 'secretLine']);
    expect(idto.behaviors.map((b) => b.id)).toEqual(['spin', 'spinSec', 'blinkSec']);

    const lineB = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=lineB', headers: headers(h, 'trainee'),
    });
    expect(lineB.statusCode).toBe(200);
    const secret = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=secretLine', headers: headers(h, 'trainee'),
    });
    expect(secret.statusCode).toBe(403);
    expect(secret.body).not.toContain('secretLine');
    const ghost = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=ghost', headers: headers(h, 'engineer'),
    });
    expect(ghost.statusCode).toBe(404);
    expect(ghost.body).toContain('TWN-E007');
  });

  it('mapping catalog quyen vai + goi y khong tu gan; validate don vi; PUT xac nhan/etag/audit', async () => {
    const h = setupMulti();
    const traineeCatalog = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/mapping-catalog', headers: headers(h, 'trainee'),
    });
    expect(traineeCatalog.statusCode).toBe(403);
    const witnessCatalog = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/mapping-catalog', headers: headers(h, 'witness'),
    });
    expect(witnessCatalog.statusCode).toBe(200);
    expect(witnessCatalog.body).not.toContain('SEC');
    const catalog = witnessCatalog.json<{

      etag: string;
      suggestions: Record<string, Array<{ target: string; score: number }>>;
    }>();
    expect(catalog.suggestions['M01']?.[0]).toMatchObject({ target: 'M01', score: 100 });
    // Goi y khong tu gan: file chua doi sau khi doc catalog.
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(MULTI_YAML);

    const badValidate = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/twin/mapping/validate',
      headers: headers(h, 'engineer'),
      payload: { nodeId: 'M02', assignment: { tag: 'PRESS', unit: 'mbar' } },
    });
    expect(badValidate.statusCode).toBe(200);
    expect(badValidate.body).toContain('TWN-E005');
    // Preview không xanh giả (gate P6.6.2): instance ghost, xóa
    // modelInstance khi nhiều instance + còn modelNode, unit sai
    // định dạng — diagnostics phải có mã, không [].
    for (const [assignment, code] of [
      [{ modelInstance: 'ghost' }, 'TWN-E007'],
      [{ modelInstance: null }, 'TWN-E007'],
      [{ tag: 'PRESS', unit: '!!!<script>' }, 'TWN-E005'],
    ] as const) {
      const preview = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/twin/mapping/validate',
        headers: headers(h, 'engineer'),
        payload: { nodeId: 'M02', assignment },
      });
      expect(preview.statusCode).toBe(200);
      const previewDto = preview.json<{ diagnostics: Array<{ code: string }> }>();
      expect(previewDto.diagnostics.map((d) => d.code)).toContain(code);
    }
    // Preview hỏng không ghi file.
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(MULTI_YAML);
    const witnessValidate = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/twin/mapping/validate',
      headers: headers(h, 'witness'),
      payload: { nodeId: 'M02', assignment: { tag: 'OPEN_PCT', unit: '%' } },
    });
    expect(witnessValidate.statusCode).toBe(403);

    const unconfirmed = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin/mapping',
      headers: headers(h, 'engineer'),
      payload: {
        etag: catalog.etag,
        nodeId: 'M02',
        assignment: { tag: 'OPEN_PCT', unit: '%' },
        confirmed: false,
      },
    });
    expect(unconfirmed.statusCode).toBe(422);
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(MULTI_YAML);

    for (const role of ['trainee', 'witness', 'instructor'] as const) {
      const denied = await h.fastify.inject({
        method: 'PUT',
        url: '/api/v1/twin/mapping',
        headers: headers(h, role),
        payload: {
          etag: catalog.etag,
          nodeId: 'M02',
          assignment: { tag: 'OPEN_PCT', unit: '%' },
          confirmed: true,
        },
      });
      expect(denied.statusCode, role).toBe(403);
    }

    const saved = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin/mapping',
      headers: headers(h, 'engineer'),
      payload: {
        etag: catalog.etag,
        nodeId: 'M02',
        assignment: { tag: 'OPEN_PCT', unit: '%' },
        confirmed: true,
      },
    });
    expect(saved.statusCode).toBe(200);
    const savedDto = saved.json<{ nodes: Array<{ id: string; tag?: string }> }>();
    expect(savedDto.nodes.find((n) => n.id === 'M02')?.tag).toBe('OPEN_PCT');
    const onDisk = readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8');
    expect(onDisk).toContain('# mapping comment phai giu');
    expect(onDisk).toContain('OPEN_PCT');
    expect(h.audit.some((a) => a.startsWith('twin.mapping.write:'))).toBe(true);

    const conflict = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin/mapping',
      headers: headers(h, 'engineer'),
      payload: {
        etag: catalog.etag,
        nodeId: 'M02',
        assignment: { tag: 'LEVEL', unit: 'm' },
        confirmed: true,
      },
    });
    expect(conflict.statusCode).toBe(409);
  });

  it('pin sha256 lech -> Problems TWN-E007 + model byte 422; behavior sai loai PUT 422 khong ghi', async () => {
    const h = setup(true);
    const pinned = [
      'version: 1',
      'scene:',
      `  models: [{ id: lineA, model: twin/models/motor.glb, sha256: "${'0'.repeat(64)}" }]`,
      'nodes: [{ id: M01, modelInstance: lineA, modelNode: M01_Body, equipment: M01, tag: RUN_FB }]',
      '',
    ].join('\n');
    writeFileSync(join(h.projectDir, 'twin', 'twin.yaml'), pinned, 'utf8');
    const dtoRes = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'engineer'),
    });
    expect(dtoRes.body).toContain('TWN-E007');
    expect(h.twin.diagnostics().some((d) => d.code === 'TWN-E007')).toBe(true);
    // DTO/modelStats hiện sha256 byte HIỆN HÀNH cạnh pin lệch +
    // source để engineer xác nhận bản mới (gate P6.6.2) — hiển thị
    // tách khỏi byte phục vụ, model byte dưới vẫn 422.
    const currentSha = createHash('sha256')
      .update(readFileSync(join(h.projectDir, 'twin', 'models', 'motor.glb')))
      .digest('hex');
    const pinDto = dtoRes.json<{
      scene: {
        models: Array<{
          sha256?: string;
          pinnedSha256?: string;
          source?: string;
        }>;
      };
      modelStats?: Array<{
        instanceId: string;
        sha256?: string;
        pinnedSha256?: string;
        source?: string;
      }>;
    }>();
    expect(pinDto.scene.models[0]?.sha256).toBe(currentSha);
    expect(pinDto.scene.models[0]?.pinnedSha256).toBe('0'.repeat(64));
    expect(pinDto.scene.models[0]?.source).toBe('project');
    expect(pinDto.modelStats?.[0]?.instanceId).toBe('lineA');
    expect(pinDto.modelStats?.[0]?.sha256).toBe(currentSha);
    expect(pinDto.modelStats?.[0]?.pinnedSha256).toBe('0'.repeat(64));
    expect(pinDto.modelStats?.[0]?.source).toBe('project');
    const model = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=lineA', headers: headers(h, 'engineer'),
    });
    expect(model.statusCode).toBe(422);
    expect(model.body).toContain('TWN-E007');

    const before = readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8');
    const etag = dtoRes.json<{ etag: string }>().etag;
    const badBehavior = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/twin',
      headers: headers(h, 'engineer'),
      payload: {
        etag,
        yaml: [
          'version: 1',
          'scene: { model: twin/models/motor.glb }',
          'nodes: [{ id: M01, modelNode: M01_Body, equipment: M01 }]',
          'behaviors: [{ id: v, kind: valve, node: M01, axis: z, tag: RUN_FB, inputMin: 0, inputMax: 100, minDeg: 0, maxDeg: 90 }]',
          '',
        ].join('\n'),
      },
    });
    expect(badBehavior.statusCode).toBe(422);
    expect(badBehavior.body).toContain('TWN-E008');
    expect(readFileSync(join(h.projectDir, 'twin', 'twin.yaml'), 'utf8')).toBe(before);
    // Khong route ghi tag/behavior bi danh.
    for (const url of ['/api/v1/twin/behavior/write', '/api/v1/twin/mapping/write-tag']) {
      const r = await h.fastify.inject({
        method: 'POST', url, headers: headers(h, 'engineer'), payload: {},
      });
      expect(r.statusCode, url).toBe(404);
    }
  });
});

describe('P6.6.3 twin bookmarks trang thai xem + loc vai', () => {
  const normalBookmark = {
    id: 'overview', name: 'Tong quan',
    camera: { position: [6, 4, 8], target: [0, 1, 0], fov: 45 },
    selectedNodeId: 'M01',
  };
  const internalBookmark = {
    id: 'secret-view', name: 'Noi bo bi mat',
    camera: { position: [1, 1, 1], target: [0, 0, 0] },
    selectedNodeId: 'secret', internal: true,
  };

  it('engineer ghi etag atomic + audit; vai thap loc han internal; etag cu 409', async () => {
    const h = setup();
    const empty = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, 'trainee'),
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json<{ bookmarks: unknown[] }>().bookmarks).toEqual([]);

    const put = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [normalBookmark, internalBookmark] },
    });
    expect(put.statusCode).toBe(200);
    const putBody = put.json<{ etag: string; bookmarks: Array<{ id: string }> }>();
    expect(putBody.etag).toMatch(/^[0-9a-f]{64}$/);
    expect(putBody.bookmarks.map((b) => b.id)).toEqual(['overview', 'secret-view']);
    expect(h.audit).toContain('twin.bookmarks.write:twin/bookmarks.yaml:engineer');
    expect(existsSync(join(h.projectDir, 'twin', 'bookmarks.yaml'))).toBe(true);

    for (const role of ['trainee', 'witness'] as const) {
      const r = await h.fastify.inject({
        method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, role),
      });
      expect(r.statusCode, role).toBe(200);
      expect(r.json<{ bookmarks: Array<{ id: string }> }>().bookmarks.map((b) => b.id)).toEqual(['overview']);
      expect(r.body).not.toContain('secret-view');
      expect(r.body).not.toContain('Noi bo bi mat');
      expect(r.body).not.toContain('"secret"');
    }
    const instructor = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, 'instructor'),
    });
    expect(instructor.json<{ bookmarks: unknown[] }>().bookmarks).toHaveLength(2);

    // Etag cu dung lai -> 409 khong ghi de; thieu etag khi file da co -> 409.
    const stale = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { etag: '0'.repeat(64), bookmarks: [normalBookmark] },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.body).toContain('TWN-E009');
    const noEtag = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [normalBookmark] },
    });
    expect(noEtag.statusCode).toBe(409);
    // Vai thap ghi -> 403.
    for (const role of ['trainee', 'witness', 'instructor'] as const) {
      const r = await h.fastify.inject({
        method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, role),
        payload: { etag: putBody.etag, bookmarks: [] },
      });
      expect(r.statusCode, role).toBe(403);
    }
    // Xoa bang PUT danh sach rong dung etag.
    const cleared = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { etag: putBody.etag, bookmarks: [] },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json<{ bookmarks: unknown[] }>().bookmarks).toEqual([]);
  });

  it('ref ghost/internal khong khai internal -> 422 TWN-E009 khong ghi mot phan', async () => {
    const h = setup();
    const ghost = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [{ ...normalBookmark, selectedNodeId: 'GHOST' }] },
    });
    expect(ghost.statusCode).toBe(422);
    expect(ghost.body).toContain('TWN-E009');
    expect(existsSync(join(h.projectDir, 'twin', 'bookmarks.yaml'))).toBe(false);
    const sneaky = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [{ ...internalBookmark, internal: undefined }] },
    });
    expect(sneaky.statusCode).toBe(422);
    expect(sneaky.body).toContain('internal: true');
    expect(existsSync(join(h.projectDir, 'twin', 'bookmarks.yaml'))).toBe(false);
    // Schema sai (camera NaN qua JSON khong duoc, dung khoa la) -> 400 TWN-E009.
    const badSchema = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [{ ...normalBookmark, command: 'start' }] },
    });
    expect(badSchema.statusCode).toBe(400);
    expect(badSchema.body).toContain('TWN-E009');
  });

  it('file bookmark hong: chan doan loc vai o DTO/Problems, scene van doc duoc', async () => {
    const h = setup();
    writeFileSync(
      join(h.projectDir, 'twin', 'bookmarks.yaml'),
      'version: 1\nbookmarks:\n  - { id: secret-view, name: "Noi bo bi mat", camera: { position: [1,2,3], target: [0,0,0] }, selectedNodeId: GHOST }\n',
      'utf8',
    );
    const engineer = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
    });
    expect(engineer.body).toContain('GHOST');
    expect(engineer.body).toContain('TWN-E009');
    const trainee = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, 'trainee'),
    });
    expect(trainee.body).toContain('TWN-E009');
    expect(trainee.body).not.toContain('GHOST');
    expect(trainee.body).not.toContain('secret-view');
    expect(trainee.body).not.toContain('Noi bo bi mat');
    const scene = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'trainee'),
    });
    expect(scene.statusCode).toBe(200);
    expect(scene.body).toContain('TWN-E009');
    expect(scene.body).not.toContain('GHOST');
    expect(h.twin.diagnostics().some((d) => d.code === 'TWN-E009')).toBe(true);
    expect(JSON.stringify(h.twin.diagnostics())).not.toContain('GHOST');
    // Route ghi bia van 404.
    for (const url of ['/api/v1/twin/bookmarks/write-tag', '/api/v1/twin/selection', '/api/v1/twin/isolate']) {
      const r = await h.fastify.inject({
        method: 'POST', url, headers: headers(h, 'engineer'), payload: {},
      });
      expect(r.statusCode, url).toBe(404);
    }
  });

  it('chua co twin.yaml: ghi bookmark 422; doc vai thap rong', async () => {
    const h = setup(false);
    const put = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/bookmarks', headers: headers(h, 'engineer'),
      payload: { bookmarks: [normalBookmark] },
    });
    expect(put.statusCode).toBe(422);
    expect(put.body).toContain('TWN-E009');
    const get = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/bookmarks', headers: headers(h, 'trainee'),
    });
    expect(get.json<{ bookmarks: unknown[] }>().bookmarks).toEqual([]);
  });
});

describe('P6.6.3 pack core-twin mau + bat/tat + loc internal', () => {
  it('chua bat core-twin -> TWN-E006/model 422; bat -> model pin doc duoc, trainee khong internal; tat -> E006 lai', async () => {
    const h = setup(true);
    writeFileSync(
      join(h.projectDir, 'twin', 'twin.yaml'),
      [
        'kind: twinScene',
        'version: 1',
        'synthetic: true',
        'scene:',
        '  models:',
        '    - id: motorLine',
        '      model: pack:core-twin/twin/models/sample-motor.glb',
        '      sha256: 4f61020af779e7c62a8c19cc05205a710b25de69b522b961b6f80c80ff54c146',
        '    - id: pumpLine',
        '      model: pack:core-twin/twin/models/sample-pump.glb',
        '      sha256: 8549c8c70053965c766224cd1a1f9c1e5841c8b730502842a2d3b99ca93cb9ac',
        '      transform: { position: [4.2, 0, 0] }',
        '  measure: { metersPerUnit: 1, unit: m }',
        'nodes:',
        '  - { id: MOTOR, modelInstance: motorLine, modelNode: Sample_MotorBody, equipment: M01, tag: RUN_FB }',
        '  - { id: PUMP, modelInstance: pumpLine, modelNode: Sample_PumpBody, equipment: M02, tag: RUN_FB }',
        '  - { id: INTERNAL_DEMO, modelInstance: motorLine, modelNode: Sample_InternalSensor, equipment: M01, tag: RUN_FB, internal: true, internalNote: "core-twin internal khong cho trainee" }',
        'behaviors:',
        '  - { id: pump_label, kind: label, node: PUMP, tag: RUN_FB, template: "PUMP {value}" }',
        '  - { id: internal_label, kind: label, node: INTERNAL_DEMO, tag: RUN_FB, template: "INT {value}", internal: true }',
        '',
      ].join('\n'),
      'utf8',
    );

    // Built-in chua bat khong tu kha dung: DTO + model deu E006.
    const before = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'engineer'),
    });
    expect(before.body).toContain('TWN-E006');
    expect(before.body).toContain('core-twin');
    const modelBefore = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=motorLine', headers: headers(h, 'engineer'),
    });
    expect(modelBefore.statusCode).toBe(422);
    expect(modelBefore.body).toContain('TWN-E006');
    const traineePacksBefore = await h.fastify.inject({
      method: 'GET', url: '/api/v1/packs', headers: headers(h, 'trainee'),
    });
    expect(traineePacksBefore.body).not.toContain('core-twin');

    const enable = await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/core-twin/enable',
      headers: headers(h, 'engineer'), payload: {},
    });
    expect(enable.statusCode).toBe(200);
    expect(enable.json<{ status: string }>().status).toBe('enabled');
    expect(h.audit).toContain('packs.enable:core-twin:engineer');

    const engineer = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'engineer'),
    });
    expect(engineer.body).not.toContain('TWN-E006');
    expect(engineer.body).toContain('INTERNAL_DEMO');
    const trainee = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'trainee'),
    });
    expect(trainee.statusCode).toBe(200);
    expect(trainee.body).toContain('MOTOR');
    expect(trainee.body).toContain('PUMP');
    expect(trainee.body).not.toContain('INTERNAL_DEMO');
    expect(trainee.body).not.toContain('internal_label');
    expect(trainee.body).not.toContain('core-twin internal khong cho trainee');
    expect(JSON.stringify(h.twin.diagnostics())).not.toContain('INTERNAL_DEMO');

    for (const instance of ['motorLine', 'pumpLine']) {
      const model = await h.fastify.inject({
        method: 'GET', url: `/api/v1/twin/model?instance=${instance}`,
        headers: headers(h, 'trainee'),
      });
      expect(model.statusCode, instance).toBe(200);
      expect(model.rawPayload.subarray(0, 4).toString('latin1')).toBe('glTF');
    }

    const disable = await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/core-twin/disable',
      headers: headers(h, 'engineer'), payload: {},
    });
    expect(disable.statusCode).toBe(200);
    const modelAfter = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/model?instance=motorLine', headers: headers(h, 'trainee'),
    });
    expect(modelAfter.statusCode).toBe(422);
    expect(modelAfter.body).toContain('TWN-E006');
    await h.fastify.close();
  });
});

describe('P6.6.4 gợi ý behavior draft + ghi confirmed/etag/audit', () => {
  it('catalog có behaviorSuggestions theo vai; trainee 403; witness không thấy node internal', async () => {
    const h = setup();
    const trainee = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/mapping-catalog', headers: headers(h, 'trainee'),
    });
    expect(trainee.statusCode).toBe(403);
    for (const role of ['engineer', 'instructor', 'witness'] as const) {
      const r = await h.fastify.inject({
        method: 'GET', url: '/api/v1/twin/mapping-catalog', headers: headers(h, role),
      });
      expect(r.statusCode, role).toBe(200);
      const body = r.json<{
        behaviorSuggestions: Record<string, Array<{ behavior: Record<string, unknown> }>>;
      }>();
      expect(body.behaviorSuggestions['M01']?.[0]?.behavior, role).toMatchObject({
        kind: 'rotate', node: 'M01', speedDegPerSec: 540, enableTag: 'RUN_FB',
      });
      if (role === 'witness') {
        expect(body.behaviorSuggestions['secret']).toBeUndefined();
        expect(r.payload).not.toContain('secret');
      }
    }
    await h.fastify.close();
  });

  it('ghi behavior: chưa confirmed 422, etag lệch 409, vai thấp 403, confirmed ghi + audit + parse lại', async () => {
    const h = setup();
    const scene = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin', headers: headers(h, 'engineer'),
    });
    const etag = scene.json<{ etag: string }>().etag;
    const behavior = {
      id: 'm01_rotate', kind: 'rotate', node: 'M01', axis: 'z',
      speedDegPerSec: 540, enableTag: 'RUN_FB',
    };
    for (const role of ['trainee', 'witness', 'instructor'] as const) {
      const r = await h.fastify.inject({
        method: 'PUT', url: '/api/v1/twin/behavior', headers: headers(h, role),
        payload: { etag, behavior, confirmed: true },
      });
      expect(r.statusCode, role).toBe(403);
    }
    const unconfirmed = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/behavior', headers: headers(h, 'engineer'),
      payload: { etag, behavior, confirmed: false },
    });
    expect(unconfirmed.statusCode).toBe(422);
    expect(unconfirmed.payload).toContain('TWN-E008');
    const stale = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/behavior', headers: headers(h, 'engineer'),
      payload: { etag: '0'.repeat(64), behavior, confirmed: true },
    });
    expect(stale.statusCode).toBe(409);
    const ok = await h.fastify.inject({
      method: 'PUT', url: '/api/v1/twin/behavior', headers: headers(h, 'engineer'),
      payload: { etag, behavior, confirmed: true },
    });
    expect(ok.statusCode, ok.payload).toBe(200);
    const body = ok.json<{
      behaviors: Array<Record<string, unknown>>;
      yaml?: string;
    }>();
    expect(body.behaviors).toContainEqual(
      expect.objectContaining({ id: 'm01_rotate', enableTag: 'RUN_FB' }),
    );
    expect(body.yaml).toContain('enableTag: RUN_FB');
    expect(h.audit).toContain('twin.behavior.write:twin/twin.yaml:engineer');
    // Ghi rồi gợi ý cho M01 biến mất (đã có rotate z — không xung đột).
    const catalog = await h.fastify.inject({
      method: 'GET', url: '/api/v1/twin/mapping-catalog', headers: headers(h, 'engineer'),
    });
    expect(
      catalog.json<{ behaviorSuggestions: Record<string, unknown> }>()
        .behaviorSuggestions['M01'],
    ).toBeUndefined();
    await h.fastify.close();
  });
});
