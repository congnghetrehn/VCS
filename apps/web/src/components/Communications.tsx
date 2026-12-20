// Trang Communications (M4 §10.2, P4.6).
// Thẻ gateway (trạng thái live qua WS trong store) + tab Mapping / Log /
// Security. Dữ liệu chi tiết qua REST; poll GET /api/v1/comms/gateways 5 s
// để đồng bộ warnings/configSummary (WS chỉ gửi stats). Log lấy history
// 1 lần lúc mở (REST) rồi nhận live qua WS (dedupe trong store).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  createCommsClient,
  exportUrl,
  type CommsAdapterWire,
  type CommsGatewayWire,
  type CommsMappingRowWire,
  type CommsPkiWire,
} from '../api/comms.js';
import { t, type Lang } from '../i18n/index.js';
import { useSimStore, useSimSnapshot } from '../store.js';
import {
  displayNum,
  plcsimCardState,
  s7CardState,
  type AgentState,
} from '../adapter-cards.js';

const STATE_DOT: Record<string, string> = {
  running: '●',
  stopped: '○',
  starting: '◐',
  error: '✕',
};

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString();
}

export function Communications({ lang }: { lang: Lang }) {
  const s = useSimSnapshot();
  const api = useMemo(() => createCommsClient(), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'mapping' | 'log' | 'security'>('mapping');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mapping, setMapping] = useState<CommsMappingRowWire[] | null>(null);
  const [mappingFilter, setMappingFilter] = useState('');
  const [pki, setPki] = useState<CommsPkiWire | null>(null);
  const [logFilter, setLogFilter] = useState({ gateway: 'all', level: 'all', kind: 'all' });
  const [verbose, setVerbose] = useState<Record<string, boolean>>({});
  const [editTag, setEditTag] = useState('');
  const [editTable, setEditTable] = useState<'coil' | 'discrete' | 'holding' | 'input'>('coil');
  const [editAddress, setEditAddress] = useState('0');
  const [editNodeId, setEditNodeId] = useState('');
  const parentRef = useRef<HTMLDivElement | null>(null);

  const selected = s.commsGateways.find((g) => g.id === selectedId) ?? s.commsGateways[0];

  // Nạp danh sách gateway lúc mở + poll 5 s.
  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const list = await api.getGateways();
        if (cancelled) return;
        useSimStore.getState().setCommsList(list);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void load();
    const timer = setInterval(() => {
      void load();
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api]);

  // Mặc định chọn gateway đầu tiên khi danh sách về.
  useEffect(() => {
    if (selectedId === null && s.commsGateways.length > 0) {
      setSelectedId(s.commsGateways[0]?.id ?? null);
    }
  }, [selectedId, s.commsGateways]);

  // Nạp history log 1 lần lúc mở trang.
  useEffect(() => {
    let cancelled = false;
    async function loadLog(): Promise<void> {
      try {
        const out = await api.getLog();
        if (cancelled) return;
        useSimStore.getState().appendCommsLog({ type: 'comms.log', entries: out.entries });
      } catch {
        // Log history lỗi thì vẫn hiện log live qua WS.
      }
    }
    void loadLog();
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Nạp mapping khi đổi gateway/tab.
  useEffect(() => {
    if (selected === undefined || tab !== 'mapping') return;
    const gw = selected;
    let cancelled = false;
    setMapping(null);
    async function loadMapping(): Promise<void> {
      try {
        const out = await api.getMapping(gw.id);
        if (!cancelled) setMapping(out.rows);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void loadMapping();
    return () => {
      cancelled = true;
    };
  }, [api, selected?.id, tab]);

  // Nạp PKI khi đổi gateway/tab Security.
  useEffect(() => {
    if (selected === undefined || selected.kind !== 'opcua-server' || tab !== 'security') {
      setPki(null);
      return;
    }
    const gw = selected;
    let cancelled = false;
    async function loadPki(): Promise<void> {
      try {
        const out = await api.getPki(gw.id);
        if (!cancelled) setPki(out);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void loadPki();
    return () => {
      cancelled = true;
    };
  }, [api, selected?.id, selected?.kind, tab]);

  const filteredMapping = useMemo(() => {
    const q = mappingFilter.trim().toLowerCase();
    if (mapping === null) return [];
    if (q === '') return mapping;
    return mapping.filter((r) => r.tag.toLowerCase().includes(q));
  }, [mapping, mappingFilter]);

  const virtualizer = useVirtualizer({
    count: filteredMapping.length,
    estimateSize: () => 36,
    getScrollElement: () => parentRef.current,
    overscan: 10,
  });

  const filteredLog = useMemo(() => {
    const list = [...s.commsLog].reverse();
    return list.filter((e) => {
      if (logFilter.gateway !== 'all' && e.gateway !== logFilter.gateway) return false;
      if (logFilter.level !== 'all' && e.level !== logFilter.level) return false;
      if (logFilter.kind !== 'all' && e.kind !== logFilter.kind) return false;
      return true;
    });
  }, [s.commsLog, logFilter]);

  async function runAction(key: string, fn: () => Promise<void>): Promise<void> {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function toggleGateway(gw: CommsGatewayWire): Promise<void> {
    await runAction(`gw-${gw.id}`, async () => {
      if (gw.state === 'running') await api.stopGateway(gw.id);
      else await api.startGateway(gw.id);
      const list = await api.getGateways();
      s.setCommsList(list);
    });
  }

  async function saveMappingEdit(): Promise<void> {
    if (selected === undefined || editTag === '') return;
    await runAction('edit', async () => {
      if (selected.kind === 'modbus-server') {
        const address = Number(editAddress);
        if (!Number.isInteger(address) || address < 0) throw new Error(t(lang, 'comms.edit.invalidAddress'));
        const out = await api.updateMapping(selected.id, { tag: editTag, table: editTable, address });
        setMapping(out.rows);
      } else {
        if (editNodeId.trim() === '') throw new Error(t(lang, 'comms.edit.invalidNodeId'));
        const out = await api.updateMapping(selected.id, { tag: editTag, nodeId: editNodeId.trim() });
        setMapping(out.rows);
      }
    });
  }

  async function removeMappingRow(tag: string): Promise<void> {
    if (selected === undefined) return;
    await runAction(`rm-${tag}`, async () => {
      const out = await api.updateMapping(selected.id, { tag, remove: true });
      setMapping(out.rows);
    });
  }

  async function pkiAction(action: 'trust' | 'reject' | 'delete', file: string, folder?: 'trusted' | 'rejected'): Promise<void> {
    if (selected === undefined) return;
    await runAction(`pki-${action}-${file}`, async () => {
      if (action === 'trust') await api.trustCertificate(selected.id, file);
      else if (action === 'reject') await api.rejectCertificate(selected.id, file);
      else if (folder !== undefined) await api.deleteCertificate(selected.id, folder, file);
      const out = await api.getPki(selected.id);
      setPki(out);
    });
  }

  return (
    <section aria-label={t(lang, 'comms.title')}>
      <h2>{t(lang, 'comms.title')}</h2>
      {error !== null && (
        <p data-testid="comms-error" role="alert" className="mb-1 text-red-600">
          {error}
        </p>
      )}
      {s.commsGateways.length === 0 && s.commsAdapters.length === 0 && (
        <p data-testid="comms-empty">{t(lang, 'comms.empty')}</p>
      )}
      <>
          <div className="flex flex-wrap gap-2" data-testid="comms-gateways">
            {s.commsGateways.map((gw) => (
              <article
                key={gw.id}
                data-testid={`comms-gateway-${gw.id}`}
                className={`border p-2 ${selected?.id === gw.id ? 'border-blue-500' : 'border-gray-300 dark:border-gray-700'}`}
              >
                <button
                  onClick={() => {
                    setSelectedId(gw.id);
                  }}
                  type="button"
                  className="text-left"
                >
                  <span data-testid={`comms-state-${gw.id}`} title={gw.state}>
                    {STATE_DOT[gw.state] ?? '?'} {gw.id}
                  </span>{' '}
                  <span className="text-sm text-gray-500">
                    ({gw.kind === 'opcua-server' ? 'OPC UA' : gw.kind === 's7-server' ? 'S7 server' : 'Modbus'})
                  </span>
                </button>
                <p className="text-sm">
                  {gw.endpoints.map((ep) => (
                    <span key={ep} className="mr-2">
                      {ep}
                    </span>
                  ))}
                </p>
                <p className="text-sm">
                  {t(lang, 'comms.stats')}: {t(lang, 'comms.clients')}: {gw.stats.clients} ·{' '}
                  {t(lang, 'comms.reads')}: {gw.stats.reads} · {t(lang, 'comms.writes')}: {gw.stats.writes} ·{' '}
                  {t(lang, 'comms.errors')}: {gw.stats.errors}
                  {gw.stats.subscriptions !== undefined ? ` · ${t(lang, 'comms.subscriptions')}: ${String(gw.stats.subscriptions)}` : ''}
                  {gw.stats.startedAtWallMs !== undefined ? ` · ${formatTime(gw.stats.startedAtWallMs)}` : ''}
                </p>
                {gw.stats.lastError !== undefined && (
                  <p className="text-sm text-red-600" data-testid={`comms-error-${gw.id}`}>
                    {gw.stats.lastError}
                  </p>
                )}
                {gw.warnings.map((w) => (
                  <p key={w.code} className="text-sm text-amber-600">
                    {w.code}: {w.message}
                  </p>
                ))}
                <button
                  data-testid={`comms-toggle-${gw.id}`}
                  disabled={busy === `gw-${gw.id}`}
                  onClick={() => {
                    void toggleGateway(gw);
                  }}
                  type="button"
                >
                  {gw.state === 'running' ? t(lang, 'comms.stop') : t(lang, 'comms.start')}
                </button>
              </article>
            ))}
          </div>
          <div className="mt-2" data-testid="comms-adapters">
            <h3>{t(lang, 'comms.adapters')}</h3>
            <div className="flex flex-wrap gap-2">
              {(s.commsAdapters.filter((a) => a.kind === 'plcsim-adapter').length > 0
                ? s.commsAdapters.filter((a) => a.kind === 'plcsim-adapter')
                : [undefined]
              ).map((a) => (
                <PlcsimCard
                  key={a?.id ?? 'plcsim-none'}
                  lang={lang}
                  adapter={a}
                  busy={busy}
                  onCpu={(id, action) => {
                    void runAction(`cpu-${id}-${action}`, async () => {
                      await api.cpuCommand(id, action);
                      const out = await api.getAdapters();
                      const st = useSimStore.getState();
                      st.setCommsList({ gateways: st.commsGateways, adapters: out.adapters });
                    });
                  }}
                  onUpdateTags={(id) => {
                    void runAction(`tags-${id}`, async () => {
                      await api.updateAdapterTags(id);
                      const out = await api.getAdapters();
                      const st = useSimStore.getState();
                      st.setCommsList({ gateways: st.commsGateways, adapters: out.adapters });
                    });
                  }}
                  onReconnect={(id) => {
                    void runAction(`ad-${id}`, async () => {
                      await api.reconnectAdapter(id);
                      const list = await api.getGateways();
                      s.setCommsList(list);
                    });
                  }}
                />
              ))}
              {(s.commsAdapters.filter((a) => a.kind === 's7-adapter').length > 0
                ? s.commsAdapters.filter((a) => a.kind === 's7-adapter')
                : [undefined]
              ).map((a) => (
                <S7Card
                  key={a?.id ?? 's7-none'}
                  lang={lang}
                  adapter={a}
                  busy={busy}
                  onCpu={() => undefined}
                  onUpdateTags={() => undefined}
                  onReconnect={(id) => {
                    void runAction(`ad-${id}`, async () => {
                      await api.reconnectAdapter(id);
                      const list = await api.getGateways();
                      s.setCommsList(list);
                    });
                  }}
                />
              ))}
            </div>
            {s.commsAdapters
              .filter((a) => a.kind !== 'plcsim-adapter' && a.kind !== 's7-adapter')
              .map((a) => (
                <p key={a.id} data-testid={`comms-adapter-${a.id}`}>
                  {a.id} ({a.kind === 'opcua-adapter' ? 'OPC UA' : 'Modbus'}) — {a.state} · scan{' '}
                  {a.diagnostics.scanCount}
                  <button
                    data-testid={`comms-reconnect-${a.id}`}
                    disabled={busy === `ad-${a.id}`}
                    onClick={() => {
                      void runAction(`ad-${a.id}`, async () => {
                        await api.reconnectAdapter(a.id);
                        const list = await api.getGateways();
                        s.setCommsList(list);
                      });
                    }}
                    type="button"
                  >
                    {t(lang, 'comms.reconnect')}
                  </button>
                </p>
              ))}
          </div>
          {selected !== undefined && (
            <div className="mt-2">
              <div className="flex gap-2 border-b border-gray-300 dark:border-gray-700" role="tablist">
                {(['mapping', 'log', 'security'] as const).map((name) => (
                  <button
                    key={name}
                    data-testid={`comms-tab-${name}`}
                    role="tab"
                    aria-selected={tab === name}
                    className={tab === name ? 'font-bold underline' : undefined}
                    onClick={() => {
                      setTab(name);
                    }}
                    type="button"
                  >
                    {t(lang, `comms.tab.${name}`)}
                  </button>
                ))}
              </div>
              {tab === 'mapping' && (
                <div>
                  <div className="my-1 flex flex-wrap items-center gap-2">
                    <input
                      data-testid="comms-mapping-filter"
                      value={mappingFilter}
                      onChange={(e) => {
                        setMappingFilter(e.target.value);
                      }}
                      placeholder={t(lang, 'comms.mapping.filter')}
                      type="text"
                    />
                    <a data-testid="comms-export-csv" href={exportUrl(selected.id)} download>
                      {t(lang, 'comms.exportCsv')}
                    </a>
                    <span data-testid="comms-mapping-count">
                      {filteredMapping.length} / {mapping?.length ?? 0}
                    </span>
                  </div>
                  <div className="my-1 flex flex-wrap items-center gap-2 border border-gray-300 p-2 dark:border-gray-700">
                    <select
                      data-testid="comms-edit-tag"
                      value={editTag}
                      onChange={(e) => {
                        setEditTag(e.target.value);
                      }}
                    >
                      <option value="">{t(lang, 'comms.edit.pickTag')}</option>
                      {(mapping ?? []).map((r) => (
                        <option key={r.tag} value={r.tag}>
                          {r.tag}
                        </option>
                      ))}
                    </select>
                    {selected.kind === 'modbus-server' ? (
                      <>
                        <select
                          data-testid="comms-edit-table"
                          value={editTable}
                          onChange={(e) => {
                            setEditTable(e.target.value as typeof editTable);
                          }}
                        >
                          {(['coil', 'discrete', 'holding', 'input'] as const).map((tbl) => (
                            <option key={tbl} value={tbl}>
                              {tbl}
                            </option>
                          ))}
                        </select>
                        <input
                          data-testid="comms-edit-address"
                          value={editAddress}
                          onChange={(e) => {
                            setEditAddress(e.target.value);
                          }}
                          inputMode="numeric"
                          type="number"
                          min={0}
                        />
                      </>
                    ) : (
                      <input
                        data-testid="comms-edit-nodeid"
                        value={editNodeId}
                        onChange={(e) => {
                          setEditNodeId(e.target.value);
                        }}
                        placeholder="ns=3;s=PLC1/Inputs/DI_Start"
                        type="text"
                      />
                    )}
                    <button
                      data-testid="comms-edit-save"
                      disabled={busy === 'edit' || editTag === ''}
                      onClick={() => {
                        void saveMappingEdit();
                      }}
                      type="button"
                    >
                      {t(lang, 'comms.edit.save')}
                    </button>
                    <span className="text-sm text-gray-500">{t(lang, 'comms.edit.removeNote')}</span>
                  </div>
                  {mapping === null ? (
                    <p>{t(lang, 'comms.loading')}</p>
                  ) : (
                    <div
                      className="min-h-0 flex-1 overflow-auto"
                      data-testid="comms-mapping-body"
                      ref={parentRef}
                      style={{ height: '400px' }}
                    >
                      <div style={{ height: `${String(virtualizer.getTotalSize())}px`, position: 'relative' }}>
                        {virtualizer.getVirtualItems().map((vi) => {
                          const row = filteredMapping[vi.index];
                          if (row === undefined) return null;
                          return (
                            <div
                              key={`${row.tag}-${String(vi.index)}`}
                              data-testid={`comms-mapping-row-${row.tag}`}
                              className="grid border-b border-gray-300 px-2 dark:border-gray-700"
                              style={{
                                gridTemplateColumns: selected.kind === 'modbus-server' ? '1fr 1fr 1fr 2fr' : '2fr 2fr 1fr',
                                height: '36px',
                                left: 0,
                                position: 'absolute',
                                top: 0,
                                transform: `translateY(${String(vi.start)}px)`,
                                width: '100%',
                              }}
                            >
                              {row.kind === 'modbus' ? (
                                <>
                                  <span>{row.table} {row.addressDisplay}</span>
                                  <span>{row.tag}</span>
                                  <span>{row.type}</span>
                                  <span>{row.access}</span>
                                </>
                              ) : (
                                <>
                                  <span>{row.nodeId}</span>
                                  <span>{row.tag}</span>
                                  <span>{row.dataType}</span>
                                </>
                              )}
                              <button
                                data-testid={`comms-mapping-remove-${row.tag}`}
                                disabled={busy === `rm-${row.tag}`}
                                onClick={() => {
                                  void removeMappingRow(row.tag);
                                }}
                                type="button"
                              >
                                {t(lang, 'comms.edit.remove')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {tab === 'log' && (
                <div>
                  <div className="my-1 flex flex-wrap items-center gap-2">
                    <select
                      data-testid="comms-log-gateway"
                      value={logFilter.gateway}
                      onChange={(e) => {
                        setLogFilter({ ...logFilter, gateway: e.target.value });
                      }}
                    >
                      <option value="all">{t(lang, 'comms.log.allGateways')}</option>
                      {s.commsGateways.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.id}
                        </option>
                      ))}
                    </select>
                    <select
                      data-testid="comms-log-level"
                      value={logFilter.level}
                      onChange={(e) => {
                        setLogFilter({ ...logFilter, level: e.target.value });
                      }}
                    >
                      {(['all', 'debug', 'info', 'warn', 'error'] as const).map((lv) => (
                        <option key={lv} value={lv}>
                          {lv}
                        </option>
                      ))}
                    </select>
                    <select
                      data-testid="comms-log-kind"
                      value={logFilter.kind}
                      onChange={(e) => {
                        setLogFilter({ ...logFilter, kind: e.target.value });
                      }}
                    >
                      {(['all', 'session', 'request', 'write', 'error', 'info'] as const).map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                    <button
                      data-testid="comms-log-clear"
                      onClick={() => {
                        void runAction('clear', async () => {
                          await api.clearLog();
                          s.clearCommsLog();
                        });
                      }}
                      type="button"
                    >
                      {t(lang, 'comms.log.clear')}
                    </button>
                    <span data-testid="comms-log-count">{filteredLog.length}</span>
                  </div>
                  <div className="my-1 flex flex-wrap gap-2">
                    {s.commsGateways.map((g) => (
                      <label key={g.id} className="inline-flex items-center gap-1">
                        <input
                          data-testid={`comms-verbose-${g.id}`}
                          checked={verbose[g.id] ?? false}
                          onChange={(e) => {
                            // Chụp checked NGAY (đồng bộ): controlled input bị
                            // React ép về state cũ sau re-render, đọc sau await
                            // sẽ ra false. Cập nhật lạc quan, revert khi lỗi.
                            const next = e.target.checked;
                            setVerbose((prev) => ({ ...prev, [g.id]: next }));
                            void runAction(`vb-${g.id}`, async () => {
                              try {
                                await api.setVerbose(g.id, next);
                              } catch (err) {
                                setVerbose((prev) => ({ ...prev, [g.id]: !next }));
                                throw err;
                              }
                            });
                          }}
                          type="checkbox"
                        />
                        {t(lang, 'comms.log.verbose')} {g.id}
                      </label>
                    ))}
                  </div>
                  <ul data-testid="comms-log">
                    {filteredLog.slice(0, 200).map((e, i) => (
                      <li key={`${String(e.tWallMs)}-${e.gateway}-${String(i)}`}>
                        [{formatTime(e.tWallMs)}] [{e.gateway}] [{e.level}/{e.kind}] {e.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {tab === 'security' && (
                <div>
                  {selected.kind !== 'opcua-server' ? (
                    <p data-testid="comms-security-na">{t(lang, 'comms.security.notApplicable')}</p>
                  ) : pki === null ? (
                    <p>{t(lang, 'comms.loading')}</p>
                  ) : (
                    <>
                      <p>
                        {t(lang, 'comms.security.applicationUri')}: {pki.applicationUri}
                      </p>
                      {selected.configSummary.kind === 'opcua-server' && (
                        <p>
                          {t(lang, 'comms.security.policies')}: {selected.configSummary.policies.join(', ')} ·{' '}
                          {t(lang, 'comms.security.modes')}: {selected.configSummary.modes.join(', ')} ·{' '}
                          {t(lang, 'comms.security.anonymous')}:{' '}
                          {selected.configSummary.allowAnonymous ? t(lang, 'comms.yes') : t(lang, 'comms.no')}
                        </p>
                      )}
                      <p className="text-sm text-gray-500">{t(lang, 'comms.security.policyNote')}</p>
                      <h3>{t(lang, 'comms.security.trusted')}</h3>
                      {pki.trusted.length === 0 ? (
                        <p>{t(lang, 'comms.security.empty')}</p>
                      ) : (
                        <ul>
                          {pki.trusted.map((c) => (
                            <li key={c.file} data-testid={`comms-cert-trusted-${c.thumbprint}`}>
                              {c.subject} ({c.thumbprint.slice(0, 16)}…)
                              <button
                                onClick={() => {
                                  void pkiAction('reject', c.file);
                                }}
                                type="button"
                              >
                                {t(lang, 'comms.security.reject')}
                              </button>
                              <button
                                onClick={() => {
                                  void pkiAction('delete', c.file, 'trusted');
                                }}
                                type="button"
                              >
                                {t(lang, 'comms.security.delete')}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <h3>{t(lang, 'comms.security.rejected')}</h3>
                      {pki.rejected.length === 0 ? (
                        <p>{t(lang, 'comms.security.empty')}</p>
                      ) : (
                        <ul>
                          {pki.rejected.map((c) => (
                            <li key={c.file} data-testid={`comms-cert-rejected-${c.thumbprint}`}>
                              {c.subject} ({c.thumbprint.slice(0, 16)}…)
                              <button
                                onClick={() => {
                                  void pkiAction('trust', c.file);
                                }}
                                type="button"
                              >
                                {t(lang, 'comms.security.trust')}
                              </button>
                              <button
                                onClick={() => {
                                  void pkiAction('delete', c.file, 'rejected');
                                }}
                                type="button"
                              >
                                {t(lang, 'comms.security.delete')}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
      </>
    </section>
  );
}

// --- Thẻ PLCSIM Advanced + S7 (P5.9a, M5 §11.2) ---
// Chưa cấu hình adapter / chưa nối agent → trạng thái tường minh, không
// hiện số giả (field thiếu hiện '—' qua displayNum).

function agentText(lang: Lang, agent: AgentState): string {
  if (agent === 'connected') return t(lang, 'comms.agent.connected');
  if (agent === 'not-connected') return t(lang, 'comms.agent.notConnected');
  return t(lang, 'comms.agent.noAdapter');
}

interface AdapterCardProps {
  lang: Lang;
  adapter: CommsAdapterWire | undefined;
  busy: string | null;
  onCpu: (id: string, action: 'run' | 'stop' | 'reset') => void;
  onUpdateTags: (id: string) => void;
  onReconnect: (id: string) => void;
}

function PlcsimCard({ lang, adapter, busy, onCpu, onUpdateTags, onReconnect }: AdapterCardProps) {
  const c = plcsimCardState(adapter);
  const id = adapter?.id ?? 'plcsim';
  return (
    <article
      data-testid={`comms-plcsim-card-${id}`}
      className="border border-gray-300 p-2 dark:border-gray-700"
    >
      <h3>
        {t(lang, 'comms.plcsim.title')}
        {adapter !== undefined ? ` — ${adapter.id}` : ''}
      </h3>
      <p data-testid={`comms-plcsim-agent-${id}`} className={c.connected ? undefined : 'text-amber-600'}>
        {agentText(lang, c.agent)}
        {adapter !== undefined ? ` · ${adapter.state}` : ''}
      </p>
      {adapter !== undefined && (
        <>
          <p className="text-sm">
            {t(lang, 'comms.plcsim.instance')}: {c.instanceId ?? '—'} ·{' '}
            {t(lang, 'comms.plcsim.endpoint')}: {c.endpoint ?? '—'} ·{' '}
            {t(lang, 'comms.plcsim.sync')}: {c.sync ?? '—'} ·{' '}
            {t(lang, 'comms.plcsim.operatingMode')}: {c.operatingMode ?? '—'}
          </p>
          <p className="text-sm">
            {t(lang, 'comms.plcsim.version')}: {c.connected ? (c.plcsimVersion ?? '—') : '—'} ·{' '}
            {t(lang, 'comms.plcsim.apiVersion')}: {c.connected ? (c.apiVersion ?? '—') : '—'} ·{' '}
            {t(lang, 'comms.plcsim.scaleFactor')}: {displayNum(c.scaleFactor, '×')}
          </p>
          <p className="text-sm">
            {t(lang, 'comms.plcsim.drift')}: {c.connected ? displayNum(c.driftMs, ' ms') : '—'} ·{' '}
            {t(lang, 'comms.plcsim.rtt')}:{' '}
            {c.connected ? `${displayNum(c.rttMsAvg)} / ${displayNum(c.rttMsMax, ' ms')}` : '—'} ·{' '}
            {t(lang, 'comms.plcsim.virtualTime')}:{' '}
            {c.connected ? displayNum(c.virtualTimeMs, ' ms') : '—'} ·{' '}
            {t(lang, 'comms.plcsim.cycle')}: {c.connected ? displayNum(c.cycleCount) : '—'}
          </p>
          {c.missingTags.length > 0 && (
            <p data-testid={`comms-plcsim-missing-${id}`} role="alert" className="text-sm text-amber-600">
              {t(lang, 'comms.plcsim.missingTags')}: {c.missingTags.join(', ')}
            </p>
          )}
          {adapter.diagnostics.faults.map((f) => (
            <p key={f.code} className="text-sm text-red-600">
              {f.code} ×{f.count}: {f.message}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              data-testid={`comms-plcsim-run-${id}`}
              disabled={!c.canRun || busy !== null}
              onClick={() => {
                onCpu(id, 'run');
              }}
              type="button"
            >
              {t(lang, 'comms.plcsim.run')}
            </button>
            <button
              data-testid={`comms-plcsim-stop-${id}`}
              disabled={!c.canStopReset || busy !== null}
              onClick={() => {
                onCpu(id, 'stop');
              }}
              type="button"
            >
              {t(lang, 'comms.plcsim.cpuStop')}
            </button>
            <button
              data-testid={`comms-plcsim-reset-${id}`}
              disabled={!c.canStopReset || busy !== null}
              onClick={() => {
                onCpu(id, 'reset');
              }}
              type="button"
            >
              {t(lang, 'comms.plcsim.reset')}
            </button>
            <button
              data-testid={`comms-plcsim-tags-${id}`}
              disabled={!c.canUpdateTags || busy !== null}
              onClick={() => {
                onUpdateTags(id);
              }}
              type="button"
            >
              {t(lang, 'comms.plcsim.updateTags')}
            </button>
            <button
              data-testid={`comms-reconnect-${id}`}
              disabled={busy !== null}
              onClick={() => {
                onReconnect(id);
              }}
              type="button"
            >
              {t(lang, 'comms.reconnect')}
            </button>
          </div>
        </>
      )}
    </article>
  );
}

function S7Card({ lang, adapter, busy, onReconnect }: AdapterCardProps) {
  const c = s7CardState(adapter);
  const id = adapter?.id ?? 's7';
  return (
    <article
      data-testid={`comms-s7-card-${id}`}
      className="border border-gray-300 p-2 dark:border-gray-700"
    >
      <h3>
        {t(lang, 'comms.s7.title')}
        {adapter !== undefined ? ` — ${adapter.id}` : ''}
      </h3>
      <p data-testid={`comms-s7-agent-${id}`} className={c.connected ? undefined : 'text-amber-600'}>
        {agentText(lang, c.agent)}
        {adapter !== undefined ? ` · ${adapter.state}` : ''}
      </p>
      {adapter !== undefined && (
        <>
          <p className="text-sm">
            {t(lang, 'comms.s7.pdu')}: {displayNum(c.pduSize)} · {t(lang, 'comms.s7.items')}:{' '}
            {displayNum(c.itemCount)} · {t(lang, 'comms.s7.readRanges')}: {displayNum(c.readRanges)}{' '}
            · {t(lang, 'comms.s7.watch')}: {displayNum(c.watchSize)} ·{' '}
            {t(lang, 'comms.s7.queuedWrites')}: {displayNum(c.queuedWrites)}
          </p>
          {c.faults.map((f) => (
            <p key={f.code} data-testid={`comms-s7-fault-${id}-${f.code}`} className="text-sm text-red-600">
              {f.code} ×{f.count}: {f.message}
            </p>
          ))}
          {c.checklistKeys.length > 0 && (
            <div data-testid={`comms-s7-checklist-${id}`}>
              <p className="text-sm font-bold">{t(lang, 'comms.s7.checklist')}</p>
              <ul className="list-inside list-disc text-sm">
                {c.checklistKeys.map((k) => (
                  <li key={k}>{t(lang, k)}</li>
                ))}
              </ul>
            </div>
          )}
          <button
            data-testid={`comms-reconnect-${id}`}
            disabled={busy !== null}
            onClick={() => {
              onReconnect(id);
            }}
            type="button"
          >
            {t(lang, 'comms.reconnect')}
          </button>
        </>
      )}
    </article>
  );
}
