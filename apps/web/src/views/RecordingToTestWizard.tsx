// Wizard recording → test — @vcs/web (M6 §8.3, P6.2.5 Q1/Q3).
// Expectation gợi ý kèm bằng chứng, tick/sửa/xóa/thêm tay; pulse duyệt
// từng seq; fault.clear nhập nhằng map equipment; YAML + diff; preview
// chạy thật (job) đạt mới lưu mặc định; lưu etag/no-overwrite (engineer).
import { useEffect, useMemo, useState } from 'react';
import {
  fetchRecordingEvents,
  previewToTest,
  saveToTest,
  waitJobResult,
  type ExpectationCandidateView,
  type JournalEventView,
  type ToTestBody,
  type ToTestPreview,
} from '../api/recordings.js';
import { t, type Lang } from '../i18n/index.js';

interface DraftExpectation {
  key: string;
  kind: 'within' | 'never' | 'assert';
  expr: string;
  withinMs: number;
  message: string;
  offset: number;
  selected: boolean;
  evidence?: string;
  provenance?: string;
}

export interface RecordingToTestWizardProps {
  lang: Lang;
  recordingId: string;
  canControl: boolean;
  canSave: boolean;
}

function slugOf(id: string): string {
  const s = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.length >= 2 ? s.slice(0, 60) : 'recorded-test';
}

/** Diff dòng đơn giản: + dòng mới, − dòng mất (không thư viện ngoài). */
export function yamlDiff(prev: string, next: string): string {
  if (prev === '') return next;
  const prevSet = new Set(prev.split('\n'));
  const nextSet = new Set(next.split('\n'));
  const out: string[] = [];
  for (const line of next.split('\n')) {
    if (!prevSet.has(line)) out.push(`+ ${line}`);
  }
  for (const line of prev.split('\n')) {
    if (!nextSet.has(line)) out.push(`- ${line}`);
  }
  return out.length === 0 ? '(không đổi)' : out.join('\n');
}

