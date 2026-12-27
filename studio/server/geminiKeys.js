import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rpmWindowMap = new Map(); // `${keyId}:${model}` -> number[] timestamps

async function enforceRpmThrottle(keyId, model, rpmLimit, onLog) {
  const limit = Math.max(1, Number(rpmLimit || 15));
  const bucketKey = `${keyId}:${model}`;
  const now = Date.now();
  const windowStart = now - 60000;
  const recent = (rpmWindowMap.get(bucketKey) || []).filter((ts) => ts > windowStart);
  if (recent.length >= limit) {
    const waitMs = Math.max(200, recent[0] + 60000 - now + 100);
    onLog?.(`[Gemini] RPM throttle (${limit}/min) on ${model}; waiting ${waitMs}ms...\n`);
    await sleep(waitMs);
  }
  const updated = (rpmWindowMap.get(bucketKey) || []).filter((ts) => ts > Date.now() - 60000);
  updated.push(Date.now());
  rpmWindowMap.set(bucketKey, updated);
}

export function maskKey(key) {
  if (!key || key.length < 10) return '••••••••';
  return `${key.slice(0, 6)}••••••${key.slice(-4)}`;
}

export function listKeys({ includeRaw = false } = {}) {
  const rows = db.prepare('SELECT * FROM gemini_keys ORDER BY created_at ASC').all();
  return rows.map((r) => ({
    ...r,
    api_key_masked: maskKey(r.api_key),
    api_key: includeRaw ? r.api_key : undefined,
    quota_pct: r.daily_limit > 0 ? Math.min(100, Math.round((r.requests_used / r.daily_limit) * 100)) : 0,
  }));
}

