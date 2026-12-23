// Test IntakeService P6.8.2: upload ghi sổ+artifact+audit, duplicate,
// rejected không ghi sổ, snapshot thiếu INTAKE-E016, remove giữ artifact,
// export CSV/XLSX.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyIntakeDiffPackage, type IntakeInspectWithViewerResult, type IntakeViewerSnapshot } from '@vcs/importers';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { IntakeService, IntakeServiceError, type IntakeInspectFn } from './intake-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function snapshot(fileSha256: string): IntakeViewerSnapshot {
  const counts = {
    programs: 1,
    dataTypes: 0,
    tags: 2,
    routines: 1,
    rungs: 1,
    textLines: 0,
    modules: 0,
    tasks: 0,
    addOns: 0,
    diagnostics: { error: 0, warning: 0, info: 0 },
  };
  return {
    schemaVersion: 1,
    fileName: 'x.zap21',
    fileSizeBytes: 4,
    fileSha256,
    archiveEntries: 1,
    fingerprint: 'f'.repeat(64),
    rungVersion: '0.1.0',
    modelVersion: 1,
    counts,
    facts: [],
    diagnostics: [],
    source: {
      format: 'TIA Portal project',
      convention: 'siemens',
      reader: 'tia',
      exportKind: 'full',
    },
    controller: { name: 'PLC_1' },
    controllerTags: [
      {
        name: 'Motor_Run',
        dataType: 'Bool',
        address: '%Q0.0',
        usage: 'global',
        kind: 'base',
        constant: false,
        safety: false,
        scope: 'controller',
        members: [],
        config: {},
      },
      {
        name: 'Start_PB',
        dataType: 'Bool',
        address: '%I0.0',
        usage: 'global',
        kind: 'base',
        constant: false,
        safety: false,
        scope: 'controller',
        members: [],
        config: {},
      },
      {
        name: 'ConflictTag',
        dataType: 'Bool',
        address: '%Q0.1',
        usage: 'global',
        kind: 'base',
        constant: false,
        safety: false,
        scope: 'controller',
        members: [],
        config: {},
      },
      {
        name: 'UdtTag',
        dataType: 'UDT_Motor',
        usage: 'global',
        kind: 'base',
        constant: false,
        safety: false,
        scope: 'controller',
        members: [],
        config: {},
      },
      {
        name: 'Speed_PV',
        dataType: 'Real',
        address: '%ID64',
        usage: 'global',
        kind: 'base',
        constant: false,
        safety: false,
        scope: 'controller',
        members: [],
        config: {},
      },
    ],
    programs: [
      {
        name: 'Main',
        kind: 'organization_block',
        safety: false,
        disabled: false,
        children: [],
        config: {},
        routines: [],
        tags: [
          {
            name: 'LocalFlag',
            dataType: 'Bool',
            usage: 'static',
            kind: 'base',
            constant: false,
            safety: false,
            scope: 'program',
            owner: 'Main',
            members: [],
            config: {},
          },
        ],
      },
    ],
    dataTypes: [],
    addOns: [],
    tasks: [],
    modules: [],
    coverage: {
      counts,
      protectedBlocks: [],
      routinesByBody: { rungs: 1, text: 0, opaque: 0, empty: 0 },
      opaqueByReason: {},
      tagsWithAddress: 2,
      tagsWithoutAddress: 0,
      controllerTags: 2,
      programTags: 0,
      diagnosticsByCode: {},
    },
    xref: [],
  };
}

