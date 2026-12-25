// Test WorkspaceService (P6.0.3) — nhận diện/list/create/duplicate/archive.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadProject, nodeFS } from '@vcs/project';
import { WorkspaceError, WorkspaceService } from './workspace.js';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-ws-'));
}

function writeProject(dir: string, name: string, extra = ''): void {
  mkdirSync(join(dir, 'tags'), { recursive: true });
  writeFileSync(
    join(dir, 'vcs.project.yaml'),
    `schemaVersion: 1\nname: ${name}\nlanguage: vi\nseed: 1\nsimulation: { stepMs: 10, plcScanMs: 10 }\ncontrollers: []\n${extra}`,
    'utf8',
  );
  writeFileSync(join(dir, 'tags', 'tags.yaml'), 'tags: []\n', 'utf8');
}

function expectWsError(fn: () => unknown, code: string, status: number): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(WorkspaceError);
    expect((err as WorkspaceError).diagnostic.code).toBe(code);
    expect((err as WorkspaceError).status).toBe(status);
    return;
  }
  throw new Error(`kỳ vọng WorkspaceError ${code}`);
}

const HASH = `scrypt$16384$8$1$${Buffer.from('salt').toString('base64')}$${Buffer.from('hash').toString('base64')}`;

describe('nhận diện workspace/project (3.1)', () => {
  it('thư mục có vcs.project.yaml → project ngầm một dự án', () => {
    const dir = tmp();
    writeProject(dir, 'Solo');
    const ws = new WorkspaceService(dir);
    expect(ws.kind).toBe('project');
    const list = ws.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('Solo');
    expect(list[0]?.status).toBe('ok');
  });

  it('cả vcs.project.yaml lẫn workspace.yaml → ưu tiên project, auth đọc được', () => {
    const dir = tmp();
    writeProject(dir, 'Solo');
    writeFileSync(join(dir, 'workspace.yaml'), `schemaVersion: 1\nauth:\n  tokens:\n    engineer: ${HASH}\n`, 'utf8');
    const ws = new WorkspaceService(dir);
    expect(ws.kind).toBe('project');
    expect(ws.tokenHashes().engineer).toBe(HASH);
  });

  it('workspace.yaml + dự án con → workspace, list đủ dự án', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeProject(join(dir, 'b'), 'B');
    writeFileSync(join(dir, 'workspace.yaml'), 'schemaVersion: 1\nprojects: {}\n', 'utf8');
    const ws = new WorkspaceService(dir);
    expect(ws.kind).toBe('workspace');
    expect(ws.list().map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('không workspace.yaml nhưng có dự án con → workspace, tạo workspace.yaml', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    const ws = new WorkspaceService(dir);
    expect(ws.kind).toBe('workspace');
    expect(existsSync(join(dir, 'workspace.yaml'))).toBe(true);
    expect(ws.list().map((p) => p.id)).toEqual(['a']);
  });

  it('thư mục trống → workspace rỗng + workspace.yaml tối thiểu, không lỗi', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    expect(ws.kind).toBe('workspace');
    expect(ws.list()).toEqual([]);
    expect(readFileSync(join(dir, 'workspace.yaml'), 'utf8')).toContain('schemaVersion: 1');
  });

  it('thư mục không tồn tại → PJ-E004', () => {
    expectWsError(() => new WorkspaceService(join(tmp(), 'khong-co')), 'PJ-E004', 404);
  });

  it('workspace.yaml sai schema chỉ mục → PJ-E009 dừng ồn ào', () => {
    const dir = tmp();
    writeFileSync(join(dir, 'workspace.yaml'), 'schemaVersion: 1\nprojects:\n  a: { archived: "yes-please" }\n', 'utf8');
    expectWsError(() => new WorkspaceService(dir), 'PJ-E009', 500);
  });

  it('workspace.yaml auth token thô → AUTH-E004 như P6.0.2', () => {
    const dir = tmp();
    writeFileSync(join(dir, 'workspace.yaml'), 'schemaVersion: 1\nauth:\n  tokens:\n    engineer: vcs_engineer_abc\n', 'utf8');
    expectWsError(() => new WorkspaceService(dir), 'AUTH-E004', 500);
  });
});

