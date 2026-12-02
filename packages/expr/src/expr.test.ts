// Test ngôn ngữ biểu thức M3 §5: lexer/parser/compile/functions/refs/lỗi.
// Mọi kỳ vọng số đều tính tay từ spec, không sao chép từ implementation.

import { describe, expect, it } from 'vitest';
import type { TagValue } from '@vcs/schemas';
import { printExpr } from './ast.js';
import type { CompiledExpr } from './compile.js';
import { compileExpr } from './compile.js';
import { lexExpr } from './lexer.js';
import { parseExpr } from './parser.js';
import { makeTestResolver } from './fixtures.js';

const resolver = makeTestResolver();

function compileOk(source: string): CompiledExpr {
  const r = compileExpr(source, resolver);
  if (!r.ok) throw new Error(`compile thất bại (không ngờ): ${JSON.stringify(r.diagnostics)}`);
  return r.compiled;
}

function compileErr(
  source: string,
): { code: string; line: number; col: number; message: string; hint: string | undefined }[] {
  const r = compileExpr(source, resolver);
  if (r.ok) throw new Error(`compile thành công (không ngờ): ${source}`);
  return r.diagnostics.map((d) => ({
    code: d.code,
    line: d.line ?? -1,
    col: d.col ?? -1,
    message: d.message,
    hint: d.hint,
  }));
}

/** Harness chạy expr theo bước: set giá trị → evaluate → commit. */
class Harness {
  readonly compiled: CompiledExpr;
  readonly values: TagValue[];

  constructor(source: string) {
    this.compiled = compileOk(source);
    this.values = this.compiled.refs.map((): TagValue => false);
  }

  set(name: string, value: TagValue): void {
    const ref = this.compiled.refs.find((r) => r.name === name);
    if (ref === undefined) throw new Error(`không có ref '${name}'`);
    this.values[ref.index] = value;
  }

  eval(nowMs: number): TagValue {
    return this.compiled.evaluate({ nowMs, values: this.values });
  }

  commit(nowMs: number): void {
    this.compiled.commit(nowMs);
  }

  step(nowMs: number, sets?: Record<string, TagValue>): TagValue {
    if (sets !== undefined) {
      for (const [name, value] of Object.entries(sets)) this.set(name, value);
    }
    const v = this.eval(nowMs);
    this.commit(nowMs);
    return v;
  }
}

describe('lexer', () => {
  it('tokenize số/bool/toán tử', () => {
    const r = lexExpr('RUN_FB == true and TEMP > 10');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens.map((t) => t.kind)).toEqual([
      'ident',
      'op',
      'bool',
      'ident',
      'ident',
      'op',
      'num',
      'eof',
    ]);
  });

  it('duration: 500ms/3s/2m/1h → ms', () => {
    const r = lexExpr('500ms 3s 2m 1h');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens.filter((t) => t.kind === 'duration').map((t) => t.value)).toEqual([500, 3000, 120000, 3600000]);
  });

  it('2min không phải duration (m dính chữ)', () => {
    const r = lexExpr('2min');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens.map((t) => t.kind)).toEqual(['num', 'ident', 'eof']);
  });

  it('tag quoted có dấu cách + escape', () => {
    const r = lexExpr('"Tên Có Dấu Cách" == true');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens[0]?.kind).toBe('quoted');
    expect(r.tokens[0]?.value).toBe('Tên Có Dấu Cách');
    const esc = lexExpr('"a\\"b"');
    expect(esc.ok).toBe(true);
    if (esc.ok) expect(esc.tokens[0]?.value).toBe('a"b');
  });

  it("string nháy đơn + escape", () => {
    const r = lexExpr("'RUN\\'NING'");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens[0]?.kind).toBe('str');
    expect(r.tokens[0]?.value).toBe("RUN'NING");
  });

  it('$ @ . ( ) ,', () => {
    const r = lexExpr('$M1.runFb, @M1.speedPct');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tokens.map((t) => t.kind)).toEqual([
      'dollar',
      'ident',
      'dot',
      'ident',
      'comma',
      'at',
      'ident',
      'dot',
      'ident',
      'eof',
    ]);
  });

  it("'=' đơn → TS-E006 kèm hint", () => {
    const r = lexExpr('RUN_FB = true');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('TS-E006');
    expect(r.diagnostics[0]?.hint).toContain('==');
  });

  it('chuỗi không đóng → TS-E006', () => {
    const r = lexExpr("'RUNNING");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('TS-E006');
    expect(r.diagnostics[0]?.col).toBe(1);
  });

  it("ký tự lạ '#' → TS-E006", () => {
    const r = lexExpr('RUN_FB # true');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.diagnostics[0]?.code).toBe('TS-E006');
  });
});

