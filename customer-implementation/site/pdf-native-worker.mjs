import {extractPdf, MAX_BATCH, MAX_FILES} from './pdf-evidence.mjs';
import {parseFidelity, combineFidelity, parseSynthetic} from './fidelity-native.mjs';


import {qualifyAccountHeadings} from './account-identity.mjs';

function cgTypedFacts(e,synthetic,cells){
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
 // Do not admit an identifier obtained by legacy semantic interpretation
 // unless the financial row grammar actually consumed its exact source cell.
 if(!synthetic){
   const reportedIds=new Set(cells.filter(c=>c.role==='reported-identifier').map(c=>c.raw));
   if([securityIdentifier,transactionReference,layoutInstrumentToken,transferAccountToken].some(x=>x!==null&&!reportedIds.has(x)))throw Error('Page '+e.page+', extracted row '+e.sourceRow+': Financial identifier was not consumed by the statement profile.');
 }
 return {layoutInstrumentToken,transferAccountToken,price,priceBasis:price===null?null:(!synthetic&&e.category==='internal_trade'?'profile-nav':'document-unit-price'),date,sourceDate,dateStatus,observedDate:dateStatus==='observed'?date:null,securityIdentifier,securityIdentifierBasis:securityIdentifier===null?null:'fidelity-layout-token',structuredSide,structuredSideBasis:structuredSide===null?null:'signed-quantity-profile',transactionReference,transactionReferenceBasis:transactionReference===null?null:'fidelity-layout-reference'};
}

async function rowFacts(ev,events,sections,synthetic,manifest,id){
 const sourceKind=synthetic?'synthetic-pdf':'fidelity-pdf';
 const byRow=new Map(manifest.pages.flatMap(p=>p.rows.filter(r=>r.role==='activity').map(r=>[p.page+':'+r.row,r.cells])));
 return events.map(e=>{const sourceSection=synthetic?'Synthetic typed EVENT row':sections[e.id];if(!sourceSection)throw Error('Missing typed activity section.');return {eventId:e.id,version:'cg-source-facts-v3',sourceKind,locator:{documentSha256:ev.sourceHash,page:e.page,row:e.sourceRow,rowSha256:e.rowHash},...id,period:e.period,category:e.category,amount:e.amount,cash:e.cash,quantity:e.quantity??null,...cgTypedFacts(e,synthetic,byRow.get(e.page+':'+e.sourceRow)??[]),sourceText:e.evidenceText,description:e.description,sourceSection,structuredActivity:true,activityBasis:synthetic?'synthetic-narrative':'fidelity-section-layout',lifecycle:'source-reported',independentCorroboration:false};});
}

// The synthetic parser has explicit record tags. Require exactly the
// parsed EVENT/CASH locators and only typed controls or fixed headings.
function syntheticCoverage(ev,result){
 const data=result.packet?.controls[0],events=new Map((result.packet?.events??[]).map(e=>[e.page+':'+e.sourceRow,e]));
 let count=0,unassigned=0;
 const issues=[];
 const pages=ev.pages.map(page=>({page:page.page,kind:'synthetic-statement',rows:page.lines.map(l=>{
  count++;
  if(count>25000)throw Error('Statement source coverage limit exceeded.');
  const key=page.page+':'+l.row, event=events.get(key);
  const typed=result.sourceRows?.[key];
  const valid=typed&&(!event||typed.role==='activity'&&event.rowHash===l.hash);
  const role=valid?typed.role:
    ['CLOSEGUARD SYNTHETIC STATEMENT V1','ACTIVITY DETAIL - SYNTHETIC ONLY','CORE CASH ACTIVITY'].includes(l.text)?'layout':'unassigned';
  if(role==='unassigned'){unassigned++;if(issues.length<50)issues.push({page:page.page,row:l.row,code:'UNASSIGNED_SOURCE_ROW',detail:'This line is outside the supported statement records.'});}
  return {row:l.row,rowSha256:l.hash,role,...(valid?{sourceText:l.text,cells:typed.cells,...(typed.checks.length?{checks:typed.checks}:{})}:{})};
 })}));
 return {version:'cg-source-coverage-v2',profile:'synthetic-text-v1',pass:unassigned===0,documentSha256:ev.sourceHash,
  period:data?.period??null,inputIndex:1,pages,issues,counts:{pages:pages.length,rows:count,unassigned}};
}

function verifyExtractedCoverage(ev,manifest){
 const valid=condition=>{if(!condition)throw Error('Source coverage does not match the extracted statement. No data was loaded.');};
 valid(manifest?.version==='cg-source-coverage-v2'&&manifest.documentSha256===ev.sourceHash&&
  manifest.pages.length===ev.pageCount&&manifest.counts.pages===ev.pageCount);
 let n=0,unassigned=0;
 for(const [i,rawPage] of ev.pages.entries()){
  const page=manifest.pages[i];
  valid(page.page===rawPage.page&&page.rows.length===rawPage.lines.length);
  for(const [j,raw] of rawPage.lines.entries()){
   const row=page.rows[j];valid(row.row===raw.row&&row.rowSha256===raw.hash);
   const required=['activity','core','support','continuation'].includes(row.role);
   const unconsumed=manifest.profile==='synthetic-text-v1'?/[^\s|]/:/\S/;
   if(row.cells||row.checks||required){
      valid(row.sourceText===raw.text&&Array.isArray(row.cells)&&row.cells.length>0);
      let end=0;
      for(const cell of row.cells){
        const span=cell.span;
        valid(span&&Number.isInteger(span.start)&&Number.isInteger(span.end)&&span.start>=end&&span.end>span.start&&span.end<=raw.text.length&&cell.raw===raw.text.slice(span.start,span.end));
        if(required)valid(!unconsumed.test(raw.text.slice(end,span.start)));
        end=span.end;
      }
      if(required)valid(!unconsumed.test(raw.text.slice(end)));
      const cellsAt=new Set(row.cells.map(c=>c.span.start+':'+c.span.end));
      for(const check of row.checks??[])valid(check.spans?.every(s=>cellsAt.has(s.start+':'+s.end)));
   }
   n++;if(row.role==='unassigned')unassigned++;
  }
 }
 valid(manifest.counts.rows===n&&manifest.counts.unassigned===unassigned&&(!manifest.pass||unassigned===0));
}

