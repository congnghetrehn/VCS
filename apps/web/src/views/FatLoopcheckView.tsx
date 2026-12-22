// Màn F5 `/p/:p/fat/loopcheck` — @vcs/web (M6 §9.8/§9.12,
// P6.3.10 Q1–Q3=A): sinh checklist loopcheck/sat, import Excel bổ
// sung tủ/module/kênh/terminal, phiên + bảng loop lọc
// controller/loại/equipment/tủ/trạng thái, panel nhập điểm kiểm
// tablet (mục tiêu chạm ≥44px), tick hàng loạt + xác nhận, witness
// xác nhận. Engineer sinh/import/ghi; witness xác nhận/tạo punch;
// instructor xem; trainee không vào module (server ép lại).
// Không tự force DO/AO — chỉ ghi giá trị quan sát + provenance.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  confirmFatWitness,
  createFatPunch,
  createFatSession,
  fetchFatProcedures,
  fetchFatSession,
  fetchFatSessions,
  fileToBase64,
  loopGenerateCommit,
  loopGeneratePreview,
  loopImportCommit,
  loopImportPreview,
  transitionFatSession,
  writeLoopResult,
  writeLoopResultsBulk,
  type FatProcedureDto,
  type FatSessionDetailDto,
  type FatSessionDto,
  type LoopGeneratePreviewDto,
  type LoopImportPreviewDto,
} from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import {
  currentResult,
  fatBtnCls as btnCls,
  fatInputCls as inputCls,
  snapshotSteps,
  statusMark,
  type SnapshotStep,
} from './fat-shared.js';

function fmt(value: boolean | number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  return String(value);
}

