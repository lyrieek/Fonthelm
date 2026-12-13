import { useCallback, useRef, useState } from 'react';

export interface UseGlyphPathHistoryOptions {
  initialPath?: string;
}

export function useGlyphPathHistory({ initialPath = '' }: UseGlyphPathHistoryOptions = {}) {
  const [svgPath, setSvgPath] = useState(initialPath);
  const [history, setHistory] = useState<string[]>([initialPath]);
  const [historyIdx, setHistoryIdx] = useState(0);

  // Use refs for latest history state so callbacks remain stable and race-free
  const historyRef = useRef(history);
  historyRef.current = history;
  const historyIdxRef = useRef(historyIdx);
  historyIdxRef.current = historyIdx;

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const pushPathHistory = useCallback((nextPath: string) => {
    setSvgPath(nextPath);
    const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
    if (sliced[sliced.length - 1] !== nextPath) {
      const nextHist = [...sliced, nextPath];
      setHistory(nextHist);
      setHistoryIdx(nextHist.length - 1);
    }
  }, []);

  const previewPath = useCallback((nextPath: string) => {
    setSvgPath(nextPath);
  }, []);

  const resetHistory = useCallback((path: string) => {
    setSvgPath(path);
    setHistory([path]);
    setHistoryIdx(0);
  }, []);

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return null;
    const nextIdx = historyIdxRef.current - 1;
    const target = historyRef.current[nextIdx];
    setHistoryIdx(nextIdx);
    setSvgPath(target);
    return target;
  }, []);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return null;
    const nextIdx = historyIdxRef.current + 1;
    const target = historyRef.current[nextIdx];
    setHistoryIdx(nextIdx);
    setSvgPath(target);
    return target;
  }, []);

  return {
    svgPath,
    canUndo,
    canRedo,
    previewPath,
    pushPathHistory,
    resetHistory,
    undo,
    redo,
  };
}
