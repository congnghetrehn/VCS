// Inspect service archive PLC qua sidecar rung — @vcs/importers (M6.8,
// P6.8.1). Thứ tự cứng: archive guard trước (file độc bị chặn trước khi
// spawn, kể cả doctor), rồi health/checksum, rồi spawn trên bản sao
// chỉ-đọc tên ngẫu nhiên. Hash gốc kiểm trước/sau, thư mục tạm dọn mọi
// đường. Phân biệt file bị từ chối / sidecar lỗi / môi trường không khả
// dụng qua outcome để CLI map exit 0/2/3.

import { prepareArchiveCopy } from './archive-guard.js';
import {
  intakeDiag,
  resolveIntakeLimits,
  type IntakeInspectResult,
  type IntakeInspectWithViewerResult,
  type IntakeLimits,
} from './model.js';
import { getRungHealth, sha256File, type RungHealthOptions } from './rung-manifest.js';
import {
  mapRungOpen,
  parseSidecarJson,
  runSidecar,
  rungErrorSchema,
  rungOpenSchema,
} from './rung-sidecar.js';
import { buildViewerSnapshot } from './viewer.js';

export interface InspectArchiveOptions extends RungHealthOptions {
  limits?: Partial<IntakeLimits>;
  /** Timeout inspect riêng (ghi đè limits.timeoutMs), ms. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Thư mục gốc cho thư mục tạm riêng (mặc định os.tmpdir()). */
  tempRoot?: string;
  killGraceMs?: number;
  /** Tên hiển thị gốc khi filePath là bản tạm upload (P6.8.2). */
  displayName?: string;
}

export async function inspectArchive(
  filePath: string,
  opts: InspectArchiveOptions = {},
): Promise<IntakeInspectResult> {
  return inspectInternal(filePath, opts, false);
}

/** Inspect kèm snapshot viewer/coverage/xref cho sổ nguồn P6.8.2. */
export async function inspectArchiveWithViewer(
  filePath: string,
  opts: InspectArchiveOptions = {},
): Promise<IntakeInspectWithViewerResult> {
  return inspectInternal(filePath, opts, true);
}

