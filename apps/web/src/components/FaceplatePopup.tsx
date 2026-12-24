// Popup faceplate dùng chung — @vcs/web (P6.4.5 HM-04, Q1–Q3=A).
// Mở từ click symbol HMI / chuột phải Watch / trang danh sách. Trạng
// thái icon+chữ, hiển thị role đã bind (chưa gán hiện rõ), lệnh MEM
// confirm 2 bước khi nguy hiểm, khóa kèm lý do, mini trend từ history
// API. Lệnh qua WS tag.write nguồn hmi + khối faceplate để server đối
// chiếu (journal + operator log + audit equipment/command).
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deriveFaceplateStatus,
  faceplateTrendPens,
  validateFaceplateCommand,
  type HmiColor,
  type HmiTrendPen,
  type ResolvedFaceplate,
  type TrendPoint,
} from '@vcs/hmi';
import type { TagValue } from '@vcs/schemas';
import { fetchFaceplate } from '../api/faceplates.js';
import { fetchHistory, fetchTrendsConfig } from '../api/trends.js';
import { t, type Lang } from '../i18n/index.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { shellCommand } from '../shell/shell-connection.js';
import { useSharedSelectionStore } from '../selection/selection-store.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { TrendChart } from './TrendChart.js';

export interface FaceplatePopupProps {
  equipmentId: string;
  lang: Lang;
  projectId: string;
  onClose: () => void;
  navigate: (path: string) => void;
}

const PEN_COLORS: HmiColor[] = ['token:accent', 'token:run', 'token:warn', 'token:fault', 'token:muted'];
const TONE_CLASS: Record<string, string> = {
  run: 'text-run', stop: 'text-muted', fault: 'text-fault', warn: 'text-warn', unknown: 'text-muted',
};
const TONE_ICON: Record<string, string> = {
  run: '●', stop: '○', fault: '▲', warn: '◆', unknown: '?',
};

