// Presentation only; consumes the existing Controller and Studio display state.
// Decisions, ledger checks and download permissions remain with their owners.
const q=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const section=(name)=>{const x=make('section','','cw-pane');x.setAttribute('aria-label',name);return x;};
const button=(title,fn)=>{const b=make('button',title);b.type='button';b.addEventListener('click',fn);return b;};
const shell=q('cg-accountant');
if(shell){
 const phone=matchMedia('(max-width:699px)');
 const head=shell.querySelector('.cg-overview-head'), nav=shell.querySelector('.cg-steps'), status=q('cg-flow-status');
 for(const x of shell.closest('main').querySelectorAll(':scope > p'))x.hidden=true;
 const work=make('div','','cw-work'), rail=section('Workspace navigation'), primary=make('div','','cw-primary');
 shell.dataset.ecWorkspace='closeguard';
 head.prepend(make('p','CONTROLLER WORKSPACE','cg-experience-kicker'));
 rail.classList.add('cw-rail');
 const scope=make('p','','cw-scope');rail.append(nav,scope);
 const primaryNodes=[q('cg-practice-start'),...shell.querySelectorAll('.cg-stage'),q('cg-advanced')];
 shell.insertBefore(work,primaryNodes[0]);work.append(rail,primary);primary.append(...primaryNodes);
 head.append(status);head.append(shell.querySelector('.cg-scope'));
 const review=q('cg-panel-review'), resolve=q('cg-panel-resolve'), exportAction=q('cg-export-action'), exportPane=q('cg-panel-export');
 review.querySelector('h2').textContent='Statement results';
 const preparePanels={statement:section('Statement summary'),activity:section('Transaction workspace'),checks:section('Financial evidence'),ledger:section('Synthetic ledger comparison')};
 const prepareButtons=make('nav','','cw-subnav');prepareButtons.setAttribute('aria-label','Preparation views');
 const focusTitles={}, choices=[];
 function selectView(key,focus=false){
  brief.dataset.view=key;
  for(const [k,p] of Object.entries(preparePanels))p.hidden=k!==key;
  for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.view===key));
  if(focus)focusTitles[key]?.focus();
 }
 for(const [id,label] of Object.entries({statement:'Statement', activity:'Transactions', checks:'Financial checks', ledger:'Cash comparison'})){
  const p=preparePanels[id],h=make('h3',label,'cw-pane-title');h.tabIndex=-1;p.append(h);focusTitles[id]=h;
  const b=button(label,()=>selectView(id,true));b.dataset.view=id;choices.push(b);prepareButtons.append(b);
 }
 const brief=section('Prepared close briefing');brief.id='cg-experience-brief';brief.classList.add('cg-experience-brief');
 const briefHead=make('div','','cg-experience-head');
 const briefScope=make('p','','cg-experience-scope'),briefTitle=make('h3','Close at a glance','cg-experience-title');
 briefHead.append(briefTitle,briefScope);
 const decision=make('dl','','cg-decision');briefHead.append(decision);
 const briefGrid=make('div','','cg-experience-grid');
 const priorityArea=section('Priority review queue');priorityArea.classList.add('cg-experience-queue');
 const priority=section('Next required review');priority.classList.add('cw-next-required');priority.hidden=true;
 const priorityWords=make('div'),priorityTitle=make('h4','Next required review'),priorityItem=make('strong'),priorityDetail=make('p'),prioritySource=make('p','','cg-experience-locator');
 priorityWords.append(priorityTitle,priorityItem,priorityDetail,prioritySource);
 const priorityOpen=button('Review the priority exception',()=>{const item=requiredQueueButtons()[0];if(item)activateQueueItem(item,priorityOpen);});
 priorityOpen.id='cg-experience-review';
 priority.append(priorityWords,priorityOpen);
 const noPriority=make('p','','cg-experience-empty');
 priorityArea.append(priority,noPriority);
 const readiness=section('Close readiness');readiness.classList.add('cg-experience-readiness');
 readiness.append(make('h4','Close readiness'));
 const shortcuts=make('div','','cg-experience-shortcuts');shortcuts.setAttribute('role','group');shortcuts.setAttribute('aria-label','Prepared close actions');
 const cash=button('Inspect cash comparison',()=>{closeContext(false);selectView('ledger',true);});cash.id='cg-experience-cash';
 const delivery=button('Delivery options',()=>{closeContext(false);q('cg-step-export').click();});delivery.id='cg-experience-deliver';
 const periods=button('Statement periods',()=>{
  closeContext(false);selectView('statement');
  const target=q('cg-close-period');(target?.getClientRects().length?target:focusTitles.statement).focus();
 });periods.id='cg-experience-periods';
 shortcuts.append(periods,cash,delivery);
 briefGrid.append(priorityArea,readiness);
 const other=make('details','','cg-analysis-tools');other.append(make('summary','More ways to inspect this close'),shortcuts,readiness);
 brief.append(briefHead,briefGrid,other);
 review.querySelector('h2').after(brief,prepareButtons,...Object.values(preparePanels));
 preparePanels.statement.append(q('cg-period-brief'),q('cg-review-content'));
 const activity=q('cg-activity-details'), financial=q('cg-financial-details'), ledger=q('cg-ledger-section');
 activity.open=financial.open=ledger.open=true;
 preparePanels.activity.append(activity);preparePanels.checks.append(financial);preparePanels.ledger.append(ledger);
 const detail=section('Selected transaction evidence');detail.id='cw-tx-detail';
 const txTitle=make('h4','Transaction evidence');txTitle.tabIndex=-1;
 const txBody=make('div','Select a transaction to see its evidence.');
 const txControls=make('div','','cw-actions');detail.append(txTitle,txBody,txControls);
 preparePanels.activity.append(detail);
 const correction=q('cg-corrections-details'), correctionTarget=q('cg-corrections-content');
 detail.append(correction);correction.hidden=true;
 correction.querySelector('summary').textContent='Record a category correction';
 correction.querySelector('p')?.remove();q('cg-find-transaction').hidden=true;
 const list=make('ul','','cw-tx-list'), txPager=make('div','','cw-tx-pager'), counts=make('span');
 q('activity').before(list,txPager);list.setAttribute('aria-label','Filtered statement transactions');
 let page=0;const pageSize=30;
 const prev=button('Previous rows',()=>{page--;renderRows();(list.querySelector('button')||q('search')).focus();});
 const next=button('Next rows',()=>{page++;renderRows();(list.querySelector('button')||q('search')).focus();});
 txPager.append(prev,counts,next);
 const returnToActivity=button('Back to transactions',()=>{if(sheetMode==='transaction')closeContext();else {selectView('activity');(lastTransaction&&lastTransaction.offsetWidth?lastTransaction:q('search')).focus();}});
 returnToActivity.className='cw-back-tx';txControls.append(returnToActivity);
 let lastPacket=null,lastTransaction=null,lastSelected=null;
 let links=new Map();
 const jumpToHold=button('Open required review item',()=>{
  const row=original?.events?.find(r=>r.id===selected);if(!row)return;
  const id='semantic-hold:'+row.period+':'+row.id, control=q('cg-close-exceptions');
  if(![...control.options].some(x=>x.value===id))return;
  const origin=sheetMode==='transaction'?returnFocus:jumpToHold;
  control.value=id;control.dispatchEvent(new Event('change',{bubbles:true}));
  openSheet('review',origin);
 });
 jumpToHold.hidden=true;txControls.prepend(jumpToHold);
 const categoryLabels={deposit:'Deposit',withdrawal:'Withdrawal',exchange:'Account exchange',dividend:'Dividend',interest:'Interest',fee:'Fee',internal_trade:'Internal trade',noncash_transfer:'Noncash transfer',equity_sale:'Equity sale'};
 function money(value){return typeof value==='string'&&/^-?\d+\.\d{2}$/.test(value)?value.replace(/^(-?)(\d+)(\.\d+)$/,(_,sign,whole,cent)=>sign+'$'+whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+cent):'Not established';}
 function renderRows(){
  const legacy=[...q('activity').querySelectorAll('tbody .row-button')];
  const data=new Map((original?.events??[]).map(r=>[r.id,r]));
  page=Math.max(0,Math.min(page,Math.ceil(legacy.length/pageSize)-1));
  counts.textContent=legacy.length?((page*pageSize+1)+'–'+Math.min((page+1)*pageSize,legacy.length)+' of '+legacy.length):'No matching transactions';
  prev.disabled=!page;next.disabled=(page+1)*pageSize>=legacy.length;
  const selectionLink=lastTransaction?.dataset.transaction;
  links=new Map();list.replaceChildren();
  for(const old of legacy.slice(page*pageSize,(page+1)*pageSize)){
   const id=old.textContent,row=data.get(id);if(!row)continue;
   const item=make('li'), link=button('',()=>{lastTransaction=link;old.click();});
   const top=make('span','','cw-tx-row'), meta=make('small',[row.date,categoryLabels[row.category]||row.category,'PDF page '+row.page].join(' · '));
   top.append(make('strong',row.description||id),make('strong',money(row.amount)));
   link.dataset.transaction=id;link.setAttribute('aria-current',String(id===selected));link.append(top,meta);item.append(link);list.append(item);links.set(id,link);
  }
  if(selectionLink&&links.has(selectionLink))lastTransaction=links.get(selectionLink);
 }
 new MutationObserver(renderRows).observe(q('activity'),{childList:true,subtree:true});
 function selectedEvidence(){
  if(lastPacket!==original){lastPacket=original;lastTransaction=null;lastSelected=null;correction.open=false;}
  const row=original?.events?.find(e=>e.id===selected), effective=result?.all?.find(e=>e.id===selected);
  if(!row){txTitle.textContent='Transaction evidence';txBody.replaceChildren(make('p','Select a transaction to see its evidence.'));correction.hidden=true;returnToActivity.hidden=true;jumpToHold.hidden=true;return;}
  if(lastSelected!==row.id){lastSelected=row.id;correction.open=false;}
  txTitle.textContent=categoryLabels[row.category]||'Transaction evidence';
  const coverage=typeof getTrustedSourceCoverage==='function'?getTrustedSourceCoverage(original):null;
  const record=coverage?.documents?.find(d=>d.period===row.period)?.pages?.find(p=>p.page===row.page)?.rows?.find(r=>r.row===row.sourceRow);
  let ruling=null;
  try{if(typeof cgSemanticDecision==='function')ruling=cgSemanticDecision(original,row,effective?.category??row.category);}catch(_){/* Model state unavailable; evidence remains as supplied. */}
  const grid=make('dl','','cw-facts');
  for(const [label,value] of [
   ['Date',row.date+(row.dateStatus==='inferred'?' · inferred':'')],['Statement amount',money(row.amount)],['Cash effect',money(row.cash)],
   ['Source category',categoryLabels[row.category]||row.category],['Review category',categoryLabels[effective?.category]||effective?.category||'Not established'],
   ['Location',record?'PDF page '+row.page+', extracted row '+row.sourceRow:'As supplied; PDF row not independently checked']
  ])grid.append(make('dt',label),make('dd',value));
  txBody.replaceChildren(grid,make('h5','Statement evidence'),
   make('blockquote',record?.sourceText||row.evidenceText||row.description||'No extracted wording available.'));
  // The Controller option includes packet-wide source/identity findings.
  // A one-row summary must not hide a hold established by that full pass.
  const held=[...q('cg-close-exceptions').options].some(x=>x.value==='semantic-hold:'+row.period+':'+row.id);
  const state=held?'mandatory-review':ruling?.evidence?.status;
  jumpToHold.hidden=!held;
  txBody.append(make('p',state==='mandatory-review'?'Required support is missing.':state==='supported-statement-activity'?'Supported statement activity. No ledger or posting approval.':'Evidence assessment unavailable in this view.'));
  for(const reason of (ruling?.evidence?.reasons??[]).slice(0,6)) if(reason.request)txBody.append(make('p',reason.request));
  correction.hidden=false;returnToActivity.hidden=false;
 }
 q('activity').addEventListener('click',e=>{
  if(!e.target.closest('button'))return;lastTransaction=e.target.closest('button');
  selectedEvidence();const old=e.target.closest('button');lastTransaction=links.get(old.textContent)||old;
  for(const [id,b] of links)b.setAttribute('aria-current',String(id===selected));
  if(phone.matches||sheetMode)openSheet('transaction',lastTransaction);else txTitle.focus();
 });
 new MutationObserver(selectedEvidence).observe(q('selection'),{childList:true,subtree:true,characterData:true});
 // Preserve actual form and its change handlers; the inline Studio remains unmodified.
 correctionTarget.hidden=false;
 const queue=q('cg-work-queue'), inspector=q('cg-resolve-content'), reviewGrid=make('div','','cw-review-grid');
 const queuePane=section('Exception queue'), inspectorPane=section('Evidence and review note');
 queuePane.append(make('h3','Exception queue'),queue);
 inspectorPane.append(make('h3','Evidence and review note'),inspector);
 resolve.insertBefore(reviewGrid,resolve.querySelector('.cg-next'));reviewGrid.append(queuePane,inspectorPane);
 inspector.querySelector('h3')?.setAttribute('hidden','');
 const exceptionSelect=q('cg-close-exceptions'), dispositionSelect=q('cg-close-disposition');
 const fallback=exceptionSelect.closest('label'), decisionLabel=dispositionSelect.closest('label');
 for(const node of decisionLabel.childNodes)if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim())node.textContent='Note type';
 q('cg-close-exception').after(decisionLabel.closest('.reviewgrid')); 
 const showFallback=make('details','','cw-legacy-select');showFallback.append(make('summary','Select an item by reference'),fallback);
 inspectorPane.append(showFallback);const backToQueue=button('Back to exception queue',()=>{(queue.querySelector('[aria-current="true"],button')||queuePane.querySelector('h3')).focus();});
 backToQueue.className='cw-back-queue';queuePane.querySelector('h3').tabIndex=-1;
 inspectorPane.append(backToQueue);
 inspectorPane.append(q('cg-notes-details'));
 // Never let an unsaved note silently move from one item to another.
 const draftText=q('cg-close-note');let draftPacket=null;const drafts=new Map();
 const resetDraftPacket=()=>{if(draftPacket!==original){drafts.clear();draftPacket=original;}};
 function storeDraft(){
  resetDraftPacket();
  const key=exceptionSelect.value;
  if(key)drafts.set(key,{note:draftText.value,disposition:dispositionSelect.value});
 }
 function loadDraft(){
  resetDraftPacket();
  const saved=drafts.get(exceptionSelect.value);
  draftText.value=saved?.note??'';
  dispositionSelect.value=saved?.disposition??'requested';
  for(const b of queue.querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.exceptionId===exceptionSelect.value));
 }
 draftText.addEventListener('input',storeDraft);
 dispositionSelect.addEventListener('change',storeDraft);
 exceptionSelect.addEventListener('change',loadDraft);
 q('cg-close-period').addEventListener('change',loadDraft);
 q('cg-close-record').addEventListener('click',storeDraft);
 queue.addEventListener('click',e=>{if(e.target.closest('button'))loadDraft();});
 const jumpNote=()=>{draftText.focus();draftText.scrollIntoView({block:'nearest'});};
 function contextChrome(box,titleId,close) {
  box.setAttribute('aria-labelledby',titleId);
  const header=make('div','','cw-context-head'),title=make('h2','Review evidence');title.id=titleId;
  const body=make('div','','cw-context-body'), dismiss=button('Close',close);dismiss.setAttribute('aria-label','Close evidence panel');
  const shortcut=button('Record follow-up',jumpNote), actions=make('div','','cw-context-controls');
  actions.append(shortcut,dismiss);header.append(title,actions);box.append(header,body);
  return {box,body,title,shortcut};
 }
 const dialog=make('dialog','','cw-context'), dock=make('aside','','cw-context cw-docked');
 dock.hidden=true;shell.append(dialog);work.append(dock);
 const mobile=contextChrome(dialog,'cw-context-title',()=>dialog.close());
 const desktop=contextChrome(dock,'cw-dock-title',()=>closeContext());
 let returnFocus=null,sheetMode='',previousOption='';
 function requiredQueueButtons(){return [...queue.querySelectorAll('li')].filter(li=>li.querySelector('.cg-priority')?.textContent==='Required hold').map(li=>li.querySelector('button')).filter(Boolean);}
 function focusEvidence(target,body,reset){if(reset)body.scrollTop=0;target.tabIndex=-1;target.focus({preventScroll:true});}
 function restoreContext(mode){
  if(mode==='transaction')preparePanels.activity.append(detail);
  if(mode==='review')reviewGrid.append(inspectorPane);
 }
 function closeContext(restoreFocus=true){
  if(dialog.open){dialog.close();return;}
  const target=returnFocus;
  restoreContext(sheetMode);dock.hidden=true;work.classList.remove('cw-inspecting');
  sheetMode='';returnFocus=null;previousOption='';backToQueue.hidden=false;
  if(restoreFocus&&target?.isConnected&&target.getClientRects().length)target.focus({preventScroll:true});
 }
 function openSheet(mode,trigger){
  const active=sheetMode, sameItem=previousOption===q('cg-close-exceptions').value;
  if(trigger?.isConnected&&!dock.contains(trigger)&&!dialog.contains(trigger))returnFocus=trigger;
  if(active&&active!==mode)restoreContext(active);
  sheetMode=mode;previousOption=q('cg-close-exceptions').value;
  const ui=phone.matches?mobile:desktop;
  ui.title.textContent=mode==='transaction'?'Transaction evidence':'Exception and source evidence';
  ui.shortcut.hidden=mode!=='review';
  ui.body.append(mode==='transaction'?detail:inspectorPane);
  backToQueue.hidden=true;
  if(phone.matches){if(!dialog.open)dialog.showModal();}
  else{dock.hidden=false;work.classList.add('cw-inspecting');}
  focusEvidence(mode==='transaction'?txTitle:q('cg-close-exception'),ui.body,active!==mode||!sameItem);
 }
 dialog.addEventListener('close',()=>{if(!dialog.open&&dock.hidden)closeContext();});
 dock.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();closeContext();}
 });
 phone.addEventListener('change',()=>{
  if(sheetMode){
   const mode=sheetMode,origin=returnFocus;
   if(dialog.open)dialog.close();
   dock.hidden=true;work.classList.remove('cw-inspecting');
   openSheet(mode,origin);
  }
 });
 function activateQueueItem(item,trigger){item.click();openSheet('review',trigger);}
 queue.addEventListener('click',e=>{const item=e.target.closest('button');if(e.isTrusted&&item)openSheet('review',item);});
 q('cg-step-upload').addEventListener('click',()=>closeContext(false));
 const resolveJump=button('Review outstanding evidence',()=>{const item=requiredQueueButtons()[0];if(item)activateQueueItem(item,resolveJump);else q('cg-step-resolve').click();});resolveJump.className='cw-review-jump';
 q('cg-prepare-details').after(resolveJump);
 const toDrafts=button('Go to draft downloads',()=>{closeContext(false);q('cg-step-export').click();});
 toDrafts.className='cw-review-jump';
 toDrafts.hidden=true;
 q('cg-close-message').after(toDrafts);
 function refreshNoteNext(){
  const v=q('cg-close-message').textContent??'';
  toDrafts.hidden=!v.startsWith('Local disposition recorded.')||q('cg-close-draft-workpaper')?.disabled!==false;
 }
 new MutationObserver(refreshNoteNext).observe(q('cg-close-message'),{childList:true,characterData:true,subtree:true});
 q('cg-close-exceptions').addEventListener('change',()=>{toDrafts.hidden=true;});
 queue.addEventListener('click',()=>{toDrafts.hidden=true;});
 function professionalLabels(){
  for(const paragraph of q('cg-close-exception').querySelectorAll(':scope > p')) {
   const value=paragraph.textContent;
   const label=value.replace(/^Question: /,'What to confirm: ').replace(/^Proposed treatment: /,'Proposed accounting treatment: ');
   if(label!==value)paragraph.textContent=label;
  }
 }
 new MutationObserver(professionalLabels).observe(q('cg-close-exception'),{childList:true,subtree:true});

 const controlsAtGlance=make('dl','','cw-states');controlsAtGlance.setAttribute('aria-label','Statement control and authority status');
 readiness.append(controlsAtGlance);
 const goEvidence=button('Open exception queue',()=>{closeContext(false);q('cg-step-resolve').click();});
 goEvidence.id='cg-experience-queue';shortcuts.prepend(goEvidence);
 readiness.append(make('p','Comparison and review cannot approve the close or authorize posting.','cg-experience-authority'));
 const ledgerStatus=q('cg-ledger-review-status'),ledgerDownload=q('cg-ledger-review-download');
 function asLedgerState(){
  if(ledgerDownload?.disabled===false)
   return ledgerStatus?.dataset.summary??'Comparison result unavailable';
  if(ledgerStatus?.dataset.state==='working')return 'Preparing local comparison';
  return 'Not compared';
 }
 function update(){
  const has=Boolean(original&&result), close=q('cg-close-status').dataset;
  shell.dataset.statementTie=close.financial??'unavailable';
  shell.dataset.loaded=String(has);
  const controls=original?.controls??[];
  const label=controls.length?(controls.length===1?controls[0].period:controls[0].period+'–'+controls.at(-1).period):'No statement loaded';
  const text=label+(controls.length?' · USD':'');
  if(scope.textContent!==text)scope.textContent=text;
  const shown=q('cg-close-period').value;
  const scopeLabel=shown&&shown!=='all'?shown+' selected · '+text:text;
  if(briefScope.textContent!==scopeLabel)briefScope.textContent=scopeLabel;
  brief.dataset.holds=close.semantic??'unknown';
  const count=Number(close.holds)||0;
  const chosen=shown&&shown!=='all'?controls.find(c=>c.period===shown):controls.at(-1);
  const trusted=has&&close.financial==='tied';
  const decisionItems=[
   ['Reported ending value',chosen?.closing!=null?money(chosen.closing):'Not available'],
   ['Statement checks',trusted?'Matched supplied figures':close.financial==='blocked'?'Difference requires review':close.financial==='unverified'?'Source not verified':'Not yet confirmed'],
   ['Review readiness',close.semantic==='held'?count+' required '+(count===1?'item':'items')+' open':close.semantic==='ready'?'No evidence holds identified':'Not established']
  ];
  const decisionKey=JSON.stringify(decisionItems);
  if(decision.dataset.key!==decisionKey){decision.dataset.key=decisionKey;decision.replaceChildren(...decisionItems.map(([title,value])=>{const cell=make('div');cell.append(make('dt',title),make('dd',value));return cell;}));}
  const ready=!q('cg-close-workpaper').disabled;
  const tiles=[
   ['Statement controls',({tied:'Tied to supplied figures',blocked:'Difference found',unverified:'Source not qualified',unavailable:'Check unavailable'})[close.financial]??'Not checked'],
   ['Required support',close.semantic==='held'?count+' open '+(count===1?'hold':'holds'):close.semantic==='ready'?'No required holds identified':'Not established'],
   ['Statement workpaper',ready?'Validated statement package':q('cg-close-draft-workpaper')?.disabled===false?'Draft only':'Not available'],
   ['Separate ledger',asLedgerState()]
  ];
  const key=JSON.stringify(tiles);
  if(controlsAtGlance.dataset.key!==key){
   controlsAtGlance.dataset.key=key;
   controlsAtGlance.replaceChildren(...tiles.map(([title,value])=>{const cell=make('div');cell.append(make('dt',title),make('dd',value));return cell;}));
  }
  goEvidence.textContent=count?'See '+count+' required hold'+(count===1?'':'s'):'Open exception queue';
  const first=requiredQueueButtons()[0];
  priority.hidden=!has||!first;
  noPriority.hidden=!!first;
  if(first){
   priorityTitle.textContent='Start here';
   priorityItem.textContent=first.querySelector('strong')?.textContent??'Inspect the first required item';
   priorityDetail.textContent=first.dataset.nextAction??'Open the existing evidence record.';
   const active=first.dataset.exceptionId;
   const record=active?.startsWith('semantic-hold:')?
    original?.events?.find(row=>'semantic-hold:'+row.period+':'+row.id===active):null;
   const hasLocation=record&&getTrustedPdfContext(original,record.id)&&Number.isSafeInteger(record.page)&&record.page>0&&Number.isSafeInteger(record.sourceRow)&&record.sourceRow>0;
   const spans=[first.dataset.priorityBasis];
   if(hasLocation)spans.push(record.period+' · PDF page '+record.page+' · row '+record.sourceRow);
   else spans.push('Source location in evidence review');
   if(shown!=='all'&&record&&shown!==record.period)spans.push('outside selected period');
   prioritySource.textContent=spans.filter(Boolean).join(' · ');
   prioritySource.dataset.locator=hasLocation?'source':'review';
  }else{
   noPriority.textContent=close.semantic==='ready'?'No required holds in the current statement review. See financial checks for the recorded scope.':
    count?'No priority row shown in this period view. Open the exception queue or change the displayed statement period.':
    'A prioritized review item is unavailable. Check statement intake and its validation scope.';
  }
  resolveJump.hidden=q('cg-close-workpaper').disabled===false;
  if(!has)selectView('statement');
  if(sheetMode==='review'&&!q('cg-close-exceptions').value)closeContext(false);
  resetDraftPacket();
 }
 new MutationObserver(update).observe(q('cg-close-status'),{attributes:true,childList:true,subtree:true,attributeFilter:['data-financial','data-holds','data-semantic']});
 new MutationObserver(update).observe(queue,{childList:true,subtree:true});
 for(const node of [ledgerStatus,ledgerDownload,q('cg-export-content')])
  if(node)new MutationObserver(update).observe(node,{attributes:true,childList:true,subtree:true,
    attributeFilter:['disabled','data-state','data-summary','hidden']});
 q('cg-close-period').addEventListener('change',update);
 // New intake resets the view but not the controller; independent ledger is still optional.
 document.addEventListener('closeguard-pdf-admitted',()=>{closeContext(false);selectView('statement');update();});
 selectView('statement');update();shell.classList.add('cg-analytical');
}
