'use strict';
// Presentation only: all source, financial, review and export decisions remain
// in the qualified Studio, PDF adapter and Controller.
(() => {
  const by = id => document.getElementById(id);
  const shell = by('cg-accountant');
  if (!shell) return;
  const into = (target, ...nodes) => by(target).append(...nodes.filter(Boolean));
  const label = (elem, value) => {
    const t = Array.from(elem.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (t) t.textContent = value + (elem.children.length ? ' ' : '');
  };
  const ask = (id, txt) => { by(id).textContent = txt; };
  const card = id => by(id).closest('.card');
  const bar = id => by(id).closest('.bar');
  const uploadCard = by('pdfFiles').closest('section');
  const uploadBar = bar('pdfFiles');
  const duplicate = uploadBar.querySelector('label[for="upload"]');
  duplicate.hidden = true; // The original mapped JSON file input remains in Advanced tools.
  const originalBar = bar('demo');
  const oldSourceLink = by('cgController').querySelector('a[download]');
  const controller = by('cgController');
  const ctlIntro = controller.querySelector(':scope > p');
  const ctlButtons = by('cg-close-downloads');
  const exportCaveat = ctlButtons.nextElementSibling;
  const exceptionHeading = controller.querySelector(':scope > h3');
  const exceptions = by('cg-close-exceptions').closest('.reviewgrid');
  const note = by('cg-close-note').closest('.reviewgrid');
  const recordBar = bar('cg-close-record');
  const oldTabs = by('studioTab').parentElement;
  const advancedRaw = by('message');
  by('cg-close-status').setAttribute('aria-live','off');

  into('cg-upload-controls', uploadBar, by('pdfConfirm').closest('p'), oldSourceLink);
  into('cg-intake-details', by('pdfStatus'), by('pdfFlags'), uploadCard.querySelector('p.sub'));
  uploadCard.hidden = true;

  // Retain the original Controller node for compatibility; only its surface moves.
  controller.querySelector(':scope > .sub').hidden = true;
  by('cg-close-title').hidden = true;
  ctlIntro.hidden = true;
  exceptionHeading.hidden = true;
  into('cg-review-content', controller);
  into('cg-resolve-content', exceptionHeading, exceptions, by('cg-close-exception'), note, recordBar, by('cg-close-message'));
  into('cg-notes-content', by('cg-close-history'), card('history'));
  into('cg-export-content', ctlButtons, exportCaveat);
  // Controller deliverables first. Keep original backup, procedure, detailed
  // memo and CSV controls (and their guards) in the supporting disclosure.
  into('cg-archive-content', by('cg-close-memo'), by('cg-close-procedure'), by('csv'), by('cg-close-review-export'), by('export'));
  into('cg-advanced-content', by('upload').closest('label'), by('sample'), by('demo'), by('reset'), by('cg-close-review-import').closest('label'), advancedRaw);
  into('cg-corrections-content', by('reviewCard'));
  into('cg-activity-content', card('activity'));
  const sourceCard = card('sources');
  into('cg-financial-content', card('exceptions'), card('reversals'), sourceCard);
  for(const [id,name] of [['exceptions','Financial checks table'],['reversals','Adjustment references table'],['sources','Statement references table']]){
    const tableRegion=by(id);
    tableRegion.tabIndex=0;
    tableRegion.setAttribute('role','region');
    tableRegion.setAttribute('aria-label',name);
  }
  into('cg-diagnostics-content', by('cg-close-status'), by('status'), card('months'), card('queue'));
  // Retain the original tabs in their secondary workspace, including its back control.
  oldTabs.hidden = false;
  by('lab').prepend(oldTabs);
  originalBar.hidden = true;
  const main = shell.closest('main');
  const sub = main.querySelector(':scope > .sub');
  const lead = main.querySelector(':scope > h1 + p');
  const notice = main.querySelector(':scope > .notice');
  if (sub) sub.hidden = true;
  if (lead) lead.hidden = true;
  if (notice) notice.hidden = true;

  label(by('pdfFiles').closest('label'),'Choose statement PDFs');
  label(by('pdfConfirm').closest('label'),'These PDFs are for the same account and I am authorized to use them.');
  ask('pdfRun','Match statements');
  ask('pdfDemo','Try sample with review holds');
  oldSourceLink.textContent = 'Download the review-hold sample PDF';
  oldSourceLink.classList.add('cg-help');
  ask('cg-close-record','Save exception note');
  label(by('cg-close-exceptions').closest('label'),'Item to review');
  label(by('cg-close-disposition').closest('label'),'What happened?');
  label(by('cg-close-note').closest('label'),'What did you check or request?');
  label(by('upload').closest('label'),'Import mapped statement data (JSON)');
  ask('sample','Download the mapped-data template');
  ask('demo','Load advanced sample data');
  ask('reset','Clear this session');
  ask('export','Download review backup (JSON)');
  ask('csv','Download reconciliation schedule (CSV)');
  ask('studioTab','Back to month-end close');
  ask('review','Save category change and recheck');
  ask('reopen','Reopen transaction review');
  card('activity').querySelector('h2').textContent = 'Transactions';
  card('activity').querySelector('p.sub').textContent = 'Select a transaction to see its source and record a correction. The displayed category is not an approval.';
  sourceCard.querySelector('h2').textContent = 'Statement references';

  const blockedCoverage = document.createElement('div');
  blockedCoverage.id = 'cg-blocked-coverage';
  blockedCoverage.hidden = true;
  blockedCoverage.tabIndex = -1;
  blockedCoverage.className = 'cg-status';
  blockedCoverage.dataset.state = 'blocked';
  blockedCoverage.setAttribute('role','group');
  blockedCoverage.setAttribute('aria-labelledby','cg-blocked-coverage-label');
  blockedCoverage.setAttribute('aria-describedby','cg-upload-action');
  const coverageLabel = document.createElement('p');
  coverageLabel.id = 'cg-blocked-coverage-label';
  coverageLabel.textContent = 'Source coverage blocked this upload';
  const coverageList = document.createElement('ul');
  blockedCoverage.append(coverageLabel,coverageList);
  by('cg-upload-action').before(blockedCoverage);
  const coveredSummary = document.createElement('p');
  coveredSummary.id = 'cg-covered-summary';
  coveredSummary.className = 'cg-help';
  coveredSummary.hidden = true;
  by('cg-financial-content').prepend(coveredSummary);

  let active = 'upload';
  let seen = null;
  let lastCoverageNotice = '';
  let startedInUpload = false;
  by('pdfRun').addEventListener('click',()=>{startedInUpload=active==='upload'});
  by('pdfDemo').addEventListener('click',()=>{startedInUpload=active==='upload'});
  function coverageLocations(raw){
    if(typeof raw!=='string'||!raw||raw.length>4096)return [];
    try{
      const items=JSON.parse(raw);
      if(!Array.isArray(items))return [];
      return items.slice(0,10).filter(x=>x&&Number.isSafeInteger(x.documentIndex)&&x.documentIndex>=1&&x.documentIndex<=12&&
        Number.isSafeInteger(x.page)&&x.page>=1&&x.page<=100&&
        (x.row==null||Number.isSafeInteger(x.row)&&x.row>=1&&x.row<=10000));
    }catch(_){return [];}
  }
  function showAcceptedCoverage(ready){
    let words='';
    if(ready&&typeof getTrustedSourceCoverage==='function'){
      const coverage=getTrustedSourceCoverage(original);
      if(coverage&&typeof coverage.version==='string'&&Array.isArray(coverage.documents)&&coverage.documents.length&&
          coverage.documents.every(d=>Array.isArray(d.pages)&&d.pages.length&&d.pages.every(p=>Array.isArray(p.rows)))){
        const pages=coverage.documents.flatMap(d=>d.pages);
        const rows=pages.reduce((total,page)=>total+page.rows.length,0);
        words='Extracted-page coverage: '+pages.length+' '+(pages.length===1?'page':'pages')+
          ' and '+rows+' extracted '+(rows===1?'line':'lines')+' checked across the loaded PDFs. This check covers supported, readable statement content only. It does not establish file authenticity or rule out hidden or unreadable content.';
        if(coverage.documents.some(d=>d.pages.some(p=>p.rows.some(r=>r.cells?.some(c=>c.scope==='statement-account-heading')))))
          words+=' Printed account headings were checked for contradictions; redacted or missing identifiers do not prove account identity.';

      }
    }
    if(coveredSummary.textContent!==words)coveredSummary.textContent=words;
    coveredSummary.hidden=!words;
  }
  const steps = Array.from(shell.querySelectorAll('.cg-steps button'));
  const panel = k => by('cg-panel-' + k);
  const title = k => by('cg-' + k + '-title');

  function go(k, focus = true) {
    if (!steps.some(b => b.dataset.cgGo === k)) return;
    active = k;
    const practice=by('cg-practice-start');if(practice)practice.hidden=k!=='upload';
    for (const b of steps) {
      const on = b.dataset.cgGo === k;
      if (on) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
      panel(b.dataset.cgGo).hidden = !on;
    }
    sync(false);
    if (focus) title(k).focus();
  }
  function setText(id, value) {
    const node = by(id);
    if (node.textContent !== value) node.textContent = value;
  }
  function sync(advance = true) {
    const intakeStatus = by('pdfStatus');
    const pdf = intakeStatus.textContent.trim();
    const attempt = typeof getPdfAttemptState==='function'?getPdfAttemptState():{status:'none',financialDisposition:null};
    const pending = attempt.status==='checking';
    const failed = attempt.status==='hold';
    const locations = failed ? coverageLocations(intakeStatus.dataset.coverageLocations) : [];
    const issues = failed&&!locations.length?attempt.financialDisposition?.issues??[]:[];
    const details = locations.length?locations.map(({documentIndex,page,row})=>
      'PDF '+documentIndex+', page '+page+(row==null?'':', extracted row '+row)):issues;
    const locationsKey = details.length ? JSON.stringify(details) : '';
    const newNotice = !!locationsKey && lastCoverageNotice!==locationsKey;
    if(lastCoverageNotice!==locationsKey){
      coverageLabel.textContent=locations.length?'Source coverage blocked this upload':'Statement checks blocked this upload';
      coverageList.replaceChildren(...details.map(message=>{
        const li=document.createElement('li');
        li.textContent=message;
        return li;
      }));
      blockedCoverage.hidden=!locationsKey;
      lastCoverageNotice=locationsKey;
    }
    const ready = Boolean(original && result);
    showAcceptedCoverage(ready);
    for (const b of steps) if (b.dataset.cgGo !== 'upload') b.disabled = !ready;
    const finalWorkpaper=by('cg-close-workpaper');
    const canExport = ready && !finalWorkpaper.disabled;
    finalWorkpaper.hidden=!canExport; // Presentation only; Controller owns disabled state.
    const hasDraft=ready&&by('cg-close-draft-workpaper')?.disabled===false;
    const close = by('cg-close-status');
    const financial=close.dataset.financial;
    const unverifiedSource=ready&&financial==='unverified';
    const controlBlocked = ready && ['blocked','unavailable'].includes(financial);
    const evidenceHeld = ready && close.dataset.semantic==='held', evidenceUnavailable=ready&&close.dataset.semantic==='unavailable';
    const holds = Number(close.dataset.holds)||0;
    const blocked = controlBlocked||unverifiedSource||evidenceHeld||evidenceUnavailable;
    const waitingForReplacement = ready&&attempt.status==='selected';
    const preserved = ready&&(pending||failed||waitingForReplacement);
    const months = original?.controls?.map(c=>c.period).sort()??[];
    const range = months.length>1?months[0]+' to '+months.at(-1):months[0]||'the previous statement';
    const match = unverifiedSource?'Matches the imported figures; the source PDF was not qualified.':
      close.dataset.financialBasis==='synthetic-pdf'?'Matches synthetic example controls only. No real statement verified.':'Matches the supplied statement controls.';
    const holdText = match+' '+holds+' evidence '+(holds===1?'item remains':'items remain')+' open. Draft downloads are available; final exports are blocked.';
    const replacementText=failed?'Replacement was not loaded. ':pending?'Checking the replacement. ':'Replacement selected but not checked. ';
    const outcome=controlBlocked?(financial==='unavailable'?'Financial validation is unavailable.':'Does not match the supplied controls.')+' Final Excel and CSV exports are blocked.':
        unverifiedSource?match+' Reload the original PDF for qualified checks. Final Excel and CSV exports are blocked.':
        evidenceHeld?holdText:evidenceUnavailable?match+' Evidence checks are unavailable. Final Excel and CSV exports are blocked.':
        canExport?match+' Evidence and approval may still be open.':ready?'Preparing the review and exports…':'Choose a case to check the statements.';
    const status = by('cg-flow-status');
    status.dataset.state = failed || blocked ? 'blocked' : pending ? 'busy' : canExport ? 'matched' : 'waiting';
    setText('cg-flow-status', preserved ? replacementText+'Review and exports still refer to '+range+'. '+outcome
      : failed ? (locations.length?'Statement not loaded. Check the activity locations listed in Intake.':'Statement not loaded. Follow the correction in Intake.')
      : pending ? 'Checking statement totals and transactions…' : outcome);
    const files = by('pdfFiles').files.length;
    let help = pending ? 'Checking the account totals and activity. This can take a few seconds.' : '';
    if (failed) {
      if (locations.length) help = 'We could not account for all statement activity at these locations. The PDFs are listed in selected file order, and the row numbers refer to extracted text. Obtain a complete, supported statement from the custodian and try again; do not omit pages or guess at transactions.';
      else if (/duplicate/i.test(pdf)) help = 'Remove duplicate statement periods and choose the remaining PDFs again.';
      else if (/period|month|consecutiv/i.test(pdf)) help = 'Check that the files cover consecutive months for one account, then choose them again.';
      else if (/no extractable text|encrypted|malformed|expected a valid PDF|unusable|unsupported/i.test(pdf)) help = 'Download the original text-based statement from the custodian. Scans, password-protected PDFs and unsupported layouts cannot be matched here.';
      else if (/time limit|size limit|too large|5\.5 MB/i.test(pdf)) help = 'Choose fewer files, within the 5.5 MB batch limit, then try again.';
      else help = 'Check the source files and account. Open intake details for the exact error; do not treat a blocked batch as reconciled.';
    } else if (files && (!ready || waitingForReplacement) && !pending) {
      help = 'Confirm the account and authorization, then select Match statements.';
    }
    setText('cg-upload-action',help);
    if(newNotice&&active==='upload'&&
       (panel('upload').contains(document.activeElement)||(startedInUpload&&document.activeElement===document.body))){
      blockedCoverage.focus();
      startedInUpload=false;
    }
    const period = by('cg-close-period').value;
    const scope = !period || period === 'all' ? 'All loaded months' : period;
    setText('cg-export-action', !ready ? 'Upload a statement before downloading a workpaper.'
      : (preserved?'Exports refer only to the previously loaded statements ('+range+'), not the replacement. ':'')+
        (controlBlocked ? 'Final exports are blocked. Return to Review or open Supporting records and recovery to document the difference.'
        : unverifiedSource ? 'This dataset is not qualified from its original PDF. Final exports are blocked. Supporting records and recovery remain available.'
        : evidenceHeld ? (hasDraft?'Use the draft workpaper and Controller memo for review. Final exports stay blocked until the required evidence is resolved.':'Required evidence is open. Review the holds or use Supporting records and recovery. Final exports remain blocked.')
        : evidenceUnavailable ? 'Final exports are blocked until evidence checks run. Use Supporting records and recovery if needed.'
        : canExport ? scope + ' will be included. Download the statement workpaper and Controller memo.'
        : 'The workpaper is not ready yet.'));
    if (ready) {
      const m=by('cg-close-memo'), phrasing=blocked?'Download draft review memo (.html)':'Download review memo (.html)';
      if(m.textContent!==phrasing)m.textContent=phrasing;
    }
    if (advance && ready && original !== seen && active === 'upload') {
      seen = original; go('review');
    }
    if (ready) seen = original;
    else if (!pending) seen = null;
  }
  shell.addEventListener('click', event => {
    const step = event.target.closest('button[data-cg-go]');
    if (step) go(step.dataset.cgGo);
  });
  by('cg-find-transaction').onclick = () => {
    go('review'); by('cg-activity-details').open = true; by('search').focus();
  };
  // Selecting a row remains an existing accounting action. Expose evidence and
  // the existing correction form without duplicating either control set.
  by('activity').addEventListener('click', e => {
    if (!e.target.closest('button')) return;
    if (shell.classList.contains('cg-analytical')) return;
    go('resolve'); by('cg-corrections-details').open = true;
    by('reviewCard').querySelector('h2').setAttribute('tabindex','-1');
    by('reviewCard').querySelector('h2').focus();
  });
  by('cg-open-lab').onclick = () => {
    by('labTab').click();
    by('lab').querySelector('h2').setAttribute('tabindex','-1');
    by('lab').querySelector('h2').focus();
  };
  by('studioTab').addEventListener('click',() => by('cg-open-lab').focus());
  by('cg-model-columns').onclick = e => {
    const on = shell.classList.toggle('show-model');
    e.currentTarget.setAttribute('aria-pressed',String(on));
    e.currentTarget.textContent = (on?'Hide':'Show') + ' model diagnostics in the transaction table';
  };
  const exceptionNames = {
    'semantic-hold':'Required: obtain supporting evidence',
    'opening-evidence':'Support the opening balance',
    'statement-scope':'Confirm what this close covers',
    'account-identity':'Confirm the brokerage account',
    'signed-adjustment':'Investigate an adjustment or reversal',
    'security-treatment':'Review a security transfer or sale',
    'settlement-date':'Confirm the settlement date',
    'large-account-transfer':'Confirm a large transfer between accounts',
    'large-cash-movement':'Confirm a large cash movement',
    'classification-evidence':'Check the transaction category',
    'statement-control':'Investigate a statement difference',
    'incomplete-activity':'Check for missing or duplicate activity',
    'continuity':'Match opening to prior closing balance',
    'validation-not-cleared':'Review the failed financial checks'
  };
  function setOptionName(option, name) {
    // The rendered option and accessibility tree may use different native
    // representations. Keep both aligned; the review identifier never changes.
    if (option.label !== name) option.label = name;
    if (option.textContent !== name) option.textContent = name;
  }
  function relabelExceptions() {
    for (const option of by('cg-close-exceptions').options) {
      const key = option.value;
      if (!key) continue;
      const [kind, period, ...ref] = key.split(':');
      if (kind === 'control-v2') {
        let code = '';
        try { code = JSON.parse(key.slice(11))[0]; } catch (_) {}
        const labels = {COUNT:'Check the transaction count',DUPLICATE:'Check duplicate transaction IDs',EXCHANGE_SIGN:'Check a transfer direction',CASH_EFFECT:'Check the transaction cash amount',DATE:'Confirm the statement date',VALUATION:'Check quantity and value'};
        setOptionName(option, labels[code] || 'Investigate a failed financial check');
      } else if (exceptionNames[kind]) {
        setOptionName(option, [exceptionNames[kind], /^\d{4}-\d{2}$/.test(period) ? period : '', ref.join(':')].filter(Boolean).join(' · '));
      }
    }
  }
  const labelLegacyColumns=()=>{
    for(const th of by('activity').querySelectorAll('th')){
      if(/hybrid proposal/i.test(th.textContent))th.textContent='Legacy hybrid (diagnostic only)';
      if(/^ML score$/i.test(th.textContent))th.textContent='Legacy model score';
    }
  };
  new MutationObserver(labelLegacyColumns).observe(by('activity'),{childList:true});
  const optionObserver = new MutationObserver(relabelExceptions);
  optionObserver.observe(by('cg-close-exceptions'),{childList:true});
  by('pdfConfirm').addEventListener('change', () => sync(false));
  by('cg-close-period').addEventListener('change', () => sync(false));
  by('reset').addEventListener('click', () => go('upload'));
  const observe = new MutationObserver(() => sync());
  for (const id of ['pdfStatus','cg-close-status','cg-close-workpaper','cg-close-draft-workpaper','message'].filter(id=>by(id))) {
    observe.observe(by(id),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled','data-financial','data-semantic','data-holds','data-intake-state','data-financial-basis','data-coverage-locations']});
  }
  // The supplied Studio loads a demonstration for engineering by default.
  // Clear it using the existing controller-aware handler before showing the
  // accountant workspace, so a first visit cannot look like a completed close.
  by('reset').click();
  shell.hidden = false;
  go('upload',false);
})();
