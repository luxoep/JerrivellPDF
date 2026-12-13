# SPDX-License-Identifier: MIT OR Apache-2.0
"""Real React viewer and native-boundary scheduling; actual PDF pixels are covered by Rust quality tests."""
from pathlib import Path
import hashlib,importlib.util,json,re,socket,subprocess,sys,time,traceback,urllib.request

ROOT=Path(__file__).resolve().parents[1]
VERSION=json.loads((ROOT/'package.json').read_text())['version']
sys.path.insert(0,str(ROOT/'test-results/0.8.3/browser-tools'))
from playwright.sync_api import sync_playwright
spec=importlib.util.spec_from_file_location('reader_harness',ROOT/'tests/reader-writing-browser.py')
reader=importlib.util.module_from_spec(spec);spec.loader.exec_module(reader)
HARNESS=reader.HARNESS.replace('width:600,height:800,rotation:0', 'width:stats.mixed&&index===1?2400:600,height:stats.mixed&&index===1?3200:800,rotation:0').replace('commands:[],encodes:0','commands:[],calls:[],blockRaster:false,blockedCount:0,inFlight:0,encodes:0')
HARNESS=HARNESS.replace('stats.commands.push(command);','stats.commands.push(command);stats.calls.push({command,args:JSON.parse(JSON.stringify(args??{})),at:performance.now()});')
HARNESS=HARNESS.replace("if(command==='render_page_layers')return{background:image,foreground:[]};", """if(command==='generate_pages'){
 stats.operation=args.request;
 c.fillStyle='white';c.fillRect(0,0,600,800);c.fillStyle='blue';c.fillRect(10,10,20,20);
 stats.after=canvas.toDataURL();
 return{id:'generated-1',path:'memory://generated-1/cover.pdf',fileName:'cover.pdf',fileSize:100,
   pageCount:1,warnings:[],pages:[{index:0,width:600,height:800,rotation:0}]};
 }
 if(command==='render_page_layers'){
 stats.before=image.dataUrl;
 const dataUrl=args.page.documentId==='generated-1'?(args.targetWidth<=154?stats.after+'#thumb':stats.after):image.dataUrl;
 stats.inFlight++;
 if(stats.blockRaster&&args.targetWidth>768){stats.blockedCount++;await new Promise(resolve=>(window.qualityWaiters??=[]).push(resolve));}
 stats.inFlight--;
 // Deliberately reuse a small synthetic PNG; these tests prove request geometry,
 // not bitmap sharpness. Native Rust tests verify real 3600/4800px PNGs and line detail.
 return{background:{...image,dataUrl,width:args.targetWidth,height:Math.round(args.targetWidth*800/600)},foreground:[]};}
 if(command==='inspect_page_content')return{objects:[],totalObjects:0,truncated:false,warnings:[]};""")
HARNESS=HARNESS.replace("if(command==='render_page')return image;", """if(command==='render_page'){
 if(stats.blockTool){await new Promise(resolve=>(window.qualityWaiters??=[]).push(resolve));}
 return {...image,width:args.targetWidth,height:Math.round(args.targetWidth*800/600)};}
""")
HARNESS=HARNESS.replace("createRoot(document.getElementById('root')).render(<App/>);", "window.releaseQualityRaster=()=>{stats.blockRaster=false;stats.blockTool=false;for(const resolve of window.qualityWaiters??[])resolve();window.qualityWaiters=[];};createRoot(document.getElementById('root')).render(<App/>);")
HTML=reader.HTML.replace('reader-writing-harness.tsx','reader-quality-harness.tsx')
SOURCES=['src/App.tsx','src/components/PageEraseDialog.tsx','src/components/RegionSelection.tsx','src/components/PdfViewer.tsx','src/viewerGeometry.ts','src/usePageLayers.ts','src/backend.ts','src/components/LivePageImage.tsx','src/components/PageToolPreview.tsx','src/components/PreviewZoom.tsx','src/previewZoom.ts','src/previewRaster.ts','src/components/PrintDialog.tsx','src/printing.ts','src/ui-polish.css','tests/reader-quality-browser.py']

