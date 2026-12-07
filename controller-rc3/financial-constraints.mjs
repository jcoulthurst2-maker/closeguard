/** Exact, bounded feasibility of reported financial relationships.
 * Values are signed fixed-point integers supplied by the typed parser.
 * A feasible relationship is NOT proof of an unobserved amount. No value is
 * imputed or returned by this module. Same-document scope is the caller's
 * validated single-account statement; columns are isolated by period role,
 * except for explicit same-scope gross inclusion constraints.
 */
const eq=(id,coeff)=>({id,coeff,equality:true});
const le=(id,coeff)=>({id,coeff,equality:false});
const rule=(r)=>Object.freeze({...r,coeff:Object.freeze(r.coeff)});
export const REALIZED_RULES=Object.freeze([
 ...['Long','Short'].flatMap(t=>{
   const gain=t+'-term Gain',loss=t+'-term Loss',net='Net '+t+'-term Gain/Loss';
   return [le(t+'-gain-nonnegative',{[gain]:-1}),le(t+'-loss-nonpositive',{[loss]:1}),eq(t+'-net-sum',{[net]:1,[gain]:-1,[loss]:-1})];
 }),eq('combined-net-sum',{'Net Gain/Loss':1,'Net Long-term Gain/Loss':-1,'Net Short-term Gain/Loss':-1})
].map(rule));
export const INCOME_RULES=Object.freeze([
 eq('taxable-total',{'Taxable':1,'Total':-1}),
 le('government-nonnegative',{'U.S. Government Interest':-1}),
 le('government-within-taxable',{'U.S. Government Interest':1,'Taxable':-1})
].map(rule));
export const PRIMARY_RULES=Object.freeze([
 eq('primary-roll-forward',{closing:1,opening:-1,additions:-1,subtractions:-1,noncashOut:-1,investment:-1}),
 eq('primary-additions',{additions:1,deposit:-1,exchange:-1,noncashIn:-1}),
 eq('primary-subtractions',{subtractions:1,withdrawal:-1,summaryFees:-1}),
 le('incoming-exchange-domain',{exchange:-1}),le('securities-in-domain',{noncashIn:-1}),
 le('securities-out-domain',{noncashOut:1}),le('charge-domain',{summaryFees:1})
].map(rule));
const groupKeys=(rules)=>new Set(rules.flatMap(r=>Object.keys(r.coeff)));
const realizedKeys=groupKeys(REALIZED_RULES),incomeKeys=groupKeys(INCOME_RULES),primaryKeys=groupKeys(PRIMARY_RULES);
const allowed={realized:realizedKeys,income:incomeKeys,primary:primaryKeys};
const gcd=(a,b)=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b){const t=a%b;a=b;b=t;}return a;};
const LIMIT=4096;
const MAX_COEFF=10n**36n;
// Fourier-Motzkin eliminates unknowns from a finite system of inequalities.
// All arithmetic stays exact. A resource limit is a manual-review failure,
// never permission to accept. Rational feasibility is a necessary condition,
// not independent verification or a constructed historical amount.
export function feasible(rules,known){
 const names=[...groupKeys(rules)].filter(k=>!known.has(k)).sort();
 let system=[];
 for(const r of rules){
   let b=0n;for(const [k,c] of Object.entries(r.coeff))if(known.has(k))b-=BigInt(c)*known.get(k);
   const a=names.map(k=>BigInt(r.coeff[k]??0));
   system.push({a,b});if(r.equality)system.push({a:a.map(x=>-x),b:-b});
 }
 function simplify(rows){
   const unique=new Map();
   for(const {a,b} of rows){
     if(a.every(x=>x===0n)){if(b<0n)return null;continue;}
     let g=a.reduce((n,x)=>gcd(n,x),gcd(0n,b));if(g===0n)g=1n;
     const v=a.map(x=>x/g),rhs=b/g;
     if([...v,rhs].some(x=>x>MAX_COEFF||x< -MAX_COEFF))throw Error('Financial constraint precision limit; manual review required.');
     const key=v.join(',');const prev=unique.get(key);if(!prev||rhs<prev.b)unique.set(key,{a:v,b:rhs});
     if(unique.size>LIMIT)throw Error('Financial constraint complexity limit; manual review required.');
   }
   return [...unique.values()];
 }
 system=simplify(system);if(system===null)return false;
 for(let left=names.length;left>0;left--){
   // Choose the lowest-cost elimination order deterministically.
   let index=0,cost=Infinity;
   for(let j=0;j<left;j++){
     const p=system.filter(r=>r.a[j]>0n).length,n=system.filter(r=>r.a[j]<0n).length;
     if(p*n<cost){index=j;cost=p*n;}
   }
   const pos=[],neg=[],zero=[];for(const r of system)(r.a[index]>0n?pos:r.a[index]<0n?neg:zero).push(r);
   if(pos.length*neg.length+zero.length>LIMIT)throw Error('Financial constraint complexity limit; manual review required.');
   const omit=a=>a.filter((_,j)=>j!==index),rows=zero.map(r=>({a:omit(r.a),b:r.b}));
   for(const p of pos)for(const n of neg){const x=-n.a[index],y=p.a[index];rows.push({a:omit(p.a.map((v,j)=>v*x+n.a[j]*y)),b:p.b*x+n.b*y});}
   system=simplify(rows);if(system===null)return false;
 }
 return true;
}
export function createFinancialRegistry({period}){
 if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period))throw Error('Invalid financial constraint period.');
 const records=new Map();
 const loc=o=>'page '+o.page+', extracted row '+o.row;
 function observe({family,column,key,value,page,row,span}){
   if(!allowed[family]?.has(key)||!['period','year-to-date'].includes(column)||typeof value!=='bigint'||!Number.isInteger(page)||page<1||!Number.isInteger(row)||row<1||!span||!Number.isInteger(span.start)||!Number.isInteger(span.end)||span.start<0||span.end<=span.start)throw Error('Unsupported financial constraint observation; manual review required.');
   const id=family+'|'+column+'|'+key,o={family,column,key,value,page,row,span};
   const prior=records.get(id);
   if(prior&&prior.value!==value)throw Error('Page '+page+', extracted row '+row+': Conflicting '+column+' '+key+' with '+loc(prior)+'. Verify source scope.');
   if(!prior)records.set(id,o);
 }
 function validate({currentGross=new Map()}={}){
   const result=[];
   for(const family of ['primary','income','realized'])for(const column of ['period','year-to-date']){
     const obs=[...records.values()].filter(r=>r.family===family&&r.column===column);if(!obs.length)continue;
     const known=new Map(obs.map(o=>[o.key,o.value]));
     let rules=family==='primary'?PRIMARY_RULES:family==='realized'?REALIZED_RULES:INCOME_RULES;
     // Net income may be negative due to adjustments. A missing government
     // subset is not a printed zero, and its absent scope cannot impose a
     // gross sign on a net total. Only a stated subset invokes that bound.
     if(family==='income'&&!known.has('U.S. Government Interest'))rules=rules.filter(r=>r.id==='taxable-total');
     if(!feasible(rules,known)){
       // Reduce to a deterministic irreducible conflicting observation set;
       // do not print account identifiers or private amounts in the message.
       let conflict=[...obs];for(const o of obs){const trial=conflict.filter(x=>x!==o);if(!feasible(rules,new Map(trial.map(x=>[x.key,x.value]))))conflict=trial;}
       const first=conflict.at(-1)??obs.at(-1);
       throw Error('Page '+first.page+', extracted row '+first.row+': Inconsistent '+column+' '+family+' financial relationships ('+conflict.map(o=>o.key+' at '+loc(o)).join('; ')+'). Reconcile the reported controls; missing history is not assumed.');
     }
     result.push({period,family,column,observations:obs.length,ruleIds:rules.map(r=>r.id),status:'consistent-not-verification'});
   }
   // Join current and cumulative realized controls only through the documented
   // gross domains. Net totals are not monotone. Underlying current sale
   // activity may establish a lower/upper bound even without a printed gross
   // subtotal. No synthetic observation is added to the trusted manifest.
   const current='period|',ytd='year-to-date|';
   const paired=[...records.values()].filter(o=>o.family==='realized');
   if(paired.some(o=>o.column==='year-to-date')){
     const grossKeys=['Long-term Gain','Long-term Loss','Short-term Gain','Short-term Loss'];
     const joined=[...['period','year-to-date'].flatMap(column=>REALIZED_RULES.map(r=>({...r,id:column+'-'+r.id,coeff:Object.fromEntries(Object.entries(r.coeff).map(([k,v])=>[column+'|'+k,v]))}))),...grossKeys.map(k=>le('cumulative-includes-'+k,{[current+k]:k.endsWith('Gain')?1:-1,[ytd+k]:k.endsWith('Gain')?-1:1}))];
     const known=new Map(paired.map(o=>[o.column+'|'+o.key,o.value]));
     for(const k of grossKeys){const v=currentGross.get(k);if(typeof v==='bigint'){
       if(known.has(current+k)&&known.get(current+k)!==v)throw Error('Current realized gross control disagrees with underlying activity.');known.set(current+k,v);
     }}
     if(!feasible(joined,known)){
       const o=paired.filter(o=>o.column==='year-to-date').at(-1);
       throw Error('Page '+o.page+', extracted row '+o.row+': Inconsistent cumulative realized controls: year-to-date gross activity must include current-period gross activity. Reconcile the printed realized figures.');
     }
     result.push({period,family:'realized',column:'current-and-cumulative',observations:paired.length,ruleIds:joined.map(r=>r.id),status:'consistent-not-verification'});
   }
   return result;
 }
 return Object.freeze({observe,validate});
}
