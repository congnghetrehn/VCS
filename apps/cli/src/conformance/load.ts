// Nạp experiments/E*/ — @vcs/cli (M5 §10.2, P5.9a).
// Mỗi thí nghiệm: experiment.yaml + nguồn SCL (giao diện qua DB Exp_IO).
// Compile thử bằng SoftPlc ngay lúc nạp: thí nghiệm không compile được thì
// dừng ồn ào, không chạy nửa vời (docs/plans/P5.9-plan.md/§4).

import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { compileProject } from '@vcs/vendor-siemens';
import { hasErrors, type TagDef } from '@vcs/schemas';
import {
  ConformanceError,
  EXPERIMENT_IDS,
  parseExperimentYaml,
  type ExperimentDef,
  type LoadedExperiment,
} from './schema.js';

/** TagDef symbolic cho mọi tag giao diện (set + observe, khử trùng). */
export function interfaceTags(def: ExperimentDef): TagDef[] {
  const byName = new Map<string, TagDef>();
  for (const t of [...def.interface.set, ...def.interface.observe]) {
    if (!byName.has(t.name)) {
      byName.set(t.name, {
        name: `Exp_IO.${t.name}`,
        type: t.type,
        area: 'DB',
        address: `sym:"Exp_IO"."${t.name}"`,
        controller: 'PLC1',
      });
    }
  }
  return [...byName.values()];
}

/**
 * Compile nguồn SCL của thí nghiệm; lỗi → ConformanceError nêu mã + vị trí.
 * Trả program để target builtin/fake dùng lại (không compile hai lần).
 */
export function compileExperiment(exp: LoadedExperiment): ReturnType<typeof compileProject>['program'] {
  const { program, diagnostics } = compileProject(exp.sources, { tags: [] });
  if (hasErrors(diagnostics)) {
    const detail = diagnostics
      .filter((d) => d.severity === 'error')
      .map((d) => `${d.code} ${d.file ?? ''}:${String(d.line ?? '?')}: ${d.message}`)
      .join('; ');
    throw new ConformanceError(
      'CONF-002',
      `${exp.def.id}: nguồn SCL không compile được trên SoftPlc — ${detail}. ` +
        'Sửa nguồn trong thư mục thí nghiệm (dialect VCS: DB STRUCT, TON/CTU, QU/QD) rồi chạy lại.',
    );
  }
  // Tag giao diện phải khớp field Exp_IO thật trong SCL.
  const expIo = program.dbs.find((d) => d.name === 'Exp_IO');
  if (expIo === undefined) {
    throw new ConformanceError(
      'CONF-002',
      `${exp.def.id}: nguồn SCL thiếu DATA_BLOCK "Exp_IO" — giao diện harness đi qua DB này`,
    );
  }
  const fields = new Map(expIo.fields.map((f) => [f.name, f.type]));
  for (const t of [...exp.def.interface.set, ...exp.def.interface.observe]) {
    const fieldType = fields.get(t.name);
    if (fieldType === undefined) {
      throw new ConformanceError(
        'CONF-002',
        `${exp.def.id}: tag giao diện '${t.name}' không có field tương ứng trong Exp_IO`,
      );
    }
    if (fieldType !== t.type) {
      throw new ConformanceError(
        'CONF-002',
        `${exp.def.id}: tag '${t.name}' khai type ${t.type} nhưng Exp_IO field là ${typeof fieldType === 'string' ? fieldType : 'kiểu phức hợp'}`,
      );
    }
  }
  return program;
}

/** Nạp một thư mục thí nghiệm (chứa experiment.yaml). */
export async function loadExperimentDir(dir: string): Promise<LoadedExperiment> {
  const yamlPath = join(dir, 'experiment.yaml');
  let text: string;
  try {
    text = await readFile(yamlPath, 'utf8');
  } catch {
    throw new ConformanceError('CONF-001', `${yamlPath}: không đọc được — thư mục thí nghiệm phải chứa experiment.yaml`);
  }
  const def = parseExperimentYaml(text, yamlPath, (t) => parseYaml(t) as unknown);
  const sources: LoadedExperiment['sources'] = [];
  for (const file of def.sclFiles) {
    try {
      sources.push({ path: file, text: await readFile(join(dir, file), 'utf8') });
    } catch {
      throw new ConformanceError('CONF-001', `${join(dir, file)}: không đọc được file SCL khai trong sclFiles`);
    }
  }
  return { def, dir, sources };
}

/**
 * Nạp mọi thí nghiệm trong `<dir>/E01…E14` (hoặc chính `<dir>` nếu nó là một
 * thư mục thí nghiệm). `only` lọc theo id; id lạ → lỗi rõ. Kiểm đủ 14 id khi
 * không lọc; trùng id → lỗi.
 */
export async function loadExperiments(
  dir: string,
  only?: readonly string[],
): Promise<LoadedExperiment[]> {
  let entries: string[];
  try {
    const st = await stat(dir);
    if (!st.isDirectory()) throw new Error('not dir');
    entries = (await readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  } catch {
    throw new ConformanceError('CONF-001', `${dir}: không phải thư mục thí nghiệm đọc được`);
  }
  const wanted = only !== undefined && only.length > 0 ? new Set(only) : undefined;
  if (wanted !== undefined) {
    for (const id of wanted) {
      if (!(EXPERIMENT_IDS as readonly string[]).includes(id)) {
        throw new ConformanceError(
          'CONF-001',
          `--experiments: id '${id}' không hợp lệ — chỉ E01…E14, ngăn bằng dấu phẩy`,
        );
      }
    }
  }
  const loaded: LoadedExperiment[] = [];
  const seen = new Set<string>();
  for (const name of entries) {
    if (!/^E\d{2}$/.test(name)) continue;
    if (wanted !== undefined && !wanted.has(name)) continue;
    const exp = await loadExperimentDir(join(dir, name));
    if (exp.def.id !== name) {
      throw new ConformanceError(
        'CONF-001',
        `${join(dir, name, 'experiment.yaml')}: id '${exp.def.id}' không khớp tên thư mục '${name}'`,
      );
    }
    if (seen.has(exp.def.id)) {
      throw new ConformanceError('CONF-001', `trùng id thí nghiệm '${exp.def.id}' trong ${dir}`);
    }
    seen.add(exp.def.id);
    loaded.push(exp);
  }
  if (loaded.length === 0) {
    throw new ConformanceError(
      'CONF-001',
      `${dir}: không tìm thấy thư mục thí nghiệm E01…E14 nào${wanted !== undefined ? ' khớp --experiments' : ''}`,
    );
  }
  if (wanted === undefined && loaded.length !== EXPERIMENT_IDS.length) {
    const missing = EXPERIMENT_IDS.filter((id) => !seen.has(id));
    throw new ConformanceError(
      'CONF-001',
      `${dir}: thiếu thí nghiệm ${missing.join(', ')} — bộ conformance phải đủ E01–E14 (dùng --experiments để chạy tập con)`,
    );
  }
  // Thứ tự chạy: an toàn trước, nhóm STOP cuối (B3/OQ-461); trong nhóm theo id.
  loaded.sort((a, b) => {
    if (a.def.stopGroup !== b.def.stopGroup) return a.def.stopGroup ? 1 : -1;
    return a.def.id < b.def.id ? -1 : 1;
  });
  return loaded;
}
