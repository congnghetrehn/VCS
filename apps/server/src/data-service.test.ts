// Test DataService (M6 §7.4, P6.1.1): snapshot whitelist, Problems
// aggregation, rename giao dịch + tiêm lỗi khôi phục, undo byte-identical.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diag } from '@vcs/schemas';
import {
  DataService,
  DataServiceError,
  aggregateProblems,
  readProjectSnapshot,
} from './data-service.js';

async function tempProject(extra: Record<string, string> = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-data-'));
  const files: Record<string, string> = {
    'vcs.project.yaml': 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n',
    'tags/tags.yaml':
      'tags:\n  - name: M01_RUN_CMD\n    type: Bool\n    area: Q\n    controller: PLC1\n    equipment: M01\n    role: runCmd\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    controller: PLC1\n',
    'plant/equipment.yaml':
      '- id: M01\n  model: motor_dol\n  controller: PLC1\n  signals: { runCmd: M01_RUN_CMD }\n',
    'tests/bindings.yaml':
      'equipment:\n  M01:\n    start: { pulse: { tag: M01_RUN_CMD, ms: 200 } }\n',
    ...extra,
  };
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(dir, ...rel.split('/'));
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, text);
  }
  return dir;
}

async function read(dir: string, rel: string): Promise<string> {
  return readFile(join(dir, ...rel.split('/')), 'utf8');
}

describe('readProjectSnapshot', () => {
  it('chỉ file định nghĩa text trong whitelist; bỏ .vcs/bí mật/binary', async () => {
    const dir = await tempProject({
      '.vcs/secret.yaml': 'x: 1\n',
      'tags/token.yaml': 'x: 1\n',
      'tags/notes.txt': 'M01_RUN_CMD\n',
      'io/list.xlsx': 'binary',
    });
    const paths = readProjectSnapshot(dir).map((f) => f.path);
    expect(paths).toContain('tags/tags.yaml');
    expect(paths).not.toContain('.vcs/secret.yaml');
    expect(paths).not.toContain('tags/token.yaml');
    expect(paths).not.toContain('tags/notes.txt');
    expect(paths).not.toContain('io/list.xlsx');
  });
});

describe('aggregateProblems', () => {
  it('khử trùng + sắp error trước', () => {
    const a = diag('REF-E001', 'error', 'treo', { file: 'tags/tags.yaml', line: 2, col: 3 });
    const out = aggregateProblems([
      [diag('REF-W001', 'warning', 'lạ'), a],
      [a, diag('PRJ-W001', 'warning', 'khóa lạ')],
    ]);
    expect(out.map((d) => d.code)).toEqual(['REF-E001', 'PRJ-W001', 'REF-W001']);
  });
});

