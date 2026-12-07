/** Bounded read-only projection of admitted Fidelity sale tax-basis disclosure. */
const SCOPE='sale-proceeds-less-reported-basis';
const TYPE='realized-tax-gain-loss';
const DOMAIN='Fidelity broker-reported tax gain/loss scoped to the identified sale. Not GAAP or entity basis, realized-gain approval, or authority to post.';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const l=x=>Array.isArray(x)?x:[];
const int=x=>Number.isSafeInteger(x)&&x>0;
const own=(o,k)=>Object.hasOwn(o??{},k);
const exact=x=>{
 const m=typeof x==='string'&&/^(-?)(\d{1,18})\.(\d\d)$/.exec(x);
 return m?(m[1]?-1n:1n)*BigInt(m[2]+m[3]):null;
};
function amountToken(t,basis=false){
 if(typeof t!=='string')return null;
 // Fidelity admits the optional one-character cost footnote only on the trade-basis cell.
 const s=basis?t.replace(/ f$/,''):t;
 const m=/^([-+]\$?|\$[-+]?|)(\d{1,16}|\d{1,3}(?:,\d{3}){1,5})\.(\d\d)$/.exec(s);
 return m?(m[1].includes('-')?-1n:1n)*BigInt(m[2].replaceAll(',','')+m[3]):null;
}
function money(x){
 if(x===null)return null;
 const a=(x<0n?-x:x).toString().padStart(3,'0');
 return (x<0n?'-':'')+a.slice(0,-2)+'.'+a.slice(-2);
}
function cellText(row,cell){
 const span=cell?.span;
 if(typeof row?.sourceText!=='string'||row.sourceText.length>4000||!Number.isSafeInteger(span?.start)||!Number.isSafeInteger(span?.end)||
   span.start<0||span.start>=span.end||span.end>row.sourceText.length)return null;
 const exact=row.sourceText.slice(span.start,span.end);
 return cell.raw===exact?exact:null;
}
function loc(doc,page,row,cell,source){
 const excerpt=cellText(row,cell);
 if(!excerpt||!int(page)||!int(row?.row)||!hex(row?.rowSha256)||!hex(doc?.documentSha256))return null;
 return {period:doc.period,page,row:row.row,hash:row.rowSha256,documentSha256:doc.documentSha256,text:row.sourceText,
  start:cell.span.start,end:cell.span.end,excerpt,source,reportedOnly:true};
}
function append(record,status,reason,evidence){
 return {...record,status,reason,evidence};
}
function locateCells(row,scope,role){return l(row?.cells).filter(x=>x?.scope===scope&&x.role===role);}
function trustedTrade(x){
 const t=x.trusted,e=x.event;
 return t?.sourceKind==='fidelity-pdf'&&t.category==='equity_sale'&&t.eventId===e.id&&t.period===e.period&&
   t.structuredSide==='sell'&&t.structuredSideBasis==='signed-quantity-profile'&&
   t.dateStatus==='observed'&&t.observedDate===e.date&&
   hex(t.locator?.documentSha256)&&hex(t.locator.rowSha256)&&
   int(t.locator.page)&&int(t.locator.row);
}
function evaluate(trade, docs, admitted){
 const e=trade.event,t=trade.trusted;
 const record={period:e.period,eventId:e.id,status:'missing',term:null,amount:null,basis:null,proceeds:null,presentation:'',evidence:[],
   arithmeticExclusion:true,scope:DOMAIN};
 if(!admitted||!trustedTrade(trade))return append(record,'missing','No trusted observed sale and admitted source-tax continuation was available.',[]);
 const eligible=docs.filter(d=>d?.period===e.period&&d.documentSha256===t.locator.documentSha256);
 if(eligible.length!==1)return append(record,eligible.length?'ambiguous':'missing',
  eligible.length?'Multiple retained documents claimed the same sale source.':'No admitted source document matched the sale locator.',[]);
 const doc=eligible[0], activityScope='activity:'+e.id, gainScope='realized-tax-disclosure:'+e.id;
 const activity=[],disclosures=[];
 for(const p of l(doc.pages))for(const row of l(p?.rows)){
  if(p.page===t.locator.page&&row?.row===t.locator.row)activity.push({page:p.page,row});
  if(l(row?.cells).some(c=>c?.scope===gainScope)||l(row?.checks).some(c=>c?.scope===gainScope))disclosures.push({page:p.page,row});
 }
 if(activity.length!==1)return append(record,activity.length?'ambiguous':'missing',
  activity.length?'More than one admitted activity row has the same sale locator.':'The typed sale row was not retained in the admitted coverage.',[]);
 const main=activity[0],row=main.row;
 if(row.role!=='activity'||row.rowSha256!==t.locator.rowSha256||row.sourceText!==t.sourceText)
  return append(record,'contradictory','Sale row provenance disagrees with the admitted source locator.',[]);
 const basisCells=locateCells(row,activityScope,'reported-tax-basis'),proceedsCells=locateCells(row,activityScope,'reported-activity-amount');
 const evidence=[];
 if(basisCells.length!==1||proceedsCells.length!==1)return append(record,basisCells.length>1||proceedsCells.length>1?'ambiguous':'missing',
   'The source lacks a unique typed sale basis and proceeds pair.',evidence);
 const basisCell=basisCells[0],proceedsCell=proceedsCells[0],b=amountToken(cellText(row,basisCell),true),p=amountToken(cellText(row,proceedsCell));
 const basisEvidence=loc(doc,main.page,row,basisCell,'Sale row: broker-reported tax basis'), proceedsEvidence=loc(doc,main.page,row,proceedsCell,'Sale row: proceeds');
 if(proceedsEvidence)evidence.push(proceedsEvidence);
 if(basisEvidence)evidence.push(basisEvidence);
 if(p===null||p<=0n||p!==exact(e.amount)||p!==exact(e.cash)||p!==exact(t.amount)||p!==exact(t.cash)||
   proceedsCell.disposition!=='profile-verified'||proceedsCell.unit!=='USD')
  return append(record,'contradictory','Typed sale proceeds do not agree with the admitted signed sale row.',evidence);
 record.proceeds=money(p);
 if(b===null||b<0n||basisCell.disposition!=='source-reported'||basisCell.unit!=='USD')
  return append(record,disclosures.length?'ambiguous':'missing',
   'No supported broker-reported sale basis; do not derive a gain from a transfer valuation.',evidence);
 record.basis=money(b);
 if(disclosures.length!==1)return append(record,disclosures.length?'ambiguous':'missing',
  disclosures.length?'More than one sale-specific disclosure was attached; no amount selected.':'No sale-specific term and signed gain/loss continuation was reported.',evidence);
 const cont=disclosures[0],candidate=cont.row;
 const types=locateCells(candidate,gainScope,TYPE),labels=locateCells(candidate,gainScope,'reported-label'),
  checks=l(candidate.checks).filter(c=>c?.scope===gainScope);
 if(candidate.role!=='continuation'||cont.page!==main.page||candidate.row!==row.row+1||
   candidate.rowSha256===row.rowSha256||types.length!==1||labels.length!==1||checks.length!==1)
  return append(record,'ambiguous','The sale disclosure is not a unique, source-adjacent typed continuation of that sale.',evidence);
 const value=types[0],label=labels[0],v=amountToken(cellText(candidate,value)),q=checks[0],
   term=/^(Long|Short)-term (gain|loss):$/.exec(cellText(candidate,label)??'');
 const disclosedEvidence=loc(doc,cont.page,candidate,value,'Sale continuation: broker-reported realized tax gain/loss');
 if(disclosedEvidence)evidence.push(disclosedEvidence);
 if(!term||v===null||!disclosedEvidence||label.disposition!=='profile-verified'||value.disposition!=='source-reported'||value.unit!=='USD')
  return append(record,'ambiguous','The reported amount, sign or tax holding-term label is missing or not supported.',evidence);
 const okSpan=l(q.spans).length===1&&q.spans[0]?.start===value.span.start&&q.spans[0]?.end===value.span.end;
 if(q.mode!==SCOPE||q.disposition!=='matched'||l(q.observedExact).length!==1||l(q.expectedExact).length!==1||!okSpan||
   l(q.units).length!==1||q.units[0]!=='USD'||l(q.subjects).length!==1||q.subjects[0]!==TYPE)
  return append(record,'ambiguous','The typed continuation lacks the required matched sale-basis check and exact source span.',evidence);
 if((term[2]==='loss'?v>=0n:v<0n)||exact(q.observedExact[0])!==v||exact(q.expectedExact[0])!==v||p-b!==v)
  return append(record,'contradictory','Reported gain/loss, sign, or exact sale proceeds less reported basis do not agree.',evidence);
 record.amount=money(v);record.term=term[1].toLowerCase();
 record.presentation='Broker-reported '+record.term+'-term tax '+term[2]+' '+record.amount+' USD; excluded from the statement bridge.';
 return append(record,'source-reported','Exact printed sale disclosure and signed proceeds less reported basis agree.',evidence);
}
/** The caller passes trusted coverage from the existing admission WeakMap. Never use a packet import. */
export function buildControllerRealizedGains(rows,{directPdf,financialDisposition,sourceCoverage}={}){
 const docs=l(sourceCoverage?.documents);
 const eligible=directPdf===true&&financialDisposition?.status==='pass'&&sourceCoverage?.pass===true&&own(sourceCoverage,'documents');
 return l(rows).filter(x=>x?.category==='equity_sale').map(trade=>evaluate(trade,docs,eligible));
}
