import React, { useState, useEffect, useMemo } from 'react';
import {
  Key, Plus, RotateCcw, Trash2, ArrowLeft, Activity, RefreshCw,
  Edit3, Check, AlertTriangle, BarChart3, ShieldCheck, Search, Zap, Clock
} from 'lucide-react';

const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-preview-tts',
];

const NAV_ITEMS = [
  { id: 'overview', label: 'Keys & Performance', icon: Key, desc: 'Live quota health, key rotation, model latency, and recent activity' },
  { id: 'add', label: 'Add & Test Key', icon: Plus, desc: 'Add a Google Gemini key and inspect live models from Google AI' },
  { id: 'logs', label: 'Usage & Error Logs', icon: Activity, desc: 'Searchable request history, token volume, latency, and error diagnostics' },
];

export default function GeminiKeysDashboard({ onBack, onKeysChanged }) {
  const [section, setSection] = useState('overview');
  const [keys, setKeys] = useState([]);
  const [circuitBreakers, setCircuitBreakers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [ttsCallsToday, setTtsCallsToday] = useState(0);
  const [breakdownGroup, setBreakdownGroup] = useState('model'); // 'model' | 'step'
  const [validatingKeys, setValidatingKeys] = useState(false);
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [fallbackModels, setFallbackModels] = useState('gemini-3.8-flash');
  const [maxRetries, setMaxRetries] = useState(2);
  const [dailyLimit, setDailyLimit] = useState(1500);
  const [rpmLimit, setRpmLimit] = useState(15);
  const [availableModels, setAvailableModels] = useState(DEFAULT_MODELS);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelInfo, setModelInfo] = useState('');
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editPatch, setEditPatch] = useState({});
  const [logFilter, setLogFilter] = useState('all'); // 'all' | 'ok' | 'errors'
  const [keyFilter, setKeyFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');

  async function load() {
    const [kRes, lRes, tRes] = await Promise.all([
      fetch('/api/keys').then((r) => r.json()),
      fetch('/api/keys/logs?limit=100').then((r) => r.json()),
      fetch('/api/tts/status').then((r) => r.json()).catch(() => ({ callsToday: 0 })),
    ]);
    setKeys(kRes.keys || []);
    setCircuitBreakers(kRes.circuitBreakers || []);
    setLogs(lRes.logs || []);
    setTtsCallsToday(tRes.callsToday || 0);
  }

  async function handleValidateStartup() {
    setValidatingKeys(true);
    setError('');
    setModelInfo('');
    try {
      const res = await fetch('/api/keys/validate-startup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      await load();
      const summary = (res.results || []).map((r) => `${r.label}: kept ${(r.validModels || []).length}, removed ${(r.removedModels || []).length}`).join(' | ');
      setModelInfo(summary || 'Key validation complete.');
    } catch (err) {
      setError(err.message);
    } finally {
      setValidatingKeys(false);
    }
  }

  async function handleResetCircuit(keyId, modelName) {
    await fetch(`/api/keys/${keyId}/circuit-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelName }),
    });
    await load();
  }

  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const activeKeys = keys.filter((k) => k.status === 'active').length;
    const totalReq = keys.reduce((s, k) => s + (k.requests_used || 0), 0);
    const totalLimit = keys.reduce((s, k) => s + (k.daily_limit || 0), 0);
    const totalTokIn = keys.reduce((s, k) => s + (k.tokens_in || 0), 0);
    const totalTokOut = keys.reduce((s, k) => s + (k.tokens_out || 0), 0);
    const totalErr = keys.reduce((s, k) => s + (k.errors_count || 0), 0);
    const total429 = keys.reduce((s, k) => s + (k.rate_limit_hits || 0), 0);

    const okLogs = logs.filter((l) => l.status === 'ok').length;
    const successRate = logs.length > 0 ? Math.round((okLogs / logs.length) * 100) : 100;
    const totalLatency = logs.reduce((s, l) => s + (l.duration_ms || 0), 0);
    const avgLatencyMs = logs.length > 0 ? Math.round(totalLatency / logs.length) : 0;
    const totalWaitMs = logs.reduce((s, l) => s + (l.wait_ms || 0), 0);

    const byModel = {};
    const byStep = {};
    const errSplit = { rate_429: 0, daily_quota: 0, model_not_found: 0, server_5xx: 0, timeout: 0, other: 0 };

    for (const l of logs) {
      if (l.status !== 'ok') {
        const cat = l.error_category || (l.status === 'rate_limited' ? 'rate_429' : 'other');
        errSplit[cat] = (errSplit[cat] || 0) + 1;
      }
      if (!byModel[l.model]) {
        byModel[l.model] = { model: l.model, calls: 0, errors: 0, tokensIn: 0, tokensOut: 0, totalMs: 0, waitMs: 0 };
      }
      const m = byModel[l.model];
      m.calls++;
      if (l.status !== 'ok') m.errors++;
      m.tokensIn += l.tokens_in || 0;
      m.tokensOut += l.tokens_out || 0;
      m.totalMs += l.duration_ms || 0;
      m.waitMs += l.wait_ms || 0;

      const sKey = `${l.agent_step || 0}:${l.purpose || 'general'}:${l.model}`;
      if (!byStep[sKey]) {
        byStep[sKey] = {
          key: sKey,
          step: l.agent_step || 0,
          purpose: l.purpose || 'general',
          model: l.model,
          calls: 0,
          errors: 0,
          tokensIn: 0,
          tokensOut: 0,
          totalMs: 0,
          waitMs: 0,
        };
      }
      const s = byStep[sKey];
      s.calls++;
      if (l.status !== 'ok') s.errors++;
      s.tokensIn += l.tokens_in || 0;
      s.tokensOut += l.tokens_out || 0;
      s.totalMs += l.duration_ms || 0;
      s.waitMs += l.wait_ms || 0;
    }

    const modelBreakdown = Object.values(byModel).sort((a, b) => b.calls - a.calls);
    const maxModelCalls = modelBreakdown.reduce((mx, m) => Math.max(mx, m.calls), 1);

    return {
      activeKeys,
      totalKeys: keys.length,
      totalReq,
      totalLimit,
      totalTokIn,
      totalTokOut,
      totalErr,
      total429,
      errSplit,
      successRate,
      okLogs,
      avgLatencyMs,
      totalWaitMs,
      maxModelCalls,
      modelBreakdown,
      stepBreakdown: Object.values(byStep).sort((a, b) => a.step - b.step || b.calls - a.calls),
    };
  }, [keys, logs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (logFilter === 'ok' && l.status !== 'ok') return false;
      if (logFilter === 'errors' && l.status === 'ok') return false;
      if (keyFilter !== 'all' && l.key_id !== keyFilter) return false;
      if (q) {
        const hay = `${l.model || ''} ${l.purpose || ''} ${l.error_message || ''} ${l.status || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, logFilter, keyFilter, logSearch]);

  async function handleFetchModels() {
    setError('');
    setModelInfo('');
    if (!apiKey.trim()) {
      setError('Enter an API key first to fetch live models from Google.');
      return;
    }
    setFetchingModels(true);
    try {
      const res = await fetch('/api/keys/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch models');
      const ids = (data.models || []).map((m) => m.id);
      if (ids.length > 0) {
        setAvailableModels(ids);
        if (!ids.includes(model)) setModel(ids[0]);
        setModelInfo(`Loaded ${ids.length} live models from Google API.`);
      } else {
        setModelInfo('No generateContent models returned for this key.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setFetchingModels(false);
    }
  }

  async function handleFetchModelsForStoredKey(keyId) {
    setError('');
    setModelInfo('');
    setFetchingModels(true);
    try {
      const res = await fetch(`/api/keys/${keyId}/models`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch models');
      const ids = (data.models || []).map((m) => m.id);
      if (ids.length > 0) {
        setAvailableModels(ids);
        setModelInfo(`Loaded ${ids.length} live models: ${ids.slice(0, 6).join(', ')}${ids.length > 6 ? '...' : ''}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setFetchingModels(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    if (!label.trim() || !apiKey.trim()) {
      setError('Label and API Key are required.');
      return;
    }
    const res = await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label,
        apiKey,
        model,
        fallbackModels,
        maxRetries,
        dailyLimit,
        rpmLimit,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to add key');
      return;
    }
    setLabel('');
    setApiKey('');
    setModelInfo('');
    await load();
    onKeysChanged?.();
    setSection('overview');
  }

  function startEdit(k) {
    setEditingId(k.id);
    setEditPatch({
      label: k.label,
      model: k.model,
      fallback_models: k.fallback_models || '',
      max_retries: k.max_retries ?? 2,
      daily_limit: k.daily_limit,
      rpm_limit: k.rpm_limit,
    });
  }

  async function saveEdit(id) {
    await fetch(`/api/keys/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editPatch),
    });
    setEditingId(null);
    await load();
    onKeysChanged?.();
  }

  async function toggleStatus(k) {
    const next = k.status === 'disabled' ? 'active' : 'disabled';
    await fetch(`/api/keys/${k.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await load();
    onKeysChanged?.();
  }

  async function handleReset(id) {
    await fetch(`/api/keys/${id}/reset`, { method: 'POST' });
    await load();
    onKeysChanged?.();
  }

  async function handleDelete(id) {
    await fetch(`/api/keys/${id}`, { method: 'DELETE' });
    await load();
    onKeysChanged?.();
  }

  const keyLabelById = Object.fromEntries(keys.map((k) => [k.id, k.label]));
  const activeNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];
  const quotaPct = stats.totalLimit > 0 ? Math.min(100, Math.round((stats.totalReq / stats.totalLimit) * 100)) : 0;

  return (
    <div className="settings-dashboard">
      {/* LEFT NAVIGATION */}
      <aside className="settings-sidebar">
        <div className="settings-sidebar-top">
          <button type="button" className="btn" style={{ width: '100%' }} onClick={onBack}>
            <ArrowLeft size={14} /> Back to Studio
          </button>
        </div>

        <div className="section-header" style={{ borderTop: '1px solid var(--border)' }}>
          <span>API Keys &amp; Quota</span>
        </div>

        <nav className="settings-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="settings-sidebar-foot">
          <div>Active: <strong>{stats.activeKeys}/{stats.totalKeys}</strong></div>
          <div>Success: <strong style={{ color: stats.successRate >= 80 ? '#34d399' : '#fbbf24' }}>{stats.successRate}%</strong></div>
          <div>Errors: <strong style={{ color: stats.totalErr > 0 ? '#f87171' : 'inherit' }}>{stats.totalErr}</strong></div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="settings-content">
        <div className="settings-header">
          <div>
            <h2 className="settings-title">
              <Key size={18} />
              <span>{activeNav.label}</span>
            </h2>
            <p className="settings-subtitle">{activeNav.desc}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handleValidateStartup} disabled={validatingKeys}>
              <ShieldCheck size={14} /> {validatingKeys ? 'Validating...' : 'Validate Models'}
            </button>
            <button type="button" className="btn" onClick={load}>
              <RefreshCw size={14} /> Refresh
            </button>
            {section !== 'add' && (
              <button type="button" className="btn btn-primary" onClick={() => setSection('add')}>
                <Plus size={14} /> Add Key
              </button>
            )}
          </div>
        </div>

        <div className="settings-body">
          {error && <div className="step-hover-err" style={{ marginBottom: 12 }}>{error}</div>}
          {modelInfo && <div className="settings-banner-ok" style={{ margin: '0 0 12px' }}>{modelInfo}</div>}

          {section === 'overview' && (
            <div className="gk-stack">
              {/* TOP LIVE SUMMARY STRIP */}
              <div className="gk-kpis">
                <div className="gk-kpi">
                  <span className="gk-kpi-label">Active Keys <Key size={12} /></span>
                  <span className="gk-kpi-val">{stats.activeKeys} / {stats.totalKeys}</span>
                  <span className="gk-kpi-sub">{circuitBreakers.length > 0 ? `${circuitBreakers.length} circuit broken` : 'All rotation ready'}</span>
                </div>
                <div className="gk-kpi">
                  <span className="gk-kpi-label">Daily Quota <Zap size={12} /></span>
                  <span className="gk-kpi-val">{stats.totalReq} / {stats.totalLimit || '—'}</span>
                  <span className="gk-kpi-sub">{quotaPct}% used today</span>
                </div>
                <div className="gk-kpi">
                  <span className="gk-kpi-label">Success Rate <ShieldCheck size={12} /></span>
                  <span className="gk-kpi-val" style={{ color: stats.successRate >= 80 ? '#34d399' : '#fbbf24' }}>{stats.successRate}%</span>
                  <span className="gk-kpi-sub">{stats.okLogs} / {logs.length} recent calls</span>
                </div>
                <div className="gk-kpi">
                  <span className="gk-kpi-label">Avg Latency <Clock size={12} /></span>
                  <span className="gk-kpi-val">{stats.avgLatencyMs ? `${(stats.avgLatencyMs / 1000).toFixed(1)}s` : '—'}</span>
                  <span className="gk-kpi-sub">Wait: {(stats.totalWaitMs / 1000).toFixed(1)}s total</span>
                </div>
                <div className="gk-kpi">
                  <span className="gk-kpi-label">Tokens (In / Out)</span>
                  <span className="gk-kpi-val" style={{ fontSize: 15 }}>{stats.totalTokIn.toLocaleString()} / {stats.totalTokOut.toLocaleString()}</span>
                  <span className="gk-kpi-sub">Across all configured keys</span>
                </div>
                <div className="gk-kpi">
                  <span className="gk-kpi-label">TTS Calls Today</span>
                  <span className="gk-kpi-val">{ttsCallsToday}</span>
                  <span className="gk-kpi-sub">Gemini speech requests</span>
                </div>
              </div>

              {/* ERROR DIAGNOSTIC HEALTH STRIP */}
              <div className="gk-health-strip">
                <strong style={{ fontSize: 12 }}>Error Health (Last {logs.length} Calls)</strong>
                <div className="gk-health-pills">
                  <span className={`gk-pill ${stats.errSplit.rate_429 > 0 ? 'warn' : ''}`}>429 Rate: <strong>{stats.errSplit.rate_429}</strong></span>
                  <span className={`gk-pill ${stats.errSplit.daily_quota > 0 ? 'bad' : ''}`}>Daily Quota: <strong>{stats.errSplit.daily_quota}</strong></span>
                  <span className={`gk-pill ${stats.errSplit.model_not_found > 0 ? 'bad' : ''}`}>Model 404 / Limit 0: <strong>{stats.errSplit.model_not_found}</strong></span>
                  <span className={`gk-pill ${stats.errSplit.server_5xx > 0 ? 'warn' : ''}`}>5xx Server: <strong>{stats.errSplit.server_5xx}</strong></span>
                  <span className={`gk-pill ${stats.errSplit.timeout > 0 ? 'warn' : ''}`}>Timeout: <strong>{stats.errSplit.timeout}</strong></span>
                </div>
              </div>

              {/* DENSE 2-COLUMN WORKSPACE */}
              <div className="gk-grid-2">
                {/* LEFT COLUMN: CONFIGURED KEYS + CIRCUIT BREAKERS */}
                <div className="gk-col">
                  <div className="settings-card">
                    <div className="settings-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <strong>Configured Keys ({keys.length})</strong>
                        <span>Auto-rotates on 429 or quota limit (limits apply per GCP project)</span>
                      </div>
                      <button type="button" className="btn" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => setSection('add')}>
                        <Plus size={12} /> New Key
                      </button>
                    </div>

                    {keys.length === 0 && (
                      <div className="empty-out">No Gemini keys added yet. Click &ldquo;Add Key&rdquo; to configure one.</div>
                    )}

                    <div className="gk-keys-grid">
                      {keys.map((k) => {
                        const pct = k.daily_limit > 0 ? Math.min(100, Math.round((k.requests_used / k.daily_limit) * 100)) : 0;
                        const remaining = Math.max(0, (k.daily_limit || 0) - (k.requests_used || 0));
                        const isEditing = editingId === k.id;
                        return (
                          <div key={k.id} className="gk-key-card">
                            <div className="gk-key-top">
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: 13.5 }}>{k.label}</strong>
                                  <span style={{ color: 'var(--muted)', fontSize: 11.5 }}>{k.masked_key}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                                  <span className="choice-pill" style={{ fontSize: 10.5, padding: '1px 7px' }}>{k.model}</span>
                                  <span className="choice-pill" style={{ fontSize: 10.5, padding: '1px 7px' }}>{k.rpm_limit} RPM</span>
                                  {k.fallback_models && (
                                    <span style={{ fontSize: 10.5, color: 'var(--muted)', alignSelf: 'center' }}>→ {k.fallback_models}</span>
                                  )}
                                </div>
                              </div>
                              <span className={`status-pill status-${k.status}`}>{k.status}</span>
                            </div>

                            {isEditing ? (
                              <div className="settings-grid" style={{ marginTop: 4 }}>
                                <div className="field">
                                  <label>Label</label>
                                  <input className="input" value={editPatch.label} onChange={(e) => setEditPatch({ ...editPatch, label: e.target.value })} />
                                </div>
                                <div className="field">
                                  <label>Primary Model</label>
                                  <input className="input" value={editPatch.model} onChange={(e) => setEditPatch({ ...editPatch, model: e.target.value })} />
                                </div>
                                <div className="field">
                                  <label>Fallback Models</label>
                                  <input className="input" value={editPatch.fallback_models} onChange={(e) => setEditPatch({ ...editPatch, fallback_models: e.target.value })} />
                                </div>
                                <div className="field">
                                  <label>Retries / Model</label>
                                  <input className="input" type="number" min="0" max="5" value={editPatch.max_retries} onChange={(e) => setEditPatch({ ...editPatch, max_retries: Number(e.target.value) })} />
                                </div>
                                <div className="field">
                                  <label>Daily Limit</label>
                                  <input className="input" type="number" value={editPatch.daily_limit} onChange={(e) => setEditPatch({ ...editPatch, daily_limit: Number(e.target.value) })} />
                                </div>
                                <div className="field">
                                  <label>RPM Limit</label>
                                  <input className="input" type="number" value={editPatch.rpm_limit} onChange={(e) => setEditPatch({ ...editPatch, rpm_limit: Number(e.target.value) })} />
                                </div>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                                  <button type="button" className="btn btn-success" onClick={() => saveEdit(k.id)}>
                                    <Check size={12} /> Save
                                  </button>
                                  <button type="button" className="btn" onClick={() => setEditingId(null)}>Cancel</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="gk-key-metrics">
                                  <span>Req: <strong>{k.requests_used}/{k.daily_limit}</strong> ({remaining} left)</span>
                                  <span>Tokens: <strong>{(k.tokens_in || 0).toLocaleString()}</strong> / <strong>{(k.tokens_out || 0).toLocaleString()}</strong></span>
                                  <span>Errors: <strong style={{ color: k.errors_count ? '#fca5a5' : '#34d399' }}>{k.errors_count} ({k.rate_limit_hits} 429)</strong></span>
                                  <span>Used: <strong>{k.last_used_at ? k.last_used_at.slice(11, 19) : 'Never'}</strong></span>
                                </div>

                                <div className="quota-bar" style={{ marginTop: 0 }}>
                                  <div
                                    className="quota-bar-fill"
                                    style={{ width: `${pct}%`, background: pct > 85 ? 'var(--amber)' : 'var(--accent)' }}
                                  />
                                </div>

                                {k.last_error && (
                                  <div className="step-hover-err" style={{ marginTop: 2, fontSize: 11, padding: '6px 8px' }}>
                                    <strong>Last Error:</strong> {k.last_error}
                                  </div>
                                )}

                                <div className="gk-key-actions">
                                  <button type="button" className="btn" onClick={() => handleFetchModelsForStoredKey(k.id)} title="Fetch live models">
                                    <RefreshCw size={11} /> Models
                                  </button>
                                  <button type="button" className="btn" onClick={() => startEdit(k)} title="Edit key settings">
                                    <Edit3 size={11} /> Edit
                                  </button>
                                  <button type="button" className="btn" onClick={() => toggleStatus(k)}>
                                    {k.status === 'disabled' ? 'Enable' : 'Disable'}
                                  </button>
                                  <button type="button" className="btn" onClick={() => handleReset(k.id)} title="Reset daily counter">
                                    <RotateCcw size={11} /> Reset
                                  </button>
                                  <button type="button" className="btn btn-danger" onClick={() => handleDelete(k.id)} title="Delete key" style={{ marginLeft: 'auto' }}>
                                    <Trash2 size={11} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* CIRCUIT-BROKEN / DISABLED MODELS */}
                  {circuitBreakers.length > 0 && (
                    <div className="settings-card">
                      <div className="settings-card-head">
                        <strong><AlertTriangle size={14} style={{ verticalAlign: -2, marginRight: 6, color: '#f87171' }} />Disabled Models (Circuit Breaker)</strong>
                        <span>Skipped until cooldown expires (60m for 3 failures, 24h for limit:0 / 404)</span>
                      </div>
                      <table className="logs-table">
                        <thead>
                          <tr>
                            <th>Key</th>
                            <th>Model</th>
                            <th>Reason</th>
                            <th>Until</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {circuitBreakers.map((cb) => (
                            <tr key={`${cb.key_id}:${cb.model}`}>
                              <td>{cb.key_label || cb.key_id}</td>
                              <td><strong>{cb.model}</strong></td>
                              <td style={{ color: '#f87171', fontSize: 11.5 }}>{cb.reason}</td>
                              <td style={{ fontSize: 11.5 }}>{cb.disabled_until?.slice(11, 19) || cb.disabled_until}</td>
                              <td>
                                <button type="button" className="btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => handleResetCircuit(cb.key_id, cb.model)}>
                                  <RotateCcw size={11} /> Re-enable
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: MODEL/STEP PERFORMANCE + RECENT CALLS */}
                <div className="gk-col">
                  <div className="settings-card">
                    <div className="settings-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <strong><BarChart3 size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Performance Breakdown</strong>
                        <span>Calls, latency, wait time, and wasted calls</span>
                      </div>
                      <div className="tabs tabs-inline">
                        <button type="button" className={`tab ${breakdownGroup === 'model' ? 'active' : ''}`} onClick={() => setBreakdownGroup('model')}>
                          By Model
                        </button>
                        <button type="button" className={`tab ${breakdownGroup === 'step' ? 'active' : ''}`} onClick={() => setBreakdownGroup('step')}>
                          By Step
                        </button>
                      </div>
                    </div>

                    {stats.modelBreakdown.length === 0 ? (
                      <div className="empty-out">No model calls recorded yet.</div>
                    ) : breakdownGroup === 'model' ? (
                      <table className="logs-table">
                        <thead>
                          <tr>
                            <th>Model</th>
                            <th>Calls</th>
                            <th>Wasted</th>
                            <th>Avg</th>
                            <th>Tokens (In/Out)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stats.modelBreakdown.map((m) => {
                            const avg = m.calls > 0 ? Math.round(m.totalMs / m.calls) : 0;
                            const share = Math.round((m.calls / stats.maxModelCalls) * 100);
                            return (
                              <tr key={m.model}>
                                <td>
                                  <strong>{m.model}</strong>
                                  <div className="gk-bar-track"><div className="gk-bar-fill" style={{ width: `${share}%` }} /></div>
                                </td>
                                <td>{m.calls}</td>
                                <td style={{ color: m.errors > 0 ? '#f87171' : '#34d399', fontWeight: 600 }}>{m.errors}</td>
                                <td style={{ color: avg > 30000 ? '#fbbf24' : 'inherit' }}>{avg ? `${(avg / 1000).toFixed(1)}s` : '—'}</td>
                                <td style={{ fontSize: 11.5 }}>{m.tokensIn.toLocaleString()} / {m.tokensOut.toLocaleString()}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <table className="logs-table">
                        <thead>
                          <tr>
                            <th>Step / Purpose</th>
                            <th>Model</th>
                            <th>Calls</th>
                            <th>Wasted</th>
                            <th>Avg</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stats.stepBreakdown.map((s) => {
                            const avg = s.calls > 0 ? Math.round(s.totalMs / s.calls) : 0;
                            return (
                              <tr key={s.key}>
                                <td><strong>Step {s.step || '—'}</strong> <span style={{ color: 'var(--muted)', fontSize: 11 }}>({s.purpose})</span></td>
                                <td style={{ fontSize: 11.5 }}>{s.model}</td>
                                <td>{s.calls}</td>
                                <td style={{ color: s.errors > 0 ? '#f87171' : '#34d399', fontWeight: 600 }}>{s.errors}</td>
                                <td>{avg ? `${(avg / 1000).toFixed(1)}s` : '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* COMPACT RECENT ACTIVITY FEED */}
                  <div className="settings-card">
                    <div className="settings-card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <strong><Activity size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Recent Activity</strong>
                        <span>Latest {Math.min(6, logs.length)} API calls across all steps</span>
                      </div>
                      <button type="button" className="btn" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => setSection('logs')}>
                        View All ({logs.length})
                      </button>
                    </div>
                    {logs.length === 0 ? (
                      <div className="empty-out">No API requests logged yet.</div>
                    ) : (
                      <div className="gk-recent-list">
                        {logs.slice(0, 6).map((l) => (
                          <div key={l.id} className="gk-recent-row">
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ color: l.status === 'ok' ? '#34d399' : '#f87171', fontWeight: 700 }}>
                                  {l.status === 'ok' ? '●' : '▲'}
                                </span>
                                <strong>{l.model}</strong>
                                {l.agent_step ? <span className="choice-pill" style={{ fontSize: 10, padding: '0 6px' }}>Step {l.agent_step}</span> : null}
                              </div>
                              <div style={{ fontSize: 11, color: l.status === 'ok' ? 'var(--muted)' : '#fca5a5', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                                {l.error_message || `${keyLabelById[l.key_id] || l.key_id} · ${l.purpose || 'general'} · ${l.tokens_in}/${l.tokens_out} tok`}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0, fontSize: 11, color: 'var(--muted)' }}>
                              <div><strong style={{ color: 'var(--text)' }}>{l.duration_ms}ms</strong></div>
                              <div>{l.created_at?.slice(11, 19) || '—'}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'add' && (
            <div className="gk-grid-2">
              <form className="settings-card" onSubmit={handleAdd}>
                <div className="settings-card-head">
                  <strong>Add New Google Gemini API Key</strong>
                  <span>Stored locally in SQLite (studio.db) for automatic key &amp; model rotation</span>
                </div>

                <div className="settings-grid">
                  <div className="field">
                    <label>Key Label</label>
                    <input className="input" placeholder="e.g. Project A Free #1" value={label} onChange={(e) => setLabel(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>API Key</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input className="input" type="password" placeholder="AIza..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                      <button type="button" className="btn" onClick={handleFetchModels} disabled={fetchingModels}>
                        <RefreshCw size={13} /> {fetchingModels ? '...' : 'Fetch'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="settings-grid">
                  <div className="field">
                    <label>Primary Model</label>
                    <input
                      className="input"
                      list="gemini-models-list"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="gemini-3.5-flash-lite"
                    />
                    <datalist id="gemini-models-list">
                      {availableModels.map((m) => <option key={m} value={m} />)}
                    </datalist>
                  </div>
                  <div className="field">
                    <label>Fallback Models (Comma-Separated)</label>
                    <input
                      className="input"
                      value={fallbackModels}
                      onChange={(e) => setFallbackModels(e.target.value)}
                      placeholder="gemini-3.8-flash,gemini-2.5-flash"
                    />
                  </div>
                </div>

                <div className="settings-grid">
                  <div className="field">
                    <label>Retries / Model</label>
                    <input className="input" type="number" min="0" max="5" value={maxRetries} onChange={(e) => setMaxRetries(Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label>Daily Req Limit</label>
                    <input className="input" type="number" value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label>RPM Limit</label>
                    <input className="input" type="number" value={rpmLimit} onChange={(e) => setRpmLimit(Number(e.target.value))} />
                  </div>
                </div>

                <div>
                  <button type="submit" className="btn btn-primary">
                    <Plus size={14} /> Add Key to Rotation
                  </button>
                </div>
              </form>

              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>Live &amp; Recommended Models ({availableModels.length})</strong>
                  <span>Click any model below to set it as your Primary Model</span>
                </div>
                <div className="gk-model-chips">
                  {availableModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`gk-model-chip ${model === m ? 'active' : ''}`}
                      onClick={() => setModel(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                  <div>• <strong>Quota separation:</strong> Google AI Studio rate limits apply per GCP project, so use keys from separate Google projects for true failover.</div>
                  <div>• <strong>Recommended chain:</strong> Primary <code>gemini-3.5-flash-lite</code> with fallback <code>gemini-3.8-flash</code>.</div>
                </div>
              </div>
            </div>
          )}

          {section === 'logs' && (
            <div className="gk-stack">
              <div className="settings-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div className="seg-mini">
                    <button type="button" className={logFilter === 'all' ? 'active' : ''} onClick={() => setLogFilter('all')}>All ({logs.length})</button>
                    <button type="button" className={logFilter === 'ok' ? 'active' : ''} onClick={() => setLogFilter('ok')}>OK</button>
                    <button type="button" className={logFilter === 'errors' ? 'active' : ''} onClick={() => setLogFilter('errors')}>Errors / 429</button>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative' }}>
                      <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
                      <input
                        className="input"
                        style={{ paddingLeft: 28, width: 220 }}
                        placeholder="Search model, step, error..."
                        value={logSearch}
                        onChange={(e) => setLogSearch(e.target.value)}
                      />
                    </div>
                    <select className="input" style={{ width: 'auto' }} value={keyFilter} onChange={(e) => setKeyFilter(e.target.value)}>
                      <option value="all">All Keys</option>
                      {keys.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                    </select>
                  </div>
                </div>

                <table className="logs-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Key</th>
                      <th>Model</th>
                      <th>Step / Purpose</th>
                      <th>Tokens</th>
                      <th>Status</th>
                      <th>Latency</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((l) => (
                      <tr key={l.id}>
                        <td style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{l.created_at?.slice(11, 19) || '—'}</td>
                        <td>{keyLabelById[l.key_id] || l.key_id}</td>
                        <td><strong>{l.model}</strong></td>
                        <td>{l.agent_step ? `Step ${l.agent_step}` : '—'}{l.purpose ? ` · ${l.purpose}` : ''}</td>
                        <td>{l.tokens_in} / {l.tokens_out}</td>
                        <td style={{ color: l.status === 'ok' ? '#34d399' : '#f87171', fontWeight: 600 }}>{l.status}</td>
                        <td>{l.duration_ms}ms{l.wait_ms ? ` (+${Math.round(l.wait_ms / 1000)}s wait)` : ''}</td>
                        <td style={{ color: '#fca5a5', maxWidth: 280, wordBreak: 'break-word' }}>{l.error_message || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