def calls(page):return page.evaluate('stats.calls.filter(item=>item.command==="render_page_layers")')
def first_page_calls(page):return [c for c in calls(page) if c['args']['page']['pageIndex']==0 and c['args']['targetWidth']>154]
def pause(page):page.wait_for_timeout(350)
def width(page):return page.locator('.continuous-page[data-reader-page="1"]').bounding_box()['width']
def wheel_to_400(page):
    page.locator('.continuous-viewport').evaluate("e=>{const b=e.getBoundingClientRect();for(let n=0;n<4;n++)e.dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:-240,bubbles:true,clientX:b.left+150,clientY:b.top+150}));}")
def stationary_pdf(page):
    return page.locator('.continuous-page').first.evaluate("e=>{let okay=true;for(let p=e;p;p=p.parentElement){const s=getComputedStyle(p);if(Number(s.opacity)!==1||s.transform!=='none')okay=false;}return okay;}")

def crop_zoom(page):
    dialog=page.get_by_role('dialog',name='Page and batch tools')
    dialog.get_by_role('button',name='Crop',exact=True).click()
    canvas=dialog.get_by_role('img',name='Page tool preview',exact=True)
    canvas.wait_for();pause(page)
    tool_calls=lambda:page.evaluate('stats.calls.filter(item=>item.command==="render_page").map(item=>item.args.targetWidth)')
    initial=tool_calls()
    page.evaluate('stats.blockTool=true')
    dialog.locator('.preview-zoom-viewport').evaluate("""e=>{
      const b=e.getBoundingClientRect();
      for(let n=0;n<5;n++) e.dispatchEvent(new WheelEvent('wheel',{
        ctrlKey:true,deltaY:-320,bubbles:true,cancelable:true,clientX:b.left+150,clientY:b.top+150
      }));
    }""")
    page.wait_for_function('window.qualityWaiters?.length>0')
    assert dialog.locator('.preview-zoom-reset').inner_text()=='800%'
    assert canvas.count()==1 and canvas.is_visible()
    assert dialog.get_by_role('button',name='Apply to workspace',exact=True).is_enabled()
    upgraded=tool_calls()
    assert len(upgraded)==len(initial)+1 and upgraded[-1]>initial[-1], upgraded
    w,h=canvas.evaluate('(canvas)=>[canvas.width,canvas.height]')
    assert upgraded[-1]>=w-1 and w*h<=12*1024*1024+4096, (upgraded,w,h)
    page.evaluate('releaseQualityRaster()');pause(page)
    dialog.get_by_role('button',name='Reset preview to fit viewport').click();pause(page)
    assert tool_calls()==upgraded and canvas.is_visible(), 'Reset must reuse the higher-resolution raster'
    return {'fitSourceWidth':initial[-1],'zoomSourceWidth':upgraded[-1], 'zoomCanvas':[w,h],
        'oneUpgrade':True,'visibleDuringUpgrade':True,'readyDuringUpgrade':True,'reuseOnReset':True}

