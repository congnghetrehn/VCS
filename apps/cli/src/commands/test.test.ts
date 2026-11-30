// Test CLI `vcs test` / `vcs report build` / `vcs req import` (M3 §11.1, P3.4).
// Chạy trên bản sao thật của `examples/motor-interlock` (SoftPlc thật +
// model motor_dol thật) trong thư mục tạm.

import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { buildReportHtml, readUnverifiedList, validateRunResult, type RunResult } from '@vcs/testing';
import { reportBuildCommand } from './report.js';
import { reqImportCommand } from './req.js';
import { testCommand } from './test.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const MOTOR_DIR = join(ROOT, 'examples', 'motor-interlock');

const PASS_ITEM = `  - id: T_cli_start
    title: Khởi động bình thường
    setup:
      - set: { STOP_OK: true, PERM: true }
    steps:
      - pulse: { tag: START_PB, ms: 100 }
      - wait: { until: "RUN_FB == true", timeout: 5s }
      - expect:
          - assert: "RUN_CMD == true"
`;

const FAIL_ITEM = `  - id: T_cli_nostart
    title: Không khởi động
    steps:
      - expect:
          - assert: "RUN_CMD == true"
`;

const SKIP_ITEM = `  - id: T_cli_skip
    title: Bỏ qua
    skip: "chưa có dữ liệu thật"
    steps: []
`;

const ERROR_ITEM = `  - id: T_cli_badrole
    title: Role không tồn tại
    steps:
      - expect:
          - assert: "$M01.badRole == true"
`;

const UNBOUND_ITEM = `  - id: T_cli_unbound
    title: Cell chưa bind
    generated: { source: ce, matrix: ce, row: 1, hash: abc }
    steps:
      - expect:
          - assert: "$M01.badRole == true"
`;

async function makeProject(items: string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-test-cli-'));
  await cp(MOTOR_DIR, dir, { recursive: true });
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests', 's.test.yaml'), `suite: s\ntests:\n${items.join('')}`, 'utf8');
  return dir;
}

function capture(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  return {
    lines,
    restore: () => {
      logSpy.mockRestore();
      errSpy.mockRestore();
    },
  };
}

