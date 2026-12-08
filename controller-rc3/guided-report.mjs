// Shared presentation of the admitted plan and revision-bound local work.
// Neither this projection nor any annotated action can alter evidence or authority.
import {abs,cents,freeze,ord,sha} from './reconciliation-facts.mjs';

const noun=(n,s,p=s+'s')=>n+' '+(n===1?s:p);
export const usd=v=>cents(v)===null?null:(v.startsWith('-')?'−':'')+'$'+v.replace(/^-/,'').replace(/\B(?=(\d{3})+\.)/g,',');
const toDecimal=n=>{const x=abs(n).toString().padStart(3,'0');return (n<0n?'-':'')+x.slice(0,-2)+'.'+x.slice(-2);};
const sourceReferences=t=>(t?.sourceRefs??[]).map(r=>r.period+', page '+r.page+', row '+r.row);

export function fundedMovement(unit){
 const plan=unit?.plan, model=unit?.artifactModel, c=unit?.reporting?.controls;
 if(!plan?.completion.statementTied||c?.statementStatus!=='statement-tied'||!model)return null;
 const periods=model.periods;
 if(!periods?.length||periods.length!==plan.periods.length||periods.some((p,i)=>p.period!==plan.periods[i].period))return null;
 const opening=periods[0].opening, closing=periods.at(-1).closing;
 const [open,end,funding,investment]=[opening,closing,c.netBoundaryFunding,c.investmentContribution].map(cents);
 if([open,end,funding,investment].some(v=>v===null)||open+funding+investment!==end)return null;
 return freeze({opening,closing,change:toDecimal(end-open),funding:c.netBoundaryFunding,investment:c.investmentContribution,
  text:'Account value '+(end>open?'rose from ':end<open?'fell from ':'was unchanged at ')+usd(opening)+(end===open?'':' to '+usd(closing))+
   '. Net funding was '+usd(c.netBoundaryFunding)+'; income, fees and position-value changes contributed '+usd(c.investmentContribution)+'.'});
}

// Presentation claims about opening values use the already-qualified exact
// period results. No ratio changes priority and no ranked month implies causality.
const monthIndex=p=>/^\d{4}-(0[1-9]|1[0-2])$/.test(p??'')?Number(p.slice(0,4))*12+Number(p.slice(5)):null;
const locCompare=(a,b)=>ord(a.period,b.period)||a.page-b.page||a.row-b.row||ord(a.digest,b.digest);
export function periodMovement(unit){
 if(!fundedMovement(unit))return null;
 const ps=unit.plan.periods, rows=unit.artifactModel.periodDrivers??[];
 if(rows.length!==ps.length||!rows.length)return null;
 const seen=new Set(), items=[];
 for(const [i,row] of rows.entries()){
  const source=ps[i], key=monthIndex(row.period), previous=items.at(-1);
  const [open,closing,funding,investment]=[row.opening,row.closing,row.funding,row.investment].map(cents);
  if(key===null||source?.period!==row.period||!sha(source.document)||seen.has(row.period)||
     previous&&(key!==previous.key+1||previous.closing!==row.opening)||
     [open,closing,funding,investment].some(v=>v===null)||open+funding+investment!==closing)return null;
  seen.add(row.period);
  items.push({...row,key,sourceRef:{period:source.period,document:source.document},net:toDecimal(closing-open)});
 }
 if(items[0].opening!==unit.artifactModel.periods[0].opening||items.at(-1).closing!==unit.artifactModel.periods.at(-1).closing)return null;
 const c=unit.reporting.controls;
 if(items.reduce((n,p)=>n+cents(p.funding),0n)!==cents(c.netBoundaryFunding)||
    items.reduce((n,p)=>n+cents(p.investment),0n)!==cents(c.investmentContribution))return null;
 function leading(key){
  const all=items.map(r=>({period:r.period,sourceRef:r.sourceRef,amount:r[key]}));
  const max=all.reduce((v,r)=>v>abs(cents(r.amount))?v:abs(cents(r.amount)),0n);
  return max===0n?[]:all.filter(r=>abs(cents(r.amount))===max);
 }
 const extremes={funding:leading('funding'),investment:leading('investment')};
 const written=(key,label)=>{const rs=extremes[key];
  if(!rs.length)return key==='funding'?'No period recorded net funding.':'No period recorded a net investment contribution to the statement bridge.';
  if(rs.length===1)return label+' was '+usd(rs[0].amount)+' in '+rs[0].period+'.';
  return label+' was tied by absolute amount across '+rs.length+' periods. See the movement schedule for the signs and months.';
 };
 const [f,i]=[extremes.funding,extremes.investment];
 const sameMonth=f.length===1&&i.length===1&&f[0].period===i[0].period;
 const selection=items.length===1?null:sameMonth?
  'By absolute amount, '+f[0].period+' had both the largest net funding movement ('+usd(f[0].amount)+
   ') and the largest investment contribution ('+usd(i[0].amount)+').':
  'By absolute amount: '+written('funding','the largest net funding movement')+' '+written('investment','The largest investment contribution');
 return freeze({basis:'largest absolute separately reconciled monthly contribution; ties are not broken for editorial emphasis',
  summary:selection,extremes,rows:items.map(({key,...p})=>p)});
}

