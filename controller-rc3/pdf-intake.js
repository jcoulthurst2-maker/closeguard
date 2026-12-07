'use strict';
// Integrates the preserved Studio engine with the native browser PDF intake worker.
// No external endpoints, no persistence, no automatic posting.
const pdfFiles=$('pdfFiles'),pdfRun=$('pdfRun'),pdfConfirm=$('pdfConfirm'),pdfStatus=$('pdfStatus'),pdfDemo=$('pdfDemo');
let pdfBusy=false, pdfJob=null;
// Admission is bound to the in-memory Studio source object, not to fields in
// an imported or exported JSON packet. Reset/reload replaces that identity.
const directPdfQualification=new WeakMap();

const trustedPdfSidecars=new WeakMap();
function getTrustedPdfContext(packet,eventId){return trustedPdfSidecars.get(packet)?.rows.get(eventId)??null;}
function getTrustedPdfIdentity(packet){return trustedPdfSidecars.get(packet)?.identity??null;}
function getTrustedSourceCoverage(packet){return trustedPdfSidecars.get(packet)?.coverage??null;}
function getTrustedFinancialDisposition(packet){return trustedPdfSidecars.get(packet)?.financialDisposition??null;}
let pdfAttemptState=Object.freeze({status:'none',financialDisposition:null,kind:null});
function getPdfAttemptState(){return pdfAttemptState;}
function setPdfAttemptState(status,financialDisposition=null,kind='pdf'){
 pdfAttemptState=Object.freeze({status,financialDisposition,kind:status==='none'?null:kind});
 pdfStatus.dataset.intakeState=status;
}
function localFinancialHold(...issues){
 return Object.freeze({version:'cg-financial-disposition-v1',status:'hold',issues:Object.freeze(issues.slice(0,10).map(x=>String(x).slice(0,1000)))});
}

