import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Chip, Input, Label, Modal, Slider, TextArea } from '@heroui/react';
import {
  AlignCenterHorizontal,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Italic,
  Maximize2,
  Minimize2,
  MousePointer2,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  flipPath,
  getPathBBox,
  parseSvgPath,
  scalePath,
  slantPath,
  translatePath,
  updateCommandPoint,
} from '../lib/svgPath';
import type { FontInfo, GlyphItem } from '../types/font';

interface GlyphEditorModalProps {
  glyph: GlyphItem | null;
  fontInfo: FontInfo;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    glyphIndex: number,
    payload: { svg_path: string; advance_width: number; left_side_bearing: number; name: string }
  ) => Promise<void>;
  onDelete: (glyphIndex: number) => Promise<void>;
}

interface DragState {
  cmdIndex: number;
  ptIndex: number;
}

export function GlyphEditorModal({
  glyph,
  fontInfo,
  isOpen,
  onClose,
  onSave,
  onDelete,
}: GlyphEditorModalProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);

  const [name, setName] = useState('');
  const [advanceWidth, setAdvanceWidth] = useState('0');
  const [lsb, setLsb] = useState('0');
  const [svgPath, setSvgPath] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [showPoints, setShowPoints] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  // 网格密度：每 Em（upem）的格数，默认 16 格/Em（旧版固定 4 格/Em）
  const [gridDensity, setGridDensity] = useState(16);
  const [outlineOnly, setOutlineOnly] = useState(false);
  const [nudgeStep, setNudgeStep] = useState<10 | 50>(10);
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [canvasPan, setCanvasPan] = useState({ x: 0, y: 0 });
  const [panState, setPanState] = useState<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragSnapshotRef = useRef<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (glyph) {
      const initialPath = glyph.svg_path || '';
      setName(glyph.name || '');
      setAdvanceWidth(String(glyph.advance_width ?? 0));
      setLsb(String(glyph.left_side_bearing ?? 0));
      setSvgPath(initialPath);
      setHistory([initialPath]);
      setHistoryIdx(0);
      setCanvasZoom(1);
      setCanvasPan({ x: 0, y: 0 });
      setNudgeStep(10);
    }
  }, [glyph]);

  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || !isOpen) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        setCanvasZoom((z) => Math.min(8, Math.max(0.25, Math.round(z * factor * 100) / 100)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen, glyph]);

  const commands = useMemo(() => parseSvgPath(svgPath), [svgPath]);
  const bbox = useMemo(() => getPathBBox(commands), [commands]);

  if (!glyph) return null;

  const upem = fontInfo.units_per_em || 1000;
  const ascender = fontInfo.ascender || Math.round(upem * 0.8);
  const descender = fontInfo.descender || Math.round(-upem * 0.2);
  const adv = Number(advanceWidth) || 0;
  const basePad = Math.round(upem * 0.25);
  const baseVbWidth = Math.max(adv, upem * 0.7) + basePad * 2;
  const baseVbHeight = ascender - descender + basePad * 2;

  const vbWidth = baseVbWidth / canvasZoom;
  const vbHeight = baseVbHeight / canvasZoom;
  const vbX = (baseVbWidth - vbWidth) / 2 + canvasPan.x;
  const vbY = (baseVbHeight - vbHeight) / 2 + canvasPan.y;
  const baselineY = basePad + ascender;

  const commitPathChange = (nextPath: string, pushHistory = true) => {
    setSvgPath(nextPath);
    if (pushHistory) {
      const sliced = history.slice(0, historyIdx + 1);
      if (sliced[sliced.length - 1] !== nextPath) {
        const nextHist = [...sliced, nextPath];
        setHistory(nextHist);
        setHistoryIdx(nextHist.length - 1);
      }
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = () => {
    if (!canUndo) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setSvgPath(history[nextIdx]);
  };

  const handleRedo = () => {
    if (!canRedo) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setSvgPath(history[nextIdx]);
  };

  const handleResetAll = () => {
    const orig = glyph.svg_path || '';
    setName(glyph.name || '');
    setAdvanceWidth(String(glyph.advance_width ?? 0));
    setLsb(String(glyph.left_side_bearing ?? 0));
    commitPathChange(orig);
  };

  const handleCenterInAdvance = () => {
    if (bbox.width <= 0) return;
    const targetCx = adv / 2;
    const dx = targetCx - bbox.cx;
    commitPathChange(translatePath(svgPath, dx, 0));
  };

  const handleAutoFitAdvance = () => {
    if (bbox.width <= 0) return;
    const margin = Math.max(40, Math.round(bbox.minX));
    const nextAdv = Math.max(100, Math.round(bbox.maxX + margin));
    setAdvanceWidth(String(nextAdv));
    setLsb(String(Math.round(bbox.minX)));
  };

  const clientToGlyphCoords = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return {
      x: svgPt.x - basePad,
      y: svgPt.y - baselineY,
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.altKey || e.button === 1) {
      e.preventDefault();
      svgRef.current?.setPointerCapture(e.pointerId);
      setPanState({
        startX: e.clientX,
        startY: e.clientY,
        origPanX: canvasPan.x,
        origPanY: canvasPan.y,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panState) {
      const svgEl = svgRef.current;
      const ctm = svgEl?.getScreenCTM();
      const scale = ctm ? ctm.a : 1;
      const dx = (e.clientX - panState.startX) / (scale || 1);
      const dy = (e.clientY - panState.startY) / (scale || 1);
      setCanvasPan({
        x: panState.origPanX - dx,
        y: panState.origPanY - dy,
      });
      return;
    }
    if (!dragState) return;
    const pt = clientToGlyphCoords(e.clientX, e.clientY);
    if (!pt) return;
    const next = updateCommandPoint(svgPath, dragState.cmdIndex, dragState.ptIndex, pt.x, pt.y);
    setSvgPath(next);
  };

  const handlePointerUp = () => {
    if (panState) {
      setPanState(null);
      return;
    }
    if (!dragState) return;
    setDragState(null);
    if (dragSnapshotRef.current !== null && dragSnapshotRef.current !== svgPath) {
      commitPathChange(svgPath, true);
    }
    dragSnapshotRef.current = null;
  };

  const origName = glyph.name || '';
  const origAdv = Number(glyph.advance_width ?? 0);
  const origLsb = Number(glyph.left_side_bearing ?? 0);
  const origPath = glyph.svg_path || '';

  const isDirty =
    (name.trim() || origName) !== origName ||
    (Number(advanceWidth) || 0) !== origAdv ||
    (Number(lsb) || 0) !== origLsb ||
    svgPath !== origPath;

  const handleSave = async () => {
    if (!isDirty) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSave(glyph.glyph_index, {
        name: name.trim() || glyph.name,
        advance_width: Number(advanceWidth) || 0,
        left_side_bearing: Number(lsb) || 0,
        svg_path: svgPath,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(glyph.glyph_index);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const pointRadius = Math.max(5, (upem * 0.011) / canvasZoom);
  const strokeUnit = Math.max(2, (upem * 0.004) / canvasZoom);

  // 网格线：覆盖整个画布，线条对齐字形原点（x = k * step，步长 = upem / 每 Em 格数）；
  // 每满 1 Em 的线为主线（颜色略深），其余为次线
  const gridStep = upem / gridDensity;
  const gridLineX: { x: number; major: boolean }[] = [];
  for (let k = Math.ceil(-basePad / gridStep); basePad + k * gridStep <= baseVbWidth; k++) {
    gridLineX.push({ x: basePad + k * gridStep, major: k % gridDensity === 0 });
  }
  const gridLineY: { y: number; major: boolean }[] = [];
  for (let k = Math.ceil(-baselineY / gridStep); baselineY + k * gridStep <= baseVbHeight; k++) {
    gridLineY.push({ y: baselineY + k * gridStep, major: k % gridDensity === 0 });
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop>
        <Modal.Container className="!max-w-none w-auto flex items-center justify-center p-4">
          <Modal.Dialog className="relative bg-white border border-slate-200 shadow-2xl rounded-2xl p-6 !max-w-none w-[94vw] md:w-[80vw] min-[2048px]:w-[65vw] h-[90vh] flex flex-col overflow-hidden">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 z-10"
            >
              <X className="w-4 h-4" />
            </Button>
            <Modal.Header className="flex items-center justify-between pr-10 pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center text-lg font-semibold shrink-0">
                  {glyph.char_text || '□'}
                </div>
                <div>
                  <Modal.Heading className="text-lg font-semibold text-slate-900">
                    编辑字形 · {glyph.name}
                  </Modal.Heading>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span>GID #{glyph.glyph_index}</span>
                    {glyph.unicode_hex && (
                      <Chip size="sm" variant="soft" color="accent">
                        {glyph.unicode_hex}
                      </Chip>
                    )}
                    {glyph.is_modified && (
                      <Chip size="sm" variant="soft" color="warning">
                        已修改
                      </Chip>
                    )}
                    <span className="font-mono text-slate-400">
                      BBox: {Math.round(bbox.width)}×{Math.round(bbox.height)}
                    </span>
                  </div>
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="py-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 flex flex-col gap-3 min-h-[360px] lg:h-full lg:min-h-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={showPoints ? 'primary' : 'secondary'}
                      onPress={() => setShowPoints((v) => !v)}
                    >
                      <MousePointer2 className="w-3.5 h-3.5 mr-1" />
                      锚点拖拽
                    </Button>
                    <Button
                      size="sm"
                      variant={outlineOnly ? 'primary' : 'secondary'}
                      onPress={() => setOutlineOnly((v) => !v)}
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" />
                      {outlineOnly ? '描边' : '填充'}
                    </Button>
                    <Button
                      size="sm"
                      variant={showGrid ? 'primary' : 'secondary'}
                      onPress={() => setShowGrid((v) => !v)}
                    >
                      <Grid className="w-3.5 h-3.5 mr-1" />
                      网格
                    </Button>
                    <div className="flex items-center gap-2 pl-1">
                      <span className="text-xs text-slate-600">密度</span>
                      <div className="w-24 xl:w-32">
                        <Slider
                          aria-label="网格密度（每 Em 格数）"
                          minValue={2}
                          maxValue={32}
                          step={1}
                          value={gridDensity}
                          isDisabled={!showGrid}
                          onChange={(val) => {
                            const num = Array.isArray(val) ? val[0] : val;
                            setGridDensity(num);
                          }}
                        >
                          <Slider.Track>
                            <Slider.Fill />
                            <Slider.Thumb />
                          </Slider.Track>
                        </Slider>
                      </div>
                      <span
                        className="text-[11px] font-mono text-slate-500"
                        title={`每格约 ${Math.round(gridStep)} 字体单位`}
                      >
                        {gridDensity}/em
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      onPress={() => setCanvasZoom((z) => Math.max(0.25, Math.round((z - 0.25) * 100) / 100))}
                      aria-label="缩小画布"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        setCanvasZoom(1);
                        setCanvasPan({ x: 0, y: 0 });
                      }}
                      className="text-xs font-mono text-slate-600 px-1.5 hover:text-slate-900 cursor-pointer"
                      title="点击重置缩放与视口位置"
                    >
                      {Math.round(canvasZoom * 100)}%
                    </button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      onPress={() => setCanvasZoom((z) => Math.min(8, Math.round((z + 0.25) * 100) / 100))}
                      aria-label="放大画布"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div
                  ref={canvasWrapperRef}
                  className="flex-1 min-h-0 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center select-none overflow-hidden"
                >
                  <svg
                    ref={svgRef}
                    viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
                    className={`w-full h-full touch-none ${panState ? 'cursor-grabbing' : ''}`}
                    onPointerDown={handleSvgPointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={handlePointerUp}
                  >
                    {showGrid && (
                      <g strokeWidth={1} vectorEffect="non-scaling-stroke">
                        {gridLineX.map(({ x, major }) => (
                          <line
                            key={`gx-${x}`}
                            x1={x}
                            y1={0}
                            x2={x}
                            y2={baseVbHeight}
                            stroke={major ? '#cbd5e1' : '#e2e8f0'}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                        {gridLineY.map(({ y, major }) => (
                          <line
                            key={`gy-${y}`}
                            x1={0}
                            y1={y}
                            x2={baseVbWidth}
                            y2={y}
                            stroke={major ? '#cbd5e1' : '#e2e8f0'}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </g>
                    )}

                    <line
                      x1={vbX}
                      y1={basePad}
                      x2={vbX + vbWidth}
                      y2={basePad}
                      stroke="#cbd5e1"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={vbX}
                      y1={baselineY - descender}
                      x2={vbX + vbWidth}
                      y2={baselineY - descender}
                      stroke="#cbd5e1"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={vbX}
                      y1={baselineY}
                      x2={vbX + vbWidth}
                      y2={baselineY}
                      stroke="#3b82f6"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={basePad}
                      y1={vbY}
                      x2={basePad}
                      y2={vbY + vbHeight}
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={basePad + adv}
                      y1={vbY}
                      x2={basePad + adv}
                      y2={vbY + vbHeight}
                      stroke="#10b981"
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />

                    <g transform={`translate(${basePad}, ${baselineY})`}>
                      {svgPath.trim() && (
                        <path
                          d={svgPath}
                          fill={outlineOnly ? 'rgba(15, 23, 42, 0.06)' : '#0f172a'}
                          stroke={outlineOnly ? '#0f172a' : 'none'}
                          strokeWidth={outlineOnly ? strokeUnit * 1.4 : 0}
                        />
                      )}

                      {showPoints &&
                        commands.map((cmd, ci) =>
                          cmd.points.map((pt, pi) => {
                            const isControl = pt.role === 'control';
                            return isControl ? (
                              <rect
                                key={`pt-${ci}-${pi}`}
                                x={pt.x - pointRadius * 0.75}
                                y={pt.y - pointRadius * 0.75}
                                width={pointRadius * 1.5}
                                height={pointRadius * 1.5}
                                fill="#f59e0b"
                                stroke="#ffffff"
                                strokeWidth={strokeUnit * 0.8}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => {
                                  if (e.altKey || e.button === 1) return;
                                  e.stopPropagation();
                                  (e.target as Element).setPointerCapture(e.pointerId);
                                  dragSnapshotRef.current = svgPath;
                                  setDragState({ cmdIndex: ci, ptIndex: pi });
                                }}
                              />
                            ) : (
                              <circle
                                key={`pt-${ci}-${pi}`}
                                cx={pt.x}
                                cy={pt.y}
                                r={pointRadius}
                                fill="#2563eb"
                                stroke="#ffffff"
                                strokeWidth={strokeUnit * 0.8}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => {
                                  if (e.altKey || e.button === 1) return;
                                  e.stopPropagation();
                                  (e.target as Element).setPointerCapture(e.pointerId);
                                  dragSnapshotRef.current = svgPath;
                                  setDragState({ cmdIndex: ci, ptIndex: pi });
                                }}
                              />
                            );
                          })
                        )}
                    </g>
                  </svg>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" /> 曲线锚点
                    <span className="w-2 h-2 bg-amber-500 inline-block ml-2" /> 控制柄
                  </span>
                  <span>Ctrl+滚轮缩放 · Alt+拖动平移视口 · 直接拖动节点</span>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4 lg:h-full lg:overflow-y-auto px-1.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">快捷几何变换</span>
                    <div className="flex items-center gap-1">
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        isDisabled={!canUndo}
                        onPress={handleUndo}
                        aria-label="撤销"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        isDisabled={!canRedo}
                        onPress={handleRedo}
                        aria-label="重做"
                      >
                        <Redo2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">微调:</span>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(translatePath(svgPath, -nudgeStep, 0))}
                      aria-label="左移"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(translatePath(svgPath, 0, -nudgeStep))}
                      aria-label="上移"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(translatePath(svgPath, 0, nudgeStep))}
                      aria-label="下移"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(translatePath(svgPath, nudgeStep, 0))}
                      aria-label="右移"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => setNudgeStep((s) => (s === 10 ? 50 : 10))}
                      className="ml-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-600 hover:border-slate-300 cursor-pointer"
                    >
                      步长 {nudgeStep}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(scalePath(svgPath, 0.9, 0.9))}
                    >
                      <Minimize2 className="w-3 h-3 mr-1" /> 0.9×
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(scalePath(svgPath, 1.1, 1.1))}
                    >
                      <Maximize2 className="w-3 h-3 mr-1" /> 1.1×
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(flipPath(svgPath, 'x'))}
                    >
                      <FlipHorizontal2 className="w-3 h-3 mr-1" /> 水平镜像
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(flipPath(svgPath, 'y'))}
                    >
                      <FlipVertical2 className="w-3 h-3 mr-1" /> 垂直镜像
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => commitPathChange(slantPath(svgPath, 10))}
                    >
                      <Italic className="w-3 h-3 mr-1" /> 倾斜 10°
                    </Button>
                    <Button size="sm" variant="secondary" onPress={handleCenterInAdvance}>
                      <AlignCenterHorizontal className="w-3 h-3 mr-1" /> 水平居中
                    </Button>
                    <Button size="sm" variant="secondary" onPress={handleAutoFitAdvance}>
                      适配宽度
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-700 mb-1 block">字形名称</Label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="glyph name"
                      className="w-full text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-slate-700 mb-1 block">Advance Width</Label>
                    <Input
                      type="number"
                      value={advanceWidth}
                      onChange={(e) => setAdvanceWidth(e.target.value)}
                      className="w-full text-sm font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-slate-700 mb-1 block">左边距 (LSB)</Label>
                    <Input
                      type="number"
                      value={lsb}
                      onChange={(e) => setLsb(e.target.value)}
                      className="w-full text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="flex-1 flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <Label className="text-xs font-medium text-slate-700">SVG 轮廓路径 (Path d)</Label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => commitPathChange('')}
                        className="text-xs text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        清空路径
                      </button>
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> 还原初始
                      </button>
                    </div>
                  </div>
                  <TextArea
                    value={svgPath}
                    onChange={(e) => commitPathChange(e.target.value)}
                    rows={7}
                    className="w-full font-mono text-xs leading-relaxed"
                    placeholder="M100 0 L400 -700 L700 0 Z"
                  />
                </div>
              </div>
            </Modal.Body>

            <Modal.Footer className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <Button
                variant="danger-soft"
                onPress={handleDelete}
                isDisabled={deleting || saving}
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                {deleting ? '删除中...' : '删除该字形'}
              </Button>

              <div className="flex items-center gap-2">
                <Button variant="ghost" onPress={onClose} isDisabled={saving || deleting}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  onPress={handleSave}
                  isDisabled={saving || deleting}
                >
                  {isDirty ? (
                    <Save className="w-4 h-4 mr-1.5" />
                  ) : (
                    <Eye className="w-4 h-4 mr-1.5" />
                  )}
                  {saving ? '保存中...' : isDirty ? '保存修改' : '确认字形'}
                </Button>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
