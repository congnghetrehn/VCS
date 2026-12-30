// Symbol manager — @vcs/web (P6.4.3 HM-01): lưới preview + dùng-ở-đâu
// + import SVG strict + sửa metadata/xóa symbol dự án (etag).
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  HmiWorkspaceApiError,
  deleteHmiSymbol,
  fetchHmiWorkspace,
  importHmiSymbol,
  updateHmiSymbol,
  type HmiSymbolUsageWire,
  type HmiWorkspaceWire,
} from '../api/hmi-workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.js';
import { inputClassName } from '../ui/Field.js';
import { SymbolPreview } from './hmi-shared.js';
import { useDirtyGuard } from '../router/router-react.js';

export default function HmiSymbolsView(props: RouteViewProps) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const role = useShellStore((s) => s.role);
  const canEdit = role !== null && can(role, 'editDefinitions');
  const [data, setData] = useState<HmiWorkspaceWire | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importId, setImportId] = useState('');
  const [importTitle, setImportTitle] = useState('');
  const [importCategory, setImportCategory] = useState('');
  const [importSvg, setImportSvg] = useState('');
  const [overwriteEtag, setOverwriteEtag] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await fetchHmiWorkspace());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const categories = [...new Set((data?.symbols ?? []).map((s) => s.category))].sort();
  const shown = (data?.symbols ?? []).filter(
    (s) =>
      (category === '' || s.category === category) &&
      (search.trim() === '' ||
        s.id.toLowerCase().includes(search.trim().toLowerCase()) ||
        s.title.toLowerCase().includes(search.trim().toLowerCase())),
  );
  const selected: HmiSymbolUsageWire | undefined = (data?.symbols ?? []).find(
    (s) => s.id === selectedId,
  );
  // Dirty guard (OQ-712): form sửa metadata/import đang gõ chưa lưu.
  useDirtyGuard(
    'hmi-symbols',
    editTitle !== '' || editCategory !== '' || importId !== '' || importSvg !== '',
  );

  const doImport = async (overwrite: boolean): Promise<void> => {
    setError(null);
    setNotice(null);
    try {
      const result = await importHmiSymbol({
        id: importId.trim(),
        title: importTitle.trim(),
        category: importCategory.trim(),
        svg: importSvg,
        ...(overwrite
          ? { overwrite: true, expectedEtag: overwriteEtag }
          : {}),
      });
      setNotice(
        `${t(lang, 'hmi.sym.imported')}: ${result.symbol.id}` +
          (result.overridesStandard ? ` (${t(lang, 'hmi.sym.overrides')})` : ''),
      );
      setOverwriteEtag(null);
      setImportId('');
      setImportTitle('');
      setImportCategory('');
      setImportSvg('');
      await load();
    } catch (err) {
      if (err instanceof HmiWorkspaceApiError && err.status === 409 && err.etag !== undefined) {
        setOverwriteEtag(err.etag);
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const saveMetadata = async (): Promise<void> => {
    if (selected === undefined || selected.etag === null) return;
    setError(null);
    setNotice(null);
    try {
      await updateHmiSymbol(selected.id, {
        title: editTitle.trim(),
        category: editCategory.trim(),
        inputs: selected.inputs,
        states: selected.states,
        expectedEtag: selected.etag,
      });
      setNotice(`${t(lang, 'hmi.sym.saved')}: ${selected.id}`);
      setEditTitle('');
      setEditCategory('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const doDelete = async (): Promise<void> => {
    if (selected === undefined) return;
    setConfirmDelete(false);
    setError(null);
    setNotice(null);
    try {
      await deleteHmiSymbol(selected.id);
      setNotice(`${t(lang, 'hmi.sym.deleted')}: ${selected.id}`);
      setSelectedId(null);
      setEditTitle('');
      setEditCategory('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const exportJson = (): void => {
    if (selected === undefined) return;
    const blob = new Blob([JSON.stringify(selected, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selected.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="hmi-symbols-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'hmi.sym.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.sym.subtitle')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/screens`); }}>{t(lang, 'hmi.ws.title')}</Button>
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/operator-log`); }}>{t(lang, 'hmi.ws.operatorLog')}</Button>
      </div>
      {error !== null && (
        <div className="mt-3"><Alert level="error" lang={lang}>{error}</Alert></div>
      )}
      {notice !== null && (
        <div className="mt-3"><Alert level="success" lang={lang}>{notice}</Alert></div>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.search')}
          <input className={inputClassName} data-testid="hmi-sym-search" value={search}
            onChange={(e) => { setSearch(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.category')}
          <select className={inputClassName} data-testid="hmi-sym-category" value={category}
            onChange={(e) => { setCategory(e.target.value); }}>
            <option value="">{t(lang, 'hmi.sym.all')}</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      {data === null && error === null && <p className="mt-4">{t(lang, 'hmi.sym.loading')}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((s) => (
          <article key={s.id} className="rounded border border-line p-3" data-testid={`hmi-symbol-card-${s.id}`}>
            <SymbolPreview symbol={s} label={s.title} />
            <h2 className="mt-2 font-semibold">
              {s.title} <code className="font-mono text-xs">{s.id}</code>
            </h2>
            <p className="mt-1 text-sm text-muted">
              {s.category} ·{' '}
              {s.source === 'standard'
                ? t(lang, 'hmi.sym.source.standard')
                : t(lang, 'hmi.sym.source.project')}
              {s.overridesStandard && <> · {t(lang, 'hmi.sym.overrides')}</>}
              <br />
              {s.usedIn.length > 0
                ? `${t(lang, 'hmi.sym.usedIn')}: ${s.usedIn.join(', ')}`
                : t(lang, 'hmi.sym.notUsed')}
            </p>
            <Button
              lang={lang}
              data-testid={`hmi-symbol-select-${s.id}`}
              onClick={() => {
                setSelectedId(s.id);
                setEditTitle(s.title);
                setEditCategory(s.category);
              }}
            >
              {s.id}
            </Button>
          </article>
        ))}
      </div>

      {selected !== undefined && (
        <div className="mt-6 rounded border border-line p-3" data-testid="hmi-symbol-detail">
          <h2 className="font-bold">
            {selected.title} <code className="font-mono text-xs">{selected.id}</code>
          </h2>
          {selected.source === 'standard' && (
            <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.sym.standardNote')}</p>
          )}
          {selected.source === 'project' && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'hmi.sym.name')}
                <input className={inputClassName} data-testid="hmi-sym-edit-title" value={editTitle}
                  disabled={!canEdit} onChange={(e) => { setEditTitle(e.target.value); }} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t(lang, 'hmi.sym.category')}
                <input className={inputClassName} data-testid="hmi-sym-edit-category" value={editCategory}
                  disabled={!canEdit} onChange={(e) => { setEditCategory(e.target.value); }} />
              </label>
              <Button variant="primary" lang={lang} data-testid="hmi-sym-save" disabled={!canEdit}
                onClick={() => { void saveMetadata(); }}>
                {t(lang, 'hmi.sym.save')}
              </Button>
              <Button variant="danger" lang={lang} data-testid="hmi-sym-delete" disabled={!canEdit}
                onClick={() => { setConfirmDelete(true); }}>
                {t(lang, 'hmi.sym.delete')}
              </Button>
            </div>
          )}
          <div className="mt-3">
            <Button lang={lang} data-testid="hmi-sym-export" onClick={exportJson}>
              {t(lang, 'hmi.sym.export')}
            </Button>
          </div>
        </div>
      )}

      <h2 className="mt-8 text-lg font-bold">{t(lang, 'hmi.sym.importTitle')}</h2>
      {!canEdit && <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.sym.readonly')}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.id')}
          <input className={inputClassName} data-testid="hmi-sym-import-id" value={importId}
            disabled={!canEdit} onChange={(e) => { setImportId(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.name')}
          <input className={inputClassName} data-testid="hmi-sym-import-title" value={importTitle}
            disabled={!canEdit} onChange={(e) => { setImportTitle(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.category')}
          <input className={inputClassName} data-testid="hmi-sym-import-category" value={importCategory}
            disabled={!canEdit} onChange={(e) => { setImportCategory(e.target.value); }} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.sym.file')}
          <input
            className={inputClassName}
            data-testid="hmi-sym-import-file"
            type="file"
            accept=".svg,image/svg+xml"
            disabled={!canEdit}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file !== undefined) {
                void file.text().then((text) => { setImportSvg(text); });
              }
            }}
          />
        </label>
      </div>
      <label className="mt-3 flex flex-col gap-1 text-sm">
        {t(lang, 'hmi.sym.svg')}
        <textarea
          className={`${inputClassName} min-h-32 font-mono`}
          data-testid="hmi-sym-import-svg"
          value={importSvg}
          disabled={!canEdit}
          onChange={(e) => { setImportSvg(e.target.value); }}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="primary"
          lang={lang}
          data-testid="hmi-sym-import"
          disabled={!canEdit || importId.trim() === '' || importSvg.trim() === ''}
          onClick={() => { void doImport(false); }}
        >
          {t(lang, 'hmi.sym.import')}
        </Button>
        {overwriteEtag !== null && (
          <Button
            variant="danger"
            lang={lang}
            data-testid="hmi-sym-overwrite"
            disabled={!canEdit}
            onClick={() => { void doImport(true); }}
          >
            {t(lang, 'hmi.sym.overwrite')}
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmDelete}
        lang={lang}
        danger
        title={t(lang, 'hmi.sym.delete')}
        body={t(lang, 'hmi.sym.deleteConfirm')}
        confirmLabel={t(lang, 'hmi.sym.delete')}
        onCancel={() => {
          setConfirmDelete(false);
          setNotice(t(lang, 'ui.confirm.cancelled'));
        }}
        onConfirm={() => { void doDelete(); }}
      />
    </section>
  );
}