function qualifySourceCoverage(r){
 const cv=r.sourceCoverage, data=r.packet.controls;
 const valid=cond=>{if(!cond)throw Error('The source coverage record is missing or does not match the parsed statement. Reload the supported original PDF.');};
 const sha=/^[a-f0-9]{64}$/, seen=new Set(), positions=new Set(), docs=[];
 const expectedProfile=r.synthetic?'synthetic-text-v1':'fidelity-text-v1';
 valid(cv?.version==='cg-source-coverage-v2'&&cv.pass===true&&Array.isArray(cv.documents)&&cv.documents.length===data.length&&data.length<=12);
 for(const doc of cv.documents){
   const ctrl=data.find(c=>c.sourceHash===doc?.documentSha256), inputIndex=doc?.inputIndex;
   valid(ctrl&&sha.test(doc.documentSha256)&&doc.version===cv.version&&doc.profile===expectedProfile&&doc.period===ctrl.period&&doc.pass===true&&!seen.has(doc.documentSha256)&&Number.isInteger(inputIndex)&&inputIndex>=1&&inputIndex<=data.length&&!positions.has(inputIndex));
   valid(Array.isArray(doc.pages)&&doc.pages.length===ctrl.pages&&doc.pages.length>=1&&doc.pages.length<=100&&doc.counts?.pages===doc.pages.length&&doc.counts.unassigned===0&&Array.isArray(doc.issues)&&doc.issues.length===0);
   seen.add(doc.documentSha256);positions.add(inputIndex);
   const claims=new Map(r.packet.events.filter(e=>e.period===doc.period).map(e=>[e.page+':'+e.sourceRow,e]));
   const core=new Set(ctrl.core.map(x=>x.page+':'+x.sourceRow));
   const pageSummaries=[];let rows=0;
   for(const [p,page] of doc.pages.entries()){
     valid(page?.page===p+1&&Array.isArray(page.rows)&&page.rows.length>0&&page.rows.length<=10000&&typeof page.kind==='string'&&page.kind.length<=60);
     const counts={activity:0,core:0,support:0,layout:0,continuation:0}, recorded=[];
     for(const [i,row] of page.rows.entries()){
       valid(row?.row===i+1&&typeof row.rowSha256==='string'&&sha.test(row.rowSha256)&&Object.hasOwn(counts,row.role)&&++rows<=25000);
       const key=page.page+':'+row.row;
       if(row.role==='activity'){
         const event=claims.get(key);
         valid(event?.rowHash===row.rowSha256&&event.evidenceText===row.sourceText);
         claims.delete(key);
       }
       if(row.role==='core'){valid(core.has(key));core.delete(key);}
       const qualified={row:row.row,role:row.role,rowSha256:row.rowSha256};
       const shortLabel=x=>typeof x==='string'&&x.trim().length>0&&x.length<=220;
       const toSpan=x=>{
         valid(x&&Number.isSafeInteger(x.start)&&Number.isSafeInteger(x.end)&&x.start>=0&&x.end>x.start&&x.end<=row.sourceText.length);
         return Object.freeze({start:x.start,end:x.end});
       };
       if(row.cells!==undefined||row.checks!==undefined||row.role==='activity'||row.role==='core'){
         valid(typeof row.sourceText==='string'&&row.sourceText.length>0&&row.sourceText.length<=2000&&Array.isArray(row.cells)&&row.cells.length>0&&row.cells.length<=200);
         qualified.sourceText=row.sourceText;
         let priorEnd=0;
         qualified.cells=Object.freeze(row.cells.map(cell=>{
           const span=toSpan(cell?.span);
           valid(span.start>=priorEnd&&typeof cell.raw==='string'&&row.sourceText.slice(span.start,span.end)===cell.raw&&
             shortLabel(cell.role)&&shortLabel(cell.disposition)&&(cell.unit==null||shortLabel(cell.unit))&&(cell.scope==null||shortLabel(cell.scope)));
           priorEnd=span.end;
           return Object.freeze({span,raw:cell.raw,role:cell.role,disposition:cell.disposition,unit:cell.unit??null,scope:cell.scope??null});
         }));
       }
       if(row.checks!==undefined){
         const decimal=/^([-+]?)(\d{1,30})(?:\.(\d{1,12}))?$/;
         const exact=x=>{ const m=decimal.exec(x);return m?(m[1]==='-'?-1n:1n)*BigInt(m[2]+(m[3]??'').padEnd(12,'0')):null; };
         valid(Array.isArray(row.checks)&&row.checks.length>0&&row.checks.length<=40);
         qualified.checks=Object.freeze(row.checks.map(check=>{
           const observed=check?.observedExact,expected=check?.expectedExact,units=check?.units,spans=check?.spans;
           const disposition=check?.disposition??'matched';
           valid(shortLabel(check?.scope)&&Array.isArray(observed)&&observed.length>=1&&observed.length<=20&&[expected,units,spans].every(x=>Array.isArray(x)&&x.length===observed.length)&&
             ['reported-only','matched','internally-reconciled-estimate'].includes(disposition)&&
             observed.every((x,i)=>typeof x==='string'&&exact(x)!==null&&shortLabel(units[i])&&
                (disposition==='reported-only'?expected[i]===null:typeof expected[i]==='string'&&exact(x)===exact(expected[i])))&&
             (check.subjects==null||Array.isArray(check.subjects)&&check.subjects.length===observed.length&&check.subjects.every(shortLabel))&&
             (check.mode==null||shortLabel(check.mode)));
           return Object.freeze({scope:check.scope,observedExact:Object.freeze([...observed]),expectedExact:Object.freeze([...expected]),
             units:Object.freeze([...units]),spans:Object.freeze(spans.map(toSpan)),
             subjects:check.subjects==null?null:Object.freeze([...check.subjects]),mode:check.mode??null,disposition});
         }));
       }
       counts[row.role]++;recorded.push(Object.freeze(qualified));
     }
     pageSummaries.push(Object.freeze({page:page.page,kind:page.kind,rows:Object.freeze(recorded),counts:Object.freeze(counts)}));
   }
   valid(rows===doc.counts.rows&&claims.size===0&&core.size===0);
   docs.push(Object.freeze({period:doc.period,documentSha256:doc.documentSha256,inputIndex,pages:Object.freeze(pageSummaries),counts:Object.freeze({pages:pageSummaries.length,rows,unassigned:0})}));
 }
 return Object.freeze({version:cv.version,pass:true,documents:Object.freeze(docs)});
}

