// Lệnh `vcs data impact|rename|sources|consistency|topology|design-review`
// — @vcs/cli (M6 §7.1–§7.5, P6.1.1–P6.1.5).
// Parity với API /api/v1/data/*: cùng DataService/reference graph.
// Exit 0 ok, 2 lỗi dữ liệu (REF-*), 3 sai tham số/thiếu xác nhận.
// Rename ghi giao dịch + audit data.renamed vào store dự án (actor cli).

import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { EntityKind, RenameKind } from '@vcs/analysis';
import { formatDiagnostic, sourceKindSchema } from '@vcs/schemas';
import {
  ConsistencyService,
  DataService,
  DesignReviewService,
  DesignReviewServiceError,
  designReviewToCsv,
  designReviewToJson,
  designReviewToXlsx,
  DataServiceError,
  SourceService,
  SourceServiceError,
  TopologyService,
  consistencyToCsv,
  consistencyToXlsx,
} from '@vcs/server';
import { StoreRepo, openStore } from '@vcs/store';

const IMPACT_KINDS: EntityKind[] = [
  'tag',
  'equipment',
  'controller',
  'test',
  'hmiScreen',
  'hmiWidget',
  'ceCell',
  'gateway',
  'plcSymbol',
  'sequence',
];
const RENAME_KINDS: RenameKind[] = ['tag', 'equipment', 'hmiScreen', 'test'];

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export interface DataImpactOptions {
  json?: boolean;
}

export function dataImpactCommand(
  dir: string | undefined,
  kind: string | undefined,
  id: string | undefined,
  opts: DataImpactOptions = {},
): number {
  if (dir === undefined || kind === undefined || id === undefined || !isDirectory(dir)) {
    console.error('vcs data impact: dùng: vcs data impact <dir> <kind> <id> [--json]');
    return 3;
  }
  if (!(IMPACT_KINDS as string[]).includes(kind)) {
    console.error(`vcs data impact: kind '${kind}' không hợp lệ (${IMPACT_KINDS.join('|')})`);
    return 3;
  }
  const svc = new DataService(dir);
  const impact = svc.impact(kind as EntityKind, id);
  if (opts.json === true) {
    console.log(JSON.stringify(impact, null, 2));
  } else if (impact.entity === undefined) {
    for (const d of impact.diagnostics) console.error(formatDiagnostic(d));
  } else {
    console.log(
      `${kind} '${id}' — định nghĩa ${impact.entity.file}:${String(impact.entity.line)}`,
    );
    console.log(`Dùng ở (${String(impact.usedBy.length)}):`);
    for (const e of impact.usedBy) {
      console.log(`  ${e.file}:${String(e.line)} ${e.from.kind} '${e.from.id}' (${e.via})`);
    }
    console.log(`Dùng (${String(impact.uses.length)}):`);
    for (const e of impact.uses) {
      console.log(`  ${e.to.kind} '${e.to.id}' (${e.via})`);
    }
    for (const d of impact.diagnostics) console.log(formatDiagnostic(d));
  }
  return impact.entity === undefined ? 2 : 0;
}

export interface DataRenameOptions {
  dryRun?: boolean;
  yes?: boolean;
  confirmIoSource?: boolean;
  json?: boolean;
}

