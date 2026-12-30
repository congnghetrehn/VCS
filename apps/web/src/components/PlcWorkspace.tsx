// PLC Workspace — @vcs/web (P1.7, OQ-206/208/209).
// Cây file plc/ + editor SCL (Monaco) + Build/Save qua REST + bảng Watch
// qua WS plc.*. Web KHÔNG import vendor-siemens/runtime-iec (rule
// web-deps): mọi biên dịch/Watch qua server. Build chỉ compile-check,
// KHÔNG hot reload PLC đang chạy (OQ-208).

import { useEffect, useMemo, useState } from 'react';
import type { FaultRequest, FaultTiming, TagValue } from '@vcs/schemas';
import { createImportClient } from '../api/import.js';
import { t, type Lang } from '../i18n/index.js';
import { isValidPlcFileName, isValidWatchRef, parseWatchValue } from '../plc-helpers.js';
import { useSimSnapshot, useSimStore, type WsDiagnostic } from '../store.js';
import { buildTagMetaMap, type TagMetaMap } from '../tag-manager.js';
import { confirmDiscardLeave } from '../router/dirty-guard.js';
import { useDirtyGuard } from '../router/router-react.js';
import { PlcEditor } from './PlcEditor.js';
import { PlantFaultPanel } from './PlantFaultPanel.js';
import { Button } from '../ui/Button.js';
import { DensityToggle, densityCellClass, type TableDensity } from '../ui/DensityToggle.js';
import {
  inputClassName,
  labelClassName,
  pageTitleClassName,
  rowButtonClassName,
  rowButtonSelectedClassName,
  sectionTitleClassName,
  selectClassName,
  toolbarClassName,
} from '../ui/Field.js';
import {
  legacyRowClass,
  legacyTableClass,
  legacyTableWrapClass,
  legacyThClass,
} from '../ui/InfoChip.js';

export interface PlcWorkspaceProps {
  lang: Lang;
  onPlcWatch: (refs: string[]) => void;
  onPlcUnwatch: () => void;
  onPlcWrite: (ref: string, value: TagValue) => void;
  onPlcForce: (ref: string, value: TagValue) => void;
  onPlcUnforce: (ref: string) => void;
  onPlantFaultInject: (request: FaultRequest) => void;
  onPlantFaultClear: (id: string) => void;
  onPlantFaultPreset: (equipment: string, preset: string, when?: FaultTiming) => void;
}

interface BuildResult {
  ok: boolean;
  diagnostics: WsDiagnostic[];
  files: string[];
}

async function plcBuild(): Promise<BuildResult> {
  const res = await fetch('/api/v1/plc/build', { method: 'POST' });
  if (!res.ok) throw new Error(`POST /api/v1/plc/build → HTTP ${String(res.status)}`);
  return (await res.json()) as BuildResult;
}

async function plcLoad(path: string): Promise<string> {
  const res = await fetch(`/api/v1/plc/files?path=${encodeURIComponent(path)}`);
  if (!res.ok) throw new Error(`GET /api/v1/plc/files?path=${path} → HTTP ${String(res.status)}`);
  const body = (await res.json()) as { content: string };
  return body.content;
}

async function plcSave(path: string, content: string): Promise<void> {
  const res = await fetch('/api/v1/plc/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, content }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `POST /api/v1/plc/files → HTTP ${String(res.status)}`);
  }
}

