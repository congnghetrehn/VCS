// Màn `/p/:p/verify/sequences` — @vcs/web (M6 §9.4, P6.3.2, V8):
// danh sách sequence, sơ đồ materialPath badge thứ tự start/stop, form
// cấu trúc sửa định nghĩa (bước/permissive/N/A thêm-xóa-sắp xếp), ma
// trận preview GS-01…07 generated/UNBOUND/N/A + YAML. Engineer sửa/xóa
// (etag 409/validate 422 hiện nguyên SEQ-*), witness xem + preview.

import { useCallback, useEffect, useState } from 'react';
import { GS_CASES, sequenceSchema, type GsCase, type SequenceDef } from '@vcs/schemas';
import {
  deleteSequence,
  fetchSequence,
  fetchSequences,
  previewSequence,
  saveSequence,
  type SequenceListResponse,
  type SequencePreviewResponse,
} from '../api/verify-sequences.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';
import { Button } from '../ui/Button.js';
import { useDirtyGuard } from '../router/router-react.js';
import { confirmDiscardLeave } from '../router/dirty-guard.js';

type Step = SequenceDef['start'][number];

function csv(values: readonly string[] | undefined): string {
  return (values ?? []).join(', ');
}
function parseCsv(text: string): string[] {
  return text.split(',').map((s) => s.trim()).filter((s) => s !== '');
}

