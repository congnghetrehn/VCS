// Test schema workspace/API P6.0.3 — @vcs/schemas.
import { describe, expect, it } from 'vitest';
import {
  createProjectBodySchema,
  dashboardSummarySchema,
  deleteProjectBodySchema,
  duplicateProjectBodySchema,
  exportProjectBodySchema,
  packageJobSchema,
  packageManifestSchema,
  projectIdSchema,
  renameProjectBodySchema,
  workspaceConfigSchema,
  workspaceInfoSchema,
} from './api.js';

const HASH = `scrypt$16384$8$1$${Buffer.from('salt').toString('base64')}$${Buffer.from('hash').toString('base64')}`;

describe('workspaceConfigSchema (P6.0.3)', () => {
  it('file cũ chỉ auth đọc nguyên vẹn', () => {
    const parsed = workspaceConfigSchema.parse({ auth: { tokens: { engineer: HASH } } });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.auth?.tokens.engineer).toBe(HASH);
    expect(parsed.projects).toBeUndefined();
  });

  it('chỉ mục dự án + lastOpened đọc được, field lạ được giữ (loose)', () => {
    const parsed = workspaceConfigSchema.parse({
      schemaVersion: 1,
      auth: { tokens: { witness: HASH } },
      projects: { 'du-an-a': { pinned: true, archived: false, lastOpenedAt: '2026-12-19T00:00:00.000Z', futureField: 1 } },
      lastOpenedProjectId: 'du-an-a',
      futureTopLevel: { x: 1 },
    }) as Record<string, unknown>;
    expect(parsed['futureTopLevel']).toEqual({ x: 1 });
    const projects = parsed['projects'] as Record<string, Record<string, unknown>>;
    expect(projects['du-an-a']?.['futureField']).toBe(1);
    expect(projects['du-an-a']?.['pinned']).toBe(true);
  });

  it('auth token thô / schemaVersion khác → từ chối', () => {
    expect(
      workspaceConfigSchema.safeParse({ auth: { tokens: { engineer: 'vcs_engineer_abc' } } }).success,
    ).toBe(false);
    expect(workspaceConfigSchema.safeParse({ schemaVersion: 2 }).success).toBe(false);
  });

  it('projects với id traversal → từ chối', () => {
    expect(
      workspaceConfigSchema.safeParse({ projects: { '../x': { archived: true } } }).success,
    ).toBe(false);
  });
});

describe('projectIdSchema', () => {
  it('id hợp lệ: chữ/số/./_/- một cấp', () => {
    for (const id of ['a', 'Du-An_1.2', 'hello-tags', 'A9']) {
      expect(projectIdSchema.safeParse(id).success, id).toBe(true);
    }
  });

  it('id traversal/tuyệt đối/ổ đĩa/rỗng → từ chối', () => {
    for (const id of ['', '..', '.', '../x', 'a/b', 'a\\b', '/abs', 'C:x', '-lead', '.hidden', 'a..b', 'có dấu']) {
      expect(projectIdSchema.safeParse(id).success, id).toBe(false);
    }
  });
});

describe('body tạo/nhân bản + workspace info', () => {
  it('create mặc định language/seed/stepMs/controller demo-loopback', () => {
    expect(createProjectBodySchema.parse({ id: 'p1', name: 'P1' })).toEqual({
      id: 'p1',
      name: 'P1',
      language: 'vi',
      seed: 1,
      stepMs: 10,
      controller: 'demo-loopback',
      template: 'empty',
    });
  });

  it('create plcScanMs < stepMs vẫn qua schema (validate ở service/loadProject)', () => {
    // Schema chỉ chặn biên cơ bản; quan hệ stepMs/plcScanMs do projectSchema
    // kiểm khi nạp — service phải từ chối trước khi ghi (test phía server).
    expect(
      createProjectBodySchema.safeParse({ id: 'p1', name: 'P1', stepMs: 20, plcScanMs: 10 }).success,
    ).toBe(true);
  });

  it('duplicate cần newId hợp lệ', () => {
    expect(duplicateProjectBodySchema.safeParse({ newId: 'p2' }).success).toBe(true);
    expect(duplicateProjectBodySchema.safeParse({ newId: '../p2' }).success).toBe(false);
    expect(duplicateProjectBodySchema.safeParse({}).success).toBe(false);
  });

  it('workspaceInfo currentProject null khi chưa mở', () => {
    expect(
      workspaceInfoSchema.safeParse({
        kind: 'workspace',
        name: 'ws',
        projectCount: 0,
        currentProject: null,
      }).success,
    ).toBe(true);
  });
});

