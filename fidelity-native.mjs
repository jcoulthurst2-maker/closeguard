import {createFinancialRegistry} from './financial-constraints.mjs';
import {sourceAmount,isKnown,comparableHistoryIssues,includedGrossIssue} from './financial-history.mjs';
import {pipeFields, typedPipeCells} from './financial-cells.mjs';
import {fidelityCoverage} from './source-coverage.mjs';
import {cellSpan} from './financial-cells.mjs';
import {headingClaim} from './account-identity.mjs';
/** Browser port of v0.6 fidelity.py. All arithmetic is fixed-point (10^-6), not float. */
const RE_HUNDRED=10000n, RE_THOUSAND=1000n, ONE=1000000n;
export const CATS=['deposit','withdrawal','exchange','dividend','interest','fee','internal_trade','noncash_transfer','equity_sale'];
// All profiles consume these complete scalar tokens.  An adjacent digit,
// punctuation, unexpected field, or unsupported representation is not ignored.
const N=String.raw`(?:\d{1,16}|\d{1,3}(?:,\d{3}){1,5})`;
const M=String.raw`(?:[-+]\$?|\$[-+]?)?${N}\.\d{2}`;
const decimal=String.raw`(?:[-+]\$?|\$[-+]?)?${N}(?:\.\d{1,6})?`;
const moneyOrDash=String.raw`(?:${M}|-)`;
const numberOrDash=String.raw`(?:${decimal}|-)`;
const percent=String.raw`(?:${N}(?:\.\d{1,6})?%)`;
const spaced=' +', col=' {2,}';
const dateField=String.raw`\d\d/(?:\d\d)?`;
const role=(name,unit=null,disposition='profile-verified')=>({name,unit,disposition});
const label=role('reported-label'), usd=(name,disposition)=>role(name,'USD',disposition);
const shareScalar=String.raw`[-+]?${N}\.\d{1,6}`;
const quantity=role('reported-quantity','shares');
const unitPrice=role('reported-unit-price','USD/share');
const marker=role('not-reported-marker',null,'not-reported');
const identifier=role('reported-identifier',null,'source-reported');
const sourceDate=role('settlement-date','date', 'source-reported');
const transactionType=role('reported-activity-type',null,'source-reported');
const bounded=(specification)=>({
 re:new RegExp('^'+specification.map(x=>typeof x==='string'?x:'('+x[0]+')').join('')+'$','d'),
 roles:specification.filter(x=>Array.isArray(x)).map(x=>x[1])
});
function matchFields(spec,text){
 const m=spec.re.exec(text);if(!m)return null;
 return spec.roles.map((type,i)=>({type,value:m[i+1],start:m.indices[i+1][0],end:m.indices[i+1][1]}));
}
function toCells(row,fields,scope){return fields.map(({type,value,start,end})=>{
 const t=value==='-'||value==='--'?{...type,disposition:'not-reported'}:type;
 return cellSpan(row.text,start,end,t.name,t.unit,t.disposition,scope);
});}
const findValue=(fields,name)=>fields.find(x=>x.type.name===name)?.value;
const ref=String.raw`(?:WD|WR)\d{1,16}`, securityID=String.raw`[A-Z0-9]{6,12}`, sourceAccount=String.raw`\d{2,4}(?:-\d{2,12})?-\d{1,6}`;
const instrumentText=String.raw`[A-Z][A-Z .&'(),/\-]{1,75}?`;
const amountField=usd('reported-activity-amount');
const regulatoryCost=usd('reported-tax-basis','source-reported');
const activities={
 deposit:[bounded([[dateField,sourceDate],spaced,['Wire Trans From Bank|Adj Wire From Bank',transactionType],spaced,[M,amountField]])],
 withdrawal:[bounded([[dateField,sourceDate],spaced,['Wire Tfr To Bank|Adjust Wire To Bank',transactionType],spaced,[ref,identifier],spaced,[M,amountField]]),
   bounded([[dateField,sourceDate],spaced,['Wire Tfr To Bank|Adjust Wire To Bank',transactionType],spaced,[M,amountField]])],
 exchange:[bounded([[dateField,sourceDate],spaced,[sourceAccount,identifier],spaced,['Transferred From',transactionType],spaced,['-',marker],spaced,['-',marker],spaced,[M,amountField]])],
 fee:[bounded([[dateField,sourceDate],spaced,['WIRE FEE',label],spaced,[ref,identifier],spaced,['Journaled',transactionType],spaced,['-',marker],spaced,['-',marker],spaced,['-',marker],spaced,[M,amountField]])],
 income:[bounded([[dateField,sourceDate],spaced,['CASH|FIDELITY GOVERNMENT CASH',label],spaced,[securityID,identifier],spaced,['Interest Earned|Dividend Received',transactionType],spaced,['-',marker],spaced,['-',marker],spaced,[M,amountField]])],
 trade:[bounded([[dateField,sourceDate],spaced,['FIDELITY GOVERNMENT CASH',label],spaced,[securityID,identifier],spaced,['You Sold|You Bought',transactionType],spaced,[shareScalar,quantity],spaced,[numberOrDash,unitPrice],spaced,['-',marker],spaced,[M,amountField]]),
   bounded([[dateField,sourceDate],spaced,[instrumentText,label],spaced,[String.raw`(?=[A-Z0-9]{0,8}\d)[A-Z0-9]{9}`,identifier],spaced,['You Sold',transactionType],spaced,[shareScalar,quantity],spaced,[decimal,unitPrice],spaced,[String.raw`${moneyOrDash}(?: f)?`,regulatoryCost],spaced,[moneyOrDash,usd('reported-transaction-cost')],spaced,[M,amountField]])],
 noncash_transfer:[bounded([[dateField,sourceDate],spaced,[instrumentText,label],spaced,[String.raw`(?=[A-Z0-9]{0,8}\d)[A-Z0-9]{9}`,identifier],spaced,['Received From You',transactionType],spaced,[shareScalar,quantity],spaced,[decimal,unitPrice],spaced,['-',marker]]),
   bounded([[dateField,sourceDate],spaced,[instrumentText,label],spaced,[String.raw`(?=[A-Z0-9]{0,8}\d)[A-Z0-9]{9}`,identifier],spaced,['Transferred To',transactionType],spaced,[shareScalar,quantity],spaced,[decimal,unitPrice],spaced,['-',marker],spaced,['-',marker]])]
};
const coreVariants=[];
for(const [side,caption] of [['You Bought|You Sold','CASH @'],['Reinvestment','CASH NET INT REINVEST']]){
 for(const reportedCaption of [true,false]){
  if(!reportedCaption&&side==='Reinvestment')continue;
  const spec=[[dateField,sourceDate],spaced,['[Cc][Aa][Ss][Hh]',label],spaced,[side,transactionType],spaced];
  if(reportedCaption){
   spec.push([caption,label],spaced);
   if(caption==='CASH @')spec.push(['1',role('narrative-unit-price','USD/share')],spaced);
  }
  spec.push([shareScalar,quantity],spaced,[decimal,unitPrice],spaced,[M,usd('cash-movement')],spaced,[moneyOrDash,usd('running-cash-balance')]);
  coreVariants.push(bounded(spec));
 }
}
const transactionValueOne=bounded([['VALUE OF TRANSACTION',label],spaced,[M,usd('noncash-transaction-value')]]);
const transactionValueLabel=bounded([[sourceAccount,identifier],spaced,['VALUE OF TRANSACTION',label]]);
const transactionValuePlain=bounded([['VALUE OF TRANSACTION',label]]);
const transactionValueAmount=bounded([[M,usd('noncash-transaction-value')]]);
const firstMatch=(variants,text)=>variants.map(v=>matchFields(v,text)).find(Boolean);
const DT=/^(\d\d\/\d\d|\d\d\/)\s+/;
const PERIOD=/\b([A-Za-z]+) 1, (\d{4}) - ([A-Za-z]+) (\d{1,2}), (\d{4})/;
const MONTHS='January February March April May June July August September October November December'.split(' ');
const SECTIONS=new Map(Object.entries({'Securities Bought & Sold':'trade','Securities Transferred In':'noncash_transfer','Transfers Between Fidelity Accounts':'noncash_transfer','Dividends, Interest & Other Income':'income','Other Activity Out':'fee','Deposits':'deposit','Exchanges In':'exchange','Withdrawals':'withdrawal','Core Fund Activity':'core'}));
const SUMMARY={additions:'Additions',subtractions:'Subtractions',deposit:'Deposits',withdrawal:'Withdrawals',exchange:'Exchanges In',noncashIn:'Securities Transferred In',noncashOut:'Transfers Between Fidelity Accounts',summaryFees:'Transaction Costs, Fees & Charges',investment:'Change in Investment Value',dividend:'Dividends',interest:'Interest'};
const SUM_OPTIONAL=new Set(['noncashIn','noncashOut','summaryFees']);
const SUBTOTALS=new Map(Object.entries({'Total Deposits':'deposit','Total Withdrawals':'withdrawal','Total Exchanges In':'exchange','Total Other Activity Out':'fee','Total Dividends, Interest':'income','Net Securities Bought & Sold':'trade','Total Core Fund Activity':'core'}));
const GROSS=['depositsPositive','depositsNegative','withdrawalsNegative','withdrawalsPositive','noncashIn','noncashOut'];
const ESC=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const v=(obj,k)=>obj[k]??0n;
const add=(obj,k,n)=>{obj[k]=v(obj,k)+n};
const table=()=>Object.create(null);
const ensure=(cond,why)=>{if(!cond)throw Error(why)};
const abs=n=>n<0n?-n:n;
// Fixed-direction gross domains are local to the supported Fidelity profile.
// Other summary labels are not declarations of a gross-only scope. In
// particular, deposit and withdrawal totals include signed adjustment rows.
const PRIMARY_GROSS=Object.freeze({exchange:1n,noncashIn:1n,noncashOut:-1n});
const SUPPLEMENTAL_GROSS=Object.freeze({'Long-term Gain':1n,'Short-term Gain':1n,'Long-term Loss':-1n,'Short-term Loss':-1n});
const stated=p=>p?.value!==undefined&&p.value!=='-'&&p.value!=='--';
function assertDirection(where,label,scope,raw,amount,direction,description='signed gross direction'){
 if(!stated(raw))return;
 ensure(direction*amount>=0n,where+scope+' '+label+' conflicts with the supported '+description+' (expected '+(direction===1n?'nonnegative':'nonpositive')+'). Confirm source scope and custodian sign convention before proceeding.');
}
function grossPair(where,label,parts,values,direction){
 assertDirection(where,label,'Current-period',parts[0],values[0],direction);
 assertDirection(where,label,'Year-to-date',parts[1],values[1],direction);
 if(stated(parts[0])&&stated(parts[1]))ensure(direction*values[1]>=direction*values[0],
   where+'Year-to-date '+label+' has less gross activity than the included month. Verify the printed amounts and reporting scope.');
}