async function setup(inspect?: IntakeInspectFn) {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-intake-svc-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'sources'), { recursive: true });
  mkdirSync(join(dir, 'tags'), { recursive: true });
  writeFileSync(
    join(dir, 'vcs.project.yaml'),
    [
      'schemaVersion: 1',
      'name: Intake Test',
      'language: vi',
      'seed: 1',
      'simulation: { stepMs: 100, plcScanMs: 100 }',
      'controllers:',
      '  - id: PLC1',
      '    mode: builtin',
      '    vendor: siemens',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'tags', 'tags.yaml'),
    [
      'tags:',
      '  - name: Start_PB',
      '    type: Bool',
      '    area: I',
      '    address: "%I0.0"',
      '    controller: PLC1',
      '    signal: { kind: DI }',
      '  - name: OtherOut',
      '    type: Bool',
      '    area: Q',
      '    address: "%Q0.1"',
      '    controller: PLC1',
      '    signal: { kind: DO }',
      '  - name: AbsentKept',
      '    type: Bool',
      '    area: M',
      '    address: "%M9.0"',
      '    controller: PLC1',
      '',
    ].join('\n'),
  );
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const audit: Array<{ action: string; entity: string }> = [];
  const archiveBytes = Buffer.from('zip!');
  const fileSha256 = createHash('sha256').update(archiveBytes).digest('hex');
  const tempPath = join(dir, 'upload.zap21');
  writeFileSync(tempPath, archiveBytes);
  const defaultInspect: IntakeInspectFn = () => {
    const snap = snapshot(fileSha256);
    const result: IntakeInspectWithViewerResult = {
      ok: true,
      outcome: 'readable',
      fileName: 'x.zap21',
      fileSizeBytes: 4,
      fileSha256,
      archiveEntries: 1,
      counts: snap.counts,
      facts: [],
      fingerprint: snap.fingerprint,
      protectedBlocks: 0,
      rungVersion: '0.1.0',
      modelVersion: 1,
      diagnostics: [],
      snapshot: snap,
    };
    return Promise.resolve(result);
  };
  const svc = new IntakeService({
    dir,
    artifacts,
    audit: (e) => audit.push({ action: e.action, entity: e.entity }),
    inspect: inspect ?? defaultInspect,
    now: () => new Date('2026-12-22T16:00:00.000Z'),
  });
  return { dir, svc, artifacts, audit, tempPath, fileSha256 };
}

const ENGINEER = { actor: 'engineer', role: 'engineer' as const };

