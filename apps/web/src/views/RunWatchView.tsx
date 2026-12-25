// Màn `/p/:p/run/watch` — @vcs/web (M6 §8.2, P6.2.3 Q2/Q3): nhóm
// tag/thiết bị/biểu thức, raw/eng/quality/owner/force badge, ghi
// inline + force/unforce qua cmd WS hiện có (journal source=watch +
// audit phía server), nháy khi đổi (reduced-motion tắt ở index.css),
// bảng ảo hóa, bố cục run/layouts.yaml. Quyền §3.4: engineer ghi+
// force, instructor force/unforce không ghi thường, witness xem,
// trainee chặn registry + server 403.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { can, type TagValue, type WatchItem } from '@vcs/schemas';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { compileWatchExpr } from '../run/expr-eval.js';
import { useAlarmExprValues } from '../run/use-alarm-expr-values.js';
import {
  formatTagValue,
  parseWatchInput,
  rawToEngValue,
} from '../run/run-core.js';
import { RunLayoutBar } from '../run/RunLayoutBar.js';
import { RunTabs } from '../run/RunTabs.js';
import {
  subscribeRunTags,
  useRunStore,
  type RunTagDef,
} from '../run/run-store.js';
import { useRunLayouts } from '../run/use-run-layouts.js';
import { useSharedSelectionStore } from '../selection/selection-store.js';
import { shellCommand } from '../shell/shell-connection.js';
import { useShellStore } from '../shell/shell-store.js';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';

type Row =
  | { kind: 'header'; id: string; groupId: string; name: string; count: number }
  | {
      kind: 'tag';
      id: string;
      groupId: string;
      itemIndex: number;
      def: RunTagDef;
      defIndex: number;
    }
  | { kind: 'expr'; id: string; groupId: string; itemIndex: number; expr: string; label?: string }
  | { kind: 'missing'; id: string; groupId: string; itemIndex: number; label: string };

const ROW_HEIGHT = 48;

