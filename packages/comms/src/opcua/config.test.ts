// Test cấu hình OPC UA server — @vcs/comms (M4 §5.1, §7).
import { describe, expect, it } from 'vitest';
import {
  defaultOpcUaServerConfig,
  effectiveNamespaceIndex,
  effectiveNamespaceUri,
  opcuaCommsFileSchema,
  opcuaOverridesFileSchema,
  opcuaServerConfigSchema,
} from './config.js';

describe('defaultOpcUaServerConfig (§18: port 4840, bind 127.0.0.1)', () => {
  it('mặc định đầy đủ', () => {
    const cfg = defaultOpcUaServerConfig('opcua-plc1', 'PLC1');
    expect(cfg.id).toBe('opcua-plc1');
    expect(cfg.controller).toBe('PLC1');
    expect(cfg.enabled).toBe(true);
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(4840);
    expect(cfg.path).toBe('');
    expect(cfg.nodeIdScheme).toBe('s7-1500');
    expect(cfg.namespaceIndex).toBeUndefined();
    expect(cfg.namespaceUri).toBeUndefined();
    expect(cfg.security.policies).toEqual(['None']);
    expect(cfg.security.modes).toEqual(['None']);
    expect(cfg.security.allowAnonymous).toBe(true);
    expect(cfg.security.users).toEqual([]);
    expect(cfg.security.autoTrustClients).toBe(false);
    expect(cfg.limits).toEqual({
      maxSessions: 20,
      maxSubscriptionsPerSession: 50,
      maxMonitoredItems: 20000,
      minSamplingIntervalMs: 50,
    });
    expect(cfg.expose.areas).toEqual(['I', 'Q', 'M', 'DB']);
    expect(cfg.expose.include).toBe('*');
    expect(cfg.expose.exclude).toEqual([]);
  });
});

describe('effectiveNamespaceIndex', () => {
  it('s7-1500 → 3; vcs → 2; cấu hình tường minh thắng', () => {
    const a = defaultOpcUaServerConfig('s1', 'PLC1');
    expect(effectiveNamespaceIndex(a)).toBe(3);
    const b = opcuaServerConfigSchema.parse({ id: 's2', controller: 'PLC1', nodeIdScheme: 'vcs' });
    expect(effectiveNamespaceIndex(b)).toBe(2);
    const c = opcuaServerConfigSchema.parse({ id: 's3', controller: 'PLC1', namespaceIndex: 5 });
    expect(effectiveNamespaceIndex(c)).toBe(5);
  });

  it('namespaceIndex < 2 → lỗi schema', () => {
    const r = opcuaServerConfigSchema.safeParse({ id: 's', controller: 'PLC1', namespaceIndex: 1 });
    expect(r.success).toBe(false);
  });
});

describe('effectiveNamespaceUri', () => {
  it('mặc định urn:vcs:<controller>; controller * → urn:vcs:<id>; tường minh thắng', () => {
    expect(effectiveNamespaceUri(defaultOpcUaServerConfig('opcua-plc1', 'PLC1'))).toBe('urn:vcs:PLC1');
    expect(effectiveNamespaceUri(defaultOpcUaServerConfig('opcua-all', '*'))).toBe('urn:vcs:opcua-all');
    const c = opcuaServerConfigSchema.parse({
      id: 's',
      controller: 'PLC1',
      namespaceUri: 'urn:example:plc1',
    });
    expect(effectiveNamespaceUri(c)).toBe('urn:example:plc1');
  });
});

describe('ràng buộc security (§7.3)', () => {
  it('Basic256Sha256 + modes [None] → lỗi', () => {
    const r = opcuaServerConfigSchema.safeParse({
      id: 's',
      controller: 'PLC1',
      security: { policies: ['Basic256Sha256'], modes: ['None'] },
    });
    expect(r.success).toBe(false);
  });

  it('Basic256Sha256 + SignAndEncrypt → ok', () => {
    const r = opcuaServerConfigSchema.safeParse({
      id: 's',
      controller: 'PLC1',
      security: { policies: ['Basic256Sha256'], modes: ['SignAndEncrypt'] },
    });
    expect(r.success).toBe(true);
  });

  it('allowAnonymous=false mà không có user → lỗi; có user → ok', () => {
    const bad = opcuaServerConfigSchema.safeParse({
      id: 's',
      controller: 'PLC1',
      security: { allowAnonymous: false, users: [] },
    });
    expect(bad.success).toBe(false);
    const ok = opcuaServerConfigSchema.safeParse({
      id: 's',
      controller: 'PLC1',
      security: { allowAnonymous: false, users: [{ name: 'scada', passwordEnv: 'VCS_OPC_PWD' }] },
    });
    expect(ok.success).toBe(true);
  });

  it('port 0 = cổng do OS cấp (P4.6, theo §13.2); port ngoài 0..65535 → lỗi', () => {
    expect(opcuaServerConfigSchema.safeParse({ id: 's', controller: 'PLC1', port: 0 }).success).toBe(true);
    expect(opcuaServerConfigSchema.safeParse({ id: 's', controller: 'PLC1', port: 65536 }).success).toBe(false);
  });
});

describe('opcuaCommsFileSchema / opcuaOverridesFileSchema', () => {
  it('comms.yaml không có opcuaServers → mảng rỗng', () => {
    expect(opcuaCommsFileSchema.parse({}).opcuaServers).toEqual([]);
  });

  it('overrides file: [{ tag, nodeId }] hợp lệ; thiếu trường → lỗi', () => {
    expect(
      opcuaOverridesFileSchema.parse([{ tag: 'START_PB', nodeId: 'ns=3;s="X"' }]),
    ).toEqual([{ tag: 'START_PB', nodeId: 'ns=3;s="X"' }]);
    expect(opcuaOverridesFileSchema.safeParse([{ tag: 'START_PB' }]).success).toBe(false);
    expect(opcuaOverridesFileSchema.safeParse([{ nodeId: 'ns=3;s="X"' }]).success).toBe(false);
  });
});
