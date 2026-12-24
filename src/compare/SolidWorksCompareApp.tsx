// SPDX-License-Identifier: MIT OR Apache-2.0
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RecentFiles } from '../components/RecentFiles';
import { cadId, cadKey, persistHistory, readCadHistory } from '../workspaceHistory';
import type { CadVisit } from '../workspaceHistory';
import { CadValue } from './CadValue';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { open, save } from '@tauri-apps/plugin-dialog';
import { ArrowLeftRight, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck, Download, FolderOpen, History, LoaderCircle, PanelRightClose, PanelRightOpen, TriangleAlert, X } from 'lucide-react';
import icon from '../brand/jerrivell-icon.svg';
import packageInfo from '../../package.json';
import { cadErrorText } from './cad-i18n';
import { canComparePdm, defaultPdmSelection, PdmVersionControls, PdmVersionResults, previousPdmVersion } from './PdmHistoryWorkspace';
import type { PdmComparison, PdmHistory, PdmJobKind, PdmSelection, PdmTarget } from './PdmHistoryWorkspace';

type Language = 'zh-CN' | 'en-US';
type Translate = (zh: string, en: string) => string;
type WorkspaceMode = 'conversion' | 'history';
type Side = 'source' | 'target';
type Status = 'passed' | 'difference' | 'review';
type Scope = 'all' | 'actionItems';
type StatusFilter = Status | Scope;
type Category = 'dimension' | 'thread' | 'geometricTolerance' | 'roughness' | 'angle' | 'mass' | 'area' | 'mixedText';
type Files = Record<Side, string>;
type RowText = {
  name: string;
  sourceLabel: string;
  targetLabel: string;
  expectedLabel: string;
  expected: string;
  exact: string;
  reason: string;
  matchBasis: string;
};
type Row = RowText & {
  id: number;
  status: Status;
  category: Category;
  location: string;
  english?: RowText;
};
type Drawing = { warnings: string[]; warningsEn?: string[] };
type Report = {
  solidWorksVersion: string;
  passed: number;
  differences: number;
  review: number;
  source: Drawing;
  target: Drawing;
  rows: Row[];
};
type ExportResult = {
  path: string;
  sheetCount: number;
  inlineCount: number;
  unplacedCount: number;
  legendSheetCount: number;
};
type Progress = { jobId: string; message: string; messageEn?: string; percent?: number | null };
type Operation = { kind: 'validate' | 'export' | PdmJobKind; jobId: string };
type PdmExportReport = PdmComparison & { comparisonId: string };
type Notice = { severity: 'error' | 'warning' | 'info' } & (
  { text: [zh: string, en: string] } | { error: unknown }
);

const cadCall = <T,>(command: string, args: Record<string, unknown>) => invoke<T>('cad_call', { command, args });
const pageSize = 100;
const statuses: Status[] = ['difference', 'review', 'passed'];
const statusNames: Record<Status, [string, string]> = {
  difference: ['差异', 'Difference'],
  review: ['待确认', 'Needs review'],
  passed: ['通过', 'Passed'],
};
const categoryNames: Record<Category, [string, string]> = {
  dimension: ['尺寸', 'Dimension'],
  angle: ['角度', 'Angle'],
  geometricTolerance: ['形位公差', 'GD&T'],
  roughness: ['粗糙度', 'Roughness'],
  thread: ['螺纹孔', 'Threaded hole'],
  mixedText: ['混排标注', 'Mixed annotation'],
  mass: ['重量', 'Weight'],
  area: ['面积', 'Area'],
};
const categories = Object.keys(categoryNames) as Category[];
const fileName = (path: string) => path.split(/[/\\]/).at(-1) || path;
const fileKey = (path: string) => path.replaceAll('/', '\\').toLowerCase();
const valueText = (value: string) => value?.trim() || '—';
const emptyPdmSelection: PdmSelection = { baselineVersion: null, targetVersion: null };

