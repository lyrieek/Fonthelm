declare module 'opentype.js' {
  interface Font {
    names: Record<string, Record<string, string>>;
    unitsPerEm: number;
    ascender: number;
    descender: number;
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
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    quadTo(x1: number, y1: number, x: number, y: number): void;
    curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    close(): void;
    toPathData(precision?: number): string;
  }
  interface GlyphCollection {
    get(index: number): Glyph;
    readonly length: number;
  }
  const opentype: {
    Font: new (...args: any[]) => Font;
    Path: new (...args: any[]) => Path;
    parse(buffer: ArrayBuffer): Font;
  };
  export default opentype;
}