describe('vcs test — exit code', { timeout: 120_000 }, () => {
  it('pass-only → 0; có FAIL → 1; có ERROR → 2 (ERROR thắng FAIL)', async () => {
    const dirPass = await makeProject([PASS_ITEM, SKIP_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dirPass, [], {})).toBe(0);
        expect(c.lines.join('\n')).toContain('PASS 1');
      } finally {
        c.restore();
      }
    } finally {
      await rm(dirPass, { recursive: true, force: true });
    }

    const dirFail = await makeProject([PASS_ITEM, FAIL_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dirFail, [], {})).toBe(1);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dirFail, { recursive: true, force: true });
    }

    const dirErr = await makeProject([FAIL_ITEM, ERROR_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dirErr, [], {})).toBe(2);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dirErr, { recursive: true, force: true });
    }
  });

  it('UNBOUND: không strict → 0; --strict-unbound → 1', async () => {
    const dir = await makeProject([PASS_ITEM, UNBOUND_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dir, [], {})).toBe(0);
        expect(await testCommand(dir, [], { strictUnbound: true })).toBe(1);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('lọc --grep / --tag; --fail-fast dừng sau FAIL', async () => {
    const dir = await makeProject([PASS_ITEM, FAIL_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dir, [], { grep: 'T_cli_start' })).toBe(0);
        expect(await testCommand(dir, [], { failFast: true })).toBe(1);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('sai tham số → 3 (không file test, --seed sai, --timescale 1, --format lạ)', async () => {
    const dir = await makeProject([PASS_ITEM]);
    try {
      const c = capture();
      try {
        const empty = await mkdtemp(join(tmpdir(), 'vcs-test-empty-'));
        try {
          expect(await testCommand(empty, [], {})).toBe(3);
        } finally {
          await rm(empty, { recursive: true, force: true });
        }
        expect(await testCommand(dir, [], { seed: 'abc' })).toBe(3);
        expect(await testCommand(dir, [], { timescale: '1' })).toBe(3);
        expect(await testCommand(dir, [], { format: 'pdf' })).toBe(3);
      } finally {
        c.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('vcs test — báo cáo --report', { timeout: 120_000 }, () => {
  it('ghi đủ 4 file; results.json hợp lệ; HTML chứa project + resultsHash', async () => {
    const dir = await makeProject([PASS_ITEM, FAIL_ITEM, SKIP_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dir, [], { report: 'out' })).toBe(1);
      } finally {
        c.restore();
      }
      const resultsText = await readFile(join(dir, 'out', 'results.json'), 'utf8');
      const run = JSON.parse(resultsText) as { resultsHash: string; summary: { total: number } };
      expect(run.summary.total).toBe(3);
      expect(run.resultsHash).toMatch(/^[0-9a-f]{64}$/);
      const schemaText = await readFile(join(dir, 'out', 'results.schema.json'), 'utf8');
      expect(schemaText).toContain('vcs-test-results/1');
      const junit = await readFile(join(dir, 'out', 'junit.xml'), 'utf8');
      expect(junit).toContain('<testsuite name="s"');
      const html = await readFile(join(dir, 'out', 'report.html'), 'utf8');
      expect(html).toContain('Motor Interlock'); // tên project trong vcs.project.yaml
      expect(html).toContain(run.resultsHash);
      // Walk-up từ /tmp không thấy docs/semantics.md → "không có danh sách".
      expect(html).toContain('không có danh sách');
      // File test lỗi cú pháp → ERROR tổng hợp, exit 2.
      await writeFile(join(dir, 'tests', 'bad.test.yaml'), 'id: [\n', 'utf8');
      const c2 = capture();
      try {
        expect(await testCommand(dir, [], {})).toBe(2);
        expect(c2.lines.join('\n')).toContain('load:tests/bad.test.yaml');
      } finally {
        c2.restore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('--format json chỉ ghi JSON; --operator ghi vào meta', async () => {
    const dir = await makeProject([PASS_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dir, [], { report: 'out2', format: 'json', operator: 'Tiến' })).toBe(0);
      } finally {
        c.restore();
      }
      const run = JSON.parse(await readFile(join(dir, 'out2', 'results.json'), 'utf8')) as {
        meta: { operator?: string };
      };
      expect(run.meta.operator).toBe('Tiến');
      await expect(readFile(join(dir, 'out2', 'report.html'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(dir, 'out2', 'junit.xml'), 'utf8')).rejects.toThrow();
      // VCS_OPERATOR làm mặc định khi không truyền --operator.
      const c2 = capture();
      try {
        process.env['VCS_OPERATOR'] = 'Mi';
        expect(await testCommand(dir, [], { report: 'out3', format: 'json' })).toBe(0);
      } finally {
        delete process.env['VCS_OPERATOR'];
        c2.restore();
      }
      const run2 = JSON.parse(await readFile(join(dir, 'out3', 'results.json'), 'utf8')) as {
        meta: { operator?: string };
      };
      expect(run2.meta.operator).toBe('Mi');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('vcs report build', { timeout: 120_000 }, () => {
  it('dựng lại HTML từ results.json — giống hệt build bằng thư viện (cùng UNVERIFIED)', async () => {
    const dir = await makeProject([PASS_ITEM]);
    try {
      const c = capture();
      try {
        expect(await testCommand(dir, [], { report: 'out' })).toBe(0);
      } finally {
        c.restore();
      }
      const resultsPath = join(dir, 'out', 'results.json');
      const outHtml = join(dir, 'out', 'report2.html');
      const c2 = capture();
      try {
        expect(await reportBuildCommand(resultsPath, { out: outHtml })).toBe(0);
      } finally {
        c2.restore();
      }
      const built = await readFile(outHtml, 'utf8');
      const parsed = JSON.parse(await readFile(resultsPath, 'utf8')) as unknown;
      // Cùng đầu vào với lệnh: validateRunResult (zod) sắp xếp lại key theo
      // thứ tự schema — so sánh phải dùng đúng giá trị đã validate đó.
      const validated = validateRunResult(parsed);
      expect(validated.ok).toBe(true);
      if (!validated.ok) throw new Error('results.json không hợp lệ');
      const run = validated.value as RunResult;
      // `vcs report build` chỉ có results.json + semantics.md làm đầu vào —
      // danh sách file nguồn (mục 9) không nằm trong results.json nên báo cáo
      // dựng lại KHÔNG có nó; byte-determinism xét trên cùng đầu vào đó.
      const expected = buildReportHtml(run, {
        unverified: readUnverifiedList(join(ROOT, 'docs', 'semantics.md')),
      });
      expect(built).toBe(expected);
      // Chạy lại → cùng bytes.
      const outHtml2 = join(dir, 'out', 'report3.html');
      const c3 = capture();
      try {
        expect(await reportBuildCommand(resultsPath, { out: outHtml2 })).toBe(0);
      } finally {
        c3.restore();
      }
      expect(await readFile(outHtml2, 'utf8')).toBe(built);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('results.json không hợp lệ / thiếu file → 2; thiếu đối số → 3', async () => {
    const c = capture();
    try {
      expect(await reportBuildCommand(undefined, {})).toBe(3);
      const bad = join(tmpdir(), 'vcs-report-bad.json');
      await writeFile(bad, '{ không phải json', 'utf8');
      expect(await reportBuildCommand(bad, {})).toBe(2);
      const wrong = join(tmpdir(), 'vcs-report-wrong.json');
      await writeFile(wrong, '{"schema":"khác"}', 'utf8');
      expect(await reportBuildCommand(wrong, {})).toBe(2);
      await rm(bad, { force: true });
      await rm(wrong, { force: true });
    } finally {
      c.restore();
    }
  });
});

describe('vcs req import', () => {
  it('CSV → requirements.yaml; import lần 2 merge theo id', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-req-cli-'));
    try {
      const csv1 = join(dir, 'req1.csv');
      await writeFile(csv1, 'id,title,source\nFAT-1.1,Khởi động,FAT-01\nFAT-1.2,Dừng,FAT-02\n', 'utf8');
      const c = capture();
      try {
        expect(await reqImportCommand(csv1, { dir })).toBe(0);
      } finally {
        c.restore();
      }
      const yaml1 = await readFile(join(dir, 'tests', 'requirements.yaml'), 'utf8');
      expect(yaml1).toContain('FAT-1.1');
      expect(yaml1).toContain('Khởi động');
      const csv2 = join(dir, 'req2.csv');
      await writeFile(csv2, 'id,title\nFAT-1.1,Khởi động (sửa)\nFAT-1.3,Mới\n', 'utf8');
      const c2 = capture();
      try {
        expect(await reqImportCommand(csv2, { dir })).toBe(0);
      } finally {
        c2.restore();
      }
      const yaml2 = await readFile(join(dir, 'tests', 'requirements.yaml'), 'utf8');
      expect(yaml2).toContain('Khởi động (sửa)');
      expect(yaml2).toContain('FAT-1.2'); // giữ lại
      expect(yaml2).toContain('FAT-1.3');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('CSV thiếu cột id / file không có → 2; thiếu đối số → 3', async () => {
    const c = capture();
    try {
      expect(await reqImportCommand(undefined, {})).toBe(3);
      expect(await reqImportCommand(join(tmpdir(), 'vcs-req-khong-co.csv'), {})).toBe(2);
      const bad = join(tmpdir(), 'vcs-req-bad.csv');
      await writeFile(bad, 'ten,mo ta\nA,B\n', 'utf8');
      expect(await reqImportCommand(bad, {})).toBe(2);
      await rm(bad, { force: true });
    } finally {
      c.restore();
    }
  });
});
