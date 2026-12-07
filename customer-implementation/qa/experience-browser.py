"""Compare the actual frozen CloseGuard workspace flows under synthetic loopback."""
import argparse, hashlib, io, json, re, time
from contextlib import ExitStack, contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import fitz
from openpyxl import load_workbook
from playwright.sync_api import expect,sync_playwright

ap=argparse.ArgumentParser()
ap.add_argument('--site',type=Path,default=Path(__file__).resolve().parents[1]/'site')
ap.add_argument('--baseline',type=Path,required=True)
ap.add_argument('--chrome',type=Path,required=True)
ap.add_argument('--axe',type=Path)
ap.add_argument('--out',type=Path,required=True)
a=ap.parse_args();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
def digest(data):return hashlib.sha256(data).hexdigest()
@contextmanager
def run_server(directory):
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*_):pass
        def do_GET(self):
            if a.axe and self.path=='/__experience_axe.js':
                js=a.axe.read_bytes();self.send_response(200);self.send_header('Content-Type','application/javascript')
                self.send_header('Content-Length',str(len(js)));self.end_headers();self.wfile.write(js)
            else:super().do_GET()
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=directory.resolve())) as active:
        Thread(target=active.serve_forever,daemon=True).start()
        try:yield f'http://127.0.0.1:{active.server_port}/'
        finally:active.shutdown()
def action(p,el,mobile):
    if mobile:el.tap()
    else:el.focus();expect(el).to_be_focused();p.keyboard.press('Enter')
def downloaded(p,el):
    with p.expect_download(timeout=20000) as pending:el.click()
    d=pending.value
    assert not d.failure()
    return Path(d.path()).read_bytes()
def view(p,id):
    L=p.locator(f'button[data-view="{id}"]')
    return L
def same_source(p):
    panel=p.locator('dialog.cw-context[open], .cw-docked:not([hidden])')
    expect(panel).to_be_visible()
    expect(panel.locator('#cg-close-exception')).to_contain_text('Required evidence hold',timeout=12000)
    scope=panel.locator('#cg-close-exception').inner_text()
    assert re.search(r'Page \d+ · Row \d+',scope),scope
    return panel, p.locator('#cg-close-exceptions').input_value(),scope
def inspect(x,pdf,ledger):
    w=load_workbook(io.BytesIO(x),read_only=True)
    assert w.active.title=='Controller overview'
    assert len(list(w['Required evidence holds'].values))==19
    w.close()
    with fitz.open(stream=pdf,filetype='pdf') as memo:
        assert len(memo)==3
        body=' '.join(page.get_text() for page in memo).lower()
        assert 'draft' in body and '18 required evidence hold' in body and 'not an authorization to post' in body
    w=load_workbook(io.BytesIO(ledger),read_only=True)
    assert w.active.title=='Comparison cover'
    c=list(w['Period coverage'].values)
    assert [row[1] for row in c[1:]]==['Review required']+['No ledger supplied']*4
    w.close()
def ms_since(t):return round((time.perf_counter()-t)*1000,1)
def geometry(p,el):
    return el.evaluate('(x)=>{const a=x.getBoundingClientRect();const n=document.querySelector(".cw-rail").getBoundingClientRect();return {top:Math.round(a.top+scrollY),height:Math.round(a.height),viewport_bottom:Math.round(a.bottom),mobile_nav_top:Math.round(n.top)}}')
