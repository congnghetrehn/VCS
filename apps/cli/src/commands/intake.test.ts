// Test CLI vcs intake doctor/inspect (P6.8.1): exit 0/2/3 + --json.
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildIntakeDiffPackage, clearRungHealthCache, diffIntakeSnapshots, parseIntakeSnapshot } from '@vcs/importers';
import { intakeDiffCommand, intakeDiffVerifyCommand, intakeDoctorCommand, intakeInspectCommand } from './intake.js';

const onWindows = process.platform === 'win32';

// Shebang tuyệt đối: env sidecar lọc PATH nên env node hỏng trên CI.
const FAKE_SCRIPT = `#!${process.execPath}
const cmd = process.argv[2];
if (cmd === 'doctor') {
  process.stdout.write(JSON.stringify({
    app: null, canonical_version: 1, command: 'doctor',
    formats: [{ built: true, extensions: ['plf'], id: 'tia', name: 'TIA Portal project' }],
    model_version: 1, network: false,
    parts: { comparison: true, 'cross-reference': true, drawing: true },
    roles: null, rung: '0.1.0',
    terminal: { color: false, is_terminal: false, unicode: true }, version: 1,
  }));
} else if (cmd === 'open') {
  process.stdout.write(process.env.FAKE_OPEN ?? '{}');
} else process.exit(3);
`;

describe.skipIf(onWindows)('vcs intake CLI', () => {
  let root: string;
  let sidecarDir: string;
  let archivePath: string;
  let logs: string[];
  let errors: string[];

  beforeEach(async () => {
    clearRungHealthCache();
    root = await mkdtemp(join(tmpdir(), 'vcs-cli-intake-'));
    sidecarDir = join(root, 'sidecar');
    const binDir = join(sidecarDir, `${process.platform}-${process.arch}`);
    await mkdir(binDir, { recursive: true });
    const binaryPath = join(binDir, 'rung');
    await writeFile(binaryPath, FAKE_SCRIPT, 'utf8');
    await chmod(binaryPath, 0o755);
    const bytes = Buffer.from(FAKE_SCRIPT, 'utf8');
    await writeFile(
      join(sidecarDir, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        name: 'rung',
        version: '0.1.0',
        expectedModelVersion: 1,
        expectedCanonicalVersion: 1,
        source: {
          project: 'tractian/rung',
          release: '0.1.0',
          url: 'https://github.com/tractian/rung/releases/tag/0.1.0',
          note: '',
        },
        license: {
          spdx: 'Apache-2.0',
          noticeFile: 'NOTICE.md',
          licenseFileInArchive: 'LICENSE',
          thirdPartyLicensesDirInArchive: 'licenses',
          note: '',
        },
        binaries: [
          {
            platform: process.platform,
            arch: process.arch,
            relativePath: `${process.platform}-${process.arch}/rung`,
            sizeBytes: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex'),
            archiveName: null,
            archiveSha256: null,
            verified: true,
            verifiedNote: 'fake cli test',
          },
        ],
      }),
      'utf8',
    );
    // Archive zip tối thiểu 1 entry stored (sinh tay, không phụ thuộc helper importers).
    archivePath = join(root, 'synthetic.zap21');
    await writeFile(archivePath, minimalZip());
    logs = [];
    errors = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    clearRungHealthCache();
    await rm(root, { recursive: true, force: true });
  });

  function minimalZip(): Buffer {
    const name = Buffer.from('a.txt');
    const data = Buffer.from('hello');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length + name.length, 12);
    end.writeUInt32LE(local.length + name.length + data.length, 16);
    return Buffer.concat([local, name, data, central, name, end]);
  }

  const openJson = JSON.stringify({
    command: 'open',
    counts: {
      add_ons: 0, data_types: 0, diagnostics: { error: 0, info: 1, warning: 0 },
      modules: 0, programs: 1, routines: 1, rungs: 1, tags: 1, tasks: 0, text_lines: 0,
    },
    facts: [{ label: 'Format', origin: null, source: null, value: 'TIA Portal project' }],
    fingerprint: 'b'.repeat(64),
    project: {
      controller: {
        add_ons: [], config: {}, data_types: [], description: null, modules: [],
        name: 'PLC_1', processor: null,
        programs: [{
          children: [], config: {}, declaration: null, description: null, disabled: false,
          fault_routine: null, folder: null, kind: 'organization_block', main_routine: null,
          name: 'Main',
          routines: [{
            body: { rungs: [{ comment: null, content: { text: { language: 'structured_text', lines: ['Motor_Run := TRUE;'] } },
              edit_state: null, label: null, number: 1, source_id: null, title: null }] }, config: {}, declaration: null, description: null, folder: null,
            kind: 'routine', language: 'ladder', name: 'Main', pending_edits: false,
            safety: false, signature: null, source_language: 'LAD',
          }],
          safety: false, signature: null, tags: [],
        }],
        revision: null, safety_signature: null, tags: [{ address: '%Q0.0', alias_for: null, comments: [], config: {}, constant: false,
            data_type: 'Bool', description: null, dimensions: null, external_access: null,
            initial_value: null, kind: 'base', members: [], name: 'Motor_Run',
            safety: false, usage: 'global' }], tasks: [],
      },
      diagnostics: [{
        code: 'saved-state-only', severity: 'info', message: 'saved state only',
        location: { detail: null, file: null, line: null, program: null, routine: null, rung: null },
      }],
      model_version: 1,
      source: {
        convention: 'siemens', dates: [], export: 'full', file_name: 'x.zap21',
        format: { other: 'TIA Portal project' }, omitted: { tag_values: 0, timestamps: 0 },
        properties: {}, reader: 'tia', schema_version: null, software: 'TIA Portal',
        software_version: 'V21',
      },
    },
    version: 1,
  });

  it('doctor đạt exit 0, --json parse được; thiếu manifest exit 3', async () => {
    expect(
      await intakeDoctorCommand({}, { packagedSidecarDir: sidecarDir, env: {} }),
    ).toBe(0);
    expect(logs.join('\n')).toContain('rung 0.1.0 sẵn sàng');
    logs = [];
    expect(
      await intakeDoctorCommand({ json: true }, { packagedSidecarDir: sidecarDir, env: {} }),
    ).toBe(0);
    expect((JSON.parse(logs.join('\n')) as { available: boolean }).available).toBe(true);
    clearRungHealthCache();
    expect(
      await intakeDoctorCommand({}, { packagedSidecarDir: join(root, 'trong'), env: {} }),
    ).toBe(3);
    expect(errors.join('\n')).toContain('INTAKE-E004');
  });

  it('inspect đọc được exit 0 + counts/fingerprint; --json đúng outcome', async () => {
    const opts = {
      packagedSidecarDir: sidecarDir,
      env: {},
      extraEnv: { FAKE_OPEN: openJson },
    };
    expect(await intakeInspectCommand(archivePath, {}, opts)).toBe(0);
    expect(logs.join('\n')).toContain('programs 1');
    expect(logs.join('\n')).toContain('b'.repeat(64));
    logs = [];
    expect(await intakeInspectCommand(archivePath, { json: true }, opts)).toBe(0);
    const parsed = JSON.parse(logs.join('\n')) as { outcome: string; counts: { programs: number } };
    expect(parsed.outcome).toBe('readable');
    expect(parsed.counts.programs).toBe(1);
  });

  it('file hỏng exit 2, tham số sai exit 3', async () => {
    const bad = join(root, 'bad.zap21');
    await writeFile(bad, Buffer.from('khong phai zip'));
    expect(
      await intakeInspectCommand(bad, {}, { packagedSidecarDir: sidecarDir, env: {} }),
    ).toBe(2);
    expect(errors.join('\n')).toContain('INTAKE-E005');
    expect(await intakeInspectCommand(undefined, {})).toBe(3);
    expect(await intakeInspectCommand(archivePath, { timeoutMs: 'abc' })).toBe(3);
    expect(await intakeInspectCommand(archivePath, { timeoutMs: '-5' })).toBe(3);
  });
});