describe('parser: ưu tiên + kết hợp', () => {
  it('1 + 2 * 3 = 7', () => {
    expect(new Harness('1 + 2 * 3').eval(0)).toBe(7);
  });

  it('(1 + 2) * 3 = 9', () => {
    expect(new Harness('(1 + 2) * 3').eval(0)).toBe(9);
  });

  it('a or b and c = or(a, and(b, c))', () => {
    const parsed = parseExpr('START_PB or STOP_PB and RUN_FB');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(printExpr(parsed.ast)).toBe('START_PB or STOP_PB and RUN_FB');
    expect(parsed.ast.kind).toBe('binary');
    if (parsed.ast.kind === 'binary') {
      expect(parsed.ast.op).toBe('or');
      expect(parsed.ast.right.kind).toBe('binary');
    }
  });

  it('not a == b = not (a == b)', () => {
    const parsed = parseExpr('not RUN_FB == true');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(printExpr(parsed.ast)).toBe('not RUN_FB == true');
  });

  it('10 - 4 - 3 = 3 (kết hợp trái)', () => {
    expect(new Harness('10 - 4 - 3').eval(0)).toBe(3);
  });

  it('2 * 3 % 4 = 2', () => {
    expect(new Harness('2 * 3 % 4').eval(0)).toBe(2);
  });

  it('-2 * 3 = -6', () => {
    expect(new Harness('-2 * 3').eval(0)).toBe(-6);
  });

  it('so sánh nối tiếp → TS-E006', () => {
    const parsed = parseExpr('TEMP == 1 == true');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.diagnostics[0]?.code).toBe('TS-E006');
  });

  it('biểu thức rỗng → TS-E006', () => {
    const parsed = parseExpr('   ');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.diagnostics[0]?.code).toBe('TS-E006');
    expect(parsed.diagnostics[0]?.message).toContain('rỗng');
  });

  it('token thừa → TS-E006', () => {
    const parsed = parseExpr('TEMP 5');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.diagnostics[0]?.code).toBe('TS-E006');
  });

  it("thiếu ')' → TS-E006", () => {
    const parsed = parseExpr('(TEMP + 1');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.diagnostics[0]?.code).toBe('TS-E006');
  });
});

describe('refs: $role / @obs / đường dẫn', () => {
  it('$M1.runCmd resolve về RUN_CMD (Q, fast)', () => {
    const c = compileOk('$M1.runCmd == true');
    expect(c.refs).toHaveLength(1);
    expect(c.refs[0]?.name).toBe('$M1.runCmd');
    expect(c.refs[0]?.route).toBe('fast');
    expect(c.refs[0]?.type).toBe('bool');
  });

  it('@M1.speedPct route plant, kiểu number', () => {
    const c = compileOk('@M1.speedPct > 50');
    expect(c.refs).toHaveLength(1);
    expect(c.refs[0]?.name).toBe('@M1.speedPct');
    expect(c.refs[0]?.route).toBe('plant');
    expect(c.refs[0]?.type).toBe('number');
  });

  it("@M1.state == 'RUNNING' (string, nháy đơn)", () => {
    const h = new Harness("@M1.state == 'RUNNING'");
    h.set('@M1.state', 'RUNNING');
    expect(h.eval(0)).toBe(true);
    h.set('@M1.state', 'STOPPED');
    expect(h.eval(0)).toBe(false);
  });

  it('$M1.runFb đọc đúng giá trị', () => {
    const h = new Harness('$M1.runFb == true');
    h.set('$M1.runFb', true);
    expect(h.eval(0)).toBe(true);
  });

  it('tag lặp → 1 ref duy nhất (dedupe)', () => {
    const c = compileOk('RUN_FB == true and RUN_FB == false');
    expect(c.refs).toHaveLength(1);
    expect(c.refs[0]?.name).toBe('RUN_FB');
  });

  it('refs[] theo thứ tự xuất hiện đầu tiên', () => {
    const c = compileOk('TEMP + TEMP + SPEED');
    expect(c.refs.map((r) => r.name)).toEqual(['TEMP', 'SPEED']);
  });

  it('định tuyến: I/Q fast, M/DB slow', () => {
    const c = compileOk('START_PB and DB_FLAG and DB_VAL > 0');
    const byName = new Map(c.refs.map((r) => [r.name, r.route]));
    expect(byName.get('START_PB')).toBe('fast');
    expect(byName.get('DB_FLAG')).toBe('slow');
    expect(byName.get('DB_VAL')).toBe('slow');
  });

  it('$M1.speed kiểu number (kiểu của tag được gán)', () => {
    const c = compileOk('$M1.speed + 1');
    expect(c.type).toBe('number');
    expect(c.refs[0]?.name).toBe('$M1.speed');
  });
});

