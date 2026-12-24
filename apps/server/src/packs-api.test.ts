// Test API Library Manager (P6.5.1 Q2/Q3=A, docs/plans/P6.5.1.md
// mục 3/6): ma trận vai engineer/witness/instructor/trainee (trainee
// chỉ pack đã bật, pack chưa bật 404 như không tồn tại), cài zip/thư
// mục + idempotent + chống ghi đè, bật/tắt/gỡ lock + audit, nâng cấp
// preview→áp hash lệch chặn, tạo pack loại secret, requires thiếu
// PCK-E009, lock sửa tay hash lệch/corrupt, SVG độc qua sanitizer
// thật @vcs/hmi.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSha256Sums, loadPackZipBuffer, writePackZip, type PackFileInput } from '@vcs/packs';
import { AuthLite, generateRoleToken } from './auth.js';
import { PacksService } from './packs-service.js';
import { registerPacksRoutes } from './routes/v1/packs.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type Role = 'engineer' | 'witness' | 'instructor' | 'trainee';
interface Harness {
  ws: string;
  projectDir: string;
  librariesDir: string;
  fastify: FastifyInstance;
  tokens: Record<Role, string>;
  audit: string[];
}

function setup(): Harness {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-packs-api-'));
  dirs.push(ws);
  const projectDir = join(ws, 'proj1');
  const librariesDir = join(ws, 'libraries');
  mkdirSync(join(projectDir, 'scenarios'), { recursive: true });
  writeFileSync(
    join(projectDir, 'scenarios', 'local.yaml'),
    'id: local_scenario\nuses: plant-pack\ntemplate: plant_motor_start\n',
  );
  writeFileSync(join(projectDir, 'notes.md'), '# Ghi chú dự án\n');
  const audit: string[] = [];
  const svc = new PacksService({
    projectDir,
    librariesDir,
    workspaceDir: ws,
    audit: (e) => {
      audit.push(`${e.action}:${e.entity}:${e.role}`);
    },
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
  registerPacksRoutes(fastify, { packs: svc, auth });
  return {
    ws,
    projectDir,
    librariesDir,
    fastify,
    audit,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Record<Role, string>,
  };
}

function headers(h: Harness, role: Role) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': `${role}1` };
}

function packZip(
  id: string,
  version: string,
  extra: PackFileInput[] = [],
  requires = '',
): Buffer {
  const manifest = [
    `id: ${id}`,
    `version: ${version}`,
    `title: { vi: "Pack ${id}", en: "Pack ${id}" }`,
    ...(requires !== '' ? [requires] : []),
    'provides:',
    '  scenarioTemplates: ["scenarios/*.yaml"]',
    ...(extra.some((f) => f.path.endsWith('.svg'))
      ? ['  hmiSymbols: ["symbols/*.svg"]']
      : []),
    'checksums: { algorithm: sha256, file: SHA256SUMS }',
    '',
  ].join('\n');
  const files: PackFileInput[] = [
    { path: 'pack.yaml', data: Buffer.from(manifest) },
    {
      path: 'scenarios/plant.yaml',
      data: Buffer.from(`id: plant_motor_start\nversion: ${version}\n`),
    },
    ...extra,
  ];
  files.push({ path: 'SHA256SUMS', data: Buffer.from(buildSha256Sums(files)) });
  return writePackZip(files);
}

async function installZip(h: Harness, zip: Buffer, target = 'workspace') {
  return h.fastify.inject({
    method: 'POST',
    url: '/api/v1/packs/install',
    headers: headers(h, 'engineer'),
    payload: { target, zipBase64: zip.toString('base64') },
  });
}

describe('P6.5.1 packs API quyền + registry', () => {
  it('list: engineer/witness/instructor đủ 7 built-in; trainee rỗng restricted; token sai 401', async () => {
    const h = setup();
    for (const role of ['engineer', 'witness', 'instructor'] as const) {
      const r = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs', headers: headers(h, role) });
      expect(r.statusCode, role).toBe(200);
      const body = r.json<{ packs: { id: string; status: string }[]; restricted: boolean }>();
      expect(body.restricted).toBe(false);
      expect(body.packs).toHaveLength(7);
      expect(body.packs.every((p) => p.status === 'available')).toBe(true);
    }
    const trainee = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs', headers: headers(h, 'trainee') });
    expect(trainee.json()).toEqual({ packs: [], diagnostics: [], restricted: true });
    // Loopback không token = engineer ngầm (auth thiết kế); token sai 401.
    const badToken = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/packs',
      headers: { authorization: 'Bearer trainee.token-sai' },
    });
    expect(badToken.statusCode).toBe(401);
    await h.fastify.close();
  });

  it('bật core-hmi: lock ghi + trainee chỉ thấy pack đã bật rút gọn; chưa bật/không tồn tại cùng 404', async () => {
    const h = setup();
    const enable = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/core-hmi/enable',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    expect(enable.statusCode).toBe(200);
    expect(enable.json<{ status: string }>().status).toBe('enabled');
    const lock = readFileSync(join(h.projectDir, 'packs.lock.yaml'), 'utf8');
    expect(lock).toContain('id: core-hmi');
    expect(lock).toContain('source: builtin');
    expect(h.audit).toContain('packs.enable:core-hmi:engineer');

    const traineeList = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs', headers: headers(h, 'trainee') });
    const packs = traineeList.json<{ packs: { id: string; manifestHash: string; fileCount: number }[] }>().packs;
    expect(packs.map((p) => p.id)).toEqual(['core-hmi']);
    expect(packs[0]?.manifestHash).toBe('');
    expect(packs[0]?.fileCount).toBe(0);

    const detail = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs/core-hmi', headers: headers(h, 'trainee') });
    expect(detail.statusCode).toBe(200);
    expect(detail.json<{ files: unknown[] }>().files).toEqual([]);
    for (const id of ['core-reports', 'khong-co-pack-nay']) {
      const r = await h.fastify.inject({ method: 'GET', url: `/api/v1/packs/${id}`, headers: headers(h, 'trainee') });
      expect(r.statusCode, id).toBe(404);
      expect(r.json<{ error: { code: string } }>().error.code).toBe('PCK-E010');
    }
    // Ghi: witness/instructor/trainee 403; content trainee 403, witness 200.
    for (const role of ['witness', 'instructor', 'trainee'] as const) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/core-reports/enable',
        headers: headers(h, role),
        payload: {},
      });
      expect(r.statusCode, role).toBe(403);
    }
    const contentTrainee = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/packs/core-hmi/content?path=symbols%2Fmotor.svg',
      headers: headers(h, 'trainee'),
    });
    expect(contentTrainee.statusCode).toBe(403);
    const contentWitness = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/packs/core-hmi/content?path=symbols%2Fmotor.svg',
      headers: headers(h, 'witness'),
    });
    expect(contentWitness.statusCode).toBe(200);
    expect(contentWitness.json<{ content: string }>().content).toContain('<svg');
    await h.fastify.close();
  });
});