export function RecordingToTestWizard({
  lang,
  recordingId,
  canControl,
  canSave,
}: RecordingToTestWizardProps) {
  const [slug, setSlug] = useState(slugOf(recordingId));
  const [title, setTitle] = useState('');
  const [isolation, setIsolation] = useState<'baseline' | 'reset' | 'none'>('baseline');
  const [drafts, setDrafts] = useState<DraftExpectation[]>([]);
  const [result, setResult] = useState<ToTestPreview | null>(null);
  const [prevYaml, setPrevYaml] = useState('');
  const [pulseSeqs, setPulseSeqs] = useState<number[]>([]);
  const [writeEvents, setWriteEvents] = useState<JournalEventView[]>([]);
  const [faultMap, setFaultMap] = useState<Record<string, string>>({});
  const [etag, setEtag] = useState('');
  const [requirePreview, setRequirePreview] = useState(true);
  const [saved, setSaved] = useState('');
  const [savedRef, setSavedRef] = useState<{ path: string; testId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    void fetchRecordingEvents(recordingId, { kind: 'tag.write', limit: 200 })
      .then((page) => { setWriteEvents(page.items); })
      .catch(() => undefined);
  }, [recordingId]);

  const body = useMemo<ToTestBody>(
    () => ({
      slug,
      ...(title.trim() === '' ? {} : { title: title.trim() }),
      expectations: drafts
        .filter((d) => d.selected)
        .map((d) => ({
          kind: d.kind,
          expr: d.expr,
          withinMs: d.withinMs,
          offset: d.offset,
          ...(d.message.trim() === '' ? {} : { message: d.message.trim() }),
        })),
      pulseSeqs,
      faultClearEquipment: Object.fromEntries(
        Object.entries(faultMap).filter(([, v]) => v.trim() !== ''),
      ),
      isolation,
    }),
    [slug, title, drafts, pulseSeqs, faultMap, isolation],
  );

  const runPreview = async (loadCandidates: boolean): Promise<void> => {
    setBusy('preview');
    setError(null);
    try {
      const reqBody = loadCandidates ? { ...body, expectations: [] } : body;
      const { job } = await previewToTest(recordingId, reqBody);
      const out = await waitJobResult<ToTestPreview>(job.id);
      if (result !== null) setPrevYaml(result.yaml);
      setResult(out);
      if (loadCandidates) {
        setDrafts(
          out.candidates.map((c: ExpectationCandidateView) => ({
            key: c.id,
            kind: c.kind,
            expr: c.expr,
            withinMs: c.withinMs,
            message: '',
            offset: c.offset,
            selected: c.defaultSelected,
            evidence: c.evidence,
            provenance: c.provenance,
          })),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy('');
    }
  };

  const save = async (): Promise<void> => {
    setBusy('save');
    setError(null);
    try {
      const out = await saveToTest(recordingId, {
        ...body,
        ...(etag.trim() === '' ? {} : { etag: etag.trim() }),
        requirePreviewPass: requirePreview,
      });
      setSaved(`${out.path} (${out.testId})`);
      setSavedRef({ path: out.path, testId: out.testId });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy('');
    }
  };

  const update = (key: string, patch: Partial<DraftExpectation>): void => {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  };

  return (
    <div className="mt-6 rounded border border-line p-4" data-testid="recording-wizard">
      <h3 className="font-bold">{t(lang, 'recordings.wizardTitle')}</h3>
      {error !== null && <p className="mt-2 text-sm" role="alert">{error}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'recordings.wizardSlug')}
          <input
            className="rounded border border-line bg-surface px-2 py-1 font-mono"
            value={slug}
            onChange={(e) => { setSlug(e.target.value); }}
            data-testid="wizard-slug"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'recordings.wizardTitleInput')}
          <input
            className="rounded border border-line bg-surface px-2 py-1"
            value={title}
            onChange={(e) => { setTitle(e.target.value); }}
            data-testid="wizard-title"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'recordings.isolation')}
          <select
            className="rounded border border-line bg-surface px-2 py-1"
            value={isolation}
            onChange={(e) => { setIsolation(e.target.value as typeof isolation); }}
            data-testid="wizard-isolation"
          >
            <option value="baseline">baseline</option>
            <option value="reset">reset</option>
            <option value="none">none</option>
          </select>
        </label>
        <button
          type="button"
          className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
          disabled={!canControl || busy !== ''}
          data-testid="wizard-load"
          onClick={() => { void runPreview(true); }}
        >
          {busy === 'preview' ? t(lang, 'recordings.previewing') : t(lang, 'recordings.loadCandidates')}
        </button>
      </div>

      {result !== null && (
        <p className="mt-3 text-sm" data-testid="wizard-provenance">
          {t(lang, 'recordings.provenance')}: {result.provenance}
          {result.hasTrace ? '' : ' (chưa có trace)'}
        </p>
      )}

      {drafts.length > 0 && (
        <fieldset className="mt-4">
          <legend className="font-semibold">{t(lang, 'recordings.candidates')}</legend>
          <ul className="mt-2 space-y-2">
            {drafts.map((d) => (
              <li key={d.key} className="rounded border border-line p-2" data-testid="wizard-candidate">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={d.selected}
                    data-testid="wizard-candidate-check"
                    onChange={(e) => { update(d.key, { selected: e.target.checked }); }}
                  />
                  {d.kind} @{d.offset}
                  {d.provenance !== undefined ? ` · ${d.provenance}` : ''}
                </label>
                {d.evidence !== undefined && (
                  <p className="mt-1 text-xs text-muted">
                    {t(lang, 'recordings.candidateEvidence')}: {d.evidence}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'recordings.expr')}
                    <input
                      className="w-72 rounded border border-line bg-surface px-2 py-1 font-mono"
                      value={d.expr}
                      data-testid="wizard-candidate-expr"
                      onChange={(e) => { update(d.key, { expr: e.target.value }); }}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'recordings.withinMs')}
                    <input
                      type="number"
                      className="w-28 rounded border border-line bg-surface px-2 py-1"
                      value={d.withinMs}
                      onChange={(e) => { update(d.key, { withinMs: Number(e.target.value) }); }}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'recordings.message')}
                    <input
                      className="rounded border border-line bg-surface px-2 py-1"
                      value={d.message}
                      onChange={(e) => { update(d.key, { message: e.target.value }); }}
                    />
                  </label>
                  <button
                    type="button"
                    className="rounded border border-line px-2 py-1"
                    onClick={() => { setDrafts((prev) => prev.filter((x) => x.key !== d.key)); }}
                  >
                    {t(lang, 'recordings.remove')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <button
        type="button"
        className="mt-3 rounded border border-line px-3 py-1.5"
        data-testid="wizard-add"
        onClick={() => {
          setDrafts((prev) => [
            ...prev,
            {
              key: `manual-${String(prev.length)}-${String(Date.now())}`,
              kind: 'assert',
              expr: '',
              withinMs: 5000,
              message: '',
              offset: 0,
              selected: true,
            },
          ]);
        }}
      >
        {t(lang, 'recordings.addExpectation')}
      </button>

      {writeEvents.length > 0 && (
        <fieldset className="mt-4">
          <legend className="font-semibold">{t(lang, 'recordings.pulse')}</legend>
          <div className="mt-1 flex max-h-32 flex-wrap gap-2 overflow-y-auto">
            {writeEvents.map((e) => (
              <label key={e.seq} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={pulseSeqs.includes(e.seq)}
                  data-testid="wizard-pulse"
                  onChange={(ev) => {
                    setPulseSeqs((prev) =>
                      ev.target.checked ? [...prev, e.seq] : prev.filter((x) => x !== e.seq),
                    );
                  }}
                />
                #{e.seq} {typeof e['name'] === 'string' ? e['name'] : ''}={typeof e['value'] === 'boolean' || typeof e['value'] === 'number' ? String(e['value']) : ''}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {result !== null && result.blocked.length > 0 && (
        <div className="mt-4" data-testid="wizard-blocked">
          <h4 className="font-semibold">{t(lang, 'recordings.blocked')}</h4>
          <ul className="mt-1 space-y-2 text-sm">
            {result.blocked.map((b, i) => (
              <li key={`${b.code}-${String(i)}`}>
                <span className="font-mono">{b.code}</span> {b.message}
                {b.seq !== undefined && (
                  <label className="ml-2 inline-flex items-center gap-1">
                    {t(lang, 'recordings.faultClearMap')}
                    <input
                      className="rounded border border-line bg-surface px-2 py-0.5 font-mono"
                      value={faultMap[String(b.seq)] ?? ''}
                      data-testid="wizard-fault-map"
                      onChange={(e) => {
                        setFaultMap((prev) => ({ ...prev, [String(b.seq)]: e.target.value }));
                      }}
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result !== null && result.warnings.length > 0 && (
        <div className="mt-4">
          <h4 className="font-semibold">{t(lang, 'recordings.warnings')}</h4>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {result.warnings.map((w, i) => (
              <li key={`${w.code}-${String(i)}`}>
                <span className="font-mono">{w.code}</span> {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result !== null && result.setupSuggestions.length > 0 && (
        <div className="mt-4">
          <h4 className="font-semibold">{t(lang, 'recordings.setupSuggestions')}</h4>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {result.setupSuggestions.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
          disabled={!canControl || busy !== ''}
          data-testid="wizard-preview"
          onClick={() => { void runPreview(false); }}
        >
          {busy === 'preview' ? t(lang, 'recordings.previewing') : t(lang, 'recordings.preview')}
        </button>
        {result !== null && (
          <span className="font-semibold" data-testid="wizard-preview-result">
            {result.passed ? t(lang, 'recordings.previewPassed') : t(lang, 'recordings.previewFailed')}
          </span>
        )}
      </div>

      {result !== null && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="font-semibold">{t(lang, 'recordings.yaml')}</h4>
            <pre tabIndex={0} className="mt-1 max-h-96 overflow-auto rounded bg-surface p-2 font-mono text-xs" data-testid="wizard-yaml">
              {result.yaml}
            </pre>
          </div>
          <div>
            <h4 className="font-semibold">{t(lang, 'recordings.yamlDiff')}</h4>
            <pre tabIndex={0} className="mt-1 max-h-96 overflow-auto rounded bg-surface p-2 font-mono text-xs" data-testid="wizard-yaml-diff">
              {yamlDiff(prevYaml, result.yaml)}
            </pre>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={requirePreview}
            onChange={(e) => { setRequirePreview(e.target.checked); }}
            data-testid="wizard-require-preview"
          />
          {t(lang, 'recordings.requirePreview')}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'recordings.etag')}
          <input
            className="rounded border border-line bg-surface px-2 py-1 font-mono"
            value={etag}
            onChange={(e) => { setEtag(e.target.value); }}
            data-testid="wizard-etag"
          />
        </label>
        <button
          type="button"
          className="rounded bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
          disabled={!canSave || busy !== '' || (requirePreview && result?.passed !== true)}
          data-testid="wizard-save"
          onClick={() => { void save(); }}
        >
          {busy === 'save' ? t(lang, 'recordings.saving') : t(lang, 'recordings.saveTest')}
        </button>
        {saved !== '' && (
          <span className="text-sm font-semibold" data-testid="wizard-saved">
            {t(lang, 'recordings.savedTo')}: {saved}
          </span>
        )}
        {savedRef !== null && (
          <button
            type="button"
            data-testid="wizard-open-builder"
            className="min-h-11 rounded border border-line px-3"
            onClick={() => {
              const match = /^\/p\/([^/]+)\//.exec(window.location.pathname);
              if (match?.[1] !== undefined) {
                window.location.assign(
                  `/p/${match[1]}/verify/builder/${encodeURIComponent(savedRef.testId)}?path=${encodeURIComponent(savedRef.path)}`,
                );
              }
            }}
          >
            {t(lang, 'verify.builder.openInBuilder')}
          </button>
        )}
      </div>
    </div>
  );
}
