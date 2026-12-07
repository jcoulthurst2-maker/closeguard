"""Local, synthetic correction acceptance, including real cross-tab and touch behavior."""
import argparse
from contextlib import closing
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser()
parser.add_argument('--site',type=Path,default=Path(__file__).resolve().parents[1]/'site')
parser.add_argument('--chrome',type=Path,required=True)
parser.add_argument('--out',type=Path,required=True)
a=parser.parse_args()
site=a.site.resolve()
out=a.out.resolve()
out.mkdir(parents=True,exist_ok=True)
key='closeguard:cg-local-practice-sop-v1'
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=site))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
results=[]
unrouted=[]
errors=[]
def ctx(browser,width):
    c=browser.new_context(viewport={'width':width,'height':860},is_mobile=width<600,has_touch=width<600,service_workers='block')
    def route(r):
        if r.request.url.startswith(url) and r.request.method in ('GET','HEAD'):r.continue_()
        else:unrouted.append(r.request.method);r.abort()
    c.route('**/*',route)
    return c
def L(p,id):return p.locator('#cg-sop-'+id)
def show(p,id):
    el=L(p,id)
    if el.get_attribute('open') is None:el.locator('summary').first.click()
def page(c):
    p=c.new_page()
    p.on('pageerror',lambda e:errors.append(str(e)))
    assert p.goto(url,wait_until='load').ok
    show(p,'details')
    show(p,'revision')
    return p
def state(p):
    return p.evaluate('key=>JSON.parse(localStorage.getItem(key))',key)
def save(p,owner='accounting'):
    L(p,'owner').select_option(owner)
    L(p,'save').click()
    expect(L(p,'confirm')).to_be_visible()
def snapshot(p,name):
    p.screenshot(path=out/(name+'.png'),animations='disabled')
def cross_tab(browser):
    with closing(ctx(browser,1440)) as c:
        first,second=page(c),page(c)
        save(first)
        expect(L(second,'confirm')).to_be_visible()
        L(first,'attest').check()
        expect(L(first,'approve')).to_be_enabled()
        old=state(first)['orgs']['alder']['draft']
        L(second,'discard').click()
        expect(L(second,'confirm')).to_be_hidden()
        save(second)
        expect(L(first,'confirm')).to_be_visible()
        expect(L(first,'attest')).not_to_be_checked()
        expect(L(first,'approve')).to_be_disabled()
        new=state(first)['orgs']['alder']['draft']
        assert old['version']==new['version'] and old['owner']==new['owner']
        assert old['draftId']!=new['draftId']
        assert state(first)['orgs']['alder']['profiles']==[{'version':1,'owner':'brokerage'}]
        first.reload()
        show(first,'details');show(first,'revision')
        assert state(first)['orgs']['alder']['draft']==new
        expect(L(first,'attest')).not_to_be_checked()
        L(first,'attest').check()
        L(first,'approve').click()
        expect(L(first,'status')).to_contain_text('Practice SOP approved')
        expect(L(second,'confirm')).to_be_hidden()
        assert state(first)['orgs']['alder']['profiles']==[{'version':1,'owner':'brokerage'},{'version':2,'owner':'accounting'}]
        results.append({'name':'cross-tab same-content replacement needs fresh confirmation through reload','status':'pass'})
def legacy(browser):
    with closing(ctx(browser,1440)) as c:
        p=page(c)
        save(p);L(p,'attest').check();L(p,'approve').click()
        expect(L(p,'status')).to_contain_text('Practice SOP approved')
        L(p,'arm').click()
        p.locator('#pdfFiles').set_input_files(site/'fixtures'/'complex'/'2041-01.pdf')
        p.locator('#pdfConfirm').check()
        p.locator('#pdfRun').click()
        expect(L(p,'status')).to_contain_text('Practice run saved',timeout=18000)
        s=state(p)
        committed=s['orgs']['alder']['profiles']
        receipts=s['orgs']['alder']['receipts']
        assert committed[-1]=={'version':2,'owner':'accounting'} and len(receipts)==1
        s['orgs']['alder']['draft']={'version':3,'owner':'treasury'}
        s['epoch']+=1
        p.evaluate('([key, data])=>localStorage.setItem(key,JSON.stringify(data))',[key,s])
        p.reload();show(p,'details');show(p,'revision')
        expect(L(p,'confirm')).to_be_hidden()
        expect(L(p,'approve')).to_be_disabled()
        expect(L(p,'version')).to_contain_text('older unapproved draft cannot be confirmed')
        expect(L(p,'version')).to_contain_text('Brokerage close v2')
        show(p,'history')
        expect(L(p,'receipts')).to_contain_text('2041-01 · SOP v2 · Fund Accounting')
        assert state(p)==s # passive migration never overwrites the only copy
        save(p,'treasury')
        latest=state(p)
        assert latest['orgs']['alder']['profiles']==committed
        assert latest['orgs']['alder']['receipts']==receipts
        assert latest['orgs']['alder']['draft']['version']==3
        assert latest['orgs']['alder']['draft']['draftId'].startswith('alder:')
        expect(L(p,'approve')).to_be_disabled()
        snapshot(p,'legacy-draft-new-review')
        results.append({'name':'legacy unapproved draft withheld; approved profile and actual prior receipt preserved','status':'pass'})
def target(browser,width):
    mobile=width<600
    with closing(ctx(browser,width)) as c:
        p=c.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        assert p.goto(url,wait_until='load').ok
        starter=p.get_by_role('button',name='Open five-month synthetic case')
        if mobile: starter.tap()
        else: starter.focus();expect(starter).to_be_focused();p.keyboard.press('Enter')
        expect(p.locator('#cg-close-status')).to_have_attribute('data-holds','18',timeout=20000)
        finding=p.locator('.cw-next-required button')
        if mobile: finding.tap()
        else: finding.focus();expect(finding).to_be_focused();p.keyboard.press('Enter')
        panel=p.locator('dialog.cw-context[open], .cw-docked:not([hidden])')
        expect(panel).to_be_visible()
        summary=panel.locator('.cw-legacy-select > summary')
        expect(summary).to_have_text('Select an item by reference')
        box=summary.bounding_box();assert box and box['height'] >= (44 if mobile else 24),box
        if mobile:summary.tap()
        else:summary.focus();expect(summary).to_be_focused();p.keyboard.press('Enter')
        select=panel.locator('#cg-close-exceptions')
        expect(select).to_be_visible()
        prior=select.input_value()
        next_id=select.locator('option').evaluate_all('(options, prior)=>options.find(o=>o.value&&o.value!==prior).value',prior)
        select.select_option(next_id)
        expect(select).to_have_value(next_id)
        expect(p.locator('#cg-close-status')).to_have_attribute('data-holds','18')
        snapshot(p,f'picker-{width}')
        results.append({'name':f'evidence reference selectable at viewport {width}','status':'pass',
                        'target_css_width':box['width'],'target_css_height':box['height'],'holds':18})
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=str(a.chrome.resolve()),args=['--no-sandbox'])
    try:
        cross_tab(b)
        legacy(b)
        for width in (1440,390,320):target(b,width)
        assert not unrouted and not errors,(unrouted,errors)
        receipt={'chromium':b.version,'index_sha256':sha256((site/'index.html').read_bytes()).hexdigest(),
                 'application_errors':errors,'off_origin_attempts':unrouted,'scenarios':results}
        (out/'correction-results.json').write_text(json.dumps(receipt,indent=2)+'\n')
        print(json.dumps(receipt,indent=2))
    finally:b.close();server.shutdown()
