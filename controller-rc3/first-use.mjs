const get=id=>document.getElementById(id);
const start=get('cg-complex-sample'), notice=get('cg-environment-hint'), account=get('cg-accountant');
const alt=get('cg-workflow-other');
// An intake error needs a visible remedy, rather than a collapsed error message.
const state=new MutationObserver(()=>{
 if(get('pdfStatus').dataset.intakeState==='hold') alt.open=true;
});
state.observe(get('pdfStatus'),{attributes:true,attributeFilter:['data-intake-state']});
const token=new URLSearchParams(location.hash.slice(1)).get('private');
const local=location.protocol==='http:'&&location.hostname==='127.0.0.1';
if(local&&!/^[a-f0-9]{64}$/.test(token??'')){
 get('cg-environment').textContent='CLOSEGUARD · PROCESSED LOCALLY';
 notice.textContent='The prepared interview case uses redacted inputs. Use private launch for authorized originals.';
}
if(local&&/^[a-f0-9]{64}$/.test(token??'')){
 const tag=get('cg-start-case'), heading=get('cg-start-heading'), copy=get('cg-start-copy');
 tag.textContent='PRIVATE INTERVIEW CASE';
 account.dataset.privateMode='true';
 heading.textContent='Opening the original Fidelity statements';
 copy.textContent='The five local statements will be processed in this browser. Until the checks finish, no reconciliation result is shown.';
 notice.textContent='Private loopback session. Do not screen-share this mode without authorization.';
 get('cg-upload-privacy').textContent='Use only authorized documents in this private local session.';
 get('cg-environment').textContent='PRIVATE LOCAL SESSION';
 start.remove();
 const live=document.createElement('p');live.setAttribute('role','status');
 get('cg-start-copy').after(live);live.textContent='Retrieving statements from this computer…';
 const options={headers:{'X-CloseGuard-Session':token},cache:'no-store',redirect:'error',credentials:'same-origin'};
 const from=async path=>{const r=await fetch(new URL(path,import.meta.url),options);if(!r.ok)throw new Error('The local source session is unavailable.');return r;};
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), n=>n.toString(16).padStart(2,'0')).join('');
 let expected=null;
 try{
  const config=await (await from('./private-session')).json();
  if(!Array.isArray(config.documents)||config.documents.length!==5||
     config.documents.some((d,i)=>d.slot!==i||!/^\d{4}-\d{2}$/.test(d.period)||!(/^[0-9a-f]{64}$/).test(d.sha256)))throw new Error();
  expected=config.documents.length;
  const fileList=await Promise.all(config.documents.map(async d=>{
   const bytes=await (await from('./private-source/'+d.slot)).arrayBuffer();
   if(await digest(bytes)!==d.sha256)throw new Error();
   return new File([bytes],d.period+'.pdf',{type:'application/pdf'});
  }));
  if(fileList.length!==expected||get('pdfFiles').files.length)throw new Error();
  const transferred=new DataTransfer();fileList.forEach(f=>transferred.items.add(f));
  const picker=get('pdfFiles');picker.files=transferred.files;picker.dispatchEvent(new Event('change',{bubbles:true}));
  const confirm=get('pdfConfirm');confirm.checked=true;confirm.dispatchEvent(new Event('change',{bubbles:true}));
  live.textContent='Checking five statements…';account.dataset.sourceWait='true';
  get('pdfRun').click();
  document.addEventListener('closeguard-pdf-admitted',()=>{
   delete account.dataset.sourceWait;
   heading.textContent='Original Fidelity statements loaded';
   copy.textContent='Return to Overview to review the statement checks and unresolved evidence.';
   live.textContent='';
  },{once:true});
 }catch{
  delete account.dataset.sourceWait;
  heading.textContent='The private case could not open';
  copy.textContent='Close this session and relaunch with the five original statements. No document was submitted or replaced.';
  live.textContent='Reconciliation has not started.';
  alt.open=true;
 }
}
