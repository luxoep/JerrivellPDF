// SPDX-License-Identifier: MIT OR Apache-2.0
import { useEffect, useRef, useState } from 'react';
import { Copy, Eraser, LoaderCircle, Scissors, X } from 'lucide-react';
import { errorMessage } from '../backend';
import { imagePoint, selectionOutline, selectionRegions } from '../imageGeometry';
import type { ImagePoint, ImageSelection, SelectionShape } from '../imageGeometry';
import { useI18n } from '../i18n';
import { previewRasterTargetWidth } from '../previewRaster';
import { visiblePageSize } from '../viewerGeometry';
import type { WorkspacePage } from '../types';
import { useToolImage } from './PageToolPreview';
import { RegionSelection } from './RegionSelection';
import './image-workbench.css';

export function PageEraseDialog({ page, onApply, onFeature, onClose }: {
  page: WorkspacePage; onApply?: (regions: ImagePoint[][], coverAll: boolean) => Promise<void>;
  onFeature?: (region: ImagePoint[], cut: boolean) => Promise<void>; onClose: () => void;
}) {
  const { t } = useI18n();
  const [shape, setShape] = useState<SelectionShape>(onFeature ? 'curve' : 'rectangle');
  const [cover, setCover] = useState(false), [showCover, setShowCover] = useState(true);
  const [working, setWorking] = useState(false), [error, setError] = useState('');
  const [drawing, setDrawing] = useState(false), [cancelKey, setCancelKey] = useState(0);
  const [history, setHistory] = useState<{ items: (ImageSelection | null)[]; index: number }>({ items: [null], index: 0 });
  const selection = history.items[history.index];
  const dialog = useRef<HTMLElement>(null), applying = useRef(false);
  useEffect(() => { dialog.current?.focus({ preventScroll: true }); }, []);

  // The native operations edit only the base page. Never show a mark, page
  // number or watermark as if the selection could erase it.
  const source = page.overlays?.length || page.decorations?.length ? { ...page, overlays: [], decorations: [] } : page;
  const size = visiblePageSize(page), aspect = size.height / size.width;
  const [resolution, setResolution] = useState(1000);
  const preview = useToolImage(source, previewRasterTargetWidth(resolution, aspect, 1));
  const onPaperWidth = (width: number, ratio: number) => setResolution(previewRasterTargetWidth(width, aspect, ratio));
  // Keep layout and hit testing anchored to the PDF, including during a zoom
  // upgrade. Replacing the preview pixels must not reset zoom or the draft.
  const image = preview.image && { id: page.id, dataUrl: preview.image.dataUrl, ...size };
  const change = (next: ImageSelection | null) => {
    setError('');
    setHistory(previous => {
      const items = [...previous.items.slice(0, previous.index + 1), next].slice(-65);
      return { items, index: items.length - 1 };
    });
  };
  const step = (delta: number) => {
    if (applying.current || drawing) return;
    setError('');
    setHistory(previous => {
      const index = previous.index + delta;
      return index < 0 || index >= previous.items.length ? previous : { ...previous, index };
    });
  };
  const apply = async (cut = false) => {
    if (!selection || drawing || applying.current) return;
    applying.current = true;
    setWorking(true); setError('');
    try {
      const regions = selectionRegions(selection).map(region =>
        selectionOutline(region).map(point => imagePoint(point.x, point.y)));
      if (onFeature) await onFeature(regions[0], cut);
      else await onApply?.(regions, cover);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      applying.current = false;
      setWorking(false);
    }
  };
  const title = onFeature ? t('提取或剪切特征', 'Extract or cut feature') : t('页面局部擦除', 'Erase page regions');
  const blocked = !selection || drawing || working;
  return <div className="image-workbench-backdrop" onKeyDown={event => {
    event.stopPropagation();
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (['o', 'p', 's', 'w', 'z', 'y'].includes(key)) event.preventDefault();
      if (key === 'z' || key === 'y') step(key === 'y' || event.shiftKey ? 1 : -1);
    }
    if (event.key === 'Escape' && !applying.current) {
      if (drawing) setCancelKey(value => value + 1);
      else onClose();
    }
  }}><section ref={dialog} tabIndex={-1} className="image-workbench page-erase-workbench" role="dialog" aria-modal="true" aria-label={title}>
    <header><h2>{title}</h2>
      {image && preview.pending && <span role="status">{t('正在细化预览…', 'Sharpening preview…')}</span>}
      <button onClick={onClose} disabled={working} aria-label={onFeature ? t('关闭特征工作台','Close feature workspace') : t('关闭局部擦除', 'Close region eraser')}><X size={19}/></button>
    </header>
    <div className="image-workbench-body"><aside className="image-workbench-options">
      {!onFeature && <fieldset className="erase-modes" disabled={working}>
        <legend>{t('擦除方式', 'Erase mode')}</legend>
        <label><input type="radio" name="erase-mode" checked={!cover} onChange={() => { setCover(false); setError(''); }}/>
          <span><strong>{t('裁掉图片内容', 'Clip images')}</strong>{t('露出下层，保留独立文字和线条。', 'Reveal lower layers. Keep separate text and paths.')}</span>
        </label>
        <label><input type="radio" name="erase-mode" checked={cover} onChange={() => { setCover(true); setError(''); }}/>
          <span><strong>{t('白底覆盖', 'White cover')}</strong>{t('遮住原文、线条和图片，适合白纸。', 'Hide text, paths and images on white paper.')}</span>
        </label>
      </fieldset>}
      <label className="dt-field">{t('选区形状', 'Region shape')}
        <select value={shape} disabled={working || drawing} onChange={event => setShape(event.target.value as SelectionShape)}>
          <option value="rectangle">{t('矩形', 'Rectangle')}</option><option value="ellipse">{t('椭圆', 'Ellipse')}</option>
          <option value="polygon">{t('多边形', 'Polygon')}</option><option value="lasso">{t('自由套索', 'Freehand lasso')}</option>
          <option value="curve">{t('自由曲线（手动闭合）', 'Freeform curve (close manually)')}</option>
        </select>
      </label>
      {onFeature ? <>
        <p>{t('复制保留原内容，剪切用白底遮住原位置。片段保留选区内的纸底和笔迹，可移动、缩放、旋转、换色或拖到其他文档。', 'Copy keeps the original. Cut covers its location in white. Move, resize, rotate, recolor or reuse the opaque fragment in another document.')}</p>
      </> : cover ? <label className="erase-preview-toggle">
        <input type="checkbox" checked={showCover} disabled={working} onChange={event => setShowCover(event.target.checked)}/>
        {t('预览白底覆盖', 'Preview white cover')}
      </label> : <p>{t('橙色表示选区范围。仅裁掉图片和支持的嵌套内容。需要补底色时，请在「编辑原文」中选图片，使用「图片裁切 / 橡皮擦」。', 'Orange shows the selection. Only images and supported nested content are clipped. For background repair, select a picture in Edit original and choose Image crop / eraser.')}</p>}
      <p>{t('拖动选区移动，拖动控制点调整大小。方向键微调，Delete 移除选区。按住 Shift 可从已有选区内起画。', 'Drag a region to move it or its handles to resize. Nudge with arrow keys, remove with Delete. Hold Shift to draw inside a region.')}</p>
      {source !== page && <p>{t('已添加的标记、文字、页码和水印在这里暂时隐藏，应用后仍会保留。', 'Added marks, text, page numbers and watermarks are hidden here and will be kept.')}</p>}
    </aside><main className="image-workbench-stage">
      {image ? <RegionSelection image={image} crop={selection} shape={shape} onChange={change} disabled={working}
        allowMultiple={!onFeature} zoomable onPaperWidth={onPaperWidth} editor={{
          mode: onFeature ? 'extract' : cover && showCover ? 'cover' : 'clip',
          onDrawing: setDrawing, cancelKey,
          undo: history.index ? () => step(-1) : undefined,
          redo: history.index + 1 < history.items.length ? () => step(1) : undefined,
        }}/> : !preview.error && <p className="image-preview-pending" role="status"><LoaderCircle size={15} className="spin"/>{t('正在生成页面预览…', 'Rendering page preview…')}</p>}
    </main></div>
    {(error || preview.error) && <p className="dt-error" role="alert">{t(error || preview.error)}</p>}
    <footer><span>{drawing ? t('请先完成选区，按 Esc 可取消本次绘制。', 'Finish the selection or press Esc to cancel drawing.') : t('应用后可撤销', 'Undo is available after applying')}
      <strong>{t('原内容可能仍可搜索或恢复，不能用于保密脱敏。', 'Original content may be searchable or recoverable. Do not use for redaction.')}</strong></span>
      <button className="button secondary" disabled={working} onClick={onClose}>{t('取消', 'Cancel')}</button>
      {onFeature ? <>
        <button className="button secondary" disabled={blocked} onClick={() => void apply()}><Copy size={15}/>{t('复制为片段','Copy as fragment')}</button>
        <button className="button primary" disabled={blocked} onClick={() => void apply(true)}>{working ? <LoaderCircle size={15} className="spin"/> : <Scissors size={15}/>} {t('剪切为片段','Cut as fragment')}</button>
      </> : <button className="button primary" disabled={blocked} onClick={() => void apply()}>
        {working ? <LoaderCircle size={15} className="spin"/> : <Eraser size={15}/>} {cover ? t('覆盖选区', 'Cover selected regions') : t('擦除选区', 'Erase selected regions')}
      </button>}
    </footer>
  </section></div>;
}
