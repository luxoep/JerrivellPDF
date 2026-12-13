// SPDX-License-Identifier: MIT OR Apache-2.0
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cachedPageLayers, cancelledRequest, discardPageLayers, errorMessage, isDesktop, rasterReference, renderPageLayers } from './backend';
import type { RenderedPageLayers, WorkspacePage } from './types';

// Weak references share decoded images between identical source pages/copies;
// the native cache remains the authority and is cleared with the session.
const decodedLayers = new WeakMap<RenderedPageLayers, HTMLImageElement[]>();
const decodingLayers = new WeakMap<RenderedPageLayers, Promise<void>>();

async function decode(dataUrl: string) {
  const image = new Image(); image.src = dataUrl;
  await image.decode();
  return image;
}
function decodeLayers(layers: RenderedPageLayers) {
  if (decodedLayers.has(layers)) return Promise.resolve();
  const pending = decodingLayers.get(layers); if (pending) return pending;
  const request = Promise.all([decode(layers.background.dataUrl), ...layers.foreground.map(layer => decode(layer.image.dataUrl))])
    .then(images => { decodedLayers.set(layers, images); })
    .catch(reason => { discardPageLayers(layers); throw reason; })
    .finally(() => decodingLayers.delete(layers));
  decodingLayers.set(layers, request); return request;
}

type Frame = { page: WorkspacePage; key: string; layers: RenderedPageLayers };

// A workspace id survives a line edit, paper cover, cut and their undo. A
// generated one-page source can have a different document id and page index.
// Never borrow pixels from another sheet, a rotated view or a resized crop.
function sameSheet(previous: WorkspacePage, page: WorkspacePage) {
  if (!page.id || previous.id !== page.id) return false;
  if (previous.documentId !== page.documentId &&
      !previous.documentId.startsWith('generated-') && !page.documentId.startsWith('generated-')) return false;
  if (previous.documentId === page.documentId &&
      (previous.pageIndex !== page.pageIndex || previous.rotation !== page.rotation)) return false;
  const size = (p: WorkspacePage) => p.rotation % 180 ? [p.height, p.width] : [p.width, p.height];
  const [w, h] = size(previous), [nextW, nextH] = size(page);
  return Math.abs(w - nextW) < .01 && Math.abs(h - nextH) < .01;
}

/** Only hand off decoded layer sets. Keep the overlays of the last committed
 * frame with its raster, including while a generated document is loading. */
export function usePageLayers(page: WorkspacePage, width: number, enabled: boolean, thumbnail = false, prefetch = false) {
  const key = JSON.stringify(rasterReference(page));
  const painted = useRef<Frame | null>(null);
  const previous = painted.current && sameSheet(painted.current.page, page) ? painted.current : null;
  const replacing = previous !== null && previous.key !== key;
  // Thumbnails often finish before the reader. They are fine for first paint,
  // but must never interrupt a sharp edit with an intermediate blurry frame.
  const candidate = enabled && isDesktop() ? cachedPageLayers(page, width, !replacing) : undefined;
  const cached = candidate && decodedLayers.has(candidate) ? candidate : undefined;
  const [result, setResult] = useState<{ key: string; layers: RenderedPageLayers } | null>(null);
  const [pending, setPending] = useState(false), [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const sameContent = result?.key === key ? result.layers : null;
  let ready = cached && sameContent ? (cached.background.width > sameContent.background.width ? cached : sameContent) : cached ?? sameContent;
  if (previous?.key === key && (!ready || previous.layers.background.width > ready.background.width)) ready = previous.layers;
  useLayoutEffect(() => {
    if (enabled && ready) painted.current = { page, key, layers: ready };
    else if (!previous || !enabled) painted.current = null;
  }, [enabled, ready, page, key, previous === null]);
  useEffect(() => {
    if (!enabled || !isDesktop()) { setPending(false); if (thumbnail) setResult(null); return; }
    setFailure(null);
    if (ready && ready.background.width >= width) {
      setResult({ key, layers: ready }); setPending(false); return;
    }
    let disposed = false;
    const lease = { cancelled: false };
    setPending(true);
    const timer = window.setTimeout(() => {
      void renderPageLayers(page, width, thumbnail || prefetch, lease).then(async layers => {
        if (disposed) return;
        await decodeLayers(layers);
        if (!disposed) setResult({ key, layers });
      }).catch(reason => {
        if (!disposed && errorMessage(reason) !== cancelledRequest) setFailure({ key, message: errorMessage(reason) });
      }).finally(() => { if (!disposed) setPending(false); });
    }, thumbnail ? 0 : prefetch ? 140 : previous?.key === key ? 90 : 0);
    return () => { disposed = true; lease.cancelled = true; window.clearTimeout(timer); };
  }, [key, width, enabled, thumbnail, prefetch, attempt]);
  const layers = ready ?? previous?.layers ?? null;
  const framePage = ready ? page : previous?.page ?? page;
  return { layers, framePage, error: failure?.key === key ? failure.message : '',
    loading: !ready, refreshing: pending && Boolean(layers), retry: () => setAttempt(value => value + 1) };
}
