// Deterministic Explainer Visual Engine installed into <projDir>/src/core/explainerKit.js
export const EXPLAINER_KIT_SOURCE = `import { clamp, eio } from './lib.js';
import { drawPostProcessV2 } from './kit.detail.js';

function drawBackdrop(ctx, W, H, backdrop = 'gradient', t = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (backdrop === 'lab') {
    g.addColorStop(0, '#0b132b');
    g.addColorStop(0.65, '#1c2541');
    g.addColorStop(1, '#0f172a');
  } else if (backdrop === 'room') {
    g.addColorStop(0, '#1e293b');
    g.addColorStop(0.7, '#334155');
    g.addColorStop(1, '#0f172a');
  } else if (backdrop === 'solid') {
    g.addColorStop(0, '#0f172a');
    g.addColorStop(1, '#0f172a');
  } else {
    g.addColorStop(0, '#0a1128');
    g.addColorStop(0.55, '#162447');
    g.addColorStop(1, '#0b132b');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Subtle scientific grid
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 2;
  const step = 90;
  for (let x = 0; x <= W; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();

  // Soft ambient glow
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.42, 40, W * 0.5, H * 0.42, 480);
  rg.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
  rg.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
}

function drawFlatSubjectFigure(ctx, cx, cy, scale = 1, xrayOrgan = '', t = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Clean flat medical/diagram silhouette (one optional subject)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 5;

  // Head
  ctx.beginPath();
  ctx.arc(0, -240, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Torso
  ctx.beginPath();
  ctx.roundRect(-86, -170, 172, 260, 48);
  ctx.fill();
  ctx.stroke();

  // Arms
  ctx.beginPath();
  ctx.roundRect(-132, -155, 36, 195, 18);
  ctx.roundRect(96, -155, 36, 195, 18);
  ctx.fill();
  ctx.stroke();

  // Legs
  ctx.beginPath();
  ctx.roundRect(-68, 100, 54, 210, 22);
  ctx.roundRect(14, 100, 54, 210, 22);
  ctx.fill();
  ctx.stroke();

  // X-ray scan line
  const scanY = -220 + ((Math.sin(t * 2.2) + 1) * 0.5) * 320;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-120, scanY);
  ctx.lineTo(120, scanY);
  ctx.stroke();

  ctx.restore();
}

function drawOrgan(ctx, organ = 'brain', cx, cy, s = 1, t = 0, variant = 0) {
  const pulse = 1 + Math.sin(t * 5) * 0.06;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s * pulse, s * pulse);

  // Highlight halo
  const halo = ctx.createRadialGradient(0, 0, 20, 0, 0, 190);
  halo.addColorStop(0, variant === 2 ? 'rgba(244, 63, 94, 0.35)' : 'rgba(56, 189, 248, 0.28)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 190, 0, Math.PI * 2);
  ctx.fill();

  const org = String(organ || 'brain').toLowerCase();
  if (org === 'heart') {
    ctx.fillStyle = '#e11d48';
    ctx.strokeStyle = '#fda4af';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 110);
    ctx.bezierCurveTo(-150, 20, -140, -110, -45, -110);
    ctx.bezierCurveTo(-10, -110, 0, -70, 0, -55);
    ctx.bezierCurveTo(0, -70, 10, -110, 45, -110);
    ctx.bezierCurveTo(140, -110, 150, 20, 0, 110);
    ctx.fill();
    ctx.stroke();
  } else if (org === 'eye') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, 145, 82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-14, -14, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (org === 'lungs') {
    ctx.fillStyle = '#fb7185';
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 64, 10, 52, 105, side * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, -130);
    ctx.lineTo(0, -35);
    ctx.stroke();
  } else if (org === 'stomach' || org === 'gut') {
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 95, 72, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (org === 'blood_vessels') {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-120, 80);
    ctx.quadraticCurveTo(-20, -90, 120, -40);
    ctx.moveTo(-40, 10);
    ctx.quadraticCurveTo(30, 70, 110, 90);
    ctx.stroke();
  } else {
    // Default: brain
    ctx.fillStyle = '#f472b6';
    ctx.strokeStyle = '#fbcfe8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(-34, -8, 72, 88, -0.1, 0, Math.PI * 2);
    ctx.ellipse(34, -8, 72, 88, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#9d174d';
    ctx.lineWidth = 5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(i * 42, -14 + Math.abs(i) * 14, 24, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawLabelPill(ctx, text, x, y, bg = '#0ea5e9', fg = '#ffffff') {
  if (!text) return;
  ctx.save();
  ctx.font = '800 38px Inter, system-ui, sans-serif';
  const w = Math.min(860, ctx.measureText(text).width + 64);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 34, w, 68, 34);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 2, w - 36);
  ctx.restore();
}

export function drawExplainerScene(ctx, W, H, sc, opts = {}) {
  const { t = 0, lt = 0, d = 3, variant = 0 } = opts;
  const p = eio(clamp(lt / Math.max(0.4, d), 0, 1));
  const vtype = sc.visual_type || 'body_diagram';
  const cam = sc.camera_style || (variant === 0 ? 'pull-out' : variant === 1 ? 'push-in' : 'pan-right');
  const z = variant === 2 ? 1.18 + 0.06 * p : variant === 1 ? 1.08 + 0.05 * p : 1.0 + 0.04 * p;
  const panX = cam === 'pan-left' ? -28 * p : cam === 'pan-right' ? 28 * p : 0;

  ctx.save();
  drawBackdrop(ctx, W, H, sc.backdrop || 'gradient', t);

  ctx.translate(W / 2 + panX, H * 0.44);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -H * 0.44);

  const cx = W * 0.5;
  const cy = H * 0.44;

  if (vtype === 'body_diagram' || vtype === 'icon_scene') {
    if (variant === 0) {
      drawFlatSubjectFigure(ctx, cx - 150, cy + 40, 0.85, sc.subject, t);
      drawOrgan(ctx, sc.subject || 'brain', cx + 150, cy - 20, 1.0, t, variant);
    } else if (variant === 1) {
      drawFlatSubjectFigure(ctx, cx, cy + 50, 0.92, sc.subject, t);
      drawOrgan(ctx, sc.subject || 'brain', cx, cy - 110, 0.82, t, variant);
    } else {
      drawOrgan(ctx, sc.subject || 'brain', cx, cy - 30, 1.45, t, variant);
    }
    drawLabelPill(ctx, sc.label || String(sc.subject || 'Body System').toUpperCase(), cx, H * 0.68, '#0284c7');
  } else if (vtype === 'clock' || vtype === 'timeline') {
    const r = variant === 2 ? 210 : 185;
    ctx.save();
    ctx.translate(cx, cy - 30);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = i % 3 === 0 ? '#f8fafc' : '#64748b';
      ctx.lineWidth = i % 3 === 0 ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - 28), Math.sin(a) * (r - 28));
      ctx.lineTo(Math.cos(a) * (r - 12), Math.sin(a) * (r - 12));
      ctx.stroke();
    }

    const baseHours = Number(sc.value) || 12;
    const prog = variant === 0 ? p * 0.5 : variant === 1 ? 0.5 + p * 0.5 : 1;
    const hourAngle = -Math.PI / 2 + ((baseHours * prog) / 12) * Math.PI * 2;
    const minAngle = -Math.PI / 2 + prog * Math.PI * 4;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(hourAngle) * (r * 0.52), Math.sin(hourAngle) * (r * 0.52));
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(minAngle) * (r * 0.76), Math.sin(minAngle) * (r * 0.76));
    ctx.stroke();
    ctx.restore();

    // Progress bar below clock
    const barW = 620;
    const pct = clamp((Number(sc.value) || 24) / 48, 0.1, 1) * (variant === 0 ? 0.5 + 0.5 * p : 1);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, H * 0.62, barW, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, H * 0.62, barW * pct, 24, 12);
    ctx.fill();

    drawLabelPill(ctx, sc.label || (sc.value ? sc.value + ' ' + (sc.unit || 'Hours') : 'Timeline'), cx, H * 0.69, '#0369a1');
  } else if (vtype === 'counter') {
    const targetVal = Number(sc.value) || 48;
    const shown = Math.round(targetVal * (variant === 0 ? 0.4 * p : variant === 1 ? 0.4 + 0.6 * p : 1));
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 156px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(shown) + (sc.unit ? ' ' + sc.unit : ''), cx, cy - 30);
    drawLabelPill(ctx, sc.label || String(sc.subject || 'Metric'), cx, H * 0.66, '#1d4ed8');
  } else if (vtype === 'warning_card') {
    const pulse = 1 + Math.sin(t * 7) * 0.05;
    ctx.save();
    ctx.translate(cx, cy - 30);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.2)';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(-340, -190, 680, 380, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -130);
    ctx.lineTo(-105, 50);
    ctx.lineTo(105, 50);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 96px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 0, 26);
    ctx.restore();
    drawLabelPill(ctx, sc.label || 'CRITICAL WARNING', cx, H * 0.68, '#b91c1c');
  } else if (vtype === 'comparison') {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(90, cy - 210, 420, 380, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(570, cy - 210, 420, 380, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 42px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sc.items?.[0] || 'Normal', 300, cy - 20, 380);
    ctx.fillText(sc.items?.[1] || 'Deprived', 780, cy - 20, 380);
    drawLabelPill(ctx, sc.label || 'Comparison', cx, H * 0.68, '#0284c7');
  } else if (vtype === 'chart') {
    const vals = [0.35, 0.55, 0.78, 0.95];
    const barW = 100;
    const gap = 54;
    const startX = cx - ((vals.length * barW + (vals.length - 1) * gap) / 2);
    vals.forEach((v, idx) => {
      const h = 340 * v * (variant === 0 ? p : 1);
      ctx.fillStyle = idx === vals.length - 1 ? '#f43f5e' : '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(startX + idx * (barW + gap), cy + 160 - h, barW, h, 14);
      ctx.fill();
    });
    drawLabelPill(ctx, sc.label || String(sc.subject || 'Trend'), cx, H * 0.68, '#0284c7');
  } else {
    // cause_effect_arrow / labeled_diagram
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(100, cy - 110, 340, 180, 24);
    ctx.roundRect(640, cy - 110, 340, 180, 24);
    ctx.fill();
    ctx.stroke();

    // Animated arrow
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(465, cy - 20);
    ctx.lineTo(465 + 150 * (variant === 0 ? p : 1), cy - 20);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 34px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sc.items?.[0] || sc.subject || 'Cause', 270, cy - 15, 310);
    ctx.fillText(sc.items?.[1] || sc.label || 'Effect', 810, cy - 15, 310);
    drawLabelPill(ctx, sc.label || String(sc.subject || 'Mechanism'), cx, H * 0.68, '#0284c7');
  }

  ctx.restore();
  drawPostProcessV2(ctx, W, H, ['sparkle'], 'warm', t);
}
`;
