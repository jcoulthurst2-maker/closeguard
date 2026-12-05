'use strict';
// Integrates the preserved Studio engine with the native browser PDF intake worker.
// No external endpoints, no persistence, no automatic posting.
const pdfFiles=$('pdfFiles'),pdfRun=$('pdfRun'),pdfConfirm=$('pdfConfirm'),pdfStatus=$('pdfStatus'),pdfDemo=$('pdfDemo');
let pdfBusy=false, pdfJob=null;
// Admission is bound to the in-memory Studio source object, not to fields in
// an imported or exported JSON packet. Reset/reload replaces that identity.
const directPdfQualification=new WeakMap();
function cancelPdf(){pdfJob?.abort();pdfJob=null}
function pdfButtons(){pdfRun.disabled=pdfBusy||!pdfFiles.files.length||!pdfConfirm.checked;pdfDemo.disabled=pdfBusy;}
function clearPdf(){cancelPdf();pdfBusy=false;pdfFiles.value='';pdfConfirm.checked=false;pdfStatus.textContent='';pdfButtons()}
const originalReset=$('reset').onclick,originalDemo=$('demo').onclick,originalUpload=$('upload').onchange;
$('reset').onclick=()=>{clearPdf();originalReset()};$('demo').onclick=()=>{clearPdf();originalDemo()};$('upload').onchange=async e=>{clearPdf();await originalUpload(e)};
pdfFiles.onchange=()=>{cancelPdf();clear();pdfBusy=false;pdfConfirm.checked=false;pdfStatus.textContent=pdfFiles.files.length?'Confirm the selected documents belong to the same authorized account.':'No PDFs selected.';pdfButtons()};pdfConfirm.onchange=pdfButtons;
const originalRender=render;render=function(){originalRender();$('csv').disabled=!result?.pass;};
const originalSelection=drawSelection;
drawSelection=function(){
    originalSelection();
    const e=original?.events.find(x=>x.id===selected);if(!e)return;
    const qualified=directPdfQualification.has(original),selection=$('selection');
    if(!qualified)selection.textContent='Reported source locators and text below are as supplied; no direct PDF check in this session.\n\n'+selection.textContent;
    const label=(source,supplied)=>qualified?source:supplied;
    const snippet=value=>typeof value==='string'?value.slice(0,4000):'';
    const hasLocator=x=>x&&typeof x==='object'&&Number.isSafeInteger(x.page)&&x.page>0&&Number.isSafeInteger(x.row)&&x.row>0;
    const values=Array.isArray(e.valueEvidence)?e.valueEvidence.slice(0,64).filter(hasLocator):[];
    const settlement=hasLocator(e.settlementEvidence)?e.settlementEvidence:null;
    const extra=[
        snippet(e.evidenceText)?label('Extracted source row: ','As-supplied source row text: ')+snippet(e.evidenceText):'',
        typeof e.rowHash==='string'?label('Row SHA-256: ','As-supplied row fingerprint: ')+e.rowHash.slice(0,128):'',
        values.length?label('Value evidence: ','As-supplied value references: ')+values.map(x=>`P${x.page} R${x.row}: ${snippet(x.text)}`).join('\n'):'',
        settlement?label('Settlement evidence: ','As-supplied settlement reference: ')+'P'+settlement.page+' R'+settlement.row:''
    ].filter(Boolean);
    if(extra.length)selection.textContent+='\n\n'+extra.join('\n');
};
const originalCsv=$('csv').onclick;$('csv').onclick=()=>{if(result?.pass)originalCsv()};
async function intake(demo=false){
    const files=[...pdfFiles.files];if(!demo&&(!files.length||!pdfConfirm.checked))return;
    cancelPdf();clear();$('pdfFlags').replaceChildren();const token=++generation,job=new AbortController();pdfJob=job;
    pdfBusy=true;pdfButtons();pdfStatus.textContent='Extracting in this browser and checking statement controls…';
    try{
        const api=await import('./pdf-native.mjs');
        if(token!==generation)return;
        const r=await api.parseFiles(files,{demo,signal:job.signal});
        if(token!==generation)return;
        if(!r.pass||!r.packet)throw Error('Statement control exceptions: '+(r.errors||[]).slice(0,10).join('; '));
        const second=validate(r.packet);
        if(!second.pass)throw Error('Studio control exceptions: '+second.errors.map(x=>x.code).slice(0,10).join(', '));
        load(r.packet);
        directPdfQualification.set(original,r.synthetic?'synthetic-pdf':'fidelity-pdf');
        document.dispatchEvent(new Event('closeguard-pdf-admitted'));
        tab(false);
        pdfStatus.textContent=`${r.synthetic?'Synthetic PDF':'PDF intake'}: ${r.packet.events.length} economic events · both engines tie to supplied controls. Review required. ${r.flags?.length||0} intake flags.${r.sourceChecks?` ${r.sourceChecks.printedPages} printed pages, ${r.sourceChecks.coverCells} cover/summary cells and ${r.sourceChecks.holdings} detailed holding checks passed.`:''}`;
        if(r.flags?.length){const ul=el('ul','');r.flags.forEach(f=>ul.append(el('li',f)));$('pdfFlags').replaceChildren(ul)}
        else $('pdfFlags').replaceChildren();
    }catch(e){
        if(token===generation){pdfStatus.textContent='Blocked: '+e.message;$('pdfFlags').replaceChildren();}
    }finally{
        if(token===generation){pdfBusy=false;pdfJob=null;pdfButtons()}
    }
}
const prevClearPdf=clearPdf;clearPdf=function(){prevClearPdf();$('pdfFlags').replaceChildren()};
const fileChange=pdfFiles.onchange;pdfFiles.onchange=()=>{$('pdfFlags').replaceChildren();fileChange()};
pdfRun.onclick=()=>intake(false);pdfDemo.onclick=()=>intake(true);pdfButtons();
