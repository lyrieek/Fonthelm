export interface FontInfo {
  id: string;
  filename: string;
  family_name: string;
  subfamily_name: string;
  units_per_em: number;
  ascender: number;
  descender: number;
  glyph_count: number;
  active_glyph_count: number;
  modified_count: number;
  deleted_count: number;
  created_at: string;
}

export type GlyphStatusFilter =
  | 'implemented'
  | 'missing'
  | 'all'
  | 'modified'
  | 'deleted'
  | 'empty'
  | 'unmapped';

export interface GlyphItem {
  font_id: string;
  glyph_index: number;
  unicode: number | null;
  unicode_hex: string | null;
  char_text: string | null;
  name: string;
  advance_width: number;
  left_side_bearing: number;
  svg_path: string;
  is_modified: boolean;
  is_deleted: boolean;
  is_missing?: boolean;
}

export interface UnicodeBlockStat {
  name: string;
  start: number;
  end: number;
  startHex: string;
  endHex: string;
  glyphCount: number;
  totalInBlock: number;
  coveragePercent: number;
}

export interface FontRangesResponse {
  summary: {
    total_glyphs: number;
    active_glyphs: number;
    mapped_glyphs: number;
    modified_glyphs: number;
    deleted_glyphs: number;
    min_unicode: number | null;
    max_unicode: number | null;
    min_unicode_hex: string | null;
    max_unicode_hex: string | null;
  };
  blocks: UnicodeBlockStat[];
}

export interface ShapedGlyphInfo {
  glyphId: number;
  cluster: number;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
  overridden: boolean;
  deleted: boolean;
}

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

export interface FontExportOptionsResponse {
  outlinesFormat: 'truetype' | 'cff';
  sourceBytes: number;
  options: ExportFormatOption[];
}

export interface ReferenceGlyphItem {
  font_id: string;
  family_name: string;
  subfamily_name: string;
  filename: string;
  units_per_em: number;
  ascender: number;
  descender: number;
  glyph_index: number;
  unicode: number;
  unicode_hex: string | null;
  char_text: string | null;
  name: string;
  advance_width: number;
  left_side_bearing: number;
  svg_path: string;
  same_family?: boolean;
}

export interface GlyphReferencesResponse {
  blockName: string | null;
  total: number;
  hasMore: boolean;
  items: ReferenceGlyphItem[];
}
