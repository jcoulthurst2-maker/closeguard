// Trusted adapter helpers. Never pass deserialized workpapers or notes here as source context.
export const version='cg-reconciliation-facts-v1';
export const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export const month=x=>typeof x==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(x);
export const integer=x=>Number.isSafeInteger(x)&&x>0;
export const ord=(a,b)=>a<b?-1:a>b?1:0;
export const cents=x=>typeof x==='string'&&/^-?\d{1,24}\.\d{2}$/.test(x)?BigInt(x.replace('.','')):null;
export const abs=x=>x<0n?-x:x;
export const check=(condition,message)=>{if(!condition)throw new Error(message);};
export const sourceKey=x=>JSON.stringify([x.document,x.page,x.row,x.digest]);
export const canonical=x=>{
 if(x===null||['string','boolean'].includes(typeof x)||Number.isSafeInteger(x))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort(ord).map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 throw Error('Not a canonical evidence value.');
};
export const digest=async x=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(x))))].map(n=>n.toString(16).padStart(2,'0')).join('');
export function freeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
export function compileFacts(periods,rows,scope,revision){
 const byPeriod=new Map(),byPosition=new Set(),ids=new Set();
 for(const p of periods){
  check(month(p.period)&&!byPeriod.has(p.period)&&sha(p.document)&&integer(p.pages),'Invalid, duplicate or unlocated statement period.');
  byPeriod.set(p.period,p);
 }
 const rs=rows.map(({event:e,source:s})=>{
  check(typeof e.id==='string'&&e.id&&!ids.has(e.id),'Duplicate source event identity.');ids.add(e.id);
  const p=byPeriod.get(e.period),l=s?.locator;
  check(p,'Event outside supplied period scope.');
  const date=typeof e.date==='string'?e.date:null;
  const sourceDate=typeof e.sourceDate==='string'?e.sourceDate:null;
  const amount=cents(e.amount)===null?null:e.amount,cash=cents(e.cash)===null?null:e.cash;
  const quantity=e.quantity??null,price=e.price??null;
  const bound=Boolean(l&&s.version==='cg-source-facts-v3'&&s.structuredActivity===true&&s.lifecycle==='source-reported'&&
   ['fidelity-pdf','synthetic-pdf'].includes(s.sourceKind)&&typeof s.sourceText==='string'&&s.sourceText===e.evidenceText&&s.eventId===e.id&&s.period===e.period&&p.document===l.documentSha256&&
   l.page===e.page&&l.row===e.sourceRow&&l.rowSha256===e.rowHash&&sha(e.rowHash)&&integer(l.page)&&l.page<=p.pages&&integer(l.row)&&
   s.category===e.sourceCategory&&s.description===e.description&&
   s.amount===amount&&s.cash===cash&&(s.quantity??null)===quantity&&(s.price??null)===price&&s.date===date&&s.dateStatus===e.dateStatus&&s.sourceDate===sourceDate);
  const ref=bound?{period:p.period,document:p.document,page:l.page,row:l.row,digest:l.rowSha256}:null;
  if(ref){const k=canonical([ref.document,ref.page,ref.row]);check(!byPosition.has(k),'Source position reused for multiple events.');byPosition.add(k);}
  return {id:'activity:'+e.id,eventId:e.id,type:e.sourceCategory,scope,period:p.period,inputRevision:revision,date,dateStatus:bound?(e.dateStatus??'unknown'):'unknown',observedDate:bound&&e.dateStatus==='observed'?date:null,
   sourceDate,values:{amount,cash,quantity,price,currency:scope.currency,quantityUnit:quantity===null?null:'shares-or-fund-units'},
   statementText:bound?s.sourceText:null,description:bound?s.description:null,
   context:bound?{account:s.accountIdentity??null,accountStatus:s.accountIdentityStatus??null,
    reference:s.transactionReference??null,referenceBasis:s.transactionReferenceBasis??null,security:s.securityIdentifier??null}:null,
   status:bound?'reported':l?'conflicted':'unknown',sourceRefs:ref?[ref]:[],calculationRefs:[]};
 });
 return freeze(rs.sort((a,b)=>ord(a.period,b.period)||ord(a.id,b.id)));
}
