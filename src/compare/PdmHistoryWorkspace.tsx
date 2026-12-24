// SPDX-License-Identifier: MIT OR Apache-2.0
import { useMemo, useRef, useState } from 'react';
import { CadValue } from './CadValue';
import type { ReactNode, RefObject } from 'react';
import { ChevronLeft, ChevronRight, ClipboardCheck, FolderOpen, History, PanelRightClose, PanelRightOpen, RefreshCw, X } from 'lucide-react';

type Language = 'zh-CN' | 'en-US';
type Translate = (zh: string, en: string) => string;
type PdmVersion = {
  number: number;
  checkedInAt?: string | null;
  revisionLabel?: string | null;
  workflowState?: string | null;
};
export type PdmHistory = {
  vaultName: string;
  fileName: string;
  drawingToken: string;
  currentVersion: number;
  localVersion?: number;
  localVersionObsolete: boolean;
  checkedOut: boolean;
  canUseLocalDraft: boolean;
  versions: PdmVersion[];
};
export type PdmJobKind = 'pdm_history' | 'pdm_compare';
export type PdmTarget = number | 'localDraft';
export type PdmSelection = { baselineVersion: number | null; targetVersion: PdmTarget | null };
type PdmStatus = 'added' | 'removed' | 'changed' | 'review' | 'unchanged';
type Filter = PdmStatus | 'changes' | 'all';
type PdmRow = {
  id: number;
  status: PdmStatus;
  kind: string;
  name: string;
  nameEn?: string;
  location: string;
  before: string;
  after: string;
  reason?: string;
  reasonEn?: string;
};
export type PdmComparison = {
  vaultName: string;
  fileName: string;
  baselineVersion: number;
  targetVersion?: number;
  targetKind: 'archived' | 'localDraft';
  solidWorksVersion: string;
  baselineHash: string;
  targetHash: string;
  rows: PdmRow[];
  warnings?: string[];
  warningsEn?: string[];
};

const statusNames: Record<PdmStatus, [string, string]> = {
  added: ['新增', 'Added'],
  removed: ['删除', 'Removed'],
  changed: ['修改', 'Changed'],
  review: ['待确认', 'Needs review'],
  unchanged: ['未变化', 'Unchanged'],
};
const statuses = Object.keys(statusNames) as PdmStatus[];
const kindNames: Record<string, [string, string]> = {
  dimension: ['尺寸', 'Dimension'], angle: ['角度', 'Angle'],
  geometricTolerance: ['形位公差', 'GD&T'], roughness: ['粗糙度', 'Roughness'],
  thread: ['螺纹孔', 'Threaded hole'], mixedText: ['文字标注', 'Text annotation'],
  note: ['说明', 'Note'], mass: ['重量', 'Weight'], area: ['面积', 'Area'],
};
const pageSize = 100;
const valueText = (value?: string) => value?.trim() || '—';
const versionName = (version: number) => `V${version}`;
const newestFirst = (versions: PdmVersion[]) => [...versions].sort((left, right) => right.number - left.number);

export function previousPdmVersion(history: PdmHistory, target: PdmTarget | null): number | null {
  if (target === null) return null;
  return newestFirst(history.versions).find(version => target === 'localDraft'
    ? version.number <= history.currentVersion
    : version.number < target)?.number ?? null;
}

export function defaultPdmSelection(history: PdmHistory): PdmSelection {
  const targetVersion = newestFirst(history.versions).at(0)?.number ?? null;
  return { baselineVersion: previousPdmVersion(history, targetVersion), targetVersion };
}

export function canComparePdm(history: PdmHistory | null, selection: PdmSelection): boolean {
  if (!history || selection.baselineVersion === null || selection.targetVersion === null) return false;
  return history.versions.some(version => version.number === selection.baselineVersion) && (selection.targetVersion === 'localDraft'
    ? history.canUseLocalDraft
    : selection.baselineVersion !== selection.targetVersion && history.versions.some(version => version.number === selection.targetVersion));
}

function versionLabel(version: PdmVersion, language: Language, tr: Translate) {
  const checkedIn = version.checkedInAt ? new Date(version.checkedInAt) : null;
  const date = checkedIn && !Number.isNaN(checkedIn.valueOf()) ? new Intl.DateTimeFormat(language, {
    dateStyle: 'short', timeStyle: 'short',
  }).format(checkedIn) : '';
  return [versionName(version.number), version.revisionLabel ? tr('修订 ', 'Rev ') + version.revisionLabel : '',
    version.workflowState, date].filter(Boolean).join(' · ');
}

