// Test mapping Modbus — @vcs/comms (M4 §6.3, §13.1: map ≥ 10).
// buildModbusMapping trả { ok, mapping } | { ok: false, diagnostics } (không
// ném); lỗi có mã COM-E001/E011/E012 trong diagnostics. Bảng: discrete (DI
// Bool), coil (DO/Bool tự do/M/DB Bool), input (AI số), holding (AO/số tự
// do/M/DB số). Bool = 1 bit, số = regs(kiểu).
import { describe, expect, it } from 'vitest';
import type { BrokerTag } from '@vcs/kernel';
import type { Diagnostic, Scaling, SignalKind } from '@vcs/schemas';
import { defaultModbusServerConfig, type ModbusServerConfig } from './config.js';
import {
  buildModbusMapping,
  lookupAddress,
  mappingAssignments,
  matchGlob,
  tableForTag,
  type ModbusMapping,
} from './mapping.js';
import { modbusLockToYaml, parseModbusLock, type ModbusLock } from './lock.js';

function tag(
  name: string,
  type: BrokerTag['type'],
  area: 'I' | 'Q' | 'M' | 'DB',
  controller: string,
  opts: {
    kind?: SignalKind | null;
    owner?: BrokerTag['owner'];
    writable?: boolean;
    scaling?: Scaling;
    address?: string;
  } = {},
): BrokerTag {
  const t: BrokerTag = {
    name,
    type,
    area,
    address: opts.address ?? (area === 'I' ? '%I0.0' : area === 'Q' ? '%Q0.0' : area === 'M' ? '%M0.0' : '%DB1.DBX0.0'),
    controller,
    kind: opts.kind ?? null,
    owner: opts.owner ?? 'free',
    writable: opts.writable ?? (opts.owner ?? 'free') === 'free',
  };
  if (opts.scaling !== undefined) t.scaling = opts.scaling;
  return t;
}

function cfg(overrides: Partial<ModbusServerConfig> = {}): ModbusServerConfig {
  return { ...defaultModbusServerConfig('modbus1', 'PLC1'), ...overrides };
}

function mustBuild(tags: readonly BrokerTag[], config: ModbusServerConfig, lock?: ModbusLock): ModbusMapping {
  const r = buildModbusMapping(tags, config, lock);
  if (!r.ok) {
    throw new Error(`buildModbusMapping phải ok, nhận lỗi: ${r.diagnostics.map((d) => d.message).join('; ')}`);
  }
  return r.mapping;
}

function mustFail(tags: readonly BrokerTag[], config: ModbusServerConfig, lock?: ModbusLock): Diagnostic[] {
  const r = buildModbusMapping(tags, config, lock);
  if (r.ok) throw new Error('buildModbusMapping phải lỗi nhưng lại ok');
  return r.diagnostics;
}

