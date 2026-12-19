// SPDX-License-Identifier: MIT OR Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Search } from 'lucide-react';
import { translate as t } from '../i18n';
import type { OutlineRow } from '../workspaceDocuments';

const rowHeight = 30;
export function WorkspaceOutline({ rows, active, go }: { rows: OutlineRow[]; active: number; go: (index: number) => void }) {
  const [query, setQuery] = useState('');
  const [folded, setFolded] = useState(new Set<string>());
  const list = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0), [height, setHeight] = useState(900);
  const term = query.trim().toLocaleLowerCase();
  const visible = useMemo(() => {
    let skip = Infinity;
    return rows.flatMap((row, i) => {
      if (term) return row.index != null && row.title.toLocaleLowerCase().includes(term) ? [{ ...row, depth: 0, parent: false }] : [];
      if (row.depth > skip) return [];
      skip = folded.has(row.id) ? row.depth : Infinity;
      return [{ ...row, parent: rows[i + 1]?.depth > row.depth }];
    });
  }, [rows, term, folded]);
  const selected = useMemo(() => {
    let found = -1, best = -1;
    visible.forEach(({ index }, i) => { if (index != null && index <= active && index >= best) { best = index; found = i; } });
    return found;
  }, [visible, active]);
  useEffect(() => {
    const node = list.current!;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (list.current) list.current.scrollTop = 0; }, [term]);
  useEffect(() => {
    const node = list.current;
    if (!term && node && selected >= 0 && (selected * rowHeight < node.scrollTop || (selected + 1) * rowHeight > node.scrollTop + node.clientHeight))
      node.scrollTop = Math.max(0, selected * rowHeight - node.clientHeight / 3);
  }, [selected, term, active]);
  const start = Math.max(0, Math.min(visible.length - 1, Math.floor(top / rowHeight)) - 5);
  const toggle = (id: string) => setFolded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const all = folded.size ? t('全部展开', 'Expand all') : t('全部折叠', 'Collapse all');
  return <section className="bookmarks-panel">
    <div className="bookmarks-tools"><label><Search size={14}/><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('筛选标题', 'Filter headings')}/></label>
      <button className="icon-button small" title={all} aria-label={all} disabled={!!term} onClick={() => setFolded(folded.size ? new Set() : new Set(rows.map(row => row.id)))}>{folded.size ? <ChevronsUpDown size={15}/> : <ChevronsDownUp size={15}/>}</button>
    </div>
    <div className="bookmarks-list" ref={list} onScroll={e => setTop(e.currentTarget.scrollTop)}>
      {!visible.length && <p>{t('未找到标题', 'No matching headings')}</p>}
      <div style={{ height: visible.length * rowHeight, position: 'relative' }}>
        {visible.slice(start, start + Math.ceil(height / rowHeight) + 12).map((row, i) =>
          <div key={row.id} className={'bookmark-row' + (start + i === selected ? ' current' : '')} style={{ top: (start + i) * rowHeight, height: rowHeight, paddingLeft: Math.min(row.depth, 7) * 10 }}>
            {row.parent ? <button className="bookmark-toggle" aria-expanded={!folded.has(row.id)} aria-label={row.title} onClick={() => toggle(row.id)}><ChevronRight size={13}/></button> : <span/>}
            <button className="bookmark-target" aria-current={start + i === selected ? 'location' : undefined} title={row.title} onClick={() => row.index == null ? toggle(row.id) : go(row.index)}>
              <span>{row.title}</span>{row.index != null && <small>{row.index + 1}</small>}
            </button>
          </div>)}
      </div>
    </div>
  </section>;
}
