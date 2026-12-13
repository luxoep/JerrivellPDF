// SPDX-License-Identifier: MIT OR Apache-2.0
import type { WorkspacePage } from './types';

export interface WorkspaceDocument { id: string; name: string; pages: number; firstPageId: string }
/** Derive from the current history entry so imports, copies, deletion and undo stay live. */
export function workspaceDocuments(pages: WorkspacePage[]): WorkspaceDocument[] {
  const documents = new Map<string, WorkspaceDocument>();
  for (const page of pages) {
    const id = workspaceDocumentId(page);
    const existing = documents.get(id);
    if (existing) existing.pages++;
    else documents.set(id, { id, name: page.sourceName, pages: 1, firstPageId: page.id });
  }
  return [...documents.values()];
}

export function workspaceDocumentId(page: WorkspacePage): string {
  return page.sourceDocumentId ?? page.documentId;
}

export function sourcePosition(page: WorkspacePage) {
  return { sourceDocumentId: workspaceDocumentId(page), sourcePageIndex: page.sourcePageIndex ?? page.pageIndex };
}

// JVP v1 accepts a strict page schema but its page IDs are opaque and local to
// the archive. Use short, unique IDs for members of replaced groups only.
// No runtime source IDs or paths are saved here, and older builds can open it.
export function projectPages(pages: WorkspacePage[]): WorkspacePage[] {
  const groups = new Map<string, number>();
  for (const { sourceDocumentId: id } of pages) {
    if (id && !groups.has(id)) groups.set(id, groups.size);
  }
  return pages.map((page, index) => {
    const group = groups.get(workspaceDocumentId(page));
    if (group === undefined) return page;
    const { sourceDocumentId, sourcePageIndex, ...stored } = page;
    return { ...stored, id: ['jv-src1', group, sourcePageIndex ?? page.pageIndex, index].join('-') };
  });
}

export function restoreWorkspacePages(pages: WorkspacePage[], nextId: () => string): WorkspacePage[] {
  const groups = new Map<string, string>();
  return pages.map(page => {
    const id = nextId();
    const match = /^jv-src1-([0-9]{1,4})-([0-9]{1,4})-[0-9]{1,4}$/.exec(page.id);
    if (!match || Number(match[1]) >= 5000 || Number(match[2]) >= 5000) return { ...page, id };
    // These groups are UI-only. Always render and export from the remapped
    // documentId/pageIndex validated by the native project loader.
    const key = match[1] + '-' + page.sourceName;
    if (!groups.has(key)) groups.set(key, 'group-' + id);
    return { ...page, id, sourceDocumentId: groups.get(key), sourcePageIndex: Number(match[2]) };
  });
}
