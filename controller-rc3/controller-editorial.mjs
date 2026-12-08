// Presentation projection of the admitted, revision-bound facts. No journal,
// local note or suspected relationship can revise a financial control or hold.
import {abs,cents,freeze,month,ord,sourceKey} from './reconciliation-facts.mjs';
import {fundedMovement,periodMovement,usd} from './guided-report.mjs';
const sq=x=>[...new Set(x)];
const sum=x=>x.every(v=>cents(v)!==null)?x.reduce((a,v)=>a+cents(v),0n):null;
const decimal=n=>n===null?null:(n<0n?'-':'')+abs(n).toString().padStart(3,'0').replace(/(..)$/,'.$1');
const money=n=>usd(decimal(n))?.replace('−','-')??'not established';
const printed=x=>money(cents(x));
const qty=x=>x?.replace(/^-/, '').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').replace(/\B(?=(\d{3})+(?!\d))/g,',')??'unreported';
const monthWords='January February March April May June July August September October November December'.split(' ');
const label=p=>month(p)?monthWords[+p.slice(5)-1]+' '+p.slice(0,4):p;
const day=d=>month(d?.slice(0,7))&&/^\d{4}-\d{2}-\d{2}$/.test(d)?monthWords[+d.slice(5,7)-1]+' '+Number(d.slice(8)):'an unconfirmed date';
const signed=x=>cents(x)>0n?'+'+printed(x):printed(x);
const textRef=r=>r.period+' p. '+r.page+(r.row?', row '+r.row:'');
const refsOf=fs=>fs.flatMap(f=>f?.sourceRefs??[]);
const sortFacts=(a,b)=>ord(a.period,b.period)||ord(a.observedDate??'9999',b.observedDate??'9999')||
 (a.sourceRefs[0]?.page??0)-(b.sourceRefs[0]?.page??0)||(a.sourceRefs[0]?.row??0)-(b.sourceRefs[0]?.row??0);
const sentence=s=>s?/[.!?]$/.test(s)?s:s+'.':null;
const orderedRefs=xs=>[...new Map(xs.filter(r=>r?.period&&Number.isSafeInteger(r.page)&&r.page>0)
 .map(r=>[sourceKey(r),r])).values()].sort((a,b)=>ord(a.period,b.period)||a.page-b.page||(a.row??0)-(b.row??0));
const periodScope=rs=>sq(rs.map(r=>r.period)).sort(ord).map(label).join(', ');

