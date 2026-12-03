// SPDX-License-Identifier: MIT OR Apache-2.0
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { open, save } from '@tauri-apps/plugin-dialog';
import { ArrowLeftRight, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck, Download, FolderOpen, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import icon from '../brand/jerrivell-icon.svg';

type Language = 'zh-CN' | 'en-US';
type Translate = (zh: string, en: string) => string;
type Side = 'source' | 'target';
type Status = 'passed' | 'difference' | 'review';
type Scope = 'all' | 'actionItems';
type StatusFilter = Status | Scope;
type Category = 'dimension' | 'thread' | 'geometricTolerance' | 'roughness' | 'angle' | 'mass' | 'area' | 'mixedText';
type Files = Record<Side, string>;
type Row = {
  id: number;
  status: Status;
  category: Category;
  name: string;
  location: string;
  sourceLabel: string;
  targetLabel: string;
  expectedLabel: string;
  expected: string;
  exact: string;
  reason: string;
  matchBasis: string;
};
type Report = {
  solidWorksVersion: string;
  passed: number;
  differences: number;
  review: number;
  source: { warnings: string[] };
  target: { warnings: string[] };
  rows: Row[];
};
type ExportResult = {
  path: string;
  sheetCount: number;
  inlineCount: number;
  unplacedCount: number;
  legendSheetCount: number;
};
type Progress = { jobId: string; message: string; percent?: number | null };
type Operation = { kind: 'validate' | 'export'; jobId: string };
type Notice = { severity: 'error' | 'warning' | 'info'; text: string };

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
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const valueText = (value: string) => value?.trim() || '—';

const progressEnglish: Readonly<Record<string, string>> = {
  '连接 SOLIDWORKS，读取英制原图': 'Connecting to SOLIDWORKS and reading the inch drawing',
  '读取公制目标图': 'Reading the metric drawing',
  '匹配标注并核对换算': 'Matching annotations and verifying conversions',
  '创建公制工程图校审副本': 'Creating the review copy of the metric drawing',
  '在公制工程图上布置旁注与图例': 'Placing review notes and legends on the metric drawing',
  '保存带原生旁注的校审副本': 'Saving the review copy with native annotations',
  'SOLIDWORKS 正在导出 PDF': 'SOLIDWORKS is exporting the PDF',
  'PDF 已保存': 'PDF saved',
};
const evidenceEnglish: Readonly<Record<string, string>> = {
  '同页、同视图、相同标注标识': 'Same sheet, view and annotation identifier',
  '同页同视图的唯一说明或公差框结构': 'Unique note or tolerance frame structure on the same sheet and view',
  '同页同视图的相互唯一位置匹配': 'Mutually unique positions on the same sheet and view',
  '公制图无可靠对应，请核对漏标或位置。': 'No reliable match in the metric drawing. Check for a missing or moved annotation.',
  '英制图无可靠对应，请核对多标或位置。': 'No reliable match in the inch drawing. Check for an extra or moved annotation.',
  '公差框的形位符号、修饰符、基准或分框结构不同。': 'The GD&T symbol, modifier, datum or frame structure differs.',
  '螺纹规格、孔数量或说明文字不同。': 'The thread specification, hole count or note differs.',
  '粗糙度的参数、符号或数值栏位不同。': 'The roughness parameter, symbol or value field differs.',
  '标注文字、符号或尺寸分组不同。': 'The annotation text, symbol or dimension grouping differs.',
  '图面数值分组无法对应。': 'The displayed numeric groups could not be matched.',
  '螺纹规格及说明文字一致。': 'The thread specification and note match.',
  '未读到可核验的数值。': 'No readable values to verify.',
  '英制标注的单位与换算方向不符。': 'The inch annotation unit does not match the conversion direction.',
  '角度值一致。': 'The angles match.',
  '角度应保持 ': 'The angle should remain ',
  '符合粗糙度对照表。': 'Matches the roughness table.',
  '粗糙度对照值应为 ': 'The expected roughness is ',
  '粗糙度对照表未覆盖 ': 'The roughness table does not cover ',
  '螺纹孔区间缺少明确上下限。': 'The threaded hole has no identifiable lower and upper limits.',
  '英制标注无小数位，目标精度待确认。': 'The inch annotation has no decimal places. The target precision needs review.',
  '换算值处于舍入中点，圆整方式待确认。': 'The exact value falls on a rounding midpoint. The rounding method needs review.',
  '公制精度无法表示区间内的上下限。': 'The metric precision cannot represent limits within the original range.',
  '上下限按规则向内圆整。': 'Both limits were rounded inward.',
  '符合单位换算及公制图显示精度。': 'Matches the conversion at the displayed metric precision.',
  '数值与显示精度符合规则。': 'The converted value and displayed precision match.',
  '换算值和精度不符': 'The converted value and precision differ',
  '换算值不符': 'The converted value differs',
  '公制精度不符': 'The metric precision differs',
  '螺纹区间向内圆整不符': 'The thread range is rounded incorrectly',
  '上下限外扩': 'Both limits widen the original range',
  '下限外扩': 'The lower limit widens the original range',
  '上限外扩': 'The upper limit widens the original range',
  '公制标注单位应为 ': 'The metric annotation unit should be ',
  '，应为 ': '. Expected ',
};

function localizedEvidence(text: string, language: Language): string {
  if (language === 'zh-CN') return text;
  if (text === '待确认') return 'Needs review';
  return Object.entries(evidenceEnglish).reduce(
    (value, [source, target]) => value.replaceAll(source, target),
    text,
  ).replaceAll('。', '.');
}

function localizedProgress(text: string, language: Language): string {
  return language === 'zh-CN' ? text : progressEnglish[text] ?? text.replace(/^读取 /, 'Reading ');
}

export default function SolidWorksCompareApp() {
  const [language, setLanguage] = useState<Language>(() =>
    new URLSearchParams(location.search).get('lang') === 'en-US' ? 'en-US' : 'zh-CN');
  const tr: Translate = useCallback((zh, en) => language === 'en-US' ? en : zh, [language]);
  const [files, setFiles] = useState<Files>({ source: '', target: '' });
  const [dragSide, setDragSide] = useState<Side | null>(null);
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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('actionItems');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const mounted = useRef(false);
  const active = useRef<Operation | null>(null);
  const activeDialog = useRef(false);
  const closing = useRef(false);
  const requestingCancel = useRef(false);
  const slots = useRef<Record<Side, HTMLButtonElement | null>>({ source: null, target: null });
  const resultScroll = useRef<HTMLDivElement>(null);
  const filesRef = useRef(files);
  const disabled = dialogOpen || operation !== null;
  const validPair = !!files.source && !!files.target;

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
    setPage(0);
    setStatusFilter('actionItems');
    setCategory('all');
  }

  const setFile = (side: Side, path: string) => {
    if (active.current || closing.current) return;
    if (!/\.slddrw$/i.test(path)) {
      setNotice({ severity: 'error', text: tr('请选择 .SLDDRW 工程图。', 'Choose a .SLDDRW drawing.') });
      return;
    }
    const current = filesRef.current;
    const other = side === 'source' ? current.target : current.source;
    if (other && fileKey(other) === fileKey(path)) {
      setNotice({ severity: 'error', text: tr('请为英制和公制分别选择一份图纸。', 'Choose separate inch and metric drawings.') });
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
      if (mounted.current) setNotice({ severity: 'error', text: message(error) });
    } finally {
      activeDialog.current = false;
      if (mounted.current) setDialogOpen(false);
    }
  };

  const close = async () => {
    if (closing.current) return;
    if (active.current || activeDialog.current) {
      setNotice({
        severity: 'info',
        text: tr('请等待当前操作完成后再关闭工作区。', 'Wait for the current operation to finish before closing the workspace.'),
      });
      return;
    }
    closing.current = true;
    try {
      await invoke('compare_close');
    } catch (error) {
      closing.current = false;
      if (mounted.current) setNotice({ severity: 'error', text: message(error) });
    }
  };

  const eventHandlers = useRef({ setFile, close, tr });
  eventHandlers.current = { setFile, close, tr };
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
        return;
      }
      const x = payload.position.x / window.devicePixelRatio;
      const y = payload.position.y / window.devicePixelRatio;
      const sides: Side[] = ['source', 'target'];
      const side = sides.find(name => {
        const bounds = slots.current[name]?.getBoundingClientRect();
        return bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
      }) ?? null;
      if (payload.type !== 'drop') {
        setDragSide(side);
        return;
      }
      setDragSide(null);
      const { setFile: apply, tr: translate } = eventHandlers.current;
      if (!side || payload.paths.length !== 1) {
        setNotice({
          severity: 'error',
          text: translate('每次拖入一份 .SLDDRW，放到对应的英制或公制位置。', 'Drop one .SLDDRW file at a time on its inch or metric slot.'),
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
    const details = message(error);
    setNotice(details.includes('CAD_CANCELLED')
      ? { severity: 'info', text: tr('已取消验证，可以重新开始。', 'Validation cancelled. You can start again.') }
      : { severity: 'error', text: details });
  };

  const validate = async () => {
    if (!ready || active.current || activeDialog.current || closing.current) return;
    const { source, target } = filesRef.current;
    if (!source || !target) return;
    const job = start('validate');
    resetResult();
    try {
      const result = await cadCall<Report>('validate', { source, target, jobId: job.jobId });
      if (mounted.current && active.current === job) setReport(result);
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  };

  const cancel = async () => {
    const job = active.current;
    if (job?.kind !== 'validate' || requestingCancel.current) return;
    requestingCancel.current = true;
    setCancelling(true);
    try {
      const result = await cadCall<{ accepted: boolean }>('cancel', { jobId: job.jobId });
      if (result.accepted) return;
    } catch (error) {
      if (mounted.current && active.current === job) setNotice({ severity: 'error', text: message(error) });
    }
    if (mounted.current && active.current === job) {
      setCancelling(false);
      requestingCancel.current = false;
    }
  };

  const exportPdf = async () => {
    if (!report || !ready || active.current || activeDialog.current || closing.current) return;
    activeDialog.current = true;
    setDialogOpen(true);
    let path: string | null;
    try {
      const base = fileName(filesRef.current.target).replace(/\.slddrw$/i, '');
      path = await save({
        title: tr('导出标注 PDF，选择新文件名', 'Export annotated PDF to a new file'),
        defaultPath: base + '-' + tr('转换校审', 'unit-review') + '.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', text: message(error) });
      return;
    } finally {
      activeDialog.current = false;
      if (mounted.current) setDialogOpen(false);
    }
    if (!path || !mounted.current || closing.current) return;
    const job = start('export');
    setReceipt(null);
    try {
      const result = await cadCall<ExportResult>('export', { path, scope, jobId: job.jobId });
      if (mounted.current && active.current === job) setReceipt(result);
    } catch (error) {
      jobError(job, error);
    } finally {
      finish(job);
    }
  };

  const openReport = async (path: string) => {
    try {
      await cadCall('open_export', { path });
    } catch (error) {
      if (mounted.current) setNotice({ severity: 'error', text: message(error) });
    }
  };

  const visibleRows = useMemo(() => (report?.rows ?? []).filter(row =>
    (category === 'all' || row.category === category) &&
    (statusFilter === 'all' || (statusFilter === 'actionItems' ? row.status !== 'passed' : row.status === statusFilter))
  ), [report, category, statusFilter]);
  const pageCount = Math.ceil(visibleRows.length / pageSize);
  const displayPage = Math.min(page, Math.max(0, pageCount - 1));
  const pageRows = visibleRows.slice(displayPage * pageSize, (displayPage + 1) * pageSize);
  const selected = pageRows.find(row => row.id === selectedId) ?? pageRows[0];
  const warnings = [...new Set([...(report?.source.warnings ?? []), ...(report?.target.warnings ?? [])])];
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
        <span className="cad-file-browse"><FolderOpen size={15} aria-hidden="true" />{tr('浏览', 'Browse')}</span>
      </button>
    );
  }

  return (
    <main className="cad-workspace">
      <header className="cad-header">
        <span className="cad-brand"><img src={icon} alt="" />Jerrivell PDF</span>
        <span className="cad-header-title">{tr('工程图校审', 'Drawing Verification')}</span>
        <div className="cad-header-actions">
          <button className="cad-language" type="button" aria-label={tr('切换到英语', 'Switch to Chinese')} onClick={() => setLanguage(language === 'zh-CN' ? 'en-US' : 'zh-CN')}>{language === 'zh-CN' ? 'English' : '简体中文'}</button>
          <button className="cad-icon-button" type="button" aria-label={tr('关闭工作区', 'Close workspace')} onClick={() => void close()}><X size={18} /></button>
        </div>
      </header>

      <div className="cad-body">
        <div className="cad-title">
          <h1>{tr('SOLIDWORKS 英寸转毫米校审', 'SOLIDWORKS Inch-to-Millimeter Review')}</h1>
          <p>{tr('用英制原图核对公制目标图的尺寸、标注和公差。', 'Verify dimensions, annotations and tolerances against the inch drawing.')}</p>
        </div>

        <section className="cad-files" aria-label={tr('工程图文件', 'Drawing files')}>
          {fileSlot('source')}
          {fileSlot('target')}
        </section>

        <section className="cad-controls" aria-label={tr('验证与导出', 'Validation and export')}>
          <div className="cad-control-group">
            <button type="button" className="cad-button cad-button-primary" disabled={!ready || !validPair || disabled} onClick={() => void validate()}>
              {operation?.kind === 'validate' ? <LoaderCircle className="cad-spin" size={17} /> : <ClipboardCheck size={17} />}
              {tr('开始验证', 'Start validation')}
            </button>
            <button type="button" className="cad-button cad-swap" aria-label={tr('互换文件', 'Swap drawings')} title={tr('互换英制与公制文件', 'Swap inch and metric drawings')} disabled={!validPair || disabled} onClick={swap}>
              <ArrowLeftRight size={17} />
            </button>
            {operation?.kind === 'validate' && <button type="button" className="cad-button" disabled={cancelling} onClick={() => void cancel()}>
              {cancelling ? tr('正在取消…', 'Cancelling…') : tr('取消验证', 'Cancel validation')}
            </button>}
          </div>
          <div className="cad-control-group">
            <select aria-label={tr('PDF 标注范围', 'PDF annotation scope')} value={scope} disabled={!report || disabled} onChange={event => setScope(event.target.value as Scope)}>
              <option value="actionItems">{tr('差异及待确认', 'Differences and review items')}</option>
              <option value="all">{tr('全部标注', 'All annotations')}</option>
            </select>
            <button type="button" className="cad-button" disabled={!report || !ready || disabled} onClick={() => void exportPdf()}>
              {operation?.kind === 'export' ? <LoaderCircle className="cad-spin" size={17} /> : <Download size={17} />}
              {tr('导出标注 PDF', 'Export annotated PDF')}
            </button>
          </div>
        </section>

        {operation && <div className="cad-progress" role="status" aria-live="polite">
          <span>{cancelling ? tr('正在等待 SOLIDWORKS 停止当前步骤…', 'Waiting for SOLIDWORKS to stop the current step…') :
            progress?.message ? localizedProgress(progress.message, language) :
              operation.kind === 'validate' ? tr('正在准备验证…', 'Preparing validation…') : tr('正在准备公制图校审 PDF…', 'Preparing the metric drawing PDF…')}
          </span>
          <progress aria-label={tr('操作进度', 'Operation progress')} max={100} value={progress?.percent ?? undefined} />
        </div>}
        {!ready && !operation && <div className={connectionError ? 'cad-notice cad-warning' : 'cad-readiness'} role="status">
          <span>{connectionError ? tr('本机校审工作区尚未就绪。', 'The local validation workspace is not ready.') : tr('正在准备本机校审工作区…', 'Preparing the local validation workspace…')}</span>
          {connectionError && <button type="button" className="cad-button" onClick={() => { setConnectionError(false); setPollAttempt(value => value + 1); }}>{tr('重试连接', 'Retry connection')}</button>}
        </div>}

        {notice && <div className={'cad-notice cad-' + notice.severity} role={notice.severity === 'error' ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button type="button" className="cad-icon-button" aria-label={tr('关闭提示', 'Dismiss notice')} onClick={() => setNotice(null)}><X size={16} /></button>
        </div>}

        {receipt && <section className={'cad-receipt cad-notice ' + (receipt.unplacedCount || missingLegends ? 'cad-warning' : 'cad-success')} aria-label={tr('PDF 导出结果', 'PDF export result')}>
          <div role="status">
            <strong>{tr('PDF 已保存', 'PDF saved')}</strong>
            <p>{tr(receipt.sheetCount + ' 页 · ' + receipt.inlineCount + ' 项已放置旁注', receipt.sheetCount + ' sheets · ' + receipt.inlineCount + ' annotations placed')}</p>
            {receipt.unplacedCount > 0 && <p>{tr('有 ' + receipt.unplacedCount + ' 项未找到可靠的旁注位置，请在校审结果中核对。', receipt.unplacedCount + ' items could not be placed on the drawing. Check the validation results.')}</p>}
            {missingLegends > 0 && <p>{tr('有 ' + missingLegends + ' 页未找到放置图例的空位。', 'No clear space for a legend on ' + missingLegends + ' sheets.')}</p>}
            <span className="cad-export-path" title={receipt.path}>{receipt.path}</span>
          </div>
          <button type="button" className="cad-button" onClick={() => void openReport(receipt.path)}>
            <FolderOpen size={15} />{tr('打开 PDF', 'Open PDF')}
          </button>
        </section>}

        {warnings.length > 0 && <details className="cad-notice cad-warning cad-drawing-warnings">
          <summary>{tr('工程图读取提示（' + warnings.length + '）', 'Drawing read notices (' + warnings.length + ')')}</summary>
          <ul>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        </details>}

        <section className="cad-metrics" aria-label={tr('验证结果统计', 'Validation result totals')}>
          {statuses.map(status => {
            const Icon = status === 'difference' ? CircleAlert : status === 'review' ? TriangleAlert : CircleCheck;
            const count = report ? (status === 'difference' ? report.differences : report[status]) : '—';
            return <button key={status} type="button" className={'cad-metric cad-' + status} disabled={!report}
              aria-pressed={statusFilter === status} onClick={() => filterStatus(statusFilter === status ? 'actionItems' : status)}>
              <Icon size={17} aria-hidden="true" /><span>{statusLabel(status)}</span><strong>{count}</strong>
            </button>;
          })}
        </section>

        <div className="cad-results-layout">
          <section className="cad-panel cad-results" aria-labelledby="cad-results-heading">
            <div className="cad-panel-bar">
              <h2 id="cad-results-heading">{tr('验证结果', 'Validation results')}</h2>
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
              </div>
            </div>
            <div className="cad-table-scroll" ref={resultScroll}>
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
                  {pageRows.map(row => <tr key={row.id} data-selected={row.id === selected?.id} onClick={() => setSelectedId(row.id)}>
                    <td><span className={'cad-status cad-' + row.status}>{statusLabel(row.status)}</span></td>
                    <td>
                      <button type="button" className="cad-row-button" aria-current={row.id === selected?.id ? 'true' : undefined}>
                        <strong>{row.name}</strong>
                        <small>{row.location || categoryLabel(row.category)}</small>
                      </button>
                    </td>
                    <td>{valueText(row.sourceLabel)}</td>
                    <td>{valueText(row.exact)}</td>
                    <td>{valueText(row.expectedLabel || row.expected)}</td>
                    <td>{valueText(row.targetLabel)}</td>
                  </tr>)}
                </tbody>
              </table>
              {!pageRows.length && <div className="cad-empty"><ClipboardCheck size={25} aria-hidden="true" />
                <p>{report ?
                  statusFilter === 'actionItems' && category === 'all' && report.passed > 0 ?
                    tr('没有待处理项。选择“全部结论”可查看通过项。', 'No action items. Choose “All statuses” to see passing annotations.') :
                    tr('当前筛选条件下没有结果。', 'No results match the current filters.') :
                  tr('选好两份图纸后开始验证。', 'Choose both drawings to start validation.')}</p>
              </div>}
            </div>
            {report && <div className="cad-panel-footer">
              <span>{tr('显示 ' + visibleRows.length + ' / ' + report.rows.length + ' 项', visibleRows.length + ' of ' + report.rows.length + ' annotations')}</span>
              {pageCount > 1 && <div className="cad-pagination">
                <button type="button" className="cad-icon-button" aria-label={tr('上一页结果', 'Previous results page')} disabled={displayPage === 0} onClick={() => changePage(displayPage - 1)}><ChevronLeft size={17} /></button>
                <span>{displayPage + 1} / {pageCount}</span>
                <button type="button" className="cad-icon-button" aria-label={tr('下一页结果', 'Next results page')} disabled={displayPage + 1 >= pageCount} onClick={() => changePage(displayPage + 1)}><ChevronRight size={17} /></button>
              </div>}
            </div>}
          </section>

          <aside className="cad-panel cad-evidence" aria-labelledby="cad-evidence-heading">
            <h2 id="cad-evidence-heading">{tr('判定依据', 'Evidence')}</h2>
            {selected ? <>
              <div className="cad-evidence-title"><h3>{selected.name}</h3><span className={'cad-status cad-' + selected.status}>{statusLabel(selected.status)}</span></div>
              <dl>
                <dt>{tr('类型', 'Category')}</dt><dd>{categoryLabel(selected.category)}</dd>
                <dt>{tr('图纸页 / 视图', 'Sheet / view')}</dt><dd>{valueText(selected.location)}</dd>
                <dt>{tr('配对依据', 'Match basis')}</dt><dd>{valueText(localizedEvidence(selected.matchBasis, language))}</dd>
              </dl>
              <div className="cad-evidence-reason">{valueText(localizedEvidence(selected.reason, language))}</div>
              <dl className="cad-evidence-values">
                <dt>{tr('英制原标', 'Inch original')}</dt><dd>{valueText(selected.sourceLabel)}</dd>
                <dt>{tr('精确换算', 'Exact conversion')}</dt><dd>{valueText(selected.exact)}</dd>
                <dt>{tr('公制应为', 'Expected metric')}</dt><dd>{valueText(selected.expectedLabel || selected.expected)}</dd>
                <dt>{tr('公制实标', 'Metric shown')}</dt><dd>{valueText(selected.targetLabel)}</dd>
              </dl>
            </> : <p className="cad-evidence-empty">{tr('选择一条标注查看详情。', 'Select an annotation for details.')}</p>}
          </aside>
        </div>
        {report?.solidWorksVersion && <p className="cad-version">SOLIDWORKS {report.solidWorksVersion}</p>}
      </div>
    </main>
  );
}