describe('P6.5.1 cài/bật/tắt/gỡ + nâng cấp', () => {
  it('cài zip workspace → bật → tắt → gỡ lock; cài lại idempotent; bản khác cùng version 409', async () => {
    const h = setup();
    const zip = packZip('plant-pack', '1.0.0');
    const installed = await installZip(h, zip);
    expect(installed.statusCode).toBe(201);
    expect(existsSync(join(h.librariesDir, 'plant-pack', '1.0.0', 'pack.yaml'))).toBe(true);
    expect((await installZip(h, zip)).statusCode).toBe(201);
    const modified = packZip('plant-pack', '1.0.0', [
      { path: 'scenarios/extra.yaml', data: Buffer.from('id: extra\n') },
    ]);
    const conflict = await installZip(h, modified);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ error: { code: string } }>().error.code).toBe('PCK-E008');

    for (const [action, status] of [['enable', 'enabled'], ['disable', 'disabled']] as const) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/packs/plant-pack/${action}`,
        headers: headers(h, 'engineer'),
        payload: {},
      });
      expect(r.json<{ status: string }>().status).toBe(status);
    }
    const removed = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/plant-pack/remove',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    expect(removed.json<{ status: string }>().status).toBe('available');
    // Gỡ lock không xóa vật lý workspace.
    expect(existsSync(join(h.librariesDir, 'plant-pack', '1.0.0', 'pack.yaml'))).toBe(true);
    expect(h.audit).toEqual(
      expect.arrayContaining([
        'packs.install:plant-pack:engineer',
        'packs.enable:plant-pack:engineer',
        'packs.disable:plant-pack:engineer',
        'packs.remove:plant-pack:engineer',
      ]),
    );
    await h.fastify.close();
  });

  it('cài từ thư mục tương đối workspace; dir tuyệt đối/.. bị 400', async () => {
    const h = setup();
    const srcDir = join(h.ws, 'incoming', 'dir-pack');
    mkdirSync(join(srcDir, 'scenarios'), { recursive: true });
    const zip = packZip('dir-pack', '2.0.0');
    const loaded = loadPackZipBuffer(zip);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      for (const f of loaded.pack.files) {
        mkdirSync(join(srcDir, f.path, '..'), { recursive: true });
        writeFileSync(join(srcDir, f.path), f.data);
      }
    }
    const ok = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/install',
      headers: headers(h, 'engineer'),
      payload: { target: 'project', dir: 'incoming/dir-pack' },
    });
    expect(ok.statusCode).toBe(201);
    expect(existsSync(join(h.projectDir, 'packs', 'dir-pack', 'pack.yaml'))).toBe(true);
    for (const dir of ['/etc', '../ngoai', 'incoming/../../ngoai']) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/install',
        headers: headers(h, 'engineer'),
        payload: { target: 'workspace', dir },
      });
      expect(r.statusCode, dir).toBe(400);
    }
    await h.fastify.close();
  });

  it('nâng cấp: preview diff+impact → áp hash sai 409 → áp đúng lock 2.0.0, bản cũ giữ', async () => {
    const h = setup();
    await installZip(h, packZip('plant-pack', '1.0.0'));
    await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/plant-pack/enable',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    const v2 = packZip('plant-pack', '2.0.0', [
      { path: 'scenarios/new.yaml', data: Buffer.from('id: plant_new\n') },
    ]);
    const preview = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/plant-pack/upgrade/preview',
      headers: headers(h, 'engineer'),
      payload: { zipBase64: v2.toString('base64') },
    });
    expect(preview.statusCode).toBe(200);
    const body = preview.json<{
      fromVersion: string;
      toVersion: string;
      previewHash: string;
      diff: { added: string[]; manifestChanges: { field: string }[] };
      impact: { file: string; line: number; reference: string }[];
    }>();
    expect(body.fromVersion).toBe('1.0.0');
    expect(body.toVersion).toBe('2.0.0');
    expect(body.diff.added).toContain('scenarios/new.yaml');
    expect(body.diff.manifestChanges.map((c) => c.field)).toContain('version');
    expect(body.impact.some((i) => i.file === 'scenarios/local.yaml' && i.reference === 'plant-pack')).toBe(true);

    const wrong = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/plant-pack/upgrade',
      headers: headers(h, 'engineer'),
      payload: { previewHash: '0'.repeat(64) },
    });
    expect(wrong.statusCode).toBe(409);
    expect(wrong.json<{ error: { code: string } }>().error.code).toBe('PCK-E010');
    // Chưa áp: lock vẫn 1.0.0.
    expect(readFileSync(join(h.projectDir, 'packs.lock.yaml'), 'utf8')).toContain('version: 1.0.0');

    const applied = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/plant-pack/upgrade',
      headers: headers(h, 'engineer'),
      payload: { previewHash: body.previewHash },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.json<{ version: string; status: string }>().version).toBe('2.0.0');
    expect(applied.json<{ status: string }>().status).toBe('enabled');
    expect(existsSync(join(h.librariesDir, 'plant-pack', '1.0.0', 'pack.yaml'))).toBe(true);
    expect(existsSync(join(h.librariesDir, 'plant-pack', '2.0.0', 'pack.yaml'))).toBe(true);
    expect(h.audit).toContain('packs.upgrade:plant-pack:engineer');
    await h.fastify.close();
  });

  it('requires pack phụ thuộc thiếu → bật 409 PCK-E009; checksum sai/SVG độc 422', async () => {
    const h = setup();
    const needy = packZip('needy-pack', '1.0.0', [], 'requires: { packs: { khong-co: ">=1.0" } }');
    expect((await installZip(h, needy)).statusCode).toBe(201);
    const enable = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/needy-pack/enable',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    expect(enable.statusCode).toBe(409);
    expect(enable.json<{ error: { code: string } }>().error.code).toBe('PCK-E009');

    const tampered = packZip('tamper-pack', '1.0.0');
    const loaded = loadPackZipBuffer(tampered);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      const files = loaded.pack.files.map((f) =>
        f.path === 'scenarios/plant.yaml'
          ? { path: f.path, data: Buffer.from('id: bi_sua\n') }
          : f,
      );
      const bad = await installZip(h, writePackZip(files));
      expect(bad.statusCode).toBe(422);
      expect(bad.body).toContain('PCK-E003');
    }
    const evilSvg = packZip('evil-svg', '1.0.0', [
      {
        path: 'symbols/evil.svg',
        data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      },
    ]);
    const evil = await installZip(h, evilSvg);
    expect(evil.statusCode).toBe(422);
    expect(evil.body).toContain('PCK-E005');
    await h.fastify.close();
  });

  it('lock sửa tay hash → hash-mismatch PCK-E007; lock corrupt → ghi 409 không ghi đè', async () => {
    const h = setup();
    await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/core-hmi/enable',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    const lockPath = join(h.projectDir, 'packs.lock.yaml');
    const original = readFileSync(lockPath, 'utf8');
    writeFileSync(lockPath, original.replace(/manifestHash: [0-9a-f]{64}/, `manifestHash: ${'a'.repeat(64)}`));
    const list = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs', headers: headers(h, 'engineer') });
    const entry = list
      .json<{ packs: { id: string; status: string }[]; diagnostics: { code: string }[] }>()
      .packs.find((p) => p.id === 'core-hmi');
    expect(entry?.status).toBe('hash-mismatch');
    expect(list.json<{ diagnostics: { code: string }[] }>().diagnostics.some((d) => d.code === 'PCK-E007')).toBe(true);
    // Trainee không thấy pack hash-mismatch.
    const trainee = await h.fastify.inject({ method: 'GET', url: '/api/v1/packs', headers: headers(h, 'trainee') });
    expect(trainee.json<{ packs: unknown[] }>().packs).toEqual([]);

    writeFileSync(lockPath, 'version: 1\npacks: [hong\n');
    const enable = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/core-reports/enable',
      headers: headers(h, 'engineer'),
      payload: {},
    });
    expect(enable.statusCode).toBe(409);
    expect(readFileSync(lockPath, 'utf8')).toBe('version: 1\npacks: [hong\n');
    await h.fastify.close();
  });
});

describe('P6.5.1 tạo pack từ dự án', () => {
  it('project-files engineer-only; create zip validate lại được; secret bị chặn không lộ giá trị', async () => {
    const h = setup();
    const files = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/packs/project-files',
      headers: headers(h, 'engineer'),
    });
    expect(files.statusCode).toBe(200);
    expect(
      files.json<{ files: { path: string }[] }>().files.map((f) => f.path),
    ).toContain('scenarios/local.yaml');
    const witnessFiles = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/packs/project-files',
      headers: headers(h, 'witness'),
    });
    expect(witnessFiles.statusCode).toBe(403);

    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/create',
      headers: headers(h, 'engineer'),
      payload: {
        id: 'from-project',
        version: '1.0.0',
        title: { vi: 'Từ dự án', en: 'From project' },
        files: ['scenarios/local.yaml', 'notes.md'],
      },
    });
    expect(created.statusCode).toBe(200);
    const zip = Buffer.from(created.json<{ zipBase64: string }>().zipBase64, 'base64');
    expect(loadPackZipBuffer(zip).ok).toBe(true);
    expect(h.audit).toContain('packs.create:from-project:engineer');

    writeFileSync(join(h.projectDir, 'scenarios', 'secret.yaml'), 'password: "sieu-bi-mat-123"\n');
    const secret = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/packs/create',
      headers: headers(h, 'engineer'),
      payload: {
        id: 'leak-pack',
        version: '1.0.0',
        title: { vi: 'Rò', en: 'Leak' },
        files: ['scenarios/secret.yaml'],
      },
    });
    expect(secret.statusCode).toBe(422);
    expect(secret.body).toContain('PCK-E006');
    expect(secret.body).not.toContain('sieu-bi-mat-123');
    for (const path of ['.vcs/vcs.db', '.env', 'fixtures-real/x.yaml', '../ngoai.yaml']) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/create',
        headers: headers(h, 'engineer'),
        payload: {
          id: 'leak-pack',
          version: '1.0.0',
          title: { vi: 'Rò', en: 'Leak' },
          files: [path],
        },
      });
      expect(r.statusCode, path).toBeGreaterThanOrEqual(400);
    }
    await h.fastify.close();
  });
});

describe('P6.5.1 gate probe đối kháng', () => {
  it('create qua symlink thư mục cha ra ngoài/.vcs bị từ chối, không rò nội dung', async () => {
    const h = setup();
    const outside = join(h.ws, 'outside');
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, 'leak.yaml'), 'id: leak\nnote: ngoai-du-an\n');
    symlinkSync(outside, join(h.projectDir, 'link-out'));
    mkdirSync(join(h.projectDir, '.vcs'), { recursive: true });
    writeFileSync(join(h.projectDir, '.vcs', 'state.yaml'), 'id: state\n');
    symlinkSync(join(h.projectDir, '.vcs'), join(h.projectDir, 'link-vcs'));
    for (const file of ['link-out/leak.yaml', 'link-vcs/state.yaml']) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: '/api/v1/packs/create',
        headers: headers(h, 'engineer'),
        payload: {
          id: 'leak-pack',
          version: '1.0.0',
          title: { vi: 'Rò', en: 'Leak' },
          files: [file],
        },
      });
      expect(r.statusCode, file).not.toBe(200);
      expect(r.body, file).not.toContain('ngoai-du-an');
    }
    await h.fastify.close();
  });

  it('nâng cấp: trạng thái đổi sau preview (disable) → áp 409, lock giữ nguyên', async () => {
    const h = setup();
    await installZip(h, packZip('plant-pack', '1.0.0'));
    await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/plant-pack/enable',
      headers: headers(h, 'engineer'), payload: {},
    });
    const preview = await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/plant-pack/upgrade/preview',
      headers: headers(h, 'engineer'),
      payload: { zipBase64: packZip('plant-pack', '2.0.0').toString('base64') },
    });
    expect(preview.statusCode).toBe(200);
    const { previewHash } = preview.json<{ previewHash: string }>();
    await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/plant-pack/disable',
      headers: headers(h, 'engineer'), payload: {},
    });
    const apply = await h.fastify.inject({
      method: 'POST', url: '/api/v1/packs/plant-pack/upgrade',
      headers: headers(h, 'engineer'), payload: { previewHash },
    });
    expect(apply.statusCode).toBe(409);
    const lock = readFileSync(join(h.projectDir, 'packs.lock.yaml'), 'utf8');
    expect(lock).toContain('version: 1.0.0');
    expect(lock).toContain('enabled: false');
    await h.fastify.close();
  });

  it('librariesDir trong dự án/.vcs: cài workspace bị từ chối 409, không ghi', async () => {
    const h = setup();
    const svc = new PacksService({
      projectDir: h.projectDir,
      librariesDir: join(h.projectDir, '.vcs', 'libraries'),
      workspaceDir: h.ws,
      audit: () => undefined,
    });
    await expect(
      svc.install(
        { target: 'workspace', zip: packZip('plant-pack', '1.0.0') },
        { actor: 'engineer1', role: 'engineer', via: 'token' },
      ),
    ).rejects.toThrow(/nằm trong dự án/);
    expect(existsSync(join(h.projectDir, '.vcs', 'libraries', 'plant-pack'))).toBe(false);
    // libraries là thư mục cha + id trùng tên thư mục dự án (proj1):
    // đích libraries/proj1/1.0.0 rơi vào trong dự án cũng bị chặn.
    const svcParent = new PacksService({
      projectDir: h.projectDir,
      librariesDir: h.ws,
      workspaceDir: h.ws,
      audit: () => undefined,
    });
    await expect(
      svcParent.install(
        { target: 'workspace', zip: packZip('proj1', '1.0.0') },
        { actor: 'engineer1', role: 'engineer', via: 'token' },
      ),
    ).rejects.toThrow(/nằm trong dự án/);
    expect(existsSync(join(h.projectDir, '1.0.0'))).toBe(false);
    await h.fastify.close();
  });
});
