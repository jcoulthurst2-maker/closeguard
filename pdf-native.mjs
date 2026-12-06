const MAX_BATCH=5500000,MAX_FILES=12,WORK_TIMEOUT=22000;
const financialVersion='cg-financial-disposition-v1';
export function qualifyDisposition(d,status){
 if(d?.version!==financialVersion||d.status!==status||!['pass','hold'].includes(status)||
    !Array.isArray(d.issues)||d.issues.length>10||(status==='pass'?d.issues.length!==0:d.issues.length===0)||
    !d.issues.every(x=>typeof x==='string'&&x.trim()&&x.length<=1000))
   throw Error('No valid source financial disposition was received. Reload the supported original PDF.');
 return Object.freeze({version:financialVersion,status,issues:Object.freeze([...d.issues])});
}
const abortError=()=>new DOMException('PDF processing canceled.','AbortError');
/**
 * Browser-native parse of untrusted local bytes. The only fetch is the bundled,
 * same-origin synthetic fixture when explicitly clicked. Nothing is POSTed.
 */
export async function parseFiles(files,{demo=false,signal}={}){
  if(signal?.aborted)throw abortError();
  if(!globalThis.isSecureContext||!globalThis.crypto?.subtle)throw Error('Browser-side PDF ingestion requires HTTPS or localhost.');
  if(typeof Worker!=='function')throw Error('This browser does not support worker-based PDF extraction.');
  let documents;
  if(demo){
    const response=await fetch(new URL('./fixtures/synthetic.pdf',import.meta.url),{signal,credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error('The bundled synthetic PDF could not be loaded.');
    documents=[await response.arrayBuffer()];
  }else{
    if(!files?.length||files.length>MAX_FILES||files.some(f=>!f.size)||files.reduce((n,f)=>n+f.size,0)>MAX_BATCH)throw Error('Choose 1–12 PDFs totaling no more than 5.5 MB.');
    documents=await Promise.all(files.map(f=>f.arrayBuffer()));
  }
  if(signal?.aborted)throw abortError();
  if(documents.reduce((n,b)=>n+b.byteLength,0)>MAX_BATCH)throw Error('PDF batch exceeds 5.5 MB.');
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./pdf-native-worker.mjs',import.meta.url),{type:'module',name:'CloseGuard local PDF extraction'});
    let finished=false;
    const finish=(err,data)=>{
      if(finished)return;finished=true;clearTimeout(timer);
      signal?.removeEventListener('abort',abort);worker.terminate();
      if(err)reject(err);else resolve(data);
    };
    const abort=()=>finish(abortError());
    const timer=setTimeout(()=>finish(Error('PDF processing reached its time limit. Try a smaller batch.')),WORK_TIMEOUT);
    signal?.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>{
      if(data?.kind!=='cg-result-v1')return;
      try{
        if(data.ok){
          const r=data.result,d=qualifyDisposition(r?.financialDisposition,r?.financialDisposition?.status);
          finish(null,{...r,financialDisposition:d});
        }else{
          const d=qualifyDisposition(data.financialDisposition,'hold');
          finish(Object.assign(Error(d.issues.join('; ')),{financialDisposition:d}));
        }
      }catch(error){finish(error);}
    };
    worker.onerror=()=>finish(Error('PDF worker could not run. Use a current browser and the verified hosted package.'));
    worker.onmessageerror=()=>finish(Error('PDF worker returned an unreadable result.'));
    if(signal?.aborted){abort();return}
    try{worker.postMessage({kind:'cg-request-v1',documents,demo},documents)}catch(e){finish(e)}
  });
}
