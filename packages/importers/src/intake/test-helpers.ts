// Helper test intake — fake sidecar rung + zip tổng hợp tự sinh (P6.8.1).
// Fake sidecar là script Node có shebang, điều khiển bằng env
// FAKE_RUNG_MODE/FAKE_RUNG_LOG/FAKE_RUNG_OPEN_JSON; ghi mỗi lần gọi vào log
// để test chứng minh "không spawn khi archive bị chặn". Không commit binary
// thật/.zap21; archive tổng hợp sinh tại chỗ trong thư mục tạm của test.

import { createHash } from 'node:crypto';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const FAKE_DOCTOR_JSON = {
  app: null,
  canonical_version: 1,
  command: 'doctor',
  formats: [
    { built: true, extensions: ['plf'], id: 'tia', name: 'TIA Portal project' },
    { built: true, extensions: ['xml', 'scl'], id: 'siemens', name: 'Siemens TIA Portal' },
  ],
  model_version: 1,
  network: false,
  parts: { comparison: true, 'cross-reference': true, drawing: true },
  roles: null,
  rung: '0.1.0',
  terminal: { color: false, is_terminal: false, unicode: true },
  version: 1,
};

/** Tag JSON đúng shape model rung 0.1.0 (mọi trường serde đều xuất hiện). */
export function fakeTagJson(overrides?: Record<string, unknown>): Record<string, unknown> {
  return {
    address: '%Q0.0',
    alias_for: null,
    comments: [],
    config: {},
    constant: false,
    data_type: 'Bool',
    description: null,
    dimensions: null,
    external_access: null,
    initial_value: null,
    kind: 'base',
    members: [],
    name: 'Motor_Run',
    safety: false,
    usage: 'global',
    ...(overrides ?? {}),
  };
}

/** Rung ladder 1 network: contact Start_PB đọc → coil Motor_Run ghi. */
export function fakeRungJson(number = 1): Record<string, unknown> {
  const operand = (text: string, access: string): Record<string, unknown> => ({
    access,
    direction: 'unknown',
    kind: 'tag',
    label: null,
    negated: false,
    pin: null,
    shown: null,
    value: { text },
  });
  const instruction = (
    mnemonic: string,
    role: string,
    symbol: unknown,
    text: string,
    access: string,
  ): Record<string, unknown> => ({
    attrs: {},
    canonical: null,
    instance: null,
    mnemonic,
    operands: [operand(text, access)],
    role,
    symbol,
  });
  return {
    comment: null,
    content: {
      ladder: {
        series: [
          {
            instruction: instruction(
              'Contact',
              'condition',
              { contact: { edge: 'none', negated: false } },
              'Start_PB',
              'read',
            ),
          },
          {
            instruction: instruction(
              'Coil',
              'action',
              { coil: { edge: 'none', latch: 'none', negated: false } },
              'Motor_Run',
              'write',
            ),
          },
        ],
      },
    },
    edit_state: null,
    label: null,
    number,
    source_id: null,
    title: null,
  };
}

/** JSON open tối thiểu đúng schema rung 0.1.0 (1 program, 0 diagnostic). */
export function fakeOpenJson(overrides?: Record<string, unknown>): Record<string, unknown> {
  return {
    command: 'open',
    counts: {
      add_ons: 0,
      data_types: 0,
      diagnostics: { error: 0, info: 0, warning: 0 },
      modules: 0,
      programs: 1,
      routines: 1,
      rungs: 1,
      tags: 2,
      tasks: 0,
      text_lines: 0,
    },
    facts: [
      { label: 'Format', origin: null, source: null, value: 'TIA Portal project' },
      { label: 'Software', origin: null, source: null, value: 'TIA Portal V21' },
    ],
    fingerprint: 'a'.repeat(64),
    project: {
      controller: {
        add_ons: [],
        config: {},
        data_types: [],
        description: null,
        modules: [],
        name: 'PLC_1',
        processor: '6ES7 511-1AL03-0AB0',
        programs: [
          {
            children: [],
            config: { Number: '1' },
            declaration: null,
            description: null,
            disabled: false,
            fault_routine: null,
            folder: null,
            kind: 'organization_block',
            main_routine: null,
            name: 'Main',
            routines: [
              {
                body: { rungs: [fakeRungJson(1)] },
                config: {},
                declaration: null,
                description: null,
                folder: null,
                kind: 'routine',
                language: 'ladder',
                name: 'Main',
                pending_edits: false,
                safety: false,
                signature: null,
                source_language: 'LAD',
              },
            ],
            safety: false,
            signature: null,
            tags: [],
          },
        ],
        revision: 'V4.1',
        safety_signature: null,
        tags: [fakeTagJson(), fakeTagJson({ address: '%I0.0', name: 'Start_PB' })],
        tasks: [],
      },
      diagnostics: [],
      model_version: 1,
      source: {
        convention: 'siemens',
        dates: [],
        export: 'full',
        file_name: 'synthetic.zap21',
        format: { other: 'TIA Portal project' },
        omitted: { tag_values: 0, timestamps: 0 },
        properties: {},
        reader: 'tia',
        schema_version: null,
        software: 'TIA Portal',
        software_version: 'V21',
      },
    },
    version: 1,
    ...(overrides ?? {}),
  };
}

