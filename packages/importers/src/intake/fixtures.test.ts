// Test fixture intake P6.8.1: recorded S10 + archive tổng hợp + binary
// thật (env-gated) + path khoảng trắng/Unicode. Không commit .zap21.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { preflightArchive } from './archive-guard.js';
import { inspectArchive } from './inspect.js';
import { clearRungHealthCache, getRungHealth } from './rung-manifest.js';
import {
  buildZip,
  fakeRungJson,
  fakeTagJson,
  makeFakeSidecar,
  type FakeSidecar,
} from './test-helpers.js';
import recorded from './fixtures/s10-recorded.json' with { type: 'json' };

const onWindows = process.platform === 'win32';

interface RecordedSample {
  id: string;
  fileName: string;
  counts: {
    programs: number;
    dataTypes: number;
    tags: number;
    routines: number;
    rungs: number;
    textLines: number;
    diagnostics: { error: number; warning: number; info: number };
  };
  fingerprint: string;
  protectedBlocks: number;
  facts: { label: string; value: string }[];
  diagnostics: {
    code: string;
    severity: string;
    message: string;
    program: string | null;
  }[];
}

/** Dựng JSON open đúng schema rung từ recorded summary S10 (fake phát lại).
 * Programs/routines/data_types/tags/rungs/diagnostics đủ số đếm để qua
 * đối chiếu chéo counts của mapRungOpen; không logic thật. */
