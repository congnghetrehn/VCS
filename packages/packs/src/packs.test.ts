// Test lõi @vcs/packs (P6.5.1 Q1/Q2): ca độc zip/SVG/checksum/
// executable/traversal/ADS/duplicate/zip-bomb/header lệch, ưu tiên
// registry, lock hash-mismatch/missing, diff/impact, tạo pack loại
// secret, 8 built-in validate + nội dung parse theo schema miền.
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parsePackManifestYaml,
  parsePacksLockYaml,
  parseTrainingActionsYaml,
  parseTrainingScenarioYaml,
  sequenceSchema,
} from '@vcs/schemas';
import { parse as parseYaml } from 'yaml';
import {
  BUILTIN_PACK_IDS,
  buildSha256Sums,
  builtinPacks,
  createPackZip,
  diffPacks,
  installPackFiles,
  loadPackDir,
  loadPackZipBuffer,
  packImpact,
  packVersionSatisfies,
  readPackZip,
  scanPackRegistry,
  sha256Hex,
  swapPackDir,
  validatePackFiles,
  writePackZip,
  writePacksLock,
  type PackFileInput,
} from './index.js';

const MANIFEST = `id: acme-valves
version: 1.0.0
title: { vi: "Van Acme", en: "Acme valves" }
provides:
  hmiSymbols: [symbols/*.svg]
  alarmTemplates: [alarms/*.yaml]
checksums: { algorithm: sha256, file: SHA256SUMS }
`;
const SVG_OK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" fill="token:bg" stroke="token:border"/></svg>';
const ALARM_YAML = `id: acme-valve-fault
title: { vi: "Lỗi van Acme", en: "Acme valve fault" }
severity: major
`;

function packFiles(overrides?: {
  manifest?: string;
  extra?: PackFileInput[];
  replace?: Record<string, string | Buffer>;
  omit?: string[];
}): PackFileInput[] {
  const base: PackFileInput[] = [
    { path: 'pack.yaml', data: Buffer.from(overrides?.manifest ?? MANIFEST) },
    { path: 'symbols/valve.svg', data: Buffer.from(SVG_OK) },
    { path: 'alarms/valve-fault.yaml', data: Buffer.from(ALARM_YAML) },
    ...(overrides?.extra ?? []),
  ].filter((f) => !(overrides?.omit ?? []).includes(f.path));
  for (const [path, data] of Object.entries(overrides?.replace ?? {})) {
    const found = base.find((f) => f.path === path);
    const buf = typeof data === 'string' ? Buffer.from(data) : data;
    if (found !== undefined) found.data = buf;
    else base.push({ path, data: buf });
  }
  base.push({ path: 'SHA256SUMS', data: Buffer.from(buildSha256Sums(base)) });
  return base;
}

function codes(result: { ok: boolean; diagnostics?: Array<{ code: string }> }): string[] {
  return (result.diagnostics ?? []).map((d) => d.code);
}