export default function SolidWorksCompareApp() {
  const [language, setLanguage] = useState<Language>(() =>
    new URLSearchParams(location.search).get('lang') === 'en-US' ? 'en-US' : 'zh-CN');
  const tr: Translate = useCallback((zh, en) => language === 'en-US' ? en : zh, [language]);
  const [mode, setMode] = useState<WorkspaceMode>('conversion');
  const [files, setFiles] = useState<Files>({ source: '', target: '' });
  const [dragSide, setDragSide] = useState<Side | null>(null);
  const [dragHistory, setDragHistory] = useState(false);
  const [pdmPath, setPdmPath] = useState('');
  const [pdmHistory, setPdmHistory] = useState<PdmHistory | null>(null);
  const [pdmSelection, setPdmSelection] = useState<PdmSelection>(emptyPdmSelection);
  const [pdmReport, setPdmReport] = useState<PdmExportReport | null>(null);
  const [ready, setReady] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [receipt, setReceipt] = useState<ExportResult | null>(null);
  const [scope, setScope] = useState<Scope>('actionItems');
  const [pdmScope, setPdmScope] = useState<Scope>('actionItems');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('actionItems');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [visits, setVisits] = useState(readCadHistory);
  const [pdmFilter, setPdmFilter] = useState('changes');
  const ignoredVisit = useRef('');
  useEffect(() => { persistHistory(cadKey, visits); }, [visits]);
  useEffect(() => {
    const time = Date.now();
    const entry: CadVisit | null = mode === 'conversion' && report
      ? { mode, ...files, category, filter: statusFilter, scope, time }
      : mode === 'history' && pdmHistory && pdmPath && canComparePdm(pdmHistory, pdmSelection) && pdmReport
        ? { mode, path: pdmPath, drawingToken: pdmHistory.drawingToken, ...pdmSelection,
            scope: pdmScope, filter: pdmFilter, time } : null;
    if (!entry || ignoredVisit.current === cadId(entry)) return;
    setVisits(old => [entry, ...old.filter(v => cadId(v) !== cadId(entry))].slice(0,24));
  }, [mode, files, report, category, statusFilter, scope, pdmHistory, pdmPath, pdmSelection, pdmScope, pdmReport, pdmFilter]);
  const mounted = useRef(false);
  const active = useRef<Operation | null>(null);
  const activeDialog = useRef(false);
  const closing = useRef(false);
  const requestingCancel = useRef(false);
  const slots = useRef<Record<Side, HTMLButtonElement | null>>({ source: null, target: null });
  const historySlot = useRef<HTMLButtonElement>(null);
  const resultScroll = useRef<HTMLDivElement>(null);
  const evidenceToggle = useRef<HTMLButtonElement>(null);
  const filesRef = useRef(files);
  const disabled = dialogOpen || operation !== null;
  const validPair = !!files.source && !!files.target;
  const historyMode = mode === 'history';
  const hasExportReport = historyMode ? !!pdmReport : !!report;
  const exportScope = historyMode ? pdmScope : scope;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = tr('Jerrivell · SOLIDWORKS 工程图校审', 'Jerrivell · SOLIDWORKS Drawing Verification');
  }, [language, tr]);

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    let attempts = 0;
    const poll = async () => {
      try {
        const state = await invoke<{ guardReady: boolean; progress: Progress | null }>('cad_poll');
        if (disposed) return;
        setReady(state.guardReady);
        if (state.guardReady) setConnectionError(false);
        if (operation && state.progress?.jobId === operation.jobId) setProgress(state.progress);
        if (state.guardReady && !operation) return;
      } catch {
        if (disposed) return;
      }
      if (!operation && ++attempts >= 16) {
        setReady(false);
        setConnectionError(true);
        return;
      }
      timer = window.setTimeout(() => void poll(), operation ? 300 : 250);
    };
    void poll();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [operation, pollAttempt]);

  function resetResult() {
    setReport(null);
    setReceipt(null);
    setSelectedId(null);
    setEvidenceOpen(false);
    setPage(0);
    setStatusFilter('actionItems');
    setCategory('all');
  }

  function resetPdmResult() {
    setPdmReport(null);
    setReceipt(null);
  }

  const selectMode = (next: WorkspaceMode) => {
    if (next === mode || active.current || activeDialog.current || closing.current) return;
    setMode(next);
    setDragSide(null);
    setDragHistory(false);
    setNotice(null);
    resetResult();
    setPdmReport(null);
  };

  const setFile = (side: Side, path: string) => {
    if (active.current || closing.current) return;
    if (!/\.slddrw$/i.test(path)) {
      setNotice({ severity: 'error', text: ['请选择 .SLDDRW 工程图。', 'Choose a .SLDDRW drawing.'] });
      return;
    }
    const current = filesRef.current;
    const other = side === 'source' ? current.target : current.source;
    if (other && fileKey(other) === fileKey(path)) {
      setNotice({ severity: 'error', text: ['请为英制和公制分别选择一份图纸。', 'Choose separate inch and metric drawings.'] });
      return;
    }
    setNotice(null);
    if (fileKey(current[side]) === fileKey(path)) return;
    const next = { ...current, [side]: path };
    filesRef.current = next;
    setFiles(next);
    resetResult();
  };

  const swap = () => {
    if (active.current || activeDialog.current || closing.current) return;
    const current = filesRef.current;
    const next = { source: current.target, target: current.source };
    filesRef.current = next;
    setFiles(next);
    setNotice(null);
    resetResult();
  };

  const selectFile = async (side: Side) => {
    if (active.current || activeDialog.current || closing.current) return;
    activeDialog.current = true;
    setDialogOpen(true);
    try {
      const path = await open({
        directory: false,
        multiple: false,
        title: side === 'source' ? tr('选择英制原图', 'Choose inch drawing') : tr('选择公制目标图', 'Choose metric drawing'),
        filters: [{ name: 'SOLIDWORKS .SLDDRW', extensions: ['slddrw'] }],
      });
      if (mounted.current && typeof path === 'string') setFile(side, path);
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', error });
    } finally {
      activeDialog.current = false;
      if (mounted.current) setDialogOpen(false);
    }
  };

  const selectPdmFile = async () => {
    if (!ready || active.current || activeDialog.current || closing.current) return;
    activeDialog.current = true;
    setDialogOpen(true);
    let path: string | string[] | null;
    try {
      path = await open({
        directory: false,
        multiple: false,
        title: tr('选择 PDM 工程图', 'Choose PDM drawing'),
        filters: [{ name: 'SOLIDWORKS .SLDDRW', extensions: ['slddrw'] }],
      });
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', error });
      return;
    } finally {
      activeDialog.current = false;
      if (mounted.current) setDialogOpen(false);
    }
    if (mounted.current && typeof path === 'string') await loadPdmHistory(path);
  };

  const close = async () => {
    if (closing.current) return;
    if (active.current || activeDialog.current) {
      setNotice({
        severity: 'info',
        text: ['请等待当前操作完成后再关闭工作区。', 'Wait for the current operation to finish before closing the workspace.'],
      });
      return;
    }
    closing.current = true;
    try {
      await invoke('compare_close');
    } catch (error) {
      closing.current = false;
      if (mounted.current) setNotice({ severity: 'error', error });
    }
  };

  const eventHandlers = useRef({ setFile, close, loadPdmHistory, mode });
  eventHandlers.current = { setFile, close, loadPdmHistory, mode };
  useEffect(() => {
    let disposed = false;
    const unlisten: (() => void)[] = [];
    const retain = (cleanup: () => void) => {
      if (disposed) cleanup();
      else unlisten.push(cleanup);
    };
    const webview = getCurrentWebviewWindow();
    void webview.onCloseRequested(event => {
      event.preventDefault();
      void eventHandlers.current.close();
    }).then(retain).catch(() => {});
    void webview.onDragDropEvent(({ payload }) => {
      if (disposed) return;
      if (payload.type === 'leave' || active.current || activeDialog.current || closing.current) {
        setDragSide(null);
        setDragHistory(false);
        return;
      }
      const x = payload.position.x / window.devicePixelRatio;
      const y = payload.position.y / window.devicePixelRatio;
      const containsPosition = (element: HTMLButtonElement | null) => {
        const bounds = element?.getBoundingClientRect();
        return bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
      };
      if (eventHandlers.current.mode === 'history') {
        const overHistory = Boolean(containsPosition(historySlot.current));
        if (payload.type !== 'drop') {
          setDragHistory(overHistory);
          return;
        }
        setDragHistory(false);
        if (overHistory && payload.paths.length === 1) void eventHandlers.current.loadPdmHistory(payload.paths[0]);
        else setNotice({
          severity: 'error',
          text: ['请将一份 .SLDDRW 拖到 PDM 工程图位置。', 'Drop one .SLDDRW onto the PDM drawing slot.'],
        });
        return;
      }
      const sides: Side[] = ['source', 'target'];
      const side = sides.find(name => containsPosition(slots.current[name])) ?? null;
      if (payload.type !== 'drop') {
        setDragSide(side);
        return;
      }
      setDragSide(null);
      const { setFile: apply } = eventHandlers.current;
      if (!side || payload.paths.length !== 1) {
        setNotice({
          severity: 'error',
          text: ['每次拖入一份 .SLDDRW，放到对应的英制或公制位置。', 'Drop one .SLDDRW file at a time on its inch or metric slot.'],
        });
        return;
      }
      apply(side, payload.paths[0]);
    }).then(retain).catch(() => {});
    return () => {
      disposed = true;
      unlisten.forEach(cleanup => cleanup());
    };
  }, []);

  const start = (kind: Operation['kind']) => {
    const job: Operation = { kind, jobId: crypto.randomUUID() };
    active.current = job;
    requestingCancel.current = false;
    setCancelling(false);
    setProgress(null);
    setNotice(null);
    setOperation(job);
    return job;
  };
  const finish = (job: Operation) => {
    if (active.current !== job) return;
    active.current = null;
    if (!mounted.current) return;
    setOperation(null);
    setProgress(null);
    setCancelling(false);
  };
  const jobError = (job: Operation, error: unknown) => {
    if (!mounted.current || active.current !== job) return;
    const details = error instanceof Error ? error.message : String(error);
    setNotice(details.includes('CAD_CANCELLED')
      ? { severity: 'info', text: job.kind === 'pdm_history' ? ['已取消读取版本。', 'Version lookup cancelled.'] :
        job.kind === 'pdm_compare' ? ['已取消版本对比。', 'Version comparison cancelled.'] :
          job.kind === 'export' ? ['已取消 PDF 导出。', 'PDF export cancelled.'] :
          ['已取消验证，可以重新开始。', 'Validation cancelled. You can start again.'] }
      : { severity: 'error', error });
  };

  async function loadPdmHistory(path: string, saved?: Extract<CadVisit, { mode: 'history' }>) {
    if (!ready || active.current || activeDialog.current || closing.current) return;
    if (!/\.slddrw$/i.test(path)) {
      setNotice({ severity: 'error', text: ['请选择 .SLDDRW 工程图。', 'Choose a .SLDDRW drawing.'] });
      return;
    }
    const job = start('pdm_history');
    setPdmPath(path);
    setPdmHistory(null);
    setPdmSelection(emptyPdmSelection);
    resetPdmResult();
    try {
      const result = await cadCall<PdmHistory>('pdm_history', { path, jobId: job.jobId, language });
      if (mounted.current && active.current === job) {
        setPdmHistory(result);
        if (!saved) {
          setPdmSelection(defaultPdmSelection(result));
          setPdmFilter('changes');
        } else if (saved.drawingToken !== result.drawingToken || !canComparePdm(result, saved)) {
          setPdmSelection(emptyPdmSelection);
          setNotice({ severity: 'warning', text: ['原图纸或所选版本已不可用，请重新选择，未自动替换版本。',
            'The saved drawing or versions are unavailable. Select versions again. No substitute was used.'] });
        } else {
          const selection = { baselineVersion: saved.baselineVersion, targetVersion: saved.targetVersion };
          setPdmSelection(selection);
          setPdmScope(saved.scope);
          setPdmFilter(saved.filter);
          finish(job);
          await comparePdm(path, result, selection);
        }
      }
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  }

  const selectPdmBaseline = (baselineVersion: number | null) => {
    setPdmSelection(selection => ({ ...selection, baselineVersion }));
    resetPdmResult();
    setNotice(null);
  };

  const selectPdmTarget = (targetVersion: PdmTarget | null) => {
    if (!pdmHistory) return;
    setPdmSelection({ baselineVersion: previousPdmVersion(pdmHistory, targetVersion), targetVersion });
    resetPdmResult();
    setNotice(null);
  };

  const comparePdm = async (path = pdmPath, history = pdmHistory, selection = pdmSelection) => {
    if (!ready || active.current || activeDialog.current || closing.current || !path || !history || !canComparePdm(history, selection)) return;
    ignoredVisit.current = '';
    const job = start('pdm_compare');
    const comparisonId = job.jobId;
    resetPdmResult();
    try {
      const result = await cadCall<PdmComparison>('pdm_compare', {
        path, drawingToken: history.drawingToken, ...selection, jobId: comparisonId, language,
      });
      if (mounted.current && active.current === job) setPdmReport({ ...result, comparisonId });
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  };

  const validate = async (saved?: Extract<CadVisit, { mode: 'conversion' }>) => {
    if (!ready || active.current || activeDialog.current || closing.current) return;
    const { source, target } = filesRef.current;
    if (!source || !target) return;
    const job = start('validate');
    resetResult();
    ignoredVisit.current = '';
    if (saved) {
      setScope(saved.scope);
      if (categories.includes(saved.category as Category)) setCategory(saved.category as Category);
      if (['all', 'actionItems', ...statuses].includes(saved.filter)) setStatusFilter(saved.filter as StatusFilter);
    }
    try {
      const result = await cadCall<Report>('validate', { source, target, jobId: job.jobId, language });
      if (mounted.current && active.current === job) setReport(result);
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  };

  const revisit = (saved: CadVisit) => {
    if (!ready || disabled || active.current || closing.current) return;
    selectMode(saved.mode);
    if (saved.mode === 'history') void loadPdmHistory(saved.path, saved);
    else {
      filesRef.current = { source: saved.source, target: saved.target };
      setFiles(filesRef.current);
      void validate(saved);
    }
  };
  const visitItems = visits.map(v => ({
    key: cadId(v), time: v.time, open: () => revisit(v),
    name: v.mode === 'history' ? fileName(v.path) : fileName(v.source) + ' → ' + fileName(v.target),
    detail: v.mode === 'history' ? v.path : v.source + ' → ' + v.target,
    tag: v.mode === 'history' ? 'V' + v.baselineVersion + ' → ' +
      (v.targetVersion === 'localDraft' ? tr('草稿', 'Draft') : 'V' + v.targetVersion) : 'in → mm',
  }));

  const cancel = async () => {
    const job = active.current;
    if (!job || (job.kind === 'export' && !historyMode) || requestingCancel.current) return;
    requestingCancel.current = true;
    setCancelling(true);
    try {
      const result = await cadCall<{ accepted: boolean }>('cancel', { jobId: job.jobId, language });
      if (result.accepted) return;
    } catch (error) {
      if (mounted.current && active.current === job) setNotice({ severity: 'error', error });
    }
    if (mounted.current && active.current === job) {
      setCancelling(false);
      requestingCancel.current = false;
    }
  };

  const exportPdf = async () => {
    if (!hasExportReport || !ready || active.current || activeDialog.current || closing.current) return;
    const historyReport = historyMode ? pdmReport : null;
    activeDialog.current = true;
    setDialogOpen(true);
    let path: string | null;
    try {
      const base = fileName(historyReport?.fileName ?? filesRef.current.target).replace(/\.slddrw$/i, '');
      const suffix = historyReport
        ? `-V${historyReport.baselineVersion}-to-${historyReport.targetKind === 'localDraft' ? 'local-draft' : `V${historyReport.targetVersion}`}-${tr('版本校审', 'version-review')}`
        : '-' + tr('转换校审', 'unit-review');
      path = await save({
        title: tr('导出标注 PDF，选择新文件名', 'Export annotated PDF to a new file'),
        defaultPath: base + suffix + '.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', error });
      return;
    } finally {
      activeDialog.current = false;
      if (mounted.current) setDialogOpen(false);
    }
    if (!path || !mounted.current || closing.current) return;
    const job = start('export');
    setReceipt(null);
    try {
      const result = await cadCall<ExportResult>('export', {
        path, scope: exportScope, jobId: job.jobId, language,
        ...(historyReport ? { comparisonId: historyReport.comparisonId } : {}),
      });
      if (mounted.current && active.current === job) setReceipt(result);
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  };

  const openReport = async (path: string) => {
    try {
      await cadCall('open_export', { path, language });
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', error });
    }
  };

  const visibleRows = useMemo(() => (report?.rows ?? []).filter(row =>
    (category === 'all' || row.category === category) &&
    (statusFilter === 'all' || (statusFilter === 'actionItems' ? row.status !== 'passed' : row.status === statusFilter))
  ), [report, category, statusFilter]);
  const pageCount = Math.ceil(visibleRows.length / pageSize);
  const displayPage = Math.min(page, Math.max(0, pageCount - 1));
  const pageRows = visibleRows.slice(displayPage * pageSize, (displayPage + 1) * pageSize)
    .map(row => language === 'en-US' && row.english ? { ...row, ...row.english } : row);
  const selected = pageRows.find(row => row.id === selectedId) ?? pageRows[0];
  const warningsFor = (drawing: Drawing) => language === 'en-US'
    ? drawing.warningsEn ?? drawing.warnings.map(warning => cadErrorText(warning, language))
    : drawing.warnings;
  const warnings = report ? [...new Set([...warningsFor(report.source), ...warningsFor(report.target)])] : [];
  const progressText = progress && (language === 'en-US'
    ? progress.messageEn ?? cadErrorText(progress.message, language)
    : progress.message);
  const pdmOperation = operation?.kind === 'pdm_history' || operation?.kind === 'pdm_compare' ? operation.kind : null;
  const missingLegends = receipt ? Math.max(0, receipt.sheetCount - receipt.legendSheetCount) : 0;
  const changePage = (value: number) => {
    setPage(value);
    resultScroll.current?.scrollTo({ top: 0 });
  };
  const filterStatus = (value: StatusFilter) => {
    setStatusFilter(value);
    changePage(0);
  };
  const categoryLabel = (value: Category) => tr(...categoryNames[value]);
  const statusLabel = (value: Status) => tr(...statusNames[value]);
  const closeEvidence = () => {
    setEvidenceOpen(false);
    evidenceToggle.current?.focus();
  };

  function fileSlot(side: Side) {
    const isSource = side === 'source';
    const label = isSource ? tr('英制原图', 'Inch drawing') : tr('公制目标图', 'Metric drawing');
    const path = files[side];
    return (
      <button type="button" className="cad-file-slot" data-dragging={dragSide === side}
        ref={element => { slots.current[side] = element; }}
        aria-label={isSource ? tr('选择英制原图', 'Choose inch drawing') : tr('选择公制目标图', 'Choose metric drawing')}
        disabled={disabled} onClick={() => void selectFile(side)}>
        <span className="cad-file-icon" aria-hidden="true">{isSource ? 'in' : 'mm'}</span>
        <span className="cad-file-info">
          <strong>{label}</strong>
          <span className="cad-file-name" title={path || undefined}>{path ? fileName(path) : tr('拖入 .SLDDRW 工程图', 'Drop a .SLDDRW drawing')}</span>
        </span>
        <FolderOpen size={16} className="cad-file-browse" aria-hidden="true" />
      </button>
    );
  }

  const exportControls = <div className="cad-export-controls">
    <select className="cad-export-scope" aria-label={tr('PDF 标注范围', 'PDF annotation scope')} value={exportScope}
      disabled={!hasExportReport || disabled} onChange={event => (historyMode ? setPdmScope : setScope)(event.target.value as Scope)}>
      <option value="actionItems">{tr('差异及待确认', 'Differences and review items')}</option>
      <option value="all">{tr('全部标注', 'All annotations')}</option>
    </select>
    {historyMode && operation?.kind === 'export' ?
      <button type="button" className="cad-button cad-export-cancel" disabled={cancelling} onClick={() => void cancel()}>
        <X size={16} aria-hidden="true" />{cancelling ? tr('正在取消…', 'Cancelling…') : tr('取消导出', 'Cancel export')}
      </button> :
      <button type="button" className="cad-button cad-export-annotated" disabled={!hasExportReport || !ready || disabled}
        onClick={() => void exportPdf()}>
        {operation?.kind === 'export' ? <LoaderCircle className="cad-spin" size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
        {tr('导出标注 PDF', 'Export annotated PDF')}
      </button>}
  </div>;

  return (
    <main className="cad-workspace">
      <header className="cad-header">
        <span className="cad-brand"><img src={icon} alt="" />Jerrivell PDF</span>
        <h1 className="cad-header-title">{tr('SOLIDWORKS 图纸核对', 'SOLIDWORKS Drawing Review')}</h1>
        <div className="cad-mode-selector" role="group" aria-label={tr('核对模式', 'Review mode')}>
          <button type="button" className="cad-mode-button" data-mode="conversion" aria-pressed={mode === 'conversion'}
            disabled={disabled} onClick={() => selectMode('conversion')}>
            <ArrowLeftRight size={13} aria-hidden="true" />{tr('英寸转毫米', 'Inch to millimeter')}
          </button>
          <button type="button" className="cad-mode-button" data-mode="history" aria-pressed={mode === 'history'}
            disabled={disabled} onClick={() => selectMode('history')}>
            <History size={14} aria-hidden="true" />{tr('PDM 历史版本', 'PDM version history')}
          </button>
        </div>
        <div className="cad-header-actions">
          <RecentFiles cad items={visitItems} english={language === 'en-US'} disabled={!ready || disabled}
            subtitle={tr('重开最近一次对比并重新读取图纸，PDM 版本以库中可用记录为准。',
              'Reopen and compare the drawings again. PDM selections are verified against the vault.')}
            restore={visitItems[0]?.open}
            clear={() => { ignoredVisit.current = visitItems[0]?.key ?? ''; setVisits([]); }}
            remove={key => { if (key === visitItems[0]?.key) ignoredVisit.current = key;
              setVisits(old => old.filter(v => cadId(v) !== key)); }} />
          <span className="cad-version" title={tr('Jerrivell PDF 版本', 'Jerrivell PDF version')}>{packageInfo.releaseLabel}</span>
          <button className="cad-language" type="button" aria-label={tr('切换到英语', 'Switch to Chinese')} onClick={() => setLanguage(language === 'zh-CN' ? 'en-US' : 'zh-CN')}>{language === 'zh-CN' ? 'English' : '简体中文'}</button>
          <button className="cad-icon-button" type="button" aria-label={tr('关闭工作区', 'Close workspace')} onClick={() => void close()}><X size={18} /></button>
        </div>
      </header>

      <div className="cad-body">
        {mode === 'history' ? <PdmVersionControls tr={tr} language={language} path={pdmPath} history={pdmHistory}
          selection={pdmSelection} ready={ready} disabled={disabled} activeKind={pdmOperation} cancelling={cancelling}
          dragging={dragHistory} slotRef={historySlot} exportControls={exportControls} onSelectFile={() => void selectPdmFile()}
          onRefresh={() => void loadPdmHistory(pdmPath)} onBaseline={selectPdmBaseline} onTarget={selectPdmTarget}
          onCompare={() => void comparePdm()} onCancel={() => void cancel()} /> : <div className="cad-workbar">
          <section className="cad-files" aria-label={tr('工程图文件', 'Drawing files')}>
            {fileSlot('source')}
            <button type="button" className="cad-button cad-swap" aria-label={tr('互换文件', 'Swap drawings')} title={tr('互换英制与公制文件', 'Swap inch and metric drawings')} disabled={!validPair || disabled} onClick={swap}>
              <ArrowLeftRight size={16} aria-hidden="true" />
            </button>
            {fileSlot('target')}
          </section>

          <section className="cad-controls" aria-label={tr('验证与导出', 'Validation and export')}>
            {operation?.kind === 'validate' ? <button type="button" className="cad-button cad-button-primary" disabled={cancelling} onClick={() => void cancel()}>
              <X size={16} aria-hidden="true" />
              {cancelling ? tr('正在取消…', 'Cancelling…') : tr('取消验证', 'Cancel validation')}
            </button> : <button type="button" className="cad-button cad-button-primary" disabled={!ready || !validPair || disabled} onClick={() => void validate()}>
              <ClipboardCheck size={16} aria-hidden="true" />
              {tr('开始验证', 'Start validation')}
            </button>}
            {exportControls}
          </section>
        </div>}

        {operation && <div className="cad-progress" role="status" aria-live="polite">
          <span>{cancelling ? tr('正在等待当前步骤停止…', 'Waiting for the current step to stop…') :
            progressText || (pdmOperation === 'pdm_history' ? tr('正在读取 PDM 历史版本…', 'Reading PDM version history…') :
              pdmOperation === 'pdm_compare' ? tr('正在准备版本对比…', 'Preparing the version comparison…') :
                operation.kind === 'validate' ? tr('正在准备验证…', 'Preparing validation…') :
                  historyMode ? tr('正在准备历史版本标注 PDF…', 'Preparing the historical drawing PDF…') :
                    tr('正在准备公制图校审 PDF…', 'Preparing the metric drawing PDF…'))}
          </span>
          <progress aria-label={tr('操作进度', 'Operation progress')} max={100} value={progress?.percent ?? undefined} />
        </div>}
        {!ready && !operation && <div className={connectionError ? 'cad-notice cad-warning' : 'cad-readiness'} role="status">
          <span>{connectionError ? tr('本机校审工作区尚未就绪。', 'The local validation workspace is not ready.') : tr('正在准备本机校审工作区…', 'Preparing the local validation workspace…')}</span>
          {connectionError && <button type="button" className="cad-button" onClick={() => { setConnectionError(false); setPollAttempt(value => value + 1); }}>{tr('重试连接', 'Retry connection')}</button>}
        </div>}

        {notice && <div className={'cad-notice cad-' + notice.severity} role={notice.severity === 'error' ? 'alert' : 'status'}>
          <span>{'text' in notice ? tr(...notice.text) : cadErrorText(notice.error, language)}</span>
          <button type="button" className="cad-icon-button" aria-label={tr('关闭提示', 'Dismiss notice')} onClick={() => setNotice(null)}><X size={16} /></button>
        </div>}

        {receipt && <section className={'cad-receipt cad-notice ' + (receipt.unplacedCount || missingLegends ? 'cad-warning' : 'cad-success')} aria-label={tr('PDF 导出结果', 'PDF export result')}>
          <div className="cad-receipt-content" role="status">
            <div className="cad-receipt-line">
              <strong>{tr('PDF 已保存', 'PDF saved')}</strong>
              <span className="cad-export-path" title={receipt.path}>{fileName(receipt.path)}</span>
              <span>{tr(receipt.sheetCount + ' 页 · ' + receipt.inlineCount + ' 处旁注', receipt.sheetCount + ' sheets · ' + receipt.inlineCount + ' annotations')}</span>
            </div>
            {(receipt.unplacedCount > 0 || missingLegends > 0) && <div className="cad-receipt-line">
              {receipt.unplacedCount > 0 && <span>{receipt.unplacedCount + (historyMode
                ? tr(' 项未放置旁注，请查看版本差异。', ' unplaced annotations. Check the version differences.')
                : tr(' 项未放置旁注，请查看校审结果。', ' unplaced annotations. Check the validation results.'))}</span>}
              {missingLegends > 0 && <span>{tr(missingLegends + ' 页没有放置图例的空位。', 'No space for legends on ' + missingLegends + ' sheets.')}</span>}
            </div>}
          </div>
          <button type="button" className="cad-button cad-open-export" onClick={() => void openReport(receipt.path)}>
            <FolderOpen size={15} />{tr('打开 PDF', 'Open PDF')}
          </button>
          <button type="button" className="cad-icon-button" aria-label={tr('关闭导出提示', 'Dismiss export receipt')} onClick={() => setReceipt(null)}><X size={16} aria-hidden="true" /></button>
        </section>}

        {warnings.length > 0 && <details className="cad-notice cad-warning cad-drawing-warnings">
          <summary>{tr('工程图读取提示（' + warnings.length + '）', 'Drawing read notices (' + warnings.length + ')')}</summary>
          <ul>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        </details>}

        {mode === 'history' ? <PdmVersionResults key={pdmReport ? `${pdmReport.baselineHash}:${pdmReport.targetHash}` : 'empty'}
          tr={tr} language={language} path={pdmPath} report={pdmReport} filter={pdmFilter} onFilter={setPdmFilter} /> : <section className="cad-panel cad-results" aria-labelledby="cad-results-heading">
          <div className="cad-panel-bar">
            <div className="cad-result-summary">
              <h2 id="cad-results-heading">{tr('验证结果', 'Validation results')}</h2>
              <div className="cad-metrics" role="group" aria-label={tr('验证结果统计', 'Validation result totals')}>
                {statuses.map(status => {
                  const Icon = status === 'difference' ? CircleAlert : status === 'review' ? TriangleAlert : CircleCheck;
                  const count = report ? (status === 'difference' ? report.differences : report[status]) : '—';
                  return <button key={status} type="button" className={'cad-metric cad-' + status} disabled={!report}
                    aria-pressed={statusFilter === status} onClick={() => filterStatus(statusFilter === status ? 'actionItems' : status)}>
                    <Icon size={14} aria-hidden="true" /><span>{statusLabel(status)}</span><strong>{count}</strong>
                  </button>;
                })}
              </div>
            </div>
            <div className="cad-filters">
              <select aria-label={tr('筛选标注类型', 'Filter annotation category')} value={category} disabled={!report} onChange={event => { setCategory(event.target.value as Category | 'all'); changePage(0); }}>
                <option value="all">{tr('全部类型', 'All categories')}</option>
                {categories.map(value => <option key={value} value={value}>{categoryLabel(value)}</option>)}
              </select>
              <select aria-label={tr('筛选验证结果', 'Filter validation status')} value={statusFilter} disabled={!report} onChange={event => filterStatus(event.target.value as StatusFilter)}>
                <option value="actionItems">{tr('待处理', 'Action items')}</option>
                <option value="all">{tr('全部结论', 'All statuses')}</option>
                {statuses.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
              </select>
              <button type="button" className="cad-button cad-evidence-toggle" ref={evidenceToggle}
                aria-pressed={evidenceOpen} aria-controls={evidenceOpen ? 'cad-evidence-panel' : undefined} disabled={!report}
                onClick={() => setEvidenceOpen(open => !open)}>
                {evidenceOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
                {tr('判定依据', 'Evidence')}
              </button>
            </div>
          </div>
          <div className="cad-results-layout" data-evidence={evidenceOpen}>
            <div className="cad-table-scroll" role="region" aria-label={tr('标注核对结果', 'Annotation results')} tabIndex={0} ref={resultScroll}>
              <table className="cad-table">
                <colgroup><col className="cad-status-col" /><col className="cad-annotation-col" /><col /><col /><col /><col /></colgroup>
                <thead><tr>
                  <th scope="col">{tr('结论', 'Status')}</th>
                  <th scope="col">{tr('标注', 'Annotation')}</th>
                  <th scope="col">{tr('英制原标', 'Inch original')}</th>
                  <th scope="col">{tr('精确换算', 'Exact')}</th>
                  <th scope="col">{tr('公制应为', 'Expected')}</th>
                  <th scope="col">{tr('公制实标', 'Metric shown')}</th>
                </tr></thead>
                <tbody>
                  {pageRows.map(row => <tr key={row.id} data-selected={evidenceOpen && row.id === selected?.id} onClick={() => { setSelectedId(row.id); setEvidenceOpen(true); }}>
                    <td><span className={'cad-status cad-' + row.status}>{statusLabel(row.status)}</span></td>
                    <td>
                      <button type="button" className="cad-row-button" aria-current={evidenceOpen && row.id === selected?.id ? 'true' : undefined}>
                        <strong>{row.name}</strong>
                        <small>{row.location || categoryLabel(row.category)}</small>
                      </button>
                    </td>
                    <td><CadValue value={row.sourceLabel} kind={row.category} side="inch" english={language === 'en-US'} /></td>
                    <td>{valueText(row.exact)}</td>
                    <td><CadValue value={row.expectedLabel || row.expected} kind={row.category} template={row.sourceLabel} english={language === 'en-US'} /></td>
                    <td><CadValue value={row.targetLabel} kind={row.category} side="metric" english={language === 'en-US'}
                      peer={row.category === 'geometricTolerance' ? row.sourceLabel : undefined} /></td>
                  </tr>)}
                </tbody>
              </table>
              {!pageRows.length && <div className="cad-empty"><ClipboardCheck size={21} aria-hidden="true" />
                <p>{report ?
                  statusFilter === 'actionItems' && category === 'all' && report.passed > 0 ?
                    tr('没有待处理项。选择“全部结论”可查看通过项。', 'No action items. Choose “All statuses” to see passing annotations.') :
                    tr('当前筛选条件下没有结果。', 'No results match the current filters.') :
                  validPair
                    ? tr('开始验证后可在这里查看结果。', 'Start validation to see results here.')
                    : tr('选择英制和公制图纸后开始验证。', 'Choose the inch and metric drawings to start validation.')}</p>
              </div>}
            </div>
            {evidenceOpen && <aside className="cad-evidence" id="cad-evidence-panel" aria-labelledby="cad-evidence-heading"
              onKeyDown={event => { if (event.key === 'Escape') closeEvidence(); }}>
              <div className="cad-evidence-bar">
                <h2 id="cad-evidence-heading">{tr('判定依据', 'Evidence')}</h2>
                <button type="button" className="cad-icon-button" aria-label={tr('隐藏判定依据', 'Hide evidence')} onClick={closeEvidence}><X size={16} aria-hidden="true" /></button>
              </div>
              <div className="cad-evidence-scroll" role="region" aria-label={tr('标注详情', 'Annotation details')} tabIndex={0}>
                {selected ? <>
                  <div className="cad-evidence-title"><h3>{selected.name}</h3><span className={'cad-status cad-' + selected.status}>{statusLabel(selected.status)}</span></div>
                  <dl>
                    <dt>{tr('类型', 'Category')}</dt><dd>{categoryLabel(selected.category)}</dd>
                    <dt>{tr('图纸页 / 视图', 'Sheet / view')}</dt><dd>{valueText(selected.location)}</dd>
                    <dt>{tr('配对依据', 'Match basis')}</dt><dd>{valueText(selected.matchBasis)}</dd>
                  </dl>
                  {selected.reason && <div className="cad-evidence-reason">{valueText(selected.reason)}</div>}
                  <dl className="cad-evidence-values">
                    <dt>{tr('英制原标', 'Inch original')}</dt><dd><CadValue value={selected.sourceLabel} kind={selected.category} side="inch" english={language === 'en-US'} /></dd>
                    <dt>{tr('精确换算', 'Exact conversion')}</dt><dd>{valueText(selected.exact)}</dd>
                    <dt>{tr('公制应为', 'Expected metric')}</dt><dd><CadValue value={selected.expectedLabel || selected.expected} kind={selected.category} template={selected.sourceLabel} english={language === 'en-US'} /></dd>
                    <dt>{tr('公制实标', 'Metric shown')}</dt><dd><CadValue value={selected.targetLabel} kind={selected.category} side="metric" peer={selected.sourceLabel} english={language === 'en-US'} /></dd>
                  </dl>
                </> : <p className="cad-evidence-empty">{tr('选择一条标注查看详情。', 'Select an annotation for details.')}</p>}
              </div>
            </aside>}
          </div>
          {report && <div className="cad-panel-footer">
              <div className="cad-footer-summary">
                <span>{tr('显示 ' + visibleRows.length + ' / ' + report.rows.length + ' 项', visibleRows.length + ' of ' + report.rows.length + ' annotations')}</span>
                {report.solidWorksVersion && <span className="cad-engine-version">SOLIDWORKS {report.solidWorksVersion}</span>}
              </div>
              {pageCount > 1 && <div className="cad-pagination">
                <button type="button" className="cad-icon-button" aria-label={tr('上一页结果', 'Previous results page')} disabled={displayPage === 0} onClick={() => changePage(displayPage - 1)}><ChevronLeft size={17} /></button>
                <span>{displayPage + 1} / {pageCount}</span>
                <button type="button" className="cad-icon-button" aria-label={tr('下一页结果', 'Next results page')} disabled={displayPage + 1 >= pageCount} onClick={() => changePage(displayPage + 1)}><ChevronRight size={17} /></button>
              </div>}
          </div>}
        </section>}
      </div>
    </main>
  );
}
