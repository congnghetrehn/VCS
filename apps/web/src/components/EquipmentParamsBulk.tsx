// Tab "Params hàng loạt" PlantDesigner — @vcs/web (M6 §7.2, P6.1.4):
// chọn model → bảng thiết bị × param DataTable ảo hóa, ô nền nhạt khi
// = mặc định, chấm provenance import/manual, validate tại ô, chọn
// nhiều áp một giá trị / reset về mặc định (xóa khóa param), diff
// cũ→mới kèm mặc định, lưu một giao dịch POST
// /api/v1/plant/equipment/params (engineer; witness/instructor xem).
import { useEffect, useMemo, useState } from 'react';
import {
  applyEquipmentParamEdits,
  can,
  effectiveParamValue,
  paramValuesEqual,
  type EquipmentParamEdit,
} from '@vcs/schemas';
import {
  fetchEquipmentEtag,
  updateEquipmentParams,
  type EquipmentParamEditView,
} from '../api/data.js';
import type { EquipmentInstance, ModelInfo, ParamField } from '../api/import.js';
import { t, type Lang } from '../i18n/index.js';
import { formatParamValue, parseParamValue } from '../plant-designer.js';
import { useShellStore } from '../shell/shell-store.js';
import { useDirtyGuard } from '../router/router-react.js';
import { DataTable } from '../ui/DataTable.js';
import type { DataColumn } from '../ui/data-table-core.js';
import { Button, IconButton } from '../ui/Button.js';
import {
  inputClassName,
  labelClassName,
  sectionTitleClassName,
  selectClassName,
} from '../ui/Field.js';
import { RotateCcw } from 'lucide-react';

interface CellDraft {
  raw: string;
  value?: number | boolean | string;
  reset?: boolean;
  error?: string;
}

export interface EquipmentParamsBulkProps {
  lang: Lang;
  models: ModelInfo[];
  equipment: EquipmentInstance[];
  onSaved: () => void;
}

