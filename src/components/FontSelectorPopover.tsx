import { useMemo, useState } from 'react';
import { Button, Input, Popover } from '@heroui/react';
import { Check, ChevronDown, Search, Settings, Type } from 'lucide-react';
import type { FontInfo } from '../types/font';

interface FontSelectorPopoverProps {
  fonts: FontInfo[];
  selectedFont: FontInfo | null;
  onSelectFont: (font: FontInfo) => void;
  onOpenManager: () => void;
}

export function FontSelectorPopover({
  fonts,
  selectedFont,
  onSelectFont,
  onOpenManager,
}: FontSelectorPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');

  const filteredFonts = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return fonts;
    return fonts.filter(
      (f) =>
        (f.family_name || '').toLowerCase().includes(q) ||
        (f.subfamily_name || '').toLowerCase().includes(q) ||
        (f.filename || '').toLowerCase().includes(q)
    );
  }, [fonts, filterText]);

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setFilterText('');
      }}
    >
      <Popover.Trigger>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label="选择已加载字体"
          className="max-w-72 justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Type className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            <span className="truncate">
              {selectedFont
                ? `${selectedFont.family_name} (${selectedFont.subfamily_name})`
                : '选择已加载字体'}
            </span>
          </span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-500" />
        </Button>
      </Popover.Trigger>
      <Popover.Content placement="bottom start">
        <Popover.Dialog className="w-88 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-800">
              已加载字体 ({fonts.length})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="搜索字体名称或文件名..."
                aria-label="搜索已加载字体"
                className="text-xs pl-8 w-full"
              />
            </div>
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="secondary"
              aria-label="管理字体"
              onPress={() => {
                setIsOpen(false);
                onOpenManager();
              }}
            >
              <Settings className="w-4 h-4 text-slate-600" />
            </Button>
          </div>

          <div className="max-h-64 overflow-y-auto flex flex-col gap-1 pr-0.5">
            {filteredFonts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                没有匹配的字体
              </div>
            ) : (
              filteredFonts.map((font) => {
                const isSelected = font.id === selectedFont?.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      onSelectFont(font);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-blue-700 font-medium'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        {font.family_name}{' '}
                        <span className="text-slate-400 font-normal">
                          ({font.subfamily_name})
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                        {font.filename} · {font.active_glyph_count} glyphs
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600" />}
                  </button>
                );
              })
            )}
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