describe('schema P6.0.5 (gói/dashboard/vòng đời)', () => {
  it('template mẫu hợp lệ, mẫu lạ bị từ chối', () => {
    for (const template of ['empty', 'io-list', 'hello-tags', 'motor-interlock', 'crusher-sequence']) {
      expect(createProjectBodySchema.safeParse({ id: 'p1', name: 'P1', template }).success, template).toBe(true);
    }
    expect(createProjectBodySchema.safeParse({ id: 'p1', name: 'P1', template: 'scada' }).success).toBe(false);
  });

  it('rename trim + không rỗng; export mặc định chỉ định nghĩa; delete cần confirmId', () => {
    expect(renameProjectBodySchema.parse({ name: '  Tên mới  ' })).toEqual({ name: 'Tên mới' });
    expect(renameProjectBodySchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(exportProjectBodySchema.parse({})).toEqual({ includeResults: false });
    expect(exportProjectBodySchema.parse({ includeResults: true })).toEqual({ includeResults: true });
    expect(deleteProjectBodySchema.safeParse({}).success).toBe(false);
    expect(deleteProjectBodySchema.parse({ confirmId: 'p1' })).toEqual({ confirmId: 'p1' });
  });

  it('manifest v1 kind project + hash 64 hex; sai version/kind/hash bị từ chối', () => {
    const manifest = {
      schemaVersion: 1,
      kind: 'project',
      projectId: 'p1',
      projectName: 'P1',
      includeResults: false,
      files: [{ path: 'vcs.project.yaml', size: 10, sha256: 'a'.repeat(64) }],
    };
    expect(packageManifestSchema.safeParse(manifest).success).toBe(true);
    expect(packageManifestSchema.safeParse({ ...manifest, schemaVersion: 2 }).success).toBe(false);
    expect(packageManifestSchema.safeParse({ ...manifest, kind: 'fat' }).success).toBe(false);
    expect(
      packageManifestSchema.safeParse({
        ...manifest,
        files: [{ path: 'x', size: 1, sha256: 'zz' }],
      }).success,
    ).toBe(false);
  });

  it('workspace.yaml giữ tombstone deletedProjects', () => {
    const parsed = workspaceConfigSchema.parse({
      schemaVersion: 1,
      deletedProjects: [
        { id: 'old', name: 'Old', deletedAt: '2026-12-19T00:00:00.000Z', deletedBy: 'eng', role: 'engineer' },
      ],
    });
    expect(parsed.deletedProjects?.[0]?.id).toBe('old');
  });

  it('dashboard summary: stage placeholder không percent vẫn hợp lệ', () => {
    const parsed = dashboardSummarySchema.safeParse({
      project: { id: 'p1', name: 'P1', status: 'ok', pinned: false, archived: false, open: false },
      open: false,
      stages: [{ id: 'baseline-fat', status: 'placeholder', counts: { baselines: 0 }, phase: 'M6.3' }],
      counts: {
        tags: 0, tagsAssignedEquipment: 0, equipment: 0, controllers: 0, plcFiles: 0,
        testFiles: 0, hmiScreens: 0, ioFiles: 0, commsGateways: 0,
        problemsError: 0, problemsWarning: 0, consistencyError: 0, consistencyWarning: 0, baselines: 0, fatSessions: 0, punchOpen: 0,
      },
      todos: [{ code: 'no-tags', route: '/p/p1/data/sources' }],
      recentAudit: [],
      recentJobs: [],
      git: null,
    });
    expect(parsed.success).toBe(true);
  });
});

describe('schema P6.0.5 bổ sung', () => {
  it('manifest files rỗng / size âm bị từ chối', () => {
    const base = {
      schemaVersion: 1, kind: 'project', projectId: 'p1', projectName: 'P1',
      includeResults: false, files: [] as unknown[],
    };
    expect(packageManifestSchema.safeParse(base).success).toBe(false);
    expect(packageManifestSchema.safeParse({
      ...base, files: [{ path: 'a', size: -1, sha256: 'a'.repeat(64) }],
    }).success).toBe(false);
  });
  it('packageJob progress ngoài 0..100 bị từ chối', () => {
    const job = {
      id: 'j1', kind: 'project.export', projectId: 'p1', state: 'running',
      progress: 101, includeResults: false, createdAt: '2026-12-19T00:00:00.000Z',
    };
    expect(packageJobSchema.safeParse(job).success).toBe(false);
    expect(packageJobSchema.safeParse({ ...job, progress: 50 }).success).toBe(true);
    // OQ-711: job done mang filename/hash; job cũ thiếu trường vẫn parse.
    const done = {
      ...job, state: 'done', progress: 100, filename: 'p1.zip',
      sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64),
    };
    expect(packageJobSchema.safeParse(done).success).toBe(true);
    expect(packageJobSchema.safeParse({ ...done, sha256: 'xyz' }).success).toBe(false);
  });
  it('dashboard percent >100 / todo code lạ bị từ chối', () => {
    const dash = {
      project: { id: 'p1', name: 'P1', status: 'ok', pinned: false, archived: false, open: false },
      open: false,
      stages: [{ id: 'model', status: 'partial', counts: {}, percent: 101 }],
      counts: {
        tags: 0, tagsAssignedEquipment: 0, equipment: 0, controllers: 0, plcFiles: 0,
        testFiles: 0, hmiScreens: 0, ioFiles: 0, commsGateways: 0,
        problemsError: 0, problemsWarning: 0, consistencyError: 0, consistencyWarning: 0, baselines: 0, fatSessions: 0, punchOpen: 0,
      },
      todos: [], recentAudit: [], recentJobs: [], git: null,
    };
    expect(dashboardSummarySchema.safeParse(dash).success).toBe(false);
    expect(dashboardSummarySchema.safeParse({
      ...dash, stages: [], todos: [{ code: 'la' }],
    }).success).toBe(false);
  });
  it('rename tên quá dài / delete confirmId rỗng bị từ chối', () => {
    expect(renameProjectBodySchema.safeParse({ name: 'x'.repeat(201) }).success).toBe(false);
    expect(deleteProjectBodySchema.safeParse({ confirmId: '' }).success).toBe(false);
  });
});
