import {compileFacts,canonical,digest,freeze,check} from './reconciliation-facts.mjs';
import {qualifyRelationships} from './reconciliation-relationships.mjs';
import {makeObligations,investigate,defaultPolicy} from './reconciliation-decisions.mjs';
import {deriveWorkflow,transition,artifact} from './reconciliation-workflow.mjs';
import {planNarrative,realizeNarrative,synthesizeRecurrence} from './reconciliation-narrative.mjs';
import {buildControllerIntelligence} from './controller-intelligence.mjs';
import {reportingPolicy} from './controller-reporting-policy.mjs';
export const planVersion='cg-guided-intelligence-v2';
const clean=(x)=>JSON.parse(JSON.stringify(x));
export async function compileWorkPlan(snapshot){
 const x=freeze(clean(snapshot));
 const scope=x.scope;
 const full=x.model;
 const meta=full?.reporting, direct=Boolean(meta);
 const typedRows=new Map(meta?.typedRows??[]);
 const periodModels=meta?.reportPeriods??[];
 const periods=periodModels.map(p=>({period:p.period,document:p.source.hash,pages:p.source.pages}));
 const documentByPeriod=Object.fromEntries(periods.map(p=>[p.period,p.document]));
 const inputSignature={planVersion,scope,periods,attempt:x.intake,financial:x.financial,evidenceReady:x.evidenceReady,engine:x.engine,
  effectiveCategories:x.effectiveCategories,notes:x.notes,sop:x.sop,ledger:x.ledger,policy:defaultPolicy,reportingPolicy,
  intakeDocBasis:meta?.typedRows?.map(([k,v])=>[k,v.locator,v.version])??[],semantics:meta?.semanticHolds??[],
  controls:periodModels.map(p=>[p.period,p.report,p.controlsPass,p.completeness]),approvedAuthority:x.authority};
 const revision=await digest(inputSignature), policyDigest=await digest([planVersion,defaultPolicy,reportingPolicy,x.sop]);
 const raw=new Map(x.rows.map(e=>[e.id,e]));
 const facts=compileFacts(periods,periodModels.flatMap(p=>p.events.map(e=>({
   event:{...e,evidenceText:raw.get(e.id)?.evidenceText??null},source:typedRows.get(e.id)??null
 }))),scope,revision);
 check(!direct||facts.length===raw.size&&facts.every(f=>f.status==='reported'),'The prepared record could not be bound to every admitted source row.');
 const native=full?buildControllerIntelligence({...full,reportPeriods:periodModels,queue:meta.queue},{
  financialDisposition:meta.financialDisposition,semanticHolds:meta.semanticHolds,directPdf:true,
  evidenceReady:meta.evidenceReady,sourceCoverage:meta.sourceCoverage,policy:reportingPolicy,trustedRow:id=>typedRows.get(id)
 }):null;
 const relationships=qualifyRelationships(facts,native?.relationships??[]);
 const obligations=makeObligations({queue:meta?.queue??[],holds:meta?.semanticHolds??[],facts,notes:x.activeNotes,scope,sop:x.sop,documentByPeriod});
 const decision=investigate(obligations,defaultPolicy);
 const work=deriveWorkflow({intake:x.intake,loaded:x.loaded,direct,financial:x.financial,evidenceReady:x.evidenceReady,memoAllowed:x.authority.memo},decision);
 const plan={schema:planVersion,revision,policyDigest,scope,periods,facts,relationships,obligations,
  investigations:decision.investigations,prerequisiteBlockers:decision.blockers,...work,authority:x.authority,
  counts:{holds:obligations.filter(o=>o.holdId).length,investigations:decision.investigations.filter(i=>i.kind!=='follow-up').length,
   actionable:decision.investigations.filter(i=>i.kind!=='follow-up'&&i.status==='actionable').length,
   localReviews:obligations.filter(o=>o.localReview).length,controls:obligations.filter(o=>o.controlId).length,
   requestedRecords:decision.investigations.filter(i=>i.kind!=='follow-up').reduce((v,i)=>v+i.evidenceRequests.length,0)},
  completion:{loaded:x.loaded,admittedSource:direct,statementTied:x.financial==='pass',ledger:x.ledger,
   externalApproval:'not established',externalRequests:'not sent'},policy:{...defaultPolicy,sop:x.sop},claims:[]};
 plan.recurrences=synthesizeRecurrence(plan,native);
 plan.claims=planNarrative(plan,native);
 const accepted=new Set(relationships.map(r=>r.nativeId)), sourceSupported=i=>i.kind!=='equity-lifecycle'||i.status!=='analytical-link'||accepted.has(i.id);
 const reporting=native?{...native,featuredIssues:native.featuredIssues.filter(sourceSupported),issues:native.issues.filter(sourceSupported)}:null;
 const artifactModel=full?{...Object.fromEntries(Object.entries(full).filter(([k])=>k!=='reporting')),
  holdingsSchedule:periodModels.map(p=>({period:p.period,...Object.fromEntries(
   ['sweeps','cashClose','fundClose','cashOpen','fundOpen','cashVariance','fundVariance','closingCompositionVariance'].map(k=>[k,p.report[k]??null]))}))}:null;
 return freeze({plan,reporting,artifactModel,words:realizeNarrative(plan.claims,'controller')});
}
export function createPlanStore(notify){
 let seq=0,last=null,unit=null,mode='empty',receipts=[];
 function begin(snapshot,key){
  if(last===key)return;
  last=key;
  const generation=++seq;unit=null;mode='preparing';notify(mode);
  compileWorkPlan(snapshot).then(value=>{
   if(generation!==seq)return;
   unit=value;mode='ready';notify(mode);
  }).catch(error=>{
   if(generation!==seq)return;
   mode='blocked';notify(mode,error.message);
  });
 }
 function authorize(action,targetId=null,data=null,revision=unit?.plan.revision){
  const p=unit?.plan;
  const key=canonical([action,targetId,data]).slice(0,600);
  return transition(p,{key,action,targetId,data,revision},receipts);
 }
 function receipt(decision){
  if(!decision?.accepted||decision.duplicate)return;
  const entry={...decision.audit,timestamp:new Date().toISOString()};
  receipts=[...receipts.slice(-999),freeze(entry)];
 }
 function completeArtifact(type,revision,gate){
  return artifact(unit?.plan,type,gate&&unit?.plan.revision===revision,unit?.plan);
 }
 return Object.freeze({begin,isCurrentKey:key=>last===key,get:()=>unit,mode:()=>mode,authorize,receipt,completeArtifact,
  // The newest 1,000 local workflow events are inspectable; reload does not
  // masquerade as an authenticated audit or restore authority.
  audit:()=>Object.freeze([...receipts])});
}
