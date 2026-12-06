/** Browser-local PDF output. Only trusted, already selected presentation data
 * belongs here. This module makes no period, evidence, or approval decision.
 */
import {PDFDocument,StandardFonts,rgb} from './vendor/pdf-lib/pdf-lib.esm.min.mjs';
const W=612,H=792,X=43,R=W-X,B=50,AREA=R-X;
const ink=rgb(.075,.153,.203), muted=rgb(.25,.32,.36), teal=rgb(.035,.32,.34),
 white=rgb(1,1,1), grey=rgb(.91,.94,.94), pale=rgb(.965,.975,.975), amber=rgb(.96,.91,.79),
 darkAmber=rgb(.34,.23,.08), border=rgb(.81,.86,.86);
const LIMIT={months:5,issues:5,checks:8,actions:4,outstanding:4,drivers:4};
const DEFAULT_LIMIT='Statement evidence only. No independent general-ledger verification, posting authorization, or Controller approval is implied.';
const currencyKeys=[
 ['Opening balance','opening'],['Deposits','deposits'],['Withdrawals','withdrawals'],
 ['Income','income'],['Transfers','transfers'],['Fees','fees'],
 ['Market / investment movement','market'],['Reported closing balance','closing'],
 ['Calculated closing balance','calculated'],['Statement variance','variance'],
];
function text(v){
 if(v==null)return '';
 return String(v).slice(0,6000).replace(/\u2212/g,'-').replace(/[\u2010-\u2015]/g,'-')
 .replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\u2026/g,'...')
 .replace(/\u2022/g,' / ').replace(/\u00d7/g,' x ').replace(/\s+/g,' ').trim().normalize('NFKD')
 .replace(/\p{M}+/gu,'').replace(/[^\x20-\x7e]/gu,c=>'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']');
}
const list=x=>Array.isArray(x)?x:[];
const headerText=v=>text(v)||'Not supplied';
function amount(raw,group=true){
 if(raw==null||raw==='')return null;
 const m=/^([+-]?)(?:\$)?(\d{1,64})(?:\.(\d{1,12}))?$/.exec(text(raw).replace(/,/g,'').replace(/^USD\s+/,''));
 if(!m)return null;
 const whole=group?m[2].replace(/\B(?=(\d{3})+(?!\d))/g,','):m[2];
 return (m[1]==='-'?'-$':'$')+whole+(m[3]!==undefined?'.'+m[3]:'.00');
}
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
 rect(page,0,H-104,W,104,ink);
 draw(page,'CLOSEGUARD  /  CONTROLLER REVIEW MEMO',X,761,bold,9,rgb(.64,.86,.85));
 draw(page,fit(title,bold,24,AREA),X,724,bold,24,white);
 draw(page,fit(summary,font,9.2,AREA),X,702,font,9.2,rgb(.82,.90,.90));
 rule(page,B+1);
 draw(page,'SOURCE-LIMITED REVIEW  /  NOT AN AUTHORIZATION TO POST',X,32,bold,7.8,muted);
 draw(page,`0${pg} / 03`,R-31,32,bold,8.2,teal);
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
 * @returns {Promise<Uint8Array>} a true, three-page US-Letter PDF.
 */
