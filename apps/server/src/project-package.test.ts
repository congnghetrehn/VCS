// Test gói dự án zip (P6.0.5 Q2=A): round-trip, manifest/hash, loại bí
// mật, DB snapshot VACUUM INTO, chống zip-slip/bomb/symlink/mã hóa/
// method lạ/id trùng. Zip độc hại dựng tay (raw store) trong test.
import { createHash } from 'node:crypto';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import {
  PACKAGE_MANIFEST_NAME,
  exportProjectPackage,
  importProjectPackage,
  inspectProjectPackage,
} from './project-package.js';
import { WorkspaceService } from './workspace.js';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-pkg-'));
}

function makeProject(): { ws: string; dir: string } {
  const ws = tmp();
  const svc = new WorkspaceService(ws);
  svc.create({
    id: 'p1',
    name: 'P1',
    language: 'vi',
    seed: 1,
    stepMs: 10,
    controller: 'demo-loopback',
    template: 'empty',
  });
  return { ws, dir: join(ws, 'p1') };
}

async function exportP1(dir: string, includeResults = false): Promise<string> {
  const out = join(tmp(), 'p1.zip');
  await exportProjectPackage({
    projectDir: dir,
    projectId: 'p1',
    projectName: 'P1',
    includeResults,
    outPath: out,
  });
  return out;
}

// --- Raw zip builder (store/deflate, tùy biến attrs/flags/method) -------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

interface RawEntry {
  name: string;
  data: Buffer;
  method?: number;
  flags?: number;
  externalAttrs?: number;
  /** Ghi đè compressed data (vd bomb: data thật nén nhỏ nhưng khai lớn). */
  compressed?: Buffer;
  declaredUncompressed?: number;
}

