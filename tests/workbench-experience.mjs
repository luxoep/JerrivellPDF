// SPDX-License-Identifier: MIT OR Apache-2.0
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const plain=value=>JSON.parse(JSON.stringify(value));
function load(path,require,globals={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require,console,Error,...globals});return exports;}
const geometry=load('../src/imageGeometry.ts',()=>{});
assert.equal(geometry.selectionFromPoints([{x:0,y:0},{x:0,y:0}],'rectangle'),null);
const ellipse=geometry.selectionFromPoints([{x:.1,y:.2},{x:.9,y:.8}],'ellipse');assert.equal(ellipse.points.length,96);assert.ok(Math.abs(ellipse.width-.8)<1e-10);
const sampled=geometry.selectionFromPoints(Array.from({length:2000},(_,n)=>({x:n/2000,y:Math.sin(n/2000*Math.PI)})),'lasso');assert.equal(sampled.points.length,256);
assert.equal(geometry.selectionFromPoints([{x:NaN,y:0},{x:1,y:1}],'rectangle'),null);
let host;
const react={useState(initial){const owner=host,n=owner.cursor++;if(!(n in owner.slots))owner.slots[n]=typeof initial==='function'?initial():initial;return[owner.slots[n],value=>owner.slots[n]=typeof value==='function'?value(owner.slots[n]):value];},useRef(value){const n=host.cursor++;return host.slots[n]??={current:value};},useEffect(effect,deps){const owner=host,n=owner.cursor++,old=owner.effects[n];if(!old||deps.some((value,i)=>value!==old.deps[i]))owner.pending.push(()=>{old?.cleanup?.();owner.effects[n]={deps,cleanup:effect()};});}};
const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props}),Fragment:'fragment'},i18n={useI18n:()=>({t:(zh,en)=>en??zh})};
function walk(node,predicate,result=[]){if(!node||typeof node!=='object')return result;if(Array.isArray(node)){for(const child of node)walk(child,predicate,result);return result;}if(predicate(node))result.push(node);walk(node.props?.children,predicate,result);return result;}
const label=node=>node==null||typeof node==='boolean'?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(label).join(''):label(node.props?.children);
function harness(Component,props){const owner={cursor:0,slots:[],effects:[],pending:[],tree:null};return{owner,render(){host=owner;owner.cursor=0;owner.pending=[];owner.tree=Component(props);for(const effect of owner.pending)effect();return owner.tree;},cleanup(){for(const effect of owner.effects)effect?.cleanup?.();}};}
const region=load('../src/components/RegionSelection.tsx',name=>{if(name==='./PreviewZoom')return{PreviewZoom:'PreviewZoom'};if(name==='react')return react;if(name==='react/jsx-runtime')return jsx;if(name==='../imageGeometry')return geometry;if(name==='../i18n')return i18n;throw new Error(name);});
const changes=[],previews=[];const props={image:{id:'source',dataUrl:'data:image/png;base64,source',width:200,height:300},crop:null,shape:'rectangle',disabled:false,onChange:value=>changes.push(plain(value)),onPreview:value=>previews.push(value)};
const ui=harness(region.RegionSelection,props),surface={getBoundingClientRect:()=>({left:0,top:0,width:200,height:300}),focus(){},setPointerCapture(){},hasPointerCapture:()=>true,releasePointerCapture(){}};
const pointer=(x,y)=>({button:0,pointerId:1,clientX:x,clientY:y,currentTarget:surface,preventDefault(){}});
function group(){const tree=ui.render();const node=walk(tree,node=>node.props.role==='group')[0];node.props.ref.current=surface;return node;}
function checkOutlines(expected) {
  const outlines = walk(ui.render(), node => 'data-region-outline' in node.props);
  assert.deepEqual(outlines.map(node => node.type), expected);
  for (const { props: stroke } of outlines) {
    assert.equal(stroke.strokeWidth, 1);
    assert.equal(stroke.vectorEffect, 'non-scaling-stroke');
  }
}
let node=group();node.props.onPointerDown(pointer(40,60));node.props.onPointerMove(pointer(160,180));assert.ok(previews.at(-1));node.props.onPointerUp(pointer(160,180));assert.deepEqual(changes[0],{x:.2,y:.2,width:.6000000000000001,height:.39999999999999997});
props.crop = changes[0]; checkOutlines(['polygon']);
props.shape='ellipse';node=group();node.props.onPointerDown(pointer(20,30));node.props.onPointerUp(pointer(180,270));assert.equal(changes.at(-1).points.length,96);
props.crop = changes.at(-1); checkOutlines(['polygon']);
props.shape='polygon';node=group();for(const [x,y]of[[20,20],[180,20],[80,270]]){node=group();node.props.onPointerDown(pointer(x,y));}let tree=ui.render();walk(tree,n=>n.type==='button'&&label(n)==='Close polygon')[0].props.onClick();assert.equal(changes.at(-1).points.length,3);
props.shape='lasso';node=group();node.props.onPointerDown(pointer(20,20));node.props.onPointerMove(pointer(170,40));node.props.onPointerMove(pointer(140,200));node.props.onPointerUp(pointer(30,190));assert.ok(changes.at(-1).points.length>=3);
const before=changes.length;node=group();node.props.onPointerDown(pointer(20,20));node.props.onPointerMove(pointer(170,40));node.props.onPointerCancel(pointer(170,40));assert.equal(changes.length,before);
props.disabled=true;node=group();node.props.onPointerDown(pointer(10,10));node.props.onPointerUp(pointer(100,200));assert.equal(changes.length,before);ui.cleanup();