describe('hàm', () => {
  it('abs/min/max/round', () => {
    expect(new Harness('abs(0 - 5)').eval(0)).toBe(5);
    expect(new Harness('min(3, 1, 2)').eval(0)).toBe(1);
    expect(new Harness('max(3, 1, 2)').eval(0)).toBe(3);
    expect(new Harness('round(2.5)').eval(0)).toBe(3);
    expect(new Harness('round(2.4)').eval(0)).toBe(2);
  });

  it('eng() có scaling: raw 13824 → 50', () => {
    const h = new Harness('eng(SPEED)');
    h.set('SPEED', 13824);
    expect(h.eval(0)).toBe(50);
    h.set('SPEED', 0);
    expect(h.eval(0)).toBe(0);
    h.set('SPEED', 27648);
    expect(h.eval(0)).toBe(100);
  });

  it('eng() không scaling → identity', () => {
    const h = new Harness('eng(TEMP)');
    h.set('TEMP', 42.5);
    expect(h.eval(0)).toBe(42.5);
  });

  it('eng(@obs) → identity (đã là eng)', () => {
    const h = new Harness('eng(@M1.speedPct)');
    h.set('@M1.speedPct', 75);
    expect(h.eval(0)).toBe(75);
  });

  it('and/or ngắn mạch: kết quả đúng khi vế còn lại không cần đánh giá', () => {
    // Vế phải là rose() — nếu bị đánh giá ở lần đầu thì rose = false anyway;
    // kiểm logic ngắn mạch: false and X = false, true or X = true bất kể X.
    const h1 = new Harness('false and rose(RUN_FB)');
    h1.set('RUN_FB', true);
    expect(h1.eval(0)).toBe(false);
    const h2 = new Harness('true or rose(RUN_FB)');
    h2.set('RUN_FB', false);
    expect(h2.eval(0)).toBe(true);
    const h3 = new Harness('true and rose(RUN_FB)');
    h3.set('RUN_FB', true);
    expect(h3.step(0)).toBe(false); // lần đầu prev = hiện tại → rose false
    const h4 = new Harness('false or rose(RUN_FB)');
    h4.set('RUN_FB', true);
    expect(h4.step(0)).toBe(false);
  });

  it('hàm không tồn tại → TS-E006 + gợi ý', () => {
    const errs = compileErr('abss(TEMP)');
    expect(errs[0]?.code).toBe('TS-E006');
    expect(errs[0]?.hint).toContain('abs');
  });

  it('sai số đối số → TS-E006', () => {
    const errs = compileErr('abs(TEMP, TEMP)');
    expect(errs[0]?.code).toBe('TS-E006');
    expect(errs[0]?.message).toContain('1 đối số');
    const errs2 = compileErr('min()');
    expect(errs2[0]?.code).toBe('TS-E006');
  });

  it('rose(non-bool) → TS-E005', () => {
    const errs = compileErr('rose(TEMP)');
    expect(errs[0]?.code).toBe('TS-E005');
  });
});

