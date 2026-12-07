/** Deterministic Controller interpretation. No financial engine, review hold, or approval authority. */
import {buildControllerRealizedGains} from "./controller-realized-gain.mjs";
const VERSION='cg-controller-intelligence-v1', POLICY='cg-reporting-policy-v1';
const POLICY_DEFAULT=Object.freeze({version:POLICY,materialAmount:'1000000.00',aggregateAmount:'1000000.00'});
const OWN=(o,k)=>Object.hasOwn(o??{},k);
const byText=(a,b)=>a<b?-1:a>b?1:0;
const list=x=>Array.isArray(x)?x:[];
const plain=(x,n=1000)=>typeof x==='string'?x.slice(0,n):'';
const abs=x=>x<0n?-x:x;
const hex=x=>typeof x==='string'&&/^[\da-f]{64}$/.test(x);
const periodOk=x=>typeof x==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(x);
const coordinate=x=>Number.isSafeInteger(x)&&x>0?x:null;
const dayOk=(x,p)=>typeof x==='string'&&x.length===10&&x.startsWith(p+'-')&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const exact=(value,scale)=>{
 if(typeof value!=='string')return null;
 const m=new RegExp('^(-?)(\\d{1,18})(?:\\.(\\d{1,'+scale+'}))?$').exec(value);
 return m?(m[1]?-1n:1n)*BigInt(m[2]+(m[3]??'').padEnd(scale,'0')):null;
};
const cents=x=>exact(x,2), qty=x=>exact(x,8), sum=x=>x.reduce((a,b)=>a+b,0n);
const zero=x=>cents(x)===0n;
const render=(x,scale)=>{
 if(x===null)return null;
 const value=abs(x).toString().padStart(scale+1,'0');
 const whole=value.slice(0,-scale),digits=value.slice(-scale);
 return (x<0n?'-':'')+whole+'.'+(scale===2?digits:digits.replace(/0+$/,'').padEnd(3,'0'));
};
const money=x=>render(x,2),quantity=x=>render(x,8);
const quantityLabel=x=>{const [w,f]=x.replace(/^-/, '').split('.');const frac=f?.replace(/0+$/,'');return w.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(frac?'.'+frac:'');};
const usd=x=>x===null?'not established':money(x)+' USD';
const positive=x=>x!=null&&x>0n, negative=x=>x!=null&&x<0n;
const cashEqual=(x,y)=>cents(x)!==null&&cents(x)===cents(y);
const qtyEqual=(x,y)=>qty(x)!==null&&qty(x)===qty(y);
const maxAmount=rows=>rows.reduce((max,row)=>{const v=cents(row.amount);return v==null||abs(v)<max?max:abs(v);},0n);
const safePolicy=v=>{
 const ok=v==null||typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===3&&
  OWN(v,'version')&&v.version===POLICY&&['materialAmount','aggregateAmount'].every(k=>
   OWN(v,k)&&typeof v[k]==='string'&&/^\d{1,13}\.\d{2}$/.test(v[k])&&cents(v[k])>0n);
 const p=ok&&v!=null?{version:POLICY,materialAmount:v.materialAmount,aggregateAmount:v.aggregateAmount}:{...POLICY_DEFAULT};
 return {...p,applied:ok&&v!=null?'supplied':'default',warning:ok?null:'Unrecognized reporting policy; using safe defaults. Control and evidence dispositions are unchanged.'};
};
function sourceSummary(e,p,event,direct=false){
 const page=coordinate(e?.page),row=coordinate(e?.row??e?.sourceRow);
 const date=plain(event?.date,10)||null;
 return {
  period:periodOk(event?.period)?event.period:periodOk(p?.period)?p.period:null, date,dateStatus:plain(event?.dateStatus,35)||null,
  eventId:plain(event?.id,100)||null,page,row,hash:hex(e?.hash??e?.rowHash)?(e.hash??e.rowHash):null,
  text:plain(e?.text??e?.evidenceText,4000)||null,source:plain(e?.source,160)||'Statement evidence',
  sourceName:plain(p?.source?.name,200)||null,
  documentSha256:direct&&hex(p?.source?.hash)?p.source.hash:null,
  reportedOnly:!direct
 };
}
function uniqueEvidence(es){
 const seen=new Set();
 return es.filter(e=>{
  const k=[e.period,e.page,e.row,e.hash,e.text,e.source].join('|');
  if(seen.has(k))return false;seen.add(k);return true;
 });
}
function sourceRows(row){
 const primary=list(row.event.evidence).length?row.event.evidence:[{page:row.event.page,row:row.event.sourceRow,hash:row.event.rowHash,source:'Activity detail'}];
 return primary.map(x=>sourceSummary(x,row.period,row.event,!!row.trusted));
}
function trust(row,p,options){
 if(options.directPdf!==true||typeof options.trustedRow!=='function'||!p.completeness?.pass)return null;
 const r=options.trustedRow(row.id);
 if(!r||r.eventId!==row.id||!['fidelity-pdf','synthetic-pdf'].includes(r.sourceKind)||r.period!==p.period||r.category!==row.sourceCategory||
  r.dateStatus!==row.dateStatus||r.date!==row.date||!cashEqual(r.amount,row.amount)||!cashEqual(r.cash,row.cash)||
  (row.quantity==null?r.quantity!=null:!qtyEqual(r.quantity,row.quantity))||!hex(p.source?.hash)||r.locator?.documentSha256!==p.source.hash||
  !hex(row.rowHash)||r.locator.rowSha256!==row.rowHash||!coordinate(row.page)||r.locator.page!==row.page||
  !coordinate(row.sourceRow)||r.locator.row!==row.sourceRow)return null;
 // The callback is a trusted-runtime seam, not a user import. No self-declared JSON provenance is read.
 return r;
}
const signedSide={ 'noncash_transfer:positive':'transfer-in','noncash_transfer:negative':'transfer-out','equity_sale:negative':'sell' };
function securityShape(row){
 const t=row.trusted,q=qty(row.event.quantity), c=cents(row.cash),m=cents(row.amount);
 if(t?.sourceKind!=='fidelity-pdf'||t.securityIdentifierBasis!=='fidelity-layout-token'||typeof t.securityIdentifier!=='string'||
  !/^[A-Z0-9]{9}$/.test(t.securityIdentifier)||!/\d/.test(t.securityIdentifier)||
  t.accountIdentityStatus!=='masked-source-token'||!/^fidelity-masked:[a-f0-9]{64}$/.test(t.accountIdentity??'')||
  t.dateStatus!=='observed'||t.observedDate!==row.date||!dayOk(row.date,row.period.period)||!(q<0n||q>0n)||
  t.structuredSideBasis!=='signed-quantity-profile'||!t.structuredSide||
  t.structuredSide!==signedSide[row.category+':'+(q<0n?'negative':'positive')])return null;
 if(t.structuredSide==='sell'&&!(positive(m)&&c===m))return null;
 if(t.structuredSide==='transfer-in'&&!(positive(m)&&c===0n))return null;
 if(t.structuredSide==='transfer-out'&&!(negative(m)&&c===0n))return null;
 return {identity:t.securityIdentifier,account:t.accountIdentity,side:t.structuredSide,q};
}
function evidenceIssue(overrides={}){
 return {id:null,priority:'watch',period:null,title:'Review item',kind:'observation',status:'review',blocking:false,summary:'',fact:'',inference:'',
  proposedTreatment:'',question:'',nextStep:'',owner:'Controller',evidence:[],impact:null,...overrides};
}
const impact=(basis,n)=>n==null?null:{currency:'USD',basis,amount:money(n)};
const reason=(t,n)=>plain(t,n)||'';
const nextMonth=n=>n.slice(5)==='12'?(Number(n.slice(0,4))+1)+'-01':n.slice(0,5)+String(Number(n.slice(5))+1).padStart(2,'0');
const locators=rows=>uniqueEvidence(rows.flatMap(sourceRows));
function lifecycle(rows){
 const relationships=[],groups=new Map(),unresolved=[];
 for(const row of rows){
  const shape=securityShape(row);
  if(!shape){unresolved.push(row);continue;}
  const fingerprint=[row.period.period,shape.account,shape.identity].join(':');
  if(!groups.has(fingerprint))groups.set(fingerprint,[]);
  groups.get(fingerprint).push({...row,...shape});
 }
 const untypedPeriods=new Set(unresolved.map(x=>x.period.period));
 for(const group of groups.values()){
  const ordered=[...group].sort((a,b)=>byText(a.date,b.date)||byText(a.id,b.id));
  const first=ordered[0], incoming=ordered.filter(x=>x.side==='transfer-in'), outgoing=ordered.filter(x=>x.side==='transfer-out'), sale=ordered.filter(x=>x.side==='sell');
  const evidence=locators(ordered),period=first.period.period;
  const qIn=sum(incoming.map(x=>x.q)),qOut=sum(outgoing.map(x=>x.q)),qSold=sum(sale.map(x=>x.q));
  const hasOtherUnsupported=untypedPeriods.has(period);
  const profile=incoming.length===1&&outgoing.length===1&&sale.length===1?'receive-transfer-sell':
   incoming.length===1&&outgoing.length===0&&sale.length===1?'receive-sell':
   incoming.length===1&&outgoing.length===1&&sale.length===0?'receive-transfer':null;
  const chronological=profile&&ordered.every((x,i)=>!i||ordered[i-1].date<x.date)&&ordered[0].side==='transfer-in'&&
    (profile!=='receive-transfer-sell'||ordered[1].side==='transfer-out');
  const comparable=chronological&&qIn+qOut+qSold===0n&&!hasOtherUnsupported&&
   ordered.every(row=>{
    const entries=sourceRows(row), t=row.trusted.locator;
    return entries.every(x=>x.page&&x.row&&x.hash&&x.documentSha256&&(!coordinate(row.period.source?.pages)||x.page<=row.period.source.pages))&&
      entries.filter(x=>x.page===t.page&&x.row===t.row&&x.hash===t.rowSha256&&(!row.trusted.sourceText||x.text===row.trusted.sourceText)).length===1;
   });
  if(!comparable){
   unresolved.push(...ordered);
   continue;
  }
  const inVal=cents(incoming[0].amount),outVal=outgoing.length?cents(outgoing[0].amount):null,proceeds=sale.length?cents(sale[0].amount):null;
  const statementMovement=(proceeds??0n)-(inVal+(outVal??0n)),id='equity-lifecycle:'+period+':'+first.identity+':'+incoming[0].id;
  const flow=[
   quantityLabel(quantity(qIn))+' shares received ('+usd(inVal)+')',
   outVal===null?null:quantityLabel(quantity(qOut))+' transferred out ('+usd(outVal)+')',
   proceeds===null?null:quantityLabel(quantity(qSold))+' sold ('+usd(proceeds)+' proceeds)'
  ].filter(Boolean);
  const fact='Same reported instrument: '+flow.join('; ')+'. Statement-account position-value movement for these rows: '+usd(statementMovement)+'.';
  const inference='The signed quantities offset within the supplied account and period. The common identifier links instrument activity, not the same beneficial owner, tax lot, carrying value or realized gain.';
  relationships.push({
   id,kind:'same-instrument-sequence',profile,period,status:'candidate',identifiedInstrument:first.identity,
   incomingQuantity:quantity(qIn),outgoingQuantity:outVal===null?null:quantity(qOut),soldQuantity:proceeds===null?null:quantity(qSold),netQuantity:quantity(qIn+qOut+qSold),
   incomingValue:money(inVal),outgoingValue:money(outVal),proceeds:money(proceeds),statementValueMovement:money(statementMovement),
   scope:'Statement-reported instrument and exact activity quantities; not a lot match or custody, GL, treatment, posting or gain verification.',
   fact,inference,
   evidence,sourceEventIds:ordered.map(r=>r.id),
  });
 }
 return {relationships,unresolved};
}
const rank={critical:0,high:1,watch:2};
const issuerNames={
 'opening-evidence':'Opening balance source needed','account-identity':'Account ownership and scope','statement-scope':'Independent GL and accounting policy',
 'incomplete-activity':'Incomplete statement detail','continuity':'Period continuity break','statement-control':'Unresolved statement control','validation-not-cleared':'Financial validation unavailable',
 'settlement-date':'Cutoff or source date needs support','classification-evidence':'Classification needs evidence'
};
const holdKinds=new Set(['semantic-hold','required-evidence','evidence-hold']);
const semantic=x=>holdKinds.has(x?.kind)||x?.semantic===true||x?.required===true||/^semantic-hold:/.test(x?.id??'');
function holdKey(item,fallback){
 const event=plain(item?.eventId,100);
 return periodOk(item?.period)&&event?'semantic-hold:'+item.period+':'+event:plain(item?.id,200)||'semantic-hold:unscoped:'+fallback;
}
const uniqueText=x=>[...new Set(list(x).filter(v=>typeof v==='string'&&v))];
function normalizeInputs(model,options){
 const q=list(model?.queue??model?.exceptions),normal=[],known=new Map();
 for(const [i,raw] of list(options.semanticHolds).entries()){
  if(!raw||typeof raw!=='object')continue;
  const canonical=holdKey(raw,'raw-'+i),old=known.get(canonical);
  const src=raw.source,loc=src?.locator;
  const reason=list(raw.evidence?.reasons).filter(x=>x&&typeof x==='object').map(x=>({
   code:plain(x.code,120)||null,detail:plain(x.detail,2000)||null,request:plain(x.request,2000)||null
  }));
  const directSource=loc&&{page:loc.page,row:loc.row,hash:loc.rowSha256,text:src.rawEvidence,source:src.provenance};
  const evidence=[...list(old?.evidence),...list(raw.evidence),...(directSource?[directSource]:[])];
  const details=uniqueText([...list(old?.details),...list(raw.details),...reason.map(x=>x.detail)]);
  known.set(canonical,{...old,...raw,id:canonical,kind:'semantic-hold',required:true,blocking:true,
   fact:raw.fact??old?.fact??'Required source evidence remains unresolved.',
   proposedTreatment:raw.proposedTreatment??old?.proposedTreatment??raw.treatment?.detail,
   nextStep:raw.nextStep??old?.nextStep??uniqueText(reason.map(x=>x.request)).join(' '),details,evidence,holdReasons:[...list(old?.holdReasons),...reason]});
 }
 for(const [i,x] of q.entries()){
  if(!x||typeof x!=='object')continue;
  if(!semantic(x)){normal.push(x);continue;}
  const id=holdKey(x,'queue-'+i),previous=known.get(id);
  known.set(id,{...previous,...x,id,kind:'semantic-hold',required:true,blocking:true,
   details:uniqueText([...list(previous?.details),...list(x.details)]),
   holdReasons:list(previous?.holdReasons), evidence:[...list(x.evidence),...list(previous?.evidence)]});
 }
 return [...known.values(),...normal];
}
function preserveIssue(e,map,direct){
 const blocking=e.blocking===true;
 const held=semantic(e);
 const period=map.get(e.period)??null,event=list(period?.events).find(x=>x.id===e.eventId)??null;
 return evidenceIssue({
  id:plain(e.id,200)||null,kind:held?'required-evidence':plain(e.kind,80)||'review',period:period?.period??null,
  title:plain(e.title,130)||issuerNames[e.kind]||(held?'Required evidence hold':'Additional review item'),
  priority:blocking&&(!held)?'critical':held?'high':'watch',blocking,required:held,
  status:held?'required-hold':plain(e.status,100)||'open',summary:reason(e.summary??e.fact,650),fact:reason(e.fact,1800),
  inference:reason(e.inference,1800),proposedTreatment:reason(e.proposedTreatment,1800),
  question:reason(e.question,1200),nextStep:reason(e.nextStep??e.action,1200),
  owner:plain(e.owner,100)||'Controller', details:uniqueText(e.details),holdReasons:list(e.holdReasons),
  evidence:uniqueEvidence(list(e.evidence).map(x=>sourceSummary(x,period,event,direct))),
 });
}
export { POLICY_DEFAULT as DEFAULT_REPORTING_POLICY };
export function buildControllerIntelligence(model,options={}){
 const rawPeriods=list(model?.reportPeriods??model?.periods);
 const periods=rawPeriods.filter(x=>periodOk(x?.period)&&x.report&&Array.isArray(x.events)).sort((a,b)=>byText(a.period,b.period));
 const map=new Map(periods.map(p=>[p.period,p])), policy=safePolicy(options.policy);
 const consecutive=periods.every((p,i)=>!i||p.period===nextMonth(periods[i-1].period));
 const statementPassing=periods.length>0&&periods.length===rawPeriods.length&&consecutive&&options.directPdf===true&&options.financialDisposition?.status==='pass'&&
   model?.controlsPass!==false&&periods.every(p=>p.controlsPass===true&&p.completeness?.pass===true&&zero(p.report.variance));
 const rows=periods.flatMap(period=>period.events.filter(e=>typeof e?.id==='string').map(event=>({event,period,id:event.id,
  date:event.date,category:event.sourceCategory,amount:event.amount,cash:event.cash,trusted:trust(event,period,options)})));
 // Record coverage, not guesses from same signs and amounts.
 const securityRows=rows.filter(r=>['noncash_transfer','equity_sale'].includes(r.category));
 const {relationships,unresolved}=lifecycle(securityRows);
 const realizedGain=buildControllerRealizedGains(securityRows,options);
 const saleById=new Map(realizedGain.map(g=>[g.eventId,g]));
 const gainMeaning=gains=>{
  const known=gains.filter(g=>g.status==='source-reported');
  if(known.length===1&&gains.length===1){
   const g=known[0],n=cents(g.amount),r=g.evidence.at(-1);
   return 'Broker-reported '+g.term+'-term tax '+(n<0n?'loss':'gain')+' '+usd(n<0n?-n:n)+
    ' (p. '+r.page+', row '+r.row+'). Excluded from this statement bridge.';
  }
  if(known.length)return known.length+' sale-specific tax disclosures shown in the evidence index; no aggregate added to the bridge.';
  if(gains.length)return 'Broker tax gain or loss not established from an exact sale-specific disclosure. No figure added to the bridge.';
  return 'This sequence establishes only reported movements, not GL treatment or ownership.';
 };
 for(const r of relationships)r.realizedGain=r.sourceEventIds.map(id=>saleById.get(id)).filter(Boolean);
 const featuredIssues=[], issues=[], seen=new Set();
 function keep(item,featured=false){
  if(item.id!=null&&seen.has(item.id))return;
  if(item.id!=null)seen.add(item.id);
  issues.push(item);if(featured)featuredIssues.push(item);
 }
 if(options.financialDisposition?.status==='hold'){
  const reasons=list(options.financialDisposition.issues).filter(x=>typeof x==='string').map(x=>plain(x,500));
  keep(evidenceIssue({id:'financial-disposition-hold',kind:'financial-disposition-hold',status:'required-financial-hold',priority:'critical',blocking:true,
   title:'Financial statement verification remains on hold',summary:'Do not release a clean statement workpaper; investigate the controls reported by intake.',
   fact:reasons.length?reasons.join(' ').slice(0,2200):'The authoritative financial disposition did not pass.',
   inference:'A displayed numerical subtotal cannot override the financial disposition.',
   proposedTreatment:'Preserve the difference and leave the full validation open. Do not post.',
   question:'Which original source or control explains the failed validation?',
   nextStep:'Return to the financial validation and correct or replace the underlying source through the existing intake and review process.',owner:'Controller'}),true);
 }
 for(const e of normalizeInputs(model,options))
  if(e&&typeof e==='object'){const issue=preserveIssue(e,map,options.directPdf===true);keep(issue,issue.priority==='critical');}
 if(relationships.length){
  for(const r of relationships)keep(evidenceIssue({
   id:r.id,kind:'equity-lifecycle',title:r.profile==='receive-sell'?'Security received then sold':r.profile==='receive-transfer'?'Security received then transferred':'Security received, transferred and sold',period:r.period,priority:'high',status:'analytical-link',
   summary:[quantityLabel(r.incomingQuantity)+' received',
    r.outgoingQuantity===null?null:quantityLabel(r.outgoingQuantity)+' transferred out',
    r.soldQuantity===null?null:quantityLabel(r.soldQuantity)+' sold'].filter(Boolean).join('; ')+'. Position-value movement '+r.statementValueMovement+' USD; not realized gain.',
   fact:r.fact+' '+gainMeaning(r.realizedGain),inference:r.inference,
   realizedGain:r.realizedGain,
   presentation:{
    event:[quantityLabel(r.incomingQuantity)+' received',r.outgoingQuantity===null?null:quantityLabel(r.outgoingQuantity)+' transferred out',
     r.soldQuantity===null?null:quantityLabel(r.soldQuantity)+' sold'].filter(Boolean).join('; ')+'. Position-value movement '+usd(cents(r.statementValueMovement))+'.',
    meaning:gainMeaning(r.realizedGain),
    action:'Controller: obtain signed custody and trade confirmations and approved entity basis.'
   },
   proposedTreatment:'Use the signed transfer valuations and sale proceeds only for the statement-account schedule; no separately added gain, client journal entry or lot chain.',
   question:'Who owned each account and which approved accounting basis applies to the transfers and sale?',
   nextStep:'Request directly sourced custody and trade confirmations, counterparty ownership and carrying-value support.',owner:'Controller and custody operations',
   evidence:uniqueEvidence([...r.evidence,...r.realizedGain.flatMap(g=>g.evidence)]),impact:impact('statement-account net specified position movements; not realized gain',cents(r.statementValueMovement))
  }),true);
 }
 if(unresolved.length){
  const scopes=[...new Set(unresolved.map(r=>r.period.period))].sort(),gains=unresolved.map(r=>saleById.get(r.id)).filter(Boolean);
  keep(evidenceIssue({id:'equity-review:'+scopes.join(','),kind:'equity-lifecycle',title:'Security movements need instrument or transaction evidence',
   period:scopes.length===1?scopes[0]:null,priority:'high',summary:unresolved.length+' source row(s) cannot be linked as a complete sequence.',
   fact:'Available security movement rows show quantities or values, but the typed identity, exact chronology, signed quantities, scope, or retained locators are insufficient for this bounded sequence. '+gainMeaning(gains),
   realizedGain:gains,
   presentation:{event:'No supported complete instrument sequence for '+unresolved.length+' source row(s).',
    meaning:gainMeaning(gains),action:'Controller: request custody movement and trade confirmations; leave treatment open.'},
   inference:'Similar names, matching amounts, partial quantities and report close totals do not prove a relationship.',
   proposedTreatment:'Do not assert a lifecycle or identify a lot from these records.',
   question:'What directly sourced position identifier, custody transfer records and trade confirms establish the supported sequence?',
   nextStep:'Request the original custody and trade support; leave accounting treatment open.',owner:'Controller and custody operations',evidence:uniqueEvidence([...locators(unresolved),...gains.flatMap(g=>g.evidence)]),
  }),relationships.length===0);
 }
 const adjustments=rows.filter(r=>r.category==='deposit'&&negative(cents(r.amount))||r.category==='withdrawal'&&positive(cents(r.amount)));
 if(adjustments.length){
  const alternatives=new Map();
  // Count candidate economic rows but deliberately do not return a matched/reversed pair.
  const byAmount=new Map();
  for(const r of rows){
   const v=cents(r.amount);if(!['deposit','withdrawal'].includes(r.category)||v==null||v===0n)continue;
   const key=r.period.period+'|'+r.category+'|'+v;
   if(!byAmount.has(key))byAmount.set(key,[]);byAmount.get(key).push(r);
  }
  for(const a of adjustments){for(const r of byAmount.get(a.period.period+'|'+a.category+'|'+(-cents(a.amount)))??[])alternatives.set(r.id,r);}
  const deposits=adjustments.filter(x=>x.category==='deposit'),withdrawals=adjustments.filter(x=>x.category==='withdrawal');
  keep(evidenceIssue({
   id:'signed-cash-adjustments',kind:'signed-cash-adjustments',title:'Signed deposit and withdrawal adjustments',period:adjustments.every(x=>x.period===adjustments[0].period)?adjustments[0].period.period:null,
   priority:'high',summary:'Keep the gross signed source rows. Opposite equal amounts are candidates, not verified reversals.',
   presentation:{event:[deposits.length?'Negative deposit adjustments '+usd(sum(deposits.map(r=>cents(r.amount)))):null,
    withdrawals.length?'Positive withdrawal adjustments '+usd(sum(withdrawals.map(r=>cents(r.amount)))):null].filter(Boolean).join('; ')+'.',
    meaning:'Equal opposite rows are not verified reversals or refunds.',
    action:'Treasury: obtain signed bank references linking the original, adjustment and any replacement.'},
   fact:[deposits.length?deposits.length+' negative deposit adjustment(s): '+usd(sum(deposits.map(r=>cents(r.amount)))):null,
    withdrawals.length?withdrawals.length+' positive withdrawal adjustment(s): '+usd(sum(withdrawals.map(r=>cents(r.amount)))):null,
    alternatives.size?alternatives.size+' opposite-signed equal-amount row(s) in the same periods and source categories.':null].filter(Boolean).join(' '),
   inference:'These are direction exceptions. A cancellation, return or replacement payment is not established by amount, sign or date proximity.',
   proposedTreatment:'Keep every signed source row and do not collapse repeated amounts or classify an adjustment as revenue.',
   question:'Which exact broker or bank payment IDs establish original, adjustment and any replacement?',
   nextStep:'Request matched signed payment evidence, same-account movement confirmation and authorization; leave unmatched rows open.',owner:'Treasury / brokerage operations',
   evidence:locators([...adjustments,...alternatives.values()]),impact:impact('largest individual statement adjustment, absolute',maxAmount(adjustments)),
  }),true);
 }
 const exchanges=rows.filter(r=>r.category==='exchange'&&cents(r.amount)!=null&&cents(r.amount)!==0n);
 if(exchanges.length){
  const inflows=sum(exchanges.map(r=>cents(r.amount)).filter(positive)), outflows=sum(exchanges.map(r=>cents(r.amount)).filter(negative));
  keep(evidenceIssue({
   id:'account-boundary-exchanges',kind:'account-boundary-exchanges',title:'Other brokerage account transfers',priority:'high',
   summary:'These movements cross the supplied statement-account boundary. Ownership and entity treatment are open.',
   presentation:{event:'Other brokerage accounts: '+usd(inflows)+' in; '+usd(outflows)+' out, signed.',
    meaning:'Statement-account transfers do not prove common ownership or entity-level external funding.',
    action:'Treasury / Controller: match both account statements and legal ownership before classifying.'},
   fact:exchanges.length+' statement-account movement(s): '+usd(inflows)+' gross in and '+usd(outflows)+' gross out.',
   inference:'Equivalent source descriptions do not prove a common legal owner or make the cash external at entity level.',
   proposedTreatment:'Separate transfers from revenue, financing and fees until independently supported; retain signs.',
   question:'Which matching records establish the sending and receiving accounts and their legal owners?',
   nextStep:'Match counterpart statements and verify ownership and approval before determining entity-level treatment.',owner:'Treasury and Controller',
   evidence:locators(exchanges),impact:impact('largest listed account-boundary movement, absolute',maxAmount(exchanges)),
  }),true);
 }
 const sweeps=rows.filter(r=>r.category==='internal_trade'&&cents(r.amount)!=null&&cents(r.amount)!==0n);
 if(sweeps.length){
  const positiveMoves=sum(sweeps.map(r=>cents(r.amount)).filter(positive)),negativeMoves=sum(sweeps.map(r=>cents(r.amount)).filter(negative));
  keep(evidenceIssue({
   id:'internal-sweeps',kind:'internal-sweeps',title:'Cash and money-market sweeps',priority:positiveMoves-negativeMoves>=cents(policy.aggregateAmount)?'high':'watch',
   summary:'Keep cash-to-fund conversions separate from external funding. Preserve holding and cash controls.',
   presentation:{event:'Core cash / fund: '+usd(negativeMoves)+' purchases and '+usd(positiveMoves)+' redemptions.',
    meaning:'Internal conversions are not external funding; preserve both sides and original signs.',
    action:'Close preparer: match sweep detail to core cash, fund holdings and the approved ledger mapping.'},
   fact:sweeps.length+' reported movements: '+usd(negativeMoves)+' purchases and '+usd(positiveMoves)+' redemptions in cash direction.',
   inference:'The source category describes transfers between cash and fund balances in the statement account, not cash raised or capital contributed.',
   proposedTreatment:'Preserve sweep signs and the offset between core cash and fund. Do not net these against external funding.',
   question:'Do cutoffs, fund identity and independent ledger mappings agree to the custody reports?',
   nextStep:'Compare sweep detail to core and fund holdings and confirm the approved ledger account mapping separately.',owner:'Close preparer and Controller',
   evidence:locators(sweeps),impact:impact('gross internal movement, absolute sum; not entity funding',positiveMoves-negativeMoves),
  }),true);
 }
 const fees=rows.filter(r=>r.category==='fee'&&cents(r.amount)!=null),cutoff=rows.filter(r=>r.event.dateStatus==='inferred');
 if(fees.length||cutoff.length){
  const byRef=new Map();
  for(const r of rows){
   if(r.category!=='withdrawal'||r.trusted?.transactionReferenceBasis!=='fidelity-layout-reference'||r.trusted.dateStatus!=='observed')continue;
   const ref=r.trusted.transactionReference;
   if(!/^W[DR]\d+$/.test(ref??''))continue;
   const key=r.period.period+'|'+r.date+'|'+ref;
   if(!byRef.has(key))byRef.set(key,[]);byRef.get(key).push(r);
  }
  const referenced=fees.map(r=>{
   const trusted=r.trusted,ref=trusted?.transactionReference;
   if(trusted?.transactionReferenceBasis!=='fidelity-layout-reference'||trusted.dateStatus!=='observed'||!/^W[DR]\d+$/.test(ref??''))return null;
   const candidates=byRef.get(r.period.period+'|'+r.date+'|'+ref)??[];
   return candidates.length===1?candidates[0]:null;
  }).filter(Boolean);
  keep(evidenceIssue({
   id:'fees-and-cutoff',kind:'fees-and-cutoff',title:'Wire fees and source-date cutoffs',priority:cutoff.length?'high':'watch',
   summary:'Use detail-supported fees; separate inferred settlement dates from original trade or authorization dates.',
   presentation:{event:[fees.length?fees.length+' fee rows net '+usd(sum(fees.map(r=>cents(r.amount)))):null,
    cutoff.length?cutoff.length+' inferred date(s)':null].filter(Boolean).join('; ')+'.',
    meaning:'A nearby wire or settlement corroborates only what its source shows; fee policy and original date remain separate.',
    action:'Close preparer / Treasury: obtain original dates, wire references and approved fee evidence.'},
   fact:[fees.length?fees.length+' fee row(s), net '+usd(sum(fees.map(r=>cents(r.amount))))+'.':null,
    cutoff.length?cutoff.length+' date(s) inferred from settlement evidence or source context; retain the original incomplete date.':null,
    referenced.length?referenced.length+' fee row(s) share a typed reference and observed date with a unique same-period withdrawal; confirm outside the statement.':null].filter(Boolean).join(' '),
   inference:'Reported fee subtotals may have a different scope; a nearby wire or inferred cash date cannot prove fee policy, cutoff or authorization.',
   proposedTreatment:'Carry signed detail on the statement schedule. Do not duplicate fee totals or infer missing trade dates.',
   question:'Which approved cutoff, wire confirmation and source fee documentation applies?',
   nextStep:'Obtain the official date and wire support; check the charged fees against the policy without treating inferred dates as observed.',owner:'Close preparer and Treasury',
   evidence:locators([...fees,...cutoff,...referenced]),impact:fees.length?impact('net reported fees',sum(fees.map(r=>cents(r.amount)))):null,
  }),true);
 }
 if(periods.length){
  const p=periods[0],coverage=options.sourceCoverage?.documents?.find?.(x=>x.period===p.period&&x.documentSha256===p.source?.hash);
  const evidence=uniqueEvidence([
   ...(options.directPdf===true&&coverage?.pages?list(coverage.pages).filter(x=>coordinate(x.page)&&/summary/i.test(x.kind??'')).slice(0,2).map(x=>sourceSummary({page:x.page,source:'Reported statement opening summary; exact field locator not supplied'},p,null,true)):[]),
   ...list(p.core?.[0]?.evidence).map(e=>sourceSummary(e,p,null,options.directPdf===true)),
   ...issues.filter(e=>e.kind==='opening-evidence').flatMap(e=>e.evidence)
  ]);
  keep(evidenceIssue({
   id:'opening-and-ownership',kind:'opening-and-ownership',title:'Opening balance and independent evidence',period:p.period,priority:'high',
   summary:'The first statement is a starting point, not evidence of ownership or an independent prior close.',
   presentation:{event:'Reported first opening: '+usd(cents(p.report.opening))+'.',
    meaning:'A statement tie does not validate the prior close, establish ownership or reconcile the independent GL.',
    action:'Controller: obtain the preceding custodian statement, legal ownership and separately sourced GL.'},
   fact:'First loaded opening: '+usd(cents(p.report.opening))+'. Independent general-ledger verification is not established by this analysis.',
   inference:'Agreement within the supplied statements does not authenticate the account, verify an earlier close or authorize a posting.',
   proposedTreatment:'Retain reported opening distinctly. Do not mark close or GL independently verified.',
   question:'Can the Controller provide the preceding official statement, separate GL extract and ownership evidence?',
   nextStep:'Reconcile the independent records and retain external approval and posting controls.',owner:'Controller',evidence,
   impact:impact('reported first opening, not independently established',cents(p.report.opening)),
  }),true);
 }
 const adjustmentIds=new Set(adjustments.map(r=>r.id));
 const bankRows=rows.filter(r=>['deposit','withdrawal'].includes(r.category)&&!adjustmentIds.has(r.id)&&cents(r.amount)!=null);
 const material=bankRows.filter(x=>abs(cents(x.amount))>=cents(policy.materialAmount));
 if(material.length){
  keep(evidenceIssue({
   id:'material-bank-cash',kind:'material-bank-cash',title:'Material reported bank cash movements',priority:'high',
   summary:material.length+' non-adjustment bank row(s) exceed or meet the illustrative reporting threshold.',
   fact:'The highest individual signed bank movement magnitude is '+usd(maxAmount(material))+'.',
   inference:'A reporting priority is not accounting-policy materiality, business authorization or source-fact verification.',
   proposedTreatment:'Retain all signed activity; no inferred owner or approval.',
   question:'Does independent evidence establish the payment, ownership and business purpose?',
   nextStep:'Match the bank evidence, retain authorization separately and investigate duplicates or exceptions.',owner:'Treasury',
   evidence:locators(material),impact:impact('largest priority bank movement, absolute',maxAmount(material)),
  }));
 }
 const opening=cents(periods[0]?.report?.opening),closing=cents(periods.at(-1)?.report?.closing);
 const change=opening!=null&&closing!=null&&consecutive?closing-opening:null;
 // Reporting-only bridge reuses *only* the existing signed qualified financial fields.
 const fundingAmounts=periods.map(p=>cents(p.report.netExternal)),investmentAmounts=periods.map(p=>cents(p.report.calculatedInvestment));
 const allBridged=statementPassing&&change!==null&&fundingAmounts.every(x=>x!==null)&&investmentAmounts.every(x=>x!==null)&&
   sum(fundingAmounts)+sum(investmentAmounts)===change;
 const netBoundaryFunding=allBridged?money(sum(fundingAmounts)):null,investmentContribution=allBridged?money(sum(investmentAmounts)):null;
 const drivers=[];
 if(periods.length&&consecutive)for(const [key,label] of [['deposits','Bank deposits'],['withdrawals','Bank withdrawals'],['exchanges','Other-account exchanges'],['noncashTransfers','Securities transfers'],['income','Actual income'],['fees','Fees'],['market','Position-value movement']]){
  const ns=periods.map(p=>cents(p.report[key]));
  if(ns.every(x=>x!=null))drivers.push({key,label,amount:money(sum(ns)),basis:'Signed total across supplied periods; components are not approval or verified GL/ownership.'});
 }
 drivers.sort((a,b)=>{const x=abs(cents(a.amount)),y=abs(cents(b.amount));return x>y?-1:x<y?1:byText(a.key,b.key);});
 const statementStatus=statementPassing?'statement-tied':options.financialDisposition?.status==='hold'?'financial-hold':'not-established';
 const holdKnown=options.evidenceReady!==false&&Array.isArray(options.semanticHolds);
 const holds=holdKnown?options.semanticHolds.length:null;
 const executiveNarrative=periods.length?[
  statementPassing?
   periods.length+' supplied statement period(s) tie to their own controls. Reported closing: '+usd(closing)+
   (change===null?'':'; opening-to-closing movement: '+usd(change))+'.':
   'A qualified statement tie is not established for this scope. Displayed balances or equal amounts do not establish accounting verification.',
  (allBridged?'Statement-account funding '+netBoundaryFunding+' USD; calculated investment movement '+investmentContribution+' USD. ':
   drivers.length&&statementPassing?'Largest signed flows: '+drivers.slice(0,2).map(x=>x.label+' '+x.amount+' USD').join('; ')+'. ':'')+
  (holds===null?'Evidence hold status is unavailable.':holds+' required evidence hold(s) remain in the supplied review scope.')+
  ' GL verification and approval are separate.'
 ]:[];
 const actions=[
  ...featuredIssues.filter((x,i,a)=>a.findIndex(y=>y.kind===x.kind)===i).map(x=>x.owner+': '+x.nextStep),
 ];
 issues.sort((a,b)=>rank[a.priority]-rank[b.priority]||Number(Boolean(b.required))-Number(Boolean(a.required))||byText(a.id??'',b.id??''));
 return {
  version:VERSION,policy,executiveNarrative,featuredIssues,issues,actions,relationships,drivers,realizedGain,
  controls:{statementStatus,periods:periods.length,holdCount:holds,scope:'Statement only; no independent GL, accounting authorization, posting or approval.',
   requiredHoldIds:issues.filter(x=>x.required).map(x=>x.id),closing:money(closing),openingToClosing:money(change),netBoundaryFunding,investmentContribution}
 };
}
