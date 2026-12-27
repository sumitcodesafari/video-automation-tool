import React, { useState, useEffect } from 'react';
import { Settings, X, Cpu, Layers, Save, RotateCcw, Database, CheckCircle2 } from 'lucide-react';

const STYLES = ['deep-dive', 'night-file', 'inside-out', 'stick-story', 'paper-atlas', 'tall-tale'];

export default function SettingsDashboardModal({ open, onClose, onSettingsSaved }) {
  const [tab, setTab] = useState('agents'); // 'agents' | 'defaults'
  const [agents, setAgents] = useState([]);
  const [settings, setSettings] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [system, setSystem] = useState(null);
  const [savedMsg, setSavedMsg] = useState('');

  async function load() {
    const [aRes, sRes] = await Promise.all([
      fetch('/api/agent-defs').then((r) => r.json()),
      fetch('/api/settings').then((r) => r.json()),
    ]);
    setAgents(aRes.agents || []);
    setSettings(sRes.settings || {});
    setDefaults(sRes.defaults || {});
    setSystem(sRes.system || {});
    setSavedMsg('');
  }

  useEffect(() => {
    if (open) load();
  }, [open]);

  if (!open) return null;

  async function handleSave(e) {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    });
    const data = await res.json();
    setSettings(data.settings);
    setSavedMsg('Defaults saved to SQLite (studio.db).');
    onSettingsSaved?.(data.settings);
  }

  async function handleResetDefaults() {
    if (!defaults) return;
    setSettings({ ...defaults });
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: defaults }),
    });
    setSavedMsg('Restored factory defaults.');
    onSettingsSaved?.(defaults);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings size={16} /> Studio Settings &amp; 7-Agent Feature Dashboard
          </span>
          <button className="btn" onClick={onClose}><X size={14} /></button>
        </div>

        <div className="modal-body">
          <div className="tabs">
            <button className={`tab ${tab === 'agents' ? 'active' : ''}`} onClick={() => setTab('agents')}>
              <Layers size={13} style={{ marginRight: 5, verticalAlign: -2 }} /> All 7 Agents &amp; Features
            </button>
            <button className={`tab ${tab === 'defaults' ? 'active' : ''}`} onClick={() => setTab('defaults')}>
              <Cpu size={13} style={{ marginRight: 5, verticalAlign: -2 }} /> Default Settings &amp; System Info
            </button>
          </div>

          {tab === 'agents' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Each agent is isolated: if one fails, previous outputs remain intact and you can resume from the failed step. Every agent supports <strong>Dummy Mode (0 tokens)</strong> and <strong>Live Mode</strong>.
              </div>
              {agents.map((a) => (
                <div key={a.step} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, background: 'var(--panel-2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="step-num">{a.step}</span>
                      <strong style={{ fontSize: 14 }}>{a.name}</strong>
                    </div>
                    <span className={`status-pill ${a.usesAI ? 'status-running' : 'status-completed'}`} style={{ animation: 'none' }}>
                      {a.engine || (a.usesAI ? 'Google Gemini API' : 'Local CLI')}
                    </span>
                  </div>

                  <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 6 }}>{a.description}</div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8, fontSize: 12 }}>
                    <div style={{ background: '#0e131d', padding: 8, borderRadius: 8, border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>Accepts (Input)</div>
                      <div style={{ marginTop: 3 }}>{a.inputsSummary}</div>
                    </div>
                    <div style={{ background: '#0e131d', padding: 8, borderRadius: 8, border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>Produces (Output)</div>
                      <div style={{ marginTop: 3 }}>{a.outputsSummary}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {(a.features || []).map((f) => (
                      <span key={f} className="choice-pill active" style={{ fontSize: 11, padding: '2px 8px' }}>
                        <CheckCircle2 size={10} /> {f}
                      </span>
                    ))}
                    {(a.tools || []).map((t) => (
                      <span key={t} className="choice-pill" style={{ fontSize: 11, padding: '2px 8px' }}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'defaults' && settings && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {savedMsg && (
                <div style={{ color: '#34d399', fontSize: 12, padding: '8px 10px', background: 'rgba(16,185,129,0.1)', borderRadius: 8 }}>
                  {savedMsg}
                </div>
              )}

              <div className="field-row">
                <div className="field">
                  <label>Default Visual Style</label>
                  <select className="input" value={settings.default_style} onChange={(e) => setSettings({ ...settings, default_style: e.target.value })}>
                    {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Default Voiceover Mode</label>
                  <select className="input" value={settings.default_voice_mode} onChange={(e) => setSettings({ ...settings, default_voice_mode: e.target.value })}>
                    <option value="ai">AI Voice (Kokoro-82M)</option>
                    <option value="own">Own Recording (words.py --audio)</option>
                    <option value="captions">Captions Only (estimate.py)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Default Kokoro Voice ID</label>
                  <input className="input" value={settings.default_voice} onChange={(e) => setSettings({ ...settings, default_voice: e.target.value })} />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>Default Length (Seconds)</label>
                  <input className="input" type="number" min="15" max="60" value={settings.default_target_seconds} onChange={(e) => setSettings({ ...settings, default_target_seconds: Number(e.target.value) })} />
                </div>
                <div className="field">
                  <label>Default Render FPS</label>
                  <select className="input" value={settings.default_fps} onChange={(e) => setSettings({ ...settings, default_fps: Number(e.target.value) })}>
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
                <div className="field">
                  <label>Default Music Bed</label>
                  <input className="input" value={settings.default_music} onChange={(e) => setSettings({ ...settings, default_music: e.target.value })} />
                </div>
                <div className="field">
                  <label>Default End Handle</label>
                  <input className="input" value={settings.default_handle} onChange={(e) => setSettings({ ...settings, default_handle: e.target.value })} />
                </div>
                <div className="field">
                  <label>Step 4 (Scene Coder) Model Override</label>
                  <input
                    className="input"
                    value={settings.scene_coder_model || ''}
                    onChange={(e) => setSettings({ ...settings, scene_coder_model: e.target.value })}
                    placeholder="e.g. gemini-3.8-flash (blank = key default)"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary"><Save size={14} /> Save Defaults</button>
                <button type="button" className="btn" onClick={handleResetDefaults}><RotateCcw size={14} /> Reset Factory Defaults</button>
              </div>

              {system && (
                <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, background: '#0e131d', fontSize: 12 }}>
                  <div style={{ fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Database size={14} /> Persistent Storage &amp; Runtime Info
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '6px 12px', color: 'var(--muted)' }}>
                    <span>SQLite Database:</span><code style={{ color: 'var(--text)' }}>{system.dbPath}</code>
                    <span>Skill Root:</span><code style={{ color: 'var(--text)' }}>{system.skillRoot}</code>
                    <span>Recorded Runs:</span><strong style={{ color: 'var(--text)' }}>{system.runsCount}</strong>
                    <span>Active Gemini Keys:</span><strong style={{ color: 'var(--text)' }}>{system.activeKeysCount}</strong>
                    <span>Node.js Runtime:</span><strong style={{ color: 'var(--text)' }}>{system.nodeVersion}</strong>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
