// Test dashboard đếm thật (P6.0.5 §6.2): số tính tay từ fixture dựng
// trong test, baseline/FAT todo/partial thật không % giả, git null khi không .git.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import { buildDashboardSummary, countProjectDefinitions } from './dashboard.js';
import { WorkspaceService, isExcludedPackagePath } from './workspace.js';

function makeProject(): { ws: string; dir: string } {
  const ws = mkdtempSync(join(tmpdir(), 'vcs-dash-'));
  const svc = new WorkspaceService(ws);
  svc.create({
    id: 'p1',
    name: 'P1',
    language: 'vi',
    seed: 1,
    stepMs: 10,
    controller: 'demo-loopback',
    template: 'empty',
  });
  const dir = join(ws, 'p1');
  // 4 tag, 1 đã gán equipment (tính tay: percent model = 25).
  writeFileSync(
    join(dir, 'tags', 'tags.yaml'),
    [
      'tags:',
      '  - { name: A, type: Bool, area: I, address: "%I0.0", controller: PLC1, equipment: M01 }',
      '  - { name: B, type: Bool, area: I, address: "%I0.1", controller: PLC1 }',
      '  - { name: C, type: Bool, area: Q, address: "%Q0.0", controller: PLC1 }',
      '  - { name: D, type: Int, area: Q, address: "%QW2", controller: PLC1 }',
      '',
    ].join('\n'),
  );
  writeFileSync(join(dir, 'plant', 'equipment.yaml'), '- id: M01\n  model: motor_dol\n- id: M02\n  model: valve\n');
  writeFileSync(join(dir, 'plc', 'OB1.scl'), 'ORGANIZATION_BLOCK OB1\nEND_ORGANIZATION_BLOCK\n');
  writeFileSync(join(dir, 'plc', 'FB.scl'), 'FUNCTION_BLOCK FB\nEND_FUNCTION_BLOCK\n');
  mkdirSync(join(dir, 'tests', 'generated'), { recursive: true });
  writeFileSync(join(dir, 'tests', 'a.test.yaml'), 'tests: []\n');
  writeFileSync(join(dir, 'tests', 'generated', 'b.test.yaml'), 'tests: []\n');
  mkdirSync(join(dir, 'hmi', 'screens'), { recursive: true });
  writeFileSync(join(dir, 'hmi', 'screens', 'overview.json'), '{}');
  writeFileSync(join(dir, 'io', 'list.csv'), 'name\nA\n');
  writeFileSync(join(dir, 'comms', 'comms.yaml'), 'modbusServers:\n  - { id: g1 }\nopcuaServers:\n  - { id: g2 }\n');
  return { ws, dir };
}

describe('countProjectDefinitions', () => {
  it('đếm đúng số tính tay', () => {
    const { dir } = makeProject();
    expect(countProjectDefinitions(dir)).toEqual({
      tags: 4,
      tagsAssignedEquipment: 1,
      equipment: 2,
      controllers: 1,
      plcFiles: 2,
      testFiles: 2,
      hmiScreens: 1,
      ioFiles: 1,
      commsGateways: 2,
    });
  });

  it('thư mục trống → mọi số 0, không ném lỗi', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-dash-empty-'));
    expect(countProjectDefinitions(dir).tags).toBe(0);
    expect(countProjectDefinitions(dir).controllers).toBe(0);
  });
});

describe('buildDashboardSummary', () => {
  it('pipeline: percent chỉ ở model (25% thật), baseline/FAT chưa có dữ liệu = todo không percent (P6.3.7)', () => {
    const { ws, dir } = makeProject();
    const summary = new WorkspaceService(ws).get('p1');
    const dash = buildDashboardSummary({ project: summary, dir, open: false });
    const model = dash.stages.find((s) => s.id === 'model');
    expect(model?.percent).toBe(25);
    expect(model?.status).toBe('partial');
    const fat = dash.stages.find((s) => s.id === 'baseline-fat');
    expect(fat?.status).toBe('todo');
    expect(fat?.phase).toBe('M6.3');
    expect(fat?.percent).toBeUndefined();
    expect(fat?.counts).toEqual({ baselines: 0, fatSessions: 0, punchOpen: 0 });
    expect(dash.git).toBeNull();
    expect(dash.todos).toContainEqual({ code: 'tags-unassigned', count: 3, route: '/p/p1/data/io' });
  });

  it('đọc audit/jobs/baseline thật từ DB khi có .vcs', () => {
    const { ws, dir } = makeProject();
    const store = openStore(dir);
    const repo = new StoreRepo(store.driver);
    repo.appendAudit({ actor: 'eng', role: 'engineer', action: 'project.opened', entity: 'p1' });
    repo.insertBaseline({
      id: 'b1',
      label: 'B1',
      created: '2026-12-19T00:00:00.000Z',
      projectHash: 'a'.repeat(64),
      locked: false,
    });
    store.close();
    const summary = new WorkspaceService(ws).get('p1');
    const dash = buildDashboardSummary({ project: summary, dir, open: false });
    expect(dash.counts.baselines).toBe(1);
    expect(dash.recentAudit[0]?.action).toBe('project.opened');
  });

  it('dự án invalid: todo project-invalid + đếm problems', () => {
    const { ws, dir } = makeProject();
    writeFileSync(join(dir, 'vcs.project.yaml'), 'schemaVersion: 1\nname: 123\n');
    const summary = new WorkspaceService(ws).get('p1');
    expect(summary.status).toBe('invalid');
    const dash = buildDashboardSummary({ project: summary, dir, open: false });
    expect(dash.todos.some((t) => t.code === 'project-invalid')).toBe(true);
    expect(dash.counts.problemsError).toBeGreaterThan(0);
  });
});

describe('isExcludedPackagePath (Q2=A)', () => {
  it('loại bí mật/.git/node_modules/fixtures-real/workspace.yaml gốc', () => {
    for (const p of [
      '.env',
      'config/.env.local',
      'prod.env',
      'auth/token.txt',
      'my-secret.yaml',
      'certs/server.pem',
      'keys/id.key',
      '.git/config',
      'node_modules/x/index.js',
      'fixtures-real/io.xlsx',
      'workspace.yaml',
    ]) {
      expect(isExcludedPackagePath(p), p).toBe(true);
    }
  });

  it('giữ file định nghĩa thường, kể cả workspace.yaml lồng sâu và .vcs khi kèm kết quả', () => {
    for (const p of ['vcs.project.yaml', 'tags/tags.yaml', 'plc/OB1.scl', 'sub/workspace.yaml', '.vcs/vcs.db']) {
      expect(isExcludedPackagePath(p), p).toBe(false);
    }
  });
});
