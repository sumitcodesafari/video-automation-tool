import React, { useState } from 'react';
import {
  Save, CheckCircle2, FileAudio, Film, Image as ImageIcon,
  Code2, Sparkles, Volume2, Hash, ShieldCheck, AlertCircle
} from 'lucide-react';

const STYLES = ['deep-dive', 'night-file', 'inside-out', 'stick-story', 'paper-atlas', 'tall-tale'];

function CaptionPreview({ cap }) {
  if (!cap) return null;
  return (
    <span className="cap-preview">
      {String(cap).split(/\s+/).map((w, idx) => {
        const hi = w.startsWith('*');
        const clean = hi ? w.slice(1) : w;
        return (
          <span key={idx} className={hi ? 'cap-word hi' : 'cap-word'}>
            {clean}{' '}
          </span>
        );
      })}
    </span>
  );
}

export default function AgentIO({
  step,
  runId,
  inputDraft,
  setInputDraft,
  inputError,
  onSaveInput,
  output,
  status,
  mode,
  cacheKey,
}) {
  const [inputView, setInputView] = useState('structured'); // 'structured' | 'json'
  const [outputView, setOutputView] = useState('structured'); // 'structured' | 'json'
  const [previewMissing, setPreviewMissing] = useState(false);

  let parsedInput = {};
  let validJson = true;
  try {
    parsedInput = JSON.parse(inputDraft || '{}');
  } catch {
    validJson = false;
  }

  function updateField(key, val) {
    const next = { ...parsedInput, [key]: val };
    setInputDraft(JSON.stringify(next, null, 2));
  }

  const mediaUrl = (rel) => `/api/runs/${runId}/media?file=${encodeURIComponent(rel || '')}&v=${encodeURIComponent(cacheKey || '1')}`;

  function renderStructuredInput() {
    if (!validJson) {
      return <div style={{ padding: 12, color: '#fca5a5' }}>Fix JSON syntax in Raw JSON view to use Structured Form.</div>;
    }

    switch (step) {
      case 1:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Topic / Requirement</label>
              <textarea
                className="input"
                rows={3}
                value={parsedInput.topic || ''}
                onChange={(e) => updateField('topic', e.target.value)}
                placeholder="e.g. What happens if you hold your breath for 5 minutes?"
              />
            </div>
            <div className="field">
              <label>Visual Style Preference</label>
              <div className="pill-group">
                {['auto', ...STYLES].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`choice-pill ${parsedInput.style_hint === s ? 'active' : ''}`}
                    onClick={() => updateField('style_hint', s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Target Length ({parsedInput.target_seconds || 35}s)</label>
                <input
                  type="range"
                  min="15"
                  max="60"
                  value={parsedInput.target_seconds || 35}
                  onChange={(e) => updateField('target_seconds', Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Voiceover Mode</label>
                <div className="pill-group">
                  {[
                    { id: 'ai', label: 'AI Voice' },
                    { id: 'own', label: 'Own Audio' },
                    { id: 'captions', label: 'Captions Only' },
                  ].map((vm) => (
                    <button
                      key={vm.id}
                      type="button"
                      className={`choice-pill ${parsedInput.voice_mode === vm.id ? 'active' : ''}`}
                      onClick={() => updateField('voice_mode', vm.id)}
                    >
                      {vm.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Voice ID</label>
                <input className="input" value={parsedInput.voice || 'am_michael'} onChange={(e) => updateField('voice', e.target.value)} />
              </div>
              <div className="field">
                <label>End Handle</label>
                <input className="input" value={parsedInput.handle || ''} onChange={(e) => updateField('handle', e.target.value)} />
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Topic</label>
              <input className="input" value={parsedInput.topic || ''} onChange={(e) => updateField('topic', e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Style</label>
                <div className="pill-group">
                  {STYLES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`choice-pill ${parsedInput.style === s ? 'active' : ''}`}
                      onClick={() => updateField('style', s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Target Seconds</label>
                <input className="input" type="number" value={parsedInput.target_seconds || 35} onChange={(e) => updateField('target_seconds', Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Handle</label>
                <input className="input" value={parsedInput.handle || ''} onChange={(e) => updateField('handle', e.target.value)} />
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="struct-form">
            <div className="field-row">
              <div className="field">
                <label>Short Project Name</label>
                <input className="input" value={parsedInput.short_name || ''} onChange={(e) => updateField('short_name', e.target.value)} />
              </div>
              <div className="field">
                <label>Voiceover Mode</label>
                <div className="pill-group">
                  {['ai', 'own', 'captions'].map((vm) => (
                    <button
                      key={vm}
                      type="button"
                      className={`choice-pill ${parsedInput.voice_mode === vm ? 'active' : ''}`}
                      onClick={() => updateField('voice_mode', vm)}
                    >
                      {vm}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Kokoro Voice ID</label>
                <input className="input" value={parsedInput.voice || 'am_michael'} onChange={(e) => updateField('voice', e.target.value)} />
              </div>
              <div className="field">
                <label>Custom Audio File Path (optional)</label>
                <input className="input" placeholder="e.g. recording.m4a" value={parsedInput.audio_file || ''} onChange={(e) => updateField('audio_file', e.target.value)} />
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Project Directory</label>
              <input className="input" value={parsedInput.project_dir || ''} onChange={(e) => updateField('project_dir', e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Style</label>
                <select className="input" value={parsedInput.style || 'deep-dive'} onChange={(e) => updateField('style', e.target.value)}>
                  {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Number of Shots (Count)</label>
                <input className="input" type="number" value={parsedInput.shots_planned || (Array.isArray(parsedInput.shots_plan) ? parsedInput.shots_plan.length : 5)} onChange={(e) => updateField('shots_planned', Number(e.target.value))} />
              </div>
            </div>
            <div className="field">
              <label>Detailed Shots Plan (1 scene description per line)</label>
              <textarea
                className="input"
                rows={7}
                value={Array.isArray(parsedInput.shots_plan) ? parsedInput.shots_plan.join('\n') : (parsedInput.shots_plan || '')}
                onChange={(e) => updateField('shots_plan', e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))}
                placeholder="01: Sunlit parchment map with a detailed crimson-vested rabbit boasting beside a winding forest trail&#10;02: Close-up of a green-shelled turtle stepping up to the starting ribbon..."
              />
            </div>
          </div>
        );

      case 5:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Project Directory</label>
              <input className="input" value={parsedInput.project_dir || ''} onChange={(e) => updateField('project_dir', e.target.value)} />
            </div>
            <div className="field">
              <label>Music Bed</label>
              <div className="pill-group">
                {['built-in', 'none', 'custom'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`choice-pill ${parsedInput.music_bed === m ? 'active' : ''}`}
                    onClick={() => updateField('music_bed', m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );

      case 6:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Project Directory</label>
              <input className="input" value={parsedInput.project_dir || ''} onChange={(e) => updateField('project_dir', e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Contact Sheet Path</label>
                <input className="input" value={parsedInput.sheet_path || 'review/all.jpg'} onChange={(e) => updateField('sheet_path', e.target.value)} />
              </div>
              <div className="field">
                <label>Step (sec)</label>
                <input className="input" type="number" step="0.1" value={parsedInput.step_seconds || 0.5} onChange={(e) => updateField('step_seconds', Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Columns</label>
                <input className="input" type="number" value={parsedInput.cols || 10} onChange={(e) => updateField('cols', Number(e.target.value))} />
              </div>
            </div>
          </div>
        );

      case 7:
        return (
          <div className="struct-form">
            <div className="field">
              <label>Project Directory</label>
              <input className="input" value={parsedInput.project_dir || ''} onChange={(e) => updateField('project_dir', e.target.value)} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Output MP4 Path</label>
                <input className="input" value={parsedInput.output_file || 'renders/output.mp4'} onChange={(e) => updateField('output_file', e.target.value)} />
              </div>
              <div className="field">
                <label>FPS</label>
                <div className="pill-group">
                  {[24, 30, 60].map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      className={`choice-pill ${parsedInput.fps === fps ? 'active' : ''}`}
                      onClick={() => updateField('fps', fps)}
                    >
                      {fps} fps
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  }

  function renderStructuredOutput() {
    if (!output) {
      return (
        <div className="empty-out">
          No output yet. Click <strong>Test Dummy (0 Tokens)</strong> or <strong>Run ({mode})</strong> above.
        </div>
      );
    }

    switch (step) {
      case 1:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi"><span>Selected Style</span><strong>{output.style}</strong></div>
              <div className="kpi"><span>Duration</span><strong>{output.target_seconds}s</strong></div>
              <div className="kpi"><span>Voice</span><strong>{output.voice} ({output.voice_mode})</strong></div>
              <div className="kpi"><span>Slug</span><strong>{output.short_name}</strong></div>
            </div>
            <div className="out-card">
              <div className="out-card-title"><Sparkles size={13} /> Structured Brief</div>
              <div><strong>Topic:</strong> {output.topic}</div>
              <div><strong>Music:</strong> {output.music} · <strong>Handle:</strong> {output.handle}</div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="struct-out">
            <div style={{ fontWeight: 700, fontSize: 14 }}>{output.title}</div>
            <div className="out-card">
              <div className="out-card-title">Narration &amp; Word-Synced Captions ({(output.lines || []).length} cuts)</div>
              {(output.lines || []).map((l, idx) => (
                <div key={idx} className="script-line-row">
                  <span className="step-num">{idx + 1}</span>
                  <div style={{ flex: 1 }}>
                    <div>{l.text}</div>
                    <div style={{ marginTop: 4 }}><CaptionPreview cap={l.cap} /></div>
                  </div>
                </div>
              ))}
            </div>
            {output.shots_plan && (
              <div className="out-card">
                <div className="out-card-title">Shot Plan</div>
                {output.shots_plan.map((s, i) => <div key={i} style={{ fontSize: 12, color: 'var(--muted)' }}>• {s}</div>)}
              </div>
            )}
          </div>
        );

      case 3:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi"><span>Audio Duration</span><strong>{output.duration_sec}s</strong></div>
              <div className="kpi"><span>Words Aligned</span><strong>{output.word_count}</strong></div>
              <div className="kpi"><span>Narration File</span><strong>{output.narration_wav}</strong></div>
            </div>
            <div className="out-card">
              <div className="out-card-title"><FileAudio size={13} /> Voice Narration Audio</div>
              <audio controls style={{ width: '100%', marginTop: 6 }} src={mediaUrl(output.narration_wav)} />
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                In Dummy Mode this shows the audio player slot; in Live Mode it plays the generated <code>data/narration.wav</code>.
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi"><span>File</span><strong>{output.shots_file}</strong></div>
              <div className="kpi"><span>Shots</span><strong>{output.shots_count}</strong></div>
              <div className="kpi"><span>Sound Cues</span><strong>{output.cues_defined}</strong></div>
              <div className="kpi"><span>Boot Check</span><strong style={{ color: '#34d399' }}>{output.check_status}</strong></div>
            </div>
            {(output.preview_sheet || mode === 'live') && (
              <div className="out-card">
                <div className="out-card-title"><ImageIcon size={13} /> Scene Preview (Generated by Step 4)</div>
                {previewMissing ? (
                  <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 0' }}>
                    Preview image not generated for this older attempt yet. Click <strong>Run (live)</strong> on Step 4 to generate <code>review/scenes.jpg</code>.
                  </div>
                ) : (
                  <img
                    src={mediaUrl(output.preview_sheet || 'review/scenes.jpg')}
                    alt="Step 4 Scene Preview"
                    style={{ maxWidth: '100%', borderRadius: 8, marginTop: 6, border: '1px solid var(--border)' }}
                    onLoad={() => setPreviewMissing(false)}
                    onError={() => setPreviewMissing(true)}
                  />
                )}
              </div>
            )}
            <div className="out-card">
              <div className="out-card-title"><Code2 size={13} /> Generated Shot Code</div>
              <pre className="code-snippet">{output.code || output.preview_snippet || '// src/shots.js'}</pre>
            </div>
          </div>
        );

      case 5:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi"><span>Mixed Audio</span><strong>{output.mix_wav}</strong></div>
              <div className="kpi"><span>Cues Mixed</span><strong>{output.cues_mixed}</strong></div>
              <div className="kpi"><span>Loudness</span><strong>{output.lufs} LUFS</strong></div>
            </div>
            <div className="out-card">
              <div className="out-card-title"><Volume2 size={13} /> Final Audio Mix (Voice + SFX + Music)</div>
              <audio controls style={{ width: '100%', marginTop: 6 }} src={mediaUrl(output.mix_wav)} />
            </div>
          </div>
        );

      case 6:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi">
                <span>QA Verdict</span>
                <strong
                  style={{
                    color: output.needs_review ? '#fbbf24' : output.qa_passed ? '#34d399' : '#f87171',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  {output.needs_review ? <AlertCircle size={14} /> : output.qa_passed ? <ShieldCheck size={14} /> : <AlertCircle size={14} />}
                  {output.needs_review ? 'NEEDS REVIEW' : output.qa_passed ? 'PASSED' : 'ISSUES FOUND'}
                </strong>
              </div>
              <div className="kpi"><span>Frames Checked</span><strong>{output.frames_checked ?? '—'}</strong></div>
              <div className="kpi"><span>Contact Sheet</span><strong>{output.sheet_image || 'review/all.jpg'}</strong></div>
            </div>
            <div className="out-card">
              <div className="out-card-title"><ImageIcon size={13} /> Contact Sheet Preview</div>
              <img
                src={mediaUrl(output.sheet_image || 'review/all.jpg')}
                alt="QA Contact Sheet"
                style={{ maxWidth: '100%', borderRadius: 8, marginTop: 6, border: '1px solid var(--border)' }}
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
              <div style={{ fontSize: 12, marginTop: 6 }}>{output.notes}</div>
            </div>
          </div>
        );

      case 7:
        return (
          <div className="struct-out">
            <div className="out-kpis">
              <div className="kpi"><span>MP4 File</span><strong>{output.mp4_path}</strong></div>
              <div className="kpi"><span>Format</span><strong>{output.resolution || '1080x1920'} @ {output.fps || 30}fps</strong></div>
              <div className="kpi"><span>Size</span><strong>{output.file_size_mb ? `${output.file_size_mb} MB` : '—'}</strong></div>
            </div>
            <div className="out-card">
              <div className="out-card-title"><Film size={13} /> Final Rendered Short</div>
              <video
                controls
                style={{ width: '100%', maxHeight: 280, borderRadius: 8, marginTop: 6, background: '#000' }}
                src={mediaUrl(output.mp4_path)}
              />
              {output.youtube_title && (
                <div style={{ marginTop: 8 }}>
                  <strong>Title:</strong> {output.youtube_title}
                </div>
              )}
              {Array.isArray(output.hashtags) && (
                <div className="pill-group" style={{ marginTop: 6 }}>
                  {output.hashtags.map((h) => (
                    <span key={h} className="choice-pill active"><Hash size={10} /> {h.replace(/^#/, '')}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      default:
        return <pre className="json-view">{JSON.stringify(output, null, 2)}</pre>;
    }
  }

  return (
    <div className="io-grid">
      <div className="io-box">
        <div className="io-box-head">
          <span>Agent {step} Input</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <div className="seg-mini">
              <button type="button" className={inputView === 'structured' ? 'active' : ''} onClick={() => setInputView('structured')}>Form</button>
              <button type="button" className={inputView === 'json' ? 'active' : ''} onClick={() => setInputView('json')}>Raw JSON</button>
            </div>
            <button className="btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={onSaveInput}>
              <Save size={12} /> Save
            </button>
          </div>
        </div>
        {inputError && <div style={{ padding: '6px 10px', background: '#3b1219', color: '#fca5a5', fontSize: 11 }}>{inputError}</div>}
        {inputView === 'structured' ? (
          <div className="scroll-area">{renderStructuredInput()}</div>
        ) : (
          <textarea
            className="json-editor"
            value={inputDraft}
            onChange={(e) => setInputDraft(e.target.value)}
            spellCheck={false}
          />
        )}
      </div>

      <div className="io-box">
        <div className="io-box-head">
          <span>Agent {step} Output</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div className="seg-mini">
              <button type="button" className={outputView === 'structured' ? 'active' : ''} onClick={() => setOutputView('structured')}>Rich View</button>
              <button type="button" className={outputView === 'json' ? 'active' : ''} onClick={() => setOutputView('json')}>Raw JSON</button>
            </div>
            {status === 'completed' && <CheckCircle2 size={14} color="#34d399" />}
          </div>
        </div>
        {outputView === 'structured' ? (
          <div className="scroll-area">{renderStructuredOutput()}</div>
        ) : (
          <pre className="json-view">
            {output ? JSON.stringify(output, null, 2) : '// No output yet.'}
          </pre>
        )}
      </div>
    </div>
  );
}