export function addKey({
  label,
  apiKey,
  model = 'gemini-3.5-flash-lite',
  fallbackModels = 'gemini-3.8-flash',
  maxRetries = 2,
  dailyLimit = 1500,
  rpmLimit = 15,
}) {
  const id = `key_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO gemini_keys (id, label, api_key, model, fallback_models, max_retries, daily_limit, rpm_limit, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    id,
    label.trim(),
    apiKey.trim(),
    model.trim(),
    String(fallbackModels || '').trim(),
    Math.max(0, Number(maxRetries) || 0),
    Number(dailyLimit) || 1500,
    Number(rpmLimit) || 15,
    now
  );
  return listKeys().find((k) => k.id === id);
}

export function updateKey(id, patch) {
  const existing = db.prepare('SELECT * FROM gemini_keys WHERE id = ?').get(id);
  if (!existing) throw new Error(`Key ${id} not found`);
  const next = {
    label: patch.label ?? existing.label,
    model: patch.model ?? existing.model,
    fallback_models: patch.fallback_models ?? existing.fallback_models,
    max_retries: patch.max_retries ?? existing.max_retries,
    daily_limit: patch.daily_limit ?? existing.daily_limit,
    rpm_limit: patch.rpm_limit ?? existing.rpm_limit,
    status: patch.status ?? existing.status,
  };
  db.prepare(`
    UPDATE gemini_keys
    SET label = ?, model = ?, fallback_models = ?, max_retries = ?, daily_limit = ?, rpm_limit = ?, status = ?
    WHERE id = ?
  `).run(
    next.label,
    next.model,
    next.fallback_models,
    Math.max(0, Number(next.max_retries)),
    Number(next.daily_limit),
    Number(next.rpm_limit),
    next.status,
    id
  );
  return listKeys().find((k) => k.id === id);
}

export function resetKeyQuota(id) {
  db.prepare(`
    UPDATE gemini_keys
    SET requests_used = 0, tokens_in = 0, tokens_out = 0, errors_count = 0, rate_limit_hits = 0, status = 'active', last_error = NULL
    WHERE id = ?
  `).run(id);
  return listKeys().find((k) => k.id === id);
}

export function deleteKey(id) {
  db.prepare('DELETE FROM gemini_keys WHERE id = ?').run(id);
}

export const DEAD_MODELS = new Set([
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-exp-image-generation',
  'gemini-2.5-flash-image',
  'gemini-2.5-pro-preview-tts',
  'gemini-2.5-pro-tts',
]);

export function filterDeadModels(models = [], { allowProTts = false } = {}) {
  return models.filter((m) => {
    if (!m) return false;
    if (allowProTts && m === 'gemini-2.5-pro-preview-tts') return true;
    return !DEAD_MODELS.has(m);
  });
}

export function classifyGeminiError(httpStatus, msg = '', isTimeout = false) {
  if (isTimeout || /abort|timed out|timeout/i.test(msg)) return 'timeout';
  if (/per day|daily|per_day|retry in \d+h/i.test(msg)) return 'daily_quota';
  if (httpStatus === 404 || (/not found|not supported|limit:\s*0\b/i.test(msg) && httpStatus !== 429)) return 'model_not_found';
  if (httpStatus === 429 || /quota|rate|limit/i.test(msg)) return 'rate_429';
  if (httpStatus >= 500 || /internal error|overloaded|high demand|unavailable/i.test(msg)) return 'server_5xx';
  return 'other';
}

export function isModelDisabled(keyId, model) {
  const row = db
    .prepare('SELECT disabled_until, reason, consecutive_failures FROM model_circuit_breakers WHERE key_id = ? AND model = ?')
    .get(keyId, model);
  if (!row || !row.disabled_until) return { disabled: false };
  if (new Date(row.disabled_until).getTime() > Date.now()) {
    return { disabled: true, disabledUntil: row.disabled_until, reason: row.reason || 'Circuit breaker open' };
  }
  return { disabled: false };
}

function recordModelSuccess(keyId, model) {
  db.prepare(`
    INSERT INTO model_circuit_breakers (key_id, model, consecutive_failures, disabled_until, reason, updated_at)
    VALUES (?, ?, 0, NULL, NULL, ?)
    ON CONFLICT(key_id, model) DO UPDATE SET
      consecutive_failures = 0,
      disabled_until = NULL,
      reason = NULL,
      updated_at = excluded.updated_at
  `).run(keyId, model, new Date().toISOString());
}

function recordModelFailure(keyId, model, errorMsg, category) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  if (category === 'model_not_found') {
    const until = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO model_circuit_breakers (key_id, model, consecutive_failures, disabled_until, reason, updated_at)
      VALUES (?, ?, 3, ?, ?, ?)
      ON CONFLICT(key_id, model) DO UPDATE SET
        consecutive_failures = consecutive_failures + 1,
        disabled_until = excluded.disabled_until,
        reason = excluded.reason,
        updated_at = excluded.updated_at
    `).run(keyId, model, until, `24h disabled (${category}): ${String(errorMsg || '').slice(0, 180)}`, nowIso);
    return;
  }
  const existing = db
    .prepare('SELECT consecutive_failures FROM model_circuit_breakers WHERE key_id = ? AND model = ?')
    .get(keyId, model);
  const nextCount = (existing?.consecutive_failures || 0) + 1;
  const until = nextCount >= 3 ? new Date(now + 60 * 60 * 1000).toISOString() : null;
  const reason = nextCount >= 3 ? `60m disabled after ${nextCount} failures: ${String(errorMsg || '').slice(0, 180)}` : String(errorMsg || '').slice(0, 180);
  db.prepare(`
    INSERT INTO model_circuit_breakers (key_id, model, consecutive_failures, disabled_until, reason, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(key_id, model) DO UPDATE SET
      consecutive_failures = excluded.consecutive_failures,
      disabled_until = COALESCE(excluded.disabled_until, model_circuit_breakers.disabled_until),
      reason = excluded.reason,
      updated_at = excluded.updated_at
  `).run(keyId, model, nextCount, until, reason, nowIso);
}

export function getCircuitBreakers() {
  const nowIso = new Date().toISOString();
  return db.prepare(`
    SELECT c.*, k.label AS key_label
    FROM model_circuit_breakers c
    LEFT JOIN gemini_keys k ON k.id = c.key_id
    WHERE c.disabled_until IS NOT NULL AND c.disabled_until > ?
    ORDER BY c.updated_at DESC
  `).all(nowIso);
}

export function resetCircuitBreaker(keyId, model) {
  if (model) {
    db.prepare('UPDATE model_circuit_breakers SET consecutive_failures = 0, disabled_until = NULL, reason = NULL, updated_at = ? WHERE key_id = ? AND model = ?')
      .run(new Date().toISOString(), keyId, model);
  } else {
    db.prepare('UPDATE model_circuit_breakers SET consecutive_failures = 0, disabled_until = NULL, reason = NULL, updated_at = ? WHERE key_id = ?')
      .run(new Date().toISOString(), keyId);
  }
}

