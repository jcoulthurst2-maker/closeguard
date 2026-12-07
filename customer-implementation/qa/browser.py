"""Real Chromium, signed out, loopback-only synthetic configuration acceptance."""
import argparse, contextlib, io, json
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import perf_counter
from playwright.sync_api import sync_playwright, expect
from openpyxl import load_workbook
import fitz
import re

here=Path(__file__).resolve().parent
ap=argparse.ArgumentParser()
ap.add_argument('--chrome',type=Path,required=True)
ap.add_argument('--site',type=Path,default=here.parent/'site');ap.add_argument('--origin')
a=ap.parse_args()
site=a.site.resolve();out=here/'browser-artifacts';out.mkdir(exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=site))
Thread(target=server.serve_forever,daemon=True).start()
base=a.origin or f'http://127.0.0.1:{server.server_port}/'
key='closeguard:cg-local-practice-sop-v1'
fix=site/'fixtures'/'complex'
check=[]
def counted(label):
 check.append(label)
def open_site(p):
 assert p.goto(base,wait_until='load').ok
 p.set_default_timeout(10000)
 expect(p.locator('#cg-sop-details summary').first).to_be_visible()
def show(p,id):
 box=p.locator(id)
 if box.get_attribute('open') is None:box.locator('summary').first.click()
 return box
def l(p,id):return p.locator(id)
def bind(p):
 l(p,'#cg-sop-arm').click()
 expect(l(p,'#cg-sop-armed')).to_be_visible()
def load(p,period,already=False):
 l(p,'#cg-step-upload').click()
 l(p,'#pdfFiles').set_input_files(fix/(period+'.pdf'))
 l(p,'#pdfConfirm').check()
 l(p,'#pdfRun').click()
 expect(l(p,'#pdfStatus')).to_have_attribute('data-intake-state','admitted',timeout=17000)
 expect(l(p,'#cg-step-review')).to_have_attribute('aria-current','step')
def download(page,selector,fn):
 with page.expect_download() as outcome:selector.click()
 item=outcome.value
 assert not item.failure()
 dst=out/fn;item.save_as(dst)
 return dst
def receipts(p,org):
 return p.evaluate("(arg)=>JSON.parse(localStorage.getItem(arg[0])).orgs[arg[1]].receipts",[key,org])
def move(p,stage):
 l(p,'#cg-step-'+stage).click()
 expect(l(p,'#cg-step-'+stage)).to_have_attribute('aria-current','step')
def capture(p,fn,element=None):
 if element:element.scroll_into_view_if_needed()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.screenshot(path=out/fn,animations='disabled')
def close_errors(errors,outs):
 assert not errors, errors
 assert not outs, outs
def launch(b,width):
 c=b.new_context(viewport={'width':width,'height':860},is_mobile=width<700,has_touch=width<700,accept_downloads=True,service_workers='block')
 error=[];outs=[]
 def guard(r):
  if r.request.url.startswith(base) and r.request.method in ('GET','HEAD'):r.continue_()
  else:outs.append(r.request.url);r.abort()
 c.route('**/*',guard)
 c.on('page',lambda p:p.on('pageerror',lambda e:error.append(str(e))))
 return c,error,outs