const dispositionVersion='cg-financial-disposition-v1';
const holdFinancial=(issues)=>({version:dispositionVersion,status:'hold',issues:issues.slice(0,10).map(x=>String(x).slice(0,1000))});
function bindFinancialResult(result,synthetic=false){
 // The parser defines the financial disposition. Preserve source-coverage
 // details for correction, but never publish an admitted packet for a hold.
 if(synthetic){
   result.financialDisposition=result.pass===true&&result.packet&&result.sourceCoverage?.pass===true
     ?{version:dispositionVersion,status:'pass',issues:[]}
     :holdFinancial(result.errors?.length?result.errors:['The synthetic source controls did not pass.']);
 }
 const d=result.financialDisposition;
 if(d?.version!==dispositionVersion||!['pass','hold'].includes(d.status)||!Array.isArray(d.issues)||
    (d.status==='pass'&&(d.issues.length||!result.packet||result.sourceCoverage?.pass!==true||result.pass!==true))){
   throw Error('The source control disposition is incomplete. No statement was loaded.');
 }
 if(d.status==='hold'){
   if(!d.issues.length||d.issues.some(s=>typeof s!=='string'||!s.trim()))throw Error('The source control disposition had no actionable explanation. No statement was loaded.');
   result.financialDisposition=holdFinancial(d.issues);
   result.pass=false;delete result.packet;delete result.trustedPdfRows;
 }
 return result;
}

self.onmessage=async ({data})=>{
 if(data?.kind!=='cg-request-v1')return;
 try{
   const {documents,demo}=data;
   if(!Array.isArray(documents)||!documents.length||documents.length>MAX_FILES||documents.some(x=>!(x instanceof ArrayBuffer)||!x.byteLength)||documents.reduce((n,b)=>n+b.byteLength,0)>MAX_BATCH)throw Error('Choose 1–12 PDFs totaling no more than 5.5 MB.');
   const parsed=[],facts=[],batchHeadings=[];
   for(const [inputOffset,buffer] of documents.entries()){
    const evidence=await extractPdf(new Uint8Array(buffer));
    const fixture=evidence.pages.some(p=>p.lines.some(l=>l.text==='CLOSEGUARD SYNTHETIC STATEMENT V1'));
    if(fixture){
      if(documents.length!==1)throw Error('Synthetic PDF must be processed separately.');
      const result=parseSynthetic(evidence);
      if(result.pass&&result.packet){
        const doc=syntheticCoverage(evidence,result);
        verifyExtractedCoverage(evidence,doc);
        result.financialPass=true;
        result.sourceCoverage={version:'cg-source-coverage-v2',pass:doc.pass,documents:[doc]};
        if(doc.pass)result.trustedPdfRows=await rowFacts(evidence,result.packet.events,null,true,doc,{accountIdentity:'synthetic:closeguard-statement-v1',accountIdentityStatus:'synthetic-fixture'});
        else {result.pass=false;delete result.packet;}
      }
      delete result.sourceRows;
      self.postMessage({kind:'cg-result-v1',ok:true,result:bindFinancialResult(result,true)});return;
    }
    if(demo)throw Error('Bundled synthetic fixture is invalid.');
    let doc;try{doc=parseFidelity(evidence);}catch(e){throw Error('Document '+(inputOffset+1)+', '+(e?.message??'Unsupported statement.'));}
    let identity;try{identity=await qualifyAccountHeadings(evidence,doc.sourceCoverage,batchHeadings,inputOffset+1);}catch(e){throw Error('Document '+(inputOffset+1)+', '+e.message);}
    verifyExtractedCoverage(evidence,doc.sourceCoverage);
    doc.sourceCoverage.inputIndex=inputOffset+1;
    parsed.push(doc);
    if(doc.pass)facts.push(...await rowFacts(evidence,doc.events,doc.sourceSections,false,doc.sourceCoverage,identity));
   }
   const result=combineFidelity(parsed);
   bindFinancialResult(result);
   if(result.financialDisposition.status==='pass'){
     // Known printed claims were already compared directly, never by digest
     // equality. Give compatible printed claims one opaque session grouping.
     const identified=facts.filter(f=>f.accountIdentityStatus==='masked-source-token');
     if(identified.length){const unified=identified[0].accountIdentity;for(const fact of identified)fact.accountIdentity=unified;}
     result.trustedPdfRows=facts;
   }
   self.postMessage({kind:'cg-result-v1',ok:true,result});
 }catch(e){
   const reason=(e?.message||'Unexpected PDF extraction error.').slice(0,1000);
   self.postMessage({kind:'cg-result-v1',ok:false,error:reason,financialDisposition:holdFinancial([reason])});
 }
};