describe('tableForTag / matchGlob', () => {
  it('DI→discrete, DO→coil, AI→input, AO→holding; String→null', () => {
    expect(tableForTag(tag('A', 'Bool', 'I', 'PLC1', { kind: 'DI' }))).toBe('discrete');
    expect(tableForTag(tag('A', 'Bool', 'Q', 'PLC1', { kind: 'DO' }))).toBe('coil');
    expect(tableForTag(tag('A', 'Int', 'I', 'PLC1', { kind: 'AI' }))).toBe('input');
    expect(tableForTag(tag('A', 'Int', 'Q', 'PLC1', { kind: 'AO' }))).toBe('holding');
    expect(tableForTag(tag('A', 'String', 'M', 'PLC1'))).toBeNull();
  });

  it('Bool tự do/M/DB→coil; số tự do/M/DB→holding; DO owner controller không map khi kind null', () => {
    expect(tableForTag(tag('A', 'Bool', 'M', 'PLC1'))).toBe('coil');
    expect(tableForTag(tag('A', 'Int', 'DB', 'PLC1'))).toBe('holding');
    expect(tableForTag(tag('A', 'Int', 'I', 'PLC1', { kind: null, owner: 'free' }))).toBe('holding');
    expect(tableForTag(tag('A', 'Int', 'I', 'PLC1', { kind: null, owner: 'controller' }))).toBeNull();
  });

  it("P4.3 (OQ-412 điểm 13): Bool I/Q kind null (tag tự do) → coil, KHÔNG phải discrete — theo bảng §6.3 (area I/Q không ghi đè; kind null = free)", () => {
    expect(tableForTag(tag('Free_I', 'Bool', 'I', 'PLC1', { kind: null, owner: 'free' }))).toBe('coil');
    expect(tableForTag(tag('Free_Q', 'Bool', 'Q', 'PLC1', { kind: null, owner: 'free' }))).toBe('coil');
    const m = mustBuild(
      [
        tag('Free_I', 'Bool', 'I', 'PLC1', { kind: null, owner: 'free' }),
        tag('Free_Q', 'Bool', 'Q', 'PLC1', { kind: null, owner: 'free' }),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.table, e.address, e.tag])).toEqual([
      ['coil', 0, 'Free_I'],
      ['coil', 1, 'Free_Q'],
    ]);
  });

  it("matchGlob: '*' khớp mọi tên; 'PT_*' chỉ khớp tiền tố; '?' = 1 ký tự", () => {
    expect(matchGlob('*', 'PT_101')).toBe(true);
    expect(matchGlob('PT_*', 'PT_101')).toBe(true);
    expect(matchGlob('PT_*', 'FT_201')).toBe(false);
    expect(matchGlob('PT_10?', 'PT_101')).toBe(true);
    expect(matchGlob('PT_10?', 'PT_1011')).toBe(false);
  });
});

