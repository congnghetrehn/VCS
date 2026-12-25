// Test rule deep-cross-package-import của check-cheats (OQ-006, T-OQ-008):
// fixture vi phạm phải bị bắt, import qua exports/subpath cho phép thì sạch.
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'check-cheats.mjs');

async function runCheats(files: Record<string, string>): Promise<{ status: number; out: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-cheats-'));
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(dir, ...rel.split('/'));
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, text, 'utf8');
  }
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

describe('check-cheats deep-cross-package-import (OQ-006)', () => {
  it('import sâu @vcs/<pkg>/<sub> ngoài exports → lỗi', async () => {
    const r = await runCheats({
      'apps/cli/src/bad.ts': "import { x } from '@vcs/kernel/src/tags.js';\nexport { x };\n",
    });
    expect(r.status).toBe(1);
    expect(r.out).toContain('deep-cross-package-import');
  });

  it('import tương đối sang package khác → lỗi', async () => {
    const r = await runCheats({
      'packages/plant/src/bad.ts':
        "import { x } from '../../kernel/src/tags.js';\nexport { x };\n",
    });
    expect(r.status).toBe(1);
    expect(r.out).toContain('deep-cross-package-import');
  });

  it('import qua exports + subpath cho phép + nội bộ cùng package → sạch', async () => {
    const r = await runCheats({
      'apps/cli/src/ok.ts': [
        "import { a } from '@vcs/kernel';",
        "import { b } from '@vcs/kernel/demo';",
        "import { c } from '@vcs/expr/test-fixtures';",
        "import { d } from './local.js';",
        'export { a, b, c, d };',
        '',
      ].join('\n'),
      'packages/kernel/src/ok.ts': "import { e } from './tags.js';\nexport { e };\n",
    });
    expect(r.status).toBe(0);
    expect(r.out).toContain('SẠCH');
  });
});
