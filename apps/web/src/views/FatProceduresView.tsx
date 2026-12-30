// Màn F1 `/p/:p/fat/procedures` — @vcs/web (M6 §9.8, P6.3.7 Q1):
// danh sách procedure + builder cây mục/bước (manual/measure/auto/
// note/gate) + validate trực tiếp + import Excel wizard mapping
// staging preview→commit. Engineer sửa; witness/instructor chỉ-đọc.
import { useCallback, useEffect, useState } from 'react';
import {
  deleteFatProcedure,
  fetchFatProcedure,
  fetchFatProcedures,
  fileToBase64,
  importFatCommit,
  importFatPreview,
  saveFatProcedure,
  validateFatProcedure,
  type FatImportPreviewDto,
  type FatProcedureDto,
} from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';
import { useDirtyGuard } from '../router/router-react.js';

interface StepDraft {
  id: string;
  kind: string;
  title: string;
  instruction: string;
  acceptance: string;
  requirement: string;
  test: string;
  set: string;
  quantity: string;
  unit: string;
  min: string;
  max: string;
  rule: string;
  evidenceRequired: boolean;
  witnessRequired: boolean;
  optional: boolean;
}

interface SectionDraft {
  id: string;
  title: string;
  steps: StepDraft[];
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
}

function emptyStep(id: string): StepDraft {
  return {
    id, kind: 'manual', title: '', instruction: '', acceptance: '',
    requirement: '', test: '', set: '', quantity: '', unit: '', min: '',
    max: '', rule: 'punch.openA == 0', evidenceRequired: false,
    witnessRequired: false, optional: false,
  };
}

function stepToDraft(raw: Record<string, unknown>): StepDraft {
  const select = (raw['select'] ?? {}) as Record<string, unknown>;
  return {
    id: str(raw['id'], ''),
    kind: str(raw['kind'], 'manual'),
    title: str(raw['title'], ''),
    instruction: str(raw['instruction'], ''),
    acceptance: str(raw['acceptance'], ''),
    requirement: Array.isArray(raw['requirement']) ? raw['requirement'].map((x) => str(x)).join(', ') : '',
    test: str(raw['test'], ''),
    set: str(select['set'], ''),
    quantity: str(raw['quantity'], ''),
    unit: str(raw['unit'], ''),
    min: str(raw['min']),
    max: str(raw['max']),
    rule: str(raw['rule'], 'punch.openA == 0'),
    evidenceRequired: raw['evidenceRequired'] === true,
    witnessRequired: raw['witnessRequired'] === true,
    optional: raw['optional'] === true,
  };
}

function draftToStep(d: StepDraft): Record<string, unknown> {
  const base: Record<string, unknown> = { id: d.id, kind: d.kind, title: d.title };
  if (d.instruction.trim() !== '') base['instruction'] = d.instruction;
  if (d.acceptance.trim() !== '') base['acceptance'] = d.acceptance;
  const req = d.requirement.split(',').map((x) => x.trim()).filter(Boolean);
  if (req.length > 0) base['requirement'] = req;
  if (d.evidenceRequired) base['evidenceRequired'] = true;
  if (d.witnessRequired) base['witnessRequired'] = true;
  if (d.optional) base['optional'] = true;
  if (d.kind === 'measure') {
    base['quantity'] = d.quantity;
    base['unit'] = d.unit;
    if (d.min.trim() !== '') base['min'] = Number(d.min);
    if (d.max.trim() !== '') base['max'] = Number(d.max);
  }
  if (d.kind === 'auto') {
    if (d.test.trim() !== '') base['test'] = d.test.trim();
    else if (d.set.trim() !== '') base['select'] = { set: d.set.trim() };
  }
  if (d.kind === 'gate') base['rule'] = d.rule;
  return base;
}

const inputCls = inputClassName;