describe('validatePackFiles — pack hợp lệ + checksum/provides', () => {
  it('pack hợp lệ đạt, kèm cảnh báo chưa PKI PCK-W001', () => {
    const r = validatePackFiles(packFiles());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pack.manifest.id).toBe('acme-valves');
      expect(r.pack.diagnostics.map((d) => d.code)).toEqual(['PCK-W001']);
      expect(r.pack.manifestHash).toBe(sha256Hex(Buffer.from(MANIFEST)));
    }
  });

  it('checksum sai/thiếu dòng/thừa file/thiếu SHA256SUMS đều PCK-E003', () => {
    const wrong = packFiles();
    const sums = wrong.find((f) => f.path === 'SHA256SUMS');
    if (sums !== undefined) {
      sums.data = Buffer.from(sums.data.toString().replace(/^[0-9a-f]{64}/m, '0'.repeat(64)));
    }
    expect(codes(validatePackFiles(wrong))).toContain('PCK-E003');

    const missingLine = packFiles();
    const s2 = missingLine.find((f) => f.path === 'SHA256SUMS');
    if (s2 !== undefined) {
      s2.data = Buffer.from(
        s2.data.toString().split('\n').filter((l) => !l.includes('valve.svg')).join('\n'),
      );
    }
    expect(codes(validatePackFiles(missingLine))).toContain('PCK-E003');

    const extraLine = packFiles();
    const s3 = extraLine.find((f) => f.path === 'SHA256SUMS');
    if (s3 !== undefined) {
      s3.data = Buffer.from(`${s3.data.toString()}${'a'.repeat(64)}  ghost.yaml\n`);
    }
    expect(codes(validatePackFiles(extraLine))).toContain('PCK-E003');

    const noSums = packFiles().filter((f) => f.path !== 'SHA256SUMS');
    expect(codes(validatePackFiles(noSums))).toContain('PCK-E003');
  });

  it('file ngoài provides + glob không khớp đều PCK-E002', () => {
    const stray = packFiles({
      extra: [{ path: 'notes/stray.yaml', data: Buffer.from('id: stray\n') }],
    });
    expect(codes(validatePackFiles(stray))).toContain('PCK-E002');
    const noHit = packFiles({
      manifest: MANIFEST.replace('alarms/*.yaml', 'alarms/*.json'),
    });
    expect(codes(validatePackFiles(noHit))).toContain('PCK-E002');
  });

  it('requires.vcs không thỏa PCK-E009; khoảng version tính tay', () => {
    const r = validatePackFiles(
      packFiles({ manifest: MANIFEST.replace('provides:', 'requires: { vcs: ">=7.0" }\nprovides:') }),
      { vcsVersion: '6.5.1' },
    );
    expect(codes(r)).toContain('PCK-E009');
    expect(packVersionSatisfies('6.5.1', '>=6.0')).toBe(true);
    expect(packVersionSatisfies('6.5.1', '^6.0')).toBe(true);
    expect(packVersionSatisfies('7.0.0', '^6.0')).toBe(false);
    expect(packVersionSatisfies('0.2.9', '^0.2')).toBe(true);
    expect(packVersionSatisfies('0.3.0', '^0.2')).toBe(false);
    expect(packVersionSatisfies('1.2.3', '1.2.3')).toBe(true);
    expect(packVersionSatisfies('1.2.4', '=1.2.3')).toBe(false);
  });
});

