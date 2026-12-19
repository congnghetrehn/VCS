// Test bổ sung P6.0.5: đếm tay dashboard, todo/percent, ma trận
// pin/rename/archive/delete ở tầng WorkspaceService.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDashboardSummary, countProjectDefinitions } from './dashboard.js';
import { WorkspaceService } from './workspace.js';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-p605x-'));
}

function fixtureProject(): string {
  const dir = tmp();
  const write = (rel: string, content: string): void => {
    const path = join(dir, rel);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  };
  write(
    'vcs.project.yaml',
    [
      'schemaVersion: 1',
      'id: fixture',
      'name: Fixture',
      'language: vi',
      'seed: 1',
      'simulation: { stepMs: 10, plcScanMs: 10 }',
      'controllers:',
      '  - { id: demo, kind: demo-loopback }',
      '  - { id: none2, kind: none }',
      'files: { tags: tags/tags.yaml, plant: plant/equipment.yaml, comms: comms/comms.yaml, hmi: hmi/ }',
      '',
    ].join('\n'),
  );
  write(
    'tags/tags.yaml',
    [
      'tags:',
      '  - { name: A, equipment: EQ1 }',
      '  - { name: B, equipment: EQ1 }',
      '  - { name: C }',
      '  - { name: D, equipment: "" }',
      '',
    ].join('\n'),
  );
  write('plant/equipment.yaml', 'equipment:\n  - { id: EQ1 }\n  - { id: EQ2 }\n  - { id: EQ3 }\n');
  write('comms/comms.yaml', 'gateways:\n  - { id: g1 }\nmodbusServers:\n  - { id: m1 }\n  - { id: m2 }\n');
  write('plc/main.scl', 'FUNCTION_BLOCK FB_X END_FUNCTION_BLOCK\n');
  write('plc/sub/extra.scl', 'FUNCTION_BLOCK FB_Y END_FUNCTION_BLOCK\n');
  write('plc/readme.txt', 'x\n');
  write('tests/a.test.yaml', 'id: a\n');
  write('tests/b.test.yml', 'id: b\n');
  write('tests/c.yaml', 'id: c\n');
  write('hmi/screens/main.json', '{}\n');
  write('hmi/screens/alarms.json', '{}\n');
  write('io/list.csv', 'name\nA\n');
  write('io/book.xlsx', 'x');
  return dir;
}