function cgTypedFacts(e,synthetic){
 const quantity=e.quantity??null,price=e.price??null,date=e.date,sourceDate=e.sourceDate,dateStatus=e.dateStatus;
 const negative=quantity!==null&&quantity.startsWith('-');
 const structuredSide=quantity===null?null:e.category==='noncash_transfer'?(negative?'transfer-out':'transfer-in'):e.category==='equity_sale'||e.category==='internal_trade'?(negative?'sell':'buy'):null;
 const tokenBody=!synthetic&&['equity_sale','noncash_transfer'].includes(e.category)?e.evidenceText.replace(/^(\d\d\/\d\d|\d\d\/)\s+/,''):'';
 const tokens=(tokenBody.match(/(?<![\w.])[0-9A-Z]{9}(?![\w.])/g)??[]).filter(s=>/\d/.test(s));
 const securityIdentifier=tokens.length===1?tokens[0]:null;
 const rawRefs=!synthetic&&['withdrawal','fee'].includes(e.category)?(e.evidenceText.match(/\b(?:WD|WR)\d+\b/g)??[]):[];
 const transactionReference=rawRefs.length===1&&(e.category==='fee'||rawRefs[0]===e.reference)?rawRefs[0]:null;
 const layoutInstrumentToken=synthetic?null:(/^(?:[0-9]{2}\/[0-9]{2}|[0-9]{2}\/)\s+(?:FIDELITY GOVERNMENT CASH|CASH)\s+([0-9]{6,12})(?=\s)/i.exec(e.evidenceText)?.[1]??null);
 const transferAccountToken=synthetic||e.category!=='exchange'?null:(/^[0-9]{2}\/[0-9]{2}\s+([0-9]{2,4}-[0-9]{2,12}-[0-9]{1,4})(?=\s+Transferred From)/i.exec(e.evidenceText)?.[1]??null);
 return {layoutInstrumentToken,transferAccountToken,price,priceBasis:price===null?null:(!synthetic&&e.category==='internal_trade'?'profile-nav':'document-unit-price'),date,sourceDate,dateStatus,observedDate:dateStatus==='observed'?date:null,securityIdentifier,securityIdentifierBasis:securityIdentifier===null?null:'fidelity-layout-token',structuredSide,structuredSideBasis:structuredSide===null?null:'signed-quantity-profile',transactionReference,transactionReferenceBasis:transactionReference===null?null:'fidelity-layout-reference'};
}