export function PlcWorkspace({
  lang,
  onPlcWatch,
  onPlcUnwatch,
  onPlcWrite,
  onPlcForce,
  onPlcUnforce,
  onPlantFaultInject,
  onPlantFaultClear,
  onPlantFaultPreset,
}: PlcWorkspaceProps) {
  const s = useSimSnapshot();
  // Dirty guard (OQ-712): rời màn PLC khi chưa lưu phải hỏi; bỏ thay
  // đổi thì reset store về bản đã lưu để không hỏi lại oan.
  useDirtyGuard('legacy-plc', s.plcDirty, () => {
    useSimStore.getState().discardPlcEdits();
  });
  const [newFileName, setNewFileName] = useState('');
  const [newRef, setNewRef] = useState('');
  const [writeInputs, setWriteInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Watch hiểu tag plant (OQ-385/395): equipment/role join từ GET /api/v1/tags.
  const [tagMeta, setTagMeta] = useState<TagMetaMap>(new Map());
  const [watchEquipmentFilter, setWatchEquipmentFilter] = useState('all');
  const [watchDensity, setWatchDensity] = useState<TableDensity>('comfortable');
  const watchCellPad = densityCellClass(watchDensity);
  const watchTdClass = `border-b border-line align-middle ${watchCellPad}`;

  // Mở workspace → nạp danh sách file (Build cũng là compile-check).
  useEffect(() => {
    let alive = true;
    void plcBuild()
      .then((r) => {
        if (!alive) return;
        const st = useSimStore.getState();
        st.setPlcFiles(r.files);
        st.setPlcDiagnostics(r.diagnostics);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        useSimStore.getState().setLastError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  // Nạp equipment/role cho Watch (GET /api/v1/tags, file trên đĩa — lỗi thì
  // Watch vẫn chạy, 2 cột hiện '—').
  useEffect(() => {
    let alive = true;
    void createImportClient()
      .getTags()
      .then((tags) => {
        if (alive) setTagMeta(buildTagMetaMap(tags));
      })
      .catch(() => {
        // Giữ map rỗng — cột equipment/role hiện '—'.
      });
    return () => {
      alive = false;
    };
  }, []);

  async function doBuild(): Promise<void> {
    setBusy(true);
    try {
      const r = await plcBuild();
      const st = useSimStore.getState();
      st.setPlcFiles(r.files);
      st.setPlcDiagnostics(r.diagnostics);
    } catch (err) {
      useSimStore.getState().setLastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function openFile(path: string): Promise<void> {
    // Mở file khác khi đang sửa chưa lưu cũng mất nội dung im lặng
    // như chuyển màn (OQ-712) — hỏi cùng hộp thoại dirty guard.
    const st = useSimStore.getState();
    if (st.plcDirty && st.plcCurrentPath !== path) {
      if (!(await confirmDiscardLeave())) return;
      st.discardPlcEdits();
    }
    setBusy(true);
    try {
      const content = await plcLoad(path);
      useSimStore.getState().openPlcFile(path, content);
    } catch (err) {
      useSimStore.getState().setLastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrent(): Promise<void> {
    const st = useSimStore.getState();
    if (st.plcCurrentPath === null) return;
    setBusy(true);
    try {
      await plcSave(st.plcCurrentPath, st.plcCurrentContent);
      st.markPlcSaved();
    } catch (err) {
      useSimStore.getState().setLastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function createFile(): Promise<void> {
    const name = newFileName.trim();
    if (!isValidPlcFileName(name)) {
      useSimStore.getState().setLastError('Tên file phải kết thúc .scl hoặc .lad.json');
      return;
    }
    setBusy(true);
    try {
      await plcSave(name, '');
      setNewFileName('');
      const r = await plcBuild();
      const st = useSimStore.getState();
      st.setPlcFiles(r.files);
      st.setPlcDiagnostics(r.diagnostics);
      await openFile(name);
    } catch (err) {
      useSimStore.getState().setLastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function addRef(): void {
    const ref = newRef.trim();
    if (!isValidWatchRef(ref) || s.plcWatchRefs.includes(ref)) return;
    const refs = [...s.plcWatchRefs, ref];
    useSimStore.getState().setPlcWatch(refs);
    onPlcWatch(refs);
    setNewRef('');
  }

  function removeRef(ref: string): void {
    const refs = s.plcWatchRefs.filter((r) => r !== ref);
    useSimStore.getState().setPlcWatch(refs);
    if (refs.length === 0) onPlcUnwatch();
    else onPlcWatch(refs);
  }

  const buildFailed = s.plcDiagnostics.some((d) => d.severity === 'error');

  // Watch: thiết bị distinct (từ meta) + danh sách ref sau lọc thiết bị.
  const watchEquipments = useMemo(() => {
    const seen = new Set<string>();
    for (const m of tagMeta.values()) {
      if (m.equipment !== undefined && m.equipment !== '') seen.add(m.equipment);
    }
    return [...seen].sort();
  }, [tagMeta]);
  const shownWatchRefs = s.plcWatchRefs.filter(
    (ref) => watchEquipmentFilter === 'all' || (tagMeta.get(ref)?.equipment ?? '') === watchEquipmentFilter,
  );

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-auto p-4" data-testid="plc-workspace">
      <div className={toolbarClassName}>
        <h2 className={pageTitleClassName}>{t(lang, 'plc.title')}</h2>
        <Button data-testid="plc-build" disabled={busy} onClick={() => void doBuild()}>
          {t(lang, 'plc.build')}
        </Button>
        <Button variant="primary"
          data-testid="plc-save"
          disabled={busy || s.plcCurrentPath === null || !s.plcDirty}
          onClick={() => void saveCurrent()}
        >
          {t(lang, 'plc.save')}
          {s.plcDirty ? ` (${t(lang, 'plc.unsaved')})` : ''}
        </Button>
        <span data-testid="plc-build-status" className="font-semibold text-muted" role="status">
          {s.plcFiles.length === 0
            ? ''
            : buildFailed
              ? t(lang, 'plc.buildFail')
              : t(lang, 'plc.buildOk')}
        </span>
      </div>

      <div className="flex flex-1 gap-3">
        <section aria-label={t(lang, 'plc.files')} className="w-64 shrink-0 rounded-xl border border-line bg-surface p-3 shadow-sm">
          <h3 className={sectionTitleClassName}>{t(lang, 'plc.files')}</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {s.plcFiles.map((f) => (
              <li key={f}>
                <button
                  data-testid={`plc-file-${f}`}
                  onClick={() => void openFile(f)}
                  type="button"
                  aria-current={f === s.plcCurrentPath ? 'true' : undefined}
                  className={`${rowButtonClassName} font-mono text-sm ${f === s.plcCurrentPath ? rowButtonSelectedClassName : ''}`}
                >
                  {f}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
            <label className={labelClassName} htmlFor="plc-newfile-input">
              {t(lang, 'plc.newFile')}
            </label>
            <input className={`${inputClassName} w-full`}
              id="plc-newfile-input"
              data-testid="plc-newfile-input"
              onChange={(e) => {
                setNewFileName(e.target.value);
              }}
              placeholder="VD: FB_New.scl"
              value={newFileName}
            />
            <Button data-testid="plc-newfile" disabled={busy} onClick={() => void createFile()}>
              {t(lang, 'plc.newFile')}
            </Button>
          </div>
        </section>

        <section aria-label={t(lang, 'plc.title')} className="flex min-w-0 flex-1 flex-col rounded-xl border border-line bg-surface p-3 shadow-sm">
          {s.plcCurrentPath === null ? (
            <p className="text-muted">{t(lang, 'plc.noFile')}</p>
          ) : (
            <>
              <p data-testid="plc-current-file" className="mb-2 font-mono font-semibold">
                {s.plcCurrentPath}
                {s.plcDirty ? ` (${t(lang, 'plc.unsaved')})` : ''}
              </p>
              <PlcEditor
                onChange={(v) => {
                  useSimStore.getState().setPlcContent(v);
                }}
                theme={s.theme}
                value={s.plcCurrentContent}
              />
            </>
          )}
          {s.plcDiagnostics.length > 0 && (
            <ul data-testid="plc-diagnostics" className="mt-2 flex flex-col gap-1 rounded-lg border border-notice-error-border bg-notice-error-bg p-3 text-sm text-notice-error-fg" role="alert">
              {s.plcDiagnostics.map((d, i) => (
                <li key={`${d.code}-${String(i)}`}>
                  {d.code}: {d.message}
                  {d.file !== undefined ? ` (${d.file}${d.line !== undefined ? `:${String(d.line)}` : ''})` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-label={t(lang, 'plc.watch')} className="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <h3 className={sectionTitleClassName}>{t(lang, 'plc.watch')}</h3>
        <div className={`${toolbarClassName} mt-2`}>
          <label className={labelClassName} htmlFor="plc-watch-input">
            {t(lang, 'plc.watch')}
          </label>
          <input className={inputClassName}
            id="plc-watch-input"
            data-testid="plc-watch-input"
            onChange={(e) => {
              setNewRef(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addRef();
            }}
            placeholder={t(lang, 'plc.watchPlaceholder')}
            value={newRef}
          />
          <Button data-testid="plc-watch-add" onClick={addRef}>
            {t(lang, 'plc.watchAdd')}
          </Button>
        </div>
        {s.plcWatchRefs.length === 0 ? (
          <p className="mt-2 text-muted">{t(lang, 'plc.noWatch')}</p>
        ) : (
          <>
            <div className="mt-3 mb-2 flex flex-wrap items-center gap-2">
              <label className={labelClassName} htmlFor="plc-watch-filter-equipment">
                {t(lang, 'plc.watchFilterEquipment')}{' '}
                <select className={selectClassName}
                  id="plc-watch-filter-equipment"
                  data-testid="plc-watch-filter-equipment"
                  value={watchEquipmentFilter}
                  onChange={(e) => {
                    setWatchEquipmentFilter(e.target.value);
                  }}
                >
                  <option value="all">{t(lang, 'tags.filter.allEquipment')}</option>
                  <option value="">{t(lang, 'tags.filter.unassigned')}</option>
                  {watchEquipments.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>
              </label>
              <span className="ml-auto">
                <DensityToggle lang={lang} value={watchDensity} onChange={setWatchDensity} testIdPrefix="plc-watch" />
              </span>
            </div>
            <div className={legacyTableWrapClass} tabIndex={0} role="region" aria-label={t(lang, 'plc.watch')}>
            <table className={legacyTableClass}>
              <thead>
                <tr>
                  <th className={legacyThClass}>{t(lang, 'plc.col.ref')}</th>
                  <th className={legacyThClass}>{t(lang, 'plc.col.value')}</th>
                  <th className={legacyThClass}>{t(lang, 'tags.col.equipment')}</th>
                  <th className={legacyThClass}>{t(lang, 'tags.col.role')}</th>
                  <th className={legacyThClass}>{t(lang, 'plc.write')}</th>
                  <th className={legacyThClass}>{t(lang, 'plc.force')}</th>
                  <th className={legacyThClass}>{t(lang, 'plc.remove')}</th>
                </tr>
              </thead>
              <tbody>
                {shownWatchRefs.map((ref) => {
                  const i = s.plcWatchRefs.indexOf(ref);
                  const v = s.plcWatchValues.get(i);
                  const forced = s.plcForced.has(ref);
                  const meta = tagMeta.get(ref);
                  return (
                    <tr key={ref} className={legacyRowClass}>
                      <td className={watchTdClass} data-testid={`plc-watch-ref-${ref}`}>
                        {ref}
                        {forced ? ` (${t(lang, 'plc.forced')})` : ''}
                      </td>
                      <td className={watchTdClass} data-testid={`plc-watch-value-${ref}`}>{v === undefined ? '—' : String(v)}</td>
                      <td className={watchTdClass} data-testid={`plc-watch-equipment-${ref}`}>
                        {meta?.equipment ?? '—'}
                      </td>
                      <td className={watchTdClass} data-testid={`plc-watch-role-${ref}`}>
                        {meta?.role ?? '—'}
                      </td>
                      <td className={watchTdClass}>
                        <span className="inline-flex items-center gap-1">
                          <input
                            aria-label={`${t(lang, 'plc.write')} ${ref}`}
                            className={`${inputClassName} w-20`}
                            data-testid={`plc-watch-write-input-${ref}`}
                            onChange={(e) => {
                              setWriteInputs((prev) => ({ ...prev, [ref]: e.target.value }));
                            }}
                            value={writeInputs[ref] ?? ''}
                          />
                          <Button
                            data-testid={`plc-watch-write-${ref}`}
                            onClick={() => {
                              if (v === undefined) return;
                              try {
                                const parsed = parseWatchValue(v, writeInputs[ref] ?? '');
                                onPlcWrite(ref, parsed);
                              } catch (err) {
                                useSimStore.getState().setLastError(
                                  err instanceof Error ? err.message : String(err),
                                );
                              }
                            }}
                          >
                            {t(lang, 'plc.write')}
                          </Button>
                        </span>
                      </td>
                      <td className={watchTdClass}>
                        {forced ? (
                          <Button variant="ghost"
                            data-testid={`plc-watch-unforce-${ref}`}
                            onClick={() => {
                              useSimStore.getState().markPlcForced(ref, false);
                              onPlcUnforce(ref);
                            }}
                          >
                            {t(lang, 'plc.unforce')}
                          </Button>
                        ) : (
                          <Button variant="danger-outline"
                            data-testid={`plc-watch-force-${ref}`}
                            disabled={v === undefined}
                            onClick={() => {
                              if (v === undefined) return;
                              useSimStore.getState().markPlcForced(ref, true);
                              onPlcForce(ref, v);
                            }}
                          >
                            {t(lang, 'plc.force')}
                          </Button>
                        )}
                      </td>
                      <td className={watchTdClass}>
                        <Button variant="danger-outline"
                          data-testid={`plc-watch-remove-${ref}`}
                          onClick={() => {
                            removeRef(ref);
                          }}
                        >
                          {t(lang, 'plc.remove')}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </section>
      <PlantFaultPanel
        lang={lang}
        onPlantFaultClear={onPlantFaultClear}
        onPlantFaultInject={onPlantFaultInject}
        onPlantFaultPreset={onPlantFaultPreset}
      />
    </div>
  );
}
