import {extractPdf, MAX_BATCH, MAX_FILES} from './pdf-evidence.mjs';
import {parseFidelity, combineFidelity, parseSynthetic} from './fidelity-native.mjs';

self.onmessage=async ({data})=>{
 if(data?.kind!=='cg-request-v1')return;
 try{
   const {documents,demo}=data;
   if(!Array.isArray(documents)||!documents.length||documents.length>MAX_FILES||documents.some(x=>!(x instanceof ArrayBuffer)||!x.byteLength)||documents.reduce((n,b)=>n+b.byteLength,0)>MAX_BATCH)throw Error('Choose 1–12 PDFs totaling no more than 5.5 MB.');
   const parsed=[];
   for(const buffer of documents){
    const evidence=await extractPdf(new Uint8Array(buffer));
    const fixture=evidence.pages.some(p=>p.lines.some(l=>l.text==='CLOSEGUARD SYNTHETIC STATEMENT V1'));
    if(fixture){
      if(documents.length!==1)throw Error('Synthetic PDF must be processed separately.');
      self.postMessage({kind:'cg-result-v1',ok:true,result:parseSynthetic(evidence)});return;
    }
    if(demo)throw Error('Bundled synthetic fixture is invalid.');
    parsed.push(parseFidelity(evidence));
   }
   self.postMessage({kind:'cg-result-v1',ok:true,result:combineFidelity(parsed)});
 }catch(e){
   self.postMessage({kind:'cg-result-v1',ok:false,error:(e?.message||'Unexpected PDF extraction error.').slice(0,240)});
 }
};
