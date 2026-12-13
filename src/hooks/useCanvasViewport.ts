import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface UseCanvasViewportOptions {
  minZoom?: number;
  maxZoom?: number;
  zoomStep?: number;
  wheelEnabled?: boolean;
}

export function useCanvasViewport({
  minZoom = 0.25,
  maxZoom = 8,
  zoomStep = 0.25,
  wheelEnabled = true,
}: UseCanvasViewportOptions = {}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panState, setPanState] = useState<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || !wheelEnabled) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        setZoom((z) => Math.min(maxZoom, Math.max(minZoom, Math.round(z * factor * 100) / 100)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [wheelEnabled, minZoom, maxZoom]);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(maxZoom, Math.round((z + zoomStep) * 100) / 100));
  }, [maxZoom, zoomStep]);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(minZoom, Math.round((z - zoomStep) * 100) / 100));
  }, [minZoom, zoomStep]);

  const resetViewport = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const startPan = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPanState({
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      });
    },
    [pan.x, pan.y]
  );

  const updatePan = useCallback(
    (e: React.PointerEvent<SVGSVGElement>, svgEl: SVGSVGElement | null) => {
      if (!panState) return false;
      const ctm = svgEl?.getScreenCTM();
      const scale = ctm ? ctm.a : 1;
      const dx = (e.clientX - panState.startX) / (scale || 1);
      const dy = (e.clientY - panState.startY) / (scale || 1);
      setPan({
        x: panState.origPanX - dx,
        y: panState.origPanY - dy,
      });
      return true;
    },
    [panState]
  );

  const endPan = useCallback(() => {
    if (!panState) return false;
    setPanState(null);
    return true;
  }, [panState]);

  return {
    wrapperRef,
    zoom,
    pan,
    isPanning: panState !== null,
    zoomIn,
    zoomOut,
    resetViewport,
    startPan,
    updatePan,
    endPan,
  };
}
