import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'studio.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gemini_keys (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        api_key TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
        daily_limit INTEGER NOT NULL DEFAULT 1500,
        rpm_limit INTEGER NOT NULL DEFAULT 15,
        requests_used INTEGER NOT NULL DEFAULT 0,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        errors_count INTEGER NOT NULL DEFAULT 0,
        rate_limit_hits INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        last_used_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS key_usage_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_id TEXT NOT NULL,
        run_id TEXT,
        agent_step INTEGER,
        model TEXT NOT NULL,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        error_message TEXT,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pipeline_runs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        topic TEXT NOT NULL,
        style TEXT NOT NULL DEFAULT 'deep-dive',
        mode TEXT NOT NULL DEFAULT 'dummy',
        status TEXT NOT NULL DEFAULT 'idle',
        current_step INTEGER NOT NULL DEFAULT 1,
        project_dir TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        step_number INTEGER NOT NULL,
        agent_key TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'dummy',
        status TEXT NOT NULL DEFAULT 'idle',
        attempt INTEGER NOT NULL DEFAULT 1,
        input_json TEXT,
        output_json TEXT,
        logs_text TEXT NOT NULL DEFAULT '',
        error_text TEXT,
        key_id TEXT,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        started_at TEXT,
        finished_at TEXT,
        FOREIGN KEY (run_id) REFERENCES pipeline_runs(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS run_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        step_number INTEGER,
        event_type TEXT NOT NULL,
        payload_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (run_id) REFERENCES pipeline_runs(id) ON DELETE CASCADE
      );
    `,
  },
  {
    version: 2,
    sql: `
      ALTER TABLE gemini_keys ADD COLUMN fallback_models TEXT NOT NULL DEFAULT 'gemini-2.5-flash,gemini-2.5-pro';
      ALTER TABLE gemini_keys ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 2;
    `,
  },
  {
    version: 3,
    sql: `
      UPDATE gemini_keys
      SET model = 'gemini-3.5-flash-lite'
      WHERE model IN ('gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash');

      UPDATE gemini_keys
      SET fallback_models = 'gemini-3.8-flash'
      WHERE fallback_models LIKE '%gemini-2.5-%' OR fallback_models LIKE '%gemini-2.0-%';
    `,
  },
  {
    version: 4,
    sql: `
      CREATE TABLE IF NOT EXISTS studio_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 5,
    sql: `
      CREATE TABLE IF NOT EXISTS agent_tests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        step_number INTEGER NOT NULL,
        agent_key TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'dummy',
        status TEXT NOT NULL,
        input_json TEXT,
        output_json TEXT,
        logs_text TEXT NOT NULL DEFAULT '',
        error_text TEXT,
        system_prompt TEXT,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_prompts (
        step_number INTEGER PRIMARY KEY,
        system_prompt TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 6,
    sql: `
      ALTER TABLE agent_runs ADD COLUMN api_calls INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE agent_runs ADD COLUMN retries INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE agent_runs ADD COLUMN cache_hit INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 7,
    sql: `
      CREATE TABLE IF NOT EXISTS image_provider_quotas (
        provider TEXT NOT NULL,
        date_key TEXT NOT NULL,
        requests_used INTEGER NOT NULL DEFAULT 0,
        daily_limit INTEGER NOT NULL DEFAULT 100,
        PRIMARY KEY (provider, date_key)
      );
    `,
  },
  {
    version: 8,
    sql: `
      DROP TABLE IF EXISTS image_provider_quotas;

      ALTER TABLE gemini_keys ADD COLUMN last_validated_at TEXT;

      ALTER TABLE key_usage_logs ADD COLUMN purpose TEXT;
      ALTER TABLE key_usage_logs ADD COLUMN error_category TEXT;
      ALTER TABLE key_usage_logs ADD COLUMN wait_ms INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE agent_runs ADD COLUMN model_used TEXT;

      CREATE TABLE IF NOT EXISTS model_circuit_breakers (
        key_id TEXT NOT NULL,
        model TEXT NOT NULL,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        disabled_until TEXT,
        reason TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (key_id, model)
      );

      UPDATE gemini_keys
      SET model = 'gemini-3.5-flash-lite'
      WHERE model IN ('gemini-2.5-flash-lite', 'gemini-2.0-flash-exp-image-generation', 'gemini-2.5-flash-image', 'gemini-2.5-pro-preview-tts', 'gemini-2.5-pro-tts');

      UPDATE gemini_keys
      SET fallback_models = 'gemini-3.8-flash'
      WHERE fallback_models LIKE '%gemini-2.5-flash-lite%' OR fallback_models LIKE '%image-generation%' OR fallback_models LIKE '%flash-image%';
    `,
  },
];

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  );
  for (const m of MIGRATIONS) {
    if (!applied.has(m.version)) {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        m.version,
        new Date().toISOString()
      );
    }
  }
}

runMigrations();
