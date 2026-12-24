import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Checkbox, Chip, Input, Popover, Spinner, Tabs } from '@heroui/react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  Filter,
  Grid3X3,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { ExportFontModal } from './components/ExportFontModal';
import { FontManagerModal } from './components/FontManagerModal';
import { FontSelectorPopover } from './components/FontSelectorPopover';
import { GlyphEditorModal } from './components/GlyphEditorModal';
import { RangeExplorer } from './components/RangeExplorer';
import { TextSvgStudio } from './components/TextSvgStudio';
import { createHarfBuzzFont, type HarfBuzzFontHandle } from './lib/harfbuzz';
import type {
  ExportFormatId,
  FontInfo,
  FontRangesResponse,
  GlyphItem,
  GlyphStatusFilter,
} from './types/font';

const PAGE_SIZE = 72;

const GLYPH_STATUS_GROUPS: {
  title: string;
  items: {
    id: GlyphStatusFilter;
    label: string;
    description: string;
  }[];
}[] = [
  {
    title: '覆盖范围',
    items: [
      { id: 'implemented', label: '仅已实现', description: '仅显示当前字体已包含的字形' },
      { id: 'missing', label: '仅未实现', description: '仅显示所选区间或全部区块缺失的码位' },
      { id: 'all', label: '所有区间', description: '按码位顺序合并显示已实现与未实现' },
    ],
  },
  {
    title: '状态细分',
    items: [
      { id: 'modified', label: '已修改', description: '查看本次编辑过或新建的字形' },
      { id: 'deleted', label: '已删除', description: '查看软删除的字形并支持一键恢复' },
      { id: 'empty', label: '空轮廓 / 空白', description: '有字形条目但 SVG 轮廓为空' },
      { id: 'unmapped', label: '未映射码位', description: '无 Unicode 码位的连字或变体字形' },
    ],
  },
];