export function getKeyUsageLogs(limit = 50) {
  return db.prepare(`
    SELECT l.*, k.label AS key_label
    FROM key_usage_logs l
    LEFT JOIN gemini_keys k ON k.id = l.key_id
    ORDER BY l.id DESC
    LIMIT ?
  `).all(limit);
}

export async function fetchLiveGeminiModels(apiKey) {
  if (!apiKey || !apiKey.trim()) throw new Error('API key is required to fetch live models');
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`;
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `HTTP ${res.status} fetching models`);
  }
  return (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => ({
      id: m.name.replace(/^models\//, ''),
      displayName: m.displayName || m.name.replace(/^models\//, ''),
      description: m.description || '',
    }));
}

function recordKeyUsage({
  keyId,
  runId,
  agentStep,
  purpose = null,
  model,
  tokensIn,
  tokensOut,
  status,
  errorCategory = null,
  errorMessage,
  durationMs,
  waitMs = 0,
  markExhausted = false,
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO key_usage_logs (key_id, run_id, agent_step, purpose, model, tokens_in, tokens_out, status, error_category, error_message, duration_ms, wait_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    keyId,
    runId || null,
    agentStep || null,
    purpose || null,
    model,
    tokensIn,
    tokensOut,
    status,
    errorCategory || null,
    errorMessage || null,
    durationMs,
    waitMs || 0,
    now
  );

  if (status === 'ok') {
    db.prepare(`
      UPDATE gemini_keys
      SET requests_used = requests_used + 1,
          tokens_in = tokens_in + ?,
          tokens_out = tokens_out + ?,
          last_used_at = ?,
          last_error = NULL
      WHERE id = ?
    `).run(tokensIn, tokensOut, now, keyId);
  } else {
    const isRateLimit = status === 'rate_limited';
    db.prepare(`
      UPDATE gemini_keys
      SET requests_used = requests_used + 1,
          errors_count = errors_count + 1,
          rate_limit_hits = rate_limit_hits + ?,
          status = CASE WHEN ? = 1 THEN 'exhausted' ELSE status END,
          last_used_at = ?,
          last_error = ?
      WHERE id = ?
    `).run(isRateLimit ? 1 : 0, markExhausted ? 1 : 0, now, errorMessage || 'Error', keyId);
  }
}

/**
 * Calls Google Gemini generateContent with:
 * 1) Automatic retries with exponential backoff on transient failures
 * 2) Automatic model switching through fallback_models on any failure
 * 3) Automatic key rotation across active keys when all models on a key fail
 */
export async function callGeminiWithRotation({
  prompt,
  systemInstruction,
  runId,
  agentStep,
  purpose = null,
  preferredKeyId,
  preferredModel,
  onLog,
  responseMimeType = 'application/json',
  imageBase64,
  imageMimeType = 'image/jpeg',
  timeoutMs = 60000,
  thinkingBudget = 0,
  maxOutputTokens = null,
}) {
  const allKeys = db.prepare(`
    SELECT * FROM gemini_keys
    WHERE status = 'active' AND (daily_limit <= 0 OR requests_used < daily_limit)
    ORDER BY requests_used ASC, created_at ASC
  `).all();

  if (preferredKeyId) {
    const idx = allKeys.findIndex((k) => k.id === preferredKeyId);
    if (idx > 0) {
      const [pref] = allKeys.splice(idx, 1);
      allKeys.unshift(pref);
    }
  }

  if (allKeys.length === 0) {
    throw new Error('No active Google Gemini API keys available (add one in Gemini Keys Settings or reset exhausted quota).');
  }

  const errors = [];
  let totalApiCalls = 0;
  let totalRetries = 0;

  const BUILTIN_FALLBACKS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
  ];

  for (const keyRow of allKeys) {
    const primary = (preferredModel && preferredModel.trim()) || keyRow.model || 'gemini-3.5-flash-lite';
    const fallbacks = String(keyRow.fallback_models || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const modelChain = filterDeadModels([...new Set([primary, keyRow.model, ...fallbacks, ...BUILTIN_FALLBACKS].filter(Boolean))]);
    if (modelChain.length === 0) modelChain.push('gemini-3.5-flash-lite', 'gemini-3.8-flash');
    const maxRetries = Math.max(0, Number(keyRow.max_retries ?? 2));

    let keyQuotaExhausted = false;

    for (let mIdx = 0; mIdx < modelChain.length; mIdx++) {
      const model = modelChain[mIdx];
      const cb = isModelDisabled(keyRow.id, model);
      if (cb.disabled) {
        onLog?.(`[Gemini] Skipping circuit-broken model ${model} on "${keyRow.label}": ${cb.reason}\n`);
        errors.push(`${keyRow.label}/${model}: disabled (${cb.reason})`);
        continue;
      }
      if (mIdx > 0) {
        onLog?.(`[Gemini] Auto-switching model on "${keyRow.label}" -> ${model}\n`);
      }

      // Only send thinkingConfig on models known to support it (never on flash-lite)
      let useThinkingConfig = thinkingBudget != null && !/flash-lite/i.test(model);

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        let stepWaitMs = 0;
        if (attempt > 0) {
          totalRetries++;
          const jitter = Math.floor(Math.random() * 350);
          const backoffMs = 500 * Math.pow(2, attempt - 1) + jitter;
          stepWaitMs += backoffMs;
          onLog?.(`[Gemini] Retry #${attempt}/${maxRetries} for ${model} (${keyRow.label}) after ${backoffMs}ms...\n`);
          await sleep(backoffMs);
        }

        const rpmBefore = Date.now();
        await enforceRpmThrottle(keyRow.id, model, keyRow.rpm_limit, onLog);
        stepWaitMs += Math.max(0, Date.now() - rpmBefore - 5);
        totalApiCalls++;

        const start = Date.now();
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(keyRow.api_key)}`;
        const userParts = [{ text: prompt }];
        if (imageBase64) {
          userParts.push({ inlineData: { mimeType: imageMimeType, data: imageBase64 } });
        }
        const generationConfig = {
          responseMimeType,
          ...(maxOutputTokens ? { maxOutputTokens } : {}),
          ...(useThinkingConfig ? { thinkingConfig: { thinkingBudget } } : {}),
        };
        const body = {
          ...(systemInstruction ? { system_instruction: { parts: [{ text: systemInstruction }] } } : {}),
          contents: [{ role: 'user', parts: userParts }],
          generationConfig,
        };

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          clearTimeout(timer);
          const durationMs = Date.now() - start;
          const data = await res.json().catch(() => ({}));

          if (!res.ok) {
            const msg = data?.error?.message || `HTTP ${res.status}`;
            if (res.status === 400 && useThinkingConfig && /thinking|invalid argument/i.test(msg)) {
              useThinkingConfig = false;
              onLog?.(`[Gemini] ${model} rejected thinkingConfig; retrying without it...\n`);
              continue;
            }
            const errCat = classifyGeminiError(res.status, msg, false);
            const isRateLimit = errCat === 'rate_429' || errCat === 'daily_quota';
            const isOverloaded = res.status === 503 || /high demand|overload|unavailable/i.test(msg);
            const isTransient = (errCat === 'rate_429' || errCat === 'server_5xx');
            const isLastModel = mIdx === modelChain.length - 1;
            const isLastRetry = attempt === maxRetries;

            recordKeyUsage({
              keyId: keyRow.id,
              runId,
              agentStep,
              purpose,
              model,
              tokensIn: 0,
              tokensOut: 0,
              status: isRateLimit ? 'rate_limited' : 'error',
              errorCategory: errCat,
              errorMessage: msg,
              durationMs,
              waitMs: stepWaitMs,
              markExhausted: errCat === 'daily_quota' && isLastModel && isLastRetry,
            });
            recordModelFailure(keyRow.id, model, msg, errCat);

            errors.push(`${keyRow.label}/${model} (try ${attempt + 1}): ${msg}`);
            onLog?.(`[Gemini] Error [${errCat}] on ${keyRow.label}/${model}: ${msg}\n`);

            if (isRateLimit) keyQuotaExhausted = true;
            if (errCat === 'daily_quota' || errCat === 'model_not_found') break;
            if (!isTransient || (isOverloaded && !isLastModel && attempt >= 1)) break;
            continue;
          }

          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          const usage = data?.usageMetadata || {};
          const tokensIn = usage.promptTokenCount || 0;
          const tokensOut = usage.candidatesTokenCount || 0;

          recordModelSuccess(keyRow.id, model);
          recordKeyUsage({
            keyId: keyRow.id,
            runId,
            agentStep,
            purpose,
            model,
            tokensIn,
            tokensOut,
            status: 'ok',
            durationMs,
            waitMs: stepWaitMs,
          });

          return {
            text,
            keyId: keyRow.id,
            keyLabel: keyRow.label,
            model,
            tokensIn,
            tokensOut,
            durationMs,
            apiCalls: totalApiCalls,
            retries: totalRetries,
          };
        } catch (err) {
          clearTimeout(timer);
          const isTimeout = err.name === 'AbortError' || /abort|timed out/i.test(err.message);
          const durationMs = Date.now() - start;
          const errCat = classifyGeminiError(0, err.message, isTimeout);
          const errMsg = isTimeout ? `Request timed out after ${Math.round(timeoutMs / 1000)}s` : err.message;
          recordKeyUsage({
            keyId: keyRow.id,
            runId,
            agentStep,
            purpose,
            model,
            tokensIn: 0,
            tokensOut: 0,
            status: 'error',
            errorCategory: errCat,
            errorMessage: errMsg,
            durationMs,
            waitMs: stepWaitMs,
          });
          recordModelFailure(keyRow.id, model, errMsg, errCat);
          errors.push(`${keyRow.label}/${model} (try ${attempt + 1}): ${errMsg}`);
          onLog?.(`[Gemini] ${isTimeout ? 'Timeout' : 'Network error'} on ${keyRow.label}/${model}: ${errMsg}\n`);
          if (isTimeout) break; // switch to fallback model immediately on 60s timeout
        }
      }
    }

    if (keyQuotaExhausted) {
      onLog?.(`[Gemini] Rotating away from key "${keyRow.label}" to next active key...\n`);
    }
  }

  throw new Error(`All Gemini keys/models failed: ${errors.join(' | ')}`);
}

export const GEMINI_TTS_VOICES = [
  'Aoede',
  'Zephyr',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Leda',
  'Orus',
];

export function getTtsCallsToday() {
  const today = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare("SELECT COUNT(*) AS c FROM key_usage_logs WHERE agent_step = 3 AND created_at LIKE ?")
    .get(`${today}%`);
  return row?.c || 0;
}

const ttsRollingTimestamps = []; // shared across all runs: max 2 requests per rolling 60s

async function enforceTtsRpmThrottle(onLog) {
  const now = Date.now();
  while (ttsRollingTimestamps.length > 0 && ttsRollingTimestamps[0] <= now - 60000) {
    ttsRollingTimestamps.shift();
  }
  if (ttsRollingTimestamps.length >= 2) {
    const waitMs = Math.max(500, ttsRollingTimestamps[0] + 60000 - now + 500);
    const waitSec = Math.ceil(waitMs / 1000);
    onLog?.(`[Gemini TTS] Waiting ${waitSec}s for TTS quota (max 2 req/min)...\n`);
    await sleep(waitMs);
    const after = Date.now();
    while (ttsRollingTimestamps.length > 0 && ttsRollingTimestamps[0] <= after - 60000) {
      ttsRollingTimestamps.shift();
    }
  }
  ttsRollingTimestamps.push(Date.now());
}

function parseRetryDelaySeconds(msg, data) {
  const m = String(msg || '').match(/retry in\s+([0-9]+(?:\.[0-9]+)?)s/i);
  if (m) return Math.ceil(Number(m[1]));
  const details = data?.error?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      if (d?.retryDelay) {
        const dm = String(d.retryDelay).match(/([0-9]+(?:\.[0-9]+)?)s/i);
        if (dm) return Math.ceil(Number(dm[1]));
      }
    }
  }
  return null;
}

function sanitizeTtsText(raw) {
  return String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[*_`#~>]/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatStylePrefix(styleInstruction) {
  const s = sanitizeTtsText(styleInstruction).replace(/[:.]+$/, '').trim();
  if (!s) return '';
  if (/^(say|speak|read)\b/i.test(s)) return s;
  return `Say in a ${s} voice`;
}

