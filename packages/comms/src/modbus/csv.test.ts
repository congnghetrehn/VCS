// Test xuất CSV mapping Modbus — @vcs/comms (M4 §6.3).
// Header đúng §6.3: table,address0,addressDisplay(addressBase),fc,tag,type,
// regs,access,unit,scaleRaw→Eng,controller. addressDisplay = address0 +
// addressBase; fc = FC đọc chính của bảng (discrete 2, coil 1, input 4,
// holding 3); hàng sắp theo bảng rồi địa chỉ; CSV kết thúc bằng newline.
import { describe, expect, it } from 'vitest';
import type { BrokerTag } from '@vcs/kernel';
import type { Scaling, SignalKind } from '@vcs/schemas';
import { defaultModbusServerConfig, type ModbusServerConfig } from './config.js';
import { buildModbusMapping, type ModbusMapping } from './mapping.js';
import { modbusMappingToCsv, MODBUS_CSV_HEADER } from './csv.js';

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
  } = {},
): BrokerTag {
  const t: BrokerTag = {
    name,
    type,
    area,
    address: '%I0.0',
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

function mustBuild(tags: readonly BrokerTag[], config: ModbusServerConfig): ModbusMapping {
  const r = buildModbusMapping(tags, config);
  if (!r.ok) throw new Error(`build lỗi: ${r.diagnostics.map((d) => d.message).join('; ')}`);
  return r.mapping;
}

describe('modbusMappingToCsv', () => {
  it('golden: header + 4 dòng đúng thứ tự bảng/địa chỉ (addressBase 1)', () => {
    const m = mustBuild(
      [
        tag('DI_Start', 'Bool', 'I', 'PLC1', { kind: 'DI' }),
        tag('DO_Run', 'Bool', 'Q', 'PLC1', { kind: 'DO', owner: 'controller', writable: false }),
        tag('AI_Temp', 'Int', 'I', 'PLC1', {
          kind: 'AI',
          scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 10, unit: 'bar' },
        }),
        tag('AO_Speed', 'DInt', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg({ addressBase: 1 }),
    );
    const csv = modbusMappingToCsv(m);
    expect(csv).toBe(
      [
        MODBUS_CSV_HEADER,
        'discrete,0,1,2,DI_Start,Bool,1,read,,,PLC1',
        'coil,0,1,1,DO_Run,Bool,1,read,,,PLC1',
        'input,0,1,4,AI_Temp,Int,1,read,bar,0-27648→0-10,PLC1',
        'holding,0,1,3,AO_Speed,DInt,2,read,,,PLC1',
        '',
      ].join('\n'),
    );
  });

  it('header đúng từng cột §6.3', () => {
    expect(MODBUS_CSV_HEADER).toBe(
      'table,address0,addressDisplay(addressBase),fc,tag,type,regs,access,unit,scaleRaw→Eng,controller',
    );
  });

  it('access: coil tự do writable → read/write; M không writable → read; DO (controller) → read', () => {
    const m = mustBuild(
      [
        tag('Free_Coil', 'Bool', 'M', 'PLC1', { writable: true }),
        tag('M_Ext', 'Bool', 'M', 'PLC1', { writable: false }),
        tag('DO_Run', 'Bool', 'Q', 'PLC1', { kind: 'DO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    const lines = modbusMappingToCsv(m).split('\n');
    expect(lines[1]).toContain(',Free_Coil,Bool,1,read/write,');
    expect(lines[2]).toContain(',M_Ext,Bool,1,read,');
    expect(lines[3]).toContain(',DO_Run,Bool,1,read,');
  });

  it('addressBase 0 → addressDisplay = address0', () => {
    const m = mustBuild([tag('A', 'Int', 'I', 'PLC1', { kind: 'AI' })], cfg({ addressBase: 0 }));
    expect(modbusMappingToCsv(m).split('\n')[1]).toMatch(/^input,0,0,/);
  });

  it('fc: discrete 2, coil 1, input 4, holding 3', () => {
    const m = mustBuild(
      [
        tag('D', 'Bool', 'I', 'PLC1', { kind: 'DI' }),
        tag('C', 'Bool', 'Q', 'PLC1', { kind: 'DO', owner: 'controller', writable: false }),
        tag('I', 'Int', 'I', 'PLC1', { kind: 'AI' }),
        tag('H', 'Int', 'Q', 'PLC1', { kind: 'AO', owner: 'controller', writable: false }),
      ],
      cfg(),
    );
    const rows = modbusMappingToCsv(m).split('\n').slice(1, 5);
    expect(rows.map((r) => r.split(',')[3])).toEqual(['2', '1', '4', '3']);
  });

  it('unit có dấu phẩy → ô được quote; scale ghi dạng rawMin-rawMax→engMin-engMax', () => {
    const m = mustBuild(
      [
        tag('AI_P', 'Int', 'I', 'PLC1', {
          kind: 'AI',
          scaling: { rawMin: 0, rawMax: 100, engMin: 0, engMax: 10, unit: 'm,bar' },
        }),
      ],
      cfg(),
    );
    const row = modbusMappingToCsv(m).split('\n')[1] as string;
    expect(row).toContain(',"m,bar",0-100→0-10,');
  });

  it('mapping rỗng → chỉ header + newline', () => {
    const m = mustBuild([], cfg());
    expect(modbusMappingToCsv(m)).toBe(`${MODBUS_CSV_HEADER}\n`);
  });

  it('cột controller ghi đúng controller của tag', () => {
    const m = mustBuild([tag('M_X', 'Int', 'M', 'PLC2')], cfg({ controller: '*' }));
    expect(modbusMappingToCsv(m).split('\n')[1]).toMatch(/,M_X,Int,1,read\/write,,,PLC2$/);
  });
});