describe('kiểu TS-E005', () => {
  it('true == 1 → TS-E005', () => {
    expect(compileErr('RUN_FB == 1')[0]?.code).toBe('TS-E005');
  });

  it('1 < true → TS-E005', () => {
    expect(compileErr('TEMP < true')[0]?.code).toBe('TS-E005');
  });

  it('true + 1 → TS-E005', () => {
    expect(compileErr('RUN_FB + 1')[0]?.code).toBe('TS-E005');
  });

  it('not 1 → TS-E005', () => {
    expect(compileErr('not TEMP')[0]?.code).toBe('TS-E005');
  });

  it('1 and true → TS-E005', () => {
    expect(compileErr('TEMP and true')[0]?.code).toBe('TS-E005');
  });

  it('abs(true) → TS-E005', () => {
    expect(compileErr('abs(RUN_FB)')[0]?.code).toBe('TS-E005');
  });

  it('since(1) → TS-E005', () => {
    expect(compileErr('since(TEMP)')[0]?.code).toBe('TS-E005');
  });

  it('"RUNNING" == true → TS-E005 + hint tên tag', () => {
    const errs = compileErr('"RUNNING" == true');
    expect(errs[0]?.code).toBe('TS-E005');
    expect(errs[0]?.hint).toContain('không trùng tên tag');
  });
});

describe('lỗi TS-E001/TS-E002 + gợi ý', () => {
  it("tag gõ sai 'RUN_FBB' → TS-E001 + gợi ý RUN_FB", () => {
    const errs = compileErr('RUN_FBB == true');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.hint).toContain('RUN_FB');
  });

  it('tag xa lạ → TS-E001 không gợi ý', () => {
    const errs = compileErr('ZZZZZ == true');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.hint).toContain('tags.yaml');
  });

  it('thiết bị không tồn tại → TS-E001', () => {
    const errs = compileErr('$XX.runCmd == true');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.message).toContain("thiết bị 'XX'");
  });

  it("role gõ sai '$M1.runCm' → TS-E002 + gợi ý runCmd", () => {
    const errs = compileErr('$M1.runCm == true');
    expect(errs[0]?.code).toBe('TS-E002');
    expect(errs[0]?.hint).toContain('runCmd');
  });

  it("role xa lạ '$M1.zzzz' → TS-E002 không gợi ý", () => {
    const errs = compileErr('$M1.zzzz == true');
    expect(errs[0]?.code).toBe('TS-E002');
    expect(errs[0]?.hint).toContain('equipment.yaml');
  });

  it("obs gõ sai '@M1.speedPc' → TS-E001 + gợi ý speedPct", () => {
    const errs = compileErr('@M1.speedPc > 0');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.hint).toContain('speedPct');
  });

  it("obs trên thiết bị lạ '@XX.speedPct' → TS-E001 thiết bị", () => {
    const errs = compileErr('@XX.speedPct > 0');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.message).toContain("thiết bị 'XX'");
  });

  it('"RUNNING" đứng một mình → string, không lỗi', () => {
    const c = compileOk('"RUNNING"');
    expect(c.type).toBe('string');
    expect(c.refs).toHaveLength(0);
    expect(c.evaluate({ nowMs: 0, values: [] })).toBe('RUNNING');
  });

  it('"Tên Có Dấu Cách" → ref', () => {
    const h = new Harness('"Tên Có Dấu Cách" == true');
    expect(h.compiled.refs).toHaveLength(1);
    expect(h.compiled.refs[0]?.name).toBe('Tên Có Dấu Cách');
    h.set('Tên Có Dấu Cách', true);
    expect(h.eval(0)).toBe(true);
  });

  it("vị trí lỗi chính xác: 'RUN_FB == tru' → col 11", () => {
    const errs = compileErr('RUN_FB == tru');
    expect(errs[0]?.code).toBe('TS-E001');
    expect(errs[0]?.line).toBe(1);
    expect(errs[0]?.col).toBe(11);
  });
});

describe('printExpr round-trip (đơn vị)', () => {
  it("print('1 + 2 * 3') giữ nguyên", () => {
    const parsed = parseExpr('1 + 2 * 3');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(printExpr(parsed.ast)).toBe('1 + 2 * 3');
  });

  it("print('a and (b or c)') giữ ngoặc", () => {
    const parsed = parseExpr('START_PB and (STOP_PB or RUN_FB)');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(printExpr(parsed.ast)).toBe('START_PB and (STOP_PB or RUN_FB)');
  });

  it("print('not (a == b)') bỏ ngoặc thừa: 'not' liên kết lỏng hơn '==' nên 'not a == b' đã là not(a == b)", () => {
    const parsed = parseExpr('not (RUN_FB == true)');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(printExpr(parsed.ast)).toBe('not RUN_FB == true');
  });

  it("print(\"@M.state == 'RUNNING'\") giữ nháy đơn", () => {
    const parsed = parseExpr("@M1.state == 'RUNNING'");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(printExpr(parsed.ast)).toBe("@M1.state == 'RUNNING'");
  });
});

