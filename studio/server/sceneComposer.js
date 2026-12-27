import fs from 'node:fs';
import path from 'node:path';
import { COMPOSER_KIT_SOURCE } from './composerKitTemplate.js';
import { KIT_DETAIL_SOURCE } from './kitDetailTemplate.js';
import { EVENTS_KIT_SOURCE } from './eventsKitTemplate.js';
import { EXPLAINER_KIT_SOURCE } from './explainerKitTemplate.js';
import { buildSvgKitSource } from './svgKitTemplate.js';

export const EXPLAINER_BEAT_TYPES = [
  'hook_question',
  'timeline_marker',
  'body_diagram',
  'cause_effect',
  'counter',
  'comparison',
  'warning_card',
  'symbol_metaphor',
  'takeaway',
];

export const EXPLAINER_VISUAL_TYPES = [
  'body_diagram',
  'clock',
  'timeline',
  'counter',
  'chart',
  'comparison',
  'labeled_diagram',
  'icon_scene',
  'warning_card',
  'cause_effect_arrow',
];

export const EXPLAINER_ORGANS = [
  'brain', 'heart', 'eye', 'lungs', 'stomach', 'bones', 'blood_vessels', 'muscle', 'skin', 'gut',
];

export const EXPLAINER_BACKDROPS = ['solid', 'gradient', 'room', 'lab'];
export const STORY_FORBIDDEN_RE = /\b(villain|hero|monster|phantom|demon|throne|prison|cradle|chains|palace|temple|village|chains_breaking|sky_beam|falling_crown)\b/i;

export const EVENT_TYPES = [
  'prophecy_voice',
  'imprisonment',
  'shadow_over_cradle',
  'baby_escape_river',
  'miracle_birth',
  'childhood_village',
  'monster_attack',
  'hero_defeats_monster',
  'journey',
  'confrontation',
  'duel_clash',
  'villain_falls',
  'liberation',
  'celebration_peace',
  'chase',
  'feast',
  'betrayal',
  'storm',
  'speech_to_crowd',
  'discovery',
  'farewell',
];

export const CAST_ROLES = ['hero', 'villain', 'parent', 'baby', 'child', 'elder', 'soldier', 'monster', 'crowd'];
export const PAYOFF_EVENTS = new Set(['villain_falls', 'hero_defeats_monster']);

export const KIT_REGISTRY = {
  backgrounds: ['palace', 'prison', 'river', 'village', 'forest', 'temple', 'market', 'battlefield', 'city', 'lab'],
  props: [
    'cradle_shadow', 'basket_boat', 'chains_breaking', 'falling_crown', 'sky_beam',
    'cradle', 'basket', 'throne', 'chains', 'bars', 'pot', 'boat', 'flute',
    'cattle', 'lightning', 'sword', 'spear', 'mace', 'scroll',
  ],
  effects: ['dust', 'sparkle', 'rain', 'fireflies'],
  poses: [
    'idle', 'walk', 'run', 'jump', 'point', 'fight', 'fall', 'cry', 'pray',
    'hold', 'hold-baby', 'carry', 'carry-basket', 'sit', 'crouch', 'kneel',
    'bow', 'embrace', 'shield', 'throw', 'grab', 'push', 'stagger',
  ],
  expressions: ['happy', 'sad', 'angry', 'fear', 'surprise', 'surprised', 'determination', 'determined', 'relief', 'worry'],
  visual_types: ['scene', 'diagram', 'map', 'chart', 'timeline', 'counter'],
};

const HIGH_EMOTION_RE = /fear|anger|angry|sad|cry|relief|shock|surpris|terror|despair|grief/i;
const CAMERA_MOVES = ['push-in', 'pan-right', 'pull-out', 'pan-left', 'low-angle', 'high-angle', 'whip'];

function nearestAllowed(val, list, fallback) {
  const low = String(val || '').toLowerCase().trim();
  if (list.includes(low)) return low;
  const hit = list.find((item) => low.includes(item) || item.includes(low));
  return hit || fallback;
}

