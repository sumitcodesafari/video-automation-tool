import React, { useState, useEffect } from 'react';
import {
  Settings, ArrowLeft, Cpu, Layers, Save, RotateCcw, Database,
  CheckCircle2, Sliders, Volume2, Key, Terminal, FlaskConical, Zap, Play, ShieldCheck, Trash2, History
} from 'lucide-react';

const STYLES = ['auto', 'deep-dive', 'night-file', 'inside-out', 'stick-story', 'paper-atlas', 'tall-tale'];
const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese', 'Korean', 'Arabic'];
const GEMINI_VOICES = ['Aoede', 'Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus'];
const VOICES = ['am_michael', 'af_heart', 'af_bella', 'am_adam', 'bf_emma', 'bm_george'];
const TTS_STYLES = ['natural', 'storyteller', 'documentary', 'energetic_explainer', 'kids_friendly', 'suspense'];

const NAV_ITEMS = [
  { id: 'general', label: 'Video Defaults', icon: Sliders, desc: 'Default topic style, language, duration, and branding' },
  { id: 'audio', label: 'Audio & Voice', icon: Volume2, desc: 'Voiceover engine, Kokoro voice ID, and music bed' },
  { id: 'render', label: 'AI & Rendering', icon: Cpu, desc: 'Scene coder model override, FPS, and API keys' },
  { id: 'agents', label: '7-Agent Blueprint', icon: Layers, desc: 'Architecture, inputs, outputs, and tools per step' },
  { id: 'system', label: 'System & Storage', icon: Database, desc: 'SQLite database, skill root, and runtime metrics' },
];

