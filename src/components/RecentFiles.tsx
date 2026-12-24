// SPDX-License-Identifier: MIT OR Apache-2.0
import { useRef, useState } from 'react';
import { Clock3, FileText, RotateCcw, Search, X } from 'lucide-react';
import '../recent-files.css';

export type Visit = { key: string; name: string; detail: string; tag: string; time: number; open: () => void };
type Options = {
  items: Visit[]; english: boolean; cad?: boolean; disabled: boolean; restore?: () => void;
  subtitle: string; clear: () => void; remove: (key: string) => void;
  onToggle?: (open: boolean) => void;
};

export function RecentFiles({ items, english, cad, disabled, restore, subtitle, clear, remove, onToggle }: Options) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState(false);
  const t = (zh: string, en: string) => english ? en : zh;
  const title = t('最近访问', 'Recent files');
  const filtered = items.filter(v => (v.name + ' ' + v.detail + ' ' + v.tag).toLowerCase().includes(query.trim().toLowerCase()));
  const act = (callback: () => void) => {
    dialog.current?.close();
    onToggle?.(false);
    callback();
  };
  return <>
    <button type="button" className={cad ? 'cad-button visit-trigger' : 'rail-button visit-trigger'}
      title={title} aria-label={title} aria-haspopup="dialog" disabled={disabled}
      onClick={() => { setConfirm(false); setQuery(''); dialog.current?.showModal(); onToggle?.(true); }}>
      <Clock3 size={cad ? 15 : 18}/><span>{t('最近', 'Recent')}</span>
    </button>
    <dialog ref={dialog} className="visit-dialog" aria-label={title} onClose={() => onToggle?.(false)}
      onKeyDown={event => event.stopPropagation()} onClick={event => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}>
      <section>
        <header><strong>{title}</strong><small>{items.length}</small>
          <button type="button" aria-label={t('关闭', 'Close')} onClick={() => dialog.current?.close()}><X size={18}/></button>
        </header>
        <div className="visit-resume">
          <button type="button" disabled={!restore} onClick={() => restore && act(restore)}><RotateCcw size={15}/>
            {t('恢复上次工作区', 'Restore last workspace')}</button><span>{subtitle}</span>
        </div>
        <label className="visit-search"><Search size={15}/><input placeholder={t('查找文件名或路径', 'Find a file or folder')}
          aria-label={t('查找最近文件', 'Search recent files')} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="visit-list">
          {filtered.map(item => <div key={item.key} className="visit-item">
            <button type="button" title={item.detail} onClick={() => act(item.open)}>
              <FileText size={17}/><span><b>{item.name}</b><small>{item.detail}</small></span>
              <span className="visit-meta">{item.tag}<small>{new Date(item.time).toLocaleString(english ? 'en-US' : 'zh-CN',
                { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span>
            </button>
            <button type="button" aria-label={t('移除记录', 'Remove entry') + ' ' + item.name}
              title={t('仅移除记录', 'Remove from history')} onClick={() => remove(item.key)}><X size={14}/></button>
          </div>)}
          {!filtered.length && <p>{items.length ? t('没有匹配的文件', 'No matching files') : t('暂无最近访问记录', 'No recent files yet')}</p>}
        </div>
        <footer><small>{t('记录仅保存在本机，清除记录不删除文件。', 'History stays on this device. Clearing it keeps your files.')}</small>
          {confirm && <button type="button" onClick={() => setConfirm(false)}>{t('取消','Cancel')}</button>}
          <button type="button" disabled={!items.length && !restore} onClick={() => {
            if (!confirm) setConfirm(true);
            else { clear(); setConfirm(false); }
          }}>{confirm ? t('确认清除', 'Confirm') : t('清除记录', 'Clear history')}</button>
        </footer>
      </section>
    </dialog>
  </>;
}