export function buildControllerEditorial(unit,currentJournal=null){
 const p=unit?.plan,m=unit?.artifactModel,i=unit?.reporting;
 if(!p?.revision||!m||!i||p.scope.currency!=='USD')return null;
 const tied=i.controls?.statementStatus==='statement-tied'&&p.completion.statementTied;
 const bridge=fundedMovement(unit);
 const movement=periodMovement(unit);
 const periods=m.periods.map(row=>{
   const driver=m.periodDrivers?.find(d=>d.period===row.period);
   return {...row,...m.holdingsSchedule?.find(h=>h.period===row.period),funding:driver?.funding??null,investment:driver?.investment??null};
 });
 const whole=new Map(p.facts.map(f=>[f.id,f]));
 const fs=p.facts.filter(f=>f.status==='reported'&&f.inputRevision===p.revision&&f.sourceRefs.length).sort(sortFacts);
 const issue=i.issues??[], obligations=p.obligations.filter(o=>o.status==='open');
 const citations=x=>(x?.evidence??[]).map(r=>({period:r.period??x.period,page:r.page,row:r.row,document:r.documentSha256,digest:r.hash}));
 const topics=[], acquired=new Set(), topic=(cfg)=>{
   const facts=cfg.facts??[];
   const sourceRefs=orderedRefs([...refsOf(facts),...cfg.sourceRefs??[]]);
   const relevant=new Set(facts.map(f=>f.id));
   const nativeIds=sq(cfg.nativeIds??[]);
   const belongs=o=>nativeIds.includes(o.id)||cfg.owns?.(o)||o.factIds.some(k=>relevant.has(k))&&(!cfg.filterObligation||cfg.filterObligation(o));
   const obligationIds=obligations.filter(belongs).map(o=>o.id);
   nativeIds.forEach(k=>acquired.add(k));
   topics.push({id:cfg.id,audience:'controller',section:'movements',purpose:cfg.purpose,
    title:cfg.title,priority:cfg.priority,scale:decimal(cfg.scale??null),facts:facts.map(f=>({
      id:f.id,period:f.period,observedDate:f.observedDate,workingDate:f.date,originalDate:f.sourceDate,signedAmount:f.values.amount,quantity:f.values.quantity
    })),paragraph:cfg.paragraph,uncertainty:cfg.uncertainty??null,action:cfg.action??null,supportedNet:decimal(cfg.net??null),
    sourceRefs,primarySourceRef:cfg.primarySourceRef??sourceRefs[0]??null,nativeIds,obligationIds});
 };
 const adjustment=(kind)=>{
   const expected=kind==='deposit'?1n:-1n;
   const cash=fs.filter(f=>f.type===kind&&cents(f.values.amount)!==null&&cents(f.values.amount)!==0n);
   const changed=cash.filter(f=>cents(f.values.amount)*expected<0n);
   const groups=new Map();
   for(const f of changed){
     const key=JSON.stringify([f.scope,f.period,abs(cents(f.values.amount)).toString()]);
     if(!groups.has(key))groups.set(key,{example:f,adjustments:[]});
     groups.get(key).adjustments.push(f);
   }
   for(const [idx,g] of [...groups.values()].entries()){
     const f=g.example, amount=abs(cents(f.values.amount));
     // Similarity selects observations to present together. It is never an
     // authoritative relationship; candidate rows must share source context.
     const matches=cash.filter(r=>r.period===f.period&&r.scope.account===f.scope.account&&r.scope.tenant===f.scope.tenant&&r.scope.currency===f.scope.currency&&
       abs(cents(r.values.amount))===amount&&r.context?.account&&r.context.account===f.context?.account&&
       r.sourceRefs[0]?.document===f.sourceRefs[0]?.document&&r.observedDate&&g.adjustments.some(a=>a.observedDate)&&p.completion.admittedSource);
     const related=sq([...g.adjustments,...matches]).sort(sortFacts);
     const sumShown=sum(related.map(r=>r.values.amount));
     const knownScope=related.every(r=>r.sourceRefs[0]?.document===f.sourceRefs[0]?.document&&r.context?.account&&r.context.account===f.context?.account&&
       r.observedDate&&r.observedDate.slice(0,7)===r.period&&cents(r.values.cash)===cents(r.values.amount));
     const net=knownScope&&related.length>1&&matches.some(r=>cents(r.values.amount)*expected>0n)?sumShown:null;
     const chronology=related.map(r=>day(r.observedDate)+' ('+signed(r.values.amount)+')');
     const consequence=net!==null?' These entries net to '+money(net)+'.':'';
     topic({id:'cash-'+kind+'-'+f.period+'-'+idx,title:label(f.period)+' '+kind+' adjustment',purpose:'settle the direction and relationship of cash entries',
      priority:2,scale:amount,facts:related,net,nativeIds:['signed-cash-adjustments',...issue.filter(e=>e.kind==='signed-adjustment'&&e.period===f.period&&citations(e).some(v=>refsOf(g.adjustments).some(r=>r.page===v.page&&r.row===v.row))).map(e=>e.id)],
      paragraph:'The statement shows '+kind+' entries on '+chronology.join('; ')+'.'+consequence,
      uncertainty:related.length>1?(kind==='deposit'?
        'Equal amounts do not establish a reversal or replacement. Retain all signed entries.':
        'The positive adjustment does not identify which outgoing payment, if any, it offsets. Retain the debits and credit separately.'):
        'The sign runs against the statement category. It does not establish a reversal.',
      action:kind==='deposit'?'Verify which credits the bank posted and whether it reversed or reissued either payment.':'Match the withdrawal and adjustment references; confirm the intended recipient and authorization.'});
   }
 };
 adjustment('deposit');adjustment('withdrawal');
 for(const rel of p.relationships.filter(r=>r.type==='statement-instrument-sequence'&&r.status==='supported')){
   const r=i.relationships.find(x=>x.id===rel.nativeId), e=issue.find(x=>x.id===rel.nativeId), members=rel.factIds.map(k=>whole.get(k));
   if(!r||!e||members.some(x=>!x))continue;
   const clauses=members.map((f,n)=>day(f.observedDate)+': '+(!n?'received':f.type==='equity_sale'?'sold':'transferred')+' '+qty(f.values.quantity)+' shares'+
     (cents(f.values.price)!==null?' at '+printed(f.values.price):'')+' ('+printed(f.values.amount)+(f.type==='equity_sale'?' proceeds':'')+')');
   const gains=(e.realizedGain??[]).filter(g=>g.status==='source-reported'&&g.arithmeticExclusion&&cents(g.amount)!==null&&g.evidence?.some(v=>v.page>0));
   const gain=gains.length===1?' The custodian reports a realized '+(cents(gains[0].amount)<0n?'loss of ':'gain of ')+money(abs(cents(gains[0].amount)))+' on a historical-cost basis; do not add it to statement movement.':
    members.some(f=>f.type==='equity_sale')?' Realized gain and historical-cost basis remain unresolved.':'';
   topic({id:'equity-'+members[0].id,title:label(r.period)+' equity receipt and disposition',purpose:'establish the statement instrument sequence, not a lot match',
    priority:1,scale:abs(cents(r.incomingValue)??0n),facts:members,nativeIds:[e.id],sourceRefs:citations(e),
    paragraph:clauses.join('; ')+'. The shares offset. Statement position-value movement was '+printed(r.statementValueMovement)+'.'+gain,
    uncertainty:'The statement links the instrument, not the tax lot, approved carrying value or legal ownership.',
    action:'Obtain custody and trade confirmations, both account identities and approved basis support before determining GL treatment.'});
 }
 const sweep=issue.find(e=>e.kind==='internal-sweeps');
 if(sweep){
   const members=fs.filter(f=>f.type==='internal_trade'&&cents(f.values.amount)!==null&&cents(f.values.amount)!==0n);
   const details=periods.filter(r=>cents(r.sweeps)!==null&&cents(r.sweeps)!==0n)
    .map(r=>label(r.period)+' '+(cents(r.sweeps)<0n?'net purchases ':'net redemptions ')+money(abs(cents(r.sweeps))));
   const end=periods.at(-1), holdings=end&&cents(end.cashClose)!==null&&cents(end.fundClose)!==null&&tied&&cents(end.closingCompositionVariance)===0n&&cents(end.cashClose)+cents(end.fundClose)===cents(end.closing);
   topic({id:'core-fund',title:'Cash and money-market composition',purpose:'explain internal cash conversion separately from funding',priority:3,scale:abs(cents(sweep.impact?.amount)??0n),
    facts:members,nativeIds:[sweep.id],sourceRefs:citations(sweep),filterObligation:o=>!o.criticalScope,
    paragraph:(details.length?'The statement schedules show '+details.join('; ')+'.':'The statements show movements between core cash and the money-market fund.')+
     ' These movements change holdings composition, not external funding.'+(holdings?' At '+label(end.period)+' close, '+printed(end.fundClose)+' in fund holdings and '+printed(end.cashClose)+' in core cash tie to reported account value.':''),
    action:'Trace signed cash and units to the custodian purchase or redemption records; confirm approved cash-equivalent policy and GL mapping.'});
 }
 const cutoff=issue.find(e=>e.kind==='fees-and-cutoff');
 if(cutoff){
   const fees=fs.filter(f=>f.type==='fee'&&cents(f.values.amount)!==null);
   const feeLabel=fees.length&&fees.every(f=>/^wire fee$/i.test(f.context?.description??f.description??'')&&
      /(?:^|\b)wire fee(?:\b|$)/i.test(f.statementText??''))?'wire fee':'fee';
   const unknown=fs.filter(f=>f.dateStatus==='inferred');
   const dateIssues=issue.filter(e=>e.kind==='settlement-date'&&unknown.some(f=>e.evidence?.some(v=>v.eventId===f.eventId)));
   const corroboration=f=>dateIssues.find(e=>e.evidence?.some(v=>v.eventId===f.eventId&&v.source==='Separate core settlement evidence'&&v.page>0&&v.row>0&&v.documentSha256===f.sourceRefs[0]?.document));
   const total=sum(fees.map(f=>f.values.amount));
   topic({id:'fees-cutoff',title:unknown.length?'Fees and statement-date cutoff':'Reported fees',purpose:'separate reported fees and working settlement dates from approval',
    priority:unknown.length?2:4,scale:unknown.reduce((a,f)=>abs(cents(f.values.amount)??0n)>a?abs(cents(f.values.amount)):a,0n),
    facts:[...fees,...unknown],nativeIds:[cutoff.id,...dateIssues.map(e=>e.id)],sourceRefs:[...citations(cutoff),...dateIssues.flatMap(citations)],
    primarySourceRef:unknown[0]?.sourceRefs[0],
    paragraph:[fees.length?fees.length+' '+feeLabel+' '+(fees.length===1?'entry nets ':'entries net to ')+money(total)+'.':null,
     ...unknown.map(f=>'The '+printed(f.values.amount)+' '+(f.type==='exchange'?'other-account exchange':f.type.replaceAll('_',' '))+
      ' has an incomplete source date'+(f.sourceDate?' ('+f.sourceDate+')':'')+'. '+day(f.date)+(corroboration(f)?' is corroborated by a separate core cash entry, but does not establish the original activity date.':' is a working date, not an observed activity date.'))].filter(Boolean).join(' '),
    uncertainty:null,
    action:unknown.length?'Obtain unredacted custodian confirmation and apply the approved cutoff policy; retain the original date as printed.':'Tie fee detail to custodian charges and review the approved fee treatment.'});
 }
 const scope=issue.find(e=>e.kind==='opening-and-ownership');
 if(scope){
   const f=periods[0];
   const openingSplit=f&&cents(f.cashOpen)!==null&&cents(f.fundOpen)!==null&&cents(f.cashOpen)+cents(f.fundOpen)===cents(f.opening);
   const ex=issue.find(e=>e.kind==='account-boundary-exchanges'), transfers=fs.filter(f=>f.type==='exchange');
   const flows=transfers.map(f=>cents(f.values.amount));
   const bound=flows.length&&flows.every(x=>x!==null);
   const grossIn=bound?flows.reduce((a,x)=>a+(x>0n?x:0n),0n):null;
   const grossOut=bound?flows.reduce((a,x)=>a+(x<0n?x:0n),0n):null;
   const crossing=grossIn!==null?' Other-account exchanges brought '+money(grossIn)+' in and '+money(abs(grossOut))+
    ' out of this statement account. That does not establish external funding of the entity.':' Exchanges cross this statement account, not necessarily the entity boundary.';
   topic({id:'opening-scope',title:'Opening balance and account scope',purpose:'separate supplied opening and transfer scope from independent verification',priority:3,
     nativeIds:[scope.id,...(ex?[ex.id]:[]),'account-identity:scope','statement-scope:scope'],sourceRefs:citations(scope),facts:transfers,
     owns:o=>['account-scope'].includes(o.accounting?.kind),
     paragraph:'The supplied opening of '+printed(f?.opening)+(openingSplit?' comprises '+printed(f.cashOpen)+' in core cash and '+printed(f.fundOpen)+' in fund holdings, per the statement schedule.':'.')+
      (ex?crossing:''),
     uncertainty:'The prior close is unverified.',
     action:'Obtain the preceding statement and holdings, the approved prior close, legal ownership and counterpart statements.'});
 }
 for(const e of issue.filter(x=>x.kind!=='required-evidence'&&(x.blocking||x.priority==='critical'||x.kind==='equity-lifecycle')&&!acquired.has(x.id))){
   topic({id:'unresolved-'+e.id,title:e.title,purpose:'disclose a material unresolved statement question',priority:e.blocking?0:2,nativeIds:[e.id],
    paragraph:sentence(e.fact),uncertainty:sentence(e.inference),action:sentence(e.nextStep??e.question),sourceRefs:citations(e)});
 }
 // Severity classes are qualitative; signed totals never create a clearance
 // policy. Compare scale only within the same decision class.
 topics.sort((a,b)=>{
   if(a.priority!==b.priority)return a.priority-b.priority;
   const v=cents(a.scale)??0n,w=cents(b.scale)??0n;
   return v>w?-1:v<w?1:ord(a.id,b.id);
 });
 const predicates=new Map();
 for(const o of obligations)for(const wording of sq(o.evidencePredicates)){
   const key=JSON.stringify([o.proposedRole,o.policy,wording]);
   if(!predicates.has(key))predicates.set(key,{wording,role:o.proposedRole,policy:o.policy,uses:[]});
   predicates.get(key).uses.push({obligationId:o.id,holdId:o.holdId,period:o.period,factIds:o.factIds,sourceRefs:o.sourceRefs});
 }
 const families=new Map();
 for(const t of p.investigations.filter(x=>x.band<2)){
  const members=obligations.filter(o=>t.obligationIds.includes(o.id));
  if(!members.length)continue;
  const kinds=sq(members.map(o=>o.accounting?.kind)).sort(ord);
  const key=JSON.stringify([kinds,t.proposedRole]);
  if(!families.has(key))families.set(key,{kinds,role:t.proposedRole,members:[],investigationIds:[],requests:[]});
  const f=families.get(key);f.members.push(...members);f.investigationIds.push(t.id);f.requests.push(...t.evidenceRequests);
 }
 const plain={
  'account-scope':'Obtain custodian confirmation of the legal account and expected statements. The triggering activity row does not prove ownership.',
  'core-fund':'Custodian purchase or redemption records showing signed cash and units, with both ledger legs.',
  custody:'Custody delivery confirmations showing instrument, signed shares, accounts and consideration.',
  'executed-trade':'Executed trade and settlement records; verify the lot basis separately.',
  'account-transfer':'Both account records showing legal identifiers, matching reference and posted dates.',
  'signed-adjustment':'Bank references for original and offsetting entries, signed amounts and adjustment authorization.',
  'posted-date':'Unredacted custodian confirmation of posted date and reporting period.'
 };
 const requests=[...families.values()].map((v,n)=>{
   const memberIds=sq(v.members.map(o=>o.id)), refs=orderedRefs(v.members.flatMap(o=>o.sourceRefs));
   const code=v.kinds.length===1?v.kinds[0]:null;
   const assignedTopics=topics.filter(t=>t.obligationIds.some(id=>memberIds.includes(id)));
   const isCutoff=assignedTopics.some(t=>t.id==='fees-cutoff'&&t.facts.some(f=>!f.observedDate&&f.workingDate));
   const standard=plain[code]??sq(v.requests).map(sentence).join(' ');
   return {id:'R'+String(n+1).padStart(2,'0'),role:v.role,
    document:standard+(isCutoff&&code!=='posted-date'?' Obtain unredacted custodian confirmation and apply the approved cutoff policy.':''),
    topicIds:assignedTopics.map(t=>t.id),subject:code==='signed-adjustment'?sq(v.members.flatMap(o=>o.factIds.map(k=>whole.get(k)?.type))).filter(Boolean).join(' and ')+' reviewed separately':null,periods:sq(v.members.map(o=>o.period).filter(Boolean)).sort(ord),
    obligationIds:memberIds,investigationIds:v.investigationIds,sourceRefs:refs,scopedPredicates:[...predicates.values()].filter(k=>k.uses.some(use=>memberIds.includes(use.obligationId))).map(k=>({...k,uses:k.uses.filter(use=>memberIds.includes(use.obligationId))}))};
 });
 const covered=new Set(requests.flatMap(r=>r.obligationIds));
 const exceptions=obligations.filter(o=>!covered.has(o.id));
 for(const o of exceptions) requests.push({id:'R'+String(requests.length+1).padStart(2,'0'),role:o.proposedRole,document:o.evidencePredicates.map(sentence).join(' '),
   topicIds:topics.filter(t=>t.obligationIds.includes(o.id)).map(t=>t.id),periods:o.period?[o.period]:[],obligationIds:[o.id],investigationIds:[],sourceRefs:o.sourceRefs,
   scopedPredicates:[...predicates.values()].filter(k=>k.uses.some(use=>use.obligationId===o.id)).map(k=>({...k,uses:k.uses.filter(u=>u.obligationId===o.id)}))});
 // Local work is displayed only against an unchanged admitted group and
 // revision. A scope summary never marks a whole consolidated request sent.
 const drafts=new Map();
 if(currentJournal?.revision===p.revision&&!currentJournal.journalError&&Array.isArray(currentJournal.records)){
   const active=new Map(p.investigations.filter(x=>x.band<2).map(t=>[t.id,t]));
   const open=new Set(obligations.map(o=>o.id));
   for(const record of currentJournal.records){
     if(record.kind!=='prepare-request'||record.revision!==p.revision||record.evidenceDelivery!=='not sent'||
       record.evidenceReceipt!=='not established'||record.authorizedEvidenceAcceptance!=='not established'||
       record.obligationsRemainOpen!==true||!Array.isArray(record.obligationIds))continue;
     const t=active.get(record.taskId);
     if(!t||!t.obligationIds.length||t.obligationIds.length!==record.obligationIds.length||
       new Set(record.obligationIds).size!==record.obligationIds.length||!record.obligationIds.every(id=>open.has(id)&&t.obligationIds.includes(id)))continue;
     const draft={investigationId:t.id,obligationIds:[...record.obligationIds],scope:requests.flatMap(r=>{
       const exact=r.obligationIds.filter(id=>record.obligationIds.includes(id));
       return exact.length?[{requestId:r.id,obligationIds:exact,requestObligations:r.obligationIds.length}]:[];
     }),delivery:'not sent',receipt:'not established',acceptance:'not established'};
     if(draft.scope.length)drafts.set(t.id,draft);
   }
 }
 const scopeNote=[...drafts.values()].flatMap(d=>d.scope).map(s=>s.requestId+
   (s.obligationIds.length===s.requestObligations?'':' ('+s.obligationIds.length+' of '+s.requestObligations+' obligations)'));
 const localActivity=drafts.size?{drafts:[...drafts.values()],summary:(drafts.size===1?
   'One evidence request was prepared locally, not sent':'Evidence requests were prepared locally, not sent')+
   ': '+sq(scopeNote).join(', ')+'. Receipt and authorized acceptance are not established; the underlying obligations remain open.'}:null;
 const holdCount=obligations.filter(o=>o.holdId).length;
 const status=!tied?'Statement controls have not been cleared. Do not rely on the figures below as a validated schedule.':
   holdCount?'Accept the statement roll-forward for review. '+holdCount+' required evidence '+(holdCount===1?'hold remains':'holds remain')+' open, so final statement exports are withheld.':
   'Accept the statement roll-forward for review. No required evidence holds are listed for this scope; this does not approve the close.';
 const fundingExtreme=movement?.extremes?.funding;
 const lead=fundingExtreme?.length===1&&periods.length>1?fundingExtreme[0]:null;
 const concise=bridge?'Account value '+(cents(bridge.change)>0n?'increased by '+money(abs(cents(bridge.change))):cents(bridge.change)<0n?'decreased by '+money(abs(cents(bridge.change))):'was unchanged')+
   ' across the supplied periods.'+(lead?' '+label(lead.period)+' had the largest funding movement: '+money(abs(cents(lead.amount)))+(cents(lead.amount)<0n?' out.':' in.'):'')+
   ' Funding excludes internal sweeps. Investment movement includes income, fees and changes in position value.':'';
 const coverage={claims:p.claims.map(c=>({id:c.id,section:'support',reference:'Report claims worksheet / memo evidence index'})),
   obligations:p.obligations.map(o=>({id:o.id,hold:o.holdId,topics:topics.filter(t=>t.obligationIds.includes(o.id)).map(t=>t.id),requests:requests.filter(r=>r.obligationIds.includes(o.id)).map(r=>r.id),reference:'Required evidence holds / Resolution tracker / memo evidence index'})),
   issues:issue.map(e=>({id:e.id,topics:topics.filter(t=>t.nativeIds.includes(e.id)).map(t=>t.id),reference:'Memo evidence index / Exceptions worksheet'}))};
 return freeze({schema:'cg-controller-editorial-v1',revision:p.revision,claimBasis:'admitted financial controls and exact source observations',
  executive:{status,summary:concise,bridge,periods,scopeNotice:m.scope?.includes('Replacement not loaded')?m.scope:null,boundary:'Independent general-ledger verification and Controller approval remain separate. This review does not authorize posting.',
   sourceSet:p.periods.map(s=>({period:s.period,pages:s.pages,document:s.document})),periodText:periodScope(p.periods)},
  topics:topics.map((t,n)=>({...t,ordinal:String(n+1).padStart(2,'0'),shortLocator:t.primarySourceRef?textRef(t.primarySourceRef):null})),
  approval:{validation:m.validation??[],requests,localActivity,roadmap:[
   'Confirm the authorized account and expected source periods. Match the supplied opening to the approved prior close.',
   'Reconcile against a separately sourced general ledger. Investigate differences without plugs.',
   'Verify the remaining source evidence, record dispositions and obtain Controller approval before any posting.'
  ]},coverage});
}
