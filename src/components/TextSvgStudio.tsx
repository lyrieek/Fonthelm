import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Chip,
  Input,
  Label,
  Popover,
  Slider,
  Spinner,
  TextArea,
} from '@heroui/react';
import {
  BookOpenText,
  Check,
  ChevronDown,
  Copy,
  Download,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  createHarfBuzzFont,
  renderTextToSvg,
  type HarfBuzzFontHandle,
} from '../lib/harfbuzz';
import type { FontInfo, FontRangesResponse, GlyphItem } from '../types/font';

interface TextSvgStudioProps {
  fontInfo: FontInfo;
  fonts: FontInfo[];
  ranges: FontRangesResponse | null;
  hbFont: HarfBuzzFontHandle | null;
  overrides: Map<number, GlyphItem>;
}

interface TextPreset {
  id: string;
  label: string;
  text: string;
  note?: string;
}

interface TextPresetGroup {
  title: string;
  items: TextPreset[];
}

const DEFAULT_ZH_TEXT = '永字八法\n侧勒努趯策掠啄磔';
const DEFAULT_EN_TEXT = 'Fonthelm Typography\nAaBbCc 012345';

const TEXT_PRESET_GROUPS: TextPresetGroup[] = [
  {
    title: '中文预设',
    items: [
      { id: 'zh-yong', label: '永字八法', text: DEFAULT_ZH_TEXT, note: '笔画结构' },
      { id: 'zh-wusheng', label: '宫商角徵羽', text: '宫商角徵羽', note: '五音' },
      { id: 'zh-qianzi', label: '天地玄黄', text: '天地玄黄，宇宙洪荒\n日月盈昃，辰宿列张', note: '千字文' },
      { id: 'zh-mix', label: '汉英混排', text: '字形排印 Typography\n汉英混排 012345', note: '中西对齐' },
      { id: 'zh-nature', label: '常见偏旁', text: '国语书画山水风月\n春花秋实云卷云舒', note: '匀称度' },
    ],
  },
  {
    title: '西文预设',
    items: [
      { id: 'en-default', label: '默认英文', text: DEFAULT_EN_TEXT, note: '基础' },
      { id: 'en-pangram', label: '全字母句', text: 'The quick brown fox\njumps over the lazy dog', note: 'Pangram' },
      { id: 'en-alpha', label: '字母与数字', text: 'ABCDEFGHIJKLM\nabcdefghijklm\n0123456789', note: '完整字形' },
      { id: 'en-confusable', label: '易混字符', text: 'Il1| O0Q rn m\n{}[]() <>/\\', note: '辨识度' },
    ],
  },
];

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const DEFAULT_PADDING = 120;
const DEFAULT_LINE_HEIGHT_MULTIPLIER = 1.25;
const COMPARE_COLOR = '#2563eb';