describe('DataService rename giao dịch', () => {
  it('apply sửa mọi file; undo khôi phục byte-identical', async () => {
    const dir = await tempProject();
    const before = {
      tags: await read(dir, 'tags/tags.yaml'),
      plant: await read(dir, 'plant/equipment.yaml'),
      bindings: await read(dir, 'tests/bindings.yaml'),
    };
    const svc = new DataService(dir);
    const result = svc.apply('tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    expect(result.preview.referenceCount).toBe(2);
    expect(await read(dir, 'tags/tags.yaml')).toContain('M01_CMD_RUN');
    expect(await read(dir, 'plant/equipment.yaml')).toContain('runCmd: M01_CMD_RUN');
    expect(await read(dir, 'tests/bindings.yaml')).toContain('tag: M01_CMD_RUN');
    const entry = svc.undo(result.undoId);
    expect(entry.oldId).toBe('M01_RUN_CMD');
    expect(await read(dir, 'tags/tags.yaml')).toBe(before.tags);
    expect(await read(dir, 'plant/equipment.yaml')).toBe(before.plant);
    expect(await read(dir, 'tests/bindings.yaml')).toBe(before.bindings);
  });

  it('tiêm lỗi ở file thứ 2 → khôi phục toàn bộ byte gốc', async () => {
    const dir = await tempProject();
    const beforeTags = await read(dir, 'tags/tags.yaml');
    const beforePlant = await read(dir, 'plant/equipment.yaml');
    const beforeBindings = await read(dir, 'tests/bindings.yaml');
    const svc = new DataService(dir, {
      transactionHook: (step) => {
        if (step === 2) throw new Error('tiêm lỗi đĩa');
      },
    });
    expect(() => svc.apply('tag', 'M01_RUN_CMD', 'M01_CMD_RUN')).toThrow(DataServiceError);
    expect(await read(dir, 'tags/tags.yaml')).toBe(beforeTags);
    expect(await read(dir, 'plant/equipment.yaml')).toBe(beforePlant);
    expect(await read(dir, 'tests/bindings.yaml')).toBe(beforeBindings);
    expect(svc.undoDepth).toBe(0);
  });

  it('preview blocked (I/O list) → apply 422 REF-E002, không ghi file', async () => {
    const dir = await tempProject({
      'tags/tags.yaml':
        'tags:\n  - name: ESTOP_OK\n    type: Bool\n    area: I\n    address: "%I0.0"\n    controller: PLC1\n    provenance: import\n',
    });
    const svc = new DataService(dir);
    try {
      svc.apply('tag', 'ESTOP_OK', 'ESTOP_OK2');
      throw new Error('kỳ vọng lỗi');
    } catch (err) {
      expect(err).toBeInstanceOf(DataServiceError);
      expect((err as DataServiceError).status).toBe(422);
      expect((err as DataServiceError).diagnostic.code).toBe('REF-E002');
    }
    expect(await read(dir, 'tags/tags.yaml')).toContain('ESTOP_OK\n');
  });

  it('undo khi file đã đổi sau rename → 409 REF-E005, không ghi đè', async () => {
    const dir = await tempProject();
    const svc = new DataService(dir);
    const result = svc.apply('tag', 'ESTOP_OK', 'ESTOP_OK2');
    await writeFile(join(dir, 'tags', 'tags.yaml'), 'tags: [] # sửa ngoài\n');
    try {
      svc.undo(result.undoId);
      throw new Error('kỳ vọng lỗi');
    } catch (err) {
      expect((err as DataServiceError).status).toBe(409);
      expect((err as DataServiceError).diagnostic.code).toBe('REF-E005');
    }
    expect(await read(dir, 'tags/tags.yaml')).toBe('tags: [] # sửa ngoài\n');
  });

  it('undo không có entry → REF-E005', async () => {
    const svc = new DataService(await tempProject());
    expect(() => svc.undo()).toThrow(/REF-E005/);
  });

  it('rename screen đổi tên file + undo trả file cũ', async () => {
    const dir = await tempProject({
      'hmi/hmi.yaml': 'schemaVersion: 1\nstartScreen: overview\n',
      'hmi/screens/overview.json': '{ "id": "overview", "widgets": [] }\n',
    });
    const svc = new DataService(dir);
    const result = svc.apply('hmiScreen', 'overview', 'main');
    expect(existsSync(join(dir, 'hmi', 'screens', 'main.json'))).toBe(true);
    expect(existsSync(join(dir, 'hmi', 'screens', 'overview.json'))).toBe(false);
    expect(await read(dir, 'hmi/hmi.yaml')).toContain('startScreen: main');
    svc.undo(result.undoId);
    expect(existsSync(join(dir, 'hmi', 'screens', 'overview.json'))).toBe(true);
    expect(existsSync(join(dir, 'hmi', 'screens', 'main.json'))).toBe(false);
    expect(await read(dir, 'hmi/screens/overview.json')).toBe('{ "id": "overview", "widgets": [] }\n');
  });

  it('undo tiêm lỗi ở file thứ 2 → khôi phục trạng thái sau rename, undo lại được', async () => {
    const dir = await tempProject();
    let failUndo = false;
    const svc = new DataService(dir, {
      transactionHook: (step, op) => {
        if (failUndo && op.startsWith('undo-') && step === 2) throw new Error('tiêm lỗi đĩa');
      },
    });
    const result = svc.apply('tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    const afterTags = await read(dir, 'tags/tags.yaml');
    const afterPlant = await read(dir, 'plant/equipment.yaml');
    const afterBindings = await read(dir, 'tests/bindings.yaml');
    failUndo = true;
    expect(() => svc.undo(result.undoId)).toThrow(DataServiceError);
    expect(await read(dir, 'tags/tags.yaml')).toBe(afterTags);
    expect(await read(dir, 'plant/equipment.yaml')).toBe(afterPlant);
    expect(await read(dir, 'tests/bindings.yaml')).toBe(afterBindings);
    expect(svc.undoDepth).toBe(1);
    failUndo = false;
    svc.undo(result.undoId);
    expect(await read(dir, 'tags/tags.yaml')).toContain('name: M01_RUN_CMD');
    expect(svc.undoDepth).toBe(0);
  });

  it('graph cache invalidate sau apply: entity mới xuất hiện', async () => {
    const dir = await tempProject();
    const svc = new DataService(dir);
    expect(svc.graph().entities.some((e) => e.id === 'M01_RUN_CMD')).toBe(true);
    svc.apply('tag', 'M01_RUN_CMD', 'M01_CMD_RUN');
    expect(svc.graph().entities.some((e) => e.id === 'M01_CMD_RUN')).toBe(true);
    expect(svc.graph().diagnostics).toEqual([]);
  });
});
