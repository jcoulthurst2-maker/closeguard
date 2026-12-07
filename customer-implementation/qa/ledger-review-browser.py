"""Real Chromium intake, hold, stale-handling and XLSX tests with synthetic data only."""
import argparse
from contextlib import closing
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json, io
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from openpyxl import load_workbook

ap=argparse.ArgumentParser()
ap.add_argument('--chrome',required=True,type=Path)
ap.add_argument('--site',type=Path,default=Path(__file__).resolve().parents[1]/'site')
ap.add_argument('--out',required=True,type=Path)
a=ap.parse_args();site=a.site.resolve();out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=site)) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    def prepare(p,width):
        b=p.get_by_role('button',name='Open five-month synthetic case')
        b.tap() if width<600 else b.click()
        expect(p.locator('#cg-close-status')).to_have_attribute('data-holds','18',timeout=20000)
        p.locator('button[data-view=ledger]').click()
        expect(p.locator('#cg-ledger-review-panel')).to_be_visible()
        expect(p.locator('#cg-ledger-review-input')).to_be_enabled()
    def upload(p,data):
        p.locator('#cg-ledger-review-input').set_input_files({'name':'fictional-independent-ledger.json','mimeType':'application/json','buffer':data})
    def download(p,button):
        with p.expect_download() as result:button.click()
        file=result.value
        assert not file.failure()
        return Path(file.path()).read_bytes()
    def main(browser,width):
        errors=[];external=[]
        with closing(browser.new_context(viewport={'width':width,'height':860},is_mobile=width<600,has_touch=width<600,
                                         accept_downloads=True,service_workers='block')) as c:
            def route(r):
                if r.request.url.startswith(url) and r.request.method in ('GET','HEAD'):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route)
            p=c.new_page()
            p.on('pageerror',lambda e:errors.append(str(e)))
            assert p.goto(url,wait_until='load').ok
            expect(p.locator('#cg-ledger-review-input')).to_be_disabled()
            prepare(p,width)
            status=p.locator('#cg-ledger-review-status')
            export=p.locator('#cg-ledger-review-download')
            sample=(site/'fixtures'/'ledger-review-template.json').read_bytes()
            sample_obj=json.loads(sample)
            upload(p,sample)
            expect(status).to_contain_text('Review required. Ledger supplied for 1 of 5 loaded month(s).')
            d=p.locator('#cg-ledger-review-detail')
            expect(d).to_contain_text('2041-02 · No ledger supplied')
            d.locator('summary').first.click()
            expect(d).to_contain_text('ledger TRAINING-EXPORT-001')
            p.screenshot(path=out/f'closeguard-ledger-{width}.png',animations='disabled')
            x=download(p,export);(out/f'closeguard-ledger-{width}.xlsx').write_bytes(x)
            w=load_workbook(io.BytesIO(x),read_only=True,data_only=False)
            assert w.active.title=='Comparison cover'
            assert w.sheetnames==['Comparison cover','Period coverage','Core cash balances','Cash row evidence']
            overview=dict(w['Comparison cover'].values)
            assert overview['Ledger source SHA-256']==sha256(sample).hexdigest()
            assert 'not independently authenticated' in overview['Authority']
            cover=list(w['Period coverage'].values)
            assert [x[1] for x in cover[1:]]==['Review required']+['No ledger supplied']*4
            balances=list(w['Core cash balances'].values)
            assert balances[1][3]=='40.00' and balances[2][3]=='7.25' and balances[3][3]=='47.25'
            rows=list(w['Cash row evidence'].values)
            assert any(x[2]=='Ledger only' and x[9]=='EXAMPLE-001' and x[11]=='7.25' for x in rows[1:])
            assert all(cell.data_type!='f' for ws in w.worksheets for row in ws for cell in row)
            w.close()
            assert x==download(p,export),'Unchanged export is not reproducible'
            upload(p,b'{"periods":0,"periods":1}')
            expect(status).to_contain_text('repeated field')
            expect(export).to_be_disabled()
            invalid=json.loads(sample);invalid['periods'][0]['period']='2041-08'
            upload(p,json.dumps(invalid).encode())
            expect(status).to_contain_text('supported practice month');expect(export).to_be_disabled()
            upload(p,sample)
            expect(export).to_be_enabled()
            p.locator('#cg-ledger-review-clear').click();expect(export).to_be_disabled()
            expect(status).to_contain_text('Comparison cleared')
            upload(p,sample);expect(export).to_be_enabled()
            p.locator('#cg-step-upload').click()
            p.locator('#pdfFiles').set_input_files(site/'fixtures'/'complex'/'2041-02.pdf')
            expect(export).to_be_disabled()
            p.locator('#pdfConfirm').check();p.locator('#pdfRun').click()
            expect(p.locator('#pdfStatus')).to_have_attribute('data-intake-state','admitted',timeout=20000)
            p.locator('button[data-view=ledger]').click()
            expect(p.locator('#cg-ledger-review-input')).to_be_enabled()
            upload(p,sample)
            expect(status).to_contain_text('is not in the loaded statement')
            expect(export).to_be_disabled()
            recovered=json.loads(sample);recovered['periods'][0]['period']='2041-02';recovered['periods'][0]['rows'][0]['date']='2041-02-19'
            upload(p,json.dumps(recovered).encode())
            expect(status).to_contain_text('1 of 1 loaded month(s)')
            assert download(p,export).startswith(b'PK')
            p.reload()
            expect(export).to_be_disabled()
            assert not external and not errors,(external,errors)
            return {'width':width,'actual_download_digest':sha256(x).hexdigest(),'coverage_rows':len(cover)-1,
                    'row_evidence':len(rows)-1,'xlsx_repeat_same_bytes':True,'source_replacement_cannot_reuse_ledger':True,
                    'no_off_origin_requests_or_page_errors':True}
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=str(a.chrome.resolve()),args=['--no-sandbox'])
        results=[]
        try:
            for width in (1440,390,320):results.append(main(b,width))
            report={'browser':b.version,'results':results}
            (out/'browser-results.json').write_text(json.dumps(report,indent=2)+'\n')
            print(json.dumps(report,indent=2))
        finally:b.close();server.shutdown()