export default function SettingsDashboard({ onBack, onSettingsSaved, onOpenKeys }) {
  const [section, setSection] = useState('general');
  const [agents, setAgents] = useState([]);
  const [selectedAgentStep, setSelectedAgentStep] = useState(1);
  const [blueprintTab, setBlueprintTab] = useState('overview'); // 'overview' | 'test'
  const [testMode, setTestMode] = useState('dummy'); // 'dummy' | 'live'
  const [testInputDraft, setTestInputDraft] = useState('');
  const [testInputError, setTestInputError] = useState('');
  const [promptDraft, setPromptDraft] = useState('');
  const [testRunning, setTestRunning] = useState(false);
  const [testHistory, setTestHistory] = useState([]);
  const [activeTestResult, setActiveTestResult] = useState(null);
  const [skillMsg, setSkillMsg] = useState('');
  const [settings, setSettings] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [system, setSystem] = useState(null);
  const [savedMsg, setSavedMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [ttsCallsToday, setTtsCallsToday] = useState(0);
  const [ttsCheck, setTtsCheck] = useState(null);
  const [ttsChecking, setTtsChecking] = useState(false);
  const [hintsDraft, setHintsDraft] = useState('{}');

  async function load() {
    const [aRes, sRes, tRes] = await Promise.all([
      fetch('/api/agent-defs').then((r) => r.json()),
      fetch('/api/settings').then((r) => r.json()),
      fetch('/api/tts/status').then((r) => r.json()).catch(() => ({ callsToday: 0 })),
    ]);
    setAgents(aRes.agents || []);
    setSettings(sRes.settings || {});
    setDefaults(sRes.defaults || {});
    setSystem(sRes.system || {});
    setTtsCallsToday(tRes.callsToday || 0);
    setHintsDraft(JSON.stringify(sRes.settings?.pronunciation_hints || {}, null, 2));
  }

  async function handleValidateTts() {
    if (ttsChecking) return;
    setTtsChecking(true);
    try {
      const res = await fetch('/api/tts/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: settings?.default_gemini_tts_model,
          voiceName: settings?.default_gemini_voice,
        }),
      }).then((r) => r.json());
      setTtsCheck(res);
    } finally {
      setTtsChecking(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function loadTestHistory(step) {
    const res = await fetch(`/api/agents/${step}/tests`).then((r) => r.json());
    const list = res.tests || [];
    setTestHistory(list);
    setActiveTestResult(list[0] || null);
  }

  useEffect(() => {
    const ag = agents.find((a) => a.step === selectedAgentStep);
    if (!ag) return;
    setTestInputDraft(JSON.stringify(ag.dummyInput || {}, null, 2));
    setTestInputError('');
    setPromptDraft(ag.customSystemPrompt || ag.defaultSystemPrompt || '');
    setSkillMsg('');
    loadTestHistory(ag.step);
  }, [selectedAgentStep, agents.length]);

  async function handleRunAgentTest() {
    let parsedInput = null;
    try {
      parsedInput = JSON.parse(testInputDraft || '{}');
      setTestInputError('');
    } catch (err) {
      setTestInputError(`Invalid JSON: ${err.message}`);
      return;
    }

    setTestRunning(true);
    setSkillMsg('');
    try {
      const ag = agents.find((a) => a.step === selectedAgentStep);
      const res = await fetch(`/api/agents/${selectedAgentStep}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: testMode,
          input: parsedInput,
          systemPromptOverride: ag?.usesAI ? promptDraft : undefined,
        }),
      }).then((r) => r.json());
      if (res.test) {
        setActiveTestResult(res.test);
        setTestHistory((prev) => [res.test, ...prev]);
      } else if (res.error) {
        setTestInputError(res.error);
      }
    } finally {
      setTestRunning(false);
    }
  }

  async function handleSaveSkillPrompt() {
    if (!promptDraft.trim()) return;
    await fetch(`/api/agents/${selectedAgentStep}/prompt`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt: promptDraft }),
    });
    setAgents((prev) =>
      prev.map((a) => (a.step === selectedAgentStep ? { ...a, customSystemPrompt: promptDraft } : a))
    );
    setSkillMsg('Custom skill prompt saved. Both Test Mode and Live Pipeline runs will use it.');
  }

  async function handleResetSkillPrompt() {
    const res = await fetch(`/api/agents/${selectedAgentStep}/prompt`, { method: 'DELETE' }).then((r) => r.json());
    const defPrompt = res.defaultSystemPrompt || '';
    setPromptDraft(defPrompt);
    setAgents((prev) =>
      prev.map((a) => (a.step === selectedAgentStep ? { ...a, customSystemPrompt: null } : a))
    );
    setSkillMsg('Restored built-in default skill prompt.');
  }

  async function handleClearTestHistory() {
    await fetch(`/api/agents/${selectedAgentStep}/tests`, { method: 'DELETE' });
    setTestHistory([]);
    setActiveTestResult(null);
  }

  async function handleSave(e) {
    e?.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings }),
      });
      const data = await res.json();
      setSettings(data.settings);
      setSavedMsg('Settings saved to SQLite (studio.db).');
      onSettingsSaved?.(data.settings);
    } finally {
      setSaving(false);
    }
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

  const activeNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  return (
    <div className="settings-dashboard">
      {/* LEFT NAVIGATION SIDEBAR */}
      <aside className="settings-sidebar">
        <div className="settings-sidebar-top">
          <button type="button" className="btn" style={{ width: '100%' }} onClick={onBack}>
            <ArrowLeft size={14} /> Back to Studio
          </button>
        </div>

        <div className="section-header" style={{ borderTop: '1px solid var(--border)' }}>
          <span>Settings Dashboard</span>
        </div>

        <nav className="settings-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
                onClick={() => {
                  setSection(item.id);
                  setSavedMsg('');
                }}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {system && (
          <div className="settings-sidebar-foot">
            <div>Active Keys: <strong>{system.activeKeysCount}</strong></div>
            <div>Recorded Runs: <strong>{system.runsCount}</strong></div>
          </div>
        )}
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="settings-content">
        <div className="settings-header">
          <div>
            <h2 className="settings-title">
              <Settings size={18} />
              <span>{activeNav.label}</span>
            </h2>
            <p className="settings-subtitle">{activeNav.desc}</p>
          </div>

          {['general', 'audio', 'render'].includes(section) && settings && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={handleResetDefaults}>
                <RotateCcw size={14} /> Reset Defaults
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                <Save size={14} /> {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>

        {savedMsg && (
          <div className="settings-banner-ok">
            <CheckCircle2 size={15} />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="settings-body">
          {section === 'general' && settings && (
            <div className="settings-stack">
              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>Default Video Generation</strong>
                  <span>Pre-fills the New Video form when launching Studio</span>
                </div>
                <div className="settings-grid">
                  <div className="field">
                    <label>Default Visual Style</label>
                    <select
                      className="input"
                      value={settings.default_style}
                      onChange={(e) => setSettings({ ...settings, default_style: e.target.value })}
                    >
                      {STYLES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>Default Language</label>
                    <select
                      className="input"
                      value={settings.default_language || 'English'}
                      onChange={(e) => setSettings({ ...settings, default_language: e.target.value })}
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>{lang}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>Default Target Length ({settings.default_target_seconds}s)</label>
                    <input
                      className="input"
                      type="number"
                      min="15"
                      max="60"
                      value={settings.default_target_seconds}
                      onChange={(e) => setSettings({ ...settings, default_target_seconds: Number(e.target.value) })}
                    />
                  </div>

                  <div className="field">
                    <label>Default Channel End Handle</label>
                    <input
                      className="input"
                      value={settings.default_handle}
                      onChange={(e) => setSettings({ ...settings, default_handle: e.target.value })}
                      placeholder="@yourchannel"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'audio' && settings && (
            <div className="settings-stack">
              <div className="settings-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div className="settings-card-head">
                    <strong>Gemini TTS (Default) &amp; Kokoro Local</strong>
                    <span>Configure speech synthesis provider, prebuilt voice, style, and fallback policy</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="choice-pill" style={{ fontSize: 11 }}>TTS calls today: {ttsCallsToday}</span>
                    <button type="button" className="btn" onClick={handleValidateTts} disabled={ttsChecking}>
                      {ttsChecking ? 'Testing...' : 'Test Gemini TTS'}
                    </button>
                  </div>
                </div>

                {ttsCheck && (
                  <div className={ttsCheck.ok ? 'settings-banner-ok' : 'step-hover-err'} style={{ margin: 0 }}>
                    <strong>TTS Check ({ttsCheck.status}):</strong> {ttsCheck.message}
                  </div>
                )}

                <div className="settings-grid">
                  <div className="field">
                    <label>Voice Provider</label>
                    <select
                      className="input"
                      value={settings.default_voice_provider || 'gemini'}
                      onChange={(e) => setSettings({ ...settings, default_voice_provider: e.target.value })}
                    >
                      <option value="gemini">Gemini TTS (Default)</option>
                      <option value="kokoro">Kokoro (Local)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label>Gemini TTS Model</label>
                    <select
                      className="input"
                      value={settings.default_gemini_tts_model || 'gemini-3.8-flash-tts'}
                      onChange={(e) => setSettings({ ...settings, default_gemini_tts_model: e.target.value })}
                    >
                      <option value="gemini-3.8-flash-tts">gemini-3.8-flash-tts</option>
                      <option value="gemini-3.1-flash-tts-preview">gemini-3.1-flash-tts-preview</option>
                      <option value="gemini-2.5-flash-preview-tts">gemini-2.5-flash-preview-tts</option>
                      {Boolean(settings.gemini_tts_has_billing) && (
                        <option value="gemini-2.5-pro-preview-tts">gemini-2.5-pro-preview-tts</option>
                      )}
                    </select>
                  </div>

                  <div className="field">
                    <label>Gemini Prebuilt Voice</label>
                    <select
                      className="input"
                      value={settings.default_gemini_voice || 'Aoede'}
                      onChange={(e) => setSettings({ ...settings, default_gemini_voice: e.target.value })}
                    >
                      {GEMINI_VOICES.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>TTS Style Preset</label>
                    <select
                      className="input"
                      value={settings.default_tts_style_preset || 'natural'}
                      onChange={(e) => setSettings({ ...settings, default_tts_style_preset: e.target.value })}
                    >
                      {TTS_STYLES.map((ts) => (
                        <option key={ts} value={ts}>{ts.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>If Gemini TTS Fails / Quota Exhausted</label>
                    <select
                      className="input"
                      value={settings.gemini_tts_fallback || 'stop'}
                      onChange={(e) => setSettings({ ...settings, gemini_tts_fallback: e.target.value })}
                    >
                      <option value="stop">Stop and ask me (never switch silently)</option>
                      <option value="kokoro">Fall back to Kokoro automatically</option>
                    </select>
                  </div>

                  <div className="field">
                    <label>Default Music Bed</label>
                    <input
                      className="input"
                      value={settings.default_music}
                      onChange={(e) => setSettings({ ...settings, default_music: e.target.value })}
                      placeholder="built-in"
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Free-Text TTS Style Prompt (Optional override)</label>
                  <input
                    className="input"
                    value={settings.default_tts_style_prompt || ''}
                    onChange={(e) => setSettings({ ...settings, default_tts_style_prompt: e.target.value })}
                    placeholder="e.g. Read as a calm, engaging storyteller at ~165 wpm with clear pauses"
                  />
                </div>

                <div className="field">
                  <label>Pronunciation Hints Dictionary (JSON — applied to TTS only, captions keep original spelling)</label>
                  <textarea
                    className="input"
                    rows={4}
                    style={{ fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 12 }}
                    value={hintsDraft}
                    onChange={(e) => {
                      setHintsDraft(e.target.value);
                      try {
                        const parsed = JSON.parse(e.target.value || '{}');
                        setSettings({ ...settings, pronunciation_hints: parsed });
                      } catch {}
                    }}
                  />
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>Kokoro Local Voice &amp; Privacy</strong>
                  <span>Fallback / offline voiceover settings</span>
                </div>
                <div className="settings-grid">
                  <div className="field">
                    <label>Default Voiceover Mode</label>
                    <select
                      className="input"
                      value={settings.default_voice_mode}
                      onChange={(e) => setSettings({ ...settings, default_voice_mode: e.target.value })}
                    >
                      <option value="ai">AI Voice (Gemini TTS / Kokoro)</option>
                      <option value="own">Own Recording (words.py --audio)</option>
                      <option value="captions">Captions Only (estimate.py)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label>Default Kokoro Voice ID</label>
                    <select
                      className="input"
                      value={VOICES.includes(settings.default_voice) ? settings.default_voice : 'am_michael'}
                      onChange={(e) => setSettings({ ...settings, default_voice: e.target.value })}
                    >
                      {VOICES.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="test-isolation-banner" style={{ marginTop: 4 }}>
                  <span>
                    <strong>Privacy Notice:</strong> On the Gemini free tier, Google may use submitted script text to improve its products.
                  </span>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.gemini_tts_private_mode)}
                    onChange={(e) => setSettings({ ...settings, gemini_tts_private_mode: e.target.checked })}
                  />
                  <span>Disable Gemini TTS for private scripts (always use local Kokoro)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.gemini_tts_has_billing)}
                    onChange={(e) => setSettings({ ...settings, gemini_tts_has_billing: e.target.checked })}
                  />
                  <span>I have billing enabled (unlock gemini-2.5-pro-preview-tts)</span>
                </label>
              </div>
            </div>
          )}

          {section === 'render' && settings && (
            <div className="settings-stack">
              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>AI Model &amp; Video Export</strong>
                  <span>Configure Gemini model overrides and MP4 render framerate</span>
                </div>
                <div className="settings-grid">
                  <div className="field">
                    <label>Step 4 (Scene Coder) Model Override</label>
                    <input
                      className="input"
                      value={settings.scene_coder_model || ''}
                      onChange={(e) => setSettings({ ...settings, scene_coder_model: e.target.value })}
                      placeholder="e.g. gemini-3.5-flash-lite (blank = key default)"
                    />
                  </div>

                  <div className="field">
                    <label>Default Render FPS (Step 7)</label>
                    <select
                      className="input"
                      value={settings.default_fps}
                      onChange={(e) => setSettings({ ...settings, default_fps: Number(e.target.value) })}
                    >
                      <option value={24}>24 fps (Cinematic)</option>
                      <option value={30}>30 fps (Standard Shorts)</option>
                      <option value={60}>60 fps (High Frame Rate)</option>
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={settings.visualUpgrade !== false}
                    onChange={(e) => setSettings({ ...settings, visualUpgrade: e.target.checked })}
                  />
                  <span>
                    <strong>Visual Detail Upgrade (V2):</strong> Age-proportioned jointed characters, action micro-poses, close-up faces &amp; 5-layer backgrounds
                  </span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={settings.eventTemplates !== false}
                    onChange={(e) => setSettings({ ...settings, eventTemplates: e.target.checked })}
                  />
                  <span>
                    <strong>Event Template Library (Patch D):</strong> Deterministic 21-event story scenes, cast roles, word budget &amp; payoff checks
                  </span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={settings.contentRouting !== false}
                    onChange={(e) => setSettings({ ...settings, contentRouting: e.target.checked })}
                  />
                  <span>
                    <strong>Content-Type Routing (Patch E v2):</strong> Route explainers/news to diagrams, clocks &amp; counters (no story monsters/prisons)
                  </span>
                </label>
              </div>

              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>Gemini API Keys &amp; Quota Rotation</strong>
                  <span>Manage active API keys, RPM/daily limits, and fallback models</span>
                </div>
                <div>
                  <button type="button" className="btn" onClick={onOpenKeys}>
                    <Key size={14} /> Open Gemini Keys Manager ({system?.activeKeysCount ?? 0} active)
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === 'agents' && (() => {
            const selectedAgent = agents.find((a) => a.step === selectedAgentStep) || agents[0];
            return (
              <div className="blueprint-layout">
                {/* MAIN DETAIL PANE */}
                <div className="blueprint-detail">
                  {selectedAgent ? (
                    <>
                      <div className="blueprint-detail-head">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <span className="blueprint-step-badge">{selectedAgent.step}</span>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{selectedAgent.name}</h3>
                                <span className={`status-pill ${selectedAgent.usesAI ? 'status-running' : 'status-completed'}`} style={{ animation: 'none' }}>
                                  {selectedAgent.engine || (selectedAgent.usesAI ? 'Google Gemini API' : 'Local CLI')}
                                </span>
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                                Step {selectedAgent.step} of {agents.length} · Isolated execution · Supports Dummy (0 tokens) &amp; Live Mode
                              </div>
                            </div>
                          </div>

                          <div className="seg-mini">
                            <button
                              type="button"
                              className={blueprintTab === 'overview' ? 'active' : ''}
                              onClick={() => setBlueprintTab('overview')}
                            >
                              Overview &amp; Contract
                            </button>
                            <button
                              type="button"
                              className={blueprintTab === 'test' ? 'active' : ''}
                              onClick={() => setBlueprintTab('test')}
                            >
                              Test Mode &amp; Skill Tuning
                            </button>
                          </div>
                        </div>
                      </div>

                      {blueprintTab === 'overview' && (
                        <>
                          <div className="settings-card">
                            <div className="settings-card-head">
                              <strong>Role &amp; Responsibility</strong>
                              <span>What this agent does in the 7-stage pipeline</span>
                            </div>
                            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--text)' }}>
                              {selectedAgent.description}
                            </p>
                          </div>

                          <div className="blueprint-io-grid">
                            <div className="settings-card">
                              <div className="settings-card-head">
                                <strong>Accepts (Input Contract)</strong>
                                <span>Upstream data passed into Step {selectedAgent.step}</span>
                              </div>
                              <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--text)' }}>
                                {selectedAgent.inputsSummary}
                              </div>
                            </div>

                            <div className="settings-card">
                              <div className="settings-card-head">
                                <strong>Produces (Output Contract)</strong>
                                <span>Artifacts &amp; fields passed downstream</span>
                              </div>
                              <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--text)' }}>
                                {selectedAgent.outputsSummary}
                              </div>
                            </div>
                          </div>

                          <div className="blueprint-io-grid">
                            <div className="settings-card">
                              <div className="settings-card-head">
                                <strong>Key Capabilities</strong>
                                <span>Built-in pipeline behaviors</span>
                              </div>
                              <div className="blueprint-tag-list">
                                {(selectedAgent.features || []).map((f) => (
                                  <span key={f} className="choice-pill active" style={{ fontSize: 11.5 }}>
                                    <CheckCircle2 size={12} /> {f}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="settings-card">
                              <div className="settings-card-head">
                                <strong>Tools &amp; Runtime Modules</strong>
                                <span>Underlying scripts &amp; APIs invoked</span>
                              </div>
                              <div className="blueprint-tag-list">
                                {(selectedAgent.tools || []).map((t) => (
                                  <span key={t} className="blueprint-tool-chip">
                                    <Terminal size={11} /> {t}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          {selectedAgent.dummyInput && (
                            <div className="settings-card">
                              <div className="settings-card-head">
                                <strong>Default Input Schema</strong>
                                <span>Reference JSON payload for Step {selectedAgent.step}</span>
                              </div>
                              <pre className="code-snippet">{JSON.stringify(selectedAgent.dummyInput, null, 2)}</pre>
                            </div>
                          )}
                        </>
                      )}

                      {blueprintTab === 'test' && (
                        <>
                          <div className="test-isolation-banner">
                            <ShieldCheck size={16} />
                            <span>
                              <strong>Isolated Sandbox:</strong> Test runs are stored separately in <code>agent_tests</code> and never modify or override active pipeline runs.
                            </span>
                          </div>

                          {/* TEST RUNNER BAR */}
                          <div className="settings-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                              <div className="mode-switch">
                                <button
                                  type="button"
                                  className={`mode-btn ${testMode === 'dummy' ? 'active-dummy' : ''}`}
                                  onClick={() => setTestMode('dummy')}
                                >
                                  <FlaskConical size={13} /> Dummy Test (0 Tokens)
                                </button>
                                <button
                                  type="button"
                                  className={`mode-btn ${testMode === 'live' ? 'active-live' : ''}`}
                                  onClick={() => setTestMode('live')}
                                >
                                  <Zap size={13} /> Real / Live Test
                                </button>
                              </div>

                              <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => {
                                    setTestInputDraft(JSON.stringify(selectedAgent.dummyInput || {}, null, 2));
                                    setTestInputError('');
                                  }}
                                >
                                  <RotateCcw size={13} /> Reset Sample Input
                                </button>
                                <button
                                  type="button"
                                  className={`btn ${testMode === 'live' ? 'btn-primary' : 'btn-success'}`}
                                  onClick={handleRunAgentTest}
                                  disabled={testRunning}
                                >
                                  <Play size={13} /> {testRunning ? 'Running Test...' : `Run ${testMode === 'live' ? 'Real' : 'Dummy'} Test`}
                                </button>
                              </div>
                            </div>

                            {testInputError && (
                              <div className="step-hover-err">{testInputError}</div>
                            )}

                            <div className="field">
                              <label>Test Input Payload (JSON)</label>
                              <textarea
                                className="input"
                                rows={7}
                                style={{ fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 12 }}
                                value={testInputDraft}
                                onChange={(e) => setTestInputDraft(e.target.value)}
                              />
                            </div>
                          </div>

                          {/* SKILL / SYSTEM PROMPT EDITOR FOR AI AGENTS */}
                          {selectedAgent.usesAI && (
                            <div className="settings-card">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <div className="settings-card-head">
                                  <strong>Agent Skill / System Prompt</strong>
                                  <span>Refine instructions and test immediately to improve agent quality</span>
                                </div>
                                <span className={`status-pill ${selectedAgent.customSystemPrompt ? 'status-running' : 'status-idle'}`} style={{ animation: 'none' }}>
                                  {selectedAgent.customSystemPrompt ? 'Custom Skill Active' : 'Built-in Default'}
                                </span>
                              </div>

                              {skillMsg && (
                                <div className="settings-banner-ok" style={{ margin: 0 }}>{skillMsg}</div>
                              )}

                              <textarea
                                className="input"
                                rows={6}
                                style={{ fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 11.5, lineHeight: 1.45 }}
                                value={promptDraft}
                                onChange={(e) => setPromptDraft(e.target.value)}
                              />

                              <div style={{ display: 'flex', gap: 8 }}>
                                <button type="button" className="btn btn-primary" onClick={handleSaveSkillPrompt}>
                                  <Save size={13} /> Save Skill Prompt
                                </button>
                                <button type="button" className="btn" onClick={handleResetSkillPrompt}>
                                  <RotateCcw size={13} /> Reset to Default
                                </button>
                              </div>
                            </div>
                          )}

                          {/* LATEST / SELECTED TEST RESULT */}
                          {activeTestResult && (
                            <div className="settings-card">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <strong>Test Result #{activeTestResult.id}</strong>
                                  <span className={`status-pill status-${activeTestResult.status}`}>{activeTestResult.status}</span>
                                  <span className="choice-pill" style={{ fontSize: 11, padding: '2px 8px' }}>{activeTestResult.mode}</span>
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                                  {activeTestResult.duration_ms}ms · Tokens: {activeTestResult.tokens_in} in / {activeTestResult.tokens_out} out
                                </div>
                              </div>

                              {activeTestResult.error_text && (
                                <div className="step-hover-err">{activeTestResult.error_text}</div>
                              )}

                              {activeTestResult.output && (
                                <div className="field">
                                  <label>Output</label>
                                  <pre className="code-snippet" style={{ maxHeight: 240, overflowY: 'auto' }}>
                                    {typeof activeTestResult.output === 'string'
                                      ? activeTestResult.output
                                      : JSON.stringify(activeTestResult.output, null, 2)}
                                  </pre>
                                </div>
                              )}

                              {activeTestResult.logs_text && (
                                <div className="field">
                                  <label>Execution Logs</label>
                                  <pre className="log-view" style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                                    {activeTestResult.logs_text}
                                  </pre>
                                </div>
                              )}
                            </div>
                          )}

                          {/* TEST HISTORY */}
                          <div className="settings-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="settings-card-head">
                                <strong><History size={13} style={{ verticalAlign: -2, marginRight: 5 }} />Saved Test History ({testHistory.length})</strong>
                                <span>Isolated from pipeline run history</span>
                              </div>
                              {testHistory.length > 0 && (
                                <button type="button" className="btn" onClick={handleClearTestHistory}>
                                  <Trash2 size={13} /> Clear History
                                </button>
                              )}
                            </div>

                            {testHistory.length === 0 ? (
                              <div className="empty-out" style={{ padding: 14 }}>
                                No tests recorded for Step {selectedAgent.step} yet. Run a Dummy or Real test above.
                              </div>
                            ) : (
                              <div className="test-history-list">
                                {testHistory.map((t) => (
                                  <button
                                    key={t.id}
                                    type="button"
                                    className={`test-history-row ${activeTestResult?.id === t.id ? 'active' : ''}`}
                                    onClick={() => {
                                      setActiveTestResult(t);
                                      if (t.input) setTestInputDraft(JSON.stringify(t.input, null, 2));
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <strong>#{t.id}</strong>
                                      <span className={`status-pill status-${t.status}`} style={{ fontSize: 10, padding: '1px 6px' }}>{t.status}</span>
                                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{t.mode}</span>
                                    </div>
                                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                                      {t.duration_ms}ms · {t.tokens_in}/{t.tokens_out} tok · {t.created_at?.slice(11, 19)}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="empty-out">Loading agent blueprint...</div>
                  )}
                </div>

                {/* RIGHT-SIDE AGENT LIST (HIGH-LEVEL OVERVIEW) */}
                <aside className="blueprint-list">
                  <div className="blueprint-list-head">
                    <span>Pipeline Agents</span>
                    <span>{agents.length} Steps</span>
                  </div>
                  <div className="blueprint-list-scroll">
                    {agents.map((a) => {
                      const isSelected = (selectedAgent?.step || 1) === a.step;
                      return (
                        <button
                          key={a.step}
                          type="button"
                          className={`blueprint-list-item ${isSelected ? 'selected' : ''}`}
                          onClick={() => setSelectedAgentStep(a.step)}
                        >
                          <div className="blueprint-item-top">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span className="step-num">{a.step}</span>
                              <strong className="blueprint-item-name">{a.shortName || a.name}</strong>
                            </div>
                            <span className={`blueprint-engine-tag ${a.usesAI ? 'ai' : 'cli'}`}>
                              {a.usesAI ? 'AI' : 'CLI'}
                            </span>
                          </div>
                          <div className="blueprint-item-sub">{a.name}</div>
                          <div className="blueprint-item-meta">
                            <span>{a.usesAI ? 'Gemini API' : 'Local Runtime'}</span>
                            <span>{(a.tools || []).length} tools</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              </div>
            );
          })()}

          {section === 'system' && system && (
            <div className="settings-stack">
              <div className="out-kpis">
                <div className="kpi">
                  <span>Recorded Runs</span>
                  <strong>{system.runsCount}</strong>
                </div>
                <div className="kpi">
                  <span>Active Gemini Keys</span>
                  <strong>{system.activeKeysCount}</strong>
                </div>
                <div className="kpi">
                  <span>Node.js Runtime</span>
                  <strong>{system.nodeVersion}</strong>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-head">
                  <strong>Persistent Storage Paths</strong>
                  <span>Local SQLite state and skill template directory</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>
                  <span>SQLite Database:</span>
                  <code style={{ color: 'var(--text)', wordBreak: 'break-all' }}>{system.dbPath}</code>
                  <span>Skill Root:</span>
                  <code style={{ color: 'var(--text)', wordBreak: 'break-all' }}>{system.skillRoot}</code>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
