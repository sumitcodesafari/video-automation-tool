import React, { useState, useEffect } from 'react';
import { Key, Plus, RotateCcw, Trash2, X, Activity, RefreshCw, Edit3, Check } from 'lucide-react';

const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
];

export default function GeminiKeysModal({ open, onClose, onKeysChanged }) {
  const [keys, setKeys] = useState([]);
  const [logs, setLogs] = useState([]);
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

  async function load() {
    const [kRes, lRes] = await Promise.all([
      fetch('/api/keys').then((r) => r.json()),
      fetch('/api/keys/logs?limit=25').then((r) => r.json()),
    ]);
    setKeys(kRes.keys || []);
    setLogs(lRes.logs || []);
  }

  useEffect(() => {
    if (open) load();
  }, [open]);

  if (!open) return null;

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
        setModelInfo(`Loaded ${ids.length} live models for this key: ${ids.slice(0, 6).join(', ')}${ids.length > 6 ? '...' : ''}`);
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Key size={16} /> Google Gemini API Keys, Live Models &amp; Auto-Failover
          </span>
          <button className="btn" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="modal-body">
          {error && <div className="error-banner">{error}</div>}
          {modelInfo && <div style={{ color: '#34d399', fontSize: 12, padding: '6px 10px', background: 'rgba(16,185,129,0.1)', borderRadius: 8 }}>{modelInfo}</div>}

          <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, background: '#0e131d', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 600 }}>
              Add Gemini Key (auto-retries on failure, auto-switches fallback models, &amp; rotates keys on 429)
            </div>

            <div className="field-row">
              <div className="field">
                <label>Key Label</label>
                <input className="input" placeholder="e.g. Personal Free #1" value={label} onChange={(e) => setLabel(e.target.value)} />
              </div>
              <div className="field">
                <label>API Key</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="input" style={{ flex: 1 }} type="password" placeholder="AIza..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                  <button type="button" className="btn" onClick={handleFetchModels} disabled={fetchingModels} title="Fetch live available models from Google for this key">
                    <RefreshCw size={13} /> {fetchingModels ? '...' : 'Fetch Models'}
                  </button>
                </div>
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Primary Model (editable)</label>
                <input
                  className="input"
                  list="gemini-model-list"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Select or type model ID"
                />
                <datalist id="gemini-model-list">
                  {availableModels.map((m) => <option key={m} value={m} />)}
                </datalist>
              </div>
              <div className="field">
                <label>Fallback Models (comma-separated)</label>
                <input
                  className="input"
                  value={fallbackModels}
                  onChange={(e) => setFallbackModels(e.target.value)}
                  placeholder="gemini-3.8-flash"
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Retries / Model</label>
                <input className="input" type="number" min="0" max="5" value={maxRetries} onChange={(e) => setMaxRetries(e.target.value)} />
              </div>
              <div className="field">
                <label>Daily Req Limit</label>
                <input className="input" type="number" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} />
              </div>
              <div className="field">
                <label>RPM Limit</label>
                <input className="input" type="number" value={rpmLimit} onChange={(e) => setRpmLimit(e.target.value)} />
              </div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" type="submit"><Plus size={14} /> Add Key</button>
              </div>
            </div>
          </form>

          <div>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>Configured Keys ({keys.length})</div>
            {keys.length === 0 ? (
              <div style={{ color: 'var(--muted)', padding: 12, border: '1px dashed var(--border)', borderRadius: 8 }}>
                No Gemini keys added yet. You can still test all 7 agents in <strong>Dummy Mode</strong> with 0 tokens.
              </div>
            ) : (
              keys.map((k) => (
                <div key={k.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 8, background: 'var(--panel-2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <strong>{k.label}</strong>{' '}
                      <span style={{ color: 'var(--muted)', fontSize: 11 }}>{k.api_key_masked} · {k.model}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={`status-pill status-${k.status}`}>{k.status}</span>
                      <button className="btn" onClick={() => handleFetchModelsForStoredKey(k.id)} title="Fetch live models for this key">
                        <RefreshCw size={12} /> Models
                      </button>
                      <button className="btn" onClick={() => (editingId === k.id ? saveEdit(k.id) : startEdit(k))}>
                        {editingId === k.id ? <><Check size={12} /> Save</> : <><Edit3 size={12} /> Edit</>}
                      </button>
                      <button className="btn" onClick={() => toggleStatus(k)}>{k.status === 'disabled' ? 'Enable' : 'Disable'}</button>
                      <button className="btn" title="Reset Quota Counters" onClick={() => handleReset(k.id)}><RotateCcw size={13} /></button>
                      <button className="btn btn-danger" title="Delete Key" onClick={() => handleDelete(k.id)}><Trash2 size={13} /></button>
                    </div>
                  </div>

                  {editingId === k.id ? (
                    <div className="field-row" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                      <div className="field">
                        <label>Primary Model</label>
                        <input className="input" list="gemini-model-list" value={editPatch.model} onChange={(e) => setEditPatch({ ...editPatch, model: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>Fallback Models</label>
                        <input className="input" value={editPatch.fallback_models} onChange={(e) => setEditPatch({ ...editPatch, fallback_models: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>Retries</label>
                        <input className="input" type="number" min="0" max="5" value={editPatch.max_retries} onChange={(e) => setEditPatch({ ...editPatch, max_retries: e.target.value })} />
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                      Fallback chain: <span style={{ color: 'var(--text)' }}>{k.fallback_models || 'none'}</span> · Retries: <span style={{ color: 'var(--text)' }}>{k.max_retries ?? 2}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
                    <span>Requests: <strong style={{ color: 'var(--text)' }}>{k.requests_used} / {k.daily_limit}</strong></span>
                    <span>Tokens In: <strong style={{ color: 'var(--text)' }}>{k.tokens_in.toLocaleString()}</strong></span>
                    <span>Tokens Out: <strong style={{ color: 'var(--text)' }}>{k.tokens_out.toLocaleString()}</strong></span>
                    <span>Errors / 429s: <strong style={{ color: k.errors_count > 0 ? 'var(--red)' : 'var(--text)' }}>{k.errors_count} ({k.rate_limit_hits} 429)</strong></span>
                  </div>
                  <div className="quota-bar">
                    <div className="quota-fill" style={{ width: `${k.quota_pct}%`, background: k.quota_pct > 85 ? 'var(--red)' : 'var(--accent)' }} />
                  </div>
                  {k.last_error && <div style={{ marginTop: 6, fontSize: 11, color: '#fca5a5' }}>Last error: {k.last_error}</div>}
                </div>
              ))
            )}
          </div>

          <div>
            <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={14} /> Recent Key Usage Logs
            </div>
            {logs.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 12 }}>No live API calls recorded yet.</div>
            ) : (
              <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr style={{ background: '#0e131d', textAlign: 'left', color: 'var(--muted)' }}>
                      <th style={{ padding: '6px 8px' }}>Key</th>
                      <th style={{ padding: '6px 8px' }}>Model</th>
                      <th style={{ padding: '6px 8px' }}>Step</th>
                      <th style={{ padding: '6px 8px' }}>Tokens</th>
                      <th style={{ padding: '6px 8px' }}>Status</th>
                      <th style={{ padding: '6px 8px' }}>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} style={{ borderTop: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 8px' }}>{l.key_label || l.key_id}</td>
                        <td style={{ padding: '6px 8px' }}>{l.model}</td>
                        <td style={{ padding: '6px 8px' }}>Agent {l.agent_step || '-'}</td>
                        <td style={{ padding: '6px 8px' }}>{l.tokens_in} / {l.tokens_out}</td>
                        <td style={{ padding: '6px 8px', color: l.status === 'ok' ? '#34d399' : '#f87171' }}>{l.status}</td>
                        <td style={{ padding: '6px 8px', color: 'var(--muted)' }}>{l.duration_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
