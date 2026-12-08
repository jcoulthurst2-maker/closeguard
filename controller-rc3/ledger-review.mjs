import {FIXTURES} from './customer-sop-model.mjs';
import {LEDGER_BOOK,LEDGER_NOTICE,MAX_LEDGER_BYTES,parseLedgerReview,reviewTrial} from './ledger-review-model.mjs';
import {workbook} from './controller-exports.mjs';

const q=id=>document.getElementById(id), panel=q('cg-ledger-review-panel'), legacy=q('cg-ledger-section');
const input=q('cg-ledger-review-input'), status=q('cg-ledger-review-status'), details=q('cg-ledger-review-detail');
const download=q('cg-ledger-review-download'), clear=q('cg-ledger-review-clear');
legacy.before(panel);
let active=null,pending=null,sequence=0,discarded=false;
function label(text,state='waiting',summary=''){status.textContent=text;status.dataset.state=state;if(summary)status.dataset.summary=summary;else delete status.dataset.summary;}
function show(parent,tag,text){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
function current(){
 const packet=original, attempt=getPdfAttemptState();
 const controls=packet?.controls;
 if(attempt.status!=='admitted'||!Array.isArray(controls)||!controls.length||controls.length>5||
    directPdfQualification.get(packet)!=='fidelity-pdf'||!getTrustedPdfIdentity(packet)||
    getTrustedFinancialDisposition(packet)?.status!=='pass'||
    !controls.every(c=>/^2041-0[1-5]$/.test(c.period)&&FIXTURES[c.period]===c.sourceHash))return null;
 return {packet,attempt};
}
const same=(a,b)=>!!a&&!!b&&a.packet===b.packet&&a.attempt===b.attempt;
function scope(pinned){
 const events=pinned.packet.events;
 return pinned.packet.controls.map(c=>({period:c.period,sourceSha256:c.sourceHash,opening:c.cashOpen,closing:c.cashClose,
   rows:events.filter(e=>e.period===c.period&&e.cash!=='0.00')
      .map(e=>({id:e.id,date:e.date??null,dateStatus:e.dateStatus,amount:e.cash,page:e.page,row:e.sourceRow}))}));
}
function invalidate(message,flag='waiting'){
 sequence++;active=null;pending=null;globalThis.closeguardPlanLedger?.(original,null);download.disabled=true;clear.disabled=true;details.replaceChildren();
 if(message)label(message,flag);
}
function refresh(){
 const view=current();
 input.disabled=!view||discarded;
 if((active&&!same(view,active.pin))||(pending&&!same(view,pending))){
  invalidate('Nothing was carried forward. Re-select the ledger for the currently admitted statement set.','attention');
  return;
 }
 if(!view){
  if(!discarded&&!active&&!pending)label('Load one or more supported January–May 2041 fictional statement PDFs. Other statements stay in the standard workbench.');
  return;
 }
 if(!active&&!pending&&!discarded&&status.dataset.state==='waiting')label('Choose the separately prepared fictional ledger JSON for these loaded months. Reports are kept only while this statement set is active.');
}
function render(report){
 details.replaceChildren();
 const headline=report.status==='Review required'?'Review required.':'No differences in supplied records.';
 const coverage=report.covered+' of '+report.loaded+' months supplied';
 const held=report.status==='Review required';
 label(headline+' Ledger supplied for '+report.covered+' of '+report.loaded+' loaded month(s).',held?'attention':'good',
  (held?'Review required':'No differences in supplied records')+' · '+coverage);
 const periods=show(details,'ul','');periods.className='cg-ledger-review-list';
 for(const row of report.coverage){
  const item=show(periods,'li','');
  show(item,'strong',row.period+' · '+row.status);
  if(row.reference)show(item,'p',row.reference+' · '+row.exact+' exact unique cash matches · closing difference '+row.deltas.closing+' USD.');
  for(const why of row.reasons)show(item,'p',why);
  const exceptions=(row.entries??[]).filter(e=>e.status!=='Exact unique');
  if(exceptions.length){
   const inspect=show(item,'details','');
   show(inspect,'summary','Inspect '+exceptions.length+' row exception(s)');
   const preview=show(inspect,'ol','');
   for(const e of exceptions.slice(0,20)){
    const s=e.statement,l=e.ledger;
    show(preview,'li',e.status+' · '+(s?
      [s.id,s.date??'date missing',s.dateStatus,s.amount+' USD','PDF page '+s.page+' row '+s.row].join(' · '):
      [l.id,l.date,l.amount+' USD','ledger '+row.reference].join(' · ')));
   }
   if(exceptions.length>20)show(inspect,'p','Showing the first 20. The comparison workbook includes every row.');
  }
 }
}
function storeWorkbook(r){
 const amountTitle='Exact signed decimal USD (text)';
 const coverage=[['Period','Comparison disposition','Statement PDF SHA-256','Ledger export reference','Statement cash rows','Ledger cash rows','Exact unique matches','Action / limitation'],
   ...r.coverage.map(x=>[x.period,x.status,x.sourceSha256,x.reference??null,x.statementRows??null,x.ledgerRows??null,x.exact??null,x.reasons.join(' | ')])];
 const balances=[['Period','Measure',amountTitle+' · Statement',amountTitle+' · Ledger',amountTitle+' · Statement minus ledger'],
   ...r.coverage.filter(x=>x.ledger).flatMap(x=>[
    ['opening','Opening'],['activity','Cash activity'],['closing','Closing'],['recalculated','Recalculated closing'],['variance','Calculated minus stated closing']
   ].map(([k,t])=>[x.period,t,x.statement[k],x.ledger[k],x.deltas[k]??null]))];
 const rows=[['Period','Ledger export reference','Disposition','Statement row ID','Statement date','Statement date status','Statement cash USD','PDF page','PDF row','Ledger row ID','Ledger date','Ledger cash USD'],
   ...r.coverage.flatMap(p=>(p.entries??[]).map(x=>[p.period,p.reference,x.status,x.statement?.id??null,x.statement?.date??null,
    x.statement?.dateStatus??null,x.statement?.amount??null,x.statement?.page??null,x.statement?.row??null,
    x.ledger?.id??null,x.ledger?.date??null,x.ledger?.amount??null]))];
 const metadata=[['Ledger comparison · fictional core cash only','Result'],
   ['Disposition',r.status],['Mapped book',r.book],['Currency',r.currency],['Ledger source SHA-256',r.ledgerSha256],
   ['Loaded statement periods',r.loaded],['Periods with supplied ledger',r.covered],
   ['Authority',r.notice],['Amounts','Exact decimal text preserves signed values without spreadsheet rounding.'],
   ['Statement exports','Separate. This report does not change the authoritative statement review or its evidence holds.']];
 return workbook([{name:'Comparison cover',rows:metadata},{name:'Period coverage',rows:coverage},{name:'Core cash balances',rows:balances},{name:'Cash row evidence',rows}]);
}
input.addEventListener('change',async()=>{
 const file=input.files?.[0];
 input.value='';
 if(!file)return;
 invalidate();
 const pin=current(),seq=sequence;
 if(!pin||discarded){label('Load supported fictional statements before comparing a ledger.','attention');return;}
 pending=pin;
 label('Reading the separate ledger locally…','working');
 try{
  if(file.size>MAX_LEDGER_BYTES)throw Error('The uploaded ledger exceeds the fictional format size limit.');
  const bytes=new Uint8Array(await file.arrayBuffer()), ledger=parseLedgerReview(bytes);
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(seq!==sequence||!same(pin,current()))return;
  const report=reviewTrial({statements:scope(pin),input:ledger,ledgerSha256:hash});
  if(seq!==sequence||!same(pin,current()))return;
  active={pin,report};pending=null;
  globalThis.closeguardPlanLedger?.(original,{status:report.status,fingerprint:report.ledgerSha256,covered:report.covered,total:report.loaded,
    periods:report.coverage.map(x=>[x.period,x.status])});
  render(report);download.disabled=false;clear.disabled=false;
 }catch(error){
  if(seq!==sequence)return;
  invalidate(error.message||'This ledger could not be read. Select a fresh fictional export.','attention');
 }
});
clear.addEventListener('click',()=>{
 invalidate('Comparison cleared. Statement review and its existing holds are unchanged.','waiting');
 input.focus();
});
download.addEventListener('click',()=>{
 if(discarded||!active||!same(active.pin,current())){
  invalidate('This comparison is no longer current. Reload the statement and re-select the ledger.','attention');return;
 }
 try{
  const u=URL.createObjectURL(new Blob([storeWorkbook(active.report)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=u;a.download='closeguard-core-cash-comparison.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);
 }catch{
  label('The comparison workbook could not be produced. The statement workpaper remains separate.','attention');
 }
});
q('pdfFiles').addEventListener('change',()=>{
 const wasCompared=!!(active||pending);
 discarded=true;
 if(wasCompared)invalidate('Replacement selected. After it is admitted, re-select the separate ledger for the new statement set.','attention');
 else label('Replacement selected. Admit a supported statement set to compare a ledger.','waiting');
 input.disabled=true;
},true);
new MutationObserver(refresh).observe(q('pdfStatus'),{attributes:true,subtree:true,childList:true});
document.addEventListener('closeguard-pdf-admitted',()=>{
 discarded=false;invalidate();status.dataset.state='waiting';refresh();
});
refresh();
