// Test IntakeService P6.8.2: upload ghi sổ+artifact+audit, duplicate,
// rejected không ghi sổ, snapshot thiếu INTAKE-E016, remove giữ artifact,
// export CSV/XLSX.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { IntakeInspectWithViewerResult, IntakeViewerSnapshot } from '@vcs/importers';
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
    ],
    programs: [],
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
    expect(got.snapshot.controllerTags.map((t) => t.name)).toEqual(['Motor_Run', 'Start_PB']);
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
});