function rawZip(entries: RawEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const method = e.method ?? 0;
    const compressed =
      e.compressed ?? (method === 8 ? deflateRawSync(e.data) : e.data);
    const uncompressed = e.declaredUncompressed ?? e.data.length;
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(e.flags ?? 0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(uncompressed, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // versionMadeBy: unix
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(e.flags ?? 0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(uncompressed, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(e.externalAttrs ?? ((0o100644 << 16) >>> 0), 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

function sha(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

const PROJECT_YAML = Buffer.from(
  'schemaVersion: 1\nname: Evil\nlanguage: vi\nseed: 1\nsimulation: { stepMs: 10, plcScanMs: 10 }\ncontrollers: []\n',
);

function manifestFor(files: Array<{ path: string; data: Buffer }>): Buffer {
  return Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      kind: 'project',
      projectId: 'evil',
      projectName: 'Evil',
      includeResults: false,
      files: files.map((f) => ({ path: f.path, size: f.data.length, sha256: sha(f.data) })),
    }),
  );
}

function evilZip(extra: RawEntry[], manifestFiles?: Array<{ path: string; data: Buffer }>): string {
  const files = manifestFiles ?? [{ path: 'vcs.project.yaml', data: PROJECT_YAML }];
  const zip = rawZip([
    { name: PACKAGE_MANIFEST_NAME, data: manifestFor(files) },
    { name: 'vcs.project.yaml', data: PROJECT_YAML },
    ...extra,
  ]);
  const path = join(tmp(), 'evil.zip');
  writeFileSync(path, zip);
  return path;
}

async function expectImportError(zipPath: string, code: string): Promise<void> {
  const ws = tmp();
  await expect(
    importProjectPackage({ zipPath, workspaceRoot: ws, id: 'imported' }),
  ).rejects.toThrow(new RegExp(code));
  expect(existsSync(join(ws, 'imported'))).toBe(false);
}

describe('export/import round-trip', () => {
  it('xuất → nhập id mới: định nghĩa nguyên vẹn, manifest tất định', async () => {
    const { dir } = makeProject();
    writeFileSync(join(dir, 'plc', 'OB1.scl'), 'ORGANIZATION_BLOCK OB1\nEND_ORGANIZATION_BLOCK\n');
    const zip1 = await exportP1(dir);
    const zip2 = await exportP1(dir);
    expect(readFileSync(zip1).equals(readFileSync(zip2))).toBe(true);
    const ws2 = tmp();
    const result = await importProjectPackage({ zipPath: zip1, workspaceRoot: ws2, id: 'p2' });
    expect(result.manifest.projectId).toBe('p1');
    expect(readFileSync(join(ws2, 'p2', 'plc', 'OB1.scl'), 'utf8')).toContain('OB1');
    expect(new WorkspaceService(ws2).get('p2').status).toBe('ok');
  });

  it('kết quả xuất mang sha256 zip + manifestSha256 khớp bytes thật (OQ-711)', async () => {
    const { dir } = makeProject();
    const out = join(tmp(), 'p1.zip');
    const result = await exportProjectPackage({
      projectDir: dir, projectId: 'p1', projectName: 'P1',
      includeResults: false, outPath: out,
    });
    const zipBytes = readFileSync(out);
    expect(result.sha256).toBe(createHash('sha256').update(zipBytes).digest('hex'));
    expect(result.size).toBe(zipBytes.length);
    const manifestBytes = Buffer.from(`${JSON.stringify(result.manifest, null, 2)}\n`, 'utf8');
    expect(result.manifestSha256).toBe(
      createHash('sha256').update(manifestBytes).digest('hex'),
    );
  });

  it('mặc định không kèm .vcs; includeResults kèm DB snapshot + artifacts', async () => {
    const { dir } = makeProject();
    const store = openStore(dir);
    new StoreRepo(store.driver).appendAudit({
      actor: 'eng',
      role: 'engineer',
      action: 'project.opened',
      entity: 'p1',
    });
    store.close();
    mkdirSync(join(dir, '.vcs', 'artifacts', 'ab'), { recursive: true });
    writeFileSync(join(dir, '.vcs', 'artifacts', 'ab', 'a'.repeat(64)), 'evidence');
    const plain = await exportP1(dir, false);
    const { inspected: plainInfo, zip: z1 } = await inspectProjectPackage(plain);
    z1.close();
    expect(plainInfo.manifest.files.some((f) => f.path.startsWith('.vcs/'))).toBe(false);
    const full = await exportP1(dir, true);
    const ws2 = tmp();
    await importProjectPackage({ zipPath: full, workspaceRoot: ws2, id: 'p2' });
    expect(existsSync(join(ws2, 'p2', '.vcs', 'vcs.db'))).toBe(true);
    expect(readFileSync(join(ws2, 'p2', '.vcs', 'artifacts', 'ab', 'a'.repeat(64)), 'utf8')).toBe(
      'evidence',
    );
    const store2 = openStore(join(ws2, 'p2'));
    const audit = new StoreRepo(store2.driver).listAudit({ limit: 5, offset: 0 });
    store2.close();
    expect(audit.items.map((a) => a.action)).toContain('project.opened');
  });

  it('loại bí mật/.git/node_modules/fixtures-real/workspace.yaml + đếm PJ-W002', async () => {
    const { dir } = makeProject();
    writeFileSync(join(dir, '.env'), 'SECRET=1');
    writeFileSync(join(dir, 'api-token.txt'), 'tok');
    writeFileSync(join(dir, 'server.pem'), 'pem');
    writeFileSync(join(dir, 'workspace.yaml'), 'auth: {}');
    mkdirSync(join(dir, '.git'), { recursive: true });
    writeFileSync(join(dir, '.git', 'config'), 'x');
    mkdirSync(join(dir, 'node_modules', 'x'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'x', 'index.js'), 'x');
    mkdirSync(join(dir, 'fixtures-real'), { recursive: true });
    writeFileSync(join(dir, 'fixtures-real', 'io.xlsx'), 'x');
    const out = join(tmp(), 'p1.zip');
    const result = await exportProjectPackage({
      projectDir: dir,
      projectId: 'p1',
      projectName: 'P1',
      includeResults: false,
      outPath: out,
    });
    expect(result.excludedCount).toBeGreaterThanOrEqual(7);
    const paths = result.manifest.files.map((f) => f.path);
    for (const bad of ['.env', 'api-token.txt', 'server.pem', 'workspace.yaml']) {
      expect(paths).not.toContain(bad);
    }
    expect(paths.some((p) => p.startsWith('.git/') || p.startsWith('node_modules/'))).toBe(false);
  });

  it('symlink trong dự án bị bỏ qua, không theo ra ngoài', async () => {
    const { dir } = makeProject();
    const outside = join(tmp(), 'outside.txt');
    writeFileSync(outside, 'ngoai');
    symlinkSync(outside, join(dir, 'tags', 'link.txt'));
    const out = join(tmp(), 'p1.zip');
    const result = await exportProjectPackage({
      projectDir: dir,
      projectId: 'p1',
      projectName: 'P1',
      includeResults: false,
      outPath: out,
    });
    expect(result.manifest.files.map((f) => f.path)).not.toContain('tags/link.txt');
    expect(result.excludedSample).toContain('tags/link.txt');
  });

  it('artifact bí mật/hardlink bị loại như file định nghĩa (gate P6.0.5)', async () => {
    const { dir } = makeProject();
    const artifacts = join(dir, '.vcs', 'artifacts', 'ab');
    mkdirSync(artifacts, { recursive: true });
    writeFileSync(join(artifacts, '.env'), 'SECRET=x');
    writeFileSync(join(artifacts, 'api-token.txt'), 'tok');
    const outside = join(dir, 'outside-hardlink.txt');
    writeFileSync(outside, 'ngoai');
    linkSync(outside, join(artifacts, 'hardlinked.bin'));
    writeFileSync(join(artifacts, 'evidence.bin'), 'evidence');
    const out = join(tmp(), 'p1.zip');
    const result = await exportProjectPackage({
      projectDir: dir,
      projectId: 'p1',
      projectName: 'P1',
      includeResults: true,
      outPath: out,
    });
    const paths = result.manifest.files.map((f) => f.path);
    expect(paths).toContain('.vcs/artifacts/ab/evidence.bin');
    expect(paths).not.toContain('.vcs/artifacts/ab/.env');
    expect(paths).not.toContain('.vcs/artifacts/ab/api-token.txt');
    expect(paths).not.toContain('.vcs/artifacts/ab/hardlinked.bin');
    expect(result.excludedSample).toContain('.vcs/artifacts/ab/.env');
  });

  it('id đích trùng → PJ-E010 409', async () => {
    const { ws, dir } = makeProject();
    const zip = await exportP1(dir);
    await expect(
      importProjectPackage({ zipPath: zip, workspaceRoot: ws, id: 'p1' }),
    ).rejects.toThrow(/PJ-E010/);
  });
});

describe('nhập gói độc hại/hỏng bị từ chối, không để thư mục dở', () => {
  it('zip-slip ../ → PJ-E014', async () => {
    const data = Buffer.from('x');
    await expectImportError(
      evilZip([{ name: '../evil.txt', data }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: '../evil.txt', data },
      ]),
      'PJ-E014',
    );
  });

  it('đường tuyệt đối + ổ đĩa + backslash → PJ-E014', async () => {
    for (const name of ['/etc/passwd', 'C:/evil.txt', 'tags\\evil.txt']) {
      const data = Buffer.from('x');
      await expectImportError(
        evilZip([{ name, data }], [
          { path: 'vcs.project.yaml', data: PROJECT_YAML },
          { path: name, data },
        ]),
        'PJ-E014',
      );
    }
  });

  it('symlink entry (mode 0o120777) → PJ-E014', async () => {
    const data = Buffer.from('/etc/passwd');
    await expectImportError(
      evilZip([{ name: 'tags/link', data, externalAttrs: (0o120777 << 16) >>> 0 }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'tags/link', data },
      ]),
      'PJ-E014',
    );
  });

  it('entry trùng hoa/thường + đuôi chấm → PJ-E012/PJ-E014 (Windows ghi đè im lặng)', async () => {
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    await expectImportError(
      evilZip(
        [
          { name: 'Tags/A.txt', data: a },
          { name: 'tags/a.txt', data: b },
        ],
        [
          { path: 'vcs.project.yaml', data: PROJECT_YAML },
          { path: 'Tags/A.txt', data: a },
          { path: 'tags/a.txt', data: b },
        ],
      ),
      'PJ-E012',
    );
    await expectImportError(
      evilZip([{ name: 'tags/a.txt.', data: a }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'tags/a.txt.', data: a },
      ]),
      'PJ-E014',
    );
  });

  it('entry mã hóa (flag bit0) → PJ-E016; method lạ 99 → PJ-E016', async () => {
    const data = Buffer.from('x');
    await expectImportError(
      evilZip([{ name: 'a.txt', data, flags: 1 }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'a.txt', data },
      ]),
      'PJ-E016',
    );
    await expectImportError(
      evilZip([{ name: 'a.txt', data, method: 99 }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'a.txt', data },
      ]),
      'PJ-E016',
    );
  });

  it('zip-bomb tỉ lệ nén cao → PJ-E015', async () => {
    const big = Buffer.alloc(4 * 1024 * 1024, 0);
    await expectImportError(
      evilZip([{ name: 'big.bin', data: big, method: 8 }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'big.bin', data: big },
      ]),
      'PJ-E015',
    );
  });

  it('vượt trần entry/giải nén (limits tiêm nhỏ) → PJ-E015', async () => {
    const { dir } = makeProject();
    const zip = await exportP1(dir);
    const ws = tmp();
    await expect(
      importProjectPackage({ zipPath: zip, workspaceRoot: ws, id: 'p2', limits: { maxEntries: 2 } }),
    ).rejects.toThrow(/PJ-E015/);
    await expect(
      importProjectPackage({
        zipPath: zip,
        workspaceRoot: ws,
        id: 'p2',
        limits: { maxUncompressedBytes: 10 },
      }),
    ).rejects.toThrow(/PJ-E015/);
    await expect(
      importProjectPackage({
        zipPath: zip,
        workspaceRoot: ws,
        id: 'p2',
        limits: { maxCompressedBytes: 10 },
      }),
    ).rejects.toThrow(/PJ-E015/);
  });

  it('hash lệch manifest (sửa 1 byte nội dung) → PJ-E013', async () => {
    const good = Buffer.from('noi dung goc');
    const bad = Buffer.from('noi dung sua');
    await expectImportError(
      evilZip([{ name: 'a.txt', data: bad }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'a.txt', data: good },
      ]),
      'PJ-E013',
    );
  });

  it('file trong zip không khai manifest / manifest khai thừa → PJ-E013', async () => {
    const data = Buffer.from('x');
    await expectImportError(evilZip([{ name: 'extra.txt', data }]), 'PJ-E013');
    await expectImportError(
      evilZip([], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: 'ghost.txt', data },
      ]),
      'PJ-E013',
    );
  });

  it('thiếu manifest / manifest sai schema / thiếu vcs.project.yaml → PJ-E012', async () => {
    const noManifest = join(tmp(), 'x.zip');
    writeFileSync(noManifest, rawZip([{ name: 'vcs.project.yaml', data: PROJECT_YAML }]));
    await expectImportError(noManifest, 'PJ-E012');
    const badManifest = join(tmp(), 'x.zip');
    writeFileSync(
      badManifest,
      rawZip([
        { name: PACKAGE_MANIFEST_NAME, data: Buffer.from('{"schemaVersion":2}') },
        { name: 'vcs.project.yaml', data: PROJECT_YAML },
      ]),
    );
    await expectImportError(badManifest, 'PJ-E012');
    const noProject = join(tmp(), 'x.zip');
    const data = Buffer.from('x');
    writeFileSync(
      noProject,
      rawZip([
        { name: PACKAGE_MANIFEST_NAME, data: manifestFor([{ path: 'a.txt', data }]) },
        { name: 'a.txt', data },
      ]),
    );
    await expectImportError(noProject, 'PJ-E012');
  });

  it('gói chứa .env/workspace.yaml → PJ-E012', async () => {
    const data = Buffer.from('SECRET=1');
    await expectImportError(
      evilZip([{ name: '.env', data }], [
        { path: 'vcs.project.yaml', data: PROJECT_YAML },
        { path: '.env', data },
      ]),
      'PJ-E012',
    );
  });

  it('vcs.project.yaml sai schema trong gói → PJ-E012, không rename', async () => {
    const badYaml = Buffer.from('schemaVersion: 1\nname: 123\n');
    const zip = join(tmp(), 'x.zip');
    writeFileSync(
      zip,
      rawZip([
        {
          name: PACKAGE_MANIFEST_NAME,
          data: manifestFor([{ path: 'vcs.project.yaml', data: badYaml }]),
        },
        { name: 'vcs.project.yaml', data: badYaml },
      ]),
    );
    await expectImportError(zip, 'PJ-E012');
  });

  it('zip không phải zip → PJ-E012', async () => {
    const path = join(tmp(), 'x.zip');
    writeFileSync(path, 'khong phai zip');
    await expectImportError(path, 'PJ-E012');
  });
});
