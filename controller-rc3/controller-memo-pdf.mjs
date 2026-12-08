/** Browser-local PDF output. Only trusted, already selected presentation data
 * belongs here. This module makes no period, evidence, or approval decision.
 */
import {PDFDocument,StandardFonts,rgb} from './vendor/pdf-lib/pdf-lib.esm.min.mjs';
const W=792,H=612,X=39,R=W-X,B=42,AREA=R-X;
const ink=rgb(.075,.153,.203), muted=rgb(.25,.32,.36), teal=rgb(.035,.32,.34),
 white=rgb(1,1,1), grey=rgb(.91,.94,.94), pale=rgb(.965,.975,.975), amber=rgb(.96,.91,.79),
 darkAmber=rgb(.34,.23,.08), border=rgb(.81,.86,.86);
const LIMIT={months:5,issues:6,checks:9,actions:6,outstanding:5};
const APPENDIX_MIN_Y=55;
const DEFAULT_LIMIT='Statement evidence only. No independent general-ledger verification, posting authorization, or Controller approval is implied.';
function text(v){
 if(v==null)return '';
 return String(v).replace(/\u2212/g,'-').replace(/[\u2010-\u2015]/g,'-')
 .replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\u2026/g,'...')
 .replace(/(?:\[U\+0*B7\]|\u00b7|\u2022)/gi,' / ').replace(/\u00d7/g,' x ').replace(/\s+/g,' ').trim().normalize('NFKD')
 .replace(/\p{M}+/gu,'').replace(/[^\x20-\x7e]/gu,c=>'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']');
}
const list=x=>Array.isArray(x)?x:[];
const headerText=v=>text(v)||'Not supplied';
function amount(raw,group=true){
 if(raw==null||raw==='')return null;
 const m=/^([+-]?)(?:\$)?(\d{1,64})(?:\.(\d{1,12}))?$/.exec(text(raw).replace(/,/g,'').replace(/^USD\s+/,''));
 if(!m)return null;
 const whole=group?m[2].replace(/\B(?=(\d{3})+(?!\d))/g,','):m[2];
 const s='$'+whole+(m[3]!==undefined?'.'+m[3]:'.00');
 return m[1]==='-'?'('+s+')':s;
}
const financeText=v=>text(v).replace(/(?:\bUSD\s+([-+]?[0-9][0-9,]*\.\d{2})\b|(?:^|(?<=\s|\())([-+]?[0-9][0-9,]*\.\d{2})\s+USD\b)/g,(_m,a,b)=>amount(a??b)??_m);
const zero=v=>v!=null&&/^[+-]?\$?0+(?:\.0+)?$/.test(text(v));
function rect(page,x,y,w,h,color){page.drawRectangle({x,y,width:w,height:h,color});}
function rule(page,y,color=border){page.drawLine({start:{x:X,y},end:{x:R,y},color,thickness:.75});}
function draw(page,value,x,y,font,size,color=ink){
 const s=text(value); if(s)page.drawText(s,{x,y,size,font,color});return s;
}
function fit(s0,font,size,max){
 const s=text(s0);if(font.widthOfTextAtSize(s,size)<=max)return s;
 let n=s.length;while(n&&font.widthOfTextAtSize(s.slice(0,n).trimEnd()+'...',size)>max)n--;
 return n?s.slice(0,n).trimEnd()+'...':'';
}
function wrapped(s0,font,size,max){
 const input=text(s0), output=[];let acc='';
 for(let word of input.split(' ').filter(Boolean)){
  if(font.widthOfTextAtSize(word,size)>max){
   if(acc){output.push(acc);acc='';}
   while(word&&font.widthOfTextAtSize(word,size)>max){
    let n=word.length;while(n>1&&font.widthOfTextAtSize(word.slice(0,n),size)>max)n--;
    output.push(word.slice(0,n));word=word.slice(n);
   }
  }
  const next=acc?acc+' '+word:word;
  if(acc&&font.widthOfTextAtSize(next,size)>max){output.push(acc);acc=word;}
  else acc=next;
 }
 if(acc)output.push(acc);return output;
}
function para(page,s,x,y,font,size,width,maxLines,leading,color=ink){
 const a=wrapped(s,font,size,width),shown=a.slice(0,maxLines);
 if(a.length>maxLines)shown[shown.length-1]=fit(shown.at(-1)+' ...',font,size,width);
 shown.forEach((l,i)=>draw(page,l,x,y-i*leading,font,size,color));
 return {y:y-shown.length*leading,short:a.length>shown.length};
}
function label(page,s,y,bold){draw(page,s,X,y,bold,11,teal);return y-17;}
function note(page,s,y,regular){return para(page,s,X,y,regular,8.1,AREA,3,11,muted).y;}
function counter(shown,total,noun){return total>shown?String(total-shown)+' additional '+noun+' omitted here; see the detailed workpaper or exception record.':'';}
function frame(page,pg,title,summary,font,bold){
 rect(page,0,H-86,W,86,ink);
 draw(page,'CLOSEGUARD  /  CONTROLLER REVIEW MEMORANDUM',X,585,bold,9,rgb(.64,.86,.85));
 draw(page,fit(title,bold,23,AREA),X,555,bold,23,white);
 draw(page,fit(summary,font,8.9,AREA),X,536,font,8.9,rgb(.82,.90,.90));
 rule(page,B+1);
 draw(page,'SOURCE-LIMITED REVIEW  /  NOT AN AUTHORIZATION TO POST',X,26,bold,7.8,muted);
}
function decimal(raw){
 if(raw==null||raw==='')return null;
 const m=/^([+-]?)(?:\$)?(\d{1,64})(?:\.(\d{1,12}))?$/.exec(text(raw).replace(/,/g,'').replace(/^USD\s+/,''));
 if(!m)return null;
 const value=BigInt(m[2]+(m[3]??'').padEnd(12,'0'));
 return m[1]==='-'?-value:value;
}
function renderExact(value){
 if(value==null)return null;
 const sign=value<0n?'-':'', u=value<0n?-value:value;
 const s=u.toString().padStart(13,'0'), frac=s.slice(-12).replace(/0+$/,'').padEnd(2,'0');
 return sign+s.slice(0,-12)+'.'+frac;
}
function sumExact(rows,key){
 const values=rows.map(row=>decimal(row?.[key]));
 return values.length&&values.every(v=>v!=null)?renderExact(values.reduce((a,b)=>a+b,0n)):null;
}
const monthIndex=period=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period??'')?+period.slice(0,4)*12+ +period.slice(5):null;
function value(page,raw,x,y,cellW,font,color=ink){
 const clipped='See detail';
 let s=amount(raw), size=9;
 if(!s){draw(page,'Not reported',x,y,font,7.1,muted);return false;}
 let w=font.widthOfTextAtSize(s,size);
 if(w>cellW-8){s=amount(raw,false);w=font.widthOfTextAtSize(s,size);}
 if(w>cellW-8){size=Math.max(8.5,size*(cellW-8)/w);w=font.widthOfTextAtSize(s,size);}
 if(w<=cellW-8){draw(page,s,x+cellW-5-w,y,font,size,color);return false;}
 draw(page,clipped,x+cellW-5-font.widthOfTextAtSize(clipped,7.1),y,font,7.1,muted);
 return true;
}
// Narrative text may wrap; supported source fields never decide financial status here.
const materialField=(label,value)=>text(value)?[label,financeText(value)]:null;
function sourceReference(entry){
 if(!entry||typeof entry!=='object')return '';
 const loc=[
   text(entry.period),
   Number.isSafeInteger(entry.page)&&entry.page>0?'p. '+entry.page:null,
   Number.isSafeInteger(entry.row)&&entry.row>0?'row '+entry.row:null
 ].filter(Boolean).join(', ');
 return loc||text(entry.sourceName??entry.source);
}
function compactSourceReferences(evidence){
 const groups=new Map(), unscoped = new Set();
 for(const entry of list(evidence)){
  const period=text(entry?.period),page=entry?.page,row=entry?.row;
  if(!period||!Number.isSafeInteger(page)||page<1){
   const fallback=sourceReference(entry);if(fallback)unscoped.add(fallback);
   continue;
  }
  if(!groups.has(period))groups.set(period,new Map());
  const pages=groups.get(period);
  if(!pages.has(page))pages.set(page,new Set());
  if(Number.isSafeInteger(row)&&row>0)pages.get(page).add(row);
 }
 return [...groups].map(([period,pages])=>period+' '+[...pages].sort(([a],[b])=>a-b).map(([page,rows])=>
  'p. '+page+(rows.size?', '+(rows.size>1?'rows ':'row ')+[...rows].sort((a,b)=>a-b).join(', '):'')).join('; ')).concat([...unscoped]);
}
function issueView(issue,index){
 const refs=[...new Set(list(issue?.evidence).map(sourceReference).filter(Boolean))];
 const condensed=compactSourceReferences(issue?.evidence);
 const source=condensed.join(' / ')||text(issue?.source)||'Exact locator not supplied; inspect source workpaper.';
 const priority=issue?.blocking?'Required hold':
    ({critical:'Critical review',high:'Priority review',watch:'Review note'})[issue?.priority]||text(issue?.priority)||'Controller review';
 const period=text(issue?.period);
 return {presentation:issue?.presentation??{},kind:issue?.kind,
  reportedGain:list(issue?.realizedGain).filter(g=>g?.status==='source-reported'&&g.arithmeticExclusion===true&&amount(g.amount)&&list(g.evidence).some(e=>Number.isSafeInteger(e.page)&&e.page>0)),name:text(issue?.title??issue?.kind)||'Review item '+(index+1),priority,period,
  summary:issue?.kind==='equity-lifecycle'&&issue?.status==='analytical-link'?financeText(issue.summary):'',
  firstSource:refs[0]??'',leadSource:refs.length>2?refs.slice(0,2).join(' / ')+'; '+(refs.length-2)+' more in index':'',
  fields:[
   materialField('Observed',issue?.fact??issue?.sourceFact),
   materialField('Interpretation',issue?.inference),
   materialField('Treatment',issue?.proposedTreatment??issue?.treatment),
   materialField('Request',issue?.question??issue?.evidenceNeeded),
   materialField('Next',issue?.nextStep??issue?.nextAction),
   materialField('Suggested owner',issue?.owner),
   materialField('Source',source)
  ].filter(Boolean),
  sourceDetails:list(issue?.evidence).filter(e=>text(e?.text)).map(e=>['Source wording',sourceReference(e)+': '+text(e.text)])
 };
}
function exactLine(page,value,x,y,font,size,width,color=ink){
 const v=text(value);
 if(!v||font.widthOfTextAtSize(v,size)>width)return false;
 draw(page,v,x,y,font,size,color);return true;
}
function decisionCard(entry,ordinal,regular,bold,width,maxHeight){
 const fields=new Map(entry.fields), custom=entry.presentation;
 const scope=[String(ordinal).padStart(2,'0'),entry.priority,entry.period].filter(Boolean).join('  /  ');
 const loc=(entry.reportedGain.length&&entry.firstSource?entry.firstSource+'; full sequence in index':entry.leadSource)||fields.get('Source');
 const event=financeText(custom.event??(entry.summary||fields.get('Observed')));
 const gain=entry.reportedGain.length?entry.reportedGain.map(g=>{
  const evidence=g.evidence.find(e=>e.source==='Sale continuation: broker-reported realized tax gain/loss');
  const at=evidence?.page?' (p. '+evidence.page+(evidence?.row?', row '+evidence.row:'')+')':'';
  return amount(g.amount)+(g.term==='long'?' long-term':g.term==='short'?' short-term':'')+at;
 }).join('; ')+'; excluded from bridge.':'';
 const guidance={
  'signed-cash-adjustments':['Opposite signs and equal amounts do not establish a reversal, return or replacement.','Obtain original and offsetting payment IDs, signed confirmations and authorization.'],
  'account-boundary-exchanges':['Statement-to-statement transfers do not establish legal ownership or entity funding.','Match counterpart statements; verify legal ownership, purpose and approval.'],
  'internal-sweeps':['Cash-to-fund movements change holdings composition, not external funding.','Tie core and fund holdings; obtain the approved cash-equivalent and GL mapping policy.'],
  'fees-and-cutoff':['Keep fees in scope and inferred dates separate from observed trade or settlement dates.','Obtain original wire support, the actual source date and approved cutoff policy.'],
  'opening-and-ownership':['A reported opening is not an independently verified prior close.','Obtain the prior statement, approved closing workpaper, independent GL and ownership evidence.']
 }[entry.kind];
 const meaning=financeText((gain?'Historical sale basis is separate from statement valuation; GL treatment is not approved.':custom.meaning)??guidance?.[0]??(fields.get('Interpretation')??fields.get('Treatment')));
 const action=financeText((gain?'Obtain custody and trade confirmations and approved entity basis.':custom.action)??guidance?.[1]??(fields.get('Next')??fields.get('Request')));
 const body=[['Event',event],['Custodian gain/(loss)',gain],['Meaning',meaning],['Action',action],['Evidence',loc]].filter(([,v])=>v);
 const title=wrapped(entry.name,bold,10.9,width);
 const sections=body.map(([k,v])=>[k,v,wrapped(k+': '+v,regular,9.05,width)]);
 const height=29+title.length*12+sections.reduce((n,[,,l])=>n+l.length*10.35+1,0);
 if(height<=maxHeight)return {scope,title,sections,body,continuation:false};
 // Never clip prose or pretend partial sentences are a complete observation.
 const deferred='Complete event, meaning, evidence and action: see the decision appendix.';
 return {scope,title:wrapped(entry.kind?entry.kind.replaceAll('-',' '):'Review item '+ordinal,bold,10.9,width),
  sections:[['','',wrapped(deferred,regular,9.05,width)]],body,continuation:true};
}
function renderAppendix(pdf,items,regular,bold){
 let page,y;
 const fresh=()=>{page=pdf.addPage([W,H]);frame(page,pdf.getPageCount(),'Decision support appendix','Expanded issue fields and locators. See workbook Activity and the separate memo evidence index for source wording.',regular,bold);y=508};
 for(const [title,raw] of items){
  const paragraphs=raw.map(v=>wrapped(v,regular,9.1,AREA-12)).filter(x=>x.length);
  if(!paragraphs.length)continue;
  if(!page||y<APPENDIX_MIN_Y+24)fresh();
  const titleLines=wrapped(title,bold,10.5,AREA);let continuation=false;
  const head=()=>{
    const lines=continuation?['Continued / '+fit(title,bold,10.5,AREA-65)]:titleLines;
    for(const line of lines){if(y<APPENDIX_MIN_Y)fresh();draw(page,line,X,y,bold,10.5,teal);y-=12}
    y-=2;
  };
  head();
  for(const lines of paragraphs){
   for(const line of lines){
    if(y<APPENDIX_MIN_Y){fresh();continuation=true;head();}
    draw(page,line,X+7,y,regular,9.1);y-=10.5;
   }
   y-=1;
  }
  y-=5;
 }
}

