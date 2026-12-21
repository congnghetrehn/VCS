// Unit lõi gói FAT P6.3.9 commit 4: đóng gói tất định + verify
// đạt/lệch-1-byte/thừa/thiếu/đổi tên/content_hash/bí mật/hỏng.
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from './model.js';
import {
  buildFatPackage,
  definitionHashOfFiles,
  sanitizeEvidenceName,
  verifyFatPackage,
  type BuildFatPackageInput,
} from './package.js';

const EVIDENCE = Buffer.from('fake-png-bytes-evidence');
const EVIDENCE_ID = sha256Hex(EVIDENCE);
const DEF_FILES = [
  { path: 'fat/procedures/FAT-1.yaml', sha256: 'd'.repeat(64), size: 100 },
  { path: 'vcs.project.yaml', sha256: 'e'.repeat(64), size: 50 },
];

function input(overrides: Partial<BuildFatPackageInput> = {}): BuildFatPackageInput {
  const definitionHash = definitionHashOfFiles(DEF_FILES);
  return {
    results: {
      format: 'vcs-fat-results',
      version: 1,
      draft: false,
      session: {
        id: 'fat_1',
        procedureId: 'FAT-1',
        procedureVersion: '1',
        kind: 'fat',
        state: 'signed',
        baselineId: 'base_1',
        procedureHash: 'f'.repeat(64),
        definitionHash,
      },
      snapshot: {
        kind: 'fat',
        id: 'FAT-1',
        version: 1,
        title: 'FAT crusher',
        steps: [
          {
            id: '1.1',
            sectionId: '1',
            sectionTitle: 'Phần cứng',
            kind: 'manual',
            title: 'Kiểm tra CPU',
            requirement: ['CE-01'],
            witnessRequired: true,
            evidenceRequired: true,
            criticality: 'major',
            optional: false,
          },
        ],
      },
      baseline: {
        id: 'base_1',
        label: 'B-001',
        locked: true,
        definitionHash,
        files: DEF_FILES,
      },
      results: [
        {
          id: 'res_1',
          stepId: '1.1',
          status: 'pass',
          byName: 'eng',
          byRole: 'engineer',
          at: '2026-12-22T01:00:00.000Z',
          evidence: [{ artifactId: EVIDENCE_ID, name: 'shot.png', mime: 'image/png', size: EVIDENCE.length }],
          current: true,
        },
      ],
      deviations: [],
      witnessConfirmations: [
        {
          id: 'wit_1',
          stepId: '1.1',
          resultId: 'res_1',
          decision: 'confirmed',
          byName: 'wit',
          current: true,
        },
      ],
      signatures: [],
      punch: [],
      gate: { canComplete: true, canSign: true },
    },
    reportHtml: '<!DOCTYPE html><html><body>FAT</body></html>\n',
    punchXlsx: Buffer.from('xlsx-bytes'),
    evidence: [{ artifactId: EVIDENCE_ID, name: 'shot.png', mime: 'image/png', bytes: EVIDENCE }],
    timestamp: new Date('2026-12-22T02:00:00.000Z'),
    ...overrides,
  };
}

async function unzip(zip: Buffer): Promise<Map<string, Buffer>> {
  return new Promise((resolvePromise, reject) => {
    yauzl.fromBuffer(zip, { lazyEntries: true }, (err, zf) => {
      if (err) {
        reject(err);
        return;
      }
      const out = new Map<string, Buffer>();
      zf.on('entry', (entry: yauzl.Entry) => {
        zf.openReadStream(entry, (e2, stream) => {
          if (e2) {
            reject(e2);
            return;
          }
          const chunks: Buffer[] = [];
          stream.on('data', (c: Buffer) => { chunks.push(c); });
          stream.on('end', () => {
            out.set(entry.fileName, Buffer.concat(chunks));
            zf.readEntry();
          });
        });
      });
      zf.on('end', () => { resolvePromise(out); });
      zf.readEntry();
    });
  });
}

