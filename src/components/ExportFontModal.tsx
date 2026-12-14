import { useEffect, useMemo, useState } from 'react';
import { Button, Chip, Modal, Spinner } from '@heroui/react';
import { Check, Download, FileArchive, Info, X } from 'lucide-react';
import type {
  ExportFormatId,
  ExportFormatOption,
  FontExportOptionsResponse,
  FontInfo,
} from '../types/font';

interface ExportFontModalProps {
  fontInfo: FontInfo;
  isOpen: boolean;
  exporting: boolean;
  onClose: () => void;
  onExport: (formats: ExportFormatId[], compressSvgz?: boolean) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function ExportFontModal({
  fontInfo,
  isOpen,
  exporting,
  onClose,
  onExport,
}: ExportFontModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<FontExportOptionsResponse | null>(null);
  const [selected, setSelected] = useState<Set<ExportFormatId>>(new Set());
  const [compressSvgz, setCompressSvgz] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setCompressSvgz(false);

    fetch(`/api/fonts/${fontInfo.id}/export-options`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || '加载导出选项失败');
        return json as FontExportOptionsResponse;
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        const defaults = res.options.filter((o) => o.isNative).map((o) => o.id);
        setSelected(new Set(defaults.length > 0 ? defaults : res.options.slice(0, 1).map((o) => o.id)));
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, fontInfo.id]);

  const options: ExportFormatOption[] = data?.options ?? [];

  const toggleFormat = (id: ExportFormatId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) {
          next.delete(id);
        }
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelected(new Set(options.map((o) => o.id)));
  };

  const selectRecommended = () => {
    const rec = options.filter((o) => o.recommended).map((o) => o.id);
    setSelected(new Set(rec.length > 0 ? rec : options.slice(0, 1).map((o) => o.id)));
  };

  const selectedList = useMemo(
    () => options.filter((o) => selected.has(o.id)),
    [options, selected]
  );

  const getEffectiveBytes = (opt: ExportFormatOption) =>
    opt.id === 'svg' && compressSvgz
      ? Math.max(512, Math.round(opt.estimatedBytes * 0.25))
      : opt.estimatedBytes;

  const totalEstimatedBytes = useMemo(
    () => selectedList.reduce((sum, o) => sum + getEffectiveBytes(o), 0),
    [selectedList, compressSvgz]
  );

  const isMulti = selectedList.length > 1;

  const handleConfirm = async () => {
    if (selectedList.length === 0 || exporting) return;
    await onExport(selectedList.map((o) => o.id), compressSvgz);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && !exporting && onClose()}>
      <Modal.Backdrop>
        <Modal.Container className="!max-w-none w-auto flex items-center justify-center p-4">
          <Modal.Dialog className="relative bg-white border border-slate-200 shadow-2xl rounded-2xl p-6 w-[94vw] max-w-2xl flex flex-col max-h-[90vh] overflow-hidden">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={onClose}
              isDisabled={exporting}
              aria-label="Close"
              className="absolute top-4 right-4 z-10"
            >
              <X className="w-4 h-4" />
            </Button>

            <Modal.Header className="pr-10 pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <Modal.Heading className="text-lg font-semibold text-slate-900">
                    导出字体 · {fontInfo.family_name || fontInfo.filename}
                  </Modal.Heading>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span>可用字形 {fontInfo.active_glyph_count}</span>
                    {fontInfo.modified_count > 0 && (
                      <Chip size="sm" variant="soft" color="warning">
                        已修改 {fontInfo.modified_count}
                      </Chip>
                    )}
                    {fontInfo.deleted_count > 0 && (
                      <Chip size="sm" variant="soft" color="danger">
                        已删除 {fontInfo.deleted_count}
                      </Chip>
                    )}
                    {data && (
                      <span className="font-mono text-slate-400">
                        源文件约 {formatBytes(data.sourceBytes)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="py-4 flex-1 min-h-0 overflow-y-auto space-y-3">
              {loading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
                  <Spinner size="md" />
                  <span>正在计算导出格式与预计尺寸...</span>
                </div>
              ) : loadError ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                  {loadError}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
                    <span>可勾选一种或多种导出格式（基于当前编辑结果生成）</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={selectRecommended}
                        className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                      >
                        选推荐
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={selectAll}
                        className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                      >
                        全选
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {options.map((opt) => {
                      const isChecked = selected.has(opt.id);
                      const isSvgCompressed = opt.id === 'svg' && compressSvgz;
                      const displayTitle = isSvgCompressed ? 'SVG Font (.svgz)' : opt.title;
                      const displayBytes = getEffectiveBytes(opt);
                      return (
                        <div
                          key={opt.id}
                          role="button"
                          tabIndex={exporting ? -1 : 0}
                          aria-pressed={isChecked}
                          onClick={() => !exporting && toggleFormat(opt.id)}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && !exporting) {
                              e.preventDefault();
                              toggleFormat(opt.id);
                            }
                          }}
                          className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                            isChecked
                              ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-500/20'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                          }`}
                        >
                          <div
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-slate-900">
                                  {displayTitle}
                                </span>
                                {opt.isNative && (
                                  <Chip size="sm" variant="soft" color="accent">
                                    原生轮廓
                                  </Chip>
                                )}
                                {!opt.isNative && opt.recommended && (
                                  <Chip size="sm" variant="soft" color="success">
                                    网页推荐
                                  </Chip>
                                )}
                              </div>

                              <div className="text-right shrink-0">
                                <span className="text-xs font-mono font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                                  预计 ~{formatBytes(displayBytes)}
                                </span>
                              </div>
                            </div>

                            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                              {opt.description}
                            </p>

                            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                                适用场景：{opt.useCase}
                              </span>
                            </div>

                            {opt.id === 'svg' && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="mt-2.5 pt-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2"
                              >
                                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={compressSvgz}
                                    disabled={exporting}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setCompressSvgz(checked);
                                      if (checked) {
                                        setSelected((prev) => new Set(prev).add('svg'));
                                      }
                                    }}
                                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                  <span>压缩 svgz（gzip 压缩输出 .svgz）</span>
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600">
                    <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      预计尺寸为根据原字体轮廓表与当前有效字形数估算的结果；实际体积会因字形路径改动与压缩率略有浮动。
                      {isMulti && ' 多选格式将自动打包为单个 .zip 文件下载（压缩后通常更小）。'}
                    </div>
                  </div>
                </>
              )}
            </Modal.Body>

            <Modal.Footer className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600">
                {selectedList.length > 0 ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>
                      已选 <strong className="text-slate-900">{selectedList.length}</strong> 种格式
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono">
                      预计总计 ~{formatBytes(totalEstimatedBytes)}
                    </span>
                  </div>
                ) : (
                  <span>请至少选择一种格式</span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button variant="ghost" onPress={onClose} isDisabled={exporting}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  onPress={handleConfirm}
                  isDisabled={loading || Boolean(loadError) || selectedList.length === 0 || exporting}
                >
                  {isMulti ? (
                    <FileArchive className="w-4 h-4 mr-1.5" />
                  ) : (
                    <Download className="w-4 h-4 mr-1.5" />
                  )}
                  {exporting
                    ? '导出中...'
                    : isMulti
                      ? `打包导出 (${selectedList.length} 项 .zip)`
                      : `导出 ${
                          selectedList[0]?.id === 'svg' && compressSvgz
                            ? 'SVGZ'
                            : (selectedList[0]?.label ?? '')
                        }`}
                </Button>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
