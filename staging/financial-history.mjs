import {feasible,PRIMARY_RULES,INCOME_RULES,REALIZED_RULES} from './financial-constraints.mjs';

// A typed monetary source fact is either absent, an explicit marker, or an
// exact printed number. Independently established amounts are kept separately.
// No inferred solution of a constraint is used as either kind of evidence.
export function sourceAmount(part,parse) {
  return part==null ? {state:'absent',value:null} : /^(?:-|--)$/.test(part.value) ? {state:'unreported',value:null} :
    {state:'reported',value:parse(part.value)};
}
export const isKnown=n=>typeof n==='bigint';

const T='year-to-date', C='period';
const groups={primary:PRIMARY_RULES,income:INCOME_RULES,realized:REALIZED_RULES};
const keys={primary:[...new Set(PRIMARY_RULES.flatMap(r=>Object.keys(r.coeff))),'dividend','interest'],
  income:['Taxable','Total','U.S. Government Interest'],
  realized:[...new Set(REALIZED_RULES.flatMap(r=>Object.keys(r.coeff)))]};
const grossDirection={primary:{exchange:1,noncashIn:1,noncashOut:-1},
  realized:{'Long-term Gain':1,'Short-term Gain':1,'Long-term Loss':-1,'Short-term Loss':-1}};

// The known current sub-scope is a directional bound, not an imputed
// cumulative value. Combine it with the printed totals and their unknowns
// in one solve so a missing component cannot hide an impossible subtotal.
export function includedGrossIssue({constraintObservations,underlyingPrimary,currentRealizedGrossBounds}){
  for(const family of ['primary','realized']){
    const observations=constraintObservations.filter(o=>o.family===family&&o.column===T&&
      groups[family].some(r=>Object.hasOwn(r.coeff,o.key)));
    if(!observations.length)continue;
    const anchors=new Map();
    const rules=[...groups[family]];
    for(const [key,direction] of Object.entries(grossDirection[family])){
      const amount=family==='primary'?underlyingPrimary[key]:currentRealizedGrossBounds.get(key);
      if(!isKnown(amount))continue;
      const anchor='#gross-bound|'+key;
      anchors.set(anchor,amount);
      rules.push({equality:false,coeff:{[anchor]:direction,[key]:-direction}});
    }
    const consistent=obs=>feasible(rules,new Map([...anchors,...obs.map(o=>[o.key,o.value])]));
    if(!consistent(observations)){
      let conflict=observations;
      // Isolate pertinent printed cells in bounded time. This never decides
      // acceptance and does not expose values or account identifiers.
      if(observations.length<=40)for(const o of observations){
        const rest=conflict.filter(t=>t.key!==o.key);
        if(!consistent(rest))conflict=rest;
      }
      const o=conflict.at(0)??observations.at(0);
      const labels={opening:'Beginning Account Value',closing:'Ending Account Value',additions:'Additions',
        subtractions:'Subtractions',deposit:'Deposits',withdrawal:'Withdrawals',summaryFees:'Transaction Costs',
        exchange:'Exchanges In',noncashIn:'Securities Transferred In',noncashOut:'Transfers Between Fidelity Accounts',
        investment:'Change in Investment Value'};
      const refs=conflict.filter((x,i,arr)=>arr.findIndex(y=>y.key===x.key)===i).slice(0,4)
        .map(x=>(labels[x.key]??x.key)+' at page '+x.page+', extracted row '+x.row).join('; ');
      return 'Page '+o.page+', extracted row '+o.row+': Inconsistent year-to-date '+family+
        ' controls: reported cumulative activity cannot include the supported current-period gross activity'+
        (refs?' ('+refs+')':'')+'. Compare the reported totals and supporting rows.';
    }
  }
  return null;
}
const index=p=>Number(p.slice(0,4))*12+Number(p.slice(5,7));
const moves=(d,family,key)=>family==='primary'?d.underlyingPrimary?.[key]:
  key==='U.S. Government Interest'?null:d.expectedEconomicScope?.get(key);