function val(s){
 if(s==='-')return 0n;
 const t=s.replace(/[$,]/g,'').match(/^([-+]?)(\d{1,16})(?:\.(\d{1,6}))?$/);
 ensure(t,'Unsupported numeric precision or amount length.');
 return (t[1]==='-'?-1n:1n)*(BigInt(t[2])*ONE+BigInt((t[3]??'').padEnd(6,'0')));
}
function fm(x,n=2){
 const step=n===2?RE_HUNDRED:RE_THOUSAND;
 ensure(x%step===0n,'Statement precision cannot be represented exactly.');
 const a=abs(x)/step,p=10n**BigInt(n); return (x<0n?'-':'')+a/p+'.'+String(a%p).padStart(n,'0');
}
const mapMoney=x=>Object.fromEntries(Object.entries(x).map(([k,n])=>[k,fm(n)]));
const dateMonthLength=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate();
function labelMatch(line,label){
 return new RegExp(String.raw`(?:^|\s{3,})${ESC(label)}\s{2,}(?=[+\-\$\d])`).exec(line)
  ?? (['Change in Investment Value','Ending Account Value'].includes(label)?new RegExp(String.raw`^${ESC(label)}\s*\**\s{2,}`).exec(line):null);
}
const sectionControls={
 'Total Deposits':'deposit','Total Withdrawals':'withdrawal','Total Exchanges In':'exchange','Total Other Activity Out':'fee',
 'Total Dividends, Interest & Other Income':'income','Net Securities Bought & Sold':'trade','Total Core Fund Activity':'core'
};
function columnFields(txt){
 const spans=[];for(const m of txt.matchAll(/(?:^| {2,})(\S(?:(?! {2,}).)*?)(?= {2,}|$)/gd)){
  const [start,end]=m.indices[1];spans.push({start,end,value:m[1]});
 }
 return spans;
}
const asTyped=(part,type)=>({...part,type});
const cashAmountRe=new RegExp('^'+numberOrDash+'$');
const holdingsWeightRe=/^\d{1,3}%?$/;
function subtotalFields(name,l){
 const specs=[];
 for(const [n,description] of [
  [1,['section-total']],
  ...(['Total Other Activity Out','Net Securities Bought & Sold'].includes(name)?[[2,['section-separate-cost','section-total']]]:[]),
  ...(/^Total Securities (?:Bought|Sold)$/.test(name)?[[2,['section-tax-basis','section-total']],[3,['section-tax-basis','section-separate-cost','section-total']]]:[])
 ]){
  const spec=[[ESC(name),label]];
  for(const x of description)spec.push(col,[numberOrDash,usd(x,x==='section-tax-basis'?'source-reported-aggregate':'profile-verified')]);
  if(n===description.length)specs.push(bounded(spec));
 }
 const f=firstMatch(specs,l.text);
 ensure(f,'Unconsumed or invalid financial field in '+name+'.');
 return f;
}
export function parseFidelity(ev){
 const pages=ev.pages, summary=pages[1]?.lines??[], coverage=fidelityCoverage(ev);
 ensure(pages.length===ev.pageCount&&!ev.emptyPages.length,'Incomplete or non-text statement pages.');
 for(let i=0;i<pages.length;i++){
   const marks=pages[i].lines.filter(l=>/^\d+ of \d+$/.test(l.text));
   const m=marks[0]?.text.split(' of ');
   const loc='Page '+(i+1)+(marks.length?', extracted row '+marks.at(-1).row:'')+': ';
   ensure(marks.length===1&&+m[0]===i+1&&+m[1]===pages.length&&pages[i].page===i+1,loc+'Printed page sequence or page count mismatch.');
 }
 const s=summary.map(l=>l.text).join('\n');
 ensure(['INVESTMENT REPORT','Account Summary','Beginning Account Value','Fidelity Government Cash Reserves'].every(x=>s.includes(x)),'Unsupported Fidelity layout; use the existing manual-mapping workflow.');
 const date=PERIOD.exec(s);
 ensure(date&&date[1]===date[3]&&date[2]===date[5],'Expected monthly statement period.');
 const month=MONTHS.indexOf(date[1])+1,year=+date[2],period=date[2]+'-'+String(month).padStart(2,'0');
 ensure(month>0&&year>=1000&&+date[4]===dateMonthLength(year,month),'Invalid or incomplete statement month.');
 const financialRegistry=createFinancialRegistry({period}),constraintObservations=[];
 const observe=(family,key,amount,field,page,row,i)=>{
   if(!isKnown(amount))return;
   const record={family,column:i?'year-to-date':'period',key,value:amount,page,row,span:{start:field.start,end:field.end}};
   constraintObservations.push(record);
   if(family!=='primary'||!['dividend','interest'].includes(key))financialRegistry.observe(record);
 };
 const summarySideTable=['U.S. Government Interest','Total'];
 const sidePart=[col,['Percent of',label]];
 const sideRows=summarySideTable.map(name=>[col,[ESC(name),label],col,[moneyOrDash,usd('supplementary-period')],col,[moneyOrDash,usd('supplementary-year-to-date')]]);
 const primaryDefs=new Map(),primaryObservations=new Map(),printedPrimary=[],supplementalSource=[];
 
 const openName='Beginning Account Value',closeName='Ending Account Value';
 const labelByKind=new Map(Object.entries(SUMMARY).map(([kind,label])=>[label,kind]));
 const observedWhere=(o)=>'Page '+o.page+', extracted row '+o.row+': ';
 function field(name,optional=false,lines=summary){
   const page=lines===summary?2:1,inputKey=page+':'+name;
   if(primaryObservations.has(inputKey))return primaryObservations.get(inputKey)?.values??[null,null];
   const found=lines.filter(l=>labelMatch(l.text,name));
   if(!found.length&&optional){primaryObservations.set(inputKey,null);return [null,null];}
   ensure(found.length===1,found.length>1?'Page '+page+', extracted row '+found.at(-1).row+': Duplicate or ambiguous statement summary field: '+name:'Page '+page+': Missing statement summary field: '+name);
   const l=found[0],amount=name===openName||name===closeName?M:moneyOrDash,
     begin=[[ESC(name)+(name===closeName||name==='Change in Investment Value'?'(?: +\\*{1,2})?':''),label],col,[amount,usd('period-value','source-reported')],col,[amount,usd('year-to-date-value','source-reported')]];
   if(!primaryDefs.has(name))primaryDefs.set(name,[bounded(begin),bounded([...begin,...sidePart]),...sideRows.map(x=>bounded([...begin,...x]))]);
   const f=firstMatch(primaryDefs.get(name),l.text);
   ensure(f,'Page '+page+', extracted row '+l.row+': Unconsumed or invalid financial field in '+name+'.');
   const o={name,page,row:l.row,line:l,kind:labelByKind.get(name)??(name===openName?'opening':'closing'),
     fields:f.slice(0,3),values:f.slice(1,3).map(part=>sourceAmount(part,val).value)};
   if(Object.hasOwn(PRIMARY_GROSS,o.kind))grossPair(observedWhere(o),name,o.fields.slice(1),o.values,PRIMARY_GROSS[o.kind]);
   // Charges have an outflow sign in the supported presentation, but no
   // established distinct activity scope for a historical magnitude proof.
   if(o.kind==='summaryFees')for(const [i,n] of o.values.entries())
     assertDirection(observedWhere(o),name,i?'Year-to-date':'Current-period',o.fields[i+1],n,-1n,'signed charge direction');
   for(const [i,f] of o.fields.slice(1).entries())observe('primary',o.kind,o.values[i],f,page,l.row,i);
   primaryObservations.set(inputKey,o);printedPrimary.push(o);
   coverage.mark(page,l,'support',null,toCells(l,o.fields,'statement:'+name));
   return o.values;
 }
 function holding(name){
   const found=summary.filter(l=>labelMatch(l.text,name));
   ensure(found.length===1,found.length>1?'Page 2, extracted row '+found.at(-1).row+': Duplicate ending holding: '+name:'Missing ending holding: '+name);
   const l=found[0],base=[[ESC(name),label],col,[moneyOrDash,usd('ending-holding-value')]];
   const f=firstMatch([bounded(base),bounded([...base,col,[String.raw`\d{1,3}%?`,role('holding-weight','percent')]])],l.text);
   ensure(f,'Page 2, extracted row '+l.row+': Unconsumed or invalid ending holding field.');
   coverage.mark(2,l,'support',null,toCells(l,f,'top-holdings:'+name));
   return sourceAmount(f[1],val).value;
 }
 const [opening,yearOpening]=field(openName),[closing,yearClosing]=field(closeName);
 const anchorOpen=primaryObservations.get('2:'+openName),anchorClose=primaryObservations.get('2:'+closeName);
 ensure(month!==1||yearOpening===opening,observedWhere(anchorOpen)+'January beginning and year-to-date opening balances disagree.');
 ensure(yearClosing===closing,observedWhere(anchorClose)+'Current-period and year-to-date ending balances disagree.');
 const monthly={},ytd={};
 for(const [k,name] of Object.entries(SUMMARY))[monthly[k],ytd[k]]=field(name,SUM_OPTIONAL.has(k));
 const cashPrinted=holding('Cash'),fundPrinted=holding('Fidelity Government Cash Reserves'),cover=pages[0].lines;
 ensure(cover.some(x=>x.text===date[0]),'Cover and summary period mismatch.');
 let coverChecks=0;
 for(const name of ['Beginning Account Value','Ending Account Value','Additions','Subtractions','Transfers Between Fidelity Accounts','Change in Investment Value']){
   const opt=name==='Transfers Between Fidelity Accounts',a=field(name,opt,cover),b=field(name,opt);
   ensure(a.every((x,i)=>!isKnown(x)||!isKnown(b[i])||x===b[i]),primaryObservations.get('1:'+name)?observedWhere(primaryObservations.get('1:'+name))+'Cover/summary mismatch: '+name:'Cover/summary mismatch: '+name);coverChecks+=2;
 }
 if(isKnown(monthly.summaryFees)&&monthly.summaryFees!==0n){
   const o=primaryObservations.get('2:'+SUMMARY.summaryFees);
   throw Error(observedWhere(o)+'Nonzero summary transaction charges have no supported distinct activity scope. Reconcile the charges against source detail.');
 }
 const hp=pages.filter(p=>p.lines.some(l=>l.text==='Holdings'));
 ensure(hp.length===1,'Expected one supported detailed holdings page.');
 const hl=hp[0].lines,detailedHoldings=table(),provedHoldings=table();
 for(const [name,expected] of [['CASH',cashPrinted],['FIDELITY GOVERNMENT CASH RESERVES',fundPrinted]]){
   const ts=hl.filter(l=>new RegExp(String.raw`^${ESC(name)}\s{2,}`).test(l.text));
   ensure(ts.length===1,'Missing or ambiguous detailed holding.');
   const l=ts[0],base=[[ESC(name),label],col,[shareScalar,quantity],spaced,[decimal,unitPrice],spaced,[M,usd('market-value')]];
   const f=firstMatch([bounded(base),bounded([...base,spaced,[moneyOrDash,usd('estimated-annual-income','source-reported-estimate')],spaced,[String.raw`(?:${percent}|-)`,role('estimated-annual-yield','percent','source-reported-estimate')]])],l.text);
   ensure(f,'Page '+hp[0].page+', extracted row '+l.row+': Unconsumed or invalid detailed holding field.');
   const [qty,price,value]=f.slice(1,4).map(x=>val(x.value));
   ensure(name!=='FIDELITY GOVERNMENT CASH RESERVES'||qty>=0n,'Page '+hp[0].page+', extracted row '+l.row+': A long-only fund holding cannot report a negative position. Verify the holding or use a supported position profile.');
   if(f.length===6&&stated(f[4]))ensure(val(f[4].value)>=0n,'Page '+hp[0].page+', extracted row '+l.row+': A gross annual income estimate cannot be negative. Verify estimate scope.');
   ensure(price===ONE&&qty*price===value*ONE&&(!isKnown(expected)||value===expected),'Page '+hp[0].page+', extracted row '+l.row+': Detailed holdings value/NAV mismatch.');
   provedHoldings[name]=value;
   detailedHoldings[name]=f.length===6?sourceAmount(f[4],val).value:null;
   coverage.mark(hp[0].page,l,'support',null,toCells(l,f,'detailed-holdings:'+name));
 }
 const cashclose=provedHoldings.CASH,fundclose=provedHoldings['FIDELITY GOVERNMENT CASH RESERVES'];
 const htotal=hl.filter(l=>/^Total Holdings\s{2,}/.test(l.text));
 ensure(htotal.length===1,'Missing or ambiguous detailed holdings total.');
 const foundation=[['Total Holdings',label],col,[M,usd('market-value')]];
 const hf=firstMatch([bounded(foundation),bounded([...foundation,col,[moneyOrDash,usd('estimated-annual-income','source-reported-estimate')]])],htotal[0].text);
 ensure(hf&&val(hf[1].value)===closing,'Page '+hp[0].page+', extracted row '+htotal[0].row+': Detailed holdings total mismatch or unconsumed financial field.');
 coverage.mark(hp[0].page,htotal[0],'support',null,toCells(htotal[0],hf,'detailed-holdings:total'));
 const events=[],core=[],totals=table(),pending=[],sourceSections=table(),seenSecurity=new Set(),sectionSeen=new Set();
 const flags=['Confirm all files belong to the same authorized account; redaction prevents reliable account-identity verification.'];
 let activityPages=0;
 for(const p of pages.slice(2)){
  const lines=p.lines;if(!lines.some(l=>l.text==='Activity'))continue;
  activityPages++;ensure(lines.some(l=>l.text===date[0]),'Activity page period mismatch.');
  let section=null,sectionTitle=null;
  for(let j=0;j<lines.length;j++){
   const l=lines[j],t=l.text,head=t.replace(/ \(continued\)$/,'');
   if(SECTIONS.has(head)){section=SECTIONS.get(head); sectionTitle=head; sectionSeen.add(section);coverage.mark(p.page,l,'layout'); continue}
   if(t.startsWith('Total ')||t.startsWith('Net Securities')){
    const a=columnFields(t),index=Object.keys(sectionControls).find(k=>k===a[0].value);
    if(index){const k=sectionControls[index];ensure(!(k in totals),'Page '+p.page+', extracted row '+l.row+': Duplicate section subtotal: '+k);
     let ts;try{ts=subtotalFields(index,l);}catch(err){throw Error('Page '+p.page+', extracted row '+l.row+': '+err.message);}
     totals[k]=val(ts.at(-1).value);
     coverage.mark(p.page,l,'support',null,toCells(l,ts,'section:'+index));}
    if(!t.startsWith('Total Securities Bought')&&!t.startsWith('Total Securities Sold'))section=null;
    continue;
   }
   if(t.startsWith('Additional Information')||t.startsWith('Cost basis and gain/loss'))section=null;
   const dm=DT.exec(t);if(!dm)continue;
   if(!section)continue; // The coverage manifest order retains and reports this unassigned source row.
   try{
   const fields=firstMatch(section==='core'?coreVariants:activities[section],t);
   ensure(fields,'Unconsumed or unsupported financial field in '+section+' row.');
   const get=name=>findValue(fields,name);
   const sd=get('settlement-date'),full=sd.length===5,day=full?period+'-'+sd.slice(-2):null;
   if(full){ensure(+sd.slice(0,2)===month,'Activity outside statement period.');ensure(+sd.slice(-2)>=1&&+sd.slice(-2)<=dateMonthLength(year,month),'Invalid settlement date.');}
   const activityType=get('reported-activity-type');
   if(section==='core'){
    ensure(full,'Incomplete core date.');
    const [change,balance,q,price]=['cash-movement','running-cash-balance','reported-quantity','reported-unit-price'].map(k=>val(get(k)));
    ensure(price===ONE&&q===change&&(activityType==='You Sold'?q<0n:q>0n),'Core quantity, NAV or direction mismatch.');
    core.push({date:day,change:fm(change),balance:fm(balance),page:p.page,sourceRow:l.row});
    coverage.mark(p.page,l,'core',null,toCells(l,fields,'core-cash'));continue;
   }
   let cat=section,amount=section==='noncash_transfer'?0n:val(get('reported-activity-amount')),description='';const extra={};
   if(section==='income'){
    if(activityType==='Interest Earned'){cat='interest';description='Interest earned';}
    else{cat='dividend';description='Dividend received';}
   }else if(section==='fee')description='Wire fee';
   else if(section==='deposit')description=activityType==='Adj Wire From Bank'?'Adjustment to incoming deposit':'Incoming bank deposit';
   else if(section==='withdrawal'){
    description=activityType==='Adjust Wire To Bank'?'Adjustment to outgoing withdrawal':'Outgoing bank wire withdrawal';
    if(get('reported-identifier'))extra.reference=get('reported-identifier');
   }else if(section==='exchange'){
     assertDirection('', 'Exchanges In', 'Activity', {value:get('reported-activity-amount')},amount,PRIMARY_GROSS.exchange);
     description='Incoming other brokerage account exchange';
   }
   else if(section==='trade'||section==='noncash_transfer'){
    const q=val(get('reported-quantity')),displayedPrice=get('reported-unit-price');
    let price;
    if(section==='trade'&&get('reported-label')==='FIDELITY GOVERNMENT CASH'&&!get('reported-tax-basis')){
      ensure(displayedPrice==='-'||val(displayedPrice)===ONE,'Reported fund NAV does not equal the supported profile NAV.');
      cat='internal_trade';price=ONE;ensure(activityType==='You Sold'?q<0n:q>0n,'Fund activity type contradicts quantity direction.');
      description=q>0n?'Money-market fund purchase':'Money-market fund redemption';
    }else if(section==='trade'){
     cat='equity_sale';price=val(displayedPrice);ensure(q<0n&&activityType==='You Sold','Equity sale direction mismatch.');
     ensure(val(get('reported-transaction-cost'))===0n,'Unsupported separate transaction cost.');
     description='Equity sale proceeds';
    }else{
     price=val(displayedPrice);
     ensure(activityType==='Received From You'?q>0n:q<0n,'Noncash activity type contradicts quantity direction.');
     const first=lines[j+1],second=lines[j+2],one=first&&matchFields(transactionValueOne,first.text);
     const tag=!one&&first&&firstMatch([transactionValueLabel,transactionValuePlain],first.text);
     const two=tag&&second&&matchFields(transactionValueAmount,second.text);
     ensure(one||two,'Missing exact adjacent noncash transaction value, or unconsumed financial field.');
     const display=(one||two).at(-1).value,shown=val(display),direction=q>0n?1n:-1n;
     // The unsigned value continuation is a magnitude; an explicitly signed
     // amount must instead agree with the typed transaction direction.
     ensure(/^(?:[+-]|\$[+-])/.test(display)?shown*direction>0n:shown>0n,
       'Noncash transaction value conflicts with the quantity direction or lacks a positive unsigned magnitude. Verify the source value.');
     amount=abs(shown)*direction;description=q>0n?'Noncash securities received':'Noncash securities transferred out';
     // Keep legacy evidence object shape for frozen financial comparison and
     // the semantic layer. Only adjacent exact value cells qualify as consumed.
     extra.valueEvidence=lines.slice(j+1,j+3).map(x=>({page:p.page,row:x.row,hash:x.hash,text:x.text}));
     coverage.mark(p.page,first,'support',null,toCells(first,one||tag,'noncash-value:'+l.row));
     if(two)coverage.mark(p.page,second,'support',null,toCells(second,two,'noncash-value:'+l.row));
    }
    if(cat==='equity_sale'||cat==='noncash_transfer'){
     const id=get('reported-identifier');seenSecurity.add(id);ensure(seenSecurity.size<=1,'Multiple equity securities are unsupported.');
    }
    ensure(price>0n&&(cat==='noncash_transfer'?q:-q)*price===amount*ONE,'Security value fails quantity × price.');
    extra.quantity=fm(q,3);extra.price=fm(price);
   }
   const e={id:`${period}-P${p.page}-R${l.row}`,period,date:day,sourceDate:sd,dateStatus:full?'observed':'inferred',page:p.page,sourceRow:l.row,rowHash:l.hash,evidenceText:t,category:cat,description,amount:fm(amount),cash:fm(cat==='noncash_transfer'?0n:amount),...extra};
   coverage.mark(p.page,l,'activity',cat,toCells(l,fields,'activity:'+e.id));sourceSections[e.id]=sectionTitle;if(!full)pending.push(e);events.push(e);
   }catch(err){throw Error('Page '+p.page+', extracted row '+l.row+': '+(err?.message??'Unsupported financial row.'));}
  }
 }
 ensure(events.length&&core.length,'Missing activity or core cash controls.');
 ensure(events.length<=5000,'Statement has too many economic events.');
 for(const k of sectionSeen)if([...SUBTOTALS.values()].includes(k))ensure(k in totals,'Missing recognized section subtotal: '+k);
 for(const e of pending){
  const match=core.filter(x=>x.change===e.amount);ensure(e.category==='exchange'&&match.length===1,'Ambiguous partial source date; manual review required.');
  e.date=match[0].date;e.settlementEvidence={page:match[0].page,row:match[0].sourceRow};flags.push('Incomplete source date; settlement corroborated by unique core cash movement, not observed source date.');
 }
 const cashopen=val(core[0].balance)-val(core[0].change),fundopen=opening-cashopen,cat=table(),gross=table(),days=table(),refs=new Set(),security=[],errors=[];
 for(const e of events){
  const a=val(e.amount),k=e.category;add(cat,k,a);
  if(k!=='noncash_transfer')add(days,e.date,val(e.cash));
  if(['noncash_transfer','equity_sale'].includes(k)){security.push(e);flags.push('Security valuation and ledger treatment: '+e.id+'; review required.')}
  if(k==='deposit')add(gross,a>=0n?'depositsPositive':'depositsNegative',a);
  if((k==='deposit'&&a<0n)||(k==='withdrawal'&&a>0n))flags.push('Signed adjustment: '+e.id+'; verify payment reference, never automatically delete.');
  if(abs(a)>=1000000n*ONE)flags.push('Large movement: '+e.id+'; illustrative review threshold only.');
  if(k==='withdrawal'){
   add(gross,a<0n?'withdrawalsNegative':'withdrawalsPositive',a);
   if(e.reference&&refs.has(e.reference))errors.push('Duplicate withdrawal reference.');
   if(e.reference)refs.add(e.reference);
  }
  if(k==='noncash_transfer')add(gross,a>0n?'noncashIn':'noncashOut',a);
 }
 const ck=(k,a,b)=>{if(isKnown(a)&&isKnown(b)&&a!==b)errors.push(period+' '+k+': '+fm(a-b))};
 for(const k of ['deposit','withdrawal','exchange','dividend','interest'])ck(k,v(cat,k),monthly[k]);
 for(const k of ['deposit','withdrawal','exchange','fee'])ck('section '+k,v(cat,k),v(totals,k));
 ck('income subtotal',v(cat,'interest')+v(cat,'dividend'),v(totals,'income'));
 ck('securities subtotal',v(cat,'internal_trade')+v(cat,'equity_sale'),v(totals,'trade'));
 let pos=0n;
 for(const e of security.sort((a,b)=>a.date.localeCompare(b.date))){pos+=val(e.quantity);if(pos<0n)errors.push('Negative security position.')}
 ck('flat position',pos,0n);
 const market=v(cat,'equity_sale')-v(cat,'noncash_transfer'),investment=v(cat,'dividend')+v(cat,'interest')+v(cat,'fee')+market;
 const calc=opening+v(cat,'deposit')+v(cat,'withdrawal')+v(cat,'exchange')+v(cat,'noncash_transfer')+investment;
 // The opposite-direction opening test is grounded in the already checked
 // quantities × NAV at period end and the exact extracted period movements.
 // The two printed opening fields on January alone do not verify each other.
 const reconstructedOpening=cashclose+fundclose-v(cat,'deposit')-v(cat,'withdrawal')-v(cat,'exchange')-v(cat,'noncash_transfer')-investment;
 ck('closing',calc,closing);ck('investment',investment,monthly.investment);
 ck('cash',cashopen+events.reduce((s,e)=>s+val(e.cash),0n),cashclose);
 ck('fund',fundopen-v(cat,'internal_trade'),fundclose);ck('holdings',cashclose+fundclose,closing);
 ck('gross noncash in',v(gross,'noncashIn'),monthly.noncashIn);ck('gross noncash out',v(gross,'noncashOut'),monthly.noncashOut);
 ck('additions',v(cat,'deposit')+v(cat,'exchange')+v(gross,'noncashIn'),monthly.additions);
 ck('subtractions',v(cat,'withdrawal'),monthly.subtractions);ck('core subtotal',cashclose-cashopen,v(totals,'core'));
 let run=cashopen;const cd=table();
 for(const r of core){const change=val(r.change);run+=change;ck('running '+r.date,run,val(r.balance));add(cd,r.date,change)}
 ck('core close',run,cashclose);
 const allDays=new Set([...Object.keys(days),...Object.keys(cd)]);
 for(const d of allDays)ck('daily '+d,v(days,d),v(cd,d));
 // Use recognized transactions and fixed-point economics, not a duplicated
 // subtotal's printed value, as the basis of additive primary controls.
 const underlyingPrimary={opening:reconstructedOpening,closing:calc,additions:v(cat,'deposit')+v(cat,'exchange')+v(gross,'noncashIn'),
   subtractions:v(cat,'withdrawal'),deposit:v(cat,'deposit'),withdrawal:v(cat,'withdrawal'),exchange:v(cat,'exchange'),
   noncashIn:v(gross,'noncashIn'),noncashOut:v(gross,'noncashOut'),summaryFees:null,investment,
   dividend:v(cat,'dividend'),interest:v(cat,'interest')};
 const projectedMonthly=Object.fromEntries(Object.keys(monthly).map(k=>[k,monthly[k]??underlyingPrimary[k]??(k==='summaryFees'?0n:null)]));
 const projectedYTD=Object.fromEntries(Object.keys(ytd).map(k=>[k,ytd[k]??(month===1?underlyingPrimary[k]??(k==='summaryFees'?0n:null):null)]));
 const projection=(Object.values(projectedMonthly).every(isKnown)&&Object.values(projectedYTD).every(isKnown))?{monthly:mapMoney(projectedMonthly),ytd:mapMoney(projectedYTD)}:{};
 const control={period,opening:fm(opening),closing:fm(closing),cashOpen:fm(cashopen),cashClose:fm(cashclose),fundOpen:fm(fundopen),fundClose:fm(fundclose),investment:fm(monthly.investment??investment),count:events.length,pages:ev.pageCount,sourceHash:ev.sourceHash,sourceName:'Local PDF '+ev.sourceHash.slice(0,12),categories:Object.fromEntries(CATS.map(k=>[k,fm(v(cat,k))])),core,...projection,gross:Object.fromEntries(GROSS.map(k=>[k,fm(v(gross,k))])),controlProvenance:'Statement summary, holding balances, detail subtotals and core cash; counts/gross/category breakdown partly derived from parsed activity. Opening asset split inferred from first core balance. Legacy monthly/YTD compatibility fields are not source observations; use financialObservations for reported, absent, and independently established amounts.'};
 // Supplementary financial control rows are consumed, not inferred to be layout.
 // Exact signed gross amounts use the same fixed-point representation as the existing parser.
 const checkedSupplemental=new Set();
 const exact=(n,u)=>u==='percent'?String(n):(n<0n?'-':'')+String(abs(n)/ONE)+'.'+String(abs(n)%ONE).padStart(6,'0').replace(/0{1,4}$/,'');
 const supplementalDispositions={
  'reported-tax-basis':'source-reported',
  'reported-estimate':'source-reported-estimate'
 };
 function supplementary(page,l,key,partFields,actual,expected,{units=actual.map(()=>'USD'),mode='exact',associated=[],subjects,disposition='matched'}={}){
   const where='Page '+page+', extracted row '+l.row+': ';
   ensure(!checkedSupplemental.has(key),where+'Duplicate supplementary control: '+key);
   ensure(actual.length===expected.length&&actual.length===partFields.length&&actual.every((x,i)=>!stated(partFields[i])|| (disposition==='reported-only'?expected[i]===null:x===expected[i])),where+'Supplementary control mismatch: '+key);
   checkedSupplemental.add(key);
   const scope=key;
   const fs=partFields.map((p,i)=>{const t=p.type??role('supplemental-observation',units[i]);return asTyped(p,disposition==='reported-only'?{...t,disposition:'source-reported'}:t);});
   const f=[...associated,...fs].map(p=>({...p,type:{...p.type,disposition:supplementalDispositions[p.type.name]??p.type.disposition}}));
   const known=fs.map((f,i)=>stated(f)?i:-1).filter(i=>i>=0);
   if(!known.length){coverage.mark(page,l,'support',null,toCells(l,f,scope));return;}
   coverage.markChecked(page,l,{scope,observedExact:known.map(i=>exact(actual[i],units[i])),
     expectedExact:known.map(i=>expected[i]===null?null:exact(expected[i],units[i])),units:known.map(i=>units[i]),spans:known.map(i=>({start:fs[i].start,end:fs[i].end})),
     subjects:known.map(i=>subjects?.[i]??fs[i].type.name),mode,disposition},toCells(l,f,scope));
 }
 for(const o of printedPrimary){
   const prefix='primary:page'+o.page+':'+o.name, basis=underlyingPrimary[o.kind], fee=o.kind==='summaryFees';
   const report=(i,value,mode)=>{
     const missing=!isKnown(o.values[i]);
     // Unreported is not a zero-valued comparison or a historical anchor.
     if(!missing)supplementary(o.page,o.line,prefix+':'+(i===0?'period':'year-to-date'),[o.fields[i+1]],[o.values[i]],[value],
       {mode,subjects:[i===0?'current-period':'year-to-date'],disposition:value===null?'reported-only':'matched'});
   };
   report(0,basis,fee?'reported-charges-scope-not-established':o.kind==='opening'?'opening-from-holdings-and-activity':o.kind==='closing'?'closing-from-activity':'current-period-underlying-activity');
   if(o.kind==='closing')report(1,basis,'same-endpoint-as-reconciled-close');
   else if(o.kind==='opening')report(1,month===1?reconstructedOpening:null,month===1?'same-january-opening':'calendar-year-opening-reported-only');
   else if(fee)report(1,null,'reported-charges-scope-not-established');
   else report(1,month===1?basis:null,month===1?'complete-year-to-date-activity':'year-to-date-history-not-yet-verified');
 }
 const asAmount=x=>{ensure(cashAmountRe.test(x),'Unsupported supplementary amount column.');return val(x);};
 const trades=events.filter(e=>['internal_trade','equity_sale'].includes(e.category));
 const signedTrade=(direction)=>trades.filter(e=>direction==='Bought'?val(e.amount)<0n:val(e.amount)>0n);
 const total=(xs,key='amount')=>xs.reduce((n,e)=>n+val(e[key]),0n);
 const tradeBasis=xs=>xs.reduce((n,e)=>{
   if(e.category==='internal_trade')return n;
   const f=firstMatch(activities.trade,e.evidenceText),cost=findValue(f,'reported-tax-basis');
   return n+asAmount(cost.replace(/ f$/,''));
 },0n);
 for(const p of pages.slice(2))if(p.lines.some(l=>l.text==='Activity'))for(const l of p.lines){
   const a=columnFields(l.text),name=a[0]?.value,m=/^Total Securities (Bought|Sold)$/.exec(name),categories={'Total Deposits':['deposit'],'Total Withdrawals':['withdrawal'],'Total Exchanges In':['exchange'],'Total Dividends, Interest & Other Income':['dividend','interest']};
   if(!m&&!Object.hasOwn(sectionControls,name)&&!['Total Securities Transferred In','Total Transfers Between Fidelity Accounts'].includes(name))continue;
   let f;try{f=subtotalFields(name,l);}catch(err){throw Error('Page '+p.page+', extracted row '+l.row+': '+err.message);}
   const values=f.slice(1).map(x=>asAmount(x.value));let expected;
   if(m){const xs=signedTrade(m[1]);expected=values.length===1?[total(xs)]:values.length===2?[tradeBasis(xs),total(xs)]:[tradeBasis(xs),0n,total(xs)];}
   else if(name==='Net Securities Bought & Sold'||name==='Total Other Activity Out'){
     const xs=name==='Net Securities Bought & Sold'?trades:events.filter(e=>e.category==='fee');
     expected=values.length===1?[total(xs)]:[0n,total(xs)];
   }else if(name==='Total Core Fund Activity')expected=[cashclose-cashopen];
   else if(Object.hasOwn(categories,name))expected=[total(events.filter(e=>categories[name].includes(e.category)))];
   else expected=[total(events.filter(e=>sourceSections[e.id]===name.slice(6)),'cash')];
   supplementary(p.page,l,'activity:'+name,f.slice(1),values,expected,{associated:[f[0]]});
 }
 // Only an unsigned $-prefixed pair of the documented cover and summary headline
 // roles permits magnitude semantics. Even within that layout a sign is a
 // printed direction and is always compared with the actual signed movement.
 const coverHeading=columnFields(cover.find(l=>l.text.startsWith('Change from Last Period:'))?.text??'');
 const summaryHeading=columnFields(summary.find(l=>l.text.startsWith('Change in Account Value'))?.text??'');
 const magnitudeHeadlines=coverHeading[0]?.value==='Change from Last Period:'&&summaryHeading[0]?.value==='Change in Account Value'&&
    coverHeading[1]?.value===summaryHeading[1]?.value&&/^\$\d/.test(coverHeading[1]?.value??'')&&
    cover.some(l=>l.text==='Your Account Value:')&&summary.some(l=>/^Account Value:(?: {2,}\$|$)/.test(l.text));
 const disclosurePairExact=/^deposits, cash dividends, and interest payments which have not been transferred to$/;
 const shortLong=/^(?:Net )?(?:Long-term|Short-term) (?:Gain\/Loss|Gain|Loss)$/;
 const secondaryIncome=/^(?:Taxable|U\.S\. Government Interest|Total|Net Gain\/Loss)$/;
 const isMarker=x=>x==='Income Summary'||x==='Percent of'||x==='(May not reflect all gains and losses due to incomplete cost basis)';
 const primaryLabels=new Set(['Beginning Account Value','Ending Account Value','Additions','Subtractions',...Object.values(SUMMARY)]);
 // Relational anchors are calculated once from distinct consumed activity.
 // The two cash-income types supported by this profile are taxable income;
 // an issuer-specific Government Interest claim has no separate booked
 // activity type here. Nonzero current values therefore need another source.
 const bookIncome=events.filter(e=>e.category==='interest'||e.category==='dividend').reduce((n,e)=>n+val(e.amount),0n);
 const expectedEconomicScope=new Map([['Taxable',bookIncome],['Total',bookIncome],['U.S. Government Interest',0n]]);
 const realized=[];
 for(const e of events.filter(x=>x.category==='equity_sale')){
   const p=pages[e.page-1],l=p.lines[e.sourceRow];
   const gainType=role('realized-tax-gain-loss','USD','source-reported');
   const f=l&&matchFields(bounded([['(?:Long|Short)-term (?:gain|loss):',label],spaced,[M,gainType]]),l.text);
   const traded=firstMatch(activities.trade,e.evidenceText),sourceCost=findValue(traded,'reported-tax-basis').replace(/ f$/,'');
   const expected=sourceCost==='-'?null:val(e.amount)-asAmount(sourceCost);
   if(f){
     const observed=val(f[1].value);
     ensure((f[0].value.endsWith('gain:')&&observed>=0n)||(f[0].value.endsWith('loss:')&&observed<0n),'Page '+p.page+', extracted row '+l.row+': Gain or loss contradicts the reported sign.');
     ensure(expected!==null,'Page '+p.page+', extracted row '+l.row+': Realized gain or loss has no reported sale basis.');
     coverage.mark(p.page,l,'continuation',null,toCells(l,f,'realized-tax-disclosure:'+e.id));
     supplementary(p.page,l,'realized-tax-disclosure:'+e.id,[f[1]],[observed],[expected],{associated:[f[0]],mode:'sale-proceeds-less-reported-basis'});
   }
   realized.push({expected,term:f?f[0].value.split('-')[0]:null});
 }
 const sumRealized=(term,kind)=>{
   if(realized.some(x=>x.expected===null||(term&&!x.term&&x.expected!==0n)))return null;
   let out=0n;
   for(const t of realized){
     if(term&&t.term!==term)continue;
     if(kind==='Gain'&&t.expected<=0n||kind==='Loss'&&t.expected>=0n)continue;
     out+=t.expected;
   }
   return out;
 };
 for(const term of ['Long','Short']){
   for(const kind of ['Gain','Loss'])expectedEconomicScope.set(term+'-term '+kind,sumRealized(term,kind));
   expectedEconomicScope.set('Net '+term+'-term Gain/Loss',sumRealized(term));
 }
 expectedEconomicScope.set('Net Gain/Loss',sumRealized());
 // A row with unreported basis leaves the exact subtotal unknown. For
 // individually supported, term-qualified sales, preserve the one-way gross
 // evidence: another sale may add a gain or loss but cannot subtract it from
 // the corresponding gross side. Never cast this bound as an exact amount.
 const currentRealizedGrossBounds=new Map(Object.keys(SUPPLEMENTAL_GROSS).map(k=>[k,0n]));
 for(const x of realized)if(isKnown(x.expected)&&x.term&&x.expected!==0n){
   const key=x.term+'-term '+(x.expected>0n?'Gain':'Loss');
   currentRealizedGrossBounds.set(key,currentRealizedGrossBounds.get(key)+x.expected);
 }

 const coverSummary=(p)=>{
   const lines=p.lines,observed=new Map();
   const capture=(l,k,parts,associated)=>{
     const where='Page '+p.page+', extracted row '+l.row+': ',vs=parts.map(x=>sourceAmount(x,asAmount).value);
     ensure(!observed.has(k),where+'Duplicate supplementary control: '+k);
     if(Object.hasOwn(SUPPLEMENTAL_GROSS,k))grossPair(where,k,parts,vs,SUPPLEMENTAL_GROSS[k]);
     if(k==='U.S. Government Interest')for(const [i,part] of parts.entries())assertDirection(where,k,i?'Year-to-date':'Current-period',part,vs[i],1n);
     if(shortLong.test(k)||secondaryIncome.test(k))for(const [i,f] of parts.entries())observe(shortLong.test(k)||k==='Net Gain/Loss'?'realized':'income',k,vs[i],f,p.page,l.row,i);
     observed.set(k,{l,parts,vs,associated});
   };
   const take=(l,k,parts,expected,options={})=>supplementary(p.page,l,'page'+p.page+':'+k,parts,
     parts.map((x,i)=>options.units?.[i]==='percent'?BigInt(x.value.replace('%','')):asAmount(x.value)),expected,options);
   const attachedLabels=(arr)=>arr.map(x=>asTyped(x,label));
   for(let i=0;i<lines.length;i++){
     const l=lines[i],a=columnFields(l.text),head=a[0],name=head?.value,rest=a.slice(1),loc='Page '+p.page+', extracted row '+l.row+': ';
     const supportedScalar=['Your Account Value:','Account Value:','Change from Last Period:','Change in Account Value','Accrued Interest (AI)','Ending Account Value Incl. AI','Free Credit Balance'];
     if(supportedScalar.includes(name)){
       let owner=l,obs=rest[0],remaining=rest.slice(1),assoc=attachedLabels([head]);
       if(!obs||!cashAmountRe.test(obs.value)){
         if(['Your Account Value:','Account Value:','Accrued Interest (AI)'].includes(name)){
           const candidate=name==='Accrued Interest (AI)'?lines[i-1]:lines[i+1];
           if(candidate&&cashAmountRe.test(candidate.text)){ensure(rest.every(x=>isMarker(x.value)),loc+'Unconsumed field beside split financial heading.');owner=candidate;obs=columnFields(owner.text)[0];assoc=[];remaining=[];}
           else if(!rest.length||rest.every(x=>isMarker(x.value)))continue;
         }else if(!rest.length)continue;
       }
       ensure(obs&&cashAmountRe.test(obs.value),loc+'Missing or unsupported scalar financial value.');
       let companion=false;
       if(remaining.length===1&&isMarker(remaining[0].value))assoc.push(...attachedLabels(remaining));
       else if(name==='Free Credit Balance'&&remaining.length===3&&shortLong.test(remaining[0].value)&&remaining.slice(1).every(x=>cashAmountRe.test(x.value)))companion=true;
       else ensure(!remaining.length,loc+'Unconsumed financial field after '+name+'.');
       if(['Your Account Value:','Account Value:'].includes(name))take(owner,'displayed ending value',[obs],[closing],{associated:assoc});
       else if(name==='Accrued Interest (AI)')take(owner,'accrued interest',[obs],[0n],{associated:assoc});
       else if(name==='Ending Account Value Incl. AI')take(owner,'ending including accrued interest',[obs],[closing],{associated:assoc});
       else if(name==='Free Credit Balance'){
         capture(owner,'free credit balance',[obs],assoc);
         if(companion)capture(owner,remaining[0].value,remaining.slice(1),attachedLabels(remaining.slice(0,1)));
       }else{
         const explicit=/[+-]/.test(obs.value);
         const mode=explicit?'explicit-signed':magnitudeHeadlines&&/^\$\d/.test(obs.value)?'documented-unsigned-headline-magnitude':'implicit-signed';
         const expected=mode==='documented-unsigned-headline-magnitude'?abs(closing-opening):closing-opening;
         take(owner,'displayed account value change',[obs],[expected],{associated:assoc,mode});
       }
       continue;
     }
     if(p.page===2&&['Cash','Fidelity Government Cash Reserves'].includes(name)&&rest.length===2&&holdingsWeightRe.test(rest[1].value)){
       const expected=name==='Cash'?cashclose:fundclose,pct=closing===0n?0n:(expected*100n+closing/2n)/closing;
       ensure(BigInt(rest[1].value.replace('%',''))<=100n,loc+'Holdings weight must be between 0% and 100% in the supported long-allocation display.');
       take(l,'top holding '+name,rest,[expected,pct],{units:['USD','percent'],associated:attachedLabels([head])});continue;
     }
     if(name==='Total'&&rest.length===2&&/^100%?$/.test(rest[1].value)&&cashAmountRe.test(rest[0].value)){
       take(l,'top holdings total',rest,[closing,100n],{units:['USD','percent'],associated:attachedLabels([head])});continue;
     }
     const stripped=name?.replace(/ +\*{1,2}$/,'');
     if(primaryLabels.has(stripped)){
       if(rest.length===5)capture(l,rest[2].value,rest.slice(3),attachedLabels(rest.slice(2,3)));
       else if(rest.length===3&&rest[2].value==='Percent of')coverage.mark(p.page,l,'support',null,toCells(l,attachedLabels(rest.slice(2)),'table-heading'));
       continue;
     }
     if((shortLong.test(name)||secondaryIncome.test(name))&&rest.length===2&&rest.every(x=>cashAmountRe.test(x.value))){
       capture(l,name,rest,attachedLabels([head]));continue;
     }
     if(disclosurePairExact.test(name)&&rest.length===3&&rest[0].value==='Net Gain/Loss'&&rest.slice(1).every(x=>cashAmountRe.test(x.value))){
       capture(l,rest[0].value,rest.slice(1),attachedLabels([head,rest[0]]));continue;
     }
   }
   if(observed.has('free credit balance')){const o=observed.get('free credit balance');take(o.l,'free credit balance',o.parts,[cashclose],{associated:o.associated});}
   for(const k of observed.keys()){
     if(k==='free credit balance')continue;
     const o=observed.get(k),scope='page'+p.page+':'+k;
     // No comparison can derive a component from a subtotal and then use it
     // to verify the same subtotal. These values only come from activity.
     const expected=expectedEconomicScope.get(k);
     const loc='Page '+p.page+', extracted row '+o.l.row+': ';
     ensure(expected!==undefined,loc+'Unsupported supplemental economic scope.');
     ensure(expected!==null||!isKnown(o.vs[0]),loc+'Realized gain/loss needs underlying sale basis and holding-term evidence. Reconcile the stated amount against supporting transactions.');
     const periodField=o.parts[0],yearField=o.parts[1];
     const historicalExpected=month===1?expected:null;
     supplementary(p.page,o.l,scope+':period',[periodField],[o.vs[0]],[expected],{
       associated:o.associated,mode:expected===null?'current-period-not-reported':'current-period-underlying-activity',subjects:['current-period']});
     supplementary(p.page,o.l,scope+':year-to-date',[yearField],[o.vs[1]],[historicalExpected],{
       mode:month===1?'complete-year-to-date-activity':'reported-only-document-constraints-consistent',
       subjects:['year-to-date'],disposition:month===1&&isKnown(historicalExpected)?'matched':'reported-only'});
     supplementalSource.push({page:p.page,row:o.l.row,key:k,scope,parts:o.parts,values:o.vs,expected,historicalExpected});
   }
 };
 coverSummary(pages[0]);coverSummary(pages[1]);
 const constraintReceipt=financialRegistry.validate({currentGross:expectedEconomicScope});
 const inclusionIssue=includedGrossIssue({constraintObservations,underlyingPrimary,currentRealizedGrossBounds});
 ensure(!inclusionIssue,inclusionIssue);

 for(const o of constraintObservations){
   if(o.family!=='primary'||o.column!=='year-to-date')continue;
   const n=underlyingPrimary[o.key],where='Page '+o.page+', extracted row '+o.row+': ';
   if(!isKnown(n))continue;
   if(month===1)ensure(o.value===n,where+'January year-to-date '+o.key+' disagrees with independently established activity.');
   if(Object.hasOwn(PRIMARY_GROSS,o.key))ensure(PRIMARY_GROSS[o.key]*o.value>=PRIMARY_GROSS[o.key]*n,
     where+'Year-to-date '+o.key+' does not include independently established gross activity.');
 }
 const serializedAmount=(source,established)=>({
   state:source.state==='reported'?(source.value===0n?'reported-zero':'reported-value'):source.state,
   sourceValue:isKnown(source.value)?fm(source.value):null,
   established:isKnown(established)?{state:established===0n?'independently-established-zero':'independently-established-value',value:fm(established)}:null
 });
 const primaryKeys=['opening','closing',...Object.keys(SUMMARY)];
 const sourceEntry=(field,value,page,row,i,scope)=>({page,row,span:{start:field.start,end:field.end},
   state:isKnown(value)?(value===0n?'reported-zero':'reported-value'):'unreported',scope:scope??(i?'year-to-date':'period')});
 const serialize=(columns,basis)=>Object.fromEntries(['period','year-to-date'].map((column,i)=>{
   const items=columns.map(o=>sourceEntry(o.parts[i],o.values[i],o.page,o.row,i));
   const printed=columns.find(o=>isKnown(o.values[i]))?.values[i]??null;
   const state=isKnown(printed)?'reported':items.length?'unreported':'absent';
   return [column,{...serializedAmount({state,value:printed},basis[i]),locations:items}];
 }));
 control.financialObservations={version:'cg-financial-observations-v1',
   primary:Object.fromEntries(primaryKeys.map(k=>[k,serialize(printedPrimary.filter(o=>o.kind===k).map(o=>({...o,parts:o.fields.slice(1)})),
     [underlyingPrimary[k],k==='closing'||month===1?underlyingPrimary[k]:null])])),
   supplemental:Object.fromEntries([...expectedEconomicScope].map(([k,e])=>{
     const list=supplementalSource.filter(o=>o.key===k),qualified=k==='U.S. Government Interest'?null:e;
     return [k,serialize(list,[qualified,month===1?qualified:null])];
   }))
 };

 const ce=detailedHoldings.CASH,fe=detailedHoldings['FIDELITY GOVERNMENT CASH RESERVES'];
 for(const l of hl){
   const a=columnFields(l.text),m=/^Total (Core Account|Short-Term Funds|Mutual Funds) \((\d{1,3})% of account holdings\)$/d.exec(a[0]?.value);
   if(m){
     const isCore=m[1]==='Core Account',expected=isCore?cashclose:fundclose,estimate=isCore?ce:fe,where='Page '+hp[0].page+', extracted row '+l.row+': ';
     ensure((a.length===2||a.length===3)&&a.slice(1).every(x=>cashAmountRe.test(x.value)),where+'Unconsumed financial holding subtotal cell.');
     const pct=closing===0n?0n:(expected*100n+closing/2n)/closing;
     ensure(BigInt(m[2])<=100n,where+'Holdings weight must be between 0% and 100% in the supported long-allocation display.');
     const [start,end]=m.indices[2],head=asTyped(a[0],label);
     const weight={start,end:end+1,value:m[2]+'%'};
     const associated=[{...head,end:start,value:l.text.slice(0,start)},{...head,start:end+1,value:l.text.slice(end+1,head.end)}];
     supplementary(hp[0].page,l,'holdings:'+m[1],[weight,a[1]],[BigInt(m[2]),asAmount(a[1].value)],[pct,expected],{units:['percent','USD'],associated});
     if(a.length===3)supplementary(hp[0].page,l,'holdings:'+m[1]+':estimate',[asTyped(a[2],usd('estimated-annual-income','source-reported-estimate'))],[asAmount(a[2].value)],[estimate],{mode:estimate===null?'reported-holding-estimate-components-unavailable':'reported-holdings-estimate-components',disposition:estimate===null?'reported-only':'internally-reconciled-estimate'});
   }else if(a[0]?.value==='Total Holdings'&&a.length===3){
   const published=sourceAmount(a[2],asAmount).value,known=[ce,fe].filter(isKnown),sum=known.reduce((x,y)=>x+y,0n),expected=known.length===2?sum:null;
   if(isKnown(published))ensure(published>=sum,'Page '+hp[0].page+', extracted row '+l.row+': Total holdings income estimate is less than its reported components.');
   supplementary(hp[0].page,l,'holdings:reported estimate',[asTyped(a[2],usd('estimated-annual-income','source-reported-estimate'))],[published],[expected],{mode:expected===null?'partial-holding-estimate-components':'reported-holdings-estimate-components',disposition:expected===null?'reported-only':'internally-reconciled-estimate'});
  }
 }
  const sourceCoverage=coverage.finish(period,date[0]);
  // Use the supported manifest's heading locators only. The worker
  // independently verifies these claims before batch aggregation. A suffix
  // or redaction cannot positively anchor a new cross-document comparison.
  const fullHeadings=new Set(sourceCoverage.pages.flatMap(p=>p.rows.filter(r=>r.cells?.some(c=>c.role==='account-heading'))
    .map(r=>headingClaim(r.sourceText)).filter(c=>c?.kind==='full').map(c=>c.digits)));
  const scopeAccount=fullHeadings.size===1?[...fullHeadings][0]:null;
  for(const page of sourceCoverage.pages)for(const row of page.rows)for(const check of row.checks??[]){
    if(!check.scope.startsWith('primary:')||check.disposition!=='matched')continue;
    const seenSpan=check.spans[0],cell=row.cells?.find(c=>c.span.start===seenSpan.start&&c.span.end===seenSpan.end);
    if(cell&&cell.raw!=='-')cell.disposition='profile-verified';
  }
 return {pass:!errors.length&&sourceCoverage.pass,financialPass:!errors.length,errors,sourceCoverage,flags,events,sourceSections,constraintReceipt,constraintObservations,expectedEconomicScope,currentRealizedGrossBounds,underlyingPrimary,ytd,yearOpening,printedPrimary,scopeAccount,control,dailyChecks:allDays.size,runningChecks:core.length,calculatedClosing:fm(calc),sourceChecks:{printedPages:pages.length,coverCells:coverChecks,holdings:3,activityPages}};
}
export function combineFidelity(results){
 ensure(results.length,'No statements.');
 const r=[...results].sort((a,b)=>a.control.period.localeCompare(b.control.period)),errors=r.flatMap(x=>x.errors),hashes=new Set(),controls=[];
 let ytdChecks=0,prior,lastMonth;
 const monetaryKeys=Object.keys(SUMMARY);
 for(const x of r){
   const c=x.control,p=c.period,m=+p.slice(0,4)*12+(+p.slice(-2));
   if(hashes.has(c.sourceHash))errors.push('Duplicate document.');
   hashes.add(c.sourceHash);
   if(prior){
    if(m!==lastMonth+1)errors.push('Missing or duplicate period.');
    for(const [a,b] of [['opening','closing'],['cashOpen','cashClose'],['fundOpen','fundClose']])if(c[a]!==prior[b])errors.push(p+' continuity '+a);
   }
   const jan=p.endsWith('-01'),sameYear=prior?.period.slice(0,4)===p.slice(0,4);
   let projection=c;
   // The unchanged Studio validator's compatibility fields are an optional,
   // all-numeric shape. Keep them only where its arithmetic remains applicable.
   // It must not turn a missing observation or uncertain comparable scope into
   // a financial decision. The trusted PDF constraints above/below own it.
   if(c.monthly&&c.ytd&&(jan||sameYear&&prior.ytd)){
     let legacyCoherent=true;
     for(const k of monetaryKeys){
       ytdChecks++;
       if(val(c.monthly[k])!==val(c.ytd[k])-(jan?0n:val(prior.ytd[k])))legacyCoherent=false;
     }
     if(!legacyCoherent){const {monthly,ytd,...typed}=c;projection=typed;}
   }
   controls.push(projection);
   prior=c;lastMonth=m;
 }
 errors.push(...comparableHistoryIssues(r));
 const events=r.flatMap(x=>x.events);
 if(events.length>5000)errors.push('Batch has too many economic events.');
 const sourceCoverage={version:'cg-source-coverage-v2',pass:r.every(x=>x.sourceCoverage?.pass===true),documents:r.map(x=>x.sourceCoverage)};
 const pass=!errors.length&&sourceCoverage.pass;
 const financialDisposition={version:'cg-financial-disposition-v1',status:pass?'pass':'hold',
   issues:pass?[]:errors.length?errors.slice(0,30).map(s=>s.replace(/([:] )[-+]?\d{1,24}\.\d{2}$/, '$1reported value differs from source activity').slice(0,350)):['Source coverage has unresolved financial evidence. Correct or replace the statement.']};
 return {pass,financialPass:pass,financialDisposition,errors,sourceCoverage,ytdChecks,dailyChecks:r.reduce((s,x)=>s+x.dailyChecks,0),runningChecks:r.reduce((s,x)=>s+x.runningChecks,0),sourceChecks:Object.fromEntries(['printedPages','coverCells','holdings','activityPages'].map(k=>[k,r.reduce((s,x)=>s+x.sourceChecks[k],0)])),flags:r.flatMap(x=>x.flags),periods:r.map(x=>({period:x.control.period,count:x.control.count,closing:x.calculatedClosing,pass:x.pass,sourceHash:x.control.sourceHash})),...(pass?{packet:{version:1,currency:'USD',label:'Local Fidelity statement activity; review required',events,controls}}:{})};
}

