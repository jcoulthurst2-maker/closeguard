import {abs,canonical,cents,check,freeze,ord,sourceKey} from './reconciliation-facts.mjs';
import {contextualAccounting} from './reconciliation-accounting.mjs';
const uniq=vs=>[...new Set(vs)].sort(ord);
const dateRole='Brokerage / investment operations';
export const AUTHORITY='Local review only. No external request, hold clearance, GL verification, posting or approval.';
export const defaultPolicy=freeze({version:'cg-investigation-policy-v1',materialAmount:'1000000.00',relativePriorityBps:null});
const controls=new Set(['control failure','statement-control','incomplete-activity','continuity','validation-not-cleared']);
const role={
 'opening-evidence':'Controller','account-identity':'Controller','statement-scope':'Controller','settlement-date':dateRole,
 'security-treatment':'Investment accounting','signed-adjustment':'Treasury','large-cash-movement':'Treasury','large-account-transfer':'Treasury'
};
const questionByType={
 deposit:'Can the bank confirmation establish the receiving credit and original payment reference?',
 withdrawal:'Can the bank and remittance records establish the debit and intended recipient?',
 exchange:'Can both account statements establish the legs and legal account scope?',
 equity_sale:'Can the executed trade and settlement confirmation establish the sale details?',
 noncash_transfer:'Can the custody confirmation establish the delivery, direction and number of shares?',
 fee:'Can the original posted fee and any rebate, refund or reversal be confirmed?',
 interest:'Can the custodian show the actual posted interest rather than an accrual?',
 dividend:'Can the issuer distribution and posted cash be confirmed separately from any reinvestment?',
 internal_trade:'Can the sweep record confirm cash direction, quantity and purchase or redemption?'
};
// A reported sign and source label can contradict one another. Ask the
// counterparty to establish direction; never pick a leg or infer a reversal.
function signedCashQuestion(f,codes){
 if(!codes.includes('DIRECTION_CONFLICT')||f?.status!=='reported'||!['deposit','withdrawal'].includes(f.type))return null;
 const signed=cents(f.values.cash);
 if(signed===null||signed===0n||(signed>0n)===(f.type==='deposit'))return null;
 const label=f.type==='deposit'?'deposit':'withdrawal', sign=signed<0n?'negative':'positive';
 const statementLeg=signed<0n?'debit':'credit', other=signed<0n?'credit':'debit';
 return {
  question:'Why does this '+label+' show a '+sign+' cash effect?',
  interpretation:'The statement labels the row as a '+label+', but its signed cash effect is '+sign+'. The sign does not establish a reversal or identify the counterparty.',
  requests:[
   'Obtain the custodian posting or adjustment record and the original payment reference.',
   'Ask the bank to confirm the signed '+statementLeg+' and its matching '+other+' on the other account, or explain why no matching entry exists.',
   'If the records show an adjustment or reversal, obtain the original entry and its authorization. Otherwise, keep the transaction relationship unresolved.'
  ]
 };
}
export function makeObligations({queue,holds,facts,notes,scope,sop=null,documentByPeriod}){
 const found=new Map(facts.map(x=>[x.eventId,x])), ids=new Set(), expected=new Map();
 for(const h of holds){
  const id='semantic-hold:'+h.period+':'+h.eventId;
  check(!expected.has(id),'Duplicate authoritative hold.');expected.set(id,h);
 }
 const os=[];
 for(const e of queue){
  check(typeof e.id==='string'&&e.id&&!ids.has(e.id),'Duplicate or missing obligation ID.');ids.add(e.id);
  const h=expected.get(e.id), f=found.get(e.eventId), control=controls.has(e.kind);
  if(e.semantic)check(h,'Queue contains an unrecognized required hold.');
  const reason=h?.evidence?.reasons??[], kinds=uniq(reason.map(x=>x.code)), onlyDate=kinds.length===1&&kinds[0]==='PERIOD_EVIDENCE_REQUIRED';
  const accountScope=kinds.some(x=>x==='BATCH_ACCOUNT_IDENTITY'||x==='BATCH_ACCOUNT_CONFLICT');
  const followUpRole=h?(sop?.role??(accountScope?'Controller':onlyDate?dateRole:'Close preparer')):(role[e.kind]??'Controller');
  const requiredPredicates=h?uniq(reason.map(x=>x.request).filter(Boolean)):[e.question||e.nextStep||'Locate the source figure and document the difference.'];
  const conflict=accountScope||kinds.some(k=>['CASH_EFFECT_CONFLICT','SOURCE_CONTEXT_CONFLICT','SOURCE_UNVERIFIED'].includes(k))?null:signedCashQuestion(f,kinds);
  const predicates=conflict?conflict.requests:requiredPredicates;
  const isEvidenceOpen=Boolean(h||e.blocking);
  const proposal=accountScope?'Can the custodian establish the legal account scope and expected statements?':onlyDate?'Can the custodian establish the actual posted dates for the listed activity?':
    h?(conflict?.question??(e.question&&kinds.some(x=>x.includes('CONFLICT'))?predicates.join(' '):questionByType[f?.type]??predicates.join(' '))):
      (e.question||e.nextStep||'What source evidence resolves this difference?');
  const c=e.evidence??[];
  const supporting=c.filter(x=>Number.isSafeInteger(x.page)&&x.page>0&&Number.isSafeInteger(x.row)&&x.row>0&&/^[0-9a-f]{64}$/.test(x.hash??'')&&documentByPeriod[e.period])
    .map(x=>({period:e.period,document:documentByPeriod[e.period],page:x.page,row:x.row,digest:x.hash}));
  // Related-row hints may come from different periods. Only use the row's
  // admitted position as exact provenance unless the adapter can resolve it.
  const sourceRefs=f?.sourceRefs?.length?f.sourceRefs:supporting.filter(x=>f?.sourceRefs.some(y=>sourceKey(x)===sourceKey(y)));
  const verifiedScope=f?.status==='reported'&&f.context?.accountStatus==='masked-source-token'&&f.context.account===scope.account&&sourceRefs.length;
  const signed=cents(f?.values.amount);
  const direction=signed===null||signed===0n?null:signed<0n?'out':'in';
  // A missing same-type batch report can be requested once for many exact
  // posted rows. This is a document request, not transaction linkage or proof.
  const family={
   internal_trade:'custodian-core-fund-activity-report',
   noncash_transfer:'custodian-delivery-activity-report',
   equity_sale:'custodian-executed-trades-and-settlement-report'
  };
  const recurring=verifiedScope&&kinds.length===1&&kinds[0]==='POSITIVE_EVIDENCE_REQUIRED'&&
   direction&&f.observedDate&&Object.hasOwn(family,f.type)&&f.values.quantity!==null;
  const sharedEvidence=verifiedScope&&onlyDate?{type:'custodian-posted-date-report',account:f.context.account}:
   recurring?{type:family[f.type],account:f.context.account,direction}:null;
  const accounting=contextualAccounting({fact:f,codes:kinds,question:proposal,requiredPredicates,reasons:reason,requests:predicates,
   signedConflict:conflict,isHold:!!h,isControl:control||e.blocking,existingInterpretation:e.inference});
  os.push({id:e.id,kind:h?'required-hold':control?'financial-control':e.blocking?'blocking-diagnostic':'follow-up',
   scope,period:e.period??null,holdId:h?e.id:null,controlId:!h&&e.blocking?e.id:null, factIds:f?[f.id]:[],
   sourceRefs,policy:h?.policyVersion??'cg-controller-review-v1',consequence:h?'Cannot release final statement exports.':e.blocking?'Statement control remains open.':'Review if relevant; not an approval condition.',
   status:isEvidenceOpen?'open':'follow-up',authority:AUTHORITY,allowedAction:'record-local-review',
   question:proposal,observed:h?(f?.statementText??'The statement row and supporting evidence could not be established.'):e.fact,
   interpretation:accounting.implication,accounting,
   evidencePredicates:accounting.evidenceRequests,originalEvidencePredicates:requiredPredicates,proposedRole:followUpRole,sharedEvidence,
   criticalScope:accountScope,amount:f?.values.amount??null,prerequisiteIds:[],localReview:notes[e.id]??null});
 }
 for(const id of expected.keys())check(os.some(o=>o.holdId===id),'Required hold omitted from plan.');
 return freeze(os.sort((a,b)=>ord(a.id,b.id)));
}
export function investigate(obligations,policy=defaultPolicy){
 check(policy.version===defaultPolicy.version&&cents(policy.materialAmount)>0n&&
   (policy.relativePriorityBps===null||Number.isSafeInteger(policy.relativePriorityBps)&&policy.relativePriorityBps>=0),'Invalid priority policy.');
 const ids=new Set(), buckets=new Map();
 for(const ob of obligations){
  check(typeof ob.id==='string'&&ob.id&&!ids.has(ob.id),'Duplicate obligation in decision compiler.');ids.add(ob.id);
  const share=ob.sharedEvidence&&ob.scope.account&&ob.scope.tenant&&ob.scope.currency&&ob.sourceRefs.length>0&&ob.status==='open';
  const key=share?canonical(['compatible',ob.scope,ob.sharedEvidence,ob.kind,ob.question,uniq(ob.evidencePredicates),uniq(ob.originalEvidencePredicates??ob.evidencePredicates),ob.consequence,ob.policy,ob.authority,ob.proposedRole,ob.allowedAction,uniq(ob.prerequisiteIds)]):canonical(['separate',ob.id]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(ob);
 }
 const result=[], byOb=new Map();
 for(const xs of buckets.values()){
  xs.sort((a,b)=>ord(a.id,b.id));const first=xs[0];
  const id='investigation:'+first.id;
  const nums=xs.map(x=>cents(x.amount)).filter(x=>x!==null).map(abs);
  const largest=nums.length?nums.reduce((x,y)=>x>y?x:y):null;
  const significant=largest!==null&&largest>=cents(policy.materialAmount);
  const ratio=(n,d)=>{const den=cents(d);return n!==null&&den!==null&&den!==0n?(n*10000n/abs(den)).toString():null;};
  const basisPoints=xs.map(x=>ratio(cents(x.amount)===null?null:abs(cents(x.amount)),x.denominator)).filter(x=>x!==null);
  const relative=basisPoints.length?basisPoints.reduce((x,y)=>BigInt(x)>BigInt(y)?x:y):null;
  const meetsRelative=relative!==null&&policy.relativePriorityBps!==null&&BigInt(relative)>=BigInt(policy.relativePriorityBps);
  const pending=xs.filter(x=>!x.localReview||x.localReview==='reopened');
  const band=first.kind==='financial-control'||first.kind==='blocking-diagnostic'||first.criticalScope?0:first.kind==='required-hold'?1:2;
  const priorityReason=first.criticalScope?'Account scope must be established before relying on the activity as a single legal account.':band===0?'A financial or source control must be investigated before relying on the statement tie.':
   significant||meetsRelative?'A significant amount deserves earlier attention; this does not decide accounting materiality or clear any evidence.':
   band===1?'Required evidence is still missing. A local note does not release the workpaper.':'A separate follow-up for the close reviewer; not a financial control failure.';
  const accounting=first.accounting?{...first.accounting,observations:xs.flatMap(x=>x.accounting?.observations??[])}:null;
  const decision={id,kind:first.kind,title:accounting?.title??'Investigate statement evidence',
   interpretation:accounting?.implication??first.interpretation??null,accounting,obligationIds:xs.map(x=>x.id),underlyingHoldIds:xs.map(x=>x.holdId).filter(Boolean),
   periods:uniq(xs.map(x=>x.period).filter(Boolean)),question:first.question,consequence:first.consequence,proposedRole:first.proposedRole,
   authority:first.authority,allowedActions:['open-investigation',first.allowedAction],status:pending.length?'actionable':'awaiting-evidence',
   targetId:(pending[0]??first).id, evidenceRequests:first.evidencePredicates,sourceRefs:xs.flatMap(x=>x.sourceRefs),
   checklist:xs.map(x=>({id:x.id,period:x.period,observed:x.observed,interpretation:x.interpretation,
    predicates:x.evidencePredicates,sourceRefs:x.sourceRefs,localReview:x.localReview,factIds:x.factIds,accounting:x.accounting??null})),
   prerequisiteIds:uniq(xs.flatMap(x=>x.prerequisiteIds)),priorityReason,band,significant:significant||meetsRelative,
   largestCents:largest?.toString()??null,relativeBasisPoints:relative,groupBasis:xs.length>1?'One scoped source request can cover the listed periods. Each source row still requires separate confirmation.':null};
  result.push(decision);for(const o of xs)byOb.set(o.id,id);
 }
 const map=new Map(result.map(x=>[x.id,x]));
 const dependencies=Object.create(null), errors=[];
 for(const r of result){
  dependencies[r.id]=uniq(r.prerequisiteIds.map(id=>byOb.get(id)??id));
  for(const p of dependencies[r.id])if(!map.has(p))errors.push('A prerequisite is not in the current review plan.');
 }
 // Explicit ordering of prerequisite graph. Unavailable or cyclic prerequisites
 // never let a dependent item become the recommendation.
 const done=new Set();
 for(let progress=true;progress;){
  progress=false;
  for(const r of result)if(!done.has(r.id)&&dependencies[r.id].every(p=>done.has(p))){
   done.add(r.id);progress=true;
  }
 }
 if(done.size<result.length&&!errors.length)errors.push('Review prerequisites form a cycle.');
 const order=result.sort((a,b)=>a.band-b.band||Number(b.significant)-Number(a.significant)||
   (a.largestCents===b.largestCents?0:a.largestCents===null?1:b.largestCents===null?-1:BigInt(a.largestCents)>BigInt(b.largestCents)?-1:1)||ord(a.id,b.id));
 return freeze({investigations:order.map(r=>({...r,prerequisiteIds:dependencies[r.id]})),
  blockers:uniq(errors),ready:errors.length?[]:order.filter(r=>r.status==='actionable'&&!dependencies[r.id].length).map(r=>r.id)});
}
