import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import * as opentypeModule from 'opentype.js';
import { FONTS_DIR, compactDatabase, execute, getDb, queryAll } from './db.js';
import {
  buildExportOptions,
  createZipBuffer,
  fontToSvgFont,
  sfntToWoff,
  type ExportFormatId,
} from './exportUtils.js';
import { parseSvgFontToSfnt, svgPathToOpentypePath } from './svgFont.js';

const opentype: typeof opentypeModule = (() => {
  const mod = opentypeModule as Record<string, any>;
  if (typeof mod.parse === 'function') return mod as typeof opentypeModule;
  const def = mod['default'];
  if (typeof def?.parse === 'function') return def as typeof opentypeModule;
  return (def?.['default'] ?? mod) as typeof opentypeModule;
})();

export const UNICODE_BLOCKS = [
  { name: 'Basic Latin', start: 0x0000, end: 0x007f },
  { name: 'Latin-1 Supplement', start: 0x0080, end: 0x00ff },
  { name: 'Latin Extended-A', start: 0x0100, end: 0x017f },
  { name: 'Latin Extended-B', start: 0x0180, end: 0x024f },
  { name: 'Greek and Coptic', start: 0x0370, end: 0x03ff },
  { name: 'Cyrillic', start: 0x0400, end: 0x04ff },
  { name: 'General Punctuation', start: 0x2000, end: 0x206f },
  { name: 'Currency Symbols', start: 0x20a0, end: 0x20cf },
  { name: 'Arrows', start: 0x2190, end: 0x21ff },
  { name: 'Mathematical Operators', start: 0x2200, end: 0x22ff },
  { name: 'Box Drawing', start: 0x2500, end: 0x257f },
  { name: 'Geometric Shapes', start: 0x25a0, end: 0x25ff },
  { name: 'CJK Symbols & Punctuation', start: 0x3000, end: 0x303f },
  { name: 'Hiragana', start: 0x3040, end: 0x309f },
  { name: 'Katakana', start: 0x30a0, end: 0x30ff },
  { name: 'CJK Unified Ideographs', start: 0x4e00, end: 0x9fff },
  { name: 'Hangul Syllables', start: 0xac00, end: 0xd7af },
  { name: 'Private Use Area', start: 0xe000, end: 0xf8ff },
  { name: 'Halfwidth & Fullwidth Forms', start: 0xff00, end: 0xffef },
];

export function formatCodepoint(cp: number | null) {
  if (cp === null || cp === undefined) return null;
  return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
}

export function parseCodepointInput(input: string | null) {
  if (input === null || input === undefined) return null;
  const trimmed = String(input).trim();
  if (!trimmed) return null;
  if (/^u\+[0-9a-f]+$/i.test(trimmed)) {
    return parseInt(trimmed.slice(2), 16);
  }
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    return parseInt(trimmed.slice(2), 16);
  }
  if (/^[0-9]+$/.test(trimmed)) {
    return parseInt(trimmed, 10);
  }
  if (/^[0-9a-f]{4,6}$/i.test(trimmed)) {
    return parseInt(trimmed, 16);
  }
  const cp = trimmed.codePointAt(0);
  return cp ?? null;
}

function getFontName(font: any, key: string, fallback: string) {
  const names =
    font.names?.[key] ||
    font.names?.windows?.[key] ||
    font.names?.macintosh?.[key] ||
    font.names?.unicode?.[key];
  if (!names) return fallback;
  return names.en || Object.values(names)[0] || fallback;
}