def journey(b,width):
 c,errors,outs=launch(b,width)
 with contextlib.closing(c):
  p=c.new_page();open_site(p)
  box=show(p,'#cg-sop-details')
  expect(l(p,'#cg-sop-version')).to_contain_text('v1 · Evidence follow-up: Brokerage Operations')
  bind(p); t=perf_counter();load(p,'2041-01')
  expect(l(p,'#cg-sop-prepared')).to_contain_text('Brokerage Operations')
  first_ms=round((perf_counter()-t)*1000)
  count=int(l(p,'#cg-close-status').get_attribute('data-holds'))
  assert count>0
  assert len(receipts(p,'alder'))==1
  assert receipts(p,'alder')[0]['holds']==count
  counted(f'{width}: same source, new Alder practice run; source hold intact')
  capture(p,f'{width}-prepared.png',l(p,'#cg-sop-prepared'))
  move(p,'resolve')
  expect(l(p,'#cg-sop-review')).to_contain_text('neither sends a request nor resolves')
  l(p,'#cg-work-queue button').first.click()
  panel=l(p,'dialog[open]' if width<700 else '.cw-docked:not([hidden])')
  expect(panel.locator('#cg-sop-review')).to_be_visible()
  expect(panel.locator('#cg-close-exception')).to_contain_text('Source evidence')
  capture(p,f'{width}-inspector.png',panel.locator('#cg-sop-review'))
  p.get_by_role('button',name='Close evidence panel').click()
  move(p,'export');expect(l(p,'#cg-close-workpaper')).to_be_disabled()
  with_workbook=download(p,l(p,'#cg-close-draft-workpaper'),f'{width}-alder-draft.xlsx')
  with_memo=download(p,l(p,'#cg-close-native-pdf'),f'{width}-alder-memo.pdf')
  with_receipt=download(p,p.get_by_role('button',name='Download SOP handoff',exact=True),f'{width}-alder-handoff.txt')
  aText=with_receipt.read_text()
  assert all(term in aText for term in ['Alder House','Brokerage Operations','Evidence holds at intake: '+str(count),'not established','Not an authenticated audit receipt'])
  assert sha256((fix/'2041-01.pdf').read_bytes()).hexdigest() in aText
  wb=load_workbook(with_workbook,read_only=True,data_only=True)
  first_roll=[row for row in wb['Rollforward'].values if row and row[0]=='2041-01'];assert len(first_roll)==1
  assert len(list(wb['Required evidence holds'].values))==count+1
  assert wb.active.title=='Controller overview'
  wb.close()
  with fitz.open(with_memo) as memo:assert len(memo)==3 and 'DRAFT' in memo[0].get_text()
  counted(f'{width}: actual handoff, workpaper and three-page memo read; no final workbook')
  l(p,'#cg-sop-org').select_option('cove')
  expect(l(p,'#cg-sop-version')).to_contain_text('Treasury Operations')
  expect(l(p,'#cg-sop-deliver')).to_contain_text('Alder House')
  bind(p);load(p,'2041-01')
  expect(l(p,'#cg-sop-prepared')).to_contain_text('Treasury Operations')
  expect(l(p,'#cg-close-status')).to_have_attribute('data-holds',str(count))
  assert receipts(p,'cove')[0]['documents']==receipts(p,'alder')[0]['documents']
  counted(f'{width}: same exact PDF, Cove routing differs, hold count identical')
  move(p,'export')
  expect(l(p,'#cg-close-workpaper')).to_be_disabled()
  cove_xlsx=download(p,l(p,'#cg-close-draft-workpaper'),f'{width}-cove-draft.xlsx')
  wb=load_workbook(cove_xlsx,read_only=True,data_only=True)
  assert [row for row in wb['Rollforward'].values if row and row[0]=='2041-01']==first_roll
  wb.close()
  counted(f'{width}: rollforward rows are identical across fictional organizations')
  hist=show(p,'#cg-sop-history')
  p.get_by_role('button',name='Prepare next month after 2041-01').click()
  expect(l(p,'#cg-sop-armed')).to_contain_text('Select only the new 2041-02 PDF')
  next_pdf=download(p,p.get_by_role('link',name='Download practice statement for 2041-02'),f'{width}-next.pdf')
  assert next_pdf.read_bytes()==(fix/'2041-02.pdf').read_bytes()
  load(p,'2041-01') # ordinary statement loads, but not a repeat run
  expect(l(p,'#cg-sop-status')).to_contain_text('Select only the new 2041-02')
  expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  assert len(receipts(p,'cove'))==1
  load(p,'2041-02')
  expect(l(p,'#cg-sop-prepared')).to_contain_text('Treasury Operations')
  cr=receipts(p,'cove')
  assert len(cr)==2 and cr[-1]['continuedFrom']==cr[0]['key'] and cr[-1]['holds']==int(l(p,'#cg-close-status').get_attribute('data-holds'))
  counted(f'{width}: explicit repeat rejects old month and separately qualifies new PDF')
  l(p,'#cg-sop-org').select_option('alder');expect(hist).not_to_contain_text('Treasury Operations')
  show(p,'#cg-sop-revision')
  l(p,'#cg-sop-owner').select_option('accounting');l(p,'#cg-sop-save').click()
  expect(l(p,'#cg-sop-draft')).to_contain_text('Draft v2')
  expect(l(p,'#cg-sop-version')).to_contain_text('v1 · Evidence follow-up: Brokerage Operations')
  expect(l(p,'#cg-sop-approve')).to_be_disabled()
  capture(p,f'{width}-sop.png',l(p,'#cg-sop-draft'))
  p.reload()
  box=show(p,'#cg-sop-details');show(p,'#cg-sop-revision');show(p,'#cg-sop-history')
  expect(l(p,'#cg-sop-draft')).to_contain_text('Draft v2')
  expect(l(p,'#cg-sop-approve')).to_be_disabled()
  expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  l(p,'#cg-sop-attest').check();l(p,'#cg-sop-approve').click()
  expect(l(p,'#cg-sop-version')).to_contain_text('v2 · Evidence follow-up: Fund Accounting')
  expect(hist).to_contain_text('SOP v1 · Brokerage Operations')
  expect(p.get_by_role('button',name='Prepare next month after 2041-01')).to_have_count(0)
  bind(p);load(p,'2041-01');expect(l(p,'#cg-sop-prepared')).to_contain_text('Fund Accounting')
  assert [r['version'] for r in receipts(p,'alder')]==[1,2]
  counted(f'{width}: reload preserves draft and prior immutable v1 history; explicit v2 subsequently used')
  bind(p);load(p,'2041-01')
  expect(l(p,'#cg-sop-status')).to_contain_text('No duplicate receipt')
  assert len(receipts(p,'alder'))==2
  counted(f'{width}: repeated processing deduplicates SOP receipt without overriding latest observed hold')
  close_errors(errors,outs)
  return {'width':width,'first_statement_to_context_ms':first_ms,'initial_hold_count':count}