/**
 * @param {object} model Exact report presentation data; numeric inputs must be
 * decimal text in the supplied currency scope. Input is never silently sealed
 * as qualified; draft is the default unless a caller explicitly supplies false.
 * @returns {Promise<Uint8Array>} landscape US Letter; three decision pages and continuation pages when needed.
 */
export async function controllerMemoPdf(model){
 if(!model||typeof model!=='object')throw new TypeError('A Controller memo model is required.');
 const pdf=await PDFDocument.create({updateMetadata:false});
 const regular=await pdf.embedFont(StandardFonts.Helvetica);
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 pdf.setTitle(text(model.title)||'Brokerage close review memo');
 pdf.setAuthor('CloseGuard');pdf.setCreator('CloseGuard Controller');pdf.setProducer('CloseGuard Controller Intelligence 1.0.0-rc3');
 const periods=list(model.periods), shown=periods.slice(-LIMIT.months), intelligence=model.intelligence;
 const allIssues=list(intelligence?.issues).length?list(intelligence.issues):list(model.issues);
 const featured=list(intelligence?.featuredIssues);
 const issues=(featured.length?featured.map(x=>typeof x==='string'?allIssues.find(i=>i.id===x):x).filter(Boolean):allIssues);
 const pending=[];
 const endpoint=shown.map(x=>x?.period).filter(x=>monthIndex(x)!=null);
 pdf.setSubject('Statement evidence; no posting or approval'+(endpoint.length?' | '+endpoint[0]+(endpoint.length>1?' to '+endpoint.at(-1):''):''));
 // Do not derive a made-up metadata creation date from a statement. Omitting
 // Created/Modified metadata deliberately makes equivalent editions reproducible.

 const scope=text(model.scope??model.subtitle)||'Supported statement data supplied for this review.';
 const draft=model.draft!==false, decision=text(model.decision)||'No complete close decision was supplied. Controller review remains required.';
 const preparer=text(model.preparedBy??model.preparer)||'Not provided';
 const identifiers=[
  text(model.workpaperId)?'Workpaper ID: '+text(model.workpaperId):'',
  model.revision!=null?'Financial model: '+text(model.revision)+' / Reporting: 1.0.0-rc3':'',
  'Prepared by: '+preparer
 ].filter(Boolean).join('  |  ');
 const originalExecutive=list(model.executiveNarrative);
 const qualifiedExecutive=intelligence?.controls?.statementStatus==='statement-tied';
 // The already-qualified statement narrative explains the funding/investment
 // bridge; preserve it rather than replacing it with gross flow rankings.
 const executive=(qualifiedExecutive&&originalExecutive.length>=2
   ? originalExecutive
   : list(intelligence?.executiveNarrative).length?list(intelligence.executiveNarrative):originalExecutive
 ).map(financeText);
 const has=key=>shown.some(p=>p?.[key]!=null);
 const complete=shown.length>0&&shown.every((p,i)=>monthIndex(p.period)!=null&&(i===0||monthIndex(p.period)-monthIndex(shown[i-1].period)===1));
 const anySeparateFunding=['exchanges','securitiesIn','securitiesOut'].some(has);
 const anySeparateIncome=['dividends','interest'].some(has);
 const currencyKeys=[
  ['Opening value','opening'],['Bank deposits, net','deposits'],
  ...(has('exchanges')?[['Other-account exchanges','exchanges']]:[]),
  ...(has('securitiesIn')?[['Securities received','securitiesIn']]:[]),
  ['Bank withdrawals, net','withdrawals'],
  ...(has('securitiesOut')?[['Securities transferred out','securitiesOut']]:[]),
  ...(!anySeparateFunding||has('transfers')&&!(has('securitiesIn')&&has('securitiesOut'))?[['Reported securities transfers / net','transfers']]:[]),
  ...(anySeparateIncome?[
   ...(has('dividends')?[['Dividends','dividends']]:[]),
   ...(has('interest')?[['Interest','interest']]:[]),
   ...(!(has('dividends')&&has('interest'))&&has('income')?[['Total reported income','income']]:[])
  ]:[['Reported income','income']]),
  ['Reported fees','fees'],['Position-value movement','market'],
  ['Calculated closing','calculated'],['Reported closing','closing'],['Statement variance','variance']
 ];
 {
  const page=pdf.addPage([W,H]);frame(page,1,'Brokerage statement review',
   endpoint.length?'Reporting periods: '+endpoint[0]+(endpoint.length>1?' to '+endpoint.at(-1):''):'Reporting period not established',regular,bold);
  const badge=draft?'DRAFT  /  REVIEW REQUIRED':'STATEMENT WORKPAPER  /  REVIEW ONLY';
  rect(page,X,498,bold.widthOfTextAtSize(badge,8.8)+18,18,draft?amber:pale);
  draw(page,badge,X+9,504,bold,8.8,draft?darkAmber:teal);
  let y=484;
  const openHolds=intelligence?.controls?.holdCount;
  const shortDecision=qualifiedExecutive&&draft&&Number.isSafeInteger(openHolds)&&openHolds>0?
    'Statement balances tie. '+openHolds+' required evidence '+(openHolds===1?'item remains':'items remain')+' open. Final Excel and CSV are blocked.':decision;
  const disposition=para(page,shortDecision,X,y,bold,10.8,AREA,2,12.5);y=disposition.y-2;
  const basis=para(page,scope,X,y,regular,9,AREA,2,10.5,muted);y=basis.y-5;
  if(disposition.short||basis.short)pending.push(['Complete scope and disposition',[decision,scope]]);
  const bridge={
   opening:shown[0]?.opening,closing:shown.at(-1)?.closing,variance:sumExact(shown,'variance'),
   netBoundaryFunding:intelligence?.controls?.netBoundaryFunding,investmentContribution:intelligence?.controls?.investmentContribution
  };
  const exactBridge=qualifiedExecutive&&complete&&shown.length===periods.length&&
     ['opening','netBoundaryFunding','investmentContribution','closing','variance'].every(k=>decimal(bridge[k])!==null);
  if(exactBridge){
   const metrics=[['Reported opening',bridge.opening],['Net boundary funding',bridge.netBoundaryFunding],
    ['Investment contribution',bridge.investmentContribution],['Reported ending',bridge.closing],['Statement variance',bridge.variance]];
   const c=AREA/metrics.length;
   if(metrics.every(([,v])=>bold.widthOfTextAtSize(amount(v),13)<=c-17)){
    y-=2;rect(page,X,y-43,AREA,47,grey);
    metrics.forEach(([k,v],n)=>{
     const x=X+n*c+8;if(n)page.drawLine({start:{x:x-8,y:y-38},end:{x:x-8,y:y},color:border,thickness:.7});
     draw(page,k,x,y-10,bold,8.4,muted);draw(page,amount(v),x,y-29,bold,13,n===3?teal:ink);
    });
    y-=57;
    y=para(page,'Investment contribution combines income, fees and changes in position value; it is not a return measure. Internal cash and fund sweeps are excluded from funding.',X,y,regular,9.1,AREA,2,10.6,muted).y-3;
   }else{
    pending.push(['Exact opening-to-closing bridge',metrics.map(([k,v])=>k+': '+amount(v))]);
    y=para(page,'Exact figures exceed the summary width. See the complete opening-to-closing bridge in the appendix.',X,y,regular,9.2,AREA,2,11,muted).y-3;
   }
  }else if(executive.length){
   for(const line of executive.slice(0,2)){
    const ls=wrapped(line,regular,9.2,AREA);
    if(ls.length<=2)y=para(page,line,X,y,regular,9.2,AREA,2,11.2).y-2;
    else pending.push(['Executive narrative detail',[line]]);
   }
   if(executive.length>2)pending.push(['Further executive observations',executive.slice(2)]);
  }else if(shown.length){
   const line=shown.filter(p=>zero(p?.variance)).length+' of '+shown.length+' displayed variances are zero. Source and accounting verification remain separate.';
   y=para(page,line,X,y,regular,9.2,AREA,2,11.2,ink).y-2;
  }
  y-=8;
  if(shown.length){
   const useTotal=shown.length>1, colCount=shown.length+(useTotal?1:0), labelW=155, cellW=(AREA-labelW)/colCount;
   const headH=17,rowH=14.3;
   rect(page,X,y-headH+3,AREA,headH,teal);
   draw(page,'STATEMENT CONTROLS  /  USD',X+7,y-9,bold,8.8,white);
   [...shown.map(p=>headerText(p?.period)),...(useTotal?['Period total']:[])].forEach((name,i)=>{
    const a=fit(name,bold,8.1,cellW-9),w=bold.widthOfTextAtSize(a,8.1);
    draw(page,a,X+labelW+(i+1)*cellW-5-w,y-9,bold,8.1,white);
   });
   y-=headH+1;let tooWide=false;
   for(const [index,[name,key]] of currencyKeys.entries()){
     const isClose=key==='closing'||key==='variance', f=isClose?bold:regular;
     if(isClose||index%2===0)rect(page,X,y-rowH+4,AREA,rowH,isClose?grey:pale);
     draw(page,name,X+7,y-7,f,9,isClose?teal:ink);
     shown.forEach((p,i)=>{tooWide=value(page,p?.[key],X+labelW+i*cellW,y-7,cellW,f,key==='variance'&&!zero(p?.[key])?darkAmber:ink)||tooWide;});
     if(useTotal){
       const isBoundary=['opening','closing','calculated'].includes(key);
       const boundary=key==='opening'?shown[0]?.[key]:shown.at(-1)?.[key];
       const total=complete?(isBoundary?boundary:sumExact(shown,key)):null;
       tooWide=value(page,total,R-cellW,y-7,cellW,bold,teal)||tooWide;
     }
     y-=rowH;
   }
   y-=7;
   if(tooWide)y=note(page,'See detail means the exact value does not fit. Consult the original workpaper.',y,regular)-1;
   if(!complete&&useTotal)y=note(page,'Nonconsecutive or unidentified periods: a period total is not shown.',y,regular)-1;
   const more=counter(shown.length,periods.length,'period(s)');if(more)y=note(page,more,y,regular)-1;
  }else{
   y=para(page,'No periods supplied. Do not rely on this memo for any statement balance.',X,y,regular,9,AREA,2,12,muted).y-10;
  }
  const lead=issues.find(e=>e?.kind==='equity-lifecycle'&&e?.status==='analytical-link'&&text(e.summary))??issues[0];
  if(lead&&y>=93){
   const headline='Priority review (page 2): '+financeText(lead.title??lead.summary??lead.fact??lead.sourceFact);
   const ls=wrapped(headline,bold,9,AREA);
   if(ls.length<=2&&y-ls.length*11>=73)y=para(page,headline,X,y,bold,9,AREA,2,11,teal).y-4;
   else pending.push(['Priority for review',[headline]]);
  }
  const drivers=list(model.drivers).filter(x=>text(x));
  if(drivers.length){
   let rendered=0;
   for(const driver of drivers.slice(-2)){
    const v=financeText(driver), lines=wrapped(v,regular,8.8,AREA);
    if(y-lines.length*10.3<82)break;
    y=para(page,v,X,y,regular,8.8,AREA,lines.length,10.3,ink).y-1;rendered++;
   }
   if(rendered<drivers.length){
    if(y>=82)draw(page,'See the appendix for other periods and the workpaper for source detail.',X,y,regular,8.8,teal);
    pending.push(['Other period funding and investment drivers',drivers.slice(0,drivers.length-rendered).map(financeText)]);
   }
  }
  rule(page,70);
  draw(page,fit(identifiers,bold,8.1,AREA),X,55,bold,8.1,muted);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,2,'Material movements and exceptions','Separate observed activity, unresolved interpretation and the requested decision evidence.',regular,bold);
  const material=issues.slice(0,LIMIT.issues).map(issueView);
  const issueCount=Number.isSafeInteger(model.issueCount)&&model.issueCount>=allIssues.length?model.issueCount:allIssues.length;
  const xValues=[X,X+(AREA+15)/2], w=(AREA-15)/2, rowH=147, first=507;
  if(!material.length)para(page,'No priority items were supplied for this memo. Omission does not clear controls; inspect the workpaper.',X,474,regular,9.3,AREA,2,12,muted);
  material.forEach((entry,index)=>{
   const y=first-Math.floor(index/2)*rowH,x=xValues[index%2],left=x+10;
   const cardH=rowH-8, contentW=w-20, card=decisionCard(entry,index+1,regular,bold,contentW,cardH);
   rect(page,x,y-cardH,w,cardH,index%2===0?pale:grey);
   rect(page,x,y-cardH,3,cardH,/hold|critical/i.test(entry.priority)?darkAmber:teal);
   if(!exactLine(page,card.scope,left,y-14,bold,8.4,contentW,teal))draw(page,String(index+1).padStart(2,'0')+' / Review',left,y-14,bold,8.4,teal);
   let yy=y-29;
   for(const line of card.title){draw(page,line,left,yy,bold,10.9);yy-=12}
   yy-=2;
   for(const [,,lines] of card.sections){
    for(const line of lines){draw(page,line,left,yy,regular,9.05);yy-=10.35;}
    yy-=1;
   }
   const presented=card.continuation?new Set():new Set(card.body.map(([,v])=>v));
   const supplied=new Set(card.body.map(([k])=>k));
   const redundant=({Interpretation:'Meaning',Next:'Action'}) ;
   const detail=entry.fields.filter(([k,v])=>!presented.has(v)&&
    (card.continuation||!model.workpaperId||!redundant[k]||!supplied.has(redundant[k])));
   if(entry.reportedGain.length)detail.push(['Custodian-reported realized gain/(loss) only',
     entry.reportedGain.map(g=>amount(g.amount)+' / '+compactSourceReferences(g.evidence).join('; ')).join(' / ')+' / Excluded from the balance bridge; no independent P&L verification.']);
   const stated=card.continuation?card.body:[];
   // Exact source wording lives in the linked evidence index, not a second transcript in the memo.
   if(detail.length||stated.length&&card.continuation||!model.workpaperId&&entry.sourceDetails.length){
    const compact=[...stated,...detail].map(([k,v])=>k+': '+v).join('  /  ');
    pending.push([String(index+1).padStart(2,'0')+' / '+entry.name,
     [compact,...(!model.workpaperId?entry.sourceDetails.map(([label,v])=>label+': '+v):[])]]);
   }
  });
  const hiddenIssueCount=Math.max(0,issueCount-material.length);
  const remainder=allIssues.filter(x=>!issues.slice(0,LIMIT.issues).includes(x)).map(issueView);
  if(hiddenIssueCount)draw(page,hiddenIssueCount+' additional reporting entries (not hold count) / see workbook and memo evidence index.',X,66,regular,8.8,muted);
  // The primary memo is not a bulk review-log export. Non-featured supplied items
  // are available in the appendix when there is no external workbook destination.
  if(remainder.length&&!model.workpaperId)
   for(const e of remainder)pending.push([e.name,e.fields.map(([label,v])=>label+': '+v)]);
  draw(page,pending.length?'Detailed decisions and complete source locations: see the decision appendix.':'No journal entry, evidence waiver or posting is authorized.',X,53,bold,8.6,teal);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,3,'Controls, evidence and next steps','Statement preparation  /  external substantiation and Controller approval remain separate',regular,bold);
  let y=505;
  y=label(page,'Validation recorded in the accompanying workpaper',y,bold);
  const checks=list(model.validation);
  if(!checks.length)y=note(page,'No validation checks were supplied to this summary. Inspect the detailed workpaper before relying on reported balances.',y,regular);
  let validationShort=false;
  for(const [i,c] of checks.slice(0,LIMIT.checks).entries()){
   const title=headerText(c?.label??c?.title),status=headerText(c?.status);
   const body=status+(text(c?.detail)?'  /  '+text(c.detail):'');
   const textW=AREA-229, bodyLines=wrapped(body,regular,9,textW);
   const rowH=Math.min(2,Math.max(1,bodyLines.length))*10+6;
   if(i%2===0)rect(page,X,y-rowH+5,AREA,rowH,pale);
   draw(page,fit(title,bold,9.1,208),X+6,y-2,bold,9.1);
   const val=para(page,body,X+221,y-2,regular,9,textW,2,10,/hold|not |open|pending|missing|unverified/i.test(status)?darkAmber:teal);
   validationShort ||=val.short;
   if(val.short||fit(title,bold,9.1,208)!==title)pending.push(['Validation / '+title,[body]]);
   y-=rowH;
  }
  y-=9;
  if(checks.length>LIMIT.checks){
   y=note(page,'Additional validation details: decision support appendix.',y,regular);
   for(const c of checks.slice(LIMIT.checks))pending.push(['Validation / '+headerText(c?.label??c?.title),[headerText(c?.status)+' / '+text(c?.detail)]]);
  }
  if(validationShort)y=note(page,'Some validation details are abbreviated; consult the detailed workpaper.',y,regular);
  const reviewRows=issues.slice(0,LIMIT.issues).map((issue,i)=>({
   id:String(i+1).padStart(2,'0'),
   role:text(issue?.owner)||'Owner not assigned',
   request:financeText(issue?.presentation?.action??issue.nextStep??issue.nextAction??issue.question??issue.evidenceNeeded)
  })).filter(r=>r.request);
  const outstanding=list(model.outstanding).filter(x=>text(x));

  if(y>160){
   y-=5;draw(page,'Evidence requests before approval',X,y,bold,11,teal);y-=17;
   if(!reviewRows.length){
    draw(page,'No prioritized request supplied. Review the workpaper and identify an accountable reviewer.',X,y,regular,9,muted);
   }
   let shown=0;
   for(const r of reviewRows){
    const roles=wrapped(r.role,bold,8.8,144),req=wrapped(r.request,regular,9,AREA-199);
    const h=Math.max(roles.length,req.length)*10.7+5;
    if(y-h<138)break;
    draw(page,r.id,X,y,bold,8.5,teal);
    roles.forEach((v,i)=>draw(page,v,X+29,y-i*10.7,bold,8.8,ink));
    req.forEach((v,i)=>draw(page,v,X+190,y-i*10.7,regular,9,ink));
    y-=h;shown++;
   }
   if(shown<reviewRows.length){
    if(y>=135)draw(page,'Remaining complete requests: see the decision appendix.',X,y,regular,8.8,teal);
    pending.push(['Remaining evidence requests',reviewRows.slice(shown).map(x=>x.id+' / '+x.role+': '+x.request)]);
   }
  }else if(reviewRows.length)pending.push(['Prioritized evidence requests',reviewRows.map(x=>x.id+' / '+x.role+': '+x.request)]);
  for(const v of outstanding){
   const lines=wrapped(v,regular,8.8,AREA);
   if(y-lines.length*11>=130)y=para(page,v,X,y,regular,8.8,AREA,lines.length,11,muted).y-3;
   else pending.push(['Outstanding verification requirement',[v]]);
  }
  rule(page,123);
  para(page,text(model.limitation)||DEFAULT_LIMIT,X,112,bold,8.5,AREA,2,10,muted);
  draw(page,'REVIEW CONTROL  /  APPROVAL OUTSTANDING',X,85,bold,8.5,teal);
  draw(page,'Reviewer: __________________________   Date: ____________',X,67,regular,8.1,ink);
  draw(page,'Disposition: _____________________________________',X+359,67,regular,8.1,ink);
  draw(page,'Controller approval: __________________   Date: ____________',X,53,regular,8.1,ink);
 }
 if(pending.length)renderAppendix(pdf,pending,regular,bold);
 const total=pdf.getPageCount();
 pdf.getPages().forEach((page,i)=>draw(page,String(i+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),R-37,26,bold,8.8,teal));
 return pdf.save({useObjectStreams:false});
}
