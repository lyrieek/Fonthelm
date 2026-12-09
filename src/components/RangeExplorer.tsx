import { useState } from 'react';
import { Button, Card, Chip, Input, Label } from '@heroui/react';
import { ArrowRight, Filter, Layers } from 'lucide-react';
import type { FontRangesResponse } from '../types/font';

interface RangeExplorerProps {
  ranges: FontRangesResponse | null;
  loading: boolean;
  onSelectRange: (start: string, end: string, label?: string) => void;
}

export function RangeExplorer({ ranges, loading, onSelectRange }: RangeExplorerProps) {
  const [customStart, setCustomStart] = useState('U+0020');
  const [customEnd, setCustomEnd] = useState('U+007E');

  if (loading && !ranges) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        正在通过 DuckDB 查询字体 Unicode 范围...
      </div>
    );
  }

  if (!ranges) {
    return null;
  }

  const { summary, blocks } = ranges;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">总字形数</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">{summary.total_glyphs ?? 0}</div>
        </Card>
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">有效字形</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">{summary.active_glyphs ?? 0}</div>
        </Card>
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">Unicode 映射</div>
          <div className="text-2xl font-semibold text-blue-600 mt-1">{summary.mapped_glyphs ?? 0}</div>
        </Card>
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">已修改</div>
          <div className="text-2xl font-semibold text-amber-600 mt-1">{summary.modified_glyphs ?? 0}</div>
        </Card>
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">已删除</div>
          <div className="text-2xl font-semibold text-rose-600 mt-1">{summary.deleted_glyphs ?? 0}</div>
        </Card>
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">码位跨度</div>
          <div className="text-sm font-mono font-semibold text-slate-800 mt-2">
            {summary.min_unicode_hex || '-'} ~ {summary.max_unicode_hex || '-'}
          </div>
        </Card>
      </div>

      <Card className="p-5 bg-white border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
          <Filter className="w-4 h-4 text-blue-600" />
          自定义码位范围查询
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Label className="text-xs text-slate-600 mb-1 block">起始码位 (如 U+0041 或 65)</Label>
            <Input
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              placeholder="U+0020"
              className="font-mono text-sm"
            />
          </div>
          <div className="w-44">
            <Label className="text-xs text-slate-600 mb-1 block">结束码位 (如 U+007E 或 126)</Label>
            <Input
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              placeholder="U+007E"
              className="font-mono text-sm"
            />
          </div>
          <Button
            variant="primary"
            onPress={() => onSelectRange(customStart, customEnd, `${customStart} - ${customEnd}`)}
          >
            查询并查看字形
            <ArrowRight className="w-4 h-4 ml-1.5" />
          </Button>
        </div>
      </Card>

      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Layers className="w-4 h-4 text-blue-600" />
            覆盖的 Unicode 区块 ({blocks.length})
          </div>
          <span className="text-xs text-slate-500">点击任意区块跳转到对应字形列表</span>
        </div>

        {blocks.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500 bg-white border border-slate-200">
            未检测到标准 Unicode 区块映射。
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {blocks.map((block) => (
              <button
                key={block.name}
                type="button"
                onClick={() => onSelectRange(block.startHex, block.endHex, block.name)}
                className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-blue-400 hover:shadow-sm transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-slate-900 group-hover:text-blue-600 transition-colors">
                    {block.name}
                  </span>
                  <Chip size="sm" variant="soft" color="accent">
                    {block.glyphCount} / {block.totalInBlock}
                  </Chip>
                </div>
                <div className="text-xs font-mono text-slate-500 mt-1">
                  {block.startHex} — {block.endHex}
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className="h-full bg-blue-500 rounded-full transition-all"
                    style={{ width: `${Math.min(100, Math.max(2, block.coveragePercent))}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-400 mt-1.5 text-right">
                  覆盖率 {block.coveragePercent}%
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
