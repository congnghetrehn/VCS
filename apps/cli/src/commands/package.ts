// Lệnh `vcs package build|verify` — @vcs/cli (M6 §9.11, P6.3.9
// Q3=A): build đóng gói FAT qua ReportService (parity API), verify
// thuần trên bytes không DB qua @vcs/report. Exit 0 đạt, 2 lệch/
// cổng không đạt, 3 tham số/hỏng vận hành.

import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { verifyFatPackage } from '@vcs/report';
import { formatDiagnostic } from '@vcs/schemas';
import {
  ConsistencyService,
  DesignReviewService,
  EquivalenceService,
  MutationService,
  FatService,
  FileService,
  ReportService,
  ReportServiceError,
  RunStoreService,
  SourceService,
  VerifyService,
} from '@vcs/server';
import { ArtifactStore, StoreRepo, openStore } from '@vcs/store';

const CLI_ACTOR = { actor: 'cli', role: 'engineer' as const };

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Dựng ReportService cho một thư mục dự án (CLI parity API). */
export function openReportService(dir: string): {
  reports: ReportService;
  close: () => void;
} {
  const store = openStore(dir);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const verify = new VerifyService(dir);
  const runStore = new RunStoreService(dir, repo, artifacts, verify);
  const fat = new FatService(dir, {
    repo,
    artifacts,
    files: new FileService(dir),
    baseline: runStore.baseline,
    verify,
    sources: new SourceService(dir),
  });
  const equivalence = new EquivalenceService(dir, {
    repo,
    artifacts,
    verify,
    runStore,
    audit: (entry) => {
      repo.appendAudit({
        actor: entry.actor,
        role: entry.role,
        action: entry.action,
        entity: entry.entity,
        ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
      });
    },
  });
  const mutation = new MutationService(dir, {
    repo,
    artifacts,
    verify,
    runStore,
    audit: (entry) => {
      repo.appendAudit({
        actor: entry.actor,
        role: entry.role,
        action: entry.action,
        entity: entry.entity,
        ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
      });
    },
  });
  const reports = new ReportService(dir, {
    repo,
    artifacts,
    fat,
    equivalence,
    mutation,
    verify,
    designReview: new DesignReviewService(dir),
    consistency: new ConsistencyService(dir),
  });
  return { reports, close: () => { store.close(); } };
}

export interface PackageBuildOptions {
  out?: string;
  draft?: boolean;
  pdf?: boolean;
  lang?: string;
  json?: boolean;
}

export async function packageBuildCommand(
  dir: string | undefined,
  sessionId: string | undefined,
  opts: PackageBuildOptions = {},
): Promise<number> {
  if (
    dir === undefined ||
    !isDirectory(dir) ||
    sessionId === undefined ||
    (opts.lang !== undefined && !['vi', 'en', 'bilingual'].includes(opts.lang))
  ) {
    console.error(
      'vcs package build: dùng: vcs package build <dir> <sessionId> [--out file.zip] [--draft] [--pdf] [--lang vi|en|bilingual] [--json]',
    );
    return 3;
  }
  let opened: ReturnType<typeof openReportService>;
  try {
    opened = openReportService(dir);
  } catch (err) {
    console.error(
      `vcs package build: không mở được dự án: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    const pkg = await opened.reports.buildPackage(
      sessionId,
      {
        ...(opts.draft === true ? { draft: true } : {}),
        ...(opts.pdf === true ? { includePdf: true } : {}),
        ...(opts.lang === 'vi' || opts.lang === 'en' || opts.lang === 'bilingual'
          ? { language: opts.lang }
          : {}),
      },
      CLI_ACTOR,
    );
    const out = opts.out !== undefined ? resolve(opts.out) : join(resolve(dir), pkg.filename);
    writeFileSync(out, pkg.bytes);
    const dto = {
      sessionId: pkg.sessionId, state: pkg.state, artifactId: pkg.artifactId,
      filename: pkg.filename, mime: pkg.mime, size: pkg.size,
      sha256: pkg.sha256, draft: pkg.draft, fileCount: pkg.fileCount,
      ...(pkg.contentHash !== undefined ? { contentHash: pkg.contentHash } : {}),
      diagnostics: pkg.diagnostics,
    };
    if (opts.json === true) console.log(JSON.stringify({ ...dto, out }, null, 2));
    else {
      console.log(
        `gói FAT${pkg.draft ? ' DRAFT' : ''}: ${out} (${String(pkg.size)} byte, ${String(pkg.fileCount)} tệp, sha256 ${pkg.sha256.slice(0, 12)}…, artifact ${pkg.artifactId.slice(0, 12)}…)`,
      );
    }
    for (const d of pkg.diagnostics) console.error(formatDiagnostic(d));
    return 0;
  } catch (err) {
    if (err instanceof ReportServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    console.error(
      `vcs package build: lỗi chạy: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    opened.close();
  }
}

export interface PackageVerifyOptions {
  json?: boolean;
}

/** Verify độc lập không DB: exit 0 đạt / 2 lệch / 3 hỏng-tham số. */
export async function packageVerifyCommand(
  file: string | undefined,
  opts: PackageVerifyOptions = {},
): Promise<number> {
  if (file === undefined || file === '') {
    console.error('vcs package verify: dùng: vcs package verify <file.zip> [--json]');
    return 3;
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(file);
  } catch {
    console.error(`vcs package verify: không đọc được file '${file}'`);
    return 3;
  }
  let result;
  try {
    result = await verifyFatPackage(bytes);
  } catch (err) {
    console.error(
      `vcs package verify: gói hỏng không đọc được: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `verify ${basename(file)}: ${result.ok ? 'ĐẠT' : result.exitCode === 2 ? 'LỆCH' : 'HỎNG'}${result.draft === true ? ' (DRAFT)' : ''}${result.sessionId !== undefined ? ` phiên ${result.sessionId}` : ''}`,
    );
    for (const item of result.items) {
      if (item.status !== 'ok') {
        console.log(`  ${item.status}: ${item.path}${item.detail !== undefined ? ` — ${item.detail}` : ''}`);
      }
    }
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
  }
  return result.exitCode;
}
