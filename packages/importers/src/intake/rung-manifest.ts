// Manifest + resolver + health sidecar rung — @vcs/importers (M6.8,
// P6.8.1 docs/plans/P6.8.1.md mục 4). Thứ tự binary: cấu hình nội bộ
// server/Electron resources → sidecars/rung cạnh bản phát hành/kit → env
// VCS_RUNG_BIN tường minh. Không PATH mặc định, không tự tải mạng.
// Sai checksum/version/doctor fail/thiếu binary → diagnostic INTAKE-*,
// phần còn lại của VCS chạy bình thường.

import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Diagnostic } from '@vcs/schemas';
import {
  intakeDiag,
  resolveIntakeLimits,
  type IntakeLimits,
  type RungBinarySource,
  type RungHealth,
} from './model.js';
import { parseSidecarJson, runSidecar, rungDoctorSchema } from './rung-sidecar.js';

const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);

function isSafeRelativePath(p: string): boolean {
  return (
    p.length > 0 &&
    !isAbsolute(p) &&
    !p.startsWith('/') &&
    !p.startsWith('\\') &&
    !/^[A-Za-z]:/.test(p) &&
    !p.split(/[\\/]/).includes('..')
  );
}

export const rungManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.literal('rung'),
  version: z.string().min(1),
  expectedModelVersion: z.number().int().min(1),
  expectedCanonicalVersion: z.number().int().min(1),
  source: z.strictObject({
    project: z.string().min(1),
    release: z.string().min(1),
    url: z.string().startsWith('https://'),
    note: z.string(),
  }),
  license: z.strictObject({
    spdx: z.string().min(1),
    noticeFile: z.string().min(1),
    licenseFileInArchive: z.string().min(1),
    thirdPartyLicensesDirInArchive: z.string().min(1),
    note: z.string(),
  }),
  binaries: z
    .array(
      z
        .strictObject({
          platform: z.string().min(1),
          arch: z.string().min(1),
          relativePath: z.string().refine(isSafeRelativePath, 'đường dẫn tương đối không an toàn'),
          sizeBytes: z.number().int().positive().nullable(),
          sha256: sha256Hex.nullable(),
          archiveName: z.string().nullable(),
          archiveSha256: sha256Hex.nullable(),
          verified: z.boolean(),
          verifiedNote: z.string(),
        })
        .superRefine((entry, ctx) => {
          if (entry.verified && (entry.sha256 === null || entry.sizeBytes === null)) {
            ctx.addIssue({
              code: 'custom',
              message: 'entry verified phải có sha256 + sizeBytes đo thật',
            });
          }
          if (!entry.verified && (entry.sha256 !== null || entry.sizeBytes !== null)) {
            ctx.addIssue({
              code: 'custom',
              message: 'entry chưa verify phải để sha256/sizeBytes null tường minh',
            });
          }
        }),
    )
    .min(1),
});
export type RungManifest = z.infer<typeof rungManifestSchema>;
export type RungManifestEntry = RungManifest['binaries'][number];

export function parseRungManifest(
  raw: unknown,
): { ok: true; value: RungManifest } | { ok: false; diagnostic: Diagnostic } {
  const parsed = rungManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      diagnostic: intakeDiag('INTAKE-E004', `manifest sidecar rung không hợp lệ — ${issues}`),
    };
  }
  const seen = new Set<string>();
  for (const entry of parsed.data.binaries) {
    const key = `${entry.platform}-${entry.arch}`;
    if (seen.has(key)) {
      return {
        ok: false,
        diagnostic: intakeDiag('INTAKE-E004', `manifest sidecar rung trùng entry ${key}`),
      };
    }
    seen.add(key);
  }
  return { ok: true, value: parsed.data };
}

export async function loadRungManifest(
  sidecarDir: string,
): Promise<
  | { ok: true; value: RungManifest; manifestPath: string }
  | { ok: false; diagnostic: Diagnostic }