export function dataRenameCommand(
  dir: string | undefined,
  kind: string | undefined,
  oldId: string | undefined,
  newId: string | undefined,
  opts: DataRenameOptions = {},
): number {
  if (
    dir === undefined ||
    kind === undefined ||
    oldId === undefined ||
    newId === undefined ||
    !isDirectory(dir)
  ) {
    console.error(
      'vcs data rename: dùng: vcs data rename <dir> <kind> <old> <new> [--dry-run] [--yes] [--confirm-io-source] [--json]',
    );
    return 3;
  }
  if (!(RENAME_KINDS as string[]).includes(kind)) {
    console.error(`vcs data rename: kind '${kind}' không hợp lệ (${RENAME_KINDS.join('|')})`);
    return 3;
  }
  const renameKind = kind as RenameKind;
  const svc = new DataService(dir);
  const renameOpts = {
    ...(opts.confirmIoSource === true ? { confirmIoSource: true } : {}),
  };
  const preview = svc.preview(renameKind, oldId, newId, renameOpts);
  const printPreview = (): void => {
    if (opts.json === true) {
      console.log(
        JSON.stringify(
          {
            ...preview,
            files: preview.files.map((f) => ({ file: f.file, edits: f.edits, diff: f.diff })),
            dryRun: opts.dryRun === true,
          },
          null,
          2,
        ),
      );
      return;
    }
    for (const d of preview.diagnostics) console.log(formatDiagnostic(d));
    for (const f of preview.files) console.log(f.diff);
    for (const r of preview.fileRenames) console.log(`rename file: ${r.from} -> ${r.to}`);
    console.log(
      `Rename ${kind} '${oldId}' -> '${newId}': ${String(preview.files.length)} file, ${String(preview.referenceCount)} tham chiếu${preview.blocked ? ' — BỊ CHẶN' : ''}`,
    );
  };
  if (preview.blocked) {
    printPreview();
    return 2;
  }
  if (opts.dryRun === true) {
    printPreview();
    return 0;
  }
  if (opts.yes !== true) {
    printPreview();
    console.error('vcs data rename: chưa ghi — thêm --yes để apply, hoặc --dry-run để chỉ xem');
    return 3;
  }
  // Mở store trước khi ghi để audit không hỏng sau khi file đã đổi.
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs data rename: không mở được store dự án để ghi audit: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 2;
  }
  try {
    const result = svc.apply(renameKind, oldId, newId, renameOpts);
    new StoreRepo(store.driver).appendAudit({
      actor: 'cli',
      role: 'engineer',
      action: 'data.renamed',
      entity: `${kind}:${oldId}`,
      detail: {
        kind,
        oldId,
        newId,
        files: result.preview.files.map((f) => f.file),
        fileRenames: result.preview.fileRenames,
        referenceCount: result.preview.referenceCount,
        via: 'cli',
      },
    });
    if (opts.json === true) {
      console.log(
        JSON.stringify(
          { ok: true, kind, oldId, newId, files: result.preview.files.map((f) => f.file) },
          null,
          2,
        ),
      );
    } else {
      printPreview();
      console.log('Đã rename + ghi audit data.renamed.');
    }
    return 0;
  } catch (err) {
    if (err instanceof DataServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  } finally {
    store.close();
  }
}

// --- Sổ nguồn (P6.1.2, §7.1): parity API /api/v1/data/sources* ----------


export interface DataSourcesOptions {
  json?: boolean;
  name?: string;
  dryRun?: boolean;
  yes?: boolean;
  mapping?: string;
  overwriteManual?: string;
}

function parseMappingOpt(raw: string | undefined): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  const out: Record<string, string> = {};
  for (const pair of raw.split(',')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) return undefined;
    out[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  return out;
}

function auditCli(dir: string, action: string, entity: string, detail: unknown): boolean {
  let store: ReturnType<typeof openStore>;
  try {
    store = openStore(dir);
  } catch (err) {
    console.error(
      `vcs data: không mở được store dự án để ghi audit: ${err instanceof Error ? err.message : String(err)}`,
    );
    return false;
  }
  try {
    new StoreRepo(store.driver).appendAudit({
      actor: 'cli', role: 'engineer', action, entity, detail,
    });
    return true;
  } finally {
    store.close();
  }
}