function isCjkMajorityFont(ranges: FontRangesResponse | null): boolean {
  const cjkBlock = ranges?.blocks.find((b) => b.name === 'CJK Unified Ideographs');
  return Boolean(cjkBlock && cjkBlock.glyphCount * 2 > cjkBlock.totalInBlock);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function extractSvgInner(svgString: string): string {
  return svgString.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
}

function TextPresetPopover({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (text: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-[11px] text-slate-600 hover:text-slate-900 gap-1"
          aria-label="选择预设文本"
        >
          <BookOpenText className="w-3.5 h-3.5" />
          预设文本
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </Button>
      </Popover.Trigger>
      <Popover.Content placement="bottom end">
        <Popover.Dialog className="w-80 max-h-80 overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-xl p-3 flex flex-col gap-3">
          {TEXT_PRESET_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <div className="text-[11px] font-semibold text-slate-500 px-1.5">
                {group.title}
              </div>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const isActive = value === item.text;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.text);
                        setIsOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 font-medium'
                          : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {item.note && (
                            <span className="text-[10px] font-normal text-slate-400">
                              {item.note}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-normal text-slate-400 truncate mt-0.5">
                          {item.text.replace(/\n/g, ' / ')}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-3.5 h-3.5 shrink-0 text-blue-600 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

function CompareFontPopover({
  candidates,
  selectedFontId,
  loading,
  onSelect,
}: {
  candidates: FontInfo[];
  selectedFontId: string | null;
  loading: boolean;
  onSelect: (fontId: string | null) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');

  const selectedFont = useMemo(
    () => candidates.find((f) => f.id === selectedFontId) ?? null,
    [candidates, selectedFontId]
  );

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (f) =>
        (f.family_name || '').toLowerCase().includes(q) ||
        (f.subfamily_name || '').toLowerCase().includes(q) ||
        (f.filename || '').toLowerCase().includes(q)
    );
  }, [candidates, filterText]);

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setFilterText('');
      }}
    >
      <Popover.Trigger>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={`h-7 px-2.5 text-xs gap-1.5 max-w-52 ${
            selectedFont
              ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100/70'
              : ''
          }`}
          aria-label="对比其他字体"
        >
          {loading ? (
            <Spinner size="sm" className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Layers className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {selectedFont ? `对比: ${selectedFont.family_name}` : '对比字体'}
          </span>
          <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
        </Button>
      </Popover.Trigger>
      <Popover.Content placement="bottom start">
        <Popover.Dialog className="w-80 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-800">
              选择对比字体 ({candidates.length})
            </span>
            {selectedFontId && (
              <button
                type="button"
                onClick={() => {
                  onSelect(null);
                  setIsOpen(false);
                }}
                className="text-[11px] text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                清除对比
              </button>
            )}
          </div>

          {candidates.length > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="搜索字体名称或文件名..."
                aria-label="搜索对比字体"
                className="text-xs pl-8 w-full"
              />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto flex flex-col gap-1 pr-0.5">
            {candidates.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                暂无其他已加载字体，请先在顶部上传或加载更多字体。
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                没有匹配的字体
              </div>
            ) : (
              filtered.map((font) => {
                const isSelected = font.id === selectedFontId;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      onSelect(isSelected ? null : font.id);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-blue-700 font-medium'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        {font.family_name}{' '}
                        <span className="text-slate-400 font-normal">
                          ({font.subfamily_name})
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                        {font.filename} · UPM {font.units_per_em}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600" />}
                  </button>
                );
              })
            )}
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

export function TextSvgStudio({
  fontInfo,
  fonts,
  ranges,
  hbFont,
  overrides,
}: TextSvgStudioProps) {
  const [text, setText] = useState(() =>
    isCjkMajorityFont(ranges) ? DEFAULT_ZH_TEXT : DEFAULT_EN_TEXT
  );
  const [fillColor, setFillColor] = useState('#0f172a');
  const [copied, setCopied] = useState(false);
  const [showBaseline, setShowBaseline] = useState(false);

  const [compareFontId, setCompareFontId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<'overlay' | 'stacked'>('overlay');
  const [compareHbFont, setCompareHbFont] = useState<HarfBuzzFontHandle | null>(null);
  const [compareOverrides, setCompareOverrides] = useState<Map<number, GlyphItem>>(
    () => new Map()
  );
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const defaultAppliedForFontRef = useRef<string | null>(ranges ? fontInfo.id : null);
  const userEditedTextRef = useRef(false);
  const prevFontIdRef = useRef(fontInfo.id);

  // Switch default text when changing font based on whether CJK block coverage > 50%
  useEffect(() => {
    if (prevFontIdRef.current !== fontInfo.id) {
      prevFontIdRef.current = fontInfo.id;
      userEditedTextRef.current = false;
      defaultAppliedForFontRef.current = null;
    }

    if (ranges && defaultAppliedForFontRef.current !== fontInfo.id) {
      defaultAppliedForFontRef.current = fontInfo.id;
      if (!userEditedTextRef.current) {
        setText(isCjkMajorityFont(ranges) ? DEFAULT_ZH_TEXT : DEFAULT_EN_TEXT);
      }
    }
  }, [fontInfo.id, ranges]);

  const compareCandidates = useMemo(
    () => fonts.filter((f) => f.id !== fontInfo.id),
    [fonts, fontInfo.id]
  );

  const compareFontInfo = useMemo(
    () => (compareFontId ? compareCandidates.find((f) => f.id === compareFontId) ?? null : null),
    [compareCandidates, compareFontId]
  );

  // Clear compare font if it was removed or matches the newly selected main font
  useEffect(() => {
    if (compareFontId && !compareCandidates.some((f) => f.id === compareFontId)) {
      setCompareFontId(null);
    }
  }, [compareFontId, compareCandidates]);

  // Load comparison font binary and overrides lazily when selected
  useEffect(() => {
    if (!compareFontId || !compareFontInfo) {
      setCompareHbFont((prev) => {
        prev?.destroy();
        return null;
      });
      setCompareOverrides(new Map());
      setCompareError(null);
      setCompareLoading(false);
      return;
    }

    const controller = new AbortController();
    setCompareLoading(true);
    setCompareError(null);

    Promise.all([
      fetch(`/api/fonts/${compareFontId}/binary`, { signal: controller.signal }).then((res) => {
        if (!res.ok) throw new Error('无法加载对比字体文件');
        return res.arrayBuffer();
      }),
      fetch(`/api/fonts/${compareFontId}/overrides`, { signal: controller.signal }).then(
        async (res) => {
          if (!res.ok) return [] as GlyphItem[];
          return (await res.json()) as GlyphItem[];
        }
      ),
    ])
      .then(([buf, overrideItems]) => {
        if (controller.signal.aborted) return;
        const handle = createHarfBuzzFont(buf);
        const map = new Map<number, GlyphItem>();
        for (const item of overrideItems) {
          map.set(item.glyph_index, item);
        }
        setCompareHbFont((prev) => {
          prev?.destroy();
          return handle;
        });
        setCompareOverrides(map);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCompareError(err instanceof Error ? err.message : '对比字体加载失败');
        setCompareHbFont((prev) => {
          prev?.destroy();
          return null;
        });
        setCompareOverrides(new Map());
      })
      .finally(() => {
        if (!controller.signal.aborted) setCompareLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [compareFontId, compareFontInfo]);

  const previewPanelRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(760);
  const [zoom, setZoom] = useState(1);
  const [hasUserZoomed, setHasUserZoomed] = useState(false);

  const result = useMemo(() => {
    if (!hbFont) return null;
    return renderTextToSvg({
      text,
      fontInfo,
      hbFont,
      overrides,
      fillColor,
      padding: DEFAULT_PADDING,
      lineHeightMultiplier: DEFAULT_LINE_HEIGHT_MULTIPLIER,
    });
  }, [text, fontInfo, hbFont, overrides, fillColor]);

  const upemA = fontInfo.units_per_em || hbFont?.upem || 1000;
  const upemB = compareFontInfo?.units_per_em || compareHbFont?.upem || 1000;
  const compareScale = compareFontInfo && compareHbFont ? upemA / upemB : 1;
  const lineHeightA = Math.round(upemA * DEFAULT_LINE_HEIGHT_MULTIPLIER);

  const compareOverlayResult = useMemo(() => {
    if (!compareFontInfo || !compareHbFont || compareMode !== 'overlay') return null;
    return renderTextToSvg({
      text,
      fontInfo: compareFontInfo,
      hbFont: compareHbFont,
      overrides: compareOverrides,
      fillColor: COMPARE_COLOR,
      padding: 0,
      lineHeight: lineHeightA / compareScale,
    });
  }, [
    text,
    compareFontInfo,
    compareHbFont,
    compareOverrides,
    compareMode,
    lineHeightA,
    compareScale,
  ]);

  const compareStackedResult = useMemo(() => {
    if (!compareFontInfo || !compareHbFont || compareMode !== 'stacked') return null;
    return renderTextToSvg({
      text,
      fontInfo: compareFontInfo,
      hbFont: compareHbFont,
      overrides: compareOverrides,
      fillColor: COMPARE_COLOR,
      padding: DEFAULT_PADDING,
      lineHeightMultiplier: DEFAULT_LINE_HEIGHT_MULTIPLIER,
    });
  }, [text, compareFontInfo, compareHbFont, compareOverrides, compareMode]);

  // Combined SVG viewport for overlay mode so wider/taller comparison glyphs are never clipped
  const overlayLayout = useMemo(() => {
    if (!result) return null;
    if (!compareOverlayResult || compareMode !== 'overlay') {
      return {
        viewBox: result.viewBox,
        minX: 0,
        minY: 0,
        width: result.width,
        height: result.height,
        compareOriginX: 0,
        compareOriginY: 0,
      };
    }

    const compareOriginX = DEFAULT_PADDING;
    const compareOriginY =
      (result.baselines[0] ?? 0) - (compareOverlayResult.baselines[0] ?? 0) * compareScale;

    const minX = Math.min(0, compareOriginX);
    const maxX = Math.max(
      result.width,
      compareOriginX + compareOverlayResult.width * compareScale + DEFAULT_PADDING
    );
    const minY = Math.min(0, compareOriginY);
    const maxY = Math.max(
      result.height,
      compareOriginY + compareOverlayResult.height * compareScale
    );
    const width = maxX - minX;
    const height = maxY - minY;

    return {
      viewBox: `${round2(minX)} ${round2(minY)} ${round2(width)} ${round2(height)}`,
      minX,
      minY,
      width,
      height,
      compareOriginX,
      compareOriginY,
    };
  }, [result, compareOverlayResult, compareMode, compareScale]);

  const fitWidthUnits = useMemo(() => {
    if (!overlayLayout) return 0;
    if (compareMode === 'stacked' && compareStackedResult) {
      return Math.max(overlayLayout.width, compareStackedResult.width * compareScale);
    }
    return overlayLayout.width;
  }, [overlayLayout, compareMode, compareStackedResult, compareScale]);

  // Measure preview panel outer (border-box) width so inner scrollbar toggling
  // cannot feed back into ResizeObserver and cause an oscillation loop.
  useEffect(() => {
    const el = previewPanelRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.offsetWidth;
      if (w > 0) {
        setContainerWidth((prev) => (prev === w ? prev : w));
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el, { box: 'border-box' });
    return () => ro.disconnect();
  }, []);

  // Base scale: 100% fits the full SVG width inside the preview panel
  const baseFitScale = useMemo(() => {
    if (!fitWidthUnits || fitWidthUnits <= 0) return 0.1;
    // Subtract p-6 (48px) and border (2px)
    const usableWidth = Math.max(240, containerWidth - 50);
    return usableWidth / fitWidthUnits;
  }, [fitWidthUnits, containerWidth]);

  // Smart default zoom: ensure glyphs are legible while at least >50% of content fits in view
  const smartDefaultZoom = useMemo(() => {
    if (!result) return 1;
    const emPxAt100 = baseFitScale * upemA;
    if (emPxAt100 >= 44) return 1;
    // Clamp to 1.9x so >= 52% of content width remains visible without horizontal scrolling
    const target = 44 / Math.max(emPxAt100, 1);
    return Math.min(1.9, Math.max(1, Math.round(target * 20) / 20));
  }, [result, baseFitScale, upemA]);

  useEffect(() => {
    if (!hasUserZoomed) {
      setZoom(smartDefaultZoom);
    }
  }, [smartDefaultZoom, hasUserZoomed]);

  // Support Ctrl + Mouse Wheel inside preview panel without zooming the browser page
  useEffect(() => {
    const el = previewPanelRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        setHasUserZoomed(true);
        setZoom((prev) =>
          Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(prev * factor * 100) / 100))
        );
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleResetZoom = useCallback(() => {
    setHasUserZoomed(false);
    setZoom(smartDefaultZoom);
  }, [smartDefaultZoom]);

  const handleTextChange = (nextText: string) => {
    userEditedTextRef.current = true;
    setText(nextText);
  };

  const handleDownloadSvg = () => {
    if (!result) return;
    const blob = new Blob([result.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = (fontInfo.family_name || 'fonthelm')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .toLowerCase();
    a.download = `${baseName}-text.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopySvg = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.svgString);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const displayWidth = overlayLayout
    ? Math.max(120, Math.round(overlayLayout.width * baseFitScale * zoom))
    : 0;
  const displayHeight = overlayLayout
    ? Math.max(60, Math.round(overlayLayout.height * baseFitScale * zoom))
    : 0;

  const compareStackedWidth = compareStackedResult
    ? Math.max(120, Math.round(compareStackedResult.width * compareScale * baseFitScale * zoom))
    : 0;
  const compareStackedHeight = compareStackedResult
    ? Math.max(60, Math.round(compareStackedResult.height * compareScale * baseFitScale * zoom))
    : 0;

  const isComparing = Boolean(compareFontInfo && compareHbFont);

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-5 bg-white border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sparkles className="w-4 h-4 text-blue-600" />
            HarfBuzz 文本塑形与 SVG 渲染
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onPress={handleCopySvg} isDisabled={!result}>
              <Copy className="w-3.5 h-3.5 mr-1.5" />
              {copied ? '已复制 SVG' : '复制 SVG 代码'}
            </Button>
            <Button variant="primary" size="sm" onPress={handleDownloadSvg} isDisabled={!result}>
              <Download className="w-3.5 h-3.5 mr-1.5" />
              下载 .svg 文件
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <Label className="text-xs font-medium text-slate-700">
                输入渲染文本（支持多行）
              </Label>
              <TextPresetPopover value={text} onSelect={handleTextChange} />
            </div>
            <TextArea
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              rows={3}
              placeholder="输入需要渲染为 SVG 的文本..."
              className="w-full text-sm"
            />
          </div>
          <div>
            <Label className="text-xs font-medium text-slate-700 mb-1 block">填充颜色 (Fill)</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={fillColor}
                onChange={(e) => setFillColor(e.target.value)}
                className="w-10 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
              />
              <Input
                value={fillColor}
                onChange={(e) => setFillColor(e.target.value)}
                className="font-mono text-xs flex-1"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-2">
              自动应用你在 DuckDB 中修改或删除的单字结果。
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-5 bg-white border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              SVG 渲染预览
            </span>
            {result && (
              <span className="text-xs font-mono text-slate-400">
                viewBox: {result.viewBox}
              </span>
            )}
            <Checkbox
              isSelected={showBaseline}
              onChange={setShowBaseline}
              isDisabled={!result}
              aria-label="显示基线"
            >
              <Checkbox.Content className="text-xs text-slate-600 select-none">
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                基线
              </Checkbox.Content>
            </Checkbox>

            <div className="flex items-center gap-1.5">
              <CompareFontPopover
                candidates={compareCandidates}
                selectedFontId={compareFontId}
                loading={compareLoading}
                onSelect={setCompareFontId}
              />
              {compareFontId && (
                <>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setCompareMode('overlay')}
                      className={`px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                        compareMode === 'overlay'
                          ? 'bg-white text-slate-900 font-medium shadow-2xs'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      叠加
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareMode('stacked')}
                      className={`px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                        compareMode === 'stacked'
                          ? 'bg-white text-slate-900 font-medium shadow-2xs'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      对照
                    </button>
                  </div>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 text-slate-400 hover:text-slate-700"
                    aria-label="取消字体对比"
                    onPress={() => setCompareFontId(null)}
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Zoom Bar */}
          <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="缩小预览"
              onPress={() => {
                setHasUserZoomed(true);
                setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - 0.15) * 100) / 100));
              }}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>

            <div className="w-32 sm:w-40">
              <Slider
                aria-label="SVG 预览缩放"
                minValue={MIN_ZOOM * 100}
                maxValue={MAX_ZOOM * 100}
                step={5}
                value={Math.round(zoom * 100)}
                onChange={(val) => {
                  const num = Array.isArray(val) ? val[0] : val;
                  setHasUserZoomed(true);
                  setZoom(num / 100);
                }}
              >
                <Slider.Track>
                  <Slider.Fill />
                  <Slider.Thumb />
                </Slider.Track>
              </Slider>
            </div>

            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="放大预览"
              onPress={() => {
                setHasUserZoomed(true);
                setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + 0.15) * 100) / 100));
              }}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>

            <span className="text-xs font-mono font-medium text-slate-700 w-11 text-right">
              {Math.round(zoom * 100)}%
            </span>

            <Button
              size="sm"
              variant="ghost"
              onPress={handleResetZoom}
              aria-label="重置为默认自适应缩放"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              适应
            </Button>
          </div>
        </div>

        {compareError && (
          <div className="mb-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
            {compareError}
          </div>
        )}

        <div
          ref={previewPanelRef}
          className="rounded-xl border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px] bg-slate-50 p-6 min-h-64 overflow-x-auto overflow-y-hidden flex items-center justify-start"
        >
          {!hbFont ? (
            <span className="text-sm text-slate-500 mx-auto">正在加载 HarfBuzz WASM 引擎...</span>
          ) : result && overlayLayout ? (
            compareMode === 'stacked' && isComparing && compareStackedResult ? (
              <div className="flex flex-col gap-5 shrink-0 mx-auto items-center">
                <div className="flex flex-col gap-1.5 items-center">
                  <span className="text-[11px] font-medium text-slate-500">
                    当前: {fontInfo.family_name} ({fontInfo.subfamily_name})
                  </span>
                  <div
                    className="relative shrink-0"
                    style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox={result.viewBox}
                      width={displayWidth}
                      height={displayHeight}
                      className="block"
                      dangerouslySetInnerHTML={{
                        __html: extractSvgInner(result.svgString),
                      }}
                    />
                    {showBaseline && (
                      <svg
                        viewBox={result.viewBox}
                        className="absolute inset-0 w-full h-full pointer-events-none"
                        aria-hidden="true"
                      >
                        {result.baselines.map((baselineY, idx) => (
                          <line
                            key={`baseline-a-${idx}`}
                            x1={0}
                            y1={baselineY}
                            x2={result.width}
                            y2={baselineY}
                            className="stroke-baseline"
                            strokeWidth={1.5}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </svg>
                    )}
                  </div>
                </div>

                <div className="w-full border-t border-dashed border-slate-300" />

                <div className="flex flex-col gap-1.5 items-center">
                  <span className="text-[11px] font-medium text-blue-600">
                    对比: {compareFontInfo?.family_name} ({compareFontInfo?.subfamily_name})
                    {upemA !== upemB && (
                      <span className="font-mono text-blue-500/80 ml-1.5">
                        (UPM {upemB} → ×{round2(compareScale)})
                      </span>
                    )}
                  </span>
                  <div
                    className="relative shrink-0"
                    style={{
                      width: `${compareStackedWidth}px`,
                      height: `${compareStackedHeight}px`,
                    }}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox={compareStackedResult.viewBox}
                      width={compareStackedWidth}
                      height={compareStackedHeight}
                      className="block"
                      dangerouslySetInnerHTML={{
                        __html: extractSvgInner(compareStackedResult.svgString),
                      }}
                    />
                    {showBaseline && (
                      <svg
                        viewBox={compareStackedResult.viewBox}
                        className="absolute inset-0 w-full h-full pointer-events-none"
                        aria-hidden="true"
                      >
                        {compareStackedResult.baselines.map((baselineY, idx) => (
                          <line
                            key={`baseline-b-${idx}`}
                            x1={0}
                            y1={baselineY}
                            x2={compareStackedResult.width}
                            y2={baselineY}
                            className="stroke-baseline"
                            strokeWidth={1.5}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </svg>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="relative shrink-0 mx-auto"
                style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox={overlayLayout.viewBox}
                  width={displayWidth}
                  height={displayHeight}
                  className="block"
                >
                  {isComparing && compareOverlayResult && (
                    <g
                      transform={`translate(${round2(overlayLayout.compareOriginX)}, ${round2(overlayLayout.compareOriginY)}) scale(${compareScale})`}
                      opacity={0.42}
                      pointerEvents="none"
                      dangerouslySetInnerHTML={{
                        __html: extractSvgInner(compareOverlayResult.svgString).replace(
                          'id="fonthelm-text"',
                          'data-layer="compare"'
                        ),
                      }}
                    />
                  )}
                  <g
                    dangerouslySetInnerHTML={{
                      __html: extractSvgInner(result.svgString),
                    }}
                  />
                </svg>
                {showBaseline && (
                  <svg
                    viewBox={overlayLayout.viewBox}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    {result.baselines.map((baselineY, idx) => (
                      <line
                        key={`baseline-${idx}`}
                        x1={overlayLayout.minX}
                        y1={baselineY}
                        x2={overlayLayout.minX + overlayLayout.width}
                        y2={baselineY}
                        className="stroke-baseline"
                        strokeWidth={1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>
                )}
              </div>
            )
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 mt-2">
          <div className="flex flex-wrap items-center gap-3 text-slate-500">
            {isComparing && compareFontInfo && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-xs inline-block border border-slate-300"
                    style={{ backgroundColor: fillColor }}
                  />
                  {fontInfo.family_name}
                </span>
                <span className="inline-flex items-center gap-1.5 text-blue-600">
                  <span
                    className="w-2.5 h-2.5 rounded-xs inline-block"
                    style={{
                      backgroundColor: 'rgba(37, 99, 235, 0.42)',
                      border: '1px solid #2563eb',
                    }}
                  />
                  {compareFontInfo.family_name}
                  {upemA !== upemB && (
                    <span className="font-mono text-[10px] text-blue-500">
                      (UPM {upemB} → ×{round2(compareScale)})
                    </span>
                  )}
                </span>
              </>
            )}
            {showBaseline && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-baseline inline-block" />
                基线
              </span>
            )}
          </div>
          <span>
            提示：在预览区域内按住{' '}
            <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded">Ctrl</kbd> +
            鼠标滚轮可快速缩放
          </span>
        </div>
      </Card>

      {result && (
        <Card className="p-5 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">
            HarfBuzz Shaping 运行详情 ({result.shapedGlyphs.length} Glyphs)
            {isComparing && (
              <span className="normal-case font-normal text-slate-400 ml-2">
                （当前字体：{fontInfo.family_name}）
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
            {result.shapedGlyphs.map((g, idx) => (
              <div
                key={`${g.glyphId}-${g.cluster}-${idx}`}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono flex items-center gap-2"
              >
                <span className="font-semibold text-slate-800">GID:{g.glyphId}</span>
                <span className="text-slate-400">ax:{Math.round(g.xAdvance)}</span>
                {g.overridden && (
                  <Chip size="sm" variant="soft" color="warning">
                    已改
                  </Chip>
                )}
                {g.deleted && (
                  <Chip size="sm" variant="soft" color="danger">
                    已删
                  </Chip>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
