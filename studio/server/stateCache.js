import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function hashInput(value) {
  const normalized = typeof value === 'string' ? value : JSON.stringify(value ?? {});
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export function getStatePath(projDir) {
  return path.join(projDir, 'state.json');
}

export function loadProjectState(projDir) {
  if (!projDir || !fs.existsSync(projDir)) {
    return { steps: {}, shots: {} };
  }
  const p = getStatePath(projDir);
  if (!fs.existsSync(p)) return { steps: {}, shots: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return {
      steps: parsed.steps || {},
      shots: parsed.shots || {},
    };
  } catch {
    return { steps: {}, shots: {} };
  }
}

export function saveProjectState(projDir, state) {
  if (!projDir || !fs.existsSync(projDir)) return;
  fs.writeFileSync(getStatePath(projDir), JSON.stringify(state, null, 2));
}

export function getCachedStep(projDir, stepNumber, inputHash, requiredFiles = []) {
  const state = loadProjectState(projDir);
  const entry = state.steps?.[String(stepNumber)];
  if (!entry || entry.status !== 'completed' || entry.input_hash !== inputHash) {
    return null;
  }
  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(projDir, rel))) {
      return null;
    }
  }
  return entry.output || null;
}

export function setCachedStep(projDir, stepNumber, inputHash, output) {
  if (!projDir || !fs.existsSync(projDir)) return;
  const state = loadProjectState(projDir);
  state.steps[String(stepNumber)] = {
    status: 'completed',
    input_hash: inputHash,
    output,
    updated_at: new Date().toISOString(),
  };
  saveProjectState(projDir, state);
}

export function getCachedShot(projDir, shotIndex, promptHash) {
  const state = loadProjectState(projDir);
  const entry = state.shots?.[String(shotIndex)];
  if (!entry || entry.status !== 'completed' || entry.prompt_hash !== promptHash) {
    return null;
  }
  if (!entry.file || !fs.existsSync(path.join(projDir, entry.file))) {
    return null;
  }
  return entry.file;
}

export function setCachedShot(projDir, shotIndex, promptHash, relFile) {
  if (!projDir || !fs.existsSync(projDir)) return;
  const state = loadProjectState(projDir);
  state.shots[String(shotIndex)] = {
    status: 'completed',
    prompt_hash: promptHash,
    file: relFile,
    updated_at: new Date().toISOString(),
  };
  saveProjectState(projDir, state);
}
