// SPDX-License-Identifier: MIT OR Apache-2.0
// Exercise the real App callbacks with deterministic React/native boundaries.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const tick = () => new Promise(resolve => setImmediate(resolve));
const compile = (path, jsx = false) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}) },
}).outputText;
const app = compile('../src/App.tsx', true) + '\nexports.TestWorkspace = AppWorkspace;';
const clone = value => JSON.parse(JSON.stringify(value));
const pageContents = pages => clone(pages).map(({ id, ...content }) => content);
function walk(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { for (const child of node) walk(child, predicate, found); return found; }
  if (predicate(node)) found.push(node);
  walk(node.props?.children, predicate, found); return found;
}
function label(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return Array.isArray(node) ? node.map(label).join('') : label(node.props?.children);
}
const changed = (before, after) => !before || before.length !== after.length || after.some((value, n) => !Object.is(value, before[n]));
async function fixture({ prepare, generate, feature, search, localStorage } = {}) {
  const slots = [], effects = [], listeners = new Map(), nativeEvents = new Map(), pendingFiles = [], calls = [], timers = new Map(), dialogs = [], events = [], cachedImages = new Map();
  let cursor = 0, pending = [], needsRender = true, tree, nextId = 0, timerId = 0, resets = 0;
  let pickerPaths = ['C:\\input.pdf'], pickerDeferred, retainDeferred, savePath = 'C:\\draft.jvp', saveFailure, loadFailure, closeListener;
  const staged = [], directCalls = [];
  const source = { id: 'native-document', path: 'C:\\input.pdf', fileName: 'input.pdf', fileSize: 12000, pageCount: 2, warnings: [],
    pages: [{ index: 0, width: 595, height: 842, rotation: 0 }, { index: 1, width: 595, height: 842, rotation: 0 }] };
  const project = { title: 'Restored project', documents: [{ id: 'restored-source', path: 'memory://restored/source.pdf', fileName: 'source.pdf', fileSize: 3000,
    pageCount: 1, warnings: [], pages: [{ index: 0, width: 595, height: 842, rotation: 0 }] }],
    assets: [{ id: 'restored-image', width: 1, height: 1, dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB' }],
    workspace: [{ id: 'restored-page', documentId: 'restored-source', pageIndex: 0, rotation: 0, width: 595, height: 842, sourceName: 'source.pdf',
      overlays: [{ id: 'restored-text', assetId: 'restored-image', x: .1, y: .2, width: .3, height: .1, opacity: 1,
        textSource: { content: 'Jerry 可编辑文字', color: '#243746', fontSize: 12, bold: false, fontFamily: 'Arial', frame: { width: 120, height: 40, autoHeight: false } } }],
      contentEdits: [], decorations: [] }] };
  const setSlot = (n, value) => { const next = typeof value === 'function' ? value(slots[n]) : value; if (!Object.is(slots[n], next)) { slots[n] = next; needsRender = true; } };
  const react = {
    useState(initial) { const n = cursor++; if (!(n in slots)) slots[n] = typeof initial === 'function' ? initial() : initial; return [slots[n], value => setSlot(n, value)]; },
    useRef(initial) { const n = cursor++; return slots[n] ??= { current: initial }; },
    useMemo(factory, deps) { const n = cursor++; if (changed(slots[n]?.deps, deps)) slots[n] = { deps, value: factory() }; return slots[n].value; },
    useEffect(callback, deps) { const n = cursor++; if (changed(effects[n]?.deps, deps)) pending.push(() => { effects[n]?.cleanup?.(); effects[n] = { deps, cleanup: callback() }; }); },
  };
  react.useCallback = (callback, deps) => react.useMemo(() => callback, deps); react.useLayoutEffect = react.useEffect;
  class HTMLElement { tagName = 'DIV'; isContentEditable = false; closest() { return null; } }
  class HTMLInputElement extends HTMLElement { tagName = 'INPUT'; type = 'text'; }
  const window = { __TAURI_INTERNALS__: {},
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; }, clearTimeout(id) { timers.delete(id); },
  };
  const backend = {
    isDesktop: () => true, cancelledRequest: 'REQUEST_CANCELLED', sessionInvalidatedEvent: 'session-invalidated',
    pageReference: page => ({ documentId: page.documentId, pageIndex: page.pageIndex, rotation: page.rotation, ...(page.overlays?.length ? { overlays: page.overlays } : {}) }),
    resetBackendQueue() { resets++; events.push('reset'); cachedImages.clear(); },
    hydrateImageAssets(images) { events.push('hydrate'); for (const image of images) cachedImages.set(image.id, image); },
    stageImageAsset(dataUrl) {
      let resolve, reject;
      const registered = new Promise((done, fail) => { resolve = done; reject = fail; });
      const image = { id: `staged-${staged.length + 1}`, registered, dataUrl, resolve, reject };
      staged.push(image); return image;
    },
    errorMessage: error => String(error?.message ?? error),
    async backend(command, args) {
      calls.push({ command, args }); events.push(command);
      if (command === 'get_backend_status') return { engineReady: true };
      if (command === 'get_startup_files' || command === 'drain_open_requests') return pendingFiles.splice(0);
      if (command === 'open_document') return args.path === source.path ? source : { ...source, id: 'native-' + args.path, path: args.path, fileName: args.path.split(/[\\/]/).at(-1) };
      if (command === 'close_all_documents') return;
      if (command === 'retain_documents') { if (retainDeferred) await retainDeferred; return; }
      if (command === 'save_editable_project') { if (saveFailure) throw saveFailure; return { path: args.path, pageCount: args.pages.length }; }
      if (command === 'load_editable_project') { if (loadFailure) throw loadFailure; return clone(project); }
      if (command === 'search_pages' && search) return search(args);
      if (command === 'generate_pages' && generate) return generate(args.request);
      if (command === 'edit_feature' && feature) return feature(args.request);
      if (command === 'inspect_page_content') return { objects: [], totalObjects: 0, truncated: false, warnings: [] };
      throw new Error(`Unexpected native command: ${command}`);
    },
  };
  const nativeWindow = { async onCloseRequested(callback) { closeListener = callback; return () => { closeListener = null; }; }, async onDragDropEvent() { return () => {}; }, async destroy() {} };
  const i18n = { translate: (zh, en) => en ?? zh, useI18n: () => ({ language: 'en-US', setLanguage() {} }), I18nProvider: 'I18nProvider' };
  const modules = new Map();
  function require(name) {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (name === './backend') return backend;
    if (name === '@tauri-apps/api/core') return { async invoke(command, args) { assert.equal(command, 'open_compare_workspace'); directCalls.push({command,args}); } };
    if (name === './i18n') return i18n;
    if (name === './editableOverlays' && prepare) return { prepareEditableOverlays: prepare };
    if (name === '@tauri-apps/plugin-dialog') return {
      async open(options) { dialogs.push({ kind: 'open', options }); if (pickerDeferred) { const deferred = pickerDeferred; pickerDeferred = null; return deferred; } return pickerPaths; },
      async save(options) { dialogs.push({ kind: 'save', options }); return savePath; },
    };
    if (name === '@tauri-apps/api/webviewWindow') return { getCurrentWebviewWindow: () => nativeWindow };
    if (name === '@tauri-apps/api/event') return { async listen(name, callback) { nativeEvents.set(name, callback); return () => nativeEvents.delete(name); } };
    if (name.endsWith('.css')) return {};
    if (name === 'lucide-react' || name.startsWith('./components/')) return new Proxy({}, { get: (_, key) => String(key) });
    if (name.endsWith('.svg')) return 'own-project-icon.svg';
    const path = `${name.replace(/^\.\//, '')}.ts`;
    if (!modules.has(path)) {
      const exports = {}; vm.runInNewContext(compile(`../src/${path}`), { exports, require, console, localStorage }); modules.set(path, exports);
    }
    return modules.get(path);
  }
  const exports = {};
  vm.runInNewContext(app, { exports, require, localStorage, window, console, HTMLElement, HTMLInputElement, crypto: { randomUUID: () => `page-${++nextId}` }, Set, Map, Date });
  function render() { if (!needsRender) return tree; needsRender = false; cursor = 0; pending = []; tree = exports.TestWorkspace(); for (const effect of pending) effect(); return tree; }
  async function settle() { for (let n = 0; n < 14; n++) { render(); await tick(); if (!needsRender && n > 2) break; } render(); }
  const find = predicate => { render(); return walk(tree, predicate)[0]; };
  const component = name => find(node => node.type === name);
  const button = text => find(node => node.type === 'button' && (label(node) === text || node.props['aria-label'] === text));
  const pages = () => component('PdfViewer')?.props.pages ?? [];
  const isDirty = () => Boolean(find(node => node.props?.className === 'status-dot modified'));
  const counts = command => calls.filter(call => call.command === command).length;
  const tabs = () => walk(render(), node => node.props?.role === 'tab');
  const tab = name => tabs().find(node => label(node) === name);
  async function activate(name) { const target = tab(name); assert.ok(target, `Expected tab ${name}`); target.props.onClick(); await settle(); }
  function key(value, shift = false) { render(); const event = { key: value, ctrlKey: true, metaKey: false, shiftKey: shift, target: new HTMLElement(), preventDefault() { this.prevented = true; } };
    for (const listener of [...listeners.get('keydown') ?? []]) listener(event); return event;
  }
  async function open(paths = [source.path]) { pickerPaths = paths; const opening = find(node => node.type === 'button' && node.props.className === 'rail-button rail-open'); opening.props.onClick(); await settle(); }
  async function edit() { const rotate = find(node => node.type === 'button' && node.props.title?.includes('旋转') && node.props.className?.includes('tool-button')); rotate.props.onClick(); await settle(); }
  async function overlayHandles() {
    const toggle = find(node => node.type === 'button' && node.props.className?.includes('content-edit-button'));
    if (!toggle.props['aria-pressed']) { toggle.props.onClick(); await settle(); }
    const viewer = component('PdfViewer');
    const controls = viewer.props.controls(viewer.props.pages[0], true, false, () => {});
    const handles = walk(controls, node => node.type === 'OverlayHandles')[0];
    assert.ok(handles, 'Production PdfViewer controls expose the added-content handles');
    return handles;
  }
  await settle();
  return { render, settle, button, component, pages, isDirty, counts, calls, directCalls, dialogs, events, cachedImages, staged, key, open, edit, overlayHandles, tabs, tab, activate,
    get resets() { return resets; }, get project() { return project; },
    saveTo(path) { savePath = path; }, failSave(error) { saveFailure = error; }, failLoad(error) { loadFailure = error; },
    deferPicker() { let resolve; pickerDeferred = new Promise(done => resolve = done); return paths => resolve(paths); },
    deferRetain() { let resolve; retainDeferred = new Promise(done => resolve = done); return () => { resolve(); retainDeferred = null; }; },
    async searchFor(value) {
      const field = find(node => node.type === 'input' && node.props['aria-label'] === '查找文档中的文字');
      assert.ok(field, 'The search field is open');
      field.props.onChange({ target: { value } }); await settle();
      const scheduled = [...timers.values()]; timers.clear();
      for (const callback of scheduled) void callback();
      await settle();
    },
    searchResult() { return find(node => node.type === 'button' && node.props.className?.startsWith('search-result ')); },
    async submitImport() { const form = find(node => node.type === 'form' && node.props.className === 'modal import-modal'); assert.ok(form, 'The selected PDFs await an import decision'); form.props.onSubmit({ preventDefault() {} }); await settle(); },
    importDialog() { return find(node => node.type === 'form' && node.props.className === 'modal import-modal'); },
    nativeClose() { const event = { preventDefault() { this.prevented = true; } }; closeListener(event); return event; },
    beforeUnload() { const event = { preventDefault() { this.prevented = true; } }; for (const listener of listeners.get('beforeunload') ?? []) listener(event); return event; },
    async external(paths) { pendingFiles.push(...paths); const callback = nativeEvents.get('jerrivell://open-files'); assert.ok(callback, 'The production listener is attached before an external request'); callback({ payload: null }); await settle(); },
    cleanup() { for (const effect of effects) effect?.cleanup?.(); },
  };
}

// Opening comparison is a separate native window operation. It cannot queue a
// PDF worker request, reset the editor or change its unsaved page plan.
{
  const ui=await fixture();await ui.open();await ui.edit();const snapshot=clone(ui.pages());
  ui.button('Drawing Review').props.onClick();await ui.settle();
  assert.equal(ui.directCalls.length,1);assert.equal(ui.directCalls[0].command,'open_compare_workspace');
  assert.equal(ui.counts('open_compare_workspace'),0);assert.deepEqual(clone(ui.pages()),snapshot);
  assert.equal(ui.isDirty(),true);assert.equal(ui.resets,0);ui.cleanup();
}

// A live inline draft is outside committed workspace history. The production
// controls callback must block window/document close and both save paths until
// the text editor reports that it has finished or cancelled the draft.
{
  const ui = await fixture(); await ui.open();
  const handles = await ui.overlayHandles(), snapshot = clone(ui.pages()), closes = ui.counts('close_all_documents');
  handles.props.onEditingChange(true);
  assert.equal(ui.nativeClose().prevented, true, 'Native window close must preserve an uncommitted inline draft');
  const unloading = ui.beforeUnload(); assert.equal(unloading.prevented, true); assert.equal(unloading.returnValue, '');
  ui.key('w'); ui.key('s', true); ui.key('s'); await ui.settle();
  assert.equal(ui.counts('close_all_documents'), closes); assert.equal(ui.counts('save_editable_project'), 0);
  assert.equal(ui.component('ExportDialog'), undefined, 'Uncommitted inline text cannot be exported as an old PDF snapshot');
  assert.equal(ui.dialogs.filter(dialog => dialog.kind === 'save').length, 0);
  assert.deepEqual(clone(ui.pages()), snapshot);
  handles.props.onEditingChange(false);
  assert.notEqual(ui.nativeClose().prevented, true, 'A clean committed workspace can close normally after inline editing ends');
  ui.key('s', true); await ui.settle(); assert.equal(ui.counts('save_editable_project'), 1);
  ui.key('s'); await ui.settle(); assert.ok(ui.component('ExportDialog'));
  ui.component('ExportDialog').props.onClose(); await ui.settle(); ui.cleanup();
}

// Text and its reattached leader are one staged transaction. If either native
// asset registration fails, remove the complete batch from current and copied
// pages and every undo/redo snapshot, including the asset that already succeeded.
// Fail it while another tab's close is awaiting retain_documents: restoring an
// older pre-await snapshot must not resurrect the failed staged assets.
{
  const text = { id: 'batch-text', assetId: '', x: .2, y: .2, width: .3, height: .1, opacity: 1,
    textSource: { content: 'Batch text', fontFamily: 'Arial', fontSize: 12, bold: false, color: '#243746', frame: { width: 120, height: 40, autoHeight: false } } };
  const leader = { id: 'batch-leader', assetId: '', x: .1, y: .1, width: .2, height: .2, opacity: 1, leaderFor: text.id,
    markSource: { color: '#243746', geometry: { tool: 'callout', points: [{ x: .12, y: .12 }, { x: .2, y: .25 }, { x: .21, y: .25 }],
      bounds: { x: .1, y: .1, width: .2, height: .2 }, pageWidth: 595, pageHeight: 842, lineWidth: 2, arrowHeads: 'start' } } };
  const ui = await fixture({ prepare: (_previous, requested) => ({ overlays: requested,
    images: [{ id: text.id, dataUrl: 'data:image/png;base64,TEXT' }, { id: leader.id, dataUrl: 'data:image/png;base64,LEADER' }] }) });
  await ui.open(); const handles = await ui.overlayHandles();
  handles.props.onChange([text, leader]); await ui.settle();
  assert.equal(ui.staged.length, 2); assert.equal(ui.pages()[0].overlays.length, 2);
  const ids = new Set(ui.staged.map(item => item.id));
  assert.ok(ui.pages()[0].overlays.every(item => ids.has(item.assetId)));
  ui.button('Duplicate pages').props.onClick(); await ui.settle();
  assert.equal(ui.pages().length, 3); assert.equal(ui.pages().filter(page => page.overlays?.some(item => ids.has(item.assetId))).length, 2);
  await ui.open(['C:\\other.pdf']); const unrelated = clone(ui.pages());
  const releaseRetain = ui.deferRetain(); ui.key('w'); await ui.settle();
  assert.equal(ui.counts('retain_documents'), 1); assert.equal(ui.tabs().length, 2);
  assert.equal(ui.tab('other.pdf').props['aria-selected'], true, 'Keep the closing PDF mounted until native retention finishes');
  ui.staged[0].resolve({ id: 'native-success', dataUrl: 'data:image/png;base64,TEXT', width: 1, height: 1 }); await ui.settle();
  ui.staged[1].reject(new Error('Leader registration failed')); await ui.settle();
  assert.deepEqual(clone(ui.pages()), unrelated, 'Late failure in an inactive tab cannot alter the current PDF');
  releaseRetain(); await ui.settle();
  assert.equal(ui.tabs().length, 1); assert.equal(ui.tab('input.pdf').props['aria-selected'], true);
  const noFailedReferences = () => {
    for (const page of ui.pages()) {
      assert.ok(!(page.overlays ?? []).some(item => ids.has(item.assetId)), 'A failed staged batch cannot survive on the original or copied page');
      const parents = new Set((page.overlays ?? []).filter(item => item.textSource).map(item => item.id));
      assert.ok((page.overlays ?? []).every(item => !item.leaderFor || parents.has(item.leaderFor)), 'Rollback cannot leave a dangling text leader');
    }
  };
  noFailedReferences(); ui.key('z'); await ui.settle(); noFailedReferences(); ui.key('z'); await ui.settle(); noFailedReferences();
  ui.key('z', true); await ui.settle(); noFailedReferences(); ui.key('z', true); await ui.settle(); noFailedReferences();
  assert.equal(ui.pages().length, 3, 'Redo restores page organization while failed resources remain removed');
  ui.cleanup();
}

// Project saves and PDF exports have separate native/UI paths. Cancelled/failed
// project saves retain edits and the previous default save location.
{
  const ui = await fixture(); await ui.open(); await ui.edit(); assert.ok(ui.isDirty());
  const initial = clone(ui.pages());
  ui.saveTo(null); assert.equal(ui.key('s', true).prevented, true); await ui.settle();
  assert.equal(ui.counts('save_editable_project'), 0); assert.ok(ui.isDirty()); assert.equal(ui.component('ExportDialog'), undefined);
  ui.saveTo('C:\\draft.jvp'); ui.failSave(new Error('Project disk write failed'));
  ui.key('s', true); await ui.settle(); assert.equal(ui.counts('save_editable_project'), 1); assert.ok(ui.isDirty()); assert.deepEqual(clone(ui.pages()), initial);
  ui.failSave(null); ui.saveTo('C:\\Jerry\\finished.jvp'); ui.key('s', true); await ui.settle();
  assert.equal(ui.counts('save_editable_project'), 2); assert.equal(ui.isDirty(), false); assert.equal(ui.component('ExportDialog'), undefined);
  assert.deepEqual(clone(ui.calls.filter(call => call.command === 'save_editable_project').at(-1).args.pages), initial);
  await ui.edit(); assert.ok(ui.isDirty()); ui.key('s'); await ui.settle();
  const exporting = ui.component('ExportDialog'); assert.ok(exporting, 'Ctrl+S opens the PDF export review');
  assert.equal(ui.counts('save_editable_project'), 2); exporting.props.onClose(); await ui.settle(); assert.ok(ui.isDirty());
  ui.saveTo(null); ui.key('s', true); await ui.settle();
  assert.equal(ui.dialogs.filter(dialog => dialog.kind === 'save').at(-1).options.defaultPath, 'C:\\Jerry\\finished.jvp'); assert.ok(ui.isDirty());
  ui.cleanup();
}

// A rejected project does not close the worker, reset history, or clear images.
// A successful restore opens its own history and hydrates its assets without
// resetting any existing tab or dropping already cached images.
{
  const ui = await fixture(); await ui.open(); const snapshot = clone(ui.pages()), resets = ui.resets, closes = ui.counts('close_all_documents');
  ui.failLoad(new Error('PROJECT_INVALID: damaged PNG')); await ui.open(['C:\\portable.jvp']);
  assert.equal(ui.counts('load_editable_project'), 1); assert.equal(ui.resets, resets); assert.equal(ui.counts('close_all_documents'), closes);
  assert.deepEqual(clone(ui.pages()), snapshot); assert.equal(ui.isDirty(), false);
  ui.cachedImages.set('existing-image', { id: 'existing-image', dataUrl: 'existing-data' });
  ui.failLoad(null); await ui.open(['C:\\portable.jvp']);
  assert.equal(ui.resets, resets); assert.equal(ui.counts('close_all_documents'), closes);
  assert.equal(ui.tabs().length, 2); assert.equal(ui.cachedImages.get('existing-image').dataUrl, 'existing-data');
  const restored = clone(ui.pages());
  assert.notEqual(restored[0].id, ui.project.workspace[0].id, 'Opening a project assigns fresh workspace page identities');
  assert.ok(restored.every(page => !snapshot.some(previous => previous.id === page.id)), 'Page keys cannot collide across open tabs');
  assert.deepEqual(pageContents(restored), pageContents(ui.project.workspace)); assert.equal(ui.isDirty(), false);
  assert.equal(ui.cachedImages.get('restored-image').dataUrl, ui.project.assets[0].dataUrl);
  const loadIndex = ui.events.lastIndexOf('load_editable_project');
  assert.deepEqual(ui.events.slice(loadIndex, loadIndex + 2), ['load_editable_project', 'hydrate']);
  const undo = ui.button('撤销'); assert.equal(undo.props.disabled, true, 'Restored project starts with a fresh history');
  await ui.edit(); assert.ok(ui.isDirty()); ui.key('z'); await ui.settle(); assert.deepEqual(clone(ui.pages()), restored); assert.equal(ui.isDirty(), false);
  ui.saveTo(null); ui.key('s', true); await ui.settle();
  assert.equal(ui.dialogs.filter(dialog => dialog.kind === 'save').at(-1).options.defaultPath, 'C:\\portable.jvp');
  const before = ui.counts('load_editable_project'), count = ui.resets;
  await ui.open(['C:\\portable.jvp', 'C:\\extra.pdf']); assert.equal(ui.counts('load_editable_project'), before); assert.equal(ui.resets, count);
  assert.deepEqual(clone(ui.pages()), restored);
  await ui.activate('input.pdf'); assert.deepEqual(clone(ui.pages()), snapshot); assert.equal(ui.isDirty(), false);
  ui.cleanup();
}

// Opening another file never replaces a dirty workspace. Both histories and
// save locations survive switching; duplicate project opens only activate it.
{
  const ui = await fixture(); await ui.open(); await ui.edit(); const snapshot = clone(ui.pages()), before = ui.resets;
  await ui.open(['C:\\replacement.jvp']);
  assert.equal(ui.button('Save project and open'), undefined); assert.equal(ui.counts('load_editable_project'), 1);
  assert.equal(ui.tabs().length, 2); assert.equal(ui.resets, before); assert.deepEqual(pageContents(ui.pages()), pageContents(ui.project.workspace));
  await ui.activate('input.pdf'); assert.deepEqual(clone(ui.pages()), snapshot); assert.ok(ui.isDirty());
  ui.saveTo(null); ui.key('s', true); await ui.settle();
  assert.equal(ui.counts('save_editable_project'), 0); assert.ok(ui.isDirty());
  ui.saveTo('C:\\preserved-input.jvp'); ui.failSave(new Error('Save failed')); ui.key('s', true); await ui.settle();
  assert.equal(ui.counts('save_editable_project'), 1); assert.deepEqual(clone(ui.pages()), snapshot); assert.ok(ui.isDirty());
  ui.failSave(null); ui.key('s', true); await ui.settle(); assert.equal(ui.isDirty(), false);
  await ui.activate('Restored project'); await ui.edit(); const projectEdits = clone(ui.pages());
  await ui.activate('input.pdf'); assert.deepEqual(clone(ui.pages()), snapshot); assert.equal(ui.isDirty(), false);
  await ui.open(['c:/replacement.JVP']);
  assert.equal(ui.counts('load_editable_project'), 1); assert.equal(ui.tabs().length, 2);
  assert.deepEqual(clone(ui.pages()), projectEdits); assert.ok(ui.isDirty());
  ui.saveTo(null); ui.key('s', true); await ui.settle();
  assert.equal(ui.dialogs.filter(dialog => dialog.kind === 'save').at(-1).options.defaultPath, 'C:\\replacement.jvp');
  ui.cleanup();
}

// External arrivals wait behind a modal. A duplicate-only batch must not stall
// the later queued file once the modal closes (React may batch busy true/false).
{
  const ui = await fixture(); await ui.open(); await ui.edit(); const original = clone(ui.pages());
  ui.key('p'); await ui.settle(); assert.ok(ui.component('PrintDialog'));
  await ui.external(['C:\\input.pdf']); await ui.external(['C:\\queued.pdf']);
  assert.equal(ui.tabs().length, 1); assert.equal(ui.counts('open_document'), 1);
  ui.component('PrintDialog').props.onClose(); await ui.settle();
  assert.equal(ui.tabs().length, 2, 'A queued duplicate activation cannot leave later external requests stranded');
  assert.equal(ui.pages()[0].sourceName, 'queued.pdf');
  await ui.activate('input.pdf'); assert.deepEqual(clone(ui.pages()), original); assert.ok(ui.isDirty());
  ui.cleanup();
}

// A saved project's path becomes another identity for its existing tab. Opening
// that path must preserve both the saved tab and another dirty tab without a load.
{
  const ui = await fixture(); await ui.open(); await ui.edit();
  ui.saveTo('C:\\Jerry\\current.jvp'); ui.key('s', true); await ui.settle();
  const saved = clone(ui.pages()); assert.equal(ui.isDirty(), false);
  await ui.open(['C:\\second.pdf']); await ui.edit(); const other = clone(ui.pages());
  const loads = ui.counts('load_editable_project');
  await ui.open(['c:/jerry/CURRENT.JVP']);
  assert.equal(ui.counts('load_editable_project'), loads, 'A saved project alias must activate its existing tab instead of loading duplicate resources');
  assert.equal(ui.tabs().length, 2); assert.equal(ui.tab('input.pdf').props['aria-selected'], true);
  assert.deepEqual(clone(ui.pages()), saved); assert.equal(ui.isDirty(), false);
  ui.saveTo(null); ui.key('s', true); await ui.settle();
  assert.equal(ui.dialogs.filter(dialog => dialog.kind === 'save').at(-1).options.defaultPath, 'C:\\Jerry\\current.jvp');
  await ui.activate('second.pdf'); assert.deepEqual(clone(ui.pages()), other); assert.ok(ui.isDirty());
  ui.cleanup();
}

// Add PDF owns its original target through the native picker and import modal.
// External arrivals are queued, and even a direct tab callback cannot switch
// the target while the OS picker is pending.
{
  const ui = await fixture(); await ui.open(); await ui.edit(); const original = clone(ui.pages());
  await ui.open(['C:\\existing.pdf']); await ui.activate('input.pdf');
  const resolvePicker = ui.deferPicker(); ui.key('o', true); await ui.settle();
  await ui.external(['C:\\external.pdf']);
  await ui.activate('existing.pdf');
  assert.equal(ui.tab('input.pdf').props['aria-selected'], true, 'A native Add PDF picker keeps its original tab selected');
  assert.equal(ui.tabs().length, 2); assert.equal(ui.counts('open_document'), 2);
  resolvePicker(['C:\\insert.pdf']); await ui.settle();
  assert.ok(ui.importDialog()); assert.equal(ui.tab('input.pdf').props['aria-selected'], true);
  assert.equal(ui.tabs().length, 2, 'The external PDF still waits behind the import decision');
  await ui.submitImport();
  assert.equal(ui.tabs().length, 3); assert.equal(ui.tab('external.pdf').props['aria-selected'], true);
  assert.equal(ui.pages().length, 2); assert.ok(ui.pages().every(page => page.sourceName === 'external.pdf'));
  await ui.activate('input.pdf');
  assert.equal(ui.pages().length, 4);
  assert.deepEqual(clone(ui.pages().filter(page => page.sourceName === 'input.pdf')), original, 'Import retains the original PDF pages and edits');
  assert.equal(ui.pages().filter(page => page.sourceName === 'insert.pdf').length, 2, 'Only the original target receives the selected pages');
  assert.ok(ui.isDirty());
  await ui.activate('existing.pdf'); assert.equal(ui.pages().length, 2); assert.ok(ui.pages().every(page => page.sourceName === 'existing.pdf'));
  assert.deepEqual(ui.calls.filter(call => call.command === 'open_document').map(call => call.args.path), ['C:\\input.pdf', 'C:\\existing.pdf', 'C:\\insert.pdf', 'C:\\external.pdf']);
  ui.cleanup();
}

// Cancelling the native picker releases its gate too; it cannot strand a file
// that arrived while the user was choosing a PDF.
{
  const ui = await fixture(); await ui.open(); const original = clone(ui.pages());
  const resolvePicker = ui.deferPicker(); ui.key('o', true); await ui.settle();
  await ui.external(['C:\\after-cancel.pdf']);
  assert.equal(ui.tabs().length, 1); assert.equal(ui.tab('input.pdf').props['aria-selected'], true);
  resolvePicker(null); await ui.settle();
  assert.equal(ui.importDialog(), undefined); assert.equal(ui.tabs().length, 2);
  assert.equal(ui.tab('after-cancel.pdf').props['aria-selected'], true);
  await ui.activate('input.pdf'); assert.deepEqual(clone(ui.pages()), original); assert.equal(ui.isDirty(), false);
  ui.cleanup();
}
console.log('Project App workflow: inline-draft guards; inactive-tab staged rollback during deferred native retention; copied-page undo/redo; distinct save/export paths; non-destructive project tabs and aliases; per-tab history/save locations; modal/duplicate external queues; native picker target ownership and cancellation passed.');

{
  let fail = true;
  const ui = await fixture({ generate(request) {
    assert.equal(request.kind, 'eraseRegions');
    if (fail) throw new Error('Unsupported page clip');
    return { id: 'erased-page-source', path: 'memory://generated/erased.pdf', fileName: 'erased.pdf',
      pageCount: 1, warnings: [], pages: [{ index: 0, width: 595, height: 842, rotation: 0 }] };
  } });
  await ui.open(['C:\\drawing.jvp']);
  const before = clone(ui.pages());
  ui.button('Mark').props.onClick(); await ui.settle();
  const toolbar = ui.component('MarkToolbar');
  assert.equal(toolbar.props.selected, undefined);
  toolbar.props.onEraseRegions(); await ui.settle();
  let dialog = ui.component('PageEraseDialog');
  assert.deepEqual(clone(dialog.props.page), before[0]);
  dialog.props.onClose(); await ui.settle();
  assert.equal(ui.component('PageEraseDialog'), undefined);
  assert.equal(ui.counts('generate_pages'), 0, 'Cancelling a selection leaves the current page unchanged');
  assert.deepEqual(clone(ui.pages()), before);
  toolbar.props.onEraseRegions(); await ui.settle(); dialog = ui.component('PageEraseDialog');
  const regions = [[{ x: .1, y: .2 }, { x: .4, y: .2 }, { x: .4, y: .5 }, { x: .1, y: .5 }],
    [{ x: .6, y: .55 }, { x: .8, y: .55 }, { x: .75, y: .8 }]];
  await assert.rejects(dialog.props.onApply(regions), /Unsupported page clip/); await ui.settle();
  assert.ok(ui.component('PageEraseDialog'));
  assert.deepEqual(clone(ui.pages()), before, 'A native failure leaves pages and undo history intact');
  assert.equal(ui.isDirty(), false);
  fail = false;
  await dialog.props.onApply(regions); await ui.settle();
  const request = ui.calls.filter(call => call.command === 'generate_pages').at(-1).args.request;
  assert.deepEqual(clone(request.regions), regions);
  assert.equal(request.page.documentId, before[0].documentId);
  assert.equal(ui.component('PageEraseDialog'), undefined);
  const after = clone(ui.pages());
  assert.equal(after[0].id, before[0].id, 'Replacing the native backing keeps the workspace page identity');
  assert.equal(after[0].documentId, 'erased-page-source');
  assert.deepEqual(after[0].overlays, before[0].overlays, 'Added text remains separately editable');
  assert.equal(ui.isDirty(), true);
  ui.button('撤销').props.onClick(); await ui.settle();
  assert.deepEqual(clone(ui.pages()), before);
  ui.button('重做').props.onClick(); await ui.settle();
  assert.deepEqual(clone(ui.pages()), after);
  ui.cleanup();
}
console.log('PASS: App pages eraser opens without an overlay, cancels without mutations, retries a failed apply, preserves editable overlays and uses one undo/redo step');

{
  const saved = new Map();
  const localStorage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) };
  const first = await fixture({ localStorage });
  await first.open(['C:\\input.pdf', 'C:\\second.pdf']);
  first.component('ReaderSplitButtons').props.change('left-right'); await first.settle();
  const readers = ui => walk(ui.render(), node => node.type === 'PdfViewer');
  const peer = readers(first).find(node => node.props.pages[0].sourceName === 'input.pdf').props;
  peer.onZoom({ fitPercent: 150 }); peer.onActiveChange(peer.pages[1].id); await first.settle();
  first.cleanup();
  const stored = saved.get('jerrivell.pdf.recent.v1');
  assert.ok(stored && !/password|overlays|documentId|data:image|savedSignature/i.test(stored));
  const second = await fixture({ localStorage });
  const recent = () => second.component('RecentFiles').props;
  assert.equal(recent().items.length, 2);
  recent().restore(); await second.settle();
  assert.equal(second.tabs().length, 2);
  assert.equal(second.component('ReaderSplitButtons').props.direction, 'left-right');
  assert.equal(second.tab('second.pdf').props['aria-selected'], true);
  const restored = readers(second).find(node => node.props.pages[0].sourceName === 'input.pdf').props;
  assert.equal(restored.zoom.fitPercent, 150);
  assert.equal(restored.viewRestore.focusId, restored.pages[1].id);
  recent().items.find(item => item.name === 'input.pdf').open(); await second.settle();
  assert.equal(second.tab('input.pdf').props['aria-selected'], true);
  assert.equal(second.counts('open_document'), 2, 'Reopening an existing tab must reuse the live tab');
  recent().clear(); await second.settle();
  assert.equal(recent().items.length, 0);
  assert.equal(recent().restore, undefined);
  assert.equal(second.tabs().length, 2);
  second.cleanup();
  console.log('PASS: restored recent tabs, page, zoom and split view from metadata only');
}