def journey(b,url,width,variant):
    mobile=width<700
    candidate=variant=='candidate'
    c=b.new_context(viewport={'width':width,'height':700 if width==320 else 844 if mobile else 900},has_touch=mobile,is_mobile=mobile,accept_downloads=True,service_workers='block')
    errors=[];off=[]
    def local(r):
        if r.request.url.startswith(url) and r.request.method in ('GET','HEAD'):r.continue_()
        else:off.append(r.request.method);r.abort()
    c.route('**/*',local)
    p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
    q=p.locator
    try:
        assert p.goto(url,wait_until='load').ok
        a0=time.perf_counter();action(p,p.get_by_role('button',name='Open five-month synthetic case'),mobile)
        expect(q('#cg-close-status')).to_have_attribute('data-holds','18',timeout=20000)
        expect(q('#cg-step-review')).to_have_attribute('aria-current','step')
        intake=ms_since(a0)
        ready=q('.cw-states')
        expect(ready).to_contain_text('18 open holds')
        expect(ready).to_contain_text('Draft only')
        review=q('#cg-experience-review' if candidate else '.cw-next-required button')
        expect(review).to_be_visible()
        assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
        if candidate:
            expect(q('#cg-experience-brief')).to_be_visible()
            expect(q('#cg-experience-brief .cg-experience-scope')).to_contain_text('2041-01–2041-05')
            expect(q('#cg-experience-brief .cg-experience-locator')).to_contain_text('PDF page')
            expect(ready).to_contain_text('Not compared')
            p.screenshot(path=out/f'closeguard-{width}-prepared.png',animations='disabled')
        action_top=geometry(p,review)
        t=time.perf_counter();action(p,review,mobile)
        panel,source,body=same_source(p)
        source_ms=ms_since(t)
        if candidate:
            p.screenshot(path=out/f'closeguard-{width}-source.png',animations='disabled')
        action(p,p.get_by_role('button',name='Close evidence panel'),mobile)
        expect(panel).not_to_be_visible()
        expect(review).to_be_focused()
        # Direct route; neither visual brief nor action can grant a ledger export.
        cash=q('#cg-experience-cash') if candidate else view(p,'ledger')
        t=time.perf_counter();action(p,cash,mobile)
        expect(q('#cg-ledger-review-input')).to_be_visible()
        cash_ms=ms_since(t)
        p.locator('#cg-ledger-review-input').set_input_files(a.site/'fixtures'/'ledger-review-template.json')
        expect(q('#cg-ledger-review-status')).to_contain_text('Ledger supplied for 1 of 5 loaded month(s).')
        if candidate:
            expect(ready).to_contain_text('Comparison needs review')
            p.screenshot(path=out/f'closeguard-{width}-comparison.png',animations='disabled')
        ledger=downloaded(p,q('#cg-ledger-review-download'))
        # Period navigation must keep native scope and change no approval controls.
        if candidate:
            action(p,q('#cg-experience-periods'),mobile)
            expect(q('#cg-close-period')).to_be_focused()
            q('#cg-close-period').select_option('2041-02')
            expect(q('#cg-experience-brief .cg-experience-scope')).to_contain_text('2041-02 selected')
            q('#cg-close-period').select_option('all')
        else:action(p,view(p,'statement'),mobile)
        t=time.perf_counter();action(p,q('#cg-experience-deliver' if candidate else '#cg-step-export'),mobile)
        expect(q('#cg-step-export')).to_have_attribute('aria-current','step')
        expect(q('#cg-close-draft-workpaper')).to_be_enabled()
        expect(q('#cg-close-workpaper')).to_be_disabled()
        expect(q('#csv')).to_be_disabled()
        delivery_ms=ms_since(t)
        if candidate:p.screenshot(path=out/f'closeguard-{width}-delivery.png',animations='disabled')
        draft=downloaded(p,q('#cg-close-draft-workpaper'));memo=downloaded(p,q('#cg-close-native-pdf'))
        inspect(draft,memo,ledger)
        if candidate:
            for suffix,data in [('draft.xlsx',draft),('memo.pdf',memo),('ledger.xlsx',ledger)]:
                (out/f'closeguard-{width}-{suffix}').write_bytes(data)
        axe=None
        if candidate and a.axe:
            q('#cg-step-review').click()
            expect(q('#cg-experience-brief')).to_be_visible()
            p.add_script_tag(url=url+'__experience_axe.js')
            raw=p.evaluate("""async()=>{const x=await axe.run(document.querySelector('#cg-experience-brief'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:x.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:x.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),pass:x.passes.length};}""")
            axe=raw
        assert not off and not errors,(off,errors)
        return {'width':width,'variant':variant,'intake_to_prepared_ms':intake,'source_open_ms':source_ms,'cash_open_ms':cash_ms,
                'deliver_to_draft_action_ms':delivery_ms,'meaningful_actions':{'source_open':1,'cash_open':1,'deliver_to_draft_action':1},
                'review_action_geometry':action_top,'source_reference':source,'source_render_hash':digest(body.encode()),
                'artifacts':{'draft':digest(draft),'memo':digest(memo),'ledger':digest(ledger)},'axe':axe}
    finally:c.close()
with ExitStack() as stack:
    bw=stack.enter_context(run_server(a.baseline));cw=stack.enter_context(run_server(a.site))
    p=stack.enter_context(sync_playwright())
    browser=p.chromium.launch(executable_path=a.chrome.resolve(),args=['--no-sandbox'])
    try:
        receipts=[]
        for w in (1440,390,320):
            bl=journey(browser,bw,w,'baseline')
            cx=journey(browser,cw,w,'candidate')
            for key in ('source_reference','source_render_hash','artifacts'):
                assert bl[key]==cx[key],(w,key,bl[key],cx[key])
            receipts+=[bl,cx]
            print(json.dumps(cx),flush=True)
        report={'chromium':browser.version,'test_mode':'Synthetic, local browser automation; not physical or staff acceptance.',
                'byte_parity':'Controller workbook, native PDF and cash comparison XLSX matched baseline at each width.',
                'measurements':receipts}
        (out/'experience-browser-receipt.json').write_text(json.dumps(report,indent=2)+'\n')
    finally:browser.close()
