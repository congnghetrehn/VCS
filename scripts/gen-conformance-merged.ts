// Sinh chương trình conformance gộp E01–E14 (X-008/P5.9b, plan
// duyệt A/A/A 2026-12-15): một Exp_IO chung tiền tố phẳng eXX_<tag>,
// field sel chọn thí nghiệm, Main CASE sel gọi FC_EXX. Logic giữ
// nguyên văn từ experiments/E*/main.scl, chỉ đổi tham chiếu
// "Exp_IO".x -> "Exp_IO".eXX_x. Chạy: pnpm gen:conformance-merged
// (ghi experiments/merged/) hoặc --check (fail nếu lệch).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const EXPERIMENT_IDS = Array.from({ length: 14 }, (_, i) =>
  `E${String(i + 1).padStart(2, '0')}`,
);

export interface MergedFile {
  name: string;
  text: string;
}

function prefix(id: string): string {
  return id.toLowerCase();
}

/** Đổi mọi tham chiếu "Exp_IO".x thành "Exp_IO".eXX_x. */
export function renameRefs(id: string, scl: string): string {
  return scl.replace(/"Exp_IO"\.([A-Za-z_][A-Za-z0-9_]*)/g, `"Exp_IO".${prefix(id)}_$1`);
}

interface Blocks {
  expIoFields: string[];
  others: string[];
  mainDecls: string;
  mainBody: string;
}

/** Tách main.scl thành field Exp_IO, block phụ, thân Main. */
export function splitExperiment(id: string, scl: string): Blocks {
  const expIo = /DATA_BLOCK "Exp_IO"\s*STRUCT([\s\S]*?)END_STRUCT;\s*BEGIN\s*END_DATA_BLOCK/.exec(scl);
  if (expIo === null) throw new Error(`${id}: không tìm thấy DATA_BLOCK "Exp_IO" STRUCT`);
  const fields = (expIo[1] ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .map((l) => {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+);$/.exec(l);
      if (m === null) throw new Error(`${id}: field Exp_IO không parse được: ${l}`);
      return `  ${prefix(id)}_${m[1] ?? ''} : ${m[2] ?? ''};`;
    });
  let rest = scl.replace(expIo[0], '');
  const main = /ORGANIZATION_BLOCK "Main"([\s\S]*?)BEGIN([\s\S]*?)END_ORGANIZATION_BLOCK/.exec(rest);
  if (main === null) throw new Error(`${id}: không tìm thấy ORGANIZATION_BLOCK "Main"`);
  rest = rest.replace(main[0], '');
  const others = rest.trim() === '' ? [] : [renameRefs(id, rest.trim())];
  return {
    expIoFields: fields,
    others,
    mainDecls: (main[1] ?? '').trim(),
    mainBody: renameRefs(id, (main[2] ?? '').trim()),
  };
}

const HEADER = '// SINH TỰ ĐỘNG bởi scripts/gen-conformance-merged.ts — không sửa tay.\n';

export function generateMerged(sources: ReadonlyMap<string, string>): MergedFile[] {
  const files: MergedFile[] = [];
  const allFields: string[] = ['  sel : Int;'];
  const fcFiles: MergedFile[] = [];
  for (const id of EXPERIMENT_IDS) {
    const scl = sources.get(id);
    if (scl === undefined) throw new Error(`thiếu nguồn ${id}`);
    const b = splitExperiment(id, scl);
    allFields.push(...b.expIoFields);
    const parts = [...b.others];
    // E14: Cyclic35 chỉ đếm khi sel=14.
    const body = parts
      .map((p) =>
        id === 'E14'
          ? p.replace(
              /ORGANIZATION_BLOCK "Cyclic35"\s*BEGIN([\s\S]*?)END_ORGANIZATION_BLOCK/,
              (_m, inner: string) =>
                `ORGANIZATION_BLOCK "Cyclic35"\nBEGIN\n  IF "Exp_IO".sel = 14 THEN\n${inner.trim()}\n  END_IF;\nEND_ORGANIZATION_BLOCK`,
            )
          : p,
      )
      .join('\n\n')
      .replace(/FUNCTION "([^"]+)"\nBEGIN/g, 'FUNCTION "$1" : Void\nBEGIN')
      // TIA ten kieu timer/counter (kit VERIFY da import that): TON->TON_TIME...
      .replace(/: TON;/g, ': TON_TIME;')
      .replace(/: TP;/g, ': TP_TIME;')
      .replace(/: TOF;/g, ': TOF_TIME;')
      .replace(/: CTUD;/g, ': CTUD_INT;')
      // E09: doi ten instance R_TRIG e -> rtrig1 nhu kit VERIFY (live 2026-12-16).
      .replace('  e : R_TRIG;', '  rtrig1 : R_TRIG;')
      .replace('#e(CLK := #clk);', '#rtrig1(CLK := #clk);')
      .replace('#q := #e.Q;', '#q := #rtrig1.Q;')
      // R_TRIG chi hop le trong FB optimized access (live rig 2026-12-16, E09;
      // kit VERIFY FB_VRF_EdgeMem co thuoc tinh nay).
      .replace(
        'FUNCTION_BLOCK "FB_ExpEdge"\n',
        "FUNCTION_BLOCK \"FB_ExpEdge\"\n{ S7_Optimized_Access := 'TRUE' }\nVERSION : 0.1\n",
      );
    const decls = b.mainDecls === '' ? '' : `${b.mainDecls}\n`;
    const fc = `FUNCTION "FC_${id}" : Void\n${decls}BEGIN\n${b.mainBody}\nEND_FUNCTION`
      // TIA: NORM_X/SCALE_X tham so dat ten (live rig 2026-12-16, E04 loi vi tri).
      .replace(/NORM_X\(([^,]+), ([^,]+), ([^)]+)\)/g, 'NORM_X(MIN := $1, VALUE := $2, MAX := $3)')
      .replace(/SCALE_X\(([^,]+), ([^,]+), ([^)]+)\)/g, 'SCALE_X(MIN := $1, VALUE := $2, MAX := $3)');
    fcFiles.push({
      name: `FC_${id}.scl`,
      text: `${HEADER}${body === '' ? '' : `${body}\n\n`}${fc}\n`,
    });
  }
  files.push({
    name: 'Exp_IO.scl',
    text: `${HEADER}DATA_BLOCK "Exp_IO"\nVAR\n${allFields.join('\n')}\nEND_VAR\nBEGIN\nEND_DATA_BLOCK\n`,
  });
  files.push(...fcFiles);
  const cases = EXPERIMENT_IDS.map(
    (id, i) => `    ${String(i + 1)}: "FC_${id}"();`,
  ).join('\n');
  files.push({
    name: 'Main.scl',
    text: `${HEADER}ORGANIZATION_BLOCK "Main"\nBEGIN\n  CASE "Exp_IO".sel OF\n${cases}\n  END_CASE;\nEND_ORGANIZATION_BLOCK\n`,
  });
  files.push({ name: 'README.md', text: readme() });
  return files;
}

