// SPDX-License-Identifier: MIT OR Apache-2.0
import { useCallback, useRef, useState } from 'react';
import { backend } from './backend';
import { validateEditableWorkspace } from './editableProject';
import { projectPages } from './workspaceDocuments';
import { normalizedDocumentPath, type DocumentTab, type WorkspaceSnapshot } from './documentTabs';
import type { ViewerZoom, ViewAnchor } from './viewerGeometry';

export type RecentItem = {
  key: string; name: string; path?: string; draft?: string; page: number; zoom: ViewerZoom;
  anchor?: Omit<ViewAnchor, 'id'>; at: number; closed: boolean;
};
const storageKey = 'jerrivell.recent.v1';
const privacyKey = 'jerrivell.rememberPaths';
const isPath = (path: string) => typeof path === 'string' && /^[a-z]:\/[^:*?"<>|\x00-\x1f]+\.(pdf|jvp)$/i.test(normalizedDocumentPath(path));
function validItem(item: RecentItem): boolean {
  return !!item && typeof item.name === 'string' && Number.isFinite(item.at)
    && Number.isInteger(item.page) && item.page >= 1 && item.page <= 5000
    && (item.draft ? /^[a-f0-9]{32}$/.test(item.draft) && item.key === item.draft && !item.path
      : !!item.path && isPath(item.path) && item.key === normalizedDocumentPath(item.path));
}
function readHistory(): RecentItem[] {
  try {
    const data = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(data)) return data.filter(validItem).slice(0, 32);
  } catch { /* Storage may be unavailable. */ }
  return [];
}
export function resumeReading(snapshot: WorkspaceSnapshot, item?: RecentItem) {
  if (!item) return;
  const pages = snapshot.history.entries[snapshot.history.cursor];
  const page = pages[Math.min(item.page, pages.length) - 1];
  if (!page) return;
  snapshot.activeId = page.id;
  const z = item.zoom;
  if (z === 'fit' || z === 'page' || (typeof z === 'number' && z >= 25 && z <= 400)
    || (z && typeof z === 'object' && Number.isFinite(z.fitPercent) && z.fitPercent >= 25 && z.fitPercent <= 400)) snapshot.zoom = z;
  const a = item.anchor;
  if (a && [a.x, a.y, a.viewportX, a.viewportY].every(v => Number.isFinite(v) && Math.abs(v) < 65536))
    snapshot.view = { atStart: false, anchor: { id: page.id, x: a.x, y: a.y, viewportX: a.viewportX, viewportY: a.viewportY } };
}
function position(snapshot: WorkspaceSnapshot) {
  const pages = snapshot.history.entries[snapshot.history.cursor];
  const a = snapshot.view?.anchor;
  const index = pages.findIndex(page => page.id === (a?.id ?? snapshot.activeId));
  const anchor = a && index >= 0 && !snapshot.view?.atStart ? { x: a.x, y: a.y, viewportX: a.viewportX, viewportY: a.viewportY } : undefined;
  return { zoom: snapshot.zoom, page: Math.max(0, index) + 1, anchor, at: Date.now() };
}
export function useWorkspaceHistory() {
  const [entries, setEntries] = useState(readHistory), current = useRef(entries);
  const [enabled, setEnabled] = useState(() => {
    try { return window.localStorage.getItem(privacyKey) !== '0'; } catch { return false; }
  });
  const allow = useRef(enabled);
  const persist = useCallback((next: RecentItem[]) => {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    current.current = next; setEntries(next);
  }, []);
  const remember = useCallback((tab: DocumentTab, closed: boolean) => {
    const s = tab.snapshot;
    if (!allow.current || s.sources.some(source => source.protected)) return;
    const path = s.projectPath || s.savedPath || tab.path;
    if (!isPath(path)) return;
    const key = normalizedDocumentPath(path);
    const item = { key, path, name: path.split(/[\\/]/).pop()!, closed, ...position(s) };
    let files = 0;
    try { persist([item, ...current.current.filter(row => row.key !== key && (row.draft || ++files < 16))]); }
    catch { /* Metadata failure must never block a normal file close. */ }
  }, [persist]);
  const configure = useCallback((value: boolean) => {
    window.localStorage.setItem(privacyKey, value ? '1' : '0');
    allow.current = value; setEnabled(value);
    if (!value) persist(current.current.filter(item => item.draft));
  }, [persist]);
  const forget = useCallback(async (item?: RecentItem) => {
    if (item?.draft) await backend('recovery_project', { action: 'forget', key: item.draft }, 3);
    persist(current.current.filter(row => item ? row.key !== item.key : !!row.draft));
  }, [persist]);
  const keepDraft = useCallback(async (tab: DocumentTab) => {
    const s = tab.snapshot;
    if (s.sources.some(source => source.protected) || current.current.filter(row => row.draft).length >= 12) return false;
    const pages = validateEditableWorkspace(projectPages(s.history.entries[s.history.cursor]));
    const key = crypto.randomUUID().replace(/-/g, '');
    const row = { key, draft: key, name: s.title, closed: true, ...position(s) };
    // Check metadata storage before creating a file. A failed save must keep the tab open.
    persist(current.current);
    await backend('recovery_project', { action: 'save', key, pages, title: s.title }, 3);
    try { persist([row, ...current.current]); }
    catch (error) { await backend('recovery_project', { action: 'forget', key }, 3); throw error; }
    return true;
  }, [persist]);
  return { entries, current, enabled, remember, configure, forget, keepDraft };
}
export type WorkspaceHistory = ReturnType<typeof useWorkspaceHistory>;
