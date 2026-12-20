import { useEffect, useMemo, useState } from 'react';
import { Button, Chip, Modal } from '@heroui/react';
import { Eye, Save, Trash2, X } from 'lucide-react';
import { useCanvasViewport } from '../hooks/useCanvasViewport';
import { useGlyphPathHistory } from '../hooks/useGlyphPathHistory';
import { getPathBBox, parseSvgPath, scalePathFromOrigin, translatePath } from '../lib/svgPath';
import { isReferenceComparableCodepoint } from '../lib/unicodeFilter';
import type { FontInfo, GlyphItem, ReferenceGlyphItem } from '../types/font';
import { GlyphCanvas } from './glyph-editor/GlyphCanvas';
import { GlyphCanvasToolbar } from './glyph-editor/GlyphCanvasToolbar';
import { GlyphMetadataForm } from './glyph-editor/GlyphMetadataForm';
import { GlyphReferencePanel } from './glyph-editor/GlyphReferencePanel';
import { GlyphTransformPanel } from './glyph-editor/GlyphTransformPanel';

interface GlyphEditorModalProps {
  glyph: GlyphItem | null;
  fontInfo: FontInfo;
  hasOtherFonts?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    glyphIndex: number,
    payload: { svg_path: string; advance_width: number; left_side_bearing: number; name: string }
  ) => Promise<void>;
  onDelete: (glyphIndex: number) => Promise<void>;
}