def edit_swap(page,url):
    """Hold the new full raster while a different thumbnail is available."""
    reader.fresh(page,url)
    page.get_by_role('button',name='Edit original',exact=True).click()
    page.locator('.original-editor').get_by_role('button',name='Erase page regions').click()
    dialog=page.get_by_role('dialog',name='Erase page regions')
    dialog.get_by_role('radio',name=re.compile('White cover')).check()
    paper=dialog.locator('.region-selection-surface')
    paper.wait_for();pause(page)
    box=paper.bounding_box()
    def drag(x,y,dx,dy):
        page.mouse.move(x,y);page.mouse.down()
        page.mouse.move(x+dx,y+dy,steps=6);page.mouse.up()
    x=box['x']+.1*box['width'];y=box['y']+.1*box['height']
    drag(x,y,80,60)
    grips=dialog.locator('.region-grips')
    assert grips.locator('i').count()==8
    drag(x+30,y+30,15,20)
    b=grips.bounding_box()
    assert abs(b['x']-x-15)<2 and abs(b['y']-y-20)<2, b
    drag(b['x']+b['width'],b['y']+b['height'],18,15)
    assert abs(grips.bounding_box()['width']-98)<2
    page.keyboard.down('Shift')
    drag(x+55,y+55,65,48)
    page.keyboard.up('Shift')
    regions=dialog.locator('polygon[data-region-outline]')
    assert regions.count()==2
    page.keyboard.press('Delete');assert regions.count()==1
    page.keyboard.press('Control+z');assert regions.count()==2
    page.keyboard.press('Control+y');assert regions.count()==1
    page.keyboard.press('Control+z');assert regions.count()==2
    page.keyboard.down('Control');page.mouse.wheel(0,-260);page.keyboard.up('Control')
    page.wait_for_function("document.querySelector('.preview-zoom-reset').innerText!=='100%'")
    assert regions.count()==2
    page.evaluate("""() => {
      stats.blockRaster=true; stats.frames=[];
      window.sample=()=>{
        const root=document.querySelector('.continuous-page[data-reader-page="1"]');
        const img=root?.querySelector('[data-pdf-background]');
        const src=img?.getAttribute('href');
        let ok=!!img && img.getBoundingClientRect().width>0 && !root.querySelector('.page-placeholder');
        for(let el=img;el;el=el.parentElement){
          const style=getComputedStyle(el);
          if(style.visibility==='hidden'||Number(style.opacity)!==1)ok=false;
        }
        stats.frames.push(!ok?'blank':src===stats.before?'old':src===stats.after?'new':'unexpected');
        window.frameId=requestAnimationFrame(window.sample);
      };
      window.sample();
    }""")
    dialog.get_by_role('button',name='Cover selected regions').click()
    dialog.wait_for(state='hidden')
    page.wait_for_function('stats.blockedCount>0')
    pause(page)
    assert page.evaluate("stats.operation.kind==='coverRegions' && stats.operation.regions.length===2")
    held=page.evaluate('stats.frames.slice()')
    assert len(held)>1 and set(held)=={'old'},held
    page.evaluate('releaseQualityRaster()')
    page.wait_for_function("stats.frames.includes('new')")
    pause(page)
    swaps=page.evaluate("""() => {cancelAnimationFrame(frameId);return stats.frames.filter((e,i,a)=>e!==a[i-1])}""")
    assert swaps==['old','new'], swaps
    def check_group():
        assert page.locator('.workspace-documents button').count()==1
        assert page.locator('.workspace-documents button[aria-current="true"]').count()==1
        assert 'sources' not in page.locator('.document-subtitle').inner_text()
    check_group()
    for key,state in [('Control+z','before'),('Control+Shift+z','after')]:
        page.keyboard.press(key)
        page.wait_for_function("""key=>document.querySelector('.continuous-page[data-reader-page="1"] [data-pdf-background]')?.getAttribute('href')===stats[key]""",arg=state)
        check_group()
    return {'heldFrames':len(held),'frameSequence':swaps,'resizeMoveNestedRegions':True,'undoRedo':True}

