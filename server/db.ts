import fs from 'node:fs/promises';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const FONTS_DIR = path.join(DATA_DIR, 'fonts');
const DB_PATH = path.join(DATA_DIR, 'fonthelm.duckdb');

let instance: any = null;
let connection: any = null;

export async function initDatabase() {
  await fs.mkdir(FONTS_DIR, { recursive: true });
  instance = await DuckDBInstance.create(DB_PATH);
  connection = await instance.connect();

  await connection.run(`
    CREATE TABLE IF NOT EXISTS fonts (
      id VARCHAR PRIMARY KEY,
      filename VARCHAR NOT NULL,
      family_name VARCHAR,
      subfamily_name VARCHAR,
      units_per_em INTEGER,
      ascender INTEGER,
      descender INTEGER,
      glyph_count INTEGER,
      file_path VARCHAR NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await connection.run(`
    CREATE TABLE IF NOT EXISTS glyphs (
      font_id VARCHAR NOT NULL,
      glyph_index INTEGER NOT NULL,
      unicode INTEGER,
      unicode_hex VARCHAR,
      char_text VARCHAR,
      name VARCHAR,
      advance_width DOUBLE,
      left_side_bearing DOUBLE,
      svg_path VARCHAR,
      is_modified BOOLEAN DEFAULT FALSE,
      is_deleted BOOLEAN DEFAULT FALSE,
      PRIMARY KEY (font_id, glyph_index)
    );
  `);

  return connection;
}

export function getDb() {
  if (!connection) {
    throw new Error('DuckDB connection not initialized');
  }
  return connection;
}

export async function queryAll(sql: string, params: any[] = []) {
  const db = getDb();
  const reader = await db.runAndReadAll(sql, params);
  return reader.getRowObjectsJson();
}

export async function execute(sql: string, params: any[] = []) {
  const db = getDb();
  return db.run(sql, params);
}
