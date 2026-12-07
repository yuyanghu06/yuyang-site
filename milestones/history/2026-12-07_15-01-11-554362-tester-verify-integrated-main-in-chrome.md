# Verify the integrated main build in Chrome

- Local timestamp / acting role / milestone: 2026-12-07 15:01:11.554362 EST / tester / Immediate San Diego zone zoom
- Requested scope: Verify the actual main build before pushing.
- Starting repository state: The four-file port passes full lint and the production build with 18 pages.
- Work performed / changed files: Clicked the real Torrey Pines pin with its file held, returned and revisited, injected a failed download and physically retried, and opened Manhattan from the globe.
- Decisions: Compare final scenery against the accepted dev screenshot and measure the first moving frame independently of the download.
- Checks and evidence: Torrey Pines moved in 15.6 ms and settled at 4.936 seconds. The held file finished at 4.758 seconds. Warm revisit reused the loaded model. The settled terrain crop matched the dev frame on 99.93 percent of pixels. A forced error left pins clickable and retry succeeded. Manhattan rendered buildings, roads, parks and waterfront after both map requests returned HTTP 200. A separate repeated four-second hold measured 16 ms to motion, with no uncaught errors.
- Resulting state / acceptance: The integrated main build passes the browser release checks. The injected failure logged the expected error.
- Remaining work and handoff: Complete independent review, push main, and verify the resulting Git deployment.