// Shebang đường tuyệt đối tới node đang chạy test: env sidecar đã lọc
// PATH, `#!/usr/bin/env node` không tìm thấy node trên CI (gate P6.8.1).
const FAKE_SCRIPT = `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const mode = process.env.FAKE_RUNG_MODE ?? 'ok';
const log = process.env.FAKE_RUNG_LOG;
if (log) appendFileSync(log, JSON.stringify({ argv: process.argv.slice(2), envKeys: Object.keys(process.env).sort(), cwd: process.cwd() }) + '\\n');
const cmd = process.argv[2];
const doctor = ${JSON.stringify(FAKE_DOCTOR_JSON)};
function emit(obj) { process.stdout.write(JSON.stringify(obj)); }
if (cmd === 'doctor') {
  if (mode === 'doctor-fail') { process.stderr.write('doctor boom'); process.exit(3); }
  if (mode === 'doctor-version') { emit({ ...doctor, rung: '9.9.9' }); process.exit(0); }
  if (mode === 'doctor-model') { emit({ ...doctor, model_version: 2 }); process.exit(0); }
  if (mode === 'doctor-bad-json') { process.stdout.write('{khong phai json'); process.exit(0); }
  if (mode === 'doctor-hang') { setTimeout(() => {}, 60000); }
  else { emit(doctor); process.exit(0); }
} else if (cmd === 'open') {
  if (mode === 'open-error') {
    process.stderr.write('rung: refused synthetic\\n');
    emit({ error: { kind: 'refused', message: 'Zip archive: refused: synthetic damaged', next: null }, version: 1 });
    process.exit(2);
  }
  if (mode === 'open-error-path') {
    emit({ error: { kind: 'unsupported', message: process.argv[process.argv.length - 1] + ': Zip archive: not supported', next: null }, version: 1 });
    process.exit(2);
  }
  if (mode === 'open-unsupported') {
    emit({ error: { kind: 'unsupported', message: 'Zip archive: not supported: no controller program', next: 'rung doctor' }, version: 1 });
    process.exit(2);
  }
  if (mode === 'open-bad-schema') { emit({ command: 'open', counts: { programs: 'nhieu' } }); process.exit(0); }
  if (mode === 'open-bad-json') { process.stdout.write('khong-json'); process.exit(0); }
  if (mode === 'open-hang') { setTimeout(() => {}, 60000); }
  else if (mode === 'open-child-hang') {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    if (log) appendFileSync(log, JSON.stringify({ childPid: child.pid }) + '\\n');
    setTimeout(() => {}, 60000);
  }
  else if (mode === 'open-big-stdout') { process.stdout.write('x'.repeat(2 * 1024 * 1024), () => process.exit(0)); }
  else if (mode === 'open-big-stderr') { process.stderr.write('y'.repeat(2 * 1024 * 1024), () => process.exit(0)); }
  else if (mode === 'exit-3') { process.stderr.write('sidecar internal'); process.exit(3); }
  else {
    const openJsonPath = process.env.FAKE_RUNG_OPEN_JSON;
    if (openJsonPath) process.stdout.write(readFileSync(openJsonPath, 'utf8'));
    else emit(JSON.parse(process.env.FAKE_RUNG_OPEN_INLINE ?? '{}'));
    process.exit(0);
  }
} else {
  process.stderr.write('unknown command');
  process.exit(3);
}
`;

