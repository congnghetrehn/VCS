// Trang TIA Import (M5 §11.2, P5.9a) — @vcs/web.
// Chọn thư mục export trên máy server + mode symbols/logic/all → dry-run
// Compatibility Report + diff tag → Commit (ghi như CLI --commit, cần
// khởi động lại server). Khác ImportWizard M2 (I/O list Excel).
import { useMemo, useState } from 'react';
import {
  createTiaClient,
  tiaBlockStatusCounts,
  tiaDiffSummary,
  tiaReportSummary,
  TiaApiError,
  type TiaImportMode,
  type TiaImportResultWire,
} from '../api/tia.js';
import { t, type Lang } from '../i18n/index.js';
import { Check, CircleCheck, FileSearch, GitCompareArrows, Upload } from 'lucide-react';
import { Button } from '../ui/Button.js';
import {
  Card,
  InfoChip,
  legacyRowClass,
  legacyTableClass,
  legacyTableWrapClass,
  legacyTdClass,
  legacyThClass,
} from '../ui/InfoChip.js';
import { StatusBadge } from '../ui/StatusBadge.js';

export function TiaImport({ lang }: { lang: Lang }) {
  const api = useMemo(() => createTiaClient(), []);
  const [dir, setDir] = useState('');
  const [mode, setMode] = useState<TiaImportMode>('symbols');
  const [result, setResult] = useState<TiaImportResultWire | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [committed, setCommitted] = useState(false);

  async function run(commit: boolean): Promise<void> {
    setBusy(true);
    setError(null);
    setCommitted(false);
    try {
      const out = commit
        ? await api.importCommit(dir.trim(), mode)
        : await api.importDryRun(dir.trim(), mode);
      setResult(out);
      setCommitted(out.commit.applied);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // Commit bị từ chối vẫn kèm report — hiện để xem lỗi.
      if (err instanceof TiaApiError && err.result !== undefined) setResult(err.result);
    } finally {
      setBusy(false);
    }
  }

  const report = result?.report;
  const counts = report === undefined ? null : tiaBlockStatusCounts(report);
  return (
    <section
      aria-label={t(lang, 'tia.title')}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3"
    >
      <h2 className="text-xl font-bold text-ink">{t(lang, 'tia.title')}</h2>
      <Card
        icon={<Upload aria-hidden="true" size={18} />}
        title={t(lang, 'tia.title')}
        hint={t(lang, 'tia.dirHint')}
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 font-semibold">
            {t(lang, 'tia.dir')}
            <input
              className="min-h-11 rounded-lg border border-line bg-surface px-2 font-mono font-normal"
              data-testid="tia-dir"
              value={dir}
              onChange={(e) => {
                setDir(e.target.value);
              }}
              placeholder="C:\\exports\\PLC_1"
              size={48}
              type="text"
            />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            {t(lang, 'tia.mode')}
            <select
              className="min-h-11 rounded-lg border border-line bg-surface px-2 font-normal"
              data-testid="tia-mode"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as TiaImportMode);
              }}
            >
              {(['symbols', 'logic', 'all'] as const).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="secondary"
            data-testid="tia-dry-run"
            disabled={busy || dir.trim() === ''}
            onClick={() => {
              void run(false);
            }}
          >
            <FileSearch aria-hidden="true" size={16} />
            {t(lang, 'tia.dryRun')}
          </Button>
          <Button
            variant="primary"
            data-testid="tia-commit"
            disabled={busy || dir.trim() === '' || result === null || result.commit.refused}
            onClick={() => {
              void run(true);
            }}
          >
            <Check aria-hidden="true" size={16} />
            {t(lang, 'tia.commit')}
          </Button>
        </div>
      </Card>
      {busy && <p data-testid="tia-loading">{t(lang, 'tia.loading')}</p>}
      {error !== null && (
        <p data-testid="tia-error" role="alert" className="rounded-lg bg-err-bg px-4 py-2 text-err">
          {error}
        </p>
      )}
      {committed && (
        <p data-testid="tia-committed" className="flex items-center gap-2 font-bold text-ok">
          <CircleCheck aria-hidden="true" size={18} />
          {t(lang, 'tia.committed')}
        </p>
      )}
      {result === null || report === undefined || counts === null ? (
        <p data-testid="tia-no-report" className="text-muted">
          {t(lang, 'tia.noReport')}
        </p>
      ) : (
        <div data-testid="tia-report" className="flex flex-col gap-3">
          <Card icon={<FileSearch aria-hidden="true" size={18} />} title={t(lang, 'tia.report')}>
            <p data-testid="tia-report-summary" className="font-semibold">
              {tiaReportSummary(report)}
            </p>
            <p className="text-sm">
              {report.tiaVersion !== undefined ? `TIA ${report.tiaVersion} · ` : ''}
              {report.exporterVersion !== undefined ? `exporter ${report.exporterVersion} · ` : ''}
              {report.generatedAt} · OK {counts.OK} · PARTIAL {counts.PARTIAL} · UNSUPPORTED{' '}
              {counts.UNSUPPORTED} · SKIPPED {counts.SKIPPED}
            </p>
          </Card>
          <Card
            icon={<GitCompareArrows aria-hidden="true" size={18} />}
            title={t(lang, 'tia.diff')}
          >
            <div className="flex flex-wrap gap-2">
              <InfoChip label={t(lang, 'tia.added')} value={result.tagDiff.added.length} />
              <InfoChip label={t(lang, 'tia.removed')} value={result.tagDiff.removed.length} />
              <InfoChip label={t(lang, 'tia.changed')} value={result.tagDiff.changed.length} />
              <InfoChip label={t(lang, 'tia.unchanged')} value={result.tagDiff.unchanged} />
            </div>
            <p data-testid="tia-diff-summary" className="mt-2 font-mono text-sm text-muted">
              {tiaDiffSummary(result.tagDiff)}
            </p>
            <ul className="text-sm">
              <li>
                {t(lang, 'tia.added')} ({result.tagDiff.added.length}):{' '}
                {result.tagDiff.added.join(', ')}
              </li>
              <li>
                {t(lang, 'tia.removed')} ({result.tagDiff.removed.length}):{' '}
                {result.tagDiff.removed.join(', ')}
              </li>
              <li>
                {t(lang, 'tia.changed')} ({result.tagDiff.changed.length}):{' '}
                {result.tagDiff.changed.join(', ')}
              </li>
              <li>
                {t(lang, 'tia.unchanged')}: {result.tagDiff.unchanged}
              </li>
            </ul>
          </Card>
          <Card title={t(lang, 'tia.blocks')}>
            <div className={legacyTableWrapClass}>
              <table data-testid="tia-blocks" className={legacyTableClass}>
                <thead>
                  <tr>
                    <th className={legacyThClass}>Block</th>
                    <th className={legacyThClass}>Kind</th>
                    <th className={legacyThClass}>Status</th>
                    <th className={legacyThClass}>Tags</th>
                    <th className={legacyThClass}>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {report.blocks.map((b) => (
                    <tr
                      key={`${b.source}-${b.name}`}
                      data-testid={`tia-block-${b.name}`}
                      className={legacyRowClass}
                    >
                      <td className={`${legacyTdClass} font-mono font-semibold`}>{b.name}</td>
                      <td className={legacyTdClass}>{b.kind}</td>
                      <td className={legacyTdClass}>
                        <StatusBadge lang={lang} status={b.status} label={b.status} />
                      </td>
                      <td className={`${legacyTdClass} tabular-nums`}>{b.tags}</td>
                      <td className={`${legacyTdClass} font-mono text-xs`}>{b.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {report.conflicts.length > 0 && (
            <>
              <h3>{t(lang, 'tia.conflicts')}</h3>
              <ul className="text-sm">
                {report.conflicts.map((c) => (
                  <li key={`${c.imported}-${c.kept}`}>
                    {c.imported} → {c.kept}: {c.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.diagnostics.length > 0 && (
            <ul data-testid="tia-diagnostics" className="text-sm">
              {result.diagnostics.map((d, i) => (
                <li key={`${d.code}-${String(i)}`}>
                  {d.code}: {d.message}
                </li>
              ))}
            </ul>
          )}
          <h3>{t(lang, 'tia.notes')}</h3>
          <ul className="list-inside list-disc text-sm">
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          {result.filesWritten !== undefined && result.filesWritten.length > 0 && (
            <p data-testid="tia-files-written" className="text-sm">
              {t(lang, 'tia.filesWritten')}: {result.filesWritten.join(', ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
