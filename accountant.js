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
  into('cg-archive-content', by('csv'), by('cg-close-review-export'), by('export'));
  into('cg-advanced-content', by('upload').closest('label'), by('sample'), by('demo'), by('reset'), by('cg-close-review-import').closest('label'), advancedRaw);
  into('cg-corrections-content', by('reviewCard'));
  into('cg-activity-content', card('activity'));
  const sourceCard = card('sources');
  into('cg-financial-content', card('exceptions'), card('reversals'), sourceCard);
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
  ask('pdfDemo','Try a sample statement');
  oldSourceLink.textContent = 'Download the sample PDF';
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

  let active = 'upload';
  let seen = null;
  const steps = Array.from(shell.querySelectorAll('.cg-steps button'));
  const panel = k => by('cg-panel-' + k);
  const title = k => by('cg-' + k + '-title');

  function go(k, focus = true) {
    if (!steps.some(b => b.dataset.cgGo === k)) return;
    active = k;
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
    const pdf = by('pdfStatus').textContent.trim();
    const full = by('cg-close-status').textContent.trim();
    const pending = pdf.startsWith('Extracting');
    const failed = pdf.startsWith('Blocked:');
    const ready = Boolean(original && result);
    for (const b of steps) if (b.dataset.cgGo !== 'upload') b.disabled = !ready;
    const canExport = ready && !by('cg-close-workpaper').disabled;
    const controlBlocked = ready && (!result.pass || /^Blocked:|could not be generated/i.test(full));
    const status = by('cg-flow-status');
    status.dataset.state = failed || controlBlocked ? 'blocked' : pending ? 'busy' : canExport ? 'matched' : 'waiting';
    setText('cg-flow-status', failed ? 'Statement not loaded. Follow the correction in Upload.'
      : pending ? 'Checking statement totals and transactions…'
      : controlBlocked ? 'Does not match the supplied controls. The Excel workpaper is blocked.'
      : canExport ? (/Structured data only/.test(full) ? 'Matches the imported figures. The source PDF was not checked. Evidence and approval may still be open.' : 'Matches the supplied statement controls. Evidence and approval may still be open.')
      : ready ? 'Preparing the review and exports…' : 'No statement loaded. Start with Upload.');
    const files = by('pdfFiles').files.length;
    let help = pending ? 'Checking the account totals and activity. This can take a few seconds.' : '';
    if (failed) {
      if (/duplicate/i.test(pdf)) help = 'Remove duplicate statement periods and choose the remaining PDFs again.';
      else if (/period|month|consecutiv/i.test(pdf)) help = 'Check that the files cover consecutive months for one account, then choose them again.';
      else if (/no extractable text|encrypted|malformed|expected a valid PDF|unusable|unsupported/i.test(pdf)) help = 'Download the original text-based statement from the custodian. Scans, password-protected PDFs and unsupported layouts cannot be matched here.';
      else if (/time limit|size limit|too large|5\.5 MB/i.test(pdf)) help = 'Choose fewer files, within the 5.5 MB batch limit, then try again.';
      else help = 'Check the source files and account. Open intake details for the exact error; do not treat a blocked batch as reconciled.';
    } else if (files && !ready && !pending) {
      help = 'Confirm the account and authorization, then select Match statements.';
    }
    setText('cg-upload-action',help);
    const period = by('cg-close-period').value;
    const scope = !period || period === 'all' ? 'All loaded months' : period;
    setText('cg-export-action', !ready ? 'Upload a statement before downloading a workpaper.'
      : controlBlocked ? 'Excel export is blocked. Return to Resolve, or download the draft memo to document the difference.'
      : canExport ? scope + ' will be included. Download the Excel workpaper and, if needed, the review memo.'
      : 'The workpaper is not ready yet.');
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
  const optionObserver = new MutationObserver(relabelExceptions);
  optionObserver.observe(by('cg-close-exceptions'),{childList:true});
  by('pdfConfirm').addEventListener('change', () => sync(false));
  by('cg-close-period').addEventListener('change', () => sync(false));
  by('reset').addEventListener('click', () => go('upload'));
  const observe = new MutationObserver(() => sync());
  for (const id of ['pdfStatus','cg-close-status','cg-close-workpaper','message']) {
    observe.observe(by(id),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled']});
  }
  // The supplied Studio loads a demonstration for engineering by default.
  // Clear it using the existing controller-aware handler before showing the
  // accountant workspace, so a first visit cannot look like a completed close.
  by('reset').click();
  shell.hidden = false;
  go('upload',false);
})();