export default function VerifySequencesView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [data, setData] = useState<SequenceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SequenceDef | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [preview, setPreview] = useState<SequencePreviewResponse | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | 'delete' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [newId, setNewId] = useState('');
  // Snapshot bản sequence đã nạp/lưu — dirty guard (OQ-712).
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const seqDirty =
    draft !== null && savedSnapshot !== null && JSON.stringify(draft) !== savedSnapshot;
  useDirtyGuard('verify-sequences', seqDirty);

  const select = useCallback(async (id: string, keepNote = false) => {
    setSelectedId(id);
    setPreview(null);
    setActionError(null);
    if (!keepNote) setSavedNote(null);
    try {
      const detail = await fetchSequence(id);
      setDraft(structuredClone(detail.sequence));
      setSavedSnapshot(JSON.stringify(detail.sequence));
      setEtag(detail.etag);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const reload = useCallback(async (keepId?: string) => {
    try {
      const fresh = await fetchSequences();
      setData(fresh);
      setError(null);
      const first = keepId ?? fresh.sequences[0]?.id;
      if (first !== undefined) await select(first, keepId !== undefined);
      else {
        setSelectedId(null);
        setDraft(null);
        setEtag(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [select]);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  function patch(fn: (d: SequenceDef) => void): void {
    setDraft((prev) => {
      if (prev === null) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  }

  async function runPreview(): Promise<void> {
    if (selectedId === null) return;
    setBusy('preview');
    setActionError(null);
    try {
      setPreview(await previewSequence(selectedId));
    } catch (err) {
      setPreview(null);
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function runSave(): Promise<void> {
    if (draft === null) return;
    setBusy('save');
    setActionError(null);
    setSavedNote(null);
    const parsed = sequenceSchema.safeParse(draft);
    if (!parsed.success) {
      setActionError(
        `SEQ-E001: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
      setBusy(null);
      return;
    }
    try {
      const result = await saveSequence(parsed.data.id, parsed.data, etag);
      setEtag(result.etag);
      setSavedNote(`${t(lang, 'verify.sequences.saved')} ${result.path}`);
      await reload(result.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function runDelete(): Promise<void> {
    if (selectedId === null || etag === null) return;
    setBusy('delete');
    setActionError(null);
    try {
      await deleteSequence(selectedId, etag);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function createCopy(): void {
    if (draft === null || newId.trim() === '') return;
    const copy = structuredClone(draft);
    copy.id = newId.trim();
    setDraft(copy);
    setSelectedId(copy.id);
    setEtag(null);
    setPreview(null);
    setSavedNote(null);
  }

  const inputCls = inputClassName;

  function stepRows(kind: 'start' | 'stop') {
    if (draft === null) return null;
    const steps = draft[kind];
    const move = (i: number, delta: number) => { patch((d) => {
        const arr = d[kind];
        const j = i + delta;
        if (j < 0 || j >= arr.length) return;
        const [item] = arr.splice(i, 1);
        if (item !== undefined) arr.splice(j, 0, item);
      }); };
    return (
      <fieldset className="mt-4">
        <legend className="font-semibold">
          {t(lang, kind === 'start' ? 'verify.sequences.startSteps' : 'verify.sequences.stopSteps')}
        </legend>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th>{t(lang, 'verify.sequences.colEq')}</th>
                <th>{t(lang, 'verify.sequences.colWaitFor')}</th>
                <th>{t(lang, 'verify.sequences.colTimeout')}</th>
                <th>{t(lang, 'verify.sequences.colDelay')}</th>
                <th>{t(lang, 'verify.sequences.colOnTimeout')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {steps.map((step, i) => (
                <tr key={`${kind}-${String(i)}`}>
                  <td>
                    <input
                      aria-label={`${kind} eq ${String(i + 1)}`}
                      data-testid={`seq-${kind}-eq-${String(i)}`}
                      className={inputCls}
                      disabled={!canEdit}
                      value={step.eq}
                      onChange={(e) => { patch((d) => { (d[kind][i] as Step).eq = e.target.value; }); }}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${kind} waitFor ${String(i + 1)}`}
                      className={`${inputCls} w-56`}
                      disabled={!canEdit}
                      value={step.waitFor ?? ''}
                      onChange={(e) => { patch((d) => {
                          const s = d[kind][i] as Step;
                          if (e.target.value === '') delete s.waitFor;
                          else s.waitFor = e.target.value;
                        }); }
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${kind} timeout ${String(i + 1)}`}
                      className={`${inputCls} w-24`}
                      disabled={!canEdit}
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={step.timeout / 1000}
                      onChange={(e) => { patch((d) => { (d[kind][i] as Step).timeout = Number(e.target.value) * 1000; }); }
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${kind} delay ${String(i + 1)}`}
                      className={`${inputCls} w-24`}
                      disabled={!canEdit}
                      type="number"
                      min="0"
                      step="0.5"
                      value={step.delay / 1000}
                      onChange={(e) => { patch((d) => { (d[kind][i] as Step).delay = Number(e.target.value) * 1000; }); }
                      }
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`${kind} onTimeout ${String(i + 1)}`}
                      className={inputCls}
                      disabled={!canEdit}
                      value={step.onTimeout}
                      onChange={(e) => { patch((d) => {
                          (d[kind][i] as Step).onTimeout = e.target.value as Step['onTimeout'];
                        }); }
                      }
                    >
                      <option value="abort">abort</option>
                      <option value="continue">continue</option>
                    </select>
                  </td>
                  <td className="whitespace-nowrap">
                    <Button  disabled={!canEdit} onClick={() => { move(i, -1); }}>
                      {t(lang, 'verify.sequences.moveUp')}
                    </Button>{' '}
                    <Button  disabled={!canEdit} onClick={() => { move(i, 1); }}>
                      {t(lang, 'verify.sequences.moveDown')}
                    </Button>{' '}
                    <Button
                      
                      disabled={!canEdit}
                      onClick={() => { patch((d) => { d[kind].splice(i, 1); }); }}
                    >
                      {t(lang, 'verify.sequences.removeStep')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          className="mt-2"
          disabled={!canEdit}
          onClick={() => { patch((d) => {
              d[kind].push({
                eq: d.group[0] ?? '',
                command: kind,
                timeout: 15000,
                delay: 0,
                onTimeout: 'abort',
              });
            }); }
          }
        >
          {t(lang, 'verify.sequences.addStep')}
        </Button>
      </fieldset>
    );
  }

  const startIndex = new Map((draft?.start ?? []).map((s, i) => [s.eq, i + 1]));
  const stopIndex = new Map((draft?.stop ?? []).map((s, i) => [s.eq, i + 1]));

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="verify-sequences-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'verify.sequences.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      <p className="mt-1 text-sm">{t(lang, 'verify.sequences.subtitle')}</p>
      {!canEdit && <p className="mt-1 text-sm">{t(lang, 'verify.sequences.readOnly')}</p>}

      {data === null && error === null && (
        <p role="status" className="mt-4">{t(lang, 'verify.sequences.loading')}</p>
      )}
      {error !== null && (
        <Alert level="error" lang={lang}>
          <p>{t(lang, 'verify.sequences.error')}: {error}</p>
          <Button  onClick={() => void reload()}>
            {t(lang, 'verify.sequences.retry')}
          </Button>
        </Alert>
      )}
      {data !== null && data.sequences.length === 0 && (
        <p role="status" className="mt-4">{t(lang, 'verify.sequences.empty')}</p>
      )}

      {data !== null && data.sequences.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">{t(lang, 'verify.sequences.list')}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.sequences.map((seq) => (
              <li key={seq.id}>
                <Button
                  variant={seq.id === selectedId ? 'secondary' : 'ghost'}
                  data-testid={`seq-item-${seq.id}`}
                  aria-pressed={seq.id === selectedId}
                  onClick={() => {
                    void (async () => {
                      // Chuyển sequence khi đang sửa chưa lưu: hỏi
                      // như rời màn (OQ-712), không mất im lặng.
                      if (seqDirty && seq.id !== selectedId && !(await confirmDiscardLeave())) {
                        return;
                      }
                      await select(seq.id);
                    })();
                  }}
                >
                  {seq.id} — {seq.bound
                    ? t(lang, 'verify.sequences.bound')
                    : t(lang, 'verify.sequences.unboundBindings')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {draft !== null && (
        <>
          <h2 className="mt-6 font-semibold">{t(lang, 'verify.sequences.diagram')}</h2>
          <div data-testid="seq-diagram" className="mt-2 flex flex-wrap items-center gap-2">
            {(draft.materialPath ?? []).length === 0 && (
              <span className="text-sm">{t(lang, 'verify.sequences.noMaterialPath')}</span>
            )}
            {(draft.materialPath ?? []).map((eq, i) => (
              <span key={eq} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true">→</span>}
                <span
                  data-testid={`seq-node-${eq}`}
                  className="rounded border border-line px-3 py-2 text-sm"
                >
                  <strong>{eq}</strong>{' '}
                  {startIndex.has(eq) && (
                    <span data-testid={`seq-badge-start-${eq}`}>
                      {t(lang, 'verify.sequences.startBadge')} {startIndex.get(eq)}
                    </span>
                  )}{' '}
                  {stopIndex.has(eq) && (
                    <span data-testid={`seq-badge-stop-${eq}`}>
                      {t(lang, 'verify.sequences.stopBadge')} {stopIndex.get(eq)}
                    </span>
                  )}
                </span>
              </span>
            ))}
          </div>

          <form
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              void runSave();
            }}
          >
            <h2 className="font-semibold">
              {t(lang, 'verify.sequences.form')} — {draft.id}
            </h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'verify.sequences.fieldTitle')}
                <input
                  data-testid="seq-title"
                  className={inputCls}
                  disabled={!canEdit}
                  value={draft.title ?? ''}
                  onChange={(e) => { patch((d) => { d.title = e.target.value; }); }}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'verify.sequences.fieldDescription')}
                <input
                  className={inputCls}
                  disabled={!canEdit}
                  value={draft.description ?? ''}
                  onChange={(e) => { patch((d) => { d.description = e.target.value; }); }}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'verify.sequences.fieldGroup')}
                <input
                  data-testid="seq-group"
                  className={inputCls}
                  disabled={!canEdit}
                  value={csv(draft.group)}
                  onChange={(e) => { patch((d) => { d.group = parseCsv(e.target.value); }); }}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'verify.sequences.fieldMaterialPath')}
                <input
                  data-testid="seq-material-path"
                  className={inputCls}
                  disabled={!canEdit}
                  value={csv(draft.materialPath)}
                  onChange={(e) => { patch((d) => {
                      const path = parseCsv(e.target.value);
                      if (path.length === 0) delete d.materialPath;
                      else d.materialPath = path;
                    }); }
                  }
                />
              </label>
            </div>

            {stepRows('start')}
            {stepRows('stop')}

            <fieldset className="mt-4">
              <legend className="font-semibold">{t(lang, 'verify.sequences.trip')}</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.sequences.propagation')}
                  <select
                    className={inputCls}
                    disabled={!canEdit}
                    value={draft.trip.propagation}
                    onChange={(e) => { patch((d) => {
                        d.trip.propagation = e.target.value as SequenceDef['trip']['propagation'];
                        if (d.trip.propagation !== 'explicit') delete d.trip.explicit;
                        else d.trip.explicit = d.group.slice(0, 1);
                      }); }
                    }
                  >
                    <option value="upstream">upstream</option>
                    <option value="explicit">explicit</option>
                    <option value="none">none</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.sequences.downstream')}
                  <select
                    className={inputCls}
                    disabled={!canEdit}
                    value={draft.trip.downstream}
                    onChange={(e) => { patch((d) => {
                        d.trip.downstream = e.target.value as SequenceDef['trip']['downstream'];
                      }); }
                    }
                  >
                    <option value="runOut">runOut</option>
                    <option value="stop">stop</option>
                  </select>
                </label>
                {draft.trip.propagation === 'explicit' && (
                  <label className="flex flex-col gap-1 text-sm">
                    {t(lang, 'verify.sequences.explicit')}
                    <input
                      className={inputCls}
                      disabled={!canEdit}
                      value={csv(draft.trip.explicit)}
                      onChange={(e) => { patch((d) => { d.trip.explicit = parseCsv(e.target.value); }); }}
                    />
                  </label>
                )}
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.sequences.abortPolicy')}
                  <select
                    className={inputCls}
                    disabled={!canEdit}
                    value={draft.abortPolicy}
                    onChange={(e) => { patch((d) => {
                        d.abortPolicy = e.target.value as SequenceDef['abortPolicy'];
                      }); }
                    }
                  >
                    <option value="stopStarted">stopStarted</option>
                    <option value="leave">leave</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={draft.restart.requiresReset}
                    onChange={(e) => { patch((d) => {
                        d.restart.requiresReset = e.target.checked;
                        d.restart.resetScope = e.target.checked ? 'group' : 'none';
                      }); }
                    }
                  />
                  {t(lang, 'verify.sequences.requiresReset')}
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {t(lang, 'verify.sequences.resetScope')}
                  <select
                    className={inputCls}
                    disabled={!canEdit || !draft.restart.requiresReset}
                    value={draft.restart.resetScope}
                    onChange={(e) => { patch((d) => {
                        d.restart.resetScope = e.target.value as SequenceDef['restart']['resetScope'];
                      }); }
                    }
                  >
                    <option value="group">group</option>
                    <option value="equipment">equipment</option>
                    <option value="none">none</option>
                  </select>
                </label>
              </div>
            </fieldset>

            <fieldset className="mt-4">
              <legend className="font-semibold">{t(lang, 'verify.sequences.permissives')}</legend>
              {draft.permissives.map((p, i) => (
                <div key={String(i)} className="mt-2 flex flex-wrap gap-2">
                  <input
                    aria-label={`${t(lang, 'verify.sequences.permissiveId')} ${String(i + 1)}`}
                    className={inputCls}
                    disabled={!canEdit}
                    value={p.id}
                    onChange={(e) => { patch((d) => { (d.permissives[i] as { id: string }).id = e.target.value; }); }}
                  />
                  <input
                    aria-label={`${t(lang, 'verify.sequences.permissiveExpr')} ${String(i + 1)}`}
                    className={`${inputCls} w-72`}
                    disabled={!canEdit}
                    value={p.expr}
                    onChange={(e) => { patch((d) => { (d.permissives[i] as { expr: string }).expr = e.target.value; }); }}
                  />
                  <Button
                    
                    disabled={!canEdit}
                    onClick={() => { patch((d) => { d.permissives.splice(i, 1); }); }}
                  >
                    {t(lang, 'verify.sequences.removeStep')}
                  </Button>
                </div>
              ))}
              <Button
                className="mt-2"
                disabled={!canEdit}
                onClick={() => { patch((d) => { d.permissives.push({ id: 'perm', expr: 'true' }); }); }}
              >
                {t(lang, 'verify.sequences.addPermissive')}
              </Button>
            </fieldset>

            <fieldset className="mt-4">
              <legend className="font-semibold">{t(lang, 'verify.sequences.na')}</legend>
              {Object.entries(draft.na).map(([gsCase, reason]) => (
                <div key={gsCase} className="mt-2 flex flex-wrap gap-2">
                  <span className="px-2 py-2 text-sm font-semibold">{gsCase}</span>
                  <input
                    aria-label={`${t(lang, 'verify.sequences.naReason')} ${gsCase}`}
                    className={`${inputCls} w-72`}
                    disabled={!canEdit}
                    value={reason}
                    onChange={(e) => { patch((d) => { d.na[gsCase as GsCase] = e.target.value; }); }
                    }
                  />
                  <Button
                    
                    disabled={!canEdit}
                    onClick={() => { patch((d) => {
                      const rest = { ...d.na };
                      Reflect.deleteProperty(rest, gsCase);
                      d.na = rest;
                    }); }}
                  >
                    {t(lang, 'verify.sequences.removeStep')}
                  </Button>
                </div>
              ))}
              <Button
                className="mt-2"
                disabled={!canEdit}
                onClick={() => { patch((d) => {
                    const next = GS_CASES.find((c) => d.na[c] === undefined);
                    if (next !== undefined) d.na[next] = '';
                  }); }
                }
              >
                {t(lang, 'verify.sequences.addNa')}
              </Button>
            </fieldset>

            {actionError !== null && (
              <Alert level="error" lang={lang} testId="seq-action-error">
                {actionError}
              </Alert>
            )}
            {savedNote !== null && (
              <p role="status" className="mt-4 text-sm" data-testid="seq-saved">
                {savedNote}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                data-testid="seq-save"
                onClick={() => void runSave()}
                
                disabled={!canEdit || busy !== null}
              >
                {busy === 'save' ? t(lang, 'verify.sequences.saving') : t(lang, 'verify.sequences.save')}
              </Button>
              <Button
                data-testid="seq-delete"
                
                disabled={!canEdit || busy !== null || etag === null}
                onClick={() => void runDelete()}
              >
                {t(lang, 'verify.sequences.delete')}
              </Button>
              <Button
                data-testid="seq-preview"
                
                disabled={busy !== null || etag === null}
                onClick={() => void runPreview()}
              >
                {busy === 'preview'
                  ? t(lang, 'verify.sequences.previewing')
                  : t(lang, 'verify.sequences.preview')}
              </Button>
            </div>
            {canEdit && (
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  aria-label={t(lang, 'verify.sequences.newId')}
                  placeholder={t(lang, 'verify.sequences.newId')}
                  className={inputCls}
                  value={newId}
                  onChange={(e) => { setNewId(e.target.value); }}
                />
                <Button  onClick={createCopy}>
                  {t(lang, 'verify.sequences.create')}
                </Button>
              </div>
            )}
          </form>
        </>
      )}

      {preview !== null && (
        <>
          <h2 className="mt-6 font-semibold">{t(lang, 'verify.sequences.matrix')}</h2>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full text-sm" data-testid="seq-matrix">
              <thead>
                <tr className="text-left">
                  <th>{t(lang, 'verify.sequences.colCase')}</th>
                  <th>{t(lang, 'verify.sequences.colStatus')}</th>
                  <th>{t(lang, 'verify.sequences.colReason')}</th>
                  <th>{t(lang, 'verify.sequences.yaml')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.cases.map((c) => (
                  <tr key={c.case} data-testid={`seq-case-${c.case}`}>
                    <td>{c.case}</td>
                    <td>{c.status}</td>
                    <td>
                      {c.code !== undefined ? `${c.code}: ` : ''}
                      {c.reason ?? c.tests.map((x) => x.id).join(', ')}
                    </td>
                    <td>
                      {c.yaml !== '' && (
                        <details>
                          <summary>{t(lang, 'verify.sequences.yaml')}</summary>
                          <pre className="max-w-xl overflow-x-auto text-xs">{c.yaml}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {data !== null && data.diagnostics.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">{t(lang, 'verify.sequences.diagnostics')}</h2>
          <ul className="mt-2 text-sm" data-testid="seq-diagnostics">
            {data.diagnostics.map((d, i) => (
              <li key={`${d.code}-${String(i)}`}>
                {d.code}: {d.message}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
