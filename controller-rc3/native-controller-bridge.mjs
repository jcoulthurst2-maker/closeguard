import {buildControllerEditorial} from './controller-editorial.mjs';
import {buildGuidedReport} from './guided-report.mjs';
const toolbar=document.getElementById('cg-close-downloads');
if(toolbar){
 const button=document.createElement('button');button.type='button';button.id='cg-close-native-pdf';button.className='primary';button.textContent='Download Controller memo (.pdf)';button.disabled=true;
 const status=document.createElement('p');status.id='cg-native-pdf-status';status.setAttribute('role','status');status.className='cg-help';status.hidden=true;
 toolbar.prepend(button);toolbar.after(status);
 const archive=document.getElementById('cg-archive-content');
 const detail=document.createElement('button');detail.type='button';
 detail.textContent='Download memo evidence index (.json)';detail.id='cg-close-memo-evidence';detail.disabled=true;
 if(archive){
  const group=document.createElement('div');group.className='bar';
  group.append(detail);archive.insertAdjacentElement('afterend',group);
 }
 let busy=false;
 const model=(includeReporting=false)=>{try{return typeof globalThis.closeguardControllerPdfModel==='function'?globalThis.closeguardControllerPdfModel(includeReporting):null;}catch{return null;}};
 function update(){
  const eligible=!!model()&&!!globalThis.closeguardWorkPlan?.()?.artifactModel;
  if(button.disabled!==(busy||!eligible))button.disabled=busy||!eligible;
  if(detail.disabled!==(busy||!eligible))detail.disabled=busy||!eligible;
  const old=document.getElementById('cg-close-brief');if(old&&!old.hidden)old.hidden=true;
 }
 function download(bytes,filename,type){
  const u=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
  a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),2500);
 }
 async function generate(supplement=false){
  const snapshot=model();if(!snapshot||busy)return;const before=JSON.stringify(snapshot);busy=true;update();status.hidden=false;status.textContent=supplement?'Preparing the memo evidence index…':'Preparing the native Controller PDF…';
  try{
   const unit=globalThis.closeguardWorkPlan?.();
   if(!unit?.artifactModel||!unit.reporting)throw Error('The current evidence and work plan are not ready. Reopen the statement review.');
   const {plan,reporting:intelligence}=unit, full=model(true);
   const presentation=unit.artifactModel;
   const logFor=p=>globalThis.closeguardInvestigationActions?.get(p)??null;
   const closeLog=logFor(plan), closeLogSnapshot=JSON.stringify(closeLog);
   const guidance=buildGuidedReport(unit,closeLog);
   const revision=plan.revision;
   const editorial=buildControllerEditorial(unit,closeLog);
   if(!editorial||editorial.revision!==revision)throw Error('The reporting basis is unavailable for this review revision.');
   const {controllerMemoPdf}=await import('./controller-memo-pdf.mjs');
   const nativeModel={...presentation,preparedBy:snapshot.preparedBy,workPlan:plan,editorial,intelligence,narrative:unit.words,guidance,localInvestigationRecords:closeLog?.records??[]};
   const rawPdf=supplement?null:await controllerMemoPdf(nativeModel);
   if(JSON.stringify(model(true))!==JSON.stringify(full)||JSON.stringify(model())!==before||JSON.stringify(logFor(globalThis.closeguardWorkPlan?.()?.plan))!==closeLogSnapshot)throw Error('The statement or review changed. Reopen Deliver and retry.');
   const artifact=globalThis.closeguardPlanDownload?.(supplement?'memo-evidence-index':'native-controller-pdf',revision,supplement?'export-evidence-index':'prepare-draft');
   if(!artifact)throw Error('The work plan changed. Open the new recommendation and retry.');
   const bytes=supplement?JSON.stringify({
     format:'cg-memo-evidence-index-v1',sourceFingerprint:presentation.sourceFingerprint,
     workpaperId:presentation.workpaperId,draft:presentation.draft,validation:presentation.validation,
     intelligence,workPlan:plan,editorial,guidance,localInvestigationRecords:closeLog?.records??[],artifact
   },null,2)+'\n':rawPdf;
   if(supplement){
    download(bytes,'closeguard-memo-evidence-index.json','application/json');
    status.textContent='Memo evidence index downloaded. Keep it with the authorized workpaper.';
   }else{
    if(!(bytes instanceof Uint8Array)||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('A native PDF could not be generated.');
    download(bytes,snapshot.draft?'closeguard-Controller-Memo-DRAFT-HOLDS.pdf':'closeguard-Controller-Memo-Statement-Review.pdf','application/pdf');
    status.textContent='Controller memo downloaded. No sign-off or posting is implied.';
   }
  }catch(e){status.textContent=e instanceof Error?e.message:'The requested document could not be generated.';}
  finally{busy=false;update();}
 }
 button.addEventListener('click',()=>generate());
 detail.addEventListener('click',()=>generate(true));
 const observer=new MutationObserver(update);
 for(const id of ['cg-close-status','cg-close-downloads','pdfStatus','cg-close-history','cg-close-period']){const x=document.getElementById(id);if(x){observer.observe(x,{attributes:true,childList:true,subtree:true,characterData:true});x.addEventListener('change',update);}}
 document.addEventListener('closeguard-pdf-admitted',update);
 document.addEventListener('closeguard-workplan',update);
 window.addEventListener('load',update);
 update();
}