export async function parseAndStoreFont(buffer: Buffer, filename: string) {
  const ext = path.extname(filename).toLowerCase() || '.ttf';
  const isSvgFont = ext === '.svg' || ext === '.svgz';
  const storedBuffer = isSvgFont ? parseSvgFontToSfnt(buffer, filename) : buffer;
  const arrayBuffer = storedBuffer.buffer.slice(
    storedBuffer.byteOffset,
    storedBuffer.byteOffset + storedBuffer.byteLength
  ) as ArrayBuffer;
  const font = opentype.parse(arrayBuffer);

  const id = crypto.randomUUID();
  const storedExt = isSvgFont ? '.ttf' : ext;
  const filePath = path.join(FONTS_DIR, `${id}${storedExt}`);
  await fs.writeFile(filePath, storedBuffer);

  const familyName = getFontName(font, 'fontFamily', path.basename(filename, ext));
  const subfamilyName = getFontName(font, 'fontSubfamily', 'Regular');
  const unitsPerEm = font.unitsPerEm || 1000;
  const ascender = font.ascender || Math.round(unitsPerEm * 0.8);
  const descender = font.descender || Math.round(-unitsPerEm * 0.2);
  const glyphCount = font.glyphs.length;

  await execute(
    `INSERT INTO fonts (id, filename, family_name, subfamily_name, units_per_em, ascender, descender, glyph_count, file_path)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, filename, familyName, subfamilyName, unitsPerEm, ascender, descender, glyphCount, filePath]
  );

  const db = getDb();
  const appender = await db.createAppender('glyphs');
  try {
    for (let i = 0; i < glyphCount; i++) {
      const glyph = font.glyphs.get(i);
      const unicode = typeof glyph.unicode === 'number' && !Number.isNaN(glyph.unicode) ? glyph.unicode : null;
      const unicodeHex = formatCodepoint(unicode);
      let charText = null;
      if (unicode !== null) {
        try {
          charText = String.fromCodePoint(unicode);
        } catch {
          charText = null;
        }
      }
      const glyphName = glyph.name || `glyph_${i}`;
      const advanceWidth = Number.isFinite(glyph.advanceWidth) ? glyph.advanceWidth : 0;
      const lsb = Number.isFinite(glyph.leftSideBearing) ? glyph.leftSideBearing : 0;
      const svgPath = glyph.getPath(0, 0, unitsPerEm).toPathData(2);

      appender.appendVarchar(id);
      appender.appendInteger(i);
      if (unicode !== null) appender.appendInteger(unicode);
      else appender.appendNull();
      if (unicodeHex !== null) appender.appendVarchar(unicodeHex);
      else appender.appendNull();
      if (charText !== null) appender.appendVarchar(charText);
      else appender.appendNull();
      appender.appendVarchar(glyphName);
      appender.appendDouble(advanceWidth);
      appender.appendDouble(lsb);
      appender.appendVarchar(svgPath);
      appender.appendBoolean(false);
      appender.appendBoolean(false);
      appender.endRow();
    }
    appender.flushSync();
  } finally {
    appender.closeSync();
  }

  return getFontById(id);
}

export async function listFonts() {
  return queryAll(
    `SELECT f.id, f.filename, f.family_name, f.subfamily_name, f.units_per_em, f.ascender, f.descender,
            f.glyph_count, f.created_at,
            COUNT(g.glyph_index) FILTER (WHERE NOT g.is_deleted) AS active_glyph_count,
            COUNT(g.glyph_index) FILTER (WHERE g.is_modified AND NOT g.is_deleted) AS modified_count,
            COUNT(g.glyph_index) FILTER (WHERE g.is_deleted) AS deleted_count
     FROM fonts f
     LEFT JOIN glyphs g ON f.id = g.font_id
     GROUP BY f.id, f.filename, f.family_name, f.subfamily_name, f.units_per_em, f.ascender, f.descender, f.glyph_count, f.created_at
     ORDER BY f.created_at DESC`
  );
}

export async function getFontById(id: string) {
  const rows = await queryAll(
    `SELECT f.id, f.filename, f.family_name, f.subfamily_name, f.units_per_em, f.ascender, f.descender,
            f.glyph_count, f.file_path, f.created_at,
            COUNT(g.glyph_index) FILTER (WHERE NOT g.is_deleted) AS active_glyph_count,
            COUNT(g.glyph_index) FILTER (WHERE g.is_modified AND NOT g.is_deleted) AS modified_count,
            COUNT(g.glyph_index) FILTER (WHERE g.is_deleted) AS deleted_count
     FROM fonts f
     LEFT JOIN glyphs g ON f.id = g.font_id
     WHERE f.id = $1
     GROUP BY f.id, f.filename, f.family_name, f.subfamily_name, f.units_per_em, f.ascender, f.descender, f.glyph_count, f.file_path, f.created_at`,
    [id]
  );
  return rows[0] || null;
}

export async function deleteFont(id: string) {
  const font = await getFontById(id);
  if (!font) return null;

  await execute('DELETE FROM glyphs WHERE font_id = $1', [id]);
  await execute('DELETE FROM fonts WHERE id = $1', [id]);

  if (font.file_path) {
    await fs.rm(font.file_path, { force: true }).catch(() => {});
  }

  const { beforeBytes, afterBytes } = await compactDatabase();
  return {
    deleted: true,
    id,
    dbSizeBefore: beforeBytes,
    dbSizeAfter: afterBytes,
  };
}

export function parseCodepointRangeInput(input: string | null): { start: number; end: number } | null {
  if (!input) return null;
  const trimmed = String(input).trim();
  const match = trimmed.match(
    /^((?:u\+|0x)?[0-9a-f]{1,6})\s*(?:-|\.\.|–|—|~)\s*((?:u\+|0x)?[0-9a-f]{1,6})$/i
  );
  if (!match) return null;
  const left = match[1];
  const right = match[2];
  const isHexToken = (t: string) => /^(?:u\+|0x)[0-9a-f]+$/i.test(t) || /^[0-9a-f]{4,6}$/i.test(t);
  if (!isHexToken(left) || !isHexToken(right)) return null;
  const parseHex = (t: string) => parseInt(t.replace(/^(?:u\+|0x)/i, ''), 16);
  const start = parseHex(left);
  const end = parseHex(right);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < 0) return null;
  if (start > end) return { start: end, end: start };
  return { start, end };
}

export type GlyphStatusFilter =
  | 'implemented'
  | 'missing'
  | 'all'
  | 'modified'
  | 'deleted'
  | 'empty'
  | 'unmapped';

function safeFromCodePoint(cp: number): string | null {
  try {
    return String.fromCodePoint(cp);
  } catch {
    return null;
  }
}

function buildCodepointRanges(start: number | null, end: number | null): { start: number; end: number }[] {
  if (start !== null && end !== null) {
    const s = Math.max(0, start);
    const e = Math.min(0x10ffff, end);
    if (s > e) return [];
    return [{ start: s, end: e }];
  }

  return UNICODE_BLOCKS.map((b) => {
    const s = start !== null ? Math.max(b.start, start) : b.start;
    const e = end !== null ? Math.min(b.end, end) : b.end;
    return { start: s, end: e };
  }).filter((r) => r.start <= r.end);
}

function makeMissingGlyphPlaceholder(fontId: string, cp: number) {
  const hex = formatCodepoint(cp);
  return {
    font_id: fontId,
    glyph_index: -(cp + 1),
    unicode: cp,
    unicode_hex: hex,
    char_text: safeFromCodePoint(cp),
    name: `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`,
    advance_width: 0,
    left_side_bearing: 0,
    svg_path: '',
    is_modified: false,
    is_deleted: false,
    is_missing: true,
  };
}

export async function queryGlyphs(
  fontId: string,
  {
    search = '',
    start = null,
    end = null,
    includeDeleted = false,
    status = 'implemented',
    hideInvisible = false,
    limit = 120,
    offset = 0,
  }: {
    search?: string;
    start?: number | null;
    end?: number | null;
    includeDeleted?: boolean;
    status?: GlyphStatusFilter;
    hideInvisible?: boolean;
    limit?: number;
    offset?: number;
  }
) {
  const trimmedSearch = search.trim();
  const searchRange = parseCodepointRangeInput(trimmedSearch);
  const effectiveStart =
    searchRange !== null
      ? start !== null
        ? Math.max(start, searchRange.start)
        : searchRange.start
      : start;
  const effectiveEnd =
    searchRange !== null
      ? end !== null
        ? Math.min(end, searchRange.end)
        : searchRange.end
      : end;
  const effectiveSearch = searchRange !== null ? '' : trimmedSearch;

  if (status === 'missing' || status === 'all') {
    const ranges = buildCodepointRanges(effectiveStart, effectiveEnd);
    if (ranges.length === 0) {
      return { total: 0, items: [] };
    }

    const lowerSearch = effectiveSearch.toLowerCase();
    const parsedCp =
      /^u\+[0-9a-f]+$/i.test(effectiveSearch) || /^0x[0-9a-f]+$/i.test(effectiveSearch)
        ? parseCodepointInput(effectiveSearch)
        : null;
    const singleCharCp =
      effectiveSearch && [...effectiveSearch].length === 1
        ? effectiveSearch.codePointAt(0) ?? null
        : null;

    const rangeWhere = ['font_id = $1', 'unicode IS NOT NULL'];
    const rangeParams: any[] = [fontId];
    let pIdx = 2;
    if (!includeDeleted) {
      rangeWhere.push('NOT is_deleted');
    }
    if (effectiveStart !== null) {
      rangeWhere.push(`unicode >= $${pIdx++}`);
      rangeParams.push(effectiveStart);
    }
    if (effectiveEnd !== null) {
      rangeWhere.push(`unicode <= $${pIdx++}`);
      rangeParams.push(effectiveEnd);
    }

    const implRows = await queryAll(
      `SELECT DISTINCT unicode::INTEGER AS unicode FROM glyphs WHERE ${rangeWhere.join(' AND ')}`,
      rangeParams
    );
    const implementedSet = new Set<number>(implRows.map((r: any) => Number(r.unicode)));

    const nameMatchSet = new Set<number>();
    if (status === 'all' && effectiveSearch && parsedCp === null) {
      const nameRows = await queryAll(
        `SELECT DISTINCT unicode::INTEGER AS unicode
         FROM glyphs
         WHERE ${rangeWhere.join(' AND ')} AND LOWER(name) LIKE $${pIdx}`,
        [...rangeParams, `%${lowerSearch}%`]
      );
      for (const r of nameRows) {
        nameMatchSet.add(Number(r.unicode));
      }
    }

    const matchesSearch = (cp: number) => {
      if (!effectiveSearch) return true;
      if (parsedCp !== null) {
        return cp === parsedCp;
      }
      if (singleCharCp !== null) {
        if (cp === singleCharCp) return true;
        if (status === 'all' && nameMatchSet.has(cp)) return true;
        return false;
      }
      const hex = formatCodepoint(cp)!.toLowerCase();
      if (hex.includes(lowerSearch)) return true;
      if (status === 'all' && nameMatchSet.has(cp)) return true;
      return false;
    };

    const pageCps: number[] = [];
    let total = 0;

    for (const r of ranges) {
      for (let cp = r.start; cp <= r.end; cp++) {
        if (hideInvisible && !isReferenceComparableCodepoint(cp)) continue;
        const isImpl = implementedSet.has(cp);
        if (status === 'missing' && isImpl) continue;
        if (!matchesSearch(cp)) continue;
        if (total >= offset && pageCps.length < limit) {
          pageCps.push(cp);
        }
        total++;
      }
    }

    if (pageCps.length === 0) {
      return { total, items: [] };
    }

    if (status === 'missing') {
      return {
        total,
        items: pageCps.map((cp) => makeMissingGlyphPlaceholder(fontId, cp)),
      };
    }

    const pageImplCps = pageCps.filter((cp) => implementedSet.has(cp));
    const glyphByCp = new Map<number, any>();
    if (pageImplCps.length > 0) {
      const placeholders = pageImplCps.map((_, idx) => `$${idx + 2}`).join(', ');
      const glyphRows = await queryAll(
        `SELECT font_id, glyph_index, unicode, unicode_hex, char_text, name, advance_width, left_side_bearing, svg_path, is_modified, is_deleted
         FROM glyphs
         WHERE font_id = $1 ${includeDeleted ? '' : 'AND NOT is_deleted'} AND unicode IN (${placeholders})
         QUALIFY ROW_NUMBER() OVER (PARTITION BY unicode ORDER BY glyph_index ASC) = 1`,
        [fontId, ...pageImplCps]
      );
      for (const row of glyphRows) {
        glyphByCp.set(Number(row.unicode), { ...row, is_missing: false });
      }
    }

    return {
      total,
      items: pageCps.map((cp) => glyphByCp.get(cp) ?? makeMissingGlyphPlaceholder(fontId, cp)),
    };
  }

  const conditions = ['font_id = $1'];
  const params: any[] = [fontId];
  let idx = 2;

  if (status === 'deleted') {
    conditions.push('is_deleted');
  } else {
    if (!includeDeleted) {
      conditions.push('NOT is_deleted');
    }
    if (status === 'modified') {
      conditions.push('is_modified');
    } else if (status === 'empty') {
      conditions.push("TRIM(COALESCE(svg_path, '')) = ''");
    } else if (status === 'unmapped') {
      conditions.push('unicode IS NULL');
    }
  }

  if (effectiveStart !== null) {
    conditions.push(`unicode >= $${idx++}`);
    params.push(effectiveStart);
  }
  if (effectiveEnd !== null) {
    conditions.push(`unicode <= $${idx++}`);
    params.push(effectiveEnd);
  }

  if (effectiveSearch) {
    const parsedCp =
      /^u\+[0-9a-f]+$/i.test(effectiveSearch) || /^0x[0-9a-f]+$/i.test(effectiveSearch)
        ? parseCodepointInput(effectiveSearch)
        : null;

    if (parsedCp !== null) {
      conditions.push(`(unicode = $${idx} OR LOWER(name) LIKE $${idx + 1})`);
      params.push(parsedCp, `%${effectiveSearch.toLowerCase()}%`);
      idx += 2;
    } else {
      conditions.push(`(char_text = $${idx} OR LOWER(name) LIKE $${idx + 1} OR LOWER(unicode_hex) LIKE $${idx + 1})`);
      params.push(effectiveSearch, `%${effectiveSearch.toLowerCase()}%`);
      idx += 2;
    }
  }

  const whereClause = conditions.join(' AND ');
  const countRows = await queryAll(`SELECT COUNT(*)::INTEGER AS total FROM glyphs WHERE ${whereClause}`, params);
  const total = countRows[0]?.total ?? 0;

  const items = await queryAll(
    `SELECT font_id, glyph_index, unicode, unicode_hex, char_text, name, advance_width, left_side_bearing, svg_path, is_modified, is_deleted
     FROM glyphs
     WHERE ${whereClause}
     ORDER BY CASE WHEN unicode IS NULL THEN 1 ELSE 0 END, unicode ASC, glyph_index ASC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    [...params, limit, offset]
  );

  return { total, items };
}