function getTrustedFinancialObservations(packet){return trustedPdfSidecars.get(packet)?.financialObservations??null;}
function qualifyFinancialObservations(r,coverage){
 if(r.synthetic)return null;
 const valid=cond=>{if(!cond)throw Error('The financial observations do not match the original PDF source columns. Reload the supported original PDF.');};
 const version='cg-financial-observations-v1',reported=['reported-zero','reported-value'],
   allowed=['absent','unreported',...reported], decimal=/^[-+]?\d{1,30}\.\d{2}$/;
 const exact=x=>typeof x==='string'&&decimal.test(x)?BigInt(x.replace('.','')):null;
 const columnNames=['period','year-to-date'];
 const out=r.packet.controls.map(c=>{
   const obs=c.financialObservations,doc=coverage.documents.find(d=>d.documentSha256===c.sourceHash);
   valid(doc&&obs?.version===version);
   const groups=Object.fromEntries(['primary','supplemental'].map(group=>{
     const fields=obs[group];
     valid(fields&&typeof fields==='object'&&!Array.isArray(fields)&&Object.keys(fields).length<=150);
     const entries=Object.entries(fields).map(([label,columns])=>{
       valid(label.length>0&&label.length<150&&columns&&Object.keys(columns).length===columnNames.length);
       return [label,Object.freeze(Object.fromEntries(columnNames.map(column=>{
         const x=columns[column];
         valid(x&&allowed.includes(x.state)&&Array.isArray(x.locations)&&x.locations.length<=200);
         const src=exact(x.sourceValue);
         valid(x.state==='reported-zero'?src===0n:x.state==='reported-value'?src!==null&&src!==0n:x.sourceValue===null);
         const e=x.established, n=exact(e?.value);
         valid(e===null||(e?.state==='independently-established-zero'?n===0n:e?.state==='independently-established-value'&&n!==null&&n!==0n));
         const locations=Object.freeze(x.locations.map(loc=>{
           const row=doc.pages[loc?.page-1]?.rows[loc?.row-1], span=loc?.span,
             cell=span&&row?.cells?.find(t=>t.span.start===span.start&&t.span.end===span.end);
           valid(row&&cell&&typeof loc.scope==='string'&&loc.scope.length<=220);
           const fromSpan=exact(cell.raw.replace(/[,$]/g,''));
           valid(loc.state==='unreported'?/^--?$/.test(cell.raw):
             reported.includes(loc.state)&&fromSpan!==null&&fromSpan===src&&(loc.state==='reported-zero'?fromSpan===0n:fromSpan!==0n));
           return Object.freeze({page:loc.page,row:loc.row,span:Object.freeze({start:span.start,end:span.end}),state:loc.state,
             scope:loc.scope,raw:cell.raw,rowSha256:row.rowSha256});
         }));
         valid(x.state==='absent'?locations.length===0:x.state==='unreported'?locations.length>0&&locations.every(l=>l.state==='unreported'):
           locations.some(l=>l.state===x.state));
         return [column,Object.freeze({state:x.state,sourceValue:x.sourceValue,
           established:e?Object.freeze({state:e.state,value:e.value}):null,locations})];
       })))];
     });
     return [group,Object.freeze(Object.fromEntries(entries))];
   }));
   return Object.freeze({period:c.period,documentSha256:doc.documentSha256,inputIndex:doc.inputIndex,...groups});
 });
 return Object.freeze({version,documents:Object.freeze(out)});
}

function makeTrustedPdfAdmission(r){
 const financialDisposition=r.financialDisposition;
 if(financialDisposition?.version!=='cg-financial-disposition-v1'||financialDisposition.status!=='pass'||
    financialDisposition.issues.length||!Object.isFrozen(financialDisposition))throw Error('The original PDF did not receive a valid source financial disposition.');
 const coverage=qualifySourceCoverage(r), financialObservations=qualifyFinancialObservations(r,coverage);
 const events=r.packet.events,rows=r.trustedPdfRows,kind=r.synthetic?'synthetic-pdf':'fidelity-pdf',basis=r.synthetic?'synthetic-narrative':'fidelity-section-layout';
 const byId=new Map(events.map(e=>[e.id,e])),byPeriod=new Map(r.packet.controls.map(c=>[c.period,c])),trusted=new Map(),documents=new Map();
 const sha=/^[a-f0-9]{64}$/;
 if(!Array.isArray(rows)||rows.length!==events.length||byId.size!==events.length)throw Error('Incomplete direct PDF provenance.');
 for(const row of rows){
  const e=byId.get(row?.eventId),c=e&&byPeriod.get(e.period),l=row?.locator;
  const id=row?.accountIdentity,status=row?.accountIdentityStatus;
  const typed=e&&cgTypedFacts(e,r.synthetic);
  const identityOk=kind==='synthetic-pdf'?status==='synthetic-fixture'&&id==='synthetic:closeguard-statement-v1':status==='document-only'?id==='fidelity-document:'+l?.documentSha256:status==='masked-source-token'&&typeof id==='string'&&/^fidelity-masked:[a-f0-9]{64}$/.test(id);
  if(!e||!c||!l||trusted.has(e.id)||row.version!=='cg-source-facts-v3'||row.sourceKind!==kind||!identityOk||!sha.test(l.documentSha256)||l.documentSha256!==c.sourceHash||!sha.test(l.rowSha256)||l.rowSha256!==e.rowHash||l.page!==e.page||l.row!==e.sourceRow||row.period!==e.period||row.category!==e.category||row.amount!==e.amount||row.cash!==e.cash||row.quantity!==(e.quantity??null)||row.description!==e.description||row.sourceText!==e.evidenceText||typeof row.sourceText!=='string'||row.sourceText.length>2000||typeof row.sourceSection!=='string'||!row.sourceSection||row.sourceSection.length>100||row.structuredActivity!==true||row.activityBasis!==basis||row.lifecycle!=='source-reported'||row.independentCorroboration!==false||Object.keys(typed).some(k=>row[k]!==typed[k]))throw Error('Direct PDF row provenance did not match the admitted packet.');
  trusted.set(e.id,Object.freeze({eventId:e.id,version:row.version,sourceKind:kind,locator:Object.freeze({documentSha256:l.documentSha256,page:l.page,row:l.row,rowSha256:l.rowSha256}),accountIdentity:id,accountIdentityStatus:status,period:e.period,category:e.category,amount:e.amount,cash:e.cash,quantity:e.quantity??null,...typed,description:e.description,sourceText:row.sourceText,sourceSection:row.sourceSection,structuredActivity:true,activityBasis:basis,lifecycle:'source-reported',independentCorroboration:false}));
  const prev=documents.get(c.sourceHash);
  if(prev&&(prev.accountIdentity!==id||prev.accountIdentityStatus!==status||prev.period!==c.period))throw Error('Inconsistent direct PDF document identity.');
  documents.set(c.sourceHash,Object.freeze({documentSha256:c.sourceHash,accountIdentity:id,accountIdentityStatus:status,period:c.period}));
 }
 return {rows:trusted,coverage,financialDisposition,financialObservations,identity:Object.freeze({sourceKind:kind,documents:Object.freeze([...documents.values()])})};
}