describe('history: prev/rose/fell/changed/since (tính tay)', () => {
  it('rose: false@0 → true@10 → true@20 → false@30 = false,true,false,false', () => {
    const h = new Harness('rose(RUN_FB)');
    expect(h.step(0, { RUN_FB: false })).toBe(false);
    expect(h.step(10, { RUN_FB: true })).toBe(true);
    expect(h.step(20, { RUN_FB: true })).toBe(false);
    expect(h.step(30, { RUN_FB: false })).toBe(false);
  });

  it('fell: true@0 → true@10 → false@20 = false,false,true', () => {
    const h = new Harness('fell(RUN_FB)');
    expect(h.step(0, { RUN_FB: true })).toBe(false);
    expect(h.step(10, { RUN_FB: true })).toBe(false);
    expect(h.step(20, { RUN_FB: false })).toBe(true);
  });

  it('changed: false→true→true→false = false,true,false,true', () => {
    const h = new Harness('changed(RUN_FB)');
    expect(h.step(0, { RUN_FB: false })).toBe(false);
    expect(h.step(10, { RUN_FB: true })).toBe(true);
    expect(h.step(20, { RUN_FB: true })).toBe(false);
    expect(h.step(30, { RUN_FB: false })).toBe(true);
  });

  it('since: true từ t=10 → 0@10, 10@20, 20@30; false@40 → 0, 10@50', () => {
    const h = new Harness('since(RUN_FB)');
    expect(h.step(0, { RUN_FB: false })).toBe(0);
    expect(h.step(10, { RUN_FB: true })).toBe(0);
    expect(h.step(20, { RUN_FB: true })).toBe(10);
    expect(h.step(30, { RUN_FB: true })).toBe(20);
    expect(h.step(40, { RUN_FB: false })).toBe(0);
    expect(h.step(50, { RUN_FB: false })).toBe(10);
  });

  it('prev số: TEMP 10→20→20 = 10,20,20 (lần đầu prev = hiện tại)', () => {
    const h = new Harness('prev(TEMP)');
    expect(h.step(0, { TEMP: 10 })).toBe(10);
    expect(h.step(10, { TEMP: 20 })).toBe(10);
    expect(h.step(20, { TEMP: 20 })).toBe(20);
  });

  it('reset() xóa history: rose lại false', () => {
    const h = new Harness('rose(RUN_FB)');
    h.step(0, { RUN_FB: false });
    expect(h.step(10, { RUN_FB: true })).toBe(true);
    h.compiled.reset();
    h.set('RUN_FB', true);
    expect(h.eval(20)).toBe(false);
  });

  it('hai history call độc lập: rose(a) or fell(b)', () => {
    const h = new Harness('rose(START_PB) or fell(STOP_PB)');
    expect(h.step(0, { START_PB: false, STOP_PB: true })).toBe(false);
    expect(h.step(10, { START_PB: true, STOP_PB: true })).toBe(true);
    expect(h.step(20, { START_PB: true, STOP_PB: false })).toBe(true);
    expect(h.step(30, { START_PB: true, STOP_PB: false })).toBe(false);
  });

  it('prev lồng nhau: prev(rose(x)) dùng slot riêng', () => {
    const h = new Harness('prev(rose(RUN_FB))');
    // rose: F@0, T@10, F@20, F@30 → prev(rose): F@0, F@10, T@20, F@30
    expect(h.step(0, { RUN_FB: false })).toBe(false);
    expect(h.step(10, { RUN_FB: true })).toBe(false);
    expect(h.step(20, { RUN_FB: true })).toBe(true);
    expect(h.step(30, { RUN_FB: false })).toBe(false);
  });

  it('chia/modulo cho 0 → 0', () => {
    expect(new Harness('10 / 0').eval(0)).toBe(0);
    expect(new Harness('10 % 0').eval(0)).toBe(0);
  });

  it('duration literal là số ms: 500ms + 500 = 1000', () => {
    expect(new Harness('500ms + 500').eval(0)).toBe(1000);
    expect(new Harness('3s == 3000').eval(0)).toBe(true);
  });
});