export async function getFontRanges(fontId: string) {
  const summaryRows = await queryAll(
    `SELECT
       COUNT(*)::INTEGER AS total_glyphs,
       COUNT(*) FILTER (WHERE NOT is_deleted)::INTEGER AS active_glyphs,
       COUNT(*) FILTER (WHERE NOT is_deleted AND unicode IS NOT NULL)::INTEGER AS mapped_glyphs,
       COUNT(*) FILTER (WHERE is_modified AND NOT is_deleted)::INTEGER AS modified_glyphs,
       COUNT(*) FILTER (WHERE is_deleted)::INTEGER AS deleted_glyphs,
       MIN(unicode) FILTER (WHERE NOT is_deleted AND unicode IS NOT NULL)::INTEGER AS min_unicode,
       MAX(unicode) FILTER (WHERE NOT is_deleted AND unicode IS NOT NULL)::INTEGER AS max_unicode
      FROM glyphs
      WHERE font_id = $1`,
    [fontId]
  );

  const summary = summaryRows[0] || {};
  const blocks = [];

  for (const block of UNICODE_BLOCKS) {
    const rows = await queryAll(
      `SELECT COUNT(*)::INTEGER AS count
       FROM glyphs
       WHERE font_id = $1 AND NOT is_deleted AND unicode >= $2 AND unicode <= $3`,
      [fontId, block.start, block.end]
    );
    const count = rows[0]?.count ?? 0;
    if (count > 0) {
      const totalInBlock = block.end - block.start + 1;
      blocks.push({
        name: block.name,
        start: block.start,
        end: block.end,
        startHex: formatCodepoint(block.start),
        endHex: formatCodepoint(block.end),
        glyphCount: count,
        totalInBlock,
        coveragePercent: Math.round((count / totalInBlock) * 1000) / 10,
      });
    }
  }

  return {
    summary: {
      ...summary,
      min_unicode_hex: formatCodepoint(summary.min_unicode),
      max_unicode_hex: formatCodepoint(summary.max_unicode),
    },
    blocks,
  };
}

