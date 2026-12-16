// Bench importer SimaticML — M5 §14 (P5.9a, docs/plans/P5.9-plan.md §3
// mục 10, §4 Bench, §6/B7). Chạy: `pnpm bench` (bước tia) hoặc trực tiếp
// bằng tsx. Ngưỡng §14 (không hạ): dự án 500 block/20 000 tag →
// mode `symbols` ≤ 10 s, mode `logic` ≤ 30 s (trung vị mỗi mode).
//
// Fixture TỔNG HỢP (synthetic, ghi rõ ở output — B7: chưa đại diện dự án
// thật, đo lại trên dự án thật ở G5 nếu có), sinh tại chỗ với seed cố
// định, không cần file thật:
//   - 250 GlobalDB Standard × 64 member = 16 000 tag DB<n>.DB*
//   - 1 PlcTagTable × 4 000 tag vùng M (địa chỉ cấp phát tuần tự, không
//     chồng lấn)
//   - 249 FB SCL (interface + thân StructuredText 5 câu lệnh có IF/ELSE)
//     cho mode logic convert thật
//   Tổng: 500 block, đúng 20 000 tag (= MAX_IMPORT_TAGS, không vượt).
// Tên block duy nhất (trùng tên → SML-E020 giữ block đầu). Thời gian sinh
// fixture KHÔNG tính vào đo (in riêng); mỗi mode warm-up 1 lần rồi trung
// vị 3 lần. Bench tự kiểm fixture: đủ 500 block/20 000 tag, 0 diagnostic
// error, logic convert đủ 249 FB — fixture sai thì FAIL ồn ào, không đo
// một đợt import rỗng/lỗi rồi báo PASS.
// Kết quả hợp nhất vào `bench/results.json` dạng lồng {thresholds,
// results, pass} như softplc/tagdb (không theo dạng phẳng của opcua).
// Exit ≠ 0 khi FAIL.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importSimaticML, type ImportMode, type SimaticFile } from '@vcs/vendor-siemens';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'bench', 'results.json');

const N_DBS = 250;
const MEMBERS_PER_DB = 64;
const N_TABLE_TAGS = 4000;
const N_FBS = 249;
const TOTAL_BLOCKS = N_DBS + 1 + N_FBS; // 500
const TOTAL_TAGS = N_DBS * MEMBERS_PER_DB + N_TABLE_TAGS; // 20 000
const FIXTURE_SEED = 0x5eed_2026;
const THRESHOLD_SYMBOLS_MS = 10_000;
const THRESHOLD_LOGIC_MS = 30_000;
const SAMPLES = 3;

const SECTIONS_NS = 'xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5"';
const MEMBER_TYPES = ['Bool', 'Byte', 'Int', 'Word', 'DInt', 'Real', 'UDInt', 'UInt'] as const;