{
  const ui = await fixture();
  await ui.open(['C:\\input.pdf', 'C:\\second.pdf', 'C:\\third.pdf']);
  await ui.activate('second.pdf');
  const viewers = () => walk(ui.render(), node => node.type === 'PdfViewer');
  const readerFor = name => viewers().find(node => node.props.pages[0].sourceName === name);
  const split = () => ui.component('ReaderSplitButtons');
  split().props.change('left-right'); await ui.settle();
  assert.equal(split().props.direction, 'left-right');
  assert.deepEqual(viewers().map(node => node.props.pages[0].sourceName), ['second.pdf', 'input.pdf']);

  const peerHeader = () => walk(ui.render(), node => node.type === 'SplitPaneHeader').find(node => !node.props.active);
  peerHeader().props.fit(); await ui.settle();
  assert.equal(readerFor('input.pdf').props.zoom, 'page');
  assert.equal(readerFor('second.pdf').props.zoom, 'fit');
  const peer = readerFor('input.pdf').props;
  peer.onZoom({fitPercent: 150}); peer.onActiveChange(peer.pages[1].id); await ui.settle();
  assert.equal(readerFor('second.pdf').props.zoom, 'fit');
  assert.equal(ui.tab('second.pdf').props['aria-selected'], true, 'Scrolling the other pane leaves this editing workspace active');
  const view = { atStart: false, anchor: { id: peer.pages[1].id, x: .5, y: .5, viewportX: 200, viewportY: 180 } };
  peer.captureView.current = () => view;
  peer.onPagePointerDown(peer.pages[1].id); await ui.settle();
  assert.equal(ui.tab('input.pdf').props['aria-selected'], true);
  assert.deepEqual(clone(readerFor('input.pdf').props.viewRestore.view), view);
  assert.equal(readerFor('input.pdf').props.zoom.fitPercent, 150);
  await ui.edit();
  assert.equal(readerFor('input.pdf').props.pages[1].rotation, 90);
  assert.ok(readerFor('second.pdf').props.pages.every(page => page.rotation === 0));

  split().props.change('top-bottom'); await ui.settle();
  assert.equal(split().props.direction, 'top-bottom');
  peerHeader().props.choose(ui.tab('third.pdf').props.id.slice('document-tab-'.length)); await ui.settle();
  assert.deepEqual(viewers().map(node => node.props.pages[0].sourceName), ['third.pdf', 'input.pdf']);
  split().props.change('top-bottom'); await ui.settle();
  assert.equal(viewers().length, 1);
  assert.equal(viewers()[0].props.pages[0].sourceName, 'input.pdf');
  assert.equal(ui.tabs().length, 3);
  assert.equal(ui.counts('open_document'), 3, 'Changing panes reuses the existing open documents');
  ui.cleanup();
}
console.log('PASS: Split reader keeps independent scroll and zoom, edits the active document, reuses tabs, and switches both layouts');