export default function FatLoopcheckView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [procedures, setProcedures] = useState<FatProcedureDto[] | null>(null);
  const [sessions, setSessions] = useState<FatSessionDto[]>([]);
  const [detail, setDetail] = useState<FatSessionDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [genId, setGenId] = useState('LOOP-01');
  const [genTitle, setGenTitle] = useState('Loop check');
  const [genKind, setGenKind] = useState('loopcheck');
  const [genWitness, setGenWitness] = useState(false);
  const [genEvidence, setGenEvidence] = useState(false);
  const [genPreview, setGenPreview] = useState<LoopGeneratePreviewDto | null>(null);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<LoopImportPreviewDto | null>(null);

  const [procedureId, setProcedureId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [baselineId, setBaselineId] = useState('');

  const [filterController, setFilterController] = useState('');
  const [filterKind, setFilterKind] = useState('');
  const [filterEquipment, setFilterEquipment] = useState('');
  const [filterCabinet, setFilterCabinet] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [stepId, setStepId] = useState('');
  const [measured, setMeasured] = useState<Record<string, string>>({});
  const [provenance, setProvenance] = useState('manual-entry');
  const [sourceRef, setSourceRef] = useState('');
  const [reason, setReason] = useState('');
  const [punchTitle, setPunchTitle] = useState('');
  const [punchSeverity, setPunchSeverity] = useState('B');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);

  const loopProcedures = useMemo(
    () => (procedures ?? []).filter((p) => p.kind === 'loopcheck' || p.kind === 'sat'),
    [procedures],
  );
  const loopSessions = useMemo(
    () => sessions.filter((s) => s.kind === 'loopcheck' || s.kind === 'sat'),
    [sessions],
  );
  const steps = useMemo(
    () => (detail === null ? [] : snapshotSteps(detail).filter((s) => s.kind === 'loop')),
    [detail],
  );
  const filtered = useMemo(
    () =>
      steps.filter((s) => {
        const loop = s.loop;
        if (loop === undefined) return false;
        const status = detail === null ? undefined : currentResult(detail, s.id)?.status;
        return (
          (filterController === '' || loop.controller === filterController) &&
          (filterKind === '' || loop.signalKind === filterKind) &&
          (filterEquipment === '' || (loop.equipment ?? '') === filterEquipment) &&
          (filterCabinet === '' || (loop.cabinet ?? '') === filterCabinet) &&
          (filterStatus === '' || (status ?? 'notrun') === filterStatus)
        );
      }),
    [steps, detail, filterController, filterKind, filterEquipment, filterCabinet, filterStatus],
  );
  const selected: SnapshotStep | undefined = steps.find((s) => s.id === stepId) ?? filtered[0];

  const reload = useCallback(async () => {
    try {
      const [procs, sess] = await Promise.all([fetchFatProcedures(), fetchFatSessions()]);
      setProcedures(procs.items);
      setSessions(sess.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const openSession = useCallback(async (id: string) => {
    const fresh = await fetchFatSession(id);
    setDetail(fresh);
    setSessionId(id);
    return fresh;
  }, []);

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const distinct = (values: Array<string | undefined>): string[] =>
    [...new Set(values.filter((v): v is string => v !== undefined && v !== ''))].sort();

  function pointInputs(step: SnapshotStep, useExpected: boolean) {
    return (step.loop?.points ?? []).map((point) => {
      const analog = step.loop?.signalKind === 'AI' || step.loop?.signalKind === 'AO';
      const raw = useExpected ? fmt(point.expectedHmi) : (measured[point.id] ?? '');
      const value = analog ? Number(raw) : raw === 'ON' || raw === 'true';
      return {
        pointId: point.id,
        measured: value,
        ...(point.unit !== undefined ? { unit: point.unit } : {}),
        provenance,
        ...(provenance === 'live-tag'
          ? { sourceRef: step.loop?.tag ?? '', capturedAt: new Date().toISOString() }
          : sourceRef.trim() !== ''
            ? { sourceRef: sourceRef.trim() }
            : {}),
      };
    });
  }

  if (procedures === null && error === null) {
    return <p className="p-4">{t(lang, 'fat.loop.loading')}</p>;
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-semibold">{t(lang, 'fat.loop.title')}</h1>
        <p className="text-sm opacity-80">{t(lang, 'fat.loop.subtitle')}</p>
        {!canEdit && <p className="text-sm">{t(lang, 'fat.loop.engineerOnly')}</p>}
      </header>
      {error !== null && (
        <p role="alert" className="rounded border border-line p-3">
          {error}{' '}
          <button type="button" className={btnCls} onClick={() => void reload()}>
            {t(lang, 'fat.procedures.retry')}
          </button>
        </p>
      )}
      {notice !== null && <p className="rounded border border-line p-3">{notice}</p>}

      <section aria-label={t(lang, 'fat.loop.generate')} className="rounded border border-line p-3">
        <h2 className="font-semibold">{t(lang, 'fat.loop.generate')}</h2>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-sm">
            Id
            <input data-testid="loop-generate-id" className={inputCls} value={genId}
              onChange={(e) => { setGenId(e.target.value); }} disabled={!canEdit} />
          </label>
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.procedures.titleField')}
            <input data-testid="loop-generate-title" className={inputCls} value={genTitle}
              onChange={(e) => { setGenTitle(e.target.value); }} disabled={!canEdit} />
          </label>
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.loop.kind')}
            <select data-testid="loop-generate-kind" className={inputCls} value={genKind}
              onChange={(e) => { setGenKind(e.target.value); }} disabled={!canEdit}>
              <option value="loopcheck">loopcheck</option>
              <option value="sat">sat</option>
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={genWitness} disabled={!canEdit}
              onChange={(e) => { setGenWitness(e.target.checked); }} />
            {t(lang, 'fat.loop.witnessRequired')}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={genEvidence} disabled={!canEdit}
              onChange={(e) => { setGenEvidence(e.target.checked); }} />
            {t(lang, 'fat.loop.evidenceRequired')}
          </label>
          <button type="button" data-testid="loop-generate-preview" className={btnCls}
            disabled={!canEdit || busy}
            onClick={() => void run(async () => {
              const preview = await loopGeneratePreview({
                procedureId: genId, title: genTitle, kind: genKind,
                witnessRequired: genWitness, evidenceRequired: genEvidence,
              });
              setGenPreview(preview);
              setNotice(
                `${String(preview.generated)} ${t(lang, 'fat.loop.generated')}, ` +
                `${String(preview.unbound)} ${t(lang, 'fat.loop.unbound')}, ` +
                `${String(preview.skipped.length)} ${t(lang, 'fat.loop.skipped')}`,
              );
            })}>
            {t(lang, 'fat.loop.preview')}
          </button>
          <button type="button" data-testid="loop-generate-commit" className={btnCls}
            disabled={!canEdit || busy || genPreview === null || genPreview.procedure === null}
            onClick={() => void run(async () => {
              if (genPreview === null) return;
              const existing = loopProcedures.find((p) => p.id === genId);
              const saved = await loopGenerateCommit(genPreview.token, existing?.etag ?? null);
              setProcedureId(saved.id);
              setGenPreview(null);
              await reload();
              setNotice(`${t(lang, 'fat.procedures.saved')}: ${saved.id} v${String(saved.version)}`);
            })}>
            {t(lang, 'fat.loop.commit')}
          </button>
        </div>
        {genPreview !== null && genPreview.diagnostics.length > 0 && (
          <ul className="mt-2 max-h-40 overflow-auto text-sm">
            {genPreview.diagnostics.slice(0, 50).map((d, i) => (
              <li key={`${d.code}-${String(i)}`}>{d.code}: {d.message}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t(lang, 'fat.loop.import')} className="rounded border border-line p-3">
        <h2 className="font-semibold">{t(lang, 'fat.loop.import')}</h2>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.loop.file')}
            <input data-testid="loop-import-file" type="file" accept=".xlsx" className={inputCls}
              disabled={!canEdit}
              onChange={(e) => { setImportFile(e.target.files?.[0] ?? null); }} />
          </label>
          <button type="button" data-testid="loop-import-preview" className={btnCls}
            disabled={!canEdit || busy || importFile === null || procedureId === ''}
            onClick={() => void run(async () => {
              if (importFile === null) return;
              const preview = await loopImportPreview({
                filename: importFile.name,
                contentBase64: await fileToBase64(importFile),
                procedureId,
                mapping: {
                  columns: {
                    tag: 'Tag', cabinet: 'Tủ', module: 'Module', channel: 'Kênh',
                    terminal: 'Terminal', polarity: 'Polarity', equipment: 'Equipment',
                    rawMin: 'RawMin', rawMax: 'RawMax', engMin: 'EngMin', engMax: 'EngMax',
                    unit: 'Unit',
                  },
                },
              });
              setImportPreview(preview);
              setNotice(`${String(preview.updatedTags.length)} tag: ${preview.updatedTags.join(', ')}`);
            })}>
            {t(lang, 'fat.loop.importPreview')}
          </button>
          <button type="button" data-testid="loop-import-commit" className={btnCls}
            disabled={!canEdit || busy || importPreview === null || importPreview.procedure === null}
            onClick={() => void run(async () => {
              if (importPreview === null) return;
              const existing = loopProcedures.find((p) => p.id === procedureId);
              const saved = await loopImportCommit(importPreview.token, existing?.etag ?? null);
              setImportPreview(null);
              await reload();
              setNotice(`${t(lang, 'fat.procedures.saved')}: ${saved.id} v${String(saved.version)}`);
            })}>
            {t(lang, 'fat.loop.importCommit')}
          </button>
        </div>
        {importPreview !== null && importPreview.diagnostics.length > 0 && (
          <ul className="mt-2 max-h-40 overflow-auto text-sm">
            {importPreview.diagnostics.map((d, i) => (
              <li key={`${d.code}-${String(i)}`}>{d.code}: {d.message}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t(lang, 'fat.loop.session')} className="rounded border border-line p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.loop.procedure')}
            <select data-testid="loop-procedure-select" className={inputCls} value={procedureId}
              onChange={(e) => { setProcedureId(e.target.value); }}>
              <option value="">—</option>
              {loopProcedures.map((p) => (
                <option key={p.id} value={p.id}>{p.id} v{p.version} {p.kind}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.loop.baseline')}
            <input data-testid="loop-baseline" className={inputCls} value={baselineId}
              onChange={(e) => { setBaselineId(e.target.value); }} />
          </label>
          <button type="button" data-testid="loop-create-session" className={btnCls}
            disabled={!canEdit || busy || procedureId === ''}
            onClick={() => void run(async () => {
              const created = await createFatSession({
                procedureId,
                ...(baselineId.trim() !== '' ? { baselineId: baselineId.trim() } : {}),
              });
              await reload();
              await openSession(created.id);
            })}>
            {t(lang, 'fat.loop.createSession')}
          </button>
          <label className="flex flex-col text-sm">
            {t(lang, 'fat.loop.session')}
            <select data-testid="loop-session-select" className={inputCls} value={sessionId}
              onChange={(e) => {
                const id = e.target.value;
                if (id !== '') void run(async () => { await openSession(id); });
              }}>
              <option value="">—</option>
              {loopSessions.map((s) => (
                <option key={s.id} value={s.id}>{s.procedureId} · {s.state} · {s.id}</option>
              ))}
            </select>
          </label>
          {detail !== null && detail.state === 'draft' && (
            <button type="button" data-testid="loop-ready" className={btnCls}
              disabled={!canEdit || busy}
              onClick={() => void run(async () => {
                setDetail(await transitionFatSession(detail.id, 'ready', {
                  ...(baselineId.trim() !== '' ? { baselineId: baselineId.trim() } : {}),
                }));
                await reload();
              })}>
              {t(lang, 'fat.loop.ready')}
            </button>
          )}
          {detail !== null && detail.state === 'ready' && (
            <button type="button" data-testid="loop-running" className={btnCls}
              disabled={!canEdit || busy}
              onClick={() => void run(async () => {
                setDetail(await transitionFatSession(detail.id, 'running'));
                await reload();
              })}>
              {t(lang, 'fat.loop.running')}
            </button>
          )}
          <button type="button" className={btnCls}
            onClick={() => {
              if (projectId !== null) navigate(`/p/${projectId}/reports`);
            }}>
            {t(lang, 'fat.loop.report')}
          </button>
        </div>
        {detail !== null && (
          <p className="mt-2 text-sm">
            {detail.id} · {detail.kind} · {detail.state} ·{' '}
            {detail.progress.done}/{detail.progress.total} · pass {detail.progress.pass} ·
            fail {detail.progress.fail}
            {detail.invalidated ? ' · INVALIDATED' : ''}
          </p>
        )}
        {loopProcedures.length === 0 && <p className="mt-2 text-sm">{t(lang, 'fat.loop.empty')}</p>}
      </section>

      {detail === null ? (
        <p className="text-sm">{t(lang, 'fat.loop.noSession')}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <section aria-label={t(lang, 'fat.loop.tag')} className="rounded border border-line p-3">
            <div className="flex flex-wrap gap-2">
              {([
                ['loop-filter-controller', 'fat.loop.filterController', filterController, setFilterController,
                  distinct(steps.map((s) => s.loop?.controller))],
                ['loop-filter-kind', 'fat.loop.filterKind', filterKind, setFilterKind,
                  distinct(steps.map((s) => s.loop?.signalKind))],
                ['loop-filter-equipment', 'fat.loop.filterEquipment', filterEquipment, setFilterEquipment,
                  distinct(steps.map((s) => s.loop?.equipment))],
                ['loop-filter-cabinet', 'fat.loop.filterCabinet', filterCabinet, setFilterCabinet,
                  distinct(steps.map((s) => s.loop?.cabinet))],
                ['loop-filter-status', 'fat.loop.filterStatus', filterStatus, setFilterStatus,
                  ['notrun', 'pass', 'fail', 'na', 'deferred']],
              ] as const).map(([testId, labelKey, value, setter, options]) => (
                <label key={testId} className="flex flex-col text-sm">
                  {t(lang, labelKey)}
                  <select data-testid={testId} className={inputCls} value={value}
                    onChange={(e) => { setter(e.target.value); }}>
                    <option value="">{t(lang, 'fat.loop.all')}</option>
                    {options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="mt-2 max-h-[32rem] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="p-2">{t(lang, 'fat.loop.tick')}</th>
                    <th className="p-2">{t(lang, 'fat.loop.tag')}</th>
                    <th className="p-2">{t(lang, 'fat.loop.address')}</th>
                    <th className="p-2">{t(lang, 'fat.loop.location')}</th>
                    <th className="p-2">{t(lang, 'fat.loop.expected')}</th>
                    <th className="p-2">{t(lang, 'fat.loop.filterStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((step) => {
                    const loop = step.loop;
                    const status = currentResult(detail, step.id)?.status;
                    return (
                      <tr key={step.id} data-testid={`loop-row-${step.id}`}
                        className={selected?.id === step.id ? 'bg-surface' : ''}>
                        <td className="p-2">
                          <input type="checkbox" data-testid={`loop-tick-${step.id}`}
                            aria-label={`${t(lang, 'fat.loop.tick')} ${loop?.tag ?? step.id}`}
                            className="h-6 w-6" disabled={!canEdit}
                            checked={ticked.has(step.id)}
                            onChange={(e) => {
                              setTicked((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(step.id);
                                else next.delete(step.id);
                                return next;
                              });
                            }} />
                        </td>
                        <td className="p-2">
                          <button type="button" className="min-h-11 text-left underline"
                            onClick={() => { setStepId(step.id); setMeasured({}); }}>
                            {loop?.tag} ({loop?.signalKind})
                            {loop?.unbound === true ? ` ${t(lang, 'fat.loop.unbound')}` : ''}
                          </button>
                          {(loop?.warnings.length ?? 0) > 0 && (
                            <span className="block text-xs">{loop?.warnings.join(' ')}</span>
                          )}
                        </td>
                        <td className="p-2">{loop?.controller} {loop?.address}</td>
                        <td className="p-2">
                          {[loop?.cabinet, loop?.module, loop?.channel, loop?.terminal]
                            .map((v) => v ?? '—').join('/')}
                        </td>
                        <td className="p-2">
                          {(loop?.points ?? []).map((p) =>
                            `${p.label}:${fmt(p.expectedHmi)}${p.unit ?? ''}`).join(' ')}
                        </td>
                        <td className="p-2">{statusMark(status)} {status ?? 'notrun'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 rounded border border-line p-3">
              <h3 className="font-semibold">{t(lang, 'fat.loop.bulk')} ({ticked.size})</h3>
              <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" data-testid="loop-bulk-confirm" className="h-6 w-6"
                  checked={bulkConfirm} disabled={!canEdit}
                  onChange={(e) => { setBulkConfirm(e.target.checked); }} />
                {t(lang, 'fat.loop.bulkConfirm')}
              </label>
              <button type="button" data-testid="loop-bulk-submit" className={btnCls}
                disabled={!canEdit || busy || !bulkConfirm || ticked.size === 0}
                onClick={() => void run(async () => {
                  const entries = steps
                    .filter((s) => ticked.has(s.id))
                    .map((s) => ({
                      stepId: s.id,
                      result: { points: pointInputs(s, true) },
                    }));
                  await writeLoopResultsBulk(detail.id, { confirm: true, entries });
                  setTicked(new Set());
                  setBulkConfirm(false);
                  await openSession(detail.id);
                  await reload();
                })}>
                {t(lang, 'fat.loop.bulkSubmit')}
              </button>
            </div>
          </section>

          <section aria-label={t(lang, 'fat.loop.measured')} className="rounded border border-line p-3">
            {selected?.loop === undefined ? (
              <p className="text-sm">{t(lang, 'fat.loop.noSession')}</p>
            ) : (
              <>
                <h2 className="font-semibold">
                  {selected.loop.tag} · {selected.loop.signalKind} · {selected.loop.address}
                </h2>
                <p className="text-sm">{selected.instruction}</p>
                {selected.loop.tolerancePctSpan !== undefined && (
                  <p className="text-sm">
                    {t(lang, 'fat.loop.tolerance')}: {selected.loop.tolerancePctSpan}
                  </p>
                )}
                {selected.loop.warnings.length > 0 && (
                  <p className="text-sm">
                    {t(lang, 'fat.loop.warnings')}: {selected.loop.warnings.join(' ')}
                  </p>
                )}
                <div className="mt-2 flex flex-col gap-2">
                  {selected.loop.points.map((point) => (
                    <label key={point.id} className="flex flex-col text-sm">
                      {point.label} · {t(lang, 'fat.loop.expected')}: {fmt(point.expectedHmi)}
                      {point.unit ?? ''}
                      {point.expectedRaw !== undefined && point.expectedRaw !== null
                        ? ` (raw ${fmt(point.expectedRaw)})` : ''}
                      {selected.loop?.signalKind === 'DI' || selected.loop?.signalKind === 'DO' ? (
                        <select data-testid={`loop-measured-${point.id}`} className={inputCls}
                          disabled={!canEdit}
                          value={measured[point.id] ?? ''}
                          onChange={(e) => { setMeasured((m) => ({ ...m, [point.id]: e.target.value })); }}>
                          <option value="">—</option>
                          <option value="OFF">OFF</option>
                          <option value="ON">ON</option>
                        </select>
                      ) : (
                        <input data-testid={`loop-measured-${point.id}`} className={inputCls}
                          inputMode="decimal" disabled={!canEdit}
                          value={measured[point.id] ?? ''}
                          onChange={(e) => { setMeasured((m) => ({ ...m, [point.id]: e.target.value })); }} />
                      )}
                    </label>
                  ))}
                  <label className="flex flex-col text-sm">
                    {t(lang, 'fat.loop.provenance')}
                    <select data-testid="loop-provenance" className={inputCls} value={provenance}
                      disabled={!canEdit} onChange={(e) => { setProvenance(e.target.value); }}>
                      <option value="manual-entry">manual-entry</option>
                      <option value="live-tag">live-tag</option>
                      <option value="imported">imported</option>
                    </select>
                  </label>
                  <label className="flex flex-col text-sm">
                    {t(lang, 'fat.loop.sourceRef')}
                    <input data-testid="loop-source-ref" className={inputCls} value={sourceRef}
                      disabled={!canEdit} onChange={(e) => { setSourceRef(e.target.value); }} />
                  </label>
                  <label className="flex flex-col text-sm">
                    {t(lang, 'fat.loop.punchTitle')}
                    <input data-testid="loop-punch-title" className={inputCls} value={punchTitle}
                      disabled={!canEdit} onChange={(e) => { setPunchTitle(e.target.value); }} />
                  </label>
                  <label className="flex flex-col text-sm">
                    Severity
                    <select data-testid="loop-punch-severity" className={inputCls}
                      value={punchSeverity} disabled={!canEdit}
                      onChange={(e) => { setPunchSeverity(e.target.value); }}>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </label>
                  <button type="button" data-testid="loop-submit" className={btnCls}
                    disabled={!canEdit || busy}
                    onClick={() => void run(async () => {
                      const result = await writeLoopResult(detail.id, selected.id, {
                        points: pointInputs(selected, false),
                        ...(punchTitle.trim() !== ''
                          ? { punch: { title: punchTitle.trim(), severity: punchSeverity } }
                          : {}),
                      });
                      setNotice(`${selected.loop?.tag ?? selected.id}: ${result.status}`);
                      await openSession(detail.id);
                      await reload();
                    })}>
                    {t(lang, 'fat.loop.submit')}
                  </button>
                  <label className="flex flex-col text-sm">
                    {t(lang, 'fat.loop.reason')}
                    <input data-testid="loop-reason" className={inputCls} value={reason}
                      disabled={!canEdit} onChange={(e) => { setReason(e.target.value); }} />
                  </label>
                  <button type="button" data-testid="loop-na" className={btnCls}
                    disabled={!canEdit || busy}
                    onClick={() => void run(async () => {
                      await writeLoopResult(detail.id, selected.id, {
                        status: 'na', reason,
                      });
                      await openSession(detail.id);
                      await reload();
                    })}>
                    {t(lang, 'fat.loop.na')}
                  </button>
                  {role === 'witness' && selected.witnessRequired && (
                    <button type="button" data-testid="loop-witness-confirm" className={btnCls}
                      disabled={busy}
                      onClick={() => void run(async () => {
                        await confirmFatWitness(detail.id, { stepId: selected.id });
                        await openSession(detail.id);
                      })}>
                      {t(lang, 'fat.loop.witnessConfirm')}
                    </button>
                  )}
                  {(role === 'witness' || canEdit) && (
                    <button type="button" data-testid="loop-create-punch" className={btnCls}
                      disabled={busy || punchTitle.trim() === ''}
                      onClick={() => void run(async () => {
                        await createFatPunch({
                          title: punchTitle.trim(),
                          severity: punchSeverity,
                          source: { sessionId: detail.id, stepId: selected.id },
                        });
                        setNotice(punchTitle.trim());
                      })}>
                      Punch
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