export async function updateGlyph(fontId: string, glyphIndex: number, { svg_path, advance_width, left_side_bearing, name }: { svg_path?: string; advance_width?: number; left_side_bearing?: number; name?: string }) {
  const existing = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  if (!existing.length) return null;

  const current = existing[0];
  const nextPath = svg_path !== undefined ? svg_path : current.svg_path;
  const nextAdvance = advance_width !== undefined ? Number(advance_width) : current.advance_width;
  const nextLsb = left_side_bearing !== undefined ? Number(left_side_bearing) : current.left_side_bearing;
  const nextName = name !== undefined ? name : current.name;

  await execute(
    `UPDATE glyphs
     SET svg_path = $1, advance_width = $2, left_side_bearing = $3, name = $4, is_modified = TRUE, is_deleted = FALSE
     WHERE font_id = $5 AND glyph_index = $6`,
    [nextPath, nextAdvance, nextLsb, nextName, fontId, glyphIndex]
  );

  const updated = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  return updated[0] || null;
}

export async function createGlyph(
  fontId: string,
  {
    unicode,
    svg_path = '',
    advance_width = 0,
    left_side_bearing = 0,
    name,
  }: {
    unicode: number;
    svg_path?: string;
    advance_width?: number;
    left_side_bearing?: number;
    name?: string;
  }
) {
  const existingByUnicode = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND unicode = $2 ORDER BY glyph_index ASC LIMIT 1`,
    [fontId, unicode]
  );

  const unicodeHex = formatCodepoint(unicode);
  const charText = safeFromCodePoint(unicode);
  const nextName =
    name?.trim() || `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`;
  const nextAdvance = Number.isFinite(Number(advance_width)) ? Number(advance_width) : 0;
  const nextLsb = Number.isFinite(Number(left_side_bearing)) ? Number(left_side_bearing) : 0;
  const nextPath = svg_path ?? '';

  // If a soft-deleted glyph already occupies this codepoint, restore and update it
  if (existingByUnicode.length > 0) {
    const existing = existingByUnicode[0];
    await execute(
      `UPDATE glyphs
       SET svg_path = $1, advance_width = $2, left_side_bearing = $3, name = $4, is_modified = TRUE, is_deleted = FALSE
       WHERE font_id = $5 AND glyph_index = $6`,
      [nextPath, nextAdvance, nextLsb, nextName, fontId, existing.glyph_index]
    );
    const updated = await queryAll(
      `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
      [fontId, existing.glyph_index]
    );
    return updated[0] || null;
  }

  const maxRows = await queryAll(
    `SELECT COALESCE(MAX(glyph_index), -1)::INTEGER AS max_idx FROM glyphs WHERE font_id = $1`,
    [fontId]
  );
  const nextIdx = Number(maxRows[0]?.max_idx ?? -1) + 1;

  await execute(
    `INSERT INTO glyphs (font_id, glyph_index, unicode, unicode_hex, char_text, name, advance_width, left_side_bearing, svg_path, is_modified, is_deleted)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, FALSE)`,
    [fontId, nextIdx, unicode, unicodeHex, charText, nextName, nextAdvance, nextLsb, nextPath]
  );

  const created = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, nextIdx]
  );
  return created[0] || null;
}