{
  const pending = new Map();
  const ui = await fixture({ search: ({ query }) => new Promise(resolve => pending.set(query, resolve)) });
  await ui.open(); ui.key('f'); await ui.settle();
  await ui.searchFor('old'); await ui.searchFor('new');
  const box = { x: .1, y: .8, width: .2, height: .04 };
  const hit = { pageIndex: 0, matchCount: 1, preview: 'new', rects: [box] };
  pending.get('new')([hit]); await ui.settle();
  const highlight = () => {
    const viewer = ui.component('PdfViewer');
    const controls = viewer.props.controls(viewer.props.pages[0], true, false, () => {});
    return walk(controls, node => node.type === 'PageSearchHighlight')[0]?.props.bounds;
  };
  assert.deepEqual(clone(highlight()), [box]);
  ui.searchResult().props.onClick(); await ui.settle();
  assert.deepEqual(clone(ui.component('PdfViewer').props.navigation.point), { x: .2, y: .8200000000000001 });
  pending.get('old')([{ ...hit, preview: 'old', rects: [{ ...box, x: .4 }] }]); await ui.settle();
  assert.deepEqual(clone(highlight()), [box], 'A slower earlier search must not repaint highlight geometry');
  await ui.edit();
  assert.equal(highlight(), undefined, 'Rotation hides stale boxes before the matching update');
  await ui.searchFor('');
  assert.equal(highlight(), undefined);
  ui.cleanup();
}
console.log('PASS: App search highlights and centers hits, drops out-of-order results, and clears stale boxes on rotation');

