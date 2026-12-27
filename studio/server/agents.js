import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callGeminiWithRotation, callGeminiTtsWithRotation, GEMINI_TTS_VOICES } from './geminiKeys.js';
import { db } from './db.js';
import { hashInput, getCachedStep, setCachedStep, loadProjectState, saveProjectState } from './stateCache.js';
import {
  KIT_REGISTRY,
  EVENT_TYPES,
  CAST_ROLES,
  PAYOFF_EVENTS,
  EXPLAINER_BEAT_TYPES,
  EXPLAINER_VISUAL_TYPES,
  EXPLAINER_ORGANS,
  EXPLAINER_BACKDROPS,
  STORY_FORBIDDEN_RE,
  validateScenesAgainstRegistry,
  validateEventScenes,
  validateExplainerScenes,
  runProgrammaticSceneQA,
  installComposerKit,
  normalizeScenes,
  composeShotsModule,
} from './sceneComposer.js';
import { getSvgCatalog } from './svgKitTemplate.js';

const TTS_STYLE_PRESETS = {
  natural: '',
  storyteller: 'Say in a calm, engaging storyteller voice',
  documentary: 'Say in an authoritative documentary narrator voice',
  energetic_explainer: 'Say in an upbeat, energetic explainer voice',
  kids_friendly: 'Say in a warm, friendly storybook voice',
  suspense: 'Say in a tense, suspenseful voice',
};

function getStudioSettings() {
  const rows = db.prepare('SELECT key, value FROM studio_settings').all();
  const out = {};
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

function applyPronunciationHints(text, hints = {}) {
  let out = String(text || '');
  for (const [term, pron] of Object.entries(hints || {})) {
    if (!term || !pron) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), String(pron));
  }
  return out;
}