const timers=new Map();let timerId=0;const requests=[];const backend={isDesktop:()=>true,cancelledRequest:'REQUEST_CANCELLED',errorMessage:String,pageReference:page=>({documentId:page.documentId,pageIndex:page.pageIndex,rotation:page.rotation,decorations:page.decorations}),renderPage:(page,width,thumbnail,lease)=>new Promise((resolve,reject)=>requests.push({page,width,lease,resolve,reject})),backend:async(command,args)=>{assert.equal(command,'preview_image','Image layout preview must never register assets or generate PDF documents');return{width:800,height:400,dataUrl:`data:image/png;base64,${args.path}`};}};
const view=load('../src/viewerGeometry.ts',()=>{});
const raster=load('../src/previewRaster.ts',()=>{});
const tool=load('../src/components/PageToolPreview.tsx',name=>{if(name==='../previewRaster')return raster;if(name==='./PreviewZoom')return{PreviewZoom:'PreviewZoom'};if(name==='react')return react;if(name==='react/jsx-runtime')return jsx;if(name==='../backend')return backend;if(name==='../viewerGeometry')return view;if(name==='../i18n')return i18n;if(name==='./MarkLayer')return{MarkLayer:'MarkLayer'};if(name==='lucide-react')return new Proxy({},{get:(_,key)=>String(key)});throw new Error(name);},{window:{setTimeout:callback=>{const id=++timerId;timers.set(id,callback);return id;},clearTimeout:id=>timers.delete(id)},Image:class{async decode(){}}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function runTimers(){for(const[id,callback]of[...timers]){timers.delete(id);callback();}}
const pages=Array.from({length:3},(_,n)=>({id:`p${n}`,documentId:'doc',pageIndex:n,rotation:0,width:595,height:842,sourceName:'source.pdf'}));
let current=pages[0];const hook=harness(()=>tool.useToolImage(current),{});let result=hook.render();assert.equal(result.image,null);runTimers();requests.shift().resolve({dataUrl:'first',width:1000,height:1415});await flush();result=hook.render();assert.equal(result.image.dataUrl,'first');
current={...current,decorations:[{text:'new'}]};result=hook.render();assert.equal(result.image.dataUrl,'first','Parameter changes retain the old decoded preview');assert.equal(result.pending,true);runTimers();requests.shift().resolve({dataUrl:'second',width:1000,height:1415});await flush();result=hook.render();assert.equal(result.image.dataUrl,'second');
current=pages[1];result=hook.render();assert.equal(result.image,null,'Source changes cannot display another page');current=pages[0];result=hook.render();assert.equal(result.image.dataUrl,'first','Previously decoded pages are available immediately when revisited');assert.equal(timers.size,0);hook.cleanup();
let target = 1000;
const upgrading = harness(() => tool.useToolImage(current, target), {});
upgrading.render(); runTimers(); requests.shift().resolve({ dataUrl: 'base', width: 1000, height: 1415 }); await flush();
target = 2048; upgrading.render();
target = 2688; result = upgrading.render(); runTimers();
assert.equal(result.image.dataUrl, 'base');
assert.equal(result.ready, true, 'A sharper same-content raster does not block Apply');
assert.deepEqual(requests.map(request => request.width), [2688], 'Only the latest zoom bucket enters native IPC');
const sharp = requests.shift();
sharp.resolve({ dataUrl: 'sharp', width: 2688, height: 3804 }); await flush();
assert.equal(upgrading.render().image.dataUrl, 'sharp');
target = 1000; assert.equal(upgrading.render().image.dataUrl, 'sharp'); runTimers();
assert.equal(requests.length, 0, 'Zooming out reuses the largest decoded raster');
target = 2800; upgrading.render(); runTimers();
const obsolete = requests.shift(); current = pages[1];
assert.equal(upgrading.render().image, null, 'A zoom upgrade must never leak across sources');
assert.equal(obsolete.lease.cancelled, true);
obsolete.resolve({ dataUrl: 'stale', width: 2800, height: 3960 }); await flush();
assert.equal(upgrading.render().image, null);
upgrading.cleanup(); current = pages[0];
assert.equal(raster.previewRasterTargetWidth(330, 842 / 595, 1), 1000);
assert.equal(raster.previewRasterTargetWidth(2628, 4 / 3, 1), 2816);
for (const aspect of [1 / 3, .7, 1, 1.415, 3]) {
  const width = raster.previewRasterTargetWidth(9000, aspect, 4), height = Math.round(width * aspect);
  assert.ok(width <= 4096 && height <= 4096 && width * height <= 12 * 1024 * 1024, 'Sharpening stays within the canvas budget');
}
console.log('PASS: preview zoom upgrades are debounced, keep the displayed page usable, reuse sharper rasters and discard obsolete sources');
const ready=[],previewProps={tab:'number',pages,targets:[pages[0]],insertAt:1,imagePaths:[],imagePaper:'a4',margin:20,parts:[],splitError:'',crop:{x:.1,y:.1,width:.8,height:.8},onCrop(){},working:false,onReady:value=>ready.push(value)};
const preview=harness(tool.PageToolPreview,previewProps);tree=preview.render();runTimers();requests.shift().resolve({dataUrl:'numbered',width:1000,height:1415});await flush();tree=preview.render();assert.equal(walk(tree,node=>node.type===tool.PageToolRaster)[0].props.source.src,'numbered');assert.equal(walk(tree,node=>node.type==='img').length,0,'Page tools present one raster surface, without a CSS-scaled image behind it');
previewProps.tab='split';previewProps.parts=[{name:'first.pdf',pages:[pages[0],pages[2]]},{name:'second.pdf',pages:[pages[1]]}];tree=preview.render();assert.ok(label(tree).includes('first.pdf'));walk(tree,node=>node.type==='button'&&label(node).includes('second.pdf'))[0].props.onClick();tree=preview.render();assert.ok(label(tree).includes('Source page 2'));runTimers();requests.shift().resolve({dataUrl:'split',width:1000,height:1415});await flush();preview.render();
previewProps.tab='images';previewProps.imagePaths=['one.png'];tree=preview.render();await flush();tree=preview.render();const image=walk(tree,node=>node.type==='image')[0];assert.ok(image.props.href.endsWith('one.png'));const paper=walk(tree,node=>node.type==='svg')[0];assert.ok(paper.props.viewBox.startsWith('0 0 841.89'),'Landscape images choose landscape paper');
previewProps.margin=40;tree=preview.render();assert.ok(walk(tree,node=>node.type==='image')[0].props.width<image.props.width,'Margins affect preview scaling in place');preview.cleanup();
const commands=[];const marks=load('../src/markGeometry.ts',()=>{},{document:{createElement:()=>({width:0,height:0,getContext:()=>new Proxy({setLineDash:values=>commands.push(['dash',Array.from(values)])},{get:(target,key)=>target[key]??(()=>{})}),toDataURL:()=> 'data:image/png;base64,unit'})}});
for(const style of ['solid','dashed','dashDot','dashDotDot']){const mark=marks.createMarkGeometry([{x:.1,y:.1},{x:.8,y:.5}],{tool:'line',lineWidth:2,lineStyle:style,color:'#112233',opacity:1},600,800);marks.createMarkPng(mark,'#112233');assert.deepEqual(commands.at(-1)[1],Array.from(marks.lineDash(style,2)));}
console.log('PASS: rectangle/ellipse/polygon/lasso pointers, cancellation, disabled guards, stable decoded tool previews, source isolation, paper/page-order/image/split previews, zero PDF generation during preview, and all four raster line styles');