const scoped=(d,family,column)=>d.constraintObservations?.filter(o=>o.family===family&&o.column===column&&isKnown(o.value))??[];
const zero={coeff:new Map(),constant:0n};
const constant=n=>({coeff:new Map(),constant:n});
const variable=id=>({coeff:new Map([[id,1]]),constant:0n});
function append(a,b,k=1){
  const out=new Map(a.coeff);
  for(const [v,c] of b.coeff){const n=(out.get(v)??0)+c*k;if(n)out.set(v,n);else out.delete(v);}
  return {coeff:out,constant:a.constant+BigInt(k)*b.constant};
}
function equation(lhs,rhs){return {terms:append(lhs,rhs,-1),equality:true};}
function bound(lhs,rhs){return {terms:append(lhs,rhs,-1),equality:false};}
const instantiate=(r,expressions)=>({equality:r.equality,terms:Object.entries(r.coeff).reduce((a,[k,c])=>append(a,expressions.get(k),c),zero)});
const locate=(d,o,i)=>'document '+(d.sourceCoverage.inputIndex??i+1)+', page '+o.page+', extracted row '+o.row;
function actor(rows,family){
  // Potentially incomplete temporal histories are symbolic. Exact intervening
  // activity is substituted as an offset instead of exploding the solver.
  const equations=[],observations=[];
  let previous=null;
  for(const [i,d] of rows.entries()){
    const p=d.control.period,now=new Map(),change=new Map(),jan=p.endsWith('-01');
    for(const k of keys[family]){
      const contribution=moves(d,family,k);
      if(family==='primary'&&k==='opening'){
        now.set(k,previous?.get(k)??(jan&&isKnown(contribution)?constant(contribution):variable(family+'|'+i+'|'+k)));continue;
      }
      if(family==='primary'&&k==='closing'){
        now.set(k,isKnown(contribution)?constant(contribution):variable(family+'|'+i+'|'+k));continue;
      }
      const link=!(family==='primary'&&k==='summaryFees');
      const start=previous&&link?previous.get(k):jan&&link?zero:null;
      const next=start&&isKnown(contribution)?append(start,constant(contribution)):variable(family+'|'+i+'|'+k);
      now.set(k,next);
      change.set(k,start?append(next,start,-1):isKnown(contribution)?constant(contribution):variable(family+'|'+i+'|month|'+k));
      if(family==='realized'&&Object.hasOwn(grossDirection.realized,k)){
        const partial=d.currentRealizedGrossBounds?.get(k);
        if(!isKnown(contribution)&&isKnown(partial)){
          const moving=change.get(k),knownBound=constant(partial);
          equations.push(grossDirection.realized[k]===1?bound(knownBound,moving):bound(moving,knownBound));
        }
      }
      if(!start&&link&&(family==='realized'||family==='primary'&&['exchange','noncashIn','noncashOut'].includes(k))){
        if(k.endsWith('Gain')||k==='exchange'||k==='noncashIn')equations.push(bound(change.get(k),next));
        if(k.endsWith('Loss')&&!k.startsWith('Net ')||k==='noncashOut')equations.push(bound(next,change.get(k)));
      }
    }
    const hasGov=scoped(d,family,T).some(o=>o.key==='U.S. Government Interest');
    const rules=groups[family].filter(r=>family!=='income'||hasGov||r.id!=='government-within-taxable');
    equations.push(...rules.map(r=>instantiate(r,now)));
    if(family==='realized'||family==='income'){
      // The realized identities also apply to intervening unprinted movements.
      // Government interest has no independently classified current activity;
      // do not force a zero or a monotonic historical transition for that field.
      const currentRules=family==='realized'?groups.realized:groups.income.filter(r=>r.id==='taxable-total');
      equations.push(...currentRules.map(r=>instantiate(r,change)));
    }
    for(const o of scoped(d,family,T))observations.push({equation:equation(now.get(o.key),constant(o.value)),label:o.key,location:locate(d,o,i)});
    if(family==='realized'||family==='income'){
      for(const o of scoped(d,family,C))if(change.has(o.key)&&o.key!=='U.S. Government Interest'&&!isKnown(moves(d,family,o.key)))
        observations.push({equation:equation(change.get(o.key),constant(o.value)),label:o.key+' (current)',location:locate(d,o,i)});
    }
    previous=now;
  }
  // Feasible() expects homogeneous constraints and a map of observed variables.
  // One synthetic scalar at 1 transports constants; it is never a source fact.
  const checked=(obs)=>{
    const specs=[...equations,...obs.map(o=>o.equation)].map(({terms,equality})=>{
      const coeff=Object.fromEntries(terms.coeff);
      // The engine's integer coefficients are JavaScript BigInt-compatible;
      // document amounts may exceed safe Number range, so keep this BigInt.
      coeff['#constant']=terms.constant;
      return {coeff,equality};
    });
    return feasible(specs,new Map([['#constant',1n]]));
  };
  if(checked(observations))return null;
  let conflict=observations;
  // Bounded diagnostic minimization. The release decision never depends on
  // whether every redundant source reference can be removed.
  if(observations.length<=40)for(const o of observations){const attempt=conflict.filter(x=>x!==o);if(!checked(attempt))conflict=attempt;}
  const refs=(conflict.length?conflict:observations).slice(0,4).map(o=>o.label+' ('+o.location+')');
  return `Inconsistent comparable ${family} history${refs.length?': '+refs.join('; '):''}. Reconcile the reported figures and intervening activity.`;
}

export function comparableHistoryIssues(rows){
  const grouped=new Map(),order=[];
  for(const d of rows){
    // A shared printed full token is comparable source scope, not proof of
    // legal account identity or ledger authority. Never use a masked suffix.
    if(d.scopeAccount==null)continue;
    const p=d.control.period,key=p.slice(0,4)+'|'+d.scopeAccount;
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(d);
  }
  for(const group of grouped.values()){
    let block=[];
    for(const d of group){
      if(block.length&&index(d.control.period)!==index(block.at(-1).control.period)+1){if(block.length>1)order.push(block);block=[];}
      block.push(d);
    }
    if(block.length>1)order.push(block);
  }
  const problems=[];
  for(const block of order)for(const f of Object.keys(groups)){
    try{const p=actor(block,f);if(p)problems.push(p);}
    catch(e){
      if(!/Financial constraint (?:complexity|precision) limit/.test(e?.message??''))throw e;
      problems.push('Comparable '+f+' history exceeded the financial constraint resource limit. Split the review and reconcile the original statements before relying on the result.');
    }
  }
  return problems;
}