export async function restoreGlyph(fontId: string, glyphIndex: number) {
  const existing = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  if (!existing.length) return null;

  await execute(
    `UPDATE glyphs SET is_deleted = FALSE WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  const updated = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  return updated[0] || null;
}

export async function deleteGlyph(fontId: string, glyphIndex: number) {
  const existing = await queryAll(
    `SELECT * FROM glyphs WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  if (!existing.length) return null;

  await execute(
    `UPDATE glyphs SET is_deleted = TRUE WHERE font_id = $1 AND glyph_index = $2`,
    [fontId, glyphIndex]
  );
  return { deleted: true, font_id: fontId, glyph_index: glyphIndex };
}

export async function getGlyphOverrides(fontId: string) {
  return queryAll(
    `SELECT glyph_index, unicode, unicode_hex, char_text, name, advance_width, left_side_bearing, svg_path, is_modified, is_deleted
     FROM glyphs
     WHERE font_id = $1 AND (is_modified = TRUE OR is_deleted = TRUE)`,
    [fontId]
  );
}

export function isPrivateUseCodepoint(cp: number): boolean {
  return (
    (cp >= 0xe000 && cp <= 0xf8ff) ||
    (cp >= 0xf0000 && cp <= 0xffffd) ||
    (cp >= 0x100000 && cp <= 0x10fffd)
  );
}

export function isInvisibleCodepoint(cp: number): boolean {
  if ((cp >= 0x0000 && cp <= 0x001f) || (cp >= 0x007f && cp <= 0x009f)) return true;
  if (
    cp === 0x0020 ||
    cp === 0x00a0 ||
    cp === 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    cp === 0x202f ||
    cp === 0x205f ||
    cp === 0x3000
  ) {
    return true;
  }
  if (
    cp === 0x00ad ||
    cp === 0x034f ||
    cp === 0x061c ||
    cp === 0x115f ||
    cp === 0x1160 ||
    cp === 0x17b4 ||
    cp === 0x17b5 ||
    cp === 0x180e ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x206f) ||
    cp === 0x3164 ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    cp === 0xfeff ||
    cp === 0xffa0 ||
    (cp >= 0xfff9 && cp <= 0xfffb) ||
    (cp >= 0xe0100 && cp <= 0xe01ef)
  ) {
    return true;
  }
  return false;
}

