import fs from 'node:fs/promises';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const FONTS_DIR = path.join(DATA_DIR, 'fonts');
const DB_PATH = path.join(DATA_DIR, 'fonthelm.duckdb');

let instance: any = null;
let connection: any = null;
let compactingPromise: Promise<{ beforeBytes: number; afterBytes: number }> | null = null;

async function waitForCompaction() {
  if (compactingPromise) {
    await compactingPromise;
  }
}

async function getFileSizeSafe(filePath: string): Promise<number> {
  try {
    return (await fs.stat(filePath)).size;
  } catch {
    return 0;
  }
}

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
  await waitForCompaction();
  const db = getDb();
  const reader = await db.runAndReadAll(sql, params);
  return reader.getRowObjectsJson();
}

export async function execute(sql: string, params: any[] = []) {
  await waitForCompaction();
  const db = getDb();
  return db.run(sql, params);
}

/**
 * Rebuilds the DuckDB file into a fresh database via COPY FROM DATABASE
 * so deleted rows' disk space is immediately released on the OS filesystem.
 */
export async function compactDatabase(): Promise<{ beforeBytes: number; afterBytes: number }> {
  if (compactingPromise) {
    return compactingPromise;
  }

  compactingPromise = (async () => {
    const db = getDb();
    const compactPath = path.join(DATA_DIR, 'fonthelm.compact.duckdb');
    const walPath = `${DB_PATH}.wal`;
    const beforeBytes = (await getFileSizeSafe(DB_PATH)) + (await getFileSizeSafe(walPath));

    try {
      await db.run('CHECKPOINT;');
      const reader = await db.runAndReadAll('SELECT current_database() AS db_name;');
      const dbName = String(reader.getRowObjectsJson()[0]?.db_name || 'fonthelm').replace(/"/g, '""');

      await fs.rm(compactPath, { force: true });
      await fs.rm(`${compactPath}.wal`, { force: true });

      const escapedCompactPath = compactPath.replace(/\\/g, '/').replace(/'/g, "''");
      await db.run(`ATTACH '${escapedCompactPath}' AS compact_db;`);
      await db.run(`COPY FROM DATABASE "${dbName}" TO compact_db;`);
      await db.run('DETACH compact_db;');

      connection?.closeSync?.();
      instance?.closeSync?.();
      connection = null;
      instance = null;

      await fs.rm(DB_PATH, { force: true });
      await fs.rm(walPath, { force: true });
      await fs.rename(compactPath, DB_PATH);

      instance = await DuckDBInstance.create(DB_PATH);
      connection = await instance.connect();

      const afterBytes = (await getFileSizeSafe(DB_PATH)) + (await getFileSizeSafe(walPath));
      return { beforeBytes, afterBytes };
    } catch (err) {
      await fs.rm(compactPath, { force: true }).catch(() => {});
      await fs.rm(`${compactPath}.wal`, { force: true }).catch(() => {});
      if (!connection) {
        instance = await DuckDBInstance.create(DB_PATH);
        connection = await instance.connect();
      }
      throw err;
    }
  })();

  try {
    return await compactingPromise;
  } finally {
    compactingPromise = null;
  }
}