function recordedOpenJson(sample: RecordedSample): Record<string, unknown> {
  // Rungs ghi vào routine ladder đầu tiên (program protected không có rungs).
  const firstLadderProgram = sample.protectedBlocks > 0 ? 1 : 0;
  const programs = Array.from({ length: sample.counts.programs }, (_, i) => {
    const hasRoutine = i < sample.counts.routines;
    const isProtected = sample.protectedBlocks > 0 && i === 0;
    return {
      children: [],
      config: { Number: String(i + 1) },
      declaration: null,
      description: null,
      disabled: false,
      fault_routine: null,
      folder: null,
      kind: isProtected ? 'function_block' : 'organization_block',
      main_routine: null,
      name: isProtected ? 'FB_K3_Protected' : `Program_${String(i + 1)}`,
      routines: hasRoutine
        ? [
            {
              body: isProtected
                ? { opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'opaque' } }
                : {
                    rungs: Array.from(
                      { length: i === firstLadderProgram ? sample.counts.rungs : 0 },
                      (_, r) => fakeRungJson(r + 1),
                    ),
                  },
              config: {},
              declaration: null,
              description: null,
              folder: null,
              kind: 'routine',
              language: isProtected ? 'structured_text' : 'ladder',
              name: isProtected ? 'FB_K3_Protected' : `Program_${String(i + 1)}`,
              pending_edits: false,
              safety: false,
              signature: null,
              source_language: isProtected ? 'SCL' : 'LAD',
            },
          ]
        : [],
      safety: false,
      signature: null,
      tags: [],
    };
  });
  return {
    command: 'open',
    counts: {
      add_ons: 0,
      data_types: sample.counts.dataTypes,
      diagnostics: sample.counts.diagnostics,
      modules: 0,
      programs: sample.counts.programs,
      routines: sample.counts.routines,
      rungs: sample.counts.rungs,
      tags: sample.counts.tags,
      tasks: 0,
      text_lines: sample.counts.textLines,
    },
    facts: sample.facts.map((f) => ({ ...f, origin: null, source: null })),
    fingerprint: sample.fingerprint,
    project: {
      controller: {
        add_ons: [],
        config: {},
        data_types: Array.from({ length: sample.counts.dataTypes }, (_, i) => ({
          base_type: null,
          config: {},
          declaration: null,
          description: null,
          kind: 'struct',
          members: [],
          name: `UDT_${String(i + 1)}`,
          safety: false,
        })),
        description: null,
        modules: [],
        name: 'PLC_1',
        processor: '6ES7 511-1AL03-0AB0',
        programs,
        revision: 'V4.1',
        safety_signature: null,
        tags: Array.from({ length: sample.counts.tags }, (_, t) =>
          fakeTagJson({ address: null, name: `Tag_${String(t + 1)}` }),
        ),
        tasks: [],
      },
      diagnostics: sample.diagnostics.map((d) => ({
        code: d.code,
        severity: d.severity,
        message: d.message,
        location: {
          detail: null,
          file: null,
          line: null,
          program: d.program,
          routine: d.program,
          rung: null,
        },
      })),
      model_version: 1,
      source: {
        convention: 'siemens',
        dates: [],
        export: 'full',
        file_name: sample.fileName,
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
  };
}

describe.skipIf(onWindows)('fixture recorded S10 qua fake sidecar', () => {
  let root: string;
  let fake: FakeSidecar;
  beforeEach(async () => {
    clearRungHealthCache();
    root = await mkdtemp(join(tmpdir(), 'vcs-intake-fixture-'));
    fake = await makeFakeSidecar(root);
  });
  afterEach(async () => {
    clearRungHealthCache();
    await rm(root, { recursive: true, force: true });
  });

  it.each(recorded.samples as RecordedSample[])(
    '$id: counts/diagnostics/fingerprint đúng số S10, hai lần giống hệt',
    async (sample) => {
      const archivePath = join(root, sample.fileName);
      await writeFile(
        archivePath,
        buildZip([{ name: 'Program blocks/Main.xml', data: Buffer.from('<Main/>') }]),
      );
      const openPath = join(root, `${sample.id}-open.json`);
      await writeFile(openPath, JSON.stringify(recordedOpenJson(sample)), 'utf8');
      const opts = {
        packagedSidecarDir: fake.dir,
        env: {},
        extraEnv: { FAKE_RUNG_LOG: fake.logPath, FAKE_RUNG_OPEN_JSON: openPath },
      };
      const first = await inspectArchive(archivePath, opts);
      expect(first.ok).toBe(true);
      expect(first.counts).toEqual({
        programs: sample.counts.programs,
        dataTypes: sample.counts.dataTypes,
        tags: sample.counts.tags,
        routines: sample.counts.routines,
        rungs: sample.counts.rungs,
        textLines: sample.counts.textLines,
        modules: 0,
        tasks: 0,
        addOns: 0,
        diagnostics: sample.counts.diagnostics,
      });
      expect(first.fingerprint).toBe(sample.fingerprint);
      expect(first.protectedBlocks).toBe(sample.protectedBlocks);
      expect(first.facts).toEqual(sample.facts);
      const second = await inspectArchive(archivePath, opts);
      expect(second).toEqual(first);
    },
  );

  it('probe: đúng 1 protected opaque + INTAKE-W001/W002, không lộ logic', async () => {
    const sample = (recorded.samples as RecordedSample[])[1] as RecordedSample;
    const archivePath = join(root, sample.fileName);
    await writeFile(archivePath, buildZip([{ name: 'a.xml', data: Buffer.from('<x/>') }]));
    const openPath = join(root, 'probe-open.json');
    await writeFile(openPath, JSON.stringify(recordedOpenJson(sample)), 'utf8');
    const result = await inspectArchive(archivePath, {
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_OPEN_JSON: openPath },
    });
    expect(result.protectedBlocks).toBe(1);
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      'INTAKE-W001',
      'INTAKE-W002',
      'INTAKE-W001',
    ]);
    expect(JSON.stringify(result)).not.toContain('opaque":{"kind"');
  });

  it('đổi tên .zap21 → .zip vẫn inspect; cắt ngắn bị từ chối không spawn', async () => {
    const sample = (recorded.samples as RecordedSample[])[0] as RecordedSample;
    const zip = buildZip([{ name: 'a.xml', data: Buffer.from('<x/>') }]);
    const renamed = join(root, 'renamed.zip');
    await writeFile(renamed, zip);
    const openPath = join(root, 's3-open.json');
    await writeFile(openPath, JSON.stringify(recordedOpenJson(sample)), 'utf8');
    const ok = await inspectArchive(renamed, {
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath, FAKE_RUNG_OPEN_JSON: openPath },
    });
    expect(ok.ok).toBe(true);
    const logAfterOk = await readFile(fake.logPath, 'utf8');
    const truncated = join(root, 'truncated.zap21');
    await writeFile(truncated, zip.subarray(0, Math.floor(zip.length / 2)));
    const rejected = await inspectArchive(truncated, {
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_LOG: fake.logPath, FAKE_RUNG_OPEN_JSON: openPath },
    });
    expect(rejected.outcome).toBe('rejected');
    expect(await readFile(fake.logPath, 'utf8')).toBe(logAfterOk);
  });

  it('path thư mục khoảng trắng + Unicode inspect được (Windows path)', async () => {
    const dir = join(root, 'thư mục có khoảng trắng', 'dự án tiếng Việt');
    await mkdir(dir, { recursive: true });
    const archivePath = join(dir, 'archive dự án.zap21');
    await writeFile(archivePath, buildZip([{ name: 'a.xml', data: Buffer.from('<x/>') }]));
    const sample = (recorded.samples as RecordedSample[])[0] as RecordedSample;
    const openPath = join(root, 'open.json');
    await writeFile(openPath, JSON.stringify(recordedOpenJson(sample)), 'utf8');
    const result = await inspectArchive(archivePath, {
      packagedSidecarDir: fake.dir,
      env: {},
      extraEnv: { FAKE_RUNG_OPEN_JSON: openPath },
    });
    expect(result.ok).toBe(true);
    expect(result.fileName).toBe('archive dự án.zap21');
  });
});