export async function controllerMemoPdf(model){
 if(!model||typeof model!=='object')throw new TypeError('A Controller memo model is required.');
 const pdf=await PDFDocument.create({updateMetadata:false});
 const regular=await pdf.embedFont(StandardFonts.Helvetica);
 const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 pdf.setTitle(text(model.title)||'Brokerage close review memo');
 pdf.setAuthor('CloseGuard');pdf.setCreator('CloseGuard Controller');
 pdf.setSubject('Statement evidence; no posting or approval');
 if(typeof model.generatedAt==='string'&&/^\d{4}-\d\d-\d\dT/.test(model.generatedAt)){
  const d=new Date(model.generatedAt);if(Number.isFinite(d.getTime()))pdf.setCreationDate(d);
 }
 const periods=list(model.periods), shown=periods.slice(-LIMIT.months), issues=list(model.issues);
 const scope=text(model.scope??model.subtitle)||'Supported statement data supplied for this review.';
 const draft=model.draft!==false, decision=text(model.decision)||'No complete close decision was supplied. Controller review remains required.';
 {
  const page=pdf.addPage([W,H]);frame(page,1,'Executive close schedule',text(model.title)||'Brokerage statement analytics',regular,bold);
  const badge=draft?'DRAFT  /  REQUIRED REVIEW':'STATEMENT WORKPAPER  /  REVIEW ONLY';
  rect(page,X,655,bold.widthOfTextAtSize(badge,9)+20,20,draft?amber:pale);
  draw(page,badge,X+10,661,bold,9,draft?darkAmber:teal);
  let y=635;
  y=para(page,decision,X,y,bold,11,AREA,3,14).y-6;
  y=para(page,scope,X,y,regular,9.2,AREA,2,12,muted).y-17;
  y=label(page,'Monthly movement schedule  /  USD',y,bold);
  if(shown.length){
   const labelW=147, cellW=(AREA-labelW)/shown.length, headH=21,rowH=17;
   rect(page,X,y-headH+3,AREA,headH,teal);
   draw(page,'STATEMENT CONTROL',X+7,y-10,bold,8,white);
   shown.forEach((p,i)=>{
    const a=fit(headerText(p?.period),bold,8.2,cellW-9),w=bold.widthOfTextAtSize(a,8.2);
    draw(page,a,X+labelW+(i+1)*cellW-5-w,y-10,bold,8.2,white);
   });
   y-=headH+1;let tooWide=false;
   currencyKeys.forEach(([name,key],index)=>{
     const isClose=key==='closing'||key==='variance', f=isClose?bold:regular;
     if(isClose||index%2===0)rect(page,X,y-rowH+4,AREA,rowH,isClose?grey:pale);
     draw(page,name,X+7,y-8,f,8.4,isClose?teal:ink);
     shown.forEach((p,i)=>{tooWide=value(page,p?.[key],X+labelW+i*cellW,y-8,cellW,f,key==='variance'&&!zero(p?.[key])?darkAmber:ink)||tooWide;});
     y-=rowH;
   });
   y-=11;
   if(tooWide)y=note(page,'See detail identifies an exact amount too long to fit in this schedule. Consult the full workpaper.',y,regular)-1;
   const more=counter(shown.length,periods.length,'period(s)');if(more)y=note(page,more,y,regular)-1;
  }else{
   y=para(page,'No periods supplied. Do not rely on this memo for any statement balance.',X,y,regular,9,AREA,2,12,muted).y-10;
  }
  y-=8;y=label(page,'What drove movement',y,bold);
  const drivers=list(model.drivers);
  if(drivers.length){
   const b=bulletList(page,drivers,y,regular,bold,{max:LIMIT.drivers,minimum:113});y=b.y;
   if(counter(b.shown,drivers.length,'movement driver(s)'))y=note(page,counter(b.shown,drivers.length,'movement driver(s)'),y,regular);
   if(b.truncated)y=note(page,'Some driver descriptions are abbreviated; review the detailed workpaper.',y,regular);
  }else y=note(page,'No narrative drivers supplied. Use the detailed workpaper to inspect activity and supporting evidence.',y,regular);
  if(y>95)note(page,'Reported and calculated balances are separate. A statement tie does not establish a ledger tie or approval.',Math.max(87,y-7),regular);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,2,'Unusual activity and exceptions','Source fact  /  proposed treatment  /  required evidence',regular,bold);
  let y=655;
  y=para(page,'Resolve the source evidence before clearing any required hold. Proposed treatments are not posted entries.',X,y,regular,10,AREA,2,13,muted).y-13;
  const material=issues.slice(0,LIMIT.issues);let detailShort=false;
  if(!material.length)y=para(page,'No exception rows were supplied to this summary. Consult the full exception log; omission does not clear any unresolved matter.',X,y,regular,9,AREA,3,13,muted).y;
  for(const issue of material){
   const name=headerText(issue?.title??issue?.kind), pri=text(issue?.priority)||'Review';
   rect(page,X,y-9,AREA,21,pale);
   draw(page,fit(name,bold,10.1,AREA-142),X+8,y-2,bold,10.1,ink);
   const p=fit(pri,bold,8,132), pw=bold.widthOfTextAtSize(p,8);
   draw(page,p,R-8-pw,y-1,bold,8,/hold|required/i.test(pri)?darkAmber:teal);
   y-=24;
   for(const [tag,part] of [['SOURCE FACT',issue?.sourceFact],['TREATMENT',issue?.treatment],['EVIDENCE NEEDED',issue?.evidenceNeeded]]){
    draw(page,tag,X+8,y,bold,7.2,teal);
    const written=para(page,headerText(part),X+109,y,regular,8.4,AREA-119,2,10,ink);
    detailShort ||= written.short;y=written.y-1;
   }
   const loc=para(page,'Source locator: '+headerText(issue?.source),X+8,y,regular,7.7,AREA-16,1,10,muted);
   detailShort ||= loc.short;y=loc.y-12;
  }
  if(issues.length>material.length)y=note(page,counter(material.length,issues.length,'exception(s)'),Math.max(y,86),regular);
  if(detailShort)y=note(page,'Some entries are abbreviated to fit; consult the full exception record before taking action.',Math.max(y,72),regular);
 }
 {
  const page=pdf.addPage([W,H]);frame(page,3,'Validation and close actions','Evidence status  /  outstanding requests  /  Controller handoff',regular,bold);
  let y=655;
  y=label(page,'Validation status',y,bold);
  const checks=list(model.validation);
  if(!checks.length)y=note(page,'No validation checks were supplied to this summary. Inspect the full workpaper before relying on reported balances.',y,regular);
  let validationShort=false;
  for(const [i,c] of checks.slice(0,LIMIT.checks).entries()){
   const title=headerText(c?.label??c?.title),status=headerText(c?.status);
   if(i%2===0)rect(page,X,y-12,AREA,20,pale);
   draw(page,fit(title,bold,8.8,239),X+6,y-2,bold,8.8);
   draw(page,fit(status,bold,8.4,AREA-261),X+253,y-2,bold,8.4,/hold|not |open|pending|missing|unverified/i.test(status)?darkAmber:teal);
   y-=20;
   if(text(c?.detail)){
    const d=para(page,c.detail,X+6,y+3,regular,7.6,AREA-12,1,10,muted);
    validationShort ||= d.short;y-=9;
   }
  }
  y-=8;
  if(checks.length>LIMIT.checks)y=note(page,counter(LIMIT.checks,checks.length,'validation item(s)'),y,regular);
  if(validationShort)y=note(page,'Some validation details are abbreviated; consult the detailed workpaper.',y,regular);
  y-=12;y=label(page,'Outstanding requirements',y,bold);
  const outstanding=list(model.outstanding);
  if(outstanding.length){
   const b=bulletList(page,outstanding,y,regular,bold,{max:LIMIT.outstanding,minimum:218});y=b.y;
   if(b.shown<outstanding.length)y=note(page,counter(b.shown,outstanding.length,'outstanding requirement(s)'),y,regular);
   if(b.truncated)y=note(page,'Some requirements are abbreviated in this memo.',y,regular);
  }else y=note(page,'No outstanding items were supplied to this summary. Confirm the exact statement scope and retain the complete evidence record.',y,regular);
  y-=12;y=label(page,'Controller actions',y,bold);
  const actions=list(model.actions);
  if(actions.length){
   const b=bulletList(page,actions,y,regular,bold,{max:LIMIT.actions,minimum:125});y=b.y;
   if(b.shown<actions.length)y=note(page,counter(b.shown,actions.length,'Controller action(s)'),y,regular);
   if(b.truncated)y=note(page,'Some actions are abbreviated in this memo.',y,regular);
  }else y=note(page,'Verify independent records and approved policy; document review and authority separately.',y,regular);
  rule(page,105);
  para(page,text(model.limitation)||DEFAULT_LIMIT,X,90,bold,8.5,AREA,3,11,muted);
 }
 return pdf.save({useObjectStreams:false});
}
