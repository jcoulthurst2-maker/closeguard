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
  const eligible=!!model();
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
   const full=model(true);
   if(!full?.reporting)throw Error('Trusted reporting evidence is unavailable. The original workpaper remains available.');
   const {reporting,...presentation}=full;
   const [{controllerMemoPdf},{buildControllerIntelligence},{reportingPolicy}]=await Promise.all([
     import('./controller-memo-pdf.mjs'),import('./controller-intelligence.mjs'),import('./controller-reporting-policy.mjs')
   ]);
   const trustedRows=new Map(reporting.typedRows);
   const intelligence=buildControllerIntelligence({
     ...presentation,reportPeriods:reporting.reportPeriods,queue:reporting.queue
   },{
     financialDisposition:reporting.financialDisposition,semanticHolds:reporting.semanticHolds,
     directPdf:reporting.directPdf,evidenceReady:reporting.evidenceReady,sourceCoverage:reporting.sourceCoverage,policy:reportingPolicy,trustedRow:id=>trustedRows.get(id)
   });
   const bytes=supplement?JSON.stringify({
     format:'cg-memo-evidence-index-v1',sourceFingerprint:presentation.sourceFingerprint,
     workpaperId:presentation.workpaperId,draft:presentation.draft,validation:presentation.validation,
     intelligence
   },null,2)+'\n':await controllerMemoPdf({...presentation,intelligence});
   if(JSON.stringify(model(true))!==JSON.stringify(full)||JSON.stringify(model())!==before)throw Error('The statement or review changed. Reopen Deliver and retry.');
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
 window.addEventListener('load',update);
 update();
}
