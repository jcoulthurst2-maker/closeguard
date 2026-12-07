const toolbar=document.getElementById('cg-close-downloads');
if(toolbar){
 const button=document.createElement('button');button.type='button';button.id='cg-close-native-pdf';button.className='primary';button.textContent='Download Controller memo (.pdf)';button.disabled=true;
 const status=document.createElement('p');status.id='cg-native-pdf-status';status.setAttribute('role','status');status.className='cg-help';status.hidden=true;
 toolbar.prepend(button);toolbar.after(status);
 let busy=false;
 const model=()=>{try{return typeof globalThis.closeguardControllerPdfModel==='function'?globalThis.closeguardControllerPdfModel():null;}catch{return null;}};
 function update(){
  const eligible=!!model();
  if(button.disabled!==(busy||!eligible))button.disabled=busy||!eligible;
  const old=document.getElementById('cg-close-brief');if(old&&!old.hidden)old.hidden=true;
 }
 button.addEventListener('click',async()=>{
  const snapshot=model();if(!snapshot||busy)return;const before=JSON.stringify(snapshot);busy=true;update();status.hidden=false;status.textContent='Preparing the native Controller PDF…';
  try{
   const {controllerMemoPdf}=await import('./controller-memo-pdf.mjs?v=ab8c3bb49eddd06b');
   const bytes=await controllerMemoPdf(snapshot);
   if(JSON.stringify(model())!==before)throw Error('The statement or review changed. Reopen Deliver and retry.');
   if(!(bytes instanceof Uint8Array)||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('A native PDF could not be generated.');
   const u=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');
   a.href=u;a.download=snapshot.draft?'closeguard-Controller-Memo-DRAFT-HOLDS.pdf':'closeguard-Controller-Memo-Statement-Review.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2500);
   status.textContent='Controller memo downloaded. No sign-off or posting is implied.';
  }catch(e){status.textContent=e instanceof Error?e.message:'A native PDF could not be generated.';}
  finally{busy=false;update();}
 });
 const observer=new MutationObserver(update);
 for(const id of ['cg-close-status','cg-close-downloads','pdfStatus','cg-close-history','cg-close-period']){const x=document.getElementById(id);if(x){observer.observe(x,{attributes:true,childList:true,subtree:true,characterData:true});x.addEventListener('change',update);}}
 document.addEventListener('closeguard-pdf-admitted',update);
 window.addEventListener('load',update);
 update();
}
