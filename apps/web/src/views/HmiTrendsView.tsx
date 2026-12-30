// Trend HMI — @vcs/web (P6.4.4 HM-03): live/lịch sử/ghim, con trỏ,
// phóng thu cửa sổ, sửa pen + retention (engineer), xuất CSV/PNG
// (engineer/witness/instructor), xóa lịch sử tường minh (engineer).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  COLOR_TOKENS,
  computeTrendRanges,
  tokenColorVar,
  type HmiColor,
  type HmiTrendPen,
  type TrendPoint,
  type TrendsFile,
} from '@vcs/hmi';
import {
  deleteHistory,
  exportHistoryCsv,
  fetchHistory,
  fetchTagNames,
  fetchTrendsConfig,
  saveTrendsConfig,
  type TrendsConfigWire,
} from '../api/trends.js';
import { TrendChart } from '../components/TrendChart.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.js';
import { inputClassName } from '../ui/Field.js';
import { cursorValues, liveWindow } from './trend-core.js';
import { useDirtyGuard } from '../router/router-react.js';
import { confirmDiscardLeave } from '../router/dirty-guard.js';

type Mode = 'live' | 'history' | 'pinned';
const WINDOWS = [30_000, 60_000, 300_000, 900_000, 3_600_000, 86_400_000];

function windowLabel(ms: number): string {
  if (ms < 60_000) return `${String(ms / 1000)}s`;
  if (ms < 3_600_000) return `${String(ms / 60_000)}m`;
  return `${String(ms / 3_600_000)}h`;
}

