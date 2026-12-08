import {canonical,cents,check,freeze,ord} from './reconciliation-facts.mjs';
// Positive proofs only; any untyped lookalike stays an independent activity row.
const quantity=x=>typeof x==='string'&&/^-?\d{1,20}(\.\d{1,8})?$/.test(x)?
 (x.startsWith('-')?-1n:1n)*BigInt(x.replace('-','').split('.')[0]+(x.split('.')[1]??'').padEnd(8,'0')):null;
const identity=x=>x?.status==='reported'&&x.sourceRefs.length===1&&x.observedDate&&x.context?.accountStatus==='masked-source-token'&&
 /^fidelity-masked:[a-f0-9]{64}$/.test(x.context.account??'');
const sameAccount=(x,y)=>identity(x)&&identity(y)&&canonical(x.scope)===canonical(y.scope)&&x.context.account===y.context.account;
export function qualifyRelationships(facts,nativeRelationships=[]){
 const byEvent=new Map(facts.map(x=>[x.eventId,x])), out=[], ids=new Set(), refs=new Map(), positions=new Map();
 for(const x of facts){
  if(!['noncash_transfer','equity_sale'].includes(x.type))continue;
  const k=canonical([x.scope,x.period]);if(!positions.has(k))positions.set(k,[]);positions.get(k).push(x);
 }
 const nativeCandidates=[];
 const add=(kind,status,fs,description,unknowns,nativeId=null)=>{
  const id=kind+':'+canonical(fs.map(x=>x.id));
  check(!ids.has(id),'Duplicate typed relationship.');ids.add(id);
  out.push({id,type:kind,scope:fs[0].scope,periods:[...new Set(fs.map(x=>x.period))],factIds:fs.map(x=>x.id),
   chronology:fs.map(x=>x.observedDate),sourceRefs:fs.flatMap(x=>x.sourceRefs),status,rationale:description,unknowns,nativeId});
 };
 for(const r of nativeRelationships){
  if(r.kind!=='same-instrument-sequence'||!Array.isArray(r.sourceEventIds)||r.sourceEventIds.length<2||r.sourceEventIds.length>3)continue;
  const fs=r.sourceEventIds.map(k=>byEvent.get(k));
  if(fs.some(x=>!x)||new Set(fs).size!==fs.length||fs.some((x,i)=>!sameAccount(fs[0],x)||x.period!==r.period||
      !x.context.security||x.context.security!==r.identifiedInstrument||(i>0&&x.observedDate<=fs[i-1].observedDate)))continue;
  const quantities=fs.map(x=>quantity(x.values.quantity));
  const first=fs[0];
  if(quantities.some(x=>x===null||x===0n)||first.type!=='noncash_transfer'||quantities[0]<=0n||cents(first.values.cash)!==0n||!(cents(first.values.amount)>0n)||
     !fs.slice(1).every((x,i)=>quantities[i+1]<0n&&(x.type==='noncash_transfer'?cents(x.values.cash)===0n&&cents(x.values.amount)<0n:
         x.type==='equity_sale'&&cents(x.values.amount)>0n&&cents(x.values.cash)===cents(x.values.amount)))||
     quantities.reduce((a,b)=>a+b,0n)!==0n)continue;
  const tail=fs.slice(1).map(x=>x.type).join(',');
  if(!['noncash_transfer','equity_sale','noncash_transfer,equity_sale'].includes(tail))continue;
  const other=(positions.get(canonical([first.scope,first.period]))??[]).filter(x=>!fs.includes(x)&&
   (!identity(x)||(x.context.account===first.context.account&&(!x.context.security||x.context.security===first.context.security))));
  if(other.length)continue;
  nativeCandidates.push({fs,r});
 }
 const candidateUses=new Map();
 for(const {fs} of nativeCandidates)for(const x of fs)candidateUses.set(x.id,(candidateUses.get(x.id)??0)+1);
 for(const {fs,r} of nativeCandidates){
  if(fs.some(x=>candidateUses.get(x.id)!==1))continue;
  add('statement-instrument-sequence','supported',fs,'The source reports the same account and instrument, in chronological order, with exactly offsetting signed quantities.',
   ['No tax-lot, beneficial-ownership, cost-basis, authorization or GL linkage is established.'],r.id);
 }
 for(const x of facts){
  if(!['fee','withdrawal'].includes(x.type)||!identity(x)||!x.observedDate||!(cents(x.values.amount)<0n)||cents(x.values.amount)!==cents(x.values.cash)||
     x.context.referenceBasis!=='fidelity-layout-reference'||!/^W[DR]\d+$/.test(x.context.reference??''))continue;
  const k=canonical([x.scope,x.context.account,x.period,x.observedDate,x.context.reference]);
  if(!refs.has(k))refs.set(k,[]);refs.get(k).push(x);
 }
 for(const xs of refs.values()){
  if(xs.length!==2)continue;
  const wire=xs.find(x=>x.type==='withdrawal'), fee=xs.find(x=>x.type==='fee');
  if(wire&&fee)add('same-reported-wire-reference','supported',[wire,fee],
   'One fee and one withdrawal show the same exact custodian reference, date and account marker.',
   ['External wire confirmation, authorized fee treatment and payer have not been established.']);
 }
 return freeze(out.sort((a,b)=>ord(a.id,b.id)));
}
