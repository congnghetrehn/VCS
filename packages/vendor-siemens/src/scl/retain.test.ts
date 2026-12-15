// Khai báo Retain từ nguồn SCL (OQ-467, đo rig V21 2026-12-15):
// generate source DB có NON_RETAIN cấp block + VAR RETAIN; FB có VAR RETAIN.
// Golden tính tay: r_int=777/n_int=555 → STOP→RUN → r_int=777, n_int=start(0).
import { SoftPlc } from '@vcs/runtime-iec';
import { describe, expect, it } from 'vitest';
import { compileSclProgram } from './compile.js';
import { parseScl } from './parser.js';
import { tokenizeScl } from './lexer.js';

// Nguyên văn generate source từ TIA V21 (DB_RetProbe.db / FB_RetProbe.scl).
const DB_SRC = `DATA_BLOCK "DB_RetProbe"
{ S7_Optimized_Access := 'TRUE' }
VERSION : 0.1
NON_RETAIN
   VAR RETAIN
      r_bool : Bool;
      r_int : Int;
      r_real : Real;
   END_VAR
   VAR
      n_int : Int;
   END_VAR
BEGIN
END_DATA_BLOCK
`;

const FB_SRC = `FUNCTION_BLOCK "FB_RetProbe"
{ S7_Optimized_Access := 'TRUE' }
VERSION : 0.1
   VAR RETAIN
      stat_ret : Int;
   END_VAR
   VAR
      stat_norm : Int;
   END_VAR
BEGIN
END_FUNCTION_BLOCK

DATA_BLOCK "DB_RetInst" "FB_RetProbe"
BEGIN
END_DATA_BLOCK

ORGANIZATION_BLOCK "Main"
BEGIN
END_ORGANIZATION_BLOCK
`;

describe('lexer RETAIN/NON_RETAIN (OQ-467)', () => {
  it('VAR RETAIN là hai token; #retain vẫn là local var', () => {
    const { tokens, diagnostics } = tokenizeScl('VAR RETAIN #retain NON_RETAIN', 't.scl');
    expect(diagnostics).toEqual([]);
    expect(tokens.map((t) => t.type)).toEqual(['Var', 'Retain', 'LocalVar', 'NonRetain']);
  });
});

describe('parser generate-source Retain (OQ-467)', () => {
  it('DB mẫu thật: attrs + VERSION + NON_RETAIN + VAR RETAIN/VAR', () => {
    const { ast, diagnostics } = parseScl(DB_SRC, 'DB_RetProbe.db');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const db = ast.blocks[0];
    expect(db?.kind).toBe('DB');
    if (db?.kind !== 'DB') return;
    expect(db.nonRetain).toBe(true);
    expect(db.sections?.map((s) => s.kind)).toEqual(['VAR_RETAIN', 'VAR']);
    expect(db.sections?.[0]?.decls.map((d) => d.name)).toEqual(['r_bool', 'r_int', 'r_real']);
    expect(db.sections?.[1]?.decls.map((d) => d.name)).toEqual(['n_int']);
  });

  it('FB mẫu thật: VAR RETAIN static', () => {
    const { ast, diagnostics } = parseScl(FB_SRC, 'FB_RetProbe.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const fb = ast.blocks[0];
    expect(fb?.kind).toBe('FB');
    if (fb?.kind !== 'FB') return;
    expect(fb.varSections.map((s) => s.kind)).toEqual(['VAR_RETAIN', 'VAR']);
  });

  it('RETAIN cấp block (chưa đo format) → SCL-U001, không đoán', () => {
    const src = `DATA_BLOCK "DB_X"
VERSION : 0.1
RETAIN
   VAR
      a : Int;
   END_VAR
BEGIN
END_DATA_BLOCK
`;
    const { diagnostics } = parseScl(src, 'x.db');
    expect(diagnostics.some((d) => d.code === 'SCL-U001')).toBe(true);
  });
});

describe('compile Retain → IrField.retain + warm restart (OQ-467)', () => {
  it('DB: field VAR RETAIN có retain=true, VAR thường không', () => {
    const { program, diagnostics } = compileSclProgram(DB_SRC, 'DB_RetProbe.db');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const db = program.dbs.find((d) => d.name === 'DB_RetProbe');
    expect(db?.fields.map((f) => [f.name, f.retain === true])).toEqual([
      ['r_bool', true],
      ['r_int', true],
      ['r_real', true],
      ['n_int', false],
    ]);
  });

  it('FB instance DB: stat_ret retain, stat_norm không', () => {
    const { program, diagnostics } = compileSclProgram(FB_SRC, 'FB_RetProbe.scl');
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const db = program.dbs.find((d) => d.name === 'DB_RetInst');
    const byName = new Map(db?.fields.map((f) => [f.name, f.retain === true]));
    expect(byName.get('stat_ret')).toBe(true);
    expect(byName.get('stat_norm')).toBe(false);
    const fb = program.blocks.find((b) => b.name === 'FB_RetProbe');
    expect(fb?.interface.static.map((v) => [v.name, v.retain === true])).toEqual([
      ['stat_ret', true],
      ['stat_norm', false],
    ]);
  });

  it('golden warm restart DB: r_int=777 giữ, n_int=555 về start 0', () => {
    const { program } = compileSclProgram(DB_SRC, 'DB_RetProbe.db');
    const plc = new SoftPlc(program, new Map(), { id: 'PLC1', scanPeriodMs: 10 });
    plc.start();
    plc.write('"DB_RetProbe".r_int', 777);
    plc.write('"DB_RetProbe".n_int', 555);
    plc.write('"DB_RetProbe".r_bool', true);
    plc.stop();
    plc.start();
    expect(plc.read('"DB_RetProbe".r_int')).toBe(777);
    expect(plc.read('"DB_RetProbe".n_int')).toBe(0);
    expect(plc.read('"DB_RetProbe".r_bool')).toBe(true);
  });

  it('VAR RETAIN trong FC → lỗi rõ (chỉ FB static/DB)', () => {
    const src = `FUNCTION "FC_X" : Int
VAR RETAIN
  a : Int;
END_VAR
BEGIN
  #FC_X := #a;
END_FUNCTION
`;
    const { diagnostics } = compileSclProgram(src, 'x.scl');
    expect(diagnostics.some((d) => d.severity === 'error' && d.code === 'SCL-U001')).toBe(true);
  });

  it('VAR RETAIN trong OB → lỗi rõ', () => {
    const src = `ORGANIZATION_BLOCK "Main"
VAR RETAIN
  a : Int;
END_VAR
BEGIN
END_ORGANIZATION_BLOCK
`;
    const { diagnostics } = compileSclProgram(src, 'x.scl');
    expect(diagnostics.some((d) => d.severity === 'error' && d.code === 'SCL-U001')).toBe(true);
  });
});