def run(page,url,dpr,out):
    reader.fresh(page,url);pause(page)
    initial=first_page_calls(page);assert initial
    fit_width=width(page);fit_target=initial[-1]['args']['targetWidth']
    assert fit_target>=fit_width*max(2,dpr),(fit_width,fit_target,dpr)
    # Whole-page fit creates a mounted but offscreen next page; its prefetch stays small.
    page.get_by_role('button',name='Page',exact=True).click();pause(page)
    page.locator('.zoom-label').click();pause(page)
    css_100=width(page);assert abs(css_100-fit_width)<.1
    assert first_page_calls(page)[-1]['args']['targetWidth']>=css_100*2
    overscan=[c for c in calls(page) if c['args']['page']['pageIndex']==1 and c['args']['targetWidth']>154]
    assert overscan and all(c['args']['targetWidth']<=768 for c in overscan),overscan
    assert calls(page).index(initial[0])<calls(page).index(overscan[0]),'The foreground page prepares before delayed overscan'
    assert stationary_pdf(page)
    # Hold the real renderer boundary while a zoom upgrade is pending. The old
    # decoded SVG must stay visible, and a rapid wheel burst requests one final resolution.
    before=len(first_page_calls(page));page.evaluate('stats.blockRaster=true');wheel_to_400(page)
    page.wait_for_function('stats.blockedCount>0',timeout=10000)
    assert abs(width(page)-css_100*4)<.1
    assert page.locator('.continuous-page[data-reader-page="1"] .live-page-image').count()==1
    assert page.locator('.continuous-page[data-reader-page="1"] .page-placeholder').count()==0
    assert len(first_page_calls(page))==before+1,'Wheel burst must coalesce the intermediate resolutions'
    held=first_page_calls(page)[-1]['args']['targetWidth'];assert held>css_100*4
    assert held*round(held*800/600)<=32*1024*1024 and round(held*800/600)<=8192
    if dpr>=3:assert held<css_100*4*dpr,'Extreme density must respect the per-page pixel budget'
    page.screenshot(path=str(out/f'quality-upgrade-held-{dpr}.png'))
    page.evaluate('releaseQualityRaster()');pause(page)
    count=len(calls(page));pause(page);assert len(calls(page))==count,'Idle pages must not continuously re-render'
    zoomed=first_page_calls(page)[-1]['args']['targetWidth']
    # Returning to a lower zoom reuses the higher-resolution current page.
    before=len(first_page_calls(page));page.locator('.zoom-label').click();pause(page)
    assert len(first_page_calls(page))==before,'Zooming out should keep the higher-resolution raster'
    assert page.locator('.continuous-page[data-reader-page="1"] .live-page-image').count()==1
    # Open the main functional panels. Their PDF ancestors must remain opaque
    # and stationary while controls enter, avoiding the historical preview flicker.
    for name,selector,close in [('Add content','.oe-panel','Close editing tools'),('Edit original','.original-editor','Close original content editor')]:
        page.get_by_role('button',name=name,exact=True).click();page.locator(selector).wait_for()
        assert stationary_pdf(page),name
        page.wait_for_timeout(85);assert stationary_pdf(page),name
        page.get_by_role('button',name=close,exact=True).click();pause(page)
    page.get_by_role('button',name='Mark',exact=True).click();assert page.locator('.mark-toolbar').is_visible();assert stationary_pdf(page)
    page.get_by_role('button',name='Mark',exact=True).click();pause(page)
    page.get_by_role('button',name='Tools',exact=True).click();page.get_by_role('dialog',name='Page and batch tools').wait_for();assert stationary_pdf(page)
    crop_result=crop_zoom(page)
    page.get_by_role('button',name='Close page tools',exact=True).click();pause(page)
    page.get_by_role('button',name='Print',exact=True).click();dialog=page.get_by_role('dialog',name='Print and preview');dialog.wait_for()
    dpi=dialog.get_by_role('combobox',name='Print resolution (DPI)',exact=True)
    assert dpi.locator('option').evaluate_all('(options)=>options.map(option=>option.value)')==['auto','150','300','600']
    sides=dialog.get_by_role('combobox',name='Print sides',exact=True)
    side_choices=['printer','simplex','longEdge','shortEdge']
    assert sides.locator('option').evaluate_all('(options)=>options.map(option=>option.value)')==side_choices
    pause(page);print_previews=page.evaluate('stats.calls.filter(item=>item.command==="render_page").length')
    for value in ['150','300','600','auto']:dpi.select_option(value)
    for value in side_choices:sides.select_option(value)
    pause(page);assert page.evaluate('stats.calls.filter(item=>item.command==="render_page").length')==print_previews,'DPI and print sides must reuse the preview'
    assert page.evaluate('stats.calls.filter(item=>item.command==="print_document").length')==0,'No physical jobs are submitted by this UI check'
    page.screenshot(path=str(out/f'quality-print-dpi-{dpr}.png'));page.get_by_role('button',name='Close print preview',exact=True).click();pause(page)
    mixed_result=None
    if dpr==1:
        page.goto(url,wait_until='domcontentloaded');page.wait_for_function('!!window.harness');page.evaluate('stats.mixed=true');page.get_by_role('button',name=re.compile('^Open PDF')).click();page.locator('.pdf-text-layer').first.wait_for();pause(page)
        mixed_fit=width(page);wheel_to_400(page);pause(page);mixed_zoom=width(page)
        page.locator('.continuous-viewport').evaluate('e=>e.scrollTop=e.scrollHeight/2');pause(page)
        second=page.locator('.continuous-page[data-reader-page="2"]').bounding_box()['width'];assert abs(second-mixed_zoom)<.1 and mixed_zoom>mixed_fit*2
        page.locator('.zoom-label').click();pause(page);assert abs(page.locator('.continuous-page[data-reader-page="2"]').bounding_box()['width']-mixed_fit)<.1
        mixed_result={'smallPaperPt':600,'largePaperPt':2400,'fittedCss':mixed_fit,'zoomedCssBoth':second,'fitResetAcrossSizes':True}
    swap=edit_swap(page,url)
    return {'editSwap':swap,'mixedPaper':mixed_result,'dpr':dpr,'fitCssWidth':fit_width,'fitRequestedPixels':fit_target,'densityHonored':True,'css100':css_100,'overscanWidth':overscan[0]['args']['targetWidth'],'foregroundBeforePrefetch':True,'css400':css_100*4,'zoomRequestedPixels':zoomed,'singleUpgradeForWheelBurst':True,'oldRasterVisibleDuringUpgrade':True,'idleRequestsStable':True,'zoomOutReusesHigherRaster':True,'panelPdfAncestorsStationary':True,'cropPreview':crop_result,'printDpiChoices':['auto',150,300,600],'printSideChoices':side_choices,'printOptionsReusePreview':True,'noPhysicalPrintJob':True}