function clearSourceLocations(){delete pdfStatus.dataset.coverageLocations;}
function cancelPdf(){pdfJob?.abort();pdfJob=null;clearSourceLocations();}
function coverageBlocked(cv){
  const list=[];
  if(Array.isArray(cv?.documents))for(const doc of cv.documents){
    if(!Array.isArray(doc?.issues))continue;
    for(const issue of doc.issues){
      if(list.length>=10)break;
      if(Number.isSafeInteger(doc.inputIndex)&&doc.inputIndex>=1&&doc.inputIndex<=12&&Number.isSafeInteger(issue?.page)&&issue.page>=1&&issue.page<=100&&Number.isSafeInteger(issue?.row)&&issue.row>=1&&issue.row<=10000){
         list.push({documentIndex:doc.inputIndex,page:issue.page,row:issue.row});
      }
    }
  }
  pdfStatus.dataset.coverageLocations=JSON.stringify(list);
  pdfStatus.textContent='Blocked: Source coverage could not account for all statement lines. This upload was not loaded. Request a supported statement or reconcile the indicated lines manually.';
  const ul=el('ul','');
  for(const x of list)ul.append(el('li',`File ${x.documentIndex}, page ${x.page}, extracted row ${x.row}: check the statement line and request a supported source or reconcile it manually.`));
  $('pdfFlags').replaceChildren(ul);
}
function pdfButtons(){pdfRun.disabled=pdfBusy||!pdfFiles.files.length||!pdfConfirm.checked;pdfDemo.disabled=pdfBusy;}
function clearPdf(){cancelPdf();pdfBusy=false;pdfFiles.value='';pdfConfirm.checked=false;pdfStatus.textContent='';setPdfAttemptState('none');pdfButtons()}
const originalReset=$('reset').onclick,originalDemo=$('demo').onclick;
$('reset').onclick=()=>{clearPdf();originalReset()};
$('demo').onclick=()=>{clearPdf();originalDemo()};
$('upload').onchange=async e=>{
    const f=e.target.files?.[0];
    if(!f)return;
    e.target.value='';
    cancelPdf();pdfBusy=false;pdfButtons();$('pdfFlags').replaceChildren();
    const token=++generation;
    setPdfAttemptState('checking',null,'mapped-json');
    pdfStatus.textContent='Checking mapped statement data…';
    const prior={original,history,selected,filter:$('filter').value,search:$('search').value};
    try{
        if(f.size>5_000_000)throw Error('Input exceeds the 5 MB replay limit.');
        const input=JSON.parse(await f.text());
        if(token!==generation)return;
        // The embedded loader validates the original and review history before
        // committing them. Do not call legacy safeLoad: it clears on rejection.
        load(input);
        clearPdf();tab(false);
    }catch(error){
        if(token!==generation)return;
        // A rendering failure after a valid parse must also leave the former
        // source usable. Its exact in-memory identity retains its qualification.
        if(original!==prior.original){
            original=prior.original;history=prior.history;selected=prior.selected;
            $('filter').value=prior.filter;$('search').value=prior.search;
            if(original)render();else clear();
        }
        const reason=String(error?.message||'The mapped data could not be read.').slice(0,800);
        const hold=localFinancialHold('Mapped JSON replacement rejected: '+reason);
        setPdfAttemptState('hold',hold,'mapped-json');
        pdfStatus.textContent='Blocked: '+hold.issues[0];
        $('message').textContent='Import rejected: '+reason+(prior.original?' Previous statement and review were retained.':'');
    }
};
pdfFiles.onchange=()=>{cancelPdf();++generation;pdfBusy=false;pdfConfirm.checked=false;setPdfAttemptState(pdfFiles.files.length?'selected':'none');pdfStatus.textContent=pdfFiles.files.length?'Confirm the selected documents belong to the same authorized account.':'No PDFs selected.';pdfButtons()};pdfConfirm.onchange=pdfButtons;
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
    cancelPdf();$('pdfFlags').replaceChildren();const token=++generation,job=new AbortController();pdfJob=job;
    pdfBusy=true;pdfButtons();setPdfAttemptState('checking');pdfStatus.textContent='Extracting in this browser and checking statement controls…';
    try{
        const api=await import('./pdf-native.mjs');
        if(token!==generation)return;
        const r=await api.parseFiles(files,{demo,signal:job.signal});
        if(token!==generation)return;
        if(r.financialDisposition.status==='hold'){
          setPdfAttemptState('hold',r.financialDisposition);
          if(r.sourceCoverage?.pass===false){coverageBlocked(r.sourceCoverage);return;}
          pdfStatus.textContent='Blocked: Statement control exceptions: '+r.financialDisposition.issues.join('; ');
          return;
        }
        if(!r.packet)throw Error('The PDF admission packet is unavailable. Reload the supported original PDF.');
        const second=validate(r.packet);
        if(!second.pass)throw Error('Studio control exceptions: '+second.errors.map(x=>x.code).slice(0,10).join(', '));
        const provenance=makeTrustedPdfAdmission(r);
        load(r.packet);
        trustedPdfSidecars.set(original,provenance);
        directPdfQualification.set(original,r.synthetic?'synthetic-pdf':'fidelity-pdf');
        setPdfAttemptState('admitted',provenance.financialDisposition);
        document.dispatchEvent(new Event('closeguard-pdf-admitted'));
        tab(false);
        pdfStatus.textContent=`${r.synthetic?'Synthetic PDF':'PDF intake'}: ${r.packet.events.length} economic events · both engines tie to supplied controls for this loaded source only. Review required. ${r.flags?.length||0} intake flags.${r.sourceChecks?` ${r.sourceChecks.printedPages} printed pages, ${r.sourceChecks.coverCells} cover/summary cells and ${r.sourceChecks.holdings} detailed holding checks passed.`:''}`;
        if(r.flags?.length){const ul=el('ul','');r.flags.forEach(f=>ul.append(el('li',f)));$('pdfFlags').replaceChildren(ul)}
        else $('pdfFlags').replaceChildren();
    }catch(e){
        if(token===generation){
          const hold=e.financialDisposition??localFinancialHold(e.message||'No statement was loaded.');
          setPdfAttemptState('hold',hold);
          pdfStatus.textContent='Blocked: '+hold.issues.join('; ');
          $('pdfFlags').replaceChildren();
        }
    }finally{
        if(token===generation){pdfBusy=false;pdfJob=null;pdfButtons()}
    }
}
const prevClearPdf=clearPdf;clearPdf=function(){prevClearPdf();$('pdfFlags').replaceChildren()};
const fileChange=pdfFiles.onchange;pdfFiles.onchange=()=>{$('pdfFlags').replaceChildren();fileChange()};
pdfRun.onclick=()=>intake(false);pdfDemo.onclick=()=>intake(true);pdfButtons();
