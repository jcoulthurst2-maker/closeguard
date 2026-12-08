import {createInvestigationActions} from './investigation-actions.mjs';
import {buildGuidedReport,investigationMagnitude} from './guided-report.mjs';
// Premium presentation of the revision-bound work plan. Old statement
// workbench and authoritative review/financial controls remain accessible.
const q=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const section=(name)=>{const x=make('section','','cw-pane');x.setAttribute('aria-label',name);return x;};
const button=(title,fn)=>{const b=make('button',title);b.type='button';b.addEventListener('click',fn);return b;};
const shell=q('cg-accountant');
let actionStorage=null;
try{actionStorage=globalThis.localStorage;}catch(_){/* Individual controls remain available when storage is denied. */}
const scopedActions=createInvestigationActions(actionStorage);
Object.defineProperty(globalThis,'closeguardInvestigationActions',{value:scopedActions});
if(shell){
 const phone=matchMedia('(max-width:699px)');
 const head=shell.querySelector('.cg-overview-head'), nav=shell.querySelector('.cg-steps'), status=q('cg-flow-status');
 const intakeDisclosure=q('cg-workflow-other');if(intakeDisclosure)intakeDisclosure.open=true;
 for(const x of shell.closest('main').querySelectorAll(':scope > p'))x.hidden=true;
 const work=make('div','','cw-work'), rail=section('Workspace navigation'), primary=make('div','','cw-primary');
 shell.dataset.ecWorkspace='closeguard';
 const contextLabel=make('p','MONTH-END CLOSE','cg-experience-kicker');head.prepend(contextLabel);
 rail.classList.add('cw-rail');
 const scope=make('p','','cw-scope');rail.append(nav,scope);
 shell.insertBefore(rail,head);
 const primaryNodes=[q('cg-practice-start'),...shell.querySelectorAll('.cg-stage'),q('cg-advanced')];
 shell.insertBefore(work,primaryNodes[0]);work.append(primary);primary.append(...primaryNodes);
 head.append(status);head.append(shell.querySelector('.cg-scope'));
 const review=q('cg-panel-review'), resolve=q('cg-panel-resolve'), exportAction=q('cg-export-action'), exportPane=q('cg-panel-export');
 review.querySelector('h2').textContent='Statement reconciliation';
 const preparePanels={statement:section('Statement summary'),activity:section('Transaction workspace'),checks:section('Financial evidence'),ledger:section('Synthetic ledger comparison')};
 const prepareButtons=make('nav','','cw-subnav');prepareButtons.setAttribute('aria-label','Preparation views');
 const focusTitles={}, choices=[];
 let checksNav=null;
 function selectView(key,focus=false){
  brief.dataset.view=key;
  review.dataset.premiumView=key;
  alignNav();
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
 const preparedResult=make('p','','premium-muted cg-prepared-result');briefHead.append(preparedResult);
 const pattern=make('p','','premium-muted');pattern.hidden=true;briefHead.append(pattern);
 const briefGrid=make('div','','cg-experience-grid');
 const priorityArea=section('Priority review queue');priorityArea.classList.add('cg-experience-queue');
 const priority=section('Next required review');priority.classList.add('cw-next-required');priority.hidden=true;
 const priorityWords=make('div'),priorityTitle=make('h4','Next required review'),priorityItem=make('strong'),priorityDetail=make('p'),prioritySource=make('p','','cg-experience-locator');
 priorityWords.append(priorityTitle,priorityItem,priorityDetail,prioritySource);
 const priorityOpen=button('Review this exception',()=>openRecommended(priorityOpen));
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
 const bridge=make('section','','premium-bridge');bridge.setAttribute('aria-label','Account movement');bridge.append(make('h4','What moved the balance'));const bridgeFacts=make('dl');bridge.append(bridgeFacts,make('p','Investment contribution combines income, fees and changes in position value. It is not a return measure.','premium-muted'));bridge.hidden=true;
 const chart=make('div','','premium-chart');briefHead.append(chart);
 briefGrid.append(priorityArea,readiness);
 const other=make('details','','cg-analysis-tools');other.append(make('summary','More ways to inspect this close'),shortcuts);
 brief.append(briefHead,briefGrid,bridge,other);
 const toolbar=make('div','','premium-account-tools');
 const openChecks=button('See statement checks',()=>selectView('checks',true));toolbar.append(openChecks);shortcuts.append(toolbar);
 review.querySelector('h2').after(brief,prepareButtons,...Object.values(preparePanels));
 preparePanels.statement.append(q('cg-period-brief'),q('cg-review-content'));
 checksNav=button('Checks',()=>{if(q('cg-step-review').disabled)return;closeContext(false);q('cg-step-review').click();selectView('checks',true);});
 checksNav.id='premium-nav-checks';checksNav.hidden=true;checksNav.prepend(make('span','⇄','premium-nav-icon'));checksNav.firstChild.setAttribute('aria-hidden','true');q('cg-step-review').after(checksNav);
 q('cg-step-review').addEventListener('click',()=>{closeContext(false);selectView('statement');});
 q('cg-step-export').addEventListener('click',()=>closeContext(false));
 const casesButton=q('premium-cases');casesButton.addEventListener('click',()=>q('cg-step-upload').click());
 q('premium-settings').addEventListener('click',()=>{closeContext(false);const settings=q('cg-advanced');settings.open=true;settings.querySelector('summary').focus();});
 function alignNav(){
  if(!checksNav)return;
  const isReview=q('cg-step-review').getAttribute('aria-current')==='step';
  if(checksNav.disabled!==q('cg-step-review').disabled)checksNav.disabled=q('cg-step-review').disabled;
  checksNav.dataset.active=String(isReview&&review.dataset.premiumView==='checks');
  q('cg-step-review').dataset.secondary=checksNav.dataset.active;
  shell.dataset.premiumPage=nav.querySelector('[aria-current=step]')?.dataset.cgGo??'upload';
  document.body.dataset.premiumPage=shell.dataset.premiumPage;
  if(shell.dataset.premiumPage==='resolve')showGuidedTask();
  else if(staged&&!saving){staged=null;taskKey='';}
 }
 new MutationObserver(alignNav).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current','disabled']});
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
 const queuePane=section('Prepared investigations'), inspectorPane=section('Evidence and review note');
 const investigations=make('div','','cg-applied-investigations');
 investigations.id='cg-applied-investigations';
 const underlying=make('details','','cg-applied-underlying');underlying.append(make('summary','All original controls and review records'),queue);
 queuePane.append(make('h3','Investigations'),investigations,underlying);
 const investigationContext=make('section','','cg-investigation-context');investigationContext.hidden=true;
 q('cg-close-exception').before(investigationContext);
 inspectorPane.append(make('h3','Evidence and review note'),inspector);
 resolve.insertBefore(reviewGrid,resolve.querySelector('.cg-next'));reviewGrid.append(queuePane);
 const taskMain=section('Current investigation');taskMain.classList.add('cg-guided-active');taskMain.id='cg-guided-active';
 const selectedRecord=make('details','','cg-guided-individual');
 selectedRecord.append(make('summary','Inspect one record or add a record-specific note'),inspectorPane);
 reviewGrid.append(taskMain);taskMain.after(selectedRecord);
 let activeTaskId=null,staged=null,actionMessage='',taskKey='',saving=false;
 const taskNotice=make('p','','cg-guided-notice');taskNotice.setAttribute('role','status');taskNotice.tabIndex=-1;taskNotice.hidden=true;
 taskMain.after(taskNotice);
 inspector.querySelector('h3')?.setAttribute('hidden','');
 const exceptionSelect=q('cg-close-exceptions'), dispositionSelect=q('cg-close-disposition');
 const fallback=exceptionSelect.closest('label'), decisionLabel=dispositionSelect.closest('label');
 for(const node of decisionLabel.childNodes)if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim())node.textContent='Note type';
 q('cg-close-exception').after(decisionLabel.closest('.reviewgrid')); 
 const showFallback=make('details','','cw-legacy-select');showFallback.append(make('summary','Select an item by reference'),fallback);
 inspectorPane.append(showFallback);const backToQueue=button('Back to exception queue',()=>{(queue.querySelector('[aria-current="true"],button')||queuePane.querySelector('h3')).focus();});
 backToQueue.className='cw-back-queue';queuePane.querySelector('h3').tabIndex=-1;
 inspectorPane.append(backToQueue);backToQueue.hidden=true;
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
 exceptionSelect.addEventListener('change',()=>{loadDraft();showInvestigation();});
 q('cg-close-period').addEventListener('change',loadDraft);
 q('cg-close-record').addEventListener('click',storeDraft);
 queue.addEventListener('click',e=>{if(e.target.closest('button'))loadDraft();});
 const jumpNote=()=>{
  draftText.focus({preventScroll:true});
  const pane=draftText.closest('.cw-context-body');
  if(!pane){draftText.scrollIntoView({block:'nearest'});return;}
  const input=draftText.getBoundingClientRect(), bounds=pane.getBoundingClientRect();
  if(input.bottom+12>bounds.bottom)pane.scrollTop+=input.bottom-bounds.bottom+12;
  else if(input.top-12<bounds.top)pane.scrollTop+=input.top-bounds.top-12;
 };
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
 function livePlan(){return globalThis.closeguardWorkPlan?.()?.plan??null;}
 function openInvestigation(rev,target,origin){
  const plan=livePlan();
  if(plan?.revision!==rev||!plan?.investigations.some(i=>i.obligationIds.includes(target))||!globalThis.closeguardOpenInvestigation?.(rev,target))return;
  if(![...exceptionSelect.options].some(o=>o.value===target)){
   q('cg-close-period').value='all'; q('cg-close-period').dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(![...exceptionSelect.options].some(o=>o.value===target))return;
  exceptionSelect.value=target;
  exceptionSelect.dispatchEvent(new Event('change',{bubbles:true}));
  const requested=plan.investigations.find(i=>i.obligationIds.includes(target));
  activeTaskId=requested.id;staged=null;actionMessage='';taskKey='';
  closeContext(false);
  q('cg-step-resolve').click();alignNav();
  showInvestigation();showGuidedTask(true);
 }
 function storeView(plan){return plan?scopedActions.get(plan):null;}
 function recommendation(plan,view){
  const r=plan?.recommended;
  if(!r||!['investigating','awaiting-evidence','draft-ready','awaiting-prerequisite'].includes(plan.state))return r;
  const next=plan.investigations.find(i=>i.id===view?.nextTaskId);
  if(next)return{action:'open-investigation',rationale:contextualPriority(next,plan),taskId:next.id,targetId:next.targetId};
  if(plan.authority.memo){
   return{action:'prepare-draft',rationale:(view?.waitingIds?.length||view?.draftedIds?.length)?
    'The draft can go to the Controller for review. The listed evidence remains outstanding.':
    'The statement package is prepared. Independent ledger verification and Controller approval are separate.',taskId:null,targetId:null};
  }
  return r;
 }
 function contextualPriority(item,plan){
  if(item.band===0)return item.priorityReason;
  const size=item.largestCents;
  const sizeText=typeof size==='string'&&/^\d+$/.test(size)?money(size.padStart(3,'0').replace(/(\d{2})$/,'.$1')):null;
  if(item.significant&&sizeText)return 'The recorded amount is among the first items to check under the current policy.';
  if(item.checklist.length>1)return 'One custodian request can cover '+item.checklist.length+' source records. Verify each record separately when the response arrives.';
  if(item.prerequisiteIds.length)return 'First establish the supporting evidence named below.';
  return item.priorityReason;
 }
 function openRecommended(origin){
  const plan=livePlan(), r=recommendation(plan,storeView(plan));
  if(!r||origin.dataset.revision!==plan.revision)return;
  if(r.action==='open-investigation')openInvestigation(plan.revision,r.targetId,origin);
  else if(r.action==='prepare-draft'){closeContext(false);q('cg-step-export').click();}
  else if(r.action==='source-check'){closeContext(false);selectView('checks',true);}
  else if(r.action==='manual-triage')q('cg-step-resolve').click();
  else if(r.action==='intake'||r.action==='retry-intake'){
   closeContext(false);q('cg-step-upload').click();q('cg-workflow-other').open=true;q('pdfFiles').focus();
  }
 }
 function showInvestigation(){
  const plan=livePlan(), item=plan?.investigations.find(i=>i.obligationIds.includes(exceptionSelect.value));
  investigationContext.hidden=!item;
  if(!item){investigationContext.replaceChildren();return;}
  const key=plan.revision+':'+exceptionSelect.value;
  if(investigationContext.dataset.key===key)return;
  investigationContext.dataset.key=key;
  const title=make('h4',item.title??'Supporting record');
  investigationContext.replaceChildren(title,make('p',item.question,'premium-muted'));
  if(item.groupBasis){
   investigationContext.append(make('p',item.groupBasis));
   const u=make('ul');
   for(const c of item.checklist)if(c.id!==exceptionSelect.value){
    const r=c.sourceRefs[0];
    const t=[c.period,r?'PDF page '+r.page+' · row '+r.row:null,c.localReview?'Follow-up recorded locally':null].filter(Boolean).join(' · ');
    const li=make('li');li.append(button(t||c.id,()=>openInvestigation(plan.revision,c.id,null)));u.append(li);
   }
   investigationContext.append(u);
  }
 }
 function workflowProgress(plan,view){
  const required=plan.investigations.filter(i=>i.band<2);
  if(!required.length)return 'No required investigations';
  const waiting=required.filter(i=>view?.waitingIds?.includes(i.id)).length;
  const ready=required.filter(i=>view?.actionableIds?.includes(i.id)).length;
  const drafted=required.filter(i=>view?.draftedIds?.includes(i.id)).length;
  const blocked=required.length-waiting-ready-drafted;
  return [ready?ready+' ready to investigate':null,drafted?drafted+' request drafts':null,waiting?waiting+' awaiting evidence':null,
    blocked?blocked+' dependent on another finding':null].filter(Boolean).join(' · ')||'Open investigation work';
 }
 function sourceLabel(c){
  const loc=c.sourceRefs[0];
  return [c.period,loc?'PDF p. '+loc.page+' · row '+loc.row:null].filter(Boolean).join(' · ')||'Account scope';
 }
 function inspectRecord(plan,ref){
  if(livePlan()?.revision!==plan.revision)return;
  if(![...exceptionSelect.options].some(x=>x.value===ref)){
   q('cg-close-period').value='all';q('cg-close-period').dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(![...exceptionSelect.options].some(x=>x.value===ref))return;
  exceptionSelect.value=ref;exceptionSelect.dispatchEvent(new Event('change',{bubbles:true}));
  selectedRecord.open=true;
  const n=q('cg-close-exception');n.tabIndex=-1;n.focus();
 }
 function shortPercent(bps){
  if(typeof bps!=='string'||!/^\d+$/.test(bps))return null;
  const digits=bps.padStart(3,'0');
  return bps==='0'?'Less than 0.01%':digits.slice(0,-2)+'.'+digits.slice(-2)+'%';
 }
 function magnitudeCard(plan,m,largestIsFirst){
  const card=make('section','','cg-guided-observation');
  card.setAttribute('aria-label','Source-bound statement observation');
  for(const key of ['factId','obligationId','period','numerator','denominator','amountField','dateStatus']){
   if(typeof m[key]==='string')card.dataset[key]=m[key];
  }
  const loc=m.sourceRefs[0];
  const locator=make('p',m.period+' · PDF p. '+loc.page+' · row '+loc.row,'cg-guided-locator');
  const date=m.dateStatus==='source-reported'&&m.date?'Date reported on statement: '+m.date:'Transaction date not confirmed by the source row';
  const glossary={cash:'Signed cash movement',amount:'Signed statement amount',statementAmount:'Signed statement amount',cashEffect:'Signed cash movement'};
  const numbers=make('dl','','cg-guided-observation-values');
  for(const [label,value] of [[glossary[m.amountField]??'Signed statement amount',money(m.numerator)],
      ['Opening account value ('+m.period+')',money(m.denominator)],
      ['Absolute amount ÷ opening value',shortPercent(m.ratioBasisPoints)]]){
   if(!value)continue;
   const cell=make('div');cell.append(make('dt',label),make('dd',value));numbers.append(cell);
  }
  const inspect=button('Inspect this source row',()=>inspectRecord(plan,m.obligationId));
  inspect.setAttribute('aria-label','Inspect this source row: '+locator.textContent);
  const name=m.selection==='only-supported-observation'?'Supported observation':'Largest supported observation';
  card.append(make('h5',name+(largestIsFirst?'':' · separate row')),
   locator,make('p',date,'cg-guided-observation-date'),numbers,make('blockquote',m.statementText),
   make('p','Describes scale only, not a return or materiality test.','cg-guided-observation-limit'),inspect);
  return card;
 }
 function canShowTask(plan){
  return plan&&['investigating','awaiting-evidence','awaiting-prerequisite','draft-ready'].includes(plan.state);
 }
 function showGuidedTask(takeFocus=false){
  if(shell.dataset.premiumPage!=='resolve')return;
  const plan=livePlan(), view=storeView(plan);
  renderInvestigations(plan,view,recommendation(plan,view));
  taskNotice.hidden=!actionMessage;
  if(taskNotice.textContent!==actionMessage)taskNotice.textContent=actionMessage;
  if(staged&&staged.request.revision!==plan?.revision){
   staged=null;actionMessage='The source or review changed. Confirm the current scope again.';
   taskNotice.textContent=actionMessage;taskNotice.hidden=false;
  }
  const item=canShowTask(plan)?(
   plan.investigations.find(i=>i.id===activeTaskId)||
   plan.investigations.find(i=>i.id===view?.nextTaskId)):null;
  const candidateKey=JSON.stringify([plan?.revision,view?.nextTaskId,view?.waitingIds,view?.draftedIds,view?.records?.length,item?.id,staged?.request?.kind,saving]);
  if(candidateKey===taskKey&&!takeFocus)return;
  taskKey=candidateKey;
  taskMain.replaceChildren();
  selectedRecord.hidden=!plan;
  const heading=make('h3',(item?(item.title??'Evidence investigation'):null)??(view?.draftedIds?.length?'Request drafts are ready':view?.waitingIds?.length?'Waiting for supporting documents':'Review dependencies'),'cg-guided-question');
  heading.tabIndex=-1;taskMain.append(heading);
  if(!item){
   const healthy=canShowTask(plan);
   taskMain.append(make('p',healthy?(view?.draftedIds?.length?
     'CloseGuard saved the drafts locally without sending them. You can prepare the Controller package with the evidence still open.':view?.waitingIds?.length?
     'Open an investigation to see what is still due. A draft can be prepared without recording approval.':
     'No actionable investigation remains in this scope. Review the approval prerequisites before handoff.'):
     plan?.recommended?.rationale??'Preparing the current evidence.'));
   if(plan?.authority.memo&&healthy)taskMain.append(button('Prepare Controller draft',()=>{
    q('cg-step-export').click();
   }));
   if(takeFocus)heading.focus();
   return;
  }
  activeTaskId=item.id;
  const decisionQuestion=make('p',item.question,'cg-guided-decision-question');
  heading.after(decisionQuestion);
  if(view?.staleCount)taskMain.append(make('p','An earlier local action is tied to a different revision and does not apply here. Reconfirm the current evidence scope.','cg-guided-context'));
  const drafted=view?.draftedIds?.includes(item.id)??false;
  const waiting=view?.waitingIds?.includes(item.id)??false;
  const followedUp=drafted||waiting;
  const label=make('p',drafted?'Request drafted · Not sent':waiting?'Prior follow-up noted · Evidence open':item.band===2?'Optional follow-up':'Investigation','cg-guided-kicker');
  taskMain.prepend(label);
  if(item.prerequisiteIds.length)taskMain.append(make('p','A required prerequisite is still outstanding.','cg-guided-context'));
  if(waiting&&!drafted)taskMain.append(make('p','The earlier note is a record of follow-up, not proof that a request was sent or that documents were received.','cg-guided-context'));
  const request=make('section','','cg-guided-request');
  request.append(make('h4','What to obtain'));
  const requirements=make('ul');
  for(const predicate of item.evidenceRequests)requirements.append(make('li',predicate));
  request.append(requirements);
  if(item.proposedRole)request.append(make('p','Suggested owner: '+item.proposedRole,'cg-guided-context'));
  const source=make('section','','cg-guided-source');
  source.append(make('h4','Statement evidence'));
  const facts=make('ol','','cg-guided-evidence-list');
  const renderEvidence=record=>{
   const row=make('li'), words=make('div');
   words.append(make('p',sourceLabel(record),'cg-guided-locator'),make('blockquote',record.observed||'No source wording established.'));
   const see=button('Inspect record',()=>inspectRecord(plan,record.id));
   see.setAttribute('aria-label','Inspect record: '+sourceLabel(record));
   row.append(words,see);return row;
  };
  const first=item.checklist.find(x=>x.id===item.targetId)??item.checklist[0];
  const magnitude=item.band===1?investigationMagnitude(globalThis.closeguardWorkPlan?.(),item.id):null;
  const magnitudeRecord=magnitude&&item.checklist.find(r=>r.id===magnitude.obligationId&&r.factIds.includes(magnitude.factId));
  if(magnitudeRecord){
   const largestIsFirst=magnitudeRecord.id===first?.id;
   source.append(magnitudeCard(plan,magnitude,largestIsFirst));
   if(!largestIsFirst&&first){
    const activeRow=make('details','','cg-guided-source-more');
    const list=make('ol','','cg-guided-evidence-list');
    list.append(renderEvidence(first));
    activeRow.append(make('summary','Starting record · '+sourceLabel(first)),list);
    source.append(activeRow);
   }
  }else if(first){facts.append(renderEvidence(first));source.append(facts);}
  const remaining=item.checklist.filter(x=>x!==first&&x!==magnitudeRecord);
  if(remaining.length){
   const evidenceMore=make('details','','cg-guided-source-more');
   const list=make('ol','','cg-guided-evidence-list');
   list.append(...remaining.map(renderEvidence));
   evidenceMore.append(make('summary','See '+remaining.length+' other statement '+(remaining.length===1?'row':'rows')),list);source.append(evidenceMore);
  }
  const interpretation=make('section','','cg-guided-implication');
  const distinctions=[...new Set(item.checklist.map(c=>c.interpretation).filter(Boolean))];
  interpretation.append(make('h4','Accounting implication'));
  if(item.interpretation)interpretation.append(make('p',item.interpretation));
  else for(const text of distinctions)interpretation.append(make('p',text));
  taskMain.append(interpretation);
  const primary=make('div','','cg-guided-task-body');
  primary.append(source,request);taskMain.append(primary);
  const status=make('div','','cg-guided-actions');
  const currentRecords=(view?.active??[]).filter?.(r=>r.taskId===item.id)??[];
  for(const record of currentRecords){
   const isRequest=record.kind==='prepare-request';
   const prior=make('details','','cg-guided-prior');
   prior.append(make('summary',isRequest?'Open local request draft':'Read shared rationale'));
   if(isRequest)prior.append(make('p','Unsent local draft. CloseGuard cannot establish receipt, review or acceptance from this action.'));
   const body=record.draftText??record.note??record.rationale;
   if(body)prior.append(make('pre',body));
   if(isRequest&&record.draftText)prior.append(button('Download request (.txt)',()=>{
    const current=livePlan();
    const latest=current?.revision===plan.revision&&storeView(current)?.active?.find(
     r=>r.kind===record.kind&&r.taskId===record.taskId&&r.sequence===record.sequence&&r.draftText===record.draftText);
    if(!latest){actionMessage='The request is from an earlier revision. Reopen the current investigation.';showGuidedTask();return;}
    const url=URL.createObjectURL(new Blob([latest.draftText],{type:'text/plain;charset=utf-8'}));
    const link=make('a');link.download='closeguard-evidence-request-draft.txt';link.href=url;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
   }));
   status.append(prior);
  }
  if(item.band<2&&item.prerequisiteIds.length&&!followedUp)status.append(make('p','Resolve the prerequisite shown above before preparing a shared action.'));
  if(staged?.request?.taskId===item.id){
   const stage=make('section','','cg-guided-preview');
   stage.id='cg-guided-action-preview';
   const isRequest=staged.request.kind==='prepare-request';
   const stageHead=make('h4',isRequest?'Confirm the request scope':'Confirm the review scope');
   stageHead.tabIndex=-1;
   const applies=staged.obligations??item.checklist;
   stage.append(stageHead,make('p',(isRequest?'Save one unsent request for ':'Record one rationale for ')+
    staged.request.obligationIds.length+' '+(staged.request.obligationIds.length===1?'record.':'records.')+
    ' This does not clear any evidence requirement.'));
   const list=make('ul');
   for(const row of applies)list.append(make('li',sourceLabel(row)));
   stage.append(list);
   if(isRequest&&staged.draftText)stage.append(make('pre',staged.draftText));
   const note=make('textarea');note.id='cg-guided-rationale';note.rows=3;note.maxLength=600;
   if(!isRequest){
    const label=make('label','Shared rationale');label.htmlFor=note.id;
    note.value=staged.note??'';
    note.addEventListener('input',()=>{if(staged)staged.note=note.value;});
    stage.append(label,note);
   }
   const confirm=button(isRequest?'Save unsent request':'Save shared rationale',async()=>{
    if(saving||!staged)return;
    if(!isRequest&&!note.value.trim()){note.focus();actionMessage='Enter a review rationale before saving.';taskNotice.hidden=false;taskNotice.textContent=actionMessage;return;}
    const command={...staged.request,...(!isRequest?{note:note.value}:{} )};
    saving=true;confirm.disabled=true;
    let result;
    try{result=await scopedActions.apply(livePlan,command);}
    catch(_){result={ok:false,reason:'CloseGuard could not save this action locally. Keep the original evidence and try again.'};}
    saving=false;staged=null;taskKey='';
    actionMessage=result.ok?(isRequest?'Saved locally. Nothing was sent.':'Rationale saved. Evidence remains open.'):(result.reason??'The current scope could not be confirmed.');
    document.dispatchEvent(new Event('closeguard-investigation-actions'));
    const next=q('cg-guided-continue');
    (result.ok&&next?next:taskNotice)?.focus();
   });
   confirm.id='cg-guided-confirm';confirm.classList.add('primary');confirm.disabled=saving;
   const cancel=button('Cancel',()=>{if(saving)return;staged=null;actionMessage='';showGuidedTask();q('cg-guided-prepare-request')?.focus();});cancel.disabled=saving;
   const controls=make('div','','cw-actions');controls.append(confirm,cancel);stage.append(controls);status.append(stage);
   if(takeFocus)requestAnimationFrame(()=>stageHead.focus());
  }else{
   const prepare=(kind,text,id)=>{
    const preview=scopedActions.preview(plan,item.id,kind);
    if(!preview.ok||(kind==='prepare-request'&&preview.recordedRequest))return null;
    const control=button(text,()=>{
     const current=livePlan();
     const reviewed=current?.revision===plan.revision?scopedActions.preview(current,item.id,kind):{ok:false,reason:'The work changed. Reopen the current investigation.'};
     if(!reviewed.ok){actionMessage=reviewed.reason??'This scope is no longer available.';showGuidedTask(true);return;}
     staged={...reviewed};actionMessage='';showGuidedTask(true);
    });
    control.id=id;return control;
   };
   const next=plan.investigations.find(x=>x.id===view?.nextTaskId&&x.id!==item.id);
   if(followedUp){
    const continueButton=button(next?'Continue to next investigation':'Prepare Controller draft',()=>{
     if(next)openInvestigation(plan.revision,next.targetId,null);else q('cg-step-export').click();
    });
    continueButton.id='cg-guided-continue';continueButton.classList.add('primary');
    if(next||plan.authority.memo)status.append(continueButton);
   }
   const combined=prepare('prepare-request','Prepare evidence request','cg-guided-prepare-request');
   if(combined){if(!followedUp)combined.classList.add('primary');status.append(combined);}
   const rationale=prepare('record-rationale',item.checklist.length>1?'Record shared rationale':'Record rationale','cg-guided-prepare-rationale');
   if(rationale)status.append(rationale);
   if(view?.journalError||view?.journalReady===false)status.append(make('p',view.journalError??'This browser cannot save scoped investigation decisions. The original record-specific review is still available.','cg-guided-context'));
   if(!followedUp&&next){
    const skip=button('Work on the next eligible item',()=>openInvestigation(plan.revision,next.targetId,null));status.append(skip);
   }
  }
  request.append(status);
  if(takeFocus&&!staged)heading.focus();
 }
 function renderDelivery(plan,view){
  const node=q('cg-guided-delivery-status');if(!node)return;
  const stamp=JSON.stringify([plan?.revision,view?.waitingIds,view?.draftedIds,view?.records?.length]);
  if(node.dataset.signature===stamp)return;node.dataset.signature=stamp;
  if(!plan){node.replaceChildren(make('p','No statement package is ready.'));return;}
  const details=make('dl');
  const ledger=plan.completion.ledger;
  for(const [label,value] of [
    ['Statements',plan.completion.statementTied?'Matched the supplied statement controls.':'Statement controls are not confirmed.'],
    ['Independent ledger',ledger?'A separate fictional comparison is available. Review its limited coverage.':'No independent ledger verification established.'],
    ['Controller approval','No approval or posting authority recorded.']
   ])details.append(make('dt',label),make('dd',value));
  const open=plan.investigations.filter(i=>i.band<2);
  node.replaceChildren(details);
  if(open.length){
   const pending=make('details');pending.append(make('summary','Outstanding decisions · '+open.length+' investigations'));
   const list=make('ul');
   for(const item of open)list.append(make('li',item.question));
   pending.append(list);node.append(pending);
  }
  if(plan.counts.holds)node.append(make('p',plan.counts.holds+' underlying evidence obligations remain open. Final statement exports are withheld.','cg-guided-context'));
 }
 function renderInvestigations(plan,view,recommended){
  const revision=[plan?.revision??'empty',view?.nextTaskId??'',view?.waitingIds?.join(',')??'',view?.draftedIds?.join(',')??'',activeTaskId??''].join('|');
  if(investigations.dataset.revision===revision)return;
  investigations.dataset.revision=revision;
  investigations.replaceChildren();
  if(!plan)return;
  const review=plan.investigations.filter(i=>i.band<2);
  const optional=plan.investigations.filter(i=>i.band===2);
  const display=(items,box)=>{
   const list=make('ul','','cg-applied-task-list');
   for(const item of items){
    const li=make('li'), title=button(item.title??'Evidence investigation',e=>openInvestigation(plan.revision,item.targetId,e.currentTarget));
    if(item.id===activeTaskId)title.setAttribute('aria-current','true');
    title.dataset.investigationId=item.id;
    li.append(title,make('small',[
     item.periods.join(', '),
     view?.draftedIds?.includes(item.id)?'Draft · not sent':view?.waitingIds?.includes(item.id)?'Prior follow-up · evidence open':'',
     item.checklist.length>1?item.checklist.length+' linked evidence items':''
    ].filter(Boolean).join(' · ')));
    list.append(li);
   }
   box.append(list);
  };
  if(review.length){
   investigations.append(make('p',workflowProgress(plan,view),'cg-guided-progress'));
   display(review,investigations);
  }else investigations.append(make('p','No required evidence investigation in the admitted scope. This is not Controller approval.'));
  if(optional.length){const d=make('details');d.append(make('summary','Account and policy follow-up'));display(optional,d);investigations.append(d);}

 }
 function focusEvidence(target,body,reset){if(reset)body.scrollTop=0;target.tabIndex=-1;target.focus({preventScroll:true});}
 function restoreContext(mode){
  if(mode==='transaction')preparePanels.activity.append(detail);
  if(mode==='review')selectedRecord.append(inspectorPane);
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
 const resolveJump=button('Open investigations',()=>q('cg-step-resolve').click());resolveJump.className='cw-review-jump';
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
 let projectionPacket=null, projection=null;
 function reportProjection(controls,trusted){
  if(projectionPacket!==original){projectionPacket=original;projection=null;}
  if(!trusted||!comparable(controls))return null;
  if(projection)return projection;
  try{
   const periods=globalThis.closeguardControllerPdfModel?.(true)?.reporting?.reportPeriods;
   if(!Array.isArray(periods)||periods.length!==controls.length||!periods.length)return null;
   const cents=x=>typeof x==='string'&&/^-?\d{1,24}\.\d{2}$/.test(x)?BigInt(x.replace('.','')):null;
   const format=n=>(n<0n?'-':'')+(n<0n?-n:n).toString().padStart(3,'0').replace(/(\d{2})$/,'.$1');
   const sums=names=>names.map(n=>{const vals=periods.map(p=>cents(p.report?.[n]));return vals.every(v=>v!==null)?vals.reduce((a,b)=>a+b,0n):null;});
   const [funding,investment]=sums(['netExternal','calculatedInvestment']);
   const opening=cents(periods[0].report?.opening), ending=cents(periods.at(-1).report?.closing);
   if([opening,ending,funding,investment].some(x=>x===null)||funding+investment!==ending-opening)return null;
   projection={funding:format(funding),investment:format(investment),movement:format(ending-opening)};
   return projection;
  }catch(_){return null;}
 }
 function comparable(controls){
  const ordinal=x=>/^\d{4}-(0[1-9]|1[0-2])$/.test(x??'')?+x.slice(0,4)*12+ +x.slice(5):NaN;
  return controls.length>0&&controls.every((c,i)=>Number.isFinite(ordinal(c.period))&&(!i||ordinal(c.period)===ordinal(controls[i-1].period)+1));
 }
 function balancePlot(controls,trusted){
  const coords=controls.map(c=>[c.period,typeof c.closing==='string'&&/^-?\d{1,24}\.\d{2}$/.test(c.closing)?BigInt(c.closing.replace('.','')):null]);
  chart.hidden=!trusted||!comparable(controls)||coords.length<2||coords.some(([,v])=>v===null);
  if(chart.hidden)return;
  const key=controls.map(c=>[c.period,c.closing].join(':')).join('|');
  if(chart.dataset.key===key)return;
  chart.dataset.key=key;
  const vals=coords.map(([,v])=>v), min=vals.reduce((a,b)=>a<b?a:b), max=vals.reduce((a,b)=>a>b?a:b);
  const points=vals.map((v,i)=>[Math.round(8+i*528/(vals.length-1)),max===min?53:92-Number((v-min)*76n/(max-min))]);
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 544 108');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  function path(d,cls){const x=document.createElementNS(ns,'path');x.setAttribute('d',d);x.setAttribute('class',cls);return x;}
  const line='M'+points.map(x=>x.join(',')).join(' L');
  svg.append(path('M8 16H536M8 54H536M8 92H536','premium-plot-guides'),path(line+'L536 108H8Z','premium-plot-area'),path(line,'premium-plot-line'));
  const labels=make('div','','premium-plot-labels');labels.setAttribute('aria-hidden','true');
  for(const [i,[period]] of coords.entries())if(coords.length<7||i===0||i===coords.length-1)labels.append(make('span',period));
  const alternative=make('p',controls.map(c=>c.period+': '+money(c.closing)).join('; '),'premium-sr');
  chart.replaceChildren(svg,labels,alternative);
 }
 function update(){
  const has=Boolean(original&&result), close=q('cg-close-status').dataset;
  shell.dataset.statementTie=close.financial??'unavailable';
  shell.dataset.loaded=String(has);
  document.body.dataset.premiumLoaded=String(has);casesButton.hidden=!has;
  alignNav();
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
  contextLabel.textContent=has?'BROKERAGE CLOSE · '+text:'MONTH-END CLOSE';
  const qualified=reportProjection(controls,trusted);
  bridge.hidden=!qualified||Boolean(shown&&shown!=='all');
  if(qualified&&!bridge.hidden){
   const list=[['Net funding across the account boundary',money(qualified.funding)],['Investment contribution',money(qualified.investment)],['Opening-to-ending movement',money(qualified.movement)]];
   const sig=JSON.stringify(list);if(bridgeFacts.dataset.key!==sig){bridgeFacts.dataset.key=sig;bridgeFacts.replaceChildren(...list.map(([k,v])=>{const d=make('div');d.append(make('dt',k),make('dd',v));return d;}));}
  }
  balancePlot(controls,trusted&&(!shown||shown==='all'));
  const decisionItems=[
   ['Reported ending value',chosen?.closing!=null?money(chosen.closing):'Not available'],
   ['Statement checks',trusted?'Matched supplied figures':close.financial==='blocked'?'Difference requires review':close.financial==='unverified'?'Source not verified':'Not yet confirmed'],
   ['Investigation work',livePlan()?workflowProgress(livePlan(),storeView(livePlan())):'Not established']
  ];
  const decisionKey=JSON.stringify(decisionItems);
  if(decision.dataset.key!==decisionKey){decision.dataset.key=decisionKey;decision.replaceChildren(...decisionItems.map(([title,value])=>{const cell=make('div');cell.append(make('dt',title),make('dd',value));return cell;}));}
  const plan=livePlan(), actionView=storeView(plan);
  const ready=!!plan?.authority.statementExport;
  const tiles=[
   ['Statement controls',({tied:'Tied to supplied figures',blocked:'Difference found',unverified:'Source not qualified',unavailable:'Check unavailable'})[close.financial]??'Not checked'],
   ['Required support',close.semantic==='held'?count+' open '+(count===1?'hold':'holds'):close.semantic==='ready'?'No required holds identified':'Not established'],
   ['Statement workpaper',ready?'Validated statement package':q('cg-close-draft-workpaper')?.disabled===false?'Draft only':'Not available'],
   ['Separate ledger',asLedgerState()],
   ['Controller approval','Not recorded here']
  ];
  const key=JSON.stringify(tiles);
  if(controlsAtGlance.dataset.key!==key){
   controlsAtGlance.dataset.key=key;
   controlsAtGlance.replaceChildren(...tiles.map(([title,value])=>{const cell=make('div');cell.append(make('dt',title),make('dd',value));return cell;}));
  }
  goEvidence.textContent='Open investigations';
  const mode=globalThis.closeguardPlanMode?.();
  shell.dataset.workplanRevision=plan?.revision??'';
  shell.dataset.workplanState=plan?.state??mode??'preparing';
  const r=recommendation(plan,actionView), active=plan?.investigations.find(i=>i.id===r?.taskId);
  renderInvestigations(plan,actionView,r);showInvestigation();showGuidedTask();renderDelivery(plan,actionView);
  priority.hidden=!has||!r;noPriority.hidden=Boolean(r);
  if(r){
   const title={investigating:'Next decision','draft-ready':'Ready for a draft','awaiting-evidence':'Waiting for evidence','awaiting-prerequisite':'Waiting for a prerequisite','reconciliation-blocked':'Statement review needs attention','replacement-rejected':'Replacement not loaded','replacement-pending':'Replacement selected','manual-triage':'Review the open dependencies',validating:'Checking statements'};
   priorityTitle.textContent=r.action==='prepare-draft'?'Controller preparation':title[plan.state]??'Current action';
   priorityItem.textContent=active?.title??active?.question??r.rationale;
   priorityDetail.textContent=active?active.question:'';
   const loc=active?.sourceRefs[0];
   prioritySource.textContent=active?.checklist.length>1?active.periods.length+' periods · '+active.checklist.length+' source records':loc?loc.period+' · PDF page '+loc.page+' · row '+loc.row:'';
   prioritySource.dataset.locator=loc?'source':'review';
   priorityOpen.dataset.revision=plan.revision;
   priorityOpen.textContent={ 'open-investigation':'Open investigation','prepare-draft':'Prepare draft','source-check':'Inspect statement checks','retry-intake':'Correct intake','intake':'Check statements','manual-triage':'See review dependencies' }[r.action]??'Checking statements';
   priorityOpen.disabled=r.action==='wait';
  }else noPriority.textContent=mode==='blocked'?'The prepared review could not be verified. Reload the original PDFs; native downloads are withheld.':
   'Preparing the evidence and next action…';
  if(has&&plan){
   const result=plan.claims.find(c=>c.id==='statement-result');
   const guided=buildGuidedReport(globalThis.closeguardWorkPlan?.(),actionView);
   if(result?.text)briefTitle.textContent=result.amount?'Statement review prepared':'Statement review needs attention';
   const summary=guided?.movement?.text??result?.text??'';
   if(preparedResult.textContent!==summary)preparedResult.textContent=summary;
   const periodContext=guided?.periodMovements?.summary??plan.recurrences[0]?.title??'';
   pattern.hidden=!periodContext;
   if(pattern.textContent!==periodContext)pattern.textContent=periodContext;
  }else{if(preparedResult.textContent)preparedResult.textContent='';pattern.hidden=true;}
  if(has&&plan){
   const ledger=plan.completion.ledger;
   readiness.setAttribute('aria-label',ledger?'Separate fictional ledger: '+ledger.status:'Independent GL not verified');

  }
  if(has&&plan?.state==='draft-ready')goEvidence.textContent='Inspect supporting records';
  resolveJump.hidden=q('cg-close-workpaper').disabled===false;
  if(!has&&review.dataset.premiumView!=='statement')selectView('statement');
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
 document.addEventListener('closeguard-pdf-admitted',()=>{activeTaskId=null;taskKey='';staged=null;actionMessage='';closeContext(false);selectView('statement');update();});
 document.addEventListener('closeguard-workplan',update);
 document.addEventListener('closeguard-investigation-actions',update);
 window.addEventListener('storage',()=>{if(!document.hidden)update();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
 selectView('statement');update();shell.classList.add('cg-analytical');
}
