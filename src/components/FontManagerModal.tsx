import { useEffect, useState } from 'react';
import { Button, Chip, Modal, Spinner } from '@heroui/react';
import { Database, Trash2, Type, X } from 'lucide-react';
import type { FontInfo } from '../types/font';

interface DeleteFontResult {
  dbSizeBefore?: number;
  dbSizeAfter?: number;
}

interface FontManagerModalProps {
  fonts: FontInfo[];
  selectedFont: FontInfo | null;
  isOpen: boolean;
  onClose: () => void;
  onDeleteFont: (fontId: string) => Promise<DeleteFontResult | void>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function FontManagerModal({
  fonts,
  selectedFont,
  isOpen,
  onClose,
  onDeleteFont,
}: FontManagerModalProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmingId(null);
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  const handleConfirmDelete = async (font: FontInfo) => {
    if (deletingId) return;
    setDeletingId(font.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result = await onDeleteFont(font.id);
      setConfirmingId(null);
      if (
        result &&
        typeof result.dbSizeBefore === 'number' &&
        typeof result.dbSizeAfter === 'number'
      ) {
        const saved = Math.max(0, result.dbSizeBefore - result.dbSizeAfter);
        setStatusMsg(
          `已删除「${font.family_name}」，DuckDB 文件已压缩：${formatBytes(result.dbSizeBefore)} → ${formatBytes(result.dbSizeAfter)}（释放 ${formatBytes(saved)}）`
        );
      } else {
        setStatusMsg(`已删除「${font.family_name}」并清理数据库空间`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && !deletingId && onClose()}>
      <Modal.Backdrop>
        <Modal.Container className="!max-w-none w-auto flex items-center justify-center p-4">
          <Modal.Dialog className="relative bg-white border border-slate-200 shadow-2xl rounded-2xl p-6 w-[94vw] max-w-2xl flex flex-col max-h-[85vh] overflow-hidden">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={onClose}
              isDisabled={Boolean(deletingId)}
              aria-label="关闭"
              className="absolute top-4 right-4 z-10"
            >
              <X className="w-4 h-4" />
            </Button>

            <Modal.Header className="pr-10 pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <Modal.Heading className="text-lg font-semibold text-slate-900">
                    管理已加载字体
                  </Modal.Heading>
                  <p className="text-xs text-slate-500 mt-0.5">
                    删除字体将同步移除 DuckDB 中的字形数据并立即压缩释放数据库文件空间
                  </p>
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="py-4 flex-1 min-h-0 overflow-y-auto space-y-3">
              {statusMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  {statusMsg}
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {errorMsg}
                </div>
              )}

              {fonts.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-center text-slate-400">
                  <Type className="w-8 h-8 mb-2 opacity-60" />
                  <p className="text-sm">当前没有已加载的字体</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {fonts.map((font) => {
                    const isCurrent = font.id === selectedFont?.id;
                    const isConfirming = confirmingId === font.id;
                    const isDeleting = deletingId === font.id;

                    return (
                      <div
                        key={font.id}
                        className={`p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                          isCurrent
                            ? 'bg-blue-50/50 border-blue-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {font.family_name}
                            </span>
                            <Chip size="sm" variant="soft">
                              {font.subfamily_name}
                            </Chip>
                            {isCurrent && (
                              <Chip size="sm" variant="soft" color="accent">
                                当前使用
                              </Chip>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                            <span className="font-mono truncate">{font.filename}</span>
                            <span className="text-slate-300">·</span>
                            <span>{font.active_glyph_count} glyphs</span>
                            {font.modified_count > 0 && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-amber-600">已修改 {font.modified_count}</span>
                              </>
                            )}
                            {font.deleted_count > 0 && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-rose-600">已删除 {font.deleted_count}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isDeleting ? (
                            <div className="flex items-center gap-1.5 px-2 text-xs text-rose-600">
                              <Spinner size="sm" />
                              <span>删除并压缩中...</span>
                            </div>
                          ) : isConfirming ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onPress={() => setConfirmingId(null)}
                                isDisabled={Boolean(deletingId)}
                              >
                                取消
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onPress={() => handleConfirmDelete(font)}
                                isDisabled={Boolean(deletingId)}
                              >
                                确认删除
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-rose-600 hover:bg-rose-50"
                              onPress={() => setConfirmingId(font.id)}
                              isDisabled={Boolean(deletingId)}
                              aria-label={`删除字体 ${font.family_name}`}
                            >
                              <Trash2 className="w-4 h-4 mr-1" />
                              删除
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Modal.Body>

            <Modal.Footer className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4 shrink-0">
              <span className="text-xs text-slate-500">共 {fonts.length} 个已加载字体</span>
              <Button
                type="button"
                variant="secondary"
                onPress={onClose}
                isDisabled={Boolean(deletingId)}
              >
                完成
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