export function validateScenesAgainstRegistry(scenes, contentType = 'story') {
  const unknownIds = [];
  const sanitized = (Array.isArray(scenes) ? scenes : []).map((sc) => {
    const s = { ...(sc || {}) };

    if (!KIT_REGISTRY.backgrounds.includes(String(s.background || '').toLowerCase())) {
      if (s.background) unknownIds.push(`bg:${s.background}`);
      s.background = nearestAllowed(s.background, KIT_REGISTRY.backgrounds, 'palace');
    } else {
      s.background = String(s.background).toLowerCase();
    }

    if (contentType === 'story' && ['map', 'diagram', 'timeline'].includes(s.visual_type)) {
      s.visual_type = 'scene';
    } else if (!KIT_REGISTRY.visual_types.includes(s.visual_type)) {
      if (s.visual_type) unknownIds.push(`visual_type:${s.visual_type}`);
      s.visual_type = 'scene';
    }

    s.props = (Array.isArray(s.props) ? s.props : []).map((pr) => {
      const pid = String(pr?.id || '').toLowerCase();
      if (!KIT_REGISTRY.props.includes(pid)) {
        if (pid) unknownIds.push(`prop:${pid}`);
        return { ...pr, id: nearestAllowed(pid, KIT_REGISTRY.props, 'scroll') };
      }
      return { ...pr, id: pid };
    });

    s.effects = (Array.isArray(s.effects) ? s.effects : ['dust']).map((ef) => {
      const eid = String(ef || '').toLowerCase();
      if (!KIT_REGISTRY.effects.includes(eid)) {
        unknownIds.push(`effect:${eid}`);
        return nearestAllowed(eid, KIT_REGISTRY.effects, 'dust');
      }
      return eid;
    });

    s.characters = (Array.isArray(s.characters) ? s.characters : []).map((ch) => {
      const pose = String(ch?.pose || 'idle').toLowerCase();
      const expr = String(ch?.expression || 'determined').toLowerCase();
      if (!KIT_REGISTRY.poses.includes(pose)) unknownIds.push(`pose:${pose}`);
      if (!KIT_REGISTRY.expressions.includes(expr)) unknownIds.push(`expr:${expr}`);
      return {
        ...ch,
        pose: nearestAllowed(pose, KIT_REGISTRY.poses, 'idle'),
        expression: nearestAllowed(expr, KIT_REGISTRY.expressions, 'determined'),
      };
    });

    // Apply action_target receiver reaction automatically
    for (const actor of s.characters) {
      if (actor.action_target && ['fight', 'push', 'throw', 'grab'].includes(actor.pose)) {
        const target = s.characters.find((c) => c.id === actor.action_target);
        if (target && !['fall', 'stagger', 'cry'].includes(target.pose)) {
          target.pose = actor.pose === 'fight' ? 'stagger' : 'fall';
          target.expression = 'fear';
        }
      }
    }

    return s;
  });

  return { sanitized, unknownIds: [...new Set(unknownIds)] };
}