> {
  const manifestPath = join(sidecarDir, 'manifest.json');
  let text: string;
  try {
    text = await readFile(manifestPath, 'utf8');
  } catch (err) {
    return {
      ok: false,
      diagnostic: intakeDiag(
        'INTAKE-E004',
        `không đọc được manifest sidecar rung tại ${manifestPath} (${err instanceof Error ? err.message : String(err)})`,
        manifestPath,
      ),
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch (err) {
    return {
      ok: false,
      diagnostic: intakeDiag(
        'INTAKE-E004',
        `manifest sidecar rung không phải JSON tại ${manifestPath} (${err instanceof Error ? err.message : String(err)})`,
        manifestPath,
      ),
    };
  }
  const parsed = parseRungManifest(raw);
  if (!parsed.ok) return parsed;
  return { ok: true, value: parsed.value, manifestPath };
}

/** Thư mục sidecars/rung cạnh bản phát hành/kit: cwd, cạnh executable,
 * và tương đối module (repo dev). Chỉ trả thư mục có manifest.json. */
export function packagedSidecarDirCandidates(cwd: string = process.cwd()): string[] {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  return [
    join(cwd, 'sidecars', 'rung'),
    join(dirname(process.execPath), 'sidecars', 'rung'),
    resolve(moduleDir, '..', '..', '..', '..', 'sidecars', 'rung'),
  ];
}

export function findPackagedSidecarDir(cwd?: string): string | undefined {
  for (const dir of packagedSidecarDirCandidates(cwd)) {
    if (existsSync(join(dir, 'manifest.json'))) return dir;
  }
  return undefined;
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    stream.on('data', (chunk: Buffer | string) => { hash.update(chunk); });
    stream.on('error', reject);
    stream.on('end', () => { resolvePromise(hash.digest('hex')); });
  });
}

export interface RungHealthOptions {
  platform?: string;
  arch?: string;
  /** Binary cấu hình nội bộ server/Electron resources (ưu tiên 1). */
  configuredBinaryPath?: string;
  /** Thư mục sidecar cấu hình nội bộ (chứa manifest.json). */
  configuredSidecarDir?: string;
  /** Thư mục sidecars/rung đóng gói (mặc định tự tìm cạnh bản phát hành). */
  packagedSidecarDir?: string;
  /** Env để đọc VCS_RUNG_BIN (mặc định process.env; tiêm khi test). */
  env?: NodeJS.ProcessEnv;
  /** cwd để tìm sidecars/rung đóng gói (mặc định process.cwd()). */
  cwd?: string;
  doctorTimeoutMs?: number;
  limits?: Partial<IntakeLimits>;
  /** Env bổ sung cho doctor (test fake sidecar). */
  extraEnv?: Record<string, string>;
}

const healthCache = new Map<string, Promise<RungHealth>>();

export function clearRungHealthCache(): void {
  healthCache.clear();
}

function unavailable(
  base: Omit<RungHealth, 'available' | 'diagnostics'>,
  diagnostics: Diagnostic[],
  extra?: Partial<RungHealth>,
): RungHealth {
  return { ...base, ...(extra ?? {}), available: false, diagnostics };
}

/** Health sidecar rung: manifest → resolver → SHA-256/kích thước →
 * rung doctor (timeout, cache theo hash binary + manifest). */
