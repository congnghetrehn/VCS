// Màn `/p/:p/verify/baselines` V10 — @vcs/web (M6 §9.9, P6.3.6
// Q1–Q3): banner dirty, tạo+khóa baseline (engineer, preview gate/
// hash/tệp ngoài whitelist), bảng tick 2 so sánh, chi tiết meta/
// program/tool/files/gate run/runs/diff cây hiện tại. Witness/
// instructor chỉ-đọc, trainee server 403.
import { useCallback, useEffect, useState } from 'react';
import {
  compareBaselines,
  createBaseline,
  fetchBaselineDetail,
  fetchBaselines,
  previewBaseline,
  type BaselineCompareDto,
  type BaselineDetailDto,
  type BaselineDirtyDto,
  type BaselineDto,
  type BaselinePreviewDto,
} from '../api/baselines.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { DirtyBanner } from '../shell/BaselineBanner.js';
import { useShellStore } from '../shell/shell-store.js';
import { fmtTime } from './verify-runs-shared.js';

export default function VerifyBaselinesView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canCreate = role === 'engineer';
  const [items, setItems] = useState<BaselineDto[] | null>(null);
  const [dirty, setDirty] = useState<BaselineDirtyDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [programCode, setProgramCode] = useState('');
  const [preview, setPreview] = useState<BaselinePreviewDto | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [compare, setCompare] = useState<BaselineCompareDto | null>(null);
  const [detail, setDetail] = useState<BaselineDetailDto | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const page = await fetchBaselines();
      setItems(page.items);
      setDirty(page.dirty);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function onPreview(): Promise<void> {
    setBusy(true);
    try {
      setPreview(
        await previewBaseline(programCode.trim() === '' ? {} : { programCode: programCode.trim() }),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(): Promise<void> {
    if (label.trim() === '') return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await createBaseline({
        label: label.trim(),
        ...(notes.trim() !== '' ? { notes: notes.trim() } : {}),
        ...(programCode.trim() !== '' ? { programCode: programCode.trim() } : {}),
      });
      setNotice(`${t(lang, 'verify.baselines.createdOk')} ${created.label}`);
      setLabel('');
      setPreview(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function togglePick(id: string): void {
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id],
    );
  }

  async function onCompare(): Promise<void> {
    if (picked.length !== 2) return;
    setBusy(true);
    try {
      setCompare(await compareBaselines(picked[0] as string, picked[1] as string));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDetail(id: string): Promise<void> {
    try {
      setDetail(await fetchBaselineDetail(id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'verify.baselines.title')}</h1>
        <p className="text-muted">{t(lang, 'verify.baselines.subtitle')}</p>
      </header>

      {dirty !== null && <DirtyBanner lang={lang} dirty={dirty} />}
      {notice !== null && (
        <p data-testid="baseline-notice" className="rounded border border-line px-3 py-2">
          {notice}
        </p>
      )}
      {error !== null && (
        <div role="alert" className="rounded border border-line px-3 py-2">
          <p>
            {t(lang, 'verify.baselines.error')}: {error}
          </p>
          <button type="button" className="min-h-11 underline" onClick={() => { void reload(); }}>
            {t(lang, 'verify.baselines.retry')}
          </button>
        </div>
      )}

      {canCreate ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void onCreate();
          }}
        >
          <label className="flex flex-col gap-1">
            {t(lang, 'verify.baselines.label')}
            <input
              data-testid="baseline-label"
              className="min-h-11 rounded border border-line bg-surface px-2"
              value={label}
              onChange={(e) => { setLabel(e.target.value); }}
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            {t(lang, 'verify.baselines.notes')}
            <input
              className="min-h-11 rounded border border-line bg-surface px-2"
              value={notes}
              onChange={(e) => { setNotes(e.target.value); }}
            />
          </label>
          <label className="flex flex-col gap-1">
            {t(lang, 'verify.baselines.programCode')}
            <input
              className="min-h-11 rounded border border-line bg-surface px-2"
              value={programCode}
              onChange={(e) => { setProgramCode(e.target.value); }}
            />
          </label>
          <button
            type="button"
            data-testid="baseline-preview"
            className="min-h-11 rounded border border-line px-3"
            disabled={busy}
            onClick={() => { void onPreview(); }}
          >
            {t(lang, 'verify.baselines.preview')}
          </button>
          <button
            type="submit"
            data-testid="baseline-create"
            className="min-h-11 rounded border border-line bg-surface-2 px-3 font-semibold"
            disabled={busy || label.trim() === ''}
          >
            {t(lang, 'verify.baselines.create')}
          </button>
        </form>
      ) : (
        <p className="text-muted">{t(lang, 'verify.baselines.readOnly')}</p>
      )}

      {preview !== null && (
        <div data-testid="baseline-preview-panel" className="rounded border border-line px-3 py-2">
          <p>
            {preview.gate.eligible
              ? t(lang, 'verify.baselines.gateEligible')
              : t(lang, 'verify.baselines.gateNotEligible')}
            {preview.gate.verdict !== undefined ? ` · gate ${preview.gate.verdict}` : ''} ·{' '}
            {preview.fileCount} {t(lang, 'verify.baselines.files')} ·{' '}
            {preview.definitionHash.slice(0, 16)}… · git{' '}
            {preview.git.commit?.slice(0, 8) ?? '—'}
            {preview.git.dirty === true ? '+dirty' : ''}
          </p>
          {preview.gate.reasons.map((r) => (
            <p key={r} className="text-sm">
              {r}
            </p>
          ))}
          {preview.excludedFiles.length > 0 && (
            <details>
              <summary>
                {t(lang, 'verify.baselines.excluded')} ({preview.excludedFiles.length})
              </summary>
              <ul className="text-sm">
                {preview.excludedFiles.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {items === null && error === null ? (
        <p>{t(lang, 'verify.baselines.loading')}</p>
      ) : items !== null && items.length === 0 ? (
        <p data-testid="baseline-empty">{t(lang, 'verify.baselines.empty')}</p>
      ) : items !== null ? (
        <>
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="baseline-compare"
              className="min-h-11 rounded border border-line px-3"
              disabled={picked.length !== 2 || busy}
              onClick={() => { void onCompare(); }}
            >
              {t(lang, 'verify.baselines.compare')}
            </button>
            <span className="text-muted">{t(lang, 'verify.baselines.comparePick')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="px-2 py-1" aria-label="compare" />
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colLabel')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colCreated')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colActor')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colVerdict')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colHash')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colGit')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'verify.baselines.colState')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id} data-testid={`baseline-row-${b.label}`} className="border-t border-line">
                    <td className="px-2 py-1">
                      <input
                        type="checkbox"
                        aria-label={`${t(lang, 'verify.baselines.compare')} ${b.label}`}
                        checked={picked.includes(b.id)}
                        onChange={() => { togglePick(b.id); }}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <button type="button" className="min-h-11 underline" onClick={() => { void onDetail(b.id); }}>
                        {b.label}
                      </button>
                    </td>
                    <td className="px-2 py-1">{fmtTime(b.created)}</td>
                    <td className="px-2 py-1">{b.actor ?? '—'}</td>
                    <td className="px-2 py-1">
                      {b.legacyMissingGateLink
                        ? t(lang, 'verify.baselines.legacy')
                        : (b.gateVerdict ?? '—')}
                    </td>
                    <td className="px-2 py-1">{(b.definitionHash ?? '—').slice(0, 12)}</td>
                    <td className="px-2 py-1">
                      {(b.gitCommit ?? '—').slice(0, 8)}
                      {b.gitDirty === true ? '+dirty' : ''}
                    </td>
                    <td className="px-2 py-1">
                      {b.current
                        ? t(lang, 'verify.baselines.current')
                        : t(lang, 'verify.baselines.superseded')}
                      {b.locked ? ` · ${t(lang, 'verify.baselines.locked')}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {compare !== null && (
        <div data-testid="baseline-compare-panel" className="rounded border border-line px-3 py-2">
          <h2 className="font-semibold">
            {compare.a.label} → {compare.b.label}
          </h2>
          <p>
            +{compare.files.added.length} {t(lang, 'verify.baselines.added')} · −
            {compare.files.removed.length} {t(lang, 'verify.baselines.removed')} · ~
            {compare.files.changed.length} {t(lang, 'verify.baselines.changed')} · gate{' '}
            {compare.gate.a ?? '—'} → {compare.gate.b ?? '—'}
          </p>
          <ul className="text-sm">
            {compare.files.added.map((f) => (
              <li key={`a-${f.path}`}>+ {f.path}</li>
            ))}
            {compare.files.removed.map((f) => (
              <li key={`r-${f.path}`}>− {f.path}</li>
            ))}
            {compare.files.changed.map((c) => (
              <li key={`c-${c.path}`}>
                ~ {c.path}
                {c.diff !== undefined && (
                  <pre className="overflow-x-auto whitespace-pre-wrap">{c.diff}</pre>
                )}
              </li>
            ))}
          </ul>
          <p>
            {t(lang, 'verify.baselines.entities')}: +{compare.entities.added.join(', ') || '—'} −
            {compare.entities.removed.join(', ') || '—'} ~{compare.entities.changed.join(', ') || '—'}
          </p>
          <p data-testid="baseline-affected-tests">
            {t(lang, 'verify.baselines.affectedTests')}: {compare.affectedTests.join(', ') || '—'}
          </p>
          {compare.coverage.map((cov) => (
            <p key={cov.kind} className="text-sm">
              coverage {cov.kind}: {cov.a ?? '—'} → {cov.b ?? '—'}
            </p>
          ))}
        </div>
      )}

      {detail !== null && (
        <div data-testid="baseline-detail-panel" className="rounded border border-line px-3 py-2">
          <h2 className="font-semibold">
            {t(lang, 'verify.baselines.detail')}: {detail.label}
          </h2>
          <p className="text-sm">
            {detail.definitionHash ?? '—'} · gate {detail.gateVerdict ?? '—'} · run{' '}
            {detail.gateRunId ?? '—'} · {t(lang, 'verify.baselines.dirty')}:{' '}
            {detail.dirtyVsCurrent.state}
          </p>
          <h3 className="mt-2 font-semibold">{t(lang, 'verify.baselines.program')}</h3>
          <pre className="overflow-x-auto text-sm">{JSON.stringify(detail.programId ?? null, null, 2)}</pre>
          <h3 className="mt-2 font-semibold">{t(lang, 'verify.baselines.tools')}</h3>
          <pre className="overflow-x-auto text-sm">{JSON.stringify(detail.toolVersions ?? null, null, 2)}</pre>
          <h3 className="mt-2 font-semibold">
            {t(lang, 'verify.baselines.files')} ({detail.files.length})
          </h3>
          <ul className="max-h-64 overflow-y-auto text-sm">
            {detail.files.map((f) => (
              <li key={f.path}>
                {f.path} · {f.sha256.slice(0, 12)} · {f.size}B
              </li>
            ))}
          </ul>
          <h3 className="mt-2 font-semibold">
            {t(lang, 'verify.baselines.runs')} ({detail.runs.length})
          </h3>
          <ul className="text-sm">
            {detail.runs.map((r) => (
              <li key={r.id}>
                {r.id} · {r.status} · {r.actor ?? '—'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
