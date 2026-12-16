// Test import SimaticML mode logic tren 4 block that T-003 V21 — @vcs/vendor-siemens (P5.8).
// Local-only: `skipIf` khi `fixtures-real/T-003-V21/` vang (CI khong co file that).
// Golden tinh tay theo plan P5.8 §5 bang 6 (1 scan; Seal=0, Opened=0 ban dau;
// Start_PB=1, Stop_PB=0, Perm_OK=1, Tag_5=3, Open_Cmd=1, Close_Cmd=0):
// Motor_Run=1, Tag_6=13, Opened=1.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DbStore,
  FaultCollector,
  Interpreter,
  MemoryArea,
  initDbStore,
  type IrDb,
  type PlcMemory,
} from '@vcs/runtime-iec';
import { compileProject } from '../scl/compile-project.js';
import { importSimaticML } from './import.js';

const FIXTURES_DIR = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '..',
  '..',
  '..',
  '..',
  'fixtures-real',
  'T-003-V21',
);
const MANIFEST_PATH = join(FIXTURES_DIR, 'manifest.json');
const HAS_FIXTURES = existsSync(MANIFEST_PATH);

function loadSimaticFiles(): { path: string; text: string }[] {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
    files: { path: string }[];
  };
  return manifest.files.map((f) => {
    const base = f.path.split('/').pop() as string;
    return { path: f.path, text: readFileSync(join(FIXTURES_DIR, base), 'utf8') };
  });
}

/** PlcMemory nhu ir-testkit makeMem (testkit khong export ra ngoai package). */
function makeMem(dbs: readonly IrDb[]): PlcMemory {
  const stores = new Map<string, DbStore>();
  const numbers = new Map<string, number>();
  [...dbs]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach((db, idx) => {
      const store = new DbStore(db.number ?? idx + 1, db.size);
      initDbStore(store, db.fields, 0);
      stores.set(db.name.toLowerCase(), store);
      numbers.set(db.name.toLowerCase(), db.number ?? idx + 1);
    });
  return { i: new MemoryArea(64), q: new MemoryArea(64), m: new MemoryArea(64), dbs: stores, dbNumbers: numbers };
}

describe.skipIf(!HAS_FIXTURES)('logic-real — golden trace 4 block that T-003 V21', () => {
  it('1 scan: Motor_Run=1, Tag_6=13, Opened=1', () => {
    const simaticFiles = loadSimaticFiles();
    // Tag that (Start_PB/Tag_5/...) can cho logic resolve global.
    const imported = importSimaticML(
      simaticFiles.map((f) => ({ path: f.path, content: f.text })),
      { controller: 'PLC_1', mode: 'all' },
    );
    expect(imported.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const { program, diagnostics } = compileProject([], { tags: imported.tags, simaticFiles });
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const main = program.blocks.find((b) => b.name === 'Main');
    const valve = program.blocks.find((b) => b.name === 'FB_Valve');
    expect(main).toBeDefined();
    expect(valve).toBeDefined();
    if (main === undefined || valve === undefined) throw new Error('thieu block that');
    const mem = makeMem(program.dbs);
    const faults = new FaultCollector();
    const interp = new Interpreter(program, mem, faults);
    // Inputs: Start_PB %I0.0=1, Stop_PB %I0.1=0, Perm_OK %M0.0=1, Tag_5 %MW10=3.
    mem.i.setBit(0, 0, true);
    mem.i.setBit(0, 1, false);
    mem.m.setBit(0, 0, true);
    mem.m.write('Int', 10, 3);
    // DB_Valve_Inst: Open_Cmd=1, Close_Cmd=0 (offset theo layout IrDb).
    const valveDb = program.dbs.find((d) => d.name === 'DB_Valve_Inst');
    const valveStore = mem.dbs.get('db_valve_inst');
    expect(valveDb).toBeDefined();
    expect(valveStore).toBeDefined();
    if (valveDb === undefined || valveStore === undefined) throw new Error('thieu DB_Valve_Inst');
    const bitOf = (name: string): { byte: number; bit: number } => {
      const f = valveDb.fields.find((x) => x.name === name);
      if (f === undefined || f.bitOffset === undefined) throw new Error(`thieu field ${name}`);
      return { byte: f.byteOffset, bit: f.bitOffset };
    };
    const openCmd = bitOf('Open_Cmd');
    const closeCmd = bitOf('Close_Cmd');
    const opened = bitOf('Opened');
    valveStore.setBit(openCmd.byte, openCmd.bit, true);
    valveStore.setBit(closeCmd.byte, closeCmd.bit, false);
    // 1 scan OB1 (goi FB_Motor + FC_Calc).
    interp.runBlock(main);
    expect(mem.q.getBit(0, 0)).toBe(true); // Motor_Run %Q0.0
    expect(mem.m.read('Int', 12)).toBe(13); // Tag_6 %MW12
    // FB_Valve chay rieng (OB1 khong goi): instance DB_Valve_Inst.
    interp.runBlock(valve, { store: valveStore, fields: valveDb.fields, base: 0 });
    expect(valveStore.getBit(opened.byte, opened.bit)).toBe(true);
    expect(faults.faults()).toEqual([]);
  });
});