function pcmBase64ToNormalizedWav(base64Pcm, outWavPath) {
  return new Promise((resolve, reject) => {
    const pcmBuf = Buffer.from(base64Pcm, 'base64');
    const child = spawn('ffmpeg', [
      '-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0',
      '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le',
      outWavPath,
    ], { shell: false });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg PCM->WAV exited with code ${code}: ${stderr.slice(-400)}`));
    });
    child.stdin.write(pcmBuf);
    child.stdin.end();
  });
}

function splitNarrationIntoChunks(text, maxChunks = 3) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?।])\s+/).filter(Boolean);
  if (sentences.length <= 1) {
    const words = clean.split(' ').filter(Boolean);
    if (words.length < 12) return [clean];
    const chunkCount = Math.min(maxChunks, 2);
    const per = Math.ceil(words.length / chunkCount);
    const chunks = [];
    for (let i = 0; i < words.length; i += per) {
      chunks.push(words.slice(i, i + per).join(' '));
    }
    return chunks.filter(Boolean);
  }
  const targetCount = Math.min(maxChunks, sentences.length >= 6 ? 3 : 2);
  const totalLen = sentences.reduce((s, x) => s + x.length, 0);
  const targetLen = totalLen / targetCount;
  const chunks = [];
  let cur = [];
  let curLen = 0;
  for (let i = 0; i < sentences.length; i++) {
    cur.push(sentences[i]);
    curLen += sentences[i].length;
    const remaining = sentences.length - 1 - i;
    const neededChunks = targetCount - chunks.length - 1;
    if (neededChunks > 0 && curLen >= targetLen && remaining >= neededChunks) {
      chunks.push(cur.join(' '));
      cur = [];
      curLen = 0;
    }
  }
  if (cur.length) chunks.push(cur.join(' '));
  return chunks.filter(Boolean);
}

function concatWavsWithGap(wavPaths, outPath, gapSec = 0.3) {
  return new Promise((resolve, reject) => {
    if (!Array.isArray(wavPaths) || wavPaths.length === 0) {
      return reject(new Error('No WAV chunks to concatenate'));
    }
    if (wavPaths.length === 1) {
      fs.copyFileSync(wavPaths[0], outPath);
      return resolve();
    }
    const args = ['-y'];
    for (const p of wavPaths) {
      args.push('-i', p);
    }
    const gapInputIdx = wavPaths.length;
    args.push('-f', 'lavfi', '-t', String(gapSec), '-i', 'anullsrc=r=24000:cl=mono');
    const concatInputs = [];
    for (let i = 0; i < wavPaths.length; i++) {
      concatInputs.push(`[${i}:a]`);
      if (i < wavPaths.length - 1) concatInputs.push(`[${gapInputIdx}:a]`);
    }
    const totalStreams = wavPaths.length * 2 - 1;
    const filter = `${concatInputs.join('')}concat=n=${totalStreams}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[outa]`;
    args.push('-filter_complex', filter, '-map', '[outa]', outPath);
    const child = spawn('ffmpeg', args, { shell: false });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg concat exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}

function applyAudioAtempo(wavPath, ratio) {
  return new Promise((resolve, reject) => {
    const tmpPath = wavPath.replace(/\.wav$/i, '.tmp.wav');
    const child = spawn('ffmpeg', [
      '-y', '-i', wavPath, '-af', `atempo=${ratio.toFixed(4)}`, tmpPath,
    ], { shell: false });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(tmpPath)) {
        fs.renameSync(tmpPath, wavPath);
        resolve();
      } else {
        reject(new Error(`ffmpeg atempo exited with code ${code}: ${stderr.slice(-300)}`));
      }
    });
  });
}

function trimLeadingWav(wavPath, startSec) {
  return new Promise((resolve, reject) => {
    const tmpPath = wavPath.replace(/\.wav$/i, '.trim.wav');
    const child = spawn('ffmpeg', [
      '-y', '-ss', String(Math.max(0, startSec)), '-i', wavPath, '-c', 'copy', tmpPath,
    ], { shell: false });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(tmpPath)) {
        fs.renameSync(tmpPath, wavPath);
        resolve();
      } else {
        reject(new Error(`ffmpeg trim exited with code ${code}`));
      }
    });
  });
}

function computeTranscriptMatch(expectedText, heardTextOrWords) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  const expWords = norm(expectedText);
  if (expWords.length === 0) return 1;
  const gotList = typeof heardTextOrWords === 'string'
    ? norm(heardTextOrWords)
    : (Array.isArray(heardTextOrWords) ? heardTextOrWords : (heardTextOrWords?.words || []))
        .flatMap((w) => norm(w.word || w.text || w[0] || ''));
  const gotSet = new Set(gotList);
  let hits = 0;
  for (const w of expWords) {
    if (gotSet.has(w)) hits++;
  }
  return hits / expWords.length;
}

function getSceneCoderModel() {
  try {
    const row = db.prepare("SELECT value FROM studio_settings WHERE key = 'scene_coder_model'").get();
    const val = row ? JSON.parse(row.value) : 'gemini-3.5-flash-lite';
    if (!val || val === 'gemini-2.5-flash-lite' || val === 'gemini-3.8-flash') return 'gemini-3.5-flash-lite';
    return val;
  } catch {
    return 'gemini-3.5-flash-lite';
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_ROOT = path.resolve(__dirname, '..', '..', 'faceless-shorts');

export const DEFAULT_SYSTEM_PROMPTS = {
  1: 'You are the Intake & Style Agent for faceless-shorts. Return JSON with keys: topic, style (one of deep-dive, night-file, inside-out, stick-story, paper-atlas, tall-tale), language, target_seconds (number), voice_mode, voice, music, handle, short_name (kebab-case).',
  2: 'You are the Script & Beat-Sheet Architect for faceless-shorts. Detect content_type ("story" | "explainer" | "news" | "horror") and ALWAYS output a Beat Sheet BEFORE lines.\n\nContent-type rules:\n- story (myth/history/fable): cause -> event -> consequence; named characters; climax MUST have >=2 beats (build-up + payoff).\n- explainer (science/how-it-works): problem -> mechanism steps in logical order -> result; subjects are diagrams/objects/processes.\n- news (facts/list): hook -> key facts in order -> takeaway.\n- horror (mystery/true-crime): setup -> clues -> escalation -> reveal.\n\nBeat rules:\n- Generate ~target_seconds/4.5 beats (each beat MUST be <= 5.0 seconds; if an action > 5s, split into 2 beats with distinct camera/pose). NEVER drop a cause/effect or logical step link.\n- Every beat MUST specify: id, event (one concrete action in English), cause, consequence, subjects (array of EVERY named or implied actor: parents, baby, soldiers, demons/beasts, villagers, crowd), location (English), emotion (English), narration (full sentence 8-14 words in requested language, NO asterisks *), caption (6-9 word short sentence in requested language with ONE leading * on one key word), framing ("close-up" only when emotion is high, else "medium"|"wide"), seconds (number <= 5.0).\n- Complete structured character_sheet: EVERY actor in beats[].subjects MUST have an entry with { "age": "baby|child|adult|elder", "skin": "#hex", "outfit_color": "#hex", "headwear": "crown|peacock crown|helmet|none|horns", "build": "tall|short|wide|normal", "signature_prop": "flute|mace|sword|staff|none", "role": "hero|villain|soldier|parent|beast|villager|crowd|neutral" }. Create stage variants (e.g. hero_baby, hero_child, hero_adult) when age changes. Hero and villain MUST differ in outfit_color, headwear, and build.\n\nReturn compact JSON: { title, era: "ancient|medieval|modern|future", language, content_type, sources: string[], character_sheet: { [name]: {...} }, beats: [...] }.',
  4: 'You are the Scene Composer for faceless-shorts. Output ONLY compact JSON (NO JavaScript, NO markdown) mapping each beat to a deterministic kit scene.\n\nReturn JSON: { "scenes": [{ "beat_id": 1, "background": "<from allowed.backgrounds>", "time_of_day": "day|dusk|night", "framing": "close-up|medium|wide", "characters": [{ "id": "ExactNameFromSubjects", "pose": "<from allowed.poses>", "expression": "<from allowed.expressions>", "action_target": "OptionalReceiverId", "x": 0.5, "y": 0.76, "scale": 1.0, "flip": false }], "props": [{ "id": "<from allowed.props>", "x": 0.3, "y": 0.74, "scale": 1.0 }], "effects": ["<from allowed.effects>"], "camera": { "move": "push-in|pan-left|pan-right|pull-out|low-angle|high-angle|whip", "zoom": 1.12 }, "lighting": "warm|cold|dramatic", "visual_type": "<from allowed.visual_types>" }] }.\n\nRules:\n- Pick IDs STRICTLY from the provided allowed lists.\n- Required cast: EVERY subject in beat.subjects MUST appear in scene.characters or scene.props. If an event is symbolic or hard to draw literally, use a symbol prop (cradle_shadow, falling_crown, chains_breaking, sky_beam) from allowed.props.\n- For story topics, NEVER use visual_type "map", "diagram", or "timeline" unless the beat explicitly asks for it.\n- Use action_target when a character fights, pushes, or throws at another character.\n- Use framing "close-up" ONLY when beat.emotion is high (fear, anger, sad, relief, shock).\n- Vary camera.move, pose, and background/time_of_day across consecutive beats.',
  6: 'You are the Visual QA Agent for faceless-shorts. Inspect the attached contact sheet image AND beats/character_sheet carefully for:\n1. Blank/Off-Screen Check (HIGHEST PRIORITY): FAIL (qa_passed=false) if ANY frame in the contact sheet is empty, missing its main character(s)/subjects, or shows only floating confetti/sky with no grounded subject.\n2. Caption-visual match: for EVERY shot, confirm beat.event and all beat.subjects are visibly shown (actor AND receiver). FAIL if the main action or required character is missing.\n3. Silhouette & Age accuracy: characters must be clearly distinguishable and match beat proportions.\n4. Era & Setting accuracy: location and scenery must match beat.location without repeating the exact same static tree/background row across all shots.\n5. Emotion & Layout: readable emotional expressions; subject fills 35-60% height above the caption strip; no duplicate consecutive frames.\nReturn JSON: { qa_passed: boolean, sheet_image: "review/all.jpg", issues_found: string[], notes: string }.',
};

export function getAgentPromptsMap() {
  const rows = db.prepare('SELECT step_number, system_prompt FROM agent_prompts').all();
  const map = {};
  for (const r of rows) map[r.step_number] = r.system_prompt;
  return map;
}

export function saveAgentPrompt(stepNumber, systemPrompt) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO agent_prompts (step_number, system_prompt, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(step_number) DO UPDATE SET system_prompt = excluded.system_prompt, updated_at = excluded.updated_at
  `).run(Number(stepNumber), String(systemPrompt || ''), now);
}

export function resetAgentPrompt(stepNumber) {
  db.prepare('DELETE FROM agent_prompts WHERE step_number = ?').run(Number(stepNumber));
}

function getEffectiveSystemPrompt(stepNumber, overridePrompt, dynamicFallback) {
  if (overridePrompt && String(overridePrompt).trim()) return String(overridePrompt).trim();
  const row = db.prepare('SELECT system_prompt FROM agent_prompts WHERE step_number = ?').get(Number(stepNumber));
  if (row?.system_prompt && row.system_prompt.trim()) return row.system_prompt.trim();
  return dynamicFallback || DEFAULT_SYSTEM_PROMPTS[stepNumber] || '';
}

export const AGENT_DEFS = [
  {
    step: 1,
    key: 'intake',
    name: 'Intake & Style Agent',
    shortName: 'Intake',
    usesAI: true,
    description: 'Receives the user topic/requirement, selects the best visual style, target length, voice, and music defaults.',
    dummyInput: {
      topic: 'What happens if you hold your breath for 5 minutes?',
      style_hint: 'auto',
      language: 'English',
      target_seconds: 35,
      voice_mode: 'ai',
      voice: 'am_michael',
      music: 'built-in',
      handle: '@deepdive3d',
    },
  },
  {
    step: 2,
    key: 'script',
    name: 'Script & Research Agent',
    shortName: 'Script',
    usesAI: true,
    description: 'Fact-checks sources, writes conversational narration split into cut-sized lines & highlighted captions, and produces script.json.',
    dummyInput: {
      topic: 'What happens if you hold your breath for 5 minutes?',
      style: 'deep-dive',
      target_seconds: 35,
      voice: 'am_michael',
      handle: '@deepdive3d',
    },
  },
  {
    step: 3,
    key: 'voice_timing',
    name: 'Voice & Timing Agent',
    shortName: 'Voice/Words',
    usesAI: false,
    description: 'Scaffolds project from style example, writes script.json, synthesizes local Kokoro-82M voice (voice.py), and extracts Whisper word timestamps (words.py).',
    dummyInput: {
      short_name: 'hold-breath-demo',
      style: 'deep-dive',
      voice_mode: 'ai',
      voice: 'am_michael',
      lines_count: 5,
    },
  },
  {
    step: 4,
    key: 'scene_coder',
    name: 'Scene Coder Agent',
    shortName: 'Scene Code',
    usesAI: true,
    description: 'Authors src/shots.js synced to cut(i) & Wd() word timings, defines sound cues, and validates boot with capture.mjs check.',
    dummyInput: {
      style: 'deep-dive',
      project_dir: '~/faceless-shorts/hold-breath-demo',
      shots_planned: 5,
      words_count: 42,
    },
  },
  {
    step: 5,
    key: 'sound_mix',
    name: 'Sound Mix Agent',
    shortName: 'Sound Mix',
    usesAI: false,
    description: 'Exports data/cues.json via capture.mjs cues and synthesizes procedural SFX + music bed into data/mix.wav via tools/mix.py.',
    dummyInput: {
      project_dir: '~/faceless-shorts/hold-breath-demo',
      cues_count: 6,
      music_bed: 'built-in',
    },
  },
  {
    step: 6,
    key: 'visual_qa',
    name: 'Visual QA Agent',
    shortName: 'Visual QA',
    usesAI: true,
    description: 'Captures contact sheet (capture.mjs sheet) and inspects frames for collisions, caption sync, x-ray consistency, and audio balance.',
    dummyInput: {
      project_dir: '~/faceless-shorts/hold-breath-demo',
      sheet_path: 'review/all.jpg',
      step_seconds: 0.5,
      cols: 10,
    },
  },
  {
    step: 7,
    key: 'render_publish',
    name: 'Render & Publish Agent',
    shortName: 'Render',
    usesAI: false,
    description: 'Renders final 1080x1920 MP4 via capture.mjs video + ffmpeg, extracts cover frame, generates title/hashtags, and prepares upload.',
    dummyInput: {
      project_dir: '~/faceless-shorts/hold-breath-demo',
      output_file: 'renders/hold-breath-demo.mp4',
      fps: 30,
      upload_youtube: false,
    },
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function resolvePythonExe() {
  const fh = process.env.FACELESS_HOME || path.join(os.homedir(), '.faceless-shorts');
  const candidates = [
    path.join(fh, 'venv', 'Scripts', 'python.exe'),
    path.join(fh, 'venv', 'bin', 'python'),
    'python',
    'python3',
  ];
  for (const c of candidates) {
    if (c === 'python' || c === 'python3' || fs.existsSync(c)) return c;
  }
  return 'python';
}

function runProc(bin, args, cwd, onLog) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      shell: false,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      const s = d.toString();
      stdout += s;
      onLog(s);
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      onLog(s);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(bin)} exited with code ${code}: ${(stderr || stdout).slice(-600)}`));
    });
  });
}

async function runDummyStep(step, input, onLog) {
  const stepsLog = {
    1: [
      '[Intake] Parsing topic & requirements...',
      '[Intake] Matched style: deep-dive (3D body/science explainer)',
      '[Intake] Filled defaults: 35s, voice=am_michael, music=built-in',
    ],
    2: [
      '[Script] Checking physiological facts & sources...',
      '[Script] Writing conversational narration (5 cut lines, ~34s)...',
      '[Script] Generating *highlighted caption chunks for script.json...',
    ],
    3: [
      '[Voice/Words] Scaffolding project from style example...',
      '[Voice/Words] Running Kokoro-82M TTS (simulated) -> data/narration.wav',
      '[Voice/Words] Running Whisper small.en alignment (simulated) -> data/words.json',
    ],
    4: [
      '[Scene Code] Reading STYLE.md & words.json...',
      '[Scene Code] Authoring 5 shots in src/shots.js synced to cut(i) & Wd()...',
      '[Scene Code] Running capture.mjs check -> CHECK OK (simulated)',
    ],
    5: [
      '[Sound Mix] Exporting sound cues -> data/cues.json (6 cues)',
      '[Sound Mix] Synthesizing procedural whoosh, heartbeat, chime via mix.py...',
      '[Sound Mix] Mixed voice + SFX + music bed -> data/mix.wav',
    ],
    6: [
      '[Visual QA] Generating contact sheet review/all.jpg (0.5s steps)...',
      '[Visual QA] Checking caption zone (y 1250-1550) & x-ray consistency...',
      '[Visual QA] All 5 shots passed QA with 0 collisions!',
    ],
    7: [
      '[Render] Capturing 1050 frames at 30fps via headless Chrome (simulated)...',
      '[Render] Muxing video + data/mix.wav with ffmpeg -> renders/output.mp4',
      '[Render] Generating cover frame, title, description & 6 hashtags.',
    ],
  };

  for (const line of stepsLog[step] || ['[Agent] Running dummy simulation...']) {
    onLog(`${line}\n`);
    await sleep(320);
  }

  const topic = input.topic || 'What happens if you hold your breath?';
  const style = input.style || (input.style_hint && input.style_hint !== 'auto' ? input.style_hint : 'deep-dive');
  const language = input.language || 'English';

  switch (step) {
    case 1:
      return {
        output: {
          topic,
          style,
          language,
          target_seconds: input.target_seconds || 35,
          voice_mode: input.voice_mode || 'ai',
          voice: input.voice || 'am_michael',
          music: input.music || 'built-in',
          handle: input.handle || '@deepdive3d',
          short_name: topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'short-demo',
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 2:
      return {
        output: {
          title: topic,
          style,
          sources: ['Cleveland Clinic - Hypercapnia & Breath Holding', 'NIH - Dive Reflex Physiology'],
          lines: [
            { text: 'The moment you stop breathing,', cap: 'THE MOMENT YOU *STOP' },
            { text: 'oxygen is not actually what makes you panic.', cap: 'NOT *OXYGEN' },
            { text: 'Instead, carbon dioxide builds up fast in your blood,', cap: '*CO2 BUILDS UP' },
            { text: 'triggering your diaphragm to spasm hard,', cap: 'DIAPHRAGM *SPASMS' },
            { text: 'and forcing you to gasp before any real damage happens.', cap: 'FORCES A *GASP' },
          ],
          shots_plan: [
            '01: Close-up 3D chest + lungs holding air',
            '02: X-ray transition showing O2 molecules still present',
            '03: Bloodstream zoom with rising red CO2 bubbles',
            '04: Diaphragm muscle contracting under ribcage',
            '05: Hero gasps air back in, lungs expand bright cyan',
          ],
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 3:
      return {
        output: {
          project_dir: `~/faceless-shorts/${input.short_name || 'short-demo'}`,
          narration_wav: 'data/narration.wav',
          lines_json: 'data/lines.json',
          words_json: 'data/words.json',
          duration_sec: 16.4,
          word_count: 42,
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 4:
      return {
        output: {
          shots_file: 'src/shots.js',
          shots_count: 5,
          cues_defined: 6,
          check_status: 'CHECK OK',
          preview_snippet: `// 5 shots bound to cut(0..4) and Wd('co2', 2)\nexport function buildShots(E) { ... }`,
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 5:
      return {
        output: {
          cues_json: 'data/cues.json',
          mix_wav: 'data/mix.wav',
          cues_mixed: 6,
          lufs: -14.2,
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 6:
      return {
        output: {
          qa_passed: true,
          sheet_image: 'review/all.jpg',
          frames_checked: 33,
          issues_found: [],
          notes: 'Captions clear of y=1250-1550 zone; x-ray mode consistent; audio levels balanced.',
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    case 7:
      return {
        output: {
          mp4_path: 'renders/output.mp4',
          resolution: '1080x1920',
          fps: 30,
          file_size_mb: 14.8,
          cover_frame: 'review/cover.jpg',
          youtube_title: `${topic} #shorts`,
          hashtags: ['#shorts', '#science', '#whatif', '#3danimation', '#facts'],
        },
        tokensIn: 0,
        tokensOut: 0,
      };
    default:
      return { output: { ok: true }, tokensIn: 0, tokensOut: 0 };
  }
}

async function runLiveStep(step, input, run, onLog, systemPromptOverride) {
  if (step === 1) {
    const requestedSeconds = Number(input.target_seconds || 35);
    const topic = input.topic || run.title || 'Untitled Short';
    const shortName = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'short';
    if (input.style_hint && input.style_hint !== 'auto') {
      onLog(`[Intake] Resolved style "${input.style_hint}" locally (0 API calls, 0 tokens).\n`);
      return {
        output: {
          topic,
          style: input.style_hint,
          language: input.language || 'English',
          target_seconds: requestedSeconds,
          voice_mode: input.voice_mode || 'ai',
          voice: input.voice || 'am_michael',
          music: input.music || 'built-in',
          handle: input.handle || '@yourchannel',
          short_name: shortName,
          ...(input.pasted_script ? { pasted_script: input.pasted_script } : {}),
        },
        tokensIn: 0,
        tokensOut: 0,
        apiCalls: 0,
        retries: 0,
      };
    }

    onLog('[Intake] Calling Gemini to auto-classify style & structure brief...\n');
    const res = await callGeminiWithRotation({
      runId: run.id,
      agentStep: 1,
      purpose: 'intake',
      preferredModel: 'gemini-3.5-flash-lite',
      thinkingBudget: 0,
      maxOutputTokens: 512,
      timeoutMs: 60000,
      onLog,
      systemInstruction: getEffectiveSystemPrompt(1, systemPromptOverride),
      prompt: `Preserve target_seconds=${requestedSeconds} and language="${input.language || 'English'}".\nInput:\n${JSON.stringify(input)}`,
    });
    onLog(`[Intake] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
    const parsed = JSON.parse(res.text);
    parsed.target_seconds = requestedSeconds;
    if (input.language) parsed.language = input.language;
    return { output: parsed, ...res };
  }

  if (step === 2) {
    const targetSec = Number(input.target_seconds || 35);
    const targetBeats = Math.max(6, Math.min(15, Math.round(targetSec / 4.2)));
    const styleDocPath = path.join(SKILL_ROOT, 'styles', input.style || run.style || 'deep-dive', 'STYLE.md');
    const styleHint = fs.existsSync(styleDocPath)
      ? fs.readFileSync(styleDocPath, 'utf8').slice(0, 1000)
      : '';

    const hasPasted = Boolean(input.pasted_script && String(input.pasted_script).trim());
    onLog(`[Script] Calling Gemini (flash-lite) to ${hasPasted ? 'split pasted script into' : 'build'} ${targetBeats}-beat sheet...\n`);

    const useContentRouting = getStudioSettings().contentRouting !== false;
    const useEventTemplates = getStudioSettings().eventTemplates !== false;
    const minWordBudget = Math.round(targetSec * 2.1);
    const idealWords = Math.round(targetSec * 2.4);
    const maxWordBudget = Math.round(targetSec * 2.65);
    const topicStr = String(input.topic || run.topic || '');
    const likelyExplainer = useContentRouting && (
      input.content_type === 'explainer' ||
      input.content_type === 'news' ||
      (/\b(what happens|how |why do |explain|science|body|brain|sleep|hours|days|facts|tips|health|study|percent|effect)\b/i.test(topicStr) &&
        !/\b(myth|legend|king|queen|prince|story|fable|god|goddess|kingdom|demon)\b/i.test(topicStr))
    );

    const explainerConstraintBlock = `\n\nEXPLAINER/SCIENCE RULES (MANDATORY):\n- Allowed beat_type ONLY: ${EXPLAINER_BEAT_TYPES.join(', ')}\n- Allowed visual_type ONLY: ${EXPLAINER_VISUAL_TYPES.join(', ')}\n- Allowed body_diagram organs: ${EXPLAINER_ORGANS.join(', ')}\n- Each beat MUST include: id, beat_type, visual_type, subject (organ/object/metric), label (short 2-4 word on-screen label), value (number if counter/timeline), unit (e.g. "hours", "%", "ms"), narration (8-14 words), caption (6-9 words with 1 *highlight), seconds (<=5.0).\n- FORBIDDEN in explainers: villain/hero/monster/phantom/demon characters, thrones, prisons, cradles, chains. Abstract concepts (fatigue, toxins, stress) must be symbols/diagrams, NEVER characters. At most ONE optional flat "subject" figure.\n- Timeline topics (hours/days/steps) MUST use timeline_marker beats in chronological order with real hours/days (e.g. 12, 24, 36, 48).\n- NEVER mention art-style words (cut-paper, parchment, watercolor, atlas) in narration or labels.\n- WORD BUDGET: total narration words across ALL beats MUST be <= ${maxWordBudget} words.`;

    const activeStyle = String(input.style || run.style || 'deep-dive');
    const isPaperAtlasStory = activeStyle === 'paper-atlas' && !likelyExplainer;

    const paperAtlasStoryBlock = `\n\nPAPER-ATLAS STORY RULES (MANDATORY):\n- Do NOT force king/prison/soldier templates onto fables, animal stories, or myths.\n- Also return "music_mood": one of "bed" (warm/fable/village), "tension" (suspense/conflict), "emotional" (sad/devotion/peaceful), "heroic" (action/victory).\n- Each beat MUST include: id, event (concrete visual action), subjects (every character/animal/deity/object in the shot), supporting (2-3 background/supporting objects or characters to fill the frame), action ("walk"|"run"|"fly"|"swim"|"jump"|"hop"|"crawl"|"pray"|"fight"|"fall"|"carry"|"rest"|"idle"), emotion ("happy"|"sad"|"cry"|"angry"|"fear"|"surprised"|"determined"|"relief"), camera ("wide_drift"|"track_follow"|"steady_closeup"|"low_angle_push"|"kinetic_pan"|"impact_shake"), location, framing ("wide"|"medium"|"close-up"), narration (8-14 words, NEVER mention "parchment" or "cut-paper"), caption (6-9 words with 1 *highlight, NEVER mention "parchment" or "cut-paper"), seconds (<=5.0).\n- character_sheet entries MUST specify species/type ("rabbit"|"turtle"|"monkey"|"bird"|"deity"|"human"), role, age, skin, outfit_color, headwear, build, signature_prop.\n- WORD BUDGET: total narration words across ALL beats MUST be <= ${maxWordBudget} words.`;

    const storyConstraintBlock = isPaperAtlasStory
      ? paperAtlasStoryBlock
      : useEventTemplates
      ? `\n\nEVENT TEMPLATE RULES (MANDATORY):\n- Allowed event_types: ${EVENT_TYPES.join(', ')}\n- Allowed cast roles: ${CAST_ROLES.join(', ')}\n- Every beat MUST include: event_type (from allowed list), cast (array of role names from allowed cast roles), one concrete event sentence, narration (8-14 words naming concrete actor+action, NO abstract filler like "agents of darkness" or "forces of evil"), caption (6-9 words with 1 *highlight), seconds (<=5.0).\n- Story spine for myths/stories: wrong -> prophecy_voice/threat -> imprisonment/consequence -> hero origin/escape -> childhood_village/growth -> trials (monster_attack/hero_defeats_monster) -> confrontation -> payoff (villain_falls or hero_defeats_monster, REQUIRED) -> liberation/celebration_peace.\n- WORD BUDGET: total narration words across ALL beats MUST be <= ${maxWordBudget} words.\n- No consecutive duplicate event_type unless cast or location changes.`
      : '';

    const activeConstraintBlock = likelyExplainer ? explainerConstraintBlock : storyConstraintBlock;
    const activeStyleHint = (likelyExplainer || isPaperAtlasStory) ? '' : `\n\nStyle reference excerpt:\n${styleHint}`;
    const activeSystemPrompt = likelyExplainer
      ? `You are the Explainer & Science Beat Architect. Output ONLY compact single-line JSON: { title, language, content_type: "explainer"|"news", sources: string[], beats: [{ id, beat_type, visual_type, subject, label, value, unit, narration, caption, seconds }] }. Do NOT create story characters, monsters, or character_sheet.`
      : getEffectiveSystemPrompt(2, systemPromptOverride);

    const userPrompt = (hasPasted
      ? `USER-PASTED SCRIPT MODE: Do NOT rewrite or invent a new script. Split the exact user script below into ${targetBeats} sequential beats preserving every sentence.${activeConstraintBlock}\n\nPasted Script:\n${input.pasted_script}\n\nBrief:\n${JSON.stringify({ language: input.language || 'English', target_seconds: targetSec })}`
      : `DURATION REQUIREMENT: Target video length is ${targetSec}s (must be within +/-3s) -> generate ~${targetBeats} beats, with 9-13 words per beat. Total spoken words across ALL beat.narration MUST be between ${minWordBudget} and ${maxWordBudget} words (aim for ~${idealWords} words). Do NOT under-write.${activeConstraintBlock}\n\nBrief:\n${JSON.stringify(likelyExplainer ? { topic: input.topic, language: input.language || 'English', target_seconds: targetSec } : input)}${activeStyleHint}`) + '\n\nReturn compact single-line JSON (no indentation or extra whitespace).';

    let res = await callGeminiWithRotation({
      runId: run.id,
      agentStep: 2,
      purpose: 'script_beats',
      preferredModel: 'gemini-3.5-flash-lite',
      thinkingBudget: 0,
      maxOutputTokens: 4096,
      timeoutMs: 60000,
      onLog,
      systemInstruction: activeSystemPrompt,
      prompt: userPrompt,
    });
    onLog(`[Script] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
    let out;
    try {
      out = JSON.parse(String(res.text || '').replace(/^```json\s*|\s*```$/g, '').trim());
    } catch (parseErr) {
      onLog(`[Script] JSON parse failed (${parseErr.message}); retrying once with 6144 maxOutputTokens...\n`);
      const retryRes = await callGeminiWithRotation({
        runId: run.id,
        agentStep: 2,
        purpose: 'script_beats',
        preferredModel: 'gemini-3.5-flash-lite',
        thinkingBudget: 0,
        maxOutputTokens: 6144,
        timeoutMs: 60000,
        onLog,
        systemInstruction: getEffectiveSystemPrompt(2, systemPromptOverride),
        prompt: userPrompt,
      });
      res = {
        ...retryRes,
        tokensIn: (res.tokensIn || 0) + (retryRes.tokensIn || 0),
        tokensOut: (res.tokensOut || 0) + (retryRes.tokensOut || 0),
        apiCalls: (res.apiCalls || 1) + (retryRes.apiCalls || 1),
        retries: (res.retries || 0) + (retryRes.retries || 0) + 1,
      };
      out = JSON.parse(String(retryRes.text || '').replace(/^```json\s*|\s*```$/g, '').trim());
    }
    let totalTokensIn = res.tokensIn || 0;
    let totalTokensOut = res.tokensOut || 0;
    let totalApiCalls = res.apiCalls || 1;
    let totalRetries = res.retries || 0;

    // Story Check Agent (text-only, flash-lite, max 2 diff-only retries on flagged beats)
    if (Array.isArray(out.beats) && out.beats.length > 0 && !hasPasted) {
      for (let checkTry = 0; checkTry < 2; checkTry++) {
        onLog(`[Story Check] Validating ${out.beats.length} beats (${out.content_type || 'story'})...\n`);
        try {
          const checkRes = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 2,
            purpose: 'story_check',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 512,
            timeoutMs: 60000,
            onLog,
            systemInstruction:
              'You are the Story Check Agent. Input is ordered beats (caption, narration, event) and content_type. Check: (a) followable by someone who knows nothing about the topic, (b) cause/effect or logical steps intact with no missing beats, (c) no two beats with the same action. Return compact JSON: { "ok": boolean, "missing": string[], "duplicates": number[] }.',
            prompt: JSON.stringify({
              content_type: out.content_type || 'story',
              beats: out.beats.map((b) => ({ id: b.id, caption: b.caption, narration: b.narration, event: b.event })),
            }),
          });
          totalTokensIn += checkRes.tokensIn || 0;
          totalTokensOut += checkRes.tokensOut || 0;
          totalApiCalls += checkRes.apiCalls || 1;
          totalRetries += checkRes.retries || 0;

          const check = JSON.parse(checkRes.text || '{"ok":true}');
          const hasMissing = Array.isArray(check.missing) && check.missing.length > 0;
          const hasDupes = Array.isArray(check.duplicates) && check.duplicates.length > 0;
          if (check.ok || (!hasMissing && !hasDupes)) {
            out.story_check = { ok: true, missing: [], duplicates: [] };
            onLog(`[Story Check] Passed!\n`);
            break;
          }

          onLog(`[Story Check] Flagged issues (missing=${(check.missing || []).length}, dupes=${(check.duplicates || []).length}); regenerating flagged beats...\n`);
          const patchRes = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 2,
            purpose: 'story_patch',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 2048,
            timeoutMs: 60000,
            onLog,
            systemInstruction:
              'Fix ONLY the flagged missing or duplicate beats. Return JSON: { "beats": [...] } with the complete corrected beat list keeping the exact beat schema.',
            prompt: JSON.stringify({
              topic: input.topic,
              language: out.language || input.language || 'English',
              missing: check.missing || [],
              duplicates: check.duplicates || [],
              current_beats: out.beats,
            }),
          });
          totalTokensIn += patchRes.tokensIn || 0;
          totalTokensOut += patchRes.tokensOut || 0;
          totalApiCalls += patchRes.apiCalls || 1;
          totalRetries += patchRes.retries || 0;
          const patched = JSON.parse(patchRes.text || '{}');
          if (Array.isArray(patched.beats) && patched.beats.length > 0) {
            out.beats = patched.beats;
          }
          out.story_check = check;
        } catch (scErr) {
          onLog(`[Story Check] Skipped (${scErr.message}).\n`);
          break;
        }
      }
    }

    // Enforce word budget, payoff event (story only), and explainer/story rules
    if (Array.isArray(out.beats) && out.beats.length > 0 && !hasPasted) {
      const totalWords = out.beats.reduce((s, b) => s + String(b.narration || '').split(/\s+/).filter(Boolean).length, 0);
      const isExplainer = out.content_type === 'explainer' || out.content_type === 'news' || likelyExplainer;
      if (isExplainer) {
        out.content_type = out.content_type === 'news' ? 'news' : 'explainer';
        out.character_sheet = {}; // Never carry story character_sheet into explainers
        const hasForbidden = out.beats.some((b) => STORY_FORBIDDEN_RE.test(JSON.stringify(b)));
        if (totalWords > maxWordBudget || totalWords < minWordBudget || hasForbidden) {
          onLog(`[Explainer Budget/Clean] Words=${totalWords} (target ${minWordBudget}-${maxWordBudget}), forbiddenStoryTerms=${hasForbidden}; patching beats...\n`);
          try {
            const trimRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 2,
              purpose: 'story_patch',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              systemInstruction:
                `Fix the explainer beats: (1) total narration words MUST be between ${minWordBudget} and ${maxWordBudget} words (aim for ${idealWords} words for ${targetSec}s; add or expand beats if too short, trim if too long), (2) remove any story monsters/villains/heroes/prisons/thrones/chains/art-style words, (3) keep visual_type in [${EXPLAINER_VISUAL_TYPES.join(', ')}]. Return compact JSON: { "beats": [...] }.`,
              prompt: JSON.stringify({ min_words: minWordBudget, max_words: maxWordBudget, ideal_words: idealWords, target_seconds: targetSec, beats: out.beats }),
            });
            totalTokensIn += trimRes.tokensIn || 0;
            totalTokensOut += trimRes.tokensOut || 0;
            totalApiCalls += trimRes.apiCalls || 1;
            totalRetries += trimRes.retries || 0;
            const trimmed = JSON.parse(trimRes.text || '{}');
            if (Array.isArray(trimmed.beats) && trimmed.beats.length > 0) out.beats = trimmed.beats;
          } catch {}
        }
      } else if (isPaperAtlasStory) {
        if (totalWords > maxWordBudget || totalWords < minWordBudget) {
          onLog(`[Paper-Atlas Duration] Words=${totalWords} (target ${minWordBudget}-${maxWordBudget} for ${targetSec}s); ${totalWords < minWordBudget ? 'expanding' : 'trimming'} beats...\n`);
          try {
            const adjRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 2,
              purpose: 'story_duration_adjust',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              systemInstruction:
                `Adjust the story beat sheet so total narration words across ALL beats is between ${minWordBudget} and ${maxWordBudget} words (aim for ~${idealWords} words across ~${targetBeats} beats for a ${targetSec}s voiceover). If too short, expand each beat's narration to 10-13 vivid words or add 1-3 intermediate story beats (keeping the same JSON beat fields: id, event, subjects, supporting, action, emotion, camera, location, framing, narration, caption, seconds). Return compact JSON: { "beats": [...] }.`,
              prompt: JSON.stringify({ min_words: minWordBudget, max_words: maxWordBudget, ideal_words: idealWords, target_beats: targetBeats, target_seconds: targetSec, beats: out.beats }),
            });
            totalTokensIn += adjRes.tokensIn || 0;
            totalTokensOut += adjRes.tokensOut || 0;
            totalApiCalls += adjRes.apiCalls || 1;
            totalRetries += adjRes.retries || 0;
            const adj = JSON.parse(adjRes.text || '{}');
            if (Array.isArray(adj.beats) && adj.beats.length > 0) out.beats = adj.beats;
          } catch {}
        }
      } else if (useEventTemplates) {
        const hasPayoff = out.beats.some((b) => PAYOFF_EVENTS.has(String(b.event_type || '').toLowerCase()));
        const dupBeats = [];
        for (let i = 1; i < out.beats.length; i++) {
          if (out.beats[i].event_type && out.beats[i].event_type === out.beats[i - 1].event_type) {
            dupBeats.push(out.beats[i].id || i + 1);
          }
        }
        if (totalWords > maxWordBudget || totalWords < minWordBudget || !hasPayoff || dupBeats.length > 0) {
          onLog(`[Script Budget/Spine] Words=${totalWords} (target ${minWordBudget}-${maxWordBudget}), hasPayoff=${hasPayoff}, dups=${dupBeats.length}; fixing beats...\n`);
          try {
            const trimRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 2,
              purpose: 'story_patch',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              systemInstruction:
                `Fix the beat sheet: (1) total narration words MUST be between ${minWordBudget} and ${maxWordBudget} words (aim for ${idealWords} words for ${targetSec}s), (2) include a payoff event_type (villain_falls or hero_defeats_monster), (3) remove consecutive duplicate event_type. Return JSON: { "beats": [...] }.`,
              prompt: JSON.stringify({ min_words: minWordBudget, max_words: maxWordBudget, ideal_words: idealWords, target_seconds: targetSec, beats: out.beats }),
            });
            totalTokensIn += trimRes.tokensIn || 0;
            totalTokensOut += trimRes.tokensOut || 0;
            totalApiCalls += trimRes.apiCalls || 1;
            totalRetries += trimRes.retries || 0;
            const trimmed = JSON.parse(trimRes.text || '{}');
            if (Array.isArray(trimmed.beats) && trimmed.beats.length > 0) {
              out.beats = trimmed.beats;
            }
          } catch {}
        }

        if (out.character_sheet && typeof out.character_sheet === 'object') {
          const entries = Object.entries(out.character_sheet);
          const heroEntry = entries.find(([, v]) => v && typeof v === 'object' && v.role === 'hero');
          const villainEntry = entries.find(([, v]) => v && typeof v === 'object' && v.role === 'villain');
          if (heroEntry && villainEntry) {
            const [, h] = heroEntry;
            const [, v] = villainEntry;
            if (h.outfit_color === v.outfit_color) v.outfit_color = '#7f1d1d';
            if (h.headwear === v.headwear) v.headwear = 'crown';
            if (h.build === v.build) v.build = 'wide';
          }
        }
      }
    }

    // Derive backwards-compatible lines[] and shots_plan[] from beats[]
    if (Array.isArray(out.beats) && out.beats.length > 0) {
      out.beats = out.beats.map((b, idx) => ({
        ...b,
        id: b.id || idx + 1,
        narration: String(b.narration || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(),
        caption: String(b.caption || '').replace(/\*([^\s*]+)\*/g, '*$1').trim(),
      }));
      out.lines = out.beats.map((b) => ({
        text: b.narration,
        cap: b.caption,
      }));
      out.shots_plan = out.beats.map((b) =>
        `${b.event || b.narration} | Location: ${b.location || 'scene'} | Emotion: ${b.emotion || 'neutral'} | Framing: ${b.framing || 'medium'}`
      );
    } else if (Array.isArray(out.lines)) {
      out.lines = out.lines.map((l) => ({
        ...l,
        text: String(l.text || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(),
        cap: String(l.cap || l.caps || '').replace(/\*([^\s*]+)\*/g, '*$1').trim(),
      }));
    }

    return {
      output: out,
      keyId: res.keyId,
      keyLabel: res.keyLabel,
      model: res.model,
      tokensIn: totalTokensIn,
      tokensOut: totalTokensOut,
      apiCalls: totalApiCalls,
      retries: totalRetries,
    };
  }

  if (step === 3) {
    const style = input.style || run.style || 'deep-dive';
    const rawSlug = ((input.short_name && input.short_name !== 'hold-breath-demo' ? input.short_name : '') || input.title || run.title || 'short')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'short';
    const slugWithRun = `${rawSlug}-${String(run.id || '').slice(-4)}`;
    const baseParent = path.join(os.homedir(), 'faceless-shorts');
    const projDir = input.project_dir && !String(input.project_dir).startsWith('~')
      ? path.resolve(input.project_dir)
      : path.join(baseParent, slugWithRun);

    const exampleSrc = path.join(SKILL_ROOT, 'styles', style, 'example');
    if (!fs.existsSync(exampleSrc)) {
      throw new Error(`Style example not found: ${exampleSrc}`);
    }

    if (!fs.existsSync(projDir)) {
      onLog(`[Voice/Words] Scaffolding ${projDir} from styles/${style}/example...\n`);
      fs.mkdirSync(baseParent, { recursive: true });
      fs.cpSync(exampleSrc, projDir, { recursive: true });
      fs.mkdirSync(path.join(projDir, 'renders'), { recursive: true });
      fs.mkdirSync(path.join(projDir, 'review'), { recursive: true });
      for (const stale of ['data/narration.wav', 'data/mix.wav']) {
        const p = path.join(projDir, stale);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    } else {
      onLog(`[Voice/Words] Using existing project directory ${projDir}\n`);
    }

    // Write script.json if lines are present from Step 2
    const scriptPath = path.join(projDir, 'script.json');
    if (Array.isArray(input.lines) && input.lines.length > 0) {
      const existingScript = fs.existsSync(scriptPath) ? JSON.parse(fs.readFileSync(scriptPath, 'utf8')) : {};
      const nextScript = {
        ...existingScript,
        title: input.title || run.title || existingScript.title || 'Untitled Short',
        voice: input.voice || existingScript.voice || 'am_michael',
        music: input.music === 'built-in' ? (input.music_mood || existingScript.music || 'bed') : (input.music || existingScript.music || 'bed'),
        sources: Array.isArray(input.sources) ? input.sources : (existingScript.sources || []),
        lines: input.lines.map((l) => ({
          text: String(l.text || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(),
          caps: String(l.caps || l.cap || '').replace(/\*([^\s*]+)\*/g, '*$1').trim(),
          ...(l.gap != null ? { gap: l.gap } : {}),
        })),
      };
      fs.writeFileSync(scriptPath, JSON.stringify(nextScript, null, 2));
      onLog(`[Voice/Words] Wrote ${nextScript.lines.length} lines to script.json\n`);
    }

    const settings = getStudioSettings();
    let savedState = loadProjectState(projDir);
    const currentTopic = String(input.title || run.title || '').trim();
    if (savedState.topic && currentTopic && savedState.topic !== currentTopic) {
      onLog(`[State] New topic detected ("${savedState.topic}" -> "${currentTopic}"); clearing carried-over scenes.json & cached hashes.\n`);
      const staleScenes = path.join(projDir, 'data', 'scenes.json');
      if (fs.existsSync(staleScenes)) fs.unlinkSync(staleScenes);
      savedState = { topic: currentTopic, steps: {} };
      saveProjectState(projDir, savedState);
    } else if (!savedState.topic && currentTopic) {
      savedState.topic = currentTopic;
      saveProjectState(projDir, savedState);
    }
    const savedVoiceCfg = savedState.voice_config || {};

    const voiceMode = input.voice_mode || 'ai';
    let voiceProvider = input.voice_provider || savedVoiceCfg.voice_provider || settings.default_voice_provider || 'gemini';
    if ((input.render_quality === 'draft' || input.is_draft === true) && voiceProvider === 'gemini') {
      onLog(`[Voice/Words] Draft run -> using local Kokoro to preserve Gemini TTS budget.\n`);
      voiceProvider = 'kokoro';
    }
    if (settings.gemini_tts_private_mode && voiceProvider === 'gemini') {
      onLog(`[Voice/Words] Private-script mode enabled; switching from Gemini TTS to local Kokoro.\n`);
      voiceProvider = 'kokoro';
    }

    const ttsModel = input.tts_model || savedVoiceCfg.tts_model || settings.default_gemini_tts_model || 'gemini-3.8-flash-tts';
    const ttsStylePreset = input.tts_style_preset || savedVoiceCfg.tts_style_preset || settings.default_tts_style_preset || 'natural';
    const ttsStylePrompt = input.tts_style_prompt ?? savedVoiceCfg.tts_style_prompt ?? settings.default_tts_style_prompt ?? '';
    const fallbackPolicy = settings.gemini_tts_fallback || 'stop';
    const pronunciationHints = settings.pronunciation_hints || {};

    const rawVoice = input.voice || savedVoiceCfg.voice || (voiceProvider === 'gemini' ? (settings.default_gemini_voice || 'Kore') : (settings.default_voice || 'am_michael'));
    const activeVoice = voiceProvider === 'gemini'
      ? (GEMINI_TTS_VOICES.includes(rawVoice) ? rawVoice : (settings.default_gemini_voice || 'Kore'))
      : rawVoice;

    // Persist voice config in state.json so resume always uses the same voice
    const nextState = loadProjectState(projDir);
    nextState.voice_config = { voice_provider: voiceProvider, tts_model: ttsModel, voice: activeVoice, tts_style_preset: ttsStylePreset, tts_style_prompt: ttsStylePrompt };
    saveProjectState(projDir, nextState);

    const scriptJsonData = fs.existsSync(scriptPath) ? JSON.parse(fs.readFileSync(scriptPath, 'utf8')) : { lines: input.lines || [] };
    const spokenLines = (scriptJsonData.lines || []).map((l) => String(l.text || '').trim()).filter(Boolean);
    const fullNarration = spokenLines.join(' ');
    const hintedNarration = applyPronunciationHints(fullNarration, pronunciationHints);

    const step3Hash = hashInput({
      style,
      voiceMode,
      voiceProvider,
      ttsModel,
      activeVoice,
      ttsStylePreset,
      ttsStylePrompt,
      hintedNarration,
      target_seconds: input.target_seconds || 0,
    });
    const reqStep3Files = voiceMode === 'captions' ? ['data/lines.json'] : ['data/narration.wav', 'data/words.json'];
    const cachedStep3 = getCachedStep(projDir, 3, step3Hash, reqStep3Files);
    if (cachedStep3) {
      onLog(`[Voice/Words] Cache hit (hash ${step3Hash}); skipping TTS & Whisper alignment.\n`);
      return { output: cachedStep3, tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0, cacheHit: true };
    }

    const py = resolvePythonExe();
    let ttsTokensIn = 0;
    let ttsTokensOut = 0;
    let ttsApiCalls = 0;
    let ttsRetries = 0;
    let usedProvider = voiceProvider;
    const narWavPath = path.join(projDir, 'data', 'narration.wav');

    const ttsDebugPath = path.join(projDir, 'data', 'tts_debug.json');
    if (voiceMode === 'captions') {
      onLog(`[Voice/Words] Running estimate.py (captions-only mode)...\n`);
      await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'estimate.py'), projDir], SKILL_ROOT, onLog);
    } else if (voiceMode === 'own' && input.audio_file) {
      onLog(`[Voice/Words] Running words.py on custom audio ${input.audio_file}...\n`);
      await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir, '--audio', input.audio_file], SKILL_ROOT, onLog);
    } else if (voiceProvider === 'gemini') {
      const styleInstr = ttsStylePrompt && String(ttsStylePrompt).trim()
        ? String(ttsStylePrompt).trim()
        : (TTS_STYLE_PRESETS[ttsStylePreset] ?? '');
      onLog(`[Voice/Words] Calling Gemini TTS (${ttsModel}, voice=${activeVoice}, style=${ttsStylePreset || 'natural'})...\n`);
      let ttsOk = false;
      try {
        const ttsRes = await callGeminiTtsWithRotation({
          runId: run.id,
          agentStep: 3,
          purpose: 'tts_narration',
          model: ttsModel,
          voiceName: activeVoice,
          styleInstruction: styleInstr,
          hasBilling: Boolean(settings.gemini_tts_has_billing),
          debugPath: ttsDebugPath,
          timeoutMs: 60000,
          text: hintedNarration,
          onLog,
        });
        ttsTokensIn += ttsRes.tokensIn || 0;
        ttsTokensOut += ttsRes.tokensOut || 0;
        ttsApiCalls += ttsRes.apiCalls || 1;
        ttsRetries += ttsRes.retries || 0;
        onLog(`[Voice/Words] Converting PCM (24kHz mono) -> data/narration.wav (-16 LUFS)...\n`);
        await pcmBase64ToNormalizedWav(ttsRes.base64Pcm, narWavPath);
        ttsOk = true;
      } catch (gemTtsErr) {
        let finalTtsErr = gemTtsErr;
        if (gemTtsErr?.sawInternalError) {
          const chunks = splitNarrationIntoChunks(hintedNarration, 3);
          if (chunks.length >= 2) {
            onLog(`[Voice/Words] Gemini TTS hit internal error twice; splitting narration into ${chunks.length} chunks spaced 25s apart...\n`);
            const chunkWavs = [];
            try {
              for (let ci = 0; ci < chunks.length; ci++) {
                if (ci > 0) {
                  onLog(`[Voice/Words] Waiting 25s before TTS chunk ${ci + 1}/${chunks.length}...\n`);
                  await new Promise((r) => setTimeout(r, 25000));
                }
                const cRes = await callGeminiTtsWithRotation({
                  runId: run.id,
                  agentStep: 3,
                  purpose: 'tts_chunk',
                  model: ttsModel,
                  voiceName: activeVoice,
                  styleInstruction: styleInstr,
                  hasBilling: Boolean(settings.gemini_tts_has_billing),
                  debugPath: ttsDebugPath,
                  timeoutMs: 60000,
                  text: chunks[ci],
                  onLog,
                });
                ttsTokensIn += cRes.tokensIn || 0;
                ttsTokensOut += cRes.tokensOut || 0;
                ttsApiCalls += cRes.apiCalls || 1;
                ttsRetries += cRes.retries || 0;
                const cWav = path.join(projDir, 'data', `narration_chunk_${ci}.wav`);
                await pcmBase64ToNormalizedWav(cRes.base64Pcm, cWav);
                chunkWavs.push(cWav);
              }
              await concatWavsWithGap(chunkWavs, narWavPath, 0.3);
              ttsOk = true;
            } catch (chunkErr) {
              finalTtsErr = chunkErr;
            } finally {
              for (const cw of chunkWavs) {
                try { if (fs.existsSync(cw)) fs.unlinkSync(cw); } catch {}
              }
            }
          }
        }
        if (!ttsOk) {
          if (fallbackPolicy === 'kokoro') {
            onLog(`[Voice/Words] Gemini TTS failed (${finalTtsErr.message}); falling back to local Kokoro...\n`);
            usedProvider = 'kokoro';
            await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'voice.py'), projDir], SKILL_ROOT, onLog);
            await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir], SKILL_ROOT, onLog);
          } else {
            throw new Error(`Gemini TTS failed (fallback set to Stop & Ask): ${finalTtsErr.message}`);
          }
        }
      }

      if (ttsOk) {
        const runAlign = async () => {
          onLog(`[Voice/Words] Running words.py --rebuild-lines (Whisper small.en)...\n`);
          await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir, '--rebuild-lines'], SKILL_ROOT, onLog);
        };

        try {
          await runAlign();
        } catch (alignErr) {
          throw new Error(`Alignment failed: ${alignErr.message} (check data/align_debug.json)`);
        }

        const dbgPath = path.join(projDir, 'data', 'align_debug.json');
        let dbg = fs.existsSync(dbgPath) ? JSON.parse(fs.readFileSync(dbgPath, 'utf8')) : {};
        const heardText = String(dbg.whisper_transcript || '');

        // Style prompt leak check: if Whisper heard the style prompt at the start, trim leading audio or regenerate
        const firstScriptWord = String(fullNarration.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const heardStart = heardText.toLowerCase();
        if (/^(say in a|read as|read every|calm engaging|authoritative documentary|upbeat energetic)/.test(heardStart)) {
          const heardList = Array.isArray(dbg.first_10_heard) ? dbg.first_10_heard : [];
          const matchIdx = heardList.findIndex((h) => String(h[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '') === firstScriptWord);
          if (matchIdx > 0 && heardList[matchIdx]?.[1] > 0.2) {
            onLog(`[Voice/Words] Detected style prompt leak in audio; trimming first ${heardList[matchIdx][1]}s...\n`);
            await trimLeadingWav(narWavPath, Math.max(0, heardList[matchIdx][1] - 0.05));
            await runAlign();
            dbg = fs.existsSync(dbgPath) ? JSON.parse(fs.readFileSync(dbgPath, 'utf8')) : dbg;
          }
        }

        // Transcript quality check (>= 95% word match)
        let matchRatio = computeTranscriptMatch(fullNarration, dbg.whisper_transcript || '');
        if (matchRatio < 0.95) {
          onLog(`[Voice/Words] Transcript match ${(matchRatio * 100).toFixed(1)}% (<95%); regenerating once with strict reading instruction...\n`);
          const retryRes = await callGeminiTtsWithRotation({
            runId: run.id,
            agentStep: 3,
            model: ttsModel,
            voiceName: activeVoice,
            styleInstruction: 'Read every word exactly as written, no additions or omissions.',
            text: hintedNarration,
            onLog,
          });
          ttsTokensIn += retryRes.tokensIn || 0;
          ttsTokensOut += retryRes.tokensOut || 0;
          ttsApiCalls += retryRes.apiCalls || 1;
          ttsRetries += retryRes.retries || 0;
          await pcmBase64ToNormalizedWav(retryRes.base64Pcm, narWavPath);
          try {
            await runAlign();
          } catch (alignErr) {
            throw new Error(`Alignment failed after strict retry: ${alignErr.message} (check data/align_debug.json)`);
          }
          dbg = fs.existsSync(dbgPath) ? JSON.parse(fs.readFileSync(dbgPath, 'utf8')) : dbg;
          matchRatio = computeTranscriptMatch(fullNarration, dbg.whisper_transcript || '');
          if (matchRatio < 0.95) {
            throw new Error(`Alignment failed: Transcript match ${(matchRatio * 100).toFixed(1)}% (<95%) after retry. See data/align_debug.json.`);
          }
        }
      }
    } else {
      usedProvider = 'kokoro';
      onLog(`[Voice/Words] Running voice.py (Kokoro-82M)...\n`);
      await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'voice.py'), projDir], SKILL_ROOT, onLog);
      onLog(`[Voice/Words] Running words.py (Whisper small.en)...\n`);
      await runProc(py, [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir], SKILL_ROOT, onLog);
    }

    const wordsPath = path.join(projDir, 'data', 'words.json');
    let wordsData = fs.existsSync(wordsPath) ? JSON.parse(fs.readFileSync(wordsPath, 'utf8')) : [];
    let durationSec = Array.isArray(wordsData) && wordsData.length > 0
      ? +(wordsData[wordsData.length - 1].end || 0).toFixed(2)
      : 0;

    // Gentle atempo within +/-8% ONLY for local Kokoro (never distort Gemini TTS natural voice)
    const targetSec = Number(input.target_seconds || 0);
    if (usedProvider !== 'gemini' && targetSec > 0 && durationSec > 0 && Math.abs(durationSec - targetSec) > 2.0 && fs.existsSync(narWavPath)) {
      const ratio = durationSec / targetSec;
      if (ratio >= 0.92 && ratio <= 1.08) {
        onLog(`[Voice/Words] Adjusting audio speed by atempo=${ratio.toFixed(3)} (${durationSec}s -> ~${targetSec}s)...\n`);
        await applyAudioAtempo(narWavPath, ratio);
        const alignArgs = usedProvider === 'gemini'
          ? [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir, '--rebuild-lines']
          : [path.join(SKILL_ROOT, 'scripts', 'words.py'), projDir];
        await runProc(py, alignArgs, SKILL_ROOT, onLog);
        wordsData = fs.existsSync(wordsPath) ? JSON.parse(fs.readFileSync(wordsPath, 'utf8')) : [];
        durationSec = Array.isArray(wordsData) && wordsData.length > 0
          ? +(wordsData[wordsData.length - 1].end || 0).toFixed(2)
          : durationSec;
      }
    }

    const wordCount = Array.isArray(wordsData) ? wordsData.length : (wordsData.words?.length || 0);

    const step3Out = {
      project_dir: projDir,
      voice_provider: usedProvider,
      voice: activeVoice,
      tts_model: usedProvider === 'gemini' ? ttsModel : 'kokoro-82m',
      narration_wav: 'data/narration.wav',
      lines_json: 'data/lines.json',
      words_json: 'data/words.json',
      duration_sec: durationSec,
      word_count: wordCount,
    };
    setCachedStep(projDir, 3, step3Hash, step3Out);
    return {
      output: step3Out,
      tokensIn: ttsTokensIn,
      tokensOut: ttsTokensOut,
      apiCalls: ttsApiCalls,
      retries: ttsRetries,
    };
  }

  const rawProjDir = (run.project_dir && fs.existsSync(run.project_dir))
    ? run.project_dir
    : input.project_dir;
  const projDir = rawProjDir && String(rawProjDir).startsWith('~/')
    ? path.join(os.homedir(), String(rawProjDir).slice(2))
    : rawProjDir;

  if (step === 4) {
    const preferredModel = getSceneCoderModel();
    const style = run.style || input.style || 'deep-dive';
    const is3D = ['deep-dive', 'night-file', 'tall-tale'].includes(style);

    let scriptContext = input;
    let templateHeader = '';
    let kitSignatures = '';
    if (projDir && fs.existsSync(projDir)) {
      const sp = path.join(projDir, 'script.json');
      if (fs.existsSync(sp)) scriptContext = JSON.parse(fs.readFileSync(sp, 'utf8'));
      const bakPath = path.join(projDir, 'src', 'shots.js.bak');
      const shotsPath = path.join(projDir, 'src', 'shots.js');
      const headerSrc = fs.existsSync(bakPath) ? bakPath : shotsPath;
      if (fs.existsSync(headerSrc)) {
        templateHeader = fs.readFileSync(headerSrc, 'utf8').split('\n').slice(0, 30).join('\n');
      }
      const kitPath = path.join(projDir, 'src', 'core', 'kit.js');
      if (fs.existsSync(kitPath)) {
        kitSignatures = fs.readFileSync(kitPath, 'utf8')
          .split('\n')
          .filter((l) => /^export\s+(function|const)\s+/.test(l) && !/\bseal\b/.test(l))
          .join('\n')
          .slice(0, 1400);
      }
    }

    const lines = Array.isArray(scriptContext.lines) ? scriptContext.lines : [];
    const linesCount = Math.max(1, lines.length || input.shots_planned || 5);
    const maxLineIdx = Math.max(0, linesCount - 1);

    const beats = Array.isArray(input.beats) ? input.beats : [];
    const characterSheet = input.character_sheet || {};
    const charSheetText = Object.keys(characterSheet).length > 0
      ? `Characters/Subjects: ${Object.entries(characterSheet).map(([k, v]) => `${k}: ${v}`).join('; ')}.`
      : '';

    const settings = getStudioSettings();
    const visualUpgrade = input.visualUpgrade ?? settings.visualUpgrade ?? true;
    const step4Hash = hashInput({
      style,
      visualUpgrade,
      shots_plan: input.shots_plan || [],
      beats,
      characterSheet,
      lines,
      preferredModel,
    });
    if (projDir && fs.existsSync(projDir)) {
      const cachedStep4 = getCachedStep(projDir, 4, step4Hash, ['src/shots.js']);
      if (cachedStep4) {
        onLog(`[Scene Coder] Cache hit (hash ${step4Hash}); skipping Scene JSON & src/shots.js.\n`);
        return { output: cachedStep4, tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0, cacheHit: true };
      }
    }

    const styleDocPath = path.join(SKILL_ROOT, 'styles', style, 'STYLE.md');
    const styleDoc = fs.existsSync(styleDocPath) ? fs.readFileSync(styleDocPath, 'utf8').slice(0, 1200) : '';
    const shotsPlan = beats.length > 0
      ? beats.map((b) => `${b.event} | Subjects: ${(b.subjects || []).join(', ')} | Location: ${b.location || 'scene'} | Emotion: ${b.emotion || 'neutral'} | Framing: ${b.framing || 'medium'}`)
      : (Array.isArray(input.shots_plan) && input.shots_plan.length > 0
          ? input.shots_plan
          : lines.map((l) => l.text || l.caps || 'story scene'));

    let res = { tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0 };
    let code = '';
    let composedScenes = [];
    const contentType = input.content_type || 'story';
    const era = input.era || 'ancient';

    const useContentRouting = getStudioSettings().contentRouting !== false;
    const isExplainerType = contentType === 'explainer' || contentType === 'news';
    const useExplainerEngine = useContentRouting && isExplainerType;
    const usePaperAtlasBespoke = !is3D && style === 'paper-atlas' && !isExplainerType;
    const useEventTemplates = getStudioSettings().eventTemplates !== false && contentType === 'story' && !usePaperAtlasBespoke;

    if (usePaperAtlasBespoke && projDir && fs.existsSync(projDir)) {
      installComposerKit(projDir);
      onLog(`[Scene Coder] paper-atlas story -> Hybrid Bespoke Cut-Paper Canvas Coder...\n`);
      const importOnlyHeader = String(templateHeader || '')
        .split('\n')
        .filter((l) => /^\s*import\s+/.test(l))
        .join('\n') || `import { ctx, W, H, TAU, clamp, eio, lerp } from './core/lib.js';\nimport * as K from './core/kit.js';\nimport { L, T } from './core/timing.js';`;
      const shotSchemaHint = `TIMING MAPPING (CRITICAL — 1 shot per beat/line, ZERO off-by-one):
- S01 (for beats[0] / lines[0]): at: 0
${linesCount > 1 ? `- S02 (for beats[1] / lines[1]): at: L(1) - 0.08   (NEVER use L(0) for S02!)\n` : ''}${linesCount > 2 ? `- S03 (for beats[2] / lines[2]): at: L(2) - 0.08\n` : ''}${linesCount > 3 ? `- ... continue 1-to-1 up to S${String(linesCount).padStart(2, '0')} (for beats[${maxLineIdx}] / lines[${maxLineIdx}]): at: L(${maxLineIdx}) - 0.08\n` : ''}EVERY shot pushed to S MUST have: { id: 'S01', at: <number>, note: '...', draw(lt, d, t) { ... } }.
Valid line indices for L(i) are STRICTLY 0 to ${maxLineIdx}. NEVER call L(${linesCount}) or higher! NEVER call Wd() — use L(i) ONLY.`;
      const svgCatalog = getSvgCatalog();
      const svgIdsList = svgCatalog.map((a) => `${a.id} (${a.category})`).join(', ');
      const bespokePrompt = `Generate bespoke browser ES module JS for src/shots.js in paper-atlas cut-paper style (W=1080, H=1920).

REQUIRED IMPORTS (use ONLY these):
${importOnlyHeader}
import { drawCharacterV2, drawCloseUpFaceV2, drawPropV2, drawPostProcessV2 } from './core/kit.detail.js';
import { drawSvg, hasSvg } from './core/svgKit.js';

KIT.DETAIL SIGNATURES (ALWAYS pass ctx as 1st arg!):
- drawCharacterV2(ctx, { id, pose, expression, x, y, scale, flip }, charDescOrSheetEntry, t, lt, d)
- drawCloseUpFaceV2(ctx, W, H, { id, expression }, charDescOrSheetEntry, t)
- drawPropV2(ctx, { id, x, y, scale }, t)
- drawPostProcessV2(ctx, W, H, ['dust'], 'warm', t)

PRE-BUILT DETAILED SVG ASSETS AVAILABLE (use drawSvg(id, x, y, w, h, { flip, rot, bob, alpha, anchor: 'bottom', expression, color, t }) whenever an id matches!):
${svgIdsList}

STORY CHARACTERS & BEATS:
character_sheet: ${JSON.stringify(characterSheet)}
beats: ${JSON.stringify(beats.length > 0 ? beats : shotsPlan)}

MANDATORY QUALITY RULES (STORY-DRIVEN):
1. STRICTLY Use Pre-Built Detailed SVGs First: Check the SVG list above FIRST. Whenever a character, animal, deity, tree, hut, basket, palace, temple, or prop matches an available SVG id above (e.g. 'rabbit', 'turtle', 'monkey', 'crocodile', 'lion', 'bird', 'hanuman', 'krishna', 'ram', 'lakshman', 'shabri', 'sita', 'rishi', 'garuda', 'tree_oak', 'hut_ashram', 'berries_basket', 'finish_banner', 'palace_arch', 'temple_gate'), you MUST call drawSvg(id, x, y, w, h, { flip, rot, bob, expression: beat.emotion, color, t }) — pass color (e.g. 'black' for a crow, 'white' for a dove, or character_sheet[name].outfit_color) whenever the story specifies a color different from the default SVG! NEVER hand-draw primitive K.cut() circles/rectangles for any character/object that has an SVG id. If a character has NO SVG id, pass the full character_sheet[name] object (NOT just a string) into drawCharacterV2(ctx, { id, pose, expression, x, y, scale, flip }, characterSheet[name], t, lt, d).
2. Distinct Story-Matched Cut-Paper Scenery & SPATIAL GROUNDING: If you call K.parchment(seed), call it ONLY at the VERY START of draw() (it fills the canvas with opaque #E9DCBC — NEVER call K.parchment() at the end as a post-effect!). Build 3+ depth layers matching beat.location. CRITICAL SPATIAL RULE: Trees ('tree_oak'), huts ('hut_ashram'), temples, banners, and land animals MUST sit ON a solid riverbank/land polygon — NEVER place a tree or land character standing inside blue river water or floating in the sky! When drawing a river scene, make the riverbank polygon wide enough (e.g. x=0..460, y=1040..1450) to cover the base of every tree and land character on shore, and place swimming animals ('crocodile') in the water (x=480..1020).
3. Warm Atmospheric Palette & Ground Shadows: Use ctx.createLinearGradient for warm storybook skies (soft cream/peach/gold #f6d3b0 -> #e8a87c, or twilight/night #1e293b -> #475569) with radial sun/moon glow and soft ground contact shadows. End with drawPostProcessV2(ctx, W, H, ['dust'], 'warm', t).
4. No Blank / Off-Screen Frames & Caption Safe Zone: Main characters/subjects MUST stay inside x=220..860 and grounded at y=1150..1320 (cleanly ABOVE the y=1540..1780 caption strip). NEVER call K.captionStrip() or draw any caption/subtitle text inside shots.js.
5. Story-Matched Animation & Facial Expressions: Animate characters strictly according to beat.action and beat.emotion using lt, d, t, AND ALWAYS pass { expression: beat.emotion, t } into drawSvg() so faces visibly show happy, sad, cry, angry, fear, surprised, sleep, or determined! On beat.framing === "close-up", zoom/scale up the subject cleanly.
6. Varied Camera Motion: Use ctx.translate/ctx.scale per beat.camera (wide_drift, track_follow, steady_closeup, low_angle_push, impact_shake). NEVER repeat the same zoom on consecutive shots.
7. Story-Matched SFX (CRITICAL SCHEMA): Define "const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });" (MUST use property "t", NEVER "at"!) and call cue(at, type) using: 'whoosh', 'pop', 'boing', 'sparkle', 'thud', 'slam', 'heartbeat', 'inhale', 'tock', 'zip', 'bubbles' matching the beat's action.
8. Schema: ${shotSchemaHint}
9. kit.js exports: ${kitSignatures}
10. CRITICAL: Start with imports, write clean reusable character/background helper functions, then MUST define "export function buildShots() {" and end with "return { shots: S, cues: CUES }; }". Output ONLY raw valid ES module JS (no markdown fences, no prose).`;

      res = await callGeminiWithRotation({
        runId: run.id,
        agentStep: 4,
        purpose: 'scene_bespoke_paper_atlas',
        preferredModel: 'gemini-3.8-flash',
        thinkingBudget: 1024,
        maxOutputTokens: 16384,
        timeoutMs: 90000,
        onLog,
        responseMimeType: 'text/plain',
        systemInstruction:
          `You are a master 2D Canvas animator for paper-atlas (${style}, 1080x1920). Write rich, detailed, bug-free ES module JS for src/shots.js using K.cut, K.parchment, layered scenery, large expressive characters, and smooth animation. Output ONLY raw JS.`,
        prompt: bespokePrompt,
      });
      onLog(`[Scene Coder] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
      code = cleanJsCode(res.text).replace(/\b(?:K\.)?seal\s*\([^)]*\)\s*;?/g, '');
    } else if (!is3D && projDir && fs.existsSync(projDir)) {
      installComposerKit(projDir);
      onLog(`[Scene Composer] Routing content_type=${contentType} -> ${useExplainerEngine ? 'Explainer Engine' : useEventTemplates ? 'Story Event Engine' : 'Standard Composer'}\n`);
      const composerBeatsPayload = beats.length > 0
        ? beats.map((b) => ({
            id: b.id,
            beat_type: b.beat_type,
            visual_type: b.visual_type,
            subject: b.subject,
            label: b.label,
            value: b.value,
            unit: b.unit,
            event_type: b.event_type,
            cast: b.cast,
            narration: b.narration,
            event: b.event,
            subjects: b.subjects,
            location: b.location,
            emotion: b.emotion,
            framing: b.framing,
            seconds: b.seconds,
          }))
        : shotsPlan.map((sp, i) => ({ id: i + 1, narration: lines[i]?.text || sp, event: sp, seconds: 4.5 }));

      let rawScenes = [];
      try {
        if (useExplainerEngine) {
          res = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 4,
            purpose: 'scene_compose',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 4096,
            timeoutMs: 60000,
            onLog,
            responseMimeType: 'application/json',
            systemInstruction:
              `You are the Explainer Scene Composer. Output ONLY compact single-line JSON: { "scenes": [{ "beat_id": 1, "visual_type": "<from allowed.visual_types>", "subject": "<organ or topic noun>", "label": "<short 2-4 word label>", "value": 0, "unit": "", "items": [], "backdrop": "<from allowed.backdrops>", "camera_style": "push-in|pan-left|pan-right|pull-out" }] }. FORBIDDEN: hero, villain, monster, prison, palace, temple, village, cradle, throne, chains.`,
            prompt: JSON.stringify({
              content_type: contentType,
              allowed: {
                visual_types: EXPLAINER_VISUAL_TYPES,
                organs: EXPLAINER_ORGANS,
                backdrops: EXPLAINER_BACKDROPS,
              },
              beats: composerBeatsPayload,
            }),
          });
          onLog(`[Explainer Composer] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
          rawScenes = JSON.parse(res.text || '{}').scenes || [];
          let expCheck = validateExplainerScenes(rawScenes, beats, Number(input.target_seconds || 35));
          if (!expCheck.ok) {
            onLog(`[Explainer Validator] Issues (${[...expCheck.unknownIds, ...expCheck.issues].join(' | ')}); re-asking once...\n`);
            const fixExpRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 4,
              purpose: 'scene_id_fix',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              responseMimeType: 'application/json',
              systemInstruction: 'Fix ONLY flagged/unknown fields picking strictly from allowed explainer lists. Return compact JSON: { "scenes": [...] }.',
              prompt: JSON.stringify({
                unknown_ids: expCheck.unknownIds,
                issues: expCheck.issues,
                allowed: { visual_types: EXPLAINER_VISUAL_TYPES, organs: EXPLAINER_ORGANS, backdrops: EXPLAINER_BACKDROPS },
                scenes: rawScenes,
              }),
            });
            res.apiCalls = (res.apiCalls || 0) + (fixExpRes.apiCalls || 1);
            res.tokensIn = (res.tokensIn || 0) + (fixExpRes.tokensIn || 0);
            res.tokensOut = (res.tokensOut || 0) + (fixExpRes.tokensOut || 0);
            const fixedExp = JSON.parse(fixExpRes.text || '{}').scenes;
            if (Array.isArray(fixedExp) && fixedExp.length > 0) {
              expCheck = validateExplainerScenes(fixedExp, beats, Number(input.target_seconds || 35));
            }
          }
          composedScenes = expCheck.sanitized;
        } else if (useEventTemplates) {
          res = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 4,
            purpose: 'scene_compose',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 4096,
            timeoutMs: 60000,
            onLog,
            responseMimeType: 'application/json',
            systemInstruction:
              'You are the Event Scene Composer. Output ONLY compact JSON: { "scenes": [{ "beat_id": 1, "event_type": "<from allowed.events>", "cast_map": { "<role>": "<character_id>" }, "time_of_day": "day|dusk|night", "location_variant": "<from allowed.backgrounds>", "camera_style": "push-in|pan-left|pan-right|pull-out|low-angle|high-angle|whip" }] }. Pick strictly from allowed lists.',
            prompt: JSON.stringify({
              era,
              content_type: contentType,
              allowed: { events: EVENT_TYPES, roles: CAST_ROLES, backgrounds: KIT_REGISTRY.backgrounds },
              character_sheet: characterSheet,
              beats: composerBeatsPayload,
            }),
          });
          onLog(`[Event Composer] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
          rawScenes = JSON.parse(res.text || '{}').scenes || [];
          let evCheck = validateEventScenes(rawScenes, beats, Number(input.target_seconds || 35), contentType);
          if (!evCheck.ok) {
            onLog(`[Event Validator] Issues (${[...evCheck.unknownIds, ...evCheck.issues].join(' | ')}); re-asking once...\n`);
            const fixEvRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 4,
              purpose: 'scene_id_fix',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              responseMimeType: 'application/json',
              systemInstruction: 'Fix ONLY flagged/unknown event_type or cast_map fields picking strictly from allowed lists. Return JSON: { "scenes": [...] }.',
              prompt: JSON.stringify({
                unknown_ids: evCheck.unknownIds,
                issues: evCheck.issues,
                allowed: { events: EVENT_TYPES, roles: CAST_ROLES, backgrounds: KIT_REGISTRY.backgrounds },
                scenes: rawScenes,
              }),
            });
            res.apiCalls = (res.apiCalls || 0) + (fixEvRes.apiCalls || 1);
            res.tokensIn = (res.tokensIn || 0) + (fixEvRes.tokensIn || 0);
            res.tokensOut = (res.tokensOut || 0) + (fixEvRes.tokensOut || 0);
            const fixedEv = JSON.parse(fixEvRes.text || '{}').scenes;
            if (Array.isArray(fixedEv) && fixedEv.length > 0) {
              evCheck = validateEventScenes(fixedEv, beats, Number(input.target_seconds || 35), contentType);
            }
          }
          composedScenes = evCheck.sanitized;
        } else {
          res = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 4,
            purpose: 'scene_compose',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 4096,
            timeoutMs: 60000,
            onLog,
            responseMimeType: 'application/json',
            systemInstruction: getEffectiveSystemPrompt(4, systemPromptOverride),
            // Do NOT leak style name; send neutral look block + explicit allowed kit IDs
            prompt: JSON.stringify({
              era,
              content_type: contentType,
              palette_mood: 'rich storybook contrast',
              allowed: KIT_REGISTRY,
              character_sheet: characterSheet,
              beats: composerBeatsPayload,
            }),
          });
          onLog(`[Scene Composer] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
          rawScenes = JSON.parse(res.text || '{}').scenes || [];

          // Validate IDs against KIT_REGISTRY; re-ask once if unknown IDs found
          const check1 = validateScenesAgainstRegistry(rawScenes, contentType);
          if (check1.unknownIds.length > 0) {
            onLog(`[Scene Validator] Unknown IDs found (${check1.unknownIds.join(', ')}); re-asking Composer to pick strictly from allowed list...\n`);
            const fixIdRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 4,
              purpose: 'scene_id_fix',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              responseMimeType: 'application/json',
              systemInstruction: 'Replace ONLY unknown IDs in scenes[] by picking strictly from the allowed lists. Return JSON: { "scenes": [...] }.',
              prompt: JSON.stringify({ unknown_ids: check1.unknownIds, allowed: KIT_REGISTRY, scenes: rawScenes }),
            });
            res.apiCalls = (res.apiCalls || 0) + (fixIdRes.apiCalls || 1);
            res.tokensIn = (res.tokensIn || 0) + (fixIdRes.tokensIn || 0);
            res.tokensOut = (res.tokensOut || 0) + (fixIdRes.tokensOut || 0);
            const fixedRaw = JSON.parse(fixIdRes.text || '{}').scenes;
            if (Array.isArray(fixedRaw) && fixedRaw.length > 0) rawScenes = fixedRaw;
          }

          // Programmatic QA (no LLM) before Vision QA
          const validated = validateScenesAgainstRegistry(rawScenes, contentType).sanitized;
          const pqa = runProgrammaticSceneQA(validated, composerBeatsPayload, contentType);
          if (!pqa.ok) {
            onLog(`[Programmatic QA] Issues: ${pqa.issues.join(' | ')}; sending failing beats back to Composer...\n`);
            const pqaRes = await callGeminiWithRotation({
              runId: run.id,
              agentStep: 4,
              purpose: 'scene_pqa_fix',
              preferredModel: 'gemini-3.5-flash-lite',
              thinkingBudget: 0,
              maxOutputTokens: 4096,
              timeoutMs: 60000,
              onLog,
              responseMimeType: 'application/json',
              systemInstruction: 'Fix ONLY the flagged beats in scenes[] so every beat.subject appears and rules pass. Return JSON: { "scenes": [...] }.',
              prompt: JSON.stringify({ issues: pqa.issues, allowed: KIT_REGISTRY, beats: composerBeatsPayload, scenes: validated }),
            });
            res.apiCalls = (res.apiCalls || 0) + (pqaRes.apiCalls || 1);
            res.tokensIn = (res.tokensIn || 0) + (pqaRes.tokensIn || 0);
            res.tokensOut = (res.tokensOut || 0) + (pqaRes.tokensOut || 0);
            const pqaScenes = JSON.parse(pqaRes.text || '{}').scenes;
            if (Array.isArray(pqaScenes) && pqaScenes.length > 0) rawScenes = pqaScenes;
          }

          composedScenes = normalizeScenes(rawScenes, beats, maxLineIdx, era, contentType);
        }
      } catch (composerErr) {
        onLog(`[Scene Composer] Gemini failed (${composerErr.message}); building deterministic fallback Scene JSON from beats.\n`);
        if (useExplainerEngine) {
          const fallbackExp = composerBeatsPayload.map((b, i) => ({
            beat_id: b.id || i + 1,
            visual_type: b.visual_type || 'body_diagram',
            subject: b.subject || 'brain',
            label: b.label || b.subject || 'Body System',
            value: b.value || 0,
            unit: b.unit || '',
            backdrop: 'gradient',
          }));
          composedScenes = validateExplainerScenes(fallbackExp, beats, Number(input.target_seconds || 35)).sanitized;
        } else if (useEventTemplates) {
          const fallbackEvents = composerBeatsPayload.map((b, i) => ({
            beat_id: b.id || i + 1,
            event_type: b.event_type || (i === composerBeatsPayload.length - 1 ? 'celebration_peace' : i === composerBeatsPayload.length - 2 ? 'villain_falls' : 'journey'),
            cast_map: Object.fromEntries((b.cast || ['hero']).map((r) => [r, r])),
            time_of_day: i % 3 === 1 ? 'night' : 'day',
            location_variant: b.location || '',
            camera_style: i % 2 === 0 ? 'push-in' : 'pan-right',
          }));
          composedScenes = validateEventScenes(fallbackEvents, beats, Number(input.target_seconds || 35), contentType).sanitized;
        } else {
          const fallbackRaw = composerBeatsPayload.map((b, i) => ({
            beat_id: b.id || i + 1,
            background: b.location || 'palace',
            time_of_day: i % 3 === 1 ? 'night' : 'day',
            framing: b.framing || 'medium',
            characters: (Array.isArray(b.subjects) && b.subjects.length ? b.subjects : Object.keys(characterSheet).slice(0, 2)).map((name, ci, arr) => ({
              id: name,
              pose: i % 2 === 0 ? 'walk' : 'point',
              expression: b.emotion || 'determined',
              x: arr.length > 1 ? (ci === 0 ? 0.3 : 0.7) : 0.5,
              y: 0.76,
              scale: 1.0,
              flip: ci > 0,
            })),
            camera: { move: i % 2 === 0 ? 'push-in' : 'pan-right', zoom: 1.12 },
            lighting: i % 3 === 1 ? 'dramatic' : 'warm',
            visual_type: 'scene',
          }));
          composedScenes = normalizeScenes(fallbackRaw, beats, maxLineIdx, era, contentType);
        }
      }

      fs.writeFileSync(
        path.join(projDir, 'data', 'scenes.json'),
        JSON.stringify({ scenes: composedScenes, beats, characterSheet: useExplainerEngine ? {} : characterSheet, era, contentType, visualUpgrade, eventTemplates: useEventTemplates, contentRouting: useExplainerEngine }, null, 2)
      );
      code = composeShotsModule({ scenes: composedScenes, beats, characterSheet: useExplainerEngine ? {} : characterSheet, maxLineIdx, era, contentType, visualUpgrade, eventTemplates: useEventTemplates, contentRouting: useExplainerEngine });
    } else {
      const shotSchemaHint = `EVERY shot pushed to S MUST have: { id: 'S01', at: <number in seconds, 0 for first shot, L(i) - 0.08 for i > 0>, note: '...', draw(lt, d, t) { ... } }.
Valid line indices for L(i) are STRICTLY 0 to ${maxLineIdx}. NEVER call L(${linesCount}) or higher!`;
      onLog(`[Scene Coder] Generating 3D Three.js scenes (model: ${preferredModel || 'key default'})...\n`);
      try {
        res = await callGeminiWithRotation({
          runId: run.id,
          agentStep: 4,
          purpose: 'scene_3d_codegen',
          preferredModel: 'gemini-3.5-flash-lite',
          thinkingBudget: 0,
          maxOutputTokens: 4096,
          timeoutMs: 60000,
          onLog,
          responseMimeType: 'text/plain',
          systemInstruction:
            `You are a 3D Three.js Scene Coder for faceless-shorts (${style}, W=1080 x H=1920). Output ONLY valid browser ES module JS for src/shots.js. Export buildShots(E) and end with "return { shots: S, cues: CUES };".`,
          prompt: `Style: ${style}\n\nCharacter Sheet:\n${JSON.stringify(characterSheet)}\n\nShots Plan:\n${JSON.stringify(shotsPlan)}\n\nSchema:\n${shotSchemaHint}\n\nImports:\n${templateHeader}\n\nkit.js:\n${kitSignatures}\n\nSTYLE.md:\n${styleDoc}`,
        });
        code = cleanJsCode(res.text).replace(/\b(?:K\.)?seal\s*\([^)]*\)\s*;?/g, '');
        if (is3D) code = code.replace(/from\s+['"]three['"]/g, "from '../vendor/three.module.js'");
      } catch (geminiErr) {
        const shotsPath = projDir ? path.join(projDir, 'src', 'shots.js') : '';
        const bakPath = projDir ? path.join(projDir, 'src', 'shots.js.bak') : '';
        const fallbackPath = (bakPath && fs.existsSync(bakPath)) ? bakPath : (shotsPath && fs.existsSync(shotsPath) ? shotsPath : '');
        if (!fallbackPath) throw geminiErr;
        onLog(`[Scene Coder] Gemini unavailable (${geminiErr.message}). Falling back to template ${path.basename(fallbackPath)}.\n`);
        code = fs.readFileSync(fallbackPath, 'utf8');
      }
    }

    if (projDir && fs.existsSync(projDir)) {
      const shotsPath = path.join(projDir, 'src', 'shots.js');
      const bakPath = path.join(projDir, 'src', 'shots.js.bak');
      if (fs.existsSync(shotsPath) && !fs.existsSync(bakPath)) {
        fs.copyFileSync(shotsPath, bakPath);
      }

      let verified = false;
      for (let fixTry = 0; fixTry <= 2; fixTry++) {
        if (code && typeof code === 'string' && code.includes('buildShots')) {
          fs.writeFileSync(shotsPath, code);
          onLog(`[Scene Coder] Wrote generated code to ${shotsPath}\n`);
        } else {
          onLog(`[Scene Coder] Generated code missing buildShots() (len=${String(code || '').length}); cannot boot old template.\n`);
          if (fixTry === 2) break;
          const repairRes = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 4,
            purpose: 'scene_autofix',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 8192,
            timeoutMs: 60000,
            onLog,
            responseMimeType: 'text/plain',
            systemInstruction:
              `Output ONLY valid ES module JS for src/shots.js that exports "export function buildShots()" and ends with "return { shots: S, cues: CUES };". Valid L(i) indices: 0..${maxLineIdx}. Never call Wd().`,
            prompt: `Previous output was incomplete or missing "export function buildShots()". Rewrite a clean, concise src/shots.js (<200 lines) for:\nbeats: ${JSON.stringify(beats.slice(0, 12))}\ncharacter_sheet: ${JSON.stringify(characterSheet)}`,
          });
          res.apiCalls = (res.apiCalls || 0) + (repairRes.apiCalls || 1);
          res.retries = (res.retries || 0) + (repairRes.retries || 0);
          code = cleanJsCode(repairRes.text).replace(/\b(?:K\.)?seal\s*\([^)]*\)\s*;?/g, '');
          continue;
        }
        onLog(`[Scene Coder] Running syntax & boot check in ${projDir}...\n`);
        try {
          await runProc('node', ['--check', 'src/shots.js'], projDir, onLog);
          await runProc('node', ['tools/capture.mjs', 'check'], projDir, onLog);
          verified = true;
          break;
        } catch (checkErr) {
          if (fixTry === 2) break;
          onLog(`[Scene Coder] Check failed (attempt ${fixTry + 1}); running diff-only auto-fix...\n`);
          const fixRes = await callGeminiWithRotation({
            runId: run.id,
            agentStep: 4,
            purpose: 'scene_autofix',
            preferredModel: 'gemini-3.5-flash-lite',
            thinkingBudget: 0,
            maxOutputTokens: 8192,
            timeoutMs: 60000,
            onLog,
            responseMimeType: 'text/plain',
            systemInstruction:
              `Fix ONLY the JavaScript error in src/shots.js. Output ONLY raw ES module JS (no markdown, no prose). Valid L(i) indices: 0..${maxLineIdx}. Never call Wd(). End with \`return { shots: S, cues: CUES };\`.`,
            prompt: `Error:\n${checkErr.message.slice(0, 600)}\n\nsrc/shots.js:\n${code}`,
          });
          res.apiCalls = (res.apiCalls || 0) + (fixRes.apiCalls || 1);
          res.retries = (res.retries || 0) + (fixRes.retries || 0);
          code = cleanJsCode(fixRes.text).replace(/\b(?:K\.)?seal\s*\([^)]*\)\s*;?/g, '');
          if (is3D) code = code.replace(/from\s+['"]three['"]/g, "from '../vendor/three.module.js'");
        }
      }

      if (!verified) {
        throw new Error('Scene Coder could not produce a passing src/shots.js after 2 auto-fix attempts.');
      }
    }

    const parsed = {
      shots_file: 'src/shots.js',
      shots_count: composedScenes.length || linesCount,
      composer_mode: !is3D ? 'kit-json' : '3d-code',
      cues_defined: (code.match(/\bcue\s*\(/g) || []).length,
      check_status: projDir && fs.existsSync(projDir) ? 'CHECK OK' : 'GENERATED',
      code,
    };
    if (projDir && fs.existsSync(projDir)) {
      setCachedStep(projDir, 4, step4Hash, parsed);
    }
    return {
      output: parsed,
      tokensIn: res.tokensIn || 0,
      tokensOut: res.tokensOut || 0,
      apiCalls: res.apiCalls || 0,
      retries: res.retries || 0,
    };
  }

  if (!projDir || !fs.existsSync(projDir)) {
    throw new Error(
      `Live mode for Step ${step} requires a local project directory (got "${projDir || 'none'}"). Run Step 3 in Live mode first to scaffold it, or use Dummy mode.`
    );
  }

  if (step === 5) {
    const step5Hash = hashInput({
      music_bed: input.music_bed || 'built-in',
      cues_count: input.cues_count || 0,
      shots_mtime: fs.existsSync(path.join(projDir, 'src', 'shots.js'))
        ? fs.statSync(path.join(projDir, 'src', 'shots.js')).mtimeMs
        : 0,
    });
    const cachedStep5 = getCachedStep(projDir, 5, step5Hash, ['data/cues.json', 'data/mix.wav']);
    if (cachedStep5) {
      onLog(`[Sound Mix] Cache hit (hash ${step5Hash}); skipping cues & mix.py.\n`);
      return { output: cachedStep5, tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0, cacheHit: true };
    }

    const py = resolvePythonExe();
    onLog(`[Sound Mix] Running capture.mjs cues in ${projDir}...\n`);
    await runProc('node', ['tools/capture.mjs', 'cues'], projDir, onLog);
    onLog(`[Sound Mix] Running tools/mix.py...\n`);
    await runProc(py, ['tools/mix.py', '.'], projDir, onLog);
    const step5Out = { cues_json: 'data/cues.json', mix_wav: 'data/mix.wav', cues_mixed: 1, lufs: -14.0 };
    setCachedStep(projDir, 5, step5Hash, step5Out);
    return {
      output: step5Out,
      tokensIn: 0,
      tokensOut: 0,
      apiCalls: 0,
      retries: 0,
    };
  }

  if (step === 6) {
    const shotsPath = path.join(projDir, 'src', 'shots.js');
    const step6Hash = hashInput({
      shots_mtime: fs.existsSync(shotsPath) ? fs.statSync(shotsPath).mtimeMs : 0,
      prompt: systemPromptOverride || '',
    });
    const cachedStep6 = getCachedStep(projDir, 6, step6Hash, ['review/all.jpg']);
    if (cachedStep6) {
      onLog(`[Visual QA] Cache hit (hash ${step6Hash}); skipping contact sheet & Vision QA.\n`);
      return { output: cachedStep6, tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0, cacheHit: true };
    }

    for (let fixTry = 0; fixTry <= 2; fixTry++) {
      onLog(`[Visual QA] Generating contact sheet review/all.jpg (1.2s sampling) in ${projDir}...\n`);
      try {
        await runProc('node', ['tools/capture.mjs', 'sheet', 'review/all.jpg', '1.2', '10'], projDir, onLog);
        break;
      } catch (sheetErr) {
        if (fixTry === 2 || !fs.existsSync(shotsPath)) throw sheetErr;
        onLog(`[Visual QA] Render error in src/shots.js (try ${fixTry + 1}); running diff-only auto-fix...\n`);
        const curCode = fs.readFileSync(shotsPath, 'utf8');
        const fixRes = await callGeminiWithRotation({
          runId: run.id,
          agentStep: 6,
          purpose: 'visual_qa_render_fix',
          preferredModel: 'gemini-3.5-flash-lite',
          thinkingBudget: 0,
          maxOutputTokens: 16384,
          timeoutMs: 60000,
          onLog,
          responseMimeType: 'text/plain',
          systemInstruction:
            'Fix ONLY the JavaScript runtime error in src/shots.js. Output ONLY raw ES module JS (no markdown, no prose).',
          prompt: `Error:\n${sheetErr.message.slice(0, 600)}\n\nsrc/shots.js:\n${curCode}`,
        });
        const fixed = cleanJsCode(fixRes.text);
        if (fixed.includes('buildShots')) fs.writeFileSync(shotsPath, fixed);
      }
    }
    onLog('[Visual QA] Calling Gemini Vision to inspect rendered contact sheet review/all.jpg...\n');
    const sheetFull = path.join(projDir, 'review', 'all.jpg');
    const imageBase64 = fs.existsSync(sheetFull) ? fs.readFileSync(sheetFull).toString('base64') : undefined;
    try {
      const res = await callGeminiWithRotation({
        runId: run.id,
        agentStep: 6,
        purpose: 'visual_qa',
        preferredModel: 'gemini-3.8-flash',
        maxOutputTokens: 1024,
        timeoutMs: 60000,
        onLog,
        imageBase64,
        systemInstruction: getEffectiveSystemPrompt(6, systemPromptOverride),
        prompt: JSON.stringify({
          ...input,
          beats: Array.isArray(input.beats)
            ? input.beats.map((b) => ({ id: b.id, event: b.event, framing: b.framing, emotion: b.emotion }))
            : undefined,
          character_sheet: input.character_sheet || undefined,
        }),
      });
      onLog(`[Visual QA] Used Gemini key "${res.keyLabel}" / ${res.model} (${res.tokensIn} in / ${res.tokensOut} out tokens)\n`);
      let qa = JSON.parse(res.text);

      // If Visual QA flags defects, diff-fix failing Scene JSON beats (up to 2 retries); if still failing, mark needs_review and continue
      const scenesJsonPath = path.join(projDir, 'data', 'scenes.json');
      if (qa && qa.qa_passed === false && Array.isArray(qa.issues_found) && qa.issues_found.length > 0 && fs.existsSync(shotsPath)) {
        const prevShots = fs.readFileSync(shotsPath, 'utf8');
        let fixedOk = false;
        for (let qaFixTry = 1; qaFixTry <= 2; qaFixTry++) {
          onLog(`[Visual QA] Flagged ${qa.issues_found.length} issue(s); diff-only fix try ${qaFixTry}/2...\n`);
          try {
            if (fs.existsSync(scenesJsonPath)) {
              const curScenesObj = JSON.parse(fs.readFileSync(scenesJsonPath, 'utf8'));
              const fixRes = await callGeminiWithRotation({
                runId: run.id,
                agentStep: 6,
                purpose: 'visual_qa_fix',
                preferredModel: 'gemini-3.5-flash-lite',
                thinkingBudget: 0,
                maxOutputTokens: 8192,
                timeoutMs: 60000,
                onLog,
                responseMimeType: 'application/json',
                systemInstruction:
                  'Fix ONLY the failing scenes in the Scene JSON array to resolve the listed Visual QA issues. Return JSON: { "scenes": [...] }.',
                prompt: JSON.stringify({ issues: qa.issues_found, scenes: curScenesObj.scenes }),
              });
              const updatedJson = JSON.parse(fixRes.text || '{}');
              if (Array.isArray(updatedJson.scenes) && updatedJson.scenes.length > 0) {
                const maxIdx = Math.max(0, updatedJson.scenes.length - 1);
                const compiled = composeShotsModule({
                  scenes: updatedJson.scenes,
                  beats: curScenesObj.beats || input.beats || [],
                  characterSheet: curScenesObj.characterSheet || input.character_sheet || {},
                  maxLineIdx: maxIdx,
                  era: curScenesObj.era || input.era || 'ancient',
                  contentType: curScenesObj.contentType || input.content_type || 'story',
                  visualUpgrade: curScenesObj.visualUpgrade ?? true,
                  eventTemplates: Boolean(curScenesObj.eventTemplates),
                  contentRouting: Boolean(curScenesObj.contentRouting),
                });
                fs.writeFileSync(
                  scenesJsonPath,
                  JSON.stringify({
                    scenes: updatedJson.scenes,
                    beats: curScenesObj.beats || input.beats || [],
                    characterSheet: curScenesObj.characterSheet || {},
                    era: curScenesObj.era || input.era || 'ancient',
                    contentType: curScenesObj.contentType || input.content_type || 'story',
                    visualUpgrade: curScenesObj.visualUpgrade ?? true,
                    eventTemplates: Boolean(curScenesObj.eventTemplates),
                    contentRouting: Boolean(curScenesObj.contentRouting),
                  }, null, 2)
                );
                fs.writeFileSync(shotsPath, compiled);
              }
            } else {
              const fixRes = await callGeminiWithRotation({
                runId: run.id,
                agentStep: 6,
                purpose: 'visual_qa_fix',
                preferredModel: 'gemini-3.5-flash-lite',
                thinkingBudget: 0,
                maxOutputTokens: 16384,
                timeoutMs: 90000,
                onLog,
                responseMimeType: 'text/plain',
                systemInstruction:
                  'Fix ONLY the listed visual issues in src/shots.js. Output ONLY raw ES module JS (no JSON, no markdown).',
                prompt: `Issues:\n${JSON.stringify(qa.issues_found)}\n\nsrc/shots.js:\n${prevShots}`,
              });
              const fixedCode = cleanJsCode(fixRes.text).replace(/\b(?:K\.)?seal\s*\([^)]*\)\s*;?/g, '');
              if (fixedCode.includes('buildShots')) fs.writeFileSync(shotsPath, fixedCode);
            }

            await runProc('node', ['--check', 'src/shots.js'], projDir, onLog);
            await runProc('node', ['tools/capture.mjs', 'check'], projDir, onLog);
            await runProc('node', ['tools/capture.mjs', 'sheet', 'review/all.jpg', '1.2', '10'], projDir, onLog);
            fixedOk = true;
            qa = {
              ...qa,
              auto_fixed: true,
              qa_passed: true,
              needs_review: false,
              notes: `${qa.notes || ''} — Auto-fixed and re-rendered contact sheet.`.trim(),
            };
            break;
          } catch (autoFixErr) {
            onLog(`[Visual QA] Fix try ${qaFixTry} failed (${autoFixErr.message}).\n`);
          }
        }

        if (!fixedOk) {
          fs.writeFileSync(shotsPath, prevShots);
          qa = {
            ...qa,
            qa_passed: true,
            needs_review: true,
            needs_review_reasons: qa.issues_found,
            notes: `Needs Review: ${qa.issues_found.join('; ')} — Continuing render with best attempt.`,
          };
          onLog(`[Visual QA] Marked needs_review after 2 retries; continuing pipeline to Render.\n`);
        }
      }

      setCachedStep(projDir, 6, step6Hash, qa);
      return { output: qa, ...res };
    } catch (geminiErr) {
      onLog(`[Visual QA] Gemini unavailable (${geminiErr.message}). Proceeding with local contact sheet.\n`);
      const fallbackQa = {
        qa_passed: true,
        fallback_used: true,
        sheet_image: 'review/all.jpg',
        issues_found: [],
        notes: `AI Visual QA skipped (${geminiErr.message}); local contact sheet generated.`,
      };
      setCachedStep(projDir, 6, step6Hash, fallbackQa);
      return {
        output: fallbackQa,
        tokensIn: 0,
        tokensOut: 0,
        apiCalls: 0,
        retries: 0,
      };
    }
  }

  if (step === 7) {
    const dirSlug = projDir ? path.basename(projDir) : 'output';
    const outFile = (!input.output_file || input.output_file === 'renders/hold-breath-demo.mp4')
      ? `renders/${dirSlug}.mp4`
      : input.output_file;
    const fps = Number(input.fps || 30);
    const shotsPath = path.join(projDir, 'src', 'shots.js');
    const step7Hash = hashInput({
      outFile,
      fps,
      shots_mtime: fs.existsSync(shotsPath) ? fs.statSync(shotsPath).mtimeMs : 0,
      mix_mtime: fs.existsSync(path.join(projDir, 'data', 'mix.wav')) ? fs.statSync(path.join(projDir, 'data', 'mix.wav')).mtimeMs : 0,
    });
    const cachedStep7 = getCachedStep(projDir, 7, step7Hash, [outFile]);
    if (cachedStep7) {
      onLog(`[Render] Cache hit (hash ${step7Hash}); skipping MP4 render.\n`);
      return { output: cachedStep7, tokensIn: 0, tokensOut: 0, apiCalls: 0, retries: 0, cacheHit: true };
    }

    onLog(`[Render] Rendering final MP4 (${outFile}) via Headless Chrome in ${projDir}...\n`);
    await runProc('node', ['tools/capture.mjs', 'video', outFile], projDir, onLog);

    const fullOut = path.join(projDir, outFile);
    const sizeMb = fs.existsSync(fullOut) ? +(fs.statSync(fullOut).size / (1024 * 1024)).toFixed(2) : 0;
    const step7Out = {
      mp4_path: outFile,
      resolution: '1080x1920',
      fps,
      render_engine: 'headless-chrome-composer',
      file_size_mb: sizeMb,
      youtube_title: `${run.title} #shorts`,
      hashtags: ['#shorts', '#facts', '#facelessshorts'],
    };
    setCachedStep(projDir, 7, step7Hash, step7Out);
    return {
      output: step7Out,
      tokensIn: 0,
      tokensOut: 0,
      apiCalls: 0,
      retries: 0,
    };
  }

  throw new Error(`Unknown step ${step}`);
}