async function rezip(entries: Map<string, Buffer>): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  for (const path of [...entries.keys()].sort()) {
    zip.addBuffer(entries.get(path) as Buffer, path, {
      mtime: new Date('2026-12-22T02:00:00.000Z'),
      mode: 0o100644,
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

describe('đóng gói FAT tất định (Q3)', () => {
  it('cùng đầu vào + timestamp → cùng byte zip; verify đạt exit 0', async () => {
    const a = await buildFatPackage(input());
    const b = await buildFatPackage(input());
    expect(a.zip.equals(b.zip)).toBe(true);
    expect(a.manifest.files.map((f) => f.path)).toContain('report.html');
    expect(a.manifest.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const v = await verifyFatPackage(a.zip);
    expect(v.exitCode).toBe(0);
    expect(v.ok).toBe(true);
    expect(v.items.every((i) => i.status === 'ok')).toBe(true);
    expect(v.sessionId).toBe('fat_1');
  });

  it('sửa 1 byte evidence → verify exit 2 báo đúng tệp', async () => {
    const built = await buildFatPackage(input());
    const entries = await unzip(built.zip);
    const path = [...entries.keys()].find((p) => p.startsWith('evidence/')) as string;
    const data = Buffer.from(entries.get(path) as Buffer);
    data[0] = (data[0] as number) ^ 0xff;
    entries.set(path, data);
    const v = await verifyFatPackage(await rezip(entries));
    expect(v.exitCode).toBe(2);
    expect(v.items.find((i) => i.path === path)?.status).toBe('mismatch');
    expect(v.diagnostics.some((d) => d.code === 'PKG-E005' && d.message.includes(path))).toBe(true);
  });

  it('thừa/thiếu/đổi tên phân biệt được', async () => {
    const built = await buildFatPackage(input());
    const extra = await unzip(built.zip);
    extra.set('evil.txt', Buffer.from('x'));
    let v = await verifyFatPackage(await rezip(extra));
    expect(v.items.find((i) => i.path === 'evil.txt')?.status).toBe('extra');

    const missing = await unzip(built.zip);
    missing.delete('punch.xlsx');
    v = await verifyFatPackage(await rezip(missing));
    expect(v.items.find((i) => i.path === 'punch.xlsx')?.status).toBe('missing');

    const renamed = await unzip(built.zip);
    renamed.set('punch-renamed.xlsx', renamed.get('punch.xlsx') as Buffer);
    renamed.delete('punch.xlsx');
    v = await verifyFatPackage(await rezip(renamed));
    expect(v.items.find((i) => i.path === 'punch-renamed.xlsx')?.status).toBe('renamed');
    expect(v.exitCode).toBe(2);
  });

  it('sửa results.json (đổi trạng thái) → content_hash lệch', async () => {
    const built = await buildFatPackage(input());
    const entries = await unzip(built.zip);
    const results = JSON.parse((entries.get('results.json') as Buffer).toString('utf8')) as {
      results: Array<{ status: string }>;
    };
    (results.results[0] as { status: string }).status = 'fail';
    entries.set('results.json', Buffer.from(JSON.stringify(results, null, 2)));
    const v = await verifyFatPackage(await rezip(entries));
    expect(v.exitCode).toBe(2);
    expect(v.items.some((i) => i.path === 'results.json#contentHash')).toBe(true);
  });

  it('chưa complete: bản chính chặn PKG-E002, DRAFT đóng dấu + verify cảnh báo', async () => {
    const running = input();
    running.results.session.state = 'running';
    await expect(buildFatPackage(running)).rejects.toThrow(/PKG-E002/);
    running.results.draft = true;
    const built = await buildFatPackage(running);
    expect(built.manifest.draft).toBe(true);
    expect(built.diagnostics.map((d) => d.code)).toContain('PKG-W001');
    const entries = await unzip(built.zip);
    expect((entries.get('README.md') as Buffer).toString('utf8')).toContain('DRAFT');
    const v = await verifyFatPackage(built.zip);
    expect(v.exitCode).toBe(0);
    expect(v.draft).toBe(true);
    expect(v.diagnostics.map((d) => d.code)).toContain('PKG-W001');
  });

  it('evidence bí mật/traversal bị chặn/làm sạch; bytes lệch artifactId chặn', async () => {
    const secret = input({
      evidence: [{ artifactId: EVIDENCE_ID, name: '.env', mime: 'text/plain', bytes: EVIDENCE }],
    });
    await expect(buildFatPackage(secret)).rejects.toThrow(/PKG-E003/);
    const badBytes = input({
      evidence: [{ artifactId: 'a'.repeat(64), name: 'shot.png', mime: 'image/png', bytes: EVIDENCE }],
    });
    await expect(buildFatPackage(badBytes)).rejects.toThrow(/PKG-E001/);
    expect(sanitizeEvidenceName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeEvidenceName('..\\..\\win.ini')).toBe('win.ini');
    expect(sanitizeEvidenceName('a/b/c d.png')).toBe('c d.png');
    expect(sanitizeEvidenceName('...')).toBe('evidence');
  });

  it('zip hỏng/thiếu manifest → exit 3 PKG-E006', async () => {
    expect((await verifyFatPackage(Buffer.from('not a zip'))).exitCode).toBe(3);
    const noManifest = await rezip(new Map([['report.html', Buffer.from('<html/>')]]));
    const v = await verifyFatPackage(noManifest);
    expect(v.exitCode).toBe(3);
    expect(v.diagnostics[0]?.code).toBe('PKG-E006');
  });
});