describe('validatePackFiles — ca độc nội dung', () => {
  it('executable/đuôi lạ/không đuôi PCK-E004', () => {
    for (const path of ['tools/run.exe', 'tools/run.sh', 'tools/run.js', 'tools/run', 'lib/x.dll', 'lib/x.wasm']) {
      const r = validatePackFiles(
        packFiles({
          manifest: MANIFEST.replace(
            'alarmTemplates: [alarms/*.yaml]',
            'alarmTemplates: [alarms/*.yaml]\n  assets: [tools/*, lib/*]',
          ),
          extra: [{ path, data: Buffer.from('MZ') }],
        }),
      );
      expect(codes(r), path).toContain('PCK-E004');
    }
  });

  it('magic lệch đuôi PNG/GLB + GLB length/version PCK-E005', () => {
    const manifest = MANIFEST.replace(
      'alarmTemplates: [alarms/*.yaml]',
      'alarmTemplates: [alarms/*.yaml]\n  assets: [assets/*]',
    );
    const pngBad = validatePackFiles(
      packFiles({ manifest, extra: [{ path: 'assets/x.png', data: Buffer.from('MZ....') }] }),
    );
    expect(codes(pngBad)).toContain('PCK-E005');
    // GLB thật tối thiểu: header + chunk JSON (gate P6.5.1: fixture cũ
    // header+8 byte 0 không phải GLB hợp lệ — chunk đầu bắt buộc JSON).
    const jsonBody = Buffer.from('{"asset":{"version":"2.0"}} '.padEnd(28, ' '));
    const glb = Buffer.alloc(12 + 8 + jsonBody.length);
    glb.write('glTF', 0, 'latin1');
    glb.writeUInt32LE(2, 4);
    glb.writeUInt32LE(999, 8);
    glb.writeUInt32LE(jsonBody.length, 12);
    glb.write('JSON', 16, 'latin1');
    jsonBody.copy(glb, 20);
    const glbBad = validatePackFiles(
      packFiles({ manifest, extra: [{ path: 'assets/model.glb', data: glb }] }),
    );
    expect(codes(glbBad)).toContain('PCK-E005');
    glb.writeUInt32LE(glb.length, 8);
    const glbOk = validatePackFiles(
      packFiles({ manifest, extra: [{ path: 'assets/model.glb', data: glb }] }),
    );
    expect(glbOk.ok).toBe(true);
    // Chỉ header (không chunk) + ảnh chỉ magic đều là giả/cắt ngắn.
    const headerOnly = Buffer.alloc(12);
    headerOnly.write('glTF', 0, 'latin1');
    headerOnly.writeUInt32LE(2, 4);
    headerOnly.writeUInt32LE(12, 8);
    for (const [path, data] of [
      ['assets/model.glb', headerOnly],
      ['assets/x.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      ['assets/x.jpg', Buffer.from([0xff, 0xd8, 0xff])],
      ['assets/x.gif', Buffer.from('GIF89a')],
      ['assets/x.webp', Buffer.from('RIFF\x04\x00\x00\x00WEBP')],
    ] as Array<[string, Buffer]>) {
      const r = validatePackFiles(packFiles({ manifest, extra: [{ path, data }] }));
      expect(r.ok, path).toBe(false);
      expect(codes(r), path).toContain('PCK-E005');
    }
  });

  it('SVG độc: script/handler/external ref/CSS-escape/DOCTYPE đều PCK-E005', () => {
    const evilSvgs = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="1"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="https://evil.example/x"><circle r="1"/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:url(\\68 ttps://evil.example/x)}</style><circle r="1"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,AAAA"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>x</div></foreignObject></svg>',
    ];
    for (const svg of evilSvgs) {
      const r = validatePackFiles(packFiles({ replace: { 'symbols/valve.svg': svg } }));
      expect(r.ok, svg).toBe(false);
      expect(codes(r), svg).toContain('PCK-E005');
    }
    // Sanitizer host tiêm từ chối cũng thành PCK-E005.
    const injected = validatePackFiles(packFiles(), {
      sanitizeSvg: () => ({
        ok: false,
        diagnostics: [
          { code: 'HMI-E005', severity: 'error', message: 'phần tử lạ' },
        ],
      }),
    });
    expect(codes(injected)).toContain('PCK-E005');
  });

  it('gate probe: xung đột file/thư mục, executable đổi đuôi text, SVG slash/unquoted', () => {
    const docsManifest = MANIFEST.replace(
      'alarmTemplates: [alarms/*.yaml]',
      'alarmTemplates: [alarms/*.yaml]\n  docs: [docs/**]',
    );
    // 'docs/a.yaml' là file đồng thời là thư mục của file khác; thư
    // mục khác hoa-thường gộp lặng trên Windows.
    for (const extra of [
      [
        { path: 'docs/a.yaml', data: Buffer.from('x: 1\n') },
        { path: 'docs/a.yaml/b.yaml', data: Buffer.from('y: 2\n') },
      ],
      [
        { path: 'Docs/a.md', data: Buffer.from('# a\n') },
        { path: 'docs/b.md', data: Buffer.from('# b\n') },
      ],
    ]) {
      const r = validatePackFiles(packFiles({ manifest: docsManifest, extra }));
      expect(r.ok).toBe(false);
      expect(codes(r)).toContain('PCK-E010');
    }
    // Executable/script đổi đuôi text bị chối theo magic/shebang.
    const mz = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0x20)]);
    const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(64, 0x20)]);
    for (const [path, data] of [
      ['docs/a.txt', mz],
      ['docs/a.md', elf],
      ['docs/a.yaml', mz],
      ['docs/run.txt', Buffer.from('#!/bin/sh\nrm -rf /\n')],
    ] as Array<[string, Buffer]>) {
      const r = validatePackFiles(
        packFiles({ manifest: docsManifest, extra: [{ path, data }] }),
      );
      expect(r.ok, path).toBe(false);
      expect(codes(r), path).toContain('PCK-E005');
    }
    // SVG: handler sau '/' và href không dấu nháy (pre-check thuần,
    // không cần sanitizer host).
    for (const svg of [
      '<svg/onload="alert(1)"></svg>',
      '<svg><a href=https://evil.example>x</a></svg>',
      '<svg><animate onbegin="alert(1)"/></svg>',
    ]) {
      const r = validatePackFiles(packFiles({ replace: { 'symbols/valve.svg': svg } }));
      expect(r.ok, svg).toBe(false);
      expect(codes(r), svg).toContain('PCK-E005');
    }
  });

  it('YAML/JSON hỏng PCK-E005; đường traversal/ADS/reserved PCK-E010', () => {
    expect(
      codes(validatePackFiles(packFiles({ replace: { 'alarms/valve-fault.yaml': 'id: [hỏng\n' } }))),
    ).toContain('PCK-E005');
    for (const path of ['../evil.yaml', 'a/../../evil.yaml', '/abs.yaml', 'C:/evil.yaml', 'alarms/x.yaml:stream', 'CON.yaml', 'alarms//x.yaml', 'alarms\\x.yaml']) {
      const r = validatePackFiles(
        packFiles({ extra: [{ path, data: Buffer.from('id: x\n') }] }),
      );
      expect(r.ok, path).toBe(false);
      expect(codes(r), path).toContain('PCK-E010');
    }
  });
});