/** PRNG mulberry32 — tất định theo seed, không Math.random. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

function startValueFor(type: string, rng: () => number): string {
  switch (type) {
    case 'Bool':
      return rng() < 0.5 ? 'true' : 'false';
    case 'Real':
      return (rng() * 1000).toFixed(3);
    case 'Int':
      return String(Math.floor(rng() * 2000) - 1000);
    default:
      return String(Math.floor(rng() * 100000));
  }
}

function dbFile(index: number, rng: () => number): SimaticFile {
  const name = `DB_Bench_${String(index).padStart(3, '0')}`;
  const members: string[] = [];
  for (let m = 0; m < MEMBERS_PER_DB; m++) {
    const type = MEMBER_TYPES[Math.floor(rng() * MEMBER_TYPES.length)] as string;
    members.push(
      `<Member Name="M${String(m).padStart(2, '0')}" Datatype="${type}">` +
        `<StartValue>${startValueFor(type, rng)}</StartValue></Member>`,
    );
  }
  const content =
    `<?xml version="1.0" encoding="utf-8"?>\n<Document>\n<Engineering version="V21" />\n` +
    `<SW.Blocks.GlobalDB ID="0"><AttributeList>` +
    `<Interface><Sections ${SECTIONS_NS}><Section Name="Static">${members.join('')}</Section></Sections></Interface>` +
    `<MemoryLayout>Standard</MemoryLayout><Name>${name}</Name><Number>${String(index + 1)}</Number>` +
    `<ProgrammingLanguage>DB</ProgrammingLanguage></AttributeList></SW.Blocks.GlobalDB>\n</Document>\n`;
  return { path: `blocks/${name}.xml`, content };
}

function tagTableFile(rng: () => number): SimaticFile {
  const tags: string[] = [];
  // Cấp phát địa chỉ M tuần tự theo độ rộng kiểu, căn lề tự nhiên, Bool
  // gói bit — không chồng lấn (tránh SML-W020 làm nhiễu diagnostic).
  let byte = 0;
  let bit = 0;
  const alloc = (type: string): string => {
    if (type === 'Bool') {
      const addr = `%M${String(byte)}.${String(bit)}`;
      bit++;
      if (bit === 8) {
        bit = 0;
        byte++;
      }
      return addr;
    }
    if (bit !== 0) {
      bit = 0;
      byte++;
    }
    const size = type === 'Byte' ? 1 : type === 'Int' || type === 'Word' || type === 'UInt' ? 2 : 4;
    if (byte % size !== 0) byte += size - (byte % size);
    const letter = size === 1 ? 'B' : size === 2 ? 'W' : 'D';
    const addr = `%M${letter}${String(byte)}`;
    byte += size;
    return addr;
  };
  for (let i = 0; i < N_TABLE_TAGS; i++) {
    const type = MEMBER_TYPES[Math.floor(rng() * MEMBER_TYPES.length)] as string;
    tags.push(
      `<SW.Tags.PlcTag ID="${String(i + 1)}" CompositionName="Tags"><AttributeList>` +
        `<DataTypeName>${type}</DataTypeName><LogicalAddress>${alloc(type)}</LogicalAddress>` +
        `<Name>Tag_${String(i).padStart(5, '0')}</Name></AttributeList></SW.Tags.PlcTag>`,
    );
  }
  const content =
    `<?xml version="1.0" encoding="utf-8"?>\n<Document>\n<Engineering version="V21" />\n` +
    `<SW.Tags.PlcTagTable ID="0"><AttributeList><Name>Tags_Bench</Name></AttributeList>` +
    `<ObjectList>${tags.join('')}</ObjectList></SW.Tags.PlcTagTable>\n</Document>\n`;
  return { path: 'tags/Tags_Bench.xml', content };
}

/** Một phần tử StructuredText: biến local (#Name) hoặc token SCL. */
type StPart = { acc: string } | { tok: string };

function structuredText(statements: StPart[][]): string {
  let uid = 20;
  const parts: string[] = [];
  for (const stmt of statements) {
    for (const part of stmt) {
      uid++;
      if ('acc' in part) {
        parts.push(
          `<Access Scope="LocalVariable" UId="${String(uid)}"><Symbol><Component Name="${part.acc}" /></Symbol></Access>`,
        );
      } else {
        parts.push(`<Token Text="${part.tok}" UId="${String(uid)}" />`);
      }
      uid++;
      parts.push(`<Blank UId="${String(uid)}" />`);
    }
    uid++;
    parts.push(`<NewLine UId="${String(uid)}" />`);
  }
  return `<StructuredText>${parts.join('')}</StructuredText>`;
}

const acc = (name: string): StPart => ({ acc: name });
const tok = (text: string): StPart => ({ tok: text });

