import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

function formatAssTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.floor((rem - whole) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function buildAssCaptions(projDir) {
  const linesPath = path.join(projDir, 'data', 'lines.json');
  const scriptPath = path.join(projDir, 'script.json');
  if (!fs.existsSync(linesPath)) return null;

  const linesData = JSON.parse(fs.readFileSync(linesPath, 'utf8'));
  const lines = Array.isArray(linesData) ? linesData : (linesData.lines || []);
  const scriptLines = fs.existsSync(scriptPath)
    ? (JSON.parse(fs.readFileSync(scriptPath, 'utf8')).lines || [])
    : [];

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,50,&H00FFFFFF,&H0015CCFA,&H000A0A0A,&H80000000,-1,0,0,0,100,100,0,0,1,4,2,2,70,70,380,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const start = l.start ?? l.t0 ?? 0;
    const end = l.end ?? l.t1 ?? (start + 2.5);
    const rawCap = l.caps || l.cap || scriptLines[i]?.caps || scriptLines[i]?.cap || l.text || '';
    const formatted = String(rawCap)
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => (w.startsWith('*') ? `{\\c&H0015CCFA&}${w.slice(1)}{\\c&H00FFFFFF&}` : w))
      .join(' ');
    if (formatted) {
      events.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Default,,0,0,0,,${formatted}`);
    }
  }

  const assPath = path.join(projDir, 'data', 'captions.ass');
  fs.writeFileSync(assPath, header + events.join('\n') + '\n');
  return 'data/captions.ass';
}

export function getShotImageFiles(projDir) {
  const dir = path.join(projDir, 'assets', 'shots');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^shot_\d+\.(png|jpg|jpeg|webp)$/i.test(f))
    .sort()
    .map((f) => path.join('assets', 'shots', f));
}

export function renderImagePipelineWithFfmpeg({ projDir, outFile, fps = 30, onLog }) {
  return new Promise((resolve, reject) => {
    const shots = getShotImageFiles(projDir);
    if (shots.length === 0) {
      return reject(new Error('No shot images found in assets/shots'));
    }

    const mixWav = path.join(projDir, 'data', 'mix.wav');
    const narWav = path.join(projDir, 'data', 'narration.wav');
    const audioRel = fs.existsSync(mixWav) ? 'data/mix.wav' : (fs.existsSync(narWav) ? 'data/narration.wav' : null);

    const linesPath = path.join(projDir, 'data', 'lines.json');
    let lineTimings = [];
    if (fs.existsSync(linesPath)) {
      const parsed = JSON.parse(fs.readFileSync(linesPath, 'utf8'));
      lineTimings = Array.isArray(parsed) ? parsed : (parsed.lines || []);
    }

    const assRel = buildAssCaptions(projDir);

    const inputs = [];
    const filterParts = [];
    const concatRefs = [];

    for (let i = 0; i < shots.length; i++) {
      const t0 = lineTimings[i]?.start ?? lineTimings[i]?.t0 ?? (i * 3.5);
      const t1 = lineTimings[i]?.end ?? lineTimings[i]?.t1 ?? (t0 + 3.5);
      const dur = Math.max(1.2, +(t1 - t0).toFixed(2));
      const frames = Math.max(30, Math.round(dur * fps));

      inputs.push('-loop', '1', '-t', String(dur), '-i', shots[i].replace(/\\/g, '/'));

      // Alternate gentle zoom-in and zoom-out Ken Burns motion; slight 4% overscan crops edge watermarks
      const zExpr = i % 2 === 0
        ? `min(zoom+0.0012,1.12)`
        : `if(lte(zoom,1.0),1.12,max(1.001,zoom-0.0012))`;
      filterParts.push(
        `[${i}:v]scale=1124:1998:force_original_aspect_ratio=increase,crop=1080:1920:22:18,` +
        `zoompan=z='${zExpr}':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=${fps},setsar=1[v${i}]`
      );
      concatRefs.push(`[v${i}]`);
    }

    let filterComplex = filterParts.join(';') + `;${concatRefs.join('')}concat=n=${shots.length}:v=1:a=0[vcat]`;
    let finalVideoLabel = '[vcat]';
    if (assRel) {
      filterComplex += `;[vcat]ass=${assRel}[vout]`;
      finalVideoLabel = '[vout]';
    }

    const args = ['-y', ...inputs];
    if (audioRel) args.push('-i', audioRel);
    args.push('-filter_complex', filterComplex, '-map', finalVideoLabel);
    if (audioRel) {
      args.push('-map', `${shots.length}:a`, '-c:a', 'aac', '-b:a', '192k', '-shortest');
    }
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', String(fps), outFile.replace(/\\/g, '/'));

    onLog?.(`[Render FFmpeg] Rendering ${shots.length} AI image shots -> ${outFile} (${fps}fps)...\n`);
    const child = spawn('ffmpeg', args, { cwd: projDir, shell: false });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true });
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });
  });
}
