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
    {title:'3. Resolve exceptions and obtain independent evidence',lines:['At each exception, open the supplied page and row. Match cash to bank or counterparty records, report confirmed dates separately from inferred dates, and obtain purchase/sale and cost-basis support where relevant. Use the proposed treatment as a question for the Controller, not as policy.','Obtain a closed-period GL extract and the approved account mapping outside this application. Tie the ledger account and proposed adjustments separately. Never post or sign off solely from a statement tie.','Custodian year-to-date tax totals are source-reported only. Tax reporting and posted cash income can differ in scope; obtain the custodian tax breakdown before tying either to posted activity. These totals are not cash or GL validation.']},
    {title:'4. Archive and carry forward',lines:['Save the validated statement workpaper, memo, Studio review packet, Controller exception log, and original evidence in the authorized close folder. Keep unresolved items on the next-period checklist. Archive the GL tie and authorized sign-off separately.','Next month, confirm the opening agrees to the retained statement closing before reviewing new activity. Reimporting this month’s exception log is for exact-source replay only, not blanket approval of the next month.']},
    {title:'Pilot measurement',lines:['Time a manual close and the assisted close from obtaining the identical statement set through a reviewer-ready package. Count document handling, exceptions investigated, factual corrections, and reviewer rework. Run both on the same case; do not count a GL tie or approval the tool did not perform.']}
  ];
  let api=null, state=null, packet=null, notes=[], sourceDigest=null, excMap=new Map(), diagnostics=[];
  let controlKey=null, controlDigest=null;
  let records=[], holds=[], evidenceReady=false;
  const financial=()=>api?.buildFinancialValidation({
    sourceMode:directPdfQualification.get(original),
    sourceDisposition:typeof getTrustedFinancialDisposition==='function'?getTrustedFinancialDisposition(original):null,
    studioPass:result?.pass??null,controllerPass:state?.controlsPass??null
  })??{status:'unavailable',summary:'The financial checks are unavailable.',issues:[]};
  const ties=()=>financial().status==='pass';
  const finalAllowed=()=>ties()&&evidenceReady&&holds.length===0;
  const pdfAttempt=()=>typeof getPdfAttemptState==='function'?getPdfAttemptState():{status:'none',financialDisposition:null};
  function replacementNotice(){
    const attempt=pdfAttempt();
    if(!state||!['hold','selected','checking'].includes(attempt.status))return '';
    const months=state.periods.map(p=>p.period), scope=months.length>1?months[0]+' through '+months.at(-1):months[0];
    return (attempt.status==='hold'?'Replacement failed and was not loaded. ':'Replacement is not qualified and was not loaded. ')+
      'These outputs refer only to the previously loaded statement set ('+scope+').';
  }
  const show=v=>typeof v==='string'?v:v==null?'Not established':JSON.stringify(v);
  function assessEvidence(effective){
    records=[];holds=[];evidenceReady=false;
    if(!state||typeof cgSemanticDecisions!=='function')return;
    try{
      const rr=cgSemanticDecisions(original,effective);
      const ids=new Set(effective.map(e=>e.id));
      if(!Array.isArray(rr)||rr.length!==effective.length||new Set(rr.map(x=>x.eventId)).size!==ids.size||
          !rr.every(x=>ids.has(x.eventId)&&typeof x.policyVersion==='string'&&typeof x.version==='string'&&
            x.source&&x.classification&&x.authority?.status==='review-only'&&x.treatment?.status==='unresolved'&&
            ['supported-statement-activity','mandatory-review'].includes(x.evidence?.status)&&Array.isArray(x.evidence.reasons)))return;
      records=rr;holds=rr.filter(x=>x.evidence.status==='mandatory-review');evidenceReady=true;
    }catch(_){/* Keep the independent arithmetic, but fail closed on final exports. */}
  }
  // Claim values remain exact audit strings. A match reconciles fields within
  // the same statement; it does not qualify external evidence or authorize posting.
  const claimRows=x=>Array.isArray(x?.evidence?.claims)?x.evidence.claims:[];
  const claimField=name=>({quantity:'Share or unit count',amount:'Amount',cash:'Cash effect',
    unitPrice:'Unit price',price:'Unit price',date:'Date',period:'Statement period',
    sourceDate:'Source date',reference:'Reference',direction:'Direction',ticker:'Security identifier',
    security:'Security identifier'})[name]??show(name);
  const claimStatus=status=>({matched:'Matches structured statement',contradicted:'Conflicts with structured statement',
    unverified:'Cannot verify from the structured statement'})[status]??'Comparison not established';
  const claimValue=v=>v===null||v===undefined?'Not established':show(v);
  function verifiedClaimSpan(record,claim){
    const span=claim?.span;
    if(!span||!['description','rawEvidence'].includes(span.source)||!Number.isSafeInteger(span.start)||
        !Number.isSafeInteger(span.end)||span.start<0||span.end<=span.start||typeof span.text!=='string')return null;
    const originalText=record?.source?.[span.source];
    if(typeof originalText!=='string'||span.end>originalText.length||originalText.slice(span.start,span.end)!==span.text)return null;
    return {source:span.source==='description'?'Statement description':'Raw statement evidence',
      start:span.start,end:span.end,text:span.text};
  }
  function claimText(record,claim,audit){
    const unit=typeof claim.unit==='string'&&claim.unit.trim()?' ('+claim.unit+')':'';
    const span=verifiedClaimSpan(record,claim);
    return claimField(claim.field)+unit+' · Statement wording: '+claimValue(claim.value)+
      ' · Structured statement: '+claimValue(claim.reported)+' · '+claimStatus(claim.status)+'.'+
      (span?' Source excerpt ('+span.source+(audit?', UTF-16 positions ['+span.start+', '+span.end+')':'')+'): “'+span.text+'”.':'');
  }
  function claimLines(record,audit=false){
    const claims=claimRows(record);
    return claims.length?['Wording checked against structured fields in the same statement (not independent evidence):',
      ...claims.map(c=>claimText(record,c,audit))]:[];
  }
  function holdException(x){
    const loc=x.source.locator??{};
    const ruleText={'one-match':'One interpretation matched','no-match':'No interpretation matched','conflicting-matches':'Several interpretations matched'}[x.classification.ruleState]??'No accepted interpretation';
    return {id:'semantic-hold:'+x.period+':'+x.eventId,period:x.period,eventId:x.eventId,
      kind:'semantic-hold',status:'Required evidence hold remains open',blocking:true,semantic:true,
      fact:'Source: '+show(x.source.description)+' · Source category: '+show(x.source.category),
      inference:'Category suggestion (not evidence): '+(x.classification.suggestion??'None; review required')+' · '+ruleText,
      proposedTreatment:'Unresolved. No approved treatment or GL verification.',
      question:x.evidence.reasons.map(r=>r.request).join(' '),
      nextStep:'Obtain and verify the requested evidence through the accountable reviewer. A local note cannot clear this hold.',
      details:x.evidence.reasons.map(r=>r.detail),
      claimLines:claimLines(x),claimAuditLines:claimLines(x,true),
      evidence:[{source:show(x.source.provenance),page:loc.page??null,row:loc.row??loc.sourceRow??null,
         hash:loc.rowSha256??loc.rowHash??loc.hash??null,text:typeof x.source.rawEvidence==='string'?x.source.rawEvidence:null}],
      authority:'Review only. No ledger verification, authorization to post, or close approval.'};
  }
  const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
  const legacyDiagnostic=id=>/^control:/.test(id);
  const contextBound=id=>/^(semantic-hold|control-v2|statement-control|validation-not-cleared|incomplete-activity|continuity):/.test(id);
  const noteApplies=(n,e)=>n.id===e?.id&&(e.blocking?!!controlDigest&&n.context===controlDigest:n.context==null);
  const fmt=x=>x==null?'Not established':x;
  const str=x=>x==null?'':String(x);
  const titleCase=x=>str(x).replaceAll('_',' ');
  const text=(name,value)=>{id(name).textContent=value};
  const sourceCoverage=()=>typeof getTrustedSourceCoverage==='function'?getTrustedSourceCoverage(original):null;
  const controlEvidence=periods=>api.buildSupplementalEvidence(sourceCoverage(),new Set(periods.map(p=>p.period)));
  const financialObservations=()=>typeof getTrustedFinancialObservations==='function'?getTrustedFinancialObservations(original):null;
  const observationRows=periods=>api.buildFinancialObservationRows(financialObservations(),new Set(periods.map(p=>p.period)));
  const observationLabel=x=>({'absent':'Not printed','unreported':'Dash; amount not reported','reported-zero':'Zero explicitly reported','reported-value':'Amount reported'})[x]??x;
  const observationColumn=x=>x==='period'?'Current period':'Year to date';
  const observationBasis=x=>x===null?'Not established':
    x.state==='independently-established-zero'?'Zero established from other statement evidence':'Established from other statement evidence';
  const locText=(x,loc)=>'PDF '+x.inputIndex+', page '+loc.page+', extracted row '+loc.row;
  const sourceLocation=x=>'PDF '+x.inputIndex+', page '+x.page+', extracted row '+x.row;
  const controlLabel=x=>{
    const [prefix,...rest]=x.scope.replace(/^primary:/,'').split(':');
    return ((/^(?:page\d+|activity|holdings)$/.test(prefix)&&rest.length?rest.join(':'):x.scope)
      .replace(/^[a-z]/,c=>c.toUpperCase()))+(x.subject?' · '+x.subject.replaceAll('-',' '):'');
  };
  const modeLabel=v=>({'signed':'Signed comparison','exact-signed':'Signed comparison',
    'explicit-signed':'Compared using the printed sign','implicit-signed':'Compared as a signed change',
    'documented-unsigned-headline-magnitude':'Magnitude only (statement headline, no sign printed)',
    'closing-from-activity':'Closing balance from the monthly activity roll-forward',
    'same-endpoint-as-reconciled-close':'Same endpoint as the reconciled monthly close',
    'current-period-opening-reported':'Opening balance as printed; prior close not available',
    'opening-from-holdings-and-activity':'Opening inferred from ending holdings less supported activity',
    'previous-period-close':'Compared with the preceding loaded close',
    'same-january-opening':'January year-opening compared with reconstructed January opening',
    'calendar-year-opening-anchor':'Compared with the loaded January opening',
    'calendar-year-opening-reported-only':'January opening not available in the loaded statements',
    'calendar-year-opening-consistent-reported-only':'Printed year-openings agree; the January opening is not verified',
    'reported-charges-scope-not-established':'Charges reported, but the supporting charge scope was not established',
    'reported-holdings-estimate-components':'Estimate ties to reported holdings estimates',
    'current-period-underlying-activity':'Compared with this period’s supported activity',
    'complete-year-to-date-activity':'Compared with supported activity from January',
    'sale-proceeds-less-reported-basis':'Sale proceeds less reported basis, not an external tax check',
    'year-to-date-history-not-yet-verified':'Earlier year-to-date history is not established',
    'reported-only-document-constraints-consistent':'Fits stated relationships; amount not independently established',
    'historical-balance-reported-only-movement-checked':'Movement checked; earlier year-to-date balance not established',
    'forecast-row-components':'Estimate row ties to displayed components',
    'forecast-column-components':'Estimate totals tie to displayed months',
    'magnitude':'Documented magnitude only','magnitude-only':'Documented magnitude only','exact':'Exact comparison'})[v]??v;
  const valueWithUnit=(value,unit)=>api.exactControlDisplay(value,unit).filter(Boolean).join(' ');
  const verificationLabel=x=>({'matched':'Matches the stated comparison basis','reported-only':'Reported only; not verified','internally-reconciled-estimate':'Estimate ties internally; not posted activity'})[x]??titleCase(x);
  const supplementPanel=el('section',''), supplementTitle=el('h3','Supplemental statement checks');
  const supplementHelp=el('p','These checks show which primary and supplemental balances were compared with activity or a period boundary, which are reported only, and which tie within an estimate. Estimates are not posted activity. The workpaper, review memo and review backup retain the details; CSV is a summary. No ledger verification or approval is implied.');
  const supplementTable=el('div','');
  supplementPanel.hidden=true;
  supplementTitle.id='cg-close-supplement-title';
  supplementTable.id='cg-close-supplement';
  supplementTable.className='table';
  supplementTable.tabIndex=0;
  supplementTable.setAttribute('role','region');
  supplementTable.setAttribute('aria-labelledby',supplementTitle.id);
  const observationDetails=el('details',''), observationTitle=el('summary','Printed amounts and missing figures'), observationGrid=el('div','');
  observationGrid.id='cg-financial-observations-table';
  observationGrid.className='table';observationGrid.tabIndex=0;
  observationGrid.setAttribute('role','region');
  observationGrid.setAttribute('aria-label','Financial observations table');
  observationDetails.append(observationTitle,el('p','A dash is not a printed zero. Amounts established from other statement evidence are shown separately. Neither column is independent ledger verification.'),observationGrid);
  supplementPanel.append(supplementTitle,supplementHelp,supplementTable,observationDetails);
  $('cg-financial-content').append(supplementPanel);
  let shownCoverage=null, shownScope=null;
  function renderSupplemental(periods){
    const coverage=sourceCoverage(), scope=id('period').value;
    if(coverage===shownCoverage&&shownScope===scope)return;
    shownCoverage=coverage;shownScope=scope;
    const rows=coverage&&periods.length?controlEvidence(periods):[], observations=observationRows(periods);
    supplementPanel.hidden=!rows.length&&!observations.length;
    observationDetails.hidden=!observations.length;
    if(rows.length)table(supplementTable.id,['Period','Statement check','Reported','Expected','Result and basis','Source location','Source excerpt'],
       rows.map(x=>[x.period,controlLabel(x),valueWithUnit(x.observed,x.unit),valueWithUnit(x.expected,x.unit),
         [verificationLabel(x.disposition),modeLabel(x.mode)].filter(Boolean).join(' · '),
         sourceLocation(x),x.excerpt]));
    else supplementTable.replaceChildren();
    if(observations.length)table(observationGrid.id,['Period','Financial control','Column','Source reports','Printed amount (USD)','Established amount (USD)','Evidence status','Source locations'],
      observations.map(x=>[x.period,x.field,observationColumn(x.column),observationLabel(x.state),x.sourceValue,
        x.established?.value,observationBasis(x.established),x.locations.map(loc=>locText(x,loc)).join('; ')]));
    else observationGrid.replaceChildren();
  }

  function option(value,label){const n=el('option',label);n.value=value;return n}
  function selectedPeriods(){return !state?[]:state.periods.filter(p=>id('period').value==='all'||p.period===id('period').value)}
  function evidenceText(e){
    const at=[e.source,e.page!=null?'p. '+e.page:null,e.row!=null?'row '+e.row:null].filter(Boolean).join(', ');
    return [at, e.hash?'SHA-256 '+e.hash:null,e.text].filter(Boolean).join(' · ');
  }
  function visibleExceptions(){const period=id('period').value;return [...excMap.values()].filter(e=>e.semantic||e.period==null||period==='all'||period===e.period)}
  function summarizeException(e,audit=false){return [e.fact,e.inference?'Inference: '+e.inference:'',e.proposedTreatment?'Proposed treatment: '+e.proposedTreatment:'',e.question?'Question: '+e.question:'',e.nextStep?'Next action: '+e.nextStep:'',...(e.details||[]).map(x=>'Evidence needed: '+x),...((audit?e.claimAuditLines:e.claimLines)||[]),e.authority?'Authority: '+e.authority:'',...(e.evidence||[]).map(evidenceText)].filter(Boolean)}
  const queueNode=$('cg-work-queue'), briefNode=$('cg-period-brief');
  let queueRenderedKey='';
  function queueText(e){
    const row=original?.events?.find(x=>x.id===e.eventId);
    const lead=row?row.description+(row.amount?' · USD '+row.amount:''):e.fact||titleCase(e.kind);
    return {lead:lead.slice(0,155),next:(e.question||e.nextStep||'Inspect the source and record the next action.').slice(0,220)};
  }
  function renderExceptionQueue(ex){
    if(!queueNode)return;
    const queue=[...ex].sort((a,b)=>Number(!!b.blocking)-Number(!!a.blocking));
    const facts=queue.map(e=>[e.id,e.blocking,e.period,e.evidence?.[0]?.page,queueText(e)]);
    const key=JSON.stringify(facts);if(key===queueRenderedKey)return;
    queueRenderedKey=key;queueNode.replaceChildren();
    if(!queue.length){queueNode.append(el('p','No exception items were identified in the selected scope. This is not approval.'));return;}
    const u=el('ul','');u.className='cg-queue-list';
    facts.slice(0,20).forEach(([key,hold,month,page,copy])=>{
      const item=el('li',''),p=el('span',hold?'Required hold':'Check or note'),b=el('button','');
      const detail=el('small',[month,page?'PDF page '+page:null,copy.next].filter(Boolean).join(' · '));
      p.className='cg-priority';b.type='button';b.append(el('strong',copy.lead),detail);
      b.addEventListener('click',()=>{id('exceptions').value=key;showException();const target=id('exception');target.tabIndex=-1;target.focus();});
      item.append(p,b);u.append(item);
    });queueNode.append(u);
    if(queue.length>20)queueNode.append(el('p','First 20 of '+queue.length+' items are shown. Use the full exception selector to inspect the rest.'));
  }
  function renderPeriodBrief(periods){
    if(!briefNode)return;briefNode.replaceChildren();
    if(!periods.length)return;
    const f=financial(), last=periods.at(-1);
    const range=periods.length===1?last.period:periods[0].period+' through '+last.period;
    const docs=typeof getTrustedPdfIdentity==='function'?getTrustedPdfIdentity(original)?.documents??[]:[];
    const account=docs.some(x=>x.documentSha256==='73f98dc4fac1317c0be9f700cc5551daab2a0f0e53a0b920f66e84a557febab4')
      ?'Practice brokerage account':docs.some(x=>x.accountIdentityStatus==='masked-source-token')?'Statement account marker checked':'Account identity not independently established';
    const fields=[
      ['Opening'+(periods.length>1?' · first shown':''),fmt(periods[0].report.opening)],
      ['Reported close'+(periods.length>1?' · last shown':''),fmt(last.report.closing)],
      ['Calculated close'+(periods.length>1?' · last shown':''),fmt(last.report.calculated)]
    ];
    for(const [label,value] of fields){const card=el('article','');card.append(el('span',label+' (USD)'),el('strong',value));briefNode.append(card);}
    briefNode.append(el('p',range+' · '+account+' · '+state.sourceKind+' · Last shown statement variance: '+fmt(last.report.variance)+' USD. '+(f.status==='pass'?'Statement controls tie only.':'Statement controls are not cleared.')+' '+(holds.length?holds.length+' required evidence hold(s).':'No required evidence holds reported in the loaded set.')+' No posting or sign-off.'));
  }
  function setSelectable(){
    const list=id('exceptions'), prior=list.value, ex=visibleExceptions();
    list.replaceChildren(option('','Select an exception'),...ex.map(e=>option(e.id,(e.period?e.period+' · ':'')+queueText(e).lead)));
    if (ex.some(e=>e.id===prior)) list.value=prior;
    renderExceptionQueue(ex);showException();
  }
  function showException(){
    const e=excMap.get(id('exceptions').value), node=id('exception');
    id('record').disabled=!e||(e.blocking&&!controlDigest);
    node.replaceChildren();
    if(!e)return;
    const last=notes.filter(n=>noteApplies(n,e)).at(-1);
    node.append(el('p','Status: '+(e.semantic?e.status+(last?' · '+disposition[last.disposition]+' (note only)':''):last?disposition[last.disposition]+' (local note only)':e.status||'Open')));
    if(e.evidence?.length){
      node.append(el('h4','Source evidence'));
      for(const src of e.evidence){
        const loc=[src.source,src.page!=null?'Page '+src.page:null,src.row!=null?'Row '+src.row:null].filter(Boolean).join(' · ');
        if(loc)node.append(el('p',loc));
        if(src.text)node.append(el('blockquote',src.text));
      }
    }
    summarizeException({...e,evidence:[]}).forEach(line=>node.append(el('p',line)));
  }
  function renderNotes(){
    const selected=id('period').value, inScope=n=>selected==='all'||excMap.get(n.id)?.period==null||excMap.get(n.id)?.period===selected;
    const rows=notes.filter(inScope);
    if(!rows.length)id('history').replaceChildren();
    else table('cg-close-history',['Recorded (UTC)','Exception','Disposition','Applies in this review','Evidence / next action'],rows.map(n=>[n.at,n.id,disposition[n.disposition],noteApplies(n,excMap.get(n.id))?'Current evidence':'Archived; different review state',n.note]));
    id('review-export').disabled=(!notes.length&&!holds.length)||!sourceDigest;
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
    const categories=effectiveEvents.map(e=>[e.id,e.category]).sort(([a],[b])=>a<b?-1:a>b?1:0);
    const key=excMap.size&&[...excMap.values()].some(e=>e.blocking)?JSON.stringify(holds.length?
      [categories,holds.map(x=>[x.eventId,x.policyVersion,x.evidence.context,x.evidence.reasons,claimRows(x)])]:categories):null;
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
    const periods=selectedPeriods(), f=financial(), financialLabel={
      pass:'tied',hold:'blocked','unverified-source':'unverified',unavailable:'unavailable'
    };
    id('status').dataset.financial=financialLabel[f.status];
    id('status').dataset.financialBasis=f.basis??'';
    id('status').dataset.semantic=!evidenceReady?'unavailable':holds.length?'held':'ready';
    id('status').dataset.holds=String(holds.length);
    const extras=visibleExceptions();
    const remaining=extras.filter(e=>!notes.some(n=>noteApplies(n,e))).length;
    text('status',f.summary+' '+(f.status!=='pass'?'Final Excel and CSV exports are blocked. ':'')+
      (!evidenceReady?'Evidence assessment unavailable. Final exports blocked. ':holds.length?holds.length+' required evidence hold(s) across all loaded months. Final exports blocked. ':'')+
      state.sourceKind+'. '+periods.length+' of '+state.periods.length+' loaded month(s) shown. '+extras.length+' review item(s), '+remaining+' without a local note. GL and approval not verified.');
  }
  function redraw(){
    $('csv').disabled=!finalAllowed();
    if(!api)return;
    if(!state){
      id('status').dataset.financial=id('status').dataset.financialBasis=id('status').dataset.semantic='';
      id('status').dataset.holds='0';
      text('status','No statement loaded. Import PDFs or run the synthetic PDF example.');
      id('summary').replaceChildren();renderSupplemental([]);renderPeriodBrief([]);
      id('workpaper').disabled=id('memo').disabled=true;
      setSelectable();
      renderNotes();
      return;
    }
    const periods=selectedPeriods();
    setCloseStatus();renderSupplemental(periods);renderPeriodBrief(periods);
    table('cg-close-summary',['Period',...fields.map(x=>x[1])],periods.map(p=>[p.period,...fields.map(([key])=>fmt(p.report[key]))]));
    id('workpaper').disabled=!finalAllowed();id('memo').disabled=false;id('procedure').disabled=false;
    setSelectable();renderNotes();
  }
  function refresh(){
    if(!api)return;
    const same=packet===original;
    const before=id('period').value;
    if(!same){
      packet=original;notes=[];sourceDigest=null;controlKey=null;controlDigest=null;id('note').value='';id('review-import').value='';
      technical.hidden=true;technical.open=false;technicalText.textContent='';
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
      assessEvidence(effectiveEvents);
      if(selected)drawSelection();
      addDiagnostics();
      excMap=new Map([...holds.map(holdException),...(state?.exceptions||[]),...diagnostics].map(e=>[e.id,e]));
      updateControlContext(effectiveEvents);
      id('period').replaceChildren(option('all','All loaded months'),...(state?.periods||[]).map(p=>option(p.period,p.period)));
      if(same&&state?.periods.some(p=>p.period===before))id('period').value=before;
      redraw();
    }catch(_){
      state=null;records=[];holds=[];evidenceReady=false;excMap=new Map();controlKey=null;controlDigest=null;redraw();
      text('status','Controller workpaper could not be generated. Final Excel and CSV exports are blocked; the raw backup remains available.');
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
    const native=observationRows([p]).filter(x=>x.family==='primary');
    if(native.length){
      for(const x of native)rows.push([observationColumn(x.column)+' · '+observationLabel(x.state),x.field,moneyCell(x.sourceValue)]);
      for(const section of ['categories','gross'])for(const [name,value] of Object.entries(c[section]||{}))
        rows.push(['Activity-derived '+section,name,moneyCell(value)]);
    }else for(const section of ['categories','monthly','ytd','gross'])for(const [name,value] of Object.entries(c[section]||{}))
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
      {name:'Review cover',rows:[
        ['Month-end statement workpaper','Reporting scope or finding'],
        ['Account scope',state.sourceKind],['Currency','USD'],
        ['Periods included',periods.map(p=>p.period).join(', ')],
        ['Source PDFs',periods.map(p=>sourceByPeriod.get(p.period)?.sourceName??'Not established').join(' | ')],
        ['Financial disposition',financial().summary],
        ['Required evidence holds, loaded set',holds.length],
        ['Review items in scope',exceptions.length],
        ['Actions','See Exceptions, Review log and Financial source fields.'],
        ['Independent GL status','Not substantiated by this statement workbook. Optional practice cash comparison is a separate exhibit.'],
        ['Preparation basis','Exact fixed-point calculations are recorded as values. They are not editable spreadsheet formulas.'],
        ['Approval authority','Review only. No authorization to post, change accounting policy, or approve this close.']
      ]},
      {name:'Rollforward',rows:[['Statement-only workpaper. No GL substantiation, posting or approval.'],[state.sourceKind+'. USD; signed movements. Internal sweeps excluded from external activity.'],[financial().summary],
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
    sheets.push({name:'Evidence decisions',rows:[
      ['Period','Event ID','Record version','Policy version','Source category','Source description','Source locator','Source provenance','Category suggestion (not evidence)','Rule state','Evidence status','Treatment status','Authority status'],
      ...records.filter(x=>periodSet.has(x.period)).map(x=>[x.period,x.eventId,x.version,x.policyVersion,x.source.category,x.source.description,
       show(x.source.locator),show(x.source.provenance),x.classification.suggestion,x.classification.ruleState,x.evidence.status,x.treatment.status,x.authority.status])
    ]});
    const wordChecks=records.filter(x=>periodSet.has(x.period)).flatMap(x=>claimRows(x).map(c=>{
      const span=verifiedClaimSpan(x,c);
      return [x.period,x.eventId,x.policyVersion,claimField(c.field),c.unit??null,
        claimValue(c.value),claimValue(c.reported),claimStatus(c.status),span?.source,span?.start,span?.end,span?.text,
        'Same statement only; no independent verification, accounting treatment or authority.'];
    }));
    if(wordChecks.length)sheets.push({name:'Statement wording checks',rows:[
      ['Period','Event ID','Policy version','Field','Unit','Statement wording','Structured statement','Comparison',
       'Excerpt source','UTF-16 start (inclusive)','UTF-16 end (exclusive)','Exact source excerpt','Review scope'],
      ...wordChecks
    ]});
    const coverage=sourceCoverage(), supplemental=controlEvidence(periods);
    if(supplemental.length)sheets.push({name:'Supplemental checks',rows:[
     ['Period','Document number','Page','Extracted row','Check scope','Subject','Observed value','Expected value','Unit','Comparison basis','Disposition',
      'Span start (UTF-16 inclusive)','Span end (UTF-16 exclusive)','Source excerpt','Source document SHA-256','Source row SHA-256'],
     ...supplemental.map(x=>{
       const [observed,unit]=api.exactControlDisplay(x.observed,x.unit),[expected]=api.exactControlDisplay(x.expected,x.unit);
       return [x.period,x.inputIndex,x.page,x.row,x.scope,x.subject,observed,expected,unit,modeLabel(x.mode),x.disposition,
         x.start,x.end,x.excerpt,x.documentSha256,x.rowSha256];
     })
    ]});
    if(coverage){
      const sourceCells=[];
      for(const doc of coverage.documents)if(periodSet.has(doc.period))for(const page of doc.pages)for(const row of page.rows)
        for(const cell of row.cells??[])sourceCells.push([doc.period,doc.inputIndex,page.page,row.row,row.role,cell.role,cell.unit,cell.scope,
          cell.disposition,cell.span.start,cell.span.end,cell.raw,doc.documentSha256,row.rowSha256]);
      if(sourceCells.length)sheets.push({name:'Financial source fields',rows:[
        ['Period','Document number','Page','Extracted row','Row type','Field','Unit','Scope','Verification disposition',
         'Span start (UTF-16 inclusive)','Span end (UTF-16 exclusive)','Exact source excerpt','Source document SHA-256','Source row SHA-256'],
        ...sourceCells
      ]});
    }
    const observations=observationRows(periods);
    if(observations.length)sheets.push({name:'Financial observations',rows:[
      ['Period','Document number','Family','Control','Column','Source reports','Source value (USD)','Established value (USD)','Establishment from supplied statement','Page','Extracted row','Span start (UTF-16 inclusive)','Span end (UTF-16 exclusive)','Exact source excerpt','Source document SHA-256','Source row SHA-256'],
      ...observations.flatMap(x=>(x.locations.length?x.locations:[null]).map(l=>[x.period,x.inputIndex,x.family,x.field,observationColumn(x.column),observationLabel(l?.state??x.state),
        l?.state==='unreported'?null:moneyCell(x.sourceValue),moneyCell(x.established?.value),observationBasis(x.established),
        l?.page,l?.row,l?.span.start,l?.span.end,l?.raw,x.documentSha256,l?.rowSha256]))
    ]});
    if(comparisons.length)sheets.splice(5,0,{name:'Control comparison',rows:[['Period','Control','Calculated USD','Reported USD','Variance USD','Basis / limitation'],...comparisons]});
    if(ytd.length)sheets.push({name:'YTD checks',rows:[['Period','Control','Reported month USD','YTD movement USD','Variance USD'],...ytd]});
    if(gross.length)sheets.push({name:'Signed gross detail',rows:[['Period','Movement type','Signed detail USD'],...gross]});
    return sheets;
  }
  function memoSections(){
    const f=financial(),tied=f.status==='pass';
    const periods=selectedPeriods(), ex=visibleExceptions();
    const lines=periods.map(p=>p.period+': reported USD '+fmt(p.report.closing)+'; calculated USD '+fmt(p.report.calculated)+'; variance USD '+fmt(p.report.variance)+'.');
    const priority=['control failure','statement-control','validation-not-cleared','incomplete-activity','continuity','settlement-date','signed-adjustment','security-treatment','large-account-transfer','large-cash-movement','opening-evidence','classification-evidence'];
    const rank=e=>{const i=priority.indexOf(e.kind);return i<0?priority.length:i};
    const substantial=ex.filter(e=>!e.semantic&&(e.period!=null||e.kind==='control failure')).sort((a,b)=>rank(a)-rank(b));
    const firstOfKind=substantial.filter((e,i)=>substantial.findIndex(x=>x.kind===e.kind)===i);
    const highlights=[...firstOfKind,...substantial.filter(e=>!firstOfKind.includes(e))].slice(0,6);
    const analysisLines=periods.map(p=>{const r=p.report;return p.period+': interest USD '+fmt(r.interest)+'; dividends USD '+fmt(r.dividends)+'; signed fees USD '+fmt(r.fees)+'; market movement USD '+fmt(r.market)+'; signed net cash effect of internal sweeps USD '+fmt(r.sweeps)+'. Sweeps stay within the brokerage account.'});
    const decision=!tied?'DRAFT – '+f.summary+' Do not release as a validated schedule.':
      !evidenceReady?'DRAFT – statement controls tie, but evidence checks are unavailable. Final Excel and CSV are blocked.':
      holds.length?'DRAFT – statement controls tie, but required evidence holds block final Excel and CSV.':
      'Statement controls tie for the loaded set; Controller review and independent GL reconciliation remain open.';
    const supplemental=controlEvidence(periods);
    const observations=observationRows(periods).filter(x=>x.state==='unreported'||x.state==='absent'||
      x.state==='reported-zero'&&x.column==='year-to-date'&&!x.established);
    const attempt=pdfAttempt(), notice=replacementNotice();
    const sections=[{title:'Decision needed',lines:[decision,...(tied?[f.summary]:[]),state.sourceKind+'.','Source set: '+periods.length+' displayed month(s) of '+state.periods.length+' loaded; confirm expected dates and account separately.',...lines]},
      ...(notice?[{title:'Replacement not loaded',lines:[notice,...(attempt.financialDisposition?.status==='hold'?attempt.financialDisposition.issues:[])]}]:[]),
      ...(f.issues.length?[{title:'Unresolved financial controls',lines:f.issues}]:[]),
      ...(holds.length?[{title:'Required evidence holds · all loaded months',lines:[
        'Notes do not clear a hold. Do not assert treatment, post, sign off, or claim a ledger tie.',
        ...holds.flatMap(x=>{const e=holdException(x);return [
          x.period+' · '+x.eventId+' · policy '+x.policyVersion+' · record '+x.version,...summarizeException(e,true),
          ...notes.filter(n=>noteApplies(n,e)).slice(-1).map(n=>'Local note (not clearance): '+n.note)
        ];})
      ]}]:[]),
      ...(supplemental.length?[{title:'Supplemental statement checks',lines:[
        'These are comparisons within the loaded statement, not independent validation or approval.',
        ...supplemental.map(x=>x.period+' · '+controlLabel(x)+' · reported '+valueWithUnit(x.observed,x.unit)+
          ' · expected '+valueWithUnit(x.expected,x.unit)+' · '+verificationLabel(x.disposition)+(x.mode?' · '+modeLabel(x.mode):'')+
          ' · '+sourceLocation(x)+' · source text “'+x.excerpt+'”.')
      ]}]:[]),
      ...(observations.length?[{title:'Missing figures and expressly stated historical zeros',lines:[
        'A dash does not state zero. Values established from other statement evidence are not independently verified ledger amounts.',
        ...observations.map(x=>x.period+' · '+x.field+' · '+observationColumn(x.column)+': '+observationLabel(x.state)+
          (x.sourceValue===null?'':'; printed '+x.sourceValue+' USD')+
          (x.established?'; '+observationBasis(x.established)+' ('+x.established.value+' USD)':'')+
          (x.locations.length?' · '+x.locations.map(loc=>locText(x,loc)+' “'+loc.raw+'”').join('; '):'')+'.')
      ]}]:[]),
      {title:'What drove movement',lines:analysisLines},
      {title:'Unusual activity and exceptions',lines:[substantial.length?substantial.length+' flagged evidence or control item(s); '+highlights.length+' highlighted below. Detailed rows and annotations are in the workpaper when controls allow export.':'No transaction-level anomalies highlighted by these rules. This does not replace review.']},
      ...highlights.map(e=>({title:(e.period||'Cross-period')+' · '+titleCase(e.kind),lines:[e.fact,e.inference?'Inference: '+e.inference:'',e.proposedTreatment?'Proposed treatment: '+e.proposedTreatment:'',e.question?'Ask: '+e.question:'', e.nextStep?'Next: '+e.nextStep:'', ...(e.evidence||[]).filter(v=>v.page!=null).slice(0,3).map(v=>'Source: '+v.source+' · page '+v.page+(v.row==null?'':', row '+v.row)+'.'),...(notes.filter(n=>noteApplies(n,e)).slice(-1).map(n=>'Local note ('+disposition[n.disposition]+'): '+n.note))].filter(Boolean)})),
      {title:'Open close requirements',lines:[...ex.filter(e=>e.period==null&&e.kind!=='control failure').slice(0,12).map(e=>[e.fact,e.question,e.nextStep].filter(Boolean).join(' ')),'Custodian year-to-date tax totals are source-reported only, not cash or GL validation. Obtain the custodian tax breakdown before tying them to posted activity.','Obtain authorized GL, prior-close and supporting evidence where applicable. No client policy, GL, journal posting, or approval is represented.']}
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
    id('note').value='';text('message','Local disposition recorded. Financial checks and required evidence holds are unchanged.');
    redraw();
  };
  id('review-export').onclick=()=>{if(sourceDigest&&(notes.length||holds.length))saveJSON('closeguard-controller-review.json',{format,sourceDigest,notes,semanticReview:semanticBundle()})};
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
  id('workpaper').onclick=()=>{if(finalAllowed())try{
    save('closeguard-statement-workpaper-'+fileScope()+'.xlsx',api.workbook(sheetList()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }catch(_){text('message','Workpaper export failed. The original Studio exports remain available.')}};
  function semanticBundle(){
    return {format:'closeguard-statement-semantics-v1',scope:'Computed review records; never authority or hold clearance on re-import.',
      financialStatus:financial().status==='pass'?'tied':financial().status,evidenceStatus:!evidenceReady?'unavailable':holds.length?'mandatory-review':'supported-statement-activity',
      finalExportsAllowed:finalAllowed(),records};
  }
  $('csv').onclick=()=>{
    if(!finalAllowed())return;
    try{
      const selected=new Set(selectedPeriods().map(p=>p.period)), basis=financial().basis;
      const prefix=basis==='synthetic-pdf'?'closeguard-synthetic-schedule-':'closeguard-statement-schedule-';
      save(prefix+fileScope()+'.csv',api.statementScheduleCsv(result.results.filter(r=>selected.has(r.period)),basis),'text/csv;charset=utf-8');
    }catch(_){text('message','CSV export failed. The review backup remains available.');}
  };
  $('csv').disabled=true;
  $('export').onclick=()=>{
    if(!result||!api)return;
    const backup=api.reviewBackupJson({format:'closeguard-review-v2',
      release:RELEASE,model:MODEL_VERSION,rules:RULE_VERSION,scope:'Local statement review only; no external approval',
      original,history,computed:{results:result.results,errors:result.errors,notes:result.notes,
        reversalCandidates:result.reversalCandidates,proposals:result.all.map(x=>({id:x.id,ml:x.ml,rule:x.rule,hybrid:x.hybrid,flags:x.reasons,localReview:latest.has(x.id)})),
        financialDisposition:financial(),financialObservations:financialObservations(),
        compatibilityProjectionNote:'Original monthly and year-to-date numeric maps support engine replay only. Use qualified financialObservations for what the source actually reports. Reload the PDF after replay.',
        rejectedPdfReplacement:pdfAttempt().status==='hold'&&pdfAttempt().kind!=='mapped-json'?pdfAttempt().financialDisposition:null,
        rejectedMappedJsonReplacement:pdfAttempt().status==='hold'&&pdfAttempt().kind==='mapped-json'?pdfAttempt().financialDisposition:null,
        semanticReview:semanticBundle(),pdfSourceCoverage:sourceCoverage()}});
    save(backup.replayable?'closeguard-review-v2.json':'closeguard-review-v2-archive-only.json',backup.text,'application/json');
    if(!backup.replayable)text('message','The backup was saved for archive only: it exceeds the 5 MB replay limit. Retain the original PDFs.');
    else if(backup.sidecarOmitted)text('message','The backup can be reopened, but supplemental PDF evidence was left out to meet the replay limit. Retain the memo and original PDFs.');
  };
  id('memo').onclick=()=>{if(state)save((finalAllowed()?'closeguard-review-memo-':'closeguard-draft-review-memo-')+fileScope()+'.html',
    api.documentHtml(finalAllowed()?'Brokerage close · review memo':'Brokerage close · DRAFT review memo',memoSections()),'text/html;charset=utf-8')};
  id('procedure').onclick=()=>{if(api)save('closeguard-month-end-procedure.html',api.documentHtml('Brokerage month-end · reusable procedure',procedures),'text/html;charset=utf-8')};
  const legacySelection=drawSelection;
  const technical=document.createElement('details'), technicalText=document.createElement('pre');
  technical.id='cg-legacy-category-detail';
  technicalText.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';
  technical.append(el('summary','Legacy category diagnostics (not a recommendation)'),technicalText);
  $('selection').after(technical);
  technical.hidden=true;
  drawSelection=function(){
    legacySelection();
    const view=$('selection');
    const row=original?.events.find(x=>x.id===selected);
    technical.hidden=!row;
    technical.open=false;
    if(!row){technicalText.textContent='';return;}
    technicalText.textContent=view.textContent;
    const rec=records.find(x=>x.eventId===row.id);
    const loc=rec?.source?.locator;
    const current=result?.all.find(x=>x.id===row.id)?.category??row.category;
    view.textContent=[
      row.id+' · '+row.period,
      'Source wording: '+row.description,
      'Signed amount: '+row.amount+' USD · Cash effect: '+row.cash+' USD',
      'Original category: '+row.category+' · Local working category: '+current,
      'Source date: '+(row.sourceDate||'not observed')+' · Working date: '+row.date+(row.dateStatus==='observed'?'':' (not source-confirmed)'),
      (loc?'Qualified statement location: page '+loc.page+', row '+loc.row+' · row SHA-256 '+loc.rowSha256:
        'Location as supplied, not PDF-qualified: page '+show(row.page)+', row '+show(row.sourceRow)),
      typeof rec?.source?.rawEvidence==='string'&&rec.source.rawEvidence?'Source evidence text: '+rec.source.rawEvidence:'',
      ...claimLines(rec),
      ...(loc?((sourceCoverage()?.documents.find(d=>d.documentSha256===loc.documentSha256)?.pages[loc.page-1]?.rows[loc.row-1]?.cells??[])
          .filter(c=>!['context-only','recognized','semantic-gate'].includes(c.disposition))
          .map(c=>c.role.replaceAll('-',' ')+': “'+c.raw+'” ('+c.disposition.replaceAll('-',' ')+')')):[]),
      'Category suggestion: '+(rec?.classification?.suggestion??'None; review required'),
      rec?.evidence?.status==='mandatory-review'?'Required evidence hold remains open. See the corresponding item in Resolve.':
        rec?.evidence?.status==='supported-statement-activity'?'Source supports the reported statement activity only.':'Evidence checks are unavailable.',
      'Treatment unresolved. Review only; no posting or approval.'
    ].filter(Boolean).join('\n');
  };
  document.addEventListener('closeguard-pdf-admitted',refresh);
  const oldRender=render, oldClear=clear;
  render=function(){oldRender();$('csv').disabled=true;refresh()};
  clear=function(){oldClear();refresh()};
  // The legacy Reset handler was captured before wrapping clear; preserve its behavior and refresh after it.
  const onReset=$('reset').onclick;
  $('reset').onclick=function(e){onReset.call(this,e);refresh()};
  id('review-import').disabled=true;
  Promise.all([import('./controller-model.mjs'),import('./controller-exports.mjs')]).then(([model,exports])=>{
    api={...model,...exports};id('procedure').disabled=false;refresh();
  }).catch(()=>text('status','Controller tools could not initialize; original Studio remains available.'));
})();