describe('list', () => {
  it('dự án invalid là entry lỗi, không sập danh sách', () => {
    const dir = tmp();
    writeProject(join(dir, 'good'), 'Good');
    mkdirSync(join(dir, 'bad'), { recursive: true });
    writeFileSync(join(dir, 'bad', 'vcs.project.yaml'), 'schemaVersion: 1\nname: [unclosed\n', 'utf8');
    const ws = new WorkspaceService(dir);
    const list = ws.list();
    expect(list.map((p) => p.id)).toEqual(['bad', 'good']);
    expect(list.find((p) => p.id === 'bad')?.status).toBe('invalid');
    expect(list.find((p) => p.id === 'bad')?.diagnostics?.length).toBeGreaterThan(0);
    expect(list.find((p) => p.id === 'good')?.status).toBe('ok');
  });

  it('list không tạo .vcs/ trong dự án', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    const ws = new WorkspaceService(dir);
    ws.list();
    expect(existsSync(join(dir, 'a', '.vcs'))).toBe(false);
  });

  it('thư mục con không có vcs.project.yaml bị bỏ qua', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    mkdirSync(join(dir, 'random'), { recursive: true });
    writeFileSync(join(dir, 'random', 'readme.txt'), 'x', 'utf8');
    expect(new WorkspaceService(dir).list().map((p) => p.id)).toEqual(['a']);
  });

  it('pinned lên đầu, còn lại theo id; open đánh dấu đúng', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeProject(join(dir, 'b'), 'B');
    writeFileSync(
      join(dir, 'workspace.yaml'),
      'schemaVersion: 1\nprojects:\n  b: { pinned: true }\n',
      'utf8',
    );
    const list = new WorkspaceService(dir).list({ openId: 'a' });
    expect(list.map((p) => p.id)).toEqual(['b', 'a']);
    expect(list.find((p) => p.id === 'a')?.open).toBe(true);
    expect(list.find((p) => p.id === 'b')?.pinned).toBe(true);
  });

  it('symlink dự án thoát root → entry invalid PJ-E006 + resolve bị từ chối', () => {
    const outside = tmp();
    writeProject(outside, 'Outside');
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    symlinkSync(outside, join(dir, 'escape'), 'junction');
    const ws = new WorkspaceService(dir);
    const entry = ws.list().find((p) => p.id === 'escape');
    expect(entry?.status).toBe('invalid');
    expect(entry?.diagnostics?.[0]?.code).toBe('PJ-E006');
    expectWsError(() => ws.resolveProjectDir('escape'), 'PJ-E006', 400);
  });
});

describe('id / traversal', () => {
  it('id traversal/tuyệt đối/ổ đĩa → PJ-E006', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    const ws = new WorkspaceService(dir);
    for (const id of ['../a', '..', '/abs', 'C:a', 'a/b', 'a\\b', '']) {
      expectWsError(() => ws.resolveProjectDir(id), 'PJ-E006', 400);
    }
  });

  it('id không tồn tại → PJ-E004 404', () => {
    const ws = new WorkspaceService(tmp());
    expectWsError(() => ws.resolveProjectDir('khong-co'), 'PJ-E004', 404);
    expectWsError(() => ws.get('khong-co'), 'PJ-E004', 404);
  });
});