describe('vcs intake diff/diff-verify P6.8.3', () => {
  function snapshotJson(fingerprint: string): string {
    const counts = {
      programs: 0, dataTypes: 0, tags: 0, routines: 0, rungs: 0, textLines: 0,
      modules: 0, tasks: 0, addOns: 0, diagnostics: { error: 0, warning: 0, info: 0 },
    };
    return JSON.stringify({
      schemaVersion: 1, fileName: 'x.zap21', fileSizeBytes: 4,
      fileSha256: 'a'.repeat(64), fingerprint, rungVersion: '0.1.0', modelVersion: 1,
      counts, facts: [], diagnostics: [],
      source: { format: 'TIA Portal project', convention: 'siemens', reader: 'tia', exportKind: 'full' },
      controller: { name: 'PLC_1' }, controllerTags: [], programs: [], dataTypes: [],
      addOns: [], tasks: [], modules: [],
      coverage: {
        counts, protectedBlocks: [],
        routinesByBody: { rungs: 0, text: 0, opaque: 0, empty: 0 },
        opaqueByReason: {}, tagsWithAddress: 0, tagsWithoutAddress: 0,
        controllerTags: 0, programTags: 0, diagnosticsByCode: {},
      },
      xref: [],
    });
  }

  it('diff hai snapshot exit 0; snapshot hỏng exit 2; thiếu tham số exit 3', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vcs-cli-diff-'));
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
      logs.push(a.map(String).join(' '));
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const left = join(root, 'left.json');
      const right = join(root, 'right.json');
      await writeFile(left, snapshotJson('a'.repeat(64)), 'utf8');
      await writeFile(right, snapshotJson('b'.repeat(64)), 'utf8');
      expect(await intakeDiffCommand(left, right)).toBe(0);
      expect(logs.join('\n')).toContain('không kết luận FAT');
      // Fingerprint khác mà model rỗng như nhau: nhãn bị chặn, không kết luận không đổi.
      expect(logs.join('\n')).toContain('advisory-insufficient-coverage');
      const bad = join(root, 'bad.json');
      await writeFile(bad, '{"x":1}', 'utf8');
      expect(await intakeDiffCommand(left, bad)).toBe(2);
      expect(await intakeDiffCommand(undefined, right)).toBe(3);
      expect(await intakeDiffCommand(left, left)).toBe(2);

      const parsedLeft = parseIntakeSnapshot(JSON.parse(snapshotJson('a'.repeat(64))) as unknown);
      const parsedRight = parseIntakeSnapshot(JSON.parse(snapshotJson('b'.repeat(64))) as unknown);
      const result = diffIntakeSnapshots(parsedLeft, parsedRight);
      if (!result.ok) throw new Error('diff fixture phải ok');
      const pkg = await buildIntakeDiffPackage(result.diff, { leftId: 'left', rightId: 'right' });
      const zipPath = join(root, 'diff.zip');
      await writeFile(zipPath, pkg.zip);
      expect(await intakeDiffVerifyCommand(zipPath)).toBe(0);
      await writeFile(zipPath, Buffer.from('hong'));
      expect(await intakeDiffVerifyCommand(zipPath)).toBe(3);
      expect(await intakeDiffVerifyCommand(undefined)).toBe(3);
    } finally {
      spy.mockRestore();
      errSpy.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
