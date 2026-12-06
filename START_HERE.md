# CloseGuard 0.6.4-rc15 | Truewind demonstration closure candidate

Use the supplied fictional statements only for the interview. The candidate is not deployed or approved for production use.

1. Extract the static package, verify `sha256sum -c CANDIDATE_SHA256SUMS`, and run `python3 -m http.server 8000 --bind 127.0.0.1` in that directory. Open http://127.0.0.1:8000/ in Chromium. PDFs are processed locally, not uploaded to a service.
2. To rebuild offline with the editable source package, run `python3 build_rc15.py --out ./built`. It validates the exact RC14 base archive and the destination run files.
3. For the successful export demonstration, use the separately supplied **Synthetic Supported Month** PDF: Upload → Review → Resolve (if needed) → Export. For the exception demonstration, use the built-in **review-hold sample**. It deliberately allows draft output, not validated Excel/CSV.
4. The workflow is statement reconciliation only. No source authenticity, GL tie, accounting treatment, journal posting, or approval is asserted. Unsupported or conflicting inputs need manual review.