describe('create', () => {
  it('scaffold demo-loopback mở/load được ngay', async () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    const summary = ws.create({
      id: 'p1',
      name: 'P1',
      language: 'vi',
      seed: 7,
      stepMs: 10,
      controller: 'demo-loopback',
      template: 'empty',
    });
    expect(summary.status).toBe('ok');
    for (const sub of ['tags', 'plant', 'plc', 'tests', 'hmi', 'io', 'comms']) {
      expect(existsSync(join(dir, 'p1', sub)), sub).toBe(true);
    }
    const model = await loadProject(nodeFS(join(dir, 'p1')));
    expect(model.valid).toBe(true);
    expect(model.config.name).toBe('P1');
    expect(model.config.seed).toBe(7);
    expect(model.tags.map((t) => t.name)).toEqual(['BTN_START', 'LAMP_RUN']);
  });

  it('scaffold controller none: không controller, tags rỗng, load được', async () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    ws.create({ id: 'p1', name: 'P1', language: 'en', seed: 1, stepMs: 20, plcScanMs: 40, controller: 'none', template: 'empty' });
    const model = await loadProject(nodeFS(join(dir, 'p1')));
    expect(model.valid).toBe(true);
    expect(model.config.controllers).toEqual([]);
    expect(model.config.simulation).toMatchObject({ stepMs: 20, plcScanMs: 40 });
  });

  it('id trùng/thư mục đã tồn tại → PJ-E010 409, không ghi đè', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    const input = { id: 'p1', name: 'P1', language: 'vi' as const, seed: 1, stepMs: 10, controller: 'none' as const, template: 'empty' as const };
    ws.create(input);
    expectWsError(() => ws.create({ ...input, name: 'Khac' }), 'PJ-E010', 409);
    expect(ws.get('p1').name).toBe('P1');
    mkdirSync(join(dir, 'p2'));
    expectWsError(() => ws.create({ ...input, id: 'p2' }), 'PJ-E010', 409);
  });

  it('plcScanMs < stepMs → WA-E001, không tạo thư mục', () => {
    const dir = tmp();
    const ws = new WorkspaceService(dir);
    expectWsError(
      () => ws.create({ id: 'p1', name: 'P1', language: 'vi', seed: 1, stepMs: 20, plcScanMs: 10, controller: 'none', template: 'empty' }),
      'WA-E001',
      400,
    );
    expect(existsSync(join(dir, 'p1'))).toBe(false);
  });

  it('serve project trực tiếp: create → PJ-E008', () => {
    const dir = tmp();
    writeProject(dir, 'Solo');
    const ws = new WorkspaceService(dir);
    expectWsError(
      () => ws.create({ id: 'p1', name: 'P1', language: 'vi', seed: 1, stepMs: 10, controller: 'none', template: 'empty' }),
      'PJ-E008',
      409,
    );
  });
});