{
  const ui = await fixture({
    feature(request) {
      assert.equal(request.kind, 'extract');
      return { id: 'opaque-feature', width: 400, height: 200, dataUrl: 'data:image/png;base64,FEATURE' };
    },
    generate(request) {
      assert.equal(request.kind, 'cutFeature');
      return { id: 'covered-source', path: 'memory://covered/source.pdf', fileName: 'source.pdf',
        pageCount: 1, pages: [{ index: 0, width: 595, height: 842, rotation: 0 }], warnings: [] };
    },
  });
  await ui.open();
  const before = clone(ui.pages());
  ui.button('Edit original').props.onClick(); await ui.settle();
  ui.component('OriginalContentEditor').props.onExtractFeature(); await ui.settle();
  const dialog = ui.component('PageEraseDialog');
  const points = [{x:.2,y:.2},{x:.4,y:.2},{x:.4,y:.35},{x:.2,y:.35}];
  await dialog.props.onFeature(points, true); await ui.settle();
  const after = clone(ui.pages());
  assert.equal(after[0].documentId, 'covered-source');
  assert.equal(after[0].overlays[0].opacity, 1);
  assert.equal(after[0].overlays[0].featureSource.assetId, 'opaque-feature');
  assert.deepEqual(after[1], before[1], 'Only the active page is changed');
  assert.equal(ui.component('OverlayEditor').props.fragments[0].featureSource.assetId, 'opaque-feature');
  ui.key('s'); await ui.settle();
  const pdf = ui.component('ExportDialog');
  pdf.props.onSaved({failed:0,succeeded:1,results:[{path:'C:\drawing-copy.pdf'}]}); await ui.settle();
  assert.equal(ui.isDirty(), true, 'A flat PDF export cannot clear the editable project save prompt');
  ui.key('s', true); await ui.settle();
  const written = ui.calls.find(item => item.command === 'save_editable_project');
  assert.equal(written.args.pages[0].overlays[0].featureSource.assetId, 'opaque-feature');
  assert.equal(ui.isDirty(), false);
  ui.cleanup();
}
console.log('PASS: cutting a feature updates one page, opens its tray, and keeps the editable save distinct from PDF export');
