// SPDX-License-Identifier: MIT OR Apache-2.0
import { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, FileText, History, RotateCcw, Trash2, X } from 'lucide-react';
import { translate as t } from '../i18n';
import type { RecentItem, WorkspaceHistory } from '../useWorkspaceHistory';

export function RecentDocuments({ history, reopen, last, disabled, report, close }: {
  history: WorkspaceHistory; reopen: (row: RecentItem) => void; last?: RecentItem; disabled: boolean;
  report: (error: unknown) => void; close?: () => void;
}) {
  const root = useRef<HTMLElement>(null);
  const dialog = Boolean(close);
  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement;
    root.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [dialog]);
  const [pending, setPending] = useState(''), [removing, setRemoving] = useState(false);
  const [filter, setFilter] = useState('');
  const rows = history.entries.filter(row => row.name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const remove = async (row?: RecentItem) => {
    if (row?.draft && pending !== row.key) { setPending(row.key); return; }
    setRemoving(true);
    try { await history.forget(row); setPending(''); } catch (e) { report(e); } finally { setRemoving(false); }
  };
  return <section className="recent-panel" ref={root} tabIndex={dialog ? -1 : undefined} onKeyDown={event => {
      if (!dialog || event.key !== 'Tab') return;
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled');
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
    <header><History size={18}/><h2 id="recent-title">{t('最近打开', 'Recent files')}</h2>
      {last && <button className="recent-reopen" title={last.name + ' · Ctrl+Shift+T'} disabled={disabled || removing} onClick={() => reopen(last)}><RotateCcw size={13}/>{t('恢复上次关闭', 'Reopen closed')}</button>}
      {close && <button className="icon-button small" aria-label={t('关闭', 'Close')} onClick={close}><X size={16}/></button>}
    </header>
    {history.entries.length > 5 && <input type="search" className="text-input" placeholder={t('按文件名筛选', 'Filter by file name')} value={filter} onChange={event => setFilter(event.target.value)}/>}
    <div className="recent-list">
      {!rows.length && <div className="recent-empty"><FileText size={30}/><strong>{filter ? t('未找到文件', 'No matching files') : t('从上次阅读的位置继续', 'Pick up where you left off')}</strong>
        <span>{filter ? t('请尝试其他文件名', 'Try another name') : t('关闭时可选择保留可编辑草稿。', 'Keep an editable draft when closing a tab.')}</span><kbd>Ctrl + Shift + T</kbd></div>}
      {rows.map(row => <div className="recent-row" key={row.key}>
        {pending === row.key ? <><span>{t('永久删除这份草稿？', 'Permanently delete this draft?')}</span>
          <button disabled={removing} onClick={() => void remove(row)}>{t('删除草稿', 'Delete draft')}</button><button onClick={() => setPending('')}>{t('取消', 'Cancel')}</button></> :
          <><button className="recent-file" disabled={disabled || removing} onClick={() => reopen(row)} title={row.path || row.name}>
            {row.draft ? <ArchiveRestore size={17}/> : <FileText size={17}/>}
            <span><strong>{row.name}</strong><small>{row.draft ? t('可编辑草稿', 'Editable draft') : row.path?.toLowerCase().endsWith('.jvp') ? 'JVP' : 'PDF'} · {t('第 ' + row.page + ' 页', 'Page ' + row.page)}</small></span>
            <time>{new Date(row.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
          </button><button className="icon-button small" title={row.draft ? t('删除草稿', 'Delete draft') : t('移除记录', 'Forget file')} disabled={removing} onClick={() => void remove(row)}>{row.draft ? <Trash2 size={13}/> : <X size={13}/>}</button></>}
      </div>)}
    </div>
    <footer><div><label><input type="checkbox" checked={history.enabled} disabled={removing} onChange={e => { try { history.configure(e.target.checked); } catch (error) { report(error); } }}/>{t('记住本机路径和阅读位置', 'Remember local paths and positions')}</label>
      <button disabled={!history.entries.some(item => !item.draft) || removing} onClick={() => void remove()}>{t('清空记录', 'Clear history')}</button></div>
      <small>{t('关闭记录会清空路径。草稿含文档内容，需单独删除。', 'Turning history off clears paths. Drafts contain files and are deleted separately.')}</small>
    </footer>
  </section>;
}
