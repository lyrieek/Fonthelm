import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createGlyph,
  deleteFont,
  deleteGlyph,
  exportFont,
  getExportOptions,
  getFontById,
  getFontRanges,
  getGlyphOverrides,
  getReferenceGlyphs,
  listFonts,
  parseAndStoreFont,
  parseCodepointInput,
  queryGlyphs,
  restoreGlyph,
  updateGlyph,
  type GlyphStatusFilter,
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
    try {
      const file = await request.file();
      if (!file) {
        return reply.code(400).send({ error: 'No font file uploaded' });
      }
      if (!/\.(ttf|otf|woff|svg|svgz)$/i.test(file.filename)) {
        return reply.code(400).send({
          error: `不支持的字体文件「${file.filename}」，仅支持 .ttf、.otf、.woff、.svg、.svgz 格式`,
        });
      }
      const buffer = await file.toBuffer();
      const font = await parseAndStoreFont(buffer, file.filename);
      return reply.code(201).send(font);
    } catch (err: any) {
      request.log.error(err);
      const status = err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 400;
      return reply.code(status).send({ error: `Failed to parse font: ${err.message}` });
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

  fastify.delete('/api/fonts/:id', async (request: any, reply: any) => {
    const result = await deleteFont(request.params.id);
    if (!result) return reply.code(404).send({ error: 'Font not found' });
    return result;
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

    const {
      search = '',
      start = '',
      end = '',
      includeDeleted = 'false',
      status = 'implemented',
      hideInvisible = 'false',
      limit = '120',
      offset = '0',
    } = request.query;
    const startCp = parseCodepointInput(start);
    const endCp = parseCodepointInput(end);
    const validStatuses: GlyphStatusFilter[] = [
      'implemented',
      'missing',
      'all',
      'modified',
      'deleted',
      'empty',
      'unmapped',
    ];
    const normalizedStatus: GlyphStatusFilter = validStatuses.includes(status)
      ? status
      : 'implemented';

    return queryGlyphs(request.params.id, {
      search,
      start: startCp,
      end: endCp,
      includeDeleted: includeDeleted === 'true',
      status: normalizedStatus,
      hideInvisible: hideInvisible === 'true',
      limit: Math.min(Number(limit) || 120, 500),
      offset: Math.max(Number(offset) || 0, 0),
    });
  });

  fastify.get('/api/fonts/:id/overrides', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    return getGlyphOverrides(request.params.id);
  });

  fastify.get('/api/fonts/:id/glyph-references', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });

    const { unicode = '', limit = '4', offset = '0' } = request.query || {};
    const cp = parseCodepointInput(unicode);
    if (cp === null || !Number.isInteger(cp) || cp < 0) {
      return reply.code(400).send({ error: 'Invalid unicode codepoint' });
    }

    return getReferenceGlyphs(request.params.id, cp, {
      limit: Math.min(Math.max(Number(limit) || 4, 1), 24),
      offset: Math.max(Number(offset) || 0, 0),
    });
  });

  fastify.post('/api/fonts/:id/glyphs', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    const body = request.body || {};
    const unicode = Number(body.unicode);
    if (!Number.isInteger(unicode) || unicode < 0 || unicode > 0x10ffff) {
      return reply.code(400).send({ error: 'Invalid unicode codepoint' });
    }
    const created = await createGlyph(request.params.id, {
      unicode,
      svg_path: body.svg_path,
      advance_width: body.advance_width,
      left_side_bearing: body.left_side_bearing,
      name: body.name,
    });
    return reply.code(201).send(created);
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

  fastify.post('/api/fonts/:id/glyphs/:glyphIndex/restore', async (request: any, reply: any) => {
    const glyphIndex = Number(request.params.glyphIndex);
    if (!Number.isInteger(glyphIndex)) {
      return reply.code(400).send({ error: 'Invalid glyph index' });
    }
    const restored = await restoreGlyph(request.params.id, glyphIndex);
    if (!restored) return reply.code(404).send({ error: 'Glyph not found' });
    return restored;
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

  fastify.get('/api/fonts/:id/export-options', async (request: any, reply: any) => {
    const result = await getExportOptions(request.params.id);
    if (!result) return reply.code(404).send({ error: 'Font not found' });
    return result;
  });

  fastify.post('/api/fonts/:id/export', async (request: any, reply: any) => {
    const font = await getFontById(request.params.id);
    if (!font) return reply.code(404).send({ error: 'Font not found' });
    const body = request.body || {};
    const formats = Array.isArray(body.formats)
      ? body.formats
      : body.format
        ? [body.format]
        : ['ttf'];
    const result = await exportFont(request.params.id, formats, {
      compressSvgz: Boolean(body.compressSvgz),
    });
    if (!result) return reply.code(404).send({ error: 'Font not found' });
    return reply
      .header('Content-Type', result.contentType || 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .send(result.buffer);
  });
}