// ---- Zip độc: dựng byte tay để kiểm reader ----
function rawZip(entries: Array<{
  name: string;
  data?: Buffer;
  method?: number;
  flags?: number;
  externalAttrs?: number;
  localName?: string;
  localCrcDelta?: number;
  declaredUncompressed?: number;
}>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = entry.data ?? Buffer.from('x');
    const nameBytes = Buffer.from(entry.name, 'utf8');
    const localNameBytes = Buffer.from(entry.localName ?? entry.name, 'utf8');
    const method = entry.method ?? 0;
    const flags = entry.flags ?? 0x0800;
    const crc = (0x12345678 + (entry.localCrcDelta ?? 0)) >>> 0;
    const uncompressed = entry.declaredUncompressed ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(uncompressed, 22);
    local.writeUInt16LE(localNameBytes.length, 26);
    locals.push(local, localNameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(0x12345678, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(uncompressed, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(entry.externalAttrs ?? ((0o100644 << 16) >>> 0), 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += local.length + localNameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((s, c) => s + c.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

describe('zip reader/writer', () => {
  it('writer tất định + reader đọc lại đúng byte, gỡ thư mục gốc duy nhất', () => {
    const files = packFiles();
    const zip1 = writePackZip(files);
    const zip2 = writePackZip([...files].reverse());
    expect(zip1.equals(zip2)).toBe(true);
    const loaded = loadPackZipBuffer(zip1);
    expect(loaded.ok).toBe(true);
    const nested = writePackZip(
      files.map((f) => ({ path: `acme-valves/${f.path}`, data: f.data })),
    );
    expect(loadPackZipBuffer(nested).ok).toBe(true);
  });

  it('traversal/ADS/reserved/duplicate/duplicate chuẩn hóa bị từ chối', () => {
    for (const entries of [
      [{ name: '../evil.yaml' }],
      [{ name: 'a/b.yaml:stream' }],
      [{ name: 'CON.yaml' }],
      [{ name: 'a.yaml' }, { name: 'a.yaml' }],
      [{ name: 'A.yaml' }, { name: 'a.yaml' }],
      [{ name: '/abs.yaml' }],
      [{ name: 'a\\b.yaml' }],
    ]) {
      const r = readPackZip(rawZip(entries));
      expect(r.ok, JSON.stringify(entries)).toBe(false);
    }
  });

  it('symlink mode/method lạ/mã hóa/header lệch bị từ chối', () => {
    expect(readPackZip(rawZip([{ name: 'link.yaml', externalAttrs: (0o120777 << 16) >>> 0 }])).ok).toBe(false);
    expect(readPackZip(rawZip([{ name: 'a.yaml', method: 9 }])).ok).toBe(false);
    expect(readPackZip(rawZip([{ name: 'a.yaml', flags: 0x0801 }])).ok).toBe(false);
    expect(readPackZip(rawZip([{ name: 'a.yaml', localName: 'b.yaml' }])).ok).toBe(false);
    expect(readPackZip(rawZip([{ name: 'a.yaml', localCrcDelta: 1 }])).ok).toBe(false);
  });

  it('zip-bomb: tổng khai báo lớn + tỉ lệ nén cao bị từ chối trước giải nén', () => {
    const bomb = rawZip([
      { name: 'big.yaml', data: Buffer.from('x'.repeat(1024)), declaredUncompressed: 300 * 1024 * 1024 },
    ]);
    const r = readPackZip(bomb);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]?.message).toContain('zip bomb');
    // Tỉ lệ: khai 2 MiB giải nén, nén 1 KiB (local/central khớp nhau).
    const ratio = rawZip([
      { name: 'big.yaml', data: Buffer.alloc(1024), declaredUncompressed: 2 * 1024 * 1024 },
    ]);
    expect(readPackZip(ratio).ok).toBe(false);
  });
});

describe('registry 3 nguồn + lock + atomic', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });
  async function tempRoot(): Promise<{ root: string; project: string; libraries: string }> {
    const root = await mkdtemp(join(tmpdir(), 'vcs-packs-'));
    dirs.push(root);
    const project = join(root, 'project');
    const libraries = join(root, 'libraries');
    await mkdir(project, { recursive: true });
    await mkdir(libraries, { recursive: true });
    return { root, project, libraries };
  }
  async function installTo(base: string, dest: string, files = packFiles()): Promise<void> {
    const validated = validatePackFiles(files);
    if (!validated.ok) throw new Error('fixture pack hỏng');
    await installPackFiles(validated.pack.files, base, dest);
  }

  it('ưu tiên dự án > workspace > built-in, W002 + shadowed', async () => {
    const { project, libraries } = await tempRoot();
    // workspace acme-valves 1.0.0 + project acme-valves 1.0.0 + builtin core-hmi
    await installTo(libraries, join(libraries, 'acme-valves', '1.0.0'));
    await installTo(project, join(project, 'packs', 'acme-valves'));
    const registry = await scanPackRegistry({ projectDir: project, librariesDir: libraries });
    const acme = registry.entries.filter((e) => e.id === 'acme-valves');
    expect(acme.find((e) => e.winner)?.source).toBe('project');
    expect(acme.find((e) => e.source === 'workspace')?.status).toBe('shadowed');
    expect(registry.diagnostics.map((d) => d.code)).toContain('PCK-W002');
    expect(registry.entries.filter((e) => e.source === 'builtin')).toHaveLength(8);
  });

  it('lock bật khớp hash = enabled; sửa tay hash = hash-mismatch E007; mất pack = missing W003 không rơi nguồn', async () => {
    const { project, libraries } = await tempRoot();
    await installTo(libraries, join(libraries, 'acme-valves', '1.0.0'));
    const validated = validatePackFiles(packFiles());
    if (!validated.ok) throw new Error('fixture hỏng');
    await writePacksLock(project, {
      version: 1,
      packs: [
        {
          id: 'acme-valves',
          version: '1.0.0',
          source: 'workspace',
          manifestHash: validated.pack.manifestHash,
          sumsHash: validated.pack.sumsHash,
          enabled: true,
        },
      ],
    });
    let registry = await scanPackRegistry({ projectDir: project, librariesDir: libraries });
    expect(registry.entries.find((e) => e.id === 'acme-valves')?.status).toBe('enabled');

    // Sửa tay lock hash.
    const lockPath = join(project, 'packs.lock.yaml');
    const lockText = await readFile(lockPath, 'utf8');
    await writeFile(lockPath, lockText.replace(validated.pack.manifestHash, 'b'.repeat(64)));
    registry = await scanPackRegistry({ projectDir: project, librariesDir: libraries });
    const mismatch = registry.entries.find((e) => e.id === 'acme-valves');
    expect(mismatch?.status).toBe('hash-mismatch');
    expect(registry.diagnostics.map((d) => d.code)).toContain('PCK-E007');

    // Khôi phục lock đúng rồi xóa pack workspace: missing, không enabled lặng.
    await writeFile(lockPath, lockText);
    await rm(join(libraries, 'acme-valves'), { recursive: true, force: true });
    registry = await scanPackRegistry({ projectDir: project, librariesDir: libraries });
    const missing = registry.entries.find((e) => e.id === 'acme-valves');
    expect(missing?.status).toBe('missing');
    expect(registry.diagnostics.map((d) => d.code)).toContain('PCK-W003');
  });

  it('thư mục pack chứa symlink bị từ chối khi nạp', async () => {
    const { project, libraries } = await tempRoot();
    await installTo(libraries, join(libraries, 'acme-valves', '1.0.0'));
    await symlink('/etc/hostname', join(libraries, 'acme-valves', '1.0.0', 'alarms', 'link.yaml'));
    const loaded = await loadPackDir(join(libraries, 'acme-valves', '1.0.0'));
    expect(loaded.ok).toBe(false);
    expect(codes(loaded)).toContain('PCK-E010');
    expect(project).toContain('project');
  });

  it('cài đè đích tồn tại bị chặn; swap nâng cấp lỗi validate không partial-write', async () => {
    const { project } = await tempRoot();
    const dest = join(project, 'packs', 'acme-valves');
    await installTo(project, dest);
    await expect(installTo(project, dest)).rejects.toThrow(/PCK-E008/);
    const before = await readFile(join(dest, 'pack.yaml'), 'utf8');
    // Swap với file set hỏng đường dẫn: writeFilesToDir sẽ ghi tmp rồi
    // rename — dùng file path traversal để ép lỗi giữa chừng.
    await expect(
      swapPackDir([{ path: '../evil.yaml', data: Buffer.from('x') }], project, dest),
    ).rejects.toThrow();
    expect(await readFile(join(dest, 'pack.yaml'), 'utf8')).toBe(before);
    const siblings = await import('node:fs/promises').then((m) =>
      m.readdir(join(project, 'packs')),
    );
    expect(siblings.filter((n) => n.startsWith('.vcs-pack-'))).toEqual([]);
  });

  it('diff + impact đúng file/dòng tham chiếu', () => {
    const from = validatePackFiles(packFiles());
    const to = validatePackFiles(
      packFiles({
        manifest: MANIFEST.replace('1.0.0', '1.1.0').replace('Van Acme', 'Van Acme mới'),
        replace: { 'symbols/valve.svg': SVG_OK.replace('r="18"', 'r="16"') },
        extra: [{ path: 'alarms/new.yaml', data: Buffer.from('id: acme-new\n') }],
      }),
    );
    if (!from.ok || !to.ok) throw new Error('fixture hỏng');
    const diff = diffPacks(from.pack, to.pack);
    expect(diff.added).toEqual(['alarms/new.yaml', 'SHA256SUMS'].filter((p) => p !== 'SHA256SUMS'));
    expect(diff.changed).toContain('symbols/valve.svg');
    expect(diff.changed).toContain('pack.yaml');
    expect(diff.manifestChanges.map((c) => c.field)).toContain('version');
    const impact = packImpact(to.pack, [
      { path: 'hmi/screens/main.json', text: '{\n  "symbol": "acme-valves"\n}\n', size: 30 },
      { path: 'fat/procedures/p1.yaml', text: 'pack: acme-valve-fault\n', size: 24 },
      { path: 'tags/tags.yaml', text: 'name: OTHER\n', size: 12 },
    ]);
    expect(impact).toEqual([
      { file: 'hmi/screens/main.json', line: 2, reference: 'acme-valves' },
      { file: 'fat/procedures/p1.yaml', line: 1, reference: 'acme-valve-fault' },
    ]);
  });
});

describe('tạo pack từ dự án — loại secret', () => {
  it('file hợp lệ tạo zip validate lại + cài được; secret/.env/.vcs bị từ chối E006 không lộ giá trị', () => {
    const created = createPackZip({
      id: 'my-pack',
      version: '0.1.0',
      title: { vi: 'Pack của tôi', en: 'My pack' },
      files: [
        { path: 'alarms/alarms.yaml', data: Buffer.from('id: my-alarm\n') },
        { path: 'training/scenarios/x.yaml', data: Buffer.from('id: my-scenario\n') },
      ],
    });
    expect(loadPackZipBuffer(created.zip).ok).toBe(true);
    expect(created.pack.manifest.provides.alarmTemplates).toEqual(['alarms/**']);
    expect(created.pack.manifest.provides.trainingScenarios).toEqual(['training/**']);

    const secretValue = 'hunter2-secret-value';
    for (const files of [
      [{ path: 'comms/comms.yaml', data: Buffer.from(`password: ${secretValue}\n`) }],
      [{ path: '.env', data: Buffer.from('X=1\n') }],
      [{ path: '.vcs/state.yaml', data: Buffer.from('id: x\n') }],
      [{ path: 'fixtures-real/io.yaml', data: Buffer.from('id: x\n') }],
      [{ path: 'keys/server.pem', data: Buffer.from('-----BEGIN PRIVATE KEY-----\n') }],
    ]) {
      try {
        createPackZip({
          id: 'my-pack',
          version: '0.1.0',
          title: { vi: 'x', en: 'x' },
          files,
        });
        expect.unreachable('phải từ chối');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        expect(message).toContain('PCK-E006');
        expect(message).not.toContain(secretValue);
      }
    }
  });
});

describe('8 pack built-in', () => {
  it('đủ 8 id, validate đạt, manifest parse strict', () => {
    expect([...BUILTIN_PACK_IDS].sort()).toEqual([
      'core-equipment',
      'core-hmi',
      'core-reports',
      'core-scenarios',
      'core-sequences',
      'core-training',
      'core-twin',
      'process-kit',
    ]);
    for (const pack of builtinPacks()) {
      const r = validatePackFiles(pack.files, { vcsVersion: '6.5.1' });
      expect(r.ok, pack.manifest.id).toBe(true);
      const manifestFile = pack.files.find((f) => f.path === 'pack.yaml');
      const parsed = parsePackManifestYaml(manifestFile?.data.toString('utf8') ?? '');
      expect(parsed.diagnostics, pack.manifest.id).toEqual([]);
      expect(pack.files.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('nội dung miền parse được: training scenario/actions, sequence, report template, faceplate', () => {
    const byId = new Map(builtinPacks().map((p) => [p.manifest.id, p]));
    const text = (packId: string, path: string): string =>
      byId.get(packId)?.files.find((f) => f.path === path)?.data.toString('utf8') ?? '';

    for (const path of ['training/motor-trip.yaml', 'training/fan-trip.yaml', 'training/analog-high-alarm.yaml']) {
      const r = parseTrainingScenarioYaml(text('core-training', path), path);
      expect(r.diagnostics, path).toEqual([]);
      expect(r.value?.scoring.length).toBeGreaterThanOrEqual(2);
    }
    const actions = parseTrainingActionsYaml(text('core-training', 'training/actions.yaml'));
    expect(actions.diagnostics).toEqual([]);
    expect(actions.value?.actions.length).toBe(8);

    for (const path of ['sequences/conveyor-line.yaml', 'sequences/crusher-line.yaml']) {
      const parsed: unknown = parseYaml(text('core-sequences', path));
      const r = sequenceSchema.safeParse(parsed);
      expect(r.success, path).toBe(true);
    }

    const report: unknown = parseYaml(text('core-reports', 'reports/template.yaml'));
    expect(report).toMatchObject({ id: 'core-reports', language: 'bilingual' });

    const faceplates = JSON.parse(text('core-hmi', 'faceplates/faceplates.json')) as {
      faceplates: Array<{ kind: string }>;
      memRoles: string[];
    };
    expect(faceplates.faceplates.map((f) => f.kind)).toEqual([
      'motor',
      'motor_vfd',
      'valve_onoff',
      'valve_ctrl',
      'analog',
      'pid',
      'group',
    ]);
    expect(faceplates.memRoles).toContain('hmiSetpoint');

    const catalog: unknown = parseYaml(text('core-equipment', 'equipment-models/catalog.yaml'));
    expect(catalog).toMatchObject({ kind: 'equipmentCatalog' });
    const models = (catalog as { models: Array<{ id: string }> }).models;
    expect(models).toHaveLength(9);

    const blocks: unknown = parseYaml(text('process-kit', 'process/blocks.yaml'));
    expect((blocks as { blocks: unknown[] }).blocks.length).toBeGreaterThanOrEqual(16);

    const lock = parsePacksLockYaml('version: 1\npacks: []\n');
    expect(lock.diagnostics).toEqual([]);
  });

  it('core-equipment 1.1.0 kèm DSL motor/valve; hook validateContent lỗi chặn pack (P6.5.2)', () => {
    const core = builtinPacks().find((p) => p.manifest.id === 'core-equipment');
    expect(core?.manifest.version).toBe('1.1.0');
    const paths = core?.files.map((f) => f.path) ?? [];
    expect(paths).toContain('equipment-models/motor-dol.yaml');
    expect(paths).toContain('equipment-models/valve-onoff.yaml');
    const kit = builtinPacks().find((p) => p.manifest.id === 'process-kit');
    expect(kit?.manifest.version).toBe('1.1.0');

    // Hook nội dung miền host tiêm: diagnostic error -> pack invalid
    // (validator thật @vcs/process kiểm ở server test).
    const seen: string[] = [];
    const blocked = validatePackFiles(core?.files ?? [], {
      vcsVersion: '6.5.2',
      validateContent: (files) => {
        seen.push(...files.map((f) => f.path));
        return [
          {
            code: 'PRC-E007',
            severity: 'error',
            message: 'golden lệch (test hook)',
          },
        ];
      },
    });
    expect(seen).toContain('equipment-models/motor-dol.yaml');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.diagnostics.some((d) => d.code === 'PRC-E007')).toBe(true);
    }
  });

  it('core-twin@1.0.0 synthetic: 2 GLB pin sha khóa cứng + đủ 8 behavior + internal demo (P6.6.3 Q3)', () => {
    const pack = builtinPacks().find((p) => p.manifest.id === 'core-twin');
    expect(pack?.manifest.version).toBe('1.0.0');
    expect(pack?.manifest.provides).toEqual({
      twinBehaviors: ['twin/*.yaml'],
      assets: ['twin/models/*.glb'],
    });
    const byPath = new Map((pack?.files ?? []).map((f) => [f.path, f.data]));
    // Sha khóa cứng: builder/parts đổi là test đỏ ồn ào, phải chủ đích
    // cập nhật pin trong twin.yaml + số này cùng lúc (không tự khớp).
    expect(sha256Hex(byPath.get('twin/models/sample-motor.glb') ?? Buffer.alloc(0))).toBe(
      '4f61020af779e7c62a8c19cc05205a710b25de69b522b961b6f80c80ff54c146',
    );
    expect(sha256Hex(byPath.get('twin/models/sample-pump.glb') ?? Buffer.alloc(0))).toBe(
      '8549c8c70053965c766224cd1a1f9c1e5841c8b730502842a2d3b99ca93cb9ac',
    );
    const twinYaml = byPath.get('twin/twin.yaml')?.toString('utf8') ?? '';
    expect(twinYaml).toContain('synthetic: true');
    expect(twinYaml).toContain('sha256: 4f61020af779e7c62a8c19cc05205a710b25de69b522b961b6f80c80ff54c146');
    expect(twinYaml).toContain('sha256: 8549c8c70053965c766224cd1a1f9c1e5841c8b730502842a2d3b99ca93cb9ac');
    for (const kind of [
      'rotate',
      'valve',
      'tankLevel',
      'alarmBlink',
      'translate',
      'visibility',
      'label',
      'hotspot',
    ]) {
      expect(twinYaml, kind).toContain(`kind: ${kind}`);
    }
    expect(twinYaml).toContain('id: INTERNAL_DEMO');
    expect(twinYaml).toContain('internal: true');
    expect(twinYaml).toContain('SAMPLE_RUN_FB');
    const readme = byPath.get('README.md')?.toString('utf8') ?? '';
    expect(readme).toContain('X-011');
    expect(readme).toContain('KHÔNG phải bằng chứng FAT');
    expect(validatePackFiles(pack?.files ?? [], { vcsVersion: '6.6.3' }).ok).toBe(true);
  });
});