const GLYPH_STATUS_ITEMS = GLYPH_STATUS_GROUPS.flatMap((g) => g.items);

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fonts, setFonts] = useState<FontInfo[]>([]);
  const [selectedFont, setSelectedFont] = useState<FontInfo | null>(null);
  const [hbFont, setHbFont] = useState<HarfBuzzFontHandle | null>(null);
  const [overrides, setOverrides] = useState<Map<number, GlyphItem>>(new Map());

  const [activeTab, setActiveTab] = useState<string>('glyphs');
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragLeaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Glyph grid state
  const [glyphs, setGlyphs] = useState<GlyphItem[]>([]);
  const [glyphTotal, setGlyphTotal] = useState(0);
  const [glyphLoading, setGlyphLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [rangeLabel, setRangeLabel] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<GlyphStatusFilter>('implemented');
  const [hideInvisible, setHideInvisible] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [page, setPage] = useState(0);

  // Ranges state
  const [ranges, setRanges] = useState<FontRangesResponse | null>(null);
  const [rangesFontId, setRangesFontId] = useState<string | null>(null);
  const [rangesLoading, setRangesLoading] = useState(false);

  // Editor modal state
  const [editingGlyph, setEditingGlyph] = useState<GlyphItem | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [fontManagerOpen, setFontManagerOpen] = useState(false);

  // Block filter popover state
  const [blockPopoverOpen, setBlockPopoverOpen] = useState(false);
  const [blockFilterText, setBlockFilterText] = useState('');

  const fetchFonts = useCallback(async (selectId?: string) => {
    const res = await fetch('/api/fonts');
    if (!res.ok) return;
    const list: FontInfo[] = await res.json();
    setFonts(list);
    if (selectId) {
      const found = list.find((f) => f.id === selectId);
      if (found) setSelectedFont(found);
    } else if (list.length > 0) {
      setSelectedFont((prev) => (prev ? list.find((f) => f.id === prev.id) || list[0] : list[0]));
    } else {
      setSelectedFont(null);
      setGlyphs([]);
      setGlyphTotal(0);
      setRanges(null);
      setRangesFontId(null);
      setOverrides(new Map());
    }
  }, []);

  useEffect(() => {
    fetchFonts();
  }, [fetchFonts]);

  useEffect(() => {
    return () => {
      if (dragLeaveTimer.current) clearTimeout(dragLeaveTimer.current);
    };
  }, []);

  // Load HarfBuzz font binary when selectedFont.id changes
  useEffect(() => {
    if (!selectedFont) {
      setHbFont((prev) => {
        prev?.destroy();
        return null;
      });
      return;
    }

    let cancelled = false;
    const fontId = selectedFont.id;

    fetch(`/api/fonts/${fontId}/binary`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load font binary');
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled) return;
        const handle = createHarfBuzzFont(buf);
        setHbFont((prev) => {
          prev?.destroy();
          return handle;
        });
      })
      .catch((err) => {
        if (!cancelled) setErrorMsg(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFont?.id]);

  const fetchOverrides = useCallback(async (fontId: string) => {
    const res = await fetch(`/api/fonts/${fontId}/overrides`);
    if (!res.ok) return;
    const items: GlyphItem[] = await res.json();
    const map = new Map<number, GlyphItem>();
    for (const item of items) {
      map.set(item.glyph_index, item);
    }
    setOverrides(map);
  }, []);

  const fetchRanges = useCallback(async (fontId: string) => {
    setRangesLoading(true);
    try {
      const res = await fetch(`/api/fonts/${fontId}/ranges`);
      if (res.ok) {
        setRanges(await res.json());
        setRangesFontId(fontId);
      }
    } finally {
      setRangesLoading(false);
    }
  }, []);

  const fetchGlyphs = useCallback(
    async (
      fontId: string,
      opts?: {
        pageOverride?: number;
        start?: string;
        end?: string;
        search?: string;
        status?: GlyphStatusFilter;
        hideInvisible?: boolean;
      }
    ) => {
      setGlyphLoading(true);
      try {
        const currentPage = opts?.pageOverride ?? page;
        const effectiveStatus = opts?.status ?? statusFilter;
        const effectiveHideInvisible = opts?.hideInvisible ?? hideInvisible;
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(currentPage * PAGE_SIZE),
          status: effectiveStatus,
        });
        if (effectiveHideInvisible) params.set('hideInvisible', 'true');
        const q = opts?.search !== undefined ? opts.search : searchQuery;
        const s = opts?.start !== undefined ? opts.start : rangeStart;
        const e = opts?.end !== undefined ? opts.end : rangeEnd;
        if (q.trim()) params.set('search', q.trim());
        if (s.trim()) params.set('start', s.trim());
        if (e.trim()) params.set('end', e.trim());

        const res = await fetch(`/api/fonts/${fontId}/glyphs?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setGlyphs(data.items);
          setGlyphTotal(data.total);
        }
      } finally {
        setGlyphLoading(false);
      }
    },
    [page, searchQuery, rangeStart, rangeEnd, statusFilter, hideInvisible]
  );

  useEffect(() => {
    if (!selectedFont) return;
    fetchOverrides(selectedFont.id);
    fetchRanges(selectedFont.id);
  }, [selectedFont?.id, fetchOverrides, fetchRanges]);

  useEffect(() => {
    if (!selectedFont) return;
    fetchGlyphs(selectedFont.id);
  }, [selectedFont?.id, page, rangeStart, rangeEnd, statusFilter, hideInvisible, fetchGlyphs]);

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setErrorMsg(null);
    try {
      if (!/\.(ttf|otf|woff|svg|svgz)$/i.test(file.name)) {
        throw new Error(`不支持的字体文件「${file.name}」，仅支持 .ttf、.otf、.woff、.svg、.svgz 格式`);
      }
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/fonts/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || `上传失败 (${res.status})`);
      }
      setPage(0);
      setRangeStart('');
      setRangeEnd('');
      setRangeLabel(null);
      setSearchQuery('');
      await fetchFonts(data.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  };

  const isFileDrag = (e: React.DragEvent) => {
    try {
      return e.dataTransfer.types.includes('Files');
    } catch {
      return false;
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (dragLeaveTimer.current) {
      clearTimeout(dragLeaveTimer.current);
      dragLeaveTimer.current = null;
    }
    if (isFileDrag(e)) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isFileDrag(e)) return;
    if (dragLeaveTimer.current) clearTimeout(dragLeaveTimer.current);
    dragLeaveTimer.current = setTimeout(() => {
      setIsDragOver(false);
      dragLeaveTimer.current = null;
    }, 120);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (dragLeaveTimer.current) {
      clearTimeout(dragLeaveTimer.current);
      dragLeaveTimer.current = null;
    }
    setIsDragOver(false);
    if (!isFileDrag(e)) return;
    const droppedFiles = Array.from(e.dataTransfer.files);
    if (droppedFiles.length === 0) return;
    const supportedFile = droppedFiles.find((f) => /\.(ttf|otf|woff|svg|svgz)$/i.test(f.name));
    handleUploadFile(supportedFile ?? droppedFiles[0]);
  };

  const handleLoadSample = async () => {
    setUploading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/fonts/sample', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load sample font');
      }
      setPage(0);
      setRangeStart('');
      setRangeEnd('');
      setRangeLabel(null);
      setSearchQuery('');
      await fetchFonts(data.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  };

  const handleExportFont = async (formats: ExportFormatId[], compressSvgz = false) => {
    if (!selectedFont || formats.length === 0) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/fonts/${selectedFont.id}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formats, compressSvgz }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '导出失败');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const baseName = (selectedFont.family_name || selectedFont.filename)
        .replace(/[^a-z0-9_-]+/gi, '_')
        .toLowerCase();
      const disposition = res.headers.get('Content-Disposition') || '';
      const filenameMatch = disposition.match(/filename="([^"]+)"/i);
      const singleExt = formats[0] === 'svg' && compressSvgz ? 'svgz' : formats[0];
      a.download =
        filenameMatch?.[1] ||
        (formats.length > 1 ? `${baseName}_fonts.zip` : `${baseName}.${singleExt}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const handleSaveGlyph = async (
    glyphIndex: number,
    payload: { svg_path: string; advance_width: number; left_side_bearing: number; name: string }
  ) => {
    if (!selectedFont) return;
    const res = await fetch(`/api/fonts/${selectedFont.id}/glyphs/${glyphIndex}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json();
      setErrorMsg(data.error || '保存字形失败');
      return;
    }
    await Promise.all([
      fetchGlyphs(selectedFont.id),
      fetchOverrides(selectedFont.id),
      fetchRanges(selectedFont.id),
      fetchFonts(selectedFont.id),
    ]);
  };

  const handleCreateGlyph = async (payload: {
    unicode: number;
    svg_path: string;
    advance_width: number;
    left_side_bearing: number;
    name: string;
  }) => {
    if (!selectedFont) return;
    const res = await fetch(`/api/fonts/${selectedFont.id}/glyphs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json();
      setErrorMsg(data.error || '新建字形失败');
      return;
    }
    await Promise.all([
      fetchGlyphs(selectedFont.id),
      fetchOverrides(selectedFont.id),
      fetchRanges(selectedFont.id),
      fetchFonts(selectedFont.id),
    ]);
  };

  const handleRestoreGlyph = async (glyphIndex: number) => {
    if (!selectedFont) return;
    const res = await fetch(`/api/fonts/${selectedFont.id}/glyphs/${glyphIndex}/restore`, {
      method: 'POST',
    });
    if (!res.ok) {
      const data = await res.json();
      setErrorMsg(data.error || '恢复字形失败');
      return;
    }
    await Promise.all([
      fetchGlyphs(selectedFont.id),
      fetchOverrides(selectedFont.id),
      fetchRanges(selectedFont.id),
      fetchFonts(selectedFont.id),
    ]);
  };

  const handleDeleteGlyph = async (glyphIndex: number) => {
    if (!selectedFont) return;
    const res = await fetch(`/api/fonts/${selectedFont.id}/glyphs/${glyphIndex}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const data = await res.json();
      setErrorMsg(data.error || '删除字形失败');
      return;
    }
    await Promise.all([
      fetchGlyphs(selectedFont.id),
      fetchOverrides(selectedFont.id),
      fetchRanges(selectedFont.id),
      fetchFonts(selectedFont.id),
    ]);
  };

  const handleDeleteFont = async (fontId: string) => {
    const res = await fetch(`/api/fonts/${fontId}`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || '删除字体失败');
    }
    if (selectedFont?.id === fontId) {
      setPage(0);
      setRangeStart('');
      setRangeEnd('');
      setRangeLabel(null);
      setSearchQuery('');
      setEditingGlyph(null);
    }
    await fetchFonts();
    return data;
  };

  const handleSelectRange = (start: string, end: string, label?: string) => {
    setRangeStart(start);
    setRangeEnd(end);
    setRangeLabel(label || `${start} - ${end}`);
    setPage(0);
    setActiveTab('glyphs');
  };

  const clearRangeFilter = () => {
    setRangeStart('');
    setRangeEnd('');
    setRangeLabel(null);
    setPage(0);
  };

  const totalPages = Math.max(1, Math.ceil(glyphTotal / PAGE_SIZE));

  return (
    <div
      className="h-screen overflow-hidden flex flex-col bg-slate-50 text-slate-900"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Top Navbar */}
      <header
        className={`
          shrink-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200 relative transition-all duration-200
          ${isDragOver ? 'h-48' : 'h-16'}
        `}
      >
        {isDragOver ? (
          <div className="flex flex-col items-center justify-center h-full gap-2">
            <Upload className="w-8 h-8 text-blue-600" />
            <div className="text-sm font-medium text-blue-900">拖放字体文件到这里上传</div>
            <div className="text-xs text-blue-700">支持 .ttf · .otf · .woff · .svg · .svgz</div>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.svg"
                alt="Fonthelm"
                className="w-9 h-9 rounded-xl shadow-sm shrink-0"
              />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-none">
                  Fonthelm
                </h1>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  HarfBuzz + DuckDB 字体预览与编辑工作台
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {fonts.length > 0 && (
                <FontSelectorPopover
                  fonts={fonts}
                  selectedFont={selectedFont}
                  onSelectFont={(font) => {
                    setSelectedFont(font);
                    setPage(0);
                  }}
                  onOpenManager={() => setFontManagerOpen(true)}
                />
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.svg,.svgz"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadFile(file);
                  e.target.value = '';
                }}
              />

              <Button
                variant="secondary"
                size="sm"
                onPress={handleLoadSample}
                isDisabled={uploading}
              >
                <Sparkles className="w-4 h-4 mr-1.5" />
                加载示例字体
              </Button>

              <Button
                variant="primary"
                size="sm"
                onPress={() => fileInputRef.current?.click()}
                isDisabled={uploading}
              >
                <Upload className="w-4 h-4 mr-1.5" />
                {uploading ? '解析中...' : '上传字体'}
              </Button>

                  {selectedFont && (
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => setExportModalOpen(true)}
                  isDisabled={exporting}
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  {exporting ? '导出中...' : '导出字体'}
                </Button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4 overflow-hidden">
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center justify-between">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 hover:bg-rose-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!selectedFont ? (
          <Card className="p-12 bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center text-center my-8">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mb-4">
              <Type className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-semibold text-slate-900">欢迎使用 Fonthelm</h2>
            <p className="text-sm text-slate-500 max-w-md mt-2">
              上传 `.ttf` / `.otf` / `.woff` / `.svg` / `.svgz` 字体文件，或点击加载系统示例字体，即可进行字形预览、单字编辑与删除、Unicode 范围查询以及 HarfBuzz 文本 SVG 渲染导出。
            </p>
            <div className="flex items-center gap-3 mt-6">
              <Button variant="primary" onPress={() => fileInputRef.current?.click()} isDisabled={uploading}>
                <Upload className="w-4 h-4 mr-1.5" />
                选择字体文件
              </Button>
              <Button variant="secondary" onPress={handleLoadSample} isDisabled={uploading}>
                <Sparkles className="w-4 h-4 mr-1.5" />
                加载示例字体
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Font Metadata Strip */}
            <Card className="shrink-0 p-4 bg-white border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-slate-900">{selectedFont.family_name}</span>
                    <Chip size="sm" variant="soft">
                      {selectedFont.subfamily_name}
                    </Chip>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">{selectedFont.filename}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <div>
                  UPM: <span className="font-mono font-semibold text-slate-900">{selectedFont.units_per_em}</span>
                </div>
                <div>
                  Asc/Desc:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {selectedFont.ascender} / {selectedFont.descender}
                  </span>
                </div>
                <div>
                  有效字形:{' '}
                  <span className="font-mono font-semibold text-slate-900">{selectedFont.active_glyph_count}</span>
                </div>
                {selectedFont.modified_count > 0 && (
                  <Chip size="sm" variant="soft" color="warning">
                    已修改 {selectedFont.modified_count}
                  </Chip>
                )}
                {selectedFont.deleted_count > 0 && (
                  <Chip size="sm" variant="soft" color="danger">
                    已删除 {selectedFont.deleted_count}
                  </Chip>
                )}
              </div>
            </Card>

            {/* Main Tabs */}
            <Tabs
              selectedKey={activeTab}
              onSelectionChange={(key) => setActiveTab(String(key))}
              className="w-full flex-1 min-h-0 flex flex-col"
            >
              <Tabs.ListContainer className="shrink-0">
                <Tabs.List aria-label="Fonthelm 工作区" className="bg-white border border-slate-200 p-1 rounded-xl">
                  <Tabs.Tab id="glyphs" className="px-4 py-2 text-sm font-medium rounded-lg">
                    <span className="inline-flex items-center gap-1.5">
                      <Grid3X3 className="w-4 h-4" />
                      字形预览与编辑
                    </span>
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="ranges" className="px-4 py-2 text-sm font-medium rounded-lg">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4" />
                      字体范围查询
                    </span>
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="svg" className="px-4 py-2 text-sm font-medium rounded-lg">
                    <span className="inline-flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" />
                      文本 SVG 渲染与导出
                    </span>
                    <Tabs.Indicator />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>

              <Tabs.Panel id="glyphs" className="pt-3 flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 flex flex-col gap-3">
                  {/* Search & Filter Bar */}
                  <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setPage(0);
                        fetchGlyphs(selectedFont.id, { pageOverride: 0 });
                      }}
                      className="flex flex-wrap items-center gap-2 flex-1 min-w-64 max-w-3xl"
                    >
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="搜索字符、名称、码位或区间 (如 U+4E00-U+4EFF)..."
                        className="flex-1 min-w-52"
                      />
                      <Button type="submit" variant="secondary" size="sm">
                        <Search className="w-4 h-4 mr-1" />
                        搜索
                      </Button>

                      <Popover isOpen={statusPopoverOpen} onOpenChange={setStatusPopoverOpen}>
                        <Popover.Trigger>
                          <Button
                            type="button"
                            variant={
                              statusFilter === 'implemented' && !hideInvisible
                                ? 'secondary'
                                : 'primary'
                            }
                            size="sm"
                            aria-label="筛选字形实现状态"
                          >
                            <Filter className="w-3.5 h-3.5 mr-1.5" />
                            {GLYPH_STATUS_ITEMS.find((opt) => opt.id === statusFilter)?.label}
                            <ChevronDown className="w-3.5 h-3.5 ml-1" />
                          </Button>
                        </Popover.Trigger>
                        <Popover.Content placement="bottom start">
                          <Popover.Dialog className="w-80 max-h-96 overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-xl p-2.5 flex flex-col gap-2.5">
                            {GLYPH_STATUS_GROUPS.map((group) => (
                              <div key={group.title} className="flex flex-col gap-0.5">
                                <div className="text-[11px] font-semibold text-slate-500 px-2 py-0.5">
                                  {group.title}
                                </div>
                                {group.items.map((opt) => {
                                  const isSelected = statusFilter === opt.id;
                                  const badgeCount =
                                    opt.id === 'modified'
                                      ? ranges?.summary.modified_glyphs
                                      : opt.id === 'deleted'
                                        ? ranges?.summary.deleted_glyphs
                                        : undefined;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        setStatusFilter(opt.id);
                                        setPage(0);
                                        setStatusPopoverOpen(false);
                                      }}
                                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-blue-50 text-blue-700 font-medium'
                                          : 'hover:bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                          <span>{opt.label}</span>
                                          {badgeCount !== undefined && badgeCount > 0 && (
                                            <span
                                              className={`text-[10px] font-mono px-1.5 py-px rounded ${
                                                opt.id === 'deleted'
                                                  ? 'bg-rose-50 text-rose-600'
                                                  : 'bg-amber-50 text-amber-700'
                                              }`}
                                            >
                                              {badgeCount}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                                          {opt.description}
                                        </div>
                                      </div>
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 shrink-0 text-blue-600 mt-0.5" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            ))}

                            <div className="border-t border-slate-100 pt-2 px-1.5">
                              <Checkbox
                                isSelected={hideInvisible}
                                onChange={(checked) => {
                                  setHideInvisible(checked);
                                  setPage(0);
                                }}
                                aria-label="隐藏控制字符、私有区与不可见字符"
                              >
                                <Checkbox.Content className="text-xs text-slate-600 select-none">
                                  <Checkbox.Control>
                                    <Checkbox.Indicator />
                                  </Checkbox.Control>
                                  <span className="flex flex-col">
                                    <span>隐藏控制 / 私有区 / 不可见字符</span>
                                    <span className="text-[10px] text-slate-400">
                                      作用于「仅未实现 / 所有区间」
                                    </span>
                                  </span>
                                </Checkbox.Content>
                              </Checkbox>
                            </div>
                          </Popover.Dialog>
                        </Popover.Content>
                      </Popover>

                      <Popover isOpen={blockPopoverOpen} onOpenChange={setBlockPopoverOpen}>
                        <Popover.Trigger>
                          <Button
                            type="button"
                            variant={rangeLabel ? 'primary' : 'secondary'}
                            size="sm"
                          >
                            <Layers className="w-4 h-4 mr-1.5" />
                            {rangeLabel ? rangeLabel : 'Unicode 区块'}
                            <ChevronDown className="w-3.5 h-3.5 ml-1" />
                          </Button>
                        </Popover.Trigger>
                        <Popover.Content placement="bottom start">
                          <Popover.Dialog className="w-80 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 flex flex-col gap-2.5">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-xs font-semibold text-slate-800">
                                Unicode 区块筛选
                              </span>
                              {rangeLabel && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    clearRangeFilter();
                                    setBlockPopoverOpen(false);
                                  }}
                                  className="text-xs text-blue-600 hover:underline cursor-pointer"
                                >
                                  清除筛选
                                </button>
                              )}
                            </div>

                            <Input
                              value={blockFilterText}
                              onChange={(e) => setBlockFilterText(e.target.value)}
                              placeholder="筛选区块名称或码位..."
                              className="text-xs"
                            />

                            <div className="max-h-64 overflow-y-auto flex flex-col gap-1 pr-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  clearRangeFilter();
                                  setBlockPopoverOpen(false);
                                }}
                                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                  !rangeLabel
                                    ? 'bg-blue-50 text-blue-700 font-medium'
                                    : 'hover:bg-slate-100 text-slate-700'
                                }`}
                              >
                                <span>全部字形</span>
                                {!rangeLabel && <Check className="w-3.5 h-3.5" />}
                              </button>

                              {(ranges?.blocks || [])
                                .filter((b) => {
                                  if (!blockFilterText.trim()) return true;
                                  const q = blockFilterText.trim().toLowerCase();
                                  return (
                                    b.name.toLowerCase().includes(q) ||
                                    b.startHex.toLowerCase().includes(q) ||
                                    b.endHex.toLowerCase().includes(q)
                                  );
                                })
                                .map((block) => {
                                  const isSelected = rangeLabel === block.name;
                                  const missingCount = Math.max(
                                    0,
                                    block.totalInBlock - block.glyphCount
                                  );
                                  return (
                                    <button
                                      key={block.name}
                                      type="button"
                                      onClick={() => {
                                        handleSelectRange(block.startHex, block.endHex, block.name);
                                        setBlockPopoverOpen(false);
                                      }}
                                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-blue-50 text-blue-700 font-medium'
                                          : 'hover:bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="truncate">{block.name}</div>
                                        <div className="text-[10px] font-mono text-slate-400">
                                          {block.startHex} – {block.endHex}
                                          {missingCount > 0 && (
                                            <span className="ml-1.5 text-amber-600/80 font-sans">
                                              缺 {missingCount}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="shrink-0 text-right font-mono">
                                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 block">
                                          {block.glyphCount}/{block.totalInBlock}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                          {block.coveragePercent}%
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                            </div>
                          </Popover.Dialog>
                        </Popover.Content>
                      </Popover>
                    </form>

                    <div className="flex items-center gap-2">
                      {rangeLabel && (
                        <Chip size="sm" variant="soft" color="accent">
                          范围: {rangeLabel}
                          <button
                            type="button"
                            onClick={clearRangeFilter}
                            className="ml-1.5 hover:text-slate-900 cursor-pointer"
                            aria-label="清除范围"
                          >
                            ×
                          </button>
                        </Chip>
                      )}
                      <span className="text-xs text-slate-500">
                        共 {glyphTotal}{' '}
                        {statusFilter === 'missing'
                          ? '个未实现'
                          : statusFilter === 'all'
                            ? '个码位'
                            : statusFilter === 'modified'
                              ? '个已修改'
                              : statusFilter === 'deleted'
                                ? '个已删除'
                                : statusFilter === 'empty'
                                  ? '个空轮廓'
                                  : statusFilter === 'unmapped'
                                    ? '个未映射'
                                    : '个字形'}{' '}
                        · 第 {page + 1} / {totalPages} 页
                      </span>
                    </div>
                  </div>

                  {/* Glyph Grid (scrollable middle area) */}
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                    {glyphLoading ? (
                      <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
                        <Spinner size="sm" /> 正在从 DuckDB 加载字形...
                      </div>
                    ) : glyphs.length === 0 ? (
                      <Card className="p-12 text-center text-sm text-slate-500 bg-white border border-slate-200">
                        {statusFilter === 'missing' && !searchQuery.trim()
                          ? '当前范围内没有未实现的码位。'
                          : '没有找到匹配的字形。'}
                      </Card>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-9 gap-2.5 pb-2">
                      {glyphs.map((glyph) => {
                        if (glyph.is_missing) {
                          const cp = glyph.unicode ?? 0;
                          const isPrintable =
                            cp >= 0x20 && !(cp >= 0x7f && cp <= 0x9f) && Boolean(glyph.char_text?.trim());
                          return (
                            <div
                              key={`missing-${cp}`}
                              onClick={() =>
                                setEditingGlyph({
                                  ...glyph,
                                  advance_width: selectedFont.units_per_em || 1000,
                                })
                              }
                              title={`${glyph.unicode_hex} 未实现 · 点击新建该字形`}
                              className="group relative rounded-xl bg-slate-50/70 border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 p-2.5 flex flex-col items-center cursor-pointer transition-all select-none"
                            >
                              <span className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 rounded-md bg-blue-50 text-blue-600 transition-opacity">
                                <Plus className="w-3 h-3" />
                              </span>
                              <div className="w-full aspect-square flex items-center justify-center">
                                <span
                                  className={
                                    isPrintable
                                      ? 'text-2xl text-slate-400/75 group-hover:text-blue-500/80 leading-none transition-colors'
                                      : 'text-lg text-slate-300 leading-none'
                                  }
                                >
                                  {isPrintable ? glyph.char_text : '·'}
                                </span>
                              </div>
                              <div className="w-full text-center mt-1">
                                <div className="text-[10px] font-medium text-slate-400 group-hover:text-blue-600 truncate">
                                  未实现
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {glyph.unicode_hex}
                                </div>
                              </div>
                            </div>
                          );
                        }

                        const upem = selectedFont.units_per_em || 1000;
                        const ascender = selectedFont.ascender || Math.round(upem * 0.8);
                        const descender = selectedFont.descender || Math.round(-upem * 0.2);
                        const pad = Math.round(upem * 0.15);
                        const vbW = Math.max(glyph.advance_width || 0, upem * 0.6) + pad * 2;
                        const vbH = ascender - descender + pad * 2;
                        const baseY = pad + ascender;

                        return (
                          <div
                            key={glyph.glyph_index}
                            onClick={() => setEditingGlyph(glyph)}
                            className={`group relative rounded-xl border p-2.5 flex flex-col items-center cursor-pointer transition-all ${
                              glyph.is_deleted
                                ? 'bg-rose-50/40 border-rose-200 hover:border-rose-400'
                                : 'bg-white border-slate-200 hover:border-blue-500 hover:shadow-sm'
                            }`}
                          >
                            {glyph.is_deleted ? (
                              <span
                                title="已删除"
                                className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full bg-rose-500"
                              />
                            ) : (
                              glyph.is_modified && (
                                <span
                                  title="已修改"
                                  className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full bg-amber-500"
                                />
                              )
                            )}
                            {glyph.is_deleted ? (
                              <button
                                type="button"
                                title="恢复字形"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRestoreGlyph(glyph.glyph_index);
                                }}
                                className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-opacity cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                title="删除字形"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteGlyph(glyph.glyph_index);
                                }}
                                className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-opacity cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}

                            <div className="w-full aspect-square flex items-center justify-center">
                              <svg viewBox={`0 0 ${vbW} ${vbH}`} className="w-12 h-12">
                                {glyph.svg_path ? (
                                  <path
                                    d={glyph.svg_path}
                                    transform={`translate(${pad}, ${baseY})`}
                                    fill="#0f172a"
                                  />
                                ) : (
                                  <text
                                    x={vbW / 2}
                                    y={baseY}
                                    textAnchor="middle"
                                    fontSize={upem * 0.35}
                                    fill="#cbd5e1"
                                  >
                                    ∅
                                  </text>
                                )}
                              </svg>
                            </div>

                            <div className="w-full text-center mt-1">
                              <div className="text-xs font-medium text-slate-800 truncate">
                                {glyph.char_text && glyph.char_text.trim()
                                  ? glyph.char_text
                                  : glyph.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {glyph.unicode_hex || `#${glyph.glyph_index}`}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    )}
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="shrink-0 flex items-center justify-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={page === 0}
                        onPress={() => setPage((p) => Math.max(0, p - 1))}
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" />
                        上一页
                      </Button>
                      <span className="text-xs text-slate-600 px-3 font-mono">
                        {page + 1} / {totalPages}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={page + 1 >= totalPages}
                        onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      >
                        下一页
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  )}
                </div>
              </Tabs.Panel>

              <Tabs.Panel id="ranges" className="pt-3 flex-1 min-h-0 overflow-y-auto pr-1">
                <RangeExplorer
                  ranges={ranges}
                  loading={rangesLoading}
                  onSelectRange={handleSelectRange}
                />
              </Tabs.Panel>

              <Tabs.Panel id="svg" className="pt-3 flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] pr-1">
                <TextSvgStudio
                  fontInfo={selectedFont}
                  fonts={fonts}
                  ranges={rangesFontId === selectedFont.id ? ranges : null}
                  hbFont={hbFont}
                  overrides={overrides}
                />
              </Tabs.Panel>
            </Tabs>
          </>
        )}
      </main>

      {selectedFont && (
        <>
          <GlyphEditorModal
            glyph={editingGlyph}
            fontInfo={selectedFont}
            hasOtherFonts={fonts.length > 1}
            isOpen={Boolean(editingGlyph)}
            onClose={() => setEditingGlyph(null)}
            onSave={handleSaveGlyph}
            onCreate={handleCreateGlyph}
            onRestore={handleRestoreGlyph}
            onDelete={handleDeleteGlyph}
          />
          <ExportFontModal
            fontInfo={selectedFont}
            isOpen={exportModalOpen}
            exporting={exporting}
            onClose={() => setExportModalOpen(false)}
            onExport={handleExportFont}
          />
        </>
      )}

      <FontManagerModal
        fonts={fonts}
        selectedFont={selectedFont}
        isOpen={fontManagerOpen}
        onClose={() => setFontManagerOpen(false)}
        onDeleteFont={handleDeleteFont}
      />
    </div>
  );
}
