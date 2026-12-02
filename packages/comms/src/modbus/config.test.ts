// Test config Modbus (zod) — @vcs/comms (M4 §6.3, §5.2).
// Mặc định: port 1502, host 127.0.0.1, unitIds [1], byteOrder ABCD,
// addressBase 0, gapPolicy zero, readOnlyException 3, unknownUnit ignore,
// maxConnections 16, idleTimeoutMs 60000, enabled true. controller bắt buộc.
import { describe, expect, it } from 'vitest';
import {
  defaultModbusServerConfig,
  modbusCommsFileSchema,
  modbusServerConfigSchema,
} from './config.js';

describe('modbusServerConfigSchema', () => {
  it('mặc định đúng khi chỉ cho id + controller', () => {
    const c = modbusServerConfigSchema.parse({ id: 'm1', controller: 'PLC1' });
    expect(c).toMatchObject({
      id: 'm1',
      controller: 'PLC1',
      enabled: true,
      port: 1502,
      host: '127.0.0.1',
      unitIds: [1],
      byteOrder: 'ABCD',
      addressBase: 0,
      gapPolicy: 'zero',
      readOnlyException: 3,
      unknownUnit: 'ignore',
      autoMap: { include: '*', memory: true },
      map: [],
      limits: { maxConnections: 16, idleTimeoutMs: 60000 },
    });
  });

  it('giữ giá trị đã cho: port, byteOrder DCBA, addressBase 1, gapPolicy exception, unitIds [1, 2]', () => {
    const c = modbusServerConfigSchema.parse({
      id: 'm1',
      controller: 'PLC1',
      port: 5020,
      byteOrder: 'DCBA',
      addressBase: 1,
      gapPolicy: 'exception',
      unknownUnit: 'exception',
      unitIds: [1, 2],
      readOnlyException: 2,
    });
    expect(c.port).toBe(5020);
    expect(c.byteOrder).toBe('DCBA');
    expect(c.addressBase).toBe(1);
    expect(c.gapPolicy).toBe('exception');
    expect(c.unknownUnit).toBe('exception');
    expect(c.unitIds).toEqual([1, 2]);
    expect(c.readOnlyException).toBe(2);
  });

  it('chấp nhận port 0 (hệ điều hành cấp cổng — mẫu §13.2, P4.6)', () => {
    const c = modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', port: 0 });
    expect(c.port).toBe(0);
  });

  it('từ chối: id rỗng, thiếu controller, port 65536, byteOrder lạ, addressBase 2, readOnlyException 1, unitIds rỗng/[256]', () => {
    expect(() => modbusServerConfigSchema.parse({ id: '', controller: 'PLC1' })).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm' })).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', port: 65536 })).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', byteOrder: 'GHEF' })).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', addressBase: 2 })).toThrow();
    expect(() =>
      modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', readOnlyException: 1 }),
    ).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', unitIds: [] })).toThrow();
    expect(() => modbusServerConfigSchema.parse({ id: 'm', controller: 'PLC1', unitIds: [256] })).toThrow();
  });

  it('từ chối: map: địa chỉ âm, bảng lạ, tag rỗng', () => {
    expect(() =>
      modbusServerConfigSchema.parse({
        id: 'm',
        controller: 'PLC1',
        map: [{ tag: 'A', table: 'holding', address: -1 }],
      }),
    ).toThrow();
    expect(() =>
      modbusServerConfigSchema.parse({
        id: 'm',
        controller: 'PLC1',
        map: [{ tag: 'A', table: 'foo', address: 0 }],
      }),
    ).toThrow();
    expect(() =>
      modbusServerConfigSchema.parse({
        id: 'm',
        controller: 'PLC1',
        map: [{ tag: '', table: 'holding', address: 0 }],
      }),
    ).toThrow();
  });

  it('defaultModbusServerConfig(id, controller) = parse tối thiểu', () => {
    const c = defaultModbusServerConfig('m1', 'PLC1');
    expect(c.id).toBe('m1');
    expect(c.controller).toBe('PLC1');
    expect(c.port).toBe(1502);
    expect(c.unitIds).toEqual([1]);
  });
});

describe('modbusCommsFileSchema', () => {
  it('file rỗng → modbusServers []; file có 1 server → parse đúng', () => {
    expect(modbusCommsFileSchema.parse({})).toEqual({ modbusServers: [] });
    const f = modbusCommsFileSchema.parse({
      modbusServers: [{ id: 'm1', controller: 'PLC1', port: 1502 }],
    });
    expect(f.modbusServers).toHaveLength(1);
    expect(f.modbusServers[0]?.id).toBe('m1');
  });

  it('server trong file thiếu controller → lỗi', () => {
    expect(() => modbusCommsFileSchema.parse({ modbusServers: [{ id: 'm1' }] })).toThrow();
  });
});
