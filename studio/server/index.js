import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AGENT_DEFS,
  SKILL_ROOT,
  DEFAULT_SYSTEM_PROMPTS,
  getAgentPromptsMap,
  saveAgentPrompt,
  resetAgentPrompt,
  runIsolatedAgentTest,
} from './agents.js';
import {
  listKeys,
  addKey,
  updateKey,
  resetKeyQuota,
  deleteKey,
  getKeyUsageLogs,
  fetchLiveGeminiModels,
  GEMINI_TTS_VOICES,
  getTtsCallsToday,
  validateGeminiTtsAccess,
  getCircuitBreakers,
  resetCircuitBreaker,
  validateKeysOnStartup,
} from './geminiKeys.js';
import {
  listRuns,
  getRunDetail,
  createRun,
  updateAgentInput,
  runSingleAgent,
  runPipeline,
  pausePipeline,
  deleteRun,
  streamBus,
} from './orchestrator.js';
import { db, DB_PATH } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 4173);

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const DEFAULT_SETTINGS = {
  default_style: 'deep-dive',
  default_language: 'English',
  default_voice_provider: 'gemini',
  default_gemini_tts_model: 'gemini-3.8-flash-tts',
  default_gemini_voice: 'Kore',
  default_tts_style_preset: 'natural',
  default_tts_style_prompt: '',
  gemini_tts_has_billing: false,
  gemini_tts_fallback: 'stop',
  gemini_tts_private_mode: false,
  pronunciation_hints: {},
  default_voice: 'am_michael',
  default_voice_mode: 'ai',
  default_target_seconds: 35,
  default_fps: 30,
  default_music: 'built-in',
  default_handle: '@yourchannel',
  scene_coder_model: 'gemini-3.5-flash-lite',
  visualUpgrade: true,
  eventTemplates: true,
  contentRouting: true,
};

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM studio_settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

const AGENT_BLUEPRINT_META = {
  1: {
    engine: 'Google Gemini API (JSON)',
    tools: ['callGeminiWithRotation'],
    inputsSummary: 'Raw topic, style hint, target seconds, voice mode, voice ID, music, handle',
    outputsSummary: 'Structured brief (style, short_name slug, defaults)',
    features: ['Style auto-classification', 'Default parameter filling', '0-token dummy test'],
  },
  2: {
    engine: 'Google Gemini API (JSON)',
    tools: ['callGeminiWithRotation', 'styles/<style>/STYLE.md'],
    inputsSummary: 'Topic, style, target seconds, voice, handle',
    outputsSummary: 'Title, reliable sources, cut-sized lines + *highlighted captions, shot plan',
    features: ['Fact/source listing', 'Cut-sized narration splitting', 'Yellow *word caption preview'],
  },
  3: {
    engine: 'Local Python & File System',
    tools: ['fs.cpSync (example -> ~/faceless-shorts)', 'scripts/voice.py (Kokoro-82M)', 'scripts/words.py (Whisper small.en)', 'scripts/estimate.py'],
    inputsSummary: 'short_name, style, voice_mode (ai/own/captions), voice ID, script lines',
    outputsSummary: 'project_dir, data/narration.wav, data/lines.json, data/words.json, word_count',
    features: ['Auto-scaffolds project folder', 'Writes script.json', 'Streams narration.wav player'],
  },
  4: {
    engine: 'Google Gemini API (Raw JS) + Node/Chrome',
    tools: ['callGeminiWithRotation (text/plain)', 'tools/capture.mjs check'],
    inputsSummary: 'project_dir, style, script.json, STYLE.md, src/shots.js.bak header',
    outputsSummary: 'src/shots.js code, shots_count, cues_defined, check_status (CHECK OK)',
    features: ['2D vs 3D aware codegen', 'Bare-import sanitizer', 'Headless Chrome boot check'],
  },
  5: {
    engine: 'Local Node + Python (NumPy/SciPy)',
    tools: ['tools/capture.mjs cues', 'tools/mix.py'],
    inputsSummary: 'project_dir, music_bed, data/narration.wav',
    outputsSummary: 'data/cues.json, data/mix.wav, cues_mixed, lufs',
    features: ['Procedural SFX synthesis', 'Music bed ducking', 'Streams mix.wav audio player'],
  },
  6: {
    engine: 'Headless Chrome + Google Gemini API',
    tools: ['tools/capture.mjs sheet review/all.jpg', 'callGeminiWithRotation'],
    inputsSummary: 'project_dir, sheet_path, step_seconds, cols',
    outputsSummary: 'qa_passed, review/all.jpg contact sheet, issues_found, notes',
    features: ['Contact sheet generation', 'In-UI contact sheet image viewer', 'Collision & caption-zone audit'],
  },
  7: {
    engine: 'Headless Chrome + FFmpeg',
    tools: ['tools/capture.mjs video'],
    inputsSummary: 'project_dir, output_file, fps (24/30/60)',
    outputsSummary: 'renders/*.mp4 (1080x1920), file_size_mb, YouTube title & hashtags',
    features: ['30fps deterministic capture', 'FFmpeg MP4 + audio mux', 'In-UI 9:16 video player'],
  },
};

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.get('/api/tts/status', (_req, res) => {
  const settings = getAllSettings();
  const models = settings.gemini_tts_has_billing
    ? ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts']
    : ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'];
  res.json({
    callsToday: getTtsCallsToday(),
    voices: GEMINI_TTS_VOICES,
    models,
  });
});

