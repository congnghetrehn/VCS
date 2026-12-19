// Test schema workspace/API P6.0.3 — @vcs/schemas.
import { describe, expect, it } from 'vitest';
import {
  createProjectBodySchema,
  duplicateProjectBodySchema,
  projectIdSchema,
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
