import {cents,check,freeze,ord} from './reconciliation-facts.mjs';
const complete=t=>typeof t==='string'&&t.trim()?(t=t.trim(),/[.!?]$/.test(t)?t:t+'.'):'';
const money=x=>cents(x)===null?null:(x[0]==='-'?'−$':'$')+x.replace('-','').replace(/\B(?=(\d{3})+\.)/g,',');
export function planNarrative(plan,native){
 const claims=[];
 const add=(id,intent,basis,epistemic,text,meta={})=>{
  if(!text)return;
  check(!claims.some(c=>c.id===id),'Claim collision.');
  claims.push({id,intent,basis,epistemic,text:complete(text),amount:null,unit:null,scope:plan.scope,
   factIds:[],relationshipIds:[],obligationIds:[],sourceRefs:[],caveat:null,audiences:['workbench','controller','accountant','audit'],...meta});
 };
 const authority='Independent GL verification, posting, and Controller approval are separate.';
 if(native?.controls?.statementStatus==='statement-tied'){
  const v=native.controls.closing,n=money(v);
  const count=native.controls.periods;
  if(n&&Number.isSafeInteger(count)&&count>0)add('statement-result','result',['controls:period-rollforward','controls:reported-closing'],'statement-tied',
  (count===1?'The supplied statement ties':'All '+count+' supplied statement periods tie')+' to the reported controls. The reported ending value is '+n+'.',
  {amount:v,unit:'USD',sourceRefs:plan.periods.map(x=>({period:x.period,document:x.document})),caveat:authority});
  const f=money(native.controls.netBoundaryFunding), i=money(native.controls.investmentContribution);
  if(f!==null&&i!==null)add('financial-movement','driver',['controls:qualified-funding','controls:qualified-investment'],'derived',
   'Net account funding was '+f+'; income, fees and position-value changes contributed '+i+'.',
   {unit:'USD',values:{netBoundaryFunding:native.controls.netBoundaryFunding,investmentContribution:native.controls.investmentContribution,currency:'USD'},
   sourceRefs:plan.periods.map(x=>({period:x.period,document:x.document})),
   caveat:'Investment contribution is not a return measure. Internal cash sweeps are not external funding.'});
 }else if(plan.periods.length)add('statement-result','result',['controls:statement-disposition'],'unresolved',
  'A statement tie is not established for this scope.',{caveat:authority});
 for(const t of plan.investigations){
  add(t.id,'investigation',t.obligationIds,t.kind==='required-hold'?'required-evidence-unresolved':'review-only',t.question,
    {obligationIds:t.obligationIds,factIds:[...new Set(t.checklist.flatMap(x=>x.factIds))],sourceRefs:t.sourceRefs,caveat:t.consequence,accounting:t.accounting??null});
 }
 const r=plan.recommended, current=plan.investigations.find(i=>i.id===r.taskId);
 if(current)add('review-next','action',[current.id],'recommended',current.question,
  {obligationIds:current.obligationIds,factIds:[...new Set(current.checklist.flatMap(x=>x.factIds))],sourceRefs:current.sourceRefs,caveat:current.consequence});
 else add('review-next','action',['workflow:'+plan.state],'recommended',r.rationale,{caveat:authority});
 const ids=new Set(plan.relationships.map(x=>x.nativeId));
 for(const r of plan.relationships)if(r.type==='same-reported-wire-reference')add(r.id,'relationship',[r.id],'source-reported',r.rationale,
  {factIds:r.factIds,relationshipIds:[r.id],sourceRefs:r.sourceRefs,caveat:r.unknowns.join(' '),audiences:['controller','accountant','audit']});
 for(const i of native?.featuredIssues??[]){
  // The native qualified reporting layer owns detailed interpretation. The
  // versioned registry independently binds an instrument sequence to typed facts.
  if(i.kind==='equity-lifecycle'&&!ids.has(i.id))continue;
  const link=plan.relationships.find(r=>r.nativeId===i.id);
  const ref=link?.sourceRefs??(i.evidence??[]).filter(e=>e.documentSha256&&e.page&&e.row&&e.hash)
    .map(e=>({period:e.period,document:e.documentSha256,page:e.page,row:e.row,digest:e.hash}));
  add('analysis:'+i.id,'analysis',[link?.id??i.id],'source-reporting',
    i.fact||i.presentation?.event,{factIds:link?.factIds??[],relationshipIds:link?[link.id]:[],sourceRefs:ref,
     caveat:i.inference||authority,audiences:['controller','accountant','audit']});
 }
 for(const r of plan.recurrences??[])add(r.id,'recurrence',r.relationshipIds,'source-reported-pattern',r.text,
  {audiences:['workbench','controller','accountant','audit'],factIds:r.factIds,relationshipIds:r.relationshipIds,
   obligationIds:r.obligationIds,sourceRefs:r.sourceRefs,caveat:r.caveat,values:r.values,unit:'USD'});
 add('authority-boundary','authority',['workflow:authority'],'not-authorized',authority);
 return freeze(claims);
}
export function realizeNarrative(claims,audience){
 const intents=['result','driver','action','analysis','recurrence','relationship','investigation','authority'];
 return freeze(claims.filter(x=>x.audiences.includes(audience)).sort((a,b)=>intents.indexOf(a.intent)-intents.indexOf(b.intent)||ord(a.id,b.id))
  .map(x=>({claimId:x.id,intent:x.intent,sentence:x.text,caveat:x.caveat,sourceRefs:x.sourceRefs})));
}

