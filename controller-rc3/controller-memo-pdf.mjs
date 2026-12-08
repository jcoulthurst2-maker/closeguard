/** Browser-local PDF output. Only trusted, already selected presentation data
 * belongs here. This module makes no period, evidence, or approval decision.
 */
import {PDFDocument,StandardFonts,rgb} from './vendor/pdf-lib/pdf-lib.esm.min.mjs';
const W=792,H=612,X=39,R=W-X,B=42,AREA=R-X;
const ink=rgb(.094,.118,.184), muted=rgb(.29,.31,.38), accent=rgb(.32,.21,.48),
 white=rgb(1,1,1), grey=rgb(.925,.91,.954), pale=rgb(.972,.968,.982), amber=rgb(.97,.92,.82),
 darkAmber=rgb(.34,.23,.08), border=rgb(.836,.823,.875), lavender=rgb(.82,.77,.92);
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
function label(page,s,y,bold){draw(page,s,X,y,bold,11,accent);return y-17;}
function note(page,s,y,regular){return para(page,s,X,y,regular,8.1,AREA,3,11,muted).y;}
function counter(shown,total,noun){return total>shown?String(total-shown)+' additional '+noun+' omitted here; see the detailed workpaper or exception record.':'';}
function frame(page,pg,title,summary,font,bold){
 rect(page,0,H-86,W,86,ink);
 rect(page,X,576,18,1.5,lavender);
 draw(page,'CLOSEGUARD  /  CONTROLLER REVIEW MEMORANDUM',X+26,573,bold,8.3,lavender);
 draw(page,fit(title,bold,25,AREA),X,548,bold,25,white);
 draw(page,fit(summary,font,8.9,AREA),X,533,font,8.9,rgb(.88,.86,.93));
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
    for(const line of lines){if(y<APPENDIX_MIN_Y)fresh();draw(page,line,X,y,bold,10.5,accent);y-=12}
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

async function editorialMemo(model){
 const doc=model.editorial;
 if(doc.schema!=='cg-controller-editorial-v1'||doc.revision!==model.workPlan?.revision)throw Error('The report and source revision must agree.');
 const pdf=await PDFDocument.create({updateMetadata:false});
 const normal=await pdf.embedFont(StandardFonts.Helvetica), strong=await pdf.embedFont(StandardFonts.HelveticaBold);
 const ex=doc.executive, approval=doc.approval, topics=doc.topics;
 pdf.setTitle('Brokerage close | Controller review memorandum');
 pdf.setAuthor('CloseGuard');pdf.setCreator('CloseGuard Controller');pdf.setProducer(doc.schema);
 pdf.setSubject('Statement evidence; no posting or approval | Work plan '+doc.revision);
 let pg,y,tag,sub;
 const start=(name,caption)=>{
   tag=name;sub=caption;
   pg=pdf.addPage([W,H]);
   frame(pg,pdf.getPageCount(),name,caption,normal,strong);
   y=501;
 };
 const split=(s,font=normal,size=9.6,width=AREA)=>wrapped(financeText(s),font,size,width);
 const lines=(a,{x=X,font=normal,size=9.6,leading=12,color=ink}={})=>{
   for(const l of a){draw(pg,l,x,y,font,size,color);y-=leading}
 };
 const section=(title,body='',opt={})=>{
   const size=opt.size??9.6, lead=opt.leading??11.8, x=opt.x??X, width=opt.width??AREA;
   const head=split(title,strong,11.4,width);
   const copy=split(body,normal,size,width);
   const need=head.length*14+Math.min(copy.length,2)*lead+12;
   if(y-need<59)start(tag,sub+' | Continued');
   if(opt.rule)rule(pg,y+7);
   lines(head,{x,font:strong,size:11.4,leading:14,color:accent});
   let n=0;
   while(n<copy.length){
    const remaining=Math.floor((y-57)/lead);
    if(remaining<Math.min(2,copy.length-n)){
      start(tag,sub);
      lines(split(title+' / Continued',strong,11.4,width),{x,font:strong,size:11.4,leading:14,color:accent});
      continue;
    }
    let chunk=Math.min(remaining,copy.length-n);
    if(copy.length-n-chunk===1&&chunk>2)chunk--;
    lines(copy.slice(n,n+chunk),{x,size,leading:lead,color:opt.color??ink});
    n+=chunk;
   }
   y-=opt.after??8;
 };
 const run=(s,opt={})=>{
   const a=split(s,opt.font??normal,opt.size??9.6,opt.width??AREA);
   const leading=opt.leading??12;
   while(a.length){
    const available=Math.floor((y-57)/leading)+1;
    if(available<Math.min(2,a.length)){start(tag,sub);continue;}
    const count=Math.min(available,a.length);
    const take=count>2&&a.length-count===1?count-1:count;
    lines(a.splice(0,take),opt);
   }
   y-=opt.after??6;
 };
 const periodList=ex.periodText||'Reporting period not established';
 const sourceCount=ex.sourceSet.reduce((n,p)=>n+p.pages,0);
 const range=ex.sourceSet.length>1?ex.sourceSet[0].period+' to '+ex.sourceSet.at(-1).period:ex.sourceSet[0]?.period??periodList;
 start('Brokerage statement review',range+'   /   USD   /   '+(model.draft!==false?'Controller draft':'Statement review'));
 rect(pg,X,y-14,model.draft!==false?127:144,19,model.draft!==false?amber:pale);
 draw(pg,model.draft!==false?'DRAFT / EVIDENCE OPEN':'STATEMENT REVIEW COPY',X+8,y-8,strong,8.3,model.draft!==false?darkAmber:accent);
 y-=29;
 run(ex.status,{font:strong,size:11.5,leading:14,after:4});
 run(ex.boundary,{size:9.1,leading:11,after:8,color:muted});
 if(ex.scopeNotice)run(ex.scopeNotice,{size:9,leading:11,color:darkAmber});
 if(ex.bridge){
   const d=ex.bridge, values=[['Opening value',d.opening],['Net account funding',d.funding],['Investment movement',d.investment],['Ending value',d.closing],
     ['Statement variance',sumExact(ex.periods,'variance')]];
   const cw=AREA/values.length;
   const sizes=values.map(([,v],n)=>Math.min(n===3?16:14,(cw-16)*10/strong.widthOfTextAtSize(amount(v)??'Not established',10)));
   if(sizes.every(size=>size>=9.2)){
    rect(pg,X,y-45,AREA,49,pale);rect(pg,X+cw*3,y-45,cw,49,grey);
    values.forEach(([key,v],n)=>{
      if(n)pg.drawLine({start:{x:X+cw*n,y:y-39},end:{x:X+cw*n,y:y-1},color:border,thickness:.7});
      draw(pg,key,X+cw*n+8,y-11,strong,8.6,muted);draw(pg,amount(v),X+cw*n+8,y-32,strong,sizes[n],n===3?accent:ink);
    });
    y-=57;
   }else {
     run(values.map(([k,v])=>k+' '+(amount(v)??'not established')).join('; ')+'.',{font:strong});
   }
 }
 if(ex.summary)run(ex.summary+' Investment movement is not a rate of return.',{size:9.8,leading:12.5,after:13});
 const headers=['Reporting period','Opening','Net funding','Investment','Calculated close','Reported close','Variance'];
 const weights=[.15,.14,.14,.13,.15,.15,.14], widths=weights.map(v=>v*AREA);
 const offsets=widths.map((_,n)=>widths.slice(0,n).reduce((a,b)=>a+b,0));
 function tableHeading(){
  rect(pg,X,y-12,AREA,18,accent);
  headers.forEach((k,n)=>draw(pg,k,X+offsets[n]+7,y-6,strong,8.6,white));
  y-=19;
 }
 tableHeading();
 for(const [n,r] of ex.periods.entries()){
   const keys=['opening','funding','investment','calculated','closing','variance'];
   const cells=[r.period,...keys.map(k=>amount(r[k])??'Not reported')];
   const ws=cells.map((v,k)=>split(v,k===5?strong:normal,9.4,widths[k]-14));
   const h=Math.max(...ws.map(a=>a.length))*12+6;
   if(y-h<70){start('Brokerage statement review',range+' / Statement schedule continued');tableHeading();}
   if(n%2===0)rect(pg,X,y-h+4,AREA,h,pale);
   ws.forEach((a,k)=>a.forEach((v,index)=>{
     const font=k===5?strong:normal;
     const anchor=k?offsets[k]+widths[k]-8-font.widthOfTextAtSize(v,9.4):7;
     draw(pg,v,X+anchor,y-index*12-5,font,9.4,k===5?accent:ink);
   }));
   y-=h;
 }
 y-=10;
 run(ex.sourceSet.length+' statements / '+sourceCount+' source pages. Opening values come from the supplied statements. See Rollforward for signed component detail and Control comparison for source-to-calculation tests.',{size:9,leading:11.3,after:8,color:muted});
 if(topics.length){
  const lead=topics[0];
  const roles=[...new Set(approval.requests.filter(r=>r.topicIds.includes(lead.id)).map(r=>r.role).filter(Boolean))];
  run('First decision: '+lead.title+'.'+(roles.length?' Proposed lead: '+roles.join(' / ')+'.':''),{font:strong,size:9.4,leading:12,after:6,color:accent});
 }
 if(model.preparedBy)run('Prepared by '+model.preparedBy+'.',{size:8.9,color:muted});
 start('Material movements and exceptions','Observed activity, accounting implications and the evidence needed next');
 if(!topics.length)run('No material activity requiring a separate narrative was identified in the admitted source. See the approval roadmap for review boundaries.');
 for(const t of topics){
   const focused=t.id==='fees-cutoff'&&t.facts.some(f=>!f.observedDate&&f.workingDate)?
     t.sourceRefs.filter(r=>t.facts.some(f=>!f.observedDate&&f.workingDate&&f.period===r.period)):t.sourceRefs;
   const locs=compactSourceReferences(focused);
   const signSpecific=t.id.startsWith('cash-')||t.id.startsWith('equity-');
   const nLoc=signSpecific?Math.min(3,locs.length):Math.min(2,locs.length);
   const focus=t.id==='fees-cutoff'&&t.primarySourceRef&&focused!==t.sourceRefs?
     compactSourceReferences([t.primarySourceRef])[0]:null;
   const source=focus?'Cutoff: '+focus+'; see Activity for related rows.':locs.length?'Source: '+locs.slice(0,nLoc).map(v=>{
     const rs=t.sourceRefs.filter(r=>v.startsWith(r.period+' '));
     if(signSpecific||rs.length<4)return v;
     return sqPages(rs);
   }).join(' / ')+(nLoc<locs.length?' / additional rows in Activity.':'.'):null;
   const req=approval.requests.filter(r=>r.topicIds.includes(t.id)).map(r=>r.id);
   const title=t.ordinal+'  '+t.title;
   const body=[t.paragraph,t.uncertainty].filter(Boolean).join(' ');
   const action=t.action??'';
   const ref='Controller decisions / '+t.ordinal+(req.length?' | '+req.join(', '):'')+'.';
   const lhs=511, gap=17, rhs=AREA-lhs-gap, xR=X+lhs+gap;
   const head=split(title,strong,11.35);
   const event=split(body,normal,9.45,lhs);
   const take=split(action,normal,9.2,rhs);
   const loc=split([source,ref].filter(Boolean).join(' '),normal,8.1);
   const h=head.length*13.5+Math.max(event.length,take.length)*10.7+loc.length*9.4+8;
   if(h>440){
    // Long notes and unusually many facts get full-width continuation pages.
    section(title,[body,action&&'Next: '+action].filter(Boolean).join(' '),{size:9.5,leading:11.05,after:1,rule:true});
    run(loc.join(' '),{size:8.1,leading:9.4,after:7,color:muted});
    continue;
   }
   if(y-h<55)start('Material movements and exceptions','Movements and decisions continued');
   rule(pg,y+11);
   lines(head,{font:strong,size:11.35,leading:13.5,color:accent});
   const top=y;
   if(take.length){
    pg.drawLine({start:{x:xR-8,y:top+5},end:{x:xR-8,y:top-Math.max(event.length,take.length)*10.7+4},color:border,thickness:.72});
    take.forEach((line,j)=>draw(pg,line,xR,top-10.7*j,normal,9.2,ink));
   }
   lines(event,{size:9.45,leading:10.7});
   y=Math.min(y,top-take.length*10.7)-1;
   lines(loc,{size:8.1,leading:9.4,color:muted});
   y-=7;
 }
 start('Controls, evidence and next steps','Statement preparation and independent close approval');
 function matrix(leftLabel,rightLabel,rows,left=190){
   if(!rows.length)return;
   const right=AREA-left;
   const bar=()=>{
     rect(pg,X,y-11,AREA,17,accent);
     draw(pg,leftLabel,X+7,y-5,strong,8.6,white);
     draw(pg,rightLabel,X+left+7,y-5,strong,8.6,white);
     y-=18;
   };
   if(y<101)start('Controls, evidence and next steps',leftLabel+' continued');
   bar();
   rows.forEach(([k,v],n)=>{
     const a=split(k,strong,8.85,left-14), b=split(v,normal,8.85,right-14);
     const h=Math.max(a.length,b.length)*10.65+5;
     if(h>400){section(k,v,{size:9,leading:11.3,after:3});return;}
     if(y-h<62){start('Controls, evidence and next steps',leftLabel+' continued');bar();}
     if(n%2===0)rect(pg,X,y-h+5,AREA,h,pale);
     a.forEach((w,i)=>draw(pg,w,X+7,y-5-i*10.65,strong,8.85,ink));
     b.forEach((w,i)=>draw(pg,w,X+left+7,y-5-i*10.65,normal,8.85,ink));
     y-=h;
   });
   y-=7;
 }
 const technicalLabels={
  'Source set and decoded page coverage':'Source coverage',
  'Evidence holds and independent substantiation':'Evidence and approval',
  'Running and daily cash':'Running and daily cash',
  'Holdings and investment change':'Holdings and investment',
  'Comparable YTD amounts':'Comparable YTD controls'
 };
 const checks=approval.validation.map(check=>{
   const title=technicalLabels[check.label]??check.label;
   const detail=check.label==='Economic activity'?check.status+'. See Activity for the category detail.':
     check.label==='Evidence holds and independent substantiation'?check.status+'. See the requests and sign-off below.':
     check.label==='Holdings and investment change'||check.label==='Comparable YTD amounts'?check.status+'. '+check.detail:check.detail??check.status;
   return [title,detail.replace(/\b(\d+) ([a-z ]*?)\(s\)/gi,(_m,n,w)=>n+' '+w+(+n===1?'':'s'))];
 });
 matrix('Statement control','Validation result',checks);
 const reqRows=approval.requests.map(r=>{
   const scope=r.periods.length?r.periods.join(', ')+(r.subject?'; '+r.subject:''):'';
   return [r.id+'   '+r.role+(scope?'\n'+scope:''),r.document];
 });
 matrix('Request and proposed role','Evidence to obtain before approval',reqRows,194);
 if(!approval.requests.length)run('No unresolved evidence request is listed for the admitted source.',{size:9,leading:11});
 if(approval.localActivity)run(approval.localActivity.summary,{size:9,leading:11,after:6,color:muted});
 y-=6;
 section('Controller approval checklist','',{after:2});
 for(const [n,v] of approval.roadmap.entries())run((n+1)+'. '+v,{size:9.2,leading:11.2,after:3});
 const plainDir=[
   topics.length?(approval.requests.length?'See Controller decisions and Evidence requests in the workpaper.':'See Controller decisions in the workpaper.'):null,
   'Activity retains the signed statement rows. The optional memo evidence index records exact source fingerprints and the report revision.'
 ].filter(Boolean).join(' ');
 run(plainDir,{size:8.45,leading:10.3,after:6,color:muted});
 if(y<85)start('Controls, evidence and next steps','Reviewer sign-off');
 y-=4;
 rect(pg,X,y-22,AREA,34,pale);
 run('Reviewer: ______________________    Date: ____________    Disposition: _____________________________',{x:X+8,size:8.8,leading:11,after:3});
 run('Controller approval: ____________________________    Date: ____________',{x:X+8,size:8.8,leading:11,after:3});
 if(model.guidance?.magnitude){
   const g=model.guidance.magnitude;
   const basis=[g.text,'Source: '+g.sourceRefs.map(r=>r.period+', page '+r.page+', row '+r.row).join('; ')+'. This is neither return nor a materiality threshold.'];
   if(y-55<57)renderAppendix(pdf,[['Scale of the active investigation',basis]],normal,strong);
   else section('Scale of the active investigation',basis.join(' '),{size:8.45,leading:10.3,after:4});
 }
 const total=pdf.getPageCount();
 pdf.getPages().forEach((p,n)=>draw(p,String(n+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),R-37,26,strong,8.8,accent));
 return pdf.save({useObjectStreams:false});
}
function sqPages(rs){
 return rs[0].period+' pp. '+[...new Set(rs.map(r=>r.page))].join(', ')+' (exact rows in Activity)';
}

/**
 * @param {object} model Exact report presentation data; numeric inputs must be
 * decimal text in the supplied currency scope. Input is never silently sealed
 * as qualified; draft is the default unless a caller explicitly supplies false.
 * @returns {Promise<Uint8Array>} landscape US Letter; three decision pages and continuation pages when needed.
 */
export async function controllerMemoPdf(model){
 if(!model||typeof model!=='object')throw new TypeError('A Controller memo model is required.');
 if(model.editorial)return editorialMemo(model);
 const pdf=await PDFDocument.create({updateMetadata:false});
 const regular=await pdf.embedFont(StandardFonts.Helvetica);
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 pdf.setTitle(text(model.title)||'Brokerage close review memo');
 pdf.setAuthor('CloseGuard');pdf.setCreator('CloseGuard Controller');pdf.setProducer('CloseGuard Controller Intelligence 1.0.0-rc3');
 const periods=list(model.periods), shown=periods.slice(-LIMIT.months), intelligence=model.intelligence;
 const allIssues=list(intelligence?.issues).length?list(intelligence.issues):list(model.issues);
 const featured=list(intelligence?.featuredIssues);
 const nativeIssues=(featured.length?featured.map(x=>typeof x==='string'?allIssues.find(i=>i.id===x):x).filter(Boolean):allIssues);
 const pending=[], runs=list(model.workPlan?.recurrences);
 const represented=new Map(runs.flatMap(r=>r.nativeIds.map(n=>[n,r]))), emitted=new Set();
 const issues=nativeIssues.flatMap(i=>{
  const r=represented.get(i.id);
  if(!r)return [i];
  if(emitted.has(r.id))return [];
  emitted.add(r.id);
  pending.push([r.title,[...r.detail,r.caveat,'Keep the exact source locations with the workpaper and evidence index.']]);
  return [{id:r.id,kind:'reported-recurrence',title:r.title,priority:'high',status:'analytical-link',
   presentation:{event:r.text,meaning:'Each month is a separate statement observation, not a cross-period match or approved accounting entry.',
    action:r.action}, fact:r.text,inference:r.caveat,question:r.action,
   evidence:r.sourceRefs.map(v=>({...v,hash:v.digest}))}];
 });
 const endpoint=shown.map(x=>x?.period).filter(x=>monthIndex(x)!=null);
 pdf.setSubject('Statement evidence; no posting or approval'+(endpoint.length?' | '+endpoint[0]+(endpoint.length>1?' to '+endpoint.at(-1):''):'')+(model.workPlan?' | Work plan '+model.workPlan.revision:''));
 // Do not derive a made-up metadata creation date from a statement. Omitting
 // Created/Modified metadata deliberately makes equivalent editions reproducible.

 const guidance=model.guidance;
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
  draw(page,badge,X+9,504,bold,8.8,draft?darkAmber:accent);
  let y=484;
  const openHolds=intelligence?.controls?.holdCount;
  const recommendation=list(model.narrative).find(x=>x.intent==='action');
  const shortDecision=qualifiedExecutive&&draft&&Number.isSafeInteger(openHolds)&&openHolds>0?
    'The supplied statements tie. Final workpapers are withheld while required evidence remains outstanding.':decision;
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
   if(metrics.every(([,v],i)=>bold.widthOfTextAtSize(amount(v),i===3?15:12.7)<=c-17)){
    y-=2;rect(page,X,y-43,AREA,47,pale);
    rect(page,X+3*c,y-43,c,47,grey);
    metrics.forEach(([k,v],n)=>{
     const x=X+n*c+8;if(n)page.drawLine({start:{x:x-8,y:y-38},end:{x:x-8,y:y},color:border,thickness:.7});
     draw(page,k,x,y-10,bold,8.4,muted);draw(page,amount(v),x,y-29,bold,n===3?15:12.7,n===3?accent:ink);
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
   rect(page,X,y-headH+3,AREA,headH,accent);
   draw(page,'STATEMENT CONTROLS  /  USD',X+7,y-9,bold,8.8,white);
   [...shown.map(p=>headerText(p?.period)),...(useTotal?['Period total']:[])].forEach((name,i)=>{
    const a=fit(name,bold,8.1,cellW-9),w=bold.widthOfTextAtSize(a,8.1);
    draw(page,a,X+labelW+(i+1)*cellW-5-w,y-9,bold,8.1,white);
   });
   y-=headH+1;let tooWide=false;
   for(const [index,[name,key]] of currencyKeys.entries()){
     const isClose=key==='closing'||key==='variance', f=isClose?bold:regular;
     if(isClose||index%2===0)rect(page,X,y-rowH+4,AREA,rowH,isClose?grey:pale);
     draw(page,name,X+7,y-7,f,9,isClose?accent:ink);
     shown.forEach((p,i)=>{tooWide=value(page,p?.[key],X+labelW+i*cellW,y-7,cellW,f,key==='variance'&&!zero(p?.[key])?darkAmber:ink)||tooWide;});
     if(useTotal){
       const isBoundary=['opening','closing','calculated'].includes(key);
       const boundary=key==='opening'?shown[0]?.[key]:shown.at(-1)?.[key];
       const total=complete?(isBoundary?boundary:sumExact(shown,key)):null;
       tooWide=value(page,total,R-cellW,y-7,cellW,bold,accent)||tooWide;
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
  if(guidance?.nextStep||recommendation){
   const next='Next decision: '+(guidance?.nextStep??recommendation.sentence);
   const lines=wrapped(next,bold,9,AREA);
   if(lines.length<=2&&y-lines.length*11>79)y=para(page,next,X,y,bold,9,AREA,lines.length,11,accent).y-3;
   else pending.push(['Current review decision',[next]]);
  }
  const lead=issues.find(e=>e?.kind==='equity-lifecycle'&&e?.status==='analytical-link'&&text(e.summary))??issues[0];
  if(lead&&!recommendation&&!guidance?.nextStep&&y>=93){
   const headline='Priority review (page 2): '+financeText(lead.title??lead.summary??lead.fact??lead.sourceFact);
   const ls=wrapped(headline,bold,9,AREA);
   if(ls.length<=2&&y-ls.length*11>=73)y=para(page,headline,X,y,bold,9,AREA,2,11,accent).y-4;
   else pending.push(['Priority for review',[headline]]);
  }
  if(guidance?.status&&y>=103){
   const lines=wrapped(guidance.status,regular,8.8,AREA);
   if(y-lines.length*10.3>=85)y=para(page,guidance.status,X,y,regular,8.8,AREA,lines.length,10.3,muted).y-3;
   else pending.push(['Investigation progress',[guidance.status]]);
  }
  const periodsExplained=guidance?.periodMovements;
  if(periodsExplained?.summary){
   const line=periodsExplained.summary, lines=wrapped(line,regular,9,AREA);
   if(y-lines.length*10.5>=82)y=para(page,line,X,y,regular,9,AREA,lines.length,10.5,ink).y-2;
   else pending.push(['Largest reported monthly movements',[line]]);
  }
  if(periodsExplained?.rows?.length>1){
   pending.push(['Monthly sources of account movement',periodsExplained.rows.map(p=>
    p.period+': net account funding '+amount(p.funding)+'; income, fees and position-value changes '+amount(p.investment)+
    '. Total movement '+amount(p.net)+'. See the '+p.period+' statement and Rollforward worksheet.')]);
  }else if(!periodsExplained&&list(model.drivers).length){
   pending.push(['Reported period detail',list(model.drivers).filter(v=>text(v)).map(financeText)]);
  }
  rule(page,70);
  draw(page,fit(identifiers,bold,8.1,AREA),X,55,bold,8.1,muted);
  if(model.workPlan)draw(page,'Review plan '+model.workPlan.revision,X,42,regular,7.8,muted);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,2,'Material movements and exceptions','What the statements show, what remains unresolved, and what to obtain.',regular,bold);
  const material=issues.slice(0,LIMIT.issues).map(issueView);
  const issueCount=Number.isSafeInteger(model.issueCount)&&model.issueCount>=allIssues.length?model.issueCount:allIssues.length;
  const where=AREA-35; let y=504, printed=0, decisionSummary=0;
  const write=(lines,x,font,size,leading,color)=>{for(const line of lines){draw(page,line,x,y,font,size,color);y-=leading;}};
  if(!material.length)para(page,'The supplied scope has no material item listed in this decision memo. Check the workpaper before relying on the review disposition.',X,474,regular,9.3,AREA,2,12,muted);
  for(const [index,entry] of material.entries()){
   const card=decisionCard(entry,index+1,regular,bold,where,1000);
   const name=wrapped(entry.name,bold,12,where);
   const body=card.body.map(([k,v])=>[k,v,wrapped(k==='Event'||k==='Meaning'?v:(k==='Action'?'Next: ':k+': ')+v,regular,9.55,where)]);
   const firstLines=body.flatMap(x=>x[2]);
   const need=18+name.length*13+firstLines.length*10.8+body.length;
   const print=y-need>=81;
   if(print){
    rule(page,y+4);
    draw(page,String(index+1).padStart(2,'0'),X,y-10,bold,9,accent);
    y-=10;
    write(name,X+32,bold,12,13,ink);
    for(const [key,,lines] of body){write(lines,X+32,regular,9.55,10.8,key==='Evidence'?muted:ink);y-=1;}
    y-=8;printed++;
   }else{
    const next=card.body.find(([label])=>label==='Action')?.[1];
    const short=wrapped(next?'Action: '+next:'Read the full finding in the appendix.',regular,9.2,where);
    if(y-18-name.length*13-short.length*10.8>=75){
     rule(page,y+4);draw(page,String(index+1).padStart(2,'0'),X,y-10,bold,9,accent);y-=10;
     write(name,X+32,bold,12,13,ink);write(short,X+32,regular,9.2,10.8,ink);
     y-=8;decisionSummary++;
    }
   }
   const main=new Set(card.body.map(([,v])=>v));
   const redundant=({Interpretation:'Meaning',Next:'Action'});
   const supplied=new Set(card.body.map(([label])=>label));
   const detail=entry.fields.filter(([k,v])=>!main.has(v)&&(!model.workpaperId||!redundant[k]||!supplied.has(redundant[k])));
   if(entry.reportedGain.length)detail.push(['Reported gain or loss locators',
    entry.reportedGain.map(g=>amount(g.amount)+' / '+compactSourceReferences(g.evidence).join('; ')).join(' / ')]);
   const supplemental=[...(print?[]:card.body),...detail,...(!model.workpaperId?entry.sourceDetails:[])];
   if(supplemental.length)pending.push([String(index+1).padStart(2,'0')+' / '+entry.name,
    supplemental.map(([label,value])=>label+': '+value)]);
  }
  const hiddenIssueCount=Math.max(0,issueCount-material.length);
  const remainder=allIssues.filter(x=>!issues.slice(0,LIMIT.issues).includes(x)).map(issueView);
  if(printed+decisionSummary<material.length)draw(page,'The appendix continues the material findings in full.',X,68,bold,8.8,accent);
  else if(hiddenIssueCount)draw(page,'The workpaper and evidence index cover '+hiddenIssueCount+' additional reporting entries.',X,68,regular,8.8,muted);
  if(remainder.length&&!model.workpaperId)
   for(const e of remainder)pending.push([e.name,e.fields.map(([label,v])=>label+': '+v)]);
  draw(page,'Use the cited workpaper and evidence index to inspect original records.',X,53,bold,8.6,accent);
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
   const val=para(page,body,X+221,y-2,regular,9,textW,2,10,/hold|not |open|pending|missing|unverified/i.test(status)?darkAmber:accent);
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
  const legacyRequests=issues.slice(0,LIMIT.issues).map((issue,i)=>({
   id:String(i+1).padStart(2,'0'),
   role:text(issue?.owner)||'Owner not assigned',
   request:financeText(issue?.presentation?.action??issue.nextStep??issue.nextAction??issue.question??issue.evidenceNeeded)
  })).filter(r=>r.request);
  const investigations=list(model.workPlan?.investigations).filter(i=>i.band<2);
  const reviewRows=model.workPlan?investigations.slice(0,LIMIT.actions).map((t,i)=>({
   id:String(i+1).padStart(2,'0'),
   role:t.proposedRole,
   request:financeText((t.title?t.title+'. ':'')+t.evidenceRequests.join(' ')+(t.periods.length?' Periods: '+t.periods.join(', ')+'.':'')+
    (guidance?.requests.find(r=>r.id===t.id)?.status==='Request drafted; not sent'?' Drafted locally; not sent.':''))
  })):legacyRequests;
  if(model.workPlan&&investigations.length>LIMIT.actions){
   pending.push(['Additional scoped evidence requests',investigations.slice(LIMIT.actions).map(t=>t.proposedRole+': '+t.evidenceRequests.join(' ')+(t.periods.length?' Periods: '+t.periods.join(', ')+'.':''))]);
  }
  const outstanding=list(model.outstanding).filter(x=>text(x));
  if(guidance?.magnitude){
   const o=guidance.magnitude, loc=o.sourceRefs.map(r=>r.period+', page '+r.page+', row '+r.row).join('; ');
   pending.push(['Scale of the current decision',[o.text,'Source: '+loc+'. Opening value: same monthly statement. This is not a materiality threshold or a return.']]);
  }
  const journal=list(model.localInvestigationRecords);
  if(journal.length)pending.push(['Local investigation activity',journal.map(r=>{
    const t=investigations.find(t=>t.id===r.taskId);
    return (t?.question??'Investigation action')+' '+r.status+' Covers '+r.obligationIds.length+' underlying '+(r.obligationIds.length===1?'obligation':'obligations')+' in '+r.periods.join(', ')+'.';
   }).concat('The workpaper and evidence index identify each underlying obligation and local rationale. No evidence receipt or acceptance was recorded.')]);


  if(y>160){
   y-=5;draw(page,'Evidence requests before approval',X,y,bold,11,accent);y-=17;
   if(!reviewRows.length){
    draw(page,'No prioritized request supplied. Review the workpaper and identify an accountable reviewer.',X,y,regular,9,muted);
    y-=13;
   }
   let shown=0;
   for(const r of reviewRows){
    const roles=wrapped(r.role,bold,8.8,144),req=wrapped(r.request,regular,9,AREA-199);
    const h=Math.max(roles.length,req.length)*10.7+5;
    if(y-h<138)break;
    draw(page,r.id,X,y,bold,8.5,accent);
    roles.forEach((v,i)=>draw(page,v,X+29,y-i*10.7,bold,8.8,ink));
    req.forEach((v,i)=>draw(page,v,X+190,y-i*10.7,regular,9,ink));
    y-=h;shown++;
   }
   if(shown<reviewRows.length){
    if(y>=135){
     draw(page,'See the appendix for the remaining requests.',X,y,regular,8.8,accent);
     y-=12;
    }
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
  draw(page,'REVIEW CONTROL  /  APPROVAL OUTSTANDING',X,85,bold,8.5,accent);
  draw(page,'Reviewer: __________________________   Date: ____________',X,67,regular,8.1,ink);
  draw(page,'Disposition: _____________________________________',X+359,67,regular,8.1,ink);
  draw(page,'Controller approval: __________________   Date: ____________',X,53,regular,8.1,ink);
 }
 if(pending.length)renderAppendix(pdf,pending,regular,bold);
 const total=pdf.getPageCount();
 pdf.getPages().forEach((page,i)=>draw(page,String(i+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),R-37,26,bold,8.8,accent));
 return pdf.save({useObjectStreams:false});
}
