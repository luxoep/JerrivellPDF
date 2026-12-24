// SPDX-License-Identifier: MIT OR Apache-2.0
import type { DocumentTab, WorkspaceSnapshot } from './documentTabs';
import { normalizedDocumentPath as key } from './documentTabs';
import type { ReaderSplit } from './readerSplit';
import type { ViewerZoom } from './viewerGeometry';

export type Reading = { path: string; page: number; zoom: ViewerZoom; time: number };
export type PdfSession = { files: Reading[]; active: string; split?: ReaderSplit };
export type PdfHistory = { recent: Reading[]; session?: PdfSession };
export type CadVisit = {
  time: number; scope: 'all' | 'actionItems';
} & (
  { mode: 'conversion'; source: string; target: string; category: string; filter: string } |
  { mode: 'history'; path: string; drawingToken: string; baselineVersion: number | null;
    targetVersion: number | 'localDraft' | null; filter: string }
);
export const pdfKey = 'jerrivell.pdf.recent.v1';
export const cadKey = 'jerrivell.cad.recent.v1';
const validPath = (path: unknown, extension: RegExp): path is string =>
  typeof path === 'string' && path.length < 32768 && /^(?:[a-z]:[\\/]|\\\\)/i.test(path) &&
  !/[\x00-\x1f]/.test(path) && extension.test(path);
const validDate = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000;
const version = (n: unknown) => n === null || (typeof n === 'number' && Number.isSafeInteger(n) && n > 0);
const reading = (v: Reading) => v && validPath(v.path, /\.(pdf|jvp)$/i) && validDate(v.time) &&
  Number.isInteger(v.page) && v.page >= 0 && v.page < 5000 && (v.zoom === 'fit' || v.zoom === 'page' ||
  (typeof v.zoom === 'number' && v.zoom > 0 && v.zoom <= 10) ||
  (typeof v.zoom === 'object' && v.zoom && Number.isFinite(v.zoom.fitPercent) && v.zoom.fitPercent >= 25 && v.zoom.fitPercent <= 400));
const drawing = (path: unknown) => validPath(path, /\.slddrw$/i);
const cadVisit = (v: CadVisit) => v && validDate(v.time) && ['all','actionItems'].includes(v.scope) &&
  (v.mode === 'conversion' ? drawing(v.source) && drawing(v.target) && key(v.source) !== key(v.target)
    : v.mode === 'history' && drawing(v.path) && typeof v.drawingToken === 'string' && !!v.drawingToken &&
      version(v.baselineVersion) && (v.targetVersion === 'localDraft' || version(v.targetVersion)));

export function readPdfHistory(): PdfHistory {
  try {
    const h = JSON.parse(localStorage.getItem(pdfKey) ?? '{}') as PdfHistory;
    const recent = Array.isArray(h.recent) ? h.recent.filter(reading).slice(0,32) : [];
    const s = h.session;
    if (s && Array.isArray(s.files) && s.files.length && s.files.length <= 32 &&
        s.files.every(reading) && s.files.some(f => f.path === s.active)) {
      const split = s.split && ['left-right','top-bottom'].includes(s.split.direction) &&
        Array.isArray(s.split.tabs) && s.split.tabs.length === 2 && s.split.tabs.includes(s.active) &&
        s.split.tabs.every(path => s.files.some(f => f.path === path)) ? s.split : undefined;
      return { recent, session: { files: s.files, active: s.active, split } };
    }
    return { recent };
  } catch { return { recent: [] }; }
}

export function readCadHistory(): CadVisit[] {
  try { return (JSON.parse(localStorage.getItem(cadKey) ?? '[]') as CadVisit[]).filter(cadVisit).slice(0,24); }
  catch { return []; }
}

export function persistHistory(name: string, data: PdfHistory | CadVisit[]) {
  try { localStorage.setItem(name, JSON.stringify(data)); } catch { /* Reading still works without storage. */ }
}

export function cadId(v: CadVisit) {
  return v.mode === 'conversion' ? key(v.source) + '|' + key(v.target) :
    [key(v.path), v.baselineVersion, v.targetVersion].join('|');
}

export function captureSession(tabs: DocumentTab[], activeId: string, current: WorkspaceSnapshot,
  layout: ReaderSplit | null): PdfSession | undefined {
  const files = tabs.map(tab => {
    const snap = tab.id === activeId ? current : tab.snapshot;
    const pages = snap.history.entries[snap.history.cursor];
    return { path: snap.projectPath || tab.path, zoom: snap.zoom, time: Date.now(),
      page: Math.max(0, pages.findIndex(p => p.id === snap.activeId)) };
  });
  const pathOf = (id: string) => files[tabs.findIndex(t => t.id === id)]?.path;
  const active = pathOf(activeId);
  if (!active || !files.every(reading)) return;
  const split: ReaderSplit | undefined = layout && layout.tabs.every(id => pathOf(id))
    ? { direction: layout.direction, tabs: [pathOf(layout.tabs[0]), pathOf(layout.tabs[1])] } : undefined;
  return { files, active, split };
}

export function rememberPdf(h: PdfHistory, session: PdfSession): PdfHistory {
  const active = session.files.find(f => f.path === session.active)!;
  const recent = [active, ...h.recent.filter(f => key(f.path) !== key(active.path)).map(f => {
    const saved = session.files.find(v => key(v.path) === key(f.path));
    return saved ? { ...saved, time: f.time } : f;
  })];
  for (const f of session.files) if (!recent.some(v => key(v.path) === key(f.path))) recent.push(f);
  return { session, recent: recent.slice(0,32) };
}

export function resumePage(snapshot: WorkspaceSnapshot, position: Reading): WorkspaceSnapshot {
  const pages = snapshot.history.entries[snapshot.history.cursor];
  return { ...snapshot, zoom: position.zoom, activeId: pages[Math.min(position.page, pages.length - 1)]?.id ?? snapshot.activeId };
}