export function EquipmentParamsBulk({ lang, models, equipment, onSaved }: EquipmentParamsBulkProps) {
  const role = useShellStore((s) => s.role);
  const canEdit = role === null || can(role, 'editDefinitions');
  const modelsWithEquipment = useMemo(
    () => models.filter((m) => equipment.some((e) => e.model === m.model)),
    [models, equipment],
  );
  const [modelId, setModelId] = useState('');
  const model =
    modelsWithEquipment.find((m) => m.model === modelId) ?? modelsWithEquipment[0];
  const [draft, setDraft] = useState<Record<string, CellDraft>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkParam, setBulkParam] = useState('');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [etag, setEtag] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchEquipmentEtag()
      .then((value) => {
        if (alive) setEtag(value);
      })
      .catch(() => {
        if (alive) setEtag(null);
      });
    return () => {
      alive = false;
    };
  }, [equipment]);

  const rows = useMemo(
    () => (model === undefined ? [] : equipment.filter((e) => e.model === model.model)),
    [equipment, model],
  );
  const fields = useMemo(() => model?.params ?? [], [model]);
  const defaults = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const f of fields) if (f.default !== undefined) out[f.name] = f.default;
    return out;
  }, [fields]);
  const defaultsByModel = useMemo(() => {
    const out: Record<string, Record<string, unknown>> = {};
    for (const m of models) {
      const d: Record<string, unknown> = {};
      for (const f of m.params) if (f.default !== undefined) d[f.name] = f.default;
      out[m.model] = d;
    }
    return out;
  }, [models]);

  const edits = useMemo<EquipmentParamEdit[]>(() => {
    const out: EquipmentParamEdit[] = [];
    for (const [key, cell] of Object.entries(draft)) {
      if (cell.error !== undefined) continue;
      const [equipmentId, param] = key.split(':');
      if (equipmentId === undefined || param === undefined) continue;
      if (cell.reset === true) out.push({ equipment: equipmentId, param, reset: true });
      else if (cell.value !== undefined) {
        out.push({ equipment: equipmentId, param, value: cell.value });
      }
    }
    return out;
  }, [draft]);

  const changes = useMemo(
    () => applyEquipmentParamEdits(equipment, edits, defaultsByModel).changes,
    [equipment, edits, defaultsByModel],
  );
  const hasCellError = Object.values(draft).some((c) => c.error !== undefined);
  // Dirty guard (OQ-712): còn ô draft chưa lưu → rời màn phải hỏi.
  useDirtyGuard('plant-params-bulk', Object.keys(draft).length > 0);

  const setCell = (equipmentId: string, field: ParamField, raw: string): void => {
    const parsed = parseParamValue(field, raw);
    setDraft((d) => ({
      ...d,
      [`${equipmentId}:${field.name}`]: parsed.ok
        ? { raw, value: parsed.value as number | boolean | string }
        : { raw, error: parsed.error },
    }));
  };

  const resetCell = (equipmentId: string, field: ParamField): void => {
    setDraft((d) => ({
      ...d,
      [`${equipmentId}:${field.name}`]: {
        raw: formatParamValue(field.default),
        reset: true,
      },
    }));
  };

  const bulkField = fields.find((f) => f.name === bulkParam) ?? fields[0];

  const applyBulk = (): void => {
    if (bulkField === undefined || selected.length === 0) return;
    const parsed = parseParamValue(bulkField, bulkValue);
    if (!parsed.ok) {
      setBulkError(parsed.error);
      return;
    }
    setBulkError(null);
    setDraft((d) => {
      const next = { ...d };
      for (const id of selected) {
        next[`${id}:${bulkField.name}`] = {
          raw: bulkValue,
          value: parsed.value as number | boolean | string,
        };
      }
      return next;
    });
  };

  const resetBulk = (): void => {
    if (bulkField === undefined || selected.length === 0) return;
    setDraft((d) => {
      const next = { ...d };
      for (const id of selected) {
        next[`${id}:${bulkField.name}`] = {
          raw: formatParamValue(bulkField.default),
          reset: true,
        };
      }
      return next;
    });
  };

  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      const result = await updateEquipmentParams(edits as EquipmentParamEditView[], etag);
      setEtag(result.etag);
      setDraft({});
      setNotice(t(lang, 'params.saved'));
      onSaved();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const columns: DataColumn<EquipmentInstance>[] = [
    { id: 'id', header: 'ID', accessor: (e) => e.id, sortable: true, width: 140 },
    ...fields.map<DataColumn<EquipmentInstance>>((f) => ({
      id: f.name,
      header: `${f.name}${f.default !== undefined ? ` (${t(lang, 'params.default')} ${formatParamValue(f.default)})` : ''}`,
      accessor: (e) => formatParamValue(effectiveParamValue(e, f.name, defaults)),
      width: 190,
    })),
  ];

  if (model === undefined) {
    return <p data-testid="params-bulk-empty">{t(lang, 'params.diff.none')}</p>;
  }

  return (
    <div data-testid="params-bulk" className="rounded-xl border border-line bg-surface p-4 shadow-sm">
      <h3 className={sectionTitleClassName}>{t(lang, 'params.title')}</h3>
      {!canEdit && (
        <p role="status" data-testid="params-readonly">
          {t(lang, 'params.readOnly')}
        </p>
      )}
      {notice !== null && (
        <p role="status" data-testid="params-notice">
          {notice}
        </p>
      )}
      <label className={labelClassName}>
        {t(lang, 'params.model')}:{' '}
        <select className={selectClassName}
          data-testid="params-model"
          value={model.model}
          onChange={(e) => {
            setModelId(e.target.value);
            setDraft({});
            setSelected([]);
          }}
        >
          {modelsWithEquipment.map((m) => (
            <option key={m.model} value={m.model}>
              {m.model} ({equipment.filter((e) => e.model === m.model).length})
            </option>
          ))}
        </select>
      </label>

      <DataTable<EquipmentInstance>
        rows={rows}
        columns={columns}
        rowId={(e) => e.id}
        lang={lang}
        height={420}
        rowHeight={52}
        selectable
        onSelectionChange={setSelected}
        testId="params-table"
        renderCell={(row, column) => {
          if (column.id === 'id') return <strong>{row.id}</strong>;
          const field = fields.find((f) => f.name === column.id);
          if (field === undefined) return undefined;
          const key = `${row.id}:${field.name}`;
          const cell = draft[key];
          const effective = effectiveParamValue(row, field.name, defaults);
          const isDefault = paramValuesEqual(effective, field.default);
          const provenance = row.paramsProvenance?.[field.name];
          const raw = cell?.raw ?? formatParamValue(effective);
          return (
            <span
              className={isDefault && cell === undefined ? 'opacity-60' : undefined}
              title={isDefault ? t(lang, 'params.default') : undefined}
            >
              {provenance !== undefined && (
                <span
                  aria-label={t(lang, `params.provenance.${provenance}`)}
                  title={t(lang, `params.provenance.${provenance}`)}
                >
                  ●{' '}
                </span>
              )}
              {field.enum !== undefined || field.type === 'boolean' ? (
                <select className={selectClassName}
                  data-testid={`params-cell-${row.id}-${field.name}`}
                  aria-label={`${row.id} ${field.name}`}
                  value={raw}
                  disabled={!canEdit}
                  onChange={(e) => {
                    setCell(row.id, field, e.target.value);
                  }}
                >
                  {(field.enum ?? ['true', 'false']).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : (
                <input className={inputClassName}
                  data-testid={`params-cell-${row.id}-${field.name}`}
                  aria-label={`${row.id} ${field.name}`}
                  value={raw}
                  disabled={!canEdit}
                  size={10}
                  onChange={(e) => {
                    setCell(row.id, field, e.target.value);
                  }}
                />
              )}
              {canEdit && (row.params?.[field.name] !== undefined || cell !== undefined) && (
                <IconButton size="desktop"
                  data-testid={`params-reset-${row.id}-${field.name}`}
                  title={t(lang, 'params.resetCell')}
                  aria-label={`${t(lang, 'params.resetCell')} ${row.id} ${field.name}`}
                  onClick={() => {
                    resetCell(row.id, field);
                  }}
                >
                  <RotateCcw aria-hidden="true" size={16} />
                </IconButton>
              )}
              {cell?.error !== undefined && (
                <span role="alert" className="text-err">
                  {cell.error}
                </span>
              )}
            </span>
          );
        }}
      />

      {canEdit && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <span data-testid="params-selected-count">
            {selected.length} {t(lang, 'params.selected')}
          </span>
          <label className={labelClassName}>
            {t(lang, 'params.param')}{' '}
            <select className={selectClassName}
              data-testid="params-bulk-param"
              value={bulkField?.name ?? ''}
              onChange={(e) => {
                setBulkParam(e.target.value);
              }}
            >
              {fields.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClassName}>
            {t(lang, 'params.value')}{' '}
            <input className={inputClassName}
              data-testid="params-bulk-value"
              value={bulkValue}
              onChange={(e) => {
                setBulkValue(e.target.value);
              }}
            />
          </label>
          <Button
            data-testid="params-apply-selected"

            disabled={selected.length === 0}
            onClick={applyBulk}
          >
            {t(lang, 'params.applySelected')}
          </Button>
          <Button variant="ghost"
            data-testid="params-reset-selected"

            disabled={selected.length === 0}
            onClick={resetBulk}
          >
            {t(lang, 'params.resetSelected')}
          </Button>
          {bulkError !== null && (
            <span role="alert" className="text-err">
              {bulkError}
            </span>
          )}
        </div>
      )}

      <h4 className={`${sectionTitleClassName} mt-3`}>{t(lang, 'params.diff')}</h4>
      {changes.length === 0 ? (
        <p data-testid="params-diff-none">{t(lang, 'params.diff.none')}</p>
      ) : (
        <ul data-testid="params-diff">
          {changes.map((c) => (
            <li key={`${c.equipment}:${c.param}`}>
              {c.equipment}.{c.param}: {t(lang, 'params.old')} {formatParamValue(c.oldValue)} →{' '}
              {t(lang, 'params.new')} {formatParamValue(c.newValue)} ({t(lang, 'params.default')}{' '}
              {formatParamValue(c.defaultValue)}){c.reset ? ' [reset]' : ''}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Button variant="primary"
          data-testid="params-save"
          className="mt-2"
          disabled={changes.length === 0 || hasCellError || saving}
          onClick={() => {
            void save();
          }}
        >
          {saving ? t(lang, 'params.saving') : t(lang, 'params.save')}
        </Button>
      )}
    </div>
  );
}