export function GlyphEditorModal({
  glyph,
  fontInfo,
  hasOtherFonts = false,
  isOpen,
  onClose,
  onSave,
  onDelete,
}: GlyphEditorModalProps) {
  const [name, setName] = useState('');
  const [advanceWidth, setAdvanceWidth] = useState('0');
  const [lsb, setLsb] = useState('0');

  const [showPoints, setShowPoints] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  // 网格密度：每 Em（upem）的格数，默认 16 格/Em（旧版固定 4 格/Em）
  const [gridDensity, setGridDensity] = useState(16);
  const [outlineOnly, setOutlineOnly] = useState(false);
  const [transformResetKey, setTransformResetKey] = useState(0);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [activeRefGlyph, setActiveRefGlyph] = useState<ReferenceGlyphItem | null>(null);
  const [hasReferences, setHasReferences] = useState(false);

  const {
    svgPath,
    canUndo,
    canRedo,
    previewPath,
    pushPathHistory,
    resetHistory,
    undo,
    redo,
  } = useGlyphPathHistory();

  const {
    wrapperRef,
    zoom,
    pan,
    isPanning,
    zoomIn,
    zoomOut,
    resetViewport,
    startPan,
    updatePan,
    endPan,
  } = useCanvasViewport({ wheelEnabled: isOpen });

  useEffect(() => {
    if (glyph) {
      setName(glyph.name || '');
      setAdvanceWidth(String(glyph.advance_width ?? 0));
      setLsb(String(glyph.left_side_bearing ?? 0));
      resetHistory(glyph.svg_path || '');
      resetViewport();
      setTransformResetKey((k) => k + 1);
      setActiveRefGlyph(null);
      setHasReferences(false);
    }
  }, [glyph, resetHistory, resetViewport]);

  const commands = useMemo(() => parseSvgPath(svgPath), [svgPath]);
  const bbox = useMemo(() => getPathBBox(commands), [commands]);

  if (!glyph) return null;

  const upem = fontInfo.units_per_em || 1000;
  const ascender = fontInfo.ascender || Math.round(upem * 0.8);
  const descender = fontInfo.descender || Math.round(-upem * 0.2);
  const adv = Number(advanceWidth) || 0;
  const gridStep = upem / gridDensity;

  const commitPathChange = (nextPath: string) => {
    setTransformResetKey((k) => k + 1);
    pushPathHistory(nextPath);
  };

  const handleCanvasPreview = (nextPath: string) => {
    setTransformResetKey((k) => k + 1);
    previewPath(nextPath);
  };

  const handleUndo = () => {
    if (undo() !== null) {
      setTransformResetKey((k) => k + 1);
    }
  };

  const handleRedo = () => {
    if (redo() !== null) {
      setTransformResetKey((k) => k + 1);
    }
  };

  const handleResetAll = () => {
    setName(glyph.name || '');
    setAdvanceWidth(String(glyph.advance_width ?? 0));
    setLsb(String(glyph.left_side_bearing ?? 0));
    commitPathChange(glyph.svg_path || '');
  };

  const handleCenterInAdvance = () => {
    if (bbox.width <= 0) return;
    commitPathChange(translatePath(svgPath, adv / 2 - bbox.cx, 0));
  };

  const handleAutoFitAdvance = () => {
    if (bbox.width <= 0) return;
    const margin = Math.max(40, Math.round(bbox.minX));
    setAdvanceWidth(String(Math.max(100, Math.round(bbox.maxX + margin))));
    setLsb(String(Math.round(bbox.minX)));
  };

  const handleApplyRefAdvanceWidth = (ref: ReferenceGlyphItem) => {
    const scale = upem / (ref.units_per_em || 1000);
    setAdvanceWidth(String(Math.max(0, Math.round((ref.advance_width || 0) * scale))));
  };

  const handleApplyRefOutline = (ref: ReferenceGlyphItem) => {
    if (!ref.svg_path?.trim()) return;
    const scale = upem / (ref.units_per_em || 1000);
    commitPathChange(scalePathFromOrigin(ref.svg_path, scale));
  };

  const origName = glyph.name || '';
  const origAdv = Number(glyph.advance_width ?? 0);
  const origLsb = Number(glyph.left_side_bearing ?? 0);
  const origPath = glyph.svg_path || '';

  const isDirty =
    (name.trim() || origName) !== origName ||
    (Number(advanceWidth) || 0) !== origAdv ||
    (Number(lsb) || 0) !== origLsb ||
    svgPath !== origPath;

  const handleSave = async () => {
    if (!isDirty) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSave(glyph.glyph_index, {
        name: name.trim() || glyph.name,
        advance_width: Number(advanceWidth) || 0,
        left_side_bearing: Number(lsb) || 0,
        svg_path: svgPath,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(glyph.glyph_index);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop>
        <Modal.Container className="!max-w-none w-auto flex items-center justify-center p-4">
          <Modal.Dialog className="relative bg-white border border-slate-200 shadow-2xl rounded-2xl p-6 !max-w-none w-[94vw] md:w-[80vw] min-[2048px]:w-[65vw] h-[90vh] flex flex-col overflow-hidden">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 z-10"
            >
              <X className="w-4 h-4" />
            </Button>
            <Modal.Header className="flex items-center justify-between pr-10 pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center text-lg font-semibold shrink-0">
                  {glyph.char_text || '□'}
                </div>
                <div>
                  <Modal.Heading className="text-lg font-semibold text-slate-900">
                    编辑字形 · {glyph.name}
                  </Modal.Heading>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span>GID #{glyph.glyph_index}</span>
                    {glyph.unicode_hex && (
                      <Chip size="sm" variant="soft" color="accent">
                        {glyph.unicode_hex}
                      </Chip>
                    )}
                    {glyph.is_modified && (
                      <Chip size="sm" variant="soft" color="warning">
                        已修改
                      </Chip>
                    )}
                    <span className="font-mono text-slate-400">
                      BBox: {Math.round(bbox.width)}×{Math.round(bbox.height)}
                    </span>
                  </div>
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="py-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 flex flex-col gap-3 min-h-[360px] lg:h-full lg:min-h-0">
                <GlyphCanvasToolbar
                  showPoints={showPoints}
                  onTogglePoints={() => setShowPoints((v) => !v)}
                  outlineOnly={outlineOnly}
                  onToggleOutline={() => setOutlineOnly((v) => !v)}
                  showGrid={showGrid}
                  onToggleGrid={() => setShowGrid((v) => !v)}
                  gridDensity={gridDensity}
                  onChangeGridDensity={setGridDensity}
                  gridStep={gridStep}
                  snapToGrid={snapToGrid}
                  onChangeSnapToGrid={setSnapToGrid}
                  zoom={zoom}
                  onZoomIn={zoomIn}
                  onZoomOut={zoomOut}
                  onResetViewport={resetViewport}
                />

                <GlyphCanvas
                  wrapperRef={wrapperRef}
                  svgPath={svgPath}
                  commands={commands}
                  upem={upem}
                  ascender={ascender}
                  descender={descender}
                  advanceWidth={adv}
                  zoom={zoom}
                  pan={pan}
                  isPanning={isPanning}
                  onStartPan={startPan}
                  onUpdatePan={updatePan}
                  onEndPan={endPan}
                  showPoints={showPoints}
                  showGrid={showGrid}
                  snapToGrid={snapToGrid}
                  gridDensity={gridDensity}
                  outlineOnly={outlineOnly}
                  referenceOverlay={
                    activeRefGlyph
                      ? {
                          svgPath: activeRefGlyph.svg_path,
                          scale: upem / (activeRefGlyph.units_per_em || 1000),
                          label: activeRefGlyph.family_name || activeRefGlyph.filename,
                          advanceWidth: activeRefGlyph.advance_width,
                        }
                      : null
                  }
                  onPreviewPath={handleCanvasPreview}
                  onCommitPath={commitPathChange}
                />
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4 lg:h-full lg:overflow-y-auto px-1.5">
                <GlyphTransformPanel
                  svgPath={svgPath}
                  canUndo={canUndo}
                  canRedo={canRedo}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onPreviewPath={previewPath}
                  onCommitPath={commitPathChange}
                  onPushHistoryOnly={pushPathHistory}
                  onCenterInAdvance={handleCenterInAdvance}
                  onAutoFitAdvance={handleAutoFitAdvance}
                  resetKey={transformResetKey}
                />

                <GlyphMetadataForm
                  name={name}
                  onChangeName={setName}
                  advanceWidth={advanceWidth}
                  onChangeAdvanceWidth={setAdvanceWidth}
                  lsb={lsb}
                  onChangeLsb={setLsb}
                  svgPath={svgPath}
                  onChangePath={commitPathChange}
                  onClearPath={() => commitPathChange('')}
                  onResetAll={handleResetAll}
                  compact={hasReferences}
                />

                <GlyphReferencePanel
                  fontId={fontInfo.id}
                  unicode={glyph.unicode}
                  enabled={isOpen && hasOtherFonts && isReferenceComparableCodepoint(glyph.unicode)}
                  activeRefGlyph={activeRefGlyph}
                  onSelectReference={setActiveRefGlyph}
                  onApplyAdvanceWidth={handleApplyRefAdvanceWidth}
                  onApplyOutline={handleApplyRefOutline}
                  onHasReferencesChange={setHasReferences}
                />
              </div>
            </Modal.Body>

            <Modal.Footer className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <Button
                variant="danger-soft"
                onPress={handleDelete}
                isDisabled={deleting || saving}
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                {deleting ? '删除中...' : '删除该字形'}
              </Button>

              <div className="flex items-center gap-2">
                <Button variant="ghost" onPress={onClose} isDisabled={saving || deleting}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  onPress={handleSave}
                  isDisabled={saving || deleting}
                >
                  {isDirty ? (
                    <Save className="w-4 h-4 mr-1.5" />
                  ) : (
                    <Eye className="w-4 h-4 mr-1.5" />
                  )}
                  {saving ? '保存中...' : isDirty ? '保存修改' : '确认字形'}
                </Button>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
