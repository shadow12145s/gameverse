import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { SCHEMA_SQL } from './schema.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(overridePath?: string): DatabaseSync {
  if (dbInstance && !overridePath) return dbInstance;
  const targetPath = overridePath || config.sqliteDbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  db.exec(SCHEMA_SQL);
  // Safe idempotent column migrations for existing databases
  const urlCols = db.prepare(`PRAGMA table_info(game_urls)`).all();
  if (!urlCols.some((c) => String(c.name) === 'repo_url')) {
    db.exec(`ALTER TABLE game_urls ADD COLUMN repo_url TEXT`);
  }
  if (!overridePath) {
    dbInstance = db;
  }
  return db;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