describe('duplicate / archive', () => {
  it('duplicate loại trừ .vcs/ + fixtures-real, giữ định nghĩa', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    mkdirSync(join(dir, 'a', '.vcs', 'artifacts'), { recursive: true });
    writeFileSync(join(dir, 'a', '.vcs', 'vcs.db'), 'db', 'utf8');
    mkdirSync(join(dir, 'a', 'fixtures-real'), { recursive: true });
    writeFileSync(join(dir, 'a', 'fixtures-real', 'secret.txt'), 'x', 'utf8');
    writeFileSync(join(dir, 'a', 'tags', 'extra.txt'), 'keep', 'utf8');
    const ws = new WorkspaceService(dir);
    const copy = ws.duplicate('a', 'a-copy');
    expect(copy.name).toBe('A');
    expect(existsSync(join(dir, 'a-copy', '.vcs'))).toBe(false);
    expect(existsSync(join(dir, 'a-copy', 'fixtures-real'))).toBe(false);
    expect(readFileSync(join(dir, 'a-copy', 'tags', 'extra.txt'), 'utf8')).toBe('keep');
  });

  it('duplicate đích đã tồn tại → PJ-E010; nguồn không có → PJ-E004', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeProject(join(dir, 'b'), 'B');
    const ws = new WorkspaceService(dir);
    expectWsError(() => ws.duplicate('a', 'b'), 'PJ-E010', 409);
    expectWsError(() => ws.duplicate('khong-co', 'c'), 'PJ-E004', 404);
    expectWsError(() => ws.duplicate('a', '../c'), 'PJ-E006', 400);
  });

  it('archive ẩn khỏi list mặc định, includeArchived hiện, unarchive khôi phục', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeProject(join(dir, 'b'), 'B');
    const ws = new WorkspaceService(dir);
    ws.archive('a');
    expect(ws.list().map((p) => p.id)).toEqual(['b']);
    expect(ws.list({ includeArchived: true }).find((p) => p.id === 'a')?.archived).toBe(true);
    expect(ws.isArchived('a')).toBe(true);
    // Archive chỉ là cờ: file dự án nguyên vẹn.
    expect(existsSync(join(dir, 'a', 'vcs.project.yaml'))).toBe(true);
    ws.unarchive('a');
    expect(ws.list().map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('archive dự án đang mở → PJ-E007; serve project archive → PJ-E008', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    const ws = new WorkspaceService(dir);
    expectWsError(() => ws.archive('a', 'a'), 'PJ-E007', 409);
    const solo = tmp();
    writeProject(solo, 'Solo');
    const wsSolo = new WorkspaceService(solo);
    expectWsError(() => wsSolo.archive(wsSolo.implicitId as string), 'PJ-E008', 409);
    expectWsError(() => wsSolo.duplicate(wsSolo.implicitId as string, 'x'), 'PJ-E008', 409);
  });
});

describe('workspace.yaml ghi atomic giữ auth + field lạ', () => {
  it('archive/create không làm mất auth.tokens và field lạ', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeFileSync(
      join(dir, 'workspace.yaml'),
      `schemaVersion: 1\nauth:\n  tokens:\n    engineer: ${HASH}\nfutureField: keep-me\nprojects:\n  a: { pinned: true, futureIndex: 3 }\n`,
      'utf8',
    );
    const ws = new WorkspaceService(dir);
    ws.archive('a');
    ws.create({ id: 'p1', name: 'P1', language: 'vi', seed: 1, stepMs: 10, controller: 'none', template: 'empty' });
    const text = readFileSync(join(dir, 'workspace.yaml'), 'utf8');
    expect(text).toContain(HASH);
    expect(text).toContain('keep-me');
    expect(text).toContain('futureIndex');
    expect(new WorkspaceService(dir).tokenHashes().engineer).toBe(HASH);
  });

  it('touchOpened ghi lastOpenedProjectId + lastOpenedAt, đọc lại được', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    const ws = new WorkspaceService(dir);
    ws.touchOpened('a', new Date('2026-12-19T00:00:00.000Z'));
    const ws2 = new WorkspaceService(dir);
    expect(ws2.lastOpenedProjectId).toBe('a');
    expect(ws2.list()[0]?.lastOpenedAt).toBe('2026-12-19T00:00:00.000Z');
    ws2.clearLastOpened();
    expect(new WorkspaceService(dir).lastOpenedProjectId).toBeUndefined();
  });

  it('tokenHashes workspace đọc từ workspace.yaml của workspace', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeFileSync(
      join(dir, 'workspace.yaml'),
      `schemaVersion: 1\nauth:\n  tokens:\n    witness: ${HASH}\n`,
      'utf8',
    );
    expect(new WorkspaceService(dir).tokenHashes().witness).toBe(HASH);
  });

  it('tokenHashes project: workspace.yaml thư mục cha (workspace chứa project)', () => {
    const dir = tmp();
    writeProject(join(dir, 'a'), 'A');
    writeFileSync(
      join(dir, 'workspace.yaml'),
      `schemaVersion: 1\nauth:\n  tokens:\n    instructor: ${HASH}\n`,
      'utf8',
    );
    expect(new WorkspaceService(join(dir, 'a')).tokenHashes().instructor).toBe(HASH);
  });
});
