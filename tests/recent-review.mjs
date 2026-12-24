// SPDX-License-Identifier: MIT OR Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const modules = {};
const storage = new Map();
const localStorage = { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) };
const ctx = { localStorage, URLSearchParams, location: { search: '?lang=en-US' }, crypto,
  document: { documentElement: {} }, window: { clearTimeout() {}, setTimeout() { return 1; } } };
function load(path) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL('../src/' + path, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { ...ctx, exports, require: name =>
    name.endsWith('.css') || name.endsWith('.svg') ? {} : modules[name] ?? require(name) });
  return exports;
}
modules['./documentTabs'] = load('documentTabs.ts');
const history = modules['../workspaceHistory'] = load('workspaceHistory.ts');
const { CadValue, toleranceFrames } = modules['./CadValue'] = load('compare/CadValue.tsx');
const template = '<GTOL-POSI> <MOD-DIAM> .030 <CL-M> D <CL-M> <GTOL-PERP> <MOD-DIAM> .003 <CL-M> B';
const frames = toleranceFrames(template);
assert.equal(frames[0].datums[0], 'DⓂ');
assert.equal(frames[1].zone, '⌀.003Ⓜ');
const html = renderToStaticMarkup(CadValue({ template, value: 'Frame 1 0.76 mm · Frame 2 0.08 mm',
  kind: 'geometricTolerance', english: true }));
assert.match(html, /⌀0.76Ⓜ/);
assert.match(html, /⌀0.08Ⓜ/);
assert.match(html, /Perpendicularity/);
assert.equal(toleranceFrames('<GTOL-POSI> .030 .003 B').length, 0);
assert.match(renderToStaticMarkup(CadValue({ value: '125', kind: 'roughness', side: 'inch' })), /µin/);
const start = { time: 100, mode: 'history', path: 'C:\\vault\\item.SLDDRW', drawingToken: 'original',
  baselineVersion: 3, targetVersion: 12, filter: 'changed', scope: 'all' };
const pair = { time: 90, mode: 'conversion', source: 'C:\\inch.SLDDRW', target: 'C:\\mm.SLDDRW',
  category: 'roughness', filter: 'all', scope: 'all' };
storage.set(history.cadKey, 'broken');
assert.equal(history.readCadHistory().length, 0);
storage.set(history.cadKey, JSON.stringify([{...pair,target:'file.exe'}, {...start,path:'C:\\part.SLDPRT'}]));
assert.equal(history.readCadHistory().length, 0);

async function run(saved, token, versions, draft = false) {
  storage.set(history.cadKey, JSON.stringify([saved]));
  const calls = [], slots = [], refs = [], deps = [], pending = [];
  let cursor = 0, dirty = true, ui;
  const jsx = (type, props) => ({type,props});
  modules.react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => {
        const next = typeof value === 'function' ? value(slots[i]) : value;
        if (!Object.is(next, slots[i])) { slots[i] = next; dirty = true; }
      }];
    },
    useEffect(effect, values) {
      const i = cursor++;
      if (!deps[i] || values.some((v,k) => deps[i][k] !== v)) pending.push(effect);
      deps[i] = values;
    },
    useMemo: f => f(), useCallback: f => f, useRef: value => refs[cursor++] ??= {current:value},
  };
  modules['react/jsx-runtime'] = {jsx,jsxs:jsx};
  modules['../components/RecentFiles'] = { RecentFiles: 'RecentFiles' };
  modules['../../package.json'] = { default: { releaseLabel: 'test' } };
  modules['./PdmHistoryWorkspace'] = load('compare/PdmHistoryWorkspace.tsx');
  modules['./cad-i18n'] = { cadErrorText: String };
  modules['@tauri-apps/plugin-dialog'] = {};
  modules['@tauri-apps/api/webviewWindow'] = { getCurrentWebviewWindow: () =>
    ({ onCloseRequested: async () => () => {}, onDragDropEvent: async () => () => {} }) };
  modules['@tauri-apps/api/core'] = { invoke: async (method, payload) => {
    if (method === 'cad_poll') return { guardReady:true };
    calls.push(payload);
    if (payload.command === 'pdm_history') return { drawingToken: token, canUseLocalDraft: draft,
      currentVersion: 20, versions: versions.map(number => ({number})) };
    if (payload.command === 'validate') return { rows: [], source:{warnings:[]}, target:{warnings:[]} };
    return { baselineHash:'left', targetHash:'right', rows:[] };
  }};
  const App = load('compare/SolidWorksCompareApp.tsx').default;
  async function settle() {
    for (let n=0;n<12;n++) {
      if (dirty) { dirty=false; cursor=0; ui=App(); for (const effect of pending.splice(0)) effect(); }
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.ok(!dirty, 'recent visit updates must settle');
  }
  function find(node, type) {
    if (Array.isArray(node)) return node.map(n => find(n,type)).find(Boolean);
    if (node?.type === type) return node.props;
    return node?.props && find(node.props.children,type);
  }
  await settle();
  find(ui, 'RecentFiles').restore();
  await settle();
  if (calls.length === 2) assert.equal(find(ui, modules['./PdmHistoryWorkspace'].PdmVersionResults).filter,'changed');
  return calls;
}
const success = await run(start,'original',[3,9,12,20]);
assert.equal(success[0].command,'pdm_history');
assert.equal(success[1].command,'pdm_compare');
assert.equal(success[1].args.baselineVersion,3);
assert.equal(success[1].args.targetVersion,12);
assert.equal((await run(start,'different',[3,12])).length,1);
assert.equal((await run(start,'original',[3,20])).length,1);
assert.equal((await run({...start,targetVersion:'localDraft'},'original',[3,12])).length,1);
assert.equal((await run(pair))[0].command,'validate');
assert.equal(history.readCadHistory()[0].category,'roughness');
console.log('PASS: framed GD&T, Ra units, recent drawing pairs, PDM identity, missing versions and local draft checks');
