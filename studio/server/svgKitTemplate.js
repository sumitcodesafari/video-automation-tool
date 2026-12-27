import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SVG_DIR = path.resolve(__dirname, '..', '..', 'faceless-shorts', 'assets', 'svg');

export function getSvgCatalog(svgDir = DEFAULT_SVG_DIR) {
  try {
    const mPath = path.join(svgDir, 'manifest.json');
    if (fs.existsSync(mPath)) {
      return JSON.parse(fs.readFileSync(mPath, 'utf8')).assets || [];
    }
  } catch {}
  return [];
}

export function buildSvgKitSource(svgDir = DEFAULT_SVG_DIR) {
  const uris = {};
  const faces = {};
  for (const a of getSvgCatalog(svgDir)) {
    if (a?.id && a?.face) faces[a.id] = a.face;
  }
  if (fs.existsSync(svgDir)) {
    for (const f of fs.readdirSync(svgDir)) {
      if (!f.toLowerCase().endsWith('.svg')) continue;
      const id = f.replace(/\.svg$/i, '');
      const raw = fs.readFileSync(path.join(svgDir, f), 'utf8').replace(/\s+/g, ' ').trim();
      uris[id] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
    }
  }

  return `import { ctx } from './lib.js';

const SVG_URIS = ${JSON.stringify(uris)};
const SVG_FACES = ${JSON.stringify(faces)};
export const SVG_IDS = Object.keys(SVG_URIS);
const CACHE = {};

await Promise.all(
  SVG_IDS.map((id) => new Promise((resolve) => {
    const img = new Image();
    img.onload = async () => {
      try { if (img.decode) await img.decode(); } catch {}
      CACHE[id] = img;
      resolve();
    };
    img.onerror = () => resolve();
    img.src = SVG_URIS[id];
  }))
);

export function hasSvg(id) {
  return Boolean(CACHE[id]);
}

/** Draw a preloaded SVG centered horizontally at x, grounded at y (anchor='bottom') or centered (anchor='center'). */
export function drawSvg(id, x, y, w, h, opts = {}) {
  const img = CACHE[id];
  if (!img) return false;
  const { flip = false, rot = 0, alpha = 1, bob = 0, anchor = 'bottom', expression = '', color = '', tint = '', t = 0 } = opts || {};
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y + bob);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  const dy = anchor === 'center' ? -h / 2 : -h;
  const col = String(color || tint || '').toLowerCase().trim();
  if (col) {
    if (/black|crow|raven|dark|charcoal|^#0|^#1[0-9a-f]|^#2[0-9a-f]/.test(col)) {
      ctx.filter = 'grayscale(1) brightness(0.3) contrast(1.25)';
    } else if (/white|dove|ivory|snow|^#f[0-9a-f]|^#e[0-9a-f]/.test(col)) {
      ctx.filter = 'grayscale(1) brightness(1.45) contrast(1.05)';
    } else if (/brown|tan|wood|amber/.test(col)) {
      ctx.filter = 'sepia(0.85) brightness(0.75) saturate(1.4)';
    } else if (/gold|yellow/.test(col)) {
      ctx.filter = 'sepia(1) saturate(2.5) brightness(1.05)';
    } else if (/green|emerald/.test(col)) {
      ctx.filter = 'hue-rotate(-85deg) saturate(1.3)';
    } else if (/red|crimson|scarlet/.test(col)) {
      ctx.filter = 'hue-rotate(140deg) saturate(1.6)';
    }
  }
  ctx.drawImage(img, -w / 2, dy, w, h);
  if (col) ctx.filter = 'none';

  const emo = String(expression || '').toLowerCase();
  const face = SVG_FACES[id];
  if (emo && face) {
    const fx = (face.x - 0.5) * w;
    const fy = dy + face.y * h;
    const fr = face.r * Math.min(w, h);
    const eyeDx = fr * 0.38;
    const eyeY = fy - fr * 0.06;
    ctx.lineCap = 'round';
    if (/angry|furious|mad|determined|fierce/.test(emo)) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(2.5, fr * 0.11);
      ctx.beginPath();
      ctx.moveTo(fx - eyeDx - fr * 0.22, eyeY - fr * 0.26);
      ctx.lineTo(fx - eyeDx + fr * 0.14, eyeY - fr * 0.1);
      ctx.moveTo(fx + eyeDx + fr * 0.22, eyeY - fr * 0.26);
      ctx.lineTo(fx + eyeDx - fr * 0.14, eyeY - fr * 0.1);
      ctx.stroke();
      if (/angry|furious|mad/.test(emo)) {
        ctx.beginPath();
        ctx.moveTo(fx - fr * 0.26, fy + fr * 0.44);
        ctx.quadraticCurveTo(fx, fy + fr * 0.26, fx + fr * 0.26, fy + fr * 0.44);
        ctx.stroke();
      }
    } else if (/fear|scared|surprised|shock|panic|worried/.test(emo)) {
      // Wide shocked eyes + raised brows + open O mouth + sweat drop
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(2, fr * 0.08);
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(fx + sx * eyeDx, eyeY, fr * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(fx + sx * eyeDx, eyeY, fr * 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      }
      ctx.beginPath();
      ctx.ellipse(fx, fy + fr * 0.4, fr * 0.16, fr * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#7f1d1d';
      ctx.fill();
      ctx.stroke();
      const dropY = fy - fr * 0.35 + ((t * 25) % 14);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(fx + fr * 0.85, dropY, Math.max(3, fr * 0.14), 0, Math.PI * 2);
      ctx.fill();
    } else if (/sad|cry|grief|sorrow|regret/.test(emo)) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(2.5, fr * 0.1);
      ctx.beginPath();
      ctx.moveTo(fx - eyeDx - fr * 0.2, eyeY - fr * 0.16);
      ctx.lineTo(fx - eyeDx + fr * 0.16, eyeY - fr * 0.28);
      ctx.moveTo(fx + eyeDx + fr * 0.2, eyeY - fr * 0.16);
      ctx.lineTo(fx + eyeDx - fr * 0.16, eyeY - fr * 0.28);
      ctx.moveTo(fx - fr * 0.24, fy + fr * 0.44);
      ctx.quadraticCurveTo(fx, fy + fr * 0.26, fx + fr * 0.24, fy + fr * 0.44);
      ctx.stroke();
      // Glistening blue tears
      const tearOff = (t * 28) % (fr * 0.45);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(fx - eyeDx, eyeY + fr * 0.22 + tearOff, Math.max(2.5, fr * 0.11), 0, Math.PI * 2);
      ctx.arc(fx + eyeDx, eyeY + fr * 0.22 + tearOff, Math.max(2.5, fr * 0.11), 0, Math.PI * 2);
      ctx.fill();
    } else if (/sleep|rest|nap/.test(emo)) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(2.5, fr * 0.1);
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(fx + sx * eyeDx, eyeY, fr * 0.18, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }
      ctx.fillStyle = '#475569';
      ctx.font = 'bold ' + Math.max(14, Math.round(fr * 0.48)) + 'px sans-serif';
      const zy = fy - fr * 0.85 - ((t * 22) % 24);
      ctx.fillText('Z', fx + fr * 0.65, zy);
      ctx.fillText('z', fx + fr * 0.95, zy - fr * 0.35);
    } else if (/happy|joy|laugh|relief|cheer|devot/.test(emo)) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
      ctx.beginPath();
      ctx.ellipse(fx - fr * 0.56, fy + fr * 0.18, fr * 0.18, fr * 0.1, 0, 0, Math.PI * 2);
      ctx.ellipse(fx + fr * 0.56, fy + fr * 0.18, fr * 0.18, fr * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}
`;
}