describe('archive tổng hợp + path Unicode (mọi nền tảng gồm Windows)', () => {
  it('preflight path khoảng trắng/Unicode + entry Unicode hợp lệ', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vcs intake unicode '));
    try {
      const dir = join(root, 'dự án');
      await mkdir(dir, { recursive: true });
      const path = join(dir, 'tệp archive.zip');
      await writeFile(
        path,
        buildZip([{ name: 'Chương trình/Main.xml', data: Buffer.from('<Main/>') }]),
      );
      const result = await preflightArchive(path);
      expect(result.ok).toBe(true);
      expect(result.entries[0]?.name).toBe('Chương trình/Main.xml');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// Binary thật: chỉ chạy khi kit/CI đặt VCS_RUNG_BIN_TEST (hoặc VCS_RUNG_BIN)
// trỏ binary rung 0.1.0 đã verify khớp manifest. Thiếu → skip tường minh,
// ghi CHƯA CHẠY trong báo cáo phase, không giả xanh.
const REAL_BINARY = process.env['VCS_RUNG_BIN_TEST'] ?? process.env['VCS_RUNG_BIN'];
describe.skipIf(REAL_BINARY === undefined || REAL_BINARY === '')(
  'binary rung thật đã verify (VCS_RUNG_BIN_TEST)',
  () => {
    it('doctor đạt + inspect zip tổng hợp bị rung từ chối rõ (exit 2 phía rung)', async () => {
      clearRungHealthCache();
      const health = await getRungHealth({ env: { VCS_RUNG_BIN: REAL_BINARY } });
      expect(health.available, JSON.stringify(health.diagnostics)).toBe(true);
      expect(health.doctorVersion).toBe('0.1.0');
      const root = await mkdtemp(join(tmpdir(), 'vcs-intake-real-'));
      try {
        const archivePath = join(root, 'synthetic.zap21');
        await writeFile(archivePath, buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]));
        const result = await inspectArchive(archivePath, {
          env: { VCS_RUNG_BIN: REAL_BINARY },
        });
        // Zip tổng hợp không chứa chương trình PLC: rung thật từ chối
        // unsupported/refused → rejected INTAKE-E008, không crash/treo.
        expect(result.outcome).toBe('rejected');
        expect(result.diagnostics.some((d) => d.code === 'INTAKE-E008')).toBe(true);
      } finally {
        clearRungHealthCache();
        await rm(root, { recursive: true, force: true });
      }
    });
  },
);
