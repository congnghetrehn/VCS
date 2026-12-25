// Test CLI mutation (P6.3.12): list/run/show exit 0/2/3 trên bản
// sao crusher thật, mẫu nhỏ seed cố định, ngưỡng mutation.minScore
// trong verify/verify.yaml chặn exit 2 khi score dưới ngưỡng.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import {
  mutationListCommand,
  mutationRunCommand,
  mutationShowCommand,
} from './mutation.js';

const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-mut-cli-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, {
    recursive: true,
  });
  rmSync(join(dir, '.vcs'), { recursive: true, force: true });
  return dir;
}

describe('vcs mutation list|run|show', () => {
  it(
    'list 155 exit 0; run mẫu 4 seed 1 exit 0; show + chi tiết exit 0',
    { timeout: 240_000 },
    async () => {
      const dir = setup();
      expect(await mutationListCommand(dir, {})).toBe(0);
      expect(await mutationListCommand(dir, { operators: 'M-ORD' })).toBe(0);
      expect(
        await mutationRunCommand(dir, { sample: '4', seed: '1', workers: '2' }),
      ).toBe(0);
      expect(await mutationShowCommand(dir, {})).toBe(0);

      const store = openStore(dir);
      try {
        const repo = new StoreRepo(store.driver);
        const runs = repo.listRuns({ kind: 'mutation', limit: 10, offset: 0 });
        expect(runs.items).toHaveLength(1);
        expect(runs.items[0]?.status).toBe('done');
        const runId = runs.items[0]?.id ?? '';
        expect(repo.listMutationResults(runId)).toHaveLength(4);
        expect(await mutationShowCommand(dir, { run: runId })).toBe(0);
      } finally {
        store.close();
      }
      expect(await mutationShowCommand(dir, { run: 'run-khong-co' })).toBe(2);
    },
  );

  it(
    'mutation.minScore cao hơn score → run exit 2; tham số sai exit 3',
    { timeout: 240_000 },
    async () => {
      const dir = setup();
      mkdirSync(join(dir, 'verify'), { recursive: true });
      writeFileSync(
        join(dir, 'verify', 'verify.yaml'),
        ['schemaVersion: 1', 'mutation:', '  minScore: 99', ''].join('\n'),
        'utf8',
      );
      // Mẫu 6 seed 1 có 2 alive đã biết → score 66.7% < 99.
      expect(
        await mutationRunCommand(dir, { sample: '6', seed: '1', workers: '3' }),
      ).toBe(2);
      expect(await mutationListCommand(undefined, {})).toBe(3);
      expect(await mutationRunCommand(undefined, {})).toBe(3);
      expect(await mutationShowCommand(undefined, {})).toBe(3);
      // Tham số rác là exit 3, không rơi về mặc định chạy thật
      // (gate đối kháng P6.3.12: --sample abc từng chạy mẫu 100).
      expect(await mutationRunCommand(dir, { operators: 'M-SAI' })).toBe(3);
      expect(await mutationListCommand(dir, { operators: 'M-SAI' })).toBe(3);
      expect(await mutationRunCommand(dir, { sample: 'abc' })).toBe(3);
      expect(await mutationRunCommand(dir, { sample: '6abc' })).toBe(3);
      expect(await mutationRunCommand(dir, { seed: '1.5' })).toBe(3);
      expect(await mutationRunCommand(dir, { workers: '' })).toBe(3);
    },
  );
});