function fbFile(index: number): SimaticFile {
  const name = `FB_Bench_${String(index).padStart(3, '0')}`;
  const sections =
    `<Section Name="Input"><Member Name="A" Datatype="Int" /><Member Name="B" Datatype="Int" />` +
    `<Member Name="Enable" Datatype="Bool" /></Section>` +
    `<Section Name="Output"><Member Name="Y" Datatype="Int" /><Member Name="Active" Datatype="Bool" /></Section>` +
    `<Section Name="InOut" />` +
    `<Section Name="Static"><Member Name="Acc" Datatype="DInt" /><Member Name="Latch" Datatype="Bool" /></Section>` +
    `<Section Name="Temp"><Member Name="Tmp" Datatype="Int" /></Section><Section Name="Constant" />`;
  // #Latch := (#Enable AND NOT #Active) OR #Latch;
  // #Acc := #Acc + #A;
  // #Tmp := #A + #B;
  // IF #A > #B THEN #Y := #A; ELSE #Y := #B; END_IF;
  // #Active := #Latch AND #Enable;
  const body = structuredText([
    [
      acc('Latch'),
      tok(':='),
      tok('('),
      acc('Enable'),
      tok('AND'),
      tok('NOT'),
      acc('Active'),
      tok(')'),
      tok('OR'),
      acc('Latch'),
      tok(';'),
    ],
    [acc('Acc'), tok(':='), acc('Acc'), tok('+'), acc('A'), tok(';')],
    [acc('Tmp'), tok(':='), acc('A'), tok('+'), acc('B'), tok(';')],
    [
      tok('IF'),
      acc('A'),
      tok('>'),
      acc('B'),
      tok('THEN'),
      acc('Y'),
      tok(':='),
      acc('A'),
      tok(';'),
      tok('ELSE'),
      acc('Y'),
      tok(':='),
      acc('B'),
      tok(';'),
      tok('END_IF'),
      tok(';'),
    ],
    [acc('Active'), tok(':='), acc('Latch'), tok('AND'), acc('Enable'), tok(';')],
  ]);
  const content =
    `<?xml version="1.0" encoding="utf-8"?>\n<Document>\n<Engineering version="V21" />\n` +
    `<SW.Blocks.FB ID="0"><AttributeList>` +
    `<Interface><Sections ${SECTIONS_NS}>${sections}</Sections></Interface>` +
    `<MemoryLayout>Optimized</MemoryLayout><Name>${name}</Name><Number>${String(index + 1)}</Number>` +
    `<ProgrammingLanguage>SCL</ProgrammingLanguage></AttributeList>` +
    `<ObjectList><SW.Blocks.CompileUnit ID="2"><AttributeList><NetworkSource>${body}</NetworkSource>` +
    `<ProgrammingLanguage>SCL</ProgrammingLanguage></AttributeList></SW.Blocks.CompileUnit></ObjectList>` +
    `</SW.Blocks.FB>\n</Document>\n`;
  return { path: `blocks/${name}.xml`, content };
}

function generateFixture(): SimaticFile[] {
  const rng = makeRng(FIXTURE_SEED);
  const files: SimaticFile[] = [];
  for (let i = 0; i < N_DBS; i++) files.push(dbFile(i, rng));
  files.push(tagTableFile(rng));
  for (let i = 0; i < N_FBS; i++) files.push(fbFile(i));
  return files;
}

interface ModeResult {
  medianMs: number;
  samplesMs: number[];
}

function benchMode(files: SimaticFile[], mode: ImportMode): ModeResult {
  const runOnce = (): number => {
    const t0 = performance.now();
    const result = importSimaticML(files, {
      controller: 'PLC1',
      mode,
      generatedAt: '2026-12-14T00:00:00Z',
    });
    const elapsed = performance.now() - t0;
    // Kiểm fixture mỗi lần chạy: import phải đủ block/tag, không lỗi,
    // logic phải convert đủ FB — sai thì dừng ồn ào thay vì đo số đẹp.
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    if (result.report.metrics.blocks !== TOTAL_BLOCKS || result.tags.length !== TOTAL_TAGS) {
      throw new Error(
        `bench tia (${mode}): ${String(result.report.metrics.blocks)} block/${String(result.tags.length)} tag, ` +
          `cần ${String(TOTAL_BLOCKS)}/${String(TOTAL_TAGS)} — fixture bench sai`,
      );
    }
    if (errors.length > 0) {
      throw new Error(
        `bench tia (${mode}): ${String(errors.length)} diagnostic error, đầu tiên: ` +
          `${errors[0]?.code ?? '?'} ${errors[0]?.message ?? ''} — fixture bench sai`,
      );
    }
    if (mode === 'logic') {
      const converted = result.logic?.metrics.blocksConverted ?? -1;
      if (converted !== N_FBS) {
        throw new Error(
          `bench tia (logic): convert ${String(converted)}/${String(N_FBS)} FB ` +
            `(partial ${String(result.logic?.metrics.blocksPartial ?? -1)}, ` +
            `skipped ${String(result.logic?.metrics.blocksSkipped ?? -1)}) — fixture bench sai`,
        );
      }
    }
    return elapsed;
  };
  runOnce(); // warm-up (không tính)
  const samplesMs: number[] = [];
  for (let i = 0; i < SAMPLES; i++) samplesMs.push(runOnce());
  return { medianMs: median(samplesMs), samplesMs };
}