export function investigationMagnitude(unit,taskId){
 const plan=unit?.plan, task=plan?.investigations.find(t=>t.id===taskId);
 if(!task||plan.obligations.some(o=>task.obligationIds.includes(o.id)&&o.criticalScope)||!plan.completion.admittedSource||!plan.completion.statementTied||plan.scope.currency!=='USD'||
  unit?.reporting?.controls?.statementStatus!=='statement-tied')return null;
 const ps=new Map(plan.periods.map(p=>[p.period,p]));
 const model=new Map((unit.artifactModel?.periods??[]).map(p=>[p.period,p]));
 if(ps.size!==plan.periods.length||model.size!==(unit.artifactModel?.periods??[]).length)return null;
 const facts=new Map(plan.facts.map(f=>[f.id,f]));
 const selected=[];
 for(const member of task.checklist){
  if(!member.id||!task.obligationIds.includes(member.id))continue;
  for(const id of member.factIds){
   const f=facts.get(id), source=ps.get(f?.period), row=model.get(f?.period);
   if(!f||f.status!=='reported'||member.period!==f.period||f.scope?.account!==plan.scope.account||f.scope?.tenant!==plan.scope.tenant||f.scope?.currency!=='USD'||
     f.context?.account!==plan.scope.account||f.context?.accountStatus!=='masked-source-token'||!sha(source?.document)||!row)continue;
   const src=f.sourceRefs.filter(r=>r.period===f.period&&r.document===source.document&&Number.isSafeInteger(r.page)&&r.page>0&&(!source.pages||r.page<=source.pages)&&Number.isSafeInteger(r.row)&&r.row>0&&sha(r.digest)
      &&member.sourceRefs?.some(w=>r.document===w.document&&r.page===w.page&&r.row===w.row&&r.digest===w.digest)).sort(locCompare);
   if(!src.length)continue;
   const observation=task.accounting?.observations?.find(o=>o.factId===id);
   const amountField=observation?.effect?.field??'amount';
   if(!['amount','cash'].includes(amountField))continue;
   const numerator=f.values[amountField], den=cents(row.opening), a=cents(numerator);
   if(a===null||a===0n||den===null||den<=0n||
     observation&&(observation.effect?.amount!==numerator||observation.period!==f.period||observation.effect?.currency!=='USD'||
      !observation.sourceRefs?.some(w=>src.some(r=>r.document===w.document&&r.page===w.page&&r.row===w.row&&r.digest===w.digest))))continue;
   selected.push({f,a,den,src,member,numerator,amountField,opening:row.opening});
  }
 }
 if(new Set(selected.map(x=>x.amountField)).size>1)return null;
 selected.sort((a,b)=>abs(a.a)===abs(b.a)?locCompare(a.src[0],b.src[0])||ord(a.f.id,b.f.id):abs(a.a)>abs(b.a)?-1:1);
 const winner=selected[0]; if(!winner)return null;
 const {f,a,den,src,member,numerator,amountField,opening}=winner;
 const bps=(abs(a)*10000n+den/2n)/den, p=bps.toString().padStart(3,'0');
 const percent=bps===0n?'less than 0.01%':p.slice(0,-2)+'.'+p.slice(-2)+'%';
 const dateStatus=f.observedDate?'source-reported':f.dateStatus??'unknown';
 const date=f.observedDate??null;
 return freeze({period:f.period,numerator,denominator:opening,ratioBasisPoints:bps.toString(),percent,factId:f.id,
  obligationId:member.id,sourceRefs:src,openingSource:{period:f.period,document:src[0].document,role:'reported opening'},
  statementText:f.statementText,date,dateStatus,amountField,
  selection:selected.length>1?'largest-supported-observation':'only-supported-observation',
  text:'The '+usd(numerator)+' '+(amountField==='cash'?'cash effect':'reported amount')+' is '+percent+
   ' of '+f.period+' opening account value ('+usd(opening)+'), measured by absolute amount.'});
}