export function runProgrammaticSceneQA(scenes, beats = [], contentType = 'story') {
  const issues = [];
  const failingBeatIds = new Set();

  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const beat = beats.find((b) => b.id === s.beat_id) || beats[i];

    if (contentType === 'story' && ['map', 'diagram', 'timeline'].includes(s.visual_type)) {
      issues.push(`Beat ${s.beat_id}: story topic cannot use visual_type "${s.visual_type}".`);
      failingBeatIds.add(s.beat_id);
    }

    if (beat && Array.isArray(beat.subjects) && beat.subjects.length > 0) {
      const present = new Set([
        ...(s.characters || []).map((c) => String(c.id || '').toLowerCase()),
        ...(s.props || []).map((p) => String(p.id || '').toLowerCase()),
      ]);
      for (const subj of beat.subjects) {
        const low = String(subj).toLowerCase();
        const found = [...present].some((p) => p.includes(low) || low.includes(p));
        if (!found) {
          issues.push(`Beat ${s.beat_id}: missing required subject "${subj}" in scene.`);
          failingBeatIds.add(s.beat_id);
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    failingBeatIds: [...failingBeatIds],
  };
}

export function installComposerKit(projDir) {
  const coreDir = path.join(projDir, 'src', 'core');
  fs.mkdirSync(coreDir, { recursive: true });
  fs.writeFileSync(path.join(coreDir, 'composerKit.js'), COMPOSER_KIT_SOURCE);
  fs.writeFileSync(path.join(coreDir, 'kit.detail.js'), KIT_DETAIL_SOURCE);
  fs.writeFileSync(path.join(coreDir, 'events.js'), EVENTS_KIT_SOURCE);
  fs.writeFileSync(path.join(coreDir, 'explainerKit.js'), EXPLAINER_KIT_SOURCE);
  fs.writeFileSync(path.join(coreDir, 'svgKit.js'), buildSvgKitSource());
}

export function validateExplainerScenes(scenes, beats = [], targetSeconds = 35) {
  const issues = [];
  const unknownIds = [];
  let lastTimelineNum = -Infinity;

  const sanitized = (Array.isArray(scenes) ? scenes : []).map((sc, i) => {
    const beat = beats.find((b) => b.id === sc?.beat_id) || beats[i] || {};
    const rawVt = String(sc?.visual_type || beat.visual_type || 'body_diagram').toLowerCase().trim();
    const visual_type = EXPLAINER_VISUAL_TYPES.includes(rawVt)
      ? rawVt
      : nearestAllowed(rawVt, EXPLAINER_VISUAL_TYPES, 'body_diagram');
    if (rawVt && !EXPLAINER_VISUAL_TYPES.includes(rawVt)) unknownIds.push(`visual_type:${rawVt}`);

    const rawBg = String(sc?.backdrop || 'gradient').toLowerCase().trim();
    const backdrop = EXPLAINER_BACKDROPS.includes(rawBg) ? rawBg : 'gradient';
    if (STORY_FORBIDDEN_RE.test(rawBg)) unknownIds.push(`forbidden_bg:${rawBg}`);

    let subject = String(sc?.subject || beat.subject || 'brain').trim();
    if (STORY_FORBIDDEN_RE.test(subject)) {
      unknownIds.push(`forbidden_subject:${subject}`);
      subject = 'brain';
    }
    if (visual_type === 'body_diagram') {
      const lowSub = subject.toLowerCase();
      if (!EXPLAINER_ORGANS.includes(lowSub)) {
        const near = nearestAllowed(lowSub, EXPLAINER_ORGANS, 'brain');
        if (lowSub && !EXPLAINER_ORGANS.includes(lowSub)) unknownIds.push(`organ:${subject}`);
        subject = near;
      } else {
        subject = lowSub;
      }
    }

    const label = String(sc?.label || beat.label || subject).slice(0, 36);
    const val = sc?.value ?? beat.value ?? (String(label).match(/\d+/)?.[0] ? Number(String(label).match(/\d+/)[0]) : 0);
    const unit = String(sc?.unit || beat.unit || '');

    if ((visual_type === 'clock' || visual_type === 'timeline') && Number(val) > 0) {
      if (Number(val) < lastTimelineNum) {
        issues.push(`Beat ${sc?.beat_id || i + 1}: timeline value ${val} is out of order (< ${lastTimelineNum}).`);
      }
      lastTimelineNum = Number(val);
    }

    if (STORY_FORBIDDEN_RE.test(JSON.stringify(sc || {}))) {
      issues.push(`Beat ${sc?.beat_id || i + 1}: story role/prop found in explainer scene.`);
    }

    return {
      beat_id: sc?.beat_id || beat.id || i + 1,
      visual_type,
      subject,
      label,
      value: Number(val) || 0,
      unit,
      items: Array.isArray(sc?.items) ? sc.items : (Array.isArray(beat.items) ? beat.items : []),
      backdrop,
      camera_style: CAMERA_MOVES.includes(sc?.camera_style) ? sc.camera_style : CAMERA_MOVES[i % CAMERA_MOVES.length],
    };
  });

  const totalDur = (beats || []).reduce((s, b) => s + Number(b.seconds || 0), 0);
  if (targetSeconds > 0 && totalDur > 0 && Math.abs(totalDur - targetSeconds) > 3.5) {
    issues.push(`Total beat duration ${totalDur.toFixed(1)}s is outside target ${targetSeconds}s (+/-3s).`);
  }

  return { ok: issues.length === 0 && unknownIds.length === 0, issues, unknownIds: [...new Set(unknownIds)], sanitized };
}

export function validateEventScenes(scenes, beats = [], targetSeconds = 35, contentType = 'story') {
  const issues = [];
  const unknownIds = [];
  const sanitized = (Array.isArray(scenes) ? scenes : []).map((sc, i) => {
    const beat = beats.find((b) => b.id === sc?.beat_id) || beats[i] || {};
    const rawEvt = String(sc?.event_type || beat.event_type || 'journey').toLowerCase().trim();
    const event_type = EVENT_TYPES.includes(rawEvt) ? rawEvt : nearestAllowed(rawEvt, EVENT_TYPES, 'journey');
    if (rawEvt && !EVENT_TYPES.includes(rawEvt)) unknownIds.push(`event:${rawEvt}`);

    const rawLoc = String(sc?.location_variant || beat.location || '').toLowerCase().trim();
    const location_variant = !rawLoc
      ? ''
      : KIT_REGISTRY.backgrounds.includes(rawLoc)
        ? rawLoc
        : nearestAllowed(rawLoc, KIT_REGISTRY.backgrounds, '');

    const rawCam = String(sc?.camera_style || 'push-in').toLowerCase().trim();
    const camera_style = CAMERA_MOVES.includes(rawCam) ? rawCam : nearestAllowed(rawCam, CAMERA_MOVES, 'push-in');

    const cast_map = {};
    for (const [k, v] of Object.entries(sc?.cast_map || {})) {
      const role = String(k || '').toLowerCase().trim();
      if (CAST_ROLES.includes(role)) {
        cast_map[role] = v;
      } else {
        unknownIds.push(`role:${k}`);
      }
    }
    const requiredRoles = Array.isArray(beat.cast) ? beat.cast : [];
    for (const r of requiredRoles) {
      const rl = String(r || '').toLowerCase().trim();
      if (CAST_ROLES.includes(rl) && !cast_map[rl]) {
        cast_map[rl] = rl;
      }
    }

    return {
      beat_id: sc?.beat_id || beat.id || i + 1,
      event_type,
      cast_map,
      time_of_day: ['day', 'dusk', 'night'].includes(sc?.time_of_day) ? sc.time_of_day : 'day',
      location_variant,
      camera_style,
    };
  });

  if (contentType === 'story' && sanitized.length > 0 && !sanitized.some((s) => PAYOFF_EVENTS.has(s.event_type))) {
    issues.push('Story is missing a payoff event (villain_falls or hero_defeats_monster).');
  }

  for (let i = 1; i < sanitized.length; i++) {
    const prevSig = `${sanitized[i - 1].event_type}|${Object.keys(sanitized[i - 1].cast_map).sort().join(',')}`;
    const curSig = `${sanitized[i].event_type}|${Object.keys(sanitized[i].cast_map).sort().join(',')}`;
    if (prevSig === curSig) {
      issues.push(`Beat ${sanitized[i].beat_id}: consecutive duplicate event_type+cast (${sanitized[i].event_type}).`);
    }
  }

  const totalDur = (beats || []).reduce((s, b) => s + Number(b.seconds || 0), 0);
  if (targetSeconds > 0 && totalDur > 0 && Math.abs(totalDur - targetSeconds) > 2.5) {
    issues.push(`Total beat duration ${totalDur.toFixed(1)}s is outside target ${targetSeconds}s (+/-2s).`);
  }

  return { ok: issues.length === 0 && unknownIds.length === 0, issues, unknownIds: [...new Set(unknownIds)], sanitized };
}

function sceneSignature(s) {
  const chars = (s.characters || []).map((c) => `${c.id}:${c.pose}`).sort().join(',');
  return `${s.background}|${chars}|${s.visual_type}`;
}

export function normalizeScenes(rawScenes, beats = [], maxLineIdx = 0, era = 'ancient', contentType = 'story') {
  const { sanitized } = validateScenesAgainstRegistry(rawScenes, contentType);
  const out = [];

  for (let i = 0; i < sanitized.length; i++) {
    const s = sanitized[i] || {};
    const beat = beats.find((b) => b.id === s.beat_id) || beats[i] || {};
    const dur = Number(beat.seconds || s.seconds || 4.0);
    const highEmotion = HIGH_EMOTION_RE.test(beat.emotion || s.characters?.[0]?.expression || '');
    const isCloseUp = s.framing === 'close-up' || (beat.framing === 'close-up' && highEmotion);

    let base = {
      beat_id: s.beat_id || beat.id || i + 1,
      line_idx: Math.min(i, maxLineIdx),
      era: s.era || era,
      background: s.background || 'palace',
      time_of_day: s.time_of_day || 'day',
      framing: isCloseUp ? 'close-up' : (s.framing || beat.framing || 'medium'),
      characters: Array.isArray(s.characters) ? s.characters : [],
      props: Array.isArray(s.props) ? s.props : [],
      effects: Array.isArray(s.effects) ? s.effects : ['dust'],
      camera: s.camera || {
        move: CAMERA_MOVES[i % CAMERA_MOVES.length],
        zoom: isCloseUp ? 1.25 : 1.12,
      },
      lighting: s.lighting || 'warm',
      visual_type: s.visual_type || 'scene',
      label: s.label || '',
      value: s.value || 0,
      unit: s.unit || '',
      items: Array.isArray(s.items) ? s.items : [],
      sub_offset: 0,
      sub_scale: 1,
    };

    if (out.length > 0 && sceneSignature(out[out.length - 1]) === sceneSignature(base)) {
      base = {
        ...base,
        camera: { move: CAMERA_MOVES[(i + 1) % CAMERA_MOVES.length], zoom: base.framing === 'close-up' ? 1.28 : 1.18 },
        characters: base.characters.map((c, ci) => ({
          ...c,
          pose: c.pose === 'idle' ? 'point' : c.pose === 'walk' ? 'run' : 'idle',
          x: Math.min(0.8, Math.max(0.2, (c.x ?? 0.5) + (ci % 2 === 0 ? -0.06 : 0.06))),
        })),
      };
    }

    // Pacing rule: split any beat > 3.0s into 2-3 sub-shots with different camera/pose (no hold > 3s)
    const parts = dur > 5.5 ? 3 : dur > 3.0 ? 2 : 1;
    for (let k = 0; k < parts; k++) {
      out.push({
        ...base,
        sub_offset: k / parts,
        sub_scale: 1 / parts,
        camera: k === 0 ? base.camera : { move: CAMERA_MOVES[(i + k) % CAMERA_MOVES.length], zoom: 1.16 + k * 0.04 },
        characters: k === 0
          ? base.characters
          : base.characters.map((c) => ({
              ...c,
              pose: k === 1 && c.pose === 'walk' ? 'point' : c.pose,
              x: Math.min(0.82, Math.max(0.18, (c.x ?? 0.5) + (k % 2 === 1 ? 0.05 : -0.04))),
            })),
      });
    }
  }

  return out;
}

export function composeShotsModule({ scenes, beats = [], characterSheet = {}, maxLineIdx = 0, era = 'ancient', contentType = 'story', visualUpgrade = true, eventTemplates = false, contentRouting = false }) {
  if (contentRouting && (contentType === 'explainer' || contentType === 'news') && Array.isArray(scenes) && scenes.length > 0) {
    const expanded = [];
    const framings = ['wide', 'medium', 'close-up'];
    const cams = ['pull-out', 'push-in', 'pan-right'];
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const beat = beats.find((b) => b.id === sc.beat_id) || beats[i] || {};
      const dur = Number(beat.seconds || 4.0);
      const parts = dur > 5.5 ? 3 : dur > 3.0 ? 2 : 1;
      for (let k = 0; k < parts; k++) {
        expanded.push({
          ...sc,
          line_idx: Math.min(i, maxLineIdx),
          sub_offset: k / parts,
          sub_scale: 1 / parts,
          variant: k,
          framing: framings[k % framings.length],
          camera_style: cams[(i + k) % cams.length],
        });
      }
    }
    const expDataJson = JSON.stringify({ scenes: expanded }, null, 2);
    return `import { ctx, W, H } from './core/lib.js';
import { L, T } from './core/timing.js';
import { drawExplainerScene } from './core/explainerKit.js';

const COMPOSED = ${expDataJson};

export function buildShots() {
  const S = [];
  const CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut_ = (i) => (i === 0 ? 0 : L(Math.min(i, ${maxLineIdx})) - 0.08);

  COMPOSED.scenes.forEach((sc, idx) => {
    const baseAt = cut_(sc.line_idx);
    const nextAt = sc.line_idx < ${maxLineIdx} ? cut_(sc.line_idx + 1) : (T.dur || baseAt + 4.5);
    const at = sc.sub_offset > 0 ? baseAt + (nextAt - baseAt) * sc.sub_offset : baseAt;
    if (idx > 0) cue(at, 'whoosh');

    add({
      id: 'S' + String(idx + 1).padStart(2, '0'),
      at,
      note: 'Explainer ' + sc.visual_type + ' (' + sc.framing + ' v' + (sc.variant || 0) + ')',
      draw(lt, d, t) {
        drawExplainerScene(ctx, W, H, sc, { t, lt, d, variant: sc.variant || 0 });
      },
    });
  });

  return { shots: S, cues: CUES };
}
`;
  }

  if (eventTemplates && Array.isArray(scenes) && scenes.some((s) => s && s.event_type)) {
    const expanded = [];
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const beat = beats.find((b) => b.id === sc.beat_id) || beats[i] || {};
      const dur = Number(beat.seconds || 4.0);
      const parts = dur > 5.5 ? 3 : dur > 3.0 ? 2 : 1;
      for (let k = 0; k < parts; k++) {
        expanded.push({
          ...sc,
          line_idx: Math.min(i, maxLineIdx),
          sub_offset: k / parts,
          sub_scale: 1 / parts,
          variant: k, // 0 = wide, 1 = medium, 2 = close-up
        });
      }
    }
    const eventDataJson = JSON.stringify({ scenes: expanded, characterSheet, era, visualUpgrade }, null, 2);
    return `import { ctx, W, H } from './core/lib.js';
import { L, T } from './core/timing.js';
import { drawEvent } from './core/events.js';

const COMPOSED = ${eventDataJson};

export function buildShots() {
  const S = [];
  const CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut_ = (i) => (i === 0 ? 0 : L(Math.min(i, ${maxLineIdx})) - 0.08);

  COMPOSED.scenes.forEach((sc, idx) => {
    const baseAt = cut_(sc.line_idx);
    const nextAt = sc.line_idx < ${maxLineIdx} ? cut_(sc.line_idx + 1) : (T.dur || baseAt + 4.5);
    const at = sc.sub_offset > 0 ? baseAt + (nextAt - baseAt) * sc.sub_offset : baseAt;
    if (idx > 0) cue(at, 'whoosh');

    add({
      id: 'S' + String(idx + 1).padStart(2, '0'),
      at,
      note: 'Event ' + sc.event_type + ' (v' + (sc.variant || 0) + ')',
      draw(lt, d, t) {
        drawEvent(ctx, W, H, sc.event_type, sc.cast_map || {}, COMPOSED.characterSheet || {}, {
          t,
          lt,
          d,
          variant: sc.variant || 0,
          timeOfDay: sc.time_of_day || 'day',
          locationVariant: sc.location_variant || '',
          cameraStyle: sc.camera_style || 'push-in',
          era: COMPOSED.era || 'ancient',
          visualUpgrade: COMPOSED.visualUpgrade !== false,
        });
      },
    });
  });

  return { shots: S, cues: CUES };
}
`;
  }

  const normalized = normalizeScenes(scenes, beats, maxLineIdx, era, contentType);
  const dataJson = JSON.stringify({ scenes: normalized, characterSheet, era, visualUpgrade }, null, 2);

  if (!visualUpgrade) {
    return `import { ctx, W, H, clamp, eio } from './core/lib.js';
import { L, T } from './core/timing.js';
import { drawBackground, drawCharacter, drawProp, drawExplainer, drawEffectsAndLighting } from './core/composerKit.js';

const COMPOSED = ${dataJson};

export function buildShots() {
  const S = [];
  const CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut_ = (i) => (i === 0 ? 0 : L(Math.min(i, ${maxLineIdx})) - 0.08);

  COMPOSED.scenes.forEach((sc, idx) => {
    const baseAt = cut_(sc.line_idx);
    const nextAt = sc.line_idx < ${maxLineIdx} ? cut_(sc.line_idx + 1) : (T.dur || baseAt + 4.5);
    const at = sc.sub_offset > 0 ? baseAt + (nextAt - baseAt) * sc.sub_offset : baseAt;
    if (idx > 0) cue(at, 'whoosh');

    add({
      id: 'S' + String(idx + 1).padStart(2, '0'),
      at,
      note: 'Beat ' + sc.beat_id + ' (' + sc.framing + ')',
      draw(lt, d, t) {
        const p = eio(clamp(lt / Math.max(0.5, d), 0, 1));
        const cam = sc.camera || { move: 'push-in', zoom: 1.12 };
        const targetZoom = Number(cam.zoom || (sc.framing === 'close-up' ? 1.25 : 1.12));
        const z = cam.move === 'pull-out'
          ? targetZoom - (targetZoom - 1) * p
          : 1 + (targetZoom - 1) * p;
        const panX = cam.move === 'pan-left' ? -45 * p : cam.move === 'pan-right' ? 45 * p : 0;
        const hasImpact = (sc.characters || []).some((c) => c.pose === 'fight' || c.pose === 'fall');
        const shake = hasImpact && p >= 0.45 && p <= 0.65 ? Math.sin(t * 75) * 10 : 0;
        const focusY = sc.framing === 'close-up' ? H * 0.36 : H * 0.44;

        ctx.save();
        ctx.translate(W / 2 + panX + shake, focusY + shake * 0.5);
        ctx.scale(z, z);
        ctx.translate(-W / 2, -focusY);

        drawBackground(ctx, W, H, sc.background, sc.time_of_day, t, panX, sc.era || COMPOSED.era || 'ancient');
        (sc.props || []).forEach((pr) => drawProp(ctx, pr, t));
        (sc.characters || []).forEach((ch) => {
          const desc = COMPOSED.characterSheet?.[ch.id] || ch.id;
          drawCharacter(ctx, ch, desc, t, lt, d);
        });
        drawExplainer(ctx, W, H, sc, lt, d);

        ctx.restore();
        drawEffectsAndLighting(ctx, W, H, sc.effects, sc.lighting, t);
      },
    });
  });

  return { shots: S, cues: CUES };
}
`;
  }

  return `import { ctx, W, H, clamp, eio } from './core/lib.js';
import { L, T } from './core/timing.js';
import { drawBackground, drawCharacter, drawProp, drawExplainer, drawEffectsAndLighting } from './core/composerKit.js';
import { drawCharacterV2, drawCloseUpFaceV2, drawPropV2, drawPostProcessV2 } from './core/kit.detail.js';

const COMPOSED = ${dataJson};

export function buildShots() {
  const S = [];
  const CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut_ = (i) => (i === 0 ? 0 : L(Math.min(i, ${maxLineIdx})) - 0.08);

  COMPOSED.scenes.forEach((sc, idx) => {
    const baseAt = cut_(sc.line_idx);
    const nextAt = sc.line_idx < ${maxLineIdx} ? cut_(sc.line_idx + 1) : (T.dur || baseAt + 4.5);
    const at = sc.sub_offset > 0 ? baseAt + (nextAt - baseAt) * sc.sub_offset : baseAt;
    if (idx > 0) cue(at, 'whoosh');

    add({
      id: 'S' + String(idx + 1).padStart(2, '0'),
      at,
      note: 'Beat ' + sc.beat_id + ' (' + sc.framing + ' V2)',
      draw(lt, d, t) {
        const p = eio(clamp(lt / Math.max(0.5, d), 0, 1));
        const cam = sc.camera || { move: 'push-in', zoom: 1.12 };
        const targetZoom = Number(cam.zoom || (sc.framing === 'close-up' ? 1.22 : 1.14));
        const z = cam.move === 'pull-out'
          ? targetZoom - (targetZoom - 1) * p
          : 1 + (targetZoom - 1) * p;
        const panX = cam.move === 'pan-left' ? -45 * p : cam.move === 'pan-right' ? 45 * p : cam.move === 'whip' ? -90 * Math.pow(p, 3) : 0;
        const hasImpact = (sc.characters || []).some((c) => c.pose === 'fight' || c.pose === 'fall');
        const shake = hasImpact && p >= 0.45 && p <= 0.65 ? Math.sin(t * 75) * 11 : 0;
        const focusY = cam.move === 'low-angle' ? H * 0.52 : cam.move === 'high-angle' ? H * 0.34 : H * 0.44;

        ctx.save();
        ctx.translate(W / 2 + panX + shake, focusY + shake * 0.5);
        ctx.scale(z, z);
        ctx.translate(-W / 2, -focusY);

        drawBackground(ctx, W, H, sc.background, sc.time_of_day, t, panX, sc.era || COMPOSED.era || 'ancient');

        try {
          (sc.props || []).forEach((pr) => drawPropV2(ctx, pr, t));
          if (sc.framing === 'close-up' && (sc.characters || []).length > 0 && sc.visual_type === 'scene') {
            const lead = sc.characters[0];
            const desc = COMPOSED.characterSheet?.[lead.id] || lead.id;
            drawCloseUpFaceV2(ctx, W, H, lead, desc, t);
          } else {
            (sc.characters || []).forEach((ch) => {
              const desc = COMPOSED.characterSheet?.[ch.id] || ch.id;
              drawCharacterV2(ctx, ch, desc, t, lt, d);
            });
          }
          drawExplainer(ctx, W, H, sc, lt, d);
          ctx.restore();
          drawPostProcessV2(ctx, W, H, sc.effects, sc.lighting, t);
        } catch (_v2Err) {
          (sc.props || []).forEach((pr) => drawProp(ctx, pr, t));
          (sc.characters || []).forEach((ch) => {
            const desc = COMPOSED.characterSheet?.[ch.id] || ch.id;
            drawCharacter(ctx, ch, desc, t, lt, d);
          });
          drawExplainer(ctx, W, H, sc, lt, d);
          ctx.restore();
          drawEffectsAndLighting(ctx, W, H, sc.effects, sc.lighting, t);
        }
      },
    });
  });

  return { shots: S, cues: CUES };
}
`;
}