export async function getRungHealth(opts: RungHealthOptions = {}): Promise<RungHealth> {
  const platform = opts.platform ?? process.platform;
  const arch = opts.arch ?? process.arch;
  const env = opts.env ?? process.env;
  const sidecarDir =
    opts.configuredSidecarDir ?? opts.packagedSidecarDir ?? findPackagedSidecarDir(opts.cwd);
  const fallbackBase = {
    expectedVersion: '0.1.0',
    expectedModelVersion: 1,
    expectedCanonicalVersion: 1,
    platform,
    arch,
  };
  if (sidecarDir === undefined) {
    return unavailable(fallbackBase, [
      intakeDiag(
        'INTAKE-E001',
        'không tìm thấy sidecars/rung/manifest.json cạnh bản phát hành/kit và không có cấu hình nội bộ sidecar',
      ),
    ]);
  }
  const loaded = await loadRungManifest(sidecarDir);
  if (!loaded.ok) return unavailable(fallbackBase, [loaded.diagnostic]);
  const manifest = loaded.value;
  const base = {
    expectedVersion: manifest.version,
    expectedModelVersion: manifest.expectedModelVersion,
    expectedCanonicalVersion: manifest.expectedCanonicalVersion,
    platform,
    arch,
  };
  const entry = manifest.binaries.find((b) => b.platform === platform && b.arch === arch);
  if (entry === undefined) {
    return unavailable(base, [
      intakeDiag(
        'INTAKE-E013',
        `manifest rung ${manifest.version} không có entry cho ${platform}-${arch}`,
        loaded.manifestPath,
      ),
    ]);
  }

  const envBinary = env['VCS_RUNG_BIN'];
  const candidates: { source: RungBinarySource; path: string; explicit: boolean }[] = [];
  if (opts.configuredBinaryPath !== undefined && opts.configuredBinaryPath !== '') {
    candidates.push({ source: 'configured', path: opts.configuredBinaryPath, explicit: true });
  }
  candidates.push({
    source: 'packaged',
    path: join(sidecarDir, entry.relativePath),
    explicit: false,
  });
  if (envBinary !== undefined && envBinary !== '') {
    candidates.push({ source: 'env-override', path: envBinary, explicit: true });
  }

  let chosen: { source: RungBinarySource; path: string } | undefined;
  for (const candidate of candidates) {
    if (existsSync(candidate.path)) {
      chosen = candidate;
      break;
    }
    if (candidate.explicit) {
      return unavailable(
        base,
        [
          intakeDiag(
            'INTAKE-E001',
            candidate.source === 'env-override'
              ? `VCS_RUNG_BIN trỏ tới binary không tồn tại: ${candidate.path}`
              : `binary rung cấu hình nội bộ không tồn tại: ${candidate.path}`,
            candidate.path,
          ),
        ],
        { source: candidate.source, binaryPath: candidate.path },
      );
    }
  }
  if (chosen === undefined) {
    return unavailable(base, [
      intakeDiag(
        'INTAKE-E001',
        `thiếu binary rung ${manifest.version} cho ${platform}-${arch} tại ${join(sidecarDir, entry.relativePath)} (kit offline chưa đóng gói hoặc chưa đặt VCS_RUNG_BIN)`,
        join(sidecarDir, entry.relativePath),
      ),
    ]);
  }

  const overrideDiag: Diagnostic[] =
    chosen.source === 'env-override'
      ? [
          intakeDiag(
            'INTAKE-W003',
            `binary rung lấy từ env VCS_RUNG_BIN tường minh: ${chosen.path}`,
            chosen.path,
          ),
        ]
      : envBinary !== undefined && envBinary !== ''
        ? [
            intakeDiag(
              'INTAKE-W003',
              `env VCS_RUNG_BIN=${envBinary} không được dùng: binary ${chosen.source} ưu tiên trước theo thứ tự resolver (${chosen.path})`,
              chosen.path,
            ),
          ]
        : [];

  if (!entry.verified || entry.sha256 === null || entry.sizeBytes === null) {
    return unavailable(
      base,
      [
        ...overrideDiag,
        intakeDiag(
          'INTAKE-E002',
          `entry rung ${platform}-${arch} trong manifest chưa verify SHA-256 (${entry.verifiedNote}) — từ chối thực thi ${chosen.path}`,
          chosen.path,
        ),
      ],
      { source: chosen.source, binaryPath: chosen.path },
    );
  }

  let size: number;
  try {
    size = (await stat(chosen.path)).size;
  } catch (err) {
    return unavailable(
      base,
      [
        ...overrideDiag,
        intakeDiag(
          'INTAKE-E001',
          `không đọc được binary rung ${chosen.path} (${err instanceof Error ? err.message : String(err)})`,
          chosen.path,
        ),
      ],
      { source: chosen.source, binaryPath: chosen.path },
    );
  }
  if (size !== entry.sizeBytes) {
    return unavailable(
      base,
      [
        ...overrideDiag,
        intakeDiag(
          'INTAKE-E002',
          `binary rung ${chosen.path} kích thước ${String(size)} byte != manifest ${String(entry.sizeBytes)} byte — từ chối thực thi`,
          chosen.path,
        ),
      ],
      { source: chosen.source, binaryPath: chosen.path },
    );
  }
  const binarySha256 = await sha256File(chosen.path);
  if (binarySha256 !== entry.sha256) {
    return unavailable(
      base,
      [
        ...overrideDiag,
        intakeDiag(
          'INTAKE-E002',
          `binary rung ${chosen.path} SHA-256 ${binarySha256} != manifest ${entry.sha256} — từ chối thực thi`,
          chosen.path,
        ),
      ],
      { source: chosen.source, binaryPath: chosen.path, binarySha256 },
    );
  }

  const manifestHash = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex');
  const cacheKey = `${chosen.path}\n${binarySha256}\n${manifestHash}`;
  const cached = healthCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const limits = resolveIntakeLimits(opts.limits);
  const doctorPromise = (async (): Promise<RungHealth> => {
    const run = await runSidecar(chosen.path, {
      args: ['doctor', '--json'],
      cwd: tmpdir(),
      // Timeout doctor độc lập với timeout inspect: --timeout-ms ngắn của
      // inspect không được thu hẹp doctor (gate P6.8.1: doctor bị giết ở
      // 300 ms dưới tải VM → E003 giả thay vì E009 của inspect).
      timeoutMs: opts.doctorTimeoutMs ?? 30_000,
      maxStdoutBytes: Math.min(limits.maxStdoutBytes, 1024 * 1024),
      maxStderrBytes: limits.maxStderrBytes,
      ...(opts.extraEnv !== undefined ? { extraEnv: opts.extraEnv } : {}),
    });
    const common = {
      ...base,
      source: chosen.source,
      binaryPath: chosen.path,
      binarySha256,
    };
    if (run.kind !== 'exit' || run.exitCode !== 0) {
      const detail =
        run.kind === 'timeout'
          ? 'timeout'
          : run.kind === 'output-limit'
            ? 'vượt trần output'
            : run.kind === 'spawn-error'
              ? `spawn lỗi: ${run.errorMessage ?? 'không rõ'}`
              : `exit ${String(run.exitCode)}`;
      const stderr = run.stderr.toString('utf8').trim().slice(0, 500);
      return unavailable(common, [
        ...overrideDiag,
        intakeDiag(
          'INTAKE-E003',
          `rung doctor thất bại (${detail}) tại ${chosen.path}${stderr !== '' ? `: ${stderr}` : ''}`,
          chosen.path,
        ),
      ]);
    }
    const parsed = parseSidecarJson(run.stdout, rungDoctorSchema, 'rung doctor');
    if (!parsed.ok) {
      return unavailable(common, [
        ...overrideDiag,
        intakeDiag('INTAKE-E003', `rung doctor JSON không hợp lệ — ${parsed.diagnostic.message}`, chosen.path),
      ]);
    }
    const doctor = parsed.value;
    const mismatches: string[] = [];
    if (doctor.rung !== manifest.version) {
      mismatches.push(`version ${doctor.rung} != manifest ${manifest.version}`);
    }
    if (doctor.model_version !== manifest.expectedModelVersion) {
      mismatches.push(
        `model_version ${String(doctor.model_version)} != kỳ vọng ${String(manifest.expectedModelVersion)}`,
      );
    }
    if (doctor.canonical_version !== manifest.expectedCanonicalVersion) {
      mismatches.push(
        `canonical_version ${String(doctor.canonical_version)} != kỳ vọng ${String(manifest.expectedCanonicalVersion)}`,
      );
    }
    if (doctor.network) mismatches.push('doctor báo network=true, kỳ vọng offline');
    if (mismatches.length > 0) {
      return unavailable(
        common,
        [
          ...overrideDiag,
          intakeDiag(
            'INTAKE-E003',
            `rung doctor lệch kỳ vọng manifest — ${mismatches.join('; ')}`,
            chosen.path,
          ),
        ],
        {
          doctorVersion: doctor.rung,
          doctorModelVersion: doctor.model_version,
          doctorCanonicalVersion: doctor.canonical_version,
        },
      );
    }
    return {
      ...common,
      available: true,
      doctorVersion: doctor.rung,
      doctorModelVersion: doctor.model_version,
      doctorCanonicalVersion: doctor.canonical_version,
      formats: doctor.formats.filter((f) => f.built).map((f) => f.id),
      diagnostics: overrideDiag,
    };
  })();
  healthCache.set(cacheKey, doctorPromise);
  // Chỉ cache kết quả đạt: doctor fail/timeout thoáng qua không được ghim
  // health unavailable tới khi restart (gate P6.8.1 probe A10).
  void doctorPromise.then((health) => {
    if (!health.available && healthCache.get(cacheKey) === doctorPromise) {
      healthCache.delete(cacheKey);
    }
  });
  return doctorPromise;
}