function main(): void {
  const genT0 = performance.now();
  const files = generateFixture();
  const genMs = performance.now() - genT0;
  const fixtureBytes = files.reduce((n, f) => n + f.content.length, 0);

  const symbols = benchMode(files, 'symbols');
  const symbolsPass = symbols.medianMs <= THRESHOLD_SYMBOLS_MS;
  const logic = benchMode(files, 'logic');
  const logicPass = logic.medianMs <= THRESHOLD_LOGIC_MS;

  console.log(
    `bench tia (M5 §14) — fixture TỔNG HỢP (synthetic, seed 0x${FIXTURE_SEED.toString(16)}): ` +
      `${String(TOTAL_BLOCKS)} block/${TOTAL_TAGS.toLocaleString('en-US')} tag, ` +
      `${(fixtureBytes / 1024).toFixed(0)} KiB XML, sinh trong ${genMs.toFixed(0)} ms (không tính vào đo):`,
  );
  console.log(
    `  symbols: trung vị ${symbols.medianMs.toFixed(0)} ms (ngưỡng ≤ ${String(THRESHOLD_SYMBOLS_MS)} ms) ` +
      `${symbolsPass ? 'PASS' : 'FAIL'}; mẫu [${symbols.samplesMs.map((v) => v.toFixed(0)).join(', ')}] ms`,
  );
  console.log(
    `  logic: trung vị ${logic.medianMs.toFixed(0)} ms (ngưỡng ≤ ${String(THRESHOLD_LOGIC_MS)} ms) ` +
      `${logicPass ? 'PASS' : 'FAIL'}; mẫu [${logic.samplesMs.map((v) => v.toFixed(0)).join(', ')}] ms`,
  );

  let prev: Record<string, unknown> = {};
  if (existsSync(OUT)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(OUT, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null) prev = parsed as Record<string, unknown>;
    } catch {
      prev = {};
    }
  }
  const merged = {
    ...prev,
    thresholds: {
      ...((prev['thresholds'] as Record<string, unknown> | undefined) ?? {}),
      tiaImportSymbolsMs: THRESHOLD_SYMBOLS_MS,
      tiaImportLogicMs: THRESHOLD_LOGIC_MS,
    },
    results: {
      ...((prev['results'] as Record<string, unknown> | undefined) ?? {}),
      tiaImportSymbolsMs: Math.round(symbols.medianMs),
      tiaImportLogicMs: Math.round(logic.medianMs),
      tiaFixtureBlocks: TOTAL_BLOCKS,
      tiaFixtureTags: TOTAL_TAGS,
      tiaFixtureBytes: fixtureBytes,
    },
    pass: {
      ...((prev['pass'] as Record<string, unknown> | undefined) ?? {}),
      tia: symbolsPass && logicPass,
    },
  };
  writeFileSync(OUT, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  if (!symbolsPass || !logicPass) {
    process.exitCode = 1;
  }
}

try {
  main();
} catch (err: unknown) {
  console.error('tia bench: lỗi', err);
  process.exit(1);
}