export default function FatProceduresView({ lang, projectId, params, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const [items, setItems] = useState<FatProcedureDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [procId, setProcId] = useState('');
  const [kind, setKind] = useState('fat');
  const [version, setVersion] = useState('1');
  const [title, setTitle] = useState('');
  const [etag, setEtag] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionDraft[]>([
    { id: '1', title: '', steps: [emptyStep('1.1')] },
  ]);
  const [diagnostics, setDiagnostics] = useState<Array<{ code: string; message: string }>>([]);
  // Snapshot form đã nạp/lưu — dirty guard (OQ-712) so form hiện tại
  // với snapshot này; khởi tạo là form trống ban đầu.
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify({
      procId: '',
      kind: 'fat',
      version: '1',
      title: '',
      sections: [{ id: '1', title: '', steps: [emptyStep('1.1')] }],
    }),
  );
  useDirtyGuard(
    'fat-procedures',
    JSON.stringify({ procId, kind, version, title, sections }) !== savedSnapshot,
  );
  // Import wizard
  const [importId, setImportId] = useState('');
  const [importTitle, setImportTitle] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({
    stepId: '', title: '', section: '', instruction: '', acceptance: '', requirement: '',
  });
  const [preview, setPreview] = useState<FatImportPreviewDto | null>(null);

  const reload = useCallback(async () => {
    try {
      const page = await fetchFatProcedures();
      setItems(page.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const openProcedure = useCallback(async (id: string) => {
    try {
      const detail = await fetchFatProcedure(id);
      const proc = detail.procedure as Record<string, unknown> | null;
      if (proc === null) return;
      setProcId(str(proc['id'], id));
      setKind(str(proc['kind'], 'fat'));
      setVersion(str(proc['version'], '1'));
      setTitle(str(proc['title'], ''));
      setEtag(detail.etag);
      const secs = (proc['sections'] as Array<Record<string, unknown>> | undefined) ?? [];
      const loadedSections = secs.map((sec) => ({
        id: str(sec['id'], ''),
        title: str(sec['title'], ''),
        steps: ((sec['steps'] as Array<Record<string, unknown>> | undefined) ?? []).map(stepToDraft),
      }));
      setSections(loadedSections);
      setSavedSnapshot(
        JSON.stringify({
          procId: str(proc['id'], id),
          kind: str(proc['kind'], 'fat'),
          version: str(proc['version'], '1'),
          title: str(proc['title'], ''),
          sections: loadedSections,
        }),
      );
      setDiagnostics(detail.diagnostics);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  useEffect(() => {
    const id = params['id'];
    if (id !== undefined && id !== '') void openProcedure(id);
  }, [params, openProcedure]);

  function buildProcedure(): Record<string, unknown> {
    return {
      kind,
      id: procId.trim(),
      version: Number(version),
      title,
      sections: sections.map((sec) => ({
        id: sec.id,
        title: sec.title,
        steps: sec.steps.map(draftToStep),
      })),
    };
  }

  async function onValidate(): Promise<void> {
    setBusy(true);
    try {
      const result = await validateFatProcedure(buildProcedure());
      setDiagnostics(result.diagnostics);
      setNotice(result.valid ? t(lang, 'fat.procedures.valid') : null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSave(): Promise<void> {
    setBusy(true);
    try {
      const saved = await saveFatProcedure(buildProcedure(), etag);
      setEtag(saved.etag);
      setVersion(String(saved.version));
      setSavedSnapshot(
        JSON.stringify({ procId, kind, version: String(saved.version), title, sections }),
      );
      setDiagnostics(saved.diagnostics);
      setNotice(`${t(lang, 'fat.procedures.saved')} ${saved.id} v${String(saved.version)}`);
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(item: FatProcedureDto): Promise<void> {
    setBusy(true);
    try {
      await deleteFatProcedure(item.id, item.etag);
      setNotice(`${t(lang, 'fat.procedures.delete')} ${item.id}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onImportPreview(): Promise<void> {
    if (importFile === null) return;
    setBusy(true);
    try {
      const columns: Record<string, string> = {
        stepId: mapping['stepId'] as string,
        title: mapping['title'] as string,
      };
      for (const field of ['section', 'instruction', 'acceptance', 'requirement']) {
        if ((mapping[field] ?? '').trim() !== '') columns[field] = mapping[field] as string;
      }
      setPreview(
        await importFatPreview({
          filename: importFile.name,
          contentBase64: await fileToBase64(importFile),
          mapping: { columns },
          procedureId: importId.trim(),
          title: importTitle,
        }),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onImportCommit(): Promise<void> {
    if (preview === null) return;
    setBusy(true);
    try {
      const existing = items?.find((i) => i.id === importId.trim());
      const saved = await importFatCommit(preview.token, existing?.etag ?? null);
      setNotice(`${t(lang, 'fat.procedures.saved')} ${saved.id} v${String(saved.version)}`);
      setPreview(null);
      await reload();
      await openProcedure(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function patchSection(si: number, patch: Partial<SectionDraft>): void {
    setSections((prev) => prev.map((sec, i) => (i === si ? { ...sec, ...patch } : sec)));
  }
  function patchStep(si: number, ti: number, patch: Partial<StepDraft>): void {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === si
          ? { ...sec, steps: sec.steps.map((st, j) => (j === ti ? { ...st, ...patch } : st)) }
          : sec,
      ),
    );
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'fat.procedures.title')}</h1>
        <p className="text-muted">{t(lang, 'fat.procedures.subtitle')}</p>
      </header>
      {notice !== null && (
        <p data-testid="fat-notice" className="rounded border border-line px-3 py-2">{notice}</p>
      )}
      {error !== null && (
        <Alert level="error" lang={lang}>
          <p>{t(lang, 'fat.procedures.error')}: {error}</p>
          <Button variant="ghost"  onClick={() => { void reload(); }}>
            {t(lang, 'fat.procedures.retry')}
          </Button>
        </Alert>
      )}

      {items === null ? (
        <p>{t(lang, 'fat.procedures.loading')}</p>
      ) : items.length === 0 ? (
        <p data-testid="fat-procedures-empty">{t(lang, 'fat.procedures.empty')}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.procedures.id')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.procedures.titleField')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.procedures.version')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.procedures.steps')}</th>
              <th className="border border-line px-2 py-1 text-left">{t(lang, 'fat.procedures.hash')}</th>
              <th className="border border-line px-2 py-1 text-left" />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="border border-line px-2 py-1">
                  <Button variant="ghost"
                    
                    data-testid={`fat-procedure-${item.id}`}
                    onClick={() => {
                      if (projectId !== null) navigate(`/p/${projectId}/fat/procedures/${item.id}`);
                      void openProcedure(item.id);
                    }}
                  >
                    {item.id}
                  </Button>
                </td>
                <td className="border border-line px-2 py-1">{item.title}</td>
                <td className="border border-line px-2 py-1">{item.version}</td>
                <td className="border border-line px-2 py-1">{item.stepCount}</td>
                <td className="border border-line px-2 py-1">{item.hash.slice(0, 12)}…</td>
                <td className="border border-line px-2 py-1">
                  {canEdit && (
                    <Button variant="ghost"  disabled={busy}
                      onClick={() => { void onDelete(item); }}>
                      {t(lang, 'fat.procedures.delete')}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="text-lg font-bold">{t(lang, 'fat.procedures.new')}</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.procedures.id')}
          <input data-testid="fat-proc-id" className={inputCls} value={procId}
            onChange={(e) => { setProcId(e.target.value); setEtag(null); }} disabled={!canEdit} />
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.procedures.kind')}
          <select data-testid="fat-proc-kind" className={inputCls} value={kind}
            onChange={(e) => { setKind(e.target.value); }} disabled={!canEdit}>
            <option value="fat">fat</option>
            <option value="sat">sat</option>
            <option value="loopcheck">loopcheck</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.procedures.version')}
          <input data-testid="fat-proc-version" className={inputCls} type="number" min="1"
            value={version} onChange={(e) => { setVersion(e.target.value); }} disabled={!canEdit} />
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.procedures.titleField')}
          <input data-testid="fat-proc-title" className={inputCls} value={title}
            onChange={(e) => { setTitle(e.target.value); }} disabled={!canEdit} />
        </label>
      </div>

      {sections.map((sec, si) => (
        <fieldset key={si} className="rounded border border-line p-3">
          <legend>{t(lang, 'fat.builder.section')} {sec.id}</legend>
          <div className="flex flex-wrap gap-2">
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.builder.stepId')}
              <input className={inputCls} value={sec.id} disabled={!canEdit}
                onChange={(e) => { patchSection(si, { id: e.target.value }); }} />
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.procedures.titleField')}
              <input data-testid={`fat-section-title-${String(si)}`} className={inputCls} value={sec.title} disabled={!canEdit}
                onChange={(e) => { patchSection(si, { title: e.target.value }); }} />
            </label>
          </div>
          {sec.steps.map((step, ti) => (
            <div key={ti} className="mt-2 flex flex-wrap items-end gap-2 border-t border-line pt-2">
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.stepId')}
                <input data-testid={`fat-step-id-${String(si)}-${String(ti)}`} className={inputCls}
                  value={step.id} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { id: e.target.value }); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.stepKind')}
                <select className={inputCls} value={step.kind} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { kind: e.target.value }); }}>
                  <option value="manual">manual</option>
                  <option value="measure">measure</option>
                  <option value="auto">auto</option>
                  <option value="note">note</option>
                  <option value="gate">gate</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.stepTitle')}
                <input data-testid={`fat-step-title-${String(si)}-${String(ti)}`} className={inputCls}
                  value={step.title} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { title: e.target.value }); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.instruction')}
                <input className={inputCls} value={step.instruction} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { instruction: e.target.value }); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.acceptance')}
                <input className={inputCls} value={step.acceptance} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { acceptance: e.target.value }); }} />
              </label>
              <label className="flex flex-col gap-1">
                {t(lang, 'fat.builder.requirement')}
                <input className={inputCls} value={step.requirement} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { requirement: e.target.value }); }} />
              </label>
              {step.kind === 'auto' && (
                <>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.test')}
                    <input className={inputCls} value={step.test} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { test: e.target.value }); }} />
                  </label>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.set')}
                    <input className={inputCls} value={step.set} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { set: e.target.value }); }} />
                  </label>
                </>
              )}
              {step.kind === 'measure' && (
                <>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.quantity')}
                    <input className={inputCls} value={step.quantity} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { quantity: e.target.value }); }} />
                  </label>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.unit')}
                    <input className={inputCls} value={step.unit} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { unit: e.target.value }); }} />
                  </label>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.min')}
                    <input className={inputCls} type="number" step="any" value={step.min} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { min: e.target.value }); }} />
                  </label>
                  <label className="flex flex-col gap-1">
                    {t(lang, 'fat.builder.max')}
                    <input className={inputCls} type="number" step="any" value={step.max} disabled={!canEdit}
                      onChange={(e) => { patchStep(si, ti, { max: e.target.value }); }} />
                  </label>
                </>
              )}
              {step.kind === 'gate' && (
                <label className="flex flex-col gap-1">
                  {t(lang, 'fat.builder.rule')}
                  <input className={inputCls} value={step.rule} disabled={!canEdit}
                    onChange={(e) => { patchStep(si, ti, { rule: e.target.value }); }} />
                </label>
              )}
              <label className="flex min-h-11 items-center gap-1">
                <input type="checkbox" checked={step.evidenceRequired} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { evidenceRequired: e.target.checked }); }} />
                {t(lang, 'fat.builder.evidence')}
              </label>
              <label className="flex min-h-11 items-center gap-1">
                <input type="checkbox" checked={step.witnessRequired} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { witnessRequired: e.target.checked }); }} />
                {t(lang, 'fat.builder.witness')}
              </label>
              <label className="flex min-h-11 items-center gap-1">
                <input type="checkbox" checked={step.optional} disabled={!canEdit}
                  onChange={(e) => { patchStep(si, ti, { optional: e.target.checked }); }} />
                {t(lang, 'fat.builder.optional')}
              </label>
              {canEdit && (
                <Button 
                  onClick={() => {
                    patchSection(si, { steps: sec.steps.filter((_, j) => j !== ti) });
                  }}>
                  {t(lang, 'fat.builder.remove')}
                </Button>
              )}
            </div>
          ))}
          {canEdit && (
            <Button className="mt-2"
              onClick={() => {
                patchSection(si, {
                  steps: [...sec.steps, emptyStep(`${sec.id}.${String(sec.steps.length + 1)}`)],
                });
              }}>
              {t(lang, 'fat.builder.addStep')}
            </Button>
          )}
        </fieldset>
      ))}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button 
            onClick={() => {
              const n = sections.length + 1;
              setSections([...sections, { id: String(n), title: '', steps: [emptyStep(`${String(n)}.1`)] }]);
            }}>
            {t(lang, 'fat.builder.addSection')}
          </Button>
          <Button data-testid="fat-validate"  disabled={busy}
            onClick={() => { void onValidate(); }}>
            {t(lang, 'fat.procedures.validate')}
          </Button>
          <Button data-testid="fat-save"  disabled={busy}
            onClick={() => { void onSave(); }}>
            {t(lang, 'fat.procedures.save')}
          </Button>
        </div>
      )}
      {diagnostics.length > 0 && (
        <ul data-testid="fat-diagnostics" className="rounded border border-line px-3 py-2">
          {diagnostics.map((d, i) => (
            <li key={i}>{d.code}: {d.message}</li>
          ))}
        </ul>
      )}

      {canEdit && (
        <fieldset className="rounded border border-line p-3">
          <legend>{t(lang, 'fat.import.title')}</legend>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.import.file')}
              <input data-testid="fat-import-file" className={inputCls} type="file" accept=".xlsx"
                onChange={(e) => { setImportFile(e.target.files?.[0] ?? null); }} />
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.import.procedureId')}
              <input data-testid="fat-import-id" className={inputCls} value={importId}
                onChange={(e) => { setImportId(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.import.titleField')}
              <input data-testid="fat-import-title" className={inputCls} value={importTitle}
                onChange={(e) => { setImportTitle(e.target.value); }} />
            </label>
          </div>
          <p className="text-muted">{t(lang, 'fat.import.mapping')}</p>
          <div className="flex flex-wrap gap-2">
            {(['stepId', 'title', 'section', 'instruction', 'acceptance', 'requirement'] as const).map((field) => (
              <label key={field} className="flex flex-col gap-1">
                {field}
                <input data-testid={`fat-map-${field}`} className={inputCls} value={mapping[field]}
                  onChange={(e) => { setMapping({ ...mapping, [field]: e.target.value }); }} />
              </label>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Button data-testid="fat-import-preview"  disabled={busy || importFile === null}
              onClick={() => { void onImportPreview(); }}>
              {t(lang, 'fat.import.preview')}
            </Button>
            {preview !== null && (
              <Button data-testid="fat-import-commit"  disabled={busy}
                onClick={() => { void onImportCommit(); }}>
                {t(lang, 'fat.import.commit')}
              </Button>
            )}
          </div>
          {preview !== null && (
            <div data-testid="fat-import-result">
              <p>{preview.rowCount} {t(lang, 'fat.import.rows')} · {preview.headers.join(', ')}</p>
              <ul>
                {preview.diagnostics.map((d, i) => (
                  <li key={i}>{d.code}: {d.message}</li>
                ))}
              </ul>
              <pre className="overflow-auto rounded border border-line p-2">{preview.yaml}</pre>
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}