function appendTtsDebug(debugPath, entry) {
  if (!debugPath) return;
  try {
    fs.mkdirSync(path.dirname(debugPath), { recursive: true });
    let arr = [];
    if (fs.existsSync(debugPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(debugPath, 'utf8'));
        if (Array.isArray(parsed)) arr = parsed;
      } catch {}
    }
    arr.push(entry);
    fs.writeFileSync(debugPath, JSON.stringify(arr.slice(-30), null, 2));
  } catch {}
}

export async function callGeminiTtsWithRotation({
  runId,
  agentStep = 3,
  purpose = 'tts_narration',
  model = 'gemini-3.8-flash-tts',
  voiceName = 'Kore',
  styleInstruction = '',
  hasBilling = false,
  debugPath = null,
  timeoutMs = 60000,
  text,
  onLog,
}) {
  const allKeys = db
    .prepare("SELECT * FROM gemini_keys WHERE status = 'active' ORDER BY requests_used ASC, id ASC")
    .all();

  if (allKeys.length === 0) {
    throw new Error('No active Google Gemini API keys available for Gemini TTS.');
  }

  const plainText = sanitizeTtsText(text);
  const cleanStylePrefix = formatStylePrefix(styleInstruction);
  const finalPromptText = cleanStylePrefix ? `${cleanStylePrefix}: ${plainText}` : plainText;

  const errors = [];
  let totalApiCalls = 0;
  let totalRetries = 0;
  let sawInternalErrorCount = 0;
  const rawChain = hasBilling
    ? [...new Set([model, 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'].filter(Boolean))]
    : [...new Set([model, 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'].filter(Boolean))];
  const modelChain = filterDeadModels(rawChain, { allowProTts: hasBilling });
  if (modelChain.length === 0) modelChain.push('gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts');

  for (let kIdx = 0; kIdx < allKeys.length; kIdx++) {
    const keyRow = allKeys[kIdx];
    for (let mIdx = 0; mIdx < modelChain.length; mIdx++) {
      const m = modelChain[mIdx];
      const cb = isModelDisabled(keyRow.id, m);
      if (cb.disabled) {
        onLog?.(`[Gemini TTS] Skipping circuit-broken model ${m} on "${keyRow.label}": ${cb.reason}\n`);
        continue;
      }
      const maxRetries = 2; // max 3 tries total per model per run (0, 1, 2)

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        let stepWaitMs = 0;
        const rpmBefore = Date.now();
        await enforceTtsRpmThrottle(onLog);
        stepWaitMs += Math.max(0, Date.now() - rpmBefore - 5);
        totalApiCalls++;
        const start = Date.now();
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(keyRow.api_key)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const payload = {
            contents: [{ role: 'user', parts: [{ text: finalPromptText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voiceName || 'Aoede' },
                },
              },
            },
          };
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          clearTimeout(timer);
          const durationMs = Date.now() - start;
          const data = await res.json().catch(() => ({}));

          if (!res.ok) {
            const msg = data?.error?.message || `HTTP ${res.status}`;
            const apiSec = parseRetryDelaySeconds(msg, data);
            const errCat = (apiSec && apiSec > 180) ? 'daily_quota' : classifyGeminiError(res.status, msg, false);
            const isRateLimit = errCat === 'rate_429' || errCat === 'daily_quota';
            const isInternal500 = errCat === 'server_5xx';
            if (isInternal500) sawInternalErrorCount++;

            appendTtsDebug(debugPath, {
              timestamp: new Date().toISOString(),
              keyLabel: keyRow.label,
              model: m,
              voice: voiceName || 'Aoede',
              attempt: attempt + 1,
              httpStatus: res.status,
              errorCategory: errCat,
              error: msg,
              textChars: finalPromptText.length,
              textWords: finalPromptText.split(/\s+/).filter(Boolean).length,
              narrationChars: plainText.length,
              narrationWords: plainText.split(/\s+/).filter(Boolean).length,
              styleInstructionIncluded: Boolean(cleanStylePrefix),
              stylePrefix: cleanStylePrefix || null,
              textPreview: finalPromptText.slice(0, 300),
            });

            recordKeyUsage({
              keyId: keyRow.id,
              runId,
              agentStep,
              purpose,
              model: m,
              tokensIn: 0,
              tokensOut: 0,
              status: isRateLimit ? 'rate_limited' : 'error',
              errorCategory: errCat,
              errorMessage: msg,
              durationMs,
              waitMs: stepWaitMs,
              markExhausted: false,
            });
            recordModelFailure(keyRow.id, m, msg, errCat);
            errors.push(`${keyRow.label}/${m} (try ${attempt + 1}): ${msg}`);
            onLog?.(`[Gemini TTS] Error [${errCat}] on ${keyRow.label}/${m}: ${msg}\n`);

            if (errCat === 'daily_quota' || errCat === 'model_not_found') {
              // Zero retries on daily quota or missing/limit-0 model
              break;
            }

            if (attempt < maxRetries) {
              if (errCat === 'rate_429') {
                const waitSec = (apiSec || 42) + 2;
                totalRetries++;
                onLog?.(`[Gemini TTS] Waiting ${waitSec}s for TTS quota...\n`);
                await sleep(waitSec * 1000);
                continue;
              }
              if (isInternal500 || res.status >= 500) {
                const waitSec = [20, 40, 60][attempt] || 60;
                totalRetries++;
                onLog?.(`[Gemini TTS] Internal error (${res.status}); waiting ${waitSec}s before retry #${attempt + 2}...\n`);
                await sleep(waitSec * 1000);
                continue;
              }
            } else if ((isInternal500 || res.status >= 500) && (kIdx < allKeys.length - 1 || mIdx < modelChain.length - 1)) {
              const waitSec = 60;
              onLog?.(`[Gemini TTS] Internal error (${res.status}) on final try; waiting ${waitSec}s before next key/model...\n`);
              await sleep(waitSec * 1000);
            }
            break;
          }

          const parts = data?.candidates?.[0]?.content?.parts || [];
          const audioPart = parts.find((p) => p.inlineData?.data);
          if (!audioPart) {
            appendTtsDebug(debugPath, {
              timestamp: new Date().toISOString(),
              keyLabel: keyRow.label,
              model: m,
              voice: voiceName || 'Aoede',
              attempt: attempt + 1,
              httpStatus: res.status,
              error: 'No audio bytes returned',
              textChars: finalPromptText.length,
              textWords: finalPromptText.split(/\s+/).filter(Boolean).length,
              narrationChars: plainText.length,
              narrationWords: plainText.split(/\s+/).filter(Boolean).length,
              styleInstructionIncluded: Boolean(cleanStylePrefix),
              stylePrefix: cleanStylePrefix || null,
              textPreview: finalPromptText.slice(0, 300),
            });
            errors.push(`${keyRow.label}/${m}: No audio bytes returned`);
            break;
          }

          const usage = data?.usageMetadata || {};
          const tokensIn = usage.promptTokenCount || 0;
          const tokensOut = usage.candidatesTokenCount || 0;
          recordModelSuccess(keyRow.id, m);
          recordKeyUsage({
            keyId: keyRow.id,
            runId,
            agentStep,
            purpose,
            model: m,
            tokensIn,
            tokensOut,
            status: 'ok',
            durationMs,
            waitMs: stepWaitMs,
          });

          return {
            base64Pcm: audioPart.inlineData.data,
            mimeType: audioPart.inlineData.mimeType || 'audio/L16;rate=24000',
            keyId: keyRow.id,
            keyLabel: keyRow.label,
            model: m,
            voiceName,
            tokensIn,
            tokensOut,
            durationMs,
            apiCalls: totalApiCalls,
            retries: totalRetries,
          };
        } catch (err) {
          clearTimeout(timer);
          const isTimeout = err.name === 'AbortError' || /abort|timed out/i.test(err.message);
          const errCat = classifyGeminiError(0, err.message, isTimeout);
          const errMsg = isTimeout ? `TTS timed out after ${Math.round(timeoutMs / 1000)}s` : err.message;
          recordKeyUsage({
            keyId: keyRow.id,
            runId,
            agentStep,
            purpose,
            model: m,
            tokensIn: 0,
            tokensOut: 0,
            status: 'error',
            errorCategory: errCat,
            errorMessage: errMsg,
            durationMs: Date.now() - start,
            waitMs: stepWaitMs,
          });
          recordModelFailure(keyRow.id, m, errMsg, errCat);
          errors.push(`${keyRow.label}/${m} (try ${attempt + 1}): ${errMsg}`);
          if (attempt < maxRetries && !isTimeout) {
            totalRetries++;
            onLog?.(`[Gemini TTS] Network error (${errMsg}); waiting 20s before retry...\n`);
            await sleep(20000);
          }
        }
      }
    }
  }

  const outErr = new Error(`All Gemini TTS keys/models failed: ${errors.slice(0, 4).join(' | ')}`);
  outErr.sawInternalError = sawInternalErrorCount >= 2;
  throw outErr;
}

export async function validateKeysOnStartup({ force = false, onLog } = {}) {
  const allKeys = db.prepare("SELECT * FROM gemini_keys WHERE status = 'active'").all();
  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const results = [];

  for (const keyRow of allKeys) {
    if (!force && keyRow.last_validated_at && now - new Date(keyRow.last_validated_at).getTime() < oneDayMs) {
      results.push({ keyId: keyRow.id, label: keyRow.label, skipped: true, reason: 'Validated within 24h' });
      continue;
    }

    let liveIds = null;
    try {
      const live = await fetchLiveGeminiModels(keyRow.api_key);
      liveIds = new Set(live.map((m) => m.id));
    } catch (err) {
      onLog?.(`[Startup Validation] ListModels failed for "${keyRow.label}": ${err.message}\n`);
      results.push({ keyId: keyRow.id, label: keyRow.label, ok: false, error: err.message });
      continue;
    }

    const configured = filterDeadModels([
      keyRow.model,
      ...String(keyRow.fallback_models || '').split(',').map((s) => s.trim()).filter(Boolean),
    ]);
    const validModels = [];
    const removedModels = [];

    for (const m of configured) {
      if (liveIds && !liveIds.has(m)) {
        removedModels.push({ model: m, reason: 'Not in ListModels' });
        recordModelFailure(keyRow.id, m, 'Not in ListModels during startup validation', 'model_not_found');
        continue;
      }
      // Tiny 1-token test call
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(keyRow.api_key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'ok' }] }],
            generationConfig: { maxOutputTokens: 1 },
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          const msg = data?.error?.message || `HTTP ${res.status}`;
          const cat = classifyGeminiError(res.status, msg, false);
          if (cat === 'model_not_found') {
            removedModels.push({ model: m, reason: msg.slice(0, 120) });
            recordModelFailure(keyRow.id, m, msg, 'model_not_found');
            continue;
          }
        } else {
          recordModelSuccess(keyRow.id, m);
        }
        validModels.push(m);
      } catch (err) {
        clearTimeout(timer);
        validModels.push(m); // keep on transient network error
      }
    }

    const nextPrimary = validModels[0] || 'gemini-3.5-flash-lite';
    const nextFallbacks = validModels.slice(1).join(',');
    db.prepare('UPDATE gemini_keys SET model = ?, fallback_models = ?, last_validated_at = ? WHERE id = ?')
      .run(nextPrimary, nextFallbacks || 'gemini-3.8-flash', new Date().toISOString(), keyRow.id);

    onLog?.(`[Startup Validation] "${keyRow.label}": kept=[${validModels.join(', ')}], removed=[${removedModels.map((r) => r.model).join(', ')}]\n`);
    results.push({ keyId: keyRow.id, label: keyRow.label, ok: true, validModels, removedModels });
  }
  return results;
}

export async function validateGeminiTtsAccess({ model = 'gemini-2.5-flash-preview-tts', voiceName = 'Aoede' } = {}) {
  try {
    const res = await callGeminiTtsWithRotation({
      runId: 'tts_preflight',
      agentStep: 3,
      model,
      voiceName,
      text: 'Hello.',
    });
    return { ok: true, status: 'ok', message: `OK (${res.keyLabel} / ${res.model})`, model: res.model };
  } catch (err) {
    const msg = String(err.message || '');
    const status = /quota|limit:\s*0|429/i.test(msg)
      ? 'quota_0'
      : /not found|404|unsupported/i.test(msg)
        ? 'model_not_found'
        : 'error';
    return { ok: false, status, message: msg.slice(0, 220), model };
  }
}