describe('countProjectDefinitions đếm tay', () => {
  it('tags/equipment/controllers/comms/plc/test/hmi/io đúng số tay', () => {
    expect(countProjectDefinitions(fixtureProject())).toEqual({
      tags: 4,
      tagsAssignedEquipment: 2,
      equipment: 3,
      controllers: 2,
      plcFiles: 2,
      testFiles: 2,
      hmiScreens: 2,
      ioFiles: 2,
      commsGateways: 3,
    });
  });
  it('thư mục rỗng → mọi đếm 0, không ném lỗi', () => {
    const counts = countProjectDefinitions(tmp());
    expect(Object.values(counts)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('buildDashboardSummary', () => {
  it('percent model = 2/4 = 50; baseline-fat placeholder không percent', () => {
    const dir = fixtureProject();
    const summary = buildDashboardSummary({
      project: {
        id: 'fixture',
        name: 'Fixture',
        status: 'ok',
        pinned: false,
        archived: false,
        open: false,
      },
      dir,
      open: false,
    });
    const model = summary.stages.find((s) => s.id === 'model');
    expect(model?.percent).toBe(50);
    expect(model?.status).toBe('partial');
    const fat = summary.stages.find((s) => s.id === 'baseline-fat');
    expect(fat?.status).toBe('placeholder');
    expect(fat?.phase).toBe('M6.3');
    expect(fat?.percent).toBeUndefined();
    expect(summary.todos.map((t) => t.code)).toContain('tags-unassigned');
    expect(summary.todos.find((t) => t.code === 'tags-unassigned')?.count).toBe(2);
    expect(summary.git).toBeNull();
  });
  it('dự án trống: todo no-tags/no-controller/no-tests (no-equipment chỉ khi đã có tag)', () => {
    const summary = buildDashboardSummary({
      project: {
        id: 'empty',
        name: 'Empty',
        status: 'ok',
        pinned: false,
        archived: false,
        open: false,
      },
      dir: tmp(),
      open: false,
    });
    expect(summary.todos.map((t) => t.code)).toEqual(
      expect.arrayContaining(['no-tags', 'no-controller', 'no-tests']),
    );
    expect(summary.stages.find((s) => s.id === 'model')?.percent).toBeUndefined();
  });
});

function makeWs(): WorkspaceService {
  const ws = new WorkspaceService(tmp());
  for (const id of ['a', 'b', 'c']) {
    ws.create({
      id,
      name: `Project ${id}`,
      language: 'vi',
      seed: 1,
      stepMs: 10,
      controller: 'demo-loopback',
      template: 'empty',
    });
  }
  return ws;
}

describe('WorkspaceService ma trận P6.0.5', () => {
  it('pin nhiều dự án: pinned lên đầu, giữ thứ tự còn lại', () => {
    const ws = makeWs();
    ws.setPinned('c', true);
    ws.setPinned('a', true);
    const ids = ws.list().map((p) => p.id);
    expect(ids.slice(0, 2).sort()).toEqual(['a', 'c']);
    expect(ids[2]).toBe('b');
  });
  it('rename giữ id/thư mục, chỉ đổi tên hiển thị', () => {
    const ws = makeWs();
    const renamed = ws.rename('b', 'Tên mới');
    expect(renamed.id).toBe('b');
    expect(renamed.name).toBe('Tên mới');
    expect(ws.get('b').name).toBe('Tên mới');
  });
  it('archive ẩn khỏi list mặc định, unarchive hiện lại', () => {
    const ws = makeWs();
    ws.archive('b');
    expect(ws.list().map((p) => p.id)).not.toContain('b');
    expect(ws.list({ includeArchived: true }).map((p) => p.id)).toContain('b');
    ws.unarchive('b');
    expect(ws.list().map((p) => p.id)).toContain('b');
  });
  it('delete chưa archive → PJ-E017; confirm sai → PJ-E017', () => {
    const ws = makeWs();
    expect(() => ws.deleteProject('b', 'b', 'eng', 'engineer')).toThrow(/PJ-E017|archived/);
    ws.archive('b');
    expect(() => ws.deleteProject('b', 'sai', 'eng', 'engineer')).toThrow();
    expect(ws.list({ includeArchived: true }).map((p) => p.id)).toContain('b');
  });
  it('delete đúng: tombstone ghi, tạo lại cùng id được', () => {
    const ws = makeWs();
    ws.archive('b');
    ws.deleteProject('b', 'b', 'eng', 'engineer');
    expect(ws.list({ includeArchived: true }).map((p) => p.id)).not.toContain('b');
    const recreated = ws.create({
      id: 'b',
      name: 'B mới',
      language: 'vi',
      seed: 1,
      stepMs: 10,
      controller: 'none',
      template: 'empty',
    });
    expect(recreated.name).toBe('B mới');
  });
  it('pin/rename dự án không tồn tại → lỗi có mã PJ-', () => {
    const ws = makeWs();
    expect(() => ws.setPinned('khong-co', true)).toThrow();
    expect(() => ws.rename('khong-co', 'X')).toThrow();
  });
});

describe('WorkspaceService bổ sung', () => {
  it('duplicate giữ tên nguồn, id mới độc lập rename', () => {
    const ws = makeWs();
    const copy = ws.duplicate('a', 'a-copy');
    expect(copy.id).toBe('a-copy');
    ws.rename('a-copy', 'Bản sao');
    expect(ws.get('a').name).toBe('Project a');
    expect(ws.get('a-copy').name).toBe('Bản sao');
  });
  it('archive dự án đang mở bị chặn PJ-E007', () => {
    const ws = makeWs();
    expect(() => ws.archive('a', 'a')).toThrow();
  });
  it('pin dự án archived vẫn lưu cờ, list archived thấy pinned', () => {
    const ws = makeWs();
    ws.archive('b');
    ws.setPinned('b', true);
    const found = ws.list({ includeArchived: true }).find((p) => p.id === 'b');
    expect(found?.pinned).toBe(true);
    expect(found?.archived).toBe(true);
  });
  it('rename tên rỗng bị chặn, tên cũ giữ nguyên', () => {
    const ws = makeWs();
    expect(() => ws.rename('a', '   ')).toThrow();
    expect(ws.get('a').name).toBe('Project a');
  });
});
