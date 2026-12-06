/** Bounded extraction of positioned text; no rendering, PDF scripting, or remote PDF URL. */
import {getDocument, GlobalWorkerOptions, PDFWorker} from './vendor/pdfjs/pdf.min.mjs';
const parserURL=new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url);
GlobalWorkerOptions.workerSrc=parserURL.href;
const encoder=new TextEncoder();
export const MAX_BATCH=5500000,MAX_FILES=12;
const MAX_PAGES=100,MAX_TEXT=2000000,MAX_RUNS=10000;
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
const fail=msg=>{throw Error(msg)};
const clean=s=>s.replace(/[\u00a0\u2000-\u200a\u202f]/g,' ').replace(/[\u0000-\u001f\u007f]/g,'');
export function layoutText(items,{view,pageNumber}={}){
  if(items.length>MAX_RUNS)fail('Text layout exceeds source item limit.');
  const nonempty=items.flatMap((entry,index)=>entry.str?.trim()?[{entry,index}]:[]);
  // The bounded issuer layout contains a single paired right-margin tracking
  // mark. Exclude only that exact pair, not arbitrary sideways data. Refuse
  // other rotated / RTL decoded text rather than silently dropping it.
  const unsupported=nonempty.filter(({entry:i})=>{const [a,b,c,d]=i.transform??[];return Math.abs(b)>0.1||Math.abs(c)>0.1||a<=0||d<=0||i.dir==='rtl';});
  const close=(a,b,t=0.1)=>Math.abs(a-b)<=t;
  const margin=({entry:i},offset)=>{const [a,b,c,d,x,y]=i.transform??[];return Array.isArray(view)&&i.dir==='ltr'&&close(a,0)&&close(d,0)&&close(b,7)&&close(c,-7)&&close(view[2]-x,12,0.25)&&close(y-view[1],offset,0.25);};
  const tracking=unsupported.find(u=>/^MR_CE _[A-Z]{13}_[A-Z]{5} \d{8}$/.test(clean(u.entry.str).trim())&&margin(u,72.25));
  const mark=unsupported.find(u=>clean(u.entry.str).trim()==='S'&&margin(u,252.25));
  if(unsupported.length!==0&&!(unsupported.length===2&&tracking&&mark))
    fail('Page '+(pageNumber??'?')+', decoded text item '+(unsupported.find(u=>u!==tracking&&u!==mark)?.index+1||unsupported[0].index+1)+': Unsupported text orientation. Use a complete supported text statement or reconcile manually.');
  const spans=items.map((i,index)=>{
   if(!i.str?.trim())return null;
   if(!i.transform?.every(Number.isFinite)||!Number.isFinite(i.width)||i.width<0||i.str.length>2000)fail('Unsupported source line dimensions.');
   const [a,b,c,d,x,y]=i.transform;
   // Sideways document tracking / decorative labels are not activity or source controls.
   if(index===tracking?.index||index===mark?.index)return null;
   return {x,y,w:i.width,h:d,text:clean(i.str),index};
  }).filter(Boolean).sort((a,b)=>b.y-a.y||a.x-b.x||a.index-b.index);
  const rows=[];
  for(const span of spans){
    const prior=rows.at(-1);
    if(prior&&Math.abs(prior.y-span.y)<=1.9)prior.spans.push(span);
    else rows.push({y:span.y,spans:[span]});
  }
  return rows.flatMap(r=>{
    const line=[];let prev,t='';
    for(const span of r.spans.sort((a,b)=>a.x-b.x||a.index-b.index)){
      const marker=/^\d+ of \d+$/.test(span.text.trim());
      if(marker){if(t.trim())line.push(t.trim());line.push(span.text.trim());t='';prev=null;continue}
      if(prev){
       const gap=span.x-prev.x-prev.w;
       // Several Fidelity headings carry a superscript; spacing is not a financial cell.
       if(gap>Math.max(6,Math.min(prev.h,span.h)*0.65))t+='   ';
       else if(gap>0.7&&!t.endsWith(' ')&&!span.text.startsWith(' '))t+=' ';
      }
      t+=span.text;prev=span;
    }
    if(t.trim())line.push(t.trim());
    return line;
  });
}
export async function extractPdf(raw){
 if(!globalThis.crypto?.subtle)fail('Browser-side PDF ingestion requires a secure HTTPS or localhost page.');
 if(!(raw instanceof Uint8Array)||raw.length>MAX_BATCH||String.fromCharCode(...raw.subarray(0,5))!=='%PDF-')fail('Expected a valid PDF within the size limit.');
 const sourceHash=await sha(raw);
 // PDF.js's automatic worker bootstrap reads window.location, which is unavailable
 // inside our dedicated intake worker. Give it a real inherited-origin Worker port
 // instead of allowing ambient fake-worker mode. Node uses its standard test fallback.
 let parserPort,parserWorker,task;
 try {
   if(typeof Worker==='function'){
     parserPort=new Worker(parserURL,{type:'module',name:'PDF.js document decoder'});
     parserWorker=PDFWorker.create({port:parserPort,verbosity:0});
   }
   task=getDocument({data:raw,worker:parserWorker,useWasm:false,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,stopAtErrors:true,useWorkerFetch:false,disableRange:true,disableAutoFetch:true,disableStream:true,verbosity:0});
 } catch(e){
   parserWorker?.destroy();parserPort?.terminate();throw e;
 }
 task.onPassword=()=>{void task.destroy().catch(()=>{})};
 let aggregate=0;
 try{
   const doc=await task.promise;
   if(!Number.isInteger(doc.numPages)||doc.numPages<1||doc.numPages>MAX_PAGES)fail('PDF page limit: 100 pages per document.');
   const pages=[];
   for(let index=1;index<=doc.numPages;index++){
     const page=await doc.getPage(index);
     try{
       if(page.rotate!==0)fail('Rotated statement pages are not supported.');
       const stream=page.streamTextContent({disableNormalization:true}).getReader();
       const items=[];
       try {
         while(true){
           const {value,done}=await stream.read(); if(done)break;
           if(items.length+value.items.length>MAX_RUNS)fail('Page '+index+': Text layout exceeds source item limit. Use a less densely formatted complete statement or reconcile manually.');
           for(const item of value.items){
             aggregate+=item.str?.length??0;
             if(aggregate>=MAX_TEXT)fail('Page '+index+': Extracted text exceeds limit. Use a less densely formatted complete statement or reconcile manually.');
             items.push(item);
           }
         }
      } finally {
        // No read is pending here. Cancelling an already closing PDF.js
        // stream can race its terminal message; early failures are handled
        // by destroying the owning document instead.
        stream.releaseLock();
      }
       const lines=await Promise.all(layoutText(items,{view:page.view,pageNumber:index}).map(async(text,row)=>{
         if(text.length>2000)fail('Unsupported source line dimensions.');
         return {row:row+1,text,hash:await sha(encoder.encode(text))};
       }));
       pages.push({page:index,lines});
     } finally {page.cleanup()}
   }
   if(!pages.some(p=>p.lines.length))fail('No extractable text. Scanned/OCR-only PDFs are not supported.');
   return {sourceHash,pages,pageCount:pages.length,emptyPages:pages.filter(p=>!p.lines.length).map(p=>p.page)};
 } catch(e){
   if(['PasswordException','InvalidPDFException','FormatError','UnknownErrorException'].includes(e.name))fail('PDF extraction failed: encrypted, malformed or unsupported document.');
   if(task.destroyed)fail('PDF extraction failed: encrypted or unusable document.');
   throw e;
 } finally {await task.destroy().catch(()=>{});parserWorker?.destroy();parserPort?.terminate()}
}
