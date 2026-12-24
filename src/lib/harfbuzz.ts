import { Blob as HbBlob, Buffer as HbBuffer, Face, Font, shape } from 'harfbuzzjs';
import type { FontInfo, GlyphItem, ShapedGlyphInfo } from '../types/font';

export interface HarfBuzzFontHandle {
  blob: HbBlob;
  face: Face;
  font: Font;
  upem: number;
  destroy: () => void;
}

export function createHarfBuzzFont(fontBytes: ArrayBuffer): HarfBuzzFontHandle {
  const blob = new HbBlob(new Uint8Array(fontBytes));
  const face = new Face(blob, 0);
  const font = new Font(face);
  const upem = face.upem || 1000;
  font.setScale(upem, upem);

  return {
    blob,
    face,
    font,
    upem,
    destroy: () => {
      // harfbuzzjs 1.6+ uses FinalizationRegistry for automatic WASM memory cleanup
    },
  };
}

export interface RenderTextSvgOptions {
  text: string;
  fontInfo: FontInfo;
  hbFont: HarfBuzzFontHandle;
  overrides: Map<number, GlyphItem>;
  fillColor?: string;
  padding?: number;
  lineHeightMultiplier?: number;
  /** 覆盖行高（字体坐标单位）；传入时优先于 lineHeightMultiplier */
  lineHeight?: number;
}

export interface RenderTextSvgResult {
  svgString: string;
  viewBox: string;
  width: number;
  height: number;
  /** 每行基线的 Y 坐标（SVG viewBox 空间），顺序与输入文本行一致 */
  baselines: number[];
  shapedGlyphs: ShapedGlyphInfo[];
}

export function renderTextToSvg({
  text,
  fontInfo,
  hbFont,
  overrides,
  fillColor = '#0f172a',
  padding = 120,
  lineHeightMultiplier = 1.25,
  lineHeight: lineHeightOverride,
}: RenderTextSvgOptions): RenderTextSvgResult {
  const upem = fontInfo.units_per_em || hbFont.upem || 1000;
  const ascender = fontInfo.ascender || Math.round(upem * 0.8);
  const descender = fontInfo.descender || Math.round(-upem * 0.2);
  const lineHeight = lineHeightOverride ?? Math.round(upem * lineHeightMultiplier);

  const lines = (text || ' ').split(/\r?\n/);
  const pathElements: string[] = [];
  const allShaped: ShapedGlyphInfo[] = [];
  const baselines: number[] = [];

  let maxLineWidth = upem;

  lines.forEach((line, lineIdx) => {
    const buffer = new HbBuffer();
    buffer.addText(line);
    buffer.guessSegmentProperties();
    shape(hbFont.font, buffer);

    const shaped = buffer.getGlyphInfosAndPositions();

    let cursorX = padding;
    const baselineY = padding + ascender + lineIdx * lineHeight;
    baselines.push(round2(baselineY));

    for (const item of shaped) {
      const glyphId = item.codepoint;
      const ax = item.xAdvance ?? 0;
      const ay = item.yAdvance ?? 0;
      const dx = item.xOffset ?? 0;
      const dy = item.yOffset ?? 0;
      const override = overrides.get(glyphId);
      const isDeleted = Boolean(override?.is_deleted);
      const isModified = Boolean(override?.is_modified);

      const xAdvance = isDeleted ? 0 : isModified && override ? override.advance_width : ax;

      allShaped.push({
        glyphId,
        cluster: item.cluster,
        xAdvance,
        yAdvance: ay,
        xOffset: dx,
        yOffset: dy,
        overridden: isModified,
        deleted: isDeleted,
      });

      if (!isDeleted) {
        const x = cursorX + dx;
        const y = baselineY - dy;

        if (isModified && override) {
          if (override.svg_path && override.svg_path.trim()) {
            pathElements.push(
              `<path d="${escapeAttr(override.svg_path)}" transform="translate(${round2(x)}, ${round2(y)})" fill="${escapeAttr(fillColor)}" />`
            );
          }
        } else {
          const hbPath = hbFont.font.glyphToPath(glyphId);
          if (hbPath && hbPath.trim()) {
            pathElements.push(
              `<path d="${escapeAttr(hbPath)}" transform="translate(${round2(x)}, ${round2(y)}) scale(1, -1)" fill="${escapeAttr(fillColor)}" />`
            );
          }
        }
      }

      cursorX += xAdvance;
    }

    if (cursorX + padding > maxLineWidth) {
      maxLineWidth = cursorX + padding;
    }
  });

  const totalHeight =
    padding * 2 + ascender - descender + Math.max(0, lines.length - 1) * lineHeight;
  const totalWidth = Math.max(maxLineWidth, padding * 2 + 200);
  const viewBox = `0 0 ${round2(totalWidth)} ${round2(totalHeight)}`;

  const svgString = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${round2(totalWidth)}" height="${round2(totalHeight)}">`,
    `  <g id="fonthelm-text">`,
    ...pathElements.map((p) => `    ${p}`),
    `  </g>`,
    `</svg>`,
  ].join('\n');

  return {
    svgString,
    viewBox,
    width: totalWidth,
    height: totalHeight,
    baselines,
    shapedGlyphs: allShaped,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function escapeAttr(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
