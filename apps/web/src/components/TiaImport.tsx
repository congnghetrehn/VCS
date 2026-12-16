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
    <section aria-label={t(lang, 'tia.title')}>
      <h2>{t(lang, 'tia.title')}</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label>
          {t(lang, 'tia.dir')}{' '}
          <input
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
        <label>
          {t(lang, 'tia.mode')}{' '}
          <select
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
        <button
          data-testid="tia-dry-run"
          disabled={busy || dir.trim() === ''}
          onClick={() => {
            void run(false);
          }}
          type="button"
        >
          {t(lang, 'tia.dryRun')}
        </button>
        <button
          data-testid="tia-commit"
          disabled={busy || dir.trim() === '' || result === null || result.commit.refused}
          onClick={() => {
            void run(true);
          }}
          type="button"
        >
          {t(lang, 'tia.commit')}
        </button>
      </div>
      <p className="text-sm text-gray-500">{t(lang, 'tia.dirHint')}</p>
      {busy && <p data-testid="tia-loading">{t(lang, 'tia.loading')}</p>}
      {error !== null && (
        <p data-testid="tia-error" role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {committed && (
        <p data-testid="tia-committed" className="text-green-700">
          {t(lang, 'tia.committed')}
        </p>
      )}
      {result === null || report === undefined || counts === null ? (
        <p data-testid="tia-no-report">{t(lang, 'tia.noReport')}</p>
      ) : (
        <div data-testid="tia-report">
          <h3>{t(lang, 'tia.report')}</h3>
          <p data-testid="tia-report-summary">{tiaReportSummary(report)}</p>
          <p className="text-sm">
            {report.tiaVersion !== undefined ? `TIA ${report.tiaVersion} · ` : ''}
            {report.exporterVersion !== undefined ? `exporter ${report.exporterVersion} · ` : ''}
            {report.generatedAt} · OK {counts.OK} · PARTIAL {counts.PARTIAL} · UNSUPPORTED{' '}
            {counts.UNSUPPORTED} · SKIPPED {counts.SKIPPED}
          </p>
          <h3>{t(lang, 'tia.diff')}</h3>
          <p data-testid="tia-diff-summary">{tiaDiffSummary(result.tagDiff)}</p>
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
          <h3>{t(lang, 'tia.blocks')}</h3>
          <table data-testid="tia-blocks">
            <thead>
              <tr>
                <th>Block</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Tags</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {report.blocks.map((b) => (
                <tr key={`${b.source}-${b.name}`} data-testid={`tia-block-${b.name}`}>
                  <td>{b.name}</td>
                  <td>{b.kind}</td>
                  <td>{b.status}</td>
                  <td>{b.tags}</td>
                  <td>{b.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
