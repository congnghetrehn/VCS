// Cấu hình OPC UA server — @vcs/comms (M4 §5.1 mục opcuaServers, §7).
// Validate bằng zod; lỗi schema → COM-E001 ở CLI/server. Ghi đè NodeId
// (M4 §7.1) đọc từ file comms/opcua-overrides.yaml: [{ tag, nodeId }] —
// file được P4.6/GatewayManager đọc và truyền vào server qua opts.overrides.

import { z } from 'zod';

export const OPCUA_POLICIES = ['None', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss'] as const;
export type OpcUaPolicy = (typeof OPCUA_POLICIES)[number];

export const OPCUA_MODES = ['None', 'Sign', 'SignAndEncrypt'] as const;
export type OpcUaMode = (typeof OPCUA_MODES)[number];

/** Mặc định namespaceIndex theo scheme (M4 §7.1: s7-1500 → ns=3, vcs → ns=2). */
export const DEFAULT_NAMESPACE_INDEX: Record<'s7-1500' | 'vcs', number> = {
  's7-1500': 3,
  vcs: 2,
};

export const opcuaUserSchema = z.object({
  name: z.string().min(1),
  /** Tên biến môi trường chứa mật khẩu (không lưu mật khẩu trong YAML, §7.3). */
  passwordEnv: z.string().min(1),
});

export type OpcUaUser = z.output<typeof opcuaUserSchema>;

export const opcuaSecuritySchema = z.object({
  policies: z.array(z.enum(OPCUA_POLICIES)).min(1).default(['None']),
  modes: z.array(z.enum(OPCUA_MODES)).min(1).default(['None']),
  allowAnonymous: z.boolean().default(true),
  users: z.array(opcuaUserSchema).default([]),
  /** true chỉ cho dev — bật là cảnh báo COM-W003 (§7.3). */
  autoTrustClients: z.boolean().default(false),
});

export type OpcUaSecurity = z.output<typeof opcuaSecuritySchema>;

export const opcuaExposeSchema = z.object({
  areas: z.array(z.enum(['I', 'Q', 'M', 'DB'])).min(1).default(['I', 'Q', 'M', 'DB']),
  include: z.string().default('*'),
  exclude: z.array(z.string()).default([]),
});

export type OpcUaExpose = z.output<typeof opcuaExposeSchema>;

export const opcuaLimitsSchema = z.object({
  maxSessions: z.number().int().min(1).default(20),
  maxSubscriptionsPerSession: z.number().int().min(1).default(50),
  maxMonitoredItems: z.number().int().min(1).default(20000),
  minSamplingIntervalMs: z.number().int().min(0).default(50),
});

export type OpcUaLimits = z.output<typeof opcuaLimitsSchema>;

export const opcuaServerConfigSchema = z
  .object({
    id: z.string().min(1),
    controller: z.string().min(1),
    enabled: z.boolean().default(true),
    host: z.string().default('127.0.0.1'),
    /** Cổng TCP; 0 = hệ điều hành cấp cổng (mẫu §13.2 cho test — server.port đọc lại cổng thật). */
    port: z.number().int().min(0).max(65535).default(4840),
    path: z.string().default(''),
    applicationName: z.string().default('VCS OPC UA Server'),
    nodeIdScheme: z.enum(['s7-1500', 'vcs']).default('s7-1500'),
    /** Chỉ số namespace mong muốn (≥ 2); mặc định theo scheme khi bỏ trống. */
    namespaceIndex: z.number().int().min(2).optional(),
    /** URI namespace riêng; mặc định urn:vcs:<controller> (controller '*' → urn:vcs:<id>). */
    namespaceUri: z.string().optional(),
    expose: opcuaExposeSchema.default({
      areas: ['I', 'Q', 'M', 'DB'],
      include: '*',
      exclude: [],
    }),
    security: opcuaSecuritySchema.default({
      policies: ['None'],
      modes: ['None'],
      allowAnonymous: true,
      users: [],
      autoTrustClients: false,
    }),
    limits: opcuaLimitsSchema.default({
      maxSessions: 20,
      maxSubscriptionsPerSession: 50,
      maxMonitoredItems: 20000,
      minSamplingIntervalMs: 50,
    }),
  })
  .superRefine((cfg, ctx) => {
    // Basic256Sha256 không đi với mode None (policy mã hóa yêu cầu ký/mã hóa).
    if (cfg.security.policies.includes('Basic256Sha256') && cfg.security.modes.length === 1 && cfg.security.modes[0] === 'None') {
      ctx.addIssue({
        code: 'custom',
        path: ['security', 'modes'],
        message: "policy Basic256Sha256 cần mode Sign hoặc SignAndEncrypt, không dùng None",
        params: { diagnosticCode: 'COM-E001' },
      });
    }
    // Không có anonymous và không có user → không ai đăng nhập được.
    if (!cfg.security.allowAnonymous && cfg.security.users.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['security'],
        message: 'allowAnonymous=false mà không có user nào — không client nào đăng nhập được',
        params: { diagnosticCode: 'COM-E001' },
      });
    }
  });

export type OpcUaServerConfig = z.output<typeof opcuaServerConfigSchema>;

/** Một dòng file ghi đè NodeId: comms/opcua-overrides.yaml (M4 §7.1). */
export const opcuaMappingOverrideSchema = z.object({
  tag: z.string().min(1),
  nodeId: z.string().min(1),
});

export type OpcUaMappingOverride = z.output<typeof opcuaMappingOverrideSchema>;

export const opcuaOverridesFileSchema = z.array(opcuaMappingOverrideSchema);

/** File comms.yaml — phần OPC UA (P4.4 thêm vào phần Modbus của P4.2). */
export const opcuaCommsFileSchema = z.object({
  opcuaServers: z.array(opcuaServerConfigSchema).default([]),
});

export type OpcUaCommsFile = z.output<typeof opcuaCommsFileSchema>;

/** Mặc định cho một server OPC UA (spec §18: port 4840, bind 127.0.0.1). */
export function defaultOpcUaServerConfig(id: string, controller: string): OpcUaServerConfig {
  return opcuaServerConfigSchema.parse({ id, controller });
}

/** NamespaceIndex hiệu lực: cấu hình tường minh thắng mặc định theo scheme. */
export function effectiveNamespaceIndex(cfg: OpcUaServerConfig): number {
  return cfg.namespaceIndex ?? DEFAULT_NAMESPACE_INDEX[cfg.nodeIdScheme];
}

/** NamespaceUri hiệu lực: cấu hình tường minh thắng mặc định theo controller. */
export function effectiveNamespaceUri(cfg: OpcUaServerConfig): string {
  if (cfg.namespaceUri !== undefined) return cfg.namespaceUri;
  return cfg.controller === '*' ? `urn:vcs:${cfg.id}` : `urn:vcs:${cfg.controller}`;
}
