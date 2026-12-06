/** Browser-local PDF output. Only trusted, already selected presentation data
 * belongs here. This module makes no period, evidence, or approval decision.
 */
import {PDFDocument,StandardFonts,rgb} from './vendor/pdf-lib/pdf-lib.esm.min.mjs';
const W=792,H=612,X=39,R=W-X,B=42,AREA=R-X;
const ink=rgb(.075,.153,.203), muted=rgb(.25,.32,.36), teal=rgb(.035,.32,.34),
 white=rgb(1,1,1), grey=rgb(.91,.94,.94), pale=rgb(.965,.975,.975), amber=rgb(.96,.91,.79),
 darkAmber=rgb(.34,.23,.08), border=rgb(.81,.86,.86);
const LIMIT={months:5,issues:6,checks:9,actions:5,outstanding:5,drivers:5};
const DEFAULT_LIMIT='Statement evidence only. No independent general-ledger verification, posting authorization, or Controller approval is implied.';
function text(v){
 if(v==null)return '';
 return String(v).slice(0,6000).replace(/\u2212/g,'-').replace(/[\u2010-\u2015]/g,'-')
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
 draw(page,`0${pg} / 03`,R-31,26,bold,8.2,teal);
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
function pctFit(raw,font,maxSize,minSize,width){
 for(let fontSize=maxSize;fontSize>=minSize;fontSize-=.2)if(font.widthOfTextAtSize(raw,fontSize)<=width)return fontSize;
 return minSize;
}
function value(page,raw,x,y,cellW,font,color=ink){
 const clipped='See detail';
 let s=amount(raw), size=8.4;
 if(!s){draw(page,'Not reported',x,y,font,7.1,muted);return false;}
 let w=font.widthOfTextAtSize(s,size);
 if(w>cellW-8){s=amount(raw,false);w=font.widthOfTextAtSize(s,size);}
 if(w>cellW-8){size=Math.max(6.3,size*(cellW-8)/w);w=font.widthOfTextAtSize(s,size);}
 if(w<=cellW-8){draw(page,s,x+cellW-5-w,y,font,size,color);return false;}
 draw(page,clipped,x+cellW-5-font.widthOfTextAtSize(clipped,7.1),y,font,7.1,muted);
 return true;
}
function bulletList(page,lines,y,regular,bold,{max,width=AREA,lineLimit=2,leading=12,minimum=100}){
 let shown=0,truncated=false;
 for(const line of lines.slice(0,max)){
  const available=wrapped(line,regular,9,width-24);
  if(!available.length)continue;
  if(y-Math.min(available.length,lineLimit)*leading<minimum)break;
  rect(page,X+1,y+1,3.25,3.25,teal);
  const p=para(page,line,X+13,y,regular,9,width-13,lineLimit,leading,ink);
  truncated ||= p.short;shown++;y=p.y-4;
 }
 return {y,shown,truncated};
}

/**
 * @param {object} model Exact report presentation data; numeric inputs must be
 * decimal text in the supplied currency scope. Input is never silently sealed
 * as qualified; draft is the default unless a caller explicitly supplies false.
 * @returns {Promise<Uint8Array>} a true, three-page landscape US-Letter PDF.
 */
export async function controllerMemoPdf(model){
 if(!model||typeof model!=='object')throw new TypeError('A Controller memo model is required.');
 const pdf=await PDFDocument.create({updateMetadata:false});
 const regular=await pdf.embedFont(StandardFonts.Helvetica);
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 pdf.setTitle(text(model.title)||'Brokerage close review memo');
 pdf.setAuthor('CloseGuard');pdf.setCreator('CloseGuard Controller');pdf.setProducer('CloseGuard Controller 0.8.1');
 pdf.setSubject('Statement evidence; no posting or approval');
 if(typeof model.generatedAt==='string'&&/^\d{4}-\d\d-\d\dT/.test(model.generatedAt)){
  const d=new Date(model.generatedAt);if(Number.isFinite(d.getTime()))pdf.setCreationDate(d);
 }
 const periods=list(model.periods), shown=periods.slice(-LIMIT.months), issues=list(model.issues);
 const scope=text(model.scope??model.subtitle)||'Supported statement data supplied for this review.';
 const draft=model.draft!==false, decision=text(model.decision)||'No complete close decision was supplied. Controller review remains required.';
 const preparer=text(model.preparedBy??model.preparer)||'Not provided';
 const identifiers=[
  text(model.workpaperId)?'Workpaper ID: '+text(model.workpaperId):'',
  model.revision!=null?'Revision: '+text(model.revision):'',
  'Prepared by: '+preparer
 ].filter(Boolean).join('  |  ');
 const executive=list(model.executiveNarrative);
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
  const page=pdf.addPage([W,H]);frame(page,1,'Executive close schedule',text(model.title)||'Brokerage statement analytics',regular,bold);
  const badge=draft?'DRAFT  /  REQUIRED REVIEW':'STATEMENT WORKPAPER  /  REVIEW ONLY';
  rect(page,X,498,bold.widthOfTextAtSize(badge,8.8)+18,18,draft?amber:pale);
  draw(page,badge,X+9,504,bold,8.8,draft?darkAmber:teal);
  let y=484;
  y=para(page,decision,X,y,bold,10.8,AREA,2,12.5).y-2;
  y=para(page,scope,X,y,regular,8.8,AREA,2,10.5,muted).y-5;
  if(executive.length){
   for(const line of executive.slice(0,2))y=para(page,line,X,y,regular,8.7,AREA,2,10.2,ink).y-2;
   if(executive.length>2)y=note(page,counter(2,executive.length,'executive observations'),y,regular)-2;
  }else if(shown.length){
   const tieCount=shown.filter(p=>zero(p?.variance)).length;
   const first=decimal(shown[0]?.opening),last=decimal(shown.at(-1)?.closing);
   const delta=first!=null&&last!=null?amount(renderExact(last-first)):null;
   const line=tieCount+' of '+shown.length+' displayed statement variance(s) are zero.'+
       (complete&&delta?' Opening to last reported closing movement: '+delta+' USD.':'');
   y=para(page,line,X,y,regular,8.7,AREA,2,10.2,ink).y-2;
  }
  y-=8;
  if(shown.length){
   const useTotal=shown.length>1, colCount=shown.length+(useTotal?1:0), labelW=155, cellW=(AREA-labelW)/colCount;
   const headH=17,rowH=14.3;
   rect(page,X,y-headH+3,AREA,headH,teal);
   draw(page,'STATEMENT CONTROLS  /  USD',X+7,y-9,bold,8,white);
   [...shown.map(p=>headerText(p?.period)),...(useTotal?['Period total']:[])].forEach((name,i)=>{
    const a=fit(name,bold,8.1,cellW-9),w=bold.widthOfTextAtSize(a,8.1);
    draw(page,a,X+labelW+(i+1)*cellW-5-w,y-9,bold,8.1,white);
   });
   y-=headH+1;let tooWide=false;
   for(const [index,[name,key]] of currencyKeys.entries()){
     const isClose=key==='closing'||key==='variance', f=isClose?bold:regular;
     if(isClose||index%2===0)rect(page,X,y-rowH+4,AREA,rowH,isClose?grey:pale);
     draw(page,name,X+7,y-7,f,8.2,isClose?teal:ink);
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
  const drivers=list(model.drivers).filter(x=>text(x));
  if(drivers.length&&y>97){
   y-=4;
   for(const [i,line] of drivers.slice(0,LIMIT.drivers).entries()){
    if(y<84){y=note(page,counter(i,drivers.length,'movement driver(s)'),y,regular);break;}
    const p=para(page,financeText(line),X,y,regular,8.1,AREA,y>101?2:1,10,ink);y=p.y+1;
   }
  }
  rule(page,70);
  draw(page,fit(identifiers,bold,8.1,AREA),X,55,bold,8.1,muted);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,2,'Material movements and exceptions','Controller review  /  observed facts, proposed treatment and evidence requests',regular,bold);
  let y=506;
  y=para(page,'Resolve required source evidence before clearing a hold. Proposed treatment is not a journal entry or posting approval.',X,y,regular,9.1,AREA,2,11,muted).y-10;
  const material=issues.slice(0,LIMIT.issues);
  const issueCount=Number.isSafeInteger(model.issueCount)&&model.issueCount>=issues.length?model.issueCount:issues.length;
  const left=133, mid=325, right=AREA-left-mid,col=[X+7,X+left+8,X+left+mid+8];
  const widths=[left-15,mid-16,right-16];
  if(material.length){
   rect(page,X,y-15,AREA,18,teal);
   ['PRIORITY / EXCEPTION','OBSERVED ACTIVITY AND PROPOSED TREATMENT','SOURCE / CONTROLLER FOLLOW-UP'].forEach((n,i)=>draw(page,n,col[i],y-9,bold,8,white));
   y-=20;
  }else y=para(page,'No exception rows were supplied to this summary. Consult the full exception log; omission does not clear unresolved matters.',X,y,regular,9,AREA,3,12,muted).y;
  const content=material.map(issue=>{
    const name=headerText(issue?.title??issue?.kind), pri=text(issue?.priority)||'Review';
    const middle=[
      [issue?.sourceFact,'Observed: '],[issue?.inference,'Interpretation: '],[issue?.treatment,'Treatment: ']
    ].filter(([v])=>text(v)).map(([v,tag])=>tag+financeText(v));
    const evidence=[
      [issue?.evidenceNeeded,'Evidence: '],[issue?.nextAction,'Next: '],[issue?.source,'Source: ']
    ].filter(([v])=>text(v)).map(([v,tag])=>tag+financeText(v));
    return {name,pri,middle,evidence};
  });
  const measure=(entry,size)=>{
    const title=wrapped(entry.name,bold,8.6,widths[0]).length;
    const body=entry.middle.map(s=>wrapped(s,regular,size,widths[1]).length);
    const follow=entry.evidence.map(s=>wrapped(s,regular,size,widths[2]).length);
    const lane=Math.max(title+1,body.reduce((n,x)=>n+x,0),follow.reduce((n,x)=>n+x,0));
    return {title,body,follow,lane};
  };
  const budget=Math.max(0,y-76);
  let pageSize=8.6, lead=9.8, measures=[], naturalTotal=Infinity;
  for(const trial of [8.6,8.4,8.2,8,7.8,7.6,7.4]){
    pageSize=trial;lead=trial+1.1;
    measures=content.map(e=>measure(e,pageSize));
    naturalTotal=measures.reduce((n,m)=>n+Math.max(43,m.lane*lead+12),0);
    if(naturalTotal<=budget)break;
  }
  const fullyFits=naturalTotal<=budget;
  const fallbackCap=Math.max(3,Math.floor((budget/Math.max(1,content.length)-12)/lead));
  let anyShort=false;
  for(const [i,{name,pri,middle,evidence}] of content.entries()){
   const measured=measures[i], lineCap=fullyFits?measured.lane:Math.min(measured.lane,fallbackCap);
   const rowH=Math.max(43,lineCap*lead+12);
   rect(page,X,y-rowH+4,AREA,rowH,i%2===0?pale:white);
   let next=para(page,name,col[0],y-5,bold,8.6,widths[0],Math.max(1,Math.min(measured.title,lineCap-1)),lead,ink);
   anyShort ||= next.short;
   draw(page,fit(pri,bold,7.3,widths[0]),col[0],next.y-4,bold,7.3,/hold|required/i.test(pri)?darkAmber:teal);
   for(const [lane,values,lengths] of [[1,middle,measured.body],[2,evidence,measured.follow]]){
    let yy=y-5, available=lineCap;
    for(const [k,item] of values.entries()){
     const slots=fullyFits?lengths[k]:Math.max(1,Math.min(lengths[k],available-(values.length-1-k)));
     const ln=para(page,item,col[lane],yy,regular,pageSize,widths[lane],slots,lead,ink);
     available-=Math.round((yy-ln.y)/lead);anyShort ||= ln.short;
     yy=ln.y;
    }
   }
   y-=rowH;
  }
  if(issueCount>material.length)y=note(page,counter(material.length,issueCount,'exception(s)'),Math.max(y,79),regular);
  if(anyShort)y=note(page,'Some exception details are abbreviated. Consult the complete exception record before taking action.',Math.max(y,68),regular);
  if(y>80)note(page,'No unsupported adjustment, accounting treatment or journal entry is authorized by this memo.',y-4,regular);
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
   const textW=AREA-229, bodyLines=wrapped(body,regular,8.2,textW);
   const rowH=Math.min(2,Math.max(1,bodyLines.length))*10+6;
   if(i%2===0)rect(page,X,y-rowH+5,AREA,rowH,pale);
   draw(page,fit(title,bold,8.5,208),X+6,y-2,bold,8.5);
   const val=para(page,body,X+221,y-2,regular,8.2,textW,2,10,/hold|not |open|pending|missing|unverified/i.test(status)?darkAmber:teal);
   validationShort ||=val.short;y-=rowH;
  }
  y-=9;
  if(checks.length>LIMIT.checks)y=note(page,counter(LIMIT.checks,checks.length,'validation item(s)'),y,regular);
  if(validationShort)y=note(page,'Some validation details are abbreviated; consult the detailed workpaper.',y,regular);
  if(y>176){
   y-=7;
   const out=list(model.outstanding).filter(x=>text(x)), actions=list(model.actions).filter(x=>text(x));
   const leftW=AREA*.48, rightW=AREA-leftW-19, rightX=X+leftW+19;
   draw(page,'Outstanding requirements',X,y,bold,10.3,teal);
   draw(page,'Controller actions before approval',rightX,y,bold,10.3,teal);
   y-=15;
   for(const [lines,max,x,w] of [[out,LIMIT.outstanding,X,leftW],[actions,LIMIT.actions,rightX,rightW]]){
    let yy=y,n=0,truncated=false;
    for(const line of lines.slice(0,max)){
     const slots=yy>158?2:1;
     if(yy<151)break;
     rect(page,x,yy+1,3,3,teal);
     const p=para(page,line,x+10,yy,regular,8.4,w-10,slots,10,ink);yy=p.y-4;
     n++;truncated ||=p.short;
    }
    if(!n)para(page,'No items supplied in this memo.',x,yy,regular,8.4,w,1,10,muted);
    if(n<lines.length||truncated)para(page,counter(n,lines.length,'item(s)')||'Some detail is abbreviated; see workpaper.',x,yy,regular,7.8,w,2,9,muted);
   }
  }
  rule(page,123);
  para(page,text(model.limitation)||DEFAULT_LIMIT,X,112,bold,8.5,AREA,2,10,muted);
  draw(page,'REVIEW CONTROL  /  APPROVAL OUTSTANDING',X,85,bold,8.5,teal);
  draw(page,'Reviewer: __________________________   Date: ____________',X,67,regular,8.1,ink);
  draw(page,'Disposition: _____________________________________',X+359,67,regular,8.1,ink);
  draw(page,'Controller approval: __________________   Date: ____________',X,53,regular,8.1,ink);
 }
 return pdf.save({useObjectStreams:false});
}
