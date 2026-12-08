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
  let planService=null, guidedReport=null, controllerEditorial=null, selectionRevision=null, sourceEpoch=0, noteEpoch=0, liveSop=null, liveLedger=null;
  const planEvent=(mode,problem)=>document.dispatchEvent(new CustomEvent('closeguard-workplan',{detail:{mode,problem}}));
  function compilePlan(){
    if(!planService)return;
    const attempt=pdfAttempt(), f=financial();
    const trusted=typeof getTrustedPdfIdentity==='function'?getTrustedPdfIdentity(original):null;
    const identities=[...new Set((trusted?.documents??[]).filter(d=>d.accountIdentityStatus==='masked-source-token'||d.accountIdentityStatus==='synthetic-fixture').map(d=>d.accountIdentity))];
    const scope={tenant:'local-browser',account:identities.length===1?identities[0]:(trusted?'source-set:'+trusted.documents.map(x=>x.documentSha256).join(':'):'unverified'),
      currency:'USD'};
    const latestNotes=Object.fromEntries(notes.filter(n=>noteApplies(n,excMap.get(n.id))).map(n=>[n.id,n.disposition]));
    const sop=liveSop?.packet===original?liveSop.data:null, ledger=liveLedger?.packet===original?liveLedger.data:null;
    const scopeKey=JSON.stringify([sourceEpoch,noteEpoch,attempt.status,f.status,evidenceReady,controlKey,sop,ledger]);
    if(planService.isCurrentKey(scopeKey))return;
    const full=closeguardControllerPdfModel(true);
    planService.begin({loaded:!!state,intake:attempt.status,financial:f.status,evidenceReady,model:full,scope,
      engine:[RELEASE,MODEL_VERSION,RULE_VERSION],rows:full?(original?.events??[]):[],effectiveCategories:(result?.all??[]).map(e=>[e.id,e.category]),
      notes,activeNotes:latestNotes,sop,ledger,authority:{memo:Boolean(full),statementExport:finalAllowed(),
       draftWorkpaper:draftHoldsAllowed(),ledgerVerification:'not independently authenticated',closeApproval:'not authorized',posting:'prohibited'}},scopeKey);
  }
  const currentPlan=()=>planService?.get()??null;
  function noteScope(){selectionRevision=currentPlan()?.plan.revision??null;}
  function workPermission(action,target=null,details=null,revision=currentPlan()?.plan.revision){
    const d=planService?.authorize(action,target,details,revision);
    if(!d?.accepted)text('message',d?.reason??'The review plan is not current. Reopen the statement review and try again.');
    return d;
  }
  Object.defineProperty(window,'closeguardWorkPlan',{value:currentPlan,writable:false,configurable:false});
  Object.defineProperty(window,'closeguardOpenInvestigation',{value:(revision,target)=>{
    compilePlan();const p=workPermission('open-investigation',target,null,revision);
    if(p?.accepted)planService.receipt(p);
    return Boolean(p?.accepted);
  },writable:false,configurable:false});
  Object.defineProperty(window,'closeguardPlanMode',{value:()=>planService?.mode()??'preparing',writable:false,configurable:false});
  Object.defineProperty(window,'closeguardPlanDownload',{value:(type,revision,action)=>{
    compilePlan();
    const p=workPermission(action,null,null,revision);
    if(!p?.accepted)return null;
    const proof=planService.completeArtifact(type,revision,!!closeguardControllerPdfModel()&&
      (action!=='export-statement-workpaper'||finalAllowed()));
    if(proof)planService.receipt(p);
    return proof;
  },writable:false,configurable:false});
  const provide=(kind)=>(packet,data)=>{
    if(packet!==original)return;
    if(kind==='sop')liveSop={packet,data:data?structuredClone(data):null};
    else liveLedger={packet,data:data?structuredClone(data):null};
    compilePlan();
  };
  Object.defineProperty(window,'closeguardPlanSop',{value:provide('sop'),writable:false,configurable:false});
  Object.defineProperty(window,'closeguardPlanLedger',{value:provide('ledger'),writable:false,configurable:false});
  new MutationObserver(compilePlan).observe($('pdfStatus'),{attributes:true,attributeFilter:['data-intake-state']});
  const financial=()=>api?.buildFinancialValidation({
    sourceMode:directPdfQualification.get(original),
    sourceDisposition:typeof getTrustedFinancialDisposition==='function'?getTrustedFinancialDisposition(original):null,
    studioPass:result?.pass??null,controllerPass:state?.controlsPass??null
  })??{status:'unavailable',summary:'The financial checks are unavailable.',issues:[]};
  const ties=()=>financial().status==='pass';
  const finalAllowed=()=>ties()&&evidenceReady&&holds.length===0;
  const draftHoldsAllowed=()=>!!state&&['fidelity-pdf','synthetic-pdf'].includes(directPdfQualification.get(original))&&
    ties()&&evidenceReady&&holds.length>0;
  const draftHoldsButton=document.createElement('button');
  draftHoldsButton.id='cg-close-draft-workpaper';
  draftHoldsButton.type='button';
  draftHoldsButton.textContent='Download draft workpaper with open holds (.xlsx)';
  draftHoldsButton.title='Includes all loaded statement periods and all required holds. Review only.';
  draftHoldsButton.disabled=draftHoldsButton.hidden=true;
  id('workpaper').insertAdjacentElement('afterend',draftHoldsButton);
  const briefButton=document.createElement('button');
  briefButton.id='cg-close-brief';
  briefButton.type='button';
  briefButton.textContent='Download Controller brief (.html)';
  briefButton.title='Three-part executive brief for print or save as PDF; full memo remains available.';
  briefButton.disabled=briefButton.hidden=true;
  id('memo').insertAdjacentElement('beforebegin',briefButton);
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
  // Queue ordering is a reviewer aid only. It never alters exception
  // membership, source facts, evidence holds or export eligibility.
  function reviewRank(e,row,record){
    const codes=new Set(record?.evidence?.reasons?.map(r=>r.code)??[]);
    const has=(...values)=>values.some(code=>codes.has(code));
    let band=4,basis='Documentation follow-up';
    if(['control failure','statement-control','incomplete-activity','continuity','validation-not-cleared'].includes(e.kind)){
      band=0;basis='Statement completeness or control';
    }else if(has('QUANTITY_VALUE_CONFLICT','UNEXPECTED_QUANTITY')||e.kind==='security-treatment'||
      (e.semantic&&['equity_sale','noncash_transfer'].includes(row?.category))){
      band=1;basis='Security position or valuation';
    }else if(has('DIRECTION_CONFLICT','CASH_EFFECT_CONFLICT')||e.kind==='signed-adjustment'){
      band=2;basis='Signed movement or cash direction';
    }else if(has('SOURCE_UNVERIFIED','SOURCE_CONTEXT_CONFLICT','PERIOD_EVIDENCE_REQUIRED','TYPED_CLAIM_UNVERIFIED','BATCH_ACCOUNT_CONFLICT','BATCH_ACCOUNT_IDENTITY')||
      ['opening-evidence','settlement-date','statement-scope','account-identity'].includes(e.kind)){
      band=3;basis='Source, date or account completeness';
    }else if(e.blocking){basis='Other required evidence';}
    const size=typeof row?.amount==='string'&&/^-?\d+\.\d{2}$/.test(row.amount)?BigInt(row.amount.replace(/[-.]/g,'')):null;
    return {band,basis,size};
  }
  function queueText(e,row=original?.events?.find(x=>x.id===e.eventId)){
    const lead=row?row.description+(row.amount?' · USD '+row.amount:''):e.fact||titleCase(e.kind);
    return {lead:lead.slice(0,155),next:(e.question||e.nextStep||'Inspect the source and record the next action.').slice(0,220)};
  }
  function renderExceptionQueue(ex){
    if(!queueNode)return;
    const rows=new Map((original?.events??[]).map(r=>[r.id,r])), decisions=new Map(holds.map(r=>[r.eventId,r]));
    const queue=ex.map((e,index)=>({e,index,row:rows.get(e.eventId),rank:reviewRank(e,rows.get(e.eventId),decisions.get(e.eventId))})).sort((a,b)=>
      Number(!!b.e.blocking)-Number(!!a.e.blocking)||a.rank.band-b.rank.band||
      (a.rank.size===b.rank.size?0:a.rank.size===null?1:b.rank.size===null?-1:a.rank.size>b.rank.size?-1:1)||a.index-b.index);
    const facts=queue.map(({e,row,rank})=>[e.id,e.blocking,e.period,e.evidence?.[0]?.page,queueText(e,row),rank.basis]);
    const key=JSON.stringify(facts);if(key===queueRenderedKey)return;
    queueRenderedKey=key;queueNode.replaceChildren();
    if(!queue.length){queueNode.append(el('p','No exception items were identified in the selected scope. This is not approval.'));return;}
    const order=el('p','Queue order: required holds first; then control/completeness, security positions, signed movements, and other evidence. Larger absolute statement amounts come first within a group. This is not accounting materiality.');
    order.className='cg-help';queueNode.append(order);
    const u=el('ul','');u.className='cg-queue-list';
    facts.slice(0,20).forEach(([key,hold,month,page,copy,basis])=>{
      const item=el('li',''),p=el('span',hold?'Required hold':'Check or note'),b=el('button','');
      const detail=el('small',[basis,month,page?'PDF page '+page:null,copy.next].filter(Boolean).join(' · '));
      p.className='cg-priority';b.type='button';b.dataset.exceptionId=key;b.dataset.priorityBasis=basis;b.dataset.nextAction=copy.next;b.append(el('strong',copy.lead),detail);
      b.addEventListener('click',()=>{id('exceptions').value=key;noteScope();showException();const target=id('exception');target.tabIndex=-1;target.focus();});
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
    const statusLine=el('p','Status: '+(e.semantic?e.status+(last?' · '+disposition[last.disposition]+' (note only)':''):last?disposition[last.disposition]+' (local note only)':e.status||'Open'));
    statusLine.className='cw-exception-status';node.append(statusLine);
    if(e.evidence?.length){
      node.append(el('h4','Source evidence'));
      for(const src of e.evidence){
        const loc=[src.source,src.page!=null?'Page '+src.page:null,src.row!=null?'Row '+src.row:null].filter(Boolean).join(' · ');
        const evidence=el('figure','');evidence.className='cw-source-evidence';
        if(loc)evidence.append(el('figcaption',loc));
        if(src.text)evidence.append(el('blockquote',src.text));
        node.append(evidence);
      }
    }
    const details=el('details',''), detailsSummary=el('summary','Evidence details');
    details.className='cw-evidence-details';details.append(detailsSummary);
    for(const row of summarizeException({...e,evidence:[]})){
      // Keep accounting impact and the evidence request in the main flow.
      // Diagnostic inference, full claims and supporting rationale stay available.
      const deep=/^(?:Inference: |Next action: |Evidence needed: |Authority: |Wording checked against |.*Statement wording: )/.test(row);
      (deep?details:node).append(el('p',row));
    }
    if(details.childElementCount>1)node.append(details);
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
      controlDigest=value;showException();renderNotes();setCloseStatus();compilePlan();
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
    draftHoldsButton.disabled=draftHoldsButton.hidden=!draftHoldsAllowed();
    briefButton.disabled=briefButton.hidden=!(state&&['fidelity-pdf','synthetic-pdf'].includes(directPdfQualification.get(original)));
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
      sourceEpoch++;selectionRevision=null;liveSop=liveLedger=null;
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
      redraw();compilePlan();
    }catch(_){
      state=null;records=[];holds=[];evidenceReady=false;excMap=new Map();controlKey=null;controlDigest=null;redraw();compilePlan();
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
  function sheetList(draft=false){
    const unit=currentPlan();if(!unit?.plan)throw Error('The prepared work plan is not available.');
    const plan=unit.plan, workLog=globalThis.closeguardInvestigationActions?.get(plan)??null;
    const guidance=guidedReport?.(unit,workLog);
    const periods=draft?state.periods:selectedPeriods(), exceptions=draft?[...excMap.values()]:visibleExceptions(), periodSet=new Set(periods.map(p=>p.period));
    const postingLimit='Statement only. No independent GL verification, posting, or Controller approval.';
    // The decision layer consumes the same case-wide editorial plan as the
    // memo. A filtered statement workbook retains its selected-period scope.
    const editorial=periods.length===state.periods.length?controllerEditorial?.(unit,workLog):null;
    const ctl=editorial?.executive;
    const preparedBy=document.querySelector('#cg-prepared-by')?.value?.trim().slice(0,90)||null;
    const cite=r=>r.period+' / p. '+r.page+(r.row?', row '+r.row:'');
    const reportLinks=[
      ...(editorial?.topics?.length?['Controller decisions']:[]),
      ...(editorial?.approval.requests.length?['Evidence requests']:[]),
      'Resolution tracker','Rollforward','Activity',
      ...(periods.some(p=>(p.report.components||p.report.comparisons||p.comparisons||[]).length)?['Control comparison']:[]),'Source manifest'
    ];

    const inputIdentity=typeof getTrustedPdfIdentity==='function'?getTrustedPdfIdentity(original):null;
    const docKinds=new Set(inputIdentity?.documents.map(d=>d.accountIdentityStatus)??[]);
    const accountBasis=docKinds.size===1&&docKinds.has('masked-source-token')?
      'Fidelity account marker compared across the received sources; not independent account ownership verification.':
      state.sourceKind+'. Account ownership has not been independently verified.';
    const holdRows=draft?holds.map(x=>{
      const e=holdException(x);
      const latest=notes.filter(n=>noteApplies(n,e)).at(-1);
      return [e.period,e.eventId,e.status,e.fact,e.details.join(' · '),e.proposedTreatment,e.question,e.nextStep,
        e.evidence.map(evidenceText).join('\n'),latest?.note??null,x.policyVersion,x.version,null,null,null];
    }):[];
    const sourceByPeriod=new Map(original.controls.map(c=>[c.period,c]));
    const originalCat=new Map(original.events.map(e=>[e.id,e.category]));
    const activity=periods.flatMap(p=>p.events.map(e=>[p.period,e.id,e.date,e.dateStatus,e.sourceDate,e.page,e.sourceRow,e.description,originalCat.get(e.id),e.category,moneyCell(e.amount),moneyCell(e.cash),e.quantity,e.price,sourceByPeriod.get(p.period)?.sourceName,e.rowHash,(e.evidence||[]).map(evidenceText).join('\n'),e.treatment]));
    const comparisons=periods.flatMap(p=>(p.report.components||p.report.comparisons||p.comparisons||[]).map(x=>[p.period,x.label||x.name||x.key,moneyCell(x.calculated),moneyCell(x.reported),moneyCell(x.variance),x.provenance]));
    const ytd=periods.flatMap(p=>(p.source.ytdComparisons||[]).map(x=>[p.period,x.key,moneyCell(x.reportedMonthly),moneyCell(x.ytdMovement),moneyCell(x.variance)]));
    const gross=periods.flatMap(p=>Object.entries(p.report.gross||{}).map(([k,v])=>[p.period,k,moneyCell(v)]));
    const sheets=[
      {name:'Review cover',rows:[
        [draft?'DRAFT — OPEN EVIDENCE HOLDS':'Month-end statement workpaper','Reporting scope or finding'],
        ['Account scope',state.sourceKind],['Currency','USD'],
        ['Periods included',periods.map(p=>p.period).join(', ')],
        ['Source PDFs',periods.map(p=>sourceByPeriod.get(p.period)?.sourceName??'Not established').join(' | ')],
        ['Financial disposition',financial().summary],
        ...(draft?[
          ['Release status','DRAFT — OPEN EVIDENCE HOLDS. Final Excel and CSV remain blocked.'],
          ['Scope of draft','All loaded periods regardless of the on-screen period filter. Statement calculations tie; required evidence is unresolved.'],
          ['Account evidence',accountBasis],
          ...(replacementNotice()?[['Replacement not loaded',replacementNotice()]]:[]),
          ['Action required','Open Required evidence holds, obtain and independently verify each requested record with the accountable reviewer, and retain the basis for disposition. Local notes do not clear holds.'],
          ['Approval limits',postingLimit]
        ]:[]),
        ['Required evidence holds, loaded set',holds.length],
        ['Review items in scope',exceptions.length],
        ['Controller decision','Review the evidence and obtain independent support before clearing open items.'],
        ['Review route','Start at Rollforward for the statement tie; use Exceptions for questions and next actions.'],
        ['Evidence route','Use Source manifest, Financial source fields, and Statement wording checks for original wording and locators.'],
        ['Local review record','Review log is a record of notes and classification activity, not sign-off.'],
        ['Independent GL status','Not substantiated by this statement workbook. Optional practice cash comparison is a separate exhibit.'],
        ['Preparation basis','Source values and activity category totals are a fixed-point snapshot. Safe formulas recalculate selected schedule arithmetic; spreadsheet edits do not rerun the source, classification, evidence or approval controls.'],
        ['Formula boundaries','Formula results carry original validated values for readers without recalculation. Missing or excessive-precision operands retain source text or blanks; no user-entered text becomes a formula.'],
        ['Prepared by',document.getElementById('cg-prepared-by')?.value.trim()||null],['Reviewed by',null],['Reviewer date',null],['Approval reference',null],
        ['Numeric precision','USD amounts are sortable numbers where Excel can preserve the cents; values beyond its 15-digit precision remain exact text. Source excerpts are literal text.'],
        ['Approval authority','Review only. No authorization to post, change accounting policy, or approve this close.']
      ]},
      {name:'Rollforward',rows:[[draft?'DRAFT — OPEN EVIDENCE HOLDS. '+postingLimit:'Statement-only workpaper. No GL substantiation, posting or approval.'],[state.sourceKind+'. USD; signed movements. Internal sweeps excluded from external activity.'],[financial().summary+(draft?' Required evidence remains open; see Required evidence holds.':'')],
        ['Period',...fields.map(x=>x[1]),'Cash open','Cash close','Fund open','Fund close','Dividends','Interest','Other account exchanges','Noncash transfers','Internal sweeps (net cash impact)','Reported investment change','Calculated investment change','Investment variance'],
        ...periods.map(p=>[p.period,...fields.map(([key])=>moneyCell(p.report[key])),...['cashOpen','cashClose','fundOpen','fundClose','dividends','interest','exchanges','noncashTransfers','sweeps','reportedInvestment','calculatedInvestment','investmentVariance'].map(x=>moneyCell(p.report[x]))])]},
      {name:'Activity',rows:[['Period','Event ID','Activity date','Date status','Source date','Page','Row','Description','Original category','Current category','Amount USD','Cash effect USD','Quantity','Unit price','Source','Row SHA-256','Source, valuation and settlement evidence','Proposed statement treatment'],...activity]},
      {name:'Running cash',rows:[['Period','Date','Change USD','Reported balance USD','Calculated balance USD','Variance USD','Page','Source row','Opening cash input USD'],...periods.flatMap(p=>p.core.map((r,i)=>[p.period,r.date,moneyCell(r.change),moneyCell(r.balance??r.reported),moneyCell(r.calculated),moneyCell(r.variance),r.page,r.sourceRow??r.row,i===0?moneyCell(p.report.cashOpen):null]))]},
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
    if(draft)sheets.splice(2,0,{name:'Required evidence holds',rows:[['Period','Transaction ID','Disposition','Source fact','Why evidence is required','Treatment limit','Question / independent evidence needed','Reviewer next action','Source page / row / wording','Local note (not clearance)','Policy version','Record version','Reviewer / owner','Due date','Independent evidence reference'],...holdRows]});
    const checksRows=[['Period','Current total opening USD','Prior total closing USD','Total continuity variance USD','Current cash opening USD','Prior cash closing USD','Cash continuity variance USD','Current fund opening USD','Prior fund closing USD','Fund continuity variance USD','Cash activity USD','Calculated cash closing USD','Reported cash closing USD','Cash variance USD','Net internal sweeps USD','Calculated fund closing USD','Reported fund closing USD','Fund variance USD','Continuity basis']];
    for(const p of periods){
      const r=p.report, i=state.periods.indexOf(p), prior=state.periods[i-1];
      const consecutive=prior&&state.controlsPass&&(
        (Number(p.period.slice(0,4))*12+Number(p.period.slice(5)))-
        (Number(prior.period.slice(0,4))*12+Number(prior.period.slice(5)))===1
      );
      const exactCash=typeof r.calculatedCash==='string'&&typeof r.cashOpen==='string'&&[r.calculatedCash,r.cashOpen].every(v=>/^-?\d+\.\d{2}$/.test(v));
      const cashActivity=exactCash?BigInt(r.calculatedCash.replace('.',''))-BigInt(r.cashOpen.replace('.','')):null;
      const absCash=cashActivity===null?null:(cashActivity<0n?-cashActivity:cashActivity).toString().padStart(3,'0');
      checksRows.push([p.period,moneyCell(r.opening),consecutive?moneyCell(prior.report.closing):null,consecutive?0:null,
        moneyCell(r.cashOpen),consecutive?moneyCell(prior.report.cashClose):null,consecutive?0:null,
        moneyCell(r.fundOpen),consecutive?moneyCell(prior.report.fundClose):null,consecutive?0:null,
        absCash===null?null:moneyCell((cashActivity<0n?'-':'')+absCash.slice(0,-2)+'.'+absCash.slice(-2)),
        moneyCell(r.calculatedCash),moneyCell(r.cashClose),moneyCell(r.cashVariance),
        moneyCell(r.sweeps),moneyCell(r.calculatedFund),moneyCell(r.fundClose),moneyCell(r.fundVariance),
        consecutive?'Compared with adjacent prior loaded statement.':'Prior loaded comparison unavailable; obtain prior statement and authorized close.']);
    }
    sheets.splice(draft?3:2,0,{name:'Cash and continuity',rows:checksRows});
    const latestNote=new Map();
    for(const n of notes)if(noteApplies(n,excMap.get(n.id)))latestNote.set(n.id,n);
    const proposedRoles=Object.freeze({
      'settlement-date':'Brokerage / investment operations',
      'security-treatment':'Investment accounting',
      'signed-adjustment':'Treasury / cash operations',
      'large-account-transfer':'Treasury / investment operations',
      'large-cash-movement':'Treasury / cash operations',
      'opening-evidence':'Close owner / investment accounting',
      'continuity':'Close owner / investment accounting',
      'classification-evidence':'Accountant preparing the reconciliation',
      'semantic-hold':'Accountant preparing the reconciliation',
      'statement-scope':'Controller / close owner',
      'control failure':'Controller / close owner'
    });
    const tracker=exceptions.filter(e=>e.semantic||e.blocking||e.question||e.nextStep).sort((a,b)=>
      Number(!!b.semantic)-Number(!!a.semantic)||Number(!!b.blocking)-Number(!!a.blocking));
    const trackerCounts=new Map();
    for(const e of tracker)trackerCounts.set(e.period,(trackerCounts.get(e.period)??0)+1);
    sheets.push({name:'Controller overview',rows:[
      [draft?'Controller overview | Draft for review':'Controller overview | Statement review'],
      [ctl?[ctl.periodText,ctl.status,ctl.bridge?.text??ctl.summary,ctl.scopeNotice].filter(Boolean).join('\n'):
        'Selected statement period: '+periods.map(p=>p.period).join(', ')+'. '+financial().summary],
      [ctl?[
        ...(editorial.topics.length?['First decision: '+editorial.topics[0].title+'. '+(editorial.topics[0].action??'See Controller decisions for the supporting evidence.')]:[]),
        ctl.boundary,preparedBy?'Prepared by: '+preparedBy:null
      ].filter(Boolean).join('\n'):postingLimit],
      ['Period','Opening USD','Signed deposits USD','Signed withdrawals USD','Transfers / exchanges USD','Income USD','Signed fees USD','Valuation change USD','Calculated close USD','Reported close USD','Variance USD','Required evidence holds','Period-specific actions','Disposition'],
      ...periods.map(p=>[p.period,...['opening','deposits','withdrawals','transfers','income','fees','market','calculated','closing','variance'].map(k=>moneyCell(p.report[k])),
        holds.filter(h=>h.period===p.period).length,trackerCounts.get(p.period)??0,
        holds.some(h=>h.period===p.period)?'Evidence open; retain as draft.':'Statement scope only; GL and approval outstanding.']),
      [null],
      ...reportLinks.map(name=>[name])
    ]});
    if(editorial?.topics.length){
      sheets.push({name:'Controller decisions',rows:[
        ['Decision','Financial question','What the statement establishes','What is not established','Controller follow-up','Primary source','Evidence requests'],
        ...editorial.topics.map(t=>[t.ordinal+'. '+t.title,t.purpose,t.paragraph,t.uncertainty,t.action,t.shortLocator,
          editorial.approval.requests.filter(r=>r.topicIds.includes(t.id)).map(r=>r.id).join(', ')||null])
      ]});
    }
    if(editorial?.approval.requests.length){
      sheets.push({name:'Evidence requests',rows:[
        ['Request','Proposed role only','Independent evidence to obtain','Period','Underlying obligation','Hold ID','Exact requirement','Source location'],
        ...editorial.approval.requests.flatMap(r=>[
          [r.id,r.role,r.document,r.periods.join(', ')],
          ...r.scopedPredicates.flatMap(pr=>pr.uses.flatMap(use=>(use.sourceRefs.length?use.sourceRefs:[null]).map(ref=>[
            r.id,pr.role,null,use.period,use.obligationId,use.holdId,pr.wording,ref?cite(ref):null
          ])))
        ])
      ]});
    }
    sheets.push({name:'Resolution tracker',rows:[
      ['Exception resolution tracker'],
      ['Role suggestions are not appointments. Confirm an actual assignee, due date, evidence and approval outside this workbook.'],
      ['Current review state only. An annotation, spreadsheet edit or proposed treatment does not clear a hold.'],
      ['Period','Exception ID','Issue','Evidence status','Observed fact','Proposed treatment','Clarification / evidence request','Next action','Source evidence','Proposed owner role only','Local note status (not clearance)','Local note / evidence','Actual assignee','Due date','Verified evidence reference','Sign-off / date'],
      ...tracker.map(e=>{
        const n=latestNote.get(e.id);
        return [e.period??'Cross-period',e.id,titleCase(e.kind),e.status,e.fact,e.proposedTreatment,e.question,e.nextStep,
          (e.evidence??[]).map(evidenceText).join('\n'),proposedRoles[e.kind]??'Controller / close owner to triage',
          n?disposition[n.disposition]:'No local note recorded',n?.note??null,null,null,null,null];
      })
    ]});
    const narrativeWidths={'Required evidence holds':[13,25,30,64,64,53,67,59,60,51,20,18,23,16,38],Exceptions:[13,24,25,22,65,62,62,50,57,52],
      'Review log':[31,26,25,37,68],'Controller decisions':[34,33,68,49,54,29,19],
      'Evidence requests':[12,27,67,15,46,46,69,27],'Controller overview':[17,20,20,20,21,20,18,20,20,20,18,19,19,44],
      'Resolution tracker':[17,27,26,27,58,50,53,56,56,34,30,48,22,16,38,23],Activity:[13,23,16,15,16,9,9,61,24,24,19,19,17,17,42,65,65,46]};
    for(const sh of sheets){
      const cover=sh.name==='Review cover',roll=sh.name==='Rollforward';
      sh.options={heading:roll||['Controller overview','Resolution tracker'].includes(sh.name)?4:1,filter:!cover,cover,widths:cover?[39,78]:narrativeWidths[sh.name],
        money:roll?sh.rows[3].map((_,i)=>i).slice(1).filter(i=>!/(?:count|rows|checks)/i.test(sh.rows[3][i])):undefined};
      if(sh.name==='Controller overview'){
        sh.options.filterEnd=periods.length+4;
        sh.options.links=reportLinks.map((name,n)=>({ref:'A'+(6+periods.length+n),sheet:name}));
        sh.options.bannerHeights={2:65,3:65};
      }
    }
    const safeFormulas={
      'Controller overview':{8:[2,3,4,5,6,7,8],10:[9,-10]},
      'Rollforward':{8:[2,3,4,5,6,7,8],10:[9,-10],21:[5,7,8],22:[22,-21]},
      'Cash and continuity':{3:[2,-3],6:[5,-6],9:[8,-9],11:[5,11],13:[12,-13],15:[8,-15],17:[16,-17]},
      'Daily checks':{4:[3,-4]},
      'Running cash':{5:[5,-4]},
      'Control comparison':{4:[3,-4]},
      'YTD checks':{4:[4,-3]}
    };
    for(const sh of sheets){
      const formulas=safeFormulas[sh.name];if(!formulas)continue;
      sh.options.formulas={};
      for(let r=sh.options.heading;r<sh.rows.length;r++)
        for(const [target,refs] of Object.entries(formulas))
          sh.options.formulas[r+':'+target]=refs.map(c=>[r,Math.abs(c)-1,Math.sign(c)]);
      if(sh.name==='Running cash')for(let r=1;r<sh.rows.length;r++){
        const first=sh.rows[r-1]?.[0]!==sh.rows[r][0];
        sh.options.formulas[r+':4']=[[r,2,1],first?[r,8,1]:[r-1,4,1]];
      }
    }
    // Reader order only. Keep all worksheet names, cell coordinates and
    // formula references intact; detailed source and control tables stay visible.
    const readingOrder=['Controller overview','Controller decisions','Evidence requests','Resolution tracker','Required evidence holds','Exceptions',
      'Rollforward','Activity','Cash and continuity','Statement controls','Control comparison','Running cash','Daily checks',
      'YTD checks','Signed gross detail','Source manifest','Financial source fields','Financial observations',
      'Statement wording checks','Supplemental checks','Evidence decisions','Review log','Review cover'];
    const rank=new Map(readingOrder.map((name,n)=>[name,n]));
    const ordered=sheets.sort((a,b)=>(rank.get(a.name)??readingOrder.length)-(rank.get(b.name)??readingOrder.length));
    ordered.push({name:'Work plan',rows:[
      ['Prepared review','Controller guidance','Supporting detail','Status'],
      ['Plan revision',plan.revision],
      ['Scope',plan.periods.map(p=>p.period).join(', '),draft?'All loaded months':'Downloaded schedule filter: '+fileScope()],
      ['Next decision',guidance?.nextStep??plan.recommended.rationale, guidance?.magnitude?.text??null],
      ['Investigation progress',guidance?.status??null,workLog?.journalError??null],
      ['Required evidence holds',plan.counts.holds,'Open actions and evidence are distinct.','Local notes do not release holds.'],
      ['Independent GL and Controller review','Not authorized or substantiated by this workbook.'],
      ['Investigation','Decision to make','Required underlying reference','Review status','Proposed role only','Evidence request','Period / locator'],
      ...plan.investigations.flatMap(t=>[
        [t.id,[t.title,t.question,t.interpretation].filter(Boolean).join('\n'),null,guidance?.requests.find(r=>r.id===t.id)?.status??'Separate follow-up',t.proposedRole,t.evidenceRequests.join(' '),t.periods.join(', ')],
        ...t.checklist.map(i=>[null,null,i.id,i.localReview??'Evidence not yet verified',null,null,
          i.sourceRefs.map(r=>r.period+' / p. '+r.page+' row '+r.row).join('; ')||i.period])])
    ]});
    ordered.push({name:'Report claims',rows:[['Report claim ID','Status','Report sentence','Required caveat','Source or calculation basis'],
      ...plan.claims.map(c=>[c.id,c.epistemic,c.text,c.caveat,c.basis.join(' | ')+' '+c.sourceRefs.map(r=>r.period+(r.page?' / p. '+r.page+' row '+r.row:'')).join('; ')]),
      ...(guidance?.periodMovements?.summary?[
        ['monthly-contributions','Verified statement movement',guidance.periodMovements.summary,'Statement movement, not return or independent GL verification.',guidance.periodMovements.rows.map(x=>x.period+' / '+x.sourceRef.document).join(' | ')]
      ]:[]),
      ...(guidance?.magnitude?[
        ['observation-scale','Descriptive only',guidance.magnitude.text,'Not a materiality threshold, a return, or an approval.',guidance.magnitude.factId+' / '+guidance.magnitude.sourceRefs.map(r=>r.period+' / p. '+r.page+', row '+r.row).join('; ')]
      ]:[])]});
    if(workLog?.records?.length){
      ordered.push({name:'Investigation activity',rows:[
        ['Investigation','Sequence','Recorded locally (UTC)','Action','Period','Underlying obligation','Source locator','Evidence delivery','Evidence receipt','Evidence acceptance','Local rationale or draft text','Approval / clearance'],
        ...workLog.records.flatMap(r=>r.sources.flatMap((o,i)=>(o.sourceRefs.length?o.sourceRefs:[null]).map((l,j)=>[
          r.taskId,r.sequence,r.timestamp,r.status,o.period,o.obligationId,l?'Page '+l.page+', row '+l.row+' / '+l.document+' / '+l.digest:'No exact row established',
          r.evidenceDelivery,r.evidenceReceipt,r.authorizedEvidenceAcceptance,i===0&&j===0?r.note??r.draftText:null,'Not established; evidence stays open'
        ])))
      ],options:{heading:1,filter:true,widths:[31,11,28,36,13,40,58,19,20,22,76,31]}});
    }
    return ordered;
  }
  function memoSections(){
    const f=financial(),tied=f.status==='pass';
    const periods=selectedPeriods(), ex=visibleExceptions();
    const showUsd=value=>fmt(value).replace(/\B(?=(?:\d{3})+\.)/g,',');
    const closeTable={headers:['Month','Reported (USD)','Calculated (USD)','Variance (USD)'],
      rows:periods.map(p=>[p.period,showUsd(p.report.closing),showUsd(p.report.calculated),showUsd(p.report.variance)])};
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
    const sections=[{title:'Decision needed',lines:[decision,...(tied?[f.summary]:[]),state.sourceKind+'.','Source set: '+periods.length+' displayed month(s) of '+state.periods.length+' loaded; confirm expected dates and account separately.','Results cover the statement only. Review is not approval.'],table:closeTable},
      ...(notice?[{title:'Replacement not loaded',lines:[notice,...(attempt.financialDisposition?.status==='hold'?attempt.financialDisposition.issues:[])]}]:[]),
      ...(f.issues.length?[{title:'Unresolved financial controls',lines:f.issues}]:[]),
      ...(holds.length?[{title:'Required evidence holds · all loaded months',lines:[
        'Notes do not clear a hold. Do not assert treatment, post, sign off, or claim a ledger tie.',
        ...holds.flatMap(x=>{const e=holdException(x);return [
          x.period+' · '+x.eventId+' · policy '+x.policyVersion+' · record '+x.version,...summarizeException(e,true),
          ...notes.filter(n=>noteApplies(n,e)).slice(-1).map(n=>'Local note (not clearance): '+n.note)
        ];})
      ]}]:[]),
      {title:'What drove movement',lines:analysisLines},
      {title:'Unusual activity and exceptions',lines:[substantial.length?substantial.length+' flagged evidence or control item(s); '+highlights.length+' highlighted below. Detailed rows and annotations are in the workpaper when controls allow export.':'No transaction-level anomalies highlighted by these rules. This does not replace review.']},
      ...highlights.map(e=>({title:(e.period||'Cross-period')+' · '+titleCase(e.kind),lines:[e.fact,e.inference?'Inference: '+e.inference:'',e.proposedTreatment?'Proposed treatment: '+e.proposedTreatment:'',e.question?'Ask: '+e.question:'', e.nextStep?'Next: '+e.nextStep:'', ...(e.evidence||[]).filter(v=>v.page!=null).slice(0,3).map(v=>'Source: '+v.source+' · page '+v.page+(v.row==null?'':', row '+v.row)+'.'),...(notes.filter(n=>noteApplies(n,e)).slice(-1).map(n=>'Local note ('+disposition[n.disposition]+'): '+n.note))].filter(Boolean)})),
      {title:'Open close requirements',lines:[...ex.filter(e=>e.period==null&&e.kind!=='control failure').slice(0,12).map(e=>[e.fact,e.question,e.nextStep].filter(Boolean).join(' ')),'Custodian year-to-date tax totals are source-reported only, not cash or GL validation. Obtain the custodian tax breakdown before tying them to posted activity.','Obtain authorized GL, prior-close and supporting evidence where applicable. No client policy, GL, journal posting, or approval is represented.']},
      ...(supplemental.length?[{title:'Evidence appendix · supplemental statement checks',appendix:true,lines:[
        'These are comparisons within the loaded statement, not independent validation or approval.',
        ...supplemental.map(x=>x.period+' · '+controlLabel(x)+' · reported '+valueWithUnit(x.observed,x.unit)+
          ' · expected '+valueWithUnit(x.expected,x.unit)+' · '+verificationLabel(x.disposition)+(x.mode?' · '+modeLabel(x.mode):'')+
          ' · '+sourceLocation(x)+' · source text “'+x.excerpt+'”.')
      ]}]:[]),
      ...(observations.length?[{title:'Evidence appendix · missing figures and expressly stated historical zeros',appendix:true,lines:[
        'A dash does not state zero. Values established from other statement evidence are not independently verified ledger amounts.',
        ...observations.map(x=>x.period+' · '+x.field+' · '+observationColumn(x.column)+': '+observationLabel(x.state)+
          (x.sourceValue===null?'':'; printed '+x.sourceValue+' USD')+
          (x.established?'; '+observationBasis(x.established)+' ('+x.established.value+' USD)':'')+
          (x.locations.length?' · '+x.locations.map(loc=>locText(x,loc)+' “'+loc.raw+'”').join('; '):'')+'.')
      ]}]:[])
    ];
    return sections;
  }
  function controllerBriefSections(){
    const f=financial(), periods=state.periods, shown=periods.slice(-12);
    const display=value=>fmt(value).replace(/\B(?=(?:\d{3})+\.)/g,',');
    const ranked=[
      'control failure','statement-control','validation-not-cleared','incomplete-activity','continuity',
      'settlement-date','signed-adjustment','security-treatment','large-account-transfer','large-cash-movement','opening-evidence'
    ];
    const queue=[...excMap.values()];
    const highlights=ranked.map(kind=>queue.find(e=>!e.semantic&&e.kind===kind)).filter(Boolean).slice(0,4);
    const statementStatus=f.status!=='pass'?f.summary+' Do not release as a validated workbook.':
      holds.length?'Statement controls tie. '+holds.length+' required evidence hold(s) remain open; final Excel and CSV are blocked.':
      evidenceReady?'Statement controls tie; independent GL reconciliation and Controller approval remain outstanding.':
      'Statement controls tie, but evidence assessment is unavailable. Final Excel and CSV are blocked.';
    const first=periods[0].period,last=periods.at(-1).period;
    const setLabel=first===last?first:first+' through '+last;
    const actionWording={
      'settlement-date':'Request the unredacted trade or settlement confirmation; keep the original and inferred dates separate.',
      'signed-adjustment':'Match the original and opposite-signed cash movements by independent payment or custody reference before recognizing a reversal.',
      'security-treatment':'Obtain trade confirmation and carrying-value evidence before determining the GL treatment.',
      'large-account-transfer':'Request the other account statement and match the transfer reference and ownership.',
      'large-cash-movement':'Obtain the wire confirmation and authorization and match the signed amount.',
      'opening-evidence':'Obtain the preceding statement and approved close; independently tie opening positions before clearance.'
    };
    return [
      {title:'1 · Close disposition and scope',lines:[statementStatus,state.sourceKind+'. Loaded statement periods: '+setLabel+'. USD.',
        ...(replacementNotice()?[replacementNotice()]:[]),
        'This brief covers all loaded periods; it does not establish the expected population or independently verify account ownership.',
        ...(shown.length<periods.length?['The table shows the latest '+shown.length+' of '+periods.length+' periods. See the detailed workpaper or full memo for all periods.']:[])],
       table:{headers:['Month','Opening (USD)','Reported close (USD)','Calculated close (USD)','Variance (USD)'],
         rows:shown.map(p=>[p.period,...['opening','closing','calculated','variance'].map(key=>display(p.report[key]))])}},
      {title:'2 · Priority review items',pageBreak:true,lines:[
        'This page shows '+highlights.length+' representative review item(s), not the full control or exception list. See the full review memo and workpaper evidence for details.',
        ...(holds.length?['The '+holds.length+' required evidence hold(s) are separately enumerated in the detailed review memo and, if available, the draft workbook.']:[])]},
      ...highlights.map(e=>{
        const v=(e.evidence??[]).find(x=>x.page!=null);
        return {title:[e.period||'Cross-period',titleCase(e.kind)].join(' · '),lines:[
          e.fact,
          ...(v?['Statement locator: page '+v.page+(v.row==null?'':', row '+v.row)+'.']:[]),
          'Next action: '+(actionWording[e.kind]??e.nextStep??e.question??'Inspect the full review memo and resolve the control before release.')
        ].filter(Boolean)};
      }),
      {title:'3 · Controller handoff',pageBreak:true,lines:[
        'Confirm the account, expected period population and authorized prior close. Match opening positions to retained evidence.',
        'Have the accountable reviewer close unresolved evidence requests against independent source material. A local note does not clear a required hold.',
        'Obtain an independently sourced GL export, approved chart-of-accounts mapping, and custody or bank records. Reconcile the GL outside this statement-only analysis.',
        'Treat custodial year-to-date tax figures as source-reported only; obtain the tax breakdown before tying them to posted activity.',
        'Retain the original statements, full review memo, workpaper and review log in the authorized close file. Document exceptions, accounting policy and approvals separately.',
        'No journal entry, posting authority, independent GL verification, or Controller approval is represented.'
      ]}
    ];
  }
  // Presentation bridge only: preserve trusted engine outputs and current
  // review state. Nothing selected here clears evidence, GL, or sign-off.
  function closeguardControllerPdfModel(includeReporting=false){
    if(!state||!['fidelity-pdf','synthetic-pdf'].includes(directPdfQualification.get(original)))return null;
    const f=financial(), sections=controllerBriefSections(), periods=state.periods;
    if(!periods.length)return null;
    const freeze=value=>{
      if(value&&typeof value==='object'){for(const v of Object.values(value))freeze(v);Object.freeze(value);}
      return value;
    };
    const trustedIdentity=typeof getTrustedPdfIdentity==='function'?getTrustedPdfIdentity(original):null;
    const coverage=sourceCoverage(), raw=original?.events??[];
    const shownFrom=periods[0].period, shownTo=periods.at(-1).period;
    const queue=[...excMap.values()], chosen=[], reportedKinds=new Set();
    const byEvent=new Map(raw.map(e=>[e.id,e]));
    const loc=(e)=>{
      const a=e?.evidence??[];
      const items=a.filter(v=>Number.isSafeInteger(v.page)).map(v=>'p. '+v.page+(Number.isSafeInteger(v.row)?', row '+v.row:''));
      return [...new Set(items)].slice(0,3).join(' / ')||'Exact locator not supplied; inspect source workpaper.';
    };
    const txLoc=e=>e?.page!=null?'p. '+e.page+(e.sourceRow!=null?', row '+e.sourceRow:''):'';
    const amount=x=>{
      if(typeof x!=='string'||!/^[-+]?\d+\.\d{2}$/.test(x))return 'not established';
      const negative=x.startsWith('-'), s='$'+x.replace(/^[-+]/,'').replace(/\B(?=(\d{3})+\.)/g,',');
      return negative?'('+s+')':s;
    };
    const cents=x=>typeof x==='string'&&/^-?\d{1,24}\.\d{2}$/.test(x)?BigInt(x.replace('.','')):null;
    const money=n=>n==null?null:(n<0n?'-':'')+(n<0n?-n:n).toString().padStart(3,'0').replace(/(\d{2})$/,'.$1');
    const sum=xs=>{const parts=xs.map(cents);return parts.length&&parts.every(x=>x!=null)?parts.reduce((a,b)=>a+b,0n):null;};
    const addIssue=(e,title)=>{if(!e||reportedKinds.has(e.id))return;reportedKinds.add(e.id);
      chosen.push({title,sourceFact:e.fact??'',inference:e.inference??'',treatment:e.proposedTreatment??'',
        evidenceNeeded:e.question??'',nextAction:e.nextStep??'',source:loc(e),
        priority:e.blocking||e.semantic?'Required hold':'Controller follow-up'});
    };
    const select=(kind,category)=>queue.find(e=>e.kind===kind&&(!category||byEvent.get(e.eventId)?.category===category));
    addIssue(select('security-treatment','equity_sale')??select('security-treatment'),'Securities valuation and disposition');
    addIssue(select('signed-adjustment','deposit'),'Signed deposit adjustment');
    addIssue(select('signed-adjustment','withdrawal'),'Signed withdrawal adjustment');
    const sweeps=raw.filter(e=>e.category==='internal_trade');
    if(sweeps.length){
      const buys=sweeps.filter(e=>(cents(e.amount)??0n)<0n), sells=sweeps.filter(e=>(cents(e.amount)??0n)>0n);
      const inSum=sum(buys.map(e=>e.amount)),outSum=sum(sells.map(e=>e.amount));
      chosen.push({title:'Internal money-market sweeps',priority:'Statement treatment',
        sourceFact:sweeps.length+' source sweep row(s)'+(inSum!=null?'; purchases '+amount(money(inSum)):'')+(outSum!=null?'; redemptions '+amount(money(outSum)):'')+'.',
        treatment:'Show signed funding flows apart from internal cash-to-fund movements. Reconcile cash and fund holdings separately.',
        evidenceNeeded:'Confirm any unexplained sweep or unsettled obligation against the custody detail.',
        source:[txLoc(sweeps[0]),txLoc(sweeps.at(-1))].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(' / ')});
    }
    const inferred=select('settlement-date'), fees=raw.filter(e=>e.category==='fee');
    if(inferred){
      addIssue(inferred,fees.length?'Fees and incomplete source date':'Incomplete source date');
      const row=chosen.at(-1);if(fees.length){
        row.sourceFact=fees.length+' fee row(s) total '+amount(money(sum(fees.map(e=>e.amount))))+'. '+row.sourceFact;
        row.treatment='Retain signed fees as reported. '+row.treatment;
      }
    }else if(fees.length){
      chosen.push({title:'Reported fees',priority:'Statement treatment',sourceFact:fees.length+' signed fee row(s) total '+amount(money(sum(fees.map(e=>e.amount))))+'.',
        treatment:'Retain signed fees; fee summaries can differ in scope. No unsupported GL mapping is implied.',
        evidenceNeeded:'Obtain custody fee support where fee scope remains open.',source:txLoc(fees[0])});
    }
    addIssue(select('opening-evidence')??select('account-identity'),'Opening balance and account scope');
    const preferred=['control failure','statement-control','validation-not-cleared','incomplete-activity','continuity','large-account-transfer','large-cash-movement','classification-evidence','semantic-hold'];
    for(const kind of preferred){if(chosen.length>=6)break;const e=queue.find(x=>x.kind===kind&&!reportedKinds.has(x.id));if(e)addIssue(e,[e.period,titleCase(e.kind)].filter(Boolean).join(' / '));}
    const comparisons=periods.slice(1).map((p,i)=>[p,periods[i]]);
    const ordinal=s=>/^\d{4}-\d{2}$/.test(s??'')?+s.slice(0,4)*12+ +s.slice(5):null;
    const isZero=s=>cents(s)===0n;
    const tiesCount=periods.filter(p=>isZero(p.report.variance)).length;
    const adjacent=comparisons.filter(([p,q])=>ordinal(p.period)===ordinal(q.period)+1&&
      [['opening','closing'],['cashOpen','cashClose'],['fundOpen','fundClose']].every(([a,b])=>p.report[a]!=null&&p.report[a]===q.report[b])).length;
    const count=(key)=>raw.filter(e=>e.category===key).length;
    const core=periods.flatMap(p=>p.core),daily=periods.flatMap(p=>p.daily);
    const holding=periods.filter(p=>isZero(p.report.cashVariance)&&isZero(p.report.fundVariance)).length;
    const investment=periods.filter(p=>isZero(p.report.investmentVariance)).length;
    const ytd=periods.flatMap(p=>p.source.ytdComparisons??[]), ytdMatches=ytd.filter(x=>isZero(x.variance)).length;
    const net=sum(periods.map(p=>p.report.netExternal)), inv=sum(periods.map(p=>p.report.calculatedInvestment));
    const first=cents(periods[0].report.opening), last=cents(periods.at(-1).report.closing);
    const allAdjacent=adjacent===comparisons.length;
    const narrative=[tiesCount+' of '+periods.length+' monthly closing comparisons show zero reported variance.'+
      (allAdjacent&&first!=null&&last!=null?' Reported account value moved from '+amount(money(first))+' to '+amount(money(last))+'.':''),
      allAdjacent&&f.status==='pass'&&net!=null&&inv!=null?'Signed net account-boundary funding is '+amount(money(net))+', with '+amount(money(inv))+' of calculated investment movement. Internal sweep movements are excluded from account-boundary funding.':
      'Read the reported controls and period continuity separately. No unsupported amount has been substituted for a missing or unclear source.'];
    const pages=coverage?.documents?.reduce((n,d)=>n+(Array.isArray(d.pages)?d.pages.length:d.counts?.pages??0),0);
    const preparedBy=document.querySelector('#cg-prepared-by')?.value?.trim().slice(0,90)||null;
    // Optional data transfer to the isolated memo layer. The deterministic workpaper,
    // financial control decisions and authorization gates never consume this context.
    const reporting=includeReporting?structuredClone({
      reportPeriods:periods.map(p=>({...p,events:p.events.map(e=>{
        const raw=byEvent.get(e.id);
        if(!raw)return e;
        return {...e,amount:raw.amount,cash:raw.cash,quantity:raw.quantity??null,
          price:raw.price??null,description:raw.description,sourceCategory:raw.category};
      })})),
      queue,financialDisposition:f,semanticHolds:holds,evidenceReady,
      // A private in-memory projection of the admitted source sidecar, not
      // structured JSON statements, notes, or tax-period summary shortcuts.
      sourceCoverage:coverage?.pass===true?{
        pass:true,documents:coverage.documents.map(d=>({
          period:d.period,documentSha256:d.documentSha256,pages:d.pages.map(p=>({
            page:p.page,rows:p.rows.filter(r=>r.cells?.some(c=>c.role==='reported-tax-basis'||c.role==='realized-tax-gain-loss')
              ||r.checks?.some(c=>c.scope?.startsWith('realized-tax-disclosure:')))
          })).filter(p=>p.rows.length)
        }))
      }:null,

      typedRows:raw.flatMap(e=>{
        const x=getTrustedPdfContext(original,e.id);
        return x?[[e.id,x]]:[];
      }),
      directPdf:true
    }):null;
    return freeze({
      ...(reporting?{reporting}:{}),
      sourceFingerprint:(trustedIdentity?.documents??[]).map(d=>d.documentSha256).join(':'),
      title:'Brokerage close | Controller review memorandum',
      subtitle:'Statement reconciliation and exception disposition',
      preparedBy, revision:'0.8.1', workpaperId:'CG-'+shownFrom+(shownTo===shownFrom?'':'_'+shownTo),
      draft:!finalAllowed(),scope:state.sourceKind+'. Currency USD. Loaded periods '+shownFrom+' to '+shownTo+(replacementNotice()?'. '+replacementNotice():'.'),
      decision:sections[0].lines[0],executiveNarrative:narrative,
      periods:periods.map(p=>Object.fromEntries([['period',p.period],['securitiesIn',p.report.gross?.noncashIn??null],['securitiesOut',p.report.gross?.noncashOut??null],
          ...['opening','deposits','withdrawals','income','dividends','interest','exchanges','transfers','fees','market','closing','calculated','variance'].map(k=>[k,p.report[k]??null])])),
      periodDrivers:periods.map(p=>({period:p.period,opening:p.report.opening,closing:p.report.closing,
        funding:p.report.netExternal,investment:p.report.calculatedInvestment})),
      drivers:periods.map(p=>{const r=p.report;return p.period+' | Net funding '+amount(r.netExternal)+
        ' (deposits '+amount(r.deposits)+', withdrawals '+amount(r.withdrawals)+', other-account exchanges '+amount(r.exchanges)+
        ', securities net '+amount(r.noncashTransfers)+'); income '+amount(r.income)+', fees '+amount(r.fees)+', position movement '+amount(r.market)+'.';}),
      issues:chosen,issueCount:Math.max(queue.length,chosen.length),
      validation:[
        {label:'Source set and decoded page coverage',status:coverage?.pass?'Loaded source coverage checked':'Coverage not established',detail:periods.length+' statement period(s)'+(pages!=null?'; '+pages+' decoded source page(s) bound to the intake manifest.':'.')},
        {label:'Roll-forward and continuity',status:f.status==='pass'?'Tied to supplied statements':'Not cleared',detail:tiesCount+'/'+periods.length+' zero-variance monthly closing comparisons; '+adjacent+'/'+comparisons.length+' adjacent account/cash/fund balances match.'},
        {label:'Economic activity',status:raw.length+' source rows',detail:['deposit','exchange','withdrawal','dividend','interest','fee','internal_trade','noncash_transfer','equity_sale'].map(k=>count(k)+' '+k.replaceAll('_',' ')).join('; ')+'.'},
        {label:'Running and daily cash',status:core.length+' running and '+daily.length+' daily comparisons',detail:core.filter(x=>isZero(x.variance)).length+' running and '+daily.filter(x=>isZero(x.variance)).length+' daily comparisons show zero variance.'},
        {label:'Holdings and investment change',status:holding+'/'+periods.length+' cash and fund comparisons tie',detail:investment+'/'+periods.length+' reported investment-change comparisons tie.'},
        {label:'Comparable YTD amounts',status:ytd.length?ytdMatches+'/'+ytd.length+' comparisons tie':'No supported comparison in loaded periods',detail:'Only overlapping reported increments or supported January resets are compared; tax classifications are not cash proof.'},
        {label:'Evidence holds and independent substantiation',status:!evidenceReady?'Evidence unavailable':holds.length?holds.length+' required hold(s) open':'No required holds in loaded set',detail:'Independent GL, prior close, necessary custody support and formal Controller approval are not established here.'}
      ],
      actions:sections.at(-1).lines.slice(0,-1),
      outstanding:[...(f.issues??[]).slice(0,3),'Confirm the loaded period population, exact account ownership and external support before close.',...(holds.length?[holds.length+' required holds remain unresolved. See the Resolution tracker and full evidence record.']:[])],
      limitation:sections.at(-1).lines.at(-1)
    });
  }
  Object.defineProperty(window,'closeguardControllerPdfModel',{value:closeguardControllerPdfModel,writable:false,configurable:false});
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
  id('exceptions').onchange=()=>{id('note').value='';noteScope();showException()};
  id('record').onclick=()=>{
    const e=excMap.get(id('exceptions').value), note=id('note').value.trim(), choice=id('disposition').value;
    if(!e||!Object.hasOwn(disposition,choice)||note.length<8||note.length>600){text('message','Enter an evidence reference or specific next action (8–600 characters).');return}
    if(notes.length>=maxNotes){text('message','This local log has reached its limit. Export it before clearing this session.');return}
    if(e.blocking&&!controlDigest){text('message','Wait for the effective control state fingerprint before recording.');return;}
    compilePlan();
    // An explicit duplicate note on the exact current evidence is a no-op.
    if(notes.some(n=>noteApplies(n,e)&&n.disposition===choice&&n.note===note)){
      text('message','This local note is already recorded. Evidence holds are unchanged.');return;
    }
    const permission=workPermission('record-local-review',e.id,{choice,note},selectionRevision);
    if(!permission?.accepted)return;
    if(permission.duplicate){text('message','This local action is already recorded.');return;}
    notes.push({id:e.id,disposition:choice,note,at:new Date().toISOString(),...(e.blocking?{context:controlDigest}:{})});
    planService.receipt(permission);noteEpoch++;
    id('note').value='';text('message','Local disposition recorded. Financial checks and required evidence holds are unchanged.');
    redraw();compilePlan();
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
      noteEpoch++;redraw();compilePlan();
    }catch(error){text('message','Import blocked: '+error.message)}
  };
  const fileScope=()=>id('period').value==='all'?'all-months':id('period').value;
  id('workpaper').onclick=()=>{compilePlan();const permit=workPermission('export-statement-workpaper');if(finalAllowed()&&permit?.accepted)try{
    planService.receipt(permit);
    save('closeguard-statement-workpaper-'+fileScope()+'.xlsx',api.workbook(sheetList()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }catch(_){text('message','Workpaper export failed. The original Studio exports remain available.')}};
  draftHoldsButton.onclick=()=>{compilePlan();const permit=workPermission('prepare-draft');if(draftHoldsAllowed()&&permit?.accepted)try{
    planService.receipt(permit);
    save('closeguard-DRAFT-HOLDS-all-loaded-months.xlsx',api.workbook(sheetList(true)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }catch(_){text('message','Draft workpaper export failed. Final exports are still blocked; the draft memo and review backup remain available.')}};
  function semanticBundle(){
    return {format:'closeguard-statement-semantics-v1',scope:'Computed review records; never authority or hold clearance on re-import.',
      financialStatus:financial().status==='pass'?'tied':financial().status,evidenceStatus:!evidenceReady?'unavailable':holds.length?'mandatory-review':'supported-statement-activity',
      finalExportsAllowed:finalAllowed(),records};
  }
  $('csv').onclick=()=>{
    compilePlan();const permit=workPermission('export-statement-csv');
    if(!finalAllowed()||!permit?.accepted)return;
    planService.receipt(permit);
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
        semanticReview:semanticBundle(),pdfSourceCoverage:sourceCoverage(),
        appliedWorkPlanReceipt:currentPlan()?{revision:currentPlan().plan.revision,state:currentPlan().plan.state,authority:'Archive only; cannot qualify a replay',audit:planService.audit(),
          investigationRecords:globalThis.closeguardInvestigationActions?.get(currentPlan().plan)?.records??[]}:null}});
    save(backup.replayable?'closeguard-review-v2.json':'closeguard-review-v2-archive-only.json',backup.text,'application/json');
    if(!backup.replayable)text('message','The backup was saved for archive only: it exceeds the 5 MB replay limit. Retain the original PDFs.');
    else if(backup.sidecarOmitted)text('message','The backup can be reopened, but supplemental PDF evidence was left out to meet the replay limit. Retain the memo and original PDFs.');
  };
  briefButton.onclick=()=>{
    if(!state||!['fidelity-pdf','synthetic-pdf'].includes(directPdfQualification.get(original)))return;
    save((finalAllowed()?'closeguard-controller-brief-':'closeguard-DRAFT-controller-brief-')+'all-loaded-months.html',
      api.documentHtml(finalAllowed()?'Brokerage close · Controller brief':'Brokerage close · DRAFT Controller brief',controllerBriefSections()),'text/html;charset=utf-8');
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
  Promise.all([import('./controller-model.mjs'),import('./controller-exports.mjs?v=ea898db70035700a'),import('./reconciliation-plan.mjs'),import('./guided-report.mjs'),import('./controller-editorial.mjs')]).then(([model,exports,applied,guided,editorial])=>{
    api={...model,...exports};planService=applied.createPlanStore(planEvent);guidedReport=guided.buildGuidedReport;controllerEditorial=editorial.buildControllerEditorial;id('procedure').disabled=false;refresh();
  }).catch(()=>text('status','Controller tools could not initialize; original Studio remains available.'));
})();
