declare module 'opentype.js' {
  interface Font {
    names: Record<string, Record<string, string>>;
    unitsPerEm: number;
    ascender: number;
    descender: number;
    numGlyphs?: number;
    outlinesFormat?: 'truetype' | 'cff';
    glyphs: GlyphCollection;
    toArrayBuffer(): ArrayBuffer;
  }
  interface Glyph {
    index: number;
    name: string;
    unicode: number;
    advanceWidth: number;
    leftSideBearing: number;
    getPath(x: number, y: number, fontSize: number): Path;
    path: Path;
  }
  interface Path {
    unitsPerEm?: number;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    quadTo(x1: number, y1: number, x: number, y: number): void;
    curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    close(): void;
    toPathData(precision?: number): string;
  }
  interface GlyphCollection {
    get(index: number): Glyph;
    push?(index: number, loader: () => Glyph): void;
    readonly length: number;
  }
  export const Font: new (...args: any[]) => Font;
  export const Glyph: new (...args: any[]) => Glyph;
  export const Path: new (...args: any[]) => Path;
  export function parse(buffer: ArrayBuffer): Font;
}