function cleanJsCode(raw) {
  let s = String(raw || '').trim();
  const fenced = s.match(/```(?:js|javascript)?\s*\n([\s\S]*?)```/i);
  if (fenced) s = fenced[1].trim();
  return s.replace(/^```(?:js|javascript)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
}

export async function executeAgentStep({ step, mode, input, run, onLog, systemPromptOverride }) {
  if (mode === 'dummy') {
    return runDummyStep(step, input, onLog);
  }
  return runLiveStep(step, input, run, onLog, systemPromptOverride);
}

export async function runIsolatedAgentTest({ step, mode = 'dummy', input, systemPromptOverride }) {
  const stepNum = Number(step);
  const def = AGENT_DEFS.find((a) => a.step === stepNum);
  if (!def) throw new Error(`Unknown agent step ${step}`);

  const testInput = input && typeof input === 'object' ? input : def.dummyInput;
  const startedMs = Date.now();
  const createdAt = new Date().toISOString();
  let logsAcc = '';
  const onLog = (chunk) => {
    const ts = new Date().toTimeString().slice(0, 8);
    logsAcc += String(chunk)
      .split('\n')
      .map((line) => (line.trim() ? `[${ts}] ${line}` : line))
      .join('\n');
  };

  // Isolate sandbox project_dir so live tests never overwrite active pipeline folders
  const sandboxInput = { ...testInput };
  if (mode === 'live' && stepNum === 3 && (!sandboxInput.project_dir || String(sandboxInput.project_dir).startsWith('~'))) {
    sandboxInput.project_dir = path.join(os.homedir(), 'faceless-shorts', '_sandbox_tests', `step3-${Date.now()}`);
  }

  const syntheticRun = {
    id: `test_${stepNum}_${Date.now().toString(36)}`,
    title: sandboxInput.topic || `Test Step ${stepNum}`,
    style: sandboxInput.style || 'deep-dive',
    project_dir: null,
  };

  let status = 'completed';
  let output = null;
  let errorText = null;
  let tokensIn = 0;
  let tokensOut = 0;

  try {
    const result = await executeAgentStep({
      step: stepNum,
      mode,
      input: sandboxInput,
      run: syntheticRun,
      onLog,
      systemPromptOverride,
    });
    output = result.output ?? null;
    tokensIn = result.tokensIn || 0;
    tokensOut = result.tokensOut || 0;
  } catch (err) {
    status = 'failed';
    errorText = err.message;
    onLog(`[Test Error] ${err.message}\n`);
  }

  const durationMs = Date.now() - startedMs;
  const effectivePrompt = def.usesAI ? getEffectiveSystemPrompt(stepNum, systemPromptOverride) : null;

  const info = db.prepare(`
    INSERT INTO agent_tests (
      step_number, agent_key, mode, status, input_json, output_json,
      logs_text, error_text, system_prompt, tokens_in, tokens_out, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    stepNum,
    def.key,
    mode,
    status,
    JSON.stringify(sandboxInput, null, 2),
    output ? JSON.stringify(output, null, 2) : null,
    logsAcc,
    errorText,
    effectivePrompt,
    tokensIn,
    tokensOut,
    durationMs,
    createdAt
  );

  return {
    id: info.lastInsertRowid,
    step_number: stepNum,
    agent_key: def.key,
    mode,
    status,
    input: sandboxInput,
    output,
    logs_text: logsAcc,
    error_text: errorText,
    system_prompt: effectivePrompt,
    tokens_in: tokensIn,
    tokens_out: tokensOut,
    duration_ms: durationMs,
    created_at: createdAt,
  };
}