app.post('/api/tts/validate', async (req, res) => {
  const settings = getAllSettings();
  const model = req.body?.model || settings.default_gemini_tts_model;
  const voiceName = req.body?.voiceName || settings.default_gemini_voice;
  const result = await validateGeminiTtsAccess({ model, voiceName });
  res.json(result);
});
app.get('/api/agent-defs', (_req, res) => {
  const customPrompts = getAgentPromptsMap();
  const agents = AGENT_DEFS.map((a) => ({
    ...a,
    ...(AGENT_BLUEPRINT_META[a.step] || {}),
    defaultSystemPrompt: DEFAULT_SYSTEM_PROMPTS[a.step] || null,
    customSystemPrompt: customPrompts[a.step] || null,
  }));
  res.json({ agents });
});

// --- Isolated Agent Test Mode & Skill Prompts ---
app.put('/api/agents/:step/prompt', (req, res) => {
  try {
    const step = Number(req.params.step);
    const { systemPrompt } = req.body || {};
    if (!systemPrompt || !String(systemPrompt).trim()) {
      return res.status(400).json({ error: 'systemPrompt is required' });
    }
    saveAgentPrompt(step, systemPrompt);
    res.json({ ok: true, step, systemPrompt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/agents/:step/prompt', (req, res) => {
  const step = Number(req.params.step);
  resetAgentPrompt(step);
  res.json({ ok: true, step, defaultSystemPrompt: DEFAULT_SYSTEM_PROMPTS[step] || null });
});

app.get('/api/agents/:step/tests', (req, res) => {
  const step = Number(req.params.step);
  const rows = db
    .prepare('SELECT * FROM agent_tests WHERE step_number = ? ORDER BY id DESC LIMIT 25')
    .all(step)
    .map((r) => ({
      ...r,
      input: r.input_json ? (() => { try { return JSON.parse(r.input_json); } catch { return r.input_json; } })() : null,
      output: r.output_json ? (() => { try { return JSON.parse(r.output_json); } catch { return r.output_json; } })() : null,
    }));
  res.json({ tests: rows });
});

app.post('/api/agents/:step/test', async (req, res) => {
  try {
    const step = Number(req.params.step);
    const { mode = 'dummy', input, systemPromptOverride } = req.body || {};
    const result = await runIsolatedAgentTest({ step, mode, input, systemPromptOverride });
    res.json({ test: result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/agents/:step/tests', (req, res) => {
  const step = Number(req.params.step);
  db.prepare('DELETE FROM agent_tests WHERE step_number = ?').run(step);
  res.json({ ok: true });
});

app.get('/api/settings', (_req, res) => {
  const runsCount = db.prepare('SELECT COUNT(*) AS c FROM pipeline_runs').get().c;
  const keysCount = db.prepare("SELECT COUNT(*) AS c FROM gemini_keys WHERE status = 'active'").get().c;
  res.json({
    settings: getAllSettings(),
    defaults: DEFAULT_SETTINGS,
    system: {
      dbPath: DB_PATH,
      skillRoot: SKILL_ROOT,
      runsCount,
      activeKeysCount: keysCount,
      nodeVersion: process.version,
    },
  });
});

app.put('/api/settings', (req, res) => {
  const incoming = req.body?.settings || req.body || {};
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO studio_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);
  for (const [k, v] of Object.entries(incoming)) {
    if (k in DEFAULT_SETTINGS) {
      upsert.run(k, JSON.stringify(v), now);
    }
  }
  res.json({ settings: getAllSettings() });
});

// --- Gemini Keys & Quota ---
app.get('/api/keys', (_req, res) => {
  res.json({ keys: listKeys(), circuitBreakers: getCircuitBreakers() });
});

app.post('/api/keys/:id/circuit-reset', (req, res) => {
  const { model } = req.body || {};
  resetCircuitBreaker(req.params.id, model || null);
  res.json({ ok: true, circuitBreakers: getCircuitBreakers() });
});

app.post('/api/keys/validate-startup', async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const results = await validateKeysOnStartup({ force });
    res.json({ ok: true, results, keys: listKeys(), circuitBreakers: getCircuitBreakers() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/keys/logs', (req, res) => {
  const limit = Number(req.query.limit || 50);
  res.json({ logs: getKeyUsageLogs(limit) });
});

app.post('/api/keys/models', async (req, res) => {
  try {
    const { apiKey } = req.body || {};
    const models = await fetchLiveGeminiModels(apiKey);
    res.json({ models });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/keys', (req, res) => {
  try {
    const { label, apiKey, model, fallbackModels, maxRetries, dailyLimit, rpmLimit } = req.body || {};
    if (!label || !apiKey) return res.status(400).json({ error: 'label and apiKey are required' });
    const created = addKey({ label, apiKey, model, fallbackModels, maxRetries, dailyLimit, rpmLimit });
    res.status(201).json({ key: created });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/keys/:id', (req, res) => {
  try {
    const updated = updateKey(req.params.id, req.body || {});
    res.json({ key: updated });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/keys/:id/reset', (req, res) => {
  try {
    const updated = resetKeyQuota(req.params.id);
    res.json({ key: updated });
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/keys/:id', (req, res) => {
  deleteKey(req.params.id);
  res.json({ ok: true });
});

// --- Pipeline Runs & History ---
app.get('/api/runs', (_req, res) => {
  res.json({ runs: listRuns() });
});

app.post('/api/runs', (req, res) => {
  try {
    const detail = createRun(req.body || {});
    res.status(201).json(detail);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/runs/:id', (req, res) => {
  const detail = getRunDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: 'Run not found' });
  res.json(detail);
});

app.get('/api/runs/:id/performance', (req, res) => {
  const runId = req.params.id;
  const run = db.prepare('SELECT id, title, status, mode FROM pipeline_runs WHERE id = ?').get(runId);
  if (!run) return res.status(404).json({ error: 'Run not found' });

  const steps = db.prepare(`
    SELECT step_number, agent_name, model_used, duration_ms, tokens_in, tokens_out, api_calls, retries, cache_hit
    FROM agent_runs
    WHERE run_id = ? AND id IN (SELECT MAX(id) FROM agent_runs WHERE run_id = ? GROUP BY step_number)
    ORDER BY step_number ASC
  `).all(runId, runId);

  const logs = db.prepare(`
    SELECT agent_step, purpose, model, status, error_category, duration_ms, wait_ms, tokens_in, tokens_out
    FROM key_usage_logs
    WHERE run_id = ?
    ORDER BY id ASC
  `).all(runId);

  const byModel = {};
  const byStep = {};
  let wastedCalls = 0;
  let totalWaitMs = 0;
  let totalApiMs = 0;

  for (const l of logs) {
    const isWasted = l.status !== 'ok';
    if (isWasted) wastedCalls++;
    totalWaitMs += l.wait_ms || 0;
    totalApiMs += l.duration_ms || 0;

    if (!byModel[l.model]) {
      byModel[l.model] = { model: l.model, calls: 0, okCalls: 0, wastedCalls: 0, totalMs: 0, waitMs: 0, tokensIn: 0, tokensOut: 0 };
    }
    const m = byModel[l.model];
    m.calls++;
    if (isWasted) m.wastedCalls++;
    else m.okCalls++;
    m.totalMs += l.duration_ms || 0;
    m.waitMs += l.wait_ms || 0;
    m.tokensIn += l.tokens_in || 0;
    m.tokensOut += l.tokens_out || 0;

    const sKey = `${l.agent_step || 0}:${l.purpose || 'call'}`;
    if (!byStep[sKey]) {
      byStep[sKey] = { step: l.agent_step || 0, purpose: l.purpose || 'call', model: l.model, calls: 0, wastedCalls: 0, totalMs: 0, waitMs: 0 };
    }
    const s = byStep[sKey];
    s.calls++;
    if (isWasted) s.wastedCalls++;
    s.totalMs += l.duration_ms || 0;
    s.waitMs += l.wait_ms || 0;
  }

  const totalDurationMs = steps.reduce((s, r) => s + (r.duration_ms || 0), 0);
  const totalTokensIn = steps.reduce((s, r) => s + (r.tokens_in || 0), 0);
  const totalTokensOut = steps.reduce((s, r) => s + (r.tokens_out || 0), 0);
  const totalCalls = logs.length;

  res.json({
    runId,
    title: run.title,
    status: run.status,
    totalDurationMs,
    totalApiMs,
    totalWaitMs,
    totalCalls,
    wastedCalls,
    totalTokensIn,
    totalTokensOut,
    byModel: Object.values(byModel).map((m) => ({ ...m, avgMs: m.calls ? Math.round(m.totalMs / m.calls) : 0 })),
    byStep: Object.values(byStep).map((s) => ({ ...s, avgMs: s.calls ? Math.round(s.totalMs / s.calls) : 0 })),
    steps,
  });
});

app.delete('/api/runs/:id', (req, res) => {
  deleteRun(req.params.id);
  res.json({ ok: true });
});

app.get('/api/runs/:id/stream', (req, res) => {
  const runId = req.params.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const onEvent = (evt) => {
    res.write(`data: ${JSON.stringify(evt)}\n\n`);
  };
  streamBus.on(`run:${runId}`, onEvent);

  const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => {
    clearInterval(keepAlive);
    streamBus.off(`run:${runId}`, onEvent);
  });
});

app.post('/api/runs/:id/start', (req, res) => {
  const { fromStep = 1, mode } = req.body || {};
  runPipeline(req.params.id, { startStep: Number(fromStep), modeOverride: mode }).catch((err) => {
    console.error('Pipeline error:', err);
  });
  res.json({ ok: true, startedFrom: Number(fromStep) });
});

app.post('/api/runs/:id/pause', (req, res) => {
  try {
    res.json(pausePipeline(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/runs/:id/resume', (req, res) => {
  const detail = getRunDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: 'Run not found' });

  const { mode } = req.body || {};
  const failedOrPending =
    detail.agents.find((a) => a.status === 'failed') ||
    detail.agents.find((a) => a.status !== 'completed') ||
    detail.agents[0];

  const startStep = failedOrPending ? failedOrPending.step : 1;
  runPipeline(req.params.id, { startStep, modeOverride: mode }).catch((err) => {
    console.error('Resume error:', err);
  });
  res.json({ ok: true, resumedFrom: startStep });
});

app.put('/api/runs/:id/agents/:step/input', (req, res) => {
  try {
    updateAgentInput(req.params.id, Number(req.params.step), req.body.input);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/runs/:id/agents/:step/run', (req, res) => {
  const { mode, input, simulateFailure } = req.body || {};
  runSingleAgent(req.params.id, Number(req.params.step), {
    modeOverride: mode,
    inputOverride: input,
    simulateFailure: Boolean(simulateFailure),
  }).catch((err) => console.error('Single agent error:', err));
  res.json({ ok: true });
});

app.get('/api/runs/:id/agents/:step/history', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM agent_runs WHERE run_id = ? AND step_number = ? ORDER BY attempt DESC')
    .all(req.params.id, Number(req.params.step));
  res.json({ attempts: rows });
});

app.post('/api/keys/:id/models', async (req, res) => {
  try {
    const row = db.prepare('SELECT api_key FROM gemini_keys WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Key not found' });
    const models = await fetchLiveGeminiModels(row.api_key);
    res.json({ models });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/runs/:id/media', (req, res) => {
  const run = db.prepare('SELECT project_dir FROM pipeline_runs WHERE id = ?').get(req.params.id);
  const rel = String(req.query.file || '');
  if (!run?.project_dir || !rel) return res.status(404).json({ error: 'Media not available' });
  const root = path.resolve(run.project_dir);
  const target = path.resolve(root, rel);
  if (!target.startsWith(root) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(target);
});

// Serve built Vite app when present
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Faceless Shorts 7-Agent Studio server listening on http://127.0.0.1:${PORT}`);
  validateKeysOnStartup({ onLog: (msg) => console.log(msg.trim()) }).catch((err) => {
    console.warn('[Startup Validation] Warning:', err.message);
  });
});
