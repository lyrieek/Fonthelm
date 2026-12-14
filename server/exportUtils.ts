import zlib from 'node:zlib';

export type ExportFormatId = 'ttf' | 'otf' | 'woff' | 'svg';

export interface ExportFormatOption {
  id: ExportFormatId;
  label: string;
  extension: string;
  title: string;
  description: string;
  useCase: string;
  estimatedBytes: number;
  isNative: boolean;
  recommended: boolean;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pad4(n: number): number {
  return (n + 3) & ~3;
}

/**
 * Convert an SFNT (TTF/OTF) buffer into a WOFF 1.0 buffer using zlib deflate.
 */
export function sfntToWoff(sfntBuffer: Buffer): Buffer {
  if (sfntBuffer.length < 12) {
    throw new Error('Invalid SFNT buffer: too short');
  }

  const flavor = sfntBuffer.readUInt32BE(0);
  const numTables = sfntBuffer.readUInt16BE(4);
  const sfntDirEnd = 12 + numTables * 16;
  if (sfntBuffer.length < sfntDirEnd) {
    throw new Error('Invalid SFNT buffer: truncated table directory');
  }

  interface WoffTableEntry {
    tag: Buffer;
    origChecksum: number;
    origLength: number;
    storedData: Buffer;
    compLength: number;
    woffOffset: number;
  }

  const tables: WoffTableEntry[] = [];
  let totalSfntSize = 12 + numTables * 16;
  let currentWoffOffset = 44 + numTables * 20;

  for (let i = 0; i < numTables; i++) {
    const entryOffset = 12 + i * 16;
    const tag = sfntBuffer.subarray(entryOffset, entryOffset + 4);
    const origChecksum = sfntBuffer.readUInt32BE(entryOffset + 4);
    const offset = sfntBuffer.readUInt32BE(entryOffset + 8);
    const origLength = sfntBuffer.readUInt32BE(entryOffset + 12);

    const rawData = sfntBuffer.subarray(offset, offset + origLength);
    const compressed = zlib.deflateSync(rawData, { level: 9 });
    const useCompressed = compressed.length < rawData.length;
    const storedData = useCompressed ? compressed : rawData;

    tables.push({
      tag,
      origChecksum,
      origLength,
      storedData,
      compLength: storedData.length,
      woffOffset: currentWoffOffset,
    });

    totalSfntSize += pad4(origLength);
    currentWoffOffset += pad4(storedData.length);
  }

  const totalWoffLength = currentWoffOffset;
  const out = Buffer.alloc(totalWoffLength);

  // WOFF Header (44 bytes)
  out.writeUInt32BE(0x774f4646, 0); // 'wOFF'
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(totalWoffLength, 8);
  out.writeUInt16BE(numTables, 12);
  out.writeUInt16BE(0, 14); // reserved
  out.writeUInt32BE(totalSfntSize, 16);
  out.writeUInt16BE(1, 20); // majorVersion
  out.writeUInt16BE(0, 22); // minorVersion
  out.writeUInt32BE(0, 24); // metaOffset
  out.writeUInt32BE(0, 28); // metaLength
  out.writeUInt32BE(0, 32); // metaOrigLength
  out.writeUInt32BE(0, 36); // privOffset
  out.writeUInt32BE(0, 40); // privLength

  // Table Directory + Table Data
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    const dirPos = 44 + i * 20;
    t.tag.copy(out, dirPos);
    out.writeUInt32BE(t.woffOffset, dirPos + 4);
    out.writeUInt32BE(t.compLength, dirPos + 8);
    out.writeUInt32BE(t.origLength, dirPos + 12);
    out.writeUInt32BE(t.origChecksum, dirPos + 16);
    t.storedData.copy(out, t.woffOffset);
  }

