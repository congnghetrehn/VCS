// Màn `/p/:p/data/intake` — @vcs/web (M6.8, P6.8.2): upload archive
// PLC stream, viewer inventory/tag/routine/xref/protected opaque,
// coverage đếm thật, tag staging preview diff + tick commit, xuất tag.
// Token/component P6.7.0, i18n vi/en; vai chỉ-đọc ẩn nút ghi nhưng
// server vẫn ép quyền từng route (Q3=A).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  commitIntakeStaging,
  createIntakeBaseline,
  deleteIntakeArchive,
  deleteIntakeBaseline,
  downloadIntakeDiff,
  downloadIntakeTags,
  fetchIntakeArchive,
  fetchIntakeArchives,
  fetchIntakeBaselines,
  fetchIntakeDiff,
  fetchIntakeHealth,
  previewIntakeStaging,
  uploadIntakeArchive,
  type IntakeBaseline,
  type IntakeDiffInput,
  type IntakeDiffResult,
  type IntakeEntry,
  type IntakeHealth,
  type IntakeSnapshot,
  type StagingPreview,
} from '../api/intake.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export default function DataIntakeView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canWrite = role === 'engineer';
  const [health, setHealth] = useState<IntakeHealth | null>(null);
  const [archives, setArchives] = useState<
    Array<{ entry: IntakeEntry; artifactsPresent: boolean }>
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<IntakeSnapshot | null>(null);
  const [staging, setStaging] = useState<StagingPreview | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [baselines, setBaselines] = useState<
    Array<{ baseline: IntakeBaseline; archivePresent: boolean }>
  >([]);
  const [baselineName, setBaselineName] = useState('');
  const [diffLeft, setDiffLeft] = useState('');
  const [diffRight, setDiffRight] = useState('');
  const [diffResult, setDiffResult] = useState<IntakeDiffResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    const [h, list, baselineList] = await Promise.all([
      fetchIntakeHealth(),
      fetchIntakeArchives(),
      fetchIntakeBaselines(),
    ]);
    setHealth(h);
    setArchives(list.archives);
    setBaselines(baselineList.baselines);
    return list.archives;
  }, []);

  const openArchive = useCallback(async (id: string) => {
    const got = await fetchIntakeArchive(id);
    setSelectedId(id);
    setSnapshot(got.snapshot);
    setStaging(null);
    setTicked(new Set());
  }, []);

  useEffect(() => {
    setLoading(true);
    reload()
      .then(async (list) => {
        const first = list[0];
        if (first !== undefined) await openArchive(first.entry.id);
      })
      .catch((err: unknown) => { setError(errText(err)); })
      .finally(() => { setLoading(false); });
  }, [reload, openArchive, projectId]);

  async function upload(): Promise<void> {
    const file = fileRef.current?.files?.[0];
    if (file === undefined) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setProgress(0);
    try {
      const result = await uploadIntakeArchive(file, setProgress);
      await reload();
      setSelectedId(result.entry.id);
      setSnapshot(result.snapshot);
      setStaging(null);
      setNotice(`${t(lang, 'intake.upload.done')}: ${result.entry.name}`);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function runStagingPreview(): Promise<void> {
    if (selectedId === null) return;
    setBusy(true);
    setError(null);
    try {
      const preview = await previewIntakeStaging(selectedId);
      setStaging(preview);
      setTicked(new Set(preview.items.filter((i) => i.state === 'add').map((i) => i.name)));
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function runStagingCommit(): Promise<void> {
    if (selectedId === null || staging === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await commitIntakeStaging(selectedId, [...ticked], staging.tagsHash);
      setNotice(
        `${t(lang, 'intake.staging.done')}: ${result.committed.join(', ')} → ${result.tagsFile}`,
      );
      await runStagingPreview();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  function diffInput(): IntakeDiffInput | null {
    if (diffLeft === '' || diffRight === '') return null;
    return diffLeft.startsWith('baseline:')
      ? { baselineId: diffLeft.slice('baseline:'.length), rightId: diffRight }
      : { leftId: diffLeft, rightId: diffRight };
  }

  async function runDiff(): Promise<void> {
    const input = diffInput();
    if (input === null) return;
    setBusy(true);
    setError(null);
    try {
      setDiffResult(await fetchIntakeDiff(input));
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function createBaseline(): Promise<void> {
    if (selectedId === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createIntakeBaseline({
        archiveId: selectedId,
        ...(baselineName.trim() !== '' ? { name: baselineName.trim() } : {}),
      });
      setNotice(`${t(lang, 'intake.baseline.done')}: ${result.baseline.name}`);
      setBaselineName('');
      await reload();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const needle = search.trim().toLowerCase();
  const match = useCallback(
    (text: string) => needle === '' || text.toLowerCase().includes(needle),
    [needle],
  );
  const visibleTags = useMemo(() => {
    if (snapshot === null) return [];
    const all = [...snapshot.controllerTags, ...snapshot.programs.flatMap((p) => p.tags)];
    return all.filter((tag) => match(`${tag.name} ${tag.address ?? ''} ${tag.owner ?? ''}`));
  }, [snapshot, match]);

  if (loading) {
    return (
      <main className="p-4" data-testid="intake-view">
        <h1 className="text-xl font-bold">{t(lang, 'intake.title')}</h1>
        <p className="mt-2">{t(lang, 'intake.loading')}</p>
      </main>
    );
  }

  return (
    <main className="p-4" data-testid="intake-view">
      <h1 className="text-xl font-bold">{t(lang, 'intake.title')}</h1>
      {health !== null &&
        (health.available ? (
          <Alert level="success" lang={lang} testId="intake-health">
            {t(lang, 'intake.health.ok')} rung {health.doctorVersion ?? health.expectedVersion}
          </Alert>
        ) : (
          <Alert level="warning" lang={lang} testId="intake-health">
            {t(lang, 'intake.health.unavailable')}
            {health.diagnostics.map((d) => (
              <span key={d.code} className="block">
                {d.code}: {d.message}
              </span>
            ))}
          </Alert>
        ))}
      {error !== null && (
        <Alert level="error" lang={lang} testId="intake-error">
          {error}
        </Alert>
      )}
      {notice !== null && (
        <Alert level="success" lang={lang} testId="intake-notice">
          {notice}
        </Alert>
      )}

      {canWrite ? (
        <form
          className="mt-4 rounded border border-line p-4"
          data-testid="intake-upload"
          onSubmit={(e) => {
            e.preventDefault();
            void upload();
          }}
        >
          <h2 className="font-bold">{t(lang, 'intake.upload.title')}</h2>
          <p role="note" className="mt-1 text-sm">
            {t(lang, 'intake.upload.warning')}
          </p>
          <label className="mt-2 flex flex-col gap-1">
            {t(lang, 'intake.upload.file')}
            <input
              ref={fileRef}
              type="file"
              data-testid="intake-file"
              accept=".zap13,.zap14,.zap15,.zap16,.zap17,.zap18,.zap19,.zap20,.zap21,.zip"
              className="min-h-11"
            />
          </label>
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              data-testid="intake-confirm"
              checked={confirmed}
              onChange={(e) => { setConfirmed(e.target.checked); }}
            />
            {t(lang, 'intake.upload.confirm')}
          </label>
          <Button
            type="submit"
            variant="primary"
            data-testid="intake-upload-button"
            disabled={!confirmed}
            loading={busy}
            lang={lang}
          >
            {t(lang, 'intake.upload.button')}
          </Button>
          {progress !== null && (
            <p data-testid="intake-progress" className="mt-2">
              {t(lang, 'intake.upload.progress')}: {progress}%
            </p>
          )}
        </form>
      ) : (
        <p className="mt-3 text-muted">{t(lang, 'intake.readonly')}</p>
      )}

      <section className="mt-4" data-testid="intake-list">
        <h2 className="font-bold">{t(lang, 'intake.list.title')}</h2>
        {archives.length === 0 ? (
          <p data-testid="intake-empty" className="mt-2">
            {t(lang, 'intake.list.empty')}
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {archives.map(({ entry, artifactsPresent }) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-2">
                <Button
                  data-testid={`intake-open-${entry.id}`}
                  variant={entry.id === selectedId ? 'secondary' : 'ghost'}
                  aria-pressed={entry.id === selectedId}
                  lang={lang}
                  onClick={() => {
                    setError(null);
                    void openArchive(entry.id).catch((err: unknown) => { setError(errText(err)); });
                  }}
                >
                  {entry.name}
                </Button>
                <span className="text-sm text-muted">
                  {entry.intake !== undefined &&
                    [entry.intake.counts.programs, entry.intake.counts.tags, entry.intake.counts.routines].join('/')}
                  {!artifactsPresent && ` — ${t(lang, 'intake.list.artifactsMissing')}`}
                </span>
                {canWrite && (
                  <Button
                    variant="danger"
                    data-testid={`intake-delete-${entry.id}`}
                    lang={lang}
                    onClick={() => {
                      void deleteIntakeArchive(entry.id)
                        .then(async () => {
                          setSnapshot(null);
                          setSelectedId(null);
                          await reload();
                        })
                        .catch((err: unknown) => { setError(errText(err)); });
                    }}
                  >
                    {t(lang, 'intake.delete')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-sm text-muted">{t(lang, 'intake.deleteNote')}</p>
      </section>

      <section className="mt-4 rounded border border-line p-4" data-testid="intake-diff">
        <h2 className="font-bold">{t(lang, 'intake.diff.title')}</h2>
        <Alert level="warning" lang={lang}>
          {t(lang, 'intake.diff.warning')}
        </Alert>
        <h3 className="mt-3 font-semibold">{t(lang, 'intake.baseline.title')}</h3>
        {baselines.length === 0 ? (
          <p data-testid="intake-baseline-empty">{t(lang, 'intake.baseline.empty')}</p>
        ) : (
          <ul data-testid="intake-baselines" className="mt-1 space-y-1">
            {baselines.map(({ baseline, archivePresent }) => (
              <li key={baseline.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {baseline.name} → {baseline.archiveId}{' '}
                  <span className="font-mono text-sm">{baseline.fingerprint.slice(0, 12)}…</span>
                  {!archivePresent && ` — ${t(lang, 'intake.baseline.treo')}`}
                </span>
                {canWrite && (
                  <Button
                    variant="danger"
                    data-testid={`intake-baseline-delete-${baseline.id}`}
                    lang={lang}
                    onClick={() => {
                      void deleteIntakeBaseline(baseline.id)
                        .then(() => reload())
                        .catch((err: unknown) => { setError(errText(err)); });
                    }}
                  >
                    {t(lang, 'intake.baseline.delete')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canWrite && (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              {t(lang, 'intake.baseline.name')}
              <input
                data-testid="intake-baseline-name"
                className={inputClassName}
                value={baselineName}
                onChange={(e) => { setBaselineName(e.target.value); }}
              />
            </label>
            <Button
              data-testid="intake-baseline-create"
              lang={lang}
              loading={busy}
              disabled={selectedId === null}
              onClick={() => void createBaseline()}
            >
              {t(lang, 'intake.baseline.create')}
            </Button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            {t(lang, 'intake.diff.left')}
            <select
              data-testid="intake-diff-left"
              className={inputClassName}
              value={diffLeft}
              onChange={(e) => { setDiffLeft(e.target.value); }}
            >
              <option value="">—</option>
              {archives.map(({ entry }) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.id})
                </option>
              ))}
              {baselines.map(({ baseline }) => (
                <option key={baseline.id} value={`baseline:${baseline.id}`}>
                  ★ {baseline.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t(lang, 'intake.diff.right')}
            <select
              data-testid="intake-diff-right"
              className={inputClassName}
              value={diffRight}
              onChange={(e) => { setDiffRight(e.target.value); }}
            >
              <option value="">—</option>
              {archives.map(({ entry }) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.id})
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="primary"
            data-testid="intake-diff-run"
            lang={lang}
            loading={busy}
            disabled={diffLeft === '' || diffRight === ''}
            onClick={() => void runDiff()}
          >
            {t(lang, 'intake.diff.run')}
          </Button>
        </div>
        {diffResult !== null && (
          <div className="mt-3" data-testid="intake-diff-result">
            <p data-testid="intake-diff-summary">
              {t(lang, 'intake.diff.label')}: <strong>{diffResult.diff.label.grade}</strong> ·{' '}
              {diffResult.diff.conclusion} · added {diffResult.diff.summary.added} · removed{' '}
              {diffResult.diff.summary.removed} · changed {diffResult.diff.summary.changed} ·
              unknown-protected {diffResult.diff.summary.unknownProtected} · logic{' '}
              {diffResult.diff.summary.logic} · documentation{' '}
              {diffResult.diff.summary.documentation}
            </p>
            {diffResult.diff.label.reasons.length > 0 && (
              <ul data-testid="intake-diff-reasons" className="mt-1 list-disc pl-5">
                {diffResult.diff.label.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
            {diffResult.diff.items.length === 0 ? (
              <p className="mt-2">{t(lang, 'intake.diff.none')}</p>
            ) : (
              <div className="mt-2 overflow-x-auto" tabIndex={0}>
                <table data-testid="intake-diff-items" className="w-full border-collapse text-left">
                  <thead>
                    <tr>
                      <th className="border-b border-line px-2 py-2">category</th>
                      <th className="border-b border-line px-2 py-2">state</th>
                      <th className="border-b border-line px-2 py-2">kind</th>
                      <th className="border-b border-line px-2 py-2">detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffResult.diff.items.slice(0, 500).map((item, i) => (
                      <tr key={`${item.category}-${item.key}-${String(i)}`}>
                        <td className="px-2 py-1">{item.category}</td>
                        <td className="px-2 py-1">{item.state}</td>
                        <td className="px-2 py-1">{item.kind}</td>
                        <td className="px-2 py-1">
                          {item.detail}
                          {item.fields.map((f) => (
                            <span key={f.field} className="block font-mono text-sm">
                              {f.field}: {f.left ?? t(lang, 'intake.diff.missingValue')} →{' '}
                              {f.right ?? t(lang, 'intake.diff.missingValue')}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {(['html', 'xlsx', 'json', 'zip'] as const).map((format) => (
                <Button
                  key={format}
                  data-testid={`intake-diff-export-${format}`}
                  lang={lang}
                  onClick={() => {
                    const input = diffInput();
                    if (input !== null) {
                      void downloadIntakeDiff(input, format).catch((err: unknown) => {
                        setError(errText(err));
                      });
                    }
                  }}
                >
                  {t(lang, 'intake.diff.export')} {format.toUpperCase()}
                </Button>
              ))}
            </div>
            <ul className="mt-2 list-disc pl-5 text-sm text-muted">
              {diffResult.diff.limitations.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {snapshot === null ? (
        <p className="mt-4">{t(lang, 'intake.select')}</p>
      ) : (
        <section className="mt-4" data-testid="intake-snapshot">
          <label className="flex flex-col gap-1">
            {t(lang, 'intake.search')}
            <input
              data-testid="intake-search"
              className={inputClassName}
              value={search}
              onChange={(e) => { setSearch(e.target.value); }}
            />
          </label>

          <h2 className="mt-4 font-bold">
            {snapshot.fileName} — {snapshot.controller.name}
            {snapshot.controller.processor !== undefined && ` (${snapshot.controller.processor})`}
          </h2>
          <p data-testid="intake-counts" className="mt-1">
            {t(lang, 'intake.counts')}: programs {snapshot.counts.programs} · dataTypes{' '}
            {snapshot.counts.dataTypes} · tags {snapshot.counts.tags} · routines{' '}
            {snapshot.counts.routines} · rungs {snapshot.counts.rungs} · textLines{' '}
            {snapshot.counts.textLines}
          </p>
          <div data-testid="intake-coverage" className="mt-2 rounded border border-line p-3">
            <h3 className="font-bold">{t(lang, 'intake.coverage')}</h3>
            <p>
              routines rungs/text/opaque/empty: {snapshot.coverage.routinesByBody.rungs}/
              {snapshot.coverage.routinesByBody.text}/{snapshot.coverage.routinesByBody.opaque}/
              {snapshot.coverage.routinesByBody.empty} · tags address{' '}
              {snapshot.coverage.tagsWithAddress}/{snapshot.coverage.tagsWithoutAddress} ·
              controller/program tags {snapshot.coverage.controllerTags}/
              {snapshot.coverage.programTags}
            </p>
            <h4 className="mt-2 font-semibold">{t(lang, 'intake.protected')}</h4>
            {snapshot.coverage.protectedBlocks.length === 0 ? (
              <p>{t(lang, 'intake.protected.none')}</p>
            ) : (
              <ul data-testid="intake-protected">
                {snapshot.coverage.protectedBlocks.map((b) => (
                  <li key={`${b.program}/${b.routine}`}>
                    {b.program} / {b.routine} ({b.kind}
                    {b.number !== undefined ? ` #${b.number}` : ''})
                  </li>
                ))}
              </ul>
            )}
          </div>

          {snapshot.diagnostics.length > 0 && (
            <div className="mt-3" data-testid="intake-diagnostics">
              <h3 className="font-bold">{t(lang, 'intake.diagnostics')}</h3>
              <ul>
                {snapshot.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h3 className="mt-4 font-bold">{t(lang, 'intake.inventory')}</h3>
          <ul data-testid="intake-programs">
            {snapshot.programs
              .filter((p) => match(p.name))
              .map((p) => (
                <li key={p.name}>
                  {p.name} ({p.kind}
                  {p.number !== undefined ? ` #${p.number}` : ''}) — {p.tags.length} tags,{' '}
                  {p.routines.length} routines
                </li>
              ))}
          </ul>
          <p className="mt-1 text-sm text-muted">
            dataTypes {snapshot.dataTypes.map((d) => d.name).join(', ') || '—'} · addOns{' '}
            {snapshot.addOns.map((a) => a.name).join(', ') || '—'} · tasks{' '}
            {snapshot.tasks.map((x) => x.name).join(', ') || '—'} · modules{' '}
            {snapshot.modules.map((m) => m.name).join(', ') || '—'}
          </p>

          <h3 className="mt-4 font-bold">{t(lang, 'intake.tags')}</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="intake-export-csv"
              lang={lang}
              onClick={() => {
                if (selectedId !== null) {
                  void downloadIntakeTags(selectedId, 'csv').catch((err: unknown) => { setError(errText(err)); },
                  );
                }
              }}
            >
              {t(lang, 'intake.exportCsv')}
            </Button>
            <Button
              data-testid="intake-export-xlsx"
              lang={lang}
              onClick={() => {
                if (selectedId !== null) {
                  void downloadIntakeTags(selectedId, 'xlsx').catch((err: unknown) => { setError(errText(err)); },
                  );
                }
              }}
            >
              {t(lang, 'intake.exportXlsx')}
            </Button>
          </div>
          <div className="mt-2 overflow-x-auto" tabIndex={0}>
            <table data-testid="intake-tags" className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className="border-b border-line px-2 py-2">name</th>
                  <th className="border-b border-line px-2 py-2">type</th>
                  <th className="border-b border-line px-2 py-2">address</th>
                  <th className="border-b border-line px-2 py-2">scope</th>
                </tr>
              </thead>
              <tbody>
                {visibleTags.slice(0, 500).map((tag, i) => (
                  <tr key={`${tag.scope}-${tag.owner ?? ''}-${tag.name}-${String(i)}`}>
                    <td className="px-2 py-1 font-mono">{tag.name}</td>
                    <td className="px-2 py-1">{tag.dataType}</td>
                    <td className="px-2 py-1 font-mono">{tag.address ?? '—'}</td>
                    <td className="px-2 py-1">
                      {tag.scope}
                      {tag.owner !== undefined ? `/${tag.owner}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-4 font-bold">{t(lang, 'intake.routines')}</h3>
          <div data-testid="intake-routines" className="space-y-2">
            {snapshot.programs.flatMap((program) =>
              program.routines
                .filter((r) => match(`${program.name} ${r.name}`))
                .map((routine) => (
                  <details
                    key={`${program.name}/${routine.name}`}
                    className="rounded border border-line p-2"
                  >
                    <summary>
                      {program.name} / {routine.name} ({routine.language}, {routine.body.kind})
                    </summary>
                    {routine.body.kind === 'opaque' && (
                      <p>
                        {t(lang, 'intake.opaque')}: {routine.body.opaqueKind}/{routine.body.reason}
                        {routine.body.text !== undefined && (
                          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap" tabIndex={0}>
                            {routine.body.text}
                          </pre>
                        )}
                      </p>
                    )}
                    {routine.body.kind === 'text' && (
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap" tabIndex={0}>
                        {routine.body.lines.join('\n')}
                      </pre>
                    )}
                    {routine.body.kind === 'rungs' &&
                      routine.body.rungs.map((rung) => (
                        <div key={rung.number} className="mt-1">
                          <p className="font-mono text-sm">
                            rung {rung.number}
                            {rung.title !== undefined ? ` — ${rung.title}` : ''} (
                            {rung.content.kind})
                          </p>
                          {rung.content.kind === 'text' && (
                            <pre className="overflow-x-auto whitespace-pre-wrap" tabIndex={0}>
                              {rung.content.lines.join('\n')}
                            </pre>
                          )}
                          {rung.content.kind === 'opaque' && (
                            <p>
                              {t(lang, 'intake.opaque')}: {rung.content.opaqueKind}/
                              {rung.content.reason}
                            </p>
                          )}
                        </div>
                      ))}
                  </details>
                )),
            )}
          </div>

          <h3 className="mt-4 font-bold">{t(lang, 'intake.xref')}</h3>
          <p className="text-sm text-muted">{t(lang, 'intake.xref.note')}</p>
          <ul data-testid="intake-xref" className="mt-1 space-y-1">
            {snapshot.xref
              .filter((x) => x.uses.length > 0 && match(`${x.tag} ${x.address ?? ''}`))
              .slice(0, 200)
              .map((x) => (
                <li key={`${x.scope}-${x.owner ?? ''}-${x.tag}`}>
                  <span className="font-mono">{x.tag}</span> {x.address ?? ''} —{' '}
                  {x.uses
                    .map((u) => `${u.program}/${u.routine} ${u.location} ${u.access}`)
                    .join('; ')}
                  {x.conditionFor.length > 0 &&
                    ` · ${t(lang, 'intake.conditionFor')} ${x.conditionFor.join(', ')}`}
                </li>
              ))}
          </ul>

          <section className="mt-4 rounded border border-line p-4" data-testid="intake-staging">
            <h3 className="font-bold">{t(lang, 'intake.staging.title')}</h3>
            <Button
              data-testid="intake-staging-preview"
              lang={lang}
              loading={busy}
              onClick={() => void runStagingPreview()}
            >
              {t(lang, 'intake.staging.preview')}
            </Button>
            {staging !== null && (
              <div className="mt-2">
                <p data-testid="intake-staging-summary">
                  add {staging.summary.add} · unchanged {staging.summary.unchanged} · conflict{' '}
                  {staging.summary.conflict} · skipped {staging.summary.skipped} ·{' '}
                  {staging.summary.absentKept} {t(lang, 'intake.staging.absent')} →{' '}
                  {staging.tagsFile} @{staging.controller}
                </p>
                {staging.diagnostics.map((d) => (
                  <Alert key={d.code} level="warning" lang={lang}>
                    {d.code}: {d.message}
                  </Alert>
                ))}
                <ul className="mt-2 space-y-1">
                  {staging.items.map((item, i) => (
                    <li
                      key={`${item.scope}-${item.owner ?? ''}-${item.name}-${String(i)}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      {item.state === 'add' && canWrite ? (
                        <label className="flex min-h-11 items-center gap-2">
                          <input
                            type="checkbox"
                            data-testid={`intake-staging-tick-${item.name}`}
                            checked={ticked.has(item.name)}
                            onChange={(e) => {
                              setTicked((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(item.name);
                                else next.delete(item.name);
                                return next;
                              });
                            }}
                          />
                          <span className="font-mono">{item.name}</span>
                        </label>
                      ) : (
                        <span className="font-mono">{item.name}</span>
                      )}
                      <span>{t(lang, `intake.state.${item.state}`)}</span>
                      <span className="text-sm text-muted">
                        {item.dataType} {item.address ?? ''} — {item.reason}
                      </span>
                    </li>
                  ))}
                </ul>
                <pre
                  data-testid="intake-staging-diff"
                  tabIndex={0}
                  className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded border border-line p-2 text-sm"
                >
                  {staging.diff}
                </pre>
                {canWrite && (
                  <Button
                    variant="primary"
                    data-testid="intake-staging-commit"
                    lang={lang}
                    loading={busy}
                    disabled={ticked.size === 0}
                    onClick={() => void runStagingCommit()}
                  >
                    {t(lang, 'intake.staging.commit')} ({ticked.size})
                  </Button>
                )}
              </div>
            )}
          </section>
        </section>
      )}
    </main>
  );
}
