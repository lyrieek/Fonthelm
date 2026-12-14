import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Checkbox, Chip, Input, Label, Slider, TextArea } from '@heroui/react';
import { Copy, Download, RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { renderTextToSvg, type HarfBuzzFontHandle } from '../lib/harfbuzz';
import type { FontInfo, GlyphItem } from '../types/font';

interface TextSvgStudioProps {
  fontInfo: FontInfo;
  hbFont: HarfBuzzFontHandle | null;
  overrides: Map<number, GlyphItem>;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

export function TextSvgStudio({ fontInfo, hbFont, overrides }: TextSvgStudioProps) {
  const [text, setText] = useState('Fonthelm Typography\nAaBbCc 012345');
  const [fillColor, setFillColor] = useState('#0f172a');
  const [copied, setCopied] = useState(false);
  const [showBaseline, setShowBaseline] = useState(false);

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
    });
  }, [text, fontInfo, hbFont, overrides, fillColor]);

  // Measure preview panel width
  useEffect(() => {
    const el = previewPanelRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Base scale: 100% fits the full SVG width inside the preview panel
  const baseFitScale = useMemo(() => {
    if (!result || result.width <= 0) return 0.1;
    const usableWidth = Math.max(240, containerWidth - 48);
    return usableWidth / result.width;
  }, [result, containerWidth]);

  // Smart default zoom: ensure glyphs are legible while at least >50% of content fits in view
  const smartDefaultZoom = useMemo(() => {
    if (!result) return 1;
    const upem = fontInfo.units_per_em || 1000;
    const emPxAt100 = baseFitScale * upem;
    if (emPxAt100 >= 44) return 1;
    // Clamp to 1.9x so >= 52% of content width remains visible without horizontal scrolling
    const target = 44 / Math.max(emPxAt100, 1);
    return Math.min(1.9, Math.max(1, Math.round(target * 20) / 20));
  }, [result, baseFitScale, fontInfo.units_per_em]);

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

  const handleDownloadSvg = () => {
    if (!result) return;
    const blob = new Blob([result.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = (fontInfo.family_name || 'fonthelm').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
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

  const displayWidth = result ? Math.max(120, Math.round(result.width * baseFitScale * zoom)) : 0;
  const displayHeight = result ? Math.max(60, Math.round(result.height * baseFitScale * zoom)) : 0;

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
            <Label className="text-xs font-medium text-slate-700 mb-1 block">输入渲染文本（支持多行）</Label>
            <TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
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

        <div
          ref={previewPanelRef}
          className="rounded-xl border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px] bg-slate-50 p-6 min-h-64 max-h-[520px] overflow-auto flex items-center justify-start"
        >
          {!hbFont ? (
            <span className="text-sm text-slate-500 mx-auto">正在加载 HarfBuzz WASM 引擎...</span>
          ) : result ? (
            <div
              className="relative shrink-0 mx-auto"
              style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox={result.viewBox}
                width={displayWidth}
                height={displayHeight}
                className="block"
                dangerouslySetInnerHTML={{
                  __html: result.svgString
                    .replace(/^<svg[^>]*>/, '')
                    .replace(/<\/svg>\s*$/, ''),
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
                      key={`baseline-${idx}`}
                      x1={0}
                      y1={baselineY}
                      x2={result.width}
                      y2={baselineY}
                      stroke="#3b82f6"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </svg>
              )}
            </div>
          ) : null}
        </div>
        <div className="text-[11px] text-slate-400 mt-2 text-right">
          提示：在预览区域内按住 <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded">Ctrl</kbd> + 鼠标滚轮可快速缩放
        </div>
      </Card>

      {result && (
        <Card className="p-5 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">
            HarfBuzz Shaping 运行详情 ({result.shapedGlyphs.length} Glyphs)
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
