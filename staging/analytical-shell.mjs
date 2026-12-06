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
 rail.classList.add('cw-rail');
 const scope=make('p','','cw-scope');rail.append(nav,scope);
 const primaryNodes=[q('cg-practice-start'),...shell.querySelectorAll('.cg-stage'),q('cg-advanced')];
 shell.insertBefore(work,primaryNodes[0]);work.append(rail,primary);primary.append(...primaryNodes);
 head.append(status);head.append(shell.querySelector('.cg-scope'));
 const review=q('cg-panel-review'), resolve=q('cg-panel-resolve'), exportAction=q('cg-export-action'), exportPane=q('cg-panel-export');
 const preparePanels={statement:section('Statement summary'),activity:section('Transaction workspace'),checks:section('Financial evidence'),ledger:section('Synthetic ledger comparison')};
 const prepareButtons=make('nav','','cw-subnav');prepareButtons.setAttribute('aria-label','Preparation views');
 const focusTitles={}, choices=[];
 function selectView(key,focus=false){
  for(const [k,p] of Object.entries(preparePanels))p.hidden=k!==key;
  for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.view===key));
  if(focus)focusTitles[key]?.focus();
 }
 for(const [id,label] of Object.entries({statement:'Statement', activity:'Transactions', checks:'Financial checks', ledger:'Cash comparison'})){
  const p=preparePanels[id],h=make('h3',label,'cw-pane-title');h.tabIndex=-1;p.append(h);focusTitles[id]=h;
  const b=button(label,()=>selectView(id,true));b.dataset.view=id;choices.push(b);prepareButtons.append(b);
 }
 const priority=section('Next required review');priority.classList.add('cw-next-required');priority.hidden=true;
 const priorityWords=make('div'),priorityTitle=make('h3','Next required review'),priorityItem=make('strong'),priorityDetail=make('p');
 priorityWords.append(priorityTitle,priorityItem,priorityDetail);
 const priorityOpen=button('Review evidence',()=>{const item=requiredQueueButtons()[0];if(item)activateQueueItem(item,priorityOpen);});
 priority.append(priorityWords,priorityOpen);
 review.querySelector('h2').after(priority,prepareButtons,...Object.values(preparePanels));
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
 const returnToActivity=button('Back to transactions',()=>{if(dialog.open)dialog.close();else {selectView('activity');(lastTransaction&&lastTransaction.offsetWidth?lastTransaction:q('search')).focus();}});
 returnToActivity.className='cw-back-tx';txControls.append(returnToActivity);
 let lastPacket=null,lastTransaction=null,lastSelected=null;
 let links=new Map();
 const jumpToHold=button('Open required review item',()=>{
  const row=original?.events?.find(r=>r.id===selected);if(!row)return;
  const id='semantic-hold:'+row.period+':'+row.id, control=q('cg-close-exceptions');
  if(![...control.options].some(x=>x.value===id))return;
  const origin=dialog.open?returnFocus:jumpToHold;
  switchDraftBefore();control.value=id;control.dispatchEvent(new Event('change',{bubbles:true}));
  draftText.value=drafts.get(id)??'';openSheet('review',origin);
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
  if(phone.matches)openSheet('transaction',lastTransaction);else txTitle.focus();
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
 const fallback=q('cg-close-exceptions').closest('label');
 const showFallback=make('details','','cw-legacy-select');showFallback.append(make('summary','Select an item by reference'),fallback);
 inspectorPane.append(showFallback);const backToQueue=button('Back to exception queue',()=>{(queue.querySelector('[aria-current="true"],button')||queuePane.querySelector('h3')).focus();});
 backToQueue.className='cw-back-queue';queuePane.querySelector('h3').tabIndex=-1;
 inspectorPane.append(backToQueue);
 inspectorPane.append(q('cg-notes-details'));
 // Never let an unsaved note silently move from one item to another.
 const draftText=q('cg-close-note');let priorOption='',draftPacket=null;const drafts=new Map();
 function switchDraftBefore(){if(draftPacket!==original){drafts.clear();draftPacket=original;}priorOption=q('cg-close-exceptions').value;if(priorOption)drafts.set(priorOption,draftText.value);}
 queue.addEventListener('click',e=>{if(e.target.closest('button'))switchDraftBefore();},true);
 queue.addEventListener('click',e=>{
  if(!e.target.closest('button'))return;
  const value=q('cg-close-exceptions').value;if(value!==priorOption)draftText.value=drafts.get(value)??'';
  for(const b of queue.querySelectorAll('button'))b.removeAttribute('aria-current');
  e.target.closest('button').setAttribute('aria-current','true');
 });
 const dialog=make('dialog','','cw-context');dialog.setAttribute('aria-labelledby','cw-context-title');
 const dialogHeader=make('div','','cw-context-head'),dialogTitle=make('h2','Review evidence');dialogTitle.id='cw-context-title';
 const dialogBody=make('div','','cw-context-body');const closeSheet=button('Close',()=>dialog.close());closeSheet.setAttribute('aria-label','Close evidence panel');
 const noteShortcut=button('Go to note',()=>{q('cg-close-note').focus();q('cg-close-note').scrollIntoView({block:'center'});});
 const dialogControls=make('div','','cw-context-controls');dialogControls.append(noteShortcut,closeSheet);
 dialogHeader.append(dialogTitle,dialogControls);dialog.append(dialogHeader,dialogBody);shell.append(dialog);
 let returnFocus=null,sheetMode='';
 function requiredQueueButtons(){return [...queue.querySelectorAll('li')].filter(li=>li.querySelector('.cg-priority')?.textContent==='Required hold').map(li=>li.querySelector('button')).filter(Boolean);}
 function focusEvidence(target){target.tabIndex=-1;target.focus({preventScroll:true});dialogBody.scrollTop=0;}
 function openSheet(mode,trigger){
  if(!dialog.open)returnFocus=trigger;
  if(sheetMode==='transaction'&&mode!=='transaction')preparePanels.activity.append(detail);
  if(sheetMode==='review'&&mode!=='review')reviewGrid.append(inspectorPane);
  sheetMode=mode;
  dialogTitle.textContent=mode==='transaction'?'Transaction evidence':'Evidence and review note';
  noteShortcut.hidden=mode!=='review';
  dialogBody.append(mode==='transaction'?detail:inspectorPane);
  backToQueue.hidden=true;
  if(!dialog.open)dialog.showModal();
  focusEvidence(mode==='transaction'?txTitle:q('cg-close-exception'));
 }
 dialog.addEventListener('close',()=>{
  if(sheetMode==='transaction')preparePanels.activity.append(detail);
  if(sheetMode==='review')reviewGrid.append(inspectorPane);
  backToQueue.hidden=false;
  const target=returnFocus;
  sheetMode='';returnFocus=null;
  if(target?.isConnected&&target.getClientRects().length)target.focus({preventScroll:true});
 });
 function activateQueueItem(item,trigger){item.click();openSheet('review',trigger);}
 queue.addEventListener('click',e=>{const item=e.target.closest('button');if(e.isTrusted&&item&&phone.matches)openSheet('review',item);});
 const resolveJump=button('Review outstanding evidence',()=>{const item=requiredQueueButtons()[0];if(item)activateQueueItem(item,resolveJump);else q('cg-step-resolve').click();});resolveJump.className='cw-review-jump';
 exportAction.after(resolveJump);
 const controlsAtGlance=make('dl','','cw-states');controlsAtGlance.setAttribute('aria-label','Statement control and authority status');
 const quick=make('div','','cw-quick');
 const goEvidence=button('Open exception queue',()=>q('cg-step-resolve').click());
 const goExport=button('Open downloads',()=>q('cg-step-export').click());
 quick.append(goEvidence,goExport);q('cg-period-brief').after(controlsAtGlance,quick);
 function update(){
  const has=Boolean(original&&result), close=q('cg-close-status').dataset;
  shell.dataset.loaded=String(has);
  const controls=original?.controls??[];
  const label=controls.length?(controls.length===1?controls[0].period:controls[0].period+'–'+controls.at(-1).period):'No statement loaded';
  const text=label+(controls.length?' · USD':'');
  if(scope.textContent!==text)scope.textContent=text;
  const count=Number(close.holds)||0;
  const ready=!q('cg-close-workpaper').disabled;
  const tiles=[
   ['Statement controls',({tied:'Tied to supplied figures',blocked:'Difference found',unverified:'Source not qualified',unavailable:'Check unavailable'})[close.financial]??'Not checked'],
   ['Required support',close.semantic==='held'?count+' open '+(count===1?'hold':'holds'):close.semantic==='ready'?'No required holds identified':'Not established'],
   ['Statement workpaper',ready?'Final package available':has?'Draft only':'Not available'],
   ['Ledger / approval','Not verified in this workpaper']
  ];
  const key=JSON.stringify(tiles);
  if(controlsAtGlance.dataset.key!==key){
   controlsAtGlance.dataset.key=key;
   controlsAtGlance.replaceChildren(...tiles.map(([title,value])=>{const cell=make('div');cell.append(make('dt',title),make('dd',value));return cell;}));
  }
  goEvidence.textContent=count?'See all '+count+' required hold'+(count===1?'':'s'):'Open exception queue';
  const first=requiredQueueButtons()[0];
  priority.hidden=!has||!first;
  if(first){
   priorityTitle.textContent=count?'Required evidence · '+count+' open':'Required evidence';
   priorityItem.textContent=first.querySelector('strong')?.textContent??'Inspect the first required item';
   priorityDetail.textContent=first.querySelector('small')?.textContent??'Open the existing evidence record.';
  }
  resolveJump.hidden=q('cg-close-workpaper').disabled===false;
  if(!has)selectView('statement');
  if(draftPacket!==original){drafts.clear();draftPacket=original;}
 }
 new MutationObserver(update).observe(q('cg-close-status'),{attributes:true,childList:true,subtree:true,attributeFilter:['data-financial','data-holds','data-semantic']});
 new MutationObserver(update).observe(queue,{childList:true,subtree:true});
 // New intake resets the view but not the controller; independent ledger is still optional.
 document.addEventListener('closeguard-pdf-admitted',()=>{if(dialog.open)dialog.close();selectView('statement');update();});
 selectView('statement');update();shell.classList.add('cg-analytical');
}
