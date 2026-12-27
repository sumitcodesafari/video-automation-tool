import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { db } from './db.js';
import { AGENT_DEFS, executeAgentStep } from './agents.js';

export const streamBus = new EventEmitter();
streamBus.setMaxListeners(100);

const pauseRequestedRuns = new Set();

export function pausePipeline(runId) {
  pauseRequestedRuns.add(runId);
  emitRunEvent(runId, null, 'pipeline_pause_requested', { runId });
  return { ok: true, runId };
}

function emitRunEvent(runId, stepNumber, eventType, payload) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO run_events (run_id, step_number, event_type, payload_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(runId, stepNumber ?? null, eventType, JSON.stringify(payload ?? {}), now);

  streamBus.emit(`run:${runId}`, {
    runId,
    stepNumber,
    eventType,
    payload,
    timestamp: now,
  });
}

export function listRuns() {
  return db.prepare(`
    SELECT r.*,
      (SELECT COUNT(DISTINCT step_number) FROM agent_runs a WHERE a.run_id = r.id AND a.status = 'completed') AS completed_steps,
      (SELECT COUNT(DISTINCT step_number) FROM agent_runs a WHERE a.run_id = r.id AND a.status = 'failed') AS failed_steps
    FROM pipeline_runs r
    ORDER BY r.updated_at DESC
  `).all();
}