  return out;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function encodeUnicodeAttr(cp: number): string {
  // Use XML numeric character reference for safety across control/non-ASCII chars
  return `&#x${cp.toString(16).toUpperCase()};`;
}

/**
 * Serialize an opentype.js Font instance into an SVG 1.1 <font> document.
 */
export function fontToSvgFont(font: any, fontRow: any): string {
  const family = escapeXmlAttr(fontRow.family_name || fontRow.filename || 'Fonthelm');
  const upem = Number(font.unitsPerEm) || Number(fontRow.units_per_em) || 1000;
  const ascender = Number(font.ascender) || Number(fontRow.ascender) || Math.round(upem * 0.8);
  const descender = Number(font.descender) || Number(fontRow.descender) || -Math.round(upem * 0.2);

  const lines: string[] = [
    '<?xml version="1.0" standalone="no"?>',
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">',
    '<svg xmlns="http://www.w3.org/2000/svg">',
    '  <defs>',
    `    <font id="${family}" horiz-adv-x="${upem}">`,
    `      <font-face font-family="${family}" units-per-em="${upem}" ascent="${ascender}" descent="${descender}" />`,
  ];

  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (!g) continue;
    const adv = Number.isFinite(g.advanceWidth) ? Math.round(g.advanceWidth) : upem;
    const d = g.path ? g.path.toPathData(2) : '';

    if (i === 0) {
      lines.push(
        d
          ? `      <missing-glyph horiz-adv-x="${adv}" d="${escapeXmlAttr(d)}" />`
          : `      <missing-glyph horiz-adv-x="${adv}" />`
      );
      continue;
    }

    const unicodes: number[] =
      Array.isArray(g.unicodes) && g.unicodes.length > 0
        ? g.unicodes
        : typeof g.unicode === 'number'
          ? [g.unicode]
          : [];

    if (unicodes.length === 0) continue;

    const glyphName = escapeXmlAttr(g.name || `glyph_${i}`);
    for (const cp of unicodes) {
      if (!Number.isInteger(cp) || cp < 0) continue;
      // XML 1.0 disallows most C0 control characters except tab, LF, CR
      if (cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) continue;
      const attrs = [
        `glyph-name="${glyphName}"`,
        `unicode="${encodeUnicodeAttr(cp)}"`,
        `horiz-adv-x="${adv}"`,
      ];
      if (d) {
        attrs.push(`d="${escapeXmlAttr(d)}"`);
      }
      lines.push(`      <glyph ${attrs.join(' ')} />`);
    }
  }

  lines.push('    </font>', '  </defs>', '</svg>', '');
  return lines.join('\n');
}

/**
 * Create a standard PKZIP archive from in-memory file entries.
 */
export function createZipBuffer(entries: { name: string; data: Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
    const useStore = compressed.length >= entry.data.length;
    const payload = useStore ? entry.data : compressed;
    const method = useStore ? 0 : 8;
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32BE(0x504b0304, 0); // PK\x03\x04
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, payload);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32BE(0x504b0102, 0); // PK\x01\x02
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  const centralDirSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32BE(0x504b0506, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

/**
 * Build export format metadata with fast size estimates based on the source font file.
 */
export function buildExportOptions(
  outlinesFormat: 'truetype' | 'cff',
  sourceBytes: number,
  sourceExt: string,
  activeGlyphCount: number,
  totalGlyphCount: number
): ExportFormatOption[] {
  const ratio =
    totalGlyphCount > 0 ? Math.max(0.15, Math.min(1.0, activeGlyphCount / totalGlyphCount)) : 1;

  // opentype.js re-serializes SFNT tables; if source was compressed (.woff), SFNT is ~1.8x larger.
  const isSourceWoff = sourceExt.toLowerCase() === '.woff';
  const estimatedSfnt = Math.round((isSourceWoff ? sourceBytes * 1.85 : sourceBytes * 1.15) * (0.25 + 0.75 * ratio));
  const estimatedWoff = Math.round(estimatedSfnt * 0.52);
  const estimatedSvg = Math.max(2048, Math.round(estimatedSfnt * 2.1));

  const nativeSfnt: ExportFormatOption =
    outlinesFormat === 'cff'
      ? {
          id: 'otf',
          label: 'OTF',
          extension: '.otf',
          title: 'OpenType CFF (.otf)',
          description: '保留原始三次贝塞尔（CFF）轮廓，适合桌面安装、印刷排版与专业设计软件（Illustrator / Figma）。',
          useCase: '桌面 / 印刷 / 设计软件',
          estimatedBytes: estimatedSfnt,
          isNative: true,
          recommended: true,
        }
      : {
          id: 'ttf',
          label: 'TTF',
          extension: '.ttf',
          title: 'TrueType (.ttf)',
          description: '保留原始二次贝塞尔（TrueType）轮廓，系统兼容性最广，适合 Windows / macOS / 移动端安装使用。',
          useCase: '桌面 / 移动端 / 通用',
          estimatedBytes: estimatedSfnt,
          isNative: true,
          recommended: true,
        };

  const woffOption: ExportFormatOption = {
    id: 'woff',
    label: 'WOFF',
    extension: '.woff',
    title: 'Web Open Font Format (.woff)',
    description: '对字体表进行 zlib 无损压缩，体积通常比原字体减小约 40%~55%，兼顾现代与旧版浏览器兼容。',
    useCase: 'Web 网页 / CSS @font-face',
    estimatedBytes: estimatedWoff,
    isNative: false,
    recommended: true,
  };

  const svgOption: ExportFormatOption = {
    id: 'svg',
    label: 'SVG',
    extension: '.svg',
    title: 'SVG Font (.svg)',
    description: '纯 XML 文本矢量字形描述，便于直接查看路径数据或导入部分矢量/CNC 工具链，文件体积相对较大。',
    useCase: '矢量调试 / 特定工具链',
    estimatedBytes: estimatedSvg,
    isNative: false,
    recommended: false,
  };

  return [nativeSfnt, woffOption, svgOption];
}