async function inspectInternal(
  filePath: string,
  opts: InspectArchiveOptions,
  withViewer: boolean,
): Promise<IntakeInspectWithViewerResult> {
  const limits = resolveIntakeLimits({
    ...(opts.limits ?? {}),
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  const prepared = await prepareArchiveCopy(filePath, limits, opts.tempRoot);
  const preflight = prepared.preflight;
  const displayName = opts.displayName ?? preflight.fileName;
  const base = {
    fileName: displayName,
    fileSizeBytes: preflight.fileSizeBytes,
    fileSha256: preflight.fileSha256 ?? '',
    ...(preflight.ok ? { archiveEntries: preflight.entries.length } : {}),
  };
  if (!preflight.ok || prepared.copyPath === undefined || prepared.dir === undefined) {
    await prepared.cleanup();
    return {
      ...base,
      ok: false,
      outcome: 'rejected',
      diagnostics: prepared.diagnostics,
    };
  }

  // Message/fact của rung có thể chứa đường bản sao tạm ngẫu nhiên;
  // thay bằng tên gốc để kết quả tất định, không lộ thư mục tạm
  // (gate P6.8.1: E008 in nguyên /tmp/vcs-intake-*/archive-*.zip).
  const copyPath = prepared.copyPath;
  const tempDir = prepared.dir;
  const scrubTempPath = (text: string): string =>
    text.split(copyPath).join(displayName).split(tempDir).join('.');

  try {
    const health = await getRungHealth({ ...opts, limits });
    if (!health.available || health.binaryPath === undefined) {
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: health.diagnostics,
      };
    }
    const run = await runSidecar(health.binaryPath, {
      args: ['open', '--json', '--no-app', prepared.copyPath],
      cwd: prepared.dir,
      timeoutMs: limits.timeoutMs,
      maxStdoutBytes: limits.maxStdoutBytes,
      maxStderrBytes: limits.maxStderrBytes,
      ...(opts.extraEnv !== undefined ? { extraEnv: opts.extraEnv } : {}),
      ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
      ...(opts.killGraceMs !== undefined ? { killGraceMs: opts.killGraceMs } : {}),
    });

    const hashAfter = await sha256File(filePath).catch(() => '');
    if (hashAfter !== preflight.fileSha256) {
      return {
        ...base,
        ok: false,
        outcome: 'rejected',
        diagnostics: [
          intakeDiag(
            'INTAKE-E011',
            `file gốc ${preflight.fileName} thay đổi trong lúc inspect (hash trước ${preflight.fileSha256 ?? ''}, sau ${hashAfter}) — hủy kết quả`,
            filePath,
          ),
        ],
      };
    }

    const overrideDiags = health.diagnostics;
    if (run.kind !== 'exit') {
      const detail =
        run.kind === 'timeout'
          ? `timeout sau ${String(limits.timeoutMs)} ms`
          : run.kind === 'cancelled'
            ? 'bị hủy'
            : run.kind === 'output-limit'
              ? `vượt trần output (stdout ≤ ${String(limits.maxStdoutBytes)} byte, stderr ≤ ${String(limits.maxStderrBytes)} byte)`
              : `spawn lỗi: ${run.errorMessage ?? 'không rõ'}`;
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: [
          ...overrideDiags,
          intakeDiag('INTAKE-E009', `chạy sidecar rung inspect thất bại (${detail})`, filePath),
        ],
      };
    }
    if (run.exitCode === 2) {
      const parsed = parseSidecarJson(run.stdout, rungErrorSchema, 'rung open');
      if (!parsed.ok) {
        return {
          ...base,
          ok: false,
          outcome: 'sidecar-unavailable',
          diagnostics: [...overrideDiags, parsed.diagnostic],
        };
      }
      return {
        ...base,
        ok: false,
        outcome: 'rejected',
        diagnostics: [
          ...overrideDiags,
          intakeDiag(
            'INTAKE-E008',
            scrubTempPath(`[rung:${parsed.value.error.kind}] ${parsed.value.error.message}`),
            filePath,
          ),
        ],
      };
    }
    if (run.exitCode !== 0) {
      const stderr = run.stderr.toString('utf8').trim().slice(0, 500);
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: [
          ...overrideDiags,
          intakeDiag(
            'INTAKE-E009',
            `sidecar rung inspect exit ${String(run.exitCode)}${stderr !== '' ? `: ${stderr}` : ''}`,
            filePath,
          ),
        ],
      };
    }
    const parsed = parseSidecarJson(run.stdout, rungOpenSchema, 'rung open');
    if (!parsed.ok) {
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: [...overrideDiags, parsed.diagnostic],
      };
    }
    if (parsed.value.project.model_version !== health.expectedModelVersion) {
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: [
          ...overrideDiags,
          intakeDiag(
            'INTAKE-E003',
            `rung open model_version ${String(parsed.value.project.model_version)} != kỳ vọng ${String(health.expectedModelVersion)}`,
            filePath,
          ),
        ],
      };
    }
    const mapped = mapRungOpen(parsed.value);
    if (!mapped.ok) {
      return {
        ...base,
        ok: false,
        outcome: 'sidecar-unavailable',
        diagnostics: [...overrideDiags, mapped.diagnostic],
      };
    }
    const facts = mapped.value.facts.map((fact) =>
      fact.label === 'File'
        ? { ...fact, value: displayName }
        : { ...fact, value: scrubTempPath(fact.value) },
    );
    const diagnostics = [
      ...overrideDiags,
      ...mapped.value.diagnostics.map((d) => ({ ...d, message: scrubTempPath(d.message) })),
    ];
    return {
      ...base,
      ok: true,
      outcome: 'readable',
      counts: mapped.value.counts,
      // Fact File của rung là tên bản sao tạm ngẫu nhiên; trả tên gốc để
      // kết quả tất định và không lộ đường tạm.
      facts,
      fingerprint: mapped.value.fingerprint,
      protectedBlocks: mapped.value.protectedBlocks,
      ...(health.doctorVersion !== undefined ? { rungVersion: health.doctorVersion } : {}),
      modelVersion: mapped.value.modelVersion,
      diagnostics,
      ...(withViewer
        ? {
            snapshot: buildViewerSnapshot(parsed.value, {
              fileName: displayName,
              fileSizeBytes: preflight.fileSizeBytes,
              fileSha256: preflight.fileSha256 ?? '',
              archiveEntries: preflight.entries.length,
              ...(health.doctorVersion !== undefined ? { rungVersion: health.doctorVersion } : {}),
              counts: mapped.value.counts,
              facts,
              diagnostics,
            }),
          }
        : {}),
    };
  } finally {
    await prepared.cleanup();
  }
}