// Editorial recurrence, not an accepted cross-period economic link. A shared
// evidence request is the explicit reason to put period observations together.
export function synthesizeRecurrence(plan,native){
 const mapping=new Map();
 for(const t of plan.investigations.filter(i=>i.groupBasis&&i.underlyingHoldIds.length>=2))
  for(const c of t.checklist)for(const fact of c.factIds)mapping.set(fact,t.id);
 const proposals=new Map((native?.relationships??[]).map(r=>[r.id,r]));
 const groups=new Map();
 for(const edge of plan.relationships){
  if(edge.type!=='statement-instrument-sequence'||edge.status!=='supported')continue;
  const source=proposals.get(edge.nativeId);
  const requests=edge.factIds.map(f=>mapping.get(f));
  if(!source||source.profile!=='receive-sell'||requests.some(x=>!x)||!source.identifiedInstrument)continue;
  const key=JSON.stringify([source.identifiedInstrument,source.profile,requests]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({edge,source,requests});
 }
 const result=[];
 for(const group of groups.values()){
  if(group.length<2||new Set(group.map(x=>x.source.period)).size!==group.length)continue;
  group.sort((a,b)=>ord(a.source.period,b.source.period));
  const first=group[0], periods=group.map(g=>g.source.period), portfolio='the same reported instrument';
  const amountDetail=(v)=>money(v)??'not established';
  const saleLabel=(g)=>g.realizedGain?.length===1&&g.realizedGain[0].status==='source-reported'?
   ' Custodian-reported tax gain/(loss): '+amountDetail(g.realizedGain[0].amount)+'.':
   ' Custodian-reported tax gain or basis was not established here.';
  const lines=group.map(({source:s})=>s.period+': '+s.incomingQuantity.replace(/\.0+$/,'')+' shares received and '+s.soldQuantity.replace(/^-|\.0+$/g,'')+
   ' sold. Proceeds '+amountDetail(s.proceeds)+'; statement position-value movement '+amountDetail(s.statementValueMovement)+'.'+saleLabel(s));
  const ids=group.map(x=>x.edge.id), sourceRefs=group.flatMap(x=>x.edge.sourceRefs);
  const caveat='Each period stands on its own. The pattern does not establish shared ownership, matching tax lots, carrying value or an approved ledger entry. Reported gains are not added to statement movement.';
  const title='Security receipts and sales across '+periods.length+' periods';
  const text='The statements report offsetting receipts and sales in '+portfolio+' in '+periods.length+
    ' periods. The evidence schedule shows the share quantities, proceeds and statement movement for each period.';
  const req=[...new Set(first.requests)].map(id=>plan.investigations.find(t=>t.id===id)).filter(Boolean);
  const action=req.flatMap(t=>t.evidenceRequests).join(' ');
  result.push({id:'reported-recurrence:'+first.edge.id,title,text,detail:lines,periods,relationshipIds:ids,
   factIds:group.flatMap(x=>x.edge.factIds),nativeIds:group.map(x=>x.edge.nativeId),sourceRefs,
   obligationIds:req.flatMap(t=>t.obligationIds),caveat,action,
   values:group.map(({source:s})=>({period:s.period,received:s.incomingQuantity,sold:s.soldQuantity,proceeds:s.proceeds,
    positionValueMovement:s.statementValueMovement,reportedGain:s.realizedGain?.length===1&&s.realizedGain[0].status==='source-reported'?s.realizedGain[0].amount:null}))});
 }
 return freeze(result);
}