export interface FakeSidecar {
  dir: string;
  binaryPath: string;
  manifestPath: string;
  logPath: string;
  sha256: string;
  sizeBytes: number;
}

/** Tạo thư mục sidecar giả: manifest.json + linux-x64/rung (fake) +
 * LICENSE/licenses. Entry platform/arch theo máy đang chạy để health chọn. */
export async function makeFakeSidecar(
  root: string,
  opts?: { platform?: string; arch?: string; verified?: boolean },
): Promise<FakeSidecar> {
  const platform = opts?.platform ?? process.platform;
  const arch = opts?.arch ?? process.arch;
  const dir = join(root, 'sidecar');
  const binDir = join(dir, `${platform}-${arch}`);
  await mkdir(join(binDir, 'licenses'), { recursive: true });
  const binaryPath = join(binDir, platform === 'win32' ? 'rung.exe' : 'rung');
  await writeFile(binaryPath, FAKE_SCRIPT, 'utf8');
  await chmod(binaryPath, 0o755);
  await writeFile(join(binDir, 'LICENSE'), 'Apache License 2.0 (fake test)\n', 'utf8');
  await writeFile(join(binDir, 'licenses', 'cli.txt'), 'fake third party\n', 'utf8');
  const bytes = Buffer.from(FAKE_SCRIPT, 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const verified = opts?.verified ?? true;
  const manifest = {
    schemaVersion: 1,
    name: 'rung',
    version: '0.1.0',
    expectedModelVersion: 1,
    expectedCanonicalVersion: 1,
    source: {
      project: 'tractian/rung',
      release: '0.1.0',
      url: 'https://github.com/tractian/rung/releases/tag/0.1.0',
      note: 'fake test manifest',
    },
    license: {
      spdx: 'Apache-2.0',
      noticeFile: 'NOTICE.md',
      licenseFileInArchive: 'LICENSE',
      thirdPartyLicensesDirInArchive: 'licenses',
      note: 'fake test',
    },
    binaries: [
      {
        platform,
        arch,
        relativePath: `${platform}-${arch}/${platform === 'win32' ? 'rung.exe' : 'rung'}`,
        sizeBytes: verified ? bytes.length : null,
        sha256: verified ? sha256 : null,
        archiveName: null,
        archiveSha256: null,
        verified,
        verifiedNote: verified ? 'fake test verified' : 'fake test chua verify',
      },
    ],
  };
  const manifestPath = join(dir, 'manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(join(dir, 'NOTICE.md'), '# NOTICE\ntractian/rung Apache-2.0\n', 'utf8');
  return {
    dir,
    binaryPath,
    manifestPath,
    logPath: join(root, 'fake-rung.log'),
    sha256,
    sizeBytes: bytes.length,
  };
}

// ------------------------------------------------------------ zip builder

export interface ZipEntrySpec {
  name: string;
  data?: Buffer;
  /** Method nén: 0 stored, 8 deflate (data phải là dữ liệu đã nén nếu 8). */
  method?: number;
  /** External attributes (unix mode ở 16 bit cao). */
  externalAttrs?: number;
  /** General purpose bit flag (bit 0 = mã hóa). */
  flags?: number;
  /** Khai báo kích thước giải nén khác thật (giả lập zip bomb). */
  declaredUncompressed?: number;
  declaredCompressed?: number;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

export function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Sinh zip tối thiểu (stored) tự chứa, kiểm soát được từng trường central
 * directory để giả lập traversal/trùng/symlink/mã hóa/zip bomb. */
export function buildZip(entries: ZipEntrySpec[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = entry.data ?? Buffer.alloc(0);
    const method = entry.method ?? 0;
    const flags = entry.flags ?? 0x0800; // UTF-8 filename
    const crc = crc32(data);
    const compressed = entry.declaredCompressed ?? data.length;
    const uncompressed = entry.declaredUncompressed ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed, 18);
    local.writeUInt32LE(uncompressed, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // version made by: Unix
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed, 20);
    central.writeUInt32LE(uncompressed, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((entry.externalAttrs ?? 0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centralSize = centralParts.reduce((n, p) => n + p.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}
