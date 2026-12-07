import {cellSpan} from './financial-cells.mjs';
import {isDeclaredAccountHeading} from './account-identity.mjs';
import {sourceAmount,isKnown} from './financial-history.mjs';
/** Completeness over the bounded decoded text layout, not authenticity/OCR.
 * Roles are assigned once. Numeric-parser markers outrank ancillary layout rows.
 * No financial inference is made here, and unassigned material fails closed.
 */
const MAX_ROWS=25000, MAX_ISSUES=50;
const PAGE=/^\d+ of \d+$/;
const month='January|February|March|April|May|June|July|August|September|October|November|December';
const approxLayout=/^SYNTHETIC TEST DOCUMENT - NOT A CUSTODIAN RECORD$/;
const summaryHeaders=/^(?:This Period|This Period {2,}Year-to-Date|Top Holdings|Percent of|Description {2,}Value {2,}Account|Income Summary|Realized Gains and Losses from Sales|Accrued Interest \(AI\)|Your Client|Your Account Value:|Change from Last Period:)$/;
const holdingsLayout=/^(?:Holdings|Core Account|Mutual Funds|Short-Term Funds|\(FDRXX\)|Price {2,}Total {2,}Est\. Annual {2,}Est\.Yield|Description {2,}Quantity {2,}Per Unit {2,}Market Value {2,}Income \(EAI\) {2,}\(EY\)|All positions held in cash account unless indicated otherwise\.)$/;
const holdingsProse=/^(?:EAI {2,}Estimated Annual Income \(EAI\) & Estimated Yield \(EY\)- EAI is an estimate of annual income for a specific security position over the next rolling \d{1,2} months\. EAI may be negative on short|& EY positions\. EY is calculated by dividing the current EAI for a security position by its statement closing date market value\. EAI and EY are estimates only and may include return of principal|and\/or capital gains, which would render them overstated\. Actual income and yield might be lower or higher than the estimated amounts\. For calculation details, refer to the|"Additional Information and Endnotes" section\.)$/;
const forecastProse=/^(?:This table presents the estimated monthly|The cash flows displayed are estimates provided|These estimates should not be relied upon|rate\. The estimates for all other securities|\d{1,2} months calculated based on prior and\/or declared|be made as to accuracy\. There are circumstances|Bond & CD (?:Income|Principal) includes|share certificates \(CUSCs\)\.|Stock Income includes estimated|ETP Income includes estimated|Mutual Fund Income includes estimated|Other Income includes, but is not limited|This table does not include cash flow|-- not available$)/;
const columnLabels=/^(?:Settlement(?: {2,}(?:Account|Symbol\/(?: {2,}Transaction)?))?|Symbol\/|Date|Reference {2,}Description {2,}Amount|(?:Date {2,})(?:Security Name {2,}CUSIP {2,}Description {2,}Quantity {2,}Price(?: {2,}Cost)? {2,}Amount|Reference {2,}Description {2,}Amount|Type {2,}Transaction {2,}Description {2,}Quantity {2,}Price {2,}Amount {2,}Balance))$/;
const coreHelp='For more information about the operation of your core account, please refer to your Customer Agreement.';
const admin=/^(?:ID: G\d{1,12}|BROKERAGE(?: {2,}A PARTNERSHIP)?|PARTNER|Envelope (?:#|\d{1,12}) [A-Z]{6,24}|A *\d{6,24})$/;
const accountHeader=/^(?:\d{1,8}|[A-Z0-9][A-Z0-9 .&,'()\/-]{0,65} - PARTNERSHIP|- PARTNERSHIP)$/;
const contactNotice=/^(?:In order to comply with FINRA Rule \d{3,5}, Fidelity is asking clients to review|or update trusted contact information\. To learn more, go to|www\.fidelity\.com\/trustedcontact or contact a representative\. \d+\.\d+\.\d+)$/;
const labeledBlank='This page is intentionally left blank.';
const endNotes='Additional Information and Endnotes';
const maskedBank=/^([A-Z][A-Z .,&'()/+\-]{1,61}) (\*{4,12}\d{2,6})$/d;
// Payee text is supported only immediately after a validated withdrawal and
// immediately before an exact masked bank account. No amount-like terminal
// token, decimal, signed integer, currency unit or extraneous adjacent field.
const payeeName=/^[A-Z][A-Z .,&#'()/\-]{1,76}$/;
const numericPayee=[
 [/^(\d{1,4})([A-Z]{1,4} FUND [IVXLCDM]{1,7} (?:LP|L\.P\.|LLC))$/d,[['entity-name-prefix',null,'source-reported'],['destination-payee-name',null,'source-reported']]],
 [/^(\d{1,4}) (VENTURES (?:FUND )?[IVXLCDM]{1,7},? (?:LP|L\.P\.|LLC))$/d,[['entity-name-prefix',null,'source-reported'],['destination-payee-name',null,'source-reported']]],
 [/^([A-Z]{2,8}) (20\d{2}) (PRIVATE MARKETS(?:,? (?:LP|L\.P\.|LLC))?)$/d,[['entity-name-prefix',null,'source-reported'],['fund-vintage','year','source-reported'],['destination-payee-name',null,'source-reported']]]
];
function payeeCells(l,scope){
  if(inNameUnit.test(l.text))return null;
  if(payeeName.test(l.text))return [cellSpan(l.text,0,l.text.length,'destination-payee-name',null,'source-reported',scope)];
  for(const [re,types] of numericPayee){const m=re.exec(l.text);if(m)return exactParts(l,m,types,scope);}
  return null;
}
const inNameUnit=/\b(?:USD|EUR|GBP|CAD|JPY|AUD|SHARES?|DOLLARS?|CENTS?)\b/;
const summaryProseBound=/^(?:\*{1,2}$|\*{1,2} *(?:Reflects (?:appreciation or depreciation|the sum|the amount))[A-Za-z ,()./-]*|from Other Activity In or Out and Multi-currency transactions[,A-Za-z -]*|income earned during the statement period\.|\(May not reflect all gains and losses due to incomplete cost basis\)|Free credit balances \(FCB\) include cash credits[A-Za-z ,.-]*|deposits, cash dividends, and interest payments which have not been transferred to|a money market fund or FDIC core position\.[A-Za-z ,.-]*|and credit balances that exceed the amount required[A-Za-z ,.-]*|obligations\. Refer to the back of your statement[A-Za-z ,.-]*|Refer to the back of your statement[A-Za-z ,.-]*|Your Advisor is an independent organization[A-Za-z ,().'-]*|\(FBS\), Member NYSE, SIPC[A-Za-z ,().'-]*)$/;
const holdingYieldNote=/^-- (\d{1,3})-day yield: (\d{1,3}\.\d{1,6}%)$/d;
// Nonfinancial numbers are consumed only by a bounded notice grammar. In
// recognized issuer disclosures, unclassified numeric-bearing tokens fail
// closed. Regulatory amounts are external-party disclosures, not balances.
const notices=[
 ['retention-notice',/^(?:Please )?(?:retain|keep) (?:this|your) statement (?:for your records|for \d{1,2} years(?: under your retention policy)?)\.$/i],
 ['reading-notice',/^(?:Contact your advisor for (?:help reading the report|details about the \d{1,2} options)|Please review the \d{1,2} instructions included in your welcome letter|Our policy guide has \d{1,2} chapters)\.$/i],
 ['issuer-net-capital',/^Services LLC \(NFS\)\. At [A-Za-z]+ \d{1,2}, \d{4}, NFS, an affiliate of Fidelity Brokerage Services LLC, had net capital of \$\d{1,3}(?:,\d{3})* million, which was \d{1,3}\.\d{2} percent of aggregate$/],
 ['issuer-excess-capital',/^debit items and exceeded its minimum requirement by \$\d{1,3}(?:,\d{3})* million\. To acquire the Statement of Financial Condition of National Financial Services LLC \(NFS\), go$/],
 ['pricing-method',/^Contributions\/Distributions - Summarizes Traditional IRA and Roth IRA contributions, and taxable and estimates, particularly for fixed income securities, may be based on certain minimum principal amounts \(e\.g\. \$\d{1,3}(?:,\d{3})*$/],
 ['sipc-coverage',/^accordance with the Securities Investor Protection Corporation \(SIPC\) up to \$\d{1,3}(?:,\d{3})* \(including cash claims marketing and shareholder services provided by FBS or NFS\. Brokerage services are provided by FBS, which$/],
 ['sipc-cash-limit',/^limited to \$\d{1,3}(?:,\d{3})*\)\. For more information, including the SIPC brochure, please see www\.sipc\.org or call clears all transactions through its affiliate NFS\. NFS carries all brokerage accounts\. FBS and NFS are$/],
];
const metadataPatterns=[
 ['document-revision',/\b\d{5,9}\.\d{1,3}\.\d{1,3}\b(?:\s*$)/g],
 ['support-url',/\bhttps:\/\/[a-z0-9.-]+\/[a-zA-Z0-9._\/-]+/g],
 ['support-phone',/(?<![\d-])(?:(?:1-)?\d{3}-\d{3}-\d{4}|\(\d{3}\) \d{3}-\d{4})(?![\d-])/g],
 ['masked-service-reference',/(?<=call +| at +|FBS at +|unless your +|^)\d{4}(?=[.,])/g],
 ['regulatory-reference',/\b(?:Securities Exchange Act of \d{4}|[Rr]ule \d{2}b-\d{1,2}(?:\(a\))?|Form \d{4}-B|\d{2}b-\d(?= fees)|Copyright \d{4})\b/g],
 ['methodology-parameter',/\b(?:next (?:rolling )?\d{1,2} months|\d{1,2} months calculated|\d{1,2} decimal places|\d{1,3}%(?=, the difference between| trade on parity))(?!\w)/g],
 ['issuer-effective-date',/\bEffective (?:on or after )?(?:January|February|March|April|May|June|July|August|September|October|November|December) (?:\d{1,2}, )?\d{4}\b/g],
 ['issuer-office-address',/\bP\.O Box \d{5,8}, Cincinnati, OH \d{5}\b/g],
];
const issuerCue=/\b(?:Fidelity|FBS|NFS|FINRA|BrokerCheck|Moody|SEC|SIPC|Securities and Exchange Commission|Municipal Securities Rulemaking Board|IRA|portfolio|prospectus|market data|rights|joint notice|government|invest(?:ment|or)|copyright|disclosure|agent|financial professional|Fidelity\.com|administrator|CUSIP|regulatory|order|ratings|shares|market value|revenues|moody|redistributed|moody's|IRAs?)\b/i;
const subsection=/^(?:Order Flow Practices:|Order Routing Disclosure Quarterly reports:|BrokerCheck\(R\) by FINRA:|Municipal Securities Rulemaking Board Investor Brochure:|Fidelity is required by the Securities Exchange Act|National Financial Services LLC|We are also providing you|A more detailed description|If your brokerage account is established|Estimated Annual Income|Copyright |Moody's|Please go to Fidelity\.com\/disclosures|Interval Fund Owners:|Fractional Share Trading -|Payment for Order Flow -|The account on this Investment Report is registered to:|Effective |Important information about your telephone|If you have a question about your account or require service,)/;
const monetaryLexical=/[\d$€£¥%+]|\b(?:[A-Z]{3}\s+\d|\d+\s+[A-Z]{3})\b/;
const affirmativeSyntax=t=>/[a-z]{3}/.test(t)||/^[A-Z ,/'-]+$/.test(t)&&t.length>40;
const disclosureSentence=/[.!?](?:["')]+)?$/;
const wrappedDisclosureStart=/^(?:[a-z('"&]|https:\/\/|\d{3}-\d{3}-\d{4} and FINRA|Services LLC \(NFS\)|Securities Lottery Process|Process by writing|Estimated Annual Income|Moody|Banks?|NFS\b|FBS\b|Fidelity\b|FINRA\b|SIPC\b|SEP-IRAs\b|Bank at which|Account, call Fidelity|Brokerage|American-style options|RATINGS\b|REPACKAGED\b|SUCH PURPOSE\b|WRITTEN CONSENT\b)/;
const conventionalMoneyWords=/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|teen|dozen|hundred|thousand|million|billion)\b[^.;:]{0,45}\b(?:US dollars|dollars|cents|USD|shares|units|basis points|percent)\b/i;
const reportedFinancialEvent=/\b(?:booked|remitted|disbursed|posted|debited|charged|settled|withdrawn|executed|transferred|received|reversed)\b[^.?!]{0,100}\b(?:cash|funds|amount|payment|wire|deposit|withdrawal|adjustment|fee|credit|debit|proceeds|interest|distribution)\b/i;
const legalHeading=/\b(?:Order (?:Flow|Routing)|Regulatory|Requirements?|Agreement|Fee Schedule|Terms and Conditions|BrokerCheck|Copyright|Rules?|Protection|Investor Brochure|Account is registered|Custody)\b/i;
function proofOfIssuerLine(text,prior,kind){
 if(subsection.test(text))return true;
 if(['endnotes','activity'].includes(kind)&&/^(?:tablished with asset based pricing, please review the terms and conditions governing this program:|Transaction Account options\. You can obtain the most current versions of the Client Agreements at https:\/\/i\.fidelity\.com\/accountdocuments Please contact your|Authorized agent\/Advisor(?: should you have any questions)?\. \d{5,9}\.\d{1,3}\.\d{1,3})$/.test(text))return true;
 if(kind==='disclosure'&&text==='most recent month-end performance. Each fund reserves the right to terminate or modify its exchange')return true;
 // Two-column printed disclosure begins with the exact assistance heading;
 // its wrapped lines may contain independent columns. Account data is
 // excluded even there by numerical and economic-assertion checks below.
 if(kind==='disclosure'&&/^(?:Cost Basis, Gain\/Loss, and Holding Period Information -|Cost - Fidelity provides purchase cost information|Transaction profit or loss is calculated|Total Value - The reported market value|Unrealized Gain\/Loss -|Holding Type Percentage -|Account Protection - Securities in accounts carried by NFS|Information About Mutual Funds and Their Performance -)/.test(text))return true;
 if(kind==='disclosure'&&prior&&(prior.length>=95||wrappedDisclosureStart.test(text)&&prior.length>=50))return true;
 if(!prior)return false;
 if(prior.length>=62&&wrappedDisclosureStart.test(text)&&(!disclosureSentence.test(prior)||prior.length>=110))return true;
 if(issuerCue.test(text)&&legalHeading.test(text)&&/^[A-Z][a-z]/.test(text))return true;
 return false;
}
function disclosure(l,context,scope){
 const t=l.text;
 const notice=notices.find(([,v])=>v.test(t));
 // Explicit issuer regulatory financial notices require the contextual issuer
 // topic. Retention and reading notices are independent document-level forms.
 if(notice&&(/^(?:retention|reading)/.test(notice[0])||context)){
    const fields=[];
    const number=/[-+]?\$?\d[\d,]*(?:\.\d+)?%?/g;
    let cursor=0;
    for(const m of t.matchAll(number)){
      const start=m.index,end=m.index+m[0].length;
      if(start>cursor)fields.push(cellSpan(t,cursor,start,'disclosure-context',null,'non-account-disclosure',scope));
      fields.push(cellSpan(t,start,end,notice[0],m[0].includes('$')?'USD':m[0].endsWith('%')?'percent':null,'non-account-disclosure',scope));
      cursor=end;
    }
    if(cursor<t.length)fields.push(cellSpan(t,cursor,t.length,'disclosure-context',null,'non-account-disclosure',scope));
    return fields;
 }
 if(!context||t.length>245||conventionalMoneyWords.test(t)||reportedFinancialEvent.test(t)&&!/(?:information|source|venue|marketplace|how|trade publication|details|ASC|Securities and Exchange Commission|approval|reinvestment|disclosure|in connection with the routing|published estimates|based on current market quotes)/i.test(t)||!affirmativeSyntax(t)&&!/^\d{5,9}\.\d{1,3}\.\d{1,3}$/.test(t))return null;
 const candidates=[];
 for(const [role,pattern] of metadataPatterns)for(const m of t.matchAll(pattern))candidates.push({role,start:m.index,end:m.index+m[0].length});
 candidates.sort((a,b)=>a.start-b.start||b.end-a.end);
 let cursor=0;const fields=[];
 for(const {role,start,end} of candidates){
    if(start<cursor)continue;
    if(monetaryLexical.test(t.slice(cursor,start)))return null;
    if(start>cursor)fields.push(cellSpan(t,cursor,start,'issuer-disclosure-prose',null,'non-account-disclosure',scope));
    fields.push(cellSpan(t,start,end,role,null,'non-account-disclosure',scope));cursor=end;
 }
 if(monetaryLexical.test(t.slice(cursor)))return null;
 if(cursor<t.length)fields.push(cellSpan(t,cursor,t.length,'issuer-disclosure-prose',null,'non-account-disclosure',scope));
 return fields;
}
const exactParts=(l,m,types,scope)=>m.indices.slice(1).flatMap((range,i)=>range?[cellSpan(l.text,range[0],range[1],...types[i],scope)]:[]);
// Forecast values are displayed whole-dollar estimates, not posted activity.
// Validate the complete table independently of the brokerage ledger. A row's
// horizontal sum cannot authorize a duplicate month or a wrong column total.
const forecastNames=['forecast-bond-income','forecast-bond-principal','forecast-stock-income','forecast-etp-income','forecast-mutual-fund-income','forecast-other-income','forecast-total'];
const forecastMonths=month.split('|');
const rollingPublication=/^\(Rolling as of ([A-Za-z]+) (\d{1,2}), (\d{4}) *\)$/;
const forecastOrdinal=(year,n)=>year*12+n;
const forecastPattern=new RegExp('^((?:'+month+')(?: \\d{4})?|Total)'+Array(7).fill(' {2,}(-{2}|\\$?(?:\\d{1,16}|\\d{1,3}(?:,\\d{3}){1,5}))').join('')+'$','d');
function forecastCells(l){
 const m=forecastPattern.exec(l.text);if(!m)return null;
 return {label:m[1],line:l,values:m.slice(2).map(value=>sourceAmount({value},x=>BigInt(x.replace(/[$,]/g,''))).value),
  cells:exactParts(l,m,[[m[1]==='Total'?'forecast-total-label':'forecast-period',null,'source-reported'],...forecastNames.map((name,i)=>[name,'USD',m[i+2]==='--'?'not-reported':'source-reported-estimate'])],'cash-flow-forecast')};
}
function verifiedForecast(ev,statementPeriod){
 const sites=ev.pages.flatMap(p=>p.lines.filter(l=>l.text==='Estimated Cash Flow').map(l=>({p,l})));
 if(!sites.length)return new Map();
 const reject=(p,l,msg,prior)=>{throw Error('Page '+p.page+', extracted row '+l.row+': '+msg+
  (prior?' (also page '+prior.p.page+', extracted row '+prior.l.row+').':'.'));};
 if(sites.length!==1)reject(sites[1].p,sites[1].l,'Repeated Estimated Cash Flow heading in the single-account forecast scope',sites[0]);
 const {p,l:heading}=sites[0], rows=[];
 if(p.page<=2||!p.lines.slice(0,5).some(l=>l.text==='Account Summary')||p.lines.some(l=>l.text==='Activity'||l.text==='Holdings'))
  reject(p,heading,'Estimated Cash Flow is outside the supported forecast section');
 for(const l of p.lines){
  const f=forecastCells(l);
  if(f){if(l.row<=heading.row)reject(p,l,'Forecast values appear before their heading');rows.push(f);}
 }
 const totals=rows.filter(r=>r.label==='Total');
 if(totals.length!==1)reject(p,totals[1]?.line??heading,totals.length?'Duplicate forecast total':'Forecast total is missing',
  totals.length?{p,l:totals[0].line}:null);
 const total=totals[0], monthly=rows.filter(r=>r!==total);
 if(!monthly.length||monthly.length>12||rows.at(-1)!==total)reject(p,total.line,'Expected one to twelve monthly forecast rows, then one total');
 const [yy,mm]=statementPeriod.split('-').map(Number);
 const statementMonth=forecastOrdinal(yy,mm-1);
 // An optional printed date is a distinct source claim. It must be on the
 // forecast page and match the supported statement boundary; a missing date
 // is not supplied by the engine and never carries the same provenance.
 const dates=ev.pages.flatMap(page=>page.lines.filter(l=>/^\(?Rolling as of\b/i.test(l.text)).map(l=>({p:page,l})));
 if(dates.length>1)reject(dates[1].p,dates[1].l,'Duplicate forecast publication date; confirm the statement and forecast scope manually',dates[0]);
 const dateSite=dates[0]??null;
 if(dateSite){
   const {p:datePage,l}=dateSite;
   if(datePage.page!==p.page||l.row<=heading.row||l.row>=monthly[0].line.row)
     reject(datePage,l,'Forecast publication date is outside its supported heading and value scope; reconcile manually');
   const m=rollingPublication.exec(l.text);
   const monthIndex=m?forecastMonths.indexOf(m[1]):-1,day=m?Number(m[2]):NaN,dateYear=m?Number(m[3]):NaN;
   const end=monthIndex<0?NaN:new Date(Date.UTC(dateYear,monthIndex+1,0)).getUTCDate();
   if(monthIndex<0||dateYear<1000||dateYear>9999||day<1||day>end)
     reject(datePage,l,'Invalid forecast publication date; verify the printed date manually');
   if(dateYear!==yy||monthIndex!==mm-1||day!==end)
     reject(datePage,l,'Forecast publication date does not match the statement close; confirm the forecast period manually');
 }
 const labels=monthly.map(r=>{const [name,y]=r.label.split(' ');return {month:forecastMonths.indexOf(name),year:y?Number(y):null};});
 const anchor=labels.findIndex(x=>x.year!==null);
 // The forecast display omits repeated years. Start from the first printed
 // year if present; otherwise bound the first occurrence by statement month.
 let year=anchor<0?yy+(labels[0].month<mm?1:0):labels[anchor].year;
 for(let i=anchor;i>0;i--)if(labels[i-1].month>labels[i].month)year--;
 let previousMonth=-1, firstPeriod=null;
 const seen=new Map(), manifests=new Map();
 const cols=Array(7).fill(0n);
 const check=(scope,observed,expected,names,spans,mode)=>({scope,observedExact:observed.map(String),expectedExact:expected.map(String),
  units:names.map(()=>'USD'),spans,subjects:names,
  mode:dateSite?mode:mode==='forecast-row-components'?'Estimate row ties to displayed components; publication date not reported':'Estimate totals tie to displayed months; publication date not reported',
  disposition:'internally-reconciled-estimate'});
 const addRow=(f,scope)=>{
  // The estimate table reconciles displayed estimates only. A blank
  // component contributes nothing to the displayed subtotal, but is not a
  // numeric source observation and does not prove no future cash flow.
  const sum=f.values.slice(0,6).filter(isKnown).reduce((a,b)=>a+b,0n);
  if(isKnown(f.values[6])&&sum!==f.values[6])reject(p,f.line,'Forecast row components do not match their displayed whole-dollar total');
  if(!isKnown(f.values[6])&&sum!==0n)reject(p,f.line,'Forecast row total is not reported despite nonzero displayed components');
  manifests.set(f.line.row,{cells:f.cells,checks:isKnown(f.values[6])?[check(scope,[f.values[6]],[sum],[forecastNames[6]],[f.cells[7].span],'forecast-row-components')]:[]});
 };
 for(const [i,f] of monthly.entries()){
  const meta=labels[i];
  if(previousMonth>meta.month)year++;
  if(year<1000||year>9999||meta.year!==null&&meta.year!==year)reject(p,f.line,'Forecast month is out of the supported chronological period');
  const periodOrdinal=forecastOrdinal(year,meta.month);
  if(periodOrdinal<=statementMonth||periodOrdinal>statementMonth+12)
    reject(p,f.line,'Forecast month is outside the twelve months following the statement close; reconcile the reported period manually');
  if(firstPeriod===null)firstPeriod=periodOrdinal;
  const first=seen.get(periodOrdinal);
  if(first)reject(p,f.line,'Duplicate normalized cash-flow forecast month',{p,l:first});
  if(periodOrdinal-firstPeriod>=12)reject(p,f.line,'Forecast month is outside the supported twelve-month span');
  seen.set(periodOrdinal,f.line);
  previousMonth=meta.month;
  const normalized=String(year)+'-'+String(meta.month+1).padStart(2,'0');
  addRow(f,'cash-flow-forecast:'+normalized);
  f.values.forEach((v,j)=>{if(isKnown(v))cols[j]+=v;});
 }
 addRow(total,'cash-flow-forecast:Total');
 const mismatch=total.values.findIndex((n,i)=>isKnown(n)?n!==cols[i]:cols[i]!==0n);
 if(mismatch!==-1)reject(p,total.line,(isKnown(total.values[mismatch])?'Forecast total does not match displayed monthly amounts for ':'Forecast total is not reported despite nonzero displayed monthly amounts for ')+forecastNames[mismatch].replace('forecast-','').replaceAll('-',' '));
 const numeric=total.values.map((n,i)=>isKnown(n)?i:-1).filter(i=>i>=0);
 if(numeric.length)manifests.get(total.line.row).checks.push(check('cash-flow-forecast:column sums',
  numeric.map(i=>total.values[i]),numeric.map(i=>cols[i]),numeric.map(i=>forecastNames[i]),numeric.map(i=>total.cells[i+1].span),'forecast-column-components'));
 return new Map([[p.page,manifests]]);
}
function mergedCells(left,right){
 const set=new Map((left??[]).map(x=>[x.span.start+':'+x.span.end,x]));
 for(const cell of right??[]){const k=cell.span.start+':'+cell.span.end;if(!set.has(k))set.set(k,cell);}
 return [...set.values()].sort((a,b)=>a.span.start-b.span.start||a.span.end-b.span.end);
}
function completeTypedRow(l,cells){
 if(!cells?.length)return false;
 let cursor=0;
 for(const {span,raw} of cells){
   if(span.start<cursor||span.end<=span.start||span.end>l.text.length||l.text.slice(span.start,span.end)!==raw||/\S/.test(l.text.slice(cursor,span.start)))return false;
   cursor=span.end;
 }
 return !/\S/.test(l.text.slice(cursor));
}

export function fidelityCoverage(ev){
 if(ev.pages.reduce((n,p)=>n+p.lines.length,0)>MAX_ROWS)throw Error('Statement exceeds the 25,000 extracted row source coverage limit. Use a smaller complete statement.');
 const marked=new Map();
 const key=(page,row)=>page+':'+row;
 function mark(page,l,role,category=null,cells=[]){
   const k=key(page,l.row),prior=marked.get(k);
   if(prior&&prior.role!==role)throw Error('Conflicting source row coverage markers.');
   marked.set(k,{...prior,role,category,cells:mergedCells(prior?.cells,cells)});
 }
 function markChecked(page,l,control,cells){const k=key(page,l.row),prior=marked.get(k);if(prior&&prior.role!=='support'&&prior.role!=='continuation')throw Error('Conflicting financial source row.');marked.set(k,{...prior,role:prior?.role??'support',category:prior?.category??null,checks:[...(prior?.checks??[]),control],cells:mergedCells(prior?.cells,cells)});}
 function finish(period,range){
   const issues=[],pages=[],forecasts=verifiedForecast(ev,period);
   let nRows=0,nIssues=0,nUnassigned=0;
   const issue=(x)=>{nIssues++;if(x.row!==null)nUnassigned++;if(issues.length<MAX_ISSUES)issues.push(x);};
   for(const p of ev.pages){
     const t=p.lines.map(l=>l.text), has=x=>t.includes(x), header=t.slice(0,5);
     const kind=p.page===1?'cover':p.page===2?'summary':has('Activity')?'activity':has('Holdings')?'holdings':
       header.includes('Account Summary')?'summary-support':header.includes(endNotes)?'endnotes':
       header.some(x=>x.startsWith('If you have a question about your account or require service,'))?'disclosure':
       has(labeledBlank)?'intentional-blank':'unsupported';
     const rows=[];
     const anchor={summary:'Account Summary','summary-support':'Account Summary',holdings:'Holdings',activity:'Activity',endnotes:endNotes}[kind];
     const anchorAt=anchor?t.indexOf(anchor):t.length;
     const headerAccount=i=>kind!=='unsupported'&&kind!=='disclosure'&&kind!=='intentional-blank'&&
       t[0]==='INVESTMENT REPORT'&&i<=6&&i<anchorAt;
     const declaredAccountHeader=(i)=>kind!=='unsupported'&&i<=6&&i<=anchorAt+1&&isDeclaredAccountHeading(t[i]);
     let priorAct=null,endnotes=false,priorDisclosure=null;
     for(let i=0;i<p.lines.length;i++){
       const l=p.lines[i], text=l.text, marker=marked.get(key(p.page,l.row));
       let role=marker?.role??null,cells=marker?.cells??[],checks=marker?.checks??[];
       let typedError=marker&&['support','activity','core','continuation'].includes(role)&&!completeTypedRow(l,cells);
       if(isDeclaredAccountHeading(text)&&!declaredAccountHeader(i))typedError=true;
       if(typedError)role=null;
       if(role==='activity'){priorAct={i,category:marker.category};}
       if(!role&&!typedError&&(
         PAGE.test(text)||text==='INVESTMENT REPORT'||text===range||approxLayout.test(text)||
         (declaredAccountHeader(i)||headerAccount(i)&&accountHeader.test(text))||
         ['summary','summary-support'].includes(kind)&&contactNotice.test(text)||
         kind==='summary'&&text==='Account Summary'||
         kind==='activity'&&text==='Activity'||kind==='holdings'&&text==='Holdings')){
          role='layout';
          if(PAGE.test(text)){const m=/^(\d+) of (\d+)$/d.exec(text);cells=exactParts(l,m,[['printed-page-index','page','profile-verified'],['printed-page-count','page','profile-verified']],'statement-page-sequence');}
          else if(text===range)cells=[cellSpan(text,0,text.length,'statement-period','date-range','profile-verified','statement-period')];
          else if(declaredAccountHeader(i)||headerAccount(i)&&accountHeader.test(text)&&/\d/.test(text))cells=[cellSpan(text,0,text.length,'account-heading',null,'source-reported','statement-heading')];
       }
       if(!role&&!typedError&&(kind==='cover'||kind==='summary')){
         const adminIdentifier=(i<=6&&/^ID: G(\d{1,12})$/d.exec(text))||(/^A *(\d{6,24})$/d.exec(text)&&i===t.length-1&&/^\(FBS\), Member NYSE, SIPC/.test(t[i-2]??'')&&PAGE.test(t[i-1]??'')?(/^A *(\d{6,24})$/d.exec(text)):null);
         if(kind==='cover'&&adminIdentifier){
           role='layout';const [start,end]=adminIdentifier.indices[1];cells=[cellSpan(text,0,start,'issuer-administration-label',null,'source-reported','document-administration'),cellSpan(text,start,end,'issuer-administration-identifier',null,'source-reported','document-administration')];
         }else if((kind==='cover'&&admin.test(text)&&!/[0-9]/.test(text))||summaryHeaders.test(text)||text==='Account Value:   Income Summary'||text==='**   Excludes unpriced securities.')role='layout';
         else if(summaryProseBound.test(text))role='layout';
         else if(/^\(FBS\), Member NYSE, SIPC \(\d{3}\) \d{3}-\d{4}\. Brokerage accounts carried with National Financial Services LLC \(NFS\), Member NYSE, SIPC\.$/.test(text)&&(cells=disclosure(l,true,'custodian-contact')??[]).length)role='layout';

       }
       if(!role&&!typedError&&kind==='summary-support'){
         if(text==='Account Summary'||text==='Estimated Cash Flow'||forecasts.has(p.page)&&rollingPublication.test(text))role='layout';
         else if(has('Estimated Cash Flow')&&(/^Bond & CD {2,}Bond & CD {2,}Stock {2,}ETP {2,}Mutual Fund {2,}Other {2,}Total Est\.$/.test(text)||
           /^Month {2,}Income {2,}Principal {2,}Income {2,}Income {2,}Income {2,}Income {2,}Cash Flow$/.test(text)))role='layout';
         else if(has('Estimated Cash Flow')){
           if(forecastProse.test(text)&&(cells=disclosure(l,true,'cash-flow-estimate-method')??[]).length)role='layout';
           const f=forecasts.get(p.page)?.get(l.row);
           if(f){role='support';cells=f.cells;checks=f.checks;}
         }
         else if(!has('Estimated Cash Flow')&&/^(?:Effective [A-Za-z]+ \d{4}, First Horizon Bank will be removed from the Bank|Deposit Sweep Program, BDSP, bank list\. You are not required to take|action\. If you would like to opt out of a bank or have questions, please contact|your financial professional\. \d+\.\d+\.\d+)$/.test(text))role='layout';
       }
       if(role==='layout'&&!cells.length){
         let m;
         if(['summary','summary-support'].includes(kind)&&(m=/^(In order to comply with FINRA Rule )(\d{3,5})(, Fidelity is asking clients to review)$/d.exec(text))){
           cells=exactParts(l,m,[['issuer-disclosure-prose',null,'non-account-disclosure'],['regulatory-reference',null,'non-account-disclosure'],['issuer-disclosure-prose',null,'non-account-disclosure']],'trusted-contact-notice');
         }else if(['summary','summary-support'].includes(kind)&&contactNotice.test(text))cells=disclosure(l,true,'trusted-contact-notice')??[];
         else if(kind==='summary-support'&&(m=/^(\(Rolling as of )([A-Za-z]+ \d{1,2}, \d{4})( *\))$/d.exec(text))){
           cells=exactParts(l,m,[['estimate-period-label',null,'source-reported'],['estimate-period','date','profile-verified'],['estimate-period-label',null,'source-reported']],'forecast-publication-date');
         }else if(kind==='summary-support'&&(m=/^(Effective )([A-Za-z]+ \d{4})(, First Horizon Bank will be removed from the Bank)$/d.exec(text))){
           cells=exactParts(l,m,[['issuer-disclosure-prose',null,'non-account-disclosure'],['issuer-effective-date','date','non-account-disclosure'],['issuer-disclosure-prose',null,'non-account-disclosure']],'issuer-bank-notice');
         }else if(kind==='summary-support'&&/^your financial professional\. \d+\.\d+\.\d+$/.test(text))cells=disclosure(l,true,'issuer-bank-notice')??[];
       }
       if(!role&&!typedError&&kind==='holdings'){
         if(holdingsLayout.test(text))role='layout';
         else if(holdingsProse.test(text)&&(cells=disclosure(l,true,'holding-estimate-method')??[]).length)role='layout';
         const note=holdingYieldNote.exec(text);
         if(!role&&note){role='support';cells=[cellSpan(text,0,note.indices[1][0],'yield-note-label',null,'source-reported','holding-yield-disclosure'),...exactParts(l,note,[['yield-basis','days','source-reported-estimate'],['yield-rate','percent','source-reported-estimate']],'holding-yield-disclosure'),cellSpan(text,note.indices[1][1],note.indices[2][0],'yield-note-label',null,'source-reported','holding-yield-disclosure')].sort((a,b)=>a.span.start-b.span.start);}
       }
       if(!role&&!typedError&&kind==='activity'){
         if(text===endNotes){endnotes=true;role='layout';}
         else if(endnotes&&(cells=disclosure(l,proofOfIssuerLine(text,priorDisclosure,'activity'),'activity-disclosures')??[]).length)role='layout';
         else if(columnLabels.test(text)||['Settlement Account','Settlement   Symbol/   Total   Transaction','Date   Security Name   CUSIP   Description   Quantity   Price   Cost Basis   Cost   Amount','+   Prospectus sent under separate cover.','f   FIFO (First-In, First-Out)',
           'Cost basis and gain/loss information is provided as a service to our customers and is based on standards for filing US Federal Tax Returns as determined by Fidelity. This information is not',
           'intended to address tax law or reporting requirements applicable in your country of tax residence.'].includes(text)||text===coreHelp||text==='(Includes dividend reinvestment)'|| /^Cost basis and gain\/loss(?: information)?$/.test(text))role='layout';
         else if(priorAct&&i-priorAct.i<=3){
           const gap=i-priorAct.i,cat=priorAct.category;
           const contiguous=gap===1||priorAct.last===i-1;
           const bind=(f)=>{role='continuation';cells=f;priorAct.last=i;};
           if(contiguous&&['internal_trade','dividend'].includes(cat)&&(
             /^RESERVES(?: \+)?$/.test(text)&&gap===1||
             cat==='internal_trade'&&gap===2&&text==='REDEEMED TO COVER A SETTLED'||
             cat==='internal_trade'&&gap===3&&text==='OBLIGATION @ 1')){
             const scope='activity-continuation:'+p.lines[priorAct.i].row;
             bind(text==='OBLIGATION @ 1'?[cellSpan(text,0,text.length-1,'redemption-caption',null,'source-reported',scope),cellSpan(text,text.length-1,text.length,'reported-unit-price','USD/share','profile-verified',scope)]:
               [cellSpan(text,0,text.length,'instrument-continuation',null,'source-reported',scope)]);
           }else if(cat==='withdrawal'&&contiguous&&gap<=2){
             const scope='withdrawal-counterparty:'+p.lines[priorAct.i].row;
             const bank=maskedBank.exec(text);
             if(bank)bind(exactParts(l,bank,[['destination-bank-name',null,'source-reported'],['masked-destination-account',null,'source-reported']],scope));
             else if(gap===1&&maskedBank.test(t[i+1]??'')){const f=payeeCells(l,scope);if(f)bind(f);}
           }
         }
       }
       if(role==='layout'&&kind==='activity'&&text==='+   Prospectus sent under separate cover.')cells=[cellSpan(text,0,1,'disclosure-footnote-mark',null,'non-account-disclosure','prospectus-disclosure'),cellSpan(text,4,text.length,'prospectus-disclosure-label',null,'non-account-disclosure','prospectus-disclosure')];
       if(!role&&!typedError&&(kind==='endnotes'||kind==='disclosure')){
         if(text===endNotes)role='layout';
         else if((cells=disclosure(l,proofOfIssuerLine(text,priorDisclosure,kind),kind+'-disclosures')??[]).length)role='layout';
       }
       if(!role&&!typedError&&kind==='intentional-blank'&&text===labeledBlank)role='layout';
       if(['endnotes','disclosure'].includes(kind)||endnotes)priorDisclosure=role==='layout'&&cells.some(x=>x.disposition==='non-account-disclosure')?text:null;
       if(!role){
          role='unassigned';
          issue({page:p.page,row:l.row,code:typedError?'UNCONSUMED_FINANCIAL_CELL':kind==='unsupported'?'UNSUPPORTED_SOURCE_PAGE':'UNASSIGNED_SOURCE_ROW',
            detail:typedError?'One or more financial fields do not have a verified role. Inspect the location and reconcile manually before validation.':kind==='unsupported'?'This page is not a supported statement layout. Inspect the location and obtain a complete supported text statement before validating.':'This extracted row is not assigned by the statement profile. Inspect the location and obtain a supported statement or reconcile manually.'});
       }
       rows.push({row:l.row,rowSha256:l.hash,role,...(cells.length&&role!=='unassigned'?{sourceText:text,cells}:{}),...(checks.length&&role!=='unassigned'?{checks}:{})});nRows++;
     }
     if(kind==='unsupported'&&rows.length&&!rows.some(r=>r.role==='unassigned')){rows[0].role='unassigned';issue({page:p.page,row:p.lines[0].row,code:'UNSUPPORTED_SOURCE_PAGE',detail:'This page is not a supported statement layout. Inspect the location and obtain a complete supported text statement before validating.'});}
     if(!rows.length)issue({page:p.page,row:null,code:'UNEXTRACTABLE_PAGE',detail:'No readable text was extracted from this page. Obtain a complete supported text statement.'});
     pages.push({page:p.page,kind,rows});
   }
   return {version:'cg-source-coverage-v2',profile:'fidelity-text-v1',pass:nIssues===0,documentSha256:ev.sourceHash,period,pages,issues,
     counts:{pages:pages.length,rows:nRows,unassigned:nUnassigned,issues:nIssues,issuesTruncated:nIssues-issues.length}};
 }
 return {mark,markChecked,finish};
}
