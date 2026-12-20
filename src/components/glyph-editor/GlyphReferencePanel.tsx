import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Chip, Spinner } from '@heroui/react';
import { Layers, Sparkles } from 'lucide-react';
import type { GlyphReferencesResponse, ReferenceGlyphItem } from '../../types/font';

const BATCH_SIZE = 4;

interface GlyphReferencePanelProps {
  fontId: string;
  unicode: number | null;
  enabled: boolean;
  activeRefGlyph: ReferenceGlyphItem | null;
  onSelectReference: (item: ReferenceGlyphItem | null) => void;
  onApplyAdvanceWidth?: (item: ReferenceGlyphItem) => void;
  onApplyOutline?: (item: ReferenceGlyphItem) => void;
  onHasReferencesChange?: (hasRefs: boolean) => void;
}

export function GlyphReferencePanel({
  fontId,
  unicode,
  enabled,
  activeRefGlyph,
  onSelectReference,
  onApplyAdvanceWidth,
  onApplyOutline,
  onHasReferencesChange,
}: GlyphReferencePanelProps) {
  const [items, setItems] = useState<ReferenceGlyphItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [blockName, setBlockName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const fetchBatch = useCallback(
    async (offset: number, append: boolean) => {
      if (!enabled || unicode === null) return;

      if (!append) {
        abortRef.current?.abort();
        abortRef.current = new AbortController();
        setLoading(true);
      } else {
        setLoadingMore(true);
      }

      const controller = abortRef.current;

      try {
        const params = new URLSearchParams({
          unicode: String(unicode),
          limit: String(BATCH_SIZE),
          offset: String(offset),
        });
        const res = await fetch(`/api/fonts/${fontId}/glyph-references?${params.toString()}`, {
          signal: controller?.signal,
        });
        if (!res.ok) return;
        const data: GlyphReferencesResponse = await res.json();
        if (controller?.signal.aborted) return;

        setBlockName(data.blockName);
        setTotal(data.total);
        setHasMore(data.hasMore);
        setItems((prev) => {
          if (!append) return data.items;
          const seen = new Set(prev.map((p) => p.font_id));
          const merged = [...prev];
          for (const item of data.items) {
            if (!seen.has(item.font_id)) {
              merged.push(item);
            }
          }
          return merged;
        });
        onHasReferencesChange?.(data.total > 0);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          onHasReferencesChange?.(false);
        }
      } finally {
        if (!controller?.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [enabled, fontId, unicode, onHasReferencesChange]
  );

  // Initial lazy fetch when modal opens or glyph changes
  useEffect(() => {
    setItems([]);
    setTotal(0);
    setHasMore(false);
    setBlockName(null);
    onHasReferencesChange?.(false);

    if (!enabled || unicode === null) {
      abortRef.current?.abort();
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    fetchBatch(0, false);

    return () => {
      abortRef.current?.abort();
    };
  }, [enabled, fontId, unicode, fetchBatch, onHasReferencesChange]);

  // IntersectionObserver to lazily load more reference fonts on scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel || !hasMore || loading || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          fetchBatch(items.length, true);
        }
      },
      { root, rootMargin: '60px', threshold: 0.1 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, items.length, fetchBatch]);

  if (!enabled || unicode === null || (total === 0 && !loading)) {
    return null;
  }

  // Avoid flashing an empty container before we know if other fonts have this glyph
  if (loading && items.length === 0) {
    return null;
  }

  const remaining = Math.max(0, total - items.length);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5 shrink-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="text-xs font-semibold text-slate-700 shrink-0">参考其他字形</span>
          {blockName && (
            <Chip size="sm" variant="soft" className="max-w-36 truncate text-[10px]">
              {blockName}
            </Chip>
          )}
          <span className="text-[11px] font-mono text-slate-400 shrink-0">
            {items.length}/{total}
          </span>
        </div>

        {activeRefGlyph ? (
          <div className="flex items-center gap-2 shrink-0">
            {onApplyAdvanceWidth && (
              <button
                type="button"
                onClick={() => onApplyAdvanceWidth(activeRefGlyph)}
                className="text-[11px] text-emerald-700 hover:text-emerald-900 cursor-pointer"
                title="按当前 UPM 比例套用参考字形的 Advance Width"
              >
                套用字宽
              </button>
            )}
            {onApplyOutline && activeRefGlyph.svg_path?.trim() && (
              <button
                type="button"
                onClick={() => onApplyOutline(activeRefGlyph)}
                className="text-[11px] text-indigo-600 hover:text-indigo-800 cursor-pointer"
                title="按当前 UPM 比例导入参考字形轮廓（可撤销）"
              >
                导入轮廓
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectReference(null)}
              className="text-[11px] text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              取消叠加
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 shrink-0">
            <Sparkles className="w-3 h-3" />
            点击叠加对比
          </span>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        className="max-h-48 overflow-y-auto pr-0.5 flex flex-col gap-2"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {items.map((item) => {
            const upem = item.units_per_em || 1000;
            const ascender = item.ascender || Math.round(upem * 0.8);
            const descender = item.descender || Math.round(-upem * 0.2);
            const pad = Math.round(upem * 0.15);
            const vbW = Math.max(item.advance_width || 0, upem * 0.6) + pad * 2;
            const vbH = ascender - descender + pad * 2;
            const baseY = pad + ascender;
            const isActive = activeRefGlyph?.font_id === item.font_id;

            return (
              <button
                key={item.font_id}
                type="button"
                title={`${item.family_name} (${item.subfamily_name}) · ${item.filename}\nAW: ${Math.round(item.advance_width)} · UPM: ${upem}`}
                onClick={() => onSelectReference(isActive ? null : item)}
                className={`group rounded-lg border p-2 flex flex-col items-center text-center transition-all cursor-pointer ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/30'
                    : 'border-slate-200 bg-white hover:border-blue-400 hover:shadow-xs'
                }`}
              >
                <div className="w-full aspect-square max-h-14 flex items-center justify-center">
                  <svg viewBox={`0 0 ${vbW} ${vbH}`} className="w-12 h-12">
                    <line
                      x1={0}
                      y1={baseY}
                      x2={vbW}
                      y2={baseY}
                      stroke={isActive ? '#93c5fd' : '#e2e8f0'}
                      strokeWidth={Math.max(1, upem * 0.012)}
                      strokeDasharray={`${upem * 0.04} ${upem * 0.04}`}
                    />
                    {item.svg_path ? (
                      <path
                        d={item.svg_path}
                        transform={`translate(${pad}, ${baseY})`}
                        fill={isActive ? '#1d4ed8' : '#0f172a'}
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

                <div className="w-full mt-1">
                  <div className="flex items-center justify-center gap-1">
                    {item.same_family && (
                      <span className="px-1 py-px rounded bg-blue-100 text-blue-700 text-[9px] font-medium shrink-0">
                        同族
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-medium truncate ${
                        isActive ? 'text-blue-700' : 'text-slate-700'
                      }`}
                    >
                      {item.family_name || item.filename}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {item.subfamily_name || 'Regular'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {hasMore && (
          <div ref={sentinelRef} className="flex justify-center pt-0.5">
            <Button
              size="sm"
              variant="ghost"
              isDisabled={loadingMore}
              onPress={() => fetchBatch(items.length, true)}
              className="text-xs text-slate-500 h-7"
            >
              {loadingMore ? (
                <>
                  <Spinner size="sm" className="mr-1.5" />
                  加载中...
                </>
              ) : (
                `加载更多 (还有 ${remaining} 个字体)`
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