def main():
    out=ROOT/f'test-results/{VERSION}';out.mkdir(parents=True,exist_ok=True);(out/'reader-quality-harness.tsx').write_text(HARNESS,encoding='utf-8');(out/'reader-quality-harness.html').write_text(HTML,encoding='utf-8')
    report={'method':'Real App/React UI with synthetic native IPC; real PNG resolution/detail verified by native Rust tests','sourceSha256':{s:hashlib.sha256((ROOT/s).read_bytes()).hexdigest() for s in SOURCES},'cases':[],'pageErrors':[]}
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    log=(out/'reader-quality-vite.log').open('w',encoding='utf-8');server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try:
        url=f'http://127.0.0.1:{port}/test-results/{VERSION}/reader-quality-harness.html'
        for _ in range(100):
            try:urllib.request.urlopen(url,timeout=.3).close();break
            except Exception:time.sleep(.1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True)
            for dpr in [1,2,3]:
                context=browser.new_context(viewport={'width':1362,'height':900},device_scale_factor=dpr);page=context.new_page();page.set_default_timeout(10000);page.on('pageerror',lambda e:report['pageErrors'].append(str(e)));case={'dpr':dpr}
                try:case.update(status='PASS',result=run(page,url,dpr,out))
                except Exception as e:case.update(status='FAIL',error=str(e),traceback=traceback.format_exc(),calls=calls(page)[-20:],body=page.locator('body').inner_text()[:1800]);page.screenshot(path=str(out/f'quality-failure-{dpr}.png'))
                report['cases'].append(case);print(json.dumps(case,ensure_ascii=False),flush=True);context.close()
            browser.close()
    except Exception as e:report.update(fatalError=str(e),traceback=traceback.format_exc())
    finally:
        server.terminate()
        try:server.wait(timeout=10)
        except subprocess.TimeoutExpired:server.kill();server.wait()
        log.close()
    report['changedSources']=[s for s,h in report['sourceSha256'].items() if hashlib.sha256((ROOT/s).read_bytes()).hexdigest()!=h]
    report['status']='FAIL' if report.get('fatalError') or report['pageErrors'] or report['changedSources'] or any(c['status']!='PASS' for c in report['cases']) else 'PASS'
    (out/'reader-quality-browser.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('REPORT '+report['status'])
    if report['status']!='PASS':sys.exit(1)
if __name__=='__main__':main()
