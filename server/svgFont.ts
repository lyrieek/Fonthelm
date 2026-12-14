import path from 'node:path';
import zlib from 'node:zlib';
import * as opentypeModule from 'opentype.js';

const opentype: typeof opentypeModule = (() => {
  const mod = opentypeModule as Record<string, any>;
  if (typeof mod.parse === 'function') return mod as typeof opentypeModule;
  const def = mod['default'];
  if (typeof def?.parse === 'function') return def as typeof opentypeModule;
  return (def?.['default'] ?? mod) as typeof opentypeModule;
})();

const TOKEN_RE = /([MLHVCSQTZmlhvcsqtz])|([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/g;

/**
 * Convert an SVG path `d` string into an opentype.Path.
 * When `flipYAxis` is true (default), Y coordinates are negated to convert from
 * screen coordinates (Y-down) to font coordinates (Y-up).
 * SVG <font> glyphs already use Y-up coordinates, so pass `flipYAxis = false`.
 */
export function svgPathToOpentypePath(d: string, flipYAxis = true) {
  if (!d || !d.trim()) return null;
  const path = new opentype.Path();
  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(d)) !== null) {
    tokens.push(match[0]);
  }

  let i = 0;
  let currentCmd = '';
  let prevCmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCubicX2 = 0;
  let lastCubicY2 = 0;
  let lastQuadX1 = 0;
  let lastQuadY1 = 0;

  const nextNum = () => parseFloat(tokens[i++] || '0');
  const isCmd = (t: string) => /^[a-zA-Z]$/.test(t);
  const mapY = (y: number) => (flipYAxis ? -y : y);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      currentCmd = tokens[i++];
    }

    if (currentCmd === 'Z' || currentCmd === 'z') {
      path.close();
      cx = sx;
      cy = sy;
      prevCmd = currentCmd;
      currentCmd = '';
      continue;
    }

    if (i >= tokens.length || isCmd(tokens[i])) continue;

    switch (currentCmd) {
      case 'M': {
        const x = nextNum();
        const y = mapY(nextNum());
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        path.moveTo(x, y);
        prevCmd = currentCmd;
        currentCmd = 'L';
        break;
      }
      case 'm': {
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        path.moveTo(x, y);
        prevCmd = currentCmd;
        currentCmd = 'l';
        break;
      }
      case 'L': {
        const x = nextNum();
        const y = mapY(nextNum());
        cx = x;
        cy = y;
        path.lineTo(x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'l': {
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        cx = x;
        cy = y;
        path.lineTo(x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'H': {
        const x = nextNum();
        cx = x;
        path.lineTo(x, cy);
        prevCmd = currentCmd;
        break;
      }
      case 'h': {
        const x = cx + nextNum();
        cx = x;
        path.lineTo(x, cy);
        prevCmd = currentCmd;
        break;
      }
      case 'V': {
        const y = mapY(nextNum());
        cy = y;
        path.lineTo(cx, y);
        prevCmd = currentCmd;
        break;
      }
      case 'v': {
        const y = cy + mapY(nextNum());
        cy = y;
        path.lineTo(cx, y);
        prevCmd = currentCmd;
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = mapY(nextNum());
        const x = nextNum();
        const y = mapY(nextNum());
        lastQuadX1 = x1;
        lastQuadY1 = y1;
        cx = x;
        cy = y;
        path.quadTo(x1, y1, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'q': {
        const x1 = cx + nextNum();
        const y1 = cy + mapY(nextNum());
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        lastQuadX1 = x1;
        lastQuadY1 = y1;
        cx = x;
        cy = y;
        path.quadTo(x1, y1, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'T': {
        const isPrevQuad = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
        const x1 = isPrevQuad ? 2 * cx - lastQuadX1 : cx;
        const y1 = isPrevQuad ? 2 * cy - lastQuadY1 : cy;
        const x = nextNum();
        const y = mapY(nextNum());
        lastQuadX1 = x1;
        lastQuadY1 = y1;
        cx = x;
        cy = y;
        path.quadTo(x1, y1, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 't': {
        const isPrevQuad = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
        const x1 = isPrevQuad ? 2 * cx - lastQuadX1 : cx;
        const y1 = isPrevQuad ? 2 * cy - lastQuadY1 : cy;
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        lastQuadX1 = x1;
        lastQuadY1 = y1;
        cx = x;
        cy = y;
        path.quadTo(x1, y1, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = mapY(nextNum());
        const x2 = nextNum();
        const y2 = mapY(nextNum());
        const x = nextNum();
        const y = mapY(nextNum());
        lastCubicX2 = x2;
        lastCubicY2 = y2;
        cx = x;
        cy = y;
        path.curveTo(x1, y1, x2, y2, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + mapY(nextNum());
        const x2 = cx + nextNum();
        const y2 = cy + mapY(nextNum());
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        lastCubicX2 = x2;
        lastCubicY2 = y2;
        cx = x;
        cy = y;
        path.curveTo(x1, y1, x2, y2, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 'S': {
        const isPrevCubic = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
        const x1 = isPrevCubic ? 2 * cx - lastCubicX2 : cx;
        const y1 = isPrevCubic ? 2 * cy - lastCubicY2 : cy;
        const x2 = nextNum();
        const y2 = mapY(nextNum());
        const x = nextNum();
        const y = mapY(nextNum());
        lastCubicX2 = x2;
        lastCubicY2 = y2;
        cx = x;
        cy = y;
        path.curveTo(x1, y1, x2, y2, x, y);
        prevCmd = currentCmd;
        break;
      }
      case 's': {
        const isPrevCubic = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
        const x1 = isPrevCubic ? 2 * cx - lastCubicX2 : cx;
        const y1 = isPrevCubic ? 2 * cy - lastCubicY2 : cy;
        const x2 = cx + nextNum();
        const y2 = cy + mapY(nextNum());
        const x = cx + nextNum();
        const y = cy + mapY(nextNum());
        lastCubicX2 = x2;
        lastCubicY2 = y2;
        cx = x;
        cy = y;
        path.curveTo(x1, y1, x2, y2, x, y);
        prevCmd = currentCmd;
        break;
      }
      default: {
        i++;
        break;
      }
    }
  }
  return path;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseXmlAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function isGzipBuffer(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

/**
 * Parse an SVG 1.1 <font> or gzip-compressed SVGZ font buffer into an SFNT (TTF) Buffer.
 */
export function parseSvgFontToSfnt(buffer: Buffer, filename: string): Buffer {
  let xmlText: string;
  const isSvgz = path.extname(filename).toLowerCase() === '.svgz' || isGzipBuffer(buffer);
  if (isSvgz) {
    try {
      xmlText = zlib.gunzipSync(buffer).toString('utf8');
    } catch (err: any) {
      throw new Error(`无法解压 SVGZ 文件: ${err?.message || '无效的 gzip 数据'}`);
    }
  } else {
    xmlText = buffer.toString('utf8');
  }

  const fontMatch = /<font\b([^>]*)>/i.exec(xmlText);
  if (!fontMatch) {
    throw new Error('文件中未找到有效的 SVG <font> 定义');
  }
  const fontAttrs = parseXmlAttributes(fontMatch[1]);

  const fontFaceMatch = /<font-face\b([^>]*)\/?>/i.exec(xmlText);
  const fontFaceAttrs = fontFaceMatch ? parseXmlAttributes(fontFaceMatch[1]) : {};

  const unitsPerEm = Math.max(16, Math.round(Number(fontFaceAttrs['units-per-em']) || 1000));
  const defaultAdvance = Math.max(
    0,
    Math.round(Number(fontAttrs['horiz-adv-x']) || unitsPerEm)
  );
  const ascender = Math.round(Number(fontFaceAttrs['ascent']) || unitsPerEm * 0.8);
  const rawDescent = Number(fontFaceAttrs['descent']);
  const descender = Number.isFinite(rawDescent)
    ? rawDescent > 0
      ? -Math.round(rawDescent)
      : Math.round(rawDescent)
    : -Math.round(unitsPerEm * 0.2);

  const ext = path.extname(filename);
  const fallbackName = path.basename(filename, ext) || 'SVGFont';
  const familyName = (fontFaceAttrs['font-family'] || fontAttrs['id'] || fallbackName).trim();
  const styleName = (fontFaceAttrs['font-style'] || fontFaceAttrs['font-weight'] || 'Regular').trim();

  const glyphs: any[] = [];

  // .notdef glyph from <missing-glyph>
  const missingMatch = /<missing-glyph\b([^>]*)(?:\/>|>[\s\S]*?<\/missing-glyph>)/i.exec(xmlText);
  if (missingMatch) {
    const attrs = parseXmlAttributes(missingMatch[1]);
    const adv = Number.isFinite(Number(attrs['horiz-adv-x']))
      ? Number(attrs['horiz-adv-x'])
      : defaultAdvance;
    const path = (attrs['d'] ? svgPathToOpentypePath(attrs['d'], false) : null) || new opentype.Path();
    glyphs.push(
      new opentype.Glyph({
        name: '.notdef',
        unicode: 0,
        advanceWidth: adv,
        path,
      })
    );
  } else {
    glyphs.push(
      new opentype.Glyph({
        name: '.notdef',
        unicode: 0,
        advanceWidth: defaultAdvance,
        path: new opentype.Path(),
      })
    );
  }

  // Parse all <glyph ...> elements
  const glyphRe = /<glyph\b([^>]*)(?:\/>|>[\s\S]*?<\/glyph>)/gi;
  let glyphMatch: RegExpExecArray | null;
  let idx = 1;
  while ((glyphMatch = glyphRe.exec(xmlText)) !== null) {
    const attrs = parseXmlAttributes(glyphMatch[1]);
    const unicodeStr = attrs['unicode'];
    let unicode: number | undefined;
    if (unicodeStr !== undefined && unicodeStr.length > 0) {
      const codePoints = Array.from(unicodeStr);
      if (codePoints.length === 1) {
        unicode = codePoints[0].codePointAt(0);
      }
    }

    const adv =
      attrs['horiz-adv-x'] !== undefined && Number.isFinite(Number(attrs['horiz-adv-x']))
        ? Number(attrs['horiz-adv-x'])
        : defaultAdvance;

    const glyphName = attrs['glyph-name'] || `glyph_${idx}`;
    const path = (attrs['d'] ? svgPathToOpentypePath(attrs['d'], false) : null) || new opentype.Path();

    glyphs.push(
      new opentype.Glyph({
        name: glyphName,
        unicode,
        advanceWidth: adv,
        path,
      })
    );
    idx++;
  }

  if (glyphs.length <= 1 && !missingMatch) {
    throw new Error('SVG 字体中未包含任何字形 (<glyph>)');
  }

  const otFont = new opentype.Font({
    familyName,
    styleName,
    unitsPerEm,
    ascender,
    descender,
    glyphs,
  });

  return Buffer.from(otFont.toArrayBuffer());
}