/** Explicit synthetic text fixture profile, never interpreted as Fidelity evidence. */
export function parseSynthetic(ev){
 const lines=ev.pages.flatMap(p=>p.lines.map(l=>({...l,page:p.page})));
 const marker=lines.filter(l=>l.text==='CLOSEGUARD SYNTHETIC STATEMENT V1');
 ensure(marker.length===1&&marker[0].page===1&&!ev.emptyPages.length,'Not a complete supported synthetic statement.');
 const controls=table(),cats=table(),core=[],events=[],sourceRows=table();
 const controlRows=table(),categoryRows=table();
 const ref=(l)=>l.page+':'+l.row;
 const record=(l,fields,role,columns)=>sourceRows[ref(l)]={role,cells:typedPipeCells(l.text,fields,[['record-type',null,'recognized'],...columns]),checks:[]};
 const value=(role,unit='USD',disposition='validated')=>[role,unit,disposition];
 const expect=(loc,key,observed,expected,unit,scope)=>{const row=sourceRows[loc];row.checks.push({scope:scope+': '+key,observedExact:[unit==='USD'?fm(val(observed)):String(observed)],expectedExact:[String(expected)],units:[unit],spans:[row.cells.at(-1).span],mode:'exact-signed'});};
 const set=(o,k,x)=>{ensure(!(k in o),'Duplicate synthetic field.');o[k]=x};
 const keys=['opening','closing','cashOpen','cashClose','fundOpen','fundClose','investment','count'];
 const money=x=>/^(-?)(0|[1-9]\d{0,15})\.\d{2}$/.test(x);
 let period;
 for(const l of lines){
  const fields=pipeFields(l.text);
  const [tag,...p]=fields.map(t=>t.value);
  if(tag==='PERIOD'){ensure(p.length===1&&!period&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p[0]),'Invalid synthetic period.');period=p[0];record(l,fields,'support',[value('statement-period','YYYY-MM','identified')]);}
  else if(tag==='CONTROL'){
    ensure(p.length===2&&keys.includes(p[0])&&(p[0]==='count'?/^\d{1,4}$/.test(p[1]):money(p[1])),'Invalid synthetic control.');
    set(controls,p[0],p[0]==='count'?+p[1]:p[1]);
    controlRows[p[0]]=ref(l);record(l,fields,'support',[value('control-identifier',null,'identified'),value(p[0],p[0]==='count'?'records':'USD',p[0]==='opening'||p[0]==='cashOpen'||p[0]==='fundOpen'?'reported-input':'validated')]);
  } else if(tag==='CATEGORY'){
    ensure(p.length===2&&CATS.includes(p[0])&&money(p[1]),'Invalid synthetic category.');set(cats,p[0],p[1]);
    categoryRows[p[0]]=ref(l);record(l,fields,'support',[value('category-identifier',null,'identified'),value('category-total')]);
  } else if(tag==='CASH'){
    ensure(p.length===3&&money(p[1])&&money(p[2]),'Invalid synthetic core control.');
    record(l,fields,'core',[value('posting-date','ISO date','identified'),value('signed-cash-change'),value('running-cash-balance')]);
    core.push({date:p[0],change:p[1],balance:p[2],page:l.page,sourceRow:l.row});
  } else if(tag==='EVENT'){
    const [date,category,description,amount,quantity,price]=p,security=['internal_trade','noncash_transfer','equity_sale'].includes(category);
    ensure(p.length===(security?6:4)&&CATS.includes(category)&&!!description&&description.length<=1000&&money(amount),'Invalid synthetic event.');
    if(security)ensure(/^-?\d{1,16}\.\d{3}$/.test(quantity)&&money(price),'Invalid synthetic valuation inputs.');
    record(l,fields,'activity',[value('settlement-date','ISO date','identified'),value('source-category',null,'reported-input'),value('source-narrative',null,'semantic-gate'),value('signed-transaction-amount','USD','reconciled-input'),...(security?[value('signed-quantity','shares'),value('unit-price','USD/share')]:[])]);
    const sourceDate=date.slice(5,7)+'/'+date.slice(8,10);
    events.push({page:l.page,sourceRow:l.row,rowHash:l.hash,evidenceText:l.text,date,sourceDate,dateStatus:'observed',category,description,amount,cash:category==='noncash_transfer'?'0.00':amount,...(security?{quantity,price}:{})});
  }
 }
 ensure(period&&keys.every(k=>k in controls)&&CATS.every(k=>k in cats)&&controls.count===events.length&&events.length<=5000,'Incomplete synthetic controls.');
 const month=+period.slice(-2),year=+period.slice(0,4);
 const dateOk=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d.slice(0,7)===period&&+d.slice(8)>=1&&+d.slice(8)<=dateMonthLength(year,month);
 const errors=[],flags=[],actual=table(),days=table(),coreDays=table(),positions=[];
 const ck=(label,a,b)=>{if(a!==b)errors.push('Synthetic '+label+' variance.')};
 let internal=0n,market=0n,run=val(controls.cashOpen),prior='',cash=0n;
 for(const e of events){
  ensure(dateOk(e.date),'Synthetic event date outside period.');e.id=`${period}-P${e.page}-R${e.sourceRow}`;e.period=period;
  const cat=e.category,amt=val(e.amount),effect=val(e.cash);
  if((['interest','dividend','exchange'].includes(cat)&&amt<0n)||(cat==='fee'&&amt>=0n))errors.push('Synthetic category sign mismatch.');
  if(cat==='deposit'&&amt<0n||cat==='withdrawal'&&amt>0n)flags.push('Signed adjustment: '+e.id+'; review required.');
  add(actual,cat,amt);cash+=effect;
  if(cat!=='noncash_transfer')add(days,e.date,effect);
  if(e.quantity){
   const q=val(e.quantity),p=val(e.price);
   ensure(p>0n&&q!==0n&&(cat==='noncash_transfer'?q:-q)*p===amt*ONE,'Synthetic quantity × price mismatch.');
   if(cat==='internal_trade'){ensure(p===ONE,'Synthetic fund NAV must be $1.');internal-=amt}
   else {if(cat==='equity_sale')ensure(q<0n&&amt>0n,'Synthetic sale direction mismatch.');market+=cat==='equity_sale'?amt:-amt;positions.push(e);flags.push('Synthetic security classification requires review.')}
  }
 }
 let q=0n;
 for(const e of positions.sort((a,b)=>a.date.localeCompare(b.date))){q+=val(e.quantity);ensure(q>=0n,'Synthetic security position is negative.')}
 ck('flat security',q,0n);
 for(const k of CATS){ck(k,v(actual,k),val(cats[k]));expect(categoryRows[k],k,cats[k],fm(v(actual,k)),'USD','period category total');}
 const inv=v(actual,'dividend')+v(actual,'interest')+v(actual,'fee')+market;
 ck('investment',inv,val(controls.investment));
 const close=val(controls.opening)+v(actual,'deposit')+v(actual,'withdrawal')+v(actual,'exchange')+v(actual,'noncash_transfer')+inv;
 ck('close',close,val(controls.closing));ck('cash close',cash+val(controls.cashOpen),val(controls.cashClose));
 ck('fund close',internal+val(controls.fundOpen),val(controls.fundClose));
 for(const [k,expected] of [['investment',inv],['closing',close],['cashClose',cash+val(controls.cashOpen)],['fundClose',internal+val(controls.fundOpen)]]){
  expect(controlRows[k],k,controls[k],fm(expected),'USD','period financial control');
 }
 expect(controlRows.count,'count',controls.count,events.length,'records','period activity count');
 ck('holdings',val(controls.cashClose)+val(controls.fundClose),close);
 ck('opening split',val(controls.cashOpen)+val(controls.fundOpen),val(controls.opening));
 for(const row of core){
   ensure(dateOk(row.date)&&row.date>=prior,'Synthetic core dates missing or out of order.');prior=row.date;
   const d=val(row.change);run+=d;add(coreDays,row.date,d);ck('running cash',run,val(row.balance));
   expect(row.page+':'+row.sourceRow,'running cash',row.balance,fm(run),'USD','core running cash balance');
 }
 ck('core close',run,val(controls.cashClose));
 const allDays=new Set([...Object.keys(days),...Object.keys(coreDays)]);
 for(const day of allDays)ck('daily cash',v(days,day),v(coreDays,day));
 const control={...controls,period,categories:cats,core,pages:ev.pageCount,sourceHash:ev.sourceHash,sourceName:'Synthetic PDF '+ev.sourceHash.slice(0,12),controlProvenance:'Synthetic statement summary and core activity parsed independently from event rows.'};
 return {pass:!errors.length,errors,flags,sourceRows,synthetic:true,runningChecks:core.length,dailyChecks:allDays.size,ytdChecks:0,...(!errors.length?{packet:{version:1,currency:'USD',label:'Synthetic PDF statement; review required',events,controls:[control]}}:{})};
}
