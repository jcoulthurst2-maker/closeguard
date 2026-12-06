/** Bounded compare for the independent CloseGuard example only; no GL or posting interface. */
export const SYNTHETIC_LEDGER_SCHEMA='closeguard-synthetic-ledger/1';
const ACCOUNT='CG-DEMO-CASH', PERIOD='2034-05', CURRENCY='USD';
const ROW_LIMIT=1000;
const moneyPattern=/^-?(?:0|[1-9]\d{0,23})\.\d{2}$/;
const rowId=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const documentHash=/^[a-f0-9]{64}$/;
const notice='Synthetic cash comparison only. A match is limited to the supplied example records; it does not verify a real ledger, give assurance, authorize treatment, or post entries.';

function failure(message){throw new Error(message);}
function shape(value,keys,label,optional=[]){
  if(!value||typeof value!=='object'||Array.isArray(value))failure('Invalid '+label+'.');
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null)failure('Invalid '+label+'.');
  if(keys.some(k=>!Object.hasOwn(value,k))||Object.keys(value).some(k=>!keys.includes(k)&&!optional.includes(k)))failure('Unexpected fields in '+label+'.');
}
function scope(value,label){
  if(value.account!==ACCOUNT||value.period!==PERIOD||value.currency!==CURRENCY)failure(label+' must use the fixed synthetic account, period, and USD currency.');
}
function amount(value,label){
  if(typeof value!=='string'||!moneyPattern.test(value)||value==='-0.00')
    failure(label+' must be an exact signed decimal string with two places (no negative zero).');
  return BigInt(value.replace('.',''));
}
function money(cents){
  const sign=cents<0n?'-':'', n=cents<0n?-cents:cents;
  return sign+String(n/100n)+'.'+String(n%100n).padStart(2,'0');
}
function date(value,label){
  if(typeof value!=='string'||!/^2034-05-(?:0[1-9]|[12][0-9]|3[01])$/.test(value))
    failure(label+' needs a valid observed date in the synthetic period.');
  return value;
}
function positiveSafe(x){return Number.isSafeInteger(x)&&x>0;}
function cashRows(value,source){
  if(!Array.isArray(value)||value.length>ROW_LIMIT)failure('Invalid or oversized '+source+' rows (maximum '+ROW_LIMIT+').');
  const ids=new Set(),locators=new Set();
  return Array.from(value,(row,i)=>{
    const label=source+' row '+(i+1);
    const statement=source==='Statement';
    shape(row,statement?['id','date','amount','page','row']:['id','date','amount'],label,statement?['dateStatus']:[]);
    if(typeof row.id!=='string'||!rowId.test(row.id)||ids.has(row.id))failure(label+' has an invalid or duplicate ID.');
    ids.add(row.id);
    const day=date(row.date,label), cents=amount(row.amount,label+' amount');
    if(statement){
      if(Object.hasOwn(row,'dateStatus')&&row.dateStatus!=='observed')failure(label+' must not use an inferred or unknown date.');
      if(!positiveSafe(row.page)||!positiveSafe(row.row))failure(label+' needs a page and source-row locator.');
      const locator=row.page+':'+row.row;
      if(locators.has(locator))failure(label+' repeats a statement source locator.');
      locators.add(locator);
    }
    const evidence={id:row.id,date:day,amount:money(cents),...(statement?{page:row.page,row:row.row}:{})};
    return {evidence,cents,key:day+'|'+money(cents)};
  });
}
function rollforward(input,rows){
  const opening=amount(input.opening,'Opening balance'),closing=amount(input.closing,'Closing balance');
  const activity=rows.reduce((sum,row)=>sum+row.cents,0n);
  return {opening,closing,activity,calculatedClosing:opening+activity,rollforwardDelta:opening+activity-closing};
}
function serialize(totals){return Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,money(v)]));}

export function compareSyntheticLedger(statement,ledger){
  shape(statement,['account','period','currency','sourceSha256','opening','closing','rows'],'statement');
  shape(ledger,['schema','synthetic','account','period','currency','opening','closing','rows'],'ledger');
  if(ledger.schema!==SYNTHETIC_LEDGER_SCHEMA||ledger.synthetic!==true)failure('Select a CloseGuard synthetic ledger; real ledger data is not supported.');
  scope(statement,'Statement');scope(ledger,'Ledger');
  if(typeof statement.sourceSha256!=='string'||!documentHash.test(statement.sourceSha256))failure('The statement source fingerprint is missing.');
  const left=cashRows(statement.rows,'Statement'),right=cashRows(ledger.rows,'Ledger');
  const a=rollforward(statement,left),b=rollforward(ledger,right);
  const delta={opening:a.opening-b.opening,closing:a.closing-b.closing,activity:a.activity-b.activity};
  const groups=new Map();
  for(const [side,rows] of [['statement',left],['ledger',right]])for(const row of rows){
    if(!groups.has(row.key))groups.set(row.key,{statement:[],ledger:[]});
    groups.get(row.key)[side].push(row.evidence);
  }
  const matches=[],unmatched={statement:[],ledger:[]},ambiguous=[];
  for(const group of groups.values()){
    const s=group.statement,l=group.ledger;
    if(s.length===1&&l.length===1)matches.push({statement:s[0],ledger:l[0]});
    else if(!s.length)unmatched.ledger.push(...l);
    else if(!l.length)unmatched.statement.push(...s);
    else ambiguous.push({date:s[0].date,amount:s[0].amount,statement:s,ledger:l});
  }
  const reasons=[];
  if(a.rollforwardDelta)reasons.push('Statement opening plus signed activity does not equal the stated closing cash.');
  if(b.rollforwardDelta)reasons.push('Ledger opening plus signed activity does not equal its stated closing cash.');
  if(delta.opening)reasons.push('Statement and ledger openings differ.');
  if(delta.closing)reasons.push('Statement and ledger closings differ.');
  if(delta.activity)reasons.push('Statement and ledger signed activity totals differ.');
  if(unmatched.statement.length||unmatched.ledger.length)reasons.push('At least one row has no exact same-date, signed-amount counterpart.');
  if(ambiguous.length)reasons.push('Repeated same-date, same-amount rows cannot be assigned one-to-one without independent evidence.');
  return {
    status:reasons.length?'review required':'matched',
    scope:{account:ACCOUNT,period:PERIOD,currency:CURRENCY},
    statement:{sourceSha256:statement.sourceSha256,...serialize(a)},
    ledger:{schema:SYNTHETIC_LEDGER_SCHEMA,synthetic:true,...serialize(b)},
    deltas:serialize(delta),
    matches,unmatched,ambiguous,reasons,notice
  };
}
