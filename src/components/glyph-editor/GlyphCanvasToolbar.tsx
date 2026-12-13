import { Button, Checkbox, Slider } from '@heroui/react';
import { Eye, Grid, MousePointer2, ZoomIn, ZoomOut } from 'lucide-react';

interface GlyphCanvasToolbarProps {
  showPoints: boolean;
  onTogglePoints: () => void;
  outlineOnly: boolean;
  onToggleOutline: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  gridDensity: number;
  onChangeGridDensity: (density: number) => void;
  gridStep: number;
  snapToGrid: boolean;
  onChangeSnapToGrid: (snap: boolean) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetViewport: () => void;
}

export function GlyphCanvasToolbar({
  showPoints,
  onTogglePoints,
  outlineOnly,
  onToggleOutline,
  showGrid,
  onToggleGrid,
  gridDensity,
  onChangeGridDensity,
  gridStep,
  snapToGrid,
  onChangeSnapToGrid,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetViewport,
}: GlyphCanvasToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant={showPoints ? 'primary' : 'secondary'} onPress={onTogglePoints}>
          <MousePointer2 className="w-3.5 h-3.5 mr-1" />
          锚点拖拽
        </Button>
        <Button size="sm" variant={outlineOnly ? 'primary' : 'secondary'} onPress={onToggleOutline}>
          <Eye className="w-3.5 h-3.5 mr-1" />
          {outlineOnly ? '描边' : '填充'}
        </Button>
        <Button size="sm" variant={showGrid ? 'primary' : 'secondary'} onPress={onToggleGrid}>
          <Grid className="w-3.5 h-3.5 mr-1" />
          网格
        </Button>
        <div className="flex items-center gap-2 pl-1">
          <span className="text-xs text-slate-600">密度</span>
          <div className="w-24 xl:w-28">
            <Slider
              aria-label="网格密度（每 Em 格数）"
              minValue={2}
              maxValue={32}
              step={1}
              value={gridDensity}
              isDisabled={!showGrid}
              onChange={(val) => {
                const num = Array.isArray(val) ? val[0] : val;
                onChangeGridDensity(num);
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
        <Checkbox
          isSelected={snapToGrid}
          onChange={onChangeSnapToGrid}
          isDisabled={!showGrid}
          className="pl-1"
        >
          <Checkbox.Content className="text-xs text-slate-600 select-none">
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            吸附到网格
          </Checkbox.Content>
        </Checkbox>
      </div>

      <div className="flex items-center gap-1">
        <Button isIconOnly size="sm" variant="ghost" onPress={onZoomOut} aria-label="缩小画布">
          <ZoomOut className="w-3.5 h-3.5" />
        </Button>
        <button
          type="button"
          onClick={onResetViewport}
          className="text-xs font-mono text-slate-600 px-1.5 hover:text-slate-900 cursor-pointer"
          title="点击重置缩放与视口位置"
        >
          {Math.round(zoom * 100)}%
        </button>
        <Button isIconOnly size="sm" variant="ghost" onPress={onZoomIn} aria-label="放大画布">
          <ZoomIn className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
