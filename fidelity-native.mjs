/** Browser port of v0.6 fidelity.py. All arithmetic is fixed-point (10^-6), not float. */
const RE_HUNDRED=10000n, RE_THOUSAND=1000n, ONE=1000000n;
export const CATS=['deposit','withdrawal','exchange','dividend','interest','fee','internal_trade','noncash_transfer','equity_sale'];
const M=String.raw`-?\$?\d[\d,]*\.\d{2}`;
const TOKEN=new RegExp(String.raw`(?<![\w.])(?:${M}|-)(?![\w.])`,'g');
const NUM=/(?<![\w.])-?\$?\d[\d,]*\.\d+(?![\w.])/g;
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
function val(s){
 if(s==='-')return 0n;
 const t=s.replace(/[$,]/g,'').match(/^(-?)(\d{1,16})(?:\.(\d{1,6}))?$/);
 ensure(t,'Unsupported numeric precision or amount length.');
 return (t[1]?-1n:1n)*(BigInt(t[2])*ONE+BigInt((t[3]??'').padEnd(6,'0')));
}
function fm(x,n=2){
 const step=n===2?RE_HUNDRED:RE_THOUSAND;
 ensure(x%step===0n,'Statement precision cannot be represented exactly.');
 const a=abs(x)/step,p=10n**BigInt(n); return (x<0n?'-':'')+a/p+'.'+String(a%p).padStart(n,'0');
}
function last(s){const a=s.match(TOKEN);ensure(a,'Missing amount column.');return val(a.at(-1))}
function pair(s){const a=s.match(TOKEN);ensure(a?.length>=2,'Missing summary numeric pair.');return a.slice(0,2).map(val)}
const mapMoney=x=>Object.fromEntries(Object.entries(x).map(([k,n])=>[k,fm(n)]));
const dateMonthLength=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate();
function labelMatch(line,label){
 return new RegExp(String.raw`(?:^|\s{3,})${ESC(label)}\s{2,}(?=[-\$\d])`).exec(line)
  ?? (['Change in Investment Value','Ending Account Value'].includes(label)?new RegExp(String.raw`^${ESC(label)}\s*\**\s{2,}`).exec(line):null);
}
export function parseFidelity(ev){
 const pages=ev.pages, summary=pages[1]?.lines??[];
 ensure(pages.length===ev.pageCount&&!ev.emptyPages.length,'Incomplete or non-text statement pages.');
 for(let i=0;i<pages.length;i++){
   const marks=pages[i].lines.map(l=>/^(\d+) of (\d+)$/.exec(l.text)).filter(Boolean);
   ensure(marks.length===1&&+marks[0][1]===i+1&&+marks[0][2]===pages.length&&pages[i].page===i+1,'Printed page sequence or page count mismatch.');
 }
 const s=summary.map(l=>l.text).join('\n');
 ensure(['INVESTMENT REPORT','Account Summary','Beginning Account Value','Fidelity Government Cash Reserves'].every(x=>s.includes(x)),'Unsupported Fidelity layout; use the existing manual-mapping workflow.');
 const date=PERIOD.exec(s);
 ensure(date&&date[1]===date[3]&&date[2]===date[5],'Expected monthly statement period.');
 const month=MONTHS.indexOf(date[1])+1,year=+date[2],period=date[2]+'-'+String(month).padStart(2,'0');
 ensure(month>0&&year>=1000&&+date[4]===dateMonthLength(year,month),'Invalid or incomplete statement month.');
 function field(label,optional=false,lines=summary){
   const found=[];for(const {text:t} of lines){const m=labelMatch(t,label);if(m)found.push(pair(t.slice(m.index+m[0].length)))}
   if(!found.length&&optional)return [0n,0n];
   ensure(found.length===1,'Missing or ambiguous statement summary field: '+label);
   return found[0];
 }
 function holding(label){for(const {text:t} of summary){const m=labelMatch(t,label),first=m?t.slice(m.index+m[0].length).match(TOKEN)?.[0]:null;if(first)return val(first)}throw Error('Missing ending holding: '+label)}
 const [opening]=field('Beginning Account Value'),[closing]=field('Ending Account Value');
 const monthly={},ytd={};
 for(const [k,label] of Object.entries(SUMMARY))[monthly[k],ytd[k]]=field(label,SUM_OPTIONAL.has(k));
 const cashclose=holding('Cash'),fundclose=holding('Fidelity Government Cash Reserves'),cover=pages[0].lines;
 ensure(cover.some(x=>x.text.includes(date[0])),'Cover and summary period mismatch.');
 let coverChecks=0;
 for(const label of ['Beginning Account Value','Ending Account Value','Additions','Subtractions','Transfers Between Fidelity Accounts','Change in Investment Value']){
   const opt=label==='Transfers Between Fidelity Accounts',a=field(label,opt,cover),b=field(label,opt);
   ensure(a.every((x,i)=>x===b[i]),'Cover/summary mismatch: '+label);coverChecks+=2;
 }
 const hp=pages.filter(p=>p.lines.some(l=>l.text==='Holdings'));
 ensure(hp.length===1,'Expected one supported detailed holdings page.');
 const hl=hp[0].lines;
 for(const [label,expected] of [['CASH',cashclose],['FIDELITY GOVERNMENT CASH RESERVES',fundclose]]){
   const ts=hl.filter(l=>new RegExp(String.raw`^${ESC(label)}\s{2,}`).test(l.text));
   ensure(ts.length===1,'Missing or ambiguous detailed holding.');
   const nums=ts[0].text.slice(label.length).match(NUM);
   ensure(nums?.length>=3,'Missing detailed holding columns.');
   const [qty,price,value]=nums.slice(0,3).map(val);
   ensure(price===ONE&&qty*price===value*ONE&&value===expected,'Detailed holdings value/NAV mismatch.');
 }
 const htotal=hl.filter(l=>/^Total Holdings\s{2,}/.test(l.text));
 ensure(htotal.length===1&&val(htotal[0].text.match(TOKEN)?.[0]??'')===closing,'Detailed holdings total mismatch.');
 const events=[],core=[],totals=table(),pending=[],seenSecurity=new Set(),sectionSeen=new Set();
 const flags=['Confirm all files belong to the same authorized account; redaction prevents reliable account-identity verification.'];
 let activityPages=0;
 for(const p of pages.slice(2)){
  const lines=p.lines;if(!lines.some(l=>l.text==='Activity'))continue;
  activityPages++;ensure(lines.some(l=>l.text.includes(date[0])),'Activity page period mismatch.');
  let section=null;
  for(let j=0;j<lines.length;j++){
   const l=lines[j],t=l.text,head=t.replace(/ \(continued\)$/,'');
   if(SECTIONS.has(head)){section=SECTIONS.get(head); sectionSeen.add(section); continue}
   if(t.startsWith('Total ')||t.startsWith('Net Securities')){
    for(const [prefix,k] of SUBTOTALS)if(t.startsWith(prefix)){ensure(!(k in totals),'Duplicate section subtotal: '+k);totals[k]=last(t);break}
    if(!t.startsWith('Total Securities Bought')&&!t.startsWith('Total Securities Sold'))section=null;
    continue;
   }
   if(t.startsWith('Additional Information')||t.startsWith('Cost basis and gain/loss'))section=null;
   const dm=DT.exec(t);if(!dm)continue;
   ensure(section,'Unrecognized dated activity outside a supported section.');
   const sd=dm[1],full=sd.length===5,day=full?period+'-'+sd.slice(-2):null;
   if(full){ensure(+sd.slice(0,2)===month,'Activity outside statement period.');ensure(+sd.slice(-2)>=1&&+sd.slice(-2)<=dateMonthLength(year,month),'Invalid settlement date.')}
   if(section==='core'){
    ensure(full,'Incomplete core date.');
    const ts=t.match(TOKEN),nums=t.slice(dm[0].length).match(NUM);
    ensure(ts?.length===2&&nums?.length>=3,'Malformed core cash row.');
    const [change,balance]=ts.map(val),[q,price]=nums.slice(0,2).map(val);
    ensure(price===ONE&&q===change&&(!t.includes('You Sold')||q<0n)&&(!t.includes('You Bought')||q>0n),'Core quantity, NAV or direction mismatch.');
    core.push({date:day,change:fm(change),balance:fm(balance),page:p.page,sourceRow:l.row});continue;
   }
   let cat=section,amount=last(t),description='';const extra={};
   if(section==='income'){
    if(t.includes('Interest Earned')){cat='interest';description='Interest earned'}
    else if(t.includes('Dividend Received')){cat='dividend';description='Dividend received'}
    else throw Error('Unrecognized income row.');
   } else if(section==='fee'){
    ensure(t.includes('WIRE FEE'),'Unsupported fee row.');description='Wire fee';
   } else if(section==='deposit'){
    ensure(/Wire Trans From Bank|Adj Wire From Bank/.test(t),'Unknown deposit row.');
    description=t.includes('Adj Wire')?'Adjustment to incoming deposit':'Incoming bank deposit';
   } else if(section==='withdrawal'){
    ensure(/Wire Tfr To Bank|Adjust Wire To Bank/.test(t),'Unknown withdrawal row.');
    description=t.includes('Adjust Wire')?'Adjustment to outgoing withdrawal':'Outgoing bank wire withdrawal';
    const ref=/\b(?:WD|WR)\d+\b/.exec(t);if(ref)extra.reference=ref[0];
   } else if(section==='exchange'){
    ensure(t.includes('Transferred From'),'Unsupported exchange direction.');description='Incoming other brokerage account exchange';
   } else if(section==='trade'||section==='noncash_transfer'){
    const nums=t.slice(dm[0].length).match(NUM);ensure(nums?.length,'Missing security quantity.');
    const q=val(nums[0]);let price=nums.length>1?val(nums[1]):0n;
    if(section==='trade'&&t.includes('FIDELITY GOVERNMENT CASH')){
      cat='internal_trade';price=ONE;description=q>0n?'Money-market fund purchase':'Money-market fund redemption';
    } else if(section==='trade'&&t.includes('You Sold')){cat='equity_sale';description='Equity sale proceeds'}
    else if(section==='noncash_transfer'){
      const follow=lines.slice(j+1,j+3),m=new RegExp(String.raw`VALUE OF TRANSACTION\s*(${M})`).exec(follow.map(x=>x.text).join(' '));
      ensure(m,'Missing noncash transaction value.');
      amount=val(m[1])*(q>0n?1n:-1n);description=q>0n?'Noncash securities received':'Noncash securities transferred out';
      extra.valueEvidence=follow.map(x=>({page:p.page,row:x.row,hash:x.hash,text:x.text}));
    } else throw Error('Unsupported securities activity.');
    if(cat==='equity_sale'||cat==='noncash_transfer'){
      const ids=(t.slice(dm[0].length).match(/(?<![\w.])[0-9A-Z]{9}(?![\w.])/g)??[]).filter(s=>/\d/.test(s));
      ensure(ids.length===1,'Missing or ambiguous equity identifier.');
      seenSecurity.add(ids[0]);ensure(seenSecurity.size<=1,'Multiple equity securities are unsupported.');
    }
    ensure(price>0n&&(cat==='noncash_transfer'?q:-q)*price===amount*ONE,'Security value fails quantity × price.');
    extra.quantity=fm(q,3);extra.price=fm(price);
   }
   const e={id:`${period}-P${p.page}-R${l.row}`,period,date:day,sourceDate:sd,dateStatus:full?'observed':'inferred',page:p.page,sourceRow:l.row,rowHash:l.hash,evidenceText:t,category:cat,description,amount:fm(amount),cash:fm(cat==='noncash_transfer'?0n:amount),...extra};
   if(!full)pending.push(e);events.push(e);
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
 const ck=(k,a,b)=>{if(a!==b)errors.push(period+' '+k+': '+fm(a-b))};
 for(const k of ['deposit','withdrawal','exchange','dividend','interest'])ck(k,v(cat,k),monthly[k]);
 for(const k of ['deposit','withdrawal','exchange','fee'])ck('section '+k,v(cat,k),v(totals,k));
 ck('income subtotal',v(cat,'interest')+v(cat,'dividend'),v(totals,'income'));
 ck('securities subtotal',v(cat,'internal_trade')+v(cat,'equity_sale'),v(totals,'trade'));
 let pos=0n;
 for(const e of security.sort((a,b)=>a.date.localeCompare(b.date))){pos+=val(e.quantity);if(pos<0n)errors.push('Negative security position.')}
 ck('flat position',pos,0n);
 const market=v(cat,'equity_sale')-v(cat,'noncash_transfer'),investment=v(cat,'dividend')+v(cat,'interest')+v(cat,'fee')+market;
 const calc=opening+v(cat,'deposit')+v(cat,'withdrawal')+v(cat,'exchange')+v(cat,'noncash_transfer')+investment;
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
 const control={period,opening:fm(opening),closing:fm(closing),cashOpen:fm(cashopen),cashClose:fm(cashclose),fundOpen:fm(fundopen),fundClose:fm(fundclose),investment:fm(monthly.investment),count:events.length,pages:ev.pageCount,sourceHash:ev.sourceHash,sourceName:'Local PDF '+ev.sourceHash.slice(0,12),categories:Object.fromEntries(CATS.map(k=>[k,fm(v(cat,k))])),core,monthly:mapMoney(monthly),ytd:mapMoney(ytd),gross:Object.fromEntries(GROSS.map(k=>[k,fm(v(gross,k))])),controlProvenance:'Statement summary, holding balances, detail subtotals and core cash; counts/gross/category breakdown partly derived from parsed activity. Opening asset split inferred from first core balance.'};
 return {pass:!errors.length,errors,flags,events,control,dailyChecks:allDays.size,runningChecks:core.length,calculatedClosing:fm(calc),sourceChecks:{printedPages:pages.length,coverCells:coverChecks,holdings:3,activityPages}};
}
export function combineFidelity(results){
 ensure(results.length,'No statements.');
 const r=[...results].sort((a,b)=>a.control.period.localeCompare(b.control.period)),errors=r.flatMap(x=>x.errors),hashes=new Set();
 let ytdChecks=0,prior,lastMonth;
 for(const x of r){
   const c=x.control,p=c.period,m=+p.slice(0,4)*12+(+p.slice(-2));
   if(hashes.has(c.sourceHash))errors.push('Duplicate document.');
   hashes.add(c.sourceHash);
   if(prior){
    if(m!==lastMonth+1)errors.push('Missing or duplicate period.');
    for(const [a,b] of [['opening','closing'],['cashOpen','cashClose'],['fundOpen','fundClose']])if(c[a]!==prior[b])errors.push(p+' continuity '+a);
   }
   const jan=p.endsWith('-01');
   if(jan||prior?.period.slice(0,4)===p.slice(0,4))for(const [k,value] of Object.entries(c.monthly)){
      ytdChecks++;if(val(value)!==val(c.ytd[k])-(jan?0n:val(prior.ytd[k])))errors.push(p+' YTD '+k);
   }
   prior=c;lastMonth=m;
 }
 const events=r.flatMap(x=>x.events);
 if(events.length>5000)errors.push('Batch has too many economic events.');
 return {pass:!errors.length,errors,ytdChecks,dailyChecks:r.reduce((s,x)=>s+x.dailyChecks,0),runningChecks:r.reduce((s,x)=>s+x.runningChecks,0),sourceChecks:Object.fromEntries(['printedPages','coverCells','holdings','activityPages'].map(k=>[k,r.reduce((s,x)=>s+x.sourceChecks[k],0)])),flags:r.flatMap(x=>x.flags),periods:r.map(x=>({period:x.control.period,count:x.control.count,closing:x.calculatedClosing,pass:x.pass,sourceHash:x.control.sourceHash})),...(!errors.length?{packet:{version:1,currency:'USD',label:'Local Fidelity statement activity; review required',events,controls:r.map(x=>x.control)}}:{})};
}

/** Explicit synthetic text fixture profile, never interpreted as Fidelity evidence. */
export function parseSynthetic(ev){
 const lines=ev.pages.flatMap(p=>p.lines.map(l=>({...l,page:p.page})));
 const marker=lines.filter(l=>l.text==='CLOSEGUARD SYNTHETIC STATEMENT V1');
 ensure(marker.length===1&&marker[0].page===1&&!ev.emptyPages.length,'Not a complete supported synthetic statement.');
 const controls=table(),cats=table(),core=[],events=[];
 const set=(o,k,x)=>{ensure(!(k in o),'Duplicate synthetic field.');o[k]=x};
 const keys=['opening','closing','cashOpen','cashClose','fundOpen','fundClose','investment','count'];
 const money=x=>/^(-?)(0|[1-9]\d{0,15})\.\d{2}$/.test(x);
 let period;
 for(const l of lines){
  const [tag,...p]=l.text.split('|').map(t=>t.trim());
  if(tag==='PERIOD'){ensure(p.length===1&&!period&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p[0]),'Invalid synthetic period.');period=p[0]}
  else if(tag==='CONTROL'){
    ensure(p.length===2&&keys.includes(p[0])&&(p[0]==='count'?/^\d{1,4}$/.test(p[1]):money(p[1])),'Invalid synthetic control.');
    set(controls,p[0],p[0]==='count'?+p[1]:p[1]);
  } else if(tag==='CATEGORY'){
    ensure(p.length===2&&CATS.includes(p[0])&&money(p[1]),'Invalid synthetic category.');set(cats,p[0],p[1]);
  } else if(tag==='CASH'){
    ensure(p.length===3&&money(p[1])&&money(p[2]),'Invalid synthetic core control.');
    core.push({date:p[0],change:p[1],balance:p[2],page:l.page,sourceRow:l.row});
  } else if(tag==='EVENT'){
    const [date,category,description,amount,quantity,price]=p,security=['internal_trade','noncash_transfer','equity_sale'].includes(category);
    ensure(p.length===(security?6:4)&&CATS.includes(category)&&!!description&&description.length<=1000&&money(amount),'Invalid synthetic event.');
    if(security)ensure(/^-?\d{1,16}\.\d{3}$/.test(quantity)&&money(price),'Invalid synthetic valuation inputs.');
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
 for(const k of CATS)ck(k,v(actual,k),val(cats[k]));
 const inv=v(actual,'dividend')+v(actual,'interest')+v(actual,'fee')+market;
 ck('investment',inv,val(controls.investment));
 const close=val(controls.opening)+v(actual,'deposit')+v(actual,'withdrawal')+v(actual,'exchange')+v(actual,'noncash_transfer')+inv;
 ck('close',close,val(controls.closing));ck('cash close',cash+val(controls.cashOpen),val(controls.cashClose));
 ck('fund close',internal+val(controls.fundOpen),val(controls.fundClose));
 ck('holdings',val(controls.cashClose)+val(controls.fundClose),close);
 ck('opening split',val(controls.cashOpen)+val(controls.fundOpen),val(controls.opening));
 for(const row of core){
   ensure(dateOk(row.date)&&row.date>=prior,'Synthetic core dates missing or out of order.');prior=row.date;
   const d=val(row.change);run+=d;add(coreDays,row.date,d);ck('running cash',run,val(row.balance));
 }
 ck('core close',run,val(controls.cashClose));
 const allDays=new Set([...Object.keys(days),...Object.keys(coreDays)]);
 for(const day of allDays)ck('daily cash',v(days,day),v(coreDays,day));
 const control={...controls,period,categories:cats,core,pages:ev.pageCount,sourceHash:ev.sourceHash,sourceName:'Synthetic PDF '+ev.sourceHash.slice(0,12),controlProvenance:'Synthetic statement summary and core activity parsed independently from event rows.'};
 return {pass:!errors.length,errors,flags,synthetic:true,runningChecks:core.length,dailyChecks:allDays.size,ytdChecks:0,...(!errors.length?{packet:{version:1,currency:'USD',label:'Synthetic PDF statement; review required',events,controls:[control]}}:{})};
}
