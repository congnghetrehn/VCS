// Plant Designer 4 tab (M2 §10.3, P2.8; tab Params hàng loạt P6.1.4 §7.2).
// - Suggestions: bảng suggest (36/14/0 trên fixture 300) + "Accept all
//   confident". Apply bị từ chối (OQ-392: switch_di thiếu kind — kind không
//   auto-fill được) → hiện diagnostics + nút "áp dụng các nhóm còn lại"
//   (loại đúng thiết bị bị chặn, lấy từ message PL-E001).
// - Equipment: form params từ GET /api/v1/plant/models (zod-describe) trên
//   equipment.yaml đọc file-backed (GET /api/v1/plant/equipment — đúng ngay
//   sau apply, không cần restart); lưu qua POST /api/v1/plant/equipment.
// - Unassigned: gán tay tag → equipment/role; hỏi trước khi học
//   roleOverrides (OQ-397) — confirm dialog, không tự ghi.
// Sau apply/commit: banner khởi động lại (OQ-384, không hot reload).

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Diagnostic } from '@vcs/schemas';
import {
  createImportClient,
  ImportApiError,
  type ApplyResult,
  type EquipmentInstance,
  type ModelInfo,
  type ParamField,
  type Suggestion,
  type SuggestResult,
} from '../api/import.js';
import type { TagMeta } from '../tag-manager.js';
import { EquipmentParamsBulk } from './EquipmentParamsBulk.js';
import { confirmDiscardLeave } from '../router/dirty-guard.js';
import { useDirtyGuard } from '../router/router-react.js';
import { t, type Lang } from '../i18n/index.js';
import {
  blockedEquipmentIds,
  filterSuggestions,
  formatParamValue,
  isScalarParam,
  lastToken,
  parseParamValue,
} from '../plant-designer.js';
import { Button } from '../ui/Button.js';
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
  legacyTdClass,
  legacyThClass,
} from '../ui/InfoChip.js';

type Tab = 'suggestions' | 'equipment' | 'unassigned' | 'params';

interface LearnDialog {
  tag: string;
  equipment: string;
  role: string;
}

function diagText(d: Diagnostic): string {
  return `${d.code}: ${d.message}`;
}

