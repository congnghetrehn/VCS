// Unit lõi gói FAT P6.3.9 commit 4: đóng gói tất định + verify
// đạt/lệch-1-byte/thừa/thiếu/đổi tên/content_hash/bí mật/hỏng.
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';
import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex } from './model.js';
import {
  buildEquivalencePackage,
  buildMutationPackage,
  buildFatPackage,
  definitionHashOfFiles,
  mutationContentHash,
  sanitizeEvidenceName,
  verifyFatPackage,
  type BuildEquivalencePackageInput,
  type BuildMutationPackageInput,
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
        state: 'completed',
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


// Hồi quy gate độc lập P6.3.9: kẻ sửa gói sửa cả manifest+SHA256SUMS
// cho khớp vẫn phải bị bắt bởi đối chiếu ngữ nghĩa; results hỏng
// shape không được throw sập verify.
describe('verify đối kháng refix manifest (gate P6.3.9)', () => {
  function refix(entries: Map<string, Buffer>): Map<string, Buffer> {
    const manifest = JSON.parse(
      (entries.get('manifest.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown>;
    manifest['files'] = [...entries.entries()]
      .filter(([path]) => path !== 'manifest.json' && path !== 'SHA256SUMS')
      .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const sums = [...entries.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1))
      .join('\n');
    entries.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    return entries;
  }
  function editJson(
    entries: Map<string, Buffer>,
    path: string,
    fn: (o: Record<string, unknown>) => void,
  ): void {
    const o = JSON.parse((entries.get(path) as Buffer).toString('utf8')) as Record<
      string,
      unknown
    >;
    fn(o);
    entries.set(path, Buffer.from(`${JSON.stringify(o, null, 2)}\n`));
  }

  it('evidence tên bí mật mở rộng bị chặn PKG-E003', async () => {
    for (const name of ['prod.env', 'cert.pfx', 'passwords.txt', 'api-key.txt', 'credentials.json']) {
      await expect(
        buildFatPackage(
          input({ evidence: [{ artifactId: EVIDENCE_ID, name, mime: 'text/plain', bytes: EVIDENCE }] }),
        ),
      ).rejects.toThrow(/PKG-E003/);
    }
  });

  it('relabel DRAFT thành bản chính + refix → exit 2', async () => {
    const running = input();
    running.results.session.state = 'running';
    running.results.draft = true;
    const entries = await unzip((await buildFatPackage(running)).zip);
    editJson(entries, 'results.json', (o) => { o['draft'] = false; });
    editJson(entries, 'manifest.json', (o) => { o['draft'] = false; });
    expect((await verifyFatPackage(await rezip(refix(entries)))).exitCode).toBe(2);
  });

  it('results hỏng shape + refix → exit 2, không throw', async () => {
    const entries = await unzip((await buildFatPackage(input())).zip);
    editJson(entries, 'results.json', (o) => {
      delete o['signatures'];
      delete o['results'];
      delete o['witnessConfirmations'];
      delete o['punch'];
    });
    expect((await verifyFatPackage(await rezip(refix(entries)))).exitCode).toBe(2);
  });

  it('xóa evidence/tệp lõi + refix → exit 2; evidence thừa khai manifest → exit 2', async () => {
    const noEvidence = await unzip((await buildFatPackage(input())).zip);
    const evPath = [...noEvidence.keys()].find((path) => path.startsWith('evidence/')) as string;
    noEvidence.delete(evPath);
    expect((await verifyFatPackage(await rezip(refix(noEvidence)))).exitCode).toBe(2);

    const noResults = await unzip((await buildFatPackage(input())).zip);
    noResults.delete('results.json');
    expect((await verifyFatPackage(await rezip(refix(noResults)))).exitCode).toBe(2);

    const extra = await unzip((await buildFatPackage(input())).zip);
    const extraBytes = Buffer.from('unreferenced-evidence');
    extra.set(`evidence/${sha256Hex(extraBytes)}-extra.png`, extraBytes);
    expect((await verifyFatPackage(await rezip(refix(extra)))).exitCode).toBe(2);
  });

  it('baseline lệch id/chưa khóa + refix → exit 2', async () => {
    const entries = await unzip((await buildFatPackage(input())).zip);
    editJson(entries, 'baseline.json', (o) => {
      o['id'] = 'base_OTHER';
      o['locked'] = false;
    });
    expect((await verifyFatPackage(await rezip(refix(entries)))).exitCode).toBe(2);
  });

  it('signed thiếu chữ ký engineer/witness: build chặn + verify exit 2', async () => {
    const signed = input();
    signed.results.session.state = 'signed';
    await expect(buildFatPackage(signed)).rejects.toThrow(/PKG-E001/);
    const entries = await unzip((await buildFatPackage(input())).zip);
    editJson(entries, 'results.json', (o) => {
      (o['session'] as Record<string, unknown>)['state'] = 'signed';
    });
    editJson(entries, 'manifest.json', (o) => { o['state'] = 'signed'; });
    expect((await verifyFatPackage(await rezip(refix(entries)))).exitCode).toBe(2);
  });

  it('SHA256SUMS dòng ma/trùng + manifest trùng tệp → lệch/hỏng', async () => {
    const ghost = await unzip((await buildFatPackage(input())).zip);
    ghost.set(
      'SHA256SUMS',
      Buffer.from(`${(ghost.get('SHA256SUMS') as Buffer).toString('utf8')}${'a'.repeat(64)}  ghost.txt\n`),
    );
    expect((await verifyFatPackage(await rezip(ghost))).exitCode).toBe(2);

    const dup = await unzip((await buildFatPackage(input())).zip);
    editJson(dup, 'manifest.json', (o) => {
      (o['files'] as unknown[]).push((o['files'] as unknown[])[0]);
    });
    const sums = [...dup.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort()
      .join('\n');
    dup.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    expect((await verifyFatPackage(await rezip(dup))).exitCode).toBe(3);
  });

  it('entry symlink/traversal → exit 3', async () => {
    const entries = await unzip((await buildFatPackage(input())).zip);
    entries.set('evidence-link', Buffer.from('/etc/passwd'));
    refix(entries);
    const zip = new yazl.ZipFile();
    for (const path of [...entries.keys()].sort()) {
      zip.addBuffer(entries.get(path) as Buffer, path, {
        mtime: new Date('2026-12-22T02:00:00.000Z'),
        mode: path === 'evidence-link' ? 0o120777 : 0o100644,
        compress: true,
        compressionLevel: 9,
      });
    }
    zip.end();
    const chunks: Buffer[] = [];
    for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
    expect((await verifyFatPackage(Buffer.concat(chunks))).exitCode).toBe(3);

    // Traversal: đổi tên entry cùng độ dài trong header zip thô.
    const plain = await unzip((await buildFatPackage(input())).zip);
    plain.set('aa/evil.txt', Buffer.from('x'));
    const raw = await rezip(plain);
    const patched = Buffer.from(raw.toString('latin1').split('aa/evil.txt').join('../evil.txt'), 'latin1');
    expect((await verifyFatPackage(patched)).exitCode).toBe(3);

    // Zip đóng lại bằng tool ngoài (mode 0o600, không file-type)
    // vẫn verify được, không từ chối oan.
    const external = await unzip((await buildFatPackage(input())).zip);
    const zip2 = new yazl.ZipFile();
    for (const path of [...external.keys()].sort()) {
      zip2.addBuffer(external.get(path) as Buffer, path, {
        mtime: new Date('2026-12-22T02:00:00.000Z'),
        mode: 0o600,
        compress: true,
        compressionLevel: 9,
      });
    }
    zip2.end();
    const chunks2: Buffer[] = [];
    for await (const chunk of zip2.outputStream) chunks2.push(chunk as Buffer);
    expect((await verifyFatPackage(Buffer.concat(chunks2))).exitCode).toBe(0);
  });
});


// P6.3.10: manifest kind loopcheck|sat + điểm đo loop trong content hash.
describe('gói loopcheck/sat (P6.3.10)', () => {
  function loopInput(kind: 'loopcheck' | 'sat'): BuildFatPackageInput {
    const base = input();
    base.results.session.kind = kind;
    base.results.snapshot.kind = kind;
    const step = base.results.snapshot.steps[0] as unknown as Record<string, unknown>;
    step['kind'] = 'loop';
    step['loop'] = {
      tag: 'CT01', controller: 'PLC1', signalKind: 'AI', address: '%IW64',
      tolerancePctSpan: 1, toleranceSource: 'default', warnings: [],
      points: [{
        id: 'pct50', label: '50%', stimulus: 50,
        expectedPlc: 100, expectedHmi: 100, expectedRaw: 13824, unit: 'A',
      }],
    };
    const row = base.results.results[0] as unknown as Record<string, unknown>;
    row['value'] = {
      kind: 'loop', tag: 'CT01', signalKind: 'AI', tolerancePctSpan: 1,
      points: [{
        pointId: 'pct50', measured: 101, unit: 'A', deviation: 1,
        toleranceAbs: 2, conclusion: 'pass', provenance: 'manual-entry',
      }],
      conclusion: 'pass',
    };
    return base;
  }

  it('manifest kind theo session; verify đạt; fat giữ fat-package', async () => {
    for (const kind of ['loopcheck', 'sat'] as const) {
      const built = await buildFatPackage(loopInput(kind));
      expect(built.manifest.kind).toBe(kind);
      expect((await verifyFatPackage(built.zip)).exitCode).toBe(0);
    }
    expect((await buildFatPackage(input())).manifest.kind).toBe('fat-package');
  });

  it('sửa measured trong results.json + refix manifest/sums → content hash lệch exit 2', async () => {
    const built = await buildFatPackage(loopInput('loopcheck'));
    const entries = await unzip(built.zip);
    const results = JSON.parse((entries.get('results.json') as Buffer).toString('utf8')) as {
      results: Array<{ value: { points: Array<{ measured: number }> } }>;
    };
    const first = results.results[0] as { value: { points: Array<{ measured: number }> } };
    (first.value.points[0] as { measured: number }).measured = 199;
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const manifest = JSON.parse((entries.get('manifest.json') as Buffer).toString('utf8')) as {
      files: Array<{ path: string; size: number; sha256: string }>;
    };
    manifest.files = [...entries.entries()]
      .filter(([path]) => path !== 'manifest.json' && path !== 'SHA256SUMS')
      .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const sums = [...entries.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1))
      .join('\n');
    entries.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    const v = await verifyFatPackage(await rezip(entries));
    expect(v.exitCode).toBe(2);
    expect(v.items.some((i) => i.path === 'results.json#contentHash')).toBe(true);
  });
});

describe('gate độc lập P6.3.10 — relabel kind/evidence thừa', () => {
  function refix(entries: Map<string, Buffer>): Map<string, Buffer> {
    const manifest = JSON.parse((entries.get('manifest.json') as Buffer).toString('utf8')) as Record<string, unknown>;
    manifest['files'] = [...entries.entries()]
      .filter(([path]) => path !== 'manifest.json' && path !== 'SHA256SUMS')
      .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const sums = [...entries.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1))
      .join('\n');
    entries.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    return entries;
  }
  function loopBuilt() {
    const base = input();
    base.results.session.kind = 'loopcheck';
    base.results.snapshot.kind = 'loopcheck';
    return buildFatPackage(base);
  }

  it('relabel loopcheck→fat-package (sửa manifest+session kind+refix) vẫn lệch snapshot kind', async () => {
    const built = await loopBuilt();
    const entries = await unzip(built.zip);
    const manifest = JSON.parse((entries.get('manifest.json') as Buffer).toString('utf8')) as Record<string, unknown>;
    manifest['kind'] = 'fat-package';
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const results = JSON.parse((entries.get('results.json') as Buffer).toString('utf8')) as {
      session: Record<string, unknown>;
    };
    results.session['kind'] = 'fat';
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const v = await verifyFatPackage(await rezip(refix(entries)));
    expect(v.exitCode).toBe(2);
    expect(v.diagnostics.some((d) => d.message.includes('snapshot kind'))).toBe(true);
  });

  it('xóa session.kind + refix → verify lệch schema, không mặc định fat', async () => {
    const built = await loopBuilt();
    const entries = await unzip(built.zip);
    const results = JSON.parse((entries.get('results.json') as Buffer).toString('utf8')) as {
      session: Record<string, unknown>;
    };
    delete results.session['kind'];
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const v = await verifyFatPackage(await rezip(refix(entries)));
    expect(v.exitCode).toBe(2);
  });

  it('evidence thừa cùng artifactId khác tên + refix → verify lệch', async () => {
    const built = await buildFatPackage(input());
    const entries = await unzip(built.zip);
    entries.set(`evidence/${EVIDENCE_ID}-copy.png`, EVIDENCE);
    const v = await verifyFatPackage(await rezip(refix(entries)));
    expect(v.exitCode).toBe(2);
    expect(v.diagnostics.some((d) => d.message.includes('trùng artifactId'))).toBe(true);
  });

  it('build chặn session kind lạ / snapshot lệch kind', async () => {
    const bad = input();
    bad.results.session.kind = 'banana';
    await expect(buildFatPackage(bad)).rejects.toThrow(/PKG-E001/);
    const mismatch = input();
    mismatch.results.snapshot.kind = 'loopcheck';
    await expect(buildFatPackage(mismatch)).rejects.toThrow(/PKG-E001/);
  });
});

describe('gói equivalence (P6.3.11 Q3)', () => {
  const TRACE = Buffer.from('gzip-trace-bytes');
  const TRACE_ID = sha256Hex(TRACE);
  const TRACE2 = Buffer.from('gzip-trace-bytes-candidate');
  const TRACE2_ID = sha256Hex(TRACE2);
  const DEFINITION: Record<string, unknown> = {
    schemaVersion: 1,
    id: 'EQ-1',
    reference: { kind: 'recording-trace', recording: 'rec-1' },
    candidate: { kind: 'controller', controller: 'PLC1' },
    inputs: { mode: 'openLoop', source: { recording: 'rec-1' } },
    compare: {
      tags: ['M_RUN'],
      ignore: [],
      analogTolerance: { abs: 0, rel: 0 },
      timeToleranceMs: 0,
      warmupMs: 0,
      tagMap: {},
    },
    acceptance: { minScorePercent: 100 },
  };
  const DEFINITION_HASH = sha256Hex(canonicalJson(DEFINITION));

  function eqInput(
    overrides: Partial<BuildEquivalencePackageInput> = {},
  ): BuildEquivalencePackageInput {
    return {
      results: {
        format: 'vcs-equivalence-results',
        version: 1,
        draft: false,
        run: {
          id: 'run_eq_1',
          definitionId: 'EQ-1',
          definitionHash: DEFINITION_HASH,
          mode: 'openLoop',
          status: 'done',
          verdict: 'pass',
          effectiveVerdict: 'pass',
          scorePercent: 100,
          timeMatchPercent: 100,
          firstDiffMs: null,
          bestEffort: false,
        },
        definition: DEFINITION,
        result: {
          definitionId: 'EQ-1',
          definitionHash: DEFINITION_HASH,
          minScorePercent: 100,
          tags: [
            {
              tag: 'M_RUN',
              classification: 'identical',
              firstDiffMs: null,
              lastDiffMs: null,
              comparedPoints: 11,
              matchedPoints: 11,
            },
          ],
        },
        accepted: [],
        traces: [
          { kind: 'eq-reference', artifactId: TRACE_ID, name: 'eq-reference-trace.jsonl.gz', size: TRACE.length },
          { kind: 'eq-candidate', artifactId: TRACE2_ID, name: 'eq-candidate-trace.jsonl.gz', size: TRACE2.length },
        ],
        baseline: null,
      },
      reportHtml: '<!DOCTYPE html><html><body>EQ</body></html>\n',
      tagsXlsx: Buffer.from('xlsx-tags'),
      definitionYaml:
        'schemaVersion: 1\nid: EQ-1\nreference: { kind: recording-trace, recording: rec-1 }\ncandidate: { kind: controller, controller: PLC1 }\ninputs: { mode: openLoop, source: { recording: rec-1 } }\ncompare: { tags: [M_RUN], ignore: [], analogTolerance: { abs: 0, rel: 0 }, timeToleranceMs: 0, warmupMs: 0, tagMap: {} }\nacceptance: { minScorePercent: 100 }\n',
      evidence: [
        { artifactId: TRACE_ID, name: 'eq-reference-trace.jsonl.gz', mime: 'application/gzip', bytes: TRACE },
        { artifactId: TRACE2_ID, name: 'eq-candidate-trace.jsonl.gz', mime: 'application/gzip', bytes: TRACE2 },
      ],
      timestamp: new Date('2026-12-22T02:00:00.000Z'),
      ...overrides,
    };
  }

  function refixEq(entries: Map<string, Buffer>): Map<string, Buffer> {
    const manifest = JSON.parse(
      (entries.get('manifest.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown>;
    manifest['files'] = [...entries.entries()]
      .filter(([path]) => path !== 'manifest.json' && path !== 'SHA256SUMS')
      .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const sums = [...entries.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1))
      .join('\n');
    entries.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    return entries;
  }

  it('đóng gói tất định kind equivalence; verify đạt exit 0', async () => {
    const a = await buildEquivalencePackage(eqInput());
    const b = await buildEquivalencePackage(eqInput());
    expect(a.zip.equals(b.zip)).toBe(true);
    expect(a.manifest.kind).toBe('equivalence');
    const v = await verifyFatPackage(a.zip);
    expect(v.exitCode).toBe(0);
    expect(v.sessionId).toBe('run_eq_1');
  });

  it('chưa pass: bản chính chặn PKG-E002, DRAFT verify cảnh báo', async () => {
    const failing = eqInput();
    failing.results.run.verdict = 'fail';
    failing.results.run.effectiveVerdict = 'fail';
    failing.results.run.scorePercent = 0;
    failing.results.run.timeMatchPercent = 0;
    failing.results.run.firstDiffMs = 0;
    (failing.results.result['tags'] as Array<Record<string, unknown>>)[0] = {
      tag: 'M_RUN',
      classification: 'value-diff',
      firstDiffMs: 0,
      lastDiffMs: 1000,
      comparedPoints: 11,
      matchedPoints: 0,
    };
    await expect(buildEquivalencePackage(failing)).rejects.toThrow(/PKG-E002/);
    failing.results.draft = true;
    const built = await buildEquivalencePackage(failing);
    const v = await verifyFatPackage(built.zip);
    expect(v.exitCode).toBe(0);
    expect(v.draft).toBe(true);
    // Relabel DRAFT → bản chính sửa manifest+results+refix vẫn lệch.
    const entries = await unzip(built.zip);
    const manifest = JSON.parse(
      (entries.get('manifest.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown>;
    manifest['draft'] = false;
    manifest['state'] = 'pass';
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const results = JSON.parse(
      (entries.get('results.json') as Buffer).toString('utf8'),
    ) as { draft: boolean; run: { effectiveVerdict: string; verdict: string } };
    results.draft = false;
    results.run.effectiveVerdict = 'pass';
    results.run.verdict = 'pass';
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const relabeled = await verifyFatPackage(await rezip(refixEq(entries)));
    expect(relabeled.exitCode).toBe(2);
  });

  it('sửa verdict/điểm + refix manifest/sums → tính lại lệch', async () => {
    const built = await buildEquivalencePackage(eqInput());
    const entries = await unzip(built.zip);
    const results = JSON.parse(
      (entries.get('results.json') as Buffer).toString('utf8'),
    ) as { run: { scorePercent: number } };
    results.run.scorePercent = 50;
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const v = await verifyFatPackage(await rezip(refixEq(entries)));
    expect(v.exitCode).toBe(2);
    expect(v.items.some((i) => i.path === 'results.json#verdict')).toBe(true);
  });

  it('evidence trace thừa/thiếu + refix → lệch', async () => {
    const built = await buildEquivalencePackage(eqInput());
    const extra = await unzip(built.zip);
    extra.set(`evidence/${TRACE_ID}-copy.gz`, TRACE);
    let v = await verifyFatPackage(await rezip(refixEq(extra)));
    expect(v.exitCode).toBe(2);
    const missing = await unzip(built.zip);
    for (const path of [...missing.keys()]) {
      if (path.startsWith('evidence/')) missing.delete(path);
    }
    v = await verifyFatPackage(await rezip(refixEq(missing)));
    expect(v.exitCode).toBe(2);
  });

  it('gate: ngữ nghĩa lạm dụng bị chặn đóng gói (minScore/trùng tag/accept rỗng/tự so/thiếu trace)', async () => {
    const lowered = eqInput();
    lowered.results.result['minScorePercent'] = 0;
    await expect(buildEquivalencePackage(lowered)).rejects.toThrow(/PKG-E001/);

    const dup = eqInput();
    (dup.results.result['tags'] as Array<Record<string, unknown>>).push({
      tag: 'M_RUN',
      classification: 'identical',
      firstDiffMs: null,
      lastDiffMs: null,
      comparedPoints: 11,
      matchedPoints: 11,
    });
    await expect(buildEquivalencePackage(dup)).rejects.toThrow(/trùng dòng/);

    const emptyAccept = eqInput();
    emptyAccept.results.accepted = [
      { tag: 'M_RUN', reason: '  ', actor: 'x', role: 'trainee', at: 't' },
    ];
    await expect(buildEquivalencePackage(emptyAccept)).rejects.toThrow(/PKG-E001/);

    const selfCompare = eqInput();
    selfCompare.results.definition = {
      ...DEFINITION,
      reference: { kind: 'controller', controller: 'PLC1' },
      inputs: { mode: 'openLoop', source: { testSet: 's1' } },
    };
    selfCompare.results.run.definitionHash = sha256Hex(
      canonicalJson(selfCompare.results.definition),
    );
    selfCompare.definitionYaml = `${JSON.stringify(selfCompare.results.definition)}\n`;
    await expect(buildEquivalencePackage(selfCompare)).rejects.toThrow(/tự so/);

    const oneTrace = eqInput();
    oneTrace.results.traces = oneTrace.results.traces.slice(0, 1);
    oneTrace.evidence = oneTrace.evidence.slice(0, 1);
    await expect(buildEquivalencePackage(oneTrace)).rejects.toThrow(/hai phía/);

    const inflated = eqInput();
    (inflated.results.result['tags'] as Array<Record<string, unknown>>)[0] = {
      tag: 'M_RUN',
      classification: 'identical',
      firstDiffMs: null,
      lastDiffMs: null,
      comparedPoints: 11,
      matchedPoints: 999,
    };
    await expect(buildEquivalencePackage(inflated)).rejects.toThrow(/điểm lưới/);
  });
});

describe('gói mutation (P6.3.12 Q3)', () => {
  function mutInput(
    overrides: Partial<BuildMutationPackageInput> = {},
  ): BuildMutationPackageInput {
    return {
      results: {
        format: 'vcs-mutation-results',
        version: 1,
        draft: false,
        run: {
          id: 'run_mut_1',
          status: 'done',
          sample: 6,
          seed: 1,
          score: {
            sample: 6,
            killed: 4,
            alive: 2,
            invalid: 0,
            error: 0,
            equivalent: 1,
            rawScorePercent: (4 / 6) * 100,
            rawDenominator: 6,
            classifiedScorePercent: 80,
            classifiedDenominator: 5,
          },
          baselineState: 'dirty',
          started: '2026-12-22T01:00:00.000Z',
          ended: '2026-12-22T01:05:00.000Z',
        },
        selection: {
          mutation: {
            sample: 6,
            seed: 1,
            sampleIds: [
              'M-NEG-FB_Motor-39-1',
              'M-DEL-FB_Motor-40-1',
              'M-ANDOR-OB1-33-2',
              'M-ORD-OB1-64-1',
              'M-CONST-OB1-24-1',
              'M-NEG-FB_Motor-26-1',
            ],
          },
          baseline: { state: 'dirty' },
        },
        results: [
          { id: 'M-NEG-FB_Motor-39-1', operator: 'M-NEG', status: 'killed' },
          { id: 'M-DEL-FB_Motor-40-1', operator: 'M-DEL', status: 'killed' },
          { id: 'M-ANDOR-OB1-33-2', operator: 'M-ANDOR', status: 'killed' },
          { id: 'M-ORD-OB1-64-1', operator: 'M-ORD', status: 'alive' },
          { id: 'M-CONST-OB1-24-1', operator: 'M-CONST', status: 'alive' },
          { id: 'M-NEG-FB_Motor-26-1', operator: 'M-NEG', status: 'killed' },
        ],
        classifications: [
          {
            id: 'cls_1',
            mutantId: 'M-ORD-OB1-64-1',
            kind: 'equivalent',
            reason: 'gán output độc lập',
            actor: 'eng',
            role: 'engineer',
            at: '2026-12-22T01:10:00.000Z',
            current: true,
          },
        ],
        baseline: null,
      },
      reportHtml: '<html>mutation</html>',
      mutantsXlsx: Buffer.from('xlsx-mutants'),
      timestamp: new Date('2026-12-22T02:00:00.000Z'),
      ...overrides,
    };
  }

  function refixMut(entries: Map<string, Buffer>): Map<string, Buffer> {
    const manifest = JSON.parse(
      (entries.get('manifest.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown>;
    manifest['files'] = [...entries.entries()]
      .filter(([path]) => path !== 'manifest.json' && path !== 'SHA256SUMS')
      .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    entries.set('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
    const sums = [...entries.entries()]
      .filter(([path]) => path !== 'SHA256SUMS')
      .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
      .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1))
      .join('\n');
    entries.set('SHA256SUMS', Buffer.from(`${sums}\n`));
    return entries;
  }

  it('đóng gói tất định kind mutation; verify đạt exit 0', async () => {
    const a = await buildMutationPackage(mutInput());
    const b = await buildMutationPackage(mutInput());
    expect(a.zip.equals(b.zip)).toBe(true);
    expect(a.manifest.kind).toBe('mutation');
    const v = await verifyFatPackage(a.zip);
    expect(v.exitCode).toBe(0);
    expect(v.sessionId).toBe('run_mut_1');
  });

  it('chưa done: bản chính chặn PKG-E002, DRAFT verify cảnh báo', async () => {
    const running = mutInput();
    running.results.run.status = 'running';
    await expect(buildMutationPackage(running)).rejects.toThrow(/PKG-E002/);
    running.results.draft = true;
    const built = await buildMutationPackage(running);
    const v = await verifyFatPackage(built.zip);
    expect(v.exitCode).toBe(0);
    expect(v.draft).toBe(true);
  });

  it('sửa score + refix manifest/sums → tính lại lệch', async () => {
    const built = await buildMutationPackage(mutInput());
    const entries = await unzip(built.zip);
    const results = JSON.parse(
      (entries.get('results.json') as Buffer).toString('utf8'),
    ) as { run: { score: { classifiedScorePercent: number } } };
    results.run.score.classifiedScorePercent = 100;
    entries.set('results.json', Buffer.from(`${JSON.stringify(results, null, 2)}\n`));
    const v = await verifyFatPackage(await rezip(refixMut(entries)));
    expect(v.exitCode).toBe(2);
  });

  it('gate ngữ nghĩa: phân loại killed/trùng mutant/score khai sai bị chặn', async () => {
    const killedClassify = mutInput();
    killedClassify.results.classifications = [
      {
        id: 'cls_1',
        mutantId: 'M-NEG-FB_Motor-39-1',
        kind: 'equivalent',
        reason: 'sai trạng thái',
        actor: 'eng',
        role: 'engineer',
        at: '2026-12-22T01:10:00.000Z',
      },
    ];
    await expect(buildMutationPackage(killedClassify)).rejects.toThrow(/chỉ alive/);

    const dup = mutInput();
    dup.results.results.push({
      id: 'M-NEG-FB_Motor-39-1',
      operator: 'M-NEG',
      status: 'killed',
    });
    await expect(buildMutationPackage(dup)).rejects.toThrow(/trùng dòng/);

    const inflated = mutInput();
    inflated.results.run.score.killed = 6;
    await expect(buildMutationPackage(inflated)).rejects.toThrow(/lệch tính lại/);
  });

  it('gate đối kháng: DRAFT cancelled results tập con đóng gói+verify được', async () => {
    const partial = mutInput();
    partial.results.draft = true;
    partial.results.run.status = 'cancelled';
    partial.results.results = partial.results.results.slice(0, 2);
    partial.results.classifications = [];
    partial.results.run.score = {
      sample: 2, killed: 2, alive: 0, invalid: 0, error: 0, equivalent: 0,
      rawScorePercent: 100, rawDenominator: 2,
      classifiedScorePercent: 100, classifiedDenominator: 2,
    };
    const built = await buildMutationPackage(partial);
    expect(built.manifest.draft).toBe(true);
    const v = await verifyFatPackage(built.zip);
    expect(v.exitCode).toBe(0);
    expect(v.draft).toBe(true);
  });

  it('gate đối kháng: relabel seed/sampleIds/baseline/actor bị semantic bắt', async () => {
    // Đổi run.seed một phía (selection giữ seed cũ).
    const seedRelabel = mutInput();
    seedRelabel.results.run.seed = 999;
    await expect(buildMutationPackage(seedRelabel)).rejects.toThrow(/run\.seed/);

    // Xóa sampleIds + cắt mutant sống + sửa score đồng bộ.
    const cutAlive = mutInput();
    delete (cutAlive.results.selection['mutation'] as Record<string, unknown>)[
      'sampleIds'
    ];
    cutAlive.results.results = cutAlive.results.results.filter(
      (r) => r['status'] === 'killed',
    );
    cutAlive.results.classifications = [];
    cutAlive.results.run.score = {
      sample: 4, killed: 4, alive: 0, invalid: 0, error: 0, equivalent: 0,
      rawScorePercent: 100, rawDenominator: 4,
      classifiedScorePercent: 100, classifiedDenominator: 4,
    };
    await expect(buildMutationPackage(cutAlive)).rejects.toThrow(/sampleIds/);

    // Dirty gắn baseline giả: selection.baseline vẫn dirty.
    const fakeBaseline = mutInput();
    fakeBaseline.results.run.baselineState = 'clean';
    fakeBaseline.results.run.baselineId = 'base_fake';
    fakeBaseline.results.baseline = {
      id: 'base_fake',
      label: 'fake',
      locked: true,
      files: [],
    };
    await expect(buildMutationPackage(fakeBaseline)).rejects.toThrow(/baseline/);

    // Phân loại vô danh (thiếu actor/at).
    const anon = mutInput();
    delete anon.results.classifications[0]?.['actor'];
    delete anon.results.classifications[0]?.['at'];
    await expect(buildMutationPackage(anon)).rejects.toThrow(/actor/);
  });

  it('gate đối kháng: sửa seed + refix manifest/sums/content hash vẫn lệch verify', async () => {
    const built = await buildMutationPackage(mutInput());
    const entries = await unzip(built.zip);
    const results = JSON.parse(
      (entries.get('results.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown> & {
      run: { seed: number };
      contentHash: string;
      snapshotHash: string;
      selection: Record<string, unknown>;
    };
    results.run.seed = 999;
    results.contentHash = mutationContentHash(
      results as never,
    );
    results.snapshotHash = sha256Hex(canonicalJson(results.selection));
    entries.set(
      'results.json',
      Buffer.from(`${JSON.stringify(results, null, 2)}\n`),
    );
    const manifest = JSON.parse(
      (entries.get('manifest.json') as Buffer).toString('utf8'),
    ) as Record<string, unknown>;
    manifest['contentHash'] = results.contentHash;
    manifest['snapshotHash'] = results.snapshotHash;
    manifest['definitionHash'] = results.snapshotHash;
    entries.set(
      'manifest.json',
      Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
    );
    const v = await verifyFatPackage(await rezip(refixMut(entries)));
    expect(v.exitCode).toBe(2);
  });
});
