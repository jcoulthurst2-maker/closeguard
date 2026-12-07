# CloseGuard | isolated qualification corrections

Base: `f120e83b8d75d557121b34da7fee8cbe27448b80`. Work is confined to `customer-implementation/`; no change to the root release tree or existing `staging/`. No new runtime/build dependency. No deployment.

## Corrected controls

- A practice SOP draft now stores an organization-bound identity composed of the monotonically committed local epoch and a browser-generated UUID. A discarded and recreated draft has a new identity even if it proposes the same version and team. Approve and discard require the exact currently stored draft under the existing exclusive writer lock. The cross-tab display clears its checkbox when the displayed draft changes; confirmation does not persist through reload.
- Profiles and receipts retain their old formats, meaning and contents. A legacy pre-identity pending draft is withheld after validating all stored history. The screen explains that a new draft must be saved and reviewed; no approval is migrated. Reading never rewrites source storage. An explicit subsequent successful write stores the current state and preserves approved profiles and receipts. Malformed/non-legacy identities fail closed rather than being silently cleared. This is synthetic browser-local state, neither a tamper-proof approval system nor accounting authority. Do not operate older code and a successor against the same working SOP store during any future controlled rollout.
- The existing evidence-reference disclosure uses a 24 CSS px minimum target at desktop widths and 44 CSS px at widths up to 760 px. It remains the same native disclosure and retains keyboard, touch and selection behavior.

## Reproduction

```sh
node --test customer-implementation/qa/model.test.mjs
python customer-implementation/qa/correction-browser.py \
  --chrome /path/to/verified/chromium --out /path/to/fresh/results
(cd customer-implementation/site && sha256sum -c CANDIDATE_SHA256SUMS)
```

Focused checks exercise same-content replacement in two browser tabs, reload confirmation, legacy migration after real synthetic PDF intake with an existing approved run, and the actual review picker at desktop and two narrow widths. Outputs go to the requested directory. See the accompanying qualification receipts for independent regression results and remaining physical-device/staff acceptance.

Rollback: return to the frozen existing candidate/source tree rather than merging or resetting live refs. The older code does not admit pending drafts with the new identity field. Before reverting a real staging test in the same origin, close the corrected page, keep the local test history, and use a fresh browser test profile for the older candidate. There is no data migration to an external system.
