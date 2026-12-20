# SPDX-License-Identifier: MIT OR Apache-2.0
"""Exercise the real workspace, preserving independent release suite reports."""
import importlib.util
from pathlib import Path
from inspect import getsource
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('check', root / 'tests/reader-quality-browser.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
m.HTML = m.HTML.replace('reader-quality-harness','workspace-harness')
m.SOURCES += ['src/components/RecentDocuments.tsx','src/components/WorkspaceOutline.tsx','src/components/OverlayEditor.tsx',
              'src/components/MarkLayer.tsx','src/styles.css','src/jerry-theme.css','src/components/page-text-layer.css','src/components/reader-experience.css','src/components/TextLineEditor.tsx','src/components/OriginalContentEditor.tsx',
              'src/useWorkspaceHistory.ts','src/documentTabs.ts','src/workspaceDocuments.ts','tests/workspace-browser.py']
m.HARNESS = m.HARNESS.replace("fileName:'synthetic.pdf',fileSize:", """fileName:'synthetic.pdf',outline:[
 {title:'PART I',depth:0,pageIndex:0},{title:'Sections',depth:1,pageIndex:1},{title:'Appendix',depth:0,pageIndex:2},
 ...Array.from({length:800},(_,index)=>({title:'Heading '+index,depth:1,pageIndex:2}))],fileSize:""")
m.HARNESS = m.HARNESS.replace("if(command==='inspect_page_content')return{objects:[],totalObjects:0,truncated:false,warnings:[]};", """
 if(command==='inspect_page_content'){
  const object=(text,i)=>{const bounds={x:.1,y:.08+i*.07,width:.24,height:.04};
   return{objectIndex:i,fingerprint:'test-'+i,kind:'text',bounds,originalBounds:bounds,text,originalText:text,fontFamily:'Arial',fontSize:19,fillColor:'#234454',editable:true,deleted:false};};
  return{objects:[object('Alpha',0),object('Beta',1),...Array.from({length:500},(_,i)=>({...object('Path',i+2),kind:'path'}))],totalObjects:502,truncated:false,warnings:[]};
 }
 if(command==='render_object_layers')return{lower:image,moving:image,upper:image,foreground:[]};
 if(command==='preview_line_edit'){stats.line=args.request;return{token:'x',bounds:args.request.bounds,after:image,canApply:true,textWidth:62,availableWidth:100};}
 if(command==='commit_line_preview')return{id:'new-line',path:'memory://new-line/revised.pdf',fileName:'revised.pdf',fileSize:100,pageCount:1,warnings:[],pages:[{index:0,width:600,height:800,rotation:0}]};
 if(command==='recovery_project'){
   if(args.action==='save'&&stats.fail)throw Error('Disk full');
   const key='qa-'+args.key;
   if(args.action==='save'){localStorage.setItem(key,JSON.stringify(args));return true;}
   if(args.action==='forget'){localStorage.removeItem(key);return true;}
   const saved=JSON.parse(localStorage.getItem(key));
   return{workspace:saved.pages,documents:[{id:saved.pages[0].documentId,path:'memory://document.pdf',fileName:'synthetic.pdf',fileSize:100,pageCount:3,warnings:[],pages:[0,1,2].map(index=>({index,width:600,height:800,rotation:0}))}],assets:[],title:saved.title};
 }
 """)
m.HARNESS=m.HARNESS.replace("pageCount:3,warnings:[]", "pageCount:3,warnings:['Demo note']")
def run(p,url,dpr,out):
    w,h={1:(1366,768),1.25:(1080,720),2:(1650,920)}[dpr]
    p.set_viewport_size(dict(width=w,height=h))
    def click(name):p.get_by_role('button',name=name,exact=True).click()
    def shot(name):p.screenshot(path=str(out/f'workspace-{name}-{dpr}.png'),scale='css')
    def no_overflow():
        result=p.evaluate("""()=>[...document.querySelectorAll('.app-header,.workspace-toolbar,.history-tools,.document-actions,.reader-bottom,.document-panel-heading,.mark-toolbar,.mark-tool-buttons,.mark-style-controls,.oc-object-tools,.oe-tabs')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth])""")
        assert not result,result
    def check_workspace():
        no_overflow()
        assert not p.locator('.reader-top,.reader-breadcrumb').count()
        bounds=p.evaluate("""()=>{
            const rect=s=>document.querySelector(s)?.getBoundingClientRect()
            const bar=rect('.workspace-toolbar'), reader=rect('.reader'), editor=rect('.oe-panel,.original-editor')
            const del=rect('.history-tools .danger-tool'), select=rect('.history-tools .text-select-toggle'), box=rect('.history-tools .text-box-toggle')
            const buttons=Array.from(document.querySelectorAll('.workspace-toolbar button'),e=>e.getBoundingClientRect())
            return {top:reader.top-bar.bottom, editorGap:editor?[editor.top-reader.top,editor.left-reader.right,editor.bottom-reader.bottom]:[],
                    sameRow:del.right<select.left && select.right<box.left && Math.abs(del.top-box.top)<1,
                    overlaps:buttons.some((a,i)=>buttons.slice(i+1).some(b=>a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom))}
        }""")
        assert bounds['sameRow'] and not bounds['overlaps'],bounds
        assert p.locator('.workspace-toolbar').bounding_box()['height'] <= 38
        assert all(abs(v)<1 for v in [bounds['top'],*bounds['editorGap']]),bounds
    p.goto(url,wait_until='domcontentloaded',timeout=45000);p.wait_for_function('!!window.harness');m.pause(p);shot('home')
    m.reader.fresh(p,url)
    check_workspace()
    toggle=p.locator('.history-tools .text-select-toggle')
    assert toggle.get_attribute('aria-pressed')=='true'
    p.keyboard.press('Control+a')
    p.locator('.status-bar .selection-pill').click()
    assert not p.locator('.selection-pill').count()
    click('Collapse left navigation');check_workspace()
    click('Show page sidebar');check_workspace()
    click('Text box');p.locator('.oe-panel').wait_for();check_workspace()
    assert toggle.get_attribute('aria-pressed')=='false'
    click('Select text');p.locator('.oe-panel').wait_for(state='detached')
    assert toggle.get_attribute('aria-pressed')=='true'
    assert not p.locator('.oc-object-list').count()
    p.locator('.bookmark-target').first.wait_for()
    assert p.locator('.bookmark-target').count()<55
    p.locator('.bookmark-toggle').first.click()
    assert p.locator('.bookmark-target').filter(has_text='Sections').count()==0
    p.get_by_placeholder('Filter headings').fill('sections')
    p.locator('.bookmark-target').first.click()
    p.wait_for_function("document.querySelector('.page-navigation input').value === '2'")
    p.get_by_placeholder('Filter headings').fill('')
    p.locator('.status-bar').click()
    p.keyboard.press('Control+=')
    m.pause(p)
    zoom=p.locator('.zoom-label').inner_text()
    assert zoom=='110%',zoom
    p.keyboard.press('Control+w');p.locator('.recent-file').first.wait_for()
    p.reload();p.wait_for_function('!!window.harness')
    p.locator('.welcome-open:enabled').wait_for()
    p.keyboard.press('Control+Shift+t')
    p.wait_for_function("document.querySelector('.page-navigation input')?.value === '2'")
    m.pause(p)
    assert p.locator('.zoom-label').inner_text()==zoom
    p.locator('.bookmark-target').first.click()
    p.wait_for_function("document.querySelector('.page-navigation input').value === '1'")
    p.keyboard.press('Control+0');m.pause(p)
    click('Mark');click('Polyline');m.pause(p)
    def node(rx,ry):
        b=p.locator('.mark-drawing-layer:not(.disabled)').first.bounding_box()
        p.mouse.click(b['x']+rx*b['width'],b['y']+ry*b['height'])
    node(.2,.18);node(.26,.22)
    click('Stamp panel')
    p.get_by_placeholder('Enter your own stamp text').fill('QA')
    p.locator('.oe-panel').get_by_role('button',name='Add to page',exact=True).click()
    p.locator('.resume-mark').wait_for();m.pause(p)
    assert p.locator('.mark-toolbar').is_visible()
    assert p.locator('.overlay-placement-handle').count()==1
    shot('parallel');check_workspace()
    # The English toolbar must still fit at the minimum window width when
    # selection, sidebar restore, a warning and the resume action all coexist.
    click('Collapse left navigation')
    p.keyboard.press('Control+a')
    p.locator('.selection-pill').wait_for()
    p.set_viewport_size(dict(width=1000,height=680));m.pause(p);check_workspace()
    p.locator('.selection-pill').click()
    click('Show page sidebar')
    p.set_viewport_size(dict(width=w,height=h));m.pause(p)
    click('Resume marking');m.pause(p)
    node(.36,.24);p.keyboard.press('Enter')
    p.wait_for_function('stats.images>=2')
    marks=m.reader.save(p)
    assert len(marks)==2 and len(marks[1]['markSource']['geometry']['points'])==3,marks
    click('Edit original');p.locator('.oc-page-object').nth(1).wait_for();m.pause(p)
    check_workspace()
    assert p.locator('.oc-object-list').count()==0
    p.locator('.object-list-toggle').click()
    assert p.locator('.oc-object-list button').count()==50
    p.locator('.object-list-toggle').click()
    p.locator('.oc-page-object').nth(1).click();m.pause(p)
    shot('edit');no_overflow()
    click('Edit selected line')
    field=p.get_by_role('textbox',name='Text line content');field.wait_for()
    assert field.input_value()=='Beta',field.input_value()
    field.fill('Revision');click('Apply text line')
    p.locator('.line-editor-body').wait_for(state='detached')
    assert not p.evaluate('stats.line.page.overlays?.length || 0')
    p.evaluate('stats.saved=null')
    assert m.reader.save(p)==marks
    p.locator('.oc-page-object').nth(0).dblclick()
    field.wait_for()
    assert field.input_value()=='Alpha'
    click('Close text line editor');m.pause(p)
    p.keyboard.press('Control+w');p.locator('.welcome-open').wait_for()
    m.reader.fresh(p,url)
    click('Rotate');p.keyboard.press('Control+w')
    p.evaluate('stats.fail=true');click('Keep local draft and close')
    p.wait_for_function("stats.calls.some(c=>c.command==='recovery_project'&&c.args.action==='save')")
    assert p.locator('.reader').count()==1 and p.locator('.draft-close').count()==1
    p.evaluate('stats.fail=false');click('Keep local draft and close')
    p.locator('.welcome-open').wait_for();p.reload();p.locator('.welcome-open:enabled').wait_for()
    p.keyboard.press('Control+Shift+t')
    p.locator('.document-tab-dirty').wait_for()
    p.keyboard.press('Control+Shift+s');p.wait_for_function("!!stats.saved")
    assert p.evaluate("stats.saved.pages[0].rotation===90")
    p.keyboard.press('Control+h')
    p.locator('.recent-backdrop').wait_for();click('Clear history')
    assert p.locator('.recent-file').count()==1
    p.get_by_title('Delete draft').click();click('Delete draft')
    assert p.locator('.recent-file').count()==0
    p.locator('.recent-panel input[type=checkbox]').uncheck()
    p.keyboard.press('Escape');m.pause(p);p.keyboard.press('Control+w')
    p.locator('.welcome-open').wait_for()
    assert not p.locator('.recent-file').count()
    return dict(virtualOutline=True,filteredJump=True,zoom=zoom,reload=True,polylineAndStamp=True,
                listHidden=True,listChunk=50,lineBySelection=True,lineByDoubleClick=True,layersPreserved=True,
                failedDraftKeepsTab=True,restoredRotation=90,clearPrivacy=True,noOverflow=True,flushEditors=True,singleToolbar=True)
m.run=run
m.calls=lambda page: page.evaluate("window.stats?.commands || []")
code=getsource(m.main).replace('reader-quality-browser.json','workspace-browser.json').replace('reader-quality-harness','workspace-harness').replace('reader-quality-vite','workspace-vite').replace('quality-failure','workspace-failure').replace('for dpr in [1,2,3]','for dpr in [1,1.25,2]')
exec(code,m.__dict__)
if __name__=='__main__':m.main()