export function FaceplatePopup(props: FaceplatePopupProps) {
  const { lang, equipmentId } = props;
  const defs = useRunStore((s) => s.defs);
  const values = useRunStore((s) => s.values);
  const connection = useShellStore((s) => s.connection);
  const connected = connection === 'connected';
  const [faceplate, setFaceplate] = useState<ResolvedFaceplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [armedReadyId, setArmedReadyId] = useState<string | null>(null);
  const [setpointText, setSetpointText] = useState('');
  const [trend, setTrend] = useState<{ fromMs: number; toMs: number; points: Record<string, TrendPoint[]> } | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => subscribeRunTags(), []);
  // Selection dùng chung (P6.6.3 Q1): mở faceplate/HMI thiết bị ->
  // twin chọn node khớp thiết bị, Watch tô sáng tag thiết bị. Chỉ
  // trạng thái xem client, không ghi tag/journal.
  useEffect(() => {
    useSharedSelectionStore
      .getState()
      .setSelection({ equipmentId }, 'faceplate');
  }, [equipmentId]);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => {
    let alive = true;
    fetchFaceplate(equipmentId)
      .then((r) => { if (alive) setFaceplate(r.faceplate); })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => { alive = false; };
  }, [equipmentId]);

  // Arm confirm: sẵn sàng sau 300 ms (timer ép re-render — sim pause
  // không có tick giá trị thì nút không kẹt disabled), hết hạn 3 s.
  useEffect(() => {
    if (armedId === null) { setArmedReadyId(null); return; }
    const ready = setTimeout(() => { setArmedReadyId(armedId); }, 300);
    const expiry = setTimeout(() => { setArmedId(null); }, 3000);
    return () => { clearTimeout(ready); clearTimeout(expiry); };
  }, [armedId]);

  const valuesByTag = useMemo(() => {
    const out = new Map<string, TagValue>();
    defs.forEach((def, i) => {
      const v = values[i];
      if (v !== undefined) out.set(def.name, v);
    });
    return out;
  }, [defs, values]);

  const pens = useMemo(() => (faceplate === null ? [] : faceplateTrendPens(faceplate)), [faceplate]);

  // Mini/popup trend: poll history 2 s, cửa sổ 5 phút lùi từ mẫu mới nhất.
  useEffect(() => {
    if (pens.length === 0) return;
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const cfg = await fetchTrendsConfig();
        const toMs = Math.max(0, cfg.stats.maxSimMs ?? 0);
        const fromMs = Math.max(0, toMs - 300_000);
        const result = await fetchHistory({
          tags: pens.map((p) => p.tag), fromMs, toMs, maxPoints: 500, method: 'lttb',
        });
        if (!alive) return;
        const points: Record<string, TrendPoint[]> = {};
        for (const pen of pens) {
          points[pen.id] = result.series.find((s) => s.tag === pen.tag)?.points ?? [];
        }
        setTrend({ fromMs, toMs: Math.max(toMs, fromMs + 1), points });
      } catch {
        // Giữ đường cũ; mất API lộ ở banner kết nối shell.
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [pens]);

  const status = useMemo(() => {
    if (faceplate === null) return null;
    const byRole: Record<string, TagValue> = {};
    for (const display of faceplate.displays) {
      if (display.tag === undefined) continue;
      const v = valuesByTag.get(display.tag);
      if (v !== undefined) byRole[display.role] = v;
    }
    // Group: suy running từ runFb thành viên khi chưa bind role nhóm.
    if (faceplate.kind === 'group' && byRole['running'] === undefined && faceplate.members.length > 0) {
      // Giá trị thành viên đọc qua tag runFb trong defs equipment/role.
      const memberRun = defs.filter(
        (d) => d.equipment !== undefined && faceplate.members.includes(d.equipment) && d.role === 'runFb',
      );
      if (memberRun.length > 0) {
        byRole['running'] = memberRun.some((d) => valuesByTag.get(d.name) === true);
      }
    }
    return deriveFaceplateStatus(faceplate, byRole);
  }, [faceplate, valuesByTag, defs]);

  const fire = (commandId: string, value: TagValue | undefined, confirm: boolean): void => {
    if (faceplate === null) return;
    const checked = validateFaceplateCommand(faceplate, commandId, value, confirm);
    if (!checked.ok) {
      setError(checked.diagnostics[0]?.message ?? commandId);
      return;
    }
    const write = checked.writes[0];
    if (write === undefined) return;
    setError(null);
    void shellCommand('tag.write', {
      name: write.tag,
      value: write.value,
      ...(write.pulseMs !== undefined ? { pulseMs: write.pulseMs } : {}),
      screenId: `faceplate-${faceplate.kind}`,
      faceplate: { equipment: faceplate.equipmentId, command: commandId, confirm },
    }).then(() => {
      setNotice(t(lang, 'hmi.faceplate.sent'));
    }).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  };

  const chartPens: HmiTrendPen[] = pens.map((pen, i) => ({
    id: pen.id,
    tag: pen.tag,
    label: `${pen.label[lang]} (${pen.tag})`,
    color: PEN_COLORS[i % PEN_COLORS.length] ?? 'token:accent',
    axis: { kind: 'auto' },
    style: pen.valueKind === 'bool' ? 'step' : 'line',
    ...(pen.unit !== undefined ? { unit: pen.unit } : {}),
  }));
  const hasTrendPoints = trend !== null
    && Object.values(trend.points).some((points) => points.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={props.onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') props.onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${t(lang, 'hmi.faceplate.title')} ${equipmentId}`}
        data-testid="faceplate-popup"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-line bg-surface p-4 shadow"
        onClick={(e) => { e.stopPropagation(); }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold" data-testid="faceplate-title">
              {faceplate === null ? equipmentId : `${faceplate.title} · ${faceplate.templateTitle[lang]}`}
            </h2>
            {faceplate !== null && (
              <p className="text-sm text-muted">
                {faceplate.equipmentId} · {faceplate.model}
                {faceplate.members.length > 0 ? ` · ${faceplate.members.join(', ')}` : ''}
              </p>
            )}
            {status !== null && (
              <p className={`mt-1 font-semibold ${TONE_CLASS[status.tone] ?? ''}`} data-testid="faceplate-status">
                <span aria-hidden="true">{TONE_ICON[status.tone]} </span>
                {status.label[lang]}
              </p>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            className={buttonClassName()}
            data-testid="faceplate-close"
            onClick={props.onClose}
          >
            {t(lang, 'hmi.faceplate.close')}
          </button>
        </div>

        {!connected && (
          <div className="mt-3"><Alert level="warning" lang={lang}>{t(lang, 'hmi.faceplate.disconnected')}</Alert></div>
        )}
        {error !== null && (
          <div className="mt-3"><Alert level="error" lang={lang} code="HMI-E009">{error}</Alert></div>
        )}
        {notice !== null && <p className="mt-3 text-sm" data-testid="faceplate-notice">{notice}</p>}
        {faceplate === null && error === null && <p className="mt-4">{t(lang, 'hmi.faceplate.loading')}</p>}

        {faceplate !== null && (
          <>
            {faceplate.readOnly && (
              <div className="mt-3" data-testid="faceplate-readonly">
                <Alert level="warning" lang={lang}>{t(lang, 'hmi.faceplate.readOnly')}</Alert>
              </div>
            )}
            <table className="mt-4 w-full text-sm" data-testid="faceplate-displays">
              <tbody>
                {faceplate.displays.map((display) => {
                  const v = display.tag === undefined ? undefined : valuesByTag.get(display.tag);
                  return (
                    <tr key={display.role} className="border-b border-line">
                      <th className="py-1 pr-3 text-left font-medium">{display.label[lang]}</th>
                      <td className="py-1 pr-3" data-testid={`faceplate-display-${display.role}`}>
                        {display.tag === undefined
                          ? t(lang, 'hmi.faceplate.unbound').replace('{role}', display.role)
                          : v === undefined
                            ? '?'
                            : typeof v === 'boolean'
                              ? (v ? t(lang, 'hmi.faceplate.on') : t(lang, 'hmi.faceplate.off'))
                              : `${String(v)}${display.unit !== undefined ? ` ${display.unit}` : ''}`}
                      </td>
                      <td className="py-1 text-muted">{display.tag ?? display.role}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {(faceplate.alarmLimits.hiHi !== undefined || faceplate.alarmLimits.hi !== undefined
              || faceplate.alarmLimits.lo !== undefined || faceplate.alarmLimits.loLo !== undefined) && (
              <p className="mt-2 text-sm text-muted" data-testid="faceplate-limits">
                {t(lang, 'hmi.faceplate.limits')}:{' '}
                {(['hiHi', 'hi', 'lo', 'loLo'] as const)
                  .filter((k) => faceplate.alarmLimits[k] !== undefined)
                  .map((k) => `${k}=${String(faceplate.alarmLimits[k])}`)
                  .join(' · ')}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2" data-testid="faceplate-commands">
              {faceplate.commands.filter((c) => c.kind !== 'numeric').map((command) => {
                const armed = armedId === command.id;
                const armedReady = armed && armedReadyId === command.id;
                return (
                  <span key={command.id} className="flex flex-col gap-1">
                    <button
                      type="button"
                      className={buttonClassName()}
                      data-testid={`faceplate-cmd-${command.id}`}
                      disabled={!command.enabled || !connected || (command.dangerous && armed && !armedReady)}
                      title={command.reasonText?.[lang] ?? command.tag ?? ''}
                      onClick={() => {
                        if (command.dangerous && !armed) {
                          setArmedId(command.id);
                          return;
                        }
                        if (command.dangerous && !armedReady) return;
                        setArmedId(null);
                        fire(command.id, undefined, command.dangerous);
                      }}
                    >
                      {armed ? t(lang, 'hmi.confirm.sure') : command.label[lang]}
                    </button>
                    {!command.enabled && command.reasonText !== undefined && (
                      <span className="max-w-56 text-xs text-muted" data-testid={`faceplate-reason-${command.id}`}>
                        {command.reasonText[lang]}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>

            {faceplate.commands.filter((c) => c.kind === 'numeric').map((command) => {
              const armed = armedId === command.id;
              const armedReady = armed && armedReadyId === command.id;
              return (
                <form
                  key={command.id}
                  className="mt-3 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (setpointText.trim() === '' || !Number.isFinite(Number(setpointText))) {
                      setError(t(lang, 'hmi.faceplate.setpointInvalid'));
                      return;
                    }
                    if (command.dangerous && !armed) {
                      setArmedId(command.id);
                      return;
                    }
                    if (command.dangerous && !armedReady) return;
                    setArmedId(null);
                    fire(command.id, Number(setpointText), command.dangerous);
                  }}
                >
                  <label className="flex flex-col gap-1 text-sm">
                    {command.label[lang]}
                    {command.min !== undefined && command.max !== undefined
                      ? ` (${String(command.min)}–${String(command.max)}${command.unit !== undefined ? ` ${command.unit}` : ''})`
                      : ` (${t(lang, 'hmi.faceplate.noRange')})`}
                    <input
                      className={inputClassName}
                      data-testid={`faceplate-setpoint-${command.id}`}
                      inputMode="decimal"
                      value={setpointText}
                      disabled={!command.enabled || !connected}
                      onChange={(e) => { setSetpointText(e.target.value); }}
                    />
                  </label>
                  <button
                    type="submit"
                    className={buttonClassName()}
                    data-testid={`faceplate-cmd-${command.id}`}
                    disabled={!command.enabled || !connected || (command.dangerous && armed && !armedReady)}
                    title={command.reasonText?.[lang] ?? command.tag ?? ''}
                  >
                    {armed ? t(lang, 'hmi.confirm.sure') : t(lang, 'hmi.faceplate.apply')}
                  </button>
                  {!command.enabled && command.reasonText !== undefined && (
                    <span className="text-xs text-muted" data-testid={`faceplate-reason-${command.id}`}>
                      {command.reasonText[lang]}
                    </span>
                  )}
                </form>
              );
            })}

            <div className="mt-5" data-testid="faceplate-trend">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{t(lang, 'hmi.faceplate.trend')}</h3>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="faceplate-open-trends"
                  onClick={() => { props.navigate(`/p/${props.projectId}/hmi/trends`); }}
                >
                  {t(lang, 'hmi.faceplate.openTrends')}
                </button>
              </div>
              {chartPens.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{t(lang, 'hmi.faceplate.noTrendPens')}</p>
              ) : trend !== null && hasTrendPoints ? (
                <>
                  <TrendChart
                    pens={chartPens}
                    pointsByPenId={trend.points}
                    fromMs={trend.fromMs}
                    toMs={trend.toMs}
                    cursorMs={null}
                    height={220}
                    testId="faceplate-trend-chart"
                  />
                  <p className="mt-1 text-sm text-muted">
                    {chartPens.map((pen) => pen.label).join(' · ')}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted" data-testid="faceplate-trend-empty">
                  {t(lang, 'hmi.faceplate.trendEmpty')} {chartPens.map((pen) => pen.label).join(' · ')}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
