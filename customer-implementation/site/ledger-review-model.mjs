/** Reconciliation of separately supplied, synthetic core-cash evidence.
 * Not the authoritative statement calculation or a write/approval surface. */
export const LEDGER_REVIEW_SCHEMA='closeguard-ledger-review/1';
export const LEDGER_BOOK='DEMO-CORE-CASH';
export const LEDGER_NOTICE='Fictional comparison of supplied records only. Ledger origin is not independently authenticated. This does not clear statement holds, approve the ledger or close, recommend accounting treatment, or authorize posting.';
export const MAX_LEDGER_BYTES=384000;
const datePattern=/^2041-0[1-5]-(?:0[1-9]|[12][0-9]|3[01])(?![\s\S])/;
const periodPattern=/^2041-0[1-5](?![\s\S])/;
const shaPattern=/^[0-9a-f]{64}(?![\s\S])/;
const tokenPattern=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}(?![\s\S])/;
const moneyPattern=/^-?(?:0|[1-9][0-9]{0,17})\.[0-9]{2}(?![\s\S])/;
const MAX_ROWS=1000;

function stop(why){throw new Error(why);}
function shape(object,keys,label){
 if(!object||typeof object!=='object'||Array.isArray(object)||Object.getPrototypeOf(object)!==Object.prototype||
    Object.keys(object).length!==keys.length||!keys.every(k=>Object.hasOwn(object,k)))stop(label+' has missing or unsupported fields.');
}
function token(v,what){if(typeof v!=='string'||!tokenPattern.test(v))stop(what+' must be a 1–80 character reference (letters, digits, dot, dash or underscore).');return v;}
function cents(v,what){if(typeof v!=='string'||!moneyPattern.test(v)||v==='-0.00')stop(what+' must be an exact signed decimal string with two places.');return BigInt(v.replace('.',''));}
function decimal(n){const a=n<0n?-n:n;return (n<0n?'-':'')+String(a/100n)+'.'+String(a%100n).padStart(2,'0');}
function month(v){if(typeof v!=='string'||!periodPattern.test(v))stop('Each period must be a supported practice month (January–May 2041).');return v;}
function day(v,period,what){
 if(typeof v!=='string'||!datePattern.test(v)||!v.startsWith(period+'-'))stop(what+' must be an observed date in '+period+'.');
 const d=new Date(v+'T00:00:00.000Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)stop(what+' must be a valid calendar day in '+period+'.');
 return v;
}
function locator(n){return Number.isSafeInteger(n)&&n>0;}

/** Standard JSON semantics plus no repeated names, including escaped aliases.
 * Input is size capped; valid JSON tokenization and structure are checked first. */
export function parseLedgerReview(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_LEDGER_BYTES)stop('Select a UTF-8 ledger JSON below the practice size limit.');
 let text,input;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);input=JSON.parse(text);}
 catch{stop('This is not valid UTF-8 ledger JSON. Use the fictional export format and select a new file.');}
 const stack=[];
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='{'||c==='['){stack.push(c==='{'?new Set():null);if(stack.length>8)stop('Ledger JSON nesting exceeds the supported format.');}
  else if(c==='}'||c===']')stack.pop();
  else if(c==='"'){
   const start=i;
   for(i++;i<text.length;i++){if(text[i]==='\\')i++;else if(text[i]==='"')break;}
   let after=i+1;
   while(after<text.length&&/\s/.test(text[after]))after++;
   const names=stack.at(-1);
   if(names&&text[after]===':'){
    const name=JSON.parse(text.slice(start,i+1));
    if(names.has(name))stop('Ledger JSON contains a repeated field name. Export a fresh file without duplicate keys.');
    names.add(name);
   }
  }
 }
 return input;
}
function rows(value,period,side){
 if(!Array.isArray(value)||value.length>MAX_ROWS)stop('Invalid or oversized '+side+' rows for '+period+'.');
 const ids=new Set(),locators=new Set();
 return value.map((r,index)=>{
  const statement=side==='Statement',label=side+' '+period+' row '+(index+1);
  shape(r,statement?['id','date','dateStatus','amount','page','row']:['id','date','amount'],label);
  const id=token(r.id,label+' ID');
  if(ids.has(id))stop(label+' duplicates an existing ID in this period.');
  ids.add(id);
  const amount=cents(r.amount,label+' amount');
  if(amount===0n)stop(label+' is zero. Supply only rows that move core cash.');
  let evidence={id,date:r.date,amount:decimal(amount)};
  if(statement){
   if(!locator(r.page)||!locator(r.row))stop(label+' lacks an attributable PDF location.');
   const key=r.page+':'+r.row;
   if(locators.has(key))stop(label+' duplicates a PDF row location.');
   locators.add(key);
   if(typeof r.dateStatus!=='string'||r.dateStatus.length>50)stop(label+' has no reliable date status.');
   if(r.date!==null)day(r.date,period,label+' date');
   if(r.dateStatus==='observed'&&r.date===null)stop(label+' reports an observed date without a valid date value.');
   evidence={...evidence,dateStatus:r.dateStatus,page:r.page,row:r.row};
  }else day(r.date,period,label+' date');
  return {evidence,cents:amount,eligible:!statement||r.dateStatus==='observed'};
 });
}
function totals(record,validated,label){
 const opening=cents(record.opening,label+' opening'),closing=cents(record.closing,label+' closing');
 const activity=validated.reduce((sum,x)=>sum+x.cents,0n);
 return {opening,activity,closing,recalculated:opening+activity,variance:opening+activity-closing};
}
const pretty=totals=>Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,decimal(v)]));
const order=(a,b)=>a.evidence.id<b.evidence.id?-1:a.evidence.id>b.evidence.id?1:0;
function comparison(statement,ledger){
 const s=rows(statement.rows,statement.period,'Statement'),l=rows(ledger.rows,statement.period,'Ledger');
 const x=totals(statement,s,'Statement'),y=totals(ledger,l,'Ledger');
 const deltas={opening:x.opening-y.opening,activity:x.activity-y.activity,closing:x.closing-y.closing};
 const groups=new Map(),entries=[],uncertainAmounts=new Set(s.filter(item=>!item.eligible).map(item=>item.evidence.amount));
 const push=(side,a,b,status)=>entries.push({side,status,statement:a?.evidence??null,ledger:b?.evidence??null});
 for(const [side,group] of [['Statement',s],['Ledger',l]])for(const item of group){
  if(!item.eligible){push(side,item,null,'Date requires independent support');continue;}
  const k=item.evidence.date+'|'+item.evidence.amount;
  if(!groups.has(k))groups.set(k,{Statement:[],Ledger:[]});
  groups.get(k)[side].push(item);
 }
 for(const k of [...groups.keys()].sort()){
  const {Statement:lhs,Ledger:rhs}=groups.get(k);
  if(lhs.length===1&&rhs.length===1&&!uncertainAmounts.has(lhs[0].evidence.amount)){push('Both',lhs[0],rhs[0],'Exact unique');continue;}
  if(lhs.length&&rhs.length&&uncertainAmounts.has(lhs[0].evidence.amount)){
   for(const i of lhs.sort(order))push('Statement',i,null,'Ambiguous amount with unresolved date');
   for(const i of rhs.sort(order))push('Ledger',null,i,'Ambiguous amount with unresolved date');
   continue;
  }
  if(!rhs.length){for(const i of lhs.sort(order))push('Statement',i,null,'Statement only');continue;}
  if(!lhs.length){for(const i of rhs.sort(order))push('Ledger',null,i,'Ledger only');continue;}
  for(const i of lhs.sort(order))push('Statement',i,null,'Ambiguous repeated cash key');
  for(const i of rhs.sort(order))push('Ledger',null,i,'Ambiguous repeated cash key');
 }
 const reasons=[];
 if(x.variance!==0n)reasons.push('Statement core cash opening plus signed movements does not equal its closing.');
 if(y.variance!==0n)reasons.push('Ledger opening plus signed movements does not equal its closing.');
 if(Object.values(deltas).some(n=>n!==0n))reasons.push('Opening, activity or closing differs between the supplied records.');
 if(entries.some(e=>e.status==='Date requires independent support'))reasons.push('Obtain observed dates for the statement rows marked as requiring independent support.');
 if(entries.some(e=>e.status==='Ambiguous repeated cash key'))reasons.push('Corroborate repeated date/amount groups; rows were not paired by position.');
 if(entries.some(e=>e.status==='Ambiguous amount with unresolved date'))reasons.push('Corroborate same-amount rows that may belong to an unresolved statement date.');
 if(entries.some(e=>e.status==='Statement only'||e.status==='Ledger only'))reasons.push('Trace rows without a unique counterpart to the separately retained source.');
 return {period:statement.period,reference:ledger.reference,sourceSha256:statement.sourceSha256,
         statement:pretty(x),ledger:pretty(y),deltas:pretty(deltas),
         statementRows:s.length,ledgerRows:l.length,
         exact:entries.filter(e=>e.status==='Exact unique').length,entries,reasons,
         status:reasons.length?'Review required':'No differences in supplied records'};
}
export function reviewTrial({statements,input,ledgerSha256}){
 shape(input,['schema','synthetic','book','currency','periods'],'Ledger file');
 if(input.schema!==LEDGER_REVIEW_SCHEMA||input.synthetic!==true||input.book!==LEDGER_BOOK||input.currency!=='USD')
  stop('Use the fictional DEMO-CORE-CASH USD ledger format. This workspace does not accept a real ledger or a foreign book.');
 if(typeof ledgerSha256!=='string'||!shaPattern.test(ledgerSha256))stop('The uploaded ledger fingerprint is missing.');
 if(!Array.isArray(statements)||!statements.length||statements.length>5)stop('Load a supported synthetic statement set before comparing ledger records.');
 if(!Array.isArray(input.periods)||!input.periods.length||input.periods.length>5)stop('Supply one to five distinct ledger period records.');
 const observed=new Map(),sourceHashes=new Set();
 for(const st of statements){
  shape(st,['period','sourceSha256','opening','closing','rows'],'Statement period');
  const period=month(st.period);
  if(typeof st.sourceSha256!=='string'||!shaPattern.test(st.sourceSha256)||st.sourceSha256===ledgerSha256||sourceHashes.has(st.sourceSha256)||observed.has(period))stop('Statement evidence is not a separate unique input for each period.');
  observed.set(period,st);sourceHashes.add(st.sourceSha256);
 }
 const ledger=new Map(),refs=new Set();
 for(const p of input.periods){
  shape(p,['period','reference','opening','closing','rows'],'Ledger period');
  const period=month(p.period),ref=token(p.reference,'Ledger export reference');
  if(!observed.has(period))stop(period+' is not in the loaded statement. Reload the intended statement set or correct the ledger file.');
  if(ledger.has(period)||refs.has(ref))stop('Each ledger period and export reference must be unique.');
  ledger.set(period,p);refs.add(ref);
 }
 const coverage=[...observed.keys()].sort().map(period=>{
  const s=observed.get(period), l=ledger.get(period);
  return l?comparison(s,l):{period,sourceSha256:s.sourceSha256,status:'No ledger supplied',reasons:['Obtain a separate ledger export for this loaded month.']};
 });
 for(let i=1;i<coverage.length;i++){
  const p=coverage[i-1], q=coverage[i];
  if(p.ledger&&q.ledger&&Number(q.period.slice(-2))===Number(p.period.slice(-2))+1&&p.ledger.closing!==q.ledger.opening){
   q.reasons.push('Ledger opening does not equal the preceding supplied ledger closing.');
   q.status='Review required';
  }
 }
 const covered=ledger.size,unresolved=coverage.filter(x=>x.status!=='No differences in supplied records').length;
 return {schema:LEDGER_REVIEW_SCHEMA,book:LEDGER_BOOK,currency:'USD',ledgerSha256,covered,loaded:observed.size,
         status:unresolved?'Review required':'No differences in supplied records',coverage,notice:LEDGER_NOTICE};
}