export function PlantDesigner({ lang }: { lang: Lang }) {
  const api = useMemo(() => createImportClient(), []);
  const [tab, setTab] = useState<Tab>('suggestions');
  const [suggestData, setSuggestData] = useState<SuggestResult | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [equipment, setEquipment] = useState<EquipmentInstance[]>([]);
  const [tags, setTags] = useState<TagMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'' | Suggestion['status']>('');
  const [selectedSuggestion, setSelectedSuggestion] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [applyError, setApplyError] = useState<ImportApiError | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);

  const [selectedEquipment, setSelectedEquipment] = useState<string | null>(null);
  const [paramDraft, setParamDraft] = useState<Record<string, string>>({});
  const [signalDraft, setSignalDraft] = useState<Record<string, string>>({});
  const [paramErrors, setParamErrors] = useState<Record<string, string>>({});
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<ImportApiError | null>(null);
  const [newId, setNewId] = useState('');
  const [newModel, setNewModel] = useState('');

  const [assignEquipment, setAssignEquipment] = useState<Record<string, string>>({});
  const [assignRole, setAssignRole] = useState<Record<string, string>>({});
  const [learnDialog, setLearnDialog] = useState<LearnDialog | null>(null);
  const [assignMessage, setAssignMessage] = useState<string | null>(null);
  // Thiết bị thêm tại chỗ chưa lưu lên server (addEquipment chỉ sửa
  // state cục bộ) — rời màn là mất, tính vào dirty guard OQ-712.
  const [unsavedNewEquipment, setUnsavedNewEquipment] = useState(false);

  const refreshAll = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [s, m, e, tg] = await Promise.all([
        api.suggest(),
        api.getModels(),
        api.getEquipment(),
        api.getTags(),
      ]);
      setSuggestData(s);
      setModels(m);
      setEquipment(e);
      setTags(tg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const modelsById = useMemo(
    () => new Map(models.map((m) => [m.model, m])),
    [models],
  );

  /** Model của một equipment: từ file trước, rồi từ gợi ý (review chưa áp
   *  dụng chưa có trong equipment.yaml). */
  const modelOfEquipment = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of equipment) map.set(inst.id, inst.model);
    for (const s of suggestData?.suggestions ?? []) {
      if (!map.has(s.equipmentId)) map.set(s.equipmentId, s.model);
    }
    return map;
  }, [equipment, suggestData]);

  const selectedInstance = equipment.find((e) => e.id === selectedEquipment) ?? null;
  const selectedModel =
    selectedInstance !== null ? modelsById.get(selectedInstance.model) : undefined;

  // Dirty guard (OQ-712): draft param/signal khác instance đã lưu,
  // hoặc thiết bị mới chưa lưu → rời màn/chọn thiết bị khác phải hỏi.
  const plantDirty =
    unsavedNewEquipment ||
    (selectedInstance !== null &&
      (JSON.stringify(paramDraft) !==
        JSON.stringify(
          Object.fromEntries(
            Object.entries(selectedInstance.params ?? {}).map(([k, v]) => [
              k,
              formatParamValue(v),
            ]),
          ),
        ) ||
        JSON.stringify(signalDraft) !== JSON.stringify(selectedInstance.signals ?? {})));
  useDirtyGuard('legacy-plant', plantDirty);

  function selectEquipmentInstance(inst: EquipmentInstance): void {
    setSelectedEquipment(inst.id);
    setSaveMessage(null);
    setSaveError(null);
    setParamErrors({});
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(inst.params ?? {})) params[k] = formatParamValue(v);
    setParamDraft(params);
    setSignalDraft({ ...(inst.signals ?? {}) });
  }

  /** Đồng bộ draft param/signal theo equipment mới nạp lại — chỉ khi
   *  draft đang sạch, tránh dirty oan sau apply/bulk-save (mẫu lỗi
   *  gate P6.7.6 vòng 1) mà không xóa sửa dở của người dùng. */
  function syncDraftsIfClean(fresh: EquipmentInstance[]): void {
    if (plantDirty || selectedEquipment === null) return;
    const inst = fresh.find((e) => e.id === selectedEquipment);
    if (inst === undefined) return;
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(inst.params ?? {})) params[k] = formatParamValue(v);
    setParamDraft(params);
    setSignalDraft({ ...(inst.signals ?? {}) });
  }

  async function runApply(accepted: Suggestion[], onlyConfident: boolean): Promise<void> {
    setApplyBusy(true);
    setApplyError(null);
    setApplyResult(null);
    try {
      const res = await api.applySuggest(accepted, onlyConfident);
      setApplyResult(res);
      const fresh = await api.getEquipment();
      setEquipment(fresh);
      syncDraftsIfClean(fresh);
    } catch (err) {
      if (err instanceof ImportApiError) setApplyError(err);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplyBusy(false);
    }
  }

  async function acceptConfident(): Promise<void> {
    if (suggestData === null) return;
    await runApply(suggestData.suggestions, true);
  }

  async function applyRest(): Promise<void> {
    if (suggestData === null || applyError === null) return;
    const blocked = new Set(blockedEquipmentIds(applyError.diagnostics ?? []));
    const rest = suggestData.suggestions.filter(
      (s) => s.status === 'confident' && !blocked.has(s.equipmentId),
    );
    await runApply(rest, true);
  }

  async function saveEquipment(): Promise<void> {
    if (selectedInstance === null || selectedModel === undefined) return;
    const errors: Record<string, string> = {};
    const params: Record<string, unknown> = {};
    for (const field of selectedModel.params) {
      const raw = paramDraft[field.name] ?? '';
      if (raw.trim() === '') continue; // Rỗng = bỏ key — server validate
      // (PL-E001 nếu field thật sự bắt buộc, vd kind của switch_di).
      if (!isScalarParam(field)) continue; // Object lồng chỉ đọc.
      const parsed = parseParamValue(field, raw);
      if (!parsed.ok) errors[field.name] = parsed.error;
      else params[field.name] = parsed.value;
    }
    setParamErrors(errors);
    if (Object.keys(errors).length > 0) return;
    // Role chưa gán (ô trống) thì bỏ khỏi signals — không gửi chuỗi rỗng.
    const signals: Record<string, string> = {};
    for (const [role, tagName] of Object.entries(signalDraft)) {
      if (tagName.trim() !== '') signals[role] = tagName.trim();
    }
    const next: EquipmentInstance[] = equipment.map((inst) =>
      inst.id === selectedInstance.id ? { ...inst, params, signals } : inst,
    );
    setSaveError(null);
    try {
      const res = await api.saveEquipment(next);
      setEquipment(res.equipment);
      setUnsavedNewEquipment(false);
      const saved = res.equipment.find((e) => e.id === selectedInstance.id);
      if (saved !== undefined) {
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(saved.params ?? {})) params[k] = formatParamValue(v);
        setParamDraft(params);
        setSignalDraft({ ...(saved.signals ?? {}) });
      }
      setSaveMessage(t(lang, 'designer.saved'));
    } catch (err) {
      if (err instanceof ImportApiError) setSaveError(err);
      else setError(err instanceof Error ? err.message : String(err));
    }
  }

  function addEquipment(): void {
    const id = newId.trim();
    if (id === '' || newModel === '') return;
    if (equipment.some((e) => e.id === id)) {
      setSaveError(new ImportApiError(400, `equipment ${id} đã tồn tại`));
      return;
    }
    const model = modelsById.get(newModel);
    const params: Record<string, unknown> = {};
    for (const field of model?.params ?? []) {
      if (field.default !== undefined) params[field.name] = field.default;
    }
    const inst: EquipmentInstance = { id, model: newModel, params, signals: {} };
    setEquipment([...equipment, inst]);
    setUnsavedNewEquipment(true);
    setNewId('');
    setNewModel('');
    selectEquipmentInstance(inst);
  }

  async function doAssign(learn: boolean): Promise<void> {
    if (learnDialog === null) return;
    const { tag, equipment: eqId, role } = learnDialog;
    setLearnDialog(null);
    try {
      if (learn) await api.learnRoleOverride(lastToken(tag), role);
      await api.updateTag(tag, eqId, role);
      setAssignMessage(t(lang, 'designer.assignDone'));
      setSuggestData(await api.suggest());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (loading) {
    return <p data-testid="designer-loading">{t(lang, 'designer.loading')}</p>;
  }
  if (error !== null) {
    return (
      <p data-testid="designer-error">
        {t(lang, 'designer.error')}: {error}
      </p>
    );
  }

  const suggestions = suggestData?.suggestions ?? [];
  const visible = filterSuggestions(suggestions, statusFilter);
  const stats = suggestData?.stats;
  const blocked = applyError === null ? [] : blockedEquipmentIds(applyError.diagnostics ?? []);
  const selectedSug = suggestions.find((s) => s.equipmentId === selectedSuggestion) ?? null;

  return (
    <section aria-label={t(lang, 'designer.title')} className="flex flex-col gap-3 p-4">
      <h2 className={pageTitleClassName}>{t(lang, 'designer.title')}</h2>
      {stats !== undefined && (
        <p data-testid="designer-stats" className="text-sm text-muted">
          {String(stats.totalTags)} {t(lang, 'designer.tags')} · {String(stats.assignedTags)}{' '}
          {t(lang, 'designer.assigned')} · {String(stats.confident)}{' '}
          {t(lang, 'designer.confident')} · {String(stats.review)} {t(lang, 'designer.review')} ·{' '}
          {String(stats.unmatched)} {t(lang, 'designer.unmatched')}
        </p>
      )}
      <div role="tablist" aria-label={t(lang, 'designer.title')} className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-2 p-1">
        <Button variant={tab === 'suggestions' ? 'secondary' : 'ghost'} role="tab" aria-selected={tab === 'suggestions'} data-testid="designer-tab-suggestions" onClick={() => { setTab('suggestions'); }}>
          {t(lang, 'designer.tab.suggestions')}
        </Button>{' '}
        <Button variant={tab === 'equipment' ? 'secondary' : 'ghost'} role="tab" aria-selected={tab === 'equipment'} data-testid="designer-tab-equipment" onClick={() => { setTab('equipment'); }}>
          {t(lang, 'designer.tab.equipment')}
        </Button>{' '}
        <Button variant={tab === 'unassigned' ? 'secondary' : 'ghost'} role="tab" aria-selected={tab === 'unassigned'} data-testid="designer-tab-unassigned" onClick={() => { setTab('unassigned'); }}>
          {t(lang, 'designer.tab.unassigned')}
        </Button>{' '}
        <Button variant={tab === 'params' ? 'secondary' : 'ghost'} role="tab" aria-selected={tab === 'params'} data-testid="designer-tab-params" onClick={() => { setTab('params'); }}>
          {t(lang, 'designer.tab.params')}
        </Button>
      </div>

      {tab === 'suggestions' && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <div className={toolbarClassName}>
          <label className={labelClassName} htmlFor="designer-filter-status">
            {t(lang, 'designer.filterStatus')}:{' '}
            <select className={selectClassName}
              id="designer-filter-status"
              data-testid="designer-filter-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | Suggestion['status']);
              }}
            >
              <option value="">{t(lang, 'designer.all')}</option>
              <option value="confident">{t(lang, 'designer.confident')}</option>
              <option value="review">{t(lang, 'designer.review')}</option>
              <option value="unmatched">{t(lang, 'designer.unmatched')}</option>
            </select>
          </label>{' '}
          <Button variant="primary"
            data-testid="designer-accept-confident"
            disabled={applyBusy}
            onClick={() => {
              void acceptConfident();
            }}
          >
            {t(lang, 'designer.acceptConfident')}
          </Button>
          </div>
          {applyResult !== null && (
            <p data-testid="designer-apply-result">
              {t(lang, 'designer.applyResult')}: {String(applyResult.applied.length)} ·{' '}
              {applyResult.filesWritten.join(', ')}
              {applyResult.autoFilled.length > 0 &&
                ` · ${String(applyResult.autoFilled.length)} ${t(lang, 'designer.autoFilled')}`}
            </p>
          )}
          {applyResult !== null && (
            <p data-testid="designer-restart-banner">{t(lang, 'import.restartBanner')}</p>
          )}
          {applyError !== null && (
            <div data-testid="designer-apply-diagnostics">
              <p>
                {t(lang, 'designer.applyFailed')}: {applyError.message}
              </p>
              <ul>
                {(applyError.diagnostics ?? []).map((d, i) => (
                  <li key={i}>{diagText(d)}</li>
                ))}
              </ul>
              {blocked.length > 0 && (
                <Button
                  data-testid="designer-apply-rest"
                  disabled={applyBusy}
                  onClick={() => {
                    void applyRest();
                  }}
                >
                  {t(lang, 'designer.applyRest')} ({String(blocked.length)} bị chặn:{' '}
                  {blocked.join(', ')})
                </Button>
              )}
            </div>
          )}
          {visible.length === 0 ? (
            <p className="mt-2 text-muted">{t(lang, 'designer.noSuggestions')}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {visible.map((s) => (
                <li key={s.equipmentId}>
                  <button
                    data-testid={`suggestion-${s.equipmentId}`}
                    onClick={() => {
                      setSelectedSuggestion(s.equipmentId);
                    }}
                    type="button"
                    aria-pressed={selectedSuggestion === s.equipmentId}
                    className={`${rowButtonClassName} ${selectedSuggestion === s.equipmentId ? rowButtonSelectedClassName : ''}`}
                  >
                    {s.equipmentId} — {s.model} — {s.status} —{' '}
                    {String(Math.round(s.confidence * 100))}% — {String(s.signals.length)}{' '}
                    {t(lang, 'designer.signals')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selectedSug !== null && (
            <div data-testid="suggestion-detail" className="mt-3 rounded-lg border border-line bg-surface-2 p-3">
              <h3 className={sectionTitleClassName}>
                {selectedSug.equipmentId} — {selectedSug.model}
              </h3>
              <p>
                {t(lang, 'designer.confidence')}: {String(Math.round(selectedSug.confidence * 100))}
                % · {selectedSug.status}
              </p>
              {selectedSug.modelCandidates !== undefined && (
                <p>
                  {t(lang, 'designer.candidates')}:{' '}
                  {selectedSug.modelCandidates
                    .map((c) => `${c.model} ${String(Math.round(c.score * 100))}%`)
                    .join(', ')}
                </p>
              )}
              {selectedSug.missingRequiredRoles.length > 0 && (
                <p>
                  {t(lang, 'designer.missingRoles')}:{' '}
                  {selectedSug.missingRequiredRoles.join(', ')}
                </p>
              )}
              {selectedSug.unusedOptionalRoles.length > 0 && (
                <p>
                  {t(lang, 'designer.unusedRoles')}: {selectedSug.unusedOptionalRoles.join(', ')}
                </p>
              )}
              <div className={`${legacyTableWrapClass} mt-2`} tabIndex={0} role="region" aria-label={t(lang, 'designer.signals')}>
              <table className={legacyTableClass}>
                <thead>
                  <tr>
                    <th className={legacyThClass}>{t(lang, 'designer.tag')}</th>
                    <th className={legacyThClass}>{t(lang, 'designer.role')}</th>
                    <th className={legacyThClass}>{t(lang, 'designer.confidence')}</th>
                    <th className={legacyThClass}>{t(lang, 'designer.reasons')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedSug.signals.map((sig) => (
                    <tr key={sig.tag} className={legacyRowClass}>
                      <td className={legacyTdClass}>{sig.tag}</td>
                      <td className={legacyTdClass}>{sig.role}</td>
                      <td className={legacyTdClass}>{String(Math.round(sig.confidence * 100))}%</td>
                      <td className={legacyTdClass}>{sig.reasons.join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'equipment' && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <ul className="flex flex-col gap-1">
            {equipment.map((inst) => (
              <li key={inst.id}>
                <button
                  data-testid={`equipment-${inst.id}`}
                  onClick={() => {
                    void (async () => {
                      if (plantDirty && inst.id !== selectedEquipment) {
                        if (!(await confirmDiscardLeave())) return;
                        setUnsavedNewEquipment(false);
                      }
                      selectEquipmentInstance(inst);
                    })();
                  }}
                  type="button"
                  aria-pressed={selectedEquipment === inst.id}
                  className={`${rowButtonClassName} ${selectedEquipment === inst.id ? rowButtonSelectedClassName : ''}`}
                >
                  {inst.id} — {inst.model}
                </button>
              </li>
            ))}
          </ul>
          <div className={`${toolbarClassName} mt-3 border-t border-line pt-3`}>
            <label className={labelClassName} htmlFor="equipment-add-id">
              {t(lang, 'designer.newId')}
            </label>
            <input className={inputClassName}
              id="equipment-add-id"
              data-testid="equipment-add-id"
              placeholder={t(lang, 'designer.newId')}
              value={newId}
              onChange={(e) => {
                setNewId(e.target.value);
              }}
            />{' '}
            <label className={labelClassName} htmlFor="equipment-add-model">
              {t(lang, 'designer.selectModel')}
            </label>
            <select className={selectClassName}
              id="equipment-add-model"
              data-testid="equipment-add-model"
              value={newModel}
              onChange={(e) => {
                setNewModel(e.target.value);
              }}
            >
              <option value="">{t(lang, 'designer.selectModel')}</option>
              {models.map((m) => (
                <option key={m.model} value={m.model}>
                  {m.model}
                </option>
              ))}
            </select>{' '}
            <Button
              data-testid="equipment-add"
              onClick={() => {
                addEquipment();
              }}
            >
              {t(lang, 'designer.addEquipment')}
            </Button>
          </div>
          {selectedInstance !== null && selectedModel !== undefined && (
            <div data-testid="equipment-params" className="mt-3 rounded-lg border border-line bg-surface-2 p-3">
              <h3 className={sectionTitleClassName}>
                {selectedInstance.id} — {selectedInstance.model}
              </h3>
              <h4 className={sectionTitleClassName}>{t(lang, 'designer.params')}</h4>
              {selectedModel.params.map((field: ParamField) => (
                <div key={field.name}>
                  <label className={labelClassName}>
                    {field.name}
                    {field.description !== undefined ? ` — ${field.description}` : ''}
                    {': '}
                    {isScalarParam(field) ? (
                      field.enum !== undefined ? (
                        <select className={selectClassName}
                          data-testid={`param-${field.name}`}
                          value={paramDraft[field.name] ?? formatParamValue(field.default)}
                          onChange={(e) => {
                            setParamDraft({ ...paramDraft, [field.name]: e.target.value });
                          }}
                        >
                          {field.enum.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'boolean' ? (
                        <select className={selectClassName}
                          data-testid={`param-${field.name}`}
                          value={paramDraft[field.name] ?? formatParamValue(field.default)}
                          onChange={(e) => {
                            setParamDraft({ ...paramDraft, [field.name]: e.target.value });
                          }}
                        >
                          <option value="true">true</option>
                          <option value="false">false</option>
                        </select>
                      ) : (
                        <input className={inputClassName}
                          data-testid={`param-${field.name}`}
                          value={paramDraft[field.name] ?? formatParamValue(field.default)}
                          onChange={(e) => {
                            setParamDraft({ ...paramDraft, [field.name]: e.target.value });
                          }}
                        />
                      )
                    ) : (
                      <code>
                        {formatParamValue(selectedInstance.params?.[field.name])} (
                        {t(lang, 'designer.readOnly')})
                      </code>
                    )}
                  </label>
                  {paramErrors[field.name] !== undefined && (
                    <span data-testid={`param-error-${field.name}`}>
                      {' '}
                      {paramErrors[field.name]}
                    </span>
                  )}
                </div>
              ))}
              <h4 className={sectionTitleClassName}>{t(lang, 'designer.signals')}</h4>
              {selectedModel.roles.map((role) => (
                <div key={role.role}>
                  <label className={labelClassName}>
                    {role.role}:{' '}
                    <input className={inputClassName}
                      data-testid={`signal-${role.role}`}
                      list="designer-tag-list"
                      value={signalDraft[role.role] ?? ''}
                      onChange={(e) => {
                        setSignalDraft({ ...signalDraft, [role.role]: e.target.value });
                      }}
                    />
                  </label>
                </div>
              ))}
              <datalist id="designer-tag-list">
                {tags.map((tg) => (
                  <option key={tg.name} value={tg.name} />
                ))}
              </datalist>
              <Button variant="primary"
                data-testid="equipment-save"
                onClick={() => {
                  void saveEquipment();
                }}
              >
                {t(lang, 'designer.save')}
              </Button>
              {saveMessage !== null && <p data-testid="equipment-saved">{saveMessage}</p>}
              {saveError !== null && (
                <div data-testid="equipment-save-diagnostics">
                  <p>
                    {saveError.message}
                  </p>
                  <ul>
                    {(saveError.diagnostics ?? []).map((d, i) => (
                      <li key={i}>{diagText(d)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'unassigned' && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          {assignMessage !== null && <p data-testid="assign-done">{assignMessage}</p>}
          {(suggestData?.unassignedTags ?? []).length === 0 ? (
            <p>{t(lang, 'designer.noUnassigned')}</p>
          ) : (
            <ul>
              {(suggestData?.unassignedTags ?? []).map((u) => {
                const eqId = assignEquipment[u.tag] ?? '';
                const model = eqId === '' ? undefined : modelOfEquipment.get(eqId);
                const roles = model === undefined ? [] : (modelsById.get(model)?.roles ?? []);
                const role = assignRole[u.tag] ?? '';
                return (
                  <li key={u.tag} data-testid={`unassigned-${u.tag}`} className="flex flex-wrap items-center gap-2 border-b border-line py-2">
                    <span>
                      {u.tag} — {u.reasons.join('; ')}
                    </span>{' '}
                    <select className={selectClassName}
                      data-testid={`assign-equipment-${u.tag}`}
                      aria-label={`${t(lang, 'designer.chooseEquipment')} ${u.tag}`}
                      value={eqId}
                      onChange={(e) => {
                        setAssignEquipment({ ...assignEquipment, [u.tag]: e.target.value });
                        setAssignRole({ ...assignRole, [u.tag]: '' });
                      }}
                    >
                      <option value="">{t(lang, 'designer.chooseEquipment')}</option>
                      {[...modelOfEquipment.keys()].sort().map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>{' '}
                    <select className={selectClassName}
                      data-testid={`assign-role-${u.tag}`}
                      aria-label={`${t(lang, 'designer.chooseRole')} ${u.tag}`}
                      value={role}
                      disabled={roles.length === 0}
                      onChange={(e) => {
                        setAssignRole({ ...assignRole, [u.tag]: e.target.value });
                      }}
                    >
                      <option value="">{t(lang, 'designer.chooseRole')}</option>
                      {roles.map((r) => (
                        <option key={r.role} value={r.role}>
                          {r.role}
                        </option>
                      ))}
                    </select>{' '}
                    <Button
                      data-testid={`assign-${u.tag}`}
                      disabled={eqId === '' || role === ''}
                      onClick={() => {
                        setLearnDialog({ tag: u.tag, equipment: eqId, role });
                      }}
                    >
                      {t(lang, 'designer.assign')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {learnDialog !== null && (
            <div data-testid="learn-dialog" role="dialog" aria-label={t(lang, 'designer.learnTitle')} className="mt-3 rounded-xl border border-line bg-surface p-4 shadow-sm">
              <p>
                {t(lang, 'designer.learnTitle')} Token `{lastToken(learnDialog.tag)}` → role `
                {learnDialog.role}`
              </p>
              <Button variant="primary"
                data-testid="learn-confirm"
                onClick={() => {
                  void doAssign(true);
                }}
              >
                {t(lang, 'designer.learnConfirm')}
              </Button>{' '}
              <Button variant="ghost"
                data-testid="learn-skip"
                onClick={() => {
                  void doAssign(false);
                }}
              >
                {t(lang, 'designer.learnSkip')}
              </Button>
            </div>
          )}
        </div>
      )}

      {tab === 'params' && (
        <EquipmentParamsBulk
          lang={lang}
          models={models}
          equipment={equipment}
          onSaved={() => {
            void api.getEquipment().then((fresh) => {
              setEquipment(fresh);
              syncDraftsIfClean(fresh);
            });
          }}
        />
      )}
    </section>
  );
}