function readme(): string {
  return `# Chương trình conformance gộp E01–E14 (X-008/P5.9b)

SINH TỰ ĐỘNG bởi \`scripts/gen-conformance-merged.ts\` — không sửa tay
nguồn trong thư mục này; sửa \`experiments/E*/main.scl\` rồi chạy
\`pnpm gen:conformance-merged\`.

Một chương trình TIA duy nhất thay cho 14 chương trình riêng:
\`Exp_IO\` chung (tag tiền tố phẳng \`e01_a\`…), field \`sel\` chọn thí
nghiệm (1–14, 0 = không chạy), \`Main [OB1]\` CASE sel gọi \`FC_E01\`…
\`FC_E14\`. Harness \`--target plcsim\` tự reset, ghi sel, chạy scenario.

## Import vào TIA V21 (rig)

1. Project \`VCS_Conformance\` (CPU S7-1511-1 PN, FW V4.1), instance
   \`VCS_2\` IP 192.168.0.1 như docs/plcsim-setup.md.
2. *External source files → Add new external file*: thêm
   \`Exp_IO.scl\` trước, rồi \`FC_E01.scl\`…\`FC_E14.scl\`, cuối
   \`Main.scl\`; *Generate blocks from source* theo thứ tự đó.
   Instance DB của FB timer/counter/edge nằm sẵn trong file FC
   tương ứng. E11: field layout nằm trong Exp_IO chung (optimized);
   offset standard đo riêng theo kit VERIFY #11, không qua harness.
3. OB35 cho E14: \`Cyclic35\` sinh trong FC_E14.scl **đã là**
   Organization Block — **không** tạo OB35 thứ hai và không gọi
   \`Cyclic35\` như FC (OB không gọi được, sẽ lỗi compile). Trong
   *Program blocks* chuột phải khối \`Cyclic35\` → *Properties*:
   đặt Number = 35 nếu TIA cho sửa, chu kỳ cyclic 100 ms, phase
   offset 0; chụp màn hình Properties **trước khi compile**. TIA
   không cho đổi số hoặc không hiện mục chu kỳ cyclic thì dừng,
   chụp nguyên trạng — đừng tạo OB35 thứ hai, đừng sửa nguồn sinh.
   Thiếu cấu hình OB35 thì E14 harness báo NOT_RUN.
4. Compile toàn bộ: cảnh báo tràn hằng là kỳ vọng; lỗi khác ghi
   nguyên văn, dừng, không sửa nguồn sinh cho qua compile.
5. Download xuống \`VCS_2\`, CPU RUN. Chạy Bridge Agent
   \`--backend plcsim\`, rồi harness kit:
   đợt an toàn E01,E03,E04,E05,E06,E07,E08,E10,E11 → E09,E14 →
   nhóm STOP E02,E12,E13 riêng từng cái cuối buổi
   (docs/verify-experiments.md/§5). Gửi conformance.json.
`;
}

async function main(): Promise<void> {
  const check = process.argv.includes('--check');
  const sources = new Map<string, string>();
  for (const id of EXPERIMENT_IDS) {
    sources.set(id, await readFile(join(ROOT, 'experiments', id, 'main.scl'), 'utf8'));
  }
  const files = generateMerged(sources);
  const outDir = join(ROOT, 'experiments', 'merged');
  if (check) {
    for (const f of files) {
      const cur = await readFile(join(outDir, f.name), 'utf8').catch(() => '');
      if (cur !== f.text) {
        console.error(`gen-conformance-merged: experiments/merged/${f.name} lệch — chạy pnpm gen:conformance-merged`);
        process.exitCode = 1;
        return;
      }
    }
    console.log('gen-conformance-merged: OK (khớp)');
    return;
  }
  await mkdir(outDir, { recursive: true });
  for (const f of files) await writeFile(join(outDir, f.name), f.text);
  console.log(`gen-conformance-merged: đã sinh ${String(files.length)} file vào experiments/merged/`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
