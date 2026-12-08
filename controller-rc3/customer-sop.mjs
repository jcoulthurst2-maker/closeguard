import {SCHEMA,ORGANIZATIONS,ROUTES,FIXTURES,BOUNDARY,initialState,restoreState,sameDraft,profile,applyChange,intentFor,nextPeriod} from './customer-sop-model.mjs';
const by=id=>document.getElementById(id), root=by('cg-sop-root'), storageKey='closeguard:'+SCHEMA;
let org='alder', armed=null, active=null, started=null;
const ensure=message=>{throw Error(message);};
const readState=()=>{
 const raw=localStorage.getItem(storageKey);
 if(raw===null)return {state:initialState(),dropped:[]};
 if(raw.length>800000)return ensure('Saved practice runs exceed the local recovery limit. Continue without an SOP.');
 return restoreState(JSON.parse(raw));
};
const state=()=>readState().state;
async function save(command,guard=()=>true){
 if(!navigator.locks)return ensure('This browser cannot safely save practice SOP updates. The regular statement workflow remains available.');
 return navigator.locks.request(storageKey,()=>{ // Scope changes and receipts to the exact saved version.
  if(!guard())return ensure('The selected source or SOP changed before this run could be saved.');
  const {next,receipt,duplicate}=applyChange(state(),command);
  if(!duplicate)localStorage.setItem(storageKey,JSON.stringify(next));
  return {receipt,duplicate};
 });
}
root.innerHTML=`<details class="cg-sop-shell" id="cg-sop-details">
 <summary>Practice close procedure</summary>
 <p>Try two fictional customers on the same statement workflow. Change who follows up on evidence, not what counts as evidence.</p>
 <div class="cg-sop-line"><label>Fictional organization <select id="cg-sop-org"></select></label><button id="cg-sop-arm" type="button">Use SOP for next intake</button></div>
 <p id="cg-sop-version" class="cg-sop-muted"></p>
 <div id="cg-sop-armed" hidden></div>
 <details id="cg-sop-revision">
  <summary>Version and approve the practice SOP</summary>
  <div class="cg-sop-line"><label>Evidence follow-up team <select id="cg-sop-owner"></select></label><button id="cg-sop-save" type="button">Save draft revision</button></div>
  <div id="cg-sop-confirm" hidden>
   <p id="cg-sop-draft"></p>
   <label class="cg-sop-check"><input id="cg-sop-attest" type="checkbox"> I reviewed this routing change for this practice organization.</label>
   <div class="cg-sop-line"><button id="cg-sop-approve" type="button" disabled>Approve practice revision</button><button id="cg-sop-discard" type="button">Discard draft</button></div>
  </div>
 </details>
 <details id="cg-sop-history">
  <summary>Saved run history</summary>
  <p class="cg-sop-muted">History stays in this browser. To review a statement after reload, reselect its original file; history does not restore PDF or financial approval.</p>
  <ol id="cg-sop-receipts"></ol>
 </details>
 <p class="cg-sop-muted" id="cg-sop-boundary"></p>
 <p id="cg-sop-status" class="cg-sop-status" role="status"></p>
</details>`;
by('cg-advanced').before(root);
root.hidden=false;
const orgInput=by('cg-sop-org'),owner=by('cg-sop-owner'),armButton=by('cg-sop-arm'),pick=by('cg-sop-attest'),
 approve=by('cg-sop-approve'), saveDraft=by('cg-sop-save'),discard=by('cg-sop-discard'), toast=by('cg-sop-status');
