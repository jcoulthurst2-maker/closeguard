# CloseGuard Enterprise Edition | separate core-cash evidence review

## What this solves
An accountant can process one or more existing fictional January–May 2041 brokerage statements, open **Prepare → Ledger comparison**, and compare separately prepared monthly core-cash ledger records. A statement tie stays a statement tie. This sidecar shows coverage, two independent roll-forwards, differences, candidate exact matches, and review items with PDF row locations or ledger export references. It never feeds the authoritative statement calculation, classification, exception clearance, review history, workpaper, Controller memo, approval or posting.

## Adoption boundary
The supported workflow has one explicit fictional USD mapping, `DEMO-CORE-CASH`, for the bundled PDF fingerprints. Retain the approved mapping/source records in a real pilot; neither this training file nor matching values authenticate a ledger, prove that it was prepared independently, assign an approver, verify a production GL, or provide posting or ERP connectivity. Unknown/real PDFs cannot enter this sidecar, even though a separately qualified private-local copy may support standard statement review. No product data leaves the browser. Existing synthetic May 2034 example is unchanged and separate.

The format is strict UTF-8 JSON below 384,000 bytes. Every supplied month needs one unique export reference, independent opening/closing, and up to 1,000 nonzero signed cash rows; exact two decimal places and observed dates in scope. Example: `site/fixtures/ledger-review-template.json`. The training template deliberately differs from the source. Use a separate record to populate the format; do not copy amounts from the statement to manufacture a match. Files with unsupported fields, malformed amounts, missing/duplicate scope, duplicate keys or row IDs are rejected. Missing loaded months are **not compared** and stay visible. Adjacent covered months with inconsistent ledger opening/closing stay reviewable. Repeated date/amount rows and unobserved source dates do not clear by balance or row order.

## Boundaries, recovery and artifact
- Trusted runtime PDF admission, statement disposition, original packet identity, and allowlisted per-period hashes identify the input scope. Do not trust a filename, an uploaded conclusion, a restored session packet or imported statement JSON to authorize this comparison.
- Reports are in-memory only. Selecting replacement files invalidates the result immediately, including a pending ledger calculation. Failed ledger imports cannot retain a stale export. A reload starts without a comparison; re-admit originals and re-select the retained ledger to repeat deterministically. The export records both source fingerprints; it is not an approval, audit signature or authorization record.
- Native four-tab XLSX: cover, coverage, core cash balances, row evidence. Original financial amounts remain exact decimal strings in the sidecar to avoid Excel precision loss. Repeated exports from the same state are byte-reproducible. Up to 20 row exceptions per month are previewed on screen with an explicit notice; every row is in the workbook. No formulas or links from user input are executed.
- Rollback to correction baseline `d820a842cf2c64e5598547e42c7841dbef0a8238` restores the prior runtime without data migration for the sidecar. Keep all public, interview and prior candidate refs unchanged; no deployment without release approval.

## Engineering Core application
Applied the qualified Lab 02 patterns: a separate input adapter, bounded contract, exact fixed-point arithmetic, independent roll-forward, explicit partial/unresolved status, source fingerprints and separate artifact. Adopted the assurance gate and browser workflow evidence patterns from Labs 03 and 05. Reused the existing native XLSX writer, trusted statement intake and SOP fixture fingerprints; no external library was installed or imported and no Python or PostgreSQL runtime was added. Durable infrastructure, local intelligence and production trust/tenancy require their own qualification and are not claimed by this browser workflow.

## Reproduce
```sh
node --test customer-implementation/qa/*.test.mjs
python customer-implementation/qa/ledger-review-browser.py \
  --chrome /path/to/verified/chromium --out /path/to/fresh/results
(cd customer-implementation/site && sha256sum -c CANDIDATE_SHA256SUMS)
```
Use the supplied qualification evidence for exact browser/results context. Physical iPhone/Safari, independent accountant usability, production ledger provenance, customer integration and server trust remain separate gates.
