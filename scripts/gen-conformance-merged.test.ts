// Test sinh chương trình conformance gộp (X-008/P5.9b): nguồn sinh
// khớp file đã commit, idempotent, compile sạch bằng SoftPlc.

import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { hasErrors } from '@vcs/schemas';
import { compileProject } from '@vcs/vendor-siemens';

import {
  EXPERIMENT_IDS,
  generateMerged,
  renameRefs,
  splitExperiment,
} from './gen-conformance-merged.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function loadSources(): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  for (const id of EXPERIMENT_IDS) {
    sources.set(id, await readFile(join(ROOT, 'experiments', id, 'main.scl'), 'utf8'));
  }
  return sources;
}

describe('gen-conformance-merged', () => {
  it('renameRefs đổi tiền tố phẳng', () => {
    expect(renameRefs('E01', '"Exp_IO".q := "Exp_IO".a + 1;')).toBe(
      '"Exp_IO".e01_q := "Exp_IO".e01_a + 1;',
    );
  });

  it('splitExperiment tách field + thân Main', async () => {
    const scl = await readFile(join(ROOT, 'experiments', 'E13', 'main.scl'), 'utf8');
    const b = splitExperiment('E13', scl);
    expect(b.expIoFields).toContain('  e13_arr : ARRAY[0..3] OF Int;');
    expect(b.mainBody).toContain('"Exp_IO".e13_val := "Exp_IO".e13_arr["Exp_IO".e13_idx];');
  });

  it('sinh đủ 17 file, khớp bản đã commit, idempotent', async () => {
    const sources = await loadSources();
    const files = generateMerged(sources);
    expect(files).toHaveLength(17);
    expect(generateMerged(sources)).toEqual(files);
    for (const f of files) {
      const committed = await readFile(join(ROOT, 'experiments', 'merged', f.name), 'utf8');
      expect(committed, f.name).toBe(f.text);
    }
    const expIo = files.find((f) => f.name === 'Exp_IO.scl')?.text ?? '';
    expect(expIo).toContain('  sel : Int;');
    expect(expIo).toContain('  e14_cyclic : Int;');
    const main = files.find((f) => f.name === 'Main.scl')?.text ?? '';
    expect(main).toContain('CASE "Exp_IO".sel OF');
    expect(main).toContain('14: "FC_E14"();');
  });

  it('chương trình gộp compile sạch bằng SoftPlc', async () => {
    const files = generateMerged(await loadSources()).filter((f) => f.name.endsWith('.scl'));
    const { diagnostics } = compileProject(
      files.map((f) => ({ path: f.name, text: f.text })),
      { tags: [] },
    );
    const errors = diagnostics.filter((d) => d.severity === 'error');
    expect(errors, JSON.stringify(errors)).toEqual([]);
    expect(hasErrors(diagnostics)).toBe(false);
  });
});
