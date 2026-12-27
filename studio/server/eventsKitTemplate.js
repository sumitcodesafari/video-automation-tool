// Deterministic Event Template Library installed into <projDir>/src/core/events.js
export const EVENTS_KIT_SOURCE = `import { clamp, eio } from './lib.js';
import { drawBackground, drawCharacter, drawProp, drawEffectsAndLighting } from './composerKit.js';
import { drawCharacterV2, drawCloseUpFaceV2, drawPropV2, drawPostProcessV2 } from './kit.detail.js';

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

function drawCastChar(ctx, W, H, spec, charSheet, t, lt, d, visualUpgrade, variant) {
  const desc = charSheet?.[spec.id] || charSheet?.[spec.role] || spec;
  if (variant === 2 && spec.isCloseUpLead && visualUpgrade) {
    drawCloseUpFaceV2(ctx, W, H, spec, desc, t);
    return;
  }
  if (visualUpgrade) {
    try {
      drawCharacterV2(ctx, spec, desc, t, lt, d);
      return;
    } catch {}
  }
  drawCharacter(ctx, spec, desc, t, lt, d);
}

function drawCastProp(ctx, pr, t, visualUpgrade) {
  if (visualUpgrade) {
    try {
      drawPropV2(ctx, pr, t);
      return;
    } catch {}
  }
  drawProp(ctx, pr, t);
}

function drawGroup(ctx, W, H, baseRole, charSheet, count, startX, endX, y, pose, expr, flip, t, lt, d, visualUpgrade) {
  const n = Math.max(3, Math.min(5, count || 4));
  for (let i = 0; i < n; i++) {
    const frac = n === 1 ? 0.5 : i / (n - 1);
    const x = startX + (endX - startX) * frac;
    const scale = 0.82 + ((i % 3) * 0.06);
    const spec = {
      id: baseRole + '_' + i,
      role: baseRole,
      pose,
      expression: expr,
      x,
      y: y + ((i % 2) * 0.02),
      scale,
      flip,
    };
    const desc = charSheet?.[baseRole] || { role: baseRole, age: 'adult', outfit_color: i % 2 === 0 ? '#64748b' : '#475569' };
    drawCastChar(ctx, W, H, spec, { [spec.id]: desc }, t + i * 0.35, lt, d, visualUpgrade, 0);
  }
}

function pickRole(cast, role, fallbackId) {
  const found = (cast || []).find((c) => c.role === role || String(c.id || '').toLowerCase().includes(role));
  return found ? found.id : (fallbackId || role);
}

export function drawEvent(ctx, W, H, eventType, castMap, charSheet, opts = {}) {
  const {
    t = 0,
    lt = 0,
    d = 3,
    variant = 0,
    timeOfDay = 'day',
    locationVariant = '',
    cameraStyle = 'push-in',
    era = 'ancient',
    visualUpgrade = true,
  } = opts;

  const p = eio(clamp(lt / Math.max(0.4, d), 0, 1));
  const subZoom = variant === 2 ? 1.28 : variant === 1 ? 1.15 : 1.04;
  const z = cameraStyle === 'pull-out'
    ? subZoom - 0.08 * p
    : subZoom + 0.08 * p;
  const panX = cameraStyle === 'pan-left' ? -40 * p : cameraStyle === 'pan-right' ? 40 * p : 0;
  const isImpact = (eventType === 'duel_clash' || eventType === 'hero_defeats_monster' || eventType === 'villain_falls') && p >= 0.4 && p <= 0.7;
  const shake = isImpact ? Math.sin(t * 72) * 10 : 0;
  const focusY = variant === 2 ? H * 0.36 : cameraStyle === 'low-angle' ? H * 0.52 : H * 0.44;

  const bgDefaults = {
    prophecy_voice: 'palace',
    imprisonment: 'prison',
    shadow_over_cradle: 'prison',
    baby_escape_river: 'river',
    miracle_birth: 'prison',
    childhood_village: 'village',
    monster_attack: 'forest',
    hero_defeats_monster: 'forest',
    journey: 'city',
    confrontation: 'palace',
    duel_clash: 'palace',
    villain_falls: 'palace',
    liberation: 'prison',
    celebration_peace: 'village',
    chase: 'forest',
    feast: 'palace',
    betrayal: 'palace',
    storm: 'river',
    speech_to_crowd: 'city',
    discovery: 'temple',
    farewell: 'village',
  };

  const bg = locationVariant || bgDefaults[eventType] || 'palace';
  const tod = (eventType === 'baby_escape_river' || eventType === 'shadow_over_cradle' || eventType === 'miracle_birth' || eventType === 'storm')
    ? 'night'
    : (eventType === 'prophecy_voice' || eventType === 'betrayal') ? 'dusk' : timeOfDay;

  const villainId = castMap?.villain || pickRole([], 'villain', 'villain');
  const heroId = castMap?.hero || pickRole([], 'hero', 'hero');
  const parentId = castMap?.parent || pickRole([], 'parent', 'parent');
  const babyId = castMap?.baby || pickRole([], 'baby', 'baby');
  const childId = castMap?.child || heroId;
  const monsterId = castMap?.monster || pickRole([], 'monster', 'monster');
  const elderId = castMap?.elder || pickRole([], 'elder', 'elder');

  let effects = ['dust'];
  let lighting = tod === 'night' ? 'cold' : 'warm';

  ctx.save();
  ctx.translate(W / 2 + panX + shake, focusY + shake * 0.5);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -focusY);

  drawBackground(ctx, W, H, bg, tod, t, panX, era);

  switch (eventType) {
    case 'prophecy_voice': {
      lighting = 'dramatic';
      effects = ['sparkle', 'dust'];
      drawCastProp(ctx, { id: 'sky_beam', x: 0.5, y: 0.3, scale: 1.2 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'throne', x: 0.22, y: 0.76, scale: 0.9 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: variant === 2 ? 'crouch' : 'idle', expression: 'fear', x: 0.54, y: 0.76, scale: 1.08, flip: true, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'imprisonment': {
      lighting = 'dramatic';
      drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'pray', expression: 'sad', x: 0.34, y: 0.76, scale: 0.96, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawCastChar(ctx, W, H, { id: elderId, role: 'parent', pose: 'crouch', expression: 'worry', x: 0.5, y: 0.76, scale: 0.96, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      drawCastProp(ctx, { id: 'bars', x: 0.42, y: 0.68, scale: 1.15 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'chains', x: 0.42, y: 0.78, scale: 1.0 }, t, visualUpgrade);
      if (variant !== 2) {
        drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: 'point', expression: 'angry', x: 0.78, y: 0.76, scale: 1.05, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      }
      break;
    }
    case 'shadow_over_cradle': {
      lighting = 'dramatic';
      drawCastProp(ctx, { id: 'cradle', x: 0.5, y: 0.78, scale: 1.05 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'cradle_shadow', x: 0.56, y: 0.72, scale: 1.2 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'cry', expression: 'fear', x: 0.32, y: 0.77, scale: 0.96, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'baby_escape_river': {
      lighting = 'cold';
      effects = ['rain', 'fireflies'];
      drawCastProp(ctx, { id: 'basket_boat', x: 0.46 + p * 0.14, y: 0.76, scale: 1.05 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'carry-basket', expression: 'determined', x: 0.44 + p * 0.14, y: 0.74, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawCastChar(ctx, W, H, { id: babyId, role: 'baby', pose: 'idle', expression: 'happy', x: 0.47 + p * 0.14, y: 0.62, scale: 0.78, flip: false }, charSheet, t, lt, d, visualUpgrade, 0);
      break;
    }
    case 'miracle_birth': {
      lighting = 'warm';
      effects = ['sparkle'];
      drawCastProp(ctx, { id: 'sky_beam', x: 0.5, y: 0.32, scale: 1.15 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'cradle', x: 0.5, y: 0.78, scale: 1.08 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: babyId, role: 'baby', pose: 'idle', expression: 'happy', x: 0.5, y: 0.72, scale: 0.88, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      if (variant !== 2) {
        drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'pray', expression: 'relief', x: 0.28, y: 0.77, scale: 0.96, flip: false }, charSheet, t, lt, d, visualUpgrade, 0);
      }
      break;
    }
    case 'childhood_village': {
      lighting = 'warm';
      effects = ['sparkle', 'dust'];
      drawCastProp(ctx, { id: 'cattle', x: 0.76, y: 0.78, scale: 1.0 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'pot', x: 0.22, y: 0.81, scale: 0.9 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: childId, role: 'child', pose: 'hold', expression: 'happy', x: 0.48, y: 0.76, scale: 0.95, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      if (variant === 0) {
        drawGroup(ctx, W, H, 'crowd', charSheet, 3, 0.14, 0.34, 0.77, 'idle', 'happy', false, t, lt, d, visualUpgrade);
      }
      break;
    }
    case 'monster_attack': {
      lighting = 'dramatic';
      effects = ['dust'];
      drawCastChar(ctx, W, H, { id: monsterId, role: 'monster', pose: 'fight', expression: 'angry', x: 0.66 - p * 0.08, y: 0.75, scale: 1.16, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      drawCastChar(ctx, W, H, { id: childId, role: 'child', pose: 'shield', expression: 'determined', x: 0.34, y: 0.77, scale: 0.96, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'hero_defeats_monster': {
      lighting = 'warm';
      effects = ['dust', 'sparkle'];
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'fight', expression: 'determined', x: 0.36 + p * 0.06, y: 0.75, scale: 1.02, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawCastChar(ctx, W, H, { id: monsterId, role: 'monster', pose: p > 0.45 ? 'fall' : 'stagger', expression: 'fear', x: 0.68, y: 0.79, scale: 1.1, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      break;
    }
    case 'journey': {
      lighting = 'warm';
      effects = ['dust'];
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'walk', expression: 'determined', x: 0.35 + p * 0.24, y: 0.76, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'confrontation': {
      lighting = 'dramatic';
      drawCastProp(ctx, { id: 'throne', x: 0.78, y: 0.76, scale: 1.0 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'point', expression: 'determined', x: 0.32, y: 0.76, scale: 1.0, flip: false }, charSheet, t, lt, d, visualUpgrade, 0);
      drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: 'idle', expression: 'angry', x: 0.68, y: 0.75, scale: 1.12, flip: true, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'duel_clash': {
      lighting = 'dramatic';
      effects = ['dust', 'sparkle'];
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'fight', expression: 'determined', x: 0.38 + p * 0.08, y: 0.75, scale: 1.04, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: p > 0.5 ? 'stagger' : 'fight', expression: 'angry', x: 0.64 - p * 0.04, y: 0.75, scale: 1.1, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      break;
    }
    case 'villain_falls': {
      lighting = 'dramatic';
      effects = ['dust'];
      drawCastProp(ctx, { id: 'throne', x: 0.76, y: 0.78, scale: 0.95 }, t, visualUpgrade);
      drawCastProp(ctx, { id: 'falling_crown', x: 0.58 + p * 0.08, y: 0.74 + p * 0.08, scale: 0.9 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'idle', expression: 'determined', x: 0.3, y: 0.76, scale: 1.02, flip: false }, charSheet, t, lt, d, visualUpgrade, 0);
      drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: 'fall', expression: 'fear', x: 0.64, y: 0.81, scale: 1.06, flip: true, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'liberation': {
      lighting = 'warm';
      effects = ['sparkle'];
      drawCastProp(ctx, { id: 'chains_breaking', x: 0.5, y: 0.68, scale: 1.1 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'embrace', expression: 'relief', x: 0.38, y: 0.76, scale: 0.98, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawGroup(ctx, W, H, 'crowd', charSheet, 4, 0.56, 0.86, 0.77, 'jump', 'happy', true, t, lt, d, visualUpgrade);
      break;
    }
    case 'celebration_peace': {
      lighting = 'warm';
      effects = ['sparkle'];
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'pray', expression: 'happy', x: 0.5, y: 0.75, scale: 1.04, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawGroup(ctx, W, H, 'crowd', charSheet, 4, 0.14, 0.86, 0.78, 'jump', 'happy', false, t, lt, d, visualUpgrade);
      break;
    }
    case 'chase': {
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'run', expression: 'determined', x: 0.3 + p * 0.25, y: 0.76, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawGroup(ctx, W, H, 'soldier', charSheet, 3, 0.58 + p * 0.12, 0.82 + p * 0.12, 0.76, 'run', 'angry', true, t, lt, d, visualUpgrade);
      break;
    }
    case 'speech_to_crowd': {
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'point', expression: 'determined', x: 0.5, y: 0.73, scale: 1.04, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawGroup(ctx, W, H, 'crowd', charSheet, 5, 0.15, 0.85, 0.81, 'idle', 'happy', false, t, lt, d, visualUpgrade);
      break;
    }
    case 'storm': {
      lighting = 'cold';
      effects = ['rain'];
      drawCastProp(ctx, { id: 'lightning', x: 0.5, y: 0.25, scale: 1.2 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'shield', expression: 'worry', x: 0.5, y: 0.77, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'betrayal': {
      lighting = 'dramatic';
      drawCastChar(ctx, W, H, { id: villainId, role: 'villain', pose: 'push', expression: 'angry', x: 0.62, y: 0.75, scale: 1.06, flip: true }, charSheet, t, lt, d, visualUpgrade, 0);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'stagger', expression: 'surprised', x: 0.36, y: 0.77, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'discovery': {
      lighting = 'warm';
      effects = ['sparkle'];
      drawCastProp(ctx, { id: 'scroll', x: 0.56, y: 0.76, scale: 1.0 }, t, visualUpgrade);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'kneel', expression: 'surprised', x: 0.42, y: 0.77, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
    case 'farewell': {
      drawCastChar(ctx, W, H, { id: parentId, role: 'parent', pose: 'embrace', expression: 'sad', x: 0.42, y: 0.76, scale: 0.98, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'walk', expression: 'determined', x: 0.62 + p * 0.1, y: 0.76, scale: 0.98, flip: false }, charSheet, t, lt, d, visualUpgrade, 0);
      break;
    }
    default: {
      drawCastChar(ctx, W, H, { id: heroId, role: 'hero', pose: 'idle', expression: 'determined', x: 0.46, y: 0.76, scale: 1.0, flip: false, isCloseUpLead: true }, charSheet, t, lt, d, visualUpgrade, variant);
      break;
    }
  }

  ctx.restore();
  if (visualUpgrade) {
    drawPostProcessV2(ctx, W, H, effects, lighting, t);
  } else {
    drawEffectsAndLighting(ctx, W, H, effects, lighting, t);
  }
}
`;