describe('IntakeService P6.8.2', () => {
  it('upload: sổ plc-archive + artifact gốc/snapshot + audit; get/list khớp', async () => {
    const { dir, svc, artifacts, audit, tempPath, fileSha256 } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    expect(entry.kind).toBe('plc-archive');
    expect(entry.path).toBe(`.vcs/artifacts/${fileSha256.slice(0, 2)}/${fileSha256}`);
    expect(entry.intake?.counts.tags).toBe(2);
    expect(await artifacts.has(fileSha256)).toBe(true);
    expect(readFileSync(join(dir, 'sources', 'sources.yaml'), 'utf8')).toContain(
      'kind: plc-archive',
    );
    expect(audit.map((a) => a.action)).toEqual(['intake.uploaded']);
    const list = await svc.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.artifactsPresent).toBe(true);
    const got = await svc.get(entry.id);
    expect(got.snapshot.controllerTags.map((t) => t.name)).toContain('Motor_Run');
  });

  it('duplicate cùng file: entry mới id unique, artifact dedupe', async () => {
    const { svc, tempPath } = await setup();
    const first = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const second = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    expect(second.entry.id).not.toBe(first.entry.id);
    expect(second.entry.intake?.fingerprint).toBe(first.entry.intake?.fingerprint);
    expect(await svc.list()).toHaveLength(2);
  });

  it('rejected/sidecar-unavailable: không ghi sổ, status 422/503', async () => {
    for (const [outcome, status] of [
      ['rejected', 422],
      ['sidecar-unavailable', 503],
    ] as const) {
      const { dir, svc, tempPath } = await setup(() =>
        Promise.resolve({
          ok: false,
          outcome,
          fileName: 'x.zap21',
          fileSizeBytes: 4,
          fileSha256: '',
          diagnostics: [{ code: 'INTAKE-E008', severity: 'error', message: 'không đọc được' }],
        }),
      );
      await expect(
        svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER }),
      ).rejects.toMatchObject({ status });
      expect(existsSync(join(dir, 'sources', 'sources.yaml'))).toBe(false);
    }
  });

  it('snapshot thiếu → INTAKE-E016; remove giữ artifact + audit', async () => {
    const { svc, artifacts, audit, tempPath, fileSha256 } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const snapshotId = entry.intake?.snapshotArtifact ?? '';
    rmSync(artifacts.pathFor(snapshotId));
    await expect(svc.get(entry.id)).rejects.toBeInstanceOf(IntakeServiceError);
    await expect(svc.get(entry.id)).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'INTAKE-E016' })],
    });
    svc.remove(entry.id, ENGINEER);
    expect(await svc.list()).toEqual([]);
    expect(await artifacts.has(fileSha256)).toBe(true);
    expect(audit.map((a) => a.action)).toEqual(['intake.uploaded', 'intake.removed']);
  });

  it('export CSV/XLSX có header + tag, audit tags_exported', async () => {
    const { svc, audit, tempPath } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const csv = await svc.exportTags(entry.id, 'csv', ENGINEER);
    expect(csv.filename).toBe('x-tags.csv');
    expect(csv.bytes.toString('utf8')).toContain('scope,owner,name,type,address,usage,description');
    expect(csv.bytes.toString('utf8')).toContain('controller,,Motor_Run,Bool,%Q0.0,global,');
    const xlsx = await svc.exportTags(entry.id, 'xlsx', ENGINEER);
    expect(xlsx.bytes.subarray(0, 2).toString()).toBe('PK');
    expect(audit.filter((a) => a.action === 'intake.tags_exported')).toHaveLength(2);
  });

  it('staging preview: add/unchanged/conflict/skipped/absentKept + W005', async () => {
    const { svc, tempPath } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const preview = await svc.previewStaging(entry.id);
    const byName = new Map(preview.items.map((i) => [i.name, i.state]));
    expect(byName.get('Motor_Run')).toBe('add');
    expect(byName.get('Speed_PV')).toBe('add');
    expect(byName.get('Start_PB')).toBe('unchanged');
    expect(byName.get('ConflictTag')).toBe('conflict');
    expect(byName.get('UdtTag')).toBe('skipped');
    expect(byName.get('LocalFlag')).toBe('skipped');
    expect(preview.summary.absentKept).toBe(2);
    expect(preview.diagnostics.map((d) => d.code)).toContain('INTAKE-W005');
    expect(preview.diff).toContain('Motor_Run');
    expect(preview.tagsFile).toBe('tags/tags.yaml');
  });

  it('staging commit tick chọn: chỉ phần chọn, giữ absent, audit, idempotent preview', async () => {
    const { dir, svc, audit, tempPath } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const preview = await svc.previewStaging(entry.id);
    const result = await svc.commitStaging(entry.id, {
      selected: ['Motor_Run'],
      expectedTagsHash: preview.tagsHash,
      actor: ENGINEER,
    });
    expect(result.committed).toEqual(['Motor_Run']);
    const text = readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8');
    expect(text).toContain('Motor_Run');
    expect(text).toContain('AbsentKept');
    expect(text).not.toContain('Speed_PV');
    expect(audit.map((a) => a.action)).toContain('intake.tags_committed');
    const again = await svc.previewStaging(entry.id);
    expect(again.items.find((i) => i.name === 'Motor_Run')?.state).toBe('unchanged');
    expect(svc.entry(entry.id).targets).toContain('tags/tags.yaml');
  });

  it('staging commit chọn conflict / hash đổi → INTAKE-E017, không ghi', async () => {
    const { dir, svc, tempPath } = await setup();
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const preview = await svc.previewStaging(entry.id);
    const before = readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8');
    await expect(
      svc.commitStaging(entry.id, {
        selected: ['Motor_Run', 'ConflictTag'],
        expectedTagsHash: preview.tagsHash,
        actor: ENGINEER,
      }),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'INTAKE-E017' })] });
    await expect(
      svc.commitStaging(entry.id, {
        selected: ['Motor_Run'],
        expectedTagsHash: 'a'.repeat(64),
        actor: ENGINEER,
      }),
    ).rejects.toMatchObject({ status: 412 });
    expect(readFileSync(join(dir, 'tags', 'tags.yaml'), 'utf8')).toBe(before);
  });

  it('gate: files.tags traversal bị chặn, không ghi ngoài dự án', async () => {
    const { dir, svc, tempPath } = await setup();
    const projectPath = join(dir, 'vcs.project.yaml');
    writeFileSync(projectPath, readFileSync(projectPath, 'utf8').replace(
      'controllers:', 'files:\n  tags: ../escape-p682.yaml\ncontrollers:'));
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    await expect(svc.previewStaging(entry.id)).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'INTAKE-E017' })],
    });
    expect(existsSync(join(dir, '..', 'escape-p682.yaml'))).toBe(false);
  });

  it('gate: chồng lấn địa chỉ + lệch width không vào nhóm add', async () => {
    const sha = createHash('sha256').update(Buffer.from('zip!')).digest('hex');
    const inspect: IntakeInspectFn = () => {
      const snap = snapshot(sha);
      const mk = (name: string, dataType: string, address: string) => ({
        name, dataType, address, usage: 'global', kind: 'base',
        constant: false, safety: false, scope: 'controller' as const, members: [], config: {},
      });
      snap.controllerTags = [
        mk('A_Out', 'Bool', '%Q8.0'),
        mk('B_Out', 'Bool', '%Q8.0'),
        mk('OverlapByte', 'Byte', '%MB9'),
        mk('BadBool', 'Bool', '%IB0'),
        mk('BadReal', 'Real', '%IW64'),
        mk('BadBit', 'Bool', '%I0.8'),
      ];
      return Promise.resolve({
        ok: true, outcome: 'readable', fileName: 'x.zap21', fileSizeBytes: 4,
        fileSha256: sha, counts: snap.counts, facts: [], fingerprint: snap.fingerprint,
        protectedBlocks: 0, rungVersion: '0.1.0', modelVersion: 1, diagnostics: [], snapshot: snap,
      });
    };
    const { svc, tempPath } = await setup(inspect);
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const preview = await svc.previewStaging(entry.id);
    const byName = new Map(preview.items.map((i) => [i.name, i.state]));
    expect(byName.get('A_Out')).toBe('conflict');
    expect(byName.get('B_Out')).toBe('conflict');
    expect(byName.get('OverlapByte')).toBe('conflict');
    expect(byName.get('BadBool')).toBe('skipped');
    expect(byName.get('BadReal')).toBe('skipped');
    expect(byName.get('BadBit')).toBe('skipped');
    expect(preview.summary.add).toBe(0);
  });

  it('gate: commit rỗng bị chặn; commit thật giữ comment tags.yaml', async () => {
    const { dir, svc, tempPath } = await setup();
    const tagsPath = join(dir, 'tags', 'tags.yaml');
    writeFileSync(tagsPath, `# comment ky su\n${readFileSync(tagsPath, 'utf8')}`);
    const { entry } = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const preview = await svc.previewStaging(entry.id);
    const before = readFileSync(tagsPath, 'utf8');
    await expect(svc.commitStaging(entry.id, {
      selected: [], expectedTagsHash: preview.tagsHash, actor: ENGINEER,
    })).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'INTAKE-E017' })] });
    expect(readFileSync(tagsPath, 'utf8')).toBe(before);
    await svc.commitStaging(entry.id, {
      selected: ['Motor_Run'], expectedTagsHash: preview.tagsHash, actor: ENGINEER,
    });
    const after = readFileSync(tagsPath, 'utf8');
    expect(after).toContain('# comment ky su');
    expect(after).toContain('Motor_Run');
  });

  it('gate: CSV formula injection + filename traversal + snapshot sai schema', async () => {
    const sha = createHash('sha256').update(Buffer.from('zip!')).digest('hex');
    const inspect: IntakeInspectFn = () => {
      const snap = snapshot(sha);
      const first = snap.controllerTags[0];
      if (first !== undefined) first.description = '=cmd|calc';
      return Promise.resolve({
        ok: true, outcome: 'readable', fileName: 'x.zap21', fileSizeBytes: 4,
        fileSha256: sha, counts: snap.counts, facts: [], fingerprint: snap.fingerprint,
        protectedBlocks: 0, rungVersion: '0.1.0', modelVersion: 1, diagnostics: [], snapshot: snap,
      });
    };
    const { dir, svc, artifacts, tempPath } = await setup(inspect);
    const { entry } = await svc.upload({
      tempPath, filename: '../../evil.zap21', actor: ENGINEER,
    });
    expect(entry.name).toBe('evil.zap21');
    const csv = await svc.exportTags(entry.id, 'csv', { actor: 'wit', role: 'witness' });
    expect(csv.bytes.toString('utf8')).not.toContain(',=cmd');
    expect(csv.bytes.toString('utf8')).toContain("'=cmd");
    const bad = await artifacts.put(
      JSON.stringify({ schemaVersion: 1, fingerprint: 'f'.repeat(64), controllerTags: 'x' }),
      { kind: 'intake-snapshot', mime: 'application/json' },
    );
    const ledgerPath = join(dir, 'sources', 'sources.yaml');
    writeFileSync(ledgerPath, readFileSync(ledgerPath, 'utf8').replace(
      entry.intake?.snapshotArtifact ?? '', bad.id));
    await expect(svc.exportTags(entry.id, 'csv', { actor: 'wit', role: 'witness' }))
      .rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'INTAKE-E016' })] });
  });
});