export function isReferenceComparableCodepoint(cp: number | null | undefined): cp is number {
  if (cp === null || cp === undefined || !Number.isInteger(cp) || cp < 0) return false;
  return !isPrivateUseCodepoint(cp) && !isInvisibleCodepoint(cp);
}

export async function getReferenceGlyphs(
  fontId: string,
  unicode: number,
  { limit = 4, offset = 0 }: { limit?: number; offset?: number } = {}
) {
  const block = UNICODE_BLOCKS.find((b) => unicode >= b.start && unicode <= b.end) ?? null;

  if (!isReferenceComparableCodepoint(unicode)) {
    return {
      blockName: block?.name ?? null,
      total: 0,
      hasMore: false,
      items: [],
    };
  }

  const countRows = await queryAll(
    `SELECT COUNT(DISTINCT g.font_id)::INTEGER AS total
     FROM glyphs g
     JOIN fonts f ON f.id = g.font_id
     WHERE g.font_id != $1
       AND NOT g.is_deleted
       AND g.unicode = $2
       AND TRIM(COALESCE(g.svg_path, '')) != ''`,
    [fontId, unicode]
  );
  const total = countRows[0]?.total ?? 0;

  if (total === 0) {
    return {
      blockName: block?.name ?? null,
      total: 0,
      hasMore: false,
      items: [],
    };
  }

  const items = await queryAll(
    `WITH target AS (
       SELECT LOWER(TRIM(COALESCE(family_name, ''))) AS fam
       FROM fonts
       WHERE id = $1
     )
     SELECT
       f.id AS font_id,
       f.family_name,
       f.subfamily_name,
       f.filename,
       f.units_per_em,
       f.ascender,
       f.descender,
       g.glyph_index,
       g.unicode,
       g.unicode_hex,
       g.char_text,
       g.name,
       g.advance_width,
       g.left_side_bearing,
       g.svg_path,
       (COALESCE(target.fam, '') != '' AND LOWER(TRIM(COALESCE(f.family_name, ''))) = target.fam) AS same_family
     FROM glyphs g
     JOIN fonts f ON f.id = g.font_id
     LEFT JOIN target ON TRUE
     WHERE g.font_id != $1
       AND NOT g.is_deleted
       AND g.unicode = $2
       AND TRIM(COALESCE(g.svg_path, '')) != ''
     QUALIFY ROW_NUMBER() OVER (PARTITION BY f.id ORDER BY g.glyph_index ASC) = 1
     ORDER BY same_family DESC, f.created_at DESC, f.id ASC
     LIMIT $3 OFFSET $4`,
    [fontId, unicode, limit, offset]
  );

  return {
    blockName: block?.name ?? null,
    total,
    hasMore: offset + items.length < total,
    items,
  };
}



