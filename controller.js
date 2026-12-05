'use strict';
(() => {
  const id = name => document.getElementById('cg-close-'+name);
  const maxNotes=1000, format='closeguard-controller-review-v1';
  const disposition={requested:'Evidence requested',escalated:'Escalated',documented:'Evidence noted',reopened:'Reopened'};
  const fields=[
    ['opening','Opening value'],['deposits','Deposits (signed)'],['withdrawals','Withdrawals (signed)'],
    ['income','Investment income'],['transfers','Transfers / exchanges'],['fees','Fees (signed)'],
    ['market','Market movement'],['calculated','Calculated close'],['closing','Reported close'],['variance','Variance']
  ];
  const procedures=[
    {title:'1. Collect and confirm scope',lines:['Get each complete statement from the custodian and the prior-month close support. Confirm account, currency, period, and that all expected months are present. This tool checks continuity within the set; it cannot prove the first or last expected month is present.']},
    {title:'2. Reconcile the statement',lines:['Import the supported, same-account PDFs in the browser. Compare the opening to the prior closing, and reconcile the recorded activity to statement totals and the ending balance. Investigate any source, sign, holdings, daily cash, or year-to-date discrepancy before releasing the workpaper.','Separate signed external cash movements from internal money-market sweeps, signed fees, noncash transfers, income and market movement. Do not use market movement as an unexplained plug.']},
    {title:'3. Resolve exceptions and obtain independent evidence',lines:['At each exception, open the supplied page and row. Match cash to bank or counterparty records, report confirmed dates separately from inferred dates, and obtain purchase/sale and cost-basis support where relevant. Use the proposed treatment as a question for the Controller, not as policy.','Obtain a closed-period GL extract and the approved account mapping outside this application. Tie the ledger account and proposed adjustments separately. Never post or sign off solely from a statement tie.']},
    {title:'4. Archive and carry forward',lines:['Save the validated statement workpaper, memo, Studio review packet, Controller exception log, and original evidence in the authorized close folder. Keep unresolved items on the next-period checklist. Archive the GL tie and authorized sign-off separately.','Next month, confirm the opening agrees to the retained statement closing before reviewing new activity. Reimporting this month’s exception log is for exact-source replay only, not blanket approval of the next month.']},
    {title:'Pilot measurement',lines:['Time a manual close and the assisted close from obtaining the identical statement set through a reviewer-ready package. Count document handling, exceptions investigated, factual corrections, and reviewer rework. Run both on the same case; do not count a GL tie or approval the tool did not perform.']}
  ];
  let api=null, state=null, packet=null, notes=[], sourceDigest=null, excMap=new Map(), diagnostics=[];
  let controlKey=null, controlDigest=null;
  const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
  const legacyDiagnostic=id=>/^control:/.test(id);
  const contextBound=id=>/^(control-v2|statement-control|validation-not-cleared|incomplete-activity|continuity):/.test(id);
  const noteApplies=(n,e)=>n.id===e?.id&&(e.blocking?!!controlDigest&&n.context===controlDigest:n.context==null);
  const fmt=x=>x==null?'Not established':x;
  const str=x=>x==null?'':String(x);
  const titleCase=x=>str(x).replaceAll('_',' ');
  const text=(name,value)=>{id(name).textContent=value};
  function option(value,label){const n=el('option',label);n.value=value;return n}
  function selectedPeriods(){return !state?[]:state.periods.filter(p=>id('period').value==='all'||p.period===id('period').value)}
  function evidenceText(e){
    const at=[e.source,e.page!=null?'p. '+e.page:null,e.row!=null?'row '+e.row:null].filter(Boolean).join(', ');
    return [at, e.hash?'SHA-256 '+e.hash:null,e.text].filter(Boolean).join(' · ');
  }
  function visibleExceptions(){const period=id('period').value;return [...excMap.values()].filter(e=>e.period==null||period==='all'||period===e.period)}
  function summarizeException(e){return [e.fact,e.inference?'Inference: '+e.inference:'',e.proposedTreatment?'Proposed treatment: '+e.proposedTreatment:'',e.question?'Question: '+e.question:'',e.nextStep?'Next action: '+e.nextStep:'',...(e.evidence||[]).map(evidenceText)].filter(Boolean)}
  function setSelectable(){
    const list=id('exceptions'), prior=list.value, ex=visibleExceptions();
    list.replaceChildren(option('','Select an exception'),...ex.map(e=>option(e.id,(e.period?e.period+' · ':'')+titleCase(e.kind)+(e.eventId?' · '+e.eventId:''))));
    if (ex.some(e=>e.id===prior)) list.value=prior;
    showException();
  }
  function showException(){
    const e=excMap.get(id('exceptions').value), node=id('exception');
    id('record').disabled=!e||(e.blocking&&!controlDigest);
    node.replaceChildren();
    if(!e)return;
    const last=notes.filter(n=>noteApplies(n,e)).at(-1);
    node.append(el('p','Status: '+(last?disposition[last.disposition]+' (local note only)':e.status||'Open')));
    summarizeException(e).forEach(line=>node.append(el('p',line)));
  }
  function renderNotes(){
    const selected=id('period').value, inScope=n=>selected==='all'||excMap.get(n.id)?.period==null||excMap.get(n.id)?.period===selected;
    const rows=notes.filter(inScope);
    if(!rows.length)id('history').replaceChildren();
    else table('cg-close-history',['Recorded (UTC)','Exception','Disposition','Applies in this review','Evidence / next action'],rows.map(n=>[n.at,n.id,disposition[n.disposition],noteApplies(n,excMap.get(n.id))?'Current evidence':'Archived; different review state',n.note]));
    id('review-export').disabled=!notes.length||!sourceDigest;
    id('review-import').disabled=!sourceDigest;
  }
  function addDiagnostics(){
    // Identical diagnostics without more specific evidence intentionally coalesce.
    // The exact message is useful but insufficient alone: same-code failures on
    // two different rows can yield identical messages, so their notes also bind
    // to the complete effective category state.
    diagnostics=[...new Map((result?.errors||[]).map(err=>{
      const key='control-v2:'+JSON.stringify([err.code,err.msg]);
      return [key,{
      id:key,period:null,kind:'control failure',status:'Blocked',blocking:true,fact:err.code+' · '+err.msg,
      inference:'A classification note alone does not establish that this control is correct.',
      proposedTreatment:'Do not book an adjustment to force a tie.',
      question:'Which line, category, or source control explains this exact discrepancy?',
      nextStep:'Inspect the original statement and Studio control detail; correct or reload the source.',
      evidence:[]
    }]})).values()];
  }
  function updateControlContext(effectiveEvents){
    const key=excMap.size&&[...excMap.values()].some(e=>e.blocking)?JSON.stringify(effectiveEvents.map(e=>[e.id,e.category]).sort(([a],[b])=>a<b?-1:a>b?1:0)):null;
    if(key===controlKey)return;
    controlKey=key;controlDigest=null;
    if(!key||!globalThis.crypto?.subtle)return;
    const pinned=packet;
    digest(key).then(value=>{
      if(packet!==pinned||controlKey!==key)return;
      controlDigest=value;showException();renderNotes();setCloseStatus();
    }).catch(()=>{if(packet===pinned&&controlKey===key)text('message','Control note recording is unavailable: the review state could not be fingerprinted.');});
  }
  function setCloseStatus(){
    const periods=selectedPeriods(), tied=!!(result?.pass&&state.controlsPass!==false);
    const extras=visibleExceptions();
    const remaining=extras.filter(e=>!notes.some(n=>noteApplies(n,e))).length;
    text('status',(tied?'Statement controls tie against supplied evidence.':'Blocked: at least one financial or source control did not tie.')+
      ' '+state.sourceKind+'. '+periods.length+' of '+state.periods.length+' loaded month(s) shown. '+extras.length+' review item(s), '+remaining+' without a local note. GL and approval not verified.');
  }
  function redraw(){
    if(!api)return;
    if(!state){
      text('status','No statement loaded. Import PDFs or run the synthetic PDF example.');
      id('summary').replaceChildren();
      id('workpaper').disabled=id('memo').disabled=true;
      setSelectable();
      renderNotes();
      return;
    }
    const periods=selectedPeriods(), tied=!!(result?.pass&&state.controlsPass!==false);
    setCloseStatus();
    table('cg-close-summary',['Period',...fields.map(x=>x[1])],periods.map(p=>[p.period,...fields.map(([key])=>fmt(p.report[key]))]));
    id('workpaper').disabled=!tied;id('memo').disabled=false;id('procedure').disabled=false;
    setSelectable();renderNotes();
  }
  function refresh(){
    if(!api)return;
    const same=packet===original;
    const before=id('period').value;
    if(!same){
      packet=original;notes=[];sourceDigest=null;controlKey=null;controlDigest=null;id('note').value='';id('review-import').value='';
      id('exceptions').value='';text('message','');
      if(packet&&globalThis.crypto?.subtle){
        const pinned=packet;
        // Bind the log to this exact source/evidence payload, not merely the account label or row IDs.
        digest(JSON.stringify(pinned)).then(value=>{
          if(packet!==pinned)return;
          sourceDigest=value;
          renderNotes();
        }).catch(()=>{if(packet===pinned)text('message','Exception log replay is unavailable: the source fingerprint could not be created.');});
      }
    }
    try{
      const effectiveEvents=result?.all??data?.events??original?.events??[];
      state=original&&result?api.buildCloseModel(original,effectiveEvents,result.pass,directPdfQualification.get(original)):null;
      addDiagnostics();
      excMap=new Map([...(state?.exceptions||[]),...diagnostics].map(e=>[e.id,e]));
      updateControlContext(effectiveEvents);
      id('period').replaceChildren(option('all','All loaded months'),...(state?.periods||[]).map(p=>option(p.period,p.period)));
      if(same&&state?.periods.some(p=>p.period===before))id('period').value=before;
      redraw();
    }catch(_){
      state=null;excMap=new Map();controlKey=null;controlDigest=null;redraw();
      text('status','Controller workpaper could not be generated. Studio controls and original exports remain available.');
    }
  }
  function moneyCell(value){
    // Excel has 15 significant digits; keep larger exact figures as text, never round them.
    if(typeof value==='string'&&/^-?\d{1,13}\.\d{2}$/.test(value))return Number(value);
    return value??null;
  }
  function controlRows(p){
    const c=original.controls.find(x=>x.period===p.period);
    const rows=[['Statement','Opening',moneyCell(c.opening)],['Statement','Closing',moneyCell(c.closing)],['Statement','Cash opening',moneyCell(c.cashOpen)],['Statement','Cash closing',moneyCell(c.cashClose)],['Statement','Money-market fund opening',moneyCell(c.fundOpen)],['Statement','Money-market fund closing',moneyCell(c.fundClose)],['Statement','Change in investment value',moneyCell(c.investment)]];
    for(const section of ['categories','monthly','ytd','gross'])for(const [name,value] of Object.entries(c[section]||{}))
      rows.push([section,name,moneyCell(value)]);
    return rows.map(r=>[p.period,...r]);
  }
  function sheetList(){
    const periods=selectedPeriods(), exceptions=visibleExceptions(), periodSet=new Set(periods.map(p=>p.period));
    const sourceByPeriod=new Map(original.controls.map(c=>[c.period,c]));
    const originalCat=new Map(original.events.map(e=>[e.id,e.category]));
    const activity=periods.flatMap(p=>p.events.map(e=>[p.period,e.id,e.date,e.dateStatus,e.sourceDate,e.page,e.sourceRow,e.description,originalCat.get(e.id),e.category,moneyCell(e.amount),moneyCell(e.cash),e.quantity,e.price,sourceByPeriod.get(p.period)?.sourceName,e.rowHash,(e.evidence||[]).map(evidenceText).join('\n'),e.treatment]));
    const comparisons=periods.flatMap(p=>(p.report.components||p.report.comparisons||p.comparisons||[]).map(x=>[p.period,x.label||x.name||x.key,moneyCell(x.calculated),moneyCell(x.reported),moneyCell(x.variance),x.provenance]));
    const ytd=periods.flatMap(p=>(p.source.ytdComparisons||[]).map(x=>[p.period,x.key,moneyCell(x.reportedMonthly),moneyCell(x.ytdMovement),moneyCell(x.variance)]));
    const gross=periods.flatMap(p=>Object.entries(p.report.gross||{}).map(([k,v])=>[p.period,k,moneyCell(v)]));
    const sheets=[
      {name:'Rollforward',rows:[['Statement-only workpaper. No GL substantiation, posting or approval.'],[state.sourceKind+'. USD; signed movements. Internal sweeps excluded from external activity.'],
        ['Period',...fields.map(x=>x[1]),'Cash open','Cash close','Fund open','Fund close','Dividends','Interest','Other account exchanges','Noncash transfers','Internal sweeps (net cash impact)','Reported investment change','Calculated investment change','Investment variance'],
        ...periods.map(p=>[p.period,...fields.map(([key])=>moneyCell(p.report[key])),...['cashOpen','cashClose','fundOpen','fundClose','dividends','interest','exchanges','noncashTransfers','sweeps','reportedInvestment','calculatedInvestment','investmentVariance'].map(x=>moneyCell(p.report[x]))])]},
      {name:'Activity',rows:[['Period','Event ID','Activity date','Date status','Source date','Page','Row','Description','Original category','Current category','Amount USD','Cash effect USD','Quantity','Unit price','Source','Row SHA-256','Source, valuation and settlement evidence','Proposed statement treatment'],...activity]},
      {name:'Running cash',rows:[['Period','Date','Change USD','Reported balance USD','Calculated balance USD','Variance USD','Page','Source row'],...periods.flatMap(p=>p.core.map(r=>[p.period,r.date,moneyCell(r.change),moneyCell(r.balance??r.reported),moneyCell(r.calculated),moneyCell(r.variance),r.page,r.sourceRow??r.row]))]},
      {name:'Daily checks',rows:[['Period','Date','Economic cash USD','Core cash USD','Variance USD'],...periods.flatMap(p=>p.daily.map(r=>[p.period,r.date,moneyCell(r.activity??r.economic??r.calculated??r.activityCash),moneyCell(r.core??r.reported??r.coreCash),moneyCell(r.variance)]))]},
      {name:'Statement controls',rows:[['Period','Group','Supplied control','Reported USD'],...periods.flatMap(controlRows)]},
      {name:'Source manifest',rows:[['Period','Source label','Pages','Source SHA-256','Provenance (as supplied)','Expected event rows','Observed event rows','Count basis','Evidence qualification'],...periods.map(p=>{const c=sourceByPeriod.get(p.period);return [p.period,c.sourceName,c.pages,c.sourceHash,c.controlProvenance,p.completeness.expected,p.completeness.observed,p.source.countBasis,p.source.scope]})]},
      {name:'Exceptions',rows:[['Period','Exception ID','Type','Evidence status','Observed fact','Inference','Proposed treatment','Question','Next action','Evidence references'],...exceptions.map(e=>[e.period,e.id,titleCase(e.kind),e.status,e.fact,e.inference,e.proposedTreatment,e.question,e.nextStep,(e.evidence||[]).map(evidenceText).join('\n')])]},
      {name:'Review log',rows:[['Log','UTC timestamp','Exception or transaction','Decision','Evidence or reason'],...notes.filter(n=>exceptions.some(e=>noteApplies(n,e))).map(n=>['Controller note (not sign-off)',n.at,n.id,disposition[n.disposition],n.note]),...history.filter(h=>periodSet.has(original.events.find(e=>e.id===(h.id??h.eventId))?.period)).map(h=>['Studio classification (not sign-off)',h.at??h.timestamp,h.id??h.eventId,[h.action,h.before+' → '+h.after,h.reviewer].filter(Boolean).join(' · '),h.reason])]}
    ];
    if(comparisons.length)sheets.splice(5,0,{name:'Control comparison',rows:[['Period','Control','Calculated USD','Reported USD','Variance USD','Basis / limitation'],...comparisons]});
    if(ytd.length)sheets.push({name:'YTD checks',rows:[['Period','Control','Reported month USD','YTD movement USD','Variance USD'],...ytd]});
    if(gross.length)sheets.push({name:'Signed gross detail',rows:[['Period','Movement type','Signed detail USD'],...gross]});
    return sheets;
  }
  function memoSections(){
    const tied=!!(result?.pass&&state.controlsPass!==false);
    const periods=selectedPeriods(), ex=visibleExceptions();
    const lines=periods.map(p=>p.period+': reported USD '+fmt(p.report.closing)+'; calculated USD '+fmt(p.report.calculated)+'; variance USD '+fmt(p.report.variance)+'.');
    const priority=['control failure','statement-control','validation-not-cleared','incomplete-activity','continuity','settlement-date','signed-adjustment','security-treatment','large-account-transfer','large-cash-movement','opening-evidence','classification-evidence'];
    const rank=e=>{const i=priority.indexOf(e.kind);return i<0?priority.length:i};
    const substantial=ex.filter(e=>e.period!=null||e.kind==='control failure').sort((a,b)=>rank(a)-rank(b));
    const firstOfKind=substantial.filter((e,i)=>substantial.findIndex(x=>x.kind===e.kind)===i);
    const highlights=[...firstOfKind,...substantial.filter(e=>!firstOfKind.includes(e))].slice(0,6);
    const analysisLines=periods.map(p=>{const r=p.report;return p.period+': interest USD '+fmt(r.interest)+'; dividends USD '+fmt(r.dividends)+'; signed fees USD '+fmt(r.fees)+'; market movement USD '+fmt(r.market)+'; signed net cash effect of internal sweeps USD '+fmt(r.sweeps)+'. Sweeps stay within the brokerage account.'});
    const sections=[{title:'Decision needed',lines:[tied?'Statement controls tie for the loaded set; Controller review and independent GL reconciliation remain open.':'DRAFT – financial or source controls did not tie. Do not release as a validated schedule.',state.sourceKind+'.','Source set: '+periods.length+' displayed month(s) of '+state.periods.length+' loaded; confirm expected dates and account separately.',...lines]},
      {title:'What drove movement',lines:analysisLines},
      {title:'Unusual activity and exceptions',lines:[substantial.length?substantial.length+' flagged evidence or control item(s); '+highlights.length+' highlighted below. Detailed rows and annotations are in the workpaper when controls allow export.':'No transaction-level anomalies highlighted by these rules. This does not replace review.']},
      ...highlights.map(e=>({title:(e.period||'Cross-period')+' · '+titleCase(e.kind),lines:[e.fact,e.inference?'Inference: '+e.inference:'',e.proposedTreatment?'Proposed treatment: '+e.proposedTreatment:'',e.question?'Ask: '+e.question:'', e.nextStep?'Next: '+e.nextStep:'', ...(e.evidence||[]).filter(v=>v.page!=null).slice(0,3).map(v=>'Source: '+v.source+' · page '+v.page+(v.row==null?'':', row '+v.row)+'.'),...(notes.filter(n=>noteApplies(n,e)).slice(-1).map(n=>'Local note ('+disposition[n.disposition]+'): '+n.note))].filter(Boolean)})),
      {title:'Open close requirements',lines:[...ex.filter(e=>e.period==null&&e.kind!=='control failure').slice(0,12).map(e=>[e.fact,e.question,e.nextStep].filter(Boolean).join(' ')),'Obtain authorized GL, prior-close and supporting evidence where applicable. No client policy, GL, journal posting, or approval is represented.']}
    ];
    return sections;
  }
  function validateNotes(imported){
    if(!sourceDigest||!imported||imported.format!==format||imported.sourceDigest!==sourceDigest||!Array.isArray(imported.notes)||imported.notes.length>maxNotes)
      throw Error('The exception log does not match this exact statement dataset.');
    const incoming=[];let skipped=0;
    for(const n of imported.notes){
      if(!n||typeof n.id!=='string'||n.id.length>1024||typeof n.disposition!=='string'||!Object.hasOwn(disposition,n.disposition)||typeof n.note!=='string'||n.note.trim().length<8||n.note.length>600||typeof n.at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(n.at)||!Number.isFinite(Date.parse(n.at)))
        throw Error('Invalid exception-log entry.');
      const isControl=contextBound(n.id);
      if(legacyDiagnostic(n.id)||(isControl&&n.context==null)){skipped++;continue;}
      if(isControl?!(/^[0-9a-f]{64}$/).test(n.context??''):n.context!=null||!excMap.has(n.id))
        throw Error('Invalid control fingerprint or an unrecognized exception.');
      incoming.push({id:n.id,disposition:n.disposition,note:n.note.trim(),at:n.at,...(isControl?{context:n.context}:{})});
    }
    return {incoming,skipped};
  }
  id('period').onchange=()=>{id('note').value='';redraw()};
  id('exceptions').onchange=()=>{id('note').value='';showException()};
  id('record').onclick=()=>{
    const e=excMap.get(id('exceptions').value), note=id('note').value.trim(), choice=id('disposition').value;
    if(!e||!Object.hasOwn(disposition,choice)||note.length<8||note.length>600){text('message','Enter an evidence reference or specific next action (8–600 characters).');return}
    if(notes.length>=maxNotes){text('message','This local log has reached its limit. Export it before clearing this session.');return}
    if(e.blocking&&!controlDigest){text('message','Wait for the effective control state fingerprint before recording.');return;}
    notes.push({id:e.id,disposition:choice,note,at:new Date().toISOString(),...(e.blocking?{context:controlDigest}:{})});
    id('note').value='';text('message','Local disposition recorded. Financial and independent evidence requirements are unchanged.');
    redraw();
  };
  id('review-export').onclick=()=>{if(sourceDigest&&notes.length)saveJSON('closeguard-controller-review.json',{format,sourceDigest,notes})};
  id('review-import').onchange=async e=>{
    const f=e.target.files?.[0], pinned=packet;e.target.value='';
    if(!f)return;
    try{
      if(f.size>1500000)throw Error('The exception log exceeds the size limit.');
      const decoded=JSON.parse(await f.text());
      if(pinned!==packet)throw Error('The source dataset changed during import.');
      const {incoming,skipped}=validateNotes(decoded);
      // Merge exact duplicates only, then validate before committing the local log.
      const key=n=>JSON.stringify([n.id,n.disposition,n.note,n.at,n.context??null]);
      const merged=new Map([...notes,...incoming].map(n=>[key(n),n]));
      if(merged.size>maxNotes)throw Error('Merged history exceeds the note limit.');
      notes=[...merged.values()].sort((a,b)=>a.at.localeCompare(b.at));
      text('message','Exception log replayed for the matching statement dataset. No control status changed.'+
        (skipped?' '+skipped+' ambiguous legacy control note(s) not attached; keep the original log for manual review.':''));
      redraw();
    }catch(error){text('message','Import blocked: '+error.message)}
  };
  const fileScope=()=>id('period').value==='all'?'all-months':id('period').value;
  id('workpaper').onclick=()=>{if(state&&result?.pass&&state.controlsPass!==false)try{
    save('closeguard-statement-workpaper-'+fileScope()+'.xlsx',api.workbook(sheetList()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }catch(_){text('message','Workpaper export failed. The original Studio exports remain available.')}};
  id('memo').onclick=()=>{if(state)save('closeguard-review-memo-'+fileScope()+'.html',api.documentHtml('Brokerage close · review memo',memoSections()),'text/html;charset=utf-8')};
  id('procedure').onclick=()=>{if(api)save('closeguard-month-end-procedure.html',api.documentHtml('Brokerage month-end · reusable procedure',procedures),'text/html;charset=utf-8')};
  document.addEventListener('closeguard-pdf-admitted',refresh);
  const oldRender=render, oldClear=clear;
  render=function(){oldRender();refresh()};
  clear=function(){oldClear();refresh()};
  // The legacy Reset handler was captured before wrapping clear; preserve its behavior and refresh after it.
  const onReset=$('reset').onclick;
  $('reset').onclick=function(e){onReset.call(this,e);refresh()};
  id('review-import').disabled=true;
  Promise.all([import('./controller-model.mjs'),import('./controller-exports.mjs')]).then(([model,exports])=>{
    api={...model,...exports};id('procedure').disabled=false;refresh();
  }).catch(()=>text('status','Controller tools could not initialize; original Studio remains available.'));
})();
