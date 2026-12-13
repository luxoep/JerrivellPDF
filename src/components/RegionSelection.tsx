// SPDX-License-Identifier: MIT OR Apache-2.0
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { ImageAsset } from '../types';
import { adjustRegion, imagePoint, outlineString, selectionFromPoints, selectionOutline, selectionRegions, selectionUnion, MAX_IMAGE_REGIONS } from '../imageGeometry';
import type { ImagePoint, ImageSelection, RegionHandle, SelectionShape } from '../imageGeometry';
import { useI18n } from '../i18n';
import { PreviewZoom } from './PreviewZoom';

type Editor = {
  mode: 'extract' | 'clip' | 'cover';
  onDrawing: (drawing: boolean) => void;
  cancelKey: number;
  undo?: () => void;
  redo?: () => void;
};
type Gesture = {
  id: number; bounds: DOMRect; points: ImagePoint[];
  edit?: { original: ImageSelection; index: number; handle: RegionHandle; x: number; y: number };
};
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

let selectionSequence = 0;
export function RegionSelection({ image, crop, shape, onChange, onPreview, disabled, allowMultiple = false, zoomable = false, editor, onPaperWidth }: {
  image: ImageAsset; crop: ImageSelection | null; shape: SelectionShape;
  onChange: (crop: ImageSelection | null) => void; onPreview?: (crop: ImageSelection | null) => void; disabled: boolean;
  allowMultiple?: boolean; zoomable?: boolean; editor?: Editor; onPaperWidth?: (width: number, ratio: number) => void;
}) {
  const { t } = useI18n();
  const surface = useRef<HTMLDivElement>(null), gesture = useRef<Gesture | null>(null);
  const polygon = useRef<ImagePoint[]>([]), [draft, setDraft] = useState<ImagePoint[]>([]), [ghost, setGhost] = useState<ImageSelection | null>(null);
  const [add, setAdd] = useState(true), [maskId] = useState(() => `regions-${++selectionSequence}`), [limit, setLimit] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const previewFrame = useRef<number | null>(null), pendingPreview = useRef<(() => void) | null>(null);
  const regions = selectionRegions(crop), adding = allowMultiple && add;
  const index = Math.min(selectedIndex, regions.length - 1);
  const merge = (next: ImageSelection) => adding ? selectionUnion([...regions, next]) : next;
  const commit = (next: ImageSelection) => {
    setLimit(false);
    if (editor) setSelectedIndex(adding ? regions.length : 0);
    onChange(merge(next));
  };
  const cancelPreview = () => {
    if (previewFrame.current !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(previewFrame.current);
    previewFrame.current = null; pendingPreview.current = null;
  };
  const reset = () => {
    cancelPreview();
    const pointer = gesture.current?.id;
    gesture.current = null;
    if (pointer !== undefined && surface.current?.hasPointerCapture(pointer)) surface.current.releasePointerCapture(pointer);
    polygon.current = []; setDraft([]); setGhost(null); onPreview?.(null); editor?.onDrawing(false);
  };
  useEffect(() => { reset(); setLimit(false); }, [shape, image.id, disabled, editor?.cancelKey]);
  useEffect(() => () => cancelPreview(), []);
  // Coalesce both freehand sampling and outline transforms before updating SVG.
  const preview = (draw: () => void) => {
    pendingPreview.current = draw;
    if (previewFrame.current !== null) return;
    const paint = () => { previewFrame.current = null; pendingPreview.current?.(); pendingPreview.current = null; };
    if (typeof requestAnimationFrame === 'function') previewFrame.current = requestAnimationFrame(paint); else paint();
  };
  const point = (event: PointerEvent, bounds: DOMRect) => imagePoint((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
  const waitsForClosure = shape === 'polygon' || shape === 'curve';
  const finishOutline = () => {
    if (disabled || gesture.current) return;
    const next = selectionFromPoints(polygon.current, shape);
    if (next) { commit(next); reset(); }
  };
  const selected = ghost ?? crop;
  const outlines = selectionRegions(selected).map(region => outlineString(selectionOutline(region)));
  const activeRegion = selectionRegions(selected)[index];
  const canAdjust = Boolean(editor && !disabled && !draft.length);
  const removeCurrent = () => {
    if (!canAdjust || gesture.current || index < 0) return;
    setLimit(false); onChange(selectionUnion(regions.filter((_, n) => n !== index)));
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || gesture.current || !surface.current) return;
    const bounds = surface.current.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    event.preventDefault(); event.currentTarget.focus({ preventScroll: true });
    const first = point(event, bounds);
    const data = (event.target as HTMLElement | undefined)?.dataset;
    const editIndex = Number(data?.regionIndex);
    const handle = data?.regionHandle as RegionHandle | undefined;
    const active: Gesture = { id: event.pointerId, bounds, points: [first] };
    if (canAdjust && !event.shiftKey && crop && regions[editIndex] && handle) {
      active.edit = { original: crop, index: editIndex, handle, x: event.clientX, y: event.clientY };
      setSelectedIndex(editIndex);
    } else {
      if (adding && regions.length >= MAX_IMAGE_REGIONS) { setLimit(true); return; }
      if (shape === 'polygon') {
        polygon.current = [...polygon.current, first].slice(0, 256);
        setDraft(polygon.current); editor?.onDrawing(true); return;
      }
    }
    gesture.current = active;
    event.currentTarget.setPointerCapture(event.pointerId); setGhost(null); editor?.onDrawing(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active || event.pointerId !== active.id || disabled) return;
    event.preventDefault();
    const { bounds, edit, points } = active;
    if (edit) {
      const dx = (event.clientX - edit.x) / bounds.width, dy = (event.clientY - edit.y) / bounds.height;
      preview(() => setGhost(adjustRegion(edit.original, edit.index, edit.handle, dx, dy)));
      return;
    }
    const next = point(event, bounds);
    if (shape === 'lasso' || shape === 'curve') {
      const last = points.at(-1)!;
      if (Math.hypot((next.x - last.x) * bounds.width, (next.y - last.y) * bounds.height) >= 2 && points.length + polygon.current.length < 2048) points.push(next);
    } else points[1] = next;
    preview(() => {
      if (shape === 'curve') { setDraft([...polygon.current, ...points]); return; }
      const outline = selectionFromPoints(points, shape), next = outline ? merge(outline) : null;
      setGhost(next); onPreview?.(next);
    });
  };
  const finish = (event: PointerEvent<HTMLDivElement>, cancel = false) => {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    cancelPreview(); gesture.current = null; setGhost(null); onPreview?.(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (cancel || disabled) { setDraft(polygon.current); editor?.onDrawing(Boolean(polygon.current.length)); return; }
    const { edit, bounds } = active;
    editor?.onDrawing(false);
    if (edit) {
      const next = adjustRegion(edit.original, edit.index, edit.handle, (event.clientX - edit.x) / bounds.width, (event.clientY - edit.y) / bounds.height);
      if (next !== edit.original) onChange(next);
      return;
    }
    const end = point(event, bounds), points = [...active.points, end];
    if (shape === 'curve') {
      polygon.current = [...polygon.current, ...points].slice(0, 2048);
      setDraft(polygon.current); editor?.onDrawing(true);
    } else {
      const next = selectionFromPoints(shape === 'lasso' ? points : [active.points[0], end], shape);
      if (next) commit(next);
    }
  };
  const extracting = !editor || editor.mode === 'extract';
  const canvas = <div ref={surface} role="group" tabIndex={0} aria-label={t('在预览上拖动框选区域', 'Drag to select a region on the preview')} className="region-selection-surface oe-checker" style={{ aspectRatio: `${image.width}/${image.height}` }}
      onDoubleClick={event => { if (waitsForClosure) { event.preventDefault(); finishOutline(); } }}
      onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}>
      <img src={image.dataUrl} alt={t('PDF 整页预览，可框选区域', 'PDF page preview with selectable region')} draggable={false}/>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {extracting && <>
          <defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="1" height="1"><rect width="1" height="1" fill="white"/>{outlines.map((points,n) => <polygon key={n} points={points} fill="black" fillRule="evenodd"/>)}</mask></defs>
          {selected && <rect width="1" height="1" fill="#243e4e2e" mask={`url(#${maskId})`}/>}
        </>}
        {outlines.map((points,n) => <polygon key={n} data-region-outline data-region-index={n} data-region-handle="move"
          points={points} fillRule="evenodd" fill={extracting ? 'none' : editor.mode === 'cover' ? '#fff' : '#dc671c33'}
          stroke={editor && n === index ? '#107477' : extracting ? '#456b89' : '#b75621'} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeLinejoin="round"
          className={canAdjust ? 'region-movable' : undefined}/>)}
        {draft.length > 0 && <polyline data-region-outline points={outlineString(draft)} fill="none" stroke="#456b89" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>}
        {shape === 'polygon' && draft.map((p, n) => <line key={n} data-region-vertex x1={p.x} y1={p.y} x2={p.x} y2={p.y} stroke="#9a603d" strokeWidth={4} vectorEffect="non-scaling-stroke" strokeLinecap="round"/>)}
      </svg>
      {canAdjust && activeRegion && (!ghost || gesture.current?.edit) && <div className="region-grips" aria-hidden="true"
        style={{ left: `${activeRegion.x * 100}%`, top: `${activeRegion.y * 100}%`, width: `${activeRegion.width * 100}%`, height: `${activeRegion.height * 100}%` }}>
        {handles.map(handle => <i key={handle} data-region-index={index} data-region-handle={handle}
          style={{ left: handle.includes('w') ? 0 : handle.includes('e') ? '100%' : '50%',
            top: handle.includes('n') ? 0 : handle.includes('s') ? '100%' : '50%', cursor: `${handle}-resize` }}/>)}
      </div>}
    </div>;
  return <div className={`region-selection${zoomable ? ' is-zoomable' : ''}`} onKeyDown={event => {
    if (event.key === 'Escape' && (gesture.current || polygon.current.length)) { event.preventDefault(); event.stopPropagation(); reset(); return; }
    if (event.key === 'Enter' && waitsForClosure && polygon.current.length >= 3 && event.target === surface.current) { event.preventDefault(); finishOutline(); return; }
    if (!canAdjust || event.target !== surface.current || gesture.current || !crop) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault(); event.stopPropagation(); removeCurrent();
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault(); event.stopPropagation();
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const next = adjustRegion(crop, index, 'move', dx / image.width, dy / image.height);
      if (next !== crop) onChange(next);
    }
  }}>
    {(allowMultiple || editor) && <div className="region-selection-controls">
      {allowMultiple && <><label><input type="checkbox" checked={add} disabled={disabled || !!draft.length} onChange={event => { reset(); setAdd(event.target.checked); setLimit(false); }}/>{t('叠加选区', 'Add regions')}</label><span>{regions.length} / {MAX_IMAGE_REGIONS}</span></>}
      {editor ? <>
        <button disabled={!canAdjust || !editor.undo} onClick={editor.undo} title="Ctrl+Z">{t('撤销', 'Undo')}</button>
        <button disabled={!canAdjust || !editor.redo} onClick={editor.redo} title="Ctrl+Y">{t('重做', 'Redo')}</button>
        {allowMultiple && <select aria-label={t('当前选区', 'Active region')} value={index} disabled={!canAdjust || !regions.length}
          onChange={event => { setSelectedIndex(Number(event.target.value)); surface.current?.focus({ preventScroll: true }); }}>
          {!regions.length && <option value={-1}>{t('尚未选择', 'No regions')}</option>}
          {regions.map((_, n) => <option key={n} value={n}>{t(`选区 ${n + 1}`, `Region ${n + 1}`)}</option>)}
        </select>}
        <button disabled={!canAdjust || !crop} onClick={removeCurrent} title="Delete">{t('移除选区', 'Remove region')}</button>
      </> : <button disabled={disabled || !regions.length} onClick={() => { reset(); setLimit(false); onChange(selectionUnion(regions.slice(0, -1))); }}>{t('撤回区域', 'Undo region')}</button>}
      {allowMultiple && <button disabled={disabled || !crop || !!draft.length} onClick={() => { reset(); setLimit(false); onChange(null); }}>{t('清空选区', 'Clear regions')}</button>}
      {limit && regions.length >= MAX_IMAGE_REGIONS && <span role="status">{t('已达 16 区上限，请撤回或清空。', '16-region limit. Undo or clear regions.')}</span>}
    </div>}
    {zoomable ? <PreviewZoom width={image.width} height={image.height} resetKey={image.id} label={t('可缩放的区域选择预览', 'Zoomable region selection preview')} disabled={disabled} onPaperWidth={onPaperWidth}>{canvas}</PreviewZoom> : canvas}
    {waitsForClosure && <div className="region-polygon-actions"><span>{shape === 'curve' ? t('拖画曲线，松手后可继续。按 Enter 闭合。', 'Draw a curve. Release to pause, Enter to close.') : t('依次点击顶点，双击或按 Enter 闭合。', 'Click vertices, then double-click or press Enter to close.')}</span>
      <button disabled={disabled || draft.length < 3} onClick={finishOutline}>{shape === 'curve' ? t('闭合曲线', 'Close curve') : t('闭合选区', 'Close polygon')}</button>
      <button disabled={disabled || !draft.length} onClick={() => {
        polygon.current = shape === 'curve' ? [] : polygon.current.slice(0, -1);
        setDraft(polygon.current); editor?.onDrawing(Boolean(polygon.current.length));
      }}>{shape === 'curve' ? t('清除曲线草稿', 'Clear curve draft') : t('撤回顶点', 'Undo vertex')}</button>
    </div>}
  </div>;
}