export function dataSourcesListCommand(dir: string | undefined, opts: DataSourcesOptions = {}): number {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs data sources list: dùng: vcs data sources list <dir> [--json]');
    return 3;
  }
  try {
    const result = new SourceService(dir).list();
    if (opts.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      for (const s of result.sources) {
        console.log(`${s.id}\t${s.kind}\t${s.computedStatus}\t${s.path}\t${s.name}`);
        for (const d of s.diagnostics) console.log(`  ${formatDiagnostic(d)}`);
      }
      for (const s of result.suggestions) {
        console.log(`gợi ý legacy: ${s.kind} từ ${s.profilePath} (${s.diagnostic.code})`);
      }
      if (result.sources.length === 0) console.log('Chưa có nguồn nào trong sổ.');
    }
    return 0;
  } catch (err) {
    if (err instanceof SourceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

export function dataSourcesAddCommand(
  dir: string | undefined,
  kind: string | undefined,
  file: string | undefined,
  opts: DataSourcesOptions = {},
): number {
  if (dir === undefined || kind === undefined || file === undefined || !isDirectory(dir)) {
    console.error('vcs data sources add: dùng: vcs data sources add <dir> <kind> <file> [--name <tên>] [--json]');
    return 3;
  }
  const kindParsed = sourceKindSchema.safeParse(kind);
  if (!kindParsed.success) {
    console.error(`vcs data sources add: kind '${kind}' không hợp lệ`);
    return 3;
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(resolve(file));
  } catch (err) {
    console.error(`vcs data sources add: không đọc được '${file}': ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  try {
    const view = new SourceService(dir).add({
      kind: kindParsed.data,
      name: opts.name ?? basename(file),
      filename: basename(file),
      bytes,
    });
    if (!auditCli(dir, 'source.added', `source:${view.id}`, { kind: view.kind, path: view.path, via: 'cli' })) {
      return 2;
    }
    if (opts.json === true) console.log(JSON.stringify(view, null, 2));
    else console.log(`Đã thêm nguồn '${view.id}' (${view.kind}) → ${view.path} [${view.computedStatus}]`);
    return 0;
  } catch (err) {
    if (err instanceof SourceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

export async function dataSourcesImportCommand(
  dir: string | undefined,
  id: string | undefined,
  opts: DataSourcesOptions = {},
  reimport = false,
): Promise<number> {
  const verb = reimport ? 'reimport' : 'import';
  if (dir === undefined || id === undefined || !isDirectory(dir)) {
    console.error(`vcs data sources ${verb}: dùng: vcs data sources ${verb} <dir> <id> [--dry-run] [--yes] [--mapping f=cột,...] [--overwrite-manual EQ:param,...] [--json]`);
    return 3;
  }
  const mapping = parseMappingOpt(opts.mapping);
  if (opts.mapping !== undefined && mapping === undefined) {
    console.error('vcs data sources: --mapping phải dạng field=cột,field2=cột2');
    return 3;
  }
  const svc = new SourceService(dir);
  const previewOpts = {
    ...(mapping !== undefined ? { mapping } : {}),
    ...(opts.overwriteManual !== undefined
      ? { overwriteManual: opts.overwriteManual.split(',').map((s) => s.trim()).filter(Boolean) }
      : {}),
  };
  try {
    if (reimport) {
      const entry = svc.list().sources.find((s) => s.id === id);
      if (entry === undefined) {
        console.error(`vcs data sources reimport: không tìm thấy nguồn '${id}'`);
        return 2;
      }
      if (entry.lastImportAt === undefined) {
        console.error(`vcs data sources reimport: nguồn '${id}' chưa import lần nào — dùng import`);
        return 2;
      }
    }
    const preview = await svc.preview(id, previewOpts);
    const printPreview = (): void => {
      if (opts.json === true) {
        console.log(JSON.stringify({ ...preview, dryRun: opts.dryRun === true }, null, 2));
        return;
      }
      for (const d of preview.diagnostics) console.log(formatDiagnostic(d));
      for (const f of preview.files) if (f.diff !== '') console.log(f.diff);
      console.log(
        `Nguồn '${id}' (${preview.source.kind}) hash ${preview.hash.slice(0, 8)}: ` +
        `${JSON.stringify(preview.summary)}${preview.blocked ? ' — BỊ CHẶN' : ''}`,
      );
      if (preview.impact.entities.length > 0) {
        console.log(`Tác động: ${preview.impact.entities.map((e) => `${e.kind}:${e.id} dùng ở ${String(e.usedBy)}`).join(', ')}`);
      }
    };
    if (preview.blocked) {
      printPreview();
      return 2;
    }
    if (opts.dryRun === true) {
      printPreview();
      return 0;
    }
    if (opts.yes !== true) {
      printPreview();
      console.error(`vcs data sources ${verb}: chưa ghi — thêm --yes để commit, hoặc --dry-run để chỉ xem`);
      return 3;
    }
    const result = await svc.commit(id, { ...previewOpts, expectedHash: preview.hash, actor: 'cli' });
    const audited = auditCli(
      dir,
      result.reimport ? 'source.reimported' : 'source.imported',
      `source:${id}`,
      { kind: result.source.kind, files: result.files, summary: result.summary, via: 'cli' },
    );
    if (result.profileSaved) {
      auditCli(dir, 'source.profile.saved', `source:${id}`, { profile: result.source.profile, via: 'cli' });
    }
    if (opts.json === true) {
      console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    } else {
      printPreview();
      console.log(`Đã ${verb} nguồn '${id}' + ghi audit.`);
    }
    return audited ? 0 : 2;
  } catch (err) {
    if (err instanceof SourceServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }
}

// --- Nhất quán A/B/C (P6.1.3, §7.3): parity API /api/v1/data/consistency --

export interface DataConsistencyOptions {
  json?: boolean;
  /** Đường file xuất .csv/.xlsx (định dạng suy từ đuôi file). */
  export?: string;
  /** error (mặc định) | warning | never — ngưỡng exit 2. */
  failOn?: string;
}

export async function dataConsistencyCommand(
  dir: string | undefined,
  opts: DataConsistencyOptions = {},
): Promise<number> {
  const failOn = opts.failOn ?? 'error';
  if (dir === undefined || !isDirectory(dir) || !['error', 'warning', 'never'].includes(failOn)) {
    console.error(
      'vcs data consistency: dùng: vcs data consistency <dir> [--json] [--export <file.csv|file.xlsx>] [--fail-on error|warning|never]',
    );
    return 3;
  }
  let exportFormat: 'csv' | 'xlsx' | undefined;
  if (opts.export !== undefined) {
    const lower = opts.export.toLowerCase();
    if (lower.endsWith('.csv')) exportFormat = 'csv';
    else if (lower.endsWith('.xlsx')) exportFormat = 'xlsx';
    else {
      console.error(`vcs data consistency: --export phải là file .csv hoặc .xlsx, đang là '${opts.export}'`);
      return 3;
    }
  }
  const report = new ConsistencyService(dir).report();

  if (opts.export !== undefined && exportFormat !== undefined) {
    try {
      const bytes =
        exportFormat === 'csv'
          ? Buffer.from(consistencyToCsv(report), 'utf8')
          : await consistencyToXlsx(report);
      writeFileSync(resolve(opts.export), bytes);
    } catch (err) {
      console.error(
        `vcs data consistency: không ghi được '${opts.export}': ${err instanceof Error ? err.message : String(err)}`,
      );
      return 2;
    }
    if (
      !auditCli(dir, 'consistency.exported', 'consistency:A/B/C', {
        format: exportFormat,
        file: basename(opts.export),
        entities: report.summary.entities,
        errors: report.summary.errors,
        warnings: report.summary.warnings,
        findings: report.findings.length,
        via: 'cli',
      })
    ) {
      return 2;
    }
  }

  if (opts.json === true) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const d of report.loadDiagnostics) console.log(formatDiagnostic(d));
    for (const f of report.findings) {
      console.log(
        `${f.severity} ${f.code} ${f.name} [${f.sets.join('/') || 'F'}]: ${f.message}` +
          (f.suggestion !== undefined ? ` — gợi ý: ${f.suggestion}` : ''),
      );
    }
    const s = report.summary;
    console.log(
      `Nhất quán A/B/C: ${String(s.entities)} thực thể, khớp ${String(s.ok)}, ` +
        `${String(s.errors)} lỗi, ${String(s.warnings)} cảnh báo ` +
        `(A=${String(s.sets.A.count)} B=${String(s.sets.B.count)} C=${String(s.sets.C.count)})` +
        (opts.export !== undefined ? ` — đã xuất ${opts.export}` : ''),
    );
    for (const source of report.sources) {
      if (source.status === 'stale' || source.status === 'error') {
        console.log(
          `nguồn ${source.id} (${source.kind}) ${source.status}: hash sổ ${source.hash ?? '—'}, ` +
            `hash hiện tại ${source.currentHash ?? '—'}, import gần nhất ${source.lastImportAt ?? '—'}`,
        );
      }
    }
  }
  if (failOn === 'never') return 0;
  if (report.summary.errors > 0) return 2;
  if (failOn === 'warning' && report.summary.warnings > 0) return 2;
  return 0;
}

// --- Topology thiết bị (P6.1.4, §7.2): parity API /api/v1/data/topology --

export interface DataTopologyOptions {
  json?: boolean;
  /** error (mặc định) | warning | never — ngưỡng exit 2, mirror consistency. */
  failOn?: string;
}

function topologyExit(
  diagnostics: readonly { severity: string }[],
  failOn: string,
): number {
  if (failOn === 'never') return 0;
  if (diagnostics.some((d) => d.severity === 'error')) return 2;
  if (failOn === 'warning' && diagnostics.some((d) => d.severity === 'warning')) return 2;
  return 0;
}

export function dataTopologyValidateCommand(
  dir: string | undefined,
  opts: DataTopologyOptions = {},
): number {
  const failOn = opts.failOn ?? 'error';
  if (dir === undefined || !isDirectory(dir) || !['error', 'warning', 'never'].includes(failOn)) {
    console.error(
      'vcs data topology validate: dùng: vcs data topology validate <dir> [--json] [--fail-on error|warning|never]',
    );
    return 3;
  }
  const report = new TopologyService(dir).get();
  if (opts.json === true) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const d of report.diagnostics) console.log(formatDiagnostic(d));
    console.log(
      report.exists
        ? `Topology ${report.path}: ${String(report.summary.nodes)} node, ${String(report.summary.edges)} cạnh, ` +
            `${String(report.summary.errors)} lỗi, ${String(report.summary.warnings)} cảnh báo`
        : `Topology ${report.path}: chưa có file — ${report.reason ?? 'trạng thái trống'}`,
    );
  }
  return topologyExit(report.diagnostics, failOn);
}

export function dataTopologySuggestCommand(
  dir: string | undefined,
  opts: DataTopologyOptions = {},
): number {
  const failOn = opts.failOn ?? 'error';
  if (dir === undefined || !isDirectory(dir) || !['error', 'warning', 'never'].includes(failOn)) {
    console.error(
      'vcs data topology suggest: dùng: vcs data topology suggest <dir> [--json] [--fail-on error|warning|never]',
    );
    return 3;
  }
  const svc = new TopologyService(dir);
  const current = svc.get();
  const result = svc.suggest();
  if (opts.json === true) {
    console.log(JSON.stringify({ ...result, diagnostics: current.diagnostics }, null, 2));
  } else {
    for (const s of result.suggestions) {
      console.log(
        `${s.from} -> ${s.to} [${s.kind}] (${s.confidence})` +
          `${s.viaTag !== undefined ? ` qua ${s.viaTag}` : ''}: ` +
          s.evidence.map((e) => e.detail).join('; '),
      );
    }
    console.log(
      `Gợi ý topology: ${String(result.suggestions.length)} cạnh, ${String(result.nodes.length)} node còn thiếu (không ghi file — duyệt ở UI rồi lưu).`,
    );
    console.log(result.sequenceNote);
  }
  return topologyExit(current.diagnostics, failOn);
}

// --- Design review DR-001…012 (P6.1.5, §7.5): parity API design-review --

export interface DataDesignReviewOptions {
  json?: boolean;
  /** Đường file xuất .csv/.xlsx/.json (định dạng suy từ đuôi file). */
  export?: string;
  /** error (mặc định) | warning | never — ngưỡng exit 2. */
  failOn?: string;
  /** Khóa finding chấp nhận rủi ro (cần --note + --yes). */
  accept?: string;
  /** Khóa finding thu hồi chấp nhận (cần --yes). */
  revoke?: string;
  note?: string;
  yes?: boolean;
}

export async function dataDesignReviewCommand(
  dir: string | undefined,
  opts: DataDesignReviewOptions = {},
): Promise<number> {
  const failOn = opts.failOn ?? 'error';
  if (
    dir === undefined ||
    !isDirectory(dir) ||
    !['error', 'warning', 'never'].includes(failOn) ||
    (opts.accept !== undefined && opts.revoke !== undefined)
  ) {
    console.error(
      'vcs data design-review: dùng: vcs data design-review <dir> [--json] [--export <file.csv|file.xlsx|file.json>] ' +
        '[--fail-on error|warning|never] [--accept <key> --note <lý do> --yes] [--revoke <key> --yes]',
    );
    return 3;
  }
  let exportFormat: 'csv' | 'xlsx' | 'json' | undefined;
  if (opts.export !== undefined) {
    const lower = opts.export.toLowerCase();
    if (lower.endsWith('.csv')) exportFormat = 'csv';
    else if (lower.endsWith('.xlsx')) exportFormat = 'xlsx';
    else if (lower.endsWith('.json')) exportFormat = 'json';
    else {
      console.error(`vcs data design-review: --export phải là file .csv/.xlsx/.json, đang là '${opts.export}'`);
      return 3;
    }
  }
  if (opts.accept !== undefined && (opts.note === undefined || opts.note.trim() === '')) {
    console.error('vcs data design-review: --accept cần --note <lý do chấp nhận rủi ro>');
    return 3;
  }
  if ((opts.accept !== undefined || opts.revoke !== undefined) && opts.yes !== true) {
    console.error('vcs data design-review: chưa ghi — thêm --yes để accept/revoke');
    return 3;
  }

  const svc = new DesignReviewService(dir);
  try {
    if (opts.accept !== undefined) {
      const result = svc.accept(
        opts.accept,
        opts.note as string,
        'cli',
        new Date().toISOString(),
      );
      if (
        !auditCli(dir, 'design-review.accepted', `design-review:${opts.accept}`, {
          key: opts.accept,
          rule: result.finding.rule,
          subject: result.finding.subject,
          note: opts.note,
          oldHash: result.oldHash,
          newHash: result.newHash,
          via: 'cli',
        })
      ) {
        return 2;
      }
      console.log(
        opts.json === true
          ? JSON.stringify({ ok: true, finding: result.finding, acceptance: result.acceptance }, null, 2)
          : `Đã chấp nhận rủi ro ${result.finding.rule} (${opts.accept}) → tests/design-review.yaml + audit.`,
      );
      return 0;
    }
    if (opts.revoke !== undefined) {
      const result = svc.revoke(opts.revoke);
      if (
        !auditCli(dir, 'design-review.revoked', `design-review:${opts.revoke}`, {
          key: opts.revoke,
          removed: result.removed,
          oldHash: result.oldHash,
          newHash: result.newHash,
          via: 'cli',
        })
      ) {
        return 2;
      }
      console.log(
        opts.json === true
          ? JSON.stringify({ ok: true, key: result.key, removed: result.removed }, null, 2)
          : `Đã thu hồi chấp nhận rủi ro (${opts.revoke}) + audit.`,
      );
      return 0;
    }
  } catch (err) {
    if (err instanceof DesignReviewServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    throw err;
  }

  const report = svc.report();
  if (opts.export !== undefined && exportFormat !== undefined) {
    try {
      const bytes =
        exportFormat === 'csv'
          ? Buffer.from(designReviewToCsv(report), 'utf8')
          : exportFormat === 'json'
            ? Buffer.from(designReviewToJson(report), 'utf8')
            : await designReviewToXlsx(report);
      writeFileSync(resolve(opts.export), bytes);
    } catch (err) {
      console.error(
        `vcs data design-review: không ghi được '${opts.export}': ${err instanceof Error ? err.message : String(err)}`,
      );
      return 2;
    }
    if (
      !auditCli(dir, 'design-review.exported', 'design-review:DR-001..012', {
        format: exportFormat,
        file: basename(opts.export),
        total: report.summary.total,
        open: report.summary.open,
        accepted: report.summary.accepted,
        errors: report.summary.errors,
        warnings: report.summary.warnings,
        via: 'cli',
      })
    ) {
      return 2;
    }
  }

  if (opts.json === true) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const d of report.loadDiagnostics) console.log(formatDiagnostic(d));
    for (const f of report.findings) {
      const eq = f.subject.equipment ?? f.subject.members?.join('+') ?? '';
      console.log(
        `${f.severity} ${f.rule} [${f.status}] ${eq}: ${f.message}` +
          (f.acceptance !== undefined ? ` — đã chấp nhận: ${f.acceptance.note}` : ''),
      );
      for (const e of f.evidence) {
        console.log(
          `  bằng chứng: ${e.detail}${e.row !== undefined ? ` (hàng ${String(e.row)}, cột ${String(e.col ?? '')})` : ''}`,
        );
      }
      console.log(`  gợi ý: ${f.suggestion}`);
      console.log(`  key: ${f.key}`);
    }
    for (const r of report.rules.filter((x) => x.status === 'not-run')) {
      console.log(`${r.rule} ${r.reason ?? 'chưa chạy'}`);
    }
    for (const a of report.staleAcceptances) {
      console.log(`acceptance stale (không còn finding): ${a.rule} ${a.equipment ?? ''} — ${a.note}`);
    }
    const s = report.summary;
    console.log(
      `Design review DR-001…012: ${String(s.total)} finding, mở ${String(s.open)}, ` +
        `đã chấp nhận ${String(s.accepted)}, ${String(s.errors)} lỗi, ${String(s.warnings)} cảnh báo` +
        (opts.export !== undefined ? ` — đã xuất ${opts.export}` : ''),
    );
    console.log(report.sequenceNote);
  }
  if (failOn === 'never') return 0;
  if (report.summary.errors > 0) return 2;
  if (failOn === 'warning' && report.summary.warnings > 0) return 2;
  // Lỗi nạp (C&E/acceptance hỏng) là lỗi dữ liệu kể cả fail-on error.
  if (report.loadDiagnostics.some((d) => d.severity === 'error')) return 2;
  return 0;
}
