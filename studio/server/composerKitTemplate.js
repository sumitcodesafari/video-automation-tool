export const COMPOSER_KIT_SOURCE = `// Deterministic Reusable Visual Kit for Faceless-Shorts Composer (Relatability Patch)
// Layered era-accurate backgrounds, age-proportioned characters, action micro-poses,
// parallax depth, secondary life, explainer helpers, effects & lighting.

function parseColorFromDesc(desc, fallback, isVillain = false) {
  const d = String(desc || '').toLowerCase();
  if (/blue|azure|indigo/.test(d)) return isVillain ? '#1e3a8a' : '#2563eb';
  if (/gold|yellow|saffron|amber/.test(d)) return isVillain ? '#b45309' : '#eab308';
  if (/red|crimson|maroon|scarlet/.test(d)) return isVillain ? '#991b1b' : '#dc2626';
  if (/green|emerald|olive/.test(d)) return isVillain ? '#14532d' : '#16a34a';
  if (/purple|violet|magenta/.test(d)) return isVillain ? '#581c87' : '#9333ea';
  if (/orange/.test(d)) return '#ea580c';
  if (/white|ivory|silver/.test(d)) return '#e2e8f0';
  if (/black|dark|shadow|charcoal/.test(d)) return '#1e293b';
  if (/brown|earth|rust|leather|torn/.test(d)) return '#92400e';
  if (/pink|rose/.test(d)) return '#ec4899';
  return fallback;
}

function parseSkinFromDesc(desc) {
  const d = String(desc || '').toLowerCase();
  if (/blue skin|blue-skinned|sky-blue|azure skin/.test(d)) return '#60a5fa';
  if (/dark|demon|asura|shadow|black/.test(d)) return '#475569';
  if (/green/.test(d)) return '#4ade80';
  if (/pale|fair|ivory/.test(d)) return '#fde68a';
  if (/brown|tan|bronze|wheat/.test(d)) return '#d97706';
  return '#f1c27d';
}

const PALETTES = {
  day: { skyTop: '#1e3a5f', skyBot: '#93c5fd', sun: '#fef08a', far: '#334155', mid: '#1e293b', ground: '#8c6535', groundDark: '#5c3d1e' },
  dusk: { skyTop: '#311042', skyBot: '#f97316', sun: '#fde047', far: '#4c1d95', mid: '#2e1065', ground: '#4a2511', groundDark: '#270e02' },
  night: { skyTop: '#040712', skyBot: '#1e293b', sun: '#e2e8f0', far: '#0f172a', mid: '#090d16', ground: '#1e1b2e', groundDark: '#0d0b18' },
};

function drawTorch(ctx, x, y, t) {
  ctx.fillStyle = '#5c3a21';
  ctx.fillRect(x - 5, y, 10, 44);
  const flick = Math.sin(t * 14 + x) * 3;
  ctx.save();
  ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
  ctx.beginPath();
  ctx.arc(x, y - 8, 28 + flick, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(x + flick * 0.4, y - 8, 9, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawBackground(ctx, W, H, bgId = 'palace', timeOfDay = 'day', t = 0, camOffset = 0, era = 'ancient') {
  const pal = PALETTES[timeOfDay] || PALETTES.day;
  const groundY = Math.round(H * 0.77); // <= 23% flat ground

  // Layer 1: Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, groundY);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(1, pal.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, groundY);

  // Sun (day/dusk) OR Moon+Stars (night) - never both together
  ctx.save();
  ctx.fillStyle = pal.sun;
  ctx.shadowColor = pal.sun;
  ctx.shadowBlur = 45;
  ctx.beginPath();
  ctx.arc(W * 0.78 - camOffset * 0.12, H * 0.15, timeOfDay === 'night' ? 48 : 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (timeOfDay === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 30; i++) {
      const sx = (i * 197 + 43) % W;
      const sy = (i * 131 + 29) % (groundY * 0.55);
      const r = 1.2 + (i % 3) * 0.7 + Math.sin(t * 2 + i) * 0.4;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.5, r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Secondary life: distant birds
    ctx.strokeStyle = 'rgba(15,23,42,0.55)';
    ctx.lineWidth = 2.5;
    for (let b = 0; b < 4; b++) {
      const bx = ((b * 230 + t * 42) % (W + 120)) - 60;
      const by = H * 0.14 + b * 36 + Math.sin(t * 4 + b) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 12, by + 4);
      ctx.quadraticCurveTo(bx - 4, by - 6, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 6, bx + 12, by + 4);
      ctx.stroke();
    }
  }

  // Layer 2: Far parallax hills
  ctx.fillStyle = pal.far;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= W; x += 80) {
    const h = Math.sin((x + camOffset * 0.25) * 0.005) * 85 + 170;
    ctx.lineTo(x, groundY - h);
  }
  ctx.lineTo(W, groundY);
  ctx.closePath();
  ctx.fill();

  // Layer 3: Midground location library (era-aware)
  const id = String(bgId || 'palace').toLowerCase();
  const isModernEra = era === 'modern' || era === 'future';
  ctx.save();
  ctx.translate(-camOffset * 0.5, 0);

  if (/prison|dungeon|cell|jail/.test(id)) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-60, groundY - 640, W + 120, 640);
    // Stone bricks
    ctx.strokeStyle = 'rgba(15,23,42,0.45)';
    ctx.lineWidth = 2;
    for (let ry = groundY - 600; ry < groundY; ry += 60) {
      ctx.beginPath(); ctx.moveTo(-60, ry); ctx.lineTo(W + 60, ry); ctx.stroke();
    }
    // Cell window + iron bars
    ctx.fillStyle = '#070b14';
    ctx.fillRect(180, groundY - 520, W - 360, 350);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 10;
    for (let bx = 230; bx <= W - 230; bx += 72) {
      ctx.beginPath(); ctx.moveTo(bx, groundY - 520); ctx.lineTo(bx, groundY - 170); ctx.stroke();
    }
    // Flickering torches & chains
    drawTorch(ctx, 110, groundY - 400, t);
    drawTorch(ctx, W - 110, groundY - 400, t);
  } else if (/river|water|ocean|sea|storm|bank/.test(id)) {
    ctx.fillStyle = timeOfDay === 'night' ? '#0c4a6e' : '#0284c7';
    ctx.fillRect(-100, groundY - 185, W + 200, 200);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 4;
    for (let wy = 0; wy < 4; wy++) {
      ctx.beginPath();
      for (let wx = -40; wx <= W + 40; wx += 40) {
        const y = groundY - 150 + wy * 38 + Math.sin(wx * 0.03 + t * 4 + wy) * 9;
        if (wx === -40) ctx.moveTo(wx, y);
        else ctx.lineTo(wx, y);
      }
      ctx.stroke();
    }
    // Reeds on bank
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 5;
    for (const rx of [90, 120, 940, 975]) {
      ctx.beginPath(); ctx.moveTo(rx, groundY + 10); ctx.lineTo(rx + Math.sin(t * 2) * 8, groundY - 95); ctx.stroke();
    }
  } else if (/village|gokul|meadow|hut/.test(id)) {
    // Huts
    for (const hx of [130, 820]) {
      ctx.fillStyle = '#b48a5a';
      ctx.fillRect(hx - 85, groundY - 170, 170, 170);
      ctx.fillStyle = '#78350f';
      ctx.beginPath(); ctx.moveTo(hx - 105, groundY - 170); ctx.lineTo(hx, groundY - 270); ctx.lineTo(hx + 105, groundY - 170); ctx.closePath(); ctx.fill();
    }
    // Trees & clay pots
    for (const tx of [330, 670]) {
      ctx.fillStyle = '#5c3a21'; ctx.fillRect(tx - 14, groundY - 240, 28, 240);
      ctx.fillStyle = timeOfDay === 'night' ? '#14532d' : '#15803d';
      ctx.beginPath(); ctx.arc(tx, groundY - 270, 82, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#9a3412';
    ctx.beginPath(); ctx.arc(240, groundY - 18, 22, 0, Math.PI * 2); ctx.fill();
    // Distant cow silhouette
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(720, groundY - 56, 64, 34);
    ctx.fillRect(712, groundY - 68, 24, 22);
  } else if (/temple/.test(id)) {
    ctx.fillStyle = '#d6b88d';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.fillRect(240, groundY - 380, W - 480, 380);
    ctx.beginPath(); ctx.moveTo(220, groundY - 380); ctx.lineTo(W / 2, groundY - 620); ctx.lineTo(W - 220, groundY - 380); ctx.closePath(); ctx.fill(); ctx.stroke();
    drawTorch(ctx, 210, groundY - 220, t);
    drawTorch(ctx, W - 210, groundY - 220, t);
  } else if (/forest|jungle/.test(id)) {
    for (const tx of [100, 290, 540, 790, 970]) {
      ctx.fillStyle = '#5c3a21'; ctx.fillRect(tx - 18, groundY - 310, 36, 310);
      ctx.fillStyle = timeOfDay === 'night' ? '#064e3b' : '#166534';
      ctx.beginPath(); ctx.arc(tx, groundY - 340, 110, 0, Math.PI * 2); ctx.fill();
    }
  } else if (/market/.test(id)) {
    for (const [mx, col] of [[180, '#dc2626'], [540, '#eab308'], [880, '#2563eb']]) {
      ctx.fillStyle = '#78350f'; ctx.fillRect(mx - 80, groundY - 190, 160, 190);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(mx - 100, groundY - 190); ctx.lineTo(mx + 100, groundY - 190); ctx.lineTo(mx + 85, groundY - 245); ctx.lineTo(mx - 85, groundY - 245); ctx.closePath(); ctx.fill();
    }
  } else if (/battle/.test(id)) {
    // Banners & rocks
    for (const bx of [160, 880]) {
      ctx.fillStyle = '#475569'; ctx.fillRect(bx, groundY - 340, 10, 340);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(bx + 10, groundY - 340); ctx.lineTo(bx + 90 + Math.sin(t * 4) * 10, groundY - 310); ctx.lineTo(bx + 10, groundY - 280); ctx.closePath(); ctx.fill();
    }
  } else if (isModernEra && /city|lab|modern|street|office/.test(id)) {
    ctx.fillStyle = pal.mid;
    for (let i = 0; i < 6; i++) {
      const bx = i * 200 - 40;
      const bh = 250 + (i % 3) * 120;
      ctx.fillRect(bx, groundY - bh, 170, bh);
    }
  } else {
    // Default: Palace / Courtyard / Arena (ancient/medieval)
    ctx.fillStyle = timeOfDay === 'night' ? '#1e2436' : '#d6b88d';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    for (const px of [110, 330, 630, 850]) {
      ctx.fillRect(px, groundY - 460, 74, 460);
      ctx.strokeRect(px, groundY - 460, 74, 460);
      ctx.beginPath(); ctx.arc(px + 37, groundY - 460, 45, Math.PI, 0); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = timeOfDay === 'night' ? '#29324b' : '#b89463';
    ctx.beginPath(); ctx.arc(W / 2, groundY - 340, 150, Math.PI, 0); ctx.lineTo(W / 2 + 150, groundY); ctx.lineTo(W / 2 - 150, groundY); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (timeOfDay !== 'day') {
      drawTorch(ctx, 260, groundY - 240, t);
      drawTorch(ctx, W - 260, groundY - 240, t);
    }
  }
  ctx.restore();

  // Layer 4: Textured Ground with perspective lines (<= 23% of frame)
  const gGrad = ctx.createLinearGradient(0, groundY, 0, H);
  gGrad.addColorStop(0, pal.ground);
  gGrad.addColorStop(1, pal.groundDark);
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, groundY, W, H - groundY);

  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  for (let gx = -2; gx <= 4; gx++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + gx * 140, groundY);
    ctx.lineTo(W / 2 + gx * 360 - camOffset * 0.85, H);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(W, groundY); ctx.stroke();
}

export function drawCharacter(ctx, spec, charDesc = '', t = 0, lt = 0, d = 4) {
  const {
    id = 'Hero',
    pose = 'idle',
    expression = 'determined',
    x = 0.5,
    y = 0.76,
    scale = 1.0,
    flip = false,
  } = spec || {};

  const isObj = charDesc && typeof charDesc === 'object';
  const desc = isObj ? JSON.stringify(charDesc) : String(charDesc || id);
  const roleHint = String((isObj ? charDesc.role : '') || spec?.role || '').toLowerCase();
  const low = (desc + ' ' + id + ' ' + roleHint).toLowerCase();
  const isVillain = roleHint === 'villain' || roleHint === 'monster' || (/villain|demon|asura|monster|evil|king|antagonist|cruel/.test(low) && roleHint !== 'hero');
  const skin = (isObj && charDesc.skin) ? charDesc.skin : parseSkinFromDesc(low);
  const outfit = (isObj && charDesc.outfit_color) ? charDesc.outfit_color : parseColorFromDesc(desc, isVillain ? '#991b1b' : '#2563eb', isVillain);

  const age = (isObj && charDesc.age) ? charDesc.age : (roleHint === 'baby' || /baby|infant|newborn/.test(low)
    ? 'baby'
    : roleHint === 'child' || (/child|boy|girl|young/.test(low) && !/adult|king/.test(low))
      ? 'child'
      : roleHint === 'elder' || /elder|old|sage|wise/.test(low)
        ? 'elder'
        : 'adult');

  const build = (isObj && charDesc.build) ? charDesc.build : (/tall|giant|mighty/.test(low) ? 'tall' : /short|tiny/.test(low) ? 'short' : /wide|heavy|muscular|broad/.test(low) ? 'wide' : 'normal');
  const hasCrown = (isObj && charDesc.headwear) ? /crown|peacock/.test(String(charDesc.headwear).toLowerCase()) : /crown|king|prince|royal|queen|peacock/.test(low);
  const hasPeacock = (isObj && charDesc.headwear) ? /peacock/.test(String(charDesc.headwear).toLowerCase()) : /peacock/.test(low);
  const hasBeard = /beard|mustache|king|sage|elder/.test(low);
  const isDemon = roleHint === 'monster' || roleHint === 'beast' || /demon|monster|asura/.test(low);

  const cx = x <= 1 ? x * 1080 : x;
  const cy = y <= 1 ? y * 1920 : y;

  // Baby variant: swaddled bundle with large head, never standing
  if (age === 'baby') {
    const bs = (scale || 1.0) * 1.9;
    ctx.save();
    ctx.translate(cx, cy - 35);
    ctx.scale(flip ? -bs : bs, bs);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 36, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(-18, -12, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(-24, -14, 3, 0, Math.PI * 2); ctx.arc(-12, -14, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  const ageScale = age === 'child' ? 0.78 : 1.0;
  const buildX = build === 'wide' ? 1.2 : build === 'short' ? 0.92 : 1.0;
  const buildY = build === 'tall' ? 1.12 : build === 'short' ? 0.88 : 1.0;
  const s = (scale || 1.0) * ageScale * 2.2;

  const p = Math.min(1, Math.max(0, lt / Math.max(0.5, d)));
  const bob = pose === 'walk' || pose === 'run'
    ? Math.abs(Math.sin(t * (pose === 'run' ? 9 : 5))) * 12
    : Math.sin(t * 2.2) * 4;

  ctx.save();
  ctx.translate(cx, cy - bob);
  ctx.scale((flip ? -1 : 1) * s * buildX, s * buildY);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(0, bob / (s * buildY) + 6, 56, 14, 0, 0, Math.PI * 2); ctx.fill();

  const walkSwing = pose === 'walk' ? Math.sin(t * 5) * 0.45 : pose === 'run' ? Math.sin(t * 9) * 0.78 : 0;
  const crouchDrop = pose === 'sit' || pose === 'crouch' || pose === 'pray' || pose === 'kneel' ? 48 : 0;

  // Fall micro-animation: drop -> bounce -> settle
  if (pose === 'fall') {
    const fallRot = p < 0.5 ? p * 2 * 1.35 : p < 0.75 ? 1.35 - (p - 0.5) * 0.4 : 1.25;
    ctx.translate(0, -30 * (1 - p));
    ctx.rotate(fallRot);
  }

  // Fight micro-animation: wind-up (0..0.3) -> strike (0.3..0.6) -> impact (0.6..1.0)
  const fightArm = pose === 'fight'
    ? (p < 0.3 ? -2.4 : p < 0.6 ? -0.9 : -1.3)
    : 0;

  const drawLimb = (x1, y1, ang, len, wid, col, shoeCol = '#334155') => {
    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(ang);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = wid + 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = wid;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke();
    // Hand / Foot tip
    ctx.fillStyle = shoeCol;
    ctx.beginPath(); ctx.arc(0, len, wid * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };

  // Legs + Feet
  if (pose === 'sit' || pose === 'crouch' || pose === 'kneel') {
    drawLimb(-18, -90 + crouchDrop, -0.9, 65, 18, outfit, '#451a03');
    drawLimb(18, -90 + crouchDrop, -0.5, 65, 18, outfit, '#451a03');
  } else {
    drawLimb(-18, -110, walkSwing, 105, 18, skin, '#451a03');
    drawLimb(18, -110, -walkSwing, 105, 18, skin, '#451a03');
  }

  // Torso (angular shoulders for villain, rounded for hero)
  const sway = Math.sin(t * 3) * 3;
  ctx.fillStyle = outfit;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(isVillain ? -46 : -36, -225 + crouchDrop);
  ctx.lineTo(isVillain ? 46 : 36, -225 + crouchDrop);
  ctx.lineTo(48 + sway, -95 + crouchDrop * 0.5);
  ctx.lineTo(-48 + sway, -95 + crouchDrop * 0.5);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.fillRect(-40, -155 + crouchDrop * 0.7, 80, 14);

  // Arms + Hands
  let lArm = 0.25 - walkSwing * 0.8;
  let rArm = -0.25 + walkSwing * 0.8;
  if (pose === 'point') rArm = -1.4;
  else if (pose === 'pray' || pose === 'bow') { lArm = -0.9; rArm = 0.9; }
  else if (pose === 'fight') { lArm = -0.9; rArm = fightArm; }
  else if (pose === 'hold' || pose === 'hold-baby' || pose === 'carry-basket' || pose === 'grab') { lArm = -0.85; rArm = -1.05; }
  else if (pose === 'cry') { lArm = -2.2; rArm = 2.2; }
  else if (pose === 'shield') { lArm = -1.6; rArm = -1.6; }
  else if (pose === 'throw') { lArm = 0.4; rArm = -2.1 + p * 1.4; }
  else if (pose === 'embrace') { lArm = -1.2; rArm = -1.2; }

  drawLimb(-38, -212 + crouchDrop, lArm, 88, 15, skin, skin);
  drawLimb(38, -212 + crouchDrop, rArm, 88, 15, skin, skin);

  // Held baby or basket attached directly to hands!
  if (pose === 'hold-baby') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.ellipse(42, -165 + crouchDrop, 26, 16, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath(); ctx.arc(28, -172 + crouchDrop, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (pose === 'carry-basket') {
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.ellipse(0, -328 + crouchDrop, 44, 18, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // Impact burst for fight pose
  if (pose === 'fight' && p >= 0.55 && p <= 0.85) {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 4;
    for (let a = 0; a < 6; a++) {
      const ang = a * (Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(85 + Math.cos(ang) * 14, -190 + Math.sin(ang) * 14);
      ctx.lineTo(85 + Math.cos(ang) * 38, -190 + Math.sin(ang) * 38);
      ctx.stroke();
    }
  }

  // Neck & Head (larger ratio for child)
  const headR = age === 'child' ? 49 : 44;
  ctx.fillStyle = skin;
  ctx.fillRect(-11, -245 + crouchDrop, 22, 24);
  ctx.beginPath(); ctx.arc(0, -282 + crouchDrop, headR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Hair / Horns / Crown
  if (isDemon) {
    ctx.fillStyle = '#1e293b';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 22, -315 + crouchDrop); ctx.lineTo(side * 48, -358 + crouchDrop); ctx.lineTo(side * 38, -305 + crouchDrop); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else {
    ctx.fillStyle = age === 'elder' ? '#e2e8f0' : '#0f172a';
    ctx.beginPath(); ctx.arc(0, -292 + crouchDrop, headR + 1, Math.PI, 0); ctx.fill();
  }

  if (hasCrown) {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-28, -320 + crouchDrop); ctx.lineTo(-22, -356 + crouchDrop); ctx.lineTo(-8, -334 + crouchDrop);
    ctx.lineTo(0, -364 + crouchDrop); ctx.lineTo(8, -334 + crouchDrop); ctx.lineTo(22, -356 + crouchDrop); ctx.lineTo(28, -320 + crouchDrop);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (hasPeacock) {
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath(); ctx.ellipse(10, -372 + crouchDrop, 12, 18, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath(); ctx.arc(10, -372 + crouchDrop, 5, 0, Math.PI * 2); ctx.fill();
  }

  // Readable Face with Blinking + Expression
  const blinking = (t % 3.6) < 0.14;
  const eyeY = -284 + crouchDrop;
  for (const side of [-1, 1]) {
    if (blinking) {
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(side * 16 - 7, eyeY); ctx.lineTo(side * 16 + 7, eyeY); ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(side * 16, eyeY, 8.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isDemon ? '#ef4444' : '#0f172a';
      ctx.beginPath(); ctx.arc(side * 16 + 1, eyeY, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.5;
    const tilt = expression === 'angry' ? side * 5 : expression === 'sad' || expression === 'fear' ? -side * 5 : 0;
    ctx.beginPath(); ctx.moveTo(side * 16 - 9, eyeY - 12 - tilt); ctx.lineTo(side * 16 + 9, eyeY - 12 + tilt); ctx.stroke();
  }

  if (hasBeard) {
    ctx.fillStyle = age === 'elder' ? '#e2e8f0' : '#1e293b';
    ctx.beginPath(); ctx.arc(0, -258 + crouchDrop, 26, 0, Math.PI); ctx.fill();
  }

  ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 3.5;
  ctx.beginPath();
  const my = -260 + crouchDrop;
  if (expression === 'happy') ctx.arc(0, my - 4, 11, 0.2, Math.PI - 0.2);
  else if (expression === 'surprised' || expression === 'fear') ctx.ellipse(0, my, 7, 9, 0, 0, Math.PI * 2);
  else if (expression === 'angry' || expression === 'sad') ctx.arc(0, my + 8, 10, Math.PI + 0.3, -0.3);
  else { ctx.moveTo(-9, my); ctx.lineTo(9, my); }
  ctx.stroke();

  ctx.restore();
}

export function drawProp(ctx, spec, t = 0) {
  const { id = 'prop', x = 0.5, y = 0.74, scale = 1.0 } = spec || {};
  const cx = x <= 1 ? x * 1080 : x;
  const cy = y <= 1 ? y * 1920 : y;
  const s = (scale || 1.0) * 1.4;
  const key = String(id).toLowerCase();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.5;

  if (/cradle|basket|baby/.test(key)) {
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.ellipse(0, 0, 58, 28, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.arc(-18, -10, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (/throne|chair/.test(key)) {
    ctx.fillStyle = '#eab308'; ctx.fillRect(-45, -110, 90, 110); ctx.strokeRect(-45, -110, 90, 110);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(-35, -95, 70, 55);
  } else if (/lightning|bolt|thunder/.test(key)) {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.moveTo(10, -140); ctx.lineTo(-28, -40); ctx.lineTo(4, -40); ctx.lineTo(-16, 40); ctx.lineTo(36, -65); ctx.lineTo(2, -65); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (/sword|spear|weapon|mace/.test(key)) {
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(-6, -120, 12, 100); ctx.strokeRect(-6, -120, 12, 100);
    ctx.fillStyle = '#eab308'; ctx.fillRect(-24, -22, 48, 10);
  } else {
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.roundRect(-42, -32, 84, 64, 10); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

export function drawExplainer(ctx, W, H, scene, lt, d) {
  const vt = scene.visual_type || 'scene';
  if (vt === 'scene') return;
  const p = Math.min(1, Math.max(0, lt / Math.max(0.5, d)));

  ctx.save();
  if (vt === 'counter') {
    const val = Math.round((Number(scene.value) || 100) * p);
    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.beginPath(); ctx.roundRect(W * 0.16, H * 0.28, W * 0.68, 220, 24); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 96px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(val) + (scene.unit || ''), W / 2, H * 0.28 + 125);
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 32px Inter, sans-serif';
    ctx.fillText(scene.label || '', W / 2, H * 0.28 + 185);
  } else if (vt === 'timeline' || vt === 'diagram') {
    const items = Array.isArray(scene.items) && scene.items.length ? scene.items : ['Step 1', 'Step 2', 'Step 3'];
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(W * 0.12, H * 0.42); ctx.lineTo(W * 0.12 + W * 0.76 * p, H * 0.42); ctx.stroke();
    items.slice(0, 4).forEach((lbl, idx) => {
      const ix = W * 0.18 + idx * ((W * 0.64) / Math.max(1, items.length - 1));
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(ix, H * 0.42, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 26px Inter, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(lbl).slice(0, 14), ix, H * 0.42 - 44);
    });
  } else if (vt === 'chart') {
    const vals = Array.isArray(scene.items) && scene.items.length ? scene.items : [35, 65, 90];
    vals.slice(0, 4).forEach((v, idx) => {
      const num = Number(v) || 50;
      const bw = 110; const bx = W * 0.18 + idx * 170; const bh = (num / 100) * 320 * p;
      ctx.fillStyle = idx === vals.length - 1 ? '#facc15' : '#3b82f6';
      ctx.fillRect(bx, H * 0.56 - bh, bw, bh);
    });
  } else if (vt === 'map') {
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 7; ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(W * 0.22, H * 0.55); ctx.quadraticCurveTo(W * 0.5, H * 0.3, W * 0.78, H * 0.45); ctx.stroke(); ctx.setLineDash([]);
    for (const [mx, my] of [[W * 0.22, H * 0.55], [W * 0.78, H * 0.45]]) {
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(mx, my, 18, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawEffectsAndLighting(ctx, W, H, effects = [], lighting = 'warm', t = 0) {
  for (const eff of (effects || [])) {
    if (eff === 'rain') {
      ctx.strokeStyle = 'rgba(186,230,253,0.45)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 32; i++) {
        const rx = (i * 97 + t * 180) % W; const ry = (i * 173 + t * 900) % H;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 10, ry + 32); ctx.stroke();
      }
    } else if (eff === 'sparkle' || eff === 'dust') {
      ctx.fillStyle = eff === 'sparkle' ? 'rgba(253,224,71,0.7)' : 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 18; i++) {
        const px = (i * 151 + Math.sin(t + i) * 30) % W; const py = (i * 109 - t * 40 + H * 2) % H;
        ctx.beginPath(); ctx.arc(px, py, eff === 'sparkle' ? 4 : 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  if (lighting === 'dramatic') {
    ctx.fillStyle = 'rgba(127, 29, 29, 0.12)'; ctx.fillRect(0, 0, W, H);
  } else if (lighting === 'cold') {
    ctx.fillStyle = 'rgba(14, 116, 144, 0.1)'; ctx.fillRect(0, 0, W, H);
  }
  const vig = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.25, W / 2, H * 0.5, H * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
}
`;