export function buildGuidedReport(unit,view){
 const plan=unit?.plan;
 if(!plan)return null;
 const revision=plan.revision;
 const exact=view&&view.revision===revision;
 const valid=exact&&Array.isArray(view.actionableIds)&&Array.isArray(view.waitingIds)&&!view.journalError;
 const required=plan.investigations.filter(t=>t.band<2);
 const known=new Set(required.map(t=>t.id));
 const actionable=valid?view.actionableIds.filter(id=>known.has(id)):required.filter(t=>t.status==='actionable'&&!t.prerequisiteIds?.length).map(t=>t.id);
 const waits=valid?view.waitingIds.filter(id=>known.has(id)):required.filter(t=>t.status==='awaiting-evidence').map(t=>t.id);
 const drafted=valid?(view.draftedIds??[]).filter(id=>known.has(id)):[];
 const next=plan.investigations.find(t=>t.id===(valid?view.nextTaskId:plan.recommended.taskId))??null;
 const movement=fundedMovement(unit), periodMovements=periodMovement(unit), magnitude=next?investigationMagnitude(unit,next.id):null;
 const status=required.length?[
  actionable.length?noun(actionable.length,'investigation')+' can proceed now.':null,
  drafted.length?noun(drafted.length,'request draft')+' saved locally. Nothing was sent.':null,
  waits.length?noun(waits.length,'investigation')+' '+(waits.length===1?'has':'have')+' prior follow-up notes. Evidence is still outstanding.':null,
  required.length-actionable.length-waits.length-drafted.length>0?'Other investigations depend on open prerequisites.':null,
 ].filter(Boolean).join(' '):'No required investigation is listed for the admitted scope.';
 const nextStep=next?next.question:required.length&&plan.authority.memo?
  'Prepare the Controller draft and retain the open evidence requests.':plan.recommended.rationale;
 const requests=required.map(t=>({id:t.id,title:t.title??t.question,question:t.question,interpretation:t.interpretation??null,periods:t.periods,role:t.proposedRole,
  evidenceReceipt:'Not established',authorizedAcceptance:'Not established',
  status:drafted.includes(t.id)?'Request drafted; not sent':waits.includes(t.id)?'Prior follow-up noted; evidence open':actionable.includes(t.id)?'Can proceed':'Prerequisite open',
  locatorLabels:sourceReferences(t),scope:t.obligationIds,requirements:t.evidenceRequests}));
 return freeze({revision,movement,periodMovements,magnitude,progress:{total:required.length,actionable:actionable.length,waiting:waits.length,drafted:drafted.length,
  underlyingHolds:plan.counts.holds},status,nextStep,nextTaskId:next?.id??null,requests});
}
