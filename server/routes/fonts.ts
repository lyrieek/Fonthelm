import fs from 'node:fs/promises';
import path from 'node:path';
import {
  deleteGlyph,
  exportFont,
  getFontById,
  getFontRanges,
  getGlyphOverrides,
  listFonts,
  parseAndStoreFont,
  parseCodepointInput,
  queryGlyphs,
  updateGlyph,
} from '../fontService.js';

const SAMPLE_FONT_CANDIDATES = [
  'C:\\Windows\\Fonts\\consola.ttf',
  'C:\\Windows\\Fonts\\arial.ttf',
  'C:\\Windows\\Fonts\\segoeui.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
];

export default async function fontRoutes(fastify: any) {
  fastify.get('/api/fonts', async () => {
    return listFonts();
  });

  fastify.post('/api/fonts/upload', async (request: any, reply: any) => {
    const file = await request.file();
    if (!file) {
      return reply.code(400).send({ error: 'No font file uploaded' });
    }
    const buffer = await file.toBuffer();
    try {
      const font = await parseAndStoreFont(buffer, file.filename);
      return reply.code(201).send(font);
    } catch (err: any) {
      request.log.error(err);
      return reply.code(400).send({ error: `Failed to parse font: ${err.message}` });
    }
  });

  fastify.post('/api/fonts/sample', async (request: any, reply: any) => {
    for (const candidate of SAMPLE_FONT_CANDIDATES) {
      try {
        const buffer = await fs.readFile(candidate);
        const font = await parseAndStoreFont(buffer, path.basename(candidate));
        return reply.code(201).send(font);
      } catch {
        // try next candidate
      }
    }
    return reply.code(404).send({ error: 'No sample system font found on this machine. Please upload a .ttf or .otf file.' });
  });

  fastify.get('/api/fonts/:id', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    return font;
  });

  fastify.get('/api/fonts/:id/binary', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    const buffer = await fs.readFile(font.file_path);
    return reply
      .header('Content-Type', 'font/ttf')
      .header('Content-Disposition', `inline; filename="${font.filename}"`)
      .send(buffer);
  });

  fastify.get('/api/fonts/:id/ranges', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    return getFontRanges(request.params.id);
  });

  fastify.get('/api/fonts/:id/glyphs', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });

    const { search = '', start = '', end = '', includeDeleted = 'false', limit = '120', offset = '0' } = request.query;
    const startCp = parseCodepointInput(start);
    const endCp = parseCodepointInput(end);

    return queryGlyphs(request.params.id, {
      search,
      start: startCp,
      end: endCp,
      includeDeleted: includeDeleted === 'true',
      limit: Math.min(Number(limit) || 120, 500),
      offset: Math.max(Number(offset) || 0, 0),
    });
  });

  fastify.get('/api/fonts/:id/overrides', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    return getGlyphOverrides(request.params.id);
  });

  fastify.patch('/api/fonts/:id/glyphs/:glyphIndex', async (request: any, reply: any) => {
    const glyphIndex = Number(request.params.glyphIndex);
    if (!Number.isInteger(glyphIndex)) {
      return reply.code(400).send({ error: 'Invalid glyph index' });
    }
    const updated = await updateGlyph(request.params.id, glyphIndex, request.body || {});
    if (!updated) return reply.code(404).send({ error: 'Glyph not found' });
    return updated;
  });

  fastify.delete('/api/fonts/:id/glyphs/:glyphIndex', async (request: any, reply: any) => {
    const glyphIndex = Number(request.params.glyphIndex);
    if (!Number.isInteger(glyphIndex)) {
      return reply.code(400).send({ error: 'Invalid glyph index' });
    }
    const result = await deleteGlyph(request.params.id, glyphIndex);
    if (!result) return reply.code(404).send({ error: 'Glyph not found' });
    return result;
  });

  fastify.post('/api/fonts/:id/export', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    const { format = 'ttf' } = request.body || {};
    const result = await exportFont(request.params.id, format);
    if (!result) return reply.code(404).send({ error: 'Font not found' });
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .send(result.buffer);
  });
}
