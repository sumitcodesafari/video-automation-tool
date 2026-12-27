export const KIT_DETAIL_SOURCE = `// Visual Detail Upgrade V2 (ADDITIVE ONLY)
// Phases 1-6: Age-proportioned jointed anatomy, real action micro-poses,
// true close-up face renderer, era-aware props, 5-layer parallax backgrounds, and post-processing.

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function _resolveCtx(c) {
  if (c && typeof c.save === 'function') return c;
  if (typeof document !== 'undefined') {
    const cv = document.querySelector('canvas');
    if (cv) return cv.getContext('2d');
  }
  return null;
}

function parseTraitColors(desc = '', id = '', spec = null) {
  // Support structured character_sheet object directly; keep string regexes as fallback
  if (desc && typeof desc === 'object') {
    const role = String(desc.role || 'neutral').toLowerCase();
    const isVillain = role === 'villain' || role === 'beast' || role === 'demon';
    const isSoldier = role === 'soldier' || role === 'guard';
    const hw = String(desc.headwear || '').toLowerCase();
    const sp = String(desc.signature_prop || '').toLowerCase();
    return {
      isVillain,
      isSoldier,
      isCrowd: role === 'crowd',
      outfit: desc.outfit_color || (isVillain ? '#991b1b' : isSoldier ? '#475569' : '#2563eb'),
      skin: desc.skin || (isVillain ? '#d97706' : '#f1c27d'),
      age: desc.age || 'adult',
      build: desc.build || 'normal',
      hasCrown: /crown|tiara|royal/.test(hw),
      hasPeacock: /peacock/.test(hw),
      hasHelmet: /helmet|turban/.test(hw) || isSoldier,
      hasBeard: /beard|mustache/.test(hw + ' ' + (desc.features || '')),
      isDemon: role === 'beast' || role === 'monster' || /horn|demon|asura|monster/.test(hw + ' ' + id.toLowerCase()),
      sigProp: /flute/.test(sp) ? 'flute' : /mace|gada/.test(sp) ? 'mace' : /sword|spear|blade/.test(sp) ? 'sword' : /staff|stick/.test(sp) ? 'staff' : null,
    };
  }

  const roleHint = String(spec?.role || '').toLowerCase();
  const low = (String(desc || '') + ' ' + id + ' ' + roleHint).toLowerCase();
  const isVillain = roleHint === 'villain' || roleHint === 'monster' || (/villain|demon|asura|monster|evil|tyrant|cruel|antagonist/.test(low) && roleHint !== 'hero');
  const isSoldier = roleHint === 'soldier' || /soldier|guard|warrior|army/.test(low);
  let outfit = isVillain ? '#7f1d1d' : isSoldier ? '#475569' : '#2563eb';
  if (/gold|yellow|saffron|amber/.test(low)) outfit = isVillain ? '#92400e' : '#eab308';
  else if (/red|crimson|maroon|scarlet/.test(low)) outfit = isVillain ? '#991b1b' : '#dc2626';
  else if (/green|emerald|olive/.test(low)) outfit = isVillain ? '#14532d' : '#16a34a';
  else if (/purple|violet|magenta/.test(low)) outfit = isVillain ? '#581c87' : '#7c3aed';
  else if (/blue|azure|indigo/.test(low)) outfit = isVillain ? '#1e3a8a' : '#2563eb';
  else if (/brown|torn|rust|earth/.test(low)) outfit = '#78350f';
  else if (/white|ivory|silver/.test(low)) outfit = '#e2e8f0';

  let skin = '#f1c27d';
  if (/blue skin|blue-skinned|sky-blue|azure skin/.test(low)) skin = '#60a5fa';
  else if (/dark|demon|asura|shadow|monster/.test(low)) skin = '#475569';
  else if (/pale|fair|ivory/.test(low)) skin = '#fde68a';
  else if (/brown|tan|bronze|wheat/.test(low)) skin = '#d97706';

  const age = roleHint === 'baby' || /baby|infant|newborn/.test(low)
    ? 'baby'
    : roleHint === 'child' || (/child|boy|girl|young/.test(low) && !/adult|king/.test(low))
      ? 'child'
      : roleHint === 'elder' || /elder|old|sage|wise/.test(low)
        ? 'elder'
        : 'adult';

  const build = /tall|giant|mighty/.test(low) ? 'tall' : /short|tiny/.test(low) ? 'short' : /wide|heavy|muscular|broad/.test(low) ? 'wide' : 'normal';
  const hasCrown = /crown|king|prince|royal|queen|peacock/.test(low);
  const hasPeacock = /peacock/.test(low);
  const hasBeard = /beard|mustache|king|sage|elder/.test(low);
  const isDemon = roleHint === 'monster' || /demon|monster|asura/.test(low);
  const sigProp = /flute/.test(low) ? 'flute' : /mace|gada/.test(low) ? 'mace' : /sword|spear|blade/.test(low) ? 'sword' : /staff|stick/.test(low) ? 'staff' : null;

  return { isVillain, isSoldier, isCrowd: /crowd|villagers/.test(low), outfit, skin, age, build, hasCrown, hasPeacock, hasHelmet: isSoldier, hasBeard, isDemon, sigProp };
}

// Shared detailed face renderer (eyes with highlight/lids/pupils, brows, mouth, tears/sweat)
function renderDetailedFace(ctx, headR, emotion = 'determined', t = 0, lookDir = 1, traits = {}, closeUp = false) {
  const blinking = (t % 3.6) < 0.13;
  const eyeY = -headR * 0.08;
  const eyeSpacing = headR * 0.38;
  const ew = headR * 0.21;
  const eh = headR * 0.15;

  for (const side of [-1, 1]) {
    const ex = side * eyeSpacing;
    if (blinking) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = closeUp ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(ex - ew, eyeY);
      ctx.lineTo(ex + ew, eyeY);
      ctx.stroke();
    } else {
      // Sclera
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, ew, eh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = closeUp ? 2.5 : 1.5;
      ctx.stroke();

      // Iris & Pupil
      ctx.fillStyle = traits.isDemon ? '#ef4444' : '#1e293b';
      ctx.beginPath();
      ctx.arc(ex + lookDir * ew * 0.2, eyeY, eh * 0.72, 0, Math.PI * 2);
      ctx.fill();

      // Eye highlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + lookDir * ew * 0.1 - ew * 0.22, eyeY - eh * 0.26, eh * 0.28, 0, Math.PI * 2);
      ctx.fill();

      // Upper eyelid for sad/relief/determined
      if (emotion === 'sad' || emotion === 'worry' || emotion === 'relief') {
        ctx.fillStyle = traits.skin || '#f1c27d';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY - eh * 0.45, ew, eh * 0.55, 0, Math.PI, 0);
        ctx.fill();
      }
    }

    // Expressive Eyebrows
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = closeUp ? 5.5 : 3.4;
    ctx.lineCap = 'round';
    const browY = eyeY - eh * 1.65;
    let tilt = 0;
    if (emotion === 'angry' || emotion === 'determination') tilt = side * headR * 0.1;
    else if (emotion === 'sad' || emotion === 'fear' || emotion === 'worry') tilt = -side * headR * 0.1;
    ctx.beginPath();
    ctx.moveTo(ex - ew * 1.05, browY - tilt);
    ctx.lineTo(ex + ew * 1.05, browY + tilt);
    ctx.stroke();
  }

  // Tears or Sweat drop
  if (emotion === 'sad' || emotion === 'cry') {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-eyeSpacing, eyeY + headR * 0.28 + ((t * 18) % 12), headR * 0.06, headR * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (emotion === 'fear' || emotion === 'worry') {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.beginPath();
    ctx.ellipse(headR * 0.65, -headR * 0.35, headR * 0.07, headR * 0.12, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = closeUp ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(0, eyeY + headR * 0.08);
  ctx.lineTo(headR * 0.06, eyeY + headR * 0.34);
  ctx.lineTo(-headR * 0.04, eyeY + headR * 0.38);
  ctx.stroke();

  // Beard if adult/elder villain/king
  if (traits.hasBeard && traits.age !== 'baby' && traits.age !== 'child') {
    ctx.fillStyle = traits.age === 'elder' ? '#e2e8f0' : '#1e293b';
    ctx.beginPath();
    ctx.arc(0, headR * 0.24, headR * 0.56, 0, Math.PI);
    ctx.fill();
  }

  // Mouth
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = closeUp ? 5 : 3.2;
  ctx.beginPath();
  const my = headR * 0.48;
  if (emotion === 'happy' || emotion === 'relief') {
    ctx.arc(0, my - headR * 0.08, headR * 0.24, 0.2, Math.PI - 0.2);
  } else if (emotion === 'surprise' || emotion === 'surprised' || emotion === 'fear') {
    ctx.ellipse(0, my, headR * 0.14, headR * 0.18, 0, 0, Math.PI * 2);
  } else if (emotion === 'angry' || emotion === 'sad' || emotion === 'worry') {
    ctx.arc(0, my + headR * 0.16, headR * 0.22, Math.PI + 0.3, -0.3);
  } else {
    ctx.moveTo(-headR * 0.18, my);
    ctx.lineTo(headR * 0.18, my);
  }
  ctx.stroke();
}

function drawHeadwearAndHair(ctx, headR, traits) {
  if (traits.isDemon) {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * headR * 0.45, -headR * 0.72);
      ctx.lineTo(side * headR * 1.05, -headR * 1.55);
      ctx.lineTo(side * headR * 0.82, -headR * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = traits.age === 'elder' ? '#e2e8f0' : '#0f172a';
    ctx.beginPath();
    ctx.arc(0, -headR * 0.2, headR * 1.03, Math.PI, 0);
    ctx.fill();
  }

  if (traits.hasHelmet && !traits.hasCrown) {
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -headR * 0.28, headR * 1.06, Math.PI, 0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-headR * 0.12, -headR * 1.65, headR * 0.24, headR * 0.35);
  }

  if (traits.hasCrown) {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-headR * 0.62, -headR * 0.86);
    ctx.lineTo(-headR * 0.48, -headR * 1.58);
    ctx.lineTo(-headR * 0.18, -headR * 1.15);
    ctx.lineTo(0, -headR * 1.72);
    ctx.lineTo(headR * 0.18, -headR * 1.15);
    ctx.lineTo(headR * 0.48, -headR * 1.58);
    ctx.lineTo(headR * 0.62, -headR * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (traits.hasPeacock) {
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.ellipse(headR * 0.22, -headR * 1.92, headR * 0.26, headR * 0.4, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.arc(headR * 0.22, -headR * 1.92, headR * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Phase 3: True Close-Up Face Renderer (dedicated portrait, not scaled-up tiny body)
export function drawCloseUpFaceV2(ctx, W, H, spec, charDesc = '', t = 0) {
  ctx = _resolveCtx(ctx);
  if (!ctx) return;
  const traits = parseTraitColors(charDesc, spec?.id || '');
  const emotion = spec?.expression || 'determined';
  const cx = W * 0.5;
  const cy = H * 0.41;
  const headR = 165;
  const breathe = Math.sin(t * 2.2) * 5;

  ctx.save();
  ctx.translate(cx, cy + breathe);

  // Shoulders & upper tunic with folds
  ctx.fillStyle = traits.outfit;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-260, 380);
  ctx.quadraticCurveTo(-220, 145, -70, 130);
  ctx.lineTo(70, 130);
  ctx.quadraticCurveTo(220, 145, 260, 380);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Neck
  ctx.fillStyle = traits.skin;
  ctx.fillRect(-44, 70, 88, 76);
  ctx.strokeRect(-44, 70, 88, 76);

  // Head
  ctx.fillStyle = traits.skin;
  ctx.beginPath();
  if (traits.isVillain) {
    // Angular jaw for villain
    ctx.moveTo(-headR * 0.92, -headR * 0.2);
    ctx.arc(0, -headR * 0.2, headR * 0.92, Math.PI, 0);
    ctx.lineTo(headR * 0.72, headR * 0.72);
    ctx.lineTo(0, headR * 0.96);
    ctx.lineTo(-headR * 0.72, headR * 0.72);
    ctx.closePath();
  } else {
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  drawHeadwearAndHair(ctx, headR, traits);
  renderDetailedFace(ctx, headR, emotion, t, spec?.flip ? -1 : 1, traits, true);
  ctx.restore();
}

// Phase 1 & 2: Age-Proportioned Jointed Character Builder + Real Action Micro-Poses
export function drawCharacterV2(ctx, spec, charDesc = '', t = 0, lt = 0, d = 4) {
  if (typeof ctx === 'string') {
    const idStr = ctx;
    spec = { x: 0, y: 0, ...(spec && typeof spec === 'object' ? spec : {}), id: idStr };
    ctx = _resolveCtx(null);
  } else {
    ctx = _resolveCtx(ctx);
  }
  if (!ctx) return;
  const {
    id = 'Hero',
    pose = 'idle',
    expression = 'determined',
    x = 0.5,
    y = 0.76,
    scale = 1.0,
    flip = false,
  } = spec || {};

  const traits = parseTraitColors(charDesc, id, spec);
  const cx = x <= 1 ? x * 1080 : x;
  const cy = y <= 1 ? y * 1920 : y;

  // Crowd (3-5 repeating background/midground figures)
  if (traits.isCrowd || /^crowd$|^villagers$/i.test(id)) {
    const offsets = [-120, -40, 40, 120];
    for (let ci = 0; ci < offsets.length; ci++) {
      const subSpec = { ...spec, id: 'villager_' + ci, x: cx + offsets[ci], y: cy - (ci % 2) * 18, scale: (scale || 1) * 0.72 };
      drawCharacterV2(ctx, subSpec, { role: 'villager', age: 'adult', outfit_color: ci % 2 === 0 ? '#16a34a' : '#d97706', skin: '#d97706' }, t + ci * 0.5, lt, d);
    }
    return;
  }

  // Baby: head ~1/2 body, swaddled, never standing
  if (traits.age === 'baby') {
    const bs = (scale || 1.0) * 2.0;
    ctx.save();
    ctx.translate(cx, cy - 38);
    ctx.scale(flip ? -bs : bs, bs);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 38, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = traits.skin;
    ctx.beginPath(); ctx.arc(-18, -12, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    renderDetailedFace(ctx, 24, expression, t, 1, traits, false);
    ctx.restore();
    return;
  }

  // Proportions per age: child (head ~1/3), adult (head ~1/7), elder (stoop)
  const headR = traits.age === 'child' ? 46 : 36;
  const torsoH = traits.age === 'child' ? 92 : 128;
  const legLen = traits.age === 'child' ? 76 : 112;
  const armLen = traits.age === 'child' ? 70 : 94;
  const buildX = traits.build === 'wide' ? 1.22 : traits.build === 'short' ? 0.92 : 1.0;
  const buildY = traits.build === 'tall' ? 1.12 : traits.build === 'short' ? 0.88 : 1.0;
  const s = (scale || 1.0) * 2.15;

  const p = clamp01(lt / Math.max(0.4, d));
  const breathe = Math.sin(t * 2.3) * 3.5;
  const bob = pose === 'walk' || pose === 'run'
    ? Math.abs(Math.sin(t * (pose === 'run' ? 9 : 5))) * 11
    : pose === 'jump'
      ? Math.sin(p * Math.PI) * 55
      : breathe;

  ctx.save();
  ctx.translate(cx, cy - bob);
  ctx.scale((flip ? -1 : 1) * s * buildX, s * buildY);

  // Soft contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, bob / (s * buildY) + 5, 58, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const stoop = traits.age === 'elder' ? 0.14 : 0;
  ctx.rotate(stoop);

  // Fall & Stagger reactions
  if (pose === 'fall') {
    const fallRot = p < 0.5 ? easeInOut(p * 2) * 1.4 : p < 0.75 ? 1.4 - (p - 0.5) * 0.45 : 1.28;
    ctx.translate(0, -25 * (1 - p));
    ctx.rotate(fallRot);
  } else if (pose === 'stagger') {
    ctx.rotate(-0.22 * Math.sin(p * Math.PI));
  }

  const walkSwing = pose === 'walk' ? Math.sin(t * 5) * 0.45 : pose === 'run' ? Math.sin(t * 9) * 0.8 : 0;
  const crouchDrop = pose === 'sit' || pose === 'crouch' || pose === 'pray' || pose === 'kneel' ? 46 : 0;

  // Jointed 2-segment limb helper (upper + lower + hand/sandal)
  const drawJointedLimb = (sx, sy, a1, a2, len1, len2, wid, col, endCol, isHand = false) => {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a1);
    // Upper segment
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = wid + 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len1); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = wid;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len1); ctx.stroke();

    // Elbow / Knee joint
    ctx.translate(0, len1);
    ctx.rotate(a2);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = wid + 4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len2); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = wid - 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len2); ctx.stroke();

    // Hand (with thumb/grip) or Sandal/Foot
    ctx.fillStyle = endCol;
    if (isHand) {
      ctx.beginPath(); ctx.arc(0, len2, wid * 0.58, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.ellipse(6, len2, wid * 0.85, wid * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  };

  // Legs (hips -> knees -> ankles -> sandals)
  const hipY = -legLen + crouchDrop * 0.35;
  if (pose === 'sit' || pose === 'crouch' || pose === 'kneel') {
    drawJointedLimb(-18, hipY, -0.95, 1.35, legLen * 0.52, legLen * 0.5, 17, traits.outfit, '#451a03');
    drawJointedLimb(18, hipY, -0.55, 1.15, legLen * 0.52, legLen * 0.5, 17, traits.outfit, '#451a03');
  } else {
    drawJointedLimb(-18, hipY, walkSwing, Math.max(0, -walkSwing * 0.4), legLen * 0.52, legLen * 0.5, 17, traits.skin, '#451a03');
    drawJointedLimb(18, hipY, -walkSwing, Math.max(0, walkSwing * 0.4), legLen * 0.52, legLen * 0.5, 17, traits.skin, '#451a03');
  }

  // Layered Torso + Clothing Folds + Shading
  const shoulderY = hipY - torsoH;
  const clothSway = Math.sin(t * 3.1) * 4;
  ctx.fillStyle = traits.outfit;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(traits.isVillain ? -44 : -34, shoulderY);
  ctx.lineTo(traits.isVillain ? 44 : 34, shoulderY);
  ctx.lineTo(48 + clothSway, hipY + 12);
  ctx.lineTo(-48 + clothSway, hipY + 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Clothing fold lines & waist sash
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-14, shoulderY + 30); ctx.lineTo(-22 + clothSway, hipY + 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(14, shoulderY + 30); ctx.lineTo(22 + clothSway, hipY + 8); ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-38, hipY - 38, 76, 13);

  // Arms (shoulders -> elbows -> wrists -> hands)
  let l1 = 0.25 - walkSwing * 0.7;
  let l2 = -0.25;
  let r1 = -0.25 + walkSwing * 0.7;
  let r2 = -0.25;

  if (pose === 'point') { r1 = -1.45; r2 = 0; }
  else if (pose === 'pray' || pose === 'bow') { l1 = -0.8; l2 = -0.9; r1 = 0.8; r2 = 0.9; }
  else if (pose === 'fight') {
    // 4-phase action: wind-up (0..0.28) -> strike (0.28..0.55) -> impact (0.55..0.78) -> recoil (0.78..1.0)
    if (p < 0.28) { r1 = -2.4; r2 = -0.6; }
    else if (p < 0.55) { r1 = -0.7; r2 = 0.1; }
    else if (p < 0.78) { r1 = -1.25; r2 = -0.2; }
    else { r1 = -0.4; r2 = -0.5; }
    l1 = -0.85; l2 = -0.4;
  } else if (pose === 'hold' || pose === 'hold-baby' || pose === 'carry' || pose === 'carry-basket' || pose === 'grab') {
    l1 = -0.8; l2 = -0.6; r1 = -0.95; r2 = -0.5;
  } else if (pose === 'cry') { l1 = -2.1; l2 = -0.8; r1 = 2.1; r2 = 0.8; }
  else if (pose === 'shield') { l1 = -1.4; l2 = -0.7; r1 = -1.4; r2 = -0.7; }
  else if (pose === 'throw') { r1 = -2.1 + p * 1.6; r2 = -0.2; }
  else if (pose === 'embrace') { l1 = -1.1; l2 = -0.3; r1 = -1.1; r2 = -0.3; }
  else if (pose === 'push') { l1 = -1.45; l2 = 0; r1 = -1.45; r2 = 0; }

  drawJointedLimb(-36, shoulderY + 12, l1, l2, armLen * 0.52, armLen * 0.5, 14, traits.skin, traits.skin, true);
  drawJointedLimb(36, shoulderY + 12, r1, r2, armLen * 0.52, armLen * 0.5, 14, traits.skin, traits.skin, true);

  // Attached held objects / signature props
  if (pose === 'hold-baby') {
    ctx.fillStyle = '#fde047'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(42, shoulderY + 42, 26, 16, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath(); ctx.arc(28, shoulderY + 34, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (pose === 'carry-basket' || pose === 'carry') {
    ctx.fillStyle = '#b45309'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, shoulderY - headR * 2.1, 44, 18, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (traits.sigProp === 'flute' && !traits.isVillain) {
    ctx.fillStyle = '#eab308'; ctx.fillRect(28, shoulderY + 18, 48, 6);
  } else if (traits.sigProp === 'mace' || traits.sigProp === 'sword') {
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(46, shoulderY - 30, 10, 62);
  }

  // Impact effects (speed lines + dust burst + hit flash) during fight/fall
  if (pose === 'fight' && p >= 0.48 && p <= 0.8) {
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 4;
    for (let a = 0; a < 8; a++) {
      const ang = a * (Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(86 + Math.cos(ang) * 14, shoulderY + 20 + Math.sin(ang) * 14);
      ctx.lineTo(86 + Math.cos(ang) * 44, shoulderY + 20 + Math.sin(ang) * 44);
      ctx.stroke();
    }
  }

  // Neck & Head
  const headY = shoulderY - headR - 14;
  ctx.fillStyle = traits.skin; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.5;
  ctx.fillRect(-10, shoulderY - 18, 20, 22);
  ctx.beginPath();
  if (traits.isVillain) {
    ctx.moveTo(-headR * 0.92, headY - headR * 0.15);
    ctx.arc(0, headY - headR * 0.15, headR * 0.92, Math.PI, 0);
    ctx.lineTo(headR * 0.72, headY + headR * 0.75);
    ctx.lineTo(0, headY + headR * 0.95);
    ctx.lineTo(-headR * 0.72, headY + headR * 0.75);
    ctx.closePath();
  } else {
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
  }
  ctx.fill(); ctx.stroke();

  ctx.save();
  ctx.translate(0, headY);
  drawHeadwearAndHair(ctx, headR, traits);
  renderDetailedFace(ctx, headR, expression, t, 1, traits, false);
  ctx.restore();

  ctx.restore();
}

export function drawPropV2(ctx, spec, t = 0, ...rest) {
  if (typeof ctx === 'string') {
    const idStr = ctx;
    if (typeof spec === 'number') {
      const px = spec;
      const py = typeof t === 'number' ? t : 0;
      const opts = rest[0] && typeof rest[0] === 'object' ? rest[0] : {};
      spec = { ...opts, id: idStr, x: px, y: py };
      t = typeof rest[1] === 'number' ? rest[1] : 0;
    } else {
      spec = { x: 0, y: 0, ...(spec && typeof spec === 'object' ? spec : {}), id: idStr };
    }
    ctx = _resolveCtx(null);
  } else {
    ctx = _resolveCtx(ctx);
  }
  if (!ctx) return;
  const { id = 'prop', x = 0.5, y = 0.74, scale = 1.0 } = spec || {};
  const cx = x <= 1 ? x * 1080 : x;
  const cy = y <= 1 ? y * 1920 : y;
  const s = (scale || 1.0) * 1.45;
  const key = String(id).toLowerCase();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.5;

  if (/cradle_shadow|shadow/.test(key)) {
    ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.ellipse(0, 0, 58, 28, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(-18, -10, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Looming dark shadow silhouette over cradle
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.beginPath(); ctx.moveTo(-70, 20); ctx.lineTo(-20, -160); ctx.lineTo(45, -150); ctx.lineTo(80, 20); ctx.closePath(); ctx.fill();
  } else if (/basket_boat/.test(key)) {
    ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.moveTo(-80, -16); ctx.lineTo(80, -16); ctx.lineTo(54, 18); ctx.lineTo(-54, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.ellipse(0, -24, 34, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#60a5fa'; ctx.beginPath(); ctx.arc(-12, -30, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (/chains_breaking/.test(key)) {
    const split = Math.abs(Math.sin(t * 5)) * 18 + 10;
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(-split - i * 18, -20, 14, 10, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(split + i * 18, -20, 14, 10, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-12, -45); ctx.lineTo(12, 5); ctx.moveTo(12, -45); ctx.lineTo(-12, 5); ctx.stroke();
  } else if (/falling_crown/.test(key)) {
    const fallY = ((t * 40) % 60) - 30;
    ctx.translate(0, fallY);
    ctx.rotate(0.55 + Math.sin(t * 4) * 0.2);
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-22, -34); ctx.lineTo(0, -14); ctx.lineTo(22, -34); ctx.lineTo(30, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (/sky_beam/.test(key)) {
    const grad = ctx.createLinearGradient(0, -400, 0, 120);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0.05)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(-35, -400); ctx.lineTo(35, -400); ctx.lineTo(110, 120); ctx.lineTo(-110, 120); ctx.closePath(); ctx.fill();
  } else if (/cradle|basket|baby/.test(key)) {
    ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.ellipse(0, 0, 58, 28, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(-18, -10, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (/throne|chair/.test(key)) {
    ctx.fillStyle = '#eab308'; ctx.fillRect(-48, -115, 96, 115); ctx.strokeRect(-48, -115, 96, 115);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(-36, -98, 72, 56);
  } else if (/chain|bar/.test(key)) {
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(0, -i * 22, 10, 14, 0, 0, Math.PI * 2); ctx.stroke(); }
  } else if (/pot|jar/.test(key)) {
    ctx.fillStyle = '#9a3412'; ctx.beginPath(); ctx.ellipse(0, -24, 30, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillRect(-14, -56, 28, 12); ctx.strokeRect(-14, -56, 28, 12);
  } else if (/boat/.test(key)) {
    ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.moveTo(-75, -18); ctx.lineTo(75, -18); ctx.lineTo(52, 16); ctx.lineTo(-52, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (/flute/.test(key)) {
    ctx.fillStyle = '#eab308'; ctx.fillRect(-50, -6, 100, 10); ctx.strokeRect(-50, -6, 100, 10);
  } else if (/cattle|cow/.test(key)) {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(-44, -48, 72, 38); ctx.strokeRect(-44, -48, 72, 38);
    ctx.fillRect(-56, -64, 26, 24); ctx.strokeRect(-56, -64, 26, 24);
  } else if (/lightning|bolt|thunder/.test(key)) {
    ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.moveTo(10, -140); ctx.lineTo(-28, -40); ctx.lineTo(4, -40); ctx.lineTo(-16, 40); ctx.lineTo(36, -65); ctx.lineTo(2, -65); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (/sword|spear|weapon|mace/.test(key)) {
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(-6, -120, 12, 100); ctx.strokeRect(-6, -120, 12, 100);
    ctx.fillStyle = '#eab308'; ctx.fillRect(-24, -22, 48, 10);
  } else {
    // Clean lantern / scroll emblem
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.roundRect(-34, -28, 68, 56, 10); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

export function drawPostProcessV2(ctx, W = 1080, H = 1920, effects = [], lighting = 'warm', t = 0) {
  if (!ctx || typeof ctx.fillRect !== 'function') return;
  W = Number.isFinite(W) && W >= 100 ? W : 1080;
  H = Number.isFinite(H) && H >= 100 ? H : 1920;
  t = Number.isFinite(t) ? t : 0;
  if (!Array.isArray(effects)) effects = [];
  // Subtle foreground framing silhouette + ambient particles + bloom + vignette
  for (const eff of (effects || [])) {
    if (eff === 'rain') {
      ctx.strokeStyle = 'rgba(186,230,253,0.45)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 36; i++) {
        const rx = (i * 97 + t * 180) % W; const ry = (i * 173 + t * 900) % H;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 10, ry + 34); ctx.stroke();
      }
    } else if (eff === 'sparkle' || eff === 'dust' || eff === 'fireflies') {
      ctx.fillStyle = eff === 'sparkle' || eff === 'fireflies' ? 'rgba(253,224,71,0.75)' : 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 20; i++) {
        const px = (i * 151 + Math.sin(t + i) * 35) % W; const py = (i * 109 - t * 38 + H * 2) % H;
        ctx.beginPath(); ctx.arc(px, py, eff === 'dust' ? 3 : 4.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  if (lighting === 'dramatic') {
    ctx.fillStyle = 'rgba(127, 29, 29, 0.14)'; ctx.fillRect(0, 0, W, H);
  } else if (lighting === 'cold') {
    ctx.fillStyle = 'rgba(14, 116, 144, 0.12)'; ctx.fillRect(0, 0, W, H);
  } else if (lighting === 'warm') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.06)'; ctx.fillRect(0, 0, W, H);
  }

  const vig = ctx.createRadialGradient(W / 2, H * 0.44, W * 0.25, W / 2, H * 0.5, H * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}
`;