describe('IntakeService baseline/diff P6.8.3', () => {
  it('baseline tư vấn: tạo/list/diff/export ZIP verify/audit; treo → INTAKE-E018', async () => {
    const { dir, svc, audit, tempPath } = await setup();
    const first = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });
    const second = await svc.upload({ tempPath, filename: 'x.zap21', actor: ENGINEER });

    const baseline = await svc.createBaseline({
      archiveId: first.entry.id, name: 'Baseline S3', note: 'tu van', actor: ENGINEER,
    });
    expect(baseline.fingerprint).toBe(first.entry.intake?.fingerprint);
    expect(readFileSync(join(dir, 'sources', 'sources.yaml'), 'utf8')).toContain('intakeBaselines:');
    expect(svc.listBaselines()).toEqual([{ baseline, archivePresent: true }]);

    const { diff, meta } = await svc.diffArchives({
      baselineId: baseline.id, rightId: second.entry.id,
    });
    expect(meta).toEqual({ leftId: first.entry.id, rightId: second.entry.id, baselineId: baseline.id });
    expect(diff.items).toEqual([]);
    expect(diff.label.grade).toBe('evidence-grade-advisory');
    expect(diff.limitations.join(' ')).toContain('CHƯA CHẠY');

    for (const format of ['html', 'json', 'xlsx', 'zip'] as const) {
      const out = await svc.exportDiff(
        { baselineId: baseline.id, rightId: second.entry.id }, format, ENGINEER,
      );
      expect(out.filename.endsWith(`.${format}`)).toBe(true);
      if (format === 'zip') {
        const verified = await verifyIntakeDiffPackage(out.bytes);
        expect(verified.ok).toBe(true);
        expect(verified.manifest?.baselineId).toBe(baseline.id);
      }
      if (format === 'html') expect(out.bytes.toString('utf8')).toContain('không phải bằng chứng/kết luận FAT');
    }
    expect(audit.map((a) => a.action)).toContain('intake.baseline_created');
    expect(audit.filter((a) => a.action === 'intake.diff_exported')).toHaveLength(4);

    // Gate probe: cùng archive hai phía / cả leftId+baselineId đều E018.
    await expect(
      svc.diffArchives({ leftId: first.entry.id, rightId: first.entry.id }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      svc.diffArchives({ baselineId: baseline.id, rightId: first.entry.id }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      svc.diffArchives({
        leftId: first.entry.id, baselineId: baseline.id, rightId: second.entry.id,
      }),
    ).rejects.toMatchObject({ status: 422 });

    svc.remove(first.entry.id, ENGINEER);
    expect(svc.listBaselines()[0]?.archivePresent).toBe(false);
    await expect(
      svc.diffArchives({ baselineId: baseline.id, rightId: second.entry.id }),
    ).rejects.toMatchObject({
      status: 422,
      diagnostics: [expect.objectContaining({ code: 'INTAKE-E018' })],
    });

    svc.removeBaseline(baseline.id, ENGINEER);
    expect(svc.listBaselines()).toEqual([]);
    expect(audit.map((a) => a.action)).toContain('intake.baseline_removed');
    await expect(
      svc.diffArchives({ rightId: second.entry.id }),
    ).rejects.toMatchObject({ status: 422 });
  });
});