type ControlsProps = {
  language: Language;
  tr: Translate;
  path: string;
  history: PdmHistory | null;
  selection: PdmSelection;
  ready: boolean;
  disabled: boolean;
  activeKind: PdmJobKind | null;
  cancelling: boolean;
  dragging: boolean;
  slotRef: RefObject<HTMLButtonElement | null>;
  exportControls: ReactNode;
  onSelectFile: () => void;
  onRefresh: () => void;
  onBaseline: (version: number | null) => void;
  onTarget: (version: PdmTarget | null) => void;
  onCompare: () => void;
  onCancel: () => void;
};

export function PdmVersionControls({ language, tr, path, history, selection, ready, disabled, activeKind, cancelling,
  dragging, slotRef, exportControls, onSelectFile, onRefresh, onBaseline, onTarget, onCompare, onCancel }: ControlsProps) {
  const versions = newestFirst(history?.versions ?? []);
  const displayedName = path.split(/[/\\]/).at(-1);
  const canSelectVersions = !disabled && versions.length > 0;

  return <section className="cad-pdm-controls-region" aria-label={tr('PDM 图纸与版本', 'PDM drawing and versions')}>
    <div className="cad-pdm-workbar">
      <button type="button" className="cad-file-slot cad-pdm-file-slot" ref={slotRef} data-dragging={dragging}
        aria-label={tr('选择 PDM 工程图', 'Choose PDM drawing')} disabled={!ready || disabled} onClick={onSelectFile}>
        <span className="cad-file-icon" aria-hidden="true"><History size={16} /></span>
        <span className="cad-file-info"><strong>{tr('PDM 工程图', 'PDM drawing')}</strong>
          <span className="cad-file-name" title={path || undefined}>{displayedName || tr('选择或拖入 .SLDDRW', 'Choose or drop a .SLDDRW')}</span>
        </span>
        <FolderOpen size={16} className="cad-file-browse" aria-hidden="true" />
      </button>

      <label className="cad-pdm-version-select"><span>{tr('基准版本', 'Baseline version')}</span>
        <select className="cad-pdm-baseline" value={selection.baselineVersion ?? ''} disabled={!canSelectVersions}
          onChange={event => onBaseline(event.target.value ? Number(event.target.value) : null)}>
          <option value="">{tr('选择版本', 'Choose a version')}</option>
          {versions.map(version => <option key={version.number} value={version.number} disabled={version.number === selection.targetVersion}>
            {versionLabel(version, language, tr)}
          </option>)}
        </select>
      </label>

      <label className="cad-pdm-version-select"><span>{tr('目标版本', 'Target version')}</span>
        <select className="cad-pdm-target" value={selection.targetVersion ?? ''} disabled={!canSelectVersions}
          onChange={event => onTarget(event.target.value === 'localDraft' ? 'localDraft' : event.target.value ? Number(event.target.value) : null)}>
          <option value="">{tr('选择版本', 'Choose a version')}</option>
          {history?.canUseLocalDraft && <option value="localDraft">{tr('本地已保存草稿', 'Saved local draft')}</option>}
          {versions.map(version => <option key={version.number} value={version.number}>
            {versionLabel(version, language, tr)}
          </option>)}
        </select>
      </label>

      <div className="cad-pdm-actions">
        <button type="button" className="cad-button cad-pdm-refresh" disabled={!ready || !path || disabled} onClick={onRefresh}>
          <RefreshCw size={15} aria-hidden="true" />{tr('刷新历史', 'Refresh history')}
        </button>
        {activeKind ? <button type="button" className="cad-button cad-button-primary cad-pdm-cancel" disabled={cancelling} onClick={onCancel}>
          <X size={16} aria-hidden="true" />{cancelling ? tr('正在取消…', 'Cancelling…') : activeKind === 'pdm_history' ?
            tr('取消读取', 'Cancel loading') : tr('取消对比', 'Cancel comparison')}
        </button> : <button type="button" className="cad-button cad-button-primary cad-pdm-compare"
          disabled={!ready || disabled || !canComparePdm(history, selection)} onClick={onCompare}>
          <ClipboardCheck size={16} aria-hidden="true" />{tr('比较版本', 'Compare versions')}
        </button>}
      </div>
    </div>
    <div className="cad-pdm-output-row">
      {history && <div className="cad-pdm-history-status" role="status">
        <strong>{tr('已读取 PDM 历史', 'PDM history loaded')}</strong>
        <span className="cad-pdm-vault">{history.vaultName}</span>
        <span>{tr('库中最新', 'Latest in vault')} {versionName(history.currentVersion)}</span>
        <span>{tr('本机缓存', 'Local cache')} {history.localVersion && history.localVersion > 0 ? versionName(history.localVersion) : '—'}
          {history.localVersionObsolete && <> · {tr('已过期', 'Obsolete')}</>}
        </span>
        {history.checkedOut && <span>{tr('已签出', 'Checked out')}</span>}
      </div>}
      {exportControls}
    </div>
  </section>;
}

