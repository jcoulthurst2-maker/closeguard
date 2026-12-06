# CloseGuard 0.8.0 · Financial Close Workbench
- **Public mode:** Open one practice statement or the five-month fictional case. Never place confidential inputs or outputs on the hosted page or public repository.
- **Private mode:** extract the same static app to a trusted computer. From its directory run `python3 -m http.server 8000 --bind 127.0.0.1`, then open `http://127.0.0.1:8000`. Prefer disconnecting from the network for original inputs. Choose the original PDFs explicitly; they are not bundled. Use an authorized secure local folder for exports.
- Prepare → Transactions links to exact extracted source; Review separates unresolved evidence and pending approval. Deliver may allow a clearly marked DRAFT-HOLDS workbook and draft memo while withholding final Excel / CSV. Control parity is not real ledger agreement, a posting decision or Controller approval.
- Verify the distributable with `sha256sum -c CANDIDATE_SHA256SUMS`.
