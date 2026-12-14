import { Input, Label, TextArea } from '@heroui/react';
import { RotateCcw } from 'lucide-react';

interface GlyphMetadataFormProps {
  name: string;
  onChangeName: (value: string) => void;
  advanceWidth: string;
  onChangeAdvanceWidth: (value: string) => void;
  lsb: string;
  onChangeLsb: (value: string) => void;
  svgPath: string;
  onChangePath: (value: string) => void;
  onClearPath: () => void;
  onResetAll: () => void;
  compact?: boolean;
}

export function GlyphMetadataForm({
  name,
  onChangeName,
  advanceWidth,
  onChangeAdvanceWidth,
  lsb,
  onChangeLsb,
  svgPath,
  onChangePath,
  onClearPath,
  onResetAll,
  compact = false,
}: GlyphMetadataFormProps) {
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label className="text-xs font-medium text-slate-700 mb-1 block">字形名称</Label>
          <Input
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="glyph name"
            className="w-full text-sm"
          />
        </div>
        <div>
          <Label className="text-xs font-medium text-slate-700 mb-1 block">Advance Width</Label>
          <Input
            type="number"
            value={advanceWidth}
            onChange={(e) => onChangeAdvanceWidth(e.target.value)}
            className="w-full text-sm font-mono"
          />
        </div>
        <div>
          <Label className="text-xs font-medium text-slate-700 mb-1 block">左边距 (LSB)</Label>
          <Input
            type="number"
            value={lsb}
            onChange={(e) => onChangeLsb(e.target.value)}
            className="w-full text-sm font-mono"
          />
        </div>
      </div>

      <div className={compact ? 'flex flex-col shrink-0' : 'flex-1 flex flex-col'}>
        <div className="flex items-center justify-between mb-1">
          <Label className="text-xs font-medium text-slate-700">SVG 轮廓路径 (Path d)</Label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClearPath}
              className="text-xs text-rose-500 hover:text-rose-700 cursor-pointer"
            >
              清空路径
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> 还原初始
            </button>
          </div>
        </div>
        <TextArea
          value={svgPath}
          onChange={(e) => onChangePath(e.target.value)}
          rows={compact ? 4 : 7}
          className="w-full font-mono text-xs leading-relaxed"
          placeholder="M100 0 L400 -700 L700 0 Z"
        />
      </div>
    </>
  );
}
