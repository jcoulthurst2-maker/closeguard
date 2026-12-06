# CloseGuard 0.7.0 · Financial Close Workbench
Synthetic portfolio demonstration. **Intake → Prepare → Review → Deliver.**
1. Open a practice statement for a standard month, or use the held example to examine exceptions. Supported synthetic input files are in `fixtures`.
2. Review the account context and stay within the source’s bounds. The statement-only workbook is not a ledger tie or approval.
3. Optionally compare the practice statement’s cash against a separately selected synthetic ledger JSON. An exact cash match is not real GL verification, posting or approval.
4. Deliver the statement workpaper or a draft exam record for open holds. Keep the separate cash comparison labeled as a synthetic exercise.
Original statements and private benchmark values must never be used on the public demonstration. To run locally, verify `CANDIDATE_SHA256SUMS` and serve this directory via a local HTTP static server.
