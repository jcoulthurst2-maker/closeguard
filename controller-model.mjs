/** Statement-only Controller read model. Does not change or approve the financial engine. */
const CATS=['deposit','withdrawal','exchange','dividend','interest','fee','internal_trade','noncash_transfer','equity_sale'];
const dayOk=(d,p)=>typeof d==='string'&&d.startsWith(p+'-')&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const zero=()=>Object.fromEntries(CATS.map(k=>[k,0n]));
const cents=x=>{
 if(x===null||x===undefined)return null;
 if(typeof x!=='string'&&typeof x!=='number')return null;
 const m=/^(-?)(\d{1,18})(?:\.(\d{1,2}))?$/.exec(String(x));
 return m?(m[1]?-1n:1n)*BigInt(m[2]+(m[3]??'').padEnd(2,'0')):null;
};
const money=x=>x===null||x===undefined?null:(x<0n?'-':'')+String((x<0n?-x:x)/100n)+'.'+String((x<0n?-x:x)%100n).padStart(2,'0');
const delta=(a,b)=>a==null||b==null?null:a-b;
const sum=(...xs)=>xs.some(x=>x==null)?null:xs.reduce((a,b)=>a+b,0n);
const shortText=(value,max)=>typeof value==='string'?value.slice(0,max):null;
const locator=value=>{
 if(Number.isSafeInteger(value)&&value>0)return value;
 if(typeof value==='string'&&/^\d{1,7}$/.test(value)&&Number(value)>0)return value;
 return null;
};
const rowEvidence=(e,source='Activity detail')=>({page:locator(e?.page),row:locator(e?.sourceRow??e?.row),hash:shortText(e?.rowHash??e?.hash,128),text:shortText(e?.evidenceText??e?.text,4000),source});
const hasLocator=e=>{const x=rowEvidence(e);return x.page!=null||x.row!=null||x.hash||x.text;};
const extraEvidence=x=>x&&typeof x==='object'&&!Array.isArray(x)&&hasLocator(x);
const prevMonth=(p)=>{const [y,m]=p.split('-').map(Number);return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0')};
const onMoney=(x)=>x==null?'not supplied':money(x)+' USD';
function namedValues(o){return Object.fromEntries(Object.entries(o??{}).map(([k,v])=>[k,money(cents(v))]))}

// Accept only the separately qualified in-memory PDF sidecar. The Controller
// never recovers these observations from a packet, a backup, or a note.
export function buildSupplementalEvidence(coverage, selectedPeriods) {
 const rows=[];
 for(const doc of coverage?.documents??[]) {
  if(selectedPeriods&&!selectedPeriods.has(doc.period))continue;
  for(const page of doc.pages)for(const row of page.rows)for(const check of row.checks??[]) {
   for(const [i,observed] of check.observedExact.entries()) {
    const span=check.spans[i], unit=check.units[i];
    rows.push({period:doc.period, inputIndex:doc.inputIndex, page:page.page, row:row.row,
     documentSha256:doc.documentSha256, rowSha256:row.rowSha256, scope:check.scope,
     subject:check.subjects?.[i]??null, mode:check.mode??null,
     observed, expected:check.expectedExact[i], unit,
     disposition:check.disposition??'matched', start:span.start, end:span.end,
     excerpt:row.sourceText.slice(span.start,span.end)});
   }
  }
 }
 return rows;
}

const observationLabels={opening:'Beginning Account Value',closing:'Ending Account Value',
 additions:'Additions',subtractions:'Subtractions',deposit:'Deposits',withdrawal:'Withdrawals',exchange:'Exchanges In',
 noncashIn:'Securities Transferred In',noncashOut:'Transfers Between Fidelity Accounts',
 summaryFees:'Transaction Costs, Fees & Charges',investment:'Change in Investment Value',dividend:'Dividends',interest:'Interest'};
export function buildFinancialObservationRows(record,selectedPeriods){
 const rows=[];
 for(const doc of record?.documents??[]){
   if(selectedPeriods&&!selectedPeriods.has(doc.period))continue;
   for(const family of ['primary','supplemental'])for(const [key,columns] of Object.entries(doc[family]??{}))
     for(const [column,o] of Object.entries(columns)){
       rows.push({period:doc.period,inputIndex:doc.inputIndex,documentSha256:doc.documentSha256,
        family,key,field:family==='primary'?observationLabels[key]??key:key,column,state:o.state,sourceValue:o.sourceValue,
        established:o.established,locations:o.locations});
     }
 }
 return rows;
}

export function exactControlDisplay(value,unit) {
 if(value===null)return ['Not established', ''];
 const base=/^(.*) × 10\^(\d)$/u.exec(unit);
 if(!base||!/^[-+]?\d+$/.test(value))return [value,unit];
 const precision=Number(base[2]), sign=value.startsWith('-')?'-':value.startsWith('+')?'+':'';
 if(!precision)return [value,base[1]];
 const raw=value.replace(/^[-+]/,'').padStart(precision+1,'0'), fraction=raw.slice(-precision);
 const trimmed=fraction.replace(/0+$/,'').padEnd(base[1]==='USD'?2:0,'0');
 return [sign+raw.slice(0,-precision)+(trimmed?'.'+trimmed:''),base[1]];
}
/**
 * One loaded-dataset validation disposition. The direct-PDF disposition is
 * bound by the intake sidecar, not by any property of imported JSON.
 * Arithmetic match and accounting authority remain independent.
 */
export function buildFinancialValidation({sourceMode=null,sourceDisposition=null,studioPass=null,controllerPass=null}={}){
 const sourceStatus=sourceDisposition?.version==='cg-financial-disposition-v1' &&
    ['pass','hold'].includes(sourceDisposition.status)?sourceDisposition.status:'not-qualified';
 const arithmeticTied=studioPass===true&&controllerPass===true;
 const status=sourceStatus==='hold'||studioPass===false||controllerPass===false?'hold':
   !arithmeticTied?'unavailable':sourceStatus==='pass'?'pass':'unverified-source';
 const basis=sourceStatus==='not-qualified'?'structured-data':
   sourceMode==='synthetic-pdf'?'synthetic-pdf':'fidelity-pdf';
 const messages={
   hold:'At least one financial or source control did not match.',
   unavailable:'Financial validation is not available for this dataset.',
   'unverified-source':'Arithmetic matches the supplied figures; the original source PDF was not qualified.',
   pass:basis==='synthetic-pdf'?'Synthetic example only. The example PDF controls match.':'Supported financial and source controls match the loaded PDFs.'
 };
 const issues=status==='hold'?[...(sourceDisposition?.issues??[]),
   ...(studioPass===false?['The Studio arithmetic checks did not pass.']:[]),
   ...(controllerPass===false?['The Controller financial checks did not pass.']:[])]:[];
 return Object.freeze({version:'cg-financial-disposition-v1',status,basis,sourceStatus,arithmeticTied,
   summary:messages[status],issues:Object.freeze(issues)});
}
export function buildCloseModel(packet,effectiveEvents=packet?.events,canValidate=true, sourceMode=null){
 const statements=Array.isArray(packet?.controls)?packet.controls:[];
 const original=Array.isArray(packet?.events)?packet.events:[];
 const applied=Array.isArray(effectiveEvents)?effectiveEvents:original;
 const originalById=new Map(original.map(e=>[e.id,e]));
 const ordered=[...statements].sort((a,b)=>String(a.period).localeCompare(String(b.period)));
 const periods=[],exceptions=[],hashes=new Set();
 // sourceMode is a runtime admission supplied by the PDF wrapper, never read
 // from input. JSON dates, locators, source names and hashes are as supplied.
 const direct=sourceMode==='fidelity-pdf'||sourceMode==='synthetic-pdf';
 const sourceKind=sourceMode==='fidelity-pdf'?'Source loaded from Fidelity PDFs':sourceMode==='synthetic-pdf'?'Source loaded from a synthetic example PDF; no custodian records verified':'Structured data only (loaded or imported JSON); figures and locators are as supplied and not independently PDF-verified';
 const evidence=(e,source='Activity detail')=>rowEvidence(e,direct?source:source+' (as supplied; not PDF-verified)');
 const listed=(e,source)=>hasLocator(e)?[evidence(e,source)]:[];
 let prior=null;
 function emit(list,period,kind,details){
  const id=kind+':'+(period??'scope')+(details.key==null?'':':'+details.key);
  const item={id,period,kind,status:'open',blocking:false,fact:'',inference:'',proposedTreatment:'',question:'',nextStep:'',evidence:[],eventId:null,...details};
  delete item.key;list.push(item);if(list!==exceptions)exceptions.push(item);return item;
 }
 for(const c of ordered){
  const period=c.period, local=[], raw=applied.filter(e=>e.period===period), src=original.filter(e=>e.period===period);
  const a=zero(),transactionDays=new Map(),cashDays=new Map(),counts=new Map();
  const rowGross={depositsPositive:0n,depositsNegative:0n,withdrawalsNegative:0n,withdrawalsPositive:0n,noncashIn:0n,noncashOut:0n,fundPurchases:0n,fundRedemptions:0n};
  let complete=true;
  const source={name:c.sourceName??null,hash:c.sourceHash??null,pages:c.pages??null,reportedCount:c.count??null,observedCount:src.length,provenance:typeof c.controlProvenance==='string'?c.controlProvenance:null,scope:sourceKind,reportedSummary:namedValues(c.monthly),reportedYTD:namedValues(c.ytd),packetGross:namedValues(c.gross),packetCategories:namedValues(c.categories),countBasis:'Packet expectation; may be derived from parsed activity, not a statement-reported total.'};
  const events=raw.map(e=>{
   const o=originalById.get(e.id)??e,amount=cents(e.amount),cash=cents(e.cash),validCategory=CATS.includes(e.category);
   if(amount==null||cash==null||!validCategory||!dayOk(e.date,period))complete=false;
   if(validCategory&&amount!=null){
    a[e.category]+=amount;
    if(e.category==='deposit')rowGross[amount>=0n?'depositsPositive':'depositsNegative']+=amount;
    if(e.category==='withdrawal')rowGross[amount<0n?'withdrawalsNegative':'withdrawalsPositive']+=amount;
    if(e.category==='noncash_transfer')rowGross[amount>0n?'noncashIn':'noncashOut']+=amount;
    if(e.category==='internal_trade')rowGross[amount<0n?'fundPurchases':'fundRedemptions']+=amount;
   }
   if(cash!==null&&dayOk(e.date,period)&&e.category!=='noncash_transfer')transactionDays.set(e.date,(transactionDays.get(e.date)??0n)+cash);
   counts.set(e.id,(counts.get(e.id)??0)+1);
   const values=Array.isArray(o.valueEvidence)?o.valueEvidence.slice(0,64).filter(extraEvidence):[];
   const settlement=extraEvidence(o.settlementEvidence)?o.settlementEvidence:null;
   const reportSource=[...listed(o),...values.map(v=>evidence(v,'Valuation continuation')),...(settlement?[evidence(settlement,'Separate core settlement evidence')]:[])];
   let treatment='Retain signed movement as recorded; confirm entity/GL mapping separately.';
   if(e.category==='internal_trade')treatment='Internal cash-to-fund sweep; include in cash and fund holdings, not in external funding.';
   if(e.category==='exchange')treatment='Crosses this statement-account boundary; ownership and entity-level nature are not established.';
   if(e.category==='equity_sale')treatment='Converts an existing security to cash; proceeds are not external funding or additive historical gain.';
   if(e.category==='noncash_transfer')treatment='Use observed transfer valuation for the account roll-forward; no cash effect and no approved entity-level entry.';
   return {id:e.id,period:e.period,date:e.date,sourceDate:o.sourceDate??null,dateStatus:o.dateStatus??null,page:o.page??null,sourceRow:o.sourceRow??null,rowHash:o.rowHash??null,category:e.category,amount:money(amount),cash:money(cash),description:e.description??'',quantity:e.quantity??null,price:e.price??null,reference:e.reference??null,hybrid:typeof e.hybrid==='string'?e.hybrid:null,reasons:Array.isArray(e.reasons)?e.reasons.filter(x=>typeof x==='string'):[],classification:e.category,sourceCategory:o.category,evidence:reportSource,treatment};
  });
  const opening=cents(c.opening),closing=cents(c.closing),cashOpen=cents(c.cashOpen),cashClose=cents(c.cashClose),fundOpen=cents(c.fundOpen),fundClose=cents(c.fundClose),reportedInvestment=cents(c.investment);
  const get=k=>complete?a[k]:null,income=sum(get('dividend'),get('interest')),market=delta(get('equity_sale'),get('noncash_transfer')),transfers=sum(get('exchange'),get('noncash_transfer')),calculatedInvestment=sum(income,get('fee'),market);
  const calculated=sum(opening,get('deposit'),get('withdrawal'),transfers,calculatedInvestment),variance=delta(calculated,closing),investmentVariance=delta(calculatedInvestment,reportedInvestment);
  const calculatedCash=sum(cashOpen,...events.map(e=>cents(e.cash))),calculatedFund=delta(fundOpen,get('internal_trade'));
  const reportedIncome=sum(cents(c.monthly?.dividend),cents(c.monthly?.interest));
  const reportedTransfers=sum(cents(c.monthly?.exchange),cents(c.monthly?.noncashIn),cents(c.monthly?.noncashOut));
  const comps=[
   ['opening','Opening account value',opening,opening,'Statement opening is the calculation starting point, not independently substantiated.'],
   ['deposit','Bank deposits, signed net',cents(c.monthly?.deposit),get('deposit'),'Statement monthly summary vs activity detail.'],
   ['withdrawal','Bank withdrawals, signed net',cents(c.monthly?.withdrawal),get('withdrawal'),'Statement monthly summary vs activity detail.'],
   ['exchange','Other brokerage account exchanges',cents(c.monthly?.exchange),get('exchange'),'Other-account ownership and entity scope are unproven.'],
   ['noncash-in','Securities received',cents(c.monthly?.noncashIn),complete?rowGross.noncashIn:null,'Signed statement-account valuation, not cash.'],
   ['noncash-out','Securities transferred out',cents(c.monthly?.noncashOut),complete?rowGross.noncashOut:null,'Signed statement-account valuation, not cash.'],
   ['dividend','Dividends',cents(c.monthly?.dividend),get('dividend'),'Actual paid dividend activity, not estimated income.'],
   ['interest','Interest',cents(c.monthly?.interest),get('interest'),'Actual paid interest, not quoted yield.'],
   ['fees','Detail fees',null,get('fee'),'Calculated from fee activity; summary fees can differ in scope and are not used as the control here.'],
   ['market','Position-value movement',null,market,'Sale proceeds less net noncash transfer valuation, for the supported position that ends flat; no difference plug.'],
   ['investment','Change in investment value',reportedInvestment,calculatedInvestment,'Reported change includes actual income, signed fees and the independently calculated position-value movement.'],
   ['closing','Closing account value',closing,calculated,'Statement closing control versus separate signed activity calculation.'],
   ['cash','Closing core cash',cashClose,calculatedCash,'Reported core holding versus opening plus activity cash effects.'],
   ['fund','Closing money-market holding',fundClose,calculatedFund,'Reported fund holding versus opening less signed internal trades.']
  ];
  const components=comps.map(([key,label,reported,calc,provenance])=>({key,label,reported:money(reported),calculated:money(calc),variance:key==='opening'?null:money(delta(calc,reported)),provenance}));
  const report=Object.fromEntries(Object.entries({opening,deposits:get('deposit'),withdrawals:get('withdrawal'),income,dividends:get('dividend'),interest:get('interest'),transfers,exchanges:get('exchange'),noncashTransfers:get('noncash_transfer'),fees:get('fee'),market,sweeps:get('internal_trade'),closing,calculated,variance,reportedIncome,reportedTransfers,reportedInvestment,calculatedInvestment,investmentVariance,cashOpen,cashClose,fundOpen,fundClose,calculatedCash,calculatedFund,cashVariance:delta(calculatedCash,cashClose),fundVariance:delta(calculatedFund,fundClose),reportedFeesSummary:cents(c.monthly?.summaryFees),closingCompositionVariance:delta(sum(cashClose,fundClose),closing),openingCompositionVariance:delta(sum(cashOpen,fundOpen),opening),netExternal:sum(get('deposit'),get('withdrawal'),transfers),equitySale:get('equity_sale')}).map(([k,n])=>[k,money(n)]));
  report.gross=Object.fromEntries(Object.entries(rowGross).map(([k,n])=>[k,complete?money(n):null]));report.components=components;
  let running=cashOpen,lastCoreDate='',invalidCore=!Array.isArray(c.core);
  const core=Array.isArray(c.core)?c.core.map((r,i)=>{
    const movement=cents(r.change),reported=cents(r.balance);running=sum(running,movement);
    if(!dayOk(r.date,period)||r.date<lastCoreDate||movement==null||reported==null)invalidCore=true;lastCoreDate=r.date;
    const gap=delta(running,reported);if(movement!=null&&dayOk(r.date,period))cashDays.set(r.date,(cashDays.get(r.date)??0n)+movement);
    return {index:i+1,date:r.date,change:money(movement),reported:money(reported),balance:money(reported),calculated:money(running),variance:money(gap),page:r.page??null,sourceRow:r.sourceRow??null,evidence:listed(r,'Reported core cash detail')};
  }):[];
  const daily=[...new Set([...transactionDays.keys(),...cashDays.keys()])].sort().map(date=>{
    const activity=transactionDays.get(date)??0n,coreMove=cashDays.get(date)??0n;
    return {date,activity:money(activity),cash:money(activity),core:money(coreMove),variance:money(activity-coreMove),evidence:core.filter(r=>r.date===date).flatMap(r=>r.evidence)};
  });
  // The qualified Fidelity parser explicitly reads page 2. The synthetic
  // parser can read controls on multiple pages, so it cannot claim that page.
  const summaryPage=sourceMode==='fidelity-pdf'?2:null;
  const sourceEvidence=[{page:summaryPage,row:null,hash:source.hash,text:null,source:direct?'Statement summary / source document; exact field row not retained':'Statement summary reference as supplied; summary page not established'}];
  const jan=period.endsWith('-01'),sameYear=prior?.period?.slice(0,4)===period.slice(0,4);
  source.ytdComparisons=jan||sameYear?Object.entries(c.monthly??{}).map(([key,val])=>{
    const current=cents(c.ytd?.[key]),previous=jan?0n:cents(prior?.source?.reportedYTD?.[key]);
    const movement=delta(current,previous),reportedMonthly=cents(val);
    return {key,reportedMonthly:money(reportedMonthly),ytdMovement:money(movement),variance:money(delta(movement,reportedMonthly))};
  }):[];
  const expectedCategoryVariance=Object.entries(c.categories??{}).some(([k,v])=>CATS.includes(k)&&delta(get(k),cents(v))!=null&&delta(get(k),cents(v))!==0n);
  const duplicateSource=!!source.hash&&hashes.has(source.hash);
  if(source.hash)hashes.add(source.hash);
  const inputCount=c.count;
  if(duplicateSource||!complete||!Number.isInteger(inputCount)||inputCount!==raw.length||src.length!==raw.length||[...counts.values()].some(n=>n!==1)){
   emit(local,period,'incomplete-activity',{blocking:true,fact:'Activity is missing, duplicated, malformed, or does not match the packet count.',inference:'A zero ending difference cannot settle incomplete source activity.',proposedTreatment:'Do not claim a period tie or issue a clean close schedule.',question:'Which source rows are missing or duplicated compared with the original statement?',nextStep:'Re-open the source PDF and reconcile the signed detail line by line.',evidence:sourceEvidence});
  }
  if(prior){
   if(prior.period!==prevMonth(period)||[opening,cashOpen,fundOpen].some((x,i)=>x!==cents(prior.report[['closing','cashClose','fundClose'][i]]))){
    emit(local,period,'continuity',{blocking:true,fact:'The immediately preceding month or its account/cash/fund closing control does not match this opening.',inference:'There may be a missing, duplicate or unrelated period.',proposedTreatment:'Leave continuity unresolved regardless of monthly activity tie.',question:'Do the original prior close and current opening refer to the same account and consecutive periods?',nextStep:'Obtain the intervening or corrected official statement.',evidence:sourceEvidence});
   }
  }else{
   emit(local,period,'opening-evidence',{fact:'The first supplied statement opens at '+onMoney(opening)+'. No prior statement was imported.',inference:'The opening cash/fund split may be inferred from the first core running balance and total opening; no independent prior close is available.',proposedTreatment:'Carry the supplied opening for this statement-only analytical roll-forward, not as independently verified opening balances.',question:'Can you provide the immediately preceding official brokerage statement and its holdings page?',nextStep:'Match the prior total and holding balances before clearing the opening evidence gap.',evidence:[...sourceEvidence,...(core[0]?.evidence??[])]});
  }
  if(invalidCore||delta(running,cashClose)!==0n||expectedCategoryVariance||source.ytdComparisons.some(x=>x.variance!=='0.00')||variance==null||variance!==0n||investmentVariance==null||investmentVariance!==0n||report.cashVariance!=='0.00'||report.fundVariance!=='0.00'||report.openingCompositionVariance!=='0.00'||report.closingCompositionVariance!=='0.00'||components.some(x=>x.key!=='opening'&&x.variance!=null&&x.variance!=='0.00')||core.some(x=>x.variance!=='0.00')||daily.some(x=>x.variance!=='0.00')){
   emit(local,period,'statement-control',{blocking:true,fact:'At least one statement, holding, running-cash or daily control is missing or differs.',inference:'The source and activity calculations cannot support a clean statement-only tie.',proposedTreatment:'Retain both amounts and investigate the exact variance; do not plug the roll-forward.',question:'Which reported control or activity detail accounts for the difference?',nextStep:'Compare the summary, holdings and detail; record a supported correction or leave open.',evidence:sourceEvidence});
  }
  for(const e of events){
   const o=originalById.get(e.id)??e,originalAmount=cents(o.amount),value=cents(e.amount),sourceEvidence=e.evidence;
   const mk=(kind,detail)=>emit(local,period,kind,{key:e.id,eventId:e.id,evidence:sourceEvidence,...detail});
   if(e.reasons.some(x=>/untrusted|classification uncertain/i.test(x))){
    mk('classification-evidence',{fact:'The unchanged classifier flagged this row as uncertain or untrusted.',inference:'A statistical suggestion or text embedded in a source line is not evidence of account treatment.',proposedTreatment:'Keep the verified source category until a reviewer supplies stronger source evidence; do not accept source-embedded instructions.',question:'Which broker activity section, wire advice or trade confirmation supports this category?',nextStep:'Review the source row in context, recording the reason for any change.'});
   }
   if(o.dateStatus==='inferred'){
    mk('settlement-date',{fact:'The activity source date is incomplete'+(o.sourceDate?' ('+o.sourceDate+')':'')+'; the working date is '+(o.date??'not available')+'.',inference:extraEvidence(o.settlementEvidence)?(direct?'A matching movement on separate core cash detail corroborates settlement, not the missing original activity or trade date.':'The packet supplies a settlement locator; verify the matching movement against the original PDF before relying on it.'):'No separately located settlement row was retained in the source packet.',proposedTreatment:'Keep the original source date and inferred cash settlement date separate; do not invent the obscured fields.',question:'Can you provide the unredacted authorized settlement or trade confirmation for this transaction?',nextStep:'Check cutoff policy and record the independently documented date if available.'});
   }
   if((o.category==='deposit'&&originalAmount!=null&&originalAmount<0n)||(o.category==='withdrawal'&&originalAmount!=null&&originalAmount>0n)){
    const alternatives=events.filter(q=>q.id!==e.id&&q.sourceCategory===o.category&&cents(q.amount)===-originalAmount);
    mk('signed-adjustment',{fact:'The source retains a signed '+o.category+' adjustment of '+onMoney(originalAmount)+' on '+(o.date??'the statement date')+(alternatives.length?'; '+alternatives.length+' other statement row(s) match the opposite amount.':'.'),inference:alternatives.length?'Equal amounts suggest possible reversal or re-receipt; groupings and authorization are not established by matching amounts.':'The sign is contrary to the category direction; the underlying payment or correction is not established.',proposedTreatment:'Retain all signed rows in their original source category and keep gross and net amounts visible.',question:'Which bank payment ID or custody confirmation links this adjustment to its original movement?',nextStep:'Request exact matched references and approval; do not suppress any candidate row.',evidence:[...sourceEvidence,...alternatives.flatMap(q=>q.evidence)]});
   }
   if(o.category==='noncash_transfer'||o.category==='equity_sale'){
    mk('security-treatment',{fact:'The statement records '+o.category.replaceAll('_',' ')+' of '+onMoney(originalAmount)+' with cash effect '+onMoney(cents(o.cash))+(o.quantity!=null&&o.price!=null?' and quantity × price '+o.quantity+' × '+o.price: '')+'.',inference:'The supported account-level valuation can reconcile, but entity carrying value, beneficial ownership and realized-vs-unrealized treatment are not established.',proposedTreatment:'Use transfer valuation and disposition proceeds for the statement-only roll-forward; do not add historical/tax gain separately or draft a client entry from this alone.',question:o.category==='equity_sale'?'Can you provide trade confirmation and carrying-value support for this disposal?':'Can you provide the custody transfer confirmation and prove ownership of the other account?',nextStep:'Match custody/trade evidence to the counterparty and refer chart-of-accounts and policy treatment to the Controller.'});
   }
   if(o.category==='exchange'&&originalAmount!=null&&(originalAmount<0n?-originalAmount:originalAmount)>=100000000n){
    mk('large-account-transfer',{fact:'The activity records a signed other-account exchange of '+onMoney(originalAmount)+' ('+(originalAmount<0n?'outflow':'inflow')+').',inference:'The illustrative amount threshold flags evidence follow-up, not client materiality. It may be a same-entity transfer; amount and wording do not prove ownership or authorization.',proposedTreatment:'Keep it as an account-boundary movement; do not label it as revenue or a contribution.',question:'Who legally owns the '+(originalAmount<0n?'receiving':'sending')+' brokerage account for this movement?',nextStep:'Obtain the other account statement and match the exact transfer or custody reference.'});
   }
   if(o.category!=='exchange'&&o.category!=='internal_trade'&&o.category!=='equity_sale'&&o.category!=='noncash_transfer'&&value!=null&&(value<0n?-value:value)>=100000000n&&!(o.category==='deposit'&&value<0n)&&!(o.category==='withdrawal'&&value>0n)){
    mk('large-cash-movement',{fact:'The activity detail records '+o.category+' of '+onMoney(value)+'.',inference:'The illustrative amount threshold flags business authorization review, not a financial misstatement.',proposedTreatment:'Keep the signed source amount while approval evidence remains open.',question:'Which bank wire confirmation and authorization correspond to this movement?',nextStep:'Match the amount and reference to approved payment records.'});
   }
  }
  if(!canValidate)emit(local,period,'validation-not-cleared',{blocking:true,fact:'The unchanged Studio engine did not provide a passing result.',inference:'A displayed comparison is analytical only and cannot supersede the financial-engine result.',proposedTreatment:'Do not mark the period tied or export a clean Controller schedule.',question:'Which original validator exception is preventing a tie?',nextStep:'Open the validator evidence and resolve or document its exact exception.'});
  const controlsPass=canValidate&&local.every(x=>!x.blocking);
  const p={period,report,events,core,daily,source,exceptions:local,controlsPass,completeness:{expected:Number.isInteger(inputCount)?inputCount:null,observed:src.length,effective:events.length,pass:!duplicateSource&&complete&&Number.isInteger(inputCount)&&src.length===inputCount&&events.length===inputCount&&[...counts.values()].every(n=>n===1)}};
  periods.push(p);prior=p;
 }
 const global=(k,d)=>emit(exceptions,null,k,d);
 if(periods.length){
  global('statement-scope',{fact:sourceKind+'. No independent GL, bank/custody confirmation or accounting policy is in the input.',inference:'A tie shows agreement to supplied statement controls only, not a GAAP conclusion, GL substantiation, payment authorization or Controller approval.',proposedTreatment:'Keep GL/accounting-policy disposition open; do not post or claim client approval.',question:'Can the Controller provide the independently sourced GL extract and the approved accounting policy for this account?',nextStep:'Reconcile the separate GL to the statement and request explicit approval outside this analysis.'});
  global('account-identity',{fact:'Matching statements to one authorized account depends on operator confirmation.',inference:'Redaction or matching balances cannot authenticate account identity or detect all same-net omissions.',proposedTreatment:'Retain original source references and maintain a statement-only scope.',question:'Can the authorized custodian confirm these documents relate to the same account?',nextStep:'Match official account records without attempting to undo redaction.'});
 }
 const controlsPass=!!periods.length&&canValidate&&periods.every(p=>p.controlsPass);
 return {periods,exceptions,controlsPass,sourceKind,validationEnabled:!!canValidate,eventCount:periods.reduce((n,p)=>n+p.events.length,0),scope:'Statement-only; no GL tie, posting or Controller approval.'};
}
