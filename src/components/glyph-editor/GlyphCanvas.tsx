import { useRef, useState } from 'react';
import type React from 'react';
import { updateCommandPoint } from '../../lib/svgPath';
import type { PathCommand } from '../../lib/svgPath';

interface DragState {
  cmdIndex: number;
  ptIndex: number;
}

interface GlyphCanvasProps {
  wrapperRef: React.RefObject<HTMLDivElement | null>;
  svgPath: string;
  commands: PathCommand[];
  upem: number;
  ascender: number;
  descender: number;
  advanceWidth: number;
  zoom: number;
  pan: { x: number; y: number };
  isPanning: boolean;
  onStartPan: (e: React.PointerEvent<SVGSVGElement>) => void;
  onUpdatePan: (e: React.PointerEvent<SVGSVGElement>, svgEl: SVGSVGElement | null) => boolean;
  onEndPan: () => boolean;
  showPoints: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  gridDensity: number;
  outlineOnly: boolean;
  referenceOverlay?: {
    svgPath: string;
    scale: number;
    label: string;
    advanceWidth?: number;
  } | null;
  onPreviewPath: (nextPath: string) => void;
  onCommitPath: (nextPath: string) => void;
}

export function GlyphCanvas({
  wrapperRef,
  svgPath,
  commands,
  upem,
  ascender,
  descender,
  advanceWidth,
  zoom,
  pan,
  isPanning,
  onStartPan,
  onUpdatePan,
  onEndPan,
  showPoints,
  showGrid,
  snapToGrid,
  gridDensity,
  outlineOnly,
  referenceOverlay,
  onPreviewPath,
  onCommitPath,
}: GlyphCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragSnapshotRef = useRef<string | null>(null);

  const basePad = Math.round(upem * 0.25);
  const baseVbWidth = Math.max(advanceWidth, upem * 0.7) + basePad * 2;
  const baseVbHeight = ascender - descender + basePad * 2;

  const vbWidth = baseVbWidth / zoom;
  const vbHeight = baseVbHeight / zoom;
  const vbX = (baseVbWidth - vbWidth) / 2 + pan.x;
  const vbY = (baseVbHeight - vbHeight) / 2 + pan.y;
  const baselineY = basePad + ascender;

  const pointRadius = Math.max(5, (upem * 0.011) / zoom);
  const strokeUnit = Math.max(2, (upem * 0.004) / zoom);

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
      onStartPan(e);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (onUpdatePan(e, svgRef.current)) return;
    if (!dragState) return;
    const pt = clientToGlyphCoords(e.clientX, e.clientY);
    if (!pt) return;
    const targetX = showGrid && snapToGrid ? Math.round(pt.x / gridStep) * gridStep : pt.x;
    const targetY = showGrid && snapToGrid ? Math.round(pt.y / gridStep) * gridStep : pt.y;
    const next = updateCommandPoint(svgPath, dragState.cmdIndex, dragState.ptIndex, targetX, targetY);
    onPreviewPath(next);
  };

  const handlePointerUp = () => {
    if (onEndPan()) return;
    if (!dragState) return;
    setDragState(null);
    if (dragSnapshotRef.current !== null && dragSnapshotRef.current !== svgPath) {
      onCommitPath(svgPath);
    }
    dragSnapshotRef.current = null;
  };

  const beginPointDrag = (
    e: React.PointerEvent<Element>,
    cmdIndex: number,
    ptIndex: number
  ) => {
    if (e.altKey || e.button === 1) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    dragSnapshotRef.current = svgPath;
    setDragState({ cmdIndex, ptIndex });
  };

  return (
    <>
      <div
        ref={wrapperRef}
        className="flex-1 min-h-0 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center select-none overflow-hidden"
      >
        <svg
          ref={svgRef}
          viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
          className={`w-full h-full touch-none ${isPanning ? 'cursor-grabbing' : ''}`}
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
            className="stroke-baseline"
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
            x1={basePad + advanceWidth}
            y1={vbY}
            x2={basePad + advanceWidth}
            y2={vbY + vbHeight}
            stroke="#10b981"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          {referenceOverlay && referenceOverlay.advanceWidth !== undefined && (
            <line
              x1={basePad + referenceOverlay.advanceWidth * referenceOverlay.scale}
              y1={vbY}
              x2={basePad + referenceOverlay.advanceWidth * referenceOverlay.scale}
              y2={vbY + vbHeight}
              stroke="rgba(37, 99, 235, 0.55)"
              strokeDasharray="3 3"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          )}

          <g transform={`translate(${basePad}, ${baselineY})`}>
            {referenceOverlay && referenceOverlay.svgPath.trim() && (
              <g
                transform={
                  referenceOverlay.scale !== 1
                    ? `scale(${referenceOverlay.scale})`
                    : undefined
                }
                pointerEvents="none"
              >
                <path
                  d={referenceOverlay.svgPath}
                  fill="rgba(59, 130, 246, 0.14)"
                  stroke="rgba(37, 99, 235, 0.45)"
                  strokeWidth={strokeUnit / (referenceOverlay.scale || 1)}
                  strokeDasharray={`${strokeUnit * 3 / (referenceOverlay.scale || 1)} ${strokeUnit * 2 / (referenceOverlay.scale || 1)}`}
                />
              </g>
            )}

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
                cmd.points.map((pt, pi) =>
                  pt.role === 'control' ? (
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
                      onPointerDown={(e) => beginPointDrag(e, ci, pi)}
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
                      onPointerDown={(e) => beginPointDrag(e, ci, pi)}
                    />
                  )
                )
              )}
          </g>
        </svg>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
        <span className="flex items-center gap-1.5 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" /> 曲线锚点
          <span className="w-2 h-2 bg-amber-500 inline-block ml-2" /> 控制柄
          <span className="w-3 h-0.5 bg-baseline inline-block ml-2" /> 基线
          {referenceOverlay && (
            <span className="inline-flex items-center gap-1 ml-2 text-blue-600">
              <span className="w-2 h-2 rounded-xs bg-blue-400/50 border border-blue-500 inline-block" />
              参考: {referenceOverlay.label}
              {referenceOverlay.advanceWidth !== undefined && (() => {
                const refAw = Math.round(referenceOverlay.advanceWidth * referenceOverlay.scale);
                const diff = Math.round(advanceWidth) - refAw;
                return (
                  <span className="text-[10px] font-mono text-blue-500">
                    (AW {refAw}{diff !== 0 ? `, ${diff > 0 ? '+' : ''}${diff}` : ''})
                  </span>
                );
              })()}
            </span>
          )}
        </span>
        <span>Ctrl+滚轮缩放 · Alt+拖动平移视口 · 直接拖动节点</span>
      </div>
    </>
  );
}
