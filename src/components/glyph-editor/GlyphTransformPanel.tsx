import { useEffect, useRef, useState } from 'react';
import { Button, Slider } from '@heroui/react';
import {
  AlignCenterHorizontal,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Maximize2,
  Redo2,
  Undo2,
} from 'lucide-react';
import { flipPath, scalePath, slantPath, translatePath } from '../../lib/svgPath';

interface GlyphTransformPanelProps {
  svgPath: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPreviewPath: (nextPath: string) => void;
  onCommitPath: (nextPath: string) => void;
  onPushHistoryOnly: (nextPath: string) => void;
  onCenterInAdvance: () => void;
  onAutoFitAdvance: () => void;
  resetKey: number;
}

export function GlyphTransformPanel({
  svgPath,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onPreviewPath,
  onCommitPath,
  onPushHistoryOnly,
  onCenterInAdvance,
  onAutoFitAdvance,
  resetKey,
}: GlyphTransformPanelProps) {
  const [nudgeStep, setNudgeStep] = useState<10 | 50>(10);
  const [scaleValue, setScaleValue] = useState(1);
  const [slantValue, setSlantValue] = useState(0);
  const scaleBasePathRef = useRef<string | null>(null);
  const slantBasePathRef = useRef<string | null>(null);

  useEffect(() => {
    scaleBasePathRef.current = null;
    slantBasePathRef.current = null;
    setScaleValue(1);
    setSlantValue(0);
  }, [resetKey]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700">快捷几何变换</span>
        <div className="flex items-center gap-1">
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            isDisabled={!canUndo}
            onPress={onUndo}
            aria-label="撤销"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            isDisabled={!canRedo}
            onPress={onRedo}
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
          onPress={() => onCommitPath(translatePath(svgPath, -nudgeStep, 0))}
          aria-label="左移"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="secondary"
          onPress={() => onCommitPath(translatePath(svgPath, 0, -nudgeStep))}
          aria-label="上移"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="secondary"
          onPress={() => onCommitPath(translatePath(svgPath, 0, nudgeStep))}
          aria-label="下移"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="secondary"
          onPress={() => onCommitPath(translatePath(svgPath, nudgeStep, 0))}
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
        <Button size="sm" variant="secondary" onPress={() => onCommitPath(flipPath(svgPath, 'x'))}>
          <FlipHorizontal2 className="w-3 h-3 mr-1" /> 水平镜像
        </Button>
        <Button size="sm" variant="secondary" onPress={() => onCommitPath(flipPath(svgPath, 'y'))}>
          <FlipVertical2 className="w-3 h-3 mr-1" /> 垂直镜像
        </Button>
        <Button size="sm" variant="secondary" onPress={onCenterInAdvance}>
          <AlignCenterHorizontal className="w-3 h-3 mr-1" /> 水平居中
        </Button>
        <Button size="sm" variant="secondary" onPress={onAutoFitAdvance}>
          适配宽度
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-600 inline-flex items-center gap-1 shrink-0">
            <Maximize2 className="w-3 h-3 text-slate-500" />
            缩放
          </span>
          <div className="flex-1 min-w-0">
            <Slider
              aria-label="字形缩放比例"
              minValue={0.5}
              maxValue={2}
              step={0.01}
              value={scaleValue}
              onChange={(val) => {
                const factor = Array.isArray(val) ? val[0] : val;
                if (scaleBasePathRef.current === null) {
                  scaleBasePathRef.current = svgPath;
                  slantBasePathRef.current = null;
                  setSlantValue(0);
                }
                setScaleValue(factor);
                onPreviewPath(scalePath(scaleBasePathRef.current, factor, factor));
              }}
              onChangeEnd={(val) => {
                const factor = Array.isArray(val) ? val[0] : val;
                const base = scaleBasePathRef.current ?? svgPath;
                onPushHistoryOnly(scalePath(base, factor, factor));
              }}
            >
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
          </div>
          <span className="text-[11px] font-mono text-slate-600 w-11 text-right shrink-0">
            {scaleValue.toFixed(2)}×
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-600 inline-flex items-center gap-1 shrink-0">
            <Italic className="w-3 h-3 text-slate-500" />
            倾斜
          </span>
          <div className="flex-1 min-w-0">
            <Slider
              aria-label="字形倾斜角度"
              minValue={-30}
              maxValue={30}
              step={1}
              value={slantValue}
              onChange={(val) => {
                const angle = Array.isArray(val) ? val[0] : val;
                if (slantBasePathRef.current === null) {
                  slantBasePathRef.current = svgPath;
                  scaleBasePathRef.current = null;
                  setScaleValue(1);
                }
                setSlantValue(angle);
                onPreviewPath(slantPath(slantBasePathRef.current, angle));
              }}
              onChangeEnd={(val) => {
                const angle = Array.isArray(val) ? val[0] : val;
                const base = slantBasePathRef.current ?? svgPath;
                onPushHistoryOnly(slantPath(base, angle));
              }}
            >
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
          </div>
          <span className="text-[11px] font-mono text-slate-600 w-9 text-right shrink-0">
            {slantValue}°
          </span>
        </div>
      </div>
    </div>
  );
}