describe('autoMap cơ bản', () => {
  it('DI Bool → discrete, DO Bool → coil, AI Int → input, AO Int → holding', () => {
    const m = mustBuild(
      [
        tag('DI_Start', 'Bool', 'I', 'PLC1', { kind: 'DI' }),
        tag('DO_Run', 'Bool', 'Q', 'PLC1', { kind: 'DO', owner: 'controller', writable: false }),
        tag('AI_Temp', 'Int', 'I', 'PLC1', { kind: 'AI' }),
        tag('AO_Speed', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.table, e.address, e.tag, e.regs])).toEqual([
      ['discrete', 0, 'DI_Start', 1],
      ['coil', 0, 'DO_Run', 1],
      ['input', 0, 'AI_Temp', 1],
      ['holding', 0, 'AO_Speed', 1],
    ]);
    expect(m.serverId).toBe('modbus1');
    expect(m.byteOrder).toBe('ABCD');
  });

  it('Bool tự do/M/DB → coil; số tự do/M/DB → holding; String bị bỏ', () => {
    const m = mustBuild(
      [
        tag('M_Flag', 'Bool', 'M', 'PLC1'),
        tag('DB_Count', 'DInt', 'DB', 'PLC1'),
        tag('M_Note', 'String', 'M', 'PLC1'),
        tag('Free_Real', 'Real', 'I', 'PLC1'),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.table, e.address, e.tag])).toEqual([
      ['coil', 0, 'M_Flag'],
      ['holding', 0, 'DB_Count'],
      ['holding', 2, 'Free_Real'],
    ]);
  });

  it('nhiều word liên tiếp, không căn chẵn: Int@0, DInt@1-2, Int@3', () => {
    const m = mustBuild(
      [
        tag('A', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
        tag('B', 'DInt', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
        tag('C', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.address, e.regs])).toEqual([
      [0, 1],
      [1, 2],
      [3, 1],
    ]);
    expect(m.maxAddress.holding).toBe(3);
  });

  it('LReal chiếm 4 thanh ghi; tag sau bắt đầu ngay sau', () => {
    const m = mustBuild(
      [
        tag('L', 'LReal', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
        tag('I', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.address, e.regs])).toEqual([
      [0, 4],
      [4, 1],
    ]);
  });

  it('memory:false → M/DB không tự map; map: vẫn được', () => {
    const c = cfg({ autoMap: { include: '*', memory: false } });
    const m = mustBuild([tag('M_Flag', 'Bool', 'M', 'PLC1'), tag('DB_X', 'Int', 'DB', 'PLC1')], c);
    expect(m.entries).toEqual([]);
    const m2 = mustBuild([tag('M_Flag', 'Bool', 'M', 'PLC1')], {
      ...c,
      map: [{ tag: 'M_Flag', table: 'coil', address: 5 }],
    });
    expect(m2.entries.map((e) => [e.table, e.address])).toEqual([['coil', 5]]);
  });

  it('include glob: chỉ tag khớp mẫu được map', () => {
    const c = cfg({ autoMap: { include: 'PT_*', memory: true } });
    const m = mustBuild(
      [tag('PT_101', 'Int', 'I', 'PLC1', { kind: 'AI' }), tag('FT_201', 'Int', 'I', 'PLC1', { kind: 'AI' })],
      c,
    );
    expect(m.entries.map((e) => e.tag)).toEqual(['PT_101']);
  });

  it("controller: chỉ tag thuộc controller đó được map; '*' map tất cả", () => {
    const m = mustBuild(
      [tag('A', 'Int', 'I', 'PLC1', { kind: 'AI' }), tag('B', 'Int', 'I', 'PLC2', { kind: 'AI' })],
      cfg({ controller: 'PLC1' }),
    );
    expect(m.entries.map((e) => e.tag)).toEqual(['A']);
    const mAll = mustBuild(
      [tag('A', 'Int', 'I', 'PLC1', { kind: 'AI' }), tag('B', 'Int', 'I', 'PLC2', { kind: 'AI' })],
      cfg({ controller: '*' }),
    );
    expect(mAll.entries.map((e) => e.tag)).toEqual(['A', 'B']);
  });

  it('access: coil/holding writable → read/write; ngược lại read', () => {
    const m = mustBuild(
      [
        tag('Free_Coil', 'Bool', 'M', 'PLC1', { writable: true }),
        tag('DO_Run', 'Bool', 'Q', 'PLC1', { kind: 'DO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    expect(m.entries.map((e) => [e.tag, e.access])).toEqual([
      ['Free_Coil', 'read/write'],
      ['DO_Run', 'read'],
    ]);
  });
});

describe('map: ghi đè', () => {
  it('DI Bool → coil 5 (ghi đè bảng mặc định)', () => {
    const m = mustBuild([tag('DI_Start', 'Bool', 'I', 'PLC1', { kind: 'DI' })], {
      ...cfg(),
      map: [{ tag: 'DI_Start', table: 'coil', address: 5 }],
    });
    expect(m.entries).toHaveLength(1);
    expect(m.entries[0]).toMatchObject({ table: 'coil', address: 5, tag: 'DI_Start' });
  });

  it('hai map: chồng địa chỉ → COM-E011 (nêu cả hai tag)', () => {
    const diags = mustFail(
      [tag('A', 'Int', 'Q', 'PLC1'), tag('B', 'Int', 'Q', 'PLC1')],
      {
        ...cfg(),
        map: [
          { tag: 'A', table: 'holding', address: 0 },
          { tag: 'B', table: 'holding', address: 0 },
        ],
      },
    );
    expect(diags[0]?.code).toBe('COM-E011');
    expect(diags[0]?.message).toContain("'A'");
    expect(diags[0]?.message).toContain("'B'");
  });

  it('chồng từng phần: DInt@0-1 + Int@1 → COM-E011', () => {
    const diags = mustFail(
      [tag('A', 'DInt', 'Q', 'PLC1'), tag('B', 'Int', 'Q', 'PLC1')],
      {
        ...cfg(),
        map: [
          { tag: 'A', table: 'holding', address: 0 },
          { tag: 'B', table: 'holding', address: 1 },
        ],
      },
    );
    expect(diags[0]?.code).toBe('COM-E011');
  });

  it('map: tag không tồn tại → COM-E001; tag trùng 2 lần → COM-E001', () => {
    const d1 = mustFail([tag('A', 'Int', 'Q', 'PLC1')], {
      ...cfg(),
      map: [{ tag: 'Ghost', table: 'holding', address: 0 }],
    });
    expect(d1[0]?.code).toBe('COM-E001');
    expect(d1[0]?.message).toContain("'Ghost'");
    const d2 = mustFail([tag('A', 'Int', 'Q', 'PLC1')], {
      ...cfg(),
      map: [
        { tag: 'A', table: 'holding', address: 0 },
        { tag: 'A', table: 'holding', address: 2 },
      ],
    });
    expect(d2[0]?.code).toBe('COM-E001');
    expect(d2[0]?.message).toContain('2 lần');
  });

  it('map: sai kiểu bảng → COM-E001 (Bool vào holding, Int vào coil)', () => {
    const d1 = mustFail([tag('A', 'Bool', 'Q', 'PLC1')], {
      ...cfg(),
      map: [{ tag: 'A', table: 'holding', address: 0 }],
    });
    expect(d1[0]?.code).toBe('COM-E001');
    const d2 = mustFail([tag('A', 'Int', 'Q', 'PLC1')], {
      ...cfg(),
      map: [{ tag: 'A', table: 'coil', address: 0 }],
    });
    expect(d2[0]?.code).toBe('COM-E001');
  });

  it('map: tag String → COM-E012', () => {
    const diags = mustFail([tag('A', 'String', 'M', 'PLC1')], {
      ...cfg(),
      map: [{ tag: 'A', table: 'holding', address: 0 }],
    });
    expect(diags[0]?.code).toBe('COM-E012');
  });

  it('nhiều lỗi gom hết vào diagnostics (không dừng ở lỗi đầu)', () => {
    const diags = mustFail(
      [tag('A', 'Int', 'Q', 'PLC1')],
      {
        ...cfg(),
        map: [
          { tag: 'Ghost1', table: 'holding', address: 0 },
          { tag: 'Ghost2', table: 'holding', address: 1 },
        ],
      },
    );
    expect(diags).toHaveLength(2);
    expect(diags.map((d) => d.code)).toEqual(['COM-E001', 'COM-E001']);
  });
});

describe('lookupAddress', () => {
  it('tag 2 word: wordIndex 0/1 đúng; địa chỉ ngoài khoảng → undefined', () => {
    const m = mustBuild(
      [
        tag('B', 'DInt', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
        tag('C', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    expect(lookupAddress(m, 'holding', 0)).toMatchObject({ entry: { tag: 'B' }, wordIndex: 0 });
    expect(lookupAddress(m, 'holding', 1)).toMatchObject({ entry: { tag: 'B' }, wordIndex: 1 });
    expect(lookupAddress(m, 'holding', 2)).toMatchObject({ entry: { tag: 'C' }, wordIndex: 0 });
    expect(lookupAddress(m, 'holding', 3)).toBeUndefined();
  });
});

describe('khóa (lock)', () => {
  function lockedFixture() {
    const tags = [
      tag('A', 'Bool', 'I', 'PLC1', { kind: 'DI' }),
      tag('B', 'Int', 'I', 'PLC1', { kind: 'AI' }),
      tag('C', 'DInt', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
    ];
    const m = mustBuild(tags, cfg());
    const lock: ModbusLock = {
      schemaVersion: 1,
      serverId: 'modbus1',
      assignments: mappingAssignments(m),
    };
    const yaml = modbusLockToYaml(lock);
    return { tags, m, lock, yaml };
  }

  it('lock yaml tất định (chạy 2 lần giống nhau) + parse lại được', () => {
    const { m, yaml } = lockedFixture();
    const lock: ModbusLock = {
      schemaVersion: 1,
      serverId: 'modbus1',
      assignments: mappingAssignments(m),
    };
    expect(modbusLockToYaml(lock)).toBe(yaml);
    const parsed = parseModbusLock(yaml, 'modbus1');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('parse phải ok');
    expect(parsed.lock.serverId).toBe('modbus1');
    expect(parsed.lock.assignments.map((a) => [a.table, a.address, a.tag])).toEqual([
      ['discrete', 0, 'A'],
      ['input', 0, 'B'],
      ['holding', 0, 'C'],
    ]);
  });

  it('khóa giữ địa chỉ khi tag bị xóa (lỗ không tái dùng); tag mới nối sau max; lock tái sinh vẫn giữ tag đã xóa', () => {
    const { tags, yaml } = lockedFixture();
    const parsed = parseModbusLock(yaml, 'modbus1');
    if (!parsed.ok) throw new Error('parse phải ok');
    const kept = tags.filter((t) => t.name !== 'B');
    kept.push(tag('D', 'Int', 'I', 'PLC1', { kind: 'AI' }));
    const m2 = mustBuild(kept, cfg(), parsed.lock);
    // B (input 0) đã xóa → D nhận input 1 (lỗ 0 không tái dùng).
    const d = m2.entries.find((e) => e.tag === 'D');
    expect(d).toMatchObject({ table: 'input', address: 1 });
    expect(m2.maxAddress.input).toBe(1);
    expect(m2.entries.find((e) => e.tag === 'A')).toMatchObject({ table: 'discrete', address: 0 });
    expect(m2.entries.find((e) => e.tag === 'C')).toMatchObject({ table: 'holding', address: 0, regs: 2 });
    // Lỗ của B nằm trong holes và được phát lại khi sinh lock mới.
    expect(m2.holes.map((h) => h.tag)).toContain('B');
    const relock = parseModbusLock(
      modbusLockToYaml({ schemaVersion: 1, serverId: 'modbus1', assignments: mappingAssignments(m2) }),
      'modbus1',
    );
    expect(relock.ok).toBe(true);
    if (!relock.ok) throw new Error('parse phải ok');
    expect(relock.lock.assignments.map((a) => a.tag)).toContain('B');
    // Chu kỳ thứ 3: từ lock tái sinh, D vẫn ở input 1 (lỗ B vẫn giữ).
    const m3 = mustBuild(kept, cfg(), relock.lock);
    expect(m3.entries.find((e) => e.tag === 'D')).toMatchObject({ table: 'input', address: 1 });
  });

  it('map: thắng lock: tag khóa được map: sang chỗ khác, địa chỉ khóa cũ thành lỗ', () => {
    const { tags, yaml } = lockedFixture();
    const parsed = parseModbusLock(yaml, 'modbus1');
    if (!parsed.ok) throw new Error('parse phải ok');
    const m2 = mustBuild(tags, cfg({ map: [{ tag: 'A', table: 'coil', address: 7 }] }), parsed.lock);
    expect(m2.entries.find((e) => e.tag === 'A')).toMatchObject({ table: 'coil', address: 7 });
    expect(m2.holes.map((h) => [h.table, h.address, h.tag])).toContainEqual(['discrete', 0, 'A']);
  });

  it('lock sai serverId → COM-E001; yaml hỏng → COM-E001; schemaVersion sai → COM-E001', () => {
    const badServer = parseModbusLock('serverId: other\nschemaVersion: 1\nassignments: []\n', 'modbus1');
    expect(badServer.ok).toBe(false);
    if (badServer.ok) throw new Error('parse phải lỗi');
    expect(badServer.diagnostics[0]?.code).toBe('COM-E001');
    const badYaml = parseModbusLock('serverId: [unclosed', 'modbus1');
    expect(badYaml.ok).toBe(false);
    const badVersion = parseModbusLock(
      'serverId: modbus1\nschemaVersion: 2\nassignments: []\n',
      'modbus1',
    );
    expect(badVersion.ok).toBe(false);
  });

  it('lock: tag khóa đổi kiểu (Bool→Int) nhưng vẫn ở discrete → COM-E001', () => {
    const { yaml } = lockedFixture();
    const parsed = parseModbusLock(yaml, 'modbus1');
    if (!parsed.ok) throw new Error('parse phải ok');
    const changed = [
      tag('A', 'Int', 'I', 'PLC1', { kind: 'DI' }),
      tag('B', 'Int', 'I', 'PLC1', { kind: 'AI' }),
      tag('C', 'DInt', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
    ];
    const diags = mustFail(changed, cfg(), parsed.lock);
    expect(diags[0]?.code).toBe('COM-E001');
  });

  it('lock: hai tag khóa chồng nhau → COM-E011', () => {
    const lock: ModbusLock = {
      schemaVersion: 1,
      serverId: 'modbus1',
      assignments: [
        { tag: 'A', table: 'holding', address: 0, regs: 2 },
        { tag: 'B', table: 'holding', address: 1, regs: 1 },
      ],
    };
    const diags = mustFail(
      [tag('A', 'DInt', 'Q', 'PLC1'), tag('B', 'Int', 'Q', 'PLC1')],
      cfg(),
      lock,
    );
    expect(diags[0]?.code).toBe('COM-E011');
  });
});
