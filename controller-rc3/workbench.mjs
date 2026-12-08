import {compareSyntheticLedger} from './synthetic-ledger.mjs';
import {workbook} from './controller-exports.mjs';
const by=id=>document.getElementById(id),practiceHash='73f98dc4fac1317c0be9f700cc5551daab2a0f0e53a0b920f66e84a557febab4';
const period='2034-05',scope='CG-DEMO-CASH',ready=by('cg-ready-sample'),ledgerFile=by('cg-ledger-file'),reportNode=by('cg-ledger-result'),reportButton=by('cg-ledger-download');
let latest=null,request=0;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
function message(words,type=''){reportNode.textContent=words;reportNode.dataset.state=type;}
function trustedPractice(){
 const control=original?.controls?.length===1?original.controls[0]:null;
 if(!control||control.period!==period||control.sourceHash!==practiceHash||
  directPdfQualification.get(original)!=='fidelity-pdf'||getTrustedFinancialDisposition(original)?.status!=='pass')return null;
 const attempt=getPdfAttemptState();if(attempt.status!=='admitted')return null;
 return {packet:original,input:{account:scope,period,currency:'USD',sourceSha256:control.sourceHash,opening:control.cashOpen,closing:control.cashClose,
  rows:original.events.filter(row=>row.cash!=='0.00').map(row=>({id:row.id,date:row.date,dateStatus:row.dateStatus,amount:row.cash,page:row.page,row:row.sourceRow}))}};
}
function invalidate(){
 const view=trustedPractice();
 ledgerFile.disabled=!view;
 if(latest&&view?.packet!==latest.packet){latest=null;request++;reportButton.disabled=true;message('Statement changed or a replacement is pending. Re-select the ledger after the current practice statement is qualified.','attention');}
 if(!latest&&!view)reportButton.disabled=true;
}
const complex=by('cg-complex-sample'), label=by('cg-environment'), hint=by('cg-environment-hint');
const loopback=location.hostname==='localhost'||location.hostname==='127.0.0.1'||location.hostname==='[::1]';
if(loopback&&label&&hint){
 label.textContent='LOCAL WORKSPACE · NO DOCUMENT UPLOAD';
 hint.textContent='For the private case, select authorized originals here. Practice files are fictional.';
}
async function openPractice(batched=false){
 if(ready.disabled||complex?.disabled)return;
 const token=generation,prior=getPdfAttemptState();ready.disabled=true;if(complex)complex.disabled=true;
 by('pdfStatus').textContent=batched?'Opening the five redacted Fidelity statements…':'Opening the prepared fictional month…';
 try{
  let documents=[{path:'./fixtures/practice-statement.pdf',name:'Practice brokerage statement.pdf',sha256:practiceHash}];
  if(batched){
   const m=await fetch(new URL('./fixtures/truewind-case/manifest.json',import.meta.url));
   if(!m.ok)throw Error('The interview case is unavailable.');
   const manifest=await m.json(), periods=['2025-09','2025-10','2025-11','2025-12','2026-01'];
   if(!Array.isArray(manifest.documents)||manifest.documents.length!==5||!manifest.documents.every((d,i)=>d.period===periods[i]&&d.file===periods[i]+'.pdf'&&/^[a-f0-9]{64}$/.test(d.sha256)))throw Error('The interview case is incomplete.');
   documents=manifest.documents.map(d=>({path:'./fixtures/truewind-case/'+d.file,name:'Fidelity statement '+d.period+'.pdf',sha256:d.sha256}));
  }
  const files=await Promise.all(documents.map(async d=>{
   const response=await fetch(new URL(d.path,import.meta.url));
   if(!response.ok)throw Error('A prepared statement could not be opened.');
   const bytes=await response.arrayBuffer();
   if(await hash(bytes)!==d.sha256)throw Error('A prepared statement did not match its source fingerprint.');
   return new File([bytes],d.name,{type:'application/pdf'});
  }));
  if(token!==generation||prior!==getPdfAttemptState())return;
  const transfer=new DataTransfer();files.forEach(f=>transfer.items.add(f));
  by('pdfFiles').files=transfer.files;by('pdfFiles').dispatchEvent(new Event('change',{bubbles:true}));
  by('pdfConfirm').checked=true;by('pdfConfirm').dispatchEvent(new Event('change',{bubbles:true}));
  by('pdfRun').click();
 }catch(e){by('pdfStatus').textContent=e.message;by('cg-upload-action').textContent=e.message;}
 finally{ready.disabled=false;if(complex)complex.disabled=false;}
}
ready.addEventListener('click',()=>openPractice());
complex?.addEventListener('click',()=>openPractice(true));
ledgerFile.addEventListener('change',async()=>{
 const file=ledgerFile.files[0];ledgerFile.value='';
 if(!file)return;
 const pinned=trustedPractice(), seq=++request;
 latest=null;reportButton.disabled=true;
 try{
  if(!pinned)throw Error('Load the fixture-qualified May 2034 practice statement before comparing cash.');
  if(file.size>240000)throw Error('The synthetic ledger JSON exceeds the demo size limit.');
  const b=await file.arrayBuffer(),sha=await hash(b),record=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
  if(seq!==request||trustedPractice()?.packet!==pinned.packet)return;
  const report=compareSyntheticLedger(pinned.input,record);
  latest={packet:pinned.packet,report,sha,name:file.name};
  const lines=[report.status==='matched'?'Synthetic cash comparison matches.':'Synthetic cash comparison needs review.', 'Statement minus ledger closing: '+report.deltas.closing+' USD.',report.matches.length+' uniquely matched cash row(s).',...report.reasons,'Cash-only comparison. No posting or sign-off.'];
  reportNode.replaceChildren();for(const line of lines){const p=document.createElement('p');p.textContent=line;reportNode.append(p);}
  const exceptionRows=[...report.unmatched.statement.map(r=>['Statement only',r]),...report.unmatched.ledger.map(r=>['Ledger only',r])];
  if(exceptionRows.length){const list=document.createElement('ul');for(const [side,x] of exceptionRows){const item=document.createElement('li');item.textContent=[side,x.date,x.amount+' USD',x.id,x.page?'PDF page '+x.page+' row '+x.row:null].filter(Boolean).join(' · ');list.append(item);}reportNode.append(list);}
  reportNode.dataset.state=report.status==='matched'?'good':'attention';
  reportButton.disabled=false;
 }catch(e){if(seq===request)message(e instanceof SyntaxError?'This is not valid ledger JSON. Use the downloadable synthetic format.':e.message,'attention');}
});
function num(x){return /^-?\d{1,13}\.\d{2}$/.test(x??'')?Number(x):x;}
reportButton.addEventListener('click',()=>{
 if(!latest||trustedPractice()?.packet!==latest.packet){invalidate();return;}
 const {report:r,name,sha}=latest;
 const cells=[['Cash comparison only','Result'],['Account mapping',scope+' · practice statement only'],['Reporting period',period],['Currency','USD'],['Status',r.status],
  ['Statement PDF SHA-256',practiceHash],['Ledger file',name],['Ledger SHA-256',sha],['Authority',r.notice],['Review requests',r.reasons.join(' | ')]];
 const balance=[['Measure','Statement USD','Ledger USD','Statement minus ledger USD'],['Opening',num(r.statement.opening),num(r.ledger.opening),num(r.deltas.opening)],['Cash activity',num(r.statement.activity),num(r.ledger.activity),num(r.deltas.activity)],['Closing',num(r.statement.closing),num(r.ledger.closing),num(r.deltas.closing)],['Recalculated closing',num(r.statement.calculatedClosing),num(r.ledger.calculatedClosing),null],['Calculated minus reported close',num(r.statement.rollforwardDelta),num(r.ledger.rollforwardDelta),null]];
 const evidence=[['Disposition','Statement ID','Ledger ID','Effective date','Signed USD','PDF page','PDF extracted row'],
  ...r.matches.map(x=>['Exact unique',x.statement.id,x.ledger.id,x.statement.date,num(x.statement.amount),x.statement.page,x.statement.row]),
  ...r.unmatched.statement.map(x=>['Statement only',x.id,null,x.date,num(x.amount),x.page,x.row]),
  ...r.unmatched.ledger.map(x=>['Ledger only',null,x.id,x.date,num(x.amount)]),
  ...r.ambiguous.flatMap(g=>[...g.statement.map(x=>['Not matched: repeat',x.id,null,x.date,num(x.amount),x.page,x.row]),...g.ledger.map(x=>['Not matched: repeat',null,x.id,x.date,num(x.amount)])])];
 const build=workbook([{name:'Cash comparison cover',rows:cells},{name:'Cash rollforward',rows:balance},{name:'Row comparison',rows:evidence}]);
 const blob=new Blob([build],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='closeguard-synthetic-cash-comparison.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);
});
new MutationObserver(invalidate).observe(by('pdfStatus'),{childList:true,subtree:true,attributes:true});
document.addEventListener('closeguard-pdf-admitted',invalidate);
document.addEventListener('click',invalidate,true);
invalidate();