export function deleteRun(runId) {
  const row = db.prepare('SELECT project_dir FROM pipeline_runs WHERE id = ?').get(runId);
  if (row?.project_dir) {
    try {
      const projectsRoot = path.resolve(os.homedir(), 'faceless-shorts');
      const targetDir = path.resolve(row.project_dir);
      if (targetDir !== projectsRoot && targetDir.startsWith(projectsRoot + path.sep) && fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
    } catch {}
  }
  db.prepare('DELETE FROM pipeline_runs WHERE id = ?').run(runId);
}

export function getRunDetail(runId) {
  const run = db.prepare('SELECT * FROM pipeline_runs WHERE id = ?').get(runId);
  if (!run) return null;

  // Latest attempt per step (plus full attempt history)
  const allAttempts = db.prepare(`
    SELECT * FROM agent_runs WHERE run_id = ? ORDER BY step_number ASC, attempt ASC
  `).all(runId);

  const latestByStep = new Map();
  for (const row of allAttempts) {
    latestByStep.set(row.step_number, row);
  }

  const agents = AGENT_DEFS.map((def) => {
    const row = latestByStep.get(def.step);
    return {
      ...def,
      ...(row || {}),
      input: row?.input_json ? safeJsonParse(row.input_json) : def.dummyInput,
      output: row?.output_json ? safeJsonParse(row.output_json) : null,
      attempts: allAttempts.filter((a) => a.step_number === def.step).length,
    };
  });

  const events = db.prepare(`
    SELECT * FROM run_events WHERE run_id = ? ORDER BY id DESC LIMIT 100
  `).all(runId);

  return { run, agents, events };
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
}

export function createRun({
  title,
  topic,
  style = 'deep-dive',
  language = 'English',
  target_seconds = 35,
  voice_provider = 'gemini',
  tts_model = 'gemini-2.5-flash-preview-tts',
  tts_style_preset = 'storyteller',
  tts_style_prompt = '',
  voice = 'Aoede',
  pasted_script = '',
  render_quality = 'final',
  mode = 'dummy',
  projectDir = '',
  queued = false,
}) {
  const id = `run_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  const cleanTitle = (title || topic || 'Untitled Short').slice(0, 80);
  const resolvedStyle = style === 'auto' ? 'deep-dive' : style;
  const initialStatus = queued ? 'queued' : 'idle';

  db.prepare(`
    INSERT INTO pipeline_runs (id, title, topic, style, mode, status, current_step, project_dir, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(id, cleanTitle, topic || cleanTitle, resolvedStyle, mode, initialStatus, projectDir || null, now, now);

  const insertAgent = db.prepare(`
    INSERT INTO agent_runs (run_id, step_number, agent_key, agent_name, mode, status, attempt, input_json, logs_text)
    VALUES (?, ?, ?, ?, ?, 'idle', 1, ?, '')
  `);

  for (const def of AGENT_DEFS) {
    const initialInput =
      def.step === 1
        ? {
            ...def.dummyInput,
            topic: topic || def.dummyInput.topic,
            style_hint: style || 'auto',
            language: language || 'English',
            target_seconds: Number(target_seconds) || 35,
            voice_provider: voice_provider || 'gemini',
            tts_model: tts_model || 'gemini-2.5-flash-preview-tts',
            tts_style_preset: tts_style_preset || 'storyteller',
            tts_style_prompt: tts_style_prompt || '',
            voice: voice || (voice_provider === 'kokoro' ? 'am_michael' : 'Aoede'),
            ...(pasted_script && String(pasted_script).trim() ? { pasted_script: String(pasted_script).trim() } : {}),
          }
        : def.step === 3
          ? {
              ...def.dummyInput,
              render_quality: render_quality || 'final',
              voice_provider: render_quality === 'draft' ? 'kokoro' : (voice_provider || 'gemini'),
              tts_model: tts_model || 'gemini-2.5-flash-preview-tts',
              tts_style_preset: tts_style_preset || 'storyteller',
              tts_style_prompt: tts_style_prompt || '',
              voice: voice || (voice_provider === 'kokoro' ? 'am_michael' : 'Aoede'),
              target_seconds: Number(target_seconds) || 35,
            }
        : def.step === 2
          ? {
              ...def.dummyInput,
              language: language || 'English',
              style: resolvedStyle,
              ...(pasted_script && String(pasted_script).trim() ? { pasted_script: String(pasted_script).trim() } : {}),
            }
          : def.dummyInput;
    insertAgent.run(id, def.step, def.key, def.name, mode, JSON.stringify(initialInput, null, 2));
  }

  emitRunEvent(id, null, 'run_created', { title: cleanTitle, style: resolvedStyle, language, mode });
  return getRunDetail(id);
}

export function updateAgentInput(runId, stepNumber, inputObj) {
  const latest = db.prepare(`
    SELECT id FROM agent_runs WHERE run_id = ? AND step_number = ? ORDER BY attempt DESC LIMIT 1
  `).get(runId, stepNumber);
  if (!latest) throw new Error(`Agent step ${stepNumber} not found for run ${runId}`);

  db.prepare('UPDATE agent_runs SET input_json = ? WHERE id = ?').run(
    JSON.stringify(inputObj, null, 2),
    latest.id
  );
  emitRunEvent(runId, stepNumber, 'input_updated', { stepNumber });
}

export async function runSingleAgent(runId, stepNumber, { modeOverride, inputOverride, simulateFailure = false } = {}) {
  const run = db.prepare('SELECT * FROM pipeline_runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`Run ${runId} not found`);

  const def = AGENT_DEFS.find((d) => d.step === stepNumber);
  if (!def) throw new Error(`Invalid step ${stepNumber}`);

  const prevLatest = db.prepare(`
    SELECT * FROM agent_runs WHERE run_id = ? AND step_number = ? ORDER BY attempt DESC LIMIT 1
  `).get(runId, stepNumber);

  const mode = modeOverride || run.mode || 'dummy';
  const inputObj = inputOverride ?? (prevLatest?.input_json ? safeJsonParse(prevLatest.input_json) : def.dummyInput);

  // If previous attempt was already run (completed or failed), create a new attempt row so history is never lost!
  let agentRowId;
  let attempt = prevLatest ? prevLatest.attempt : 1;
  const now = new Date().toISOString();

  if (prevLatest && prevLatest.status === 'idle') {
    agentRowId = prevLatest.id;
    db.prepare(`
      UPDATE agent_runs
      SET mode = ?, status = 'running', input_json = ?, logs_text = '', error_text = NULL, started_at = ?, finished_at = NULL
      WHERE id = ?
    `).run(mode, JSON.stringify(inputObj, null, 2), now, agentRowId);
  } else {
    attempt = (prevLatest?.attempt || 0) + 1;
    const res = db.prepare(`
      INSERT INTO agent_runs (run_id, step_number, agent_key, agent_name, mode, status, attempt, input_json, logs_text, started_at)
      VALUES (?, ?, ?, ?, ?, 'running', ?, ?, '', ?)
    `).run(runId, stepNumber, def.key, def.name, mode, attempt, JSON.stringify(inputObj, null, 2), now);
    agentRowId = res.lastInsertRowid;
  }

  db.prepare(`UPDATE pipeline_runs SET current_step = ?, updated_at = ? WHERE id = ?`).run(stepNumber, now, runId);
  emitRunEvent(runId, stepNumber, 'agent_started', { stepNumber, attempt, mode });

  const startedMs = Date.now();
  let logsAcc = '';
  const onLog = (chunk) => {
    const ts = new Date().toTimeString().slice(0, 8);
    const stamped = String(chunk)
      .split('\n')
      .map((line) => (line.trim() ? `[${ts}] ${line}` : line))
      .join('\n');
    logsAcc += stamped;
    db.prepare('UPDATE agent_runs SET logs_text = ? WHERE id = ?').run(logsAcc, agentRowId);
    emitRunEvent(runId, stepNumber, 'agent_log', { stepNumber, chunk: stamped });
  };

  try {
    if (simulateFailure) {
      onLog(`[${def.shortName}] Simulating fault to test isolation & resume...\n`);
      throw new Error(`Simulated failure in Step ${stepNumber} (${def.name}) — other agents remain isolated and intact.`);
    }

    const result = await executeAgentStep({ step: stepNumber, mode, input: inputObj, run, onLog });
    const durationMs = Date.now() - startedMs;
    const finishedAt = new Date().toISOString();

    db.prepare(`
      UPDATE agent_runs
      SET status = 'completed',
          output_json = ?,
          key_id = ?,
          model_used = ?,
          tokens_in = ?,
          tokens_out = ?,
          api_calls = ?,
          retries = ?,
          cache_hit = ?,
          duration_ms = ?,
          finished_at = ?
      WHERE id = ?
    `).run(
      JSON.stringify(result.output, null, 2),
      result.keyId || null,
      result.model || null,
      result.tokensIn || 0,
      result.tokensOut || 0,
      result.apiCalls || 0,
      result.retries || 0,
      result.cacheHit ? 1 : 0,
      durationMs,
      finishedAt,
      agentRowId
    );

    // Persist project_dir if produced by Step 3 (Voice & Timing)
    if (result.output?.project_dir && !String(result.output.project_dir).startsWith('~')) {
      db.prepare('UPDATE pipeline_runs SET project_dir = ?, updated_at = ? WHERE id = ?').run(
        result.output.project_dir,
        finishedAt,
        runId
      );
    }

    // Propagate outputs downstream so re-runs (Try #2, #3...) always get fresh inputs from upstream steps
    const patchStepInput = (targetStep, fields) => {
      const target = db.prepare(
        `SELECT * FROM agent_runs WHERE run_id = ? AND step_number = ? ORDER BY attempt DESC LIMIT 1`
      ).get(runId, targetStep);
      if (!target) return;
      const cur = safeJsonParse(target.input_json || '{}');
      db.prepare('UPDATE agent_runs SET input_json = ? WHERE id = ?').run(
        JSON.stringify({ ...cur, ...fields }, null, 2),
        target.id
      );
    };

    if (stepNumber === 1 && result.output) {
      patchStepInput(2, {
        topic: result.output.topic,
        style: result.output.style,
        language: result.output.language || inputObj.language || 'English',
        target_seconds: result.output.target_seconds,
        voice: result.output.voice,
        handle: result.output.handle,
        ...(result.output.pasted_script || inputObj.pasted_script
          ? { pasted_script: result.output.pasted_script || inputObj.pasted_script }
          : {}),
      });
      patchStepInput(3, {
        short_name: result.output.short_name,
        style: result.output.style,
        voice_mode: result.output.voice_mode,
        voice_provider: inputObj.voice_provider || result.output.voice_provider,
        tts_model: inputObj.tts_model || result.output.tts_model,
        tts_style_preset: inputObj.tts_style_preset || result.output.tts_style_preset,
        tts_style_prompt: inputObj.tts_style_prompt ?? result.output.tts_style_prompt,
        voice: inputObj.voice || result.output.voice,
        target_seconds: result.output.target_seconds,
        music: result.output.music,
      });
      patchStepInput(4, { style: result.output.style });
      if (result.output.short_name) {
        patchStepInput(7, { output_file: `renders/${result.output.short_name}.mp4` });
      }
    }

    if (stepNumber === 2 && result.output) {
      patchStepInput(3, {
        title: result.output.title,
        style: result.output.style,
        sources: result.output.sources,
        music_mood: result.output.music_mood,
        lines: result.output.lines,
        lines_count: Array.isArray(result.output.lines) ? result.output.lines.length : 5,
      });
      patchStepInput(4, {
        style: result.output.style,
        shots_plan: result.output.shots_plan || [],
        shots_planned: Array.isArray(result.output.shots_plan) ? result.output.shots_plan.length : 5,
        beats: result.output.beats || [],
        character_sheet: result.output.character_sheet || {},
        content_type: result.output.content_type || 'story',
        era: result.output.era || 'ancient',
      });
      patchStepInput(6, {
        beats: result.output.beats || [],
        character_sheet: result.output.character_sheet || {},
        era: result.output.era || 'ancient',
      });
    }

    if (stepNumber === 3 && result.output) {
      const dirSlug = result.output.project_dir ? path.basename(result.output.project_dir) : null;
      for (const targetStep of [4, 5, 6, 7]) {
        patchStepInput(targetStep, {
          project_dir: result.output.project_dir,
          style: run.style || result.output.style,
          ...(targetStep === 4 ? { words_count: result.output.word_count || 0 } : {}),
          ...(targetStep === 7 && dirSlug ? { output_file: `renders/${dirSlug}.mp4` } : {}),
        });
      }
    }

    if (stepNumber === 4 && result.output) {
      patchStepInput(5, { cues_count: result.output.cues_defined || 5 });
    }

    emitRunEvent(runId, stepNumber, 'agent_completed', {
      stepNumber,
      attempt,
      durationMs,
      tokensIn: result.tokensIn || 0,
      tokensOut: result.tokensOut || 0,
      apiCalls: result.apiCalls || 0,
      retries: result.retries || 0,
      cacheHit: Boolean(result.cacheHit),
    });

    return { ok: true, output: result.output };
  } catch (err) {
    const durationMs = Date.now() - startedMs;
    const finishedAt = new Date().toISOString();
    onLog(`[ERROR] ${err.message}\n`);

    db.prepare(`
      UPDATE agent_runs
      SET status = 'failed',
          error_text = ?,
          duration_ms = ?,
          finished_at = ?
      WHERE id = ?
    `).run(err.message, durationMs, finishedAt, agentRowId);

    emitRunEvent(runId, stepNumber, 'agent_failed', {
      stepNumber,
      attempt,
      error: err.message,
    });

    return { ok: false, error: err.message };
  }
}

export async function runPipeline(runId, { startStep = 1, modeOverride } = {}) {
  const run = db.prepare('SELECT * FROM pipeline_runs WHERE id = ?').get(runId);
  if (!run) throw new Error(`Run ${runId} not found`);

  pauseRequestedRuns.delete(runId);
  const mode = modeOverride || run.mode || 'dummy';
  db.prepare(`UPDATE pipeline_runs SET status = 'running', mode = ?, updated_at = ? WHERE id = ?`).run(
    mode,
    new Date().toISOString(),
    runId
  );
  emitRunEvent(runId, startStep, 'pipeline_started', { startStep, mode });

  for (let step = startStep; step <= 7; step++) {
    if (pauseRequestedRuns.has(runId)) {
      pauseRequestedRuns.delete(runId);
      db.prepare(`UPDATE pipeline_runs SET status = 'paused', current_step = ?, updated_at = ? WHERE id = ?`).run(
        step,
        new Date().toISOString(),
        runId
      );
      emitRunEvent(runId, step, 'pipeline_paused', { pausedBeforeStep: step });
      return getRunDetail(runId);
    }

    const res = await runSingleAgent(runId, step, { modeOverride: mode });
    if (!res.ok) {
      pauseRequestedRuns.delete(runId);
      db.prepare(`UPDATE pipeline_runs SET status = 'failed', current_step = ?, updated_at = ? WHERE id = ?`).run(
        step,
        new Date().toISOString(),
        runId
      );
      emitRunEvent(runId, step, 'pipeline_paused_on_error', { failedStep: step, error: res.error });
      return getRunDetail(runId);
    }

    if (pauseRequestedRuns.has(runId)) {
      pauseRequestedRuns.delete(runId);
      const nextStep = Math.min(7, step + 1);
      db.prepare(`UPDATE pipeline_runs SET status = 'paused', current_step = ?, updated_at = ? WHERE id = ?`).run(
        nextStep,
        new Date().toISOString(),
        runId
      );
      emitRunEvent(runId, nextStep, 'pipeline_paused', { pausedBeforeStep: nextStep });
      return getRunDetail(runId);
    }
  }

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(api_calls), 0) AS totalCalls,
      COALESCE(SUM(retries), 0) AS totalRetries,
      COALESCE(SUM(cache_hit), 0) AS totalCacheHits,
      COALESCE(SUM(tokens_in), 0) AS totalTokensIn,
      COALESCE(SUM(tokens_out), 0) AS totalTokensOut,
      COALESCE(SUM(duration_ms), 0) AS totalDurationMs
    FROM agent_runs
    WHERE run_id = ? AND id IN (
      SELECT MAX(id) FROM agent_runs WHERE run_id = ? GROUP BY step_number
    )
  `).get(runId, runId);

  const callPerf = db.prepare(`
    SELECT
      SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS wastedCalls,
      COALESCE(SUM(wait_ms), 0) AS totalWaitMs
    FROM key_usage_logs
    WHERE run_id = ?
  `).get(runId);
  if (summary && callPerf) {
    summary.wastedCalls = callPerf.wastedCalls || 0;
    summary.totalWaitMs = callPerf.totalWaitMs || 0;
  }

  db.prepare(`UPDATE pipeline_runs SET status = 'completed', current_step = 7, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    runId
  );
  emitRunEvent(runId, 7, 'pipeline_completed', summary || {});
  return getRunDetail(runId);
}
