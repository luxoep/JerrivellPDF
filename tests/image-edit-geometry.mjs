// SPDX-License-Identifier: MIT OR Apache-2.0
// Actual image editor pointer handlers: source-pixel brush geometry, zoom,
// rounded native preview placement, and queued hover updates after pointerleave.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, require, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source, { exports, require, console, Error, ...globals });
  return exports;
}
const geometry = load('../src/imageGeometry.ts', () => {});
let current;
const react = {
  useState(initial) {
    const host = current, index = host.cursor++;
    if (!(index in host.slots)) host.slots[index] = typeof initial === 'function' ? initial() : initial;
    return [host.slots[index], value => { host.slots[index] = typeof value === 'function' ? value(host.slots[index]) : value; }];
  },
  useRef(value) { const index = current.cursor++; return current.slots[index] ??= { current: value }; },
  useEffect(effect, deps) {
    const host = current, index = host.cursor++, old = host.effects[index];
    if (!old || deps.some((value, i) => value !== old.deps[i])) host.pending.push(() => {
      old?.cleanup?.(); host.effects[index] = { deps, cleanup: effect() };
    });
  },
};
const frames = new Map(), timers = new Map(), calls = [];
let sequence = 0;
const enqueue = (queue, callback) => { const id = ++sequence; queue.set(id, callback); return id; };
const flush = queue => { for (const [id, callback] of [...queue]) { queue.delete(id); callback(); } };
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' };
const { ImageEditDialog } = load('../src/components/ImageEditDialog.tsx', name => {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return jsx;
  if (name === '../imageGeometry') return geometry;
  if (name === '../i18n') return { useI18n: () => ({ t: (zh, en) => en ?? zh }) };
  if (name === '../backend') return {
    errorMessage: String,
    backend: (command, args) => new Promise(resolve => calls.push({ command, args, resolve })),
  };
  if (name === './PreviewZoom') return { PreviewZoom: 'PreviewZoom' };
  if (name === './RegionSelection') return { RegionSelection: 'RegionSelection' };
  if (name === 'lucide-react') return new Proxy({}, { get: (_, key) => String(key) });
  if (name.endsWith('.css')) return {};
  throw new Error(name);
}, {
  crypto: { randomUUID: () => 'geometry' },
  requestAnimationFrame: callback => enqueue(frames, callback), cancelAnimationFrame: id => frames.delete(id),
  window: { setTimeout: callback => enqueue(timers, callback), clearTimeout: id => timers.delete(id) },
});
function walk(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { for (const child of node) walk(child, predicate, found); return found; }
  if (predicate(node)) found.push(node);
  walk(node.props?.children, predicate, found); return found;
}
function mount(image) {
  const host = { cursor: 0, slots: [], effects: [], pending: [], tree: null };
  const props = { image, title: 'Geometry target', initialMode: 'erase', onApply() {}, onClose() {} };
  host.render = () => {
    current = host; host.cursor = 0; host.pending = [];
    host.tree = ImageEditDialog(props); for (const effect of host.pending) effect(); return host.tree;
  };
  host.surface = () => walk(host.render(), node => node.props.className === 'pixel-erase-surface')[0];
  host.cleanup = () => { for (const effect of host.effects) effect?.cleanup?.(); };
  host.render(); return host;
}
const cursor = host => walk(host.tree, node => node.type === 'circle')[0];
let bounds = { left: 35, top: 45, width: 600, height: 200 };
const target = { getBoundingClientRect: () => bounds, setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} };
const pointer = (x, y) => ({ currentTarget: target, button: 0, pointerId: 1, clientX: bounds.left + x * bounds.width, clientY: bounds.top + y * bounds.height, preventDefault() {} });
const plain = value => JSON.parse(JSON.stringify(value));

for (const image of [{ id: 'wide', width: 2400, height: 800 }, { id: 'tall', width: 800, height: 2400 }]) {
  const host = mount({ ...image, dataUrl: 'source' });
  for (const scale of [.5, 1, 2, 4]) {
    bounds = { left: 35, top: 45, width: image.width / 4 * scale, height: image.height / 4 * scale };
    let svg = host.surface(); svg.props.onPointerMove(pointer(.25, .75));
    flush(frames); host.render();
    assert.equal(cursor(host).props.cx, image.width * .25);
    assert.equal(cursor(host).props.cy, image.height * .75);
    assert.equal(cursor(host).props.r, 12, 'Brush radius stays in source pixels, independent of zoom');
    assert.equal(cursor(host).props.vectorEffect, 'non-scaling-stroke', 'Only the guide border stays screen-sized');
    svg = host.surface(); svg.props.onPointerMove(pointer(.4, .6));
    svg.props.onPointerLeave(); flush(frames); host.render();
    assert.equal(cursor(host), undefined, 'An old RAF cannot restore a cursor after it leaves the paper');
  }
  const erase = walk(host.tree, node => node.type === 'select')[0];
  erase.props.onChange({ target: { value: 'transparent' } }); host.render();
  walk(host.tree, node => node.type === 'input' && node.props.type === 'range')[0].props.onChange({ target: { value: '48' } }); host.render();
  const svg = host.surface(); const before = calls.length;
  svg.props.onPointerDown(pointer(.2, .3)); svg.props.onPointerMove(pointer(.7, .8));
  flush(frames); host.render();
  const stroke = walk(host.tree, node => node.type === 'polyline')[0];
  assert.equal(stroke.props.strokeWidth, 48);
  assert.equal(stroke.props.vectorEffect, undefined, 'The actual erasure width must scale with image pixels');
  svg.props.onPointerUp(pointer(.7, .8)); host.render();
  assert.equal(calls.length, before, 'Painting does not call the native engine');
  const apply = walk(host.tree, node => node.type === 'button' && node.props.className === 'button primary')[0];
  apply.props.onClick();
  assert.equal(calls.at(-1).command, 'edit_image_asset');
  assert.deepEqual(plain(calls.at(-1).args), { assetId: image.id, crop: null,
    strokes: [{ width: 48, mode: 'transparent', points: [{ x: .2, y: .3 }, { x: .7, y: .8 }] }] });
  calls.at(-1).resolve({ ...image, id: 'edited', dataUrl: 'edited' });
  await new Promise(resolve => setImmediate(resolve)); host.cleanup();
}

// A rounded thumbnail represents the full source rectangle, not a letterboxed
// area inside it. Both interactive and live-result composites use that mapping.
const host = mount({ id: 'rounded-preview', dataUrl: 'source', width: 2400, height: 800 });
bounds = { left: 0, top: 0, width: 600, height: 200 };
const svg = host.surface(); svg.props.onPointerDown(pointer(.2, .3)); svg.props.onPointerUp(pointer(.3, .4));
host.render(); flush(timers);
assert.equal(calls.at(-1).command, 'preview_image_edit');
calls.at(-1).resolve({ dataUrl: 'rounded-repair', width: 1000, height: 333 });
await new Promise(resolve => setImmediate(resolve)); host.render();
const rasters = walk(host.tree, node => node.type === 'image');
assert.equal(rasters.length, 4, 'Original and repair appear in the editor and live result');
for (const raster of rasters) {
  assert.equal(raster.props.preserveAspectRatio, 'none');
  assert.equal(raster.props.width, 2400); assert.equal(raster.props.height, 800);
}
host.cleanup();
assert.equal(frames.size, 0); assert.equal(timers.size, 0);
console.log('PASS: wide/tall image brush guides at four zooms, pointerleave RAF isolation, unchanged native brush payload, and rounded repair-preview alignment');
