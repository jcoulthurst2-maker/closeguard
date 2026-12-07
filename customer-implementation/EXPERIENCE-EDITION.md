# CloseGuard Experience Edition | decision-first month-end workspace

Starting point: accepted isolated Enterprise Edition `ebc77658acc9be959f7cbbf5c402565a37f943ce`. This is a synthetic workbench candidate, not a deployment or product acceptance by accounting staff.

## Operator workflow

After a supported PDF set is prepared, the close briefing shows the current period scope, first required evidence item with its supported source locator, underlying statement control status, workpaper readiness and separate cash-ledger comparison status. Open the source directly, inspect the entire exception queue, focus the existing period control, open the existing cash comparison, or go straight to native delivery controls. These shortcuts invoke existing review and export handlers; they cannot alter accounting validations or synthesize a clearance. Unavailable or incomplete source evidence remains unavailable or held, not relabeled as a matched ledger. The source review stays non-modal on desktop and a real mobile sheet on narrow screens.

Desktop uses a compact readiness register beside the leading evidence task, institutional dark-blue/white framing and tabular numerals in operational displays. Narrow screens put the priority action first with a compact task switcher and readiness below it; the existing bottom stage navigator and focused source sheet remain responsive. The operational design combines the actual recovered Experience Lab decision-first pattern with selectively restrained typography and information density. The Lab's 189 prototype assertions are rationale, not CloseGuard runtime qualification.

## Engineering
- Vendored the exact scoped Experience Core token artifact (`site/experience/tokens.css`, SHA-256 `7fcdad036f983fd365bed7aeb599856f3a9f7e34a0c0ccc1370cf5272108b1ff`), without a shared runtime. `site/experience/closeguard.css` adapts spacing, mobile layout and semantic colors to the app's existing controlled shell. No font downloads or new dependencies.
- The briefing reads the Controller's actual statement/evidence state, the qualified row location where available, and the separate comparison panel's current downloadable status. It does not constitute a new financial policy, computation, authorization, or evidence store. The Controller, component ownership, original PDFs, reconciliation logic, review and SOP storage, cash-ledger admission, native XLSX/PDF generation and release infrastructure remain unchanged.
- Export/approval controls and review notes remain under the respective existing owner. Navigation is not approval. The new surface does not label a draft as complete or suppress unresolved source/ledger issues.
- Rollback: select the frozen prior Enterprise Edition. Presentation-only delta, so no changed persisted data, identity migration, data restoration, or external system changes. Leave live/interview/predecessor refs as they are.

## Reproduce

```sh
node --test customer-implementation/qa/*.test.mjs
python customer-implementation/qa/experience-browser.py \
  --baseline /path/to/accepted-enterprise/site \
  --chrome /path/to/verified/chromium --axe /path/to/verified/axe.min.js \
  --out /path/to/fresh/evidence
(cd customer-implementation/site && sha256sum -c CANDIDATE_SHA256SUMS)
```
The harness measures meaningful task actions and browser latency on the baseline and the candidate, opens actual XLSX/PDF artifacts and checks byte parity. Test pulses and synthetic/browser-emulated tasks do not establish staff savings, WCAG conformance, real Safari/iPhone use, or commercial pilot readiness. Physical-device, assistive-technology and independent accounting staff acceptance remain separate.
