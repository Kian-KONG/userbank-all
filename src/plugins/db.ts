import Database from 'better-sqlite3';
import { drizzle, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { env } from '../config/env.js';

const sqlite = new Database(env.DATABASE_URL);
sqlite.pragma('journal_mode = WAL');

export const db: BetterSQLite3Database = drizzle(sqlite);
export const pingDB = () => sqlite.prepare('SELECT 1').get();

export const documents = sqliteTable('documents', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  status: text('status', { enum: ['pending', 'processing', 'completed', 'failed'] }).notNull().default('pending'),
  chunksCount: integer('chunks_count').default(0),
  storagePath: text('storage_path'),
  externalId: text('external_id'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
});

export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull().references(() => documents.id),
  type: text('type').notNull(),
  status: text('status', { enum: ['pending', 'processing', 'completed', 'failed'] }).notNull().default('pending'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
});

export const personas = sqliteTable('personas', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  systemPrompt: text('system_prompt').notNull().default(''),
  model: text('model').default('deepseek-v4-pro'),
  temperature: integer('temperature').default(0.7),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export async function initDB() {
  // Use Drizzle schema as single source of truth — run CREATE TABLE IF NOT EXISTS
  // for both tables to handle fresh installs and column additions
  const stmts = [
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      chunks_count INTEGER DEFAULT 0,
      storage_path TEXT,
      external_id TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id),
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS personas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      system_prompt TEXT NOT NULL DEFAULT '',
      model TEXT DEFAULT 'deepseek-chat',
      temperature REAL DEFAULT 0.7,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  ];

  for (const stmt of stmts) {
    sqlite.exec(stmt);
  }

  // Lazy migration: add storage_path column if missing
  try {
    sqlite.exec(`ALTER TABLE documents ADD COLUMN storage_path TEXT`);
  } catch (err: any) {
    if (!err?.message?.includes('duplicate column')) throw err;
  }
}
