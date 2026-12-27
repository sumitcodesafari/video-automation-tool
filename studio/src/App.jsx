import React, { useState, useEffect, useRef } from 'react';
import {
  Play, Pause, RotateCcw, Key, Plus, FlaskConical, AlertTriangle,
  Cpu, Terminal, History, ChevronRight, Zap, Settings, Trash2, MoreVertical, Loader2,
  PanelLeftClose, PanelLeftOpen
} from 'lucide-react';
import GeminiKeysDashboard from './components/GeminiKeysDashboard.jsx';
import SettingsDashboard from './components/SettingsDashboard.jsx';
import AgentIO from './components/AgentIO.jsx';

const STYLES = ['auto', 'deep-dive', 'night-file', 'inside-out', 'stick-story', 'paper-atlas', 'tall-tale'];
const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese', 'Korean', 'Arabic'];
const GEMINI_VOICES = ['Aoede', 'Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus'];
const KOKORO_VOICES = ['am_michael', 'af_heart', 'af_bella', 'am_adam', 'bf_emma', 'bm_george'];
const TTS_STYLES = ['storyteller', 'documentary', 'energetic_explainer', 'kids_friendly', 'suspense'];

export default function App() {
  const [runs, setRuns] = useState([]);
  const [activeRunId, setActiveRunId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [selectedStep, setSelectedStep] = useState(1);
  const [tab, setTab] = useState('io'); // 'io' | 'logs' | 'attempts'
  const [inputDraft, setInputDraft] = useState('');
  const [inputError, setInputError] = useState('');
  const [mode, setMode] = useState('dummy');
  const [keysCount, setKeysCount] = useState(0);
  const [activeView, setActiveView] = useState('studio'); // 'studio' | 'settings' | 'keys'
  const [newTopic, setNewTopic] = useState('What happens if you crack your knuckles?');
  const [newStyle, setNewStyle] = useState('deep-dive');
  const [newLanguage, setNewLanguage] = useState('English');
  const [newTargetSeconds, setNewTargetSeconds] = useState(35);
  const [newVoiceProvider, setNewVoiceProvider] = useState('gemini');
  const [newRenderQuality, setNewRenderQuality] = useState('final'); // 'final' (Gemini TTS) | 'draft' (Kokoro TTS)
  const [runPerf, setRunPerf] = useState(null);
  const [newTtsModel, setNewTtsModel] = useState('gemini-3.8-flash-tts');
  const [newTtsStyle, setNewTtsStyle] = useState('natural');
  const [newVoice, setNewVoice] = useState('Kore');
  const [newPastedScript, setNewPastedScript] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [queueComposeMode, setQueueComposeMode] = useState(false);
  const [hoveredStep, setHoveredStep] = useState(null);
  const [hoverPos, setHoverPos] = useState({ left: 0, top: 0 });
  const [rightLogMode, setRightLogMode] = useState('live'); // 'live' | 'events'
  const [attempts, setAttempts] = useState([]);
  const eventSrcRef = useRef(null);
  const topicInputRef = useRef(null);
  const liveLogEndRef = useRef(null);
  const lastSyncedRunIdRef = useRef(null);

  async function refreshKeysCount() {
    const res = await fetch('/api/keys').then((r) => r.json());
    setKeysCount((res.keys || []).filter((k) => k.status === 'active').length);
  }

  async function refreshRuns(selectId) {
    const res = await fetch('/api/runs').then((r) => r.json());
    const list = res.runs || [];
    setRuns(list);
    if (selectId) {
      setActiveRunId(selectId);
    } else if (!activeRunId && list.length > 0) {
      setActiveRunId(list[0].id);
    } else if (list.length === 0) {
      // Auto-create an initial demo run so the full 7-agent workspace is immediately ready
      const created = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'What happens if you hold your breath?',
          topic: 'What happens if you hold your breath for 5 minutes?',
          style: 'deep-dive',
          mode: 'dummy',
        }),
      }).then((r) => r.json());
      setRuns([created.run]);
      setActiveRunId(created.run.id);
      setDetail(created);
    }
  }

  async function loadDetail(runId) {
    if (!runId) return;
    const [res, perf] = await Promise.all([
      fetch(`/api/runs/${runId}`).then((r) => r.json()),
      fetch(`/api/runs/${runId}/performance`).then((r) => r.json()).catch(() => null),
    ]);
    setDetail(res);
    if (perf && !perf.error) setRunPerf(perf);
    if (res?.run?.mode) setMode(res.run.mode);
    if (res?.run && !queueComposeMode && lastSyncedRunIdRef.current !== res.run.id) {
      lastSyncedRunIdRef.current = res.run.id;
      const inp = res.agents?.[0]?.input || {};
      const t = inp.topic || res.run.topic || res.run.title;
      if (t) setNewTopic(t);
      if (inp.style || res.run.style) setNewStyle(inp.style || res.run.style);
      if (inp.language) setNewLanguage(inp.language);
      if (inp.target_seconds) setNewTargetSeconds(Number(inp.target_seconds));
      if (inp.voice_provider) {
        setNewVoiceProvider(inp.voice_provider);
        setNewRenderQuality(inp.voice_provider === 'kokoro' ? 'draft' : 'final');
      }
      if (inp.voice) setNewVoice(inp.voice);
      if (inp.gemini_tts_model) setNewTtsModel(inp.gemini_tts_model);
      if (inp.tts_style_preset) setNewTtsStyle(inp.tts_style_preset);
      setNewPastedScript(inp.pasted_script || '');
    }
  }

  async function loadAttempts(runId, step) {
    if (!runId) return;
    const res = await fetch(`/api/runs/${runId}/agents/${step}/history`).then((r) => r.json());
    setAttempts(res.attempts || []);
  }

  useEffect(() => {
    refreshRuns();
    refreshKeysCount();
    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        const s = data?.settings;
        if (!s) return;
        if (s.default_style) setNewStyle(s.default_style);
        if (s.default_language) setNewLanguage(s.default_language);
        if (s.default_target_seconds) setNewTargetSeconds(Number(s.default_target_seconds));
        const prov = s.default_voice_provider || 'gemini';
        setNewVoiceProvider(prov);
        if (s.default_gemini_tts_model) setNewTtsModel(s.default_gemini_tts_model);
        if (s.default_tts_style_preset) setNewTtsStyle(s.default_tts_style_preset);
        setNewVoice(prov === 'gemini' ? (s.default_gemini_voice || 'Aoede') : (s.default_voice || 'am_michael'));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeRunId) return;
    loadDetail(activeRunId);

    if (eventSrcRef.current) eventSrcRef.current.close();
    const es = new EventSource(`/api/runs/${activeRunId}/stream`);
    es.onmessage = () => {
      loadDetail(activeRunId);
      refreshRuns(activeRunId);
    };
    eventSrcRef.current = es;
    return () => es.close();
  }, [activeRunId]);

  const activeAgent = detail?.agents?.find((a) => a.step === selectedStep);

  useEffect(() => {
    if (activeAgent) {
      setInputDraft(JSON.stringify(activeAgent.input ?? activeAgent.dummyInput, null, 2));
      setInputError('');
      if (tab === 'attempts' && activeRunId) {
        loadAttempts(activeRunId, selectedStep);
      }
    }
  }, [selectedStep, activeAgent?.input_json, activeRunId, tab]);

  async function handleCreateRun(e, startImmediately = true) {
    e?.preventDefault();
    if (!newTopic.trim() || creatingRun) return;
    setCreatingRun(true);
    try {
      const isQueued = run?.status === 'running' || queueComposeMode;
      const created = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTopic.trim(),
          topic: newTopic.trim(),
          style: newStyle,
          language: newLanguage,
          target_seconds: newTargetSeconds,
          voice_provider: newVoiceProvider,
          render_quality: newRenderQuality,
          tts_model: newTtsModel,
          tts_style_preset: newTtsStyle,
          voice: newVoice,
          pasted_script: newPastedScript.trim(),
          mode,
          queued: isQueued,
        }),
      }).then((r) => r.json());

      if (isQueued) {
        // Keep watching the currently running flow and do NOT auto-start the queued run
        await refreshRuns(activeRunId);
        setQueueComposeMode(false);
        setNewTopic('');
      } else {
        await refreshRuns(created.run.id);
        setDetail(created);
        setSelectedStep(1);
        if (startImmediately && created?.run?.id) {
          await fetch(`/api/runs/${created.run.id}/start`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fromStep: 1, mode }),
          });
        }
      }
    } finally {
      setCreatingRun(false);
    }
  }

  function handleStepHover(e, step) {
    const rect = e.currentTarget.getBoundingClientRect();
    const cardWidth = 300;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - cardWidth - 12));
    setHoverPos({ left, top: rect.bottom + 8 });
    setHoveredStep(step);
  }

  function parseDraft() {
    try {
      const parsed = JSON.parse(inputDraft);
      setInputError('');
      return parsed;
    } catch (err) {
      setInputError(`Invalid JSON: ${err.message}`);
      return null;
    }
  }

  async function handleSaveInput() {
    const parsed = parseDraft();
    if (!parsed || !activeRunId) return;
    await fetch(`/api/runs/${activeRunId}/agents/${selectedStep}/input`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: parsed }),
    });
    await loadDetail(activeRunId);
  }

  function handleLoadDummyInput() {
    if (!activeAgent) return;
    setInputDraft(JSON.stringify(activeAgent.dummyInput, null, 2));
    setInputError('');
  }

  async function handleRunSingle({ forceDummy = false, simulateFailure = false } = {}) {
    const parsed = parseDraft();
    if (!parsed || !activeRunId) return;
    await fetch(`/api/runs/${activeRunId}/agents/${selectedStep}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: forceDummy ? 'dummy' : mode,
        input: parsed,
        simulateFailure,
      }),
    });
  }

  async function handleStartAll() {
    if (!activeRunId) return;
    await fetch(`/api/runs/${activeRunId}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromStep: 1, mode }),
    });
  }

  async function handleResume() {
    if (!activeRunId) return;
    await fetch(`/api/runs/${activeRunId}/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
  }

  async function handlePause() {
    if (!activeRunId) return;
    await fetch(`/api/runs/${activeRunId}/pause`, { method: 'POST' });
    await loadDetail(activeRunId);
  }

  async function handleDeleteRun(e, runId) {
    e.stopPropagation();
    await fetch(`/api/runs/${runId}`, { method: 'DELETE' });
    const res = await fetch('/api/runs').then((r) => r.json());
    const list = res.runs || [];
    setRuns(list);
    if (runId === activeRunId) {
      setActiveRunId(list[0]?.id || null);
      if (list[0]?.id) await loadDetail(list[0].id);
      else setDetail(null);
    }
  }

  const run = detail?.run;
  const agents = detail?.agents || [];
  const isRunningFlow = run?.status === 'running';
  const formDisabled = isRunningFlow && !queueComposeMode;
  const hasFailedOrPaused = agents.some((a) => a.status === 'failed') || run?.status === 'failed' || run?.status === 'paused';

  useEffect(() => {
    if (!isRunningFlow) {
      setQueueComposeMode(false);
    }
  }, [isRunningFlow]);

  useEffect(() => {
    if (rightLogMode === 'live') {
      liveLogEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [detail?.events?.length, rightLogMode]);

  return (
    <div className="studio-shell">
      {/* TOP BAR */}
      <header className="topbar">
        <div className="brand">
          <span className="brand-badge">7-AGENT STUDIO</span>
          <span>Faceless Shorts Orchestrator</span>
          {run && (
            <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 12 }}>
              · {run.title} ({run.style})
            </span>
          )}
        </div>

        <div className="topbar-controls">
          <div className="mode-switch" role="group" aria-label="Execution Mode">
            <button
              type="button"
              className={`mode-btn tip ${mode === 'dummy' ? 'active-dummy' : ''}`}
              onClick={() => setMode('dummy')}
              data-tip="Dummy Mode (0 Tokens · Real-Time Sim)"
              aria-label="Dummy Mode (0 Tokens · Real-Time Sim)"
            >
              <FlaskConical size={15} />
            </button>
            <button
              type="button"
              className={`mode-btn tip ${mode === 'live' ? 'active-live' : ''}`}
              onClick={() => setMode('live')}
              data-tip="Live Mode (Gemini Keys + Local CLI)"
              aria-label="Live Mode (Gemini Keys + Local CLI)"
            >
              <Zap size={15} />
            </button>
          </div>

          <button
            className="btn icon-btn tip"
            onClick={() => {
              setActiveView('studio');
              setLeftCollapsed(false);
              setNewTopic('');
              if (isRunningFlow) setQueueComposeMode(true);
              setTimeout(() => topicInputRef.current?.focus(), 0);
            }}
            data-tip={isRunningFlow ? 'Queue Next Video' : 'New Video'}
            aria-label={isRunningFlow ? 'Queue Next Video' : 'New Video'}
          >
            <Plus size={15} />
          </button>

          {run?.status === 'running' ? (
            <button
              className="btn icon-btn btn-warn tip"
              onClick={handlePause}
              data-tip="Pause Pipeline (stops after current step)"
              aria-label="Pause Pipeline (stops after current step)"
            >
              <Pause size={15} />
            </button>
          ) : (
            <button
              className="btn icon-btn btn-primary tip"
              onClick={handleStartAll}
              disabled={!activeRunId}
              data-tip="Run All (1→7)"
              aria-label="Run All (1→7)"
            >
              <Play size={15} />
            </button>
          )}

          <button
            className={`btn icon-btn tip ${hasFailedOrPaused ? 'btn-warn' : ''}`}
            onClick={handleResume}
            disabled={!activeRunId || run?.status === 'running'}
            data-tip="Resume From Failed / Paused Step"
            aria-label="Resume From Failed / Paused Step"
          >
            <RotateCcw size={15} />
          </button>

          <button
            className={`btn icon-btn tip ${activeView === 'keys' ? 'btn-primary' : ''}`}
            onClick={() => setActiveView((v) => (v === 'keys' ? 'studio' : 'keys'))}
            data-tip={`Gemini Keys Dashboard (${keysCount} active)`}
            aria-label={`Gemini Keys Dashboard (${keysCount} active)`}
          >
            <Key size={15} />
            {keysCount > 0 && <span className="icon-badge">{keysCount}</span>}
          </button>

          <button
            className={`btn icon-btn tip ${activeView === 'settings' ? 'btn-primary' : ''}`}
            onClick={() => setActiveView((v) => (v === 'settings' ? 'studio' : 'settings'))}
            data-tip={activeView === 'settings' ? 'Back to Studio' : 'Settings Dashboard'}
            aria-label={activeView === 'settings' ? 'Back to Studio' : 'Settings Dashboard'}
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {activeView === 'keys' ? (
        <GeminiKeysDashboard
          onBack={() => setActiveView('studio')}
          onKeysChanged={refreshKeysCount}
        />
      ) : activeView === 'settings' ? (
        <SettingsDashboard
          onBack={() => setActiveView('studio')}
          onOpenKeys={() => setActiveView('keys')}
          onSettingsSaved={(s) => {
            if (s?.default_style) setNewStyle(s.default_style);
            if (s?.default_language) setNewLanguage(s.default_language);
            if (s?.default_target_seconds) setNewTargetSeconds(Number(s.default_target_seconds));
            const prov = s?.default_voice_provider || 'gemini';
            setNewVoiceProvider(prov);
            if (s?.default_gemini_tts_model) setNewTtsModel(s.default_gemini_tts_model);
            if (s?.default_tts_style_preset) setNewTtsStyle(s.default_tts_style_preset);
            setNewVoice(prov === 'gemini' ? (s?.default_gemini_voice || 'Aoede') : (s?.default_voice || 'am_michael'));
          }}
        />
      ) : (
      /* FULL-SPACE 3-COLUMN WORKSPACE */
      <div className={`main-grid ${leftCollapsed ? 'left-collapsed' : ''}`}>
        {/* LEFT RAIL: NEW VIDEO START INPUT FORM */}
        <aside className={`rail-left ${leftCollapsed ? 'collapsed' : ''}`}>
          {leftCollapsed ? (
            <div className="rail-collapsed-strip">
              <button
                type="button"
                className="btn icon-btn tip tip-left"
                onClick={() => setLeftCollapsed(false)}
                data-tip="Expand Video Form"
                aria-label="Expand Video Form"
              >
                <PanelLeftOpen size={16} />
              </button>
              <span className="rail-collapsed-label">New Video</span>
            </div>
          ) : (
            <>
              <div className="section-header">
                <span>{queueComposeMode ? 'Queue Next Video' : 'Start New Video'}</span>
                <button
                  type="button"
                  className="btn-del-mini"
                  onClick={() => setLeftCollapsed(true)}
                  title="Collapse Left Panel"
                  aria-label="Collapse Left Panel"
                >
                  <PanelLeftClose size={15} />
                </button>
              </div>
              <form className="scroll-area video-start-form" onSubmit={(e) => handleCreateRun(e, true)}>
                {formDisabled && (
                  <div className="form-locked-banner">
                    Flow is running. Form is locked — click <strong>+</strong> to add a video to the queue.
                  </div>
                )}
                {queueComposeMode && (
                  <div className="form-queue-banner">
                    <span>Queue Mode: will be saved as <strong>QUEUED</strong> (won&apos;t auto-start).</span>
                    <button type="button" className="btn-del-mini" onClick={() => setQueueComposeMode(false)} title="Cancel Queue">✕</button>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="video-topic">Topic / Prompt</label>
                  <textarea
                    id="video-topic"
                    ref={topicInputRef}
                    className="input"
                    rows={4}
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    placeholder="e.g. What happens if you don't sleep for 5 days?"
                    disabled={formDisabled}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="video-style">Style Type</label>
                  <select
                    id="video-style"
                    className="input"
                    value={newStyle}
                    onChange={(e) => setNewStyle(e.target.value)}
                    disabled={formDisabled}
                  >
                    {STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s === 'auto' ? 'auto (AI picks best style)' : s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="video-language">Language</label>
                  <select
                    id="video-language"
                    className="input"
                    value={newLanguage}
                    onChange={(e) => setNewLanguage(e.target.value)}
                    disabled={formDisabled}
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>{lang}</option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="video-duration">Target Length ({newTargetSeconds}s)</label>
                  <input
                    id="video-duration"
                    type="range"
                    min="15"
                    max="60"
                    step="5"
                    value={newTargetSeconds}
                    onChange={(e) => setNewTargetSeconds(Number(e.target.value))}
                    disabled={formDisabled}
                  />
                </div>

                <div className="field">
                  <label htmlFor="video-render-quality">Run Quality (TTS Budget)</label>
                  <select
                    id="video-render-quality"
                    className="input"
                    value={newRenderQuality}
                    onChange={(e) => setNewRenderQuality(e.target.value)}
                    disabled={formDisabled}
                  >
                    <option value="final">Final Render (Gemini TTS)</option>
                    <option value="draft">Draft Run (Kokoro — 0 TTS quota)</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="video-voice-provider">Voice Provider</label>
                  <select
                    id="video-voice-provider"
                    className="input"
                    value={newVoiceProvider}
                    onChange={(e) => {
                      const prov = e.target.value;
                      setNewVoiceProvider(prov);
                      setNewVoice(prov === 'gemini' ? 'Kore' : 'am_michael');
                    }}
                    disabled={formDisabled}
                  >
                    <option value="gemini">Gemini TTS (Default)</option>
                    <option value="kokoro">Kokoro (Local)</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="video-voice">Voice ({newVoiceProvider === 'gemini' ? 'Gemini' : 'Kokoro'})</label>
                  <select
                    id="video-voice"
                    className="input"
                    value={newVoice}
                    onChange={(e) => setNewVoice(e.target.value)}
                    disabled={formDisabled}
                  >
                    {(newVoiceProvider === 'gemini' ? GEMINI_VOICES : KOKORO_VOICES).map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </div>

                {newVoiceProvider === 'gemini' && (
                  <div className="field">
                    <label htmlFor="video-tts-style">TTS Narration Style</label>
                    <select
                      id="video-tts-style"
                      className="input"
                      value={newTtsStyle}
                      onChange={(e) => setNewTtsStyle(e.target.value)}
                      disabled={formDisabled}
                    >
                      {TTS_STYLES.map((ts) => (
                        <option key={ts} value={ts}>{ts.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="video-pasted-script">Custom Script (Optional)</label>
                  <textarea
                    id="video-pasted-script"
                    className="input"
                    rows={3}
                    value={newPastedScript}
                    onChange={(e) => setNewPastedScript(e.target.value)}
                    placeholder="Paste your own narration script to split directly into beats..."
                    disabled={formDisabled}
                  />
                </div>

                <div className="video-start-actions">
                  {queueComposeMode ? (
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ width: '100%', justifyContent: 'center' }}
                      disabled={creatingRun || !newTopic.trim()}
                    >
                      <Plus size={14} />
                      {creatingRun ? 'Queuing...' : 'Add to Queue'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ width: '100%', justifyContent: 'center' }}
                        disabled={formDisabled || creatingRun || !newTopic.trim()}
                      >
                        <Play size={14} />
                        {creatingRun ? 'Starting...' : 'Create & Start Video'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ width: '100%', justifyContent: 'center' }}
                        disabled={formDisabled || creatingRun || !newTopic.trim()}
                        onClick={(e) => handleCreateRun(e, false)}
                      >
                        <Plus size={14} />
                        Create Draft Only
                      </button>
                    </>
                  )}
                </div>
              </form>
            </>
          )}
        </aside>

        {/* CENTER WORKSPACE: FLOW DIAGRAM + AGENT INSPECTOR */}
        <main className="center-workspace">
          {/* Interactive 7-Node Flow Strip */}
          <div className="flow-strip">
            {agents.map((a, idx) => (
              <React.Fragment key={a.step}>
                <div
                  className={`flow-node flow-node--${a.status || 'idle'} ${selectedStep === a.step ? 'selected' : ''}`}
                  onClick={() => setSelectedStep(a.step)}
                  onMouseEnter={(e) => handleStepHover(e, a.step)}
                  onMouseLeave={() => setHoveredStep(null)}
                >
                  <span className={`status-pill status-${a.status || 'idle'}`} style={{ padding: '1px 6px', fontSize: 10 }}>
                    {a.step}
                  </span>
                  <span>{a.shortName}</span>
                  {a.status === 'running' && <Loader2 size={13} className="spin-icon" />}
                </div>
                {idx < agents.length - 1 && <ChevronRight size={14} className="flow-arrow" />}
              </React.Fragment>
            ))}

            <span
              className={`flow-mode-badge ${mode === 'live' ? 'live' : 'dummy'}`}
              title={mode === 'live' ? 'Live Mode (Gemini + Local CLI)' : 'Dummy Mode (0 Tokens Simulation)'}
            >
              {mode === 'live' ? <Zap size={12} /> : <FlaskConical size={12} />}
              <span>{mode === 'live' ? 'LIVE' : 'DUMMY'}</span>
            </span>
          </div>

          {runPerf && runPerf.totalCalls > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '6px 12px', borderRadius: 8, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(148,163,184,0.16)', fontSize: 11.5 }}>
              <strong>Run Performance:</strong>
              <span>Calls: <strong>{runPerf.totalCalls}</strong></span>
              <span style={{ color: runPerf.wastedCalls > 0 ? '#f87171' : '#34d399' }}>
                Wasted: <strong>{runPerf.wastedCalls}</strong>
              </span>
              <span>Wait Time: <strong>{(runPerf.totalWaitMs / 1000).toFixed(1)}s</strong></span>
              <span>API Time: <strong>{(runPerf.totalApiMs / 1000).toFixed(1)}s</strong></span>
              {(runPerf.byModel || []).map((m) => (
                <span key={m.model} className="choice-pill" style={{ padding: '1px 8px', fontSize: 11 }}>
                  {m.model}: {m.calls}x ({(m.avgMs / 1000).toFixed(1)}s avg)
                </span>
              ))}
            </div>
          )}

          {(() => {
            const hoveredAgent = hoveredStep ? agents.find((a) => a.step === hoveredStep) : null;
            if (!hoveredAgent) return null;
            return (
              <div
                className="step-hover-card"
                style={{ left: hoverPos.left, top: hoverPos.top }}
              >
                <div className="agent-card-top">
                  <div className="agent-title">
                    <span className="step-num">{hoveredAgent.step}</span>
                    <span>{hoveredAgent.name}</span>
                  </div>
                  <span className={`status-pill status-${hoveredAgent.status || 'idle'}`}>
                    {hoveredAgent.status || 'idle'}
                  </span>
                </div>
                <div className="agent-meta">
                  <span>{hoveredAgent.usesAI ? (hoveredAgent.model_used || 'AI (Gemini)') : 'Local CLI'} · Try #{hoveredAgent.attempt || 1}</span>
                  <span>{hoveredAgent.duration_ms ? `${hoveredAgent.duration_ms}ms` : '—'}</span>
                </div>
                {(hoveredAgent.usesAI || hoveredAgent.tokens_in > 0 || hoveredAgent.tokens_out > 0 || hoveredAgent.api_calls > 0 || hoveredAgent.cache_hit) && (
                  <div className="agent-meta">
                    <span>Tokens: {hoveredAgent.tokens_in || 0} in / {hoveredAgent.tokens_out || 0} out</span>
                    <span>
                      {hoveredAgent.cache_hit
                        ? 'Cache Hit'
                        : `Calls: ${hoveredAgent.api_calls || 0}${hoveredAgent.retries ? ` (${hoveredAgent.retries} retries)` : ''}`}
                    </span>
                  </div>
                )}
                {hoveredAgent.description && (
                  <div className="step-hover-desc">{hoveredAgent.description}</div>
                )}
                {hoveredAgent.error_text && (
                  <div className="step-hover-err">{hoveredAgent.error_text}</div>
                )}
              </div>
            );
          })()}

          {activeAgent && (
            <div className="inspector">
              <div className="inspector-header inspector-header-inline">
                <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Step {activeAgent.step}: {activeAgent.name}
                  </span>
                  <span className={`status-pill status-${activeAgent.status || 'idle'}`}>
                    {activeAgent.status || 'idle'}
                  </span>
                  {activeAgent.model_used && (
                    <span className="choice-pill" style={{ fontSize: 11, padding: '2px 8px' }}>
                      {activeAgent.model_used}
                    </span>
                  )}
                </div>

                <div className="inspector-right-controls">
                  <div className="tabs tabs-inline">
                    <button className={`tab ${tab === 'io' ? 'active' : ''}`} onClick={() => setTab('io')}>
                      <Cpu size={13} style={{ marginRight: 5, verticalAlign: -2 }} /> Input &amp; Output
                    </button>
                    <button className={`tab ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
                      <Terminal size={13} style={{ marginRight: 5, verticalAlign: -2 }} /> Real-Time Stream / Logs
                    </button>
                    <button className={`tab ${tab === 'attempts' ? 'active' : ''}`} onClick={() => setTab('attempts')}>
                      <History size={13} style={{ marginRight: 5, verticalAlign: -2 }} /> Attempt History ({activeAgent.attempts || 1})
                    </button>
                  </div>

                  <div className="action-menu-wrap">
                    <button
                      type="button"
                      className="btn icon-btn"
                      aria-label="Agent Actions"
                    >
                      <MoreVertical size={15} />
                    </button>
                    <div className="action-menu-dropdown">
                      <button type="button" className="action-menu-item" onClick={handleLoadDummyInput}>
                        <FlaskConical size={14} />
                        <span>Load Dummy Input</span>
                      </button>
                      <button type="button" className="action-menu-item success" onClick={() => handleRunSingle({ forceDummy: true })}>
                        <Zap size={14} />
                        <span>Test Dummy (0 Tokens)</span>
                      </button>
                      <button type="button" className="action-menu-item primary" onClick={() => handleRunSingle({ forceDummy: false })}>
                        <Play size={14} />
                        <span>Run ({mode})</span>
                      </button>
                      <button type="button" className="action-menu-item danger" onClick={() => handleRunSingle({ forceDummy: true, simulateFailure: true })}>
                        <AlertTriangle size={14} />
                        <span>Simulate Fail</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {activeAgent.step === 3 && activeAgent.status === 'running' && (() => {
                const matches = String(activeAgent.logs_text || '').match(/Waiting \d+s for TTS quota[^\n]*/gi);
                if (!matches || matches.length === 0) return null;
                return (
                  <div className="test-isolation-banner" style={{ marginBottom: 10 }}>
                    <span>{matches[matches.length - 1]}</span>
                  </div>
                );
              })()}

              {activeAgent.error_text && (
                <div className="error-banner">
                  <div>
                    <strong>Agent {activeAgent.step} Failed:</strong> {activeAgent.error_text}
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>
                      Other agents remain isolated and intact. Fix the input/key above, then resume from Step {activeAgent.step}.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
                    {activeAgent.step === 3 && (
                      <button
                        className="btn btn-secondary"
                        onClick={async () => {
                          await fetch(`/api/runs/${activeRunId}/agents/3/input`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              ...(activeAgent.input || {}),
                              voice_provider: 'kokoro',
                              voice: 'am_michael',
                            }),
                          });
                          await loadDetail(activeRunId);
                          await handleResume();
                        }}
                      >
                        Use Kokoro for this video
                      </button>
                    )}
                    <button className="btn btn-warn" onClick={handleResume}>
                      <RotateCcw size={13} /> Resume From Step {activeAgent.step}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'io' && (
                <AgentIO
                  step={activeAgent.step}
                  runId={activeRunId}
                  inputDraft={inputDraft}
                  setInputDraft={setInputDraft}
                  inputError={inputError}
                  onSaveInput={handleSaveInput}
                  output={activeAgent.output}
                  status={activeAgent.status}
                  mode={mode}
                  cacheKey={activeAgent.finished_at || activeAgent.attempt}
                />
              )}

              {tab === 'logs' && (
                <div className="io-box" style={{ flex: 1 }}>
                  <div className="io-box-head">
                    <span>Real-Time Execution Stream (Step {activeAgent.step})</span>
                    <span style={{ color: 'var(--muted)', fontSize: 11 }}>Mode: {activeAgent.mode}</span>
                  </div>
                  <pre className="log-view">
                    {activeAgent.logs_text || '// Logs will stream here in real time when this agent runs.'}
                  </pre>
                </div>
              )}

              {tab === 'attempts' && (
                <div className="io-box" style={{ flex: 1 }}>
                  <div className="io-box-head">
                    <span>Preserved Attempt History (Step {activeAgent.step})</span>
                    <span style={{ color: 'var(--muted)', fontSize: 11 }}>Never overwritten on fixes</span>
                  </div>
                  <div className="scroll-area">
                    {attempts.map((att) => (
                      <div key={att.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, marginBottom: 8, background: 'var(--panel-2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <strong>Attempt #{att.attempt} ({att.mode})</strong>
                          <span className={`status-pill status-${att.status}`}>{att.status}</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          Duration: {att.duration_ms}ms · Tokens: {att.tokens_in}/{att.tokens_out} · Started: {att.started_at || '—'}
                        </div>
                        {att.error_text && <div style={{ color: '#fca5a5', fontSize: 11, marginTop: 4 }}>{att.error_text}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* RIGHT RAIL: PERSISTENT RUN HISTORY & AUDIT TRAIL */}
        <aside className="rail-right">
          <div className="section-header">
            <span>Persistent Run History</span>
            <span>{runs.length} Runs</span>
          </div>
          <div className="scroll-area" style={{ flex: '0 0 52%', borderBottom: '1px solid var(--border)', padding: 8 }}>
            {runs.map((r) => (
              <div
                key={r.id}
                className={`history-item compact ${r.id === activeRunId ? 'active' : ''}`}
                onClick={() => setActiveRunId(r.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                    {r.title}
                  </strong>
                  <span className={`status-pill status-${r.status}`} style={{ fontSize: 10, padding: '1px 6px' }}>{r.status}</span>
                  <button
                    type="button"
                    className="btn-del-mini"
                    onClick={(e) => handleDeleteRun(e, r.id)}
                    title="Delete Run"
                    aria-label="Delete Run"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3, fontSize: 10.5, color: 'var(--muted)' }}>
                  <span>{r.style} · {r.mode}</span>
                  <span>{r.completed_steps}/7 steps</span>
                </div>
              </div>
            ))}
          </div>

          <div className="section-header" style={{ padding: '8px 12px' }}>
            <span>{rightLogMode === 'live' ? 'Real-Time Log' : 'Audit Event Log'}</span>
            <div className="seg-mini">
              <button
                type="button"
                className={rightLogMode === 'live' ? 'active' : ''}
                onClick={() => setRightLogMode('live')}
              >
                Live Log
              </button>
              <button
                type="button"
                className={rightLogMode === 'events' ? 'active' : ''}
                onClick={() => setRightLogMode('events')}
              >
                Events
              </button>
            </div>
          </div>
          {rightLogMode === 'live' ? (
            <div className="scroll-area live-log-stream">
              {(() => {
                const chronological = [...(detail?.events || [])].reverse();
                if (chronological.length === 0) {
                  return <div style={{ color: 'var(--muted)', fontSize: 11 }}>// Waiting for pipeline logs...</div>;
                }
                return chronological.map((ev) => {
                  let payload = {};
                  try {
                    payload = ev.payload_json ? JSON.parse(ev.payload_json) : {};
                  } catch {}
                  let text = '';
                  let tone = '';
                  if (ev.event_type === 'agent_log') {
                    text = String(payload.chunk || '').trim();
                  } else if (ev.event_type === 'agent_started') {
                    text = `Started (${payload.mode || 'dummy'}, Try #${payload.attempt || 1})`;
                    tone = 'info';
                  } else if (ev.event_type === 'agent_completed') {
                    const cacheTag = payload.cacheHit ? ' · CACHE HIT' : '';
                    const callTag = payload.apiCalls ? ` · ${payload.apiCalls} call(s)` : '';
                    text = `Completed in ${payload.durationMs || 0}ms (${payload.tokensIn || 0}/${payload.tokensOut || 0} tok${callTag}${cacheTag})`;
                    tone = 'ok';
                  } else if (ev.event_type === 'agent_failed') {
                    text = `Failed: ${payload.error || 'Unknown error'}`;
                    tone = 'err';
                  } else if (ev.event_type === 'pipeline_started') {
                    text = `Pipeline started from Step ${payload.startStep || 1} (${payload.mode || 'dummy'})`;
                    tone = 'info';
                  } else if (ev.event_type === 'pipeline_paused') {
                    text = `Pipeline paused before Step ${payload.pausedBeforeStep || ''}`;
                    tone = 'warn';
                  } else if (ev.event_type === 'pipeline_completed') {
                    const calls = payload.totalCalls ?? 0;
                    const hits = payload.totalCacheHits ?? 0;
                    const retries = payload.totalRetries ?? 0;
                    text = `Pipeline completed (7/7) · Calls: ${calls}, Cache Hits: ${hits}, Retries: ${retries}`;
                    tone = 'ok';
                  } else {
                    text = ev.event_type;
                  }
                  if (!text) return null;
                  return (
                    <div key={ev.id} className={`live-log-line ${tone}`}>
                      {ev.step_number ? <span className="live-log-step">S{ev.step_number}</span> : null}
                      <span className="live-log-text">{text}</span>
                    </div>
                  );
                });
              })()}
              <div ref={liveLogEndRef} />
            </div>
          ) : (
            <div className="scroll-area">
              {(detail?.events || []).map((ev) => {
                let preview = '';
                try {
                  const p = ev.payload_json ? JSON.parse(ev.payload_json) : {};
                  preview = p.chunk ? String(p.chunk).trim() : (p.error || '');
                } catch {}
                return (
                  <div key={ev.id} style={{ fontSize: 11, padding: '5px 0', borderBottom: '1px solid #1b2230' }}>
                    <span style={{ color: 'var(--cyan)', fontWeight: 600 }}>{ev.event_type}</span>
                    {ev.step_number ? <span style={{ color: 'var(--muted)' }}> · Step {ev.step_number}</span> : null}
                    {preview && (
                      <div style={{ color: 'var(--text)', fontSize: 10.5, marginTop: 2, wordBreak: 'break-word' }}>
                        {preview}
                      </div>
                    )}
                    <div style={{ color: 'var(--muted)', fontSize: 10 }}>{ev.created_at}</div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}