export default function HmiTrendsView(props: RouteViewProps) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const role = useShellStore((s) => s.role);
  const canEdit = role !== null && can(role, 'editDefinitions');
  const canExport = role !== null && can(role, 'exportTrend');
  const canDelete = role !== null && can(role, 'deleteHistory');

  const [config, setConfig] = useState<TrendsConfigWire | null>(null);
  const [tagNames, setTagNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [trendId, setTrendId] = useState('');
  const [title, setTitle] = useState('');
  const [pens, setPens] = useState<HmiTrendPen[]>([]);
  const [windowMs, setWindowMs] = useState(300_000);
  const [mode, setMode] = useState<Mode>('live');
  const [fromMs, setFromMs] = useState(0);
  const [toMs, setToMs] = useState(0);
  const [epoch, setEpoch] = useState<number | undefined>(undefined);
  const [method, setMethod] = useState<'lttb' | 'minmax'>('lttb');
  const [pointsByPenId, setPointsByPenId] = useState<Record<string, TrendPoint[]>>({});
  const [downsampled, setDownsampled] = useState(false);
  const [cursorMs, setCursorMs] = useState<number | null>(null);
  const [sampleMs, setSampleMs] = useState(1000);
  const [maxAgeMs, setMaxAgeMs] = useState('');
  const [maxPoints, setMaxPoints] = useState('');
  const [deleteBeforeMs, setDeleteBeforeMs] = useState('');
  const [deleteByRetention, setDeleteByRetention] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  const tagPens = useMemo(() => pens.filter((p) => p.tag !== undefined), [pens]);
  const hasPoints = useMemo(
    () => Object.values(pointsByPenId).some((points) => points.length > 0),
    [pointsByPenId],
  );

  const applyConfig = useCallback((cfg: TrendsConfigWire, selectFirst: boolean) => {
    setConfig(cfg);
    setSampleMs(cfg.file.retention.sampleMs);
    setMaxAgeMs(cfg.file.retention.maxAgeMs === null ? '' : String(cfg.file.retention.maxAgeMs));
    setMaxPoints(
      cfg.file.retention.maxPointsPerTag === null
        ? ''
        : String(cfg.file.retention.maxPointsPerTag),
    );
    if (selectFirst) {
      const first = cfg.file.trends[0];
      if (first !== undefined) {
        setTrendId(first.id);
        setTitle(first.title);
        setPens(first.pens);
        setWindowMs(first.windowMs);
      }
    }
  }, []);

  const loadConfig = useCallback(
    async (selectFirst: boolean) => {
      try {
        const [cfg, names] = await Promise.all([
          fetchTrendsConfig(),
          fetchTagNames().catch(() => [] as string[]),
        ]);
        setTagNames(names);
        applyConfig(cfg, selectFirst);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [applyConfig],
  );

  useEffect(() => {
    void loadConfig(true);
  }, [loadConfig]);

  const query = useCallback(
    async (from: number, to: number, epochArg: number | undefined) => {
      if (tagPens.length === 0) {
        setPointsByPenId({});
        return;
      }
      const result = await fetchHistory({
        tags: tagPens.map((p) => p.tag as string),
        fromMs: from,
        toMs: Math.max(from, to),
        maxPoints: 1000,
        method,
        epoch: epochArg,
      });
      const byPen: Record<string, TrendPoint[]> = {};
      let anyDown = false;
      for (const pen of tagPens) {
        const series = result.series.find((s) => s.tag === pen.tag);
        byPen[pen.id] = series?.points ?? [];
        if (series?.downsampled === true) anyDown = true;
      }
      setPointsByPenId(byPen);
      setDownsampled(anyDown);
      if (epochArg === undefined && result.epoch !== null) setEpoch(result.epoch);
    },
    [tagPens, method],
  );

  // Live: poll 2s, cửa sổ cuộn theo mẫu mới nhất của epoch hiện hành.
  useEffect(() => {
    if (mode !== 'live' || config === null) return;
    let alive = true;
    const tick = async (): Promise<void> => {
      try {
        const cfg = await fetchTrendsConfig();
        if (!alive) return;
        // Poll live chỉ làm tươi stats/epoch: giữ file+etag đang sửa
        // dở, nếu không etag tự làm tươi sau lưng người sửa và PUT
        // ghi đè thay đổi của engineer khác không còn 409 (gate P6.4.4).
        setConfig((prev) =>
          prev === null ? cfg : { ...cfg, file: prev.file, etag: prev.etag },
        );
        const win = liveWindow(cfg.stats.maxSimMs, windowMs);
        setFromMs(win.fromMs);
        setToMs(win.toMs);
        await query(win.fromMs, win.toMs, undefined);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [mode, config === null, windowMs, query]);

  // Dirty guard (OQ-712): form trend/retention khác cấu hình đã lưu.
  const savedTrend = config?.file.trends.find((trend) => trend.id === trendId);
  const trendFormDirty =
    config !== null &&
    (savedTrend === undefined
      ? title !== '' || pens.length > 0
      : title !== savedTrend.title ||
        windowMs !== savedTrend.windowMs ||
        JSON.stringify(pens) !== JSON.stringify(savedTrend.pens));
  const retentionDirty =
    config !== null &&
    (sampleMs !== config.file.retention.sampleMs ||
      maxAgeMs !== (config.file.retention.maxAgeMs === null ? '' : String(config.file.retention.maxAgeMs)) ||
      maxPoints !==
        (config.file.retention.maxPointsPerTag === null
          ? ''
          : String(config.file.retention.maxPointsPerTag)));
  useDirtyGuard('hmi-trends', trendFormDirty || retentionDirty);

  const selectTrend = (id: string): void => {
    const found = config?.file.trends.find((trend) => trend.id === id);
    setTrendId(id);
    if (found !== undefined) {
      setTitle(found.title);
      setPens(found.pens);
      setWindowMs(found.windowMs);
    }
  };

  const updatePen = (index: number, patch: Partial<HmiTrendPen>): void => {
    setPens((prev) => prev.map((pen, i) => (i === index ? { ...pen, ...patch } : pen)));
  };

  const addPen = (): void => {
    const tag = tagNames.find((name) => !pens.some((p) => p.tag === name)) ?? tagNames[0] ?? '';
    if (tag === '' || pens.length >= 8) return;
    setPens((prev) => [
      ...prev,
      {
        // Id duy nhất kể cả sau khi xóa pen giữa (gate P6.4.4).
        id: `pen${String(
          Math.max(0, ...prev.map((p) => Number(/^pen(\d+)$/.exec(p.id)?.[1] ?? 0))) + 1,
        )}`,
        tag,
        label: tag,
        color: COLOR_TOKENS[prev.length % COLOR_TOKENS.length] as HmiColor,
        axis: { kind: 'auto' },
        style: 'line',
      },
    ]);
  };

  const save = async (): Promise<void> => {
    if (config === null) return;
    setError(null);
    setNotice(null);
    const id = trendId.trim();
    const file: TrendsFile = {
      schemaVersion: 1,
      retention: {
        sampleMs,
        maxAgeMs: maxAgeMs.trim() === '' ? null : Number(maxAgeMs),
        maxPointsPerTag: maxPoints.trim() === '' ? null : Number(maxPoints),
      },
      trends: [
        ...config.file.trends.filter((trend) => trend.id !== id),
        { id, title: title.trim() === '' ? id : title.trim(), windowMs, pens },
      ],
    };
    try {
      const result = await saveTrendsConfig(file, config.etag);
      applyConfig(result.config, false);
      setNotice(t(lang, 'hmi.trend.saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const doExportCsv = async (): Promise<void> => {
    setError(null);
    try {
      const out = await exportHistoryCsv({
        tags: tagPens.map((p) => p.tag as string),
        fromMs,
        toMs,
        epoch,
      });
      if (out.truncated) setNotice(t(lang, 'hmi.trend.truncated'));
      const url = URL.createObjectURL(out.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trend-history-epoch${String(epoch ?? 0)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const doExportPng = (): void => {
    // Vẽ lại từ dữ liệu đang hiện (không gửi ra ngoài): canvas 1200×520.
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 520;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const styles = getComputedStyle(document.documentElement);
    ctx.fillStyle = styles.getPropertyValue('--vcs-surface').trim();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const ranges = computeTrendRanges(pens, pointsByPenId);
    const plot = { x: 70, y: 30, w: 1100, h: 430 };
    ctx.strokeStyle = styles.getPropertyValue('--vcs-border').trim();
    ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);
    ctx.fillStyle = styles.getPropertyValue('--vcs-text').trim();
    ctx.font = '16px sans-serif';
    ctx.fillText(`${title || trendId || 'Trend'} · epoch ${String(epoch ?? '-')} · ${String(fromMs)}–${String(toMs)} ms`, plot.x, 20);
    // Kẹp đường pen trong khung plot (giá trị ngoài trục fixed không
    // vẽ tràn ra ngoài PNG).
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    for (const pen of pens) {
      const range = ranges[pen.id] ?? [0, 1];
      const points = pointsByPenId[pen.id] ?? [];
      ctx.strokeStyle = tokenColorVar(pen.color).startsWith('var(')
        ? styles.getPropertyValue(`--hmi-${pen.color.slice('token:'.length)}`).trim()
        : pen.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let prev: TrendPoint | undefined;
      for (const p of points) {
        const x = plot.x + (toMs > fromMs ? ((p.t - fromMs) / (toMs - fromMs)) * plot.w : 0);
        const y = plot.y + plot.h - ((p.v - range[0]) / (range[1] - range[0])) * plot.h;
        if (prev === undefined) ctx.moveTo(Math.max(plot.x, x), y);
        else if (pen.style === 'step') {
          const prevY = plot.y + plot.h - ((prev.v - range[0]) / (range[1] - range[0])) * plot.h;
          ctx.lineTo(x, prevY);
          ctx.lineTo(x, y);
        } else ctx.lineTo(x, y);
        prev = p;
      }
      ctx.stroke();
    }
    ctx.restore();
    canvas.toBlob((blob) => {
      if (blob === null) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trend-${trendId || 'temp'}-epoch${String(epoch ?? 0)}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const doDelete = async (): Promise<void> => {
    if (deleteReason.trim() === '') return;
    setConfirmDelete(false);
    setError(null);
    setNotice(null);
    try {
      const result = await deleteHistory({
        confirm: true,
        reason: deleteReason.trim(),
        ...(deleteByRetention
          ? { applyRetention: true }
          : { beforeSimMs: Number(deleteBeforeMs), ...(epoch !== undefined ? { epoch } : {}) }),
      });
      setNotice(`${t(lang, 'hmi.trend.deleted')}: ${String(result.deleted)}`);
      setDeleteReason('');
      await loadConfig(false);
      await query(fromMs, toMs, epoch);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const cursor = cursorMs === null ? [] : cursorValues(pens, pointsByPenId, cursorMs);

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="hmi-trends-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'hmi.trend.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.trend.subtitle')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/screens`); }}>{t(lang, 'hmi.ws.title')}</Button>
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/alarms`); }}>{t(lang, 'hmi.ws.alarms')}</Button>
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/operator-log`); }}>{t(lang, 'hmi.ws.operatorLog')}</Button>
      </div>
      {error !== null && <div className="mt-3"><Alert level="error" lang={lang}>{error}</Alert></div>}
      {notice !== null && <div className="mt-3"><Alert level="success" lang={lang}>{notice}</Alert></div>}
      {config !== null && config.diagnostics.length > 0 && (
        <div className="mt-3">
          <Alert level="warning" lang={lang}>
            {config.diagnostics.map((d) => `${d.code}: ${d.message}`).join(' · ')}
          </Alert>
        </div>
      )}
      {config === null ? (
        <p className="mt-4 text-sm text-muted">{t(lang, 'hmi.trend.loading')}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="text-sm">
              {t(lang, 'hmi.trend.select')}
              <select
                className={inputClassName} value={trendId} data-testid="trend-select"
                onChange={(e) => {
                  const nextId = e.target.value;
                  void (async () => {
                    if (trendFormDirty && nextId !== trendId && !(await confirmDiscardLeave())) {
                      return;
                    }
                    selectTrend(nextId);
                  })();
                }}
              >
                <option value="">{t(lang, 'hmi.trend.temp')}</option>
                {config.file.trends.map((trend) => (
                  <option key={trend.id} value={trend.id}>{trend.title} ({trend.id})</option>
                ))}
              </select>
            </label>
            <div className="flex gap-1" role="group" aria-label="mode">
              {(['live', 'history', 'pinned'] as Mode[]).map((m) => (
                <Button
                  key={m} lang={lang} data-testid={`trend-mode-${m}`}
                  variant={mode === m ? 'secondary' : 'ghost'}
                  aria-pressed={mode === m}
                  onClick={() => { setMode(m); }}
                >
                  {t(lang, `hmi.trend.mode.${m}`)}
                </Button>
              ))}
            </div>
            <label className="text-sm">
              {t(lang, 'hmi.trend.window')}
              <select
                className={inputClassName} value={windowMs} data-testid="trend-window"
                onChange={(e) => { setWindowMs(Number(e.target.value)); }}
              >
                {WINDOWS.map((w) => <option key={w} value={w}>{windowLabel(w)}</option>)}
              </select>
            </label>
            <label className="text-sm">
              {t(lang, 'hmi.trend.epoch')}
              <select
                className={inputClassName} value={epoch ?? ''} data-testid="trend-epoch"
                disabled={mode === 'live'}
                onChange={(e) => { setEpoch(e.target.value === '' ? undefined : Number(e.target.value)); }}
              >
                <option value="">latest</option>
                {config.epochs.map((e) => (
                  <option key={e.epoch} value={e.epoch}>{e.epoch} ({e.reason})</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t(lang, 'hmi.trend.method')}
              <select
                className={inputClassName} value={method}
                onChange={(e) => { setMethod(e.target.value as 'lttb' | 'minmax'); }}
              >
                <option value="lttb">LTTB</option>
                <option value="minmax">min-max</option>
              </select>
            </label>
            {mode !== 'live' && (
              <>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.fromMs')}
                  <input className={inputClassName} type="number" value={fromMs}
                    onChange={(e) => { setFromMs(Number(e.target.value)); }} />
                </label>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.toMs')}
                  <input className={inputClassName} type="number" value={toMs}
                    onChange={(e) => { setToMs(Number(e.target.value)); }} />
                </label>
                <Button lang={lang} data-testid="trend-query"
                  onClick={() => { void query(fromMs, toMs, epoch).catch((err: unknown) => { setError(err instanceof Error ? err.message : String(err)); }); }}>
                  {t(lang, 'hmi.trend.query')}
                </Button>
              </>
            )}
            <span className="text-sm text-muted" data-testid="trend-stats">
              {t(lang, 'hmi.trend.stats')}: {config.stats.totalSamples} · epoch {config.stats.latestEpoch ?? '-'}
              {' '}· {t(lang, 'hmi.trend.sampleMs')}: {config.file.retention.sampleMs}
            </span>
          </div>

          <div className="mt-3" ref={chartWrapRef}>
            {pens.length === 0 ? (
              <Alert level="info" lang={lang}>{t(lang, 'hmi.trend.noPens')}</Alert>
            ) : (
              <TrendChart
                pens={pens}
                pointsByPenId={pointsByPenId}
                fromMs={fromMs}
                toMs={Math.max(toMs, fromMs + 1)}
                cursorMs={cursorMs}
                onCursor={setCursorMs}
              />
            )}
          </div>
          {!hasPoints && pens.length > 0 && (
            <p className="mt-2 text-sm text-muted">{t(lang, 'hmi.trend.empty')}</p>
          )}
          {downsampled && (
            <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.trend.downsampled')}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="trend-legend">
            {pens.map((pen) => {
              const value = cursor.find((c) => c.penId === pen.id)?.value;
              return (
                <span key={pen.id} data-testid={`trend-legend-${pen.id}`}>
                  <span
                    aria-hidden="true"
                    style={{ color: tokenColorVar(pen.color), fontWeight: 700 }}
                  >━━</span>{' '}
                  {pen.label} ({pen.tag ?? pen.expr})
                  {pen.unit !== undefined ? ` [${pen.unit}]` : ''}
                  {pen.expr !== undefined ? ` — ${t(lang, 'hmi.trend.exprLiveOnly')}` : ''}
                  {cursorMs !== null && pen.tag !== undefined
                    ? `: ${value === undefined ? '?' : String(value)}`
                    : ''}
                </span>
              );
            })}
          </div>
          <p className="mt-1 text-sm text-muted">
            {cursorMs === null
              ? t(lang, 'hmi.trend.cursorHint')
              : `${t(lang, 'hmi.trend.cursor')}: ${String(cursorMs)}`}
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button lang={lang} data-testid="trend-export-csv" disabled={!canExport || tagPens.length === 0}
              onClick={() => { void doExportCsv(); }}>
              {t(lang, 'hmi.trend.exportCsv')}
            </Button>
            <Button lang={lang} data-testid="trend-export-png" disabled={!canExport || pens.length === 0}
              onClick={doExportPng}>
              {t(lang, 'hmi.trend.exportPng')}
            </Button>
            {!canExport && <span className="text-sm text-muted">{t(lang, 'hmi.trend.exportDenied')}</span>}
          </div>

          <h2 className="mt-6 text-base font-bold">{t(lang, 'hmi.trend.editTitle')}</h2>
          {!canEdit && <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.trend.readonly')}</p>}
          {canEdit && (
            <div className="mt-2 space-y-3" data-testid="trend-edit">
              <div className="flex flex-wrap gap-3">
                <label className="text-sm">
                  {t(lang, 'hmi.trend.trendId')}
                  <input className={inputClassName} value={trendId} data-testid="trend-id"
                    onChange={(e) => { setTrendId(e.target.value); }} />
                </label>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.trendTitle')}
                  <input className={inputClassName} value={title}
                    onChange={(e) => { setTitle(e.target.value); }} />
                </label>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.sampleMs')}
                  <input className={inputClassName} type="number" value={sampleMs}
                    onChange={(e) => { setSampleMs(Number(e.target.value)); }} />
                </label>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.maxAgeMs')}
                  <input className={inputClassName} type="number" value={maxAgeMs}
                    onChange={(e) => { setMaxAgeMs(e.target.value); }} />
                </label>
                <label className="text-sm">
                  {t(lang, 'hmi.trend.maxPoints')}
                  <input className={inputClassName} type="number" value={maxPoints}
                    onChange={(e) => { setMaxPoints(e.target.value); }} />
                </label>
              </div>
              {pens.map((pen, index) => (
                <div key={`${pen.id}-${String(index)}`} className="flex flex-wrap items-end gap-2" data-testid={`trend-pen-row-${pen.id}`}>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penTag')}
                    <select
                      className={inputClassName} value={pen.tag ?? ''}
                      data-testid={`trend-pen-tag-${String(index)}`}
                      onChange={(e) => { updatePen(index, { tag: e.target.value, expr: undefined }); }}
                    >
                      {pen.expr !== undefined && <option value="">{pen.expr}</option>}
                      {tagNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penLabel')}
                    <input className={inputClassName} value={pen.label}
                      data-testid={`trend-pen-label-${pen.id}`}
                      onChange={(e) => { updatePen(index, { label: e.target.value }); }} />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penColor')}
                    <select className={inputClassName} value={pen.color}
                      onChange={(e) => { updatePen(index, { color: e.target.value }); }}>
                      {COLOR_TOKENS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penStyle')}
                    <select className={inputClassName} value={pen.style}
                      data-testid={`trend-pen-style-${pen.id}`}
                      onChange={(e) => { updatePen(index, { style: e.target.value as 'line' | 'step' }); }}>
                      <option value="line">line</option>
                      <option value="step">step</option>
                    </select>
                  </label>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penAxis')}
                    <select
                      className={inputClassName} value={pen.axis.kind}
                      onChange={(e) => {
                        const kind = e.target.value;
                        updatePen(index, {
                          axis: kind === 'fixed'
                            ? { kind: 'fixed', min: 0, max: 100 }
                            : kind === 'shared' ? { kind: 'shared' } : { kind: 'auto' },
                        });
                      }}
                    >
                      <option value="auto">{t(lang, 'hmi.trend.axisAuto')}</option>
                      <option value="shared">{t(lang, 'hmi.trend.axisShared')}</option>
                      <option value="fixed">{t(lang, 'hmi.trend.axisFixed')}</option>
                    </select>
                  </label>
                  {pen.axis.kind === 'fixed' && (
                    <>
                      <label className="text-sm">
                        {t(lang, 'hmi.trend.axisMin')}
                        <input className={inputClassName} type="number" value={pen.axis.min}
                          onChange={(e) => { updatePen(index, {
                            axis: { kind: 'fixed', min: Number(e.target.value), max: (pen.axis as { max: number }).max },
                          }); }} />
                      </label>
                      <label className="text-sm">
                        {t(lang, 'hmi.trend.axisMax')}
                        <input className={inputClassName} type="number" value={pen.axis.max}
                          onChange={(e) => { updatePen(index, {
                            axis: { kind: 'fixed', min: (pen.axis as { min: number }).min, max: Number(e.target.value) },
                          }); }} />
                      </label>
                    </>
                  )}
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.penUnit')}
                    <input className={inputClassName} value={pen.unit ?? ''}
                      onChange={(e) => { updatePen(index, {
                        unit: e.target.value === '' ? undefined : e.target.value,
                      }); }} />
                  </label>
                  <label className="text-sm">
                    {t(lang, 'hmi.trend.limitAt')}
                    <input
                      className={inputClassName} type="number"
                      value={pen.limitLines?.[0]?.at ?? ''}
                      onChange={(e) => { updatePen(index, {
                        limitLines: e.target.value === ''
                          ? undefined
                          : [{
                              at: Number(e.target.value),
                              label: pen.limitLines?.[0]?.label ?? 'limit',
                              color: pen.limitLines?.[0]?.color ?? 'token:fault',
                            }, ...(pen.limitLines?.slice(1) ?? [])],
                      }); }}
                    />
                  </label>
                  <Button lang={lang} onClick={() => { setPens((prev) => prev.filter((_, i) => i !== index)); }}>
                    {t(lang, 'hmi.trend.removePen')}
                  </Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Button lang={lang} data-testid="trend-add-pen" disabled={pens.length >= 8} onClick={addPen}>
                  {t(lang, 'hmi.trend.addPen')}
                </Button>
                <Button lang={lang} variant="primary" data-testid="trend-save"
                  disabled={trendId.trim() === '' || pens.length === 0}
                  onClick={() => { void save(); }}>
                  {t(lang, 'hmi.trend.save')}
                </Button>
              </div>
            </div>
          )}

          <h2 className="mt-6 text-base font-bold">{t(lang, 'hmi.trend.deleteTitle')}</h2>
          {!canDelete && <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.trend.readonlyDelete')}</p>}
          {canDelete && (
            <div className="mt-2 flex flex-wrap items-end gap-3" data-testid="trend-delete">
              <label className="text-sm">
                {t(lang, 'hmi.trend.deleteBeforeMs')}
                <input className={inputClassName} type="number" value={deleteBeforeMs}
                  disabled={deleteByRetention}
                  onChange={(e) => { setDeleteBeforeMs(e.target.value); }} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={deleteByRetention}
                  onChange={(e) => { setDeleteByRetention(e.target.checked); }} />
                {t(lang, 'hmi.trend.deleteRetention')}
              </label>
              <label className="text-sm">
                {t(lang, 'hmi.trend.deleteReason')}
                <input className={inputClassName} value={deleteReason}
                  onChange={(e) => { setDeleteReason(e.target.value); }} />
              </label>
              <Button
                lang={lang} variant="danger" data-testid="trend-delete-button"
                disabled={deleteReason.trim() === '' || (!deleteByRetention && deleteBeforeMs === '')}
                onClick={() => { if (deleteReason.trim() !== '') setConfirmDelete(true); }}
              >
                {t(lang, 'hmi.trend.delete')}
              </Button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmDelete}
        lang={lang}
        danger
        title={t(lang, 'hmi.trend.delete')}
        body={t(lang, 'hmi.trend.deleteConfirm')}
        confirmLabel={t(lang, 'hmi.trend.delete')}
        onCancel={() => {
          setConfirmDelete(false);
          setNotice(t(lang, 'ui.confirm.cancelled'));
        }}
        onConfirm={() => { void doDelete(); }}
      />
    </section>
  );
}