async function detectOutlinesFormat(filePath: string): Promise<'truetype' | 'cff'> {
  const fh = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await fh.read(header, 0, 12, 0);
    if (bytesRead < 8) return 'truetype';
    const sig = header.subarray(0, 4).toString('ascii');
    if (sig === 'OTTO') return 'cff';
    if (sig === 'wOFF') {
      const flavor = header.subarray(4, 8).toString('ascii');
      return flavor === 'OTTO' ? 'cff' : 'truetype';
    }
    return 'truetype';
  } finally {
    await fh.close();
  }
}

export async function getExportOptions(fontId: string) {
  const fontRow = await getFontById(fontId);
  if (!fontRow) return null;

  const stat = await fs.stat(fontRow.file_path);
  const outlinesFormat = await detectOutlinesFormat(fontRow.file_path);
  const sourceExt = path.extname(fontRow.filename || fontRow.file_path);
  const options = buildExportOptions(
    outlinesFormat,
    stat.size,
    sourceExt,
    Number(fontRow.active_glyph_count ?? fontRow.glyph_count ?? 0),
    Number(fontRow.glyph_count ?? 0)
  );

  return {
    outlinesFormat,
    sourceBytes: stat.size,
    options,
  };
}

export async function exportFont(
  fontId: string,
  formatsInput: string | string[] = ['ttf'],
  options?: { compressSvgz?: boolean }
) {
  const fontRow = await getFontById(fontId);
  if (!fontRow) return null;

  const rawList = Array.isArray(formatsInput) ? formatsInput : [formatsInput];
  const validSet = new Set<ExportFormatId>();
  let compressSvgz = Boolean(options?.compressSvgz);
  for (const item of rawList) {
    const fmt = String(item).toLowerCase();
    if (fmt === 'ttf' || fmt === 'otf' || fmt === 'woff' || fmt === 'svg') {
      validSet.add(fmt);
    } else if (fmt === 'svgz') {
      validSet.add('svg');
      compressSvgz = true;
    }
  }

  const buffer = await fs.readFile(fontRow.file_path);
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  const font = opentype.parse(arrayBuffer);

  const rows = await queryAll(
    `SELECT glyph_index, unicode, name, advance_width, left_side_bearing, svg_path, is_modified, is_deleted
     FROM glyphs
     WHERE font_id = $1 AND (is_modified = TRUE OR is_deleted = TRUE)
     ORDER BY glyph_index ASC`,
    [fontId]
  );

  const overrides = new Map<number, any>();
  for (const row of rows) {
    overrides.set(row.glyph_index, row);
  }

  const baseName = (fontRow.family_name || fontRow.filename).replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'font';
  const originalLength = font.glyphs.length;

  for (let i = 0; i < originalLength; i++) {
    const glyph = font.glyphs.get(i);
    const ov = overrides.get(glyph.index);
    if (!ov) continue;

    if (ov.is_deleted) {
      glyph.path = new opentype.Path();
      glyph.advanceWidth = 0;
      glyph.leftSideBearing = 0;
      continue;
    }

    if (ov.is_modified) {
      if (ov.name) glyph.name = ov.name;
      if (Number.isFinite(ov.advance_width)) glyph.advanceWidth = Number(ov.advance_width);
      if (Number.isFinite(ov.left_side_bearing)) glyph.leftSideBearing = Number(ov.left_side_bearing);
      const newPath = ov.svg_path ? svgPathToOpentypePath(ov.svg_path) : null;
      if (newPath) glyph.path = newPath;
    }
  }

  // Append newly created glyphs added via createGlyph
  if (typeof font.glyphs.push === 'function') {
    for (const row of rows) {
      if (row.glyph_index < originalLength || row.is_deleted) continue;
      const nextIndex = font.glyphs.length;
      const newPath = (row.svg_path ? svgPathToOpentypePath(row.svg_path) : null) || new opentype.Path();
      newPath.unitsPerEm = font.unitsPerEm;
      const newGlyph = new opentype.Glyph({
        index: nextIndex,
        name:
          row.name ||
          (row.unicode !== null && row.unicode !== undefined
            ? `uni${Number(row.unicode).toString(16).toUpperCase().padStart(4, '0')}`
            : `glyph_${nextIndex}`),
        unicode:
          typeof row.unicode === 'number' && !Number.isNaN(row.unicode) ? row.unicode : undefined,
        advanceWidth: Number.isFinite(row.advance_width) ? Number(row.advance_width) : 0,
        leftSideBearing: Number.isFinite(row.left_side_bearing) ? Number(row.left_side_bearing) : 0,
        path: newPath,
      });
      font.glyphs.push(nextIndex, () => newGlyph);
    }
    font.numGlyphs = font.glyphs.length;
  }

  const formats: ExportFormatId[] =
    validSet.size > 0
      ? Array.from(validSet)
      : [font.outlinesFormat === 'cff' ? 'otf' : 'ttf'];

  let cachedSfnt: Buffer | null = null;
  const getSfntBuffer = () => {
    if (!cachedSfnt) {
      cachedSfnt = Buffer.from(font.toArrayBuffer());
    }
    return cachedSfnt;
  };

  const entries: { name: string; data: Buffer; contentType: string }[] = [];
  for (const fmt of formats) {
    if (fmt === 'ttf' || fmt === 'otf') {
      entries.push({
        name: `${baseName}.${fmt}`,
        data: getSfntBuffer(),
        contentType: fmt === 'otf' ? 'font/otf' : 'font/ttf',
      });
    } else if (fmt === 'woff') {
      entries.push({
        name: `${baseName}.woff`,
        data: sfntToWoff(getSfntBuffer()),
        contentType: 'font/woff',
      });
    } else if (fmt === 'svg') {
      const svgBuffer = Buffer.from(fontToSvgFont(font, fontRow), 'utf8');
      if (compressSvgz) {
        entries.push({
          name: `${baseName}.svgz`,
          data: zlib.gzipSync(svgBuffer, { level: 9 }),
          contentType: 'application/octet-stream',
        });
      } else {
        entries.push({
          name: `${baseName}.svg`,
          data: svgBuffer,
          contentType: 'image/svg+xml; charset=utf-8',
        });
      }
    }
  }

  if (entries.length === 1) {
    return {
      buffer: entries[0].data,
      filename: entries[0].name,
      contentType: entries[0].contentType,
    };
  }

  const zipBuffer = createZipBuffer(entries.map(({ name, data }) => ({ name, data })));
  return {
    buffer: zipBuffer,
    filename: `${baseName}_fonts.zip`,
    contentType: 'application/zip',
  };
}