type ResultsProps = { tr: Translate; language: Language; path: string; report: PdmComparison | null; filter: string; onFilter: (value: string) => void };

export function PdmVersionResults({ tr, language, path, report, filter: savedFilter, onFilter: setFilter }: ResultsProps) {
  const filter = (['changes', 'all', ...statuses].includes(savedFilter) ? savedFilter : 'changes') as Filter;
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const tableScroll = useRef<HTMLDivElement>(null);
  const evidenceToggle = useRef<HTMLButtonElement>(null);
  const statusLabel = (value: PdmStatus) => tr(...statusNames[value]);
  const kindLabel = (value: string) => Object.hasOwn(kindNames, value) ? tr(...kindNames[value]) : value;
  const counts = useMemo(() => {
    const totals: Record<PdmStatus, number> = { added: 0, removed: 0, changed: 0, review: 0, unchanged: 0 };
    for (const row of report?.rows ?? []) totals[row.status]++;
    return totals;
  }, [report]);
  const visibleRows = useMemo(() => (report?.rows ?? []).filter(row => filter === 'all' ||
    (filter === 'changes' ? row.status !== 'unchanged' : row.status === filter)), [filter, report]);
  const pageCount = Math.ceil(visibleRows.length / pageSize);
  const pageRows = visibleRows.slice(page * pageSize, (page + 1) * pageSize);
  const shown = pageRows.find(row => row.id === selected) ?? pageRows.at(0);
  const warnings = language === 'en-US' && report?.warningsEn ? report.warningsEn : report?.warnings ?? [];
  const baselineLabel = report ? versionName(report.baselineVersion) : tr('基准版本', 'Baseline');
  const targetLabel = report?.targetKind === 'localDraft' ? tr('本地已保存草稿', 'Saved local draft') :
    report?.targetVersion !== undefined ? versionName(report.targetVersion) : tr('目标版本', 'Target');
  const selectTitle = (row: PdmRow) => language === 'en-US' ? row.nameEn ?? row.name : row.name;
  const changePage = (next: number) => {
    setPage(next);
    tableScroll.current?.scrollTo({ top: 0 });
  };
  const changeFilter = (next: Filter) => {
    setFilter(next);
    changePage(0);
  };
  const closeEvidence = () => {
    setEvidenceOpen(false);
    evidenceToggle.current?.focus();
  };
  let emptyText = path ? tr('选择两个版本后开始对比。', 'Choose two versions, then compare.') :
    tr('先选择一份 PDM 工程图。', 'Choose a PDM drawing to get started.');
  if (report) {
    if (!report.rows.length) emptyText = tr('本次没有可比较的图面项目。', 'There are no comparable drawing items in this report.');
    else if (filter === 'changes') emptyText = warnings.length ?
      tr('可比较项目中没有变化，请查看读图提示。', 'No changes in comparable items. Check the drawing read notices.') :
      tr('可比较项目中没有变化。', 'No changes in comparable drawing items.');
    else emptyText = tr('当前筛选条件下没有结果。', 'No results match the current filter.');
  }

  return <>
    {warnings.length > 0 && <details className="cad-notice cad-warning cad-drawing-warnings">
      <summary>{tr(`读图提示（${warnings.length}）`, `Drawing read notices (${warnings.length})`)}</summary>
      <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
    </details>}
    <section className="cad-panel cad-results cad-pdm-results" aria-labelledby="cad-pdm-results-heading">
      <div className="cad-panel-bar">
        <div className="cad-result-summary">
          <h2 id="cad-pdm-results-heading" title={tr('核对详图中可读取的尺寸、公差和说明。', 'Compares dimensions, tolerances and notes readable in Detailing Mode.')}>
            {tr('版本差异', 'Version differences')}
          </h2>
          <div className="cad-metrics" role="group" aria-label={tr('差异统计', 'Difference totals')}>
            {statuses.map(status => <button key={status} type="button" disabled={!report}
              className={`cad-metric cad-pdm-${status}`} aria-pressed={filter === status}
              onClick={() => changeFilter(filter === status ? 'changes' : status)}>
              <span>{statusLabel(status)}</span><strong>{report ? counts[status] : '—'}</strong>
            </button>)}
          </div>
        </div>
        <div className="cad-filters">
          <select value={filter} disabled={!report} aria-label={tr('筛选版本差异', 'Filter version differences')}
            onChange={event => changeFilter(event.target.value as Filter)}>
            <option value="changes">{tr('变化及待确认', 'Changes and review items')}</option>
            <option value="all">{tr('全部项目', 'All items')}</option>
            {statuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
          </select>
          <button type="button" className="cad-button cad-evidence-toggle" ref={evidenceToggle} disabled={!report}
            aria-pressed={evidenceOpen} aria-controls={evidenceOpen ? 'cad-pdm-evidence' : undefined}
            onClick={() => setEvidenceOpen(value => !value)}>
            {evidenceOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
            {tr('差异详情', 'Details')}
          </button>
        </div>
      </div>
      <div className="cad-results-layout" data-evidence={evidenceOpen}
        onKeyDown={event => {
          if (evidenceOpen && event.key === 'Escape') {
            event.stopPropagation();
            closeEvidence();
          }
        }}>
        <div className="cad-table-scroll" ref={tableScroll} role="region" aria-label={tr('图面差异', 'Drawing differences')} tabIndex={0}>
          <table className="cad-table cad-pdm-table">
            <colgroup><col className="cad-status-col" /><col className="cad-pdm-item-col" /><col /><col /></colgroup>
            <thead><tr>
              <th scope="col">{tr('变化', 'Change')}</th><th scope="col">{tr('图面项目', 'Drawing item')}</th>
              <th scope="col">{baselineLabel}</th><th scope="col">{targetLabel}</th>
            </tr></thead>
            <tbody>{pageRows.map(row => <tr key={row.id} data-selected={evidenceOpen && shown?.id === row.id}
              onClick={() => { setSelected(row.id); setEvidenceOpen(true); }}>
              <td><span className={`cad-status cad-pdm-${row.status}`}>{statusLabel(row.status)}</span></td>
              <td><button type="button" className="cad-row-button" aria-current={evidenceOpen && shown?.id === row.id ? 'true' : undefined}>
                <strong>{selectTitle(row)}</strong><small>{[kindLabel(row.kind), row.location].filter(Boolean).join(' · ')}</small>
              </button></td>
                <td><CadValue value={row.before} kind={row.kind} english={language === 'en-US'}/></td>
                <td><CadValue value={row.after} kind={row.kind} english={language === 'en-US'} peer={row.before}/></td>
            </tr>)}</tbody>
          </table>
          {!pageRows.length && <div className="cad-empty"><History size={20} aria-hidden="true" /><p>{emptyText}</p></div>}
        </div>
        {evidenceOpen && <aside className="cad-evidence" id="cad-pdm-evidence" aria-labelledby="cad-pdm-evidence-title">
          <div className="cad-evidence-bar"><h3 id="cad-pdm-evidence-title">{tr('差异详情', 'Difference details')}</h3>
            <button type="button" className="cad-icon-button" aria-label={tr('隐藏差异详情', 'Hide difference details')} onClick={closeEvidence}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="cad-evidence-scroll" role="region" aria-label={tr('图面项目详情', 'Drawing item details')} tabIndex={0}>
            {shown ? <>
              <div className="cad-evidence-title"><h3>{selectTitle(shown)}</h3><span className={`cad-status cad-pdm-${shown.status}`}>{statusLabel(shown.status)}</span></div>
              <dl>
                <dt>{tr('类型', 'Category')}</dt><dd>{kindLabel(shown.kind)}</dd>
                <dt>{tr('图纸页 / 视图', 'Sheet / view')}</dt><dd>{valueText(shown.location)}</dd>
                <dt>{baselineLabel}</dt><dd><CadValue value={shown.before} kind={shown.kind} english={language === 'en-US'}/></dd>
                <dt>{targetLabel}</dt><dd><CadValue value={shown.after} kind={shown.kind} english={language === 'en-US'} peer={shown.before}/></dd>
              </dl>
              {shown.reason && <p className="cad-evidence-reason">{language === 'en-US' ? shown.reasonEn ?? shown.reason : shown.reason}</p>}
            </> : <p className="cad-evidence-empty">{tr('选择一项查看差异详情。', 'Select an item to see its details.')}</p>}
          </div>
        </aside>}
      </div>
      {report && <div className="cad-panel-footer">
        <div className="cad-footer-summary">
          <strong className="cad-pdm-version-pair">{baselineLabel} → {targetLabel}</strong>
          <span>{tr(`显示 ${visibleRows.length} / ${report.rows.length} 项`, `${visibleRows.length} of ${report.rows.length} items`)}</span>
          {report.solidWorksVersion && <span className="cad-engine-version">SOLIDWORKS {report.solidWorksVersion}</span>}
        </div>
        {pageCount > 1 && <div className="cad-pagination">
          <button type="button" className="cad-icon-button" aria-label={tr('上一页结果', 'Previous results page')} disabled={page === 0} onClick={() => changePage(page - 1)}><ChevronLeft size={17} /></button>
          <span>{page + 1} / {pageCount}</span>
          <button type="button" className="cad-icon-button" aria-label={tr('下一页结果', 'Next results page')} disabled={page + 1 >= pageCount} onClick={() => changePage(page + 1)}><ChevronRight size={17} /></button>
        </div>}
      </div>}
    </section>
  </>;
}
