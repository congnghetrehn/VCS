#!/usr/bin/env node
// Sinh packages/testing/src/scenario/core-pack.ts từ YAML pack lõi
// packages/testing/src/scenario/core/*.yaml (P6.3.1). YAML là nguồn sự
// thật; bản nhúng TS để bundle server/CLI (tsup) mang theo pack mà không
// phụ thuộc đường dẫn file lúc chạy. Test drift-check so hai phía.
// Chạy: node scripts/gen-core-scenarios.mjs [--check]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const coreDir = join(root, 'packages/testing/src/scenario/core');
const outFile = join(root, 'packages/testing/src/scenario/core-pack.ts');

const files = readdirSync(coreDir)
  .filter((f) => f.endsWith('.yaml'))
  .sort();
const entries = files.map((file) => ({
  file,
  text: readFileSync(join(coreDir, file), 'utf8'),
}));

const body = `// SINH TỰ ĐỘNG bởi scripts/gen-core-scenarios.mjs — KHÔNG SỬA TAY.
// Nguồn sự thật: packages/testing/src/scenario/core/*.yaml (pack
// core-scenarios, P6.3.1). Sửa YAML rồi chạy lại script; test
// core-pack.test.ts chống lệch hai phía.

export interface CoreScenarioYaml {
  file: string;
  text: string;
}

export const CORE_SCENARIO_YAMLS: readonly CoreScenarioYaml[] = [
${entries.map((e) => `  { file: ${JSON.stringify(e.file)}, text: ${JSON.stringify(e.text)} },`).join('\n')}
];
`;

if (process.argv.includes('--check')) {
  const current = readFileSync(outFile, 'utf8');
  if (current !== body) {
    console.error(
      'core-pack.ts lệch YAML pack lõi — chạy node scripts/gen-core-scenarios.mjs',
    );
    process.exit(1);
  }
  console.log(`core-pack khớp ${files.length} template YAML`);
} else {
  writeFileSync(outFile, body);
  console.log(`Đã sinh core-pack.ts (${files.length} template)`);
}