function populate(select,options){for(const [id,text] of Object.entries(options)){const o=new Option(text,id);select.append(o);}}
populate(orgInput,ORGANIZATIONS);populate(owner,ROUTES);
by('cg-sop-boundary').textContent=BOUNDARY;
const pContext=document.createElement('aside');pContext.className='cg-sop-context';pContext.id='cg-sop-prepared';pContext.hidden=true;
const rContext=pContext.cloneNode();rContext.id='cg-sop-review';
const eContext=pContext.cloneNode();eContext.id='cg-sop-deliver';
for(const [ref,node] of [['cg-period-brief',pContext],['cg-close-exception',rContext],['cg-export-action',eContext]])by(ref).before(node);
function message(value,problem=false){toast.textContent=value;toast.dataset.severity=problem?'problem':'ok';}
function add(node,label,tag='p'){const item=document.createElement(tag);item.textContent=label;node.append(item);return item;}
function formButton(node,label,action){
 const b=add(node,label,'button');b.type='button';b.addEventListener('click',action);return b;
}
function transcript(receipt){
 return [
 'CloseGuard — Practice procedure handoff (fictional records only)',
 'Local browser practice record. Not an authenticated audit receipt, official assignment or approval.',
 '',ORGANIZATIONS[receipt.org]+' · Brokerage close SOP v'+receipt.version,
 'Statement periods: '+receipt.documents.map(x=>x.period).join(', '),
 receipt.continuedFrom?'Continued from local run '+receipt.continuedFrom+'. New statement processed separately.':'New local run; no prior review was inherited.',
 'Statement-only calculation: ties to supplied statement controls at intake.',
 'Evidence holds at intake: '+receipt.holds+' (not cleared by this procedure).',
 'Evidence follow-up team: '+ROUTES[receipt.owner]+'. No message or assignment was sent.',
 'Independent GL verification or accounting approval: not established by this receipt.',
 '',BOUNDARY,'',
 'Practice source SHA-256 fingerprints:',
 ...receipt.documents.map(x=>x.period+'  '+x.sha256),''
 ].join('\n');
}
function download(receipt){
 const u=URL.createObjectURL(new Blob([transcript(receipt)],{type:'text/plain;charset=utf-8'}));
 const a=document.createElement('a');a.href=u;
 a.download='closeguard-practice-sop-'+receipt.org+'-v'+receipt.version+'-'+receipt.documents.at(-1).period+'.txt';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);
}
function refreshContext(){
 const r=active?.packet===original?active.receipt:null;
 globalThis.closeguardPlanSop?.(original,r?{org:r.org,version:r.version,role:ROUTES[r.owner],key:r.key}:null);
 for(const block of [pContext,rContext,eContext]){
  if(!r){block.hidden=true;block.replaceChildren();continue;}
  if(block.dataset.run===r.org+':'+r.key&&block.firstChild){block.hidden=false;continue;}
  block.dataset.run=r.org+':'+r.key;block.hidden=false;block.replaceChildren();
  add(block,ORGANIZATIONS[r.org]+' · Brokerage SOP v'+r.version,'strong');
  if(block===pContext) add(block,'Evidence follow-up: '+ROUTES[r.owner]+'. Current statement checks still apply.');
  else if(block===rContext) add(block,'Ask '+ROUTES[r.owner]+' for the missing source records. This routing suggestion neither sends a request nor resolves the evidence holds.');
  else {add(block,'The procedure handoff records the applied SOP and source version, separately from the financial workbook.');formButton(block,'Download SOP handoff',()=>download(r));}
 }
}
function refresh(){
 try{
  const {state:s,dropped}=readState(), rec=s.orgs[org], p=profile(s,org);
  by('cg-sop-version').textContent='Approved for practice: Brokerage close v'+p.version+' · Evidence follow-up: '+ROUTES[p.owner]+'.'+
   (dropped.includes(org)?' An older unapproved draft cannot be confirmed. Save a new draft to review this change.':'');
  by('cg-sop-confirm').hidden=!rec.draft;
  by('cg-sop-draft').textContent=rec.draft?'Draft v'+rec.draft.version+' changes evidence follow-up to '+ROUTES[rec.draft.owner]+'. Existing runs retain their prior procedure.':'';
  if(rec.draft){owner.value=rec.draft.owner;}
  owner.disabled=saveDraft.disabled=Boolean(rec.draft);
  displayRevision(rec.draft);
  armButton.disabled=false;
  const l=by('cg-sop-receipts');l.replaceChildren();
  if(!rec.receipts.length)add(l,'No saved runs.','li');
  for(const r of [...rec.receipts].reverse()){
   const li=add(l, r.documents.map(x=>x.period).join(', ')+' · SOP v'+r.version+' · '+ROUTES[r.owner]+' · '+r.holds+' open at intake.','li');
   formButton(li,'Download handoff for '+r.documents.at(-1).period+' (v'+r.version+')',()=>download(r));
   if(r.version===p.version&&nextPeriod(r.documents.at(-1).period))
    formButton(li,'Prepare next month after '+r.documents.at(-1).period,()=>arm(r.key));
  }
 }catch{
  by('cg-sop-version').textContent='Saved practice procedure unavailable. The regular financial workflow is unchanged.';
  by('cg-sop-confirm').hidden=true;
  displayRevision(null);
  armButton.disabled=owner.disabled=saveDraft.disabled=true;
  by('cg-sop-receipts').replaceChildren();
 }
 const pending=by('cg-sop-armed');pending.hidden=!armed;pending.replaceChildren();
 if(armed){
  add(pending,ORGANIZATIONS[armed.org]+' · SOP v'+armed.version+
   (armed.expected?'. Select only the new '+armed.expected+' PDF.':'. Open a bundled practice case or select a bundled practice PDF.'));
  if(armed.expected){
   const link=add(pending,'Download practice statement for '+armed.expected,'a');
   link.href='./fixtures/complex/'+armed.expected+'.pdf';link.download='closeguard-fictional-'+armed.expected+'.pdf';
  }
  formButton(pending,'Cancel SOP selection',()=>{armed=null;message('SOP selection canceled. Nothing changed in the statement workflow.');refresh();armButton.focus();});
 }
 refreshContext();
}
let displayedDraft=null;
function displayRevision(draft){
 // Confirmation belongs only to the displayed revision and organization.
 const change=!sameDraft(draft,displayedDraft);
 if(change)pick.checked=false;
 displayedDraft=draft;
 approve.disabled=!draft||!pick.checked;discard.disabled=!draft;
}
function changeOrg(next){
 org=next;armed=null;displayedDraft=null;pick.checked=false;
 message('Only the selected organization’s draft and run history are shown. A loaded case retains its original SOP.');
 refresh();
}
orgInput.addEventListener('change',()=>changeOrg(orgInput.value));
function arm(previous=null){
 try{armed=intentFor(state(),org,previous);}
 catch(e){message(e.message,true);return;}
 message('SOP selected for the next admitted practice intake only.');
 by('cg-step-upload').click();
 refresh();
 by('cg-sop-armed').tabIndex=-1;by('cg-sop-armed').focus();
}
armButton.addEventListener('click',()=>arm());
pick.addEventListener('change',()=>{approve.disabled=!displayedDraft||!pick.checked;});
saveDraft.addEventListener('click',async()=>{
 const target=org;
 try{await save({kind:'draft',org:target,owner:owner.value},()=>org===target);message('Draft saved. Existing runs and approved SOP are unchanged.');}
 catch(e){message(e.message,true);}
 refresh();if(displayedDraft)pick.focus();
});
function decide(kind){
 const revision=displayedDraft,target=org;
 if(!revision||kind==='approve'&&!pick.checked)return;
 const guard=()=>org===target&&sameDraft(displayedDraft,revision)&&(kind==='discard'||pick.checked);
 return save({kind,org:target,revision},guard).then(()=>{
  if(kind==='approve'&&armed?.org===target)armed=null;
  message(kind==='approve'?'Practice SOP approved. Prior runs keep their original revision. Select the new version for a fresh intake.':'Draft discarded. The approved practice SOP did not change.');
 }).catch(e=>message(e.message,true)).finally(()=>{refresh();if(!displayedDraft)armButton.focus();});
}
approve.addEventListener('click',()=>decide('approve'));
discard.addEventListener('click',()=>decide('discard'));
window.addEventListener('storage',event=>{
 if(event.key!==storageKey&&event.key!==null)return;
 if(armed){
  try{if(JSON.stringify(armed)!==JSON.stringify(intentFor(state(),armed.org,armed.continuedFrom)))throw Error('stale');}
  catch{armed=null;message('The approved procedure changed in another tab. Select it again before intake.',true);}
 }
 refresh();
});
for(const button of ['pdfRun','pdfDemo'])by(button).addEventListener('click',()=>{
 // Bind only an intent selected before the intake started, never a mid-run selection.
 started={intent:armed,generation:generation+1};
},true);
document.addEventListener('closeguard-pdf-admitted',()=>{
 const intention=started?.generation===generation?started.intent:null,packet=original;
 started=null;
 if(!intention){refreshContext();return;}
 // Defer until Controller presentation has published the source-control and hold counts.
 queueMicrotask(async()=>{
  if(armed!==intention||original!==packet||getPdfAttemptState().status!=='admitted')return;
  try{
   const trusted=getTrustedPdfIdentity(packet),financial=getTrustedFinancialDisposition(packet);
   if(!trusted||financial?.status!=='pass')return ensure('The input is not a qualified PDF; no practice SOP run was saved.');
   const source=packet.controls.map(c=>({period:c.period,sha256:c.sourceHash})).sort((a,b)=>a.period.localeCompare(b.period));
   if(source.some(x=>FIXTURES[x.period]!==x.sha256))
    return ensure('This source is not part of the bundled synthetic set. No SOP run was saved; the statement remains separate.');
   const control=by('cg-close-status').dataset;
   if(control.financial!=='tied'||!['ready','held'].includes(control.semantic)||!/^\d+$/.test(control.holds||''))
    return ensure('Required financial or evidence checks were unavailable; no SOP run was saved.');
   const {receipt,duplicate}=await save({kind:'record',org:intention.org,intent:intention,
    observed:{documents:source,holds:Number(control.holds),statement:'ties-to-source'}},
    ()=>armed===intention&&original===packet&&getPdfAttemptState().status==='admitted');
   if(original!==packet||armed!==intention)return;
   active={packet,receipt};armed=null;
   message(duplicate?'Matched the original saved practice run. No duplicate receipt was added.':'Practice run saved. Evidence review and approval are still separate.');
  }catch(e){message(e.message,true);}
  refresh();
 });
});
new MutationObserver(refreshContext).observe(by('pdfStatus'),{subtree:true,childList:true,attributes:true});
new MutationObserver(refreshContext).observe(by('cg-flow-status'),{subtree:true,childList:true,attributes:true});
owner.value='treasury';
refresh();
