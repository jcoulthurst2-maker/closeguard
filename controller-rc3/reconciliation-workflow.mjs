import {canonical,freeze} from './reconciliation-facts.mjs';
const reply=(state,action,rationale,taskId=null,targetId=null,alternatives=[])=>({state,recommended:{action,rationale,taskId,targetId},alternatives});
export function deriveWorkflow(c,decision){
 const tasks=decision.investigations, byId=new Map(tasks.map(x=>[x.id,x])), ready=decision.ready.map(x=>byId.get(x));
 const draft=c.memoAllowed?['prepare-draft']:[];
 if(c.intake==='checking')return reply('validating','wait','Checking the selected documents against the original statement controls.',null,null,draft);
 if(c.intake==='selected')return reply(c.loaded?'replacement-pending':'intake','intake','Confirm the selected statements before using them.',null,null,draft);
 if(c.intake==='hold')return reply(c.loaded?'replacement-rejected':'intake-error','retry-intake',
  c.loaded?'The replacement was not loaded. Correct the intake; prior drafts still describe the previous statement set.':'No statement set was admitted. Correct the intake and choose the original supported PDFs.',null,null,draft);
 if(!c.loaded)return reply('intake','intake','Start with a supported statement set.');
 if(c.financial!=='pass'||!c.evidenceReady||!c.direct)return reply('reconciliation-blocked','source-check',
  'Review the statement control or reopen the original PDFs. Imported records cannot establish source evidence.',null,null,draft);
 if(decision.blockers.length)return reply('manual-triage','manual-triage',decision.blockers.join(' '),null,null,draft);
 const next=ready.find(x=>x.band<2);
 if(next)return reply('investigating','open-investigation',next.priorityReason,next.id,next.targetId,draft);
 const open=tasks.some(x=>x.band<2);
 if(open){
  const waiting=tasks.filter(x=>x.band<2&&x.status==='awaiting-evidence');
  if(tasks.some(x=>x.band<2&&x.status==='actionable'))return reply('awaiting-prerequisite',c.memoAllowed?'prepare-draft':'manual-triage',
   'The remaining work depends on evidence that has not been verified.',null,null,waiting.map(x=>x.id));
  return reply('awaiting-evidence',c.memoAllowed?'prepare-draft':'manual-triage',
   'Follow-up is recorded locally. The required evidence is still open.',null,null,waiting.map(x=>x.id));
 }
 if(c.memoAllowed)return reply('draft-ready','prepare-draft',
  'Prepare the statement handoff. Independent GL verification and Controller approval are separate.');
 return reply('verification-required','source-check','An authorized statement draft is not available for these inputs.');
}
export function transition(plan,request,receipts=[],at=null){
 const deny=reason=>freeze({accepted:false,reason,audit:null});
 if(!plan||!request||request.revision!==plan.revision)return deny('This review changed. Reopen the current record and retry.');
 const allowed=new Set(['open-investigation','record-local-review','prepare-draft','export-statement-workpaper','export-statement-csv','export-evidence-index']);
 if(!allowed.has(request.action))return deny('This action is not authorized in CloseGuard.');
 const key=request.key;
 if(typeof key!=='string'||!key||key.length>600)return deny('The action identity is missing.');
 let payload;
 try{payload=canonical([request.action,request.targetId??null,request.data??null]);}
 catch{return deny('The action data has an unsupported shape.');}
 if(payload.length>5000)return deny('The action data exceeds the review limit.');
 const duplicate=receipts.find(r=>r.revision===plan.revision&&r.key===key);
 if(duplicate)return duplicate.payload===payload?freeze({accepted:true,duplicate:true,audit:duplicate}):deny('The action identity was already used for a different request.');
 if(request.action==='open-investigation'||request.action==='record-local-review'){
  if(!plan.investigations.some(t=>t.obligationIds.includes(request.targetId)&&t.allowedActions.includes(request.action)))
   return deny('The requested record is outside this review.');
 }
 if(['export-statement-workpaper','export-statement-csv'].includes(request.action)&&!plan.authority.statementExport)
  return deny('The original financial or evidence gate still blocks final statement exports.');
 if(['prepare-draft','export-evidence-index'].includes(request.action)&&!plan.authority.memo)
  return deny('A native statement draft is not available for this scope.');
 return freeze({accepted:true,duplicate:false,audit:{key,revision:plan.revision,payload,actor:'Local reviewer (not authenticated)',
  action:request.action,targetId:request.targetId??null,timestamp:at,result:'accepted',before:plan.state,after:plan.state,
  reason:'Local action authorized only within the current prepared review.'}});
}
export function artifact(plan,type,gate,live){
 if(!plan||!live||plan.revision!==live.revision||!gate)return null;
 return freeze({type,revision:plan.revision,scope:plan.scope,audience:type==='native-controller-pdf'?'Controller':'Close team',
  status:'prepared locally',snapshotDigest:plan.revision,disposition:plan.authority.statementExport?'statement-review-only':'draft-open-controls',
  claimIds:plan.claims.map(c=>c.id)});
}