export default function RunWatchView({ lang, projectId, navigate }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const simTimeMs = useShellStore((s) => s.sim?.simTimeMs ?? 0);
  const canWrite = role === null || can(role, 'editDefinitions');
  const canForce = role === null || can(role, 'injectFault');
  const canSave = canWrite;
  const defs = useRunStore((s) => s.defs);
  const values = useRunStore((s) => s.values);
  const qualities = useRunStore((s) => s.qualities);
  const forced = useRunStore((s) => s.forced);
  const changed = useRunStore((s) => s.changed);
  const changedAtMs = useRunStore((s) => s.changedAtMs);
  const snapshotReady = useRunStore((s) => s.snapshotReady);
  const layouts = useRunLayouts(projectId, defs);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [addDrafts, setAddDrafts] = useState<Record<string, string>>({});
  const [faceplateId, setFaceplateId] = useState<string | null>(null);
  // Selection dùng chung twin/Watch/faceplate (P6.6.3 Q1): chọn tag
  // ở Watch -> twin chọn node khớp; chọn node twin -> hàng tag khớp
  // tô sáng tại đây. Chỉ trạng thái xem, không ghi tag/journal.
  const sharedTagName = useSharedSelectionStore((s) => s.tagName);
  const sharedEquipmentId = useSharedSelectionStore((s) => s.equipmentId);
  const parentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribeRunTags(), []);
  const alarmValues = useAlarmExprValues();

  const defIndexByName = useMemo(() => {
    const map = new Map<string, number>();
    defs.forEach((def, i) => { map.set(def.name, i); });
    return map;
  }, [defs]);

  const valuesByTag = useMemo(() => {
    const map = new Map<string, TagValue>();
    defs.forEach((def, i) => {
      const value = values[i];
      if (value !== undefined) map.set(def.name, value);
    });
    return map;
  }, [defs, values]);

  const equipmentIds = useMemo(
    () =>
      [...new Set(defs.map((d) => d.equipment).filter((e): e is string => e !== undefined))].sort(),
    [defs],
  );

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const q = filter.trim().toLowerCase();
    for (const group of layouts.activeLayout.watchGroups) {
      const groupRows: Row[] = [];
      group.items.forEach((item, itemIndex) => {
        if (item.kind === 'tag') {
          const defIndex = defIndexByName.get(item.tag);
          const def = defIndex !== undefined ? defs[defIndex] : undefined;
          if (def !== undefined && defIndex !== undefined) {
            groupRows.push({
              kind: 'tag', id: `${group.id}:${String(itemIndex)}:${item.tag}`,
              groupId: group.id, itemIndex, def, defIndex,
            });
          } else {
            groupRows.push({
              kind: 'missing', id: `${group.id}:${String(itemIndex)}:${item.tag}`,
              groupId: group.id, itemIndex, label: item.tag,
            });
          }
        } else if (item.kind === 'equipment') {
          const eqDefs = defs
            .map((def, defIndex) => ({ def, defIndex }))
            .filter(({ def }) => def.equipment === item.equipment);
          if (eqDefs.length === 0) {
            groupRows.push({
              kind: 'missing', id: `${group.id}:${String(itemIndex)}:${item.equipment}`,
              groupId: group.id, itemIndex, label: item.equipment,
            });
          }
          for (const { def, defIndex } of eqDefs) {
            groupRows.push({
              kind: 'tag',
              id: `${group.id}:${String(itemIndex)}:${item.equipment}:${def.name}`,
              groupId: group.id, itemIndex, def, defIndex,
            });
          }
        } else {
          groupRows.push({
            kind: 'expr', id: `${group.id}:${String(itemIndex)}:expr`,
            groupId: group.id, itemIndex, expr: item.expr,
            ...(item.label !== undefined ? { label: item.label } : {}),
          });
        }
      });
      const shown = q === ''
        ? groupRows
        : groupRows.filter((row) =>
            row.kind === 'tag'
              ? row.def.name.toLowerCase().includes(q)
              : row.kind === 'expr'
                ? row.expr.toLowerCase().includes(q)
                : row.kind === 'missing'
                  ? row.label.toLowerCase().includes(q)
                  : true,
          );
      out.push({
        kind: 'header', id: `header:${group.id}`, groupId: group.id,
        name: group.name, count: shown.length,
      });
      out.push(...shown);
    }
    return out;
  }, [layouts.activeLayout, defs, defIndexByName, filter]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    estimateSize: (index) => (rows[index]?.kind === 'header' ? 104 : ROW_HEIGHT),
    measureElement: (el) => el.getBoundingClientRect().height,
    getScrollElement: () => parentRef.current,
    overscan: 12,
  });

  const exprResults = useMemo(() => {
    const map = new Map<string, { value?: TagValue; error?: string }>();
    for (const row of rows) {
      if (row.kind !== 'expr') continue;
      const compiled = compileWatchExpr(row.expr, defs, alarmValues);
      if (!compiled.ok) map.set(row.id, { error: compiled.error });
      else {
        try {
          map.set(row.id, { value: compiled.evaluate(valuesByTag, simTimeMs) });
        } catch (err) {
          map.set(row.id, { error: err instanceof Error ? err.message : String(err) });
        }
      }
    }
    return map;
  }, [rows, defs, valuesByTag, simTimeMs, alarmValues]);

  const forcedRefs = useMemo(() => new Set(forced.map((f) => f.ref)), [forced]);
  const isForced = (def: RunTagDef): boolean =>
    forcedRefs.has(def.name) || forcedRefs.has(def.address);

  const runCommand = async (cmd: string, args: unknown): Promise<boolean> => {
    setNotice(null);
    try {
      await shellCommand(cmd, args);
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
      return false;
    }
  };

  const writeTag = async (def: RunTagDef): Promise<void> => {
    const parsed = parseWatchInput(drafts[def.name] ?? '', def.type);
    if (!parsed.ok) {
      setNotice(`${def.name}: ${parsed.error}`);
      return;
    }
    await runCommand('tag.write', { name: def.name, value: parsed.value, source: 'watch' });
  };

  const forceTag = async (def: RunTagDef): Promise<void> => {
    const parsed = parseWatchInput(drafts[def.name] ?? '', def.type);
    if (!parsed.ok) {
      setNotice(`${def.name}: ${parsed.error}`);
      return;
    }
    if (await runCommand('plc.force', { ref: def.name, value: parsed.value })) {
      useRunStore.getState().markForced(def.name, parsed.value);
    }
  };

  const unforceTag = async (def: RunTagDef): Promise<void> => {
    if (await runCommand('plc.unforce', { ref: def.name })) {
      useRunStore.getState().markForced(def.name, undefined);
      useRunStore.getState().markForced(def.address, undefined);
    }
  };

  const updateGroup = (
    groupId: string,
    mutate: (items: WatchItem[]) => WatchItem[],
  ): void => {
    layouts.updateActiveLayout((layout) => ({
      ...layout,
      watchGroups: layout.watchGroups.map((group) =>
        group.id === groupId ? { ...group, items: mutate(group.items) } : group,
      ),
    }));
  };

  const addItem = (groupId: string, kind: WatchItem['kind']): void => {
    const text = (addDrafts[`${groupId}:${kind}`] ?? '').trim();
    if (text === '') return;
    const item: WatchItem =
      kind === 'tag'
        ? { kind: 'tag', tag: text }
        : kind === 'equipment'
          ? { kind: 'equipment', equipment: text }
          : { kind: 'expr', expr: text };
    updateGroup(groupId, (items) => [...items, item]);
    setAddDrafts((d) => ({ ...d, [`${groupId}:${kind}`]: '' }));
  };

  const renderRow = (row: Row) => {
    if (row.kind === 'header') {
      const group = layouts.activeLayout.watchGroups.find((g) => g.id === row.groupId);
      return (
        <div className="flex flex-wrap items-center gap-2 bg-surface-2 px-3 py-1">
          <strong data-testid={`watch-group-${row.groupId}`}>{row.name}</strong>
          <span className="text-sm text-muted">
            {row.count} {t(lang, 'run.watch.rows')}
          </span>
          {group !== undefined && group.items.length === 0 && (
            <span className="text-sm text-muted">{t(lang, 'run.watch.empty')}</span>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-1">
            <input
              className={inputClassName}
              list="watch-tag-list"
              placeholder={t(lang, 'run.watch.addTag')}
              aria-label={`${t(lang, 'run.watch.addTag')} ${row.name}`}
              data-testid={`watch-add-tag-${row.groupId}`}
              value={addDrafts[`${row.groupId}:tag`] ?? ''}
              onChange={(e) => {
                setAddDrafts((d) => ({ ...d, [`${row.groupId}:tag`]: e.target.value }));
              }}
            />
            <Button
              
              data-testid={`watch-add-tag-btn-${row.groupId}`}
              onClick={() => { addItem(row.groupId, 'tag'); }}
            >
              {t(lang, 'run.watch.addTag')}
            </Button>
            <select
              className={inputClassName}
              aria-label={`${t(lang, 'run.watch.addEquipment')} ${row.name}`}
              data-testid={`watch-add-equipment-${row.groupId}`}
              value={addDrafts[`${row.groupId}:equipment`] ?? ''}
              onChange={(e) => {
                setAddDrafts((d) => ({ ...d, [`${row.groupId}:equipment`]: e.target.value }));
              }}
            >
              <option value="">{t(lang, 'run.watch.addEquipment')}</option>
              {equipmentIds.map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
            <Button
              
              onClick={() => { addItem(row.groupId, 'equipment'); }}
            >
              {t(lang, 'run.watch.addEquipment')}
            </Button>
            <input
              className="min-h-11 w-56 rounded border border-line bg-surface px-2"
              placeholder={t(lang, 'run.watch.exprPlaceholder')}
              aria-label={`${t(lang, 'run.watch.addExpr')} ${row.name}`}
              data-testid={`watch-add-expr-${row.groupId}`}
              value={addDrafts[`${row.groupId}:expr`] ?? ''}
              onChange={(e) => {
                setAddDrafts((d) => ({ ...d, [`${row.groupId}:expr`]: e.target.value }));
              }}
            />
            <Button
              
              data-testid={`watch-add-expr-btn-${row.groupId}`}
              onClick={() => { addItem(row.groupId, 'expr'); }}
            >
              {t(lang, 'run.watch.addExpr')}
            </Button>
            <Button
              
              onClick={() => {
                layouts.updateActiveLayout((layout) => ({
                  ...layout,
                  watchGroups: layout.watchGroups.filter((g) => g.id !== row.groupId),
                }));
              }}
            >
              {t(lang, 'run.watch.deleteGroup')}
            </Button>
          </span>
        </div>
      );
    }
    if (row.kind === 'missing') {
      return (
        <div className="flex items-center gap-2 px-3" data-testid="watch-row-missing">
          <span className="font-mono">{row.label}</span>
          <span className="text-sm text-muted">{t(lang, 'run.watch.missing')}</span>
          <Button
            className="ml-auto"
            onClick={() => {
              updateGroup(row.groupId, (items) => items.filter((_, i) => i !== row.itemIndex));
            }}
          >
            {t(lang, 'run.watch.remove')}
          </Button>
        </div>
      );
    }
    if (row.kind === 'expr') {
      const result = exprResults.get(row.id);
      return (
        <div className="flex items-center gap-2 px-3" data-testid="watch-row-expr">
          <span className="min-w-0 flex-1 truncate font-mono" title={row.expr}>
            {row.label ?? row.expr}
          </span>
          <span className="w-40 font-semibold" data-testid="watch-expr-value">
            {result?.error !== undefined
              ? `${t(lang, 'run.watch.exprError')}: ${result.error}`
              : formatTagValue(result?.value)}
          </span>
          <Button
            
            onClick={() => {
              updateGroup(row.groupId, (items) => items.filter((_, i) => i !== row.itemIndex));
            }}
          >
            {t(lang, 'run.watch.remove')}
          </Button>
        </div>
      );
    }
    const def = row.def;
    const value = values[row.defIndex];
    const eng =
      def.scaling !== undefined && typeof value === 'number'
        ? `${formatTagValue(rawToEngValue(value, def.scaling))}${def.scaling.unit !== undefined ? ` ${def.scaling.unit}` : ''}`
        : '—';
    const forcedNow = isForced(def);
    const sharedSelected =
      sharedTagName === def.name ||
      (sharedTagName === null &&
        sharedEquipmentId !== null &&
        def.equipment === sharedEquipmentId);
    return (
      <div
        className={`grid items-center gap-2 px-3 ${sharedSelected ? 'bg-surface' : ''}`}
        style={{ gridTemplateColumns: 'minmax(180px,2fr) 110px 130px 90px 110px minmax(300px,3fr)' }}
        data-testid={`watch-row-${def.name}`}
        data-shared-selected={sharedSelected ? 'true' : undefined}
        onContextMenu={(e) => {
          // Chuột phải Watch mở faceplate thiết bị (P6.4.5 HM-04).
          if (def.equipment !== undefined) {
            e.preventDefault();
            setFaceplateId(def.equipment);
          }
        }}
      >
        <span className="min-w-0 truncate">
          <button
            type="button"
            className="font-mono font-semibold underline-offset-2 hover:underline"
            data-testid={`watch-select-${def.name}`}
            aria-pressed={sharedSelected}
            onClick={() => {
              useSharedSelectionStore.getState().setSelection(
                {
                  tagName: def.name,
                  equipmentId: def.equipment ?? null,
                  twinNodeId: null,
                },
                'watch',
              );
            }}
          >
            {def.name}
          </button>
          {def.equipment !== undefined && (
            <span className="text-sm text-muted">
              {' '}· {def.equipment}{def.role !== undefined ? `.${def.role}` : ''}
            </span>
          )}
          {forcedNow && (
            <span
              className="ml-2 rounded bg-action-primary-bg px-1 text-xs font-bold text-action-primary-text"
              data-testid={`watch-forced-${def.name}`}
            >
              {t(lang, 'run.watch.forced')}
            </span>
          )}
        </span>
        <span
          key={changed.has(row.defIndex) ? changedAtMs : 'stable'}
          className={changed.has(row.defIndex) ? 'flash font-mono' : 'font-mono'}
          data-testid={`watch-value-${def.name}`}
        >
          {formatTagValue(value)}
        </span>
        <span data-testid={`watch-eng-${def.name}`}>{eng}</span>
        <span data-testid={`watch-quality-${def.name}`}>{qualities[row.defIndex] ?? '—'}</span>
        <span>{def.owner}</span>
        <span className="flex flex-wrap items-center gap-1">
          <input
            className="min-h-11 w-28 rounded border border-line bg-surface px-2"
            placeholder={t(lang, 'run.watch.valuePlaceholder')}
            aria-label={`${t(lang, 'run.watch.write')} ${def.name}`}
            data-testid={`watch-input-${def.name}`}
            value={drafts[def.name] ?? ''}
            disabled={!canWrite && !canForce}
            onChange={(e) => { setDrafts((d) => ({ ...d, [def.name]: e.target.value })); }}
          />
          <Button
            
            disabled={!canWrite}
            data-testid={`watch-write-${def.name}`}
            onClick={() => { void writeTag(def); }}
          >
            {t(lang, 'run.watch.write')}
          </Button>
          {forcedNow ? (
            <Button
              
              disabled={!canForce}
              data-testid={`watch-unforce-${def.name}`}
              onClick={() => { void unforceTag(def); }}
            >
              {t(lang, 'run.watch.unforce')}
            </Button>
          ) : (
            <Button
              
              disabled={!canForce}
              data-testid={`watch-force-${def.name}`}
              onClick={() => { void forceTag(def); }}
            >
              {t(lang, 'run.watch.force')}
            </Button>
          )}
          {def.equipment !== undefined && (
            <Button
              data-testid={`watch-faceplate-${def.name}`}
              onClick={() => { setFaceplateId(def.equipment as string); }}
            >
              {t(lang, 'hmi.watch.faceplate')}
            </Button>
          )}
          <Button
            
            aria-label={`${t(lang, 'run.watch.remove')} ${def.name}`}
            onClick={() => {
              updateGroup(row.groupId, (items) => items.filter((_, i) => i !== row.itemIndex));
            }}
          >
            ×
          </Button>
        </span>
      </div>
    );
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="run-watch-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'run.watch.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'run.watch.subtitle')}</p>
      <RunTabs lang={lang} projectId={projectId} active="watch" navigate={navigate} />
      <RunLayoutBar lang={lang} layouts={layouts} canSave={canSave} />
      {!canWrite && (
        <p className="mt-2 text-sm text-muted" data-testid="watch-no-write">
          {t(lang, 'run.watch.noWriteRole')}
        </p>
      )}
      {(notice !== null || layouts.error !== null) && (
        <Alert level="warning" lang={lang} testId="watch-notice">
          {notice ?? layouts.error}
        </Alert>
      )}
      {layouts.diagnostics.length > 0 && (
        <ul className="mt-2 text-sm" data-testid="watch-layout-diagnostics">
          {layouts.diagnostics.map((d, i) => (
            <li key={`${d.code}-${String(i)}`}>{d.code}: {d.message}</li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <input
          type="search"
          className={inputClassName}
          placeholder={t(lang, 'run.watch.filter')}
          aria-label={t(lang, 'run.watch.filter')}
          data-testid="watch-filter"
          value={filter}
          onChange={(e) => { setFilter(e.target.value); }}
        />
        <Button
          
          data-testid="watch-add-group"
          onClick={() => {
            const n = layouts.activeLayout.watchGroups.length + 1;
            layouts.updateActiveLayout((layout) => ({
              ...layout,
              watchGroups: [
                ...layout.watchGroups,
                { id: `group-${String(n)}-${String(Date.now() % 100000)}`, name: `Group ${String(n)}`, items: [] },
              ],
            }));
          }}
        >
          {t(lang, 'run.watch.addGroup')}
        </Button>
        {!snapshotReady && <span className="text-sm text-muted">{t(lang, 'run.loading')}</span>}
      </div>
      <datalist id="watch-tag-list">
        {defs.map((def) => (
          <option key={def.name} value={def.name} />
        ))}
      </datalist>
      <div
        className="mt-2 grid gap-2 px-3 text-sm font-semibold text-muted"
        style={{ gridTemplateColumns: 'minmax(180px,2fr) 110px 130px 90px 110px minmax(300px,3fr)' }}
        aria-hidden="true"
      >
        <span>{t(lang, 'run.watch.col.name')}</span>
        <span>{t(lang, 'run.watch.col.raw')}</span>
        <span>{t(lang, 'run.watch.col.eng')}</span>
        <span>{t(lang, 'run.watch.col.quality')}</span>
        <span>{t(lang, 'run.watch.col.owner')}</span>
        <span>{t(lang, 'run.watch.col.write')}</span>
      </div>
      <div
        ref={parentRef}
        data-testid="watch-scroll"
        className="mt-1 overflow-y-auto rounded border border-line"
        style={{ height: 560 }}
      >
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index] as Row;
            return (
              <div
                key={row.id}
                data-index={item.index}
                ref={virtualizer.measureElement}
                data-testid="watch-virtual-row"
                className="absolute right-0 left-0 border-t border-line"
                style={{ minHeight: ROW_HEIGHT, transform: `translateY(${String(item.start)}px)` }}
              >
                {renderRow(row)}
              </div>
            );
          })}
        </div>
      </div>
      {faceplateId !== null && (
        <FaceplatePopup
          equipmentId={faceplateId}
          lang={lang}
          projectId={projectId ?? ''}
          navigate={navigate}
          onClose={() => { setFaceplateId(null); }}
        />
      )}
    </section>
  );
}