def isolation_recovery(b):
 c,errors,outs=launch(b,1440)
 with contextlib.closing(c):
  p=c.new_page();q=c.new_page();open_site(p);open_site(q)
  for page in [p,q]:show(page,'#cg-sop-details')
  bind(p)
  show(q,'#cg-sop-revision');l(q,'#cg-sop-owner').select_option('accounting');l(q,'#cg-sop-save').click()
  l(q,'#cg-sop-attest').check();l(q,'#cg-sop-approve').click()
  expect(l(p,'#cg-sop-status')).to_contain_text('changed in another tab')
  expect(l(p,'#cg-sop-armed')).to_be_hidden()
  load(p,'2041-01');expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  assert receipts(p,'alder')==[]
  counted('Cross-tab stale approval cannot be silently used for a new run')
  bind(p)
  l(p,'#cg-step-upload').click()
  l(p,'#pdfFiles').set_input_files({'name':'Unsupported layout.pdf','mimeType':'application/pdf','buffer':b'not a PDF'})
  l(p,'#pdfConfirm').check();l(p,'#pdfRun').click()
  expect(l(p,'#pdfStatus')).to_have_attribute('data-intake-state','hold',timeout=17000)
  assert not receipts(p,'alder');expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  load(p,'2041-01');expect(l(p,'#cg-sop-prepared')).to_contain_text('Fund Accounting')
  counted('Invalid PDF never consumes an SOP receipt; supported replacement recovers')
  # Same visual/economic PDF with non-fixture bytes is admitted by the core but never by SOP binding.
  bind(p)
  with fitz.open(fix/'2041-02.pdf') as fd:
   fd.set_metadata({**fd.metadata,'title':'Fictional PDF independently reserialized'})
   rewritten=fd.tobytes()
  l(p,'#pdfFiles').set_input_files({'name':'Reserialized practice February.pdf','mimeType':'application/pdf','buffer':rewritten})
  l(p,'#pdfConfirm').check();l(p,'#pdfRun').click()
  expect(l(p,'#pdfStatus')).to_have_attribute('data-intake-state','admitted',timeout=17000)
  expect(l(p,'#cg-sop-status')).to_contain_text('not part of the bundled synthetic set')
  expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  assert len(receipts(p,'alder'))==1
  counted('Re-serialized synthetic PDF can pass ordinary checks but cannot acquire script-defined SOP lineage')
  # File qualification in flight is not a place to select the SOP for that file.
  p.get_by_role('button',name='Cancel SOP selection').click()
  c.route('**/pdf-native.mjs',lambda r:r.continue_())
  l(p,'#cg-step-upload').click()
  l(p,'#pdfFiles').set_input_files(fix/'2041-03.pdf');l(p,'#pdfConfirm').check()
  p.evaluate("()=>{ document.querySelector('#pdfRun').click(); document.querySelector('#cg-sop-arm').click(); }")
  expect(l(p,'#pdfStatus')).to_have_attribute('data-intake-state','admitted',timeout=17000)
  assert len(receipts(p,'alder'))==1
  expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  counted('SOP selected after intake starts cannot attach to that in-flight file')
  p.evaluate("(arg)=>localStorage.setItem(arg,'{malformed')",key)
  p.reload();show(p,'#cg-sop-details')
  expect(l(p,'#cg-sop-arm')).to_be_disabled()
  expect(l(p,'#cg-sop-version')).to_contain_text('regular financial workflow is unchanged')
  load(p,'2041-01');expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  assert p.evaluate("(arg)=>localStorage.getItem(arg)",key)=='{malformed'
  close_errors(errors,outs)
  counted('Malformed local state fails closed; existing document workflow remains usable')
def lineage(b):
 c,errors,outs=launch(b,1440)
 with contextlib.closing(c):
  p=c.new_page();open_site(p);show(p,'#cg-sop-details')
  bind(p);load(p,'2041-02')
  expect(l(p,'#cg-sop-prepared')).to_be_visible()
  bind(p);load(p,'2041-01')
  expect(l(p,'#cg-sop-prepared')).to_be_visible()
  show(p,'#cg-sop-history')
  p.get_by_role('button',name='Prepare next month after 2041-01').click()
  load(p,'2041-02')
  expect(l(p,'#cg-sop-status')).to_contain_text('different run lineage')
  expect(l(p,'#cg-sop-prepared')).to_be_hidden()
  r=receipts(p,'alder')
  assert len(r)==2 and all(i['continuedFrom'] is None for i in r)
  close_errors(errors,outs)
  counted('Standalone February receipt never misrepresents a later January-to-February repeat')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(a.chrome.resolve()),args=['--no-sandbox'])
 try:
  rows=[journey(b,w) for w in [1440,390,320]]
  isolation_recovery(b)
  lineage(b)
  result={'browser':'Chromium '+b.version,'origin':base,'scenarios':check,'measurements':rows}
  (here/'browser-result.json').write_text(json.dumps(result,indent=2)+'\n')
  print(json.dumps(result,indent=2))
 finally:b.close();server.shutdown()
