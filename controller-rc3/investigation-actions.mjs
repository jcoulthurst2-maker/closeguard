// Local-only workflow journal. A recorded action is not source evidence,
// a receipt of documents, a request sent, or a decision by an approver.
import {canonical,freeze,integer,month,ord,sha,sourceKey} from './reconciliation-facts.mjs';

export const actionJournalVersion='cg-investigation-journal-v1';
const kinds=new Set(['prepare-request','record-rationale']);
const MAX=240, MAX_SCOPE=250, MAX_NOTE=2400, MAX_STORAGE=2_000_000;
const bounded=(x,n=MAX_NOTE)=>typeof x==='string'&&x.length<=n&&x.trim().length>0;
const same=(a,b)=>canonical(a)===canonical(b);
const sorted=xs=>[...xs].sort(ord);
const unique=xs=>new Set(xs).size===xs.length;
const boundedIds=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=MAX_SCOPE&&ids.every(id=>bounded(id,550))&&unique(ids);
const deny=reason=>freeze({ok:false,reason});
const originalGuard='The financial controls and evidence obligations are unchanged.';
const recordDescription={
 'prepare-request':'Evidence request drafted locally. Not sent.',
 'record-rationale':'Investigation rationale saved locally. Not an approval.'
};

function validRef(r,p,docs){
 const document=docs.get(p);
 return r&&month(p)&&r.period===p&&document?.document===r.document&&sha(r.document)&&
   integer(r.page)&&r.page<=document.pages&&integer(r.row)&&sha(r.digest);
}
function findScope(plan,taskId){
 if(!sha(plan?.revision)||!sha(plan?.policyDigest)||!plan?.completion?.admittedSource||
    !['investigating','awaiting-evidence','awaiting-prerequisite','draft-ready'].includes(plan.state)||
    plan.prerequisiteBlockers?.length)return null;
 const i=plan.investigations.find(t=>t.id===taskId);
 if(!i||i.kind!=='required-hold'||i.band>=2||i.prerequisiteIds.length||
    !i.allowedActions.includes('record-local-review'))return null;
 const ids=i.obligationIds;
 if(!boundedIds(ids)||!boundedIds(i.underlyingHoldIds)||!same(sorted(i.underlyingHoldIds),sorted(ids)))return null;
 const byId=new Map(plan.obligations.map(o=>[o.id,o]));
 const docs=new Map(plan.periods.map(p=>[p.period,p]));
 const os=ids.map(id=>byId.get(id));
 const first=os[0];
 if(!first||!bounded(first.question)||!bounded(first.proposedRole,200))return null;
 const refs=[];
 if(!os.every((o,k)=>{
   if(!o||o.holdId!==ids[k]||o.kind!=='required-hold'||o.status!=='open'||o.criticalScope!==first.criticalScope||
      !same(o.scope,plan.scope)||o.policy!==first.policy||o.question!==first.question||o.authority!==first.authority||
      o.consequence!==first.consequence||o.proposedRole!==first.proposedRole||
      o.allowedAction!=='record-local-review'||o.prerequisiteIds.length||!month(o.period)||
      !Array.isArray(o.evidencePredicates)||!o.evidencePredicates.length||
      !o.evidencePredicates.every(p=>bounded(p))||!same(sorted(o.evidencePredicates),sorted(first.evidencePredicates))||
      !same(sorted(o.originalEvidencePredicates??o.evidencePredicates),sorted(first.originalEvidencePredicates??first.evidencePredicates)))
    return false;
   const exact=o.sourceRefs.length>0&&o.sourceRefs.every(r=>validRef(r,o.period,docs));
   if(o.sourceRefs.length&&!exact)return false;
   if(ids.length>1&&(!bounded(plan.scope?.account,160)||!bounded(plan.scope?.tenant,160)||
      !bounded(plan.scope?.currency,12)||!o.sharedEvidence||!bounded(o.sharedEvidence.type,200)||
      o.sharedEvidence.account!==plan.scope.account||!same(o.sharedEvidence,first.sharedEvidence)||!exact))
    return false;
   refs.push(...o.sourceRefs.map(sourceKey));return true;
 }))return null;
 if(!unique(refs))return null;
 return {i,first,os,ids};
}
function makeDraft(x){
 const first=x.first;
 const periods=sorted(new Set(x.os.map(o=>o.period)));
 const evidenceRequests=[...first.evidencePredicates];
 // Use accounting questions and source locators; do not duplicate raw
 // statements, or mistake this local draft for an outbound communication.
 const label=x.os.length===1?'Statement row':'Statement rows';
 const locations=x.os.map(o=>o.sourceRefs.length?
  o.sourceRefs.map(r=>`${r.period}, p. ${r.page}, row ${r.row}`).join('; '):`${o.period}: no exact row established`);
 const draftText=[
  'Draft evidence request | Not sent',
  'Investigation: '+(x.i?.title??first.title??first.question),
  'Suggested reviewer role: '+first.proposedRole+' (not assigned)',
  'Reporting periods: '+periods.join(', '),
  '',
  first.question,
  ...(x.i?.interpretation?[x.i.interpretation]:[]),
  '',
  'Please provide:',
  ...evidenceRequests.map(p=>'- '+p),
  '',
  label+': '+locations.join('; '),
  'Each listed record still needs review against any evidence supplied.'
 ].join('\n');
 return {periods,evidenceRequests,draftText};
}
function read(raw){
 if(raw===null)return [];
 if(typeof raw!=='string'||raw.length>MAX_STORAGE)throw Error('Local investigation history exceeds the supported size.');
 const parsed=JSON.parse(raw);
 if(parsed?.version!==actionJournalVersion||!Array.isArray(parsed.records)||parsed.records.length>MAX)throw Error('Local investigation history could not be verified.');
 if(!parsed.records.every(r=>r&&sha(r.revision)&&bounded(r.taskId,600)&&kinds.has(r.kind)&&
    integer(r.sequence)&&boundedIds(r.obligationIds)&&
    (r.kind==='record-rationale'?bounded(r.note):r.note===null)&&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.timestamp??'')))
  throw Error('Local investigation history is malformed.');
 const tuples=parsed.records.map(r=>canonical([r.revision,r.taskId,r.sequence]));
 if(!unique(tuples))throw Error('Local investigation history has competing versions.');
 return parsed.records;
}
function validScope(plan,r){
 const scope=findScope(plan,r.taskId);
 if(!scope||!same(scope.ids,r.obligationIds))return null;
 return scope;
}
function materialize(plan,r){
 const {os,first,i}=validScope(plan,r);
 const draft=makeDraft({os,first,i});
 const status=recordDescription[r.kind];
 return {revision:r.revision,taskId:r.taskId,kind:r.kind,sequence:r.sequence,obligationIds:[...r.obligationIds],
  timestamp:r.timestamp, note:r.note, status, periods:draft.periods, proposedRole:first.proposedRole,
  draftText:r.kind==='prepare-request'?draft.draftText:null, evidenceRequests:draft.evidenceRequests,
  sources:os.map(o=>({obligationId:o.id,period:o.period,sourceRefs:o.sourceRefs})),
  authority:'Local reviewer (not authenticated)', evidenceDelivery:'not sent', evidenceReceipt:'not established',
  authorizedEvidenceAcceptance:'not established', obligationsRemainOpen:true, statementGateUnchanged:true};
}
function derive(plan,records){
 const tasks=plan?.investigations?.filter(i=>i.band<2)??[];
 const ids=new Set(tasks.map(x=>x.id)), revision=plan?.revision;
 const active=records.filter(r=>r.revision===revision&&validScope(plan,r)).map(r=>materialize(plan,r));
 const locallyDrafted=new Set(active.filter(x=>x.kind==='prepare-request').map(x=>x.taskId));
 const reviewed=new Set(active.filter(x=>x.kind==='record-rationale').map(x=>x.taskId));
 const activeWork=plan?.state==='investigating';
 const actionableIds=activeWork?tasks.filter(i=>!i.prerequisiteIds.length&&i.status==='actionable'&&!locallyDrafted.has(i.id)).map(i=>i.id):[];
 const draftedIds=tasks.filter(i=>locallyDrafted.has(i.id)).map(i=>i.id);
 const waitingIds=tasks.filter(i=>!locallyDrafted.has(i.id)&&i.status==='awaiting-evidence').map(i=>i.id);
 const blockedIds=tasks.filter(i=>i.prerequisiteIds.length>0).map(i=>i.id);
 const pending=actionableIds[0]??null;
 const phase=!pending&&activeWork&&tasks.length?(blockedIds.length?'awaiting-prerequisite':'awaiting-evidence'):plan?.state??'intake';
 // Stale records remain stored, not rendered/exported as current decisions.
 // Only indicate stale history for investigation IDs in this admitted plan.
 const staleCount=records.filter(r=>r.revision!==revision&&ids.has(r.taskId)).length;
 return {revision:revision??null,records:active,active,actionableIds,draftedIds,waitingIds,blockedIds,reviewedIds:[...reviewed],
  nextTaskId:pending,phase,staleCount,financialAuthority:plan?.authority??null};
}
export function createInvestigationActions(storage,key='cg-guided-actions-v1',locks=globalThis.navigator?.locks){
 const readAll=()=>read(storage.getItem(key));
 function get(plan){
  try{return freeze({...derive(plan,readAll()),journalReady:!!locks?.request});}
  catch{return freeze({...derive(plan,[]),journalReady:false,journalError:'The local investigation history could not be verified. No prior local action was applied.'});}
 }
 function preview(plan,taskId,kind){
  try{
   if(!kinds.has(kind))return deny('This investigation action is not supported.');
   if(!locks?.request||!storage?.setItem)return deny('This browser cannot safely save investigation actions.');
   const x=findScope(plan,taskId);
   if(!x)return deny('A shared action is unavailable for these records. Review the obligations separately.');
   const records=readAll(), matches=records.filter(r=>r.revision===plan.revision&&r.taskId===taskId);
   if(matches.some(r=>!same(r.obligationIds,x.ids)))return deny('The stored scope does not match the admitted obligations. No action was applied.');
   const sequence=Math.max(0,...matches.map(r=>r.sequence));
   const draft=makeDraft(x);
   return freeze({ok:true,request:{revision:plan.revision,taskId,kind,obligationIds:[...x.ids],sequence},
    ...draft,obligations:x.os.map(o=>({id:o.id,period:o.period,predicates:o.evidencePredicates,sourceRefs:o.sourceRefs})),
    proposedRole:x.first.proposedRole,recordedRequest:matches.some(r=>r.kind==='prepare-request'),authority:originalGuard});
  }catch{return deny('Local history could not be verified. No action was applied.');}
 }
 async function apply(livePlanReader,request){
  if(typeof livePlanReader!=='function'||!locks?.request||!storage?.setItem)return deny('This browser cannot safely save investigation actions.');
  try{
   // Web Locks serialize writes across same-origin tabs. Re-read both the active
   // plan and journal inside the lock and never accept a stale preview.
   return await locks.request(key,()=>{
    const p=livePlanReader();
    if(!p||p.revision!==request?.revision)return deny('The statement review changed. Reopen this investigation.');
    const a=preview(p,request.taskId,request.kind);
    if(!a.ok)return a;
    if(!boundedIds(request.obligationIds)||!same(a.request.obligationIds,request.obligationIds))return deny('The scope has changed. Review the exact obligations again.');
    const note=request.kind==='record-rationale'&&typeof request.note==='string'?request.note.trim():null;
    if(request.kind==='record-rationale'&&!bounded(note))return deny('Enter a rationale of 1 to 2,400 characters.');
    if(!Number.isSafeInteger(request.sequence)||request.sequence<0)return deny('The preview is invalid. Reopen this investigation.');
    const records=readAll();
    const matches=records.filter(r=>r.revision===p.revision&&r.taskId===request.taskId);
    const exact=matches.find(r=>r.kind===request.kind&&r.sequence===request.sequence+1&&r.note===note);
    const draft=matches.find(r=>r.kind==='prepare-request'&&request.kind==='prepare-request'&&request.sequence===a.request.sequence);
    if(exact||draft)return freeze({ok:true,duplicate:true,record:materialize(p,exact||draft),view:get(p)});
    if(request.sequence!==a.request.sequence)return deny('Another local review changed this investigation. Read the updated record before retrying.');
    if(records.length>=MAX)return deny('The local investigation journal is full. No records were overwritten.');
    const r={...a.request,sequence:request.sequence+1,note,timestamp:new Date().toISOString()};
    const raw=JSON.stringify({version:actionJournalVersion,records:[...records,r]});
    if(raw.length>MAX_STORAGE)return deny('The local investigation journal is full. No records were overwritten.');
    storage.setItem(key,raw);
    if(storage.getItem(key)!==raw)return deny('The local history could not be confirmed. Reopen the case before retrying.');
    return freeze({ok:true,duplicate:false,record:materialize(p,r),view:get(p)});
   });
  }catch{return deny('The local action could not be saved. No evidence status or financial control was changed.');}
 }
 return Object.freeze({get,preview,apply});
}
